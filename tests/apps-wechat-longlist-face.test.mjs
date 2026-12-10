/* ============================================================
 * tests/apps-wechat-longlist-face.test.mjs — R28-BO18「长列表要稳：换窗之后人还在原处」
 * ------------------------------------------------------------
 * 只证明「面 + 接线」在最小上下文里成对：锚点带行内偏移 / 锚点取真正可见的首行 /
 * 还原分 exact 与 row-changed / 锚行没了明说 gone / 边界行分上下 / 物化数对预算 /
 * 空读数不冒充成功。**不证明帧率**（Node 里没有排版引擎），也不证明真机 1 万条不掉帧。
 * ============================================================ */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
    rowsOf, anchorOf, resolveOf, boundariesOf, scaleOf, exportOf, longlistSelfCheck,
} from '../apps/wechat/longlist-face.js';

const VIEW_SRC = fs.readFileSync(new URL('../apps/wechat/chat-view.js', import.meta.url), 'utf8');
const SETTINGS_SRC = fs.readFileSync(new URL('../apps/settings/settings-app.js', import.meta.url), 'utf8');
const FACE_SRC = fs.readFileSync(new URL('../apps/wechat/longlist-face.js', import.meta.url), 'utf8');
/* DOM 取数在薄层里（chat-view 已 1.19 万行，台账判据「只降不涨」不许再往里堆逻辑）。 */
const ANCHOR_SRC = fs.readFileSync(new URL('../apps/wechat/chat-longlist-anchor.js', import.meta.url), 'utf8');

/* 夹具：高度台账式行（id 顺序 + 高度）。真实高度来源是 DOM 实测，这里只喂数。 */
const IDS = ['m1', 'm2', 'm3', 'm4'];
const HEIGHTS = [100, 200, 50, 80];
const ROWS = rowsOf(IDS, HEIGHTS, 60);

/* ---------- 面：位置账 ---------- */
test('BO18-1 面自检全绿，导出七个能力且文件里真正的 export 只有七个', () => {
    const r = longlistSelfCheck();
    assert.equal(r.ok, true, JSON.stringify(r.problems));
    assert.ok(r.line.includes('长列表'));
    for (const fn of [rowsOf, anchorOf, resolveOf, boundariesOf, scaleOf, exportOf]) {
        assert.equal(typeof fn, 'function');
    }
    const exported = FACE_SRC.match(/^export (?:const|function) (\w+)/gm) || [];
    assert.equal(exported.length, 7, exported.join(','));
});

test('BO18-2 rowsOf 把高度台账抬成绝对位置（高度变位置只有这一处实现）', () => {
    assert.equal(ROWS.length, 4);
    assert.deepEqual(ROWS.map((r) => r.id), IDS);
    assert.deepEqual(ROWS.map((r) => r.top), [0, 100, 300, 350]);
    assert.deepEqual(ROWS.map((r) => r.height), HEIGHTS);
    assert.equal(ROWS.every((r) => r.measured === true), true);
});

test('BO18-3 rowsOf 的稀疏台账用 avg 兜底，且如实标出「没实测」', () => {
    const rows = rowsOf(['a', 'b', 'c'], [40], 30);
    assert.deepEqual(rows.map((r) => r.height), [40, 30, 30]);
    assert.deepEqual(rows.map((r) => r.measured), [true, false, false]);
    assert.deepEqual(rows.map((r) => r.top), [0, 40, 70]);
});

test('BO18-4 rowsOf 支持 baseTop（尾部窗口在整条流里的起始像素）', () => {
    const rows = rowsOf(['x', 'y'], [10, 20], 10, 500);
    assert.equal(rows[0].top, 500);
    assert.equal(rows[1].top, 510);
});

test('BO18-5 锚点带行内偏移（纪律 1：只记 id 等于把人推到那一行顶上）', () => {
    const a = anchorOf(ROWS, 130);
    assert.equal(a.ok, true);
    assert.equal(a.id, 'm2');
    assert.equal(a.index, 1);
    assert.equal(a.offsetInRow, 30);
    assert.equal(a.rowTop, 100);
    assert.equal(a.rowHeight, 200);
});

test('BO18-6 锚点落在行边界上时不越界（0 与行高两端）', () => {
    const top = anchorOf(ROWS, 0);
    assert.equal(top.id, 'm1');
    assert.equal(top.offsetInRow, 0);
    const atRow3 = anchorOf(ROWS, 300);
    assert.equal(atRow3.id, 'm3');
    assert.equal(atRow3.offsetInRow, 0);
    const inside3 = anchorOf(ROWS, 349);
    assert.equal(inside3.id, 'm3');
    assert.equal(inside3.offsetInRow, 49);
});

