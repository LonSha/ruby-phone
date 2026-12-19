/* ========================================================
 * focus-app.js — [v3.21.0] 番茄钟 App 控制器
 * 照抄 clock-app 规格：取数 → 投影 → 视图；注入走表驱动。
 *
 * 缝合自 EPhone·xINOVO（js/modules/pomodoro.js）。源文件的操作面远大于本仓能承载的：
 *   它自带 AI 请求（getPomodoroAiReply 直接 fetch 角色 API 让人物发鼓励消息）、
 *   往聊天记录里塞消息（chat.history.push）、世界书拼装、图片压缩上传。
 * 本仓这些各有归属（微信/日记/剧场负责发消息，记忆插件负责上下文），
 *   故此处只取**计时器本身与它的统计**：建任务 → 专注 → 记账 → 注入事实。
 *   不替用户发任何消息，不碰任何角色会话数据。
 * ======================================================== */

import {
    FOCUS_REASONS, DURATION_PRESETS,
    defaultFocusSettings, normalizeFocusSettings,
    normalizeTask, normalizeSession,
    readFocusFace, projectFocusStats, formatDuration,
    focusRecordLine, focusPromptBlock,
} from './focus-data.js';
import { FocusView } from './focus-view.js';
import { PunchcardApp } from '../punchcard/punchcard-app.js';
import { UsageApp } from '../usage/usage-app.js';
import { CardtableApp } from '../cardtable/cardtable-app.js';
import {
    ensureMergedAppAssets, hostTabBarHtml, bindHostTabBar, mergedAppShell, hostSubBodies
} from '../../config/app-merge-host.js';
/* [R30 · 第 19 组] 时间管理两件：时计 / 任务入口（本体与视图一行未改，走代理 shell）。 */
import { ClockApp } from '../clock/clock-app.js';
import { TaskentryApp } from '../taskentry/taskentry-app.js';

const SETTINGS_KEY = 'focus_settings';
const TASKS_KEY = 'focus_tasks';
const SESSIONS_KEY = 'focus_sessions';
/* 只保留最近 200 次记录：聚合只看最近，长尾没有价值，留着只会撑存档。 */
const SESSION_KEEP = 200;

/* [v4.104.0 · R13-O8] 删任务先落回收站（唯一软删实现在 config/recycle-bin.js）。
 *   任务带**历史统计**（focus_sessions 按 taskId 归档）：删掉任务后统计还在、任务没了，
 *   恢复时 id 逐字回来才能重新对上那些记录 —— 这正是本项「id 原样回来」最实际的用例。 */
import * as recycleBin from '../../config/recycle-bin.js';

/* [R30 · 第 13 组·案头小件合并] 番茄钟当宿主，把打卡 / 洞察 / 牌桌案头挂成四档页签。
 *   四档白名单写在 setTab（array 形），config/tab-source.js 逐条对账。 */
const FOCUS_HOST_TABS = [
    { id: 'focus', label: '番茄钟' },
    { id: 'punchcard', label: '打卡' },
    { id: 'usage', label: '洞察' },
    { id: 'cardtable', label: '牌桌案头' },
    /* [R30 · 第 19 组] 时间管理两件 */
    { id: 'clock', label: '时计' },
    { id: 'taskentry', label: '任务入口' }
];
export class FocusApp {
    constructor(phoneShell, storage) {
        this.shell = phoneShell;
        this.storage = storage;
        this.settings = { ...defaultFocusSettings() };
        this.tasks = [];
        this.sessions = [];
        this.face = FOCUS_REASONS.storage_absent;
        /* [v4.104.0 · R13-O8] 向回收站登记任务写回口 */
        recycleBin.registerRestorer('focus_task', (payload, meta) => this._restoreTaskFromBin(payload, meta));
        this.stats = null;
        /* 运行态（不落盘）：本轮专注的真实秒数由墙钟算，倒计时显示走 deadline。 */
        this._running = false;
        this._paused = false;
        this._pausedRemain = 0;
        this._current = null;
        this._deadline = 0;
        this._sessionSeconds = 0;
        this._pokes = 0;
        this._tickTimer = null;
        this._view = null;
        this._hookBound = false;
        /* [R30 · 第 13 组] 宿主页签与三个被并子实例（懒建）：点页签才实例化。 */
        this._hostTab = 'focus';
        this._mountTarget = null;
        this._punchcardApp = null;
        this._usageApp = null;
        this._cardtableApp = null;
        /* [R30 · 第 19 组] 时计 / 任务入口的槽位 + 代理挂载现场。 */
        this._clockApp = null;
        this._taskentryApp = null;
        this._proxyTarget = null;
        this._subShell = mergedAppShell(this.shell, () => this._proxyTarget);
        this._loadSettings();
    }

