#!/usr/bin/env node
/* ============================================================
 * scripts/reach-map.mjs — 「门写了，但到不了」这一族的机械巡检（零依赖，Node 18+）
 * ------------------------------------------------------------
 * 【为什么有这把尺子】本仓一天里连撞三条同族缺陷：
 *   ① `npm run check:design` 红了 10 天没人发现（不在任何例行任务里）；
 *   ② 浏览器账本的 `curVer === expires_at` 判定到不了（版本单调上升，只在某一版成立一次）；
 *   ③ `upstream-face --upstream` 最强档从没人跑过（脚本在，调用点不在）。
 *   共同点不是「判据写错」，而是**没有任何例行任务会跑到它**，于是一道红门可以安静地红很久。
 *   人记打不住，所以把「scripts/ 下每个脚本，仓库里谁提到它」做成一张可复算的表：
 *   每行必须落到「被 npm script 跑到 / 被测试跑到 / 被别的代码 import / 只在文档里 / 显式豁免」之一，
 *   落不到任何一格的 ⇒ UNEXPLAINED（孤儿），`--check` 退出码 1。
 *
 * 【判据面纪律（三条自指陷阱，都是实测踩出来的）】
 *   1) 测试里的**注释**提到不算「跑到」：`// 由 scripts/x.mjs 生成` 这行备注会把生成器顶成「已覆盖」。
 *      ⇒ 读证据文件前先剥注释（本文件的 stripComments；只剥真注释，不动字符串里的内容）。
 *   2) `tests/audit/*.json` 台账里点名不算「跑到」：台账按定义会写出全部门禁名。
 *      ⇒ 证据面限定为 tests/ 下的可执行文件，且整目录 tests/audit/ 不参与取证。
 *   3) 脚本**提到自己**不算「被别的代码引用」：用法行（`node scripts/x.mjs <in>`）与自报名错误消息
 *      会让孤儿把自己顶成「有人引用」。⇒ 取证时跳过同名文件自身。
 *
 * 用法：
 *   node scripts/reach-map.mjs            # 打印总表
 *   node scripts/reach-map.mjs --write    # 重写 tests/audit/script_reach_map.json
 *   node scripts/reach-map.mjs --check    # 与盘上 JSON 对账；有未解释孤儿或读数漂移则退出码 1
 *
 * 本文件导出 stripComments / buildRows / summarize 供 tests/reach-map.test.mjs 做负控制；
 * CLI 只在被直接执行时启动（被 import 时不跑、也不 exit）。
 * ============================================================ */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = process.cwd();
const SRC_DIR = 'scripts';
const OUT = 'tests/audit/script_reach_map.json';
const SOURCE_EXT = new Set(['.mjs', '.js', '.cjs', '.py', '.sh']);
const CODE_EXT = new Set(['.mjs', '.js', '.cjs']);
const SKIP_DIR = new Set(['node_modules', '.git', '.cache', 'data', '.versions', '.metadata']);
export const CLASSES = ['REACHABLE_BY_NPM', 'REACHABLE_BY_TEST', 'ONLY_CODE_OTHER', 'ONLY_DOC', 'ALLOWED', 'UNEXPLAINED'];

/* 显式豁免表：每条必须写清「为什么它天生不接例行任务」与「它当时是哪个一次性动作」。
 * 这里不许写「以后再说」—— 没有说法的豁免等于把门扔进黑洞。 */
