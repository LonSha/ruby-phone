/**
 * tests/theme-system.test.mjs — [R28-EO16] 主题体系
 *   令牌 / 明暗 / 高对比 / 预览 / 持久化 / 迁移 + 真接线
 *
 * 十组：
 *   A 真源对齐、B 令牌闭集、C 明暗五来源、D 双门槛、E 高对比抬法与复核、
 *   F 预览零副作用、G 持久化三态、H 迁移四态、I 真接线（真跑控制器）、J 防死面与诊断卡。
 *
 * 本文件**真跑**：面函数全部真调；控制器用一份内存 storage + 一个假节点真跑
 *   start / apply / preview，所以「高对比真的把令牌抬了」「迁移真的只写一条 schema」
 *   有执行证据，不是读源码猜的。
 * 不测真机：真浏览器里的 matchMedia / 真实宿主明暗本测试量不到，也不假装量到了。
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const FACE_REL = 'config/theme-system-face.js';
const TOKENS_REL = 'config/theme-tokens.js';
const CTRL_REL = 'phone/theme-controller.js';
const DATA_REL = 'apps/diagnose/diagnose-data.js';
const VIEW_REL = 'apps/diagnose/diagnose-view.js';
const INDEX_REL = 'index.js';
const F = await import(pathToFileURL(join(ROOT, FACE_REL)).href);
const TT = await import(pathToFileURL(join(ROOT, TOKENS_REL)).href);
const C = await import(pathToFileURL(join(ROOT, CTRL_REL)).href);
const V = (await import(pathToFileURL(join(ROOT, VIEW_REL)).href)).default;
const FACE_SRC = readFileSync(join(ROOT, FACE_REL), 'utf8');
const CTRL_SRC = readFileSync(join(ROOT, CTRL_REL), 'utf8');
const DATA_SRC = readFileSync(join(ROOT, DATA_REL), 'utf8');
const VIEW_SRC = readFileSync(join(ROOT, VIEW_REL), 'utf8');
const INDEX_SRC = readFileSync(join(ROOT, INDEX_REL), 'utf8');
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
const CTRL_CODE = codeOnly(CTRL_SRC);
const DATA_CODE = codeOnly(DATA_SRC);
const VIEW_CODE = codeOnly(VIEW_SRC);
/* 一份内存 localStorage：控制器里高对比偏好与图标态都走它 */
function mkLocal() {
    const m = new Map();
    return {
        _m: m,
        getItem(k) { return m.has(k) ? m.get(k) : null; },
        setItem(k, v) { m.set(k, String(v)); },
        removeItem(k) { m.delete(k); }
    };
}
globalThis.localStorage = mkLocal();
/* 一份内存 storage + 写点记账：真 get / set，写一次记一笔 */
function mkStorage(seed) {
    const m = new Map(Object.entries(seed || {}));
    const written = [];
    return {
        _m: m,
        written,
        storage: {
            get(k, d) { return m.has(k) ? m.get(k) : (d === undefined ? null : d); },
            set(k, v) { m.set(k, String(v)); written.push(k); return true; },
            remove(k) { m.delete(k); return Promise.resolve(); }
        },
        keys() { return Array.from(m.keys()).sort(); }
    };
}
/* 一个假节点：只实现 apply 真正用到的那几件（setAttribute / classList / style.setProperty） */
function mkEl() {
    const props = {};
    return {
        _attrs: {},
        _p: props,
        setAttribute(k, v) { this._attrs[k] = String(v); },
        removeAttribute(k) { delete this._attrs[k]; },
        classList: { _s: new Set(), add(c) { this._s.add(c); }, remove(c) { this._s.delete(c); }, push(c) { this._s.add(c); }, contains(c) { return this._s.has(c); } },
        style: {
            setProperty(k, v) { props[k] = v; },
            removeProperty(k) { delete props[k]; },
            getPropertyValue(k) { return props[k] == null ? '' : props[k]; }
        }
    };
}
function mkController(seed) {
    const box = mkStorage(seed);
    const el = mkEl();
    const ctrl = C.createThemeController({ storage: box.storage, getRoots: () => [el], doc: null });
    return { ctrl, el, box };
}

