/* ============================================================
 * config/undo-ledger.js — R28-EO7「跨 App 撤销」的**唯一判定面**（纯函数）
 * ------------------------------------------------------------
 * 【修前实测处境（每条都能 grep 复算）】
 *   ① 栈只有内核没有写者：`config/action-stack.js` 里 `const AS_STORAGE_KEY = ...`（as_ 前缀那把会话键）
 *      **从未被导出、也从未被任何一处使用**；`config/storage.js` 却已按 /^as_/ 登记了会话隔离 ——
 *      于是「可逆行动栈」在账上是存在的，在磁盘上一个字节都没有。
 *   ② 唯一的调用方把元数用错了：`config/subsystem-orchestrator.js`
 *      `pushAction({ id, undo })`（应为 pushAction(state, spec)）与 `undoAction(action.id)`
 *      （应为 undoAction(state, actionId)）—— 两次都会拿到 success:false，而它无条件 `return { ok: true }`。
 *   ③ 真删除路径的回滚**只有一半**：`config/data-backup.js#undoBackupPlan` 给出的
 *      `{ action: 'restore-previous' }` **不携带任何旧值**；`index.js#applyBackupAction` 的 undo 分支
 *      对 `restore-previous` 一个字都不写，却照样 `done += 1`，于是报「已撤销 N / N 键」。
 *      —— 用户以为撤了，实际上被覆盖的那个键还是导入值。这是本仓最贵的一种假话：
 *      **报数越过了实做**。
 *   ④ 没有 redo、没有过期、没有冲突判定、没有作用域：一次只能撤最后一笔，撤完槽位就置 null。
 *
 * 【本件治什么（六件，对应计划书 EO7 的 stack / scope / receipt / redo / expiry / conflict）】
 *   stack    `normalizeUndoStore` / `entryRows` —— 把栈读成逐笔可判的形态；
 *            **「键不存在」与「键里不是栈」不同形**（前者是没撤过，后者是坏了）。
 *   scope    `scopeOf` —— 三档作用域（单键 / 单面 / 整笔），每档都点数会动几个键。
 *   expiry   `expiryOf` —— 半小时窗口（`UN_TTL_MS`）；没有写入时刻的旧笔**不猜**，如实说「时间未知」
 *            并仍给撤（`known:false`），因为「拿不到时钟」不是用户的错。
 *   conflict `conflictOf` —— 本笔写入之后这个键被改过（当前值 ≠ 本笔写进去的值）就不许静默撤：
 *            撤一个 `remove` 会删掉别人后来写的东西，撤一个 `restore` 会盖掉它。两种都是吃掉别人的修改。
 *   receipt  `receiptOf` —— 回执只承认**真做成的**：`applied` 与 `planned` 分开，
 *            「做了 2 / 说 3」这种形态在本件里不可能出现（line 由 applied 生成）。
 *   redo     `redoPlanOf` —— 撤错了能再放回去；重做同样要过冲突与过期（从 undoneAt 起算）。
 *
 * 【为什么并入 data-backup 的旧撤销路，而不是另起一条】
 *   旧路 `undoBackupPlan` 的 `restore-previous` 无值可还原，那是**数据形态缺陷**，不是文案问题；
 *   本件的每一条 write 都带 `had` / `previous`，于是「撤回去」第一次有了可执行的内容。
 *   旧路仍在（本件不改它，避免动到 backupdesk 的既有判据），但**新栈不再依赖它**。
 *
 * 【诚实边界】
 *   · 本件不读写存储、不读时钟：`now` 与 `localRows` 由调用方给（咽喉取数、判据塞夹具）。
 *   · 冲突判定只能回答「当前值是不是本笔写的那份」；它**不能**回答「谁改的」——
 *     本仓没有逐键写入者台账，这里不假装有。
 *   · 过期只按时间窗与栈容量判；它不保证「这笔写入对别的 App 的派生状态无影响」
 *     （比如某 App 把值缓存进了自己的索引）—— 那条线在各自 App 的恢复器里。
 * ============================================================ */
