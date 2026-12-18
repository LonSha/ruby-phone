/* ========================================================
 * widget-app.js — [v3.28.0] 自定义组件 App 控制器
 * 照抄 focus / piggy / punchcard / regexfilter / avatarframe / shop / block / weather 规格：
 * 取数 → 纯函数 → 视图；注入走表驱动。
 *
 * 缝合自 EPhone·xINOVO 的 `custom-widgets.js` + `widget-presets.js`（见 widget-data 文件头）。
 * 源那四处本仓不能有的东西（**执行用户代码** / 自建 iframe + postMessage 桥 /
 * sessionStorage 草稿 / Blob 下载）逐条写在不搬清单里，这里一条都不落地。
 *
 * 【本件的定位（与源最本质的一条偏离）】
 *   源是**运行器**：用户写完 js，它 `new Function(...)()` 跑起来，组件就在桌面上动。
 *   本件是**工作台**：登记组件、对账变量、产出描述、导出设计稿 —— **一行用户代码都不执行**。
 *   宿主若想渲染，拿 `hostPayload()` 去渲染（那是宿主的决定，本件不碰 DOM）。
 *
 * 零数据库、零网络、零 iframe、零动态求值、零定时器、零碰聊天历史。
 * ======================================================== */
'use strict';
import {
    WGT_REASONS, WGT_SIZES, WGT_LIMITS, WGT_VAR_TYPES,
    defaultWgtSettings, normalizeWgtSettings,
    normalizeTemplates, normalizeInstances,
    upsertTemplate, removeTemplate, addInstance, removeInstance, setInstanceVar,
    reconcileVars, extractVars, toHostPayload,
    toExportText, fromImportText, shareTemplate, aiPrompt,
    projectWidget, readWidgetFace, widgetPromptBlock,
} from './widget-data.js';
import { WidgetView } from './widget-view.js';
import { writeReceipt } from '../../config/write-receipt.js';
import { numOrNull } from '../../config/num-gate.js';
/* [R28-EO3] 桌面读数面：今日 / 未读（都来自 lock 面，唯真源）/ 电量 / 尺寸 / 刷新 / 点一下去哪。
 *   本件此前只有「组件设计稿」这一半：模板、变量对账、导出、给 AI 的规格都在，但桌面上
 *   一块真读数都没有 —— 尺寸四档也没跟内容多少绑定，更没有刷新节奇与点击直达。
 *   判据全在 home-widget-face.js（纯函数），这里只做取数、记住上一次取到的一刻、把一次点击转出去。 */
import {
    REFRESH_INTERVALS,
    readingsOf,
    boardOf,
    refreshOf,
    afterRefresh,
    tapOf
} from './home-widget-face.js';
import { APPS } from '../../config/apps.js';
/* [R30 · 第 12 组·外观自定义合并] 头像框（avatarframe）/ 口癖联想（keyboard）/ 表情包册案头（stickerdesk）
 *   三只同族小件不再各占桌面入口，改挂本 App 的四档页签。
 *   模块本体一行未删；被并关系真源 config/app-merge-aliases.js，页签条 / 补投公用件 config/app-merge-host.js。 */
import { AvatarFrameApp } from '../avatarframe/avatarframe-app.js';
import { KeyboardApp } from '../keyboard/keyboard-app.js';
import { StickerdeskApp } from '../stickerdesk/stickerdesk-app.js';
import { ensureMergedAppAssets, hostTabBarHtml, bindHostTabBar } from '../../config/app-merge-host.js';
/** 宿主四档：自定义组件本体 + 三只被并进来的外观小件（顺序即页签条顺序）。 */
const WIDGET_HOST_TABS = [
    { id: 'widget', label: '自定义组件' },
    { id: 'avatarframe', label: '头像框' },
    { id: 'keyboard', label: '口癖联想' },
    { id: 'stickerdesk', label: '表情包册' }
];
/* 会话键：必须匹配 config/storage.js 的 CHAT_DATA_PATTERNS 中 `/^widget_/`，否则跨会话串味 */
const SETTINGS_KEY = 'widget_settings';
const TEMPLATES_KEY = 'widget_templates';
const INSTANCES_KEY = 'widget_instances';
/** 编辑草稿（源用 sessionStorage；本仓一律走 PhoneStorage —— 见文件头第 ③ 条）。 */
const DRAFT_KEY = 'widget_draft';

