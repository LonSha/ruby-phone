/* ============================================================
 * tests/r29_se1_persona_spaces.test.mjs
 *   R29-PP1「分身空间：建空间 / 切空间 / 紧急伪装 / 空间可见性」
 * ------------------------------------------------------------
 * 【不新增 App】本包挂在已有「设置 · 安全与隐私」面板（security-panel.js）上。
 * 只证明「面 + 接线」成对：四源读数归一、三态不塌、筛/分页/导出可核，
 * 且宿主模块真调那七条曾死着的方法、面板真摆出第二遍卡。
 * ============================================================ */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  PP_SOURCES, PP_DEFAULTS, PP_LIMITS,
  collectOf, rowsOf, filterOf, groupOf, sliceOf, receiptOf, exportOf, selfCheck,
} from '../config/pp-face.js';
const HOST_SRC = fs.readFileSync(new URL('../apps/settings/persona-pass.js', import.meta.url), 'utf8');
const PANEL_SRC = fs.readFileSync(new URL('../apps/settings/security-panel.js', import.meta.url), 'utf8');
const CSS_SRC = fs.readFileSync(new URL('../apps/settings/settings.v4.css', import.meta.url), 'utf8');
const CLEAN = {
  space: { problems: [], checked: 4, spaces: 1 },
  unlock: { problems: [], checked: 4, probes: 4 },
  panic: { problems: [], checked: 3, probes: 3 },
  visible: { problems: [], checked: 3, probes: 3 },
};
const BAD = {
  space: { problems: ['新空间没标成私密'], checked: 4, spaces: 1 },
  unlock: null,
  panic: { problems: ['紧急伪装没报成功', '紧急伪装没退回主空间'], checked: 3, probes: 3 },
  visible: { problems: ['分身空间下微信竟然可见'], checked: 3, probes: 3 },
};
test('R29-PP1 A1：四源齐全且顺序固定', () => {
  assert.equal(PP_SOURCES.length, 4);
  assert.deepEqual(PP_SOURCES.map((s) => s.id), ['space', 'unlock', 'panic', 'visible']);
  const c = collectOf(CLEAN);
  assert.equal(c.presentCount, 4);
  assert.equal(c.problemCount, 0);
  assert.equal(c.total, 25);
});
test('R29-PP1 A2：没取到读数不是没有问题（三态不塌）', () => {
  const none = collectOf(null);
  assert.equal(none.presentCount, 0);
  assert.equal(none.missing.length, 4);
  const rNone = receiptOf(none);
  assert.equal(rNone.state, 'unreadable');
  assert.notEqual(rNone.line, receiptOf(collectOf(CLEAN)).line);
  const weird = collectOf({ space: {}, unlock: null, panic: { problems: 'nope' }, visible: undefined });
  assert.equal(weird.presentCount, 0);
  assert.equal(weird.byId.space.problemCount, null);
});
test('R29-PP1 A3：问题一条不吞、缺席源点名', () => {
  const c = collectOf(BAD);
  assert.equal(c.problemCount, 4);
  assert.deepEqual(c.missing, ['unlock']);
  assert.equal(c.byId.unlock.problemCount, null);
  const rows = rowsOf(c);
  assert.deepEqual(rows.map((r) => r.source), ['space', 'panic', 'panic', 'visible']);
  assert.equal(receiptOf(c).state, 'problems');
});
test('R29-PP1 A4：未知来源进 rejected，关键词真筛', () => {
  const rows = rowsOf(collectOf(BAD));
  const f = filterOf(rows, { source: 'unlockX' });
  assert.equal(f.rejected.length, 1);
  assert.equal(f.rows.length, 4);
  const f2 = filterOf(rows, { source: 'panic' });
  assert.equal(f2.rows.length, 2);
  const f3 = filterOf(rows, { keyword: '没退回主空间' });
  assert.equal(f3.rows.length, 1);
  const f4 = filterOf(rows, { keyword: 'z'.repeat(PP_LIMITS.keywordMax + 5) });
  assert.equal(f4.truncated, true);
});
test('R29-PP1 A5：分页夹回、统计恒出四行', () => {
  const list = [1, 2, 3, 4, 5, 6, 7];
  const s1 = sliceOf(list, 99, 3);
  assert.equal(s1.page, 3);
  assert.equal(s1.pages, 3);
  assert.equal(s1.hasNext, false);
  assert.equal(s1.items.length, 1);
  const g = groupOf(rowsOf(collectOf(BAD)));
  assert.equal(g.total, 4);
  assert.equal(g.bySource.length, 4);
  assert.equal(g.bySource.find((x) => x.source === 'unlock').count, 0);
});
test('R29-PP1 A6：导出写明筛选条件，没读数必须 ok=false', () => {
  const ex = exportOf(collectOf(BAD), { keyword: '没退回主空间' });
  assert.equal(ex.ok, true);
  assert.ok(ex.text.indexOf('关键词=没退回主空间') >= 0);
  assert.equal(ex.json.totals.problems, 4);
  assert.equal(ex.json.totals.present, 3);
  assert.equal(exportOf(null, {}).ok, false);
});
test('R29-PP1 A7：面自检全绿且至少 20 条', () => {
  const r = selfCheck();
  assert.deepEqual(r.problems, []);
  assert.ok(r.checks >= 20);
  assert.equal(PP_DEFAULTS.size, 6);
});
test('R29-PP1 A8：宿主真调四条曾死着的方法', () => {
  for (const name of [
    'createPersonaSpace', 'unlockAndSwitchSpace', 'triggerCamouflagePanic', 'isAppVisibleInCurrentSpace',
  ]) {
    assert.ok(HOST_SRC.indexOf(name) >= 0, '缺调用：' + name);
  }
  assert.ok(HOST_SRC.indexOf('personaPassProbes()') >= 0);
  assert.ok(HOST_SRC.indexOf('personaPassReadings(raw)') >= 0);
  assert.ok(HOST_SRC.indexOf('exportPersonaPass(raw)') >= 0);
  assert.ok(HOST_SRC.indexOf('personaPassStanding()') >= 0);
  assert.ok(HOST_SRC.indexOf("from '../../config/pp-face.js'") >= 0);
});
test('R29-PP1 A9：面板真接上第二遍卡，按钮接到七个写口', () => {
  assert.ok(PANEL_SRC.indexOf('personaPassHtml()') >= 0);
  assert.ok(PANEL_SRC.indexOf('bindPersonaPassEvents(section, app)') >= 0);
  for (const hit of [
    'data-pp-pass="apply"', 'data-pp-pass="clear"', 'data-pp-pass="export"',
    'data-pp-pass="prev"', 'data-pp-pass="next"', 'data-pp-pass="space"', 'data-pp-pass="unlock"',
    'data-pp-pass="panic"', 'data-pp-pass="visible"',
    'data-pp-pass-in="kw"', 'data-pp-pass-in="source"',
  ]) {
    assert.ok(HOST_SRC.indexOf(hit) >= 0, '缺按钮：' + hit);
  }
});
test('R29-PP1 A10：样式落在 settings.v4.css 面内', () => {
  assert.ok(CSS_SRC.indexOf('.yzp-pp-pass-receipt') >= 0);
  assert.ok(CSS_SRC.indexOf('.yzp-pp-pass-sources') >= 0);
  assert.ok(CSS_SRC.indexOf('.yzp-pp-pass-item') >= 0);
});
