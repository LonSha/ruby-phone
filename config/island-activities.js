/* ========================================================
 *  island-activities.js — 灵动岛「扩展活动」三型判据（P3-5）
 * --------------------------------------------------------
 *  【为什么有这一层】
 *  在 P3-5 之前，灵动岛只有一种内容：壳在 setCurrentApp 里推一条「正在使用 X」，
 *  3 秒后自动收起。于是岛上永远只可能说一件事，而玩家真正会盯着岛的三件事
 *  一件都不会出现：**还在响的来电、还在走的计时、还在跑的进度**。
 *  更麻烦的是这三型的「没有」长得跟「有」一模一样：倒计时为 0 看起来像没开始，
 *  进度 0% 看起来像没动静，来电对象为空就只剩一个空标题。
 *
 *  【这一层的口径（P3-5 验收）】
 *   1. 三型固定：timer（计时）/ progress（进度）/ call（来电），顺序即同屏优先级。
 *   2. 每型只有两种「不显示」，且必须说得清：
 *        · absent = 源不在场 / 形态不对 / 数字不可信（岛上不显示，绝不画 0）
 *        · ok     = 有可信读数（岛上显示，带 line 与 sub）
 *      进度**只给文字没给百分比**时判 absent 且 reason='no-percent'：
 *      「有一句话在跑」不等于「跑了多少」，不许替它编一个百分比。
 *   3. 越界不夹取：百分比超出 0..100 判 absent（reason='out-of-range'），
 *      夹到 100 会让人以为真的快完了 —— 那是把坏读数画成好读数。
 *
 *  【诚实边界】
 *   · 本层是纯判据：不取数（取数在 phone/island-activity-bridge.js）、不碰 DOM、不写任何东西；
 *   · 时间只认毫秒时间戳，不做时区/本地格式化猜测；
 *   · 本层不决定「谁来喂」——同一份 payload 无论来自真源还是测试，判据一致。
 * ======================================================== */

import { numOrNull } from './num-gate.js';   /* [v3.12.0] 数值取值门全仓一份：不就地再写 numOrNull() */

/** 三型固定顺序：同屏优先级、判据顺序、渲染顺序都以此为准（来电最优先）。 */
export const ISLAND_KINDS = ['call', 'timer', 'progress'];

/** 玩家看到的名字。 */
export const ISLAND_TITLES = { call: '来电', timer: '计时', progress: '进度' };

