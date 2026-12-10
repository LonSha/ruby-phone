/* ============================================================
 * apps/network/connectivity-face.js — R28-BO5「网络连接可玩面」纯状态面
 * ------------------------------------------------------------
 * 【治的欠债】network 目录 582 行里有弱信号仿真、射频雷达、离线空投、SIM 切换，
 *   但**没有一个连接账**：存过哪些 Wi-Fi、连上没连上、开没开、测过几次速、
 *   断网时哪些功能还能用、为什么上不去网 —— 全部无人回答。
 *
 * 【六件事】连接列表 / Wi-Fi 开关 / 测速 / 离线降级 / 诊断 / 历史。纯函数：
 *   吃旧状态回新状态 + 可读回执，不碰 DOM、不写 storage、不取墙钟（时间由调用方给）。
 *
 * 【六条纪律】
 *   1. 没连上就是没连上：`already-connected` 与 `not-connected` 分开，不把「以为连着」当连着。
 *   2. 加密网没密码不许连：`password-missing` 明说；不静默放行，也不偷偷用空密码。
 *   3. 关 Wi-Fi 一定断连并留下事件；断连不会顺手删掉存过的网（存网与在线是两件事）。
 *   4. 测速读数读不到就说 `bad-reading`／延迟未知，不编 0 Mbps，也不把一次测速当长期结论。
 *   5. 断网降级要点名「哪些还能用、哪些用不了」，且区分「没开 Wi-Fi」「没信号」「没连网」三因。
 *   6. 历史有上限、有计数：事件不静默丢弃，超出上限时明说只留最近 N 条。
 * ============================================================ */
'use strict';
import { numOrNull } from '../../config/num-gate.js';

export const CONNECTIVITY_VERSION = 1;
/** 连接类型闭集：Wi-Fi / 蜂窝 / 没有连接。 */
export const CONN_TYPES = Object.freeze(['wifi', 'cellular', 'none']);
/** 测速分档门槛（下行 Mbps）：好 30 起，一般 5 起，其余算差。 */
export const SPEED_TIERS = Object.freeze({ good: 30, fair: 5 });
/** 历史上限：超出只留最近 N 条，并在读数里说明。 */
export const HISTORY_CAP = 20;

