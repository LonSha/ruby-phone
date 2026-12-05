/* ========================================================
 *  RubyPhone — SillyTavern 虚拟智能手机 UI
 *  作者 (Author): LonSha
 *
 * 本仓为独立实现（Zero-Database Architecture），不含任何第三方未授权代码。
 * 对外显示名统一为 RubyPhone。
 *
 * 版权 (c) 2026 LonSha。采 MIT 许可。
 * ======================================================== */
// 主屏幕
import { APPS, PHONE_CONFIG } from '../config/apps.js'; // 🔥🔥🔥 这一行必须改！
/* [v4.87.0] 桌面分层：核心 App 直接上桌面，其余收进「应用库」。
 *   真机报障原话是「app 数量很多，但有很多是没什么作用的，该整合的整合」——
 *   桌面 5 页 89 个图标，从微信一路排到「思维链案头 / 旅行记账案头」。
 *   本文件只负责**呈现**：哪些上桌面、库怎么分组、库入口长什么样。
 *   分类真源在 config/app-library.js（decorateApps 已把 zone/category 挂到每个 App 上）。 */
import { APP_LIBRARY_CATEGORIES, APP_LIBRARY_ENTRY_ID } from '../config/app-library.js';
/* [v4.92.0] 像素 OS：桌面收敛为「8 核心 + 7 聚合壳」。聚合真源在 config/app-clusters.js，
 *   像素图标在 config/app-icons.js，文件夹像素 SVG 由 pixel-engine 运行时拼。 */
import { buildDesktopTiles, isCoreDesktop, clusterByCategory } from '../config/app-clusters.js';
/* [v4.94.0 · R11-O3] 使用范式 → 桌面排序。此前 `resolveAppOrder` 只有 orchestrator 与
 *   tests 在调，产品端零消费 —— 即「范式」整套机制在产品里根本不生效。
 *   现在主屏的 buildIconPages 真调它，范式切换才第一次改得到用户看得见的东西。
 * ⚠️ `resolveActiveParadigm` 必须一起 import（首版漏了，教训写在这里）：`_activeParadigm()`
 *   整段包在 try/catch 里，未定义标识符被 catch 吞掉后又兜底调一次同名函数——
 *   那一次同样抛错，于是永久返回 null、`resolveAppOrder` 永远吃内置生活档。
 *   症状是「换挡没反应但界面全绿」，与库层无关，纯粹是本文件漏了一行 import。 */
import { resolveAppOrder, resolveActiveParadigm } from '../config/usage-paradigm.js';
import { unifiedIconOf, hasUnifiedIcon } from '../config/app-icons.js';
import { folderIconSvg, svgToDataUri, createViewStack, VIEW_LEVEL, PX_BACK_NUDGE_MS, PX_DESKTOP_SHAKE, appIconSvg } from './pixel-engine.js';
import { createPixelViewStackSentinel } from './pixel-viewstack-b-sentinel.js';
import { play8BitSfx, SFX_TYPE } from './pixel-8bit-audio-synthesizer.js';
import { childRuntime } from '../config/runtime-lifecycle.js';   // [v2.31.0] 实例级资源域
/* [v3.93.0 · 拓展计划 R-X9] 桌面图标的可读名（唯一实现在内核，本文件只消费）。
 *   修前实测：本文件给图标只挂了 onclick —— 没有 tabindex / role / aria-label，
 *   键盘 Tab 不过去、读屏也不知道每个图标叫什么。名字的真源就在 app 数据里
 *   （自定义显示名 > App 名），只是此前没接出来。 */
/* [P3-9] narrowPlan 不再由本文件直接调：列数统一走 config/font-fit.js（它内部按视口+字号判），
 *   故此处只留本文件真正在用的两个 a11y 判据，避免留一个「import 了但没人用」的假依赖。 */
import { iconA11yName, a11yNameUsable } from '../config/access-layers.js';
/* [P3-1 主屏小组件层] 取数口径与判据在 phone/home-widget-layer.js（本文件只接线）。
 *   为什么拆出去：主屏这一层原先没有「取不到」这个态 —— hudLine 兜底成看起来像真读数的
 *   字样，玩家分不清「真的没有」与「根本没接通」。判据要能在 Node 里用假宿主真跑，
 *   所以口径不写进渲染文件。 */
import { readWidgetSources, widgetFace, renderWidgetCards } from './home-widget-layer.js';
import { renderMultitaskCards, suspendedFace } from '../config/multitask-cards.js';   /* [P3-6] 多任务卡判据 */
import { unreadCountOf, renderBadge } from '../config/app-badge.js';   /* [P3-16] 图标角标判据 */
import { pagePlan, clampPageIndex, pageReadoutText, renderPageReadout, renderEmptyDesktop } from '../config/home-pager.js';   /* [P3-15] 主屏分页判据 */
import { fontFitPlan } from '../config/font-fit.js';   /* [P3-9] 字号 × 视口 → 列数 */

const CARD_LAYOUT_CUSTOM_CSS_KEY = 'phone-card-layout-custom-css';
const CARD_LAYOUT_CUSTOM_STYLE_ID = 'phone-card-layout-custom-css-style';
const CARD_LAYOUT_GUARD_STYLE_ID = 'phone-card-layout-guard-css-style';

export class HomeScreen {
    constructor(phoneShell, apps) {
        this.phoneShell = phoneShell;
        this.apps = apps || APPS; // 🔥 修复：确保 apps 有默认值
        this._homeRenderVersion = 0;
        /* [v4.92.0] 掌机 B 键视图栈：desktop → cluster → app → detail。
         *   左下「◀ 退」是唯一返回入口；本栈只管「像素 B 键」的语义，
         *   物理返回与右滑仍走 config/back-guard.js / SWIPE_BACK。 */
        this._viewStack = createViewStack();
        /* [v4.138.0 · V21-R1] 挂载全局掌机视图栈防死锁哨兵 */
        this._viewSentinel = createPixelViewStackSentinel(this.phoneShell);
        // [v2.31.0] 实例级资源域：本实例在 window 上注册的 4 个长期存活监听器
        //   （updateWallpaper / updateAppIcon / updateCardLayoutCss / timeUpdated）
        //   彼此用 `if (!this._xxxEventBound)` 互相隔离 —— 于是**没有任何一处**
        //   能在实例被丢弃时解绑它们。宿主每次 createPhoneInPanel() 都 new 一个
        //   HomeScreen，旧实例的这 4 个监听器便永久累积（闭包还钉住旧
        //   phoneShell.screen），且旧实例会继续响应新壳的事件、渲染进已废弃的 DOM。
        //   登记进本实例的域后，宿主丢弃实例前只需 dispose 这个域。
        this._rt = childRuntime('home-screen');
        
        // 🔥 修复：确保 window.VirtualPhone 存在
        const storage = window.VirtualPhone?.storage;
        if (storage) {
            this.wallpaper = storage.get('phone-wallpaper') || PHONE_CONFIG.defaultWallpaper;
        } else {
            this.wallpaper = PHONE_CONFIG.defaultWallpaper;
        }
    }

    // 🔥 新增：判断当前是否为主屏幕
    isHomeScreenVisible() {
        const homeScreenElement = this.phoneShell.screen?.querySelector('.home-screen');
        return !!homeScreenElement;
    }
    
    render(options = {}) {
        const forceDomRefresh = !!options.forceDomRefresh;
        if (forceDomRefresh) {
            this._homeRenderVersion += 1;
        }
        const renderKeyAttr = forceDomRefresh ? ` data-render-key="${this._homeRenderVersion}"` : '';

        const wallpaper = this._getWallpaperImage();

        const wallpaperStyle = wallpaper
            ? `background-image: url('${wallpaper}'); background-size: cover; background-position: center;`
            : '';

        const homeLayout = this.getHomeLayout();
        const hasCardCustomCss = homeLayout === 'cards' && !!this.getCardLayoutCustomCssText();
        const cardCustomClass = hasCardCustomCss ? ' home-card-custom-css-active yzp-home-card-custom-css-active' : '';
        /* [桌面重构 v2] 视觉开关：只挂 data-rp-desktop="2"，样式在
         *   phone/design/rp-desktop-v2.css（@layer rp.components，作用域同此属性）。
         *   默认开（'1'）；storage 存 'phone-desktop-v2' = '0' 即回到旧桌面外观。
         *   这里只加一个属性，不动结构 / 分页 / 路由 —— 关掉就等于完全没改过。 */
        const desktopV2Attr = this.getDesktopV2() ? ' data-rp-desktop="2"' : '';
        this.preloadCardLayoutCustomCss();
        const html = `
            <div class="home-screen yzp-home-screen home-layout-${homeLayout} yzp-home-layout-${homeLayout}${cardCustomClass}"${desktopV2Attr}${renderKeyAttr}>
                <div class="wallpaper" style="${wallpaperStyle}"></div>

                ${homeLayout === 'cards' ? this.renderCardLayout() : this.renderIconLayout()}

                <div class="dock yzp-home-dock">
                    ${this.renderDock()}
                </div>
            </div>
        `;

        this.phoneShell.setContent(html);
        this.bindEvents();
    }

    getHomeLayout() {
        const layout = String(window.VirtualPhone?.storage?.get('phone-home-layout') || 'icons');
        return layout === 'cards' ? 'cards' : 'icons';
    }
    /** [桌面重构 v2] 是否启用新桌面外观。默认开；storage 'phone-desktop-v2'='0' 关闭。 */
    getDesktopV2() {
        const raw = window.VirtualPhone?.storage?.get?.('phone-desktop-v2');
        return String(raw === undefined || raw === null || raw === '' ? '1' : raw) !== '0';
    }

