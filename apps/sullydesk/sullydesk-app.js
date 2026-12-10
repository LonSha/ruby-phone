/* ========================================================
 * sullydesk-app.js — [v3.53.0] SullyOS 治理案头 · 落盘与接线
 * 两条会话键走 ^sd2_ 前缀随会话隔离：sd2_audit 最近审计读数 / sd2_ledger 台账。
 * 源们的 React 组件与宿主存储胶水不缝；本件零依赖零 confirm。
 * ======================================================== */
'use strict';
import {
    SD2_LEDGER_MAX, auditExport, scanSecrets, maskValue, sortGrouped, filterByGroup, buildChips,
    fingerprintOf, refKey, dedupeReferences, trimRows, listOf, toStr, isPlain
} from './sullydesk-data.js';
import { SullydeskView } from './sullydesk-view.js';
import { writeReceipt } from '../../config/write-receipt.js';
/* [R28-BO10] 治理工单面：发现之后怎么办。六件事全在纯面里，本件只持账并转手。 */
import {
    createTicketState, normalizeTicketState, openTicket, replyTicket, closeTicket,
    setPriority, templatesOf, applyTemplate, statisticsOf, ticketLine, ticketSelfCheck
} from './ticket-desk-face.js';

export const SD2_AUDIT_KEY = 'sd2_audit';
export const SD2_LEDGER_KEY = 'sd2_ledger';

