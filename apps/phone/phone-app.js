/* ========================================================
 *  RubyPhone — SillyTavern 虚拟智能手机 UI
 *  作者 (Author): LonSha
 *
 * 本仓为独立实现（Zero-Database Architecture），不含任何第三方未授权代码。
 * 对外显示名统一为 RubyPhone。
 *
 * 版权 (c) 2026 LonSha。采 MIT 许可。
 * ======================================================== */
// ========================================
// 通话APP控制器（单例模式）
// ========================================
import { PhoneCallData } from './phone-data.js';
import { PhoneCallView } from './phone-view.js';
import { onceFlag, globalRuntime } from '../../config/runtime-lifecycle.js';

export class PhoneApp {
    constructor(phoneShell, storage) {
        this.phoneShell = phoneShell;
        this.storage = storage;
        const cachedPhoneCallData = window.VirtualPhone?.cachedPhoneCallData;
        this.phoneCallData = cachedPhoneCallData?.storage === storage
            ? cachedPhoneCallData
            : new PhoneCallData(storage);
        if (window.VirtualPhone) {
            window.VirtualPhone.cachedPhoneCallData = this.phoneCallData;
        }
        this.phoneCallView = new PhoneCallView(this);

        // [v2.85] 来电与滑动返回入登记层。只绑一次，取活实例。
        if (onceFlag('phoneIncomingCall')) {
            globalRuntime.addListener(window, 'phone:incomingCall', (e) => {
                const { callerName } = e.detail || {};
                const app = window.VirtualPhone?.phoneApp;
                if (callerName && app) app.phoneCallView.renderIncomingCall(callerName);
            }, false, 'phoneIncomingCall');
        }
        if (onceFlag('phoneSwipeBack')) {
            globalRuntime.addListener(window, 'phone:swipeBack', (e) => {
                window.VirtualPhone?.phoneApp?.handleSwipeBack(e);
            }, false, 'phoneSwipeBack');
        }
    }

    /* [R30 · 合并第 1 组] 旧入口的页签投递口：`index.js` 会把被并进来的 App（comms / callscene）
     *   重定向成 `{ appId: 'phone', tab: 'comms' }`（真源 config/app-merge-aliases.js）。
     *   口径按 config/app-open-detail.js：**先 setTab 再 render**；本处只把页签落到
     *   `phoneCallView.currentView`，真正的分发在 PhoneCallView.render() 的 switch 里。
     *   收不下的页签名直接忽略（宁可不跳，不许假装跳过）。 */
    setTab(tab) {
        const t = String(tab || '');
        /* [R30 · 合并第 8 组] 第五档 phonetext（通话文本）也进白名单 —— 不进白名单就是「点了没反应」。 */
        if (!['call', 'sms', 'comms', 'callscene', 'phonetext'].includes(t)) return;
        this.phoneCallView.currentView = t;
    }
    render() {
        this.phoneCallView.render();
    }

    handleSwipeBack(e) {
        // 1. 400ms 防抖
        const now = Date.now();
        if (this._lastSwipeTime && now - this._lastSwipeTime < 400) return;
        this._lastSwipeTime = now;

        // 2. 领地保护：确认当前视图属于通话APP
        const domCurrentView = document.querySelector('.phone-view-current');
        if (!domCurrentView || (!domCurrentView.querySelector('.phone-call-main') &&
            !domCurrentView.querySelector('.call-root') && /* [R30 · 第 1 组] 声场页（被并进来的 callscene）也算本 App 领地 */
            !domCurrentView.querySelector('.phone-sms-main') &&
            !domCurrentView.querySelector('.phone-sms-thread') &&
            !domCurrentView.querySelector('.phone-call-contacts') &&
            !domCurrentView.querySelector('.phone-call-transcript') &&
            !domCurrentView.querySelector('.phone-call-settings') &&
            !domCurrentView.querySelector('.phone-call-dialing') &&
            !domCurrentView.querySelector('.phone-call-incoming') &&
            !domCurrentView.querySelector('.phone-call-active'))) return;

        // 3. 根据当前视图处理返回
        const view = this.phoneCallView.currentView;
        if (view === 'transcript') {
            const btn = domCurrentView.querySelector('#phone-call-transcript-back');
            if (btn) btn.click();
        } else if (view === 'contacts') {
            const btn = domCurrentView.querySelector('#phone-call-contacts-back');
            if (btn) btn.click();
        } else if (view === 'settings') {
            const btn = domCurrentView.querySelector('#phone-call-settings-back');
            if (btn) btn.click();
        } else if (view === 'sms-thread') {
            const btn = domCurrentView.querySelector('#phone-sms-thread-back');
            if (btn) btn.click();
        } else if (view === 'sms') {
            window.dispatchEvent(new CustomEvent('phone:goHome'));
        } else if (view === 'main') {
            window.dispatchEvent(new CustomEvent('phone:goHome'));
        } else if (view === 'dialing') {
            const btn = domCurrentView.querySelector('#phone-call-dial-cancel');
            if (btn) btn.click();
        } else if (view === 'incoming') {
            // 来电时右滑等同于拒绝
            const btn = domCurrentView.querySelector('#phone-call-reject');
            if (btn) btn.click();
        } else if (view === 'active') {
            // 通话中右滑等同于挂断
            const btn = domCurrentView.querySelector('#phone-call-hangup');
            if (btn) btn.click();
        }

        // 4. Ghost Click Buster：400ms 内禁止点击
        const screen = document.querySelector('.phone-screen');
        if (screen) {
            screen.style.pointerEvents = 'none';
            setTimeout(() => { screen.style.pointerEvents = ''; }, 400);
        }
    }

    clearCache() {
        this.phoneCallView.clearSmsRuntime?.();
        this.phoneCallData.clearCache();
        this.phoneCallView.currentView = 'main';
        this.phoneCallView.currentCaller = '';
        // 清理通话状态
        if (this.phoneCallView.callTimer) {
            clearInterval(this.phoneCallView.callTimer);
            this.phoneCallView.callTimer = null;
        }
        if (this.phoneCallView.dialingTimer) {
            clearTimeout(this.phoneCallView.dialingTimer);
            this.phoneCallView.dialingTimer = null;
        }
        this.phoneCallView.clearTtsCache?.();
        this.phoneCallView.clearPersistedTtsCache?.();
        /* [R30 · 合并第 1 组] 换会话要丢被并进来的两个 App 的实例态（原先进 index.js 的
         *   REBIND 表就是为了这件事）：这里改由宿主自己丢，语义不变。 */
        this.phoneCallView._commsApp = null;
        this.phoneCallView._callSceneApp = null;
        /* 连同 VirtualPhone 上的挂载点一起丢：那两个键在换会话重绑表里，
         *   留着旧实例会让「清过的心跳」又被下一次重绑找回来。 */
        try {
            if (window.VirtualPhone) {
                window.VirtualPhone.commsApp = null;
                window.VirtualPhone.callApp = null;
            }
        } catch (_e) { /* 无 window（测试环境）时无事可做 */ }
        this.phoneCallView.chatMessages = [];
    }

    deactivate() {
        if (this.phoneCallView.currentView === 'active' || this.phoneCallView.currentView === 'incoming') return;
        this.phoneCallView.releaseInactiveResources?.();
    }
}
