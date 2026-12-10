/**
 * apps/notifications/center-ops-face.js — R28-EO5 通知中心的六个「操作口径」
 *
 * 【这一包要治的缺陷】
 *   通知中心（775 行面板 + 316 行 App）已经有分组、已读、静音、角标和跳转，
 *   但**每一件的口径都只活在那个面板的私有方法里**：清空到底清的是哪一批、
 *   点一条能落到哪、现在算不算免打扰、历史分几天、角标封不封顶、
 *   静音了的 App 还计不计角标 —— 这些全仓没有一处可核对的读数。
 *   更具体一处：`config/dnd-schedule.js` 写得很干净（跨零点、全天窗、坏窗），
 *   但它的唯一消费者是 `notify-tiers.js`，**通知中心里没有一处免打扰出口**。
 *
 * 【本面真做的六件事（全部复用既有真源，不写第二套）】
 *   ① 分组：直接叫 `notice-digest.js@digestOf`，本面只补「每组能不能点」（groupRefsOf）。
 *   ② 清空：先要 scope（group / app / all），没 scope 不许清；给出清了 N 条、剩几条、未读剩几条。
 *   ③ 直达：直接叫 `lock-screen.js@notificationTarget` —— 只有 App 没有锚的算 unresolved。
 *   ④ 免打扰：直接叫 `dnd-schedule.js@dndFace`（跨零点、全天窗、坏窗各有各的形）。
 *   ⑤ 历史：按「距今天数」分段（今天 / 昨天 / 更早），空历史与读不到不同形。
 *   ⑥ 角标：按 App 计未读；静音的 App 只计「被静音的未读」不计入角标；上限 99 封顶并说明。
 *
 * 【六条纪律】
 *   D1 分组不自己分（口径在 notice-digest）／D2 清空必须有 scope（不许「清一下」）／
 *   D3 直达必须有锚（复制一份「找 App」不算直达）／D4 免打扰不自己判窗（口径在 dnd-schedule）／
 *   D5 空与读不到不同形／D6 本面只算不写（不读 storage、不取墙钟、不碰 DOM、不联网）。
 *
 * 【诚实边界】
 *   · 本面不拉数据：rows / rules / nowMs / dnd 全由调用方注入；读不到就报「读不到」。
 *   · 本面不改任何一条通知的状态：它只给「该清哪一批、点了去哪、要不要响」的判定。
 */
