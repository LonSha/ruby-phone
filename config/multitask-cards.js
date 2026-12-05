/* ========================================================
 *  multitask-cards.js — 多任务卡片判据（P3-6）
 * --------------------------------------------------------
 *  【为什么有这一层】
 *  主屏「情境流」里此前只有一行裸计数：**「后台任务: 3」**。
 *  玩家看不到是哪三个、每个还活着没有、挂起了多久 —— 而这三件事恰好决定了
 *  「点它能不能回到原地」。以前那个 3 还有个更要紧的毛病：它把
 *  「挂了 3 个空层」与「挂了 3 个有内容的层」说成同一个数字。
 *
 *  【这一层的口径（P3-6 验收）】
 *   1. 一张卡对一个挂起层，卡上是**真读数**：这个层的 id、它的真实内容节点数、
 *      真实挂起时长。卡上不画假缩略图 —— 拿不到真实预览就写明
 *      「这一层没有内容，缩略图不画」，并把卡标灰。
 *   2. 三种态必须不同形：
 *        · absent = 挂起清单取不到（壳没接/不是数组）→ 写「未接通」，不是「没有挂起」
 *        · empty  = 清单在场、确实是空的 → 写「当前没有挂起的 App」
 *        · ok     = 有卡（其中无内容的卡标灰并说明原因）
 *   3. 缺什么说什么：没有 suspendedAt 就不显示「0 秒前」，写「挂了多久不知道」。
 *
 *  【诚实边界】
 *   · 本层只判「这一层该怎么显示」，清单由壳的 getSuspendedAppList() 取（真 DOM 读）；
 *   · 「缩略」= 真身份（App 名/图标）+ 真读数，不是 DOM 截图 —— 本仓没有截图层，
 *     编一张假预览比不画更糟；
 *   · 不写任何东西，不持久化。
 * ======================================================== */

import { numOrNull as num } from './num-gate.js';   /* [v3.12.0] 不就地再写一份弱口径 */

/** 挂起超过这个时长就提示「可能已被回收」。 */
export const LONG_SUSPEND_MS = 30 * 60 * 1000;

/** 空清单的措辞（与 absent 的「未接通」不是一句话）。 */
export const MULTITASK_EMPTY_TEXT = '当前没有挂起的 App';

/** 清单取不到时的措辞。 */
export const MULTITASK_ABSENT_TEXT = '挂起清单未接通';

