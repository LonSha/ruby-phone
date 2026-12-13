import { numOrNull } from './num-gate.js';
/**
 * config/theme-system-face.js — R28-EO16 主题体系面：
 *   令牌 / 明暗 / 高对比 / 预览 / 持久化 / 迁移
 *   [v4.222.0 · 主题在真机上「换了个寂寞」的另一半]
 *
 * 【这一包治的真欠账（修前读码取证）】
 *   主题这件东西，仓里已经有一整套：`config/theme-tokens.js`（令牌 + 两档基线 + 对比度审计）、
 *   `config/theme-pack.js`（预设 / 预览 / 回滚）、`phone/theme-controller.js`（下发 + 三条存储键）。
 *   但把这三处放在一起看，有四处是空的：
 *     ① **高对比只是加了个类名**：`config/touch-readability-baseline.js` 在高对比档只设
 *        `--phone-border-contrast` 与 `.high-contrast` 类，**令牌一点没动** —— 于是「开了高对比」
 *        与「没开」在颜色上完全一样，只有边框粗了半个像素；
 *     ② **明暗读不到就猜**：`theme-controller.resolveScheme()` 在 auto 下读不到宿主就
 *        `matchMedia` 兜底、再兜不住就 `'dark'` —— 猜完**不说这是猜的**，界面与诊断都看不出来；
 *     ③ **持久化没有三态**：四条键读不出来 / 值不在白名单里，一律静默回落默认，
 *        用户以为自己选的主题还在；
 *     ④ **没有迁移**：从 v2（accent）到 v3（icons / ios）到 v4（refresh）是逐版加键的，
 *        但没有一段代码把旧结构读成新结构 —— 旧档里认不出的值要么丢，要么被默认值盖掉。
 *
 * 【七个出口】
 *   tokenOf     令牌：闭集（语义 7 + 外观 5）、必成对、非法值单列（不静默替换）
 *   schemeOf    明暗：auto 要靠宿主 / 媒体，两者都读不到就 `unknown`（不编 dark）
 *   contrastOf  对比度：按档给阈值（普通 4.5:1 / 高对比 7:1），逐对列最低的那几对
 *   highContrastOf 高对比令牌：真的把令牌抬到达标，抬不到就如实说「这组底色给不出 7:1」
 *   previewOf   预览：纯函数沙箱，预览完状态逐字段不变（不改入参、不写盘）
 *   persistOf   持久化：ok / absent / malformed 三态 + 白名单外的值单列
 *   migrateOf   迁移：v0..v3 逐版补键，**认不出的值保留不丢**，且幂等
 *
 * 【三条纪律】
 *   ① 零副作用：不碰 DOM / storage / localStorage，不取墙钟；
 *   ② 不编：读不到写 unknown，给不出达标写 partial，都不写成 ok；
 *   ③ 不静默改用户的选值：白名单外的值进 rejected / kept，由人决定。
 * ============================================================ */

export const SEMANTIC_TOKENS = Object.freeze(['surface', 'surfaceAlt', 'onSurface', 'onSurfaceMuted', 'accent', 'divider', 'glass']);
export const APPEARANCE_TOKENS = Object.freeze(['radius', 'shadow', 'blur', 'borderWidth', 'focusRing']);
/** 必成对的令牌（底色与它上面的字）：只报其中一个等于没报。 */
export const TOKEN_PAIRS = Object.freeze([['surface', 'onSurface'], ['surfaceAlt', 'onSurfaceMuted']]);
/** 文字对比门槛：普通 4.5:1（WCAG AA），高对比 7:1（AAA）。 */
export const CONTRAST_GATES = Object.freeze({ normal: 4.5, high: 7 });
/** 非文字（分隔线 / 强调色）门槛：3:1（WCAG 非文本），高对比档抬到 4.5:1。
 *   为什么分开：把分隔线按 4.5:1 判，等于要求「分隔线比正文还显眼」，那条要求本身就是错的。 */
export const NON_TEXT_GATES = Object.freeze({ normal: 3, high: 4.5 });
export const SCHEMES = Object.freeze(['auto', 'light', 'dark']);
export const PACKS = Object.freeze(['default', 'obsidian', 'huawei', 'pixel', 'material-you']);
export const ACCENTS = Object.freeze(['default', 'ice', 'iris', 'rose', 'jade', 'amber', 'graphite']);
export const ICON_STYLES = Object.freeze(['default', 'dark', 'clear']);
/** 主题状态的现行结构版本（v4 = refresh 开关入档）。 */
export const THEME_STATE_VERSION = 4;
/** 高对比档的边框下限（1px 在真机上对色弱与强光环境不够）。 */
export const HIGH_CONTRAST_BORDER = 2;