import { digestOf, groupRefsOf } from '../../config/notice-digest.js';
import { dndFace } from '../../config/dnd-schedule.js';
import { notificationTarget } from '../../config/lock-screen.js';
import { numOrNull } from '../../config/num-gate.js';
/** 清空作用域闭集（只有这三种，没有「默认全清」）。 */
export const CLEAR_SCOPES = Object.freeze(['group', 'app', 'all']);
/** 角标上限：超过就写 99+，不把 137 直接印在角上。 */
export const BADGE_CAP = 99;
/** 历史分段闭集（距今天数）。 */
export const HISTORY_BUCKETS = Object.freeze([
    Object.freeze({ id: 'today', label: '今天', maxAgeDays: 0 }),
    Object.freeze({ id: 'yesterday', label: '昨天', maxAgeDays: 1 }),
    Object.freeze({ id: 'earlier', label: '更早', maxAgeDays: null })
]);
export const OPS_TEXT = Object.freeze({
    noScope: '没说清要清哪一批（group / app / all）',
    badScope: '不认这个清空范围',
    unreadable: '通知历史读不到（不是「没有通知」）',
    emptyHistory: '通知历史是空的',
    noAnchor: '这一条只指向 App，没有落到那一句上',
    capped: '角标超过 99，按 99+ 显示',
    quiet: '正在免打扰时段：通知先进通知中心，不打断',
    loud: '不在免打扰时段'
});
const DAY_MS = 86400000;
function textOf(v) { return typeof v === 'string' ? v.trim() : ''; }
function isPlainObject(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
function rowOf(r) { return isPlainObject(r) ? r : {}; }
/**
 * ① 分组：`input` = `{rows}`。分组口径全交给 digestOf；本面只补「这组能不能点」。
 */
export function groupsOf(input) {
    const src = isPlainObject(input) ? input : {};
    const d = digestOf(src.rows);
    if (!d.ok) {
        return { ok: false, state: 'unreadable', total: 0, groups: [], unread: 0, line: OPS_TEXT.unreadable };
    }
    const groups = d.groups.map(function (g) {
        const refs = groupRefsOf(g);
        return {
            key: g.key,
            state: g.state,
            count: g.count,
            unread: g.unread,
            leadId: refs.leadId,
            jumpable: refs.ok,
            refReason: refs.reason || ''
        };
    });
    const state = d.total === 0 ? 'empty' : 'ok';
    return {
        ok: true,
        state,
        total: d.total,
        groups,
        unread: d.unread,
        line: state === 'empty' ? OPS_TEXT.emptyHistory : (d.total + ' 条收成 ' + groups.length + ' 组，未读 ' + d.unread + (groups.some(function (g) { return !g.jumpable; }) ? '（有组点不开：代表条没有 id）' : ''))
    };
}
/**
 * ② 清空：`input` = `{rows, scope}`，`scope` = `{kind:'group'|'app'|'all', key?}`。
 * 没 scope 不许清；清完要给出「清了 N 条 / 剩几条 / 未读剩几条」。
 */
export function clearOf(input) {
    const src = isPlainObject(input) ? input : {};
    const scope = isPlainObject(src.scope) ? src.scope : null;
    if (!scope) return { ok: false, state: 'no-scope', scope: null, removed: 0, remain: 0, unreadAfter: 0, line: OPS_TEXT.noScope };
    const kind = textOf(scope.kind);
    if (CLEAR_SCOPES.indexOf(kind) < 0) {
        return { ok: false, state: 'bad-scope', scope: kind, removed: 0, remain: 0, unreadAfter: 0, line: OPS_TEXT.badScope + '：' + (kind || '空') };
    }
    if (!Array.isArray(src.rows)) {
        return { ok: false, state: 'unreadable', scope: kind, removed: 0, remain: 0, unreadAfter: 0, line: OPS_TEXT.unreadable };
    }
    const key = textOf(scope.key);
    const ids = Array.isArray(src.groupIds) ? src.groupIds.map(String) : [];
    /* 非 all 的两种范围都必须说清清哪一批（app 靠 key，group 靠 ids）；一个都没给就不许清。 */
    if (kind === 'app' && key === '') {
        return { ok: false, state: 'no-scope', scope: kind, removed: 0, remain: src.rows.length, unreadAfter: countUnread(src.rows), line: OPS_TEXT.noScope };
    }
    if (kind === 'group' && ids.length === 0) {
        return { ok: false, state: 'no-scope', scope: kind, removed: 0, remain: src.rows.length, unreadAfter: countUnread(src.rows), line: OPS_TEXT.noScope };
    }
    const keep = [];
    let removed = 0;
    for (const raw of src.rows) {
        const r = rowOf(raw);
        let hit = false;
        if (kind === 'all') hit = true;
        else if (kind === 'app') hit = textOf(r.appId) === key;
        else hit = ids.indexOf(String(r.id || '')) >= 0;
        if (hit) removed += 1;
        else keep.push(raw);
    }
    const unreadAfter = countUnread(keep);
    const state = removed === 0 ? 'nothing-matched' : 'cleared';
    return {
        ok: true,
        state,
        scope: kind,
        key: key,
        removed: removed,
        remain: keep.length,
        unreadAfter: unreadAfter,
        line: state === 'cleared'
            ? ('已清 ' + removed + ' 条（' + kind + (key ? ':' + key : '') + '），剩 ' + keep.length + ' 条、未读 ' + unreadAfter)
            : ('这个范围里没有可清的通知（剩余仍是 ' + keep.length + ' 条）')
    };
}
function countUnread(rows) {
    let n = 0;
    for (const raw of rows) { const r = rowOf(raw); if (!r.read) n += 1; }
    return n;
}
/**
 * ③ 直达：一条通知能不能落到「那一句」（口径在 lock-screen 的 notificationTarget）。
 */
export function jumpOf(row) {
    const r = rowOf(row);
    const t = notificationTarget(r);
    if (t.face !== 'resolved') {
        return {
            ok: false, state: 'unresolved', appId: t.appId || '', conversationId: null, entryId: null,
            line: (t.reason === 'no-app' ? '这条通知没说来自哪个 App' : OPS_TEXT.noAnchor) + '（' + (t.reason || 'unresolved') + '）'
        };
    }
    return {
        ok: true, state: 'resolved', appId: t.appId, conversationId: t.conversationId, entryId: t.entryId,
        line: '点了去 ' + t.appId + (t.conversationId ? ' / 会话 ' + t.conversationId : '') + (t.entryId ? ' / 条目 ' + t.entryId : '')
    };
}
/**
 * ④ 免打扰：`input` = `{enabled, hour, window}`；判定全交给 dndFace（跨零点 / 全天窗 / 坏窗）。
 */
export function quietOf(input) {
    const src = isPlainObject(input) ? input : {};
    const f = dndFace({ enabled: src.enabled === true, hour: src.hour, window: src.window });
    const state = f.face;
    const line = state === 'inside' ? OPS_TEXT.quiet
        : state === 'outside' ? OPS_TEXT.loud
        : state === 'disabled' ? '免打扰没开：按你设的档位提醒'
        : '免打扰时段读不出来（时窗不合法），本刻不静音';
    return { ok: state !== 'invalid', state, quiet: f.quiet === true, hour: f.hour, line };
}
/**
 * ⑤ 历史：按「距今天数」分段。`input` = `{rows, nowMs}`；时间一律由调用方给（本面不取钟）。
 */
export function historyOf(input) {
    const src = isPlainObject(input) ? input : {};
    const rows = src.rows;
    if (!Array.isArray(rows)) {
        return { ok: false, state: 'unreadable', days: [], total: 0, line: OPS_TEXT.unreadable };
    }
    const now = numOrNull(src.nowMs);
    if (now === null) {
        return { ok: false, state: 'bad-clock', days: [], total: rows.length, line: '没有当前时间：分段不了（不拿别的时点顶）' };
    }
    const buckets = HISTORY_BUCKETS.map(function (b) { return { id: b.id, label: b.label, count: 0, unread: 0 }; });
    const byId = {};
    for (const b of buckets) byId[b.id] = b;
    let noTs = 0;
    for (const raw of rows) {
        const r = rowOf(raw);
        const ts = numOrNull(r.ts);
        let id = 'earlier';
        if (ts !== null) {
            const age = Math.floor((now - ts) / DAY_MS);
            if (age <= 0) id = 'today';
            else if (age === 1) id = 'yesterday';
        } else {
            noTs += 1;
        }
        byId[id].count += 1;
        if (!r.read) byId[id].unread += 1;
    }
    const total = rows.length;
    const state = total === 0 ? 'empty' : 'ok';
    const parts = buckets.filter(function (b) { return b.count > 0; }).map(function (b) { return b.label + ' ' + b.count; });
    return {
        ok: true, state, days: buckets, total, noTs,
        line: state === 'empty' ? OPS_TEXT.emptyHistory : (parts.join(' / ') + (noTs ? '（其中 ' + noTs + ' 条没有时间戳，归入更早）' : ''))
    };
}
/**
 * ⑥ 角标：按 App 计未读；静音 App 的未读单独计数、不进角标；上限 99 封顶并说明。
 * `input` = `{rows, mutedApps}`。
 */
export function badgesOf(input) {
    const src = isPlainObject(input) ? input : {};
    const rows = src.rows;
    if (!Array.isArray(rows)) {
        return { ok: false, state: 'unreadable', byApp: {}, total: 0, muted: 0, capped: false, line: OPS_TEXT.unreadable };
    }
    const mutedApps = Array.isArray(src.mutedApps) ? src.mutedApps.map(String) : [];
    const byApp = {};
    let total = 0;
    let muted = 0;
    for (const raw of rows) {
        const r = rowOf(raw);
        if (r.read) continue;
        const appId = textOf(r.appId);
        if (appId === '') continue;
        if (mutedApps.indexOf(appId) >= 0) { muted += 1; continue; }
        byApp[appId] = (byApp[appId] || 0) + 1;
        total += 1;
    }
    const capped = total > BADGE_CAP;
    const parts = Object.keys(byApp).map(function (k) { return k + ' ' + byApp[k]; });
    return {
        ok: true, state: total === 0 ? 'none' : 'ok', byApp, total, muted, capped,
        label: capped ? '99+' : String(total),
        line: (total === 0 ? '没有需要亮角标的未读' : ('角标 ' + (capped ? '99+' : total) + '（' + parts.join(' / ') + '）'))
            + (muted ? '；另有 ' + muted + ' 条来自静音 App，不计角标' : '')
            + (capped ? '；' + OPS_TEXT.capped : '')
    };
}
/**
 * 本面自检：六件事各走正负两向；读不到 / 空 / 不合法三种「不是成功」必须各有各的形。
 */
export function centerOpsSelfCheck() {
    const bad = [];
    const want = function (name, cond) { if (!cond) bad.push(name); };
    const rows = [
        { id: 'a1', appId: 'wechat', senderKey: 'u1', ts: 1000, read: false },
        { id: 'a2', appId: 'wechat', senderKey: 'u1', ts: 2000, read: true },
        { id: 'b1', appId: 'calendar', ts: 3000, read: false }
    ];
    /* 1 分组：同发送者收成一组；同事件可跨 App 收；读不到与空不同形。 */
    const gs = groupsOf({ rows });
    want('g-sender-merged', gs.groups.length === 2 && gs.groups[0].key === 'sender:u1' && gs.groups[0].count === 2);
    want('g-unread-total', gs.unread === 2);
    want('g-unreadable-not-empty', groupsOf({ rows: null }).state === 'unreadable');
    want('g-empty', groupsOf({ rows: [] }).state === 'empty');
    want('g-lead-jumpable', gs.groups[0].leadId === 'a1' && gs.groups[0].jumpable === true);
    const ge = groupsOf({ rows: [
        { id: 'e1', appId: 'wechat', meta: { eventKey: 'k1' }, read: false },
        { id: 'e2', appId: 'sms', meta: { eventKey: 'k1' }, read: true }
    ] });
    want('g-event-cross-app', ge.groups.length === 1 && ge.groups[0].key === 'event:k1');
    /* 2 清空：没 scope 不许清；清完给三个读数。 */
    want('c-no-scope', clearOf({ rows }).state === 'no-scope');
    want('c-bad-scope', clearOf({ rows, scope: { kind: 'nope' } }).state === 'bad-scope');
    const ca = clearOf({ rows, scope: { kind: 'app', key: 'wechat' } });
    want('c-app-removed', ca.removed === 2 && ca.remain === 1 && ca.unreadAfter === 1);
    want('c-group-needs-ids', clearOf({ rows, scope: { kind: 'group' } }).state === 'no-scope');
    want('c-nothing-matched', clearOf({ rows, scope: { kind: 'app', key: 'zzz' } }).state === 'nothing-matched');
    want('c-all', clearOf({ rows, scope: { kind: 'all' } }).remain === 0);
    /* 3 直达：有锚才算落到那一句。 */
    want('j-resolved', jumpOf({ id: 'a1', appId: 'wechat', conversationId: 'c1' }).state === 'resolved');
    want('j-no-app', jumpOf({ id: 'x' }).state === 'unresolved');
    want('j-no-anchor', jumpOf({ id: 'b1', appId: 'calendar' }).state === 'unresolved');
    /* 4 免打扰：跨零点 / 全天窗 / 坏窗 / 没开。 */
    want('q-inside', quietOf({ enabled: true, hour: 23, window: { start: 22, end: 7 } }).quiet === true);
    want('q-outside', quietOf({ enabled: true, hour: 12, window: { start: 22, end: 7 } }).state === 'outside');
    want('q-allday', quietOf({ enabled: true, hour: 5, window: { start: 0, end: 0 } }).quiet === true);
    want('q-disabled', quietOf({}).state === 'disabled');
    const qb = quietOf({ enabled: true, hour: 5, window: { start: 'x', end: 7 } });
    want('q-badwin', qb.state === 'invalid' && qb.quiet === false);
    /* 5 历史：分段；没有当前时间不拿别的时点顶；没时间戳的条要点名。 */
    const hy = historyOf({ rows: [
        { id: 'y', ts: 3000 - DAY_MS, read: false },
        { id: 'o', ts: 3000 - 5 * DAY_MS, read: true }
    ], nowMs: 3000 });
    want('h-buckets', hy.days[1].count === 1 && hy.days[2].count === 1);
    want('h-bad-clock', historyOf({ rows }).state === 'bad-clock');
    want('h-empty', historyOf({ rows: [], nowMs: 1 }).state === 'empty');
    const hn = historyOf({ rows: [{ id: 'z' }], nowMs: 3000 });
    want('h-no-ts-named', hn.noTs === 1 && hn.line.indexOf('没有时间戳') >= 0);
    /* 6 角标：按 App 计；静音不进角标但要报；超 99 封顶。 */
    const b = badgesOf({ rows });
    want('b-total', b.total === 2 && b.label === '2');
    const bm = badgesOf({ rows, mutedApps: ['wechat'] });
    want('b-muted-out', bm.total === 1 && bm.muted === 1);
    const big = badgesOf({ rows: Array.from({ length: 120 }, function (_, i) { return { id: 'x' + i, appId: 'wechat' }; }) });
    want('b-cap', big.capped === true && big.label === '99+');
    want('b-unreadable', badgesOf({ rows: 7 }).state === 'unreadable');
    /* 纪律：闭集就是闭集，别的地方不许自己再写一份。 */
    want('d-cap', BADGE_CAP === 99);
    want('d-scopes', CLEAR_SCOPES.length === 3);
    want('d-buckets', HISTORY_BUCKETS.length === 3);
    return {
        ok: bad.length === 0, bad,
        sample: 'groups=' + gs.groups.length + ' clear=' + ca.state + ' quiet=' + qb.state + ' badge=' + big.label
    };
}
export default { groupsOf, clearOf, jumpOf, quietOf, historyOf, badgesOf, centerOpsSelfCheck };
