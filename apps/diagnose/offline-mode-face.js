/* ============================================================
 * apps/diagnose/offline-mode-face.js — R27-X16「离线模式」纯面（只读分级 + 待发队列模型）
 * ------------------------------------------------------------
 * 计划 X16：没有网络的假设，任何联网功能失败都表现为「坏了」。
 *   内核：给每个联网功能标离线可用性（可离线 / 只读降级 / 必须联网），离线时按档降级并具名；
 *   面：断网时列出「现在能做什么 / 不能做什么」；持久化：离线操作进待发队列，恢复后按序补发。
 *
 * 【本片交付什么（与诊断中心只读架构相称）】
 *   诊断中心是只读看板（零事件绑定、零 storage），本片交付：
 *     · 分级内核：`NETWORK_FEATURES` 闭集 + `offlineModeFace(connectivity)` 折出
 *       可离线 / 只读降级 / 必须联网三档，并**具名**「断网时不可用」的功能（不是一句「坏了」）；
 *     · 待发队列**纯模型**：`enqueueOfflineOp` / `drainOfflineQueue` 提供 FIFO 入队/按序补发逻辑，
 *       可被自检与将来接线复用。
 *   纪律：**读不到联网状态 ≠ 断网**——connectivity 非 online/offline 一律 state=unknown，
 *        文案明说「读不到、不臆断断网」，只给断网参照，不印成「已离线」。
 *
 * 【诚实边界（重要）】
 *   本机是模拟手机，无真实 `navigator.onLine`；诊断中心零 storage。故：
 *     · 真实的「断网检测 + 顶栏离线条」未做（没有真实联网状态可读）；
 *     · 「离线操作落盘 → 恢复后补发并留痕」只给了**纯逻辑模型**，未接任何写口/持久化。
 *   这两项都与只读无状态架构/模拟宿主正面冲突，如实留白，不硬塞。
 * ============================================================ */
'use strict';

/** 离线可用性三档（闭集）。 */
export const OFFLINE_TIERS = Object.freeze({ OFFLINE: 'offline', READONLY: 'read-only', ONLINE: 'online' });
export const TIER_LABEL = Object.freeze({ 'offline': '可离线', 'read-only': '只读降级', 'online': '必须联网' });

/** 联网功能登记表（闭集：id / 名称 / 离线档位）。 */
export const NETWORK_FEATURES = Object.freeze([
    { id: 'chat', label: '微信收发消息', tier: 'online' },
    { id: 'weibo', label: '微博浏览', tier: 'read-only' },
    { id: 'diary', label: '日记', tier: 'offline' },
    { id: 'ledger', label: '账本', tier: 'offline' },
    { id: 'music', label: '本地音乐', tier: 'offline' },
    { id: 'map', label: '地图导航', tier: 'read-only' },
    { id: 'cloud', label: '云端备份', tier: 'online' },
    { id: 'memory', label: '记忆注入', tier: 'offline' }
]);

/** 归一联网状态：只认 online / offline，其余一律 unknown（读不到 ≠ 断网）。 */
export function normalizeConnectivity(raw) {
    const v = String(raw == null ? '' : raw).toLowerCase();
    if (v === 'online' || v === 'offline') return v;
    return 'unknown';
}

/**
 * 离线模式面：给定联网状态，折出「能做什么 / 只读降级 / 不能做什么」。
 *   · online：全部可用；offline：按档降级并具名不可用；unknown：给断网参照但不臆断。
 * @param {string} connectivity 'online' | 'offline' | 其它(unknown)
 */