test('BO18-7 空列表 / 无 id：锚点如实报空，不编一个假 id', () => {
    const empty = anchorOf([], 0);
    assert.equal(empty.ok, false);
    assert.equal(empty.status, 'empty');
    assert.equal(empty.id, '');
    const noId = anchorOf(rowsOf(['', 'm2'], [10, 10], 10), 5);
    assert.equal(noId.ok, false);
    assert.equal(noId.status, 'no-id');
});

test('BO18-8 还原：同列表同锚点回到原处（exact）', () => {
    const a = anchorOf(ROWS, 130);
    const r = resolveOf(ROWS, a);
    assert.equal(r.ok, true);
    assert.equal(r.status, 'exact');
    assert.equal(r.top, 130);
    assert.equal(r.index, 1);
    assert.equal(r.drift, 0);
});

test('BO18-9 还原：行高变了仍按顶部像素对得上，但必须报 row-changed', () => {
    const a = anchorOf(ROWS, 130);
    const grew = rowsOf(IDS, [100, 260, 50, 80], 60);
    const r = resolveOf(grew, a);
    assert.equal(r.ok, true);
    assert.equal(r.status, 'row-changed');
    assert.equal(r.top, 130);
    assert.equal(r.drift, 200 - 260);
    assert.ok(r.line.includes('行高'));
});

test('BO18-10 还原：锚行被删就明说 row-gone，并落在一个明确的下标上', () => {
    const a = anchorOf(ROWS, 130);
    const shrunk = rowsOf(['m1', 'm3', 'm4'], [100, 50, 80], 60);
    const r = resolveOf(shrunk, a);
    assert.equal(r.ok, false);
    assert.equal(r.status, 'row-gone');
    assert.equal(r.index, 1);
    assert.equal(r.top, 100);
    assert.ok(r.line.includes('不敢假装位置没变'));
});

test('BO18-11 还原：没锚点 / 空列表分成两态，都不假装成功', () => {
    const none = resolveOf(ROWS, {});
    assert.equal(none.ok, false);
    assert.equal(none.status, 'no-anchor');
    const empty = resolveOf([], { id: 'm2', offsetInRow: 30 });
    assert.equal(empty.ok, false);
    assert.equal(empty.status, 'empty');
});

test('BO18-12 行内偏移不会把 top 推到行外（offset 超过行高时按实际值给，不夹断锚）', () => {
    const a = anchorOf(ROWS, 130);
    const r = resolveOf(ROWS, Object.assign({}, a, { offsetInRow: 180 }));
    assert.equal(r.top, 280);
});

/* ---------- 面：边界行 / 规模 ---------- */
test('BO18-13 边界行：首末物化 id 与上下「还有内容」分两层报', () => {
    const b = boundariesOf({ startIndex: 1, endIndex: 3, totalCount: 4, topSpacer: 100, bottomSpacer: 80 }, ROWS);
    assert.equal(b.firstId, 'm2');
    assert.equal(b.lastId, 'm3');
    assert.equal(b.materialized, 2);
    assert.equal(b.hasAbove, true);
    assert.equal(b.hasBelow, true);
    assert.equal(b.topSpacer, 100);
    assert.equal(b.bottomSpacer, 80);
    assert.ok(b.line.includes('上方还有内容'));
    assert.ok(b.line.includes('下方还有内容'));
});

test('BO18-14 边界行：窗口在第一屏时上方到头，但 baseOffset 之外还有历史要算进去', () => {
    const a = boundariesOf({ startIndex: 0, endIndex: 2, totalCount: 2 }, ROWS);
    assert.equal(a.hasAbove, false);
    assert.equal(a.hasBelow, false);
    const b = boundariesOf({ startIndex: 0, endIndex: 2, totalCount: 2 }, ROWS, { baseOffset: 40 });
    assert.equal(b.withinAbove, false);
    assert.equal(b.hasAbove, true);
    assert.ok(b.line.includes('上方还有内容'));
});

test('BO18-15 边界行：一窗一条都没物化时如实说，不报「1-0 条」', () => {
    const b = boundariesOf({ startIndex: 0, endIndex: 0, totalCount: 10 }, ROWS);
    assert.equal(b.materialized, 0);
    assert.equal(b.firstId, '');
    assert.ok(b.line.includes('一条都没物化'));
});

test('BO18-16 规模读数：物化数对着预算报，超了就报超了（纪律 5）', () => {
    const ok = scaleOf(ROWS, { total: 10000, materialized: 40, nodeBudget: 40 });
    assert.equal(ok.state, 'bounded');
    assert.equal(ok.ok, true);
    assert.equal(ok.total, 10000);
    assert.equal(ok.offsetsEntries, 10001);
    const over = scaleOf(ROWS, { total: 10000, materialized: 41, nodeBudget: 40 });
    assert.equal(over.state, 'over-budget');
    assert.equal(over.ok, false);
    assert.ok(over.line.includes('超出预算'));
});

