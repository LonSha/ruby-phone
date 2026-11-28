/* ============================================================
 * dual-domain-space-darknet-market.js — [v4.138.0 · V21-R12]
 * 双域隔离空间与绝密暗网黑市交易终端 (Dual-Domain Darknet Market)
 * ------------------------------------------------------------
 * 1. 伪装密码切换影子私密空间 (Shadow Space Seamless Switcher)
 * 2. 加密暗网黑市商品与情报交易 (Crypto Darknet Market)
 * 3. 虚拟加密代币流水与绝密信箱 (Encrypted Dead-Drop Mailbox)
 *
 * [v4.217.0 重构] 商品表、余额判定、交付物构造全部下沉 darknet-core.js。
 *   本件只负责「取一次 Date.now() 交给内核」与写状态。
 * ============================================================ */
import { createMarketState, marketVerdictOf, marketDeliveryOf } from './darknet-core.js';

export function createDarknetMarketState() {
    return createMarketState();
}

export function purchaseDarknetItem(state, itemId) {
    const verdict = marketVerdictOf(state, itemId);
    if (!verdict.success) return { success: false, reason: verdict.reason };
    state.cryptoBalance -= verdict.item.price;
    verdict.item.purchased = true;
    state.deadDropInbox.push(marketDeliveryOf(verdict.item, Date.now()));
    return { success: true, item: verdict.item, remainingBalance: state.cryptoBalance };
}
