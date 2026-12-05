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
import { ISLAND_KINDS, islandFace } from '../config/island-activities.js';

const IDLE_DELAY_MS = 3000;

export class DynamicIsland {
    constructor(root, options = {}) {
        this.root = root || null;
        this.options = Object.assign({ idleDelayMs: IDLE_DELAY_MS, tickMs: 1000 }, options);
        this._timer = null;
        this._state = 'idle';
        /* [P3-5] 扩展活动层：三型各自的活动与定时器句柄，句柄表就是回收账本。 */
        this._activities = new Map();
        this._handles = new Map();
        this._shown = null;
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
        /* [P3-5] 随壳销毁时三型活动必须逐个真回收：句柄不清就是每秒一次的泄漏。 */
        for (const kind of Array.from(this._activities.keys())) {
            this.stopActivity(kind, 'dispose');
        }
        this._activities.clear();
        this._handles.clear();
        this._shown = null;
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
        /* [P3-5] 有活动在跑时，「收起」只收起 App 横幅，不许把还在走的计时/进度一起抹掉。 */
        if (this._activities && this._activities.size > 0) { this._renderTop(); return; }
        this._setState('idle');
    }

    /* ===== [P3-5] 扩展活动层：计时 / 进度 / 来电 ===== */

    /** 当前在跑的活动型（顺序按 ISLAND_KINDS 的优先级，来电最优先）。 */
    activeKinds() {
        return ISLAND_KINDS.filter((k) => this._activities.has(k));
    }

    /** 还活着的定时器句柄数 —— 「退出时真回收」的机检口：回收不干净这里必然大于 0。 */
    handleCount() {
        return this._handles.size;
    }

    /**
     * 启动 / 刷新一型活动。同一型再启动只换读数，**不新开句柄**（幂等）。
     * 判据说这一型没有可信读数时：不上岛，且把已有句柄回收（源没了就别占着）。
     */
    startActivity(kind, payload) {
        const id = String(kind === undefined || kind === null ? '' : kind);
        if (!ISLAND_KINDS.includes(id)) {
            return { kind: id, ok: false, state: 'absent', reason: 'unknown-kind', note: '不认识的岛活动型', writesNothing: true };
        }
        const p = (payload && typeof payload === 'object') ? payload : {};
        const face = islandFace(id, p, { nowMs: Date.now() });
        if (!face.ok) {
            this.stopActivity(id, 'not-ok');
            return face;
        }
        this._activities.set(id, { payload: p, face });
        /* 只有带 read() 的源才需要每秒重取；一次性读数不占句柄（少一个句柄就少一处泄漏）。 */
        if (typeof p.read === 'function' && !this._handles.has(id)) {
            const handle = this._every(() => this._tick(id), this.options.tickMs);
            if (handle !== undefined && handle !== null) this._handles.set(id, handle);
        }
        this._renderTop();
        return face;
    }

    /** 停一型：清定时器句柄 + 从活动表删掉 + 岛上换下一型（没有了就回待机）。 */
    stopActivity(kind, reason) {
        const id = String(kind === undefined || kind === null ? '' : kind);
        const handle = this._handles.get(id);
        let cleared = false;
        if (handle !== undefined && handle !== null) {
            this._clear(handle);
            this._handles.delete(id);
            cleared = true;
        }
        const had = this._activities.delete(id);
        const res = { kind: id, cleared, had, reason: String(reason || 'stopped'), writesNothing: true };
        if (this._shown === id) { this._shown = null; this._renderTop(); }
        return res;
    }

    /* 定时器只经这两个口进出，测试可注入假表数句柄 —— 不注入时用全局的。 */
    _every(fn, ms) {
        const set = (typeof this.options.setInterval === 'function')
            ? this.options.setInterval
            : ((typeof setInterval === 'function') ? setInterval : null);
        if (!set) return null;
        const period = Number(ms);
        try { return set(fn, (Number.isFinite(period) && period > 0) ? period : 1000); } catch (_e) { return null; }
    }

    _clear(handle) {
        const clr = (typeof this.options.clearInterval === 'function')
            ? this.options.clearInterval
            : ((typeof clearInterval === 'function') ? clearInterval : null);
        if (!clr) return;
        try { clr(handle); } catch (_e) { /* 句柄已失效也算回收 */ }
    }

    /** 每秒一次：重取真源 -> 重判 -> 更新岛面；源没了当轮回收句柄。 */
    _tick(kind) {
        const act = this._activities.get(kind);
        if (!act) return;
        const p = act.payload;
        if (typeof p.read === 'function') {
            let next = null;
            try { next = p.read(); } catch (_e) { next = null; }
            if (!next || typeof next !== 'object') { this.stopActivity(kind, 'source-gone'); return; }
            act.payload = Object.assign({}, next, { read: p.read });
        }
        const face = islandFace(kind, act.payload, { nowMs: Date.now() });
        if (!face.ok) { this.stopActivity(kind, 'not-ok'); return; }
        act.face = face;
        if (this._shown === kind) this._paint(face, kind);
    }

    /** 按优先级决定岛上显示哪一型；没有活动就回待机。 */
    _renderTop() {
        const top = this.activeKinds()[0] || null;
        if (!top) {
            this._shown = null;
            if (this.root) { this.root.dataset.activity = ''; }
            this._setState('idle');
            return;
        }
        this._shown = top;
        const act = this._activities.get(top);
        if (act) this._paint(act.face, top);
    }

    _paint(face, kind) {
        if (!this.root) return;
        const iconEl = this.root.querySelector('.rp-island-icon');
        const titleEl = this.root.querySelector('.rp-island-title');
        const subEl = this.root.querySelector('.rp-island-sub');
        if (titleEl) titleEl.textContent = String(face.line || '');
        if (subEl) subEl.textContent = String(face.sub || '');
        /* 活动型不带 App 图标：把上一次 present 的图标清掉，免得「来电」顶着上一个 App 的图标。 */
        if (iconEl) { iconEl.style.backgroundImage = ''; iconEl.hidden = true; }
        this._setState('activity');
        if (this.root.dataset) this.root.dataset.activity = String(kind);
        try {
            this.root.setAttribute('aria-label', '灵动岛：' + String(face.title || '') + ' ' + String(face.line || ''));
        } catch (_e) { /* 非 DOM 宿主忽略 */ }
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