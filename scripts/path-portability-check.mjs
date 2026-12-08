#!/usr/bin/env node
/* ============================================================
 * scripts/path-portability-check.mjs — 路径可移植门（P1~P4）
 * ------------------------------------------------------------
 * 【为什么有这道门（用户真机装不上，不是推演）】
 *   扩展在 SillyTavern 里安装时，宿主会先把 Git 树逐个路径校验一遍再落盘。
 *   实测报错原文：
 *     Extension Git tree contains invalid path ',JSON.stringify({c:m.fontFitPlan(…)}));})'
 *     Trailing spaces or dots, and the following characters anywhere, are
 *     forbidden in Windows paths … < > : " | ? *
 *   病根在 `446f5e1`：一次脚本事故把**一段 JS 片段**当成了文件名，且内容是空的
 *   （blob e69de29，0 字节）。它有六个致命点：
 *     ① 名字里带 `{ } : " |`（其中 `:` 与 `"` `|` 是 Windows 全盘禁用）；
 *     ② 行内即含 `that`/`forbidden` 这类宿主文案会截断的字符，报错行本身都被折断；
 *     ③ 名字第 1 个字符就是逗号，看起来像被截断的 CSV 行；
 *     ④ 0 字节 ⇒ 任何「按大小找垃圾」的清理都看不见它；
 *     ⑤ 它进了 git 树 ⇒ 每个用户 clone 后**必然**复现，不是本地残留；
 *     ⑥ 在那之前全仓**没有任何门看文件名** —— 29 道门全绿，装不上。
 *   本仓最贵的缺陷形态是「不报错、不崩溃、只错结果」；这一族更贵：
 *   本地全绿、到用户机器上直接装不上。
 *
 * 【判据（只看真 git 索引，不看工作树残留）】
 *   P0（扫描面下限）读到的被跟踪文件少于 MIN_FILES 即 exit 2 拒判：
 *     探针失效时不许「零命中 = 全绿」。
 *   P1 **禁用字符**：路径任何一段不得含 `< > : " | ? *`（Windows 全盘禁用；
 *     `:` 额外的原因是 Git 树里它是 RPM/Windows 双重敏感字符）。
 *   P2 **尾随点 / 尾随空格**：任何一段不得以 `.` 或空格结尾
 *     （Windows 会静默吞掉尾部点与空格 ⇒ 落盘名与声明名不一致）。
 *   P3 **保留设备名**：任何一段不得是 CON / PRN / AUX / NUL / COM1-9 / LPT1-9
 *     （含带扩展名形，如 `con.js`；Windows 上会解析成设备而不是文件）。
 *   P4 **大小写冲突 + 段长 + 全路径长**：同一路径不得只差大小写（Windows
 *     与 macOS 默认不区分大小写 ⇒ 两个文件互相覆盖）；段 ≤255、全路径 ≤4096。
 *
 * 【为什么用 `git ls-files -z` 而不是遍历目录】
 *   装不上的根因是「**进了树的**坏路径」。工作树里删掉但没提交，用户照样中招
 *   （这正是本次的状态：文件 0 字节、内容为空，靠看大小永远发现不了）。
 *   `-z` 是必须的：坏名里含换行/引号时，换行分隔会把它切成两半。
 *
 * 【这道门不说的事】
 *   不说「文件名好不好看」，不管长度之外的风格；也不管未被跟踪的临时文件
 *   （它们不进用户机器，属另一个问题）。
 *
 * 用法：node scripts/path-portability-check.mjs [--json] [--root <dir>]
 *   `--root` 只给判据/负控制用：默认查脚本所在仓的索引，不查调用者的 cwd。
 * ============================================================ */
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ILLEGAL_CHARS = Object.freeze(['<', '>', ':', '"', '|', '?', '*']);
export const RESERVED_RE = /^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(\..*)?$/i;
/** 扫描面下限：本仓实测 2900+ 被跟踪文件，取 2000 留足余量，同时能抓住「探针空转」。 */
export const MIN_FILES = 2000;
export const MAX_SEGMENT = 255;
export const MAX_PATH = 4096;