    _win() {
        try { return (typeof window !== 'undefined') ? window : globalThis; } catch (_e) { return globalThis; }
    }

    /* ---------- 取数 ---------- */

    /** 现取（每次 render / refresh 都重取，不持跨轮副本 —— 防陈旧）。 */
    probe() {
        let storageOk = !!this.storage;
        try {
            const rawT = this.storage ? this.storage.get(TASKS_KEY) : null;
            const rawS = this.storage ? this.storage.get(SESSIONS_KEY) : null;
            this.tasks = this._parseTasks(rawT);
            this.sessions = this._parseSessions(rawS);
        } catch (_e) {
            storageOk = false;
            this.tasks = [];
            this.sessions = [];
        }
        this.face = readFocusFace({ storageOk, tasks: this.tasks });
        this.stats = projectFocusStats(this.sessions, Date.now());
    }

    _parseTasks(raw) {
        let arr = raw;
        if (typeof raw === 'string') {
            try { arr = JSON.parse(raw); } catch (_e) { return []; }
        }
        if (!Array.isArray(arr)) return [];
        return arr.map((t) => normalizeTask(t)).filter(Boolean);
    }

    _parseSessions(raw) {
        let arr = raw;
        if (typeof raw === 'string') {
            try { arr = JSON.parse(raw); } catch (_e) { return []; }
        }
        if (!Array.isArray(arr)) return [];
        return arr.map((s) => normalizeSession(s)).filter(Boolean);
    }

    faceReason() { return this.face; }
    projection() { return this.stats; }
    taskList() { return this.tasks.slice(); }

    /* ---------- 任务增删 ---------- */

    addTask(name, mode, duration) {
        const t = normalizeTask({ name, mode, duration, createdAt: Date.now() });
        if (!t) return null;
        this.tasks.push(t);
        this.saveTasks();
        return t;
    }

    removeTask(taskId) {
        const before = this.tasks.length;
        const target = this.tasks.find((t) => t.id === taskId) || null;
        const at = target ? this.tasks.indexOf(target) : -1;
        if (target) {
            recycleBin.softDelete(this.storage, {
                app: 'focus_task',
                kind: 'task',
                id: String(target.id),
                label: String(target?.title || target?.name || '').slice(0, 40),
                payload: target,
                meta: { index: at },
                hard: () => {}
            });
        }
        this.tasks = this.tasks.filter((t) => t.id !== taskId);
        if (this.tasks.length !== before) this.saveTasks();
    }

    /** [v4.104.0 · R13-O8] 回收站写回口：任务放回原位（历史统计按 taskId 自动重新对上） */
    _restoreTaskFromBin(payload, meta) {
        if (!payload || typeof payload !== 'object') return false;
        const id = String(payload?.id || '').trim();
        if (!id) return false;
        if (!Array.isArray(this.tasks)) this.tasks = [];
        const dup = this.tasks.find((t) => String(t?.id || '') === id);
        if (dup) {
            /* [v4.121.0 · R14-O6] 幂等重放 vs 真冲突（见 config/recycle-bin.js restoreConflict）。
             *   番茄钟的历史统计按 taskId 对齐 —— 静默丢弃原件会让统计挂到另一条任务上。 */
            if (recycleBin.samePayload(dup, payload)) return true;
            return recycleBin.restoreConflict();
        }
        const at = Number(meta && meta.index);
        if (Number.isFinite(at) && at >= 0 && at <= this.tasks.length) this.tasks.splice(at, 0, payload);
        else this.tasks.push(payload);
        this.saveTasks();
        return true;
    }

    saveTasks() {
        try {
            if (this.storage) {
                this.storage.set(TASKS_KEY, this.tasks);
                this.face = readFocusFace({ storageOk: true, tasks: this.tasks });
            }
        } catch (_e) {
            this.face = FOCUS_REASONS.storage_absent;
        }
    }

