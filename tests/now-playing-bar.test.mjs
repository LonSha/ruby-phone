/* tests/now-playing-bar.test.mjs — [P4-10] 音乐常驻播放条判据
 *
 * 现场：音乐有全局圆浮标与点开才出现的完整面板，但离开音乐 App 后
 * 「在放什么歌 / 暂停 / 下一首」全看不见 —— 只有一个圆点。
 * 测试盯四件事：
 *   ① 三态不同形：入口没接上 / 有入口没歌 / 有歌；
 *   ② 缺失不填 0：时长读不到 ⇒ 进度是 null（不画 0%、不报 0:00 / 0:00）；
 *   ③ 不编时间：负数/非数/NaN 秒数不写；歌名缺 ⇒ 明确占位，不留空；
 *   ④ 条真的挂在全局安全舱里，且随浮层一起收干净。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { nowPlayingBar, nowPlayingBarLine, NOW_PLAYING_LIMITS } from '../config/now-playing-bar.js';

const REPO = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');

const input = (o) => Object.assign({
    hasSource: true,
    track: { name: '海边的卡夫卡', artist: '某人' },
    isPlaying: true,
    currentTime: 83,
    duration: 225
}, o);

/* ---------- A1：三态 ---------- */

test('A1 入口没接上 / 有入口没歌 / 有歌 三态不同形', () => {
    const noSource = nowPlayingBar({ hasSource: false });
    assert.equal(noSource.state, 'no-source');
    assert.equal(noSource.visible, false);
    assert.match(nowPlayingBarLine({ hasSource: false }), /音乐数据没接上/);

    for (const bad of [null, undefined, 0, 'x', []]) {
        assert.equal(nowPlayingBar(bad).state, 'no-source');
    }

    const noTrack = nowPlayingBar({ hasSource: true, track: null });
    assert.equal(noTrack.state, 'no-track');
    assert.equal(noTrack.visible, false);
    assert.match(nowPlayingBarLine({ hasSource: true, track: null }), /当前没有曲目/);

    const blank = nowPlayingBar({ hasSource: true, track: { name: '   ', artist: '' } });
    assert.equal(blank.state, 'no-track', '只有空白字符等于没歌');

    const ready = nowPlayingBar(input());
    assert.equal(ready.state, 'ready');
    assert.equal(ready.visible, true);

    const s1 = nowPlayingBarLine({ hasSource: false });
    const s2 = nowPlayingBarLine({ hasSource: true, track: null });
    assert.notEqual(s1, s2, '「没接上」与「没歌」不许同一句');
});

/* ---------- A2：进度 ---------- */

test('A2 进度只在两个时间都可判时给，否则 null', () => {
    const v = nowPlayingBar(input({ currentTime: 83, duration: 225 }));
    assert.ok(Math.abs(v.progress - 83 / 225) < 1e-9);
    assert.equal(v.timeText, '1:23 / 3:45');

    /* 时长读不到 ⇒ 不画进度，只报已播 */
    const noDur = nowPlayingBar(input({ currentTime: 83, duration: null }));
    assert.equal(noDur.progress, null, '时长判不了不许画 0% 进度');
    assert.equal(noDur.timeText, '1:23');
    assert.equal(/\/ 0:00/.test(noDur.timeText), false, '不许写「/ 0:00」');

    /* 已播读不到 ⇒ 也不画进度、不写时间 */
    const noCur = nowPlayingBar(input({ currentTime: null, duration: 225 }));
    assert.equal(noCur.progress, null);
    assert.equal(noCur.timeText, '');

    /* dur === 0（无总时长）⇒ 不画进度 */
    const zeroDur = nowPlayingBar(input({ currentTime: 10, duration: 0 }));
    assert.equal(zeroDur.progress, null);
    assert.equal(zeroDur.timeText, '0:10');
});

/* ---------- A3：不编时间 ---------- */

test('A3 负数 / 非数 / NaN 的秒数不写成 0:00', () => {
    for (const bad of [-5, 'later', NaN, Infinity, '']) {
        const v = nowPlayingBar(input({ currentTime: bad, duration: 100 }));
        assert.equal(v.timeText, '', '判不了的已播时间不许写：' + String(bad));
        assert.equal(v.progress, null);
    }
    const durBad = nowPlayingBar(input({ currentTime: 10, duration: 'x' }));
    assert.equal(durBad.progress, null);
    assert.equal(durBad.timeText, '0:10');

    /* 0 秒是有效值（曲子刚播），要写出来 */
    assert.equal(nowPlayingBar(input({ currentTime: 0, duration: 60 })).timeText, '0:00 / 1:00');
});

/* ---------- A4：缺失不填 0 ---------- */

test('A4 歌名缺给明确占位、歌手缺不留破折号、播放态只认 true', () => {
    const noName = nowPlayingBar(input({ track: { name: '', artist: '某人' } }));
    assert.equal(noName.state, 'ready');
    assert.equal(noName.title, '未具名曲目', '不许留空标题');

    const noArtist = nowPlayingBar(input({ track: { name: '某曲', artist: '' } }));
    assert.equal(noArtist.artist, '');
    assert.equal(/—/.test(noArtist.line), false, '歌手缺就不要留半个破折号');
    assert.match(noArtist.line, /♪ 某曲 · 正在播放/);

    /* isPlaying 只认严格 true：其他真值一律按「已暂停」 */
    for (const odd of [1, 'true', {}, []]) {
        const v = nowPlayingBar(input({ isPlaying: odd }));
        assert.equal(v.isPlaying, false, 'isPlaying 只认 true：' + String(odd));
        assert.equal(v.buttons[0], 'play');
        assert.match(v.line, /已暂停/);
    }
});