export const ALLOW = [
    {
        file: 'adopt-spacing-tokens.mjs',
        kind: 'one_off_migration',
        why: '一次性迁移器：把手写 px 间距改成 var(--lt-sp-*) 4px 网格。它本身不是判据（没有红/绿语义），'
            + '跑第二遍会重复改写既有值；迁移已落地，留档供追溯「这批 token 是谁换的」。盯它的方式是 `npm run check:design` 与视觉回归。',
    },
    {
        file: 'split-cheats-v24.mjs',
        kind: 'one_off_generator',
        why: '一次性生成器：data/cheats.js（27611 行）拆成 data/cheats/part-NN.js + 薄聚合器（R24-O9 数据/代码分离）。'
            + '分片已生成并入库，再跑会按 id 顺序重写全部文件；确认它没被改坏的判据是 tests 里对分片装载顺序与 id 稳定性的断言。',
    },
    {
        file: 'merge-cheats-v41.mjs',
        kind: 'one_off_merge',
        why: '一次性合并器：把 V4.1 万界武库 JSON 合进 data/cheats.js + data/cheat-index.js（同名覆盖、新包追加、id 原地保留）。'
            + '需要外部输入文件作参数（`node scripts/merge-cheats-v41.mjs <V4.1.json>`），库里没有这个输入就不该例行跑。',
    },
    /* [R28-O6 清存量] 上一笔 ch244~ch246 词条提交留下的合并器（工作区未提交）。
     *   与 merge-cheats-v41 同族：吃外部输入（.sourcematerial/wuku-1205.json，已被 .gitignore 排除，
     *   库里根本没有这个输入），且**自带幂等校验** —— 重跑时若 packs 已是 246 条就走 verify 分支
     *   逐字对账（sha256 / 三条 rows / 台账），不改任何文件。所以它天生不该进例行任务。 */
    {
        file: 'merge-cheats-1205.mjs',
        kind: 'one_off_merge',
        why: '一次性合并器：把 1205 万界武库 JSON 合进 data/cheats/part-41.js + data/cheat-index.js（ch244~ch246 三条，id 原地保留）。'
            + '输入 .sourcematerial/wuku-1205.json 已被 .gitignore 排除，库里没有这个输入；脚本自带 sha256 断言与「已是 246 条则只 verify 不写」的幂等分支，'
            + '所以例行跑它既没有输入、也没有事可做 —— 留档供追溯这六行词条是谁写的。',
    },
];

/** 剥注释：只剥「真注释」，字符串/模板串里的内容原样保留。 */
export function stripComments(src) {
    let out = '';
    let i = 0;
    const n = src.length;
    let state = 'code'; /* code | line | block | sq | dq | tpl */
    while (i < n) {
        const c = src[i];
        const c2 = src[i + 1];
        if (state === 'code') {
            if (c === '/' && c2 === '/') { state = 'line'; i += 2; continue; }
            if (c === '/' && c2 === '*') { state = 'block'; i += 2; continue; }
            if (c === "'") { state = 'sq'; out += c; i += 1; continue; }
            if (c === '"') { state = 'dq'; out += c; i += 1; continue; }
            if (c === '`') { state = 'tpl'; out += c; i += 1; continue; }
            out += c; i += 1; continue;
        }
        if (state === 'line') { if (c === '\n') { state = 'code'; out += c; } i += 1; continue; }
        if (state === 'block') { if (c === '*' && c2 === '/') { state = 'code'; i += 2; continue; } i += 1; continue; }
        if (c === '\\') { out += c + (c2 || ''); i += 2; continue; }
        if ((state === 'sq' && c === "'") || (state === 'dq' && c === '"') || (state === 'tpl' && c === '`')) state = 'code';
        out += c; i += 1;
    }
    return out;
}

function walk(dir, out, ext = CODE_EXT) {
    let names;
    try { names = fs.readdirSync(dir); } catch { return out; }
    for (const name of names) {
        if (SKIP_DIR.has(name)) continue;
        const p = path.join(dir, name);
        let st;
        try { st = fs.statSync(p); } catch { continue; }
        if (st.isDirectory()) walk(p, out, ext);
        else if (ext.has(path.extname(name).toLowerCase())) out.push(p);
    }
    return out;
}

const rel = (abs) => path.relative(ROOT, abs).split(path.sep).join('/');

