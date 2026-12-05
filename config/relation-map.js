/* ========================================================
 * config/relation-map.js — [P4-4] 关系图（纯判据）
 * --------------------------------------------------------
 * 【这一刀治的是什么（有真实现场）】
 *   图谱 App 的文件头写着「展示: 概览 / 节点检索 / 关系图 / 剧情时间线 / 角色日记」，
 *   但 `graph-view.js` 的 tabs 只有四个（overview / search / timeline / diary）——
 *   **关系图这一页根本不存在**。而 `GraphBridge` 早就备好 `getCharacterNodes()` 与
 *   `getRelations(nodeId)`：节点与边都在，只是没人画。
 *
 * 【本模块的三条纪律】
 *   ① 坐标是**投影**，不是物理：环形布局（等角）纯算术得出，不跑力导向模拟。
 *      力导向要迭代、要不稳定、要在几十个节点上耗掉首屏时间，而这里要回答的
 *      只是「谁跟谁连着」——环形加边清单已经答完。
 *   ② **悬空边不静默丢**：边的一端在图里找不到节点时计入 `unknownEdges` 并报出来。
 *      静默丢会让读者以为「这两人没关系」，实际是图数据坏了。
 *   ③ 关系词缺失写「未标注」，**不编**「朋友 / 敌对」这种词 —— 编出来的关系
 *      比没有关系更坏：读者会当真。
 *
 * 【形态】纯函数、零依赖（只借数值门）、不读 DOM、不写盘、不读时钟。
 * ======================================================== */

'use strict';

import { numOrNull } from './num-gate.js';

/** 显示上限（只影响显示，不影响计数）。 */
export const RELATION_MAP_LIMITS = Object.freeze({
    nodes: 20,
    edges: 40,
    labelChars: 14
});

function isObj(v) {
    return !!v && typeof v === 'object' && !Array.isArray(v);
}

function str(v) {
    return (typeof v === 'string') ? v.trim() : '';
}

function clip(text, max) {
    const s = str(text);
    if (!s) return '';
    if (!(max > 0) || s.length <= max) return s;
    return s.slice(0, max) + '…';
}

function limitOf(v, fallback, floor) {
    const n = numOrNull(v);
    if (n === null) return fallback;
    return n < floor ? floor : n;
}

/**
 * 图谱 → 环形关系图投影。
 *
 * @param {object|null} graph `getData().graph`（`{nodes:[{id,name,type}], edges:[{id,from,to,label,weight}]}`）
 * @param {{nodes?:number, edges?:number, labelChars?:number}} [opts]
 */
