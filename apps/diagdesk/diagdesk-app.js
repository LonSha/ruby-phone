/* ========================================================
 * diagdesk-app.js — [v3.47.0] 诊断案头 · 落盘与接线
 *
 * 数据层：diagdesk-data.js（纯函数内核）  视图层：diagdesk-view.js
 *
 * ── 三层分工（与第 3 层各件同规格）──────────────────────
 *   ① 取数（probe）：每次 render / 换会话 / 外部改动后都重取，不持跨轮副本；
 *   ② 纯函数（数据层）：版本面 / 六态计数 / 增量面 / 流水线面 / 栏位体检 /
 *      迁移计划 / 判定 / 摘要文本 —— 都不碰存储；
 *   ③ 落盘（PhoneStorage）：三条会话键，全走 diagdesk_ 前缀。
 *
 * ── 三条会话键 ──────────────────────────────────────────
 *   · diagdesk_archive —— 贴回的存档原文 + 收下时刻；
 *   · diagdesk_draft   —— 摘要草稿（目标 / 追加要求）；
 *   · diagdesk_ledger  —— 动作台账（每一次收档 / 放下 / 出文本的回执）。
 *   ★ 为什么三条分开：源把「存档本体」「诊断上下文」「迁移进度」全挂在
 *     宿主的大对象上 —— 换角色后三类一起串味。本件三类各自一条键。
 *
 * ── 本件与源的根本分别（**裁定不等于动手**）────────────
 *   本件**不挂错误对象、不改存档、不写宿主任何字段**：
 *   不往 Error 实例上挂旁路、不从堆栈里抠定位、不替上游编失败原因、
 *   不就地改存档、不改写宿主的任何键。它只回答一件事：
 *   「这份存档照上游的规矩读下来，会发生什么」。
 *
 * ── 不缝的那五块（源的整套动作，本件一律不接）──────────
 *   ① 源用 WeakMap 把步骤名挂在 Error 实例上 —— 本件只读回执字段；
 *   ② 源解析 stack 取文件 / 行 / 列 —— 本件只把已写明的定位原样列出；
 *   ③ 源按错误名硬编几行中文原因 —— 本件只报名字与码，不编原因；
 *   ④ 源就地改存档（迁移函数直接写对象）—— 本件只产计划；
 *   ⑤ 源写宿主的各类键 —— 本件只写自己那三条。
 *
 * ── 静默失效形态（本件守的，都不报错、不崩溃，只是结果不对）──
 *   · storage 取数抛异常 **不许**读成「就是没记过」（_readRaw 分两种回报）；
 *   · 存档读不出来 **不许**读成「空存档」（四态面分开判）；
 *   · 版本栏缺字段 **不许**替它读成 1（另立一格）；
 *   · 状态认不出来 **不许**当还没发生；
 *   · 缺栏位 **不许**读成 0；
 *   · 原文超上限 **不许**静默截（只报）；
 *   · 台账挤掉旧记录 **不许**静默（报被挤掉几条）；
 *   · 换会话后旧档与旧台账 **不许**留着（onChatChanged 三格全量重取）。
 *
 * ── 实现纪律 ──────────────────────────────────────────
 *   本件不许出现正则字面量与反斜杠、也不许出现反引号。
 * ======================================================== */
'use strict';
import {
    DD_TEXT_MAX, DD_LEDGER_MAX, DD_ROWS_MAX, DD_INTAKE_WHYS,
    DD_STATUSES, DD_STATUS_TEXT, DD_DELTAS, DD_DELTA_TEXT,
    DD_FLOW, DD_FLOW_TEXT, DD_VERSIONS, DD_VERSION_LATEST,
    DD_FIELDS, DD_MIGRATIONS, DD_ACTIONS, DD_ACTION_TEXT,
    DD_VERDICTS, DD_VERDICT_TEXT, DD_SOURCE_NOTE, DD_SOURCE_FILES,
    cleanText, charCount, isPlain, hasKey, intOf, numOf, listOf, trimRows, stampOf, typeInBook,
    versionFace, statusFace, deltaFace, pipelineFace, fieldFace, migrationPlan,
    problemsOf, verdictOf, summarize, requestText, intake
} from './diagdesk-data.js';
import { DiagdeskView } from './diagdesk-view.js';
/* [P4-15] 本机数据体检的判据在 config/storage-checkup.js（纯函数）；本件只做取数。 */
import { storageCheckup } from '../../config/storage-checkup.js';
/* [P4-17] 离线演示读数：标记认没认、会话建没建、演示数据是不是标准那份、真存档增减。 */
import { offlineDemoReport, offlineDemoLine } from '../../config/offline-demo-report.js';
import { parseBootFlags } from '../../config/host-adapter.js';
import { writeReceipt, collectReceipt } from '../../config/write-receipt.js';
/* [R28-EO10] 权限中心：面是纯函数（六出口 + 自检），本件只做取数、落账与播报。 */
import {
    PC_RESOURCES, summaryOf, adjustableOf, impactOf, effectOf, receiptOf, auditOf
} from './permission-centre-face.js';
import { toStr } from '../../config/text-face.js';
export const DD_ARCHIVE_KEY = 'diagdesk_archive';
export const DD_DRAFT_KEY = 'diagdesk_draft';
export const DD_LEDGER_KEY = 'diagdesk_ledger';
/* [R28-EO10] 权限中心的两条键：撤销集合 / 改动回执。
 *   为什么另立两条而不是塞进 diagdesk_ledger：动作台账记的是「收档出单」，
 *   权限改动记的是「谁能读什么」，两类混一条键会互相挤掉。 */
