/**
 * 深夜暗网双域集市与匿名加密信道 (Darknet Bizarre Bazaar Engine)
 * 支持拨号暗号 (*#0666#) 激活、午夜限时上架机密情报道具、加密购买与寄存柜提货机制
 *
 * [v4.217.0 重构] 本件退化为**薄壳**：判定与读数全部在 darknet-core.js（零时间/零随机）。
 *   这里只做两件事：
 *     ① 把「现在几点」「随机四位」从宿主取来，作为参数交给内核；
 *     ② 持有可变状态（stock 递减、orderHistory 追加）。
 *   修前本文件里 Date.now() 出现 2 次、Math.random() 1 次，直接写在业务分支里，
 *   导致提货码与订单时间无法冻结 ⇒ 「午夜限时」「寄存柜提货码」两条规则都测不到。
 */
import {
    DARKNET_BAZAAR_CATALOG,
    bazaarAccessOf,
    listingOf,
    orderVerdictOf,
    decrementStock,
    pickupCodeOf,
    orderOf,
    receiptOf
} from './darknet-core.js';
import {
    createTradeState,
    normalizeTradeState,
    placeOrder,
    balanceOf,
    reputationOf,
    tradeLine,
    darknetTradeSelfCheck
} from './darknet-trade-face.js';

export class DarknetBizarreBazaarEngine {
    constructor() {
        this.unlocked = false;
        /* 货架是常量（栈里那份），状态另存 —— 源直接改共享常量会污染同页第二个实例。 */
        this.bazaarItems = DARKNET_BAZAAR_CATALOG.map((item) => ({ ...item }));
        this.orderHistory = [];
        /* 交易面：本引擎自己跑一次面自检，并把玩家账（余额/订单/信誉/风控）挂成实例状态。 */
        this.surfaceCheck = darknetTradeSelfCheck();
        this.tradeState = createTradeState({ items: this.bazaarItems });
    }
    /**
     * 校验拨号盘暗号或深夜时间以解锁暗网
     */
    verifyAccessCode(dialCode, currentHour = 2) {
        const verdict = bazaarAccessOf(dialCode, currentHour);
        if (verdict.unlocked) {
            this.unlocked = true;
            return { unlocked: true, portalBanner: verdict.portalBanner, theme: verdict.theme };
        }
        return { unlocked: false, reason: verdict.reason };
    }
    /**
     * 获取暗网货架
     */
    getMarketListing() {
        if (!this.unlocked) return [];
        return this.bazaarItems.map((item) => ({ ...item }));
    }
    /**
     * 匿名拍下机密商品
     */
    purchaseItem(itemId, buyerWalletBalance = 2000) {
        const verdict = orderVerdictOf(this.unlocked, this.bazaarItems, itemId, buyerWalletBalance);
        if (!verdict.success) return { success: false, reason: verdict.reason };
        const now = Date.now();
        const pickupCode = pickupCodeOf(1000 + Math.floor(Math.random() * 9000));
        /* 下单走交易面的六道闸：订单状态、余额三笔、重复单、风控都在那一侧归一。 */
        const ledger = normalizeTradeState({
            wallet: buyerWalletBalance,
            items: this.bazaarItems,
            orders: this.tradeState.orders,
            reputation: this.tradeState.reputation,
            blocked: this.tradeState.blocked
        });
        const placed = placeOrder(ledger, itemId, { orderId: 'onion_order_' + now, code: pickupCode, at: now });
        if (!placed.ok) return { success: false, reason: placed.reason };
        this.bazaarItems = decrementStock(this.bazaarItems, itemId);
        this.tradeState = placed.state;
        const order = orderOf({
            item: verdict.item,
            orderId: placed.order.orderId,
            pickupCode,
            orderedAt: now
        });
        this.orderHistory.push(order);
        return { success: true, order, smsReceiptPrompt: receiptOf(order) };
    }
    /** 交易面读数：余额三笔 + 信誉 + 一行总览（给暗网页眉用，不产生副作用）。 */
    tradeReport() {
        const rep = reputationOf(this.tradeState);
        return {
            line: tradeLine(this.tradeState),
            balance: balanceOf(this.tradeState),
            reputation: rep,
            surfaceOk: this.surfaceCheck.ok
        };
    }
}

export default DarknetBizarreBazaarEngine;
