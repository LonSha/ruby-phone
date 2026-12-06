/* ========================================================
 * RubyPhone 全局字体缩放 / 外壳缩放 / 文字颜色 / 全局 CSS 注入
 * （模块化拆解 · 第二批）
 * 来源：原 index.js else 闭包内 L8721-9022（约 300 行）。
 * 拆解说明：
 *   - 该簇仅真实外部依赖为 storage（读取 phone-global-text / phone-frame-color /
 *     phone-shell-scale / phone-font-scale 四个键）；簇内出现的 "settings" 字样
 *     全部是 CSS 选择器字符串（.settings-app / --settings-text-color），并非
 *     else 闭包的 let settings 状态变量，故无需注入 settings。
 *   - 常量（ST_PHONE_VERSION / ST_PHONE_CSS_REVISION / ST_PHONE_GLOBAL_CSS_URL）
 *     通过工厂 deps 注入。
 *   - globalFontScaleState 与 _globalCssLoadingPromise 由原闭包 let 状态
 *     模块内化为本模块私有状态（同一运行实例语义不变）。
 * 用法（index.js）：
 *   import { createFontScaleManager } from './phone/font-scale.js';
 *   const fontScale = createFontScaleManager({ ST_PHONE_VERSION, ST_PHONE_CSS_REVISION, ST_PHONE_GLOBAL_CSS_URL });
 *   fontScale.setStorage(storage);   // init 中 storage 实例化后注入
 * ======================================================== */

/**
 * @param {object} deps
 * @param {string} deps.ST_PHONE_VERSION
 * @param {string} deps.ST_PHONE_CSS_REVISION
 * @param {string} deps.ST_PHONE_GLOBAL_CSS_URL
 */
import { FONT_FIT_DEFAULT, normalizeFontPercent } from '../config/font-fit.js';

