/* ============================================================
 * tests/shell-first-paint-scope.test.mjs — v4.219.0
 * 「外壳懒创建」这一档：v4 作用域属性必须在**标记里**就有
 * ------------------------------------------------------------
 * 用户原话：「背景黑的烂的、UI 不像 iOS 26/27」。
 * 真机链路（v4.218.0 实测 + 本轮浏览器探针复核）：
 *   ① `createTopPanel()` 跑在 `theme.start()` **之后**，此刻 `roots()` 恒为空；
 *   ② 面板标记里没有 `data-rp-*`，属性只能等 MutationObserver 补；
 *   ③ 补之前的首帧里，全部以 `[data-rp-refresh="4"]` 为作用域的 v4 刷新层
 *      （rp-refresh-v4.css / rp-app-shell.css / 102 个 App 的公共语汇）命中 0；
 *   ④ 看到的就是**旧手机**：深色壳、平直圆角、没有 iOS 26 的玻璃层。
 *
 * 判据纪律（沿用全仓）：
 *   · 判据只认**标记里的真属性**，注释里提到的字样不算（否则「解释」会被当成「实现」）；
 *   · 负控制**只对字符串**做破坏，不碰真文件（改坏 → 当场转红）；
 *   · 「谁权威」也钉住：theme-controller 仍必须按同一组值下发，两处值不许漂移。
 * ============================================================ */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createFontScaleManager } from '../phone/font-scale.js';

const ROOT = path.resolve(import.meta.dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

/* 与默认档一致的四个作用域属性（theme-controller.apply() 的同一组值） */
const SCOPE_ATTRS = [
    ['data-rp-ds', '2'],
    ['data-rp-ui', '2'],
    ['data-rp-ios', '3'],
    ['data-rp-refresh', '4'],
];

/** 取出 `id="phone-panel"` 所在的那一个开始标签（不跨标签）。 */
function panelTagOf(html) {
    const i = html.indexOf('id="phone-panel"');
    if (i < 0) return '';
    const start = html.lastIndexOf('<div', i);
    const end = html.indexOf('>', i);
    if (start < 0 || end < 0) return '';
    return html.slice(start, end + 1);
}

/** 纯函数判据：标记标签里必须逐条带上 SCOPE_ATTRS。 */
function judgePanelScope(html) {
    const tag = panelTagOf(html);
    if (!tag) return { ok: false, tag: '', missing: SCOPE_ATTRS.map(([k]) => k) };
    const missing = SCOPE_ATTRS
        .filter(([k, v]) => !new RegExp('\\s' + k + '="' + v + '"').test(tag))
        .map(([k]) => k);
    return { ok: missing.length === 0, tag, missing };
}

test('SHELL-1 #phone-panel 标记自带 4 个 v4 作用域属性（不等 theme-controller 补）', () => {
    const r = judgePanelScope(read('index.js'));
    assert.ok(r.tag, '找不到 #phone-panel 的开始标签');
    assert.deepEqual(r.missing, [], '缺作用域属性：' + r.missing.join(','));
    /* 属性必须真在标签里，而不是出现在别处的模板字符串里 */
    assert.match(r.tag, /class="phone-panel-hidden"/);
});

test('SHELL-2 负控制：把标记里的 data-rp-refresh 删掉，判据当场转红', () => {
    const html = read('index.js').replace('data-rp-refresh="4" style=', 'style=');
    const r = judgePanelScope(html);
    assert.equal(r.ok, false, '删掉属性后判据仍绿 = 判据在假绿');
    assert.deepEqual(r.missing, ['data-rp-refresh']);
});

test('SHELL-3 theme-controller 仍是唯一权威：同一组值由 apply() 下发（不是标记独占）', () => {
    const tc = read('phone/theme-controller.js');
    for (const [k, v] of SCOPE_ATTRS) {
        assert.ok(tc.includes("setAttribute('" + k + "', '" + v + "')"),
            'theme-controller.apply() 必须仍按 ' + k + '=' + v + ' 下发（关档时要能 removeAttribute）');
        assert.ok(tc.includes("removeAttribute('" + k + "')"),
            k + ' 必须还能被关掉：只在标记里写死就失去了开关');
    }
});

test('SHELL-4 自证读数带 rules；无 DOM 环境静默降级（不把诊断面变成新契约）', () => {
    const m = createFontScaleManager({
        ST_PHONE_VERSION: 't',
        ST_PHONE_CSS_REVISION: 't',
        ST_PHONE_GLOBAL_CSS_URL: './phone.css',
    });
    const r = m.ensureDesignSystemLoaded();
    assert.equal(r.loaded, false, 'node 无 document：必须报「没加载」，不许假装加载好了');
    assert.equal(r.rules, -1, '读数必须带 rules（延迟复核靠它区分「表在」与「样式在」）');
    assert.ok(String(r.href).endsWith('phone/design/rp-entry.css'), 'href 指向 manifest 的 css 入口');
});

test('SHELL-5 「表在但 0 规则」必须排一次延迟复核（0 规则不静默当通过）', () => {
    const src = read('phone/font-scale.js');
    assert.match(src, /function verifyDesignSystemLater\s*\(/, '缺延迟复核函数');
    assert.match(src, /document\.styleSheets/, '复核必须真去读样式表规则数');
    assert.match(src, /console\.error\(/, '复核失败必须打 error 级诊断（warn 已被「表在」骗过）');
    const WIRE = /const dsReport = ensureDesignSystemLoaded\(\);[\s\S]{0,300}?verifyDesignSystemLater\(dsReport\);/;
    assert.match(src, WIRE, 'ensureGlobalPhoneCSS 必须在 loaded 且 rules<=0 时排复核');
    /* 负控制：拆掉调用行，判据必须转红 */
    assert.doesNotMatch(src.replace('verifyDesignSystemLater(dsReport);', 'void 0;'), WIRE,
        '拆掉调用行判据仍绿 = 判据在假绿');
});