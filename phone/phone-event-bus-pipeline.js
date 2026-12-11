/* ============================================================
 * phone-event-bus-pipeline.js — 跨应用全局数据总线（投递 / 顺序 / 重放 / 隔离 / 诊断）
 * [v4.140.0 · 虚拟手机微内核事件总线、发布订阅与死信队列]
 * [R28-EO14 · 六件事的判据收到 config/state-bus-face.js，本文件只执行它的结论]
 *
 * 这一版治的四件真欠账（修前取证）：
 *   · 重放：history 只进不出 —— 新订阅者拿不到订之前发生的事，死信也不会在有人订阅时补投；
 *   · 顺序：envelope 只有 Date.now() —— 同一毫秒里发两条就再也分不出先后；
 *   · 隔离：on 没有作用域，谁都能订任何类型并收到**所有来源**的事件；订阅者抛错只会
 *     console.error，**每次 emit 都再调它一次**（毒订阅者），没有计数、没有隔离、没有恢复；
 *   · 诊断：telemetry 只有四个读数，按类型计数 / 每订阅者成败与隔离态 / 重放缺口 / 顺序违规全没有。
 *
 * 兼容承诺：`on/off/emit/getBusTelemetry` 的旧调用方式（两参 on、三参 emit）一个字都不用改；
 *   lonsha-bridge 那三个不带作用域的订阅按「宿主级观察者」处理（全收），不会被静默断掉。
 * ============================================================ */
import {
    subscribePlan, publishPlan, replayOf, orderCheck, isolationOf, failOf, busDiagnostics,
    REPLAY_CAP, QUARANTINE_AFTER
} from '../config/state-bus-face.js';

export class PhoneEventBusPipeline {
    constructor(options = {}) {
        this.options = Object.assign({
            maxHistoryLog: 150,
            maxDeadLetters: 50,
            debounceMs: 15,
            /* [R28-EO14] 重放缓冲与隔离阈值也从面上取默认（不在本文件另写一份数）。 */
            replayCap: REPLAY_CAP,
            quarantineAfter: QUARANTINE_AFTER
        }, options);

        this.listeners = new Map(); // eventType -> Set(callback)（旧读数面仍在用）
        this.eventHistory = [];
        this.deadLetters = [];
        this.debounceTimers = new Map();
        /* [R28-EO14] 新增：序号 / 重放缓冲 / 订阅者账 / 按类型计数 / 拒收账 / 隔离账 */
        this.seq = 0;
        this.replayBuffer = [];
        this.replayDropped = 0;
        this.subscribers = [];
        this._sid = 0;
        this.byType = Object.create(null);
        this.rejected = [];
        this.quarantineLog = [];
        this.lastReplay = null;
        this.lastIsolation = null;
    }

    /* ------------------------------------------------------------ 订阅 */
    /**
     * 订阅。
     * @param {string} eventType
     * @param {Function} handler
     * @param {{scope?:string, once?:boolean, replayFrom?:number, crossApp?:boolean, allowedWildcard?:boolean, id?:string}} [opts]
     *   不给 opts 就是**宿主级观察者**（scope = system，全收）—— 既有调用全部落到这一档。
     * @returns {Function} 退订函数（订阅被拒时返回空函数，并把理由记进 this.rejected）
     */
    on(eventType, handler, opts = {}) {
        const o = (opts && typeof opts === 'object') ? opts : {};
        const type = String(eventType === undefined || eventType === null ? '' : eventType).trim();
        const plan = subscribePlan({
            scope: o.scope === undefined ? 'system' : o.scope,
            type: type,
            once: o.once === true,
            replayFrom: o.replayFrom,
            crossApp: o.crossApp === true,
            allowedWildcard: o.allowedWildcard === true
        }, { subscriberId: String(o.id || '') });
        if (!plan.ok || typeof handler !== 'function') {
            const why = plan.ok ? 'no-handler' : plan.reason;
            this.rejected.push({ at: Date.now(), type: type, id: String(o.id || ''), reason: why, line: plan.line });
            if (this.rejected.length > 40) this.rejected.shift();
            return () => {};
        }
        this._sid += 1;
        const rec = {
            id: 'sub-' + String(this._sid),
            label: String(o.id || '') || ('sub-' + String(this._sid)),
            type: plan.type,
            scope: plan.scope,
            once: plan.once,
            crossApp: plan.crossApp,
            handler: handler,
            fails: 0,
            quarantined: false,
            okCount: 0,
            failCount: 0
        };
        this.subscribers.push(rec);
        if (!this.listeners.has(type)) this.listeners.set(type, new Set());
        this.listeners.get(type).add(handler);
        /* 带游标的订阅：**订阅当时就把历史补给它**（这就是「重放」真生效的地方）。
         * 补的时候照样走隔离门与 once，且不碰别人的账。 */
        if (plan.replayFrom !== null) {
            const out = this.replay(plan.replayFrom);
            out.events.forEach((env) => { this._invoke(rec, env); });
        }
        return () => this.off(eventType, handler);
    }

