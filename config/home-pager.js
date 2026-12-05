/* ========================================================
 *  home-pager.js — 主屏分页判据（P3-15）
 * --------------------------------------------------------
 *  【为什么有这一层】
 *  修前实测（phone/home-screen.js）分页逻辑散在三处，且各说各话：
 *    · `buildIconPages()` 里 `if (ordered.length <= capacity) return [ordered];`
 *      —— 空数组同样被包成 `[[]]`，于是**渲染出一张空白页**：data-page-count="1"、
 *      一个 .app-grid-page、里面 0 个图标。看起来像「桌面坏了」，而不是「桌面没有图标」；
 *    · `renderIconPageDots(pageCount)` 只画圆点，页数没有可读文本 —— 玩家只知道
 *      「有几个点」，不知道「现在第几页 / 一共几页」；
 *    · `_clampIconPage` / `goIconPage` 各夹取一遍页号，页数从 dataset 里 `|| 1` 兜底，
 *      真页数是 0 时会被兜成 1，读出来的是不存在的页。
 *
 *  【这一层的口径（P3-15 验收）】
 *   1. 分页与指示器：一页一格不重不漏，拼接顺序必须等于输入顺序（分区守恒）；
 *   2. 页面数可读：plan 给出 pageCount / 每页格数 / 末页格数，指示器另给
 *      「第 N / M 页」文本与 data-page-current / data-page-count 机读属性；
 *   3. 空页不生成：空桌面 ⇒ 0 页（不是 1 张空页）；取不到清单 ⇒ absent 且**不假装没有图标**；
 *      容量非法 ⇒ 判红并给 0 页（绝不按 0 或负数切，避免死循环或整屏一页）。
 *
 *  【诚实边界】
 *   · 只判「怎么切页、页数是多少、这一页该显示什么」，不碰 DOM、不绑事件、不写东西；
 *   · 不新增存储键；当前页号仍由呈现层持有（_iconPage），这里只给夹取与读数。
 * ======================================================== */
import { numOrNull } from './num-gate.js';

/** 空桌面（清单在场但没有图标）的文案。 */
export const PAGER_EMPTY_TEXT = '桌面没有可显示的图标';

/**
 * 分页计划：把桌面格切成一页一页。
 * @param {Array<*>} tiles 桌面格（真源是 buildDesktopTiles 的输出）
 * @param {number} capacity 每页格数
 */
export function pagePlan(tiles, capacity) {
    const out = {
        kind: 'home-pager', ok: false, absent: false, reason: '', pageCount: 0,
        pages: [], tiles: 0, capacity: 0, emptyPages: 0, lastFill: 0, note: '', writesNothing: true
    };

    if (!Array.isArray(tiles)) {
        out.absent = true;
        out.reason = 'no-tiles';
        out.note = '桌面格清单未接通（不等于「桌面没有图标」）';
        return out;
    }

    const cap = numOrNull(capacity);
    if (cap === null || cap < 1 || Math.trunc(cap) !== cap) {
        out.reason = 'bad-capacity';
        out.note = '每页容量不是正整数（' + String(capacity) + '），不切页、不编页数';
        return out;
    }
    out.capacity = cap;

    const list = tiles.filter((t) => t !== null && t !== undefined);
    out.tiles = list.length;

    if (list.length === 0) {
        /* 空桌面：0 页。**不**返回 [[]] —— 那是一张空页，不是「没有页」。 */
        out.ok = true;
        out.reason = 'empty';
        out.note = PAGER_EMPTY_TEXT + '（不生成空页）';
        return out;
    }

    const pages = [];
    for (let i = 0; i < list.length; i += cap) {
        const page = list.slice(i, i + cap);
        if (page.length > 0) pages.push(page);   /* 空页不生成，这一行是硬口径 */
    }

    out.pages = pages;
    out.pageCount = pages.length;
    out.emptyPages = pages.reduce((n, p) => n + (p.length === 0 ? 1 : 0), 0);
    out.lastFill = pages[pages.length - 1].length;
    out.ok = out.emptyPages === 0 && out.pageCount > 0;
    out.note = '图标 ' + String(list.length) + ' 个 / 每页 ' + String(cap) + ' 格 / 共 '
        + String(out.pageCount) + ' 页（末页 ' + String(out.lastFill) + ' 格）';
    return out;
}

/**
 * 页号夹取：非数/负数/越界一律落到合法区间；页数为 0（空桌面）时恒为 0。
 */
export function clampPageIndex(page, pageCount) {
    const count = numOrNull(pageCount);
    if (count === null || count < 1) return 0;
    const n = numOrNull(page);
    if (n === null) return 0;
    const total = Math.trunc(count);
    return Math.max(0, Math.min(total - 1, Math.trunc(n)));
}

/** 「第 N / M 页」文本；没有页时如实说桌面没有图标。 */
export function pageReadoutText(current, pageCount) {
    const count = numOrNull(pageCount);
    if (count === null || count < 1) return PAGER_EMPTY_TEXT;
    const total = Math.trunc(count);
    return '第 ' + String(clampPageIndex(current, total) + 1) + ' / ' + String(total) + ' 页';
}

/** 页码读数节点（机读 + 可读）。页数 ≤ 0 时不给节点，避免出现「第 1 / 0 页」。 */
export function renderPageReadout(current, pageCount, esc) {
    const escape = (typeof esc === 'function') ? esc : (v) => String(v === null || v === undefined ? '' : v);
    const count = numOrNull(pageCount);
    if (count === null || count < 1) return '';
    const total = Math.trunc(count);
    const idx = clampPageIndex(current, total);
    return '<div class="home-page-readout yzp-home-page-readout"'
        + ' data-page-current="' + escape(String(idx)) + '"'
        + ' data-page-count="' + escape(String(total)) + '">'
        + escape(pageReadoutText(idx, total)) + '</div>';
}

/** 空桌面的空白态：一句说得清的话，而不是一张空白页。 */
export function renderEmptyDesktop(esc) {
    const escape = (typeof esc === 'function') ? esc : (v) => String(v === null || v === undefined ? '' : v);
    return '<div class="home-empty-desktop yzp-home-empty-desktop" data-home-empty="1">'
        + escape(PAGER_EMPTY_TEXT) + '</div>';
}