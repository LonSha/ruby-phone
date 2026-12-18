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
/* [R28-EO15] 数据体检面：六件事（重复 / 损坏 / 孤儿 / 修复 / 回执 / 历史）的唯一实现。
 *   为什么接在这里：config/data-health.js 的 inspect / planFix / applyFix 全仓只有自检在引，
 *   而 applyFix 只返回一个数、一个键都没动 —— 那不是一个能用的「修」。本件把它换成真修。 */
import { readDiagnosticSnapshots } from './raw-snapshots.js';
import {
    scanOf as dhScanOf, repairOf as dhRepairOf, receiptOf as dhReceiptOf,
    historyOf as dhHistoryOf, RECEIPT_CAP, HISTORY_CAP
} from '../../config/data-health-face.js';
import { APPS } from '../../config/apps.js';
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
/* [R29-DM6] 子系统协调台：面是纯数据 + 纯格式化，本件只做取数、跑一次、播报。
 *   为什么接在这里：中枢二十四个方法在产品端零调用，诊断案头是唯一已经有「子系统取数」
 *   习惯的地方（permKernel 同一条路），且它本来就是给用户看系统内部的那张台。 */
import { COORD_OPS, coordLineOf } from './subsystem-coord-face.js';
import { toStr } from '../../config/text-face.js';
/* [R28-EO11] 离线待发队列：面是纯函数（六件事 + 回执台账 + 自检），本件只做取数、落账与真补发。 */
import {
    OQ_STATES, OQ_LIMITS, stateOf, opKeyOf, enqueueOf, orderOf, dedupeOf,
    conflictOf, retryGateOf, receiptOf as oqReceiptOf, receiptTallyOf, queueSummaryOf
} from './offline-queue-face.js';
export const DD_ARCHIVE_KEY = 'diagdesk_archive';
export const DD_DRAFT_KEY = 'diagdesk_draft';
export const DD_LEDGER_KEY = 'diagdesk_ledger';
/* [R28-EO15] 数据体检：回执带备份值，历史只带读数 —— 两条键分开，上限也分开。 */
export const DD_DH_RECEIPT_KEY = 'diagdesk_dh_receipt';
export const DD_DH_HISTORY_KEY = 'diagdesk_dh_history';
/* [R28-EO10] 权限中心的两条键：撤销集合 / 改动回执。
 *   为什么另立两条而不是塞进 diagdesk_ledger：动作台账记的是「收档出单」，
 *   权限改动记的是「谁能读什么」，两类混一条键会互相挤掉。 */
export const DD_PERM_KEY = 'diagdesk_permissions';
export const DD_PERM_RECEIPTS_KEY = 'diagdesk_permission_receipts';
export const DD_PERM_RECEIPTS_MAX = 200;
/* [R28-EO11] 离线待发的两条键：待发表 / 补发回执。
 *   为什么不塞进 diagdesk_ledger：动作台账记的是「收档出单」，
 *   待发表记的是「还没送出去的操作」，两类生命周期不同，混一条键会互相挤掉。 */
export const DD_Q_KEY = 'diagdesk_offline_queue';
export const DD_Q_RECEIPTS_KEY = 'diagdesk_offline_receipts';
export const DD_Q_RECEIPTS_MAX = 200;
/* [R28-EO11] 可补发的目标键白名单：**只限本 App 自己的键**。
 *   写别人的键要先有权限（EO10 那套判据表），本包不越权；
 *   名单之外一律拒收，并且人读那行要说清为什么拒。 */