/* ---------------------------------------------------------------- A 真源对齐 */
test('A1 面的四张闭集与控制器导出的同名常量逐项一致', () => {
    assert.deepEqual(F.SCHEMES.slice(), C.SCHEMES.slice());
    assert.deepEqual(F.PACKS.slice(), C.PACKS.slice());
    assert.deepEqual(F.ACCENTS.slice(), C.ACCENTS.slice());
    assert.deepEqual(F.ICON_STYLES.slice(), C.ICON_STYLES.slice());
});
test('A2 令牌清单不是面里另抄一份，而是与 theme-tokens.js 同源', () => {
    assert.deepEqual(F.SEMANTIC_TOKENS.slice(), TT.SEMANTIC_TOKENS.slice());
    assert.deepEqual(F.APPEARANCE_TOKENS.slice(), TT.APPEARANCE_TOKENS.slice());
    assert.deepEqual(F.TOKEN_PAIRS.map((p) => p.slice()), TT.CONTRAST_PAIRS.slice(0, 2).map((p) => [p.bg, p.fg]));
});
test('A3 控制器真引了面的七个判据（不是自己再算一遍）', () => {
    const at = CTRL_CODE.indexOf("from '../config/theme-system-face.js'");
    assert.ok(at > 0, '控制器没有引主题体系面');
    const seg = CTRL_CODE.slice(Math.max(0, at - 400), at);
    ['tokenOf', 'schemeOf', 'contrastOf', 'highContrastOf', 'previewOf', 'persistOf', 'migrateOf', 'THEME_STATE_VERSION']
        .forEach((n) => assert.ok(seg.includes(n), '面的出口 ' + n + ' 没被控制器引入'));
});
test('A4 结构版本与九条键对得上（迁移只认这九条）', () => {
    assert.equal(F.THEME_STATE_VERSION, 4);
    ['phone-theme-scheme', 'phone-theme-pack', 'phone-theme-accent', 'phone-icon-style', 'phone-refresh-v4',
        'phone-theme-seed', 'phone-ios-version', 'phone-ds-version', 'phone-ui-version', 'phone-theme-schema']
        .forEach((k) => assert.ok(CTRL_CODE.includes("'" + k + "'"), '控制器 KEYS 少了 ' + k));
    assert.ok(FACE_CODE.includes("'phone-theme-scheme'"), '面里的持久化键名与控制器不同源');
    assert.ok(FACE_CODE.includes('THEME_STATE_VERSION = 4'), '面里没有结构版本号');
});

/* ---------------------------------------------------------------- B 令牌闭集 */
test('B1 齐全就是 ok（一个不缺、一个不非法）', () => {
    const r = F.tokenOf(TT.createTheme({ mode: 'dark' }));
    assert.equal(r.state, 'ok');
    assert.equal(r.missing.length, 0);
    assert.equal(r.invalid.length, 0);
    assert.equal(r.total, F.SEMANTIC_TOKENS.length + F.APPEARANCE_TOKENS.length);
});
test('B2 缺项就是 incomplete 并点名，成对的只给一半要单列', () => {
    const r = F.tokenOf({ tokens: { surface: '#000000' } });
    assert.equal(r.state, 'incomplete');
    assert.ok(r.missing.includes('onSurface'));
    assert.ok(r.missingPair.some((x) => x.includes('onSurface')), '成对的一半没被单列');
});
test('B3 非法颜色单列 invalid，且不静默替换成默认', () => {
    const theme = TT.createTheme({ mode: 'dark' });
    theme.tokens.onSurface = 'notacolor';
    const r = F.tokenOf(theme);
    assert.equal(r.state, 'invalid');
    assert.deepEqual(r.invalid, ['onSurface']);
    assert.equal(theme.tokens.onSurface, 'notacolor', '校验器把值改掉了');
});
test('B4 白名单外的键不重复报（那是 createTheme 的 rejected 管的）', () => {
    const theme = TT.createTheme({ mode: 'dark' });
    theme.tokens.bogus = 1;
    const r = F.tokenOf(theme);
    assert.equal(r.state, 'ok');
    assert.equal(r.invalid.length, 0);
});
test('B5 负控制：shadow 是整条 CSS 阴影串，不是颜色，不许被判非法', () => {
    const r = F.tokenOf({ tokens: { surface: '#000000', onSurface: '#ffffff', shadow: '0 1px 2px rgba(0,0,0,0.3)' } });
    assert.equal(r.invalid.indexOf('shadow'), -1, 'shadow 又被当成颜色判了');
    const line = FACE_CODE.split('\n').find((l) => l.includes('const COLOR_TOKEN ='));
    assert.ok(line && !line.includes('shadow'), 'COLOR_TOKEN 里又混进了 shadow');
});

