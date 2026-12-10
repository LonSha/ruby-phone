/* ============================================================
 * apps/keyboard/setup-face.js — R28-BO15「输入法能设，草稿能看见」
 * ------------------------------------------------------------
 * 计划原文是 `keyboard setup`。执行前勘误：这个 App 没有键盘布局（predict-face 已经
 *   记过这件事），它的「设置」只能是口癖表与草稿的**可调项与读数**。
 *
 * 【真缝在哪】三条，都是「东西在，人看不见」：
 *   · `keyboard-app.js` 早就有 `saveDraft()` / `clearDraft()`，草稿也真落盘到
 *     `ime_draft_v1` —— 但视图里**一个草稿入口都没有**：用户永远存不进也看不到，
 *     那个键只有 App 自己读自己写。
 *   · 候选条数、排序口径全是写死的（`KB_LIMITS.maxCandidates` 直接用在
 *     `predictCandidates` 里），用户无从调整，也无从知道当前是什么口径。
 *     （首版还想加「区分大小写」一格，但内核 `norm()` 恒定小写归一 —— 那是假设置，已删。）
 *   · 没有任何命中统计：哪条口癖常被联想出来、哪条从来没用上，看不见 ——
 *     而口癖表是可以加到 64 条的长表，长表没有统计就只是堆着。
 *
 * 本面六件事：
 *   ① `SETUP_DEFAULTS` + `normalizeSetup`  设置归一（候选条数 / 排序口径 / 对照表开关）
 *   ② `setupOf` / `setSetupOf`             读设置与改设置（非法值逐字段点名，不静默取默认）
 *   ③ `draftOf`                            草稿读数（长度 / 余量 / 超限 / 三态）
 *   ④ `usageOf`                            命中统计（每条命中几次、从没命中过、陈旧 id）
 *   ⑤ `orderOf`                            按当前口径排序（稳定排序 + 报被截掉的条数）
 *   ⑥ `exportOf`                           导出（人读摘要 + 机读 JSON，坏档与空档不同形）
 *
 * 六条纪律：
 *   1. **设置非法值不许静默取默认**：给 `maxCandidates: 99` 要报 `out-of-range` 并指出是哪一格，
 *      不许悄悄按 4 存下去（那是「设置成功了」，用户下次看是 4，不知道自己被改了）。
 *   2. **归一化必须幂等**：`normalizeSetup` 跑两遍结果一致（R28-BO12 起的老账）。
 *   3. **草稿「超限」与「空」是两件事**：超限是 `over`（存不进去，内核整份拒收不截断），
 *      空是 `empty`（还没写）。塌成一格会让用户以为「写了但没存上」。
 *   4. **「从没命中过」与「没有记录」分面**：没有命中记录是 `unknown`，
 *      有记录但某条零次才是「没用上」—— 前者是没数据，后者是有结论。
 *   5. **排序必须稳定**：同分保持原表顺序，不许因为排序抖动让界面每次刷新换位置。
 *   6. **导出要能说哪一格没读出来**：词表不是数组就是坏档，输出 `ok:false`，
 *      不许拿空表冒充「你没有口癖」。
 *
 * 诚实边界：本面只算不写（storage 与 promptBlock 仍归 App），不碰 DOM、不取墙钟。
 *   它证明的是「设置与读数成对」，不证明真机上输入法体验因此变好。
 * ============================================================ */
