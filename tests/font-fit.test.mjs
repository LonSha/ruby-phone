/* P3-9「字体缩放一致」：全局缩放不破版；小屏与大字同时成立。
 *
 * 修前实测：
 *   · 全局字号缩放（phone/font-scale.js，70%~130%）与布局断点是两条互不相识的线：
 *     narrowPlan 只看视口宽与无障碍档，字号拉到 130% 桌面仍按 4 列摆，图标名挤成两行压到下一格；
 *   · 字号归一（parseFloat + 夹到 70~130）写在 phone/font-scale.js 里，别的模块想按字号判布局
 *     只能再抄一份夹取 —— 两份口径迟早漂移。
 *
 * 本测试钉死这四件事：
 *   A1 归一只有一份：非数归 100（并标 known=false），越界夹到 70/130 并标 clamped；
 *   A2 「小屏」与「大字」同时成立：320px + 130% ⇒ 2 列（基础 3 列少一列），100% 仍是 3 列；
 *   A3 大字档阈值（115%）与少一列规则在标准/宽屏上同样成立，且列数有下限 2；
 *   A4 读不出不猜：视口量不出 ⇒ tier=null、列数按基础档，note 如实点名；
 *   A5 无障碍大档与字号档叠起来也不打架；
 *   A6 接线：主屏列数真走 font-fit，分页容器带 data-rp-cols / data-font-band；
 *   A7 去重：phone/font-scale.js 不再自带第二份夹取，改调同一份归一。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
    FONT_FIT_MIN, FONT_FIT_MAX, FONT_FIT_DEFAULT, FONT_FIT_MIN_COLUMNS,
    normalizeFontPercent, fontFitPlan
} from '../config/font-fit.js';
import { AX_FONT_LARGE_AT } from '../config/access-layers.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const read = (rel) => readFileSync(path.join(HERE, '..', rel), 'utf8');

test('A1 归一只有一份：非数归默认档，越界夹取并标明被夹过', () => {
    assert.equal(FONT_FIT_MIN, 70);
    assert.equal(FONT_FIT_MAX, 130);
    assert.equal(FONT_FIT_DEFAULT, 100);

    assert.deepEqual(normalizeFontPercent(150), { percent: 130, known: true, clamped: true, requested: 150 });
    assert.deepEqual(normalizeFontPercent(-20), { percent: 70, known: true, clamped: true, requested: -20 });
    assert.equal(normalizeFontPercent('110').percent, 110);
    assert.equal(normalizeFontPercent(112.6).percent, 113, '取整');

    const unknown = normalizeFontPercent('abc');
    assert.equal(unknown.percent, FONT_FIT_DEFAULT);
    assert.equal(unknown.known, false, '读不出不许冒充「用户设过 100%」');
    assert.equal(normalizeFontPercent(null).percent, FONT_FIT_DEFAULT);
    assert.equal(normalizeFontPercent(Number.NaN).known, false);
});

test('A2 小屏与大字同时成立：320px + 130% ⇒ 少一列', () => {
    const small = fontFitPlan({ width: 320, height: 568, percent: 100 });
    assert.equal(small.tier, 'compact');
    assert.equal(small.baseColumns, 3);
    assert.equal(small.columns, 3, '标准字号不动列数');
    assert.equal(small.reducedByFont, false);

    const big = fontFitPlan({ width: 320, height: 568, percent: 130 });
    assert.equal(big.tier, 'compact');
    assert.equal(big.large, true);
    assert.equal(big.baseColumns, 3);
    assert.equal(big.columns, 2, '小屏 + 大字：少一列，标签才不被挤断');
    assert.equal(big.reducedByFont, true);
    assert.ok(/大字号少一列/.test(big.note));
    assert.ok(/320/.test(big.note) === false, 'note 里不需要重复宽度，说明可读即可');
});

test('A3 大字档阈值 115% 与少一列规则：标准/宽屏同样成立，列数下限 2', () => {
    assert.equal(AX_FONT_LARGE_AT, 115);
    const at114 = fontFitPlan({ width: 390, height: 780, percent: 114 });
    assert.equal(at114.large, false);
    assert.equal(at114.columns, 4);

    const at115 = fontFitPlan({ width: 390, height: 780, percent: 115 });
    assert.equal(at115.large, true);
    assert.equal(at115.baseColumns, 4);
    assert.equal(at115.columns, 3);

    const wide = fontFitPlan({ width: 1280, height: 900, percent: 130 });
    assert.equal(wide.tier, 'wide');
    assert.equal(wide.columns, 3);

    assert.equal(FONT_FIT_MIN_COLUMNS, 2);
    const floor = fontFitPlan({ width: 320, height: 568, percent: 200 });   // 被夹到 130
    assert.equal(floor.percent, 130);
    assert.equal(floor.clamped, true);
    assert.ok(floor.columns >= FONT_FIT_MIN_COLUMNS, '再大的字号也不许把桌面挤成一列');
});

test('A4 读不出不猜：视口/字号量不到就如实说', () => {
    const none = fontFitPlan({});
    assert.equal(none.tier, null);
    assert.equal(none.tierState, 'unreadable');
    assert.equal(none.orientation, null);
    assert.equal(none.fontKnown, false);
    assert.equal(none.columns, 4, '读不出 ⇒ 基础档，不猜窄屏也不猜大字');
    assert.ok(/读不出/.test(none.note));
    assert.ok(/量不出/.test(none.note));

    const half = fontFitPlan({ width: 320, percent: 130 });
    assert.equal(half.tier, null, '只有宽度没有高度 ⇒ 不判档（不拿半个量测冒充整档）');
    assert.equal(half.columns, 2, '但字号是读得出的，列数仍按小屏+大字算');
    assert.equal(half.writesNothing, true);
});

test('A5 无障碍大档与字号档叠起来不打架', () => {
    const a11yOnly = fontFitPlan({ width: 390, height: 780, percent: 100, level: 'large' });
    assert.equal(a11yOnly.baseColumns, 3, '无障碍大档本来就把 4 列降到 3');
    assert.equal(a11yOnly.columns, 3, '字号标准时不再叠一次');

    const both = fontFitPlan({ width: 390, height: 780, percent: 130, level: 'large' });
    assert.equal(both.baseColumns, 3);
    assert.equal(both.columns, 2);
    assert.ok(both.columns >= FONT_FIT_MIN_COLUMNS);
});

test('A6 接线：主屏列数真走 font-fit，容器带机读读数', () => {
    const home = read('phone/home-screen.js');
    assert.ok(/import \{ fontFitPlan \} from '\.\.\/config\/font-fit\.js'/.test(home), '主屏必须 import 判据');
    assert.ok(/return this\._fontFit\(\)\.columns;/.test(home), '_iconColumns 要走判据');
    assert.ok(/data-rp-cols="\$\{fit\.columns\}" data-font-band="\$\{fit\.band\}"/.test(home), '分页容器要带列数/字号档读数');
    assert.ok(/--rp-page-cols:\$\{fit\.columns\}/.test(home), '列数必须与 CSS 变量同源');
});

test('A7 去重：字号归一不再有第二份夹取', () => {
    const src = read('phone/font-scale.js');
    assert.ok(/import \{ FONT_FIT_DEFAULT, normalizeFontPercent \} from '\.\.\/config\/font-fit\.js'/.test(src),
        '字号模块必须复用同一份归一');
    assert.ok(/return normalizeFontPercent\(value\)\.percent;/.test(src), '归一必须真调唯一真源');
    assert.ok(!/PHONE_FONT_SCALE_MIN/.test(src), '老的第二份下限常量必须消失');
    assert.ok(!/Math\.min\(130/.test(src) && !/Math\.max\(70/.test(src), '老的第二份夹取必须消失');
});