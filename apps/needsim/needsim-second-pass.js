/* ========================================================
 * apps/needsim/needsim-second-pass.js — [v4.219.0 · R29-CO12] 需求沙盘的第二遍
 * --------------------------------------------------------
 * 【这一包治的是什么（修前实测）】
 *   `scripts/dead-method-baseline.json` 在 `apps/needsim/` 钉着 6 条方法：
 *     levelLabelOf / moodLabelOf / actionLabelOf / wishTextOf / wishStateOf / closeMemory
 *   —— 六条都写完了、都有实现、都**除声明行外零出现**。
 *   后果不是崩溃，是**同一件事有两个出处**：
 *     · 档位文案在数据层 `needsReadout()` 里算一遍，App 侧又抄一份 `r.levelLabel`；
 *     · 心情文案在 `moodOf()` 里算一遍，`moodRow()` 又直接拿 `m.label`；
 *     · 愿望态在 `_wishState` 上，对外却没有读口；
 *     · 记忆能点开（openMemory），**不能收起**（closeMemory 无人调）。
 *   于是「数据层改词、App 侧不跟」与「点开之后取消不了」这两件事同时存在，
 *   而界面看起来一切正常 —— 本仓最贵的假绿形态。
 *
 * 【本包的处置（不是登记台账，是真接线）】
 *   ① 三条文案出口（level / mood / action）成为 App 的**唯一出词处**，数据层的同名
 *      字段不再被直接转发；
 *   ② 愿望态与愿望文案各走一个出口（wishStateOf / wishTextOf）；
 *   ③ closeMemory 接到记忆面板的「收起」按钮上（此前只有开没有关）。
 *
 * 【第二遍六项（R29 的统一门槛）】
 *   本文件把沙盘的既有读数折成 `second-pass-kit` 的六项取数面：
 *     ledger  ← 台账回执（receiptRows）
 *     trend   ← 六项需求的历史读数（记忆流里带 effects 的那些）
 *     export  ← 不给（交给台账导出兜底：沙盘的回执行本身就是给人看的文本）
 *     history ← 记忆流（时间在 at 上）
 *     receipt ← 最近一次落盘的写回执（write-receipt 的相位）
 *     selfcheck ← 沙盘自己的四态自检
 *   **一行都不新造**：全部读 App 已有的行，只做归一。
 *
 * 纪律：零 `Date.now()`（时间由调用方 `at` 给）、零存储读写、零 DOM。
 * ======================================================== */
'use strict';

import { createSecondPass } from '../../config/second-pass-kit.js';
import { numOrNull } from '../../config/num-gate.js';
import { toStr } from '../../config/text-face.js';
import { SIMS_NEED_KEYS, SIMS_WISH_STATES } from './needsim-data.js';

/** 台账回执 ⇒ 第二遍台账行（时间在 `at` 上；读不出就留空，**不填当前时间**）。 */
function receiptRowsOf(app) {
    const rows = (app && typeof app.receiptRows === 'function') ? app.receiptRows() : [];
    const out = [];
    for (const r of rows) {
        if (!r || typeof r !== 'object') { out.push(null); continue; }
        out.push({
            at: r.at,
            key: toStr(r.actionId) || toStr(r.kind),
            label: toStr(r.label),
            kind: toStr(r.kind),
            applied: r.applied,
            skipped: r.skipped,
            evicted: r.evicted,
            wrap: r.wrap
        });
    }
    return out;
}

/** 记忆流 ⇒ 趋势序列：每条的 `at` 与它的净效果均值（**没有 effects 的条目不进序列**）。 */
function memorySeriesOf(app, nowMs) {
    const rows = (app && typeof app.memoryRows === 'function') ? app.memoryRows(nowMs) : [];
    const out = [];
    for (const r of rows) {
        if (!r || typeof r !== 'object') continue;
        const eff = r.effects;
        if (!eff || typeof eff !== 'object') continue;
        let sum = 0;
        let n = 0;
        for (const k of SIMS_NEED_KEYS) {
            const v = numOrNull(eff[k]);
            if (v === null) continue;
            sum += v;
            n += 1;
        }
        /* 一条都没读到数 ⇒ 这条不进序列（不是「变化 0」）。 */
        if (!n) continue;
        out.push({ at: r.at, value: Math.round((sum / n) * 10) / 10 });
    }
    return out;
}

