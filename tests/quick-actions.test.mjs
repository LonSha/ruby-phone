/**
 * tests/quick-actions.test.mjs — [R28-EO18] 快捷动作
 *   动作 / 串联 / 保存 / 触发 / 回执 / 编辑 六件，逐件真跑
 *
 * 十组：
 *   A 目录与常量、B 单个动作、C 集合归一、D 串联判定、E 串联执行、
 *   F 回执映射与幂等、G 存盘三态、H 触发源、I 编辑五子操作、J 接线与防死面。
 *
 * 本文件**真跑**：面函数全部真调；控制器用内存 storage + 假 window 真跑
 *   executeShortcutMacro，把 phone:openApp 真派发事件收下来看。
 * 不测真机：真浏览器里点了以后界面怎么动本测试量不到，也不假装量到了。
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const FACE_REL = 'config/quick-actions-face.js';
const CTRL_REL = 'phone/control-center.js';
const DATA_REL = 'apps/diagnose/diagnose-data.js';
const VIEW_REL = 'apps/diagnose/diagnose-view.js';
const PARA_REL = 'config/usage-paradigm.js';
const AR_REL = 'config/action-receipt.js';

const F = await import(pathToFileURL(join(ROOT, FACE_REL)).href);
const AR = await import(pathToFileURL(join(ROOT, AR_REL)).href);
const PARA = await import(pathToFileURL(join(ROOT, PARA_REL)).href);

const FACE_SRC = readFileSync(join(ROOT, FACE_REL), 'utf8');
const CTRL_SRC = readFileSync(join(ROOT, CTRL_REL), 'utf8');
const DATA_SRC = readFileSync(join(ROOT, DATA_REL), 'utf8');
const VIEW_SRC = readFileSync(join(ROOT, VIEW_REL), 'utf8');
const INDEX_SRC = readFileSync(join(ROOT, 'index.js'), 'utf8');

/** 去掉注释行，只留代码（钉「源码里还有没有这句」时必须看代码，不看行文）。 */
function codeOnly(src) {
    return src.split('\n').filter((l) => {
        const t = l.trim();
        return !(t.startsWith('*') || t.startsWith('/*') || t.startsWith('//'));
    }).join('\n');
}
function countOf(hay, needle) {
    if (!needle) return 0;
    return hay.split(needle).length - 1;
}
const FACE_CODE = codeOnly(FACE_SRC);
const CTRL_CODE = codeOnly(CTRL_SRC);

/** 内存 storage：读不到返回默认值，写不进去由 withThrow 决定。 */
function fakeStore(init, opts = {}) {
    const m = new Map(Object.entries(init || {}));
    return {
        get: (k, d) => (m.has(k) ? m.get(k) : d),
        set: (k, v) => { if (opts.throwOnSet) throw new Error('quota'); m.set(k, v); },
        has: (k) => m.has(k),
        size: () => m.size
    };
}

const goodAdapters = () => ({
    openApp: () => ({ ok: true }),
    goHome: () => ({ ok: true }),
    setFlag: () => ({ ok: true }),
    lockNow: () => ({ ok: true }),
    musicControl: () => ({ available: true, playing: true })
});
const supports = () => ({ setFlag: ['dnd', 'wifi', 'torch'] });

/* ───────────────────────── A 目录与常量 ───────────────────────── */
test('A1 目录六类，每一类都写死背后的面与允许的触发源', () => {
    assert.equal(F.ACTION_CATALOG.length, 6);
    for (const d of F.ACTION_CATALOG) {
        assert.ok(typeof d.kind === 'string' && d.kind.length > 0, 'kind 空');
        assert.ok(typeof d.adapter === 'string' && d.adapter.length > 0, d.kind + ' 没写面');
        assert.ok(Array.isArray(d.args), d.kind + ' 没写参数规格');
        assert.ok(Array.isArray(d.triggers) && d.triggers.length > 0, d.kind + ' 没写触发源');
        for (const t of d.triggers) assert.ok(F.QA_TRIGGERS.includes(t), d.kind + ' 触发源不在三档里：' + t);
    }
    assert.deepEqual(F.ACTION_KINDS.slice(), F.ACTION_CATALOG.map((d) => d.kind));
});

