/* ========================================================
 * todo-task-board.js — [P4-12 · 待办与任务] 「今天要做什么」的纯判据内核
 * --------------------------------------------------------
 * 【修前实测（本仓真实处境）】
 *   `apps/taskentry`（任务入口）是全仓唯一把「所有 App 入口」摆在一处的地方，
 *   但实测它只有三样东西：入口卡表、收藏、以及 v4.00.0 加的「生成任务」段
 *   （`taskentry-view.js:_media`，读 `VirtualPhone.mediaTasks`）。
 *   在 `apps/taskentry/` 全目录 grep「待办」零命中 —— 也就是说：
 *   用户点开「任务入口」，能看到 82 个 App 的目录，**看不到「我今天还有什么没做」**。
 *   而这件事的真源其实都在场：
 *     · 日程 / 约定 / 纪念日 / 周期预警 → `config/schedule-bridge.js` 归一出的
 *       `advice.rows`，每行带 `dayKey` / `timeBasis(story|real)` / `certainty(fact|prediction)`，
 *       由 `index.js` 每轮挂成 `window.VirtualPhone._scheduleAdviceCache`；
 *     · 打卡未完成项 → `apps/punchcard` 的 `punchcard_cards`（每张卡一天，`items[].done`）。
 *   缺的不是数据，是把这两源按**今天**分栏的那一层。
 *
 * 【本模块只做三件事】
 *   ① **收**：把两源的待办行收成同一形状（source / label / title / dayKey / bucket / why）；
 *   ② **分栏**：`overdue` / `today` / `later` / `undated` 四栏（不合并 —— 「逾期」与「之后」
 *      在处置上是相反的两件事，混成一栏等于把「已经欠了」写成「还没到」）；
 *   ③ **归因**：哪一源没读到、哪一行判不了日期，逐条写进 `why`，并让总述**不许给绿灯**。
 *
 * 【不做什么】
 *   · 不读时钟：今天的日键由调用方给（`today.storyDay` / `today.realDay`）；
 *   · 不读存储、不取数：两源输入全部由调用方取好传进来（与 `config/action-center.js` 同一分工）；
 *   · 不重判「什么算完成」：打卡的 `done` 由 punchcard 自己判，本层只按它分栏。
 *
 * 【四条口径纪律（每条都有判据钉住）】
 *   · **读不到 ≠ 空**：源缺席记 `no-*` 归因；两源都缺席是 `no-sources`（≠ `empty`）。
 *   · **不猜日基**：`timeBasis` 不是 story/real ⇒ 该行进「时间不详」并写 `no-basis`，
 *     **不拿现实日去套剧情日**（两条时间轴混用是本仓反复治过的错）。
 *   · **今天的日键读不到 ⇒ 一行都不判**：进「时间不详」并写 `no-today`，
 *     不把「不知道今天几号」当成「今天没有待办」。
 *   · **截断只影响显示**：每栏最多 `rowsPerBucket` 行，未列出的总数在 `hidden` 里如实报，
 *     全量计数 `counts` 不因截断而变。
 * ======================================================== */
'use strict';

/** 两源标识（判据按此表逐词核）。 */
export const TASK_BOARD_SOURCES = Object.freeze({ AGENDA: 'agenda', PUNCH: 'punch' });

/** 四栏（顺序即展示顺序：逾期在最前，因为它的处置最急）。 */
export const TASK_BOARD_BUCKETS = Object.freeze({
    OVERDUE: 'overdue',
    TODAY: 'today',
    LATER: 'later',
    UNDATED: 'undated'
});

/** 板的三态：两源都没读到 / 读到了但零条 / 有行。 */
export const TASK_BOARD_STATES = Object.freeze({
    NO_SOURCES: 'no-sources',
    EMPTY: 'empty',
    READY: 'ready'
});

/** 归因词表（两源分开：日程读不到 ≠ 打卡读不到）。 */
export const TASK_BOARD_WHY = Object.freeze({
    OK: 'ok',
    NO_ADVICE: 'no-advice',
    BAD_ADVICE: 'bad-advice',
    NO_PUNCH: 'no-punch',
    BAD_PUNCH: 'bad-punch',
    NO_BASIS: 'no-basis',
    NO_TODAY: 'no-today',
    NO_DAY: 'no-day'
});

export const TASK_BOARD_LIMITS = Object.freeze({ rowsPerBucket: 4, titleChars: 14 });

