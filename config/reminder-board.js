/* ========================================================
 * config/reminder-board.js — [P4-7] 通知与提醒统一（纯判据）
 * --------------------------------------------------------
 * 【这一刀治的是什么（有真实实现现场）】
 *   `config/schedule-bridge.js`（X3）早就把四个「到点提醒」的源归一成一份清单：
 *   纪念日 / 周期预警 / 日历备忘 / 约定，带 `timeBasis`（剧情基 / 现实基）、
 *   `certainty`（既定事实 / 预测）、`deliver`（自己投 / 桥投）与统一幂等键。
 *   `index.js` 每轮都跑它并落账、投递，还把结果挂成 `_scheduleAdviceCache` /
 *   `_scheduleLedgerCache`。
 *   但**唯一读它的是诊断页**（`apps/diagnose/diagnose-data.js` 的 `scheduleFace`）——
 *   用户打开通知中心只看得见「已经响过的通知行」，看不见「今天还有哪几件该提醒、
 *   哪几件已经提醒过、哪几件因为来源被删而撤回」。同一份真源，开发者能看，用户不能。
 *
 * 【本模块做什么（只做展示判据，不重算任何到期算法）】
 *   把 `advice.rows` 与账本 `entries` 对一遍，产出可渲染的清单与计数：
 *     · 每行标出「既定 / 预测」「剧情基 / 现实基」「谁负责投」「已提醒 / 已撤回」；
 *     · 撤回的行**带原因原文**（不是简单消失 —— 消失会让人以为「本来就没有」）；
 *     · 计数分开报：事实与预测**不许混一栏**（预测被当成事实是最坏的一格）。
 *
 * 【纪律】
 *   · **不重算**：到期与否由各源自己判，本模块只读 `advice.rows`；
 *   · **不补行**：缺剧情钟时 bridge 已刻意不产行，本模块不替它补；
 *   · **三态不同形**：`unreadable`（中枢还没跑过这一轮）/ `bad-advice`（形状不对）/
 *     `empty`（跑过了，今天确实没有要提醒的）；
 *   · 行序**照抄 advice**，不重排（重排会让同一件事在两个页面顺序不一致）。
 *
 * 【形态】纯函数、零依赖（只借数值门）、不读 DOM、不写盘、不读时钟。
 * ======================================================== */

'use strict';

import { numOrNull } from './num-gate.js';