/** 纯函数：给一批相对路径，返回问题清单（按 path 升序，同 path 按 code 升序）。 */
export function checkPaths(paths) {
    const problems = [];
    const seen = new Map();
    for (const p of paths) {
        if (typeof p !== 'string' || !p) continue;
        const segs = p.split('/');
        for (const seg of segs) {
            if (!seg) continue;
            for (const ch of ILLEGAL_CHARS) {
                if (seg.indexOf(ch) >= 0) {
                    problems.push({ path: p, code: 'P1', msg: '包含 Windows 禁用字符 ' + JSON.stringify(ch) });
                    break;
                }
            }
            if (seg.endsWith('.') || seg.endsWith(' ')) {
                problems.push({ path: p, code: 'P2', msg: '路径段以点或空格结尾（Windows 会静默吞掉）' });
            }
            if (RESERVED_RE.test(seg)) {
                problems.push({ path: p, code: 'P3', msg: '路径段是 Windows 保留设备名 ' + JSON.stringify(seg) });
            }
            if (seg.length > MAX_SEGMENT) {
                problems.push({ path: p, code: 'P4', msg: '路径段超过 ' + String(MAX_SEGMENT) + ' 字符' });
            }
        }
        if (p.length > MAX_PATH) {
            problems.push({ path: p, code: 'P4', msg: '全路径超过 ' + String(MAX_PATH) + ' 字符' });
        }
        /* 大小写冲突：Windows / macOS 默认不区分大小写 ⇒ 后落盘者覆盖先落盘者。 */
        const key = p.toLowerCase();
        const prev = seen.get(key);
        if (prev !== undefined && prev !== p) {
            problems.push({ path: p, code: 'P4', msg: '与 ' + JSON.stringify(prev) + ' 只差大小写（同一平台上会互相覆盖）' });
        } else if (prev === undefined) {
            seen.set(key, p);
        }
    }
    problems.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : (a.code < b.code ? -1 : a.code > b.code ? 1 : 0)));
    return problems;
}

/** 读被跟踪路径（`-z` 分隔，保真到字节；不解码成「可能被替换字符污染」的字符串）。 */
export function readTrackedPaths(cwd) {
    const r = spawnSync('git', ['ls-files', '-z', '--cached'], { cwd, encoding: 'buffer', maxBuffer: 64 * 1024 * 1024 });
    if (r.status !== 0) {
        return { ok: false, error: 'git ls-files 失败（rc=' + String(r.status) + '）：' + String(r.stderr || '').slice(0, 200), paths: [] };
    }
    return { ok: true, error: '', paths: r.stdout.toString('utf8').split('\u0000').filter(Boolean) };
}

/* ---------------- 主流程 ---------------- */
function main() {
    const argv = process.argv.slice(2);
    const json = argv.includes('--json');
    /* `--root <dir>`：只给负控制 / 判据用。默认取脚本所在仓 —— 这样无论从哪里调用，
     *   查的都是「本仓的 git 索引」，而不是调用者的当前目录（后者会静默查错对象）。 */
    const rootIdx = argv.indexOf('--root');
    const root = (rootIdx >= 0 && argv[rootIdx + 1])
        ? path.resolve(argv[rootIdx + 1])
        : path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
    const read = readTrackedPaths(root);
    if (!read.ok) {
        console.error('[path-portability] x fail-closed：' + read.error);
        process.exit(2);
    }
    if (read.paths.length < MIN_FILES) {
        console.error('[path-portability] x P0 只读到 ' + String(read.paths.length) + ' 个被跟踪文件（下限 ' + String(MIN_FILES) + '）—— 探针失效，拒判。');
        process.exit(2);
    }
    const problems = checkPaths(read.paths);
    if (json) {
        console.log(JSON.stringify({ ok: problems.length === 0, files: read.paths.length, problems }, null, 2));
        process.exit(problems.length ? 1 : 0);
    }
    if (problems.length) {
        console.error('[path-portability] x 有 ' + String(problems.length) + ' 处路径在 Windows/受限文件系统上非法（宿主会拒绝安装整个扩展）：');
        for (const p of problems) console.error('    [' + p.code + '] ' + p.msg + '  ::  ' + p.path.slice(0, 120));
        console.error('  修法：git rm --cached -- <坏路径>（工作树文件一并删除），提交后用户才能装上。');
        console.error('       这些是**进了 git 树**的路径，本地删掉不提交、用户照样中招。');
        process.exit(1);
    }
    console.log('[path-portability] ✓ ' + String(read.paths.length) + ' 个被跟踪路径全部可移植（无禁用字符 / 无尾随点空格 / 无保留设备名 / 无大小写冲突）');
    return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
    process.exit(main() || 0);
}
