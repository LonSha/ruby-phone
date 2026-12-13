/* ========================================================
 * config/second-pass-face.js — [v4.219.0 · R29] 第二遍：把「写了但到不了」的面接到能点的地方
 * --------------------------------------------------------
 * 【这一刀治的是什么（修前实测处境）】
 *   `scripts/dead-method-baseline.json` 钉着 372 个方法名在**全仓除声明行外零出现**。
 *   它们不是没写，是**写完了没有任何入口**：读出值、算出表、备好回执，然后没人调。
 *   于是界面上一片「还没有内容」，而真正的读侧出口躺在 App 里没人用。
 *
 * 【为什么先建一个共享套件，而不是 36 个 App 各写一遍】
 *   36 包要的是同一批子能力（台账 / 趋势 / 导出 / 历史 / 回执 / 自检）。
 *   每包各写一份 = 第二套判据，正是本仓反复治过的病。
 *   所以这里只做**一次**：把「一次第二遍」拆成六个可复用的纯函数出口，
 *   各 App 只提供自己的**取数函数**与**落盘函数**。
 *
 * 【六个出口（每个 App 都靠这六个才可能算 done）】
 *   1. ledgerOf(rows, opts)      台账：逐行归一 + 计数 + 覆盖
 *   2. trendOf(series, opts)     趋势：按时间桶聚合，缺桶如实记缺（不补 0）
 *   3. exportOf(ledger, opts)    导出：文本化 + 脱敏 + 截断，逐项报被砍了什么
 *   4. historyOf(records, opts)  历史：环形保留 + 逐条时间 + 淘汰数
 *   5. receiptOf(draft, opts)    回执：映射 write-receipt 九相位，只写账不抄正文
 *   6. selfCheck()               自检：六项各自在场、且四态文案互不同形
 *
 * 【四条纪律（判据会逐条核）】
 *   A. **读不到就是 null，不是 0**：`num-gate.js` 的 numOrNull 是唯一入口。
 *   B. **不编数**：缺桶 / 缺项 / 缺时间，一律如实标记 `missing`，不拿 0 或当前时间填。
 *   C. **回执只写账**：不抄任何正文；正文只出现在导出里，且过脱敏。
 *   D. **墙钟只从入参取**：本模块零 `Date.now()`（判据会扫源码）。
 *
 * 依赖：config/num-gate.js、config/str-face.js、config/write-receipt.js（都已存在）。
 * ======================================================== */
'use strict';

import { numOrNull } from './num-gate.js';
import { safeStr } from './str-face.js';
import {
    RECEIPT_PHASES,
    PHASE_UNKNOWN_TEXT,
    phaseOf,
    phaseText,
    phaseSettled,
    isReceiptPhase
} from './write-receipt.js';

/* ---------- 常量：全部冻结，判据按字面量核 ---------- */

/** 台账一次最多记多少行（超过给淘汰数，**不整本清空**）。 */
export const SP_LEDGER_CAP = 200;
/** 历史环形保留上限。 */
export const SP_HISTORY_CAP = 20;
/** 趋势桶数上限（多于此按最旧淘汰，并说出淘汰了几个）。 */
export const SP_TREND_CAP = 24;
/** 导出单行字符上限（超了截断并标记）。 */
export const SP_EXPORT_LINE_MAX = 200;
/** 导出总字符上限。 */
export const SP_EXPORT_TOTAL_MAX = 20000;

/** 台账行的三态（读得到 / 读不到 / 不该有）。 */
export const SP_ROW_STATE = Object.freeze({
    ok: 'ok',
    unreadable: 'unreadable',
    dropped: 'dropped'
});

/** 缺口的四种理由（比「缺」更细，处置各不相同）。 */
export const SP_GAP_REASON = Object.freeze({
    'no-source': '没有取数面',
    'read-failed': '取数失败',
    'not-recorded': '那一刻没有记录',
    'filtered-out': '被条件筛掉了'
});

/** 六项子能力的名字（自检与台账都用这一份，别处不许再抄一遍）。 */
export const SP_CAPS = Object.freeze(['ledger', 'trend', 'export', 'history', 'receipt', 'selfcheck']);

/** 判定「这一包算不算 done」的门槛：六项端到端可用。 */
export const SP_DONE_AT = 6;

/* ---------- 内部小工具 ---------- */

