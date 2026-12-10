/* ============================================================
 * apps/tarot/tarot-log-face.js — R28-BO12「占卜日志闭环」纯状态面
 * ------------------------------------------------------------
 * 【治的欠债】apps/tarot 720 行里，抽牌（drawCards）与摆位（placePositions）、
 *   结果回填（outcome-face）都已成对，但「日志」这一层是半截的：
 *     · `performDraw` 直接把一条对象 unshift 进 `history` 并 JSON 落盘，
 *       **没有任何归一化** —— 存档里混进一条没有 cards 的条目，
 *       历史列表照样渲染成一行空壳；`at` 是脏值时也不报；
 *     · 条数上限 `slice(0, 50)` 裁掉的条数**没人知道**（静默丢记录）；
 *     · 历史只能看名字与结果，**回看不到逐张牌面**（spread-face 给了
 *       `historyReviewOf`，但没人把「摆位摘要 + 结果行」拼成一份可读回看）；
 *     · 没有分享/导出：抽完一次，除了屏幕上那一眼，拿不出任何可留存的文本。
 *
 * 【六件事】抽牌记账 / 摆位摘要 / 日志归一化 / 单条回看 / 分享文本 / 存档往返。
 *   纯函数：吃旧状态回新状态 + 可读回执，不碰 DOM、不写 storage、不取墙钟
 *   （时间由调用方给，`at` 读不到就写 null，不编时间）。
 *
 * 【六条纪律】
 *   1. 一张牌都没有的抽牌不是占卜：拒绝记账（cards-empty），不追加空壳条目。
 *   2. 没写问题就写「未写问题」：不拿牌阵名冒充问题，也不留空串。
 *   3. 未回填 ≠ 未应验：结果态一律走 outcome-face 的 pending，本面不自己判档。
 *   4. 摆位口径复用 placePositions：不写第二套坐标规则（否则两处会各说一套）。
 *   5. 日志有上限，裁掉的条数必须报出来（dropped），不许静默丢记录。
 *   6. 坏存档不许炸、也不许当成「没抽过」：bad-json 与 empty 不同形；
 *      分享文本确定性（同一份日志两次导出逐字相同，改一笔必变，带 8 位校验）。
 * ============================================================ */
'use strict';
/* 摆位与结果都复用既有面：同一件事不许两份口径。 */
import { placePositions } from './spread-face.js';
import { normalizeOutcome, outcomeOf } from './outcome-face.js';
import { numOrNull } from '../../config/num-gate.js';

export const LOG_VERSION = 1;
/** 日志条数上限（与 App 既有的 slice(0,50) 对齐，但裁多少要报出来）。 */
export const LOG_MAX = 50;
/** 一个问题最多留多少字（超了截断，不是拒绝）。 */
export const QUESTION_MAX = 60;
/** 分享文本里最多列几张牌（凯尔特十字 10 张全列，再多说明牌阵异常）。 */
const SHARE_CARD_MAX = 12;

function str(v) { return String(v == null ? '' : v).trim(); }
function hashOf(text) {
    let h = 0x811c9dc5;
    const s = String(text);
    for (let i = 0; i < s.length; i++) {
        h ^= s.charCodeAt(i);
        h = (h + ((h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24))) >>> 0;
    }
    return h.toString(16).padStart(8, '0');
}

/** 空日志。 */
export function createLogState() {
    return { version: LOG_VERSION, entries: [] };
}

/** 一张牌归一化：键名 / 名字 / 正逆都必须读得出，读不出就整张丢（不编牌面）。 */
function normalizeCard(raw) {
    const o = (raw && typeof raw === 'object') ? raw : null;
    if (!o) return null;
    const name = str(o.name);
    if (!name) return null;
    const key = str(o.key) || null;
    const reversed = o.reversed === true;
    /* up / down 是正逆位的牌义文本；缺了就写空串，不拿另一面顶上。 */
    const up = str(o.up);
    const down = str(o.down);
    /* position 既可能是字符串（旧存档），也可能是 {label,x,y}（新抽牌）。 */
    let position = '';
    let coord = null;
    if (typeof o.position === 'string') position = str(o.position);
    else if (o.position && typeof o.position === 'object') {
        position = str(o.position.label);
        const x = numOrNull(o.position.x);
        const y = numOrNull(o.position.y);
        if (x !== null && y !== null) coord = { x: x, y: y };
    }
    /* 已归一化过的条目把坐标存在 `coord` 上（position 已是字符串）：
       归一化必须幂等，否则过第二遍坐标就丢、摆位退回网格。 */
    if (!coord && o.coord && typeof o.coord === 'object') {
        const cx = numOrNull(o.coord.x);
        const cy = numOrNull(o.coord.y);
        if (cx !== null && cy !== null) coord = { x: cx, y: cy };
    }
    return { key, name, reversed, up, down, position, coord };
}

