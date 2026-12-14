/* ============================================================
 * tests/browser-ledger.test.mjs — 浏览器层存量债账本的**判据**验收
 * ------------------------------------------------------------
 * 为什么这个套件存在（一句话）：`browser-gate-run.mjs` 是 CLI，
 *   `tests/system-v4100.test.mjs` 里的 D 组只能靠文本正则证「到期点名那行代码在」，
 *   证不了「它在什么输入下成立」。而这次真跑恰好证明：**那行代码在，但它永远不成立**。
 *
 * 【本套件要钉住的真缺陷（修前 / 修后）】
 *   修前：`const expired = !!KB.expires_at && !!curVer && curVer === KB.expires_at && fails.length > 0;`
 *   现场：账本 140 条全 open，`expires_at` = 4.110.0，当前 4.218.0，本期 0 红。
 *         —— 即使本期有 140 条红，`curVer === 4.110.0` 也恒 false（版本单调上升），
 *            门会以 exit 0 收场并打印「账本到期版本 4.110.0」。
 *            也就是说「到期未清 ⇒ exit 1」这条纪律**从来没有被执行过**，
 *            存量债可以无限期挂着，而报告读起来完全合规。
 *   修后：`ledgerExpired({curVer, expiresAt, failCount})`，比较是 `verCmp(cur, exp) >= 0`。
 *
 * 分组：
 *   A 组 verCmp：数字段比较（含 4.9 < 4.10 这种「字符串比较会错」的档）
 *   B 组 ledgerExpired：四档口径 + **修前表达式的负控制**（同一输入旧式 false / 新式 true）
 *   C 组 ledgerZeroHit：账本挂着但零命中
 *   D 组 真源自洽：门的源码必须真的调这两个函数（不许改回内联表达式）、账本字段齐全、
 *                 且**当前真账本**能被算出正确的三件事（到期/未到期、零命中）
 * 纪律：每一条都能单点复现（`node --test tests/browser-ledger.test.mjs`）。
 * ============================================================ */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { verCmp, ledgerExpired, ledgerZeroHit, nextExpiry } from '../scripts/browser-ledger.mjs';

const __dir = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dir, '..');
const rd = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const rdJson = (p) => JSON.parse(rd(p));

/* 剥注释：文本类判据必须区分「代码」与「注释」，否则要么逼人删掉诚实留档的历史，
 * 要么被迫放宽到连真违法也放过（v4.100.0 A1 就栽在这上面）。 */
function stripComments(src) {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/[^\n]*/g, '$1');
}

/* ---------- A 组：verCmp ---------- */
test('A1 verCmp 三向：大于 / 等于 / 小于', () => {
  assert.equal(verCmp('4.218.0', '4.110.0'), 1);
  assert.equal(verCmp('4.110.0', '4.110.0'), 0);
  assert.equal(verCmp('4.109.9', '4.110.0'), -1);
});

test('A2 verCmp 不许退化成字符串比较（4.9 < 4.10）', () => {
  /* '4.9.0' 按字符串比 '4.10.0' 是「更大」（'9' > '1'），按数字段比才是更小。
   * 这一条挡的是「用 localeCompare / < 直接比较版本串」这种抄近路写法。 */
  assert.equal(verCmp('4.9.0', '4.10.0'), -1, '4.9.0 必须小于 4.10.0');
  assert.equal(verCmp('4.10.0', '4.9.0'), 1);
  assert.equal(verCmp('10.0.0', '9.9.9'), 1);
});

test('A3 verCmp 容忍缺段与后缀（4.218 ≡ 4.218.0，4.218.0-rc1 按 4.218.0）', () => {
  assert.equal(verCmp('4.218', '4.218.0'), 0);
  assert.equal(verCmp('4.218.0-rc1', '4.218.0'), 0);
  assert.equal(verCmp('', '0.0.0'), 0);
});

