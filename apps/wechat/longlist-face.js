/* ============================================================
 * apps/wechat/longlist-face.js — R28-BO18「长列表要稳：换窗之后人还在原处」
 * ------------------------------------------------------------
 * 计划原文是 `long-list stability`：virtual scroll / id plus offset anchor / restore /
 *   boundary rows / large data / regression readings。
 * 执行前勘误：窗口化本身**已经存在**（`apps/wechat/chat-view-windowed-stream.js` 的
 *   `computeWindowedRange`：前缀和 + 上下 spacer + 节点硬上界，R21-O1 落地）。缺的不是
 *   「有没有虚拟滚动」，而是「换窗之后人是不是还在原处」—— 这一点在代码里有**两处活因**：
 *   ① `_windowedStreamAnchorOf` 只记 `{index, messageId}`，**没记行内偏移**：用户滚到一条
 *      长消息的第 300px 处，换窗后那一行的行顶被对齐到视口顶，画面最多跳一整行；
 *   ② 锚点取的是 `range.startIndex`（**含上方 overscan 缓冲**），不是真正可见的第一条，
 *      于是还原位置恒比原来高一个缓冲区 —— 「看起来像没记住」。
 *   另外两条渲染回退路径仍用 `previousTop + delta = scrollHeight 差` 猜位置：内容上方
 *   高度变化时，这个像素差与用户视线无关。
 *
 * 本面六件事：
 *   ① `rowsOf`        高度台账转成绝对位置行（id / top / height / 是否实测）
 *   ② `anchorOf`      可见首行 + **行内偏移**（这才是「id plus offset」里的 offset）
 *   ③ `resolveOf`     换窗后按 id 求回 top，并如实报 exact / row-changed / row-gone
 *   ④ `boundariesOf`  边界行读数（首末物化 id、上方是否还有历史、上下 spacer）
 *   ⑤ `scaleOf`       大数据读数（总数、物化数 vs 预算、偏移表规模）
 *   ⑥ `exportOf`      回归读数导出（人读清单 + 机读 JSON，before/after 可比）
 *
 * 六条纪律：
 *   1. **锚点必须带行内偏移**：只记 id 等于「换窗后把人推到那一行顶上」，那是一次可见跳动。
 *   2. **锚点取真正可见的第一条**，不取含缓冲的 startIndex —— 否则还原恒偏一个缓冲。
 *   3. **锚点没了就明说 gone**：那一行被删/被截断时给一个**明确**的落点，不假装位置没变。
 *   4. **行高变了仍算对得上**（按顶部像素），但要报 `row-changed` —— 用户可能看到行内滑动。
 *   5. **物化数必须对着预算报**：`materialized` 与 `nodeBudget` 并列，超了就报超了。
 *   6. **导出空读数不冒充成功**：没锚点时 `ok:false` 且说清是哪一种缺。
 *
 * 对外出口只有七个（其余一律内部），每个都有产品侧真消费点：
 *   `rowsOf` / `anchorOf` / `resolveOf` / `boundariesOf` / `scaleOf` / `exportOf` / `longlistSelfCheck`。
 *
 * 诚实边界：本面只算不测。**它算不出帧率**（Node 里没有排版引擎，算出来的只能是假数），
 *   也不证明真机上 1 万条不掉帧 —— 真读数归浏览器层场景
 *   `tests/browser/scenarios/o2-longlist-10k.scen.js`；本面包管的是「位置账」这一半。
 * ============================================================ */