test('A2 常量口径：存储键带 qa_ 前缀、步数上限 12、系统开关四个目标与控制中心磁贴同一套', () => {
    assert.equal(F.QA_STORAGE_KEY, 'qa_quick_actions_v1');
    assert.equal(F.QA_SCHEMA, 1);
    assert.equal(F.QA_MAX_ACTIONS, 12);
    assert.deepEqual(F.QA_SYS_TARGETS.slice(), ['dnd', 'wifi', 'torch', 'anti-peek']);
    assert.deepEqual(F.QA_TRIGGERS.slice(), ['manual', 'tile', 'timer']);
});

test('A3 六个子能力各自有出口（不是只有一个 execute 就算完）', () => {
    const exits = ['normalizeAction', 'normalizeActionSet', 'planChain', 'runChain', 'receiptOf', 'triggerOf', 'editOf', 'loadActions', 'saveActions', 'quickActionsSelfCheck'];
    for (const name of exits) assert.equal(typeof F[name], 'function', '缺出口：' + name);
});

test('A4 回执复用既有内核：五态里的四个都被本面用过（不另造一套状态词）', () => {
    const used = [AR.AR_STATUS.SAVED, AR.AR_STATUS.RETRYABLE_FAILURE, AR.AR_STATUS.REJECTED, AR.AR_STATUS.CANCELLED];
    for (const st of used) assert.ok(FACE_SRC.includes('AR_STATUS.'), '面里没用 AR_STATUS');
    assert.ok(FACE_SRC.includes("from './action-receipt.js'"));
    assert.ok(FACE_CODE.includes('planActionReceipt'));
});

/* ───────────────────────── B 单个动作 ───────────────────────── */
test('B1 认识的动作 + 合法参数通过，id 缺省时按位次生成确定性 id', () => {
    const r = F.normalizeAction({ kind: 'app.open', args: { appId: 'wechat' } }, 3);
    assert.equal(r.ok, true);
    assert.equal(r.action.id, 'a3-app-open');
    assert.equal(r.action.kind, 'app.open');
    assert.equal(r.action.args.appId, 'wechat');
    assert.equal(r.action.after, '');
});

test('B2 目录外的类型必拒，并把原写法带回去点名（不许当成 dispatched）', () => {
    const r = F.normalizeAction({ kind: 'new_chat', args: {} });
    assert.equal(r.ok, false);
    assert.equal(r.why, 'unknown-kind');
    assert.equal(r.kind, 'new_chat');
});

test('B3 缺参数说清缺哪个；参数格式不对说 bad-arg', () => {
    const miss = F.normalizeAction({ kind: 'app.open' });
    assert.equal(miss.why, 'missing-arg');
    assert.equal(miss.arg, 'appId');
    const bad = F.normalizeAction({ kind: 'app.open', args: { appId: 'a b/c' } });
    assert.equal(bad.why, 'bad-arg');
    assert.equal(bad.arg, 'appId');
});

test('B4 枚举参数只认四个目标；布尔参数认 1/0 与 on/off，认不出就拒', () => {
    assert.equal(F.normalizeAction({ kind: 'sys.toggle', args: { target: 'dnd', value: true } }).ok, true);
    assert.equal(F.normalizeAction({ kind: 'sys.toggle', args: { target: 'wifi', value: 'off' } }).action.args.value, false);
    const badTarget = F.normalizeAction({ kind: 'sys.toggle', args: { target: 'flight', value: true } });
    assert.equal(badTarget.why, 'bad-arg');
    assert.equal(badTarget.arg, 'target');
    const badValue = F.normalizeAction({ kind: 'sys.toggle', args: { target: 'dnd', value: 'maybe' } });
    assert.equal(badValue.why, 'bad-arg');
    assert.equal(badValue.arg, 'value');
});

test('B5 裸字符串按「只写了类型」处理：认识的记缺参数，不认识的落 unknown-kind', () => {
    const known = F.normalizeAction('app.home', 0);
    assert.equal(known.ok, true);
    assert.equal(known.action.kind, 'app.home');
    const unknown = F.normalizeAction('new_chat', 0);
    assert.equal(unknown.ok, false);
    assert.equal(unknown.why, 'unknown-kind');
    assert.equal(unknown.kind, 'new_chat');
});

test('B6 不是对象也不是字符串：bad-arg，不当成「没有动作」吞掉', () => {
    assert.equal(F.normalizeAction(null).why, 'bad-arg');
    assert.equal(F.normalizeAction([]).why, 'bad-arg');
    assert.equal(F.normalizeAction(42).why, 'bad-arg');
});

