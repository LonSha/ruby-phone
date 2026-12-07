/* ============================================================
 * R27-O13 判据：命中分数面（`apps/lexiscore/score-face.js`）
 * ------------------------------------------------------------
 * 计划原文把 `lexiscore` 当成「游戏化词汇等级」；实测它是**词法检索兜底**。
 * 「分数算完就扔」是真缝：`query()` 拿到带分数的 rows 后只留 `{tokens, hits}`。
 * 本判据盯：① 分数原样展示不重算；② 阈值线与内核同公式（不写死字面量）；
 *   ③ 置顶进榜但未过线的必须写出来；④ 三态不同形；⑤ 接线：app 留 rows、view 渲染。
 * ============================================================ */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { scoreFace, floorOf } from '../apps/lexiscore/score-face.js';
import { LS_FLOOR, LS_DEFAULT_THRESHOLD, selectEntries, normalizeEntry } from '../apps/lexiscore/lexiscore-data.js';

/* `normalizeEntry` 返回 `{entry, why}` 包装，不是 entry 本体 —— 这里拆开，否则拿到的是 undefined。 */
const entry = (text, extra) => normalizeEntry(Object.assign({ text }, extra || {}), 0).entry;

test('score: 没查过 → unknown，不许说成「一条都没命中」', () => {
    const f = scoreFace({});
    assert.equal(f.state, 'unknown');
    assert.ok(f.summary.includes('没查过 ≠ 一条都没命中'));
    assert.equal(f.rows.length, 0);
    assert.equal(scoreFace(null).state, 'unknown');
    assert.equal(scoreFace({ rows: 'x' }).state, 'unknown');
});

test('score: 阈值线与内核同公式（不写死 0.135 这种字面量）', () => {
    assert.equal(floorOf(), Math.max(LS_FLOOR, LS_DEFAULT_THRESHOLD * 0.45));
    assert.equal(floorOf(0.8), Math.max(LS_FLOOR, 0.8 * 0.45));
    assert.equal(floorOf(0), LS_FLOOR, '零阈值也要落在底线上');
    assert.equal(floorOf(null), Math.max(LS_FLOOR, LS_DEFAULT_THRESHOLD * 0.45));
    /* 与内核真实行为对齐：低于线的条目内核不会返回，所以「返回值里最低的分数」不该低于线（置顶除外） */
    const rows = selectEntries([entry('雨天带伞'), entry('伞是黑色的')], '伞');
    for (const r of rows) if (!r.pinned) assert.ok(r.score >= floorOf(), '内核放行了低于线的条目：' + r.score);
});

test('score: 分数原样展示（三位小数 + 百分比），顺序不乱改', () => {
    const rows = [
        { entry: entry('甲 文案'), score: 0.75, pinned: false, mode: 'lexical' },
        { entry: entry('乙 文案'), score: 0.4, pinned: false, mode: 'lexical' },
    ];
    const f = scoreFace({ rows, tokens: 3, text: '文案' });
    assert.equal(f.state, 'ok');
    assert.equal(f.rows.length, 2);
    assert.equal(f.rows[0].scoreText, '0.750');
    assert.equal(f.rows[0].percentText, '75%');
    assert.equal(f.rows[0].rank, 1);
    assert.equal(f.rows[1].rank, 2);
    assert.ok(f.line.includes('2 条命中') && f.line.includes('0.750'));
    assert.ok(f.line.includes('切词 3'));
});

test('score: 置顶进榜但未过线 —— 必须点明「排前面 ≠ 更相关」', () => {
    const rows = [
        { entry: entry('置顶的旧条款'), score: 0.1, pinned: true, mode: 'lexical' },
        { entry: entry('普通命中'), score: 0.7, pinned: false, mode: 'lexical' },
    ];
    const f = scoreFace({ rows });
    assert.equal(f.state, 'ok');
    assert.equal(f.rows[0].byPinOnly, true);
    assert.equal(f.pinOnly, 1);
    assert.ok(f.summary.includes('靠置顶进榜'));
    assert.ok(f.summary.includes('不等于「更相关」'));
    /* 负控制：正常置顶（分数也过线）不许被写成 byPinOnly */
    const f2 = scoreFace({ rows: [{ entry: entry('置顶且高分'), score: 0.9, pinned: true }] });
    assert.equal(f2.rows[0].byPinOnly, false);
    assert.equal(f2.pinOnly, 0);
    assert.ok(!f2.summary.includes('靠置顶'));
});

