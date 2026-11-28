/* ========================================================
 * tests/apps-caphealth-core.test.mjs — [v4.217.0] 能力体检内核判据
 * --------------------------------------------------------
 * 这组判据钉的是**映射**，不是界面。
 * 起因是一个真实事故（写在 caphealth-core.js 文件头）：
 *   App 读 `host.hostVersionLine`，咽喉写 `host.hostVersionText`
 *   ⇒ 宿主版本明明取到了，界面永远显示「宿主版本还没取到」。
 *   不报错、不抛异常、只是读数错。这类缺陷只有把映射抽成纯函数、
 *   逐字段断言，才会在第一次就被抓住。
 * ======================================================== */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CORE_PATH = path.join(ROOT, 'apps/caphealth/caphealth-core.js');
const read = (p) => fs.readFileSync(p, 'utf8');

const BANS = ['Date.now', 'new Date', 'Math.random', 'document', 'window', 'localStorage', 'sessionStorage', 'setTimeout', 'setInterval', 'fetch'];
const stripForPurity = (src) => src
  .replace(/\/\*[\s\S]*?\*\//g, ' ')
  .replace(/(^|[^:\\])\/\/[^\n]*/g, '$1 ')
  .replace(/'(?:\\.|[^'\\\n])*'/g, "''")
  .replace(/"(?:\\.|[^"\\\n])*"/g, '""')
  .replace(/`(?:\\.|[^`\\])*`/g, '``');

test('caphealth-P1. 内核零时间零随机零宿主', () => {
  const pure = stripForPurity(read(CORE_PATH));
  const hits = BANS.filter((b) => pure.includes(b));
  assert.deepEqual(hits, [], '内核里出现被禁符号：' + hits.join(', '));
});

test('caphealth-P2. 内核只从 config 取共享纯函数', () => {
  const imports = [...read(CORE_PATH).matchAll(/from\s+'([^']+)'/g)].map((m) => m[1]);
  assert.ok(imports.length > 0);
  for (const p of imports) assert.match(p, /^\.\.\/\.\.\/config\//, '越界 import：' + p);
});

let C;
test('caphealth-B0. 载入内核', async () => {
  C = await import('../apps/caphealth/caphealth-core.js');
  assert.ok(C.buildCaphealthVm);
});

test('caphealth-B1. 主机读数字段逐字对齐（hostVersionText → hostVersionLine）', () => {
  const vm = C.buildCaphealthVm({
    host: { readable: true, why: '', hostVersion: '1.12.14', hostVersionText: '宿主 SillyTavern 1.12.14', writes: 0 },
    selfCheck: { states: 4, capabilities: 6, fallbacks: 3, problems: [] },
    flash: '', flashBad: false, report: ''
  });
  assert.equal(vm.hostVersionLine, '宿主 SillyTavern 1.12.14', '必须读咽喉那份键名 hostVersionText');
  assert.equal(vm.faceReadable, true);
  assert.equal(vm.zeroWrite, true, 'writes===0 才算「本页只读」');
});

test('caphealth-B2. 只剩旧键名时不得冒充读到了（hostVersionLine 是**不存在**的键）', () => {
  const vm = C.buildCaphealthVm({ host: { readable: true, hostVersionLine: '本该没人写这个键' } });
  assert.equal(vm.hostVersionLine, C.CAPH_HOST_VERSION_PENDING,
    '只有 hostVersionLine 时必须显示「还没取到」—— 这正是不报错的错读数');
});

test('caphealth-B3. 咽喉不在位：faceWhy 给明确原因，而不是空串', () => {
  const vm = C.buildCaphealthVm({ host: null });
  assert.equal(vm.faceWhy, C.CAPH_HOST_MISSING_WHY);
  assert.equal(vm.faceReadable, false);
  assert.equal(vm.zeroWrite, false, '取不到宿主时不得声称「零写入」');
  assert.equal(vm.noticeLine, C.CAPH_NOTICE_PENDING);
  assert.equal(vm.rows.length, 0);
  assert.ok(vm.summaryLine.length > 0, '摘要行必须仍给一句可读的话');
});

test('caphealth-B4. 三句提示各有其词，不合并', () => {
  assert.equal(C.flashOfNoEntry().flashBad, true);
  assert.equal(C.flashOfFailure('执行失败：x').flash, '执行失败：x');
  assert.equal(C.flashOfFailure(null).flash, '动作没有成功');
  const ok = C.flashOfCopied(true, '已生成');
  const no = C.flashOfCopied(false, '已生成');
  assert.equal(ok.flashBad, false);
  assert.notEqual(ok.flash, no.flash, '「已复制」与「剪贴板不可用」必须两句');
  assert.match(ok.flash, /已复制/);
  assert.match(no.flash, /剪贴板不可用/);
});

test('caphealth-B5. 跨仓提示三态分开（读不出 / 偏低 / 正常）', () => {
  assert.equal(C.noticeExplainOf(null).kind, 'missing');
  assert.equal(C.noticeExplainOf({ stale: true }).kind, 'stale');
  assert.equal(C.noticeExplainOf({ missing: [], outdated: [] }).kind, 'ok');
  const d = C.noticeExplainOf({ missing: ['memory'], outdated: ['ruby-phone'] });
  assert.equal(d.kind, 'degraded');
  assert.equal(d.lines.length, 2);
  assert.match(d.lines[0], /读不出/);
  assert.match(d.lines[1], /偏低/);
});

test('caphealth-B6. token 原样透传（动作口靠它核对「这屏」与「我判的那屏」）', () => {
  const vm = C.buildCaphealthVm({ host: { token: 'ep-7' } });
  assert.equal(vm.token, 'ep-7');
  assert.equal(C.buildCaphealthVm({ host: null }).token, undefined);
});

test('caphealth-N1. 破坏副本：把 Date.now 写回内核，P1 必须转红', () => {
  const hits = BANS.filter((b) => stripForPurity(read(CORE_PATH) + '\nexport const bad = () => Date.now();\n').includes(b));
  assert.ok(hits.includes('Date.now'));
});

test('caphealth-N2. 破坏副本：把 document 写回内核，P1 必须转红', () => {
  const hits = BANS.filter((b) => stripForPurity(read(CORE_PATH) + '\nexport const bad = () => document.title;\n').includes(b));
  assert.ok(hits.includes('document'));
});