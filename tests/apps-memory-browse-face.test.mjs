/* ============================================================
 * tests/apps-memory-browse-face.test.mjs — R28-BO17「记忆能翻，不只是看最近三十条」
 * ------------------------------------------------------------
 * 只证明「面 + 接线」在最小上下文里成对：总数与这一页分开报 / 底料空与条件太窄分面 /
 * 排序稳定 / 认不出的筛选值点名且不当全选 / 分面是筛选前全集 / 坏档不冒充空表。
 * 不证明长列表在真机上不掉帧（那是 R28-BO18 long-list stability 的事）。
 * ============================================================ */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
    SORT_MODES, BROWSE_DEFAULTS, pageOf, facetOf, exportOf, browseSelfCheck,
} from '../apps/memory/browse-face.js';

/* MemoryApp 的构造器读 `window.VirtualPhone.memoryCore`，MemoryView 也会摸 window；
 * Node 里没有这两样，故先立最小桩，再**动态** import（静态 import 会提前求值）。 */
global.window = {
    VirtualPhone: { memoryCore: null },
    dispatchEvent() {}, addEventListener() {}, toastr: null,
};
global.document = { createElement: () => ({ style: {}, classList: { add() {}, remove() {} } }) };

const APP_SRC = fs.readFileSync(new URL('../apps/memory/memory-app.js', import.meta.url), 'utf8');
const VIEW_SRC = fs.readFileSync(new URL('../apps/memory/memory-view.js', import.meta.url), 'utf8');
const FACE_SRC = fs.readFileSync(new URL('../apps/memory/browse-face.js', import.meta.url), 'utf8');

const { MemoryApp } = await import('../apps/memory/memory-app.js');
const { MemoryView } = await import('../apps/memory/memory-view.js');

/* 夹具：最小记忆行（视图 `_row` 真读的字段都在：role / content / emotion.label /
 * metadata._lifecycle / pinned / id / createdAt）。 */
function mk(id, createdAt, extra) {
    return Object.assign({
        id: id, role: 'user', content: '海边 ' + id, createdAt: createdAt,
        emotion: { label: '喜悦', arousal: 0.5 },
    }, extra || {});
}
const ALL = [
    mk('m3', '2026-01-03T00:00:00Z'),
    mk('m1', '2026-01-01T00:00:00Z'),
    mk('m2', '2026-01-02T00:00:00Z', { metadata: { _lifecycle: 'cooling' }, pinned: true, role: 'assistant', emotion: { label: '悲伤', arousal: 0.2 } }),
];
const KNOWN = { roles: ['user', 'assistant'], emotions: ['喜悦', '悲伤'], lifecycles: ['active', 'cooling'] };

/** 造一个「带 core 的」App：本 App 只从 `this.data.longTerm` 取全集。 */
function appWith(list) {
    const app = new MemoryApp(null, { get() { return null; }, set() { return true; } });
    app.data = { longTerm: list };
    return app;
}

/* ---------- 面 ---------- */
test('BO17-1 面自检全绿，导出六个能力且每个都文对得上', () => {
    const r = browseSelfCheck();
    assert.equal(r.ok, true, JSON.stringify(r.problems));
    assert.ok(r.line.includes('记忆浏览'));
    for (const fn of [pageOf, facetOf, exportOf]) assert.equal(typeof fn, 'function');
    assert.deepEqual(SORT_MODES, ['newest', 'oldest', 'pinned', 'emotion']);
    assert.deepEqual(BROWSE_DEFAULTS, {
        role: '', emotion: '', lifecycle: '', pinned: false, key: '', sort: 'newest', offset: 0, limit: 20,
    });
    /* 纪律 38（面出口只留产品真消费的）：文件里真正的 export 只有这六个。 */
    const exported = FACE_SRC.match(/^export (?:const|function) (\w+)/gm) || [];
    assert.equal(exported.length, 6, exported.join(','));
});

