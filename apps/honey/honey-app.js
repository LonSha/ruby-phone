/* ========================================================
 *  RubyPhone — SillyTavern 虚拟智能手机 UI
 *  作者 (Author): LonSha
 *
 * 本仓为独立实现（Zero-Database Architecture），不含任何第三方未授权代码。
 * 对外显示名统一为 RubyPhone。
 *
 * 版权 (c) 2026 LonSha。采 MIT 许可。
 * ======================================================== */
import { HoneyView } from './honey-view.js?v=1.5.5&r=20260902-avatar-gender';
import { HoneyData } from './honey-data.js?v=1.5.5&r=20260902-avatar-gender';
// [v2.27.0] 登记制原语（手写 window._honey*Bound guard 收敛；不改动本文件原有业务结构）
import { globalRuntime, onceFlag } from '../../config/runtime-lifecycle.js';
import { PHONE_EVENTS } from '../../config/phone-events.js';
/* [R30 · 第 24 组] 蜜语当宿主：六只同族 App 挂成页签（本体与视图一行未改，走代理 shell）。
 *   通用壳件见 config/app-merge-host.js 的 renderMergedHost。 */
import {
    renderMergedHost, mergedAppShell
} from '../../config/app-merge-host.js';
import { HoneyTextApp } from './honey-text-app.js';
import { DtApp } from '../dirtytalk/dirtytalk-app.js';
import { LoverSpaceApp } from '../loverspace/loverspace-app.js';
import { DateApp } from '../date/date-app.js';
import { TarotApp } from '../tarot/tarot-app.js';
import { PeekApp } from '../peek/peek-app.js';
/** 宿主七档：蜜语本体 + 六只被并进来的同族 App（顺序即页签条顺序）。 */
const HONEY_HOST_TABS = [
    { id: 'honey', label: '蜜语' },
    { id: 'honeytext', label: '蜜语文本' },
    { id: 'dirtytalk', label: '撩语' },
    { id: 'loverspace', label: '恋爱空间' },
    { id: 'date', label: '约会大作战' },
    { id: 'tarot', label: '塔罗' },
    { id: 'peek', label: '查手机' }
];

