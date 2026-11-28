/* ============================================================
 * tests/apps-darknet-core.test.mjs — [v4.217.0] 暗网内核纯度与行为判据
 * ------------------------------------------------------------
 * 这组判据存在的理由：apps/darknet 是 no_core 名单里最小的一个（216 行），
 * 修前三件都在业务分支里直接 Date.now() / Math.random()，于是
 *   · 「寄存柜提货码」只能断言「有 4 位数字」这种废话；
 *   · 「午夜限时上架」永远测不到边界。
 * 重构后内核零时间零随机，时间与随机由薄壳传参 —— 每一分支才可复算。
 *
 * 判据分两类：
 *   P 族（内核纯度）：静态量文件，剔注释与字符串后一个 ban 符号都不许有。
 *   B 族（行为）：冻结时间与随机后，逐分支钉死输出。
 *   N 族（破坏副本）：故意把 ban 符号写回内核，必须让 P 族转红 —— 证明判据不是摆设。
 * ============================================================ */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CORE = path.join(ROOT, 'apps/darknet/darknet-core.js');
const read = (p) => fs.readFileSync(p, 'utf8');

const BANS = ['Date.now', 'new Date', 'Math.random', 'document', 'window', 'localStorage', 'sessionStorage', 'setTimeout', 'setInterval', 'fetch'];

/* 与 tools/gen_app_ledger.mjs 同口径：去注释、去字符串，再看符号。
 * 这里只做够用的实现：块注释 → 行注释 → 单引号串 → 双引号串 → 反引号串。 */
