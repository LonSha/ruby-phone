/* ============================================================
 * tests/apps-caphealth-health-face.test.mjs — R27-O8 判据（11 条）
 *
 * 立项前提（本片的价值来源，两条都是「有数没给人看」）：
 *   ① 内核 capHealthSummary 早就算出 counts（ok/partial/unavailable/unverified），
 *      页面只印 summary.line 一行字 —— 用户得自己从六个徽章里数「几项要动手」。
 *      这就是计划里的「三指标」：不是三个新发明，是三个已经算好、此前没摆出来的数。
 *   ② 自检能攒出二十几条问题，视图只印 probs.slice(0, 3)，**且不说还有几条**。
 *
 * 判据取向：
 *   · 计数必须自查一遍（不信任 summary.counts —— 它正是被核对对象），
 *     两处不一致时明说，不挑一个当真；
 *   · 未验证不许并进「不可用」，也不许染成危险色；
 *   · 读数没取到 / 取数口不在位 都不许说成「全部不可用」；
 *   · 到册缺口要点名。
 * ============================================================ */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
    countsOf, countsCheck, indicatorsOf, healthLineOf, missingIdsOf,
    problemsOf, faceStateOf, faceOf, FACE_STATE_TEXT, stateTextOf, CAPABILITY_IDS
} from '../apps/caphealth/health-face.js';
import {
    capHealthSummary, CAP_STATE_TEXT, CAP_STATE_KEYS, CAP_STATES
} from '../config/capability-health.js';

const code = readFileSync(new URL('../apps/caphealth/health-face.js', import.meta.url), 'utf8');
const row = (id, state) => ({ id: id, state: state, label: id });
const six = (states) => CAPABILITY_IDS.map((id, i) => row(id, states[i] || 'unverified'));

test('① countsOf 逐态数对，且认不出的态不掺进任何一档', () => {
    const rows = [row('a', 'ok'), row('b', 'ok'), row('c', 'partial'), row('d', 'unverified'), row('e', 'mystery')];
    const c = countsOf(rows);
    assert.equal(c.ok, 2);
    assert.equal(c.partial, 1);
    assert.equal(c.unavailable, 0);
    assert.equal(c.unverified, 1);
    assert.equal(c.ok + c.partial + c.unavailable + c.unverified, 4, '五行只认出四行');
    assert.deepEqual(countsOf(null), { ok: 0, partial: 0, unavailable: 0, unverified: 0 });
});

test('② 与内核汇总对得上（拿真 capHealthSummary 交叉验，不自己造 counts）', () => {
    const sum = capHealthSummary({
        search: { present: true, probe: 'service', healthy: 'ok' },
        memory: { present: true, probe: 'service', healthy: 'partial' },
        notify: { present: true, probe: 'service', healthy: 'unavailable' }
    });
    const chk = countsCheck(sum.rows, sum);
    assert.equal(chk.known, true);
    assert.deepEqual(chk.disagreements, [], '本面数出来的必须与内核 counts 逐态相等');
    assert.equal(chk.mine.ok, 1);
    assert.equal(chk.mine.unverified, 3);
});

test('③ 两处计数不一致时明说不一致，不挑一个当真', () => {
    const rows = six(['ok', 'ok', 'ok', 'ok', 'ok', 'ok']);
    const bad = { counts: { ok: 6, partial: 1, unavailable: 0, unverified: 0 } };
    const chk = countsCheck(rows, bad);
    assert.equal(chk.known, true);
    assert.equal(chk.disagreements.length, 1);
    assert.equal(chk.disagreements[0].key, 'partial');
    const line = healthLineOf(rows, bad);
    assert.match(line, /两处计数不一致/);
    assert.match(line, /内核给/);
});

test('④ summary 没给 counts 时说「读不到」，不当成「一致」', () => {
    const chk = countsCheck(six(['ok']), { rows: [] });
    assert.equal(chk.known, false);
    assert.match(healthLineOf(six(['ok']), { rows: [] }), /汇总计数读不到/);
});

test('⑤ 三指标：能用 / 要动手 / 没测过，口径各不同且未验证不并进不可用', () => {
    const rows = six(['ok', 'ok', 'partial', 'unavailable', 'unverified', 'unverified']);
    const ind = indicatorsOf(rows, null);
    assert.equal(ind.length, 3);
    assert.deepEqual(ind.map((i) => i.key), ['usable', 'act', 'untested']);
    assert.equal(ind[0].value, 2);
    assert.equal(ind[0].text, '2/6');
    assert.equal(ind[1].value, 2, '要动手 = partial + unavailable');
    assert.match(ind[1].text, /部分 1 \+ 不可用 1/);
    assert.equal(ind[2].value, 2, '没测过单独一档');
    assert.match(ind[2].text, /不等于坏/);
    /* 未验证不许染成危险色，也不许算进要动手 */
    assert.equal(ind[2].tone, 'muted');
    assert.equal(ind[1].value + ind[2].value + ind[0].value, 6);
});

