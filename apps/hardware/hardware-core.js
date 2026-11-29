/* ========================================================
 * hardware-core.js — 硬件仿真纯内核（判定与提示词的唯一真源）
 * --------------------------------------------------------
 * 本目录原来 8 个文件全是「判定长在类上/函数里、顺手取墙钟」：
 *   · createInitialHardwareState() 直接把墙钟读数写进状态 => 同一份快照不可复现，
 *     「几点摔的手机」这种读数无法在判据里断言；
 *   · applyEnvironmentConditions 就地改入参，且信号恢复时网络类型**永远停在 No_Service**：
 *     格数回到 4 格，提示词还在说「手机无信号，无法发送即时通讯消息」——不报错、只误事；
 *   · 信号格读不到（undefined）时 `state.signalBars <= 1` 为 true（null/undefined 参与比较不报错），
 *     于是「没量过」被说成「信号微弱」。
 *
 * 本内核把三件判定抽成参数化纯函数：信号→网络类型的唯一梯子、环境推进（返新状态）、
 *   提示词与电源档位。时间一律参数化；读不到就是 null，不拿墙钟顶替。
 *
 * 边界：零时间、零随机、零宿主。
 * ======================================================== */
'use strict';

/* 数值取值门：全仓唯一实现（config/num-gate.js），不在内核里再写一份弱口径。 */
import { numOrNull } from '../../config/num-gate.js';

export const NETWORK_TYPE = Object.freeze({
    WIFI: 'WiFi_6E',
    CELL_5G: '5G_NR',
    CELL_4G: '4G_LTE',
    CELL_2G: '2G_EDGE',
    NO_SERVICE: 'No_Service',
});
export const HW_MOTION = Object.freeze({
    STATIONARY: 'stationary',
    WALKING: 'walking',
    VIOLENT_IMPACT: 'violent_impact',
});
/** 满格数 / 2G 上限 / 微弱阀值 / 低电量阀值。 */
export const HW_SIGNAL_MAX = 5;
export const HW_2G_CEILING = 2;
export const HW_WEAK_BARS = 1;
export const HW_LOW_BATTERY = 10;
/** 有信号但环境未声明制式时的默认制式：不凭空宣称 5G。 */
export const HW_DEFAULT_NETWORK = NETWORK_TYPE.CELL_4G;
/** 电源三档阀值（超省电 / 省电 / 恢复）。 */
export const HW_POWER = Object.freeze({ ULTRA: 5, SAVE: 20, RESTORE: 30 });
/** 四条提示词（各说各的事，不合流）。 */
export const HW_NOTICE = Object.freeze({
    NO_SERVICE: '【手机无信号】手机处于无网络服务区，无法发送即时通讯消息或实时联网检索。',
    WEAK_SIGNAL: '【信号微弱】基站网络极度微弱，网页与图片加载可能超时受阻。',
    LOW_BATTERY: '【极度低电量】手机剩余电量不足10%，随时可能自动关机。',
    VIOLENT_IMPACT: '【剧烈震落】手机传感器检测到剧烈坠落冲击，屏幕可能已破损或脱手。',
});

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const plain = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

/** 合法制式判定（脏值不许当制式用）。 */
export function isNetworkType(v) {
    return Object.keys(NETWORK_TYPE).some((k) => NETWORK_TYPE[k] === v);
}
/** 信号格归一：读不到就 null（**不是 0** —— 0 是「真没信号」，null 是「没量过」）。 */
export function clampCellBars(v) {
    const n = numOrNull(v);
    if (n === null) return null;
    return clamp(Math.floor(n), 0, HW_SIGNAL_MAX);
}

/**
 * 信号 → 网络制式的**唯一梯子**。
 * 规则（每一条都能说清为什么）：
 *   ① WiFi 与蜂窝格无关：没蜂窝信号时 WiFi 照常能上网，不得一起打成 No_Service（修前就是这个错）；
 *   ② 格数读不到（null）→ 不动制式（没量过不等于没信号）；
 *   ③ 0 格 → No_Service；1..2 格 → 2G（物理上就只能落 2G）；
 *   ④ 3 格以上 → 用声明的制式；声明的制式是 No_Service（信号恢复后的陈旧值）→ 回默认 4G。
 *     修前这一支不重算，于是「格数恢复了、读数还在说无服务」。
 */
export function networkTypeFor(bars, preferred) {
    const b = clampCellBars(bars);
    const pref = isNetworkType(preferred) ? preferred : null;
    if (pref === NETWORK_TYPE.WIFI) return NETWORK_TYPE.WIFI;
    if (b === null) return pref || HW_DEFAULT_NETWORK;
    if (b <= 0) return NETWORK_TYPE.NO_SERVICE;
    if (b <= HW_2G_CEILING) return NETWORK_TYPE.CELL_2G;
    if (pref && pref !== NETWORK_TYPE.NO_SERVICE) return pref;
    return HW_DEFAULT_NETWORK;
}

