#!/usr/bin/env node
/* ============================================================
 * scripts/app-entry-ratchet.mjs — App 入口数 ratchet 门（R30）
 * ------------------------------------------------------------
 * 【为什么有这道门】
 *   用户口径（2026-12-17）：「总感觉我们的 APP 太多了，像一个真实的个人使用的手机，
 *   不像这种酒馆的插件」→「或许我们可以精简到十几个 app」→「按照你的想法做吧，
 *   但是**功能最好不要少**」。
 *   实测当时：`apps/` 目录 102 个、`config/apps.js` 注册 106 项、`apps/` 内 503,745 行。
 *   于是立下 `docs/app-merge-plan.md`（先合并同类 → 再精简薄壳）与 AGENTS.md 的 R30 规则：
 *   **注册入口数只许降不许升**。此前这条只是文档里的一句话 —— 一句话拦不住任何人，
 *   本门把它变成读数。
 *
 * 【判据（三条）】
 *   R1 `config/apps.js` 导出的 APPS 必须是数组且非空（扫描面写错时「0 个」与「干净」同形，
 *      故空/非数组一律**拒判**，不判通过）。
 *   R2 APPS 里不得有重复 id（重复会让「数几个入口」这件事本身失真）。
 *   R3 `APPS.length` **不得大于** 基线 `tests/audit/app-entry-ratchet.json` 的 `ceiling`。
 *      要下调基线：合并一组就把它改成新读数（只许往下改）。
 *      要上调基线：先改 `docs/app-merge-plan.md` 并写明理由（那是产品决定，不是工程顺手）。
 *
 * 【边界（诚实，两条）】
 *   · 本门只数**入口**，不看能力：被并进宿主的 App（见 `config/app-merge-aliases.js`）
 *     模块本体、CSS、键、测试都在盘上 —— 「功能不减」由别的判据守
 *     （tests/style-v4-delivery.test.mjs D8b、tests/system-v4490 D1/D4、tests/system-v4188 E1）。
 *   · 本门不改任何文件：基线是人改的（自动改基线 = 自动抹平，等于没有 ratchet）。
 * ============================================================ */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { APPS } from '../config/apps.js';
import { MERGED_APP_ALIASES } from '../config/app-merge-aliases.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BASELINE_REL = 'tests/audit/app-entry-ratchet.json';
const fails = [];

/* ---- R1 扫描面：APPS 必须是数组且非空 ---- */
if (!Array.isArray(APPS)) {
    console.error('[app-entry-ratchet] ✗ R1 APPS 不是数组 ⇒ 拒判（扫描面写错时 0 与干净同形）');
    process.exit(2);
}
if (APPS.length === 0) {
    console.error('[app-entry-ratchet] ✗ R1 APPS 为空 ⇒ 拒判（本研究的是「入口太多」，不是「一个都没有」）');
    process.exit(2);
}

/* ---- R2 无重复 id ---- */
const seen = new Set();
const dups = [];
for (const a of APPS) {
    const id = String(a && a.id ? a.id : '');
    if (!id) { fails.push('R2 APPS 里有条目缺 id：' + JSON.stringify(a).slice(0, 60)); continue; }
    if (seen.has(id)) dups.push(id);
    seen.add(id);
}
if (dups.length) fails.push('R2 APPS 里 id 重复：' + dups.join(' / ') + '（入口数会失真）');

/* ---- R3 ratchet：不得大于基线 ---- */
const basePath = path.join(ROOT, BASELINE_REL);
if (!fs.existsSync(basePath)) {
    console.error('[app-entry-ratchet] ✗ R3 基线文件不存在：' + BASELINE_REL + ' ⇒ 拒判');
    process.exit(2);
}
let base = null;
try { base = JSON.parse(fs.readFileSync(basePath, 'utf8')); } catch (_e) { base = null; }
const ceiling = Number(base && base.ceiling);
if (!Number.isFinite(ceiling) || ceiling <= 0) {
    console.error('[app-entry-ratchet] ✗ R3 基线缺合法 ceiling（读到的：' + JSON.stringify(base) + '）⇒ 拒判');
    process.exit(2);
}
if (APPS.length > ceiling) {
    fails.push('R3 注册入口数 ' + APPS.length + ' > 基线 ceiling ' + ceiling
        + '（R30：只许降不许升；要加 App 先改 docs/app-merge-plan.md 并写明理由）');
}

/* ---- 读数 ---- */
const merged = Object.keys(MERGED_APP_ALIASES || {});
console.log('[app-entry-ratchet] 注册入口 ' + APPS.length + ' · 基线 ceiling ' + ceiling
    + ' · 已并入宿主的 App ' + merged.length + '（' + (merged.join(' / ') || '无') + '）');

if (fails.length) {
    console.error('[app-entry-ratchet] ✗ 不合格 ' + fails.length + ' 项：');
    for (const f of fails) console.error('  · ' + f);
    console.error('[app-entry-ratchet] 主读数：入口数超基线 ' + fails.filter((f) => f.startsWith('R3')).length + ' 项');
    process.exit(1);
}
console.log('[app-entry-ratchet] ✓ 入口数 ratchet 成立：注册数未超基线、无重复 id');
console.log('[app-entry-ratchet] 主读数：入口数超基线 0 项');
process.exit(0);
