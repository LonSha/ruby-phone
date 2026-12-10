/* tests/apps-lexiscore-progress-face.test.mjs — R28-BO13 词条库与查询的进度面
 * 覆盖六件事（命中痕迹 / 体检 / 趋势 / 目标 / 回看 / 导出与存档）+ 六条纪律 + App 与视图真接线。
 * 载体勘误：R28 计划写 `lexiscore progress`，而 lexiscore 是**词法检索兜底**、
 * 不是等级系统；本包补的是「库在长大但不知道长成什么样」的三处瞬时读数。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
    PROGRESS_VERSION,
    HIT_MAX,
    TREND_MAX,
    GOAL_ENTRY_MAX,
    createProgressState,
    normalizeProgress,
    markHitOf,
    progressOf,
    trendOf,
    goalOf,
    setGoalOf,
    reviewOf,
    exportTextOf,
    serializeProgress,
    parseProgress,
    progressSelfCheck,
} from '../apps/lexiscore/progress-face.js';
import { LexiscoreApp } from '../apps/lexiscore/lexiscore-app.js';
import { LexiscoreView } from '../apps/lexiscore/lexiscore-view.js';
/* 一次查询的 rows 夹具：`selectEntries` 的原样形态（`{entry, score, pinned}`）。 */
const rowOf = (id, score, pinned) => ({
    entry: { id: id, text: '条目' + id },
    score: score,
    pinned: pinned === true,
    mode: 'lexical',
});
const rowsOf = (id, score, pinned) => [rowOf(id, score, pinned)];
const hit = (state, id, score, at, pinned) => markHitOf(state, {
    text: '甲条目', tokens: 1, rows: rowsOf(id, score, pinned), at: at,
}).state;
/* 造一个带 storage 的 App（Map 假 storage，与 BO11/BO12 同构）。 */
function makeApp(seed) {
    const map = new Map(Object.entries(seed || {}));
    const storage = {
        get(k, d) { return map.has(k) ? map.get(k) : d; },
        set(k, v) { map.set(k, v); return true; },
    };
    const app = new LexiscoreApp(null, storage);
    app._probe();
    return { app, map };
}
test('BO13-1 常量闭集：版本、上限都有实数', () => {
    assert.equal(PROGRESS_VERSION, 1);
    assert.equal(HIT_MAX, 300);
    assert.equal(TREND_MAX, 60);
    assert.equal(GOAL_ENTRY_MAX, 10000);
});
test('BO13-2 面自检零问题', () => {
    const r = progressSelfCheck();
    assert.equal(r.ok, true);
    assert.deepEqual(r.problems, []);
    assert.match(r.line, /进度：命中 \d+ 条 · 趋势 \d+ 次 · 没命中过 \d+ 条/);
});
test('BO13-3 纪律1：空查询不算一次进度（空白 / 未写都不占趋势的点）', () => {
    const st0 = createProgressState();
    for (const text of ['', '   ', '\n\t', undefined, null]) {
        const r = markHitOf(st0, { text: text, tokens: 0, rows: rowsOf('a', 0.9, false), at: 1 });
        assert.equal(r.recorded, false, '空查询不该记：' + String(text));
        assert.equal(r.why, 'empty_query');
        assert.equal(r.state.trend.length, 0);
        assert.equal(Object.keys(r.state.hits).length, 0);
    }
});
test('BO13-4 纪律5：置顶进榜不算命中（常驻榜首也可能是死词条）', () => {
    const r = markHitOf(createProgressState(), {
        text: '甲条', tokens: 1, rows: rowsOf('a', 0.05, true), at: 10,
    });
    assert.equal(r.recorded, true);
    assert.equal(r.state.hits.a, undefined, '置顶未过线被记成命中了');
    assert.equal(r.state.trend[0].pinOnly, 1);
    assert.equal(r.state.trend[0].hits, 0);
    /* 体检侧同样不许把它算成「用过」 */
    const ov = progressOf(r.state, [{ id: 'a', text: '甲条目', title: '', tags: [] }]);
    assert.equal(ov.used, 0);
    assert.equal(ov.dead, 1);
    assert.equal(ov.deadTitles[0], '甲条目');
});
test('BO13-5 过线命中才计数，同一条反复命中会累加', () => {
    let st = hit(createProgressState(), 'a', 0.9, 10, false);
    assert.equal(st.hits.a.n, 1);
    st = hit(st, 'a', 0.8, 20, false);
    assert.equal(st.hits.a.n, 2);
    assert.equal(st.hits.a.lastAt, 20, '最近命中时刻没跟上');
    assert.equal(st.trend.length, 2);
    assert.equal(st.trend[0].hits, 1);
    assert.equal(st.trend[0].best, 0.8);
    /* 负控制：未过线又没置顶的行，连痕迹都不该有 */
    const r = markHitOf(createProgressState(), { text: '甲条', tokens: 2, rows: rowsOf('z', 0.01, false), at: 5 });
    assert.equal(r.state.trend[0].hits, 0);
    assert.equal(r.state.hits.z, undefined);
});
test('BO13-6 0 词查询记一笔但不算命中、best 归零（「查不了」不等于「一条没中」）', () => {
    const r = markHitOf(createProgressState(), { text: '伞', tokens: 0, rows: rowsOf('a', 1, true), at: 30 });
    assert.equal(r.recorded, true);
    assert.equal(r.state.trend[0].zeroToken, true);
    assert.equal(r.state.trend[0].best, null, '0 词查询的 best 不许是 1（置顶分）');
    assert.equal(r.state.trend[0].hits, 0);
    assert.equal(r.state.hits.a, undefined, '0 词查询不许写命中痕迹');
    assert.ok(r.line.includes('0 个词'));
});
test('BO13-7 纪律3：归一化幂等（跑两遍逐字节一致）', () => {
    let st = createProgressState();
    st = hit(st, 'a', 0.9, 10, false);
    st = hit(st, 'b', 0.4, 20, false);
    const once = normalizeProgress(st);
    const twice = normalizeProgress(once);
    assert.equal(JSON.stringify(once), JSON.stringify(twice));
    /* 脏档归一也要幂等 */
    const dirty = {
        hits: { a: 3, b: { n: 2, lastAt: 9 }, c: { n: 0 }, d: 'x' },
        trend: [null, 'x', { at: 1, text: '甲', tokens: 1, hits: 1, best: 0.5 }, { text: '' }],
        goal: { entries: '8', coverage: '90' },
        dropped: '4',
    };
    const d1 = normalizeProgress(dirty);
    const d2 = normalizeProgress(d1);
    assert.equal(JSON.stringify(d1), JSON.stringify(d2));
    assert.equal(d1.hits.a.n, 3, '裸数字形态要被读回来');
    assert.equal(d1.hits.c, undefined, '零次命中不该留行');
    assert.equal(d1.trend.length, 1);
    assert.equal(d1.goal.entries, 8);
    assert.equal(d1.goal.coverage, 0.9, '百分数 90 要折成 0.9');
});
test('BO13-8 纪律4：归一化不许把 dropped 清零', () => {
    assert.equal(normalizeProgress({ dropped: 7 }).dropped, 7);
    assert.equal(normalizeProgress(normalizeProgress({ dropped: 7 })).dropped, 7);
    assert.equal(normalizeProgress({ dropped: -3 }).dropped, 0, '负数归零');
    assert.equal(normalizeProgress({}).dropped, 0);
});
test('BO13-9 纪律2：趋势与命中痕迹裁掉多少必须报出来', () => {
    const many = createProgressState();
    for (let i = 0; i < TREND_MAX + 5; i++) {
        many.trend.push({ at: i, text: '第' + String(i) + '次', tokens: 1, hits: 1, best: 0.5 });
    }
    const capped = normalizeProgress(many);
    assert.equal(capped.trend.length, TREND_MAX);
    assert.equal(capped.dropped, 5, '裁掉 5 条没报出来');
    /* 命中表超限：按最后命中时刻裁，裁多少也报 */
    const hits = createProgressState();
    for (let i = 0; i < HIT_MAX + 2; i++) hits.hits['k' + String(i)] = { n: 1, lastAt: i };
    const hc = normalizeProgress(hits);
    assert.equal(Object.keys(hc.hits).length, HIT_MAX);
    assert.equal(hc.dropped, 2);
    assert.equal(hc.hits.k0, undefined, '最久没被命中的那两个该先走');
    assert.equal(hc.hits['k' + String(HIT_MAX - 1)].n, 1);
    /* 幂等：第二遍不再重复计数 */
    assert.equal(normalizeProgress(capped).dropped, 5);
});
test('BO13-10 体检三态：库空是 empty，有词条是 ok', () => {
    const empty = progressOf(createProgressState(), []);
    assert.equal(empty.state, 'empty');
    assert.equal(empty.total, 0);
    assert.equal(empty.coverage, null);
    assert.ok(empty.summary.includes('空库 ≠ 全是死词条'));
    const ok = progressOf(createProgressState(), [{ id: 'a', text: '甲' }]);
    assert.equal(ok.state, 'ok');
    assert.notEqual(ok.line, empty.line, '三态不许同形');
});
test('BO13-11 体检读数：覆盖 / 可检索 / 置顶 / 权重 / 没命中过', () => {
    const entries = [
        { id: 'a', text: '甲正文', title: '甲标题', tags: ['x'], pinned: true, weight: 1.5 },
        { id: 'b', title: '只有标题' },
        { id: 'c', tags: ['只有标签'] },
        { id: 'd' },
    ];
    let st = hit(createProgressState(), 'a', 0.9, 10, false);
    st = hit(st, 'b', 0.9, 20, false);
    const ov = progressOf(st, entries);
    assert.equal(ov.total, 4);
    assert.equal(ov.withText, 1);
    assert.equal(ov.withTitle, 2);
    assert.equal(ov.withTags, 2);
    assert.equal(ov.pinned, 1);
    assert.equal(ov.weighted, 1);
    assert.equal(ov.searchable, 3, 'd 一条可检索字段都没有');
    assert.equal(ov.coverage, 0.75);
    assert.equal(ov.used, 2);
    assert.equal(ov.dead, 2);
    assert.equal(ov.deadTitles.length, 2);
    assert.ok(ov.line.includes('可检索 3（75%）'));
    assert.ok(ov.line.includes('没命中过 2'));
    assert.ok(ov.line.includes('置顶 1'));
});
test('BO13-12 没查过不等于「查了都没中」：summary 必须分面', () => {
    const ov = progressOf(createProgressState(), [{ id: 'a', text: '甲' }, { id: 'b', text: '乙' }]);
    assert.equal(ov.dead, 2);
    assert.ok(ov.summary.includes('还没查过'));
    /* 这句是**否定式**的对比：「这是没问，不是问了都没中」—— 不能读成它在说「都没中」。 */
    assert.ok(ov.summary.includes('不是「问了都没中」'));
    assert.ok(ov.summary.includes('没问'));
    /* 查过但一条没中：另一句话 */
    const st = markHitOf(createProgressState(), { text: '丙丁', tokens: 2, rows: [], at: 5 }).state;
    const ov2 = progressOf(st, [{ id: 'a', text: '甲' }]);
    assert.ok(ov2.summary.includes('没有一条被过线命中过'));
});
test('BO13-13 趋势三态：unknown / single / ok（升）', () => {
    const none = trendOf(createProgressState());
    assert.equal(none.state, 'unknown');
    assert.ok(none.line.includes('没查过 ≠ 每次都 0 分'));
    let st = hit(createProgressState(), 'a', 0.4, 10, false);
    const one = trendOf(st);
    assert.equal(one.state, 'single');
    assert.ok(one.line.includes('还比不了升降'));
    st = hit(st, 'a', 0.7, 20, false);
    const two = trendOf(st);
    assert.equal(two.state, 'ok');
    assert.equal(two.direction, 'up');
    assert.equal(two.delta, 0.3);
    assert.equal(two.deltaText, '+0.3');
    assert.ok(two.line.includes('0.400 到 0.700'));
    assert.ok(two.line.includes('升'));
    assert.equal(two.rows[0].index, 1, '最近一次排第一');
    assert.equal(two.rows[1].index, 2);
    /* 降与平 */
    const down = trendOf(hit(st, 'a', 0.2, 30, false));
    assert.equal(down.direction, 'down');
    assert.ok(down.line.includes('降'));
    const flat = trendOf(hit(st, 'a', 0.7, 30, false));
    assert.equal(flat.direction, 'flat');
    assert.ok(flat.line.includes('平'));
    assert.ok(flat.summary.includes('不等于「词条库没变化」'));
});
test('BO13-14 0 词查询不进比较，但被跳过几次要如实说', () => {
    let st = hit(createProgressState(), 'a', 0.4, 10, false);
    st = markHitOf(st, { text: '伞', tokens: 0, rows: [], at: 15 }).state;
    const one = trendOf(st);
    assert.equal(one.state, 'single', '0 词查询不算有效样本');
    assert.equal(one.skipped, 1);
    assert.ok(one.line.includes('0 个词'));
    st = hit(st, 'a', 0.6, 20, false);
    const ok = trendOf(st);
    assert.equal(ok.state, 'ok');
    assert.equal(ok.valid, 2);
    assert.equal(ok.skipped, 1);
    assert.equal(ok.direction, 'up', '0 词那条不许插进来当基准');
    assert.ok(ok.line.includes('跳过 1 次'));
});
test('BO13-15 纪律6：方向只描述最近两次，不当成库的整体证明', () => {
    let st = hit(createProgressState(), 'a', 0.4, 10, false);
    st = hit(st, 'a', 0.8, 20, false);
    const tr = trendOf(st);
    assert.ok(tr.summary.includes('不是'));
    assert.ok(tr.summary.includes('这两次查的可能根本不是同一批词'));
    assert.equal(trendOf(st, { keep: 1 }).rows.length, 1);
    assert.equal(trendOf(st, { keep: 9999 }).rows.length, 2, 'keep 不许越过实有条数');
});
test('BO13-16 目标：没设 / 拒绝 0 / 差额如实算', () => {
    const st0 = createProgressState();
    const ov = progressOf(st0, [{ id: 'a', text: '甲' }, { id: 'b' }, { id: 'c' }]);
    const none = goalOf(st0, ov);
    assert.equal(none.state, 'nogoal');
    assert.ok(none.line.includes('没设 ≠ 已达成'));
    for (const bad of [0, -5, '', '  ', null, undefined, 'abc']) {
        const r = setGoalOf(st0, { entries: bad });
        assert.equal(r.ok, false, '非法目标被收下了：' + String(bad));
        assert.equal(r.why, 'bad_goal');
        assert.ok(r.line.includes('不是目标'));
    }
    const gs = setGoalOf(st0, { entries: 5 });
    assert.equal(gs.ok, true);
    assert.equal(gs.state.goal.entries, 5);
    const g = goalOf(gs.state, ov);
    assert.equal(g.state, 'ok');
    assert.equal(g.reached, false);
    assert.ok(g.line.includes('条目 3/5'));
    assert.ok(g.line.includes('60%'));
    assert.ok(g.line.includes('还差 2'));
    assert.ok(g.summary.includes('不看历史峰值'));
});
test('BO13-17 目标达成：读数到线即 done，删词条会掉回去', () => {
    const gs = setGoalOf(createProgressState(), { entries: 2 }).state;
    const reached = goalOf(gs, progressOf(gs, [{ id: 'a', text: '甲' }, { id: 'b' }]));
    assert.equal(reached.state, 'done');
    assert.ok(reached.line.includes('目标已达成'));
    assert.ok(reached.summary.includes('删词条会让它掉回去'));
    const fell = goalOf(gs, progressOf(gs, [{ id: 'a', text: '甲' }]));
    assert.equal(fell.state, 'ok');
    assert.equal(fell.reached, false);
    /* 覆盖率目标：百分数口径与小数口径都认。四条里三条可检索 ⇒ 75%，目标 90% ⇒ 未达成。 */
    const gc = setGoalOf(createProgressState(), { coverage: 90 }).state;
    assert.equal(gc.goal.coverage, 0.9);
    const cov = goalOf(gc, progressOf(gc, [
        { id: 'a', text: '甲' }, { id: 'b', text: '乙' }, { id: 'c', text: '丙' }, { id: 'd' },
    ]));
    assert.equal(cov.state, 'ok');
    assert.ok(cov.line.includes('75%/90%'));
    assert.ok(cov.line.includes('还差 15 个点'));
});
test('BO13-18 回看：无记录 / 越界 / 最近一条 / 0 词记录要说清', () => {
    assert.equal(reviewOf(createProgressState(), 1).ok, false);
    assert.equal(reviewOf(createProgressState(), 1).why, 'no_record');
    let st = hit(createProgressState(), 'a', 0.5, 10, false);
    st = markHitOf(st, { text: '伞', tokens: 0, rows: [], at: 20 }).state;
    const newest = reviewOf(st, 1);
    assert.equal(newest.ok, true);
    assert.equal(newest.index, 1);
    assert.equal(newest.count, 2);
    assert.equal(newest.zeroToken, true);
    assert.ok(newest.summary.includes('只证明「问过」'));
    const older = reviewOf(st, 2);
    assert.equal(older.ok, true);
    assert.equal(older.hits, 1);
    assert.equal(older.bestText, '0.500');
    assert.ok(older.line.includes('过线 1 条'));
    assert.ok(older.summary.includes('不等于更相关'));
    const out = reviewOf(st, 9);
    assert.equal(out.ok, false);
    assert.equal(out.why, 'out_of_range');
    assert.equal(out.count, 2);
});
test('BO13-19 导出文本：三行读数 + 死词条 + 裁掉行', () => {
    let st = hit(createProgressState(), 'a', 0.5, 10, false);
    st = hit(st, 'a', 0.6, 20, false);
    const txt = exportTextOf(st, [{ id: 'a', text: '甲' }, { id: 'b', text: '乙' }]);
    assert.ok(txt.includes('【词法评分案头 · 进度】'));
    assert.ok(txt.includes('词条 2'));
    assert.ok(txt.includes('没命中过：乙'));
    assert.ok(txt.includes('有效 2 次'));
    assert.ok(txt.includes('还没有设目标'));
    assert.ok(!txt.includes('已裁掉'), '没裁掉时不许出现裁掉行');
    const dropped = Object.assign({}, normalizeProgress(st), { dropped: 4 });
    assert.ok(exportTextOf(dropped, []).includes('已裁掉 4 条痕迹'));
});
test('BO13-20 读档：坏档与空档不同形，往返一致', () => {
    const bad = parseProgress('{oops');
    assert.equal(bad.ok, false);
    assert.equal(bad.why, 'bad_json');
    assert.equal(bad.bad, true, '坏档必须立 bad 标记，不许与空档同形');
    assert.equal(bad.state.trend.length, 0);
    const empty = parseProgress('');
    assert.equal(empty.ok, false);
    assert.equal(empty.bad, false, '空串是「没存过」，不是坏档');
    assert.equal(parseProgress(null).bad, true, 'null 不是可读档');
    assert.equal(parseProgress([]).bad, true, '数组不是可读档');
    let st = hit(createProgressState(), 'a', 0.9, 10, false);
    st = setGoalOf(st, { entries: 3 }).state;
    const back = parseProgress(serializeProgress(st));
    assert.equal(back.ok, true);
    assert.equal(back.bad, false);
    assert.equal(JSON.stringify(back.state), JSON.stringify(normalizeProgress(st)));
    /* 对象形态（真 storage 可能已 JSON 解过）也认 */
    assert.equal(parseProgress(JSON.parse(serializeProgress(st))).ok, true);
});
test('BO13-21 接线判据：app 三键 / 构造期自检 / 查询记进度 / 视图三动作', () => {
    const app = readFileSync(new URL('../apps/lexiscore/lexiscore-app.js', import.meta.url), 'utf8');
    assert.ok(app.includes("export const LS_PROGRESS_KEY = 'ls_progress'"));
    assert.ok(app.includes("from './progress-face.js'"));
    assert.ok(app.includes('this._progressSurface = progressSelfCheck()'), '构造期没跑自检');
    assert.ok(app.includes('this._recordProgress(queryText, rows)'), '查询没留进度痕迹');
    assert.ok(app.includes('parseProgress(p.value)'), '进度档没走读档归一');
    assert.ok(app.includes('serializeProgress(this._progress)'), '进度档没走落盘归一');
    const view = readFileSync(new URL('../apps/lexiscore/lexiscore-view.js', import.meta.url), 'utf8');
    for (const act of ['set-goal', 'review', 'export-progress']) {
        assert.ok(view.includes('data-act="' + act + '"'), '视图缺动作 ' + act);
    }
    assert.ok(view.includes('this.app.progressOverview()') && view.includes('this.app.progressTrend()'));
    assert.ok(view.includes('this.app.progressGoal()'));
    /* 三个动作在 _bind 里走 `self.app.`（self = this），不是 `this.app.` —— 断言要照实写。 */
    assert.ok(view.includes('self.app.progressSetGoal('));
    assert.ok(view.includes('self.app.progressReview(1)'));
    assert.ok(view.includes('self.app.progressExport()'));
    /* 键已登记（K1：新增键必须回答归属） */
    const keys = readFileSync(new URL('../scripts/keys-audit.mjs', import.meta.url), 'utf8');
    assert.ok(keys.includes("key: 'ls_progress', scope: 'chat'"), 'ls_progress 没在 KEY_REGISTRY 登记');
});
test('BO13-22 App 真跑：收词条 → 两次查询 → 落盘 → 体检/趋势/目标/回看/导出', () => {
    const { app, map } = makeApp();
    const r = app.intakeEntries(JSON.stringify([
        { id: 'a', text: '雨天带伞' },
        { id: 'b', text: '折叠雨伞' },
        { id: 'c', text: '晴天防晒' },
    ]));
    assert.equal(r.ok, true);
    assert.equal(app.readings().entries, 3);
    assert.equal(app.readings().trend, 0);
    app.query('带伞');
    assert.equal(app.readings().trend, 1);
    assert.equal(app.readings().surfaceOk, true);
    app.query('带伞');
    assert.equal(app.readings().trend, 2);
    assert.ok(app.readings().hits >= 1);
    const ov = app.progressOverview();
    assert.equal(ov.total, 3);
    assert.equal(ov.used + ov.dead, 3);
    assert.ok(ov.dead >= 1);
    assert.equal(app.progressTrend().state, 'ok');
    /* 落盘：serialize 后的形态真进了 storage */
    assert.ok(map.has('ls_progress'));
    const saved = JSON.parse(map.get('ls_progress'));
    assert.equal(saved.version, PROGRESS_VERSION);
    assert.equal(saved.trend.length, 2);
    /* 目标：先拒 0，再收 5，读数如实 */
    assert.equal(app.progressSetGoal('0').ok, false);
    assert.equal(app.progressSetGoal('5').ok, true);
    const g = app.progressGoal();
    assert.equal(g.state, 'ok');
    assert.ok(g.line.includes('条目 3/5'));
    /* 回看与导出 */
    assert.equal(app.progressReview(1).ok, true);
    assert.ok(app.progressExport().includes('进度'));
    /* 空查询不进趋势（App 侧也守纪律 1） */
    app.query('   ');
    assert.equal(app.readings().trend, 2);
});
test('BO13-23 视图：进度卡三态标记 + 坏档文案 + 裁掉行', () => {
    const { app } = makeApp();
    app.intakeEntries(JSON.stringify([{ id: 'a', text: '雨天带伞' }]));
    const view = new LexiscoreView(app);
    let html = view._html(app._vm());
    assert.ok(html.includes('data-progress-state="ok"'));
    assert.ok(html.includes('data-trend-state="unknown"'));
    assert.ok(html.includes('data-goal-state="nogoal"'));
    assert.ok(html.includes('data-in="goal"'));
    assert.ok(!html.includes('坏档'), '好档不该出现坏档文案');
    assert.ok(!html.includes('已裁掉'), '没裁掉不该出现裁掉行');
    /* 坏档：读不成形要被说出来，不许装成「你没查过」 */
    const bad = makeApp({ ls_progress: '{oops' });
    const view2 = new LexiscoreView(bad.app);
    const vm2 = bad.app._vm();
    assert.equal(vm2.progressBad, true);
    assert.ok(view2._html(vm2).includes('坏档'));
    /* 裁掉读数：立起来就要显示 */
    bad.app._progress.dropped = 3;
    assert.ok(view2._html(bad.app._vm()).includes('已裁掉'));
});
test('BO13-24 面模块只读：不写 storage、不取墙钟、不重算分数', () => {
    const face = readFileSync(new URL('../apps/lexiscore/progress-face.js', import.meta.url), 'utf8');
    assert.ok(!/localStorage|setItem|_writeRaw|_log\(/.test(face), '面模块不该自己落盘或记账');
    assert.ok(!/Date\.now|wallNow/.test(face), '面模块不该自己取时间');
    assert.ok(!/LS_PINNED_BONUS|LS_WEIGHT_STEP|lexicalScore\(/.test(face), '面模块不该重算分数');
    /* 线口径复用而非复制：必须从 score-face 取 floorOf */
    assert.ok(face.includes("from './score-face.js'"));
    assert.ok(face.includes('floorOf('));
});