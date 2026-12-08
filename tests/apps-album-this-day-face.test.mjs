/* ============================================================
 * tests/apps-album-this-day-face.test.mjs — R27-X2 判据（「往年今日」）
 *
 * 立项前提：相册只有「现在有什么」，没有「同月同日往年」。本片给相册顶部一张
 *   「往年今日」卡：按拍摄月日（剧情轨 storyAt）跨年聚合，今日当天不算往年，
 *   时间不详不进，已读态随存档（存「已读到哪一天」）。
 *
 * 判据取向：
 *   · 三态**不同形**：unknown（拿不到剧情今天）≠ empty（往年这天没照片）≠ ok；
 *   · 只认同月同日且 `year < 今年`；今年今天、次日、时间不详都不算；
 *   · 年份倒序；已读态 read / unread / unknown 三种；
 *   · 视图真接线（卡片 attrs + 展开按钮 + 数据层方法 + 存储键）。
 * ============================================================ */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { thisDayFace, thisDayReadState, thisDaySelfCheck } from '../apps/album/this-day-face.js';

const mk = (path, storyAt) => ({ path, storyAt, source: 'x' });
const TODAY = new Date(2026, 11, 8, 12, 0, 0).getTime(); // 2026-12-08 本地
const Y = (y, m, d) => new Date(y, m - 1, d, 9, 0, 0).getTime();

test('自检无问题', () => {
    const r = thisDaySelfCheck();
    assert.deepEqual(r.problems, []);
});

test('ok：同月同日跨年两张，年份倒序，今日当天/次日/时间不详都排除', () => {
    const imgs = [
        mk('a', Y(2025, 12, 8)),   // 去年同日 ✔
        mk('b', Y(2023, 12, 8)),   // 前年同日 ✔
        mk('c', Y(2026, 12, 8)),   // 今年同日 ✘（今年今天不算往年）
        mk('d', Y(2025, 12, 9)),   // 去年次日 ✘
        mk('e', null)              // 时间不详 ✘
    ];
    const f = thisDayFace(imgs, { nowMs: TODAY });
    assert.equal(f.state, 'ok');
    assert.equal(f.count, 2);
    assert.deepEqual(f.years.map(y => y.year), [2025, 2023]);
    assert.equal(f.years[0].yearsAgo, 1);
    assert.equal(f.years[1].yearsAgo, 3);
    assert.equal(f.key, '2026-12-08');
    assert.deepEqual([...f.items.map(i => i.path)].sort(), ['a', 'b']);
    assert.match(f.line, /2 张/);
    assert.match(f.line, /1~3 年前/);
});

test('empty：往年这一天没有照片', () => {
    const f = thisDayFace([mk('x', Y(2025, 6, 1))], { nowMs: TODAY });
    assert.equal(f.state, 'empty');
    assert.equal(f.count, 0);
    assert.match(f.line, /还没有照片/);
});

test('unknown：拿不到剧情今天，不许说成「没有往年照片」', () => {
    const f = thisDayFace([mk('a', Y(2025, 12, 8))], { nowMs: null });
    assert.equal(f.state, 'unknown');
    assert.notEqual(f.line, thisDayFace([], { nowMs: TODAY }).line);
    assert.match(f.line, /读不到今天/);
});

test('三态互不相同（不同形）', () => {
    const ok = thisDayFace([mk('a', Y(2025, 12, 8))], { nowMs: TODAY }).state;
    const empty = thisDayFace([], { nowMs: TODAY }).state;
    const unknown = thisDayFace([], { nowMs: null }).state;
    assert.equal(new Set([ok, empty, unknown]).size, 3);
});

test('已读态：read / unread / unknown', () => {
    assert.equal(thisDayReadState('2026-12-08', '2026-12-08'), 'read');
    assert.equal(thisDayReadState('2026-12-07', '2026-12-08'), 'unread');
    assert.equal(thisDayReadState('', '2026-12-08'), 'unread');
    assert.equal(thisDayReadState('2026-12-08', ''), 'unknown');
});

test('视图真接线：卡片 attrs + 展开按钮 + 数据层方法 + 存储键', () => {
    const view = readFileSync(new URL('../apps/album/album-view.js', import.meta.url), 'utf8');
    const data = readFileSync(new URL('../apps/album/album-data.js', import.meta.url), 'utf8');
    assert.match(view, /renderThisDayCard/);
    assert.match(view, /data-thisday-count=/);
    assert.match(view, /data-thisday-read=/);
    assert.match(view, /id="album-thisday-toggle"/);
    /* 视图消费 data 层出口，不自己判同月同日（判据只在 face 一处）。 */
    assert.match(view, /albumData\.thisDay\(/);
    assert.match(view, /albumData\.thisDayReadState\(/);
    assert.match(view, /albumData\.markThisDayRead\(/);
    assert.match(data, /thisDay\(images, win\)/);
    assert.match(data, /phone_album_thisday_read/);
});