/** 一条日志归一化。没牌的条目返回 null（纪律 1：空抽不算占卜）。 */
function normalizeEntry(raw) {
    const o = (raw && typeof raw === 'object') ? raw : null;
    if (!o) return null;
    const src = Array.isArray(o.cards) ? o.cards : [];
    const cards = src.map(normalizeCard).filter(Boolean);
    if (!cards.length) return null;
    const spread = str(o.spread) || '未命名牌阵';
    const question = str(o.question).slice(0, QUESTION_MAX) || '未写问题';
    const at = numOrNull(o.at);
    const entry = {
        at: at,
        question: question,
        spread: spread,
        cards: cards,
        outcome: normalizeOutcome(o.outcome),
    };
    /* 改判留痕整条保留（旧值不许被裁掉），但只留 {from,to,at} 三键。 */
    if (Array.isArray(o.outcomeHistory) && o.outcomeHistory.length) {
        entry.outcomeHistory = o.outcomeHistory.map(function (h) {
            const x = (h && typeof h === 'object') ? h : {};
            return { from: normalizeOutcome(x.from), to: normalizeOutcome(x.to), at: numOrNull(x.at) };
        });
    }
    return entry;
}

/**
 * 日志归一化：逐条过 normalizeEntry，丢掉空壳，按上限裁最老的并在 state 上记 dropped。
 * 纪律 5：裁多少必须报出来，不许静默丢。
 */
export function normalizeLogState(raw) {
    const o = (raw && typeof raw === 'object') ? raw : {};
    const src = Array.isArray(o.entries) ? o.entries : (Array.isArray(o) ? o : []);
    const kept = [];
    let droppedBad = 0;
    for (const row of src) {
        const e = normalizeEntry(row);
        if (!e) { droppedBad += 1; continue; }
        kept.push(e);
    }
    /* 已经归一化过的状态会把「裁过几条」记在 dropped 上：这一遍必须把它带上，
       否则每多归一化一次，裁掉的记录就从账上消失（纪律 5 要求一直报得出来）。 */
    const carried = numOrNull(o.dropped);
    let dropped = (carried !== null && carried > 0 ? carried : 0) + droppedBad;
    /* 新的在前：现有 App 就是 unshift，保持同一序，不在这里翻转。 */
    const capped = kept.slice(0, LOG_MAX);
    dropped += kept.length - capped.length;
    return { version: LOG_VERSION, entries: capped, dropped: dropped };
}

function copyState(state) {
    const s = normalizeLogState(state);
    return {
        version: LOG_VERSION,
        entries: s.entries.map(function (e) { return Object.assign({}, e, { cards: e.cards.slice() }); }),
        dropped: 0,
    };
}

/* ---------------- 1. 抽牌记账 ---------------- */

/**
 * 把一次抽牌记进日志。`draw` 就是 `drawCards()` 的返回（`{spread, cards}`）。
 * `opts.at` 由调用方给时刻；读不到就写 null（纪律：不编时间）。
 * 返回 `{ok, reason?, entry?, state, dropped}`：state 是**新**状态，入参不动。
 */
export function logDraw(state, draw, opts) {
    const s = copyState(state);
    const o = (opts && typeof opts === 'object') ? opts : {};
    const d = (draw && typeof draw === 'object') ? draw : {};
    const srcCards = Array.isArray(d.cards) ? d.cards : [];
    const cards = srcCards.map(normalizeCard).filter(Boolean);
    /* 纪律 1：一张牌都没有 → 拒绝记账，不追加空壳。 */
    if (!cards.length) return { ok: false, reason: 'cards-empty', state: s, dropped: 0 };
    const spreadName = (d.spread && typeof d.spread === 'object') ? str(d.spread.name) : str(d.spread);
    const entry = normalizeEntry({
        at: o.at,
        question: o.question,
        spread: spreadName,
        cards: cards,
    });
    s.entries.unshift(entry);
    /* 纪律 5：上限裁剪由这里统一做，并把裁掉的条数返回。 */
    const capped = s.entries.slice(0, LOG_MAX);
    const dropped = s.entries.length - capped.length;
    s.entries = capped;
    return { ok: true, entry: entry, state: s, dropped: dropped };
}

