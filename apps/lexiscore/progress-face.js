/* ============================================================
 * apps/lexiscore/progress-face.js — R28-BO13「词条库与查询的进度」
 * ------------------------------------------------------------
 * 计划原文写的是 `lexiscore progress`。执行前勘误：`lexiscore` **不是**等级系统，
 *   它是**词法检索兜底**（tokenize 切词 → lexicalScore → selectEntries 取前 K）。
 *   它已有的三件事：收词条（`intakeEntries`）、查询（`query`）、命中分数展示（`score-face`）。
 *
 * 【真缝在哪】这三件全是**瞬时读数**：
 *   · `query()` 每次都把上一份 `_lastQuery` 覆盖掉，而 `_lastQuery` 只留内存、不落盘
 *     —— 「上次查得怎么样」重开就没有，连本次的两条查询都没法互相比；
 *   · `selectEntries` 每次从零打分，**不留任何命中痕迹** —— 哪条词条从来没被用过、
 *     哪条是常年顶梁柱，用户看不到（库在长大，但不知道长成什么样）；
 *   · 没有目标、没有达成率，也没有「加了词条之后查询质量有没有变」的对照。
 *
 * 本面把这三件事补成一条可回看的进度线。六件事：
 *   ① `markHitOf`     一次查询的命中痕迹（每条词条被**过线**命中几次、最近一次什么时候）
 *   ② `progressOf`    词条库体检（正文/标题/标签覆盖、可检索率、置顶、权重、从未过线命中的条目）
 *   ③ `trendOf`       查询质量趋势（最近若干次的最高分/过线条数/切词数，升/降/平）
 *   ④ `goalOf`+`setGoalOf`  目标与达成率（目标条目数、目标覆盖率、还差多少）
 *   ⑤ `reviewOf`      回看某一次查询的读数（含「被切成 0 个词」的那几次为什么不算）
 *   ⑥ `exportTextOf` + `serializeProgress`/`parseProgress`  导出可留存文本与存档归一
 *
 * 六条纪律：
 *   1. **空查询不算一次进度**：`text.trim() === ''` 的查询不写痕迹、不进趋势 ——
 *      否则趋势会被误触按钮刷满，读出来的全是噪声。
 *   2. **裁掉必须报出来**：趋势与命中痕迹都有上限，裁掉的条数累加进 `dropped`，
 *      与既有 `_log` 同一个口径（静默截断是本仓明令禁止的形态）。
 *   3. **归一化必须幂等**：`normalizeProgress` 跑两遍结果一致（R28-BO12 的教训）。
 *   4. **归一化的 `dropped` 不能被自身清零**：读入旧值累加，不许每遍重算。
 *   5. **置顶进榜不等于命中**：置顶条目对**每一次**查询都进榜，把它算成命中会把
 *      「命中次数」偷换成「查过几次」。故命中只记**分数过线**的行，置顶但未过线的
 *      单独计 `pinOnly`；「从未命中」的条目哪怕常驻榜首也照样算没被用过。
 *   6. **方向只说升/降/平**：有效样本不足（< 2 次）时明说「还比不了」，
 *      不拿 0 当基准、不编造提升百分比；且只描述最近两次，不当成库的整体证明。
 *
 * 诚实边界：本面只读 `rows` 与 `entries`，**不重算分数**（线取自 `score-face.floorOf`，
 *   与内核同一公式）、不写 storage、不取墙钟（`at` 由调用方给）。它证明的是
 *   「留痕与换算成对」，不证明用户真会设目标、也不证明真机上查询质量会因此变好。
 * ============================================================ */
