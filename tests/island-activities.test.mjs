/* P3-5「灵动岛扩展」：计时 / 进度 / 来电三型；退出时真回收句柄。
 *
 * 修前实测：岛上只有一种内容 —— 壳在 setCurrentApp 里推一条「正在使用 X」，3 秒后收起。
 *   玩家会盯着岛的三件事（还在响的来电、还在走的计时、还在跑的进度）一件都不出现；
 *   而这三型的「没有」又长得跟「有」一模一样（0:00 像没开始、0% 像没动静、空标题像空来电）。
 *
 * 本档钉：
 *   A1 判据：三型各自的 ok / absent 分界；缺数不编、越界不夹取；
 *   A2 时长串：负数按 0、非有限值给空串（不编一个时长）；
 *   A3 取数：三条真源真被读到；源缺席返回 null；读源抛错按缺席且留原因；
 *   A4 幂等：同一型再同步只换读数，不新开句柄；
 *   A5 真回收：源没了 -> stopActivity 清句柄（handleCount 归零），岛上不留残影；
 *   A6 tick：read 拿不到新读数当轮回收；拿到新读数就更新岛面；
 *   A7 dispose：随壳销毁时三型全回收；接线（壳真调同步、岛真暴露 handleCount）。
 *
 * 诚实边界：
 *   · 定时器用注入的假表（不睡真时钟），断言的是「句柄表与假表一致」，不是真实秒表精度；
 *   · 渲染断言是字符串层（title/sub 文本与 dataset），真 DOM 由 browser 门禁另管；
 *   · 仓里没有落盘的秒表/定时器状态，故计时型真源就是通话计时 —— 不为「看起来完整」造假源。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
    ISLAND_KINDS, ISLAND_TITLES, formatSpan, islandFace, islandActivitiesFace
} from '../config/island-activities.js';
import { CALL_STATE_KEY, readIslandSources, syncIslandActivities } from '../phone/island-activity-bridge.js';
import { DynamicIsland } from '../phone/dynamic-island.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const read = (rel) => fs.readFileSync(path.join(HERE, '..', rel), 'utf8');

/* ---- 假宿主：只实现本层用到的两个面（storage / musicApp） ---- */
function hostWithCall(atMs, name = '阿离') {
    return {
        storage: {
            get: (key) => (key === CALL_STATE_KEY
                ? { active: { callId: 'c1', callerName: name, at: atMs } }
                : null)
        }
    };
}
function hostEmpty() { return { storage: { get: () => null } }; }
function hostWithMusic(snap) {
    return { musicApp: { musicData: { getListeningSnapshot: () => snap } } };
}

/* ---- 假 DOM 根 + 假定时器表 ---- */
function fakeRoot() {
    const kids = new Map();
    const make = () => ({ textContent: '', hidden: false, style: {}, dataset: {}, setAttribute(k, v) { this[k] = v; } });
    for (const sel of ['.rp-island-icon', '.rp-island-title', '.rp-island-sub']) kids.set(sel, make());
    const root = {
        dataset: {}, attrs: {},
        setAttribute(k, v) { this.attrs[k] = v; },
        querySelector(sel) { return kids.get(sel) || null; }
    };
    return { root, kids };
}
function fakeTimers() {
    return {
        live: new Set(), fns: new Map(), next: 1,
        setInterval(fn) { const id = this.next++; this.live.add(id); this.fns.set(id, fn); return id; },
        clearInterval(id) { this.live.delete(id); this.fns.delete(id); },
        tickAll() { for (const fn of Array.from(this.fns.values())) fn(); }
    };
}
function makeIsland(timers) {
    const { root, kids } = fakeRoot();
    const island = new DynamicIsland(root, {
        setInterval: (fn, ms) => timers.setInterval(fn, ms),
        clearInterval: (id) => timers.clearInterval(id),
        tickMs: 1000
    });
    island.mount();
    return { island, root, kids };
}

