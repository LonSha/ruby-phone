/* tests/apps-freehome-layout-edit-face.test.mjs — R28-BO14 布局单件编辑面
 * 覆盖六件事（加 / 挪 / 删 / 整理 / dock / 导出与撤销）+ 六条纪律 + App 与视图真接线。
 * 载体说明：R28 计划写 `freehome layout`，而 apps/freehome 已有布局治理内核与网格面，
 * 缺的是「一条编辑路径都没有」—— 内核里 firstSpace / areaFree / markArea 在 App 侧
 * 一次都没被调用过。本包补的是编辑，不是另一套内核。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
    SNAPSHOT_MAX,
    DOCK_MAX,
    addItemOf,
    moveItemOf,
    removeItemOf,
    compactPageOf,
    dockSetOf,
    exportLayoutOf,
    snapshotOf,
    pushSnapshotOf,
    restoreOf,
    editText,
    layoutEditSelfCheck,
} from '../apps/freehome/layout-edit-face.js';
import { FH_ITEMS_PER_PAGE_MAX, layoutProblems } from '../apps/freehome/freehome-data.js';
import { FreehomeApp } from '../apps/freehome/freehome-app.js';
import { FreehomeView } from '../apps/freehome/freehome-view.js';
const base = () => ({
    pages: [
        { id: 'p1', items: [{ id: 'a', type: 'app', appId: 'clock' }] },
        { id: 'p2', items: [] },
    ],
    dock: [],
});
/* 16 件的小 app（把一页塞满件数，但不占满格子：16 件 1×1 恰好 16 格）。 */
function fullPage() {
    const items = [];
    for (let i = 0; i < FH_ITEMS_PER_PAGE_MAX; i++) items.push({ id: 'i' + String(i), type: 'app' });
    return { pages: [{ id: 'p1', items: items }], dock: [] };
}
function makeApp(seed) {
    const map = new Map(Object.entries(seed || {}));
    const storage = {
        get(k, d) { return map.has(k) ? map.get(k) : d; },
        set(k, v) { map.set(k, v); return true; },
    };
    const app = new FreehomeApp(null, storage);
    app._probe();
    return { app, map };
}
test('BO14-1 常量与自检', () => {
    assert.equal(SNAPSHOT_MAX, 20);
    assert.equal(DOCK_MAX, 4);
    const r = layoutEditSelfCheck();
    assert.equal(r.ok, true);
    assert.deepEqual(r.problems, []);
    assert.match(r.line, /布局编辑：加件 可用 · 挪件 可用 · 撤销 可用/);
});
test('BO14-2 加件：不给坐标就走内核首个空位', () => {
    const r = addItemOf(base(), { id: 'b', type: 'app', appId: 'note' });
    assert.equal(r.ok, true);
    assert.equal(r.at.row, 0);
    assert.equal(r.at.col, 1, 'a 占了 (0,0)，首个空位应是 (0,1)');
    assert.equal(r.at.auto, true);
    assert.deepEqual(r.changes.added, ['b'], '纪律6：加了谁要说出来');
    assert.equal(r.layout.pages[0].items.length, 2);
    /* 负控制：入参没被就地改（面是纯函数） */
    assert.equal(base().pages[0].items.length, 1);
});
test('BO14-3 加件：给坐标就按坐标放，auto=false', () => {
    const r = addItemOf(base(), { id: 'b', type: 'app', row: 2, col: 3 });
    assert.equal(r.ok, true);
    assert.equal(r.at.auto, false);
    assert.equal(r.at.row, 2);
    assert.equal(r.at.col, 3);
});
test('BO14-4 加件拒绝：no-id / dup-id / bad-item / page-not-found 逐因说清', () => {
    assert.equal(addItemOf(base(), { type: 'app' }).reason, 'no-id');
    assert.equal(addItemOf(base(), { id: 'a', type: 'app' }).reason, 'dup-id');
    assert.equal(addItemOf(base(), { id: 'f', type: 'folder', apps: ['x'] }).reason, 'bad-item', '文件夹只有 1 件');
    assert.equal(addItemOf(base(), { id: 'w', type: 'widget' }).reason, 'bad-item', '组件没有名字');
    assert.equal(addItemOf(base(), { id: 'z', type: 'app', pageId: 'nope' }).reason, 'page-not-found');
    /* 失败返回的布局必须是入参原样（纪律1：不尽力而为） */
    const l = base();
    assert.equal(addItemOf(l, { id: 'a', type: 'app' }).layout, l);
});
test('BO14-5 加件拒绝：occupied 与 out_of_grid 分面（不是同一句「放不下」）', () => {
    assert.equal(addItemOf(base(), { id: 'c', type: 'app', row: 0, col: 0 }).reason, 'occupied');
    assert.equal(addItemOf(base(), { id: 'c', type: 'app', row: 9, col: 0 }).reason, 'out_of_grid');
    assert.equal(addItemOf(base(), { id: 'c', type: 'app', row: -1, col: 0 }).reason, 'out_of_grid');
    /* 4×2 组件放在 col=2 会出右边界 */
    assert.equal(addItemOf(base(), { id: 'w', type: 'widget', widget: 'clock', size: 'wide', row: 0, col: 2 }).reason, 'out_of_grid');
});
test('BO14-6 纪律2：件数满说 page-full，格子满说 no_room，两件事不许塌成一格', () => {
    const full = addItemOf(fullPage(), { id: 'extra', type: 'app' });
    assert.equal(full.reason, 'page-full');
    /* 两件 4×2 组件吃掉 16 格，件数只有 2 */
    const heavy = { pages: [{ id: 'p1', items: [
        { id: 'w1', type: 'widget', widget: 'clock', size: 'wide' },
        { id: 'w2', type: 'widget', widget: 'clock', size: 'wide' },
    ] }], dock: [] };
    assert.equal(addItemOf(heavy, { id: 'w3', type: 'app' }).reason, 'no_room');
    assert.notEqual(editText('page-full'), editText('no_room'), '两句话必须不同');
});
test('BO14-7 挪件：跨页成功，changes 点名', () => {
    const r = moveItemOf(base(), 'a', { pageId: 'p2' });
    assert.equal(r.ok, true);
    assert.equal(r.at.pageId, 'p2');
    assert.deepEqual(r.changes.moved, ['a']);
    assert.equal(r.layout.pages[0].items.length, 0);
    assert.equal(r.layout.pages[1].items.length, 1);
    /* 落点合法：校验器不再抱怨 */
    assert.deepEqual(layoutProblems(r.layout, {}), []);
});
test('BO14-8 纪律3：挪失败时布局是入参原样（不许挪一半就把件弄丢）', () => {
    const l = base();
    const before = JSON.stringify(l);
    for (const [target, why] of [
        [{ row: 9, col: 0 }, 'out_of_grid'],
        [{ pageId: 'nope' }, 'page-not-found'],
    ]) {
        const r = moveItemOf(l, 'a', target);
        assert.equal(r.ok, false, '本该失败：' + why);
        assert.equal(r.reason, why);
        assert.equal(JSON.stringify(r.layout), before, '失败后布局被改了：' + why);
    }
    assert.equal(moveItemOf(l, 'zz', {}).reason, 'not-found');
    /* 目标格被别的件占了：件也不许丢 */
    const two = { pages: [{ id: 'p1', items: [
        { id: 'a', type: 'app', row: 0, col: 0 },
        { id: 'b', type: 'app', row: 0, col: 1 },
    ] }], dock: [] };
    const occ = moveItemOf(two, 'a', { row: 0, col: 1 });
    assert.equal(occ.reason, 'occupied');
    assert.equal(occ.layout.pages[0].items.length, 2, '件在失败后被弄丢了');
    /* 目标页件数满：件也不许丢 */
    const full = { pages: [
        { id: 'p1', items: [{ id: 'a', type: 'app' }] },
        { id: 'p2', items: fullPage().pages[0].items },
    ], dock: [] };
    const r2 = moveItemOf(full, 'a', { pageId: 'p2' });
    assert.equal(r2.reason, 'page-full');
    assert.equal(r2.layout.pages[0].items.length, 1, '件在失败后被弄丢了');
});
test('BO14-8b 挪到「自己本来就在的格」是 noop —— 判实际落点，不判存储里的坐标', () => {
    /* 件没有显式坐标（由首个空位摆到 (0,0)）：挪到 (0,0) 不许算成一次编辑。 */
    const implicit = base();
    const noop = moveItemOf(implicit, 'a', { row: 0, col: 0 });
    assert.equal(noop.ok, true);
    assert.equal(noop.noop, true, '把「没动」报成了「挪好了」');
    assert.deepEqual(noop.changes.moved, []);
    assert.equal(noop.layout, implicit);
    /* 挪到另一个空位就是真改动 */
    const real = moveItemOf(implicit, 'a', { row: 0, col: 1 });
    assert.equal(real.noop, false);
    assert.equal(real.at.col, 1);
});
test('BO14-9 纪律6：挪到同一格是 noop，不许说成改好了', () => {
    const l = { pages: [{ id: 'p1', items: [{ id: 'a', type: 'app', row: 0, col: 0 }] }], dock: [] };
    const r = moveItemOf(l, 'a', { row: 0, col: 0 });
    assert.equal(r.ok, true);
    assert.equal(r.noop, true);
    assert.deepEqual(r.changes.moved, []);
    assert.ok(r.line.includes('位置没变'));
    assert.equal(r.layout, l, 'noop 不该产出新布局');
});
test('BO14-10 纪律4：删件连带从 dock 摘掉', () => {
    const withDock = dockSetOf(base(), ['a']).layout;
    assert.deepEqual(withDock.dock, ['a']);
    const r = removeItemOf(withDock, 'a');
    assert.equal(r.ok, true);
    assert.deepEqual(r.changes.removed, ['a']);
    assert.equal(r.dockRemoved, true);
    assert.deepEqual(r.layout.dock, [], 'dock 里留了孤儿 id');
    assert.deepEqual(layoutProblems(r.layout, { dockIds: [] }), [], '删完还报 dock_unknown');
    /* 不在 dock 里的件：dockRemoved=false，但删除照旧 */
    const r2 = removeItemOf(base(), 'a');
    assert.equal(r2.ok, true);
    assert.equal(r2.dockRemoved, false);
    assert.equal(removeItemOf(base(), 'zz').reason, 'not-found');
});
test('BO14-11 整理：空洞被压掉，且整理过的页再整理就是 noop', () => {
    const messy = { pages: [{ id: 'p1', items: [
        { id: 'x', type: 'app', row: 1, col: 1 },
        { id: 'y', type: 'app' },
    ] }], dock: [] };
    const r = compactPageOf(messy, 'p1');
    assert.equal(r.ok, true);
    assert.equal(r.noop, false);
    assert.equal(r.layout.pages[0].items[0].row, 0);
    assert.equal(r.layout.pages[0].items[0].col, 0, '第一件应被压到 (0,0)');
    assert.ok(r.changes.moved.indexOf('x') >= 0);
    const again = compactPageOf(r.layout, 'p1');
    assert.equal(again.ok, true);
    assert.equal(again.noop, true);
    assert.deepEqual(again.changes.moved, []);
    assert.ok(again.line.includes('本来就是紧凑的'));
    assert.equal(compactPageOf(base(), 'nope').reason, 'page-not-found');
});
test('BO14-12 整理：放不回网格的件如实点名（不硬塞、不静默丢）', () => {
    /* 三件 4×2 组件 = 24 格，超一页 16 格；第三件在整理时必然放不下。 */
    const heavy = { pages: [{ id: 'p1', items: [
        { id: 'w1', type: 'widget', widget: 'clock', size: 'wide' },
        { id: 'w2', type: 'widget', widget: 'clock', size: 'wide' },
        { id: 'w3', type: 'widget', widget: 'clock', size: 'wide' },
    ] }], dock: [] };
    const r = compactPageOf(heavy, 'p1');
    assert.equal(r.ok, true);
    assert.equal(r.spilled.length, 1);
    assert.deepEqual(r.spilled, ['w3']);
    assert.ok(r.line.includes('放不回网格'));
    assert.equal(r.layout.pages[0].items.length, 3, '放不下的件被删掉了');
});
test('BO14-13 dock：只认在册件，有一个不认就整单拒（原子）', () => {
    assert.deepEqual(dockSetOf(base(), ['a']).layout.dock, ['a']);
    const bad = dockSetOf(base(), ['a', 'zz']);
    assert.equal(bad.ok, false);
    assert.equal(bad.reason, 'dock-unknown');
    assert.deepEqual(bad.unknown, ['zz']);
    assert.deepEqual(bad.layout.dock, [], '整单拒绝时不许少放几个');
    /* 去重 + 顺序即所给顺序 */
    assert.deepEqual(dockSetOf(base(), ['a', 'a']).layout.dock, ['a']);
    /* 超过 4 件直接拒 */
    const five = { pages: [{ id: 'p1', items: ['a', 'b', 'c', 'd', 'e'].map(function (id) { return { id: id, type: 'app' }; }) }], dock: [] };
    assert.equal(dockSetOf(five, ['a', 'b', 'c', 'd', 'e']).reason, 'dock-too-many');
    /* 没变就是 noop */
    const same = dockSetOf(dockSetOf(base(), ['a']).layout, ['a']);
    assert.equal(same.noop, true);
});
test('BO14-14 导出：人读摘要与机读 JSON 两样都在', () => {
    const r = exportLayoutOf(base());
    assert.equal(r.ok, true);
    assert.ok(r.text.includes('【自由桌面布局】'));
    assert.ok(r.text.includes('合计 1 件'));
    const back = JSON.parse(r.json);
    assert.equal(back.pages.length, 2);
    assert.equal(back.pages[0].items.length, 1);
    /* 坏形状：导出要拒，不许返回空串冒充成功 */
    const bad = exportLayoutOf({ pages: 'nope' });
    assert.equal(bad.ok, false);
    assert.equal(bad.reason, 'bad-shape');
    assert.equal(bad.text, '');
});
test('BO14-15 快照：深拷贝（后续改布局不会改到快照）', () => {
    const l = base();
    const snap = snapshotOf(l, 100);
    assert.equal(snap.ok, true);
    assert.equal(snap.at, 100);
    l.pages[0].items.push({ id: 'late', type: 'app' });
    assert.equal(snap.layout.pages[0].items.length, 1, '快照被后续编辑改到了');
    assert.equal(snapshotOf(null, 1).reason, 'bad-shape');
});
test('BO14-16 快照栈：超上限丢最旧的，丢几条如实报', () => {
    let stack = [];
    let dropped = 0;
    for (let i = 0; i < SNAPSHOT_MAX + 3; i++) {
        const p = pushSnapshotOf(stack, base(), i);
        stack = p.stack;
        dropped += p.dropped;
    }
    assert.equal(stack.length, SNAPSHOT_MAX);
    assert.equal(dropped, 3, '丢了 3 条没报出来');
    assert.equal(stack[stack.length - 1].at, SNAPSHOT_MAX + 2, '最后压进去的应在栈顶');
});
test('BO14-17 撤销：栈空要明说撤不回去（纪律5），有快照才回退', () => {
    const empty = restoreOf([]);
    assert.equal(empty.ok, false);
    assert.equal(empty.reason, 'no-snapshot');
    assert.ok(empty.line.includes('没有可撤销的步骤'));
    const pushed = pushSnapshotOf([], base(), 7);
    const back = restoreOf(pushed.stack);
    assert.equal(back.ok, true);
    assert.equal(back.stack.length, 0);
    assert.equal(back.layout.pages.length, 2);
    assert.ok(back.line.includes('撤销到上一步'));
    /* 撤销一次就用掉了：再来一次是栈空 */
    assert.equal(restoreOf(back.stack).reason, 'no-snapshot');
});
test('BO14-18 editText：每个原因都有人话，未知的不编解释', () => {
    for (const code of ['bad-shape', 'bad-item', 'no-id', 'dup-id', 'page-not-found',
        'page-full', 'occupied', 'out_of_grid', 'no_room', 'not-found',
        'dock-unknown', 'dock-too-many', 'no-snapshot']) {
        const t = editText(code);
        assert.ok(t && !t.includes('未识别'), '缺文案：' + code);
    }
    assert.ok(editText('weird-code').includes('未识别原因'));
});
test('BO14-19 纪律1：连加件都必须在校验器下站得住（改完的布局不报新问题）', () => {
    let l = base();
    const r1 = addItemOf(l, { id: 'b', type: 'app', appId: 'note' });
    l = r1.layout;
    assert.deepEqual(layoutProblems(l, {}), []);
    const r2 = moveItemOf(l, 'b', { pageId: 'p2', row: 1, col: 2 });
    l = r2.layout;
    assert.deepEqual(layoutProblems(l, {}), []);
    const r3 = compactPageOf(l, 'p2');
    l = r3.layout;
    assert.deepEqual(layoutProblems(l, {}), []);
});
test('BO14-20 接线判据：app 有面 import / 构造期自检 / 七个出口；视图七个动作', () => {
    const app = readFileSync(new URL('../apps/freehome/freehome-app.js', import.meta.url), 'utf8');
    assert.ok(app.includes("from './layout-edit-face.js'"));
    assert.ok(app.includes('this._editSurface = layoutEditSelfCheck()'), '构造期没跑面自检');
    for (const m of ['addItem(', 'moveItem(', 'removeItem(', 'compactPage(', 'dockSet(', 'exportLayout(', 'undoLayout(']) {
        assert.ok(app.includes(m), '缺出口 ' + m);
    }
    assert.ok(app.includes('_snapshotBefore()'), '编辑没拍快照，撤销就无从回退');
    const view = readFileSync(new URL('../apps/freehome/freehome-view.js', import.meta.url), 'utf8');
    for (const act of ['add-item', 'move-item', 'remove-item', 'compact-page', 'set-dock', 'export-layout', 'undo-layout']) {
        assert.ok(view.includes('data-act="' + act + '"'), '视图缺动作 ' + act);
    }
    for (const call of ['self.app.addItem(', 'self.app.moveItem(', 'self.app.removeItem(', 'self.app.compactPage(',
        'self.app.dockSet(', 'self.app.exportLayout(', 'self.app.undoLayout(']) {
        assert.ok(view.includes(call), '视图没真调 ' + call);
    }
});
test('BO14-21 App 真跑：收布局 → 加件 → 落盘 → 撤销回到原样', () => {
    const { app, map } = makeApp();
    const r = app.intakeLayout(JSON.stringify(base()));
    assert.equal(r.ok, true);
    assert.equal(app.readings().apps, 1);
    const add = app.addItem({ id: 'b', type: 'app', appId: 'note' });
    assert.equal(add.ok, true);
    assert.equal(app.readings().apps, 2);
    /* 落盘：改完的布局真进了 storage */
    const saved = map.get('fh_layout');
    assert.ok(saved && Array.isArray(saved.pages));
    assert.equal(saved.pages[0].items.length, 2);
    /* 台账记了一条 add_item */
    assert.equal(app.readings().pages, 2);
    const undo = app.undoLayout();
    assert.equal(undo.ok, true);
    assert.equal(app.readings().apps, 1, '撤销没回到 1 件');
    assert.equal(map.get('fh_layout').pages[0].items.length, 1);
    /* 再撤一次：栈空，如实报 */
    const again = app.undoLayout();
    assert.equal(again.ok, false);
    assert.equal(again.reason, 'no-snapshot');
});
test('BO14-22 App 真跑：删件 / dock / 整理 / 导出 / 没有布局时的失败面', () => {
    const { app } = makeApp();
    /* 没有布局时编辑要如实失败，不许崩 */
    assert.equal(app.addItem({ id: 'a', type: 'app' }).ok, false);
    app.intakeLayout(JSON.stringify(base()));
    assert.equal(app.dockSet(['a']).ok, true);
    assert.equal(app.removeItem('a').ok, true);
    assert.deepEqual(app._layout.dock, [], 'App 侧删件没同步 dock');
    assert.equal(app.compactPage('p1').ok, true);
    const ex = app.exportLayout();
    assert.equal(ex.ok, true);
    assert.ok(ex.json.includes('"pages"'));
    /* 空 dock 串（视图里 split 出来的 ['']）不该被当成「有件」 */
    assert.equal(app.dockSet(['']).ok, true);
    assert.deepEqual(app._layout.dock, []);
});
test('BO14-23 视图：编辑卡七动作 + 编辑读数 + 导出文本 + 空撤栈提示', () => {
    const { app } = makeApp();
    app.intakeLayout(JSON.stringify(base()));
    const view = new FreehomeView(app);
    let html = view._html(app._vm());
    assert.ok(html.includes('编辑布局'));
    assert.ok(html.includes('data-in="edit-id"'));
    assert.ok(html.includes('撤销栈是空的'), '还没改过就该说撤不了');
    assert.ok(!html.includes('data-edit='), '还没编辑过不该有编辑读数');
    /* 真编辑一次：读数行立起来，撤栈提示消失 */
    app.addItem({ id: 'b', type: 'app', appId: 'note' });
    html = view._html(app._vm());
    assert.ok(html.includes('data-edit="ok"'));
    assert.ok(html.includes('add_item'));
    assert.ok(!html.includes('撤销栈是空的'));
    /* 失败一次：读数行转 fail，并带人话原因 */
    app.addItem({ id: 'b', type: 'app' });
    html = view._html(app._vm());
    assert.ok(html.includes('data-edit="fail"'));
    assert.ok(html.includes('id 已经被别的件占了'));
    /* 导出文本：视图本地留一份并渲染 */
    view._exportText = app.exportLayout().text;
    html = view._html(app._vm());
    assert.ok(html.includes('【自由桌面布局】'));
});