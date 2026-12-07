/* ============================================================
 * R27-O4 判据：暗市货架面（`apps/darknet/` 引擎 → 已注册 `shop` 的一页）
 * ------------------------------------------------------------
 * 纪律（本仓共用）：每条都要能「红」——凡是三态（可达 / 不可达 / 判不了），
 *   必须给出**两条不同的输出**才算判据；只测「不抛」的一律算空判据。
 * ============================================================ */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
    bazaarFace, resolveWalletBalance, BAZAAR_DIAL_HINT,
} from '../apps/shop/bazaar-face.js';
import { DARKNET_BAZAAR_CATALOG, DARKNET_DIAL_CODES } from '../apps/darknet/darknet-core.js';

const DIAL = DARKNET_DIAL_CODES[0];
const rowOf = (face, id) => face.rows.find((r) => r.id === id);

test('bazaar: 不可达 ≠ 空货架——条件必须原样写出来', () => {
  const face = bazaarFace({ dialCode: '', hour: 12, balance: 1000 });
  assert.equal(face.unlocked, false);
  assert.equal(face.by, 'none');
  assert.equal(face.rows.length, 0);
  assert.ok(face.line.includes('不可达'));
  assert.ok(face.line.includes(DIAL), '不可达时要把暗号写进同一句，不然用户没法自救');
  assert.ok(face.line.includes('1/2/3/4'));
  /* 负控制：不许退化成「暂无数据」这类空话 */
  assert.ok(!face.line.includes('暂无'));
  assert.ok(!face.line.includes('空'));
});

test('bazaar: 暗号命中即开（与时段无关）；深夜时段也能进；读不到小时不猜', () => {
  const byDial = bazaarFace({ dialCode: DIAL, hour: 12, balance: 1000 });
  assert.equal(byDial.unlocked, true);
  assert.equal(byDial.by, 'dial');
  assert.ok(byDial.banner.length > 0);
  assert.equal(byDial.rows.length, DARKNET_BAZAAR_CATALOG.length);
  assert.ok(byDial.line.includes('暗号接入'));

  const byMidnight = bazaarFace({ dialCode: '', hour: 2, balance: 1000 });
  assert.equal(byMidnight.unlocked, true);
  assert.equal(byMidnight.by, 'midnight');
  assert.ok(byMidnight.line.includes('深夜时段'));

  for (const hour of [null, undefined, 0, 5, 23]) {
    assert.equal(bazaarFace({ dialCode: '', hour, balance: 1000 }).unlocked, false, 'hour=' + String(hour));
  }
});

test('bazaar: 余额读不到 ≠ 余额不足（两种说法不许塌成一句）', () => {
  const blind = bazaarFace({ dialCode: DIAL, hour: 2, balance: null });
  assert.equal(blind.balance, null);
  assert.equal(blind.rows.length, DARKNET_BAZAAR_CATALOG.length);
  for (const r of blind.rows) {
    assert.equal(r.verdict.ok, false);
    assert.ok(r.verdict.text.includes('读不到'), r.id + ' 要说「读不到」');
    assert.ok(!r.verdict.text.includes('不足'), r.id + ' 不许说「不足」——内核当不足，页面不能跟着说');
  }
  /* 负控制：真·钱不够时必须说「差 X 元」 */
  const poor = bazaarFace({ dialCode: DIAL, hour: 2, balance: 0 });
  assert.equal(poor.balance, 0);
  for (const r of poor.rows) {
    assert.equal(r.verdict.ok, false);
    assert.ok(/余额不足 · 差 \d+(\.\d+)? 元/.test(r.verdict.text), r.id + ' 实际<' + r.verdict.text + '>');
    assert.ok(!r.verdict.text.includes('读不到'));
  }
});

test('bazaar: 买得起 / 买不起 按内核目录逐件判（不四舍五入、不四件同答）', () => {
  const cash = 600;
  const face = bazaarFace({ dialCode: DIAL, hour: 2, balance: cash });
  const sim = rowOf(face, 'item_black_sim');      // 500 · stock 3
  const log = rowOf(face, 'item_surveillance_log'); // 1200 · stock 1
  assert.ok(sim, '目录里应有 item_black_sim');
  assert.ok(log, '目录里应有 item_surveillance_log');
  assert.equal(sim.verdict.ok, true);
  assert.equal(sim.verdict.text, '可以下单');
  assert.equal(log.verdict.ok, false);
  assert.ok(log.verdict.text.includes('差 600 元'), '实际<' + log.verdict.text + '>');
});

