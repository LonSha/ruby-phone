/* ============================================================
 * apps/audio/transcript-face.js — R27-X4「录音转写与摘要」纯面（只读 + 重试不改写成功）
 * ------------------------------------------------------------
 * 计划 X4：音频只有时长，没有文字，也没有「这段讲了什么」。
 *   内核：音频条目可挂转写文本与三句摘要，转写失败分「无模型 / 超时 / 无法解码」三态；
 *   面：音频详情页给转写开关与摘要区，失败时显示具体态并给重试；
 *   持久化：转写与摘要随条目存档，重试不覆盖已成功的结果。
 *
 * 【本片交付什么】
 *   · 三态失败 + 已转写 + 尚未转写，**刻意不同形**（把「超时」写成「无法解码」会把可重试与
 *     不可重试混为一谈；把「尚未转写」写成「失败」是无中生有地报错）；
 *   · `applyTranscription(session, result)` 是**唯一**应用转写入档的折点：原 state==='ok' 时
 *     原样返回（**重试不覆盖已成功**），其余态才写入新结果；纯函数，不改入参。
 *   · 录音器（`covert-audio-voice-memo-recorder.js`）的 attachTranscript / sessionTranscript 都走本面
 *     （stopRecording 收到结构化结果时也经 attachTranscript 应用；提示词出口经 sessionTranscript 读态）。
 *
 * 【诚实边界】暗访录音器在本仓只有**数据模型 + 提示词出口**（被 memory/lonsha-bridge 持有），
 *   并无独立「音频详情页」。故「转写开关 + 摘要区 + 重试按钮」的交互页**未建**；
 *   本片交付内核 + 录音器数据模型接线 + 判据，可被将来的详情页直接复用。
 * ============================================================ */
'use strict';

/** 转写状态闭集：已转写 / 无模型 / 超时 / 无法解码 / 尚未转写。 */
export const TRANSCRIPT_STATES = Object.freeze({
    OK: 'ok',
    NO_MODEL: 'no-model',
    TIMEOUT: 'timeout',
    UNDECODABLE: 'undecodable',
    PENDING: 'pending'
});

/** 三种失败态（都必须可重试、且互相不同形）。 */
export const TRANSCRIPT_FAILURES = Object.freeze(['no-model', 'timeout', 'undecodable']);

const STATE_LABEL = Object.freeze({
    'ok': '已转写',
    'no-model': '无可用转写模型',
    'timeout': '转写超时',
    'undecodable': '音频无法解码',
    'pending': '尚未转写'
});

const str = (v) => (typeof v === 'string' ? v : '');

/** 归一状态：只认五个已知态，其余（空/未知）一律 pending —— 不臆断为成功或某失败。 */
export function normalizeState(raw) {
    const v = str(raw).toLowerCase();
    if (v === 'ok' || v === 'no-model' || v === 'timeout' || v === 'undecodable' || v === 'pending') return v;
    return 'pending';
}

/**
 * 规范化转写对象：{state, text, summary[]}。兼容 legacy 的 transcriptSummary 字符串
 * （旧录音条目把一句话摘要直接放在字符串里 —— 视为「已转写」但无结构化三句）。
 */
export function normalizeTranscript(raw) {
    if (typeof raw === 'string') {
        if (raw === '【录音转文字完成】录下了现场关键对话录音物证。') return normalizeTranscript(null);
        return raw ? { state: 'ok', text: raw, summary: [], legacy: true } : { state: 'pending', text: '', summary: [] };
    }
    const o = (raw && typeof raw === 'object') ? raw : null;
    if (!o) return { state: 'pending', text: '', summary: [] };
    const summary = Array.isArray(o.summary) ? o.summary.map(str).filter(Boolean).slice(0, 3) : [];
    return { state: normalizeState(o.state), text: str(o.text), summary };
}

/**
 * 转写面：给一条录音（含 transcript 或 legacy transcriptSummary），出一行读数 + 摘要。
 * @returns {{state, stateLabel, text, summary, retryable, line}}
 */