    off(eventType, handler) {
        const type = String(eventType === undefined || eventType === null ? '' : eventType).trim();
        if (this.listeners.has(type)) {
            this.listeners.get(type).delete(handler);
            if (this.listeners.get(type).size === 0) this.listeners.delete(type);
        }
        const before = this.subscribers.length;
        this.subscribers = this.subscribers.filter((r) => r.handler !== handler || r.type !== type);
        return before !== this.subscribers.length;
    }

    /* ------------------------------------------------------------ 发布 */
    emit(eventType, payload = {}, options = {}) {
        const o = (options && typeof options === 'object') ? options : {};
        const plan = publishPlan({
            type: eventType,
            payload: payload,
            originApp: o.originApp
        }, { lastSeq: this.seq, now: Date.now() });
        if (!plan.ok) {
            this.rejected.push({ at: Date.now(), type: String(eventType || ''), id: '', reason: plan.reason, line: plan.line });
            if (this.rejected.length > 40) this.rejected.shift();
            return null;
        }
        this.seq = plan.seq;
        const eventId = 'ev_' + String(plan.seq) + '_' + String(plan.type);
        const envelope = {
            id: eventId,
            type: plan.type,
            payload: plan.payload,
            originApp: plan.originApp,
            timestamp: plan.at,
            seq: plan.seq
        };
        this.eventHistory.push(envelope);
        if (this.eventHistory.length > this.options.maxHistoryLog) {
            this.eventHistory.shift();
        }
        /* 重放入口：进缓冲，超上限丢最旧的，但**丢了几条要说**（diagnostics 里读得到）。 */
        this.replayBuffer.push(envelope);
        while (this.replayBuffer.length > this.options.replayCap) {
            this.replayBuffer.shift();
            this.replayDropped += 1;
        }
        this.byType[plan.type] = (this.byType[plan.type] || 0) + 1;

        /* [v18 · IPC 背压引擎真实接入]（保留原样：被背压丢弃的事件记进读数面，不无声消失） */
        try {
            const lc = window.VirtualPhone?._lifecycleHandle;
            const ipc = lc?.engine?.ipc;
            if (ipc && typeof ipc.publish === 'function') {
                const priority = o.priority || 'normal';
                const pub = ipc.publish(plan.type, envelope, priority);
                if (pub && pub.delivered === false) {
                    window.VirtualPhone._ipcBackpressureRead = {
                        at: Date.now(), type: plan.type, reason: pub.reason,
                        droppedTotal: ipc.droppedEventCount
                    };
                    if (lc.read && lc.read.calls) lc.read.calls.ipcDropped += 1;
                } else if (lc && lc.read && lc.read.calls) {
                    lc.read.calls.ipcPublished += 1;
                }
            }
        } catch (_e) { /* 背压层异常绝不阻断真实投递 */ }

        /* 隔离门：作用域外的不投、被隔离的不投（都记进 lastIsolation 供读数）。 */
        const candidates = this.subscribers.filter((r) => r.type === plan.type || r.type === '*');
        const iso = isolationOf(candidates, envelope);
        this.lastIsolation = iso;
        if (!candidates.length) {
            // 无人订阅，归入死信队列观察（有人订阅后可从缓冲重放补投）
            this.deadLetters.push(envelope);
            if (this.deadLetters.length > this.options.maxDeadLetters) this.deadLetters.shift();
            return eventId;
        }
        const byId = new Map(candidates.map((r) => [r.id, r]));
        for (const picked of iso.deliver) {
            const rec = byId.get(picked.id);
            if (!rec) continue;
            this._invoke(rec, envelope);
        }
        return eventId;
    }