export class WidgetApp {
    constructor(phoneShell, storage) {
        this.shell = phoneShell;
        this.storage = storage;
        this.settings = { ...defaultWgtSettings() };
        this.templates = [];
        this.instances = [];
        this.draft = null;
        this.face = WGT_REASONS.storage_absent;
        this._proj = null;
        this._view = null;
        this._hookBound = false;
        /* [R30 · 第 12 组] 宿主页签态 / 页签体落点 / 三只被并子实例（懒建，见 _ensureSubApps）。 */
        this._hostTab = 'widget';
        this._mountTarget = null;
        this._avatarframeApp = null;
        this._keyboardApp = null;
        this._stickerdeskApp = null;
        this._loadSettings();
    }

    _win() {
        try { return (typeof window !== 'undefined') ? window : globalThis; } catch (_e) { return globalThis; }
    }

    _readJSON(key) {
        try {
            const raw = this.storage ? this.storage.get(key) : null;
            return (typeof raw === 'string') ? JSON.parse(raw) : raw;
        } catch (_e) { return null; }
    }

    _writeJSON(key, v) {
        try {
            if (!this.storage) return false;
            /* [v3.58.0 · 计划 O5] 写回执走唯一实现：此前这里无条件 return true，
             *   写调用失败（真 PhoneStorage 内部吞错）也照报成功。 */
            return writeReceipt(this.storage, key, JSON.stringify(v)).saved === true;
        } catch (_e) { return false; }
    }

    /* ---------- 取数 ---------- */

    /** 现取（每次 render / refresh 都重取，不持跨轮副本 —— 防陈旧）。 */
    probe() {
        let storageOk = !!this.storage;
        try {
            this.templates = normalizeTemplates(this._readJSON(TEMPLATES_KEY));
            this.instances = normalizeInstances(this._readJSON(INSTANCES_KEY));
            this.draft = this._readJSON(DRAFT_KEY);
        } catch (_e) {
            storageOk = false;
            this.templates = [];
            this.instances = [];
            this.draft = null;
        }
        this.face = readWidgetFace({ storageOk, hasAny: (this.templates.length > 0 || this.instances.length > 0) });
        this._proj = storageOk ? projectWidget(this.templates, this.instances) : null;
    }

    faceReason() { return this.face; }
    projection() { return this._proj; }
    limits() { return WGT_LIMITS; }
    sizes() { return WGT_SIZES.slice(); }
    varTypes() { return WGT_VAR_TYPES.slice(); }
    templateList() { return normalizeTemplates(this.templates); }
    instanceList() { return normalizeInstances(this.instances); }
    /** 单条模板的两向对账（视图编模板卡时用同一个口）。 */
    reconcile(tmpl) { return reconcileVars(tmpl); }
    /** 从 HTML 里现抽变量（编辑器里「粘贴代码后立刻看变量」用）。 */
    varsOf(html) { return extractVars(html); }
    aiPromptText(request, current) { return aiPrompt(request, current); }
    exportText() { return toExportText(this.templates); }
    hostPayload() { return toHostPayload(this.templates, this.instances); }
    draftSnapshot() { return this.draft && typeof this.draft === 'object' ? { ...this.draft } : null; }

    /* ---------- 模板增删改 ---------- */

    saveTemplate(patch) {
        const r = upsertTemplate(this.templates, patch);
        if (!r.ok) return { ok: false, error: r.error || '没存上' };
        this.templates = r.templates;
        if (!this._writeJSON(TEMPLATES_KEY, this.templates)) return { ok: false, error: '写盘失败' };
        this.probe();
        return { ok: true };
    }

    deleteTemplate(id) {
        const r = removeTemplate(this.templates, id);
        if (!r.ok) return { ok: false, error: '找不到这个组件' };
        this.templates = r.templates;
        this._writeJSON(TEMPLATES_KEY, this.templates);
        this.probe();
        return { ok: true };
    }