'use strict';
import { numOrNull } from './num-gate.js';
import { backupValueKey } from './data-backup.js';
import { AS_MAX_STACK, ACTION_STATUS, normalizeActionStack } from './action-stack.js';
/** 可撤时间窗：半小时。再久的写入早已被后续操作叠上，撤它比不撤更危险。 */
export const UN_TTL_MS = 30 * 60 * 1000;
/** 栈的三态（空 / 有 / 读不出）。空与读不出**不许同形**。 */
export const UN_STORE_STATES = Object.freeze({
    OK: 'ok',
    EMPTY: 'empty',
    UNREADABLE: 'unreadable',
});
/** 单笔的六态。 */
export const UN_ENTRY_STATES = Object.freeze({
    UNDOABLE: 'undoable',
    UNDONE: 'undone',
    EXPIRED: 'expired',
    BLOCKED: 'blocked',
    NO_PREVIOUS: 'no-previous',
    EMPTY: 'empty',
});
/** 三档作用域（与判据的顺序一致：由小到大）。 */
export const UN_LEVELS = Object.freeze(['one', 'scope', 'all']);
const PIPE = String.fromCharCode(124);
function sigOf(scope, key) {
    return String(scope || 'chat') + PIPE + String(key || '');
}
/** 年龄的人话。`null` / 负数一律「时间未知」—— 不拿 1970 顶。 */
export function undoAgeText(ageMs) {
    const ms = numOrNull(ageMs);
    if (ms === null || ms < 0) return '时间未知';
    if (ms < 60000) return '刚刚';
    const min = Math.floor(ms / 60000);
    if (min < 60) return String(min) + ' 分钟前';
    const hr = Math.floor(min / 60);
    if (hr < 24) return String(hr) + ' 小时前';
    return String(Math.floor(hr / 24)) + ' 天前';
}
/**
 * 归一存储里的栈。
 *   · 键不存在 则EMPTY（「还没撤过」）；
 *   · 键里不是对象 / 没有 stack 数组 则UNREADABLE（「坏了」）；
 *   · stack 空 则EMPTY。
 * @returns {{state:string, stack:object, why:string}}
 */
