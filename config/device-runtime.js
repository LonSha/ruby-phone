// Narrative device simulation only: no physical hardware, crypto, network or shell access.
import Vault from '../apps/darknet/darknet-dual-domain-vault.js';
import Hardware from '../apps/hardware/hardware-signal-sensor-simulator.js';
import Push from '../apps/notifications/npc-autonomous-notification-synthesizer.js';
import Evidence from '../apps/investigation/cross-app-evidence-chain-matrix.js';
import Mesh from '../apps/network/offline-mesh-beacon-transceiver.js';
import Forensic from '../apps/investigation/cross-device-forensic-timeline-reconstructor.js';
import Security from '../apps/security/sandbox-file-encryption-leak-tracer.js';
import Voice from '../apps/audio/ai-voice-deepfake-tamper-detector.js';
import Power from '../apps/hardware/device-power-sleep-scheduler.js';
import Sim from '../apps/network/sim-card-carrier-imsi-switcher.js';
import Ble from '../apps/hardware/bluetooth-iot-peripheral-matrix.js';
import Shell from '../apps/security/local-sandbox-reverse-shell-executor.js';
import Damage from '../apps/hardware/physical-damage-touch-degradation-simulator.js';
import Airdrop from '../apps/network/offline-direct-p2p-file-airdrop-transceiver.js';
import Duress from '../apps/security/biometrics-duress-panic-wipe-vault.js';
import Orchestrator from '../apps/settings/virtual-device-contextual-orchestrator.js';
/* [v4.138.0 · V21 史诗级双计划] 新增 8 项拟真生活与极客子系统对接 */
import { scanWirelessEnvironment } from '../apps/hardware/rf-sniffer-matrix-engine.js';
import { createDarknetMarketState, purchaseDarknetItem } from '../apps/darknet/dual-domain-space-darknet-market.js';
import { crossExamineAlibi } from '../apps/investigation/forensic-timeline-clue-matrix.js';
import { simulatePhysicalDegradation } from '../apps/hardware/physical-damage-degradation-simulator.js';
import { executeGeekTerminalCommand } from '../apps/security/pixel-geek-terminal-sandbox.js';

