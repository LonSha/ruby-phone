/* P3-15「主屏分页」：分页与指示器；页面数可读；空页不生成。
 *
 * 修前实测（phone/home-screen.js）：
 *   · `if (ordered.length <= capacity) return [ordered];` —— 空数组也被包成 `[[]]`，
 *     渲染出一张 data-page-count="1"、里面 0 个图标的空白页（像桌面坏了，不像桌面空）；
 *   · 指示器只有圆点，没有「第几页 / 一共几页」的可读文本；
 *   · goIconPage 里 `Number(dataset.pageCount) || 1` 把「0 页」兜成「第 1 页」。
 *
 * 本测试钉死这四件事：
 *   A1 分页守恒：一页一格不重不漏，拼接顺序等于输入顺序；
 *   A2 空页不生成：空桌面 ⇒ 0 页，空白态由一句说得清的话承担；
 *   A3 整页边界：恰好整除时不多出空页，末页格数如实；
 *   A4 取不到：清单不是数组 ⇒ absent，且不许说成「桌面没有图标」；
 *   A5 容量非法：0 / 负数 / 小数 / 非数 ⇒ 判红给 0 页（不切、不编页数、不死循环）；
 *   A6 页号与读数：夹取 + 「第 N / M 页」文本 + 机读属性；
 *   A7 接线：主屏真 import 判据，`return [ordered]` 与 `|| 1` 兜底已消失。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
    pagePlan, clampPageIndex, pageReadoutText, renderPageReadout, renderEmptyDesktop
} from '../config/home-pager.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const read = (rel) => readFileSync(path.join(HERE, '..', rel), 'utf8');
const esc = (v) => String(v);
const tiles = (n) => Array.from({ length: n }, (_, i) => ({ id: 'a' + String(i) }));

test('A1 分页守恒：一页一格不重不漏，顺序等于输入顺序', () => {
    const list = tiles(40);
    const plan = pagePlan(list, 15);
    assert.equal(plan.ok, true);
    assert.equal(plan.pageCount, 3);
    assert.equal(plan.tiles, 40);
    assert.equal(plan.capacity, 15);
    assert.deepEqual(plan.pages.map((p) => p.length), [15, 15, 10]);
    assert.equal(plan.emptyPages, 0, '不许出现空页');
    assert.equal(plan.lastFill, 10);
    assert.deepEqual(plan.pages.flat().map((t) => t.id), list.map((t) => t.id), '拼接必须还原原序');
    assert.ok(/共 3 页/.test(plan.note), 'note 里要能读到页数');
    assert.equal(plan.writesNothing, true);
});

test('A2 空页不生成：空桌面 ⇒ 0 页，空白态是一句话不是一张空白页', () => {
    const plan = pagePlan([], 15);
    assert.equal(plan.ok, true);
    assert.equal(plan.reason, 'empty');
    assert.equal(plan.pageCount, 0, '空桌面不许返回一张空页');
    assert.deepEqual(plan.pages, []);
    assert.ok(/不生成空页/.test(plan.note));

    const html = renderEmptyDesktop(esc);
    assert.ok(html.includes('data-home-empty="1"'), '空白态要有自己的机读标记');
    assert.ok(html.includes('桌面没有可显示的图标'));
    assert.ok(!html.includes('app-grid-pager'), '空白态不是一张分页轨道');
});

test('A3 整页边界：整除时不多出空页，末页格数如实', () => {
    const two = pagePlan(tiles(30), 15);
    assert.equal(two.pageCount, 2);
    assert.equal(two.lastFill, 15);
    assert.equal(two.emptyPages, 0);

    const three = pagePlan(tiles(45), 15);
    assert.equal(three.pageCount, 3);
    assert.equal(three.lastFill, 15);

    const one = pagePlan(tiles(15), 15);
    assert.equal(one.pageCount, 1, '恰好一页不许凭空多一页');

    const tail = pagePlan(tiles(16), 15);
    assert.deepEqual(tail.pages.map((p) => p.length), [15, 1], '末页 1 格也要真给出来');
});

test('A4 取不到：清单不是数组 ⇒ absent，不说成「桌面没有图标」', () => {
    for (const bad of [undefined, null, {}, 'abc', 42]) {
        const plan = pagePlan(bad, 15);
        assert.equal(plan.absent, true);
        assert.equal(plan.ok, false);
        assert.equal(plan.pageCount, 0);
        assert.equal(plan.reason, 'no-tiles');
        assert.ok(/未接通/.test(plan.note), '要说「未接通」，不是「没有图标」');
        assert.ok(!/没有可显示的图标/.test(plan.note), '两句话不许混用');
    }
});

test('A5 容量非法：判红给 0 页，不切也不编页数', () => {
    for (const cap of [0, -3, 1.5, Number.NaN, 'abc', undefined, null]) {
        const plan = pagePlan(tiles(40), cap);
        assert.equal(plan.ok, false);
        assert.equal(plan.reason, 'bad-capacity');
        assert.equal(plan.pageCount, 0, '容量不合法时不许切出一堆页');
        assert.deepEqual(plan.pages, []);
        assert.ok(/不是正整数/.test(plan.note));
    }
});

test('A6 页号与读数：夹取 + 「第 N / M 页」+ 机读属性', () => {
    assert.equal(clampPageIndex(-1, 3), 0, '负数夹到首页');
    assert.equal(clampPageIndex(99, 3), 2, '越界夹到末页');
    assert.equal(clampPageIndex(Number.NaN, 3), 0, '非数回落首页');
    assert.equal(clampPageIndex(1.7, 3), 1, '小数取整');
    assert.equal(clampPageIndex(2, 0), 0, '空桌面没有第 3 页可夹');

    assert.equal(pageReadoutText(1, 3), '第 2 / 3 页');
    assert.equal(pageReadoutText(9, 3), '第 3 / 3 页', '读数也走同一套夹取');
    assert.ok(/没有可显示的图标/.test(pageReadoutText(0, 0)), '0 页不说「第 1 / 0 页」');

    const html = renderPageReadout(1, 3, esc);
    assert.ok(html.includes('data-page-current="1"'));
    assert.ok(html.includes('data-page-count="3"'));
    assert.ok(html.includes('第 2 / 3 页'));
    assert.equal(renderPageReadout(0, 0, esc), '', '没有页就不给读数节点');
});

test('A7 接线：主屏真 import 判据，空页与 `|| 1` 兜底已消失', () => {
    const home = read('phone/home-screen.js');
    assert.ok(
        /import \{ pagePlan, clampPageIndex, pageReadoutText, renderPageReadout, renderEmptyDesktop \}/.test(home),
        '主屏必须 import 分页判据'
    );
    assert.ok(/const plan = pagePlan\(ordered, this\.getIconPageCapacity\(ordered\.length\)\)/.test(home),
        'buildIconPages 要走判据');
    /* 判「老写法是否还在」要去掉注释行：新写的说明里会引用老代码（引文不是实现）。 */
    const code = home.split('\n').filter((line) => !/^\s*(\*|\/\*|\/\/)/.test(line)).join('\n');
    assert.ok(!/return \[ordered\];/.test(code), '空数组被包成一张空页的老写法必须消失');
    assert.ok(!/Number\(pager\.dataset\.pageCount\) \|\| 1/.test(code), '「0 页兜成第 1 页」的老写法必须消失');
    assert.ok(/renderEmptyDesktop\(/.test(home), '0 页时渲染空白态');
    assert.ok(/renderPageReadout\(current, pageCount/.test(home), '指示器要给页码读数');
});