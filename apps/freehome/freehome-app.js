/* ========================================================
 * freehome-app.js — [v3.50.0] 自由桌面布局案头 · 落盘与接线
 * 两条会话键走 ^fh_ 前缀随会话隔离：fh_layout 布局本体 / fh_ledger 台账。
 * 源把布局挂 db.freeHomeLayout 宿主大对象，换角色后旧布局原样留着。
 * 源的拖拽手势 / 指针画布 / 底部抽屉（DOM 演出面）一律不缝。
 * ======================================================== */
'use strict';
import {
    FH_LEDGER_MAX, trimRows, layoutProblems, normalizeLayout, readingsOf, listOf, toStr, isPlain
} from './freehome-data.js';
import { FreehomeView } from './freehome-view.js';
import { writeReceipt } from '../../config/write-receipt.js';
/* [R28-EO4] 锁屏卡面：卡面 / 今日摘要 / 通知 / 隐私开关 / 解锁 / 降级。
 *   本件此前只有「桌面布局案头」这一半：桌面上摆什么能管，锁着的时候看什么没人管 ——
 *   `config/lock-screen.js` 早在盘上，全仓却只有上一包的桌面读数面消费它。
 *   判据全在 lock-card-face.js（纯函数），这里只取数、记住隐私开关、把一次上滑转出去。 */
import {
    cardOf, summaryOf, maskOf, privacyOf, unlockOf, degradeOf
} from './lock-card-face.js';
/* [R28-BO14] 单件编辑面（加 / 挪 / 删 / 整理 / dock / 导出与撤销）：`layout-edit-face.js`。 */
import {
    addItemOf, moveItemOf, removeItemOf, compactPageOf, dockSetOf,
    exportLayoutOf, pushSnapshotOf, restoreOf, editText, layoutEditSelfCheck,
} from './layout-edit-face.js';

export const FH_LAYOUT_KEY = 'fh_layout';
export const FH_LEDGER_KEY = 'fh_ledger';
/** [R28-EO4] 锁屏隐私开关：hide / show；与会话隔离（换角色不串味）。 */
export const FH_PRIVACY_KEY = 'fh_lock_privacy';