export const DEVICE_RUNTIME_KEY = 'device_runtime_v1';
const LIMIT = 50;
const plain = v => !!v && typeof v === 'object' && !Array.isArray(v);
const clone = v => JSON.parse(JSON.stringify(v));
const factories = {
    vault: Vault.createInitialVaultState, hardware: Hardware.createInitialHardwareState,
    push: Push.createInitialNotificationEngineState, evidence: Evidence.createInitialEvidenceMatrixState,
    mesh: Mesh.createInitialMeshState, forensic: Forensic.createInitialForensicState,
    security: Security.createInitialFileSecurityState, voice: Voice.createInitialVoiceDetectorState,
    power: Power.createInitialPowerState, sim: Sim.createInitialSimCarrierState,
    ble: Ble.createInitialBleMatrixState, shell: Shell.createInitialShellSandboxState,
    damage: Damage.createInitialDamageState, airdrop: Airdrop.createInitialP2PAirdropState,
    duress: Duress.createInitialDuressVaultState,
    darknetMarket: createDarknetMarketState
};
function initial() {
    return { version: 1, enabled: false, injectToPrompt: false, revision: 0,
        lastTickAt: null, npcProfiles: [], active: [], modules: {} };
}
function decode(raw) {
    const obj = typeof raw === 'string' ? JSON.parse(raw) : clone(raw);
    if (!plain(obj) || obj.version !== 1 || !plain(obj.modules) || !Array.isArray(obj.active)) throw new Error('设备状态格式不兼容');
    return obj;
}
function read(storage) {
    const raw = storage?.get?.(DEVICE_RUNTIME_KEY, null);
    return raw == null ? initial() : decode(raw);
}
function moduleOf(state, id) {
    if (!factories[id]) throw new Error('未知子系统');
    if (!state.active.includes(id)) state.active.push(id);
    if (!state.modules[id]) state.modules[id] = factories[id]();
    const m = state.modules[id];
    if (id === 'vault' && !(m.darknetDossiers instanceof Map)) state.modules[id] = Vault.hydrateVaultState(m);
    if (id === 'evidence' && !(m.evidenceNodes instanceof Map)) {
        if (!Array.isArray(m.evidenceNodes)) throw new Error('证据档损坏');
        m.evidenceNodes = new Map(m.evidenceNodes.map(n => [n.id, n]));
    }
    return state.modules[id];
}
function pack(state) {
    const copy = { ...state, modules: { ...state.modules } };
    if (copy.modules.vault?.darknetDossiers instanceof Map) copy.modules.vault = Vault.serializeVaultState(copy.modules.vault);
    if (copy.modules.evidence?.evidenceNodes instanceof Map) copy.modules.evidence = { ...copy.modules.evidence, evidenceNodes: [...copy.modules.evidence.evidenceNodes.values()] };
    return clone(copy);
}
function trim(value) {
    if (value instanceof Map) {
        while (value.size > LIMIT) value.delete(value.keys().next().value);
    } else if (Array.isArray(value)) {
        if (value.length > LIMIT) value.splice(0, value.length - LIMIT);
        value.forEach(trim);
    } else if (plain(value)) {
        // Dictionaries in kernels are bounded as well as append-only logs.
        const keys = Object.keys(value);
        if (keys.length > 100) keys.slice(0, keys.length - 100).forEach(k => delete value[k]);
        Object.values(value).forEach(trim);
    }
}
function save(storage, state) {
    if (typeof storage?.set !== 'function') throw new Error('会话存储不可用');
    trim(state.modules);
    state.revision = (Number.isSafeInteger(state.revision) ? state.revision : 0) + 1;
    const packed = pack(state);
    if (storage.set(DEVICE_RUNTIME_KEY, packed) === false) throw new Error('设备状态保存失败');
    // PhoneStorage may signal a refused write by returning no value; verify its read face.
    if (JSON.stringify(read(storage)) !== JSON.stringify(packed)) throw new Error('设备状态写入未确认');
}
function required(p, key) {
    if (typeof p[key] !== 'string' || !p[key].trim() || p[key].length > 2000) throw new Error(`需要有效字段 ${key}`);
}
function checkArgs(p, example) {
    if (!plain(p)) throw new Error('参数必须是 JSON 对象');
    if (JSON.stringify(p).length > 12000) throw new Error('操作参数过长');
    for (const [k, v] of Object.entries(p)) {
        if (['__proto__', 'constructor', 'prototype'].includes(k)) throw new Error('非法字段');
        if (!(k in example)) throw new Error(`未知字段 ${k}`);
        if (typeof v !== typeof example[k]) throw new Error(`字段类型错误 ${k}`);
        if (typeof v === 'number' && (!Number.isFinite(v) || Math.abs(v) > 1e15)) throw new Error(`无效数字 ${k}`);
        if (typeof v === 'string' && (v.length > 2000 || ['__proto__', 'constructor', 'prototype'].includes(v))) throw new Error(`无效文本 ${k}`);
    }
}
// UI examples and dispatch use the same table. Each action executes an existing kernel.
const actions = {};
function action(id, module, label, example, requiredKeys, run) { actions[id] = { module, label, example, requiredKeys, run }; }
action('environment', 'hardware', '无线环境', { signalBars: 0, networkType: 'No_Service', batteryDelta: 0, impactDetected: false, isMoving: false }, [], (s,p) => Hardware.applyEnvironmentConditions(s,p));
action('power', 'power', '耗电/充电', { activityType: 'VIDEO_CALL', elapsedMinutes: 60, charging: false, chargerWatts: 30 }, [], (s,p) => { if (p.elapsedMinutes < 0 || p.elapsedMinutes > 1440 || p.chargerWatts < 0 || p.chargerWatts > 240) throw new Error('电源参数越界'); if (p.elapsedMinutes !== 0) Power.updateBatteryDrain(s,p); });
action('rtc', 'power', '剧情唤醒计划（不设系统闹钟）', { eventId: 'wake-1', wakeupTimestampMs: 1800000000000, purpose: '会面' }, ['eventId'], (s,p) => Power.scheduleRtcWakeup(s,p));
action('sim', 'sim', '切换 SIM', { slotId: 2 }, [], (s,p) => { if (![1,2].includes(p.slotId)) throw new Error('卡槽仅支持1或2'); Sim.switchActiveSimSlot(s,p.slotId); });
action('baseStation', 'sim', '模拟基站检测', { cellTowerId: 'scene-tower', signalProtocol: '2G', encryptionEnabled: false, forced2GDowngrade: true }, ['cellTowerId'], (s,p) => Sim.inspectBaseStationEnvironment(s,p));
action('peripheral', 'ble', '登记蓝牙外设', { deviceId: 'ear-1', name: '剧情耳机', deviceType: 'EARPHONE', rssi: -55, battery: 90 }, ['deviceId','name'], (s,p) => Ble.registerPeripheralDevice(s,p));
action('rssi', 'ble', '更新外设信号', { deviceId: 'ear-1', rssi: -90 }, ['deviceId'], (s,p) => { if (!Object.hasOwn(s.pairedDevices,p.deviceId)) throw new Error('请先登记外设'); Ble.updatePeripheralRssi(s,p.deviceId,p.rssi); });
action('shell', 'shell', '模拟终端（不运行真实命令）', { command: 'ping example.test' }, ['command'], (s,p) => Shell.executeSandboxCommand(s,p.command));
action('impact', 'damage', '模拟物理损伤', { impactJoules: 22, damageType: 'DROP_ON_CONCRETE' }, [], (s,p) => { if (p.impactJoules < 0 || p.impactJoules > 1000) throw new Error('撞击能量越界'); Damage.applyPhysicalImpact(s,p); });
action('peer', 'airdrop', '发现近场投送节点', { peerId: 'peer-1', peerName: '剧情节点', rssi: -48 }, ['peerId','peerName'], (s,p) => Airdrop.discoverP2PPeer(s,p));
action('airdrop', 'airdrop', '接收剧情文件', { transferId: 'transfer-1', senderPeerName: '剧情节点', fileName: '线索.txt', fileSizeMB: 2 }, ['transferId','senderPeerName','fileName'], (s,p) => { if (!s.nearbyDirectPeers.some(n => n.peerName === p.senderPeerName)) throw new Error('发送节点未发现'); if (s.incomingTransfers.some(t => t.transferId === p.transferId)) throw new Error('投送已接收'); if (p.fileSizeMB < 0 || p.fileSizeMB > 10000) throw new Error('文件大小越界'); return Airdrop.initiateIncomingP2PTransfer(s,p); });
action('authenticate', 'duress', '模拟 PIN/胁迫鉴权', { inputPin: '9999', fingerprintIndex: 0, currentGps: '未知（剧情未登记）' }, [], (s,p) => { const r = Duress.authenticateWithDuressDetection(s,p); if (!r.success) throw new Error('鉴权失败'); return { success: r.success, isDuress: r.isDuress }; });
action('wipe', 'duress', '清除本模拟器敏感条目（不可恢复）', { confirm: false, reason: '剧情恐慌擦除' }, [], (s,p,state) => { if (p.confirm !== true) throw new Error('必须显式确认'); Duress.triggerPanicWipe(s,p); for (const k of ['vault','security','shell','evidence','forensic','voice','airdrop']) { delete state.modules[k]; state.active = state.active.filter(id => id !== k); } });
action('domain', 'vault', '进入模拟暗域', { inputCode: '*#9981#*' }, ['inputCode'], (s,p) => { if (!Vault.switchDomain(s,p.inputCode)) throw new Error('暗域口令不匹配'); });
action('publicDomain', 'vault', '回到公开域', {}, [], s => Vault.triggerPanicMode(s));
action('dossier', 'vault', '写入模拟暗域档案（明文存储）', { id: 'dossier-1', title: '剧情线索', content: '仅存虚构内容', bountyScore: 0, burnAfterReading: false }, ['id','title'], (s,p) => { if (s.activeDomain !== 'darknet') throw new Error('请先进入暗域'); return Vault.storeDarknetDossier(s,p); });
action('evidence', 'evidence', '登记跨应用物证', { id: 'evidence-1', source: 'memo', actor: '角色甲', timestamp: 1800000000000, location: '钟楼', content: '剧情记录', isAlibi: true }, ['id','actor','location'], (s,p) => Evidence.registerEvidenceNode(s,p));
action('meshPeer', 'mesh', '发现 Mesh 邻居', { peerId: 'mesh-1', character: '角色乙', distanceMeters: 20 }, ['peerId','character'], (s,p) => { if (p.distanceMeters < 0 || p.distanceMeters > 10000) throw new Error('距离越界'); Mesh.registerNearPeer(s,p); });
action('meshSend', 'mesh', '发送剧情 Mesh 包', { sender: '我', recipient: '角色乙', message: '收到线索', hops: 3 }, ['sender','recipient','message'], (s,p) => { if (!s.meshEnabled) throw new Error('Mesh未开启'); return Mesh.transmitMeshPacket(s,p); });
action('forensic', 'forensic', '登记跨设备时序事件', { timestamp: 1800000000000, device: 'smartwatch', eventType: 'HEART_RATE', detail: '剧情测量', biometricHeartRate: 150 }, ['device','eventType'], (s,p) => Forensic.recordForensicEvent(s,p));
action('secureFile', 'security', '登记剧情敏感文件（无真实加密）', { fileId: 'file-1', name: '线索文件', classification: 'SECRET', isEncrypted: true }, ['fileId','name'], (s,p) => Security.registerSecureFile(s,p));
action('leak', 'security', '登记文件违规操作', { fileId: 'file-1', actor: '角色乙', action: 'SCREENSHOT_OR_TRANSFER' }, ['fileId','actor'], (s,p) => { if (!Object.hasOwn(s.vaultFiles,p.fileId)) throw new Error('文件未登记'); return Security.recordUnauthorizedAccess(s,p.fileId,p); });
action('voice', 'voice', '模拟音频特征审计', { clipId: 'clip-1', callerName: '角色甲', durationSec: 10, frequencyJitter: 0.001, phaseDiscontinuity: 0.8, spectralArtifactNoise: 0.9 }, ['clipId','callerName'], (s,p) => { for (const k of ['frequencyJitter','phaseDiscontinuity','spectralArtifactNoise']) if (p[k] < 0 || p[k] > 1) throw new Error('音频特征须在0..1'); return Voice.auditIncomingAudio(s,p); });
action('npc', 'push', '登记离线演化角色', { name: '角色甲', affinity: 85, role: 'friend' }, ['name'], (_s,p,state) => { state.npcProfiles = state.npcProfiles.filter(n => n.name !== p.name).concat(p).slice(-20); });
/* [v4.138.0 · V21 史诗级双计划] 新增 4 个高级极客与侦探物证操作接入 */
action('geekCmd', 'shell', '执行原生极客掌机终端命令', { command: 'help' }, ['command'], (_s, p) => executeGeekTerminalCommand(p.command));
action('rfScan', 'hardware', '嗅探无线电与环境 Wi-Fi 频谱', { rangeMeters: 50 }, [], (_s, p) => scanWirelessEnvironment(p.rangeMeters));
action('alibiCheck', 'evidence', '跨应用侦探物证链不在场证明对撞', { actor: '嫌疑人', targetTime: 1800000000000, marginMs: 300000 }, ['actor'], (_s, p, state) => crossExamineAlibi(p.actor, p.targetTime, Array.from(state.modules.evidence?.evidenceNodes?.values() || []), p.marginMs));
action('buyDarknet', 'darknetMarket', '在暗网黑市采购虚构情报', { itemId: 'item_zero_day' }, ['itemId'], (s, p) => purchaseDarknetItem(s, p.itemId));