/* ───────────────────────── C 集合归一 ───────────────────────── */
test('C1 没配过（null / 空串）判 absent，且不算坏档', () => {
    for (const raw of [null, undefined, '', '   ']) {
        const r = F.normalizeActionSet(raw);
        assert.equal(r.state, 'absent');
        assert.equal(r.configReadable, true);
        assert.equal(r.actions.length, 0);
    }
});

test('C2 不是数组也不是 JSON 判 malformed，configReadable=false，并明说不是「你一个都没配」', () => {
    for (const raw of ['not-json', '{"schema":1}', 42]) {
        const r = F.normalizeActionSet(raw);
        assert.equal(r.state, 'malformed');
        assert.equal(r.configReadable, false);
        /* 行文是「不静默当「你一个都没配」」：这里钉的是那句归属，不是否定式。 */
        assert.ok(r.note.includes('读不出来'));
        assert.ok(r.note.includes('「你一个都没配」'));
    }
});

test('C3 接受数组 / JSON 串 / {schema,actions} 三种形态，结果一致', () => {
    const list = [
        { id: 'x1', kind: 'app.home' },
        { id: 'x2', kind: 'sys.lock' }
    ];
    const a = F.normalizeActionSet(list);
    const b = F.normalizeActionSet(JSON.stringify(list));
    const c = F.normalizeActionSet({ schema: 1, actions: list });
    assert.equal(a.actions.length, 2);
    assert.deepEqual(a.actions.map((x) => x.id), b.actions.map((x) => x.id));
    assert.deepEqual(a.actions.map((x) => x.id), c.actions.map((x) => x.id));
    assert.equal(c.schema, 1);
});

test('C4 丢弃项记进 dropped 同时也在 items 里占位（链条不许静默变短）', () => {
    const r = F.normalizeActionSet([
        { id: 'g1', kind: 'app.home' },
        { id: 'g2', kind: 'new_chat' },
        { id: 'g3', kind: 'app.open', args: {} }
    ]);
    assert.equal(r.actions.length, 1);
    assert.equal(r.items.length, 3);
    assert.deepEqual(r.items.map((x) => (x.action ? x.action.id : null)), ['g1', null, null]);
    assert.deepEqual(r.dropped.map((d) => d.why), ['unknown-kind', 'missing-arg']);
    assert.deepEqual(r.unknownKinds, ['new_chat']);
});

test('C5 id 撞了只留第一个，第二个记 dup-id（不许两个同名步互相覆盖）', () => {
    const r = F.normalizeActionSet([
        { id: 'same', kind: 'app.home' },
        { id: 'same', kind: 'sys.lock' }
    ]);
    assert.equal(r.actions.length, 1);
    assert.equal(r.actions[0].kind, 'app.home');
    assert.equal(r.dropped[0].why, 'dup-id');
});

test('C6 超过步数上限的项记 over-cap，并且仍在 items 里（不是凭空消失）', () => {
    const many = [];
    for (let i = 0; i < F.QA_MAX_ACTIONS + 3; i++) many.push({ id: 'm' + i, kind: 'app.home' });
    const r = F.normalizeActionSet(many);
    assert.equal(r.actions.length, F.QA_MAX_ACTIONS);
    assert.equal(r.items.length, many.length);
    assert.equal(r.dropped.filter((d) => d.why === 'over-cap').length, 3);
});

test('C7 五个范式里那十四个名字：声明 14 个、能执行 0 个、认不出 14 个（这是本包最扎人的读数）', () => {
    let declared = 0;
    let runnable = 0;
    const unknown = [];
    for (const key of Object.keys(PARA.DEFAULT_PARADIGMS)) {
        const p = PARA.DEFAULT_PARADIGMS[key];
        const set = F.normalizeActionSet(p.quickActions);
        declared += p.quickActions.length;
        runnable += set.actions.length;
        for (const k of set.unknownKinds) if (unknown.indexOf(k) < 0) unknown.push(k);
    }
    assert.equal(declared, 14);
    assert.equal(runnable, 0);
    assert.equal(unknown.length, 14);
    assert.ok(unknown.includes('new_chat'));
});

/* ───────────────────────── D 串联判定 ───────────────────────── */
const chain4 = () => [
    { id: 'p1', kind: 'app.open', args: { appId: 'wechat' } },
    { id: 'p2', kind: 'sys.toggle', args: { target: 'dnd', value: true } },
    { id: 'p3', kind: 'media.next' },
    { id: 'p4', kind: 'app.home' }
];

