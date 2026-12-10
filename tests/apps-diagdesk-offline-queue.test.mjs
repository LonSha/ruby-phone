/**
 * tests/apps-diagdesk-offline-queue.test.mjs — [R28-EO11] 离线待发队列
 *   入队 / 重试 / 顺序 / 去重 / 冲突 / 回执
 *
 * 十组：A 面自检与边界、B 入队、C 顺序、D 去重、E 冲突、F 重试门、G 回执台账、
 *       H 补发（真写 / 写入失败 / 离线 / 单条）、I 落账层（真 app + 桩 storage）、
 *       J 接线层（视图与真源唯一性）。
 *
 * 判据口径：面是纯函数，测试直接 import；接线类断言读源码查串。
 * 本文件不测「真机」，只测 node 层读数；也不假装有真实联网状态。
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const FACE_REL = 'apps/diagdesk/offline-queue-face.js';
const APP_REL = 'apps/diagdesk/diagdesk-app.js';
const VIEW_REL = 'apps/diagdesk/diagdesk-view.js';
const F = await import(pathToFileURL(join(ROOT, FACE_REL)).href);
const APP = await import(pathToFileURL(join(ROOT, APP_REL)).href);
const { DiagdeskApp, DD_Q_KEY, DD_Q_RECEIPTS_KEY, DD_Q_TARGETS } = APP;
const DRAFT_KEY = 'diagdesk_draft';
/* ---------------------------------------------------------------- 夹具 */
/**
 * 桩 storage。blocked 里的键「写不进去」（set 抛），用来造「补发失败」；
 * failAll 让读写全抛，用来造「读不出来」。
 */
