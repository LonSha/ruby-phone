import { numOrNull } from './num-gate.js';
/**
 * config/state-bus-face.js — R28-EO14 跨应用状态总线的**判据面**（纯函数，六件事）
 *
 * 这一包治的欠债（先取证，再动手）：
 *   phone/phone-event-bus-pipeline.js 一直活着（index.js 造了一份挂到 VirtualPhone.eventBus，
 *   apps/memory/lonsha-bridge.js 真订阅了三个类型），但它只做了两件半 ——
 *   **订阅**（on/off）、**投递**（emit + 死信队列）、**半份读数**（getBusTelemetry）。
 *   全仓 grep 过，下面四件没有一处活判据：
 *     · 重放：history 只进不出，新订阅者拿不到订之前发生的事，死信也不会在有人订阅时补投；
 *     · 顺序：没有序号，envelope 只有 Date.now —— 同一毫秒内多个事件根本分不出先后；
 *     · 隔离：`on` 没有作用域，谁都能订任何类型并收到**所有来源**的事件（originApp 只是标签，
 *       不是门）；订阅者抛错只会 console.error，**每次 emit 都再调它一次**（毒订阅者），
 *       没有任何计数、没有隔离、没有恢复；
 *     · 诊断：telemetry 只有「活跃类型 / 历史条数 / 死信条数 / 最近十条」，
 *       按类型计数、每订阅者的成败与隔离态、重放缺口、顺序违规全都没有。
 *
 * 本面只回答「该不该准入 / 该不该投 / 重放到哪 / 顺序对不对 / 谁能收到 / 现在什么状况」，
 * 一个副作用都不做（不碰 DOM、不碰 storage、不读墙钟：时间一律从入参来）。
 */

/* ---------------------------------------------------------------- 常量 */
/* 作用域有两类：
 *   · **角色**（system / host）—— 宿主级、桥级观察者，全收（既有 lonsha-bridge 就是这一档）；
 *   · **App id**（wechat / album / …）—— 只收自己作用域的事件 + system 广播，跨-app 要显式声明。
 * 为什么不再用一个只有三四个值的闭集：第一版把作用域写成 ['app','system','host']，
 *   于是 `scope:'wechat'` 被整体拒掉 —— App 自报作用域反而订不上（冒烟当场抓到），
 *   那不是隔离，是把订阅者静默挡在门外。 */
export const BUS_ROLES = Object.freeze(['system', 'host']);
/** App 作用域的形状（小写字母数字，允许 _ 与 -，2~32 位）。 */
export const APP_SCOPE_RE = /^[a-z0-9][a-z0-9_-]{1,31}$/;
/** 同一订阅者连续失败到这个数就隔离（隔离 = 不再派发给它，但账仍在）。 */
export const QUARANTINE_AFTER = 3;
/** 重放缓冲上限：超了就丢最旧的，但**丢了几条要说**。 */
export const REPLAY_CAP = 120;
/** 一次重放最多投递多少条（订阅者被历史淹掉也是事故）。 */
export const REPLAY_MAX_DELIVER = 50;
/** 重放游标落后超过这个数就判「有缺口」，不许装作连续。 */
export const REPLAY_GAP_TOLERANCE = 8;
/** 每类型诊断里留多少个最近事件的类型名（防止读数面自己吃内存）。 */
export const DIAG_TYPE_CAP = 40;

