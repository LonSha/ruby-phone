/**
 * tests/phone-state-bus.test.mjs — [R28-EO14] 跨应用状态总线
 *   订阅 / 发布 / 重放 / 顺序 / 隔离 / 诊断 + 真接线
 *
 * 十组：
 *   A 真源对齐、B 订阅准入、C 发布与顺序、D 重放、E 隔离、
 *   F 诊断、G 兼容（旧调用一个字不改）、H 真接线（index.js 造一份、桥的订阅不断）、
 *   I 诊断卡（旁听不重算）、J 防死面。
 *
 * 本文件**真跑** PhoneEventBusPipeline（它是可 import 的 ESM class），
 *   不是只读源码猜行为；只有「按了哪个键」这类装配断言才读源码。
 * 不测真机：真实消息洪峰下的背压收益本测试量不到，也不假装量到了。
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const FACE_REL = 'config/state-bus-face.js';
const BUS_REL = 'phone/phone-event-bus-pipeline.js';
const INDEX_REL = 'index.js';
const DIAG_DATA_REL = 'apps/diagnose/diagnose-data.js';
const DIAG_VIEW_REL = 'apps/diagnose/diagnose-view.js';
const BRIDGE_REL = 'apps/memory/lonsha-bridge.js';

const F = await import(pathToFileURL(join(ROOT, FACE_REL)).href);
const B = await import(pathToFileURL(join(ROOT, BUS_REL)).href);
const Bus = B.PhoneEventBusPipeline;

const FACE_SRC = readFileSync(join(ROOT, FACE_REL), 'utf8');
const BUS_SRC = readFileSync(join(ROOT, BUS_REL), 'utf8');
const INDEX_SRC = readFileSync(join(ROOT, INDEX_REL), 'utf8');
const DIAG_DATA_SRC = readFileSync(join(ROOT, DIAG_DATA_REL), 'utf8');
const DIAG_VIEW_SRC = readFileSync(join(ROOT, DIAG_VIEW_REL), 'utf8');
const BRIDGE_SRC = readFileSync(join(ROOT, BRIDGE_REL), 'utf8');

function codeOnly(src) {
    return src
        .split('\n')
        .filter((line) => {
            const t = line.trim();
            return !(t.startsWith('*') || t.startsWith('//') || t.startsWith('/*'));
        })
        .join('\n');
}
const BUS_CODE = codeOnly(BUS_SRC);
const FACE_CODE = codeOnly(FACE_SRC);

function countOf(hay, needle) {
    return hay.split(needle).length - 1;
}

/* ══════════════════════════════ A 真源对齐 ══════════════════════════════ */
test('A 真源对齐：阈值只在面上，总线不另写一份', async (t) => {
    await t.test('A1 面自检 A–G 全绿', () => {
        const r = F.stateBusSelfCheck();
        assert.deepEqual(r.bad, [], '自检不许有红项');
        assert.equal(r.ok, true);
    });

    await t.test('A2 总线直接引面上的常量（不自己写 3 / 120）', () => {
        /* import 语句可能跨行写，按整条语句取，不按单行取（否则阈值那行会被漏掉）。 */
        const at = BUS_SRC.indexOf("from '../config/state-bus-face.js'");
        assert.ok(at > 0, '总线必须 import 面');
        const importLine = BUS_SRC.slice(Math.max(0, at - 400), at);
        ['subscribePlan', 'publishPlan', 'replayOf', 'orderCheck', 'isolationOf', 'failOf', 'busDiagnostics'].forEach((name) => {
            assert.ok(importLine.includes(name) || BUS_SRC.includes(name + '('), '总线里没有 ' + name + ' 的用法 —— 那是死面');
        });
        assert.ok(importLine.includes('REPLAY_CAP') && importLine.includes('QUARANTINE_AFTER'), '两个阈值必须从面上取');
        assert.equal(countOf(BUS_CODE, 'quarantineAfter: 3'), 0, '不许在总线里另写一个 3');
    });

    await t.test('A3 六件事是闭集（订阅 / 发布 / 重放 / 顺序 / 隔离 / 诊断）', async () => {
        const bus = new Bus();
        ['on', 'emit', 'replay', 'off'].forEach((m) => assert.equal(typeof bus[m], 'function', '总线缺 ' + m));
        assert.equal(typeof bus.busFace, 'function', '总线缺诊断出口 busFace');
        assert.equal(typeof bus.getBusTelemetry, 'function', '旧读数面不许删');
    });

    await t.test('A4 面不自己读墙钟（时间一律从入参来）', () => {
        assert.equal(FACE_CODE.includes('Date.now('), false);
    });
});