/** 初始状态（**不含时间**：时间由调用方给，读不到就是 null）。 */
export function baseHardwareState() {
    return {
        batteryLevel: 85,
        isCharging: false,
        batteryTemperature: 32.5,
        signalBars: 4,
        networkType: NETWORK_TYPE.CELL_5G,
        ambientLightLux: 350,
        motionState: HW_MOTION.STATIONARY,
        updatedAt: null,
    };
}
/** 带时间的初始状态（时间参数化，判据可复现）。 */
export function initialHardwareStateAt(nowMs) {
    const st = baseHardwareState();
    st.updatedAt = numOrNull(nowMs);
    return st;
}

/**
 * 环境推进（**返回新状态，不改入参**）：改入参会污染同一构造里的共享对象，
 *   前一版实测后果是同一份初始状态被两次推进后读数互相污染。
 */
export function applyEnvironment(prev, env, nowMs) {
    const s = plain(prev) ? prev : {};
    const en = plain(env) ? env : {};
    const out = Object.assign(baseHardwareState(), s);

    /* 信号格：env 给了就用 env；没给就用旧值；两处都读不到就 null（不冒充 0 格）。 */
    const fromEnv = clampCellBars(en.signalBars);
    const fromPrev = clampCellBars(s.signalBars);
    out.signalBars = fromEnv !== null ? fromEnv : fromPrev;

    /* 制式：env 显式给了就当真源，否则拿旧值作 preferred，统一过梯子重算。 */
    const preferred = isNetworkType(en.networkType) ? en.networkType : s.networkType;
    out.networkType = networkTypeFor(out.signalBars, preferred);

    /* 电量：读不到就是 null（不拿 0 顶替 —— 0 会被读成「已关机」）。 */
    const prevB = numOrNull(s.batteryLevel);
    const delta = numOrNull(en.batteryDelta);
    out.batteryLevel = prevB === null ? null : clamp(prevB + (delta === null ? 0 : delta), 0, 100);

    /* 运动：跌落优先于一般移动，两者都没声明就是静止（与产品口径一致）。 */
    if (en.impactDetected === true) out.motionState = HW_MOTION.VIOLENT_IMPACT;
    else if (en.isMoving === true) out.motionState = HW_MOTION.WALKING;
    else out.motionState = HW_MOTION.STATIONARY;

    const t = numOrNull(nowMs);
    if (t !== null) out.updatedAt = t;
    return out;
}

/**
 * 硬件环境提示词（给生成侧）。四条各说各的事；都没有就返回空串。
 * ★ 「格数读不到」不得说成「信号微弱」：修前 `state.signalBars <= 1` 对 null 也为 true。
 */
export function promptDirectivesOf(state) {
    if (!plain(state)) return null;
    const notice = [];
    if (state.networkType === NETWORK_TYPE.NO_SERVICE) notice.push(HW_NOTICE.NO_SERVICE);
    else if (typeof state.signalBars === 'number' && state.signalBars <= HW_WEAK_BARS) notice.push(HW_NOTICE.WEAK_SIGNAL);
    if (typeof state.batteryLevel === 'number' && state.batteryLevel <= HW_LOW_BATTERY) notice.push(HW_NOTICE.LOW_BATTERY);
    if (state.motionState === HW_MOTION.VIOLENT_IMPACT) notice.push(HW_NOTICE.VIOLENT_IMPACT);
    return notice.join(' ');
}

/**
 * 电源档位判定（只返回「该改成什么」+ 是否真需要改，不自己改状态）。
 *
 * 三档 + 一个滞回区，口径逐条写清（原实现藏在 updateBatteryDrain 里，只能整段跑才能验）：
 *   · 读不到电量 / 21..30% 未充电 → changed=false，且**回显现值**——
 *     「不表态」不等于「关掉」，调用方就算忽略 changed 也不会误把省电关掉；
 *   · ≤5% 未充电 → 超省电；≤20% → 省电；>30% → 两项都关；
 *   · 插着电且 ≤5% → 只留省电、**不进超省电**（插着电还说「濒临关机」是假故障）。
 * 21..30% 是滞回区（卡在边界上反复开关会把黑屏省电抖成闪屏），刻意不动。
 */
export function powerModeOf(batteryLevel, isCharging, current) {
    const cur = plain(current) ? current : {};
    const curSave = cur.powerSaveMode === true;
    const curUltra = cur.ultraPowerSaveMode === true;
    const target = powerTargetOf(batteryLevel, isCharging);
    if (!target) return { changed: false, powerSaveMode: curSave, ultraPowerSaveMode: curUltra };
    return {
        changed: target.powerSaveMode !== curSave || target.ultraPowerSaveMode !== curUltra,
        powerSaveMode: target.powerSaveMode,
        ultraPowerSaveMode: target.ultraPowerSaveMode,
    };
}

/** RTC 事件 id（没给 eventId 时的撑底值：含时间但时间由参数给）。 */
export function rtcEventIdOf(eventId, nowMs) {
    const s = String(eventId == null ? '' : eventId).trim();
    if (s) return s;
    const t = numOrNull(nowMs);
    return 'rtc_' + (t === null ? '0' : String(t));
}

