/* tests/apps-audio-playback-face.test.mjs — R28-BO4 音频播放可玩面
 * 覆盖六件事（列表/进度/后台播/缓存/通知控制/断点续播）+ 六条纪律 + 声音页真接线。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
    PLAYBACK_VERSION,
    PLAY_STATES,
    SPEEDS,
    CACHE_LIMIT_BYTES,
    TRANSPORT_ACTIONS,
    createPlayState,
    normalizePlayState,
    trackOf,
    listRows,
    progressOf,
    seekTo,
    setSpeed,
    play,
    pause,
    stop,
    tick,
    stepTrack,
    setBackground,
    cacheTrack,
    evictCache,
    cacheStats,
    transportOf,
    applyTransport,
    resumePointOf,
    resumeFrom,
    serializePlayback,
    restorePlayback,
    playbackLine,
    playbackSelfCheck
} from '../apps/audio/playback-face.js';

const FACE = new URL('../apps/audio/playback-face.js', import.meta.url);
const PAGE = new URL('../apps/album/album-voice-view.js', import.meta.url);

function tracks() {
    return [
        { id: 'a', title: 'A面', duration: 120, bytes: 1024 },
        { id: 'b', title: 'B面', duration: null, bytes: 2048 }
    ];
}
function base(spec) {
    return normalizePlayState(Object.assign({ tracks: tracks() }, spec));
}

test('BO4-1 自检没有遗留问题', () => {
    const report = playbackSelfCheck();
    assert.equal(report.ok, true, '自检问题：' + JSON.stringify(report.problems));
    assert.deepEqual(report.problems, []);
    assert.match(report.line, /播放：播放中/);
});

test('BO4-2 常量闭集', () => {
    assert.equal(PLAYBACK_VERSION, 1);
    assert.deepEqual([...PLAY_STATES], ['idle', 'playing', 'paused', 'ended']);
    assert.deepEqual([...SPEEDS], [0.75, 1, 1.25, 1.5, 2]);
    assert.equal(CACHE_LIMIT_BYTES, 64 * 1024 * 1024);
    assert.deepEqual([...TRANSPORT_ACTIONS], ['play', 'pause', 'resume', 'next', 'prev', 'stop']);
    assert.ok(Object.isFrozen(TRANSPORT_ACTIONS));
});

test('BO4-3 空队列：没有曲目就说没有，不造一首假的', () => {
    const empty = createPlayState();
    assert.equal(empty.index, -1);
    assert.equal(trackOf(empty).reason, 'empty-queue');
    assert.equal(listRows(empty).line, '播放列表空着');
    assert.equal(progressOf(empty).reason, 'empty-queue');
    assert.equal(progressOf(empty).ratio, null);
    assert.equal(play(empty).reason, 'empty-queue');
    assert.equal(stepTrack(empty, 'next').reason, 'empty-queue');
    assert.equal(resumePointOf(empty).reason, 'empty-queue');
    assert.match(playbackLine(empty), /未开始/);
    assert.match(playbackLine(empty), /没有曲目/);
});

test('BO4-4 列表：每首一行，时长未知与已缓存分开数，当前首标出来', () => {
    const cached = cacheTrack(base(), 'a', 5);
    const list = listRows(cached.state);
    assert.equal(list.count, 2);
    assert.equal(list.cached, 1);
    assert.equal(list.durationUnknown, 1);
    assert.equal(list.rows[0].current, true);
    assert.equal(list.rows[1].current, false);
    assert.equal(list.rows[1].durationKnown, false);
    assert.equal(list.line, '播放列表：2 首 · 已缓存 1 首 · 时长未知 1 首');
});

test('BO4-5 进度：刚开始是 0%，时长未知时比例是 null 而不是 0%', () => {
    const view = progressOf(base());
    assert.equal(view.ratio, 0);
    assert.equal(view.duration, 120);
    assert.equal(view.label, '0:00 / 2:00');
    const unknown = progressOf(base({ index: 1 }));
    assert.equal(unknown.ratio, null, '不知道总长就不许画出比例');
    assert.equal(unknown.duration, null);
    assert.equal(unknown.label, '0:00 / 时长未知');
});

test('BO4-6 进度：seek 超出总长夹到总长，正在播时直接转已播完', () => {
    const res = seekTo(base(), 999);
    assert.equal(res.ok, true);
    assert.equal(res.position, 120);
    assert.equal(res.state.status, 'idle', '没在播就不该改成 ended');
    const playing = play(base()).state;
    const atEnd = seekTo(playing, 500);
    assert.equal(atEnd.position, 120);
    assert.equal(atEnd.state.status, 'ended');
});

test('BO4-7 进度：未知时长不 seek、负数与非数字明说 bad-position', () => {
    assert.equal(seekTo(base({ index: 1 }), 5).reason, 'duration-unknown');
    assert.equal(seekTo(base(), -1).reason, 'bad-position');
    assert.equal(seekTo(base(), 'abc').reason, 'bad-position');
});

test('BO4-8 倍速只认五档，其余明说 bad-speed', () => {
    const fast = setSpeed(base(), 1.5);
    assert.equal(fast.ok, true);
    assert.equal(fast.speed, 1.5);
    assert.equal(fast.state.speed, 1.5);
    assert.equal(setSpeed(base(), 0.9).reason, 'bad-speed');
    assert.equal(setSpeed(base(), 3).reason, 'bad-speed');
    assert.equal(setSpeed(base(), 'fast').reason, 'bad-speed');
});

test('BO4-9 播放/暂停/停止：没在播就不许暂停，播完再播从头开始', () => {
    assert.equal(pause(base()).reason, 'not-playing');
    const played = play(base());
    assert.equal(played.ok, true);
    assert.equal(played.state.status, 'playing');
    assert.equal(played.restarted, false);
    const paused = pause(played.state);
    assert.equal(paused.state.status, 'paused');
    const stopped = stop(paused.state);
    assert.equal(stopped.state.status, 'idle');
    assert.equal(stopped.state.position, 0);
    const ended = normalizePlayState(Object.assign({}, played.state, { position: 120, status: 'ended' }));
    const replay = play(ended);
    assert.equal(replay.restarted, true);
    assert.equal(replay.state.position, 0);
});

test('BO4-10 走表：只有 playing 会前进，倍速生效，到时停在总长上', () => {
    const played = play(base()).state;
    assert.equal(tick(played, 10).position, 10);
    const fast = play(setSpeed(base(), 1.5).state).state;
    assert.equal(tick(fast, 10).position, 15, '1.5 倍速走 10 秒该前进 15 秒');
    const ended = tick(played, 999);
    assert.equal(ended.reason, 'reached-end');
    assert.equal(ended.state.position, 120);
    assert.equal(ended.state.status, 'ended');
    assert.equal(tick(base(), 5).reason, 'not-playing');
    assert.equal(tick(played, 0).reason, 'bad-step');
    assert.equal(tick(played, -3).reason, 'bad-step');
});

test('BO4-11 切歌：回 0 秒、首尾环绕、正在播的继续播', () => {
    const played = play(base()).state;
    const next = stepTrack(played, 'next');
    assert.equal(next.index, 1);
    assert.equal(next.state.position, 0);
    assert.equal(next.state.status, 'playing');
    assert.equal(stepTrack(next.state, 'next').index, 0, '最后一首的下一首是第一首');
    assert.equal(stepTrack(base(), 'prev').index, 1, '第一首的上一首是最后一首');
    assert.equal(stepTrack(base(), 'prev').state.status, 'paused', '没在播的切歌是暂停态');
});

test('BO4-12 后台播放：切后台是否继续由状态说话', () => {
    const played = play(base()).state;
    const on = setBackground(played, true);
    assert.equal(on.keepsPlaying, true);
    assert.match(on.line, /后台继续/);
    const idle = setBackground(base(), true);
    assert.equal(idle.keepsPlaying, false);
    assert.match(idle.line, /后台待命/);
    assert.match(setBackground(played, false).line, /前台播放/);
});

test('BO4-13 缓存：装上记字节与时刻，重复装、字节未知、找不到都分开说', () => {
    const ok = cacheTrack(base(), 'a', 10);
    assert.equal(ok.ok, true);
    assert.equal(ok.receipt.kind, 'cache');
    assert.equal(ok.receipt.bytes, 1024);
    assert.equal(ok.receipt.cachedBytes, 1024);
    assert.equal(cacheTrack(ok.state, 'a').reason, 'already-cached');
    assert.equal(cacheTrack(base(), 'zzz').reason, 'not-found');
    const noBytes = createPlayState({ tracks: [{ id: 'x', title: 'X', duration: 1 }] });
    assert.equal(cacheTrack(noBytes, 'x').reason, 'bytes-unknown');
});

test('BO4-14 缓存：装不下就说 cache-full，不静默挤人', () => {
    const big = createPlayState({ tracks: [{ id: 'big', title: '大包', duration: 1, bytes: CACHE_LIMIT_BYTES * 2 }] });
    const res = cacheTrack(big, 'big');
    assert.equal(res.ok, false);
    assert.equal(res.reason, 'cache-full');
    assert.equal(cacheStats(res.state).cached, 0, '拒绝之后缓存里不许凭空多一首');
});

test('BO4-15 缓存：腾地方只清最久未用的那一首', () => {
    const two = cacheTrack(
        cacheTrack(createPlayState({ tracks: [
            { id: 'p', title: 'P', duration: 1, bytes: 10 },
            { id: 'q', title: 'Q', duration: 1, bytes: 20 }
        ] }), 'p', 100).state, 'q', 200);
    const out = evictCache(two.state);
    assert.equal(out.ok, true);
    assert.equal(out.removed, 'p');
    assert.equal(out.receipt.cachedBytes, 20);
    assert.equal(cacheStats(out.state).cached, 1);
    assert.equal(evictCache(base()).reason, 'nothing-to-evict');
});

test('BO4-16 缓存读数：字节合计、上限、已用满标记', () => {
    const two = cacheTrack(
        cacheTrack(createPlayState({ tracks: [
            { id: 'p', title: 'P', duration: 1, bytes: 10 },
            { id: 'q', title: 'Q', duration: 1, bytes: 20 }
        ] }), 'p', 100).state, 'q', 200);
    const stats = cacheStats(two.state);
    assert.equal(stats.cachedBytes, 30);
    assert.equal(stats.cached, 2);
    assert.equal(stats.total, 2);
    assert.equal(stats.full, false);
    assert.equal(stats.limit, CACHE_LIMIT_BYTES);
    assert.match(stats.line, /缓存：已缓存 2 \/ 2 首/);
});

test('BO4-17 通知栏：按钮可用性由状态算，单曲不给上一首下一首', () => {
    const idle = transportOf(base());
    assert.equal(idle.rows.find((r) => r.action === 'play').enabled, true);
    assert.equal(idle.rows.find((r) => r.action === 'pause').enabled, false);
    assert.equal(idle.rows.find((r) => r.action === 'stop').enabled, false);
    assert.match(idle.line, /通知栏可用/);
    const playing = transportOf(play(base()).state);
    assert.equal(playing.rows.find((r) => r.action === 'play').enabled, false);
    assert.equal(playing.rows.find((r) => r.action === 'pause').enabled, true);
    assert.equal(playing.rows.find((r) => r.action === 'stop').enabled, true);
    const paused = transportOf(pause(play(base()).state).state);
    assert.equal(paused.rows.find((r) => r.action === 'resume').enabled, true);
    const single = transportOf(createPlayState({ tracks: [{ id: 's', title: '单曲', duration: 30 }] }));
    assert.equal(single.rows.find((r) => r.action === 'next').enabled, false);
    assert.equal(single.rows.find((r) => r.action === 'prev').enabled, false);
});

test('BO4-18 通知栏动作走同一条状态机，认不出的动作明说', () => {
    assert.equal(applyTransport(base(), 'nope').reason, 'unknown-action');
    const played = applyTransport(base(), 'play');
    assert.equal(played.state.status, 'playing');
    const paused = applyTransport(played.state, 'pause');
    assert.equal(paused.state.status, 'paused');
    assert.equal(applyTransport(paused.state, 'resume').reason, 'nothing-to-resume', '停在 0 秒等于还没开始，不算续播');
    assert.equal(applyTransport(base(), 'next').index, 1);
    assert.equal(applyTransport(applyTransport(base(), 'play').state, 'stop').state.status, 'idle');
    assert.equal(applyTransport(play(base()).state, 'resume').reason, 'already-playing');
});

test('BO4-19 断点续播：说得清停在哪一首的第几秒，0 秒是没开始', () => {
    assert.equal(resumePointOf(base()).reason, 'not-started');
    assert.equal(resumePointOf(base()).label, '这首还没开始听');
    const paused = pause(tick(play(base()).state, 10).state).state;
    const point = resumePointOf(paused);
    assert.equal(point.ok, true);
    assert.equal(point.trackId, 'a');
    assert.equal(point.position, 10);
    assert.equal(point.label, '上次停在 0:10 · A面');
    const ended = tick(play(base()).state, 999).state;
    assert.equal(resumePointOf(ended).reason, 'ended');
    assert.match(resumePointOf(ended).label, /已播完，续播会从头放/);
});

test('BO4-20 续播：接着放 / 从头放 / 没得续 / 正在放 四种答法分开', () => {
    const paused = pause(tick(play(base()).state, 10).state).state;
    const resumed = resumeFrom(paused);
    assert.equal(resumed.reason, 'resumed');
    assert.equal(resumed.state.status, 'playing');
    assert.equal(resumed.state.position, 10);
    assert.equal(resumeFrom(base()).reason, 'nothing-to-resume');
    assert.equal(resumeFrom(play(base()).state).reason, 'already-playing');
    const restarted = resumeFrom(tick(play(base()).state, 999).state);
    assert.equal(restarted.reason, 'restarted');
    assert.equal(restarted.state.position, 0);
});

test('BO4-21 存档读档：能复原，坏档不回一个看起来正常的播放器', () => {
    const paused = pause(tick(play(base()).state, 10).state).state;
    const text = serializePlayback(paused);
    const back = restorePlayback(text);
    assert.equal(back.ok, true);
    assert.equal(back.state.position, 10);
    assert.equal(back.state.status, 'paused');
    assert.equal(back.state.tracks.length, 2);
    assert.equal(restorePlayback('{').reason, 'bad-json');
    assert.equal(restorePlayback('').reason, 'empty');
    assert.equal(restorePlayback('null').reason, 'bad-json');
    assert.equal(restorePlayback(JSON.stringify({ version: 99, tracks: [] })).reason, 'version-mismatch');
});

test('BO4-22 归一：脏状态收口，重复 id 与无标题丢弃', () => {
    const dirty = normalizePlayState({
        tracks: [
            { id: 'a', title: 'A面', duration: 120, bytes: 10 },
            { id: 'a', title: '重复', duration: 10 },
            { id: 'no-title', duration: 5 },
            { title: '没有 id', duration: 5 }
        ],
        index: 9,
        position: 999,
        status: 'weird',
        speed: 0.9,
        background: 'yes'
    });
    assert.equal(dirty.tracks.length, 1, '同 id 留第一条，无标题的丢掉');
    assert.equal(dirty.index, 0, '越界索引夹回列表内');
    assert.equal(dirty.position, 120, '超过总长夹到总长');
    assert.equal(dirty.status, 'idle', '认不出的状态回 idle');
    assert.equal(dirty.speed, 1, '认不出的倍速回 1');
    assert.equal(dirty.background, false, '字符串 yes 不算 true');
    const negative = normalizePlayState({ tracks: tracks(), position: -3 });
    assert.equal(negative.position, 0);
    const noDuration = normalizePlayState({ tracks: [{ id: 'n', title: 'N', duration: 0 }] });
    assert.equal(noDuration.tracks[0].duration, null, '0 秒时长按读不到处理');
});

test('BO4-23 声音页真接线：构造期自检、预演按钮推播放账、页面摆出播放段', () => {
    const face = readFileSync(FACE, 'utf8');
    assert.match(face, /export function playbackSelfCheck/, '面必须自带自检');
    assert.match(face, /export function applyTransport/, '面必须导出通知栏动作');
    const page = readFileSync(PAGE, 'utf8');
    assert.match(page, /from '\.\.\/audio\/playback-face\.js'/, '声音页必须真的 import 播放面');
    assert.match(page, /this\.playbackSurface = playbackSelfCheck\(\)/, '构造期跑一次面自检');
    assert.match(page, /_playbackHtml\(prev\)/, 'render 模板里必须真的摆出播放段');
    assert.match(page, /applyTransport\(normalizePlayState\(patch\), act\)/, '预演按钮必须走播放面状态机');
    assert.match(page, /data-playback-status=/, '播放段要给诊断留可读状态位');
});