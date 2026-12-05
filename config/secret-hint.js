/* ========================================================
 * config/secret-hint.js — [P4-5] 秘密提示（纯判据）
 * --------------------------------------------------------
 * 【这一刀治的是什么（有真实实现现场）】
 *   插件有秘密账本（`secret-ledger.js`：`{items:[{id, secret, keeper, knowers,
 *   about, progress, status, floor, revealedFloor}]}`），它自己会渲染注入块
 *   （`renderForViewer`，带「严禁未卜先知」禁令头）。但手机侧**一个字都没有**：
 *   apps/memory/* 里 grep `secret` 只命中防偷窥的 `maskTextForAntiPeek`，
 *   账本能收到却没有任何提示 —— 玩家不知道「有 3 条伏笔正在酝酿、其中 1 条快揭晓了」，
 *   只能靠剧情碰运气。
 *
 * 【为什么是「提示」而不是「秘密页」】
 *   秘密的本体就是「不该被读到」：手机上铺一页秘密清单，等于把整部戏的底牌
 *   摊在锁屏上（一按电源键就被旁人看见）。所以这一页只回答**三件不泄露内容的事**：
 *     ① 有几条还没揭露；② 哪几条有进展（progress）；③ 涉及谁。
 *   正文（`secret` 字符串）**在本模块就被剥掉、连字段都不返回** —— 视图想漏也漏不出来。
 *   靠形状防剧透，不靠写视图的人自觉。
 *
 * 【另外两条纪律】
 *   · **不给守密人名单**：`keeper` 是「还不该知道的人」，`knowers` 是「已经知道的人」。
 *     把名单显示出来比正文更隐蔽地剧透（「谁知道」本身就是剧情信息），一律不进提示。
 *   · **进度判不了要单列**：`progress` 只接受 0–100，越界/非数一律 null 并计 `badProgress`，
 *     **不压成 0** —— 压成 0 会让「数据坏了」读成「这条还没开始」。
 *     `progress` 到 100 但 `status` 还是 sealed/advancing 计入 `stale`（该标揭露没标）。
 *
 * 【形态】纯函数、零依赖（只借数值门）、不读 DOM、不写盘、不读时钟。
 * ======================================================== */

'use strict';

import { numOrNull } from './num-gate.js';

/** 显示上限（只影响显示，不影响计数）。 */
export const SECRET_HINT_LIMITS = Object.freeze({
    items: 5,
    nameChars: 12
});

function isObj(v) {
    return !!v && typeof v === 'object' && !Array.isArray(v);
}

function str(v) {
    return (typeof v === 'string') ? v.trim() : '';
}

function clip(text, max) {
    const s = str(text);
    if (!s) return '';
    if (!(max > 0) || s.length <= max) return s;
    return s.slice(0, max) + '…';
}

function limitOf(v, fallback, floor) {
    const n = numOrNull(v);
    if (n === null) return fallback;
    return n < floor ? floor : n;
}

/** 四态状态归一：认不出的状态按 sealed（最保守：当成「还没揭开」而不是「已揭晓」）。 */
function statusOf(v) {
    if (v === 'revealed' || v === 'dropped') return v;
    if (v === 'advancing') return 'advancing';
    return 'sealed';
}

/** 进度三态：null 表示判不了（**不与 0 混**）。 */
function progressOf(v) {
    const n = numOrNull(v);
    if (n === null) return null;
    if (n < 0 || n > 100) return null;
    return Math.round(n);
}

function bandOf(p) {
    if (p === null) return 'unknown';
    if (p <= 0) return 'cold';
    if (p >= 100) return 'top';
    return 'warm';
}

const BAND_TEXT = Object.freeze({
    unknown: '进度判不了',
    cold: '还没有线索',
    warm: '有进展',
    top: '进度到顶'
});

/**
 * 秘密账本 → 提示读数。
 *
 * @param {object|null} state 插件秘密账本 state（`{items:[...]}`）
 * @param {{items?:number, nameChars?:number}} [opts]
 */