/* ---------------------------------------------------------------- C 明暗五来源 */
test('C1 用户选了就按用户（source=user）', () => {
    const r = F.schemeOf('light', 'dark', 'dark');
    assert.equal(r.decision, 'light');
    assert.equal(r.source, 'user');
    assert.equal(r.known, true);
});
test('C2 用户 auto 时先问宿主（source=host）', () => {
    const r = F.schemeOf('auto', 'light', 'dark');
    assert.equal(r.decision, 'light');
    assert.equal(r.source, 'host');
});
test('C3 宿主读不到才跟随系统，并且行文说清是系统（source=media）', () => {
    const r = F.schemeOf('auto', null, 'light');
    assert.equal(r.decision, 'light');
    assert.equal(r.source, 'media');
    assert.ok(r.line.includes('系统'), '没写清这明暗是系统给的');
});
test('C4 宿主与系统都没给就是 unknown，known=false，且不许写成「跟随成功」', () => {
    const r = F.schemeOf('auto', null, null);
    assert.equal(r.source, 'unknown');
    assert.equal(r.known, false);
    assert.ok(r.line.includes('判不了'));
    assert.ok(r.line.includes('不是「跟随成功」'), '没说清这是猜的');
});
test('C5 存了个认不出的值是回落，不是用户的选择（行文要有这一句）', () => {
    const r = F.schemeOf('teal', 'light', 'light');
    assert.equal(r.source, 'bad-pref');
    assert.equal(r.rejected, 'teal');
    assert.ok(r.line.includes('回落，不是用户的选择'));
});

/* ---------------------------------------------------------------- D 双门槛 */
test('D1 文字对按 4.5:1 判；深色基线的分隔线本来就低于 3:1，要如实报', () => {
    const r = F.contrastOf(TT.createTheme({ mode: 'dark' }), { mode: 'normal' });
    const textPairs = r.pairs.filter((p) => p.gate === 4.5);
    assert.equal(textPairs.length, 3, '文字对数量不对');
    textPairs.forEach((p) => assert.ok(p.ok, p.a + '/' + p.b + ' 文字对比度没达标'));
    assert.equal(r.state, 'below');
    assert.equal(r.fails.length, 1);
    assert.equal(r.fails[0].b, 'divider');
    assert.equal(r.fails[0].gate, 3);
    assert.ok(r.fails[0].ratio < 3);
});
test('D2 高对比档：文字 7:1、非文字 4.5:1（两档门槛不是同一个数）', () => {
    const hc = F.highContrastOf(TT.createTheme({ mode: 'dark' }));
    const divider = hc.audit.pairs.find((p) => p.b === 'divider');
    const text = hc.audit.pairs.find((p) => p.a === 'surface' && p.b === 'onSurface');
    assert.equal(text.gate, 7);
    assert.equal(divider.gate, 4.5);
    assert.equal(hc.audit.gate, 7);
});
test('D3 没有可算的令牌对是 unmeasured，不是「都达标」', () => {
    const r = F.contrastOf({ tokens: {} }, { mode: 'normal' });
    assert.equal(r.state, 'unmeasured');
    assert.ok(r.line.includes('不是「都达标」'));
});
test('D4 非文字门槛表已导出且就是 3 / 4.5', () => {
    assert.equal(F.NON_TEXT_GATES.normal, 3);
    assert.equal(F.NON_TEXT_GATES.high, 4.5);
    assert.equal(F.CONTRAST_GATES.normal, 4.5);
    assert.equal(F.CONTRAST_GATES.high, 7);
});

