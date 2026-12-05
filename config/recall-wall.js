/* ========================================================
 * config/recall-wall.js — [P4-2] 回忆墙时间轴（纯判据）
 * --------------------------------------------------------
 * 【这一刀治的是什么（有真实现场）】
 *   记忆 App 的长期记忆是一条条躺在数组里的：有 `storyTime`（故事内时间）、
 *   有 `floor`（楼层）、有 `createdAt`（现实时间），但**没有任何一处按时间铺开看**。
 *   玩家想知道「我们是从哪一段开始的、中间隔了多久、最近都在干什么」，
 *   只能一条条往下翻 —— 而翻了二十条就分不清先后。
 *
 * 【这一刀的三条纪律】
 *   ① 时间锚**三态**，不是「都有时间」：故事时间（插件/上游给）、楼层（有),
 *      两个都没有 = `undated`。第三态必须单独成段并计数 ——
 *      把「时间不明」的条目塞进「最近一段」会让时间轴说谎，而且不报错。
 *   ② 段的先后**不猜故事时间的大小**：故事时间是自由文本（「第一年·春」），
 *      解析它排序就需要一套历法口径，那套口径不在本模块职责内。
 *      排序用**写入序**（数组越靠后越新）—— 这是记忆库自己的事实，
 *      而不是对故事时间的解释。
 *   ③ 截断只影响显示，**计数照实**：每段超过上限就说「另有 N 条」。
 *
 * 【形态】纯函数、零依赖（只借数值门）、不读 DOM、不写盘、不读时钟。
 * ======================================================== */

'use strict';

import { numOrNull } from './num-gate.js';

/** 显示上限（只影响显示，不影响计数）。 */
export const RECALL_WALL_LIMITS = Object.freeze({
    buckets: 8,
    itemsPerBucket: 4,
    textChars: 90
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
 * 一条记忆的时间锚。**三态**：
 *   `story`（故事时间原文）→ `floor`（第 N 楼）→ `undated`（两个都没有）。
 *   刻意不回落 `createdAt`：现实时间是「什么时候写进来的」，不是「戏里什么时候」，
 *   两者混用会出现「几十条回忆全挤在今天」的时间轴 —— 那是假的密度。
 */
export function recallAnchorOf(entry) {
    if (!isObj(entry)) return { kind: 'undated', key: 'undated', label: '时间不明' };
    const st = str(entry.storyTime);
    if (st) return { kind: 'story', key: 'story:' + st, label: st };
    const f = numOrNull(entry.floor);
    if (f !== null) return { kind: 'floor', key: 'floor:' + f, label: '第 ' + f + ' 楼' };
    return { kind: 'undated', key: 'undated', label: '时间不明' };
}

/** 情绪只做「有/无 + 标签」，不算强度分（那是 emotionTrace 的活）。 */
function emotionOf(entry) {
    const em = isObj(entry.emotion) ? entry.emotion : null;
    const label = em ? str(em.label) : '';
    return label;
}

/**
 * 把长期记忆铺成时间轴。
 *
 * @param {Array<object>} entries 记忆条目（`core.longTerm`）
 * @param {{buckets?:number, itemsPerBucket?:number, textChars?:number}} [opts]
 * @returns {{
 *   ok:boolean, buckets:Array<{key:string,label:string,kind:string,count:number,more:number,items:Array<object>}>,
 *   total:number, dated:number, undated:number, shown:number, droppedBuckets:number,
 *   limits:object, note:string
 * }}
 */
export function recallWall(entries, opts) {
    const o = isObj(opts) ? opts : {};
    const limits = Object.freeze({
        buckets: limitOf(o.buckets, RECALL_WALL_LIMITS.buckets, 1),
        itemsPerBucket: limitOf(o.itemsPerBucket, RECALL_WALL_LIMITS.itemsPerBucket, 1),
        textChars: limitOf(o.textChars, RECALL_WALL_LIMITS.textChars, 8)
    });
    const list = Array.isArray(entries) ? entries : [];
    const map = new Map();
    let dated = 0;
    let undated = 0;
    let total = 0;

    for (let i = 0; i < list.length; i++) {
        const e = list[i];
        if (!isObj(e)) continue;
        const text = str(e.content);
        if (!text) continue; /* 空正文不算一条：不是「一条空回忆」 */
        total++;
        const anchor = recallAnchorOf(e);
        if (anchor.kind === 'undated') undated++; else dated++;
        let b = map.get(anchor.key);
        if (!b) {
            b = { key: anchor.key, label: anchor.label, kind: anchor.kind, count: 0, maxIndex: -1, items: [] };
            map.set(anchor.key, b);
        }
        b.count++;
        if (i > b.maxIndex) b.maxIndex = i;
        b.items.push(Object.freeze({
            id: str(e.id),
            text: clip(text, limits.textChars),
            emotion: emotionOf(e),
            floor: numOrNull(e.floor),
            storyTime: str(e.storyTime),
            index: i
        }));
    }

    const all = Array.from(map.values());
    const datedBuckets = all.filter((b) => b.kind !== 'undated').sort((x, y) => y.maxIndex - x.maxIndex);
    const undatedBucket = all.filter((b) => b.kind === 'undated');
    /* undated 段永远排最后：它没有时间，插在时间轴中间就是编时间。 */
    const ordered = datedBuckets.concat(undatedBucket);
    const shownBuckets = ordered.slice(0, limits.buckets);
    let shown = 0;
    const buckets = shownBuckets.map((b) => {
        /* 段内也是「新→旧」：写入序靠后的在前。 */
        const sorted = b.items.slice().sort((x, y) => y.index - x.index);
        const items = sorted.slice(0, limits.itemsPerBucket);
        shown += items.length;
        return Object.freeze({
            key: b.key,
            label: b.label,
            kind: b.kind,
            count: b.count,
            more: b.count - items.length,
            items: Object.freeze(items)
        });
    });
    const droppedBuckets = ordered.length - buckets.length;

    let note;
    if (total === 0) note = '还没有长期记忆（先有沉淀才谈时间轴）';
    else if (buckets.length === 0) note = '有 ' + total + ' 条记忆，但一条都没给时间锚';
    else if (undated > 0) note = '共 ' + total + ' 条 · ' + dated + ' 条有时间锚 / ' + undated + ' 条时间不明（单独成段，不塞进任何一段）';
    else note = '共 ' + total + ' 条，全部有时间锚';
    if (droppedBuckets > 0) note += ' · 另有 ' + droppedBuckets + ' 段未显示';

    return {
        ok: true,
        buckets: Object.freeze(buckets),
        total,
        dated,
        undated,
        shown,
        droppedBuckets,
        limits,
        note
    };
}

/**
 * 一行读数。刻意把「有条目但无锚」与「完全没有记忆」分开说 ——
 * 前者要去补时间（上游/导入），后者只需再多聊几轮。
 */
export function recallWallLine(wall) {
    const w = isObj(wall) ? wall : null;
    if (!w) return '回忆墙：读数缺失';
    if (w.total === 0) return '回忆墙：还没有记忆';
    const parts = [w.buckets.length + ' 段', w.dated + ' 条有锚'];
    if (w.undated > 0) parts.push(w.undated + ' 条时间不明');
    return '回忆墙：' + parts.join(' · ') + '（共 ' + w.total + ' 条）';
}