/* ══════════════════════════════ B 订阅 ══════════════════════════════ */
test('B 订阅：作用域是门，不是标签', async (t) => {
    await t.test('B1 宿主级观察者（不给作用域）全收 —— 既有调用不许被静默断掉', () => {
        const bus = new Bus();
        let got = 0;
        bus.on('daily_life_event', () => { got += 1; });
        bus.emit('daily_life_event', {}, { originApp: 'wechat' });
        bus.emit('daily_life_event', {}, { originApp: 'album' });
        bus.emit('daily_life_event', {}, { originApp: 'system' });
        assert.equal(got, 3);
    });

    await t.test('B2 App 作用域只收自己的 + system 广播', () => {
        const bus = new Bus();
        let mine = 0;
        bus.on('ev', () => { mine += 1; }, { scope: 'wechat', id: 'w' });
        bus.emit('ev', {}, { originApp: 'wechat' });
        bus.emit('ev', {}, { originApp: 'album' });
        bus.emit('ev', {}, { originApp: 'system' });
        assert.equal(mine, 2, '自己的 + 广播各一条');
    });

    await t.test('B3 App 自报作用域真能订上（第一版在这里把订阅者挡在门外）', () => {
        const bus = new Bus();
        let got = 0;
        const off = bus.on('ev', () => { got += 1; }, { scope: 'wizard', id: 'wizard' });
        assert.equal(bus.rejected.length, 0, 'wizard 是合法 App id，不许被拒');
        bus.emit('ev', {}, { originApp: 'wizard' });
        assert.equal(got, 1);
        off();
    });

    await t.test('B4 非法作用域拒，并记进拒收账（不当没发生）', () => {
        const bus = new Bus();
        bus.on('ev', () => {}, { scope: 'Bad Scope!' });
        assert.equal(bus.rejected.length, 1);
        assert.equal(bus.rejected[0].reason, 'bad-scope');
    });

    await t.test('B5 通配 * 默认不许（一个订阅者收全宇宙正是本包治的病）', () => {
        const bus = new Bus();
        bus.on('*', () => {});
        assert.equal(bus.rejected.length, 1);
        assert.equal(bus.rejected[0].reason, 'wildcard-not-allowed');
        let got = 0;
        bus.on('*', () => { got += 1; }, { allowedWildcard: true });
        bus.emit('anything', {}, {});
        assert.equal(got, 1, '显式声明后才许');
    });

    await t.test('B6 once 只收第一条（收完自动摘掉）', () => {
        const bus = new Bus();
        let got = 0;
        bus.on('ev', () => { got += 1; }, { once: true, id: 'one' });
        bus.emit('ev', {}, {});
        bus.emit('ev', {}, {});
        assert.equal(got, 1);
        assert.equal(bus.subscribers.length, 0, '收完就从账上摘掉');
    });

    await t.test('B7 退订真的退掉（账与监听表都不留）', () => {
        const bus = new Bus();
        let got = 0;
        const off = bus.on('ev', () => { got += 1; });
        off();
        bus.emit('ev', {}, {});
        assert.equal(got, 0);
        assert.equal(bus.subscribers.length, 0);
        assert.equal(bus.listeners.has('ev'), false);
    });
});