test('BO17-2 一条记忆都没有：state 是 empty，且明说「谈不上翻页」', () => {
    const p = pageOf([], {});
    assert.equal(p.state, 'empty');
    assert.equal(p.total, 0);
    assert.equal(p.rows.length, 0);
    assert.equal(p.from, 0);
    assert.equal(p.hasMore, false);
    assert.ok(p.line.includes('一条记忆都没有'));
    /* 回归钉子：默认调用（用户什么都没填）**不许**进 `rejected`。
     *   首版把「没给 limit」读成 0，于是每次默认翻页都凭空多一条
     *   「认不出的条件：limit」—— 用户没填错却被指责填错。 */
    assert.deepEqual(p.rejected, []);
    assert.equal(p.limit, BROWSE_DEFAULTS.limit);
});

test('BO17-3 总数与这一页分开报：total 3 / rows 2 / 还有下一页', () => {
    const p = pageOf(ALL, { limit: 2 });
    assert.equal(p.total, 3);
    assert.equal(p.rows.length, 2);
    assert.equal(p.from, 1);
    assert.equal(p.to, 2);
    assert.equal(p.hasMore, true);
    assert.ok(p.line.includes('共 3 条'));
    assert.ok(p.line.includes('第 1-2 条'));
    assert.ok(p.line.includes('还有下一页'));
});

test('BO17-4 翻到最后一页：hasMore 为假，页码范围跟着走', () => {
    const p = pageOf(ALL, { limit: 2, offset: 2 });
    assert.equal(p.rows.length, 1);
    assert.equal(p.from, 3);
    assert.equal(p.to, 3);
    assert.equal(p.hasMore, false);
    assert.ok(p.line.includes('已到最后一页'));
});

test('BO17-5 条件太窄与底料为空是两件事（filtered 必须说「不是记忆丢了」）', () => {
    const p = pageOf(ALL, { key: '不存在的词' });
    assert.equal(p.state, 'filtered');
    assert.equal(p.total, 0);
    assert.ok(p.line.includes('底料 3 条里 0 条符合'));
    assert.ok(p.line.includes('不是记忆丢了'));
    assert.notEqual(pageOf([], { key: 'x' }).state, 'filtered');
});

test('BO17-6 排序稳定：同 createdAt 按 id 升序，翻页不重不漏', () => {
    const tie = [
        mk('b', '2026-02-01T00:00:00Z'),
        mk('a', '2026-02-01T00:00:00Z'),
        mk('c', '2026-02-01T00:00:00Z'),
    ];
    assert.deepEqual(pageOf(tie, { sort: 'newest' }).rows.map((m) => m.id), ['a', 'b', 'c']);
    assert.deepEqual(pageOf(tie, { sort: 'oldest' }).rows.map((m) => m.id), ['a', 'b', 'c']);
    const p1 = pageOf(tie, { limit: 2, offset: 0 });
    const p2 = pageOf(tie, { limit: 2, offset: 2 });
    const seen = p1.rows.concat(p2.rows).map((m) => m.id);
    assert.deepEqual(seen, ['a', 'b', 'c']);
});

test('BO17-7 四个排序口径各自成立（newest / oldest / pinned / emotion）', () => {
    assert.deepEqual(pageOf(ALL, { sort: 'newest' }).rows.map((m) => m.id), ['m3', 'm2', 'm1']);
    assert.deepEqual(pageOf(ALL, { sort: 'oldest' }).rows.map((m) => m.id), ['m1', 'm2', 'm3']);
    assert.deepEqual(pageOf(ALL, { sort: 'pinned' }).rows.map((m) => m.id), ['m2', 'm3', 'm1']);
    /* 按情绪：面用 label 的**码位序**（不是本地化排序），'喜悦' 码位小于 '悲伤'，
     *   故 '喜悦' 在前 —— 这条断言钉的是「确定性」而不是「中文谁该在前」。 */
    assert.deepEqual(pageOf(ALL, { sort: 'emotion' }).rows.map((m) => m.id), ['m3', 'm1', 'm2']);
});

test('BO17-8 角色 / 情绪 / 生命周期 / 收藏四项筛选各自真的生效', () => {
    assert.equal(pageOf(ALL, { role: 'assistant' }, KNOWN).total, 1);
    assert.equal(pageOf(ALL, { role: 'user' }, KNOWN).total, 2);
    assert.equal(pageOf(ALL, { emotion: '悲伤' }, KNOWN).total, 1);
    assert.equal(pageOf(ALL, { lifecycle: 'cooling' }, KNOWN).total, 1);
    assert.equal(pageOf(ALL, { lifecycle: 'active' }, KNOWN).total, 2);
    assert.equal(pageOf(ALL, { pinned: true }).total, 1);
});