export function transcriptFace(session) {
    const s = (session && typeof session === 'object') ? session : {};
    const raw = (s.transcript !== undefined) ? s.transcript : s.transcriptSummary;
    const t = normalizeTranscript(raw);
    const retryable = t.state === 'no-model' || t.state === 'timeout' || t.state === 'undecodable' || t.state === 'pending';
    let line;
    if (t.state === 'ok') {
        line = '已转写' + (t.summary.length ? ' · 摘要 ' + t.summary.length + ' 句' : '');
    } else if (t.state === 'pending') {
        line = '尚未转写（待开始）';
    } else {
        line = STATE_LABEL[t.state] + '（可重试）';
    }
    return { state: t.state, stateLabel: STATE_LABEL[t.state], text: t.text, summary: t.summary, retryable, line };
}

/**
 * 应用一次转写结果，返回**新 session**（纯函数，不改入参）。
 * 重试不覆盖已成功：原 state==='ok' 时原样返回（成功结果与被点名摘要都保住）。
 */
export function applyTranscription(session, result) {
    const base = (session && typeof session === 'object') ? session : {};
    const prev = normalizeTranscript(base.transcript !== undefined ? base.transcript : base.transcriptSummary);
    if (prev.state === 'ok') return { ...base };   // 已成功 → 不覆盖
    const r = (result && typeof result === 'object') ? result : {};
    const next = normalizeTranscript({ state: r.state, text: r.text, summary: r.summary });
    const out = { ...base, transcript: next };
    /* 同步 legacy 字段，供旧提示词出口沿用（仅成功时写非空文本）。 */
    if (next.state === 'ok' && next.text) out.transcriptSummary = next.text;
    return out;
}

/** 自检：三失败态不同形 / 未转写≠失败 / 重试不覆盖成功 / 纯函数 / 摘要截三句。 */
export function transcriptSelfCheck() {
    const problems = [];
    /* 三失败态标签两两不同形。 */
    const labels = new Set(TRANSCRIPT_FAILURES.map((st) => transcriptFace({ transcript: { state: st } }).stateLabel));
    if (labels.size !== 3) problems.push('三种失败态必须互不相同形');
    /* 尚未转写 ≠ 失败态，且不可重试被误判为空。 */
    const pending = transcriptFace({ transcript: { state: 'pending' } });
    if (pending.state !== 'pending' || pending.stateLabel === transcriptFace({ transcript: { state: 'timeout' } }).stateLabel) {
        problems.push('尚未转写必须与失败态不同形');
    }
    if (pending.line !== '尚未转写（待开始）') problems.push('尚未转写文案不对');
    /* 未知状态归 pending（不臆断为成功）。 */
    if (normalizeTranscript({ state: 'whatever' }).state !== 'pending') problems.push('未知状态应归 pending');
    /* 重试不覆盖成功：先成功后喂失败，仍是 ok 且文本/摘要保住。 */
    const okSession = { transcript: { state: 'ok', text: '原文', summary: ['一', '二', '三'] } };
    const after = applyTranscription(okSession, { state: 'undecodable' });
    if (after.transcript.state !== 'ok' || after.transcript.text !== '原文' || after.transcript.summary.length !== 3) {
        problems.push('重试不许覆盖已成功（文本/摘要须保住）');
    }
    /* 纯函数：不改入参。 */
    if (okSession.transcript.state !== 'ok') problems.push('applyTranscription 不能改入参');
    /* 从 pending 失败 → 成功：状态应更新为 ok。 */
    const pendingSession = { transcript: { state: 'timeout' } };
    const toOk = applyTranscription(pendingSession, { state: 'ok', text: '转好了', summary: ['甲', '乙'] });
    if (toOk.transcript.state !== 'ok' || toOk.transcript.summary.length !== 2) problems.push('失败态重试成功后应更新为 ok');
    /* 摘要最多三句。 */
    const capped = normalizeTranscript({ state: 'ok', text: 'x', summary: ['1', '2', '3', '4', '5'] });
    if (capped.summary.length !== 3) problems.push('摘要应截到最多三句');
    return { problems };
}

export default { TRANSCRIPT_STATES, TRANSCRIPT_FAILURES, normalizeState, normalizeTranscript, transcriptFace, applyTranscription, transcriptSelfCheck };