/* ---------------------------------------------------------------- E 高对比 */
test('E1 深色档抬完复核达标：state=ok 且 fails 为空', () => {
    const hc = F.highContrastOf(TT.createTheme({ mode: 'dark' }));
    assert.equal(hc.state, 'ok');
    assert.equal(hc.audit.state, 'ok');
    assert.equal(hc.audit.fails.length, 0);
});
test('E2 正文与次要文字被抬到纯白（深色）/ 纯黑（浅色）', () => {
    const dark = F.highContrastOf(TT.createTheme({ mode: 'dark' }));
    assert.equal(dark.tokens.onSurface, '#ffffff');
    const light = F.highContrastOf(TT.createTheme({ mode: 'light' }));
    assert.equal(light.tokens.onSurface, '#000000');
});
test('E3 玻璃去半透明（强光下半透明等于没有边界）', () => {
    const dark = F.highContrastOf(TT.createTheme({ mode: 'dark' }));
    assert.ok(!/,0\.\d+\)/.test(dark.tokens.glass), '玻璃还是半透明的：' + dark.tokens.glass);
    assert.ok(/1\)$/.test(dark.tokens.glass));
});
test('E4 边框宽度被抬到高对比下限（不是只加一个类名）', () => {
    const base = TT.createTheme({ mode: 'dark' });
    assert.equal(base.tokens.borderWidth, 1);
    const dark = F.highContrastOf(base);
    assert.ok(dark.tokens.borderWidth >= F.HIGH_CONTRAST_BORDER);
    assert.equal(dark.tokens.borderWidth, 2);
    assert.equal(base.tokens.borderWidth, 1, '抬令牌时把原主题改掉了');
});
test('E5 这组底色给不出 7:1 就 partial，并指向「改底色而不是改字色」', () => {
    const hc = F.highContrastOf(TT.createTheme({ mode: 'light' }));
    assert.equal(hc.state, 'partial');
    assert.ok(hc.audit.fails.length >= 1);
    assert.ok(hc.line.includes('改底色而不是改字色'));
});

/* ---------------------------------------------------------------- F 预览 */
test('F1 预览不改正式状态、不写盘', () => {
    const state = { scheme: 'dark', tokens: { surface: '#0f1115', onSurface: '#e8eaed' } };
    const before = JSON.stringify(state);
    const pv = F.previewOf(state, { tokens: { surface: '#ffffff', onSurface: '#111111' } });
    assert.equal(pv.mutated, false);
    assert.equal(pv.writes, false);
    assert.equal(JSON.stringify(state), before);
});
test('F2 stateAfter 是真深拷贝：改它不许反过来改到正式状态', () => {
    const state = { scheme: 'dark', tokens: { surface: '#0f1115' } };
    const pv = F.previewOf(state, { tokens: { surface: '#ffffff' } });
    assert.notEqual(pv.stateAfter, state, 'stateAfter 还是同一个对象引用');
    pv.stateAfter.scheme = 'light';
    assert.equal(state.scheme, 'dark', '改预览结果把正式状态改了');
});
test('F3 预览也量对比度（不是只画个色块）', () => {
    const pv = F.previewOf({ scheme: 'dark' }, { tokens: TT.createTheme({ mode: 'dark' }).tokens });
    assert.equal(pv.audit.pairs.length, 5);
    assert.ok(typeof pv.line === 'string' && pv.line.length > 0);
});

/* ---------------------------------------------------------------- G 持久化三态 */
test('G1 一条都没读到是 absent，行文说「没读过」而不是「就是默认值」', () => {
    const r = F.persistOf({});
    assert.equal(r.state, 'absent');
    assert.ok(r.line.includes('没读过'));
});
test('G2 四条键都在白名单内就是 ok', () => {
    const r = F.persistOf({ scheme: 'dark', pack: 'obsidian', accent: 'iris', icons: 'clear' });
    assert.equal(r.state, 'ok');
    assert.equal(Object.keys(r.values).length, 4);
    assert.equal(r.rejected.length, 0);
});
test('G3 白名单外的值单列 rejected，且不进 values（不许当成默认值交出去）', () => {
    const r = F.persistOf({ scheme: 'zzz', pack: 'default' });
    assert.equal(r.state, 'malformed');
    assert.deepEqual(r.rejected, ['scheme=zzz']);
    assert.equal(r.values.scheme, undefined);
    assert.ok(r.line.includes('保留原值不覆盖'));
});
test('G4 认不出的一个都不许出现在 values 里', () => {
    const r = F.persistOf({ pack: 'nope' });
    assert.equal(r.state, 'malformed');
    assert.equal(Object.keys(r.values).length, 0);
});

