/* ============================================================
 * tests/_import_closure.mjs — 按 import 真算闭包（负控制副本的「该装什么」）
 *
 * 【为什么有这个文件】（R29 根治，2026-12）
 *   本仓有一族测试的做法是：破坏真源码的一份**副本**，在副本上重跑同款行为判据，
 *   要求「副本上必须转红，且红在真因上」。这类判据的价值全靠一件事：
 *     副本必须**装得下**被测模块的全部依赖，否则它一 import 就 ERR_MODULE_NOT_FOUND。
 *   而那时红的就不是「破坏被发现」，是「因缺文件而红」——判据看起来还在，实际已失效。
 *
 *   这个坑在本仓出现过 >=10 次，形态始终一样：有人给被测链路加了一个 import，
 *   而各个测试里的 CLOSURE / MIRROR_DIRS 是**手写数组**，没人记得同步。
 *   每次修法都是「再补一条」，注释里于是留满了「同一支笔的教训」。
 *
 *   补一条只解决那一次。所以这里把「闭包」交给机器算：
 *   给定若干入口文件，按相对 import / export-from / 动态 import() 递归，
 *   得到「副本必须装下的那份文件清单」。
 *
 * 【三个必须做对的地方】（每一个都真错过一次，都是靠「判据红了」才发现的）
 *   ① 注释里的示例不是依赖。config/boot-timing.js 的文档里就写着
 *        import('./apps/x/y.js')
 *      不剥注释就会把它当依赖抓进闭包，于是 missing 里冒出一个永远不存在的文件。
 *   ② 字符串里的同形字样也不是依赖（例：拼脚手架代码的模板串里写了 import(x)）。
 *      光剥注释还会误抓。
 *   ③ 但 import 语句的**路径本身就在字符串里**，所以不能把字符串全删掉再扫 ——
 *      那就一个依赖也找不到了。
 *   按词法记号识别路径字符串。未解析正则、模板插值或动态拼接路径。
 * 【口径】
 *   · 只跟**相对**路径（./ ../）：包名依赖不进副本（本仓零运行时依赖）。
 *   · 去掉 ?v= 之类的查询后缀（本仓大量 import 带版本串）。
 *   · 越过仓库根的路径跳过（那不是本仓的文件）。
 *   · 读不到的文件**不静默跳过**，收进 missing —— 由调用方断言为空。
 *     否则「闭包算漏了」会伪装成「因缺文件而红」，和这个文件要根治的缺陷是同一个。
 *   · 目录 import / 无扩展名 import 不支持（本仓全仓带扩展名，实测复核过）；
 *     万一出现，按「读不到」进 missing，同样当场暴露而不是静默放过。
 *
 * 【自证下限】
 *   调用方必须断言 files.length >= 某个下限。下限不是为了好看，是为了区分
 *   「闭包真的小」与「遍历器坏了」—— 后者会让所有负控制变成假绿。
 */

import { readFileSync } from 'node:fs';
import path from 'node:path';

const NL = String.fromCharCode(10);
const BT = String.fromCharCode(96);
/**
 * 真词法扫描：把源码拆成 type/value 记号。只关心三类：word / string / punct。
 * 注释直接丢弃——注释不是代码。
 *
 * 【为什么不能靠正则】两种偷懒写法都真实错过：
 *   1) 直接扫原文：注释里的示例路径被当成依赖。
 *      真事：config/boot-timing.js 的文档段里就写着一条带 x/y.js 的动态 import 示例。
 *   2) 把注释与字符串内容一起掩成空格再正则：import 的路径本身就在字符串里，
 *      掩完一个依赖也找不到，闭包塌成只剩入口（实测：21 → 3）。
 *   路径与代码是同一个字符流，只能靠语法位置区分：靠 from 之后的 string 记号。
 */