export const DD_PERM_KEY = 'diagdesk_permissions';
export const DD_PERM_RECEIPTS_KEY = 'diagdesk_permission_receipts';
export const DD_PERM_RECEIPTS_MAX = 200;
/* [R28-EO10] 声明登记表：本仓按源码逐条核过的跨 App 读取点。
 *   这不是 App 自己声明的（全仓没有一个 App 声明过 permissions，config/apps.js 里
 *   102 个 App 的 permissions 字段出现 0 次），而是本包沿 storage 键的读点查出来的事实。
 *   所以它是「已有事实的登记」，不是替谁造声明 —— 表外的 App 一律按没声明办（fail-closed）。
 *   每条都带源文件与行号，可复核；核不出来的不许写进来。 */
export const PC_DECLARATIONS = Object.freeze([
    { appId: 'search', name: '搜索', resources: ['contacts'],
      cause: '全局搜索的通讯录档读 phone_call_contacts', at: 'apps/search/search-app.js:209' },
    { appId: 'memory', name: '记忆', resources: ['messages', 'album'],
      cause: '记忆的全局搜索读微信聊天与相册上传索引', at: 'apps/memory/global-search-engine.js:746' },
    { appId: 'timeweaver', name: '时间织机', resources: ['calendar'],
      cause: '时间织机收集日程承诺（calendar_commitments）', at: 'apps/timeweaver/timeweaver-collector.js:339' }
]);
/* [R28-EO10] 影响面登记表：谁在读哪一类资源。与上面同源核过；
 *   表里没有的格，面会明说「本表没登记消费者，不等于没人读」。 */
