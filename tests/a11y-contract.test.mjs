/**
 * tests/a11y-contract.test.mjs — [R28-EO17] 无障碍契约
 *   名字 / 键盘 / 44px / 对比 / 窄屏 + 真量真判
 *
 * 十组：
 *   A 真源对齐、B 可访问名四级、C 键盘三件、D 热区缺一半、E 对比双门槛、
 *   F 窄屏三态、G 汇总三态、H 负控制、I 真接线（假 doc 真量 + 控制器真给主题）、J 防死面。
 *
 * 本文件**真跑**：量测口拿一份假 document 走一遍真 querySelectorAll 通路；
 *   面函数全部真调；控制器用内存 storage + 假节点真跑 start，把 themeModel 交给面判对比度。
 * 不测真机：真浏览器的 getBoundingClientRect 与真实排版本测试量不到，也不假装量到了。
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const FACE_REL = 'config/a11y-contract-face.js';
const PROBE_REL = 'phone/a11y-contract-probe.js';
const CTRL_REL = 'phone/theme-controller.js';
const DATA_REL = 'apps/diagnose/diagnose-data.js';
const VIEW_REL = 'apps/diagnose/diagnose-view.js';
const F = await import(pathToFileURL(join(ROOT, FACE_REL)).href);
const P = await import(pathToFileURL(join(ROOT, PROBE_REL)).href);
const C = await import(pathToFileURL(join(ROOT, CTRL_REL)).href);
const TT = await import(pathToFileURL(join(ROOT, 'config/theme-tokens.js')).href);
const TB = await import(pathToFileURL(join(ROOT, 'config/touch-readability-baseline.js')).href);
const LB = await import(pathToFileURL(join(ROOT, 'config/layout-breaks.js')).href);
const TS = await import(pathToFileURL(join(ROOT, 'config/theme-system-face.js')).href);
const V = (await import(pathToFileURL(join(ROOT, VIEW_REL)).href)).default;
const FACE_SRC = readFileSync(join(ROOT, FACE_REL), 'utf8');
const PROBE_SRC = readFileSync(join(ROOT, PROBE_REL), 'utf8');
const DATA_SRC = readFileSync(join(ROOT, DATA_REL), 'utf8');
const VIEW_SRC = readFileSync(join(ROOT, VIEW_REL), 'utf8');
const INDEX_SRC = readFileSync(join(ROOT, 'index.js'), 'utf8');
function codeOnly(src) {
    return src.split('\n').filter((l) => {
        const t = l.trim();
        return !(t.startsWith('*') || t.startsWith('/*') || t.startsWith('//'));
    }).join('\n');
}
function countOf(src, needle) {
    let n = 0;
    let i = src.indexOf(needle);
    while (i !== -1) { n += 1; i = src.indexOf(needle, i + needle.length); }
    return n;
}
const FACE_CODE = codeOnly(FACE_SRC);
const PROBE_CODE = codeOnly(PROBE_SRC);
const DATA_CODE = codeOnly(DATA_SRC);
const VIEW_CODE = codeOnly(VIEW_SRC);
/* 假元素：只实现量测口真正用到的那几件 */
function fakeEl(o) {
    const attrs = o.attrs || {};
    return {
        tagName: o.tag || 'BUTTON',
        textContent: o.text === undefined ? '' : o.text,
        getAttribute(k) { return Object.prototype.hasOwnProperty.call(attrs, k) ? String(attrs[k]) : null; },
        hasAttribute(k) { return Object.prototype.hasOwnProperty.call(attrs, k); },
        getBoundingClientRect() {
            if (o.throwRect) throw new Error('boom');
            return { width: o.w === undefined ? 44 : o.w, height: o.h === undefined ? 44 : o.h };
        }
    };
}
function fakeDoc(o) {
    const opts = o || {};
    return {
        defaultView: {
            innerWidth: opts.innerWidth,
            getComputedStyle() { return { getPropertyValue(k) { return k === '--focus-ring' ? (opts.focusRing || '') : ''; } }; }
        },
        documentElement: { clientWidth: opts.clientWidth, scrollWidth: opts.scrollWidth },
        body: { scrollWidth: opts.bodyScrollWidth },
        querySelectorAll() { return opts.els || []; }
    };
}
function mkController(seed) {
    const m = new Map(Object.entries(seed || {}));
    const written = [];
    const props = {};
    const el = {
        _attrs: {}, _p: props,
        setAttribute(k, v) { this._attrs[k] = String(v); },
        removeAttribute(k) { delete this._attrs[k]; },
        classList: { _s: new Set(), add(c) { this._s.add(c); }, remove(c) { this._s.delete(c); }, push(c) { this._s.add(c); }, contains() { return false; } },
        style: { setProperty(k, v) { props[k] = v; }, removeProperty(k) { delete props[k]; }, getPropertyValue(k) { return props[k] == null ? '' : props[k]; } }
    };
    const storage = {
        get(k, d) { return m.has(k) ? m.get(k) : (d === undefined ? null : d); },
        set(k, v) { m.set(k, String(v)); written.push(k); return true; },
        remove(k) { m.delete(k); return Promise.resolve(); }
    };
    return { ctrl: C.createThemeController({ storage, getRoots: () => [el], doc: null }), el, written };
}

