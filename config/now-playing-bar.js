/* ========================================================
 * config/now-playing-bar.js — [P4-10] 音乐常驻播放条（纯判据）
 * --------------------------------------------------------
 * 【这一刀治的是什么（有真实实现现场）】
 *   `apps/music/music-view.js` 里音乐有**两个**全局浮层：
 *     · `renderFloatingWidget()` —— 40px 的圆形浮标（`music-floating-btn`），可拖动；
 *     · `_openPanel()` —— 点浮标才展开的完整播放面板。
 *   两者都挂在 `_getFloatingContainer()`（documentElement 上的安全舱），确实跨 App 常驻。
 *   但**离开音乐 App 之后，用户看得见的只有一个圆点**：不知道在放什么歌、
 *   不能暂停、不能切下一首 —— 必须点开面板（占大半屏）才能做最小的操作。
 *
 * 【本模块做什么（只做展示判据，不碰播放器）】
 *   把「当前读数」判成一条 mini 播放条该显示什么：
 *     · `state`：`no-source`（播放入口没接上）/ `no-track`（有入口但没歌）/
 *               `ready`（有歌 ⇒ 该常驻）；前两态 `visible === false`；
 *     · `title` / `artist`：缺失不写空串（歌名缺 ⇒ 「未具名曲目」，歌手缺 ⇒ 不留破折号）；
 *     · `progress`：只有 `currentTime` 与 `duration` **都可判且 duration > 0** 才给比例，
 *       否则 `null`（不画一条假的 0% 进度，也不报 `0:00 / 0:00`）；
 *     · `timeText`：两个都可判才写 `1:23 / 3:45`；只有已播可判就只写 `1:23`；
 *     · `buttons`：`play|pause` + `next`（条上只放最小操作集，其余留给面板）。
 *
 * 【纪律（与 P4-5…P4-9 同一套）】
 *   · **缺失不填 0**：时长读不到 ⇒ 进度是 `null`（不写 0%）；播放态只认 `isPlaying === true`。
 *   · **三态不同形**：「入口没接上」「有入口没歌」「有歌」三句话互不相同 ——
 *     把「没接上」说成「没在放歌」会让用户以为播放器坏了。
 *   · **不编时间**：负数 / 非数 / NaN 的秒数一律不写（不 clamp 成 0:00 冒充）。
 *   · **不读时钟、不写盘、不碰 DOM**：本模块只吃调用方递来的读数。
 *
 * 【形态】纯函数、零依赖（只借数值门），不读 DOM、不写盘、不读时钟。
 * ======================================================== */

'use strict';

import { numOrNull } from './num-gate.js';

/** 显示上限（只影响显示）。 */
export const NOW_PLAYING_LIMITS = Object.freeze({
    titleChars: 18,
    artistChars: 12
});

function isObj(v) {
    return !!v && typeof v === 'object' && !Array.isArray(v);
}

function clip(v, max) {
    const s = String(v === null || v === undefined ? '' : v).replace(/\s+/g, ' ').trim();
    return s.length > max ? s.slice(0, max) + '…' : s;
}

/** 给了 0 抬到 floor（而不是回退默认）。 */
function limitOf(v, fallback, floor) {
    const n = numOrNull(v);
    if (n === null) return fallback;
    const i = Math.floor(n);
    return i < floor ? floor : i;
}

/** 秒 → `m:ss`；判不了或负数返回空串（**不** clamp 成 0:00 冒充）。 */
function clockOf(sec) {
    const s = numOrNull(sec);
    if (s === null || s < 0) return '';
    const total = Math.floor(s);
    const m = Math.floor(total / 60);
    const r = total % 60;
    return m + ':' + (r < 10 ? '0' + r : String(r));
}

/**
 * 常驻播放条的读数。
 *
 * @param {{hasSource?:boolean, track?:{name?:string,artist?:string}|null,
 *          isPlaying?:boolean, currentTime?:number|null, duration?:number|null}} input
 * @param {{titleChars?:number, artistChars?:number}} [opts]
 * @returns {{
 *   state:'no-source'|'no-track'|'ready', visible:boolean, isPlaying:boolean,
 *   title:string, artist:string, progress:number|null, timeText:string,
 *   buttons:string[], line:string
 * }}
 */
export function nowPlayingBar(input, opts = {}) {
    const o = isObj(opts) ? opts : {};
    const titleChars = limitOf(o.titleChars, NOW_PLAYING_LIMITS.titleChars, 1);
    const artistChars = limitOf(o.artistChars, NOW_PLAYING_LIMITS.artistChars, 1);
    const out = {
        state: 'no-source', visible: false, isPlaying: false,
        title: '', artist: '', progress: null, timeText: '',
        buttons: [], line: ''
    };
    const i = isObj(input) ? input : {};
    // ① 播放入口都没接上：与「有入口但没歌」不同形
    if (i.hasSource !== true) return out;

    const track = isObj(i.track) ? i.track : null;
    const name = clip(track && track.name, titleChars);
    const artist = clip(track && track.artist, artistChars);
    // ② 有入口但拿不到曲目（歌名与歌手都空）⇒ 不放条
    if (!name && !artist) { out.state = 'no-track'; return out; }

    out.state = 'ready';
    out.visible = true;
    out.isPlaying = i.isPlaying === true;
    out.title = name || '未具名曲目';
    out.artist = artist;

    const cur = numOrNull(i.currentTime);
    const dur = numOrNull(i.duration);
    const curText = clockOf(cur);
    const durText = clockOf(dur);
    if (curText && durText && dur > 0) {
        const r = cur / dur;
        out.progress = r < 0 ? 0 : (r > 1 ? 1 : r);
        out.timeText = curText + ' / ' + durText;
    } else if (curText) {
        // 有已播、没总时长 ⇒ 只报已播，不写「/ 0:00」
        out.timeText = curText;
    }

    out.buttons = [out.isPlaying ? 'pause' : 'play', 'next'];
    out.line = '♪ ' + out.title + (out.artist ? ' — ' + out.artist : '')
        + (out.isPlaying ? ' · 正在播放' : ' · 已暂停');
    return out;
}

/**
 * 一行总述（供视图 / host 诊断）。三态各说各的话。
 * @param {object} input
 * @param {object} [opts]
 */
export function nowPlayingBarLine(input, opts = {}) {
    try {
        const v = nowPlayingBar(input, opts);
        if (v.state === 'no-source') return '播放条：音乐数据没接上（不是没有歌）';
        if (v.state === 'no-track') return '播放条：当前没有曲目（不放条）';
        const bits = [v.line];
        if (v.timeText) bits.push(v.timeText);
        if (v.progress === null) bits.push('进度不可判');
        return bits.join(' · ');
    } catch (_e) { return '播放条：读数失败（已降级）'; }
}