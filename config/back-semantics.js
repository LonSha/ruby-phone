/* ========================================================
 *  back-semantics.js — 返回语义的唯一决策器（P3-11）
 * --------------------------------------------------------
 *  【为什么有这一层】
 *  修前实测：本仓有**两条**返回触发路径，各说各话：
 *    · 物理返回键 / 浏览器返回 → config/back-guard.js 的 popstate → 先关浮层（LIFO）；
 *    · 右滑手势（PHONE_EVENTS.SWIPE_BACK）→ 只退视图，**浮层不参与**。
 *  于是同一个「返回」动作，按键与手势的行为不一样：开着浮层时右滑会把整层带走，
 *  按键却只关浮层。玩家学不到一套返回语义 —— 这正是本项要治的「不同步」。
 *
 *  【这一层的口径（P3-11 验收）】
 *   1. 一个决策器：`decideBack({ closers, viewDepth })` 给出唯一顺序
 *      closer（先关浮层） → view（再退一层视图） → app（最后一档回桌面）。
 *      两条触发路径都必须先问它，问出来的 step 就是唯一答案。
 *   2. 所有 App 同一套语义：App **不得自己实现返回**（不得在 apps/ 下调
 *      history.back / pushState 或监听 popstate）—— 那就是第二套语义。
 *      `backSemanticsAudit` 把「有 handleSwipeBack 却自己玩 history」的 App 判为
 *      unsynced（不同步即红），并把「本就没有返回语义」的 App 单独列出来（不算红）。
 *
 *  【诚实边界】
 *   · 纯函数：不碰 DOM、不读存储、不写东西；closers/viewDepth 由调用方喂进来；
 *   · 本层只回答「下一步该做哪种返回」，**不执行**关闭/退层（执行仍在 back-guard 与外壳）。
 * ======================================================== */
import { numOrNull } from './num-gate.js';

/** 返回的三个台阶（闭集，顺序即优先级）。 */
export const BACK_STEPS = Object.freeze(['closer', 'view', 'app']);

/**
 * 唯一决策器：下一步该关浮层、退视图，还是回桌面。
 * @param {{closers?:*, viewDepth?:*}} input
 */
export function decideBack(input) {
    const i = (input && typeof input === 'object') ? input : {};
    const closers = numOrNull(i.closers);
    const depth = numOrNull(i.viewDepth);

    if (closers !== null && closers > 0) {
        return {
            kind: 'back-decision', step: 'closer', reason: 'closers-open',
            note: '还有 ' + String(closers) + ' 层可关 ⇒ 先关最上面那一层（手势与返回键同一条语义）',
            writesNothing: true
        };
    }
    if (depth !== null && depth > 0) {
        return {
            kind: 'back-decision', step: 'view', reason: 'view-depth',
            note: '没有浮层可关 ⇒ 退一层视图（当前 ' + String(depth) + ' 层）',
            writesNothing: true
        };
    }
    return {
        kind: 'back-decision', step: 'app', reason: 'at-home',
        note: '没有浮层、也没有上一层视图 ⇒ 回桌面（最后一档，不取消）',
        writesNothing: true
    };
}

/**
 * 逐 App 判「返回语义是否同步」。
 * @param {Array<{appId:string, swipeBack?:boolean, ownHistory?:boolean, closers?:number}>} rows
 */
export function backSemanticsAudit(rows) {
    if (!Array.isArray(rows)) {
        return {
            kind: 'back-semantics', ok: false, absent: true, total: 0,
            synced: [], unsynced: [], noBack: [], note: '拿不到 App 清单，返回语义无从逐 App 核', writesNothing: true
        };
    }
    const synced = [];
    const unsynced = [];
    const noBack = [];
    for (const row of rows) {
        const r = (row && typeof row === 'object') ? row : {};
        const appId = String(r.appId === undefined || r.appId === null ? '' : r.appId);
        if (!appId) continue;
        const swipeBack = r.swipeBack === true;
        const ownHistory = r.ownHistory === true;
        if (ownHistory) unsynced.push({ appId, reason: 'own-history' });
        else if (swipeBack) synced.push(appId);
        else noBack.push(appId);
    }
    const total = synced.length + unsynced.length + noBack.length;
    const parts = ['App ' + String(total) + ' 个'];
    parts.push('同一套返回语义 ' + String(synced.length) + ' 个');
    if (unsynced.length) parts.push('自己另搞一套 ' + String(unsynced.length) + ' 个（不同步）');
    if (noBack.length) parts.push('本就没有返回语义 ' + String(noBack.length) + ' 个');
    return {
        kind: 'back-semantics', ok: unsynced.length === 0, absent: false, total,
        synced, unsynced, noBack, note: parts.join(' / '), writesNothing: true
    };
}