/* ========================================================
 * config/weather-agenda-card.js — [P4-11] 天气与日程卡（纯判据）
 * --------------------------------------------------------
 * 【这一刀治的是什么（有真实实现现场）】
 *   `apps/weather/*` 三件（app/data/view）里 grep「日程 / schedule / agenda / 今天」只有
 *   一条无关命中 —— 天气页**完全没有日程**。而日程的真源早就存在：
 *   `config/schedule-bridge.js`（X3）把纪念日 / 周期预警 / 日历备忘 / 约定归一成带
 *   `dayKey` / `timeBasis` / `certainty` 的 `advice.rows`，`index.js` 每轮挂
 *   `VirtualPhone._scheduleAdviceCache`。用户在天气页看「今天什么天」时，
 *   「今天还有什么安排」这件最该并排看的事一件都没有。
 *
 * 【本模块做什么（只做展示判据，不重算任何到期/天气判定）】
 *   把「天气读数」与「日程清单」并成一张卡：
 *     · `weatherLine`：几处读数、什么天、几度、下不下雨、这条是多久前记的；
 *     · 今日事项：既定（`fact`）/ 预测（`predict`）/ 判不了（`unknown`）**三栏分开**；
 *     · `agendaLine`：今天几件，既定几件、预测几件。
 *
 * 【纪律（与 P4-5…P4-10 同一套）】
 *   · **归因分开**：天气读不到与日程读不到是两件事，`weatherWhy` 与 `agendaWhy`
 *     各自成句 —— 绝不能把「日程没读到」写成「今天没有安排」。
 *   · **不猜日期基**：`timeBasis` 不是 `story` / `real` 的行，或那一基的 dayKey 读不到，
 *     一律进 `unknown` 栏并计数 —— **不丢行、不塞进今天**。
 *   · **既定与预测不混**：`certainty` 不是 `fact` / `predict` 的也进 `unknown` 栏。
 *   · **不编天气**：`isRain` 判不了就不写「在下雨/不下雨」；温度没有就不写；过期读数标出来。
 *   · **不读时钟**：今天由调用方给的 `dayKeys` 决定（advice 自带 `story.dayKey` / `real.dayKey`）。
 *   · **三态不同形**：`no-today`（今天说不准）/ `empty`（今天确实没有安排）/ `ready`。
 *
 * 【形态】纯函数、零依赖（只借数值门），不读 DOM、不写盘、不读时钟。
 * ======================================================== */

'use strict';

import { numOrNull } from './num-gate.js';

/** 显示上限（只影响显示）。 */
export const WEATHER_AGENDA_LIMITS = Object.freeze({
    rows: 5,
    titleChars: 16
});

/** 槽位的人话标签（与天气页其他卡同一套说法）。 */
export const WEATHER_SLOT_LABELS = Object.freeze({
    char: '角色所在地',
    user: '你所在地'
});

function isObj(v) {
    return !!v && typeof v === 'object' && !Array.isArray(v);
}

function clip(v, max) {
    const s = String(v === null || v === undefined ? '' : v).replace(/\s+/g, ' ').trim();
    return s.length > max ? s.slice(0, max) + '…' : s;
}

/** 给了 0 抬到 floor（而不是回退默认）。 */
function limitOf(v, fallback, floor) {
    const n = numOrNull(v);
    if (n === null) return fallback;
    const i = Math.floor(n);
    return i < floor ? floor : i;
}

/** 一处天气读数的一句话（缺失的字段**不写**，不拿 0 / 「未知」占位）。 */
function weatherRowText(r) {
    const label = WEATHER_SLOT_LABELS[r.slot] || '某处';
    const bits = [];
    if (r.city) bits.push(clip(r.city, 8));
    if (r.desc) bits.push(clip(r.desc, 10));
    if (r.tempText) bits.push(String(r.tempText));
    if (r.isRain === true) bits.push('在下雨');
    let line = label + '：' + (bits.length ? bits.join(' ') : '只记了地点');
    if (r.isStale && r.ageText) line += '（' + String(r.ageText) + '前记的，未必是当下）';
    return line;
}

/**
 * 天气 + 今日日程。
 *
 * @param {{
 *   weather?: {hasAny?:boolean, rows?:Array}|null,
 *   advice?: object|null,
 *   currentDays?: {storyDay?:string, realDay?:string}|null
 * }} input
 * @param {{rows?:number, titleChars?:number}} [opts]
 * @returns {{
 *   state:'no-today'|'empty'|'ready',
 *   weatherWhy:'ok'|'none'|'unreadable', agendaWhy:'ok'|'no-advice'|'bad-advice'|'no-today',
 *   weatherLine:string, agendaLine:string,
 *   today:{fact:Array, predict:Array, unknown:Array, total:number},
 *   hidden:number
 * }}
 */
