/* ============================================================
 * tests/r29_sb1_sourcebook_labels.test.mjs
 *   R29-SB1「时光胶囊：跨度 / 口吻 / 分因人话 + 封存计数」
 * ------------------------------------------------------------
 * 只证明「面 + 接线」成对：四源读数归一、三态不塌、筛/分页/导出可核，
 * 且 app 真调那四条曾死着的方法、view 真摆出第二遍卡。
 * 不证明真机观感，也不替代真宿主取证。
 * ============================================================ */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  SB_SOURCES, SB_DEFAULTS, SB_LIMITS,
  collectOf, rowsOf, filterOf, groupOf, sliceOf, receiptOf, exportOf, selfCheck,
} from '../apps/sourcebook/sb-face.js';
const APP_SRC = fs.readFileSync(new URL('../apps/sourcebook/sourcebook-app.js', import.meta.url), 'utf8');
const VIEW_SRC = fs.readFileSync(new URL('../apps/sourcebook/sourcebook-view.js', import.meta.url), 'utf8');
const CSS_SRC = fs.readFileSync(new URL('../apps/sourcebook/sourcebook.css', import.meta.url), 'utf8');
const CLEAN = {
  span: { problems: [], checked: 1, rows: 6, labels: 6 },
  tone: { problems: [], checked: 1, rows: 6, labels: 6 },
  guard: { problems: [], checked: 1, keys: 2, labelled: 2 },
  capsule: { problems: [], checked: 2, counted: 0 },
};
const BAD = {
  span: { problems: ['两档跨度人话重名：几天'], checked: 1, rows: 6, labels: 5 },
  tone: null,
  guard: { problems: ['分因 k 读不出人话', '认不出的分因竟然也有话（应当空串）'], checked: 1, keys: 2, labelled: 2 },
  capsule: { problems: ['封存计数 3 与架上实数 1 对不上'], checked: 2, counted: 3 },
};
test('R29-SB1 A1：四源齐全且顺序固定', () => {
  assert.equal(SB_SOURCES.length, 4);
  assert.deepEqual(SB_SOURCES.map((s) => s.id), ['span', 'tone', 'guard', 'capsule']);
  const c = collectOf(CLEAN);
  assert.equal(c.presentCount, 4);
  assert.equal(c.problemCount, 0);
  assert.equal(c.total, 33);
});
test('R29-SB1 A2：没取到读数不是没有问题（三态不塌）', () => {
  const none = collectOf(null);
  assert.equal(none.presentCount, 0);
  assert.equal(none.missing.length, 4);
  const rNone = receiptOf(none);
  assert.equal(rNone.state, 'unreadable');
  assert.notEqual(rNone.line, receiptOf(collectOf(CLEAN)).line);
  const weird = collectOf({ span: {}, tone: null, guard: { problems: 'nope' }, capsule: undefined });
  assert.equal(weird.presentCount, 0);
  assert.equal(weird.byId.span.problemCount, null);
});
test('R29-SB1 A3：问题一条不吞、缺席源点名', () => {
  const c = collectOf(BAD);
  assert.equal(c.problemCount, 4);
  assert.deepEqual(c.missing, ['tone']);
  assert.equal(c.byId.tone.problemCount, null);
  const rows = rowsOf(c);
  assert.deepEqual(rows.map((r) => r.source), ['span', 'guard', 'guard', 'capsule']);
  assert.equal(receiptOf(c).state, 'problems');
});
test('R29-SB1 A4：未知来源进 rejected，关键词真筛', () => {
  const rows = rowsOf(collectOf(BAD));
  const f = filterOf(rows, { source: 'toneX' });
  assert.equal(f.rejected.length, 1);
  assert.equal(f.rows.length, 4);
  const f2 = filterOf(rows, { source: 'guard' });
  assert.equal(f2.rows.length, 2);
  const f3 = filterOf(rows, { keyword: '重名' });
  assert.equal(f3.rows.length, 1);
  const f4 = filterOf(rows, { keyword: 'z'.repeat(SB_LIMITS.keywordMax + 5) });
  assert.equal(f4.truncated, true);
});
test('R29-SB1 A5：分页夹回、统计恒出四行', () => {
  const list = [1, 2, 3, 4, 5, 6, 7];
  const s1 = sliceOf(list, 99, 3);
  assert.equal(s1.page, 3);
  assert.equal(s1.pages, 3);
  assert.equal(s1.hasNext, false);
  assert.equal(s1.items.length, 1);
  const g = groupOf(rowsOf(collectOf(BAD)));
  assert.equal(g.total, 4);
  assert.equal(g.bySource.length, 4);
  assert.equal(g.bySource.find((x) => x.source === 'tone').count, 0);
});
test('R29-SB1 A6：导出写明筛选条件，没读数必须 ok=false', () => {
  const ex = exportOf(collectOf(BAD), { keyword: '重名' });
  assert.equal(ex.ok, true);
  assert.ok(ex.text.indexOf('关键词=重名') >= 0);
  assert.equal(ex.json.totals.problems, 4);
  assert.equal(ex.json.totals.present, 3);
  assert.equal(exportOf(null, {}).ok, false);
});
test('R29-SB1 A7：面自检全绿且至少 20 条', () => {
  const r = selfCheck();
  assert.deepEqual(r.problems, []);
  assert.ok(r.checks >= 20);
  assert.equal(SB_DEFAULTS.size, 6);
});
test('R29-SB1 A8：app 真调四条曾死着的方法', () => {
  for (const name of ['spanLabelOf', 'toneLabelOf', 'guardLabelOf', 'capsuleCount']) {
    assert.ok(APP_SRC.indexOf(name) >= 0, '缺调用：' + name);
  }
  assert.ok(APP_SRC.indexOf('sbPassProbes()') >= 0);
  assert.ok(APP_SRC.indexOf('sbPassReadings(raw)') >= 0);
  assert.ok(APP_SRC.indexOf('exportSbPass(raw)') >= 0);
  assert.ok(APP_SRC.indexOf('sbPassStanding()') >= 0);
  assert.ok(APP_SRC.indexOf("from './sb-face.js'") >= 0);
});
test('R29-SB1 A9：view 真摆出第二遍卡，按钮接到 app 出口', () => {
  assert.ok(VIEW_SRC.indexOf('this._sbPassHtml()') >= 0);
  assert.ok(VIEW_SRC.indexOf('_sbPassAct(act)') >= 0);
  assert.ok(VIEW_SRC.indexOf('data-sbp') >= 0);
  for (const hit of [
    'data-sbp="apply"', 'data-sbp="clear"', 'data-sbp="export"',
    'data-sbp="prev"', 'data-sbp="next"', 'data-sbp-in="kw"', 'data-sbp-in="source"',
  ]) {
    assert.ok(VIEW_SRC.indexOf(hit) >= 0, '缺按钮：' + hit);
  }
  assert.ok(VIEW_SRC.indexOf('app.sbPassReadings') >= 0);
  assert.ok(VIEW_SRC.indexOf('app.exportSbPass') >= 0);
  assert.ok(VIEW_SRC.indexOf('app.sbPassStanding') >= 0);
});
test('R29-SB1 A10：样式落在 sourcebook.css 面内', () => {
  assert.ok(CSS_SRC.indexOf('.sbr-pass-receipt') >= 0);
  assert.ok(CSS_SRC.indexOf('.sbr-pass-sources') >= 0);
  assert.ok(CSS_SRC.indexOf('.sbr-pass-item') >= 0);
});
