/* ========================================================
 * config/a11y-contract-face.js — [R28-EO17] 无障碍契约面
 * --------------------------------------------------------
 * 【这一包要治的四处真缝（都是先读到现场才动手的）】
 *   ① **44px 只写在变量里，没有一处在量真元素**：`touch-readability-baseline.js` 会生成
 *      `--phone-touch-min: 44px`，可全仓没有任何 CSS / JS 用它做热区下限；
 *      `touch-interaction-journey-audit.js` 判 44px 时吃的是**调用方喂进来的宽高**，
 *      而全仓没有一个调用方喂过真实 `getBoundingClientRect`。于是「热区够不够」
 *      从来没有一个来自现场的读数。
 *   ② **可访问名只有静态门禁，没有运行读数**：`tests/audit/a11y_icon_buttons.mjs` 扫源码
 *      （纯图标按钮必须有 aria-label），这是构建期结论；某一屏此刻有没有名字叫不出来的按钮，
 *      从来没有读数。
 *   ③ **键盘可达性没有任何判据**：`config/focus-scope.js` 有三层焦点模型与按键表，
 *      但「可点的元素键盘够不着」「正 tabindex 插队」这两件事没人查。
 *   ④ **窄屏只有档位、没有溢出读数**：`config/layout-breaks.js` 判档很干净，
 *      但「这屏内容比视口宽」只能靠眼睛。
 *
 * 【面只做判定，不做量测】
 *   量测（走 DOM、取 rect、取视口宽）在 `phone/a11y-contract-probe.js`；
 *   本文件只吃描述、吐结论 —— 这样判据能在 node 里逐格真算，也能在真机上跑同一份口径。
 *
 * 【四条纪律】
 *   · 缺一半不许判达标：热区只量到宽没量到高就判 `unmeasured`，不是 `ok` 也不是 `small`；
 *   · 两种「没有数」必须不同形：`unmeasured`（没量）与 `ok`（量了且够）不是一回事；
 *   · 缺口不清零：数出几个就报几个，绝不因为「大部分都行」就写成 ok；
 *   · 对比度**不在这里重算**：直接问 `theme-system-face` 的 `contrastOf`，
 *     两处各算一遍必然给出两个矛盾的「够不够」。
 * ======================================================== */
'use strict';
import { numOrNull } from './num-gate.js';
import { BREAKPOINTS, LAYOUT_TIERS } from './layout-breaks.js';
import { DEFAULT_READABILITY_SETTINGS } from './touch-readability-baseline.js';
import { contrastOf, CONTRAST_GATES, NON_TEXT_GATES } from './theme-system-face.js';

/** 六个出口（顺序即诊断卡顺序）。 */
export const A11Y_EXITS = Object.freeze(['names', 'keyboard', 'targets', 'contrast', 'narrow', 'summary']);
/** 可访问名的四种来源（顺序即优先级）。 */
export const NAME_SOURCES = Object.freeze(['aria-label', 'aria-labelledby', 'text', 'title']);
/** 热区下限：与 baseline 同源（不是另抄一个 44）。 */
export const TARGET_MIN_PX = DEFAULT_READABILITY_SETTINGS.touchTargetMinPx;
/** 窄屏要按三个真实宽度各报一遍（320 / 360 / 375 是这块屏最常出现的三种）。 */
export const NARROW_WIDTHS = Object.freeze([320, 360, 375]);
/** 键盘三态（不许出现第四种）。 */
export const KEYBOARD_STATES = Object.freeze(['ok', 'unreachable', 'order-broken', 'unmeasured']);
/** 热区三态。 */
export const TARGET_STATES = Object.freeze(['ok', 'small', 'unmeasured']);
/** 窄屏三态。 */
export const NARROW_STATES = Object.freeze(['ok', 'overflow', 'unmeasured']);

function isObj(v) { return v !== null && typeof v === 'object' && !Array.isArray(v); }
function str(v) { return v === null || v === undefined ? '' : String(v); }
/* 注意：`Number(null) === 0`、`Number('') === 0` —— 直接 Number 会把「没量到」算成 0px，
 *   于是「缺一半」被当成「量出来是 0」甚至「够大」。先挡掉空值再转。 */