/* ---------- B 组：ledgerExpired ---------- */
test('B1 [负控制 · 修前表达式] 同一输入旧式 false，新函数必须 true', () => {
  const input = { curVer: '4.218.0', expiresAt: '4.110.0', failCount: 140 };
  /* 修前的原样表达式 —— 逐字复刻，不美化。它必须为 false，否则这条负控制不成立。 */
  const curVer = input.curVer;
  const expiresAt = input.expiresAt;
  const fails = { length: input.failCount };
  const before = !!expiresAt && !!curVer && curVer === expiresAt && fails.length > 0;
  assert.equal(before, false, '修前表达式在 4.218.0 vs 4.110.0 上本来就该是 false（这正是缺陷）');
  assert.equal(ledgerExpired(input), true, '修后必须判为「到期未清」');
});

test('B2 到了到期版本且仍有红 ⇒ 到期（>= 不只 ==）', () => {
  assert.equal(ledgerExpired({ curVer: '4.110.0', expiresAt: '4.110.0', failCount: 7 }), true);
  assert.equal(ledgerExpired({ curVer: '4.119.3', expiresAt: '4.110.0', failCount: 1 }), true);
});

test('B3 还没到到期版本 ⇒ 不到期（不许提前罚）', () => {
  assert.equal(ledgerExpired({ curVer: '4.109.9', expiresAt: '4.110.0', failCount: 7 }), false);
});

test('B4 本期零红 ⇒ 不到期（债还完了就不该再罚，只提示重写账本）', () => {
  assert.equal(ledgerExpired({ curVer: '4.218.0', expiresAt: '4.110.0', failCount: 0 }), false);
});

test('B5 未设期限 / 版本未知 ⇒ 不到期（不能凭空判罚）', () => {
  assert.equal(ledgerExpired({ curVer: '4.218.0', expiresAt: '', failCount: 9 }), false);
  assert.equal(ledgerExpired({ curVer: '4.218.0', expiresAt: null, failCount: 9 }), false);
  assert.equal(ledgerExpired({ curVer: '', expiresAt: '4.110.0', failCount: 9 }), false);
  assert.equal(ledgerExpired(null), false);
});

test('B6 [反向负控制] 到期判定不许恒 true（远未到期时必须 false）', () => {
  assert.equal(ledgerExpired({ curVer: '4.218.0', expiresAt: '9.0.0', failCount: 3 }), false);
});

/* ---------- C 组：ledgerZeroHit ---------- */
test('C1 账本有存量、本期零命中 ⇒ 提示「基线已过期」', () => {
  assert.equal(ledgerZeroHit({ knownTotal: 140, knownHitCount: 0 }), true);
});

test('C2 空账本 / 有命中 ⇒ 不提示（空账本本来就是「新增即红」的最严档）', () => {
  assert.equal(ledgerZeroHit({ knownTotal: 0, knownHitCount: 0 }), false);
  assert.equal(ledgerZeroHit({ knownTotal: 140, knownHitCount: 3 }), false);
  assert.equal(ledgerZeroHit(null), false);
});

