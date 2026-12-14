/* ============================================================
 * tests/r29_sh1_shop_delivery.test.mjs
 *   R29-SH1「商城：外卖履约（建单 / 推进 / 配送提示词 / 预设分类）」
 * ------------------------------------------------------------
 * 只证明「面 + 接线」成对：四源读数归一、三态不塌、筛/分页/导出可核，
 * 且 app 真调那四条曾死着的方法、view 真摆出第二遍卡。
 * 不证明真机观感，也不替代真宿主取证。
 * ============================================================ */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  SH_SOURCES, SH_DEFAULTS, SH_LIMITS,
  collectOf, rowsOf, filterOf, groupOf, sliceOf, receiptOf, exportOf, selfCheck,
} from '../apps/shop/sh-face.js';
const APP_SRC = fs.readFileSync(new URL('../apps/shop/shop-app.js', import.meta.url), 'utf8');
const VIEW_SRC = fs.readFileSync(new URL('../apps/shop/shop-view.js', import.meta.url), 'utf8');
const CSS_SRC = fs.readFileSync(new URL('../apps/shop/shop.v4.css', import.meta.url), 'utf8');
const CLEAN = {
  order: { problems: [], checked: 4, orders: 1 },
  advance: { problems: [], checked: 4, steps: 3 },
  prompt: { problems: [], checked: 4, chars: 9 },
  preset: { problems: [], checked: 4, cats: 5 },
};
const BAD = {
  order: { problems: ['新单状态不是商家备餐中'], checked: 4, orders: 1 },
  advance: null,
  prompt: { problems: ['提示词里没有标题行', '送达后提示词里没标已送达'], checked: 4, chars: 9 },
  preset: { problems: [], checked: 4, cats: 5 },
};
test('R29-SH1 A1：四源齐全且顺序固定', () => {
  assert.equal(SH_SOURCES.length, 4);
  assert.deepEqual(SH_SOURCES.map((s) => s.id), ['order', 'advance', 'prompt', 'preset']);
  const c = collectOf(CLEAN);
  assert.equal(c.presentCount, 4);
  assert.equal(c.problemCount, 0);
  assert.equal(c.total, 34);
});
test('R29-SH1 A2：没取到读数不是没有问题（三态不塌）', () => {
  const none = collectOf(null);
  assert.equal(none.presentCount, 0);
  assert.equal(none.missing.length, 4);
  const rNone = receiptOf(none);
  assert.equal(rNone.state, 'unreadable');
  assert.notEqual(rNone.line, receiptOf(collectOf(CLEAN)).line);
  const weird = collectOf({ order: {}, advance: null, prompt: { problems: 'nope' }, preset: undefined });
  assert.equal(weird.presentCount, 0);
  assert.equal(weird.byId.order.problemCount, null);
});
test('R29-SH1 A3：问题一条不吞、缺席源点名', () => {
  const c = collectOf(BAD);
  assert.equal(c.problemCount, 3);
  assert.deepEqual(c.missing, ['advance']);
  assert.equal(c.byId.advance.problemCount, null);
  const rows = rowsOf(c);
  assert.deepEqual(rows.map((r) => r.source), ['order', 'prompt', 'prompt']);
  assert.equal(receiptOf(c).state, 'problems');
});
test('R29-SH1 A4：未知来源进 rejected，关键词真筛', () => {
  const rows = rowsOf(collectOf(BAD));
  const f = filterOf(rows, { source: 'advanceX' });
  assert.equal(f.rejected.length, 1);
  assert.equal(f.rows.length, 3);
  const f2 = filterOf(rows, { source: 'prompt' });
  assert.equal(f2.rows.length, 2);
  const f3 = filterOf(rows, { keyword: '送达后' });
  assert.equal(f3.rows.length, 1);
  const f4 = filterOf(rows, { keyword: 'z'.repeat(SH_LIMITS.keywordMax + 5) });
  assert.equal(f4.truncated, true);
});
test('R29-SH1 A5：分页夹回、统计恒出四行', () => {
  const list = [1, 2, 3, 4, 5, 6, 7];
  const s1 = sliceOf(list, 99, 3);
  assert.equal(s1.page, 3);
  assert.equal(s1.pages, 3);
  assert.equal(s1.hasNext, false);
  assert.equal(s1.items.length, 1);
  const g = groupOf(rowsOf(collectOf(BAD)));
  assert.equal(g.total, 3);
  assert.equal(g.bySource.length, 4);
  assert.equal(g.bySource.find((x) => x.source === 'advance').count, 0);
});
test('R29-SH1 A6：导出写明筛选条件，没读数必须 ok=false', () => {
  const ex = exportOf(collectOf(BAD), { keyword: '送达后' });
  assert.equal(ex.ok, true);
  assert.ok(ex.text.indexOf('关键词=送达后') >= 0);
  assert.equal(ex.json.totals.problems, 3);
  assert.equal(ex.json.totals.present, 3);
  assert.equal(exportOf(null, {}).ok, false);
});
test('R29-SH1 A7：面自检全绿且至少 20 条', () => {
  const r = selfCheck();
  assert.deepEqual(r.problems, []);
  assert.ok(r.checks >= 20);
  assert.equal(SH_DEFAULTS.size, 6);
});
test('R29-SH1 A8：app 真调四条曾死着的方法', () => {
  for (const name of ['createOrder', 'advanceDeliveryStep', 'formatDeliveryPrompt', 'presetCategories']) {
    assert.ok(APP_SRC.indexOf(name) >= 0, '缺调用：' + name);
  }
  assert.ok(APP_SRC.indexOf('shPassProbes()') >= 0);
  assert.ok(APP_SRC.indexOf('shPassReadings(raw)') >= 0);
  assert.ok(APP_SRC.indexOf('exportShPass(raw)') >= 0);
  assert.ok(APP_SRC.indexOf('shPassStanding()') >= 0);
  assert.ok(APP_SRC.indexOf("from './sh-face.js'") >= 0);
});
test('R29-SH1 A9：view 真摆出第二遍卡，按钮接到 app 出口', () => {
  assert.ok(VIEW_SRC.indexOf('this._shPassHtml()') >= 0);
  assert.ok(VIEW_SRC.indexOf('_shPassAct(act, hit)') >= 0);
  for (const hit of [
    'data-act="shp-pass-apply"', 'data-act="shp-pass-clear"', 'data-act="shp-pass-export"',
    'data-act="shp-pass-prev"', 'data-act="shp-pass-next"', 'data-act="shp-pass-create"',
    'data-act="shp-pass-advance"',
    'data-shp-in="kw"', 'data-shp-in="source"', 'data-shp-in="store"', 'data-shp-in="items"', 'data-shp-in="address"',
  ]) {
    assert.ok(VIEW_SRC.indexOf(hit) >= 0, '缺按钮：' + hit);
  }
  assert.ok(VIEW_SRC.indexOf('app.shPassReadings') >= 0);
  assert.ok(VIEW_SRC.indexOf('app.exportShPass') >= 0);
  assert.ok(VIEW_SRC.indexOf('app.shPassStanding') >= 0);
  assert.ok(VIEW_SRC.indexOf('app.shPassCreate') >= 0);
  assert.ok(VIEW_SRC.indexOf('app.shPassAdvance') >= 0);
});
test('R29-SH1 A10：样式落在 shop.v4.css 面内', () => {
  assert.ok(CSS_SRC.indexOf('.shp-pass-receipt') >= 0);
  assert.ok(CSS_SRC.indexOf('.shp-pass-sources') >= 0);
  assert.ok(CSS_SRC.indexOf('.shp-pass-item') >= 0);
});