/* ══════════════ 无线扫描（AP 表是常量，扫描结果是纯函数） ══════════════ */
const AP_PUBLIC = Object.freeze({ ssid: 'Public_WiFi_Free', bssid: '00:11:22:33:44:55', signalDbm: -55, encrypted: false });
const AP_CORP = Object.freeze({ ssid: 'Corp_Intranet_Secured', bssid: 'AA:BB:CC:DD:EE:FF', signalDbm: -72, encrypted: true, cipher: 'WPA3-Enterprise' });
const AP_STAFF = Object.freeze({ ssid: 'Staff_Private_CamLink', bssid: '12:34:56:78:9A:BC', signalDbm: -45, encrypted: true, cipher: 'WPA2-PSK', vulnerableToCracking: true });
/** 当下地点能扫到哪些 AP（纯表：同一地点两次扫描结果必须逐字相同）。 */
export function wirelessAccessPointsOf(location) {
    const loc = String(location == null ? 'street' : location);
    const list = [Object.assign({}, AP_PUBLIC), Object.assign({}, AP_CORP)];
    if (loc.indexOf('cafe') >= 0 || loc.indexOf('office') >= 0) list.push(Object.assign({}, AP_STAFF));
    return list;
}
export function wirelessScanOf(location, nowMs) {
    const aps = wirelessAccessPointsOf(location);
    return {
        scannedAt: numOrNull(nowMs),
        location: String(location == null ? 'street' : location),
        apCount: aps.length,
        accessPoints: aps,
    };
}

/* ══════════════ 物理残损档位（表 + 叙述句，单一真源） ══════════════ */
export const HW_DAMAGE_NOTE = '[手机硬件物理残损] 屏幕边缘布满裂痕，触控操作偶有迟滞。';
export const HW_DAMAGE_LEVELS = Object.freeze({
    mild: Object.freeze({ cracksCount: 2, touchDeadZone: false, batteryDrainRate: 1.0 }),
    severe: Object.freeze({ cracksCount: 7, touchDeadZone: true, batteryDrainRate: 2.5 }),
    critical: Object.freeze({ cracksCount: 15, touchDeadZone: true, batteryDrainRate: 5.0, speakerStatic: true }),
});
/** 残损程度 → 界面/判定用的一摭字段。认不出的程度一律按 mild（不报错、但不假装更严重）。 */
export function damageProfileOf(damageLevel) {
    const key = String(damageLevel == null ? '' : damageLevel);
    const known = Object.prototype.hasOwnProperty.call(HW_DAMAGE_LEVELS, key) ? key : 'mild';
    const dmg = HW_DAMAGE_LEVELS[known];
    return {
        healthStatus: known,
        cracksOverlayActive: true,
        cracksCount: dmg.cracksCount,
        hasDeadZone: dmg.touchDeadZone,
        batteryDrainFactor: dmg.batteryDrainRate,
        speakerStatic: dmg.speakerStatic === true,
        narrativeNote: HW_DAMAGE_NOTE,
    };
}

/* ══════════════ 电源：放电表 + 档位 + 提示词 ══════════════ */
/** 每分钟掉电表（一张表做三处电源模型的唯一真源）。 */
export const HW_DRAIN_RATE = Object.freeze({
    STANDBY: 0.05,
    CHAT_SCREEN_ON: 0.3,
    FORENSIC_DECRYPT: 0.8,
    GPS_NAVIGATION: 0.8,
    VIDEO_CALL: 1.2,
    '3D_GAMING': 1.2,
});
export const HW_DRAIN_FALLBACK = 0.05;
/** 省电系数（超省电只留 15% 功耗）。 */
export const HW_SAVE_FACTOR = Object.freeze({ ULTRA: 0.15, SAVE: 0.5 });
export const HW_CHARGE = Object.freeze({ DEFAULT_WATTS: 30, TEMP_STEP: 0.2, TEMP_CEILING: 45 });
/** 低电量提示线（与超省电线分开：一个是「看到红图标」，一个是「要断联」）。 */
export const HW_LOW_BATTERY_LINE = 15;

export function drainRateOf(activityType) {
    const k = String(activityType == null ? '' : activityType);
    return Object.prototype.hasOwnProperty.call(HW_DRAIN_RATE, k) ? HW_DRAIN_RATE[k] : HW_DRAIN_FALLBACK;
}

/** 初始电源状态（时间由调用方给）。 */
export function basePowerState() {
    return {
        batteryLevel: 85,
        isCharging: false,
        chargingPowerWatts: 0,
        powerSaveMode: false,
        ultraPowerSaveMode: false,
        temperatureCelsius: 32.5,
        scheduledRtcWakeups: [],
        updatedAt: null,
    };
}

/**
 * 电源档位的**目标值**（只算目标，不看现值、不管滞回）。
 *   · 读不到电量 → null（不表态）；
 *   · 21..30% → null（滞回区：不表态 = 保持现值，不是「关掉」）；
 *   · 插着电且 ≤20% → 省电但**不进超省电**（插着电还说「濒临关机」是假故障，
 *     修前三条分支全带 `!isCharging`，于是插电到 10% 仍停在黑白极限模式）；
 *   · 否则按 5 / 20 / 30 三条线。
 */
export function powerTargetOf(batteryLevel, isCharging) {
    const b = numOrNull(batteryLevel);
    if (b === null) return null;
    const charging = isCharging === true;
    if (b <= HW_POWER.ULTRA) return { powerSaveMode: true, ultraPowerSaveMode: charging ? false : true };
    if (b <= HW_POWER.SAVE) return { powerSaveMode: true, ultraPowerSaveMode: false };
    if (b > HW_POWER.RESTORE) return { powerSaveMode: false, ultraPowerSaveMode: false };
    return null;
}