function num(v) {
    /* [R29 收口] 纯转发到全仓唯一实现。本处原写的是弱口径：它拒掉了 null / undefined / ''，
     *   却把 [] 读成 0、把 true 读成 1、把 '  ' 读成 0 —— 而在读数面上「没量到」与
     *   「量出来是 0」的处置相反（后者会把热区判成太小、把内容判成不溢出）。
     * scripts/weak-coercion-audit.mjs 的 W2/W2b/W5 就是拓这个形态。 */
    return numOrNull(v);
}
function arr(v) { return Array.isArray(v) ? v : []; }

/* ------------------------------------------------------------------ 一、可访问名 */
/**
 * 可访问名：四种来源逐级取，取不到就说「读屏会读成一个没有名字的按钮」。
 *
 * @param {{ariaLabel?:string, ariaLabelledBy?:string, text?:string, title?:string,
 *          clickable?:boolean, iconOnly?:boolean, tag?:string}} node
 */
export function nameOf(node) {
    const n = isObj(node) ? node : {};
    const label = str(n.ariaLabel).trim();
    const byId = str(n.ariaLabelledBy).trim();
    const text = str(n.text).trim();
    const title = str(n.title).trim();
    if (label) return { source: 'aria-label', name: label, state: 'named', line: '名字来自 aria-label：' + label };
    if (byId) return { source: 'aria-labelledby', name: byId, state: 'named', line: '名字来自另一段文字（aria-labelledby 指向 ' + byId + '）' };
    if (text) return { source: 'text', name: text, state: 'named', line: '名字来自可见文字：' + text };
    /* title 是兜底：有的读屏不读它，有的只当提示 —— 所以它算「有名字」，但要标出来是靠兜底。 */
    if (title) return { source: 'title', name: title, state: 'named', weak: true, line: '名字来自 title（兜底：部分读屏不读它）：' + title };
    return {
        source: 'none', name: '', state: 'no-name', iconOnly: n.iconOnly === true,
        line: '没有可访问名：读屏会读成一个没有名字的「' + (str(n.tag) || '按钮') + '」'
    };
}

/* ------------------------------------------------------------------ 二、键盘 */
/**
 * 键盘可达：三件分开判 —— 够不着、插队、没有焦点环。
 *
 * @param {{nodes?:Array, focusRing?:boolean}} page
 */
export function keyboardOf(page) {
    const p = isObj(page) ? page : {};
    const nodes = arr(p.nodes).filter(isObj);
    if (!nodes.length) {
        return { state: 'unmeasured', clickable: 0, unreachable: [], orderBroken: [], ringMissing: false, line: '键盘：这一屏没量到可点元素（不是「键盘都能到」）' };
    }
    const clickable = nodes.filter((n) => n.clickable === true);
    if (!clickable.length) {
        return { state: 'unmeasured', clickable: 0, unreachable: [], orderBroken: [], ringMissing: page && page.focusRing === false, line: '键盘：这一屏没有可点元素，无从判（不是「键盘都能到」）' };
    }
    const unreachable = [];
    const orderBroken = [];
    clickable.forEach((n) => {
        const ti = num(n.tabIndex);
        if (ti === null) {
            /* 原生可控元素（button / a[href] / input …）**不带 tabindex 也自动进序列**：
             *   把它们判成「够不着」会把整屏一律判红，于是这条判据就没人看了。
             *   只有「不是原生可控元素、又没有 tabindex」的才算键盘够不着。 */
            if (n.native === true) return;
            unreachable.push({ tag: str(n.tag), why: '不是原生可控元素、又没有 tabindex：点击能用，键盘够不着' });
            return;
        }
        if (ti < 0) unreachable.push({ tag: str(n.tag), why: 'tabindex=' + String(ti) + '：点击能用，键盘够不着' });
        else if (ti > 0) orderBroken.push({ tag: str(n.tag), why: 'tabindex=' + String(ti) + '：正数会插到自然顺序前面' });
    });
    const ringMissing = p.focusRing === false;
    let state = 'ok';
    if (unreachable.length) state = 'unreachable';
    else if (orderBroken.length) state = 'order-broken';
    const parts = [];
    parts.push('键盘：' + String(clickable.length) + ' 个可点元素，够不着 ' + String(unreachable.length) + ' 个，插队 ' + String(orderBroken.length) + ' 个');
    if (ringMissing) parts.push('焦点环变量没读到（有焦点也看不见在哪）');
    return { state, clickable: clickable.length, unreachable, orderBroken, ringMissing, line: parts.join(' ｜ ') };
}