function isPlain(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
function listOf(v) { return Array.isArray(v) ? v : []; }
function str(v) { return typeof v === 'string' ? v : (v === null || v === undefined ? '' : String(v)); }
function numOr(v) {
    /* [R29 收口] 纯转发到全仓唯一实现。原写法把 [] 读成 0、true 读成 1、'  ' 读成 0，
     *   而在读数面上「没给」与「给了 0」处置相反。 */
    return numOrNull(v);
}
function intOr(v, fallback) {
    const n = numOr(v);
    return n === null ? fallback : Math.floor(n);
}

/* ---------------------------------------------------------------- 一、订阅 */
/**
 * 订阅准入：谁、订什么、从哪儿开始。
 *
 * 拒绝不合法的一律给理由（不接受 `unknown` 当借口静默放行）：
 *   · 没有 scope，或 scope 不在 BUS_SCOPES 里 —— 谁都能订的就是**没有隔离**；
 *   · 类型为空串；
 *   · 通配 `*` 必须显式 allowedWildcard（默认不许：一个订阅者收全宇宙的事件正是本包要治的）；
 *   · replayFrom 给了却不是非负整数 —— 不许拿 NaN 当「从头」。
 *
 * @param {{scope?:string, type?:string, once?:boolean, replayFrom?:number, crossApp?:boolean, allowedWildcard?:boolean}} req
 * @param {{subscriberId?:string}} [ctx]
 * @returns `{ok, reason, scope, type, once, replayFrom, crossApp, line}`
 */
export function subscribePlan(req, ctx) {
    const r = isPlain(req) ? req : {};
    const scope = str(r.scope).trim();
    const type = str(r.type).trim();
    const who = str(ctx && ctx.subscriberId) || 'anonymous';
    const reject = function (reason, line) {
        return {
            ok: false, reason: reason, scope: scope, type: type, once: false,
            replayFrom: null, crossApp: false,
            line: '订阅被拒（' + who + '）：' + line
        };
    };
    if (!scope) return reject('no-scope', '没声明作用域。谁都能订任何类型 = 没有隔离，这一包正是来治它的');
    const isRole = BUS_ROLES.indexOf(scope) !== -1;
    if (!isRole && !APP_SCOPE_RE.test(scope)) {
        return reject('bad-scope', '作用域 ' + scope + ' 既不是角色（' + BUS_ROLES.join(' / ')
            + '）也不是合法 App id（小写字母数字，可带 _ 与 -，2~32 位）');
    }
    if (!type) return reject('no-type', '没给事件类型');
    if (type === '*' && r.allowedWildcard !== true) {
        return reject('wildcard-not-allowed', '通配 * 要显式声明 allowedWildcard（默认不许一个订阅者收全宇宙）');
    }
    const rawFrom = r.replayFrom;
    let replayFrom = null;
    if (rawFrom !== undefined && rawFrom !== null && rawFrom !== '') {
        const n = numOr(rawFrom);
        if (n === null || n < 0 || Math.floor(n) !== n) {
            return reject('bad-replay-from', 'replayFrom 必须是非负整数（不能拿 NaN / -1 当「从头」）');
        }
        replayFrom = n;
    }
    const once = r.once === true;
    const crossApp = r.crossApp === true;
    const parts = ['订阅 ' + type + '（作用域 ' + scope + '）'];
    if (once) parts.push('只收第一条');
    if (replayFrom !== null) parts.push('从序号 ' + String(replayFrom) + ' 之后补历史');
    if (crossApp) parts.push('声明了跨 App 接收（会单独计数，不是免费通行）');
    const scopeKind = isRole ? 'role' : 'app';
    const partsAll = parts.slice();
    partsAll.push(scopeKind === 'role' ? '这是宿主级观察者（全收）' : '这是 App 作用域（跨 App 默认不收）');
    return {
        ok: true, reason: 'ok', scope: scope, scopeKind: scopeKind, type: type, once: once,
        replayFrom: replayFrom, crossApp: crossApp,
        line: partsAll.join('，')
    };
}

/* ---------------------------------------------------------------- 二、发布 */
/**
 * 发布准入 + 分配序号（顺序的唯一真源）。
 *
 * 为什么要自己发号：envelope 原来只有 `Date.now()`，同一毫秒里发两条就再也分不出先后，
 * 而「谁先谁后」正是状态总线的语义本身。序号单调 +1 之后，顺序有判据、重放有游标。
 *
 * @param {{type?:string, payload?:any, originApp?:string, seq?:number, at?:number}} envelope
 * @param {{lastSeq?:number, now?:number, allowEmptyPayload?:boolean}} [ctx]
 * @returns `{ok, reason, type, originApp, seq, at, payload, line}`
 */
export function publishPlan(envelope, ctx) {
    const e = isPlain(envelope) ? envelope : {};
    const c = isPlain(ctx) ? ctx : {};
    const type = str(e.type).trim();
    const origin = str(e.originApp).trim() || 'system';
    const last = intOr(c.lastSeq, 0);
    const now = numOr(c.now);
    const reject = function (reason, line) {
        return { ok: false, reason: reason, type: type, originApp: origin, seq: null, at: now, payload: null, line: line };
    };
    if (!type) return reject('no-type', '发布被拒：没给事件类型（无类型事件进历史只会污染重放）');
    if (e.payload !== undefined && e.payload !== null && !isPlain(e.payload) && !Array.isArray(e.payload)) {
        return reject('bad-payload', '发布被拒：payload 必须是对象或数组（收到 ' + typeof e.payload + '，不是事件该有的形状）');
    }
    const payload = isPlain(e.payload) ? e.payload : (Array.isArray(e.payload) ? e.payload : {});
    const seq = last + 1;
    return {
        ok: true,
        reason: 'ok',
        type: type,
        originApp: origin,
        seq: seq,
        at: now,
        payload: payload,
        line: '发布 #' + String(seq) + ' ' + type + '（来源 ' + origin + '）'
    };
}

/* ---------------------------------------------------------------- 三、重放 */
/**
 * 重放：从一个游标之后把缓冲里的事件按序号交出来。
 *
 * 三条不许含混的：
 *   ① **缺口不许装作连续**：游标落后太多（缓冲里最早那条都比它大很多），就要报 gap，
 *      让调用方知道「中间丢了一段」，而不是以为拿到的是全部；
 *   ② **重复不重复投**：同一个 seq 只投一次（重连时最容易犯的错是补了两次）；
 *   ③ **一次不淹人**：超过 REPLAY_MAX_DELIVER 就截断，并且说清截了多少。
 *
 * @param {Array} buffer 缓冲里的事件（乱序也接受，内部按 seq 排）
 * @param {number|null} cursor 订阅者最后确认收到的 seq（null = 从头）
 * @param {{maxDeliver?:number, gapTolerance?:number}} [opts]
 * @returns `{state, events, count, dropped, gap, cursorFrom, cursorTo, line}`
 */
export function replayOf(buffer, cursor, opts) {
    const o = isPlain(opts) ? opts : {};
    const list = listOf(buffer).filter(function (x) { return isPlain(x) && numOr(x.seq) !== null; });
    const maxDeliver = intOr(o.maxDeliver, REPLAY_MAX_DELIVER);
    const tolerance = intOr(o.gapTolerance, REPLAY_GAP_TOLERANCE);
    const from = numOr(cursor);
    if (!list.length) {
        return {
            state: 'empty', events: [], count: 0, dropped: 0, gap: 0,
            cursorFrom: from, cursorTo: null,
            line: '缓冲里没有可重放的事件（不是「都投过了」）'
        };
    }
    const sorted = list.slice().sort(function (a, b) { return numOr(a.seq) - numOr(b.seq); });
    const seen = Object.create(null);
    const unique = [];
    sorted.forEach(function (ev) {
        const s = numOr(ev.seq);
        if (seen[s]) return;
        seen[s] = true;
        unique.push(ev);
    });
    const deduped = sorted.length - unique.length;
    const earliest = numOr(unique[0].seq);
    const gap = (from === null) ? 0 : Math.max(0, earliest - from - 1);
    const isGap = gap > tolerance;
    const wanted = unique.filter(function (ev) {
        const s = numOr(ev.seq);
        return from === null ? true : s > from;
    });
    const capped = wanted.length > maxDeliver ? wanted.slice(wanted.length - maxDeliver) : wanted;
    const dropped = wanted.length - capped.length;
    const cursorTo = capped.length ? numOr(capped[capped.length - 1].seq) : from;
    let state = 'ok';
    if (isGap) state = 'gap';
    if (!capped.length) state = 'nothing-new';
    const parts = [];
    if (state === 'nothing-new') parts.push('没有比游标 ' + String(from) + ' 更新的事件');
    else parts.push('重放 ' + String(capped.length) + ' 条（#' + String(numOr(capped[0].seq)) + ' 到 #' + String(cursorTo) + '）');
    if (dropped > 0) parts.push('超出单次上限，最早的 ' + String(dropped) + ' 条没投');
    if (isGap) parts.push('缓冲里最早只剩 #' + String(earliest) + '，中间缺了 ' + String(gap) + ' 条（不许当作连续）');
    if (deduped > 0) parts.push('缓冲里有 ' + String(deduped) + ' 条重复序号（只投一次）');
    return {
        state: state, events: capped, count: capped.length, dropped: dropped,
        gap: gap, gapIsReal: isGap, cursorFrom: from, cursorTo: cursorTo,
        line: parts.join('；')
    };
}

/* ---------------------------------------------------------------- 四、顺序 */
/**
 * 顺序判据：序号严格递增、无重复、无空洞；时间戳**不许**当顺序依据。
 *
 * @param {Array} envelopes
 * @returns `{state, violations, seqs, line}` violations 每项 `{code, seq, prevSeq, line}`
 */
export function orderCheck(envelopes) {
    const list = listOf(envelopes).filter(function (x) { return isPlain(x); });
    const violations = [];
    const seqs = [];
    let prev = null;
    list.forEach(function (ev, i) {
        const seq = numOr(ev.seq);
        if (seq === null) {
            violations.push({ code: 'no-seq', seq: null, prevSeq: prev, line: '第 ' + String(i + 1) + ' 条没有序号（没有序号就没有顺序）' });
            return;
        }
        if (prev !== null && seq === prev) {
            violations.push({ code: 'duplicate', seq: seq, prevSeq: prev, line: '序号 #' + String(seq) + ' 重复出现' });
        } else if (prev !== null && seq < prev) {
            violations.push({ code: 'out-of-order', seq: seq, prevSeq: prev, line: '序号从 #' + String(prev) + ' 退回到 #' + String(seq) + '（乱序）' });
        } else if (prev !== null && seq > prev + 1) {
            violations.push({ code: 'hole', seq: seq, prevSeq: prev, line: '序号从 #' + String(prev) + ' 跳到 #' + String(seq) + '（中间缺 ' + String(seq - prev - 1) + ' 条）' });
        }
        seqs.push(seq);
        prev = seq;
    });
    const state = !list.length ? 'empty' : (violations.length ? 'broken' : 'ok');
    const line = state === 'empty'
        ? '没有事件可查顺序'
        : (state === 'ok'
            ? ('顺序正常：' + String(seqs.length) + ' 条，# ' + String(seqs[0]) + ' 到 #' + String(seqs[seqs.length - 1]) + '（按序号排，不看时间戳）')
            : ('顺序有 ' + String(violations.length) + ' 处问题，第一条：' + violations[0].line));
    return { state: state, violations: violations, seqs: seqs, line: line };
}

/* ---------------------------------------------------------------- 五、隔离 */
/**
 * 谁能收到这条：作用域门 + 毒订阅者隔离。
 *
 * 三条：
 *   ① 同作用域（scope === originApp）可收；`system` 广播谁都能收；
 *   ② 跨作用域**默认不收** —— 要收必须订阅时显式 crossApp（诊断里单独计数，不是免费通行）；
 *   ③ 被隔离（连续失败到 QUARANTINE_AFTER）的订阅者**不再派发**，但账仍在、可恢复；
 *      失败计数**永远不写成成功**。
 *
 * @param {Array} subscribers 每项 `{id, scope, type, once, crossApp, fails, quarantined}`
 * @param {{type?:string, originApp?:string}} envelope
 * @returns `{deliver, skipped, delivered, line}` deliver / skipped 都是订阅者记录数组
 */
export function isolationOf(subscribers, envelope) {
    const subs = listOf(subscribers).filter(function (x) { return isPlain(x); });
    const e = isPlain(envelope) ? envelope : {};
    const origin = str(e.originApp).trim() || 'system';
    const deliver = [];
    const skipped = [];
    subs.forEach(function (sub) {
        const scope = str(sub.scope).trim();
        const crossApp = sub.crossApp === true;
        const sameScope = scope === origin;
        const broadcast = origin === 'system';
        /* system / host 是**特权观察者**（宿主级、桥级）：全收。
         * 这一条不是给开胃菜 —— 既有的 lonsha-bridge 三个订阅就是不带作用域的宿主级订阅，
         * 默认把它们判成「app 作用域」会让真订阅者静默收不到事件（那是比不做隔离更坏的错）。 */
        const privileged = scope === 'system' || scope === 'host';
        if (sub.quarantined === true) {
            skipped.push(Object.assign({}, sub, { why: 'quarantined' }));
            return;
        }
        if (sameScope || broadcast || privileged) {
            deliver.push(Object.assign({}, sub, { why: sameScope ? 'same-scope' : (broadcast ? 'broadcast' : 'privileged') }));
            return;
        }
        if (crossApp) {
            deliver.push(Object.assign({}, sub, { why: 'cross-app-declared' }));
            return;
        }
        skipped.push(Object.assign({}, sub, { why: 'scope' }));
    });
    const quarantined = skipped.filter(function (x) { return x.why === 'quarantined'; }).length;
    const outScope = skipped.filter(function (x) { return x.why === 'scope'; }).length;
    const crossCount = deliver.filter(function (x) { return x.why === 'cross-app-declared'; }).length;
    const parts = ['投 ' + String(deliver.length) + ' 个订阅者'];
    if (outScope) parts.push('作用域外 ' + String(outScope) + ' 个（默认不投）');
    if (crossCount) parts.push('其中跨 App 声明 ' + String(crossCount) + ' 个');
    if (quarantined) parts.push('已隔离 ' + String(quarantined) + ' 个（不投，但账还在）');
    return { deliver: deliver, skipped: skipped, delivered: deliver.length, line: parts.join('；') };
}

/* ---------------------------------------------------------------- 六、隔离态推进 */
/**
 * 订阅者失败一次之后，它现在是什么态（这一支是「隔离」真生效的地方）。
 *
 * @param {{fails?:number, quarantined?:boolean}} sub
 * @param {{after?:number}} [opts]
 * @returns `{fails, quarantined, justQuarantined, recoverable, line}`
 */
export function failOf(sub, opts) {
    const o = isPlain(opts) ? opts : {};
    const s = isPlain(sub) ? sub : {};
    const after = intOr(o.after, QUARANTINE_AFTER);
    const prev = intOr(s.fails, 0);
    const fails = prev + 1;
    const wasQuarantined = s.quarantined === true;
    const quarantined = wasQuarantined || fails >= after;
    const justQuarantined = quarantined && !wasQuarantined;
    const line = justQuarantined
        ? ('连续失败 ' + String(fails) + ' 次，已隔离：不再派发给它（账留着，修好后可恢复）')
        : (quarantined
            ? ('仍在隔离中（累计失败 ' + String(fails) + ' 次）')
            : ('失败 ' + String(fails) + ' 次，还没到 ' + String(after) + ' 次（仍会派发）'));
    return { fails: fails, quarantined: quarantined, justQuarantined: justQuarantined, recoverable: quarantined, line: line };
}

/* ---------------------------------------------------------------- 七、诊断 */
/**
 * 诊断汇总：按类型计数 + 每订阅者的成败与隔离态 + 死信 + 重放缺口 + 顺序违规。
 *
 * @param {{byType?:object, subscribers?:Array, deadLetters?:number, history?:Array, replay?:object, order?:object}} raw
 * @returns `{state, rows, counts, line}`
 */
export function busDiagnostics(raw) {
    const r = isPlain(raw) ? raw : {};
    const byType = isPlain(r.byType) ? r.byType : null;
    const subs = listOf(r.subscribers).filter(function (x) { return isPlain(x); });
    const dead = numOr(r.deadLetters);
    const rows = [];
    if (!byType) {
        rows.push({ kind: 'types', line: '按类型计数：读不到（不是「一个类型都没有」）' });
    } else {
        const keys = Object.keys(byType).sort(function (a, b) {
            return (numOr(byType[b]) || 0) - (numOr(byType[a]) || 0);
        });
        const capped = keys.slice(0, DIAG_TYPE_CAP);
        rows.push({
            kind: 'types',
            line: keys.length
                ? ('按类型：' + String(keys.length) + ' 种，最多的是 ' + capped.slice(0, 3).map(function (k) {
                    return k + ' ' + String(numOr(byType[k]));
                }).join(' / ') + (keys.length > DIAG_TYPE_CAP ? ('（只列前 ' + String(DIAG_TYPE_CAP) + ' 种）') : ''))
                : '按类型：还没有事件'
        });
    }
    const quarantined = subs.filter(function (s) { return s.quarantined === true; });
    const failing = subs.filter(function (s) { return !s.quarantined && (numOr(s.fails) || 0) > 0; });
    rows.push({
        kind: 'subscribers',
        line: '订阅者：' + String(subs.length) + ' 个'
            + (quarantined.length ? ('，其中已隔离 ' + String(quarantined.length) + ' 个（' + quarantined.map(function (s) { return str(s.id) || '无名'; }).join(' / ') + '）') : '')
            + (failing.length ? ('，有过失败但未隔离 ' + String(failing.length) + ' 个') : '')
    });
    rows.push({
        kind: 'deadLetters',
        line: '死信：' + (dead === null ? '读不到（不是「零死信」）' : (String(dead) + ' 条（无人订阅时进这里，重放时可以补投）'))
    });
    const replay = isPlain(r.replay) ? r.replay : null;
    rows.push({
        kind: 'replay',
        line: replay
            ? ('重放：' + str(replay.line || '读不到缺口读数的形状'))
            : '重放：没有读数（不是「没有缺口」）'
    });
    const order = isPlain(r.order) ? r.order : null;
    rows.push({
        kind: 'order',
        line: order
            ? ('顺序：' + str(order.line || '读不到顺序读数的形状'))
            : '顺序：没有读数（不是「顺序正常」）'
    });
    const state = (!byType && dead === null && !subs.length) ? 'unknown'
        : ((quarantined.length || (order && order.state === 'broken') || (replay && replay.state === 'gap')) ? 'warn' : 'ok');
    const line = state === 'unknown'
        ? '总线诊断读不到（不是「一切正常」）'
        : (state === 'warn'
            ? ('总线有 ' + String(quarantined.length) + ' 个隔离订阅者 / 顺序 ' + (order ? order.state : 'unknown') + ' / 重放 ' + (replay ? replay.state : 'unknown'))
            : ('总线正常：' + String(subs.length) + ' 个订阅者，没有隔离，顺序 ' + (order ? order.state : 'unknown')));
    return { state: state, rows: rows, counts: { subscribers: subs.length, quarantined: quarantined.length, failing: failing.length, deadLetters: dead }, line: line };
}

/* ---------------------------------------------------------------- 自检 */
/**
 * 自检：只验纯逻辑，不碰 DOM / storage / 真计时器。
 * @returns `{ok, bad, sample}`
 */
export function stateBusSelfCheck() {
    const bad = [];
    const ok = function (cond, msg) { if (!cond) bad.push(msg); };

    /* A 订阅准入 */
    const s1 = subscribePlan({ scope: 'app', type: 'phone:openApp' }, { subscriberId: 'wechat' });
    ok(s1.ok === true && s1.scope === 'app', 'A1 合法订阅准入');
    ok(subscribePlan({ type: 'x' }).reason === 'no-scope', 'A2 没作用域就拒（谁都能订 = 没有隔离）');
    ok(subscribePlan({ scope: 'Bad Scope!', type: 'x' }).reason === 'bad-scope', 'A3 既不是角色也不是 App id 的作用域拒');
    ok(subscribePlan({ scope: 'wizard', type: 'x' }).scopeKind === 'app', 'A9 App 自报作用域能订上（第一版在这里把订阅者挡在门外）');
    ok(subscribePlan({ scope: 'app', type: '' }).reason === 'no-type', 'A4 空类型拒');
    ok(subscribePlan({ scope: 'app', type: '*' }).reason === 'wildcard-not-allowed', 'A5 通配默认不许');
    ok(subscribePlan({ scope: 'app', type: '*', allowedWildcard: true }).ok === true, 'A6 显式声明才许通配');
    ok(subscribePlan({ scope: 'app', type: 'x', replayFrom: 'abc' }).reason === 'bad-replay-from', 'A7 坏游标拒（不拿 NaN 当从头）');
    const sOnce = subscribePlan({ scope: 'app', type: 'x', once: true, replayFrom: 4 });
    ok(sOnce.once === true && sOnce.replayFrom === 4, 'A8 once 与 replayFrom 都记进计划');

    /* B 发布与序号 */
    const p1 = publishPlan({ type: 'daily_life_event', payload: { a: 1 }, originApp: 'wechat' }, { lastSeq: 7, now: 1000 });
    ok(p1.ok === true && p1.seq === 8, 'B1 序号单调 +1（顺序的唯一真源）');
    ok(p1.originApp === 'wechat' && p1.at === 1000, 'B2 来源与时刻照原样带上');
    ok(publishPlan({ type: '' }).reason === 'no-type', 'B3 空类型拒');
    ok(publishPlan({ type: 'x', payload: 'string' }).reason === 'bad-payload', 'B4 非对象 payload 拒');
    const p2 = publishPlan({ type: 'x', payload: null }, { lastSeq: 0 });
    ok(p2.ok === true && isPlain(p2.payload), 'B5 空 payload 规整成空对象（不是 null）');
    ok(publishPlan({ type: 'x' }, { lastSeq: 3 }).seq === 4, 'B6 序号不跳号');

    /* C 重放 */
    const buf = [1, 2, 3, 4, 5].map(function (n) { return { seq: n, type: 't' + n }; });
    const r1 = replayOf(buf, 2);
    ok(r1.state === 'ok' && r1.count === 3 && r1.events[0].seq === 3, 'C1 从游标之后补');
    ok(r1.cursorTo === 5, 'C2 游标推到投递的最后一条');
    const r2 = replayOf(buf, 5);
    ok(r2.state === 'nothing-new' && r2.count === 0, 'C3 没有新的就说没有新的');
    const r3 = replayOf([{ seq: 1 }, { seq: 2 }], null);
    ok(r3.state === 'ok' && r3.count === 2, 'C4 没游标就从头（不编游标）');
    const r4 = replayOf([{ seq: 50 }, { seq: 51 }], 3);
    ok(r4.state === 'gap' && r4.gap === 46, 'C5 缺口要如实报（缓冲里最早的都比游标大很多）');
    ok(r4.line.indexOf('不许当作连续') !== -1, 'C6 缺口不许装作连续');
    const r5 = replayOf([{ seq: 1 }, { seq: 1 }, { seq: 2 }], 0);
    ok(r5.count === 2, 'C7 重复序号只投一次');
    const many = [];
    for (let i = 1; i <= 80; i += 1) many.push({ seq: i });
    const r6 = replayOf(many, 0, { maxDeliver: 10 });
    ok(r6.count === 10 && r6.dropped === 70, 'C8 超出单次上限要截断并说清截了多少');
    ok(replayOf([], null).state === 'empty', 'C9 空缓冲是 empty（不是「都投过了」）');

    /* D 顺序 */
    const o1 = orderCheck([{ seq: 1 }, { seq: 2 }, { seq: 3 }]);
    ok(o1.state === 'ok' && o1.violations.length === 0, 'D1 严格递增就是正常');
    const o2 = orderCheck([{ seq: 1 }, { seq: 1 }]);
    ok(o2.state === 'broken' && o2.violations[0].code === 'duplicate', 'D2 重复序号抓得住');
    const o3 = orderCheck([{ seq: 2 }, { seq: 1 }]);
    ok(o3.violations[0].code === 'out-of-order', 'D3 倒退抓得住');
    const o4 = orderCheck([{ seq: 1 }, { seq: 5 }]);
    ok(o4.violations[0].code === 'hole', 'D4 空洞抓得住');
    const o5 = orderCheck([{ type: 'x' }]);
    ok(o5.violations[0].code === 'no-seq', 'D5 没序号也是问题（没有序号就没有顺序）');
    ok(orderCheck([]).state === 'empty', 'D6 空列表是 empty');
    const o7 = orderCheck([{ seq: 1, at: 999 }, { seq: 2, at: 999 }]);
    ok(o7.state === 'ok' && o7.line.indexOf('不看时间戳') !== -1, 'D7 同毫秒不影响判定（时间戳不当顺序依据）');

    /* E 隔离 */
    const subs = [
        { id: 'a', scope: 'wechat', type: 'daily_life_event' },
        { id: 'b', scope: 'album', type: 'daily_life_event' },
        { id: 'c', scope: 'album', type: 'daily_life_event', crossApp: true },
        { id: 'd', scope: 'wechat', type: '*', quarantined: true }
    ];
    const i1 = isolationOf(subs, { type: 'daily_life_event', originApp: 'wechat' });
    ok(i1.deliver.some(function (x) { return x.id === 'a'; }), 'E1 同作用域可收');
    ok(!i1.deliver.some(function (x) { return x.id === 'b'; }), 'E2 跨作用域默认不收（originApp 不是标签，是门）');
    ok(i1.deliver.some(function (x) { return x.id === 'c'; }), 'E3 显式 crossApp 才收');
    ok(!i1.deliver.some(function (x) { return x.id === 'd'; }), 'E4 被隔离的不再派发');
    ok(i1.skipped.some(function (x) { return x.why === 'quarantined'; }), 'E5 隔离原因要写明');
    const i2 = isolationOf(subs, { type: 'daily_life_event', originApp: 'system' });
    ok(i2.deliver.some(function (x) { return x.id === 'b'; }) && !i2.deliver.some(function (x) { return x.id === 'd'; }),
        'E6 system 广播谁都能收，但隔离的仍不投');
    const i3 = isolationOf([{ id: 'host', scope: 'system', type: 'x' }], { type: 'x', originApp: 'album' });
    ok(i3.deliver.length === 1 && i3.deliver[0].why === 'privileged', 'E7 宿主级观察者全收（既有 bridge 订阅不许被静默断掉）');
    const i4 = isolationOf([{ id: 'app', scope: 'album', type: 'x' }], { type: 'x', originApp: 'wechat' });
    ok(i4.deliver.length === 0 && i4.skipped[0].why === 'scope', 'E8 app 作用域真的被挡住（这才是隔离）');

    /* F 隔离态推进 */
    const f1 = failOf({ fails: 0 }, { after: 3 });
    ok(f1.fails === 1 && f1.quarantined === false, 'F1 第一次失败还不到隔离');
    const f3 = failOf({ fails: 2 }, { after: 3 });
    ok(f3.quarantined === true && f3.justQuarantined === true, 'F2 连续三次就隔离');
    ok(f3.line.indexOf('不再派发') !== -1, 'F3 隔离要说清后果');
    const f4 = failOf({ fails: 5, quarantined: true }, { after: 3 });
    ok(f4.quarantined === true && f4.justQuarantined === false, 'F4 已在隔离里不会「又隔离一次」');
    ok(f4.recoverable === true, 'F5 隔离可恢复（账还在）');

    /* G 诊断 */
    const d1 = busDiagnostics({ byType: { a: 5, b: 1 }, subscribers: subs, deadLetters: 2, replay: { line: '重放 0 条' }, order: { state: 'ok', line: '顺序正常' } });
    ok(d1.state === 'warn', 'G1 有隔离订阅者就是 warn（不是 ok）');
    ok(d1.counts.quarantined === 1 && d1.counts.subscribers === 4, 'G2 计数分开数');
    const d2 = busDiagnostics({});
    ok(d2.state === 'unknown', 'G3 全读不到是 unknown');
    ok(d2.line.indexOf('不是「一切正常」') !== -1, 'G4 unknown 不许写成一切正常');
    ok(d2.rows.some(function (x) { return x.line.indexOf('读不到') !== -1; }), 'G5 每块读不到都要说出来');
    const d3 = busDiagnostics({ byType: { a: 1 }, subscribers: [], deadLetters: 0, replay: { state: 'gap', line: '有缺口' }, order: { state: 'ok', line: '顺序正常' } });
    ok(d3.state === 'warn', 'G6 重放有缺口也是 warn');

    const sample = 'sub=' + (s1.ok ? 'ok' : 'bad') + ' seq=' + String(p1.seq)
        + ' replay=' + r1.state + ' order=' + o1.state + ' iso=' + i1.delivered + ' diag=' + d1.state;
    return { ok: bad.length === 0, bad: bad, sample: sample };
}

export default {
    BUS_ROLES,
    APP_SCOPE_RE,
    QUARANTINE_AFTER,
    REPLAY_CAP,
    REPLAY_MAX_DELIVER,
    REPLAY_GAP_TOLERANCE,
    DIAG_TYPE_CAP,
    subscribePlan,
    publishPlan,
    replayOf,
    orderCheck,
    isolationOf,
    failOf,
    busDiagnostics,
    stateBusSelfCheck
};