test('BO18-17 规模读数：偏移表项数 = 总条数 + 1（这条比物化数涨得快，是长列表真代价）', () => {
    /* total 的下界是「已经量到的行数」：手上明明有 4 行，报 total 0 就是自相矛盾。
     *   所以总数为 0 的那一格只能用**空列表**取。 */
    assert.equal(scaleOf([], { total: 0 }).offsetsEntries, 1);
    assert.equal(scaleOf(ROWS, { total: 0 }).offsetsEntries, 5);
    assert.equal(scaleOf(ROWS, { total: 1 }).offsetsEntries, 5);
    assert.equal(scaleOf(ROWS, { total: 20000 }).offsetsEntries, 20001);
});

/* ---------- 面：导出 ---------- */
test('BO18-18 导出：没读数 / 没锚点都不冒充成功（纪律 6）', () => {
    assert.equal(exportOf(null).ok, false);
    assert.equal(exportOf({}).reason, 'no-readings');
    const noAnchor = exportOf({ anchor: { ok: false, status: 'empty', line: '空' } });
    assert.equal(noAnchor.ok, false);
    assert.equal(noAnchor.reason, 'empty');
});

test('BO18-19 导出：人读清单带四段（锚点 / 还原 / 边界 / 规模），JSON 与读数一致', () => {
    const a = anchorOf(ROWS, 130);
    const packed = exportOf({
        mode: 'windowed',
        anchor: a,
        resolved: resolveOf(ROWS, a),
        boundaries: boundariesOf({ startIndex: 1, endIndex: 3, totalCount: 4 }, ROWS),
        scale: scaleOf(ROWS, { total: 4, materialized: 4, nodeBudget: 40 }),
    });
    assert.equal(packed.ok, true);
    assert.ok(packed.text.includes('长列表读数'));
    assert.ok(packed.text.includes('锚点：'));
    assert.ok(packed.text.includes('还原：'));
    assert.ok(packed.text.includes('边界：'));
    assert.ok(packed.text.includes('规模：'));
    const json = JSON.parse(packed.json);
    assert.equal(json.mode, 'windowed');
    assert.equal(json.anchor.id, 'm2');
    assert.equal(json.anchor.offsetInRow, 30);
    assert.equal(json.resolved.status, 'exact');
    assert.equal(json.boundaries.firstId, 'm2');
    assert.equal(json.scale.total, 4);
});

/* ---------- 接线：chat-view ---------- */
test('BO18-20 位置账只有一个算处：视图只调薄层，薄层只调面', () => {
    /* 视图：面只取自检，取数全走薄层 */
    assert.ok(VIEW_SRC.includes("import { longlistSelfCheck } from './longlist-face.js';"));
    assert.ok(VIEW_SRC.includes("import { captureAnchor, settleScroll, restoreWindowed, readingsOf } from './chat-longlist-anchor.js';"));
    assert.ok(VIEW_SRC.includes('this._longlistSurface || (this._longlistSurface = longlistSelfCheck())'));
    /* 视图里不许出现面里那六个纯函数（否则就是第二套算法长进了视图） */
    for (const sym of ['anchorOf(', 'resolveOf(', 'boundariesOf(', 'scaleOf(', 'rowsOf(']) {
        assert.equal(VIEW_SRC.includes(sym), false, sym);
    }
    /* 薄层：六个纯函数都在这里被消费 */
    assert.ok(ANCHOR_SRC.includes("from './longlist-face.js';"));
    for (const sym of ['rowsOf', 'anchorOf', 'resolveOf', 'boundariesOf', 'scaleOf', 'exportOf']) {
        assert.ok(ANCHOR_SRC.includes(sym), sym);
    }
});