export const PC_CONSUMERS = Object.freeze([
    { appId: 'search', resource: 'contacts', where: '全局搜索的通讯录档' },
    { appId: 'memory', resource: 'messages', where: '记忆的全局搜索' },
    { appId: 'memory', resource: 'album', where: '记忆的相册索引' },
    { appId: 'timeweaver', resource: 'calendar', where: '时间织机的日程收集' }
]);
/* 四态（与数据层读数一一对应；**键面取真源**，不写标识符形）。 */
const FACE_OK = 'ok';
const FACE_EMPTY = 'empty';
const FACE_MALFORMED = 'malformed';
const FACE_ABSENT = 'absent';
const FACE_TEXT = Object.freeze({
    [FACE_OK]: '存档已收下',
    [FACE_EMPTY]: '还没收过存档',
    [FACE_MALFORMED]: '收下的东西读不懂',
    [FACE_ABSENT]: '还没建过体检'
});
const FACE_TONE = Object.freeze({
    [FACE_OK]: 'ok',
    [FACE_EMPTY]: 'warn',
    [FACE_MALFORMED]: 'err',
    [FACE_ABSENT]: 'off'
});
const DASH_UNIT = '--';
/* 收录失败因文案（键面**取数据层真源**，本件不再重列八键 —— 本仓 J7 形态）。 */
const INTAKE_WHY_TEXT = Object.freeze({
    [DD_INTAKE_WHYS[0]]: '什么都没贴',
    [DD_INTAKE_WHYS[1]]: '贴进来的原文超过本件上限（只报，不截）',
    [DD_INTAKE_WHYS[2]]: '贴进来的是空表',
    [DD_INTAKE_WHYS[3]]: '贴进来的东西不是合法 JSON',
    [DD_INTAKE_WHYS[4]]: '是一份 JSON，但不是一张表（不是对象）',
    [DD_INTAKE_WHYS[5]]: '是一张表，但里面没有本件认得的栏位',
    [DD_INTAKE_WHYS[6]]: '栏位太多，超过本件上限（只报，不截）',
    [DD_INTAKE_WHYS[7]]: '贴进来的东西嵌套太深'
});
function dash() { return DASH_UNIT; }
function meterText(v) {
    const n = numOf(v);
    return n === null ? dash() : String(n);
}
function textIn(table, key, fallback) {
    const k = toStr(key);
    const t = table[k];
    if (typeof t === 'string' && t.length) return t;
    return fallback ? fallback : (k.length ? k : dash());
}
export class DiagdeskApp {
    constructor(shell, storage) {
        this.shell = shell || null;
        this.storage = storage || null;
        this._view = null;
        this._tab = 'overview';
        this._raw = '';
        this._rawAt = 0;
        this._target = '';
        this._extra = '';
        this._ledger = [];
        this._dropped = 0;
        this._input = '';
        this._focus = '';
        this._now = 0;
        this._face = FACE_ABSENT;
        this._malformed = false;
        this._why = '';
        this._sum = null;
        this._verdict = 'cant';
        /* [R28-EO10] 权限中心：撤销集合 / 改动回执 / 读不出来记在案 / 当前探的那一格。
         *   读不出来不编数（_permFaults 逐条记键名），与「一条都没有」不同形。 */
        this._permRevoked = [];
        this._permReceipts = [];
        this._permFaults = [];
        this._permSelected = '';
        this._permProbe = null;
        this._permDeclared = false;
        this._permLoaded = false;
    }
    /* ---------- storage 三态（本仓纪律：抛异常不等于「没记过」） ---------- */
    _storageUsable() {
        if (!this.storage) return { ok: false, why: 'no_storage' };
        if (typeof this.storage.get !== 'function' || typeof this.storage.set !== 'function') {
            return { ok: false, why: 'no_api' };
        }
        return { ok: true, why: '' };
    }
    _savedOk(wrote) {
        /* [v3.58.0 · 计划 O5] 既收单键布尔（writeReceipt 的 saved），也收多键**完成范围**
         *   （collectReceipt 的返回）：多键时 saved 表示「本动作落的那几条键全落了」。 */
        const ok = (wrote && typeof wrote === 'object') ? wrote.saved === true : wrote === true;
        return { saved: ok, storage: this._storageUsable().ok };
    }
    /** 把「本动作落的那几条键」收成一份**完成范围**回执（唯一实现见 config/write-receipt.js）。
     *  ★ 只报最后一条键是本版治的形态：前一条没落下去时界面照样显示成功，
     *    下次打开就出现「正文没了、投影还在」这种两边对不上的状态。 */
    _writeScope(rows) {
        return collectReceipt(rows);
    }
    /** 读一格。三种回报：ok / absent / malformed。抛异常**不是**「没记过」。 */
    _readRaw(key) {
        const gate = this._storageUsable();
        if (!gate.ok) return { ok: false, why: gate.why, value: undefined };
        let v = null;
        try { v = this.storage.get(key, null); }
        catch (e) { return { ok: false, why: 'read_threw', value: undefined }; }
        if (v === undefined || v === null || v === '') return { ok: true, why: 'absent', value: undefined };
        return { ok: true, why: 'present', value: v };
    }
    _writeJSON(key, value) {
        const gate = this._storageUsable();
        if (!gate.ok) return false;
        try {
            /* [v3.58.0 · 计划 O5] 写回执走唯一实现：此前这里无条件 return true，
             *   写调用失败也照报成功（与 A 族方向相反的同一类错）。 */
            return writeReceipt(this.storage, key, JSON.stringify(value)).saved === true;
        } catch (e) {
            return false;
        }
    }
    _parse(key) {
        const r = this._readRaw(key);
        if (!r.ok) return { face: FACE_ABSENT, why: r.why, obj: null };
        if (r.why === 'absent') return { face: FACE_EMPTY, why: '', obj: null };
        let obj = null;
        try {
            obj = (typeof r.value === 'string') ? JSON.parse(r.value) : r.value;
        } catch (e) {
            return { face: FACE_MALFORMED, why: 'json', obj: null };
        }
        if (!obj || typeof obj !== 'object') return { face: FACE_MALFORMED, why: 'shape', obj: null };
        return { face: FACE_OK, why: '', obj };
    }
    /* ---------- 装载（单一装载路径：首次渲染与换会话都走这里） ---------- */
    _loadArchive() {
        this._raw = '';
        this._rawAt = 0;
        const st = this._parse(DD_ARCHIVE_KEY);
        if (st.face === FACE_ABSENT) return { face: FACE_ABSENT, why: st.why };
        if (st.face === FACE_EMPTY) return { face: FACE_EMPTY, why: '' };
        if (st.face === FACE_MALFORMED) return { face: FACE_MALFORMED, why: st.why };
        const o = st.obj;
        const raw = (typeof o.raw === 'string') ? o.raw : '';
        this._raw = raw;
        const at = numOf(o.at);
        this._rawAt = (at === null || at < 0) ? 0 : at;
        if (!raw.length) return { face: FACE_EMPTY, why: '' };
        if (raw.length > DD_TEXT_MAX) {
            /* 原文超上限：**只报不静默截**。 */
            return { face: FACE_MALFORMED, why: 'too_long' };
        }
        return { face: FACE_OK, why: '' };
    }
    _loadDraft() {
        this._target = '';
        this._extra = '';
        const st = this._parse(DD_DRAFT_KEY);
        if (st.face !== FACE_OK) return;
        this._target = cleanText(st.obj.target);
        this._extra = cleanText(st.obj.extra);
    }
    _loadLedger() {
        const st = this._parse(DD_LEDGER_KEY);
        if (st.face !== FACE_OK) { this._ledger = []; this._dropped = 0; return; }
        this._ledger = listOf(st.obj.ledger).slice(0, DD_LEDGER_MAX);
        const dp = numOf(st.obj.dropped);
        this._dropped = (dp !== null && dp >= 0) ? Math.trunc(dp) : 0;
    }
    _persistArchive() {
        return this._writeJSON(DD_ARCHIVE_KEY, { raw: this._raw, at: this._rawAt });
    }
    _persistDraft() {
        return this._writeJSON(DD_DRAFT_KEY, { target: this._target, extra: this._extra });
    }
    _persistLedger() {
        return this._writeJSON(DD_LEDGER_KEY, { ledger: this._ledger, dropped: this._dropped });
    }
    /* ---------- 取数（每次 render / 换会话都重取） ---------- */
    probe() {
        const ar = this._loadArchive();
        this._face = ar.face;
        this._why = ar.why || '';
        this._malformed = (ar.face === FACE_MALFORMED);
        this._loadDraft();
        this._loadLedger();
        /* [R28-EO10] 权限中心：两条键走同一条装载路径（首次渲染与换会话都走这里）。 */
        this.permLoad();
        this._recompute();
        return { face: this._face, why: this._why };
    }
    /** 投影（**唯一一处**算账：本件不产第二份体检单）。
     *  ★ 读不出来就回 null（不当作空存档），视图另立一格画。 */
    _recompute() {
        if (this._face !== FACE_OK) {
            this._sum = null;
            this._verdict = 'cant';
            return;
        }
        let obj = null;
        try { obj = JSON.parse(this._raw); }
        catch (e) { obj = null; }
        if (!isPlain(obj)) {
            this._sum = null;
            this._verdict = 'cant';
            return;
        }
        const statuses = listOf(obj.statuses);
        const detail = listOf(obj.pipeline);
        this._sum = summarize({
            archive: obj,
            statuses: statuses,
            delta: hasKey(obj, 'delta') ? obj.delta : null,
            pipeline: detail,
            now: this._now
        });
        this._verdict = this._sum.verdict;
    }
    /* ---------- 对外读数（视图只读这些） ---------- */
    faceOf() { return this._face; }
    faceText() { return FACE_TEXT[this._face] || dash(); }
    toneOf() { return FACE_TONE[this._face] || 'off'; }
    summaryOf() { return this._sum; }
    verdictOf() { return this._verdict; }
    verdictText() { return DD_VERDICT_TEXT[this._verdict] || dash(); }
    whyOf() { return this._why; }
    archiveAt() { return this._rawAt; }
    ledgers() { return this._ledger.slice(0); }
    droppedOf() { return this._dropped; }
    draftOf() { return { target: this._target, extra: this._extra }; }
    /* ---------- 动作台账 ---------- */
    _receipt(action, ok, why, extra) {
        const ex = isPlain(extra) ? extra : {};
        const n = numOf(ex.n);
        const row = {
            at: this._now, action: String(action), ok: ok === true,
            why: String(why || ''), n: (n === null) ? 0 : Math.trunc(n)
        };
        this._ledger.push(row);
        const t = trimRows(this._ledger, DD_LEDGER_MAX);
        this._ledger = t.rows;
        this._dropped += t.dropped;
        const wl = this._persistLedger();
        /* [v3.58.0 · 计划 O5] 台账那条键的落盘结果**必须回出去**：动作口的 saved 要算上它，
         *   此前台账落没落只有本函数知道，而调用方报的是字面 true。 */
        row.saved = wl === true;
        return row;
    }
    /* ---------- 动作口（只写自己的三条键） ---------- */
    /** 收下一份存档：只把原文存进自己的键，**不动宿主任何数据**。 */
    ingestArchive(text) {
        const raw = cleanText(text);
        if (!raw.length) {
            this._receipt('archive_ingest', false, 'empty_input', { n: 0 });
            return Object.assign(this._savedOk(false), { ok: false, why: 'empty_input' });
        }
        if (raw.length > DD_TEXT_MAX) {
            this._receipt('archive_ingest', false, 'too_long', { n: raw.length });
            return Object.assign(this._savedOk(false), { ok: false, why: 'too_long', chars: raw.length });
        }
        /* ★ 形状认不出来的粘贴 **不动作**：不许把台面上那份已收的存档冲掉。 */
        const r = intake(raw, DD_TEXT_MAX);
        if (!r.ok) {
            this._receipt('archive_ingest', false, r.why, { n: raw.length });
            return Object.assign(this._savedOk(false), { ok: false, why: r.why, chars: raw.length });
        }
        this._raw = raw;
        this._rawAt = this._now;
        const wArc = this._persistArchive();
        this.probe();
        const rcA = this._receipt('archive_ingest', true, '', { n: raw.length });
        /* 这一刀落两条键：存档原文 + 台账。**两条都算**。 */
        const wrA = this._writeScope([
            { key: 'archive', ok: wArc === true, why: wArc === true ? '' : 'set_false' },
            { key: 'ledger', ok: rcA.saved === true, why: rcA.saved === true ? '' : 'set_false' }
        ]);
        return Object.assign(this._savedOk(wrA), { ok: true, chars: raw.length });
    }
    /** 放下一份存档（只清自己的键；**不是**清宿主）。 */
    clearArchive() {
        const had = this._raw.length;
        this._raw = '';
        this._rawAt = 0;
        const wArcC = this._persistArchive();
        this.probe();
        const rcAC = this._receipt('archive_clear', true, '', { n: had });
        const wrAC = this._writeScope([
            { key: 'archive', ok: wArcC === true, why: wArcC === true ? '' : 'set_false' },
            { key: 'ledger', ok: rcAC.saved === true, why: rcAC.saved === true ? '' : 'set_false' }
        ]);
        return Object.assign(this._savedOk(wrAC), { ok: true, cleared: had });
    }
    /** 改摘要草稿（两格原样存，不替它补默认值）。 */
    setDraft(target, extra) {
        this._target = cleanText(target);
        this._extra = cleanText(extra);
        const wrote = this._persistDraft();
        this._receipt('draft_set', wrote, wrote ? '' : 'write_failed', { n: this._extra.length });
        return Object.assign(this._savedOk(wrote), { ok: wrote });
    }
    /** 出一份摘要文本（**本件唯一的产物**：只产文本，不动存档）。 */
    requestNow(extra) {
        if (this._face !== FACE_OK || !this._sum) {
            this._receipt('text_request', false, 'no_archive', { n: 0 });
            return Object.assign(this._savedOk(false), {
                ok: false, why: 'no_archive', text: '', chars: 0, over: false, overWhy: ''
            });
        }
        const ex = (typeof extra === 'string') ? extra : this._extra;
        const out = requestText(this._sum, ex);
        this._receipt('text_request', true, '', { n: out.chars });
        return Object.assign(this._savedOk(true), {
            ok: true, text: out.text, chars: out.chars, over: out.over, overWhy: out.overWhy
        });
    }
    /** 清台账：**只清自己那条键**，存档与草稿不许跟着没。 */
    clearLedger() {
        const had = this._ledger.length + this._dropped;
        this._ledger = [];
        this._dropped = 0;
        const wLed = this._persistLedger();
        const rcL = this._receipt('ledger_clear', true, '', { n: had });
        /* 清台账这一刀也落两条：清掉后的台账 + 之后补记的那一笔。 */
        const wrL = this._writeScope([
            { key: 'ledger', ok: wLed === true, why: wLed === true ? '' : 'set_false' },
            { key: 'ledger_tail', ok: rcL.saved === true, why: rcL.saved === true ? '' : 'set_false' }
        ]);
        return Object.assign(this._savedOk(wrL), { ok: true, cleared: had, archiveKept: this._raw.length });
    }
    /* ---------- 渲染与换会话 ---------- */
    /**
     * [P4-15] 本机数据体检读数。
     *   键清单取 storage.enumerateKeys()（唯一真源：会话层 / 全局层两层，带 readable 与 why）；
     *   逐键大小由**本方法**测量（判据层 config/storage-checkup.js 不读存储）。
     *   读不出值 ⇒ 返回 null（判据层记进 unsized），**不填 0**：0 字与「读不出」是两件事。
     */
    /* [P4-17] 离线演示：这台机现在到底是不是在演示。
     *   为什么放这儿：诊断台本来就是「这台机现在是什么状态」的地方，而离线演示最容易出的错
     *   不是「跑不起来」，是「跑起来了但没人说，用户把演示数据当成自己的存档」。
     *   ★ 只读：不建会话、不改标记、不写任何键（会话在启动那一轮已建好，这里只读它）。 */
    demoCheckup() {
        let flags = { offline: false };
        try {
            const loc = (typeof location !== 'undefined') ? location : null;
            flags = parseBootFlags(String((loc && loc.search) || '') + String((loc && loc.hash) || ''));
        } catch (_e) { flags = { offline: false }; }
        let demo = null;
        try {
            demo = (typeof window !== 'undefined' && window.VirtualPhone && window.VirtualPhone._offlineDemo)
                ? window.VirtualPhone._offlineDemo : null;
        } catch (_e) { demo = null; }
        let keys = { readable: false, chat: [], global: [], why: '存储层没有枚举口' };
        try {
            if (this.storage && typeof this.storage.enumerateKeys === 'function') keys = this.storage.enumerateKeys();
        } catch (_e) {
            keys = { readable: false, chat: [], global: [], why: '枚举报错：' + String((_e && _e.message) || _e) };
        }
        /* 一行总述也走判据模块的唯一实现（视图不自己拼这句话，否则同一句话两份口径）。 */
        const report = offlineDemoReport({ flags: flags, demo: demo, realKeys: keys });
        return Object.assign({}, report, { line: offlineDemoLine(report) });
    }
    storeCheckup() {
        let raw = { readable: false, chat: [], global: [], why: '' };
        try {
            if (this.storage && typeof this.storage.enumerateKeys === 'function') {
                raw = this.storage.enumerateKeys();
            }
        } catch (_e) {
            raw = { readable: false, chat: [], global: [], why: '枚举报错：' + String((_e && _e.message) || _e) };
        }
        const self = this;
        return storageCheckup({
            keys: { chat: raw.chat, global: raw.global },
            readable: raw.readable === true,
            why: raw.why,
            measureOf: function (key) {
                let v;
                try {
                    v = (self.storage && typeof self.storage.get === 'function') ? self.storage.get(key) : undefined;
                } catch (_e) { return null; }
                if (v === undefined || v === null) return null;
                let txt = '';
                if (typeof v === 'string') txt = v;
                else {
                    try { txt = JSON.stringify(v); } catch (_e) { return null; }
                }
                /* 不用正则字面量（本仓剥注释器是字符状态机，正则里的裸引号会卡住）。 */
                return { chars: txt.length, dataUrl: txt.indexOf('data:image/') === 0 };
            }
        });
    }

