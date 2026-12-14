/* ============================================================
 * tests/r29_cd1_calendar_recurrence.test.mjs — R29-CD1「日历：周期 / 交接 / 空档 / 承诺」
 * ------------------------------------------------------------
 * 只证明「面 + 接线」成对：四源读数归一、三态不塌、筛/分页/导出可核，
 * 且 app 真调那十条曾死着的方法、view 真摆出第二遍卡。
 * 不证明真机观感，也不替代真宿主取证。
 * ============================================================ */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  CR_SOURCES, CR_DEFAULTS, CR_LIMITS,
  collectOf, rowsOf, filterOf, groupOf, sliceOf, receiptOf, exportOf, selfCheck,
} from '../apps/calendar/rec-face.js';
const APP_SRC = fs.readFileSync(new URL('../apps/calendar/calendar-app.js', import.meta.url), 'utf8');
const VIEW_SRC = fs.readFileSync(new URL('../apps/calendar/calendar-view.js', import.meta.url), 'utf8');
const CSS_SRC = fs.readFileSync(new URL('../apps/calendar/calendar.css', import.meta.url), 'utf8');
const CLEAN = {
  recurrence: { problems: [], checked: 2 },
  handoff: { problems: [], checked: 2, calendarStates: 4 },
  slots: { problems: [], checked: 1, weekly: 2 },
  commitments: { problems: [], checked: 2 },
};
const BAD = {
  recurrence: { problems: ['第 1 条：每周重复没写星期'], checked: 2 },
  handoff: null,
  slots: { problems: ['共同空档没返回对象'], checked: 1, weekly: 0 },
  commitments: { problems: [], checked: 2 },
};
test('R29-CD1 A1：四源齐全且顺序固定', () => {
  assert.equal(CR_SOURCES.length, 4);
  assert.deepEqual(CR_SOURCES.map((s) => s.id), ['recurrence', 'handoff', 'slots', 'commitments']);
  const c = collectOf(CLEAN);
  assert.equal(c.presentCount, 4);
  assert.equal(c.problemCount, 0);
  assert.equal(c.total, 13);
});
test('R29-CD1 A2：没取到读数不是没有问题（三态不塌）', () => {
  const none = collectOf(null);
  assert.equal(none.presentCount, 0);
  assert.equal(none.missing.length, 4);
  const rNone = receiptOf(none);
  assert.equal(rNone.state, 'unreadable');
  assert.notEqual(rNone.line, receiptOf(collectOf(CLEAN)).line);
  const weird = collectOf({ recurrence: {}, handoff: null, slots: { problems: 'nope' }, commitments: undefined });
  assert.equal(weird.presentCount, 0);
  assert.equal(weird.byId.recurrence.problemCount, null);
});
test('R29-CD1 A3：问题一条不吞、缺席源点名', () => {
  const c = collectOf(BAD);
  assert.equal(c.problemCount, 2);
  assert.deepEqual(c.missing, ['handoff']);
  assert.equal(c.byId.handoff.problemCount, null);
  const rows = rowsOf(c);
  assert.deepEqual(rows.map((r) => r.source), ['recurrence', 'slots']);
  assert.equal(receiptOf(c).state, 'problems');
});
test('R29-CD1 A4：未知来源进 rejected，关键词真筛', () => {
  const rows = rowsOf(collectOf(BAD));
  const f = filterOf(rows, { source: 'handoffX' });
  assert.equal(f.rejected.length, 1);
  assert.equal(f.rows.length, 2);
  const f2 = filterOf(rows, { source: 'slots' });
  assert.equal(f2.rows.length, 1);
  const f3 = filterOf(rows, { keyword: '星期' });
  assert.equal(f3.rows.length, 1);
  const f4 = filterOf(rows, { keyword: 'z'.repeat(CR_LIMITS.keywordMax + 5) });
  assert.equal(f4.truncated, true);
});
test('R29-CD1 A5：分页夹回、统计恒出四行', () => {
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
  assert.equal(g.bySource.find((x) => x.source === 'handoff').count, 0);
});
test('R29-CD1 A6：导出写明筛选条件，没读数必须 ok=false', () => {
  const ex = exportOf(collectOf(BAD), { keyword: '星期' });
  assert.equal(ex.ok, true);
  assert.ok(ex.text.indexOf('关键词=星期') >= 0);
  assert.equal(ex.json.totals.problems, 2);
  assert.equal(exportOf(null, {}).ok, false);
});
test('R29-CD1 A7：面自检全绿且至少 20 条', () => {
  const r = selfCheck();
  assert.deepEqual(r.problems, []);
  assert.ok(r.checks >= 20);
  assert.equal(CR_DEFAULTS.size, 6);
});
test('R29-CD1 A8：app 真调十条曾死着的方法（读 + 写）', () => {
  for (const name of [
    'recurrenceContractSelfCheck', 'voteHandoffSelfCheck', 'voteHandoffStateIds',
    'voteHandoffStateLabel', 'isWeeklyMonthly', 'commonSlots',
    'commitmentSummary', 'commitmentPlaybook', 'togglePinned', 'advanceCommitmentStep',
  ]) {
    assert.ok(APP_SRC.indexOf(name) >= 0, '缺调用：' + name);
  }
  assert.ok(APP_SRC.indexOf('recPassProbes()') >= 0);
  assert.ok(APP_SRC.indexOf('recPassReadings(raw)') >= 0);
  assert.ok(APP_SRC.indexOf('exportRecPass(raw)') >= 0);
});
test('R29-CD1 A9：view 真摆出第二遍卡，按钮接到 app 出口', () => {
  assert.ok(VIEW_SRC.indexOf('${this._recPassHtml()}') >= 0);
  assert.ok(VIEW_SRC.indexOf('_bindRecPassEvents(root)') >= 0);
  for (const id of [
    'yzp-recpass-kw', 'yzp-recpass-apply', 'yzp-recpass-clear', 'yzp-recpass-export',
    'yzp-recpass-prev', 'yzp-recpass-next', 'yzp-recpass-month-prev', 'yzp-recpass-month-next',
    'yzp-recpass-pin', 'yzp-recpass-commit', 'yzp-recpass-step', 'yzp-recpass-step-go',
  ]) {
    assert.ok(VIEW_SRC.indexOf(id) >= 0, '缺按钮：' + id);
  }
  assert.ok(VIEW_SRC.indexOf('app.recPassReadings') >= 0);
  assert.ok(VIEW_SRC.indexOf('app.exportRecPass') >= 0);
  assert.ok(VIEW_SRC.indexOf('app.recPassAdvanceStep') >= 0);
  assert.ok(VIEW_SRC.indexOf('app.recPassTogglePin') >= 0);
});
test('R29-CD1 A10：样式落在 calendar.css 面内', () => {
  assert.ok(CSS_SRC.indexOf('.yzp-recpass-receipt') >= 0);
  assert.ok(CSS_SRC.indexOf('.yzp-recpass-sources') >= 0);
});