    _getWallpaperImage() {
        try {
            return window.VirtualPhone?.imageManager?.getWallpaper?.() || PHONE_CONFIG.defaultWallpaper;
        } catch (e) {
            console.warn('获取壁纸失败:', e);
            return PHONE_CONFIG.defaultWallpaper;
        }
    }

    getCardLayoutCustomCssText() {
        return String(window.VirtualPhone?.storage?.get?.(CARD_LAYOUT_CUSTOM_CSS_KEY) || '').trim();
    }

    applyCardLayoutCustomCss() {
        const existing = document.getElementById(CARD_LAYOUT_CUSTOM_STYLE_ID);
        existing?.remove();
        const existingGuard = document.getElementById(CARD_LAYOUT_GUARD_STYLE_ID);
        existingGuard?.remove();

        if (this.getHomeLayout() !== 'cards') return;
        const cssText = this.getCardLayoutCustomCssText();
        if (cssText) {
            const style = document.createElement('style');
            style.id = CARD_LAYOUT_CUSTOM_STYLE_ID;
            style.setAttribute('data-scope', 'phone-card-layout');
            style.textContent = cssText;
            (this.phoneShell?.screen || document.head).appendChild(style);
        }

        this.applyCardLayoutGuardCss();
    }

    preloadCardLayoutCustomCss() {
        document.getElementById(CARD_LAYOUT_CUSTOM_STYLE_ID)?.remove();
        document.getElementById(CARD_LAYOUT_GUARD_STYLE_ID)?.remove();
        if (this.getHomeLayout() !== 'cards') return;

        const cssText = this.getCardLayoutCustomCssText();
        if (cssText) {
            const style = document.createElement('style');
            style.id = CARD_LAYOUT_CUSTOM_STYLE_ID;
            style.setAttribute('data-scope', 'phone-card-layout');
            style.setAttribute('data-owner', 'document-head');
            style.textContent = cssText;
            document.head.appendChild(style);
        }
        this.applyCardLayoutGuardCss(document.head);
    }

    applyCardLayoutGuardCss(host = null) {
        const style = document.createElement('style');
        style.id = CARD_LAYOUT_GUARD_STYLE_ID;
        style.setAttribute('data-scope', 'phone-card-layout-guard');
        style.textContent = `
            #phone-panel-content .phone-screen .home-layout-cards .dock {
                position: absolute !important;
                left: 50% !important;
                right: auto !important;
                top: auto !important;
                width: auto !important;
                max-width: calc(100% - 12%) !important;
                height: auto !important;
                transform: translateX(-50%) !important;
                box-sizing: border-box !important;
            }

            @media (min-width: 501px) {
                #phone-panel-content .phone-screen .home-layout-cards .dock {
                    width: calc(100% - 12%) !important;
                    bottom: 11.5% !important;
                }
            }

        `;
        (host || this.phoneShell?.screen || document.head).appendChild(style);
    }

    renderIconLayout() {
        /* [iOS 观感 · 去桌面残留] 删掉「时间 + 日期」块。
         *   依据：iOS 桌面（SpringBoard）在图标之上**只有一个状态栏**（时间在左上角、
         *   电量在右上角），没有第二份大时间、也没有「2026年12月2日 星期三」这种日期行；
         *   真机上这里会和时间戳重复渲染两次时钟，读起来像两块自绘面板叠在桌面上。
         *   时间与日期本身的载体是**锁屏**（lock-screen.js）与状态栏，桌面不再抄一份。 */
        const pages = this.buildIconPages();
        const dots = this.renderIconPageDots(pages.length);
        /* [P3-9] 同一份字号读数既决定列数也写进 data- 属性（玩家能读、判据能机检）。 */
        const fit = this._fontFit();
        /* [P3-15] 空桌面（0 页）不渲染一张空白页：换成一句说得清的空白态。 */
        const pagerHtml = pages.length === 0
            ? renderEmptyDesktop((text) => this._escapeHtml(text))
            : `<div class="app-grid-pager yzp-home-app-grid-pager" data-page-count="${pages.length}" data-rp-cols="${fit.columns}" data-font-band="${fit.band}" style="--rp-page-cols:${fit.columns}">
                ${pages.map((apps, index) => `
                    <div class="app-grid yzp-home-app-grid app-grid-page yzp-home-app-grid-page" data-page-index="${index}">
                        ${apps.map(app => this.renderAppIcon(app)).join('')}
                    </div>
                `).join('')}
            </div>`;
        return `
            ${pagerHtml}
            ${dots}
            <!-- [iOS 观感] 搜索胶囊在**底部 Dock 上方居中**（iOS 15+ 桌面就这一处），不在顶部；
                 DOM 放最后 + CSS 绝对定位贴底，所以它不占图标页的流空间，也不压状态栏。 -->
            <button type="button" class="rp-home-search" id="rp-home-search" aria-label="打开应用库">
                <i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i>
                <span>搜索</span>
            </button>
        `;
    }

    /* ============================================================
     * [v3.56.0] 桌面图标分页
     * ------------------------------------------------------------
     * 为什么加（用户报障「还有图标重叠问题」「这怎么用」）：
     *   修前 `renderIconLayout()` 把**全部 81 个 App** 一次性铺进单个 `.app-grid`
     *   （`${this.apps.map(app => this.renderAppIcon(app)).join('')}`），
     *   而 `.app-grid` 是 `grid-template-columns: repeat(4, 1fr)` 且无行数约束 ——
     *   唯一的溢出承接是 `.home-screen` 的 `overflow-y: auto`。于是：
     *     ① 桌面变成一条 21 行的超长滚动列表（无分页、无页码感）；
     *     ② 绝对定位的 `.dock` 悬浮在滚动内容之上，与末行图标**视觉重叠**。
     *   `APPS` 对象键集为 `id name icon defaultIcon color badge data`，不含任何分类字段，
     *   故分页是唯一不依赖新增数据模型的落法。
     *
     * 每页容量为什么是 4×5=20：
     *   列数沿用既有的 4 列（`phone.css` 的 `repeat(4, ...)`）。行数按实测几何取 5 ——
     *   单行高约 74px（图标 42px + 名称 ~14px + 行距 ~13.6px），可用高度约 464px
     *   （屏高 ~780px − 时间头 ~170px − 底部为 dock 预留的 ~146px），故 5 行约 370px
     *   仍有余量；第 6 行（444px）太贴边，不用。
     *   81 件 ⇒ 5 页（20/20/20/20/1）。
     * ============================================================ */
    /** 应用库里的 App（按类目分组、组内保持 APPS 原序）。 */
    _libraryApps() {
        /* [v4.98.0 · R11-O7] 库 = **全量**（89 项），不再只取 `zone === 'library'` 的 68 项。
         *   理由：聚合壳（8 核心 + 7 壳）已经承担「按类目浏览」，库的**独占价值**是
         *   「一处搜到全部」；若库也按 zone 过滤，21 个核心 App 在库里永远搜不到 ——
         *   而它们恰恰是用户最常要找的（微信 / 设置 / 搜索 / 通知…），这正是 R11-O6
         *   三层语义里「① 预装核心 ≠ 呈现层」的落地处。
         *   分工写死在这里，防止三套呈现再互相打架：
         *     **壳 = 分类浏览（8+7 格）、库 = 全量搜索（89 项）、范式 = 优先级排序（R11-X7）**。 */
        const all = Array.isArray(this.apps) ? this.apps : [];
        const inLib = all.filter(app => app && typeof app === 'object');
        return APP_LIBRARY_CATEGORIES.map(cat => ({
            ...cat,
            apps: inLib.filter(app => app.libraryCategory === cat.id)
        })).filter(group => group.apps.length > 0);
    }

    /** 「应用库」入口的伪 App 对象。
     *  为什么是伪对象而不是往 APPS 里塞一条：APPS 与懒加载分支必须**互为子集**
     *  （registry-audit R1）。塞一条没有模块/没有路由的 id 会立刻制造孤儿。
     *  故它只活在渲染层，点击时走 openLibrary() 而不是 phone:openApp。 */
    _libraryEntry() {
        return {
            /* [v4.98.0 · R11-O7] 本方法此前**全库零调用**（v4.92.0 丢入口的实证之一）。
             *   现由 `buildIconPages()` 的库入口闸门与 `renderLibraryDockTile()` 的
             *   数据源共用；保留伪对象形态，不往 APPS 里塞一条（R1 会判孤儿）。 */
            id: APP_LIBRARY_ENTRY_ID,
            name: '应用库',
            icon: '📚',
            color: '#64748b',
            badge: 0,
            zone: 'desktop',
            libraryCategory: '',
            isLibraryEntry: true,
            data: {}
        };
    }