/* ------------------------------------------------------------------ 三、热区 */
/**
 * 44px 热区：宽高**都量到**才判；只量到一边是 `unmeasured`（不是 ok，也不是 small）。
 */
export function targetOf(node, minPx) {
    const n = isObj(node) ? node : {};
    const min = num(minPx) === null ? TARGET_MIN_PX : Number(minPx);
    const w = num(n.width);
    const h = num(n.height);
    const tag = str(n.tag) || '元素';
    if (w === null && h === null) {
        return { state: 'unmeasured', width: null, height: null, min, line: tag + '：宽高都没量到（不是「够大」）' };
    }
    if (w === null || h === null) {
        return {
            state: 'unmeasured', width: w, height: h, min,
            line: tag + '：只量到' + (w === null ? '高' : '宽') + '这边（' + String(w === null ? h : w) + 'px），另一边没量到 —— 缺一半不许判达标'
        };
    }
    const ok = w >= min && h >= min;
    return {
        state: ok ? 'ok' : 'small', width: w, height: h, min,
        line: tag + '：' + String(w) + '×' + String(h) + (ok ? '（够 ' : '（小于 ') + String(min) + 'px）'
    };
}
/** 一屏热区汇总：小的逐条点名，没量到的单列（不混进「小」里）。 */
export function targetsOf(page, minPx) {
    const nodes = arr(isObj(page) ? page.nodes : null).filter((n) => isObj(n) && n.clickable === true);
    if (!nodes.length) return { state: 'unmeasured', total: 0, ok: 0, small: [], unmeasured: 0, line: '热区：这一屏没量到可点元素（不是「都够 44px」）' };
    const small = [];
    let ok = 0;
    let unmeasured = 0;
    nodes.forEach((n) => {
        const t = targetOf(n, minPx);
        if (t.state === 'ok') ok += 1;
        else if (t.state === 'small') small.push({ tag: str(n.tag), width: t.width, height: t.height });
        else unmeasured += 1;
    });
    const state = small.length ? 'small' : (unmeasured ? 'unmeasured' : 'ok');
    const parts = [];
    parts.push('热区：' + String(nodes.length) + ' 个可点元素，够 ' + String(ok) + ' 个，小的 ' + String(small.length) + ' 个');
    if (small.length) parts.push('小的：' + small.slice(0, 4).map((s) => s.tag + ' ' + String(s.width) + '×' + String(s.height)).join('、'));
    if (unmeasured) parts.push('没量到 ' + String(unmeasured) + ' 个（不许当成够大）');
    return { state, total: nodes.length, ok, small, unmeasured, line: parts.join(' ｜ ') };
}

/* ------------------------------------------------------------------ 四、对比 */
/**
 * 对比度：**问主题体系面，不在这里重算**。只多做一件事：把文字对与非文字对分开数
 * （两类门槛不同，混在一起数会把「分隔线没到 3:1」和「正文没到 4.5:1」说成同一件事）。
 */
export function contrastOfPage(theme, opts) {
    const r = contrastOf(theme, opts);
    const tier = r.tier === 'high' ? 'high' : 'normal';
    const textGate = CONTRAST_GATES[tier];
    const softGate = NON_TEXT_GATES[tier];
    const textFails = r.fails.filter((p) => p.gate === textGate);
    const softFails = r.fails.filter((p) => p.gate === softGate);
    const parts = [];
    parts.push('对比度（' + (tier === 'high' ? '高对比' : '普通') + '档）：量了 ' + String(r.pairs.length) + ' 对，文字没到 ' + String(textFails.length) + ' 对，非文字没到 ' + String(softFails.length) + ' 对');
    if (r.state === 'unmeasured') parts.push('没量到（没有可算的令牌对，不是「都达标」）');
    return { state: r.state, tier, pairs: r.pairs.length, textFails, softFails, line: parts.join(' ｜ '), source: r.line };
}

