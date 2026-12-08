/* ========================================================
 * keyboard/predict-face.js — [v3.59.0 · R27-O15] 联想为什么是这几条
 *
 * 前提第 5 次被改写：计划原文写的是「键位预览」。实测这个 App 里**没有键位**——
 * keyboard-data.js 全篇是口癖联想（predictCandidates / checkDraft /
 * kbPromptBlock），没有任何 key layout、没有任何按键坐标。所以「键位预览」
 * 不是「没做」，是「这里没有这个东西」。硬编一副假键盘才是骗人。
 *
 * 真缝有三条，都在同一处：**内核把原因说清了，页面把它糊掉了**。
 *   ① `没联想上：empty_query` —— 视图直接把机器码印在 flash 上；
 *      而这个码名还骗人：它其实是「没有一条以这个前缀开头」，不是「查询为空」。
 *   ② 存储读不出时 `app.face` 返回 KB_FACE.EMPTY，界面标签是
 *      「空档（还没联想）」—— **存储坏了被显示成「还没试过」**。
 *      同一条事实，promptBlock 说的是「存储读不出（不是没设过）」，两处自相矛盾。
 *   ③ 词表 5 条只出 1 条候选时，用户看不到另外 4 条为什么不中
 *      （startsWith + 小写归一，还有 4 条上限截断这一档）。这就是「键位预览」
 *      在这件 App 里的真实等价物：**逐条对照，命中/未命中/被截断各自说清**。
 *
 * 立场：判定全在内核（predictCandidates 是唯一真源，本面不重算候选），
 * 本面只做三件事——把码翻成人话、把三态分清、把逐条对照摊开。
 * 只读：不写 storage、不改 profile、不碰 DOM。
 * ======================================================== */
'use strict';
import {
    KB_REJECT, KB_FACE, KB_LIMITS,
    predictCandidates, normalizeProfile
} from './keyboard-data.js';

export { KB_LIMITS };

/* App 面态：在内核两态（empty / candidates）之外补一档 storage_bad。
 * 三态而不是两态，是因为「存储坏了」与「还没联想」在用户那里的处置完全不同。 */
export const PREDICT_STATE = Object.freeze({
    STORAGE_BAD: 'storage_bad',
    EMPTY: 'empty',
    CANDIDATES: 'candidates'
});

/* 键必须取常量值：手写标识符形（storage_bad）与状态值虽同形，但一旦真源改形
 * 就会静默查不到、走兜底 —— bridge-contract J7 钉的就是这一族。 */
const STATE_META = Object.freeze({
    [PREDICT_STATE.STORAGE_BAD]: { label: '存储读不出', tone: 'err', note: '口癖表和草稿没读出来 —— 这不是「还没联想」，是底座没给你数据' },
    [PREDICT_STATE.EMPTY]: { label: '空档（还没联想）', tone: 'idle', note: '还没试过前缀；点「试联想」才会算' },
    [PREDICT_STATE.CANDIDATES]: { label: '有候选', tone: 'ok', note: '' }
});
/* 机器码 → 人话。`empty_query` 这个名字与它实际含义不符（它表示「一条都不以这个前缀开头」），
 * 所以译文必须写它真正在做的事，而不是照着码名翻译。认不出的码如实说认不出。
 * 键同样取 KB_REJECT 的值（J7）。 */
const REJECT_TEXT = Object.freeze({
    [KB_REJECT.notArray]: '口癖表不是数组、或者是空的（内核不拿默认三连兜底）',
    [KB_REJECT.notString]: '给的不是一条文字',
    [KB_REJECT.emptyQuery]: '没有一条口癖以这个前缀开头',
    [KB_REJECT.tooLong]: '太长了（草稿上限 ' + KB_LIMITS.maxDraftLen + ' 字）',
    [KB_REJECT.duplicate]: '这条已经在词表里了',
    [KB_REJECT.tableFull]: '词表满了（上限 ' + KB_LIMITS.maxProfile + ' 条）'
});

export function rejectText(code) {
    const c = typeof code === 'string' ? code : '';
    if (!c) return { code: '', text: '', ok: true };
    if (REJECT_TEXT[c]) return { code: c, text: REJECT_TEXT[c], ok: true };
    return { code: c, text: '未识别的拒绝原因（本面没有它的解释）', ok: false };
}

/* 加不进词表时，把真因说对。
 * 同一批码在「联想」和「加词」两个上下文里含义不同（too_long 在联想里指前缀太长、
 * 在加词里曾指词表满），所以这里**拿表的状态复核一遍**再下结论：
 * 表里已经有这条 → 重复；表已满 → 满表；否则才信内核给的码。
 * 复核结果与内核码不一致时，把两边的说法都带上（不悄悄替内核改口）。 */