    render() {
        this.probe();
        if (!this._view) this._view = new DiagdeskView(this, this.shell, this.storage);
        this._view.render();
    }
    refresh() {
        this.probe();
        if (this._view) this._view.refresh();
    }
    /** 换会话：**三格全量重取**（旧档 / 旧草稿 / 旧台账不许留着）。 */
    onChatChanged() {
        this._raw = '';
        this._rawAt = 0;
        this._target = '';
        this._extra = '';
        this._ledger = [];
        this._dropped = 0;
        this._face = FACE_ABSENT;
        this._sum = null;
        this._verdict = 'cant';
        this._input = '';
        this._focus = '';
        this.probe();
        if (this._view) this._view.refresh();
        return { face: this._face };
    }
    /* ---------- 读侧：把真源表原样交给视图（**视图不再手抄一份**） ---------- */
    statusCells() {
        const rows = [];
        for (let i = 0; i < DD_STATUSES.length; i += 1) {
            const k = DD_STATUSES[i];
            rows.push({ key: k, label: DD_STATUS_TEXT[k] });
        }
        return rows;
    }
    deltaCells() {
        const rows = [];
        for (let i = 0; i < DD_DELTAS.length; i += 1) {
            const k = DD_DELTAS[i];
            rows.push({ key: k, label: DD_DELTA_TEXT[k] });
        }
        return rows;
    }
    flowCells() {
        const rows = [];
        for (let i = 0; i < DD_FLOW.length; i += 1) {
            const k = DD_FLOW[i];
            rows.push({ key: k, label: DD_FLOW_TEXT[k], order: i + 1 });
        }
        return rows;
    }
    versionCells() {
        const rows = [];
        for (let i = 0; i < DD_VERSIONS.length; i += 1) rows.push(DD_VERSIONS[i]);
        return rows;
    }
    fieldCells() {
        const rows = [];
        for (let i = 0; i < DD_FIELDS.length; i += 1) {
            const f = DD_FIELDS[i];
            rows.push({ key: f.key, label: f.label, typeText: f.type, since: f.since, known: typeInBook(f.type) });
        }
        return rows;
    }
    stepCells() {
        const rows = [];
        for (let i = 0; i < DD_MIGRATIONS.length; i += 1) {
            const m = DD_MIGRATIONS[i];
            rows.push({ from: m.from, to: m.to, note: m.note });
        }
        return rows;
    }
    actionTextOf(key) { return textIn(DD_ACTION_TEXT, key, dash()); }
    intakeWhyText(why) { return textIn(INTAKE_WHY_TEXT, why, dash()); }
    intakeWhys() { return DD_INTAKE_WHYS.slice(0); }
    sourceNote() { return DD_SOURCE_NOTE; }
    sourceFiles() { return DD_SOURCE_FILES.slice(0); }
/** 类型册自证：一份栏位表里有几个类型是册子里没有的（不是 0 就说明声明写错了）。 */
    typeUnknownOf(fields) {
        const list = listOf(fields);
        let n = 0;
        for (let i = 0; i < list.length; i += 1) {
            const it = list[i];
            const t = isPlain(it) ? it.type : it;
            if (!typeInBook(t)) n += 1;
        }
        return n;
    }
    typeUnknownCount() { return this.typeUnknownOf(DD_FIELDS); }
    limits() {
        return { rows: DD_ROWS_MAX, text: DD_TEXT_MAX, ledger: DD_LEDGER_MAX, latest: DD_VERSION_LATEST };
    }
    verdictList() { return DD_VERDICTS.slice(0); }
    now() { return this._now; }
    tick(now) { this._now = (typeof now === 'number' && isFinite(now)) ? now : Date.now(); return this._now; }
}