test('bazaar: 缺货优先于余额（stock 0 说缺货，不说差钱）', () => {
  const catalog = [
    { id: 'x1', name: '零库存', price: 100, stock: 0, category: 'TOOL' },
    { id: 'x2', name: '无库存字段', price: 100, stock: null, category: 'TOOL' },
    { id: 'x3', name: '有货', price: 100, stock: 2, category: 'TOOL' },
  ];
  const face = bazaarFace({ dialCode: DIAL, hour: 2, balance: 0, catalog });
  assert.equal(rowOf(face, 'x1').verdict.text, '缺货');
  /* 库存读不到 ≠ 库存 0：都与内核一致地「不可买」，但页面要分开写 */
  const x2 = rowOf(face, 'x2').verdict.text;
  assert.ok(x2.startsWith('缺货'), '实际<' + x2 + '>');
  assert.ok(x2.includes('库存读不到'), '实际<' + x2 + '>');
  assert.notEqual(x2, '缺货', '「没量过」不许和「卖完了」同形');
  assert.equal(rowOf(face, 'x3').verdict.text, '余额不足 · 差 100 元');
});

test('bazaar: 风险档按分类推，未登记的分类不硬塞进「低」', () => {
  const map = {};
  for (const r of bazaarFace({ dialCode: DIAL, hour: 2, balance: 1e9 }).rows) map[r.category] = r.risk;
  assert.equal(map.INTEL, '高');
  assert.equal(map.HARDWARE, '中');
  assert.equal(map.TOOL, '低');
  const weird = bazaarFace({
    dialCode: DIAL, hour: 2, balance: 1e9,
    catalog: [{ id: 'w', name: '未登记分类', price: 1, stock: 1, category: 'BIOWEAPON' }],
  });
  assert.equal(weird.rows[0].risk, '未分级');
  /* 负控制：大小写不同也算同一档，但不许把未知归成低 */
  const lower = bazaarFace({
    dialCode: DIAL, hour: 2, balance: 1e9,
    catalog: [{ id: 'l', name: '小写', price: 1, stock: 1, category: 'intel' }],
  });
  assert.equal(lower.rows[0].risk, '高');
});

test('bazaar: 行结构纪律——读不到就是「读不到」，不是 0', () => {
  const face = bazaarFace({
    dialCode: DIAL, hour: 2, balance: 0,
    catalog: [{ id: 'n', name: '全空', price: null, stock: null, category: '' }],
  });
  const r = face.rows[0];
  assert.equal(r.price, null);
  assert.equal(r.stock, null);
  assert.equal(r.priceText, '读不到');
  assert.equal(r.stockText, '读不到');
  assert.equal(r.verdict.ok, false);
  assert.ok(r.verdict.text.includes('读不到') || r.verdict.text.includes('缺货'), '实际<' + r.verdict.text + '>');
  for (const k of ['id', 'name', 'desc', 'price', 'priceText', 'stock', 'stockText', 'risk', 'category', 'verdict']) {
    assert.ok(k in r, '行缺字段 ' + k);
  }
});

test('resolveWalletBalance: 三级回落且 null 不塌成 0', () => {
  assert.equal(resolveWalletBalance(null), null);
  assert.equal(resolveWalletBalance({}), null);
  assert.equal(resolveWalletBalance({ VirtualPhone: {} }), null);
  /* ② economy.balance() */
  assert.equal(resolveWalletBalance({ VirtualPhone: { economy: { balance: () => ({ total: 0 }) } } }), 0);
  assert.equal(resolveWalletBalance({ VirtualPhone: { economy: { balance: () => 12.5 } } }), 12.5);
  /* ① walletApp 投影优先于 economy */
  const wa = {
    _probe() { this._lastProjection = { faces: { balances: { accounts: [{ amount: 3 }, { amount: 4.5 }] } } }; },
  };
  const win = { VirtualPhone: { walletApp: wa, economy: { balance: () => 999 } } };
  assert.equal(resolveWalletBalance(win), 7.5);
  /* 负控制：投影读不出条目就往下退，不许返回 0 */
  const wa2 = { _probe() { this._lastProjection = { faces: { balances: { accounts: [] } } }; } };
  assert.equal(resolveWalletBalance({ VirtualPhone: { walletApp: wa2, economy: { balance: () => 88 } } }), 88);
});

test('接线判据：暗市真的是 shop 的一页，不是新注册的 App', () => {
  const view = readFileSync(new URL('../apps/shop/shop-view.js', import.meta.url), 'utf8');
  assert.ok(view.includes("from './bazaar-face.js'"));
  assert.ok(/\{ key: 'bazaar', label: '暗市' \}/.test(view));
  assert.ok(view.includes("this.tab === 'bazaar' ? this._bazaarHTML()"));
  assert.ok(view.includes("data-in=\"dial\""));
  assert.ok(view.includes('_bazaarHTML()'));
  /* 负控制一：`apps/` 下没有凭空多出 `bazaar` App（用户口径：并进去） */
  assert.ok(!/'(bazaar|darknet)'\s*[,:]/m.test(readFileSync(new URL('../config/apps.js', import.meta.url), 'utf8')),
    'darknet/bazaar 不许被注册成桌面 App');
  /* 负控制二：提示文案用的就是内核那两个暗号，不许另编 */
  assert.equal(BAZAAR_DIAL_HINT, DARKNET_DIAL_CODES.join(' / '));
});