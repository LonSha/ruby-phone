/* tests/relation-map.test.mjs — [P4-4] 关系图判据
 *
 * 这一刀的现场：graph-view.js 文件头写着「展示: … 关系图 …」，
 * 但 tabs 只有四项，关系图那一页不存在。测试盯三件事：
 *   ① 没数据 / 坏形状 / 有数据必须三种不同形（不能都渲染成「空」）；
 *   ② 端点找不到的边**必须报出来**（计入 unknownEdges），不能静默丢；
 *   ③ 页面只排版：排序与度都由 config/relation-map.js 判，视图里禁止 .sort(。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { relationMap, relationMapLine, RELATION_MAP_LIMITS } from '../config/relation-map.js';

const REPO = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');

/* ---------- A1：没拿到图 ≠ 图坏了 ---------- */

test('A1 没数据报 no-graph，与坏形状 bad-graph 不同形', () => {
    for (const bad of [null, undefined, 0, '', 'graph', [], 42]) {
        const m = relationMap(bad);
        assert.equal(m.available, false, 'nullish 输入不该报 available');
        assert.equal(m.why, 'no-graph');
        assert.equal(m.nodeCount, 0);
        assert.deepEqual(m.nodes, []);
        assert.match(m.note, /没拿到图谱数据/);
    }
    // 与「有 nodes 数组但空」区分：那是可用但零节点
    const zero = relationMap({ nodes: [], edges: [] });
    assert.equal(zero.available, true);
    assert.equal(zero.nodeCount, 0);
    assert.match(zero.note, /图里还没有节点/);
});

test('A2 nodes 不是数组 → bad-graph，note 说明形状不对', () => {
    const m = relationMap({ nodes: { a: 1 }, edges: [] });
    assert.equal(m.available, false);
    assert.equal(m.why, 'bad-graph');
    assert.match(m.note, /没有 nodes 数组/);
    assert.notEqual(m.note, relationMap(null).note, '坏形状与没数据不能是同一句话');
    assert.match(relationMapLine(m), /形状不对/);
});

/* ---------- A3：节点归一 ---------- */

test('A3 缺 id 的节点计 badNodes 且不编号补；重 id 去重；name 缺省回落 id', () => {
    const m = relationMap({
        nodes: [
            { name: '有名字' },                 // 缺 id → badNodes
            null,                               // 不是对象 → badNodes
            { id: 'n1' },                       // 没 name → 用 id
            { id: 'n1', name: '重复' },         // 重 id → 丢后面的
            { id: ' n2 ', name: '  空格名  ' }  // trim
        ],
        edges: []
    });
    assert.equal(m.available, true);
    assert.equal(m.badNodes, 2);
    assert.equal(m.nodeCount, 2, 'n1 与 n2');
    const byId = new Map(m.nodes.map((x) => [x.id, x]));
    assert.equal(byId.get('n1').name, 'n1', 'name 缺省回落到 id');
    assert.equal(byId.get('n2').name, '空格名');
    // 缺 id 的节点不会以 'undefined' 之类的名字混进图里
    assert.equal(m.nodes.some((x) => /undefined|null/.test(x.id)), false);
});

/* ---------- A4：边归一 + 悬空边具名 ---------- */

test('A4 悬空边进 unknownEdges 并带端点名；两端在图的边才记度', () => {
    const m = relationMap({
        nodes: [{ id: 'a', name: '甲' }, { id: 'b', name: '乙' }, { id: 'c', name: '丙' }],
        edges: [
            { from: 'a', to: 'b', label: '同伴' },
            { from: 'a', to: 'zz', label: '师徒' },   // 终点不在图里
            { from: '', to: 'b' },                    // 缺起点
            { from: 'a', to: 'b' }                    // 合法，重复边也计
        ]
    });
    assert.equal(m.edgeCount, 2, '只有两条两端都在图里');
    assert.equal(m.unknownEdges.length, 2);
    const names = m.unknownEdges.map((e) => e.from + '>' + e.to);
    assert.deepEqual(names, ['a>zz', '（缺起点）>b'], '悬空边要具名，不能只剩计数');
    const deg = new Map(m.nodes.map((x) => [x.id, x.degree]));
    assert.equal(deg.get('a'), 2);
    assert.equal(deg.get('b'), 2);
    assert.equal(deg.get('c'), 0);
    assert.equal(m.isolatedNodes, 1);
    assert.equal(m.nodes.find((x) => x.id === 'c').isolated, true);
    assert.match(m.note, /1 个无关系节点/);
    assert.match(m.note, /2 条悬空边/);
    assert.match(relationMapLine(m), /悬空边/);
});

/* ---------- A5：关系词与权重缺省 ---------- */

