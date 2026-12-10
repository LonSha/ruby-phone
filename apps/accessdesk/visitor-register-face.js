/* ============================================================
 * apps/accessdesk/visitor-register-face.js — R28-BO9「访客登记可玩面」纯状态面
 * ------------------------------------------------------------
 * 【治的欠债】accessdesk 目录 544 行里的六件事全在「无障碍」那一半（档位 / 排版 /
 *   字号 / 焦点环 / 自检 / 动作留痕），而 access 的另一半 —— **通行** —— 一行都没有：
 *   谁来登记过、批没批、被拒过几次、谁在拉黑名单里、主人收到什么提示、导出去是什么样，
 *   全部只能靠正文口头描述，手机里没有账。
 *
 * 【载体说明（诚实边界）】本仓的 accessdesk 历史上被实现成 accessibility desk
 *   （无障碍操作台），但 access desk 的字面义是通行台。本面补的是后一半，
 *   与无障碍那一半**共用目录、不共用账**：那边的 journal 是本次会话点过什么，
 *   这边的 ledger 是访客通行账；两边互不写入，也不互相覆盖。
 *
 * 【六件事】登记 / 审批 / 历史 / 通知 / 拉黑名单 / 导出。纯函数：
 *   吃旧状态回新状态 + 可读回执，不碰 DOM、不写 storage、不取墙钟（时间由调用方给）。
 *
 * 【六条纪律】
 *   1. 没有名字不许登记：空白名、纯空格名一律 name-required，不许造一个「无名访客」。
 *   2. 已在拉黑名单的人不许登记：直接回 blocked 并说明他在名单里哪一天被拉黑，
 *      而不是先登记再让主人自己发现。
 *   3. 只有待批能裁决：已放行 / 已拒绝的重复审批回 already-decided，账一个字不改；
 *      同一访客在名单里时连「放行」也不许批（blocked-visitor），不许绕过名字。
 *   4. 拉黑入册要连坐：同名待批条目当场作废成 denied 并给出作废回执，
 *      不许留下一个「还在等主人批」的幽灵条目。
 *   5. 通知区分「一次都没登记过」与「都处理完了」：前者说没有账，后者说清空；
 *      两者都不许写成「全部通过」。
 *   6. 导出是确定性文本：同一份账两次导出逐字相同，改一笔必变（并带 8 位校验）。
 * ============================================================ */
'use strict';

export const VISITOR_VERSION = 1;
/** 访客状态闭集：只有这三态，认不出的落 denied（宁严不松）。 */
export const STATUSES = Object.freeze(['pending', 'approved', 'denied']);
export const STATUS_LABELS = Object.freeze({ pending: '待批', approved: '已放行', denied: '已拒绝' });
/** 事件种类：登记、裁决、拉黑、移出名单。 */
export const EVENT_KINDS = Object.freeze(['registered', 'approved', 'denied', 'blocked', 'unblocked']);
/** 访客账上限（超出时挤掉最老的**已裁决**条目，待批一条都不挤）。 */
export const VISITOR_MAX = 80;
/** 硬上限：全员待批时的兜底（到这一条不管状态都挤最老的，防数组无限长）。 */
export const VISITOR_HARD_MAX = 400;
/** 拉黑名单上限。 */
export const BLOCKLIST_MAX = 40;
/** 历史读数默认条数。 */
export const HISTORY_DEFAULT = 8;
/** 名字长度上限（过长名字按截断处理，不拒收 —— 拒收会把真人也挡在外面）。 */
export const NAME_MAX = 24;

function str(v) { return String(v == null ? '' : v).trim(); }
function isStatus(v) { return STATUSES.indexOf(str(v)) >= 0; }
function statusOf(v) { const s = str(v); return isStatus(s) ? s : 'denied'; }
/** 名字归一：去掉首尾空白并按上限截断；空名回空串（调用方判 name-required）。 */
function nameOf(v) { return str(v).slice(0, NAME_MAX); }
/** 时间归一：只接受有限数字或非空字符串，别的回 null（不许拿墙钟兜底）。 */
function timeOf(v) {
    if (typeof v === 'number' && Number.isFinite(v)) return v;
    const s = str(v);
    return s ? s : null;
}
/** 时间比较：数字与字符串同形时按字典序，跨形时按「谁有数谁在前」的稳定序。 */
function timeKey(v) {
    const t = timeOf(v);
    if (t === null) return -Infinity;
    return (typeof t === 'number') ? t : Number.MAX_SAFE_INTEGER;
}
function hashOf(text) {
    let h = 0x811c9dc5;
    const s = String(text);
    for (let i = 0; i < s.length; i++) {
        h ^= s.charCodeAt(i);
        h = (h + ((h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24))) >>> 0;
    }
    return h.toString(16).padStart(8, '0');
}