/** 插电低电量的那句（不是「濒临关机」，是「在充电但仍很低」）。 */
export const HW_POWER_NOTICE = Object.freeze({
    DEAD:
        '【手机电源严重耗尽 · 强制黑屏关机】\n' +
        '手机电量降为 0%，屏幕已强制黑屏熄灭并关机！\n' +
        '指令要求：角色无法再看手机屏幕或发送任何信息。必须将注意力转移到现实物理环境中（如急躁地四处寻找充电线、向路人借充电宝，或因突发断联而陷入不安）。',
    ULTRA:
        '【手机电池极限告警 · 濒临关机（剩余 {b}%）】\n' +
        '手机已强制进入黑白极限省电模式，所有后台通信已被切断，仅保留紧急电话功能！\n' +
        '指令要求：发话角色能感知到随时断电失联的紧迫感，讲话必须长话短说，快速交代核心关键信息，避免长篇大论。',
    LOW:
        '【手机低电量提示（剩余 {b}%）】\n' +
        '屏幕顶端电池图标呈红色闪烁，系统弹出低电量警告。角色可在对话或旁白中带出一句查看剩余电量或想要充电的动作细节。',
    CHARGING:
        '【手机已接电源 · 充电中（剩余 {b}%）】\n' +
        '手机屏幕亮起充电提示并伴有震动，电量正在回升。角色可以带出插线、借到充电宝、盯着电量数字回涨等细节。',
});

/**
 * 电源提示词（给生成侧）。
 * ★ 不表态就闭嘴：电量读不到时不编危机；插着电不报「濒临关机」。
 */
export function powerDirectivesOf(state) {
    if (!plain(state)) return '';
    const b = numOrNull(state.batteryLevel);
    if (b === null) return '';
    const fill = (tpl) => tpl.replace('{b}', String(b));
    if (b <= 0) return HW_POWER_NOTICE.DEAD;
    if (state.isCharging === true) {
        return b <= HW_POWER.SAVE ? fill(HW_POWER_NOTICE.CHARGING) : '';
    }
    if (state.ultraPowerSaveMode === true || b <= HW_POWER.ULTRA) return fill(HW_POWER_NOTICE.ULTRA);
    if (b <= HW_LOW_BATTERY_LINE) return fill(HW_POWER_NOTICE.LOW);
    return '';
}

/** 一位小数（温度读数统一精度，免得 32.50000001 这种数进提示词）。 */
const round1 = (n) => Math.round(n * 10) / 10;

/**
 * 推进一段时间的电量（**返新状态，不改入参**）。
 *   · 电量读不到 → 不推进、不拿 0 顶替（0 会被读成「已关机」）；
 *   · 充电增益按瓦数算（插着电也照常推进，修前 class 版充电时直接 return，温度与历史全停摆）；
 *   · 模式切换交给 powerModeOf，且只有 changed 才写 ——— 「滞回区不动」是刻意行为。
 */
export function applyDrain(prev, opts, nowMs) {
    const s = plain(prev) ? prev : {};
    const o = plain(opts) ? opts : {};
    const out = Object.assign(basePowerState(), s);
    const level = numOrNull(s.batteryLevel);
    if (level === null) {
        const t0 = numOrNull(nowMs);
        if (t0 !== null) out.updatedAt = t0;
        return out;
    }
    const rawMin = numOrNull(o.elapsedMinutes);
    const mins = rawMin === null || rawMin <= 0 ? 10 : rawMin;
    const charging = o.charging === true;
    let next = level;
    if (charging) {
        const rawW = numOrNull(o.chargerWatts);
        const watts = rawW === null || rawW <= 0 ? HW_CHARGE.DEFAULT_WATTS : rawW;
        next = clamp(level + Math.max(1, Math.round((watts / 60) * mins * 1.5)), 0, 100);
        out.chargingPowerWatts = watts;
        const temp = numOrNull(s.temperatureCelsius);
        out.temperatureCelsius =
            temp === null ? null : clamp(round1(temp + HW_CHARGE.TEMP_STEP * mins), 0, HW_CHARGE.TEMP_CEILING);
    } else {
        const factor =
            s.ultraPowerSaveMode === true
                ? HW_SAVE_FACTOR.ULTRA
                : s.powerSaveMode === true
                  ? HW_SAVE_FACTOR.SAVE
                  : 1;
        const loss = Math.max(1, Math.round(drainRateOf(o.activityType) * factor * mins));
        next = clamp(level - loss, 0, 100);
        out.chargingPowerWatts = 0;
    }
    out.batteryLevel = next;
    out.isCharging = charging;
    const mode = powerModeOf(next, charging, s);
    out.powerSaveMode = mode.powerSaveMode;
    out.ultraPowerSaveMode = mode.ultraPowerSaveMode;
    const t = numOrNull(nowMs);
    if (t !== null) out.updatedAt = t;
    return out;
}