/* ------------------------------------------------------------------ 五、窄屏 */
/**
 * 窄屏：档位问 `layout-breaks`（同源），溢出量 `contentWidth - viewportWidth`。
 * 视口宽读不到就判 `unmeasured`（**绝不**回落到 375：那是把「没量到」写成「375 像素」）。
 */
export function narrowOf(metrics) {
    const m = isObj(metrics) ? metrics : {};
    const vw = num(m.viewportWidth);
    const cw = num(m.contentWidth);
    if (vw === null) {
        return { state: 'unmeasured', viewportWidth: null, contentWidth: cw, tier: null, overflowPx: null, line: '窄屏：视口宽没量到（不是「按 375 排」）' };
    }
    const tier = vw <= BREAKPOINTS.compactMax ? 'compact' : (vw >= BREAKPOINTS.wideMin ? 'wide' : 'standard');
    const known = LAYOUT_TIERS.indexOf(tier) !== -1;
    const overflowPx = cw === null ? null : Math.max(0, cw - vw);
    const parts = [];
    parts.push('窄屏：视口 ' + String(vw) + 'px 落在「' + tier + '」档' + (known ? '' : '（档位名不在闭集里，这是个缺陷）'));
    parts.push('320 / 360 / 375 三档：' + NARROW_WIDTHS.map((w) => String(w) + (w <= vw ? ' 装得下' : ' 更窄')).join(' · '));
    if (overflowPx === null) parts.push('内容宽没量到，判不了有没有横向溢出');
    else if (overflowPx > 0) parts.push('横向溢出 ' + String(overflowPx) + 'px（内容 ' + String(cw) + ' 比视口宽）');
    else parts.push('没有横向溢出');
    const state = (overflowPx === null) ? 'unmeasured' : (overflowPx > 0 ? 'overflow' : 'ok');
    return { state, viewportWidth: vw, contentWidth: cw, tier, overflowPx, line: parts.join(' ｜ ') };
}

/* ------------------------------------------------------------------ 六、汇总 */
/**
 * 一屏的六件契约：名字 / 键盘 / 热区 / 对比 / 窄屏 + 总判。
 *
 * 总判只有三种：`ok`（六件都量到且没缺口）/ `gaps`（有缺口，逐条点名）/ `unmeasured`
 * （有该量的没量到 —— 这一条**不许**被写成 ok：那是本仓反复翻车的「没读数画成达标」）。
 */
export function contractOf(page, opts) {
    const p = isObj(page) ? page : {};
    const o = isObj(opts) ? opts : {};
    const nodes = arr(p.nodes).filter(isObj);

    /* 名字：逐个判，无名的一条条数出来。 */
    const named = [];
    const unnamed = [];
    const weak = [];
    nodes.forEach((n) => {
        const r = nameOf(n);
        if (r.state === 'named') {
            named.push({ tag: str(n.tag), source: r.source, name: r.name });
            if (r.weak) weak.push({ tag: str(n.tag), name: r.name });
        } else if (n.clickable === true || n.iconOnly === true) {
            unnamed.push({ tag: str(n.tag) });
        }
    });
    const names = {
        state: (!nodes.length) ? 'unmeasured' : (unnamed.length ? 'gaps' : 'ok'),
        named: named.length, unnamed, weak,
        line: (!nodes.length)
            ? '名字：这一屏没量到元素（不是「都有名字」）'
            : ('名字：' + String(named.length) + ' 个有名字，' + String(unnamed.length) + ' 个没有' + (weak.length ? '（其中 ' + String(weak.length) + ' 个靠 title 兜底）' : ''))
    };

    const keyboard = keyboardOf(p);
    const targets = targetsOf(p, o.minPx);
    const contrast = o.theme ? contrastOfPage(o.theme, { mode: o.mode }) : { state: 'unmeasured', tier: 'normal', pairs: 0, textFails: [], softFails: [], line: '对比度：这次没给主题对象，判不了（不是「都达标」）', source: '' };
    const narrow = narrowOf({ viewportWidth: p.viewportWidth, contentWidth: p.contentWidth });

    const exits = {
        names: names.state,
        keyboard: keyboard.state,
        targets: targets.state,
        contrast: contrast.state,
        narrow: narrow.state
    };
    const gapNow = Object.keys(exits).filter((k) => exits[k] === 'gaps' || exits[k] === 'small' || exits[k] === 'overflow' || exits[k] === 'unreachable' || exits[k] === 'order-broken' || exits[k] === 'below');
    const unknownNow = Object.keys(exits).filter((k) => exits[k] === 'unmeasured');
    const verdict = gapNow.length ? 'gaps' : (unknownNow.length ? 'unmeasured' : 'ok');
    const parts = [];
    if (verdict === 'ok') parts.push('六件都量到、没有缺口');
    else if (verdict === 'gaps') parts.push('有缺口：' + gapNow.join('、'));
    else parts.push('有该量的没量到：' + unknownNow.join('、') + '（这不是「都达标」）');
    return {
        verdict, exits, gapNow, unknownNow,
        names, keyboard, targets, contrast, narrow,
        rows: [
            { key: 'names', line: names.line },
            { key: 'keyboard', line: keyboard.line },
            { key: 'targets', line: targets.line },
            { key: 'contrast', line: contrast.line },
            { key: 'narrow', line: narrow.line }
        ],
        line: parts.join(' ｜ ')
    };
}

