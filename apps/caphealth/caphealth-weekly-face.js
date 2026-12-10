/* ============================================================
 * apps/caphealth/caphealth-weekly-face.js — R28-BO8「能力体检周报可玩面」纯状态面
 * ------------------------------------------------------------
 * 【治的欠债】caphealth 目录 510 行里有四态读数、替代操作、跨仓版本、诊断报告，
 *   但**没有一份可读的周报账**：这一周每天多少分、比上周好还是差、目标定了没有、
 *   达成率多少、导出去是什么样 —— 全空白。
 *
 * 【六件事】周报 / 趋势 / 目标 / 手工补录 / 达成率 / 导出。纯函数：
 *   吃旧状态回新状态 + 可读回执，不碰 DOM、不写 storage、不取墙钟（时间由调用方给）。
 *
 * 【六条纪律】
 *   1. 没数据就是没数据：某天没有补录就明说「这天没记」，不按 0 分算进平均。
 *   2. 平均只除「有数据的天」，覆盖率单独说；7 天只有 2 天有数据时不许说「本周平均」很稳。
 *   3. 趋势要两边都有数才判：上周没数据就是 unknown，不许拿本周自己跟自己比。
 *   4. 目标与达成率只对认识的能力算，认不出的能力名整条拒收，不悄悄忽略。
 *   5. 补录一天只允许一笔：同一天再补要明说 duplicate-day，改数要走 remove 再补。
 *   6. 导出是确定性文本：同一份账两次导出逐字相同，改一笔必变（并带 8 位校验）。
 * ============================================================ */
'use strict';
import { numOrNull } from '../../config/num-gate.js';

