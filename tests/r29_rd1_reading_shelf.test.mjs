/* ============================================================
 * tests/r29_rd1_reading_shelf.test.mjs — R29-RD1「阅读：年度两版 / 任务 / 专题夹 / 自检」
 * ------------------------------------------------------------
 * 只证明「面 + 接线」成对：四源读数归一、三态不塌、筛/分页/导出可核，
 * 且 app 真调那十二条曾死着的方法、view 真摆出第二遍卡。
 * 不证明真机观感，也不替代真宿主取证。
 * ============================================================ */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  SH_SOURCES, SH_DEFAULTS, SH_LIMITS,
  collectOf, rowsOf, filterOf, groupOf, sliceOf, receiptOf, exportOf, selfCheck,
} from '../apps/reading/shelf-face.js';
const APP_SRC = fs.readFileSync(new URL('../apps/reading/reading-app.js', import.meta.url), 'utf8');
const VIEW_SRC = fs.readFileSync(new URL('../apps/reading/reading-view.js', import.meta.url), 'utf8');
const CSS_SRC = fs.readFileSync(new URL('../apps/reading/reading.v4.css', import.meta.url), 'utf8');
const CLEAN = {
  annual: { problems: [], checked: 5 },
  tasks: { problems: [], checked: 3, indexBuilds: 2 },
  dossier: { problems: [], checked: 1, states: 3, refStates: 4 },
  selfcheck: { problems: [], checked: 0, states: 5, outlets: 4, limits: 3 },
};
const BAD = {
  annual: { problems: ['两版面不可用：unusable（plugin-absent）'], checked: 5 },
  tasks: null,
  dossier: { problems: ['专题夹自检：列名重复'], checked: 1, states: 3 },
  selfcheck: { problems: [], checked: 0 },
};
test('R29-RD1 A1：四源齐全且顺序固定', () => {
  assert.equal(SH_SOURCES.length, 4);
  assert.deepEqual(SH_SOURCES.map((s) => s.id), ['annual', 'tasks', 'dossier', 'selfcheck']);
  const c = collectOf(CLEAN);
  assert.equal(c.presentCount, 4);
  assert.equal(c.problemCount, 0);
  assert.equal(c.total, 30);
});
test('R29-RD1 A2：没取到读数不是没有问题（三态不塌）', () => {
  const none = collectOf(null);
  assert.equal(none.presentCount, 0);
  assert.equal(none.missing.length, 4);
  const rNone = receiptOf(none);
  assert.equal(rNone.state, 'unreadable');
  assert.notEqual(rNone.line, receiptOf(collectOf(CLEAN)).line);
  const weird = collectOf({ annual: {}, tasks: null, dossier: { problems: 'nope' }, selfcheck: undefined });
  assert.equal(weird.presentCount, 0);
  assert.equal(weird.byId.annual.problemCount, null);
});
test('R29-RD1 A3：问题一条不吞、缺席源点名', () => {
  const c = collectOf(BAD);
  assert.equal(c.problemCount, 2);
  assert.deepEqual(c.missing, ['tasks']);
  assert.equal(c.byId.tasks.problemCount, null);
  const rows = rowsOf(c);
  assert.deepEqual(rows.map((r) => r.source), ['annual', 'dossier']);
  assert.equal(receiptOf(c).state, 'problems');
});
test('R29-RD1 A4：未知来源进 rejected，关键词真筛', () => {
  const rows = rowsOf(collectOf(BAD));
  const f = filterOf(rows, { source: 'tasksX' });
  assert.equal(f.rejected.length, 1);
  assert.equal(f.rows.length, 2);
  const f2 = filterOf(rows, { source: 'dossier' });
  assert.equal(f2.rows.length, 1);
  const f3 = filterOf(rows, { keyword: '专题夹' });
  assert.equal(f3.rows.length, 1);
  const f4 = filterOf(rows, { keyword: 'z'.repeat(SH_LIMITS.keywordMax + 5) });
  assert.equal(f4.truncated, true);
});
test('R29-RD1 A5：分页夹回、统计恒出四行', () => {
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
  assert.equal(g.bySource.find((x) => x.source === 'tasks').count, 0);
});
test('R29-RD1 A6：导出写明筛选条件，没读数必须 ok=false', () => {
  const ex = exportOf(collectOf(BAD), { keyword: '专题夹' });
  assert.equal(ex.ok, true);
  assert.ok(ex.text.indexOf('关键词=专题夹') >= 0);
  assert.equal(ex.json.totals.problems, 2);
  assert.equal(exportOf(null, {}).ok, false);
});
test('R29-RD1 A7：面自检全绿且至少 20 条', () => {
  const r = selfCheck();
  assert.deepEqual(r.problems, []);
  assert.ok(r.checks >= 20);
  assert.equal(SH_DEFAULTS.size, 6);
});
test('R29-RD1 A8：app 真调十二条曾死着的方法（读 + 写）', () => {
  for (const name of [
    'annualTwoVersions', 'annualVersionsLine', 'annualCover', 'annualToc',
    'annualCompose', 'annualSelfCheck', 'currentFindTask', 'indexBuildCount',
    'currentAnchorTask', 'topicDossierSelfCheck', 'dossierToggle',
  ]) {
    assert.ok(APP_SRC.indexOf(name) >= 0, '缺调用：' + name);
  }
  assert.ok(APP_SRC.indexOf('shelfPassProbes()') >= 0);
  assert.ok(APP_SRC.indexOf('shelfPassReadings(raw)') >= 0);
  assert.ok(APP_SRC.indexOf('exportShelfPass(raw)') >= 0);
});
test('R29-RD1 A9：view 真摆出第二遍卡，按钮接到 app 出口', () => {
  assert.ok(VIEW_SRC.indexOf('${this._shelfPassHtml()}') >= 0);
  assert.ok(VIEW_SRC.indexOf('_bindShelfPassEvents(root)') >= 0);
  for (const id of [
    'rd-sp-kw', 'rd-sp-apply', 'rd-sp-clear', 'rd-sp-export',
    'rd-sp-prev', 'rd-sp-next', 'rd-sp-stale',
    'rd-sp-ref', 'rd-sp-pin', 'rd-sp-unpin',
  ]) {
    assert.ok(VIEW_SRC.indexOf(id) >= 0, '缺按钮：' + id);
  }
  assert.ok(VIEW_SRC.indexOf('app.shelfPassReadings') >= 0);
  assert.ok(VIEW_SRC.indexOf('app.exportShelfPass') >= 0);
  assert.ok(VIEW_SRC.indexOf('checkAnnualStale(') >= 0);
  assert.ok(VIEW_SRC.indexOf('app.shelfPassToggle') >= 0);
});
test('R29-RD1 A10：样式落在 reading.v4 面内', () => {
  assert.ok(CSS_SRC.indexOf('.rd-sp-card') >= 0);
  assert.ok(CSS_SRC.indexOf('.rd-sp-sources') >= 0);
});
