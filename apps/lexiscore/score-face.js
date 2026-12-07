/* ============================================================
 * apps/lexiscore/score-face.js — R27-O13「命中分数要给人看」
 * ------------------------------------------------------------
 * 计划 O13 原文写的是「词汇分：当前分数 / 等级 / 距下一级 / 涨分来源 / 曲线」。
 * 执行前勘误：`lexiscore` **不是**游戏化词汇等级，它是**词法检索兜底**
 *   （`tokenize` 切词 → 内核词法打分 → `selectEntries` 取前 K）。
 *
 * 于是 O13 的「分数在后台算，玩家不知道」有了准确版本 —— 而且比原文更硬：
 *   `lexiscore-app.query()` 明明调了 `selectEntries` 拿到**带分数的 rows**，
 *   却只留下 `{ text, tokens, hits }`，把 rows 丢掉；视图也只有一个「命中 N 条」的数字。
 *   分数算完就扔，用户永远看不到「为什么这 3 条排在前 3」。
 *
 * 本面只做**展示换算**，不重算分数、不复制阈值：
 *   · 分数来自 `selectEntries` 的原样输出；
 *   · 阈值线按内核同一公式 `max(LS_FLOOR, threshold * 0.45)` 算，常量从内核 import，不写字面量。
 * 三态：`unknown`（没查过 / rows 不是数组）/ `empty`（查了但一条没过线）/ `ok`。
 * ============================================================ */
'use strict';
import { LS_FLOOR, LS_DEFAULT_THRESHOLD } from './lexiscore-data.js';
import { numOrNull } from '../../config/num-gate.js';

const fmt = (n) => {
    const v = numOrNull(n);
    if (v === null) return '读不到';
    return (Math.round(v * 1000) / 1000).toFixed(3);
};
const pct = (n) => {
    const v = numOrNull(n);
    if (v === null) return '读不到';
    return String(Math.round(v * 100)) + '%';
};

/** 阈值线：与内核 `selectEntries` 同一公式（常量从内核取）。 */
export function floorOf(threshold) {
    const t = (numOrNull(threshold) !== null) ? numOrNull(threshold) : LS_DEFAULT_THRESHOLD;
    return Math.max(LS_FLOOR, t * 0.45);
}

/**
 * @param {object} input
 * @param {Array} input.rows `selectEntries` 的返回（`{ entry, score, pinned, mode }`）
 * @param {number} [input.tokens] 切词数
 * @param {string} [input.text] 查询原文
 * @param {number} [input.threshold]
 */
export function scoreFace(input) {
    const o = (input && typeof input === 'object') ? input : {};
    const rows = o.rows;
    if (!Array.isArray(rows)) {
        return {
            state: 'unknown',
            rows: [],
            floor: floorOf(o.threshold),
            line: '还没有查过（或这次查询的命中没留下）',
            summary: '没查过 ≠ 一条都没命中：前者是「没问」，后者是「问了但没有过线的」。',
        };
    }
    const floor = floorOf(o.threshold);
    const tokens = numOrNull(o.tokens);
    const list = rows.map((r, i) => {
        const o2 = (r && typeof r === 'object') ? r : {};
        const e = (o2.entry && typeof o2.entry === 'object') ? o2.entry : {};
        const score = numOrNull(o2.score);
        const pinned = o2.pinned === true;
        const id = (typeof e.id === 'string' && e.id) ? e.id : ('#' + String(i + 1));
        const title = (typeof e.text === 'string' && e.text)
            ? (e.text.length > 28 ? (e.text.slice(0, 28) + '…') : e.text)
            : (typeof e.title === 'string' && e.title ? e.title : '(无标题)');
        const above = (score !== null) ? (score >= floor) : null;
        return {
            rank: i + 1,
            id,
            title,
            score,
            scoreText: fmt(score),
            percentText: pct(score),
            pinned,
            mode: (typeof o2.mode === 'string' && o2.mode) ? o2.mode : 'lexical',
            aboveFloor: above,
            /* 置顶进榜但分数不够线：这是**唯一**一种「没过线却在榜上」的情形，必须写出来。 */
            byPinOnly: pinned && above === false,
        };
    });
    const pinOnly = list.filter((r) => r.byPinOnly).length;
    const top = list.length ? list[0] : null;
    const line = list.length === 0
        ? ('0 条过线（线 ' + fmt(floor) + (tokens === null ? '' : (' · 切词 ' + String(tokens)))
            + ((tokens === 0) ? ' · 单字不进检索' : '') + '）')
        : (String(list.length) + ' 条命中 · 最高 ' + (top ? top.scoreText : '读不到')
            + ' · 线 ' + fmt(floor) + (tokens === null ? '' : (' · 切词 ' + String(tokens))));
    let summary = '';
    const text = (typeof o.text === 'string') ? o.text : '';
    /* 真 Chromium 探针抓到的一条产品级坑：内核 `LS_TOKEN_MIN = 2`，**单字查询被切成 0 个词**，
     *   于是「查『伞』」永远是 0 条 —— 用户读到的是「没有这条」，真相是「这个词没法查」。
     *   这一档必须单独说，不能混进「一条都没到线」。 */
    const zeroToken = (tokens === 0) && (text.trim().length > 0);
    if (list.length === 0 && zeroToken) {
        summary = '这次查询被切成 **0 个词**：内核要求每个词至少 2 个字（`LS_TOKEN_MIN = 2`），'
            + '所以「' + text.trim() + '」这种单字查询根本没参与打分。'
            + '这不是「没有这条」，是「这个词这里查不了」—— 换个两字以上的词再试。';
    } else if (list.length === 0) {
        summary = '空 ≠ 查过都满分：这次一条都没到线（线 ' + fmt(floor) + '）。'
            + '线是内核 `max(LS_FLOOR, threshold × 0.45)` 算的，本页不另设标准。';
    } else if (pinOnly > 0) {
        summary = '有 ' + String(pinOnly) + ' 条是**靠置顶进榜**的（分数在 ' + fmt(floor) + ' 之下）——'
            + '置顶优先于分数是内核口径，所以它排在前面不等于「更相关」。';
    } else {
        summary = '按分数降序、置顶优先（内核 `selectEntries` 的排序）。分数是词法命中率，'
            + '不是语义相似度：它只保证「词对上了」，不保证「意思对了」。';
    }
    return {
        state: list.length ? 'ok' : 'empty',
        rows: list,
        floor,
        tokens,
        zeroToken,
        text: (typeof o.text === 'string') ? o.text : '',
        pinOnly,
        line,
        summary,
    };
}