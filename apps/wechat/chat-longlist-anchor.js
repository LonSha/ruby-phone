/* ============================================================
 * apps/wechat/chat-longlist-anchor.js — R28-BO18 的 DOM 薄层（位置账的取数那一半）
 * ------------------------------------------------------------
 * 分工：
 *   · `longlist-face.js` 是**纯算**那一半（高度转位置 / 谁在视口顶 / 还原到哪 / 边界 / 规模 / 导出）；
 *   · 本文件是**取数**那一半：从 DOM 量出真实行、按面的读数落 `scrollTop`、组装页面读数。
 * 为什么单独一层而不写在 `chat-view.js` 里：那个文件已有 1.1 万行，台账判据是「只降不涨」
 *   （R27-O16 的拆分债）。位置账这一族是完整可搬的（不引用 chat-view 的模块作用域局部名），
 *   放进来只会把债再加回去。本层只认「一个能 querySelector 的容器」，不认 chat-view 这个类。
 *
 * 纪律：
 *   1. **位置只从 DOM 实测**：高度台账不知道当前 scrollTop 落在哪一行里；top 必须与
 *      `scrollTop` 同一套坐标，才谈得上「还原」。
 *   2. **量不到就不编**：没有行 / 没有 id / 没有布局时返回空，让面如实报 empty。
 *   3. **落位唯一入口**：贴底 / 锚还原 / 启发式三选一，且把选的是哪一种记下来 ——
 *      读数里不许把「猜的」说成「锚的」。
 *   4. **启发式只当回退**：锚不可用（无 id / 行没了）才允许用 `previousTop + delta`。
 *   5. **读数不缓存**：每次要就读一次；缓存的读数会在换会话后变成陈旧数据。
 * ============================================================ */
'use strict';
import { numOrNull } from '../../config/num-gate.js';
import { rowsOf, anchorOf, resolveOf, boundariesOf, scaleOf, exportOf } from './longlist-face.js';

/** 从 DOM 量出真实行（id / top / height）。top 以容器内容坐标为准。 */
export function rowsFromDom(container) {
    if (!container || typeof container.querySelectorAll !== 'function') return [];
    const nodes = Array.prototype.slice.call(container.querySelectorAll('[data-message-id]'));
    if (!nodes.length) return [];
    const cRect = typeof container.getBoundingClientRect === 'function' ? container.getBoundingClientRect() : null;
    if (!cRect) return [];
    const scrollTop = numOrNull(container.scrollTop) || 0;
    const measured = [];
    for (let i = 0; i < nodes.length; i += 1) {
        const el = nodes[i];
        const rect = typeof el.getBoundingClientRect === 'function' ? el.getBoundingClientRect() : null;
        if (!rect) continue;
        const id = String(el.getAttribute && el.getAttribute('data-message-id') || '').trim();
        const h = numOrNull(rect.height) || 0;
        if (!id || !(h > 0)) continue;
        measured.push({ id: id, top: (numOrNull(rect.top) || 0) - (numOrNull(cRect.top) || 0) + scrollTop, height: h });
    }
    if (!measured.length) return [];
    measured.sort(function (a, b) { return a.top - b.top; });
    return rowsOf(
        measured.map(function (r) { return r.id; }),
        measured.map(function (r) { return r.height; }),
        measured[0].height,
        measured[0].top
    );
}
/** 重画前抓锚：可见首行 + **行内偏移**。 */
export function captureAnchor(container) {
    return anchorOf(rowsFromDom(container), numOrNull(container && container.scrollTop) || 0);
}
/**
 * 重画后按锚还原。返回面给的还原读数（`ok` 表示已落位，含 `row-changed`）；
 *   调用方拿 `ok === false` 才知道「该回退」。
 */
export function restoreAnchor(container, anchor) {
    if (!container || !anchor) return { ok: false, status: 'no-anchor', top: 0, index: -1, drift: null, line: '没有锚点' };
    const r = resolveOf(rowsFromDom(container), anchor);
    if (r && r.ok === true) container.scrollTop = Math.max(0, numOrNull(r.top) || 0);
    return r;
}
/**
 * 一次落位（贴底 / 锚 / 启发式三选一）。
 * @returns {{by:string, ok:boolean, resolved:object|null}}
 */
export function settleScroll(container, anchor, opts) {
    const o = (opts && typeof opts === 'object') ? opts : {};
    if (!container) return { by: 'none', ok: false, resolved: null };
    if (o.wasNearBottom) {
        container.scrollTop = container.scrollHeight;
        return { by: 'bottom', ok: true, resolved: null };
    }
    const r = restoreAnchor(container, anchor);
    if (r && r.ok === true) return { by: 'anchor', ok: true, resolved: r };
    const delta = (numOrNull(container.scrollHeight) || 0) - (numOrNull(o.previousHeight) || 0);
    container.scrollTop = Math.max(0, (numOrNull(o.previousTop) || 0) + delta);
    return { by: 'heuristic', ok: false, resolved: r || null };
}
/**
 * 换窗后落位：锚还原成功就用它；求不回（无锚 / 行没了）才落到 spacer 顶。
 *   **为什么不在视图里自己按台账行高累加**：那是同一位置的第二套算法，
 *   两份算同一个位置迟早分叉，而分叉的后果正是「看起来像没记住」。
 */
export function restoreWindowed(container, range, anchor) {
    if (!container || !anchor) return { ok: false, status: 'no-anchor', top: 0, index: -1, drift: null, line: '没有锚点' };
    const r = restoreAnchor(container, anchor);
    if (r && r.ok === true) return r;
    container.scrollTop = Math.max(0, numOrNull(range && range.topSpacer) || 0);
    return r;
}
/**
 * 组装页面读数（设置页与导出共用）。**不缓存**：每次调用现量现算。
 * @param {{container?:object, range?:object, baseOffset?:number, mode?:string,
 *          standing?:object, resolved?:object, by?:string, nodeBudget?:number}} spec
 */
export function readingsOf(spec) {
    const s = (spec && typeof spec === 'object') ? spec : {};
    const container = s.container || null;
    const rows = container ? rowsFromDom(container) : [];
    const range = (s.range && typeof s.range === 'object') ? s.range : null;
    const anchor = (container && rows.length) ? captureAnchor(container) : null;
    const bounds = (range && rows.length) ? boundariesOf(range, rows, { baseOffset: numOrNull(s.baseOffset) || 0 }) : null;
    const windowCount = range ? (numOrNull(range.endIndex) || 0) - (numOrNull(range.startIndex) || 0) : 0;
    const scale = rows.length ? scaleOf(rows, {
        total: rows.length,
        materialized: windowCount > 0 ? windowCount : rows.length,
        nodeBudget: numOrNull(s.nodeBudget) || 40,
    }) : null;
    const pack = exportOf({ mode: s.mode, anchor: anchor, resolved: s.resolved || null, boundaries: bounds, scale: scale });
    return {
        ok: pack.ok && !(s.standing && s.standing.ok === false),
        mode: String(s.mode || ''),
        standing: s.standing || null,
        anchor: anchor,
        resolved: s.resolved || null,
        boundaries: bounds,
        scale: scale,
        by: String(s.by || ''),
        line: bounds ? bounds.line : '这一屏还没有可读的消息行（先打开一个会话）',
        text: pack.text,
        json: pack.json,
    };
}