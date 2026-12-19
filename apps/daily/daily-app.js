/* ========================================================
 * daily-app.js — [v4.188.0] 跨 App 生活事件 · 控制器
 * 零网络 / 零定时器 / 注入只给计数。会话键走 ^daily_ 前缀。
 * ======================================================== */
'use strict';
import {
    DAILY_FACE, DAILY_REJECT, LIFE_RULES, LIFE_APPS, EVENT_TYPES, DAILY_LIMITS,
    defaultDailyState, normalizeDailyState, readDailyFace,
    triggerRule, dailyPromptBlock,
} from './daily-data.js';
import { writeReceipt } from '../../config/write-receipt.js';

const STATE_KEY = 'daily_fabric_v1';

import { DailyView } from './daily-view.js';
/* [R30 · 第 11 组·日常小件合并] 总结案头（summdesk）/ 纪念日数学（annidate）/ 心境（mood）/
 *   成就簿（achievement）四只同族小件不再各占桌面入口，改挂本 App 的五档页签。
 *   模块本体一行未删；被并关系真源 config/app-merge-aliases.js，
 *   页签条 / 补投公用件 config/app-merge-host.js。 */
import { SummdeskApp } from '../summdesk/summdesk-app.js';
import { AnnidateApp } from '../annidate/annidate-app.js';
import { MoodApp } from '../mood/mood-app.js';
import { AchievementApp } from '../achievement/achievement-app.js';
import {
    ensureMergedAppAssets, hostTabBarHtml, bindHostTabBar, mergedAppShell, hostSubBodies
} from '../../config/app-merge-host.js';
/* [R30 · 第 17 组] 时间与天气两件：天气 / 织光机（本体与视图一行未改，走代理 shell）。 */
import { WeatherApp } from '../weather/weather-app.js';
import { TimeweaverApp } from '../timeweaver/timeweaver-app.js';
/* [R30 · 第 23 组] 日历并进生活织机（本体与视图一行未改，走代理 shell）。 */
import { CalendarApp } from '../calendar/calendar-app.js';
/* [R30 · 第 28 组] 番茄钟（自身已带六档页签）并进生活织机：嵌套的页签条画在这一档页签体里。 */
import { FocusApp } from '../focus/focus-app.js';
/** 宿主五档：生活织机本体 + 四只被并进来的日常小件（顺序即页签条顺序）。 */
const DAILY_HOST_TABS = [
    { id: 'daily', label: '生活织机' },
    { id: 'summdesk', label: '总结案头' },
    { id: 'annidate', label: '纪念日' },
    { id: 'mood', label: '心境' },
    { id: 'achievement', label: '成就簿' },
    /* [R30 · 第 17 组] 时间与天气两件 */
    { id: 'weather', label: '天气' },
    { id: 'timeweaver', label: '织光机' },
    /* [R30 · 第 23 组] 日历 */
    { id: 'calendar', label: '日历' },
    /* [R30 · 第 28 组] 番茄钟（六档宿主） */
    { id: 'focus', label: '番茄钟' }
];
export class DailyApp {
    /* [R30 · 第 11 组] 旧入口的页签投递口：index.js 把被并的 App 改写成 { appId: 'daily', tab }。
     *   白名单写成内联数组（v3650 B 组按 shape array 对账）。 */
    setTab(tab) {
        const t = String(tab || '');
        const ok = ['daily', 'summdesk', 'annidate', 'mood', 'achievement', 'weather', 'timeweaver', 'calendar', 'focus'];
        if (!ok.includes(t)) return;
        this._hostTab = t;
    }
    /* 四只被并进来的 App 懒建；仍挂 window.VirtualPhone.<key>（换会话重绑表按 key 找它们）。 */
    _ensureSubApps() {
        const shell = this._subShell;
        /* [R30 · 第 20 组·统一挂载口] 子实例一律用**代理 shell**：前几组只把后加的几只接上代理，早期并进的那批拿的是真 shell，
         *   渲染写回主屏布层（而不是本档页签体）⇒ 页签体空白、内容跑到外层。浏览器门 r30-*-host 实测：
         *   tab-mount-xhs / -tieba / -punchcard 等 20 多条“子节点=0”。改成同一个代理后，子 App 模块本体与视图一行未改。 */
        const storage = this.storage;
        const hasVp = (typeof window !== 'undefined' && window.VirtualPhone);
        if (!this._summdeskApp) {
            this._summdeskApp = hasVp
                ? (window.VirtualPhone.summdeskApp = new SummdeskApp(shell, storage))
                : new SummdeskApp(shell, storage);
        }
        if (!this._annidateApp) {
            this._annidateApp = hasVp
                ? (window.VirtualPhone.annidateApp = new AnnidateApp(shell, storage))
                : new AnnidateApp(shell, storage);
        }
        if (!this._moodApp) {
            this._moodApp = hasVp
                ? (window.VirtualPhone.moodApp = new MoodApp(shell, storage))
                : new MoodApp(shell, storage);
        }
        if (!this._achievementApp) {
            this._achievementApp = hasVp
                ? (window.VirtualPhone.achievementApp = new AchievementApp(shell, storage))
                : new AchievementApp(shell, storage);
        }
        /* [R30 · 第 17 组] 两件走代理 shell。 */
        const sub = this._subShell;
        if (!this._weatherApp) this._weatherApp = hasVp ? (window.VirtualPhone.weatherApp = new WeatherApp(sub, storage)) : new WeatherApp(sub, storage);
        if (!this._timeweaverApp) this._timeweaverApp = hasVp ? (window.VirtualPhone.timeweaverApp = new TimeweaverApp(sub, storage)) : new TimeweaverApp(sub, storage);
        /* [R30 · 第 23 组] 日历走代理 shell（槽位名沿用 window.VirtualPhone.calendarApp：
         *   index.js 的提醒服务按这个名字取活动实例）。 */
        if (!this._calendarApp) this._calendarApp = hasVp ? (window.VirtualPhone.calendarApp = new CalendarApp(sub, storage)) : new CalendarApp(sub, storage);
        if (!this._focusApp) this._focusApp = hasVp ? (window.VirtualPhone.focusApp = new FocusApp(sub, storage)) : new FocusApp(sub, storage);
        return {
            summdesk: this._summdeskApp, annidate: this._annidateApp, mood: this._moodApp,
            achievement: this._achievementApp, weather: this._weatherApp, timeweaver: this._timeweaverApp,
            calendar: this._calendarApp, focus: this._focusApp
        };
    }
    /* 宿主页签壳：五档页签条 + 页签体，统一画在生活织机这一个图层里。 */
    _renderHostShell(tab) {
        const shell = this.shell;
        const container = (shell && typeof shell.getContentContainer === 'function') ? shell.getContentContainer() : null;
        if (!container) return;
        container.innerHTML = '<div class="daily-hub" style="display:flex;flex-direction:column;height:100%;min-height:0;">'
            + hostTabBarHtml(DAILY_HOST_TABS, tab, { maxCols: 3 })
            + '<div class="daily-hub-body" data-host-body="' + tab + '" style="flex:1 1 auto;min-height:0;overflow:auto;"></div>'
            + '</div>';
        bindHostTabBar(container, (id) => { this.setTab(id); this.render(); });
        const body = container.querySelector ? container.querySelector('.daily-hub-body') : null;
        if (!body) return;
        /* 第一档 = 生活织机本体：原 render 那一行搬进页签体（传容器走就地渲染，不整屏换页）。 */
        if (tab === 'daily') {
            this._view ??= new DailyView(this, this.shell);
            this._view.render(body);
            return;
        }
        const subs = this._ensureSubApps();
        const sub = subs[tab];
        if (!sub) {
            this._view ??= new DailyView(this, this.shell);
            this._view.render(body);
            return;
        }
        /* 被并的 App 不再走 index.js 的 phone:openApp 通路 ⇒ 样式没人投，这里补投。 */
        ensureMergedAppAssets(tab);
        /* [R30 · 第 17 组] 挂载现场指到本档常驻子容器。 */
        this._proxyTarget = hostSubBodies(this, body, tab);
        try { sub.render(); } catch (_e) { body.textContent = '页签加载失败：' + tab; }
    }
    render() {
        /* [R30 · 第 11 组] 生活织机当宿主：第一档是本体，后四档是被并进来的日常小件。 */
        this._renderHostShell(this._hostTab || 'daily');
    }
    /* [R30 · 第 11 组] 跨 App 靶心仍要能落到被并的两只（总结案头 memory / 纪念日 item）：
     *   投到最后一步是 applyOpenRef(宿主实例, ref)，宿主没有这口就等于「点进来停在首屏」。
     *   故按 ref.kind 先把宿主页签拨过去，再转给对应子 App 的 openRef。 */
    openRef(ref) {
        const kind = (ref && typeof ref === 'object') ? String(ref.kind || '') : '';
        const tabOfKind = { memory: 'summdesk', item: 'annidate' };
        const tab = tabOfKind[kind];
        if (!tab) return { ok: false, reason: 'unknown_kind' };
        this.setTab(tab);
        const sub = this._ensureSubApps()[tab];
        if (!sub || typeof sub.openRef !== 'function') return { ok: false, reason: 'no_sub_app' };
        return sub.openRef(ref);
    }
    constructor(shell, storage) {
        this.shell = shell; this.storage = storage;
        this.state = defaultDailyState();
        this.storageOk = true; this._view = null;
        /* [R30 · 第 11 组] 宿主页签态与四只被并子实例（懒建，见 _ensureSubApps）。 */
        this._hostTab = 'daily';
        this._summdeskApp = null;
        this._annidateApp = null;
        this._moodApp = null;
        this._achievementApp = null;
        /* [R30 · 第 17 组] 天气 / 织光机的槽位 + 代理挂载现场。 */
        this._weatherApp = null;
        this._timeweaverApp = null;
        /* [R30 · 第 23 组] 日历的懒建槽位。 */
        this._calendarApp = null;
        /* [R30 · 第 28 组] 番茄钟（六档宿主的嵌套实例）。 */
        this._focusApp = null;
        this._proxyTarget = null;
        this._subShell = mergedAppShell(this.shell, () => this._proxyTarget);
        this._load();
    }
    _readJSON(key) {
        try {
            const raw = this.storage ? this.storage.get(key) : null;
            if (typeof raw === 'string') return JSON.parse(raw);
            return raw;
        } catch (_e) { this.storageOk = false; return null; }
    }
    _writeJSON(key, v) {
        try {
            if (!this.storage) { this.storageOk = false; return false; }
            const r = writeReceipt(this.storage, key, JSON.stringify(v));
            const ok = r.saved === true;
            if (!ok) this.storageOk = false;
            return ok;
        } catch (_e) { this.storageOk = false; return false; }
    }
    _load() { this.state = normalizeDailyState(this._readJSON(STATE_KEY)); }
    _save() { return this._writeJSON(STATE_KEY, this.state); }

