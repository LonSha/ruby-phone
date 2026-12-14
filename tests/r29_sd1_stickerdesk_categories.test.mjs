/* ============================================================
 * tests/r29_sd1_stickerdesk_categories.test.mjs
 *   R29-SD1「表情包册：分类收 / 改名 / 解散 / 移动」
 * ------------------------------------------------------------
 * 只证明「面 + 接线」成对：四源读数归一、三态不塌、筛/分页/导出可核，
 * 且 app 真调那四条曾死着的方法、view 真摆出第二遍卡。
 * 不证明真机观感，也不替代真宿主取证。
 * ============================================================ */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  SD_SOURCES, SD_DEFAULTS, SD_LIMITS,
  collectOf, rowsOf, filterOf, groupOf, sliceOf, receiptOf, exportOf, selfCheck,
} from '../apps/stickerdesk/sd-face.js';
const APP_SRC = fs.readFileSync(new URL('../apps/stickerdesk/stickerdesk-app.js', import.meta.url), 'utf8');
const VIEW_SRC = fs.readFileSync(new URL('../apps/stickerdesk/stickerdesk-view.js', import.meta.url), 'utf8');
const CSS_SRC = fs.readFileSync(new URL('../apps/stickerdesk/stickerdesk.v4.css', import.meta.url), 'utf8');
const CLEAN = {
  intake: { problems: [], checked: 4, categories: 2, saved: 1 },
  rename: { problems: [], checked: 4, renamed: 1 },
  dissolve: { problems: [], checked: 3, dissolved: 1, holding: 1 },
  move: { problems: [], checked: 3, moved: 1 },
};
const BAD = {
  intake: { problems: ['坏 JSON 没按 bad_json 拒'], checked: 4, categories: 0, saved: 0 },
  rename: null,
  dissolve: { problems: ['分类里还压着表情居然让解散', '不在册分类没按 unknown_category 拒'], checked: 3, dissolved: 0, holding: 0 },
  move: { problems: [], checked: 3, moved: 1 },
};
test('R29-SD1 A1：四源齐全且顺序固定', () => {
  assert.equal(SD_SOURCES.length, 4);
  assert.deepEqual(SD_SOURCES.map((s) => s.id), ['intake', 'rename', 'dissolve', 'move']);
  const c = collectOf(CLEAN);
  assert.equal(c.presentCount, 4);
  assert.equal(c.problemCount, 0);
  assert.equal(c.total, 21);
});
test('R29-SD1 A2：没取到读数不是没有问题（三态不塌）', () => {
  const none = collectOf(null);
  assert.equal(none.presentCount, 0);
  assert.equal(none.missing.length, 4);
  const rNone = receiptOf(none);
  assert.equal(rNone.state, 'unreadable');
  assert.notEqual(rNone.line, receiptOf(collectOf(CLEAN)).line);
  const weird = collectOf({ intake: {}, rename: null, dissolve: { problems: 'nope' }, move: undefined });
  assert.equal(weird.presentCount, 0);
  assert.equal(weird.byId.intake.problemCount, null);
});
test('R29-SD1 A3：问题一条不吞、缺席源点名', () => {
  const c = collectOf(BAD);
  assert.equal(c.problemCount, 3);
  assert.deepEqual(c.missing, ['rename']);
  assert.equal(c.byId.rename.problemCount, null);
  const rows = rowsOf(c);
  assert.deepEqual(rows.map((r) => r.source), ['intake', 'dissolve', 'dissolve']);
  assert.equal(receiptOf(c).state, 'problems');
});
test('R29-SD1 A4：未知来源进 rejected，关键词真筛', () => {
  const rows = rowsOf(collectOf(BAD));
  const f = filterOf(rows, { source: 'renameX' });
  assert.equal(f.rejected.length, 1);
  assert.equal(f.rows.length, 3);
  const f2 = filterOf(rows, { source: 'dissolve' });
  assert.equal(f2.rows.length, 2);
  const f3 = filterOf(rows, { keyword: '压着' });
  assert.equal(f3.rows.length, 1);
  const f4 = filterOf(rows, { keyword: 'z'.repeat(SD_LIMITS.keywordMax + 5) });
  assert.equal(f4.truncated, true);
});
test('R29-SD1 A5：分页夹回、统计恒出四行', () => {
  const list = [1, 2, 3, 4, 5, 6, 7];
  const s1 = sliceOf(list, 99, 3);
  assert.equal(s1.page, 3);
  assert.equal(s1.pages, 3);
  assert.equal(s1.hasNext, false);
  assert.equal(s1.items.length, 1);
  const g = groupOf(rowsOf(collectOf(BAD)));
  assert.equal(g.total, 3);
  assert.equal(g.bySource.length, 4);
  assert.equal(g.bySource.find((x) => x.source === 'rename').count, 0);
});
test('R29-SD1 A6：导出写明筛选条件，没读数必须 ok=false', () => {
  const ex = exportOf(collectOf(BAD), { keyword: '压着' });
  assert.equal(ex.ok, true);
  assert.ok(ex.text.indexOf('关键词=压着') >= 0);
  assert.equal(ex.json.totals.problems, 3);
  assert.equal(ex.json.totals.present, 3);
  assert.equal(exportOf(null, {}).ok, false);
});
test('R29-SD1 A7：面自检全绿且至少 20 条', () => {
  const r = selfCheck();
  assert.deepEqual(r.problems, []);
  assert.ok(r.checks >= 20);
  assert.equal(SD_DEFAULTS.size, 6);
});
test('R29-SD1 A8：app 真调四条曾死着的方法（读 + 写）', () => {
  for (const name of ['intakeCategories', 'doRename', 'doDissolve', 'doMove']) {
    assert.ok(APP_SRC.indexOf(name) >= 0, '缺调用：' + name);
  }
  assert.ok(APP_SRC.indexOf('sdPassProbes()') >= 0);
  assert.ok(APP_SRC.indexOf('sdPassReadings(raw)') >= 0);
  assert.ok(APP_SRC.indexOf('exportSdPass(raw)') >= 0);
  assert.ok(APP_SRC.indexOf('sdPassStanding()') >= 0);
  assert.ok(APP_SRC.indexOf('sdPassIntakeCategories(text)') >= 0);
  assert.ok(APP_SRC.indexOf('sdPassRename(categoryId, newName)') >= 0);
  assert.ok(APP_SRC.indexOf('sdPassDissolve(categoryId)') >= 0);
  assert.ok(APP_SRC.indexOf('sdPassMove(idsText, targetCategoryId)') >= 0);
  assert.ok(APP_SRC.indexOf("from './sd-face.js'") >= 0);
});
test('R29-SD1 A9：view 真摆出第二遍卡，按钮接到 app 出口', () => {
  assert.ok(VIEW_SRC.indexOf('this._sdPassHtml()') >= 0);
  assert.ok(VIEW_SRC.indexOf('_bindSdPassEvents(el)') >= 0);
  assert.ok(VIEW_SRC.indexOf('this._bindSdPassEvents(el);') >= 0);
  for (const id of [
    'sd-pass-kw', 'sd-pass-source', 'sd-pass-apply', 'sd-pass-clear', 'sd-pass-export',
    'sd-pass-prev', 'sd-pass-next', 'sd-pass-cat-json', 'sd-pass-intake-go',
    'sd-pass-cat-id', 'sd-pass-cat-name', 'sd-pass-rename-go', 'sd-pass-dissolve-go',
    'sd-pass-ids', 'sd-pass-target', 'sd-pass-move-go',
  ]) {
    assert.ok(VIEW_SRC.indexOf(id) >= 0, '缺按钮：' + id);
  }
  assert.ok(VIEW_SRC.indexOf('app.sdPassReadings') >= 0);
  assert.ok(VIEW_SRC.indexOf('app.exportSdPass') >= 0);
  assert.ok(VIEW_SRC.indexOf('app.sdPassIntakeCategories') >= 0);
  assert.ok(VIEW_SRC.indexOf('app.sdPassRename') >= 0);
  assert.ok(VIEW_SRC.indexOf('app.sdPassDissolve') >= 0);
  assert.ok(VIEW_SRC.indexOf('app.sdPassMove') >= 0);
  assert.ok(VIEW_SRC.indexOf('app.sdPassStanding') >= 0);
});
test('R29-SD1 A10：样式落在 stickerdesk.v4.css 面内', () => {
  assert.ok(CSS_SRC.indexOf('.sd-pass-sec') >= 0);
  assert.ok(CSS_SRC.indexOf('.sd-pass-receipt') >= 0);
  assert.ok(CSS_SRC.indexOf('.sd-pass-item') >= 0);
});