/** 空账。 */
export function createVisitorState() {
    return { version: VISITOR_VERSION, seq: 0, visitors: [], blocklist: [], events: [] };
}

/** 一条访客归一（认不出的状态落 denied；没有名字的行直接丢）。 */
function normalizeVisitor(raw) {
    const o = (raw && typeof raw === 'object') ? raw : null;
    if (!o) return null;
    const name = nameOf(o.name);
    if (!name) return null;
    const at = timeOf(o.at);
    if (at === null) return null;
    return {
        id: str(o.id) || '',
        name: name,
        purpose: str(o.purpose).slice(0, 40),
        at: at,
        status: statusOf(o.status),
        decidedAt: timeOf(o.decidedAt)
    };
}

/** 一条名单归一。 */
function normalizeBlock(raw) {
    const o = (raw && typeof raw === 'object') ? raw : null;
    if (!o) return null;
    const name = nameOf(o.name);
    if (!name) return null;
    return { name: name, at: timeOf(o.at), reason: str(o.reason).slice(0, 40) };
}

/** 一条事件归一（认不出的种类丢）。 */
function normalizeEvent(raw) {
    const o = (raw && typeof raw === 'object') ? raw : null;
    if (!o) return null;
    const kind = str(o.kind);
    if (EVENT_KINDS.indexOf(kind) < 0) return null;
    return { kind: kind, name: nameOf(o.name), at: timeOf(o.at), note: str(o.note).slice(0, 60) };
}

/** 挤掉超限条目：先挤最老的已裁决；全员待批时才动待批（且只在硬上限处）。
 *  归一化与登记两条路径共用同一个挤行口径 —— 否则「待批一条都不挤」在归一化里
 *  会被 `slice(-MAX)` 悄悄破掉（这是初版真实踩到的坑：81 条的账一进归一化就变 80 条，
 *  最老的待批被无声丢掉，登记那边的 dropped 永远是 0）。 */
function trimVisitors(rows) {
    let dropped = 0;
    while (rows.length > VISITOR_MAX) {
        const idx = rows.findIndex(function (v) { return v.status !== 'pending'; });
        if (idx < 0) break;
        rows.splice(idx, 1);
        dropped += 1;
    }
    while (rows.length > VISITOR_HARD_MAX) {
        rows.shift();
        dropped += 1;
    }
    return dropped;
}

/** 归一化：脏数据一律按闭集收口，不悄悄放宽。 */
export function normalizeVisitorState(raw) {
    const o = (raw && typeof raw === 'object') ? raw : {};
    const visitors = [];
    const seenIds = {};
    const srcV = Array.isArray(o.visitors) ? o.visitors : [];
    for (const row of srcV) {
        const v = normalizeVisitor(row);
        if (!v) continue;
        if (v.id && seenIds[v.id]) continue;
        if (v.id) seenIds[v.id] = true;
        visitors.push(v);
    }
    const blocklist = [];
    const seenNames = {};
    const srcB = Array.isArray(o.blocklist) ? o.blocklist : [];
    for (const row of srcB) {
        const b = normalizeBlock(row);
        if (!b) continue;
        if (seenNames[b.name]) continue;
        seenNames[b.name] = true;
        blocklist.push(b);
    }
    const events = [];
    const srcE = Array.isArray(o.events) ? o.events : [];
    for (const row of srcE) {
        const e = normalizeEvent(row);
        if (e) events.push(e);
    }
    const seq = (typeof o.seq === 'number' && Number.isFinite(o.seq) && o.seq >= 0)
        ? Math.floor(o.seq) : visitors.length;
    return {
        version: VISITOR_VERSION,
        seq: seq,
        visitors: visitors,
        blocklist: blocklist.slice(-BLOCKLIST_MAX),
        events: events.slice(-VISITOR_MAX * 2)
    };
}

function copyState(state) {
    const s = normalizeVisitorState(state);
    return {
        version: VISITOR_VERSION,
        seq: s.seq,
        visitors: s.visitors.slice(),
        blocklist: s.blocklist.slice(),
        events: s.events.slice()
    };
}

function pushEvent(state, kind, name, at, note) {
    state.events.push({ kind: kind, name: name, at: at, note: str(note) });
    if (state.events.length > VISITOR_MAX * 2) state.events = state.events.slice(-VISITOR_MAX * 2);
}

function countByStatus(state) {
    const out = { pending: 0, approved: 0, denied: 0 };
    for (const v of state.visitors) out[v.status] += 1;
    return out;
}

