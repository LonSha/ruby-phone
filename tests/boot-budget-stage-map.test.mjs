/* P3-12「启动预算」：首屏时间与模块加载数进读数；超预算具名。
 *
 * 修前实测（真仓取证，不是推测）：
 *   · 预算表 `config/boot-budget.js` 的阶段名是 shell / router / first-data；
 *     而启动路径 `index.js` 记的是 `begin('core-modules')` / `begin('ui-modules')`。
 *     judgeBoot 直接拿预算键去段表里查 ⇒ `actual` **恒为 null** ⇒ 分段预算在真机上
 *     从来没超过线，只剩 total 兜底。一张「有预算、无读数」的表。
 *   · 「首屏时间」此前只有 `totalMs` = 各段 ms 之和（并发会重叠、也漏掉模块求值外的空档），
 *     它不是「用户等到首屏的时间」。
 *   · 「模块加载数」根本不在读数里：多加载 30 个模块这件事没有任何名字。
 *
 * 本测试钉住四条：段名映射真能命中真实段 / 首屏时间是墙钟而不是段和 /
 * 模块加载数进读数且超线按「个」具名 / 真仓接线（index.js 的记账点与映射不脱节）。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { createBootTiming, bootTimingLine } from '../config/boot-timing.js';
import { BOOT_BUDGET, BUDGET_STAGES, STAGE_SOURCES, judgeBoot, bootBudgetLine } from '../config/boot-budget.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

/** 造一份 collect() 形状的读数。 */
function snapOf(segs, extra) {
    const segments = segs.map(([name, ms]) => ({ name, ms, state: ms === null ? 'unmeasurable' : 'measured' }));
    const total = segments.reduce((a, s) => a + (typeof s.ms === 'number' ? s.ms : 0), 0);
    return Object.assign({ clock: 'ok', segments, totalMs: total }, extra || {});
}

test('A1 段名映射：真实段名 core-modules 超线要判成 shell（修前恒不超）', () => {
    const j = judgeBoot(snapOf([['core-modules', 200]]));
    assert.equal(j.verdict, 'over');
    const shell = j.stages.find((s) => s.stage === 'shell');
    assert.equal(shell.actual, 200, 'core-modules 的 200ms 必须被算进 shell 阶段（修前这里是 null）');
    assert.deepEqual(shell.sources, ['shell', 'core-modules']);
    assert.equal(j.exceeded[0].stage, 'shell');
    assert.equal(j.exceeded[0].overBy, 80, '200 - 预算 120');
    assert.ok(bootBudgetLine(j).includes('shell'));
});

test('A2 段名映射：真实段名 ui-modules 超线要判成 router', () => {
    const j = judgeBoot(snapOf([['ui-modules', 100]]));
    const router = j.stages.find((s) => s.stage === 'router');
    assert.equal(router.actual, 100, 'ui-modules 的 100ms 必须被算进 router 阶段');
    assert.equal(j.exceeded[0].stage, 'router');
    assert.equal(j.exceeded[0].overBy, 20);
});

test('A3 模块加载数进读数：超上限按「个」具名（不许套 ms 句式）', () => {
    assert.equal(typeof BOOT_BUDGET.modules, 'number');
    const j = judgeBoot(snapOf([['shell', 10]], { modules: { loads: BOOT_BUDGET.modules + 2, unique: 30 } }));
    assert.equal(j.verdict, 'over');
    const over = j.exceeded.find((x) => x.stage === 'modules');
    assert.ok(over, '模块数超线必须占一条 exceeded');
    assert.equal(over.unit, 'count');
    assert.equal(over.overBy, 2);
    assert.equal(j.modules.over, true);
    const line = bootBudgetLine(j);
    assert.ok(line.includes('个'), '按个报：' + line);
    assert.ok(!/\b42ms\b/.test(line), '模块数不是 ms：' + line);
});