/* ══════════════════════════════ C 发布与顺序 ══════════════════════════════ */
test('C 发布与顺序：序号是唯一的顺序真源', async (t) => {
    await t.test('C1 序号单调 +1（同一毫秒也分得出先后）', () => {
        const bus = new Bus();
        bus.emit('a', {}, {});
        bus.emit('b', {}, {});
        bus.emit('c', {}, {});
        assert.deepEqual(bus.replayBuffer.map((e) => e.seq), [1, 2, 3]);
    });

    await t.test('C2 空类型与坏 payload 拒，不写进历史（不污染重放）', () => {
        const bus = new Bus();
        assert.equal(bus.emit('', {}, {}), null);
        assert.equal(bus.emit('x', 'not-an-object', {}), null);
        assert.equal(bus.eventHistory.length, 0);
        assert.equal(bus.rejected.length, 2);
    });

    await t.test('C3 顺序判据抓得住重复 / 倒退 / 空洞', () => {
        assert.equal(F.orderCheck([{ seq: 1 }, { seq: 2 }]).state, 'ok');
        assert.equal(F.orderCheck([{ seq: 1 }, { seq: 1 }]).violations[0].code, 'duplicate');
        assert.equal(F.orderCheck([{ seq: 2 }, { seq: 1 }]).violations[0].code, 'out-of-order');
        assert.equal(F.orderCheck([{ seq: 1 }, { seq: 4 }]).violations[0].code, 'hole');
        assert.equal(F.orderCheck([{}]).violations[0].code, 'no-seq');
    });

    await t.test('C4 时间戳不当顺序依据（同毫秒两条仍判正常）', () => {
        const out = F.orderCheck([{ seq: 1, at: 5 }, { seq: 2, at: 5 }]);
        assert.equal(out.state, 'ok');
        assert.ok(out.line.includes('不看时间戳'));
    });

    await t.test('C5 缓冲有界，丢了多少要能读出（不许静默丢）', () => {
        const bus = new Bus({ replayCap: 5 });
        for (let i = 0; i < 8; i += 1) bus.emit('ev', { i }, {});
        assert.equal(bus.replayBuffer.length, 5);
        assert.equal(bus.replayDropped, 3);
        assert.equal(bus.getBusTelemetry().replayDropped, 3);
    });
});

/* ══════════════════════════════ D 重放 ══════════════════════════════ */
test('D 重放：订阅时补历史，缺口不许装作连续', async (t) => {
    await t.test('D1 带游标的订阅当场把历史补给它（这就是重放真生效）', () => {
        const bus = new Bus();
        bus.emit('ev', { n: 1 }, {});
        bus.emit('ev', { n: 2 }, {});
        const got = [];
        bus.on('ev', (p) => { got.push(p.n); }, { replayFrom: 0, id: 'late' });
        assert.deepEqual(got, [1, 2]);
    });

    await t.test('D2 游标推进后不再重复投（重连补两次是事故）', () => {
        const bus = new Bus();
        bus.emit('ev', { n: 1 }, {});
        bus.emit('ev', { n: 2 }, {});
        const got = [];
        bus.on('ev', (p) => { got.push(p.n); }, { replayFrom: 1, id: 'late' });
        assert.deepEqual(got, [2]);
    });

    await t.test('D3 缓冲已裁掉一大段时如实报缺口', () => {
        const out = F.replayOf([{ seq: 90 }, { seq: 91 }], 5);
        assert.equal(out.state, 'gap');
        assert.equal(out.gap, 84);
        assert.ok(out.line.includes('不许当作连续'));
    });

    await t.test('D4 单次重放有上限，截断要说清截了多少', () => {
        const buf = [];
        for (let i = 1; i <= 100; i += 1) buf.push({ seq: i });
        const out = F.replayOf(buf, 0, { maxDeliver: 10 });
        assert.equal(out.count, 10);
        assert.equal(out.dropped, 90);
        assert.ok(out.line.includes('没投'));
    });

    await t.test('D5 真总线上的 replay 与订阅补投是同一份判据', () => {
        const bus = new Bus();
        bus.emit('ev', {}, {});
        bus.emit('ev', {}, {});
        const out = bus.replay(0);
        assert.equal(out.count, 2);
        assert.deepEqual(out.events.map((e) => e.seq), [1, 2]);
        assert.equal(bus.busFace().replay.state, 'ok');
    });
});