/* ---------------- 2. 摆位摘要 ---------------- */

/**
 * 一条日志的摆位摘要。坐标优先用条目自带的，缺失时退回牌阵定义（由调用方给）。
 * 纪律 4：真摆位一律交给 placePositions，不在这里另算坐标。
 * @param {object} entry 日志条目
 * @param {Array} fallbackPositions 可选，牌阵定义里的 positions
 */
export function spreadNoteOf(entry, fallbackPositions) {
    const e = (entry && typeof entry === 'object') ? entry : {};
    const cards = Array.isArray(e.cards) ? e.cards : [];
    if (!cards.length) {
        return { ok: false, fallback: true, line: '这条日志没有牌面，读不出摆位', positions: [], stacked: 0 };
    }
    const own = cards.map(function (c) { return c.coord; }).filter(Boolean);
    const useOwn = own.length === cards.length;
    const positions = useOwn
        ? cards.map(function (c) { return { label: c.position || '未标位置', x: c.coord.x, y: c.coord.y }; })
        : (Array.isArray(fallbackPositions) ? fallbackPositions : []);
    const placed = placePositions(positions);
    if (!placed.ok) {
        /* 坐标也没给：如实回落网格并说明，不假装有位置。 */
        return {
            ok: true,
            fallback: true,
            stacked: 0,
            positions: cards.map(function (c, i) {
                return { index: i, label: c.position || ('第 ' + String(i + 1) + ' 张'), x: null, y: null, stack: 0, hasCoord: false };
            }),
            line: String(cards.length) + ' 张牌 · 无坐标，按网格排列（位置标签还在）',
            summary: '这条日志没存坐标（旧存档多半如此），所以退回等距网格 —— 不替你编位置。',
        };
    }
    return {
        ok: true,
        fallback: placed.fallback,
        stacked: placed.stacked || 0,
        positions: placed.points,
        line: placed.line,
        summary: placed.summary,
    };
}

/* ---------------- 3. 日志读数 ---------------- */

/**
 * 日志行：新的在前，带编号、时间、牌阵、问题、结果态。
 * `pendingCount` 是「还没回填结果」的条数（≠ 未应验）。
 */
export function logRowsOf(state) {
    const s = normalizeLogState(state);
    const rows = s.entries.map(function (e, i) {
        const oc = outcomeOf(e);
        return {
            index: i,
            no: i + 1,
            at: e.at,
            spread: e.spread,
            question: e.question,
            cardCount: e.cards.length,
            cardNames: e.cards.map(function (c) { return c.name + (c.reversed ? '（逆）' : ''); }),
            outcome: oc.state,
            outcomeLabel: oc.label,
            pending: !oc.filled,
            changes: oc.changes,
        };
    });
    const pendingCount = rows.filter(function (r) { return r.pending; }).length;
    return {
        ok: true,
        rows: rows,
        count: rows.length,
        pendingCount: pendingCount,
        dropped: s.dropped || 0,
        line: rows.length
            ? ('占卜日志：' + String(rows.length) + ' 条 · 待观察 ' + String(pendingCount) + ' 条'
                + (s.dropped ? (' · 已裁掉 ' + String(s.dropped) + ' 条（超上限）') : ''))
            : '占卜日志：还没有记录（空 ≠ 抽过但丢了）',
    };
}

/* ---------------- 4. 单条回看 ---------------- */

/**
 * 单条回看：逐张牌（位置 / 正逆 / 牌义）+ 结果行 + 摆位摘要。
 * 三态必须分开：empty（真没抽过）/ out-of-range（编号越界）/ ok。
 */
