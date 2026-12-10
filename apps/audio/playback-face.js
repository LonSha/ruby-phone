/* ============================================================
 * apps/audio/playback-face.js — R28-BO4「音频播放可玩面」纯状态面
 * ------------------------------------------------------------
 * 【治的欠债】audio 目录 570 行里没有一个播放器账：没有列表进度、没有后台继续、
 *   没有缓存占用、没有通知栏按钮、没有断点续播。录音与合成器各自能出声，
 *   但「上一次停在哪、这首歌多长、通知栏按下去会怎样」全无人回答。
 *
 * 【六件事】列表 / 进度 / 后台播 / 缓存 / 通知控制 / 断点续播。纯函数：
 *   吃旧状态回新状态 + 可读回执，不碰 DOM、不写 storage、不取墙钟（时间由调用方给）。
 *
 * 【六条纪律】
 *   1. 时长读不到就是未知，进度条不许画成 0%（那是「刚开始」不是「不知道」）。
 *   2. 未知时长不许 seek —— 没有总长就无从夹取，猜一个等于把用户的拖动吃掉。
 *   3. 只有 playing 会随时钟前进；暂停/停止/播完再 tick 一律 not-playing，不偷偷走表。
 *   4. 缓存装不下就说 cache-full，不静默挤掉别人的歌；要腾地方只能显式 evict，且只清最久未用的。
 *   5. 通知栏按钮的可用性由状态算：没在播就不给「暂停」，只有一首就不给「下一首」。
 *   6. 断点续播要能说出「停在几分几秒」：位置为 0 是「还没开始」，不是「续播到 0」。
 * ============================================================ */
'use strict';
import { numOrNull } from '../../config/num-gate.js';

export const PLAYBACK_VERSION = 1;
export const PLAY_STATES = Object.freeze(['idle', 'playing', 'paused', 'ended']);
export const SPEEDS = Object.freeze([0.75, 1, 1.25, 1.5, 2]);
/** 缓存上限 64MB：装不下就报 cache-full，不静默挤人。 */
export const CACHE_LIMIT_BYTES = 64 * 1024 * 1024;
/** 通知栏可下发的动作闭集。 */
export const TRANSPORT_ACTIONS = Object.freeze(['play', 'pause', 'resume', 'next', 'prev', 'stop']);

const STATE_LABEL = Object.freeze({
    idle: '未开始',
    playing: '播放中',
    paused: '已暂停',
    ended: '已播完'
});