test('BO17-9 按内容筛是子串且不分大小写', () => {
    const list = [mk('a', '2026-01-01T00:00:00Z', { content: 'Seaside walk' }), mk('b', '2026-01-02T00:00:00Z', { content: '别的' })];
    assert.equal(pageOf(list, { key: 'seaside' }).total, 1);
    assert.equal(pageOf(list, { key: ' SEASIDE ' }).total, 1);
    assert.equal(pageOf(list, { key: '' }).total, 2);
});

test('BO17-10 认不出的筛选值逐字段点名，且不悄悄当成全选', () => {
    const p = pageOf(ALL, { role: 'narrator', sort: 'cool', limit: 9999 }, KNOWN);
    assert.equal(p.rejected.length, 3);
    assert.deepEqual(p.rejected.map((r) => r.field).sort(), ['limit', 'role', 'sort']);
    assert.equal(p.query.role, '');
    assert.equal(p.query.sort, 'newest');
    assert.equal(p.query.limit, BROWSE_DEFAULTS.limit);
    assert.equal(p.total, 3);
});

test('BO17-11 pinned 只收 boolean 与四个字面量，其余点名', () => {
    assert.equal(pageOf(ALL, { pinned: 'true' }).total, 1);
    assert.equal(pageOf(ALL, { pinned: '0' }).total, 3);
    assert.equal(pageOf(ALL, { pinned: '' }).total, 3);
    const bad = pageOf(ALL, { pinned: 'yes' });
    assert.equal(bad.rejected.length, 1);
    assert.equal(bad.rejected[0].why, 'not-boolean');
    assert.equal(bad.total, 3);
});

test('BO17-12 offset 负数归零，limit 越界点名', () => {
    assert.equal(pageOf(ALL, { offset: -5 }).offset, 0);
    const p = pageOf(ALL, { limit: 0 });
    assert.equal(p.query.limit, BROWSE_DEFAULTS.limit);
    assert.equal(p.rejected[0].why, 'out-of-range');
    assert.equal(pageOf(ALL, { limit: 100 }).query.limit, 100);
});

test('BO17-13 分面是筛选前的全集（回答「有什么可筛」，不是「筛完剩多少」）', () => {
    const f = facetOf(ALL);
    assert.equal(f.total, 3);
    assert.equal(f.pinned, 1);
    assert.equal(f.roles.user, 2);
    assert.equal(f.roles.assistant, 1);
    assert.equal(f.lifecycles.active, 2);
    assert.equal(f.lifecycles.cooling, 1);
    assert.equal(f.emotions['悲伤'], 1);
    assert.deepEqual(f.roleKeys, ['user', 'assistant']);
    /* 带死条件翻页时，facets 仍是全集 —— 否则「换个条件看看」就没有参照物了。
     *   注意：死条件必须用**能被数据核对过**的值（这里的 key 是自由文本），
     *   拿一个数据里没有的 role 当死条件是错的 —— 它会被点名后回全选，等于没筛。 */
    const p = pageOf(ALL, { key: '没有这个词' }, KNOWN);
    assert.equal(p.total, 0);
    assert.equal(p.state, 'filtered');
    assert.equal(p.facets.total, 3);
    assert.equal(p.facets.pinned, 1);
});

test('BO17-14 facet 的空底料也要说清是「不是筛没了」', () => {
    const f = facetOf([]);
    assert.equal(f.total, 0);
    assert.ok(f.line.includes('不是筛没了'));
    assert.deepEqual(f.roleKeys, []);
});

test('BO17-15 导出坏档如实报 bad-shape，不冒充空表', () => {
    assert.equal(exportOf(null).ok, false);
    assert.equal(exportOf('nope').reason, 'bad-shape');
    assert.equal(exportOf({}).ok, false);
    assert.equal(exportOf({ rows: 'x' }).ok, false);
});