function objOf(v) {
    return v && typeof v === 'object' && !Array.isArray(v) ? v : null;
}

function arrOf(v) {
    return Array.isArray(v) ? v : [];
}

/** 时间归一：只认有限数（毫秒）或可解析的 ISO 串；其余 null（不拿当前时间补）。 */
function timeOf(v) {
    const n = numOrNull(v);
    if (n !== null) return Math.floor(n);
    const s = safeStr(v);
    if (!s) return null;
    const t = Date.parse(s);
    return Number.isFinite(t) ? t : null;
}

/** 深拷贝一层（行对象不带引用出去，调用方改不到账本）。 */
function rowCopy(r) {
    const o = objOf(r);
    if (!o) return null;
    const out = {};
    for (const k of Object.keys(o)) {
        const v = o[k];
        out[k] = (v && typeof v === 'object') ? JSON.parse(JSON.stringify(v)) : v;
    }
    return out;
}

/* ========================================================
 * 出口 1：台账
 * ======================================================== */

/**
 * 把一批行归一成台账。
 *
 * @param {Array} rows 原始行（任意形状；非对象行记 dropped 并保留原位）
 * @param {{cap?:number, keyOf?:(row:any,index:number)=>string, at?:number}} [opts]
 * @returns {{ok:boolean, rows:Array, counts:object, dropped:number, truncated:number, face:string, code:string}}
 */
export function ledgerOf(rows, opts) {
    const o = opts || {};
    const cap = numOrNull(o.cap) === null ? SP_LEDGER_CAP : Math.max(1, Math.floor(numOrNull(o.cap)));
    const keyFn = typeof o.keyOf === 'function' ? o.keyOf : null;
    const list = arrOf(rows);
    const out = [];
    let dropped = 0;
    let unreadable = 0;
    for (let i = 0; i < list.length; i++) {
        const copy = rowCopy(list[i]);
        if (copy === null) {
            dropped++;
            /* 被丢掉的行**占一位**：写五行读三行而界面上看不出少两行，
             *   正是本仓最贵的那种「静默少一条」。 */
            out.push({ state: SP_ROW_STATE.dropped, at: null, key: '', label: '（这一行读不出来）', raw: null });
            continue;
        }
        let key = '';
        if (keyFn) {
            try { key = safeStr(keyFn(copy, i)); } catch (_e) { key = ''; }
        }
        const at = timeOf(copy.at != null ? copy.at : copy.time);
        if (at === null) unreadable++;
        out.push({
            state: at === null ? SP_ROW_STATE.unreadable : SP_ROW_STATE.ok,
            at,
            key,
            label: safeStr(copy.label != null ? copy.label : (copy.title != null ? copy.title : key)),
            raw: copy
        });
    }
    let truncated = 0;
    let kept = out;
    if (out.length > cap) {
        truncated = out.length - cap;
        /* 保留**最近**的 cap 条：台账是回看用的，先扔最旧的。 */
        kept = out.slice(out.length - cap);
    }
    const counts = {
        total: list.length,
        kept: kept.length,
        ok: kept.filter((r) => r.state === SP_ROW_STATE.ok).length,
        unreadable: kept.filter((r) => r.state === SP_ROW_STATE.unreadable).length,
        dropped: kept.filter((r) => r.state === SP_ROW_STATE.dropped).length,
        truncated
    };
    /* 四态：一条都没有 = empty；有但全都读不出时间 = blocked（不是 empty）。 */
    let face = 'ok';
    let code = 'has-data';
    if (list.length === 0) { face = 'empty'; code = 'no-data'; }
    else if (counts.ok === 0) { face = 'blocked'; code = 'locked'; }
    return { ok: counts.ok > 0, rows: kept, counts, dropped, truncated, face, code };
}

/* ========================================================
 * 出口 2：趋势
 * ======================================================== */

/**
 * 按时间桶聚合序列。**缺桶如实记缺，不补 0**（补 0 会让「那天没记」长成「那天是 0」）。
 *
 * @param {Array} series [{at, value}] 或 [[at, value]]
 * @param {{bucketMs?:number, cap?:number, sum?:boolean}} [opts]
 */