function str(v) { return String(v == null ? '' : v).trim(); }
function clamp(n, lo, hi) { return Math.min(hi, Math.max(lo, n)); }
function intOr(v, fallback) {
    const n = numOrNull(v);
    return n == null ? fallback : Math.trunc(n);
}
/** 秒数读数：不足一分钟写 m:ss，够一分钟写 m:ss，未知写「?」。 */
function clockOf(seconds) {
    const n = numOrNull(seconds);
    if (n == null || n < 0) return '?';
    const total = Math.round(n);
    const m = Math.floor(total / 60);
    const s = total % 60;
    return String(m) + ':' + String(s).padStart(2, '0');
}
/** 一首歌归一：没 id / 没标题不算歌；时长读不到是 null（不补 0），字节读不到是 null。 */
function normalizeTrack(raw) {
    const o = (raw && typeof raw === 'object') ? raw : null;
    if (!o) return null;
    const id = str(o.id);
    const title = str(o.title);
    if (!id || !title) return null;
    const duration = numOrNull(o.duration);
    const bytes = numOrNull(o.bytes);
    return {
        id,
        title,
        duration: (duration != null && duration > 0) ? duration : null,
        bytes: (bytes != null && bytes >= 0) ? bytes : null,
        cached: o.cached === true,
        lastUsed: numOrNull(o.lastUsed)
    };
}
export function createPlayState(spec) {
    const o = (spec && typeof spec === 'object') ? spec : {};
    const tracks = [];
    const seen = new Set();
    for (const raw of (Array.isArray(o.tracks) ? o.tracks : [])) {
        const t = normalizeTrack(raw);
        if (!t || seen.has(t.id)) continue;
        seen.add(t.id);
        tracks.push(t);
    }
    return {
        version: PLAYBACK_VERSION,
        tracks,
        index: tracks.length ? 0 : -1,
        position: 0,
        status: 'idle',
        speed: 1,
        background: false
    };
}
export function normalizePlayState(raw) {
    const o = (raw && typeof raw === 'object') ? raw : {};
    const base = createPlayState({ tracks: o.tracks });
    if (base.tracks.length) {
        base.index = clamp(intOr(o.index, 0), 0, base.tracks.length - 1);
    }
    const cur = base.index >= 0 ? base.tracks[base.index] : null;
    const duration = cur ? cur.duration : null;
    let position = numOrNull(o.position);
    if (position == null || position < 0) position = 0;
    if (duration != null && position > duration) position = duration;
    base.position = position;
    const status = str(o.status);
    base.status = PLAY_STATES.indexOf(status) >= 0 ? status : 'idle';
    const speed = numOrNull(o.speed);
    base.speed = SPEEDS.indexOf(speed) >= 0 ? speed : 1;
    base.background = o.background === true;
    return base;
}
/** 当前曲目：没有歌就明说空队列，不给一个假曲目。 */
export function trackOf(stateIn) {
    const state = normalizePlayState(stateIn);
    if (state.index < 0) return { ok: false, reason: 'empty-queue', track: null };
    return { ok: true, reason: 'ok', track: state.tracks[state.index] };
}
/** 1) 列表：每首一行，时长未知与已缓存分开标，不在播的也算在列表里。 */
export function listRows(stateIn) {
    const state = normalizePlayState(stateIn);
    const rows = state.tracks.map((t, i) => ({
        index: i,
        id: t.id,
        title: t.title,
        duration: t.duration,
        durationKnown: t.duration != null,
        cached: t.cached,
        current: i === state.index
    }));
    const cached = rows.filter((r) => r.cached).length;
    const unknown = rows.filter((r) => !r.durationKnown).length;
    return {
        rows,
        count: rows.length,
        cached,
        durationUnknown: unknown,
        line: rows.length
            ? ('播放列表：' + String(rows.length) + ' 首 · 已缓存 ' + String(cached) + ' 首 · 时长未知 ' + String(unknown) + ' 首')
            : '播放列表空着'
    };
}
/** 2) 进度：位置/总长/比例；总长未知时比例是 null，不画成 0%。 */
export function progressOf(stateIn) {
    const state = normalizePlayState(stateIn);
    if (state.index < 0) {
        return {
            ok: false, reason: 'empty-queue', title: '', position: 0, duration: null,
            ratio: null, status: state.status, label: '没有在播的曲目'
        };
    }
    const cur = state.tracks[state.index];
    const duration = cur.duration;
    const ratio = duration == null ? null : clamp(state.position / duration, 0, 1);
    return {
        ok: true,
        reason: 'ok',
        title: cur.title,
        position: state.position,
        duration,
        ratio,
        status: state.status,
        label: clockOf(state.position) + (duration == null ? ' / 时长未知' : ' / ' + clockOf(duration))
    };
}
/** 2) 进度：拖动到某一秒。未知时长不猜，超出总长夹到总长（播完就转 ended）。 */
export function seekTo(stateIn, seconds) {
    const state = normalizePlayState(stateIn);
    if (state.index < 0) return { ok: false, reason: 'empty-queue', state };
    const target = numOrNull(seconds);
    if (target == null || target < 0) return { ok: false, reason: 'bad-position', state };
    const duration = state.tracks[state.index].duration;
    if (duration == null) return { ok: false, reason: 'duration-unknown', state };
    const position = clamp(target, 0, duration);
    const status = (position >= duration && state.status === 'playing') ? 'ended' : state.status;
    return { ok: true, reason: 'ok', state: Object.assign({}, state, { position, status }), position };
}
export function setSpeed(stateIn, value) {
    const state = normalizePlayState(stateIn);
    const v = numOrNull(value);
    if (SPEEDS.indexOf(v) < 0) return { ok: false, reason: 'bad-speed', state, speed: state.speed };
    return { ok: true, reason: 'ok', state: Object.assign({}, state, { speed: v }), speed: v };
}
export function play(stateIn) {
    const state = normalizePlayState(stateIn);
    if (state.index < 0) return { ok: false, reason: 'empty-queue', state };
    const restarted = state.status === 'ended';
    return {
        ok: true, reason: 'ok', restarted,
        state: Object.assign({}, state, { position: restarted ? 0 : state.position, status: 'playing' })
    };
}
export function pause(stateIn) {
    const state = normalizePlayState(stateIn);
    if (state.status !== 'playing') return { ok: false, reason: 'not-playing', state };
    return { ok: true, reason: 'ok', state: Object.assign({}, state, { status: 'paused' }) };
}
export function stop(stateIn) {
    const state = normalizePlayState(stateIn);
    return { ok: true, reason: 'ok', state: Object.assign({}, state, { position: 0, status: 'idle' }) };
}
/** 3) 播放推进：只有 playing 走表；到时转 ended 并停在总长上（不越界）。 */
export function tick(stateIn, seconds) {
    const state = normalizePlayState(stateIn);
    if (state.status !== 'playing') return { ok: false, reason: 'not-playing', state, position: state.position };
    const step = numOrNull(seconds);
    if (step == null || step <= 0) return { ok: false, reason: 'bad-step', state, position: state.position };
    const duration = state.tracks[state.index].duration;
    const advanced = state.position + step * state.speed;
    if (duration != null && advanced >= duration) {
        return {
            ok: true, reason: 'reached-end', position: duration,
            state: Object.assign({}, state, { position: duration, status: 'ended' })
        };
    }
    return {
        ok: true, reason: 'ok', position: advanced,
        state: Object.assign({}, state, { position: advanced })
    };
}
/** 1) 列表：切歌。一首也切不了就说 empty-queue；切歌回 0 秒，正在播的继续播。 */
export function stepTrack(stateIn, direction) {
    const state = normalizePlayState(stateIn);
    if (state.tracks.length === 0) return { ok: false, reason: 'empty-queue', state };
    const delta = direction === 'prev' ? -1 : 1;
    const index = (state.index + delta + state.tracks.length) % state.tracks.length;
    return {
        ok: true, reason: 'ok', index,
        state: Object.assign({}, state, {
            index,
            position: 0,
            status: state.status === 'playing' ? 'playing' : 'paused'
        })
    };
}
/** 3) 后台播放：切后台时是否继续由状态说话，不假设「切后台就停」。 */
export function setBackground(stateIn, on) {
    const state = normalizePlayState(stateIn);
    const background = on === true;
    const next = Object.assign({}, state, { background });
    return {
        ok: true, reason: 'ok', state: next,
        keepsPlaying: background && state.status === 'playing',
        line: background
            ? (state.status === 'playing' ? '后台继续：切走也接着放' : '后台待命：切走时没有在播的曲目')
            : '前台播放：切后台按系统策略可能被停'
    };
}
/** 4) 缓存：装上就记字节与使用时刻；装不下说 cache-full，不许静默挤人。 */
export function cacheTrack(stateIn, trackId, at) {
    const state = normalizePlayState(stateIn);
    const id = str(trackId);
    const idx = state.tracks.findIndex((t) => t.id === id);
    if (idx < 0) return { ok: false, reason: 'not-found', state };
    const track = state.tracks[idx];
    if (track.cached) return { ok: false, reason: 'already-cached', state };
    if (track.bytes == null) return { ok: false, reason: 'bytes-unknown', state };
    const used = cacheStats(state).cachedBytes;
    if (used + track.bytes > CACHE_LIMIT_BYTES) return { ok: false, reason: 'cache-full', state };
    const tracks = state.tracks.map((t, i) => (i === idx
        ? Object.assign({}, t, { cached: true, lastUsed: numOrNull(at) })
        : t));
    const next = Object.assign({}, state, { tracks });
    return {
        ok: true, reason: 'ok',
        state: next,
        receipt: { kind: 'cache', trackId: id, bytes: track.bytes, cachedBytes: used + track.bytes }
    };
}
/** 4) 缓存：只清最久未用的那一首（lastUsed 读不到算最久）。 */
export function evictCache(stateIn) {
    const state = normalizePlayState(stateIn);
    const cached = state.tracks
        .map((t, i) => ({ t, i }))
        .filter((x) => x.t.cached);
    if (!cached.length) return { ok: false, reason: 'nothing-to-evict', state };
    cached.sort((a, b) => {
        const av = a.t.lastUsed == null ? -Infinity : a.t.lastUsed;
        const bv = b.t.lastUsed == null ? -Infinity : b.t.lastUsed;
        return av === bv ? a.i - b.i : av - bv;
    });
    const victim = cached[0];
    const tracks = state.tracks.map((t, i) => (i === victim.i
        ? Object.assign({}, t, { cached: false, lastUsed: null })
        : t));
    const next = Object.assign({}, state, { tracks });
    return {
        ok: true, reason: 'ok', removed: victim.t.id,
        state: next,
        receipt: { kind: 'evict', trackId: victim.t.id, bytes: victim.t.bytes, cachedBytes: cacheStats(next).cachedBytes }
    };
}
/** 4) 缓存读数：已用/上限/已缓存首数；字节读不到的歌不算进去。 */
export function cacheStats(stateIn) {
    const state = normalizePlayState(stateIn);
    const cachedTracks = state.tracks.filter((t) => t.cached);
    const cachedBytes = cachedTracks.reduce((sum, t) => sum + (t.bytes == null ? 0 : t.bytes), 0);
    return {
        cached: cachedTracks.length,
        total: state.tracks.length,
        cachedBytes,
        limit: CACHE_LIMIT_BYTES,
        full: cachedBytes >= CACHE_LIMIT_BYTES,
        line: '缓存：已缓存 ' + String(cachedTracks.length) + ' / ' + String(state.tracks.length)
            + ' 首 · ' + (cachedBytes / (1024 * 1024)).toFixed(1) + 'MB / '
            + (CACHE_LIMIT_BYTES / (1024 * 1024)).toFixed(0) + 'MB'
    };
}
/** 5) 通知控制：按钮可用性由状态算，不给按不动的按钮，也不藏该有的按钮。 */
export function transportOf(stateIn) {
    const state = normalizePlayState(stateIn);
    const rows = TRANSPORT_ACTIONS.map((action) => {
        let enabled = false;
        if (action === 'play') enabled = state.index >= 0 && state.status !== 'playing';
        if (action === 'pause') enabled = state.status === 'playing';
        if (action === 'resume') enabled = state.status === 'paused';
        if (action === 'next' || action === 'prev') enabled = state.tracks.length > 1;
        if (action === 'stop') enabled = state.status !== 'idle';
        return { action, enabled };
    });
    const on = rows.filter((r) => r.enabled).map((r) => r.action);
    return {
        rows,
        enabled: on,
        line: on.length ? ('通知栏可用：' + on.join(' / ')) : '通知栏：没有可下发的动作'
    };
}
/** 5) 通知控制：按下按钮就走同一条状态机；认不出的动作明说 unknown-action。 */
export function applyTransport(stateIn, action) {
    const a = str(action);
    if (TRANSPORT_ACTIONS.indexOf(a) < 0) return { ok: false, reason: 'unknown-action', state: normalizePlayState(stateIn) };
    if (a === 'play') return play(stateIn);
    if (a === 'pause') return pause(stateIn);
    if (a === 'resume') return resumeFrom(stateIn);
    if (a === 'next') return stepTrack(stateIn, 'next');
    if (a === 'prev') return stepTrack(stateIn, 'prev');
    return stop(stateIn);
}
/** 6) 断点续播：说出停在哪一首的第几秒；0 秒是「还没开始」，不是「续播到 0」。 */
export function resumePointOf(stateIn) {
    const state = normalizePlayState(stateIn);
    if (state.index < 0) {
        return { ok: false, reason: 'empty-queue', trackId: '', position: 0, label: '没有可续播的曲目' };
    }
    const cur = state.tracks[state.index];
    if (state.position <= 0) {
        return { ok: false, reason: 'not-started', trackId: cur.id, position: 0, label: '这首还没开始听' };
    }
    return {
        ok: true,
        reason: state.status === 'ended' ? 'ended' : 'ok',
        trackId: cur.id,
        position: state.position,
        label: '上次停在 ' + clockOf(state.position) + ' · ' + cur.title
            + (state.status === 'ended' ? '（已播完，续播会从头放）' : '')
    };
}
/** 6) 断点续播：接着放。播完的从头开始，没停过的说 nothing-to-resume。 */
export function resumeFrom(stateIn) {
    const state = normalizePlayState(stateIn);
    if (state.index < 0) return { ok: false, reason: 'empty-queue', state };
    if (state.status === 'playing') return { ok: false, reason: 'already-playing', state };
    if (state.status === 'ended') {
        return { ok: true, reason: 'restarted', state: Object.assign({}, state, { position: 0, status: 'playing' }) };
    }
    if (state.position <= 0) return { ok: false, reason: 'nothing-to-resume', state };
    return { ok: true, reason: 'resumed', state: Object.assign({}, state, { status: 'playing' }) };
}
/** 存档：只写能复原播放所需的最小字段。 */
export function serializePlayback(stateIn) {
    const state = normalizePlayState(stateIn);
    return JSON.stringify({
        version: PLAYBACK_VERSION,
        tracks: state.tracks,
        index: state.index,
        position: state.position,
        status: state.status,
        speed: state.speed,
        background: state.background
    });
}
/** 读档：坏 JSON / 认不出的版本都明说，不回一个看起来正常的空播放器。 */
export function restorePlayback(text) {
    const raw = str(text);
    if (!raw) return { ok: false, reason: 'empty', state: createPlayState() };
    let parsed = null;
    try {
        parsed = JSON.parse(raw);
    } catch (_e) {
        return { ok: false, reason: 'bad-json', state: createPlayState() };
    }
    if (!parsed || typeof parsed !== 'object') return { ok: false, reason: 'bad-json', state: createPlayState() };
    const version = numOrNull(parsed.version);
    if (version != null && version !== PLAYBACK_VERSION) {
        return { ok: false, reason: 'version-mismatch', state: createPlayState() };
    }
    return { ok: true, reason: 'ok', state: normalizePlayState(parsed) };
}
/** 一行总读数（页面眉与导出共用）。 */
export function playbackLine(stateIn) {
    const state = normalizePlayState(stateIn);
    const progress = progressOf(state);
    const cache = cacheStats(state);
    return '播放：' + STATE_LABEL[state.status]
        + ' · ' + (progress.ok ? progress.title + ' ' + progress.label : '没有曲目')
        + ' · ' + String(state.speed) + 'x'
        + (state.background ? ' · 后台继续' : '')
        + ' · 缓存 ' + String(cache.cached) + '/' + String(cache.total) + ' 首';
}
/** 自检：六件事的最小闭环 + 六条纪律。 */
export function playbackSelfCheck() {
    const problems = [];
    if (PLAY_STATES.length !== 4) problems.push('play-states');
    const tracks = [
        { id: 'a', title: 'A面', duration: 120, bytes: 1024 },
        { id: 'b', title: 'B面', duration: null, bytes: 2048 }
    ];
    const base = createPlayState({ tracks });
    const list = listRows(base);
    if (list.count !== 2 || list.cached !== 0 || list.durationUnknown !== 1) problems.push('list-counts');
    if (progressOf(base).ratio !== 0) problems.push('progress-zero');
    const unknown = Object.assign({}, base, { index: 1 });
    if (progressOf(unknown).ratio !== null) problems.push('progress-unknown-ratio');
    if (seekTo(unknown, 5).reason !== 'duration-unknown') problems.push('seek-duration-unknown');
    const seeked = seekTo(base, 999);
    if (seeked.position !== 120) problems.push('seek-clamp');
    if (setSpeed(base, 0.9).reason !== 'bad-speed') problems.push('bad-speed');
    if (play(createPlayState()).reason !== 'empty-queue') problems.push('play-empty');
    if (tick(base, 5).reason !== 'not-playing') problems.push('tick-not-playing');
    const playing = play(base).state;
    const ended = tick(playing, 130);
    if (ended.reason !== 'reached-end' || ended.state.position !== 120 || ended.state.status !== 'ended') problems.push('tick-end');
    if (play(ended.state).restarted !== true) problems.push('replay-restart');
    if (stepTrack(base, 'prev').index !== 1) problems.push('step-wrap');
    if (setBackground(playing, true).keepsPlaying !== true) problems.push('background-keeps');
    if (cacheTrack(base, 'zzz').reason !== 'not-found') problems.push('cache-not-found');
    if (cacheTrack(createPlayState({ tracks: [{ id: 'x', title: 'X', duration: 1 }] }), 'x').reason !== 'bytes-unknown') problems.push('cache-bytes-unknown');
    const cached = cacheTrack(base, 'a', 10);
    if (!cached.ok || cached.receipt.cachedBytes !== 1024) problems.push('cache-ok');
    if (cacheTrack(cached.state, 'a').reason !== 'already-cached') problems.push('cache-dup');
    const tooBig = createPlayState({ tracks: [{ id: 'big', title: '大包', duration: 1, bytes: CACHE_LIMIT_BYTES * 2 }] });
    if (cacheTrack(tooBig, 'big').reason !== 'cache-full') problems.push('cache-full');
    const two = cacheTrack(cacheTrack(createPlayState({ tracks: [
        { id: 'p', title: 'P', duration: 1, bytes: 10 },
        { id: 'q', title: 'Q', duration: 1, bytes: 20 }
    ] }), 'p', 100).state, 'q', 200);
    const evicted = evictCache(two.state);
    if (!evicted.ok || evicted.removed !== 'p') problems.push('evict-lru');
    if (evictCache(base).reason !== 'nothing-to-evict') problems.push('evict-empty');
    if (cacheStats(two.state).cachedBytes !== 30) problems.push('cache-stats');
    const idleRows = transportOf(base);
    if (idleRows.rows.find((r) => r.action === 'pause').enabled !== false) problems.push('transport-pause');
    const playRows = transportOf(playing);
    if (playRows.rows.find((r) => r.action === 'pause').enabled !== true) problems.push('transport-pause-on');
    if (applyTransport(base, 'nope').reason !== 'unknown-action') problems.push('transport-unknown');
    if (applyTransport(playing, 'pause').ok !== true) problems.push('transport-pause-apply');
    if (resumePointOf(base).reason !== 'not-started') problems.push('resume-not-started');
    const paused = pause(tick(playing, 10).state);
    if (resumePointOf(paused.state).position !== 10) problems.push('resume-point');
    if (resumeFrom(paused.state).reason !== 'resumed') problems.push('resume-from');
    if (resumeFrom(playing).reason !== 'already-playing') problems.push('resume-already');
    if (resumeFrom(ended.state).reason !== 'restarted') problems.push('resume-restarted');
    const text = serializePlayback(paused.state);
    const restored = restorePlayback(text);
    if (!restored.ok || restored.state.position !== 10 || restored.state.tracks.length !== 2) problems.push('restore-roundtrip');
    if (restorePlayback('{').reason !== 'bad-json') problems.push('restore-bad-json');
    if (restorePlayback('').reason !== 'empty') problems.push('restore-empty');
    if (restorePlayback(JSON.stringify({ version: 99, tracks: [] })).reason !== 'version-mismatch') problems.push('restore-version');
    const dirty = normalizePlayState({ tracks, index: 9, position: -3, status: 'weird', speed: 0.9, background: 'yes' });
    if (dirty.index !== 1) problems.push('normalize-index');
    if (dirty.position !== 0) problems.push('normalize-position');
    if (dirty.status !== 'idle' || dirty.speed !== 1 || dirty.background !== false) problems.push('normalize-open');
    if (!/播放：/.test(playbackLine(playing))) problems.push('line');
    return { ok: problems.length === 0, problems, line: playbackLine(playing) };
}