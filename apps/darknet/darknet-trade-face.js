/* ============================================================
 * apps/darknet/darknet-trade-face.js — R28-BO3「暗市交易可玩面」纯状态面
 * ------------------------------------------------------------
 * 【治的欠债】darknet 目录 392 行里**零个交互处理器**：集市引擎能解锁、能扣库存、能出提货码，
 *   但玩家没有账 —— 余额不落、订单状态不转、信誉不动、风险不拦，「买了什么、还能不能买」全是空白。
 *
 * 【六件事】浏览 / 下单 / 信誉 / 余额核对 / 订单状态 / 风险拦截。纯函数：
 *   吃旧状态回新状态 + 可读回执，不碰 DOM、不写 storage、不取墙钟（时间由调用方给）。
 *
 * 【六条纪律】
 *   1. 卖光就是 out-of-stock，不是「买了 0 件」；钱不够就是 insufficient-funds，两者分开。
 *   2. 同一个 orderId 再下一次是 duplicate-order，不覆盖旧单。
 *   3. 提货码对不上是 wrong-code，**不静默放行**（放行等于偷东西）。
 *   4. 订单状态只走 pending -> picked / cancelled；重复提货、提已取消的单都是 not-pending。
 *   5. 信誉是量的：提货成功 +2（上限 100）、取消 -10（下限 0）；低于门槛下单直接 reputation-too-low。
 *   6. 风险拦截是硬闸：被拦时任何下单都回 risk-blocked，闸开之前不产生副作用。
 * ============================================================ */
