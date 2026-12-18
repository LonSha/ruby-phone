/* ========================================================
 * keyboard-app.js — [v4.188.0] 像素键盘 · 控制器
 * 零网络 / 零定时器 / 注入只给候选计数。会话键走 ^ime_ 前缀。
 * ======================================================== */
'use strict';
import {
    KB_FACE, KB_REJECT, DEFAULT_SLANGS, KB_LIMITS, IME_DRAFT_KEY,
    normalizeProfile, readKbFace, predictCandidates, checkDraft, kbPromptBlock,
} from './keyboard-data.js';
import { writeReceipt } from '../../config/write-receipt.js';
/* [R28-BO15] 设置与读数面：候选条数 / 排序口径 / 对照表开关、草稿读数、命中统计、导出。 */
import {
    SETUP_DEFAULTS, setupSelfCheck, setupOf, setSetupOf,
    draftOf, usageOf, orderOf, exportOf,
} from './setup-face.js';

const PROFILE_KEY = 'ime_profile_v1';
const DRAFT_KEY = IME_DRAFT_KEY;
/* [R28-BO15] 两条新键（`^ime_` 前缀，随会话隔离，已登记 keys-audit）：
 *   · ime_setup_v1  用户设的三格（候选条数 / 排序口径 / 对照表开关）
 *   · ime_usage_v1  每条口癖「被联想出来」的累计次数（只到 64 条的长度，很小） */
const SETUP_KEY = 'ime_setup_v1';
const USAGE_KEY = 'ime_usage_v1';

