/* ============================================================
 * tools/gen_engine_ledger.mjs — R27-O18 的「引擎账目」生成器
 * ------------------------------------------------------------
 * 要回答的问题（O18 原文）：「为什么这么多行代码却没有界面？」
 *   答案不能靠人写散文，得靠**数**。本脚本把每个 App 目录劈成两层：
 *     · `app` 层 —— 目录根下的 .js（App 实例 / 视图 / 数据投影 = 玩家看得见的那部分）
 *     · `engine` 层 —— 子目录里的 .js（市场 / 结算 / 条款 / 池 / 洞察 = 判定内核）
 *   然后数三件事：行数、导出数、**引擎模块有没有被 App 层 import**。
 *
 * 为什么输出成 `.js` 而不是 `.json`：本仓浏览器端没有 JSON module import 先例
 *   （`with { type: 'json' }` 各浏览器支持不一致），而这份数据要给视图直接 import。
 *
 * 纪律：数据里**不写时间戳**（写时间会让每次生成都产生 diff，等于没有基线）。
 *   `--check` 重算并与文件比对，不一致即红；`--write` 重写。
 * ============================================================ */
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const APPS = join(ROOT, 'apps');
const OUT = join(ROOT, 'config', 'engine-ledger.js');

const EXPORT_RE = /^\s*export\s+(?:async\s+)?(?:function\*?|class|const|let|var)\s+([A-Za-z_$][\w$]*)/gm;
const EXPORT_DEFAULT_RE = /^\s*export\s+default\b/gm;

const walk = (dir, out = []) => {
    for (const n of readdirSync(dir).sort()) {
        const p = join(dir, n);
        const st = statSync(p);
        if (st.isDirectory()) walk(p, out);
        else if (n.endsWith('.js')) out.push(p);
    }
    return out;
};

