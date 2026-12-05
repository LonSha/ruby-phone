/* ========================================================
 *  notice-inbox.js — 通知中心「统一收件箱」判据（P3-2）
 * --------------------------------------------------------
 *  【为什么有这一层】
 *  通知中心原先只有两条各自为政的读数：行上的「未读高亮」（`nc-unread`）
 *  与离场回顾里的「已过期」小标签（`m.stale`）。也就是说
 *    · 「已读 / 未读」由视图自己看着 `read` 字段判；
 *    · 「过期」只在**另一个面**（离场回顾）被标过；
 *    · 没有任何一处能回答「这台手机现在共有几条通知，其中未读几条、已读几条、过期几条」。
 *  玩家看到的是三样东西各说各话，而不是一个收件箱。
 *
 *  【这一层的口径（P3-2 验收）】
 *   1. 跨 App 聚合：按 appId 计数（缺 appId 归 __sys__，与视图的 APP_LABEL 一致），
 *      同 id 出现多次只算一次（重复的 id 要点名，不许悄悄翻倍）。
 *   2. 三态分开且**互斥**：每条通知归属恰好一态 —— unread / read / expired。
 *      分桶必须守恒（三态之和 = 去重后的条数），守恒不成立就是判不了，不许当通过。
 *   3. 过期是终态：一条通知读过之后仍然会过期，所以「过期」优先于「已读」判定。
 *      反过来判（先看 read）会把「读过又过期」算成已读，过期那一档永远漏数。
 *   4. read 字段缺失按未读处理（真源 push 默认写 false），但单独计一个 assumedUnread
 *      读数 —— 不假装那是「真源明确说未读」。
 *
 *  【诚实边界】
 *   · 真源（config/system-notifications.js）目前**不写**过期字段：push() 落账的是
 *     id / ts / title / message / icon / appId / senderKey / read / count / tier / meta。
 *     所以本层认三种过期表达（expired 标记、stale 标记、expiresAt 到期），
 *     当前真机读数里过期一档会是 0 —— 那是**读数**，不是缺陷，note 里会写明。
 *   · 本层是纯判据：不写任何东西，也不改 read（标记已读仍走 NotificationLog）。
 *   · 只在传入的数组上成立：范式隐藏、chip 筛选都是「这一屏看什么」，
 *     收件箱要的是**全部**，调用方必须传过滤前的行。
 * ======================================================== */

/** 三态的固定顺序：判据、渲染、读数都以此为准。 */
export const INBOX_STATES = ['unread', 'read', 'expired'];

/** 玩家看到的名字。 */
export const INBOX_LABELS = { unread: '未读', read: '已读', expired: '过期' };

/** 真源里表示「这条已经过期」的显式标记。 */
const EXPIRE_MARKS = ['expired', 'stale'];

function isPlainObject(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/**
 * 单条通知归属哪一态。返回 INBOX_STATES 之一。
 * 顺序是判据的一部分：过期优先（读过也会过期）。
 */
export function inboxStateOf(notice, opts = {}) {
    const n = isPlainObject(notice) ? notice : {};
    const o = isPlainObject(opts) ? opts : {};
    const raw = Number(o.now);
    const now = Number.isFinite(raw) ? raw : Date.now();
    for (const mark of EXPIRE_MARKS) {
        if (n[mark] === true) return 'expired';
    }
    const expiresAt = Number(n.expiresAt);
    if (Number.isFinite(expiresAt) && expiresAt > 0 && now >= expiresAt) return 'expired';
    if (n.read === true) return 'read';
    return 'unread';
}

/**
 * 收件箱总判：三态分桶 + 跨 App 聚合 + 守恒自证。
 * @param {Array<Object>} notices 过滤**之前**的全部通知
 * @param {{now?:number}} [opts]
 */
export function noticeInboxFace(notices, opts = {}) {
    const o = isPlainObject(opts) ? opts : {};
    const rows = Array.isArray(notices) ? notices.filter(isPlainObject) : null;
    /* 三态表只有一处真源：分桶从 INBOX_STATES 长出来，不另手写一遍。 */
    const zeroCounts = {};
    for (const state of INBOX_STATES) zeroCounts[state] = 0;
    const out = {
        kind: 'notice-inbox-face', ok: false, state: 'absent', reason: '',
        total: 0, unique: 0, counts: zeroCounts,
        byApp: {}, apps: [], appCount: 0, duplicateIds: [], assumedUnread: 0,
        expiredSource: 'absent', note: '', writesNothing: true
    };
    if (rows === null) {
        out.reason = 'not-an-array';
        out.note = '拿到的不是数组（真源没接通或形态变了）：判不了，不当成「没有通知」';
        return out;
    }
    const seen = new Set();
    for (const n of rows) {
        const id = (n.id === undefined || n.id === null) ? '' : String(n.id);
        if (id !== '') {
            if (seen.has(id)) {
                out.duplicateIds.push(id);
                continue;
            }
            seen.add(id);
        }
        const state = inboxStateOf(n, { now: o.now });
        out.counts[state] += 1;
        if (state === 'unread' && n.read !== false) out.assumedUnread += 1;
        const app = (typeof n.appId === 'string' && n.appId.trim() !== '') ? n.appId.trim() : '__sys__';
        out.byApp[app] = (out.byApp[app] || 0) + 1;
    }
    out.total = rows.length;
    out.unique = out.total - out.duplicateIds.length;
    out.apps = Object.keys(out.byApp).sort();
    out.appCount = out.apps.length;
    const bucketed = out.counts.unread + out.counts.read + out.counts.expired;
    out.ok = (bucketed === out.unique);
    if (!out.ok) {
        out.reason = 'bucket-mismatch';
        out.note = '三态之和 ' + String(bucketed) + ' 与去重后的条数 ' + String(out.unique) + ' 对不上：判不了';
        return out;
    }
    if (out.unique === 0) {
        out.state = 'empty';
        out.reason = 'no-notices';
        out.note = '收件箱是空的（真源在场，确实没有通知）';
        return out;
    }
    out.state = 'ready';
    let note = '跨 ' + String(out.appCount) + ' 个 App 共 ' + String(out.unique) + ' 条：'
        + INBOX_LABELS.unread + ' ' + String(out.counts.unread)
        + ' / ' + INBOX_LABELS.read + ' ' + String(out.counts.read)
        + ' / ' + INBOX_LABELS.expired + ' ' + String(out.counts.expired);
    if (out.duplicateIds.length > 0) {
        note += '（同 id 重复 ' + String(out.duplicateIds.length) + ' 条只算一次）';
    }
    if (out.assumedUnread > 0) {
        note += '（其中 ' + String(out.assumedUnread) + ' 条没有明确的已读标记，按未读算）';
    }
    if (out.counts.expired === 0) {
        note += '（真源当前不标过期，这一档是读数不是缺陷）';
    }
    out.note = note;
    out.expiredSource = (out.counts.expired > 0) ? 'source' : 'absent';
    return out;
}