export class FreehomeApp {
    constructor(shell, storage) {
        this.shell = shell || null;
        this.storage = storage || null;
        this._view = null;
        this._tab = 'board';
        this._layout = null;
        this._ledger = [];
        this._dropped = 0;
        this._lastProblems = [];
        /* [R28-BO14] 撤销栈 + 最近一次编辑的回执；构造期真跑一次面自检。 */
        this._snapshots = [];
        this._lastEdit = null;
        this._editSurface = layoutEditSelfCheck();
    }
    _storageUsable() {
        if (!this.storage) return { ok: false, why: 'no_storage' };
        if (typeof this.storage.get !== 'function' || typeof this.storage.set !== 'function') return { ok: false, why: 'no_api' };
        return { ok: true, why: '' };
    }
    _readRaw(key) {
        const gate = this._storageUsable();
        if (!gate.ok) return { ok: false, why: gate.why, value: undefined };
        let v;
        try { v = this.storage.get(key, undefined); }
        catch (e) { return { ok: false, why: 'read_threw', value: undefined }; }
        if (v === undefined || v === null || v === '') return { ok: true, why: 'absent', value: undefined };
        return { ok: true, why: 'present', value: v };
    }
    _writeRaw(key, value) {
        const gate = this._storageUsable();
        if (!gate.ok) return { saved: false, why: gate.why };
        try {
            /* [v3.58.0 · 计划 O5] 写回执走唯一实现：真 PhoneStorage.set 是 async，
             *   把它的返回值当同步布尔读会让 saved 恒假（见 config/write-receipt.js 头注）。 */
            return writeReceipt(this.storage, key, value);
        } catch (e) {
            return { saved: false, why: 'write_threw' };
        }
    }
    _nowMs() {
        if (this.shell && typeof this.shell.now === 'function') {
            try { const n = this.shell.now(); if (Number.isFinite(n)) return n; } catch (e) {}
        }
        return Date.now();
    }
    _log(action, detail) {
        const entry = { at: this._nowMs(), action: toStr(action), detail: toStr(detail) };
        const trimmed = trimRows([entry].concat(this._ledger), FH_LEDGER_MAX);
        this._dropped += trimmed.dropped;
        this._ledger = trimmed.rows;
        this._writeRaw(FH_LEDGER_KEY, this._ledger);
    }
    _probe() {
        const l = this._readRaw(FH_LAYOUT_KEY);
        this._layout = (l.ok && l.why === 'present' && isPlain(l.value)) ? l.value : null;
        const g = this._readRaw(FH_LEDGER_KEY);
        this._ledger = (g.ok && g.why === 'present' && Array.isArray(g.value)) ? g.value : [];
    }
    /* 收布局：先归一（护栏裁边报 dropped），再跑校验逐因报问题，收下后落盘。 */
    intakeLayout(rawText) {
        let parsed = null;
        try { parsed = JSON.parse(toStr(rawText)); } catch (e) { this._log('intake_layout', 'why=bad_json'); return { ok: false, why: 'bad_json', saved: false }; }
        const norm = normalizeLayout(parsed);
        if (!norm.layout) { this._log('intake_layout', 'why=bad_shape'); return { ok: false, why: 'bad_shape', saved: false }; }
        this._layout = norm.layout;
        this._lastProblems = layoutProblems(this._layout, {});
        const w = this._writeRaw(FH_LAYOUT_KEY, this._layout);
        this._log('intake_layout', 'pages=' + String(this._layout.pages.length) + ' problems=' + String(this._lastProblems.length) + ' saved=' + String(w.saved === true));
        return { ok: true, saved: w.saved, problems: this._lastProblems, notes: norm.notes };
    }
    audit() { this._lastProblems = this._layout ? layoutProblems(this._layout, {}) : ['bad_shape']; return this._lastProblems; }
    /* ── [R28-BO14] 编辑六出口：加 / 挪 / 删 / 整理 / dock / 导出，另加撤销一步 ── */
    /* 先拍快照再改：快照存的是**改之前**的布局，撤销才有东西可回。 */
    _snapshotBefore() {
        if (!this._layout) return 0;
        const pushed = pushSnapshotOf(this._snapshots, this._layout, this._nowMs());
        this._snapshots = pushed.stack;
        return pushed.dropped;
    }
    /* 统一收口：失败/没改动只记回执不落盘；成功才落盘并重跑校验。 */
    _applyEdit(action, result) {
        if (!result || !result.ok || result.noop) {
            this._lastEdit = {
                action: action, ok: !!(result && result.ok), noop: !!(result && result.noop),
                reason: (result && result.reason) || '', line: (result && result.line) || editText(result && result.reason),
            };
            this._log(action, 'ok=' + String(this._lastEdit.ok) + ' why=' + (this._lastEdit.reason || 'noop'));
            return result;
        }
        const snapDropped = this._snapshotBefore();
        this._layout = result.layout;
        this._lastProblems = layoutProblems(this._layout, {});
        const w = this._writeRaw(FH_LAYOUT_KEY, this._layout);
        this._lastEdit = { action: action, ok: true, noop: false, reason: '', line: result.line };
        this._log(action, 'changes=+' + String(result.changes.added.length)
            + ' ~' + String(result.changes.moved.length)
            + ' -' + String(result.changes.removed.length)
            + ' problems=' + String(this._lastProblems.length)
            + ' saved=' + String(w.saved === true)
            + (snapDropped ? (' snap_dropped=' + String(snapDropped)) : ''));
        return result;
    }
    addItem(spec) { return this._applyEdit('add_item', addItemOf(this._layout, spec, {})); }
    moveItem(id, target) { return this._applyEdit('move_item', moveItemOf(this._layout, id, target, {})); }
    removeItem(id) { return this._applyEdit('remove_item', removeItemOf(this._layout, id)); }
    compactPage(pageId) { return this._applyEdit('compact_page', compactPageOf(this._layout, pageId, {})); }
    dockSet(ids) { return this._applyEdit('dock_set', dockSetOf(this._layout, ids)); }
    exportLayout() { return exportLayoutOf(this._layout, {}); }
    undoLayout() {
        const r = restoreOf(this._snapshots);
        if (!r.ok) {
            this._lastEdit = { action: 'undo_layout', ok: false, noop: false, reason: r.reason, line: r.line };
            this._log('undo_layout', 'why=' + r.reason);
            return r;
        }
        this._snapshots = r.stack;
        this._layout = r.layout;
        this._lastProblems = this._layout ? layoutProblems(this._layout, {}) : ['bad_shape'];
        const w = this._writeRaw(FH_LAYOUT_KEY, this._layout);
        this._lastEdit = { action: 'undo_layout', ok: true, noop: false, reason: '', line: r.line };
        this._log('undo_layout', 'stack=' + String(this._snapshots.length) + ' saved=' + String(w.saved === true));
        return r;
    }
    /* ══════════ [R28-EO4] 锁屏卡：卡面 / 今日摘要 / 通知 / 隐私开关 / 解锁 / 降级 ══════════ */
    /**
     * 取数：能拿到什么就拿什么，拿不到就是 {} 或 null。
     * 为什么不去猜 storage 键：猜错会把「读不到」印成「0 条未读」或「今天什么都没有」，
     * 那是最坏的一种假卡 —— 面里对空的处置是「读不到」，不许编。
     */
    _lockInput() {
        const vp = (typeof window !== 'undefined' && window.VirtualPhone) ? window.VirtualPhone : null;
        const dev = (vp && vp.deviceState && typeof vp.deviceState === 'object') ? vp.deviceState : null;
        const settings = (dev && typeof dev.lockScreen === 'boolean') ? { lockScreen: dev.lockScreen } : {};
        return {
            facts: (vp && vp.lockFacts && typeof vp.lockFacts === 'object') ? vp.lockFacts : {},
            today: (vp && vp.todayFacts && typeof vp.todayFacts === 'object') ? vp.todayFacts : {},
            settings: settings,
            notifications: (vp && Array.isArray(vp.notifications)) ? vp.notifications : null
        };
    }
    /** 隐私开关：盘上没设过就按 hide（宁可少显示，不能把不该露的露出去）。 */
    lockPrivacy() {
        const r = this._readRaw(FH_PRIVACY_KEY);
        if (!(r.ok && r.why === 'present')) return privacyOf('hide');
        return privacyOf(r.value);
    }
    /** 改隐私开关：认不出的值回落到 hide，并把「没认出来」如实回报。 */
    setLockPrivacy(mode) {
        const p = privacyOf(mode);
        const w = this._writeRaw(FH_PRIVACY_KEY, p.mode);
        this._log('lock_privacy', p.mode + ' saved=' + String(w.saved === true));
        this.render();
        return { ok: p.ok, mode: p.mode, saved: w.saved === true, bad: p.bad, line: p.line };
    }
    /** 卡面：五块读数来自 lock 面（唯真源）。 */
    lockCard() { return cardOf(this._lockInput()); }
    /** 今日摘要：全 0 / 只到一部分 / 全未知 三种形状不同形。 */
    lockSummary() { return summaryOf(this._lockInput()); }
    /** 通知（已过隐私开关）：条数照旧报，内容按开关遮或不遮。 */
    lockNotifs() { return maskOf(this._lockInput(), this.lockPrivacy().mode); }
    /** 解锁：只有明确上滑算解锁；隐私开关不拦解锁（拦的是内容显示）。 */
    lockUnlock(gesture) {
        return unlockOf(Object.assign({}, this._lockInput(), {
            gesture: typeof gesture === 'string' ? gesture : '',
            privacy: this.lockPrivacy().mode
        }));
    }
    /** 降级：锁屏关掉 / 入参非法 / 一条事实都读不到 三条路都退到桌面，每条都带原因。 */
    lockDegrade() { return degradeOf(this._lockInput()); }
    readings() { return readingsOf(this._layout, null); }
    setTab(tab) { this._tab = toStr(tab) || 'board'; this.render(); }
    clearLayout() { this._layout = null; this._writeRaw(FH_LAYOUT_KEY, null); this._log('clear_layout', ''); this.render(); }
    clearLedger() { this._ledger = []; this._writeRaw(FH_LEDGER_KEY, []); this.render(); }
    onChatChanged() { this._probe(); this._dropped = 0; this._snapshots = []; this._lastEdit = null; this.render(); }
    render() {
        this._probe();
        if (!this._view) this._view = new FreehomeView(this);
        this._view.render(this._vm());
    }
    _vm() {
        /* [R28-EO4] 锁屏卡的五件读数：一次取数、五处分发，视图不自己判。
         *   一律走公开出口（不在 _vm 里直接拉面函数）：否则那几个出口就成了只有定义、没有人调的死方法。 */
        const lock = {
            card: this.lockCard(),
            summary: this.lockSummary(),
            notifs: this.lockNotifs(),
            privacy: this.lockPrivacy(),
            degrade: this.lockDegrade()
        };
        return { tab: this._tab, layout: this._layout, problems: this._lastProblems, readings: this.readings(), ledger: this._ledger, dropped: this._dropped, edit: this._lastEdit, canUndo: this._snapshots.length > 0, lock: lock };
    }
}