const BUCKET_ORDER = ['overdue', 'today', 'later', 'undated'];

const BUCKET_LABELS = Object.freeze({ overdue: '已逾期', today: '今天', later: '之后', undated: '时间不详' });

const SOURCE_LABELS = Object.freeze({ agenda: '日程', punch: '打卡' });

const WHY_TEXT = Object.freeze({
    'no-advice': '日程面没读到',
    'bad-advice': '日程面形状不可用',
    'no-punch': '打卡面没读到',
    'bad-punch': '打卡面形状不可用',
    'no-basis': '时间基不明',
    'no-today': '今天的日键读不到',
    'no-day': '这条没有日期'
});

function strOf(v) {
    return String(v == null ? '' : v).trim();
}

function listOf(v) {
    return Array.isArray(v) ? v : [];
}

/** 标题裁剪：只影响显示（`titleChars` 之外的部分用省略号），不影响任何计数。 */
function clipTitle(v) {
    const s = strOf(v).replace(/\s+/g, ' ');
    const n = TASK_BOARD_LIMITS.titleChars;
    return s.length > n ? s.slice(0, n - 1) + '…' : s;
}

/**
 * 一行落在哪一栏：**日键不可判就不猜** —— 返回 `undated` + 原因，绝不默认塞进今天。
 *   日键是 `YYYY-MM-DD` 定长串，字典序即日序（无需转日期对象，也就不碰时区）。
 */
function bucketOf(day, today) {
    if (!today) return { bucket: 'undated', why: 'no-today' };
    if (!day) return { bucket: 'undated', why: 'no-day' };
    if (day < today) return { bucket: 'overdue', why: '' };
    if (day === today) return { bucket: 'today', why: '' };
    return { bucket: 'later', why: '' };
}

/** 日程源：`advice.rows` 逐行收；行内 `timeBasis` 决定用哪一根日轴。 */
function collectAgenda(agenda, days, out) {
    if (!agenda || typeof agenda !== 'object') return TASK_BOARD_WHY.NO_ADVICE;
    if (!Array.isArray(agenda.rows)) return TASK_BOARD_WHY.BAD_ADVICE;
    for (const r of agenda.rows) {
        if (!r || typeof r !== 'object') continue;
        const basis = strOf(r.timeBasis);
        const day = strOf(r.dayKey);
        const label = strOf(r.label);
        const title = clipTitle(r.title || r.label || '未具名日程');
        let bucket = '';
        let why = '';
        if (basis !== 'story' && basis !== 'real') {
            bucket = 'undated';
            why = 'no-basis';
        } else {
            const b = bucketOf(day, days[basis]);
            bucket = b.bucket;
            why = b.why;
        }
        out.push({
            id: strOf(r.idemKey) || (label + '|' + day + '|' + title),
            source: 'agenda',
            sourceText: SOURCE_LABELS.agenda,
            label: label,
            title: title,
            dayKey: day,
            basis: basis,
            certainty: strOf(r.certainty),
            bucket: bucket,
            why: why,
            whyText: (WHY_TEXT[why] || why)
        });
    }
    return TASK_BOARD_WHY.OK;
}

/** 打卡源：`punchcard_cards` 逐卡逐项收；已完成（`done === true`）的不是待办，不收。 */
function collectPunch(punch, days, out) {
    if (punch == null) return TASK_BOARD_WHY.NO_PUNCH;
    if (!Array.isArray(punch)) return TASK_BOARD_WHY.BAD_PUNCH;
    for (const c of punch) {
        if (!c || typeof c !== 'object') continue;
        const day = strOf(c.date);
        const b = bucketOf(day, days.real);
        for (const it of listOf(c.items)) {
            if (!it || typeof it !== 'object') continue;
            if (it.done === true) continue;
            out.push({
                id: strOf(it.id) || (day + '|' + strOf(it.title)),
                source: 'punch',
                sourceText: SOURCE_LABELS.punch,
                label: '',
                title: clipTitle(it.title || '未具名打卡项'),
                dayKey: day,
                basis: 'real',
                certainty: 'fact',
                bucket: b.bucket,
                why: b.why,
                whyText: (WHY_TEXT[b.why] || b.why)
            });
        }
    }
    return TASK_BOARD_WHY.OK;
}

/**
 * 「待办与任务」板。
 * @param {object} input `{ agenda, punch, today:{storyDay, realDay} }` —— 三者都由调用方取好。
 * @returns {object} 板：`{state, why, buckets, counts, hidden, labels, line}`。
 */