test('BO17-16 导出文本含标题 / 总数行 / 条件点名，JSON 与读数一致', () => {
    const p = pageOf(ALL, { limit: 2, role: 'narrator' }, KNOWN);
    const ex = exportOf(p);
    assert.equal(ex.ok, true);
    assert.ok(ex.text.includes('记忆浏览'));
    assert.ok(ex.text.includes('共 3 条'));
    assert.ok(ex.text.includes('认不出的条件'));
    const json = JSON.parse(ex.json);
    assert.equal(json.total, 3);
    assert.equal(json.limit, 2);
    assert.deepEqual(json.ids, ['m3', 'm2']);
});

test('BO17-17 导出空结果说清是哪一种空（empty 与 filtered 措辞不同）', () => {
    const empty = exportOf(pageOf([], {}));
    const filtered = exportOf(pageOf(ALL, { key: '没有这个词' }));
    assert.equal(empty.ok, true);
    assert.ok(empty.text.includes('一条记忆都没有'));
    assert.ok(filtered.text.includes('0 条符合'));
    assert.notEqual(empty.text, filtered.text);
});

/* ---------- App 接线 ---------- */
test('BO17-18 App 真的 import 了面，并在构造期跑一次自检', () => {
    assert.ok(APP_SRC.includes("} from './browse-face.js';"));
    for (const sym of ['SORT_MODES', 'BROWSE_DEFAULTS', 'facetOf', 'pageOf', 'exportOf', 'browseSelfCheck']) {
        assert.ok(APP_SRC.includes(sym), sym);
    }
    assert.ok(APP_SRC.includes('this._browseSurface = browseSelfCheck();'));
    /* 自检红了不拦渲染：构造器里不许把它当开关。 */
    assert.equal(APP_SRC.includes("throw new Error('browse"), false);
});

test('BO17-19 App 从 core.longTerm 取全集，总数与 core 长度一致', () => {
    const app = appWith(ALL);
    const p = app.browseReadings({});
    assert.equal(p.total, 3);
    assert.equal(p.rows.length, 3);
    assert.equal(p.facets.total, 3);
    assert.equal(p.state, 'ok');
});

test('BO17-20 App 把排序词表转出来（视图不自己写第二份）', () => {
    const app = appWith(ALL);
    const p = app.browseReadings({});
    assert.deepEqual(p.sorts, ['newest', 'oldest', 'pinned', 'emotion']);
    assert.ok(VIEW_SRC.includes('optList(page.sorts, q.sort, sortWord)'));
    assert.equal(VIEW_SRC.includes("['newest'"), false);
});

test('BO17-21 可核对的集合来自数据本身：新建的情绪标签立刻能筛', () => {
    const list = [mk('x', '2026-01-01T00:00:00Z', { emotion: { label: '怅然', arousal: 0.3 } })];
    const app = appWith(list);
    const p = app.browseReadings({ emotion: '怅然' });
    assert.equal(p.total, 1);
    assert.deepEqual(p.facets.emotionKeys, ['怅然']);
    /* 数据里没有的值仍要被点名，不许当成「全选」。 */
    const bad = app.browseReadings({ emotion: '没有这种情绪' });
    assert.equal(bad.rejected.length, 1);
    assert.equal(bad.rejected[0].field, 'emotion');
});

test('BO17-22 App 没拿到 core 时按空底料报（不是报错，也不是假总数）', () => {
    const app = new MemoryApp(null, { get() { return null; }, set() { return true; } });
    const p = app.browseReadings({});
    assert.equal(p.state, 'empty');
    assert.equal(p.total, 0);
    assert.ok(p.line.includes('一条记忆都没有'));
});

test('BO17-23 App 的 longTerm 坏档（不是数组）也只当空底料，不炸视图', () => {
    const app = appWith(ALL);
    app.data = { longTerm: 'not-an-array' };
    const p = app.browseReadings({});
    assert.equal(p.total, 0);
    assert.equal(p.state, 'empty');
});

test('BO17-24 exportBrowse 与 browseReadings 同源，且 browseStanding 报真实自检', () => {
    const app = appWith(ALL);
    const ex = app.exportBrowse({ limit: 2 });
    assert.equal(ex.ok, true);
    assert.equal(JSON.parse(ex.json).total, 3);
    assert.equal(JSON.parse(ex.json).limit, 2);
    const st = app.browseStanding();
    assert.equal(st.ok, true);
    assert.deepEqual(st.problems, []);
    assert.ok(st.line.includes('记忆浏览'));
});