/* ---------------------------------------------------------------- H 迁移四态 */
test('H1 全新档从 v0 补到 v4，且补的键逐条说得出来', () => {
    const m = F.migrateOf({});
    assert.equal(m.from, 0);
    assert.equal(m.to, 4);
    assert.equal(m.state, 'migrated');
    ['accent=default', 'icons=default', 'scheme=auto', 'refresh=1', 'schema=4']
        .forEach((k) => assert.ok(m.changed.includes(k), '没补 ' + k));
});
test('H2 已是 v4 幂等：第二次迁移 changed 必须为空', () => {
    const raw = { ds: '2', ui: '2', ios: '3', refresh: '1', scheme: 'dark', pack: 'default', accent: 'default', icons: 'default', schema: '4' };
    const m = F.migrateOf(raw);
    assert.equal(m.state, 'current');
    assert.equal(m.changed.length, 0);
    assert.equal(m.kept.length, 0);
});
test('H3 认不出的值进 kept 保留、状态 partial（迁移最贵的错是把用户的名字改掉）', () => {
    const m = F.migrateOf({ pack: 'obsidian', accent: 'hotpink', scheme: 'light' });
    assert.equal(m.state, 'partial');
    assert.equal(m.kept.length, 1);
    assert.equal(m.kept[0].key, 'accent');
    assert.equal(m.kept[0].value, 'hotpink');
    assert.ok(!m.changed.includes('accent=default'), '认不出的值被默认盖掉了');
});
test('H4 比代码还新的档：newer-than-code，不动它，也不许写成「已迁移」', () => {
    const m = F.migrateOf({ schema: '9' });
    assert.equal(m.state, 'newer-than-code');
    assert.equal(m.changed.length, 0);
    assert.ok(m.line.includes('不认识就不动它'));
});
test('H5 版本是推断出来的，行文必须写出依据（不编版本号）', () => {
    const m = F.migrateOf({ pack: 'obsidian', accent: 'iris' });
    assert.equal(m.from, 2);
    assert.ok(m.line.includes('依据：'));
    assert.ok(m.line.includes('accent'));
});

