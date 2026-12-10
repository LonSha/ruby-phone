/**
 * tests/apps-backupdesk-undo.test.mjs — R28-EO7 跨 App 撤销（栈 / 作用域 / 回执 / 重做 / 过期 / 冲突）
 *
 * 【这一档在验什么】六件子能力，每件都有正负两向：
 *   stack    逐笔读数（最新在前 / 过期与已撤各自成态 / 「读不到」与「没撤过」不同形）、
 *   scope    三档各点几个键（单键 / 单面 / 整笔），乱档当场拒、
 *   expiry   半小时窗；**没有写入时刻的旧笔不猜**（仍给撤，并说出来）、
 *   conflict 本笔之后被改过就不许静默撤；键已不存在**不算**冲突、
 *   receipt  回执只按**真做成**的计数（applied ≠ planned 时必须说实话）、
 *   redo     撤错了能再放回去，且「撤销之后本该是什么样」是走/不走的界线。
 *
 * 【为什么还要验接线】本包立项时三个真缺口，每一个都用 grep 能复算：
 *   ① `config/action-stack.js` 的 `AS_STORAGE_KEY` 从未被导出、也从未被任何一处使用
 *      （storage.js 却已按 /^as_/ 登记了会话隔离）—— 栈在账上存在，磁盘上一个字节都没有；
 *   ② 唯一调用方 `config/subsystem-orchestrator.js` 把 pushAction / undoAction 的元数用错，
 *      且无条件 `return { ok: true }`；
 *   ③ 旧撤销路 `undoBackupPlan` 的 `restore-previous` 不带旧值，而 index.js 的 undo 分支
 *      对它不写一个字却 `done += 1` —— 报「已撤销 N / N 键」而实际没撤。
 *   面写对了却没接到真写入点，等于这三个缺口一个没补，所以 H 组盯的是咽喉。
 *
 * 【诚实边界】本档不启动真手机：H 组是「源码形状 + 真函数调用」两条一起用，
 *   I 组只证明视图与 App 口在场。真机上「撤销之后那个 App 的派生状态也回去了」不在本档，
 *   那条线在各自 App 的恢复器里（本件不为它冒充）。
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const ROOT = process.cwd();
const KERNEL_REL = 'config/undo-ledger.js';
const STACK_REL = 'config/action-stack.js';
const THROAT_REL = 'index.js';
const APP_REL = 'apps/backupdesk/backupdesk-app.js';
const VIEW_REL = 'apps/backupdesk/backupdesk-view.js';
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
let pass = 0;
let fail = 0;
function ok(label, cond, detail) {
    if (cond) { pass += 1; console.log('ok ' + label); }
    else { fail += 1; console.log('FAIL ' + label + (detail ? ' — ' + detail : '')); }
}
const load = async (rel) => import(pathToFileURL(path.join(ROOT, rel)).href);
const U = await load(KERNEL_REL);
const AS = await load(STACK_REL);
const T = 1700000000000;
const entry = (id, at, writes, status) => ({
    id: id, appId: 'backupdesk', actionType: 'backup-commit', description: id,
    status: status || 'done', canUndo: true, createdAt: at, rollbackData: { writes: writes },
});
const W = (key, value, had, previous, kind) => ({ key: key, scope: 'chat', kind: kind || (had ? 'conflict-overwrite' : 'new'), value: value, had: !!had, previous: previous });

/* ══════════ A 组：栈三态 ══════════ */
console.log('—— A 组：栈三态 ——');
ok('A1 键不存在判空（不是「坏了」）', U.normalizeUndoStore(null).state === 'empty');
ok('A2 键里是字符串判读不出', U.normalizeUndoStore('oops').state === 'unreadable');
ok('A3 对象里没有 stack 判读不出', U.normalizeUndoStore({ x: 1 }).state === 'unreadable');
ok('A4 空栈判空', U.normalizeUndoStore({ stack: [], updatedAt: 1 }).state === 'empty');
const rowsUnread = U.entryRows('oops', T, []);
const rowsEmpty = U.entryRows(null, T, []);
ok('A5 读不到与没撤过不同形（line 口径）', rowsUnread.line.indexOf('读不到') >= 0 && rowsEmpty.line.indexOf('读不到') < 0,
    rowsUnread.line + ' | ' + rowsEmpty.line);

/* ══════════ B 组：逐笔读数 ══════════ */
console.log('—— B 组：逐笔读数 ——');
const raw = { stack: [
    entry('old', T - 3600000, [W('x', 1)]),
    entry('mid', T - 60000, [W('y', 2), W('z', 3, true, 9)], 'undone'),
    entry('new', T, [W('w', 4)], 'done'),
], updatedAt: T };
const br = U.entryRows(raw, T, [{ key: 'w', scope: 'chat', value: 4 }]);
ok('B1 最新的那一笔排在最前', br.rows[0].id === 'new' && br.rows[2].id === 'old');
ok('B2 超窗的那一笔判过期且不给撤', br.rows[2].state === 'expired' && br.rows[2].canUndo === false);
ok('B3 已撤的那一笔可重做', br.rows[1].state === 'undone' && br.rows[1].canRedo === true);
ok('B4 现在能撤的笔数只算真能撤的', br.undoable === 1);
ok('B5 每笔都点清会话面 / 全局面各几键', br.rows[1].chat === 2 && br.rows[1].global === 0);
ok('B6 栈上限取内核真源（不另写一份 40）', br.cap === AS.AS_MAX_STACK);

