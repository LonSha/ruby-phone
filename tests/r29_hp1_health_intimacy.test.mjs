/* ============================================================
 * tests/r29_hp1_health_intimacy.test.mjs — R29-HP1「健康：亲密记录 / 父源登记 / 手环 / 提示词」
 * ------------------------------------------------------------
 * 只证明「面 + 接线」成对：四源读数归一、三态不塌、筛/分页/导出可核，
 * 且 app 真调那七条曾死着的方法、view 真摆出第二遍卡。
 * 不证明真机观感，也不替代真宿主取证。
 * ============================================================ */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  HP_SOURCES, HP_DEFAULTS, HP_LIMITS,
  collectOf, rowsOf, filterOf, groupOf, sliceOf, receiptOf, exportOf, selfCheck,
} from '../apps/health/hp-face.js';
const APP_SRC = fs.readFileSync(new URL('../apps/health/health-app.js', import.meta.url), 'utf8');
const VIEW_SRC = fs.readFileSync(new URL('../apps/health/health-view.js', import.meta.url), 'utf8');
const CSS_SRC = fs.readFileSync(new URL('../apps/health/health.v3.css', import.meta.url), 'utf8');
const CLEAN = {
  intimacy: { problems: [], checked: 2, partners: 1 },
  sires: { problems: [], checked: 3, sires: 0 },
  wearable: { problems: [], checked: 3, alerts: 1 },
  prompt: { problems: [], checked: 1, chars: 6 },
};
const BAD = {
  intimacy: { problems: ['亲密记录没有计数（count）'], checked: 2, partners: 1 },
  sires: null,
  wearable: { problems: ['心率 148 没触发高心率告警', '手环提示词里读不到心率行'], checked: 3, alerts: 1 },
  prompt: { problems: [], checked: 1, chars: 6 },
};
test('R29-HP1 A1：四源齐全且顺序固定', () => {
  assert.equal(HP_SOURCES.length, 4);
  assert.deepEqual(HP_SOURCES.map((s) => s.id), ['intimacy', 'sires', 'wearable', 'prompt']);
  const c = collectOf(CLEAN);
  assert.equal(c.presentCount, 4);
  assert.equal(c.problemCount, 0);
  assert.equal(c.total, 17);
});
test('R29-HP1 A2：没取到读数不是没有问题（三态不塌）', () => {
  const none = collectOf(null);
  assert.equal(none.presentCount, 0);
  assert.equal(none.missing.length, 4);
  const rNone = receiptOf(none);
  assert.equal(rNone.state, 'unreadable');
  assert.notEqual(rNone.line, receiptOf(collectOf(CLEAN)).line);
  const weird = collectOf({ intimacy: {}, sires: null, wearable: { problems: 'nope' }, prompt: undefined });
  assert.equal(weird.presentCount, 0);
  assert.equal(weird.byId.intimacy.problemCount, null);
});
test('R29-HP1 A3：问题一条不吞、缺席源点名', () => {
  const c = collectOf(BAD);
  assert.equal(c.problemCount, 3);
  assert.deepEqual(c.missing, ['sires']);
  assert.equal(c.byId.sires.problemCount, null);
  const rows = rowsOf(c);
  assert.deepEqual(rows.map((r) => r.source), ['intimacy', 'wearable', 'wearable']);
  assert.equal(receiptOf(c).state, 'problems');
});
test('R29-HP1 A4：未知来源进 rejected，关键词真筛', () => {
  const rows = rowsOf(collectOf(BAD));
  const f = filterOf(rows, { source: 'siresX' });
  assert.equal(f.rejected.length, 1);
  assert.equal(f.rows.length, 3);
  const f2 = filterOf(rows, { source: 'wearable' });
  assert.equal(f2.rows.length, 2);
  const f3 = filterOf(rows, { keyword: '心率' });
  assert.equal(f3.rows.length, 2);
  const f4 = filterOf(rows, { keyword: 'z'.repeat(HP_LIMITS.keywordMax + 5) });
  assert.equal(f4.truncated, true);
});
test('R29-HP1 A5：分页夹回、统计恒出四行', () => {
  const list = [1, 2, 3, 4, 5, 6, 7];
  const s1 = sliceOf(list, 99, 3);
  assert.equal(s1.page, 3);
  assert.equal(s1.pages, 3);
  assert.equal(s1.hasNext, false);
  assert.equal(s1.items.length, 1);
  const rows = rowsOf(collectOf(BAD));
  const g = groupOf(rows);
  assert.equal(g.total, 3);
  assert.equal(g.bySource.length, 4);
  assert.equal(g.bySource.find((x) => x.source === 'sires').count, 0);
});
test('R29-HP1 A6：导出写明筛选条件，没读数必须 ok=false', () => {
  const ex = exportOf(collectOf(BAD), { keyword: '心率' });
  assert.equal(ex.ok, true);
  assert.ok(ex.text.indexOf('关键词=心率') >= 0);
  assert.equal(ex.json.totals.problems, 3);
  assert.equal(ex.json.totals.present, 3);
  assert.equal(exportOf(null, {}).ok, false);
});
test('R29-HP1 A7：面自检全绿且至少 20 条', () => {
  const r = selfCheck();
  assert.deepEqual(r.problems, []);
  assert.ok(r.checks >= 20);
  assert.equal(HP_DEFAULTS.size, 6);
});
test('R29-HP1 A8：app 真调七条曾死着的方法（读 + 写）', () => {
  for (const name of [
    'recordIntimacy', 'upsertSire', 'deleteSire', 'getIntimacyPrompt',
    'updateHeartRate', 'recordSleepSession', 'formatWearablePrompt',
  ]) {
    assert.ok(APP_SRC.indexOf(name) >= 0, '缺调用：' + name);
  }
  assert.ok(APP_SRC.indexOf('hpPassProbes()') >= 0);
  assert.ok(APP_SRC.indexOf('hpPassReadings(raw)') >= 0);
  assert.ok(APP_SRC.indexOf('exportHpPass(raw)') >= 0);
  assert.ok(APP_SRC.indexOf('hpPassStanding()') >= 0);
  assert.ok(APP_SRC.indexOf('SmartWearableBiometricInterop') >= 0);
});
test('R29-HP1 A9：view 真摆出第二遍卡，按钮接到 app 出口', () => {
  assert.ok(VIEW_SRC.indexOf('body + this._hpPassHtml()') >= 0);
  assert.ok(VIEW_SRC.indexOf('_bindHpPassEvents(root)') >= 0);
  assert.ok(VIEW_SRC.indexOf('this._bindHpPassEvents(root);') >= 0);
  for (const id of [
    'hl-hp-kw', 'hl-hp-source', 'hl-hp-apply', 'hl-hp-clear', 'hl-hp-export',
    'hl-hp-prev', 'hl-hp-next', 'hl-hp-partner', 'hl-hp-sperm', 'hl-hp-intimacy',
    'hl-hp-sire-name', 'hl-hp-sire-q', 'hl-hp-sire-up', 'hl-hp-sire-del',
    'hl-hp-bpm', 'hl-hp-band-go',
  ]) {
    assert.ok(VIEW_SRC.indexOf(id) >= 0, '缺按钮：' + id);
  }
  assert.ok(VIEW_SRC.indexOf('app.hpPassReadings') >= 0);
  assert.ok(VIEW_SRC.indexOf('app.exportHpPass') >= 0);
  assert.ok(VIEW_SRC.indexOf('app.hpPassIntimacy') >= 0);
  assert.ok(VIEW_SRC.indexOf('app.hpPassUpsertSire') >= 0);
  assert.ok(VIEW_SRC.indexOf('app.hpPassDeleteSire') >= 0);
  assert.ok(VIEW_SRC.indexOf('app.hpPassBandHeartRate') >= 0);
  assert.ok(VIEW_SRC.indexOf('app.hpPassStanding') >= 0);
});
test('R29-HP1 A10：样式落在 health.v3.css 面内', () => {
  assert.ok(CSS_SRC.indexOf('.hl-hp-pass') >= 0);
  assert.ok(CSS_SRC.indexOf('.hl-hp-receipt') >= 0);
  assert.ok(CSS_SRC.indexOf('.hl-hp-sources') >= 0);
});