export function trendOf(series, opts) {
    const o = opts || {};
    const bucketMs = numOrNull(o.bucketMs) === null ? 86400000 : Math.max(1, Math.floor(numOrNull(o.bucketMs)));
    const cap = numOrNull(o.cap) === null ? SP_TREND_CAP : Math.max(1, Math.floor(numOrNull(o.cap)));
    const useSum = o.sum === true;
    const list = arrOf(series);
    const buckets = new Map();
    let unreadable = 0;
    for (const it of list) {
        let at = null, val = null;
        if (Array.isArray(it)) {
            at = timeOf(it[0]); val = numOrNull(it[1]);
        } else {
            const ob = objOf(it);
            if (ob) { at = timeOf(ob.at != null ? ob.at : ob.time); val = numOrNull(ob.value != null ? ob.value : ob.v); }
        }
        if (at === null || val === null) { unreadable++; continue; }
        const slot = Math.floor(at / bucketMs) * bucketMs;
        if (!buckets.has(slot)) buckets.set(slot, { at: slot, values: [] });
        buckets.get(slot).values.push(val);
    }
    const slots = [...buckets.values()].sort((a, b) => a.at - b.at);
    const points = slots.map((s) => ({
        at: s.at,
        value: useSum ? s.values.reduce((a, b) => a + b, 0) : s.values[s.values.length - 1],
        n: s.values.length
    }));
    /* 缺口：相邻两桶之间空了几格，逐段说出（不是「有缺口」一句话）。 */
    const gaps = [];
    for (let i = 1; i < points.length; i++) {
        const step = Math.round((points[i].at - points[i - 1].at) / bucketMs);
        if (step > 1) {
            gaps.push({
                from: points[i - 1].at,
                to: points[i].at,
                missing: step - 1,
                reason: 'not-recorded'
            });
        }
    }
    let truncated = 0;
    let kept = points;
    if (points.length > cap) {
        truncated = points.length - cap;
        kept = points.slice(points.length - cap);
    }
    const first = kept.length ? kept[0].value : null;
    const last = kept.length ? kept[kept.length - 1].value : null;
    return {
        ok: kept.length > 0,
        points: kept,
        gaps,
        unreadable,
        truncated,
        bucketMs,
        first,
        last,
        /* 变化量：只有两端都读得到才给，否则 null（不拿 0 当「没变化」）。 */
        delta: (first === null || last === null) ? null : last - first,
        face: kept.length ? 'ok' : (list.length ? 'blocked' : 'empty'),
        code: kept.length ? 'has-data' : (list.length ? 'locked' : 'no-data')
    };
}

/* ========================================================
 * 出口 3：导出
 * ======================================================== */

/** 默认脱敏：把长串里的疑似秘密键名打码（只认键名，不改值里的正常文本）。 */
export const SP_SECRET_HINTS = Object.freeze(['token', 'secret', 'password', 'apikey', 'api_key', 'authorization', 'cookie']);

function redactLine(line) {
    const s = safeStr(line);
    let out = s;
    for (const h of SP_SECRET_HINTS) {
        /* 只处理 `key: value` / `key=value` 形态，避免把正文里的普通词打掉。 */
        const re = new RegExp('(' + h + '\\s*[:=]\\s*)([^\\s,;]+)', 'gi');
        out = out.replace(re, (_m, p1) => p1 + '***');
    }
    return out;
}

/**
 * 把台账导成文本。**逐项报被砍了什么**，不静默截断。
 *
 * @param {{rows:Array}} ledger ledgerOf 的结果
 * @param {{title?:string, lineMax?:number, totalMax?:number, redact?:boolean}} [opts]
 */
export function exportOf(ledger, opts) {
    const o = opts || {};
    const lineMax = numOrNull(o.lineMax) === null ? SP_EXPORT_LINE_MAX : Math.max(16, Math.floor(numOrNull(o.lineMax)));
    const totalMax = numOrNull(o.totalMax) === null ? SP_EXPORT_TOTAL_MAX : Math.max(64, Math.floor(numOrNull(o.totalMax)));
    const doRedact = o.redact !== false;
    const rows = arrOf(ledger && ledger.rows);
    const title = safeStr(o.title) || '第二遍台账';
    const lines = [];
    let clipped = 0;
    for (const r of rows) {
        const at = r && r.at != null ? new Date(r.at).toISOString() : '时间读不出';
        const raw = at + '  ' + safeStr(r && r.label);
        const line = doRedact ? redactLine(raw) : raw;
        if (line.length > lineMax) {
            clipped++;
            lines.push(line.slice(0, lineMax) + '…（截断）');
        } else {
            lines.push(line);
        }
    }
    const head = title + '（' + lines.length + ' 条）';
    let text = head;
    let totalClipped = 0;
    for (const l of lines) {
        if (text.length + l.length + 1 > totalMax) { totalClipped++; continue; }
        text += '\n' + l;
    }
    return {
        ok: lines.length > 0,
        text,
        lines: lines.length,
        clipped,
        totalClipped,
        redacted: doRedact,
        /* 被砍就得说：全砍光了还说 ok 就是假成功。 */
        face: lines.length === 0 ? 'empty' : (totalClipped > 0 ? 'blocked' : 'ok'),
        code: lines.length === 0 ? 'no-data' : (totalClipped > 0 ? 'filtered-out' : 'has-data')
    };
}