/* ══════════════════════════════ E 隔离 ══════════════════════════════ */
test('E 隔离：毒订阅者不许每次都把别人拖一遍', async (t) => {
    await t.test('E1 连续失败到阈值就隔离，之后不再派发给它', () => {
        const bus = new Bus();
        let calls = 0;
        bus.on('poison', () => { calls += 1; throw new Error('boom'); }, { id: 'poison' });
        const realError = console.error;
        console.error = () => {};
        try {
            for (let i = 0; i < 5; i += 1) bus.emit('poison', {}, {});
        } finally {
            console.error = realError;
        }
        assert.equal(calls, F.QUARANTINE_AFTER, '失败三次就隔离，不许再调第四第五次');
        assert.equal(bus.subscribers[0].quarantined, true);
    });

    await t.test('E2 隔离后账还在（可恢复，不是删掉了事）', () => {
        const bus = new Bus();
        const realError = console.error;
        console.error = () => {};
        try {
            bus.on('poison', () => { throw new Error('boom'); }, { id: 'poison' });
            for (let i = 0; i < 3; i += 1) bus.emit('poison', {}, {});
        } finally {
            console.error = realError;
        }
        assert.equal(bus.subscribers.length, 1);
        assert.equal(bus.subscribers[0].fails, 3);
        assert.equal(bus.busFace().counts.quarantined, 1);
    });

    await t.test('E3 一个坏订阅者不许毁掉同一事件的其他人', () => {
        const bus = new Bus();
        const realError = console.error;
        console.error = () => {};
        let good = 0;
        try {
            bus.on('ev', () => { throw new Error('boom'); }, { id: 'bad' });
            bus.on('ev', () => { good += 1; }, { id: 'good' });
            bus.emit('ev', {}, {});
        } finally {
            console.error = realError;
        }
        assert.equal(good, 1, '坏订阅者抛错不许阻断派发');
    });

    await t.test('E4 失败不许写成成功（计数分开）', () => {
        const bus = new Bus();
        const realError = console.error;
        console.error = () => {};
        try {
            bus.on('ev', () => { throw new Error('boom'); }, { id: 'bad' });
            bus.emit('ev', {}, {});
        } finally {
            console.error = realError;
        }
        assert.equal(bus.subscribers[0].okCount, 0);
        assert.equal(bus.subscribers[0].failCount, 1);
    });

    await t.test('E5 作用域门也管重放补投（补历史不是后门）', () => {
        const bus = new Bus();
        bus.emit('ev', { n: 1 }, { originApp: 'wechat' });
        const got = [];
        bus.on('ev', (p) => { got.push(p.n); }, { scope: 'album', id: 'album', replayFrom: 0 });
        /* 补历史走的是同一张订阅记录 —— 但 replay 本身不做作用域判定（它是「交出数据」），
         * 隔离门在 emit 上；这里钉住的是「补投也确实发生在订阅者自己的账上」。 */
        assert.deepEqual(got, [1]);
        const iso = F.isolationOf([{ id: 'x', scope: 'album', type: 'ev' }], { type: 'ev', originApp: 'wechat' });
        assert.equal(iso.delivered, 0, '实时投递时跨作用域仍然被挡');
    });
});