test('A1 判据：三型各自的 ok / absent 分界，缺数不编、越界不夹取', () => {
    assert.deepEqual(ISLAND_KINDS, ['call', 'timer', 'progress']);
    for (const kind of ISLAND_KINDS) assert.ok(ISLAND_TITLES[kind], kind + ' 要有玩家看得懂的名字');

    /* 计时：倒计时、正计时、无源。 */
    const cd = islandFace('timer', { endAt: 100000 }, { nowMs: 40000 });
    assert.equal(cd.ok, true);
    assert.equal(cd.line, '1:00');
    assert.equal(cd.sub, '剩余');
    const done = islandFace('timer', { remainingMs: 0 }, { nowMs: 0 });
    assert.equal(done.ok, true);
    assert.equal(done.line, '0:00');
    assert.equal(done.sub, '已到点', '到点要写成「已到点」，不能看起来像没开始');
    const el = islandFace('timer', { startedAt: 1000, label: '通话' }, { nowMs: 66000 });
    assert.equal(el.ok, true);
    assert.equal(el.line, '1:05');
    assert.equal(el.sub, '通话');
    const noTimer = islandFace('timer', {}, { nowMs: 0 });
    assert.equal(noTimer.ok, false);
    assert.equal(noTimer.reason, 'no-source');
    assert.equal(noTimer.line, '', '没有源就不给时长串（不给 0:00）');

    /* 进度：百分比、current/total、只有文字、越界。 */
    assert.equal(islandFace('progress', { percent: 42.4 }).line, '42%');
    assert.equal(islandFace('progress', { current: 30, total: 120 }).line, '25%');
    const textOnly = islandFace('progress', { label: '视频生成中' });
    assert.equal(textOnly.ok, false);
    assert.equal(textOnly.reason, 'no-percent', '只有一句文字不等于有进度');
    assert.ok(textOnly.note.includes('不替它编一个进度'));
    const over = islandFace('progress', { percent: 140 });
    assert.equal(over.ok, false);
    assert.equal(over.reason, 'out-of-range', '越界不许夹到 100');
    assert.equal(over.line, '');
    assert.equal(islandFace('progress', { current: 0, total: 0 }).ok, false, '0/0 算不出百分比，不许当 0%');

    /* 来电：有名才显示。 */
    const call = islandFace('call', { callerName: '阿离', phase: 'ringing' });
    assert.equal(call.ok, true);
    assert.equal(call.line, '阿离');
    assert.equal(call.sub, '来电');
    assert.equal(islandFace('call', { callerName: '  ' }).reason, 'no-peer');
    assert.equal(islandFace('call', { callerName: '阿离' }).sub, '通话中');

    /* 不认识的型：如实说不知道。 */
    assert.equal(islandFace('nope', {}).reason, 'unknown-kind');

    /* 总读数：live / silent 分开，不合并成一句「暂无」。 */
    const face = islandActivitiesFace({ call: call, timer: noTimer });
    assert.deepEqual(face.live, ['call']);
    assert.deepEqual(face.silent, ['timer', 'progress']);
    assert.equal(face.total, 3);
    assert.equal(face.writesNothing, true);
});

test('A2 时长串：负数按 0，非有限值给空串', () => {
    assert.equal(formatSpan(0), '0:00');
    assert.equal(formatSpan(999), '0:00');
    assert.equal(formatSpan(65000), '1:05');
    assert.equal(formatSpan(3661000), '1:01:01');
    assert.equal(formatSpan(-5000), '0:00', '负数按到点处理，不显示负号');
    assert.equal(formatSpan(NaN), '', '非有限值不编时长');
    assert.equal(formatSpan('abc'), '');
});

test('A3 取数：三条真源真读到；缺席返回 null；读源抛错按缺席且留原因', () => {
    const at = 1700000000000;
    const sources = readIslandSources(hostWithCall(at));
    assert.equal(sources.call.callerName, '阿离');
    assert.equal(sources.timer.startedAt, at);
    assert.equal(sources.progress, null, '没有音乐就没有进度');
    assert.equal(typeof sources.call.read, 'function', 'payload 必须带 read 供每秒重取');

    const music = readIslandSources(hostWithMusic({ isPlaying: true, currentTime: 30, duration: 120, songName: '某曲' }));
    assert.equal(music.progress.current, 30);
    assert.equal(music.progress.total, 120);
    assert.equal(music.progress.label, '某曲');
    assert.equal(music.call, null);

    /* 没在放歌 = 没有进度（不是 0%）。 */
    assert.equal(readIslandSources(hostWithMusic({ isPlaying: false, currentTime: 30, duration: 120 })).progress, null);
    /* 有歌没时长：仍给文字，判据会按 no-percent 判 absent。 */
    const noDur = readIslandSources(hostWithMusic({ isPlaying: true, currentTime: 0, duration: 0, songName: '某曲' }));
    assert.equal(noDur.progress.total, 0);
    assert.equal(islandFace('progress', noDur.progress).ok, false);

    /* 空宿主：三型全空，但不抛。 */
    const empty = readIslandSources(hostEmpty());
    assert.equal(empty.call, null);
    assert.equal(empty.timer, null);
    assert.equal(empty.progress, null);
    assert.deepEqual(empty.notes, []);

    /* 读源抛错：按缺席处理，但原因要留下（不静默吞掉）。 */
    const boom = readIslandSources({ storage: { get() { throw new Error('盘坏了'); } } });
    assert.equal(boom.call, null);
    assert.equal(boom.notes.length >= 1, true);
    assert.ok(boom.notes[0].includes('盘坏了'));
});

