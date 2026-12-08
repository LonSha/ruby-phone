/* ============================================================
 * apps/album/this-day-face.js — R27-X2「往年今日」纯面（只读、纯函数）
 * ------------------------------------------------------------
 * 计划 X2 原文：「相册只有现在有什么，没有同一天往年发生过什么」。
 *   ① 内核：按拍摄月日聚合同日条目，跨年也聚；
 *   ② 面：相册顶部一张「往年今日」卡，点开列往年同日照片；
 *   ③ 持久化：已读记录随存档走。
 *
 * 本件只做 ①（纯折参与分组）。「今天」由调用方从**剧情钟唯一取数口**
 *   （`storyNowMs(win)`）传入 `nowMs`；照片日期只认 `storyAt`（与相册全册
 *   `storyStampOfAlbumPhoto` 同一条剧情轨，**不回退墙钟 createdAt**）。
 *   ——「今天」与「这张照片哪天」若各算一套，就会有第二个真源；本件只吃已算好的口。
 *
 * 三态**不同形**（本仓纪律：不许把「读不到今天」写成「往年没有照片」）：
 *   · unknown —— 拿不到剧情今天（nowMs 为 null）：不能说成 empty；
 *   · empty   —— 拿到了今天，但往年这一天确实没照片；
 *   · ok      —— 有 N 张，按年份倒序分组。
 * ============================================================ */
'use strict';
import { storyStampOfAlbumPhoto } from '../../config/album-story-face.js';
import { numOrNull } from '../../config/num-gate.js';

const pad2 = (n) => String(n).padStart(2, '0');

/** 毫秒 → 本地 {y,m,d}（读不到即 null，绝不补墙钟）。 */
function todayParts(nowMs) {
    const n = numOrNull(nowMs);
    if (n === null || n <= 0) return null;
    const d = new Date(n);
    if (Number.isNaN(d.getTime())) return null;
    return { y: d.getFullYear(), m: d.getMonth() + 1, day: d.getDate() };
}

/**
 * 往年今日取数（纯读）。
 * @param {Array} images 相册影像（`getMedia()` 的产物，带 `storyAt` / `path`）
 * @param {{nowMs:(number|null)}} opts `nowMs` = 剧情今天的毫秒（`storyNowMs(win)`；读不到传 null）
 * @returns {{state:'ok'|'empty'|'unknown', today:object|null, key:string,
 *            count:number, years:Array, items:Array, line:string}}
 */
export function thisDayFace(images, opts) {
    const o = (opts && typeof opts === 'object') ? opts : {};
    const list = Array.isArray(images) ? images : [];
    const today = todayParts(o.nowMs);
    if (!today) {
        return {
            state: 'unknown', today: null, key: '', count: 0, years: [], items: [],
            line: '往年今日：读不到今天的剧情日期 —— 这不是「往年没有照片」'
        };
    }
    const key = `${today.y}-${pad2(today.m)}-${pad2(today.day)}`;
    const items = [];
    for (const image of list) {
        if (!image || typeof image !== 'object') continue;
        const stamp = storyStampOfAlbumPhoto(image);
        if (stamp.ms === null || !stamp.dateKey) continue;          // 时间不详：不按保存时间倒推
        const parts = String(stamp.dateKey).split('-');
        if (parts.length !== 3) continue;
        const y = Number(parts[0]);
        const m = Number(parts[1]);
        const d = Number(parts[2]);
        if (!y || !m || !d) continue;
        if (m === today.m && d === today.day && y < today.y) {       // 同月同日、且是往年（今年今天不算往年）
            items.push({
                path: String(image.path || ''),
                source: String(image.source || ''),
                year: y,
                yearsAgo: today.y - y,
                dateKey: stamp.dateKey
            });
        }
    }
    if (items.length === 0) {
        return {
            state: 'empty', today, key, count: 0, years: [], items: [],
            line: '往年今日：往年的这一天还没有照片'
        };
    }
    /* 按年份倒序分组（最近的往年在前）；组内保留入参顺序。 */
    const byYear = new Map();
    for (const it of items) {
        if (!byYear.has(it.year)) byYear.set(it.year, []);
        byYear.get(it.year).push(it);
    }
    const years = [...byYear.keys()].sort((a, b) => b - a).map((y) => ({
        year: y,
        yearsAgo: today.y - y,
        count: byYear.get(y).length,
        paths: byYear.get(y).map((it) => it.path)
    }));
    const span = (years.length === 1)
        ? `${years[0].yearsAgo} 年前`
        : `${years[0].yearsAgo}~${years[years.length - 1].yearsAgo} 年前`;
    return {
        state: 'ok', today, key, count: items.length, years, items,
        line: `往年今日：${items.length} 张 · ${span} · 共 ${years.length} 个年份`
    };
}