export function reviewOf(state, index) {
    const s = normalizeLogState(state);
    if (!s.entries.length) {
        return { ok: false, state: 'empty', index: null, line: '还没有占卜记录', cards: [], spreadNote: null };
    }
    const i = Number(index);
    if (!Number.isInteger(i) || i < 0 || i >= s.entries.length) {
        return {
            ok: false, state: 'out-of-range', index: null,
            line: '第 ' + String(index) + ' 条不在范围里（现有 ' + String(s.entries.length) + ' 条，编号从 1 开始）',
            cards: [], spreadNote: null,
        };
    }
    const e = s.entries[i];
    const oc = outcomeOf(e);
    const cards = e.cards.map(function (c, k) {
        return {
            no: k + 1,
            name: c.name,
            reversed: c.reversed,
            position: c.position || ('第 ' + String(k + 1) + ' 张'),
            meaning: c.reversed ? (c.down || '（这面牌义没存）') : (c.up || '（这面牌义没存）'),
        };
    });
    return {
        ok: true,
        state: 'ok',
        index: i,
        entry: e,
        at: e.at,
        spread: e.spread,
        question: e.question,
        cards: cards,
        outcome: oc.state,
        outcomeLabel: oc.label,
        outcomeLine: oc.state === 'pending'
            ? '结果：待观察（还没回填，不是未应验）'
            : ('结果：' + oc.label + (oc.changes > 0 ? (' · 改判留痕 ' + String(oc.changes) + ' 次') : '')),
        spreadNote: spreadNoteOf(e),
        line: '第 ' + String(i + 1) + ' 条 · ' + e.spread + ' · ' + String(cards.length) + ' 张 · ' + oc.label,
    };
}

/* ---------------- 5. 分享文本 ---------------- */

/**
 * 分享文本：确定性（同一份日志两次逐字相同），末尾 8 位校验。
 * 不带 storage 键名、不带内部编号以外的东西；改任何一笔必变。
 */
export function shareTextOf(state, index) {
    const s = normalizeLogState(state);
    const r = reviewOf(s, index);
    if (!r.ok) return r.line;
    const lines = [];
    lines.push('【塔罗占卜】' + r.spread);
    lines.push('问题：' + r.question);
    lines.push('时间：' + (r.at === null ? '未记录' : new Date(r.at).toISOString()));
    for (const c of r.cards.slice(0, SHARE_CARD_MAX)) {
        lines.push(String(c.no) + '. [' + c.position + '] ' + c.name + (c.reversed ? '（逆位）' : '（正位）'));
    }
    if (r.cards.length > SHARE_CARD_MAX) {
        lines.push('（另有 ' + String(r.cards.length - SHARE_CARD_MAX) + ' 张未展开）');
    }
    lines.push(r.outcomeLine);
    const body = lines.join('\n');
    return body + '\n#' + hashOf(body);
}

/* ---------------- 6. 存档往返 ---------------- */

/**
 * 序列化：归一化后写回**裸数组**（与 R27 起的存档格式一致，不为了加版本号换盘上格式）。
 * 读侧 `parseLog` 两种都收：裸数组（既有存档）与 `{version, entries}` 包装。
 */
export function serializeLog(state) {
    const s = normalizeLogState(state);
    return JSON.stringify(s.entries);
}

/**
 * 反序列化：坏 JSON 回 `{ok:false, reason:'bad-json'}`，**不抛**；
 * 纪律 6：bad-json 与空日志不同形 —— 调用方据此区分「存档坏了」与「真没抽过」。
 */
export function parseLog(raw) {
    let obj = raw;
    if (typeof raw === 'string') {
        const t = raw.trim();
        if (!t) return { ok: true, empty: true, state: createLogState(), dropped: 0 };
        try { obj = JSON.parse(t); } catch (_e) {
            return { ok: false, reason: 'bad-json', empty: false, state: createLogState(), dropped: 0 };
        }
    }
    if (obj === null || obj === undefined) {
        return { ok: true, empty: true, state: createLogState(), dropped: 0 };
    }
    const s = normalizeLogState(obj);
    return { ok: true, empty: s.entries.length === 0, state: { version: LOG_VERSION, entries: s.entries }, dropped: s.dropped };
}

/** 一行读数（给页面标题用）。 */
export function logLine(state) {
    const r = logRowsOf(state);
    if (!r.count) return r.line;
    const doneCount = r.count - r.pendingCount;
    return r.line + ' · 已回填 ' + String(doneCount) + ' 条';
}

/* ---------------- 自检 ---------------- */

