/* ============================================================
 * tests/r29_se1_security_sandbox.test.mjs
 *   R29-SE1「安全：沙盒权限拦截 / 权限矩阵 / 死人开关密信 / 胁迫伪装」
 * ------------------------------------------------------------
 * 【不新增 App】本包挂在已有「设置 · 安全与隐私」面板（security-panel.js）上。
 * 只证明「面 + 接线」成对：四源读数归一、三态不塌、筛/分页/导出可核，
 * 且宿主模块真调那七条曾死着的方法、面板真摆出第二遍卡。
 * ============================================================ */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  SE_SOURCES, SE_DEFAULTS, SE_LIMITS,
  collectOf, rowsOf, filterOf, groupOf, sliceOf, receiptOf, exportOf, selfCheck,
} from '../apps/security/se-face.js';
const HOST_SRC = fs.readFileSync(new URL('../apps/settings/security-pass.js', import.meta.url), 'utf8');
const PANEL_SRC = fs.readFileSync(new URL('../apps/settings/security-panel.js', import.meta.url), 'utf8');
const CSS_SRC = fs.readFileSync(new URL('../apps/settings/settings.v4.css', import.meta.url), 'utf8');
const CLEAN = {
  sandbox: { problems: [], checked: 4, probes: 4 },
  matrix: { problems: [], checked: 3, probes: 3 },
  deadman: { problems: [], checked: 4, letters: 1 },
  duress: { problems: [], checked: 3, probes: 3 },
};
const BAD = {
  sandbox: { problems: ['收回后查权限还在放行'], checked: 4, probes: 4 },
  matrix: null,
  deadman: { problems: ['心跳新鲜时竟然就触发了', '超时后竟然没触发'], checked: 4, letters: 1 },
  duress: { problems: ['输胁迫密码后没进伪装空间'], checked: 3, probes: 3 },
};
test('R29-SE1 A1：四源齐全且顺序固定', () => {
  assert.equal(SE_SOURCES.length, 4);
  assert.deepEqual(SE_SOURCES.map((s) => s.id), ['sandbox', 'matrix', 'deadman', 'duress']);
  const c = collectOf(CLEAN);
  assert.equal(c.presentCount, 4);
  assert.equal(c.problemCount, 0);
  assert.equal(c.total, 25);
});
test('R29-SE1 A2：没取到读数不是没有问题（三态不塌）', () => {
  const none = collectOf(null);
  assert.equal(none.presentCount, 0);
  assert.equal(none.missing.length, 4);
  const rNone = receiptOf(none);
  assert.equal(rNone.state, 'unreadable');
  assert.notEqual(rNone.line, receiptOf(collectOf(CLEAN)).line);
  const weird = collectOf({ sandbox: {}, matrix: null, deadman: { problems: 'nope' }, duress: undefined });
  assert.equal(weird.presentCount, 0);
  assert.equal(weird.byId.sandbox.problemCount, null);
});
test('R29-SE1 A3：问题一条不吞、缺席源点名', () => {
  const c = collectOf(BAD);
  assert.equal(c.problemCount, 4);
  assert.deepEqual(c.missing, ['matrix']);
  assert.equal(c.byId.matrix.problemCount, null);
  const rows = rowsOf(c);
  assert.deepEqual(rows.map((r) => r.source), ['sandbox', 'deadman', 'deadman', 'duress']);
  assert.equal(receiptOf(c).state, 'problems');
});
test('R29-SE1 A4：未知来源进 rejected，关键词真筛', () => {
  const rows = rowsOf(collectOf(BAD));
  const f = filterOf(rows, { source: 'matrixX' });
  assert.equal(f.rejected.length, 1);
  assert.equal(f.rows.length, 4);
  const f2 = filterOf(rows, { source: 'deadman' });
  assert.equal(f2.rows.length, 2);
  const f3 = filterOf(rows, { keyword: '心跳新鲜' });
  assert.equal(f3.rows.length, 1);
  const f4 = filterOf(rows, { keyword: 'z'.repeat(SE_LIMITS.keywordMax + 5) });
  assert.equal(f4.truncated, true);
});
test('R29-SE1 A5：分页夹回、统计恒出四行', () => {
  const list = [1, 2, 3, 4, 5, 6, 7];
  const s1 = sliceOf(list, 99, 3);
  assert.equal(s1.page, 3);
  assert.equal(s1.pages, 3);
  assert.equal(s1.hasNext, false);
  assert.equal(s1.items.length, 1);
  const g = groupOf(rowsOf(collectOf(BAD)));
  assert.equal(g.total, 4);
  assert.equal(g.bySource.length, 4);
  assert.equal(g.bySource.find((x) => x.source === 'matrix').count, 0);
});
test('R29-SE1 A6：导出写明筛选条件，没读数必须 ok=false', () => {
  const ex = exportOf(collectOf(BAD), { keyword: '心跳新鲜' });
  assert.equal(ex.ok, true);
  assert.ok(ex.text.indexOf('关键词=心跳新鲜') >= 0);
  assert.equal(ex.json.totals.problems, 4);
  assert.equal(ex.json.totals.present, 3);
  assert.equal(exportOf(null, {}).ok, false);
});
test('R29-SE1 A7：面自检全绿且至少 20 条', () => {
  const r = selfCheck();
  assert.deepEqual(r.problems, []);
  assert.ok(r.checks >= 20);
  assert.equal(SE_DEFAULTS.size, 6);
});
test('R29-SE1 A8：宿主真调七条曾死着的方法', () => {
  for (const name of [
    'checkAccess', 'revokePermission', 'setPermission',
    'depositSealedLetter', 'checkSwitchState', 'getTriggeredLetters', 'isDisguiseActive',
  ]) {
    assert.ok(HOST_SRC.indexOf(name) >= 0, '缺调用：' + name);
  }
  assert.ok(HOST_SRC.indexOf('securityPassProbes()') >= 0);
  assert.ok(HOST_SRC.indexOf('securityPassReadings(raw)') >= 0);
  assert.ok(HOST_SRC.indexOf('exportSecurityPass(raw)') >= 0);
  assert.ok(HOST_SRC.indexOf('securityPassStanding()') >= 0);
  assert.ok(HOST_SRC.indexOf("from '../security/se-face.js'") >= 0);
});
test('R29-SE1 A9：面板真接上第二遍卡，按钮接到七个写口', () => {
  assert.ok(PANEL_SRC.indexOf('securityPassHtml()') >= 0);
  assert.ok(PANEL_SRC.indexOf('bindSecurityPassEvents(section, app)') >= 0);
  for (const hit of [
    'data-se-pass="apply"', 'data-se-pass="clear"', 'data-se-pass="export"',
    'data-se-pass="prev"', 'data-se-pass="next"', 'data-se-pass="grant"', 'data-se-pass="revoke"',
    'data-se-pass="deny"', 'data-se-pass="letter"', 'data-se-pass="disguise"', 'data-se-pass="master"',
    'data-se-pass-in="kw"', 'data-se-pass-in="source"',
  ]) {
    assert.ok(HOST_SRC.indexOf(hit) >= 0, '缺按钮：' + hit);
  }
});
test('R29-SE1 A10：样式落在 settings.v4.css 面内', () => {
  assert.ok(CSS_SRC.indexOf('.yzp-se-pass-receipt') >= 0);
  assert.ok(CSS_SRC.indexOf('.yzp-se-pass-sources') >= 0);
  assert.ok(CSS_SRC.indexOf('.yzp-se-pass-item') >= 0);
});