/* ========================================================
 * 出口 4：历史
 * ======================================================== */

/**
 * 环形历史：新的进、旧的出，**淘汰数如实报**。
 *
 * @param {Array} records
 * @param {{cap?:number, key?:string, now?:number}} [opts]
 */
export function historyOf(records, opts) {
    const o = opts || {};
    const cap = numOrNull(o.cap) === null ? SP_HISTORY_CAP : Math.max(1, Math.floor(numOrNull(o.cap)));
    const list = arrOf(records).map(rowCopy).filter((x) => x !== null);
    const withAt = list.map((r) => ({ at: timeOf(r.at != null ? r.at : r.time), row: r }));
    /* 时间读不出的排最前（它们最可能是旧的脏数据，不该挤掉新的）。 */
    withAt.sort((a, b) => (a.at === null ? -1 : a.at) - (b.at === null ? -1 : b.at));
    const evicted = Math.max(0, withAt.length - cap);
    const kept = withAt.slice(evicted);
    return {
        ok: kept.length > 0,
        rows: kept.map((x) => ({ at: x.at, row: x.row })),
        evicted,
        cap,
        unreadable: kept.filter((x) => x.at === null).length,
        face: kept.length ? 'ok' : 'empty',
        code: kept.length ? 'has-data' : 'no-data'
    };
}

/* ========================================================
 * 出口 5：回执
 * ======================================================== */

/**
 * 把一次第二遍的结局写成回执。**只写账，不抄正文**。
 *
 * @param {{phase?:string, cap?:string, wrote?:number, kept?:number, note?:string, at?:number}} draft
 */
export function receiptOf(draft, opts) {
    const o = opts || {};
    const d = objOf(draft) || {};
    const rawPhase = safeStr(d.phase);
    const phase = isReceiptPhase(rawPhase) ? rawPhase : phaseOf([]);
    const at = timeOf(d.at != null ? d.at : o.at);
    const wrote = numOrNull(d.wrote);
    const kept = numOrNull(d.kept);
    return {
        ok: phaseSettled(phase),
        phase,
        phaseText: phaseText(phase) || PHASE_UNKNOWN_TEXT,
        cap: safeStr(d.cap),
        wrote: wrote === null ? null : Math.floor(wrote),
        kept: kept === null ? null : Math.floor(kept),
        at,
        /* note 是**给人看的短句**，不是正文：长度设上限，超了截断（回执不是导出）。 */
        note: safeStr(d.note).slice(0, 120),
        phasesKnown: RECEIPT_PHASES.length,
        face: phaseSettled(phase) ? 'ok' : 'blocked',
        code: phaseSettled(phase) ? 'has-data' : 'locked'
    };
}

/* ========================================================
 * 出口 6：自检
 * ======================================================== */

/**
 * 六项自检：每项都用真入参跑一遍，且**四态文案必须互不同形**。
 * 判据会调它；App 的接线自检也调它（同一份口径，不抄第二遍）。
 */
