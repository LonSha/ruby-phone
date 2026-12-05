/* ========================================================
 * config/mood-trend.js — [P4-6] 日记与心情趋势（纯判据）
 * --------------------------------------------------------
 * 【这一刀治的是什么（有真实实现现场）】
 *   `apps/mood/*` 只能看**此刻**：drives 引擎的 `state.mood` 是 15 维瞬时读数，
 *   App 三页（此刻 / 维度 / 记忆）全在「现在」。而 `apps/diary/*` 有日期（`entry.date`
 *   是正文里那天、`createdAt` 是墙钟），却**一个情绪字段都不存**（grep `mood` 零命中）。
 *   于是「这几天心情怎么走」无处可看：打开心境 App 只有今天，打开日记只有正文。
 *
 * 【本模块的两半】
 *   ① `moodSnapshotOf(drivesState)` —— 写日记那一刻的**主调快照**（取 15 维里最强的那一维）。
 *      data 层在 `addEntry` 落一份，历史由此一格格积累。
 *   ② `moodTrend(entries)` —— 把日记按日期分桶，桶里汇总快照，给出一行读数与柱列。
 *
 * 【四条纪律（每条都对应一种「看起来对、其实在编」）】
 *   · **不回填**：旧日记没有快照就报「那天没记心情」，绝不拿今天的情绪去涂色 ——
 *     今天的心情解释不了上周的日记，涂上去还看不出是编的。
 *   · **不回落墙钟**：`createdAt` 是「什么时候写的」而不是「戏里哪天」，
 *     缺 `date` 的条目落进「日期不明」桶排最后，不按墙钟猜一个日期。
 *   · **不排日期**：`date` 是自由文本（「2044年10月28日」「第一年·春」），
 *     要排序就得引入一套历法口径 —— 那套口径不属本模块职责，硬排会把「春/夏」排错且不报错。
 *     故桶序一律用**写入序**（数组越靠后越新），与回忆墙同纪律。
 *   · **不插值、不补空桶**：没有日历就没有「哪天缺」的权威来源，
 *     不生成空桶、不连虚线 —— 缺的那天就是不画。
 *
 * 【形态】纯函数、零依赖（只借数值门）、不读 DOM、不写盘、不读时钟。
 * ======================================================== */

'use strict';

import { numOrNull } from './num-gate.js';

/** 显示上限（只影响显示，不影响计数）。 */
export const MOOD_TREND_LIMITS = Object.freeze({
    days: 14,
    labelChars: 8
});

/** 15 维情绪的中文标签（键与 drives 引擎 `state.mood` 一一对应，
 *  与 `apps/mood/mood-view.js` 的 EMOTION_META 同源 —— 引擎改键名，两处要一起改）。 */
export const MOOD_TREND_LABELS = Object.freeze({
    vitality: '活力',
    longing: '思念',
    intimacy: '亲密',
    possessiveness: '占有',
    lust: '欲求',
    jealousy: '嫉妒',
    anxiety: '不安',
    protectiveness: '保护',
    contentment: '满足',
    elation: '雀跃',
    seeking: '探索',
    play: '玩闹',
    dejection: '低落',
    irritability: '烦躁',
    fear: '恐惧'
});

/** 正向维度（只用于柱色；**不**用于判断「他心情好不好」—— 那是另一件事）。 */
const POSITIVE_KEYS = Object.freeze([
    'vitality', 'longing', 'intimacy', 'protectiveness',
    'contentment', 'elation', 'seeking', 'play'
]);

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
 * 从 drives 引擎状态取「主调快照」。
 *
 * 取最强的那一维 —— 这只是「此刻哪一维最高」，**不等于**「他很开心」：
 * 强度是相对量，基线 0.5 时最高维也未必有意义，故读数由调用方自己贴文案。
 *
 * 取不到引擎 / 没有 mood 映射 / 15 维一个数都没有 ⇒ 返回 null（**不返回「平静」**）。
 *
 * @param {object|null} drivesState `chatMetadata['st_virtual_phone_drives'].state`
 * @returns {{key:string,label:string,value:number,pos:boolean}|null}
 */
export function moodSnapshotOf(drivesState) {
    if (!isObj(drivesState)) return null;
    const mood = isObj(drivesState.mood) ? drivesState.mood : null;
    if (!mood) return null;
    let bestKey = '';
    let bestVal = -Infinity;
    for (const key of Object.keys(MOOD_TREND_LABELS)) {
        const v = numOrNull(mood[key]);
        if (v === null) continue;
        if (v > bestVal) { bestVal = v; bestKey = key; }
    }
    if (!bestKey) return null;
    return Object.freeze({
        key: bestKey,
        label: MOOD_TREND_LABELS[bestKey],
        value: Math.round(bestVal * 100) / 100,
        pos: POSITIVE_KEYS.includes(bestKey)
    });
}

/**
 * 日记条目 → 心情趋势。
 *
 * @param {Array} entries 日记条目（`{id,date,content,createdAt,mood}`）
 * @param {{days?:number, labelChars?:number}} [opts]
 */
