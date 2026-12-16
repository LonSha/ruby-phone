/**
 * tests/apps-diagdesk-coord-desk.test.mjs — [R29-DM6] 子系统协调台：面 / 跑一次 / 视图出口
 *
 * 治的债：config/subsystem-orchestrator.js 有二十四个方法在产品端零调用。DM6 接进前十二个，DM7 补完后十二个，本包现在盯全二十四行
 *   接成诊断案头的「协调台」页签。本文件钉的是**接线本身**，不是内核的业务结论：
 *
 *   A 面：二十四行的键唯一、方法名真在中枢原型上、默认参数能解析成数组；
 *   B 跑一次：二十四行逐行真调到中枢（收到的参数按位置等于模板）、坏参数与无中枢与抛错三种
 *     失败态各自的文案、结论只认 ok 字段；
 *   C 出口：页签白名单与 TABS 都收了 coord、视图真渲染出二十四个按钮与二十四个参数框、
 *     静态调用点不许用动态取名字（那会让死方法账本上的条目继续挂着）。
 *
 * 口径：本文件不测真机渲染，只在 node 层跑 app 与 view 的真代码；中枢用桩，
 *   因为本件要证的是「调用到了」而不是「内核算得对」（后者归各内核自己的测试）。
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const FACE_REL = 'apps/diagdesk/subsystem-coord-face.js';
const APP_REL = 'apps/diagdesk/diagdesk-app.js';
const VIEW_REL = 'apps/diagdesk/diagdesk-view.js';
const ORCH_REL = 'config/subsystem-orchestrator.js';

const F = await import(pathToFileURL(join(ROOT, FACE_REL)).href);
const { DiagdeskApp } = await import(pathToFileURL(join(ROOT, APP_REL)).href);
const { DiagdeskView } = await import(pathToFileURL(join(ROOT, VIEW_REL)).href);
const { SubsystemOrchestrator } = await import(pathToFileURL(join(ROOT, ORCH_REL)).href);

const OPS = F.COORD_OPS;

/* ---------------------------------------------------------------- 夹具 */
function makeStorage() {
    const store = new Map();
    return {
        store,
        get(k, d) {
            if (store.has(k)) return store.get(k);
            return d === undefined ? null : d;
        },
        set(k, v) { store.set(k, v); return true; }
    };
}
/** 桩中枢：每个方法都记账，返回值默认带 ok=true；需要抛错的行由调用方覆写。 */
function makeHub() {
    const calls = [];
    const hub = { calls };
    for (let i = 0; i < OPS.length; i += 1) {
        const name = OPS[i].method;
        hub[name] = function () {
            const args = [];
            for (let j = 0; j < arguments.length; j += 1) args.push(arguments[j]);
            calls.push({ method: name, args });
            /* auth-grant 要回一个真 id，好让 auth-revoke 那一行有号可用。 */
            if (name === 'manageAuthGrant') return { ok: true, grant: { id: 'g-1' }, hasPerm: true };
            return { ok: true, method: name };
        };
    }
    return hub;
}
function setKernel(hub) {
    globalThis.window = { VirtualPhone: { subsystems: hub } };
}
function clearKernel() {
    globalThis.window = { VirtualPhone: {} };
}
function makeApp() {
    return new DiagdeskApp({ getContentContainer: () => null }, makeStorage());
}

/* ---------------------------------------------------------------- A 面 */
test('A1 面：二十四行、键唯一、每行字段齐全', () => {
    assert.equal(OPS.length, 24);
    const seen = new Set();
    for (let i = 0; i < OPS.length; i += 1) {
        const op = OPS[i];
        assert.ok(op.key && !seen.has(op.key), '键重复或为空：' + String(op.key));
        seen.add(op.key);
        assert.ok(op.label && op.method && op.hint, '字段缺：' + op.key);
        assert.ok(op.modeText && op.modeText.length > 0, 'modeText 缺：' + op.key);
        assert.ok(Object.prototype.hasOwnProperty.call(op, 'args'), 'args 缺：' + op.key);
        assert.ok(Array.isArray(op.args), 'args 不是数组：' + op.key);
    }
});

