/* ============================================================
 * tests/apps-diagnose-hardware-trend-face.test.mjs — R27-X8 判据（硬件越线告警）
 * 判据取向：越线判档（低电量/高温）+ 读不到≠无告警 + 阈值方向 + 视图真接线。
 * ============================================================ */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { hardwareTrendFace, hardwareTrendSelfCheck } from '../apps/diagnose/hardware-trend-face.js';

test('自检无问题', () => {
    assert.deepEqual(hardwareTrendSelfCheck().problems, []);
});

test('低电量 → 告警·低电量；正常电量 → 不告警', () => {
    const low = hardwareTrendFace([{ label: '电量', ok: true, value: '5%（低电）' }]);
    assert.equal(low.state, 'alert');
    assert.ok(low.alerts.some((a) => a.label === '电量' && a.cause === '低电量'));
    const ok = hardwareTrendFace([{ label: '电量', ok: true, value: '80%' }]);
    assert.equal(ok.state, 'ok');
});

test('高温 → 告警·高温；正常温度 → 不告警（阈值方向不同）', () => {
    const hot = hardwareTrendFace([{ label: '电池温度', ok: true, value: '45.0 °C' }]);
    assert.equal(hot.state, 'alert');
    assert.ok(hot.alerts.some((a) => a.label === '电池温度' && a.cause === '高温'));
    const cool = hardwareTrendFace([{ label: '电池温度', ok: true, value: '30.0 °C' }]);
    assert.equal(cool.state, 'ok');
});

test('读不到 ≠ 无告警：ok=false → unknown，不渲染「0 条告警」', () => {
    const unk = hardwareTrendFace([{ label: '电量', ok: false, value: '' }, { label: '电池温度', ok: false, value: '' }]);
    assert.equal(unk.state, 'unknown');
    assert.match(unk.line, /读不到/);
    assert.doesNotMatch(unk.line, /0 条/);
});

test('非量化项被忽略（不影响判档）', () => {
    const r = hardwareTrendFace([{ label: '电源档位', ok: true, value: '正常' }, { label: '电量', ok: true, value: '80%' }]);
    assert.equal(r.state, 'ok');
    assert.equal(r.metrics.length, 1, '只量电量一项，电源档不算');
});

test('视图真接线：硬件卡追加告警行 + 消费 face', () => {
    const view = readFileSync(new URL('../apps/diagnose/diagnose-view.js', import.meta.url), 'utf8');
    assert.match(view, /from '\.\/hardware-trend-face\.js'/);
    assert.match(view, /hardwareTrendFace\(rows\)/);
    assert.match(view, /data-hw-trend=/);
    assert.match(view, /hardwareTrendSelfCheck\(\)/);
});