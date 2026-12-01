/* ============================================================
 * dynamic-island.js — 灵动岛渲染层（v4.218.0）
 * ------------------------------------------------------------
 * 为什么存在：v4.x 里的「灵动岛」只有两样东西 ——
 *   ① CSS 上一颗 45×16 的黑色药丸（`.phone-punch-hole`，还被窄屏媒体查询挪到 left:25px）；
 *   ② `dynamic-island-lockscreen-glance.js` 一个纯数据类，只被挂进生命周期表，
 *      **没有任何界面渲染它**。
 *   ⇒ 用户看到的是「左上角一块黑胶布 + 时间被挤到旁边」，岛永远不动、不展开。
 *     用户原话：「连那个灵动岛都搞不好」。
 *
 * 本文件只做一件事：把「岛上该显示什么」变成一个**真能看见的状态机**。
 *   - idle：收起成胶囊（右端一个镜头点），与 iPhone 的静息态同形；
 *   - activity：展开成胶囊，左侧 App 图标 + 标题 + 副标题，3 秒后自动收起；
 *   - 数据来源是壳的既有咽喉点 setCurrentApp（index.js 的 phone:openApp 监听在调它），
 *     本模块不自己挂监听器、不另造一份真源。
 *
 * 边界（诚实写清，免得读成「岛已全部做完」）：
 *   · 不做长按放大成卡片（那需要内容面板设计，属下一轮）；
 *   · 不接管锁屏 AOD（那是 lockscreen 模块的事，本模块只在桌面/内页常驻）。
 * ============================================================ */

import { APPS } from '../config/apps.js';
import { unifiedIconOf } from '../config/app-icons.js';

const IDLE_DELAY_MS = 3000;

export class DynamicIsland {
    constructor(root, options = {}) {
        this.root = root || null;
        this.options = Object.assign({ idleDelayMs: IDLE_DELAY_MS }, options);
        this._timer = null;
        this._state = 'idle';
    }

    /** 挂载（幂等）：只把 DOM 置成 idle，**不自己挂任何全局监听器**。
     *   岛上显示什么由壳在既有咽喉点推进来（PhoneShell.setCurrentApp → present），
     *   这样监听器总数不变、destroy 的回收账也不用改（v226 / v231 的判据钉住这两条）。 */
    mount() {
        if (!this.root || this._mounted) return;
        this._mounted = true;
        this.idle();
    }

    /** 打开 App：岛上报「正在用哪个 App」。appId 为空（回桌面）时收起。 */
    showApp(appId) {
        if (!appId) { this.idle(); return; }
        this.present({ app: appId, title: this._appName(appId), subtitle: '正在使用' });
    }

    /** 销毁：清掉自动收起的定时器（随壳 destroy 级联调用）。 */
    dispose() {
        if (this._timer) { clearTimeout(this._timer); this._timer = null; }
        this._mounted = false;
    }

    _appName(appId) {
        const hit = (Array.isArray(APPS) ? APPS : []).find((a) => a && a.id === appId);
        if (hit && (hit.name || hit.id)) return hit.name || hit.id;
        return String(appId || '');
    }

    /** 展开态：岛变成一条「图标 + 标题 + 副标题」的胶囊。 */
    present({ app = '', title = '', subtitle = '' } = {}) {
        if (!this.root) return;
        const iconEl = this.root.querySelector('.rp-island-icon');
        const titleEl = this.root.querySelector('.rp-island-title');
        const subEl = this.root.querySelector('.rp-island-sub');
        if (titleEl) titleEl.textContent = String(title || '');
        if (subEl) subEl.textContent = String(subtitle || '');
        if (iconEl) {
            const icon = this._iconFor(app);
            iconEl.style.backgroundImage = icon ? `url('${icon}')` : '';
            iconEl.hidden = !icon;
        }
        this._setState('activity');
        if (this._timer) clearTimeout(this._timer);
        this._timer = setTimeout(() => this.idle(), this.options.idleDelayMs);
    }

    _iconFor(appId) {
        try { return unifiedIconOf(appId) || null; } catch (_e) { return null; }
    }

    /** 收起：只剩胶囊与镜头点。 */
    idle() {
        if (this._timer) { clearTimeout(this._timer); this._timer = null; }
        this._setState('idle');
    }

    _setState(state) {
        if (this._state === state) return;
        this._state = state;
        if (this.root) {
            this.root.dataset.state = state;
            this.root.setAttribute('aria-label', state === 'idle' ? '灵动岛：待机' : '灵动岛：' + (this.root.querySelector('.rp-island-title')?.textContent || ''));
        }
    }

    get state() { return this._state; }
}

export default DynamicIsland;