/** 某名字是否在名单里（返回那条，人话用）。 */
export function blockedEntryOf(state, name) {
    const s = normalizeVisitorState(state);
    const n = nameOf(name);
    if (!n) return null;
    for (const b of s.blocklist) if (b.name === n) return b;
    return null;
}

/* ---------------- 1. 登记 ---------------- */

/** 登记一位访客：name 必填、不得在名单里、同名待批不重复登记。 */
export function registerVisitor(state, spec) {
    const s = copyState(state);
    const o = (spec && typeof spec === 'object') ? spec : {};
    const name = nameOf(o.name);
    if (!name) return { ok: false, reason: 'name-required', state: s };
    const at = timeOf(o.at);
    if (at === null) return { ok: false, reason: 'at-required', state: s };
    const blocked = blockedEntryOf(s, name);
    if (blocked) {
        return {
            ok: false, reason: 'blocked', state: s,
            note: '「' + name + '」在拉黑名单里（' + String(blocked.at === null ? '时间未记' : blocked.at) + ' 入册），不予登记'
        };
    }
    const dup = s.visitors.filter(function (v) { return v.name === name && v.status === 'pending'; })[0];
    if (dup) return { ok: false, reason: 'duplicate-pending', state: s, id: dup.id };
    s.seq += 1;
    const id = 'v' + String(s.seq);
    const row = { id: id, name: name, purpose: str(o.purpose).slice(0, 40), at: at, status: 'pending', decidedAt: null };
    s.visitors.push(row);
    pushEvent(s, 'registered', name, at, row.purpose);
    /* 上限：只挤最老的**已裁决**条目；待批的永不挤掉（挤掉等于偷偷撤了主人的待办）。 */
    const dropped = trimVisitors(s.visitors);
    return { ok: true, state: s, id: id, row: row, dropped: dropped };
}

/* ---------------- 2. 审批 ---------------- */

/** 裁决一位访客：decision 只认 approve / deny，只有待批可裁决，名单里的人不许放行。 */
export function decideVisitor(state, id, decision, at) {
    const s = copyState(state);
    const target = str(id);
    const dec = str(decision);
    if (dec !== 'approve' && dec !== 'deny') return { ok: false, reason: 'bad-decision', state: s };
    const row = s.visitors.filter(function (v) { return v.id === target; })[0];
    if (!row) return { ok: false, reason: 'not-found', state: s };
    if (row.status !== 'pending') {
        return { ok: false, reason: 'already-decided', state: s, current: row.status };
    }
    if (dec === 'approve' && blockedEntryOf(s, row.name)) {
        return { ok: false, reason: 'blocked-visitor', state: s };
    }
    const when = timeOf(at);
    if (when === null) return { ok: false, reason: 'at-required', state: s };
    row.status = (dec === 'approve') ? 'approved' : 'denied';
    row.decidedAt = when;
    pushEvent(s, row.status, row.name, when, '');
    return { ok: true, state: s, row: row, status: row.status };
}

/* ---------------- 3. 历史 ---------------- */

/** 历史：按登记时间倒序，给出状态计数与「被截掉几笔」。 */
export function historyOf(state, limit) {
    const s = normalizeVisitorState(state);
    const cap = (typeof limit === 'number' && Number.isFinite(limit) && limit > 0)
        ? Math.floor(limit) : HISTORY_DEFAULT;
    const sorted = s.visitors.slice().sort(function (a, b) {
        const d = timeKey(b.at) - timeKey(a.at);
        if (d !== 0) return d;
        return (b.id > a.id) ? 1 : ((b.id < a.id) ? -1 : 0);
    });
    const rows = sorted.slice(0, cap);
    const counts = countByStatus(s);
    const empty = s.visitors.length === 0;
    return {
        ok: true,
        rows: rows,
        empty: empty,
        shown: rows.length,
        total: s.visitors.length,
        dropped: Math.max(0, sorted.length - rows.length),
        counts: counts,
        line: empty
            ? '历史：还没有登记过任何访客'
            : ('历史：' + String(counts.pending) + ' 待批 / ' + String(counts.approved) + ' 已放行 / '
                + String(counts.denied) + ' 已拒绝 · 共 ' + String(s.visitors.length) + ' 笔')
    };
}

/* ---------------- 4. 通知 ---------------- */