/* ---------------------------------------------------------------- A 真源对齐 */
test('A1 热区下限不是另抄一个 44，而是与 baseline 同源', () => {
    assert.equal(F.TARGET_MIN_PX, 44);
    assert.equal(F.TARGET_MIN_PX, TB.DEFAULT_READABILITY_SETTINGS.touchTargetMinPx);
});
test('A2 窄屏档位问 layout-breaks（同一组断点，不另写一套）', () => {
    assert.equal(typeof LB.BREAKPOINTS.compactMax, 'number');
    assert.equal(F.narrowOf({ viewportWidth: LB.BREAKPOINTS.compactMax, contentWidth: 1 }).tier, 'compact');
    assert.equal(F.narrowOf({ viewportWidth: LB.BREAKPOINTS.compactMax + 1, contentWidth: 1 }).tier, 'standard');
    assert.equal(F.narrowOf({ viewportWidth: LB.BREAKPOINTS.wideMin, contentWidth: 1 }).tier, 'wide');
});
test('A3 对比度门槛从主题体系面来，本面不另立一套数字', () => {
    const cp = F.contrastOfPage(TT.createTheme({ mode: 'dark' }), { mode: 'normal' });
    assert.equal(cp.tier, 'normal');
    const line = FACE_SRC.indexOf("from './theme-system-face.js'");
    assert.ok(line > 0, '面没有引主题体系面');
    assert.ok(codeOnly(FACE_SRC).includes('contrastOf'), '面里没有 contrastOf');
    assert.ok(!/relativeLuminance|luminanceOf/.test(FACE_CODE), '面里自己又写了一份亮度计算');
    assert.equal(TS.CONTRAST_GATES.normal, 4.5);
});

/* ---------------------------------------------------------------- B 名字 */
test('B1 四种来源逐级取，且优先级是 aria-label 先', () => {
    assert.equal(F.nameOf({ ariaLabel: '返回', text: '回' }).source, 'aria-label');
    assert.equal(F.nameOf({ ariaLabelledBy: 'x', text: '回' }).source, 'aria-labelledby');
    assert.equal(F.nameOf({ text: '发送' }).source, 'text');
    assert.equal(F.nameOf({ title: '关闭' }).source, 'title');
});
test('B2 title 算有名字，但必须标成弱来源（部分读屏不读它）', () => {
    const r = F.nameOf({ title: '关闭' });
    assert.equal(r.state, 'named');
    assert.equal(r.weak, true);
    assert.ok(r.line.includes('部分读屏不读它'));
});
test('B3 纯图标无名要说出「读屏读成一个没有名字的按钮」', () => {
    const r = F.nameOf({ iconOnly: true, clickable: true, tag: 'button' });
    assert.equal(r.state, 'no-name');
    assert.ok(r.line.includes('没有名字'));
});
test('B4 负控制：空白 aria-label 不算名字（否则等于假无障碍）', () => {
    const r = F.nameOf({ ariaLabel: '   ', iconOnly: true, clickable: true });
    assert.equal(r.state, 'no-name');
});