import { KeyboardView } from './keyboard-view.js';
export class KeyboardApp {
    render(container) {
        /* [R30 · 第 12 组] 收可选宿主容器：宿主把页签体节点传进来（不传时与合并前逐字一致）。 */
        if (container) this._mountTarget = container;
        this._view ??= new KeyboardView(this, this.shell);
        this._view.render(this._mountTarget || undefined);
    }
    constructor(shell, storage) {
        this.shell = shell; this.storage = storage;
        this.profile = { slangs: DEFAULT_SLANGS.slice() };
        this.draft = '';
        this.lastCandidates = [];
        this.storageOk = true; this._view = null;
        /* [R30 · 第 12 组] 宿主页签体落点（被并发到 widget 后由宿主传入）。 */
        this._mountTarget = null;
        /* [R28-BO15] 设置与命中表：先在内存里给默认值，再由 _load 取盘上的。 */
        this.setup = SETUP_DEFAULTS;
        this.setupRejected = [];
        this.usage = {};
        this._setupSurface = setupSelfCheck();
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
    _load() {
        const pr = this._readJSON(PROFILE_KEY);
        if (pr && Array.isArray(pr.slangs)) {
            const n = normalizeProfile(pr);
            if (n.ok) this.profile = { slangs: n.slangs };
        }
        const dr = this._readJSON(DRAFT_KEY);
        if (typeof dr === 'string') this.draft = dr;
        /* [R28-BO15] 设置：非法格子**逐字段点名**留在 setupRejected 里（不许静默吞掉），
         *   合法格子照用。盘上没有或整档坏掉 -> 全部回默认，但 rejected 只放真被拒的格。 */
        const so = setupOf(this._readJSON(SETUP_KEY));
        this.setup = so.setup;
        this.setupRejected = so.rejected;
        const us = this._readJSON(USAGE_KEY);
        this.usage = (us && typeof us === 'object' && !Array.isArray(us)) ? us : {};
    }
    _saveProfile() { return this._writeJSON(PROFILE_KEY, this.profile); }
    _saveDraft() { return this._writeJSON(DRAFT_KEY, this.draft); }
    _saveSetup() { return this._writeJSON(SETUP_KEY, this.setup); }
    _saveUsage() { return this._writeJSON(USAGE_KEY, this.usage); }

    get face() {
        return this.storageOk ? readKbFace(this.lastCandidates) : KB_FACE.EMPTY;
    }
    promptBlock() {
        if (!this.storageOk) return '【输入法读数】存储读不出（不是没设过）';
        return kbPromptBlock(this.lastCandidates, this.profile);
    }

    /**
     * 联想：候选本身不进盘（每次算就行），只把结果留在内存供界面/注入读。
     * [R28-BO15] 设置在这里被**真消费**：
     *   · `maxCandidates` 传给内核收窄（不是算完再剪一刀，也不是只记着好看）；
     *   · `order === 'usage'` 在**内核已经筛出的这几条**里按命中次数重排（稳定）。
     *     诚实边界：内核的前缀匹配只取前 maxCandidates 条，所以「按命中次数排」
     *     只在筛出来的这几条之间生效，不能把表里更靠后的高命中的词拉进来。
     *   · 每次成功的联想把命中的词各记一次（同次查询内不重复，因为候选本身不重复）。
     */
    predict(prefix) {
        const r = predictCandidates(prefix, this.profile);
        if (!r.ok) { this.lastCandidates = []; return r; }
        let list = r.candidates.slice();
        const mc = this.setup.maxCandidates;
        if (this.setup.order === 'usage') {
            const ord = orderOf(list, { version: 1, maxCandidates: list.length, order: 'usage', showShadow: this.setup.showShadow }, this.usage);
            list = ord.names;
        }
        if (list.length > mc) list = list.slice(0, mc);
        this.lastCandidates = list;
        this._recordHits(list);
        return { ok: true, reason: null, candidates: list };
    }
    /** 记一次命中：每条候选 +1 并存盘。失败不影响联想本身（盘坏了不该把联想也弄坏）。 */
    _recordHits(list) {
        if (!list.length) return;
        for (const name of list) {
            const n = this.usage[name];
            this.usage[name] = (typeof n === 'number' && n > 0 ? Math.floor(n) : 0) + 1;
        }
        this._saveUsage();
    }

    /** 加一条口癖：重复不加、超长拒。 */
    addSlang(s) {
        if (typeof s !== 'string' || !s.trim()) return { ok: false, reason: KB_REJECT.notString };
        /* [R27-O15] 重复 / 满表各有各的码。旧版把它们分别报成 not_array 与 too_long，
         *   页面照着翻就成了「没加成：not_array」——用户根本不知道自己在犯哪个错。 */
        if (this.profile.slangs.indexOf(s) >= 0) return { ok: false, reason: KB_REJECT.duplicate };
        if (this.profile.slangs.length >= KB_LIMITS.maxProfile) return { ok: false, reason: KB_REJECT.tableFull };
        this.profile = { slangs: this.profile.slangs.concat([s]) };
        return { ok: true, reason: null, saved: this._saveProfile() };
    }

    removeSlang(s) {
        this.profile = { slangs: this.profile.slangs.filter((x) => x !== s) };
        return { ok: true, reason: null, saved: this._saveProfile() };
    }

    /** 存草稿：超长拒收。 */
    saveDraft(text) {
        const c = checkDraft(text);
        if (!c.ok) return c;
        this.draft = c.text;
        return { ok: true, reason: null, saved: this._saveDraft() };
    }

    clearDraft() { this.draft = ''; return { ok: true, saved: this._saveDraft() }; }

    /* [R28-BO15] 四个读数出口 + 两个写入出口。视图只调这些，不许自己拼口径。 */
    /** 读设置（带非法格点名）。 */
    setupReadings() {
        const so = setupOf(this.setup);
        return {
            ok: so.ok && this.setupRejected.length === 0,
            setup: this.setup,
            rejected: this.setupRejected,
            line: so.line,
        };
    }
    /** 改设置：任一格非法整单拒（面里 `setSetupOf` 已钉住），合法且非 noop 才落盘。 */
    setSetup(patch) {
        const r = setSetupOf(this.setup, patch);
        if (!r.ok) return r;
        this.setup = r.setup;
        this.setupRejected = [];
        if (!r.noop) { const saved = this._saveSetup(); return Object.assign({}, r, { saved: saved }); }
        return Object.assign({}, r, { saved: null });
    }
    /** 草稿读数（empty / ok / over 三态）。 */
    draftReadings() { return draftOf(this.draft); }
    /** 命中统计（empty / unknown / ok 三态）。 */
    usageReadings() { return usageOf(this.usage, this.profile.slangs); }
    /** 按当前口径排一遍（界面上的预览就是它）。 */
    orderReadings() { return orderOf(this.profile.slangs, this.setup, this.usage); }
    /** 导出：人读摘要 + 机读 JSON。坏档不冒充空表。 */
    exportSetup() { return exportOf(this.profile.slangs, this.draft, this.setup, this.usage); }

    reset() {
        this.profile = { slangs: DEFAULT_SLANGS.slice() };
        this.draft = ''; this.lastCandidates = [];
        /* 恢复默认词表 = 词表回默认，所以旧词表的命中次数也必须清（留着会变成陈旧记录）。
         * 用户自己设的三格设置**不跟着重置**：按钮叫「恢复默认词表」，不是「恢复默认设置」。 */
        this.usage = {};
        this._saveProfile(); this._saveDraft(); this._saveUsage();
        return { ok: true };
    }
    /**
     * [v4.199.0] 换会话：本 App 的读数全是**会话数据**（落盘键按会话隔离），
     * 换会话必须整份重取 —— 与构造走同一条路径（this._load()），
     * 否则 A 会话的『口癖与草稿』会原样留在 B 会话里（v255 的 A5 盯的就是这个口）。
     */
    onChatChanged() {
        this.profile = { slangs: DEFAULT_SLANGS.slice() };
        this.draft = '';
        this.lastCandidates = [];
        /* [R28-BO15] 设置与命中表也是会话数据：不先回默认再 _load，A 会话的设置与命中
         *   次数会原样留在 B 会话里（与 v255 A5 盯口癖串味是同一个坑）。 */
        this.setup = SETUP_DEFAULTS;
        this.setupRejected = [];
        this.usage = {};
        this.storageOk = true;
        this._view = null;
        this._load();
    }

    destroy() { this._view = null; }
}

export { KB_FACE, KB_REJECT, DEFAULT_SLANGS, KB_LIMITS, IME_DRAFT_KEY };
export { SETUP_DEFAULTS };
export { SETUP_KEY, USAGE_KEY, PROFILE_KEY, DRAFT_KEY };
export default KeyboardApp;
