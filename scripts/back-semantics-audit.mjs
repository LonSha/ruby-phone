#!/usr/bin/env node
/* ============================================================
 * scripts/back-semantics-audit.mjs — 返回语义同步门（P3-11）
 * ------------------------------------------------------------
 * 【为什么有这道门】
 *   修前实测：本仓有两条返回触发路径各说各话 ——
 *     物理返回键 → back-guard 的 popstate → 先关浮层；
 *     右滑手势   → 只退视图，浮层不参与。
 *   同一次「返回」，按键与手势做两件事，玩家学不到一套语义。
 *   治法是立唯一决策器 config/back-semantics.js，本门负责把「不同步」挡在门外：
 *     ① apps/ 下不许有 App 自己实现返回（history.back/pushState/go、popstate 监听）
 *        —— 那就是第二套语义；
 *     ② 决策器 decideBack 的返回值只许落在 BACK_STEPS 这三档上，且顺序即优先级
 *        （closer ⇒ 有浮层必先关；无浮层有视图 ⇒ view；都没有 ⇒ app）。
 *   红即「不同步」。这道门把 tests/back-semantics.test.mjs 里那条判据搬到了每次 check 上，
 *   所以它不是「建好却没人用」的账外函数。
 *
 * 【诚实边界】
 *   · 只读源码、只做静态判定；不跑运行时，也就不会替你验证「关了浮层后确实没退视图」
 *     （那是 tests/back-semantics.test.mjs 的 A5/A6 干的活）；
 *   · 扫不到 apps/ 直接判红：扫描面为空时「零违规」是假绿。
 * ============================================================ */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BACK_STEPS, backSemanticsAudit, decideBack } from '../config/back-semantics.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const APPS = path.join(ROOT, 'apps');

function walk(dir, out = []) {
    for (const name of fs.readdirSync(dir)) {
        const p = path.join(dir, name);
        const st = fs.statSync(p);
        if (st.isDirectory()) walk(p, out);
        else if (name.endsWith('.js')) out.push(p);
    }
    return out;
}

const OWN_HISTORY = [
    /history\.(back|pushState|go)\s*\(/,
    /addEventListener\(\s*['"]popstate['"]/,
    /onpopstate\s*=/
];

let bad = 0;

if (!fs.existsSync(APPS)) {
    console.log('[back-semantics] ✗ apps/ 不存在：扫描面为空，零违规是假绿');
    process.exit(1);
}

const files = walk(APPS);
const rows = [];
const offenders = [];
for (const file of files) {
    const src = fs.readFileSync(file, 'utf8');
    const rel = path.relative(ROOT, file);
    const ownHistory = OWN_HISTORY.some((re) => re.test(src));
    const swipeBack = /handleSwipeBack/.test(src);
    if (ownHistory) offenders.push(rel);
    rows.push({ appId: rel, swipeBack, ownHistory });
}

if (files.length <= 50) {
    console.log('[back-semantics] ✗ 只扫到 ' + files.length + ' 个 App 文件：扫描面太小，判定不成立');
    bad += 1;
}

const audit = backSemanticsAudit(rows);
console.log('[back-semantics] ' + audit.note + ' · 扫描 ' + files.length + ' 个 App 文件');

if (audit.absent || audit.total !== rows.length) {
    console.log('[back-semantics] ✗ 逐 App 分区不守恒：total=' + audit.total + ' 扫描=' + rows.length);
    bad += 1;
}
if (offenders.length) {
    console.log('[back-semantics] ✗ ' + offenders.length + ' 个 App 自己实现返回（第二套语义）：');
    for (const o of offenders) console.log('    ' + o);
    bad += 1;
}
if (!audit.ok) {
    console.log('[back-semantics] ✗ 不同步：' + audit.unsynced.map((u) => u.appId + '(' + u.reason + ')').join(', '));
    bad += 1;
}

/* 决策器闭集：三档、顺序即优先级。喂越界/非数/缺字段，答案只能更保守，不许换档。 */
const steps = [...BACK_STEPS];
const CASES = [undefined, null, -1, 0, 1, 3, 'x', NaN];
const seen = new Set();
for (const closers of CASES) {
    for (const viewDepth of CASES) {
        const d = decideBack({ closers, viewDepth });
        const step = d && d.step;
        seen.add(step);
        const want = (typeof closers === 'number' && closers > 0) ? 'closer'
            : ((typeof viewDepth === 'number' && viewDepth > 0) ? 'view' : 'app');
        if (step !== want) {
            console.log('[back-semantics] ✗ decideBack({closers:' + String(closers) + ', viewDepth:'
                + String(viewDepth) + '}) 给出 ' + String(step) + '，按口径应为 ' + want);
            bad += 1;
        }
        if (!steps.includes(step)) {
            console.log('[back-semantics] ✗ 决策器给出了闭集外的台阶 ' + String(step));
            bad += 1;
        }
    }
}
console.log('[back-semantics] 决策器闭集 ' + steps.join(' → ') + ' · 实测出现 ' + [...seen].filter((s) => steps.includes(s)).length + ' 档');

if (bad > 0) {
    console.log('[back-semantics] ✗ 门禁未通过');
    process.exit(1);
}
console.log('[back-semantics] ✓ App 侧无第二套返回语义 / 决策器只在闭集内出档 / 分区守恒');