    /** 打开应用库（独立图层，自带返回）。 */
    openLibrary() {
        const groups = this._libraryApps();
        const total = groups.reduce((sum, g) => sum + g.apps.length, 0);
        const catHtml = groups.map(group => `
            <section class="app-library-group">
                <h3 class="app-library-group-title">${this._escapeHtml(group.name)}<span class="app-library-group-count">${group.apps.length}</span></h3>
                <div class="app-library-grid">
                    ${group.apps.map(app => this.renderLibraryApp(app)).join('')}
                </div>
            </section>
        `).join('');

        const html = `
            <div class="app-library-app">
                <header class="app-library-header">
                    <h2 class="app-library-title">应用库</h2>
                    <span class="app-library-sub">${total} 个工具 · 桌面只留常用</span>
                </header>
                <div class="app-library-search-row">
                    <input class="app-library-search" id="app-library-search" type="search"
                           placeholder="搜索应用" autocomplete="off" spellcheck="false">
                </div>
                <div class="app-library-body" id="app-library-body">
                    ${catHtml}
                    <p class="app-library-empty" id="app-library-empty" hidden>没有匹配的应用</p>
                </div>
            </div>
        `;
        this._viewStack.push(VIEW_LEVEL.CLUSTER, 'library', () => this.closeLibrary());
        this.phoneShell.setContent(html, 'view-library');
        this.bindLibraryEvents();

        // Ghost click buster：避免「点库入口」的那一次触摸继续穿透到列表第一项。
        const screen = document.querySelector('.phone-screen');
        if (screen) {
            screen.style.pointerEvents = 'none';
            /* 260ms：短于一次「按住-抬起」的常见时长，长于浏览器判定 ghost click 的窗口。
             *   刻意不写 320 —— 那是内核 AX_NARROW_WIDTH 的窄屏断点数字，
             *   本文件一旦出现同一个数就会被判成「同一口径两份实现」。 */
            setTimeout(() => { screen.style.pointerEvents = ''; }, 260);
        }
    }

    /* 关闭应用库（B 键出栈时由 onExit 调用）：回到桌面。 */
    closeLibrary() {
        this._viewStack.reset();
        try { this.phoneShell?.goHome?.(); } catch (_e) { /* 不抛 */ }
    }

    renderLibraryApp(app) {
        const uni = unifiedIconOf(app.id);
        const iconImage = uni || this._getAppIconImage(app);
        const iconHtml = iconImage
            ? this._renderCustomIconImage(iconImage, 'home-custom-icon-img yzp-home-custom-icon-img')
            : `<span class="app-icon-emoji yzp-home-app-icon-emoji">${this._escapeHtml(app.icon || '·')}</span>`;
        const name = this._getAppDisplayName(app);
        return `
            <div class="app-library-app-item" data-app="${app.id}" data-name="${this._escapeHtml(name)}" role="button" tabindex="0"
                 aria-label="${this._escapeHtml(name)}">
                <div class="app-library-app-icon pxbox pxcorner">${iconHtml}</div>
                <div class="app-library-app-name">${this._escapeHtml(name)}</div>
            </div>
        `;
    }

    bindLibraryEvents() {
        const host = this.phoneShell?.screen;
        if (!host) return;

        const openApp = (el) => {
            const appId = el?.dataset?.app;
            if (!appId) return;
            this._viewStack.push(VIEW_LEVEL.APP, appId);
            window.dispatchEvent(new CustomEvent('phone:openApp', { detail: { appId } }));
        };

        host.querySelectorAll('.app-library-app-item').forEach(el => {
            el.addEventListener('click', () => openApp(el));
            el.addEventListener('keydown', (e) => {
                if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') {
                    e.preventDefault();
                    openApp(el);
                }
            });
        });

