#!/usr/bin/env node
/* ============================================================
 * scripts/shell-acceptance.mjs — 外壳验收表对账（P3-18）
 * ------------------------------------------------------------
 * 【为什么有这道门】
 *   P3 的十八项各自都有判据模块与测试文件，但「外壳现在整体达标没有」没有一个
 *   一次能回答的地方：要顺着十几份测试自己拼结论，而且下次拼出来的东西不可复算。
 *   本脚本把 config/shell-acceptance.js 的八张脸**现算一遍**，与
 *   tests/audit/shell_acceptance.json 对账：
 *     · 有脸掉红 ⇒ 退出码 1（并点名是哪张、读数是什么）；
 *     · 读数漂移（表里记的和现算的不一致）⇒ 退出码 1（说明有人改了判据却没更新台账）；
 *     · `--write` 重写台账（只在确认变化合理时跑）。
 *   表本身**不含时间戳**：同一份代码跑两次必须逐字相同，否则「可复算」是空话。
 * ============================================================ */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { shellAcceptanceTable, shellAcceptanceLine } from '../config/shell-acceptance.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'tests', 'audit', 'shell_acceptance.json');
const asWrite = process.argv.includes('--write');

const table = shellAcceptanceTable();
console.log('[shell-acceptance] ' + shellAcceptanceLine(table));
for (const r of table.rows) {
    console.log('  ' + (r.reading === 'ok' ? '✓' : '✗') + ' ' + r.face.padEnd(12) + r.title
        + (r.reading === 'ok' ? '' : '  ← ' + r.reading)
        + '  [' + r.evidence + ']');
}

const snapshot = { rows: table.rows.map((r) => ({ face: r.face, reading: r.reading })) };

if (asWrite) {
    fs.writeFileSync(OUT, JSON.stringify(snapshot, null, 2) + '\n');
    console.log('[shell-acceptance] 台账已写：' + path.relative(ROOT, OUT) + '（' + snapshot.rows.length + ' 张脸）');
} else {
    let prev = null;
    try { prev = JSON.parse(fs.readFileSync(OUT, 'utf8')); } catch (_e) { prev = null; }
    if (!prev || !Array.isArray(prev.rows)) {
        console.log('[shell-acceptance] ✗ 找不到台账 ' + path.relative(ROOT, OUT) + '（首次请跑 --write 并人工过目）');
        process.exit(1);
    }
    const drift = [];
    const prevMap = new Map(prev.rows.map((r) => [r.face, r.reading]));
    for (const r of snapshot.rows) {
        if (!prevMap.has(r.face)) drift.push('新增未入表：' + r.face + '=' + r.reading);
        else if (prevMap.get(r.face) !== r.reading) drift.push(r.face + '：台账 ' + prevMap.get(r.face) + ' / 现算 ' + r.reading);
    }
    for (const r of prev.rows) if (!snapshot.rows.some((x) => x.face === r.face)) drift.push('台账多出：' + r.face);
    if (drift.length) {
        console.log('[shell-acceptance] ✗ 读数漂移 ' + drift.length + ' 处：');
        for (const d of drift) console.log('    ' + d);
        console.log('    要么修回去，要么确认变化合理后跑 --write');
    }
    if (!table.ok) {
        console.log('[shell-acceptance] ✗ 外壳验收未达标：' + table.bad.join('、'));
    }
    if (drift.length || !table.ok) process.exit(1);
    console.log('[shell-acceptance] ✓ ' + snapshot.rows.length + ' 张脸全部达标，且与台账逐项一致');
}