/* ══════════════ 蓝牙外设（告警按当前场强算，不按历史） ══════════════ */
export const BLE_DEVICE_TYPE = Object.freeze({
    EARPHONE: 'EARPHONE',
    SMARTWATCH: 'SMARTWATCH',
    SMART_LOCK: 'SMART_LOCK',
    CAR_HUD: 'CAR_HUD',
});
export const BLE = Object.freeze({
    OUT_OF_RANGE_DBM: -85,
    NEAR_LOCK_DBM: -60,
    RSSI_MIN: -95,
    RSSI_MAX: -30,
    MAX_ALERTS: 8,
});

/** 一只外设的归一形状（读不到就 null，不拿 0 顶替：0dBm 是贴着天线，不是没量过）。 */
export function baseBleDevice(spec) {
    const s = plain(spec) ? spec : {};
    const rssi = numOrNull(s.rssi);
    const battery = numOrNull(s.battery);
    return {
        deviceId: String(s.deviceId == null ? '' : s.deviceId),
        name: String(s.name == null || s.name === '' ? '未知蓝牙设备' : s.name),
        deviceType: String(s.deviceType == null ? BLE_DEVICE_TYPE.EARPHONE : s.deviceType),
        rssi: rssi === null ? null : clamp(rssi, BLE.RSSI_MIN, BLE.RSSI_MAX),
        connected: s.connected !== false,
        battery: battery === null ? null : clamp(battery, 0, 100),
    };
}

export function baseBleMatrixState() {
    return { isBluetoothEnabled: true, pairedDevices: {}, proximityAlerts: [] };
}

/** 注册/重登外设（返新状态；同一 deviceId 重登不会留下旧告警）。 */
export function registerDeviceIn(prev, spec) {
    const s = plain(prev) ? prev : {};
    const out = baseBleMatrixState();
    out.isBluetoothEnabled = s.isBluetoothEnabled !== false;
    out.pairedDevices = Object.assign({}, plain(s.pairedDevices) ? s.pairedDevices : {});
    out.proximityAlerts = Array.isArray(s.proximityAlerts)
        ? s.proximityAlerts.filter((a) => !plain(a) || String(a.deviceId) !== String(plain(spec) ? spec.deviceId : ''))
        : [];
    const dev = baseBleDevice(spec);
    if (!dev.deviceId) return out;
    out.pairedDevices[dev.deviceId] = dev;
    return out;
}

/**
 * 更新场强（返新状态）。
 *   · 场强走弱到 -85dBm 以下 → 记一条告警（同一设备只留一条，不刷屏）；
 *   · 场强回到范围内 → **把该设备的告警清掉**：修前告警只进不出，外设已恢复还会一直说「正脱离感应范围」。
 */
export function rssiUpdateIn(prev, deviceId, newRssi) {
    const s = plain(prev) ? prev : {};
    const out = baseBleMatrixState();
    out.isBluetoothEnabled = s.isBluetoothEnabled !== false;
    out.pairedDevices = Object.assign({}, plain(s.pairedDevices) ? s.pairedDevices : {});
    out.proximityAlerts = Array.isArray(s.proximityAlerts) ? s.proximityAlerts.slice() : [];
    const id = String(deviceId == null ? '' : deviceId);
    const dev = plain(out.pairedDevices[id]) ? out.pairedDevices[id] : null;
    const rssi = numOrNull(newRssi);
    if (!dev) return out;
    if (rssi !== null) dev.rssi = clamp(rssi, BLE.RSSI_MIN, BLE.RSSI_MAX);
    const weak = rssi !== null && rssi <= BLE.OUT_OF_RANGE_DBM && dev.connected !== false;
    out.proximityAlerts = out.proximityAlerts.filter((a) => !plain(a) || String(a.deviceId) !== id);
    if (weak) {
        out.proximityAlerts.push({ deviceId: id, name: dev.name, alert: 'DEVICE_OUT_OF_RANGE', rssi: dev.rssi });
    }
    if (out.proximityAlerts.length > BLE.MAX_ALERTS) {
        out.proximityAlerts = out.proximityAlerts.slice(-BLE.MAX_ALERTS);
    }
    return out;
}

/** 蓝牙外设提示词。★ 弱场报警按**当前**场强算，不按历史告警行。 */
export function bleDirectivesOf(state) {
    if (!plain(state) || state.isBluetoothEnabled === false) return '';
    const devices = Object.values(plain(state.pairedDevices) ? state.pairedDevices : {}).filter(
        (d) => plain(d) && d.connected !== false,
    );
    const lines = [];
    for (const d of devices) {
        const name = String(d.name == null ? '未知蓝牙设备' : d.name);
        const bat = numOrNull(d.battery);
        const batText = bat === null ? '电量未知' : `电量 ${bat}%`;
        if (d.deviceType === BLE_DEVICE_TYPE.EARPHONE) {
            lines.push(
                `- 骨传导私密耳机已连接（设备：[${name}]，${batText}）。角色所有通话与语音播放均为私密耳语，旁人完全听不到声音。`,
            );
        } else if (d.deviceType === BLE_DEVICE_TYPE.SMART_LOCK) {
            const rssi = numOrNull(d.rssi);
            if (rssi !== null && rssi >= BLE.NEAR_LOCK_DBM) {
                lines.push(
                    `- 智能感应门锁 [${name}] 进入极近距离（信号强），手机 NFC/BLE 鉴权成功，门锁已发出清脆解锁蜂鸣。`,
                );
            }
        }
        const rssi2 = numOrNull(d.rssi);
        if (rssi2 !== null && rssi2 <= BLE.OUT_OF_RANGE_DBM) {
            lines.push(`- 距离告警：智能外设 [${name}] 信号微弱（${rssi2} dBm），正脱离安全感应范围！`);
        }
    }
    if (!lines.length) return '';
    return (
        '【手机外设物联网拓扑 · 近场硬件感知】\n' +
        lines.join('\n') +
        '\n指令要求：结合上述近场硬件状态演绎发话细节（如轻按耳机悄声低语、随手推开解锁的门扉等）。'
    );
}