export function deviceActionCatalog() {
    return Object.entries(actions).map(([id,a]) => ({ id, module: a.module, label: a.label, example: { ...a.example } }));
}
/** Re-read on every operation: no cached state can survive a chat switch. */
export function dispatchDeviceAction(storage, id, params = {}, win = null) {
    try {
        const state = read(storage);
        if (id === 'configure') {
            checkArgs(params, { enabled: false, injectToPrompt: false });
            if (typeof params.enabled === 'boolean') state.enabled = params.enabled;
            if (typeof params.injectToPrompt === 'boolean') state.injectToPrompt = params.injectToPrompt;
            state.lastTickAt = Date.now();
        } else if (id === 'reset') {
            if (params.confirm !== true) throw new Error('必须显式确认');
            const clean = initial(); save(storage,clean); return { ok: true };
        } else {
            if (!state.enabled) throw new Error('请先开启剧情设备模拟');
            const entry = Object.hasOwn(actions,id) ? actions[id] : null;
            if (!entry) throw new Error('未知设备操作');
            checkArgs(params,entry.example);
            const p = { ...entry.example, ...params };
            // Wipes never inherit confirmation from defaults or saved state.
            entry.requiredKeys.forEach(k => required(p,k));
            if (state.modules.duress?.systemWiped && ['vault','security','shell','evidence','forensic','voice','airdrop'].includes(entry.module)) throw new Error('模拟敏感区已擦除，请先重置模拟器');
            entry.run(moduleOf(state,entry.module),p,state);
            if (entry.module === 'power' && state.modules.hardware) state.modules.hardware.batteryLevel = state.modules.power.batteryLevel;
        }
        save(storage,state);
        // Metadata only. Never publish PINs, dossier text, file names, or voiceprints.
        try { win?.VirtualPhone?.lonshaBridge?.emitHolographicEvent?.('DEVICE_STATE_CHANGED', { action: id, revision: state.revision, source: 'narrative-device-simulation' }); } catch (_e) { /* queue belongs to bridge */ }
        return { ok: true, revision: state.revision };
    } catch (e) { return { ok: false, error: String(e.message || e) }; }
}
/* ============================================================
 * [R27-X7] 安全体检的「去修」写口
 * ------------------------------------------------------------
 * 为什么写在本文件：`device_runtime_v1` 的**唯一写方**就是这里（`read` / `save`
 *   都是模块私有函数）。设置页若自己 `storage.set` 这个键，就多出第二个写方，
 *   两份净化 / 修剪 / 读回确认的口径迟早漂 —— 本仓治过同族的「第二份口径」。
 *
 * 纪律（都是给「开关」与「不可逆状态位」划界）：
 *   · 只有 `enable-runtime` 免「模拟已开启」前置；其余动作在模拟关闭时**如实拒绝**
 *     （不偷偷替用户开启模拟）；
 *   · 关掉锁屏 = 把 `normalPin` 置空（不是删模块 —— 删了会连胁迫码一起丢）；
 *     开着 = 写入一个**校验过**的 4~8 位数字，且不得与胁迫暗码相同（相同即拒绝，不静默改）；
 *   · 文件加密只翻 `isEncrypted` 位、不动访问记录；清理泄露指数只把 `leakIndex` 归零，
 *     `accessLog` **原样保留**（「清理指数」不等于「抹掉被人动过的痕迹」）；
 *   · 恐慌擦除**没有反向动作**：已擦除是终态，本表里刻意不提供任何「恢复」项。
 * ============================================================ */
