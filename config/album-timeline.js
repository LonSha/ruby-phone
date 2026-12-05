/* ========================================================
 * config/album-timeline.js — [P4-9] 相册时间线索引（纯判据）
 * --------------------------------------------------------
 * 【这一刀治的是什么（有真实实现现场）】
 *   `config/album-story-face.js`（v4.154.0 R21-X4）已经把照片按**剧情日**切好组、
 *   把「时间不详」单独成组，`apps/album/album-view.js:renderStoryDaySections` 也在渲染它。
 *   但用户打开图库看到的是**一串没有纵深的日块**：
 *     · 这册子一共跨了哪些月、每个月多少张 —— 答不出；
 *     · 哪一天拍得最多 —— 答不出；
 *     · 最早 / 最晚各是哪天 —— 答不出（只能一路往下滑到底）；
 *     · 「时间不详」到底有几张 —— 只在组头的一个数字里，翻过去就看不见了。
 *   分组是「有」的，**索引是「没有」的** —— 长册子只能靠手指滑。
 *
 * 【本模块做什么（只做展示判据，不重算任何时间判定）】
 *   把影像清单读成一份可渲染的时间线索引：
 *     · `months`：按月卷（`YYYY-MM`）聚合，每卷带**只列出有照片的那几天**的日条目；
 *     · `span`：最早 / 最晚剧情日 + 「有照片的天数」；
 *     · `busiest`：照片最多的那一天（并列取较早那天）；
 *     · `undated`：时间不详的张数 —— **单列**，永不并进任何月卷。
 *
 * 【纪律（与 P4-5/P4-6/P4-7/P4-8 同一套）】
 *   · **判定不重写**：谁算「时间不详」只问 `album-story-face.storyStampOfAlbumPhoto`；
 *     本模块不碰 `createdAt`（墙钟），**绝不**拿保存时间倒推拍摄日期。
 *   · **不补空桶**：没有照片的月、没有照片的日**不生成** 0 张条目；
 *     `span` 只报「有照片的天数」，不推断「中间缺了几天」。
 *   · **缺失不填 0**：一张有日期的照片都没有时 `span` / `busiest` 是 `null`，
 *     不写成「跨 0 天」；`undated` 单独计数，不被算进 `dated`。
 *   · **三态不同形**：`bad-input`（清单读不到）/ `empty`（读得到，一张也没有）/ `ready`。
 *   · **截断只影响显示**：月卷 / 日条目超上限时另报 `hidden`，`monthsAll` 照实给。
 *   · **不编相对词**：月卷 label 只写「2044年10月」，不写「本月 / 最近」——
 *     当前剧情钟与照片日期未必同期，写了就是冒充。
 *
 * 【形态】纯函数、零依赖（只借相册桥与数值门），不读 DOM、不写盘、不读时钟。
 * ======================================================== */

'use strict';

import { numOrNull } from './num-gate.js';
import { storyStampOfAlbumPhoto, UNDATED_DAY_KEY } from './album-story-face.js';

/** 显示上限（只影响显示，不影响计数）。 */
export const ALBUM_TIMELINE_LIMITS = Object.freeze({
    months: 6,
    daysPerMonth: 8
});

/** 给了 0 抬到 floor（而不是回退默认）。 */
function limitOf(v, fallback, floor) {
    const n = numOrNull(v);
    if (n === null) return fallback;
    const i = Math.floor(n);
    return i < floor ? floor : i;
}

/** `YYYY-MM-DD` → `YYYY-MM`；形状不对返回空串（调用方据此计数，不猜）。 */
function monthKeyOf(dayKey) {
    const s = String(dayKey || '');
    return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s.slice(0, 7) : '';
}

/** 月卷 label：只写年月，不写「本月 / 最近」。 */
function monthLabelOf(key) {
    const m = /^(\d{4})-(\d{2})$/.exec(key);
    if (!m) return key;
    return m[1] + '年' + String(Number(m[2])) + '月';
}

/**
 * 相册时间线索引。
 *
 * @param {Array} images 影像清单（`{ storyAt, ... }`，取自 `AlbumData.getMedia()`）
 * @param {{months?:number, daysPerMonth?:number}} [opts]
 * @returns {{
 *   state:'bad-input'|'empty'|'ready',
 *   total:number, dated:number, undated:number, badDay:number,
 *   span:{firstDay:string,lastDay:string,datedDays:number}|null,
 *   months:Array<{key:string,label:string,count:number,daysAll:number,days:Array,hiddenDays:number}>,
 *   monthsAll:number, hiddenMonths:number,
 *   busiest:{dayKey:string,count:number}|null,
 *   undatedKey:string
 * }}
 */