export function offlineModeFace(connectivity) {
    const state = normalizeConnectivity(connectivity);
    const rows = NETWORK_FEATURES.map((f) => {
        const avail = f.tier === 'offline' ? 'usable' : (f.tier === 'read-only' ? 'degraded' : 'blocked');
        return { id: f.id, label: f.label, tier: f.tier, tierLabel: TIER_LABEL[f.tier] || f.tier, offlineAvail: avail };
    });
    const offCanDo = rows.filter((r) => r.offlineAvail === 'usable').map((r) => r.label);
    const offDegraded = rows.filter((r) => r.offlineAvail === 'degraded').map((r) => r.label);
    const offBlocked = rows.filter((r) => r.offlineAvail === 'blocked').map((r) => r.label);
    let canDo;
    let degraded;
    let cannotDo;
    if (state === 'online') {
        canDo = rows.map((r) => r.label);
        degraded = [];
        cannotDo = [];
    } else {
        /* offline 与 unknown 都用断网分级计划；unknown 在文案里标明是参照。 */
        canDo = offCanDo;
        degraded = offDegraded;
        cannotDo = offBlocked;
    }
    let line;
    if (state === 'online') {
        line = '在线：全部功能可用（' + rows.length + ' 项）';
    } else if (state === 'offline') {
        line = '离线：可离线 ' + canDo.length + ' 项 · 只读降级 ' + degraded.length + ' 项 · 必须联网不可用 ' + cannotDo.length + ' 项';
    } else {
        line = '联网状态读不到（不臆断断网）；以下为断网参照：可离线 ' + canDo.length + ' · 只读 ' + degraded.length + ' · 需联网 ' + cannotDo.length;
    }
    return { state, rows, canDo, degraded, cannotDo, line };
}

/** 纯函数：入队一条离线操作（返回**新数组**，不改入参）。非法 op 原样返回副本。 */
export function enqueueOfflineOp(queue, op) {
    const q = Array.isArray(queue) ? queue.slice() : [];
    if (!op || typeof op !== 'object' || !op.id) return q;
    q.push({ id: String(op.id), label: String(op.label == null ? op.id : op.label), at: op.at === undefined ? null : op.at });
    return q;
}

/** 纯函数：按入队顺序补发（FIFO），返回补发顺序与剩余（此处一次补完，剩余为空）。 */
export function drainOfflineQueue(queue) {
    const q = Array.isArray(queue) ? queue.slice() : [];
    const order = q.map((o) => String(o && o.label != null ? o.label : (o && o.id)));
    return { order, count: order.length, remaining: [] };
}

/** 自检：三档并集=总数 / 在线无阻塞 / unknown 不臆断 / 待发队列 FIFO 且纯函数。 */
export function offlineModeSelfCheck() {
    const problems = [];
    const off = offlineModeFace('offline');
    if (!off.cannotDo.includes('微信收发消息')) problems.push('微信必须联网，离线应不可用');
    if (!off.canDo.includes('日记')) problems.push('日记应可离线');
    if (!off.degraded.includes('地图导航')) problems.push('地图应只读降级');
    if (off.canDo.length + off.degraded.length + off.cannotDo.length !== NETWORK_FEATURES.length) {
        problems.push('三档并集应等于功能总数');
    }
    const on = offlineModeFace('online');
    if (on.state !== 'online') problems.push('在线 state 应 online');
    if (on.cannotDo.length !== 0 || on.degraded.length !== 0) problems.push('在线时不应有不可用/降级项');
    const unk = offlineModeFace(null);
    if (unk.state !== 'unknown') problems.push('读不到联网状态应为 unknown');
    if (!/读不到|不臆断/.test(unk.line)) problems.push('unknown 文案必须标明读不到/不臆断');
    let q = [];
    q = enqueueOfflineOp(q, { id: 'a', label: 'A' });
    q = enqueueOfflineOp(q, { id: 'b', label: 'B' });
    if (q.length !== 2) problems.push('enqueue 不应改入参、且应入 2 条');
    const d = drainOfflineQueue(q);
    if (d.order.join(',') !== 'A,B') problems.push('待发队列应按入队顺序补发（FIFO）');
    if (d.remaining.length !== 0) problems.push('一次补发后剩余应为空');
    return { problems };
}

export default { OFFLINE_TIERS, TIER_LABEL, NETWORK_FEATURES, normalizeConnectivity, offlineModeFace, enqueueOfflineOp, drainOfflineQueue, offlineModeSelfCheck };