function testFiles() {
    /* tests/audit/ 整目录不参与取证：那些台账/探针按定义会写出全部门禁名，用它取证等于让表自己证自己。 */
    return walk(path.join(ROOT, 'tests'), [], CODE_EXT).map(rel).filter((f) => !f.startsWith('tests/audit/'));
}
function docFiles() {
    const out = [];
    for (const f of fs.readdirSync(ROOT)) {
        if (SKIP_DIR.has(f)) continue;
        if (f.toLowerCase().endsWith('.md')) out.push(f);
    }
    return walk(path.join(ROOT, 'docs'), [], new Set(['.md'])).map(rel).concat(out);
}
function otherCodeFiles() {
    return walk(path.join(ROOT, SRC_DIR), [], CODE_EXT).map(rel)
        .concat(walk(path.join(ROOT, 'tools'), [], CODE_EXT).map(rel));
}

/** 一次扫一遍文件，为每个候选名记下第一处命中 —— 避免「每个名字各扫一遍全仓」。 */
export function indexHits(root, paths, names, { strip = true, selfDir = null } = {}) {
    const hit = new Map();
    for (const p of paths) {
        let text;
        try { text = fs.readFileSync(path.join(root, p), 'utf8'); } catch { continue; }
        if (strip && CODE_EXT.has(path.extname(p).toLowerCase())) text = stripComments(text);
        for (const name of names) {
            if (hit.has(name)) continue;
            /* 自指陷阱 3：自己提到自己不算证据。 */
            if (selfDir && p === path.join(selfDir, name)) continue;
            if (text.includes(name)) hit.set(name, p);
        }
    }
    return hit;
}

export function buildRows(files, ctx) {
    const allowByFile = new Map((ctx.allow || []).map((a) => [a.file, a]));
    return files.map((file) => {
        /* 豁免先判：一次性脚本即使被别人提过一嘴（文档里记着「用它生成过」），性质仍是「不接例行任务」。
         * kind/why 记进 evidence，另把「还有谁提到过」记进 also_mentioned_in，两个事实都不丢。 */
        const a = allowByFile.get(file);
        if (a) {
            const also = [];
            if (ctx.npm && ctx.npm.has(file)) also.push('npm run ' + ctx.npm.get(file));
            if (ctx.test && ctx.test.has(file)) also.push(ctx.test.get(file));
            if (ctx.code && ctx.code.has(file)) also.push(ctx.code.get(file));
            if (ctx.doc && ctx.doc.has(file)) also.push(ctx.doc.get(file));
            return { file, class: 'ALLOWED', evidence: a.kind + '：' + a.why, also_mentioned_in: also };
        }
        if (ctx.npm && ctx.npm.has(file)) return { file, class: 'REACHABLE_BY_NPM', evidence: 'npm run ' + ctx.npm.get(file) };
        if (ctx.test && ctx.test.has(file)) return { file, class: 'REACHABLE_BY_TEST', evidence: ctx.test.get(file) };
        if (ctx.code && ctx.code.has(file)) return { file, class: 'ONLY_CODE_OTHER', evidence: ctx.code.get(file) };
        if (ctx.doc && ctx.doc.has(file)) return { file, class: 'ONLY_DOC', evidence: ctx.doc.get(file) };
        return { file, class: 'UNEXPLAINED', evidence: '' };
    });
}

export function summarize(rows) {
    const byClass = {};
    for (const r of rows) byClass[r.class] = (byClass[r.class] || 0) + 1;
    return { total: rows.length, unexplained: byClass.UNEXPLAINED || 0, by_class: byClass };
}

function collect() {
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
    const npm = new Map();
    for (const [key, value] of Object.entries(pkg.scripts || {})) {
        const m = String(value).match(/scripts\/([A-Za-z0-9_.-]+\.(?:mjs|js|cjs|py|sh))/g) || [];
        for (const hit of m) {
            const name = hit.slice('scripts/'.length);
            if (!npm.has(name)) npm.set(name, key);
        }
    }
    const files = fs.readdirSync(path.join(ROOT, SRC_DIR))
        .filter((f) => SOURCE_EXT.has(path.extname(f).toLowerCase()))
        .sort();
    return {
        files,
        npm,
        test: indexHits(ROOT, testFiles(), files),
        code: indexHits(ROOT, otherCodeFiles(), files, { selfDir: SRC_DIR }),
        doc: indexHits(ROOT, docFiles(), files, { strip: false }),
    };
}