/* ══════════════ 屏幕残损与触控衰减 ══════════════ */
export const SCREEN = Object.freeze({
    CRACK_LINE: 10,
    HEAVY_CRACK_LINE: 20,
    TEXT_GLITCH_LINE: 50,
    HEAVY_SEVERITY_LINE: 70,
    MAX_SEVERITY: 100,
    OLED_MAX_PX: 300,
    GLITCH_EVERY: 5,
});
/** 磕碰留下的默认触控死区（只一张表：同一个区不能被磕两次就记两条）。 */
export const DEAD_ZONE_SEND = Object.freeze({
    zoneName: '屏幕右上角发送键区域',
    xMin: 0.75,
    xMax: 1.0,
    yMin: 0.85,
    yMax: 1.0,
});

export function baseScreenDamageState() {
    return {
        screenCracked: false,
        crackSeverity: 0,
        oledLeakBleedRadiusPx: 0,
        deadTouchZones: [],
        speakerDistortion: false,
    };
}

/**
 * 磕一下（**返新状态，不改入参**）。
 *   · 10J 以下 → 不变（轻碰不该留痕）；
 *   · 10..19J → 裂纹 +25；20J 以上 → 裂纹 +3.5×J、漏液 +5×J、破音、加一块触控死区；
 *   · 死区按 zoneName **去重**：修前每磕一次就往数组里 push 一条同名区，磕两次屏就变成
 *     「死区（屏幕右上角发送键区域、屏幕右上角发送键区域）」——用户看到的是两个区，实际只有一个。
 */
export function impactIn(prev, impactJoules) {
    const s = plain(prev) ? prev : {};
    const out = Object.assign(baseScreenDamageState(), s);
    out.deadTouchZones = Array.isArray(s.deadTouchZones) ? s.deadTouchZones.slice() : [];
    const j = numOrNull(impactJoules);
    if (j === null || j <= 0) return out;
    const sev = numOrNull(out.crackSeverity);
    const base = sev === null ? 0 : sev;
    const oled = numOrNull(out.oledLeakBleedRadiusPx);
    const oledBase = oled === null ? 0 : oled;
    if (j >= SCREEN.HEAVY_CRACK_LINE) {
        out.screenCracked = true;
        out.crackSeverity = clamp(base + Math.round(j * 3.5), 0, SCREEN.MAX_SEVERITY);
        out.oledLeakBleedRadiusPx = clamp(oledBase + Math.round(j * 5), 0, SCREEN.OLED_MAX_PX);
        out.speakerDistortion = true;
        if (!out.deadTouchZones.some((z) => plain(z) && z.zoneName === DEAD_ZONE_SEND.zoneName)) {
            out.deadTouchZones.push(Object.assign({}, DEAD_ZONE_SEND));
        }
    } else if (j >= SCREEN.CRACK_LINE) {
        out.screenCracked = true;
        out.crackSeverity = clamp(base + 25, 0, SCREEN.MAX_SEVERITY);
    }
    return out;
}

/** 确定性抖动（0..1）：不取随机源，同一输入两次结果相同，判据里可断言。 */
const detJitter = (i, sev) => {
    const x = Math.sin(i * 12.9898 + sev * 78.233) * 43758.5453;
    return x - Math.floor(x);
};

/**
 * 残屏下的打字结果（碎屏严重度 >=50 才会跳字）。
 *   · 抖动源可注入（`rand`），默认用确定性抖动：内核零随机；
 *   · 句首不插「触控跳击」：修前 `i % 5 === 0` 对 i=0 也成立，第一个字就被吞成了误触标记。
 */
export function degradedTypingIn(state, inputText, rand) {
    const s = plain(state) ? state : {};
    const text = String(inputText == null ? '' : inputText);
    const sev = numOrNull(s.crackSeverity);
    if (s.screenCracked !== true || sev === null || sev < SCREEN.TEXT_GLITCH_LINE || !text) return text;
    const draw = typeof rand === 'function' ? rand : (i) => detJitter(i, sev);
    let degraded = '';
    for (let i = 0; i < text.length; i += 1) {
        if (i > 0 && i % SCREEN.GLITCH_EVERY === 0 && draw(i) < sev / 150) {
            degraded += '…[触控跳击]…';
        }
        degraded += text[i];
    }
    return degraded;
}