/* 追加读数口：视图只读这些（避免视图自己算账）。 */
Object.assign(DiagdeskApp.prototype, {
    tab() { return this._tab; },
    setTab(k) {
        const s = toStr(k);
        if (s === 'overview' || s === 'fields' || s === 'pipeline' || s === 'ledger' || s === 'perms') this._tab = s;
        return this._tab;
    },
    setInput(v) { this._input = toStr(v); return this._input; },
    inputOf() { return this._input; },
    focusOf() { return this._focus; },
    setFocus(k) { this._focus = toStr(k); return this._focus; },
    rawLen() { return this._raw.length; },
    whyText() { return this._why; },
    faceTone() { return FACE_TONE[this._face] || 'off'; },
    ledgerRows() { return this._ledger.slice(0); },
    droppedCount() { return this._dropped; },
    archiveStamp() { return stampOf(this._rawAt); },
    nowStamp() { return stampOf(this._now); },
    versionFaceOf() { return this._sum ? this._sum.version : null; },
    statusFaceOf() { return this._sum ? this._sum.statuses : null; },
    deltaFaceOf() { return this._sum ? this._sum.delta : null; },
    pipelineFaceOf() { return this._sum ? this._sum.pipeline : null; },
    fieldFaceOf() { return this._sum ? this._sum.fields : null; },
    planFaceOf() { return this._sum ? this._sum.plan : null; },
    problemsOf() { return this._sum ? this._sum.problems : []; }
});

