/* tests/settings-drift.test.mjs — [P4-14] 设置信息架构 · 改动清单判据
 *
 * 现场：`settings-ia-panel` 已有组目录 / 跨 tab 搜索 / 统一恢复默认，但「我改过哪几项」
 * 只在点「恢复默认」时才出现；而它只能对账 `IA_RESET_ENTRIES` 的 10 项，
 * 设置页真实有几百项 —— 不说明覆盖面，「都是默认值」就会被读成「我什么都没改过」。
 * 本套测试盯四件事：
 *   ① 四态不同形：没有登记项 / 一项都读不到 / 都是默认值 / 有改动；
 *   ② 读不到 ≠ 没改过（read 抛错或没给 read 都不许塌成 clean）；
 *   ③ 没登记 ≠ 没改过（untracked 必须出现在总述里，0/0 不给 0%）；
 *   ④ 差异判定沿用 settings-ia.js#iaResetPlan（本模块不写第二个 sameValue）。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { settingsDrift, settingsDriftLine, DRIFT_LIMITS, DRIFT_STATES } from '../config/settings-drift.js';
import { IA_RESET_ENTRIES } from '../config/settings-ia.js';

const REPO = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');

const entry = (o) => Object.assign({ id: 'e1', group: 'general', label: '界面字号', storageKey: 'k1', default: 100 }, o);

const reader = (map) => (key) => {
    if (Object.prototype.hasOwnProperty.call(map, key)) return map[key];
    return undefined;
};

/* ---------- A1：四态不同形 ---------- */

test('A1 没有登记项 / 一项都读不到 / 都是默认值 / 有改动 四态不同形', () => {
    const none = settingsDrift({ entries: [], read: reader({}) });
    assert.equal(none.state, DRIFT_STATES.NO_ENTRIES);
    assert.equal(none.coverage.tracked, 0);

    const unknown = settingsDrift({ entries: [entry({})], read: () => { throw new Error('boom'); } });
    assert.equal(unknown.state, DRIFT_STATES.UNKNOWN);

    const clean = settingsDrift({ entries: [entry({})], read: reader({ k1: 100 }) });
    assert.equal(clean.state, DRIFT_STATES.CLEAN);
    assert.equal(clean.changedTotal, 0);

    const drifted = settingsDrift({ entries: [entry({})], read: reader({ k1: 120 }) });
    assert.equal(drifted.state, DRIFT_STATES.DRIFTED);
    assert.equal(drifted.changedTotal, 1);

    /* 四态四句话，互不相同。 */
    const lines = [none.line, unknown.line, clean.line, drifted.line];
    assert.equal(new Set(lines).size, 4);
});

/* ---------- A2：读不到 ≠ 没改过 ---------- */

test('A2 read 抛错 / 根本没给 read 都不许塌成「都是默认值」', () => {
    const noReader = settingsDrift({ entries: [entry({})] });
    assert.equal(noReader.state, DRIFT_STATES.UNKNOWN, '没有读句柄 ≠ 都是默认值');
    assert.match(noReader.line, /一项都读不到/);
    assert.match(noReader.line, /不是「都没改过」/);

    const halfBroken = settingsDrift({
        entries: [entry({ id: 'a', storageKey: 'ka' }), entry({ id: 'b', storageKey: 'kb' })],
        read: (k) => { if (k === 'ka') throw new Error('x'); return 100; }
    });
    assert.equal(halfBroken.state, DRIFT_STATES.CLEAN, '还有读得到的项，就不是 unknown');
    assert.equal(halfBroken.unreadable, 1);
    assert.match(halfBroken.line, /另有 1 项读不到/);
});

/* ---------- A3：没登记 ≠ 没改过（覆盖面） ---------- */

test('A3 覆盖面：untracked 必须进总述；设置页项数未知时 percent 为 null', () => {
    const b = settingsDrift({ entries: [entry({}), entry({ id: 'e2', storageKey: 'k2' })], indexTotal: 386, read: reader({}) });
    assert.equal(b.coverage.tracked, 2);
    assert.equal(b.coverage.total, 386);
    assert.equal(b.coverage.untracked, 384);
    assert.equal(b.coverage.percent, 1);
    assert.match(b.line, /另有 384 项未登记，是否改过看不到/);

    /* 没给项数：不许写 0%。 */
    const noTotal = settingsDrift({ entries: [entry({})], read: reader({}) });
    assert.equal(noTotal.coverage.percent, null);
    assert.equal(noTotal.coverage.untracked, 0);
    assert.equal(/0%/.test(noTotal.line), false);

    /* 设置页项数比登记数还少（索引没认全）：不写负数。 */
    const weird = settingsDrift({ entries: [entry({}), entry({ id: 'e2', storageKey: 'k2' })], indexTotal: 1, read: reader({}) });
    assert.equal(weird.coverage.untracked, 0);
});

/* ---------- A4：差异判定沿用 iaResetPlan 口径 ---------- */