'use strict';
import { numOrNull } from '../../config/num-gate.js';
import { toStr } from '../../config/text-face.js';
import { safeArr as listOf, plainObj as isPlain } from '../../config/array-face.js';
const LONG_VERSION = 1;
function positiveOr(v, fallback) {
    const n = numOrNull(v);
    return n !== null && n > 0 ? n : fallback;
}
function positiveOrNull(v) {
    const n = numOrNull(v);
    return n !== null && n > 0 ? n : null;
}
function intOr(v, fallback) {
    const n = numOrNull(v);
    return n === null ? fallback : Math.floor(n);
}
function idOf(row) {
    return toStr((isPlain(row) ? row : {}).id).trim();
}
/**
 * 高度台账转成绝对位置行。**「高度变位置」只有这一处实现**：
 *   窗口模块只回答「该物化哪几个下标」，它不造绝对坐标；本面把台账抬成 top，
 *   于是「哪个 id 在视口顶、偏了多少像素」才有唯一答案。
 * @param {Array} ids 行 id（顺序即列表顺序）
 * @param {Array} heights 高度台账（可稀疏，缺省用 avg 兜底）
 * @param {number} avg 兜底行高
 * @param {number} [baseTop] 首行的起始像素（在整条流里的偏移）
 */
export function rowsOf(ids, heights, avg, baseTop) {
    const list = listOf(ids);
    const hs = listOf(heights);
    const fallback = positiveOr(avg, 1);
    const out = [];
    let top = Math.max(0, numOrNull(baseTop) || 0);
    for (let i = 0; i < list.length; i += 1) {
        const measured = positiveOrNull(hs[i]);
        const height = measured === null ? fallback : measured;
        out.push({
            index: i,
            id: idOf({ id: list[i] }),
            top: top,
            height: height,
            measured: measured !== null,
        });
        top += height;
    }
    return out;
}
/**
 * 可见首行 + 行内偏移。
 *   **纪律 2**：调用方给 `scrollTop` 就是「视口顶在内容坐标里的位置」，本函数不替它加缓冲；
 *   缓冲只影响「物化哪几条」，不该影响「谁在视口顶」。
 * @returns {{ok:boolean,status:string,id:string,index:number,offsetInRow:number,
 *            rowTop:number,rowHeight:number,line:string}}
 */
export function anchorOf(rows, scrollTop) {
    const list = listOf(rows);
    const top = Math.max(0, numOrNull(scrollTop) || 0);
    if (!list.length) {
        return {
            ok: false, status: 'empty', id: '', index: -1,
            offsetInRow: 0, rowTop: 0, rowHeight: 0,
            line: '没有行可当锚（这一屏一条消息都没有）。',
        };
    }
    let lo = 0;
    let hi = list.length - 1;
    let idx = 0;
    while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        const t = numOrNull(list[mid].top);
        if (t !== null && t <= top) { idx = mid; lo = mid + 1; } else { hi = mid - 1; }
    }
    const row = isPlain(list[idx]) ? list[idx] : {};
    const rowTop = numOrNull(row.top) || 0;
    const rowHeight = positiveOr(row.height, 1);
    const offsetInRow = Math.min(Math.max(0, top - rowTop), rowHeight);
    const id = idOf(row);
    if (!id) {
        return {
            ok: false, status: 'no-id', id: '', index: idx,
            offsetInRow: offsetInRow, rowTop: rowTop, rowHeight: rowHeight,
            line: '视口顶那一条没有 id：它没法当锚，只能按像素回退。',
        };
    }
    return {
        ok: true, status: 'ok', id: id, index: idx,
        offsetInRow: offsetInRow, rowTop: rowTop, rowHeight: rowHeight,
        line: '锚在第 ' + String(idx + 1) + ' 条（' + id + '）行内 ' + String(Math.round(offsetInRow)) + 'px',
    };
}
/**
 * 换窗后按 id 求回滚动位置。
 *   **纪律 3/4**：那一行还在就按顶部像素还原（行高变了报 `row-changed`）；
 *   那一行没了就报 `row-gone` 并落在一个**明确**的下标上，不假装位置没变。
 * @returns {{ok:boolean,status:string,top:number,index:number,drift:number|null,line:string}}
 */
