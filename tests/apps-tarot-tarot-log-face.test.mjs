/* tests/apps-tarot-tarot-log-face.test.mjs — R28-BO12 占卜日志闭环面
 * 覆盖六件事（抽牌记账 / 摆位摘要 / 日志归一化 / 单条回看 / 分享文本 / 存档往返）
 * + 六条纪律 + App 与视图真接线。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
    LOG_VERSION,
    LOG_MAX,
    QUESTION_MAX,
    createLogState,
    normalizeLogState,
    logDraw,
    spreadNoteOf,
    logRowsOf,
    reviewOf,
    shareTextOf,
    serializeLog,
    parseLog,
    logLine,
    logSelfCheck,
} from '../apps/tarot/tarot-log-face.js';
import { historyReviewOf } from '../apps/tarot/spread-face.js';
import { TarotApp } from '../apps/tarot/tarot-app.js';

/* 两张牌：一张正位一张逆位，且**同坐标**（测叠放）。 */
const PAIR = [
    { key: 'm0', name: '愚者', reversed: false, up: '开始', down: '莽撞', position: { label: '现状', x: 50, y: 50 } },
    { key: 'm1', name: '魔术师', reversed: true, up: '创造', down: '欺瞒', position: { label: '阻碍', x: 50, y: 50 } },
];
const ONE = [{ key: 'm2', name: '战车', reversed: false, up: '推进', down: '失控', position: { label: '指引', x: 50, y: 40 } }];
function logOf(list) {
    let s = createLogState();
    for (const item of list) {
        const r = logDraw(s, { spread: item.spread, cards: item.cards }, { at: item.at, question: item.question });
        s = r.state;
    }
    return s;
}

test('BO12-1 常量与空状态：版本 1、上限 50、问题 60 字', () => {
    assert.equal(LOG_VERSION, 1);
    assert.equal(LOG_MAX, 50);
    assert.equal(QUESTION_MAX, 60);
    const s = createLogState();
    assert.deepEqual(s, { version: 1, entries: [] });
    assert.equal(logRowsOf(s).count, 0);
    assert.match(logRowsOf(s).line, /还没有记录（空 ≠ 抽过但丢了）/);
});

test('BO12-2 面自检零问题', () => {
    const r = logSelfCheck();
    assert.equal(r.ok, true);
    assert.deepEqual(r.problems, []);
    assert.match(r.line, /占卜日志：/);
});

test('BO12-3 抽牌记账：一张牌都没有要拒绝，不许追加空壳', () => {
    const empty = createLogState();
    const bad = logDraw(empty, { spread: { name: '单张指引' }, cards: [] }, { at: 1, question: 'q' });
    assert.equal(bad.ok, false);
    assert.equal(bad.reason, 'cards-empty');
    assert.equal(bad.state.entries.length, 0);
    /* 连 cards 都没给也算空抽。 */
    assert.equal(logDraw(empty, {}, {}).reason, 'cards-empty');
    assert.equal(logDraw(empty, null, null).reason, 'cards-empty');
    /* 牌面读不出名字的，整张丢；全丢光同样是空抽。 */
    const nameless = logDraw(empty, { spread: '单张指引', cards: [{ reversed: false }] }, { at: 1 });
    assert.equal(nameless.reason, 'cards-empty');
});

test('BO12-4 抽牌记账：记上新条目、保留正逆两面牌义、不编时间', () => {
    const r = logDraw(createLogState(), { spread: { name: '凯尔特十字' }, cards: PAIR }, { at: 1000, question: '要不要换工作' });
    assert.equal(r.ok, true);
    assert.equal(r.state.entries.length, 1);
    const e = r.state.entries[0];
    assert.equal(e.spread, '凯尔特十字');
    assert.equal(e.question, '要不要换工作');
    assert.equal(e.at, 1000);
    assert.equal(e.cards.length, 2);
    /* 两面都存：正位取 up、逆位取 down 才有得取（旧实现只存了一面）。 */
    assert.equal(e.cards[0].up, '开始');
    assert.equal(e.cards[0].down, '莽撞');
    assert.equal(e.cards[1].reversed, true);
    /* at 读不到就写 null，不拿当前时间顶上。 */
    assert.equal(logDraw(createLogState(), { spread: '单张指引', cards: ONE }, {}).entry.at, null);
    assert.equal(logDraw(createLogState(), { spread: '单张指引', cards: ONE }, { at: 'x' }).entry.at, null);
});