export function selfCheck() {
    const problems = [];

    /* 1. 台账：空 / 有 / 全读不出时间 三态不同形 */
    const l0 = ledgerOf([]);
    const l1 = ledgerOf([{ at: 1000, label: 'a' }]);
    const l2 = ledgerOf([{ label: 'b' }]);
    if (l0.face !== 'empty') problems.push('台账空档必须报 empty（实 ' + l0.face + '）');
    if (l1.face !== 'ok') problems.push('台账有行必须报 ok（实 ' + l1.face + '）');
    if (l2.face !== 'blocked') problems.push('台账全读不出时间必须报 blocked 而不是 empty（实 ' + l2.face + '）');
    if (l1.rows.length !== 1 || l1.rows[0].at !== 1000) problems.push('台账行必须原样保留时间');
    /* 丢弃行必须占位 */
    const l3 = ledgerOf([null, { at: 1 }]);
    if (l3.rows.length !== 2) problems.push('被丢掉的行必须占一位（实 ' + l3.rows.length + '）');
    if (l3.dropped !== 1) problems.push('丢弃计数必须报出来（实 ' + l3.dropped + '）');

    /* 2. 趋势：缺桶如实记缺，不补 0 */
    const t = trendOf([[0, 1], [3 * 86400000, 5]], { bucketMs: 86400000 });
    if (t.points.length !== 2) problems.push('趋势桶数错（实 ' + t.points.length + '）');
    if (t.gaps.length !== 1 || t.gaps[0].missing !== 2) problems.push('缺口必须报出缺了几格（实 ' + JSON.stringify(t.gaps) + '）');
    if (t.points.some((p) => p.value === 0)) problems.push('缺桶不许补 0');
    const t0 = trendOf([]);
    if (t0.face !== 'empty') problems.push('趋势空档必须报 empty');
    if (trendOf([[1, null]]).face !== 'blocked') problems.push('趋势全读不出必须报 blocked');

    /* 3. 导出：脱敏 + 截断都要说 */
    const ex = exportOf(l1, { redact: true });
    if (!ex.ok || !ex.text.includes('a')) problems.push('导出必须包含台账行');
    const exSecret = exportOf(ledgerOf([{ at: 1, label: 'token: abc123' }]), {});
    if (exSecret.text.includes('abc123')) problems.push('导出必须脱敏疑似秘密');
    const exClip = exportOf(ledgerOf([{ at: 1, label: 'x'.repeat(500) }]), { lineMax: 32 });
    if (exClip.clipped !== 1) problems.push('截断必须计数（实 ' + exClip.clipped + '）');

    /* 4. 历史：淘汰数如实报 */
    const h = historyOf(Array.from({ length: 30 }, (_v, i) => ({ at: i, label: 'r' + i })), { cap: 20 });
    if (h.rows.length !== 20) problems.push('历史保留条数错（实 ' + h.rows.length + '）');
    if (h.evicted !== 10) problems.push('历史淘汰数错（实 ' + h.evicted + '）');

    /* 5. 回执：未知相位不许当成功 */
    const r0 = receiptOf({ phase: 'made-up' });
    if (r0.ok) problems.push('未知相位不许判成功');
    const r1 = receiptOf({ phase: RECEIPT_PHASES[RECEIPT_PHASES.length - 1] });
    if (!r1.ok) problems.push('终态相位必须判成功');

    /* 6. 六项名字齐备 */
    if (SP_CAPS.length !== SP_DONE_AT) problems.push('六项子能力清单与门槛不一致');
    if (SP_DONE_AT !== 6) problems.push('done 门槛必须是 6');

    return { ok: problems.length === 0, problems, caps: SP_CAPS.slice() };
}

/**
 * 把「一个 App 的第二遍」判成 done / half / 未记。
 *
 * @param {{caps?:object}} input 每项是否可用（布尔）
 * @returns {{verdict:'done'|'half'|'none', have:number, missing:string[]}}
 */
export function gradeOf(input) {
    const o = objOf(input) || {};
    const caps = objOf(o.caps) || {};
    const missing = [];
    let have = 0;
    for (const c of SP_CAPS) {
        if (caps[c] === true) have++;
        else missing.push(c);
    }
    /* 六项齐才算 done；3~5 项是 half（必须点名缺项）；少于 3 项不记。 */
    const verdict = have >= SP_DONE_AT ? 'done' : (have >= 3 ? 'half' : 'none');
    return { verdict, have, missing };
}

export default {
    SP_LEDGER_CAP,
    SP_HISTORY_CAP,
    SP_TREND_CAP,
    SP_EXPORT_LINE_MAX,
    SP_EXPORT_TOTAL_MAX,
    SP_ROW_STATE,
    SP_GAP_REASON,
    SP_CAPS,
    SP_DONE_AT,
    SP_SECRET_HINTS,
    ledgerOf,
    trendOf,
    exportOf,
    historyOf,
    receiptOf,
    selfCheck,
    gradeOf
};