export function moodTrend(entries, opts) {
    const o = isObj(opts) ? opts : {};
    const limits = Object.freeze({
        days: limitOf(o.days, MOOD_TREND_LIMITS.days, 1),
        labelChars: limitOf(o.labelChars, MOOD_TREND_LIMITS.labelChars, 2)
    });
    const base = {
        available: false, why: 'bad-entries',
        bucketCount: 0, shown: 0, hidden: 0,
        datedBuckets: 0, undatedBuckets: 0,
        entriesWithMood: 0, entriesWithoutMood: 0, malformed: 0,
        rows: [], limits,
        note: '日记条目不是数组（形状不对，按没数据报）'
    };
    if (!Array.isArray(entries)) return base;
    if (entries.length === 0) {
        return Object.assign({}, base, {
            available: true,
            why: 'no-entries',
            note: '还没有日记（没东西可以铺趋势）'
        });
    }

    /* ① 分桶：键是 `date` 原文；缺 date 落「日期不明」桶。桶序 = 写入序（不排日期）。 */
    const order = [];
    const byKey = new Map();
    let entriesWithMood = 0, entriesWithoutMood = 0, malformed = 0;
    for (let i = 0; i < entries.length; i++) {
        const raw = entries[i];
        if (!isObj(raw)) { malformed++; continue; }
        const date = str(raw.date);
        const key = date ? ('d:' + date) : 'undated';
        let row = byKey.get(key);
        if (!row) {
            row = {
                key,
                dated: !!date,
                /* 日期标签**不截断**：`labelChars` 是给情绪词的上限，
                 * 日期是结构性的（「2044年10月28日」截成「2044年10月…」就丢了日），
                 * 窄屏的省略交给 CSS。 */
                date: date,
                dayLabel: date || '日期不明',
                diaryCount: 0,
                moodLabels: [],
                mainMood: null
            };
            byKey.set(key, row);
            order.push(row);
        }
        row.diaryCount++;
        /* 快照只认 `mood` 上的 label（data 层落盘时给的就是这个形状）。
         * 没有 label 就是「那天没记心情」—— 计进 withoutMood，**不猜一个中性值**。 */
        const snap = isObj(raw.mood) ? raw.mood : null;
        const label = snap ? str(snap.label) : '';
        if (!label) { entriesWithoutMood++; continue; }
        entriesWithMood++;
        row.moodLabels.push({
            label: clip(label, limits.labelChars),
            value: numOrNull(snap.value),
            pos: snap.pos === true
        });
    }

    /* ② 桶内主调：出现次数最多者；同频取先出现者（稳定，不靠对象键序碰运气）。 */
    for (let i = 0; i < order.length; i++) {
        const row = order[i];
        if (!row.moodLabels.length) continue;
        const tally = new Map();
        for (const m of row.moodLabels) {
            const cur = tally.get(m.label);
            if (cur) cur.count++;
            else tally.set(m.label, { label: m.label, count: 1, pos: m.pos, value: m.value });
        }
        let best = null;
        for (const v of tally.values()) {
            if (!best || v.count > best.count) best = v;
        }
        row.mainMood = best ? Object.freeze({ label: best.label, count: best.count, pos: best.pos, value: best.value }) : null;
    }

    /* ③ 展示：有日期的桶按写入序取前 days；「日期不明」桶永排最后且不占额度。 */
    const datedRows = order.filter((r) => r.dated);
    const undatedRows = order.filter((r) => !r.dated);
    const shownDated = datedRows.slice(0, limits.days);
    const hidden = datedRows.length - shownDated.length;
    const rows = shownDated.concat(undatedRows);

    const bits = [];
    bits.push(datedRows.length + ' 天有日期');
    const withMoodBuckets = rows.filter((r) => r.mainMood).length;
    if (withMoodBuckets > 0) bits.push(withMoodBuckets + ' 天有心情快照');
    if (entriesWithoutMood > 0) bits.push(entriesWithoutMood + ' 篇没记心情');
    if (undatedRows.length > 0) bits.push(undatedRows.length + ' 天日期不明');
    if (malformed > 0) bits.push(malformed + ' 篇条目形状不对');
    if (hidden > 0) bits.push('另有 ' + hidden + ' 天未列出');

    return {
        available: true,
        why: '',
        bucketCount: order.length,
        shown: rows.length,
        hidden,
        datedBuckets: datedRows.length,
        undatedBuckets: undatedRows.length,
        entriesWithMood,
        entriesWithoutMood,
        malformed,
        rows: Object.freeze(rows.map((r) => Object.freeze({
            key: r.key,
            dated: r.dated,
            dayLabel: r.dayLabel,
            diaryCount: r.diaryCount,
            mainMood: r.mainMood
        }))),
        limits,
        note: bits.join(' · ')
    };
}

/** 一行读数：三态可分辨，且不把「没记心情」说成「心情平稳」。 */
export function moodTrendLine(t) {
    const r = isObj(t) ? t : null;
    if (!r) return '心情趋势：读数缺失';
    if (!r.available) return '心情趋势：日记条目形状不对（不是数组）';
    if (r.why === 'no-entries') return '心情趋势：还没有日记';
    if (!r.bucketCount) return '心情趋势：日记都是空条目，铺不出趋势';
    const withMood = r.entriesWithMood > 0;
    const head = '心情趋势：' + r.datedBuckets + ' 天有日记';
    if (!withMood) {
        return head + ' · 一篇都没记心情（旧日记没有快照，不回填）';
    }
    return head + ' · ' + r.entriesWithMood + ' 篇有心情快照' +
        (r.entriesWithoutMood > 0 ? ' · ' + r.entriesWithoutMood + ' 篇没记' : '');
}