function str(v) { return String(v == null ? '' : v).trim(); }
function clamp(n, lo, hi) { return Math.min(hi, Math.max(lo, n)); }
function normalizeKnown(raw) {
    const o = (raw && typeof raw === 'object') ? raw : null;
    if (!o) return null;
    const ssid = str(o.ssid);
    if (!ssid) return null;
    return {
        ssid,
        secured: o.secured === true,
        password: str(o.password),
        savedAt: numOrNull(o.savedAt)
    };
}
/** 事件一条：kind 必须认识，at 读不到留 null（不补墙钟）。 */
const EVENT_KINDS = Object.freeze(['save', 'forget', 'connect', 'disconnect', 'wifi-on', 'wifi-off', 'speed-test']);
function normalizeEvent(raw) {
    const o = (raw && typeof raw === 'object') ? raw : null;
    if (!o) return null;
    const kind = str(o.kind);
    if (EVENT_KINDS.indexOf(kind) < 0) return null;
    return { kind, target: str(o.target), at: numOrNull(o.at), detail: str(o.detail) };
}
export function createNetState(spec) {
    const o = (spec && typeof spec === 'object') ? spec : {};
    const known = [];
    const seen = new Set();
    for (const raw of (Array.isArray(o.known) ? o.known : [])) {
        const k = normalizeKnown(raw);
        if (!k || seen.has(k.ssid)) continue;
        seen.add(k.ssid);
        known.push(k);
    }
    return {
        version: CONNECTIVITY_VERSION,
        wifiEnabled: o.wifiEnabled !== false,
        known,
        connected: str(o.connected) || '',
        tests: [],
        history: []
    };
}
export function normalizeNetState(raw) {
    const o = (raw && typeof raw === 'object') ? raw : {};
    const base = createNetState({ wifiEnabled: o.wifiEnabled, known: o.known, connected: o.connected });
    base.tests = (Array.isArray(o.tests) ? o.tests : []).map((t) => {
        const r = (t && typeof t === 'object') ? t : null;
        if (!r) return null;
        const down = numOrNull(r.downMbps);
        const up = numOrNull(r.upMbps);
        if (down == null || down <= 0 || up == null || up <= 0) return null;
        return { downMbps: down, upMbps: up, latencyMs: numOrNull(r.latencyMs), at: numOrNull(r.at) };
    }).filter(Boolean);
    base.history = (Array.isArray(o.history) ? o.history : []).map(normalizeEvent).filter(Boolean);
    if (base.history.length > HISTORY_CAP) base.history = base.history.slice(-HISTORY_CAP);
    /* 连着的网必须还在清单里，且 Wi-Fi 关着不可能连着 —— 脏状态当场收口，不留「幽灵连接」。 */
    if (base.connected && !base.wifiEnabled) base.connected = '';
    if (base.connected && !base.known.some((k) => k.ssid === base.connected)) base.connected = '';
    return base;
}
function pushEvent(state, event) {
    const next = state.history.concat([event]);
    return Object.assign({}, state, {
        history: next.length > HISTORY_CAP ? next.slice(-HISTORY_CAP) : next
    });
}
/** 蜂窝读数归一：只认 bars 与制式，读不到就说读不到（不默认 4 格）。 */
export function cellularOf(raw) {
    const o = (raw && typeof raw === 'object') ? raw : null;
    const bars = o ? numOrNull(o.bars) : null;
    const type = o ? str(o.networkType) : '';
    const online = o ? (o.isOnline === true || (bars != null && bars > 0)) : false;
    return {
        bars,
        networkType: type || '',
        online,
        label: bars == null
            ? '蜂窝：读数不可用'
            : ('蜂窝：' + (type || '未知制式') + ' · ' + String(bars) + ' 格' + (online ? '' : '（无服务）'))
    };
}
/** 1) 连接列表：存过的网逐条列出，外加一条蜂窝；当前连着的那条标出来。 */
export function listConnections(stateIn, cellularIn) {
    const state = normalizeNetState(stateIn);
    const cell = cellularOf(cellularIn);
    const rows = state.known.map((k) => ({
        type: 'wifi',
        id: k.ssid,
        label: k.ssid,
        secured: k.secured,
        connected: state.connected === k.ssid,
        needsPassword: k.secured && !k.password
    }));
    rows.push({
        type: 'cellular',
        id: 'cellular',
        label: cell.networkType || '蜂窝',
        secured: false,
        connected: cell.online && !state.connected,
        needsPassword: false,
        bars: cell.bars
    });
    const wifiCount = rows.filter((r) => r.type === 'wifi').length;
    return {
        rows,
        wifiCount,
        wifiEnabled: state.wifiEnabled,
        connected: state.connected,
        online: !!state.connected || cell.online,
        line: '连接：Wi-Fi ' + (state.wifiEnabled ? '开' : '关')
            + ' · 存过 ' + String(wifiCount) + ' 个网'
            + ' · ' + (state.connected ? ('已连 ' + state.connected) : (cell.online ? '走蜂窝' : '未联网'))
    };
}
/** 2) 存网：没名字、同名重复、加密但没密码，三件事分开说。 */
export function saveNetwork(stateIn, spec) {
    const state = normalizeNetState(stateIn);
    const o = (spec && typeof spec === 'object') ? spec : {};
    const ssid = str(o.ssid);
    if (!ssid) return { ok: false, reason: 'ssid-required', state };
    if (state.known.some((k) => k.ssid === ssid)) return { ok: false, reason: 'duplicate-ssid', state };
    const secured = o.secured === true;
    const password = str(o.password);
    if (secured && !password) return { ok: false, reason: 'password-required', state };
    const next = Object.assign({}, state, {
        known: state.known.concat([{ ssid, secured, password, savedAt: numOrNull(o.at) }])
    });
    return {
        ok: true, reason: 'ok',
        state: pushEvent(next, { kind: 'save', target: ssid, at: numOrNull(o.at), detail: secured ? '加密网' : '开放网' }),
        receipt: { kind: 'save', ssid, secured }
    };
}
/** 2) 忘网：不存在的网明说 not-found；忘掉正连着的那个必须同时断连。 */
export function forgetNetwork(stateIn, ssidIn, at) {
    const state = normalizeNetState(stateIn);
    const ssid = str(ssidIn);
    if (!state.known.some((k) => k.ssid === ssid)) return { ok: false, reason: 'not-found', state };
    const wasConnected = state.connected === ssid;
    const next = Object.assign({}, state, {
        known: state.known.filter((k) => k.ssid !== ssid),
        connected: wasConnected ? '' : state.connected
    });
    return {
        ok: true, reason: 'ok', wasConnected,
        state: pushEvent(next, {
            kind: 'forget', target: ssid, at: numOrNull(at),
            detail: wasConnected ? '忘掉时正连着，已一并断开' : '未连接状态忘掉'
        }),
        receipt: { kind: 'forget', ssid, disconnected: wasConnected }
    };
}
/** 2) Wi-Fi 开关：关掉一定断连；开着不许「只是图标变了」。 */
export function setWifi(stateIn, on, at) {
    const state = normalizeNetState(stateIn);
    const enabled = on === true;
    if (state.wifiEnabled === enabled) {
        return { ok: false, reason: enabled ? 'already-on' : 'already-off', state };
    }
    const next = Object.assign({}, state, {
        wifiEnabled: enabled,
        connected: enabled ? state.connected : ''
    });
    const dropped = !enabled && !!state.connected;
    return {
        ok: true, reason: 'ok', dropped,
        state: pushEvent(next, {
            kind: enabled ? 'wifi-on' : 'wifi-off',
            target: '',
            at: numOrNull(at),
            detail: dropped ? ('关了 Wi-Fi，断开 ' + state.connected) : (enabled ? '打开 Wi-Fi' : '关闭 Wi-Fi')
        }),
        receipt: { kind: 'wifi', enabled, droppedConnection: dropped ? state.connected : '' }
    };
}
/** 3) 连网：四道闸依次判，任一不过都不改状态。 */
export function connectWifi(stateIn, ssidIn, at) {
    const state = normalizeNetState(stateIn);
    const ssid = str(ssidIn);
    if (!state.wifiEnabled) return { ok: false, reason: 'radio-off', state };
    const target = state.known.find((k) => k.ssid === ssid) || null;
    if (!target) return { ok: false, reason: 'not-found', state };
    if (target.secured && !target.password) return { ok: false, reason: 'password-missing', state };
    if (state.connected === ssid) return { ok: false, reason: 'already-connected', state };
    const next = Object.assign({}, state, { connected: ssid });
    return {
        ok: true, reason: 'ok',
        state: pushEvent(next, { kind: 'connect', target: ssid, at: numOrNull(at), detail: target.secured ? '加密网' : '开放网' }),
        receipt: { kind: 'connect', ssid, secured: target.secured }
    };
}
export function disconnectWifi(stateIn, at) {
    const state = normalizeNetState(stateIn);
    if (!state.connected) return { ok: false, reason: 'not-connected', state };
    const from = state.connected;
    const next = Object.assign({}, state, { connected: '' });
    return {
        ok: true, reason: 'ok', from,
        state: pushEvent(next, { kind: 'disconnect', target: from, at: numOrNull(at), detail: '主动断开' })
    };
}
/** 4) 测速：读写不到就是 bad-reading；延迟读不到留 null（不编 0ms）。 */
export function recordSpeedTest(stateIn, spec) {
    const state = normalizeNetState(stateIn);
    const o = (spec && typeof spec === 'object') ? spec : {};
    const down = numOrNull(o.downMbps);
    const up = numOrNull(o.upMbps);
    if (down == null || down <= 0 || up == null || up <= 0) {
        return { ok: false, reason: 'bad-reading', state };
    }
    const reading = { downMbps: down, upMbps: up, latencyMs: numOrNull(o.latencyMs), at: numOrNull(o.at) };
    const next = Object.assign({}, state, { tests: state.tests.concat([reading]) });
    return {
        ok: true, reason: 'ok',
        tier: tierOf(down),
        state: pushEvent(next, {
            kind: 'speed-test', target: '',
            at: reading.at,
            detail: '下行 ' + String(down) + ' Mbps · 上行 ' + String(up) + ' Mbps'
        }),
        receipt: { kind: 'speed-test', ...reading }
    };
}
function tierOf(downMbps) {
    const n = numOrNull(downMbps);
    if (n == null) return 'unknown';
    if (n >= SPEED_TIERS.good) return 'good';
    if (n >= SPEED_TIERS.fair) return 'fair';
    return 'poor';
}
const TIER_LABEL = Object.freeze({ good: '好', fair: '一般', poor: '差', unknown: '判不了' });
/** 4) 测速读数：最后一次、最好一次、次数、分档；一次都没测就说没测过。 */
export function speedSummaryOf(stateIn) {
    const state = normalizeNetState(stateIn);
    if (!state.tests.length) {
        return { ok: false, reason: 'no-tests', count: 0, last: null, best: null, tier: 'unknown', line: '测速：还没测过（一次读数都没有，不拿 0 Mbps 冒充）' };
    }
    const last = state.tests[state.tests.length - 1];
    const best = state.tests.reduce((a, b) => (b.downMbps > a.downMbps ? b : a), state.tests[0]);
    return {
        ok: true, reason: 'ok',
        count: state.tests.length,
        last, best,
        tier: tierOf(last.downMbps),
        line: '测速：下行 ' + String(last.downMbps) + ' / 上行 ' + String(last.upMbps) + ' Mbps'
            + (last.latencyMs == null ? ' · 延迟未知' : ' · 延迟 ' + String(last.latencyMs) + 'ms')
            + ' · 档位 ' + TIER_LABEL[tierOf(last.downMbps)] + ' · 共 ' + String(state.tests.length) + ' 次'
    };
}
/** 5) 离线降级：分清「没开 Wi-Fi」「没信号」「开着没连」，并点名哪些还能用。 */
export function degradationOf(stateIn, cellularIn) {
    const state = normalizeNetState(stateIn);
    const cell = cellularOf(cellularIn);
    if (state.connected) {
        return {
            degraded: false, cause: 'wifi', online: true,
            blocked: [], allowed: ['全部在线功能'],
            line: '联网正常：已连 ' + state.connected
        };
    }
    if (cell.online) {
        return {
            degraded: false, cause: 'cellular', online: true,
            blocked: [], allowed: ['全部在线功能'],
            line: '联网正常：走 ' + (cell.networkType || '蜂窝') + '（' + String(cell.bars == null ? '?' : cell.bars) + ' 格）'
        };
    }
    const cause = !state.wifiEnabled ? 'radio-off' : (cell.bars != null && cell.bars === 0 ? 'no-signal' : 'no-network');
    const why = cause === 'radio-off'
        ? 'Wi-Fi 关着，蜂窝也没有服务'
        : (cause === 'no-signal' ? '蜂窝 0 格（无服务），Wi-Fi 也没连上' : 'Wi-Fi 开着但没连上，蜂窝读数也不可用');
    return {
        degraded: true, cause, online: false,
        blocked: ['云端同步', '在线转写', '在线搜索'],
        allowed: ['已缓存曲目', '本地记账', '离线草稿'],
        line: '已降级（' + why + '）：云端同步 / 在线转写 / 在线搜索不可用；已缓存曲目 / 本地记账 / 离线草稿仍可用'
    };
}
/** 6) 诊断：逐项给结论，读不到就 unknown（不把「不知道」判成健康）。 */
export function diagnose(stateIn, cellularIn) {
    const state = normalizeNetState(stateIn);
    const cell = cellularOf(cellularIn);
    const items = [];
    items.push({
        id: 'radio',
        state: state.wifiEnabled || cell.online ? 'ok' : 'problem',
        why: state.wifiEnabled ? 'Wi-Fi 已开' : (cell.online ? 'Wi-Fi 关着但有蜂窝' : 'Wi-Fi 关着且蜂窝无服务')
    });
    items.push({
        id: 'saved-networks',
        state: state.known.length ? 'ok' : 'problem',
        why: state.known.length ? ('存过 ' + String(state.known.length) + ' 个网') : '一个网都没存过，无从连起'
    });
    const needingPassword = state.known.filter((k) => k.secured && !k.password);
    items.push({
        id: 'credentials',
        state: needingPassword.length ? 'problem' : 'ok',
        why: needingPassword.length
            ? ('缺密码：' + needingPassword.map((k) => k.ssid).join('、'))
            : '加密网都有密码'
    });
    items.push({
        id: 'signal',
        state: cell.bars == null ? 'unknown' : (cell.bars >= 2 ? 'ok' : 'problem'),
        why: cell.bars == null ? '蜂窝读数不可用，不判' : ('蜂窝 ' + String(cell.bars) + ' 格')
    });
    items.push({
        id: 'speed',
        state: state.tests.length ? 'ok' : 'unknown',
        why: state.tests.length ? ('测过 ' + String(state.tests.length) + ' 次') : '没测过速，速度未知'
    });
    const problems = items.filter((i) => i.state === 'problem').length;
    const unknowns = items.filter((i) => i.state === 'unknown').length;
    const overall = problems ? 'broken' : (unknowns ? 'partial' : 'healthy');
    return {
        items, problems, unknowns, overall,
        line: '诊断：' + (overall === 'healthy' ? '无问题' : (overall === 'broken' ? (String(problems) + ' 项有问题') : ('判不了 ' + String(unknowns) + ' 项')))
    };
}
/** 7) 历史：逐条列出，按类计数，超出上限时明说。 */
export function historyOf(stateIn) {
    const state = normalizeNetState(stateIn);
    const counts = {};
    for (const k of EVENT_KINDS) counts[k] = 0;
    for (const e of state.history) counts[e.kind] = (counts[e.kind] || 0) + 1;
    return {
        rows: state.history.map((e, i) => ({ index: i, kind: e.kind, target: e.target, at: e.at, detail: e.detail })),
        count: state.history.length,
        counts,
        capped: state.history.length >= HISTORY_CAP,
        line: state.history.length
            ? ('历史：' + String(state.history.length) + ' 条' + (state.history.length >= HISTORY_CAP ? ('（只留最近 ' + String(HISTORY_CAP) + ' 条）') : ''))
            : '历史：还没有事件'
    };
}
/** 一行总读数（状态栏 / 导出共用）。 */
export function netLine(stateIn, cellularIn) {
    const state = normalizeNetState(stateIn);
    const cell = cellularOf(cellularIn);
    const speed = speedSummaryOf(state);
    return '网络：' + (state.connected
        ? ('Wi-Fi ' + state.connected)
        : (cell.online ? ('蜂窝 ' + (cell.networkType || '') + ' ' + String(cell.bars == null ? '?' : cell.bars) + ' 格') : '未联网'))
        + ' · Wi-Fi ' + (state.wifiEnabled ? '开' : '关')
        + ' · 存网 ' + String(state.known.length) + ' 个'
        + ' · ' + (speed.ok ? ('测速 ' + String(speed.last.downMbps) + ' Mbps（' + TIER_LABEL[speed.tier] + '）') : '未测速');
}
/** 自检：六件事的最小闭环 + 六条纪律。 */
export function connectivitySelfCheck() {
    const problems = [];
    if (CONN_TYPES.length !== 3) problems.push('conn-types');
    const base = createNetState({
        wifiEnabled: true,
        known: [{ ssid: 'HOME', secured: true, password: 'pw', savedAt: 1 }, { ssid: 'CAFE', secured: false }]
    });
    if (listConnections(base, { bars: 4, networkType: '5G' }).wifiCount !== 2) problems.push('list-count');
    if (saveNetwork(base, { ssid: '' }).reason !== 'ssid-required') problems.push('save-ssid');
    if (saveNetwork(base, { ssid: 'HOME', secured: true, password: 'x' }).reason !== 'duplicate-ssid') problems.push('save-dup');
    if (saveNetwork(base, { ssid: 'NEW', secured: true }).reason !== 'password-required') problems.push('save-password');
    const saved = saveNetwork(base, { ssid: 'NEW', secured: true, password: 'k', at: 5 });
    if (!saved.ok || saved.state.known.length !== 3) problems.push('save-ok');
    if (connectWifi(base, 'GHOST').reason !== 'not-found') problems.push('connect-not-found');
    if (connectWifi(setWifi(base, false).state, 'HOME').reason !== 'radio-off') problems.push('connect-radio-off');
    const noPw = createNetState({ known: [{ ssid: 'LOCK', secured: true }] });
    if (connectWifi(noPw, 'LOCK').reason !== 'password-missing') problems.push('connect-password');
    const connected = connectWifi(base, 'HOME', 6);
    if (!connected.ok || connected.state.connected !== 'HOME') problems.push('connect-ok');
    if (connectWifi(connected.state, 'HOME').reason !== 'already-connected') problems.push('connect-already');
    if (disconnectWifi(base).reason !== 'not-connected') problems.push('disconnect-none');
    const off = setWifi(connected.state, false, 7);
    if (!off.ok || off.state.connected !== '' || off.receipt.droppedConnection !== 'HOME') problems.push('wifi-off-drops');
    if (setWifi(base, true).reason !== 'already-on') problems.push('wifi-same');
    if (forgetNetwork(base, 'NOPE').reason !== 'not-found') problems.push('forget-not-found');
    const forgot = forgetNetwork(connected.state, 'HOME', 8);
    if (!forgot.wasConnected || forgot.state.connected !== '' || forgot.state.known.length !== 1) problems.push('forget-connected');
    if (recordSpeedTest(base, { downMbps: 0, upMbps: 10 }).reason !== 'bad-reading') problems.push('speed-bad');
    if (speedSummaryOf(base).reason !== 'no-tests') problems.push('speed-none');
    const tested = recordSpeedTest(base, { downMbps: 42, upMbps: 8, at: 9 });
    const poor = recordSpeedTest(tested.state, { downMbps: 3, upMbps: 1, at: 10 });
    const summary = speedSummaryOf(poor.state);
    if (!summary.ok || summary.count !== 2 || summary.last.downMbps !== 3) problems.push('speed-count');
    if (summary.best.downMbps !== 42) problems.push('speed-best');
    if (summary.tier !== 'poor') problems.push('speed-tier');
    if (tierOf(42) !== 'good' || tierOf(10) !== 'fair') problems.push('tier-bounds');
    const online = degradationOf(connected.state, { bars: 0, networkType: 'NoService' });
    if (online.degraded || online.cause !== 'wifi') problems.push('degrade-online');
    const cellOnly = degradationOf(base, { bars: 3, networkType: '4G' });
    if (cellOnly.degraded || cellOnly.cause !== 'cellular') problems.push('degrade-cellular');
    const noRadio = degradationOf(setWifi(base, false).state, { bars: 0, networkType: 'NoService' });
    if (!noRadio.degraded || noRadio.cause !== 'radio-off') problems.push('degrade-radio');
    const noSignal = degradationOf(base, { bars: 0, networkType: 'NoService' });
    if (!noSignal.degraded || noSignal.cause !== 'no-signal') problems.push('degrade-signal');
    if (!noSignal.blocked.length || !noSignal.allowed.length) problems.push('degrade-lists');
    const healthy = diagnose(connected.state, { bars: 4, networkType: '5G' });
    if (healthy.overall !== 'partial') problems.push('diagnose-partial');
    const broken = diagnose(createNetState({ wifiEnabled: false }), { bars: 0, networkType: 'NoService' });
    if (broken.overall !== 'broken' || broken.problems < 2) problems.push('diagnose-broken');
    const empty = diagnose(base, null);
    if (empty.overall !== 'partial') problems.push('diagnose-unknown-signal');
    const history = historyOf(poor.state);
    if (history.counts['speed-test'] !== 2 || history.counts.save !== 0) problems.push('history-counts');
    const many = [];
    for (let i = 0; i < HISTORY_CAP + 5; i++) many.push({ kind: 'connect', target: 'X', at: i });
    const capped = historyOf(normalizeNetState({ known: [], history: many }));
    if (capped.count !== HISTORY_CAP || !capped.capped) problems.push('history-cap');
    const ghost = normalizeNetState({ wifiEnabled: false, known: [
        { ssid: 'A', secured: false }
    ], connected: 'A' });
    if (ghost.connected !== '') problems.push('normalize-ghost');
    if (!/网络：/.test(netLine(connected.state, { bars: 2, networkType: '5G' }))) problems.push('line');
    return { ok: problems.length === 0, problems, line: netLine(connected.state, { bars: 2, networkType: '5G' }) };
}