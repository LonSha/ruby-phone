/* ============================================================
 * apps/sullydesk/ticket-desk-face.js — R28-BO10「治理工单可玩面」纯状态面
 * ------------------------------------------------------------
 * 【治的欠债】sullydesk 目录 564 行里三件事全在「看懂一份导出安不安全」
 *   （凭据扫描 / 分组过滤 / 收藏指纹），而**发现之后怎么办**一行都没有：
 *   谁开的单、卡在谁手里、回了几次、什么优先级、关没关、处理模板是哪个、
 *   这周一共多少单 —— 全部只能靠正文口头交代，手机里没有账。
 *
 * 【六件事】开单 / 回复 / 关闭 / 优先级 / 模板 / 统计。纯函数：
 *   吃旧状态回新状态 + 可读回执，不碰 DOM、不写 storage、不取墙钟（时间由调用方给）。
 *
 * 【六条纪律】
 *   1. 没有标题不许开单：空白标题一律 title-required，不许造一张「无标题工单」。
 *   2. 优先级只认四档：认不出的整条拒收 bad-priority，不许静默降级成普通。
 *   3. 关闭的工单只能看：回复回 already-closed、改优先级也回 already-closed，
 *      账一个字不改；关闭本身重复调用也只是 already-closed。
 *   4. 模板只填正文：正文已经写了就不覆盖；模板名认不出拒收 bad-template，
 *      不许拿「默认模板」把用户写的东西替换掉。
 *   5. 统计区分「一张单都没有」与「统计出来都是 0」：前者说没有账；
 *      「最老未关闭」在没有未关闭单时如实说没有，不拿关闭的顶替。
 *   6. 清零与计数都是确定性的：同一份账两次统计逐字相同（含排序）。
 * ============================================================ */
'use strict';

export const TICKET_VERSION = 1;
/** 优先级闭集（低 / 普通 / 高 / 紧急）。 */
export const PRIORITIES = Object.freeze(['low', 'normal', 'high', 'urgent']);
export const PRIORITY_LABELS = Object.freeze({ low: '低', normal: '普通', high: '高', urgent: '紧急' });
/** 工单状态闭集。 */
export const STATUSES = Object.freeze(['open', 'replied', 'closed']);
export const STATUS_LABELS = Object.freeze({ open: '待处理', replied: '已回复', closed: '已关闭' });
/** 一张工单的回复上限（超出时挤掉最早的，并计数）。 */
export const REPLY_MAX = 40;
/** 工单账上限（超出时挤掉最老的**已关闭**工单，未关闭的一张都不挤）。 */
export const TICKET_MAX = 120;
/** 硬上限：全员未关闭时的兜底，防数组无限长。 */
export const TICKET_HARD_MAX = 400;
/** 标题与正文的长度上限。 */
export const TITLE_MAX = 60;
export const BODY_MAX = 600;
/** 处理模板：只填正文，不覆盖已有正文。 */
export const TEMPLATES = Object.freeze([
    Object.freeze({ id: 'mask', title: '先脱敏再重发', body: '把疑似凭据替换成占位符后重新导出，确认收件方拿到的是打码版本。' }),
    Object.freeze({ id: 'revoke', title: '吊销并换新', body: '吊销涉事密钥，发出新密钥，并在本会话记一笔换新时间。' }),
    Object.freeze({ id: 'train', title: '团队提醒', body: '把这次的字段名与截图发到团队群里，说明哪一列不许进导出。' }),
    Object.freeze({ id: 'none', title: '无需处置', body: '复核后确认只是字段名像凭据，值本身是公开内容，登记结论后关闭。' })
]);

function str(v) { return String(v == null ? '' : v).trim(); }
function isPriority(v) { return PRIORITIES.indexOf(str(v)) >= 0; }
function isStatus(v) { return STATUSES.indexOf(str(v)) >= 0; }
function statusOf(v) { const s = str(v); return isStatus(s) ? s : 'open'; }
function priorityOf(v) { const s = str(v); return isPriority(s) ? s : 'normal'; }
function timeOf(v) {
    if (typeof v === 'number' && Number.isFinite(v)) return v;
    const s = str(v);
    return s ? s : null;
}
function templateOf(id) {
    const key = str(id);
    for (const t of TEMPLATES) if (t.id === key) return t;
    return null;
}
function round1(v) { return Math.round(v * 10) / 10; }

