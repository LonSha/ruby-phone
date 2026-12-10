/* ============================================================
 * tests/apps-keyboard-setup-face.test.mjs — R28-BO15「输入法能设，草稿能看见」
 * ------------------------------------------------------------
 * 只证明「面 + 接线」在最小上下文里成对：设置真被消费、草稿三态不同形、
 * 命中统计不冒充、排序稳定、导出不拿空表冒充。
 * 不证明真机上输入法体验因此变好（那是 _realhost_suite 的事）。
 * ============================================================ */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
    SETUP_VERSION, ORDER_MODES, SETUP_DEFAULTS, fieldText, normalizeSetup,
    setupOf, setSetupOf, draftOf, usageOf, orderOf, exportOf, setupSelfCheck,
} from '../apps/keyboard/setup-face.js';
import { KB_LIMITS } from '../apps/keyboard/keyboard-data.js';
import { KeyboardApp, SETUP_KEY, USAGE_KEY } from '../apps/keyboard/keyboard-app.js';
import { KeyboardView } from '../apps/keyboard/keyboard-view.js';

const APP_SRC = fs.readFileSync(new URL('../apps/keyboard/keyboard-app.js', import.meta.url), 'utf8');
const VIEW_SRC = fs.readFileSync(new URL('../apps/keyboard/keyboard-view.js', import.meta.url), 'utf8');

function makeStorage(seed) {
    const m = new Map(Object.entries(seed || {}));
    return {
        map: m,
        get(k, d) { return m.has(k) ? m.get(k) : d; },
        set(k, v) { m.set(k, v); return true; },
    };
}

/* ---------- 面：设置归一 ---------- */

test('BO15-1 面自检全绿且导出六个能力', () => {
    const r = setupSelfCheck();
    assert.equal(r.ok, true, JSON.stringify(r.problems));
    assert.ok(r.line.includes('输入法设置'));
    for (const fn of [normalizeSetup, setupOf, setSetupOf, draftOf, usageOf, orderOf, exportOf]) {
        assert.equal(typeof fn, 'function');
    }
    assert.equal(SETUP_VERSION, 1);
    assert.deepEqual(ORDER_MODES.slice(), ['custom', 'usage']);
});

test('BO15-2 默认只有三格，不再有会骗人的「区分大小写」', () => {
    assert.deepEqual(Object.keys(SETUP_DEFAULTS).sort(), ['maxCandidates', 'order', 'showShadow']);
    assert.equal(SETUP_DEFAULTS.maxCandidates, KB_LIMITS.maxCandidates);
    assert.equal(SETUP_DEFAULTS.order, 'custom');
    assert.equal(SETUP_DEFAULTS.showShadow, true);
});

test('BO15-3 归一幂等（跑两遍逐字段一致，且第二遍不再被拒）', () => {
    const a = normalizeSetup({ maxCandidates: 2, order: 'usage', showShadow: false });
    const b = normalizeSetup(a.setup);
    assert.deepEqual(b.setup, a.setup);
    assert.equal(b.rejected.length, 0);
});

test('BO15-4 候选条数超范围要点名，不许静默按默认存下去', () => {
    const r = normalizeSetup({ maxCandidates: 99 });
    assert.equal(r.setup.maxCandidates, SETUP_DEFAULTS.maxCandidates);
    assert.deepEqual(r.rejected, [{ field: 'maxCandidates', why: 'out-of-range' }]);
    assert.equal(fieldText('maxCandidates', 'out-of-range'), '候选条数：超出范围');
});

test('BO15-5 非数字与坏排序口径与坏布尔各有各的码，且都有人话', () => {
    assert.deepEqual(normalizeSetup({ maxCandidates: 'abc' }).rejected, [{ field: 'maxCandidates', why: 'not-number' }]);
    assert.equal(fieldText('maxCandidates', 'not-number'), '候选条数：不是数字');
    assert.deepEqual(normalizeSetup({ order: 'nope' }).rejected, [{ field: 'order', why: 'unknown-order' }]);
    assert.deepEqual(normalizeSetup({ showShadow: 'yes' }).rejected, [{ field: 'showShadow', why: 'not-boolean' }]);
    assert.equal(fieldText('showShadow', 'not-boolean'), '逐条对照表：不是 true / false');
});

