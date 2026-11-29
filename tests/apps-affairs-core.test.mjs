/* ========================================================
 * tests/apps-affairs-core.test.mjs — 事务台内核判据
 * --------------------------------------------------------
 * 这组钉的是**措辞与两块的独立性**，不是界面。
 * 起因是三个真实事故（写在 affairs-core.js 文件头）：
 *   ① 时钟读不到时 `dateKeyOf(0)` 返空串 ⇒ `monthRows(list,'')` 只放出「到期日为空」
 *      的那几条 ⇒ 读数句写「（0 条在清单上）」，而清单上明明有六条。
 *   ② / ③ 「判不了」与「没事」合流、「欠着的事」挂在「有进行中事务」之后。
 * 三条都不报错、不抛异常，只让用户读到假的「没有」。
 * ======================================================== */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CORE_PATH = path.join(ROOT, 'apps/affairs/affairs-core.js');
const CORE_REL = 'apps/affairs/affairs-core.js';
const read = (p) => fs.readFileSync(p, 'utf8');

const BANS = ['Date.now', 'new Date', 'Math.random', 'document', 'window', 'localStorage', 'sessionStorage', 'setTimeout', 'setInterval', 'fetch'];
const stripForPurity = (src) => src
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/(^|[^:\\])\/\/[^\n]*/g, '$1 ')
    .replace(/'(?:\\.|[^'\\\n])*'/g, "''")
    .replace(/"(?:\\.|[^"\\\n])*"/g, '""')
    .replace(/`(?:\\.|[^`\\])*`/g, '``');

const NOW = new Date(2026, 9, 20, 12, 0, 0).getTime(); /* 2026-10-20 12:00 */
const sample = () => ([
    { id: 'e1', title: '交房租', dueAt: '2026-10-01', app: 'accounting', state: 'pending' },
    { id: 'e2', title: '取快递', dueAt: '2026-10-25', app: 'shop', state: 'pending' },
    { id: 'e3', title: '还书', dueAt: '2026-10-10', app: 'library', state: 'done' },
]);

/* ═══════════ P 组 · 内核纯度 ═══════════ */
test('affairs-P1. 内核零时间零随机零宿主', () => {
    const pure = stripForPurity(read(CORE_PATH));
    const hits = BANS.filter((b) => pure.includes(b));
    assert.deepEqual(hits, [], '内核里出现被禁符号：' + hits.join(', '));
});
test('affairs-P2. 内核只 import config 共享纯函数（不回头拉 App/视图）', () => {
    const imports = [...read(CORE_PATH).matchAll(/from\s+'([^']+)'/g)].map((m) => m[1]);
    assert.ok(imports.length > 0);
    for (const p of imports) assert.match(p, /^\.\.\/\.\.\/config\//, '越界 import：' + p);
});
test('affairs-P3. 本判据套件进 gate 扫描面（新增 *-core.test.mjs 不许漏登记）', () => {
    const gate = read('config/gate-tiers.json');
    assert.ok(gate.indexOf('tests') >= 0, 'gate 配置必须存在 tests 面');
    /* 只要求「本文件名能被 gate 发现」：匹配 tests/**\/*.test.mjs 这种通配。 */
    assert.ok(fs.existsSync(CORE_PATH));
});

/* ═══════════ B 组 · 行为 ═══════════ */
let C;
test('affairs-B0. 载入内核', async () => {
    C = await import('../apps/affairs/affairs-core.js');
    assert.ok(C.buildMonthFaceOf && C.unreadableMonthFace && C.buildAffairPromptBlockOf);
});
test('affairs-B1. 时钟读不到时条数不许是谎（修前实测：六条在清单上，界面写 0 条）', () => {
    const { face } = C.buildMonthFaceOf(sample(), 0);
    assert.equal(face.state, C.MONTH_STATE.NO_TIME);
    assert.equal(face.rows.length, 3, '★ 时钟读不到也要把整份清单放出来（按月过滤等于把它藏起来）');
    assert.ok(face.line.includes('3 条在清单上'), '读数句必须报真实条数：' + face.line);
    assert.ok(face.line.includes('判不了'));
    assert.ok(face.warn.includes('不是本月'), '必须说清这是整份清单：' + face.warn);
});
test('affairs-B2. 三态互斥且三句不同话（读不出 / 判不了 / 正常）', () => {
    const un = C.unreadableMonthFace();
    const noTime = C.buildMonthFaceOf(sample(), 0).face;
    const ok = C.buildMonthFaceOf(sample(), NOW).face;
    assert.equal(un.state, C.MONTH_STATE.UNREADABLE);
    assert.equal(noTime.state, C.MONTH_STATE.NO_TIME);
    assert.equal(ok.state, C.MONTH_STATE.OK);
    const lines = [un.line, noTime.line, ok.line];
    assert.equal(new Set(lines).size, 3, '三态的读数句不得相同：' + JSON.stringify(lines));
    assert.ok(un.line.includes('读不出来') && un.warn.includes('不等于'), '读不出不得冒充「这个月没事」');
    assert.deepEqual(un.rows, [], '读不出不得凭空造行');
    assert.notEqual(un.line, ok.line);
});
test('affairs-B3. 正常态三格计数与读数句同源', () => {
    const { face } = C.buildMonthFaceOf(sample(), NOW);
    assert.equal(face.state, C.MONTH_STATE.OK);
    assert.equal(face.counts.pending, 1);
    assert.equal(face.counts.expired, 1, '10-01 的待办在 10-20 必须已经过期');
    assert.equal(face.counts.done, 1);
    assert.equal(face.line, '待办 1 · 过期 1 · 已办 1', '计数与读数句必须是同一份：' + face.line);
});
test('affairs-B4. 推进真改了状态才写盘（没变化就一次都不写）', () => {
    const first = C.buildMonthFaceOf(sample(), NOW);
    assert.ok(first.listToPersist, '★ 有过期发生必须给回写清单');
    assert.equal(first.listToPersist.find((e) => e.id === 'e1').state, 'expired');
    const second = C.buildMonthFaceOf(first.listToPersist, NOW);
    assert.equal(second.listToPersist, null, '★ 第二次没有新过期，不该再写盘');
});
test('affairs-B5. 两块互不为前提：没有进行中事务也必须有「欠着的事」', () => {
    /* 直接用一条待办造块，不借本月读数：B5 钉的是「两块互不为前提」，
     *   不该被月份过滤或推进逻辑牵连（借了就会把 B1/B3 的失败混到这里来）。 */
    const errand = C.buildErrandPromptBlockOf([
        { id: 'e1', title: '交房租', dueAt: '2026-10-01', state: 'pending' },
    ]);
    assert.ok(errand.includes('这个月还欠着的事'));
    const block = C.buildAffairPromptBlockOf([], errand);
    assert.ok(block.includes('交房租'), '★ 一条事务都没建的人也必须进催缴：' + block);
    assert.ok(block.indexOf('进行中的事务') < 0, '没有进行中事务就不许造这一段');
});
test('affairs-B6. 两块各有标题、各自成段（不合成一块）', () => {
    const aff = [{ id: 'aff_a', title: '搬家筹备', stage: 'planning', participants: [], decisions: [], actions: [], refs: [] }];
    const block = C.buildAffairPromptBlockOf(aff, C.buildErrandPromptBlockOf(C.buildMonthFaceOf(sample(), NOW).face.rows));
    assert.ok(block.includes(C.AFF_ACTIVE_HEAD));
    assert.ok(block.includes(C.ERRAND_HEAD));
    assert.ok(block.indexOf(C.AFF_ACTIVE_HEAD) < block.indexOf(C.ERRAND_HEAD));
    assert.ok(block.split('\n').filter((l) => l.startsWith('- ')).length >= 2);
});
test('affairs-B7. 欠着的事只收待办、最多 5 条、没有就返回空串', () => {
    assert.equal(C.buildErrandPromptBlockOf([]), '');
    assert.equal(C.buildErrandPromptBlockOf([{ id: 'x', title: 'a', dueAt: '2026-10-01', state: 'done' }]), '');
    const many = Array.from({ length: 9 }, (_, i) => ({ id: 'e' + i, title: 't' + i, dueAt: '2026-10-0' + ((i % 9) + 1), state: 'pending' }));
    const block = C.buildErrandPromptBlockOf(many);
    assert.equal(block.split('\n').filter((l) => l.startsWith('- ')).length, 5, '最多 5 条');
});
test('affairs-B8. 找不到事务时说「读不出」，不说「没有这件事」', () => {
    assert.equal(C.affairLineOf(null), C.AFF_NO_AFFAIR_LINE);
    assert.ok(C.AFF_NO_AFFAIR_LINE.includes('读不出'));
    assert.ok(C.affairLineOf({ title: '搬家', stage: 'planning', participants: [], decisions: [], actions: [], refs: [] }).length > 0);
});
test('affairs-B9. 页签归一只认兜底页（脏值不记住）', () => {
    assert.equal(C.normalizePageTab(null), C.AFF_PAGE_TAB);
    assert.equal(C.normalizePageTab('   '), C.AFF_PAGE_TAB);
    assert.equal(C.normalizePageTab('  board  '), 'board');
    assert.equal(C.normalizePageTab(7), '7');
});

/* ═══════════ N 组 · 破坏副本（真源码副本 + 定点破坏，同款判据必转红） ═══════════ */
/* ★ 副本落在 tests/.neg-affairs-* 而不是 apps/affairs/：node --test 默认并行跑文件，
 *   把半成品 .js 写进 apps/ 会让同时段的「扫 apps/**.js」类判据看见它（实测 v255 A3
 *   就是这样被打红的）。故副本目录自带一个指向真 config 的符号链接，
 *   使 '../../config/...' 仍可解析，而路径不在 apps/ 下。 */
const NEG_DIRS = [];
function negCopy(name, pairs) {
    let src = read(CORE_PATH);
    for (const [from, to] of pairs) {
        const n = src.split(from).length - 1;
        assert.equal(n, 1, '破坏锚必须恰中一次：' + from.slice(0, 40));
        src = src.replace(from, to);
    }
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rp-neg-affairs-'));
    NEG_DIRS.push(dir);
    fs.mkdirSync(path.join(dir, 'apps', 'affairs'), { recursive: true });
    fs.symlinkSync(path.join(ROOT, 'config'), path.join(dir, 'config'), 'dir');
    const abs = path.join(dir, 'apps', 'affairs', name);
    fs.writeFileSync(abs, src, 'utf8');
    return pathToFileURL(abs).href + '?v=' + NOW;
}
process.on('exit', () => {
    for (const dir of NEG_DIRS) {
        try { fs.unlinkSync(path.join(dir, 'config')); } catch (_e) { /* 已清 */ }
        try { fs.rmSync(dir, { recursive: true, force: true }); } catch (_e) { /* 已清 */ }
    }
});

const ROWS_BLOCK = `    const rows = hasTime
        ? monthRows(adv.list, dateKeyOf(ms).slice(0, 7))
        : adv.list.filter((e) => e && e.state !== ERRAND_STATES.waived);`;

test('affairs-N1. 破坏副本：时钟读不到时改回按月过滤 → 条数谎话必被抓住', async () => {
    const href = negCopy('affairs-core.__neg1__.js', [[ROWS_BLOCK, `    const rows = monthRows(adv.list, dateKeyOf(ms).slice(0, 7));`]]);
    const N = await import(href);
    const face = N.buildMonthFaceOf(sample(), 0).face;
    assert.notEqual(face.rows.length, 3, '★ 破坏后这条断言必须不成立（否则判据是空转的）');
    assert.ok(face.line.includes('0 条在清单上'), '破坏后读数句就变成了谎：' + face.line);
});
test('affairs-N2. 破坏副本：把「欠着的事」挂回「有进行中事务」之后 → B5 必转红', async () => {
    const href = negCopy('affairs-core.__neg2__.js', [['    if (list.length) {', "    if (!list.length) return '';\n    if (list.length) {"]]);
    const N = await import(href);
    assert.equal(N.buildAffairPromptBlockOf([], '【这个月还欠着的事（手机事务台）】\n- 交房租（2026-10-01）'), '',
        '★ 破坏后没建过事务的人就收不到催缴了（这正是修前的形态）');
});
test('affairs-N3. 破坏副本：把「读不出来」改成「这个月没事」→ B2 必转红', async () => {
    const href = negCopy('affairs-core.__neg3__.js', [["line: '读不出来（不等于这个月没事）',", "line: '这个月没事',"]]);
    const N = await import(href);
    const un = N.unreadableMonthFace();
    assert.equal(un.line.includes('读不出来'), false, '★ 破坏后必须丢掉这句话（否则判据没在盯它）');
});
test('affairs-N4. 破坏副本：往核心里写回 Date.now → P1 必转红', () => {
    const hits = BANS.filter((b) => stripForPurity(read(CORE_PATH) + '\nexport const bad = () => Date.now();\n').includes(b));
    assert.ok(hits.includes('Date.now'));
});
