/* ============================================================
 * R27-O12 判据：牌阵摆位 + 历史回看（`apps/tarot/spread-face.js`）
 * ------------------------------------------------------------
 * 计划原文：「按牌阵摆位，点位置翻牌」「历史可回看当时抽了什么」。
 * 本判据盯三件事：
 *   ① 坐标真的被用上（凯尔特十字的「现状/阻碍」同位叠放要被错开，而不是压成一张）；
 *   ② 没坐标时**如实回落**（fallback=true + 说明），不替用户编位置；
 *   ③ 历史回看三态不同形，且回看的牌**逐张来自存档**（不重抽）。
 * ============================================================ */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { placePositions, historyReviewOf } from '../apps/tarot/spread-face.js';
import { SPREADS } from '../apps/tarot/tarot-data.js';

test('place: 三张牌阵按 20/50/80 摆，不叠放', () => {
    const r = placePositions(SPREADS.tri.positions);
    assert.equal(r.ok, true);
    assert.equal(r.fallback, false);
    assert.equal(r.points.length, 3);
    assert.deepEqual(r.points.map((p) => p.x), [20, 50, 80]);
    assert.deepEqual(r.points.map((p) => p.y), [50, 50, 50]);
    assert.equal(r.stacked, 0);
    assert.equal(r.points.every((p) => p.stack === 0), true);
    assert.ok(r.line.includes('3 个位置'));
});

test('place: 凯尔特十字「现状/阻碍」同位 —— 第二张要错开，且标明是叠放', () => {
    const r = placePositions(SPREADS.cross.positions);
    assert.equal(r.points.length, 10);
    const sameXY = r.points.filter((p) => p.baseX === 50 && p.baseY === 50);
    assert.equal(sameXY.length, 2, '内核里这两张本来就是同一个点');
    assert.equal(sameXY[0].stack, 0);
    assert.equal(sameXY[1].stack, 1);
    assert.equal(sameXY[0].x, 50);
    assert.equal(sameXY[1].x, 56, '第二张错开 6%');
    assert.equal(sameXY[1].y, 56);
    assert.equal(r.stacked, 1);
    assert.ok(r.summary.includes('叠在同一处'));
    /* 负控制：不许把所有牌都错开（其余 8 张位置必须原样） */
    const others = r.points.filter((p) => !(p.baseX === 50 && p.baseY === 50));
    assert.equal(others.length, 8);
    assert.equal(others.every((p) => p.x === p.baseX && p.y === p.baseY), true);
});

test('place: 没坐标 → fallback，不许编位置', () => {
    const r = placePositions([{ label: '甲' }, { label: '乙' }]);
    assert.equal(r.ok, true);
    assert.equal(r.fallback, true);
    assert.equal(r.points.length, 2);
    assert.equal(r.points[0].x, null);
    assert.equal(r.points[0].hasCoord, false);
    assert.ok(r.line.includes('退回网格'));
    assert.ok(r.summary.includes('不替你编位置'));
    /* 空数组与非法输入 */
    assert.equal(placePositions([]).ok, false);
    assert.equal(placePositions(null).ok, false);
    assert.ok(placePositions(null).summary.includes('位置标签还在'));
});

test('place: 坐标越界被夹住，读不出的坐标按「没坐标」处理', () => {
    const r = placePositions([{ label: 'a', x: -20, y: 130 }, { label: 'b', x: null, y: 50 }, { label: 'c', x: 'x', y: 50 }]);
    assert.equal(r.points[0].x, 0);
    assert.equal(r.points[0].y, 100);
    assert.equal(r.points[1].hasCoord, false);
    assert.equal(r.points[2].hasCoord, false);
    /* 只有一张有坐标 ⇒ anyCoord=true，但另两张没有 */
    assert.equal(r.fallback, false);
    assert.equal(r.points[1].x, null);
});

test('history: 空档 / 越界 / 有记录，三态不同形', () => {
    const empty = historyReviewOf([], 0);
    assert.equal(empty.state, 'empty');
    assert.ok(empty.summary.includes('空 ≠ 抽过但牌丢了'));

    const hist = [{ at: 1, spread: '三张·过去现在未来', question: '要不要走', cards: [
        { name: '愚者', reversed: false, up: '新的开始', position: '过去' },
        { name: '塔', reversed: true, up: '', position: '现在' },
    ] }];
    const ok = historyReviewOf(hist, 0);
    assert.equal(ok.state, 'ok');
    assert.equal(ok.cards.length, 2);
    assert.equal(ok.cards[0].name, '愚者');
    assert.equal(ok.cards[0].position, '过去');
    assert.equal(ok.cards[1].reversed, true);
    assert.equal(ok.cards[1].reversedText, '逆位');
    assert.equal(ok.cards.every((c) => c.hasCoord === false), true, '存档没坐标，不许假装有');
    assert.ok(ok.summary.includes('当时存档的那几张'));

    const oob = historyReviewOf(hist, 5);
    assert.equal(oob.state, 'unknown');
    assert.ok(oob.line.includes('取不到'));
    assert.notEqual(oob.line, empty.line);
    /* null / 非数组 */
    assert.equal(historyReviewOf(null, 0).state, 'unknown');
    assert.ok(historyReviewOf(undefined, 0).summary.includes('读不到 ≠ 没抽过'));
});

test('history: 存档里一条牌都没有 ≠ 空牌阵，要说成「存档坏了」', () => {
    const r = historyReviewOf([{ at: 1, spread: '单张指引', cards: [] }], 0);
    assert.equal(r.state, 'ok');
    assert.equal(r.cards.length, 0);
    assert.ok(r.summary.includes('存档本身是坏的'));
});

test('接线判据：视图真的用坐标摆位 + 历史可点开回看', () => {
    const view = readFileSync(new URL('../apps/tarot/tarot-view.js', import.meta.url), 'utf8');
    assert.ok(view.includes("from './spread-face.js'"));
    assert.ok(view.includes('placePositions(draw.cards.map'));
    assert.ok(view.includes("data-spread-mode="), '牌阵模式要写在页上');
    assert.ok(view.includes('tarot-board') && view.includes('left:'), '坐标要落到 left/top');
    assert.ok(view.includes('_renderReview(') && view.includes('data-hist='));
    assert.ok(view.includes('data-review-state='));
    /* 负控制：回看不许写 history（只读） */
    const face = readFileSync(new URL('../apps/tarot/spread-face.js', import.meta.url), 'utf8');
    assert.ok(!/localStorage|_save\(|performDraw/.test(face), '回看面必须是只读的');
});