export function normalizeUndoStore(raw) {
    if (raw === null || raw === undefined) {
        return { state: UN_STORE_STATES.EMPTY, stack: normalizeActionStack(null), why: '这个键还没有值（一笔都没记过）' };
    }
    if (typeof raw !== 'object' || Array.isArray(raw)) {
        return { state: UN_STORE_STATES.UNREADABLE, stack: normalizeActionStack(null), why: '这个键里不是一个对象（不是「没记过」，是坏了）' };
    }
    if (!Array.isArray(raw.stack)) {
        return { state: UN_STORE_STATES.UNREADABLE, stack: normalizeActionStack(null), why: '对象里没有 stack 数组（不是「没记过」，是坏了）' };
    }
    const stack = normalizeActionStack(raw);
    if (!stack.stack.length) {
        return { state: UN_STORE_STATES.EMPTY, stack: stack, why: '栈是空的（都撤完或者都过期清出了）' };
    }
    return { state: UN_STORE_STATES.OK, stack: stack, why: '' };
}
/** 拉平一笔里记下的写入（坏条目当场丢掉，不让它变成「0 个键的可撤笔」）。 */
function writesOf(entry) {
    const rb = (entry && typeof entry === 'object' && entry.rollbackData && typeof entry.rollbackData === 'object') ? entry.rollbackData : null;
    const list = (rb && Array.isArray(rb.writes)) ? rb.writes : [];
    const out = [];
    for (const w of list) {
        if (!w || typeof w !== 'object') continue;
        const key = String(w.key || '');
        if (!key) continue;
        out.push({
            key: key,
            scope: String(w.scope || 'chat'),
            kind: String(w.kind || ''),
            value: w.value,
            had: w.had === true,
            previous: w.previous,
        });
    }
    return out;
}
/** 本地存量摊成一张表（冲突判定用）。读不到的键不进表：不进表就不冒充冲突。 */
function localMapOf(localRows) {
    const rows = Array.isArray(localRows) ? localRows : [];
    const map = new Map();
    for (const r of rows) {
        if (!r || typeof r !== 'object') continue;
        if (r.key === undefined || r.key === null) continue;
        map.set(sigOf(r.scope, r.key), r.value);
    }
    return map;
}
/** 过期：半小时窗。没有写入时刻的笔**不猜**（known:false，仍按可撤处理）。 */
export function expiryOf(entry, now) {
    const e = (entry && typeof entry === 'object') ? entry : null;
    const at = e ? numOrNull(e.createdAt) : null;
    if (at === null || at <= 0) {
        return { expired: false, known: false, ageMs: null, ttlMs: UN_TTL_MS, text: '这一笔没有写入时刻 —— 过期判定不猜，仍按可撤处理' };
    }
    const t = numOrNull(now);
    const nowMs = (t === null || t < at) ? at : t;
    const age = nowMs - at;
    const expired = age > UN_TTL_MS;
    const ttlMin = String(Math.round(UN_TTL_MS / 60000));
    return {
        expired: expired,
        known: true,
        ageMs: age,
        ttlMs: UN_TTL_MS,
        text: expired
            ? ('这一笔是 ' + undoAgeText(age) + '的，超过 ' + ttlMin + ' 分钟的可撤窗口，已不给撤')
            : ('这一笔 ' + undoAgeText(age) + '，还能撤（窗口 ' + ttlMin + ' 分钟）'),
    };
}
/**
 * 冲突：本笔写入之后这个键被改过（当前值 ≠ 本笔写进去的值）。
 *   为什么两种撤销动作都要判：撤 `remove` 会删掉别人后来写的，撤 `restore` 会盖掉它 —— 都是吃掉别人的修改。
 *   键现在**不存在** 则不算冲突（可以在上面重建）；那一点由 plan 的 op 自己表达。
 */
export function conflictOf(entry, localRows) {
    const writes = writesOf(entry);
    const map = localMapOf(localRows);
    const rivals = [];
    for (const w of writes) {
        const sig = sigOf(w.scope, w.key);
        if (!map.has(sig)) continue;
        const cur = map.get(sig);
        if (backupValueKey(cur) === backupValueKey(w.value)) continue;
        rivals.push({ key: w.key, scope: w.scope, why: '本笔之后被改过（现在存着的那份不是当时写进去的那份）' });
    }
    return {
        blocked: rivals.length > 0,
        rivals: rivals,
        checked: writes.length,
        line: rivals.length
            ? ('有 ' + String(rivals.length) + ' 个键在本笔之后被改过，撤销会覆盖别人的修改 —— 拒绝静默撤')
            : ('这一笔涉及的 ' + String(writes.length) + ' 个键都没在本笔之后被改过'),
    };
}
/**
 * 逐笔读数（stack 那一档）。
 * @returns {{ok:boolean, state:string, total:number, rows:Array, undoable:number, line:string}}
 */
