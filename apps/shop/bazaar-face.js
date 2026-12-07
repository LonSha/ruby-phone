/* ============================================================
 * bazaar-face.js — 暗市货架面（R27-O4 的「引擎 → 已注册 App」接线）
 * ------------------------------------------------------------
 * 决策（按用户「并进去」的指示）：`apps/darknet/` **不注册成新 App**，落点是已注册的 `shop`（商城）里的一页「暗市」。
 *   理由：暗市本来就是「卖东西」，`shop` 有车/单/店的完整语汇；另开一个 App 会让桌面再多一格。
 *
 * 真源全在 `apps/darknet/darknet-core.js`（可达性、货架、下单裁决、账本），本文件**只做三件事**：
 *   ① 把「暗号 / 深夜时段 / 余额」折成内核入参；
 *   ② 把货架排成行（名称 / 价格 / 库存 / 风险档 / 下单裁决一句话）；
 *   ③ 三态不许塌：可达 / 不可达（写清怎么才算可达） / 判不了（余额读不到 ≠ 余额不足）。
 *
 * 风险档口径（本文件定义，不是内核里的数据）：`INTEL` → 高 / `HARDWARE` → 中 / `TOOL` → 低 / 其余 → 未分级。
 *   为什么按分类推：内核目录里没有 risk 字段，凭空造一个「风险值」就是编数据。
 * ============================================================ */
'use strict';
import {
    DARKNET_BAZAAR_CATALOG, DARKNET_DIAL_CODES, DARKNET_NIGHT_HOURS,
    bazaarAccessOf, listingOf, orderVerdictOf,
} from '../darknet/darknet-core.js';
import { numOrNull } from '../../config/num-gate.js';

/** 风险三档（关键词 → 档位），未登记的分类一律「未分级」，不硬塞进低风险。 */
const RISK_BY_CATEGORY = Object.freeze({
    INTEL: '高',
    HARDWARE: '中',
    TOOL: '低',
});
export const BAZAAR_DIAL_HINT = DARKNET_DIAL_CODES.join(' / ');

const riskOf = (cat) => RISK_BY_CATEGORY[String(cat || '').toUpperCase()] || '未分级';
const moneyText = (v) => (v === null ? '读不到' : (String(v) + ' 元'));

/**
 * 这个字符串**是不是**能开的暗号。
 * 只问暗号，不问时段 —— 视图靠它决定「要不要重绘一次」：
 * 时段不会在用户打字时变化，拿它当重绘条件会白刷。
 */
export function isDialCode(code) {
    return DARKNET_DIAL_CODES.includes(String(code === null || code === undefined ? '' : code).trim());
}

/** 余额读不到就是 null（**不补 0**：0 元是合法读数，会和「没记账」混成一件事）。
 *   走全仓唯一的取值门：`Number([]) === 0` / `Number(false) === 0` / `Number(true) === 1`
 *   这些都不许当余额（会把「宿主没给钱包」读成「你一分没有」）。 */
const readBalance = (v) => numOrNull(v);

/**
 * 暗市面。
 * @param {object} opts { dialCode, hour, balance, catalog }
 * @returns {{unlocked:boolean, by:string, line:string, banner:string, rows:Array, balance:number|null}}
 */
