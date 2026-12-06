/* ============================================================
 * config/contract-kit.js — 契约件家族共用的零依赖小件（唯一实现）
 * ------------------------------------------------------------
 * 【这份文件为什么存在（实测起点）】
 *   `config/*-contract.js` 是同一套「读上游 → 归一 → 出读数」的写法，其中
 *   `function resolveWin(win)` 有 **7 份逐字相同**的复制：
 *     checkpoint-content / entity-candidates / memory-qa / perspective-card /
 *     perspective-contrast / phone-fact / relation-album
 *   同一口径复制 N 遍，就是「第 N+1 处会写错」的现场。这份文件的职责就是把
 *   N 压回 1：解析宿主对象这件事，全仓只有一个实现。
 *
 * 【刻意不收的（同样是实测结论，不是偷懒）】
 *   · `strList(v, cap)`：5 份逐字相同，但它依赖 `str()`。收进来本文件就不再是
 *     「零 import 叶子」，而契约件的依赖边界判据（v4080 / v4260 的零依赖边界、
 *     v3970 的「无副作用导入」）钉的正是「只许 import 本仓自身零 import 的纯函数面」。
 *     为省 5 份复制去放宽一格边界，是拿边界换行数 —— **边界比重复更贵**。
 *   · `resolveWin` 另有 3 份 `window` 优先的变体（branch-canon / causal-board /
 *     material-board）：不是同签名等价物时不动。合并成本低，合并错的成本高。
 *
 * 【边界（本文件唯一该留防御的地方）】
 *   `resolveWin` 是**宿主边界**（浏览器 / Node 两种全局），故保留 try/catch：
 *   宿主的 `globalThis` 访问本身可能抛。除此之外本文件不做加工、不碰 IO、
 *   不摸 DOM / storage / 时钟。
 * ============================================================ */
'use strict';

/**
 * 解析「宿主对象」：显式传入的 window 优先，否则退到 globalThis。
 * @param {*} win 调用方给的宿主（可能缺）
 * @returns {object|null}
 */
export function resolveWin(win) {
    if (win && typeof win === 'object') return win;
    try { return (typeof globalThis !== 'undefined' && globalThis) ? globalThis : null; }
    catch (_e) { return null; }
}