/* ========================================================
 * 塔罗 (Tarot) App — 应用控制器
 * 纯本地抽牌 + 存档; AI 解读通过剧情自然输出 (<TAROT> 协议注入)
 * ======================================================== */
'use strict';
import { SPREADS, drawCards, buildTarotInjection } from './tarot-data.js';
import { TarotView } from './tarot-view.js';
/* [R27-X12] 结果回填纯面：`outcome-face.js`（改判留痕 + 未回填≠未应验）。 */
import { applyOutcome, outcomeSelfCheck } from './outcome-face.js';
/* [R28-BO12] 占卜日志闭环面：抽牌记账 / 摆位摘要 / 日志归一化 / 单条回看 / 分享文本 / 存档往返。 */
import {
    LOG_VERSION, logDraw, logRowsOf, reviewOf, shareTextOf,
    spreadNoteOf, serializeLog, parseLog, logLine, logSelfCheck,
} from './tarot-log-face.js';

export class TarotApp {
    constructor(phoneShell, storage) {
        this.phoneShell = phoneShell;
        this.storage = storage;
        this.KEY = 'ruby_tarot_history';
        this.history = [];
        this.currentDraw = null;
        /* [R28-BO12] 存档是不是坏的（坏 JSON ≠ 没抽过，页面要分得开）。 */
        this._logBad = false;
        this.view = new TarotView(this);
        this._load();
        /* [R27-X12] 装配点自检：结果态互斥 / 未回填≠未应验 / 改判留痕。 */
        try {
            const oc = outcomeSelfCheck();
            if (oc && Array.isArray(oc.problems) && oc.problems.length) {
                console.warn('[RubyPhone] R27-X12 塔罗结果回填自检未过：', oc.problems);
            }
        } catch (e) { /* 自检失败不阻断首屏 */ }
        /* [R28-BO12] 日志面自检：六件事各跑一遍最小路径，问题进 console 而不是静默。 */
        try {
            this._logSurface = logSelfCheck();
            if (!this._logSurface || !this._logSurface.ok) {
                console.warn('[RubyPhone] R28-BO12 塔罗日志自检未过：', this._logSurface && this._logSurface.problems);
            }
        } catch (e) { this._logSurface = null; }
    }
    _load() {
        /* [R28-BO12] 读档走日志面的 parseLog：坏 JSON 记成 _logBad，
           不静默当成「没抽过」（两者在页面上必须不同形）。 */
        try {
            const raw = this.storage?.get?.(this.KEY);
            const parsed = parseLog(raw);
            this.history = parsed.state.entries;
            this._logBad = parsed.ok === false;
        } catch (e) { this.history = []; this._logBad = true; }
    }
    _save() {
        try {
            /* [R28-BO12] 落盘前归一化（脏条目不进存档），上限由 serializeLog 内的归一化统一裁。 */
            this.storage?.set?.(this.KEY, serializeLog({ version: LOG_VERSION, entries: this.history }));
        } catch (e) { /* 忽略 */ }
    }
    /** [R28-BO12] 当前日志状态（history 是唯一真源，这里只是包一层给面用）。 */
    _logState() { return { version: LOG_VERSION, entries: this.history }; }
    /** 日志读数（新→旧，含待观察条数与裁掉的条数）。 */
    logOverview() { return logRowsOf(this._logState()); }
    /** 单条回看（逐张牌 + 结果行 + 摆位摘要）。 */
    logReview(index) { return reviewOf(this._logState(), index); }
    /** 单条分享文本（确定性 + 校验位）；越界时回的是面的说明行。 */
    logShare(index) { return shareTextOf(this._logState(), index); }
    /** 某条日志的摆位摘要（坐标缺失如实回落网格）。 */
    logSpreadNote(index) {
        const i = Number(index);
        if (!Number.isInteger(i) || i < 0 || i >= this.history.length) return null;
        const entry = this.history[i];
        const spreadDef = SPREADS[entry.spread] || null;
        return spreadNoteOf(entry, spreadDef ? spreadDef.positions : null);
    }
    /** 一行日志读数（给页面标题用）。 */
    logLineText() { return logLine(this._logState()); }
    /** 存档是否坏过（坏 JSON 与空日志不同形）。 */
    logBroken() { return this._logBad === true; }
    // 执行一次抽牌
    performDraw(spreadKey, question = '') {
        const draw = drawCards(spreadKey, {});
        this.currentDraw = { ...draw, question: String(question || '').trim(), at: Date.now() };
        /* [R28-BO12] 记账走日志面：拒绝空抽（cards-empty）、无问题写「未写问题」、
           归一化与上限裁剪都在面里做，并把裁掉的条数报出来。存档仍复用同键。 */
        const rec = logDraw(this._logState(), draw, { at: this.currentDraw.at, question: this.currentDraw.question });
        if (rec.ok) {
            this.history = rec.state.entries;
            this.droppedLast = rec.dropped;
        } else {
            this.droppedLast = 0;
        }
        this._save();
        return this.currentDraw;
    }

    // [R27-X12] 回填/改判某条历史的结果（应验 / 未应验 / 判不了 / 待观察）：
    //   改判留痕、旧值保留；越界返回 null。存储复用同键 `ruby_tarot_history`（无需新键）。
    setOutcome(index, next) {
        const i = Number(index);
        if (!Number.isInteger(i) || i < 0 || i >= this.history.length) return null;
        this.history[i] = applyOutcome(this.history[i], next, Date.now());
        this._save();
        return this.history[i];
    }

    // 生成给 AI 的解读提示 (<TAROT> 注入)
    buildInjection() {
        if (!this.currentDraw) return '';
        return buildTarotInjection(this.currentDraw);
    }

    onChatChanged() {
        // [v2.23.0] 换会话重绑：清空内存态并按新会话键重新载入抽牌历史。
        this.history = [];
        this.currentDraw = null;
        this._load();
    }

    render() {
        if (!this.phoneShell?.setContent) return;
        this.view.render();
    }
}