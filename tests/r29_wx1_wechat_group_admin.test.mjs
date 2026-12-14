/* ============================================================
 * tests/r29_wx1_wechat_group_admin.test.mjs — R29-WX1「微信：输入法行为学 / 群投票 / 成员识别 / 数据」
 * ------------------------------------------------------------
 * 只证明「面 + 接线」成对：四源读数归一、三态不塌、筛/分页/导出可核，
 * 且 app 真调那十一条曾死着的方法、设置页真摆出第二遍卡。
 * 不证明真机观感，也不替代真宿主取证。
 * ============================================================ */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  WX_SOURCES, WX_DEFAULTS, WX_LIMITS,
  collectOf, rowsOf, filterOf, groupOf, sliceOf, receiptOf, exportOf, selfCheck,
} from '../apps/wechat/wx-face.js';
const APP_SRC = fs.readFileSync(new URL('../apps/wechat/wechat-app.js', import.meta.url), 'utf8');
const SET_SRC = fs.readFileSync(new URL('../apps/wechat/settings-view.js', import.meta.url), 'utf8');
const CSS_SRC = fs.readFileSync(new URL('../apps/wechat/wechat.v4.css', import.meta.url), 'utf8');
const CLEAN = {
  typing: { problems: [], checked: 3, drafts: 1 },
  vote: { problems: [], checked: 1, kinds: 3 },
  members: { problems: [], checked: 5, planOk: 0 },
  data: { problems: [], checked: 1, chats: 2 },
};
const BAD = {
  typing: { problems: ['潜台词档没格式化出文本'], checked: 3 },
  vote: null,
  members: { problems: ['「张三」应被判为人名'], checked: 5 },
  data: { problems: [], checked: 1 },
};
test('R29-WX1 A1：四源齐全且顺序固定', () => {
  assert.equal(WX_SOURCES.length, 4);
  assert.deepEqual(WX_SOURCES.map((s) => s.id), ['typing', 'vote', 'members', 'data']);
  const c = collectOf(CLEAN);
  assert.equal(c.presentCount, 4);
  assert.equal(c.problemCount, 0);
  assert.equal(c.total, 16);
});
test('R29-WX1 A2：没取到读数不是没有问题（三态不塌）', () => {
  const none = collectOf(null);
  assert.equal(none.presentCount, 0);
  assert.equal(none.missing.length, 4);
  const rNone = receiptOf(none);
  assert.equal(rNone.state, 'unreadable');
  assert.notEqual(rNone.line, receiptOf(collectOf(CLEAN)).line);
  const weird = collectOf({ typing: {}, vote: null, members: { problems: 'nope' }, data: undefined });
  assert.equal(weird.presentCount, 0);
  assert.equal(weird.byId.typing.problemCount, null);
});
test('R29-WX1 A3：问题一条不吞、缺席源点名', () => {
  const c = collectOf(BAD);
  assert.equal(c.problemCount, 2);
  assert.deepEqual(c.missing, ['vote']);
  assert.equal(c.byId.vote.problemCount, null);
  const rows = rowsOf(c);
  assert.deepEqual(rows.map((r) => r.source), ['typing', 'members']);
  assert.equal(receiptOf(c).state, 'problems');
});
test('R29-WX1 A4：未知来源进 rejected，关键词真筛', () => {
  const rows = rowsOf(collectOf(BAD));
  const f = filterOf(rows, { source: 'voteX' });
  assert.equal(f.rejected.length, 1);
  assert.equal(f.rows.length, 2);
  const f2 = filterOf(rows, { source: 'members' });
  assert.equal(f2.rows.length, 1);
  const f3 = filterOf(rows, { keyword: '张三' });
  assert.equal(f3.rows.length, 1);
  const f4 = filterOf(rows, { keyword: 'z'.repeat(WX_LIMITS.keywordMax + 5) });
  assert.equal(f4.truncated, true);
});
test('R29-WX1 A5：分页夹回、统计恒出四行', () => {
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
  assert.equal(g.bySource.find((x) => x.source === 'vote').count, 0);
});
test('R29-WX1 A6：导出写明筛选条件，没读数必须 ok=false', () => {
  const ex = exportOf(collectOf(BAD), { keyword: '张三' });
  assert.equal(ex.ok, true);
  assert.ok(ex.text.indexOf('关键词=张三') >= 0);
  assert.equal(ex.json.totals.problems, 2);
  assert.equal(exportOf(null, {}).ok, false);
});
test('R29-WX1 A7：面自检全绿且至少 20 条', () => {
  const r = selfCheck();
  assert.deepEqual(r.problems, []);
  assert.ok(r.checks >= 20);
  assert.equal(WX_DEFAULTS.size, 6);
});
test('R29-WX1 A8：app 真调十一条曾死着的方法（读 + 写）', () => {
  for (const name of [
    'simulateTypingSession', 'simulateMiskeyAndRecall', 'formatUnsentDraftsForPrompt',
    'messageKinds', 'getHoneyHistoryInjectionChats', 'resolveGroupSpeaker',
    'planGroupSpeakers', 'relationAlbumOf', 'isPossibleName', 'guessAvatar',
    'recordWalletTransaction',
  ]) {
    assert.ok(APP_SRC.indexOf(name) >= 0, '缺调用：' + name);
  }
  assert.ok(APP_SRC.indexOf('wxPassProbes()') >= 0);
  assert.ok(APP_SRC.indexOf('wxPassReadings(raw)') >= 0);
  assert.ok(APP_SRC.indexOf('exportWxPass(raw)') >= 0);
});
test('R29-WX1 A9：设置页真摆出第二遍卡，按钮接到 app 出口', () => {
  assert.ok(SET_SRC.indexOf('wxPassSettingsHtml()') >= 0);
  assert.ok(APP_SRC.indexOf('_bindWxPassEvents()') >= 0);
  for (const id of [
    'wx-pass-kw', 'wx-pass-apply', 'wx-pass-clear', 'wx-pass-export',
    'wx-pass-prev', 'wx-pass-next', 'wx-pass-ledger',
  ]) {
    assert.ok(APP_SRC.indexOf(id) >= 0, '缺按钮：' + id);
  }
  assert.ok(APP_SRC.indexOf('wxPassReadings') >= 0);
  assert.ok(APP_SRC.indexOf('exportWxPass') >= 0);
  assert.ok(APP_SRC.indexOf('wxPassLedger(') >= 0);
});
test('R29-WX1 A10：样式落在 wechat.v4 面内', () => {
  assert.ok(CSS_SRC.indexOf('.wx-pass-receipt') >= 0);
  assert.ok(CSS_SRC.indexOf('.wx-pass-sources') >= 0);
});