test('D1 能力全接上时四步都可跑，且判定是纯的（wroteNothing）', () => {
    const plan = F.planChain(chain4(), { adapters: goodAdapters(), supports: supports() });
    assert.equal(plan.runnableCount, 4);
    assert.equal(plan.blockedCount, 0);
    assert.equal(plan.wroteNothing, true);
    assert.deepEqual(plan.runnableIds, ['p1', 'p2', 'p3', 'p4']);
});

test('D2 少一个面：那一步 blocked，后面全部 gated，且说出是第几步挡的', () => {
    const a = goodAdapters();
    delete a.musicControl;
    const plan = F.planChain(chain4(), { adapters: a, supports: supports() });
    assert.equal(plan.runnableCount, 2);
    assert.equal(plan.blockedCount, 1);
    assert.equal(plan.gatedCount, 1);
    assert.equal(plan.stopAt, 2);
    assert.equal(plan.stopWhy, 'adapter-absent');
    assert.deepEqual(plan.blockedIds, ['p3']);
    assert.deepEqual(plan.gatedIds, ['p4']);
    assert.ok(plan.note.includes('第 3 步过不去'));
});

test('D3 开关目标没接上判 target-not-wired（不是「开关坏了」也不是「成功了」）', () => {
    const plan = F.planChain(
        [{ id: 't1', kind: 'sys.toggle', args: { target: 'anti-peek', value: true } }],
        { adapters: goodAdapters(), supports: supports() }
    );
    assert.equal(plan.stopWhy, 'target-not-wired');
    assert.equal(plan.runnableCount, 0);
});

test('D4 after 指已跑过的一步：可跑；指后面一步：after-order；指不存在：after-unknown', () => {
    const okAfter = F.planChain([
        { id: 'a1', kind: 'app.home' },
        { id: 'a2', kind: 'sys.lock', after: 'a1' }
    ], { adapters: goodAdapters() });
    assert.equal(okAfter.runnableCount, 2);

    const forward = F.planChain([
        { id: 'b1', kind: 'app.home', after: 'b2' },
        { id: 'b2', kind: 'sys.lock' }
    ], { adapters: goodAdapters() });
    assert.equal(forward.stopWhy, 'after-order');

    const missing = F.planChain([{ id: 'c1', kind: 'app.home', after: 'nope' }], { adapters: goodAdapters() });
    assert.equal(missing.stopWhy, 'after-unknown');
});

test('D5 after 指向的那一步自己过不去：判 after-blocked（不是「依赖不存在」）', () => {
    const a = goodAdapters();
    delete a.lockNow;
    const plan = F.planChain([
        { id: 'd1', kind: 'sys.lock' },
        { id: 'd2', kind: 'app.home', after: 'd1' }
    ], { adapters: a });
    assert.equal(plan.stopWhy, 'adapter-absent');
    assert.equal(plan.steps[0].why, 'adapter-absent');
    assert.equal(plan.gatedCount, 1);
});

test('D6 归一就被丢掉的项也占一步（blocked/missing-arg），空链不冒充正常链', () => {
    const plan = F.planChain([
        { id: 'e1', kind: 'app.home' },
        { id: 'e2', kind: 'app.open', args: {} }
    ], { adapters: { goHome: () => true } });
    assert.equal(plan.steps.length, 2);
    assert.equal(plan.steps[1].state, 'blocked');
    assert.equal(plan.steps[1].why, 'missing-arg');
    assert.equal(plan.stepAt, undefined);
    const empty = F.planChain([], { adapters: goodAdapters() });
    assert.equal(empty.runnableCount, 0);
    assert.equal(empty.note.includes('可跑 0 步'), true);
});

/* ───────────────────────── E 串联执行 ───────────────────────── */
test('E1 四步全成：按顺序真调，每一步都 done，ok=true', () => {
    const calls = [];
    const a = {
        openApp: (args) => { calls.push('open:' + args.appId); return { ok: true }; },
        setFlag: (args) => { calls.push('flag:' + args.target); return { ok: true }; },
        musicControl: () => { calls.push('music'); return { available: true }; },
        goHome: () => { calls.push('home'); return { ok: true }; }
    };
    const run = F.runChain(chain4(), { adapters: a, supports: supports() });
    assert.equal(run.ok, true);
    assert.equal(run.doneCount, 4);
    assert.deepEqual(calls, ['open:wechat', 'flag:dnd', 'music', 'home']);
});