test('BO15-6 改设置任一格非法就整单拒，且内存里的旧值不动', () => {
    const cur = { maxCandidates: 2, order: 'usage', showShadow: false };
    const r = setSetupOf(cur, { maxCandidates: 3, showShadow: 'yes' });
    assert.equal(r.ok, false);
    assert.equal(r.reason, 'bad-field');
    assert.deepEqual(r.setup, Object.assign({ version: SETUP_VERSION }, cur));
    assert.ok(r.line.includes('逐条对照表'));
});

test('BO15-7 改设置：合法生效、同值判 noop 且说「没变」', () => {
    const a = setSetupOf({}, { maxCandidates: 2 });
    assert.equal(a.ok, true);
    assert.equal(a.noop, false);
    assert.equal(a.setup.maxCandidates, 2);
    const b = setSetupOf(a.setup, { maxCandidates: 2 });
    assert.equal(b.ok, true);
    assert.equal(b.noop, true);
    assert.equal(b.line, '设置没变（本来就是这一档）');
});

/* ---------- 面：草稿三态 ---------- */

test('BO15-8 草稿空 / 能存 / 超限三态不同形，超限的余量恒 0', () => {
    const e = draftOf('');
    assert.equal(e.state, 'empty');
    assert.equal(e.line, '草稿是空的（空 ≠ 存失败）');
    const o = draftOf('你好');
    assert.equal(o.state, 'ok');
    assert.equal(o.length, 2);
    assert.equal(o.left, KB_LIMITS.maxDraftLen - 2);
    const ov = draftOf('x'.repeat(KB_LIMITS.maxDraftLen + 3));
    assert.equal(ov.state, 'over');
    assert.equal(ov.left, 0);
    assert.ok(ov.line.includes('超了 3 字'));
    assert.ok(ov.line.includes('存不进去'));
});

/* ---------- 面：命中统计 ---------- */

test('BO15-9 词表空是 empty、有表无记录是 unknown（两者不许塌成一格）', () => {
    const e = usageOf({ a: 1 }, []);
    assert.equal(e.state, 'empty');
    const u = usageOf({}, ['a', 'b']);
    assert.equal(u.state, 'unknown');
    assert.equal(u.deadCount, 0);
    assert.ok(u.line.includes('还没有命中记录'));
});

test('BO15-10 有记录：合计 / 用过几条 / 没用上几条 / 陈旧记录各说各的', () => {
    const u = usageOf({ a: 3, b: 2, ghost: 1 }, ['a', 'b', 'c']);
    assert.equal(u.state, 'ok');
    assert.equal(u.total, 5);
    assert.equal(u.hitKinds, 2);
    assert.deepEqual(u.dead, ['c']);
    assert.deepEqual(u.stale, ['ghost']);
    assert.ok(u.line.includes('命中合计 5 次'));
    assert.ok(u.line.includes('陈旧记录 1 条'));
});

/* ---------- 面：排序 ---------- */

test('BO15-11 custom 保原序；usage 按次数降序且同分稳定', () => {
    const c = orderOf(['a', 'b', 'c'], { order: 'custom' }, { c: 9 });
    assert.deepEqual(c.names, ['a', 'b', 'c']);
    const u = orderOf(['a', 'b', 'c', 'd'], { order: 'usage', maxCandidates: 4 }, { a: 1, b: 1, c: 5 });
    assert.deepEqual(u.names, ['c', 'a', 'b', 'd']);
    assert.equal(u.head.length, 4);
    assert.equal(u.cutCount, 0);
});

test('BO15-12 截断条数如实报（不许截了还说「都在」）', () => {
    const o = orderOf(['a', 'b', 'c'], { order: 'custom', maxCandidates: 2 }, {});
    assert.deepEqual(o.head, ['a', 'b']);
    assert.equal(o.cutCount, 1);
    assert.ok(o.line.includes('另有 1 条被截在候选外'));
});

/* ---------- 面：导出 ---------- */