/* ------------------------------------------------------------------ 自检 */
export function a11yContractSelfCheck() {
    const bad = [];
    /* A 六出口都在 */
    const c0 = contractOf({ nodes: [], viewportWidth: 360, contentWidth: 360 });
    A11Y_EXITS.forEach((k) => { if (k === 'summary') return; if (!(k in c0.exits)) bad.push('A 出口 ' + k + ' 不见了'); });
    /* B 名字四级各归位，纯图标无名判 no-name */
    if (nameOf({ ariaLabel: '返回' }).source !== 'aria-label') bad.push('B aria-label 没被认');
    if (nameOf({ ariaLabelledBy: 'x' }).source !== 'aria-labelledby') bad.push('B labelledby 没被认');
    if (nameOf({ text: '发送' }).source !== 'text') bad.push('B 可见文字没被认');
    if (nameOf({ title: '关闭' }).source !== 'title') bad.push('B title 兜底没被认');
    if (nameOf({ title: '关闭' }).weak !== true) bad.push('B title 兜底没标成弱来源');
    if (nameOf({ iconOnly: true, clickable: true }).state !== 'no-name') bad.push('B 纯图标无名没判 no-name');
    /* C 键盘：够不着与插队分开报 */
    const kbA = keyboardOf({ nodes: [{ tag: 'button', clickable: true, tabIndex: -1 }] });
    if (kbA.state !== 'unreachable') bad.push('C tabindex=-1 应判 unreachable，得 ' + kbA.state);
    const kbB = keyboardOf({ nodes: [{ tag: 'button', clickable: true, tabIndex: 2 }] });
    if (kbB.state !== 'order-broken') bad.push('C 正 tabindex 应判 order-broken，得 ' + kbB.state);
    const kbC = keyboardOf({ nodes: [{ tag: 'button', clickable: true, tabIndex: 0 }] });
    if (kbC.state !== 'ok') bad.push('C tabindex=0 应判 ok，得 ' + kbC.state);
    const kbNative = keyboardOf({ nodes: [{ tag: 'button', clickable: true, tabIndex: null, native: true }] });
    if (kbNative.state !== 'ok') bad.push('C 原生 button 不带 tabindex 应判 ok（它本来就在 Tab 序列里），得 ' + kbNative.state);
    const kbFake = keyboardOf({ nodes: [{ tag: 'div', clickable: true, tabIndex: null }] });
    if (kbFake.state !== 'unreachable') bad.push('C 非原生又没 tabindex 应判 unreachable，得 ' + kbFake.state);
    /* D 热区：缺一半不许判达标 */
    if (targetOf({ width: 20, height: null }).state !== 'unmeasured') bad.push('D 只量到宽应判 unmeasured');
    if (targetOf({ width: 20, height: 20 }).state !== 'small') bad.push('D 20×20 应判 small');
    if (targetOf({ width: 44, height: 44 }).state !== 'ok') bad.push('D 44×44 应判 ok');
    /* E 对比度：双门槛分开数，且不自己重算 */
    const th = { mode: 'dark', tokens: { surface: '#0f1115', surfaceAlt: '#161a21', onSurface: '#e8eaed', onSurfaceMuted: '#9aa0a6', accent: '#5b8cff', divider: '#242a33', glass: 'rgba(22,26,33,0.72)', footer: '#000' } };
    const cp = contrastOfPage(th, { mode: 'normal' });
    if (cp.state !== 'below') bad.push('E 深色基线应判 below，得 ' + cp.state);
    if (!cp.softFails.length) bad.push('E 分隔线没到 3:1 没被算进非文字缺口');
    if (cp.textFails.length) bad.push('E 文字对本来达标，不该有文字缺口');
    /* F 窄屏：视口读不到不回落 375 */
    if (narrowOf({ contentWidth: 400 }).tier !== null) bad.push('F 视口读不到却给了档位');
    if (narrowOf({ viewportWidth: 320, contentWidth: 360 }).state !== 'overflow') bad.push('F 320 视口 360 内容应判 overflow');
    if (narrowOf({ viewportWidth: 320, contentWidth: 360 }).overflowPx !== 40) bad.push('F 溢出量算错');
    /* G 汇总：有缺口不清零；有没量到的写 unmeasured 而不是 ok */
    const g1 = contractOf({ nodes: [{ tag: 'button', clickable: true, tabIndex: -1, iconOnly: true }], viewportWidth: 360, contentWidth: 360 }, { theme: th });
    if (g1.verdict !== 'gaps') bad.push('G 有缺口应判 gaps，得 ' + g1.verdict);
    if (!g1.gapNow.includes('keyboard')) bad.push('G 键盘缺口没进 gapNow');
    if (!g1.gapNow.includes('names')) bad.push('G 无名按钮没进 gapNow');
    const g2 = contractOf({ nodes: [], viewportWidth: 360, contentWidth: 360 });
    if (g2.verdict !== 'unmeasured') bad.push('G 什么都没量到应判 unmeasured，得 ' + g2.verdict);
    /* H 负控制：三条最容易被写错的 */
    /* 这条负控制要单独用一份**对比度达标**的令牌：否则 below 会先占住 gaps，
     *   于是测不到「视口没量到」那一条 —— 负控制本身也会串味。 */
    const thOk = { mode: 'dark', tokens: { surface: '#0f1115', surfaceAlt: '#161a21', onSurface: '#ffffff', onSurfaceMuted: '#e6e6e6', accent: '#5b8cff', divider: '#e6e6e6', glass: 'rgba(22,26,33,1)' } };
    const miss = contractOf({ nodes: [{ tag: 'button', clickable: true, tabIndex: 0, width: 44, height: 44, text: '好' }], viewportWidth: null, contentWidth: 300 }, { theme: thOk });
    if (miss.verdict !== 'unmeasured') bad.push('H 视口没量到却没判 unmeasured（这就是「没读数画成达标」）');
    const wrongName = nameOf({ iconOnly: true, clickable: true });
    if (wrongName.line.indexOf('没有名字') === -1) bad.push('H 无名按钮的行文没说出「读屏读不出名字」');
    const halfTarget = targetsOf({ nodes: [{ tag: 'button', clickable: true, width: 44, height: null }] });
    if (halfTarget.state !== 'unmeasured') bad.push('H 只量到宽的热区被算进「够大」');
    if (TARGET_MIN_PX !== 44) bad.push('H 热区下限与 baseline 脱了钩：' + String(TARGET_MIN_PX));
    return { ok: bad.length === 0, bad };
}

export default {
    A11Y_EXITS, NAME_SOURCES, TARGET_MIN_PX, NARROW_WIDTHS,
    KEYBOARD_STATES, TARGET_STATES, NARROW_STATES,
    nameOf, keyboardOf, targetOf, targetsOf, contrastOfPage, narrowOf, contractOf,
    a11yContractSelfCheck
};