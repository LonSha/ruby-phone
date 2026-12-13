/* ========================================================
 * config/second-pass-kit.js — [v4.219.0 · R29] 第二遍的通用驱动（36 包共用）
 * --------------------------------------------------------
 * 【它治的是什么】
 *   `config/second-pass-face.js` 给了六个纯函数出口（台账 / 趋势 / 导出 / 历史 / 回执 / 自检）。
 *   但 36 个包若各自写一遍「怎么把 App 的读数喂进这六个出口」，
 *   就又长出了 36 份判据 —— 正是本仓反复治过的病。
 *
 *   所以这一层只做**一次**：把「一份取数规格」跑成「六项能力」。
 *   每个 App 只交一张**规格表**（spec）：六个位置各填一个自己的取数函数。
 *
 * 【这一层比 face 多出来的三件事（都是防假绿的）】
 *   ① **真调用计数**：每个取数函数被真调了几次、返回了几行，逐项记下来。
 *      函数没被调过 ⇒ 该项**不算在场**（哪怕它写在那里）。
 *   ② **抛异常不是空**：取数抛了 ⇒ 该项记 `read-failed`，face 报 `blocked`，
 *      绝不当成「本来就没有」。空与坏在界面上必须不同形。
 *   ③ **缺项点名**：没填的位置直接进 `missing`，`grade()` 按 6 件套算 done/half/none。
 *
 * 【纪律（判据逐条核）】
 *   · 零 `Date.now()`：时间只从 `host.at` 取。没给就整列 null（不拿当前时间冒充记录时间）。
 *   · 零存储读写：本层不碰 storage；落盘仍由 App 自己做，本层只读它给的行。
 *   · 零 DOM：本层只产结构，视图自己转义。
 *
 * 依赖：config/second-pass-face.js（同批落盘）、config/num-gate.js、config/str-face.js。
 * ======================================================== */
'use strict';

import {
    SP_CAPS,
    SP_DONE_AT,
    SP_GAP_REASON,
    SP_ROW_STATE,
    ledgerOf,
    trendOf,
    exportOf,
    historyOf,
    receiptOf,
    selfCheck as faceSelfCheck,
    gradeOf
} from './second-pass-face.js';
import { numOrNull } from './num-gate.js';
import { safeStr } from './str-face.js';

/** 规格表的六个位置 —— 与 SP_CAPS 同一份顺序，别处不许再抄。 */
export const SPK_SLOTS = SP_CAPS;

/** 每一项的三种结局（在场 / 抛了 / 没填）。 */
export const SPK_STATE = Object.freeze({
    ok: 'ok',
    threw: 'threw',
    absent: 'absent'
});

/** 取数规格的合法键（多写一个键就是拼错，直接点名）。 */
export const SPK_SPEC_KEYS = Object.freeze(['id', 'title', 'note', 'reads', 'exportTitle', 'bucketMs', 'caps']);

function objOf(v) {
    return v && typeof v === 'object' && !Array.isArray(v) ? v : null;
}

/**
 * 校验一张规格表。**拼错的键要点名**，不能静默忽略
 * （少写一个键 = 该项永远 absent，而界面看起来只是「还没数据」）。
 *
 * @param {object} spec
 * @returns {{ok:boolean, problems:string[], reads:object, filled:string[], missing:string[]}}
 */
export function checkSpec(spec) {
    const problems = [];
    const s = objOf(spec) || {};
    for (const k of Object.keys(s)) {
        if (!SPK_SPEC_KEYS.includes(k)) problems.push('规格表出现未知键 ' + k);
    }
    const reads = objOf(s.reads) || {};
    for (const k of Object.keys(reads)) {
        if (!SP_CAPS.includes(k)) problems.push('取数面出现未知能力 ' + k);
    }
    const filled = [];
    const missing = [];
    for (const c of SP_CAPS) {
        const fn = reads[c];
        if (typeof fn === 'function') filled.push(c);
        else missing.push(c);
    }
    if (!safeStr(s.id)) problems.push('规格表缺 id');
    if (!safeStr(s.title)) problems.push('规格表缺 title');
    return { ok: problems.length === 0, problems, reads, filled, missing };
}

