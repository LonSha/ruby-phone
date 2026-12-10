/* ============================================================
 * apps/tarot/spread-face.js — R27-O12 牌阵摆位 + 历史回看
 * ------------------------------------------------------------
 * O12 原文：「按牌阵摆位，点位置翻牌」「抽过的牌阵进历史，可回看当时抽了什么」。
 * 实测 `TarotView` 已有翻牌与历史列表，但两处真缝：
 *   ① **摆位被丢掉**：`SPREADS` 每张牌都带 `x/y` 坐标（凯尔特十字 10 张、金字塔等在空间上有意义），
 *      而 `_renderResult` 一律塞进 `grid-template-columns: repeat(3,1fr)` —— 牌阵被摊平成 3 列，
 *      「位置」这个词只剩标签，没有空间。凯尔特十字的「现状 / 阻碍」本来就是**同一点叠放**，摊平后这层语义没了。
 *   ② **历史只能看名字**：`_renderHistory` 把牌名拼成一行文本，回看不到当时的牌面与位置。
 *
 * 本模块做两件纯函数活：
 *   · `placePositions()` —— 把坐标变成可渲染的布点，并把同坐标的叠放牌**错开**（不重叠成一张）；
 *   · `historyReviewOf()` —— 把一条存档还原成「可复刻的牌面」，供历史回看复用同一套摆位。
 * 纪律：坐标缺失时**如实回落网格**并说明，不假装有位置；历史越界与空档三态不同形。
 * ============================================================ */
'use strict';
import { numOrNull } from '../../config/num-gate.js';

const clamp = (v) => (v < 0 ? 0 : (v > 100 ? 100 : v));

/** 同一坐标最多叠几张：超过就继续错开，但页上要能看出来是叠放。 */
const STACK_STEP = 6;

/**
 * 把 `SPREADS[key].positions` 变成布点。
 * @param {Array} positions 每项 `{ label, x, y }`（x/y 是 0~100 的百分比）
 * @returns {{ok:boolean, fallback:boolean, points:Array, line:string, summary:string}}
 */
export function placePositions(positions) {
    if (!Array.isArray(positions) || positions.length === 0) {
        return {
            ok: false,
            fallback: true,
            points: [],
            line: '牌阵没有位置信息',
            summary: '这个牌阵没给坐标，退回网格排列 —— 位置标签还在，但空间关系读不出来（不回退成「牌阵不存在」）。',
        };
    }
    const seen = new Map();
    const points = [];
    let anyCoord = false;
    for (let i = 0; i < positions.length; i += 1) {
        const p = positions[i] || {};
        const x = numOrNull(p.x);
        const y = numOrNull(p.y);
        const has = x !== null && y !== null;
        if (has) anyCoord = true;
        /* 没坐标的牌不编位置：x/y 为 null，由视图决定怎么摆。 */
        const key = has ? (clamp(x) + ',' + clamp(y)) : null;
        const n = key === null ? 0 : (seen.get(key) || 0);
        if (key !== null) seen.set(key, n + 1);
        points.push({
            index: i,
            label: (typeof p.label === 'string' && p.label) ? p.label : ('第 ' + String(i + 1) + ' 张'),
            x: has ? clamp(x + n * STACK_STEP) : null,
            y: has ? clamp(y + n * STACK_STEP) : null,
            baseX: has ? clamp(x) : null,
            baseY: has ? clamp(y) : null,
            stack: n, // 0 = 这一点的第一张；>0 = 叠在它下面/上面的第 n 张
            hasCoord: has,
        });
    }
    const stacked = points.filter((p) => p.stack > 0).length;
    return {
        ok: true,
        fallback: !anyCoord,
        points,
        stacked,
        line: String(points.length) + ' 个位置' + (stacked ? ('（' + String(stacked) + ' 张叠放）') : '')
            + (anyCoord ? '' : ' · 无坐标，退回网格'),
        summary: anyCoord
            ? (stacked
                ? '有 ' + String(stacked) + ' 张与别的牌同坐标：这类牌阵本来就是「叠在同一处」的意思，'
                    + '所以往右下各错开 ' + String(STACK_STEP) + '%，既能看出是一叠，又不至于完全挡住。'
                : '每张牌都有自己的位置，按坐标摆。')
            : '这个牌阵一张坐标都没给，所以退回等距网格 —— 不替你编位置。',
    };
}

