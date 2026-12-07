/* ========================================================
 * freehome/grid-face.js — [v3.59.0 · R27-O14] 4×4 格子摊开给人看
 *
 * 缝在哪：内核 freehome-data.js 有一整套占位模型（sizeOf / areaFree /
 * markArea / firstSpace / positionsValid / canFit / pageFits），但视图只印一句
 * 「页 1 / 余 29 · app 3 · 夹 0 · 组件 1」。**格子一次都没被画出来** ——
 * 于是「这页还剩几格」「这个 widget 是 4×2 还是 2×2」「哪件放不下、为什么」
 * 这三件用户真正要问的事，全在页面上没有答案。
 * 另一半：审计问题是 `no_room_page_1` / `unknown_app_xxx` / `folder_too_small_fh_1`
 * 这种机器码，用户读到的是它自己得翻译的东西。
 *
 * 立场：几何一律**从内核来**（sizeOf / areaFree / markArea / firstSpace 全部 import，
 * 本模块不重算宽高），本模块只做两件事——把件摆上去、把码翻成人话。
 * 认不出的码如实标「未识别」，不装作懂（漏报一张错码比多报一句解释更坏）。
 *
 * 只读：不写 storage、不动 app 状态、不改 layout。
 * ======================================================== */
'use strict';
import {
    FH_GRID, FH_ITEMS_PER_PAGE_MAX, FH_PAGE_MAX, FH_WIDGET_CELLS,
    sizeOf, areaFree, markArea, firstSpace, listOf, isPlain, toStr
} from './freehome-data.js';

export { FH_GRID, FH_PAGE_MAX, FH_ITEMS_PER_PAGE_MAX };

const CELLS_PER_PAGE = FH_GRID * FH_GRID;

function blankGrid() {
    const cells = [];
    for (let y = 0; y < FH_GRID; y++) {
        const row = [];
        for (let x = 0; x < FH_GRID; x++) row.push(false);
        cells.push(row);
    }
    return cells;
}

/* 件在格子上叫什么。app 报 appId（用户认得出），folder 报件数（用户关心几个），
 * widget 报组件名。三样都没有就如实报「未命名件」，不编。 */
export function labelOf(item) {
    if (!isPlain(item)) return '未命名件';
    if (item.type === 'folder') return '文件夹 · ' + String(listOf(item.apps).length) + ' 件';
    if (item.type === 'widget') return '组件 · ' + (toStr(item.widget) || '?');
    if (item.type === 'app') return toStr(item.appId) || toStr(item.id) || '未命名 app';
    return '未命名件';
}

/* 摆不下时说清是哪一种放不下 —— 「被占了」和「出格了」和「没空地了」是三件事。 */
export function spillText(why) {
    if (why === 'out_of_grid') return '指定的位置超出 4×4';
    if (why === 'occupied') return '指定的位置被别的件占了';
    if (why === 'no_room') return '这页 16 格已经放不下了';
    return '未识别原因 · ' + toStr(why);
}

/* 一页摊开：返回逐件的落点 + 空的格子数 + 放不下的件（含原因）。
 * 有整数 row/col 的件按原位放（源同款口径：显式坐标优先），没有的走 firstSpace 自动找空位。
 * 自动找位的件标 auto=true —— 用户要知道「这个位置是我给的」还是「系统给的」。 */
