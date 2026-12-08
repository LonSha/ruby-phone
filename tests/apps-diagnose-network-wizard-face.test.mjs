/* ============================================================
 * tests/apps-diagnose-network-wizard-face.test.mjs — R27-X6 判据（网络排查向导 · 只读）
 *
 * 立项前提：诊断中心网络面只有读数（制式/信号格/热点），断了之后玩家不知道下一步做什么。
 *   本片给一页只读排查向导：按现象给分步清单 + 依当前读数推荐现象。
 *   诊断中心是只读看板（零事件 / 零 storage），故交互式「点完成 / 存进度 / 跨重启续做」
 *   暂不做，如实记为诚实边界。
 *
 * 判据取向：
 *   · 三现象互斥且首步不同形（不能共用一份清单）；每现象 ≥2 步；
 *   · 推荐三态不同形：unknown / no-signal / inconclusive；
 *   · **读不到 ≠ 无信号**：信号格为 null / ok=false / 空行时一律 unknown，绝不落成 no-signal；
 *   · 有信号但无流量/延迟读数时 inconclusive（不擅自判死）；
 *   · 视图真接线（渲染卡 + 消费 face 出口，不自己重判）。
 * ============================================================ */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
    WIZARD_PHENOMENA, phenomena, wizardFor, recommendPhenomenon, recommendSelfCheck
} from '../apps/diagnose/network-wizard-face.js';

const faceOf = (bars, opts = {}) => ({
    rows: [
        { label: '信号格数', ok: bars !== null, value: bars === null ? '' : (String(bars) + ' / 4' + (bars <= 1 ? '（弱）' : '')), why: bars === null ? '没量过' : '' },
        { label: '网络制式', ok: opts.typeOk !== false, value: opts.typeOk === false ? '' : '5G', why: '' }
    ]
});

test('自检无问题', () => {
    assert.deepEqual(recommendSelfCheck().problems, []);
});

test('三现象互斥、各有 ≥2 步、首步不同形', () => {
    const list = phenomena();
    assert.equal(list.length, 3);
    assert.equal(new Set(list.map((p) => p.key)).size, 3);
    const firsts = list.map((p) => wizardFor(p.key).steps[0].title);
    assert.equal(new Set(firsts).size, 3, '三现象首步必须各不相同');
    list.forEach((p) => assert.ok(wizardFor(p.key).steps.length >= 2));
});

test('未知现象返回空清单（不瞎编）', () => {
    const w = wizardFor('nope');
    assert.equal(w.ok, false);
    assert.equal(w.steps.length, 0);
});

test('推荐三态不同形：unknown / no-signal / inconclusive', () => {
    const unknown = recommendPhenomenon(null).state;
    const noSignal = recommendPhenomenon(faceOf(0)).state;
    const inconclusive = recommendPhenomenon(faceOf(3)).state;
    assert.equal(unknown, 'unknown');
    assert.equal(noSignal, 'no-signal');
    assert.equal(inconclusive, 'inconclusive');
    assert.equal(new Set([unknown, noSignal, inconclusive]).size, 3);
});

test('读不到 ≠ 无信号：null / ok=false / 空行一律 unknown，不落成 no-signal', () => {
    /* 负控制：unknown 的结论文案必须与 no-signal 不同形（不能把「判不了」说成「无信号」）。 */
    const u = recommendPhenomenon(null);
    const n = recommendPhenomenon(faceOf(0));
    assert.equal(u.state, 'unknown');
    assert.notEqual(u.line, n.line);
    assert.match(u.line, /判不了/);
    /* 信号格 ok=false（宿主没给格）→ unknown，不是无信号。 */
    assert.equal(recommendPhenomenon({ rows: [{ label: '信号格数', ok: false, value: '' }, { label: '网络制式', ok: true, value: '5G' }] }).state, 'unknown');
    /* 没有信号格行（只有制式）→ unknown，不是无信号。 */
    assert.equal(recommendPhenomenon({ rows: [{ label: '网络制式', ok: true, value: '5G' }] }).state, 'unknown');
    /* 空 rows → unknown。 */
    assert.equal(recommendPhenomenon({ rows: [] }).state, 'unknown');
});

test('信号 0 格或无制式 → no-signal；有信号 → inconclusive（不擅自判死）', () => {
    assert.equal(recommendPhenomenon(faceOf(0)).state, 'no-signal');
    /* 有格数但制式读不到：按无信号方向排查。 */
    assert.equal(recommendPhenomenon(faceOf(3, { typeOk: false })).state, 'no-signal');
    const good = recommendPhenomenon(faceOf(3));
    assert.equal(good.state, 'inconclusive');
    assert.equal(good.key, null, 'inconclusive 不指定现象，让用户自己选');
});

test('视图真接线：渲染卡 + 消费 face 出口（不自己重判）', () => {
    const view = readFileSync(new URL('../apps/diagnose/diagnose-view.js', import.meta.url), 'utf8');
    assert.match(view, /from '\.\/network-wizard-face\.js'/);
    assert.match(view, /_networkWizardHtml\(pkg\)/);
    assert.match(view, /this\._networkWizardHtml\(pkg\)/);
    assert.match(view, /网络排查向导/);
    /* 视图消费 face 出口，不自己判现象/拼清单。 */
    assert.match(view, /recommendPhenomenon\(/);
    assert.match(view, /wizardFor\(/);
    assert.match(view, /phenomena\(\)/);
    /* 装配点自检。 */
    assert.match(view, /recommendSelfCheck\(\)/);
});

/* 确保 WIZARD_PHENOMENA 常量本身可用（视图以 phenomena() 遍历，此处只验证值稳定）。 */
test('WIZARD_PHENOMENA 三值稳定', () => {
    assert.deepEqual(
        [WIZARD_PHENOMENA.NO_SIGNAL, WIZARD_PHENOMENA.SIGNAL_NO_TRAFFIC, WIZARD_PHENOMENA.HIGH_LATENCY],
        ['no-signal', 'signal-no-traffic', 'high-latency']
    );
});