function stripForPurity(src) {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/(^|[^:\\])\/\/[^\n]*/g, '$1 ')
    .replace(/'(?:\\.|[^'\\\n])*'/g, "''")
    .replace(/"(?:\\.|[^"\\\n])*"/g, '""')
    .replace(/`(?:\\.|[^`\\])*`/g, '``');
}

test('darknet-P1. 内核零时间零随机零宿主（剔注释与字符串后 ban 符号为 0 个）', () => {
  const pure = stripForPurity(read(CORE));
  const hits = BANS.filter((b) => pure.includes(b));
  assert.deepEqual(hits, [], '内核里出现被禁符号：' + hits.join(', '));
});

test('darknet-P2. 内核不 import 任何宿主层模块（只许 config 纯函数族）', () => {
  const src = read(CORE);
  const imports = [...src.matchAll(/from\s+'([^']+)'/g)].map((m) => m[1]);
  assert.ok(imports.length > 0, '内核应当复用 config 里的共享纯函数');
  for (const p of imports) {
    assert.match(p, /^\.\.\/\.\.\/config\//, '内核只许从 config/ 取共享纯函数，实际引入：' + p);
  }
});

test('darknet-P3. 三件薄壳保留原有导出名（config/ 与历史测试靠它们）', () => {
  const engine = read(path.join(ROOT, 'apps/darknet/darknet-bizarre-bazaar-engine.js'));
  assert.match(engine, /export class DarknetBizarreBazaarEngine/);
  assert.match(engine, /export default DarknetBizarreBazaarEngine/, 'r17 用 default 导入它，缺 default 会直接崩');
  const vault = read(path.join(ROOT, 'apps/darknet/darknet-dual-domain-vault.js'));
  for (const name of ['createInitialVaultState', 'switchDomain', 'triggerPanicMode', 'storeDarknetDossier', 'hydrateVaultState', 'serializeVaultState']) {
    assert.match(vault, new RegExp('export function ' + name + '\\('), '缺导出 ' + name);
  }
  const market = read(path.join(ROOT, 'apps/darknet/dual-domain-space-darknet-market.js'));
  assert.match(market, /export function createDarknetMarketState\(/);
  assert.match(market, /export function purchaseDarknetItem\(/);
});

let core;
test('darknet-B0. 载入内核', async () => {
  core = await import('../apps/darknet/darknet-core.js');
  assert.ok(core.DOMAIN_MODE && core.bazaarAccessOf && core.pickupCodeOf);
});

test('darknet-B1. 暗号与深夜时段：两条入口都解，且记录走的是哪一条', () => {
  assert.equal(core.bazaarAccessOf('*#0666#', 12).unlocked, true);
  assert.equal(core.bazaarAccessOf('*#0666#', 12).by, 'dial');
  assert.equal(core.bazaarAccessOf('*#9981#*', 12).by, 'dial');
  assert.equal(core.bazaarAccessOf('nope', 3).by, 'midnight');
  assert.equal(core.bazaarAccessOf('nope', 0).unlocked, false);
  assert.equal(core.bazaarAccessOf('nope', 5).unlocked, false);
  assert.equal(core.bazaarAccessOf('nope', 1).unlocked, true);
  assert.equal(core.bazaarAccessOf('nope', 4).unlocked, true);
  assert.equal(core.bazaarAccessOf('nope', null).unlocked, false, '读不到小时不得当成午夜');
});

test('darknet-B2. 提货码可冻结（这是重构的第一收益：四位数不再随机）', () => {
  assert.equal(core.pickupCodeOf(1234), 'CAB_1234');
  assert.equal(core.pickupCodeOf(1), 'CAB_0001');
  assert.equal(core.pickupCodeOf(null), 'CAB_0000', '读不到随机值时给确定性兜底，不给崩溃');
  assert.equal(core.pickupCodeOf(10000), 'CAB_0000', '溢出必须收敛到四位，不得输出 CAB_10000');
});

test('darknet-B3. 货架深拷贝：两次读互不影响（源直接回传引用会被外部改坏）', () => {
  const a = core.listingOf(true);
  a[0].stock = 999;
  const b = core.listingOf(true);
  assert.equal(b[0].stock, 3);
  assert.deepEqual(core.listingOf(false), [], '未解锁必须空架');
});

test('darknet-B4. 下单判定四态齐全（未解锁 / 无此货 / 无库存 / 钱不够 / 可买）', () => {
  const cat = [{ id: 'x', name: 'X', price: 100, stock: 1 }];
  assert.equal(core.orderVerdictOf(false, cat, 'x', 1000).reason, 'BAZAAR_NOT_ACCESSIBLE');
  assert.equal(core.orderVerdictOf(true, cat, 'nope', 1000).reason, 'ITEM_NOT_FOUND');
  assert.equal(core.orderVerdictOf(true, [{ id: 'x', price: 100, stock: 0 }], 'x', 1000).reason, 'ITEM_OUT_OF_STOCK');
  assert.equal(core.orderVerdictOf(true, cat, 'x', 99).reason, 'INSUFFICIENT_FUNDS');
  assert.equal(core.orderVerdictOf(true, cat, 'x', null).reason, 'INSUFFICIENT_FUNDS', '读不到余额不得当成有钱');
  const ok = core.orderVerdictOf(true, cat, 'x', 100);
  assert.equal(ok.success, true);
  assert.equal(ok.item.stock, 1, '判定不得顺手扣库存（判定与写入分开）');
});

test('darknet-B5. 扣库存返回新数组，不污染共享常量', () => {
  const cat = core.DARKNET_BAZAAR_CATALOG;
  const next = core.decrementStock(cat, 'item_black_sim');
  assert.equal(next[0].stock, 2);
  assert.equal(cat[0].stock, 3, '共享常量必须原地不动');
  assert.equal(Object.isFrozen(cat), true);
});

test('darknet-B6. 保险箱：切域 / 恐慌 / 存档 / 序列化往返（时间全部由参数给）', () => {
  const st = core.createVaultState();
  assert.equal(st.activeDomain, 'public');
  assert.equal(core.switchDomainAt(st, '*#9981#*', 1000), true);
  assert.equal(st.activeDomain, 'darknet');
  assert.deepEqual(st.auditLogs[0], { action: 'enter_darknet', timestamp: 1000 });
  core.panicAt(st, 2000);
  assert.equal(st.activeDomain, 'public');
  assert.equal(st.panicTriggerCount, 1);
  assert.deepEqual(st.auditLogs[1], { action: 'panic_purge_to_public', timestamp: 2000 });
  const entry = core.storeDossierAt(st, { title: 'T', content: 'C' }, 3000, 'abcd');
  assert.equal(entry.id, 'dark_3000_abcd');
  assert.equal(st.updatedAt, 3000);
  const wire = core.serializeVaultStateAt(st, 4000);
  assert.equal(Array.isArray(wire.darknetDossiers), true, '序列化必须把 Map 摊成数组');
  const back = core.hydrateVaultStateAt(wire, 5000);
  assert.equal(back.darknetDossiers instanceof Map, true);
  assert.equal(back.darknetDossiers.get('dark_3000_abcd').title, 'T');
});

test('darknet-B7. 读不到的存档时间不得落成 0（0 是合法时刻，与「没给」塌在一起最贵）', () => {
  const st = core.hydrateVaultStateAt({ activeDomain: 'darknet' }, 7777);
  assert.equal(st.updatedAt, 7777);
  const st2 = core.hydrateVaultStateAt(null, 8888);
  assert.equal(st2.updatedAt, 0, '全新状态给 0 表示「还没有任何时刻」');
});

test('darknet-B8. 黑市：余额递减、已购二次拒、余额不足', () => {
  const st = core.createMarketState();
  assert.equal(st.cryptoBalance, core.DARKNET_MARKET_INITIAL_CRYPTO);
  const ok = core.marketVerdictOf(st, 'item_dossier');
  assert.equal(ok.success, true);
  st.cryptoBalance -= ok.item.price;
  ok.item.purchased = true;
  assert.equal(core.marketVerdictOf(st, 'item_dossier').reason, 'already_purchased');
  assert.equal(core.marketVerdictOf(st, 'item_trojan').success, true);
  st.cryptoBalance = 1;
  assert.equal(core.marketVerdictOf(st, 'item_trojan').reason, 'insufficient_crypto');
  assert.equal(core.marketVerdictOf({}, 'item_trojan').reason, 'invalid_state');
});

test('darknet-N1. 破坏副本：把 Date.now 写回内核，P1 必须转红', () => {
  const broken = read(CORE) + '\nexport function bad() { return Date.now(); }\n';
  const hits = BANS.filter((b) => stripForPurity(broken).includes(b));
  assert.ok(hits.includes('Date.now'), '判据对「时间写进内核」必须敏感');
});

test('darknet-N2. 破坏副本：把 Math.random 写回内核，P1 必须转红', () => {
  const broken = read(CORE) + '\nexport function bad() { return Math.random(); }\n';
  const hits = BANS.filter((b) => stripForPurity(broken).includes(b));
  assert.ok(hits.includes('Math.random'), '判据对「随机写进内核」必须敏感');
});

test('darknet-N3. 破坏副本：把 document 写回内核，P1 必须转红', () => {
  const broken = read(CORE) + '\nexport function bad() { return document.title; }\n';
  const hits = BANS.filter((b) => stripForPurity(broken).includes(b));
  assert.ok(hits.includes('document'), '判据对「碰宿主」必须敏感');
});

test('darknet-N4. 暗号比较放宽到 trim 后相等（有意改进，钉住它）', async () => {
  const vault = await import('../apps/darknet/darknet-dual-domain-vault.js');
  const st = vault.createInitialVaultState();
  assert.equal(vault.switchDomain(st, '  *#9981#*  '), true, '带首尾空格的暗号应当仍能进（源用 === 会失败）');
  assert.equal(st.activeDomain, 'darknet');
});