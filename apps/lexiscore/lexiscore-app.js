/* ========================================================
 * lexiscore-app.js — [v3.50.0] 词法评分案头 · 落盘与接线
 * 三条会话键走 ^ls_ 前缀随会话隔离：ls_entries 词条库 / ls_ledger 台账 / ls_progress 进度。
 * 源把词条挂 chat.vectorMemory（宿主聊天对象），换角色后旧词条原样留着。
 * 源的嵌入 API 与上下文注入不缝 —— 词条由用户贴回，查询文本本件手输。
 * ======================================================== */
'use strict';
import {
    LS_LEDGER_MAX, trimRows, selectEntries, tokenize, normalizeEntry,
    listOf, toStr, isPlain, numOrNull
} from './lexiscore-data.js';
import { LexiscoreView } from './lexiscore-view.js';
import { writeReceipt } from '../../config/write-receipt.js';
/* [R28-BO13] 进度面（命中痕迹 / 体检 / 趋势 / 目标 / 回看 / 导出）：`progress-face.js`。 */
import {
    createProgressState, markHitOf, progressOf, trendOf, goalOf, setGoalOf,
    reviewOf, exportTextOf, serializeProgress, parseProgress, progressSelfCheck,
} from './progress-face.js';
export const LS_ENTRIES_KEY = 'ls_entries';
export const LS_LEDGER_KEY = 'ls_ledger';
export const LS_PROGRESS_KEY = 'ls_progress';