test('A4 「没设过」不算改过；设成不同值才算，且 from 如实给', () => {
    const e = [entry({})];
    assert.equal(settingsDrift({ entries: e, read: reader({}) }).state, DRIFT_STATES.CLEAN, '键不在存储里 = 没设过');
    assert.equal(settingsDrift({ entries: e, read: reader({ k1: '' }) }).state, DRIFT_STATES.CLEAN, '空串视为没设过');

    const b = settingsDrift({ entries: e, read: reader({ k1: 0 }) });
    assert.equal(b.state, DRIFT_STATES.DRIFTED, '0 与默认 100 不同 ⇒ 改过（0 是真实读数）');
    assert.equal(b.changed[0].from, 0);
    assert.equal(b.changed[0].fromSet, true);
    assert.equal(b.changed[0].to, 100);

    const boolEntry = settingsDrift({
        entries: [entry({ id: 'b', storageKey: 'kb', default: true })],
        read: reader({ kb: false })
    });
    assert.equal(boolEntry.state, DRIFT_STATES.DRIFTED, '布尔默认值也要判得动');
});

/* ---------- A5：截断只影响显示 ---------- */

test('A5 改过很多时只列 DRIFT_LIMITS.rows 条；未列出的如实报', () => {
    const entries = [];
    const map = {};
    for (let i = 0; i < DRIFT_LIMITS.rows + 2; i += 1) {
        entries.push(entry({ id: 'e' + i, storageKey: 'k' + i, default: 100 }));
        map['k' + i] = 120;
    }
    const b = settingsDrift({ entries: entries, read: reader(map) });
    assert.equal(b.changedTotal, DRIFT_LIMITS.rows + 2);
    assert.equal(b.changed.length, DRIFT_LIMITS.rows);
    assert.equal(b.hidden, 2);
    assert.match(b.line, /另 2 项未列出/);

    const few = settingsDrift({ entries: [entry({})], read: reader({ k1: 120 }) });
    assert.equal(few.hidden, 0);
    assert.equal(/未列出/.test(few.line), false);
});

/* ---------- A6：真实登记表跑得动 ---------- */

test('A6 真实 IA_RESET_ENTRIES（10 项）默认无改动时是 clean，且覆盖面按真实项数算', () => {
    assert.equal(IA_RESET_ENTRIES.length >= 10, true);
    const empty = settingsDrift({ read: reader({}), indexTotal: 386 });
    assert.equal(empty.state, DRIFT_STATES.CLEAN);
    assert.equal(empty.coverage.tracked, IA_RESET_ENTRIES.length);
    assert.equal(empty.coverage.untracked, 386 - IA_RESET_ENTRIES.length);

    const key = IA_RESET_ENTRIES[0].storageKey;
    const one = settingsDrift({
        read: (k) => (k === key ? 'CHANGED-VALUE' : undefined),
        indexTotal: 386
    });
    assert.equal(one.state, DRIFT_STATES.DRIFTED);
    assert.equal(one.changedTotal, 1);
    assert.equal(one.changed[0].id, IA_RESET_ENTRIES[0].id);
});

/* ---------- A7：文案与纯函数 ---------- */

test('A7 总述逐态可读；坏输入不炸', () => {
    assert.match(settingsDriftLine(null), /读不出/);
    const b = settingsDrift({ entries: [entry({})], read: reader({ k1: 120 }), indexTotal: 1 });
    assert.match(b.line, /10 项登记项|1 项登记项/);
    assert.match(b.line, /改过/);
    assert.equal(b.line.indexOf('未登记'), -1, '登记数 ≥ 总项数时不写未登记');
});

/* ---------- A8：纯函数 + 只复用一份口径 + 真上屏 ---------- */

test('A8 判据不读时钟/不碰 DOM/不读存储；差异判定复用 iaResetPlan；面板真渲染', () => {
    const judge = fs.readFileSync(path.join(REPO, 'config/settings-drift.js'), 'utf8');
    assert.equal(/Date\.now/.test(judge), false);
    assert.equal(/new Date/.test(judge), false);
    assert.equal(/document\./.test(judge), false);
    assert.equal(/localStorage|sessionStorage/.test(judge), false);
    assert.equal(/storage\.get/.test(judge), false, '判据不自己读存储');
    /* 只复用一份差异口径：既 import 了 iaResetPlan，也不该再定义 sameValue。 */
    assert.equal(/iaResetPlan/.test(judge), true);
    assert.equal(/function sameValue/.test(judge), false, '不许写第二个 sameValue');

    const panel = fs.readFileSync(path.join(REPO, 'apps/settings/settings-ia-panel.js'), 'utf8');
    assert.equal(/import \{ settingsDrift \}/.test(panel), true);
    assert.equal(/function refreshDrift\(\)/.test(panel), true, '面板要有刷新函数');
    assert.equal(/refreshDrift\(\);/.test(panel), true, '挂载后要真调一次');
    assert.equal(/panel\.appendChild\(driftBox\);/.test(panel), true, '段要真插进面板');
    assert.equal(/\.r25-ia-drift-head\{/.test(panel), true, '段要有活样式（内联 style 表）');

    /* 设置信息架构面板自身仍被主文件挂载（不是死在仓库里的孤儿模块）。 */
    const app = fs.readFileSync(path.join(REPO, 'apps/settings/settings-app.js'), 'utf8');
    assert.equal(/mountIaPanel/.test(app), true);
});
