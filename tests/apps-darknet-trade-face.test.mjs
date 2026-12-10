/* tests/apps-darknet-trade-face.test.mjs — R28-BO3 暗市交易可玩面
 * 覆盖六件事（浏览/下单/信誉/余额核对/订单状态/风险拦截）+ 六条纪律 + 引擎真接线。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
    TRADE_VERSION,
    ORDER_STATUS,
    REPUTATION_FLOOR,
    REPUTATION_MAX,
    createTradeState,
    normalizeTradeState,
    browseItems,
    balanceOf,
    orderStateOf,
    placeOrder,
    pickupOrder,
    cancelOrder,
    reputationOf,
    riskBlock,
    riskClear,
    tradeLine,
    darknetTradeSelfCheck
} from '../apps/darknet/darknet-trade-face.js';

const FACE = new URL('../apps/darknet/darknet-trade-face.js', import.meta.url);
const ENGINE = new URL('../apps/darknet/darknet-bizarre-bazaar-engine.js', import.meta.url);

function baseItems() {
    return [
        { id: 'sim', name: '黑卡SIM', price: 500, stock: 2 },
        { id: 'log', name: '监控日志', price: 1200, stock: 0 },
        { id: 'cham', name: '变色探员', price: 800, stock: 5 }
    ];
}
function base(spec) {
    return createTradeState(Object.assign({ wallet: 1000, items: baseItems() }, spec));
}

test('BO3-1 自检没有遗留问题', () => {
    const report = darknetTradeSelfCheck();
    assert.equal(report.ok, true, '自检问题：' + JSON.stringify(report.problems));
    assert.deepEqual(report.problems, []);
    assert.match(report.line, /暗市：余额 300/);
});

test('BO3-2 常量与状态集冻结', () => {
    assert.equal(TRADE_VERSION, 1);
    assert.deepEqual([...ORDER_STATUS], ['pending', 'picked', 'cancelled']);
    assert.ok(Object.isFrozen(ORDER_STATUS));
    assert.equal(REPUTATION_FLOOR, 40);
    assert.equal(REPUTATION_MAX, 100);
});

test('BO3-3 空态：余额未给、货架空、订单零、信誉满', () => {
    const empty = createTradeState();
    assert.equal(empty.wallet, null);
    assert.deepEqual(empty.items, []);
    assert.deepEqual(empty.orders, []);
    assert.equal(empty.reputation.score, REPUTATION_MAX);
    assert.equal(empty.reputation.delivered, 0);
    assert.equal(empty.blocked, null);
    const line = tradeLine(empty);
    assert.match(line, /余额 \(未给\)/);
    assert.match(line, /在售 0 件/);
    assert.match(line, /待提货 0 单/);
});

test('BO3-4 浏览：卖光与买得起分开标，在售计数不含卖光', () => {
    const view = browseItems(base());
    assert.equal(view.onSale, 2);
    assert.equal(view.rows.length, 3);
    const log = view.rows.find((r) => r.id === 'log');
    assert.equal(log.soldOut, true);
    assert.equal(log.affordable, false);
    assert.equal(log.canBuy, false);
    const sim = view.rows.find((r) => r.id === 'sim');
    assert.equal(sim.soldOut, false);
    assert.equal(sim.affordable, true);
    assert.equal(sim.canBuy, true);
    assert.equal(view.line, '暗市：余额 1000 · 在售 2 / 3 件');
});

test('BO3-5 浏览：钱不够时 affordable 与 canBuy 都为假', () => {
    const view = browseItems(base({ wallet: 300 }));
    assert.equal(view.onSale, 2);
    assert.ok(view.rows.every((r) => r.affordable === false));
    assert.ok(view.rows.every((r) => r.canBuy === false));
});

test('BO3-6 浏览与余额：没给余额就不假装买得起', () => {
    const noWallet = createTradeState({ items: baseItems() });
    const view = browseItems(noWallet);
    assert.equal(view.wallet, null);
    assert.match(view.line, /余额 \(未给\)/);
    assert.ok(view.rows.every((r) => r.affordable === false));
    const bal = balanceOf(noWallet);
    assert.equal(bal.wallet, null);
    assert.match(bal.line, /余额 \(未给\)/);
});

test('BO3-7 下单成功：扣钱扣库存、订单 pending、回执带码', () => {
    const res = placeOrder(base(), 'sim', { orderId: 'o1', code: 'CAB_1111', at: 10 });
    assert.equal(res.ok, true);
    assert.equal(res.reason, 'ok');
    assert.equal(res.state.wallet, 500);
    assert.equal(res.state.items.find((i) => i.id === 'sim').stock, 1);
    assert.equal(res.order.status, 'pending');
    assert.equal(res.order.code, 'CAB_1111');
    assert.equal(res.receipt.kind, 'order');
    assert.equal(res.receipt.price, 500);
    assert.equal(res.receipt.wallet, 500);
    assert.equal(res.receipt.code, 'CAB_1111');
    assert.equal(res.state.orders.length, 1);
});

test('BO3-8 下单：没 orderId 直接拒；给了空提货码也允许（码后补）', () => {
    const noId = placeOrder(base(), 'sim', { code: 'CAB_1' });
    assert.equal(noId.ok, false);
    assert.equal(noId.reason, 'no-order-id');
    assert.equal(noId.state.wallet, 1000, '拒收不许有副作用');
    const noCode = placeOrder(base(), 'sim', { orderId: 'o1' });
    assert.equal(noCode.ok, true);
    assert.equal(noCode.order.code, '');
});

test('BO3-9 下单：同 orderId 再来一次是 duplicate-order，不覆盖旧单', () => {
    const first = placeOrder(base(), 'sim', { orderId: 'o1', code: 'CAB_1' });
    assert.equal(first.ok, true);
    const dup = placeOrder(first.state, 'sim', { orderId: 'o1', code: 'CAB_2' });
    assert.equal(dup.ok, false);
    assert.equal(dup.reason, 'duplicate-order');
    assert.equal(dup.state.wallet, 500, '重复单不许再扣一次钱');
    assert.equal(dup.state.orders.length, 1);
    assert.equal(dup.state.items.find((i) => i.id === 'sim').stock, 1, '重复单不许再扣一件库存');
    assert.equal(dup.state.orders[0].code, 'CAB_1', '旧单的提货码不许被新码顶掉');
});

test('BO3-10 下单：卖光与钱不够是两个理由，不混成一个', () => {
    const soldOut = placeOrder(base(), 'log', { orderId: 'o1', code: 'C' });
    assert.equal(soldOut.reason, 'out-of-stock');
    const richButSoldOut = placeOrder(base({ wallet: 9999 }), 'log', { orderId: 'o2', code: 'C' });
    assert.equal(richButSoldOut.reason, 'out-of-stock');
    const poor = placeOrder(base({ wallet: 400 }), 'sim', { orderId: 'o3', code: 'C' });
    assert.equal(poor.reason, 'insufficient-funds');
    assert.equal(poor.state.wallet, 400);
    const missing = placeOrder(base(), 'ghost', { orderId: 'o4', code: 'C' });
    assert.equal(missing.reason, 'item-not-found');
});

test('BO3-11 下单：余额未知不许下单（不把 null 当 0 也不当无限）', () => {
    const res = placeOrder(createTradeState({ items: baseItems() }), 'sim', { orderId: 'o1', code: 'C' });
    assert.equal(res.ok, false);
    assert.equal(res.reason, 'balance-unknown');
});

test('BO3-12 信誉门槛：低于 40 不许下单，读数点名', () => {
    const low = normalizeTradeState({ wallet: 900, items: baseItems(), reputation: { score: 10 } });
    const res = placeOrder(low, 'sim', { orderId: 'o1', code: 'C' });
    assert.equal(res.reason, 'reputation-too-low');
    const rep = reputationOf(low);
    assert.equal(rep.score, 10);
    assert.equal(rep.canOrder, false);
    assert.equal(rep.floor, 40);
    assert.match(rep.line, /低于门槛，不许下单/);
    const good = reputationOf(base());
    assert.equal(good.canOrder, true);
    assert.doesNotMatch(good.line, /低于门槛/);
});

test('BO3-13 风险拦截：硬闸期间任何下单都拒，且不产生副作用', () => {
    const blocked = riskBlock(base(), '交易对手被风控', 7);
    assert.equal(blocked.ok, true);
    assert.equal(blocked.state.blocked.reason, '交易对手被风控');
    assert.equal(blocked.state.blocked.at, 7);
    const res = placeOrder(blocked.state, 'sim', { orderId: 'o1', code: 'C' });
    assert.equal(res.reason, 'risk-blocked');
    assert.equal(res.state.wallet, 1000);
    assert.equal(res.state.orders.length, 0);
    const view = browseItems(blocked.state);
    assert.equal(view.blocked, '交易对手被风控');
    assert.ok(view.rows.every((r) => r.canBuy === false));
    assert.match(view.line, /余额 1000/);
});

test('BO3-14 风险拦截：无理由拒收、重复拦截点名、解闸要有闸', () => {
    const noReason = riskBlock(base(), '   ');
    assert.equal(noReason.ok, false);
    assert.equal(noReason.reason, 'no-reason');
    const blocked = riskBlock(base(), '异常登录');
    const again = riskBlock(blocked.state, '再来一次');
    assert.equal(again.ok, false);
    assert.equal(again.reason, 'already-blocked');
    assert.equal(again.state.blocked.reason, '异常登录', '重复拦截不许改掉原由');
    const cleared = riskClear(blocked.state);
    assert.equal(cleared.ok, true);
    assert.equal(cleared.state.blocked, null);
    const nothingToClear = riskClear(base());
    assert.equal(nothingToClear.ok, false);
    assert.equal(nothingToClear.reason, 'not-blocked');
});

test('BO3-15 提货：码对上才放行，信誉 +2 且提货数 +1', () => {
    const placed = placeOrder(base(), 'sim', { orderId: 'o1', code: 'CAB_1111', at: 10 });
    const res = pickupOrder(placed.state, 'o1', 'CAB_1111', 11);
    assert.equal(res.ok, true);
    assert.equal(res.order.status, 'picked');
    assert.equal(res.receipt.kind, 'pickup');
    assert.equal(res.receipt.at, 11);
    assert.equal(res.receipt.score, 100);
    assert.equal(res.state.reputation.delivered, 1);
});

test('BO3-16 提货：码不对不放行（放行等于偷东西）', () => {
    const placed = placeOrder(base(), 'sim', { orderId: 'o1', code: 'CAB_1111' });
    const res = pickupOrder(placed.state, 'o1', 'CAB_9999');
    assert.equal(res.ok, false);
    assert.equal(res.reason, 'wrong-code');
    assert.equal(res.state.orders[0].status, 'pending', '错码不改订单状态');
    assert.equal(res.state.reputation.delivered, 0);
    const missing = pickupOrder(placed.state, 'o9', 'CAB_1111');
    assert.equal(missing.reason, 'not-found');
});

test('BO3-17 订单状态只走 pending 到 picked 或 cancelled：重复提货与提废单都是 not-pending', () => {
    const placed = placeOrder(base(), 'sim', { orderId: 'o1', code: 'CAB_1111' });
    const picked = pickupOrder(placed.state, 'o1', 'CAB_1111');
    assert.equal(pickupOrder(picked.state, 'o1', 'CAB_1111').reason, 'not-pending');
    const cancelled = cancelOrder(placed.state, 'o1');
    assert.equal(pickupOrder(cancelled.state, 'o1', 'CAB_1111').reason, 'not-pending');
    assert.equal(cancelOrder(cancelled.state, 'o1').reason, 'not-pending');
    assert.equal(orderStateOf(placed.state, 'o1').order.status, 'pending');
    assert.equal(orderStateOf(cancelled.state, 'o1').order.status, 'cancelled');
    const absent = orderStateOf(placed.state, 'o9');
    assert.equal(absent.ok, false);
    assert.equal(absent.reason, 'not-found');
});

test('BO3-18 取消：退款、回补库存、信誉 -10', () => {
    const placed = placeOrder(base(), 'sim', { orderId: 'o1', code: 'CAB_1' });
    const res = cancelOrder(placed.state, 'o1', 12);
    assert.equal(res.ok, true);
    assert.equal(res.order.status, 'cancelled');
    assert.equal(res.receipt.kind, 'cancel');
    assert.equal(res.receipt.refund, 500);
    assert.equal(res.receipt.at, 12);
    assert.equal(res.state.wallet, 1000);
    assert.equal(res.state.items.find((i) => i.id === 'sim').stock, 2);
    assert.equal(res.state.reputation.score, 90);
    assert.equal(res.state.reputation.cancelled, 1);
});

test('BO3-19 余额核对：余额、在途、已花三笔分开', () => {
    const placed = placeOrder(base(), 'sim', { orderId: 'o1', code: 'CAB_1' });
    const pendingView = balanceOf(placed.state);
    assert.equal(pendingView.wallet, 500);
    assert.equal(pendingView.pending, 500);
    assert.equal(pendingView.spent, 0);
    assert.equal(pendingView.orders, 1);
    assert.equal(pendingView.pendingOrders, 1);
    assert.equal(pendingView.line, '余额 500 · 在途 500 · 已花 0');
    const pickedView = balanceOf(pickupOrder(placed.state, 'o1', 'CAB_1').state);
    assert.equal(pickedView.pending, 0);
    assert.equal(pickedView.spent, 500);
    const cancelledView = balanceOf(cancelOrder(placed.state, 'o1').state);
    assert.equal(cancelledView.wallet, 1000);
    assert.equal(cancelledView.pending, 0);
    assert.equal(cancelledView.spent, 0);
});

test('BO3-20 归一：脏货脏单丢弃、重复 id 留第一条、库存读不到不补 0', () => {
    const dirty = normalizeTradeState({
        wallet: 100,
        items: [
            { id: 'a', name: 'A', price: 10, stock: 2 },
            { id: 'a', name: 'A2', price: 20, stock: 3 },
            { name: '没有 id', price: 5 },
            { id: 'b', name: '没有价' },
            { id: 'c', name: 'C', price: 7 }
        ],
        orders: [
            { orderId: 'x', itemId: 'a', price: 10, status: 'weird', at: 3 },
            { itemId: 'a' },
            {}
        ],
        reputation: { score: 150, delivered: -3, cancelled: 2 },
        blocked: { at: 5 }
    });
    assert.equal(dirty.items.length, 2);
    assert.equal(dirty.items.find((i) => i.id === 'a').price, 10, '同 id 留第一条');
    assert.equal(dirty.items.find((i) => i.id === 'c').stock, null, '库存读不到就是 null，不补 0');
    assert.equal(dirty.orders.length, 1);
    assert.equal(dirty.orders[0].status, 'pending', '认不出的状态回落到 pending');
    assert.equal(dirty.orders[0].at, 3);
    assert.equal(dirty.reputation.score, 100, '信誉上限 100');
    assert.equal(dirty.reputation.delivered, 0, '负数次数归零');
    assert.equal(dirty.reputation.cancelled, 2);
    assert.equal(dirty.blocked, null, '没有理由的拦截不算拦截');
    assert.equal(normalizeTradeState({ reputation: { score: -20 } }).reputation.score, 0, '信誉下限 0');
});

test('BO3-21 一行读数：在售件数、待提货单数、信誉、风控都要露出来', () => {
    const placed = placeOrder(base(), 'sim', { orderId: 'o1', code: 'CAB_1' });
    const line = tradeLine(placed.state);
    assert.match(line, /余额 500/);
    assert.match(line, /在售 2 件/);
    assert.match(line, /待提货 1 单/);
    assert.match(line, /信誉 100/);
    assert.doesNotMatch(line, /风控拦截/);
    const blocked = riskBlock(placed.state, '异常登录');
    assert.match(tradeLine(blocked.state), /已被风控拦截（异常登录）/);
});

test('BO3-22 引擎真接线：自检挂实例、下单走面、读数可查', async () => {
    const face = readFileSync(FACE, 'utf8');
    assert.match(face, /export function placeOrder/, '面必须导出下单');
    assert.match(face, /export function darknetTradeSelfCheck/, '面必须自带自检');
    const engine = readFileSync(ENGINE, 'utf8');
    assert.match(engine, /from '\.\/darknet-trade-face\.js'/, '引擎必须真的 import 面');
    assert.match(engine, /this\.surfaceCheck = darknetTradeSelfCheck\(\)/, '构造期跑一次面自检');
    assert.match(engine, /placeOrder\(ledger, itemId/, '下单必须走面的六道闸');
    assert.match(engine, /tradeReport\(\)/, '要给页眉留读数入口');

    const mod = await import('../apps/darknet/darknet-bizarre-bazaar-engine.js');
    const engineInstance = new mod.default();
    assert.equal(engineInstance.surfaceCheck.ok, true);
    engineInstance.verifyAccessCode('*#0666#', 14);
    const bought = engineInstance.purchaseItem('item_surveillance_log', 2500);
    assert.equal(bought.success, true);
    assert.ok(bought.order.lockerPickupCode.startsWith('CAB_'));
    const report = engineInstance.tradeReport();
    assert.equal(report.surfaceOk, true);
    assert.equal(report.balance.wallet, 1300);
    assert.equal(report.balance.pending, 1200);
    assert.match(report.line, /待提货 1 单/);
    const again = engineInstance.purchaseItem('item_surveillance_log', 2500);
    assert.equal(again.success, false, '库存 1 件卖完就不许再卖');
});