export class LexiscoreApp {
    constructor(shell, storage) {
        this.shell = shell || null;
        this.storage = storage || null;
        this._view = null;
        this._tab = 'board';
        this._entries = [];
        this._ledger = [];
        this._dropped = 0;
        this._lastQuery = null;
        /* [R28-BO13] 进度：命中痕迹 + 趋势 + 目标。构造期真跑一次自检（自检挂了等于面没接上）。 */
        this._progress = createProgressState();
        this._progressBad = false;
        this._progressSurface = progressSelfCheck();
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
        const trimmed = trimRows([entry].concat(this._ledger), LS_LEDGER_MAX);
        this._dropped += trimmed.dropped;
        this._ledger = trimmed.rows;
        this._writeRaw(LS_LEDGER_KEY, this._ledger);
    }
    _probe() {
        const e = this._readRaw(LS_ENTRIES_KEY);
        this._entries = (e.ok && e.why === 'present' && Array.isArray(e.value)) ? e.value : [];
        const g = this._readRaw(LS_LEDGER_KEY);
        this._ledger = (g.ok && g.why === 'present' && Array.isArray(g.value)) ? g.value : [];
        /* [R28-BO13] 进度档：**坏档与空档分面** —— 读不成形时把 `_progressBad` 立起来，
         *   视图要如实说「这份读不出来」，不许当成「你没查过」。读不到（无 storage）
         *   时保留内存里那一份，不误判成坏档。 */
        const p = this._readRaw(LS_PROGRESS_KEY);
        if (p.ok && p.why === 'present') {
            const parsed = parseProgress(p.value);
            this._progress = parsed.state;
            this._progressBad = parsed.bad === true;
        }
    }
    intakeEntries(rawText) {
        let parsed = null;
        try { parsed = JSON.parse(toStr(rawText)); } catch (e2) { this._log('intake_entries', 'why=bad_json'); return { ok: false, why: 'bad_json', saved: false }; }
        const arr = Array.isArray(parsed) ? parsed : ((isPlain(parsed) && Array.isArray(parsed.entries)) ? parsed.entries : null);
        if (!arr) { this._log('intake_entries', 'why=bad_shape'); return { ok: false, why: 'bad_shape', saved: false }; }
        const norm = arr.map(normalizeEntry).filter(function (x) { return x.entry; });
        const existing = {};
        for (const e of this._entries) existing[e.id] = true;
        const fresh = norm.filter(function (x) { return !existing[x.entry.id]; });
        this._entries = this._entries.concat(fresh.map(function (x) { return x.entry; }));
        const w = this._writeRaw(LS_ENTRIES_KEY, this._entries);
        this._log('intake_entries', 'added=' + String(fresh.length) + ' total=' + String(this._entries.length) + ' saved=' + String(w.saved === true));
        return { ok: true, saved: w.saved, added: fresh.length, total: this._entries.length };
    }
    /* 查询：词法兜底选取，只报不写。 */
    query(queryText, opts) {
        const rows = selectEntries(this._entries, queryText, opts || {});
        /* [R27-O13] 留一份命中（含分数）给视图 —— 修前这里只存 tokens/hits，
         *   `selectEntries` 算出的分数被直接丢掉，用户永远看不到「为什么这几条排前面」。
         *   只留内存、不落盘（查询是瞬时读数，不是存档）。 */
        this._lastQuery = {
            text: toStr(queryText),
            tokens: tokenize(queryText).length,
            hits: rows.length,
            rows: rows.slice(0, 12),
        };
        this._log('query', 'tokens=' + String(this._lastQuery.tokens) + ' hits=' + String(rows.length));
        /* [R28-BO13] 留一道进度痕迹：命中只记**过线**的行（置顶进榜不算命中）。 */
        this._recordProgress(queryText, rows);
        return { ok: true, rows: rows };
    }
    /* 进度：把一次查询折成趋势里的一行 + 命中痕迹（空查询不记）。 */
    _recordProgress(queryText, rows) {
        const r = markHitOf(this._progress, {
            text: toStr(queryText),
            tokens: tokenize(queryText).length,
            rows: rows,
            at: this._nowMs(),
        });
        if (!r.recorded) return r;
        this._progress = r.state;
        this._writeProgress();
        return r;
    }
    _writeProgress() {
        return this._writeRaw(LS_PROGRESS_KEY, serializeProgress(this._progress));
    }
    readings() {
        return {
            entries: this._entries.length,
            ledger: this._ledger.length,
            dropped: this._dropped,
            /* [R28-BO13] 进度读数（视图首行与体检卡都用这一份）。 */
            hits: Object.keys(this._progress.hits).length,
            trend: this._progress.trend.length,
            progressDropped: this._progress.dropped,
            surfaceOk: !!(this._progressSurface && this._progressSurface.ok),
        };
    }
    /* ── [R28-BO13] 进度六出口：体检 / 趋势 / 目标 / 设目标 / 回看 / 导出 ── */
    progressOverview() { return progressOf(this._progress, this._entries); }
    progressTrend() { return trendOf(this._progress); }
    progressGoal() { return goalOf(this._progress, this.progressOverview()); }
    progressSetGoal(entries) {
        const r = setGoalOf(this._progress, { entries: entries });
        if (!r.ok) return r;
        this._progress = r.state;
        this._writeProgress();
        return r;
    }
    progressReview(index) { return reviewOf(this._progress, index); }
    progressExport() { return exportTextOf(this._progress, this._entries); }
    setTab(tab) { this._tab = toStr(tab) || 'board'; this.render(); }
    clearEntries() { this._entries = []; this._writeRaw(LS_ENTRIES_KEY, []); this._log('clear_entries', ''); this.render(); }
    clearLedger() { this._ledger = []; this._writeRaw(LS_LEDGER_KEY, []); this.render(); }
    onChatChanged() { this._probe(); this._dropped = 0; this._lastQuery = null; this.render(); }
    render() {
        this._probe();
        if (!this._view) this._view = new LexiscoreView(this);
        this._view.render(this._vm(), this._hostContainer || null);
    }
    /* [R30 · 合并第 5 组] 宿主页签体挂载入口：先记下容器再走原 render()（memory 的页签体传进来时
     *   画在那里）；不传容器时与合并前逐字一致（旧入口、旧测试照旧）。 */
    renderInto(container) {
        this._hostContainer = container || null;
        this.render();
    }
    _vm() {
        return { tab: this._tab, entries: this._entries, lastQuery: this._lastQuery, readings: this.readings(), ledger: this._ledger, dropped: this._dropped, progressBad: this._progressBad };
    }
}