/* ---------------------------------------------------------------- C 键盘 */
test('C1 原生可控元素不带 tabindex 也在序列里：判 ok', () => {
    const r = F.keyboardOf({ nodes: [{ tag: 'button', clickable: true, tabIndex: null, native: true }] });
    assert.equal(r.state, 'ok');
    assert.equal(r.unreachable.length, 0);
});
test('C2 tabindex=-1 的可点元素是「点击能用、键盘够不着」', () => {
    const r = F.keyboardOf({ nodes: [{ tag: 'div', clickable: true, tabIndex: -1 }] });
    assert.equal(r.state, 'unreachable');
    assert.equal(r.unreachable.length, 1);
    assert.ok(r.unreachable[0].why.includes('键盘够不着'));
});
test('C3 正 tabindex 是插队，与够不着分开报', () => {
    const r = F.keyboardOf({ nodes: [{ tag: 'button', clickable: true, tabIndex: 2, native: true }] });
    assert.equal(r.state, 'order-broken');
    assert.equal(r.orderBroken.length, 1);
    assert.equal(r.unreachable.length, 0);
});
test('C4 非原生又没有 tabindex：也算够不着', () => {
    const r = F.keyboardOf({ nodes: [{ tag: 'div', clickable: true, tabIndex: null, native: false }] });
    assert.equal(r.state, 'unreachable');
});
test('C5 焦点环变量没读到要说出来，且没元素时是 unmeasured 不是 ok', () => {
    assert.ok(F.keyboardOf({ nodes: [{ tag: 'button', clickable: true, tabIndex: 0, native: true }], focusRing: false }).ringMissing);
    assert.equal(F.keyboardOf({ nodes: [] }).state, 'unmeasured');
});

/* ---------------------------------------------------------------- D 热区 */
test('D1 44 是边界：44 判 ok，43.9 判 small', () => {
    assert.equal(F.targetOf({ width: 44, height: 44 }).state, 'ok');
    assert.equal(F.targetOf({ width: 43.9, height: 44 }).state, 'small');
});
test('D2 缺一半不许判达标（不是 ok，也不是 small）', () => {
    const r = F.targetOf({ width: 44, height: null });
    assert.equal(r.state, 'unmeasured');
    assert.ok(r.line.includes('缺一半不许判达标'));
});
test('D3 宽高都没量到是 unmeasured，且不许写成 0px', () => {
    const r = F.targetOf({});
    assert.equal(r.state, 'unmeasured');
    assert.equal(r.width, null);
    assert.equal(r.height, null);
});
test('D4 一屏汇总：小的逐条点名，没量到的单列不混进「小」', () => {
    const r = F.targetsOf({ nodes: [
        { tag: 'button', clickable: true, width: 24, height: 24 },
        { tag: 'button', clickable: true, width: 44, height: 44 },
        { tag: 'a', clickable: true, width: 48, height: null }
    ] });
    assert.equal(r.total, 3);
    assert.equal(r.small.length, 1);
    assert.equal(r.unmeasured, 1);
    assert.equal(r.ok, 1);
    assert.equal(r.state, 'small');
});
test('D5 负控制：非可点元素不进热区统计（否则整屏全是「小」）', () => {
    const r = F.targetsOf({ nodes: [{ tag: 'div', clickable: false, width: 10, height: 10 }] });
    assert.equal(r.state, 'unmeasured');
    assert.equal(r.total, 0);
});