export const WEEKLY_VERSION = 1;
/** 一周七天（周一起，与中文习惯一致）。 */
export const DAY_KEYS = Object.freeze(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']);
/** 星期中文名。 */
export const DAY_LABELS = Object.freeze({
    mon: '周一', tue: '周二', wed: '周三', thu: '周四', fri: '周五', sat: '周六', sun: '周日'
});
/** 与能力体检六项同源的能力名。 */
export const CAPACITY_KINDS = Object.freeze(['search', 'memory', 'image', 'voice', 'notify', 'handoff']);
/** 能力中文名（与 config/capability-health.js 的 CAPABILITY_IDS 同源，第六项是恢复交接）。 */
export const CAPACITY_LABELS = Object.freeze({
    search: '搜索', memory: '记忆', image: '图片', voice: '语音', notify: '通知', handoff: '恢复交接'
});
/** 分数域。 */
export const SCORE_MIN = 0;
export const SCORE_MAX = 100;
/** 默认目标：80 分（低于它就说明这项能力这周不稳）。 */
export const DEFAULT_TARGET = 80;
/** 周报评级门槛（按周平均分）。 */
export const GRADE_THRESHOLDS = Object.freeze({ excellent: 90, good: 75, fair: 60 });
/** 趋势的最小变化量：小于 3 分只能叫「基本持平」。 */
export const TREND_MIN = 3;

function str(v) { return String(v == null ? '' : v).trim(); }
function isDay(v) { return DAY_KEYS.indexOf(str(v)) >= 0; }
function isCapacity(v) { return CAPACITY_KINDS.indexOf(str(v)) >= 0; }
function round1(v) { return Math.round(v * 10) / 10; }
function clampScore(v) { return Math.max(SCORE_MIN, Math.min(SCORE_MAX, round1(v))); }
function hashOf(text) {
    let h = 0x811c9dc5;
    const s = String(text);
    for (let i = 0; i < s.length; i++) {
        h ^= s.charCodeAt(i);
        h = (h + ((h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24))) >>> 0;
    }
    return h.toString(16).padStart(8, '0');
}

/** 一天的一笔补录：只留认识的能力与合法分数；一天至少要有一项才留。 */
function normalizeEntry(raw) {
    const o = (raw && typeof raw === 'object') ? raw : null;
    if (!o) return null;
    const day = str(o.day);
    if (!isDay(day)) return null;
    const scores = {};
    const src = (o.scores && typeof o.scores === 'object') ? o.scores : {};
    for (const kind of CAPACITY_KINDS) {
        const v = numOrNull(src[kind]);
        if (v == null) continue;
        if (v < SCORE_MIN || v > SCORE_MAX) continue;
        scores[kind] = round1(v);
    }
    if (!Object.keys(scores).length) return null;
    return { day, scores, note: str(o.note), at: numOrNull(o.at) };
}

function normalizeDayScores(raw) {
    const out = {};
    const o = (raw && typeof raw === 'object') ? raw : {};
    for (const day of DAY_KEYS) {
        const v = numOrNull(o[day]);
        if (v == null) continue;
        out[day] = clampScore(v);
    }
    return out;
}

export function createWeeklyState(spec) {
    const o = (spec && typeof spec === 'object') ? spec : {};
    const goals = {};
    const given = (o.goals && typeof o.goals === 'object') ? o.goals : {};
    for (const kind of CAPACITY_KINDS) {
        const v = numOrNull(given[kind]);
        goals[kind] = v == null ? DEFAULT_TARGET : clampScore(v);
    }
    return {
        version: WEEKLY_VERSION,
        weekStart: str(o.weekStart),
        entries: [],
        goals,
        lastWeek: normalizeDayScores(o.lastWeek)
    };
}

export function normalizeWeeklyState(raw) {
    const o = (raw && typeof raw === 'object') ? raw : {};
    const base = createWeeklyState(o);
    const seen = new Set();
    base.entries = (Array.isArray(o.entries) ? o.entries : []).map(normalizeEntry).filter((e) => {
        if (!e) return false;
        if (seen.has(e.day)) return false; /* 一天只留第一笔，重复由 addEntry 明说 */
        seen.add(e.day);
        return true;
    }).sort((a, b) => DAY_KEYS.indexOf(a.day) - DAY_KEYS.indexOf(b.day));
    return base;
}

function entryOf(state, day) {
    return state.entries.find((e) => e.day === day) || null;
}

/** 一天的平均分：那天记了几项就除几项；没记就是 null。 */
function dayAverage(entry) {
    if (!entry) return null;
    const vals = Object.keys(entry.scores).map((k) => entry.scores[k]);
    if (!vals.length) return null;
    return round1(vals.reduce((a, b) => a + b, 0) / vals.length);
}

/** 1) 周报：七天各一行，平均只除有数据的天，覆盖率单独说。 */
export function reportOf(stateIn) {
    const state = normalizeWeeklyState(stateIn);
    const rows = DAY_KEYS.map((day) => {
        const entry = entryOf(state, day);
        const avg = dayAverage(entry);
        return {
            day,
            label: DAY_LABELS[day],
            recorded: !!entry,
            score: avg,
            items: entry ? Object.keys(entry.scores).length : 0,
            note: entry ? entry.note : '',
            text: avg == null
                ? (DAY_LABELS[day] + ' 这天没记')
                : (DAY_LABELS[day] + ' ' + String(avg) + ' 分（' + String(Object.keys(entry.scores).length) + ' 项）')
        };
    });
    const recorded = rows.filter((r) => r.recorded);
    const values = recorded.map((r) => r.score);
    const average = values.length ? round1(values.reduce((a, b) => a + b, 0) / values.length) : null;
    const best = recorded.length ? recorded.reduce((a, r) => (r.score > a.score ? r : a), recorded[0]) : null;
    const worst = recorded.length ? recorded.reduce((a, r) => (r.score < a.score ? r : a), recorded[0]) : null;
    const grade = average == null ? 'no-data'
        : (average >= GRADE_THRESHOLDS.excellent ? 'excellent'
            : (average >= GRADE_THRESHOLDS.good ? 'good'
                : (average >= GRADE_THRESHOLDS.fair ? 'fair' : 'poor')));
    return {
        rows,
        recorded: recorded.length,
        coverage: round1((recorded.length / DAY_KEYS.length) * 100),
        average,
        best: best ? { day: best.day, label: best.label, score: best.score } : null,
        worst: worst ? { day: worst.day, label: worst.label, score: worst.score } : null,
        grade,
        line: average == null
            ? '周报：这一周一天都没记（没有数据不等于 0 分）'
            : ('周报：平均 ' + String(average) + ' 分 · 记了 ' + String(recorded.length) + '/' + String(DAY_KEYS.length)
                + ' 天（覆盖 ' + String(round1((recorded.length / DAY_KEYS.length) * 100)) + '%）· 评级 ' + grade)
    };
}

/** 2) 趋势：两边都有数才判，缺一边就是 unknown。 */
export function trendOf(stateIn) {
    const state = normalizeWeeklyState(stateIn);
    const report = reportOf(state);
    const lastVals = Object.keys(state.lastWeek).map((d) => state.lastWeek[d]);
    const lastAvg = lastVals.length ? round1(lastVals.reduce((a, b) => a + b, 0) / lastVals.length) : null;
    if (report.average == null || lastAvg == null) {
        return {
            trend: 'unknown',
            thisWeek: report.average,
            lastWeek: lastAvg,
            delta: null,
            line: '趋势：' + (lastAvg == null && report.average == null
                ? '两周都没有数据，判不了'
                : (lastAvg == null ? '上周没有数据，判不了（不拿本周跟自己比）' : '本周没有数据，判不了'))
        };
    }
    const delta = round1(report.average - lastAvg);
    const trend = delta >= TREND_MIN ? 'up' : (delta <= -TREND_MIN ? 'down' : 'flat');
    return {
        trend,
        thisWeek: report.average,
        lastWeek: lastAvg,
        delta,
        line: '趋势：本周 ' + String(report.average) + ' 对上周 ' + String(lastAvg)
            + '（' + (delta > 0 ? '+' : '') + String(delta) + '）· ' + trend
    };
}

/** 3) 目标：只认六项能力，目标值 0..100。 */
export function goalsOf(stateIn) {
    const state = normalizeWeeklyState(stateIn);
    const rows = CAPACITY_KINDS.map((kind) => ({
        kind,
        label: CAPACITY_LABELS[kind],
        target: state.goals[kind],
        text: CAPACITY_LABELS[kind] + ' 目标 ' + String(state.goals[kind]) + ' 分'
    }));
    return { rows, line: '目标：' + String(rows.length) + ' 项能力各有目标（默认 ' + String(DEFAULT_TARGET) + ' 分）' };
}

export function setGoal(stateIn, kindIn, targetIn) {
    const state = normalizeWeeklyState(stateIn);
    const kind = str(kindIn);
    if (!isCapacity(kind)) return { ok: false, reason: 'bad-kind', state };
    const target = numOrNull(targetIn);
    if (target == null || target < SCORE_MIN || target > SCORE_MAX) {
        return { ok: false, reason: 'bad-target', state };
    }
    const next = normalizeWeeklyState(state);
    next.goals[kind] = clampScore(target);
    return {
        ok: true, reason: 'ok', state: next,
        receipt: { kind: 'goal', capacity: kind, target: next.goals[kind] }
    };
}

/** 4) 手工补录：一天一笔，重复要明说。 */
export function addEntry(stateIn, spec) {
    const state = normalizeWeeklyState(stateIn);
    const o = (spec && typeof spec === 'object') ? spec : {};
    const day = str(o.day);
    if (!isDay(day)) return { ok: false, reason: 'bad-day', state };
    const draft = normalizeEntry({
        day,
        scores: o.scores,
        note: o.note,
        at: o.at
    });
    if (!draft) return { ok: false, reason: 'bad-score', state };
    if (entryOf(state, day)) return { ok: false, reason: 'duplicate-day', state };
    const next = normalizeWeeklyState(state);
    next.entries = next.entries.concat([draft]).sort((a, b) => DAY_KEYS.indexOf(a.day) - DAY_KEYS.indexOf(b.day));
    return {
        ok: true, reason: 'ok', state: next,
        receipt: { kind: 'entry', day, items: Object.keys(draft.scores).length, score: dayAverage(draft) }
    };
}

export function removeEntry(stateIn, dayIn) {
    const state = normalizeWeeklyState(stateIn);
    const day = str(dayIn);
    if (!isDay(day)) return { ok: false, reason: 'bad-day', state };
    if (!entryOf(state, day)) return { ok: false, reason: 'not-found', state };
    const next = normalizeWeeklyState(state);
    next.entries = next.entries.filter((e) => e.day !== day);
    return { ok: true, reason: 'ok', state: next, receipt: { kind: 'entry-removed', day } };
}

/** 5) 达成率：每项能力对着自己的目标算，只除记过的天。 */
export function achievementOf(stateIn) {
    const state = normalizeWeeklyState(stateIn);
    const rows = CAPACITY_KINDS.map((kind) => {
        const target = state.goals[kind];
        const vals = state.entries
            .filter((e) => e.scores[kind] != null)
            .map((e) => e.scores[kind]);
        if (!vals.length) {
            return { kind, label: CAPACITY_LABELS[kind], target, average: null, rate: null, achieved: false, text: CAPACITY_LABELS[kind] + ' 这周没记，算不出达成率' };
        }
        const average = round1(vals.reduce((a, b) => a + b, 0) / vals.length);
        const rate = target <= 0 ? 100 : round1(Math.min(100, (average / target) * 100));
        const achieved = average >= target;
        return {
            kind, label: CAPACITY_LABELS[kind], target, average, rate, achieved, days: vals.length,
            text: CAPACITY_LABELS[kind] + ' 平均 ' + String(average) + ' / 目标 ' + String(target) + '（达成 ' + String(rate) + '%）'
        };
    });
    const rated = rows.filter((r) => r.rate != null);
    const overall = rated.length ? round1(rated.reduce((a, r) => a + r.rate, 0) / rated.length) : null;
    const hit = rows.filter((r) => r.achieved).length;
    return {
        rows,
        rated: rated.length,
        hit,
        overall,
        line: rated.length
            ? ('达成率：' + String(hit) + '/' + String(rated.length) + ' 项达标 · 总达成率 ' + String(overall) + '%')
            : '达成率：这一周一项都没记，算不出（不是 0%）'
    };
}

/** 6) 导出：确定性文本 + 8 位校验，同一份账两次同文。 */
export function exportOf(stateIn) {
    const state = normalizeWeeklyState(stateIn);
    const report = reportOf(state);
    const trend = trendOf(state);
    const goals = goalsOf(state);
    const ach = achievementOf(state);
    const lines = [];
    lines.push('能力体检周报 v' + String(WEEKLY_VERSION) + (state.weekStart ? (' · ' + state.weekStart) : ''));
    lines.push(report.line);
    lines.push(trend.line);
    lines.push(ach.line);
    for (const row of report.rows) lines.push('  ' + row.text + (row.note ? (' 备注：' + row.note) : ''));
    for (const row of goals.rows) lines.push('  ' + row.text);
    for (const row of ach.rows) lines.push('  ' + row.text);
    const body = lines.join('\n');
    return {
        ok: true,
        text: body + '\n校验 ' + hashOf(body),
        digest: hashOf(body),
        lines: lines.length,
        line: '导出：' + String(lines.length) + ' 行 · 校验 ' + hashOf(body)
    };
}

/** 一行总读数（能力体检页 / 导出共用）。 */
export function weeklyLine(stateIn) {
    const state = normalizeWeeklyState(stateIn);
    const report = reportOf(state);
    const trend = trendOf(state);
    const ach = achievementOf(state);
    return '周报：' + (report.average == null ? '还没记' : (String(report.average) + ' 分'))
        + ' · 覆盖 ' + String(report.recorded) + '/' + String(DAY_KEYS.length) + ' 天'
        + ' · 趋势 ' + trend.trend
        + ' · 达成率 ' + (ach.overall == null ? '算不出' : (String(ach.overall) + '%'));
}

/** 自检：六件事的最小闭环 + 六条纪律。 */
export function weeklySelfCheck() {
    const problems = [];
    if (DAY_KEYS.length !== 7) problems.push('days');
    if (CAPACITY_KINDS.length !== 6) problems.push('capacities');
    const empty = createWeeklyState();
    if (reportOf(empty).average !== null) problems.push('report-empty-average');
    if (reportOf(empty).grade !== 'no-data') problems.push('report-empty-grade');
    if (trendOf(empty).trend !== 'unknown') problems.push('trend-empty');
    if (achievementOf(empty).overall !== null) problems.push('ach-empty');
    if (!/还没记/.test(weeklyLine(empty))) problems.push('line-empty');
    /* 周报：只除有数据的天 */
    const twoDays = normalizeWeeklyState({
        entries: [
            { day: 'mon', scores: { search: 90, memory: 70 } },
            { day: 'tue', scores: { search: 70 } }
        ]
    });
    const rep = reportOf(twoDays);
    if (rep.recorded !== 2) problems.push('report-count');
    if (rep.average !== 75) problems.push('report-average');
    const cov = rep.coverage;
    if (cov !== round1((2 / 7) * 100)) problems.push('report-coverage');
    if (rep.grade !== 'good') problems.push('report-grade');
    if (rep.best.day !== 'mon' || rep.worst.day !== 'tue') problems.push('report-best-worst');
    if (reportOf(twoDays).rows[2].score !== null) problems.push('report-unrecorded-null');
    /* 趋势：缺一边 unknown */
    if (trendOf(twoDays).trend !== 'unknown') problems.push('trend-no-last');
    const withLast = normalizeWeeklyState({
        entries: [{ day: 'mon', scores: { search: 90 } }],
        lastWeek: { mon: 60, tue: 60 }
    });
    if (trendOf(withLast).trend !== 'up') problems.push('trend-up');
    if (trendOf(withLast).delta !== 30) problems.push('trend-delta');
    /* 目标 */
    if (setGoal(empty, 'ghost', 80).reason !== 'bad-kind') problems.push('goal-kind');
    if (setGoal(empty, 'search', 200).reason !== 'bad-target') problems.push('goal-target');
    if (setGoal(empty, 'search', 95).state.goals.search !== 95) problems.push('goal-set');
    if (goalsOf(empty).rows.length !== 6) problems.push('goal-count');
    /* 补录 */
    if (addEntry(empty, { day: 'noday', scores: { search: 80 } }).reason !== 'bad-day') problems.push('entry-day');
    if (addEntry(empty, { day: 'mon', scores: { search: 500 } }).reason !== 'bad-score') problems.push('entry-score');
    if (addEntry(empty, { day: 'mon', scores: {} }).reason !== 'bad-score') problems.push('entry-empty');
    const once = addEntry(empty, { day: 'mon', scores: { search: 80, ghost: 90 } });
    if (!once.ok || once.receipt.items !== 1) problems.push('entry-filter');
    if (addEntry(once.state, { day: 'mon', scores: { search: 90 } }).reason !== 'duplicate-day') problems.push('entry-dup');
    if (removeEntry(once.state, 'mon').ok !== true) problems.push('entry-remove');
    if (removeEntry(once.state, 'tue').reason !== 'not-found') problems.push('entry-remove-missing');
    /* 达成率 */
    const ach = achievementOf(normalizeWeeklyState({
        entries: [{ day: 'mon', scores: { search: 40 } }, { day: 'tue', scores: { search: 60 } }],
        goals: { search: 50 }
    }));
    const s = ach.rows.find((r) => r.kind === 'search');
    if (s.average !== 50 || s.rate !== 100 || !s.achieved) problems.push('ach-hit');
    if (ach.rows.find((r) => r.kind === 'memory').rate !== null) problems.push('ach-missing');
    /* 导出确定性 */
    const one = exportOf(twoDays);
    const again = exportOf(twoDays);
    if (one.text !== again.text) problems.push('export-stable');
    const changed = exportOf(normalizeWeeklyState({
        entries: [
            { day: 'mon', scores: { search: 90, memory: 70 } },
            { day: 'tue', scores: { search: 81 } }
        ]
    }));
    if (changed.digest === one.digest) problems.push('export-changes');
    if (!/^[0-9a-f]{8}$/.test(one.digest)) problems.push('export-digest');
    return { ok: problems.length === 0, problems, line: weeklyLine(twoDays) };
}