/* ══════════ C 组：过期 ══════════ */
console.log('—— C 组：过期 ——');
ok('C1 刚写完的不过期', U.expiryOf(entry('a', T, [W('k', 1)]), T + 1000).expired === false);
ok('C2 超过窗口一秒就过期', U.expiryOf(entry('a', T, [W('k', 1)]), T + U.UN_TTL_MS + 1).expired === true);
const unknownClock = U.expiryOf({ createdAt: 'x' }, T);
ok('C3 没有写入时刻不猜（不判过期）', unknownClock.known === false && unknownClock.expired === false);
ok('C4 不猜这件事必须说出来', unknownClock.text.indexOf('不猜') >= 0, unknownClock.text);

/* ══════════ D 组：作用域 ══════════ */
console.log('—— D 组：作用域 ——');
const e3 = entry('e3', T, [W('a', 1), W('b', 2), { key: 'g', scope: 'global', kind: 'new', value: 3, had: false }]);
ok('D1 单键档只拿一个键', U.scopeOf(e3, 'one', { key: 'a', scope: 'chat' }).picked.length === 1);
ok('D2 单键档指错键当场拒', U.scopeOf(e3, 'one', { key: 'nope', scope: 'chat' }).ok === false);
ok('D3 单面档只拿那一面的键', U.scopeOf(e3, 'scope', { scope: 'chat' }).picked.length === 2);
ok('D4 整笔档拿全部', U.scopeOf(e3, 'all', {}).picked.length === 3);
ok('D5 乱档拒（不兜底成整笔）', U.scopeOf(e3, 'half', {}).state === 'invalid');

/* ══════════ E 组：冲突 ══════════ */
console.log('—— E 组：冲突 ——');
ok('E1 当前值还是本笔写的那份 则不算冲突', U.conflictOf(entry('c', T, [W('k', 1)]), [{ key: 'k', scope: 'chat', value: 1 }]).blocked === false);
ok('E2 本笔之后被改过 则冲突', U.conflictOf(entry('c', T, [W('k', 1)]), [{ key: 'k', scope: 'chat', value: 2 }]).blocked === true);
ok('E3 键已经不在了 则不算冲突（可以在它上面重建）', U.conflictOf(entry('c', T, [W('k', 1)]), []).blocked === false);
ok('E4 冲突的处置写清了是「拒绝静默撤」', U.conflictOf(entry('c', T, [W('k', 1)]), [{ key: 'k', scope: 'chat', value: 2 }]).line.indexOf('拒绝静默撤') >= 0);

/* ══════════ F 组：计划与回执 ══════════ */
console.log('—— F 组：计划与回执 ——');
const planNew = U.undoPlanOf(entry('p', T, [W('k', 1)]), [{ key: 'k', scope: 'chat', value: 1 }], T);
ok('F1 本笔新增的键 则撤就是删掉它', planNew.actions.length === 1 && planNew.actions[0].op === 'remove');
const planBack = U.undoPlanOf(entry('p', T, [W('k', 1, true, 7)]), [{ key: 'k', scope: 'chat', value: 1 }], T);
ok('F2 本笔覆盖的键 则撤就是写回旧值', planBack.actions[0].op === 'restore' && planBack.actions[0].value === 7);
ok('F3 冲突挡在计划层（不交给执行层试一下）', U.undoPlanOf(entry('p', T, [W('k', 1)]), [{ key: 'k', scope: 'chat', value: 2 }], T).state === 'conflict');
ok('F4 过期也挡在计划层', U.undoPlanOf(entry('p', T, [W('k', 1)]), [], T + U.UN_TTL_MS + 1).state === 'expired');
const planNoPrev = U.undoPlanOf(entry('p', T, [W('k', 1, false, undefined, 'conflict-overwrite')]), [], T);
ok('F5 覆盖写入却没记旧值 则不冒充能撤', planNoPrev.state === 'no-previous' && planNoPrev.ok === false);
const rec = U.receiptOf(planBack, [{ key: 'k', scope: 'chat', ok: false, why: '写回失败' }]);
ok('F6 回执只按真做成的计数（没成就是 0）', rec.applied === 0 && rec.planned === 1 && rec.state === 'none');
ok('F7 回执的话不许越过实做', rec.line.indexOf('真撤成 0 / 1') === 0, rec.line);

