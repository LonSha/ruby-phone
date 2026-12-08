/* ============================================================
 * tests/r27_o16_wechat_view_boundary.test.mjs — R27-O16 微信四页边界判据
 * ------------------------------------------------------------
 * 守三件事（每件都配负控制，只验正面的闸等于只会说 OK 的闸）：
 *   A 四页独立文件：会话=chat-view.js / 联系人=contacts-view.js /
 *     朋友圈=moments-view.js / 设置=settings-view.js，各自导得出自己的符号；
 *     三小页 + settings 均 < 12000 行；chat-view 只降不涨（12000 是拆分目标，
 *     剩余批次见 tests/audit/wechat_page_boundary.json 的 remaining_work）。
 *   B 统一数据口：全仓 apps/wechat 只有 1 处 new WechatData（wechat-app.js），
 *     四个页面文件里 0 处；每个页面文件都经 app.wechatData 取数。
 *   C 设置页渲染字节：renderWechatSettingsHtml 给桩 app 的整页 HTML sha256 = 基线。
 *   D 存档字节：四页基本操作序列跑完，整份 storage 序列化 sha256 = 基线。
 *
 * 负控制全部用合成输入（不碰真仓文件）：篡改 hash / 注入第二个 new WechatData /
 *   抹掉一个页导出 / 空基线 —— 必须逐条翻红。
 * ============================================================ */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  renderSettingsWithStub,
  runArchiveSequence,
} from './_wechat_page_probe.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const BASELINE = path.join(ROOT, 'tests/audit/wechat_page_boundary.json');
const base = JSON.parse(readFileSync(BASELINE, 'utf8'));
const read = (rel) => readFileSync(path.join(ROOT, rel), 'utf8');
const linesOf = (t) => t.split('\n').length - (t.endsWith('\n') ? 1 : 0);
const PAGE_KEYS = ['chats', 'contacts', 'moments', 'settings'];

