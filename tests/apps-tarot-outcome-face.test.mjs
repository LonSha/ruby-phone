/* ============================================================
 * tests/apps-tarot-outcome-face.test.mjs — R27-X12 判据（塔罗结果回填）
 *
 * 立项前提：塔罗有历史（`ruby_tarot_history`，条目含 at/question/spread/cards），
 *   但没有「当时问了什么、后来应验了吗」。本片给历史条目加结果态回填：
 *   应验 / 未应验 / 判不了 三档互斥 + 「待观察」单独成态（未回填 ≠ 未应验）。
 *
 * 判据取向：
 *   · 四态互不相同（不同形）：pending（待观察）不冒充任何一个结果；
 *   · 未回填必须是「待观察」且 filled=false，**不得显示成「未应验」**（本仓治过多次的静默错读）；
 *   · 脏值/缺省一律归待观察，不擅自判档；
 *   · 回填留痕、改判保留旧值（outcomeHistory 逐条留 from/to）、applyOutcome 不改入参；
 *   · 端到端：TarotApp.setOutcome 真落盘（复用同键）、越界返回 null；
 *   · 视图真接线（data-outcome-set 按钮 + 消费 face 出口，不自己重判档）。
 * ============================================================ */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
    OUTCOME_STATES, OUTCOME_LABELS,
    normalizeOutcome, outcomeOf, applyOutcome, outcomeLineOf, outcomeSelfCheck
} from '../apps/tarot/outcome-face.js';
import { TarotApp } from '../apps/tarot/tarot-app.js';

test('自检无问题', () => {
    const r = outcomeSelfCheck();
    assert.deepEqual(r.problems, []);
});

test('四态互不相同（不同形）', () => {
    const s = Object.values(OUTCOME_STATES);
    assert.equal(s.length, 4);
    assert.equal(new Set(s).size, 4);
    assert.deepEqual([...s].sort(), ['fulfilled', 'pending', 'unfulfilled', 'unjudgeable']);
});

test('未回填 = 待观察，且不是「未应验」', () => {
    const o = outcomeOf({ question: 'x' });
    assert.equal(o.state, OUTCOME_STATES.PENDING);
    assert.equal(o.label, '待观察');
    assert.equal(o.filled, false);
    assert.notEqual(o.label, OUTCOME_LABELS.unfulfilled);
    /* 负控制：待观察的读数行必须与「未应验」的读数行不同形。 */
    assert.notEqual(outcomeLineOf({}), outcomeLineOf({ outcome: OUTCOME_STATES.UNFULFILLED }));
});

test('脏值 / 未知值一律归「待观察」，不擅自判档', () => {
    assert.equal(normalizeOutcome('whatever'), OUTCOME_STATES.PENDING);
    assert.equal(normalizeOutcome(undefined), OUTCOME_STATES.PENDING);
    assert.equal(normalizeOutcome(''), OUTCOME_STATES.PENDING);
    assert.equal(outcomeOf({ outcome: 'fulfilled' }).state, OUTCOME_STATES.FULFILLED);
    assert.equal(outcomeOf({ outcome: 'unfulfilled' }).state, OUTCOME_STATES.UNFULFILLED);
    assert.equal(outcomeOf({ outcome: 'unjudgeable' }).state, OUTCOME_STATES.UNJUDGEABLE);
});

test('回填留痕 + 改判保留旧值 + 不改入参', () => {
    const e0 = { outcome: OUTCOME_STATES.PENDING, outcomeHistory: [] };
    const e1 = applyOutcome(e0, OUTCOME_STATES.FULFILLED, 1000);
    assert.equal(e1.outcome, OUTCOME_STATES.FULFILLED);
    assert.equal(e1.outcomeHistory.length, 1);
    assert.equal(e1.outcomeHistory[0].from, OUTCOME_STATES.PENDING);
    assert.equal(e1.outcomeHistory[0].to, OUTCOME_STATES.FULFILLED);
    assert.equal(e1.outcomeHistory[0].at, 1000);
    /* 入参不被改：applyOutcome 必须返回新对象。 */
    assert.equal(e0.outcome, OUTCOME_STATES.PENDING);
    assert.equal(e0.outcomeHistory.length, 0);
    /* 改判：应验 → 未应验，旧值（首次应验）仍可查。 */
    const e2 = applyOutcome(e1, OUTCOME_STATES.UNFULFILLED, 2000);
    assert.equal(e2.outcome, OUTCOME_STATES.UNFULFILLED);
    assert.equal(e2.outcomeHistory.length, 2);
    assert.equal(e2.outcomeHistory[0].to, OUTCOME_STATES.FULFILLED, '旧值必须保留');
    assert.equal(e2.outcomeHistory[1].to, OUTCOME_STATES.UNFULFILLED);
    /* 第一次结果对象不被后续改判污染。 */
    assert.equal(e1.outcome, OUTCOME_STATES.FULFILLED);
});