test('BO18-21 两处「像素差猜位置」已换成锚还原（启发式只当回退）', () => {
    /* 两处渲染分支里原先各有一次 `messagesDiv.scrollTop = Math.max(0, previousTop + delta)`；
     *   现在整个文件里**只剩回退实现那一处**（且已经是从 opts 取数的那种写法）。 */
    assert.equal(VIEW_SRC.includes('messagesDiv.scrollTop = Math.max(0, previousTop + delta)'), false);
    assert.equal(VIEW_SRC.includes('previousTop + delta'), false, '视图里不许再留像素差启发式');
    const hits = ANCHOR_SRC.split('\n').filter((line) => line.includes('(numOrNull(o.previousTop) || 0) + delta'));
    assert.equal(hits.length, 1, hits.join(' | '));
    /* 两个渲染分支都改走统一落位入口 */
    assert.equal((VIEW_SRC.match(/settleScroll\(messagesDiv/g) || []).length, 2);
});

test('BO18-22 重画前抓锚、重画后按锚还原（顺序不能反）', () => {
    const captureAt = VIEW_SRC.indexOf('const longlistAnchor = captureAnchor(messagesDiv);');
    const settleAt = VIEW_SRC.indexOf('this._lastLonglist = settleScroll(messagesDiv, longlistAnchor');
    assert.ok(captureAt > 0 && settleAt > 0);
    assert.ok(captureAt < settleAt, '抓锚必须在落位之前');
    /* 抓锚必须在 DOM 被替换之前：抓锚行号 < 第一次 innerHTML 赋值行号 */
    const htmlAt = VIEW_SRC.indexOf("messagesDiv.innerHTML = this.renderLoadEarlierEntry(win)");
    assert.ok(htmlAt > captureAt, '抓锚必须在 innerHTML 之前');
});

test('BO18-23 换窗路径的锚换成实测锚，旧的自算 top 已删', () => {
    assert.ok(VIEW_SRC.includes('const anchor = captureAnchor(target);'));
    assert.equal(VIEW_SRC.includes('const anchor = this._windowedStreamAnchorOf(list, range);'), false);
    /* 还原不再自己按台账行高累加（那段自算 top 的实现已整块删除） */
    assert.equal(VIEW_SRC.includes('for (let i = range.startIndex; i < anchor.index; i++)'), false);
    assert.ok(VIEW_SRC.includes('this._lastLonglistResolved = restoreWindowed(target, range, anchor);'));
    /* 薄层：求不回才落 spacer 顶，且落位只有一个入口 */
    assert.ok(ANCHOR_SRC.includes('export function restoreWindowed(container, range, anchor)'));
    assert.ok(ANCHOR_SRC.includes('container.scrollTop = Math.max(0, numOrNull(range && range.topSpacer) || 0);'));
});

test('BO18-24 三条渲染路径共用同一个落位入口，且如实记下是哪一种（锚 / 贴底 / 启发式）', () => {
    for (const bit of ["by: 'bottom', ok: true", "by: 'anchor', ok: true", "by: 'heuristic', ok: false"]) {
        assert.ok(ANCHOR_SRC.includes(bit), bit);
    }
    assert.ok(VIEW_SRC.includes('longlistReadings() {'));
    /* 视图把「靠什么落位」原样记下来（不许自己改写成「锚还原」） */
    assert.ok(VIEW_SRC.includes('this._lastLonglist = settleScroll(messagesDiv, longlistAnchor, {'));
});

test('BO18-25 设置页有读数卡与导出按钮，导出取的是现取读数（不缓存）', () => {
    assert.ok(SETTINGS_SRC.includes('长列表稳定性读数'));
    assert.ok(SETTINGS_SRC.includes('id="wechat-longlist-line"'));
    assert.ok(SETTINGS_SRC.includes('id="wechat-longlist-export"'));
    assert.ok(SETTINGS_SRC.includes('id="wechat-longlist-export-box"'));
    assert.ok(SETTINGS_SRC.includes("window.VirtualPhone?.wechatApp?.chatView?.longlistReadings?.()"));
    assert.ok(SETTINGS_SRC.includes('不是「没有问题」，是取数没成'));
    /* 渲染期那次取值与按钮那次取值必须是两次独立取数（各一次），不是共享一个变量 */
    assert.equal((SETTINGS_SRC.match(/longlistReadings\?\.\(\)/g) || []).length, 2);
});

test('BO18-26 设置页如实区分「读数需要看」与「只是说明」，不写死一切正常', () => {
    assert.ok(SETTINGS_SRC.includes('这次读数里有「对不上」的地方'));
    assert.ok(SETTINGS_SRC.includes('读数只回答位置账，不回答帧率'));
    assert.ok(SETTINGS_SRC.includes('还没有可读的消息行（先打开一个会话再看）'));
});

test('BO18-27 面的诚实边界写在文件里：不冒充帧率', () => {
    assert.ok(FACE_SRC.includes('它算不出帧率'));
    assert.ok(FACE_SRC.includes('o2-longlist-10k.scen.js'));
    /* 新文件不许出现 emoji / 箭头类符号 */
    for (const ch of FACE_SRC) {
        const cp = ch.codePointAt(0);
        assert.equal(0x2190 <= cp && cp <= 0x21FF, false, '箭头符号 ' + ch);
        assert.equal(0x1F300 <= cp && cp <= 0x1FAFF, false, 'emoji ' + ch);
    }
});