/** 通知读数：待批条目 + 未读数；「一次都没登记过」与「都处理完了」严格分开。 */
export function notificationsOf(state) {
    const s = normalizeVisitorState(state);
    const pending = s.visitors.filter(function (v) { return v.status === 'pending'; });
    const counts = countByStatus(s);
    if (s.visitors.length === 0) {
        return { ok: true, state: 'no-entry', pending: [], unread: 0, line: '通知：还没有访客登记，谈不上一件待批' };
    }
    if (pending.length === 0) {
        return {
            ok: true, state: 'clear', pending: [], unread: 0,
            line: '通知：没有待批（已放行 ' + String(counts.approved) + ' / 已拒绝 ' + String(counts.denied) + '）'
        };
    }
    return {
        ok: true, state: 'pending', pending: pending.slice(), unread: pending.length,
        line: '通知：' + String(pending.length) + ' 位访客在等主人裁决（' +
            pending.slice(0, 3).map(function (v) { return v.name; }).join('、') +
            (pending.length > 3 ? ' 等' : '') + '）'
    };
}

/* ---------------- 5. 拉黑名单 ---------------- */

/** 名单读数。 */
export function blocklistOf(state) {
    const s = normalizeVisitorState(state);
    const rows = s.blocklist.slice().sort(function (a, b) { return timeKey(b.at) - timeKey(a.at); });
    return {
        ok: true,
        rows: rows,
        empty: rows.length === 0,
        line: rows.length === 0
            ? '拉黑名单：空（谁都还没被挡在门外）'
            : ('拉黑名单：' + String(rows.length) + ' 人（' + rows.slice(0, 3).map(function (b) { return b.name; }).join('、') +
                (rows.length > 3 ? ' 等' : '') + '）')
    };
}

/** 拉黑：入册要连坐同名待批（当场作废成 denied 并回执）。 */
export function blockVisitor(state, spec) {
    const s = copyState(state);
    const o = (spec && typeof spec === 'object') ? spec : {};
    const name = nameOf(o.name);
    if (!name) return { ok: false, reason: 'name-required', state: s };
    const at = timeOf(o.at);
    if (at === null) return { ok: false, reason: 'at-required', state: s };
    if (blockedEntryOf(s, name)) return { ok: false, reason: 'duplicate-block', state: s };
    if (s.blocklist.length >= BLOCKLIST_MAX) return { ok: false, reason: 'blocklist-full', state: s };
    s.blocklist.push({ name: name, at: at, reason: str(o.reason).slice(0, 40) });
    const voided = [];
    for (const v of s.visitors) {
        if (v.name !== name || v.status !== 'pending') continue;
        v.status = 'denied';
        v.decidedAt = at;
        voided.push(v.id);
        pushEvent(s, 'denied', name, at, '拉黑连坐作废');
    }
    pushEvent(s, 'blocked', name, at, o.reason || '');
    return {
        ok: true, state: s, name: name, voided: voided,
        note: voided.length > 0
            ? ('「' + name + '」已入名单，同时作废 ' + String(voided.length) + ' 条待批')
            : ('「' + name + '」已入名单')
    };
}

/** 移出名单。 */
export function unblockVisitor(state, name, at) {
    const s = copyState(state);
    const n = nameOf(name);
    if (!n) return { ok: false, reason: 'name-required', state: s };
    const idx = s.blocklist.findIndex(function (b) { return b.name === n; });
    if (idx < 0) return { ok: false, reason: 'not-found', state: s };
    s.blocklist.splice(idx, 1);
    pushEvent(s, 'unblocked', n, timeOf(at), '');
    return { ok: true, state: s, name: n };
}

/* ---------------- 6. 导出 ---------------- */

/** 导出：确定性文本 + 8 位校验。 */
export function exportOf(state) {
    const s = normalizeVisitorState(state);
    const counts = countByStatus(s);
    const lines = [];
    lines.push('访客账 v' + String(VISITOR_VERSION));
    lines.push('登记 ' + String(s.visitors.length) + ' 笔 · 待批 ' + String(counts.pending) +
        ' · 放行 ' + String(counts.approved) + ' · 拒绝 ' + String(counts.denied) +
        ' · 名单 ' + String(s.blocklist.length) + ' 人');
    const sorted = s.visitors.slice().sort(function (a, b) {
        const d = timeKey(a.at) - timeKey(b.at);
        if (d !== 0) return d;
        return (a.id > b.id) ? 1 : ((a.id < b.id) ? -1 : 0);
    });
    for (const v of sorted) {
        lines.push([v.id, v.name, STATUS_LABELS[v.status], String(v.at), v.purpose || '-'].join(' | '));
    }
    for (const b of s.blocklist.slice().sort(function (a, b2) { return (a.name > b2.name) ? 1 : -1; })) {
        lines.push(['block', b.name, String(b.at === null ? '-' : b.at), b.reason || '-'].join(' | '));
    }
    const body = lines.join('\n');
    return body + '\n#' + hashOf(body);
}