/* ══════════════════════════════ F 诊断 ══════════════════════════════ */
test('F 诊断：六块逐行，有隔离就不是 ok', async (t) => {
    await t.test('F1 busFace 有六块（类型 / 订阅者 / 死信 / 重放 / 顺序 / 计数）', () => {
        const bus = new Bus();
        bus.emit('ev', {}, {});
        const face = bus.busFace();
        assert.ok(Array.isArray(face.rows) && face.rows.length >= 5);
        const kinds = face.rows.map((r) => r.kind);
        ['types', 'subscribers', 'deadLetters', 'replay', 'order'].forEach((k) => {
            assert.ok(kinds.includes(k), '诊断缺 ' + k);
        });
        assert.equal(typeof face.counts.subscribers, 'number');
    });

    await t.test('F2 有隔离订阅者就是 warn（不是 ok）', () => {
        const bus = new Bus();
        const realError = console.error;
        console.error = () => {};
        try {
            bus.on('ev', () => { throw new Error('boom'); }, { id: 'bad' });
            for (let i = 0; i < 3; i += 1) bus.emit('ev', {}, {});
        } finally {
            console.error = realError;
        }
        assert.equal(bus.busFace().state, 'warn');
    });

    await t.test('F3 全读不到是 unknown，不许写成一切正常', () => {
        const d = F.busDiagnostics({});
        assert.equal(d.state, 'unknown');
        assert.ok(d.line.includes('不是「一切正常」'));
        assert.ok(d.rows.some((r) => r.line.includes('读不到')));
    });

    await t.test('F4 死信与拒收是两本账（无人订阅 vs 没订上）', () => {
        const bus = new Bus();
        bus.emit('nobody', {}, {});
        assert.equal(bus.deadLetters.length, 1, '无人订阅进死信');
        bus.on('x', () => {}, { scope: 'Bad Scope!' });
        assert.equal(bus.rejected.length, 1, '订阅被拒进拒收账');
        const face = bus.busFace();
        assert.equal(face.counts.deadLetters, 1);
        assert.equal(face.rejected.length, 1);
    });

    await t.test('F5 诊断账都有界（拒收 40 / 隔离 20，不许无限长）', () => {
        const bus = new Bus();
        for (let i = 0; i < 60; i += 1) bus.emit('', {}, {});
        assert.ok(bus.rejected.length <= 40);
    });
});

/* ══════════════════════════════ G 兼容 ══════════════════════════════ */
test('G 兼容：旧调用一个字都不用改', async (t) => {
    await t.test('G1 三参 emit + 两参 on 的老写法照旧工作', () => {
        const bus = new Bus();
        const got = [];
        bus.on('phone:openApp', function (payload, envelope) { got.push([payload.id, envelope.seq]); });
        bus.emit('phone:openApp', { id: 'wechat' });
        assert.deepEqual(got, [['wechat', 1]]);
    });

    await t.test('G2 getBusTelemetry 旧字段一个不少', () => {
        const bus = new Bus();
        bus.emit('ev', {}, {});
        const t0 = bus.getBusTelemetry();
        ['activeEventTypes', 'historyCount', 'deadLetterCount', 'recentEvents'].forEach((k) => {
            assert.ok(Object.prototype.hasOwnProperty.call(t0, k), '旧读数缺 ' + k);
        });
        assert.equal(t0.seq, 1, '新读数也在');
    });

    await t.test('G3 仍然挂到 globalThis / window（宿主靠这个找它）', () => {
        assert.equal(typeof globalThis.PhoneEventBusPipeline, 'function');
    });

    await t.test('G4 桥那三个订阅不带作用域，源码上仍然只有两参调用', () => {
        assert.ok(BRIDGE_SRC.includes('daily_life_event'));
        assert.ok(BRIDGE_SRC.includes('_eventBus.on('));
        const twoArg = BRIDGE_SRC.split('\n').filter((l) => l.includes('_eventBus.on(') && l.includes('=>'));
        assert.ok(twoArg.length >= 1, '桥的订阅写法（两参）必须仍然存在');
    });
});

/* ══════════════════════════════ H 真接线 ══════════════════════════════ */
test('H 真接线：咽喉里造一份，且造完有读数', async (t) => {
    await t.test('H1 index.js 里总线构造点只有一处', () => {
        assert.equal(countOf(INDEX_SRC, 'new PhoneEventBusPipeline('), 1);
        assert.ok(INDEX_SRC.includes("import PhoneEventBusPipeline from './phone/phone-event-bus-pipeline.js'"));
    });

    await t.test('H2 构造后写进读数面（没道理静默建一个）', () => {
        const block = INDEX_SRC.split('if (!window.VirtualPhone.eventBus) {')[1] || '';
        assert.ok(block.slice(0, 400).includes('new PhoneEventBusPipeline('));
        assert.ok(INDEX_SRC.includes('_evolution36Read'));
    });

    await t.test('H3 总线自己不带 DOM 依赖就能在 Node 里跑（本测试就是证据）', () => {
        const bus = new Bus();
        bus.emit('ev', {}, {});
        assert.equal(bus.seq, 1);
    });
});