    /* ---------- 实例增删改 ---------- */

    /** 摆到桌面。 */
    addInstance(templateId) {
        const r = addInstance(this.templates, this.instances, templateId, Date.now());
        if (!r.ok) return { ok: false, error: r.error || '没摆上' };
        this.instances = r.instances;
        if (!this._writeJSON(INSTANCES_KEY, this.instances)) return { ok: false, error: '写盘失败' };
        this.probe();
        return { ok: true };
    }

    removeInstance(id) {
        const r = removeInstance(this.instances, id);
        if (!r.ok) return { ok: false, error: '找不到这个实例' };
        this.instances = r.instances;
        this._writeJSON(INSTANCES_KEY, this.instances);
        this.probe();
        return { ok: true };
    }

    setVar(instanceId, varName, value) {
        const r = setInstanceVar(this.templates, this.instances, instanceId, varName, value);
        if (!r.ok) return { ok: false, error: r.error || '没改上' };
        this.instances = r.instances;
        this._writeJSON(INSTANCES_KEY, this.instances);
        this.probe();
        return { ok: true };
    }

    /* ---------- 导入 / 导出（只产文本，不下载、不读文件） ---------- */

    exportTextOf(id) {
        const t = this.templates.find((x) => x.id === id);
        if (!t) return '';
        const one = shareTemplate(t);
        if (!one) return '';
        return JSON.stringify({ kind: 'ruby-phone.widget', schemaVersion: 1, templates: [one] }, null, 2);
    }

    importText(text) {
        const r = fromImportText(text);
        if (!r.ok) {
            const M = {
                empty: '没粘内容', 'bad-json': '不是合法的 JSON',
                'bad-shape': '结构不对（要 { templates: [...] } 或数组）',
                'no-valid-template': '里面没有能用的组件（可能都缺名称）',
            };
            return { ok: false, error: M[r.reason] || '导不进来', added: 0 };
        }
        let list = this.templates;
        let added = 0;
        for (const t of r.templates) {
            const patch = { ...t, id: null };
            const rr = upsertTemplate(list, patch);
            if (!rr.ok) break;
            list = rr.templates;
            added += 1;
        }
        if (!added) return { ok: false, error: '一个也没进来', added: 0 };
        this.templates = list;
        this._writeJSON(TEMPLATES_KEY, this.templates);
        this.probe();
        return { ok: true, added };
    }

    /* ---------- 草稿（源用 sessionStorage，本仓用会话键） ---------- */

    saveDraft(d) {
        this.draft = (d && typeof d === 'object') ? d : null;
        if (this.draft) this._writeJSON(DRAFT_KEY, this.draft);
        return true;
    }

    clearDraft() {
        this.draft = null;
        try { if (this.storage) this.storage.remove(DRAFT_KEY); } catch (_e) { /* 清不掉也不阻断 */ }
        return true;
    }

    /* ---------- 注入 ---------- */

    /** 生成侧注入块：只注入事实（见数据层 widgetPromptBlock）。 */
    promptBlock() {
        if (!this.settings.injectToPrompt) return '';
        return widgetPromptBlock(this.templates, this.instances, this.settings);
    }

    summaryLine() {
        const p = this._proj;
        if (!p) return '读不到组件';
        if (!p.hasAny) return '还没有组件';
        const bits = [p.templateCount + ' 个组件', '桌面摆着 ' + p.instanceCount + ' 个'];
        if (p.orphanCount) bits.push(p.orphanCount + ' 个的原组件已被删');
        if (p.missingDefaultCount) bits.push(p.missingDefaultCount + ' 处变量没有默认值');
        return bits.join(' · ');
    }