const PIN_RE = /^[0-9]{4,8}$/;
/* [R27-X7] 安全面读数出口：把 `duress` / `security` 两个模块的真状态**只读**交出去。
 *   设置页此前读的是从未挂载过的 `window.VirtualPhone.security`，于是永远回落到内核默认值 ——
 *   「页面上写着已设 4 位密码」其实谁都没写过这个键。本函数是该键唯一的读面，不复制净化口径。 */
export function readSecurityStates(storage) {
    try {
        const s = read(storage);
        const duress = plain(s.modules.duress) ? s.modules.duress : null;
        const files = plain(s.modules.security) ? s.modules.security : null;
        return {
            ok: true,
            enabled: s.enabled === true,
            /* 模块没被激活过就是 null —— 不许拿 createInitial* 顶替（那会被读成「你自己关的」）。 */
            duressState: duress ? clone(duress) : null,
            fileState: files ? clone(files) : null
        };
    } catch (e) {
        return { ok: false, error: String(e && e.message ? e.message : e), enabled: false, duressState: null, fileState: null };
    }
}
/** 修复动作目录（UI 与判据共用同一张表：不另写一份）。 */
export function securityFixCatalog() {
    return [
        { id: 'enable-runtime', key: null, label: '开启剧情设备模拟', highRisk: false },
        { id: 'lockscreen-on', key: 'lockscreen', label: '设回锁屏密码', highRisk: false },
        { id: 'lockscreen-off', key: 'lockscreen', label: '关掉锁屏密码', highRisk: true },
        { id: 'duress-pin-on', key: 'duress_pin', label: '设回胁迫暗码', highRisk: false },
        { id: 'duress-pin-off', key: 'duress_pin', label: '关掉胁迫暗码', highRisk: true },
        { id: 'duress-fingerprint-on', key: 'duress_fingerprint', label: '设回胁迫指纹', highRisk: false },
        { id: 'duress-fingerprint-off', key: 'duress_fingerprint', label: '关掉胁迫指纹', highRisk: true },
        { id: 'vault-encrypt-all', key: 'file_vault', label: '把已登记文件全部标为加密', highRisk: false },
        { id: 'leak-reset', key: 'leak_trace', label: '清理泄露指数（保留访问记录）', highRisk: false }
    ];
}
/**
 * 为「读得到的一条安全项」选一个修动作；没有可执行的修法就返回 null。
 *   · `file_vault` 只有 partial（有文件但没全加密）可修；empty 无文件可加密，不提供按钮；
 *   · `leak_trace` 只有 leaking 可清；`panic_wipe` 擦除后无反向动作；`prompt_inject` 是派生项。
 */