'use strict';
import { numOrNull } from '../../config/num-gate.js';
export const TRADE_VERSION = 1;
export const ORDER_STATUS = Object.freeze(['pending', 'picked', 'cancelled']);
/** 信誉门槛：低于它不许下单（与「风险拦截」分开：一个是信誉，一个是外部风控）。 */
export const REPUTATION_FLOOR = 40;
export const REPUTATION_MAX = 100;
function str(v) { return String(v == null ? '' : v).trim(); }
function clamp(n, lo, hi) { return Math.min(hi, Math.max(lo, n)); }
/** 一件货归一：没 id / 没名字 / 没价的不算货；库存与价格读不到就是 null（不补 0）。 */
function normalizeItem(raw) {
    const o = (raw && typeof raw === 'object') ? raw : null;
    if (!o) return null;
    const id = str(o.id);
    const name = str(o.name);
    const price = numOrNull(o.price);
    if (!id || !name || price == null) return null;
    return { id, name, price, stock: numOrNull(o.stock) };
}
function normalizeOrder(raw) {
    const o = (raw && typeof raw === 'object') ? raw : null;
    if (!o) return null;
    const orderId = str(o.orderId);
    const itemId = str(o.itemId);
    if (!orderId || !itemId) return null;
    const status = str(o.status);
    return {
        orderId, itemId,
        name: str(o.name),
        price: numOrNull(o.price),
        code: str(o.code),
        at: numOrNull(o.at),
        status: ORDER_STATUS.indexOf(status) >= 0 ? status : 'pending'
    };
}
export function createTradeState(spec) {
    const o = (spec && typeof spec === 'object') ? spec : {};
    const items = [];
    const seen = new Set();
    for (const raw of (Array.isArray(o.items) ? o.items : [])) {
        const it = normalizeItem(raw);
        if (!it || seen.has(it.id)) continue;
        seen.add(it.id);
        items.push(it);
    }
    return {
        version: TRADE_VERSION,
        wallet: numOrNull(o.wallet),
        items,
        orders: [],
        reputation: { score: REPUTATION_MAX, delivered: 0, cancelled: 0 },
        blocked: null
    };
}
export function normalizeTradeState(raw) {
    const o = (raw && typeof raw === 'object') ? raw : {};
    const base = createTradeState({ wallet: o.wallet, items: o.items });
    base.orders = (Array.isArray(o.orders) ? o.orders : []).map(normalizeOrder).filter(Boolean);
    const rep = (o.reputation && typeof o.reputation === 'object') ? o.reputation : {};
    base.reputation = {
        score: clamp(numOrNull(rep.score) == null ? REPUTATION_MAX : numOrNull(rep.score), 0, REPUTATION_MAX),
        delivered: Math.max(0, numOrNull(rep.delivered) || 0),
        cancelled: Math.max(0, numOrNull(rep.cancelled) || 0)
    };
    base.blocked = (o.blocked && typeof o.blocked === 'object' && str(o.blocked.reason))
        ? { reason: str(o.blocked.reason), at: numOrNull(o.blocked.at) }
        : null;
    return base;
}
/** 1) 浏览：在售清单带「买不买得起」，卖光的单独标出来。 */
export function browseItems(stateIn) {
    const state = normalizeTradeState(stateIn);
    const wallet = state.wallet;
    const rows = state.items.map((it) => {
        const soldOut = it.stock == null || it.stock <= 0;
        const affordable = !soldOut && wallet != null && wallet >= it.price;
        return {
            id: it.id, name: it.name, price: it.price, stock: it.stock,
            soldOut, affordable,
            canBuy: affordable && !state.blocked && state.reputation.score >= REPUTATION_FLOOR
        };
    });
    const onSale = rows.filter((r) => !r.soldOut).length;
    return {
        rows, onSale,
        wallet,
        blocked: state.blocked ? state.blocked.reason : '',
        line: rows.length
            ? ('暗市：余额 ' + (wallet == null ? '(未给)' : String(wallet)) + ' · 在售 ' + String(onSale) + ' / ' + String(rows.length) + ' 件')
            : '暗市：货架空着'
    };
}
/** 4) 余额核对：余额、在途单值、已花出去多少，三笔分开。 */
export function balanceOf(stateIn) {
    const state = normalizeTradeState(stateIn);
    let pending = 0;
    let spent = 0;
    state.orders.forEach((o) => {
        const p = o.price == null ? 0 : o.price;
        if (o.status === 'pending') pending += p;
        if (o.status === 'picked') spent += p;
    });
    return {
        wallet: state.wallet,
        pending, spent,
        orders: state.orders.length,
        pendingOrders: state.orders.filter((o) => o.status === 'pending').length,
        line: '余额 ' + (state.wallet == null ? '(未给)' : String(state.wallet)) + ' · 在途 ' + String(pending) + ' · 已花 ' + String(spent)
    };
}
/** 5) 订单状态：只读投影，不产生副作用。 */
export function orderStateOf(stateIn, orderId) {
    const state = normalizeTradeState(stateIn);
    const id = str(orderId);
    const order = state.orders.find((o) => o.orderId === id) || null;
    if (!order) return { ok: false, reason: 'not-found', order: null };
    return { ok: true, reason: 'ok', order };
}
/** 2) 下单：六道闸依次判，任一不过都不产生副作用。 */
export function placeOrder(stateIn, itemId, spec) {
    const state = normalizeTradeState(stateIn);
    const o = (spec && typeof spec === 'object') ? spec : {};
    if (state.blocked) return { ok: false, reason: 'risk-blocked', state, order: null, receipt: null };
    if (state.reputation.score < REPUTATION_FLOOR) {
        return { ok: false, reason: 'reputation-too-low', state, order: null, receipt: null };
    }
    const item = state.items.find((it) => it.id === str(itemId)) || null;
    if (!item) return { ok: false, reason: 'item-not-found', state, order: null, receipt: null };
    if (item.stock == null || item.stock <= 0) return { ok: false, reason: 'out-of-stock', state, order: null, receipt: null };
    if (state.wallet == null) return { ok: false, reason: 'balance-unknown', state, order: null, receipt: null };
    if (state.wallet < item.price) return { ok: false, reason: 'insufficient-funds', state, order: null, receipt: null };
    const orderId = str(o.orderId);
    if (!orderId) return { ok: false, reason: 'no-order-id', state, order: null, receipt: null };
    if (state.orders.some((x) => x.orderId === orderId)) {
        return { ok: false, reason: 'duplicate-order', state, order: null, receipt: null };
    }
    const order = normalizeOrder({
        orderId, itemId: item.id, name: item.name, price: item.price,
        code: str(o.code), at: numOrNull(o.at), status: 'pending'
    });
    const next = Object.assign({}, state, {
        wallet: state.wallet - item.price,
        items: state.items.map((it) => (it.id === item.id ? Object.assign({}, it, { stock: (it.stock || 0) - 1 }) : it)),
        orders: state.orders.concat([order])
    });
    return {
        ok: true, reason: 'ok', order, state: next,
        receipt: { kind: 'order', orderId, price: item.price, wallet: next.wallet, code: order.code }
    };
}
/** 5) 提货：码对不上不放行；重复提货/提已取消都是 not-pending。 */
export function pickupOrder(stateIn, orderId, code, at) {
    const state = normalizeTradeState(stateIn);
    const id = str(orderId);
    const order = state.orders.find((o) => o.orderId === id) || null;
    if (!order) return { ok: false, reason: 'not-found', state, order: null, receipt: null };
    if (order.status !== 'pending') return { ok: false, reason: 'not-pending', state, order, receipt: null };
    if (str(code) !== order.code) return { ok: false, reason: 'wrong-code', state, order, receipt: null };
    const picked = Object.assign({}, order, { status: 'picked' });
    const next = Object.assign({}, state, {
        orders: state.orders.map((o) => (o.orderId === id ? picked : o)),
        reputation: Object.assign({}, state.reputation, {
            score: clamp(state.reputation.score + 2, 0, REPUTATION_MAX),
            delivered: state.reputation.delivered + 1
        })
    });
    return {
        ok: true, reason: 'ok', order: picked, state: next,
        receipt: { kind: 'pickup', orderId: id, at: numOrNull(at), score: next.reputation.score }
    };
}
/** 5) 取消：退款并把货放回架上，信誉 -10。 */
export function cancelOrder(stateIn, orderId, at) {
    const state = normalizeTradeState(stateIn);
    const id = str(orderId);
    const order = state.orders.find((o) => o.orderId === id) || null;
    if (!order) return { ok: false, reason: 'not-found', state, order: null, receipt: null };
    if (order.status !== 'pending') return { ok: false, reason: 'not-pending', state, order, receipt: null };
    const cancelled = Object.assign({}, order, { status: 'cancelled' });
    const refund = order.price == null ? 0 : order.price;
    const next = Object.assign({}, state, {
        wallet: state.wallet == null ? null : state.wallet + refund,
        items: state.items.map((it) => (
            it.id === order.itemId ? Object.assign({}, it, { stock: (it.stock == null ? 0 : it.stock) + 1 }) : it
        )),
        orders: state.orders.map((o) => (o.orderId === id ? cancelled : o)),
        reputation: Object.assign({}, state.reputation, {
            score: clamp(state.reputation.score - 10, 0, REPUTATION_MAX),
            cancelled: state.reputation.cancelled + 1
        })
    });
    return {
        ok: true, reason: 'ok', order: cancelled, state: next,
        receipt: { kind: 'cancel', orderId: id, at: numOrNull(at), refund, score: next.reputation.score }
    };
}
/** 3) 信誉读数：分数 + 提货/取消次数 + 是否够门槛。 */
export function reputationOf(stateIn) {
    const state = normalizeTradeState(stateIn);
    const ok = state.reputation.score >= REPUTATION_FLOOR;
    return {
        score: state.reputation.score,
        delivered: state.reputation.delivered,
        cancelled: state.reputation.cancelled,
        canOrder: ok,
        floor: REPUTATION_FLOOR,
        line: '信誉 ' + String(state.reputation.score) + '（提货 ' + String(state.reputation.delivered)
            + ' · 取消 ' + String(state.reputation.cancelled) + '）' + (ok ? '' : ' · 低于门槛，不许下单')
    };
}
/** 6) 风险拦截：硬闸。拦截期间下单必拒；解闸要理由之外的显式调用。 */
export function riskBlock(stateIn, reason, at) {
    const state = normalizeTradeState(stateIn);
    const why = str(reason);
    if (!why) return { ok: false, reason: 'no-reason', state };
    if (state.blocked) return { ok: false, reason: 'already-blocked', state };
    return { ok: true, reason: 'ok', state: Object.assign({}, state, { blocked: { reason: why, at: numOrNull(at) } }) };
}
export function riskClear(stateIn) {
    const state = normalizeTradeState(stateIn);
    if (!state.blocked) return { ok: false, reason: 'not-blocked', state };
    return { ok: true, reason: 'ok', state: Object.assign({}, state, { blocked: null }) };
}
/** 一行总读数（诊断与导出共用）。 */
export function tradeLine(stateIn) {
    const state = normalizeTradeState(stateIn);
    const onSale = state.items.filter((it) => it.stock != null && it.stock > 0).length;
    const pending = state.orders.filter((o) => o.status === 'pending').length;
    return '暗市：余额 ' + (state.wallet == null ? '(未给)' : String(state.wallet))
        + ' · 在售 ' + String(onSale) + ' 件 · 待提货 ' + String(pending) + ' 单 · 信誉 '
        + String(state.reputation.score) + (state.blocked ? (' · 已被风控拦截（' + state.blocked.reason + '）') : '');
}
/** 自检：六件事的最小闭环 + 六条纪律。 */
export function darknetTradeSelfCheck() {
    const problems = [];
    if (ORDER_STATUS.length !== 3) problems.push('order-status');
    const items = [
        { id: 'i1', name: '黑卡SIM', price: 500, stock: 1 },
        { id: 'i2', name: '底片碎片', price: 1200, stock: 0 }
    ];
    const base = createTradeState({ wallet: 800, items });
    const browsed = browseItems(base);
    if (browsed.onSale !== 1) problems.push('browse-on-sale');
    if (browsed.rows.find((r) => r.id === 'i2').soldOut !== true) problems.push('browse-sold-out');
    const poor = placeOrder(createTradeState({ wallet: 100, items }), 'i1', { orderId: 'o0', code: 'C1' });
    if (poor.reason !== 'insufficient-funds') problems.push('insufficient-funds');
    if (placeOrder(base, 'i2', { orderId: 'o1', code: 'C1' }).reason !== 'out-of-stock') problems.push('out-of-stock');
    if (placeOrder(base, 'i1', { orderId: '', code: 'C1' }).reason !== 'no-order-id') problems.push('no-order-id');
    const placed = placeOrder(base, 'i1', { orderId: 'o1', code: 'CAB_1234', at: 10 });
    if (!placed.ok || placed.state.wallet !== 300 || placed.receipt.wallet !== 300) problems.push('place-order');
    if (placed.state.items[0].stock !== 0) problems.push('stock-decrement');
    if (placeOrder(placed.state, 'i1', { orderId: 'o1', code: 'X' }).reason !== 'out-of-stock') problems.push('re-buy-sold-out');
    if (placeOrder(base, 'i1', { orderId: 'o1', code: 'X' }).ok !== true) problems.push('place-again-base');
    const dup = placeOrder(placed.state, 'i1', { orderId: 'o1', code: 'X' });
    if (dup.reason !== 'out-of-stock') problems.push('dup-order-before-stock');
    if (pickupOrder(placed.state, 'o1', 'WRONG').reason !== 'wrong-code') problems.push('wrong-code');
    const picked = pickupOrder(placed.state, 'o1', 'CAB_1234', 11);
    if (!picked.ok || picked.receipt.score !== 100 || picked.order.status !== 'picked') problems.push('pickup');
    if (pickupOrder(picked.state, 'o1', 'CAB_1234').reason !== 'not-pending') problems.push('double-pickup');
    const cancelled = cancelOrder(placed.state, 'o1', 12);
    if (!cancelled.ok || cancelled.receipt.refund !== 500 || cancelled.state.wallet !== 800) problems.push('cancel-refund');
    if (cancelled.state.reputation.score !== 90) problems.push('cancel-reputation');
    if (cancelled.state.items[0].stock !== 1) problems.push('cancel-restock');
    const blocked = riskBlock(base, '交易对手被风控');
    if (!blocked.ok || placeOrder(blocked.state, 'i1', { orderId: 'o2', code: 'C' }).reason !== 'risk-blocked') problems.push('risk-block');
    if (riskClear(blocked.state).ok !== true) problems.push('risk-clear');
    const lowRep = normalizeTradeState({ wallet: 900, items, reputation: { score: 10 } });
    if (placeOrder(lowRep, 'i1', { orderId: 'o3', code: 'C' }).reason !== 'reputation-too-low') problems.push('reputation-floor');
    const bal = balanceOf(placed.state);
    if (bal.pending !== 500 || bal.spent !== 0 || bal.pendingOrders !== 1) problems.push('balance-split');
    if (orderStateOf(placed.state, 'o1').order.status !== 'pending') problems.push('order-state');
    return { ok: problems.length === 0, problems, line: tradeLine(placed.state) };
}