test('A2 面点名的二十四个方法都真在中枢原型上（不许编名字）', () => {
    for (let i = 0; i < OPS.length; i += 1) {
        const op = OPS[i];
        assert.equal(typeof SubsystemOrchestrator.prototype[op.method], 'function',
            '中枢没有这个方法：' + op.method);
    }
});

test('A3 默认参数都是能解析的 JSON 数组（坏参数会让「跑一次」直接拒跑）', () => {
    for (let i = 0; i < OPS.length; i += 1) {
        const txt = JSON.stringify(OPS[i].args);
        const back = JSON.parse(txt);
        assert.ok(Array.isArray(back), '模板不是数组：' + OPS[i].key);
        assert.equal(back.length, OPS[i].args.length);
    }
});

/* ---------------------------------------------------------------- B 跑一次 */
test('B1 二十四行逐行真调到中枢，参数按位置等于模板', () => {
    const hub = makeHub();
    setKernel(hub);
    const app = makeApp();
    for (let i = 0; i < OPS.length; i += 1) {
        const op = OPS[i];
        const r = app.coordRun(op.key);
        assert.equal(r.ok, true, op.key + ' 没跑通：' + r.line);
        assert.equal(r.why, '', op.key + ' 不该带 why：' + r.why);
    }
    /* 二十四行各调一次：桩里记的调用条数必须正好二十四条（不多调、不重复调）。 */
    assert.equal(hub.calls.length, OPS.length);
    for (let i = 0; i < OPS.length; i += 1) {
        const op = OPS[i];
        const hit = hub.calls.filter((c) => c.method === op.method);
        assert.equal(hit.length, 1, op.method + ' 调用次数不对');
        if (op.key === 'auth-revoke') {
            /* 撤销那一行的号来自上一行内核回的 id，不是台面自己编的。 */
            assert.deepEqual(hit[0].args, ['g-1']);
        } else {
            assert.deepEqual(hit[0].args, op.args, op.method + ' 收到的参数与模板不一致');
        }
    }
});

test('B2 坏参数两种形态各自拒跑，中枢零调用', () => {
    const hub = makeHub();
    setKernel(hub);
    const app = makeApp();
    app.coordSetArgs('lease', '{not json');
    const r1 = app.coordRun('lease');
    assert.equal(r1.ok, false);
    assert.equal(r1.why, 'bad-json');
    assert.equal(hub.calls.length, 0);
    app.coordSetArgs('lease', '{"mb":256}');
    const r2 = app.coordRun('lease');
    assert.equal(r2.ok, false);
    assert.equal(r2.why, 'bad-shape');
    assert.equal(hub.calls.length, 0);
    /* 拒跑也要说明白，不许静默。 */
    assert.ok(r1.line.indexOf('没跑') >= 0);
    assert.ok(r2.line.indexOf('没跑') >= 0);
});

test('B3 无中枢：报「中枢没挂上」，不当成没有可跑的东西，也不当成功', () => {
    clearKernel();
    const app = makeApp();
    const r = app.coordRun('lease');
    assert.equal(r.ok, false);
    assert.equal(r.why, 'no-hub');
    assert.ok(r.line.indexOf('中枢没挂上') >= 0);
    const vm = app.coordVm();
    assert.equal(vm.attached, false);
    assert.equal(vm.rows.length, OPS.length, '没中枢时台面照常列出来');
    assert.ok(vm.line.indexOf('中枢没挂上') >= 0);
});

test('B4 内核抛错照抄 threw（不写「应该成功了」）', () => {
    const hub = makeHub();
    hub.leaseAppResource = function () { throw new Error('quota-boom'); };
    setKernel(hub);
    const app = makeApp();
    const r = app.coordRun('lease');
    assert.equal(r.ok, false);
    assert.equal(r.why, 'threw');
    assert.ok(r.line.indexOf('quota-boom') >= 0);
    assert.ok(r.line.indexOf('不是 ok') >= 0);
});