    saveSessions() {
        try {
            if (!this.storage) return;
            const trimmed = this.sessions.slice(-SESSION_KEEP);
            this.sessions = trimmed;
            this.storage.set(SESSIONS_KEY, trimmed);
        } catch (_e) { /* silent */ }
    }

    /* ---------- 计时 ---------- */

    currentTask() { return this._current; }
    isRunning() { return this._running; }
    isPaused() { return this._paused; }
    pokeCount() { return this._pokes; }
    sessionSeconds() { return this._sessionSeconds; }

    /** 剩余秒数（倒计时）或已过秒数（正计时）。墙钟口径，不靠 tick 累加。 */
    displaySeconds() {
        if (!this._current) return 0;
        if (this._current.mode === 'countdown') {
            if (!this._running) return Math.max(0, Math.round(this._pausedRemain));
            return Math.max(0, Math.ceil((this._deadline - Date.now()) / 1000));
        }
        if (!this._running) return Math.max(0, Math.round(this._pausedRemain));
        return Math.max(0, Math.round((Date.now() - this._deadline) / 1000));
    }

    start(taskId) {
        const task = this.tasks.find((t) => t.id === taskId);
        if (!task) return false;
        this._current = task;
        this._sessionSeconds = 0;
        this._pokes = 0;
        this._paused = false;
        this._running = true;
        if (task.mode === 'countdown') {
            this._deadline = Date.now() + task.duration * 60000;
            this._pausedRemain = task.duration * 60;
        } else {
            this._deadline = Date.now();
            this._pausedRemain = 0;
        }
        this._startTick();
        if (this._view) this._view.refresh();
        return true;
    }

    pause() {
        if (!this._running) return;
        // 先把本轮真实秒数结算掉，再冻结显示值。
        this._sessionSeconds += this._elapsedSinceDeadline();
        this._pausedRemain = this.displaySeconds();
        this._running = false;
        this._paused = true;
        this._stopTick();
        if (this._view) this._view.refresh();
    }

    resume() {
        if (!this._current || this._running) return;
        this._running = true;
        if (this._current.mode === 'countdown') {
            this._deadline = Date.now() + this._pausedRemain * 1000;
        } else {
            this._deadline = Date.now() - this._pausedRemain * 1000;
        }
        this._startTick();
        if (this._view) this._view.refresh();
    }

    /** 用户点「戳一下」——只记数，不发任何请求（源在此处会去调角色 API）。 */
    poke() {
        if (!this._running) return;
        this._pokes += 1;
        if (this._view) this._view.refresh();
    }

    /** 结束本轮并记账。countdown 到点自动调用；stopwatch 由用户点「结束」调用。 */
    finish() {
        if (!this._current) return;
        if (this._running) this._sessionSeconds += this._elapsedSinceDeadline();
        const rec = normalizeSession({
            taskId: this._current.id,
            name: this._current.name,
            seconds: this.sessionSeconds(),
            pokes: this._pokes,
            finishedAt: Date.now(),
        });
        if (rec) {
            this.sessions.push(rec);
            this.saveSessions();
        }
        this._stopTick();
        this._running = false;
        this._paused = false;
        this._current = null;
        this._sessionSeconds = 0;
        this._pokes = 0;
        this.probe();
        if (this._view) this._view.refresh();
    }

    /** 放弃：不记账，直接回列表（源同义，但它要用户 confirm，本仓由视图弹确认）。 */
    giveUp() {
        this._stopTick();
        this._running = false;
        this._paused = false;
        this._current = null;
        this._sessionSeconds = 0;
        this._pokes = 0;
        if (this._view) this._view.refresh();
    }

    _elapsedSinceDeadline() {
        if (!this._current) return 0;
        /* 本轮墙钟长度 - 已计入的秒数既不稳，直接按模式算：倒计时看消耗，正计时看走过。 */
        if (this._current.mode === 'countdown') {
            const consumed = this._current.duration * 60 - Math.max(0, Math.ceil((this._deadline - Date.now()) / 1000));
            return Math.max(0, Math.round(consumed) - Math.round(this._sessionSeconds));
        }
        const walked = Math.max(0, Math.round((Date.now() - this._deadline) / 1000));
        return Math.max(0, walked - Math.round(this._sessionSeconds));
    }