export function entryRows(raw, now, localRows) {
    const norm = normalizeUndoStore(raw);
    const rows = [];
    let undoable = 0;
    for (const entry of norm.stack.stack.slice().reverse()) {
        const writes = writesOf(entry);
        const exp = expiryOf(entry, now);
        const con = conflictOf(entry, localRows);
        const undone = String(entry.status || '') === ACTION_STATUS.UNDONE;
        const noPrev = writes.some(function (w) { return w.kind === 'conflict-overwrite' && w.had !== true; });
        let state = UN_ENTRY_STATES.UNDOABLE;
        if (undone) state = UN_ENTRY_STATES.UNDONE;
        else if (!writes.length) state = UN_ENTRY_STATES.EMPTY;
        else if (exp.expired) state = UN_ENTRY_STATES.EXPIRED;
        else if (con.blocked) state = UN_ENTRY_STATES.BLOCKED;
        else if (noPrev) state = UN_ENTRY_STATES.NO_PREVIOUS;
        if (state === UN_ENTRY_STATES.UNDOABLE) undoable += 1;
        const chatN = writes.filter(function (w) { return w.scope !== 'global'; }).length;
        const globalN = writes.length - chatN;
        rows.push({
            id: String(entry.id || ''),
            label: String(entry.description || entry.actionType || '（无说明的一笔）'),
            appId: String(entry.appId || ''),
            at: numOrNull(entry.createdAt),
            ageText: undoAgeText(numOrNull(entry.createdAt) === null ? null : (numOrNull(now) === null ? null : Math.max(0, numOrNull(now) - numOrNull(entry.createdAt)))),
            status: String(entry.status || ''),
            state: state,
            canonical: String(entry.appId || '') + ' · ' + String(entry.actionType || ''),
            keys: writes.length,
            chat: chatN,
            global: globalN,
            expiryText: exp.text,
            conflictText: con.line,
            canUndo: state === UN_ENTRY_STATES.UNDOABLE,
            canRedo: state === UN_ENTRY_STATES.UNDONE && !exp.expired && !con.blocked,
            writes: writes,
        });
    }
    const state = norm.state;
    return {
        ok: state !== UN_STORE_STATES.UNREADABLE,
        state: state,
        total: rows.length,
        undoable: undoable,
        rows: rows,
        cap: AS_MAX_STACK,
        line: state === UN_STORE_STATES.UNREADABLE
            ? ('撤销栈**读不到**：' + norm.why + ' —— 这是「读不出」，不是「没撤过」')
            : (state === UN_STORE_STATES.EMPTY
                ? ('还没有可撤的写入（' + norm.why + '）')
                : ('撤销栈 ' + String(rows.length) + ' 笔 · 现在能撤 ' + String(undoable) + ' 笔 · 上限 ' + String(AS_MAX_STACK) + ' 笔（更早的挤掉）')),
    };
}
/**
 * 作用域：三档。**每一档都点数**，因为「整笔撤」与「只撤全局面」的代价差着数量级。
 * @param {object} entry 一笔
 * @param {string} level 'one' | 'scope' | 'all'
 * @param {object} pick   one 需 { key, scope }；scope 档需 { scope }
 */
export function scopeOf(entry, level, pick) {
    const writes = writesOf(entry);
    const lv = UN_LEVELS.indexOf(String(level || '')) >= 0 ? String(level) : '';
    if (!lv) return { ok: false, state: 'invalid', level: '', picked: [], total: 0, chat: 0, global: 0, line: '作用域只有三档：单键 / 单面 / 整笔' };
    if (!writes.length) return { ok: false, state: 'empty', level: lv, picked: [], total: 0, chat: 0, global: 0, line: '这一笔没记下任何写入，撤无可撤' };
    const p = (pick && typeof pick === 'object') ? pick : {};
    let picked = writes;
    if (lv === 'one') {
        const key = String(p.key || '');
        const scope = String(p.scope || 'chat');
        picked = writes.filter(function (w) { return w.key === key && w.scope === scope; });
        if (!picked.length) return { ok: false, state: 'empty', level: lv, picked: [], total: writes.length, chat: 0, global: 0, line: '这一笔里没有这个键（' + scope + ' 面 · ' + key + '）' };
    } else if (lv === 'scope') {
        const scope = String(p.scope || 'chat');
        picked = writes.filter(function (w) { return w.scope === scope; });
        if (!picked.length) return { ok: false, state: 'empty', level: lv, picked: [], total: writes.length, chat: 0, global: 0, line: '这一笔在 ' + scope + ' 面没有写入' };
    }
    const chatN = picked.filter(function (w) { return w.scope !== 'global'; }).length;
    const globalN = picked.length - chatN;
    const left = writes.length - picked.length;
    return {
        ok: true,
        state: 'ok',
        level: lv,
        picked: picked,
        total: writes.length,
        chat: chatN,
        global: globalN,
        left: left,
        line: '按「' + (lv === 'one' ? '只撤这一个键' : (lv === 'scope' ? '只撤 ' + String(p.scope || 'chat') + ' 面' : '整笔全撤'))
            + '」会动 ' + String(picked.length) + ' / ' + String(writes.length) + ' 个键'
            + (left ? ('，另有 ' + String(left) + ' 个键留着（这一笔会被记成「部分撤销」，不再算一整笔）') : '（整笔）'),
    };
}
/**
 * 撤销计划：**只算不写**。op 只有两种 —— `remove`（本笔之前这个键不存在）/ `restore`（写回旧值）。
 *   · 过期 / 冲突 / 没旧值 / 空的四类在这里就挡住，不交给执行层「试一下」。
 * @returns {{ok:boolean, state:string, actions:Array, unrestorable:Array, line:string}}
 */
