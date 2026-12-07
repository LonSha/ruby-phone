/* ========================================================
 * accessdesk/audit-face.js — [v3.59.0 · R27-O9] 读数有没有、动作留没留痕
 *
 * 前提第 6 次被改写：计划写「门禁留痕」，实测这 App 是**无障碍操作台**
 *   （档位 / 主题 / 紧凑 / 放大排版），没有门禁、没有通行记录。
 * 但「留痕」这个词在这里有真对象：用户在本页点过什么，现在**什么都不留**。
 * 加上下面三条，构成这一片的四件事（都是「读数有没有」的问题）：
 *
 *   ① 读数没取到 → `counts` 兜底成 {ok:0,fail:0,unknown:0,empty:0}，
 *      页面照印「成功 0 / 失败 0 / 未知 0 / 空 0」—— **没数被写成了全是零**。
 *   ② `focusRing` 没取到 → `'unknown'` 直接 esc 到页上，用户读到的是英文机器码。
 *   ③ 自检只印 `slice(0,3)`，不说还有几条（与 O8 同一个病，一并治）。
 *   ④ 动作无留痕：点了「保存档位」成功没成功，刷新一下就没了。
 *
 * 只读（除 journalAdd 返回新数组以外无副作用）；不写 storage、不碰 DOM。
 * ======================================================== */
'use strict';
import { toStr } from '../../config/text-face.js';

export const JOURNAL_MAX = 20;

/* 本会话读数：**先答「有没有数」再答「数是多少」**。
 * host 缺席或 counts 缺席都算「没取到」，此时四格一律给 null，不给 0，
 * 页面据此说「还没取到」而不是「全是 0」。 */
export function countsOf(host, counts) {
    /* hasHost 只问「宿主在不在」：允许传对象也允许传布尔 ——
     *   内核那边算好的是 !!host，若这里要求对象，布尔进来就会被判成缺席，
     *   于是页面永远印「读数还没取到」（这个坑写判据时真踩到了）。 */
    const hasHost = !!host;
    const c = (hasHost && counts && typeof counts === 'object') ? counts : null;
    const num = (v) => (typeof v === 'number' && Number.isFinite(v)) ? v : null;
    const out = {
        state: c ? 'present' : 'absent',
        ok: c ? num(c.ok) : null,
        fail: c ? num(c.fail) : null,
        unknown: c ? num(c.unknown) : null,
        empty: c ? num(c.empty) : null
    };
    /* 有一格缺失也算「部分没数」：宁可说缺，不要拿 0 顶上。 */
    if (c && (out.ok === null || out.fail === null || out.unknown === null || out.empty === null)) out.state = 'partial';
    return out;
}

export function countsText(countsOut) {
    const c = countsOut || {};
    if (c.state === 'absent') return '读数还没取到 —— 这不是「成功 0 / 失败 0」';
    if (c.state === 'partial') return '读数只到一部分（缺的那格不当 0 算）';
    return '成功 ' + String(c.ok) + ' / 失败 ' + String(c.fail) + ' / 未知 ' + String(c.unknown) + ' / 空 ' + String(c.empty);
}

/* 焦点环：三个已知值各有名字，'unknown' 与任何认不出的值都必须说「取不到 / 不认识」，
 * 不许把 'unknown' 这个键名原样端给用户。 */
const FOCUS_RING_TEXT = Object.freeze({
    always: '常显（增强档）',
    auto: '跟随浏览器默认（标准档）',
    none: '没有焦点环'
});

export function focusRingOf(code) {
    const c = toStr(code);
    if (!c) return { code: '', ok: false, tone: 'muted', text: '焦点环读数还没取到' };
    if (c === 'unknown') return { code: c, ok: false, tone: 'muted', text: '焦点环读数还没取到（不是「没有焦点环」）' };
    if (FOCUS_RING_TEXT[c]) return { code: c, ok: true, tone: 'ok', text: FOCUS_RING_TEXT[c] };
    return { code: c, ok: false, tone: 'muted', text: '认不出的焦点环取值：' + c };
}

/* 自检问题：共 N 项 / 显示 3 项 / 另有几项 —— 与 caphealth 同一条纪律。 */
export function problemsOf(selfCheck, limit) {
    const sc = (selfCheck && typeof selfCheck === 'object') ? selfCheck : {};
    const all = Array.isArray(sc.problems) ? sc.problems.map(String) : [];
    const cap = (typeof limit === 'number' && limit > 0) ? Math.floor(limit) : 3;
    return {
        rows: all,
        shown: all.slice(0, cap),
        hidden: Math.max(0, all.length - cap),
        total: all.length,
        bad: all.length > 0,
        ran: typeof sc.states === 'number' || typeof sc.levels === 'number' || typeof sc.bands === 'number'
    };
}

/* ---------- 动作留痕（内存态，不落盘） ---------- */
/* 一条痕迹只说四件事：点了什么、带什么值、成了没成、咽喉原话。
 * 不带时间戳：本 App 内核零时间（时间会让判据不可深比较），序号足够分清先后。 */
export function journalEntryOf(action, value, result, seq) {
    const r = (result && typeof result === 'object') ? result : {};
    return {
        seq: typeof seq === 'number' ? seq : 0,
        action: toStr(action),
        value: toStr(value),
        ok: r.ok === true,
        note: toStr(r.note)
    };
}

/* 追加并截断（返回**新数组**，不改原数组；最近的排前面）。 */
export function journalAdd(entries, entry, max) {
    const list = Array.isArray(entries) ? entries : [];
    const cap = (typeof max === 'number' && max > 0) ? Math.floor(max) : JOURNAL_MAX;
    const next = [entry].concat(list);
    return { rows: next.slice(0, cap), dropped: Math.max(0, next.length - cap) };
}

/* 留痕读数：空与「有记录」分开；掉出去几条要说出来。 */
export function journalOf(entries, limit, dropped) {
    const list = Array.isArray(entries) ? entries : [];
    const cap = (typeof limit === 'number' && limit > 0) ? Math.floor(limit) : 5;
    const shown = list.slice(0, cap);
    let ok = 0;
    let fail = 0;
    for (const e of shown) { if (e && e.ok === true) ok++; else fail++; }
    return {
        rows: shown,
        total: list.length,
        hidden: Math.max(0, list.length - cap),
        dropped: Number(dropped) > 0 ? Number(dropped) : 0,
        ok: ok, fail: fail,
        empty: list.length === 0,
        text: list.length ? ('最近 ' + String(shown.length) + ' 条：成 ' + String(ok) + ' / 未成 ' + String(fail)
            + (list.length > cap ? ('（另有 ' + String(list.length - cap) + ' 条更早的没列出）') : ''))
            : '这一次会话里还没有动作（不是「什么都没发生」——是还没点过）'
    };
}

export function journalLineOf(e) {
    const it = e || {};
    return (it.ok === true ? '成' : '未成') + ' · ' + (it.action || '?') + (it.value ? (' = ' + it.value) : '') + (it.note ? (' · ' + it.note) : '');
}