/* ---------- 视图接线 ---------- */
test('BO17-25 概览页的「最近沉淀」换成浏览卡，且走 App 唯一取数出口', () => {
    assert.equal(VIEW_SRC.includes('parts.push(this._browseHtml());'), true);
    assert.equal(VIEW_SRC.includes('core.getTimeline(30)'), false);
    assert.ok(VIEW_SRC.includes('this.app.browseReadings(this._browseRaw || {})'));
    assert.ok(VIEW_SRC.includes('this.app.browseStanding()'));
    assert.ok(VIEW_SRC.includes("this.app.exportBrowse(this._browseRaw || {})"));
});

test('BO17-26 浏览卡同时渲染总数行与这一页行数，并带齐四个筛选与排序控件', () => {
    const view = new MemoryView(appWith(ALL));
    const html = view._browseHtml();
    assert.ok(html.includes('浏览记忆'));
    assert.ok(html.includes('共 3 条'));
    assert.ok(html.includes('这一页 3 条'));
    for (const id of ['mem-browse-role', 'mem-browse-emotion', 'mem-browse-life', 'mem-browse-pin', 'mem-browse-sort', 'mem-browse-key', 'mem-browse-find', 'mem-browse-prev', 'mem-browse-next', 'mem-browse-clear', 'mem-browse-export']) {
        assert.ok(html.includes('id="' + id + '"'), id);
    }
    assert.ok(html.includes('这是可筛的全集，不是筛剩下的'));
});

test('BO17-27 有下一页时「下一页」可点、「上一页」禁用；第二页反过来', () => {
    const app = appWith(ALL);
    const view = new MemoryView(app);
    view._browseRaw = { limit: 2 };
    let html = view._browseHtml();
    assert.ok(html.includes('后面还有'));
    assert.equal(html.includes('id="mem-browse-next" disabled'), false);
    assert.ok(html.includes('id="mem-browse-prev" disabled'));
    view._browseRaw = { limit: 2, offset: 2 };
    html = view._browseHtml();
    assert.ok(html.includes('已是最后一页'));
    assert.ok(html.includes('id="mem-browse-next" disabled'));
    assert.equal(html.includes('id="mem-browse-prev" disabled'), false);
});

test('BO17-28 坏条件在页面上点名（不装作筛过了），且不冒充空表', () => {
    const view = new MemoryView(appWith(ALL));
    view._browseRaw = { role: 'narrator' };
    const html = view._browseHtml();
    assert.ok(html.includes('认不出的条件'));
    assert.ok(html.includes('role（unknown-value）'));
    assert.ok(html.includes('没有当成全选'));
});

test('BO17-29 翻页动作只改现场条件，不改盘上数据；导出只在点过之后出现', () => {
    const app = appWith(ALL);
    const view = new MemoryView(app);
    view.container = { querySelector() { return null; }, contains() { return false; }, addEventListener() {} };
    view._draw = function () { /* 视图重绘本包不测，只测现场条件怎么变 */ };
    view._browseRaw = { limit: 2 };
    const before = app.data.longTerm.length;
    view._browseAction('mem-browse-next');
    assert.equal(view._browseRaw.offset, 2);
    view._browseAction('mem-browse-prev');
    assert.equal(view._browseRaw.offset, 0);
    view._browseAction('mem-browse-clear');
    assert.deepEqual(view._browseRaw, {});
    assert.equal(app.data.longTerm.length, before);
    assert.equal(view._browseExport, '');
    view._browseAction('mem-browse-export');
    assert.ok(view._browseExport.includes('记忆浏览'));
    /* 换页要真的换得动：默认页长 20 而这里只有 3 条，直接点「下一页」是翻不动的，
     * 那时不该清导出（什么都没变）。先把页长收到 2。 */
    view._browseRaw = { limit: 2 };
    view._browseAction('mem-browse-export');
    assert.ok(view._browseExport.includes('记忆浏览'));
    view._browseAction('mem-browse-next');
    assert.equal(view._browseRaw.offset, 2);
    assert.equal(view._browseExport, '', '换页之后旧导出文本必须消失（不然看着像这一页的）');
});