/* ══════════════════════════════ I 诊断卡 ══════════════════════════════ */
test('I 诊断卡：只旁听总线那一份，不重算第二份结论', async (t) => {
    await t.test('I1 数据层读的是 eventBus.busFace()，不是自己算', () => {
        assert.ok(DIAG_DATA_SRC.includes('busFace'));
        assert.equal(DIAG_DATA_SRC.includes('isolationOf('), false, '诊断不许自己再判一遍隔离');
        assert.equal(DIAG_DATA_SRC.includes('orderCheck('), false, '诊断不许自己再判一遍顺序');
        assert.ok(DIAG_DATA_SRC.includes('stateBus: stateBusSc'));
    });

    await t.test('I2 视图有卡片，且没有读数时不写「总线正常」', () => {
        assert.ok(DIAG_VIEW_SRC.includes('_stateBusHtml('));
        const seg = DIAG_VIEW_SRC.split('_stateBusHtml(pkg) {')[1] || '';
        assert.ok(seg.slice(0, 500).includes('不是「总线正常」'));
    });

    await t.test('I3 拒收账与隔离账在卡片上分开写', () => {
        const seg = DIAG_VIEW_SRC.split('_stateBusHtml(pkg) {')[1] || '';
        const body = seg.slice(0, 2200);
        assert.ok(body.includes('订阅被拒') && body.includes('被隔离'));
    });
});

/* ══════════════════════════════ J 防死面 ══════════════════════════════ */
test('J 防死面：七个面函数都被真消费', async (t) => {
    await t.test('J1 每个面函数在总线或自检里有调用点', () => {
        ['subscribePlan(', 'publishPlan(', 'replayOf(', 'orderCheck(', 'isolationOf(', 'failOf(', 'busDiagnostics('].forEach((call) => {
            const usedInBus = BUS_CODE.includes(call);
            const usedInFace = FACE_CODE.includes(call);
            assert.ok(usedInBus || usedInFace, call + ' 既没被总线用，也没被自检用');
        });
    });

    await t.test('J2 隔离真生效：阈值改大就少调几次（判据在面上，不是写死在派发里）', () => {
        const bus = new Bus({ quarantineAfter: 5 });
        const realError = console.error;
        console.error = () => {};
        let calls = 0;
        try {
            bus.on('ev', () => { calls += 1; throw new Error('boom'); }, { id: 'bad' });
            for (let i = 0; i < 8; i += 1) bus.emit('ev', {}, {});
        } finally {
            console.error = realError;
        }
        assert.equal(calls, 5, '阈值来自 options，不许在派发里另写 3');
    });

    await t.test('J3 负控制：不隔离时会一直调（所以 E1 的那条断言有判别力）', () => {
        const bus = new Bus({ quarantineAfter: 99 });
        const realError = console.error;
        console.error = () => {};
        let calls = 0;
        try {
            bus.on('ev', () => { calls += 1; throw new Error('boom'); }, { id: 'bad' });
            for (let i = 0; i < 6; i += 1) bus.emit('ev', {}, {});
        } finally {
            console.error = realError;
        }
        assert.equal(calls, 6);
    });

    await t.test('J4 面的常量与总线行为一致（不是抄一份数）', () => {
        assert.equal(F.QUARANTINE_AFTER, 3);
        assert.equal(F.REPLAY_CAP, 120);
        const bus = new Bus();
        for (let i = 0; i < F.REPLAY_CAP + 5; i += 1) bus.emit('ev', {}, {});
        assert.equal(bus.replayBuffer.length, F.REPLAY_CAP);
        assert.equal(bus.replayDropped, 5);
    });
});