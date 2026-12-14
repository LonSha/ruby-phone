/* ============================================================
 * tests/r29_dt1_diary_book.test.mjs — R29-DT1「日记书：逐篇样式 / 离线隐藏 / 配图补齐」
 * ------------------------------------------------------------
 * 只证明「面 + 接线」成对：四条读数归一、三态不塌、筛/分页/导出可核，
 * 且 app 真调那五条曾死着的逐篇方法、view 真摆出第二遍卡。
 * 不证明真机观感，也不替代真宿主取证。
 * ============================================================ */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  DB_SOURCES, DB_DEFAULTS, DB_LIMITS,
  collectOf, rowsOf, filterOf, groupOf, sliceOf, receiptOf, exportOf, selfCheck,
} from '../apps/diary/book-face.js';
const APP_SRC = fs.readFileSync(new URL('../apps/diary/diary-app.js', import.meta.url), 'utf8');
const VIEW_SRC = fs.readFileSync(new URL('../apps/diary/diary-view.js', import.meta.url), 'utf8');
const CSS_SRC = fs.readFileSync(new URL('../apps/diary/diary.v4.css', import.meta.url), 'utf8');
const CLEAN = {
  pageLine: { problems: [], checked: 2 },
  pageBg: { problems: [], checked: 2 },
  offlineHide: { problems: [], checked: 2 },
  entryPhotos: { problems: [], checked: 2 },
};
const BAD = {
  pageLine: { problems: ['第 a 篇：行距读不出数值'], checked: 2 },
  pageBg: null,
  offlineHide: { problems: ['第 a 篇：离线隐藏标记不是布尔'], checked: 2 },
  entryPhotos: { problems: [], checked: 2 },
};
test('R29-DT1 A1：四源齐全且顺序固定', () => {
  assert.equal(DB_SOURCES.length, 4);
  assert.deepEqual(DB_SOURCES.map((s) => s.id), ['pageLine', 'pageBg', 'offlineHide', 'entryPhotos']);
  const c = collectOf(CLEAN);
  assert.equal(c.presentCount, 4);
  assert.equal(c.problemCount, 0);
  assert.equal(c.total, 8);
});
test('R29-DT1 A2：没取到读数不是没有问题（三态不塌）', () => {
  const none = collectOf(null);
  assert.equal(none.presentCount, 0);
  assert.equal(none.missing.length, 4);
  const rNone = receiptOf(none);
  assert.equal(rNone.state, 'unreadable');
  assert.notEqual(rNone.line, receiptOf(collectOf(CLEAN)).line);
  const weird = collectOf({ pageLine: {}, pageBg: null, offlineHide: { problems: 'nope' }, entryPhotos: undefined });
  assert.equal(weird.presentCount, 0);
  assert.equal(weird.byId.pageLine.problemCount, null);
});
test('R29-DT1 A3：问题一条不吞、缺席源点名', () => {
  const c = collectOf(BAD);
  assert.equal(c.problemCount, 2);
  assert.deepEqual(c.missing, ['pageBg']);
  assert.equal(c.byId.pageBg.problemCount, null);
  const rows = rowsOf(c);
  assert.deepEqual(rows.map((r) => r.source), ['pageLine', 'offlineHide']);
  assert.equal(receiptOf(c).state, 'problems');
});
test('R29-DT1 A4：未知来源进 rejected，关键词真筛', () => {
  const rows = rowsOf(collectOf(BAD));
  const f = filterOf(rows, { source: 'pageBgX' });
  assert.equal(f.rejected.length, 1);
  assert.equal(f.rows.length, 2);
  const f2 = filterOf(rows, { source: 'offlineHide' });
  assert.equal(f2.rows.length, 1);
  const f3 = filterOf(rows, { keyword: '行距' });
  assert.equal(f3.rows.length, 1);
  const f4 = filterOf(rows, { keyword: 'x'.repeat(DB_LIMITS.keywordMax + 5) });
  assert.equal(f4.truncated, true);
});
test('R29-DT1 A5：分页夹回、统计恒出四行', () => {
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
  assert.equal(g.bySource.find((x) => x.source === 'pageBg').count, 0);
});
test('R29-DT1 A6：导出写明筛选条件，没读数必须 ok=false', () => {
  const ex = exportOf(collectOf(BAD), { keyword: '行距' });
  assert.equal(ex.ok, true);
  assert.ok(ex.text.indexOf('关键词=行距') >= 0);
  assert.equal(ex.json.totals.problems, 2);
  assert.equal(exportOf(null, {}).ok, false);
});
test('R29-DT1 A7：面自检全绿且至少 20 条', () => {
  const r = selfCheck();
  assert.deepEqual(r.problems, []);
  assert.ok(r.checks >= 20);
  assert.equal(DB_DEFAULTS.size, 6);
});
test('R29-DT1 A8：app 真调五条曾死着的方法（读 + 写）', () => {
  for (const name of ['getPageLineHeight', 'setPageLineHeight', 'getPageBg', 'setPageBg', 'setEntryOfflineHidden', 'generateEntryPhotos']) {
    assert.ok(APP_SRC.indexOf(name) >= 0, '缺调用：' + name);
  }
  assert.ok(APP_SRC.indexOf('diaryBookProbes()') >= 0);
  assert.ok(APP_SRC.indexOf('diaryBookReadings(raw)') >= 0);
  assert.ok(APP_SRC.indexOf('exportDiaryBook(raw)') >= 0);
});
test('R29-DT1 A9：view 真摆出第二遍卡，按钮接到 app 出口', () => {
  assert.ok(VIEW_SRC.indexOf('${this._diaryBookHtml()}') >= 0);
  assert.ok(VIEW_SRC.indexOf('_bindDiaryBookEvents()') >= 0);
  for (const id of ['diary-db-export', 'diary-db-prev', 'diary-db-next', 'diary-db-lh-apply', 'diary-db-hide-on', 'diary-db-photos', 'diary-db-bg-clear']) {
    assert.ok(VIEW_SRC.indexOf(id) >= 0, '缺按钮：' + id);
  }
  assert.ok(VIEW_SRC.indexOf('app.diaryBookReadings') >= 0);
});
test('R29-DT1 A10：样式落在 v4 面内', () => {
  assert.ok(CSS_SRC.indexOf('.diary-db-receipt') >= 0);
  assert.ok(CSS_SRC.indexOf('.diary-db-sources') >= 0);
});