'use strict';
import { KB_LIMITS, KB_REJECT, DEFAULT_SLANGS, normalizeProfile } from './keyboard-data.js';
/* 取值 / 取串 / 列与对象三件一律走全仓唯一实现，本面不写第二份。 */
import { numOrNull } from '../../config/num-gate.js';
import { toStr } from '../../config/text-face.js';
import { safeArr as listOf, plainObj as isPlain } from '../../config/array-face.js';
export const SETUP_VERSION = 1;
export const ORDER_MODES = Object.freeze(['custom', 'usage']);
export const SETUP_DEFAULTS = Object.freeze({
    maxCandidates: KB_LIMITS.maxCandidates,
    order: 'custom',
    showShadow: true,
});
const FIELD_TEXT = Object.freeze({
    maxCandidates: '候选条数',
    order: '排序口径',
    showShadow: '逐条对照表',
});
const WHY_TEXT = Object.freeze({
    'out-of-range': '超出范围',
    'not-number': '不是数字',
    'not-boolean': '不是 true / false',
    'not-string': '不是文字',
    'unknown-order': '不是认得的排序口径',
});
/** 一格非法值的人话。 */
export function fieldText(field, why) {
    const f = FIELD_TEXT[toStr(field)] || toStr(field);
    const w = WHY_TEXT[toStr(why)] || toStr(why);
    return f + '：' + w;
}
/** 归一。**幂等**：归一结果再归一一次逐字段一致（纪律 2）。 */
export function normalizeSetup(raw) {
    const out = {
        version: SETUP_VERSION,
        maxCandidates: SETUP_DEFAULTS.maxCandidates,
        order: SETUP_DEFAULTS.order,
        showShadow: SETUP_DEFAULTS.showShadow,
    };
    if (!isPlain(raw)) return { setup: out, rejected: [] };
    const rejected = [];
    const mc = numOrNull(raw.maxCandidates);
    if (mc !== null) {
        if (mc >= 1 && mc <= KB_LIMITS.maxCandidates) out.maxCandidates = Math.floor(mc);
        else rejected.push({ field: 'maxCandidates', why: 'out-of-range' });
    } else if (raw.maxCandidates !== undefined && raw.maxCandidates !== null) {
        rejected.push({ field: 'maxCandidates', why: 'not-number' });
    }
    if (typeof raw.order === 'string') {
        if (ORDER_MODES.indexOf(raw.order) >= 0) out.order = raw.order;
        else rejected.push({ field: 'order', why: 'unknown-order' });
    } else if (raw.order !== undefined) rejected.push({ field: 'order', why: 'not-string' });
    if (typeof raw.showShadow === 'boolean') out.showShadow = raw.showShadow;
    else if (raw.showShadow !== undefined) rejected.push({ field: 'showShadow', why: 'not-boolean' });
    return { setup: out, rejected: rejected };
}
/** 读设置：`ok` 只说「没有格子被拒」。 */
export function setupOf(stored) {
    const n = normalizeSetup(stored);
    return {
        ok: n.rejected.length === 0,
        setup: n.setup,
        rejected: n.rejected,
        line: lineOfSetup(n.setup),
    };
}
function lineOfSetup(s) {
    return '候选 ' + String(s.maxCandidates) + ' 条 · '
        + (s.order === 'usage' ? '按命中次数排' : '按原表顺序') + ' · '
        + (s.showShadow ? '显示逐条对照' : '不显示对照');
}
/**
 * 改设置。**任一格非法就整单拒**（纪律 1）——不许「合法的存了、非法的悄悄按默认」。
 * @returns {{ok:boolean, reason:string, setup:object, rejected:Array, noop:boolean, line:string}}
 */