test('A4 首屏时间取墙钟：firstDataMs 覆盖「各段之和」，且来源如实标出', () => {
    let t = 0;
    const bt = createBootTiming({ now: () => t });
    t = 120;
    bt.span('core-modules', 120);
    t = 700;
    assert.equal(bt.at('first-data'), 700, 'at() 记的是自启动起的墙钟');

    const snap = bt.collect();
    assert.equal(snap.firstDataMs, 700);
    const j = judgeBoot(snap);
    assert.equal(j.totalSource, 'first-data');
    assert.equal(j.totalMs, 700, 'total 预算读首屏墙钟，不是段和 120');

    /* 没有 first-data 的读数：如实退回段和，并标明来源（不假装是首屏）。 */
    const j2 = judgeBoot(snapOf([['core-modules', 120]]));
    assert.equal(j2.totalSource, 'sum-of-spans');
    assert.equal(j2.totalMs, 120);
});

test('A5 无钟：首屏与模块数都不许编 0，判「测不了」', () => {
    const bt = createBootTiming({ now: null });
    assert.equal(bt.at('first-data'), null, '无钟时 at() 如实 null');
    const snap = bt.collect();
    assert.equal(snap.firstDataMs, null);
    assert.equal(snap.clock, 'absent');
    const j = judgeBoot(snap);
    assert.equal(j.verdict, 'unmeasurable');
    assert.equal(j.ok, false, '「测不了」不是「达标」');
});

test('A6 模块加载数：次数 / 不同 / 失败 / 重复 四个读数都在，且进一行汇总', async () => {
    const bt = createBootTiming({ now: () => 1 });
    await bt.instrumentImport(Promise.resolve({}), './apps/x/a.js');
    await bt.instrumentImport(Promise.resolve({}), './apps/x/a.js');
    await bt.instrumentImport(Promise.resolve({}), './apps/x/b.js');
    await bt.instrumentImport(Promise.reject(new Error('boom')), './apps/x/c.js').catch(() => null);

    const snap = bt.collect();
    assert.equal(snap.modules.loads, 4, '四次加载（含失败那一次）');
    assert.equal(snap.modules.unique, 3, 'a.js 出现两次只算一个不同模块');
    assert.equal(snap.modules.failed, 1);
    assert.equal(snap.modules.repeated, 1);

    const line = bootTimingLine(snap);
    assert.ok(line.includes('模块 4 次加载'), '一行汇总要带模块数：' + line);
});

test('A7 真仓接线：index.js 的记账点与映射表不许脱节', () => {
    /* ① 映射表必须覆盖 index.js 里所有 begin() 的段名 —— 否则那张表又会「有预算、无读数」。 */
    const idx = read('index.js');
    const began = new Set();
    for (const m of idx.matchAll(/bootTiming\.begin\('([^']+)'\)/g)) began.add(m[1]);
    assert.ok(began.size >= 2, 'index.js 里应有启动段记账点');
    const covered = new Set();
    for (const k of Object.keys(STAGE_SOURCES)) for (const src of STAGE_SOURCES[k]) covered.add(src);
    for (const name of began) {
        assert.ok(covered.has(name), '段名 ' + name + ' 没进 STAGE_SOURCES ⇒ 它的耗时不会参与任何预算判定');
    }

    /* ② 预算阶段与映射表的键必须一致（两处各写一份就会漂）。 */
    assert.deepEqual(Object.keys(STAGE_SOURCES).sort(), [...BUDGET_STAGES].sort());

    /* ③ 首屏记账点必须真在「桌面渲染完」之后（记在渲染前就是把首屏记成「还没开始」）。 */
    const at = idx.indexOf("bootTiming.at('first-data')");
    assert.ok(at > 0, 'index.js 里必须有首屏墙钟记账点');
    const render = idx.lastIndexOf('homeScreen.render();', at);
    assert.ok(render > 0 && at - render < 600, '首屏记账点应紧跟 homeScreen.render() 之后');
});