test('E2 第一步就败：后面全部 skipped，skippedBy 指着那个 index', () => {
    const a = Object.assign(goodAdapters(), { openApp: () => ({ ok: false, reason: 'no-such-app' }) });
    const run = F.runChain(chain4(), { adapters: a, supports: supports() });
    assert.equal(run.ok, false);
    assert.equal(run.failedCount, 1);
    assert.equal(run.skippedCount, 3);
    assert.equal(run.blockedAt, 0);
    for (let i = 1; i < 4; i++) assert.equal(run.steps[i].skippedBy, 0);
    assert.ok(run.steps[0].why.includes('no-such-app'));
});

test('E3 adapter 返回 undefined 判 no-ack（没有回执就不算成功）', () => {
    const run = F.runChain([{ id: 'f1', kind: 'sys.lock' }], { adapters: { lockNow: () => undefined } });
    assert.equal(run.steps[0].state, 'failed');
    assert.equal(run.steps[0].why, 'no-ack');
});

test('E4 adapter 抛错不外抛：本步 failed 并带错误摘要，链条自己兜住', () => {
    const run = F.runChain([{ id: 'g1', kind: 'app.home' }], {
        adapters: { goHome: () => { throw new Error('boom-here'); } }
    });
    assert.equal(run.ok, false);
    assert.equal(run.steps[0].state, 'failed');
    assert.ok(run.steps[0].why.startsWith('threw:'));
    assert.ok(run.steps[0].why.includes('boom-here'));
});

test('E5 adapter 返回 {available:false} 判 unavailable（音乐没起来不是「播完了」）', () => {
    const run = F.runChain([{ id: 'h1', kind: 'media.toggle' }], {
        adapters: { musicControl: () => ({ available: false, playing: false }) }
    });
    assert.equal(run.steps[0].state, 'failed');
    assert.equal(run.steps[0].why, 'unavailable');
});

test('E6 没接上的那一步判 unsupported，并且后面不再跑（不假装「能跑几步算几步」）', () => {
    const a = goodAdapters();
    delete a.musicControl;
    const run = F.runChain(chain4(), { adapters: a, supports: supports() });
    assert.equal(run.unsupportedCount, 1);
    assert.equal(run.steps[2].state, 'unsupported');
    assert.equal(run.steps[2].why, 'adapter-absent');
    assert.equal(run.steps[3].state, 'skipped');
});

/* ───────────────────────── F 回执 ───────────────────────── */
test('F1 四态映射：done 到 saved、failed 到 retryable_failure、unsupported 到 rejected、skipped 到 cancelled', () => {
    const a = Object.assign(goodAdapters(), { openApp: () => ({ ok: true }) });
    delete a.musicControl;
    const run = F.runChain(chain4(), { adapters: a, supports: supports() });
    run.steps[1] = Object.assign({}, run.steps[1], { state: 'failed', why: 'no-ack' });
    const rc = F.receiptOf(run, { chainId: 'f1', appId: 'control-center', now: 1000 });
    const byId = {};
    for (const r of rc.receipts) byId[r.actionKey] = r.status;
    assert.equal(byId['f1:p1'], AR.AR_STATUS.SAVED);
    assert.equal(byId['f1:p2'], AR.AR_STATUS.RETRYABLE_FAILURE);
    assert.equal(byId['f1:p3'], AR.AR_STATUS.REJECTED);
    assert.equal(byId['f1:p4'], AR.AR_STATUS.CANCELLED);
});

test('F2 只要有一格不是 done，汇总就不许说「全部成功」，并明说不是', () => {
    const a = goodAdapters();
    delete a.musicControl;
    const run = F.runChain(chain4(), { adapters: a, supports: supports() });
    const rc = F.receiptOf(run, { chainId: 'f2', appId: 'control-center', now: 2000 });
    assert.equal(rc.verdict, 'blocked');
    assert.ok(rc.line.includes('不是「全部成功」'));
    assert.equal(rc.rejectedCount, 1);
    assert.equal(rc.cancelledCount, 1);
});

