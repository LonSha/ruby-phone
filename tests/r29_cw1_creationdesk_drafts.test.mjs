/* ============================================================
 * tests/r29_cw1_creationdesk_drafts.test.mjs — R29-CW1「创作工作台：取稿 / 编辑缓冲 / 试写 / 取材板」
 * ------------------------------------------------------------
 * 只证明「面 + 接线」成对：四源读数归一、三态不塌、筛/分页/导出可核，
 * 且 app 真调那十一条曾死着的方法、view 真摆出第二遍卡。
 * 不证明真机观感，也不替代真宿主取证。
 * ============================================================ */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  CW_SOURCES, CW_DEFAULTS, CW_LIMITS,
  collectOf, rowsOf, filterOf, groupOf, sliceOf, receiptOf, exportOf, selfCheck,
} from '../apps/creationdesk/cw-face.js';
const APP_SRC = fs.readFileSync(new URL('../apps/creationdesk/creationdesk-app.js', import.meta.url), 'utf8');
const VIEW_SRC = fs.readFileSync(new URL('../apps/creationdesk/creationdesk-view.js', import.meta.url), 'utf8');
const CSS_SRC = fs.readFileSync(new URL('../apps/creationdesk/creationdesk.v4.css', import.meta.url), 'utf8');
const CLEAN = {
  annual: { problems: [], checked: 1, hasText: 0 },
  buffer: { problems: [], checked: 3, state: 0 },
  hy: { problems: [], checked: 1, decisions: 4 },
  board: { problems: [], checked: 5, held: 4, pick: 2, facets: 4 },
};
const BAD = {
  annual: { problems: ['取稿说 ok=true 却没给文本'], checked: 1 },
  buffer: null,
  hy: { problems: ['试写去向表空着'], checked: 1 },
  board: { problems: [], checked: 5 },
};
test('R29-CW1 A1：四源齐全且顺序固定', () => {
  assert.equal(CW_SOURCES.length, 4);
  assert.deepEqual(CW_SOURCES.map((s) => s.id), ['annual', 'buffer', 'hy', 'board']);
  const c = collectOf(CLEAN);
  assert.equal(c.presentCount, 4);
  assert.equal(c.problemCount, 0);
  assert.equal(c.total, 24);
});
test('R29-CW1 A2：没取到读数不是没有问题（三态不塌）', () => {
  const none = collectOf(null);
  assert.equal(none.presentCount, 0);
  assert.equal(none.missing.length, 4);
  const rNone = receiptOf(none);
  assert.equal(rNone.state, 'unreadable');
  assert.notEqual(rNone.line, receiptOf(collectOf(CLEAN)).line);
  const weird = collectOf({ annual: {}, buffer: null, hy: { problems: 'nope' }, board: undefined });
  assert.equal(weird.presentCount, 0);
  assert.equal(weird.byId.annual.problemCount, null);
});
test('R29-CW1 A3：问题一条不吞、缺席源点名', () => {
  const c = collectOf(BAD);
  assert.equal(c.problemCount, 2);
  assert.deepEqual(c.missing, ['buffer']);
  assert.equal(c.byId.buffer.problemCount, null);
  const rows = rowsOf(c);
  assert.deepEqual(rows.map((r) => r.source), ['annual', 'hy']);
  assert.equal(receiptOf(c).state, 'problems');
});
test('R29-CW1 A4：未知来源进 rejected，关键词真筛', () => {
  const rows = rowsOf(collectOf(BAD));
  const f = filterOf(rows, { source: 'bufferX' });
  assert.equal(f.rejected.length, 1);
  assert.equal(f.rows.length, 2);
  const f2 = filterOf(rows, { source: 'hy' });
  assert.equal(f2.rows.length, 1);
  const f3 = filterOf(rows, { keyword: '试写' });
  assert.equal(f3.rows.length, 1);
  const f4 = filterOf(rows, { keyword: 'z'.repeat(CW_LIMITS.keywordMax + 5) });
  assert.equal(f4.truncated, true);
});
test('R29-CW1 A5：分页夹回、统计恒出四行', () => {
  const list = [1, 2, 3, 4, 5, 6, 7];
  const s1 = sliceOf(list, 99, 3);
  assert.equal(s1.page, 3);
  assert.equal(s1.pages, 3);
  assert.equal(s1.hasNext, false);
  assert.equal(s1.items.length, 1);
  const rows = rowsOf(collectOf(BAD));
  const g = groupOf(rows);
  assert.equal(g.total, 2);
  assert.equal(g.bySource.length, 4);
  assert.equal(g.bySource.find((x) => x.source === 'buffer').count, 0);
});
test('R29-CW1 A6：导出写明筛选条件，没读数必须 ok=false', () => {
  const ex = exportOf(collectOf(BAD), { keyword: '试写' });
  assert.equal(ex.ok, true);
  assert.ok(ex.text.indexOf('关键词=试写') >= 0);
  assert.equal(ex.json.totals.problems, 2);
  assert.equal(exportOf(null, {}).ok, false);
});
test('R29-CW1 A7：面自检全绿且至少 20 条', () => {
  const r = selfCheck();
  assert.deepEqual(r.problems, []);
  assert.ok(r.checks >= 20);
  assert.equal(CW_DEFAULTS.size, 6);
});
test('R29-CW1 A8：app 真调十一条曾死着的方法（读 + 写）', () => {
  for (const name of [
    'annualDraftMaterial', 'saveEditBuffer', 'applyRecovery', 'settleSave',
    'hyDecisionIds', 'boardHeldBucketIds', 'boardPickHeldIds', 'boardStateHint',
    'boardLimits', 'facetIds', 'setNote',
  ]) {
    assert.ok(APP_SRC.indexOf(name) >= 0, '缺调用：' + name);
  }
  assert.ok(APP_SRC.indexOf('cwPassProbes()') >= 0);
  assert.ok(APP_SRC.indexOf('cwPassReadings(raw)') >= 0);
  assert.ok(APP_SRC.indexOf('exportCwPass(raw)') >= 0);
});
test('R29-CW1 A9：view 真摆出第二遍卡，按钮接到 app 出口', () => {
  assert.ok(VIEW_SRC.indexOf('this._cwPassHtml()') >= 0);
  assert.ok(VIEW_SRC.indexOf('_bindCwPassEvents(el)') >= 0);
  for (const id of [
    'cwb-cwpass-kw', 'cwb-cwpass-apply', 'cwb-cwpass-clear', 'cwb-cwpass-export',
    'cwb-cwpass-prev', 'cwb-cwpass-next', 'cwb-cwpass-note', 'cwb-cwpass-note-go',
  ]) {
    assert.ok(VIEW_SRC.indexOf(id) >= 0, '缺按钮：' + id);
  }
  assert.ok(VIEW_SRC.indexOf('app.cwPassReadings') >= 0);
  assert.ok(VIEW_SRC.indexOf('app.exportCwPass') >= 0);
  assert.ok(VIEW_SRC.indexOf('app.cwPassSetNote') >= 0);
});
test('R29-CW1 A10：样式落在 creationdesk.v4 面内', () => {
  assert.ok(CSS_SRC.indexOf('.cwb-cwpass-receipt') >= 0);
  assert.ok(CSS_SRC.indexOf('.cwb-cwpass-sources') >= 0);
});