/* ---------- D 组：真源自洽 ---------- */
test('D1 门必须真的调这两个纯函数（不许退回内联表达式）', () => {
  const code = stripComments(rd('scripts/browser-gate-run.mjs'));
  assert.ok(/import\s*\{[^}]*ledgerExpired[^}]*ledgerZeroHit[^}]*\}\s*from\s*'\.\/browser-ledger\.mjs'/.test(code),
    '必须从 scripts/browser-ledger.mjs 引入 ledgerExpired / ledgerZeroHit');
  assert.ok(/ledgerExpired\s*\(\s*\{/.test(code), '必须调用 ledgerExpired({...})');
  assert.ok(/ledgerZeroHit\s*\(\s*\{/.test(code), '必须调用 ledgerZeroHit({...})');
  assert.ok(!/curVer\s*===\s*KB\.expires_at/.test(code),
    '代码里不许再出现 `curVer === KB.expires_at`（版本单调上升，该式恒 false）');
});

test('D2 账本字段齐全且类型正确（到期版本必须是人能比的版本串）', () => {
  const kb = rdJson('scripts/browser-known-failures.json');
  assert.equal(typeof kb.expires_at, 'string');
  assert.ok(/^\d+(\.\d+)*$/.test(kb.expires_at), 'expires_at 必须是纯数字段版本串：' + kb.expires_at);
  assert.equal(typeof kb.total, 'number');
  assert.ok(kb.scenes && typeof kb.scenes === 'object');
});

test('D3 当前真账本 × 当前版本：到期与零命中都能算出确定答案', () => {
  const kb = rdJson('scripts/browser-known-failures.json');
  const pkgVer = JSON.parse(rd('package.json')).version;
  /* ① 门里的「curVer」读的是 gate 输出里第一个 ver= 值，真源就是 package.json 的版本；这里同源。 */
  assert.ok(/^\d+\.\d+\.\d+$/.test(pkgVer), 'package.json.version 形态异常：' + pkgVer);
  /* ② 本期红点数未知（取决于真跑），但「到期」依赖它 —— 用「零红」与「有红」两种输入各判一次，
   *    确保两种输入下结论都**确定**（不是抛错、不是 undefined）。 */
  const zero = ledgerExpired({ curVer: pkgVer, expiresAt: kb.expires_at, failCount: 0 });
  /* 【v4.218.0 清账后修】原来拿 `kb.total` 当「有红」输入，而清账后 total=0 ⇒
   *  「有红」输入变成了 0（变回「零红」档），拿零红章去和 verCmp 对账必然对不上。
   *  「有红」就得是真的有红：下限取 1。 */
  const redCount = kb.total > 0 ? kb.total : 1;
  const some = ledgerExpired({ curVer: pkgVer, expiresAt: kb.expires_at, failCount: redCount });
  assert.equal(zero, false, '零红时不得因「账本过期」假红');
  assert.equal(some, verCmp(pkgVer, kb.expires_at) >= 0,
    '有红时的到期结论必须与版本比较一致（当前 ' + pkgVer + ' vs 到期 ' + kb.expires_at + '）');
  /* ③ 零命中的结论也必须是确定的：账本有存量而本期一条不中 ⇒ true。 */
  if (kb.total > 0) {
    assert.equal(ledgerZeroHit({ knownTotal: kb.total, knownHitCount: 0 }), true);
  }
});

test('D3b nextExpiry：清账后的到期版本必须晚于当前版本（不许再写死 4.110.0）', () => {
  assert.equal(nextExpiry('4.218.0'), '4.219.0');
  assert.equal(nextExpiry('4.218.7'), '4.219.0', '小版本不参与推进：清账续期按 minor 走');
  assert.equal(nextExpiry(''), '', '版本不可解析 ⇒ 不凭空造期限');
  assert.equal(nextExpiry('abc'), '');
  for (const v of ['4.218.0', '4.100.0', '5.0.0']) {
    assert.ok(verCmp(nextExpiry(v), v) > 0, `nextExpiry(${v}) 必须严格晚于当前版本`);
  }
  /* 真账本必须与生成器同一规则：到期版本不该是一个已经过去的常量。 */
  const kb = rdJson('scripts/browser-known-failures.json');
  assert.ok(verCmp(kb.expires_at, kb.version) > 0,
    `账本到期版本 ${kb.expires_at} 必须晚于账本自己的版本 ${kb.version}`);
});
test('D4 纯函数不碰 IO（可被单测直接调，不需要 spawn 门）', () => {
  const src = rd('scripts/browser-ledger.mjs');
  assert.ok(!/^import\s/m.test(src), 'buster：纯函数模块不许有任何 import（含 node:fs）');
  assert.ok(!/process\./.test(src), '不许读 process（否则就不是纯函数）');
  assert.ok(!/fs\./.test(src), '不许碰文件系统');
});