/** 空账。 */
export function createTicketState() {
    return { version: TICKET_VERSION, seq: 0, tickets: [] };
}

/** 一条回复归一。 */
function normalizeReply(raw) {
    const o = (raw && typeof raw === 'object') ? raw : null;
    if (!o) return null;
    const text = str(o.text).slice(0, BODY_MAX);
    if (!text) return null;
    return { text: text, at: timeOf(o.at), by: str(o.by) === 'system' ? 'system' : 'owner' };
}

/** 一张工单归一（无名标题的丢掉；状态与优先级按闭集收口）。 */
function normalizeTicket(raw) {
    const o = (raw && typeof raw === 'object') ? raw : null;
    if (!o) return null;
    const title = str(o.title).slice(0, TITLE_MAX);
    if (!title) return null;
    const at = timeOf(o.createdAt);
    if (at === null) return null;
    const replies = [];
    const src = Array.isArray(o.replies) ? o.replies : [];
    for (const row of src) {
        const r = normalizeReply(row);
        if (r) replies.push(r);
    }
    const status = statusOf(o.status);
    return {
        id: str(o.id) || '',
        title: title,
        body: str(o.body).slice(0, BODY_MAX),
        priority: priorityOf(o.priority),
        status: status,
        templateId: templateOf(o.templateId) ? str(o.templateId) : '',
        createdAt: at,
        updatedAt: timeOf(o.updatedAt) || at,
        closedAt: status === 'closed' ? (timeOf(o.closedAt) || null) : null,
        closeReason: status === 'closed' ? str(o.closeReason).slice(0, 80) : '',
        replies: replies.slice(-REPLY_MAX)
    };
}

/** 挤行：先挤最老的已关闭；全员未关闭时才动（且只在硬上限处）。 */
function trimTickets(rows) {
    let dropped = 0;
    while (rows.length > TICKET_MAX) {
        const idx = rows.findIndex(function (t) { return t.status === 'closed'; });
        if (idx < 0) break;
        rows.splice(idx, 1);
        dropped += 1;
    }
    while (rows.length > TICKET_HARD_MAX) {
        rows.shift();
        dropped += 1;
    }
    return dropped;
}

/** 只做硬上限：归一化用这一支。
 *  归一化若也走「挤已关闭」，121 条的账一过归一化就把最老的已关闭悄悄挤掉，
 *  于是登记那边的 dropped 永远是 0，「未关闭一张都不挤」也失去了可验性。 */
function hardTrim(rows) {
    let dropped = 0;
    while (rows.length > TICKET_HARD_MAX) {
        rows.shift();
        dropped += 1;
    }
    return dropped;
}

/** 归一化：脏数据按闭集收口，不悄悄放宽。 */
export function normalizeTicketState(raw) {
    const o = (raw && typeof raw === 'object') ? raw : {};
    const tickets = [];
    const seen = {};
    const src = Array.isArray(o.tickets) ? o.tickets : [];
    for (const row of src) {
        const t = normalizeTicket(row);
        if (!t) continue;
        if (t.id && seen[t.id]) continue;
        if (t.id) seen[t.id] = true;
        tickets.push(t);
    }
    hardTrim(tickets);
    const seq = (typeof o.seq === 'number' && Number.isFinite(o.seq) && o.seq >= 0)
        ? Math.floor(o.seq) : tickets.length;
    return { version: TICKET_VERSION, seq: seq, tickets: tickets };
}

function copyState(state) {
    const s = normalizeTicketState(state);
    return { version: TICKET_VERSION, seq: s.seq, tickets: s.tickets.map(function (t) {
        return {
            id: t.id, title: t.title, body: t.body, priority: t.priority, status: t.status,
            templateId: t.templateId, createdAt: t.createdAt, updatedAt: t.updatedAt,
            closedAt: t.closedAt, closeReason: t.closeReason, replies: t.replies.slice()
        };
    }) };
}

function findTicket(state, id) {
    const key = str(id);
    for (const t of state.tickets) if (t.id === key) return t;
    return null;
}

function countBy(list, key, pool) {
    const out = {};
    for (const k of pool) out[k] = 0;
    for (const row of list) out[row[key]] += 1;
    return out;
}

/* ---------------- 1. 开单 ---------------- */