export function weatherAgendaCard(input, opts = {}) {
    const o = isObj(opts) ? opts : {};
    const rowLimit = limitOf(o.rows, WEATHER_AGENDA_LIMITS.rows, 1);
    const titleChars = limitOf(o.titleChars, WEATHER_AGENDA_LIMITS.titleChars, 1);
    const i = isObj(input) ? input : {};

    /* ---------- 天气面：三态（有读数 / 没读数 / 读不到） ---------- */
    const w = isObj(i.weather) ? i.weather : null;
    let weatherWhy = 'unreadable';
    let weatherLine = '天气读不到（这不等于今天没有天）';
    if (w) {
        const rows = Array.isArray(w.rows) ? w.rows.filter(isObj) : [];
        const hasRows = rows.filter((r) => r.has === true);
        if (w.hasAny === true && hasRows.length) {
            weatherWhy = 'ok';
            weatherLine = hasRows.map(weatherRowText).join(' ｜ ');
        } else {
            weatherWhy = 'none';
            weatherLine = '还没有天气读数（记一条就能并排看）';
        }
    }

    /* ---------- 日程面：今天由调用方给的日键决定 ---------- */
    const days = isObj(i.currentDays) ? i.currentDays : {};
    const storyDay = clip(days.storyDay, 12);
    const realDay = clip(days.realDay, 12);
    const out = {
        state: 'no-today',
        weatherWhy, agendaWhy: 'no-today',
        weatherLine, agendaLine: '',
        today: { fact: [], predict: [], unknown: [], total: 0 },
        hidden: 0
    };

    if (!storyDay && !realDay) {
        /* 今天说不准：不拿「全部事项」冒充今天，也不说「今天没有安排」 */
        out.agendaLine = '今天说不准（剧情日与墙钟日都读不到，日程不猜）';
        return out;
    }

    const adv = isObj(i.advice) ? i.advice : null;
    if (!adv) {
        out.agendaWhy = 'no-advice';
        out.agendaLine = '日程中枢还没跑过这一轮（不是今天没有安排）';
        return out;
    }
    if (!Array.isArray(adv.rows)) {
        out.agendaWhy = 'bad-advice';
        out.agendaLine = '日程清单没读到（形状不对，不是今天没有安排）';
        return out;
    }
    out.agendaWhy = 'ok';

    const fact = [], predict = [], unknown = [];
    for (const raw of adv.rows) {
        const r = isObj(raw) ? raw : null;
        if (!r) continue;
        /* 日期基：只认 story / real；其余进 unknown（不猜） */
        const basis = r.timeBasis === 'real' ? 'real' : (r.timeBasis === 'story' ? 'story' : '');
        const basisDay = basis === 'real' ? realDay : (basis === 'story' ? storyDay : '');
        const rowDay = clip(r.dayKey, 12);
        if (!basis || !basisDay) {
            unknown.push({
                title: clip(r.title, titleChars) || '（未具名事项）',
                why: !basis ? '来源没标日期基' : (basis === 'real' ? '墙钟日读不到' : '剧情日读不到')
            });
            continue;
        }
        if (rowDay !== basisDay) continue;   // 不是今天：今天卡里不列
        const item = {
            title: clip(r.title, titleChars) || '（未具名事项）',
            label: clip(r.label, 10),
            source: clip(r.source, 20),
            certainty: r.certainty === 'fact' ? 'fact' : (r.certainty === 'predict' ? 'predict' : '')
        };
        if (item.certainty === 'fact') fact.push(item);
        else if (item.certainty === 'predict') predict.push(item);
        else unknown.push({ title: item.title, why: '没标既定还是预测' });
    }

    out.today.total = fact.length + predict.length + unknown.length;
    out.today.fact = fact.slice(0, rowLimit);
    out.today.predict = predict.slice(0, rowLimit);
    out.today.unknown = unknown.slice(0, rowLimit);
    out.hidden = Math.max(0, fact.length - rowLimit) + Math.max(0, predict.length - rowLimit)
        + Math.max(0, unknown.length - rowLimit);

    if (!out.today.total) {
        out.state = 'empty';
        out.agendaLine = '今天没有安排（日程中枢跑过了，确实零条）';
        return out;
    }
    out.state = 'ready';
    const bits = ['今天 ' + out.today.total + ' 件'];
    if (fact.length) bits.push('既定 ' + fact.length);
    if (predict.length) bits.push('预测 ' + predict.length);
    if (unknown.length) bits.push('判不了 ' + unknown.length + '（未计入前两栏）');
    out.agendaLine = bits.join(' · ');
    return out;
}

/**
 * 一行总述（供视图 / host 诊断）。
 * @param {object} input
 * @param {object} [opts]
 */
export function weatherAgendaCardLine(input, opts = {}) {
    try {
        const c = weatherAgendaCard(input, opts);
        return c.weatherLine + ' ／ ' + c.agendaLine;
    } catch (_e) { return '天气与日程：读数失败（已降级）'; }
}