export class HoneyApp {
    /* [R30 · 第 24 组] 旧入口的页签投递口：index.js 把被并的 App 改写成 { appId: 'honey', tab }。
     *   白名单写成内联数组（v3650 B 组按 shape array 对账）。 */
    setTab(tab) {
        const t = String(tab || '');
        const ok = ['honey', 'honeytext', 'dirtytalk', 'loverspace', 'date', 'tarot', 'peek'];
        if (!ok.includes(t)) return;
        this._hostTab = t;
    }
    /* 宿主壳：本体档照旧画（honey-view 走 setContent 进图层），被并档画进页签体。 */
    render() {
        return renderMergedHost(this, {
            self: 'honey',
            tabs: HONEY_HOST_TABS,
            container: () => this._hostContainer(),
            selfRender: () => this._renderSelf(),
            subs: () => this._ensureSubApps(),
            maxCols: 3
        });
    }
    /* 挂载点：手机壳的活动图层（与 honey-view 的 setContent 落在同一层）。 */
    _hostContainer() {
        if (typeof document === 'undefined') return null;
        try { return document.querySelector('.phone-view-current'); } catch (_e) { return null; }
    }
    /* 六只被并进来的 App 懒建；仍挂 window.VirtualPhone.<key>（换会话重绑表按 key 找它们）。 */
    _ensureSubApps() {
        const hasVp = (typeof window !== 'undefined' && window.VirtualPhone);
        if (!this._subShell) this._subShell = mergedAppShell(this.phoneShell, () => this._proxyTarget);
        const sub = this._subShell;
        const storage = this.storage;
        if (!this._honeytextApp) this._honeytextApp = hasVp ? (window.VirtualPhone.honeyTextApp = new HoneyTextApp(sub, storage)) : new HoneyTextApp(sub, storage);
        if (!this._dirtytalkApp) this._dirtytalkApp = hasVp ? (window.VirtualPhone.dtApp = new DtApp(sub, storage)) : new DtApp(sub, storage);
        if (!this._loverspaceApp) this._loverspaceApp = hasVp ? (window.VirtualPhone.loverApp = new LoverSpaceApp(sub, storage)) : new LoverSpaceApp(sub, storage);
        if (!this._dateApp) this._dateApp = hasVp ? (window.VirtualPhone.dateApp = new DateApp(sub, storage)) : new DateApp(sub, storage);
        if (!this._tarotApp) this._tarotApp = hasVp ? (window.VirtualPhone.tarotApp = new TarotApp(sub, storage)) : new TarotApp(sub, storage);
        if (!this._peekApp) this._peekApp = hasVp ? (window.VirtualPhone.peekApp = new PeekApp(sub, storage)) : new PeekApp(sub, storage);
        return {
            honeytext: this._honeytextApp, dirtytalk: this._dirtytalkApp, loverspace: this._loverspaceApp,
            date: this._dateApp, tarot: this._tarotApp, peek: this._peekApp
        };
    }
    constructor(phoneShell, storage) {
        this.phoneShell = phoneShell;
        this.storage = storage;
        this.honeyData = new HoneyData(storage);
        this.honeyView = new HoneyView(this);
        this._lastSwipeTime = 0;

        // 监听滑动返回事件 (防止实例重建导致重复绑定)
        // [v2.27.0] onceFlag + 登记层（原 window._honeySwipeBackBound 手写 guard）
        if (onceFlag('honeySwipeBack')) {
            globalRuntime.addListener(window, PHONE_EVENTS.SWIPE_BACK, () => {
                const honeyApp = window.VirtualPhone?.honeyApp;
                if (honeyApp && typeof honeyApp.handleSwipeBack === 'function') {
                    honeyApp.handleSwipeBack();
                }
            }, false, 'honey:swipe-back');
        }

        if (onceFlag('honeyPanelVisibility')) {
            globalRuntime.addListener(window, PHONE_EVENTS.PANEL_VISIBILITY, (event) => {
                if (event?.detail?.open !== false) return;
                window.VirtualPhone?.honeyApp?.honeyView?._pauseHoneyVideos?.();
            }, false, 'honey:panel-visibility');
        }

        if (onceFlag('honeyDocumentVisibility')) {
            globalRuntime.addListener(document, 'visibilitychange', () => {
                if (!document.hidden) return;
                window.VirtualPhone?.honeyApp?.honeyView?._pauseHoneyVideos?.();
            }, false, 'honey:doc-visibility');
        }
    }

    attachRuntime(phoneShell, storage) {
        if (phoneShell) this.phoneShell = phoneShell;
        if (storage) {
            this.storage = storage;
            if (this.honeyData) this.honeyData.storage = storage;
        }
    }

    /* [R30 · 第 24 组] 本体那一档：原 render 的正文原样搬进这里（换的是入口，不是行为）。 */
    async _renderSelf() {
        if (!this.phoneShell?.setContent) {
            throw new Error('蜜语运行时未绑定手机壳');
        }
        // 移动端首次打开时 CSS fetch 可能被宿主页面或网络状态拖住，不能阻塞进入页面。
        this.honeyView.cssPromise?.catch?.(() => {});
        this.honeyView.render();
    }

    openFollowedHostLive(hostName, options = {}) {
        return this.honeyView?.openFollowedHostLive?.(hostName, options);
    }

    handleSwipeBack() {
        const now = Date.now();
        if (this._lastSwipeTime && now - this._lastSwipeTime < 400) return;
        this._lastSwipeTime = now;

        const currentView = document.querySelector('.phone-view-current');
        if (!currentView || !currentView.querySelector('.honey-app')) return;

        // 自动寻址：如果有统一格式的后退按钮，直接触发它即可
        const backBtn = currentView.querySelector('.honey-back-btn');
        if (backBtn) {
            backBtn.click();
        } else {
            this.honeyView?.exitHoneySurface?.();
            window.dispatchEvent(new CustomEvent('phone:goHome'));
        }

        // Ghost Click Buster：短时间禁用点击，避免双触发
        const screen = document.querySelector('.phone-screen');
        if (screen) {
            screen.style.pointerEvents = 'none';
            setTimeout(() => { screen.style.pointerEvents = ''; }, 400);
        }
    }

    destroy() {
        this.honeyView?.exitHoneySurface?.();
    }

    deactivate() {
        this.honeyView?.releaseInactiveResources?.();
        this.honeyView?.exitHoneySurface?.();
    }
}