export function securityFixFor(item) {
    if (!plain(item) || typeof item.key !== 'string') return null;
    /* 读不到的项不给「修」：不知道现在是开是关，就无法决定该开还是该关。
     *   给一个按钮只会让用户点下去把「读不到」变成「关着」（本仓治过的三态塌两态）。 */
    if (item.on !== true && item.on !== false) return null;
    const on = item.on === true;
    const map = {
        lockscreen: on ? 'lockscreen-off' : 'lockscreen-on',
        duress_pin: on ? 'duress-pin-off' : 'duress-pin-on',
        duress_fingerprint: on ? 'duress-fingerprint-off' : 'duress-fingerprint-on',
        file_vault: item.state === 'partial' ? 'vault-encrypt-all' : null,
        leak_trace: item.state === 'leaking' ? 'leak-reset' : null
    };
    if (!Object.hasOwn(map, item.key)) return null;
    return map[item.key];
}
/**
 * 执行一条修复。返回 `{ok:true, changed}` 或 `{ok:false, error}`（绝不抛）。
 * @param {object} storage PhoneStorage（会话存储）
 * @param {string} fixId securityFixCatalog() 里的 id
 * @param {object} params {normalPin?, duressPin?}
 */
export function applySecurityFix(storage, fixId, params = {}) {
    const entry = securityFixCatalog().find((c) => c.id === fixId) || null;
    if (!entry) return { ok: false, error: '未知修复动作' };
    const p = plain(params) ? params : {};
    try {
        const state = read(storage);
        if (fixId === 'enable-runtime') {
            state.enabled = true;
            /* 开启即落盘一份真实初始状态：否则页面上「已开启」却整页读不到，
             *   用户会把「没初始化」误读成「我自己关光了」。 */
            moduleOf(state, 'duress');
            moduleOf(state, 'security');
            state.injectToPrompt = state.injectToPrompt === true;
            state.lastTickAt = Date.now();
            save(storage, state);
            return { ok: true, changed: 'enabled' };
        }
        if (state.enabled !== true) return { ok: false, error: '剧情设备模拟未开启：安全状态没落盘，改不动。请先开启模拟。' };
        const duress = moduleOf(state, 'duress');
        const pinOf = (given, dflt) => {
            const raw = typeof given === 'string' ? given.trim() : dflt;
            if (!PIN_RE.test(raw)) throw new Error('密码须为 4~8 位数字');
            return raw;
        };
        if (fixId === 'lockscreen-on') {
            const pin = pinOf(p.normalPin, '1234');
            if (typeof duress.duressPin === 'string' && duress.duressPin && duress.duressPin === pin) throw new Error('锁屏密码不能与胁迫暗码相同');
            duress.normalPin = pin;
        } else if (fixId === 'lockscreen-off') {
            duress.normalPin = '';
        } else if (fixId === 'duress-pin-on') {
            const pin = pinOf(p.duressPin, '9999');
            if (typeof duress.normalPin === 'string' && duress.normalPin && duress.normalPin === pin) throw new Error('胁迫暗码不能与锁屏密码相同');
            duress.duressPin = pin;
        } else if (fixId === 'duress-pin-off') {
            duress.duressPin = '';
        } else if (fixId === 'duress-fingerprint-on') {
            duress.duressFingerprintIndex = 4;
        } else if (fixId === 'duress-fingerprint-off') {
            duress.duressFingerprintIndex = null;
        } else if (fixId === 'vault-encrypt-all') {
            const files = moduleOf(state, 'security');
            const list = Object.values(files.vaultFiles || {}).filter(plain);
            if (list.length === 0) throw new Error('还没有登记的绝密文件（无文件 ≠ 已加密），没有可加密的对象');
            let changed = 0;
            for (const f of list) if (f.isEncrypted !== true) { f.isEncrypted = true; changed += 1; }
            if (changed === 0) throw new Error('已登记的文件本来就全加密了');
            save(storage, state);
            return { ok: true, changed: String(changed) };
        } else if (fixId === 'leak-reset') {
            const files = moduleOf(state, 'security');
            const list = Object.values(files.vaultFiles || {}).filter(plain);
            let changed = 0;
            for (const f of list) {
                const idx = Number(f.leakIndex);
                if (Number.isFinite(idx) && idx > 0) {
                    f.leakIndex = 0;
                    if (Array.isArray(f.accessLog)) f.accessLog.push('[' + new Date().toISOString() + '] 安全体检：泄露指数清理为 0（访问记录保留）');
                    changed += 1;
                }
            }
            if (changed === 0) throw new Error('当前没有需要清理的泄露指数');
            save(storage, state);
            return { ok: true, changed: String(changed) };
        }
        save(storage, state);
        return { ok: true, changed: fixId };
    } catch (e) {
        return { ok: false, error: String(e && e.message ? e.message : e) };
    }
}
export function deviceRuntimeSummary(storage) {
    try { const s = read(storage); return { ok: true, enabled: s.enabled === true, injectToPrompt: s.injectToPrompt === true, revision: s.revision, active: s.active.filter(k => Object.hasOwn(factories,k)), pendingPushes: s.modules.push?.pendingNotifications?.length || 0 }; }
    catch (e) { return { ok: false, error: String(e.message || e), enabled: false, active: [] }; }
}
/** Generation is read-only; absent/disabled state yields no invented device telemetry. */
export function buildDeviceRuntimePrompt(storage) {
    try {
        const s = read(storage);
        if (s.enabled !== true || s.injectToPrompt !== true) return '';
        const get = id => s.active.includes(id) ? moduleOf(s,id) : null;
        const call = (id,fn) => { const m = get(id); return m ? fn(m) : ''; };
        const directives = {
            powerDirective: call('power',Power.generatePowerDirectives), simDirective: call('sim',Sim.generateSimSecurityDirectives),
            bleDirective: call('ble',Ble.generateBleMatrixDirectives), shellDirective: call('shell',Shell.generateShellSandboxDirectives),
            damageDirective: call('damage',Damage.generatePhysicalDamageDirectives), airdropDirective: call('airdrop',Airdrop.generateP2PAirdropDirectives),
            duressDirective: call('duress',Duress.generateDuressDirectives), voiceTamperDirective: call('voice',Voice.generateVoiceTamperDirectives),
            hardwareDirective: call('hardware',Hardware.resolveHardwarePromptDirectives),
            meshDirective: s.modules.hardware?.networkType === Hardware.NETWORK_TYPE.NO_SERVICE ? call('mesh',Mesh.generateMeshNetworkDirective) : '',
            evidenceDirective: call('evidence',m => Evidence.resolveInvestigationDirectives(m).join('\n')),
            forensicDirective: call('forensic',m => { Forensic.reconstructForensicTimeline(m); return Forensic.generateForensicDirectives(m); }),
            leakDirective: call('security',Security.generateSecurityLeakDirectives),
            vaultDirective: call('vault',m => m.activeDomain === 'darknet' ? `【模拟暗域已开启】当前有${m.darknetDossiers.size}条档案；不向公开提示词披露档案正文。` : ''),
            notificationDirective: call('push',m => m.pendingNotifications.length ? `【剧情离线通知待审阅】${m.pendingNotifications.length}条；不等于对方已收到回复。` : '')
        };
        const block = Orchestrator.arbitrateDeviceDirectives(directives);
        return block ? '【剧情设备模拟边界】以下仅为本会话的虚构设备状态，不代表真实硬件检测、加密、网络发送或磁盘擦除；只影响已知该设备状态的角色。\n' + block : '';
    } catch (_e) { return ''; }
}
/** Advance on a real host generation tick, never during read-only prompt collection. */
export function advanceDeviceRuntime(storage, now = Date.now()) {
    try {
        const s = read(storage);
        if (!s.enabled || !s.npcProfiles.length || !Number.isFinite(now)) return { ok: true, generated: 0 };
        const elapsed = s.lastTickAt == null ? 0 : Math.floor((now - s.lastTickAt) / 60000);
        if (elapsed < 5) return { ok: true, generated: 0 };
        const push = moduleOf(s,'push');
        const generated = Push.synthesizeAutonomousPushes(push,s.npcProfiles,Math.min(elapsed,1440));
        s.lastTickAt = now;
        save(storage,s);
        return { ok: true, generated: generated.length };
    } catch (e) { return { ok: false, error: String(e.message || e) }; }
}
/** Explicit review, not a claim that a real IM was sent. */
export function reviewDeviceNotifications(storage) {
    try { const s = read(storage); const m = moduleOf(s,'push'); const items = Push.drainPendingNotifications(m); save(storage,s); return { ok: true, items }; }
    catch (e) { return { ok: false, error: String(e.message || e), items: [] }; }
}
