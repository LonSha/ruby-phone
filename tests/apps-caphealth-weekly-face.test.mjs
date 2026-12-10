/* tests/apps-caphealth-weekly-face.test.mjs — R28-BO8 能力体检周报可玩面
 * 覆盖六件事（周报/趋势/目标/手工补录/达成率/导出）+ 六条纪律 + 能力体检 App 与视图真接线。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
    WEEKLY_VERSION,
    DAY_KEYS,
    DAY_LABELS,
    CAPACITY_KINDS,
    CAPACITY_LABELS,
    SCORE_MIN,
    SCORE_MAX,
    DEFAULT_TARGET,
    GRADE_THRESHOLDS,
    TREND_MIN,
    createWeeklyState,
    normalizeWeeklyState,
    reportOf,
    trendOf,
    goalsOf,
    setGoal,
    addEntry,
    removeEntry,
    achievementOf,
    exportOf,
    weeklyLine,
    weeklySelfCheck
} from '../apps/caphealth/caphealth-weekly-face.js';

const FACE = new URL('../apps/caphealth/caphealth-weekly-face.js', import.meta.url);
const APP = new URL('../apps/caphealth/caphealth-app.js', import.meta.url);
const VIEW = new URL('../apps/caphealth/caphealth-view.js', import.meta.url);

function withEntries(list, spec) {
    return normalizeWeeklyState(Object.assign({ entries: list }, spec));
}
const TWO_DAYS = [
    { day: 'mon', scores: { search: 90, memory: 70 } },
    { day: 'tue', scores: { search: 70 } }
];

test('BO8-1 自检没有遗留问题', () => {
    const report = weeklySelfCheck();
    assert.equal(report.ok, true, '自检问题：' + JSON.stringify(report.problems));
    assert.deepEqual(report.problems, []);
    assert.match(report.line, /^周报：/);
});

test('BO8-2 常量闭集', () => {
    assert.equal(WEEKLY_VERSION, 1);
    assert.deepEqual([...DAY_KEYS], ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']);
    assert.equal(DAY_LABELS.mon, '周一');
    assert.equal(DAY_LABELS.sun, '周日');
    assert.deepEqual([...CAPACITY_KINDS], ['search', 'memory', 'image', 'voice', 'notify', 'handoff']);
    assert.equal(CAPACITY_LABELS.handoff, '恢复交接');
    assert.equal(SCORE_MIN, 0);
    assert.equal(SCORE_MAX, 100);
    assert.equal(DEFAULT_TARGET, 80);
    assert.deepEqual({ ...GRADE_THRESHOLDS }, { excellent: 90, good: 75, fair: 60 });
    assert.equal(TREND_MIN, 3);
});

test('BO8-3 空周报：一天都没记时不许算成 0 分', () => {
    const empty = createWeeklyState();
    const rep = reportOf(empty);
    assert.equal(rep.average, null);
    assert.equal(rep.recorded, 0);
    assert.equal(rep.coverage, 0);
    assert.equal(rep.grade, 'no-data');
    assert.equal(rep.best, null);
    assert.equal(rep.worst, null);
    assert.match(rep.line, /一天都没记（没有数据不等于 0 分）/);
    for (const row of rep.rows) {
        assert.equal(row.score, null);
        assert.equal(row.recorded, false);
        assert.match(row.text, /这天没记/);
    }
});

test('BO8-4 周报：平均只除有数据的天，覆盖率单独说', () => {
    const rep = reportOf(withEntries(TWO_DAYS));
    assert.equal(rep.recorded, 2);
    assert.equal(rep.average, 75, '周一 80 分、周二 70 分，平均 75（只除两天）');
    assert.equal(rep.coverage, 28.6);
    assert.equal(rep.rows[0].score, 80);
    assert.equal(rep.rows[0].items, 2);
    assert.equal(rep.rows[1].score, 70);
    assert.equal(rep.rows[2].score, null, '周三没记就是 null，不是 0');
    assert.equal(rep.best.day, 'mon');
    assert.equal(rep.worst.day, 'tue');
    assert.match(rep.line, /平均 75 分 · 记了 2\/7 天（覆盖 28.6%）· 评级 good/);
});

test('BO8-5 周报评级：四档门槛各就各位', () => {
    const gradeOfOne = (score) => reportOf(withEntries([{ day: 'mon', scores: { search: score } }])).grade;
    assert.equal(gradeOfOne(95), 'excellent');
    assert.equal(gradeOfOne(90), 'excellent');
    assert.equal(gradeOfOne(89), 'good');
    assert.equal(gradeOfOne(75), 'good');
    assert.equal(gradeOfOne(74), 'fair');
    assert.equal(gradeOfOne(60), 'fair');
    assert.equal(gradeOfOne(59), 'poor');
});

test('BO8-6 趋势：上周没数据就说判不了，不拿本周跟自己比', () => {
    const noLast = trendOf(withEntries(TWO_DAYS));
    assert.equal(noLast.trend, 'unknown');
    assert.equal(noLast.lastWeek, null);
    assert.equal(noLast.delta, null);
    assert.match(noLast.line, /上周没有数据，判不了/);
    const neither = trendOf(createWeeklyState());
    assert.match(neither.line, /两周都没有数据/);
    assert.equal(trendOf(withEntries(TWO_DAYS, { lastWeek: { mon: 60 } })).trend, 'up');
    assert.equal(trendOf(withEntries(TWO_DAYS, { lastWeek: { mon: 80 } })).trend, 'down', '本周 75 分对上周 80 分是 -5，越过 3 分分界，如实判 down');
});

test('BO8-7 趋势三档：up / down / flat 以 3 分为界', () => {
    const t = (lastScore) => trendOf(withEntries([{ day: 'mon', scores: { search: 80 } }], {
        lastWeek: { mon: lastScore }
    }));
    assert.equal(t(70).trend, 'up');
    assert.equal(t(70).delta, 10);
    assert.equal(t(78).trend, 'flat', '差 2 分只能叫持平');
    assert.equal(t(84).trend, 'down');
    assert.match(t(70).line, /趋势：本周 80 对上周 70（\+10）· up/);
    assert.match(t(84).line, /（-4）· down/);
});

test('BO8-8 目标：六项能力默认 80，改成非法值整条拒收', () => {
    const goals = goalsOf(createWeeklyState());
    assert.equal(goals.rows.length, 6);
    assert.equal(goals.rows.every((g) => g.target === DEFAULT_TARGET), true);
    assert.equal(goals.rows.find((g) => g.kind === 'handoff').label, '恢复交接');
    assert.match(goals.rows[0].text, /搜索 目标 80 分/);
    const ok = setGoal(createWeeklyState(), 'search', 95);
    assert.equal(ok.ok, true);
    assert.equal(ok.receipt.target, 95);
    assert.equal(goalsOf(ok.state).rows[0].target, 95);
    assert.equal(setGoal(createWeeklyState(), 'ghost', 80).reason, 'bad-kind');
    assert.equal(setGoal(createWeeklyState(), 'search', 101).reason, 'bad-target');
    assert.equal(setGoal(createWeeklyState(), 'search', -1).reason, 'bad-target');
    assert.equal(setGoal(createWeeklyState(), 'search', 'x').reason, 'bad-target');
    assert.equal(setGoal(createWeeklyState(), 'search', 0).ok, true, '0 分目标也是合法目标');
});

test('BO8-9 补录：认识的能力才计分，认不出的悄悄丢掉但不影响这一笔', () => {
    const r = addEntry(createWeeklyState(), { day: 'wed', scores: { search: 88, ghost: 90, memory: 70 } });
    assert.equal(r.ok, true);
    assert.equal(r.receipt.items, 2, 'ghost 不算一项');
    assert.equal(r.receipt.score, 79);
    const row = reportOf(r.state).rows.find((x) => x.day === 'wed');
    assert.equal(row.score, 79);
    assert.equal(row.recorded, true);
});

test('BO8-10 补录：一天一笔，重复明说 duplicate-day，撤销后再补', () => {
    const first = addEntry(createWeeklyState(), { day: 'mon', scores: { search: 80 } });
    assert.equal(addEntry(first.state, { day: 'mon', scores: { search: 90 } }).reason, 'duplicate-day');
    const undone = removeEntry(first.state, 'mon');
    assert.equal(undone.ok, true);
    assert.equal(reportOf(undone.state).recorded, 0);
    assert.equal(addEntry(undone.state, { day: 'mon', scores: { search: 90 } }).ok, true);
    assert.equal(removeEntry(first.state, 'mon').receipt.kind, 'entry-removed');
    assert.equal(removeEntry(first.state, 'mon').reason, 'ok');
    assert.equal(removeEntry(createWeeklyState(), 'mon').reason, 'not-found');
});

test('BO8-11 补录：非法天与非法分数各自点名', () => {
    assert.equal(addEntry(createWeeklyState(), { day: 'noday', scores: { search: 80 } }).reason, 'bad-day');
    assert.equal(addEntry(createWeeklyState(), { day: 'MON', scores: { search: 80 } }).reason, 'bad-day', '大小写不同不算同一天');
    assert.equal(addEntry(createWeeklyState(), { day: 'mon', scores: { search: 500 } }).reason, 'bad-score');
    assert.equal(addEntry(createWeeklyState(), { day: 'mon', scores: { search: -5 } }).reason, 'bad-score');
    assert.equal(addEntry(createWeeklyState(), { day: 'mon', scores: {} }).reason, 'bad-score');
    assert.equal(addEntry(createWeeklyState(), { day: 'mon' }).reason, 'bad-score');
    assert.equal(removeEntry(createWeeklyState(), 'noday').reason, 'bad-day');
});

test('BO8-12 达成率：每项能力对自己的目标算，没记的项说算不出', () => {
    const ach = achievementOf(withEntries([
        { day: 'mon', scores: { search: 40 } },
        { day: 'tue', scores: { search: 60 } }
    ], { goals: { search: 50 } }));
    const s = ach.rows.find((r) => r.kind === 'search');
    assert.equal(s.average, 50);
    assert.equal(s.rate, 100);
    assert.equal(s.achieved, true);
    assert.equal(s.days, 2);
    const memory = ach.rows.find((r) => r.kind === 'memory');
    assert.equal(memory.rate, null);
    assert.match(memory.text, /这周没记，算不出达成率/);
    assert.equal(ach.rated, 1, '只有搜索一项有数');
    assert.equal(ach.hit, 1);
    assert.equal(ach.overall, 100);
    assert.match(ach.line, /1\/1 项达标 · 总达成率 100%/);
});

test('BO8-13 达成率：超过目标按 100% 封顶，低于目标如实报', () => {
    const high = achievementOf(withEntries([{ day: 'mon', scores: { search: 100 } }], { goals: { search: 50 } }));
    assert.equal(high.rows[0].rate, 100, '达成率不许超过 100%');
    assert.equal(high.rows[0].achieved, true);
    const low = achievementOf(withEntries([{ day: 'mon', scores: { search: 40 } }], { goals: { search: 80 } }));
    assert.equal(low.rows[0].rate, 50);
    assert.equal(low.rows[0].achieved, false);
    assert.equal(low.hit, 0);
    assert.match(low.line, /0\/1 项达标/);
    const none = achievementOf(createWeeklyState());
    assert.match(none.line, /一项都没记，算不出（不是 0%）/);
});

test('BO8-14 导出：同一份账两次逐字相同，改一笔必变', () => {
    const one = exportOf(withEntries(TWO_DAYS));
    const again = exportOf(withEntries(TWO_DAYS));
    assert.equal(one.text, again.text);
    assert.equal(one.digest, again.digest);
    assert.match(one.digest, /^[0-9a-f]{8}$/);
    assert.match(one.text, /^能力体检周报 v1/);
    assert.match(one.text, /周一 80 分（2 项）/);
    assert.match(one.text, /搜索 目标 80 分/);
    assert.match(one.text, new RegExp('校验 ' + one.digest));
    const changed = exportOf(withEntries([
        { day: 'mon', scores: { search: 90, memory: 70 } },
        { day: 'tue', scores: { search: 71 } }
    ]));
    assert.notEqual(changed.digest, one.digest);
    assert.equal(one.lines >= 10, true);
});

test('BO8-15 一行总读数：没记 / 有数两种口径', () => {
    assert.match(weeklyLine(createWeeklyState()), /^周报：还没记 · 覆盖 0\/7 天 · 趋势 unknown · 达成率 算不出/);
    assert.match(weeklyLine(withEntries(TWO_DAYS)), /^周报：75 分 · 覆盖 2\/7 天 · 趋势 unknown · 达成率/);
});

test('BO8-16 归一化：重复天只留第一笔，认不出的天与越界分数都要丢', () => {
    const dirty = normalizeWeeklyState({
        weekStart: '  2026-12-07 ',
        entries: [
            { day: 'mon', scores: { search: 90 } },
            { day: 'mon', scores: { search: 10 } },
            { day: 'noday', scores: { search: 80 } },
            { day: 'tue', scores: { search: 200, memory: 70 } },
            null
        ],
        goals: { search: 120, memory: -5, ghost: 50 },
        lastWeek: { mon: 60, noday: 10 }
    });
    assert.equal(dirty.weekStart, '2026-12-07');
    assert.equal(dirty.entries.length, 2, '重复的周一与认不出的天都要丢');
    assert.equal(dirty.entries[0].scores.search, 90, '保留第一笔');
    assert.equal(dirty.entries[1].scores.search, undefined, '越界分数丢掉');
    assert.equal(dirty.entries[1].scores.memory, 70);
    assert.equal(dirty.goals.search, 100, '越界目标夹到 100');
    assert.equal(dirty.goals.memory, 0, '负数夹到 0');
    assert.equal(dirty.goals.ghost, undefined);
    assert.equal(dirty.lastWeek.mon, 60);
    assert.equal(dirty.lastWeek.noday, undefined);
    assert.equal(normalizeWeeklyState(null).entries.length, 0);
    assert.equal(normalizeWeeklyState('nope').goals.search, DEFAULT_TARGET);
});

test('BO8-17 真接线：能力体检 App 构造期跑自检，六个出口都在', () => {
    const src = readFileSync(APP, 'utf8');
    assert.match(src, /from '\.\/caphealth-weekly-face\.js'/);
    assert.match(src, /this\._weeklySurface = weeklySelfCheck\(\)/);
    assert.match(src, /this\._weekly = createWeeklyState\(\)/);
    assert.match(src, /weeklyOverview\(\)/);
    assert.match(src, /addWeeklyEntry\(spec\)/);
    assert.match(src, /removeWeeklyEntry\(day\)/);
    assert.match(src, /setWeeklyGoal\(kind, target\)/);
    assert.match(src, /weeklyExportText\(\)/);
    assert.match(src, /weeklyAttach\(state\)/);
    const faceSrc = readFileSync(FACE, 'utf8');
    assert.equal(/export default/.test(faceSrc), false, '纯面不写 default 导出');
});

test('BO8-18 真接线：App 真补记一笔，周报 / 达成率 / 导出都跟着变', async () => {
    const { CaphealthApp } = await import(APP.href);
    const app = new CaphealthApp(null, null);
    assert.equal(app._weeklySurface.ok, true, '构造期自检必须过：' + JSON.stringify(app._weeklySurface.problems));
    assert.equal(app.weeklyOverview().report.recorded, 0);
    assert.match(app.weeklyOverview().line, /还没记/);
    const added = app.addWeeklyEntry({ day: 'mon', scores: { search: 90, memory: 80 } });
    assert.equal(added.ok, true);
    assert.equal(added.receipt.score, 85);
    const wk = app.weeklyOverview();
    assert.equal(wk.ok, true);
    assert.equal(wk.surfaceOk, true);
    assert.equal(wk.report.recorded, 1);
    assert.equal(wk.report.average, 85);
    assert.equal(wk.achievement.rated, 2);
    assert.equal(wk.achievement.overall, 100);
    assert.match(wk.line, /^周报：85 分/);
    assert.equal(app.addWeeklyEntry({ day: 'mon', scores: { search: 1 } }).reason, 'duplicate-day');
    assert.equal(app.setWeeklyGoal('search', 95).ok, true);
    assert.equal(app.weeklyOverview().goals.rows.find((g) => g.kind === 'search').target, 95);
    const digestOne = app.weeklyExportText().digest;
    assert.equal(app.weeklyExportText().digest, digestOne, '同账两次导出必须同校验');
    assert.equal(app.removeWeeklyEntry('mon').ok, true);
    assert.notEqual(app.weeklyExportText().digest, digestOne);
});

test('BO8-19 真接线：宿主可以把上一份账灌回来（weeklyAttach）', async () => {
    const { CaphealthApp } = await import(APP.href);
    const app = new CaphealthApp(null, null);
    const attached = app.weeklyAttach({
        weekStart: '2026-12-07',
        entries: [{ day: 'fri', scores: { voice: 70, notify: 60 } }],
        goals: { voice: 65 },
        lastWeek: { fri: 60 }
    });
    assert.equal(attached.ok, true);
    const wk = app.weeklyOverview();
    assert.equal(wk.report.average, 65);
    assert.equal(wk.trend.trend, 'up', '65 对上周 60 是 +5，超过 3 分门槛');
    assert.equal(wk.goals.rows.find((g) => g.kind === 'voice').target, 65);
    assert.match(app.weeklyExportText().text, /2026-12-07/);
});

test('BO8-20 真接线：视图真把周报段摆出来（七天 / 目标 / 导出都在）', async () => {
    const { CaphealthView } = await import(VIEW.href);
    const { CaphealthApp } = await import(APP.href);
    const app = new CaphealthApp(null, null);
    const view = new CaphealthView(app);
    const vm = {
        rows: [
            { id: 'search', state: 'ok' },
            { id: 'memory', state: 'partial' },
            { id: 'image', state: 'unavailable' },
            { id: 'voice', state: 'unverified' }
        ],
        report: '',
        flash: '',
        summary: null,
        selfCheck: null
    };
    const html = view._html(vm);
    assert.match(html, /能力周报（七天补录 · 趋势 · 目标 · 达成率 · 导出）/);
    assert.match(html, /data-cph-w="entry" data-cph-day="mon"/);
    assert.equal((html.match(/data-cph-w="entry"/g) || []).length, 7, '七天各一个补记按钮');
    assert.equal((html.match(/data-cph-w="goal"/g) || []).length, 6, '六项目标各一个按钮');
    assert.match(html, /data-cph-w="export"/);
    assert.match(html, /这天没记/);
    /* 读数折分：可用 100 / 部分 60 / 不可用 0，未验证不计 */
    const scores = view._scoresOf(vm);
    assert.deepEqual(scores, { search: 100, memory: 60, image: 0 });
    assert.equal(scores.voice, undefined);
    /* 补记之后视图改口：那天从「没记」变成分数，并换成撤销按钮 */
    app.addWeeklyEntry({ day: 'mon', scores: scores });
    const html2 = view._html(vm);
    assert.match(html2, /data-cph-w="undo" data-cph-day="mon"/);
    assert.match(html2, /53.3 分/, '三项平均 (100+60+0)/3');
    const src = readFileSync(VIEW, 'utf8');
    assert.match(src, /_weekly\(vm\)/);
    assert.match(src, /data-cph-w/);
    assert.match(src, /_flashNote/);
});