/* ---------------------------------------------------------------- I 真接线 */
test('I1 全新档启动后只写一条 schema（迁移真升版才写，不乱补键）', () => {
    const { ctrl, box } = mkController();
    ctrl.start();
    const m = ctrl.migration();
    assert.equal(m.state, 'migrated');
    assert.deepEqual(box.keys(), ['phone-theme-schema']);
    assert.equal(box._m.get('phone-theme-schema'), '4');
    assert.deepEqual(box.written, ['phone-theme-schema']);
});
test('I2 明暗读不到时交出的来源是 unknown（不是默默画深色还说自己跟随成功）', () => {
    const { ctrl } = mkController();
    const r = ctrl.start() || ctrl.apply();
    assert.equal(r.schemeSource, 'unknown');
    assert.equal(ctrl.themeFace().schemeSource, 'unknown');
});
test('I3 用户存了 light 就按用户，来源写 user', () => {
    const { ctrl } = mkController({ 'phone-theme-scheme': 'light' });
    const r = ctrl.start() || ctrl.apply();
    assert.equal(r.scheme, 'light');
    assert.equal(r.schemeSource, 'user');
});
test('I4 高对比开着时令牌真的抬上去（不是只加类名）', () => {
    const { ctrl, el } = mkController();
    const off = ctrl.start() || ctrl.apply();
    const inkOff = el._p['--rp-on-surface'];
    const divOff = el._p['--rp-divider'];
    globalThis.localStorage.setItem('trb_touch_readability_v1', JSON.stringify({ highContrast: true }));
    const on = ctrl.apply();
    assert.equal(off.highContrast, 'off');
    assert.equal(on.highContrast, 'ok');
    assert.notEqual(inkOff, el._p['--rp-on-surface'], '正文颜色一个令牌都没动');
    assert.notEqual(divOff, el._p['--rp-divider'], '分隔线一个令牌都没动');
    assert.equal(el._p['--rp-on-surface'], '#ffffff');
    globalThis.localStorage.removeItem('trb_touch_readability_v1');
});
test('I5 对比度与令牌闭集读数进了返回值（诊断才有东西可看）', () => {
    const { ctrl } = mkController();
    const r = ctrl.start() || ctrl.apply();
    assert.equal(r.tokenState, 'ok');
    assert.equal(r.contrast, 'below');
    assert.ok(r.contrastLine.includes('分隔线') || r.contrastLine.includes('divider'));
});
test('I6 schema 只有一处写点（第二次启动不会重复写盘）', () => {
    assert.equal(countOf(CTRL_CODE, 'set(KEYS.schema'), 1);
    const { ctrl, box } = mkController();
    ctrl.start();
    const first = box.written.slice();
    ctrl.start();
    assert.deepEqual(first, ['phone-theme-schema']);
    assert.deepEqual(box.written, first, '第二次启动又写盘了');
});
test('I7 预览出口真在：controller.preview 不改状态、不写盘', () => {
    const { ctrl, box } = mkController();
    ctrl.start();
    const wrote = box.written.slice();
    const pv = ctrl.preview({ tokens: { surface: '#ffffff', onSurface: '#111111' } });
    assert.equal(pv.mutated, false);
    assert.equal(pv.writes, false);
    assert.deepEqual(box.written, wrote, '预览写盘了');
    assert.equal(ctrl.themeFace().migration.state, 'migrated');
});
test('I8 面的自检真跑且全绿（aggregate 里挂着，不是没人调的装饰）', () => {
    const r = F.themeSystemSelfCheck();
    assert.equal(r.ok, true, '面自检没全绿：' + JSON.stringify(r.bad));
    assert.ok(INDEX_SRC.includes("['_r28EO16', themeSystemSelfCheck]"), '聚合自检没挂上主题体系面');
});

/* ---------------------------------------------------------------- J 防死面与诊断卡 */
test('J1 诊断只旁听控制器（读 themeFace / migration），不自己再算一遍', () => {
    assert.equal(countOf(DATA_CODE, 'themeFace()'), 1);
    assert.equal(countOf(DATA_CODE, 'migration()'), 1);
    assert.equal(countOf(DATA_CODE, 'contrastOf('), 0);
    assert.ok(DATA_CODE.includes('themeSystem: themeSc'));
});
test('J2 诊断卡真挂在渲染里（不是只写了个方法没人调）', () => {
    assert.equal(countOf(VIEW_CODE, '_themeSystemHtml('), 2);
    assert.ok(VIEW_CODE.includes('主题体系（明暗来源 / 高对比 / 结构迁移）'));
});
test('J3 负控制：读不到就是「还没起来」，不许画成「一切正常」', () => {
    const html = new V({})._themeSystemHtml(null);
    assert.ok(html.includes('还没起来'));
    assert.ok(html.includes('不是「主题一切正常」'));
    const noMig = new V({})._themeSystemHtml({ themeSystem: { schemeSource: 'unknown', highContrast: 'off', migration: null } });
    assert.ok(noMig.includes('还没跑过'));
    assert.ok(noMig.includes('不是「跟随成功」') || noMig.includes('判不了'));
});
test('J4 面与控制器的新出口逐个有人调（防「只有定义的死方法」）', () => {
    const consumers = CTRL_CODE + DATA_CODE + VIEW_CODE + INDEX_SRC;
    ['schemeOf', 'contrastOf', 'highContrastOf', 'previewOf', 'persistOf', 'migrateOf', 'tokenOf']
        .forEach((n) => assert.ok(consumers.includes(n), n + ' 没有任何消费方'));
    ['migration', 'themeFace', 'preview'].forEach((n) => {
        assert.ok(CTRL_CODE.includes(n + '(') || CTRL_CODE.includes(n + '()'), '控制器没有 ' + n + '()');
    });
    assert.ok(DATA_CODE.includes('themeFace()') || DATA_CODE.includes('migration()'));
});