test('读不到时刻时 at 记 null（不编时间）', () => {
    const e1 = applyOutcome({}, OUTCOME_STATES.FULFILLED, undefined);
    assert.equal(e1.outcomeHistory[0].at, null);
});

test('读数行：待观察明写「不是未应验」；改判过报留痕次数', () => {
    assert.match(outcomeLineOf({}), /待观察/);
    assert.match(outcomeLineOf({}), /不是未应验/);
    const e1 = applyOutcome({}, OUTCOME_STATES.FULFILLED, 1);
    assert.match(outcomeLineOf(e1), /应验/);
    const e2 = applyOutcome(e1, OUTCOME_STATES.UNFULFILLED, 2);
    assert.match(outcomeLineOf(e2), /未应验/);
    assert.match(outcomeLineOf(e2), /改判留痕 2 次/);
});

test('端到端：TarotApp.setOutcome 真落盘、复用同键、越界返回 null', () => {
    const mem = new Map();
    const storage = { get: (k) => mem.get(k), set: (k, v) => mem.set(k, v) };
    const app = new TarotApp(null, storage);
    app.performDraw('single', '我会升职吗');
    assert.equal(app.history.length, 1);
    /* 新抽的牌默认待观察。 */
    assert.equal(outcomeOf(app.history[0]).state, OUTCOME_STATES.PENDING);
    /* 回填应验。 */
    const r1 = app.setOutcome(0, OUTCOME_STATES.FULFILLED);
    assert.equal(r1.outcome, OUTCOME_STATES.FULFILLED);
    assert.equal(r1.outcomeHistory.length, 1);
    /* 改判未应验，旧值保留。 */
    const r2 = app.setOutcome(0, OUTCOME_STATES.UNFULFILLED);
    assert.equal(r2.outcome, OUTCOME_STATES.UNFULFILLED);
    assert.equal(r2.outcomeHistory.length, 2);
    assert.equal(r2.outcomeHistory[0].to, OUTCOME_STATES.FULFILLED, '改判后旧值必须仍可查');
    /* 真落盘：复用同键 `ruby_tarot_history`，且带 outcome / outcomeHistory。 */
    const saved = JSON.parse(mem.get('ruby_tarot_history'));
    assert.equal(saved[0].outcome, OUTCOME_STATES.UNFULFILLED);
    assert.equal(saved[0].outcomeHistory.length, 2);
    assert.ok(saved[0].question === '我会升职吗');
    /* 越界返回 null，不抛、不写坏档。 */
    assert.equal(app.setOutcome(99, OUTCOME_STATES.FULFILLED), null);
    assert.equal(app.setOutcome(-1, OUTCOME_STATES.FULFILLED), null);
});

test('视图真接线：结果标记 + 回填按钮 + 消费 face（不自己重判档）', () => {
    const view = readFileSync(new URL('../apps/tarot/tarot-view.js', import.meta.url), 'utf8');
    const app = readFileSync(new URL('../apps/tarot/tarot-app.js', import.meta.url), 'utf8');
    /* 历史条目带结果态 attrs 与回填按钮。 */
    assert.match(view, /data-outcome="\$\{esc\(o\.state\)\}"/);
    assert.match(view, /data-outcome-line=/);
    assert.match(view, /data-outcome-set="\$\{i\}"/);
    assert.match(view, /data-outcome-val=/);
    /* 视图消费 face 出口，不自己判四态（判档只在 outcome-face 一处）。 */
    assert.match(view, /outcomeOf\(/);
    assert.match(view, /outcomeLineOf\(/);
    /* 应用层：回填方法 + 装配自检。 */
    assert.match(app, /setOutcome\(index, next\)/);
    assert.match(app, /applyOutcome\(/);
    assert.match(app, /outcomeSelfCheck\(/);
    /* 复用同键，不开新存储键。 */
    assert.match(app, /ruby_tarot_history/);
});