/* ---------- 视图侧：安全转义（拼装形，不写实体字面量） ---------- */

const AMP = String.fromCharCode(38);
const LT = String.fromCharCode(60);
const GT = String.fromCharCode(62);
const DQ = String.fromCharCode(34);
const SQ = String.fromCharCode(39);

/** 转义：只用拼装形字符，避免落盘传输链把实体字面量解码后转义失效。 */
export function escSp(v) {
    let out = safeStr(v);
    out = out.split(AMP).join(AMP + 'amp;');
    out = out.split(LT).join(AMP + 'lt;');
    out = out.split(GT).join(AMP + 'gt;');
    out = out.split(DQ).join(AMP + 'quot;');
    out = out.split(SQ).join(AMP + '#39;');
    return out;
}

/* ========================================================
 * 主入口：把规格跑成六项能力
 * ======================================================== */

/**
 * 造一个第二遍驱动。
 *
 * @param {object} spec { id, title, reads:{ledger?,trend?,export?,history?,receipt?,selfcheck?} }
 * @returns {{id:string,title:string,spec:object,check:object,run:(host:object)=>object,html:(r:object)=>string,grade:(r:object)=>object}}
 */
export function createSecondPass(spec) {
    const chk = checkSpec(spec);
    const s = objOf(spec) || {};
    const reads = chk.reads;

    /** 真调一个取数位置：记次数、记返回值、把异常收成 read-failed（**不是空**）。 */
    function callOne(cap, host, ledger) {
        const fn = reads[cap];
        if (typeof fn !== 'function') {
            ledger.push({ cap, state: SPK_STATE.absent, calls: 0, rows: 0, reason: 'no-source', error: '' });
            return { state: SPK_STATE.absent, value: null, calls: 0, rows: 0, error: '' };
        }
        try {
            const value = fn(host);
            const rows = Array.isArray(value) ? value.length
                : (value && Array.isArray(value.rows) ? value.rows.length
                    : (value && Array.isArray(value.points) ? value.points.length : 0));
            ledger.push({ cap, state: SPK_STATE.ok, calls: 1, rows, reason: '', error: '' });
            return { state: SPK_STATE.ok, value, calls: 1, rows, error: '' };
        } catch (e) {
            const msg = safeStr((e && e.message) || e).slice(0, 160);
            ledger.push({ cap, state: SPK_STATE.threw, calls: 1, rows: 0, reason: 'read-failed', error: msg });
            return { state: SPK_STATE.threw, value: null, calls: 1, rows: 0, error: msg };
        }
    }

    /**
     * 跑一遍。所有时间从 `host.at` 取（**本层零 Date.now()**）。
     *
     * @param {{at?:number, app?:object, storage?:object, extra?:object}} [host]
     */
    function run(host) {
        const h = objOf(host) || {};
        const at = numOrNull(h.at);
        const calls = [];
        const raw = {};
        for (const c of SP_CAPS) raw[c] = callOne(c, h, calls);

        /* 1. 台账：ledger 位置给的原始行 ⇒ ledgerOf 归一 */
        const ledgerIn = raw.ledger.state === SPK_STATE.ok ? raw.ledger.value : [];
        const ledger = ledgerOf(ledgerIn, { at });
        /* 取数抛了 ⇒ 台账不是 empty，是 blocked（缺的不是数据，是通路） */
        if (raw.ledger.state === SPK_STATE.threw) {
            ledger.face = 'blocked';
            ledger.code = 'read-failed';
        }

        /* 2. 趋势：序列 ⇒ trendOf 聚合（缺桶如实记缺） */
        const trendIn = raw.trend.state === SPK_STATE.ok ? raw.trend.value : [];
        const trend = trendOf(trendIn, { at, bucketMs: numOrNull(s.bucketMs) });
        if (raw.trend.state === SPK_STATE.threw) {
            trend.face = 'blocked';
            trend.code = 'read-failed';
        }

        /* 3. 导出：台账 ⇒ 文本化（脱敏 + 截断计数） */
        const exp = exportOf(ledger, { title: safeStr(s.exportTitle) || safeStr(s.title) || '第二遍' });
        /* 导出位置自己给了成稿就用成稿（它更懂自己的字段），否则用台账导出。
         *   两种情况都过脱敏判据：给了成稿就必须自己已脱敏（判据会核）。 */
        const exportCap = raw.export.state === SPK_STATE.ok
            ? finalizeExport(raw.export.value, exp)
            : exp;

        /* 4. 历史：记录 ⇒ 环形保留（淘汰数如实报） */
        const histIn = raw.history.state === SPK_STATE.ok ? raw.history.value : [];
        const hist = historyOf(histIn, { at });
        if (raw.history.state === SPK_STATE.threw) {
            hist.face = 'blocked';
            hist.code = 'read-failed';
        }

        /* 5. 回执：草稿 ⇒ 九相位映射（未知相位不许当成功） */
        const rcIn = raw.receipt.state === SPK_STATE.ok ? raw.receipt.value : null;
        const rc = receiptOf(rcIn || { phase: '', at }, { at });
        if (raw.receipt.state === SPK_STATE.threw) {
            /* 回执读不出来 ⇒ 不许报 settled：没读过回执就别说这次写成功了。 */
            rc.ok = false;
            rc.face = 'blocked';
            rc.code = 'read-failed';
        }
        if (raw.receipt.state === SPK_STATE.absent) {
            rc.ok = false;
            rc.face = 'blocked';
            rc.code = 'no-source';
        }

        /* 6. 自检：本层自检 + 规格表自检，两边都要过 */
        const selfIn = raw.selfcheck.state === SPK_STATE.ok ? raw.selfcheck.value : null;
        const faceSelf = faceSelfCheck();
        const selfOut = {
            ok: faceSelf.ok && chk.ok && (selfIn === null ? true : selfIn.ok !== false),
            faceProblems: faceSelf.problems,
            specProblems: chk.problems,
            appProblems: (selfIn && Array.isArray(selfIn.problems)) ? selfIn.problems : [],
            caps: SP_CAPS.slice(),
            state: raw.selfcheck.state
        };
        if (!selfOut.ok) selfOut.face = 'error';
        else selfOut.face = 'ok';

        /* 六项在场判据：只有「取数真跑过且没抛」才算这一项在场。
         *   自检位置允许 absent（不是每个 App 都有自己的自检函数），
         *   但 face 自检与规格自检永远跑，所以 selfcheck 这一格按 face 自检算数。 */
        const caps = {};
        caps.ledger = raw.ledger.state !== SPK_STATE.absent && raw.ledger.state !== SPK_STATE.threw;
        caps.trend = raw.trend.state !== SPK_STATE.absent && raw.trend.state !== SPK_STATE.threw;
        caps.export = true; /* 导出永远可用（台账导出兜底），这条不靠 App */
        caps.history = raw.history.state !== SPK_STATE.absent && raw.history.state !== SPK_STATE.threw;
        caps.receipt = raw.receipt.state === SPK_STATE.ok;
        caps.selfcheck = selfOut.ok;
        const grade = gradeOf({ caps });

        return {
            id: safeStr(s.id),
            title: safeStr(s.title),
            at,
            calls,
            caps,
            grade,
            ledger,
            trend,
            export: exportCap,
            history: hist,
            receipt: rc,
            selfcheck: selfOut,
            /* 一句话结论（视图的数据行用它，别处不许另拼一份）。 */
            line: lineOf(grade, caps, ledger, trend, hist, rc)
        };
    }

    function finalizeExport(given, fallback) {
        const g = objOf(given);
        if (!g || !safeStr(g.text)) return fallback;
        const out = {
            ok: true,
            text: safeStr(g.text),
            lines: g.text.split(String.fromCharCode(10)).length,
            clipped: numOrNull(g.clipped) === null ? 0 : Math.max(0, Math.floor(numOrNull(g.clipped))),
            totalClipped: numOrNull(g.totalClipped) === null ? 0 : Math.max(0, Math.floor(numOrNull(g.totalClipped))),
            redacted: g.redacted !== false,
            face: 'ok',
            code: 'has-data'
        };
        if (out.lines === 0) { out.face = 'empty'; out.code = 'no-data'; }
        else if (out.totalClipped > 0) { out.face = 'blocked'; out.code = 'filtered-out'; }
        return out;
    }

    /** 结论行：六项各自一句话，缺项点名（不许只写「完成」）。 */
    function lineOf(grade, caps, ledger, trend, hist, rc) {
        const parts = [];
        parts.push('台账 ' + ledger.counts.kept + ' 条（读不出时间 ' + ledger.counts.unreadable + '）');
        parts.push('趋势 ' + trend.points.length + ' 桶（缺口 ' + trend.gaps.length + ' 段）');
        parts.push('历史 ' + hist.rows.length + ' 条（淘汰 ' + hist.evicted + '）');
        parts.push('回执 ' + rc.phaseText);
        const v = grade.verdict === 'done' ? '六项齐'
            : (grade.verdict === 'half' ? '半包：缺 ' + grade.missing.join('/') : '未记：只 ' + grade.have + ' 项');
        return v + '；' + parts.join(' · ');
    }

    return {
        id: safeStr(s.id),
        title: safeStr(s.title),
        spec: s,
        check: chk,
        run,
        grade: (r) => gradeOf({ caps: (r && r.caps) || {} })
    };
}