'use strict';
import {
    numOrNull, toStr, listOf, isPlain,
} from './lexiscore-data.js';
/* 线口径不写第二份：与内核 `max(LS_FLOOR, threshold * 0.45)` 同一实现。 */
import { floorOf } from './score-face.js';
export const PROGRESS_VERSION = 1;
/* 命中痕迹表上限：裁掉的是**最久没被命中**的 id，它们会退回「从未命中」 —— 这是上限的代价。 */
export const HIT_MAX = 300;
export const TREND_MAX = 60;
export const TREND_KEEP = 8;
export const GOAL_ENTRY_MAX = 10000;
const fmt3 = function (n) {
    const v = numOrNull(n);
    if (v === null) return '读不到';
    return (Math.round(v * 1000) / 1000).toFixed(3);
};
/** 空进度。 */
export function createProgressState() {
    return {
        version: PROGRESS_VERSION,
        hits: {},
        trend: [],
        goal: { entries: null, coverage: null },
        dropped: 0,
    };
}
function goalNum(v) {
    const n = numOrNull(v);
    if (n === null || n <= 0) return null;
    return Math.min(GOAL_ENTRY_MAX, Math.floor(n));
}
function goalPct(v) {
    const n = numOrNull(v);
    if (n === null || n <= 0) return null;
    return Math.min(1, n > 1 ? n / 100 : n);
}
function normalizeTrendRow(t) {
    if (!isPlain(t)) return null;
    const at = numOrNull(t.at);
    const text = toStr(t.text);
    if (at === null && !text) return null;
    const tokens = numOrNull(t.tokens);
    const hits = numOrNull(t.hits);
    const best = numOrNull(t.best);
    const pinOnly = numOrNull(t.pinOnly);
    return {
        at: at === null ? 0 : at,
        text: text,
        tokens: tokens === null ? null : Math.max(0, Math.floor(tokens)),
        hits: hits === null ? 0 : Math.max(0, Math.floor(hits)),
        best: best === null ? null : best,
        pinOnly: pinOnly === null ? 0 : Math.max(0, Math.floor(pinOnly)),
        zeroToken: t.zeroToken === true,
    };
}
/* 上限截断：**只在这里报 dropped**，且返回新对象（不动入参）。 */
function capState(st) {
    const out = {
        version: PROGRESS_VERSION,
        hits: {},
        trend: st.trend.slice(),
        goal: { entries: st.goal.entries, coverage: st.goal.coverage },
        dropped: st.dropped,
    };
    const keys = Object.keys(st.hits);
    for (const k of keys) out.hits[k] = { n: st.hits[k].n, lastAt: st.hits[k].lastAt };
    if (out.trend.length > TREND_MAX) {
        out.dropped += out.trend.length - TREND_MAX;
        out.trend = out.trend.slice(0, TREND_MAX);
    }
    const ids = Object.keys(out.hits);
    if (ids.length > HIT_MAX) {
        ids.sort(function (a, b) { return (out.hits[a].lastAt || 0) - (out.hits[b].lastAt || 0); });
        const cut = ids.length - HIT_MAX;
        for (let i = 0; i < cut; i++) delete out.hits[ids[i]];
        out.dropped += cut;
    }
    return out;
}
/**
 * 归一到可持久形态。**幂等**：跑两遍结果一致；旧 `dropped` 原样带上再累加（不清零）。
 * @param {*} raw 存档（对象 / 归一结果 / 坏值）
 */
export function normalizeProgress(raw) {
    const st = createProgressState();
    if (!isPlain(raw)) return st;
    const d = numOrNull(raw.dropped);
    st.dropped = (d !== null && d > 0) ? Math.floor(d) : 0;
    const hits = isPlain(raw.hits) ? raw.hits : {};
    for (const key of Object.keys(hits)) {
        const h = hits[key];
        const n = numOrNull(isPlain(h) ? h.n : h);
        if (n === null || n <= 0) continue;
        const lastAt = numOrNull(isPlain(h) ? h.lastAt : null);
        st.hits[key] = { n: Math.floor(n), lastAt: lastAt === null ? 0 : lastAt };
    }
    for (const t of listOf(raw.trend)) {
        const row = normalizeTrendRow(t);
        if (row) st.trend.push(row);
    }
    const g = isPlain(raw.goal) ? raw.goal : {};
    st.goal.entries = goalNum(g.entries);
    st.goal.coverage = goalPct(g.coverage);
    return capState(st);
}
/**
 * 记一次查询的命中痕迹。**空查询不算一次进度**（纪律 1）。
 * @param {object} state
 * @param {{text?:string, tokens?:number, rows?:Array, at?:number, threshold?:number}} input
 *        `rows` 可传 `selectEntries` 原样输出（`{entry, score, pinned}`），
 *        也可传 `score-face` 的展示行（带 `aboveFloor` / `byPinOnly`）。
 * @returns {{state:object, recorded:boolean, why:string, row:object|null, droppedAdded:number, line:string}}
 */