export function bazaarFace(opts) {
    const o = (opts && typeof opts === 'object') ? opts : {};
    const access = bazaarAccessOf(o.dialCode, o.hour);
    const balance = readBalance(o.balance);
    const catalog = Array.isArray(o.catalog) ? o.catalog : DARKNET_BAZAAR_CATALOG;
    const banner = access.unlocked ? access.portalBanner : '';
    const rows = [];
    if (access.unlocked) {
        for (const item of listingOf(true, catalog)) {
            const price = readBalance(item.price);
            const stock = readBalance(item.stock);
            const v = orderVerdictOf(true, catalog, item.id, balance);
            let ok = false;
            let verdictText = '';
            /* 顺序**镜像内核** `orderVerdictOf`：库存 → 余额 → 价格。
             *   内核把「库存读不到」也判 OUT_OF_STOCK（不许当有货），但页面上要分开写：
             *   「缺货」是卖完了，「库存读不到」是没量过 —— 两件事，同一条判据不许糊成一句。 */
            if (stock === null) {
                verdictText = '缺货 · 库存读不到（内核按不可买处理）';
            } else if (stock <= 0) {
                verdictText = '缺货';
            } else if (balance === null) {
                /* 三态之三：判不了。内核把「读不到」算作不足（不许当有钱），
                 *   但页面上必须说清是「读不到」而不是「你钱不够」—— 这是两件事。 */
                verdictText = '余额读不到 · 先记账才判得出能不能下单';
            } else if (price === null) {
                verdictText = '判不了 · 价格读不到（内核按不可买处理）';
            } else if (balance < price) {
                verdictText = '余额不足 · 差 ' + String(Math.round((price - balance) * 100) / 100) + ' 元';
            } else if (v.success) {
                ok = true;
                verdictText = '可以下单';
            } else {
                verdictText = '判不了 · ' + String(v.reason || '内核没给原因');
            }
            rows.push({
                id: String(item.id || ''),
                name: String(item.name || '未命名条目'),
                desc: String(item.desc || ''),
                price,
                priceText: moneyText(price),
                stock,
                stockText: stock === null ? '读不到' : String(stock),
                risk: riskOf(item.category),
                category: String(item.category || ''),
                verdict: { ok, text: verdictText },
            });
        }
    }
    /* 「余额读不到」不写成「余额 读不到」：钱这个词后面直接跟状态，读起来才不像少了个数。 */
    const balanceText = balance === null ? '余额读不到' : ('余额 ' + String(balance) + ' 元');
    const head = access.unlocked
        ? '暗市开放（' + (access.by === 'dial' ? '暗号接入' : '深夜时段') + '）· ' + String(rows.length) + ' 件在售 · ' + balanceText
        : '暗市不可达（要暗号 ' + BAZAAR_DIAL_HINT + '，或 ' + DARKNET_NIGHT_HOURS.join('/') + ' 点之间）· ' + balanceText;
    return {
        unlocked: access.unlocked,
        by: String(access.by || 'none'),
        reason: String(access.reason || ''),
        banner,
        line: head,
        rows,
        balance,
    };
}

/**
 * 从宿主取余额（拿不到就 null —— 绝不编）。三条来源按可靠性排序：
 *   ① `VirtualPhone.walletApp` 的投影（真账本）；② `VirtualPhone.economy.balance()`；③ 无。
 */
export function resolveWalletBalance(win) {
    const w = (win && typeof win === 'object') ? win : null;
    if (!w) return null;
    const vp = w.VirtualPhone;
    if (!vp) return null;
    try {
        const wa = vp.walletApp;
        if (wa && typeof wa === 'object') {
            if (typeof wa._probe === 'function') { try { wa._probe(); } catch (_e) { /* 投影失败：往下试 */ } }
            const proj = wa._lastProjection || null;
            const faces = proj && proj.faces ? proj.faces : null;
            const rows = faces && faces.balances && Array.isArray(faces.balances.accounts) ? faces.balances.accounts : null;
            if (rows && rows.length) {
                let sum = null;
                for (const a of rows) {
                    const n = readBalance(a && a.amount);
                    if (n === null) continue;
                    sum = (sum === null ? 0 : sum) + n;
                }
                if (sum !== null) return sum;
            }
        }
    } catch (_e) { /* 忽略，往下试 */ }
    try {
        const eco = vp.economy;
        if (eco && typeof eco.balance === 'function') {
            const b = eco.balance();
            const n = readBalance(b && b.total !== undefined ? b.total : b);
            if (n !== null) return n;
        }
    } catch (_e) { /* 忽略 */ }
    return null;
}