test('BO12-5 纪律 2：没写问题写「未写问题」，超长问题截断而不是拒绝', () => {
    const blank = logDraw(createLogState(), { spread: '单张指引', cards: ONE }, { at: 1, question: '   ' });
    assert.equal(blank.entry.question, '未写问题');
    assert.notEqual(blank.entry.question, '单张指引');
    const long = logDraw(createLogState(), { spread: '单张指引', cards: ONE }, { at: 1, question: '啊'.repeat(QUESTION_MAX + 20) });
    assert.equal(long.entry.question.length, QUESTION_MAX);
});

test('BO12-6 摆位摘要：同坐标叠开、无坐标如实回落网格', () => {
    const state = logOf([{ spread: '凯尔特十字', cards: PAIR, at: 1, question: '' }]);
    const note = spreadNoteOf(state.entries[0]);
    assert.equal(note.ok, true);
    assert.equal(note.stacked, 1);
    assert.equal(note.positions.length, 2);
    assert.equal(note.positions[1].stack, 1);
    /* 坐标不许重合（叠放要错开）。 */
    assert.notEqual(note.positions[1].x, note.positions[0].x);
    const noCoord = spreadNoteOf({ cards: [{ name: '愚者', position: 'A' }] });
    assert.equal(noCoord.ok, true);
    assert.equal(noCoord.fallback, true);
    assert.equal(noCoord.positions[0].x, null);
    assert.notEqual(noCoord.positions[0].x, 0, '读不到坐标不许当 0');
    /* 没牌面的条目不假装有摆位。 */
    assert.equal(spreadNoteOf({ cards: [] }).ok, false);
    /* 缺坐标时可退回牌阵定义（由调用方给）。 */
    const fallback = spreadNoteOf({ cards: [{ name: '愚者', position: '过去' }] }, [{ label: '过去', x: 20, y: 50 }]);
    assert.equal(fallback.fallback, false);
    assert.equal(fallback.positions[0].x, 20);
});

test('BO12-7 日志读数：新的在前、编号从 1 起、待观察只数 pending', () => {
    const state = logOf([
        { spread: '单张指引', cards: ONE, at: 1, question: '早' },
        { spread: '三张', cards: PAIR, at: 2, question: '晚' },
    ]);
    const rows = logRowsOf(state);
    assert.equal(rows.count, 2);
    assert.equal(rows.pendingCount, 2);
    assert.equal(rows.rows[0].question, '晚');
    assert.equal(rows.rows[0].no, 1);
    assert.equal(rows.rows[0].index, 0);
    assert.equal(rows.rows[1].question, '早');
    assert.deepEqual(rows.rows[0].cardNames, ['愚者', '魔术师（逆）']);
    assert.equal(rows.rows[0].pending, true);
});

test('BO12-8 纪律 3：未回填 ≠ 未应验，结果态直接取 outcome-face', () => {
    const state = logOf([{ spread: '单张指引', cards: ONE, at: 1, question: '' }]);
    const rows = logRowsOf(state);
    assert.equal(rows.rows[0].outcome, 'pending');
    assert.equal(rows.rows[0].outcomeLabel, '待观察');
    const rv = reviewOf(state, 0);
    assert.match(rv.outcomeLine, /还没回填，不是未应验/);
    /* 回填后同一套读数要跟着变，且不是本面自己判的。 */
    const filled = { version: LOG_VERSION, entries: [Object.assign({}, state.entries[0], { outcome: 'fulfilled' })] };
    assert.equal(logRowsOf(filled).rows[0].outcome, 'fulfilled');
    assert.equal(logRowsOf(filled).pendingCount, 0);
});

test('BO12-9 回看：三态分开（empty / out-of-range / ok）', () => {
    const state = logOf([{ spread: '凯尔特十字', cards: PAIR, at: 1000, question: '问' }]);
    const ok = reviewOf(state, 0);
    assert.equal(ok.ok, true);
    assert.equal(ok.state, 'ok');
    assert.equal(ok.cards.length, 2);
    assert.equal(ok.cards[0].position, '现状');
    /* 逆位取 down（欺瞒），不是 up（创造）。 */
    assert.equal(ok.cards[1].meaning, '欺瞒');
    assert.equal(ok.cards[0].meaning, '开始');
    assert.equal(reviewOf(createLogState(), 0).state, 'empty');
    const oob = reviewOf(state, 5);
    assert.equal(oob.state, 'out-of-range');
    assert.match(oob.line, /不在范围里/);
    assert.notEqual(oob.line, reviewOf(createLogState(), 0).line, '空档与越界不许同形');
    /* 负数与小数也算越界，不四舍五入到第一条。 */
    assert.equal(reviewOf(state, -1).state, 'out-of-range');
    assert.equal(reviewOf(state, 0.5).state, 'out-of-range');
});