export function markHitOf(state, input) {
    const st = normalizeProgress(state);
    const o = isPlain(input) ? input : {};
    const text = toStr(o.text);
    if (!text.trim()) {
        return {
            state: st, recorded: false, why: 'empty_query', row: null, droppedAdded: 0,
            line: '空查询不记进度：没写词就没有可比的东西（也不该占掉趋势里的一个点）。',
        };
    }
    const tokens = numOrNull(o.tokens);
    const at = numOrNull(o.at);
    const floor = floorOf(o.threshold);
    const zeroToken = (tokens === 0);
    const rows = listOf(o.rows);
    let hitCount = 0;
    let best = null;
    let pinOnly = 0;
    if (!zeroToken) {
        for (const row of rows) {
            const r = isPlain(row) ? row : {};
            const e = isPlain(r.entry) ? r.entry : {};
            const id = toStr(r.id) || toStr(e.id);
            const score = numOrNull(r.score);
            const pinned = r.pinned === true;
            const above = (r.aboveFloor === true) ? true
                : (r.aboveFloor === false ? false : (score !== null && score >= floor));
            const byPin = (r.byPinOnly === true) || (pinned && above === false);
            if (byPin) { pinOnly += 1; continue; }
            if (!above) continue;
            hitCount += 1;
            if (score !== null && (best === null || score > best)) best = score;
            if (id) {
                const prev = st.hits[id];
                st.hits[id] = { n: (prev ? prev.n : 0) + 1, lastAt: (at === null ? 0 : at) };
            }
        }
    }
    const row = {
        at: at === null ? 0 : at,
        text: text,
        tokens: tokens,
        /* 0 词查询没参与打分：它的 hits/best 一律归零，免得把「查不了」读成「一条没中」。 */
        hits: zeroToken ? 0 : hitCount,
        best: zeroToken ? null : best,
        pinOnly: zeroToken ? 0 : pinOnly,
        zeroToken: zeroToken,
    };
    const next = capState({
        version: PROGRESS_VERSION,
        hits: st.hits,
        trend: [row].concat(st.trend),
        goal: st.goal,
        dropped: st.dropped,
    });
    const line = zeroToken
        ? ('这次查询被切成 0 个词（单字不进检索）：记一笔「问过」，但不算命中，也不进分数比较。')
        : ('记下这次查询：过线 ' + String(row.hits) + ' 条 · 最高 ' + fmt3(row.best)
            + (pinOnly ? (' · 置顶未过线 ' + String(pinOnly) + ' 条（不计命中）') : ''));
    return {
        state: next, recorded: true, why: '', row: row,
        droppedAdded: next.dropped - st.dropped, line: line,
    };
}
/**
 * 词条库体检。三态：`empty`（库空）/ `ok`（有词条）。
 * 「没命中过」数的是**从未被过线命中**的条目（纪律 5）。
 */
