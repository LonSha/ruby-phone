/**
 * tests/apps-diagdesk-coord-real-kernel.test.mjs — [R29-DM7] 协调台二十行对真内核：不抛、不空、不回到旧错参
 *
 * 为什么要有这一件：`tests/apps-diagdesk-coord-desk.test.mjs` 用的是**桩中枢**，它证的是
 *   「调用到了」。可本轮（DM7）真动手时撞见的病是「调用到了、也成功了、但每一项都是空的」——
 *   包装把 state 当 spec、把 id 当对象、把 async 的函数不 await，桩永远发现不了这种病，
 *   因为桩不关心参数形状。于是这一件换真中枢跑：判据只问三件
 *
 *   ① 每行的默认参数喂下去**不许抛**（DM6 的 context-card 就抛在这里）；
 *   ② 返回**不许是「成功但空」**（键少于 2 个、或每个值都空/假 ⇒ 视为空壳）；
 *   ③ 那 12 条本轮修过的包装，**不许再回到旧错参的形态**（逐条点名旧特征 + 点名应有的真效果）。
 *
 * 口径：这里不测内核的业务算得对（那归各内核自己的测试），只测「中枢这一层把参数给对了」。
 *   所以断言落在形态与个别硬效果上，不去钉一遍业务数值。
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const ORCH_REL = 'config/subsystem-orchestrator.js';
const FACE_REL = 'apps/diagdesk/subsystem-coord-face.js';

const { SubsystemOrchestrator } = await import(pathToFileURL(join(ROOT, ORCH_REL)).href);
const { COORD_OPS } = await import(pathToFileURL(join(ROOT, FACE_REL)).href);

/* 本轮修过签名的那 12 行（中枢包装，DM6 之前零消费，DM7 接线并纠参）。 */
const DM7_KEYS = [
    'co-built-world', 'creator-bundle', 'relay-intent', 'media-project', 'mentorship',
    'anchor-resume', 'scenario', 'response-cadence', 'proposal-verdict', 'diff-desk',
    'opportunities', 'sharing'
];
/* 旧错参留下的特征词：见到任何一个，就说明参数形状又被打回去了。 */
const OLD_MARKERS = [
    'proposer-and-summary-required',
    'missing-app-or-target-id',
    'invalid_scenario',
    'invalid_proposal',
    'invalid-issue',
    'invalid_issue',
    'project-not-found',
    'title-required',
    'unauthorized',
    'missing-character-id'
];

function makeStorage() {
    const store = new Map();
    return {
        get(k, d) {
            if (store.has(k)) return store.get(k);
            return d === undefined ? null : d;
        },
        set(k, v) { store.set(k, v); return true; },
        remove(k) { store.delete(k); return true; }
    };
}
function makeReal() {
    return new SubsystemOrchestrator(makeStorage());
}
function cloneArgs(op) {
    return JSON.parse(JSON.stringify(op.args));
}
function opOf(key) {
    for (let i = 0; i < COORD_OPS.length; i += 1) {
        if (COORD_OPS[i].key === key) return COORD_OPS[i];
    }
    return null;
}
function brief(v) {
    let s = '';
    try { s = JSON.stringify(v); } catch (_e) { s = '[序列化失败]'; }
    if (typeof s !== 'string' || !s) s = '[序列化失败]';
    return s.length > 240 ? s.slice(0, 240) + ' ...' : s;
}
/** 「有东西」的判据：至少有一个值不是空对象 / 空数组 / null / 假。 */
function hasSubstance(res) {
    if (!res || typeof res !== 'object') return false;
    const vals = Object.values(res);
    for (let i = 0; i < vals.length; i += 1) {
        const v = vals[i];
        if (v === true) return true;
        if (typeof v === 'number' && v !== 0) return true;
        if (typeof v === 'string' && v.length > 0) return true;
        if (Array.isArray(v) && v.length > 0) return true;
        if (v && typeof v === 'object' && Object.keys(v).length > 0) return true;
    }
    return false;
}

test('D1 二十四行的默认参数喂真中枢，一行都不许抛', () => {
    const real = makeReal();
    const threw = [];
    for (let i = 0; i < COORD_OPS.length; i += 1) {
        const op = COORD_OPS[i];
        assert.equal(typeof real[op.method], 'function', '中枢没有这个方法：' + op.method);
        try {
            real[op.method](...cloneArgs(op));
        } catch (e) {
            threw.push(op.key + ' -> ' + String((e && e.message) || e));
        }
    }
    assert.deepEqual(threw, [], '这些行的默认参数直接把内核打抛了：' + threw.join(' / '));
});

test('D2 二十四行都不许是「成功但空」：至少两个键、且真有一项不空', () => {
    const real = makeReal();
    const hollow = [];
    for (let i = 0; i < COORD_OPS.length; i += 1) {
        const op = COORD_OPS[i];
        const res = real[op.method](...cloneArgs(op));
        const keys = (res && typeof res === 'object') ? Object.keys(res) : [];
        const empty = (res === undefined) || (res === null) || keys.length < 2 || !hasSubstance(res);
        if (empty) hollow.push(op.key + ' -> ' + brief(res));
    }
    assert.deepEqual(hollow, [], '这些行回的是空壳（参数形状可能又错了）：' + hollow.join(' / '));
});

test('D3 本轮修过的 12 条不许回到旧错参形态', () => {
    const real = makeReal();
    const bad = [];
    for (let i = 0; i < DM7_KEYS.length; i += 1) {
        const op = opOf(DM7_KEYS[i]);
        assert.ok(op, '台面上没有这一行：' + DM7_KEYS[i]);
        const res = real[op.method](...cloneArgs(op));
        const text = brief(res);
        for (let j = 0; j < OLD_MARKERS.length; j += 1) {
            if (text.indexOf(OLD_MARKERS[j]) >= 0) {
                bad.push(op.key + ' 命中了旧错参特征 ' + OLD_MARKERS[j] + '：' + text);
            }
        }
    }
    assert.deepEqual(bad, [], bad.join(' / '));
});

test('D4 四条硬效果：师徒真暂停、对照真合并、剧本真换节点、锚点真带 app', () => {
    const real = makeReal();
    const mentor = real.pauseMentorship({ ...cloneArgs(opOf('mentorship'))[0] });
    assert.ok(mentor && typeof mentor === 'object', '师徒实践回了空');
    assert.equal(mentor.isPaused, true, '暂停那一行没有真打上 isPaused');
    assert.ok(mentor.projectId, '暂停回执里没有项目号');

    const diff = real.handleDiffEditing(...cloneArgs(opOf('diff-desk')));
    assert.ok(diff && diff.applied, '差异台没有 applied 回执');
    assert.ok(typeof diff.applied.mergedText === 'string' && diff.applied.mergedText.length > 0,
        '合并后的正文是空的');
    assert.equal(diff.applied.acceptedCount, 1, '采纳段数不对');

    const moved = real.advanceScenario(...cloneArgs(opOf('scenario')));
    assert.equal(moved.success, true, '剧本推进没成功');
    assert.equal(moved.currentNodeId, 'n2', '剧本没有真的走到下一节点');
    assert.equal(moved.previousNodeId, 'n1');

    const anchor = real.anchorWorkspaceResume(...cloneArgs(opOf('anchor-resume')));
    assert.ok(anchor && anchor.anchor, '锚点回执里没有 anchor');
    assert.equal(anchor.anchor.app, 'notes', '锚点丢掉了 app');
    assert.equal(anchor.anchor.targetId, 't1', '锚点丢掉了 targetId');
});
