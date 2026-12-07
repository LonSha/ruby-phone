/* ============================================================
 * tests/apps-freehome-grid-face.test.mjs — R27-O14 判据（10 条）
 *
 * 立项前提（记下来，因为它是这一片唯一的价值来源）：
 *   freehome-data.js 有整套 4×4 占位模型（sizeOf / areaFree / markArea /
 *   firstSpace / positionsValid / canFit / pageFits），而 freehome-view.js
 *   此前只印一句「页 N / 余 M · app a · 夹 f · 组件 w」——**格子一次都没画过**，
 *   审计问题还是 `no_room_page_1` 这种机器码。
 *   所以这一片不是「加功能」，是「把内核早就算出来的东西显示出来」。
 *
 * 判据取向：
 *   ① 几何不许在本面重算（sizeOf / areaFree / markArea / firstSpace 必须来自内核）；
 *   ② 摆不下要分因（出格 / 被占 / 没空地），不许糊成一句「放不下」；
 *   ③ 机器码翻译必须**对着内核真会 push 的码**验证 —— 用 layoutProblems
 *      生成一批坏布局，逐码喂给 humanizeProblem，任何一条翻不出来就算红；
 *   ④ 认不出的码必须自曝（ok:false / unknown 计数），不许编；
 *   ⑤ 只读：不碰 storage、不写回执。
 * ============================================================ */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
    FH_GRID, FH_ITEMS_PER_PAGE_MAX,
    placePageOf, gridFaceOf, spillTotalsOf, humanizeProblem, humanizeProblems,
    labelOf, spillText, gridSummaryOf
} from '../apps/freehome/grid-face.js';
import { layoutProblems, normalizeLayout } from '../apps/freehome/freehome-data.js';

const SRC = new URL('../apps/freehome/grid-face.js', import.meta.url);
const code = readFileSync(SRC, 'utf8');

function app(id, row, col) {
    const o = { id: id, type: 'app', appId: id };
    if (row !== undefined) { o.row = row; o.col = col; }
    return o;
}
function wide(id, row, col) {
    const o = { id: id, type: 'widget', widget: 'clock', size: 'wide' };
    if (row !== undefined) { o.row = row; o.col = col; }
    return o;
}

test('① 几何从内核来：本面 import sizeOf/areaFree/markArea/firstSpace，不自己算宽高', () => {
    assert.ok(/sizeOf/.test(code) && /areaFree/.test(code) && /markArea/.test(code) && /firstSpace/.test(code), '四个几何函数必须从内核 import');
    assert.ok(!/'wide'/.test(code), '不许在本面重写 wide→4×2 的查表');
    assert.equal(FH_GRID, 4);
});

test('② 显式坐标优先：row/col 给的照原位放，auto=false', () => {
    const pg = placePageOf({ id: 'p1', items: [app('a', 2, 3)] }, null);
    assert.equal(pg.placed.length, 1);
    assert.deepEqual([pg.placed[0].row, pg.placed[0].col], [2, 3]);
    assert.equal(pg.placed[0].auto, false);
    assert.equal(pg.used, 1);
    assert.equal(pg.free, 15);
});

test('③ wide 组件吃 4×2 = 8 格（用内核 sizeOf 的答案，不是本面猜的）', () => {
    const pg = placePageOf({ id: 'p1', items: [wide('w', 0, 0)] }, null);
    assert.equal(pg.placed[0].w, 4);
    assert.equal(pg.placed[0].h, 2);
    assert.equal(pg.used, 8);
    assert.equal(pg.free, 8);
});

test('④ 出格与撞位分开报：col=3 + w=4 是 out_of_grid，同位叠放是 occupied', () => {
    const out = placePageOf({ id: 'p1', items: [wide('w', 0, 3)] }, null);
    assert.equal(out.spilled.length, 1);
    assert.equal(out.spilled[0].why, 'out_of_grid');
    assert.match(spillText('out_of_grid'), /超出 4×4/);

    const hit = placePageOf({ id: 'p1', items: [app('a', 1, 1), app('b', 1, 1)] }, null);
    assert.equal(hit.spilled.length, 1);
    assert.equal(hit.spilled[0].why, 'occupied');
    assert.equal(hit.spilled[0].label, 'b');
    assert.match(spillText('occupied'), /被别的件占了/);
});

test('⑤ 没给坐标的走 firstSpace 自动找位，并标 auto=true（用户要知道位置是谁给的）', () => {
    const pg = placePageOf({ id: 'p1', items: [app('a'), app('b')] }, null);
    assert.deepEqual(pg.placed.map(function (p) { return [p.row, p.col, p.auto]; }), [[0, 0, true], [0, 1, true]]);
    assert.equal(spillTotalsOf({ pages: [pg] }).autoPlaced, 2);
});

test('⑥ 16 格占满后再来一件是 no_room，不是「静默丢弃」', () => {
    const items = [];
    for (let i = 0; i < 17; i++) items.push(app('a' + i));
    const pg = placePageOf({ id: 'p1', items: items }, null);
    assert.equal(pg.used, 16);
    assert.equal(pg.free, 0);
    assert.equal(pg.placed.length, 16);
    assert.equal(pg.spilled.length, 1);
    assert.equal(pg.spilled[0].why, 'no_room');
    assert.match(spillText('no_room'), /16 格/);
});