/** 开单：标题必填、优先级闭集、模板只填正文。 */
export function openTicket(state, spec) {
    const s = copyState(state);
    const o = (spec && typeof spec === 'object') ? spec : {};
    const title = str(o.title).slice(0, TITLE_MAX);
    if (!title) return { ok: false, reason: 'title-required', state: s };
    const at = timeOf(o.at);
    if (at === null) return { ok: false, reason: 'at-required', state: s };
    const pri = str(o.priority);
    if (pri && !isPriority(pri)) return { ok: false, reason: 'bad-priority', state: s };
    const tplId = str(o.templateId);
    const tpl = tplId ? templateOf(tplId) : null;
    if (tplId && !tpl) return { ok: false, reason: 'bad-template', state: s };
    let body = str(o.body).slice(0, BODY_MAX);
    /* 模板只填正文：正文已经写了就不覆盖。 */
    let bodyFrom = 'input';
    if (!body && tpl) {
        body = tpl.body;
        bodyFrom = 'template';
    }
    s.seq += 1;
    const id = 'T' + String(s.seq);
    const row = {
        id: id, title: title, body: body, priority: pri || 'normal', status: 'open',
        templateId: tpl ? tpl.id : '', createdAt: at, updatedAt: at,
        closedAt: null, closeReason: '', replies: []
    };
    s.tickets.push(row);
    const dropped = trimTickets(s.tickets);
    return { ok: true, state: s, id: id, row: row, bodyFrom: bodyFrom, dropped: dropped };
}

/* ---------------- 2. 回复 ---------------- */

/** 回复：只有未关闭的能回；回复后状态变 replied（关闭后再回一律拒）。 */
export function replyTicket(state, id, text, at, by) {
    const s = copyState(state);
    const row = findTicket(s, id);
    if (!row) return { ok: false, reason: 'not-found', state: s };
    if (row.status === 'closed') return { ok: false, reason: 'already-closed', state: s };
    const body = str(text).slice(0, BODY_MAX);
    if (!body) return { ok: false, reason: 'text-required', state: s };
    const when = timeOf(at);
    if (when === null) return { ok: false, reason: 'at-required', state: s };
    const entry = { text: body, at: when, by: str(by) === 'system' ? 'system' : 'owner' };
    row.replies.push(entry);
    let dropped = 0;
    while (row.replies.length > REPLY_MAX) {
        row.replies.shift();
        dropped += 1;
    }
    row.status = 'replied';
    row.updatedAt = when;
    return { ok: true, state: s, row: row, reply: entry, dropped: dropped, count: row.replies.length };
}

/* ---------------- 3. 关闭 ---------------- */

/** 关闭：只有未关闭的能关；重复关闭只报 already-closed。 */
export function closeTicket(state, id, reason, at) {
    const s = copyState(state);
    const row = findTicket(s, id);
    if (!row) return { ok: false, reason: 'not-found', state: s };
    if (row.status === 'closed') return { ok: false, reason: 'already-closed', state: s };
    const when = timeOf(at);
    if (when === null) return { ok: false, reason: 'at-required', state: s };
    row.status = 'closed';
    row.closedAt = when;
    row.updatedAt = when;
    row.closeReason = str(reason).slice(0, 80);
    return { ok: true, state: s, row: row };
}

/* ---------------- 4. 优先级 ---------------- */

/** 改优先级：闭集只认四档；已关闭的不许改。 */
export function setPriority(state, id, priority, at) {
    const s = copyState(state);
    const row = findTicket(s, id);
    if (!row) return { ok: false, reason: 'not-found', state: s };
    const pri = str(priority);
    if (!isPriority(pri)) return { ok: false, reason: 'bad-priority', state: s };
    if (row.status === 'closed') return { ok: false, reason: 'already-closed', state: s };
    if (row.priority === pri) return { ok: true, state: s, row: row, unchanged: true };
    const before = row.priority;
    row.priority = pri;
    const when = timeOf(at);
    if (when !== null) row.updatedAt = when;
    return { ok: true, state: s, row: row, before: before, unchanged: false };
}

/* ---------------- 5. 模板 ---------------- */