    /* ══════════ [R28-EO3] 桌面读数：今日 / 未读 / 电量 / 尺寸 / 刷新 / 点一下去哪 ══════════ */
    /**
     * 取数：能拿到什么就拿什么，拿不到就是 null。
     * 为什么不去猜 storage 键：猜错会把「没读到」印成「0 条未读」或「电量 0%」，
     * 那是最坏的一种假读数 —— 面里对 null 的处置是「未接入读数」，不许编数。
     */
    _homeInput() {
        const win = this._win();
        const vp = win && win.VirtualPhone ? win.VirtualPhone : null;
        const dev = vp && (vp.deviceState || vp.device) ? (vp.deviceState || vp.device) : null;
        const facts = vp && vp.lockFacts && typeof vp.lockFacts === 'object' ? vp.lockFacts : null;
        const today = vp && vp.todayFacts && typeof vp.todayFacts === 'object' ? vp.todayFacts : null;
        return {
            facts: facts || {},
            today: today || {},
            battery: dev && dev.batteryLevel !== undefined ? dev.batteryLevel : null,
            charging: dev ? !!dev.charging : null
        };
    }

    /** 三块读数（今日与未读由 lock 面给，电量由设备读数给）。 */
    homeReadings() {
        return readingsOf(this._homeInput());
    }

    /** 一块桌面板：尺寸决定摆几块、放不下的点名。 */
    homeBoard(size) {
        const sz = typeof size === 'string' && size !== '' ? size : '2x2';
        return boardOf(this.homeReadings(), sz);
    }

    /** 刷新一次：成功记新的一刻；失败保留旧值并标 stale（判定全在面里）。 */
    homeRefresh(size, nowMs) {
        const given = numOrNull(nowMs);
        const now = given === null ? Date.now() : given;
        const plan = refreshOf(this._homeSnap, now, REFRESH_INTERVALS[0]);
        const probe = this.homeReadings();
        const result = { ok: probe.ok === true, why: probe.ok === true ? '' : 'no-readings', rows: probe.rows };
        this._homeSnap = afterRefresh(this._homeSnap, result, now);
        return { plan, snap: this._homeSnap, board: this.homeBoard(size) };
    }

    /** 点一块读数：先看有没有目标 App，再拿真名册验一遍（名册就是 config/apps.js 的 APPS）。 */
    homeTap(id) {
        return tapOf(id, APPS.map(function (a) { return a.id; }));
    }

    _initHook() {
        if (this._hookBound) return;
        try {
            const ctx = this._win().SillyTavern && this._win().SillyTavern.getContext ? this._win().SillyTavern.getContext() : null;
            const es = ctx ? ctx.eventSource : null;
            const et = ctx ? ctx.event_types : null;
            if (!es || !et || !et.GENERATE_BEFORE_COMBINE_PROMPTS) return;
            es.on(et.GENERATE_BEFORE_COMBINE_PROMPTS, (payload) => {
                try {
                    if (!payload || !Array.isArray(payload.prompt)) return;
                    const blk = this.promptBlock();
                    if (blk) payload.prompt.push({ role: 'system', content: blk });
                } catch (_e) { /* 静默失败：生成照常进行 */ }
            });
            this._hookBound = true;
        } catch (_e) { /* 宿主无事件源：不挂钩子 */ }
    }

    /* ---------- 落盘 ---------- */

    _loadSettings() {
        try {
            this.settings = normalizeWgtSettings(this._readJSON(SETTINGS_KEY));
        } catch (_e) { this.settings = { ...defaultWgtSettings() }; }
    }

    saveSettings() {
        this._writeJSON(SETTINGS_KEY, this.settings);
    }

    patchSettings(patch) {
        this.settings = normalizeWgtSettings({ ...this.settings, ...(patch || {}) });
        this.saveSettings();
    }

    /* ---------- 生命周期 ---------- */

    /** 换会话：组件与桌面上摆的都是「这个会话的」，故全部重取（草稿同步重取）。 */
    onChatChanged() {
        this._loadSettings();
        this.probe();
        /* [R30 · 第 12 组] 三只被并子 App 各带 onChatChanged（重绑表按 key 直接调）；
         *   这里连实例一起丢，下次点页签重建，防「清过了又被旧实例画回来」。 */
        this._avatarframeApp = null;
        this._keyboardApp = null;
        this._stickerdeskApp = null;
        try {
            if (typeof window !== 'undefined' && window.VirtualPhone) {
                window.VirtualPhone.avatarFrameApp = null;
                window.VirtualPhone.keyboardApp = null;
                window.VirtualPhone.stickerdeskApp = null;
            }
        } catch (_e) { /* 无 window 时无事可做 */ }
        if (this._view) this._view.refresh();
    }

