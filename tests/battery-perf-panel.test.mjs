/* P3-17「电池与性能面板」：真读数；无读数说明不编造。
 *
 * 修前实测（真仓取证）：
 *   · 电量有真源（deviceFace().battery → config/device-face-bridge.js 的 batteryFaceOf），
 *     但只有状态栏那一个格子在用，**没有任何面板**把它给玩家看；
 *   · 性能有真源（config/perf-sampler.js 的 readings()，挂载点 VirtualPhone.motion.perf()），
 *     同样没有面板；
 *   · 于是「电池与性能」这一面在玩家侧是空的。
 *
 * 本测试钉四件事：真读数真的进面板 / 缺读数带得出原因且绝不填假值 /
 * 「宿主不支持」与「真 0 条」不同形 / 诊断页真建卡且读数来自宿主。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { batteryPerfRows, batteryPerfPanel, batteryPerfLine } from '../config/battery-perf-panel.js';
import { batteryPerfFace, batteryPerfFaceText, batteryPerfRows as rowsOfFace } from '../apps/diagnose/diagnose-data.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

/** 造一份 deviceFace().battery 形状的读数。 */
const batteryRead = (level, charging) => ({ ok: true, why: '', battery: { level, charging: charging === true } });

test('A1 电量真读数进面板：87% + 充电中（口径借 batteryFaceOf，不重算）', () => {
    const rows = batteryPerfRows({ battery: batteryRead(87, true) });
    /* 两行固定是「电量 / 性能」，顺序即展示顺序（键名不在模块里另存一份常量：
     *   那份常量只有测试消费，dead-export 门会判它「建好了却没人用」）。 */
    assert.deepEqual(rows.map((r) => r.key), ['battery', 'perf']);
    const b = rows[0];
    assert.equal(b.ok, true);
    assert.ok(b.value.includes('87'), '真读数要带百分比：' + b.value);
    assert.ok(b.value.includes('充电'), '充电状态不许丢：' + b.value);
    assert.equal(b.detail.level, 87);
    assert.equal(b.detail.charging, true);
});

test('A2 缺电量：ok:false + 原因具名，绝不填 85% / 0%（那是假读数）', () => {
    const rows = batteryPerfRows({ battery: { ok: false, why: 'no_domain' } });
    const b = rows[0];
    assert.equal(b.ok, false);
    assert.equal(b.value, '', '缺读数时值必须是空串，不许有「看着合理」的数');
    assert.equal(b.why, 'no_domain');
    assert.equal(b.detail.level, null);

    /* 中枢在、但给不出能用的电量 ⇒ 也是「读不到」，不是「没电」。 */
    const threw = batteryPerfRows({ battery: { ok: true, battery: { level: null } } })[0];
    assert.equal(threw.ok, false);
    assert.ok(threw.why.length > 0);
    assert.ok(!threw.value.includes('0%'), '不许把读失败写成 0%：' + threw.value);
});

test('A3 「宿主不支持」与「真 0 条」必须不同形', () => {
    const unsupported = batteryPerfRows({ perf: { probed: true, supported: false, reason: 'no PerformanceObserver' } })[1];
    assert.equal(unsupported.ok, false);
    assert.equal(unsupported.why, 'perf-unsupported');
    assert.equal(unsupported.value, '', '不支持时不许说「0 条」（那是把没测说成很流畅）');

    const zero = batteryPerfRows({ perf: { probed: true, supported: true, armed: true, count: 0, limit: 60 } })[1];
    assert.equal(zero.ok, true, '支持且订阅了、就是没出现长任务 ⇒ 这是真 0，可以说');
    assert.ok(zero.value.includes('0 条'));
    assert.equal(zero.detail.count, 0);
});

test('A4 还没探过 ≠ 不支持：给 perf-unprobed，不冒充任何一种', () => {
    const row = batteryPerfRows({ perf: { probed: false, supported: false, armed: false } })[1];
    assert.equal(row.ok, false);
    assert.equal(row.why, 'perf-unprobed');
    assert.notEqual(row.why, 'perf-unsupported');
});