export function secretHint(state, opts) {
    const o = isObj(opts) ? opts : {};
    const limits = Object.freeze({
        items: limitOf(o.items, SECRET_HINT_LIMITS.items, 1),
        nameChars: limitOf(o.nameChars, SECRET_HINT_LIMITS.nameChars, 2)
    });
    const empty = {
        available: false, why: 'no-ledger',
        total: 0, open: 0, sealed: 0, advancing: 0, revealed: 0, dropped: 0,
        badProgress: 0, stale: 0, malformed: 0,
        shown: 0, hidden: 0,
        items: [], limits,
        note: '没收到秘密账本（插件未推 / 还没建账）'
    };
    if (!isObj(state)) return empty;
    const rawItems = Array.isArray(state.items) ? state.items : null;
    if (!rawItems) {
        return Object.assign({}, empty, {
            why: 'bad-ledger',
            note: '秘密账本的 items 不是数组（形状不对，按没收到报）'
        });
    }

    const hints = [];
    let sealed = 0, advancing = 0, revealed = 0, dropped = 0;
    let badProgress = 0, stale = 0, malformed = 0;
    for (let i = 0; i < rawItems.length; i++) {
        const raw = rawItems[i];
        if (!isObj(raw)) { malformed++; continue; }
        const id = str(raw.id);
        if (!id) { malformed++; continue; }
        const status = statusOf(raw.status);
        if (status === 'revealed') { revealed++; continue; }
        if (status === 'dropped') { dropped++; continue; }
        if (status === 'advancing') advancing++; else sealed++;
        const p = progressOf(raw.progress);
        if (p === null) badProgress++;
        else if (p >= 100) stale++;
        /* about 只留「涉及谁」（人名本身不是秘密本体）；keeper / knowers 一律不进。
         * 正文字段 `secret` 在这里被**丢弃**——不是截断，是不带出来。 */
        const about = Array.isArray(raw.about)
            ? raw.about.map((x) => clip(str(x), limits.nameChars)).filter(Boolean).slice(0, 3)
            : [];
        const band = bandOf(p);
        hints.push({ id, about, progress: p, band, bandText: BAND_TEXT[band] });
    }

    /* 提示排序：进度高的先（越接近揭晓越该提醒），判不了进度的垫底。
     * 同进度按 id 稳定排，保证同一份账本两次读出的顺序一致。 */
    const ordered = hints.slice().sort((a, b) => {
        const pa = a.progress === null ? -1 : a.progress;
        const pb = b.progress === null ? -1 : b.progress;
        if (pb !== pa) return pb - pa;
        return a.id < b.id ? -1 : (a.id > b.id ? 1 : 0);
    });
    const shownItems = ordered.slice(0, limits.items);
    const hidden = ordered.length - shownItems.length;
    const open = sealed + advancing;

    const bits = [];
    if (open > 0) bits.push(open + ' 条未揭露（' + sealed + ' 未动 / ' + advancing + ' 有进展）');
    if (stale > 0) bits.push(stale + ' 条进度已到顶但没标揭露');
    if (badProgress > 0) bits.push(badProgress + ' 条进度判不了');
    if (malformed > 0) bits.push(malformed + ' 条缺 id 计不进');
    if (revealed > 0) bits.push(revealed + ' 条已揭露待清理');
    if (dropped > 0) bits.push(dropped + ' 条已作废');
    if (rawItems.length === 0) bits.push('账本是空的（还没有秘密）');
    if (hidden > 0) bits.push('另有 ' + hidden + ' 条未列出');

    return {
        available: true,
        why: '',
        total: sealed + advancing + revealed + dropped,
        open, sealed, advancing, revealed, dropped,
        badProgress, stale, malformed,
        shown: shownItems.length,
        hidden,
        items: Object.freeze(shownItems.map((x) => Object.freeze(x))),
        limits,
        note: bits.join(' · ')
    };
}

/** 一行读数：三态可分辨，且只说计数与人名，不含正文。 */
export function secretHintLine(h) {
    const r = isObj(h) ? h : null;
    if (!r) return '秘密：读数缺失';
    if (!r.available) {
        return '秘密：' + (r.why === 'bad-ledger' ? '账本形状不对（items 不是数组）' : '还没收到秘密账本');
    }
    if (!r.total && !r.malformed) return '秘密：账本是空的';
    if (!r.open) return '秘密：' + r.total + ' 条秘密全部已揭晓或作废';
    const top = Array.isArray(r.items) ? r.items.find((x) => x.about && x.about.length) : null;
    const who = top ? '（涉及 ' + top.about.slice(0, 2).join('、') + '）' : '';
    return '秘密：' + r.open + ' 条未揭露' +
        (r.advancing ? '（' + r.advancing + ' 条有进展）' : '') +
        (r.stale ? ' · ' + r.stale + ' 条待确认揭晓' : '') +
        who;
}