test('score: 空列表 → empty，且说明线是多少、不另设标准', () => {
    const f = scoreFace({ rows: [], tokens: 2 });
    assert.equal(f.state, 'empty');
    assert.ok(f.line.includes('0 条过线'));
    assert.ok(f.summary.includes('空 ≠ 查过都满分'));
    assert.ok(f.summary.includes('不另设标准'));
    assert.notEqual(f.line, scoreFace({}).line, '三态不同形');
});

test('score: 单字查询被切成 0 个词 → 要说成「这个词查不了」，不是「没有这条」', () => {
    const f = scoreFace({ rows: [], tokens: 0, text: '伞' });
    assert.equal(f.state, 'empty');
    assert.equal(f.zeroToken, true);
    assert.ok(f.line.includes('单字不进检索'), '实际<' + f.line + '>');
    assert.ok(f.summary.includes('0 个词'));
    assert.ok(f.summary.includes('LS_TOKEN_MIN = 2'));
    assert.ok(f.summary.includes('不是「没有这条」'));
    /* 负控制：两字词查空仍是普通 empty，不许套这句 */
    const g = scoreFace({ rows: [], tokens: 1, text: '带伞' });
    assert.equal(g.zeroToken, false);
    assert.ok(!g.summary.includes('0 个词'));
    assert.ok(g.summary.includes('一条都没到线'));
    /* 空白查询也不算「单字」 */
    assert.equal(scoreFace({ rows: [], tokens: 0, text: '   ' }).zeroToken, false);
});

test('score: 脏行不炸，字段缺就如实写', () => {
    const f = scoreFace({ rows: [null, {}, { entry: { text: '' }, score: null }] });
    assert.equal(f.state, 'ok');
    assert.equal(f.rows.length, 3);
    assert.equal(f.rows[0].id, '#1');
    assert.equal(f.rows[0].title, '(无标题)');
    assert.equal(f.rows[2].scoreText, '读不到');
    assert.equal(f.rows[2].aboveFloor, null);
});

test('score: 长文本被截断显示（不把整段塞进一行）', () => {
    const long = '很长的文本'.repeat(20);
    const f = scoreFace({ rows: [{ entry: entry(long), score: 0.6 }] });
    assert.ok(f.rows[0].title.length <= 29, '实际长度 ' + String(f.rows[0].title.length));
    assert.ok(f.rows[0].title.endsWith('…'));
});

test('接线判据：app 留了 rows、view 渲染分数、且不落盘', () => {
    const app = readFileSync(new URL('../apps/lexiscore/lexiscore-app.js', import.meta.url), 'utf8');
    assert.ok(app.includes('rows: rows.slice(0, 12)'), 'query 仍把分数丢掉');
    assert.ok(app.includes('[R27-O13]'));
    const view = readFileSync(new URL('../apps/lexiscore/lexiscore-view.js', import.meta.url), 'utf8');
    assert.ok(view.includes("from './score-face.js'"));
    assert.ok(view.includes('data-score-state='));
    assert.ok(view.includes('ls-hit-score') && view.includes('ls-hit-pin'));
    /* 负控制：面模块只读（不写存档、不写台账） */
    const face = readFileSync(new URL('../apps/lexiscore/score-face.js', import.meta.url), 'utf8');
    assert.ok(!/localStorage|setItem|_log\(|_writeRaw/.test(face));
    /* 负控制：不许自己重算分数（不得出现 pinned 加分/权重步长这类内核常量参与运算） */
    assert.ok(!/LS_PINNED_BONUS|LS_WEIGHT_STEP|lexicalScore/.test(face), '面模块不该重算分数');
});