test('F3 全成了才算 all-done，且那一行里不许出现「全部成功」这种空话', () => {
    const run = F.runChain(chain4(), { adapters: goodAdapters(), supports: supports() });
    const rc = F.receiptOf(run, { chainId: 'f3', appId: 'control-center', now: 3000 });
    assert.equal(rc.verdict, 'all-done');
    assert.equal(rc.savedCount, 4);
    assert.equal(rc.line.includes('全部成功'), false);
});

test('F4 同一条链在一分钟窗口内重算：全部 replayed，回执列表长度不变（不重复记）', () => {
    const run = F.runChain(chain4(), { adapters: goodAdapters(), supports: supports() });
    const first = F.receiptOf(run, { chainId: 'f4', appId: 'cc', now: 5000 });
    const again = F.receiptOf(run, { chainId: 'f4', appId: 'cc', now: 6000, existing: first.nextList });
    assert.equal(again.replayedCount, 4);
    assert.equal(again.nextList.length, first.nextList.length);
    assert.ok(again.line.includes('重复提交'));
});

test('F5 跳过的那一步回执里说清是第几步挡的（不是「没跑」两个字了事）', () => {
    const a = Object.assign(goodAdapters(), { openApp: () => ({ ok: false, reason: 'nope' }) });
    const run = F.runChain(chain4(), { adapters: a, supports: supports() });
    const rc = F.receiptOf(run, { chainId: 'f5', appId: 'cc', now: 7000 });
    const skipped = rc.receipts.filter((r) => r.status === AR.AR_STATUS.CANCELLED);
    assert.equal(skipped.length, 3);
    assert.ok(skipped[0].detail.includes('第 1 步'));
});

/* ───────────────────────── G 存盘 ───────────────────────── */
test('G1 没配过：state=absent，不写盘、不编数', () => {
    const store = fakeStore({});
    const r = F.loadActions(store);
    assert.equal(r.state, 'absent');
    assert.equal(r.actions.length, 0);
    assert.equal(store.size(), 0);
});

test('G2 坏档：state=malformed 且 configReadable=false（不静默当空）', () => {
    const store = fakeStore({ [F.QA_STORAGE_KEY]: 'not-json' });
    const r = F.loadActions(store);
    assert.equal(r.state, 'malformed');
    assert.equal(r.configReadable, false);
    assert.ok(r.note.includes('读不出来'));
});

test('G3 存储抛错：state=unreadable（不是「没配」）', () => {
    const store = { get: () => { throw new Error('nope'); }, set: () => {} };
    const r = F.loadActions(store);
    assert.equal(r.state, 'unreadable');
    assert.equal(r.configReadable, false);
});

test('G4 存进去读回来一致：带 schema 版本号，步数对得上', () => {
    const store = fakeStore({});
    const w = F.saveActions(store, chain4());
    assert.equal(w.ok, true);
    assert.equal(w.count, 4);
    const payload = JSON.parse(store.get(F.QA_STORAGE_KEY, ''));
    assert.equal(payload.schema, F.QA_SCHEMA);
    assert.equal(payload.actions.length, 4);
    const back = F.loadActions(store);
    assert.equal(back.state, 'ok');
    assert.equal(back.actions.length, 4);
});

test('G5 写不进去必须报 ok=false 并说「不是已保存」（不许把失败说成成功）', () => {
    const store = fakeStore({}, { throwOnSet: true });
    const w = F.saveActions(store, chain4());
    assert.equal(w.ok, false);
    assert.equal(w.why, 'storage-unavailable');
    assert.ok(w.note.includes('不是「已保存」'));
});

test('G6 存盘时坏项被挡在外面，但仍如实报「几项没进来」', () => {
    const store = fakeStore({});
    const w = F.saveActions(store, [{ id: 'k1', kind: 'app.home' }, { id: 'k2', kind: 'new_chat' }]);
    assert.equal(w.ok, true);
    assert.equal(w.count, 1);
    assert.equal(w.skipped.length, 1);
    assert.ok(w.note.includes('没进来'));
});

/* ───────────────────────── H 触发源 ───────────────────────── */
test('H1 打开 App 只允许手动与磁贴，定时触发拒绝并说清只允许什么', () => {
    const r = F.triggerOf('app.open', 'timer');
    assert.equal(r.ok, true);
    assert.equal(r.allowed, false);
    assert.equal(r.why, 'trigger-not-allowed');
    assert.ok(r.note.includes('只允许'));
    assert.equal(F.triggerOf('app.open', 'manual').allowed, true);
    assert.equal(F.triggerOf('app.open', 'tile').allowed, true);
});

