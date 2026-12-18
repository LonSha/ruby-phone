/* ========================================================
 * stickerdesk-app.js — [v3.50.0] 表情包册案头 · 落盘与接线
 * 三条会话键走 ^sd_ 前缀随会话隔离：sd_stickers 册 / sd_categories 分类 / sd_ledger 台账。
 * 源的 AI 识别与下载与出图一律不缝；本件零网络零图片处理。
 * ======================================================== */
'use strict';
import {
    SD_LEDGER_MAX, trimRows, parseStickerText, normalizeSticker, normalizeCategory,
    renameCategory, dissolveCategory, moveStickers, readingsOf, listOf, toStr, isPlain
} from './stickerdesk-data.js';
import { StickerdeskView } from './stickerdesk-view.js';
import {
    SD_DEFAULTS, collectOf, rowsOf, filterOf, groupOf, sliceOf, receiptOf,
    exportOf as exportSdPassOf, selfCheck as sdPassSurfaceCheck
} from './sd-face.js';
import { writeReceipt } from '../../config/write-receipt.js';

export const SD_STICKERS_KEY = 'sd_stickers';
export const SD_CATEGORIES_KEY = 'sd_categories';
export const SD_LEDGER_KEY = 'sd_ledger';

export class StickerdeskApp {
    constructor(shell, storage) {
        this.shell = shell || null;
        this.storage = storage || null;
        this._view = null;
        /* [R30 · 第 12 组] 宿主页签体落点（被并发到 widget 后由宿主传入）。 */
        this._mountTarget = null;
        this._tab = 'board';
        this._stickers = [];
        this._categories = [];
        this._ledger = [];
        this._dropped = 0;
        this._lastIntake = null;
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
        const trimmed = trimRows([entry].concat(this._ledger), SD_LEDGER_MAX);
        this._dropped += trimmed.dropped;
        this._ledger = trimmed.rows;
        this._writeRaw(SD_LEDGER_KEY, this._ledger);
    }
    _probe() {
        const s = this._readRaw(SD_STICKERS_KEY);
        this._stickers = (s.ok && s.why === 'present' && Array.isArray(s.value)) ? s.value : [];
        const c = this._readRaw(SD_CATEGORIES_KEY);
        this._categories = (c.ok && c.why === 'present' && Array.isArray(c.value)) ? c.value : [];
        const g = this._readRaw(SD_LEDGER_KEY);
        this._ledger = (g.ok && g.why === 'present' && Array.isArray(g.value)) ? g.value : [];
    }
    /* 收文本：宽泛格式整段解析 → 与既有册 URL 幂等去重 → 追加落盘。 */
    intakeText(rawText) {
        const existing = this._stickers.map(function (s) { return s && s.url; });
        const r = parseStickerText(rawText, existing);
        const added = r.stickers.map(function (item, i) {
            const n = normalizeSticker({ id: 'sd_st_' + String(Date.now()) + '_' + String(i), name: item.name, url: item.url, categoryId: '' }, i);
            return n.sticker;
        }).filter(Boolean);
        this._stickers = this._stickers.concat(added);
        const w = this._writeRaw(SD_STICKERS_KEY, this._stickers);
        this._lastIntake = { added: added.length, rejected: r.rejected, notes: r.notes };
        this._log('intake_text', 'added=' + String(added.length) + ' rejected=' + String(r.rejected.length) + ' saved=' + String(w.saved === true));
        return { ok: true, saved: w.saved, added: added.length, rejected: r.rejected, notes: r.notes };
    }
    intakeCategories(rawText) {
        let parsed = null;
        try { parsed = JSON.parse(toStr(rawText)); } catch (e) { return { ok: false, why: 'bad_json', saved: false }; }
        const arr = Array.isArray(parsed) ? parsed : ((isPlain(parsed) && Array.isArray(parsed.categories)) ? parsed.categories : null);
        if (!arr) return { ok: false, why: 'bad_shape', saved: false };
        this._categories = arr.map(normalizeCategory);
        const w = this._writeRaw(SD_CATEGORIES_KEY, this._categories);
        this._log('intake_categories', 'n=' + String(this._categories.length) + ' saved=' + String(w.saved === true));
        return { ok: true, saved: w.saved, categories: this._categories.length };
    }
    doRename(categoryId, newName) {
        const r = renameCategory(this._categories, categoryId, newName);
        if (!r.ok) { this._log('rename', 'why=' + r.why); return r; }
        this._categories = this._categories.map(function (c) { return c && c.id === categoryId ? Object.assign({}, c, { name: r.name }) : c; });
        this._writeRaw(SD_CATEGORIES_KEY, this._categories);
        this._log('rename', 'cat=' + categoryId);
        return { ok: true, why: '' };
    }
    doDissolve(categoryId) {
        const r = dissolveCategory(this._categories, this._stickers, categoryId);
        if (!r.ok) { this._log('dissolve', 'why=' + r.why + ' holding=' + String(r.holding || 0)); return r; }
        this._categories = this._categories.filter(function (c) { return c && c.id !== categoryId; });
        this._writeRaw(SD_CATEGORIES_KEY, this._categories);
        this._log('dissolve', 'cat=' + categoryId);
        return { ok: true, why: '' };
    }
    doMove(ids, targetCategoryId) {
        const r = moveStickers(this._stickers, ids, targetCategoryId, this._categories);
        if (!r.ok) { this._log('move', 'why=' + r.why); return r; }
        this._stickers = r.stickers;
        this._writeRaw(SD_STICKERS_KEY, this._stickers);
        this._log('move', 'moved=' + String(r.moved));
        return { ok: true, why: '', moved: r.moved };
    }
    readings() { return readingsOf(this._stickers, this._categories); }
    setTab(tab) { this._tab = toStr(tab) || 'board'; this.render(); }
    clearAll() { this._stickers = []; this._writeRaw(SD_STICKERS_KEY, []); this._categories = []; this._writeRaw(SD_CATEGORIES_KEY, []); this._log('clear_all', ''); this.render(); }
    clearLedger() { this._ledger = []; this._writeRaw(SD_LEDGER_KEY, []); this.render(); }
    onChatChanged() { this._probe(); this._dropped = 0; this.render(); }
    render(container) {
        /* [R30 · 第 12 组] 收可选宿主容器：宿主把页签体节点传进来（不传时与合并前逐字一致）。 */
        if (container) this._mountTarget = container;
        this._probe();
        if (!this._view) this._view = new StickerdeskView(this);
        this._view.render(this._vm(), this._mountTarget || undefined);
    }
    _vm() {
        return { tab: this._tab, stickers: this._stickers, categories: this._categories, lastIntake: this._lastIntake, readings: this.readings(), ledger: this._ledger, dropped: this._dropped };
    }
    /* ========== [R29-SD1] 表情包册 · 第二遍面（分类收/改名/解散/移动） ==========
     * 四条曾零调用的公开方法今天真读：intakeCategories / doRename / doDissolve / doMove。
     * 探针全部跑在用完即弃的临时案头（stub storage）上，真册与真分类一字不动。 */
    sdPassProbes() {
        const p = { intake: null, rename: null, dissolve: null, move: null };
        const mk = () => new StickerdeskApp(null, { get: () => null, set: () => true });
        const twoCats = JSON.stringify([{ id: 'c1', name: '战斗' }, { id: 'c2', name: '日常' }]);
        try {
            const problems = [];
            const t = mk();
            const bad = t.intakeCategories('{oops');
            if (bad.ok !== false || bad.why !== 'bad_json') problems.push('坏 JSON 没按 bad_json 拒');
            const shape = t.intakeCategories('{"foo":1}');
            if (shape.ok !== false || shape.why !== 'bad_shape') problems.push('形状不对没按 bad_shape 拒');
            const good = t.intakeCategories(twoCats);
            if (good.ok !== true) problems.push('两条分类没收下');
            if (Number(good.categories) !== 2) problems.push('分类计数不是 2');
            if (good.saved !== true) problems.push('收分类的回执没写下去');
            p.intake = { problems, checked: 4, categories: Number(good.categories) || 0, saved: good.saved === true ? 1 : 0 };
        } catch (_e) { p.intake = null; }
        try {
            const problems = [];
            const t = mk();
            t.intakeCategories(twoCats);
            const r1 = t.doRename('c1', '战斗改');
            if (r1.ok !== true) problems.push('在册分类改名被拒了');
            const dup = t.doRename('c1', '日常');
            if (dup.ok !== false || dup.why !== 'category_exists') problems.push('重名改名字没按 category_exists 拒');
            const unk = t.doRename('nope', '随便');
            if (unk.ok !== false || unk.why !== 'unknown_category') problems.push('不在册分类改名字没按 unknown_category 拒');
            const nameless = t.doRename('c1', '   ');
            if (nameless.ok !== false || nameless.why !== 'bad_name') problems.push('空名没按 bad_name 拒');
            p.rename = { problems, checked: 4, renamed: r1.ok === true ? 1 : 0 };
        } catch (_e) { p.rename = null; }
        try {
            const problems = [];
            const t = mk();
            t.intakeCategories(twoCats);
            const st = normalizeSticker({ id: 's1', name: '猫', url: 'https://example.com/a.png', categoryId: 'c2' }, 0).sticker;
            t._stickers = st ? [st] : [];
            const hold = t.doDissolve('c2');
            if (hold.ok !== false || hold.why !== 'category_not_empty') problems.push('分类里还压着表情居然让解散');
            const good = t.doDissolve('c1');
            if (good.ok !== true) problems.push('空分类没散成');
            const unk = t.doDissolve('nope');
            if (unk.ok !== false || unk.why !== 'unknown_category') problems.push('不在册分类没按 unknown_category 拒');
            p.dissolve = { problems, checked: 3, dissolved: good.ok === true ? 1 : 0, holding: Number(hold.holding) || 0 };
        } catch (_e) { p.dissolve = null; }
        try {
            const problems = [];
            const t = mk();
            t.intakeCategories(twoCats);
            const st = normalizeSticker({ id: 's1', name: '猫', url: 'https://example.com/a.png', categoryId: '' }, 0).sticker;
            if (!st) problems.push('夹具表情没造出来');
            t._stickers = st ? [st] : [];
            const good = t.doMove(['s1'], 'c2');
            if (good.ok !== true) problems.push('移动被拒了');
            if (Number(good.moved) !== 1) problems.push('移动条数不是 1');
            const unk = t.doMove(['s1'], 'nope');
            if (unk.ok !== false || unk.why !== 'unknown_category') problems.push('移进不在册分类没被拒');
            p.move = { problems, checked: 3, moved: Number(good.moved) || 0 };
        } catch (_e) { p.move = null; }
        return p;
    }
    sdPassReadings(raw) {
        const collected = collectOf(this.sdPassProbes());
        const merged = Object.assign({}, SD_DEFAULTS, (raw && typeof raw === 'object') ? raw : {});
        const filtered = filterOf(rowsOf(collected), merged);
        const page = sliceOf(filtered.rows, merged.page, merged.size);
        return {
            collected: collected, filtered: filtered, page: page,
            query: filtered.query, rejected: filtered.rejected, truncated: filtered.truncated,
            groups: groupOf(filtered.rows),
            receipt: receiptOf(collected),
            readings: this.readings(),
            recent: this.sdPassRecent()
        };
    }
    /** 最近几笔台账（只读，给卡片列一行「最近动作」）。 */
    sdPassRecent() {
        try {
            return (Array.isArray(this._ledger) ? this._ledger : []).slice(-5).reverse().map(entry => ({
                action: String((entry && entry.action) || ''),
                detail: String((entry && entry.detail) || '')
            }));
        } catch (_e) { return []; }
    }
    exportSdPass(raw) {
        try { return exportSdPassOf(collectOf(this.sdPassProbes()), raw || {}); }
        catch (_e) { return { ok: false, text: '', json: null }; }
    }
    sdPassStanding() {
        try {
            const r = sdPassSurfaceCheck();
            return { ok: r.problems.length === 0, problems: r.problems, checks: r.checks };
        } catch (_e) { return { ok: false, problems: ['thrown'], checks: 0 }; }
    }
    /* --- 写口：四个按钮，失败如实回报 --- */
    sdPassIntakeCategories(text) {
        try {
            const res = this.intakeCategories(String(text || ''));
            return { ok: Boolean(res && res.ok === true), why: String((res && res.why) || ''), categories: Number(res && res.categories) || 0 };
        } catch (_e) { return { ok: false, why: 'thrown', categories: 0 }; }
    }
    sdPassRename(categoryId, newName) {
        try {
            const res = this.doRename(String(categoryId || ''), String(newName || ''));
            return { ok: Boolean(res && res.ok === true), why: String((res && res.why) || '') };
        } catch (_e) { return { ok: false, why: 'thrown' }; }
    }
    sdPassDissolve(categoryId) {
        try {
            const res = this.doDissolve(String(categoryId || ''));
            return { ok: Boolean(res && res.ok === true), why: String((res && res.why) || ''), holding: Number(res && res.holding) || 0 };
        } catch (_e) { return { ok: false, why: 'thrown', holding: 0 }; }
    }
    sdPassMove(idsText, targetCategoryId) {
        try {
            const ids = String(idsText || '').split(/[\s,，]+/).map(s => s.trim()).filter(Boolean);
            const res = this.doMove(ids, String(targetCategoryId || ''));
            return { ok: Boolean(res && res.ok === true), why: String((res && res.why) || ''), moved: Number(res && res.moved) || 0 };
        } catch (_e) { return { ok: false, why: 'thrown', moved: 0 }; }
    }
}