/** 模板清单（只读）。 */
export function templatesOf() {
    return { ok: true, rows: TEMPLATES.map(function (t) {
        return { id: t.id, title: t.title, body: t.body };
    }), line: '处理模板：' + String(TEMPLATES.length) + ' 个（' +
        TEMPLATES.map(function (t) { return t.title; }).join(' / ') + '）' };
}

/** 给一张未关闭的工单套模板（只填正文，已有正文不覆盖）。 */
export function applyTemplate(state, id, templateId, at) {
    const s = copyState(state);
    const row = findTicket(s, id);
    if (!row) return { ok: false, reason: 'not-found', state: s };
    if (row.status === 'closed') return { ok: false, reason: 'already-closed', state: s };
    const tpl = templateOf(templateId);
    if (!tpl) return { ok: false, reason: 'bad-template', state: s };
    if (row.body) {
        return { ok: true, state: s, row: row, applied: false, note: '这张单已经有正文，模板不覆盖' };
    }
    row.body = tpl.body;
    row.templateId = tpl.id;
    const when = timeOf(at);
    if (when !== null) row.updatedAt = when;
    return { ok: true, state: s, row: row, applied: true, note: '已套用「' + tpl.title + '」' };
}

/* ---------------- 6. 统计 ---------------- */

/** 统计：按状态 / 优先级计数、回复总数、最老未关闭；空账与零分开说。 */
export function statisticsOf(state, now) {
    const s = normalizeTicketState(state);
    const total = s.tickets.length;
    const byStatus = countBy(s.tickets, 'status', STATUSES);
    const byPriority = countBy(s.tickets, 'priority', PRIORITIES);
    const replies = s.tickets.reduce(function (a, t) { return a + t.replies.length; }, 0);
    const opened = s.tickets.filter(function (t) { return t.status !== 'closed'; });
    const oldest = opened.slice().sort(function (a, b) {
        const d = (typeof a.createdAt === 'number' ? a.createdAt : 0) - (typeof b.createdAt === 'number' ? b.createdAt : 0);
        if (d !== 0) return d;
        return (a.id > b.id) ? 1 : ((a.id < b.id) ? -1 : 0);
    })[0] || null;
    const nowAt = timeOf(now);
    const age = (oldest && nowAt !== null && typeof oldest.createdAt === 'number' && typeof nowAt === 'number')
        ? round1((nowAt - oldest.createdAt) / 3600000) : null;
    return {
        ok: true,
        total: total,
        empty: total === 0,
        byStatus: byStatus,
        byPriority: byPriority,
        replies: replies,
        notClosed: opened.length,
        oldest: oldest ? { id: oldest.id, title: oldest.title, createdAt: oldest.createdAt, ageHours: age } : null,
        line: total === 0
            ? '工单统计：一张单都还没有'
            : ('工单统计：共 ' + String(total) + ' 张 · 待处理 ' + String(byStatus.open) +
                ' · 已回复 ' + String(byStatus.replied) + ' · 已关闭 ' + String(byStatus.closed) +
                ' · 回复 ' + String(replies) + ' 条')
    };
}

/** 一行总读数。 */
export function ticketLine(state) {
    const s = normalizeTicketState(state);
    if (s.tickets.length === 0) return '工单：还没有账（一张单都没开过）';
    const byStatus = countBy(s.tickets, 'status', STATUSES);
    const urgent = s.tickets.filter(function (t) {
        return t.status !== 'closed' && t.priority === 'urgent';
    }).length;
    return '工单：待处理 ' + String(byStatus.open) + ' · 已回复 ' + String(byStatus.replied) +
        ' · 已关闭 ' + String(byStatus.closed) + ' · 紧急未关 ' + String(urgent) +
        ' · 共 ' + String(s.tickets.length) + ' 张';
}

