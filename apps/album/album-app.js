/* ========================================================
 *  RubyPhone — SillyTavern 虚拟智能手机 UI
 *  作者 (Author): LonSha
 *
 * 本仓为独立实现（Zero-Database Architecture），不含任何第三方未授权代码。
 * 对外显示名统一为 RubyPhone。
 *
 * 版权 (c) 2026 LonSha。采 MIT 许可。
 * ======================================================== */

/* [v4.154.0 · R21-X4] album-data / album-view 接入照片时间面，抬版本参数防浏览器缓存。 */
import { AlbumData } from './album-data.js?v=1.4.3&r=20261115-album-story-day';
import { ALBUM_CSS_URL, AlbumView } from './album-view.js?v=1.4.3&r=20261115-album-story-day';
// [v4.102.0 · R13-O3] 声音叙事页：voice-narrative 的第一个产品端界面（相册音频面）。
import { AlbumVoiceView } from './album-voice-view.js';
import { PHONE_EVENTS } from '../../config/phone-events.js';   // [v2.26.0] 事件名单一真源

export class AlbumApp {
    constructor(phoneShell, storage) {
        this.phoneShell = phoneShell;
        this.storage = storage;
        this._cssRenderPending = false;
        this._cssFallbackTimer = null;

        this._preloadCSS();

        this.albumData = new AlbumData(storage);
        this.albumView = new AlbumView(this);
        this.voiceView = new AlbumVoiceView(this);

        /* [v4.154.0 · R21-X4] 装配点消费内核自检：桥（album-story-face）与校准仪
         *   （photo-time-align）的判定闭集在装配时验一次，形状漂移当场在控制台
         *   留痕，而不是等用户翻相册才发现「时间不详」组整组消失。 */
        const photoTimeCheck = this.albumData.photoTimeSelfCheck();
        if (!photoTimeCheck?.ok) {
            console.warn('[RubyPhone] R21-X4 照片时间面自检未过：', photoTimeCheck);
        }
        /* [R27-X2] 往年今日纯面装配自检：三态不同形 + 往年口径在装载时验一次。 */
        const thisDayCheck = this.albumData.thisDaySelfCheck();
        if (thisDayCheck && Array.isArray(thisDayCheck.problems) && thisDayCheck.problems.length) {
            console.warn('[RubyPhone] R27-X2 往年今日自检未过：', thisDayCheck.problems);
        }

        // [v2.25.0] 监听器改由实例字段持有：albumApp 在清数据时被置 null 重建，
        //   构造期直接 add 匿名函数会使每次重建净增 5 个全局监听器（泄漏）。
        //   与 weibo-app（_swipeHandler + destroy）、music-app（remove-then-add）同构。
        this._onSwipeBack = (e) => this.handleSwipeBack(e);
        this._onImageDeleted = () => this.refreshIfVisible();
        this._onWallpaper = () => this.refreshIfVisible();
        this._onPanelVisibility = event => {
            if (event?.detail?.open === false) this.albumView?.pausePreview?.();
        };
        this._onDocVisibility = () => {
            if (document.hidden) this.albumView?.pausePreview?.();
        };
        window.addEventListener(PHONE_EVENTS.SWIPE_BACK, this._onSwipeBack);
        window.addEventListener(PHONE_EVENTS.ALBUM_IMAGE_DELETED, this._onImageDeleted);
        window.addEventListener(PHONE_EVENTS.UPDATE_WALLPAPER, this._onWallpaper);
        window.addEventListener(PHONE_EVENTS.PANEL_VISIBILITY, this._onPanelVisibility);
        document.addEventListener('visibilitychange', this._onDocVisibility);
    }

    _preloadCSS() {
        if (document.getElementById('album-css')) return;
        const link = document.createElement('link');
        link.id = 'album-css';
        link.rel = 'stylesheet';
        link.href = ALBUM_CSS_URL;
        document.head.appendChild(link);
    }

    render() {
        const cssLink = document.getElementById('album-css');
        if (cssLink && !cssLink.sheet) {
            if (this._cssRenderPending) return;
            this._cssRenderPending = true;

            const renderAfterCSS = () => {
                if (!this._cssRenderPending) return;
                this._cssRenderPending = false;
                if (this._cssFallbackTimer) {
                    clearTimeout(this._cssFallbackTimer);
                    this._cssFallbackTimer = null;
                }
                this.albumView.render();
            };

            cssLink.addEventListener('load', renderAfterCSS, { once: true });
            cssLink.addEventListener('error', () => {
                console.error('Album CSS failed to load');
                renderAfterCSS();
            }, { once: true });
            this._cssFallbackTimer = setTimeout(renderAfterCSS, 1500);
            return;
        }
        this.albumView.render();
    }

    handleSwipeBack() {
        const domCurrentView = document.querySelector('.phone-view-current');
        if (!domCurrentView?.querySelector?.('.album-app')) return;

        /* [v4.102.0 · R13-O3] 演出页先吃掉一层返回：演出页 → 相册主列表。
         *   放在最前，因为它比「预览/选择/分类」都更靠外一层。 */
        if (this.voiceMode) {
            this.voiceView.handleBack();
            this.voiceMode = false;
            return;
        }

        if (this.albumView.previewOpen) {
            this.albumView.closePreview();
            return;
        }

        if (this.albumView.sourceMenuOpen) {
            this.albumView.closeSourceMenu();
            return;
        }

        if (this.albumView.selectionMode) {
            this.albumView.selectionMode = false;
            this.albumView.selectedPaths.clear();
            this.albumView.render();
            return;
        }

        if (this.albumView.activeSource !== 'all') {
            this.albumView.activeSource = 'all';
            this.albumView.render();
            return;
        }

        window.dispatchEvent(new CustomEvent('phone:goHome'));
    }

    refreshIfVisible() {
        if (this.albumView?.isBulkDeleting) return;
        const domCurrentView = document.querySelector('.phone-view-current');
        if (!domCurrentView?.querySelector?.('.album-app')) return;
        this.albumView.render();
    }

    /* [v4.102.0 · R13-O3] 打开「声音叙事」页。只切模式，不在 App 层碰数据。 */
    openVoice() {
        this.voiceMode = true;
        this.albumView.replayMode = false;
        this.voiceView.render();
    }

    deactivate() {
        this.albumView?.closePreview?.();
        this.voiceView?.destroy?.();
        this.voiceMode = false;
    }
    // [v2.25.0] 实例销毁：解绑构造期注册的 5 个全局监听器（置 null 重建前调用）
    destroy() {
        window.removeEventListener(PHONE_EVENTS.SWIPE_BACK, this._onSwipeBack);
        window.removeEventListener(PHONE_EVENTS.ALBUM_IMAGE_DELETED, this._onImageDeleted);
        window.removeEventListener(PHONE_EVENTS.UPDATE_WALLPAPER, this._onWallpaper);
        window.removeEventListener(PHONE_EVENTS.PANEL_VISIBILITY, this._onPanelVisibility);
        document.removeEventListener('visibilitychange', this._onDocVisibility);
    }
}