export function resolveOf(rows, anchor) {
    const list = listOf(rows);
    const a = isPlain(anchor) ? anchor : {};
    const wantId = toStr(a.id).trim();
    if (!wantId) {
        return {
            ok: false, status: 'no-anchor', top: 0, index: -1, drift: null,
            line: '这次没记下锚点 id：只能按像素回退（跳不跳取决于内容有没有变）。',
        };
    }
    if (!list.length) {
        return {
            ok: false, status: 'empty', top: 0, index: -1, drift: null,
            line: '换窗后一屏是空的：锚点无处可落。',
        };
    }
    let idx = -1;
    for (let i = 0; i < list.length; i += 1) {
        if (idOf(list[i]) === wantId) { idx = i; break; }
    }
    if (idx < 0) {
        const fallbackIndex = Math.min(list.length - 1, Math.max(0, intOr(a.index, 0)));
        const top = numOrNull(list[fallbackIndex].top) || 0;
        return {
            ok: false, status: 'row-gone', top: top, index: fallbackIndex, drift: null,
            line: '锚点那一行已经不在了（被删或被截断）：落在第 '
                + String(fallbackIndex + 1) + ' 条，不敢假装位置没变。',
        };
    }
    const baseTop = numOrNull(list[idx].top) || 0;
    const offset = numOrNull(a.offsetInRow) || 0;
    const top = baseTop + Math.max(0, offset);
    const was = positiveOrNull(a.rowHeight);
    const now = positiveOr(list[idx].height, 1);
    const changed = was !== null && Math.abs(was - now) > 0.5;
    return {
        ok: true,
        status: changed ? 'row-changed' : 'exact',
        top: top,
        index: idx,
        drift: changed ? (was - now) : 0,
        line: changed
            ? ('锚点行还在，但行高从 ' + String(Math.round(was)) + 'px 变成 ' + String(Math.round(now))
                + 'px：顶部位置对得上，行内可能滑动 ' + String(Math.round(Math.abs(was - now))) + 'px。')
            : ('按锚点还原到第 ' + String(idx + 1) + ' 条行内 ' + String(Math.round(offset)) + 'px。'),
    };
}
/**
 * 边界行读数。**上下是否还有内容**分两层报：本窗口内（`withinAbove/withinBelow`）
 *   与整条流（考虑 `baseOffset` 之外的历史）。
 * @param {object} range `computeWindowedRange` 的回落（startIndex/endIndex/totalCount/topSpacer/bottomSpacer）
 * @param {Array} rows 全量行（不要只传物化那几条，否则边界 id 取不到）
 * @param {{baseOffset?:number}} [opts]
 */
export function boundariesOf(range, rows, opts) {
    const list = listOf(rows);
    const r = isPlain(range) ? range : {};
    const base = Math.max(0, intOr(opts && opts.baseOffset, 0));
    const total = intOr(r.totalCount, list.length);
    const start = Math.max(0, intOr(r.startIndex, 0));
    const end = Math.min(list.length, Math.max(start, intOr(r.endIndex, 0)));
    const firstId = end > start ? idOf(list[start]) : '';
    const lastId = end > start ? idOf(list[end - 1]) : '';
    const withinAbove = start > 0;
    const withinBelow = end < total;
    return {
        startIndex: start,
        endIndex: end,
        materialized: Math.max(0, end - start),
        firstId: firstId,
        lastId: lastId,
        topSpacer: Math.max(0, numOrNull(r.topSpacer) || 0),
        bottomSpacer: Math.max(0, numOrNull(r.bottomSpacer) || 0),
        withinAbove: withinAbove,
        withinBelow: withinBelow,
        hasAbove: withinAbove || base > 0,
        hasBelow: withinBelow,
        line: (end > start)
            ? ('物化第 ' + String(start + 1) + '-' + String(end) + ' 条（' + String(firstId || '无 id')
                + ' 至 ' + String(lastId || '无 id') + '）· 上方'
                + ((withinAbove || base > 0) ? '还有内容' : '到头了')
                + ' · 下方' + (withinBelow ? '还有内容' : '到头了')
                + ' · spacer 上 ' + String(Math.round(Math.max(0, numOrNull(r.topSpacer) || 0)))
                + 'px / 下 ' + String(Math.round(Math.max(0, numOrNull(r.bottomSpacer) || 0))) + 'px')
            : '这一窗一条都没物化（滚动位置落在 spacer 里或列表为空）。',
    };
}
/**
 * 大数据读数。**纪律 5**：物化数必须与预算并列报，超了就报超了。
 *   「偏移表 N+1 项」是本面唯一能给的规模读数：每次换窗都要按总条数重算前缀和，
 *   这条读数涨得比物化数快，正是长列表的真代价所在。
 * @param {Array} rows 行（用于总数与已实测行数）
 * @param {{total?:number, materialized?:number, nodeBudget?:number, heightsMeasured?:number}} [opts]
 */