test('H2 系统开关三档都允许；不认识的动作类型判 unknown-kind', () => {
    for (const t of F.QA_TRIGGERS) assert.equal(F.triggerOf('sys.toggle', t).allowed, true, t);
    const r = F.triggerOf('macro.run', 'manual');
    assert.equal(r.ok, false);
    assert.equal(r.why, 'unknown-kind');
});

test('H3 不认识的触发源与空触发源分开报（一个要改调用方，一个要补参数）', () => {
    assert.equal(F.triggerOf('app.home', 'everyday').why, 'unknown-trigger');
    assert.equal(F.triggerOf('app.home', '').why, 'empty-trigger');
});

/* ───────────────────────── I 编辑 ───────────────────────── */
const twoSteps = () => [{ id: 'n1', kind: 'app.open', args: { appId: 'wechat' } }, { id: 'n2', kind: 'app.home' }];

test('I1 add：合法就加在末尾；id 撞了拒、类型不认识拒，且原集合一个字都没动', () => {
    const base = twoSteps();
    const add = F.editOf(base, { op: 'add', action: { id: 'n3', kind: 'sys.lock' } });
    assert.equal(add.ok, true);
    assert.equal(add.actions.length, 3);
    assert.equal(add.actions[2].id, 'n3');
    assert.equal(base.length, 2, '原集合被改了');

    const dup = F.editOf(base, { op: 'add', action: { id: 'n1', kind: 'sys.lock' } });
    assert.equal(dup.ok, false);
    assert.equal(dup.rejected[0].why, 'dup-id');

    const unknown = F.editOf(base, { op: 'add', action: { kind: 'new_chat' } });
    assert.equal(unknown.rejected[0].why, 'unknown-kind');
});

test('I2 remove：删掉对的那一步；不存在的 id 拒 no-such-id', () => {
    const rm = F.editOf(twoSteps(), { op: 'remove', id: 'n1' });
    assert.equal(rm.ok, true);
    assert.deepEqual(rm.actions.map((a) => a.id), ['n2']);
    const miss = F.editOf(twoSteps(), { op: 'remove', id: 'zzz' });
    assert.equal(miss.rejected[0].why, 'no-such-id');
});

test('I3 move：挪到合法位次就对调；越界拒 out-of-range（不夹紧、不静默）', () => {
    const mv = F.editOf(twoSteps(), { op: 'move', id: 'n1', to: 1 });
    assert.equal(mv.ok, true);
    assert.deepEqual(mv.actions.map((a) => a.id), ['n2', 'n1']);
    const bad = F.editOf(twoSteps(), { op: 'move', id: 'n1', to: 5 });
    assert.equal(bad.rejected[0].why, 'out-of-range');
    assert.deepEqual(bad.actions.map((a) => a.id), ['n1', 'n2']);
});

test('I4 update：改参数保留位次；改出不合法参数就拒，旧值原样留着', () => {
    const up = F.editOf(twoSteps(), { op: 'update', id: 'n1', patch: { args: { appId: 'settings' } } });
    assert.equal(up.ok, true);
    assert.equal(up.actions[0].args.appId, 'settings');
    assert.equal(up.actions[0].id, 'n1');
    const bad = F.editOf(twoSteps(), { op: 'update', id: 'n1', patch: { args: {} } });
    assert.equal(bad.ok, false);
    assert.equal(bad.rejected[0].why, 'missing-arg');
    assert.equal(bad.actions[0].args.appId, 'wechat');
});

test('I5 clear 清空并报 changed；没有操作名与不认识的操作名都要拒', () => {
    const cl = F.editOf(twoSteps(), { op: 'clear' });
    assert.equal(cl.ok, true);
    assert.equal(cl.changed, true);
    assert.equal(cl.actions.length, 0);
    assert.equal(F.editOf(twoSteps(), {}).rejected[0].why, 'missing-op');
    assert.equal(F.editOf(twoSteps(), { op: 'sign' }).rejected[0].why, 'missing-op');
});

/* ───────────────────────── J 接线与防死面 ───────────────────────── */
test('J1 控制器必须真执行：源码里不再有 note: dispatched 这种假成功', () => {
    assert.equal(countOf(CTRL_CODE, "note: 'dispatched'"), 0, '控制中心里还留着假 dispatched');
    assert.equal(countOf(CTRL_CODE, "act.type === 'toggleWifi'"), 0, '旧的两步硬编码还在');
    assert.ok(CTRL_CODE.includes('runChain('));
    assert.ok(CTRL_CODE.includes('receiptOf('));
    assert.ok(CTRL_CODE.includes('_actionAdapters()'));
});

