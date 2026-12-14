/* ============================================================
 * tests/r29_td1_traveldesk_trip.test.mjs
 *   R29-TD1「旅行记账：网约车行程（创建 / 推进 / 偏航告警 / 提示词）」
 * ------------------------------------------------------------
 * 只证明「面 + 接线」成对：四源读数归一、三态不塌、筛/分页/导出可核，
 * 且 app 真调那四条曾死着的方法、view 真摆出第二遍卡。
 * 不证明真机观感，也不替代真宿主取证。
 * ============================================================ */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  TD_SOURCES, TD_DEFAULTS, TD_LIMITS,
  collectOf, rowsOf, filterOf, groupOf, sliceOf, receiptOf, exportOf, selfCheck,
} from '../apps/traveldesk/td-face.js';
const APP_SRC = fs.readFileSync(new URL('../apps/traveldesk/traveldesk-app.js', import.meta.url), 'utf8');
const VIEW_SRC = fs.readFileSync(new URL('../apps/traveldesk/traveldesk-view.js', import.meta.url), 'utf8');
const CSS_SRC = fs.readFileSync(new URL('../apps/traveldesk/traveldesk.v4.css', import.meta.url), 'utf8');
const CLEAN = {
  create: { problems: [], checked: 4, trips: 1 },
  advance: { problems: [], checked: 4, steps: 3 },
  deviate: { problems: [], checked: 2, alerts: 1 },
  prompt: { problems: [], checked: 3, chars: 9 },
};
const BAD = {
  create: { problems: ['新行程状态不是接驾中'], checked: 4, trips: 1 },
  advance: null,
  deviate: { problems: ['偏航告警没打上标记', '没行程时偏航告警竟然造出了行程'], checked: 2, alerts: 0 },
  prompt: { problems: ['偏航后提示词里没有告警行'], checked: 3, chars: 9 },
};
test('R29-TD1 A1：四源齐全且顺序固定', () => {
  assert.equal(TD_SOURCES.length, 4);
  assert.deepEqual(TD_SOURCES.map((s) => s.id), ['create', 'advance', 'deviate', 'prompt']);
  const c = collectOf(CLEAN);
  assert.equal(c.presentCount, 4);
  assert.equal(c.problemCount, 0);
  assert.equal(c.total, 27);
});
test('R29-TD1 A2：没取到读数不是没有问题（三态不塌）', () => {
  const none = collectOf(null);
  assert.equal(none.presentCount, 0);
  assert.equal(none.missing.length, 4);
  const rNone = receiptOf(none);
  assert.equal(rNone.state, 'unreadable');
  assert.notEqual(rNone.line, receiptOf(collectOf(CLEAN)).line);
  const weird = collectOf({ create: {}, advance: null, deviate: { problems: 'nope' }, prompt: undefined });
  assert.equal(weird.presentCount, 0);
  assert.equal(weird.byId.create.problemCount, null);
});
test('R29-TD1 A3：问题一条不吞、缺席源点名', () => {
  const c = collectOf(BAD);
  assert.equal(c.problemCount, 4);
  assert.deepEqual(c.missing, ['advance']);
  assert.equal(c.byId.advance.problemCount, null);
  const rows = rowsOf(c);
  assert.deepEqual(rows.map((r) => r.source), ['create', 'deviate', 'deviate', 'prompt']);
  assert.equal(receiptOf(c).state, 'problems');
});
test('R29-TD1 A4：未知来源进 rejected，关键词真筛', () => {
  const rows = rowsOf(collectOf(BAD));
  const f = filterOf(rows, { source: 'deviateX' });
  assert.equal(f.rejected.length, 1);
  assert.equal(f.rows.length, 4);
  const f2 = filterOf(rows, { source: 'deviate' });
  assert.equal(f2.rows.length, 2);
  const f3 = filterOf(rows, { keyword: '没打上' });
  assert.equal(f3.rows.length, 1);
  const f4 = filterOf(rows, { keyword: 'z'.repeat(TD_LIMITS.keywordMax + 5) });
  assert.equal(f4.truncated, true);
});
test('R29-TD1 A5：分页夹回、统计恒出四行', () => {
  const list = [1, 2, 3, 4, 5, 6, 7];
  const s1 = sliceOf(list, 99, 3);
  assert.equal(s1.page, 3);
  assert.equal(s1.pages, 3);
  assert.equal(s1.hasNext, false);
  assert.equal(s1.items.length, 1);
  const g = groupOf(rowsOf(collectOf(BAD)));
  assert.equal(g.total, 4);
  assert.equal(g.bySource.length, 4);
  assert.equal(g.bySource.find((x) => x.source === 'advance').count, 0);
});
test('R29-TD1 A6：导出写明筛选条件，没读数必须 ok=false', () => {
  const ex = exportOf(collectOf(BAD), { keyword: '没打上' });
  assert.equal(ex.ok, true);
  assert.ok(ex.text.indexOf('关键词=没打上') >= 0);
  assert.equal(ex.json.totals.problems, 4);
  assert.equal(ex.json.totals.present, 3);
  assert.equal(exportOf(null, {}).ok, false);
});
test('R29-TD1 A7：面自检全绿且至少 20 条', () => {
  const r = selfCheck();
  assert.deepEqual(r.problems, []);
  assert.ok(r.checks >= 20);
  assert.equal(TD_DEFAULTS.size, 6);
});
test('R29-TD1 A8：app 真调四条曾死着的方法', () => {
  for (const name of ['createTrip', 'advanceTripStep', 'triggerDeviationAlert', 'formatTripPrompt']) {
    assert.ok(APP_SRC.indexOf(name) >= 0, '缺调用：' + name);
  }
  assert.ok(APP_SRC.indexOf('tdPassProbes()') >= 0);
  assert.ok(APP_SRC.indexOf('tdPassReadings(raw)') >= 0);
  assert.ok(APP_SRC.indexOf('exportTdPass(raw)') >= 0);
  assert.ok(APP_SRC.indexOf('tdPassStanding()') >= 0);
  assert.ok(APP_SRC.indexOf("from './td-face.js'") >= 0);
});
test('R29-TD1 A9：view 真摆出第二遍卡，按钮接到 app 出口', () => {
  assert.ok(VIEW_SRC.indexOf('this._tdPassHtml()') >= 0);
  assert.ok(VIEW_SRC.indexOf('_tdPassAct(act)') >= 0);
  for (const hit of [
    'data-act="td-pass-apply"', 'data-act="td-pass-clear"', 'data-act="td-pass-export"',
    'data-act="td-pass-prev"', 'data-act="td-pass-next"', 'data-act="td-pass-create"',
    'data-act="td-pass-advance"', 'data-act="td-pass-deviate"',
    'data-tdpass-in="kw"', 'data-tdpass-in="source"', 'data-tdpass-in="pickup"', 'data-tdpass-in="dropoff"',
  ]) {
    assert.ok(VIEW_SRC.indexOf(hit) >= 0, '缺按钮：' + hit);
  }
  assert.ok(VIEW_SRC.indexOf('app.tdPassReadings') >= 0);
  assert.ok(VIEW_SRC.indexOf('app.exportTdPass') >= 0);
  assert.ok(VIEW_SRC.indexOf('app.tdPassStanding') >= 0);
  assert.ok(VIEW_SRC.indexOf('app.tdPassCreate') >= 0);
  assert.ok(VIEW_SRC.indexOf('app.tdPassAdvance') >= 0);
  assert.ok(VIEW_SRC.indexOf('app.tdPassDeviate') >= 0);
});
test('R29-TD1 A10：样式落在 traveldesk.v4.css 面内', () => {
  assert.ok(CSS_SRC.indexOf('.tv-pass-receipt') >= 0);
  assert.ok(CSS_SRC.indexOf('.tv-pass-sources') >= 0);
  assert.ok(CSS_SRC.indexOf('.tv-pass-item') >= 0);
});