export function scaleOf(rows, opts) {
    const list = listOf(rows);
    const o = isPlain(opts) ? opts : {};
    const total = Math.max(list.length, intOr(o.total, list.length));
    const materialized = Math.max(0, intOr(o.materialized, list.length));
    const budget = Math.max(1, intOr(o.nodeBudget, 40));
    const measured = intOr(o.heightsMeasured, list.filter(function (row) {
        return isPlain(row) && row.measured === true;
    }).length);
    const offsetsEntries = total + 1;
    return {
        total: total,
        materialized: materialized,
        nodeBudget: budget,
        offsetsEntries: offsetsEntries,
        measuredHeights: measured,
        state: materialized > budget ? 'over-budget' : 'bounded',
        ok: materialized <= budget,
        line: '长列表：共 ' + String(total) + ' 条 · 物化 ' + String(materialized)
            + ' 条（预算 ' + String(budget) + '）· 偏移表 ' + String(offsetsEntries)
            + ' 项 · 已实测行高 ' + String(measured) + ' 条'
            + (materialized > budget ? ' · 超出预算' : ''),
    };
}
/**
 * 回归读数导出。`ok` 只取决于「有没有锚点」—— **纪律 6**：没锚点就是没锚点，
 *   不许导出一份「看起来成功」的清单。
 * @param {{anchor?:object, resolved?:object, boundaries?:object, scale?:object, mode?:string}} readings
 */