    get face() { return this.storageOk ? readDailyFace(this.state) : DAILY_FACE.EMPTY; }
    promptBlock() {
        if (!this.storageOk) return '【跨App事件读数】存储读不出（不是没设过）';
        return dailyPromptBlock(this.state);
    }

    /** 手动触发一条规则：正文由调用方给，内核只判规则、判命中、记账。 */
    fire(ruleId, text) {
        const at = Date.now();
        const r = triggerRule(this.state, ruleId, text, at, 'evt_' + at + '_' + ruleId);
        if (!r.ok) return r;
        this.state = r.state;
        return { ok: true, reason: null, event: r.event, saved: this._save() };
    }

    reset() { this.state = defaultDailyState(); return { ok: true, saved: this._save() }; }
    /**
     * [v4.199.0] 换会话：本 App 的读数全是**会话数据**（落盘键按会话隔离），
     * 换会话必须整份重取 —— 与构造走同一条路径（this._load()），
     * 否则 A 会话的『生活织机』会原样留在 B 会话里（v255 的 A5 盯的就是这个口）。
     */
    onChatChanged() {
        this.storageOk = true;
        this._view = null;
        /* [R30 · 第 11 组] 四只被并子 App 各带 onChatChanged（重绑表按 key 直接调）；
         *   这里连实例一起丢，下次点页签重建，防「清过了又被旧实例画回来」。 */
        this._summdeskApp = null;
        this._annidateApp = null;
        this._moodApp = null;
        this._achievementApp = null;
        this._weatherApp = null;
        this._timeweaverApp = null;
        this._calendarApp = null;
        this._focusApp = null;
        try {
            if (typeof window !== 'undefined' && window.VirtualPhone) {
                window.VirtualPhone.summdeskApp = null;
                window.VirtualPhone.annidateApp = null;
                window.VirtualPhone.moodApp = null;
                window.VirtualPhone.achievementApp = null;
                window.VirtualPhone.weatherApp = null;
                window.VirtualPhone.timeweaverApp = null;
                window.VirtualPhone.calendarApp = null;
            }
        } catch (_e) { /* 无 window 时无事可做 */ }
        this._load();
    }

    destroy() { this._view = null; }
}

export { DAILY_FACE, DAILY_REJECT, LIFE_RULES, LIFE_APPS, EVENT_TYPES, DAILY_LIMITS };
export default DailyApp;