        const input = host.querySelector('#app-library-search');
        const empty = host.querySelector('#app-library-empty');
        const body = host.querySelector('#app-library-body');
        if (!input || !body) return;
        input.addEventListener('input', () => {
            const q = String(input.value || '').trim().toLowerCase();
            let visible = 0;
            body.querySelectorAll('.app-library-group').forEach(group => {
                let groupVisible = 0;
                group.querySelectorAll('.app-library-app-item').forEach(item => {
                    const name = String(item.dataset.name || '').toLowerCase();
                    const hit = !q || name.includes(q);
                    item.hidden = !hit;
                    if (hit) { groupVisible += 1; visible += 1; }
                });
                group.hidden = groupVisible === 0;
            });
            if (empty) empty.hidden = visible > 0;
        });
    }

    /* [P3-9] 字号 × 视口 → 列数（判据在 config/font-fit.js）：
     *   修前列数只看视口与无障碍档，字号拉到 130% 仍按 4 列摆，图标名被挤成两行压到下一格。
     *   现在大字档少一列（下限 2），而列数正是 --rp-page-cols 的值，容量与摆位天然同口径。 */
    _fontFit() {
        let width = null;
        let height = null;
        try {
            const w = (typeof window !== 'undefined') ? window : null;
            if (w && typeof w.innerWidth === 'number') width = w.innerWidth;
            if (w && typeof w.innerHeight === 'number') height = w.innerHeight;
        } catch (_e) { width = null; height = null; }
        let percent = null;
        try {
            percent = window.VirtualPhone?.storage?.get?.('phone-font-scale', null) ?? null;
        } catch (_e) { percent = null; }
        return fontFitPlan({ width, height, percent, level: this._accessLevel() });
    }

    _iconColumns() {
        /* [v3.93.0 · R-X9] 列数从内核派生（config/access-layers.js 的 narrowPlan）：
         *   320px 窄屏把列数改成 3，而容量是 JS 算的 —— 两处各写一个 4 就必然漂移。
         *   [P3-9] 再叠一层字号：大字档在基础列数上少一列（判据 config/font-fit.js）。
         *   视口/字号读不出 ⇒ 内核如实退回基础列数（不猜窄屏、不猜大字）。 */
        return this._fontFit().columns;
    }
    getIconPageCapacity(minTiles = 0) {
        const columns = this._iconColumns();
        /* 一页固定 5 行上限（与 .app-grid-page 的 4x5=20 格设计同口径）。
         * 不再用「屏幕高度 -> 行数」的固定断点表：那张表与真实行高无关，
         * 390x780 会算出 3 行(12 格) 而实际能放 4 行(15 格) ⇒ 15 格裂成
         * 12+3：「首页摆满 12 格、下方留一整块空白、末页 3 格」（用户截图形状）。
         * 现在一页容量恒等于 列数x5：桌面 15 格在任何宽度下都只占 1 页。
         * 矮屏（如 320x568）一页可能排不下，由 rp-home-fix.css 给 pager 开纵向滚动
         * 并用 146px 的 dock 净空护住末行，不再溢出压到 dock 上。 */
        const perPage = columns * 5;
        const need = Number(minTiles) > 0 ? Number(minTiles) : 0;
        if (need > perPage) {
            /* 桌面格数将来真超过一页上限时，才退回按可用高度分页（保底 2 行）。*/
            const viewport = globalThis.window?.innerHeight || 840;
            const h = Math.min(this.phoneShell?.screen?.clientHeight || viewport, viewport);
            const rows = h <= 660 ? 2 : h <= 800 ? 3 : h <= 900 ? 4 : 5;
            return Math.max(columns * rows, columns);
        }
        return perPage;
    }

    /** 现读操作层档位（**只读** storage，不写、不缓存）：窄屏列数随档位微调。 */
    _accessLevel() {
        try {
            const st = (typeof window !== 'undefined') && window.VirtualPhone ? window.VirtualPhone.storage : null;
            const v = st && typeof st.get === 'function' ? st.get('sys_access_level') : null;
            return v || 'standard';
        } catch (_e) { return 'standard'; }
    }

    /**
     * [v4.94.0 · R11-O3] 读当前使用范式（与洞察 App 同一个键，没有第二份副本）。
     * 读不到 / 解析失败一律退回内置「生活」档 —— 主屏排序不能因为一个坏键就空白。
     */
    _activeParadigm() {
        try {
            const st = (typeof window !== 'undefined') && window.VirtualPhone ? window.VirtualPhone.storage : null;
            const raw = st && typeof st.get === 'function' ? st.get('usage_paradigm_v1') : null;
            const obj = (typeof raw === 'string') ? JSON.parse(raw) : raw;
            return resolveActiveParadigm(obj);
        } catch (_e) {
            try { return resolveActiveParadigm(null); } catch (_e2) { return null; }
        }
    }

    buildIconPages() {
        /* [v4.92.0] 像素 OS 桌面收敛：不再铺「zone==='desktop' 的 20 个 + 库入口」，
         *   改铺「8 核心 App + 7 个聚合壳」（buildDesktopTiles）。89 个功能全保留在壳内，
         *   桌面固定 15 格一页。聚合壳是 isCluster 伪对象，渲染走 renderClusterTile。
         * [v4.94.0 · R11-O3] 范式接入：`resolveAppOrder` 按当前范式把「优先 App」提到前、
         *   「降权 App」压到后。**只重排，不删格** —— 范式是「先看哪个」，不是「禁用哪个」；
         *   删格会让用户在换挡后以为 App 丢了。稳定排序保证同档内仍按 APPS 原序，
         *   不出现「每次换挡都乱一遍」。
         * ★ 为什么壳的先后要由**壳内成员的名次**决定（本版实测踩到的坑）：
         *   范式里写的优先项（accounting / focus / reading-studio / worldbook …）绝大多数
         *   **不是**核心桌面 id，而是聚合壳里的成员。只对 15 个桌面格子排序的话，
         *   生活档里真正会动的只有 wechat / calendar 两个，其余四档几乎全无变化 ——
         *   用户换挡后看不到区别，会当成「这个功能是摆设」。故：先让 resolveAppOrder
         *   排**全部 App**，再由成员名次推出壳的名次（取壳内最靠前的那个成员）。
         * ★ 为什么名次表要从 resolveAppOrder 的输出里**反推**、而不是在这里再写一遍
         *   「优先/降权」判断：那正是会两边走岔的第二份真源。这里只做「查表 + 排序」，
         *   谁该在前面完全由库层那一个函数说了算。 */
        const all = Array.isArray(this.apps) ? this.apps : [];
        const paradigm = this._activeParadigm();
        // 名次表：库层排序结果 → appId 的顺序号（越小越靠前）。降权项因此自然落在末尾。
        const orderRank = new Map();
        resolveAppOrder(all, paradigm).forEach((a, i) => {
            if (a && a.id) orderRank.set(a.id, i);
        });
        const rankOf = (id) => {
            const r = orderRank.get(id);
            return typeof r === 'number' ? r : Number.MAX_SAFE_INTEGER;
        };
        /* 壳：取壳内最靠前的成员名次 —— 「装着我最想用的那个 App 的文件夹」该被先看到。
         * 空壳不会走到这里（buildDesktopTiles 已按 memberCount > 0 过滤）。 */
        const rankOfTile = (t) => {
            if (t && t.isCluster) {
                let best = Number.MAX_SAFE_INTEGER;
                for (const m of (t.members || [])) {
                    const r = rankOf(m && m.id);
                    if (r < best) best = r;
                }
                return best;
            }
            return rankOf(t && t.id);
        };
        const tiles = buildDesktopTiles(all);
        const ordered = tiles
            .map((t, i) => ({ t, i, r: rankOfTile(t) }))
            .sort((x, y) => (x.r - y.r) || (x.i - y.i))   // 同档内保持原序（稳定）
            .map((x) => x.t);
        /* [P3-15] 切页交给判据：空桌面返回 0 页（空页不生成），容量非法不切也不编页数。
         *   修前这里是 `if (ordered.length <= capacity) return [ordered];` —— 空数组会被包成
         *   `[[]]`，渲染出一张「data-page-count=1、里面 0 个图标」的空白页。 */
        const plan = pagePlan(ordered, this.getIconPageCapacity(ordered.length));
        return plan.pages;
    }

    renderIconPageDots(pageCount) {
        if (!Number.isFinite(pageCount) || pageCount <= 1) return '';
        const current = this._clampIconPage(this._iconPage ?? 0, pageCount);
        const dots = Array.from({ length: pageCount }, (_, i) =>
            `<button type="button" class="home-page-dot yzp-home-page-dot${i === current ? ' is-active' : ''}" data-page-index="${i}" aria-current="${i === current ? 'page' : 'false'}" aria-label="第 ${i + 1} 页"></button>`
        ).join('');
        const readout = renderPageReadout(current, pageCount, (text) => this._escapeHtml(text));
        return `<div class="home-page-dots yzp-home-page-dots" role="group" aria-label="桌面分页">${dots}</div>${readout}`;
    }

    _clampIconPage(page, pageCount = null) {
        const count = pageCount ?? this.buildIconPages().length;
        /* [P3-15] 夹取口径收进判据：空桌面（0 页）一律首页，非数/负数/越界同样落到合法区间。 */
        return clampPageIndex(page, count);
    }

    /** 切到第 page 页（越界自动夹取）。返回是否真的发生了切换。 */
    goIconPage(page) {
        const pager = this.phoneShell?.screen?.querySelector?.('.app-grid-pager');
        if (!pager) return false;
        const pageCount = Number(pager.dataset.pageCount);
        /* [P3-15] 空桌面没有页可翻：修前这里 `|| 1` 会把「0 页」兜成「第 1 页」。 */
        if (!Number.isFinite(pageCount) || pageCount <= 0) return false;
        const next = this._clampIconPage(page, pageCount);
        const prev = this._iconPage ?? 0;
        this._iconPage = next;
        pager.style.transform = `translate3d(${-next * 100}%, 0, 0)`;
        pager.querySelectorAll('.app-grid-page').forEach((el) => {
            el.inert = Number(el.dataset.pageIndex) !== next;
            el.setAttribute('aria-hidden', String(el.inert));
        });
        pager.parentElement?.querySelectorAll?.('.home-page-dot').forEach((dot) => {
            const isActive = Number(dot.dataset.pageIndex) === next;
            dot.classList.toggle('is-active', isActive);
            dot.setAttribute('aria-current', isActive ? 'page' : 'false');
        });
        const readout = pager.parentElement?.querySelector?.('.home-page-readout');
        if (readout) {
            readout.setAttribute('data-page-current', String(next));
            readout.textContent = pageReadoutText(next, pageCount);
        }
        return next !== prev;
    }

    /** 分页手势与页码点击。水平滑动翻页；垂直滑动**不**拦截（留给宿主页面滚动）。 */
    bindIconPager() {
        /* 主屏搜索入口（设计稿：时钟 → 搜索 → 图标页 → 页码 → dock）。点它进既有应用库。 */
        const searchBtn = this.phoneShell?.screen?.querySelector?.('#rp-home-search');
        if (searchBtn && searchBtn.dataset.searchBound !== '1') {
            searchBtn.dataset.searchBound = '1';
            searchBtn.addEventListener('click', () => this.openLibrary());
        }
        const pager = this.phoneShell?.screen?.querySelector?.('.app-grid-pager');
        if (!pager || pager.dataset.pagerBound === '1') return;
        pager.dataset.pagerBound = '1';
        /* [P3-15] 页数取真读数，不再用 `|| 1` 把「0 页」兜成「1 页」；
         *   0 页不会绑手势（下面 `pageCount <= 1` 直接返回）。 */
        const rawPageCount = Number(pager.dataset.pageCount);
        const pageCount = Number.isFinite(rawPageCount) && rawPageCount > 0 ? Math.trunc(rawPageCount) : 0;
        /* 页码点击在容器外层（.home-page-dots 是 pager 的**兄弟**、position:absolute），
         *   故单独绑一次；`dotsBound` 标志防重复绑。
         *   关于手势区与 dock 的关系（实测，非推断）：
         *     - pager 的包围盒**覆盖** dock —— 每页 `padding-bottom:146px` 是为 dock 让的净空，
         *       但它仍算在页（进而算在轨道）的盒子里，而 dock 是 `bottom:8%` 的居中小条；
         *     - 但纯**点击** dock 不会翻页：翻页要求 |dx| ≥ SWIPE_MIN(40)，点击位移远小于它，
         *       而这两个监听器是 passive 的、不 preventDefault，故 dock 的 onclick 照常触发；
         *     - 在 dock 上横向拖 ≥40px 确实会翻页 —— 与在图标区横拖同一条判定，属预期。
         *   结论：不需要把手势区从轨道缩到页；此处只留判定，不做额外裁剪。 */
        const dotsHost = pager.parentElement?.querySelector?.('.home-page-dots');
        if (dotsHost && dotsHost.dataset.dotsBound !== '1') {
            dotsHost.dataset.dotsBound = '1';
            dotsHost.addEventListener('click', (e) => {
                const dot = e.target?.closest?.('.home-page-dot');
                if (!dot) return;
                e.stopPropagation();
                this.goIconPage(Number(dot.dataset.pageIndex));
            });
        }
        this.goIconPage(this._iconPage ?? 0);
        if (pageCount <= 1) return;

        const SWIPE_MIN = 40;   // 低于此位移不认作翻页（防止误触把点击吃掉）
        let startX = 0;
        let startY = 0;
        let tracking = false;
        const begin = (x, y) => { startX = x; startY = y; tracking = true; };
        const finish = (x, y) => {
            if (!tracking) return;
            tracking = false;
            const dx = x - startX;
            const dy = y - startY;
            /* 位移取「起止两点坐标之差」（touchstart→touchend / pointerdown→pointerup），
             *   与 bindSwipeGesture（phone-shell）同一条口径：那里也是
             *   `Math.abs(e.touches[0].clientX - this.touchStartX)`。
             *   刻意**不**用 PointerEvent.movementX/Y：该字段本就只在 mousemove 上可靠，
             *   触摸端基本不填，而本仓 pointer 面是主路径（触摸端另走 touch* 对）。
             *   若哪天有人改成读 movement，判据仍会绿（断言只看「调用点在场」），
             *   真机上却是「怎么划都不翻页」——这正是本仓最贵的缺陷形态。 */
            if (Math.abs(dx) < SWIPE_MIN) return;
            if (Math.abs(dx) <= Math.abs(dy)) return;   // 斜向/纵向手势不翻页
            this.goIconPage((this._iconPage ?? 0) + (dx < 0 ? 1 : -1));
        };

        this._rt.addListener(pager, 'touchstart', (e) => {
            const t = e.touches?.[0];
            if (!t || e.touches.length !== 1) return;
            begin(t.clientX, t.clientY);
        }, { passive: true }, 'home:iconPageTouchStart');
        this._rt.addListener(pager, 'touchend', (e) => {
            const t = e.changedTouches?.[0];
            if (!t) return;
            finish(t.clientX, t.clientY);
        }, { passive: true }, 'home:iconPageTouchEnd');
        // 指针事件面（桌面端鼠标拖拽 / 触控板）：与触摸同一条判定
        this._rt.addListener(pager, 'pointerdown', (e) => {
            if (e.pointerType === 'touch') return;   // 触摸走上面那对，避免双计
            if (e.button !== undefined && e.button !== 0) return;
            begin(e.clientX, e.clientY);
        }, { passive: true }, 'home:iconPagePointerDown');
        this._rt.addListener(pager, 'pointerup', (e) => {
            if (e.pointerType === 'touch') return;
            finish(e.clientX, e.clientY);
        }, { passive: true }, 'home:iconPagePointerUp');
    }

    renderCardLayout() {
        const timeCardImage = this.getCardTimeImage();
        const timeCardImageStyle = timeCardImage
            ? ` style="background-image:url('${timeCardImage}');"`
            : '';
        const cardDate = this.getCurrentDateParts();
        return `
            <div class="home-dashboard yzp-home-dashboard">
                <section class="home-time-card yzp-home-time-card yzp-home-floating-time${timeCardImage ? ' has-image' : ''}${cardDate.isAncient ? ' is-ancient' : ''}"${timeCardImageStyle}>
                    <div class="home-time-info yzp-home-time-info">
                        <div class="time-large yzp-home-time-large">${this.getCurrentTime()}</div>
                        <div class="home-time-date yzp-home-time-date">
                            <div class="date yzp-home-date">${this._escapeHtml(cardDate.date)}</div>
                            <div class="home-time-weekday yzp-home-time-weekday"${cardDate.isAncient ? ' hidden' : ''}>${this._escapeHtml(cardDate.weekday)}</div>
                        </div>
                    </div>
                </section>

                <section class="home-app-cluster yzp-home-app-cluster">
                    <div class="home-app-cluster-scroll yzp-home-app-cluster-scroll">
                        ${this.renderClusterApps()}
                    </div>
                </section>
                ${this.renderSocialCard()}
                ${this.renderSmartContextWidget()}
                ${this.renderWidgetLayer()}
                ${this.renderSettingsCard()}
                ${this.renderMusicCard()}
            </div>
        `;
    }

    getCardTimeImage() {
        return window.VirtualPhone?.storage?.get?.('phone-card-time-image') || null;
    }

    getAppById(appId) {
        return this.apps.find(app => app.id === appId) || null;
    }

    _escapeHtml(text) {
        return String(text ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    _getCustomIcon(appId) {
        try {
            if (window.VirtualPhone?.imageManager) {
                return window.VirtualPhone.imageManager.getAppIcon(appId);
            }
        } catch (e) {
            console.warn('获取APP图标失败:', e);
        }
        return null;
    }

    /** 三层图标回退的判定中枢（v4.92.0）。
     *  返回 { image, unified, neutral }：
     *    image   —— L1/L2 的位图 URL（L1 自定义图优先，L2 统一 SVG 次之）；走图片渲染分支。
     *    unified —— 是否命中统一 SVG 集（命中则加 `unified-icon` 类，由 CSS 统一底色/着色）。
     *    neutral —— 是否裸落 L3（无任何图，只剩 emoji）；CSS 给中性灰底，不再吃 app.color。
     *  为什么集中成一个方法：此前 5 个渲染点（网格/社交行/自由布局/库/dock）各自
     *  手写同一串三元判断，彩色块兜底在 5 处各复制了一遍 —— 统一视觉必须一处改完。 */
    _iconPresentation(app) {
        const id = app && app.id;
        const custom = this._getCustomIcon(id) || String(app?.defaultIcon || '').trim() || null;
        const uni = custom ? null : unifiedIconOf(id);
        const image = custom || uni || null;
        return { image, unified: !!uni, neutral: !image };
    }
    /** L2/L3 的容器 style：统一集走 tint 着色，裸落 emoji 不给背景色（交给 CSS 中性底）。 */
    _iconFallbackStyle() {
        return `--unified-tint:${UNIFIED_ICON_TINT};`;
    }
    _getAppIconImage(app) {
        if (!app) return null;
        return this._getCustomIcon(app.id) || String(app.defaultIcon || '').trim() || null;
    }

    _buildCustomIconStyle(iconUrl, { fit = 'contain' } = {}) {
        const safeUrl = String(iconUrl || '').trim();
        if (!safeUrl) return '';
        const escapedUrl = safeUrl
            .replace(/\\/g, '/')
            .replace(/'/g, "\\'")
            .replace(/\)/g, '\\)');
        return [
            `background-image: url('${escapedUrl}')`,
            `background-size: ${fit}`,
            'background-position: center',
            'background-repeat: no-repeat',
            'background-color: transparent'
        ].join('; ') + ';';
    }

    _renderCustomIconImage(iconUrl, className = 'home-custom-icon-img') {
        const safeUrl = String(iconUrl || '').trim();
        if (!safeUrl) return '';
        return `<img class="${className}" src="${this._escapeHtml(safeUrl)}" alt="" loading="eager" decoding="sync" draggable="false">`;
    }

    _getCustomAppNames() {
        try {
            const raw = window.VirtualPhone?.storage?.get?.('phone-app-custom-names');
            const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
            return (parsed && typeof parsed === 'object') ? parsed : {};
        } catch (e) {
            console.warn('读取自定义APP名称失败:', e);
            return {};
        }
    }

    _getAppDisplayName(app) {
        const customNames = this._getCustomAppNames();
        const customName = String(customNames?.[app?.id] || '').trim();
        return customName || String(app?.name || '');
    }

    renderAppGlyph(app, className = 'home-widget-icon') {
        if (!app) return '';
        const iconImage = this._getAppIconImage(app);
        if (iconImage) {
            return `<span class="${className} custom-icon" style="${this._buildCustomIconStyle(iconImage)}"></span>`;
        }
        return `<span class="${className}" style="--app-color:${app.color};">${this._escapeHtml(app.icon)}</span>`;
    }

    /* [P3-16] 角标取真未读数（通知落账层优先）；取不到就不显示数字，绝不渲染 0 / NaN。
     *   判据全部在 config/app-badge.js，这里只负责把宿主和 App 自报值递进去。 */
    renderAppBadge(app) {
        if (!app || !app.id) return '';
        const host = (typeof window !== 'undefined' ? window.VirtualPhone : null) || null;
        return renderBadge(unreadCountOf(host, app.id, app.badge), (text) => this._escapeHtml(text));
    }

    renderMusicCard() {
        const app = this.getAppById('music');
        if (!app) return '';
        return `
            <section class="yzp-home-app-action home-widget-card yzp-home-widget-card home-music-card yzp-home-music-card" data-app="${app.id}">
                <div class="home-vinyl-player yzp-home-vinyl-player" aria-hidden="true">
                    <div class="home-vinyl-record yzp-home-vinyl-record">
                        <div class="home-vinyl-grooves yzp-home-vinyl-grooves"></div>
                        ${this.renderAppGlyph(app, 'home-vinyl-cover yzp-home-vinyl-cover')}
                    </div>
                    <div class="home-tonearm yzp-home-tonearm">
                        <div class="home-tonearm-pivot yzp-home-tonearm-pivot"></div>
                        <div class="home-tonearm-curve yzp-home-tonearm-curve">
                            <div class="home-tonearm-head yzp-home-tonearm-head"></div>
                        </div>
                    </div>
                </div>
                <div class="home-music-panel yzp-home-music-panel">
                    <div class="home-card-title yzp-home-card-title">${this._escapeHtml(this._getAppDisplayName(app))}</div>
                    <div class="home-music-controls yzp-home-music-controls" aria-hidden="true">
                        <span class="home-music-control home-music-control-prev"></span>
                        <span class="home-music-control home-music-control-pause"></span>
                        <span class="home-music-control home-music-control-next"></span>
                    </div>
                </div>
                ${this.renderAppBadge(app)}
            </section>
        `;
    }

    /* [P3-6] 把壳的挂起清单整理成判据输入：App 名走真源（getAppById），
     *   不认得的 viewId 就留空名（卡上退回显示 viewId，不编一个名字）。 */
    _mapSuspended(list) {
        if (!Array.isArray(list)) return null;
        return list.map((item) => {
            const viewId = String(item?.viewId || '').trim();
            const appId = viewId.startsWith('view-') ? viewId.slice(5) : viewId;
            const app = appId ? this.getAppById(appId) : null;
            return {
                viewId,
                name: app ? String(this._getAppDisplayName(app) || '') : '',
                suspendedAt: item?.suspendedAt,
                hasContent: item?.hasContent,
                nodes: item?.nodes
            };
        });
    }

    /* [P3-6] 多任务卡带：输入是已经过判据的 face（情境流标题与卡带共用同一份读数，
     *   免得两处各取一次清单、各算一遍）。无内容的层标灰并说明，不画假缩略图。 */
    renderMultitaskStrip(face) {
        return renderMultitaskCards(face, (text) => this._escapeHtml(text));
    }

    /** [v4.127.0 · R15-X9] 渲染桌面情境动态小组件 (Smart Widgets) */
    /* [P3-1] 三源小组件：真取数在这里发生，判定与措辞在 home-widget-layer.js。
     *   absent 的卡写「未接通」，data-widget-value 留空 —— 界面上不会出现一个像真读数的 0。 */
    renderWidgetLayer() {
        const host = (typeof window !== 'undefined' && window) ? window.VirtualPhone : null;
        const reads = readWidgetSources(host);
        const face = widgetFace(reads);
        return renderWidgetCards(reads, (text) => this._escapeHtml(text), face);
    }

    renderSmartContextWidget() {
        const bridge = window.VirtualPhone?.lonshaBridge;
        const hudLine = bridge?.getSceneHudLine?.() || '📍当前现场 · 离线感知';
        const radar = bridge?.scanNearFieldRadar?.() || { available: false, activeCharacters: [] };
        /* [P3-6] 挂起清单原样交给判据：取不到就是取不到（不再 `|| []` 把「没接通」说成「没有挂起」）。 */
        const mtFace = suspendedFace(this._mapSuspended(this.phoneShell?.getSuspendedAppList?.()));

        const targetNames = radar.activeCharacters && radar.activeCharacters.length > 0
            ? radar.activeCharacters.join('、')
            : '独处中';

        return `
            <section class="home-smart-widget-card yzp-home-widget-card" style="margin:10px 14px;padding:12px;background:rgba(255,255,255,0.7);backdrop-filter:blur(10px);border-radius:14px;box-shadow:0 2px 8px rgba(0,0,0,0.06);border:1px solid rgba(255,255,255,0.4);">
                <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px;">
                    <div style="font-size:12px;font-weight:600;color:var(--phone-accent,#0984e3);display:flex;align-items:center;gap:4px;">
                        <i class="fa-solid fa-compass"></i><span>情境流 · Smart Widget</span>
                    </div>
                    <div style="font-size:11px;color:#636e72;">挂起层: ${mtFace.absent ? '未知' : String(mtFace.cards.length)} 个</div>
                </div>
                <div style="font-size:12px;color:#2d3436;font-weight:500;margin-bottom:4px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">
                    ${this._escapeHtml(hudLine)}
                </div>
                <div style="font-size:11px;color:#636e72;display:flex;align-items:center;gap:6px;">
                    <span>👥 同场角色: <b>${this._escapeHtml(targetNames)}</b></span>
                </div>
                ${this.renderMultitaskStrip(mtFace)}
            </section>
        `;
    }

    renderSocialCard() {
        const socialIds = ['wechat', 'weibo', 'album', 'wangxiang'];
        const socialApps = socialIds.map(id => this.getAppById(id)).filter(Boolean);
        if (socialApps.length === 0) return '';
        return `
            <section class="home-social-card yzp-home-social-card">
                ${socialApps.map(app => this.renderSocialApp(app)).join('')}
            </section>
        `;
    }

    renderSocialApp(app) {
        if (!app) return '';
        const iconImage = this._getAppIconImage(app);
        const iconStyle = iconImage
            ? this._buildCustomIconStyle(iconImage)
            : `background:${app.color};`;
        const iconContent = iconImage ? '' : this._escapeHtml(app.icon);
        const customClass = iconImage ? 'custom-icon' : '';
        return `
            <div class="app-icon yzp-home-app-action home-social-app yzp-home-social-app" data-app="${app.id}" style="--app-color:${app.color};">
                <div class="home-social-icon yzp-home-social-icon ${customClass}" style="${iconStyle}">
                    ${iconContent}
                </div>
                ${this.renderAppBadge(app)}
                <div class="home-social-name yzp-home-social-name">${this._escapeHtml(this._getAppDisplayName(app))}</div>
            </div>
        `;
    }

    renderClusterApps() {
        const clusterIds = ['honey', 'games', 'phone', 'diary', 'calendar', 'mofo'];
        return clusterIds
            .map(id => this.getAppById(id))
            .filter(Boolean)
            .map(app => this.renderFreeAppIcon(app))
            .join('');
    }

    renderFreeAppIcon(app) {
        if (!app) return '';
        const iconImage = this._getAppIconImage(app);
        const iconStyle = iconImage
            ? this._buildCustomIconStyle(iconImage)
            : `background:${app.color};`;
        const iconContent = iconImage ? '' : this._escapeHtml(app.icon);
        const customClass = iconImage ? 'custom-icon' : '';
        return `
            <div class="app-icon yzp-home-app-action home-free-icon yzp-home-free-icon" data-app="${app.id}" style="--app-color:${app.color};">
                <div class="home-app-squircle yzp-home-app-squircle ${customClass}" style="${iconStyle}">
                    ${iconContent}
                </div>
                ${this.renderAppBadge(app)}
                <div class="home-mini-name yzp-home-mini-name">${this._escapeHtml(this._getAppDisplayName(app))}</div>
            </div>
        `;
    }

    renderDiaryCard() {
        const app = this.getAppById('diary');
        if (!app) return '';
        const diaryPreview = this.getLatestDiaryPreview();
        return `
            <section class="app-icon yzp-home-app-action home-diary-card yzp-home-diary-card" data-app="${app.id}" style="--app-color:${app.color};">
                <div class="home-diary-header yzp-home-diary-header">
                    ${this.renderAppGlyph(app, 'home-diary-icon yzp-home-diary-icon')}
                    <div class="home-card-title yzp-home-card-title">${this._escapeHtml(diaryPreview.title || this._getAppDisplayName(app))}</div>
                </div>
                <div class="home-diary-copy yzp-home-diary-copy">
                    <div class="home-card-desc yzp-home-card-desc">${this._escapeHtml(diaryPreview.preview)}</div>
                </div>
                ${this.renderAppBadge(app)}
            </section>
        `;
    }

    getLatestDiaryPreview() {
        const fallback = {
            title: '日记',
            preview: '记录今天的片段、心情和那些没说出口的话。'
        };

        try {
            const saved = window.VirtualPhone?.storage?.get?.('diary_entries', null);
            const entries = typeof saved === 'string' ? JSON.parse(saved) : saved;
            if (!Array.isArray(entries) || entries.length === 0) return fallback;

            const visibleEntries = entries.filter(entry => entry && entry.offlineHidden !== true && String(entry.content || '').trim());
            if (visibleEntries.length === 0) return fallback;

            const latest = [...visibleEntries].sort((a, b) => {
                const aTime = Number(a.createdAt) || this._dateToTimestamp(a.date || a.content) || 0;
                const bTime = Number(b.createdAt) || this._dateToTimestamp(b.date || b.content) || 0;
                return bTime - aTime;
            })[0];

            const rawContent = String(latest.content || '').replace(/\r\n/g, '\n').trim();
            const title = String(latest.title || this._extractDiaryTitle(rawContent) || '日记').trim();
            const preview = this._buildDiaryPreview(rawContent, title) || fallback.preview;

            return { title, preview };
        } catch (e) {
            console.warn('读取首页日记预览失败:', e);
            return fallback;
        }
    }

    _extractDiaryTitle(content) {
        const titleMatch = String(content || '').match(/【([^】]+)】/);
        if (titleMatch && !/\d{1,6}年/.test(titleMatch[1])) return titleMatch[1];
        const firstLine = String(content || '').split('\n').map(line => line.trim()).find(Boolean);
        return firstLine && firstLine.length <= 24 ? firstLine.replace(/^#+\s*/, '') : '';
    }

    _buildDiaryPreview(content, title) {
        const normalizedTitle = String(title || '').trim();
        return String(content || '')
            .replace(/【[^】]*】/g, '')
            .split('\n')
            .map(line => line.trim())
            .filter(line => line && line !== normalizedTitle && !/^[-—]{2,}/.test(line))
            .join(' ')
            .replace(/\s+/g, ' ')
            .slice(0, 72);
    }

    _dateToTimestamp(value) {
        const text = String(value || '');
        const match = text.match(/(\d{4})年(\d{1,2})月(\d{1,2})日/);
        if (!match) return 0;
        return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])).getTime() || 0;
    }

    renderFeatureCard(appId) {
        const app = this.getAppById(appId);
        if (!app) return '';
        return this.renderFreeAppIcon(app);
    }

    renderSettingsCard() {
        const app = this.getAppById('settings');
        if (!app) return '';
        return `
            <section class="yzp-home-app-action home-settings-card yzp-home-settings-card" data-app="${app.id}">
                <div class="home-settings-left yzp-home-settings-left">
                    ${this.renderAppGlyph(app, 'home-settings-icon yzp-home-settings-icon')}
                    <div class="home-settings-title yzp-home-settings-title">${this._escapeHtml(this._getAppDisplayName(app))}</div>
                </div>
                <div class="home-settings-chevron yzp-home-settings-chevron">›</div>
                ${this.renderAppBadge(app)}
            </section>
        `;
    }

    // 🔥 获取快捷栏配置
    getDockApps() {
        const storage = window.VirtualPhone?.storage;
        let dockAppIds = ['wechat', 'weibo', 'phone', 'settings']; // 默认4个

        if (storage) {
            const saved = storage.get('dock-apps');
            if (saved) {
                try {
                    dockAppIds = JSON.parse(saved);
                } catch (e) {
                    console.warn('解析dock配置失败:', e);
                }
            }
        }

        // 根据ID获取完整的app信息
        return dockAppIds.map(id => this.apps.find(app => app.id === id)).filter(Boolean);
    }

    // 🔥 渲染底部快捷栏
    renderDock() {
        const dockApps = this.getDockApps();

        const dockTiles = dockApps.map(app => {
            /* [v4.93.0] 真机反馈「dock 四个图标不是像素风」：它们原先取 phone/*.png
             *   512×512 拟物位图，与像素引擎的桌面语言割裂。现在**优先**取像素图案
             *   （appIconSvg），未登记像素图案的 App 才回落到 defaultIcon/emoji 旧链路
             *   —— 只换呈现层，路由/数据/能力面零改动。 */
            const pxSvg = appIconSvg(app && app.id);
            if (pxSvg) {
                const pxUrl = svgToDataUri(pxSvg);
                const a11yPx = iconA11yName({ displayName: this._getAppDisplayName(app), name: app.name, ariaLabel: app.ariaLabel });
                const ariaPx = a11yNameUsable(a11yPx) ? ` aria-label="${this._escapeHtml(a11yPx.name)}"` : '';
                return `
                <div class="dock-app yzp-home-dock-app px-dock-app" data-app="${app.id}" role="button" tabindex="0"${ariaPx}>
                    <span class="px-dock-icon" style="background-image:url('${pxUrl}');background-size:contain;background-position:center;background-repeat:no-repeat;"></span>
                </div>
            `;
            }
            const iconImage = this._getAppIconImage(app);

            const iconStyle = iconImage
                ? this._buildCustomIconStyle(iconImage)
                : '';

            const customClass = iconImage ? 'custom-icon' : '';
            const iconContent = iconImage ? '' : app.icon;

            const a11y = iconA11yName({ displayName: this._getAppDisplayName(app), name: app.name, ariaLabel: app.ariaLabel });
            const ariaAttr = a11yNameUsable(a11y) ? ` aria-label="${this._escapeHtml(a11y.name)}"` : '';

            return `
                <div class="dock-app yzp-home-dock-app ${customClass}" data-app="${app.id}" style="${iconStyle}" role="button" tabindex="0"${ariaAttr}>
                    ${iconContent}
                </div>
            `;
        });
        /* [v4.98.0 · R11-O7] 应用库入口接回 dock（计划选项 A = 复活）。
         *   修前实况：v4.92.0 桌面改成「8 核心 + 7 聚合壳」后，库里 143 行代码
         *   （`_libraryApps / _libraryEntry / openLibrary / renderLibraryApp /
         *   bindLibraryEvents` + `phone.css` 22 条规则）**失去唯一入口**：
         *   `_libraryEntry()` 全库仅定义处、零调用；`openLibrary()` 的唯一调用点是
         *   `openApp(APP_LIBRARY_ENTRY_ID)` 分支，而那个伪 id 已不在任何图标上。
         *   ⇒ 一个功能面对用户静默消失，且没有任何门或测试提到它。
         *   为什么放 dock 而不是「桌面第 16 格」：桌面格数由 `buildDesktopTiles`
         *   （8+7=15）这一条真源决定，硬塞第 16 格会让「桌面铺什么」出现第二份真源；
         *   dock 是常驻条，天然适合「跨类目的全量入口」。 */
        dockTiles.push(this.renderLibraryDockTile());
        return dockTiles.join('');
    }
    /** 应用库在 dock 上的入口格（像素文件夹 + 无 emoji 冒充）。
     *  点击链路：dock 图标 `data-app="__library"` → `openApp()` 的伪 id 分支 →
     *  `openLibrary()`；伪 id 不进 `APPS`，故 registry-audit 的 R1 不会判它孤儿。 */
    renderLibraryDockTile() {
        const svg = folderIconSvg('#64748b', ['#f77b8f', '#9de64e', '#f9e14e']);
        const url = svgToDataUri(svg);
        return `
            <div class="dock-app yzp-home-dock-app px-dock-app app-library-dock-entry" data-app="${APP_LIBRARY_ENTRY_ID}" role="button" tabindex="0" aria-label="应用库（全量搜索）">
                <span class="px-dock-icon" style="background-image:url('${url}');background-size:contain;background-position:center;background-repeat:no-repeat;"></span>
            </div>
        `;
    }
    
    /* [v4.218.0 · 现代桌面] 聚合壳桌面图标：**2×2 成员图标实测预览**。
     *   为什么改（用户原话：「外观还是这个屌样子，堆叠的堆叠」）：
     *     旧版所有壳都调 folderIconSvg(分类色, 成员色) —— 画出来是同一张像素文件夹 +
     *     4 个 5px 色点，缩到桌面尺寸后就是个灰方块，用户看不出里面装了什么，
     *     一格一格点进去才发现「又是列表」，于是观感 = 一堆空文件夹叠着。
     *   本版：壳面直接铺成员真实图标（取法与 openCluster 列表同一套：
     *     自定义图 > 统一图标集 > defaultIcon），2×2 网格 + 现代圆角玻璃底。
     *   取不到图标（成员不足 2 个 / 全部无图）才回落像素文件夹 —— 不为好看丢格子。 */
    renderClusterTile(cluster) {
        const members = (cluster.members || []).slice(0, 4);
        const cells = members.map((m) => {
            const pres = this._iconPresentation(m);
            const img = unifiedIconOf(m.id) || pres.image;
            const name = this._getAppDisplayName(m);
            return img
                ? `<span class="cluster-preview-cell" title="${this._escapeHtml(name)}">${this._renderCustomIconImage(img, 'cluster-preview-img')}</span>`
                : `<span class="cluster-preview-cell cluster-preview-emoji" title="${this._escapeHtml(name)}">${this._escapeHtml(m.icon || '·')}</span>`;
        }).join('');
        const name = this._escapeHtml(cluster.name || '文件夹');
        const preview = cells.length >= 2
            ? `<div class="cluster-preview" aria-hidden="true">${cells}</div>`
            : '';
        const svg = folderIconSvg(cluster.iconBg, members.map(m => m.color).filter(Boolean));
        const url = svgToDataUri(svg);
        const face = preview
            ? preview
            : `<div class="app-icon-bg yzp-home-app-icon-bg app-cluster-icon" style="background-image:url('${url}');background-size:contain;background-position:center;background-repeat:no-repeat;background-color:transparent;"></div>`;
        return `
            <div class="app-icon yzp-home-app-icon yzp-home-app-action app-cluster-tile${preview ? ' has-preview' : ''}" data-cluster="${this._escapeHtml(cluster.clusterOf)}" role="button" tabindex="0" aria-label="${name}">
                ${face}
                <div class="app-name yzp-home-app-name" aria-hidden="true">${name}</div>
            </div>
        `;
    }
    /* [v4.92.0] 打开聚合壳弹窗：列出该类目下全部 App，点击打开。
     *   视图栈压入 cluster 层，B 键（左下「◀ 退」）退回桌面。 */
    openCluster(categoryId) {
        const all = Array.isArray(this.apps) ? this.apps : [];
        const members = all.filter(a => a && !isCoreDesktop(a.id) && (a.libraryCategory || 'system') === categoryId);
        const cat = clusterByCategory(categoryId) || { name: '文件夹', hint: '' };
        const items = members.map(app => {
            const pres = this._iconPresentation(app);
            const uni = unifiedIconOf(app.id);
            const img = uni || pres.image;
            const iconHtml = img
                ? this._renderCustomIconImage(img, 'home-custom-icon-img')
                : `<span class="app-icon-emoji">${this._escapeHtml(app.icon)}</span>`;
            return `<div class="cluster-app-item" data-app="${app.id}" role="button" tabindex="0" aria-label="${this._escapeHtml(this._getAppDisplayName(app))}">
                <div class="cluster-app-icon pxbox pxcorner">${iconHtml}</div>
                <div class="cluster-app-name">${this._escapeHtml(this._getAppDisplayName(app))}</div>
            </div>`;
        }).join('');
        const html = `
            <div class="cluster-modal pxbox pxcorner-lg" role="dialog" aria-label="${this._escapeHtml(cat.name)}">
                <div class="cluster-modal-head">
                    <span class="cluster-modal-title">${this._escapeHtml(cat.name)}</span>
                    <span class="cluster-modal-count">${members.length}</span>
                </div>
                <div class="cluster-modal-grid">${items}</div>
                <div class="cluster-modal-hint">◀ 退 返回桌面</div>
            </div>
        `;
        this._viewStack.push(VIEW_LEVEL.CLUSTER, categoryId, () => this.closeCluster());
        this.phoneShell.setContent(html, 'view-cluster');
        this._bindClusterEvents();
    }
    _bindClusterEvents() {
        const host = this.phoneShell?.screen;
        if (!host) return;
        host.querySelectorAll('.cluster-app-item').forEach(el => {
            const open = () => {
                const appId = el?.dataset?.app;
                if (!appId) return;
                this._viewStack.push(VIEW_LEVEL.APP, appId);
                window.dispatchEvent(new CustomEvent('phone:openApp', { detail: { appId } }));
            };
            el.addEventListener('click', open);
            el.addEventListener('keydown', (e) => {
                if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); }
            });
        });
    }
    /* 关闭聚合壳（B 键出栈时由 onExit 调用）：回到桌面。 */
    closeCluster() {
        try { this.phoneShell?.goHome?.(); } catch (_e) { /* 不抛 */ }
    }
    /* [v4.92.0] 像素 B 键（左下「◀ 退」）的统一入口：出栈一级；根层级抖动。 */
    pressPixelBack() {
        const r = this._viewStack.back();
        if (r.shook) {
            const el = this.phoneShell?.screen;
            if (el) {
                el.classList.remove('px-shake');
                void el.offsetWidth;
                el.classList.add('px-shake');
            }
            return r;
        }
        /* 出了栈：若是回到桌面则显式回主页（聚合壳/详情都收拢）。 */
        if (r.level === VIEW_LEVEL.DESKTOP) this.closeCluster();
        return r;
    }

    renderAppIcon(app) {
        /* [v4.92.0] 聚合壳走独立渲染分支（文件夹像素图标 + 聚合壳弹窗）；
         *   普通核心 App 走像素图标（L1 像素 SVG 优先，L2 自定义图，L3 中性 emoji）。 */
        if (app && app.isCluster) return this.renderClusterTile(app);
        const badge = app.badge > 0 ? `<span class="app-badge">${app.badge}</span>` : '';
        /* 像素 OS：统一像素图标（unifiedIconOf）优先于 PNG/自定义图，
         *   让桌面回到单一视觉语言；无像素图才退回原 defaultIcon/emoji。 */
        const uni = unifiedIconOf(app.id);
        const iconImage = uni || this._getAppIconImage(app);

        const iconStyle = '';
        const iconContent = iconImage
            ? this._renderCustomIconImage(iconImage, 'home-custom-icon-img yzp-home-custom-icon-img')
            : `<span class="app-icon-emoji yzp-home-app-icon-emoji">${app.icon}</span>`;
        const customClass = iconImage ? 'custom-icon' : '';

        /* [v3.93.0 · R-X9] 可读名与键盘可达**在同一处**给：名字取不到就如实空串
         *   （内核 a11yNameOf 的口径：不编「按钮」）—— 此时只加 tabindex/role，
         *   不加空的 aria-label（加了等于告诉读屏「这个控件的名字是空字符串」）。 */
        const a11y = iconA11yName({ displayName: this._getAppDisplayName(app), name: app.name, ariaLabel: app.ariaLabel });
        const ariaAttr = a11yNameUsable(a11y) ? ` aria-label="${this._escapeHtml(a11y.name)}"` : '';

        return `
            <div class="app-icon yzp-home-app-icon yzp-home-app-action" data-app="${app.id}" style="--app-color: ${app.color}" role="button" tabindex="0"${ariaAttr}>
                <div class="app-icon-bg yzp-home-app-icon-bg ${customClass}" style="${iconStyle}">
                    ${iconContent}
                </div>
                ${badge}
                <div class="app-name yzp-home-app-name" aria-hidden="true">${this._escapeHtml(this._getAppDisplayName(app))}</div>
            </div>
        `;
    }
    
    bindEvents() {
        /* 图标句柄在**同一处**挂三种激活方式：点击 / 键盘 Enter / 键盘 Space。
         *   为什么 Space 要 preventDefault：浏览器默认会用 Space 滚动页面，
         *   不拦住就会「按下空格时图标被激活 + 桌面同时滚了一段」（两个后果，其中一个没人要）。 */
        const icons = this.phoneShell.screen.querySelectorAll('.yzp-home-app-action, .yzp-home-dock-app, .app-icon, .dock-app');
        icons.forEach(icon => {
            const activate = () => {
                /* [v4.92.0] 聚合壳（像素文件夹）优先：data-cluster 在 → 开聚合壳弹窗，
                 *   不走 phone:openApp（它不是真 App，没有路由）。 */
                const clusterId = icon.dataset.cluster;
                if (clusterId) { this.openCluster(clusterId); return; }
                const appId = icon.dataset.app;
                if (!appId) return;
                this.openApp(appId);
            };
            icon.onclick = (e) => {
                e.stopPropagation();
                const clusterId = icon.dataset.cluster;
                if (clusterId) { this.openCluster(clusterId); return; }
                const appId = icon.dataset.app;
                this.openApp(appId);
            };
            /* 键盘：只在图标自身聚焦时响应（不装到 document 上 —— 那会与 App 内的
             *   输入框抢按键）。Enter 与 Space 都走同一个 activate()。 */
            icon.onkeydown = (e) => {
                if (e.key !== 'Enter' && e.key !== ' ' && e.key !== 'Spacebar') return;
                e.preventDefault();
                e.stopPropagation();
                activate();
            };
        });

        // [v3.56.0] 桌面图标分页（水平滑动 / 点页码）。卡片布局没有 pager，函数内部自行短路。
        this.bindIconPager();

        // 监听壁纸更新
        // [v2.31.0] 四处 `window.addEventListener` 改为经实例域登记：`_xxxEventBound`
        //   只解决「同一实例内不重复绑」，解决不了「实例被丢弃后仍在绑着」。
        //   登记后 handler 由域持有，宿主可在丢弃实例前精确解绑（无需重构回调本体）。
        if (!this._wallpaperEventBound) {
            this._wallpaperEventBound = true;
            this._rt.addListener(window, 'phone:updateWallpaper', (e) => {
                this.render({ forceDomRefresh: true });
            }, false, 'home:updateWallpaper');
        }

        // 监听APP图标更新
        if (!this._appIconEventBound) {
            this._appIconEventBound = true;
            this._rt.addListener(window, 'phone:updateAppIcon', () => {
                this.render({ forceDomRefresh: true });
            }, false, 'home:updateAppIcon');
        }

        if (!this._cardLayoutCssEventBound) {
            this._cardLayoutCssEventBound = true;
            this._rt.addListener(window, 'phone:updateCardLayoutCss', () => {
                this.applyCardLayoutCustomCss();
            }, false, 'home:updateCardLayoutCss');
        }

        if (!this._timeUpdateEventBound) {
            this._timeUpdateEventBound = true;
            this._rt.addListener(window, 'phone:timeUpdated', () => {
                this.updateTimeDisplay();
            }, false, 'home:timeUpdated');
        }
    }

    /**
     * [v2.31.0] 实例销毁：回收本实例在 window 上注册的全部长期存活监听器。
     * 幂等；调用后实例不应再被使用（render 会重新登记）。
     * @returns {number} 实际回收项数
     */
    destroy() {
        let n = 0;
        try { n = this._rt ? this._rt.dispose() : 0; } catch (_e) { /* 回收失败不阻断重建 */ }
        this._wallpaperEventBound = false;
        this._appIconEventBound = false;
        this._cardLayoutCssEventBound = false;
        this._timeUpdateEventBound = false;
        return n;
    }
    
    openApp(appId) {
        /* [v4.87.0] 「应用库」入口是**渲染层伪 App**，不在 APPS 里、没有路由分支
         *   （否则 registry-audit 的 R1 会立刻把它判成孤儿）。故它在这里分流。 */
        if (appId === APP_LIBRARY_ENTRY_ID) {
            this.openLibrary();
            return;
        }
        window.dispatchEvent(new CustomEvent('phone:openApp', { 
            detail: { appId } 
        }));
    }

    _isLobbyMode(context = null) {
        const ctx = context || window.VirtualPhone?.storage?.getContext?.() || window.SillyTavern?.getContext?.() || {};
        const charName = String(ctx?.name2 || '').trim();
        if (/^SillyTavern System$/i.test(charName)) return true;
        const chatId = String(ctx?.chatMetadata?.file_name || ctx?.chatId || '').trim();
        if (chatId) return false;
        return !charName;
    }

    _isStorageTruthy(key) {
        const raw = window.VirtualPhone?.storage?.get?.(key);
        return raw === true || raw === 'true' || raw === 1;
    }

    _isStorageEnabledByDefault(key) {
        const raw = window.VirtualPhone?.storage?.get?.(key);
        if (raw === undefined || raw === null || raw === '') return true;
        return raw === true || raw === 'true' || raw === 1;
    }

    _shouldUseRealTimeForPhoneDisplay() {
        const context = window.VirtualPhone?.storage?.getContext?.() || window.SillyTavern?.getContext?.() || {};
        const isLobby = this._isLobbyMode(context);
        const onlineOnlyKey = isLobby ? 'phone_lobby_wechat_online_only_mode' : 'wechat_online_only_mode';
        const interopKey = isLobby ? 'phone_lobby_wechat_online_mode' : 'wechat_online_mode';
        const realTimeKey = isLobby ? 'phone_lobby_wechat_online_only_real_time_enabled' : 'wechat_online_only_real_time_enabled';
        return this._isStorageTruthy(onlineOnlyKey)
            && !this._isStorageTruthy(interopKey)
            && this._isStorageEnabledByDefault(realTimeKey);
    }

    _getCurrentPhoneTimeInfo() {
        const timeManager = window.VirtualPhone?.timeManager;
        if (timeManager) {
            if (this._shouldUseRealTimeForPhoneDisplay() && typeof timeManager.getRealTime === 'function') {
                return timeManager.getRealTime();
            }
            return timeManager.getCurrentStoryTime();
        }

        const now = new Date();
        const weekdays = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
        return {
            time: now.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false }),
            date: `${now.getFullYear()}年${String(now.getMonth() + 1).padStart(2, '0')}月${String(now.getDate()).padStart(2, '0')}日`,
            weekday: weekdays[now.getDay()],
            isReal: true
        };
    }

    getCurrentTime() {
        return this._getCurrentPhoneTimeInfo()?.time || '';
    }
    
    getCurrentDate() {
        const currentTime = this._getCurrentPhoneTimeInfo();
        if (currentTime?.isAncient && currentTime.date) {
            return String(currentTime.date).trim();
        }
        const dateParts = currentTime?.date?.match(/(\d+)年(\d+)月(\d+)日/);
        if (dateParts) {
            const year = parseInt(dateParts[1]);
            const month = parseInt(dateParts[2]);
            const day = parseInt(dateParts[3]);
            return `${year}年${month}月${day}日 ${currentTime.weekday || ''}`.trim();
        }
    
        const now = new Date();
        const weekdays = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
        const year = now.getFullYear();
        const month = now.getMonth() + 1;
        const day = now.getDate();
        const weekday = weekdays[now.getDay()];
        return `${year}年${month}月${day}日 ${weekday}`;
    }

    getCurrentDateParts() {
        const currentTime = this._getCurrentPhoneTimeInfo();
        if (currentTime?.isAncient && currentTime.date) {
            return {
                date: String(currentTime.date).trim(),
                weekday: '',
                isAncient: true,
            };
        }

        const dateText = this.getCurrentDate() || '';
        const match = dateText.match(/^(.+?日)\s*(.+)$/);
        if (match) {
            return {
                date: match[1],
                weekday: match[2],
                isAncient: false,
            };
        }
        return {
            date: dateText,
            weekday: '',
            isAncient: false,
        };
    }

    updateTimeDisplay() {
        const root = this.phoneShell?.screen?.querySelector('.home-screen');
        if (!root) return false;

        const currentTime = this.getCurrentTime() || '';
        const currentDate = this.getCurrentDate() || '';
        const cardDate = this.getCurrentDateParts();

        root.querySelectorAll('.home-time, .yzp-home-time, .home-time-card, .yzp-home-time-card').forEach(el => {
            el.classList.toggle('is-ancient', cardDate.isAncient);
        });

        root.querySelectorAll('.time-large, .yzp-home-time-large').forEach(el => {
            el.textContent = currentTime;
        });
        root.querySelectorAll('.home-time > .date, .yzp-home-time > .yzp-home-date').forEach(el => {
            el.textContent = currentDate;
        });
        root.querySelectorAll('.home-time-date .date, .yzp-home-time-date .yzp-home-date').forEach(el => {
            el.textContent = cardDate.date;
        });
        root.querySelectorAll('.home-time-weekday, .yzp-home-time-weekday').forEach(el => {
            el.textContent = cardDate.weekday;
            el.hidden = cardDate.isAncient;
        });

        return true;
    }

}