/** 屏幕残损提示词：三档说三句不同的话（修前三档共用一句「偶有迟滞」）。 */
export function screenDamageDirectivesOf(state) {
    if (!plain(state) || state.screenCracked !== true) return '';
    const sev = numOrNull(state.crackSeverity);
    const s = sev === null ? 0 : sev;
    const details = [];
    if (s >= SCREEN.HEAVY_SEVERITY_LINE) {
        details.push('- 屏幕布满放射状蜘蛛网碎裂纹，右上角已有大片紫黑色 OLED 漏液盲斑遮挡视线。');
    } else if (s >= SCREEN.TEXT_GLITCH_LINE) {
        details.push('- 外屏玻璃出现明显的贯穿裂痕，划过屏幕时玻璃碴轻微刺手，打字开始跳字。');
    } else {
        details.push('- 屏幕边角有一道细裂纹，正常滑动不受影响，只在强光下看得见。');
    }
    const zones = Array.isArray(state.deadTouchZones) ? state.deadTouchZones : [];
    if (zones.length > 0) {
        const names = zones.map((z) => (plain(z) && z.zoneName ? String(z.zoneName) : '未知区域'));
        details.push(`- 触控屏存在死区（${names.join('、')}），需要反复重重按压数次才能偶发响应。`);
    }
    if (state.speakerDistortion === true) {
        details.push('- 扬声器受震破损，外放或听筒传出的声音伴随刺耳的金属嘶嘶杂音。');
    }
    return (
        '【手机物理残损 · 屏幕碎裂与触控衰减】\n' +
        details.join('\n') +
        '\n指令要求：发话角色在操作手机时必须展现出真实残损受阻细节（如皱眉侧过屏幕避开漏液黑斑、手指被碎玻璃扎痛、反复重按触控不灵敏的按键等）。'
    );
}

/* ══════════════ 动态耗电模型（原 class：DynamicPowerBatteryPhysics） ══════════════ */
export const DYNAMIC_POWER_DEFAULTS = Object.freeze({
    initialPercent: 88,
    lowPowerThreshold: 20,
    criticalPowerThreshold: 5,
    idleDrainPerHour: 1.2,
    brightnessDefault: 0.6,
    brightnessMin: 0.1,
    appsDefault: 1,
    minutesDefault: 15,
    tempBaseC: 30,
    tempPerAppC: 1.8,
    tempPerBrightnessC: 2.5,
    savedFactor: 0.35,
});

/** 动态耗电一步（返新读数，不改入参）。阀值、默认亮度、默认 App 数均走 options —— 修前低电提示写死 `<= 20`，与配置项不一份。 */
export function dynamicDrainStep(prev, metrics, opts) {
    const p = plain(prev) ? prev : {};
    const m = plain(metrics) ? metrics : {};
    const o = Object.assign({}, DYNAMIC_POWER_DEFAULTS, plain(opts) ? opts : {});
    const level0 = numOrNull(p.batteryLevel);
    const low0 = p.isLowPowerModeActive === true;
    if (level0 === null) {
        return {
            batteryLevel: null,
            temperatureC: numOrNull(p.temperatureCelsius),
            isLowPowerMode: low0,
            isCritical: false,
            promptDirective: null,
            charging: p.isCharging === true,
        };
    }
    const critical = level0 <= o.criticalPowerThreshold;
    if (p.isCharging === true) {
        /* 充电中不做放电推算（电量只会涨，由 plugInOf 管），但也不假装读数没变：明确回 charging。 */
        return {
            batteryLevel: level0,
            temperatureC: numOrNull(p.temperatureCelsius),
            isLowPowerMode: low0,
            isCritical: critical,
            promptDirective: critical
                ? `【电量极度垂危·${level0}%】手机已接电源并开始回充，但电量仍低，屏幕依旧泛白闪烁。`
                : null,
            charging: true,
        };
    }

    const rawMin = numOrNull(m.elapsedMinutes);
    const mins = rawMin === null || rawMin <= 0 ? o.minutesDefault : rawMin;
    /* 亮度 0 是合法的「最暗」，不能当成「没填」而回退0.6（修前 `Number(x) || 0.6` 就是这个坑）。 */
    const rawBright = numOrNull(m.screenBrightness);
    const bright = clamp(
        rawBright === null ? o.brightnessDefault : rawBright,
        o.brightnessMin,
        1.0,
    );
    const rawApps = numOrNull(m.activeAppCount);
    const apps = Math.max(0, Math.floor(rawApps === null ? o.appsDefault : rawApps));

    const baseDrain = (o.idleDrainPerHour / 60) * mins;
    const screenDrain = ((bright * 3.5) / 60) * mins;
    const cpuDrain = ((apps * 0.8) / 60) * mins;
    let total = baseDrain + screenDrain + cpuDrain;
    /* 节电系数按**旧**档位算，再判新档位：一步的滞后是物理滞后，不是 bug（注释写清免得被当错）。 */
    if (low0) total *= o.savedFactor;

    const next = Math.max(0, Number((level0 - total).toFixed(1)));
    const temp = Number(
        (o.tempBaseC + apps * o.tempPerAppC + bright * o.tempPerBrightnessC).toFixed(1),
    );
    const isLow = low0 || next <= o.lowPowerThreshold;
    const isCritical = next <= o.criticalPowerThreshold;
    const promptDirective = isCritical
        ? `【电量极度垂危·${next}%】手机即将因电量耗尽自动关机，屏幕泛白闪烁，触控反馈减弱。`
        : next <= o.lowPowerThreshold
          ? `【低电量告警·${next}%】电池图标变黄，系统进入极简省电状态。`
          : null;
    return {
        batteryLevel: next,
        temperatureC: temp,
        isLowPowerMode: isLow,
        isCritical,
        promptDirective,
        charging: false,
    };
}