export function progressOf(state, entries) {
    const st = normalizeProgress(state);
    const list = listOf(entries);
    const total = list.length;
    let withText = 0;
    let withTitle = 0;
    let withTags = 0;
    let pinned = 0;
    let weighted = 0;
    let searchable = 0;
    let used = 0;
    let dead = 0;
    const deadTitles = [];
    for (let i = 0; i < list.length; i++) {
        const e = isPlain(list[i]) ? list[i] : {};
        const text = toStr(e.text);
        const title = toStr(e.title);
        const tags = listOf(e.tags).map(toStr).filter(Boolean);
        if (text) withText += 1;
        if (title) withTitle += 1;
        if (tags.length) withTags += 1;
        if (e.pinned === true) pinned += 1;
        const w = numOrNull(e.weight);
        if (w !== null && w !== 1) weighted += 1;
        const canFind = !!(text || title || tags.length);
        if (canFind) searchable += 1;
        const id = toStr(e.id) || ('#' + String(i + 1));
        const hit = st.hits[id];
        if (hit && hit.n > 0) { used += 1; continue; }
        dead += 1;
        if (deadTitles.length < 5) {
            const label = title || (text.length > 16 ? (text.slice(0, 16) + '…') : text) || id;
            deadTitles.push(label);
        }
    }
    const base = {
        total: total, withText: withText, withTitle: withTitle, withTags: withTags,
        searchable: searchable, pinned: pinned, weighted: weighted,
        used: used, dead: dead, deadTitles: deadTitles,
        hitRows: Object.keys(st.hits).length, dropped: st.dropped,
        coverage: total ? (Math.round((searchable / total) * 1000) / 1000) : null,
    };
    if (total === 0) {
        return Object.assign(base, {
            state: 'empty',
            line: '词条库是空的：0 条，谈不上覆盖率。',
            summary: '空库 ≠ 全是死词条：前者是「还没收」，后者是「收了没用上」。',
        });
    }
    const pct = Math.round((searchable / total) * 100);
    const line = '词条 ' + String(total) + ' · 可检索 ' + String(searchable) + '（' + String(pct) + '%）'
        + ' · 用过 ' + String(used) + ' · 没命中过 ' + String(dead)
        + (pinned ? (' · 置顶 ' + String(pinned)) : '');
    let summary;
    if (st.trend.length === 0) {
        summary = '还没查过（这是「没问」，不是「问了都没中」）：下面「没命中过」的 ' + String(dead)
            + ' 条只是还没被任何一次查询验证过。';
    } else if (dead === total) {
        summary = '没有一条被过线命中过：查过的词都没对上。要么词条写得太短，要么查询词和正文用词'
            + '不是一套 —— 词法检索只认字面对上，不认近义。';
    } else if (dead > 0) {
        summary = '有 ' + String(dead) + ' 条从来没被过线命中过。注意：置顶条目每次都进榜，'
            + '「出现在结果里」不等于「命中」—— 这里算的是**分数过线**的次数。';
    } else {
        summary = '所有条目都至少被过线命中过一次。';
    }
    return Object.assign(base, { state: 'ok', line: line, summary: summary });
}
/** 查询质量趋势。三态：`unknown`（没查过）/ `single`（只有 1 次有效，比不了）/ `ok`。 */
export function trendOf(state, opts) {
    const st = normalizeProgress(state);
    const o = isPlain(opts) ? opts : {};
    const keepN = numOrNull(o.keep);
    const keep = (keepN !== null && keepN > 0) ? Math.min(TREND_MAX, Math.floor(keepN)) : TREND_KEEP;
    const rows = st.trend.slice(0, keep).map(function (t, i) {
        return {
            index: i + 1, at: t.at, text: t.text, tokens: t.tokens,
            hits: t.hits, best: t.best, bestText: fmt3(t.best),
            pinOnly: t.pinOnly, zeroToken: t.zeroToken,
            counted: !t.zeroToken && t.best !== null,
        };
    });
    const valid = st.trend.filter(function (t) { return !t.zeroToken && t.best !== null; });
    if (!st.trend.length) {
        return {
            state: 'unknown', rows: rows, direction: '', delta: null, deltaText: '',
            valid: 0, skipped: 0,
            line: '还没有查询记录：没查过 ≠ 每次都 0 分。',
            summary: '趋势至少要两次查询才能比；现在一次都没有。',
        };
    }
    const skipped = st.trend.length - valid.length;
    if (valid.length < 2) {
        return {
            state: 'single', rows: rows, direction: '', delta: null, deltaText: '',
            valid: valid.length, skipped: skipped,
            line: '有效查询 ' + String(valid.length) + ' 次：还比不了升降'
                + (skipped ? ('（另有 ' + String(skipped) + ' 次被切成 0 个词，不计入）') : '') + '。',
            summary: '一次读数只是一个点，不是一条线。再查一次才有方向可说。',
        };
    }
    const last = valid[0];
    const prev = valid[1];
    const delta = Math.round((last.best - prev.best) * 1000) / 1000;
    const direction = delta > 0 ? 'up' : (delta < 0 ? 'down' : 'flat');
    const word = direction === 'up' ? '升' : (direction === 'down' ? '降' : '平');
    const line = '有效 ' + String(valid.length) + ' 次 · 最高分 ' + fmt3(prev.best) + ' 到 ' + fmt3(last.best)
        + '（' + word + '）' + (skipped ? (' · 跳过 ' + String(skipped) + ' 次 0 词查询') : '');
    const summary = (direction === 'flat')
        ? '最近两次最高分一样：这不等于「词条库没变化」，只能说这两次查询的天花板一致 —— 查询文本不同，分数不可横向比。'
        : ('方向只描述最近两次查询的最高分，**不是**词条库整体变好/变坏的证明：'
            + '这两次查的可能根本不是同一批词。要看库的成长，配合上面的覆盖率与「没命中过」一起读。');
    return {
        state: 'ok', rows: rows, direction: direction, delta: delta,
        deltaText: (delta > 0 ? '+' : '') + String(delta),
        valid: valid.length, skipped: skipped, line: line, summary: summary,
    };
}
/**
 * 目标与达成率。三态：`nogoal`（没设）/ `ok`（未达成）/ `done`（已达成）。
 * @param {object} state
 * @param {object} snapshot `progressOf` 的输出（取 `total` / `coverage`）
 */
