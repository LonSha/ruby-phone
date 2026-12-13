/* ========================================================
 * phone/a11y-contract-probe.js — [R28-EO17] 无障碍契约的**量测口**
 * --------------------------------------------------------
 * 【为什么必须另有一层量测】
 *   `config/a11y-contract-face.js` 只做判定（吃描述、吐结论），判据能在 node 里逐格真算。
 *   可这一仓的老毛病正是「判据很干净、没人喂真数据」：`touch-interaction-journey-audit.js`
 *   判 44px 时吃的是调用方喂的宽高，而全仓**没有一个调用方来自 getBoundingClientRect**。
 *   于是本文件只干一件事：把眼前这一屏**量**成描述。
 *
 * 【量测纪律（与面同规格）】
 *   · 量不到就交 null，不编数：`getBoundingClientRect` 抛错 / 没有 doc / 没有视口宽，
 *     一律 null —— 交给面去判 `unmeasured`，而不是在这里回落到 375 或 44。
 *   · 只读：不点、不改属性、不挂监听。这一层永远不该让界面变样。
 *   · 不判：这里不出现「够不够」「有没有缺口」这类词，判定全在面上。
 * ======================================================== */
'use strict';
import { numOrNull as gate } from '../config/num-gate.js';

/** 原生可控元素：这些标签自动进 Tab 序列（没有 tabindex 也算可达）。 */
export const NATIVE_CONTROLS = Object.freeze(['button', 'a', 'input', 'select', 'textarea', 'summary']);
/** 一屏最多量多少个元素（防止在超大页面上把主线程拖住；超了就如实说截断了）。 */
export const NODE_CAP = 400;

function txt(v) { return v === null || v === undefined ? '' : String(v); }
function numOrNull(v) {
    /* [R29 收口] 纯转发到全仓唯一实现（本处原写的弱口径会把 [] 读成 0、true 读成 1）。
     * 保留本地名不算第二份实现：体内只有转发。 */
    return gate(v);
}

/** 一个元素的可点判定：原生可控 / role=button / 带 data-action / 带 tabindex。 */
function clickableOf(el, tag) {
    if (NATIVE_CONTROLS.indexOf(tag) !== -1) return true;
    try {
        const role = txt(el.getAttribute && el.getAttribute('role')).toLowerCase();
        if (role === 'button' || role === 'link' || role === 'tab' || role === 'menuitem') return true;
        if (el.hasAttribute && (el.hasAttribute('data-action') || el.hasAttribute('data-act'))) return true;
        if (el.hasAttribute && el.hasAttribute('tabindex')) return true;
    } catch (_e) { /* 读不到就当不可点 */ }
    return false;
}

/**
 * 把一屏量成描述。
 *
 * @param {Document|null} doc 真 document（测试里可传假 doc）
 * @param {{cap?:number}} [opts]
 * @returns {{state:string, source:string, viewportWidth:number|null,
 *            contentWidth:number|null, focusRing:boolean|null, nodes:Array,
 *            scanned:number, truncated:boolean, line:string}}
 */
export function probeA11yPage(doc, opts) {
    const o = (opts && typeof opts === 'object') ? opts : {};
    const cap = numOrNull(o.cap) === null ? NODE_CAP : Number(o.cap);
    const out = {
        state: 'unmeasured', source: 'none', viewportWidth: null, contentWidth: null,
        focusRing: null, nodes: [], scanned: 0, truncated: false, line: ''
    };
    if (!doc || typeof doc !== 'object') {
        out.line = '无障碍量测：拿不到 document（不是「这屏没缺口」）';
        return out;
    }
    /* ---- 视口宽：先问 defaultView.innerWidth，再退到 documentElement.clientWidth ---- */
    try {
        const view = doc.defaultView || null;
        out.viewportWidth = numOrNull(view && view.innerWidth);
        if (out.viewportWidth === null) {
            const de = doc.documentElement || null;
            out.viewportWidth = numOrNull(de && de.clientWidth);
        }
    } catch (_e) { out.viewportWidth = null; }
    /* ---- 内容宽：取 body / documentElement 的 scrollWidth 的最大值 ---- */
    try {
        const body = doc.body || null;
        const de = doc.documentElement || null;
        const b = numOrNull(body && body.scrollWidth);
        const d = numOrNull(de && de.scrollWidth);
        out.contentWidth = (b === null && d === null) ? null : Math.max(b === null ? 0 : b, d === null ? 0 : d);
    } catch (_e) { out.contentWidth = null; }
    /* ---- 焦点环变量：问根节点算出来的样式，读不到就 null（不是 false） ---- */
    try {
        const de = doc.documentElement || null;
        const view = doc.defaultView || null;
        if (de && view && typeof view.getComputedStyle === 'function') {
            const cs = view.getComputedStyle(de);
            const v = cs && typeof cs.getPropertyValue === 'function' ? txt(cs.getPropertyValue('--focus-ring')).trim() : '';
            out.focusRing = v.length > 0;
        }
    } catch (_e) { out.focusRing = null; }
    /* ---- 元素：一次 querySelectorAll，逐个量 ---- */
    let els = [];
    try {
        els = (typeof doc.querySelectorAll === 'function')
            ? Array.prototype.slice.call(doc.querySelectorAll('button, a, input, select, textarea, summary, [role], [data-action], [tabindex]'))
            : [];
    } catch (_e) { els = []; }
    out.scanned = els.length;
    out.truncated = els.length > cap;
    const list = out.truncated ? els.slice(0, cap) : els;
    list.forEach((el) => {
        if (!el || typeof el !== 'object') return;
        const tag = txt(el.tagName).toLowerCase() || 'element';
        const clickable = clickableOf(el, tag);
        let width = null;
        let height = null;
        try {
            if (typeof el.getBoundingClientRect === 'function') {
                const r = el.getBoundingClientRect();
                width = numOrNull(r && r.width);
                height = numOrNull(r && r.height);
            }
        } catch (_e) { width = null; height = null; }
        const text = txt(el.textContent).replace(/\s+/g, ' ').trim();
        const ariaLabel = txt(el.getAttribute && el.getAttribute('aria-label'));
        const ariaLabelledBy = txt(el.getAttribute && el.getAttribute('aria-labelledby'));
        const title = txt(el.getAttribute && el.getAttribute('title'));
        const rawTab = (el.getAttribute && el.getAttribute('tabindex') !== null) ? el.getAttribute('tabindex') : null;
        out.nodes.push({
            tag: tag,
            clickable: clickable,
            tabIndex: rawTab === null ? null : numOrNull(rawTab),
            native: NATIVE_CONTROLS.indexOf(tag) !== -1,
            width: width,
            height: height,
            text: text.slice(0, 120),
            ariaLabel: ariaLabel,
            ariaLabelledBy: ariaLabelledBy,
            title: title,
            /* 纯图标：本身没有可见文字（读屏只能靠 aria-label / title） */
            iconOnly: text.length === 0
        });
    });
    out.state = (out.viewportWidth === null && out.contentWidth === null && list.length === 0) ? 'unmeasured' : 'measured';
    out.source = 'document';
    const parts = [];
    parts.push('量到 ' + String(out.nodes.length) + ' 个元素' + (out.truncated ? '（超过上限 ' + String(cap) + '，只量了前 ' + String(cap) + ' 个）' : ''));
    parts.push(out.viewportWidth === null ? '视口宽没量到' : ('视口 ' + String(out.viewportWidth) + 'px'));
    parts.push(out.contentWidth === null ? '内容宽没量到' : ('内容 ' + String(out.contentWidth) + 'px'));
    parts.push(out.focusRing === null ? '焦点环变量没读到' : (out.focusRing ? '焦点环变量有值' : '焦点环变量是空的'));
    out.line = '无障碍量测：' + parts.join(' ｜ ');
    return out;
}

