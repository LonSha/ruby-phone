/* ============================================================
 * apps/freehome/layout-edit-face.js — R28-BO14「布局能编辑，不只是能贴」
 * ------------------------------------------------------------
 * 计划原文是 `freehome layout`。执行前勘误：`apps/freehome/` 早就有布局治理内核
 *   （4×4 占位 / 两套合法性门 / 形状查表 / 页与件上限）和一张摊开的网格面，
 *   但**一条编辑路径都没有**：用户只能把整份 JSON 贴进文本框，贴错了重贴。
 *   内核里 `firstSpace` / `areaFree` / `markArea` 这三个函数（「下一个空位在哪」
 *   「这块是不是空的」「把这块占掉」）在 App 侧一次都没被调用过 —— 它们就是为编辑写的，
 *   却从来没有编辑可用。
 *
 * 本面把「贴」补成「改」。六件事：
 *   ① `addItemOf`     往某页加一件（可指定坐标，也可让内核找首个空位）
 *   ② `moveItemOf`    把一件挪到指定页/指定格（失败时**原件留在原地**，不许弄丢）
 *   ③ `removeItemOf`  删一件（连带从 dock 里摘掉，否则 dock 会立刻变成 dock_unknown）
 *   ④ `compactPageOf` 把某页按原序重排到最前空位（消除空洞；挪不动的如实点名）
 *   ⑤ `dockSetOf`     dock 增删（只认在册件；有一个不认就整单拒绝，不静默少放几个）
 *   ⑥ `exportLayoutOf` + `snapshotOf`/`restoreOf`/`pushSnapshotOf`  导出与撤销
 *
 * 六条纪律：
 *   1. **编辑不吞错**：放不下就说放不下（`occupied` / `out_of_grid` / `no_room`，与
 *      `grid-face.spillText` 同一套码），找不到就说找不到（`not-found`），
 *      绝不做「尽力而为地少放一件」。
 *   2. **件数与格子是两道门**：件数到 16 是 `page-full`；件数没到 16 但 4×4 格子占满
 *      是 `no_room` —— 一个 4×2 组件吃 8 格，两件事不能塌成一格。
 *   3. **挪失败不许把件弄丢**：失败返回的是**入参原样**，不是「挪了一半」的布局。
 *   4. **删件要连带 dock**：dock 只认在册件，留下孤儿 id 立刻会让 `layoutProblems`
 *      报 `dock_unknown`，所以删除一处必须同时清另一处。
 *   5. **撤销要能说撤不回去**：快照栈空时说 `no-snapshot`，不许静默成败。
 *   6. **每次编辑必须回报改了什么**（`changes`：加了谁 / 挪了谁 / 删了谁）；
 *      确实没改动时用 `noop` 如实说明，不许把「没改」说成「改好了」。
 *
 * 诚实边界：本面只改纯数据、不落盘、不取墙钟（`at` 由调用方给）、不碰 DOM。
 *   落盘与「重开还在不在」由 App 的写回执证明，本面不声称。
 * ============================================================ */