function isPlainObject(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** 挂起时长 -> 人话。缺时间返回空串（不编 0 秒）。 */
export function suspendAgeText(ageMs) {
    const n = num(ageMs);
    if (n === null || n < 0) return '';
    const s = Math.floor(n / 1000);
    if (s < 60) return '刚刚挂起';
    const m = Math.floor(s / 60);
    if (m < 60) return String(m) + ' 分钟前';
    return String(Math.floor(m / 60)) + ' 小时前';
}

/** 单层判据：真读数进卡，无内容则标灰并说明。 */
function entryFace(raw, nowMs) {
    const out = {
        viewId: '', name: '', state: 'ok', greyed: false, thumb: 'icon',
        nodes: null, ageMs: null, ageText: '', note: '', reason: ''
    };
    if (!isPlainObject(raw)) {
        out.state = 'absent';
        out.reason = 'shape';
        out.note = '这一项不是对象，丢弃';
        return out;
    }
    const viewId = String(raw.viewId || '').trim();
    out.viewId = viewId;
    out.name = String(raw.name || '').trim();
    if (!viewId) {
        out.state = 'absent';
        out.reason = 'no-id';
        out.note = '这一层没有 viewId，点不到去处，丢弃';
        return out;
    }
    if (raw.hasContent === false) {
        /* 挂起但空：这不是「活着」，标灰并说明为什么没有缩略图。 */
        out.state = 'empty';
        out.greyed = true;
        out.thumb = 'none';
        out.note = '这一层没有内容，缩略图不画（点它不保证回到原地）';
    }
    const nodes = num(raw.nodes);
    out.nodes = (nodes !== null && nodes >= 0) ? nodes : null;
    const at = num(raw.suspendedAt);
    if (at === null || at <= 0) {
        out.ageMs = null;
        out.note = out.note || '挂了多久不知道（没有挂起时间）';
    } else {
        const age = nowMs - at;
        out.ageMs = age;
        out.ageText = suspendAgeText(age);
        if (age > LONG_SUSPEND_MS) {
            out.note = out.note || '挂起超过 30 分钟，内容可能已被内存回收';
        }
    }
    return out;
}

/**
 * 挂起清单总判。
 * @param {Array|Object|null} list 壳的 getSuspendedAppList() 结果
 * @param {{nowMs?:number}} [opts]
 */
export function suspendedFace(list, opts) {
    const o = isPlainObject(opts) ? opts : {};
    const nowMs = (num(o.nowMs) === null) ? Date.now() : num(o.nowMs);
    const base = { kind: 'multitask-face', total: 0, cards: [], dropped: [], greyed: [], writesNothing: true };
    if (!Array.isArray(list)) {
        return Object.assign(base, {
            ok: false, absent: true, empty: false, reason: 'no-source',
            note: MULTITASK_ABSENT_TEXT + '（不是「没有挂起」）'
        });
    }
    const cards = [];
    const dropped = [];
    for (const raw of list) {
        const one = entryFace(raw, nowMs);
        if (one.state === 'absent') dropped.push({ viewId: one.viewId, reason: one.reason, note: one.note });
        else cards.push(one);
    }
    const greyed = cards.filter((c) => c.greyed).map((c) => c.viewId);
    if (list.length === 0) {
        return Object.assign(base, {
            ok: true, absent: false, empty: true, note: MULTITASK_EMPTY_TEXT
        });
    }
    const parts = ['挂起 ' + String(cards.length) + ' 个'];
    if (greyed.length > 0) parts.push('其中 ' + String(greyed.length) + ' 个没有内容（已标灰）');
    if (dropped.length > 0) parts.push('丢弃 ' + String(dropped.length) + ' 项（没有 id）');
    return Object.assign(base, {
        ok: true, absent: false, empty: cards.length === 0,
        total: cards.length, cards, dropped, greyed,
        note: cards.length === 0 ? MULTITASK_EMPTY_TEXT : parts.join(' / ')
    });
}

/**
 * 渲染多任务卡带。absent / empty / ok 三态各写各的话，样式没加载也能读出来。
 */
export function renderMultitaskCards(face, esc) {
    const escape = (typeof esc === 'function') ? esc : (v) => String(v === null || v === undefined ? '' : v);
    const f = isPlainObject(face) ? face : suspendedFace(null);
    if (f.absent) {
        return '<div class="home-multitask-strip yzp-home-multitask-strip" data-mt-face="absent"'
            + ' data-mt-count="0" data-mt-greyed=""><span class="home-multitask-empty">'
            + escape(MULTITASK_ABSENT_TEXT) + '</span></div>';
    }
    if (f.empty) {
        return '<div class="home-multitask-strip yzp-home-multitask-strip" data-mt-face="empty"'
            + ' data-mt-count="0" data-mt-greyed=""><span class="home-multitask-empty">'
            + escape(MULTITASK_EMPTY_TEXT) + '</span></div>';
    }
    const cards = f.cards.map((c) => {
        const age = c.ageText ? c.ageText : '时长未知';
        return '<div class="home-multitask-card yzp-home-multitask-card"'
            + ' data-mt-view="' + escape(c.viewId) + '"'
            + ' data-mt-state="' + escape(c.state) + '"'
            + ' data-mt-thumb="' + escape(c.thumb) + '"'
            + ' data-mt-age="' + (c.ageMs === null ? '' : escape(String(c.ageMs))) + '"'
            + (c.greyed ? ' data-mt-greyed="1"' : '') + '>'
            + '<span class="home-multitask-name">' + escape(c.name || c.viewId) + '</span>'
            + '<span class="home-multitask-age">' + escape(age) + '</span>'
            + (c.note ? '<span class="home-multitask-note">' + escape(c.note) + '</span>' : '')
            + '</div>';
    }).join('');
    return '<div class="home-multitask-strip yzp-home-multitask-strip" data-mt-face="ok"'
        + ' data-mt-count="' + String(f.cards.length) + '"'
        + ' data-mt-greyed="' + escape(f.greyed.join(',')) + '"' + '>'
        + cards
        + '<span class="home-multitask-note">' + escape(f.note) + '</span>'
        + '</div>';
}