/* P3-8「主题令牌与双模」：颜色全部走令牌；暗色对比度可机检。
 *
 * 修前实测：
 *   · config/theme-tokens.js 只算了 App 主色的 onAccent 对比度；语义令牌
 *     （surface / onSurface / onSurfaceMuted / accent / focusRing）之间的对比度从未算过，
 *     更没有「亮暗都要过」的口径 —— 暗色能不能读，只能靠人眼；
 *   · createTheme() 产出的令牌**从未落到任何节点上**（全仓只有 index.js 的自检 import 过它），
 *     于是「颜色走令牌」只在纸面上成立：界面真正决定观感的仍是各处字面量。
 *
 * 本测试钉死这五件事：
 *   A1 双模对比度机检：亮/暗各自算，文本 4.5、UI 3.0，读数逐对给出；
 *   A2 负控制：把文字色压暗，机检必须当场判红并点名是哪一对；
 *   A3 不可解析的颜色不许静默通过；
 *   A4 令牌 → CSS 变量：颜色原样、数值补 px，键集与令牌表一一对应；
 *   A5 令牌落节点：真调 style.setProperty；落不上如实报 no-style，部分失败报 partial；
 *   A6 双模真换色：亮暗的 surface/onSurface 必须不同，深色仍与冻结基线逐键相等；
 *   A7 接线：主题控制器真 import 并真的把令牌发到根节点上（假根实调 apply）。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
    SEMANTIC_TOKENS, APPEARANCE_TOKENS, DARK_BASELINE, MIN_CONTRAST, CONTRAST_PAIRS,
    createTheme, contrastAudit, themeCssVars, applyThemeTokens, themeTokensSelfCheck
} from '../config/theme-tokens.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const read = (rel) => readFileSync(path.join(HERE, '..', rel), 'utf8');

const dark = createTheme({ mode: 'dark' });
const light = createTheme({ mode: 'light' });

test('A1 双模对比度机检：亮暗各自算，逐对给读数', () => {
    for (const theme of [dark, light]) {
        const audit = contrastAudit(theme);
        assert.equal(audit.absent, false);
        assert.equal(audit.rows.length, CONTRAST_PAIRS.length, '必须覆盖全部前景/背景对');
        assert.equal(audit.mode, theme.mode);
        for (const row of audit.rows) {
            assert.equal(typeof row.ratio, 'number', row.id + ' 必须给出比值');
            assert.ok(row.ratio >= row.min, row.id + ' ' + String(row.ratio) + ' < ' + String(row.min));
            assert.equal(row.ok, true);
        }
        assert.equal(audit.ok, true);
        assert.ok(/全部达标/.test(audit.note));
        assert.ok(audit.note.includes('模式 ' + theme.mode));
    }
    assert.equal(dark.checkContrast().min, MIN_CONTRAST);
});

test('A2 负控制：把正文色压暗，机检当场判红并点名那一对', () => {
    const bad = createTheme({ mode: 'dark', overrides: { onSurface: '#101010' } });
    const audit = contrastAudit(bad);
    assert.equal(audit.ok, false);
    assert.ok(audit.fails.length >= 1);
    assert.ok(audit.fails.some((f) => f.startsWith('body-text:')), '要点名 body-text 这一对');
    const row = audit.rows.find((r) => r.id === 'body-text');
    assert.equal(row.ok, false);
    assert.ok(row.ratio < row.min);
    assert.ok(/不达标/.test(audit.note));
});

test('A3 不可解析的颜色不许静默通过', () => {
    const bad = createTheme({ mode: 'dark', overrides: { surface: 'transparent' } });
    const audit = contrastAudit(bad);
    assert.equal(audit.ok, false, '解析不出颜色就不许判绿');
    const row = audit.rows.find((r) => r.id === 'body-text');
    assert.equal(row.reason, 'unparsable');
    assert.ok(audit.fails.includes('body-text:unparsable'));

    const none = contrastAudit(null);
    assert.equal(none.absent, true);
    assert.equal(none.ok, false);
    assert.equal(none.writesNothing, true);
});

test('A4 令牌 → CSS 变量：颜色原样、数值补 px、键集一一对应', () => {
    const vars = themeCssVars(dark);
    assert.ok(vars);
    assert.equal(Object.keys(vars).length, SEMANTIC_TOKENS.length + APPEARANCE_TOKENS.length);
    assert.equal(vars['--rp-surface'], DARK_BASELINE.surface);
    assert.equal(vars['--rp-surface-alt'], DARK_BASELINE.surfaceAlt);
    assert.equal(vars['--rp-on-surface'], DARK_BASELINE.onSurface);
    assert.equal(vars['--rp-on-surface-muted'], DARK_BASELINE.onSurfaceMuted);
    assert.equal(vars['--rp-glass'], DARK_BASELINE.glass, 'rgba 原样，不当成数字');
    assert.equal(vars['--rp-radius'], '18px', '数值令牌补 px');
    assert.equal(vars['--rp-border-width'], '1px');
    assert.equal(themeCssVars(null), null, '没有主题就不产出变量表');
});

test('A5 令牌落节点：真调 setProperty；落不上如实报', () => {
    const written = new Map();
    const root = { style: { setProperty: (k, v) => { written.set(k, v); } } };
    const report = applyThemeTokens(root, dark);
    assert.equal(report.ok, true);
    assert.equal(report.applied.length, Object.keys(themeCssVars(dark)).length);
    assert.equal(written.get('--rp-surface'), DARK_BASELINE.surface);
    assert.equal(written.get('--rp-radius'), '18px');

    const noStyle = applyThemeTokens({}, dark);
    assert.equal(noStyle.ok, false);
    assert.equal(noStyle.reason, 'no-style');
    assert.ok(/不假装/.test(noStyle.note) || /未落到界面上/.test(noStyle.note));

    const noTheme = applyThemeTokens(root, null);
    assert.equal(noTheme.ok, false);
    assert.equal(noTheme.reason, 'no-theme');

    /* 单个令牌写失败：不阻断其余，但整体必须判 partial（不许说「全落上了」）。 */
    const picky = {
        style: {
            setProperty: (k, v) => {
                if (k === '--rp-shadow') throw new Error('nope');
                written.set(k, v);
            }
        }
    };
    const partial = applyThemeTokens(picky, dark);
    assert.equal(partial.ok, false);
    assert.equal(partial.reason, 'partial');
    assert.ok(partial.applied.length < Object.keys(themeCssVars(dark)).length);
});

