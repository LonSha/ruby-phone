/* ============================================================
 * tests/r29_wn1_wangxiang_points.test.mjs
 *   R29-WN1「万象：积分账本 / 今日连击 / 成就断言 / 扣罚与兑换 / 直接领取」
 * ------------------------------------------------------------
 * 只证明「面 + 接线」成对：五源读数归一、三态不塌、筛/分页/导出可核，
 * 且 app 真调那六条曾死着的方法、view 真摆出第二遍卡。
 * 不证明真机观感，也不替代真宿主取证。
 * ============================================================ */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  WN_SOURCES, WN_DEFAULTS, WN_LIMITS,
  collectOf, rowsOf, filterOf, groupOf, sliceOf, receiptOf, exportOf, selfCheck,
} from '../apps/wangxiang/wn-face.js';
const APP_SRC = fs.readFileSync(new URL('../apps/wangxiang/wangxiang-app.js', import.meta.url), 'utf8');
const VIEW_SRC = fs.readFileSync(new URL('../apps/wangxiang/wangxiang-view.js', import.meta.url), 'utf8');
const CSS_SRC = fs.readFileSync(new URL('../apps/wangxiang/wangxiang.css', import.meta.url), 'utf8');
const CLEAN = {
  ledger: { problems: [], checked: 1, entries: 2, balance: 100 },
  daily: { problems: [], checked: 2, streak: 3 },
  achieve: { problems: [], checked: 1, defs: 4 },
  penalty: { problems: [], checked: 3, penalty: 0 },
  accept: { problems: [], checked: 1 },
};
const BAD = {
  ledger: { problems: ['积分账本没返回数组'], checked: 1, entries: 0, balance: 0 },
  daily: null,
  achieve: { problems: ['成就定义表读出来是空的'], checked: 1, defs: 0 },
  penalty: { problems: ['零余额账本居然扣了 5 分（扣罚应受余额约束）', '余额不够的兑换居然放行了'], checked: 3, penalty: 5 },
  accept: { problems: ['直接领取任务竟然同步成功了（本该被拒）'], checked: 1 },
};
test('R29-WN1 A1：五源齐全且顺序固定', () => {
  assert.equal(WN_SOURCES.length, 5);
  assert.deepEqual(WN_SOURCES.map((s) => s.id), ['ledger', 'daily', 'achieve', 'penalty', 'accept']);
  const c = collectOf(CLEAN);
  assert.equal(c.presentCount, 5);
  assert.equal(c.problemCount, 0);
  assert.equal(c.total, 117);
});
test('R29-WN1 A2：没取到读数不是没有问题（三态不塌）', () => {
  const none = collectOf(null);
  assert.equal(none.presentCount, 0);
  assert.equal(none.missing.length, 5);
  const rNone = receiptOf(none);
  assert.equal(rNone.state, 'unreadable');
  assert.notEqual(rNone.line, receiptOf(collectOf(CLEAN)).line);
  const weird = collectOf({ ledger: {}, daily: null, achieve: { problems: 'nope' }, penalty: undefined });
  assert.equal(weird.presentCount, 0);
  assert.equal(weird.byId.ledger.problemCount, null);
});
test('R29-WN1 A3：问题一条不吞、缺席源点名', () => {
  const c = collectOf(BAD);
  assert.equal(c.problemCount, 5);
  assert.deepEqual(c.missing, ['daily']);
  assert.equal(c.byId.daily.problemCount, null);
  const rows = rowsOf(c);
  assert.deepEqual(rows.map((r) => r.source), ['ledger', 'achieve', 'penalty', 'penalty', 'accept']);
  assert.equal(receiptOf(c).state, 'problems');
});
test('R29-WN1 A4：未知来源进 rejected，关键词真筛', () => {
  const rows = rowsOf(collectOf(BAD));
  const f = filterOf(rows, { source: 'dailyX' });
  assert.equal(f.rejected.length, 1);
  assert.equal(f.rows.length, 5);
  const f2 = filterOf(rows, { source: 'penalty' });
  assert.equal(f2.rows.length, 2);
  const f3 = filterOf(rows, { keyword: '余额约束' });
  assert.equal(f3.rows.length, 1);
  const f4 = filterOf(rows, { keyword: 'z'.repeat(WN_LIMITS.keywordMax + 5) });
  assert.equal(f4.truncated, true);
});
test('R29-WN1 A5：分页夹回、统计恒出五行', () => {
  const list = [1, 2, 3, 4, 5, 6, 7];
  const s1 = sliceOf(list, 99, 3);
  assert.equal(s1.page, 3);
  assert.equal(s1.pages, 3);
  assert.equal(s1.hasNext, false);
  assert.equal(s1.items.length, 1);
  const g = groupOf(rowsOf(collectOf(BAD)));
  assert.equal(g.total, 5);
  assert.equal(g.bySource.length, 5);
  assert.equal(g.bySource.find((x) => x.source === 'daily').count, 0);
});
test('R29-WN1 A6：导出写明筛选条件，没读数必须 ok=false', () => {
  const ex = exportOf(collectOf(BAD), { keyword: '扣罚' });
  assert.equal(ex.ok, true);
  assert.ok(ex.text.indexOf('关键词=扣罚') >= 0);
  assert.equal(ex.json.totals.problems, 5);
  assert.equal(ex.json.totals.present, 4);
  assert.equal(exportOf(null, {}).ok, false);
});
test('R29-WN1 A7：面自检全绿且至少 20 条', () => {
  const r = selfCheck();
  assert.deepEqual(r.problems, []);
  assert.ok(r.checks >= 20);
  assert.equal(WN_DEFAULTS.size, 6);
});
test('R29-WN1 A8：app 真调六条曾死着的方法（读 + 写）', () => {
  for (const name of ['getLedger', 'getDaily', 'getAchievementDefs', 'failTask', 'redeem', 'acceptTask']) {
    assert.ok(APP_SRC.indexOf(name) >= 0, '缺调用：' + name);
  }
  assert.ok(APP_SRC.indexOf('wnPassProbes()') >= 0);
  assert.ok(APP_SRC.indexOf('wnPassReadings(raw)') >= 0);
  assert.ok(APP_SRC.indexOf('exportWnPass(raw)') >= 0);
  assert.ok(APP_SRC.indexOf('wnPassStanding()') >= 0);
  assert.ok(APP_SRC.indexOf('wnPassRedeem(name, cost)') >= 0);
  assert.ok(APP_SRC.indexOf('wnPassFail(title)') >= 0);
  assert.ok(APP_SRC.indexOf('async wnPassAccept(taskId)') >= 0);
  assert.ok(APP_SRC.indexOf("from './wn-face.js'") >= 0);
});
test('R29-WN1 A9：view 真摆出第二遍卡，按钮接到 app 出口', () => {
  assert.ok(VIEW_SRC.indexOf('this._wnPassHtml()') >= 0);
  assert.ok(VIEW_SRC.indexOf('_bindWnPassEvents(root)') >= 0);
  assert.ok(VIEW_SRC.indexOf('this._bindWnPassEvents(root);') >= 0);
  for (const id of [
    'wn-pass-open', 'wn-pass-close', 'wn-pass-kw', 'wn-pass-source', 'wn-pass-apply',
    'wn-pass-clear', 'wn-pass-export', 'wn-pass-prev', 'wn-pass-next',
    'wn-pass-redeem-name', 'wn-pass-redeem-cost', 'wn-pass-redeem',
    'wn-pass-fail-title', 'wn-pass-fail', 'wn-pass-accept-id', 'wn-pass-accept',
  ]) {
    assert.ok(VIEW_SRC.indexOf(id) >= 0, '缺按钮：' + id);
  }
  assert.ok(VIEW_SRC.indexOf('app.wnPassReadings') >= 0);
  assert.ok(VIEW_SRC.indexOf('app.exportWnPass') >= 0);
  assert.ok(VIEW_SRC.indexOf('app.wnPassRedeem') >= 0);
  assert.ok(VIEW_SRC.indexOf('app.wnPassFail') >= 0);
  assert.ok(VIEW_SRC.indexOf('app.wnPassAccept') >= 0);
  assert.ok(VIEW_SRC.indexOf('app.wnPassStanding') >= 0);
});
test('R29-WN1 A10：样式落在 wangxiang.css 面内', () => {
  assert.ok(CSS_SRC.indexOf('.wangxiang-wn-receipt') >= 0);
  assert.ok(CSS_SRC.indexOf('.wangxiang-wn-sources') >= 0);
  assert.ok(CSS_SRC.indexOf('.wangxiang-wn-item') >= 0);
});
