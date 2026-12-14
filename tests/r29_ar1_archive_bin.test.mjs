/* ============================================================
 * tests/r29_ar1_archive_bin.test.mjs — R29-AR1「归档台：整机快照 / 隔空快传 / 数字遗物」
 * ------------------------------------------------------------
 * 只证明「面 + 接线」成对：四条读数归一、三态不塌、筛/分页/导出可核，
 * 且 app 真调那五条曾死着的子系统方法、view 真摆出第二遍卡。
 * 不证明真机观感，也不替代真宿主取证。
 * ============================================================ */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  AB_SOURCES, AB_DEFAULTS, AB_LIMITS,
  collectOf, rowsOf, filterOf, groupOf, sliceOf, receiptOf, exportOf, selfCheck,
} from '../apps/archive/bin-face.js';
const APP_SRC = fs.readFileSync(new URL('../apps/archive/archive-app.js', import.meta.url), 'utf8');
const VIEW_SRC = fs.readFileSync(new URL('../apps/archive/archive-view.js', import.meta.url), 'utf8');
const CSS_SRC = fs.readFileSync(new URL('../apps/archive/archive.css', import.meta.url), 'utf8');
const CLEAN = {
  snapshot: { problems: [], checked: 1 },
  airdrop: { problems: [], checked: 1 },
  legacy: { problems: [], checked: 1 },
  cloudPrompt: { problems: [], checked: 1 },
};
const BAD = {
  snapshot: { problems: ['快照缺 diskState'], checked: 1 },
  airdrop: null,
  legacy: { problems: ['数字遗物封缄形态不对'], checked: 1 },
  cloudPrompt: { problems: [], checked: 1 },
};
test('R29-AR1 A1：四源齐全且顺序固定', () => {
  assert.equal(AB_SOURCES.length, 4);
  assert.deepEqual(AB_SOURCES.map((s) => s.id), ['snapshot', 'airdrop', 'legacy', 'cloudPrompt']);
  const c = collectOf(CLEAN);
  assert.equal(c.presentCount, 4);
  assert.equal(c.problemCount, 0);
  assert.equal(c.total, 4);
});
test('R29-AR1 A2：没取到读数不是没有问题（三态不塌）', () => {
  const none = collectOf(null);
  assert.equal(none.presentCount, 0);
  assert.equal(none.missing.length, 4);
  const rNone = receiptOf(none);
  assert.equal(rNone.state, 'unreadable');
  assert.notEqual(rNone.line, receiptOf(collectOf(CLEAN)).line);
  const weird = collectOf({ snapshot: {}, airdrop: null, legacy: { problems: 'nope' }, cloudPrompt: undefined });
  assert.equal(weird.presentCount, 0);
  assert.equal(weird.byId.snapshot.problemCount, null);
});
test('R29-AR1 A3：问题一条不吞、缺席源点名', () => {
  const c = collectOf(BAD);
  assert.equal(c.problemCount, 2);
  assert.deepEqual(c.missing, ['airdrop']);
  assert.equal(c.byId.airdrop.problemCount, null);
  const rows = rowsOf(c);
  assert.deepEqual(rows.map((r) => r.source), ['snapshot', 'legacy']);
  assert.equal(receiptOf(c).state, 'problems');
});
test('R29-AR1 A4：未知来源进 rejected，关键词真筛', () => {
  const rows = rowsOf(collectOf(BAD));
  const f = filterOf(rows, { source: 'airdropX' });
  assert.equal(f.rejected.length, 1);
  assert.equal(f.rows.length, 2);
  assert.equal(filterOf(rows, { source: 'legacy' }).rows.length, 1);
  assert.equal(filterOf(rows, { keyword: 'diskState' }).rows.length, 1);
  assert.equal(filterOf(rows, { keyword: 'x'.repeat(AB_LIMITS.keywordMax + 5) }).truncated, true);
});
test('R29-AR1 A5：分页夹回、统计恒出四行', () => {
  const s1 = sliceOf([1, 2, 3, 4, 5, 6, 7], 99, 3);
  assert.equal(s1.page, 3);
  assert.equal(s1.pages, 3);
  assert.equal(s1.hasNext, false);
  const g = groupOf(rowsOf(collectOf(BAD)));
  assert.equal(g.total, 2);
  assert.equal(g.bySource.length, 4);
  assert.equal(g.bySource.find((x) => x.source === 'airdrop').count, 0);
});
test('R29-AR1 A6：导出写明筛选条件，没读数必须 ok=false', () => {
  const ex = exportOf(collectOf(BAD), { keyword: 'diskState' });
  assert.equal(ex.ok, true);
  assert.ok(ex.text.indexOf('关键词=diskState') >= 0);
  assert.equal(ex.json.totals.problems, 2);
  assert.equal(exportOf(null, {}).ok, false);
});
test('R29-AR1 A7：面自检全绿且至少 20 条', () => {
  const r = selfCheck();
  assert.deepEqual(r.problems, []);
  assert.ok(r.checks >= 20);
  assert.equal(AB_DEFAULTS.size, 6);
});
test('R29-AR1 A8：app 真调五条曾死着的方法（读 + 写）', () => {
  for (const name of ['exportFullSystemDump', 'importFullSystemDump', 'dispatchAirdropFile', 'armDigitalLegacy', 'formatFilesystemPrompt']) {
    assert.ok(APP_SRC.indexOf(name) >= 0, '缺调用：' + name);
  }
  assert.ok(APP_SRC.indexOf('arcBinProbes()') >= 0);
  assert.ok(APP_SRC.indexOf('arcBinReadings(raw)') >= 0);
  assert.ok(APP_SRC.indexOf('exportArcBin(raw)') >= 0);
});
test('R29-AR1 A9：view 真摆出第二遍卡，按钮接到 app 出口', () => {
  assert.ok(VIEW_SRC.indexOf('this._arcBinBlock()') >= 0);
  assert.ok(VIEW_SRC.indexOf('_onArcBinAction(a)') >= 0);
  for (const id of ['arcbin_filter', 'arcbin_clear', 'arcbin_export', 'arcbin_dump', 'arcbin_restore', 'arcbin_airdrop', 'arcbin_legacy']) {
    assert.ok(VIEW_SRC.indexOf(id) >= 0, '缺按钮：' + id);
  }
  assert.ok(VIEW_SRC.indexOf('app.arcBinReadings') >= 0);
});
test('R29-AR1 A10：样式落在归档台面内', () => {
  assert.ok(CSS_SRC.indexOf('.arc-ab-receipt') >= 0);
  assert.ok(CSS_SRC.indexOf('.arc-ab-pre') >= 0);
});