export class SullydeskApp {
    constructor(shell, storage) {
        this.shell = shell || null;
        this.storage = storage || null;
        this._view = null;
        this._tab = 'guard';
        this._lastAudit = null;
        this._items = [];
        this._groups = [];
        this._filterId = 'all';
        this._ledger = [];
        this._dropped = 0;
        this._auditRead = null;   /* [R27-O10] 上一次审计读数到底读没读到（三种处境三种话） */
        /* 本会话刚算出的结果：写盘是异步的，render() 里的 _probe() 回读不到，
         *   只靠 _lastAudit 的话，刚审完的结果会被立刻抹掉（探针首跑就是这个 FAIL）。 */
        this._freshAudit = null;
        this._badJson = false;   /* 刚贴错 JSON：页面必须有话，不能让按钮看起来是坏的 */
        /* 贴进来的原文：view 每次 render 都重写 innerHTML，不记原文的话
         *   「先审一次、再用『预期含密钥』重审」就要重新贴一遍（探针抓到的）。 */
        this._rawText = '';
        /* [R28-BO10] 工单账：构造期先跑自检；账在实例内存里，宿主可用 ticketAttach 灌入。 */
        this._ticketSurface = ticketSelfCheck();
        this._tickets = createTicketState();
        this._ticketSelected = '';
    }
    _readRaw(key) {
        if (!this.storage || typeof this.storage.get !== 'function') return { ok: false, why: 'no_api', value: undefined };
        let v;
        try { v = this.storage.get(key, undefined); }
        catch (e) { return { ok: false, why: 'read_threw', value: undefined }; }
        if (v === undefined || v === null || v === '') return { ok: true, why: 'absent', value: undefined };
        return { ok: true, why: 'present', value: v };
    }
    _writeRaw(key, value) {
        if (!this.storage || typeof this.storage.set !== 'function') return { saved: false, why: 'no_api' };
        try {
            /* [v3.58.0 · 计划 O5] 写回执走唯一实现：真 PhoneStorage.set 是 async，
             *   把它的返回值当同步布尔读会让 saved 恒假（见 config/write-receipt.js 头注）。 */
            return writeReceipt(this.storage, key, value);
        } catch (e) {
            return { saved: false, why: 'write_threw' };
        }
    }
    _log(action, detail) {
        const entry = { at: Date.now(), action: toStr(action), detail: toStr(detail) };
        const trimmed = trimRows([entry].concat(this._ledger), SD2_LEDGER_MAX);
        this._dropped += trimmed.dropped;
        this._ledger = trimmed.rows;
        this._writeRaw(SD2_LEDGER_KEY, this._ledger);
    }
    _probe() {
        const a = this._readRaw(SD2_AUDIT_KEY);
        this._lastAudit = (a.ok && a.why === 'present' && isPlain(a.value)) ? a.value : null;
        /* [R27-O10] 把「读没读到」原样留给视图：no_api / read_threw / absent / 脏值
         *   是四种处境，旧版全压成 lastAudit=null，用户看到的是同一种沉默。 */
        this._auditRead = (a.ok && a.why === 'present' && !isPlain(a.value)) ? { ok: false, why: 'present_bad' } : { ok: a.ok, why: a.why };
        const g = this._readRaw(SD2_LEDGER_KEY);
        this._ledger = (g.ok && g.why === 'present' && Array.isArray(g.value)) ? g.value : [];
    }
    /* 审计贴回的导出 JSON（源 auditExport + confirm 的案头化：只报不弹）。 */
    auditExportText(rawText, expectSecrets) {
        this._rawText = toStr(rawText);
        let parsed = null;
        try { parsed = JSON.parse(toStr(rawText)); }
        catch (e) {
            /* 贴错 JSON 旧版直接 return —— 视图把返回值丢掉，于是点了没反应、什么都没有变。 */
            this._badJson = true;
            /* 这一次没有结果：别让上一次的结果冒充这一次的。 */
            this._freshAudit = null;
            this._log('audit', 'bad_json：贴进来的不是 JSON');
            return { ok: false, why: 'bad_json' };
        }
        this._badJson = false;
        const r = auditExport(parsed, { expectSecrets: expectSecrets === true });
        this._lastAudit = r;
        this._freshAudit = r;
        const w = this._writeRaw(SD2_AUDIT_KEY, r);
        this._log('audit', 'level=' + r.level + ' hits=' + String(r.hits.length) + ' saved=' + String(w.saved === true));
        return { ok: true, saved: w.saved, level: r.level, message: r.message, hits: r.hits };
    }
    /* 分组过滤读数。 */
    setRoster(items, groups) {
        this._items = listOf(items);
        this._groups = listOf(groups);
    }
    filterBy(filterId) { this._filterId = toStr(filterId) || 'all'; return filterByGroup(this._items, this._groups, this._filterId); }
    chips() { return buildChips(this._items, this._groups); }
    /* 指纹读数。 */
    fingerprint(text) { return fingerprintOf(text); }
    setTab(tab) { this._tab = toStr(tab) || 'guard'; this.render(); }
    /* ---------- [R28-BO10] 治理工单：只转手，判定全在纯面 ---------- */
    /** 工单总账（页面 / 宿主共用）。 */
    ticketOverview() {
        const state = normalizeTicketState(this._tickets);
        return {
            ok: true,
            line: ticketLine(state),
            stats: statisticsOf(state, this._ticketNow()),
            templates: templatesOf(),
            tickets: state.tickets.map(function (t) {
                return {
                    id: t.id, title: t.title, priority: t.priority, status: t.status,
                    body: t.body, replies: t.replies.length, createdAt: t.createdAt
                };
            }),
            selected: this._ticketSelected,
            surfaceOk: !!(this._ticketSurface && this._ticketSurface.ok)
        };
    }
    /** 当前时刻（工单统计要用；宿主可覆盖，纯面自己不取钟）。 */
    _ticketNow() {
        return (typeof this._clockNow === 'function') ? this._clockNow() : null;
    }
    /** 开单。 */
    openTicket(spec) {
        const res = openTicket(this._tickets, spec);
        if (res.ok) { this._tickets = res.state; this._ticketSelected = res.id; }
        return res;
    }
    /** 回复。 */
    replyTicket(id, text, at, by) {
        const res = replyTicket(this._tickets, id, text, at, by);
        if (res.ok) this._tickets = res.state;
        return res;
    }
    /** 关闭。 */
    closeTicket(id, reason, at) {
        const res = closeTicket(this._tickets, id, reason, at);
        if (res.ok) this._tickets = res.state;
        return res;
    }
    /** 改优先级。 */
    setTicketPriority(id, priority, at) {
        const res = setPriority(this._tickets, id, priority, at);
        if (res.ok) this._tickets = res.state;
        return res;
    }
    /** 套模板。 */
    applyTicketTemplate(id, templateId, at) {
        const res = applyTemplate(this._tickets, id, templateId, at);
        if (res.ok) this._tickets = res.state;
        return res;
    }
    /** 选中一张单（模板与回复的对象）。 */
    selectTicket(id) { this._ticketSelected = toStr(id); return this._ticketSelected; }
    /** 宿主灌回一份账（读档 / 换设备）。 */
    ticketAttach(raw) {
        const next = normalizeTicketState(raw);
        this._tickets = next;
        return { ok: true, state: next, line: ticketLine(next) };
    }
    clearLedger() { this._ledger = []; this._writeRaw(SD2_LEDGER_KEY, []); this.render(); }
    onChatChanged() {
        this._badJson = false;
        this._freshAudit = null;   /* 上一个会话刚算的结果不许留到这一段 */
        this._rawText = '';        /* 上一段贴的导出也不能留在这一段 */
        this._probe();
        this._dropped = 0;
        this.render();
    }
    render() {
        this._probe();
        if (!this._view) this._view = new SullydeskView(this);
        this._view.render(this._vm());
    }
    _vm() {
        return {
            tab: this._tab, lastAudit: this._freshAudit || this._lastAudit,
            freshAudit: this._freshAudit !== null, rawText: this._rawText,
            items: this._items, groups: this._groups,
            filterId: this._filterId, chips: this.chips(), ledger: this._ledger, dropped: this._dropped,
            /* [R27-O10] 三格读数：有没有读回、刚贴错过没有、台账上限是多少。 */
            auditRead: this._auditRead, badJson: this._badJson === true, ledgerMax: SD2_LEDGER_MAX
        };
    }
}