test('BO15-13 导出：坏档 ok:false（不拿空表冒充「你没有口癖」）', () => {
    const bad = exportOf('nope', '', {}, {});
    assert.equal(bad.ok, false);
    assert.equal(bad.reason, 'bad-shape');
    assert.equal(bad.text, '');
});

test('BO15-14 导出：人读摘要四段齐全，机读 JSON 可解析且带 setup/slangs/draft/usage', () => {
    const ex = exportOf(['笨蛋'], '草稿', { maxCandidates: 2 }, { 笨蛋: 4 });
    assert.equal(ex.ok, true);
    assert.ok(ex.text.includes('【输入法设置】'));
    assert.ok(ex.text.includes('候选 2 条'));
    assert.ok(ex.text.includes('口癖 1 / 64 条'));
    assert.ok(ex.text.includes('草稿：草稿 2 字'));
    assert.ok(ex.text.includes('命中：命中合计 4 次'));
    const j = JSON.parse(ex.json);
    assert.equal(j.slangs.length, 1);
    assert.equal(j.draft, '草稿');
    assert.equal(j.setup.maxCandidates, 2);
    assert.equal(j.usage['笨蛋'], 4);
});

/* ---------- 接线：App ---------- */

test('BO15-15 App 源码真接线：import 面 + 构造期自检 + 两条新键', () => {
    assert.ok(APP_SRC.includes("from './setup-face.js'"));
    assert.ok(APP_SRC.includes('this._setupSurface = setupSelfCheck();'));
    assert.equal(SETUP_KEY, 'ime_setup_v1');
    assert.equal(USAGE_KEY, 'ime_usage_v1');
    assert.ok(APP_SRC.includes('_saveSetup()'));
    assert.ok(APP_SRC.includes('_saveUsage()'));
});

test('BO15-16 候选条数设置真被内核消费（不是算完再剪一刀）', () => {
    const app = new KeyboardApp(null, makeStorage());
    assert.equal(app.predict('').candidates.length, 3);
    const r = app.setSetup({ maxCandidates: 1 });
    assert.equal(r.ok, true);
    assert.equal(app.predict('').candidates.length, 1);
    assert.equal(app.lastCandidates.length, 1);
});

test('BO15-17 排序口径 usage 在筛出的候选里按命中次数重排', () => {
    const storage = makeStorage({ [USAGE_KEY]: JSON.stringify({ 笨蛋: 0, 才没有: 7 }) });
    const app = new KeyboardApp(null, storage);
    assert.equal(app.setSetup({ order: 'custom' }).ok, true);
    assert.deepEqual(app.predict('').candidates, ['笨蛋', '才没有', '听好了']);
    assert.equal(app.setSetup({ order: 'usage' }).ok, true);
    assert.deepEqual(app.predict('').candidates, ['才没有', '笨蛋', '听好了']);
});

test('BO15-18 每次成功联想把命中的词各记一次并存盘', () => {
    const storage = makeStorage();
    const app = new KeyboardApp(null, storage);
    app.predict('');
    app.predict('');
    const u = app.usageReadings();
    assert.equal(u.state, 'ok');
    assert.equal(u.total, 6);
    const saved = JSON.parse(storage.map.get(USAGE_KEY));
    assert.equal(saved['笨蛋'], 2);
});

test('BO15-19 没联想上时既不记命中也不冒充有命中', () => {
    const app = new KeyboardApp(null, makeStorage());
    const r = app.predict('zzz');
    assert.equal(r.ok, false);
    assert.equal(app.lastCandidates.length, 0);
    assert.equal(app.usageReadings().state, 'unknown');
});

test('BO15-20 改设置非法整单拒且不落库；合法才写 ime_setup_v1', () => {
    const storage = makeStorage();
    const app = new KeyboardApp(null, storage);
    const bad = app.setSetup({ maxCandidates: 99 });
    assert.equal(bad.ok, false);
    assert.equal(storage.map.has(SETUP_KEY), false);
    const ok = app.setSetup({ maxCandidates: 2 });
    assert.equal(ok.ok, true);
    assert.equal(JSON.parse(storage.map.get(SETUP_KEY)).maxCandidates, 2);
});