/* ---------- A5：进度夹紧 ---------- */

test('A5 进度夹在 0..1，越界不抛', () => {
    assert.equal(nowPlayingBar(input({ currentTime: 500, duration: 225 })).progress, 1);
    assert.equal(nowPlayingBar(input({ currentTime: 225, duration: 225 })).progress, 1);
    assert.equal(nowPlayingBar(input({ currentTime: 0, duration: 225 })).progress, 0);
});

/* ---------- A6：上限 ---------- */

test('A6 字宽上限：给 0 抬到 1、给非数回默认', () => {
    assert.equal(NOW_PLAYING_LIMITS.titleChars, 18);
    assert.equal(NOW_PLAYING_LIMITS.artistChars, 12);
    const long = '一个非常非常非常长的歌曲名称超出上限还要更长一些才行';
    const cut = nowPlayingBar(input({ track: { name: long, artist: '' } }), { titleChars: 4 });
    assert.equal(cut.title, '一个非常…', '4 字 + 省略号');

    const zero = nowPlayingBar(input({ track: { name: long, artist: '' } }), { titleChars: 0 });
    assert.equal(zero.title.length, 2, '给了 0 抬到 floor 1（1 字 + 省略号）');

    const dft = nowPlayingBar(input({ track: { name: long, artist: '' } }), { titleChars: 'x' });
    assert.equal(dft.title.length, NOW_PLAYING_LIMITS.titleChars + 1);
});

/* ---------- A7：按钮集 ---------- */

test('A7 条上只放最小操作集：播放/暂停 + 下一首', () => {
    assert.deepEqual(nowPlayingBar(input({ isPlaying: true })).buttons, ['pause', 'next']);
    assert.deepEqual(nowPlayingBar(input({ isPlaying: false })).buttons, ['play', 'next']);
    assert.deepEqual(nowPlayingBar({ hasSource: true, track: null }).buttons, [], '没歌就没有按钮');
});

/* ---------- A8：接线与纪律 ---------- */

test('A8 判据纯函数 + 条挂在全局安全舱 + 随浮层收干净', () => {
    const src = fs.readFileSync(path.join(REPO, 'config/now-playing-bar.js'), 'utf8');
    for (const bad of ['Date.now(', 'new Date(', 'localStorage', 'document.', 'window.', 'performance.now(', 'audioPlayer']) {
        assert.equal(src.includes(bad), false, '纯判据不得出现 ' + bad);
    }
    assert.match(src, /import \{ numOrNull \} from '\.\/num-gate\.js'/);

    const app = fs.readFileSync(path.join(REPO, 'apps/music/music-app.js'), 'utf8');
    assert.match(app, /import \{ nowPlayingBar, nowPlayingBarLine \} from '\.\.\/\.\.\/config\/now-playing-bar\.js'/);
    assert.match(app, /_nowPlayingInput\(\)\s*\{/, '读数只组装一次');
    assert.match(app, /nowPlaying\(opts\)\s*\{/);
    assert.match(app, /nowPlayingLine\(opts\)\s*\{/);
    /* 条独立于悬浮球开关：initFloatingWidget 无条件挂条 */
    const initAt = app.indexOf('initFloatingWidget() {');
    const initSeg = app.slice(initAt, app.indexOf('\n    }', initAt));
    assert.match(initSeg, /this\.view\.mountNowPlayingBar\(\)/, '不管悬浮球开没开都要挂条');

    const view = fs.readFileSync(path.join(REPO, 'apps/music/music-view.js'), 'utf8');
    assert.match(view, /mountNowPlayingBar\(\)\s*\{/);
    assert.match(view, /_updateNowPlayingBarDOM\(\)\s*\{/);
    assert.match(view, /unmountNowPlayingBar\(\)\s*\{/);
    assert.match(view, /this\._getFloatingContainer\(\)\.appendChild\(bar\)/, '条要挂进全局安全舱（跨 App 可见）');

    /* updateDisplay 要刷条（任何播放态变化只走一处） */
    const upAt = view.indexOf('updateDisplay() {');
    const upSeg = view.slice(upAt, view.indexOf('\n    }', upAt));
    assert.match(upSeg, /this\._updateNowPlayingBarDOM\(\)/);

    /* destroyFloatingWidget 要收条（不留孤儿节点） */
    const desAt = view.indexOf('destroyFloatingWidget() {');
    const desSeg = view.slice(desAt, view.indexOf('\n    }', desAt));
    assert.match(desSeg, /this\.unmountNowPlayingBar\(\)/);

    /* 事件委托只挂一次（DOM 整块重建） */
    const mountAt = view.indexOf('mountNowPlayingBar() {');
    const mountSeg = view.slice(mountAt, view.indexOf('_updateNowPlayingBarDOM() {', mountAt));
    assert.equal(/addEventListener\('click'/.test(mountSeg), true);
    assert.match(mountSeg, /data-now-act/);
    assert.match(mountSeg, /this\.app\.musicData\.pause\(\)/);
    assert.match(mountSeg, /this\.app\.musicData\.resume\(\)/);
    assert.match(view, /this\.app\.nowPlayingLine\(\)/, '一行总述要真被消费（挂 title）');

    const css = fs.readFileSync(path.join(REPO, 'apps/music/music.css'), 'utf8');
    assert.match(css, /\.music-now-bar\s*\{/, '样式要落在被注入的活 CSS 上');
    assert.match(css, /\.music-now-bar-progress\s*\{/);
});