/**
 * 取一条历史做「回看」。只读：不写 history、不重抽。
 * @param {Array} history `app.history`
 * @param {number} index 0 = 最近一次
 */
export function historyReviewOf(history, index) {
    if (!Array.isArray(history)) {
        return {
            state: 'unknown',
            cards: [],
            line: '历史读不到',
            summary: '读不到 ≠ 没抽过：存档没给我，不代表这副牌不存在。',
        };
    }
    if (history.length === 0) {
        return {
            state: 'empty',
            cards: [],
            line: '还没有占卜记录',
            summary: '空 ≠ 抽过但牌丢了：这是真的没抽过。',
        };
    }
    const i = numOrNull(index);
    if (i === null || i < 0 || i >= history.length) {
        return {
            state: 'unknown',
            cards: [],
            line: '这条历史取不到（序号 ' + String(index) + '）',
            summary: '越界与空档不是一回事：空档是「没抽过」，越界是「你点的这条我看不到」。',
        };
    }
    const h = history[i] || {};
    const raw = Array.isArray(h.cards) ? h.cards : [];
    const cards = raw.map((c, k) => {
        const o = (c && typeof c === 'object') ? c : {};
        const reversed = o.reversed === true;
        /* [R28-BO12] 牌义按正逆取：新存档两面都存（up/down），旧存档只存了「当时那一面」的
           up 且没有 down —— 所以逆位时优先取 down，取不到再退回 up（旧档不许读成空）。 */
        const upright = (typeof o.up === 'string' && o.up) ? o.up : '';
        const downside = (typeof o.down === 'string' && o.down) ? o.down : '';
        const text = reversed ? (downside || upright) : (upright || downside);
        /* 坐标：新存档（R28-BO12 起）逐张存了 coord，旧存档没有。有就如实标，没有才说没有。 */
        const cx = (o.coord && typeof o.coord === 'object') ? numOrNull(o.coord.x) : null;
        const cy = (o.coord && typeof o.coord === 'object') ? numOrNull(o.coord.y) : null;
        const hasCoord = cx !== null && cy !== null;
        return {
            index: k,
            name: (typeof o.name === 'string' && o.name) ? o.name : '未命名牌',
            reversed,
            reversedText: reversed ? '逆位' : '正位',
            position: (typeof o.position === 'string' && o.position) ? o.position : ('第 ' + String(k + 1) + ' 张'),
            text,
            coord: hasCoord ? { x: cx, y: cy } : null,
            hasCoord,
        };
    });
    const at = numOrNull(h.at);
    const anyCoord = cards.some((c) => c.hasCoord);
    return {
        state: 'ok',
        index: i,
        spread: (typeof h.spread === 'string' && h.spread) ? h.spread : '未记牌阵',
        question: (typeof h.question === 'string') ? h.question : '',
at,
        cards,
        line: String(cards.length) + ' 张 · ' + (typeof h.spread === 'string' ? h.spread : '未记牌阵'),
        summary: cards.length
            ? '回看的是**当时存档的那几张**（牌名 + 正逆位逐张来自存档），不是按现在的牌堆重抽一遍。'
                + (anyCoord
                    ? '这份存档逐张存了坐标，所以能复刻当时的空间摆位。'
                    : '存档没存坐标，所以这一档按标签顺序摆，不冒充原牌阵的空间关系。')
            : '这条记录里一张牌都没有 —— 存档本身是坏的，不是「抽了空牌阵」。',
    };
}