/* ============================================================
 * device-faces.js — 硬件面 / 网络面（R27-O5 · R27-O7 的「引擎 → 面」接线）
 * ------------------------------------------------------------
 * 病灶（本轮实测，不是推测）：
 *   `apps/hardware/` 9 件 1216 行、`apps/network/` 8 件 590 行，交互 0、render 0、
 *   没有任何 `*View` 类 —— 引擎全在，玩家面一个都没有。用户能看到的只有诊断页里
 *   那张「电池与性能」卡，而它读的是 `batteryPerfFace`，与 `hardware-core` 无关。
 *
 * 本文件只做三件事，**不复制内核里任何阈值或梯子**：
 *   ① 把宿主环境（navigator 给的那点东西）折成 `applyEnvironment` 的入参；
 *   ② 调内核拿状态（信号→制式、电量、电源档、AP 扫描、提示词）；
 *   ③ 排成 `{ label, ok, value, why }` 行 —— ok=false 一律带**原因**，绝不用 0 顶替。
 *
 * 口径（与全仓一致，逐条可复核）：
 *   · 「读不到」≠「是 0」：`signalBars=null` 不许印成 0 格，`batteryLevel=null` 不许印成 0%
 *     （0% 会被读成「已关机」，0 格会被读成「无服务」）；
 *   · 制式只走 `networkTypeFor` 这一条梯子：WiFi 与蜂窝格无关，格数读不到不动制式；
 *   · 视图不自拼结论：一句话总述（`line`）也在这里算，视图只转义输出。
 * ============================================================ */
'use strict';
import {
    NETWORK_TYPE, HW_SIGNAL_MAX, HW_WEAK_BARS, HW_LOW_BATTERY, HW_MOTION,
    baseHardwareState, applyEnvironment, powerModeOf, promptDirectivesOf,
    wirelessScanOf, damageProfileOf, baseScreenDamageState,
} from '../hardware/hardware-core.js';

const NETWORK_LABEL = Object.freeze({
    [NETWORK_TYPE.WIFI]: 'Wi-Fi',
    [NETWORK_TYPE.CELL_5G]: '5G',
    [NETWORK_TYPE.CELL_4G]: '4G',
    [NETWORK_TYPE.CELL_2G]: '2G',
    [NETWORK_TYPE.NO_SERVICE]: '无服务',
});
const MOTION_LABEL = Object.freeze({
    [HW_MOTION.STATIONARY]: '静止',
    [HW_MOTION.WALKING]: '移动中',
    [HW_MOTION.VIOLENT_IMPACT]: '剧烈冲击',
});
const netLabel = (t) => NETWORK_LABEL[t] || String(t == null ? '' : t) || '读不到';
const motionLabel = (m) => MOTION_LABEL[m] || String(m == null ? '' : m) || '读不到';
const numOrNull = (v) => {
    if (v === null || v === undefined || v === '') return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
};

/** 宿主环境 → `applyEnvironment` 的 prev / env 两包（纯函数，便于逐档造）。 */
function envPacks(env) {
    const e = (env && typeof env === 'object') ? env : {};
    const prev = Object.assign(baseHardwareState(), {
        batteryLevel: numOrNull(e.batteryLevel),
        isCharging: e.charging === true,
        signalBars: numOrNull(e.signalBars),
        networkType: (e.networkType === undefined || e.networkType === null) ? null : e.networkType,
        ambientLightLux: numOrNull(e.ambientLightLux),
        updatedAt: null,
    });
    const step = {
        signalBars: numOrNull(e.signalBars),
        networkType: (e.networkType === undefined || e.networkType === null) ? null : e.networkType,
        batteryDelta: 0,
        isMoving: e.isMoving === true,
        impactDetected: e.impactDetected === true,
    };
    return { prev, step };
}

/**
 * 网络面：制式 / 信号格 / Wi-Fi 扫描 / 无服务判定 / 提示词。
 * @param {object} env 宿主环境（batteryLevel, charging, signalBars, networkType, location, ...）
 * @param {number|null} nowMs 时间由调用方给（读不到就是 null，不写 Date.now 冒充）
 */
export function networkFace(env, nowMs) {
    const { prev, step } = envPacks(env);
    const state = applyEnvironment(prev, step, nowMs);
    const bars = state.signalBars;
    const rows = [];
    rows.push({
        label: '网络制式', ok: !!state.networkType,
        value: netLabel(state.networkType),
        why: state.networkType ? '' : '内核没给出制式（信号与声明都读不到）',
    });
    rows.push(bars === null ? {
        label: '信号格数', ok: false, value: '',
        why: '宿主没给信号格（没量过 ≠ 0 格）',
    } : {
        label: '信号格数', ok: true,
        value: String(bars) + ' / ' + String(HW_SIGNAL_MAX) + (bars <= HW_WEAK_BARS ? '（弱）' : ''),
        why: '',
    });
    const scan = wirelessScanOf((env && env.location) || 'street', nowMs);
    rows.push({
        label: 'Wi-Fi 扫描', ok: scan.apCount > 0,
        value: String(scan.apCount) + ' 个热点',
        why: scan.apCount > 0 ? '' : '这一地点没扫到任何 AP',
    });
    for (const ap of scan.accessPoints) {
        rows.push({
            label: '· ' + ap.ssid, ok: true,
            value: String(ap.signalDbm) + ' dBm · ' + (ap.encrypted ? (ap.cipher || '加密') : '开放'),
            why: '',
        });
    }
    const notice = promptDirectivesOf(state);
    rows.push({
        label: '叙事提示词', ok: true,
        value: notice || '（无：信号与电量都正常）',
        why: '',
    });
    const parts = [netLabel(state.networkType)];
    parts.push(bars === null ? '信号读不到' : ('信号 ' + String(bars) + '/' + String(HW_SIGNAL_MAX)));
    parts.push('AP ' + String(scan.apCount) + ' 个');
    return { line: parts.join(' · ') + (notice ? ' · ' + notice : ''), rows, state };
}