    /* ------------------------------------------------------------ 派发一个（隔离 / once / 失败计数都在这） */
    _invoke(rec, envelope) {
        if (!rec || rec.quarantined === true) return 'skipped';
        let outcome = 'ok';
        try {
            rec.handler(envelope.payload, {
                id: envelope.id, type: envelope.type, seq: envelope.seq,
                at: envelope.timestamp, originApp: envelope.originApp
            });
            rec.okCount = (rec.okCount || 0) + 1;
        } catch (err) {
            const f = failOf(rec, { after: this.options.quarantineAfter });
            rec.fails = f.fails;
            rec.quarantined = f.quarantined;
            rec.failCount = (rec.failCount || 0) + 1;
            if (f.justQuarantined) {
                this.quarantineLog.push({ at: envelope.timestamp, id: rec.label, fails: f.fails, line: f.line });
                if (this.quarantineLog.length > 20) this.quarantineLog.shift();
            }
            outcome = 'failed';
            console.error('[PhoneEventBus] 派发异常 [' + String(envelope.type) + '] ' + String(rec.label) + '：'
                + String((err && err.message) || err) + '（' + f.line + '）');
        }
        if (rec.once === true) this.off(rec.type, rec.handler);
        return outcome;
    }

    /* ------------------------------------------------------------ 重放 */
    /** 从一个游标之后把缓冲里的事件交出来（读的人自己决定投给谁）。 */
    replay(cursor, opts) {
        const out = replayOf(this.replayBuffer, cursor === undefined ? null : cursor, opts || {});
        this.lastReplay = out;
        return out;
    }

    /* ------------------------------------------------------------ 诊断 */
    /** 六块诊断（按类型 / 订阅者 / 死信 / 重放 / 顺序 / 拒收），判据在面上。 */
    busFace() {
        const order = orderCheck(this.replayBuffer);
        const replayFace = this.lastReplay
            ? { state: this.lastReplay.state, line: this.lastReplay.line }
            : {
                state: 'ok',
                line: '缓冲 ' + String(this.replayBuffer.length) + ' 条（已丢 ' + String(this.replayDropped)
                    + ' 条）/ 本会话还没有人重放过（不是「没有缺口」）'
            };
        const face = busDiagnostics({
            byType: this.byType,
            subscribers: this.subscribers,
            deadLetters: this.deadLetters.length,
            replay: replayFace,
            order: { state: order.state, line: order.line }
        });
        return Object.assign({}, face, {
            at: Date.now(),
            seq: this.seq,
            order: order,
            replay: replayFace,
            quarantined: this.quarantineLog.slice(-5),
            rejected: this.rejected.slice(-5),
            isolation: this.lastIsolation
                ? { delivered: this.lastIsolation.delivered, line: this.lastIsolation.line }
                : null
        });
    }

    getBusTelemetry() {
        return {
            activeEventTypes: Array.from(this.listeners.keys()),
            historyCount: this.eventHistory.length,
            deadLetterCount: this.deadLetters.length,
            recentEvents: this.eventHistory.slice(-10),
            /* [R28-EO14] 新读数（旧字段一个不动） */
            seq: this.seq,
            subscriberCount: this.subscribers.length,
            quarantinedCount: this.subscribers.filter((r) => r.quarantined === true).length,
            replayBufferCount: this.replayBuffer.length,
            replayDropped: this.replayDropped,
            rejectedCount: this.rejected.length
        };
    }
}

export default PhoneEventBusPipeline;
if (typeof globalThis !== 'undefined') { globalThis.PhoneEventBusPipeline = PhoneEventBusPipeline; }
if (typeof window !== 'undefined') { window.PhoneEventBusPipeline = PhoneEventBusPipeline; }
if (typeof module !== 'undefined' && module.exports) { module.exports = PhoneEventBusPipeline; }