    _startTick() {
        this._stopTick();
        const win = this._win();
        const setI = (typeof win.setInterval === 'function') ? win.setInterval.bind(win) : setInterval;
        this._tickTimer = setI(() => {
            if (!this._running) return;
            if (this._current && this._current.mode === 'countdown' && this.displaySeconds() <= 0) {
                this.finish();
                return;
            }
            if (this._view) this._view.tick();
        }, 1000);
    }

    _stopTick() {
        if (this._tickTimer === null || this._tickTimer === undefined) return;
        const win = this._win();
        const clearI = (typeof win.clearInterval === 'function') ? win.clearInterval.bind(win) : clearInterval;
        try { clearI(this._tickTimer); } catch (_e) { /* silent */ }
        this._tickTimer = null;
    }

    /* ---------- 注入 ---------- */

    /** 生成侧注入块：只注入聚合事实（见 focus-data.focusPromptBlock）。 */
    promptBlock() {
        if (!this.settings.injectToPrompt) return '';
        return focusPromptBlock(this.stats, this.settings);
    }

    summaryLine() {
        if (!this.stats || !this.stats.hasHistory) return '还没有专注记录';
        return '今日 ' + formatDuration(this.stats.todaySeconds) + ' · 连续 ' + this.stats.streakDays + ' 天';
    }

    recordLine() {
        if (!this.stats || !this.stats.latest) return '';
        return focusRecordLine(this.stats.latest);
    }

    durations() { return DURATION_PRESETS.slice(); }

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

    /* ---------- 生命周期 ---------- */

    /** 换会话：番茄钟是「我的」时间，不随角色走，故只重取读数、不动计时。 */
    onChatChanged() {
        this.probe();
        /* [R30 · 第 13 组] 三只被并子 App 各带 onChatChanged（重绑表按 key 直接调）；
         *   这里连实例一起丢，下次点页签重建，防「清过了又被旧实例画回来」。 */
        this._punchcardApp = null;
        this._usageApp = null;
        this._cardtableApp = null;
        this._clockApp = null;
        this._taskentryApp = null;
        try {
            if (typeof window !== 'undefined' && window.VirtualPhone) {
                window.VirtualPhone.punchcardApp = null;
                window.VirtualPhone.usageApp = null;
                window.VirtualPhone.cardtableApp = null;
                window.VirtualPhone.clockApp = null;
                window.VirtualPhone.taskentryApp = null;
            }
        } catch (_e) { /* 无 window 时无事可做 */ }
        if (this._view) this._view.refresh();
    }

    /** App 切走时把计时器掐掉，别让 interval 在后台空转。 */
    deactivate() {
        this._stopTick();
        this._running = false;
        this._paused = true;
        if (this._current) this._pausedRemain = this.displaySeconds();
    }

