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
/* [R28-BO14] 单件编辑面（加 / 挪 / 删 / 整理 / dock / 导出与撤销）：`layout-edit-face.js`。 */
import {
    addItemOf, moveItemOf, removeItemOf, compactPageOf, dockSetOf,
    exportLayoutOf, pushSnapshotOf, restoreOf, editText, layoutEditSelfCheck,
} from './layout-edit-face.js';

export const FH_LAYOUT_KEY = 'fh_layout';
export const FH_LEDGER_KEY = 'fh_ledger';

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
        return { tab: this._tab, layout: this._layout, problems: this._lastProblems, readings: this.readings(), ledger: this._ledger, dropped: this._dropped, edit: this._lastEdit, canUndo: this._snapshots.length > 0 };
    }
}