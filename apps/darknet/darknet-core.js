/* ============================================================
 * darknet-core.js — [v4.217.0] 暗网双域 / 集市 / 寄存柜 · 纯函数内核
 * ------------------------------------------------------------
 * 为什么有这个文件：
 *   apps/darknet/ 下原有三件（bizarre-bazaar-engine / dual-domain-vault /
 *   darknet-market）都在业务逻辑里直接取时间与随机数：
 *     internals: Date.now() 16 处、Math.random() 2 处。
 *   后果不是「不好看」，是**无法判定**：
 *     · 寄存柜提货码每次跑都不一样 ⇒ 判据只能写成「有 4 位数字」这种废话；
 *     · 订单时间无法冻结 ⇒ 「午夜限时上架」这条规则永远测不到边界；
 *     · 恐慌抹除的审计流水带时间戳 ⇒ 回放不可复现。
 *
 * 立场（与 annidate-data.js 同一条）：
 *   本件零时间、零随机、零宿主。所有「现在几点」「随机几位」都由调用方
 *   作为参数传进来，内核只做判定与读数。这样每一分支都能被钉死复算。
 *
 * 谁在用：
 *   apps/darknet/*.js 三件薄壳（保留原有导出名与签名），
 *   config/device-runtime.js、phone/domain-engines-mount.js 无需改动。
 * ============================================================ */
'use strict';

import { numOrNull } from '../../config/num-gate.js';
import { toStr } from '../../config/text-face.js';

export const DOMAIN_MODE = Object.freeze({
    PUBLIC: 'public',
    DARKNET: 'darknet',
    PANIC: 'panic'
});

/* 拨号盘暗号：源里三条（*#0666# / *#9981#* / 深夜时段）都是同一件事的不同入口，
 * 这里收成一张表，判定只走一处 —— 源的分散写法导致「同一暗号在集市能进、
 * 在保险箱进不去」这类不一致。 */
export const DARKNET_DIAL_CODES = Object.freeze(['*#0666#', '*#9981#*']);
export const DARKNET_NIGHT_HOURS = Object.freeze([1, 2, 3, 4]);

/* 集市货架：源写在构造函数里，是**常量**而不是状态。
 * 提到内核后，「有什么可买」与「买了几件」分开：前者不变，后者才可变。 */
export const DARKNET_BAZAAR_CATALOG = Object.freeze([
    Object.freeze({ id: 'item_black_sim', name: '不记名加密黑卡SIM', price: 500, category: 'HARDWARE', stock: 3, desc: '具备动态IMEI防嗅探基站功能' }),
    Object.freeze({ id: 'item_surveillance_log', name: '绝密监控底片碎片', price: 1200, category: 'INTEL', stock: 1, desc: '记载了深夜老洋房火灾案的幕后涉案车辆' }),
    Object.freeze({ id: 'item_chameleon_agent', name: '变色龙声纹扰频器', price: 800, category: 'TOOL', stock: 5, desc: '通话时将己方声线伪装为机械电音' })
]);

export const DARKNET_PORTAL_BANNER = 'WELCOME TO ONION BAZAAR // 节点延迟 18ms // 链路全端匿名加密';
export const DARKNET_THEME = 'MATRIX_NEON_GREEN';
export const DARKNET_LOCKER_LOCATION = '地铁1号线终点站3号行李寄存柜';
export const DARKNET_MARKET_ITEMS = Object.freeze([
    Object.freeze({ id: 'item_dossier', name: '关键证人秘密住址情报', price: 5.0 }),
    Object.freeze({ id: 'item_trojan', name: '远程木马监听脚本', price: 8.0 })
]);
export const DARKNET_MARKET_INITIAL_CRYPTO = 15.5;

/** 刻度归一：读不到一律给 null，不给 0（0 在价格/余额里是合法读数）。 */
const money = (v) => numOrNull(v);