export const DD_Q_TARGETS = Object.freeze([DD_DRAFT_KEY]);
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
        /* [R28-EO11] 离线待发：待发表 / 回执 / 读不出来记在案 / 当前选中 / 当前那条试读。
         *   _qOnline 默认 true：本机没有真的联网状态，这只是「演练开关」的初值。 */
        this._qItems = [];
        this._qReceipts = [];
        this._qFaults = [];
        this._qSelected = '';
        this._qProbe = null;
        this._qOnline = true;
        this._qLoaded = false;
        this._qQueueFace = 'absent';
        this._qReceiptsFace = 'absent';
        /* [R28-EO15] 数据体检：最近一次读数 / 回执 / 历史 / 读不出来的地方 / 确认闸 / 一行回话。
         *   确认闸 _dhPending 是「点了修但还没确认」——它挡在真删之前，不是界面上的装饰。 */
        this._dhReport = null;
        this._dhReceipts = [];
        this._dhHistory = [];
        this._dhFaults = [];
        this._dhPending = false;
        this._dhFlash = '';
        /* 草稿是不是真从盘上读过（见 _loadDraft）。 */
        this._draftLoaded = false;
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
        /* [R28-EO11] 标记「草稿真从盘上读过一遍」：排待发时要拿屏幕上那份草稿，
         *   没读过就直接读盘，不能拿两个空串当草稿排进去（补发会写空）。 */
        this._draftLoaded = true;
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
    /* ---------- [R28-EO15] 数据体检：真扫 / 真修 / 回执 / 历史 ---------- */
    dhDeclaredApps() {
        try {
            if (typeof APPS !== 'undefined' && Array.isArray(APPS)) {
                const out = [];
                for (let i = 0; i < APPS.length; i += 1) {
                    const id = (APPS[i] && APPS[i].id) ? String(APPS[i].id) : '';
                    if (id.length) out.push(id);
                }
                return out;
            }
        } catch (_e) { /* 读不到声明表就空表：孤儿这一项会全部落进 unattributed，不会乱删 */ }
        return [];
    }
    dhMemoryRecords() {
        try {
            const w = (typeof window !== 'undefined') ? window : null;
            const vp = (w && w.VirtualPhone) ? w.VirtualPhone : null;
            if (vp && Array.isArray(vp._memoryRecords)) return vp._memoryRecords;
        } catch (_e) { return null; }
        return null;
    }
    dhIo() {
        const self = this;
        return {
            read: function (k) {
                try { return (self.storage && typeof self.storage.get === 'function') ? self.storage.get(k) : undefined; }
                catch (_e) { return undefined; }
            },
            remove: function (k) {
                try {
                    if (!self.storage || typeof self.storage.remove !== 'function') return { ok: false, why: '存储层没有删除口' };
                    const r = self.storage.remove(k, true);
                    if (r && typeof r.then === 'function') { r.then(function () { }, function () { }); }
                    return { ok: true };
                } catch (e) { return { ok: false, why: '删的时候报错：' + String((e && e.message) || e) }; }
            }
        };
    }
    dhRawSnapshots(keys) {
        return readDiagnosticSnapshots(keys);
    }
    dhLoad() {
        this._dhReceipts = [];
        this._dhHistory = [];
        this._dhFaults = [];
        const sr = this._parse(DD_DH_RECEIPT_KEY);
        if (sr.face === FACE_MALFORMED) this._dhFaults.push(DD_DH_RECEIPT_KEY + ':' + (sr.why || 'malformed'));
        else if (sr.face === FACE_OK) this._dhReceipts = listOf(sr.obj.receipts).slice(0, RECEIPT_CAP);
        const sh = this._parse(DD_DH_HISTORY_KEY);
        if (sh.face === FACE_MALFORMED) this._dhFaults.push(DD_DH_HISTORY_KEY + ':' + (sh.why || 'malformed'));
        else if (sh.face === FACE_OK) this._dhHistory = listOf(sh.obj.series).slice(0, HISTORY_CAP);
    }
    _persistDhReceipts() {
        return this._writeJSON(DD_DH_RECEIPT_KEY, { receipts: this._dhReceipts.slice(0, RECEIPT_CAP) });
    }
    _persistDhHistory() {
        return this._writeJSON(DD_DH_HISTORY_KEY, { series: this._dhHistory.slice(0, HISTORY_CAP) });
    }
    /** 只读体检：真枚举、真取原值（每次点都重取，不拿上一轮的读数充数）。 */
    dhScan() {
        let keys = { readable: false, chat: [], global: [], why: '存储层没有枚举口' };
        try {
            if (this.storage && typeof this.storage.enumerateKeys === 'function') keys = this.storage.enumerateKeys();
        } catch (e) {
            keys = { readable: false, chat: [], global: [], why: '枚举报错：' + String((e && e.message) || e) };
        }
        const all = listOf(keys.chat).concat(listOf(keys.global));
        const snap = this.dhRawSnapshots(all);
        const records = this.dhMemoryRecords();
        const report = dhScanOf({
            readable: keys.readable === true,
            why: keys.why,
            keys: all,
            raws: snap.raws,
            declaredApps: this.dhDeclaredApps(),
            records: records === null ? undefined : records,
            at: (typeof this.now === 'function') ? this.now() : null
        });
        if (snap.readable !== true) this._dhFaults.push('原值:' + snap.why);
        this._dhReport = report;
        this._dhPending = false;
        this._dhFlash = report.line;
        return report;
    }
    /** 只算账（永远只读，一个 io 方法都不调）。 */
    dhPlan() {
        const p = dhRepairOf(this._dhReport || null, this.dhIo(), {});
        this._dhPending = true;
        this._dhFlash = p.line;
        return p;
    }
    /** 真修：第一次只算账并要求确认，第二次（confirmed === true）才动盘，动完记回执与历史。 */
    dhRepair(confirmed) {
        if (confirmed !== true) return this.dhPlan();
        const r = dhRepairOf(this._dhReport || null, this.dhIo(), { dryRun: false, confirmed: true, at: (typeof this.now === 'function') ? this.now() : null });
        this._dhPending = false;
        let flash = r.line;
        if (r.receipt) {
            const got = dhReceiptOf(this._dhReceipts, r.receipt);
            this._dhReceipts = got.entries;
            this._persistDhReceipts();
            flash += ' ｜ ' + got.line;
        }
        const at = (r.receipt && r.receipt.at !== null) ? r.receipt.at : ((typeof this.now === 'function') ? this.now() : 0);
        const problems = this._dhReport ? this._dhReport.problems : 0;
        const state = this._dhReport ? this._dhReport.state : 'unknown';
        const hf = dhHistoryOf(this._dhHistory.concat([{ at: at, problems: problems, state: state }]), {});
        this._dhHistory = hf.series.slice();
        this._persistDhHistory();
        this.dhScan();
        this._dhFlash = flash;
        return r;
    }
    dhReceiptsView() { return { entries: this._dhReceipts.slice(), cap: RECEIPT_CAP }; }
    dhHistoryView() { return dhHistoryOf(this._dhHistory, { cap: HISTORY_CAP }); }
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
        /* [R28-EO11] 离线待发：两条键同一条装载路径。 */
        this.oqLoad();
        /* [R28-EO15] 数据体检的两条键同一条装载路径（首次渲染与换会话都走这里）。 */
        this.dhLoad();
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

    /* [R30 · 合并第 7 组] render(container) 可选宿主容器：宿主 diagnose 挂页签体时把 body 传进来，
     *   不传参时与合并前逐字一致。视图内部那些 app.render()（切页签 / 跑动作后的重绘）不传参，
     *   靠视图记下的 _container 仍画回页签体。 */
    render(container) {
        this.probe();
        if (!this._view) this._view = new DiagdeskView(this, this.shell, this.storage);
        this._view.render(container || null);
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
        if (s === 'overview' || s === 'fields' || s === 'pipeline' || s === 'ledger' || s === 'perms'
            || s === 'offline'
            /* [R29-DM6] 协调台页签：中枢二十几个没人调的接口在这里能真跑一次。 */
            || s === 'coord'
            /* [R28-EO15] 数据体检页签 */
            || s === 'health') this._tab = s;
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
/* ============================================================
 * [R28-EO11] 离线待发队列：入队 / 重试 / 顺序 / 去重 / 冲突 / 回执
 *
 * 三件分开做的事（不许混）：
 *   ① 判据 —— 六个判断全在 offline-queue-face.js（纯函数），本件不自己再造一套；
 *   ② 落账 —— 待发表与回执各一条键，读不出来记在 _qFaults，而不是编一个空队列；
 *   ③ 补发 —— 只有 oqFlush 这一个口会真的写 storage，写进去的就是 payload.value。
 *
 * 为什么**不复用** config/background-queue.js 的 createBoundedQueue：
 *   那套是进程内的任务执行器（任务跑完即弃、失败靠闭包重试），它不落盘，
 *   也不带「目标还认不认得出是当初那一版」的判断。离线待发要的恰好相反：
 *   条目要跨重启留着、补发前要先比对目标。所以本包自建落盘的待发表；
 *   只有退避口径跟它保持同一条（retryBaseMs × attempts），由面统一给。
 *
 * 三条写明的边界（不吹牛）：
 *   · 本机是模拟手机，**没有真的 navigator.onLine**：联不联网是界面上的演练开关，
 *     队列按你说的那个状态干活（说离线就叫停补发，一条都不发）；
 *   · 补发目标只限本 App 自己的键（DD_Q_TARGETS），写别人的键要先有权限，本包不越权；
 *   · 冲突只能说「目标跟入队时不是同一版了」，判不出是谁改的，也不覆盖。
 * ============================================================ */
Object.assign(DiagdeskApp.prototype, {
    /* ---------- 两条键的装载：四态分开 ---------- */
    oqReadKey(key) { return this.permReadKey(key); },
    oqLoad() {
        this._qFaults = [];
        this._qItems = [];
        this._qReceipts = [];
        const sq = this.oqReadKey(DD_Q_KEY);
        this._qQueueFace = sq.face;
        if (sq.face === 'threw') {
            this._qFaults.push(DD_Q_KEY + ':threw:' + sq.why);
        } else if (sq.face === 'malformed') {
            this._qFaults.push(DD_Q_KEY + ':' + sq.why);
        } else if (sq.face === 'ok') {
            const list = Array.isArray(sq.obj.items) ? sq.obj.items : null;
            if (list === null) this._qFaults.push(DD_Q_KEY + ':no-items');
            else {
                for (let i = 0; i < list.length; i += 1) {
                    if (isPlain(list[i])) this._qItems.push(list[i]);
                    else this._qFaults.push(DD_Q_KEY + ':bad-item:' + String(i));
                }
            }
        }
        const sr = this.oqReadKey(DD_Q_RECEIPTS_KEY);
        this._qReceiptsFace = sr.face;
        if (sr.face === 'threw') {
            this._qFaults.push(DD_Q_RECEIPTS_KEY + ':threw:' + sr.why);
        } else if (sr.face === 'malformed') {
            this._qFaults.push(DD_Q_RECEIPTS_KEY + ':' + sr.why);
        } else if (sr.face === 'ok') {
            const rows = Array.isArray(sr.obj.rows) ? sr.obj.rows : null;
            if (rows === null) this._qFaults.push(DD_Q_RECEIPTS_KEY + ':no-rows');
            else {
                const kept = [];
                for (let i = 0; i < rows.length; i += 1) {
                    if (isPlain(rows[i])) kept.push(rows[i]);
                    else this._qFaults.push(DD_Q_RECEIPTS_KEY + ':bad-row:' + String(i));
                }
                this._qReceipts = kept.slice(-DD_Q_RECEIPTS_MAX);
            }
        }
        this._qLoaded = true;
        return {
            items: this._qItems.length,
            receipts: this._qReceipts.length,
            faults: this._qFaults.slice()
        };
    },
    oqPersist() {
        const a = this._writeJSON(DD_Q_KEY, { items: this._qItems });
        const b = this._writeJSON(DD_Q_RECEIPTS_KEY, { rows: this._qReceipts });
        return a === true && b === true;
    },
    /* ---------- 目标：白名单 + 三态读 ---------- */
    oqTargetAllowed(target) {
        return DD_Q_TARGETS.indexOf(toStr(target)) !== -1;
    },
    /** 读一眼补发目标。exists 三态：true / false / null（读不到 = 不知道）。 */
    oqTargetRead(target) {
        const t = toStr(target);
        const r = this._readRaw(t);
        if (!r.ok) return { exists: null, text: '', face: 'threw', why: r.why };
        if (r.why === 'absent') return { exists: false, text: '', face: 'absent', why: '' };
        const v = r.value;
        const text = (typeof v === 'string') ? v : (isPlain(v) ? JSON.stringify(v) : String(v));
        return { exists: true, text, face: 'ok', why: '' };
    },
    /* ---------- 入队：唯一入口 ---------- */
    /**
     * 把一条「写回本 App 自己的键」的操作排进待发。
     * 三处拒收都要说清原因，不许静默丢：目标不在白名单 / 现在读不到目标（记不下种子）/ 缺标识。
     */
    oqEnqueue(target, value, now) {
        const t = toStr(target);
        if (!this.oqTargetAllowed(t)) {
            return {
                ok: false,
                why: 'not-allowed',
                line: '不收：补发目标只限本 App 自己的键（' + DD_Q_TARGETS.join('、') + '），写别人的键要先有权限'
            };
        }
        const at = (typeof now === 'number' && isFinite(now)) ? now : this._now;
        const cur = this.oqTargetRead(t);
        if (cur.exists === null) {
            return {
                ok: false,
                why: 'target-unreadable',
                line: '不收：现在读不到 ' + t + ' —— 记不下种子，补发时就判不出目标变没变'
            };
        }
        const res = enqueueOf(this._qItems, {
            appId: 'diagdesk',
            op: 'set',
            target: t,
            at,
            payload: { seed: cur.text, exists: cur.exists, value: toStr(value) }
        });
        if (!res.ok) return { ok: false, why: res.reason, line: res.line };
        this._qItems = res.items;
        const saved = this.oqPersist();
        return {
            ok: true,
            dropped: res.dropped.slice(0),
            deduped: res.deduped,
            saved,
            line: res.line + (saved ? '' : '；但待发表没落盘（重开会看不到）')
        };
    },
    /** 把当前草稿排进待发（界面上的按钮走这个口；不另造一条写路径）。 */
    oqEnqueueDraft(now) {
        if (!this._draftLoaded) this._loadDraft();
        const d = this.draftOf();
        const value = JSON.stringify({ target: d.target, extra: d.extra });
        return this.oqEnqueue(DD_Q_TARGETS[0], value, now);
    },
    /* ---------- 读数（视图只读这些） ---------- */
    oqItems() { return this._qItems.slice(0); },
    /** 汇总。键读失败（threw / malformed）时给 null ——
     *  不许因为手上那份是空数组就报「0 条待发」（那是替读失败签字）。 */
    oqSummary() {
        if (this._qQueueFace === 'threw' || this._qQueueFace === 'malformed') {
            return queueSummaryOf(null, { maxItems: OQ_LIMITS.maxItems });
        }
        return queueSummaryOf(this._qItems, { maxItems: OQ_LIMITS.maxItems });
    },
    oqOrder() { return orderOf(this._qItems); },
    oqDedupe() { return dedupeOf(this._qItems); },
    oqReceiptTally() {
        if (this._qReceiptsFace === 'threw' || this._qReceiptsFace === 'malformed') {
            return receiptTallyOf(null, { cap: DD_Q_RECEIPTS_MAX });
        }
        return receiptTallyOf(this._qReceipts, { cap: DD_Q_RECEIPTS_MAX });
    },
    oqReceipts() { return this._qReceipts.slice(0); },
    oqFaults() { return this._qFaults.slice(0); },
    oqOnline() { return this._qOnline; },
    oqSetOnline(v) { this._qOnline = (v === true); return this._qOnline; },
    oqSelect(key) { this._qSelected = toStr(key); return this._qSelected; },
    oqSelected() { return this._qSelected; },
    oqProbeOf() { return this._qProbe; },
    oqLimits() {
        return {
            maxItems: OQ_LIMITS.maxItems,
            maxAttempts: OQ_LIMITS.maxAttempts,
            retryBaseMs: OQ_LIMITS.retryBaseMs,
            receiptCap: DD_Q_RECEIPTS_MAX,
            targets: DD_Q_TARGETS.slice(0)
        };
    },
    /** 按 key 找那一条（只在「还指望补发」的状态里找，已结束的不算）。 */
    oqFind(key) {
        const k = toStr(key);
        for (let i = 0; i < this._qItems.length; i += 1) {
            const it = this._qItems[i];
            if (!isPlain(it)) continue;
            if (opKeyOf(it) !== k) continue;
            const st = stateOf(it);
            if (st !== 'queued' && st !== 'failed') continue;
            return it;
        }
        return null;
    },
    oqConflict(key) {
        const it = this.oqFind(key);
        if (!it) {
            return { face: 'unknown', line: '队列里已经没有这一条（不拿「没有了」当「没变」）', target: '' };
        }
        const tr = this.oqTargetRead(it.target);
        const c = conflictOf(it, tr.exists === null ? null : { exists: tr.exists, text: tr.text });
        return { face: c.face, line: c.line, target: toStr(it.target) };
    },
    oqGate(key, now) {
        const it = this.oqFind(key);
        if (!it) return { ok: false, why: 'not-found', waitMs: 0, line: '队列里没有这一条' };
        const at = (typeof now === 'number' && isFinite(now)) ? now : this._now;
        const g = retryGateOf(it, at, { maxAttempts: OQ_LIMITS.maxAttempts, retryBaseMs: OQ_LIMITS.retryBaseMs });
        return { ok: g.ok, why: g.why, waitMs: g.waitMs, dueAt: g.dueAt, line: g.line };
    },
    /* ---------- 内部：改状态 / 收回执（都不自行落盘） ---------- */
    _qPatch(key, patch) {
        const k = toStr(key);
        for (let i = 0; i < this._qItems.length; i += 1) {
            const it = this._qItems[i];
            if (!isPlain(it)) continue;
            if (opKeyOf(it) !== k) continue;
            const st = stateOf(it);
            if (st !== 'queued' && st !== 'failed') continue;
            this._qItems[i] = Object.assign({}, it, patch);
            return this._qItems[i];
        }
        return null;
    },
    _qPushReceipt(rc) {
        if (!rc || rc.ok !== true || !isPlain(rc.row)) return false;
        this._qReceipts.push(rc.row);
        const t = trimRows(this._qReceipts, DD_Q_RECEIPTS_MAX);
        this._qReceipts = t.rows;
        return true;
    },
    /** 真写回目标键：只走白名单 + 唯一写入实现（writeReceipt，能报落没落）。 */
    oqWriteTarget(target, text) {
        const t = toStr(target);
        if (!this.oqTargetAllowed(t)) return false;
        if (!this._storageUsable().ok) return false;
        try {
            return writeReceipt(this.storage, t, toStr(text)).saved === true;
        } catch (_e) {
            return false;
        }
    },
    /* ---------- 补发：唯一真写口 ---------- */
    /**
     * 按入队顺序（面给的 orderOf）逐条补发。
     *
     * 每一条依次过三道：
     *   ① 失败过的先过退避门（没到点 / 到上限就跳过并留回执）；
     *   ② 补发前读一眼目标：冲突或没了就标 conflict 并**不覆盖**；读不到就跳过不臆断；
     *   ③ 真写：写成功记 done；写不进去记 failed 并算一次尝试。
     *
     * @param {number} now 注入的时刻（测试可穷举）
     * @param {string} onlyKey 只补发这一条（界面的「重试这一条」走它）
     */
    oqFlush(now, onlyKey) {
        const at = (typeof now === 'number' && isFinite(now)) ? now : this._now;
        const only = toStr(onlyKey);
        if (!this._qOnline) {
            return {
                ok: false,
                why: 'offline',
                sent: 0,
                failed: 0,
                skipped: 0,
                conflict: 0,
                lines: [],
                line: '现在按演练开关算「离线」：一条都没补发（待发表原样留着）'
            };
        }
        const sendable = this.oqOrder().sendable.slice(0);
        let sent = 0;
        let failed = 0;
        let skipped = 0;
        let conflict = 0;
        const lines = [];
        for (let i = 0; i < sendable.length; i += 1) {
            const it = sendable[i];
            const key = opKeyOf(it);
            if (only.length && key !== only) continue;
            const label = toStr(it.appId) + ' 的 ' + toStr(it.op) + ' 对 ' + toStr(it.target);
            /* ① 退避门 */
            if (stateOf(it) === 'failed') {
                const g = retryGateOf(it, at, { maxAttempts: OQ_LIMITS.maxAttempts, retryBaseMs: OQ_LIMITS.retryBaseMs });
                if (!g.ok) {
                    skipped += 1;
                    lines.push(label + '：' + g.line);
                    continue;
                }
            }
            /* ② 补发前比对目标 */
            const tr = this.oqTargetRead(it.target);
            const c = conflictOf(it, tr.exists === null ? null : { exists: tr.exists, text: tr.text });
            if (c.face === 'conflict' || c.face === 'gone') {
                this._qPatch(key, { state: 'conflict', conflictAt: at });
                this._qPushReceipt(oqReceiptOf(it, 'skipped', {
                    at,
                    why: c.face === 'gone' ? 'target-gone' : 'target-changed'
                }));
                conflict += 1;
                lines.push(label + '：' + c.line);
                continue;
            }
            if (c.face === 'unknown') {
                this._qPushReceipt(oqReceiptOf(it, 'skipped', { at, why: 'target-unknown' }));
                skipped += 1;
                lines.push(label + '：' + c.line);
                continue;
            }
            /* ③ 真写 */
            const payload = isPlain(it.payload) ? it.payload : {};
            const wrote = this.oqWriteTarget(it.target, toStr(payload.value));
            if (wrote) {
                this._qPatch(key, { state: 'done', doneAt: at });
                this._qPushReceipt(oqReceiptOf(it, 'done', { at }));
                sent += 1;
                lines.push(label + '：补发成功（' + toStr(it.target) + ' 已写回）');
            } else {
                const attempts = (typeof it.attempts === 'number' && isFinite(it.attempts)) ? Math.trunc(it.attempts) : 0;
                this._qPatch(key, { state: 'failed', attempts: attempts + 1, lastTriedAt: at });
                this._qPushReceipt(oqReceiptOf(Object.assign({}, it, { attempts: attempts + 1 }), 'failed', { at }));
                failed += 1;
                lines.push(label + '：补发失败（写不进去），已记一次尝试');
            }
        }
        /* 补发成功的条目从待发表移出（回执留着）：待发表只放「还没送出去的」。
         *   不这么做的话，一个每轮都成功的队列会无限变长 —— 而待发表的意义恰恰是短。 */
        const kept = [];
        for (let i = 0; i < this._qItems.length; i += 1) {
            const it = this._qItems[i];
            if (isPlain(it) && stateOf(it) === 'done') continue;
            kept.push(it);
        }
        const moved = this._qItems.length - kept.length;
        this._qItems = kept;
        const saved = this.oqPersist();
        const parts = [];
        if (only.length && !sendable.filter(function (x) { return opKeyOf(x) === only; }).length) {
            parts.push('待发里没有这一条（不拿「找不到」当「补发成功」）');
        } else {
            parts.push('补发一轮：成功 ' + String(sent) + ' 条 / 失败 ' + String(failed)
                + ' 条 / 动了目标 ' + String(conflict) + ' 条 / 跳过 ' + String(skipped) + ' 条');
        }
        if (moved) parts.push('已补发的 ' + String(moved) + ' 条已从待发表移出（回执留着）');
        if (!saved) parts.push('但待发表没落盘（重开会退回上一版）');
        const out = {
            ok: sent > 0 || (failed === 0 && conflict === 0 && skipped === 0),
            sent,
            failed,
            skipped,
            conflict,
            saved,
            lines: lines.slice(0),
            line: parts.join('；')
        };
        this._qProbe = out;
        return out;
    },
    /** 重试一条：先过门，门开就只补发这一条（不顺手把别的也发出去）。 */
    oqRetry(key, now) {
        const it = this.oqFind(key);
        if (!it) return { ok: false, why: 'not-found', line: '队列里没有这一条（或它已经结束了）' };
        const at = (typeof now === 'number' && isFinite(now)) ? now : this._now;
        const g = retryGateOf(it, at, { maxAttempts: OQ_LIMITS.maxAttempts, retryBaseMs: OQ_LIMITS.retryBaseMs });
        if (!g.ok && g.why !== 'not-failed') {
            return { ok: false, why: g.why, waitMs: g.waitMs, line: g.line };
        }
        const r = this.oqFlush(at, toStr(key));
        return {
            ok: r.ok,
            why: r.why || '',
            sent: r.sent,
            failed: r.failed,
            skipped: r.skipped,
            conflict: r.conflict,
            line: r.line
        };
    },
    /** 放弃一条：必填原因（不说原因等于没交代）。 */
    oqAbandon(key, why) {
        const w = toStr(why);
        if (!w.length) return { ok: false, why: 'no-reason', line: '放弃一条必须说明原因（不说原因等于没交代）' };
        const it = this.oqFind(key);
        if (!it) return { ok: false, why: 'not-found', line: '队列里没有这一条（或它已经结束了）' };
        const k = toStr(key);
        this._qPatch(k, { state: 'aborted', abortedAt: this._now });
        this._qPushReceipt(oqReceiptOf(it, 'aborted', { at: this._now, why: w }));
        const saved = this.oqPersist();
        return { ok: true, saved, line: '这条已被叫停：' + w + (saved ? '' : '；但待发表没落盘') };
    },
    /* ---------- 整页读数 ---------- */
    offlineVm() {
        if (!this._qLoaded) this.oqLoad();
        const sum = this.oqSummary();
        const ord = this.oqOrder();
        const ded = this.oqDedupe();
        const rows = [];
        for (let i = 0; i < ord.rows.length; i += 1) {
            const it = ord.rows[i];
            if (!isPlain(it)) continue;
            const key = opKeyOf(it);
            const st = stateOf(it);
            const live = (st === 'queued' || st === 'failed');
            const payload = isPlain(it.payload) ? it.payload : {};
            let conf = { face: 'idle', line: '已结束，不再比对目标' };
            let gate = { ok: false, why: 'not-failed', waitMs: 0, line: '不用重试' };
            if (live) {
                const tr = this.oqTargetRead(it.target);
                const c = conflictOf(it, tr.exists === null ? null : { exists: tr.exists, text: tr.text });
                conf = { face: c.face, line: c.line };
                const g = retryGateOf(it, this._now, { maxAttempts: OQ_LIMITS.maxAttempts, retryBaseMs: OQ_LIMITS.retryBaseMs });
                gate = { ok: g.ok, why: g.why, waitMs: g.waitMs, line: g.line };
            }
            rows.push({
                key,
                appId: toStr(it.appId),
                op: toStr(it.op),
                target: toStr(it.target),
                at: (typeof it.at === 'number' && isFinite(it.at)) ? Math.trunc(it.at) : 0,
                state: st,
                stateText: OQ_STATES[st] || '认不出的状态（不编名字）',
                attempts: (typeof it.attempts === 'number' && isFinite(it.attempts)) ? Math.trunc(it.attempts) : 0,
                live,
                hasValue: toStr(payload.value).length > 0,
                conflict: conf,
                gate
            });
        }
        return {
            online: this._qOnline,
            summary: sum,
            order: ord,
            dedupe: ded,
            rows,
            receipts: this.oqReceiptTally(),
            faults: this._qFaults.slice(0),
            selected: this._qSelected,
            probe: this._qProbe,
            limits: this.oqLimits(),
            total: this._qItems.length
        };
    }
});
/* ============================================================
 * [R29-DM6] 子系统协调台：取数 / 跑一次 / 播报
 *
 * 治的债：config/subsystem-orchestrator.js 有二十四个方法在产品端零调用。它们各自包着
 *   一件内核，而那些内核全仓没有 App 消费者 —— 于是「发一张授权 / 摆件进房 / 存工作包」
 *   这些动作在界面上从来没有入口。DM6 接进前十二个，DM7 补完后十二个，现在二十四条全在这张台上。
 *
 * 三条纪律（与 permission-centre 那一族同源）：
 *   ① 取数只走 window.VirtualPhone.subsystems，本件不另建第二个中枢；
 *   ② 参数是用户给的（参数框里的文本原样 JSON 解析成数组），台面不替你猜一个默认值顶上；
 *   ③ 结论只信内核的 ok 字段与它的抛错，台面不加一句「应该成功了」。
 *
 * 为什么二十四条都写成逐条点名而不是 hub[key]：本仓的死方法判据按「方法名在真代码里出现过」
 *   算活，动态取名字会让这些方法继续挂在冻结账本上 —— 那等于把「接上了」写成注释里的谎。
 * ============================================================ */
Object.assign(DiagdeskApp.prototype, {
    /* ---------- 取数：唯一真源 ---------- */
    coordHub() {
        try {
            const w = (typeof window !== 'undefined') ? window : globalThis;
            const vp = w && w.VirtualPhone ? w.VirtualPhone : null;
            return (vp && vp.subsystems) ? vp.subsystems : null;
        } catch (_e) {
            return null;
        }
    },
    /* ---------- 参数：模板 / 读回 / 解析 ---------- */
    coordDefaultArgs(key) {
        const k = toStr(key);
        for (let i = 0; i < COORD_OPS.length; i += 1) {
            if (COORD_OPS[i].key === k) {
                try { return JSON.stringify(COORD_OPS[i].args); } catch (_e) { return '[]'; }
            }
        }
        return '[]';
    },
    coordArgsText(key) {
        this._coordArgs = this._coordArgs || {};
        const k = toStr(key);
        const cur = this._coordArgs[k];
        return (typeof cur === 'string') ? cur : this.coordDefaultArgs(k);
    },
    coordSetArgs(key, text) {
        this._coordArgs = this._coordArgs || {};
        this._coordArgs[toStr(key)] = toStr(text);
        return this._coordArgs[toStr(key)];
    },
    coordArgs(key) {
        const txt = this.coordArgsText(key);
        let list = null;
        try {
            list = JSON.parse(txt);
        } catch (_e) {
            return { face: 'bad-json', list: [], line: '参数不是 JSON（台面要一份数组，按位置展开给内核）—— 没跑' };
        }
        if (!Array.isArray(list)) {
            return { face: 'bad-shape', list: [], line: '参数不是 JSON 数组（每一项按位置展开给内核）—— 没跑' };
        }
        return { face: 'ok', list: list, line: '' };
    },
    coordLast(key) {
        this._coordLast = this._coordLast || {};
        return this._coordLast[toStr(key)] || null;
    },
    coordRecord(out) {
        this._coordLast = this._coordLast || {};
        this._coordLast[out.key] = { at: this.now(), ok: out.ok === true, why: out.why, line: out.line };
        return out;
    },
    /* ---------- 跑一次：二十四条逐条点名 ---------- */
    coordRun(key) {
        const k = toStr(key);
        const out = { key: k, ok: false, why: '', line: '', argsText: this.coordArgsText(k) };
        const hub = this.coordHub();
        if (!hub) {
            out.why = 'no-hub';
            out.line = '中枢没挂上（window.VirtualPhone.subsystems 不在）—— 这不是「没有可跑的东西」';
            return this.coordRecord(out);
        }
        const p = this.coordArgs(k);
        if (p.face !== 'ok') {
            out.why = p.face;
            out.line = p.line;
            return this.coordRecord(out);
        }
        const a = p.list;
        try {
            let res;
            switch (k) {
                case 'auth-grant':
                    res = hub.manageAuthGrant(a[0], a[1], a[2]);
                    break;
                case 'auth-revoke': {
                    const typed = (typeof a[0] === 'string') ? a[0] : '';
                    const gid = typed || toStr(this._coordGrantId || '');
                    if (!gid) {
                        out.why = 'no-grant-id';
                        out.line = '还没发过授权、参数里也没有授权号 —— 撤销无从下手（不是「已撤销」）';
                        return this.coordRecord(out);
                    }
                    res = hub.revokeAuth(gid);
                    break;
                }
                case 'lease': res = hub.leaseAppResource(a[0], a[1]); break;
                case 'theme-rollback': res = hub.rollbackPhoneTheme(a[0]); break;
                case 'dwell-item': res = hub.syncDwellingItem(a[0], a[1]); break;
                case 'cadence-thread': res = hub.trackCadenceThread(a[0], a[1]); break;
                case 'incident': res = hub.advanceIncident(a[0], a[1], a[2]); break;
                case 'work-package': res = hub.manageWorkPackage(a[0]); break;
                case 'offline-import': res = hub.planOfflineBundleImport(a[0]); break;
                case 'context-card': res = hub.mergeContextCard(a[0], a[1], a[2], a[3]); break;
                case 'rhythm': res = hub.manageDailyRhythm(a[0]); break;
                case 'presence': res = hub.coordinatePresence(a[0], a[1]); break;
                /* ---------- [R29-DM7] 后 12 条：接收参数的形状已按真内核签名改过，逐条点名 ---------- */
                case 'co-built-world': res = hub.evolveCoBuiltWorld(a[0], a[1]); break;
                case 'creator-bundle': res = hub.manageCreatorBundle(a[0], a[1]); break;
                case 'relay-intent': res = hub.relayIntent(a[0]); break;
                case 'media-project': res = hub.manageMediaProject(a[0], a[1], a[2]); break;
                case 'mentorship': res = hub.pauseMentorship(a[0]); break;
                case 'anchor-resume': res = hub.anchorWorkspaceResume(a[0], a[1]); break;
                case 'scenario': res = hub.advanceScenario(a[0], a[1], a[2]); break;
                case 'response-cadence': res = hub.checkResponseCadence(a[0], a[1], a[2], a[3]); break;
                case 'proposal-verdict': res = hub.adjudicateProposal(a[0], a[1]); break;
                case 'diff-desk': res = hub.handleDiffEditing(a[0], a[1], a[2], a[3]); break;
                case 'opportunities': res = hub.checkDistrictOpportunities(a[0]); break;
                case 'sharing': res = hub.controlSharing(a[0], a[1]); break;
                default:
                    out.why = 'unknown-op';
                    out.line = '台面没有这一行（' + k + '）';
                    return this.coordRecord(out);
            }
            /* 授权号只从内核的返回里取，本件不自己编一个 id。 */
            if (k === 'auth-grant') {
                const g = (res && typeof res === 'object') ? res.grant : null;
                if (g && g.id) this._coordGrantId = toStr(g.id);
            }
            out.ok = !!(res && typeof res === 'object' && res.ok === true);
            out.line = coordLineOf(res);
            return this.coordRecord(out);
        } catch (e) {
            out.why = 'threw';
            out.line = '内核抛了：' + toStr((e && e.message) || e) + '（不是 ok）';
            return this.coordRecord(out);
        }
    },
    /* ---------- 给视图的读数 ---------- */
    coordVm() {
        const hub = this.coordHub();
        const rows = [];
        for (let i = 0; i < COORD_OPS.length; i += 1) {
            const op = COORD_OPS[i];
            const last = this.coordLast(op.key);
            let tone = 'off';
            if (last) tone = last.ok ? 'ok' : ((last.why === 'threw') ? 'err' : 'warn');
            rows.push({
                key: op.key,
                label: op.label,
                method: op.method,
                modeText: op.modeText,
                hint: op.hint,
                argsText: this.coordArgsText(op.key),
                lastLine: last ? last.line : '',
                lastTone: tone
            });
        }
        const line = hub
            ? ('中枢在 —— ' + String(COORD_OPS.length) + ' 个接口接在这张台上，跑一次走的是真中枢、真内核')
            : '中枢没挂上（window.VirtualPhone.subsystems 不在）—— 台面照常列出来，但一行也跑不了';
        return { attached: !!hub, line: line, rows: rows, total: rows.length };
    }
});
