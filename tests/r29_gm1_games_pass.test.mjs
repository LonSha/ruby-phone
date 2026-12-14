/* ============================================================
 * tests/r29_gm1_games_pass.test.mjs — R29-GM1「游戏大厅：六源第二遍面」
 * ------------------------------------------------------------
 * 只证明「面 + 接线」成对：六源读数归一、三态不塌、筛/分页/导出可核，
 * 且 app 真调那十四条曾死着的方法、view 真摆出第二遍卡。
 * 不证明真机观感，也不替代真宿主取证。
 * ============================================================ */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  GM_SOURCES, GM_DEFAULTS, GM_LIMITS,
  collectOf, rowsOf, filterOf, groupOf, sliceOf, receiptOf, exportOf, selfCheck,
} from '../apps/games/gm-face.js';
const APP_SRC = fs.readFileSync(new URL('../apps/games/games-app.js', import.meta.url), 'utf8');
const VIEW_SRC = fs.readFileSync(new URL('../apps/games/poker/poker-view.js', import.meta.url), 'utf8');
const CSS_SRC = fs.readFileSync(new URL('../apps/games/poker/poker.css', import.meta.url), 'utf8');
const CLEAN = {
  board: { problems: [], checked: 2 },
  catbox: { problems: [], checked: 4, cats: 2, backgrounds: 2 },
  poker: { problems: [], checked: 2, playing: 0 },
  scriptkill: { problems: [], checked: 3, uncollected: 1, modes: 2 },
  sudoku: { problems: [], checked: 1, cells: 2, holes: 2 },
  prompt: { problems: [], checked: 2, chars: 10 },
};
const BAD = {
  board: { problems: ['先手（大写）棋子没被判成自己的'], checked: 2 },
  catbox: null,
  poker: { problems: [], checked: 2, playing: 0 },
  scriptkill: { problems: ['未搜线索没返回数组', '分配模式读出来是空的'], checked: 3, uncollected: 0, modes: 2 },
  sudoku: { problems: [], checked: 1, cells: 2, holes: 2 },
  prompt: { problems: [], checked: 2, chars: 10 },
};
test('R29-GM1 A1：六源齐全且顺序固定', () => {
  assert.equal(GM_SOURCES.length, 6);
  assert.deepEqual(GM_SOURCES.map((s) => s.id), ['board', 'catbox', 'poker', 'scriptkill', 'sudoku', 'prompt']);
  const c = collectOf(CLEAN);
  assert.equal(c.presentCount, 6);
  assert.equal(c.problemCount, 0);
  assert.equal(c.total, 35);
});
test('R29-GM1 A2：没取到读数不是没有问题（三态不塌）', () => {
  const none = collectOf(null);
  assert.equal(none.presentCount, 0);
  assert.equal(none.missing.length, 6);
  const rNone = receiptOf(none);
  assert.equal(rNone.state, 'unreadable');
  assert.notEqual(rNone.line, receiptOf(collectOf(CLEAN)).line);
  const weird = collectOf({ board: {}, catbox: null, poker: { problems: 'nope' }, sudoku: undefined });
  assert.equal(weird.presentCount, 0);
  assert.equal(weird.byId.board.problemCount, null);
});
test('R29-GM1 A3：问题一条不吞、缺席源点名', () => {
  const c = collectOf(BAD);
  assert.equal(c.problemCount, 3);
  assert.deepEqual(c.missing, ['catbox']);
  assert.equal(c.byId.catbox.problemCount, null);
  const rows = rowsOf(c);
  assert.deepEqual(rows.map((r) => r.source), ['board', 'scriptkill', 'scriptkill']);
  assert.equal(receiptOf(c).state, 'problems');
});
test('R29-GM1 A4：未知来源进 rejected，关键词真筛', () => {
  const rows = rowsOf(collectOf(BAD));
  const f = filterOf(rows, { source: 'pokerX' });
  assert.equal(f.rejected.length, 1);
  assert.equal(f.rows.length, 3);
  const f2 = filterOf(rows, { source: 'scriptkill' });
  assert.equal(f2.rows.length, 2);
  const f3 = filterOf(rows, { keyword: '先手' });
  assert.equal(f3.rows.length, 1);
  const f4 = filterOf(rows, { keyword: 'z'.repeat(GM_LIMITS.keywordMax + 5) });
  assert.equal(f4.truncated, true);
});
test('R29-GM1 A5：分页夹回、统计恒出六行', () => {
  const list = [1, 2, 3, 4, 5, 6, 7];
  const s1 = sliceOf(list, 99, 3);
  assert.equal(s1.page, 3);
  assert.equal(s1.pages, 3);
  assert.equal(s1.hasNext, false);
  assert.equal(s1.items.length, 1);
  const rows = rowsOf(collectOf(BAD));
  const g = groupOf(rows);
  assert.equal(g.total, 3);
  assert.equal(g.bySource.length, 6);
  assert.equal(g.bySource.find((x) => x.source === 'catbox').count, 0);
});
test('R29-GM1 A6：导出写明筛选条件，没读数必须 ok=false', () => {
  const ex = exportOf(collectOf(BAD), { keyword: '先手' });
  assert.equal(ex.ok, true);
  assert.ok(ex.text.indexOf('关键词=先手') >= 0);
  assert.equal(ex.json.totals.problems, 3);
  assert.equal(ex.json.totals.present, 5);
  assert.equal(exportOf(null, {}).ok, false);
});
test('R29-GM1 A7：面自检全绿且至少 20 条', () => {
  const r = selfCheck();
  assert.deepEqual(r.problems, []);
  assert.ok(r.checks >= 20);
  assert.equal(GM_DEFAULTS.size, 6);
});
test('R29-GM1 A8：app 真调十四条曾死着的方法（读 + 写）', () => {
  for (const name of [
    'isUserPiece', 'getCats', 'getBackgrounds', 'getInventorySummaryText', 'reloadForCurrentChat',
    'safeAiAction', 'buildAiChatContextForPlayer',
    'requiredAiCount', 'uncollectedClues', 'setAssignMode',
    'newDaily', 'setUndercoverPrompt', 'resetUndercoverPrompt', 'openPoker',
  ]) {
    assert.ok(APP_SRC.indexOf(name) >= 0, '缺调用：' + name);
  }
  assert.ok(APP_SRC.indexOf('gmPassProbes()') >= 0);
  assert.ok(APP_SRC.indexOf('gmPassReadings(raw)') >= 0);
  assert.ok(APP_SRC.indexOf('exportGmPass(raw)') >= 0);
  assert.ok(APP_SRC.indexOf('gmPassStanding()') >= 0);
});
test('R29-GM1 A9：view 真摆出第二遍卡，按钮接到 app 出口', () => {
  assert.ok(VIEW_SRC.indexOf('${this._gmPassHtml()}') >= 0);
  assert.ok(VIEW_SRC.indexOf('_bindGmPassEvents(root)') >= 0);
  for (const id of [
    'gm-pass-kw', 'gm-pass-source', 'gm-pass-apply', 'gm-pass-clear', 'gm-pass-export',
    'gm-pass-prev', 'gm-pass-next', 'gm-pass-prompt', 'gm-pass-prompt-save',
    'gm-pass-prompt-reset', 'gm-pass-mode', 'gm-pass-mode-apply', 'gm-pass-open-poker',
  ]) {
    assert.ok(VIEW_SRC.indexOf(id) >= 0, '缺按钮：' + id);
  }
  assert.ok(VIEW_SRC.indexOf('app.gmPassReadings') >= 0);
  assert.ok(VIEW_SRC.indexOf('app.exportGmPass') >= 0);
  assert.ok(VIEW_SRC.indexOf('app.gmPassSetPrompt') >= 0);
  assert.ok(VIEW_SRC.indexOf('app.gmPassResetPrompt') >= 0);
  assert.ok(VIEW_SRC.indexOf('app.gmPassAssignMode') >= 0);
  assert.ok(VIEW_SRC.indexOf('app.gmPassOpenPoker') >= 0);
  assert.ok(VIEW_SRC.indexOf('app.gmPassStanding') >= 0);
});
test('R29-GM1 A10：样式落在 poker.css 面内', () => {
  assert.ok(CSS_SRC.indexOf('.games-general-pass') >= 0);
  assert.ok(CSS_SRC.indexOf('.games-pass-receipt') >= 0);
  assert.ok(CSS_SRC.indexOf('.games-pass-sources') >= 0);
});