function isPlainObject(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/**
 * 毫秒 -> 时长串。负数按 0（到点），非有限值返回空串（不许编一个时长）。
 */
export function formatSpan(ms) {
    const n = numOrNull(ms);
    if (n === null) return '';
    const total = Math.max(0, Math.floor(n / 1000));
    const s = total % 60;
    const m = Math.floor(total / 60) % 60;
    const h = Math.floor(total / 3600);
    const two = (v) => String(v).padStart(2, '0');
    return h > 0 ? (String(h) + ':' + two(m) + ':' + two(s)) : (String(m) + ':' + two(s));
}

function base(kind) {
    return {
        kind, title: ISLAND_TITLES[kind] || kind, state: 'absent', ok: false,
        line: '', sub: '', reason: '', note: '', writesNothing: true
    };
}

/** 计时型：倒计时（endAt / remainingMs）或正计时（startedAt）。 */
function timerFace(input, nowMs) {
    const out = base('timer');
    const p = isPlainObject(input) ? input : {};
    const endAt = numOrNull(p.endAt);
    const startedAt = numOrNull(p.startedAt);
    const remaining = numOrNull(p.remainingMs);
    if (endAt !== null || remaining !== null) {
        const left = (endAt !== null) ? (endAt - nowMs) : remaining;
        out.state = 'ok';
        out.ok = true;
        out.line = formatSpan(left);
        out.sub = (left <= 0) ? '已到点' : '剩余';
        out.note = (left <= 0) ? '倒计时已结束（显示 00:00，不是没开始）' : '';
        return out;
    }
    if (startedAt !== null) {
        const used = nowMs - startedAt;
        out.state = 'ok';
        out.ok = true;
        out.line = formatSpan(used);
        out.sub = String(p.label || '已进行');
        out.note = (used < 0) ? '开始时间在未来，按 0 显示（不猜）' : '';
        return out;
    }
    out.reason = 'no-source';
    out.note = '计时源不在场（没有开始时间也没有剩余），岛上不显示';
    return out;
}

/** 进度型：百分比，或 current/total 两读数；越界与缺数都不夹取。 */
function progressFace(input) {
    const out = base('progress');
    const p = isPlainObject(input) ? input : {};
    const label = String(p.label || '').trim();
    let percent = numOrNull(p.percent);
    if (percent === null) {
        const current = numOrNull(p.current);
        const total = numOrNull(p.total);
        if (current !== null && total !== null && total > 0) percent = (current / total) * 100;
    }
    if (percent === null) {
        out.reason = 'no-percent';
        out.note = label
            ? ('只有一句「' + label + '」，没有百分比 —— 不替它编一个进度')
            : '进度源不在场，岛上不显示';
        return out;
    }
    if (percent < 0 || percent > 100) {
        out.reason = 'out-of-range';
        out.note = '百分比 ' + String(percent) + ' 越界（0..100），不夹取、不显示';
        return out;
    }
    out.state = 'ok';
    out.ok = true;
    out.line = String(Math.round(percent)) + '%';
    out.sub = label;
    out.note = (percent === 100) ? '已完成' : '';
    return out;
}

/** 来电型：必须有对象名；没有名字就只剩一个空标题，那种不算「有来电」。 */
function callFace(input) {
    const out = base('call');
    const p = isPlainObject(input) ? input : {};
    const peer = String(p.callerName || p.peer || '').trim();
    if (!peer) {
        out.reason = 'no-peer';
        out.note = '来电对象为空，岛上不显示（不画一个空来电）';
        return out;
    }
    const phase = String(p.phase || 'active');
    out.state = 'ok';
    out.ok = true;
    out.line = peer;
    out.sub = (phase === 'ringing') ? '来电' : '通话中';
    return out;
}

/**
 * 三型总判。opts.nowMs 让「倒计时/正计时」在测试里可复算，不必等真时钟。
 * @param {'timer'|'progress'|'call'} kind
 * @param {Object} input 该型的原始读数
 * @param {{nowMs?:number}} [opts]
 */
export function islandFace(kind, input, opts) {
    const id = String(kind === undefined || kind === null ? '' : kind);
    const o = isPlainObject(opts) ? opts : {};
    const nowMs = (numOrNull(o.nowMs) === null) ? Date.now() : numOrNull(o.nowMs);
    if (id === 'call') return callFace(input);
    if (id === 'timer') return timerFace(input, nowMs);
    if (id === 'progress') return progressFace(input);
    const out = base(id);
    out.reason = 'unknown-kind';
    out.note = '不认识的岛活动型：' + id;
    return out;
}

/**
 * 三型齐不齐的总读数（给门禁/面板用，不是渲染）。
 * @param {Object} faces {timer?, progress?, call?} 各型 face
 */
export function islandActivitiesFace(faces) {
    const map = isPlainObject(faces) ? faces : {};
    const list = ISLAND_KINDS.map((kind) => {
        const f = map[kind];
        return (isPlainObject(f) && typeof f.state === 'string') ? f : islandFace(kind, null);
    });
    const live = list.filter((f) => f.ok).map((f) => f.kind);
    const silent = list.filter((f) => !f.ok).map((f) => f.kind);
    return {
        kind: 'island-activities-face', ok: true, total: ISLAND_KINDS.length,
        live, silent, note: live.length ? ('岛上在显示：' + live.join('、')) : '三型都没有真读数，岛保持待机',
        faces: list, writesNothing: true
    };
}