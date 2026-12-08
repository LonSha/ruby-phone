/* ============================================================
 * apps/tarot/outcome-face.js — R27-X12「塔罗结果回填」纯面（只读折参，不碰存储）
 * ------------------------------------------------------------
 * 计划 X12 原文：塔罗有历史，但没有「我当时问了什么、后来应验了吗」。
 *   ① 内核：每次抽牌可记问题与后续结果（应验 / 未应验 / 判不了），三者互斥；
 *   ② 面：历史列表每条给问题与结果标记，可回填结果；
 *   ③ 持久化：回填留痕（何时填的），允许改判但保留旧值。
 *
 * 本件只做「结果态归一 + 改判留痕」的纯计算。「何时填」由调用方传 atMs（视图不自己摸时钟）。
 * 关键口径：**未回填 = 待观察**，不是「未应验」——把「还没判」写成「没应验」是本仓治过
 *   多轮的静默错读（用户会以为自己抽的牌全不灵）。故 pending 单独成态，与三档结果不同形。
 * ============================================================ */
'use strict';
import { numOrNull } from '../../config/num-gate.js';

/** 结果四态：待观察 + 三档互斥结果。 */
export const OUTCOME_STATES = Object.freeze({
    PENDING: 'pending',        // 还没回填（≠ 未应验）
    FULFILLED: 'fulfilled',    // 应验
    UNFULFILLED: 'unfulfilled',// 未应验
    UNJUDGEABLE: 'unjudgeable' // 判不了
});
export const OUTCOME_LABELS = Object.freeze({
    pending: '待观察',
    fulfilled: '应验',
    unfulfilled: '未应验',
    unjudgeable: '判不了'
});
const VALID = new Set(Object.values(OUTCOME_STATES));

/** 任何脏值/缺省一律归到「待观察」，不冒充某一档结果。 */
export function normalizeOutcome(v) {
    return VALID.has(v) ? v : OUTCOME_STATES.PENDING;
}

/** 一条历史的结果读数（视图直接用；不自己判档）。 */
export function outcomeOf(entry) {
    const e = (entry && typeof entry === 'object') ? entry : {};
    const state = normalizeOutcome(e.outcome);
    return {
        state,
        label: OUTCOME_LABELS[state],
        filled: state !== OUTCOME_STATES.PENDING,   // 三档结果才算「已回填」
        changes: Array.isArray(e.outcomeHistory) ? e.outcomeHistory.length : 0
    };
}

/**
 * 回填 / 改判：返回**新条目**（不改入参），并把这次改动追加进 `outcomeHistory`（旧值保留）。
 *   `from` 是改前的态，`to` 是改后的态，`at` 是回填时刻（读不到则 null，不编时间）。
 */
export function applyOutcome(entry, next, atMs) {
    const e = (entry && typeof entry === 'object') ? entry : {};
    const from = normalizeOutcome(e.outcome);
    const to = normalizeOutcome(next);
    const history = Array.isArray(e.outcomeHistory) ? e.outcomeHistory.slice() : [];
    history.push({ from, to, at: numOrNull(atMs) });
    return Object.assign({}, e, { outcome: to, outcomeHistory: history });
}

/** 结果一行读数（给历史条目副标题；留痕条数也报出来，改判过就看得见）。 */
export function outcomeLineOf(entry) {
    const o = outcomeOf(entry);
    if (o.state === OUTCOME_STATES.PENDING) return '结果：待观察（还没回填，不是未应验）';
    return '结果：' + o.label + (o.changes > 0 ? ' · 改判留痕 ' + o.changes + ' 次' : '');
}

/** 自检：真跑判据（未回填≠未应验 + 改判保留旧值 + 四态互斥）。 */
export function outcomeSelfCheck() {
    const problems = [];
    const states = Object.values(OUTCOME_STATES);
    if (new Set(states).size !== 4) problems.push('四态必须互不相同');
    /* 未回填 ≠ 未应验：缺省必须是待观察，且 filled=false。 */
    const blank = outcomeOf({ question: 'x' });
    if (blank.state !== OUTCOME_STATES.PENDING) problems.push('未回填必须是待观察，不得落到某个结果');
    if (blank.label === OUTCOME_LABELS.unfulfilled) problems.push('未回填不得显示成「未应验」');
    if (blank.filled !== false) problems.push('待观察不算已回填');
    /* 脏值归一。 */
    if (outcomeOf({ outcome: 'whatever' }).state !== OUTCOME_STATES.PENDING) problems.push('脏值必须归到待观察');
    /* 回填一次：从待观察 → 应验，留痕 1 条、from=pending。 */
    const e1 = applyOutcome({ outcome: OUTCOME_STATES.PENDING, outcomeHistory: [] }, OUTCOME_STATES.FULFILLED, 1000);
    if (e1.outcome !== OUTCOME_STATES.FULFILLED) problems.push('回填应验后态应为 fulfilled');
    if (!Array.isArray(e1.outcomeHistory) || e1.outcomeHistory.length !== 1) problems.push('回填应留痕 1 条');
    if (e1.outcomeHistory[0].from !== OUTCOME_STATES.PENDING || e1.outcomeHistory[0].to !== OUTCOME_STATES.FULFILLED) {
        problems.push('留痕必须记 from/to');
    }
    /* 改判：应验 → 未应验，旧值仍可查（history[0].to=fulfilled 保留，history[1] 记录改判）。 */
    const e2 = applyOutcome(e1, OUTCOME_STATES.UNFULFILLED, 2000);
    if (e2.outcome !== OUTCOME_STATES.UNFULFILLED) problems.push('改判后态应为 unfulfilled');
    if (e2.outcomeHistory.length !== 2) problems.push('改判后应留痕 2 条（旧值不被覆盖）');
    if (e2.outcomeHistory[0].to !== OUTCOME_STATES.FULFILLED) problems.push('改判后旧值（首次应验）必须仍可查');
    if (!(e1.outcome === OUTCOME_STATES.FULFILLED)) problems.push('applyOutcome 不得改入参（应返回新对象）');
    return { problems };
}

export default { OUTCOME_STATES, OUTCOME_LABELS, normalizeOutcome, outcomeOf, applyOutcome, outcomeLineOf, outcomeSelfCheck };