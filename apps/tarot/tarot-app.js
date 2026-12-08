/* ========================================================
 * 塔罗 (Tarot) App — 应用控制器
 * 纯本地抽牌 + 存档; AI 解读通过剧情自然输出 (<TAROT> 协议注入)
 * ======================================================== */
'use strict';
import { SPREADS, drawCards, buildTarotInjection } from './tarot-data.js';
import { TarotView } from './tarot-view.js';
/* [R27-X12] 结果回填纯面：`outcome-face.js`（改判留痕 + 未回填≠未应验）。 */
import { applyOutcome, outcomeSelfCheck } from './outcome-face.js';

export class TarotApp {
    constructor(phoneShell, storage) {
        this.phoneShell = phoneShell;
        this.storage = storage;
        this.KEY = 'ruby_tarot_history';
        this.history = [];
        this.currentDraw = null;
        this.view = new TarotView(this);
        this._load();
        /* [R27-X12] 装配点自检：结果态互斥 / 未回填≠未应验 / 改判留痕。 */
        try {
            const oc = outcomeSelfCheck();
            if (oc && Array.isArray(oc.problems) && oc.problems.length) {
                console.warn('[RubyPhone] R27-X12 塔罗结果回填自检未过：', oc.problems);
            }
        } catch (e) { /* 自检失败不阻断首屏 */ }
    }

    _load() {
        try {
            const raw = this.storage?.get?.(this.KEY);
            if (raw) this.history = typeof raw === 'string' ? JSON.parse(raw) : (Array.isArray(raw) ? raw : []);
        } catch (e) { this.history = []; }
    }

    _save() {
        try {
            this.storage?.set?.(this.KEY, JSON.stringify(this.history.slice(0, 50)));
        } catch (e) { /* 忽略 */ }
    }

    // 执行一次抽牌
    performDraw(spreadKey, question = '') {
        const draw = drawCards(spreadKey, {});
        this.currentDraw = { ...draw, question: String(question || '').trim(), at: Date.now() };
        // 存档 (不含 position 引用, 便于序列化)
        this.history.unshift({
            at: this.currentDraw.at,
            question: this.currentDraw.question,
            spread: draw.spread.name,
            cards: draw.cards.map(c => ({ key: c.key, name: c.name, reversed: c.reversed, up: c.reversed ? c.down : c.up, position: c.position.label }))
        });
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