export function goalOf(state, snapshot) {
    const st = normalizeProgress(state);
    const snap = isPlain(snapshot) ? snapshot : {};
    const gE = st.goal.entries;
    const gC = st.goal.coverage;
    const total = numOrNull(snap.total);
    const cov = numOrNull(snap.coverage);
    if (gE === null && gC === null) {
        return {
            state: 'nogoal', reached: false, parts: [],
            line: '还没有设目标：没设 ≠ 已达成。',
            summary: '设一个条目数或覆盖率目标，才能读「还差多少」。',
        };
    }
    const parts = [];
    let reached = true;
    if (gE !== null) {
        const t = (total === null) ? 0 : total;
        const ratio = Math.min(1, t / gE);
        const gap = Math.max(0, gE - t);
        reached = reached && (gap === 0);
        parts.push('条目 ' + String(t) + '/' + String(gE) + '（' + String(Math.round(ratio * 100)) + '%'
            + (gap ? ('，还差 ' + String(gap)) : '，已到') + '）');
    }
    if (gC !== null) {
        const c = (cov === null) ? 0 : cov;
        const ratio = Math.min(1, c / gC);
        const gapPt = Math.max(0, Math.round((gC - c) * 1000) / 10);
        reached = reached && (gapPt === 0);
        parts.push('覆盖率 ' + String(Math.round(c * 100)) + '%/' + String(Math.round(gC * 100)) + '%（'
            + String(Math.round(ratio * 100)) + '%'
            + (gapPt ? ('，还差 ' + String(gapPt) + ' 个点') : '，已到') + '）');
    }
    return {
        state: reached ? 'done' : 'ok',
        reached: reached,
        parts: parts,
        line: (reached ? '目标已达成：' : '目标未达成：') + parts.join(' · '),
        summary: reached
            ? '达成按「当前读数 vs 目标」算，不含「能不能保持」—— 删词条会让它掉回去。'
            : '达成率是当前读数直接除目标，不看历史峰值；退步了也如实掉下来。',
    };
}
/** 设目标。0、负数、空都不是目标（不设 ≠ 设成 0）。 */
export function setGoalOf(state, goal) {
    const st = normalizeProgress(state);
    const g = isPlain(goal) ? goal : {};
    const entries = goalNum(g.entries);
    const coverage = goalPct(g.coverage);
    if (entries === null && coverage === null) {
        return {
            ok: false, why: 'bad_goal', state: st,
            line: '目标要一个正数：0、负数、空都不是目标（不设 ≠ 设成 0）。',
        };
    }
    const next = capState({
        version: PROGRESS_VERSION,
        hits: st.hits,
        trend: st.trend,
        goal: {
            entries: entries === null ? st.goal.entries : entries,
            coverage: coverage === null ? st.goal.coverage : coverage,
        },
        dropped: st.dropped,
    });
    return { ok: true, why: '', state: next, line: '目标已记下。' };
}
/** 回看第 `index` 次查询（1 = 最近）。 */
export function reviewOf(state, index) {
    const st = normalizeProgress(state);
    const n = st.trend.length;
    if (!n) return { ok: false, why: 'no_record', count: 0, line: '还没有可回看的查询。' };
    const i = numOrNull(index);
    const k = (i === null || i < 1) ? 1 : Math.floor(i);
    if (k > n) {
        return {
            ok: false, why: 'out_of_range', count: n,
            line: '最多只有 ' + String(n) + ' 次查询，第 ' + String(k) + ' 次不存在。',
        };
    }
    const t = st.trend[k - 1];
    let line = '第 ' + String(k) + '/' + String(n) + ' 次 · ' + (t.text || '(空查询)');
    let summary;
    if (t.zeroToken) {
        line += ' · 切词 0';
        summary = '这次查询被切成 0 个词（单字不进检索），没有参与打分 —— 它出现在这里只证明「问过」，不证明「没中」。';
    } else {
        line += ' · 切词 ' + String(t.tokens === null ? 0 : t.tokens) + ' · 过线 ' + String(t.hits) + ' 条'
            + ' · 最高 ' + fmt3(t.best);
        if (t.pinOnly > 0) line += ' · 置顶未过线 ' + String(t.pinOnly);
        summary = '「过线」是分数达到内核宽容线的条数；置顶但未过线的不计入 —— 它们排在前面不等于更相关。';
    }
    return {
        ok: true, why: '', count: n, index: k, at: t.at, text: t.text, tokens: t.tokens,
        hits: t.hits, best: t.best, bestText: fmt3(t.best), pinOnly: t.pinOnly,
        zeroToken: t.zeroToken, line: line, summary: summary,
    };
}
/** 可留存文本（导出给用户看/存档）。 */
export function exportTextOf(state, entries) {
    const st = normalizeProgress(state);
    const ov = progressOf(st, entries);
    const tr = trendOf(st);
    const gl = goalOf(st, ov);
    const lines = [];
    lines.push('【词法评分案头 · 进度】');
    lines.push(ov.line);
    lines.push(tr.line);
    lines.push(gl.line);
    if (ov.deadTitles && ov.deadTitles.length) lines.push('没命中过：' + ov.deadTitles.join(' / '));
    if (st.dropped > 0) {
        lines.push('已裁掉 ' + String(st.dropped) + ' 条痕迹（上限：趋势 ' + String(TREND_MAX) + ' 条 / 命中 ' + String(HIT_MAX) + ' 条）');
    }
    return lines.join('\n');
}
/** 落盘形态：稳定键序，便于比对与迁移。 */
export function serializeProgress(state) {
    const st = normalizeProgress(state);
    return JSON.stringify({
        version: PROGRESS_VERSION,
        hits: st.hits,
        trend: st.trend,
        goal: st.goal,
        dropped: st.dropped,
    });
}
/**
 * 读档。**坏档不与空档同形**：`bad: true` 说「读不成形」，
 * 空串说「没存过」（`bad: false`）。
 */