/** 自检：六件事各跑一遍最小路径，问题按名字点名。 */
export function logSelfCheck() {
    const problems = [];
    const empty = createLogState();
    const cards = [
        { key: 'm0', name: '愚者', reversed: false, up: '开始', down: '莽撞', position: { label: '现状', x: 50, y: 50 } },
        { key: 'm1', name: '魔术师', reversed: true, up: '创造', down: '欺瞒', position: { label: '阻碍', x: 50, y: 50 } },
    ];
    /* 1. 抽牌记账：一张牌都没有要拒绝，有卡要能记上并带问题。 */
    const bad = logDraw(empty, { spread: { name: '单张指引' }, cards: [] }, { at: 1000, question: '要不要换工作' });
    if (bad.ok !== false || bad.reason !== 'cards-empty') problems.push('draw-empty');
    if (logRowsOf(bad.state).count !== 0) problems.push('draw-empty-appended');
    const drawn = logDraw(empty, { spread: { name: '凯尔特十字' }, cards: cards }, { at: 1000, question: '' });
    if (!drawn.ok || drawn.state.entries.length !== 1) problems.push('draw-ok');
    /* 纪律 2：没写问题写「未写问题」，不写空串。 */
    if (drawn.entry.question !== '未写问题') problems.push('draw-question');
    /* 纪律 1：入参状态不许被就地改。 */
    if (empty.entries.length !== 0) problems.push('draw-pure');

    /* 2. 摆位摘要：同坐标要叠开，且真的走 placePositions。 */
    const note = spreadNoteOf(drawn.entry);
    if (!note.ok) problems.push('spread-ok');
    if (note.stacked !== 1) problems.push('spread-stack');
    if (note.positions.length !== 2) problems.push('spread-count');
    const noCoord = spreadNoteOf({ cards: [{ name: '愚者', position: 'A' }] });
    if (noCoord.fallback !== true || noCoord.positions[0].x !== null) problems.push('spread-nocoord');

    /* 3. 日志读数：新的在前、待观察条数只数 pending。 */
    const second = logDraw(drawn.state, { spread: '三张·过去现在未来', cards: [cards[0]] }, { at: 2000, question: '这周' });
    const rows = logRowsOf(second.state);
    if (rows.count !== 2 || rows.pendingCount !== 2) problems.push('log-rows');
    if (rows.rows[0].question !== '这周') problems.push('log-order');
    if (rows.rows[0].no !== 1) problems.push('log-no');

    /* 4. 回看：三态分开，牌义按正逆取。 */
    const rv = reviewOf(second.state, 1);
    if (!rv.ok || rv.state !== 'ok' || rv.cards.length !== 2) problems.push('review-ok');
    if (rv.cards[1].meaning !== '欺瞒') problems.push('review-reversed');
    if (reviewOf(empty, 0).state !== 'empty') problems.push('review-empty');
    if (reviewOf(second.state, 9).state !== 'out-of-range') problems.push('review-range');

    /* 5. 分享文本：确定性 + 校验位。 */
    const s1 = shareTextOf(second.state, 1);
    const s2 = shareTextOf(second.state, 1);
    if (s1 !== s2) problems.push('share-deterministic');
    if (!/\n#[0-9a-f]{8}$/.test(s1)) problems.push('share-hash');
    if (s1.indexOf('未写问题') < 0) problems.push('share-question');
    const s3 = shareTextOf(logDraw(empty, { spread: '单张指引', cards: [cards[1]] }, { at: 1000, question: '别的问题' }).state, 0);
    if (s1 === s3) problems.push('share-changed');

    /* 6. 存档往返：坏 JSON 与空日志不同形。 */
    const text = serializeLog(second.state);
    const back = parseLog(text);
    if (!back.ok || back.state.entries.length !== 2) problems.push('persist-roundtrip');
    if (parseLog('{broken').ok !== false || parseLog('{broken').reason !== 'bad-json') problems.push('persist-badjson');
    if (parseLog('').empty !== true) problems.push('persist-empty');
    /* 纪律 5：超上限要报裁掉几条。 */
    let big = createLogState();
    for (let i = 0; i < LOG_MAX + 3; i++) {
        big = logDraw(big, { spread: '单张指引', cards: [cards[0]] }, { at: i, question: 'q' + String(i) }).state;
    }
    if (big.entries.length !== LOG_MAX) problems.push('persist-cap');
    const cappedRows = logRowsOf({ version: LOG_VERSION, entries: big.entries.concat([{}]) });
    if (cappedRows.dropped !== 1) problems.push('persist-dropped');

    return { ok: problems.length === 0, problems: problems, line: logLine(second.state) };
}