    /* [R30 · 第 12 组] 旧入口的页签投递口：index.js 把被并的 App 改写成 { appId: 'widget', tab }。
     *   白名单写成内联数组（v3650 B 组按 shape array 对账）。 */
    setTab(tab) {
        const t = String(tab || '');
        const ok = ['widget', 'avatarframe', 'keyboard', 'stickerdesk'];
        if (!ok.includes(t)) return;
        this._hostTab = t;
    }
    /* 三只被并进来的 App 懒建；仍挂 window.VirtualPhone.<key>（换会话重绑表按 key 找它们）。 */
    _ensureSubApps() {
        const shell = this.shell;
        const storage = this.storage;
        const hasVp = (typeof window !== 'undefined' && window.VirtualPhone);
        if (!this._avatarframeApp) {
            this._avatarframeApp = hasVp
                ? (window.VirtualPhone.avatarFrameApp = new AvatarFrameApp(shell, storage))
                : new AvatarFrameApp(shell, storage);
        }
        if (!this._keyboardApp) {
            this._keyboardApp = hasVp
                ? (window.VirtualPhone.keyboardApp = new KeyboardApp(shell, storage))
                : new KeyboardApp(shell, storage);
        }
        if (!this._stickerdeskApp) {
            this._stickerdeskApp = hasVp
                ? (window.VirtualPhone.stickerdeskApp = new StickerdeskApp(shell, storage))
                : new StickerdeskApp(shell, storage);
        }
        return { avatarframe: this._avatarframeApp, keyboard: this._keyboardApp, stickerdesk: this._stickerdeskApp };
    }
    /* 第一档 = 自定义组件本体：原 render 那几行搬进页签体（传容器走就地渲染，不整屏换页）。 */
    _renderSelf(body) {
        this.probe();
        this._initHook();
        if (!this._view) {
            this._view = new WidgetView(this, this.shell, this.storage);
        }
        this._view.render(body || undefined);
    }
    /* 宿主页签壳：四档页签条 + 页签体，统一画在自定义组件这一个图层里。 */
    _renderHostShell(tab) {
        const shell = this.shell;
        const container = (shell && typeof shell.getContentContainer === 'function') ? shell.getContentContainer() : null;
        if (!container) { if (tab === 'widget') this._renderSelf(null); return; }
        container.innerHTML = '<div class="wgt-hub" style="display:flex;flex-direction:column;height:100%;min-height:0;">'
            + hostTabBarHtml(WIDGET_HOST_TABS, tab, { maxCols: 2 })
            + '<div class="wgt-hub-body" data-host-body="' + tab + '" style="flex:1 1 auto;min-height:0;overflow:auto;"></div>'
            + '</div>';
        bindHostTabBar(container, (id) => { this.setTab(id); this.render(); });
        const body = container.querySelector ? container.querySelector('.wgt-hub-body') : null;
        if (!body) return;
        if (tab === 'widget') { this._renderSelf(body); return; }
        const subs = this._ensureSubApps();
        const sub = subs[tab];
        if (!sub) { this._renderSelf(body); return; }
        /* 被并的 App 不再走 index.js 的 phone:openApp 通路 ⇒ 样式没人投，这里补投。 */
        ensureMergedAppAssets(tab);
        try { sub.render(body); } catch (_e) { body.textContent = '页签加载失败：' + tab; }
    }
    render(container) {
        /* [R30 · 第 12 组] 自定义组件当宿主：第一档是本体，后三档是被并进来的外观小件。 */
        if (container) this._mountTarget = container;
        if (this._mountTarget) { this._hostTab = this._hostTab || 'widget'; }
        this._renderHostShell(this._hostTab || 'widget');
    }
}