function main() {
    const argv = process.argv.slice(2);
    const asWrite = argv.includes('--write');
    const asCheck = argv.includes('--check');

    const ctx = collect();
    const rows = buildRows(ctx.files, { ...ctx, allow: ALLOW });
    const sum = summarize(rows);
    const payload = {
        schema: 'script-reach-map@1',
        generated_by: 'scripts/reach-map.mjs',
        note: 'scripts/ 下每个脚本「谁跑到它」的总表。优先序：显式豁免（ALLOW，须写清为什么天生不接例行任务）> '
            + '被 npm script 跑到 > 被测试跑到 > 被别的代码引用 > 只在文档里；都落不到 = UNEXPLAINED。'
            + '证据面纪律：注释不算跑到（先剥注释）、tests/audit/ 整目录不取证、脚本自己提到自己不算引用。',
        source_dir: SRC_DIR,
        total: sum.total,
        by_class: sum.by_class,
        allow: ALLOW,
        rows,
    };

    if (asWrite) {
        fs.writeFileSync(path.join(ROOT, OUT), JSON.stringify(payload, null, 2) + '\n', 'utf8');
        console.log(`[reach-map] 写入 ${OUT}（${sum.total} 个脚本，未解释 ${sum.unexplained} 个）`);
        for (const [k, v] of Object.entries(sum.by_class)) console.log(`  ${k}: ${v}`);
        process.exit(sum.unexplained ? 1 : 0);
    }

    const diskPath = path.join(ROOT, OUT);
    if (!fs.existsSync(diskPath)) {
        console.error(`[reach-map] 找不到 ${OUT}；首次请跑 --write（须人工过目孤儿清单）`);
        process.exit(2);
    }
    const disk = JSON.parse(fs.readFileSync(diskPath, 'utf8'));
    const problems = [];
    if (disk.total !== payload.total) problems.push(`总数漂移：盘上 ${disk.total} / 现场 ${payload.total}`);
    const diskByFile = new Map((disk.rows || []).map((r) => [r.file, r.class]));
    for (const r of rows) {
        if (!diskByFile.has(r.file)) problems.push(`新脚本未入表：${r.file}（${r.class}）`);
        else if (diskByFile.get(r.file) !== r.class) problems.push(`分类漂移：${r.file} 盘上 ${diskByFile.get(r.file)} / 现场 ${r.class}`);
    }
    const nowFiles = new Set(rows.map((r) => r.file));
    for (const f of diskByFile.keys()) if (!nowFiles.has(f)) problems.push(`脚本已删但表里还在：${f}`);

    const unexplained = rows.filter((r) => r.class === 'UNEXPLAINED');
    for (const r of unexplained) console.log(`  [孤儿] ${r.file} —— 没有任何 npm script / 测试 / 代码 / 文档提到它`);
    for (const p of problems) console.log(`  [漂移] ${p}`);

    if (asCheck) {
        /* 主读数行（check:file 从日志里读这两格）：脚本数必须随 scripts/ 增长而动，
         * 未解释数必须恒为 0 —— 「没红」与「没读数」不是一回事。 */
        console.log(`[reach-map] 扫描 ${payload.total} 个脚本 / 未解释 ${unexplained.length} 个`);
        if (unexplained.length || problems.length) {
            console.log(`[FAIL] 未解释孤儿 ${unexplained.length} 个、漂移 ${problems.length} 处 —— `
                + '要么把它接进 npm script / 测试，要么在 ALLOW 里写清为什么它天生不接例行任务；改完跑 --write');
            process.exit(1);
        }
        console.log(`[OK] ${payload.total} 个脚本全部可解释（${JSON.stringify(sum.by_class)}）`);
        process.exit(0);
    }

    console.log(`[reach-map] ${payload.total} 个脚本：${JSON.stringify(sum.by_class)}`);
    for (const r of rows) console.log(`  ${r.class.padEnd(18)} ${r.file}${r.evidence ? '  <- ' + r.evidence : ''}`);
    process.exit(0);
}

const invokedDirectly = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (invokedDirectly) main();