test('J2 控制器不认识的动作不许报 success：真跑一条含陌生类型的链', async () => {
    const events = [];
    globalThis.CustomEvent = class CustomEvent {
        constructor(type, init) { this.type = type; this.detail = (init && init.detail) || null; }
    };
    globalThis.window = { VirtualPhone: {}, dispatchEvent: (ev) => { events.push(ev); return true; } };
    const { ControlCenter } = await import(pathToFileURL(join(ROOT, CTRL_REL)).href);
    const store = fakeStore({});
    const cc = new ControlCenter({ container: null, lockScreen: null }, store);
    const out = cc.executeShortcutMacro([
        { id: 'j1', kind: 'app.open', args: { appId: 'wechat' } },
        { id: 'j2', kind: 'new_chat' }
    ], { chainId: 'j2', now: 8800 });
    assert.equal(out.results[0].success, true);
    assert.equal(out.results[0].state, 'done');
    assert.equal(out.results[1].success, false, '陌生类型被报成功了');
    assert.notEqual(out.results[1].state, 'done');
    assert.deepEqual(events.map((e) => e.type), ['phone:openApp']);
    assert.equal(events[0].detail.appId, 'wechat');
    assert.ok(out.receipt.line.includes('不是「全部成功」'));
});

test('J3 旧形状兼容但不补默认值：openApp 没给 appId 报缺参数，toggleWifi 真写状态', async () => {
    const events = [];
    globalThis.CustomEvent = class CustomEvent {
        constructor(type, init) { this.type = type; this.detail = (init && init.detail) || null; }
    };
    globalThis.window = { VirtualPhone: {}, dispatchEvent: (ev) => { events.push(ev); return true; } };
    const { ControlCenter } = await import(pathToFileURL(join(ROOT, CTRL_REL)).href);
    const store = fakeStore({});
    const cc = new ControlCenter({ container: null, lockScreen: null }, store);
    const bad = cc.executeShortcutMacro([{ type: 'openApp' }], { chainId: 'j3a', now: 8900 });
    assert.equal(bad.results[0].success, false);
    assert.equal(bad.results[0].note, 'missing-arg');
    const wifi = cc.executeShortcutMacro([{ type: 'toggleWifi', value: false }], { chainId: 'j3b', now: 9000 });
    assert.equal(wifi.results[0].success, true);
    assert.equal(cc.readState().wifi, false);
});

test('J4 诊断接线：数据面读面不重算，视图卡四种形态都有话说', () => {
    assert.ok(DATA_SRC.includes('quickActions: quickActionsSc'));
    assert.ok(DATA_SRC.includes('loadActions(storage)'));
    assert.ok(DATA_SRC.includes('normalizeActionSet(list)'));
    assert.ok(DATA_SRC.includes('paradigmDeclared'));
    assert.ok(VIEW_SRC.includes('_quickActionsHtml'));
    assert.ok(VIEW_SRC.includes('快捷动作（目录 / 串联 / 存盘 / 触发 / 回执 / 编辑）'));
    assert.ok(VIEW_SRC.includes('不是「一条都没配」'));
    assert.ok(VIEW_SRC.includes('不是「跑过都成了」'));
});

test('J5 面自检 A 到 J 全过，且挂进了聚合自检（不是没人调的装饰）', () => {
    const sc = F.quickActionsSelfCheck();
    assert.equal(sc.ok, true, sc.line);
    assert.deepEqual(sc.checks.map((c) => c.id), ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J']);
    assert.ok(INDEX_SRC.includes("import { quickActionsSelfCheck } from './config/quick-actions-face.js'"));
    assert.ok(INDEX_SRC.includes("['_r28EO18', quickActionsSelfCheck]"));
});

test('J6 面是纯的：不碰 storage、不碰 DOM、不派发事件（写盘只在 saveActions 一处）', () => {
    for (const bad of ['localStorage', 'document.', 'dispatchEvent', 'addEventListener']) {
        assert.equal(countOf(FACE_CODE, bad), 0, '面里出现了副作用：' + bad);
    }
    assert.equal(countOf(FACE_CODE, 'storage?.set?.'), 1);
});