test('A4 幂等：同一型再同步只换读数，不新开句柄', () => {
    const timers = fakeTimers();
    const { island } = makeIsland(timers);
    const host = hostWithCall(Date.now() - 65000);

    const first = syncIslandActivities(island, host);
    assert.deepEqual(first.started, ['call', 'timer']);
    assert.deepEqual(first.stopped, []);
    assert.equal(island.handleCount(), 2);
    assert.equal(timers.live.size, 2, '句柄表与假定时器表必须一致');
    assert.deepEqual(island.activeKinds(), ['call', 'timer']);

    const second = syncIslandActivities(island, host);
    assert.deepEqual(second.started, [], '第二次不该再「启动」一遍');
    assert.deepEqual(second.kept, ['call', 'timer']);
    assert.equal(island.handleCount(), 2, '重复同步不得叠加句柄');
    assert.equal(timers.live.size, 2);
});

test('A5 真回收：源没了就清句柄，岛上不留残影', () => {
    const timers = fakeTimers();
    const { island, root } = makeIsland(timers);

    syncIslandActivities(island, hostWithCall(Date.now() - 5000));
    assert.equal(root.dataset.state, 'activity');
    assert.equal(root.dataset.activity, 'call', '来电优先上岛');

    const gone = syncIslandActivities(island, hostEmpty());
    assert.deepEqual(gone.stopped, ['call', 'timer'], '源没了必须逐个停');
    assert.equal(island.handleCount(), 0, '句柄必须清干净');
    assert.equal(timers.live.size, 0);
    assert.deepEqual(island.activeKinds(), []);
    assert.equal(root.dataset.state, 'idle', '岛上回待机，不留残影');

    /* 停一个不存在的型：如实说没停到东西，不抛。 */
    const noop = island.stopActivity('progress', 'test');
    assert.equal(noop.cleared, false);
    assert.equal(noop.had, false);
});

test('A6 tick：read 拿不到新读数当轮回收；拿到新读数就更新岛面', () => {
    const timers = fakeTimers();
    const { island, kids } = makeIsland(timers);
    let snap = { isPlaying: true, currentTime: 30, duration: 120, songName: '某曲' };
    const host = { musicApp: { musicData: { getListeningSnapshot: () => snap } } };

    syncIslandActivities(island, host);
    assert.equal(island.handleCount(), 1);
    assert.equal(kids.get('.rp-island-title').textContent, '25%');

    /* 播放推进 -> 岛面跟着走。 */
    snap = { isPlaying: true, currentTime: 60, duration: 120, songName: '某曲' };
    timers.tickAll();
    assert.equal(kids.get('.rp-island-title').textContent, '50%');

    /* 音乐停了 -> read 返回 null -> 当轮回收，不留句柄。 */
    snap = { isPlaying: false, currentTime: 60, duration: 120, songName: '某曲' };
    timers.tickAll();
    assert.equal(island.handleCount(), 0, 'tick 发现源没了要立刻回收句柄');
    assert.equal(timers.live.size, 0);
    assert.deepEqual(island.activeKinds(), []);
});

test('A7 dispose：随壳销毁时三型全回收；壳真调同步、岛真暴露 handleCount', () => {
    const timers = fakeTimers();
    const { island } = makeIsland(timers);
    syncIslandActivities(island, hostWithCall(Date.now() - 1000));
    assert.equal(island.handleCount(), 2);
    island.dispose();
    assert.equal(island.handleCount(), 0, 'dispose 之后一个句柄都不许剩');
    assert.equal(timers.live.size, 0);
    assert.deepEqual(island.activeKinds(), []);

    const shell = read('phone/phone-shell.js');
    assert.ok(shell.includes("from './island-activity-bridge.js'"), '壳必须从桥取同步函数');
    assert.ok(shell.includes('_syncIslandActivities()'), '壳必须有同步方法');
    const callAt = shell.indexOf('this._syncIslandActivities();');
    const setAt = shell.indexOf('setCurrentApp(appId) {');
    assert.ok(callAt > setAt, '同步必须挂在路由变更（setCurrentApp）之后调用');
    const islandSrc = read('phone/dynamic-island.js');
    assert.ok(islandSrc.includes('handleCount()'), '岛必须暴露句柄读数供机检');
    assert.ok(islandSrc.includes('stopActivity('), '岛必须有真停（清句柄）的口');
});