test('A5 面板读数：每行都给得出「值」或「原因」，一行都不许含糊', () => {
    const panel = batteryPerfPanel({ battery: batteryRead(42, false), perf: { probed: true, supported: true, count: 3, maxMs: 128.4, limit: 60 } });
    assert.equal(panel.ok, true);
    assert.equal(panel.readable, 2);
    assert.deepEqual(panel.missing, []);
    assert.ok(panel.rows[1].value.includes('3 条'));
    assert.ok(panel.rows[1].value.includes('128'), '最长耗时要给出：' + panel.rows[1].value);

    /* 两个真源都没挂：仍然 ok（缺读数也是诚实读数），但每一行都要说得出原因。 */
    const empty = batteryPerfPanel({});
    assert.equal(empty.ok, true);
    assert.deepEqual(empty.missing, [], '没有「既无值又无原因」的行');
    assert.equal(empty.readable, 0);
    assert.ok(empty.rows.every((r) => r.why.length > 0), '缺读数必须逐行给原因');
    assert.ok(empty.note.includes('读不到'), '一行结论要说出来：' + empty.note);

    assert.ok(batteryPerfLine(null).includes('无读数'));
});

test('A6 真仓接线：诊断页从宿主取两路真源，并真建卡', () => {
    const data = read('apps/diagnose/diagnose-data.js');
    assert.ok(/export function batteryPerfFace\(win\)/.test(data), '诊断内核必须有这一面');
    assert.ok(/host\.deviceFace\(\)/.test(data), '电量必须读宿主 deviceFace（不是自己造一个）');
    assert.ok(/host\.motion\.perf\(\)/.test(data), '性能必须读宿主 motion.perf()');
    assert.ok(/batteryPerf: batteryPerfSc,/.test(data), '这一面必须进诊断包（否则视图拿不到）');

    const view = read('apps/diagnose/diagnose-view.js');
    assert.ok(/_batteryPerfHtml\(pkg\)/.test(view), '视图必须有这张卡');
    assert.ok(/<h3>电池与性能/.test(view), '卡片标题要在场');
    assert.ok(/读不到 · /.test(view), '缺读数的行要印出原因，不许留空');

    /* 行为：假宿主喂真读数 ⇒ 面板读到真值。 */
    const face = batteryPerfFace({
        VirtualPhone: {
            deviceFace: () => ({ battery: batteryRead(63, false) }),
            motion: { perf: () => ({ probed: true, supported: true, armed: true, count: 1, maxMs: 52, limit: 60 }) }
        }
    });
    assert.equal(face.readable, 2, '两路都给了真读数：' + JSON.stringify(face.rows));
    const rows = rowsOfFace(face);
    assert.ok(rows[0].value.includes('63'));
    assert.ok(rows[1].value.includes('52'));
    assert.ok(batteryPerfFaceText(face).includes('电池与性能'));
});

test('A7 不编造：面板与视图里都不许出现「缺读数时的默认值」', () => {
    const panel = read('config/battery-perf-panel.js');
    /* 判据：电量/性能的缺失分支一律写空串 + why；不出现 `|| 85` / `|| 0` 这类兜底值。 */
    assert.equal(/\|\|\s*85/.test(panel), false, '不许把 85% 当兜底');
    assert.equal(/count\s*\|\|\s*0/.test(panel), false, '不许把「没数」当 0 条');
    const view = read('apps/diagnose/diagnose-view.js');
    const at = view.indexOf('_batteryPerfHtml(pkg) {');
    const body = view.slice(at, at + 900);
    assert.ok(/r\.ok === true/.test(body), '视图必须按 ok 分支渲染（真读数与读不到两条路）');
    assert.equal(/\|\|\s*0\s*\+/.test(body), false, '缺读数不许补 0');
});