/** 抓一个文件里所有相对 import 的**规范化绝对路径**（只认 `./` 与 `../`）。 */
function importTargets(code, file) {
    const set = new Set();
    const re = /(?:from\s*|import\s*\(\s*)['"](\.[^'"]+)['"]/g;
    let m;
    while ((m = re.exec(code))) {
        const spec = m[1].split('?')[0];
        set.add(join(file, '..', spec));
    }
    return set;
}

function countExports(code) {
    let n = 0;
    const names = [];
    let m;
    EXPORT_RE.lastIndex = 0;
    while ((m = EXPORT_RE.exec(code))) { n += 1; names.push(m[1]); }
    EXPORT_DEFAULT_RE.lastIndex = 0;
    while ((m = EXPORT_DEFAULT_RE.exec(code))) { n += 1; names.push('default'); }
    return { n, names };
}

const lineCount = (code) => (code.length === 0 ? 0 : code.split('\n').length);

/**
 * 口径（机器可判，不靠人给文件贴标签）：
 *   · face  = `<id>-app.js` + `*-view.js` + `*-face.js`（App 实例 / 视图 / 展示面 = 玩家看得见的那层）
 *   · kernel = 剩下的所有 .js（引擎 / 数据投影 / 桥 = 判定与数据）
 * `unconsumed` = kernel 里**没有被任何 face 文件 import** 的模块（名字相对 App 目录）。
 */
function classify(id, files, dir) {
    const face = [];
    const kernel = [];
    for (const f of files) {
        const rel = relative(dir, f).split(sep).join('/');
        const base = rel.split('/').pop();
        const isApp = base === id + '-app.js';
        const isView = /-view\.js$/.test(base) && !base.startsWith(id + '-app');
        /* [R27-O14] `*-face.js` 也是展示层：它们只做「把内核算好的东西显示出来」，
         *   不含判定，本该算面。旧口径漏了它，于是账目把展示层记进了内核，
         *   越往后面越多（本轮已 8 个），「内核为什么这么厚」会被高估。 */
        const isFace = /-face\.js$/.test(base);
        /* [R27-O17] `*-views/` 目录也是展示层：设置页把 12 段 `render*Section` 按页搬到
         *   `apps/settings/settings-views/` 后，这 1,800 行全是「拼 HTML 串」的展示代码，
         *   一行判定都没有。旧口径把「子目录 = 内核」一刀切，会把这层记进内核 ——
         *   于是「内核为什么这么厚」被高估，而这层恰恰是最不该记进内核的那种。
         *   口径仍机器可判：路径里出现 `-views/` 即以展示层计。 */
        const isViewsDir = rel.indexOf('-views/') > 0;
        if (isApp || isView || isFace || isViewsDir) face.push({ f, rel });
        else kernel.push({ f, rel });
    }
    return { face, kernel };
}

function build() {
    const appIds = readdirSync(APPS).filter((n) => statSync(join(APPS, n)).isDirectory()).sort();
    const out = {};
    for (const id of appIds) {
        const dir = join(APPS, id);
        const { face, kernel } = classify(id, walk(dir), dir);
        if (kernel.length === 0) continue; // 没有内核层的 App 不必进账
        let faceLines = 0;
        let faceExports = 0;
        const faceTargets = new Set();
        for (const { f } of face) {
            const code = readFileSync(f, 'utf8');
            faceLines += lineCount(code);
            faceExports += countExports(code).n;
            for (const t of importTargets(code, f)) faceTargets.add(t);
        }
        let kernelLines = 0;
        let kernelExports = 0;
        const unconsumed = [];
        for (const { f, rel } of kernel) {
            const code = readFileSync(f, 'utf8');
            kernelLines += lineCount(code);
            kernelExports += countExports(code).n;
            if (!faceTargets.has(f)) unconsumed.push(rel);
        }
        out[id] = {
            face: { files: face.length, viewFiles: face.length - 1, lines: faceLines, exports: faceExports },
            kernel: {
                files: kernel.length, lines: kernelLines, exports: kernelExports,
                unconsumed: unconsumed.slice(0, 24),
                unconsumedTotal: unconsumed.length,
            },
        };
    }
    return out;
}

const HEADER = `/* ============================================================
 * config/engine-ledger.js — 「引擎账目」（R27-O18 生成物，**不许手改**）
 * ------------------------------------------------------------
 * 生成：\`node tools/gen_engine_ledger.mjs --write\`
 * 校验：\`node tools/gen_engine_ledger.mjs --check\`
 * 口径：\`face\` = \`<id>-app.js\` + \`*-view.js\` + \`*-face.js\` + \`*-views/*.js\`（玩家看得见的那层）；
 *       \`kernel\` = 其余 .js（引擎 / 数据 / 桥）；\`unconsumed\` = 内核里**没被 face 层 import** 的模块。
 * 这份数据的用途只有一个：让「为什么这么多行代码却没有界面」变成可复核的数，而不是散文。
 * ============================================================ */
`;

function render(obj) {
    return HEADER + 'export const ENGINE_LEDGER = ' + JSON.stringify(obj, null, 2) + ';\n';
}

const want = render(build());
const mode = process.argv[2] || '--check';
if (mode === '--write') {
    writeFileSync(OUT, want);
    console.log('[engine-ledger] 已写入 config/engine-ledger.js');
} else {
    let have = '';
    try { have = readFileSync(OUT, 'utf8'); } catch (_e) { have = ''; }
    if (have !== want) {
        console.error('[engine-ledger] ✗ 账目与 live 不一致（改完代码请跑 --write）');
        const a = have.split('\n');
        const b = want.split('\n');
        for (let i2 = 0; i2 < Math.max(a.length, b.length); i2 += 1) {
            if (a[i2] !== b[i2]) {
                console.error('  首个差异在第 ' + String(i2 + 1) + ' 行');
                console.error('  - ' + String(a[i2] === undefined ? '<缺行>' : a[i2]).slice(0, 120));
                console.error('  + ' + String(b[i2] === undefined ? '<缺行>' : b[i2]).slice(0, 120));
                break;
            }
        }
        process.exit(1);
    }
    const n = Object.keys(build()).length;
    console.log('[engine-ledger] ✓ 账目与 live 一致（' + String(n) + ' 个 App）');
}