export function undoPlanOf(entry, localRows, now, level, pick) {
    const exp = expiryOf(entry, now);
    if (exp.expired) return { ok: false, state: 'expired', actions: [], unrestorable: [], line: exp.text };
    /* 没给档位就是「整笔」（调用方最常要的那一档）—— 但空串/拼错**不兜底**，那是调用方的错。 */
    const lv = (level === undefined || level === null) ? 'all' : level;
    const sc = scopeOf(entry, lv, pick);
    if (!sc.ok) return { ok: false, state: sc.state, actions: [], unrestorable: [], line: sc.line };
    const con = conflictOf({ rollbackData: { writes: sc.picked } }, localRows);
    if (con.blocked) {
        const names = con.rivals.slice(0, 3).map(function (r) { return r.key; }).join(' / ');
        return { ok: false, state: 'conflict', actions: [], unrestorable: [], rivals: con.rivals, line: con.line + '（' + names + (con.rivals.length > 3 ? ' …' : '') + '）' };
    }
    const actions = [];
    const unrestorable = [];
    for (const w of sc.picked) {
        if (w.had === true) {
            actions.push({ key: w.key, scope: w.scope, op: 'restore', value: w.previous });
        } else if (w.kind === 'conflict-overwrite') {
            /* 覆盖写入却**没记旧值**：这是旧撤销路留下的形态。不许假装能还原 —— 如实列出来。 */
            unrestorable.push({ key: w.key, scope: w.scope, why: '这一笔是覆盖写入，但当时没记下旧值 —— 还原不了原样' });
        } else {
            actions.push({ key: w.key, scope: w.scope, op: 'remove' });
        }
    }
    return {
        ok: actions.length > 0 && unrestorable.length === 0,
        state: unrestorable.length ? 'no-previous' : (actions.length ? 'planned' : 'nothing'),
        actions: actions,
        unrestorable: unrestorable,
        level: sc.level,
        line: unrestorable.length
            ? ('这一笔有 ' + String(unrestorable.length) + ' 个键是覆盖写入且没记旧值，撤不回原样 —— 不冒充能撤')
            : (actions.length ? ('计划撤 ' + String(actions.length) + ' 个键（' + String(actions.filter(function (a) { return a.op === 'remove'; }).length) + ' 个删掉、'
                + String(actions.filter(function (a) { return a.op === 'restore'; }).length) + ' 个写回旧值）') : '没有可撤的键'),
    };
}
/**
 * 回执：**只承认真做成的**。`applied` 由执行层逐键回报，本函数不会替它抬高。
 * @param {object} plan undoPlanOf 的结果
 * @param {Array} applied [{ key, scope, ok, why }]
 */