export function createFontScaleManager(deps) {
    const { ST_PHONE_VERSION, ST_PHONE_CSS_REVISION, ST_PHONE_GLOBAL_CSS_URL, ST_PHONE_PIXEL_CSS_URL } = deps;

    // 原闭包捕获的 let storage —— 显式注入
    let storage = null;
    const setStorage = (s) => { storage = s; };

    // 原闭包 let _globalCssLoadingPromise（L151）—— 模块内化
    let _globalCssLoadingPromise = null;

    function normalizePhoneShellScalePercent(value) {
        const raw = Number.parseFloat(value);
        if (!Number.isFinite(raw)) return 100;
        return Math.max(80, Math.min(120, Math.round(raw)));
    }

    function applyPhoneShellScale(value) {
        const percent = normalizePhoneShellScalePercent(value);
        const widthScale = percent / 100;
        const heightScale = widthScale * 0.95;
        document.documentElement.style.setProperty('--phone-shell-width-scale', widthScale.toFixed(4));
        document.documentElement.style.setProperty('--phone-shell-height-scale', heightScale.toFixed(4));
        return percent;
    }

    /* [P3-9] 区间与归一只有一份：config/font-fit.js 的 FONT_FIT_MIN/MAX/DEFAULT 与 normalizeFontPercent。
     *   修前这里自带一套 parseFloat + clamp，任何想按字号判布局的模块都得再抄一遍 —— 两份口径迟早漂移。 */
    const PHONE_FONT_SCALE_DEFAULT = FONT_FIT_DEFAULT;
    const globalFontScaleState = {
        percent: PHONE_FONT_SCALE_DEFAULT,
        root: null,
        observer: null,
        entries: new Map(),
        needsRescan: true,
        frameId: null
    };

    function normalizePhoneFontScalePercent(value) {
        /* [P3-9] 走唯一真源（夹取/取整/默认档都在 config/font-fit.js），此处只留同名门面。 */
        return normalizeFontPercent(value).percent;
    }

    function isProtectedPhoneFontElement(element) {
        if (!(element instanceof HTMLElement)) return true;
        if (element.closest('.phone-statusbar')) return true;
        if (['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'SVG', 'PATH', 'IMG', 'PICTURE', 'VIDEO', 'AUDIO', 'CANVAS', 'SOURCE', 'I'].includes(element.tagName)) {
            return true;
        }
        if (element.matches('[aria-hidden=true], [role=img], .app-icon-emoji, .emoji-icon, .material-icons, .material-symbols-outlined, .fa, .fas, .far, .fab, .fal, .fad, .fa-solid, .fa-regular, .fa-brands')) {
            return true;
        }
        return Array.from(element.classList).some((className) => /^fa-/.test(className));
    }

    function hasDirectPhoneText(element) {
        return Array.from(element.childNodes).some((node) => (
            node.nodeType === Node.TEXT_NODE && String(node.nodeValue || '').trim()
        ));
    }

    function shouldScalePhoneFontElement(element) {
        if (!(element instanceof HTMLElement) || isProtectedPhoneFontElement(element)) return false;
        if (element.matches('input, textarea, select, button, option, [contenteditable=true], [contenteditable=plaintext-only]')) {
            return true;
        }
        return hasDirectPhoneText(element);
    }

    function restorePhoneFontEntry(entry) {
        const { element, inlineFontSize, inlineFontSizePriority, inlineLineHeight, inlineLineHeightPriority } = entry;
        if (!element?.style) return;
        if (inlineFontSize) element.style.setProperty('font-size', inlineFontSize, inlineFontSizePriority);
        else element.style.removeProperty('font-size');
        if (inlineLineHeight) element.style.setProperty('line-height', inlineLineHeight, inlineLineHeightPriority);
        else element.style.removeProperty('line-height');
    }

    function capturePhoneFontEntry(element, mode = 'scale') {
        const computed = window.getComputedStyle(element);
        const baseFontSize = Number.parseFloat(computed.fontSize);
        if (!Number.isFinite(baseFontSize) || baseFontSize <= 0) return null;

        const computedLineHeight = Number.parseFloat(computed.lineHeight);
        const lineHeightRatio = computedLineHeight / baseFontSize;
        return {
            element,
            mode,
            baseFontSize,
            baseLineHeight: Number.isFinite(computedLineHeight) && lineHeightRatio >= 1 && lineHeightRatio <= 2.2
                ? computedLineHeight
                : null,
            inlineFontSize: element.style.getPropertyValue('font-size'),
            inlineFontSizePriority: element.style.getPropertyPriority('font-size'),
            inlineLineHeight: element.style.getPropertyValue('line-height'),
            inlineLineHeightPriority: element.style.getPropertyPriority('line-height')
        };
    }

    function rescanGlobalPhoneFonts(root) {
        globalFontScaleState.entries.forEach(restorePhoneFontEntry);

        const elements = [root, ...root.querySelectorAll('*')];
        const activeElements = new Set();
        elements.forEach((element) => {
            if (!(element instanceof HTMLElement)) return;
            const mode = isProtectedPhoneFontElement(element)
                ? 'protect'
                : (shouldScalePhoneFontElement(element) ? 'scale' : null);
            if (!mode) return;
            activeElements.add(element);
            const existing = globalFontScaleState.entries.get(element);
            if (!existing || existing.mode !== mode) {
                const entry = capturePhoneFontEntry(element, mode);
                if (entry) globalFontScaleState.entries.set(element, entry);
            }
        });

        globalFontScaleState.entries.forEach((entry, element) => {
            if (!element.isConnected || !root.contains(element) || !activeElements.has(element)) {
                restorePhoneFontEntry(entry);
                globalFontScaleState.entries.delete(element);
            }
        });
    }

    function renderGlobalPhoneFontScale() {
        globalFontScaleState.frameId = null;
        const root = document.getElementById('phone-panel-content');
        if (!root) return;

        if (globalFontScaleState.root !== root) {
            globalFontScaleState.observer?.disconnect();
            globalFontScaleState.entries.forEach(restorePhoneFontEntry);
            globalFontScaleState.entries.clear();
            globalFontScaleState.root = root;
            globalFontScaleState.needsRescan = true;
            globalFontScaleState.observer = new MutationObserver((mutations) => {
                const needsRescan = mutations.some((mutation) => {
                    if (mutation.type === 'characterData') {
                        return !globalFontScaleState.entries.has(mutation.target.parentElement);
                    }
                    const changedNodes = [...mutation.addedNodes, ...mutation.removedNodes];
                    if (changedNodes.some((node) => node.nodeType === Node.ELEMENT_NODE)) return true;
                    return !globalFontScaleState.entries.has(mutation.target);
                });
                if (!needsRescan) return;
                globalFontScaleState.needsRescan = true;
                requestGlobalPhoneFontScaleRender();
            });
            globalFontScaleState.observer.observe(root, {
                childList: true,
                subtree: true,
                characterData: true
            });
        }

        if (globalFontScaleState.needsRescan) {
            rescanGlobalPhoneFonts(root);
            globalFontScaleState.needsRescan = false;
        }

        const scale = globalFontScaleState.percent / 100;
        globalFontScaleState.entries.forEach((entry, element) => {
            if (!element.isConnected || !root.contains(element)) return;
            if (globalFontScaleState.percent === PHONE_FONT_SCALE_DEFAULT) {
                restorePhoneFontEntry(entry);
                return;
            }

            const fontSize = entry.mode === 'protect' ? entry.baseFontSize : entry.baseFontSize * scale;
            element.style.setProperty('font-size', `${fontSize.toFixed(2)}px`, 'important');
            if (entry.mode === 'scale' && entry.baseLineHeight) {
                element.style.setProperty('line-height', `${(entry.baseLineHeight * scale).toFixed(2)}px`, 'important');
            } else if (entry.inlineLineHeight) {
                element.style.setProperty('line-height', entry.inlineLineHeight, entry.inlineLineHeightPriority);
            } else {
                element.style.removeProperty('line-height');
            }
        });
    }

    function requestGlobalPhoneFontScaleRender() {
        if (globalFontScaleState.frameId !== null) return;
        globalFontScaleState.frameId = window.requestAnimationFrame(renderGlobalPhoneFontScale);
    }

    function applyGlobalFontScale(value) {
        const percent = normalizePhoneFontScalePercent(value);
        globalFontScaleState.percent = percent;
        document.documentElement.style.setProperty('--phone-font-scale', (percent / 100).toFixed(4));
        requestGlobalPhoneFontScaleRender();
        return percent;
    }

    function refreshGlobalFontScale() {
        globalFontScaleState.needsRescan = true;
        requestGlobalPhoneFontScaleRender();
    }

    /** [v4.220.1] 全局文字色：区分「用户自定义过」与「没设过」。
     *  为什么要区分：过去这条线一律落 `#000000`，浅档正常、深档字与面同黑。
     *  但也不能一刀切让它跟随主题 —— 实测那样会把「浅色纸面身份」的 App（阅读、杂志、
     *  微信、相册…）变成浅字落浅底（对比度 1.08）。所以：
     *   · 自定义过：原样用用户的颜色，全机不动；
     *   · 没设过（含历史默认纯黑）：非设置页仍按旧行为落 #000000（不动现有观感），
     *     设置页单独走 --lt-text-1（那一页的面已经接 token，必须成对）。 */
    const GLOBAL_TEXT_FOLLOW_THEME = 'var(--lt-text-1, #0f172a)';
    const GLOBAL_TEXT_LEGACY_DEFAULT = '#000000';
    function isGlobalTextFollowTheme(color = null) {
        const raw = String(color || storage.get('phone-global-text') || '').trim();
        if (!raw) return true;
        if (/^#000000(00)?$|^#000$/i.test(raw)) return true;
        if (/^black$/i.test(raw)) return true;
        if (/^rgba?\(\s*0\s*,\s*0\s*,\s*0\s*[,)]/i.test(raw)) return true;
        return false;
    }
    function resolveGlobalTextColor(color = null) {
        if (isGlobalTextFollowTheme(color)) return GLOBAL_TEXT_LEGACY_DEFAULT;
        return String(color || storage.get('phone-global-text') || '').trim();
    }
    function ensureGlobalTextColorOverrideStyle(color = null) {
        const safeColor = resolveGlobalTextColor(color);
        const styleId = 'st-phone-global-text-color-override';
        const existing = document.getElementById(styleId);
        const style = existing || document.createElement('style');
        style.id = styleId;
        style.setAttribute('data-owner', 'yuzuki-phone');
        style.textContent = `
            #phone-panel-content,
            #phone-panel-content .phone-screen,
            #phone-panel-content .phone-body-panel,
            #phone-panel-content .settings-app {
                --phone-global-text: ${safeColor} !important;
                --settings-text-color: ${safeColor} !important;
                --settings-muted-text-color: ${safeColor} !important;
            }

            #phone-panel-content .phone-screen:not(:has(.honey-app)):not(:has(.games-app)):not(:has(.music-app)):not(:has(#yzp-settings-app)) :is(
                .app-name, .home-social-name, .home-mini-name,
                .home-card-title, .home-card-desc, .home-settings-title, .home-settings-chevron,
                .home-time, .time-large, .date, .home-time-date, .home-time-weekday,
                .setting-label, .setting-desc, .setting-value, .setting-info,
                .settings-subsection-title, .phone-shell-scale-value, .app-name-custom-label,
                .wechat-chat-name, .wechat-chat-last, .wechat-chat-time,
                .wechat-contact-name, .wechat-contact-signature,
                .message-text, .message-time,
                .album-title, .album-subtitle, .album-empty-title, .album-empty-copy,
                .album-preview-name, .album-preview-path, .album-source,
                .mofo-app, .yzp-calendar-settings-label, .yzp-calendar-settings-desc,
                .yzp-calendar-add-title, .yzp-calendar-add-date,
                .yzp-calendar-memo-text, .yzp-calendar-memo-time-inline,
                .yzp-calendar-detail-date, .yzp-calendar-detail-body
            ):not(
                .app-icon-emoji, .app-badge, .phone-punch-hole,
                .phone-statusbar *, .statusbar-left *, .statusbar-right *,
                .phone-call-active *, .phone-call-incoming *,
                .setting-btn[style*="color: #ff"], .setting-btn[style*="color:#ff"],
                .setting-btn[style*="color: #d9"], .setting-btn[style*="color:#d9"],
                .album-danger-btn, .yzp-calendar-delete-btn
            ) {
                color: ${safeColor} !important;
                text-shadow: none !important;
            }
            ${isGlobalTextFollowTheme(color) ? `
            /* 设置页的面已经接 --lt-* token，字必须跟着一起走；这一条只作用于设置页，
             * 不影响任何「浅色纸面身份」的 App。 */
            #phone-panel-content #yzp-settings-app,
            #phone-panel-content #yzp-settings-app :is(
                .settings-app-header, .settings-app-header h2, .yzp-settings-header,
                .setting-label, .setting-desc, .setting-value, .setting-info,
                .setting-info :is(div, span, strong, b, p, small, li),
                .setting-section-title, .settings-subsection-title,
                .settings-tab-btn, .yzp-settings-tab-button,
                .r25-ia-panel, .r25-ia-groups, .r25-ia-group, .r25-ia-foot, .r25-ia-status,
                .rp-settings-directory
            ) {
                color: var(--lt-text-1, #0f172a) !important;
            }
            /* 设置页里还有一批渲染时就写死 color:#000 的行内样式（模板里带插值，
             * 机械替换够不到）。这里在设置页范围内统一收口；语义色（危险/成功/删除）让开。 */
            #phone-panel-content #yzp-settings-app :where(div, span, summary, label, p, small, b, strong, li, button, h1, h2, h3, h4):not([class*="danger"]):not([class*="delete"]):not([class*="remove"]):not([class*="warn"]) {
                color: var(--lt-text-1, #0f172a) !important;
            }
            ` : ''}
        `;
        if (existing) existing.remove();
        document.head.appendChild(style);
    }

    function applyGlobalTextColor(color = null) {
        const safeColor = resolveGlobalTextColor(color);
        document.documentElement.style.setProperty('--phone-global-text', safeColor);
        const followTheme = isGlobalTextFollowTheme(color);
        const settingsColor = followTheme ? GLOBAL_TEXT_FOLLOW_THEME : safeColor;
        document.querySelectorAll('#phone-panel-content, #phone-panel-content .phone-screen, .phone-body-panel, .settings-app').forEach((root) => {
            root.style.setProperty('--phone-global-text', safeColor);
            root.style.setProperty('--settings-text-color', settingsColor);
            root.style.setProperty('--settings-muted-text-color', settingsColor);
            // 设置页的字色兜底写在 settings-app.js 的 --rp-settings-text：
            // 只有用户真的自定义过颜色才赋值，否则移除，回落到 --lt-text-1。
            if (followTheme) root.style.removeProperty('--rp-settings-text');
            else root.style.setProperty('--rp-settings-text', safeColor);
        });
        ensureGlobalTextColorOverrideStyle(safeColor);
        return safeColor;
    }

    // 🎨 初始化颜色设置（新版：统一全局文字颜色）
    function initColors() {
        // 只读取全局文字颜色（默认黑色）
        // 不在这里塞默认值：交给 resolveGlobalTextColor 判断「没设过 / 是历史默认纯黑 ⇒ 跟随主题」
        const globalTextColor = storage.get('phone-global-text') || '';
        const phoneFrameColor = storage.get('phone-frame-color') || '#1a1a1a';
        // [v2.19.0] 显示缩放单一真源：新键 sys_shell_scale 优先、旧键 phone-shell-scale 回落
        const _sysScaleRaw = storage.get('sys_shell_scale');
        const phoneShellScale = (_sysScaleRaw !== undefined && _sysScaleRaw !== null && _sysScaleRaw !== '')
            ? _sysScaleRaw
            : (storage.get('phone-shell-scale') || 100);
        const phoneFontScale = storage.get('phone-font-scale') || PHONE_FONT_SCALE_DEFAULT;

        // 设置CSS变量
        applyGlobalTextColor(globalTextColor);
        document.documentElement.style.setProperty('--phone-frame-color', phoneFrameColor);
        applyPhoneShellScale(phoneShellScale);
        applyGlobalFontScale(phoneFontScale);
    }

    /** [v4.216.0] 设计系统样式自证 + 兜底自注入（幂等）。
     *  返回 { loaded, injected, href, rules }：
     *    loaded=true  宿主已按 manifest 的 css 入口加载（正常态）
     *    loaded=false 没加载 → 本函数自己追加 <link>，并打一条 warn 让用户能看见
     *  为什么需要它：@import 链或宿主加载失败都是**静默**的，页面上只剩裸 DOM。
     *  有了这条读数，「样式没加载」就能和「样式加载了但被压死」区分开。 */
    function ensureDesignSystemLoaded() {
        const HREF = new URL('../phone/design/rp-entry.css', import.meta.url).href;
        /* 诊断面不许变成新契约：无 document / 假 DOM（判据夹具、SSR）下必须静默降级 ——
         *   修前这里直接 `document.querySelector(...)`，于是「量一下样式在不在」就把
         *   ensureGlobalPhoneCSS 整条打挂（tests/system-v4200-layer A3 就是这么红的）。 */
        const bail = { loaded: false, injected: false, href: HREF, rules: -1 };
        if (typeof document === 'undefined' || !document) return bail;
        const readRules = (sheet) => { try { return sheet && sheet.cssRules ? sheet.cssRules.length : -1; } catch (_e) { return -1; } };
        const findSheet = () => {
            try {
                if (!document.styleSheets) return null;
                for (const sh of Array.from(document.styleSheets)) {
                    if (sh.href && sh.href.split('?')[0] === HREF) return sh;
                }
            } catch (_e) { /* 跳域表读不到：按「没找到」处理 */ }
            return null;
        };
        const found = findSheet();
        if (found) return { loaded: true, injected: false, href: HREF, rules: readRules(found) };
        const canQuery = typeof document.querySelector === 'function';
        const canInject = typeof document.createElement === 'function'
            && !!document.head && typeof document.head.appendChild === 'function';
        if (!canQuery || !canInject) return bail;
        let link = document.querySelector('link[data-rp-design-system="entry"]');
        if (!link) {
            link = document.createElement('link');
            link.rel = 'stylesheet';
            link.setAttribute('data-rp-design-system', 'entry');
            link.href = HREF;
            document.head.appendChild(link);
        }
        try {
            console.warn('[RubyPhone] 宿主未加载设计系统样式（phone/design/rp-entry.css），已自行注入兜底。'
                + ' 若界面看起来仍不对，请强制刷新（清扩展缓存）后重试。');
        } catch (_e) { /* 无 console：不影响功能 */ }
        return { loaded: false, injected: true, href: HREF, rules: 0 };
    }

    /** [v4.219.0] 「表在、规则是 0」的延迟复核（只重试一次，不循环）。
     *  `ensureDesignSystemLoaded` 的 loaded 判据是「页面里有一张 href 对得上的样式表」，
     *  这**不**等于它真有规则：宿主把 rp-entry.css 读成 404 / 缓存截断时，<link> 照样在、
     *  cssRules 恒为 0 —— 自证于是说「加载好了」，warn 不打、兜底不注入，
     *  用户看到的还是裸 DOM（同一句「背景黑的烂的、UI 不像 iOS」）。
     *  这里补的正是这条缝：1.5s 后仍为 0 规则 ⇒ 摘死表 + 带 cache-bust 重注入一次 + error 级诊断，
     *  并把结论落到 window.__rpDesignSystem，让用户能把读数贴回来。
     *  为什么是延迟而不是把自证改成 async：调用点（index.js 4 处 + browser 场景 + 方法表）
     *  都按同步返回值用，改契约会牵动无关面；延迟复核是纯增量。 */
    function verifyDesignSystemLater(first) {
        const HREF = first.href;
        const report = (state, rules, note) => {
            const payload = { loaded: state, rules, href: HREF, note, at: Date.now() };
            try { window.__rpDesignSystem = payload; } catch (_e) { /* 无 window：忽略 */ }
            return payload;
        };
        if (typeof setTimeout !== 'function') return report('skip', first.rules, 'no-timer');
        report('pending', first.rules, 'deferred-verify');
        setTimeout(() => {
            let sheet = null;
            try {
                for (const sh of Array.from(document.styleSheets || [])) {
                    if (sh.href && sh.href.split('?')[0] === HREF) { sheet = sh; break; }
                }
            } catch (_e) { sheet = null; }
            let rules = 0;
            try { rules = sheet && sheet.cssRules ? sheet.cssRules.length : 0; } catch (_e) { rules = 0; }
            if (rules > 0) return report(true, rules, 'ok');
            try {
                for (const l of Array.from(document.querySelectorAll('link[rel="stylesheet"]') || [])) {
                    if (l.href && l.href.split('?')[0] === HREF) l.remove();
                }
            } catch (_e) { /* 忽略 */ }
            try {
                const l = document.createElement('link');
                l.rel = 'stylesheet';
                l.setAttribute('data-rp-design-system', 'entry');
                l.href = HREF + '?rp-v=' + Date.now();
                document.head.appendChild(l);
            } catch (_e) { /* 注入不了：读数里如实说 */ }
            try {
                console.error('[RubyPhone] 设计系统样式表存在但 0 条规则（宿主读成 404 / 缓存截断），'
                    + '已按 cache-bust 重注入一次：' + HREF + '?rp-v=…'
                    + ' 若界面仍是「背景发黑、不像 iOS」，请强制刷新（清扩展缓存）后回报 window.__rpDesignSystem。');
            } catch (_e) { /* 无 console：不影响功能 */ }
            return report(false, rules, 'empty-sheet-reinjected');
        }, 1500);
        return report('pending', first.rules, 'deferred-verify');
    }
    async function ensureGlobalPhoneCSS() {
        /* [v4.200.0 · 样图层收口] 这里**不再**把根 phone.css 原样注入 <style>。
         * ------------------------------------------------------------
         * 修前形态（v2.8.x 起一直是它）：
         *   fetch(./phone.css) → 把整份 653KB 文本塞进 <style id="st-phone-global-css">。
         *   而 phone.css 是**未分层**（0 个 @layer）且有 2008 处 !important 的表；
         *   同一个文件同时还有一份分层副本 phone/design/legacy-phone.css
         *   （由 scripts/gen-legacy-layer.mjs 生成：去 !important + 整份包进 @layer rp.legacy），
         *   由 manifest 的 css 入口 rp-entry.css 静态 @import 进来。
         *
         * 后果（本次实测，不是推测）：未分层 + !important 的注入层恒压 @layer 里的每一条声明。
         *   phone/design/rp-desktop-v2.css 的 31 条桌面规则全在 @layer rp.components 且零 !important，
         *   于是 home-screen.js 明明挂上了 data-rp-desktop="2"，用户看到的桌面仍与旧版一字不差：
         *     app-icon-bg 4 条 vs phone.css 9 条 !important；app-grid 1:8；dock 5:21；home-time 6:10。
         *   「属性到位、样式到位、效果为零」——病灶就在这条冗余注入。
         *
         * 现在：base 样式只有一条来源（rp-entry.css → layer(rp.legacy) → legacy-phone.css），
         *   运行时只负责**摘掉**旧的无层 <style>（升级后残留的那份），不再生产第二份。
         *   顺带收益：不再有 653KB 文本 + 650KB 静态副本的双份解析，也不再需要「生成物比源旧」
         *   这种漂移（判据 system-v4200 G2 钉住 --check 一致）。
         *
         * 为什么保留这个函数名与签名：调用点（index.js 4 处 + browser 场景）与
         *   font-scale.test.mjs 的方法表都以它为契约；改名会牵动无关面。 */
        /* [v4.216.0] 先证明「设计系统真的在页面里」，再谈摘旧注入。
         *   背景：整份 UI 样式只从 manifest 的 css 入口（rp-entry.css）进来。
         *   宿主没读到这一步时（旧版 SillyTavern / 扩展缓存 / manifest 未生效），
         *   浏览器不会报错，页面只剩零散规则 —— 用户看到的就是「背景黑的烂的、
         *   UI 不像 iOS」。这是环境事实，必须由代码自己量出来，不能靠猜。 */
        const dsReport = ensureDesignSystemLoaded();
        /* 「表在」不等于「样式在」：0 规则时排一次延迟复核（见 verifyDesignSystemLater 注释）。 */
        if (dsReport && dsReport.loaded && !(dsReport.rules > 0)) verifyDesignSystemLater(dsReport);
        const styleId = 'st-phone-global-css';
        const existing = document.getElementById(styleId);
        /* 旧注入（任何版本）都必须摘掉：它带着 2008 处 !important，留着就继续压皮肤层。
         * 幂等：没有就什么都不做。 */
        if (existing) {
            try { existing.remove(); } catch (_e) { /* 已被宿主摘走：无妨 */ }
        }

        if (_globalCssLoadingPromise) {
            await _globalCssLoadingPromise;
            return;
        }

        _globalCssLoadingPromise = (async () => {
            /* [v4.92.0] 像素皮肤：仍是运行时追加（它只在主题包选 pixel 时该出现，
             *   且必须在 base 之后）。失败不阻塞手机可用 —— 像素化是呈现层增强。 */
            try {
                /* [fix] 像素皮肤只在主题包选 pixel 时加载。
                 *   原来是无条件注入：iOS v3 皮肤与像素皮肤同时生效，
                 *   pixel-skin 用 #phone-panel-content 前缀 + !important 压过 v3，
                 *   表现为「明明是 iOS 皮肤，看起来却是像素风」，且圆角被压平、
                 *   像素等宽字体与 iOS 字阶双轨打架。
                 *   非 pixel 包时顺手移除残留的 #rp-pixel-skin（切主题后必须摘掉）。 */
                const __pack = (() => {
                    try { return String(window.localStorage.getItem('phone-theme-pack') || 'default'); }
                    catch (_e) { return 'default'; }
                })();
                if (__pack !== 'pixel') {
                    const stale = document.getElementById('rp-pixel-skin');
                    if (stale) stale.remove();
                    /* 由外层 catch 静默吃掉：不是错误，是「这套皮肤不该加载」。 */
                    throw new Error('pixel-skin skipped (pack=' + __pack + ')');
                }
                const pr = await fetch(ST_PHONE_PIXEL_CSS_URL, { cache: 'no-cache' });
                if (pr.ok) {
                    const pcss = await pr.text();
                    let pstyle = document.getElementById('rp-pixel-skin');
                    if (!pstyle) { pstyle = document.createElement('style'); pstyle.id = 'rp-pixel-skin'; document.head.appendChild(pstyle); }
                    pstyle.textContent = pcss;
                }
            } catch (_e) { /* 像素皮肤加载失败静默降级 */ }
        })();

        await _globalCssLoadingPromise;
    }

    return {
        setStorage,
        normalizePhoneShellScalePercent,
        applyPhoneShellScale,
        normalizePhoneFontScalePercent,
        isProtectedPhoneFontElement,
        hasDirectPhoneText,
        shouldScalePhoneFontElement,
        restorePhoneFontEntry,
        capturePhoneFontEntry,
        rescanGlobalPhoneFonts,
        renderGlobalPhoneFontScale,
        requestGlobalPhoneFontScaleRender,
        applyGlobalFontScale,
        refreshGlobalFontScale,
        ensureGlobalTextColorOverrideStyle,
        applyGlobalTextColor,
        initColors,
        ensureGlobalPhoneCSS,
        ensureDesignSystemLoaded,
    };
}