/**
 * 已读态判定（纯函数）。
 * `storedKey` = 存档里记的「已读到哪一天」；`todayKey` = 今天的日期键（`YYYY-MM-DD`）。
 *   · `todayKey` 为空（拿不到今天）⇒ unknown（不许判成未读去催已读）；
 *   · `storedKey === todayKey` ⇒ read；
 *   · 其余 ⇒ unread。
 */
export function thisDayReadState(storedKey, todayKey) {
    const today = String(todayKey == null ? '' : todayKey).trim();
    if (!today) return 'unknown';
    const stored = String(storedKey == null ? '' : storedKey).trim();
    return stored === today ? 'read' : 'unread';
}

/** 自检：真跑判据（三态不同形 + 往年口径），不是数常量。 */
export function thisDaySelfCheck() {
    const problems = [];
    const mk = (path, storyAt) => ({ path, storyAt });
    const todayMs = new Date(2026, 11, 8, 12, 0, 0).getTime(); // 2026-12-08 本地
    const imgs = [
        mk('a', new Date(2025, 11, 8, 9, 0, 0).getTime()),   // 去年同日 ✔
        mk('b', new Date(2023, 11, 8, 10, 0, 0).getTime()),  // 前年同日 ✔
        mk('c', new Date(2026, 11, 8, 11, 0, 0).getTime()),  // 今年同日 ✘（今年今天不算往年）
        mk('d', new Date(2025, 11, 9, 9, 0, 0).getTime()),   // 去年次日 ✘
        mk('e', null)                                         // 时间不详 ✘
    ];
    const ok = thisDayFace(imgs, { nowMs: todayMs });
    if (ok.state !== 'ok') problems.push('同月同日跨年应有往年照片');
    if (ok.count !== 2) problems.push('只应命中去年+前年两张，实际 ' + ok.count);
    if (!ok.years.every((y, i, arr) => i === 0 || arr[i - 1].year > y.year)) problems.push('年份必须倒序');
    if (ok.key !== '2026-12-08') problems.push('今天键应为 2026-12-08，实际 ' + ok.key);
    const empty = thisDayFace([mk('x', new Date(2025, 5, 1).getTime())], { nowMs: todayMs });
    if (empty.state !== 'empty') problems.push('没有往年同日应为 empty');
    const unknown = thisDayFace(imgs, { nowMs: null });
    if (unknown.state !== 'unknown') problems.push('拿不到今天应为 unknown');
    /* 三态不同形：unknown / empty / ok 两两不同。 */
    if (new Set([unknown.state, empty.state, ok.state]).size !== 3) problems.push('三态必须互不相同');
    /* 已读态。 */
    if (thisDayReadState('2026-12-08', '2026-12-08') !== 'read') problems.push('同一天应为 read');
    if (thisDayReadState('2026-12-07', '2026-12-08') !== 'unread') problems.push('不同天应为 unread');
    if (thisDayReadState('', '2026-12-08') !== 'unread') problems.push('空存档应为 unread');
    if (thisDayReadState('x', '') !== 'unknown') problems.push('无今天键应为 unknown');
    return { problems };
}

export default { thisDayFace, thisDayReadState, thisDaySelfCheck };