/* ---------------------------------------------------------------- E 对比 */
test('E1 文字与非文字的门槛不同，缺口要分开数', () => {
    const r = F.contrastOfPage(TT.createTheme({ mode: 'dark' }), { mode: 'normal' });
    assert.equal(r.state, 'below');
    assert.equal(r.textFails.length, 0, '文字对本来达标');
    assert.equal(r.softFails.length, 1, '分隔线没到 3:1 应算进非文字缺口');
    assert.equal(r.softFails[0].b, 'divider');
});
test('E2 没有可算的令牌对是 unmeasured，不写「都达标」', () => {
    const r = F.contrastOfPage({ tokens: {} }, { mode: 'normal' });
    assert.equal(r.state, 'unmeasured');
    assert.ok(r.line.includes('没量到'));
});
test('E3 高对比档门槛翻到 7 / 4.5（同一次调用就走完，不另开一条链路）', () => {
    /* 同一套「普通档」令牌换到高对比门槛下看：文字还够（7 里的 15.68 也够），
     *   但分隔线会露出缺口 —— 这正说明两档门槛确实是两个数，不是同一个阈值换个名。 */
    const r = F.contrastOfPage(TT.createTheme({ mode: 'dark' }), { mode: 'high' });
    assert.equal(r.tier, 'high');
    assert.equal(r.pairs, 5);
    assert.equal(r.textFails.length, 0);
    assert.ok(r.softFails.length >= 1, '普通档分隔线在高对比门槛下没露出缺口');
    assert.equal(r.softFails[0].gate, 4.5);
});

/* ---------------------------------------------------------------- F 窄屏 */
test('F1 视口宽读不到是 unmeasured，档位必须是 null（绝不回落 375）', () => {
    const r = F.narrowOf({ contentWidth: 400 });
    assert.equal(r.state, 'unmeasured');
    assert.equal(r.tier, null);
    assert.equal(r.viewportWidth, null);
});
test('F2 溢出量就是内容减视口，且点名差多少像素', () => {
    const r = F.narrowOf({ viewportWidth: 320, contentWidth: 361 });
    assert.equal(r.state, 'overflow');
    assert.equal(r.overflowPx, 41);
    assert.ok(r.line.includes('横向溢出 41px'));
});
test('F3 装得下判 ok，并报 320 / 360 / 375 三档', () => {
    const r = F.narrowOf({ viewportWidth: 375, contentWidth: 360 });
    assert.equal(r.state, 'ok');
    assert.ok(r.line.includes('320'));
    assert.ok(r.line.includes('360'));
    assert.ok(r.line.includes('375'));
});
test('F4 内容宽没量到但视口有：判 unmeasured（不是 ok）', () => {
    assert.equal(F.narrowOf({ viewportWidth: 360 }).state, 'unmeasured');
});

/* ---------------------------------------------------------------- G 汇总 */
test('G1 五个出口键都在，总判三态闭集', () => {
    const c = F.contractOf({ nodes: [], viewportWidth: 360, contentWidth: 360 });
    ['names', 'keyboard', 'targets', 'contrast', 'narrow'].forEach((k) => assert.ok(k in c.exits, '少了出口 ' + k));
    assert.ok(['ok', 'gaps', 'unmeasured'].includes(c.verdict));
    assert.equal(F.A11Y_EXITS.length, 6);
});
test('G2 有缺口不清零：无名 + 够不着 + 小热区都进 gapNow', () => {
    const c = F.contractOf({
        nodes: [{ tag: 'div', clickable: true, tabIndex: -1, iconOnly: true, width: 20, height: 20 }],
        viewportWidth: 360, contentWidth: 360
    });
    assert.equal(c.verdict, 'gaps');
    assert.ok(c.gapNow.includes('names'));
    assert.ok(c.gapNow.includes('keyboard'));
    assert.ok(c.gapNow.includes('targets'));
});
test('G3 什么都没量到判 unmeasured，行文必须说「这不是都达标」', () => {
    const c = F.contractOf({ nodes: [] });
    assert.equal(c.verdict, 'unmeasured');
    assert.ok(c.line.includes('不是「都达标」'));
});
test('G4 行是五行，键与出口一一对应（卡片就按这几行画）', () => {
    const c = F.contractOf({ nodes: [{ tag: 'button', clickable: true, tabIndex: 0, native: true, width: 44, height: 44, text: '好' }], viewportWidth: 360, contentWidth: 360 });
    assert.equal(c.rows.length, 5);
    assert.deepEqual(c.rows.map((r) => r.key), ['names', 'keyboard', 'targets', 'contrast', 'narrow']);
});