/* ---------------- 一行读数与自检 ---------------- */

/** 一行总读数（页面顶栏 / 宿主共用）。 */
export function visitorLine(state) {
    const s = normalizeVisitorState(state);
    const counts = countByStatus(s);
    if (s.visitors.length === 0 && s.blocklist.length === 0) return '访客：还没有账（没登记过，也没拉黑过谁）';
    return '访客：待批 ' + String(counts.pending) + ' · 放行 ' + String(counts.approved) +
        ' · 拒绝 ' + String(counts.denied) + ' · 名单 ' + String(s.blocklist.length) +
        ' · 历史 ' + String(s.visitors.length) + ' 笔';
}

/** 自检：六件事各跑一遍最小路径，问题按名字点名。 */
export function visitorSelfCheck() {
    const problems = [];
    const base = createVisitorState();
    /* 1. 登记：空名拒收、正常登记成功、同名待批不重复。 */
    if (registerVisitor(base, { name: '  ', at: 1 }).ok !== false) problems.push('register-name');
    const r1 = registerVisitor(base, { name: '阿海', at: 10, purpose: '送水' });
    if (!r1.ok || r1.state.visitors.length !== 1 || r1.id !== 'v1') problems.push('register-ok');
    if (registerVisitor(r1.state, { name: '阿海', at: 11 }).reason !== 'duplicate-pending') problems.push('register-dup');
    /* 2. 审批：待批可批、重复裁决二次拒绝、非法裁决拒收。 */
    const d1 = decideVisitor(r1.state, 'v1', 'approve', 12);
    if (!d1.ok || d1.state.visitors[0].status !== 'approved') problems.push('decide-approve');
    if (decideVisitor(d1.state, 'v1', 'deny', 13).reason !== 'already-decided') problems.push('decide-twice');
    if (decideVisitor(d1.state, 'v1', 'maybe', 13).reason !== 'bad-decision') problems.push('decide-bad');
    if (decideVisitor(d1.state, 'v9', 'approve', 13).reason !== 'not-found') problems.push('decide-missing');
    /* 3. 历史：倒序、计数、空账口径。 */
    const hist = historyOf(d1.state);
    if (hist.total !== 1 || hist.counts.approved !== 1) problems.push('history-count');
    if (hist.rows.length !== 1 || hist.rows[0].name !== '阿海') problems.push('history-row');
    if (historyOf(createVisitorState()).empty !== true) problems.push('history-empty');
    /* 4. 通知：空账、清空、待批三态。 */
    if (notificationsOf(createVisitorState()).state !== 'no-entry') problems.push('notify-empty');
    if (notificationsOf(d1.state).state !== 'clear') problems.push('notify-clear');
    const p1 = registerVisitor(d1.state, { name: '小满', at: 20 });
    if (notificationsOf(p1.state).state !== 'pending' || notificationsOf(p1.state).unread !== 1) problems.push('notify-pending');
    /* 5. 拉黑：入册拒登记、连坐作废待批、移出后可再登记。 */
    const b1 = blockVisitor(p1.state, { name: '小满', at: 30, reason: '骚扰' });
    if (!b1.ok || b1.voided.length !== 1) problems.push('block-void');
    if (blockedEntryOf(b1.state, '小满') === null) problems.push('block-entry');
    if (registerVisitor(b1.state, { name: '小满', at: 31 }).reason !== 'blocked') problems.push('block-register');
    if (blockVisitor(b1.state, { name: '小满', at: 32 }).reason !== 'duplicate-block') problems.push('block-dup');
    const u1 = unblockVisitor(b1.state, '小满', 33);
    if (!u1.ok || registerVisitor(u1.state, { name: '小满', at: 34 }).ok !== true) problems.push('unblock-register');
    /* 6. 导出：同一份账两次逐字相同，改一笔必变，且带 8 位校验。 */
    const e1 = exportOf(d1.state);
    const e2 = exportOf(d1.state);
    if (e1 !== e2) problems.push('export-stable');
    if (e1 === exportOf(p1.state)) problems.push('export-changes');
    if (!/^#[0-9a-f]{8}$/.test(e1.split('\n').slice(-1)[0])) problems.push('export-digest');
    /* 7. 一行读数：空账与有账两种口径。 */
    if (visitorLine(createVisitorState()).indexOf('还没有账') < 0) problems.push('line-empty');
    if (visitorLine(d1.state).indexOf('放行 1') < 0) problems.push('line-count');
    return {
        ok: problems.length === 0,
        problems: problems,
        line: visitorLine(d1.state)
    };
}