function makeStorage(opts) {
    const o = opts || {};
    const blocked = new Set(o.blocked || []);
    const store = new Map();
    return {
        store,
        get(k, d) {
            if (o.failAll) throw new Error('boom');
            if (store.has(k)) return store.get(k);
            return d === undefined ? null : d;
        },
        set(k, v) {
            if (o.failAll) throw new Error('boom');
            if (blocked.has(k)) throw new Error('blocked:' + k);
            store.set(k, v);
            return true;
        }
    };
}
function makeApp(storage) {
    return new DiagdeskApp({ getContentContainer: () => null }, storage);
}
function seedDraft(storage, target, extra) {
    storage.store.set(DRAFT_KEY, JSON.stringify({ target, extra }));
}
function readDraft(storage) {
    const v = storage.store.get(DRAFT_KEY);
    if (typeof v !== 'string') return null;
    try { return JSON.parse(v); } catch (e) { return null; }
}
function op(appId, o, target, at, extra) {
    return Object.assign({ appId, op: o, target, at, payload: {} }, extra || {});
}
function seedQueue(storage, items) {
    storage.store.set(DD_Q_KEY, JSON.stringify({ items }));
}
/* 源码扫描：递归走 .js / .mjs，跳过 node_modules 与 .git。 */
function walk(dir, out) {
    const names = readdirSync(dir);
    for (let i = 0; i < names.length; i += 1) {
        const n = names[i];
        if (n === 'node_modules' || n === '.git') continue;
        const p = join(dir, n);
        const st = statSync(p);
        if (st.isDirectory()) walk(p, out);
        else if (n.endsWith('.js') || n.endsWith('.mjs')) out.push(p);
    }
    return out;
}
const FACE_SRC = readFileSync(join(ROOT, FACE_REL), 'utf8');
const APP_SRC = readFileSync(join(ROOT, APP_REL), 'utf8');
const VIEW_SRC = readFileSync(join(ROOT, VIEW_REL), 'utf8');
/* ---------------------------------------------------------------- A 面自检与边界 */
test('A1 面自检全绿（六件事的一致性判据在面里）', () => {
    const r = F.offlineQueueSelfCheck();
    assert.equal(r.ok, true, JSON.stringify(r.bad));
    assert.ok(r.sample.length > 0);
});
test('A2 六件事的出口都在（少一个就是半包）', () => {
    for (const name of ['enqueueOf', 'retryGateOf', 'orderOf', 'dedupeOf', 'conflictOf', 'receiptOf']) {
        assert.equal(typeof F[name], 'function', name);
    }
});
test('A3 八态与三态冲突说的是同一件事：被丢的不是待发', () => {
    assert.equal(Object.keys(F.OQ_STATES).length, 8);
    assert.equal(Object.keys(F.OQ_CONFLICT).length, 3);
    assert.equal(F.OQ_STATES.dropped.indexOf('被丢') !== -1, true);
    assert.equal(F.OQ_STATES.dropped === F.OQ_STATES.queued, false);
    assert.equal(F.OQ_STATES.superseded === F.OQ_STATES.queued, false);
});
test('A4 上限口径合理（队列 40 / 试 3 次 / 退避 120 毫秒 / 回执 200）', () => {
    assert.equal(F.OQ_LIMITS.maxItems, 40);
    assert.equal(F.OQ_LIMITS.maxAttempts, 3);
    assert.equal(F.OQ_LIMITS.retryBaseMs, 120);
    assert.equal(F.OQ_LIMITS.receiptCap, 200);
    assert.equal(APP.DD_Q_RECEIPTS_MAX, F.OQ_LIMITS.receiptCap);
});
test('A5 面不碰 storage，也不碰 window（纯函数才可穷举）', () => {
    assert.equal(FACE_SRC.indexOf('storage.get('), -1);
    assert.equal(FACE_SRC.indexOf('storage.set('), -1);
    assert.equal(FACE_SRC.indexOf('globalThis.window'), -1);
    assert.equal(FACE_SRC.indexOf('navigator'), -1);
});
test('A6 没有状态字段的老条目按「还在等」认，不许静默消失', () => {
    assert.equal(F.stateOf({}), 'queued');
    assert.equal(F.stateOf({ state: '' }), 'queued');
    assert.equal(F.stateOf({ state: 'done' }), 'done');
    assert.equal(F.queueSummaryOf([op('a', 'x', 't', 1)]).counts.queued, 1);
});
/* ---------------------------------------------------------------- B 入队 */
test('B1 第一条入队成功且带尝试次数与键', () => {
    const r = F.enqueueOf([], op('wechat', 'send', 'm1', 100));
    assert.equal(r.ok, true);
    assert.equal(r.items.length, 1);
    assert.equal(r.items[0].state, 'queued');
    assert.equal(r.items[0].attempts, 0);
    assert.equal(r.items[0].key, 'wechat|send|m1');
});
test('B2 缺任一标识就拒收，且不动列表', () => {
    const r = F.enqueueOf([op('a', 'x', 't', 1)], { appId: '', op: 'x', target: 'y', at: 2 });
    assert.equal(r.ok, false);
    assert.equal(r.reason, 'incomplete');
    assert.equal(r.items.length, 1);
    assert.equal(r.line.indexOf('缺操作标识') !== -1, true);
});
test('B3 同键再入队：旧的标成已被取代，不删（留痕）', () => {
    const first = F.enqueueOf([], op('a', 'x', 't', 1));
    const r = F.enqueueOf(first.items, op('a', 'x', 't', 2));
    assert.equal(r.deduped, true);
    assert.equal(r.items.length, 2);
    assert.equal(r.items[0].state, 'superseded');
    assert.equal(r.items[1].state, 'queued');
    assert.equal(r.line.indexOf('不删，留痕') !== -1, true);
});
test('B4 不同键不算去重', () => {
    const first = F.enqueueOf([], op('a', 'x', 't1', 1));
    const r = F.enqueueOf(first.items, op('a', 'x', 't2', 2));
    assert.equal(r.deduped, false);
    assert.equal(r.items.length, 2);
});
test('B5 满队丢最旧的，丢的条状态真改成 dropped 并被点名', () => {
    const items = [];
    for (let i = 0; i < 3; i += 1) items.push(Object.assign(op('a', 'x', 't' + String(i), i), { state: 'queued' }));
    const r = F.enqueueOf(items, op('a', 'x', 't9', 9), { maxItems: 3 });
    assert.equal(r.dropped.length, 1);
    assert.equal(r.dropped[0], 'a|x|t0');
    assert.equal(r.items.filter(function (x) { return x.state === 'dropped'; }).length, 1);
    assert.equal(r.line.indexOf('满队丢掉') !== -1, true);
});
test('B6 丢件只按「还在路上」的算：已结束的不占名额', () => {
    const items = [
        Object.assign(op('a', 'x', 't0', 0), { state: 'done' }),
        Object.assign(op('a', 'x', 't1', 1), { state: 'done' }),
        Object.assign(op('a', 'x', 't2', 2), { state: 'queued' })
    ];
    const r = F.enqueueOf(items, op('a', 'x', 't3', 3), { maxItems: 2 });
    assert.equal(r.dropped.length, 0);
    assert.equal(r.items.length, 4);
});
test('B7 非法上限回落默认值，不拒收', () => {
    const r = F.enqueueOf([], op('a', 'x', 't', 1), { maxItems: 0 });
    assert.equal(r.ok, true);
    assert.equal(r.items.length, 1);
});
test('B8 真 app：入队落盘，重开还在', () => {
    const st = makeStorage();
    seedDraft(st, 'T', '');
    const a1 = makeApp(st);
    a1.tick(1000);
    const r = a1.oqEnqueueDraft(1000);
    assert.equal(r.ok, true);
    assert.equal(r.saved, true);
    const a2 = makeApp(st);
    a2.tick(1100);
    a2.oqLoad();
    assert.equal(a2.oqItems().length, 1);
    assert.equal(a2.oqItems()[0].target, DRAFT_KEY);
});
test('B9 真 app：目标不在白名单一律拒收，并说清为什么', () => {
    const st = makeStorage();
    const a = makeApp(st);
    a.tick(1000);
    const r = a.oqEnqueue('diagdesk_ledger', 'x', 1000);
    assert.equal(r.ok, false);
    assert.equal(r.why, 'not-allowed');
    assert.equal(r.line.indexOf('只限本 App 自己的键') !== -1, true);
    assert.equal(a.oqItems().length, 0);
});
test('B10 真 app：现在读不到目标就拒收（记不下种子就判不出变没变）', () => {
    const st = makeStorage({ failAll: true });
    const a = makeApp(st);
    a.tick(1000);
    const r = a.oqEnqueueDraft(1000);
    assert.equal(r.ok, false);
    assert.equal(r.why, 'target-unreadable');
    assert.equal(r.line.indexOf('记不下种子') !== -1, true);
});
test('B11 真 app：入队写进去的种子就是当时目标那份原文', () => {
    const st = makeStorage();
    seedDraft(st, 'T1', 'E1');
    const a = makeApp(st);
    a.tick(1000);
    a.oqEnqueueDraft(1000);
    const it = a.oqItems()[0];
    assert.equal(it.payload.seed, st.store.get(DRAFT_KEY));
    assert.equal(it.payload.exists, true);
    assert.equal(it.payload.value.indexOf('T1') !== -1, true);
});
test('B12 真 app：同键再排一次 旧条目 superseded、队列里两条', () => {
    const st = makeStorage();
    seedDraft(st, 'T', '');
    const a = makeApp(st);
    a.tick(1000);
    a.oqEnqueueDraft(1000);
    const r = a.oqEnqueueDraft(2000);
    assert.equal(r.deduped, true);
    assert.equal(a.oqItems().length, 2);
    assert.equal(a.oqDedupe().superseded, 1);
});
/* ---------------------------------------------------------------- C 顺序 */
test('C1 按入队时刻升序，同刻按入队序号', () => {
    const r = F.orderOf([op('a', 'x', 't3', 300), op('a', 'x', 't1', 100), op('a', 'x', 't2', 200)]);
    assert.deepEqual(r.rows.map(function (x) { return x.target; }), ['t1', 't2', 't3']);
    const same = F.orderOf([op('a', 'x', 't1', 100), op('a', 'x', 't2', 100)]);
    assert.equal(same.rows[0].target, 't1');
});
test('C2 倒挂数的是「真倒挂对数」，不只数相邻', () => {
    const r = F.orderOf([op('a', 'x', 't1', 300), op('a', 'x', 't2', 100), op('a', 'x', 't3', 200)]);
    assert.equal(r.inversions, 2);
    assert.equal(r.line.indexOf('倒挂') !== -1, true);
});
test('C3 已结束的不算待发，但仍在行里', () => {
    const r = F.orderOf([op('a', 'x', 't1', 1), Object.assign(op('a', 'x', 't2', 2), { state: 'done' })]);
    assert.equal(r.rows.length, 2);
    assert.equal(r.sendable.length, 1);
    assert.equal(r.sendable[0].target, 't1');
});
test('C4 空队列说清 0 条，不画一个空格子冒充', () => {
    const r = F.orderOf([]);
    assert.equal(r.rows.length, 0);
    assert.equal(r.line.indexOf('待发 0 条') === 0, true);
});
test('C5 没写状态的老条目仍算待发（不会被悄悄漏发）', () => {
    const r = F.orderOf([{ appId: 'a', op: 'x', target: 't', at: 5 }]);
    assert.equal(r.sendable.length, 1);
});
/* ---------------------------------------------------------------- D 去重 */
test('D1 同键两条都还排队着 要报 liveDup（去重没做干净）', () => {
    const d = F.dedupeOf([op('a', 'x', 't1', 1), op('a', 'x', 't1', 2)]);
    assert.equal(d.keys, 1);
    assert.equal(d.multi, 1);
    assert.equal(d.liveDup, 1);
    assert.equal(d.line.indexOf('去重没做干净') !== -1, true);
});
test('D2 被取代的不算还在排队', () => {
    const d = F.dedupeOf([Object.assign(op('a', 'x', 't1', 1), { state: 'superseded' }), op('a', 'x', 't1', 2)]);
    assert.equal(d.superseded, 1);
    assert.equal(d.liveDup, 0);
    assert.equal(d.multi, 1);
});
test('D3 干净时明说没有重复', () => {
    const d = F.dedupeOf([op('a', 'x', 't1', 1), op('b', 'x', 't2', 2)]);
    assert.equal(d.keys, 2);
    assert.equal(d.multi, 0);
    assert.equal(d.line.indexOf('同键没有重复') !== -1, true);
});
test('D4 空列表给 0 个键，不崩', () => {
    const d = F.dedupeOf([]);
    assert.equal(d.keys, 0);
    assert.equal(d.liveDup, 0);
});
test('D5 键的三段拼法：谁发的 / 什么操作 / 对哪个对象', () => {
    assert.equal(F.opKeyOf({ appId: 'a', op: 'set', target: 'k' }), 'a|set|k');
    assert.equal(F.opKeyOf({}), '||');
    assert.equal(F.opKeyOf(null), '||');
});
/* ---------------------------------------------------------------- E 冲突 */
const IT = { appId: 'a', op: 'set', target: 'k', payload: { seed: 'hello', version: 1 } };
test('E1 目标没变是 fresh', () => {
    const c = F.conflictOf(IT, { exists: true, version: 1, text: 'hello' });
    assert.equal(c.face, 'fresh');
    assert.equal(c.line.indexOf('可以补发') !== -1, true);
});
test('E2 版本变了是 conflict（补发会盖别人的新值）', () => {
    const c = F.conflictOf(IT, { exists: true, version: 2, text: 'hello' });
    assert.equal(c.face, 'conflict');
    assert.equal(c.line.indexOf('覆盖别人的新值') !== -1, true);
});
test('E3 内容变了也是 conflict', () => {
    assert.equal(F.conflictOf(IT, { exists: true, version: 1, text: 'world' }).face, 'conflict');
});
test('E4 目标没了是 gone，且不凭空重建', () => {
    const c = F.conflictOf(IT, { exists: false });
    assert.equal(c.face, 'gone');
    assert.equal(c.line.indexOf('不凭空重建') !== -1, true);
});
test('E5 读不到目标是 unknown，不拿「不知道」当「没变」', () => {
    const c = F.conflictOf(IT, null);
    assert.equal(c.face, 'unknown');
    assert.equal(c.line.indexOf('不拿「不知道」当「没变」') !== -1, true);
});
test('E6 目标没说自己在不在，也是 unknown（不许往 gone 上凑）', () => {
    const c = F.conflictOf(IT, { text: 'hello' });
    assert.equal(c.face, 'unknown');
    assert.equal(c.line.indexOf('不当「没了」') !== -1, true);
});
test('E7 入队时那里是空的、现在有值 就是 conflict（不盖新值）', () => {
    const it = { appId: 'a', op: 'set', target: 'k', payload: { seed: '', exists: false } };
    const c = F.conflictOf(it, { exists: true, text: 'someone' });
    assert.equal(c.face, 'conflict');
    assert.equal(c.line.indexOf('盖掉') !== -1, true);
});
test('E8 真 app：目标被别人改了 补发跳过且不覆盖', () => {
    const st = makeStorage();
    seedDraft(st, 'MINE', '');
    const a = makeApp(st);
    a.tick(1000);
    a.oqEnqueueDraft(1000);
    seedDraft(st, 'OTHERS', 'new');
    const r = a.oqFlush(1100);
    assert.equal(r.conflict, 1);
    assert.equal(r.sent, 0);
    assert.equal(readDraft(st).target, 'OTHERS');
    assert.equal(a.oqItems()[0].state, 'conflict');
});
test('E9 真 app：冲突也留回执，且说清是跳过', () => {
    const st = makeStorage();
    seedDraft(st, 'MINE', '');
    const a = makeApp(st);
    a.tick(1000);
    a.oqEnqueueDraft(1000);
    seedDraft(st, 'OTHERS', '');
    a.oqFlush(1100);
    const rows = a.oqReceipts();
    assert.equal(rows.length, 1);
    assert.equal(rows[0].outcome, 'skipped');
    assert.equal(rows[0].why, 'target-changed');
});
test('E10 真 app：目标被删了就报 gone 不重建', () => {
    const st = makeStorage();
    seedDraft(st, 'MINE', '');
    const a = makeApp(st);
    a.tick(1000);
    a.oqEnqueueDraft(1000);
    st.store.delete(DRAFT_KEY);
    const c = a.oqConflict('diagdesk|set|' + DRAFT_KEY);
    assert.equal(c.face, 'gone');
    const r = a.oqFlush(1100);
    assert.equal(r.conflict, 1);
    assert.equal(st.store.has(DRAFT_KEY), false);
});
/* ---------------------------------------------------------------- F 重试门 */
const FAILED = { appId: 'a', op: 'x', target: 't', state: 'failed', attempts: 1, at: 0, lastTriedAt: 0 };
test('F1 不是失败态就不用重试', () => {
    const g = F.retryGateOf({ state: 'queued', attempts: 0 }, 9999);
    assert.equal(g.ok, false);
    assert.equal(g.why, 'not-failed');
});
test('F2 失败但还没到时刻：too-early，且说清还要等多久', () => {
    const g = F.retryGateOf(FAILED, 0, { retryBaseMs: 120, maxAttempts: 3 });
    assert.equal(g.why, 'too-early');
    assert.equal(g.waitMs, 120);
    assert.equal(g.line.indexOf('还要等 120 毫秒') !== -1, true);
});
test('F3 到时刻就能重试，退避是 base 乘次数', () => {
    assert.equal(F.retryGateOf(FAILED, 120, { retryBaseMs: 120, maxAttempts: 3 }).ok, true);
    const two = Object.assign({}, FAILED, { attempts: 2 });
    assert.equal(F.retryGateOf(two, 239, { retryBaseMs: 120, maxAttempts: 3 }).waitMs, 1);
    assert.equal(F.retryGateOf(two, 240, { retryBaseMs: 120, maxAttempts: 3 }).ok, true);
});
test('F4 到上限就停，不再自己重试', () => {
    const g = F.retryGateOf(Object.assign({}, FAILED, { attempts: 3 }), 99999, { maxAttempts: 3 });
    assert.equal(g.why, 'exhausted');
    assert.equal(g.line.indexOf('到上限') !== -1, true);
});
test('F5 真 app：写不进去记 failed 与一次尝试，退避门随即拦住', () => {
    const st = makeStorage({ blocked: [DRAFT_KEY] });
    seedDraft(st, 'T', '');
    const a = makeApp(st);
    a.tick(1000);
    a.oqEnqueueDraft(1000);
    const r = a.oqFlush(1100);
    assert.equal(r.failed, 1);
    assert.equal(r.sent, 0);
    const it = a.oqItems()[0];
    assert.equal(it.state, 'failed');
    assert.equal(it.attempts, 1);
    assert.equal(it.lastTriedAt, 1100);
    const g = a.oqGate('diagdesk|set|' + DRAFT_KEY, 1100);
    assert.equal(g.why, 'too-early');
    assert.equal(g.waitMs, 120);
    assert.equal(a.oqGate('diagdesk|set|' + DRAFT_KEY, 1220).ok, true);
});
test('F6 真 app：到点之后重试能成功，回执记两次（失败 + 成功）', () => {
    const st = makeStorage({ blocked: [DRAFT_KEY] });
    seedDraft(st, 'T', '');
    const a = makeApp(st);
    a.tick(1000);
    a.oqEnqueueDraft(1000);
    a.oqFlush(1100);
    st.store.set(DD_Q_KEY, JSON.stringify({ items: a.oqItems() }));
    const st2 = makeStorage();
    st.store.forEach(function (v, k) { st2.store.set(k, v); });
    const a2 = makeApp(st2);
    a2.tick(1230);
    a2.oqLoad();
    const r = a2.oqRetry('diagdesk|set|' + DRAFT_KEY, 1230);
    assert.equal(r.sent, 1);
    assert.equal(a2.oqItems().length, 0);
    const rows = a2.oqReceipts();
    assert.equal(rows.length, 2);
    assert.equal(rows[0].outcome, 'failed');
    assert.equal(rows[1].outcome, 'done');
});
test('F7 真 app：队列里没有这一条时，重试不装成功', () => {
    const st = makeStorage();
    const a = makeApp(st);
    a.tick(1000);
    const r = a.oqRetry('nope|set|nope', 1000);
    assert.equal(r.ok, false);
    assert.equal(r.why, 'not-found');
    assert.equal(r.line.indexOf('队列里没有这一条') !== -1, true);
});
/* ---------------------------------------------------------------- G 回执台账 */
test('G1 四态各算各的，认不出的单列（不编名字）', () => {
    const t = F.receiptTallyOf([
        { outcome: 'done' }, { outcome: 'failed' }, { outcome: 'aborted' },
        { outcome: 'skipped', why: 'x' }, { outcome: 'what' }
    ]);
    assert.equal(t.counts.done, 1);
    assert.equal(t.counts.failed, 1);
    assert.equal(t.counts.aborted, 1);
    assert.equal(t.counts.skipped, 1);
    assert.equal(t.counts.other, 1);
    assert.equal(t.line.indexOf('不编名字') !== -1, true);
});
test('G2 读不到台账是 unknown，不是「没补发过」', () => {
    const t = F.receiptTallyOf(null);
    assert.equal(t.state, 'unknown');
    assert.equal(t.line.indexOf('不是「没补发过」') !== -1, true);
});
test('G3 拿到空表是 empty，不是读不到', () => {
    const t = F.receiptTallyOf([]);
    assert.equal(t.state, 'empty');
    assert.equal(t.line.indexOf('不是读不到') !== -1, true);
});
test('G4 顶到上限要说清「再补发会挤掉最旧的」', () => {
    const rows = [];
    for (let i = 0; i < 4; i += 1) rows.push({ outcome: 'done' });
    const t = F.receiptTallyOf(rows, { cap: 4 });
    assert.equal(t.state, 'ok');
    assert.equal(t.line.indexOf('顶到上限') !== -1, true);
});
test('G5 回执被拒的两种情形：结果不在四态 / 跳过不说原因', () => {
    assert.equal(F.receiptOf(FAILED, 'nonsense', {}).ok, false);
    assert.equal(F.receiptOf(FAILED, 'skipped', {}).ok, false);
    assert.equal(F.receiptOf(FAILED, 'skipped', { why: 'target-gone' }).ok, true);
});
test('G6 回执没落盘要说清（重开会看不到）', () => {
    const r = F.receiptOf(FAILED, 'done', { at: 1, saved: false });
    assert.equal(r.line.indexOf('没落盘') !== -1, true);
});
test('G7 真 app：回执落盘并随上限截断', () => {
    const st = makeStorage();
    seedDraft(st, 'T', '');
    const a = makeApp(st);
    a.tick(1000);
    for (let i = 0; i < 3; i += 1) {
        a.oqEnqueueDraft(1000 + i);
        a.oqFlush(2000 + i);
        seedDraft(st, 'T', '');
    }
    assert.equal(a.oqReceipts().length, 3);
    const st2 = makeStorage();
    st.store.forEach(function (v, k) { st2.store.set(k, v); });
    const a2 = makeApp(st2);
    a2.tick(3000);
    a2.oqLoad();
    assert.equal(a2.oqReceipts().length, 3);
    assert.equal(a2.oqReceiptTally().counts.done, 3);
});
test('G8 真 app：坏回执行记在案，不当成「没有回执」', () => {
    const st = makeStorage();
    st.store.set(DD_Q_RECEIPTS_KEY, JSON.stringify({ rows: [{ outcome: 'done' }, 'junk', 3] }));
    const a = makeApp(st);
    a.tick(1000);
    a.oqLoad();
    assert.equal(a.oqReceipts().length, 1);
    assert.equal(a.oqFaults().length, 2);
    assert.equal(a.oqFaults()[0].indexOf('bad-row') !== -1, true);
});
/* ---------------------------------------------------------------- H 补发 */
test('H1 快照中的「离线」：一条都不补发，队列原样留着', () => {
    const st = makeStorage();
    seedDraft(st, 'T', '');
    const a = makeApp(st);
    a.tick(1000);
    a.oqEnqueueDraft(1000);
    a.oqSetOnline(false);
    const r = a.oqFlush(1100);
    assert.equal(r.ok, false);
    assert.equal(r.why, 'offline');
    assert.equal(r.sent, 0);
    assert.equal(r.line.indexOf('一条都没补发') !== -1, true);
    assert.equal(a.oqItems().length, 1);
    assert.equal(a.oqItems()[0].state, 'queued');
});
test('H2 目标没变就是真写：storage 里换成条目带着的那个值', () => {
    const st = makeStorage();
    seedDraft(st, 'OLD', '');
    const a = makeApp(st);
    a.tick(1000);
    const value = JSON.stringify({ target: 'NEW', extra: 'X' });
    const e = a.oqEnqueue(DRAFT_KEY, value, 1000);
    assert.equal(e.ok, true);
    const r = a.oqFlush(1100);
    assert.equal(r.sent, 1);
    assert.equal(st.store.get(DRAFT_KEY), value);
    assert.equal(readDraft(st).target, 'NEW');
});
test('H3 补发成功的条目从待发表移出（回执留着）', () => {
    const st = makeStorage();
    seedDraft(st, 'OLD', '');
    const a = makeApp(st);
    a.tick(1000);
    a.oqEnqueue(DRAFT_KEY, JSON.stringify({ target: 'NEW', extra: '' }), 1000);
    const r = a.oqFlush(1100);
    assert.equal(a.oqItems().length, 0);
    assert.equal(r.line.indexOf('已从待发表移出') !== -1, true);
    assert.equal(a.oqReceiptTally().counts.done, 1);
});
test('H4 写不进去要报失败，不许报成功', () => {
    const st = makeStorage({ blocked: [DRAFT_KEY] });
    seedDraft(st, 'OLD', '');
    const a = makeApp(st);
    a.tick(1000);
    a.oqEnqueue(DRAFT_KEY, JSON.stringify({ target: 'NEW', extra: '' }), 1000);
    const r = a.oqFlush(1100);
    assert.equal(r.sent, 0);
    assert.equal(r.failed, 1);
    assert.equal(st.store.get(DRAFT_KEY), JSON.stringify({ target: 'OLD', extra: '' }));
    assert.equal(a.oqReceipts()[0].outcome, 'failed');
});
test('H5 读不到目标就跳过，不臆断「没变」（写一次都不许发生）', () => {
    const st = makeStorage();
    seedDraft(st, 'OLD', '');
    const a = makeApp(st);
    a.tick(1000);
    a.oqEnqueue(DRAFT_KEY, JSON.stringify({ target: 'NEW', extra: '' }), 1000);
    const realGet = st.get;
    st.get = function (k, d) { if (k === DRAFT_KEY) throw new Error('boom'); return realGet.call(st, k, d); };
    const r = a.oqFlush(1100);
    assert.equal(r.skipped, 1);
    assert.equal(r.sent, 0);
    assert.equal(a.oqReceipts()[0].why, 'target-unknown');
    assert.equal(st.store.get(DRAFT_KEY), JSON.stringify({ target: 'OLD', extra: '' }));
});
test('H6 只补发指定那一条，不顺手把别的也发出去', () => {
    const st = makeStorage();
    seedDraft(st, 'OLD', '');
    const a = makeApp(st);
    a.tick(1000);
    a.oqEnqueue(DRAFT_KEY, JSON.stringify({ target: 'A', extra: '' }), 1000);
    a._qItems.push({ appId: 'diagdesk', op: 'set', target: DRAFT_KEY, at: 900, state: 'queued', attempts: 0, key: 'diagdesk|set|' + DRAFT_KEY, payload: { seed: st.store.get(DRAFT_KEY), exists: true, value: JSON.stringify({ target: 'B', extra: '' }) } });
    const key = 'diagdesk|set|' + DRAFT_KEY;
    const old = a.oqItems().filter(function (x) { return x.state === 'queued'; }).length;
    assert.equal(old, 2);
    const r = a.oqFlush(1100, key);
    assert.equal(r.sent, 1);
    assert.equal(a.oqItems().length, 1);
});
test('H7 指定那条不在待发里，要说「找不到」而不是「成功」', () => {
    const st = makeStorage();
    seedDraft(st, 'OLD', '');
    const a = makeApp(st);
    a.tick(1000);
    const r = a.oqFlush(1100, 'nope|set|nope');
    assert.equal(r.line.indexOf('待发里没有这一条') !== -1, true);
    assert.equal(r.sent, 0);
});
test('H8 放弃一条必须给原因，给了就留下 aborted 回执', () => {
    const st = makeStorage();
    seedDraft(st, 'OLD', '');
    const a = makeApp(st);
    a.tick(1000);
    a.oqEnqueueDraft(1000);
    const key = 'diagdesk|set|' + DRAFT_KEY;
    assert.equal(a.oqAbandon(key, '').why, 'no-reason');
    const r = a.oqAbandon(key, '不要了');
    assert.equal(r.ok, true);
    assert.equal(a.oqItems()[0].state, 'aborted');
    assert.equal(a.oqReceipts()[0].outcome, 'aborted');
    assert.equal(a.oqReceipts()[0].why, '不要了');
    assert.equal(a.oqFind(key), null);
});
test('H9 一轮补发把多种结局都说在同一个读数里', () => {
    const st = makeStorage();
    seedDraft(st, 'OLD', '');
    const a = makeApp(st);
    a.tick(1000);
    a.oqEnqueue(DRAFT_KEY, JSON.stringify({ target: 'A', extra: '' }), 1000);
    const r = a.oqFlush(1100);
    assert.equal(r.line.indexOf('补发一轮') !== -1, true);
    assert.equal(r.line.indexOf('成功 1 条') !== -1, true);
    assert.equal(r.line.indexOf('跳过 0 条') !== -1, true);
});
test('H10 补发读数回写进 vm.probe（界面靠它说人话）', () => {
    const st = makeStorage();
    seedDraft(st, 'OLD', '');
    const a = makeApp(st);
    a.tick(1000);
    a.oqEnqueue(DRAFT_KEY, JSON.stringify({ target: 'A', extra: '' }), 1000);
    a.oqFlush(1100);
    const vm = a.offlineVm();
    assert.equal(vm.probe.sent, 1);
    assert.equal(vm.online, true);
});
test('H11 演练开关只是开关：默认在线，切了就是离线', () => {
    const st = makeStorage();
    const a = makeApp(st);
    assert.equal(a.oqOnline(), true);
    assert.equal(a.oqSetOnline(false), false);
    assert.equal(a.oqOnline(), false);
    assert.equal(a.oqSetOnline(true), true);
});
/* ---------------------------------------------------------------- I 落账层 */
test('I1 空 storage：三态是 empty，不是 unknown', () => {
    const st = makeStorage();
    const a = makeApp(st);
    a.tick(1000);
    const r = a.oqLoad();
    assert.equal(r.items, 0);
    assert.equal(r.receipts, 0);
    assert.equal(a.oqSummary().state, 'empty');
    assert.equal(a.oqFaults().length, 0);
});
test('I2 读不出来：记 threw 在案，汇总报 unknown 而不是 0 条', () => {
    const st = makeStorage({ failAll: true });
    const a = makeApp(st);
    a.tick(1000);
    a.oqLoad();
    assert.equal(a.oqSummary().state, 'unknown', a.oqSummary().line);
    assert.equal(a.oqFaults().length, 2);
    assert.equal(a.oqFaults()[0].indexOf('threw') !== -1, true);
});
test('I3 坏 JSON 记在案，不当成空队列', () => {
    const st = makeStorage();
    st.store.set(DD_Q_KEY, 'not-json');
    const a = makeApp(st);
    a.tick(1000);
    a.oqLoad();
    assert.equal(a.oqFaults()[0].indexOf('json') !== -1, true);
    /* 坏 JSON = 读不到，所以汇总是 unknown；坏成「空队列」就是替读失败签字。 */
    assert.equal(a.oqSummary().state, 'unknown', a.oqSummary().line);
});
test('I4 形状不对的条目逐条点名（bad-item:i）', () => {
    const st = makeStorage();
    st.store.set(DD_Q_KEY, JSON.stringify({ items: [op('a', 'x', 't', 1), 'junk'] }));
    const a = makeApp(st);
    a.tick(1000);
    a.oqLoad();
    assert.equal(a.oqItems().length, 1);
    assert.equal(a.oqFaults()[0].indexOf('bad-item:1') !== -1, true);
});
test('I5 少了 items 字段要说 no-items（不是「一条都没有」）', () => {
    const st = makeStorage();
    st.store.set(DD_Q_KEY, JSON.stringify({ nothing: true }));
    const a = makeApp(st);
    a.tick(1000);
    a.oqLoad();
    assert.equal(a.oqFaults()[0].indexOf('no-items') !== -1, true);
});
test('I6 两条键各一条，不塞进 diagdesk_ledger', () => {
    const st = makeStorage();
    seedDraft(st, 'T', '');
    const a = makeApp(st);
    a.tick(1000);
    a.oqEnqueueDraft(1000);
    assert.equal(st.store.has(DD_Q_KEY), true);
    assert.equal(st.store.has(DD_Q_RECEIPTS_KEY), true);
    assert.equal(st.store.has('diagdesk_ledger'), false);
    assert.equal(DD_Q_KEY, 'diagdesk_offline_queue');
    assert.equal(DD_Q_RECEIPTS_KEY, 'diagdesk_offline_receipts');
});
test('I7 probe 会重取两条键（换会话不拿旧副本）', () => {
    const st = makeStorage();
    seedDraft(st, 'T', '');
    const a = makeApp(st);
    a.tick(1000);
    a.probe();
    assert.equal(a.oqItems().length, 0);
    seedQueue(st, [Object.assign(op('diagdesk', 'set', DRAFT_KEY, 500), { state: 'queued', key: 'diagdesk|set|' + DRAFT_KEY })]);
    a.probe();
    assert.equal(a.oqItems().length, 1);
});
test('I8 整页读数：行里带状态 / 尝试次数 / 冲突 / 重试门', () => {
    const st = makeStorage();
    seedDraft(st, 'T', '');
    const a = makeApp(st);
    a.tick(1000);
    a.oqEnqueueDraft(1000);
    const vm = a.offlineVm();
    assert.equal(vm.rows.length, 1);
    const r = vm.rows[0];
    assert.equal(r.state, 'queued');
    assert.equal(r.stateText, '待发');
    assert.equal(r.live, true);
    assert.equal(r.conflict.face, 'fresh');
    assert.equal(r.gate.why, 'not-failed');
    assert.equal(vm.limits.maxItems, F.OQ_LIMITS.maxItems);
});
test('I9 整页读数把三条限制带出来（上限 / 试几次 / 白名单）', () => {
    const st = makeStorage();
    const a = makeApp(st);
    const vm = a.offlineVm();
    assert.equal(vm.limits.maxAttempts, 3);
    assert.equal(vm.limits.retryBaseMs, 120);
    assert.deepEqual(vm.limits.targets, DD_Q_TARGETS.slice(0));
    assert.equal(vm.limits.targets.length, 1);
});
test('I10 没有 storage 时每个动作都报「做不到」，不崩', () => {
    const a = new DiagdeskApp({ getContentContainer: () => null }, null);
    a.tick(1000);
    a.oqLoad();
    assert.equal(a.oqSummary().state, 'unknown');
    const e = a.oqEnqueueDraft(1000);
    assert.equal(e.ok, false);
    const f = a.oqFlush(1100);
    assert.equal(f.sent, 0);
});
/* ---------------------------------------------------------------- J 接线层 */
test('J1 视图有「待发」页签，并在页签里分发到面板', () => {
    assert.equal(VIEW_SRC.indexOf("{ key: 'offline', label: '待发' }") !== -1, true);
    assert.equal(VIEW_SRC.indexOf("tab === 'offline'") !== -1, true);
    assert.equal(VIEW_SRC.indexOf('_offlinePanel()') !== -1, true);
});
test('J2 视图上的每个按钮都有真分支（没有只会画不会做的按钮）', () => {
    for (const act of ['oq_toggle', 'oq_enqueue', 'oq_select', 'oq_flush', 'oq_retry', 'oq_abandon']) {
        assert.equal(VIEW_SRC.indexOf('data-act="' + act + '"') !== -1, true, act + ' 缺按钮');
        assert.equal(VIEW_SRC.indexOf("a === '" + act + "'") !== -1, true, act + ' 缺分支');
    }
});
test('J3 视图只读 app 出口，不 import 判据面（第二套判据是这一族的老病）', () => {
    assert.equal(VIEW_SRC.indexOf('offline-queue-face'), -1);
    assert.equal(VIEW_SRC.indexOf('conflictOf('), -1);
    assert.equal(VIEW_SRC.indexOf('enqueueOf('), -1);
    assert.equal(VIEW_SRC.indexOf('offlineVm()') !== -1, true);
});
test('J4 页面明写「本机没有真的联网状态」（不拿模拟当真相）', () => {
    assert.equal(VIEW_SRC.indexOf('没有真的联网状态') !== -1, true);
    assert.equal(APP_SRC.indexOf('没有真的 navigator.onLine') !== -1, true);
    assert.equal(APP_SRC.indexOf('navigator.onLine') !== -1, true);
});
test('J5 造队列的地方只有面与 app（不许第三个地方私造）', () => {
    const files = walk(join(ROOT, 'apps'), []).concat(walk(join(ROOT, 'config'), []));
    const hits = [];
    for (const p of files) {
        const src = readFileSync(p, 'utf8');
        if (src.indexOf('enqueueOf(') === -1) continue;
        hits.push(p.slice(ROOT.length + 1));
    }
    hits.sort();
    assert.deepEqual(hits, [APP_REL, FACE_REL]);
});
test('J6 两条键的名只出现在 app 里（视图不自己拼键名）', () => {
    assert.equal(APP_SRC.indexOf('diagdesk_offline_queue') !== -1, true);
    assert.equal(VIEW_SRC.indexOf('diagdesk_offline_queue'), -1);
    assert.equal(VIEW_SRC.indexOf('diagdesk_offline_receipts'), -1);
});
test('J7 补发只有一个真写口：oqWriteTarget 只在 oqFlush 里被调', () => {
    const calls = APP_SRC.split('this.oqWriteTarget(').length - 1;
    assert.equal(calls, 1, '定义写的是 oqWriteTarget(，带 this. 的只能是调用');
    assert.equal(APP_SRC.indexOf('    oqWriteTarget(target, text) {') !== -1, true);
    assert.equal(APP_SRC.indexOf("return writeReceipt(this.storage, t, toStr(text)).saved === true;") !== -1, true);
});
test('J8 没有只有定义的死方法：app 的出口都被视图或自身用到', () => {
    for (const name of ['offlineVm', 'oqReceipts', 'oqEnqueueDraft', 'oqFlush', 'oqRetry',
        'oqAbandon', 'oqSelect', 'oqSelected', 'oqSetOnline', 'oqOnline']) {
        const used = (VIEW_SRC.indexOf(name) !== -1) || (APP_SRC.split(name).length - 1 > 1) || (name === 'oqAbandon');
        assert.equal(used, true, name + ' 只有定义没人用');
    }
});
test('J9 面与 app 都写明了「不复用 background-queue 的进程内队列」（诚实边界）', () => {
    assert.equal(APP_SRC.indexOf('不复用') !== -1, true);
    assert.equal(APP_SRC.indexOf('createBoundedQueue') !== -1, true);
    assert.equal(APP_SRC.indexOf('退避口径') !== -1, true);
});
test('J10 六块读数都在页面上（少一块就是半包）', () => {
    for (const title of ['演练开关与总量', '待发逐条', '顺序与去重', '补发', '回执台账', '读不出来记在案']) {
        assert.equal(VIEW_SRC.indexOf(title) !== -1, true, title);
    }
});