export function receiptOf(plan, applied) {
    const p = (plan && typeof plan === 'object') ? plan : {};
    const acts = Array.isArray(p.actions) ? p.actions : [];
    const rows = Array.isArray(applied) ? applied : [];
    const doneKeys = new Map();
    for (const r of rows) {
        if (!r || typeof r !== 'object') continue;
        if (r.ok !== true) continue;
        doneKeys.set(sigOf(r.scope, r.key), true);
    }
    const skipped = [];
    let applied_n = 0;
    for (const a of acts) {
        if (doneKeys.has(sigOf(a.scope, a.key))) applied_n += 1;
        else {
            const hit = rows.filter(function (r) { return r && sigOf(r.scope, r.key) === sigOf(a.scope, a.key); })[0];
            skipped.push({ key: a.key, scope: a.scope, why: (hit && hit.why) ? String(hit.why) : '执行层没有回报这一键' });
        }
    }
    const unrestorable = Array.isArray(p.unrestorable) ? p.unrestorable : [];
    const planned = acts.length;
    const state = planned === 0 ? 'nothing' : (applied_n === planned ? 'done' : (applied_n === 0 ? 'none' : 'partial'));
    return {
        ok: state === 'done',
        state: state,
        planned: planned,
        applied: applied_n,
        skipped: skipped,
        unrestorable: unrestorable,
        line: planned === 0
            ? '没有可撤的键（这一笔没记下写入）'
            : ('真撤成 ' + String(applied_n) + ' / ' + String(planned) + ' 个键'
                + (skipped.length ? ('；' + String(skipped.length) + ' 个没撤（' + skipped[0].why + (skipped.length > 1 ? ' …' : '') + '）') : '')
                + (unrestorable.length ? ('；另有 ' + String(unrestorable.length) + ' 个覆盖写入没旧值、本来就不在计划里') : '')),
    };
}
/**
 * 重做计划：只对「已撤」的笔有效，且**同样**要过冲突与过期（从 undoneAt 起算）。
 */