export function placePageOf(page, widgetCells) {
    const p = isPlain(page) ? page : {};
    const items = listOf(p.items);
    const cells = blankGrid();
    const placed = [];
    const spilled = [];
    for (let i = 0; i < items.length; i++) {
        const item = items[i];
        const label = labelOf(item);
        const s = sizeOf(item, widgetCells);
        const hasXY = isPlain(item) && Number.isInteger(item.row) && Number.isInteger(item.col);
        let row = null;
        let col = null;
        let why = '';
        if (hasXY) {
            const inGrid = item.row >= 0 && item.col >= 0
                && item.row + s.height <= FH_GRID && item.col + s.width <= FH_GRID;
            if (!inGrid) why = 'out_of_grid';
            else if (!areaFree(cells, item, item.row, item.col, widgetCells)) why = 'occupied';
            else { row = item.row; col = item.col; }
        } else {
            const spot = firstSpace(cells, item, widgetCells);
            if (spot) { row = spot.row; col = spot.col; }
            else why = 'no_room';
        }
        if (row === null) {
            spilled.push({ index: i, id: toStr(item && item.id), label: label, why: why });
            continue;
        }
        markArea(cells, item, row, col, widgetCells);
        placed.push({
            index: i,
            id: toStr(item && item.id),
            label: label,
            type: isPlain(item) ? toStr(item.type) : '',
            row: row, col: col, w: s.width, h: s.height,
            auto: !hasXY
        });
    }
    let used = 0;
    for (let y = 0; y < FH_GRID; y++) for (let x = 0; x < FH_GRID; x++) if (cells[y][x]) used++;
    return {
        pageId: toStr(p.id),
        placed: placed,
        spilled: spilled,
        used: used,
        free: CELLS_PER_PAGE - used,
        cellsPerPage: CELLS_PER_PAGE,
        items: items.length,
        itemsLeft: FH_ITEMS_PER_PAGE_MAX - items.length,
        /* 件数没到 16 但格子满了是可能的（一个 4×2 widget 吃 8 格）—— 这一档单独标出来，
         * 否则页面会说「还能放 3 件」而实际上一个格都没有。 */
        crowded: used >= CELLS_PER_PAGE && items.length < FH_ITEMS_PER_PAGE_MAX
    };
}

/* 整布局摊开：逐页 + 合计。三态与全仓其它面同构：
 *   none  = 还没收过布局（不画空网格，假装有一页是骗人）
 *   empty = 布局在但没有页（与 none 分开——一个是没有，一个是坏的）
 *   ok    = 有页 */
export function gridFaceOf(layout, opts) {
    const o = isPlain(opts) ? opts : {};
    const widgetCells = isPlain(o.widgetCells) ? o.widgetCells : FH_WIDGET_CELLS;
    const l = isPlain(layout) ? layout : null;
    const totals = {
        pages: 0, used: 0, free: 0, placedItems: 0, spilledItems: 0,
        cellsPerPage: CELLS_PER_PAGE, pagesLeft: FH_PAGE_MAX
    };
    if (!l || !Array.isArray(l.pages)) return { state: 'none', pages: [], totals: totals };
    if (!l.pages.length) return { state: 'empty', pages: [], totals: totals };
    const pages = l.pages.map(function (p) { return placePageOf(p, widgetCells); });
    for (const pg of pages) {
        totals.used += pg.used;
        totals.free += pg.free;
        totals.placedItems += pg.placed.length;
        totals.spilledItems += pg.spilled.length;
    }
    totals.pages = pages.length;
    totals.pagesLeft = FH_PAGE_MAX - pages.length;
    return { state: 'ok', pages: pages, totals: totals };
}

export function spillTotalsOf(face) {
    const f = isPlain(face) ? face : {};
    const pages = listOf(f.pages);
    let spilled = 0;
    let crowded = 0;
    let autoPlaced = 0;
    for (const pg of pages) {
        spilled += listOf(pg.spilled).length;
        if (pg.crowded === true) crowded++;
        for (const it of listOf(pg.placed)) if (it.auto === true) autoPlaced++;
    }
    return { spilled: spilled, crowded: crowded, autoPlaced: autoPlaced };
}

/* ---------- 机器码 → 人话 ----------
 * 逐条对着 freehome-data.js 的 layoutProblems / normalizeLayout 里真正会 push 的字符串写。
 * 带 id 后缀的用前缀识别，把后缀原样留在括号里（用户要能拿它去搜到那一件）。
 * 认不出的码返回 ok:false —— 页面必须如实标「未识别」，不许编一句听起来合理的话。 */