/* ══════════ G 组：重做 ══════════ */
console.log('—— G 组：重做 ——');
const undone = Object.assign(entry('r', T - 60000, [W('k', 1)]), { status: 'undone', undoneAt: T - 30000 });
ok('G1 没撤过的笔谈不上重做', U.redoPlanOf(entry('r', T, [W('k', 1)]), [], T).state === 'not-undone');
ok('G2 撤过且键仍不在 则可以重做', U.redoPlanOf(undone, [], T).state === 'ready');
ok('G3 撤销之后又被写过 则重做会盖掉它，拒', U.redoPlanOf(undone, [{ key: 'k', scope: 'chat', value: 5 }], T).state === 'conflict');
ok('G4 已经是那个值了 则没得重做', U.redoPlanOf(undone, [{ key: 'k', scope: 'chat', value: 1 }], T).state === 'already-applied');
ok('G5 撤销也超窗 则不给重做', U.redoPlanOf(undone, [], T + U.UN_TTL_MS + 1).state === 'expired');

/* ══════════ H 组：咽喉接线 ══════════ */
console.log('—— H 组：咽喉接线 ——');
const idx = read(THROAT_REL);
const appSrc = read(APP_REL);
const wlLine = idx.split(String.fromCharCode(10)).filter((l) => l.indexOf('BACKUP_ACTION_KEYS = [') >= 0)[0] || '';
ok('H1 两个新动作进了咽喉白名单', wlLine.indexOf('undo-entry') >= 0 && wlLine.indexOf('redo-entry') >= 0, wlLine);
const iPre = idx.indexOf('const preLocal = bkAllLocal();');
const iPlan = idx.indexOf('planBackupImport(mig.pack, preLocal');
ok('H2 写入前的存量取在写之前（且计划用的就是它）', iPre > 0 && iPlan > iPre);
ok('H3 成功写入后记一笔到栈', idx.indexOf('bkPushUndoEntry(written, preLocal);') >= 0);
ok('H4 读栈走内核那个键（不手写第二份字符串）', idx.indexOf('storage.get(AS_STORAGE_KEY)') >= 0 && idx.indexOf("'as_action_stack_v1'") < 0);
const iBranch = idx.indexOf("if (action === 'undo-entry' || action === 'redo-entry') {");
const seg = idx.slice(iBranch, iBranch + 2600);
ok('H5 真动盘前按当下存量重算计划（不信 App 递的报价）', seg.indexOf('unPlanOf(entry, localRows') >= 0 && seg.indexOf('if (!plan.ok)') > 0);
ok('H6 回执交给内核算（不在咽喉里自己拼数字）', seg.indexOf('unReceiptOf(plan, applied)') >= 0);
ok('H7 自检登记在 _bridgeChecks', idx.indexOf("['_r28EO7', undoLedgerSelfCheck]") >= 0);
ok('H8 App 仍不自己写存储（写入只在咽喉）', appSrc.indexOf('storage.set') < 0);

/* ══════════ I 组：App / 视图 / 同源 ══════════ */
console.log('—— I 组：App / 视图 / 同源 ——');
const viewSrc = read(VIEW_REL);
const six = ['undoRows(', 'undoScopes(', 'undoApply(', 'undoRedo(', 'undoExpiry(', 'undoConflicts('];
ok('I1 App 六个出口都在（栈/作用域/回执/重做/过期/冲突）', six.every((n) => appSrc.indexOf(n) >= 0));
ok('I2 App 读栈用内核给的键常量', appSrc.indexOf('AS_STORAGE_KEY') >= 0 && appSrc.indexOf("'as_action_stack_v1'") < 0);
ok('I3 视图把撤销面接进渲染链', viewSrc.indexOf('h += this._undo(vm);') >= 0 && viewSrc.indexOf('_undo(vm) {') >= 0);
ok('I4 视图两个动作各有绑定（撤这一笔 / 重做）', viewSrc.indexOf("data-bk-unact=\"undo\"") >= 0 && viewSrc.indexOf("data-bk-unact=\"redo\"") >= 0);
const labels = ['现在能撤', '已撤（可重做）', '过期了', '被改过', '没记旧值', '这一笔没记写入'];
ok('I5 六态各自成句（不塔成「不能撤」一句）', labels.every((s) => viewSrc.indexOf(s) >= 0));
const sc = U.undoLedgerSelfCheck();
ok('I6 内核自检全绿', sc.ok === true && (sc.bad || []).length === 0, JSON.stringify(sc.bad));
const holders = [];
const walk = (dir) => {
    for (const ent of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
        const rel = dir + '/' + ent.name;
        if (ent.isDirectory()) { if (ent.name !== 'node_modules') walk(rel); continue; }
        if (!ent.name.endsWith('.js')) continue;
        if (read(rel).indexOf("'as_action_stack_v1'") >= 0) holders.push(rel);
    }
};
walk('config');
walk('apps');
ok('I7 栈键只有一处定义（不许第二份手写）', holders.length === 1 && holders[0].split(path.sep).join('/') === STACK_REL, holders.join(','));

console.log('');
console.log('通过 ' + String(pass) + ' / ' + String(pass + fail) + (fail ? ('，失败 ' + String(fail)) : '，全绿'));
if (fail) process.exitCode = 1;