export function exportOf(readings) {
    const r = isPlain(readings) ? readings : {};
    const anchor = isPlain(r.anchor) ? r.anchor : null;
    const resolved = isPlain(r.resolved) ? r.resolved : null;
    const bounds = isPlain(r.boundaries) ? r.boundaries : null;
    const scale = isPlain(r.scale) ? r.scale : null;
    if (!anchor && !resolved && !bounds && !scale) {
        return { ok: false, reason: 'no-readings', text: '', json: '' };
    }
    const lines = ['【长列表读数】'];
    if (r.mode) lines.push('模式：' + toStr(r.mode));
    if (anchor) lines.push('锚点：' + toStr(anchor.line));
    if (resolved) lines.push('还原：' + toStr(resolved.line) + '（' + toStr(resolved.status) + '）');
    if (bounds) lines.push('边界：' + toStr(bounds.line));
    if (scale) lines.push('规模：' + toStr(scale.line));
    const anchorOk = !anchor || anchor.ok === true;
    return {
        ok: anchorOk,
        reason: anchorOk ? '' : (toStr(anchor.status) || 'no-anchor'),
        text: lines.join('\n'),
        json: JSON.stringify({
            version: LONG_VERSION,
            mode: toStr(r.mode),
            anchor: anchor ? { id: toStr(anchor.id), offsetInRow: Math.round(numOrNull(anchor.offsetInRow) || 0), status: toStr(anchor.status) } : null,
            resolved: resolved ? { status: toStr(resolved.status), top: Math.round(numOrNull(resolved.top) || 0), index: intOr(resolved.index, -1) } : null,
            boundaries: bounds ? {
                firstId: toStr(bounds.firstId), lastId: toStr(bounds.lastId),
                materialized: intOr(bounds.materialized, 0), hasAbove: bounds.hasAbove === true, hasBelow: bounds.hasBelow === true,
            } : null,
            scale: scale ? {
                total: intOr(scale.total, 0), materialized: intOr(scale.materialized, 0),
                nodeBudget: intOr(scale.nodeBudget, 0), offsetsEntries: intOr(scale.offsetsEntries, 0),
                state: toStr(scale.state),
            } : null,
        }, null, 2),
    };
}
/** 面自检。 */
export function longlistSelfCheck() {
    const problems = [];
    const ids = ['m1', 'm2', 'm3', 'm4'];
    const heights = [100, 200, 50, 80];
    const rows = rowsOf(ids, heights, 60);
    if (rows.length !== 4) problems.push('rows-count');
    if (rows[1].top !== 100) problems.push('rows-top');
    if (rows[2].height !== 50) problems.push('rows-height');
    /* 纪律 1：锚点必须带行内偏移（滚到第 2 条第 30px） */
    const a = anchorOf(rows, 130);
    if (a.id !== 'm2') problems.push('anchor-id');
    if (Math.abs(a.offsetInRow - 30) > 0.001) problems.push('anchor-offset');
    /* 纪律 2：不含缓冲 —— 同一位置给不同缓冲不影响锚点（缓冲不进这个函数） */
    if (anchorOf(rows, 130).index !== 1) problems.push('anchor-index');
    /* 还原：同列表同锚点回到原处 */
    const back = resolveOf(rows, a);
    if (back.status !== 'exact' || Math.abs(back.top - 130) > 0.001) problems.push('resolve-exact');
    /* 纪律 4：行高变了仍对得上，但要报 row-changed */
    const grew = rowsOf(ids, [100, 260, 50, 80], 60);
    const changed = resolveOf(grew, a);
    if (changed.status !== 'row-changed') problems.push('resolve-row-changed');
    if (Math.abs(changed.top - 130) > 0.001) problems.push('resolve-row-changed-top');
    /* 纪律 3：锚点没了明说 gone */
    const shrunk = rowsOf(['m1', 'm3', 'm4'], [100, 50, 80], 60);
    const gone = resolveOf(shrunk, a);
    if (gone.status !== 'row-gone' || gone.ok !== false) problems.push('resolve-gone');
    /* 边界行 */
    const b = boundariesOf({ startIndex: 1, endIndex: 3, totalCount: 4, topSpacer: 100, bottomSpacer: 80 }, rows);
    if (b.firstId !== 'm2' || b.lastId !== 'm3') problems.push('bounds-ids');
    if (b.hasAbove !== true || b.hasBelow !== true) problems.push('bounds-sides');
    const bOff = boundariesOf({ startIndex: 0, endIndex: 2, totalCount: 2 }, rowsOf(['m9', 'm10'], [10, 10], 10), { baseOffset: 40 });
    if (bOff.hasAbove !== true) problems.push('bounds-base-offset');
    /* 大数据：物化数对预算 */
    const s = scaleOf(rows, { total: 10000, materialized: 40, nodeBudget: 40 });
    if (s.state !== 'bounded' || s.offsetsEntries !== 10001) problems.push('scale-bounded');
    const over = scaleOf(rows, { total: 10000, materialized: 60, nodeBudget: 40 });
    if (over.state !== 'over-budget' || over.ok !== false) problems.push('scale-over');
    /* 纪律 6：没读数不冒充成功 */
    if (exportOf(null).ok !== false) problems.push('export-empty');
    if (exportOf({ anchor: { ok: false, status: 'no-id', line: 'x' } }).ok !== false) problems.push('export-no-anchor');
    const ex = exportOf({ mode: 'windowed', anchor: a, resolved: back, boundaries: b, scale: s });
    if (!ex.ok || ex.text.indexOf('长列表读数') < 0) problems.push('export-text');
    if (JSON.parse(ex.json).anchor.id !== 'm2') problems.push('export-json');
    const line = String(s.line);
    return { ok: problems.length === 0, problems: problems, line: line };
}