test('BO15-21 同值改设置判 noop 且不写盘（saved 为 null）', () => {
    const storage = makeStorage();
    const app = new KeyboardApp(null, storage);
    const r = app.setSetup({ maxCandidates: KB_LIMITS.maxCandidates });
    assert.equal(r.ok, true);
    assert.equal(r.noop, true);
    assert.equal(r.saved, null);
    assert.equal(storage.map.has(SETUP_KEY), false);
});

test('BO15-22 盘上设置坏格要点名，且坏格回落默认、好格照用', () => {
    const storage = makeStorage({ [SETUP_KEY]: JSON.stringify({ maxCandidates: 2, order: 'nope' }) });
    const app = new KeyboardApp(null, storage);
    assert.equal(app.setup.maxCandidates, 2);
    assert.equal(app.setup.order, 'custom');
    assert.deepEqual(app.setupRejected, [{ field: 'order', why: 'unknown-order' }]);
    const sr = app.setupReadings();
    assert.equal(sr.ok, false);
    assert.equal(sr.rejected.length, 1);
});

test('BO15-23 草稿超长整份拒收：App 拒绝且盘上不出现半份草稿', () => {
    const storage = makeStorage();
    const app = new KeyboardApp(null, storage);
    const r = app.saveDraft('x'.repeat(KB_LIMITS.maxDraftLen + 1));
    assert.equal(r.ok, false);
    /* 内核整份拒收：盘上**一个字节都不落**（不是截到 2000 字存下去）。
     * 首版这里 JSON.parse 了 undefined —— 断言写错，不是实现塌。 */
    assert.equal(app.draft, '');
    assert.equal(storage.map.has('ime_draft_v1'), false);
    assert.equal(app.draftReadings().state, 'empty');
});

test('BO15-24 换会话：设置与命中表跟着会话走（先回默认再重取）', () => {
    const storage = makeStorage();
    const app = new KeyboardApp(null, storage);
    app.setSetup({ maxCandidates: 1 });
    app.predict('');
    assert.equal(app.setup.maxCandidates, 1);
    assert.equal(app.usageReadings().state, 'ok');
    app.storage = makeStorage();
    app.onChatChanged();
    assert.equal(app.setup.maxCandidates, KB_LIMITS.maxCandidates);
    assert.equal(app.usageReadings().state, 'unknown');
});

test('BO15-25 恢复默认词表会把旧词表的命中次数一起清掉（不留陈旧记录）', () => {
    const app = new KeyboardApp(null, makeStorage());
    app.addSlang('额外一条');
    app.predict('');
    assert.ok(app.usageReadings().total > 0);
    app.reset();
    assert.equal(app.usageReadings().total, 0);
});

/* ---------- 接线：视图 ---------- */

test('BO15-26 视图有草稿输入框、存/清动作、三格设置、命中统计与导出', () => {
    const app = new KeyboardApp(null, makeStorage());
    const view = new KeyboardView(app, null);
    const html = view._html();
    assert.ok(html.includes('data-in="draft"'));
    assert.ok(html.includes('data-act="save-draft"'));
    assert.ok(html.includes('data-act="clear-draft"'));
    assert.ok(html.includes('data-in="mc"'));
    assert.ok(html.includes('data-opt="order"'));
    assert.ok(html.includes('data-opt="showShadow"'));
    assert.ok(html.includes('data-usage-state="unknown"'));
    assert.ok(html.includes('data-act="export-setup"'));
    assert.equal(html.includes('data-export="1"'), false);
    assert.ok(VIEW_SRC.includes('_setupCardHTML()'));
});

test('BO15-27 关掉对照表开关时那一块真的不出（设置被真消费）', () => {
    const app = new KeyboardApp(null, makeStorage());
    const view = new KeyboardView(app, null);
    view._q = '笨';
    view._tried = true;
    const on = view._html();
    assert.ok(on.includes('<div class="kb-shadow"'));
    app.setSetup({ showShadow: false });
    const off = view._html();
    assert.equal(off.includes('<div class="kb-shadow"'), false);
    assert.ok(off.includes('逐条对照表已关'));
});