/** 记忆流 ⇒ 历史记录（时间在 at 上）。 */
function memoryHistoryOf(app) {
    const rows = (app && typeof app.memoryRows === 'function') ? app.memoryRows() : [];
    return rows.map((r) => ({
        at: r.at,
        label: toStr(r.title),
        text: toStr(r.text),
        auto: r.auto === true,
        ageOk: r.ageOk === true
    }));
}

/**
 * 落盘回执：读「最近一次写到底算不算写下去」。
 *   ★ 沙盘自己的 `_writeJSON` 只回布尔；这里把布尔折成 write-receipt 的相位，
 *     **不新造一套**：saved === true ⇒ written（未回读确认，不许报 confirmed），
 *     saved === false ⇒ failed，压根没有 storage ⇒ gate_failed。
 */
function writeReceiptOf(app) {
    const st = app && app.storage;
    if (!st || typeof st.set !== 'function') {
        return { phase: 'gate_failed', cap: 'needsim', wrote: null, kept: null, note: '宿主存储不可用' };
    }
    const ok = app && app._lastWriteSaved;
    const rows = (app && typeof app.receiptRows === 'function') ? app.receiptRows() : [];
    if (ok === true) {
        return { phase: 'written', cap: 'needsim', wrote: rows.length, kept: rows.length, note: '写调用已落（未回读确认）' };
    }
    if (ok === false) {
        return { phase: 'failed', cap: 'needsim', wrote: 0, kept: rows.length, note: '写调用明确失败' };
    }
    return { phase: '', cap: 'needsim', wrote: null, kept: rows.length, note: '本会话还没写过' };
}

/** 沙盘四态自检：**用真读数**判，不许只回一个 true。 */
function selfCheckOf(app) {
    const problems = [];
    const cat = (app && typeof app.catalogs === 'function') ? app.catalogs() : null;
    if (!cat) problems.push('目录读不出来');
    else {
        if (cat.tabs.length !== 6) problems.push('页签不是六页（实 ' + cat.tabs.length + '）');
        if (cat.needKeys.length !== 6) problems.push('需求不是六项（实 ' + cat.needKeys.length + '）');
    }
    /* 三条文案出口必须彼此不同形：读不出来的那一格不许长得像正常档位。 */
    const lv = app.levelLabelOf ? app.levelLabelOf('') : '';
    const md = app.moodLabelOf ? app.moodLabelOf('') : '';
    const po = app.poolTextOf ? app.poolTextOf('') : '';
    const wi = app.wishTextOf ? app.wishTextOf('') : '';
    if (lv && (lv === md || lv === po || lv === wi)) problems.push('读不出来的四类文案同形');
    const st = app.wishStateOf ? app.wishStateOf() : '';
    if (!SIMS_WISH_STATES.includes(st)) problems.push('愿望态不在四态里（实 ' + st + '）');
    /* closeMemory 必须真可调（写成但调不动 = 本包要治的那种形态）。 */
    if (typeof app.closeMemory !== 'function') problems.push('closeMemory 不在');
    return { ok: problems.length === 0, problems };
}

/**
 * 造沙盘的第二遍驱动。
 *
 * @param {object} app NeedsimApp 实例（本层只读它，不写）
 * @param {{bucketMs?:number}} [opts]
 */
export function buildNeedsimSecondPass(app, opts) {
    const o = (opts && typeof opts === 'object') ? opts : {};
    return createSecondPass({
        id: 'needsim',
        title: '需求沙盘 · 第二遍',
        exportTitle: '需求沙盘台账',
        bucketMs: numOrNull(o.bucketMs) === null ? undefined : numOrNull(o.bucketMs),
        reads: {
            ledger: () => receiptRowsOf(app),
            trend: (host) => memorySeriesOf(app, host && host.at),
            history: () => memoryHistoryOf(app),
            receipt: () => writeReceiptOf(app),
            selfcheck: () => selfCheckOf(app)
            /* export 位置**故意不填**：沙盘的回执行本身就是给人看的文本，
             *   台账导出兜底已经够；填一个「再拼一份」的出口只会造出第二个出处。 */
        }
    });
}

/**
 * 一步到位：跑一遍并把结论行给出去（视图只读这一份）。
 *
 * @param {object} app
 * @param {{at?:number}} [host]
 */
export function needsimSecondPass(app, host) {
    const driver = buildNeedsimSecondPass(app, host);
    const h = (host && typeof host === 'object') ? host : {};
    return driver.run({ at: numOrNull(h.at), app });
}

export default { buildNeedsimSecondPass, needsimSecondPass };