export function redoPlanOf(entry, localRows, now) {
    const e = (entry && typeof entry === 'object') ? entry : null;
    if (!e) return { ok: false, state: 'absent', actions: [], line: '没有这一笔' };
    if (String(e.status || '') !== ACTION_STATUS.UNDONE) return { ok: false, state: 'not-undone', actions: [], line: '这一笔还没撤过，撤之前谈不上重做' };
    const undoneAt = numOrNull(e.undoneAt);
    const probe = { createdAt: undoneAt === null ? e.createdAt : undoneAt };
    const exp = expiryOf(probe, now);
    if (exp.expired) return { ok: false, state: 'expired', actions: [], line: '撤销已经过去很久了（' + exp.text + '），不再给重做' };
    const writes = writesOf(e);
    if (!writes.length) return { ok: false, state: 'empty', actions: [], line: '这一笔没记下写入，重做无从下手' };
    const map = localMapOf(localRows);
    const actions = [];
    const rivals = [];
    for (const w of writes) {
        const sig = sigOf(w.scope, w.key);
        if (map.has(sig) && backupValueKey(map.get(sig)) === backupValueKey(w.value)) continue;
        /* 「撤销之后本该是什么样」是重做能不能走的分界线：
         *   本笔之前没有这个键 则撤销把它删了 则现在**不存在**才算没被人动过；
         *   本笔之前有旧值，撤销写回了旧值，于是现在等于旧值才算没被人动过。
         * 第三条路（又是别的值）才是真冲突 —— 那是撤销之后别人写的。 */
        const expectMissing = w.had !== true;
        const untouched = expectMissing ? !map.has(sig) : (map.has(sig) && backupValueKey(map.get(sig)) === backupValueKey(w.previous));
        if (!untouched) {
            rivals.push({ key: w.key, scope: w.scope, why: '撤销之后这个键又被写过，重做会盖掉它' });
            continue;
        }
        actions.push({ key: w.key, scope: w.scope, op: 'write', value: w.value });
    }
    if (rivals.length) {
        return { ok: false, state: 'conflict', actions: [], rivals: rivals, line: '重做会盖掉 ' + String(rivals.length) + ' 个撤销之后又被写过的键 —— 拒绝' };
    }
    return {
        ok: actions.length > 0,
        state: actions.length ? 'ready' : 'already-applied',
        actions: actions,
        line: actions.length
            ? ('重做会把这 ' + String(actions.length) + ' 个键写回本笔的值（撤之前是另一份）')
            : '这一笔要写的东西现在已经是那个值了，没有可重做的',
    };
}
/** 自检：本件的判据本体（30+ 条，全部用夹具，不读时钟不读存储）。 */
export function undoLedgerSelfCheck() {
    const bad = [];
    const ok = (name, cond) => { if (!cond) bad.push(name); };
    const T = 1700000000000;
    const entry = (id, at, writes, status) => ({
        id: id, appId: 'backupdesk', actionType: 'backup-commit', description: id,
        status: status || 'done', canUndo: true, createdAt: at, rollbackData: { writes: writes },
    });
    const W = (key, value, had, previous, kind) => ({ key: key, scope: 'chat', kind: kind || (had ? 'conflict-overwrite' : 'new'), value: value, had: !!had, previous: previous });
    /* A 栈三态 */
    ok('store-null-empty', normalizeUndoStore(null).state === 'empty');
    ok('store-string-unreadable', normalizeUndoStore('oops').state === 'unreadable');
    ok('store-no-stack-unreadable', normalizeUndoStore({ x: 1 }).state === 'unreadable');
    ok('store-empty-stack-empty', normalizeUndoStore({ stack: [], updatedAt: 1 }).state === 'empty');
    ok('store-ok', normalizeUndoStore({ stack: [entry('a', T, [W('k', 1)])], updatedAt: T }).state === 'ok');
    /* B 行读数 */
    const raw = { stack: [entry('old', T - 3600000, [W('x', 1)]), entry('mid', T - 60000, [W('y', 2), W('z', 3, true, 9)], 'undone'), entry('new', T, [W('w', 4)])], updatedAt: T };
    const r = entryRows(raw, T, [{ key: 'w', scope: 'chat', value: 4 }]);
    ok('rows-order-newest-first', r.rows[0].id === 'new' && r.rows[2].id === 'old');
    ok('rows-expired-state', r.rows[2].state === 'expired');
    ok('rows-undone-state', r.rows[1].state === 'undone');
    ok('rows-canUndo', r.rows[0].canUndo === true);
    ok('rows-canRedo', r.rows[1].canRedo === true);
    ok('rows-undoable-count', r.undoable === 1);
    ok('rows-unreadable-not-empty', entryRows('oops', T, []).state === 'unreadable');
    ok('rows-empty-not-unreadable', entryRows(null, T, []).state === 'empty');
    ok('rows-cap-is-kernel', r.cap === AS_MAX_STACK);
    /* C 过期 */
    ok('expiry-fresh', expiryOf(entry('a', T, [W('k', 1)]), T + 1000).expired === false);
    ok('expiry-late', expiryOf(entry('a', T, [W('k', 1)]), T + UN_TTL_MS + 1).expired === true);
    ok('expiry-unknown-clock', expiryOf({ createdAt: 'x' }, T).known === false);
    ok('expiry-unknown-not-expired', expiryOf({ createdAt: 'x' }, T).expired === false);
    /* D 作用域 */
    const e2 = entry('e2', T, [W('a', 1), W('b', 2), { key: 'g', scope: 'global', kind: 'new', value: 3, had: false }]);
    ok('scope-one', scopeOf(e2, 'one', { key: 'a', scope: 'chat' }).picked.length === 1);
    ok('scope-one-miss', scopeOf(e2, 'one', { key: 'nope', scope: 'chat' }).ok === false);
    ok('scope-scope', scopeOf(e2, 'scope', { scope: 'chat' }).picked.length === 2);
    ok('scope-all', scopeOf(e2, 'all', {}).picked.length === 3);
    ok('scope-invalid', scopeOf(e2, 'half', {}).state === 'invalid');
    ok('scope-left-counted', scopeOf(e2, 'scope', { scope: 'chat' }).left === 1);
    /* E 冲突 */
    ok('conflict-none-when-same', conflictOf(entry('c', T, [W('k', 1)]), [{ key: 'k', scope: 'chat', value: 1 }]).blocked === false);
    ok('conflict-when-changed', conflictOf(entry('c', T, [W('k', 1)]), [{ key: 'k', scope: 'chat', value: 2 }]).blocked === true);
    ok('conflict-none-when-missing', conflictOf(entry('c', T, [W('k', 1)]), []).blocked === false);
    /* F 计划 */
    const planNew = undoPlanOf(entry('p', T, [W('k', 1)]), [{ key: 'k', scope: 'chat', value: 1 }], T);
    ok('plan-remove-for-new', planNew.actions.length === 1 && planNew.actions[0].op === 'remove');
    const planBack = undoPlanOf(entry('p', T, [W('k', 1, true, 7)]), [{ key: 'k', scope: 'chat', value: 1 }], T);
    ok('plan-restore-previous', planBack.actions[0].op === 'restore' && planBack.actions[0].value === 7);
    ok('plan-blocked-by-conflict', undoPlanOf(entry('p', T, [W('k', 1)]), [{ key: 'k', scope: 'chat', value: 2 }], T).state === 'conflict');
    ok('plan-blocked-by-expiry', undoPlanOf(entry('p', T, [W('k', 1)]), [], T + UN_TTL_MS + 1).state === 'expired');
    ok('plan-no-previous-refuses', undoPlanOf(entry('p', T, [W('k', 1, false, undefined, 'conflict-overwrite')]), [], T).state === 'no-previous');
    /* G 回执只认实做 */
    const rec = receiptOf(planBack, [{ key: 'k', scope: 'chat', ok: false, why: '写回失败' }]);
    ok('receipt-partial-counts-applied', rec.applied === 0 && rec.planned === 1 && rec.state === 'none');
    ok('receipt-line-no-overclaim', rec.line.indexOf('真撤成 0 / 1') === 0);
    ok('receipt-done', receiptOf(planBack, [{ key: 'k', scope: 'chat', ok: true }]).ok === true);
    /* H 重做 */
    const undoneEntry = Object.assign(entry('r', T - 60000, [W('k', 1)]), { status: 'undone', undoneAt: T - 30000 });
    ok('redo-ready', redoPlanOf(undoneEntry, [], T).state === 'ready');
    ok('redo-ready-after-restore', redoPlanOf(Object.assign(entry('r2', T - 60000, [W('k', 1, true, 7)]), { status: 'undone', undoneAt: T - 30000 }), [{ key: 'k', scope: 'chat', value: 7 }], T).state === 'ready');
    ok('redo-not-undone', redoPlanOf(entry('r', T, [W('k', 1)]), [], T).state === 'not-undone');
    ok('redo-already-applied', redoPlanOf(undoneEntry, [{ key: 'k', scope: 'chat', value: 1 }], T).state === 'already-applied');
    ok('redo-conflict', redoPlanOf(undoneEntry, [{ key: 'k', scope: 'chat', value: 5 }], T).state === 'conflict');
    ok('redo-conflict-after-restore', redoPlanOf(Object.assign(entry('r3', T - 60000, [W('k', 1, true, 7)]), { status: 'undone', undoneAt: T - 30000 }), [{ key: 'k', scope: 'chat', value: 5 }], T).state === 'conflict');
    ok('redo-expired', redoPlanOf(undoneEntry, [], T + UN_TTL_MS + 1).state === 'expired');
    /* I 年龄话术 */
    ok('age-unknown', undoAgeText(null) === '时间未知');
    ok('age-just-now', undoAgeText(1000) === '刚刚');
    ok('age-minutes', undoAgeText(120000) === '2 分钟前');
    return {
        ok: bad.length === 0,
        bad: bad,
        sample: 'stack=' + r.rows.length + ' undoable=' + r.undoable + ' conflict=' + (conflictOf(entry('c', T, [W('k', 1)]), [{ key: 'k', scope: 'chat', value: 2 }]).blocked ? 'yes' : 'no')
            + ' redo=' + redoPlanOf(undoneEntry, [], T).state,
    };
}
export default {
    UN_TTL_MS, UN_STORE_STATES, UN_ENTRY_STATES, UN_LEVELS,
    undoAgeText, normalizeUndoStore, expiryOf, conflictOf, entryRows,
    scopeOf, undoPlanOf, receiptOf, redoPlanOf, undoLedgerSelfCheck,
};