test('⑥ 三指标的 tone 跟着最坏那一项走', () => {
    assert.equal(indicatorsOf(six(['ok']), null)[0].tone, 'ok');
    assert.equal(indicatorsOf(six(['partial']), null)[0].tone, 'warn');
    assert.equal(indicatorsOf(six(['unavailable']), null)[0].tone, 'bad');
    /* 只要有一项不可用，「要动手」就是 bad，哪怕其余全 ok */
    const mixed = indicatorsOf(six(['ok', 'ok', 'ok', 'ok', 'ok', 'unavailable']), null);
    assert.equal(mixed[1].tone, 'bad');
    assert.equal(mixed[1].value, 1);
});

test('⑦ 自检问题：共 N 项、只列 3 项、另有 N-3 项没显示（旧版把这一句藏了）', () => {
    const sc = { problems: ['p1', 'p2', 'p3', 'p4', 'p5'], states: 4, capabilities: 6 };
    const pr = problemsOf(sc, 3);
    assert.equal(pr.total, 5);
    assert.equal(pr.shown.length, 3);
    assert.equal(pr.hidden, 2);
    assert.equal(pr.bad, true);
    assert.equal(pr.ran, true);
    const few = problemsOf({ problems: ['x'], states: 4 }, 3);
    assert.equal(few.hidden, 0, '不足 3 项时不许说「另有负数项」');
    const none = problemsOf({ problems: [], states: 4, capabilities: 6, fallbacks: 6 }, 3);
    assert.equal(none.bad, false);
    assert.equal(none.total, 0);
});

test('⑧ 自检没跑过 ≠ 自检通过', () => {
    const never = problemsOf(null, 3);
    assert.equal(never.ran, false);
    assert.equal(never.bad, false);
    const ran = problemsOf({ problems: [], states: 4 }, 3);
    assert.equal(ran.ran, true);
});

test('⑨ 五档面态：取数口不在位 / 没读数 / 有不可用 / 有部分可用 / 全没测过，各说各的', () => {
    assert.equal(faceStateOf([], false), 'face_missing');
    assert.equal(faceStateOf([], true), 'no_readings');
    assert.equal(faceStateOf(six(['unavailable']), true), 'degraded');
    assert.equal(faceStateOf(six(['partial']), true), 'partial');
    assert.equal(faceStateOf(six([]), true), 'untested_only');
    assert.equal(faceStateOf(six(['ok']), true), 'ok');
    const texts = Object.keys(FACE_STATE_TEXT).map((k) => FACE_STATE_TEXT[k]);
    assert.equal(new Set(texts).size, 6, '六档文案必须互不相同');
    /* 「没读数」与「不在位」都必须自己声明「这不是全部不可用」 */
    assert.match(FACE_STATE_TEXT.no_readings, /不是「全部不可用」/);
    assert.match(FACE_STATE_TEXT.face_missing, /不是「全部不可用」/);
    assert.equal(faceOf([], true).tone, 'muted', '没读数是中性，不是危险');
});

test('⑩ 到册缺口点名（缺一行不许显示成「那一项没事」）', () => {
    const rows = [row('search', 'ok'), row('memory', 'ok')];
    const miss = missingIdsOf(rows);
    assert.equal(miss.length, 4);
    assert.ok(miss.indexOf('notify') >= 0);
    assert.deepEqual(missingIdsOf([]), CAPABILITY_IDS.slice());
    assert.deepEqual(missingIdsOf(CAPABILITY_IDS.map((id) => row(id, 'ok'))), []);
});

test('⑪ 文案不另立一套 + 只读', () => {
    for (const k of CAP_STATE_KEYS) {
        assert.equal(stateTextOf(k), CAP_STATE_TEXT[k], '状态文案必须就是内核那张表：' + k);
    }
    assert.equal(stateTextOf('nonsense'), CAP_STATE_TEXT[CAP_STATES.UNVERIFIED], '认不出的态退到未验证，不许退到可用');
    assert.ok(!/storage\s*\./.test(code), '不许读 storage');
    assert.ok(!/window\.|document\./.test(code), '纯函数面不碰 DOM');
    assert.ok(!/writeReceipt|localStorage/.test(code), '不许写回执');
});