/** 暗号 / 深夜时段是否可达暗网。返回判定，不产生副作用。 */
export function bazaarAccessOf(dialCode, currentHour) {
    const code = toStr(dialCode).trim();
    if (DARKNET_DIAL_CODES.includes(code)) {
        return { unlocked: true, by: 'dial', portalBanner: DARKNET_PORTAL_BANNER, theme: DARKNET_THEME };
    }
    const hour = numOrNull(currentHour);
    if (hour !== null && DARKNET_NIGHT_HOURS.includes(hour)) {
        return { unlocked: true, by: 'midnight', portalBanner: DARKNET_PORTAL_BANNER, theme: DARKNET_THEME };
    }
    return { unlocked: false, by: 'none', reason: 'INVALID_DIAL_HASH_OR_NOT_MIDNIGHT' };
}

/** 货架深拷贝（源用 map({...item})，行为保持一致）。 */
export function listingOf(unlocked, catalog = DARKNET_BAZAAR_CATALOG) {
    if (!unlocked) return [];
    return catalog.map((item) => ({ ...item }));
}

/** 提货码格式化：随机四位由调用方给（source 里是 Math.floor(1000 + rnd*9000)）。 */
export function pickupCodeOf(fourDigit) {
    const n = numOrNull(fourDigit);
    const safe = (n === null) ? 0 : Math.floor(Math.abs(n)) % 10000;
    return 'CAB_' + String(safe).padStart(4, '0');
}

/** 下单判定：**只看能不能买**，不改货架、不写历史。 */
export function orderVerdictOf(unlocked, catalog, itemId, walletBalance) {
    if (!unlocked) return { success: false, reason: 'BAZAAR_NOT_ACCESSIBLE' };
    const list = Array.isArray(catalog) ? catalog : [];
    const item = list.find((i) => i && i.id === itemId);
    if (!item) return { success: false, reason: 'ITEM_NOT_FOUND' };
    const stock = numOrNull(item.stock);
    if (stock === null || stock <= 0) return { success: false, reason: 'ITEM_OUT_OF_STOCK' };
    const balance = money(walletBalance);
    const price = money(item.price);
    if (balance === null || price === null) return { success: false, reason: 'INSUFFICIENT_FUNDS' };
    if (balance < price) return { success: false, reason: 'INSUFFICIENT_FUNDS' };
    return { success: true, item: { ...item } };
}

/** 货架扣一件（返回新数组，不改入参 —— 源的 item.stock -= 1 会污染共享常量）。 */
export function decrementStock(catalog, itemId) {
    const list = Array.isArray(catalog) ? catalog : [];
    return list.map((item) => {
        if (!item || item.id !== itemId) return item;
        const stock = numOrNull(item.stock);
        return { ...item, stock: stock === null ? 0 : Math.max(0, stock - 1) };
    });
}

/** 订单对象：时间与订单号由调用方给（内核不取 now）。 */
export function orderOf({ item, orderId, pickupCode, orderedAt, lockerLocation = DARKNET_LOCKER_LOCATION }) {
    return {
        orderId,
        itemId: item.id,
        itemName: item.name,
        cost: item.price,
        lockerPickupCode: pickupCode,
        lockerLocation,
        status: 'PENDING_PICKUP',
        orderedAt
    };
}

export function receiptOf(order) {
    return '【加密短讯】提货码已投递：前往 ' + order.lockerLocation + '，凭码 ' + order.lockerPickupCode + ' 取走包裹。';
}

/* ---------------- 双域保险箱 ---------------- */

/** 初始状态：updatedAt 用 0 表示「还没有任何时刻」，由 hydrate 或调用方补。 */
export function createVaultState() {
    return {
        activeDomain: DOMAIN_MODE.PUBLIC,
        accessPasscode: DARKNET_DIAL_CODES[1],
        darknetDossiers: new Map(),
        auditLogs: [],
        panicTriggerCount: 0,
        updatedAt: 0
    };
}

export function canSwitchDomain(state, inputCode) {
    if (!state) return false;
    return toStr(inputCode).trim() === toStr(state.accessPasscode).trim();
}