test('A6 双模真换色：亮暗必须不同，深色仍与冻结基线逐键相等', () => {
    assert.notEqual(dark.token('surface'), light.token('surface'));
    assert.notEqual(dark.token('onSurface'), light.token('onSurface'));
    assert.notEqual(themeCssVars(dark)['--rp-surface'], themeCssVars(light)['--rp-surface']);
    for (const k of SEMANTIC_TOKENS.concat(APPEARANCE_TOKENS)) {
        assert.deepEqual(dark.token(k), DARK_BASELINE[k], '深色 ' + k + ' 必须等于 v4.157 基线');
    }
    const self = themeTokensSelfCheck();
    assert.equal(self.ok, true, '自检必须过：' + self.bad.join(' / '));
});

test('A7 接线：主题控制器真把令牌发到根节点上', async () => {
    const ctrlSrc = read('phone/theme-controller.js');
    assert.ok(
        /import \{ createTheme, applyThemeTokens \} from '\.\.\/config\/theme-tokens\.js'/.test(ctrlSrc),
        '主题控制器必须 import 令牌下发'
    );
    /* [R28-EO16] 口径变了：这一轮的主题对象要在 apply() 开头先算好（高对比开着时
     *   要先把令牌抬上去、再复核对比度），于是下发时交的是 `themeForRound`，
     *   不再在调用处现造一个 —— 否则「抬了但发的还是原样」这种错没人能看见。 */
    assert.ok(/applyThemeTokens\(el, themeForRound\)/.test(ctrlSrc),
        'apply() 里必须对每个根真下发令牌');
    assert.ok(/const themeForRound = createTheme\(\{ mode: scheme \}\)/.test(ctrlSrc),
        '这一轮的主题对象必须一次算好（高对比要抬它）');
    assert.ok(/tokens: tokenFails\.length === 0 \? 'ok'/.test(ctrlSrc), '下发失败要进返回值');

    /* 假根实调：DOM 属性 + CSS 变量都自己记，证明令牌真的落到了节点上。 */
    const { createThemeController } = await import('../phone/theme-controller.js');
    const attrs = new Map();
    const vars = new Map();
    const root = {
        setAttribute: (k, v) => attrs.set(k, String(v)),
        getAttribute: (k) => (attrs.has(k) ? attrs.get(k) : null),
        removeAttribute: (k) => attrs.delete(k),
        style: {
            setProperty: (k, v) => vars.set(k, v),
            removeProperty: (k) => vars.delete(k)
        },
        querySelector: () => null
    };
    const store = {
        get: (k, d) => (k === 'phone-ds-version' ? '1' : (k === 'phone-theme-scheme' ? 'dark' : d)),
        set: () => { }
    };
    const ctrl = createThemeController({ storage: store, getRoots: () => [root], doc: null });
    const report = ctrl.apply();
    assert.equal(report.scheme, 'dark');
    assert.equal(report.tokens, 'ok', '令牌下发不许有失败项');
    assert.equal(vars.get('--rp-surface'), DARK_BASELINE.surface, '根节点上必须真有 --rp-surface');
    assert.equal(vars.get('--rp-radius'), '18px');
    assert.equal(attrs.get('data-lonsha-theme'), 'dark');
});