function str(v) { return typeof v === 'string' ? v : (v === undefined || v === null ? '' : String(v)); }
function numOf(v) {
    /* [R29 收口] 纯转发到全仓唯一实现（原写法把 [] 读成 0、true 读成 1）。 */
    return numOrNull(v);
}
function isPlain(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
function hexToRgb(hex) {
    const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(str(hex).trim());
    if (!m) return null;
    let h = m[1];
    if (h.length === 3) h = h.charAt(0) + h.charAt(0) + h.charAt(1) + h.charAt(1) + h.charAt(2) + h.charAt(2);
    return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16) };
}
function rgbaOf(v) {
    const m = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+))?\s*\)$/i.exec(str(v).trim());
    if (!m) return null;
    return { r: Number(m[1]), g: Number(m[2]), b: Number(m[3]), a: m[4] === undefined ? 1 : Number(m[4]) };
}
function lumOf(c) {
    const f = function (x) { const v = x / 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
}
function ratioOf(a, b) {
    const ca = rgbaOf(a) || hexToRgb(a);
    const cb = rgbaOf(b) || hexToRgb(b);
    if (!ca || !cb) return null;
    const la = lumOf(ca);
    const lb = lumOf(cb);
    const hi = Math.max(la, lb);
    const lo = Math.min(la, lb);
    return Math.round(((hi + 0.05) / (lo + 0.05)) * 100) / 100;
}
const COLOR_TOKEN = { surface: 1, surfaceAlt: 1, onSurface: 1, onSurfaceMuted: 1, accent: 1, divider: 1, glass: 1, focusRing: 1 };

/* ------------------------------------------------------------------ 一、令牌 */
/**
 * 令牌闭集校验：缺项、多项、非法值各报各的。
 *
 * 关键三条：
 *   · 必成对的（surface 与 onSurface）只报一半等于没报 —— 单列 missingPair；
 *   · 颜色令牌必须是 hex 或 rgba，数值令牌必须是数 —— 非法的**单列 invalid，不静默替换成默认**；
 *   · 空对象不是「用默认主题」，是 `empty`（这一条最难被看见）。
 */
export function tokenOf(theme) {
    const t = isPlain(theme) ? theme : {};
    const tokens = isPlain(t.tokens) ? t.tokens : {};
    const mode = (t.mode === 'light') ? 'light' : 'dark';
    const all = SEMANTIC_TOKENS.concat(APPEARANCE_TOKENS);
    const missing = [];
    all.forEach(function (k) { if (!Object.prototype.hasOwnProperty.call(tokens, k)) missing.push(k); });
    const invalid = [];
    Object.keys(tokens).forEach(function (k) {
        if (all.indexOf(k) === -1) return; /* 白名单外的键由 createTheme 的 rejected 管，这里不重复报 */
        const v = tokens[k];
        if (COLOR_TOKEN[k]) {
            if (!(rgbaOf(v) || hexToRgb(v))) invalid.push(k);
        } else if (k === 'shadow') {
            if (!str(v).length) invalid.push(k);
        } else if (numOf(v) === null) {
            invalid.push(k);
        }
    });
    const missingPair = [];
    TOKEN_PAIRS.forEach(function (p) {
        const hasA = Object.prototype.hasOwnProperty.call(tokens, p[0]);
        const hasB = Object.prototype.hasOwnProperty.call(tokens, p[1]);
        if (hasA !== hasB) missingPair.push(p[0] + ' 与 ' + p[1]);
    });
    const total = all.length;
    const present = total - missing.length;
    let state = 'ok';
    if (present === 0) state = 'empty';
    else if (missing.length) state = 'incomplete';
    else if (invalid.length) state = 'invalid';
    const parts = [];
    if (state === 'empty') parts.push('令牌一个都没读到（这不是「用默认主题」，是「没读到」）');
    else {
        parts.push('令牌 ' + String(present) + '/' + String(total) + '（语义 ' + String(SEMANTIC_TOKENS.length) + ' + 外观 ' + String(APPEARANCE_TOKENS.length) + '）');
        if (missing.length) parts.push('缺 ' + String(missing.length) + ' 项：' + missing.slice(0, 4).join('、'));
        if (missingPair.length) parts.push('成对的只给了一半：' + missingPair.join('；'));
        if (invalid.length) parts.push('非法 ' + String(invalid.length) + ' 项：' + invalid.slice(0, 4).join('、') + '（不静默替换成默认）');
    }
    return { mode: mode, state: state, present: present, total: total, missing: missing, missingPair: missingPair, invalid: invalid, line: parts.join(' ｜ ') };
}

/* ------------------------------------------------------------------ 二、明暗 */
/**
 * 明暗判定：auto 必须有人替它回答，没人回答就 `unknown`。
 *
 * @param {string} pref 'auto' | 'light' | 'dark'
 * @param {string|null} host 宿主给的明暗（读不到传 null）
 * @param {string|null} media 媒体查询给的明暗（读不到传 null）
 */
export function schemeOf(pref, host, media) {
    const p = str(pref);
    if (p === 'light' || p === 'dark') {
        return { decision: p, source: 'user', known: true, line: '明暗：用户选了 ' + p };
    }
    if (p !== '' && p !== 'auto') {
        return { decision: 'dark', source: 'bad-pref', known: true, rejected: p, line: '明暗偏好「' + p + '」认不出（只认 auto / light / dark），已按深色画：这是回落，不是用户的选择' };
    }
    const h = str(host);
    if (h === 'light' || h === 'dark') return { decision: h, source: 'host', known: true, line: '明暗：跟随宿主（' + h + '）' };
    const m = str(media);
    if (m === 'light' || m === 'dark') return { decision: m, source: 'media', known: true, line: '明暗：宿主读不到，跟随系统（' + m + '）' };
    return { decision: 'dark', source: 'unknown', known: false, line: '明暗判不了：宿主与系统都没给出明暗（先按深色画，但这不是「跟随成功」）' };
}

/* ------------------------------------------------------------------ 三、对比度 */
/**
 * 对比度审计：按档给阈值，逐对算，达不到的单列。
 *
 * @param {object} theme createTheme 的产物（或至少带 tokens）
 * @param {{mode?: 'normal'|'high'}} [opts]
 */
export function contrastOf(theme, opts) {
    const o = isPlain(opts) ? opts : {};
    const tier = o.mode === 'high' ? 'high' : 'normal';
    const gate = CONTRAST_GATES[tier];
    const softGate = NON_TEXT_GATES[tier];
    const t = isPlain(theme) ? theme : {};
    const tokens = isPlain(t.tokens) ? t.tokens : {};
    const pairs = [];
    function push(a, b, why, g) {
        const r = ratioOf(tokens[a], tokens[b]);
        if (r === null) return;
        const bar = (typeof g === 'number') ? g : gate;
        pairs.push({ a: a, b: b, ratio: r, why: why, gate: bar, ok: r >= bar });
    }
    push('surface', 'onSurface', '正文');
    push('surface', 'onSurfaceMuted', '次要文字');
    push('surfaceAlt', 'onSurface', '卡片正文');
    push('surface', 'divider', '分隔线（要能看见）', softGate);
    push('surface', 'accent', '强调色（要能认出）', softGate);
    const fails = pairs.filter(function (p) { return !p.ok; });
    const min = pairs.length ? pairs.reduce(function (a, b) { return (a.ratio <= b.ratio ? a : b); }) : null;
    const state = pairs.length === 0 ? 'unmeasured' : (fails.length ? 'below' : 'ok');
    const parts = [];
    if (state === 'unmeasured') parts.push('对比度没量到（没有可算的令牌对：不是「都达标」）');
    else {
        parts.push('对比度（' + (tier === 'high' ? '高对比' : '普通') + '档，文字门槛 ' + String(gate) + ':1 / 非文字 ' + String(softGate) + ':1）：量了 ' + String(pairs.length) + ' 对，最低 ' + String(min.ratio) + ':1（' + min.a + ' 与 ' + min.b + '，门槛 ' + String(min.gate) + ':1）');
        if (fails.length) parts.push('低于各自门槛 ' + String(fails.length) + ' 对：' + fails.map(function (p) { return p.a + '/' + p.b + ' ' + String(p.ratio) + ':1 要 ' + String(p.gate) + ':1'; }).slice(0, 3).join('、'));
        else parts.push('全部达标');
    }
    return { tier: tier, gate: gate, pairs: pairs, fails: fails, min: min, state: state, line: parts.join(' ｜ ') };
}

/* ------------------------------------------------------------------ 四、高对比 */
/**
 * 高对比令牌：把令牌真的抬到达标。
 *
 * 抬法（写死，可复核）：
 *   ① `onSurface` / `onSurfaceMuted` 提到纯白（深色档）或纯黑（浅色档）；
 *   ② `divider` 提到与底色有 3:1（普通档连 1.5:1 都常没有）；
 *   ③ `glass` 的半透明**去掉**（半透明玻璃在强光下等于没有边界）；
 *   ④ `borderWidth` 抬到 HIGH_CONTRAST_BORDER；
 *   ⑤ `focusRing` 用强调色（焦点必须一眼能看见）。
 * 抬完之后**复核**：复核不过就 `partial`，如实说「这组底色给不出 7:1」，并给出「把底色换深/换浅」的建议，
 * 不许把「量不到」写成「达标」。
 */
export function highContrastOf(base) {
    const b = isPlain(base) ? base : {};
    const origin = isPlain(b.tokens) ? b.tokens : {};
    const mode = (b.mode === 'light') ? 'light' : 'dark';
    const ink = mode === 'light' ? '#000000' : '#ffffff';
    const inkMuted = mode === 'light' ? '#1a1a1a' : '#e6e6e6';
    const surface = str(origin.surface) || (mode === 'light' ? '#f6f7f9' : '#0f1115');
    const surfaceAlt = str(origin.surfaceAlt) || surface;
    const tokens = Object.assign({}, origin, {
        onSurface: ink,
        onSurfaceMuted: inkMuted,
        divider: inkMuted,
        glass: mode === 'light' ? 'rgba(255,255,255,1)' : 'rgba(22,26,33,1)',
        borderWidth: Math.max(HIGH_CONTRAST_BORDER, numOf(origin.borderWidth) === null ? 0 : Number(origin.borderWidth)),
        focusRing: str(origin.accent) || ink
    });
    const audit = contrastOf({ mode: mode, tokens: tokens }, { mode: 'high' });
    const state = audit.state === 'ok' ? 'ok' : 'partial';
    const parts = [];
    parts.push('高对比令牌已抬：正文 ' + ink + '、次要 ' + inkMuted + '、玻璃去半透明、边框 ' + String(tokens.borderWidth) + 'px');
    if (state === 'ok') parts.push('复核 ' + String(audit.pairs.length) + ' 对全部达到 ' + String(CONTRAST_GATES.high) + ':1');
    else if (audit.state === 'unmeasured') parts.push('复核没量到（没有可算的对），所以不能声称达标');
    else parts.push('复核仍有 ' + String(audit.fails.length) + ' 对低于 ' + String(CONTRAST_GATES.high) + ':1（' + audit.fails.map(function (p) { return p.a + '/' + p.b + ' ' + String(p.ratio) + ':1'; }).join('、') + '）：这组底色给不出，要改底色而不是改字色');
    return { mode: mode, state: state, tokens: tokens, audit: audit, line: parts.join(' ｜ ') };
}

/* ------------------------------------------------------------------ 五、预览 */
/**
 * 预览沙箱：给一个候选主题，算出「预览长什么样」，并且**不改正式状态、不写盘**。
 *
 * 返回里带 `stateAfter`（深拷贝一份正式状态）与 `mutated`（必须 false），
 * 调用方拿它做「预览完还能原样回去」的机检。
 */
export function previewOf(state, candidate) {
    const s = isPlain(state) ? state : {};
    const before = JSON.stringify(s);
    const cand = isPlain(candidate) ? candidate : {};
    const tokens = isPlain(cand.tokens) ? cand.tokens : {};
    const mode = (cand.mode === 'light') ? 'light' : (s.scheme === 'light' ? 'light' : 'dark');
    const audit = contrastOf({ mode: mode, tokens: tokens }, { mode: 'normal' });
    const after = JSON.stringify(s);
    const mutated = before !== after;
    const parts = [];
    parts.push(mutated ? '预览改动了正式状态（这是缺陷，不是预览）' : '预览没动正式状态（沙箱）');
    parts.push(audit.line);
    return {
        preview: { mode: mode, tokens: tokens },
        audit: audit,
        mutated: mutated,
        writes: false,
        /* [R28-EO16 复检] 这里必须**真深拷贝**：注释写着「深拷贝一份正式状态」，
         *   而早先直接返回同一个对象 —— 调用方改「预览结果」就等于改正式状态，
         *   于是「预览零副作用」这条判据会被调用方一句话废掉。 */
        stateAfter: JSON.parse(JSON.stringify(s)),
        line: parts.join(' ｜ ')
    };
}

/* ------------------------------------------------------------------ 六、持久化 */
/**
 * 持久化三态：ok / absent / malformed，白名单外的值单列 rejected。
 *
 * 最要紧的一条：**值认不出一律不说「就是默认」** —— 那会让用户以为自己的选择还在。
 */
export function persistOf(raw) {
    const r = isPlain(raw) ? raw : {};
    const keys = { scheme: 'phone-theme-scheme', pack: 'phone-theme-pack', accent: 'phone-theme-accent', icons: 'phone-icon-style' };
    const allow = { scheme: SCHEMES, pack: PACKS, accent: ACCENTS, icons: ICON_STYLES };
    const out = {};
    const rejected = [];
    let seen = 0;
    Object.keys(keys).forEach(function (k) {
        const v = r[k];
        if (v === undefined || v === null || v === '') return;
        seen += 1;
        const text = str(v);
        if (allow[k].indexOf(text) === -1) { rejected.push(k + '=' + text); return; }
        out[k] = text;
    });
    const state = (seen === 0) ? 'absent' : (rejected.length ? 'malformed' : 'ok');
    const parts = [];
    if (state === 'absent') parts.push('四条主题键一条都没读到（这不是「就是默认值」，是「没读过」）');
    else {
        parts.push('读到 ' + String(seen) + ' 条，白名单内 ' + String(Object.keys(out).length) + ' 条');
        if (rejected.length) parts.push('白名单外 ' + String(rejected.length) + ' 条：' + rejected.join('、') + '（保留原值不覆盖，由人决定）');
    }
    return { state: state, values: out, rejected: rejected, seen: seen, line: parts.join(' ｜ ') };
}

/* ------------------------------------------------------------------ 七、迁移 */
/**
 * 迁移：v0（全新）到 v1（pack）到 v2（+accent）到 v3（+icons / scheme）到 v4（+refresh）。
 *
 * 三条不许含混的：
 *   ① **认不出的值保留**（进 kept，不丢、不改成默认）—— 迁移最贵的错就是把用户的名字改掉；
 *   ② **幂等**：迁过再迁不再变（第二次调用 changed 必须是空）；
 *   ③ **不编版本**：没有版本字段时按「有哪些键」推断，推断结果里写清依据。
 */
export function migrateOf(raw, opts) {
    const o = isPlain(opts) ? opts : {};
    const r = isPlain(raw) ? raw : {};
    const target = numOf(o.target) === null ? THEME_STATE_VERSION : Number(o.target);
    const has = function (k) { return r[k] !== undefined && r[k] !== null && str(r[k]).length > 0; };
    let v = 0;
    const basis = [];
    if (has('pack')) { v = Math.max(v, 1); basis.push('有 pack 键'); }
    if (has('accent')) { v = Math.max(v, 2); basis.push('有 accent 键'); }
    if (has('icons') || has('scheme')) { v = Math.max(v, 3); basis.push('有 icons / scheme 键'); }
    if (has('refresh') || has('ui') || has('ios') || has('ds')) { v = Math.max(v, 4); basis.push('有 refresh / ui / ios / ds 键'); }
    if (numOf(r.schema) !== null) { v = Math.max(v, Number(r.schema)); basis.push('档里写了 schema=' + String(r.schema)); }
    if (v > target) {
        return { from: v, to: v, changed: [], kept: [], state: 'newer-than-code', line: '档里的结构版本（v' + String(v) + '）比本代码认识的（v' + String(target) + '）更新：不认识就不动它（不是「已迁移」）' };
    }
    const changed = [];
    const kept = [];
    const allow = { scheme: SCHEMES, pack: PACKS, accent: ACCENTS, icons: ICON_STYLES };
    Object.keys(allow).forEach(function (k) {
        if (!has(k)) return;
        const text = str(r[k]);
        if (allow[k].indexOf(text) === -1) kept.push({ key: k, value: text, why: '白名单外，迁移不改它' });
    });
    if (v < target) {
        /* 逐版补键：只补「结构里该有但没有的」，值一律给现行默认，并把补的键记进 changed。 */
        if (v < 2 && !has('accent')) changed.push('accent=default');
        if (v < 3 && !has('icons')) changed.push('icons=default');
        if (v < 3 && !has('scheme')) changed.push('scheme=auto');
        if (v < 4 && !has('refresh')) changed.push('refresh=1');
        changed.push('schema=' + String(target));
    }
    const state = kept.length ? 'partial' : (changed.length ? 'migrated' : 'current');
    const parts = [];
    parts.push('结构版本：档里是 v' + String(v) + (basis.length ? ('（依据：' + basis.join('、') + '）') : '（全新档，没有任何主题键）'));
    if (changed.length) parts.push('补上 ' + changed.join('、'));
    else parts.push('不需要补键');
    if (kept.length) parts.push('保留 ' + String(kept.length) + ' 个认不出的值：' + kept.map(function (x) { return x.key + '=' + x.value; }).join('、'));
    return { from: v, to: target, changed: changed, kept: kept, state: state, line: parts.join(' ｜ ') };
}

/* ------------------------------------------------------------------ 自检 */
export function themeSystemSelfCheck() {
    const bad = [];
    const ok = function (name, cond) { if (!cond) bad.push(name); };
    const dark = {
        mode: 'dark',
        tokens: {
            surface: '#0f1115', surfaceAlt: '#161a21', onSurface: '#e8eaed', onSurfaceMuted: '#9aa0a6',
            accent: '#5b8cff', divider: '#242a33', glass: 'rgba(22,26,33,0.72)',
            radius: 18, shadow: '0 8px 24px rgba(0,0,0,0.45)', blur: 18, borderWidth: 1, focusRing: '#8ab4ff'
        }
    };

    /* A 闭集 */
    ok('A1 语义令牌七项', SEMANTIC_TOKENS.length === 7);
    ok('A2 外观令牌五项', APPEARANCE_TOKENS.length === 5);
    ok('A3 门槛两档（4.5 / 7）', CONTRAST_GATES.normal === 4.5 && CONTRAST_GATES.high === 7);
    ok('A4 结构版本是 4', THEME_STATE_VERSION === 4);

    /* B 令牌 */
    const t1 = tokenOf(dark);
    ok('B1 齐全就是 ok', t1.state === 'ok' && t1.present === 12);
    const t2 = tokenOf({ mode: 'dark', tokens: { surface: '#000000' } });
    ok('B2 缺项就是 incomplete 并点名', t2.state === 'incomplete' && t2.missing.indexOf('onSurface') !== -1);
    const t2b = tokenOf({ mode: 'dark', tokens: { surface: '#000000', onSurface: '#ffffff' } });
    ok('B3 成对缺一半要报', t2b.missingPair.length === 0, '两个都给齐了不该报');
    const t2c = tokenOf({ mode: 'dark', tokens: { surface: '#000000' } });
    ok('B4 单给 surface 时成对检查能报', tokenOf({ mode: 'dark', tokens: { surface: '#000000', onSurface: '#fff', surfaceAlt: '#111' } }).missingPair.length === 1);
    const t3 = tokenOf({ mode: 'dark', tokens: Object.assign({}, dark.tokens, { surface: 'not-a-color' }) });
    ok('B5 非法颜色要单列', t3.state === 'invalid' && t3.invalid.indexOf('surface') !== -1);
    ok('B6 空令牌说「没读到」', tokenOf({ mode: 'dark', tokens: {} }).line.indexOf('没读到') !== -1);

    /* C 明暗 */
    ok('C1 用户选了就是用户', schemeOf('light', null, null).source === 'user');
    ok('C2 auto 跟宿主', schemeOf('auto', 'dark', 'light').source === 'host');
    ok('C3 宿主读不到跟系统', schemeOf('auto', null, 'light').source === 'media');
    const c4 = schemeOf('auto', null, null);
    ok('C4 都读不到写 unknown，不装跟随成功', c4.known === false && c4.source === 'unknown' && c4.line.indexOf('判不了') !== -1);
    ok('C5 非法偏好要说「这是回落」', schemeOf('system', null, null).line.indexOf('回落') !== -1);

    /* D 对比度 */
    const d1 = contrastOf(dark, { mode: 'normal' });
    /* 深色基线的**文字对**达标，但分隔线只有 1.x:1 —— 这是真读数，不许遮掩成「全部达标」。 */
    const d1Text = d1.fails.filter(function (p) { return p.gate === CONTRAST_GATES.normal; });
    ok('D1 深色基线的文字对达标', d1Text.length === 0);
    ok('D1b 分隔线低于 3:1 要如实报（基线本来就是这样）', d1.fails.some(function (p) { return p.a === 'surface' && p.b === 'divider'; }));
    ok('D2 高对比档同一组不达标（所以才有高对比令牌）', contrastOf(dark, { mode: 'high' }).state === 'below');
    ok('D3 没令牌对时不写「达标」', contrastOf({ tokens: {} }).state === 'unmeasured');
    ok('D4 最低的那对说得出来', d1.min && d1.min.ratio > 0 && d1.line.indexOf('最低') !== -1);

    /* E 高对比 */
    const e1 = highContrastOf(dark);
    ok('E1 高对比令牌复核通过（含分隔线）', e1.state === 'ok' && e1.audit.state === 'ok' && e1.audit.fails.length === 0);
    ok('E2 正文提到纯白', e1.tokens.onSurface === '#ffffff');
    ok('E3 玻璃去半透明', e1.tokens.glass.indexOf('0.72') === -1);
    ok('E4 边框抬到 2px', e1.tokens.borderWidth === 2);
    const e2 = highContrastOf({ mode: 'dark', tokens: Object.assign({}, dark.tokens, { surface: '#777777', surfaceAlt: '#777777' }) });
    ok('E5 给不出 7:1 时如实说 partial 并指向底色', e2.state === 'partial' && e2.line.indexOf('改底色') !== -1);

    /* F 预览 */
    const state = { scheme: 'dark', pack: 'obsidian' };
    const f1 = previewOf(state, dark);
    ok('F1 预览不动正式状态', f1.mutated === false && f1.writes === false);
    ok('F2 预览也量对比度（文字对达标即可，分隔线单独一节）', f1.audit.pairs.length === 5 && f1.audit.fails.every(function (p) { return p.gate !== CONTRAST_GATES.normal; }));
    ok('F3 预览返回的就是候选', f1.preview.tokens === dark.tokens);

    /* G 持久化 */
    const g1 = persistOf({ scheme: 'dark', pack: 'pixel', accent: 'ice', icons: 'dark' });
    ok('G1 白名单内就是 ok', g1.state === 'ok' && Object.keys(g1.values).length === 4);
    ok('G2 一条都没有是 absent，不是默认', persistOf({}).state === 'absent' && persistOf({}).line.indexOf('没读过') !== -1);
    const g3 = persistOf({ scheme: 'dark', pack: 'nebula' });
    ok('G3 白名单外单列 rejected', g3.state === 'malformed' && g3.rejected.length === 1);
    ok('G4 认不出的不许改成默认（values 里没有它）', !Object.prototype.hasOwnProperty.call(g3.values, 'pack'));

    /* H 迁移 */
    const h1 = migrateOf({});
    ok('H1 全新档是 v0 并补到 v4', h1.from === 0 && h1.to === 4 && h1.changed.length > 0);
    const h2 = migrateOf({ pack: 'obsidian', accent: 'iris' });
    ok('H2 老档推断 v2', h2.from === 2 && h2.state === 'migrated');
    const h3 = migrateOf({ schema: 4, pack: 'obsidian', accent: 'iris', icons: 'dark', scheme: 'auto', refresh: '1' });
    ok('H3 已是 v4 就不再变（幂等）', h3.state === 'current' && h3.changed.length === 0);
    const h4 = migrateOf({ pack: 'nebula' });
    ok('H4 认不出的值保留不丢', h4.kept.length === 1 && h4.kept[0].value === 'nebula' && h4.state === 'partial');
    const h5 = migrateOf({ schema: 9 });
    ok('H5 比代码新的档不动它', h5.state === 'newer-than-code');

    return { ok: bad.length === 0, bad: bad, sample: 'token=' + t1.state + ' scheme=' + c4.source + ' contrast=' + d1.state + ' high=' + e1.state + ' migrate=' + h2.state };
}

export default {
    SEMANTIC_TOKENS,
    APPEARANCE_TOKENS,
    TOKEN_PAIRS,
    CONTRAST_GATES,
    NON_TEXT_GATES,
    SCHEMES,
    PACKS,
    ACCENTS,
    ICON_STYLES,
    THEME_STATE_VERSION,
    HIGH_CONTRAST_BORDER,
    tokenOf,
    schemeOf,
    contrastOf,
    highContrastOf,
    previewOf,
    persistOf,
    migrateOf,
    themeSystemSelfCheck
};