export function parseProgress(raw) {
    let obj = raw;
    if (typeof raw === 'string') {
        const s = raw.trim();
        if (!s) return { ok: false, why: 'empty', state: createProgressState(), bad: false };
        try { obj = JSON.parse(s); }
        catch (e) { return { ok: false, why: 'bad_json', state: createProgressState(), bad: true }; }
    }
    if (!isPlain(obj)) return { ok: false, why: 'bad_shape', state: createProgressState(), bad: true };
    return { ok: true, why: '', state: normalizeProgress(obj), bad: false };
}
/** 面自检（构造期与测试都跑这一份）。 */
export function progressSelfCheck() {
    const problems = [];
    const rowsOf = function (score, pinned) {
        return [{ id: 'a', score: score, pinned: pinned === true, entry: { id: 'a', text: '甲条目' } }];
    };
    const st0 = createProgressState();
    /* 纪律 1：空查询不记 */
    const r0 = markHitOf(st0, { text: '   ', tokens: 0, rows: rowsOf(0.9, false), at: 1 });
    if (r0.recorded !== false) problems.push('empty-query');
    if (r0.state.trend.length !== 0) problems.push('empty-query-trend');
    /* 纪律 5：置顶未过线不算命中 */
    const r1 = markHitOf(st0, { text: '甲条', tokens: 1, rows: rowsOf(0.05, true), at: 10 });
    if (!r1.recorded) problems.push('pin-record');
    if (r1.state.hits.a) problems.push('pin-counted');
    if (r1.state.trend[0].pinOnly !== 1) problems.push('pin-only');
    if (r1.state.trend[0].hits !== 0) problems.push('pin-hits');
    /* 过线命中才记 */
    const r2 = markHitOf(st0, { text: '甲条', tokens: 1, rows: rowsOf(0.9, false), at: 20 });
    if (!r2.state.hits.a || r2.state.hits.a.n !== 1) problems.push('hit-count');
    /* 0 词查询：记一笔但不算命中、best 归零 */
    const r3 = markHitOf(st0, { text: '伞', tokens: 0, rows: rowsOf(1, true), at: 30 });
    if (r3.state.trend[0].best !== null) problems.push('zero-best');
    if (r3.state.trend[0].hits !== 0) problems.push('zero-hits');
    /* 纪律 3：幂等 */
    const once = normalizeProgress(r2.state);
    const twice = normalizeProgress(once);
    if (JSON.stringify(once) !== JSON.stringify(twice)) problems.push('idempotent');
    /* 纪律 4：dropped 不被清零 */
    if (normalizeProgress({ dropped: 7 }).dropped !== 7) problems.push('dropped-keep');
    /* 纪律 2：裁掉要报 */
    const many = createProgressState();
    for (let i = 0; i < TREND_MAX + 3; i++) {
        many.trend.push({
            at: i, text: '第' + String(i) + '次', tokens: 1, hits: 1,
            best: 0.5, pinOnly: 0, zeroToken: false,
        });
    }
    const capped = normalizeProgress(many);
    if (capped.trend.length !== TREND_MAX) problems.push('trim-len');
    if (capped.dropped !== 3) problems.push('trim-report');
    /* 体检：一条命中、一条没命中 */
    const entries = [
        { id: 'a', text: '甲条目', title: '', tags: [] },
        { id: 'b', text: '乙条目', title: '', tags: [] },
    ];
    const ov = progressOf(r2.state, entries);
    if (ov.state !== 'ok' || ov.dead !== 1 || ov.used !== 1) problems.push('progress-dead');
    if (ov.deadTitles[0] !== '乙条目') problems.push('dead-title');
    if (progressOf(st0, []).state !== 'empty') problems.push('progress-empty');
    /* 趋势：单点比不了，两点能说方向 */
    if (trendOf(st0).state !== 'unknown') problems.push('trend-unknown');
    if (trendOf(r2.state).state !== 'single') problems.push('trend-single');
    const two = markHitOf(r2.state, { text: '甲条', tokens: 1, rows: rowsOf(0.7, false), at: 40 });
    const tr = trendOf(two.state);
    if (tr.state !== 'ok' || tr.direction !== 'down') problems.push('trend-direction');
    /* 目标：没设 / 设了 / 达成 */
    if (goalOf(st0, ov).state !== 'nogoal') problems.push('goal-nogoal');
    if (setGoalOf(st0, { entries: 0 }).ok !== false) problems.push('goal-zero');
    const gs = setGoalOf(st0, { entries: 2 }).state;
    if (goalOf(gs, ov).state !== 'done') problems.push('goal-done');
    if (goalOf(gs, progressOf(st0, [entries[0]])).state !== 'ok') problems.push('goal-gap');
    /* 回看 */
    if (reviewOf(st0, 1).ok !== false) problems.push('review-none');
    if (reviewOf(two.state, 9).ok !== false) problems.push('review-range');
    if (reviewOf(two.state, 1).hits !== 1) problems.push('review-latest');
    /* 导出与读档 */
    if (exportTextOf(two.state, entries).indexOf('进度') < 0) problems.push('export-text');
    if (parseProgress('{oops').bad !== true) problems.push('parse-bad');
    if (parseProgress('').bad !== false) problems.push('parse-empty');
    const round = parseProgress(serializeProgress(two.state));
    if (JSON.stringify(round.state) !== JSON.stringify(normalizeProgress(two.state))) problems.push('roundtrip');
    const line = '进度：命中 ' + String(ov.hitRows) + ' 条 · 趋势 ' + String(two.state.trend.length)
        + ' 次 · 没命中过 ' + String(ov.dead) + ' 条';
    return { ok: problems.length === 0, problems: problems, line: line };
}
