/* ============================================================
 * config/engine-ledger-face.js — 「引擎账目」面（R27-O18）
 * ------------------------------------------------------------
 * O18 原文的断言是「万行无面」。实测把这句话分成两半：
 *   · **一半对**：`asset` 9402 行里 8784 行在内核层（14 个模块），面层只有 618 行；
 *     `memory` 9966 行里 6092 行在内核，面层 3874 行。
 *   · **一半错**：这两件**都有面**（`AssetView` / `MemoryView` + `GraphView`），
 *     不是「没有界面」，而是「界面撑不起内核的量」。
 *
 * 所以这一面不画新内容，只把账摆出来 —— 并且摆的是**可复核的数**（`config/engine-ledger.js`，
 *   由 `tools/gen_engine_ledger.mjs` 生成，`--check` 会在漂移时红）。
 *   这是 O18 第 2 条要的那句「如实说明」，只不过做成了机器算的，不是人写的散文。
 *
 * 三态：账目里没有这个 App = `unknown`（**不是「零内核」**）；有账目 = `ok`。
 * ============================================================ */
'use strict';
import { ENGINE_LEDGER } from './engine-ledger.js';
import { numOrNull } from './num-gate.js';

const pct = (part, whole) => {
    const p = numOrNull(part);
    const w = numOrNull(whole);
    if (p === null || w === null || w <= 0) return null;
    return Math.round((p / w) * 1000) / 10;
};

/**
 * 单个 App 的引擎账目。
 * @param {string} appId
 * @param {object} [ledger] 账目表（默认用生成物；测试可注入）
 */
export function engineLedgerFace(appId, ledger = ENGINE_LEDGER) {
    const table = (ledger && typeof ledger === 'object') ? ledger : {};
    const id = String(appId || '');
    const entry = table[id];
    if (!entry || !entry.face || !entry.kernel) {
        return {
            ok: false,
            state: 'unknown',
            appId: id,
            rows: [],
            unconsumed: [],
            unconsumedTotal: null,
            line: '账目里没有「' + (id || '未指定') + '」这一格',
            summary: '没有账目 ≠ 没有内核：它可能整个 App 都在面层（没有独立内核模块），'
                + '也可能只是还没被 `tools/gen_engine_ledger.mjs` 收进账。两种都不许写成「零内核」。',
            ratio: null,
        };
    }
    const faceLines = numOrNull(entry.face.lines) || 0;
    const kernelLines = numOrNull(entry.kernel.lines) || 0;
    const total = faceLines + kernelLines;
    const share = pct(kernelLines, total);
    const unconsumed = Array.isArray(entry.kernel.unconsumed) ? entry.kernel.unconsumed.slice() : [];
    const unconsumedTotal = numOrNull(entry.kernel.unconsumedTotal);
    const rows = [
        { label: '玩家面（App + 视图）', value: String(numOrNull(entry.face.files) || 0) + ' 个文件 · ' + String(faceLines) + ' 行' },
        { label: '内核（引擎 / 数据 / 桥）', value: String(numOrNull(entry.kernel.files) || 0) + ' 个文件 · ' + String(kernelLines) + ' 行' },
        { label: '内核占全部行数', value: share === null ? '读不到' : (String(share) + '%') },
        { label: '内核导出', value: String(numOrNull(entry.kernel.exports) || 0) + ' 个' },
        {
            label: '没被面层 import 的内核模块',
            value: unconsumedTotal === null ? '读不到'
                : (String(unconsumedTotal) + ' 个' + (unconsumedTotal > unconsumed.length ? ('（只列前 ' + String(unconsumed.length) + ' 个）') : '')),
        },
    ];
    const line = '面 ' + String(faceLines) + ' 行 / 内核 ' + String(kernelLines) + ' 行'
        + (share === null ? '' : ('（内核占 ' + String(share) + '%）'))
        + ' · 未接线内核模块 ' + String(unconsumedTotal === null ? '?' : unconsumedTotal) + ' 个';
    let summary = '';
    if (share !== null && share >= 60) {
        summary = '这台 App 的大头在内核：' + String(share) + '% 的行数不是界面，是判定与数据。'
            + '所以「代码很多、界面很薄」不是写歪了，是**内核本来就不长界面** —— 缺的是把内核的口子接出来。';
    } else if (share !== null) {
        summary = '面层占多数（内核 ' + String(share) + '%）：这件 App 的复杂度主要在界面上，不在内核。';
    }
    return {
        ok: true,
        state: 'ok',
        appId: id,
        rows,
        unconsumed,
        unconsumedTotal,
        line,
        summary,
        ratio: { faceLines, kernelLines, total, kernelSharePct: share },
    };
}

/** 全仓汇总（给页面顶部一句「这台手机整体有多少行是内核」）。 */
export function engineLedgerTotals(ledger = ENGINE_LEDGER) {
    const table = (ledger && typeof ledger === 'object') ? ledger : {};
    let faceLines = 0;
    let kernelLines = 0;
    let unconsumed = 0;
    let apps = 0;
    for (const key of Object.keys(table)) {
        const e = table[key];
        if (!e || !e.face || !e.kernel) continue;
        apps += 1;
        faceLines += numOrNull(e.face.lines) || 0;
        kernelLines += numOrNull(e.kernel.lines) || 0;
        unconsumed += numOrNull(e.kernel.unconsumedTotal) || 0;
    }
    const total = faceLines + kernelLines;
    return {
        apps,
        faceLines,
        kernelLines,
        total,
        kernelSharePct: pct(kernelLines, total),
        unconsumed,
        line: String(apps) + ' 个 App · 面 ' + String(faceLines) + ' 行 / 内核 ' + String(kernelLines) + ' 行'
            + (total > 0 ? ('（内核占 ' + String(pct(kernelLines, total)) + '%）') : ''),
    };
}