/* ---------------------------------------------------------------- H 负控制 */
test('H1 把原生可控元素当「够不着」， 判据必须红', () => {
    const bad = F.keyboardOf({ nodes: [{ tag: 'button', clickable: true, tabIndex: null, native: true }] });
    assert.notEqual(bad.state, 'unreachable', '原生 button 被判成键盘够不着了');
});
test('H2 把「缺一半」当「够大」， 判据必须红', () => {
    assert.notEqual(F.targetOf({ width: 44, height: null }).state, 'ok');
    assert.notEqual(F.targetOf({ width: 44, height: null }).state, 'small');
});
test('H3 把「视口没量到」当 ok，判据必须红（这就是「没读数画成达标」）', () => {
    const c = F.contractOf({ nodes: [{ tag: 'button', clickable: true, tabIndex: 0, native: true, width: 44, height: 44, text: '好' }], viewportWidth: null, contentWidth: 300 });
    assert.notEqual(c.verdict, 'ok');
    assert.ok(c.unknownNow.includes('narrow'));
});
test('H4 面自检真跑且全绿', () => {
    const r = F.a11yContractSelfCheck();
    assert.equal(r.ok, true, '面自检有红：' + JSON.stringify(r.bad));
});
test('H5 量测口自检真跑且全绿', () => {
    const r = P.a11yProbeSelfCheck();
    assert.equal(r.ok, true, '量测口自检有红：' + JSON.stringify(r.bad));
});

/* ---------------------------------------------------------------- I 真接线 */
test('I1 假 doc 真走一遍：视口 / 内容 / 焦点环 / 元素数都量到', () => {
    const p = P.probeA11yPage(fakeDoc({
        innerWidth: 360, clientWidth: 360, scrollWidth: 372, bodyScrollWidth: 372, focusRing: '#8ab4ff',
        els: [fakeEl({ tag: 'BUTTON', text: '返回', w: 48, h: 48 }), fakeEl({ tag: 'BUTTON', text: '', attrs: { 'aria-label': '返回' }, w: 24, h: 24 })]
    }));
    assert.equal(p.state, 'measured');
    assert.equal(p.viewportWidth, 360);
    assert.equal(p.contentWidth, 372);
    assert.equal(p.focusRing, true);
    assert.equal(p.nodes.length, 2);
    assert.equal(p.nodes[1].iconOnly, true);
    assert.equal(p.nodes[1].ariaLabel, '返回');
});
test('I2 没有 doc 时量测口交 null（不编视口宽、不编元素）', () => {
    const p = P.probeA11yPage(null);
    assert.equal(p.state, 'unmeasured');
    assert.equal(p.viewportWidth, null);
    assert.equal(p.nodes.length, 0);
    assert.ok(p.line.includes('不是「这屏没缺口」'));
});
test('I3 取 rect 抛错的元素不许被编成 0×0', () => {
    const p = P.probeA11yPage(fakeDoc({ innerWidth: 360, els: [fakeEl({ tag: 'BUTTON', text: '好', throwRect: true })] }));
    assert.equal(p.nodes[0].width, null);
    assert.equal(p.nodes[0].height, null);
    assert.equal(F.targetOf(p.nodes[0]).state, 'unmeasured');
});
test('I4 控制器交出的 themeModel 能直接喂给面判对比度（不是另造一份令牌）', () => {
    const { ctrl } = mkController();
    ctrl.start();
    const theme = ctrl.themeModel();
    assert.ok(theme && theme.tokens, '控制器没交出这一轮的主题对象');
    const r = F.contrastOfPage(theme, { mode: 'normal' });
    assert.equal(r.pairs, 5);
    assert.notEqual(r.state, 'unmeasured');
});
test('I5 诊断只把两边接起来：量测口与面各一处，诊断里不写判定', () => {
    assert.equal(countOf(DATA_CODE, 'probeA11yPage(doc)'), 1);
    assert.equal(countOf(DATA_CODE, 'contractOf('), 1);
    assert.equal(countOf(DATA_CODE, 'a11yContract: a11yContractSc'), 1);
});
test('I6 卡片真挂在渲染里，且读不到时写「没量到」', () => {
    assert.equal(countOf(VIEW_CODE, '_a11yContractHtml('), 2);
    assert.ok(VIEW_CODE.includes('无障碍契约（名字 / 键盘 / 44px / 对比 / 窄屏）'));
    const html = new V({})._a11yContractHtml(null);
    assert.ok(html.includes('没量到'));
    assert.ok(html.includes('不是「这屏没问题」'));
});