export function switchDomainAt(state, inputCode, atMs) {
    if (!canSwitchDomain(state, inputCode)) return false;
    state.activeDomain = DOMAIN_MODE.DARKNET;
    state.auditLogs.push({ action: 'enter_darknet', timestamp: atMs });
    return true;
}

export function panicAt(state, atMs) {
    if (!state) return;
    state.activeDomain = DOMAIN_MODE.PUBLIC;
    state.panicTriggerCount = (numOrNull(state.panicTriggerCount) || 0) + 1;
    state.auditLogs.push({ action: 'panic_purge_to_public', timestamp: atMs });
}

/** 存档：id 与时间由调用方给（源里是 `dark_${Date.now()}_${random}`）。 */
export function storeDossierAt(state, item, atMs, idTail) {
    if (!state || !(state.darknetDossiers instanceof Map)) return null;
    const src = (item && typeof item === 'object') ? item : {};
    const id = toStr(src.id).trim() || ('dark_' + atMs + '_' + toStr(idTail));
    const entry = {
        id,
        title: toStr(src.title).trim() || '机密匿名通告',
        encryptedPayload: toStr(src.encryptedPayload || src.content).trim(),
        bountyScore: numOrNull(src.bountyScore) || 0,
        burnAfterReading: src.burnAfterReading === true,
        createdAt: atMs
    };
    state.darknetDossiers.set(id, entry);
    state.updatedAt = atMs;
    return entry;
}

export function hydrateVaultStateAt(raw, atMs) {
    const state = createVaultState();
    if (!raw || typeof raw !== 'object') return state;
    const domains = Object.values(DOMAIN_MODE);
    state.activeDomain = domains.includes(raw.activeDomain) ? raw.activeDomain : DOMAIN_MODE.PUBLIC;
    state.accessPasscode = toStr(raw.accessPasscode).trim() || DARKNET_DIAL_CODES[1];
    state.panicTriggerCount = numOrNull(raw.panicTriggerCount) || 0;
    if (Array.isArray(raw.darknetDossiers)) {
        for (const d of raw.darknetDossiers) {
            if (d && d.id) state.darknetDossiers.set(d.id, d);
        }
    }
    state.updatedAt = numOrNull(raw.updatedAt) || atMs;
    return state;
}

export function serializeVaultStateAt(state, atMs) {
    if (!state) return { activeDomain: DOMAIN_MODE.PUBLIC, darknetDossiers: [], updatedAt: atMs };
    const list = [];
    if (state.darknetDossiers instanceof Map) {
        for (const d of state.darknetDossiers.values()) list.push(d);
    }
    return {
        activeDomain: state.activeDomain || DOMAIN_MODE.PUBLIC,
        accessPasscode: state.accessPasscode,
        darknetDossiers: list,
        panicTriggerCount: state.panicTriggerCount || 0,
        updatedAt: state.updatedAt || atMs
    };
}

/* ---------------- 影子空间黑市 ---------------- */

export function createMarketState() {
    return {
        shadowUnlocked: false,
        cryptoBalance: DARKNET_MARKET_INITIAL_CRYPTO,
        marketListings: DARKNET_MARKET_ITEMS.map((it) => ({ ...it, purchased: false })),
        deadDropInbox: []
    };
}

export function marketVerdictOf(state, itemId) {
    if (!state || !Array.isArray(state.marketListings)) return { success: false, reason: 'invalid_state' };
    const item = state.marketListings.find((i) => i && i.id === itemId);
    if (!item) return { success: false, reason: 'not_found' };
    if (item.purchased) return { success: false, reason: 'already_purchased' };
    const balance = money(state.cryptoBalance);
    const price = money(item.price);
    if (balance === null || price === null || balance < price) return { success: false, reason: 'insufficient_crypto' };
    return { success: true, item };
}

export function marketDeliveryOf(item, atMs) {
    return { from: 'Darknet_Broker', subject: '交付物：' + toStr(item.name), receivedAt: atMs };
}