export function albumTimeline(images, opts = {}) {
    const o = (opts && typeof opts === 'object') ? opts : {};
    const monthsLimit = limitOf(o.months, ALBUM_TIMELINE_LIMITS.months, 1);
    const daysLimit = limitOf(o.daysPerMonth, ALBUM_TIMELINE_LIMITS.daysPerMonth, 1);
    const out = {
        state: 'bad-input',
        total: 0, dated: 0, undated: 0, badDay: 0,
        span: null,
        months: [], monthsAll: 0, hiddenMonths: 0,
        busiest: null,
        undatedKey: UNDATED_DAY_KEY
    };
    // ① 清单读不到：与「一张也没有」不同形
    if (!Array.isArray(images)) return out;

    const dayCount = new Map();   // dayKey → 张数（只装有日期的）
    let dated = 0, undated = 0, badDay = 0, total = 0;
    for (const image of images) {
        if (!image || typeof image !== 'object') continue;
        total++;
        const stamp = storyStampOfAlbumPhoto(image);
        if (stamp.ms === null) { undated++; continue; }
        const dayKey = String(stamp.dateKey || '');
        if (!monthKeyOf(dayKey)) { badDay++; continue; }
        dated++;
        dayCount.set(dayKey, (dayCount.get(dayKey) || 0) + 1);
    }
    out.total = total;
    out.dated = dated;
    out.undated = undated;
    out.badDay = badDay;

    // ② 有清单但一张可读的都没有 ⇒ empty（不是「跨 0 天」）
    if (!total) { out.state = 'empty'; return out; }

    const dayKeys = Array.from(dayCount.keys()).sort();   // 升序：取首末最省事
    out.span = dayKeys.length
        ? { firstDay: dayKeys[0], lastDay: dayKeys[dayKeys.length - 1], datedDays: dayKeys.length }
        : null;

    // 最多张那天：并列取**较早**那天（字符串升序第一个命中的最大者）
    let busiest = null;
    for (const dayKey of dayKeys) {
        const count = dayCount.get(dayKey);
        if (!busiest || count > busiest.count) busiest = { dayKey, count };
    }
    out.busiest = busiest;

    // 月卷：只生成有照片的月；月内日条目只生成有照片的日
    const monthMap = new Map();
    for (const dayKey of dayKeys) {
        const key = monthKeyOf(dayKey);
        let m = monthMap.get(key);
        if (!m) { m = { key, label: monthLabelOf(key), count: 0, dayMap: new Map() }; monthMap.set(key, m); }
        m.count += dayCount.get(dayKey);
        m.dayMap.set(dayKey, dayCount.get(dayKey));
    }
    // 月卷降序（最近在前，与相册「新的在上」同向）；月内日条目同样降序
    const monthArr = Array.from(monthMap.values()).sort((a, b) => b.key.localeCompare(a.key));
    out.monthsAll = monthArr.length;
    const shownMonths = monthArr.slice(0, monthsLimit);
    out.hiddenMonths = Math.max(0, monthArr.length - monthsLimit);
    out.months = shownMonths.map((m) => {
        const days = Array.from(m.dayMap.entries())
            .map(([dayKey, count]) => ({ dayKey, count }))
            .sort((a, b) => b.dayKey.localeCompare(a.dayKey));
        return {
            key: m.key,
            label: m.label,
            count: m.count,
            daysAll: days.length,
            days: days.slice(0, daysLimit),
            hiddenDays: Math.max(0, days.length - daysLimit)
        };
    });

    out.state = 'ready';
    return out;
}

/**
 * 一行总述（供视图 / host 诊断）。三态各说各的话，不共用一句。
 * @param {Array} images
 * @param {object} [opts]
 */
export function albumTimelineLine(images, opts = {}) {
    try {
        const t = albumTimeline(images, opts);
        if (t.state === 'bad-input') return '时间线：照片清单读不到（这不等于相册是空的）';
        if (t.state === 'empty') return '时间线：还没有照片';
        const parts = ['共 ' + t.total + ' 张'];
        if (t.span) parts.push(t.span.datedDays + ' 天有照片（' + t.span.firstDay + ' → ' + t.span.lastDay + '）');
        else parts.push('没有一张带拍摄时刻');
        if (t.undated) parts.push(t.undated + ' 张时间不详（不按保存时间倒推）');
        if (t.busiest && t.busiest.count > 1) parts.push('最多的一天 ' + t.busiest.dayKey + ' 共 ' + t.busiest.count + ' 张');
        return '时间线：' + parts.join(' · ');
    } catch (_e) { return '时间线：读数失败（已降级）'; }
}