test('B5 结论只认 ok 字段：没给 ok 的返回值写「ok 字段没给」', () => {
    assert.equal(F.coordLineOf({ ok: true, a: 1 }).indexOf('ok=true'), 0);
    assert.equal(F.coordLineOf({ ok: false, why: 'x' }).indexOf('ok=false'), 0);
    assert.equal(F.coordLineOf({ grant: { id: 'g' } }).indexOf('ok 字段没给'), 0);
    assert.ok(F.coordLineOf(undefined).indexOf('不是 ok') >= 0);
    assert.ok(F.coordLineOf(null).indexOf('不是 ok') >= 0);
    const hub = makeHub();
    hub.mergeContextCard = function () { return { card: {}, merged: {}, summary: {} }; };
    setKernel(hub);
    const app = makeApp();
    const r = app.coordRun('context-card');
    assert.equal(r.ok, false, '没有 ok 字段 ⇒ 不算成功');
    assert.ok(r.line.indexOf('ok 字段没给') >= 0);
});

test('B6 撤销没号就不跑；发过授权后自动用内核回的号', () => {
    const hub = makeHub();
    setKernel(hub);
    const app = makeApp();
    const r1 = app.coordRun('auth-revoke');
    assert.equal(r1.ok, false);
    assert.equal(r1.why, 'no-grant-id');
    assert.equal(hub.calls.length, 0, '没号时不许硬调一次撤销');
    assert.ok(r1.line.indexOf('不是「已撤销」') >= 0);
    app.coordRun('auth-grant');
    const r2 = app.coordRun('auth-revoke');
    assert.equal(r2.ok, true, r2.line);
    const rev = hub.calls.filter((c) => c.method === 'revokeAuth');
    assert.equal(rev.length, 1);
    assert.deepEqual(rev[0].args, ['g-1']);
});

/* ---------------------------------------------------------------- C 出口 */
test('C1 页签白名单与 TABS 都收了 coord', () => {
    const app = makeApp();
    assert.equal(app.setTab('coord'), 'coord');
    const src = readFileSync(join(ROOT, VIEW_REL), 'utf8');
    assert.ok(src.indexOf("{ key: 'coord', label: '协调台' }") >= 0, 'TABS 里没有协调台');
    assert.ok(src.indexOf("else if (tab === 'coord') parts.push(this._coordPanel());") >= 0);
});

test('C2 视图真渲染：二十四个跑一次按钮 + 二十四个参数框，未跑过时明说没跑过', () => {
    const hub = makeHub();
    setKernel(hub);
    const app = makeApp();
    const view = new DiagdeskView(app, { getContentContainer: () => null }, makeStorage());
    app.setTab('coord');
    const html = view._buildHTML();
    const runs = html.split('data-act="coord_run"').length - 1;
    const inputs = html.split('data-in="coord:').length - 1;
    assert.equal(runs, OPS.length, '按钮数不对：' + String(runs));
    assert.equal(inputs, OPS.length, '参数框数不对：' + String(inputs));
    assert.ok(html.indexOf('还没跑过') >= 0, '未跑过要说没跑过，不能空白');
    /* 真跑一行之后，行下要出现内核的回执。 */
    app.coordRun('auth-grant');
    const html2 = view._buildHTML();
    assert.ok(html2.indexOf('上一次：') >= 0, '跑过之后要留下上一次的回执');
});

test('C3 调用点必须是字面方法名（hub[m] 这种动态取名字会让账本摘不掉）', () => {
    const src = readFileSync(join(ROOT, APP_REL), 'utf8');
    const start = src.indexOf('coordRun(key) {');
    assert.ok(start > 0, '找不到 coordRun');
    const body = src.slice(start, src.indexOf('coordVm() {', start));
    assert.ok(body.indexOf('hub[key]') < 0, 'coordRun 里出现了动态取名字');
    for (let i = 0; i < OPS.length; i += 1) {
        const op = OPS[i];
        if (op.key === 'auth-revoke') continue;
        assert.ok(body.indexOf('hub.' + op.method + '(') >= 0, '没有字面调用：' + op.method);
    }
    assert.ok(body.indexOf('hub.revokeAuth(') >= 0, '撤销那一行也要字面调用');
});