const PROBLEM_PREFIXES = [
    ['page_overflow_', 'error', function (tail) { return '页 ' + tail + ' 超过每页 ' + String(FH_ITEMS_PER_PAGE_MAX) + ' 件上限'; }],
    ['dup_id_', 'error', function (tail) { return 'id 重复：' + tail; }],
    ['unknown_app_', 'error', function (tail) { return '桌面上有不存在的 app：' + tail; }],
    ['folder_too_small_', 'error', function (tail) { return '文件夹 ' + tail + ' 只有 1 件（至少 2 件才算文件夹）'; }],
    ['unknown_widget_', 'error', function (tail) { return '不认识的组件：' + tail; }],
    ['no_room_', 'error', function (tail) { return '页 ' + tail + ' 摆不下（格子不够）'; }]
];

const PROBLEM_EXACT = {
    bad_shape: ['error', '结构不像布局（缺 pages 数组，或某项缺 id）'],
    too_many_pages: ['error', '页数超过 ' + String(FH_PAGE_MAX) + ' 页上限'],
    dock_unknown: ['error', 'dock 里有不认识的件']
};

export function humanizeProblem(code) {
    const c = toStr(code);
    if (PROBLEM_EXACT[c]) {
        return { code: c, level: PROBLEM_EXACT[c][0], text: PROBLEM_EXACT[c][1], ok: true };
    }
    /* pages_overflow_N 与 page_N_items_overflow_N 都来自归一（notes），不带 App 目录里的问题码。
     * 顺序要紧：先认 `pages_overflow_`，否则 `page_` 系前缀会误吃它。 */
    if (c.indexOf('pages_overflow_') === 0) {
        return { code: c, level: 'warn', text: '页数超出，归一裁掉 ' + c.slice(15) + ' 页', ok: true };
    }
    if (c.indexOf('page_') === 0 && c.indexOf('_items_overflow_') > 4) {
        const mid = c.slice(5, c.indexOf('_items_overflow_'));
        const n = c.slice(c.indexOf('_items_overflow_') + 16);
        return { code: c, level: 'warn', text: '第 ' + mid + ' 页裁掉 ' + n + ' 件（超上页上限）', ok: true };
    }
    for (const entry of PROBLEM_PREFIXES) {
        if (c.indexOf(entry[0]) === 0) {
            return { code: c, level: entry[1], text: entry[2](c.slice(entry[0].length)), ok: true };
        }
    }
    return { code: c, level: 'unknown', text: '未识别的问题码（本面没有它的解释）', ok: false };
}

/* 逐条翻译 + 汇总。errors / warns / unknown 三档分开数 ——
 * 「有几条看不出是什么」必须自己露出来，而不是混进 total 里看着像 0 问题。 */
export function humanizeProblems(codes) {
    const rows = listOf(codes).map(humanizeProblem);
    let errors = 0;
    let warns = 0;
    let unknown = 0;
    for (const r of rows) {
        if (r.level === 'error') errors++;
        else if (r.level === 'warn') warns++;
        else unknown++;
    }
    return { rows: rows, total: rows.length, errors: errors, warns: warns, unknown: unknown };
}

/* 一句话读数（给页头用）：说清「几件摆上了、几件没摆上、几格空着」。
 * 没有布局时不冒充「0 问题」—— 那是「还没收」。 */
export function gridSummaryOf(face) {
    const f = isPlain(face) ? face : {};
    const t = isPlain(f.totals) ? f.totals : null;
    if (f.state === 'none') return '还没收过布局，没有格子可画';
    if (f.state === 'empty') return '布局在，但一页都没有';
    if (!t) return '读不到合计';
    const sp = spillTotalsOf(f);
    let s = t.pages + ' 页 · 摆上 ' + t.placedItems + ' 件 · 空 ' + t.free + ' 格';
    if (sp.spilled > 0) s += ' · 放不下 ' + sp.spilled + ' 件';
    if (sp.crowded > 0) s += ' · ' + sp.crowded + ' 页格子满了但件数还没到 ' + String(FH_ITEMS_PER_PAGE_MAX);
    return s;
}