export function todoTaskBoard(input = {}) {
    const src = (input && typeof input === 'object') ? input : {};
    const t = (src.today && typeof src.today === 'object') ? src.today : {};
    const days = { story: strOf(t.storyDay), real: strOf(t.realDay) };

    const rows = [];
    const why = { agenda: '', punch: '' };
    why.agenda = collectAgenda(src.agenda, days, rows);
    why.punch = collectPunch(src.punch, days, rows);

    const buckets = { overdue: [], today: [], later: [], undated: [] };
    for (const row of rows) {
        if (buckets[row.bucket]) buckets[row.bucket].push(row);
    }
    /* 有日期的三栏按日键升序（同日保持原序）；「时间不详」保持原序 —— 它没有可排的键。 */
    for (const k of ['overdue', 'today', 'later']) {
        buckets[k].sort((a, b) => (a.dayKey < b.dayKey ? -1 : (a.dayKey > b.dayKey ? 1 : 0)));
    }

    const counts = {
        overdue: buckets.overdue.length,
        today: buckets.today.length,
        later: buckets.later.length,
        undated: buckets.undated.length,
        total: rows.length
    };

    let hidden = 0;
    const shown = { overdue: [], today: [], later: [], undated: [] };
    for (const k of BUCKET_ORDER) {
        const list = buckets[k];
        const cap = TASK_BOARD_LIMITS.rowsPerBucket;
        shown[k] = list.slice(0, cap);
        hidden += Math.max(0, list.length - cap);
    }

    const readAny = why.agenda === TASK_BOARD_WHY.OK || why.punch === TASK_BOARD_WHY.OK;
    const state = !readAny
        ? TASK_BOARD_STATES.NO_SOURCES
        : (counts.total ? TASK_BOARD_STATES.READY : TASK_BOARD_STATES.EMPTY);

    const board = {
        state: state,
        why: why,
        whyText: {
            agenda: why.agenda === TASK_BOARD_WHY.OK ? '' : (WHY_TEXT[why.agenda] || why.agenda),
            punch: why.punch === TASK_BOARD_WHY.OK ? '' : (WHY_TEXT[why.punch] || why.punch)
        },
        buckets: shown,
        counts: counts,
        hidden: hidden,
        labels: { buckets: BUCKET_LABELS, sources: SOURCE_LABELS },
        line: ''
    };
    board.line = todoTaskBoardLine(board);
    return board;
}

/** 一行总述（视图把它挂在板的 `title` 上 —— 与 P4-10 / P4-11 同规格：文案即出口）。 */
export function todoTaskBoardLine(b) {
    if (!b || typeof b !== 'object') return '待办与任务：读不出（没给板）';
    const w = (b.why && typeof b.why === 'object') ? b.why : {};
    if (b.state === TASK_BOARD_STATES.NO_SOURCES) {
        const parts = [];
        if (w.agenda) parts.push(WHY_TEXT[w.agenda] || w.agenda);
        if (w.punch) parts.push(WHY_TEXT[w.punch] || w.punch);
        return '待办与任务：' + (parts.length ? parts.join(' · ') : '两源都没读到') + '（不是「今天没有待办」）';
    }
    if (b.state === TASK_BOARD_STATES.EMPTY) {
        const gaps = [];
        if (w.agenda && w.agenda !== TASK_BOARD_WHY.OK) gaps.push(WHY_TEXT[w.agenda] || w.agenda);
        if (w.punch && w.punch !== TASK_BOARD_WHY.OK) gaps.push(WHY_TEXT[w.punch] || w.punch);
        return '待办与任务：已读到的面里没有待办' + (gaps.length ? '（' + gaps.join(' · ') + '）' : '');
    }
    const c = (b.counts && typeof b.counts === 'object') ? b.counts : {};
    const parts = [];
    for (const k of BUCKET_ORDER) {
        if (c[k]) parts.push(BUCKET_LABELS[k] + ' ' + String(c[k]));
    }
    const head = '待办与任务：共 ' + String(c.total || 0) + ' 项（' + parts.join(' · ') + '）';
    return b.hidden ? head + '，另有 ' + String(b.hidden) + ' 项未列出' : head;
}

export default {
    todoTaskBoard, todoTaskBoardLine,
    TASK_BOARD_SOURCES, TASK_BOARD_BUCKETS, TASK_BOARD_STATES, TASK_BOARD_WHY, TASK_BOARD_LIMITS
};