'use strict';
import {
    FH_GRID, FH_ITEMS_PER_PAGE_MAX, FH_WIDGET_CELLS, isInt, sizeOf,
    areaFree, firstSpace, markArea, normalizeLayout, listOf, toStr, isPlain,
} from './freehome-data.js';
/* 摆位权威在网格面：本面不重写「先显式坐标、再自动找位」这套口径。 */
import { placePageOf } from './grid-face.js';
export const SNAPSHOT_MAX = 20;
export const DOCK_MAX = 4;
const emptyChanges = () => ({ added: [], moved: [], removed: [], dockChanged: false });
function blankGrid() {
    const cells = [];
    for (let y = 0; y < FH_GRID; y++) {
        const row = [];
        for (let x = 0; x < FH_GRID; x++) row.push(false);
        cells.push(row);
    }
    return cells;
}
function pageIndex(layout, pageId) {
    const pages = listOf(layout && layout.pages);
    for (let i = 0; i < pages.length; i++) {
        if (toStr(pages[i] && pages[i].id) === pageId) return i;
    }
    return -1;
}
function findItem(layout, id) {
    const pages = listOf(layout && layout.pages);
    for (let pi = 0; pi < pages.length; pi++) {
        const items = listOf(pages[pi] && pages[pi].items);
        for (let ii = 0; ii < items.length; ii++) {
            if (toStr(items[ii] && items[ii].id) === id) return { page: pi, item: ii, entry: items[ii] };
        }
    }
    return null;
}
/* 一页的占用图：**占位算在 `placePageOf` 里**，本文件只把它的落点标到格子上。 */
function boardOf(page, widgetCells) {
    const p = isPlain(page) ? page : {};
    const pg = placePageOf(p, widgetCells);
    const items = listOf(p.items);
    const cells = blankGrid();
    for (const pl of pg.placed) markArea(cells, items[pl.index], pl.row, pl.col, widgetCells);
    return { cells: cells, face: pg };
}
function cloneLayout(layout) {
    const pages = listOf(layout && layout.pages).map(function (p) {
        return { id: toStr(p && p.id), items: listOf(p && p.items).map(function (it) { return Object.assign({}, it); }) };
    });
    return { pages: pages, dock: listOf(layout && layout.dock).map(toStr).filter(Boolean) };
}
/** 建一件（形状合规才返回 null，由调用方报 `bad-item`）。 */
function buildItem(spec, id, row, col) {
    const s = isPlain(spec) ? spec : {};
    const type = toStr(s.type) || 'app';
    if (type === 'app') {
        return { id: id, type: 'app', appId: toStr(s.appId) || id, row: row, col: col };
    }
    if (type === 'folder') {
        const apps = listOf(s.apps).map(toStr).filter(Boolean);
        if (apps.length < 2) return null;
        return { id: id, type: 'folder', apps: apps, row: row, col: col };
    }
    if (type === 'widget') {
        const w = toStr(s.widget);
        if (!w) return null;
        const size = toStr(s.size) || 'square';
        return { id: id, type: 'widget', widget: w, size: size, row: row, col: col };
    }
    return null;
}
/** 加一件。坐标可省（内核找首个空位）。 */
export function addItemOf(layout, spec, opts) {
    const o = isPlain(opts) ? opts : {};
    const widgetCells = isPlain(o.widgetCells) ? o.widgetCells : FH_WIDGET_CELLS;
    const fail = function (reason) {
        return { ok: false, reason: reason, layout: layout, changes: emptyChanges(), at: null, line: '' };
    };
    if (!isPlain(layout) || !Array.isArray(layout.pages) || !layout.pages.length) return fail('bad-shape');
    const s = isPlain(spec) ? spec : {};
    const id = toStr(s.id);
    if (!id) return fail('no-id');
    if (findItem(layout, id)) return fail('dup-id');
    const pageId = toStr(s.pageId);
    const pi = pageId ? pageIndex(layout, pageId) : 0;
    if (pi < 0) return fail('page-not-found');
    const target = layout.pages[pi];
    if (listOf(target.items).length >= FH_ITEMS_PER_PAGE_MAX) return fail('page-full');
    const b = boardOf(target, widgetCells);
    let row = null;
    let col = null;
    if (isInt(s.row) && isInt(s.col)) {
        const probe = buildItem(s, id, s.row, s.col);
        if (!probe) return fail('bad-item');
        const sz = sizeOf(probe, widgetCells);
        if (s.row < 0 || s.col < 0 || s.row + sz.height > FH_GRID || s.col + sz.width > FH_GRID) return fail('out_of_grid');
        if (!areaFree(b.cells, probe, s.row, s.col, widgetCells)) return fail('occupied');
        row = s.row;
        col = s.col;
    } else {
        const probe = buildItem(s, id, null, null);
        if (!probe) return fail('bad-item');
        const spot = firstSpace(b.cells, probe, widgetCells);
        if (!spot) return fail('no_room');
        row = spot.row;
        col = spot.col;
    }
    const item = buildItem(s, id, row, col);
    if (!item) return fail('bad-item');
    const next = cloneLayout(layout);
    next.pages[pi].items = listOf(next.pages[pi].items).concat([item]);
    const changes = emptyChanges();
    changes.added = [id];
    return {
        ok: true, reason: '', layout: next, changes: changes, noop: false,
        at: { pageId: toStr(target.id), row: row, col: col, auto: !(isInt(s.row) && isInt(s.col)) },
        line: '加了一件 ' + id + ' · 放到 ' + (toStr(target.id) || ('第 ' + String(pi + 1) + ' 页'))
            + ' (' + String(row) + ',' + String(col) + ')',
    };
}
/** 挪一件。目标可给坐标，也可只给页（给了页就找该页首个空位）。失败原件留在原地。 */
export function moveItemOf(layout, id, target, opts) {
    const o = isPlain(opts) ? opts : {};
    const widgetCells = isPlain(o.widgetCells) ? o.widgetCells : FH_WIDGET_CELLS;
    const fail = function (reason) {
        return { ok: false, reason: reason, layout: layout, changes: emptyChanges(), at: null, line: '' };
    };
    if (!isPlain(layout) || !Array.isArray(layout.pages) || !layout.pages.length) return fail('bad-shape');
    const want = toStr(id);
    if (!want) return fail('no-id');
    const hit = findItem(layout, want);
    if (!hit) return fail('not-found');
    const t = isPlain(target) ? target : {};
    const dstId = toStr(t.pageId) || toStr(layout.pages[hit.page].id);
    const di = pageIndex(layout, dstId);
    if (di < 0) return fail('page-not-found');
    /* 原件**实际**落在哪：件可能没有显式 row/col（由 firstSpace 摆的），
     *   只看存入的 row/col 会把「挪到它本来就在的格」误报成一次编辑。 */
    const srcFace = placePageOf(layout.pages[hit.page], widgetCells);
    let srcRow = null;
    let srcCol = null;
    for (const pl of srcFace.placed) {
        if (pl.index === hit.item) { srcRow = pl.row; srcCol = pl.col; }
    }
    const next = cloneLayout(layout);
    const moved = next.pages[hit.page].items.splice(hit.item, 1)[0];
    if (listOf(next.pages[di].items).length >= FH_ITEMS_PER_PAGE_MAX) return fail('page-full');
    const dst = next.pages[di];
    const b = boardOf(dst, widgetCells);
    const plain = Object.assign({}, moved);
    delete plain.row;
    delete plain.col;
    let row = null;
    let col = null;
    if (isInt(t.row) && isInt(t.col)) {
        const sz = sizeOf(plain, widgetCells);
        if (t.row < 0 || t.col < 0 || t.row + sz.height > FH_GRID || t.col + sz.width > FH_GRID) return fail('out_of_grid');
        if (!areaFree(b.cells, plain, t.row, t.col, widgetCells)) return fail('occupied');
        row = t.row;
        col = t.col;
    } else {
        const spot = firstSpace(b.cells, plain, widgetCells);
        if (!spot) return fail('no_room');
        row = spot.row;
        col = spot.col;
    }
    /* 同页同格：这是「没改动」，按纪律 6 用 noop 如实说，不当成编辑成功。
     *   判的是**实际落点**（srcRow/srcCol），不是存入的 row/col —— 件可能本来就没有显式坐标。 */
    if (di === hit.page && srcRow === row && srcCol === col) {
        return { ok: true, reason: '', layout: layout, changes: emptyChanges(), noop: true, at: null, line: '位置没变：它本来就在 (' + String(row) + ',' + String(col) + ')' };
    }
    const placed = Object.assign({}, moved, { row: row, col: col });
    dst.items = listOf(dst.items).concat([placed]);
    const changes = emptyChanges();
    changes.moved = [want];
    return {
        ok: true, reason: '', layout: next, changes: changes, noop: false,
        at: { pageId: dstId, row: row, col: col, auto: !(isInt(t.row) && isInt(t.col)) },
        line: '挪了 ' + want + ' 到 ' + (dstId || ('第 ' + String(di + 1) + ' 页'))
            + ' (' + String(row) + ',' + String(col) + ')',
    };
}
/** 删一件，并连带从 dock 摘掉（纪律 4）。 */
export function removeItemOf(layout, id) {
    const fail = function (reason) {
        return { ok: false, reason: reason, layout: layout, changes: emptyChanges(), dockRemoved: false, line: '' };
    };
    if (!isPlain(layout) || !Array.isArray(layout.pages)) return fail('bad-shape');
    const want = toStr(id);
    if (!want) return fail('no-id');
    const hit = findItem(layout, want);
    if (!hit) return fail('not-found');
    const next = cloneLayout(layout);
    next.pages[hit.page].items.splice(hit.item, 1);
    const before = next.dock.length;
    next.dock = next.dock.filter(function (x) { return x !== want; });
    const dockRemoved = next.dock.length !== before;
    const changes = emptyChanges();
    changes.removed = [want];
    changes.dockChanged = dockRemoved;
    return {
        ok: true, reason: '', layout: next, changes: changes, dockRemoved: dockRemoved, noop: false,
        line: '删了 ' + want + (dockRemoved ? '（并从 dock 摘掉）' : ''),
    };
}
/** 同页重排：按原序塞进最前空位，消除空洞。挪不动的如实点名（不硬塞）。 */
export function compactPageOf(layout, pageId, opts) {
    const o = isPlain(opts) ? opts : {};
    const widgetCells = isPlain(o.widgetCells) ? o.widgetCells : FH_WIDGET_CELLS;
    const fail = function (reason) {
        return { ok: false, reason: reason, layout: layout, changes: emptyChanges(), spilled: [], line: '' };
    };
    if (!isPlain(layout) || !Array.isArray(layout.pages)) return fail('bad-shape');
    const pi = pageIndex(layout, toStr(pageId));
    if (pi < 0) return fail('page-not-found');
    const next = cloneLayout(layout);
    const items = next.pages[pi].items;
    const cells = blankGrid();
    const placed = [];
    const spilled = [];
    for (const item of items) {
        const bare = Object.assign({}, item);
        delete bare.row;
        delete bare.col;
        const spot = firstSpace(cells, bare, widgetCells);
        if (!spot) { spilled.push(toStr(item.id)); placed.push(item); continue; }
        markArea(cells, bare, spot.row, spot.col, widgetCells);
        placed.push(Object.assign({}, item, { row: spot.row, col: spot.col }));
    }
    next.pages[pi].items = placed;
    const movedIds = [];
    for (let i = 0; i < placed.length; i++) {
        const before = items[i];
        const after = placed[i];
        if (!isInt(before.row) || !isInt(before.col) || before.row !== after.row || before.col !== after.col) {
            movedIds.push(toStr(after.id));
        }
    }
    const changes = emptyChanges();
    changes.moved = movedIds;
    const noop = movedIds.length === 0 && spilled.length === 0;
    return {
        ok: true, reason: '', layout: next, changes: changes, spilled: spilled, noop: noop,
        line: noop
            ? '这一页本来就是紧凑的（没有空洞，位置一件没动）'
            : ('整理了这一页：动了 ' + String(movedIds.length) + ' 件'
                + (spilled.length ? ('，另有 ' + String(spilled.length) + ' 件放不回网格：' + spilled.join(' / ')) : '')),
    };
}
/** dock 增删。有一个不在册就整单拒绝（纪律 1）。 */
export function dockSetOf(layout, ids) {
    const fail = function (reason, extra) {
        return Object.assign({ ok: false, reason: reason, layout: layout, changes: emptyChanges(), unknown: [], line: '' }, extra || {});
    };
    if (!isPlain(layout) || !Array.isArray(layout.pages)) return fail('bad-shape');
    const wanted = [];
    for (const raw of listOf(ids)) {
        const id = toStr(raw);
        if (!id) continue;
        if (wanted.indexOf(id) < 0) wanted.push(id);
    }
    if (wanted.length > DOCK_MAX) return fail('dock-too-many', { unknown: [] });
    const unknown = [];
    for (const id of wanted) if (!findItem(layout, id)) unknown.push(id);
    if (unknown.length) return fail('dock-unknown', { unknown: unknown });
    const next = cloneLayout(layout);
    const same = next.dock.length === wanted.length && next.dock.every(function (x, i) { return x === wanted[i]; });
    next.dock = wanted;
    const changes = emptyChanges();
    changes.dockChanged = !same;
    return {
        ok: true, reason: '', layout: next, changes: changes, unknown: [], noop: same,
        line: same ? 'dock 没变（本来就是这几个）' : ('dock 改成 ' + String(wanted.length) + ' 件：' + (wanted.join(' / ') || '（空）')),
    };
}
/** 导出：机读 JSON + 人读摘要（两样都要，只给 JSON 用户读不懂，只给摘要机器读不回）。 */
export function exportLayoutOf(layout, opts) {
    const o = isPlain(opts) ? opts : {};
    const widgetCells = isPlain(o.widgetCells) ? o.widgetCells : FH_WIDGET_CELLS;
    if (!isPlain(layout) || !Array.isArray(layout.pages)) {
        return { ok: false, reason: 'bad-shape', json: '', text: '', lines: [] };
    }
    const norm = normalizeLayout(layout);
    if (!norm.layout) return { ok: false, reason: 'bad-shape', json: '', text: '', lines: [] };
    const lines = ['【自由桌面布局】'];
    let total = 0;
    for (let i = 0; i < norm.layout.pages.length; i++) {
        const page = norm.layout.pages[i];
        const pg = placePageOf(page, widgetCells);
        total += pg.items;
        lines.push((page.id || ('第 ' + String(i + 1) + ' 页'))
            + ' · ' + String(pg.items) + ' 件 · 占 ' + String(pg.used) + '/' + String(pg.cellsPerPage) + ' 格'
            + (pg.spilled.length ? (' · 放不下 ' + String(pg.spilled.length) + ' 件') : ''));
    }
    lines.push('合计 ' + String(total) + ' 件 · dock ' + String(norm.layout.dock.length) + ' 件'
        + (norm.notes.length ? (' · 收纳时裁过：' + norm.notes.join(' / ')) : ''));
    const json = JSON.stringify(norm.layout, null, 2);
    return { ok: true, reason: '', json: json, text: lines.join('\n'), lines: lines };
}
/** 拍一张快照（深拷贝，避免后续编辑改到快照里的对象）。 */
export function snapshotOf(layout, at) {
    if (!isPlain(layout) || !Array.isArray(layout.pages)) {
        return { ok: false, reason: 'bad-shape', at: null, layout: null };
    }
    return { ok: true, reason: '', at: (typeof at === 'number' && Number.isFinite(at)) ? at : 0, layout: cloneLayout(layout) };
}
/** 压栈：超上限丢最旧的，丢几条如实报出来（与既有 trimRows 同口径）。 */
export function pushSnapshotOf(stack, layout, at) {
    const snap = snapshotOf(layout, at);
    if (!snap.ok) return { ok: false, reason: 'bad-shape', stack: listOf(stack), dropped: 0 };
    const rows = listOf(stack).concat([snap]);
    const out = { ok: true, reason: '', stack: rows, dropped: 0 };
    if (rows.length > SNAPSHOT_MAX) {
        out.dropped = rows.length - SNAPSHOT_MAX;
        out.stack = rows.slice(out.dropped);
    }
    return out;
}
/** 撤销一步：栈空要明说撤不回去（纪律 5）。 */
export function restoreOf(stack) {
    const rows = listOf(stack);
    if (!rows.length) {
        return { ok: false, reason: 'no-snapshot', stack: [], layout: null, line: '没有可撤销的步骤：这个会话里还没改过布局。' };
    }
    const last = rows[rows.length - 1];
    return {
        ok: true, reason: '', stack: rows.slice(0, rows.length - 1),
        layout: cloneLayout(last && last.layout),
        line: '撤销到上一步（快照时刻 ' + String(last && last.at) + '）',
    };
}
/** 编辑原因翻人话（摆位三码复用 `grid-face.spillText` 的同一套码，这里只补编辑独有的）。 */
export function editText(reason) {
    const r = toStr(reason);
    if (r === 'bad-shape') return '布局不是可辨识的形状（要 { pages: [ { id, items } ] }）';
    if (r === 'bad-item') return '这件不成形：app 要 appId，folder 至少 2 个 app，widget 要组件名';
    if (r === 'no-id') return '这件没有 id：id 是它在布局里的唯一名字，没有就无从编辑';
    if (r === 'dup-id') return 'id 已经被别的件占了：布局里 id 必须全局唯一';
    if (r === 'page-not-found') return '指定的页不存在（页 id 拼错了？）';
    if (r === 'page-full') return '这页已经 16 件了（件数上限），先挪走一件';
    if (r === 'occupied') return '指定位置被别的件占了';
    if (r === 'out_of_grid') return '指定位置超出 4×4 网格';
    if (r === 'no_room') return '这页 16 格已经占满（组件吃多格，件数没到 16 也会满）';
    if (r === 'not-found') return '布局里没有这件 id';
    if (r === 'dock-unknown') return 'dock 只认在册件：给的 id 里有布局中不存在的';
    if (r === 'dock-too-many') return 'dock 最多 4 件';
    if (r === 'no-snapshot') return '没有可撤销的步骤';
    return '未识别原因 · ' + r;
}
/** 面自检：六件事各跑一遍最小路径，问题按名字点名。 */
export function layoutEditSelfCheck() {
    const problems = [];
    const layout = {
        pages: [
            { id: 'p1', items: [{ id: 'a', type: 'app', appId: 'clock' }] },
            { id: 'p2', items: [] },
        ],
        dock: [],
    };
    /* ① 加一件：自动找位落在 (0,1)（a 占了 (0,0)）。 */
    const add = addItemOf(layout, { id: 'b', type: 'app', appId: 'note' });
    if (!add.ok) problems.push('add-ok');
    if (!add.at || add.at.row !== 0 || add.at.col !== 1) problems.push('add-spot');
    if (add.changes.added.length !== 1 || add.changes.added[0] !== 'b') problems.push('add-changes');
    /* 加重复 id 要拒。 */
    if (addItemOf(layout, { id: 'a', type: 'app' }).reason !== 'dup-id') problems.push('add-dup');
    /* 指定坐标被占要报 occupied，且货真报的不是 no_room。 */
    if (addItemOf(layout, { id: 'c', type: 'app', row: 0, col: 0 }).reason !== 'occupied') problems.push('add-occupied');
    /* ② 挪：失败时原件留在原地（纪律 3）。 */
    const badMove = moveItemOf(layout, 'a', { row: 5, col: 5 });
    if (badMove.ok !== false || badMove.reason !== 'out_of_grid') problems.push('move-out');
    if (JSON.stringify(badMove.layout) !== JSON.stringify(layout)) problems.push('move-keeps');
    const mv = moveItemOf(layout, 'a', { pageId: 'p2' });
    if (!mv.ok || mv.at.pageId !== 'p2') problems.push('move-page');
    if (mv.changes.moved[0] !== 'a') problems.push('move-changes');
    /* ③ 删件连带 dock（纪律 4）。 */
    const withDock = dockSetOf(layout, ['a']).layout;
    const rm = removeItemOf(withDock, 'a');
    if (!rm.ok || rm.changes.removed[0] !== 'a') problems.push('remove');
    if (rm.dockRemoved !== true || rm.layout.dock.length !== 0) problems.push('remove-dock');
    if (removeItemOf(layout, 'zz').reason !== 'not-found') problems.push('remove-missing');
    /* ④ 整理：把 (1,1) 的件压回最前空位。 */
    const messy = { pages: [{ id: 'p1', items: [{ id: 'x', type: 'app', row: 1, col: 1 }, { id: 'y', type: 'app' }] }], dock: [] };
    const cp = compactPageOf(messy, 'p1');
    if (!cp.ok) problems.push('compact-ok');
    if (cp.layout.pages[0].items[0].row !== 0 || cp.layout.pages[0].items[0].col !== 0) problems.push('compact-spot');
    if (compactPageOf(cp.layout, 'p1').noop !== true) problems.push('compact-idempotent');
    /* ⑤ dock：有一个不认就整单拒（纪律 1）。 */
    if (dockSetOf(layout, ['a', 'zz']).reason !== 'dock-unknown') problems.push('dock-unknown');
    if (dockSetOf(layout, ['a', 'zz']).layout.dock.length !== 0) problems.push('dock-atomic');
    if (dockSetOf(layout, ['a']).layout.dock[0] !== 'a') problems.push('dock-set');
    /* ⑥ 导出与撤销。 */
    const ex = exportLayoutOf(layout);
    if (!ex.ok || ex.text.indexOf('自由桌面布局') < 0) problems.push('export');
    if (JSON.parse(ex.json).pages.length !== 2) problems.push('export-json');
    if (restoreOf([]).reason !== 'no-snapshot') problems.push('restore-empty');
    const pushed = pushSnapshotOf([], layout, 7);
    const back = restoreOf(pushed.stack);
    if (!back.ok || back.stack.length !== 0) problems.push('restore');
    if (JSON.stringify(back.layout) !== JSON.stringify(cloneLayout(layout))) problems.push('restore-layout');
    /* 纪律 2：两套门不许塌成一格 —— 组件吃 8 格，两件就占满，第三件是 no_room 而不是 page-full。 */
    const heavy = { pages: [{ id: 'p1', items: [
        { id: 'w1', type: 'widget', widget: 'clock', size: 'wide' },
        { id: 'w2', type: 'widget', widget: 'clock', size: 'wide' },
    ] }], dock: [] };
    const full = addItemOf(heavy, { id: 'w3', type: 'widget', widget: 'clock', size: 'wide' });
    if (full.reason !== 'no_room') problems.push('celled-full');
    const line = '布局编辑：加件 ' + (add.ok ? '可用' : '挂了') + ' · 挪件 ' + (mv.ok ? '可用' : '挂了')
        + ' · 撤销 ' + (back.ok ? '可用' : '挂了');
    return { ok: problems.length === 0, problems: problems, line: line };
}