/* ---------------------------------------------------------------- J 防死面 */
test('J1 面与量测口的出口逐个有人调（防「只有定义的死方法」）', () => {
    const consumers = FACE_CODE + PROBE_CODE + DATA_CODE + VIEW_CODE;
    ['nameOf', 'keyboardOf', 'targetOf', 'targetsOf', 'contrastOfPage', 'narrowOf', 'contractOf', 'a11yContractSelfCheck']
        .forEach((n) => assert.ok(consumers.includes(n), '面的出口 ' + n + ' 没有任何消费方'));
    ['probeA11yPage', 'a11yProbeSelfCheck']
        .forEach((n) => assert.ok(consumers.includes(n), '量测口的出口 ' + n + ' 没有任何消费方'));
    assert.ok(DATA_CODE.includes('probeA11yPage'), '诊断没有调用量测口');
});
test('J2 两面自检都挂进了聚合自检（不是没人调的装饰）', () => {
    assert.ok(INDEX_SRC.includes("['_r28EO17', a11yContractSelfCheck]"));
    assert.ok(INDEX_SRC.includes("['_r28EO17p', a11yProbeSelfCheck]"));
});
test('J3 量测口只读：源码里没有写入类调用（不点、不改属性、不挂监听）', () => {
    ['addEventListener', '.click(', 'setAttribute', 'removeAttribute', 'style.'].forEach((bad) => {
        assert.equal(countOf(PROBE_CODE, bad), 0, '量测口里出现了写入类调用：' + bad);
    });
});
test('J4 假 doc 全链路：量到 1 个小热区 + 1 个无名，gaps，且各行文案都在', () => {
    const p = P.probeA11yPage(fakeDoc({
        innerWidth: 360, scrollWidth: 360, bodyScrollWidth: 360, focusRing: '#8ab4ff',
        els: [fakeEl({ tag: 'BUTTON', text: '', w: 24, h: 24 })]
    }));
    const c = F.contractOf({ nodes: p.nodes, viewportWidth: p.viewportWidth, contentWidth: p.contentWidth, focusRing: p.focusRing }, { theme: TT.createTheme({ mode: 'dark' }) });
    assert.equal(c.verdict, 'gaps');
    assert.ok(c.rows.some((r) => r.key === 'targets' && r.line.includes('小的')));
    assert.ok(c.rows.some((r) => r.key === 'narrow' && r.line.includes('没有横向溢出')));
});