test('⑦ crowded：件数没到 16 但格子已满 —— 必须单列，否则页面会说「还能放 3 件」', () => {
    const pg = placePageOf({ id: 'p1', items: [wide('w1', 0, 0), wide('w2', 2, 0)] }, null);
    assert.equal(pg.used, 16);
    assert.equal(pg.items, 2);
    assert.equal(pg.itemsLeft, 14);
    assert.equal(pg.crowded, true, '16 格满、件数 2 < 16 → crowded');
    const sp = spillTotalsOf({ pages: [pg] });
    assert.equal(sp.crowded, 1);
    assert.match(gridSummaryOf(gridFaceOf({ pages: [{ id: 'p1', items: [wide('w1', 0, 0), wide('w2', 2, 0)] }] })), /格子满了/);
});

test('⑧ 三态：none ≠ empty ≠ ok（「还没收」不许冒充「0 页的布局」）', () => {
    assert.equal(gridFaceOf(null).state, 'none');
    assert.equal(gridFaceOf({ pages: [] }).state, 'empty');
    assert.equal(gridFaceOf({ pages: [{ id: 'p1', items: [] }] }).state, 'ok');
    assert.match(gridSummaryOf(gridFaceOf(null)), /还没收过布局/);
    assert.match(gridSummaryOf(gridFaceOf({ pages: [] })), /一页都没有/);
    assert.notEqual(gridSummaryOf(gridFaceOf(null)), gridSummaryOf(gridFaceOf({ pages: [] })));
});

test('⑨ 机器码翻译对得上内核真会 push 的每一个码（拿 layoutProblems 现场生成）', () => {
    const manyPages = [];
    for (let i = 0; i < 31; i++) manyPages.push({ id: 'p' + i, items: [app('a' + i)] });
    const bad = {
        pages: [
            { id: 'p1', items: [app('dup'), app('dup'), app('ghost', 0, 0)] },
            { id: 'p2', items: [{ id: 'f1', type: 'folder', apps: ['x'] }, { id: 'w1', type: 'widget', widget: 'nope' }] },
            { id: 'p3', items: [wide('w2', 0, 0), wide('w3', 0, 0)] },
            { id: 'p4', items: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17] }
        ],
        dock: ['nobody']
    };
    const codes = layoutProblems(bad, {});
    assert.ok(codes.length >= 6, '这股坏布局至少要报出 6 条，实际 ' + codes.length);
    for (const c of codes) {
        const r = humanizeProblem(c);
        assert.equal(r.ok, true, '内核真会 push 的码必须翻得出：' + c);
        assert.ok(r.text.length > 0 && r.text !== c, '不许把码原样当译文：' + c);
        assert.notEqual(r.level, 'unknown', c);
    }
    /* 再验归一（notes）那一族：pages_overflow_N / page_N_items_overflow_N */
    const norm = normalizeLayout({ pages: manyPages });
    assert.ok(norm.notes.length >= 1, '31 页必须被归一裁掉');
    for (const n of norm.notes) assert.equal(humanizeProblem(n).ok, true, '归一 notes 也必须翻得出：' + n);
    const np = normalizeLayout({ pages: [{ id: 'p1', items: new Array(20).fill(null) }] });
    for (const n of np.notes) assert.equal(humanizeProblem(n).ok, true, '页内溢出 notes 必须翻得出：' + n);
});

test('⑩ 认不出的码自曝，不编解释；unknown 单独计数不混进 0 问题', () => {
    const r = humanizeProblem('wat_is_this_42');
    assert.equal(r.ok, false);
    assert.equal(r.level, 'unknown');
    assert.match(r.text, /未识别/);
    const agg = humanizeProblems(['bad_shape', 'wat_is_this_42', 'no_room_p1']);
    assert.equal(agg.total, 3);
    assert.equal(agg.errors, 2);
    assert.equal(agg.unknown, 1);
    assert.equal(humanizeProblems([]).total, 0);
});

test('⑪ 只读：本面不碰 storage / 不写回执 / 不改 layout', () => {
    /* 负控制按「真调用」判，不按字面判 —— 头注里写着「不写 storage」也会被 `storage` 命中，
     * 上一版这条就这么误伤过一次（探针对着源码 grep 常犯这个错）。 */
    assert.ok(!/storage\s*\./.test(code), '不许读 storage');
    assert.ok(!/\.get\(|\.set\(/.test(code), '不许读写会话键');
    assert.ok(!/writeReceipt|localStorage/.test(code), '不许写回执');
    assert.ok(!/\.splice\(|\.sort\(/.test(code), '不许就地改传进来的数组');
    assert.ok(!/window\.|document\./.test(code), '纯函数面不碰 DOM');
});

test('⑫ labelOf：三型各说各的，没名字就说没名字', () => {
    assert.equal(labelOf({ type: 'app', appId: 'wechat' }), 'wechat');
    assert.match(labelOf({ type: 'folder', apps: ['a', 'b', 'c'] }), /3 件/);
    assert.match(labelOf({ type: 'widget', widget: 'clock' }), /clock/);
    assert.equal(labelOf({ type: 'mystery' }), '未命名件');
    assert.equal(labelOf(null), '未命名件');
});

test('⑬ 上限常量与内核一致（不许本面另立一套）', () => {
    assert.equal(FH_ITEMS_PER_PAGE_MAX, 16);
    assert.equal(FH_ITEMS_PER_PAGE_MAX, FH_GRID * FH_GRID);
    const pg = placePageOf({ id: 'p', items: [] }, null);
    assert.equal(pg.cellsPerPage, 16);
});