/** 量测口自检：拿一份假 doc 走一遍，四件必须各归位。 */
export function a11yProbeSelfCheck() {
    const bad = [];
    if (probeA11yPage(null).state !== 'unmeasured') bad.push('A 没有 doc 应判 unmeasured');
    if (probeA11yPage(null).viewportWidth !== null) bad.push('A 没有 doc 不许编视口宽');

    function fakeEl(o) {
        const attrs = o.attrs || {};
        return {
            tagName: o.tag || 'BUTTON',
            textContent: o.text === undefined ? '' : o.text,
            getAttribute(k) { return Object.prototype.hasOwnProperty.call(attrs, k) ? String(attrs[k]) : null; },
            hasAttribute(k) { return Object.prototype.hasOwnProperty.call(attrs, k); },
            getBoundingClientRect() {
                if (o.throwRect) throw new Error('boom');
                return { width: o.w === undefined ? null : o.w, height: o.h === undefined ? null : o.h };
            }
        };
    }
    const doc = {
        defaultView: { innerWidth: 360, getComputedStyle() { return { getPropertyValue(k) { return k === '--focus-ring' ? '#8ab4ff' : ''; } }; } },
        documentElement: { clientWidth: 360, scrollWidth: 400 },
        body: { scrollWidth: 400 },
        querySelectorAll() {
            return [
                fakeEl({ tag: 'BUTTON', text: '', attrs: { 'aria-label': '返回' }, w: 44, h: 44 }),
                fakeEl({ tag: 'DIV', text: '设置', attrs: { role: 'button', tabindex: '-1' }, w: 30, h: 30 }),
                fakeEl({ tag: 'BUTTON', text: '好', attrs: {}, w: null, h: null, throwRect: true })
            ];
        }
    };
    const p = probeA11yPage(doc);
    if (p.state !== 'measured') bad.push('B 有 doc 应判 measured，得 ' + p.state);
    if (p.viewportWidth !== 360) bad.push('B 视口宽没读到');
    if (p.contentWidth !== 400) bad.push('B 内容宽没读到');
    if (p.focusRing !== true) bad.push('B 焦点环变量有值却判没读到');
    if (p.nodes.length !== 3) bad.push('B 元素数不对：' + String(p.nodes.length));
    if (p.nodes[1].clickable !== true) bad.push('B role=button 没被认成可点');
    if (p.nodes[1].tabIndex !== -1) bad.push('B tabindex 没读到');
    if (p.nodes[0].iconOnly !== true) bad.push('B 纯图标没被认出来');
    if (p.nodes[2].width !== null || p.nodes[2].height !== null) bad.push('B 取 rect 抛错时应交 null 而不是编数');
    if (probeA11yPage(doc, { cap: 2 }).truncated !== true) bad.push('B 超上限没标截断');
    if (probeA11yPage(doc, { cap: 2 }).nodes.length !== 2) bad.push('B 截断没生效');
    return { ok: bad.length === 0, bad };
}

export default { NATIVE_CONTROLS, NODE_CAP, probeA11yPage, a11yProbeSelfCheck };