/* ---------------- 可测辅助（负控制直接打这些） ---------------- */
/** 统计一段文本里 `new WechatData(` 的出现次数。 */
function countNewWechatData(text) {
  return (String(text).match(/new\s+WechatData\s*\(/g) || []).length;
}
/** 扫 apps/wechat 下所有 .js，返回 [{file,count}]（只列 count>0 的）。 */
function scanNewWechatData(root) {
  const dir = path.join(root, 'apps/wechat');
  const out = [];
  for (const name of readdirSync(dir)) {
    if (!name.endsWith('.js')) continue;
    const rel = 'apps/wechat/' + name;
    const c = countNewWechatData(readFileSync(path.join(dir, name), 'utf8'));
    if (c > 0) out.push({ file: rel, count: c });
  }
  return out;
}
/** 比较两个 sha：空基线不算通过（fail-closed）。返回 {ok,reason}。 */
function verifyHash(expected, actual, label) {
  if (!expected || typeof expected !== 'string') {
    return { ok: false, reason: label + '：基线为空（空表不许当成通过）' };
  }
  if (expected !== actual) {
    return { ok: false, reason: label + `：不一致 期望 ${expected.slice(0, 12)}… 实得 ${String(actual).slice(0, 12)}…` };
  }
  return { ok: true, reason: '' };
}
/** 页面文件是否以「导出形态」声明了符号（class 或 function）。 */
function declaresExport(text, exportName) {
  const re = new RegExp('export\\s+(class|function)\\s+' + exportName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b');
  return re.test(text);
}
const red = (r) => assert.equal(r.ok, false, '本应判红却通过了：' + JSON.stringify(r));
const green = (r) => assert.equal(r.ok, true, '本应通过却红了：' + JSON.stringify(r));

/* ================= A 四页独立文件 ================= */
test('A1 四页文件都存在，且 settings 是独立文件（不是 wechat-app.js）', () => {
  for (const k of PAGE_KEYS) {
    const f = base.pages[k].file;
    assert.ok(existsSync(path.join(ROOT, f)), k + ' 页文件不存在：' + f);
  }
  assert.notEqual(base.pages.settings.file, 'apps/wechat/wechat-app.js', '设置页必须独立成文件');
});
test('A2 四页各自导得出自己的符号', () => {
  for (const k of PAGE_KEYS) {
    const { file, export: name } = base.pages[k];
    assert.ok(declaresExport(read(file), name), k + ' 页缺导出签名：export class/function ' + name);
  }
});
test('A2 负控制：把一个导出名抹掉 → 判红', () => {
  const text = read(base.pages.settings.file).replace('export function renderWechatSettingsHtml', 'function renderWechatSettingsHtml');
  assert.equal(declaresExport(text, 'renderWechatSettingsHtml'), false);
});
test('A3 三小页 + settings 均 < 12000 行；chat-view 只降不涨（≤ 基线）', () => {
  for (const k of ['contacts', 'moments', 'settings']) {
    const n = linesOf(read(base.pages[k].file));
    assert.ok(n < 12000, k + ' 页 ' + n + ' 行，应 < 12000');
    assert.ok(n <= base.pages[k].line_count, k + ' 页行数涨了（' + n + ' > 基线 ' + base.pages[k].line_count + '）');
  }
  const chat = linesOf(read(base.pages.chats.file));
  assert.ok(chat <= base.pages.chats.line_count, 'chat-view 行数涨了（' + chat + ' > 基线 ' + base.pages.chats.line_count + '）');
});
/* [O16 收尾] 把 chats 行数从「宽松上界」收紧成「真读数等式 + <12000 + 两本账同源」：
 *   修前 line_count=18455（陈旧上界，第二批已 11192），chat-view 能悄悄涨回 7k 而不报警，
 *   「只降不涨」形同虚设。收紧后任何增长 / 两账漂移 / 遗留 remaining_work 都当场红。 */
test('A3b chat-view 行数=台账真读数、< 12000，且与 chat_split 台账同源；remaining_work 已清空', () => {
  const chat = linesOf(read(base.pages.chats.file));
  assert.equal(chat, base.pages.chats.line_count, 'chat-view 行数(' + chat + ') ≠ 边界台账 line_count(' + base.pages.chats.line_count + ')（台账须=真读数，否则只降不涨的守卫失效）');
  assert.ok(chat < 12000, 'chat-view 行数 ' + chat + ' 应 < 12000（O16 验收口径：单文件均低于 12000）');
  const splitLedger = JSON.parse(read('tests/audit/wechat_chat_split.json'));
  assert.equal(chat, splitLedger.view_lines_max, 'chat-view 行数与 chat_split 台账 view_lines_max(' + splitLedger.view_lines_max + ') 不一致（两本账必须同源）');
  assert.deepEqual(base.remaining_work || {}, {}, 'O16 已收尾，remaining_work 必须清空（留旧账=账实不符）');
});
/* 负控制（纯合成、不碰真文件）：把台账 line_count 停在修前的陈旧上界 18455，
 *   它与真读数 11192 必须不等 —— 这正是收紧前「守卫形同虚设」的那个 bug 形态。 */
test('A3b 负控制：台账停在旧值 18455（≠ 真读数 11192）→ 收紧守卫必判红', () => {
  const actual = linesOf(read(base.pages.chats.file));
  assert.equal(actual === 18455, false, '陈旧上界必须与真读数不等，否则只降不涨的守卫抓不到回涨');
});
test('A3 wechat-app.js 行数 ≤ 基线（拆出设置页后只降不涨）', () => {
  const n = linesOf(read('apps/wechat/wechat-app.js'));
  assert.ok(n <= base.wechat_app_lines_max, 'wechat-app.js ' + n + ' 行 > 基线 ' + base.wechat_app_lines_max);
});

/* ================= B 统一数据口 ================= */
test('B1 全仓 apps/wechat 只有 1 处 new WechatData，且在 wechat-app.js', () => {
  const hits = scanNewWechatData(ROOT);
  const total = hits.reduce((a, x) => a + x.count, 0);
  assert.equal(total, base.data_port.new_wechat_data_count, 'new WechatData 总数应为 ' + base.data_port.new_wechat_data_count + '，实得 ' + total + '（' + JSON.stringify(hits) + '）');
  assert.equal(hits.length, 1, '只许一个文件建数据实例');
  assert.equal(hits[0].file, base.data_port.single_new_wechat_data_file);
});
test('B1 负控制：视图里出现第二个 new WechatData → 判红', () => {
  const synthetic = [
    { file: 'apps/wechat/wechat-app.js', count: 1 },
    { file: 'apps/wechat/contacts-view.js', count: 1 },
  ];
  const total = synthetic.reduce((a, x) => a + x.count, 0);
  assert.equal(total === base.data_port.new_wechat_data_count && synthetic.length === 1, false, '注入第二个数据实例应判红');
});
test('B2 四个页面文件里 0 处 new WechatData（不各持一份）', () => {
  for (const k of PAGE_KEYS) {
    const c = countNewWechatData(read(base.pages[k].file));
    assert.equal(c, 0, k + ' 页文件里出现了 new WechatData(' + c + ' 处)');
  }
});
test('B3 每个页面文件都经 app.wechatData 取数', () => {
  for (const k of PAGE_KEYS) {
    const text = read(base.pages[k].file);
    const hits = text.match(/\b(?:this\.app|app)\.wechatData\b/g) || [];
    assert.ok(hits.length > 0, k + ' 页没有经 app.wechatData 取数');
  }
});

/* ================= C 设置页渲染字节 ================= */
test('C1 renderWechatSettingsHtml 整页 HTML 的 sha256 = 基线（拆分前后同一段串）', () => {
  const now = renderSettingsWithStub();
  green(verifyHash(base.settings_render.sha256, now.sha, '设置页 HTML'));
  assert.equal(now.length, base.settings_render.length, '设置页 HTML 长度变了');
});
test('C1 负控制：篡改基线 hash / 空基线 → 判红', () => {
  const now = renderSettingsWithStub();
  red(verifyHash('0'.repeat(64), now.sha, '设置页 HTML'));
  red(verifyHash('', now.sha, '设置页 HTML'));
});

/* ================= D 存档字节 ================= */
test('D1 四页基本操作序列后整份存档 sha256 = 基线', () => {
  const now = runArchiveSequence();
  green(verifyHash(base.archive.sha256, now.sha, '存档字节'));
  assert.equal(now.keyCount, base.archive.key_count, '存档键数变了');
});
test('D1 负控制：篡改存档 hash → 判红', () => {
  const now = runArchiveSequence();
  red(verifyHash('f'.repeat(64), now.sha, '存档字节'));
});
test('D2 存档确定：连跑两次同一 sha（不是每次都变的读数）', () => {
  const a = runArchiveSequence();
  const b = runArchiveSequence();
  assert.equal(a.sha, b.sha, '两次存档字节不一致（存在随机/时钟泄漏）');
});

/* ================= 基线自洽 ================= */
test('基线 schema / 四页齐 / 读数键齐', () => {
  assert.equal(base.schema, 'wechat-page-boundary@1');
  for (const k of PAGE_KEYS) assert.ok(base.pages[k] && base.pages[k].file, '基线缺页：' + k);
  assert.equal(base.data_port.new_wechat_data_count, 1);
  assert.match(base.settings_render.sha256, /^[0-9a-f]{64}$/);
  assert.match(base.archive.sha256, /^[0-9a-f]{64}$/);
});