    /* [R30 · 第 13 组] 旧入口的页签投递口：index.js 把被并的 App 改写成 { appId: 'focus', tab }。
     *   白名单写成内联数组（v3650 B 组按 shape array 对账）。 */
    setTab(tab) {
        const t = String(tab || '');
        const ok = ['focus', 'punchcard', 'usage', 'cardtable', 'clock', 'taskentry'];
        if (!ok.includes(t)) return;
        this._hostTab = t;
    }
    /* 三只被并进来的 App 懒建；仍挂 window.VirtualPhone.<key>（换会话重绑表按 key 找它们）。 */
    _ensureSubApps() {
        const shell = this._subShell;
        /* [R30 · 第 20 组·统一挂载口] 子实例一律用**代理 shell**：前几组只把后加的几只接上代理，早期并进的那批拿的是真 shell，
         *   渲染写回主屏布层（而不是本档页签体）⇒ 页签体空白、内容跑到外层。浏览器门 r30-*-host 实测：
         *   tab-mount-xhs / -tieba / -punchcard 等 20 多条“子节点=0”。改成同一个代理后，子 App 模块本体与视图一行未改。 */
        const storage = this.storage;
        const hasVp = (typeof window !== 'undefined' && window.VirtualPhone);
        if (!this._punchcardApp) {
            this._punchcardApp = hasVp
                ? (window.VirtualPhone.punchcardApp = new PunchcardApp(shell, storage))
                : new PunchcardApp(shell, storage);
        }
        if (!this._usageApp) {
            this._usageApp = hasVp
                ? (window.VirtualPhone.usageApp = new UsageApp(shell, storage))
                : new UsageApp(shell, storage);
        }
        if (!this._cardtableApp) {
            this._cardtableApp = hasVp
                ? (window.VirtualPhone.cardtableApp = new CardtableApp(shell, storage))
                : new CardtableApp(shell, storage);
        }
        /* [R30 · 第 19 组] 两件走代理 shell。 */
        const sub = this._subShell;
        if (!this._clockApp) {
            this._clockApp = hasVp
                ? (window.VirtualPhone.clockApp = new ClockApp(sub, storage))
                : new ClockApp(sub, storage);
        }
        if (!this._taskentryApp) {
            this._taskentryApp = hasVp
                ? (window.VirtualPhone.taskentryApp = new TaskentryApp(sub, storage))
                : new TaskentryApp(sub, storage);
        }
        return {
            punchcard: this._punchcardApp, usage: this._usageApp, cardtable: this._cardtableApp,
            clock: this._clockApp, taskentry: this._taskentryApp
        };
    }
    /* 第一档 = 番茄钟本体：原 render 那几行搬进页签体（传容器走就地渲染，不整屏换页）。 */
    _renderSelf(body) {
        this.probe();
        this._initHook();
        if (!this._view) {
            this._view = new FocusView(this, this.shell, this.storage);
        }
        this._view.render(body || undefined);
    }
    /* 宿主页签壳：四档页签条 + 页签体，统一画在番茄钟这一个图层里。 */
    _renderHostShell(tab) {
        const shell = this.shell;
        const container = (shell && typeof shell.getContentContainer === 'function') ? shell.getContentContainer() : null;
        if (!container) { if (tab === 'focus') this._renderSelf(null); return; }
        container.innerHTML = '<div class="fc-hub" style="display:flex;flex-direction:column;height:100%;min-height:0;">'
            + hostTabBarHtml(FOCUS_HOST_TABS, tab, { maxCols: 2 })
            + '<div class="fc-hub-body" data-host-body="' + tab + '" style="flex:1 1 auto;min-height:0;overflow:auto;"></div>'
            + '</div>';
        bindHostTabBar(container, (id) => { this.setTab(id); this.render(); });
        const body = container.querySelector ? container.querySelector('.fc-hub-body') : null;
        if (!body) return;
        if (tab === 'focus') { this._renderSelf(body); return; }
        const subs = this._ensureSubApps();
        const sub = subs[tab];
        if (!sub) { this._renderSelf(body); return; }
        /* 被并的 App 不再走 index.js 的 phone:openApp 通路 ⇒ 样式没人投，这里补投。 */
        ensureMergedAppAssets(tab);
        /* [R30 · 第 19 组] 挂载现场指到本档常驻子容器（换档时它被搬进新页签体，缓存 root 不会掉）。 */
        this._proxyTarget = hostSubBodies(this, body, tab);
        try { sub.render(); } catch (_e) { body.textContent = '页签加载失败：' + tab; }
    }
    render(container) {
        /* [R30 · 第 13 组] 番茄钟当宿主：第一档是本体，后三档是被并进来的案头小件。 */
        if (container) this._mountTarget = container;
        if (this._mountTarget) { this._hostTab = this._hostTab || 'focus'; }
        /* [R30 · 第 26~28 组修正] 注入钩子**不依赖视图**：它只跟「这个 App 开着没有」有关。
         *   此前 _initHook 只在 _renderSelf 里调，而 _renderSelf 又要求页签体真拿得到
         *   （`querySelector('.fc-hub-body')`）—— 一旦页签体拿不到（无 DOM 的判据环境 /
         *   宿主给的容器不完整），钩子就一条都不绑，而界面上一切正常：这正是本仓
         *   「不报错、不崩溃、只是默默不生效」那一族。故在 render 入口先绑（幂等哨兵照旧）。 */
        this.probe();
        this._initHook();
        this._renderHostShell(this._hostTab || 'focus');
    }

    _loadSettings() {
        try {
            const raw = this.storage ? this.storage.get(SETTINGS_KEY) : null;
            const obj = (typeof raw === 'string') ? JSON.parse(raw) : raw;
            this.settings = normalizeFocusSettings(obj);
        } catch (_e) { this.settings = { ...defaultFocusSettings() }; }
    }

    saveSettings() {
        try {
            if (this.storage) this.storage.set(SETTINGS_KEY, JSON.stringify(this.settings));
        } catch (_e) { /* silent */ }
    }
}