function tokenize(src) {
    const t = [];
    let i = 0;
    const n = src.length;
    const isWord = (c) => /[A-Za-z0-9_$]/.test(c);
    while (i < n) {
        const ch = src[i];
        if (ch === '/' && src[i + 1] === '/') {
            while (i < n && src[i] !== NL) i++;
            continue;
        }
        if (ch === '/' && src[i + 1] === '*') {
            i += 2;
            while (i < n && !(src[i] === '*' && src[i + 1] === '/')) i++;
            i = Math.min(n, i + 2);
            continue;
        }
        if (ch === "'" || ch === '"' || ch === BT) {
            const q = ch;
            const start = i;
            i++;
            let val = '';
            while (i < n) {
                if (src[i] === '\\') { val += src[i + 1] || ''; i += 2; continue; }
                if (src[i] === q) { i++; break; }
                val += src[i];
                i++;
            }
            t.push({ type: 'string', value: val, start, end: i });
            continue;
        }
        if (isWord(ch)) {
            const start = i;
            while (i < n && isWord(src[i])) i++;
            t.push({ type: 'word', value: src.slice(start, i), start, end: i });
            continue;
        }
        if (ch === ' ' || ch === NL || ch === '\t' || ch === '\r') { i++; continue; }
        t.push({ type: 'punct', value: ch, start: i, end: i + 1 });
        i++;
    }
    return t;
}

/** 从记号流里抽出「模块路径字符串」的记号下标。 */
function specifierIndexes(toks) {
    const out = [];
    for (let k = 0; k < toks.length; k++) {
        const tk = toks[k];
        if (tk.type !== 'word') continue;
        const isImport = tk.value === 'import';
        const isExport = tk.value === 'export';
        if (!isImport && !isExport) continue;
        /* import.meta / 属性访问不是模块路径 */
        if (toks[k + 1] && toks[k + 1].type === 'punct' && toks[k + 1].value === '.') continue;
        /* 动态 import( ... ) */
        if (isImport && toks[k + 1] && toks[k + 1].type === 'punct' && toks[k + 1].value === '(') {
            const nx = toks[k + 2];
            if (nx && nx.type === 'string') out.push(k + 2);
            continue;
        }
        /* import x from STR / export * from STR / export { a } from STR / import STR */
        let seenFrom = false;
        for (let j = k + 1; j < toks.length && j < k + 200; j++) {
            const t2 = toks[j];
            if (t2.type === 'punct' && t2.value === ';') break;
            if (t2.type === 'word' && t2.value === 'from') { seenFrom = true; continue; }
            if (t2.type === 'string') {
                if (seenFrom || isImport) out.push(j);
                break;
            }
        }
    }
    return out;
}

/**
 * 算出入口文件集合的 import 闭包。
 *
 * @param {string} root      仓库根（绝对路径）
 * @param {string[]} entries 入口文件（仓库相对路径，正斜杠）
 * @returns {{ files: string[], missing: string[], byTop: Record<string, number> }}
 */
export function collectImportClosure(root, entries) {
    const seen = new Set();
    const missing = [];
    const stack = entries.slice();

    while (stack.length) {
        const cur = stack.pop();
        if (seen.has(cur)) continue;
        seen.add(cur);

        let toks;
        try {
            toks = tokenize(readFileSync(path.join(root, cur), 'utf8'));
        } catch (_e) {
            missing.push(cur);
            continue;
        }
        for (const idx of specifierIndexes(toks)) {
            const spec = toks[idx].value;
            if (!spec || spec[0] !== '.') continue;
            const bare = spec.split('?')[0];
            const next = path.normalize(path.join(path.dirname(cur), bare)).split(path.sep).join('/');
            if (next.startsWith('..')) continue;
            stack.push(next);
        }
    }

    const files = Array.from(seen).sort();
    const byTop = Object.create(null);
    for (const f of files) {
        const top = f.split('/')[0];
        byTop[top] = (byTop[top] || 0) + 1;
    }
    return { files, missing, byTop };
}

export const _internals = { tokenize, specifierIndexes };