/** 显示上限（只影响显示，不影响计数）。 */
export const REMINDER_BOARD_LIMITS = Object.freeze({
    rows: 6,
    titleChars: 24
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

/**
 * 日程建议 + 提醒账本 → 通知中心的「提醒清单」。
 *
 * @param {object|null} advice `buildScheduleAdvice()` 的结果（`_scheduleAdviceCache`）
 * @param {object|null} ledger `normalizeScheduleLedger()` 的结果（`_scheduleLedgerCache`）
 * @param {{rows?:number, titleChars?:number}} [opts]
 */
export function reminderBoard(advice, ledger, opts) {
    const o = isObj(opts) ? opts : {};
    const limits = Object.freeze({
        rows: limitOf(o.rows, REMINDER_BOARD_LIMITS.rows, 1),
        titleChars: limitOf(o.titleChars, REMINDER_BOARD_LIMITS.titleChars, 4)
    });
    const base = {
        available: false, why: 'unreadable',
        total: 0, fact: 0, prediction: 0, unknownCertainty: 0,
        story: 0, real: 0, unknownBasis: 0,
        selfDeliver: 0, bridgeDeliver: 0,
        delivered: 0, withdrawn: 0, malformed: 0,
        shown: 0, hidden: 0,
        gaps: [], rows: [], limits,
        note: '没读到提醒清单（日程中枢这一轮还没跑过）'
    };
    if (!isObj(advice)) return base;
    const rawRows = Array.isArray(advice.rows) ? advice.rows : null;
    if (!rawRows) {
        return Object.assign({}, base, {
            why: 'bad-advice',
            note: '提醒清单形状不对（advice.rows 不是数组，按没读到报）'
        });
    }
    if (rawRows.length === 0) {
        return Object.assign({}, base, {
            available: true,
            why: 'empty',
            gaps: Array.isArray(advice.gaps) ? advice.gaps.length : 0,
            note: '今天没有要提醒的事' + (Array.isArray(advice.gaps) && advice.gaps.length ? '（' + advice.gaps.length + ' 个源这轮没读到）' : '')
        });
    }

    /* 账本归一：只认 idemKey（唯一对账键，bridge 已统一四种历史形态）。 */
    const entries = isObj(ledger) && Array.isArray(ledger.entries) ? ledger.entries
        : (Array.isArray(ledger) ? ledger : []);
    const byKey = new Map();
    for (let i = 0; i < entries.length; i++) {
        const e = entries[i];
        if (!isObj(e)) continue;
        const key = str(e.idemKey);
        if (!key) continue;
        byKey.set(key, e);
    }

    const out = [];
    let fact = 0, prediction = 0, unknownCertainty = 0;
    let story = 0, real = 0, unknownBasis = 0;
    let selfDeliver = 0, bridgeDeliver = 0;
    let delivered = 0, withdrawn = 0, malformed = 0;
    for (let i = 0; i < rawRows.length; i++) {
        const raw = rawRows[i];
        if (!isObj(raw)) { malformed++; continue; }
        const idemKey = str(raw.idemKey);
        if (!idemKey) { malformed++; continue; }
        const certainty = raw.certainty === 'prediction' ? 'prediction'
            : (raw.certainty === 'fact' ? 'fact' : 'unknown');
        const basis = raw.timeBasis === 'story' ? 'story'
            : (raw.timeBasis === 'real' ? 'real' : 'unknown');
        const deliver = raw.deliver === 'bridge' ? 'bridge' : (raw.deliver === 'self' ? 'self' : 'unknown');
        if (certainty === 'fact') fact++;
        else if (certainty === 'prediction') prediction++;
        else unknownCertainty++;
        if (basis === 'story') story++;
        else if (basis === 'real') real++;
        else unknownBasis++;
        if (deliver === 'bridge') bridgeDeliver++;
        else if (deliver === 'self') selfDeliver++;

        const rec = byKey.get(idemKey) || null;
        const isWithdrawn = !!rec && str(rec.state) === 'withdrawn';
        const isDelivered = !!rec && !isWithdrawn;
        if (isWithdrawn) withdrawn++;
        else if (isDelivered) delivered++;

        out.push(Object.freeze({
            idemKey,
            source: str(raw.source),
            label: clip(str(raw.label), limits.titleChars),
            title: clip(str(raw.title), limits.titleChars),
            detail: clip(str(raw.detail), limits.titleChars * 2),
            dayKey: str(raw.dayKey),
            certainty,
            basis,
            deliver,
            delivered: isDelivered,
            withdrawn: isWithdrawn,
            /* 撤回原因原样带出（归一后的英文码 + 可能的括注）：不翻译成「已失效」，
             *   否则「来源被删」与「剧情回档」两种撤回在用户眼里变成同一件事。 */
            why: isWithdrawn ? str(rec.why) : '',
            canOpen: raw.canOpen === true,
            openWhy: str(raw.openWhy)
        }));
    }

    const shown = out.slice(0, limits.rows);
    const hidden = out.length - shown.length;
    const gaps = Array.isArray(advice.gaps) ? advice.gaps.length : 0;

    const bits = [];
    bits.push('今天 ' + out.length + ' 件要提醒');
    if (fact) bits.push('既定 ' + fact);
    if (prediction) bits.push('预测 ' + prediction);
    if (delivered) bits.push('已提醒 ' + delivered);
    if (withdrawn) bits.push('已撤回 ' + withdrawn);
    if (gaps) bits.push(gaps + ' 个源没读到');
    if (hidden > 0) bits.push('另有 ' + hidden + ' 件未列出');

    return {
        available: true,
        why: '',
        total: out.length,
        fact, prediction, unknownCertainty,
        story, real, unknownBasis,
        selfDeliver, bridgeDeliver,
        delivered, withdrawn, malformed,
        shown: shown.length,
        hidden,
        gaps,
        rows: Object.freeze(shown),
        limits,
        note: bits.join(' · ')
    };
}

/** 一行读数：三态可分辨，且既定与预测分开说。 */
export function reminderBoardLine(b) {
    const r = isObj(b) ? b : null;
    if (!r) return '提醒：读数缺失';
    if (!r.available) {
        return '提醒：' + (r.why === 'bad-advice' ? '清单形状不对（rows 不是数组）' : '还没读到提醒清单');
    }
    if (r.why === 'empty') return '提醒：今天没有要提醒的事';
    if (!r.total) return '提醒：清单里没有可用条目';
    const parts = ['提醒：今天 ' + r.total + ' 件'];
    if (r.fact) parts.push('既定 ' + r.fact);
    if (r.prediction) parts.push('预测 ' + r.prediction);
    if (r.delivered) parts.push('已提醒 ' + r.delivered);
    if (r.withdrawn) parts.push('已撤回 ' + r.withdrawn);
    return parts.join(' · ');
}