/* ============================================================
 * [R28-EO10] 权限中心：取数 / 落账 / 播报
 *
 * 三件分开做的事（不许混）：
 *   ① 判据 —— 永远只问 config/app-permissions.js 的 registry（本件不自己再算一遍）；
 *   ② 落账 —— 撤销集合与改动回执各一条键，读不出来记在 _permFaults 而不是编一个空；
 *   ③ 播报 —— 每一句都来自面（permission-centre-face.js）的六出口，本件不造第二套说法。
 *
 * 两个必须写明的边界：
 *   · 界面上的 App 清单是「有跨 App 读取被登记的那几个」（PC_DECLARATIONS），
 *     不是这台机器上全部 102 个 App —— 没被登记的 App 一律按没声明办（fail-closed），
 *     本件不替它们造声明，也不假装它们不存在。
 *   · 撤销只让判据表说「被拒」；search / memory / timeweaver 那些读点还没走判据
 *     （它们直接读 storage 键），所以「撤了之后它真的读不到」这件事要等这些读点改口。
 *     界面用「试一下」当场走一遍判据给出证据，不拿这句话吹牛。
 * ============================================================ */
Object.assign(DiagdeskApp.prototype, {
    /* ---------- 咽喉取数：唯一真源 ---------- */
    permKernel() {
        try {
            const w = (typeof window !== 'undefined') ? window : globalThis;
            const vp = w && w.VirtualPhone ? w.VirtualPhone : null;
            const sub = vp && vp.subsystems ? vp.subsystems : null;
            const perm = sub && sub.permissions ? sub.permissions : null;
            const apps = sub && sub.appRegistry ? sub.appRegistry : null;
            if (!perm || typeof perm.face !== 'function') return null;
            return { permissions: perm, appRegistry: apps };
        } catch (_e) {
            return null;
        }
    },
    /* ---------- 落账两条键 ---------- */
    /* [R28-EO10] 权限两条键的装载读数：**四态分开**。
     *   为什么不用既有的 _parse：那条路把「读失败」折成 absent（对存档面是对的，
     *   因为那里 absent 只影响一句文案）；权限这里必须区分 —— 「从来没改过」（absent）
     *   与「读不出来」（threw）在审计上是完全两句话，混了就等于替用户签字「没改过」。 */
    permReadKey(key) {
        const r = this._readRaw(key);
        if (!r.ok) return { face: 'threw', why: r.why, obj: null };
        if (r.why === 'absent') return { face: 'absent', why: '', obj: null };
        let obj = null;
        try {
            obj = (typeof r.value === 'string') ? JSON.parse(r.value) : r.value;
        } catch (_e) {
            return { face: 'malformed', why: 'json', obj: null };
        }
        if (!obj || typeof obj !== 'object') return { face: 'malformed', why: 'shape', obj: null };
        return { face: 'ok', why: '', obj };
    },
    permLoad() {
        this._permFaults = [];
        this._permRevoked = [];
        this._permReceipts = [];
        const st = this.permReadKey(DD_PERM_KEY);
        if (st.face === 'threw') {
            this._permFaults.push(DD_PERM_KEY + ':threw:' + st.why);
        } else if (st.face === 'malformed') {
            this._permFaults.push(DD_PERM_KEY + ':' + st.why);
        } else if (st.face === 'ok') {
            const list = Array.isArray(st.obj.revoked) ? st.obj.revoked : null;
            if (list === null) this._permFaults.push(DD_PERM_KEY + ':no-revoked');
            else {
                for (let i = 0; i < list.length; i += 1) {
                    const it = list[i];
                    if (Array.isArray(it) && it.length >= 2) this._permRevoked.push([toStr(it[0]), toStr(it[1])]);
                    else this._permFaults.push(DD_PERM_KEY + ':bad-entry:' + String(i));
                }
            }
        }
        const sr = this.permReadKey(DD_PERM_RECEIPTS_KEY);
        if (sr.face === 'threw') {
            this._permFaults.push(DD_PERM_RECEIPTS_KEY + ':threw:' + sr.why);
        } else if (sr.face === 'malformed') {
            this._permFaults.push(DD_PERM_RECEIPTS_KEY + ':' + sr.why);
        } else if (sr.face === 'ok') {
            const rows = Array.isArray(sr.obj.rows) ? sr.obj.rows : null;
            if (rows === null) this._permFaults.push(DD_PERM_RECEIPTS_KEY + ':no-rows');
            else {
                const kept = [];
                for (let i = 0; i < rows.length; i += 1) {
                    if (isPlain(rows[i])) kept.push(rows[i]);
                    else this._permFaults.push(DD_PERM_RECEIPTS_KEY + ':bad-row:' + String(i));
                }
                this._permReceipts = kept.slice(-DD_PERM_RECEIPTS_MAX);
            }
        }
        this._permLoaded = true;
        return { revoked: this._permRevoked.length, receipts: this._permReceipts.length, faults: this._permFaults.slice() };
    },
    permPersist() {
        const a = this._writeJSON(DD_PERM_KEY, { revoked: this._permRevoked });
        const b = this._writeJSON(DD_PERM_RECEIPTS_KEY, { rows: this._permReceipts });
        return a === true && b === true;
    },
    /* ---------- 声明登记：把按源码核出的事实灌进判据表（幂等） ---------- */
    permDeclare() {
        const k = this.permKernel();
        if (!k) return { ok: false, why: 'not-attached', declared: 0 };
        let n = 0;
        for (let i = 0; i < PC_DECLARATIONS.length; i += 1) {
            const d = PC_DECLARATIONS[i];
            const r = k.permissions.declare(d.appId, d.resources);
            if (r && r.ok) n += 1;
        }
        this._permDeclared = true;
        return { ok: true, declared: n };
    },
    /* 装载表（只含登记过的 App；**不是**全机 102 个 App 的清单）。 */
    permInstalled() {
        const seen = {};
        const out = [];
        for (let i = 0; i < PC_DECLARATIONS.length; i += 1) {
            const d = PC_DECLARATIONS[i];
            if (seen[d.appId]) continue;
            seen[d.appId] = true;
            out.push({ id: d.appId, name: d.name, permissions: d.resources.slice() });
        }
        return out;
    },
    /* ---------- 汇总读数：每次现算，不缓存 ---------- */
    permSummary() {
        const k = this.permKernel();
        if (!k) {
            return {
                attached: false,
                summary: summaryOf({}),
                line: '权限表没挂上（不是「这台机器没权限」，是判据表还没建起来）'
            };
        }
        /* 先把登记表灌进判据表，再读 describe：不然两张表必定对不上（假 drift）。 */
        this.permDeclare();
        const desc = (typeof k.permissions.describe === 'function') ? k.permissions.describe() : null;
        const sum = summaryOf({
            installed: this.permInstalled(),
            describe: desc,
            revoked: this._permRevoked
        });
        return { attached: true, summary: sum, line: sum.line };
    },
    /* ---------- 整页读数：格子 + 可调 + 影响 ---------- */
    permissionVm() {
        /* 首次读到就装一遍（两条键）：页面可能比 probe 先读到。 */
        if (!this._permLoaded) this.permLoad();
        const base = this.permSummary();
        const out = {
            attached: base.attached,
            line: base.line,
            summary: base.summary,
            cells: [],
            rows: [],
            audit: auditOf(this._permReceipts),
            faults: this._permFaults.slice(),
            selected: this._permSelected,
            probe: this._permProbe,
            declared: this._permDeclared,
            registryDefs: Object.keys(PC_RESOURCES).length,
            consumers: PC_CONSUMERS.length
        };
        if (!base.attached) return out;
        const sum = base.summary;
        if (!Array.isArray(sum.cells)) return out;
        const rows = [];
        for (let i = 0; i < sum.cells.length; i += 1) {
            const c = sum.cells[i];
            if (!c.declared && c.face === 'denied') continue;
            const adj = adjustableOf(c.appId, c.resource, { summary: sum });
            const imp = impactOf(adj, PC_CONSUMERS);
            const row = {
                appId: c.appId,
                resource: c.resource,
                resourceText: PC_RESOURCES[c.resource] || c.resource,
                face: c.face,
                faceText: c.faceText,
                declared: c.declared,
                drift: c.drift,
                clickable: adj.clickable,
                adjFace: adj.face,
                adjLine: adj.line,
                impactKnown: imp.known,
                impactLine: imp.line,
                impactHit: imp.hit.length,
                key: c.appId + '|' + c.resource
            };
            rows.push(row);
        }
        out.rows = rows;
        out.cells = sum.cells;
        return out;
    },
    /* ---------- 选中一格（只看不改） ---------- */
    permSelect(key) {
        this._permSelected = toStr(key);
        return this._permSelected;
    },
    permSelected() { return this._permSelected; },
    /* ---------- 试一下：真的走一遍判据，把结果打出来（不改状态） ---------- */
    permProbeNow(appId, resource) {
        const id = toStr(appId);
        const r = toStr(resource);
        const k = this.permKernel();
        if (!k) {
            return { ok: false, face: 'no-kernel', line: '判据表没挂上，试不了', data: false };
        }
        this.permDeclare();
        let res = null;
        try {
            res = k.permissions.read(id, r, function () { return { via: 'permission-centre-probe' }; });
        } catch (e) {
            return { ok: false, face: 'threw', line: '判据表读的时候抛了：' + toStr((e && e.message) || e), data: false };
        }
        const face = toStr(res && res.face);
        const gotData = !!(res && res.data !== null && res.data !== undefined);
        let line = '';
        if (face === 'granted' && gotData) line = '判据放行，拿到了读数（这一格现在是通的）';
        else if (face === 'granted') line = '判据放行，但没数据（有权限不等于有内容）';
        else if (face === 'revoked') line = '判据说「用户已撤销」，读被拦下（当场生效）';
        else if (face === 'denied') line = '判据说「没声明」，读被拦下（fail-closed）';
        else line = '判据给了「' + face + '」，读被拦下';
        return { ok: true, face, reason: toStr(res && res.reason), data: gotData, appId: id, resource: r, line };
    },
    /* ---------- 撤 / 恢复：唯一改动口 ---------- */
    permToggle(appId, resource) {
        const id = toStr(appId);
        const r = toStr(resource);
        const k = this.permKernel();
        if (!k) {
            return { ok: false, why: 'not-attached', line: '权限表没挂上，改不了（不是「没有权限」）' };
        }
        this.permDeclare();
        const base = this.permSummary();
        const adj = adjustableOf(id, r, { summary: base.summary });
        if (!adj.clickable) {
            return { ok: false, why: adj.face, line: adj.line };
        }
        const beforeFace = toStr(k.permissions.face(id, r).face);
        const res = (adj.face === 'revoke') ? k.permissions.revoke(id, r) : k.permissions.grant(id, r);
        if (!res || res.ok !== true) {
            return { ok: false, why: 'refused', line: '判据表拒绝了这次改动，状态没动' };
        }
        const afterFace = toStr(res.face);
        /* 撤销集合镜像落盘（重开之后页面还能画出「谁被撤过」） */
        const key = id + '|' + r;
        const kept = [];
        for (let i = 0; i < this._permRevoked.length; i += 1) {
            const it = this._permRevoked[i];
            if (toStr(it[0]) + '|' + toStr(it[1]) !== key) kept.push(it);
        }
        if (afterFace === 'revoked') kept.push([id, r]);
        this._permRevoked = kept;
        const saved = this.permPersist();
        const rc = receiptOf(beforeFace, afterFace, { at: this._now, appId: id, resource: r, saved });
        if (rc.ok) {
            this._permReceipts.push(rc.row);
            const t = trimRows(this._permReceipts, DD_PERM_RECEIPTS_MAX);
            this._permReceipts = t.rows;
            this.permPersist();
        }
        const eff = effectOf({ adj, saved }, this._now);
        const probe = this.permProbeNow(id, r);
        this._permProbe = probe;
        return {
            ok: true,
            appId: id,
            resource: r,
            from: beforeFace,
            to: afterFace,
            saved,
            adjFace: adj.face,
            effect: eff,
            receipt: rc.ok ? rc.row : null,
            probe,
            line: (rc.ok ? rc.line : adj.line) + '；' + eff.line + '；' + probe.line
        };
    },
    /* ---------- 审计 ---------- */
    permAudit() {
        return auditOf(this._permReceipts);
    },
    permReceipts() { return this._permReceipts.slice(0); },
    permFaults() { return this._permFaults.slice(0); },
    permProbeOf() { return this._permProbe; },
    permConsumers() { return PC_CONSUMERS.slice(0); },
    permDeclarations() { return PC_DECLARATIONS.slice(0); }
});