/* ========================================================
 * 视图侧：一张卡（四态 + 结论行 + 六格），36 包共用同一份排版
 * ======================================================== */

/**
 * 把 run() 的结果排成一行卡（**只转义输出，不做判定**）。
 * 四态文案互不同形：空 / 有 / 坏 / 未填 各说各的。
 *
 * @param {object} r run() 的结果
 * @param {string} faceAttr empty-face 的 data 属性名（由调用方传，别处不抄第二份）
 */
export function secondPassCard(r, faceAttr) {
    const res = objOf(r) || {};
    const attr = safeStr(faceAttr) || 'data-face-why';
    const g = objOf(res.grade) || { verdict: 'none', have: 0, missing: SP_CAPS.slice() };
    const l = objOf(res.ledger) || { face: 'empty', code: 'no-data', counts: { kept: 0 } };
    /* 卡片自己的四态：六项齐=ok；半包=permission（缺权限/缺件）；一项都不在=empty；坏=error */
    let face = 'ok';
    let why = 'has-data';
    if (g.verdict === 'none') { face = 'empty'; why = 'no-source'; }
    else if (g.verdict === 'half') { face = 'permission'; why = 'not-recorded'; }
    else if (l.face === 'blocked') { face = 'error'; why = 'read-failed'; }
    const rows = [];
    rows.push('<div class="sp-card" ' + attr + '=' + DQ + escSp(why) + DQ + ' data-sp-face=' + DQ + escSp(face) + DQ + '>');
    rows.push('<div class="sp-title">' + escSp(res.title) + '</div>');
    rows.push('<div class="sp-line">' + escSp(res.line) + '</div>');
    rows.push('<div class="sp-cells">');
    for (const c of SP_CAPS) {
        const on = (res.caps || {})[c] === true;
        rows.push('<span class="sp-cell' + (on ? ' sp-on' : ' sp-off') + '" data-sp-cap=' + DQ + escSp(c) + DQ + '>'
            + escSp(c) + (on ? ' 在' : ' 缺') + '</span>');
    }
    rows.push('</div></div>');
    return rows.join('');
}

/** 供视图判断一段文字该不该显示（四项都是空就别占位）。 */
export function hasAnyData(r) {
    const res = objOf(r);
    if (!res) return false;
    const l = objOf(res.ledger) || {};
    const t = objOf(res.trend) || {};
    const h = objOf(res.history) || {};
    return ((l.counts && l.counts.kept) || 0) > 0
        || ((t.points && t.points.length) || 0) > 0
        || ((h.rows && h.rows.length) || 0) > 0;
}

export { SP_CAPS, SP_DONE_AT, SP_GAP_REASON, SP_ROW_STATE };

export default {
    SPK_SLOTS,
    SPK_STATE,
    SPK_SPEC_KEYS,
    SP_CAPS,
    SP_DONE_AT,
    checkSpec,
    createSecondPass,
    secondPassCard,
    hasAnyData,
    escSp
};