export function addRejectText(reason, slang, slangs) {
    const s = typeof slang === 'string' ? slang : '';
    const list = Array.isArray(slangs) ? slangs : [];
    const base = rejectText(reason);
    if (!s.trim()) return { code: 'not_string', text: '口癖不能是空的', ok: true };
    if (list.indexOf(s) >= 0) {
        return {
            code: 'duplicate', text: '这条已经在词表里了', ok: true,
            kernelCode: base.code, agrees: base.code === KB_REJECT.duplicate
        };
    }
    if (list.length >= KB_LIMITS.maxProfile) {
        return {
            code: 'table_full', text: '词表满了（上限 ' + KB_LIMITS.maxProfile + ' 条）', ok: true,
            kernelCode: base.code, agrees: base.code === KB_REJECT.tableFull
        };
    }
    return base;
}

/* 面态：存储先说事，再说候选。storageOk=false 时**不许**读成 empty。 */
export function faceOf(storageOk, candidates) {
    const arr = Array.isArray(candidates) ? candidates : [];
    const state = (storageOk === false)
        ? PREDICT_STATE.STORAGE_BAD
        : (arr.length ? PREDICT_STATE.CANDIDATES : PREDICT_STATE.EMPTY);
    const meta = STATE_META[state];
    return { state: state, label: meta.label, tone: meta.tone, note: meta.note, candidates: arr.length };
}

/* 一句话读数：候选几条 / 词表几条 / 存储好坏。零叙事。 */
export function headLineOf(storageOk, candidates, profile) {
    const arr = Array.isArray(candidates) ? candidates : [];
    const pr = normalizeProfile(profile);
    let s = '候选 ' + arr.length + ' 条 · 词表 ' + pr.slangs.length + ' 条';
    if (storageOk === false) s += ' · 存储读不出';
    if (!pr.ok) s += ' · 口癖表本身不像表';
    return s;
}

/* 逐条对照（「键位预览」在这件 App 里的真身）：
 * 内核 predictCandidates 的口径是 startsWith(小写) + 前 maxCandidates 条。
 * 本面按同一口径给每一条词打命中/未命中，并把「命中了但被 4 条上限截掉」单列 ——
 * 否则用户会以为「我表里有 6 条以『好』开头的，为什么只出了 4 条」是丢了。
 *
 * candidates 一律取内核的返回值（不重算），rows 只负责解释。 */
export function shadowOf(prefix, profile) {
    const p = typeof prefix === 'string' ? prefix : '';
    const q = p.trim().toLowerCase();
    const pr = normalizeProfile(profile);
    const table = pr.slangs;
    const kernel = predictCandidates(p, profile);
    const cands = Array.isArray(kernel.candidates) ? kernel.candidates : [];
    const rows = table.map(function (s, i) {
        const hit = q ? String(s).toLowerCase().indexOf(q) === 0 : true;
        const shown = cands.indexOf(s) >= 0;
        return { index: i, slang: s, hit: hit, shown: shown, cut: hit && !shown };
    });
    let hits = 0;
    let cut = 0;
    for (const r of rows) { if (r.hit) hits++; if (r.cut) cut++; }
    return {
        query: p,
        normalized: q,
        rows: rows,
        hits: hits,
        cut: cut,
        candidates: cands,
        tableSize: table.length,
        tableOk: pr.ok,
        tableReason: pr.reason,
        truncated: cut > 0,
        /* 内核失败（表坏 / 太长）时如实带出来，不让页面只看 rows 猜。 */
        reject: kernel.ok ? null : rejectText(kernel.reason),
        limit: KB_LIMITS.maxCandidates
    };
}

/* 对照表的一句话结论：说「几条命中、几条被截、几条不以前缀开头」。
 * 空表 / 表坏 / 只回空档都各有各的说法 —— 不许统一成「没找到」。 */
export function shadowSummaryOf(sh) {
    const s = sh || {};
    if (!s.tableOk) return '口癖表读不出（' + (s.reject ? s.reject.text : '原因未报') + '）';
    if (!s.tableSize) return '口癖表是空的 —— 一条都不可能有候选';
    /* 只有「前缀本身不合法」时才直接一句话结束（前缀太长：表里几条都无关）。
     * 「一条都没中」不走这条捷径 —— 那样的结论必须带上「表里有几条、几条不中」，
     * 否则用户读到的还是「没找到」，而这正是本片要修的那个糊法。 */
    if (s.reject && s.reject.code === 'too_long') return '没联想上：' + s.reject.text;
    const q = s.normalized ? '「' + s.normalized + '」' : '（空前缀）';
    let out = '前缀 ' + q + ' · 表内 ' + s.tableSize + ' 条：命中 ' + s.hits + ' 条';
    if (s.cut > 0) out += '，其中 ' + s.cut + ' 条被 ' + s.limit + ' 条上限截掉';
    if (s.hits === 0) out += '，其余 ' + (s.tableSize - s.hits) + ' 条都不以它开头';
    return out;
}

/* 行级说明：命中/被截/未命中三种，各说各的。 */
export function rowText(row) {
    const r = row || {};
    if (r.shown) return '进了候选';
    if (r.cut) return '命中但超出 ' + KB_LIMITS.maxCandidates + ' 条上限';
    if (r.hit) return '命中但没进候选（异常）';
    return '不以前缀开头';
}

export { KB_FACE };