export function setSetupOf(stored, patch) {
    const cur = normalizeSetup(stored).setup;
    const p = isPlain(patch) ? patch : {};
    const merged = Object.assign({}, cur, p);
    const n = normalizeSetup(merged);
    if (n.rejected.length) {
        return {
            ok: false, reason: 'bad-field', setup: cur, rejected: n.rejected, noop: false,
            line: '没改成：' + n.rejected.map(function (r) { return fieldText(r.field, r.why); }).join(' / '),
        };
    }
    const same = n.setup.maxCandidates === cur.maxCandidates
        && n.setup.order === cur.order
        && n.setup.showShadow === cur.showShadow;
    return {
        ok: true, reason: '', setup: n.setup, rejected: [], noop: same,
        line: same ? '设置没变（本来就是这一档）' : ('设置改成：' + lineOfSetup(n.setup)),
    };
}
/** 草稿读数。三态：`empty`（还没写）/ `ok`（能存）/ `over`（超限，存不进去）。 */
export function draftOf(draft) {
    const text = (typeof draft === 'string') ? draft : '';
    const max = KB_LIMITS.maxDraftLen;
    const length = text.length;
    const left = Math.max(0, max - length);
    if (!length) {
        return {
            state: 'empty', text: '', length: 0, left: left, max: max,
            line: '草稿是空的（空 ≠ 存失败）',
            summary: '草稿可以留在键盘里跨会话：存一份，下次换会话回来还在。',
        };
    }
    if (length > max) {
        return {
            state: 'over', text: text, length: length, left: 0, max: max,
            line: '超了 ' + String(length - max) + ' 字（上限 ' + String(max) + '）：存不进去',
            summary: '内核 `checkDraft` 对超长是**整份拒收**、不静默截断 —— 所以这一档必须说「存不进去」，'
                + '不能说「存了一半」。删到 ' + String(max) + ' 字以内再存。',
        };
    }
    return {
        state: 'ok', text: text, length: length, left: left, max: max,
        line: '草稿 ' + String(length) + ' 字 · 还能写 ' + String(left) + ' 字',
        summary: '草稿只存在这一台的会话里（`ime_draft_v1`），不进对话、不进注入。',
    };
}
/** 命中统计。三态：`empty`（词表空）/ `unknown`（还没有命中记录）/ `ok`。 */
export function usageOf(usage, slangs) {
    const list = listOf(slangs).map(toStr).filter(Boolean);
    const table = isPlain(usage) ? usage : {};
    if (!list.length) {
        return {
            state: 'empty', total: 0, hitKinds: 0, dead: [], deadCount: 0, stale: [], counts: {},
            line: '词表是空的：没有可统计的条目。',
            summary: '空表 ≠ 全都没用上：前者是「还没加」，后者是「加了没联想出来」。',
        };
    }
    const counts = {};
    let total = 0;
    let hitKinds = 0;
    for (const s of list) {
        const n = numOrNull(table[s]);
        const c = (n !== null && n > 0) ? Math.floor(n) : 0;
        counts[s] = c;
        total += c;
        if (c > 0) hitKinds += 1;
    }
    const dead = list.filter(function (s) { return counts[s] === 0; });
    const stale = Object.keys(table).filter(function (k) { return list.indexOf(k) < 0; });
    if (total === 0) {
        return {
            state: 'unknown', total: 0, hitKinds: 0, dead: [], deadCount: 0, stale: stale, counts: counts,
            line: '还没有命中记录（不是「一条都没被联想出来」，是还没记过）',
            summary: '命中次数只在本机会话里累计；没记过的时候读不出「哪条没用上」，也读不出「哪条最常用」。',
        };
    }
    return {
        state: 'ok', total: total, hitKinds: hitKinds, dead: dead, deadCount: dead.length,
        stale: stale, counts: counts,
        line: '命中合计 ' + String(total) + ' 次 · 用过 ' + String(hitKinds) + ' 条 · 没用上 ' + String(dead.length) + ' 条'
            + (stale.length ? (' · 陈旧记录 ' + String(stale.length) + ' 条') : ''),
        summary: dead.length
            ? ('有 ' + String(dead.length) + ' 条口癖从来没被联想出来过：它们不是「不好用」，是**当前前缀规则下**'
                + '一次都没匹配上。要么改短一点，要么它们只是备着。')
            : '每条口癖都至少被联想出来过一次。',
    };
}
/** 按设置的口径排序。`custom` 原序；`usage` 按命中次数降序且**稳定**（纪律 5）。 */
export function orderOf(slangs, setup, usage) {
    const list = listOf(slangs).map(toStr).filter(Boolean);
    const s = normalizeSetup(setup).setup;
    const u = isPlain(usage) ? usage : {};
    const rows = list.map(function (name, i) {
        const n = numOrNull(u[name]);
        return { name: name, count: (n !== null && n > 0) ? Math.floor(n) : 0, index: i };
    });
    if (s.order === 'usage') {
        rows.sort(function (a, b) {
            if (b.count !== a.count) return b.count - a.count;
            return a.index - b.index;
        });
    }
    const head = rows.slice(0, s.maxCandidates).map(function (r) { return r.name; });
    return {
        order: s.order,
        rows: rows,
        names: rows.map(function (r) { return r.name; }),
        head: head,
        cutCount: Math.max(0, rows.length - head.length),
        line: (s.order === 'usage' ? '按命中次数排' : '按原表顺序')
            + ' · 前 ' + String(head.length) + ' 条会进候选'
            + (rows.length > head.length ? ('（另有 ' + String(rows.length - head.length) + ' 条被截在候选外）') : ''),
    };
}
/** 导出：人读摘要 + 机读 JSON。坏档不冒充空表（纪律 6）。 */
export function exportOf(slangs, draft, setup, usage) {
    const norm = normalizeProfile({ slangs: slangs });
    if (!norm.ok) {
        return { ok: false, reason: 'bad-shape', text: '', json: '', lines: [] };
    }
    const s = normalizeSetup(setup).setup;
    const dr = draftOf(draft);
    const us = usageOf(usage, norm.slangs);
    const lines = ['【输入法设置】'];
    lines.push(lineOfSetup(s));
    lines.push('口癖 ' + String(norm.slangs.length) + ' / ' + String(KB_LIMITS.maxProfile) + ' 条');
    lines.push('草稿：' + dr.line);
    lines.push('命中：' + us.line);
    if (us.deadCount) lines.push('没用上：' + us.dead.join(' / '));
    const json = JSON.stringify({
        version: SETUP_VERSION,
        setup: s,
        slangs: norm.slangs,
        draft: dr.text,
        usage: us.counts,
    }, null, 2);
    return { ok: true, reason: '', text: lines.join('\n'), json: json, lines: lines, draft: dr, usage: us };
}
/** 面自检。 */
export function setupSelfCheck() {
    const problems = [];
    /* 纪律 2：幂等 */
    const n1 = normalizeSetup({ maxCandidates: 2, order: 'usage' });
    const n2 = normalizeSetup(n1.setup);
    if (JSON.stringify(n1.setup) !== JSON.stringify(n2.setup)) problems.push('idempotent');
    if (n2.rejected.length !== 0) problems.push('idempotent-reject');
    /* 纪律 1：非法值点名且不落库 */
    const bad = setSetupOf({}, { maxCandidates: 99 });
    if (bad.ok !== false || bad.reason !== 'bad-field') problems.push('bad-field');
    if (bad.setup.maxCandidates !== KB_LIMITS.maxCandidates) problems.push('bad-field-silent');
    if (!bad.line.includes('候选条数')) problems.push('bad-field-line');
    if (setSetupOf({}, { order: 'nope' }).ok !== false) problems.push('bad-order');
    if (setSetupOf({}, { showShadow: 'yes' }).ok !== false) problems.push('bad-bool');
    /* 改设置：合法值生效，同值 noop */
    const okSet = setSetupOf({}, { maxCandidates: 2 });
    if (!okSet.ok || okSet.setup.maxCandidates !== 2) problems.push('set');
    if (setSetupOf(okSet.setup, { maxCandidates: 2 }).noop !== true) problems.push('set-noop');
    /* 纪律 3：草稿三态不同形 */
    if (draftOf('').state !== 'empty') problems.push('draft-empty');
    if (draftOf('你好').state !== 'ok') problems.push('draft-ok');
    const over = draftOf('x'.repeat(KB_LIMITS.maxDraftLen + 3));
    if (over.state !== 'over' || over.left !== 0) problems.push('draft-over');
    if (!over.line.includes('超了 3 字')) problems.push('draft-over-line');
    /* 纪律 4：没记录与零命中分面 */
    if (usageOf({}, ['a']).state !== 'unknown') problems.push('usage-unknown');
    const us = usageOf({ a: 3, stale1: 1 }, ['a', 'b']);
    if (us.state !== 'ok' || us.total !== 3 || us.hitKinds !== 1) problems.push('usage-ok');
    if (us.deadCount !== 1 || us.dead[0] !== 'b') problems.push('usage-dead');
    if (us.stale[0] !== 'stale1') problems.push('usage-stale');
    /* 纪律 5：稳定排序（同分保持原序） */
    const ord = orderOf(['a', 'b', 'c'], { order: 'usage', maxCandidates: 2 }, { a: 1, b: 1, c: 5 });
    if (ord.names.join(',') !== 'c,a,b') problems.push('order-stable');
    if (ord.head.length !== 2 || ord.cutCount !== 1) problems.push('order-head');
    /* 纪律 6：坏档不冒充空表 */
    if (exportOf('nope', '', {}, {}).ok !== false) problems.push('export-bad');
    const ex = exportOf(['笨蛋'], '草稿', {}, {});
    if (!ex.ok || ex.text.indexOf('输入法设置') < 0) problems.push('export');
    if (JSON.parse(ex.json).slangs.length !== 1) problems.push('export-json');
    const line = '输入法设置：' + lineOfSetup(n1.setup);
    return { ok: problems.length === 0, problems: problems, line: line };
}
export { DEFAULT_SLANGS, KB_REJECT };