test('A5 label 缺省写「未标注」（不编关系词）；weight 缺省是 1 不是 0', () => {
    const m = relationMap({
        nodes: [{ id: 'a' }, { id: 'b' }, { id: 'c' }],
        edges: [
            { from: 'a', to: 'b' },
            { from: 'b', to: 'c', label: '   ', weight: 0 }
        ]
    });
    assert.deepEqual(m.edges.map((e) => e.label), ['未标注', '未标注'], '空白 label 也写未标注');
    assert.equal(m.edges[0].weight, 1, '没给权重按 1');
    assert.equal(m.edges[1].weight, 0, '给了 0 就是 0，不糊成 1');
    // 绝不出现凭空捏的关系词
    assert.equal(m.edges.some((e) => /朋友|敌对|恋人/.test(e.label)), false);
});

/* ---------- A6：环形布局是投影，等角 ---------- */

test('A6 环形等角：单节点在正上方，四节点落在 90 度四点', () => {
    const one = relationMap({ nodes: [{ id: 'solo' }], edges: [] });
    assert.equal(one.nodes[0].x, 50);
    assert.equal(one.nodes[0].y, 10, '单个节点落在 (50,10) 正上方');

    const four = relationMap({
        nodes: [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }],
        edges: []
    });
    // 同度（全 0）→ 按名字稳定排 a,b,c,d；角度从 -90° 起每 90°
    const got = four.nodes.map((n) => [n.id, n.x, n.y]);
    assert.deepEqual(got, [
        ['a', 50, 10],
        ['b', 90, 50],
        ['c', 50, 90],
        ['d', 10, 50]
    ]);
    // 所有点都在半径 40 的圆上（中心 50,50）
    for (const n of four.nodes) {
        const r = Math.hypot(n.x - 50, n.y - 50);
        assert.ok(Math.abs(r - 40) < 0.01, n.id + ' 不在环上，r=' + r);
    }
});

/* ---------- A7：截断只影响显示，不影响计数 ---------- */

test('A7 节点截断：被截掉的边不入画布但计 droppedEdges；按度降序', () => {
    const m = relationMap({
        nodes: [{ id: 'a' }, { id: 'b' }, { id: 'c' }],
        edges: [{ from: 'a', to: 'b' }, { from: 'b', to: 'c' }]
    }, { nodes: 2 });
    assert.equal(m.nodeCount, 3, '总数报全量');
    assert.equal(m.shownNodes, 2);
    assert.equal(m.droppedNodes, 1);
    assert.deepEqual(m.nodes.map((n) => n.id), ['b', 'a'], 'b 度 2 排前，a 度 1 次之');
    assert.equal(m.shownEdges, 1, '只画两端都在展示集里的边');
    assert.equal(m.droppedEdges, 1, 'b-c 被截掉要计数');
    assert.match(m.note, /1 条边被截断/);

    // 边数上限单独生效
    const many = relationMap({
        nodes: [{ id: 'a' }, { id: 'b' }],
        edges: [{ from: 'a', to: 'b' }, { from: 'b', to: 'a' }]
    }, { edges: 1 });
    assert.equal(many.edgeCount, 2);
    assert.equal(many.shownEdges, 1);
    assert.equal(many.droppedEdges, 1);

    // 上限缺省与给 0 的差别（0 被抬到 1，不静默变空图）
    assert.equal(RELATION_MAP_LIMITS.nodes, 20);
    const zero = relationMap({ nodes: [{ id: 'a' }, { id: 'b' }], edges: [] }, { nodes: 0 });
    assert.equal(zero.limits.nodes, 1, '给 0 抬到 1，至少画一个');
    assert.equal(zero.shownNodes, 1);
});

/* ---------- A8：视图只排版，不自己算 ---------- */

test('A8 关系图页：tabs 含 relations 且页面不自己排序 / 不算度', () => {
    const view = fs.readFileSync(path.join(REPO, 'apps/memory/graph-view.js'), 'utf8');
    assert.ok(/tabs\s*=\s*\[[^\]]*'relations'/.test(view), 'tabs 里必须有 relations');
    assert.match(view, /relations:\s*'关系图'/, '标签名要是「关系图」');
    const at = view.indexOf('_relationsHtml()');
    assert.ok(at > 0, '_relationsHtml 必须存在');
    const seg = view.slice(at, view.indexOf('_bind()', at));
    assert.equal(/\.sort\(/.test(seg), false, '关系图页禁止自己排序');
    // 只禁「对 m.nodes / m.edges 再做筛选」（返回数组末尾的 .filter(Boolean) 是收尾，不算筛边）
    assert.equal(/m\.(nodes|edges)\.filter\(/.test(seg), false, '关系图页禁止自己筛节点/筛边');
    assert.match(seg, /relationMapLineOf\(m\)/, '读数走判据模块');
    assert.match(seg, /m\.unknownEdges/, '悬空边要渲染出来');
    assert.match(seg, /m\.droppedNodes/, '截断要说明');

    const app = fs.readFileSync(path.join(REPO, 'apps/memory/graph-app.js'), 'utf8');
    assert.match(app, /relationMap\(\)\s*\{/, 'app 要有 relationMap() 门');
    assert.match(app, /from '\.\.\/\.\.\/config\/relation-map\.js'/, 'app 要 import 判据模块');
});