/**
 * 硬件面：电量 / 温度 / 信号 / 光照 / 运动 / 电源档 / 屏幕损伤。
 * @param {object} env 同上
 * @param {number|null} nowMs
 */
export function hardwareFace(env, nowMs) {
    const { prev, step } = envPacks(env);
    const state = applyEnvironment(prev, step, nowMs);
    const rows = [];
    const lvl = state.batteryLevel;
    rows.push(lvl === null ? {
        label: '电量', ok: false, value: '',
        why: '宿主没给电量（不拿 0% 顶替 —— 0% 会被读成已关机）',
    } : {
        label: '电量', ok: true,
        value: String(lvl) + '%' + (state.isCharging ? '（充电中）' : '')
            + (lvl <= HW_LOW_BATTERY ? '（低电）' : ''),
        why: '',
    });
    const mode = powerModeOf(lvl, state.isCharging, {});
    rows.push({
        label: '电源档位', ok: true,
        value: mode.ultraPowerSaveMode ? '超省电' : (mode.powerSaveMode ? '省电' : '正常'),
        why: '',
    });
    const temp = numOrNull(state.batteryTemperature);
    rows.push(temp === null ? {
        label: '电池温度', ok: false, value: '', why: '内核没给温度读数',
    } : {
        label: '电池温度', ok: true, value: temp.toFixed(1) + ' °C', why: '',
    });
    const lux = numOrNull(state.ambientLightLux);
    rows.push(lux === null ? {
        label: '环境光', ok: false, value: '', why: '宿主没给环境光（读不到 ≠ 全黑）',
    } : {
        label: '环境光', ok: true, value: String(Math.round(lux)) + ' lux', why: '',
    });
    rows.push({
        label: '运动状态', ok: !!state.motionState, value: motionLabel(state.motionState),
        why: state.motionState ? '' : '内核没给运动状态',
    });
    /* 屏幕损伤：档位表在内核里，这里只把「档位 + 一句话」原样印出来。 */
    try {
        const dmg = damageProfileOf(baseScreenDamageState());
        if (dmg) {
            rows.push({
                label: '屏幕损伤', ok: true,
                value: String(dmg.level == null ? '完好' : dmg.level) + (dmg.note ? ' · ' + String(dmg.note) : ''),
                why: '',
            });
        }
    } catch (_e) { /* 损伤档位读不到就不印这一行：宁缺不编 */ }
    const lvlText = lvl === null ? '电量读不到' : ('电量 ' + String(lvl) + '%');
    return {
        line: lvlText + ' · ' + netLabel(state.networkType) + ' · ' + motionLabel(state.motionState),
        rows,
        state,
    };
}

/**
 * 两面一起取（诊断页一次渲染只取一遍，避免同帧两套读数）。
 * @param {object} env 宿主环境
 * @param {number|null} nowMs
 */
export function collectDeviceFaces(env, nowMs) {
    const net = networkFace(env, nowMs);
    const hw = hardwareFace(env, nowMs);
    return {
        network: { line: net.line, rows: net.rows },
        hardware: { line: hw.line, rows: hw.rows },
    };
}

/** 从宿主 window 上取那点真环境（拿不到就是 undefined，绝不编数）。 */
export function envFromWindow(win) {
    const w = (win && typeof win === 'object') ? win : null;
    const nav = w && w.navigator ? w.navigator : null;
    const out = {};
    if (nav) {
        if (typeof nav.onLine === 'boolean') out.online = nav.onLine;
        /* 信号格与电量没有标准 Web API：真机侧由宿主桥注入（没有就留空 = 读不到） */
        if (typeof nav.connection === 'object' && nav.connection) {
            if (typeof nav.connection.downlink === 'number') out.downlinkMbps = nav.connection.downlink;
            if (typeof nav.connection.effectiveType === 'string') out.effectiveType = nav.connection.effectiveType;
        }
    }
    const bridge = w && w.VirtualPhone && w.VirtualPhone.hardwareEnv;
    if (bridge && typeof bridge === 'object') {
        if (numOrNull(bridge.batteryLevel) !== null) out.batteryLevel = numOrNull(bridge.batteryLevel);
        if (typeof bridge.charging === 'boolean') out.charging = bridge.charging;
        if (numOrNull(bridge.signalBars) !== null) out.signalBars = numOrNull(bridge.signalBars);
        if (bridge.networkType) out.networkType = bridge.networkType;
        if (bridge.location) out.location = bridge.location;
    }
    return out;
}