/** 插上充电器（返新读数）：>30% 时退出低功耗（与 powerTargetOf 共用 30% 这条线）。 */
export function plugInOf(prev, fastCharge) {
    const p = plain(prev) ? prev : {};
    const level = numOrNull(p.batteryLevel);
    const gain = fastCharge === true ? 25 : 12;
    const next = level === null ? null : Math.min(100, Number((level + gain).toFixed(1)));
    const low = p.isLowPowerModeActive === true;
    return {
        batteryLevel: next,
        isCharging: true,
        isLowPowerModeActive: next !== null && next > HW_POWER.RESTORE ? false : low,
        temperatureCelsius: numOrNull(p.temperatureCelsius),
    };
}

/* ══════════════ 多阶热动力学（原 class：ThermodynamicsBatteryPhysicsSim） ══════════════ */
export const THERMO_DEFAULTS = Object.freeze({
    ambientTempC: 22.0,
    batteryHealth: 88,
    initialLevel: 65,
    startTempC: 26.0,
    throttleTempC: 42.0,
    coldAmbientC: -10.0,
    coldJumpLevel: 1,
    smoothPrev: 0.7,
    smoothTarget: 0.3,
    drainBase: 0.1,
    loadDefault: 0.2,
    heatPerLoad: 20.0,
    fastChargeHeatC: 8.0,
});

export function baseThermoState() {
    return {
        currentTempC: THERMO_DEFAULTS.startTempC,
        batteryLevel: THERMO_DEFAULTS.initialLevel,
        isThrottling: false,
        isPowerCutOff: false,
    };
}

/**
 * 热力学一步（返新读数，不改入参）。
 *   · cpuLoad 读不到才用 0.2：修前 `Number(load.cpuLoad || 0.2)` 把**0 负载**也当成了 0.2；
 *   · 极寒跳电只在 `batteryLevel > 5` 时发生（已经 0% 的手机不会因寒冷「涨」到 1%）；
 *   · `isPowerCutOff` 可以复位：修前一旦为 true 就永真，回温后读数还在说「屏幕黑屏无法响应」。
 */
export function thermoStep(prev, load, opts) {
    const p = Object.assign(baseThermoState(), plain(prev) ? prev : {});
    const l = plain(load) ? load : {};
    const o = Object.assign({}, THERMO_DEFAULTS, plain(opts) ? opts : {});
    const ambientRaw = numOrNull(l.ambientTempC);
    const ambient = ambientRaw === null ? o.ambientTempC : ambientRaw;
    const cpuRaw = numOrNull(l.cpuLoad);
    const cpu = clamp(cpuRaw === null ? o.loadDefault : cpuRaw, 0, 1);
    const fastCharge = l.isFastCharging === true;

    const target = ambient + cpu * o.heatPerLoad + (fastCharge ? o.fastChargeHeatC : 0);
    const temp0 = numOrNull(p.currentTempC);
    const prevTemp = temp0 === null ? o.startTempC : temp0;
    p.currentTempC = Number((prevTemp * o.smoothPrev + target * o.smoothTarget).toFixed(1));
    p.isThrottling = p.currentTempC >= o.throttleTempC;

    const level0 = numOrNull(p.batteryLevel);
    const level = level0 === null ? null : level0;
    if (level !== null) {
        const frozen = ambient <= o.coldAmbientC;
        if (frozen && level > 5) {
            p.batteryLevel = o.coldJumpLevel;
            p.isPowerCutOff = true;
        } else {
            const drain = o.drainBase * (1 + cpu * 2);
            p.batteryLevel = Math.max(0, Number((level - drain).toFixed(1)));
            p.isPowerCutOff = p.batteryLevel <= 0;
        }
    }
    return {
        currentTempC: p.currentTempC,
        batteryLevel: p.batteryLevel,
        isThrottling: p.isThrottling,
        isPowerCutOff: p.isPowerCutOff,
    };
}

/** 热力学提示词：温控降频与断电分开说（修前温控与电量挤在同一行，降频正在发生看不出来）。 */
export function thermoPromptOf(state) {
    const s = plain(state) ? state : {};
    const level = numOrNull(s.batteryLevel);
    const temp = numOrNull(s.currentTempC);
    const cutoff = s.isPowerCutOff === true;
    const throttling = s.isThrottling === true;
    if (!cutoff && !throttling && (level === null || level > HW_POWER.SAVE)) return '';
    const lines = ['【手机物理硬件状态告警】'];
    if (cutoff) {
        lines.push('- [硬件关机] 电池因严寒电压骤降或耗尽，手机屏幕瞬间黑屏，无法响应！');
    } else {
        lines.push(`- 电池电量: ${level === null ? '未知' : level + '%'} | 机身温度: ${temp === null ? '未知' : temp + '℃'}`);
        if (throttling) lines.push('- [温控降频] 机身已发烫，系统正在降频，动画与输入响应都变卡。');
    }
    return lines.join('\n');
}