export function relationMap(graph, opts) {
    const o = isObj(opts) ? opts : {};
    const limits = Object.freeze({
        nodes: limitOf(o.nodes, RELATION_MAP_LIMITS.nodes, 1),
        edges: limitOf(o.edges, RELATION_MAP_LIMITS.edges, 1),
        labelChars: limitOf(o.labelChars, RELATION_MAP_LIMITS.labelChars, 2)
    });
    const empty = {
        available: false, why: 'no-graph',
        nodeCount: 0, edgeCount: 0, shownNodes: 0, shownEdges: 0,
        isolatedNodes: 0, unknownEdges: [], droppedNodes: 0, droppedEdges: 0,
        nodes: [], edges: [], limits,
        note: '没拿到图谱数据（插件未装 / 还没建图）'
    };
    if (!isObj(graph)) return empty;
    const rawNodes = Array.isArray(graph.nodes) ? graph.nodes : null;
    const rawEdges = Array.isArray(graph.edges) ? graph.edges : [];
    if (!rawNodes) return Object.assign({}, empty, { why: 'bad-graph', note: '图谱对象里没有 nodes 数组（形状不对，按没数据报）' });

    /* ① 节点归一：id 是画线的前提，缺 id 的节点画不出来 —— 计入 badNodes，不编号补。 */
    const byId = new Map();
    const nodesAll = [];
    let badNodes = 0;
    for (let i = 0; i < rawNodes.length; i++) {
        const n = rawNodes[i];
        if (!isObj(n)) { badNodes++; continue; }
        const id = str(n.id);
        if (!id) { badNodes++; continue; }
        if (byId.has(id)) continue;
        const node = {
            id,
            name: clip(str(n.name) || id, limits.labelChars),
            type: str(n.type),
            degree: 0,
            isolated: false,
            x: 50,
            y: 50
        };
        byId.set(id, node);
        nodesAll.push(node);
    }

    /* ② 边归一：两端都在图里才算「连通」。悬空边单独记（不静默丢）。 */
    const edgesAll = [];
    const unknownEdges = [];
    for (let i = 0; i < rawEdges.length; i++) {
        const e = rawEdges[i];
        if (!isObj(e)) continue;
        const from = str(e.from);
        const to = str(e.to);
        const label = str(e.label) || '未标注';
        const weight = numOrNull(e.weight);
        if (!from || !to || !byId.has(from) || !byId.has(to)) {
            unknownEdges.push(Object.freeze({ from: from || '（缺起点）', to: to || '（缺终点）', label }));
            continue;
        }
        const edge = { id: str(e.id), from, to, label, weight: weight === null ? 1 : weight };
        edgesAll.push(edge);
        byId.get(from).degree++;
        byId.get(to).degree++;
    }

    for (let i = 0; i < nodesAll.length; i++) nodesAll[i].isolated = nodesAll[i].degree === 0;

    /* ③ 展示排序：关系多的先（孤立节点垫底），同度按名字稳定排。 */
    const ordered = nodesAll.slice().sort((a, b) => {
        if (b.degree !== a.degree) return b.degree - a.degree;
        return a.name < b.name ? -1 : (a.name > b.name ? 1 : 0);
    });
    const shownNodes = ordered.slice(0, limits.nodes);
    const shownIds = new Set(shownNodes.map((n) => n.id));

    /* ④ 环形布局：等角分布。角度按**展示的数**算（按总数算会让截断后挤成一坨）。 */
    const n = shownNodes.length;
    for (let i = 0; i < n; i++) {
        const angle = (Math.PI * 2 * i) / (n || 1) - Math.PI / 2;
        shownNodes[i].x = Math.round((50 + 40 * Math.cos(angle)) * 100) / 100;
        shownNodes[i].y = Math.round((50 + 40 * Math.sin(angle)) * 100) / 100;
    }

    /* ⑤ 只画两端都在展示集合里的边；被截掉的边要计数。 */
    const drawable = [];
    let droppedEdges = 0;
    for (let i = 0; i < edgesAll.length; i++) {
        const e = edgesAll[i];
        if (shownIds.has(e.from) && shownIds.has(e.to)) drawable.push(e);
        else droppedEdges++;
    }
    const shownEdges = drawable.slice(0, limits.edges);
    if (drawable.length > shownEdges.length) droppedEdges += drawable.length - shownEdges.length;

    const isolatedNodes = nodesAll.filter((x) => x.isolated).length;
    const bits = [
        '共 ' + nodesAll.length + ' 个节点 / ' + edgesAll.length + ' 条关系'
    ];
    if (isolatedNodes > 0) bits.push(isolatedNodes + ' 个无关系节点');
    if (unknownEdges.length > 0) bits.push(unknownEdges.length + ' 条悬空边（端点在图里找不到）');
    if (badNodes > 0) bits.push(badNodes + ' 个节点缺 id 画不出');
    if (droppedEdges > 0) bits.push(droppedEdges + ' 条边被截断');
    if (nodesAll.length === 0) bits.push('图里还没有节点');

    return {
        available: true,
        why: '',
        nodeCount: nodesAll.length,
        edgeCount: edgesAll.length,
        shownNodes: shownNodes.length,
        shownEdges: shownEdges.length,
        isolatedNodes,
        unknownEdges,
        badNodes,
        droppedNodes: nodesAll.length - shownNodes.length,
        droppedEdges,
        nodes: Object.freeze(shownNodes.map((x) => Object.freeze(x))),
        edges: Object.freeze(shownEdges.map((x) => Object.freeze(x))),
        limits,
        note: bits.join(' · ')
    };
}

/** 一行读数：节点/边/孤立/悬空四件事，缺数据与坏形状分开说。 */
export function relationMapLine(m) {
    const r = isObj(m) ? m : null;
    if (!r) return '关系图：读数缺失';
    if (!r.available) return '关系图：' + (r.why === 'bad-graph' ? '图谱形状不对（nodes 不是数组）' : '没拿到图谱数据');
    return '关系图：' + r.nodeCount + ' 节点 / ' + r.edgeCount + ' 关系' +
        (r.isolatedNodes ? ' · ' + r.isolatedNodes + ' 孤立' : '') +
        (r.unknownEdges.length ? ' · ' + r.unknownEdges.length + ' 悬空边' : '');
}