/** 自检：六件事各跑一遍最小路径，问题按名字点名。 */
export function ticketSelfCheck() {
    const problems = [];
    const base = createTicketState();
    /* 1. 开单：空标题拒、非法优先级拒、模板名认不出拒、正常开单拿到 T1。 */
    if (openTicket(base, { title: '  ', at: 1 }).ok !== false) problems.push('open-title');
    if (openTicket(base, { title: 'x', at: 1, priority: 'someday' }).reason !== 'bad-priority') problems.push('open-priority');
    if (openTicket(base, { title: 'x', at: 1, templateId: 'nope' }).reason !== 'bad-template') problems.push('open-template');
    const o1 = openTicket(base, { title: '导出里有 secret', at: 10, priority: 'high', templateId: 'mask' });
    if (!o1.ok || o1.id !== 'T1' || o1.state.tickets.length !== 1) problems.push('open-ok');
    if (o1.bodyFrom !== 'template' || !o1.row.body) problems.push('open-template-body');
    const o2 = openTicket(base, { title: '已有正文', at: 11, body: '我自己写的', templateId: 'mask' });
    if (o2.bodyFrom !== 'input' || o2.row.body !== '我自己写的') problems.push('open-body-kept');
    /* 2. 回复：正常一条、回复后状态变 replied、关闭后拒回、空文本拒。 */
    const r1 = replyTicket(o1.state, 'T1', '先别发，我打码', 12);
    if (!r1.ok || r1.row.status !== 'replied' || r1.count !== 1) problems.push('reply-ok');
    if (replyTicket(o1.state, 'T1', '   ', 12).reason !== 'text-required') problems.push('reply-text');
    if (replyTicket(o1.state, 'T9', 'x', 12).reason !== 'not-found') problems.push('reply-missing');
    /* 3. 关闭：正常关、重复关拒、关闭后回复拒。 */
    const c1 = closeTicket(r1.state, 'T1', '已换成打码版', 13);
    if (!c1.ok || c1.row.status !== 'closed' || c1.row.closedAt !== 13) problems.push('close-ok');
    if (closeTicket(c1.state, 'T1', '再关一次', 14).reason !== 'already-closed') problems.push('close-twice');
    if (replyTicket(c1.state, 'T1', '还想再说一句', 15).reason !== 'already-closed') problems.push('close-reply');
    /* 4. 优先级：闭集只认四档、关闭后不许改、同值回 unchanged。 */
    const p1 = setPriority(o1.state, 'T1', 'urgent', 16);
    if (!p1.ok || p1.row.priority !== 'urgent' || p1.before !== 'high') problems.push('priority-set');
    if (setPriority(o1.state, 'T1', 'someday', 16).reason !== 'bad-priority') problems.push('priority-bad');
    if (setPriority(c1.state, 'T1', 'low', 16).reason !== 'already-closed') problems.push('priority-closed');
    if (setPriority(o1.state, 'T1', 'high', 16).unchanged !== true) problems.push('priority-same');
    /* 5. 模板：清单四个、已有正文不覆盖、关闭后不许套。 */
    const tl = templatesOf();
    if (tl.rows.length !== TEMPLATES.length) problems.push('templates-count');
    const ap = applyTemplate(o1.state, 'T1', 'revoke', 17);
    if (ap.applied !== false) problems.push('template-keep');
    const ap2 = applyTemplate(openTicket(base, { title: '空正文单', at: 20 }).state, 'T1', 'revoke', 21);
    if (ap2.applied !== true || !ap2.row.body) problems.push('template-fill');
    if (applyTemplate(c1.state, 'T1', 'revoke', 22).reason !== 'already-closed') problems.push('template-closed');
    /* 6. 统计：空账口径、计数、最老未关闭、没有未关闭时说没有。 */
    const st0 = statisticsOf(createTicketState());
    if (st0.total !== 0 || st0.empty !== true || st0.oldest !== null) problems.push('stats-empty');
    const two = openTicket(openTicket(base, { title: 'A', at: 100 }).state, { title: 'B', at: 200, priority: 'urgent' });
    const st = statisticsOf(two.state, 3600100);
    if (st.total !== 2 || st.byStatus.open !== 2 || st.byPriority.urgent !== 1) problems.push('stats-count');
    if (!st.oldest || st.oldest.id !== 'T1') problems.push('stats-oldest');
    if (st.oldest && st.oldest.ageHours !== 1) problems.push('stats-age');
    const allClosed = closeTicket(closeTicket(two.state, 'T1', '', 300).state, 'T2', '', 301);
    if (statisticsOf(allClosed.state, 400).oldest !== null) problems.push('stats-no-oldest');
    /* 7. 一行读数两口径。 */
    if (ticketLine(createTicketState()).indexOf('还没有账') < 0) problems.push('line-empty');
    if (ticketLine(two.state).indexOf('紧急未关 1') < 0) problems.push('line-urgent');
    return { ok: problems.length === 0, problems: problems, line: ticketLine(two.state) };
}