test('BO12-10 分享文本：确定性、带 8 位校验、改一笔必变', () => {
    const state = logOf([{ spread: '凯尔特十字', cards: PAIR, at: 1000, question: '' }]);
    const a = shareTextOf(state, 0);
    const b = shareTextOf(state, 0);
    assert.equal(a, b);
    assert.match(a, /^【塔罗占卜】凯尔特十字/);
    assert.match(a, /问题：未写问题/);
    assert.match(a, /1\. \[现状\] 愚者（正位）/);
    assert.match(a, /2\. \[阻碍\] 魔术师（逆位）/);
    assert.match(a, /结果：待观察/);
    assert.match(a, /\n#[0-9a-f]{8}$/);
    /* 换一张牌 → 文本必变。 */
    const other = logOf([{ spread: '单张指引', cards: ONE, at: 1000, question: '' }]);
    assert.notEqual(shareTextOf(other, 0), a);
    /* 越界时回的是说明行，不是空串。 */
    assert.match(shareTextOf(state, 9), /不在范围里/);
    assert.match(shareTextOf(createLogState(), 0), /还没有占卜记录/);
    /* 时间读不到要写「未记录」，不许写 1970。 */
    const noAt = logOf([{ spread: '单张指引', cards: ONE, at: undefined, question: '' }]);
    assert.match(shareTextOf(noAt, 0), /时间：未记录/);
});

test('BO12-11 归一化：空壳条目丢掉、脏字段收口、幂等', () => {
    const dirty = {
        entries: [
            null,
            42,
            { spread: '单张指引' },
            { spread: '单张指引', cards: [] },
            { at: 'x', question: 7, spread: '', cards: [{ name: '愚者' }] },
            { at: 5, question: 'q', spread: '三张', cards: [{ name: '', reversed: false }] },
        ],
    };
    const s = normalizeLogState(dirty);
    assert.equal(s.entries.length, 1, '只有一条有真牌面');
    assert.equal(s.dropped, 5);
    assert.equal(s.entries[0].spread, '未命名牌阵');
    assert.equal(s.entries[0].at, null);
    assert.equal(s.entries[0].question, '7');
    /* 幂等：归一化两次结果必须一致（否则坐标这类派生字段会在第二遍丢掉）。 */
    assert.deepEqual(normalizeLogState(s).entries, s.entries);
    /* 数组形态（既有存档）也吃。 */
    assert.equal(normalizeLogState([{ spread: 'x', cards: [{ name: '愚者' }] }]).entries.length, 1);
    /* 非对象输入不许炸。 */
    for (const bad of [null, undefined, 3, 'x']) {
        assert.deepEqual(normalizeLogState(bad).entries, []);
    }
});

test('BO12-12 纪律 5：上限裁剪要报出裁了几条（不许静默丢）', () => {
    let state = createLogState();
    for (let i = 0; i < LOG_MAX; i++) {
        state = logDraw(state, { spread: '单张指引', cards: ONE }, { at: i, question: 'q' + String(i) }).state;
    }
    assert.equal(state.entries.length, LOG_MAX);
    const over = logDraw(state, { spread: '单张指引', cards: ONE }, { at: 999, question: '最新' });
    assert.equal(over.state.entries.length, LOG_MAX);
    assert.equal(over.dropped, 1, '超上限必须报出裁掉 1 条');
    assert.equal(over.state.entries[0].question, '最新');
    /* 归一化路径也报：坏条目 + 超上限一起算。 */
    const mixed = normalizeLogState({ entries: state.entries.concat([{}, {}]) });
    assert.equal(mixed.entries.length, LOG_MAX);
    assert.equal(mixed.dropped, 2);
    assert.match(logRowsOf(mixed).line, /已裁掉 2 条（超上限）/);
});

test('BO12-13 存档往返：序列化 → 反序列化逐条一致（裸数组格式不变）', () => {
    const state = logOf([
        { spread: '单张指引', cards: ONE, at: 1, question: '早' },
        { spread: '凯尔特十字', cards: PAIR, at: 2, question: '晚' },
    ]);
    const text = serializeLog(state);
    /* 盘上格式仍是裸数组（既有存档与既有读取方都按数组取）。 */
    assert.ok(Array.isArray(JSON.parse(text)));
    const back = parseLog(text);
    assert.equal(back.ok, true);
    assert.equal(back.state.entries.length, 2);
    assert.deepEqual(back.state.entries, normalizeLogState(state).entries);
    /* 也吃 {version, entries} 包装。 */
    assert.equal(parseLog(JSON.stringify({ version: 1, entries: normalizeLogState(state).entries })).state.entries.length, 2);
});

test('BO12-14 纪律 6：坏 JSON 与空日志不同形，且不抛', () => {
    const bad = parseLog('{broken');
    assert.equal(bad.ok, false);
    assert.equal(bad.reason, 'bad-json');
    assert.equal(bad.empty, false);
    assert.equal(bad.state.entries.length, 0);
    const blank = parseLog('');
    assert.equal(blank.ok, true);
    assert.equal(blank.empty, true);
    const nul = parseLog(null);
    assert.equal(nul.ok, true);
    assert.equal(nul.empty, true);
    /* 坏 JSON 与空档的 (ok, empty) 组合必须不同。 */
    assert.notDeepEqual([bad.ok, bad.empty], [blank.ok, blank.empty]);
});

test('BO12-15 纯函数不改进来的状态', () => {
    const state = logOf([{ spread: '凯尔特十字', cards: PAIR, at: 1, question: 'q' }]);
    const before = JSON.stringify(state);
    logDraw(state, { spread: '单张指引', cards: ONE }, { at: 2, question: 'x' });
    logRowsOf(state);
    reviewOf(state, 0);
    shareTextOf(state, 0);
    spreadNoteOf(state.entries[0]);
    serializeLog(state);
    normalizeLogState(state);
    assert.equal(JSON.stringify(state), before);
});

test('BO12-16 一行读数：条数 / 待观察 / 已回填', () => {
    const state = logOf([{ spread: '单张指引', cards: ONE, at: 1, question: '' }]);
    assert.match(logLine(state), /1 条 · 待观察 1 条 · 已回填 0 条/);
    const filled = { version: LOG_VERSION, entries: [Object.assign({}, state.entries[0], { outcome: 'unfulfilled' })] };
    assert.match(logLine(filled), /待观察 0 条 · 已回填 1 条/);
    assert.match(logLine(createLogState()), /还没有记录/);
});

test('BO12-17 旧存档兼容：只存了一面牌义的逆位牌仍读得出来', () => {
    /* R27 的存档形状：up 存的是「当时那一面」，没有 down，也没有 coord。 */
    const legacy = [{ at: 1, question: 'q', spread: '三张', cards: [{ name: '塔', reversed: true, up: '崩塌', position: '现在' }] }];
    const rv = historyReviewOf(legacy, 0);
    assert.equal(rv.cards[0].text, '崩塌', '逆位且无 down 时退回 up，不许读成空');
    assert.equal(rv.cards[0].hasCoord, false);
    assert.match(rv.summary, /存档没存坐标/);
    /* 新存档存了坐标 → 要如实说有。 */
    const state = logOf([{ spread: '凯尔特十字', cards: PAIR, at: 1, question: '' }]);
    const fresh = historyReviewOf(state.entries, 0);
    assert.equal(fresh.cards.every((c) => c.hasCoord === true), true);
    assert.match(fresh.summary, /逐张存了坐标/);
    /* 新存档的逆位牌取 down。 */
    assert.equal(fresh.cards[1].text, '欺瞒');
});

/* ---------------- App 真接线 ---------------- */

function makeApp(seed) {
    const mem = new Map(seed || []);
    const storage = { get: (k) => mem.get(k), set: (k, v) => mem.set(k, v) };
    const app = new TarotApp(null, storage);
    return { app, mem };
}

test('BO12-18 App 构造期真跑日志面自检，结果不是 null 且零问题', () => {
    const { app } = makeApp();
    assert.ok(app._logSurface);
    assert.equal(app._logSurface.ok, true);
    assert.deepEqual(app._logSurface.problems, []);
});

test('BO12-19 真接线：performDraw 走日志面落盘，重开仍在，写的是裸数组', () => {
    const { app, mem } = makeApp();
    app.performDraw('single', '我会升职吗');
    assert.equal(app.history.length, 1);
    const saved = JSON.parse(mem.get('ruby_tarot_history'));
    assert.ok(Array.isArray(saved));
    assert.equal(saved.length, 1);
    assert.equal(saved[0].question, '我会升职吗');
    assert.equal(saved[0].cards.length, 1);
    /* 重开：走 parseLog 读回。 */
    const again = new TarotApp(null, { get: (k) => mem.get(k), set: (k, v) => mem.set(k, v) });
    assert.equal(again.history.length, 1);
    assert.equal(again.logBroken(), false);
    /* 没写问题 → 落盘就是「未写问题」。 */
    app.performDraw('tri', '');
    const saved2 = JSON.parse(mem.get('ruby_tarot_history'));
    assert.equal(saved2[0].question, '未写问题');
});

test('BO12-20 真接线：坏存档记成坏档（不等于没抽过），且不炸', () => {
    const { app } = makeApp([['ruby_tarot_history', '{broken']]);
    assert.equal(app.history.length, 0);
    assert.equal(app.logBroken(), true);
    /* 视图那行的文案由 logBroken() 决定，两者不同形。 */
    const clean = makeApp().app;
    assert.equal(clean.logBroken(), false);
    /* 空字符串存档是「真没抽过」，不是坏档。 */
    const blank = makeApp([['ruby_tarot_history', '']]).app;
    assert.equal(blank.logBroken(), false);
});

test('BO12-21 真接线：日志出口（读数 / 回看 / 分享 / 摆位）都走真存档', () => {
    const { app } = makeApp();
    app.performDraw('cross', '复合问题');
    const ov = app.logOverview();
    assert.equal(ov.count, 1);
    assert.equal(ov.rows[0].cardCount, 10, '凯尔特十字十张');
    const rv = app.logReview(0);
    assert.equal(rv.state, 'ok');
    assert.equal(rv.cards.length, 10);
    assert.equal(rv.spread, app.history[0].spread);
    const share = app.logShare(0);
    assert.match(share, /【塔罗占卜】/);
    assert.equal(share, app.logShare(0));
    assert.match(share, /\n#[0-9a-f]{8}$/);
    /* 摆位：凯尔特十字的「现状 / 阻碍」同坐标，要叠开。 */
    const note = app.logSpreadNote(0);
    assert.equal(note.ok, true);
    assert.equal(note.positions.length, 10);
    assert.ok(note.stacked >= 1, '凯尔特十字至少有一对同坐标');
    /* 越界：回看给 out-of-range，摆位给 null（不编一个空摘要）。 */
    assert.equal(app.logReview(9).state, 'out-of-range');
    assert.equal(app.logSpreadNote(9), null);
    assert.match(app.logLineText(), /1 条/);
});

test('BO12-22 视图源码级接线：回看卡带分享、历史头带日志读数', () => {
    const src = readFileSync(new URL('../apps/tarot/tarot-view.js', import.meta.url), 'utf8');
    assert.match(src, /id="tarot-share-btn"/);
    assert.match(src, /this\.app\.logShare\(/);
    assert.match(src, /id="tarot-log-line"/);
    assert.match(src, /this\.app\.logLineText\(\)/);
    assert.match(src, /this\.app\.logBroken\(\)/);
    assert.match(src, /坏档 ≠ 没抽过/);
    /* 分享文本由面出，视图不许自己拼一份（"（正位）"这种格式只该出现在 shareTextOf 里；
       视图里已有的 `【塔罗占卜】` 是发给 AI 的注入前缀，不是分享文本）。 */
    assert.doesNotMatch(src, /（正位）/);
    assert.doesNotMatch(src, /hashOf|padStart\(8, '0'\)/);
});

test('BO12-23 源码级接线：App 的读档 / 落盘 / 记账都走日志面', () => {
    const src = readFileSync(new URL('../apps/tarot/tarot-app.js', import.meta.url), 'utf8');
    assert.match(src, /from '\.\/tarot-log-face\.js'/);
    assert.match(src, /logSelfCheck\(\)/);
    assert.match(src, /_logSurface/);
    assert.match(src, /parseLog\(raw\)/);
    assert.match(src, /serializeLog\(/);
    assert.match(src, /logDraw\(this\._logState\(\)/);
    /* 旧的就地 unshift 记账必须已经消失（否则会出现两份记账口径）。 */
    assert.doesNotMatch(src, /this\.history\.unshift\(/);
    assert.doesNotMatch(src, /JSON\.stringify\(this\.history\.slice\(0, 50\)\)/);
});