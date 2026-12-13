import { numOrNull } from '../../config/num-gate.js';
/**
 * apps/diagdesk/offline-queue-face.js — R28-EO11 离线待发队列面（纯函数，不碰 storage）
 *
 * 【这一包治的债】`apps/diagnose/offline-mode-face.js`（R27-X16）已经把话说清楚了：
 *   「离线操作落盘、恢复后按序补发并留痕」只给了**纯逻辑模型**，未接任何写口与持久化。
 *   而 `config/background-queue.js` 那套有界队列（满队丢并计数 / 线性退避 / 四分计数）
 *   只被 worldbook 的写入串行化用着，从来没有一个「离线待发」的真队列。
 *   这一包把这两半接起来：内核用真的队列（app 侧），面只做六件事的读数。
 *
 * 【六件事】入队（enqueue）/ 重试（retry）/ 顺序（order）/ 去重（dedupe）/
 *   冲突（conflict）/ 回执（receipt）。
 *
 * 【三处不许含糊的地方】
 *   ① 「被丢了」与「还没轮到」不是一回事：满队丢的那条要**点名**，不许混进 queued；
 *   ② 去重不是删除：同 key 的旧条目变成 superseded（留痕），只有最后一条会补发；
 *   ③ 补发时目标已经变了 —— 报 conflict 并**不覆盖**，也不假装补发成功。
 *
 * 【面的边界】不判「该不该补发」（那属于 app 侧的真队列与退避门），不碰 storage，
 *   不 import 任何 App；退避口径与 `config/background-queue.js` 同一条（base × attempts）。
 */

export const OQ_STATES = Object.freeze({
    queued: '待发',
    running: '补发中',
    done: '已补发',
    failed: '补发失败',
    aborted: '被叫停',
    dropped: '被丢了（满队）',
    superseded: '已被同键的新条目取代',
    conflict: '目标已变，不敢覆盖'
});

export const OQ_CONFLICT = Object.freeze({
    fresh: '目标没变，可以补发',
    conflict: '目标已经变了（补发会覆盖别人的新值）',
    gone: '目标已经不在了（补发的对象消失了）'
});

export const OQ_LIMITS = Object.freeze({
    /** 最多留多少条待发（超过就丢最旧的并计数，与有界队列同口径）。 */
    maxItems: 40,
    /** 一条最多试几次（含首次）。 */
    maxAttempts: 3,
    /** 线性退避的基数（毫秒）：第 n 次重试要等 base × n。 */
    retryBaseMs: 120,
    /** 回执最多留多少条。 */
    receiptCap: 200
});

/* ---------------------------------------------------------------- 工具 */

function isPlain(v) {
    return !!v && typeof v === 'object' && !Array.isArray(v);
}
function str(v) {
    return typeof v === 'string' ? v : (v === null || v === undefined ? '' : String(v));
}
function numOr(v) {
    /* [R29 收口] 纯转发到全仓唯一实现。原写法把 [] 读成 0、true 读成 1、'  ' 读成 0，
     *   而在读数面上「没给」与「给了 0」处置相反。 */
    return numOrNull(v);
}
function dash() {
    return '\u2014';
}
function intOr(v, dflt) {
    const n = numOr(v);
    if (n === null) return dflt;
    return Math.trunc(n);
}
/**
 * 一条记录的**归一状态**。
 *
 * 为什么单要这一层：落盘里可能有一批没写 `state` 的老条目（或别处只给了三样标识）。
 * 这种条目既不能当「已结束」（那它永远不会被补发、也不会被人看见），
 * 也不能静默地从「待发」计数里消失 —— 一律按 `queued` 认；
 * 真认不出的状态留给 `queueSummaryOf` 单列成 `other`，不编名字。
 */
export function stateOf(item) {
    const it = isPlain(item) ? item : {};
    const st = str(it.state);
    if (st === '') return 'queued';
    return st;
}
/** 还在路上（会补发）吗：待发与补发失败都还算。 */
function isSendable(item) {
    const st = stateOf(item);
    return st === 'queued' || st === 'failed';
}

/** 一条待发条目的键：谁发的 + 什么操作 + 对哪个对象。三者相同才算同一条。 */
export function opKeyOf(item) {
    const it = isPlain(item) ? item : {};
    return str(it.appId) + '|' + str(it.op) + '|' + str(it.target);
}

/* ---------------------------------------------------------------- 一、入队 */

/**
 * 入队：把一条待发操作放进列表，并**如实**报出这一放发生了什么。
 *
 * @param {Array} items 现有待发（可为空数组）
 * @param {object} op `{ appId, op, target, at, payload }`
 * @param {object} opts `{ maxItems }`
 * @returns `{ok, items, added, dropped, deduped, reason, line}`
 *   - 同键**已经有一条排队**：不新增，而是把旧条目标 superseded、新条目接上（deduped = true）；
 *   - 超过上限：丢最旧的那条并在 dropped 里点名（不许静默）。
 */
export function enqueueOf(items, op, opts) {
    const list = Array.isArray(items) ? items.slice() : [];
    const o = isPlain(op) ? op : {};
    const lim = isPlain(opts) ? intOr(opts.maxItems, OQ_LIMITS.maxItems) : OQ_LIMITS.maxItems;
    const max = lim > 0 ? lim : OQ_LIMITS.maxItems;
    const key = opKeyOf(o);

    if (!str(o.appId) || !str(o.op) || !str(o.target)) {
        return {
            ok: false,
            items: list,
            added: null,
            dropped: [],
            deduped: false,
            reason: 'incomplete',
            line: '入队被拒：缺操作标识（appId / op / target 三样都要有）'
        };
    }

    let deduped = false;
    let dedupeKey = '';
    for (let i = 0; i < list.length; i += 1) {
        const it = isPlain(list[i]) ? list[i] : null;
        if (!it) continue;
        if (opKeyOf(it) !== key) continue;
        if (!isSendable(it)) continue;
        list[i] = Object.assign({}, it, { state: 'superseded', supersededAt: intOr(o.at, 0) });
        deduped = true;
        dedupeKey = key;
    }

    const added = {
        appId: str(o.appId),
        op: str(o.op),
        target: str(o.target),
        at: intOr(o.at, 0),
        attempts: 0,
        state: 'queued',
        key,
        payload: isPlain(o.payload) ? Object.assign({}, o.payload) : {}
    };
    list.push(added);

    const dropped = [];
    while (list.filter(isSendable).length > max) {
        let idx = -1;
        for (let i = 0; i < list.length; i += 1) {
            if (!isSendable(list[i])) continue;
            if (idx === -1 || intOr(list[i].at, 0) < intOr(list[idx].at, 0)) idx = i;
        }
        if (idx === -1) break;
        list[idx] = Object.assign({}, list[idx], { state: 'dropped' });
        dropped.push(opKeyOf(list[idx]));
    }

    const parts = [];
    parts.push('入队一条：' + added.appId + ' 的 ' + added.op + ' 对 ' + added.target);
    if (deduped) parts.push('同键那条旧的标成「已被取代」（不删，留痕）');
    if (dropped.length) parts.push('满队丢掉了 ' + String(dropped.length) + ' 条最旧的：' + dropped.join('、'));
    return { ok: true, items: list, added, dropped, deduped, dedupeKey, reason: 'ok', line: parts.join('；') };
}

/* ---------------------------------------------------------------- 二、顺序 */

/**
 * 顺序：按入队时刻升序，同刻按入队序号。
 *
 * 另外报一处真缝：`inversions` —— 列表里出现「后入队的排在前面」的次数。
 * 只要内核按 FIFO 走，这里恒为 0；不为 0 说明有人插过队（或时钟倒退）。
 */
export function orderOf(items) {
    const list = Array.isArray(items) ? items.slice() : [];
    const live = [];
    for (let i = 0; i < list.length; i += 1) {
        const it = isPlain(list[i]) ? list[i] : null;
        if (!it) continue;
        live.push({ at: intOr(it.at, 0), seq: i, item: it });
    }
    /* 真倒挂对数：i 在 j 前面，却比 j 晚入队。
       只数相邻是不够的 —— 「本来排好、只在中间插了一条」那种相邻差往往是 0 对。
       条数上限 40，平方复杂度无所谓。 */
    let inversions = 0;
    for (let i = 0; i < live.length; i += 1) {
        for (let j = i + 1; j < live.length; j += 1) {
            if (live[i].at > live[j].at) inversions += 1;
        }
    }
    live.sort(function (a, b) {
        if (a.at !== b.at) return a.at - b.at;
        return a.seq - b.seq;
    });
    const rows = live.map(function (x) { return x.item; });
    const sendable = rows.filter(isSendable);
    const parts = [];
    parts.push('待发 ' + String(sendable.length) + ' 条（另有 ' + String(rows.length - sendable.length) + ' 条已结束）');
    if (sendable.length) {
        parts.push('最先：' + str(sendable[0].appId) + ' 的 ' + str(sendable[0].op));
        parts.push('最后：' + str(sendable[sendable.length - 1].appId) + ' 的 ' + str(sendable[sendable.length - 1].op));
    }
    if (inversions) parts.push('有 ' + String(inversions) + ' 处入队时刻倒挂（要么插队了，要么时钟退了）');
    return { rows, sendable, inversions, line: parts.join('；') };
}

/* ---------------------------------------------------------------- 三、去重 */

/**
 * 去重读数：同键的条目合成一组，报「几个键、几组有多条、被取代了几条」。
 * 真正的取代由 `enqueueOf` 做；本函数只是**把结果说清楚**（不二次删）。
 */
export function dedupeOf(items) {
    const list = Array.isArray(items) ? items.slice() : [];
    const map = new Map();
    for (let i = 0; i < list.length; i += 1) {
        const it = isPlain(list[i]) ? list[i] : null;
        if (!it) continue;
        const k = opKeyOf(it);
        if (!map.has(k)) map.set(k, []);
        map.get(k).push(it);
    }
    let multi = 0;
    let superseded = 0;
    let liveDup = 0;
    map.forEach(function (group) {
        if (group.length > 1) multi += 1;
        let live = 0;
        for (let i = 0; i < group.length; i += 1) {
            const st = stateOf(group[i]);
            if (st === 'superseded') superseded += 1;
            if (st === 'queued' || st === 'failed') live += 1;
        }
        if (live > 1) liveDup += 1;
    });
    const parts = [];
    parts.push(String(map.size) + ' 个键');
    if (multi) parts.push(String(multi) + ' 个键有多条（其中 ' + String(superseded) + ' 条是已被取代的旧条目）');
    if (liveDup) parts.push(String(liveDup) + ' 个键还排队着两条以上 —— 去重没做干净');
    if (!multi && !liveDup) parts.push('同键没有重复');
    return { keys: map.size, multi, superseded, liveDup, line: parts.join('；') };
}

/* ---------------------------------------------------------------- 四、冲突 */

/**
 * 补发前看一眼目标：还在不在、还是不是当初那个值。
 *
 * @param {object} item 待发条目（`payload` 里带着入队时记下的 `seed`）
 * @param {object} target `{ exists, version, text }` 或省略（省略 = 读不到）
 * 三态：fresh（没变，可以补发）/ conflict（变了，不许覆盖）/ gone（没了，不许重建）。
 * 读不到时给 `unknown` —— 「不知道变没变」不许当成「没变」。
 */
export function conflictOf(item, target) {
    const it = isPlain(item) ? item : {};
    const t = target === undefined || target === null ? null : (isPlain(target) ? target : null);
    const payload = isPlain(it.payload) ? it.payload : {};
    const seed = str(payload.seed);
    if (t === null) {
        return {
            face: 'unknown',
            line: '读不到补发目标现在的样子 —— 不拿「不知道」当「没变」，这一条先不补发'
        };
    }
    if (t.exists !== true && t.exists !== false) {
        return {
            face: 'unknown',
            line: '补发目标没说自己还在不在 —— 不拿「不知道」当「没变」，也不当「没了」'
        };
    }
    if (t.exists === false) {
        return { face: 'gone', line: '目标已经不在了（' + str(it.target) + '）—— 不凭空重建' };
    }
    if (payload.exists === false) {
        return {
            face: 'conflict',
            line: '入队时那里还是空的，现在已经有值了 —— 补发会盖掉这个新值'
        };
    }
    const now = str(t.text);
    if (t.version !== undefined && t.version !== null && payload.version !== undefined && payload.version !== null) {
        if (intOr(t.version, -1) !== intOr(payload.version, -2)) {
            return { face: 'conflict', line: '目标版本从 ' + String(payload.version) + ' 变成 ' + String(t.version) + '，补发会覆盖别人的新值' };
        }
    }
    if (seed && now && seed !== now) {
        return { face: 'conflict', line: '目标内容已经不是入队时那一版（不覆盖）' };
    }
    return { face: 'fresh', line: '目标没变，可以补发' };
}

/* ---------------------------------------------------------------- 五、重试 */

/**
 * 重试门：这一条现在能不能再试一次。
 *
 * 退避口径与 `config/background-queue.js` 同一条：第 n 次重试要等 `retryBaseMs × n`。
 * 三种不许重试的情况要说清：已到上限 / 不是失败态 / 时间没到。
 */
export function retryGateOf(item, now, opts) {
    const it = isPlain(item) ? item : {};
    const o = isPlain(opts) ? opts : {};
    const maxAttempts = intOr(o.maxAttempts, OQ_LIMITS.maxAttempts);
    const base = intOr(o.retryBaseMs, OQ_LIMITS.retryBaseMs);
    const attempts = intOr(it.attempts, 0);
    const state = str(it.state);
    const t = intOr(now, 0);
    const lastAt = intOr(it.lastTriedAt, intOr(it.at, 0));

    if (state !== 'failed') {
        return { ok: false, why: 'not-failed', waitMs: 0, line: '这一条现在不是失败态（' + (OQ_STATES[state] || state || '未知') + '），不用重试' };
    }
    if (attempts >= maxAttempts) {
        return { ok: false, why: 'exhausted', waitMs: 0, line: '已经试了 ' + String(attempts) + ' 次，到上限了（不再自己重试）' };
    }
    const due = lastAt + base * Math.max(1, attempts);
    if (t < due) {
        return { ok: false, why: 'too-early', waitMs: due - t, dueAt: due, line: '还没到重试时刻（还要等 ' + String(due - t) + ' 毫秒）' };
    }
    return { ok: true, why: 'due', waitMs: 0, dueAt: due, line: '可以重试（第 ' + String(attempts + 1) + ' 次）' };
}

/* ---------------------------------------------------------------- 六、回执 */

/**
 * 补发回执：一条操作最后怎么了。
 * `outcome` 四态 done / failed / aborted / skipped（跳过的原因必填）。
 */
export function receiptOf(item, outcome, meta) {
    const it = isPlain(item) ? item : {};
    const oc = str(outcome);
    const m = isPlain(meta) ? meta : {};
    const at = numOr(m.at);
    if (['done', 'failed', 'aborted', 'skipped'].indexOf(oc) === -1) {
        return { ok: false, row: null, line: '回执被拒：结果「' + oc + '」不在四态里' };
    }
    if (oc === 'skipped' && !str(m.why)) {
        return { ok: false, row: null, line: '跳过必须说明原因（不说原因等于没交代）' };
    }
    const row = {
        at: at === null ? 0 : Math.trunc(at),
        appId: str(it.appId),
        op: str(it.op),
        target: str(it.target),
        key: opKeyOf(it),
        outcome: oc,
        why: str(m.why),
        attempts: intOr(it.attempts, 0)
    };
    const parts = [];
    parts.push(row.appId + ' 的 ' + row.op + ' 对 ' + row.target + '：');
    parts.push(oc === 'done' ? '补发成功' : (oc === 'failed' ? '补发失败' : (oc === 'aborted' ? '被叫停' : '跳过（' + row.why + '）')));
    if (row.attempts > 1) parts.push('一共试了 ' + String(row.attempts) + ' 次');
    if (m.saved === false) parts.push('但回执没落盘（重开会看不到）');
    return { ok: true, row, line: parts.join('') };
}

/* ---------------------------------------------------------------- 回执台账 */
/**
 * 回执台账读数：四态各算几条，另报「结果认不出」与「已顶到上限」。
 *
 * 与 `queueSummaryOf` 同一套三态口径：读不到是 unknown（不是「没补发过」），
 * 拿到一份空表是 empty（不是读不到）。认不出的 outcome 单列 other，不编名字。
 */
export function receiptTallyOf(rows, opts) {
    const list = Array.isArray(rows) ? rows : null;
    const o = isPlain(opts) ? opts : {};
    const cap = intOr(o.cap, OQ_LIMITS.receiptCap);
    if (list === null) {
        return {
            state: 'unknown',
            counts: {},
            total: 0,
            line: '读不到补发回执（不是「没补发过」：是这份台账没拿到）'
        };
    }
    const counts = { done: 0, failed: 0, aborted: 0, skipped: 0, other: 0 };
    for (let i = 0; i < list.length; i += 1) {
        const it = isPlain(list[i]) ? list[i] : null;
        const oc = it ? str(it.outcome) : '';
        if (counts[oc] === undefined) counts.other += 1;
        else counts[oc] += 1;
    }
    if (list.length === 0) {
        return { state: 'empty', counts, total: 0, line: '还没有补发回执（不是读不到：这份台账就是 0 条）' };
    }
    const parts = [];
    parts.push('回执 ' + String(list.length) + ' 条（上限 ' + String(cap) + ' 条）');
    if (counts.done) parts.push('成功 ' + String(counts.done) + ' 条');
    if (counts.failed) parts.push('失败 ' + String(counts.failed) + ' 条');
    if (counts.aborted) parts.push('被叫停 ' + String(counts.aborted) + ' 条');
    if (counts.skipped) parts.push('跳过 ' + String(counts.skipped) + ' 条');
    if (counts.other) parts.push('结果认不出 ' + String(counts.other) + ' 条（不编名字）');
    if (list.length >= cap) parts.push('已经顶到上限，再补发会挤掉最旧的');
    return { state: 'ok', counts, total: list.length, line: parts.join('；') };
}
/* ---------------------------------------------------------------- 汇总 */

/** 一屏读数：五态各几条 + 满队丢过几条 + 一组人话。 */
export function queueSummaryOf(items, opts) {
    const list = Array.isArray(items) ? items : null;
    const lim = isPlain(opts) ? intOr(opts.maxItems, OQ_LIMITS.maxItems) : OQ_LIMITS.maxItems;
    if (!list) {
        return {
            state: 'unknown',
            counts: {},
            line: '读不到待发队列（不是「没有待发」：是这份读数没拿到）'
        };
    }
    const counts = {};
    for (const k of Object.keys(OQ_STATES)) counts[k] = 0;
    for (let i = 0; i < list.length; i += 1) {
        const st = stateOf(list[i]);
        if (counts[st] === undefined) counts.other = (counts.other || 0) + 1;
        else counts[st] += 1;
    }
    if (list.length === 0) {
        return { state: 'empty', counts, line: '待发队列是空的（不是读不到：这一份读数就是 0 条）' };
    }
    const parts = [];
    parts.push('待发 ' + String(counts.queued) + ' 条');
    if (counts.failed) parts.push('失败待重试 ' + String(counts.failed) + ' 条');
    if (counts.conflict) parts.push('目标已变 ' + String(counts.conflict) + ' 条');
    if (counts.dropped) parts.push('满队被丢 ' + String(counts.dropped) + ' 条（上限 ' + String(lim) + '）');
    if (counts.superseded) parts.push('被同键取代 ' + String(counts.superseded) + ' 条');
    if (counts.done) parts.push('已补发 ' + String(counts.done) + ' 条');
    return { state: 'ok', counts, line: parts.join('；') };
}

/* ---------------------------------------------------------------- 自检 */

export function offlineQueueSelfCheck() {
    const bad = [];
    const ok = function (cond, msg) { if (!cond) bad.push(msg); };
    const op = function (appId, o, target, at, extra) {
        return Object.assign({ appId, op: o, target, at, payload: {} }, extra || {});
    };

    /* ---- A 键与工具 ---- */
    ok(opKeyOf({ appId: 'a', op: 'send', target: 't' }) === 'a|send|t', 'A1 三条标识拼成键');
    ok(opKeyOf({}) === '||', 'A2 空条目给空键而不是崩');
    ok(opKeyOf(null) === '||', 'A3 非对象也不崩');

    /* ---- B 入队 ---- */
    const e1 = enqueueOf([], op('wechat', 'send', 'msg1', 100));
    ok(e1.ok && e1.items.length === 1 && e1.items[0].state === 'queued', 'B1 第一条入队成功且是 queued');
    ok(e1.items[0].attempts === 0, 'B2 新条目尝试次数归零');
    const e2 = enqueueOf([], { appId: '', op: 'x', target: 'y', at: 1 });
    ok(!e2.ok && e2.reason === 'incomplete', 'B3 缺标识就拒收');
    ok(e2.items.length === 0, 'B4 拒收时不动列表');
    const e3 = enqueueOf(e1.items, op('wechat', 'send', 'msg1', 200));
    ok(e3.deduped === true, 'B5 同键再入队要判去重');
    ok(e3.items.length === 2, 'B6 去重不删旧条目（留痕）');
    ok(e3.items[0].state === 'superseded', 'B7 旧条目被标成已被取代');
    ok(e3.items[1].state === 'queued', 'B8 新条目接上');
    const e4 = enqueueOf(e1.items, op('wechat', 'send', 'msg2', 300));
    ok(!e4.deduped, 'B9 不同键不算去重');
    const many = [];
    for (let i = 0; i < 5; i += 1) many.push(op('a', 'send', 't' + String(i), i));
    const e5 = enqueueOf(many, op('a', 'send', 't9', 9), { maxItems: 3 });
    ok(e5.dropped.length > 0, 'B10 超过上限要丢并计数');
    ok(e5.items.filter(function (x) { return x.state === 'dropped'; }).length === e5.dropped.length, 'B11 丢的条目状态要真改成 dropped');
    ok(e5.line.indexOf('满队丢掉') !== -1, 'B12 丢件要在人读那行点名');
    const e6 = enqueueOf([], op('a', 'send', 't', 1), { maxItems: 0 });
    ok(e6.ok, 'B13 非法上限回落默认值而不是拒收');

    /* ---- C 顺序 ---- */
    const oi = [op('a', 'x', 't1', 300), op('a', 'x', 't2', 100), op('a', 'x', 't3', 200)];
    const o1 = orderOf(oi);
    ok(o1.rows[0].at === 100 && o1.rows[2].at === 300, 'C1 按入队时刻升序');
    ok(o1.inversions === 2, 'C2 倒挂要数出来');
    const same = [op('a', 'x', 't1', 100), op('a', 'x', 't2', 100)];
    ok(orderOf(same).rows[0].target === 't1', 'C3 同刻按入队序号（先来的在前）');
    ok(orderOf([]).line.indexOf('待发 0 条') === 0, 'C4 空队列说清 0 条');
    const st = orderOf([op('a', 'x', 't1', 1), Object.assign(op('a', 'x', 't2', 2), { state: 'done' })]);
    ok(st.sendable.length === 1, 'C5 已结束的不算待发');

    /* ---- D 去重 ---- */
    const g = [op('a', 'x', 't1', 1), op('a', 'x', 't1', 2), op('b', 'x', 't1', 3)];
    const d1 = dedupeOf(g);
    ok(d1.keys === 2, 'D1 两个键');
    ok(d1.multi === 1, 'D2 有一个键有多条');
    const live = [op('a', 'x', 't1', 1), op('a', 'x', 't1', 2)];
    ok(dedupeOf(live).liveDup === 1, 'D3 同键两条都还排队着要报 liveDup');
    const clean = [op('a', 'x', 't1', 1), op('b', 'x', 't2', 2)];
    ok(dedupeOf(clean).line.indexOf('同键没有重复') !== -1, 'D4 干净时明说没有重复');
    const withSup = [Object.assign(op('a', 'x', 't1', 1), { state: 'superseded' }), op('a', 'x', 't1', 2)];
    const d2 = dedupeOf(withSup);
    ok(d2.superseded === 1 && d2.liveDup === 0, 'D5 被取代的不算还在排队');

    /* ---- E 冲突 ---- */
    const it = { appId: 'a', op: 'send', target: 't', payload: { seed: 'hello', version: 1 } };
    ok(conflictOf(it, { exists: true, version: 1, text: 'hello' }).face === 'fresh', 'E1 目标没变是 fresh');
    ok(conflictOf(it, { exists: true, version: 2, text: 'hello' }).face === 'conflict', 'E2 版本变了是 conflict');
    ok(conflictOf(it, { exists: true, version: 1, text: 'world' }).face === 'conflict', 'E3 内容变了也是 conflict');
    ok(conflictOf(it, { exists: false }).face === 'gone', 'E4 目标没了是 gone');
    ok(conflictOf(it, null).face === 'unknown', 'E5 读不到目标是 unknown');
    ok(conflictOf(it, null).line.indexOf('不拿「不知道」当「没变」') !== -1, 'E6 unknown 要说清不臆断');
    ok(conflictOf(it, { exists: false }).line.indexOf('不凭空重建') !== -1, 'E7 gone 要说清不重建');
    ok(conflictOf({}, { exists: true }).face === 'fresh', 'E8 没带 seed 时只看存在性');

    /* ---- F 重试 ---- */
    const fail = { appId: 'a', op: 'x', target: 't', state: 'failed', attempts: 1, at: 0, lastTriedAt: 0 };
    const g1 = retryGateOf(fail, 0, { retryBaseMs: 120, maxAttempts: 3 });
    ok(!g1.ok && g1.why === 'too-early', 'F1 时间没到不许重试');
    ok(g1.waitMs === 120, 'F2 退避是 base 乘次数');
    ok(retryGateOf(fail, 120, { retryBaseMs: 120, maxAttempts: 3 }).ok === true, 'F3 到点就能重试');
    ok(retryGateOf(Object.assign({}, fail, { attempts: 3 }), 9999, { maxAttempts: 3 }).why === 'exhausted', 'F4 到上限就停');
    ok(retryGateOf({ state: 'queued', attempts: 0 }, 9999).why === 'not-failed', 'F5 不是失败态不用重试');
    ok(retryGateOf(fail, 240, { retryBaseMs: 120 }).waitMs === 0, 'F6 已经过了时刻就不必等');

    /* ---- G 回执 ---- */
    const r1 = receiptOf(fail, 'done', { at: 1000 });
    ok(r1.ok && r1.row.outcome === 'done', 'G1 成功回执');
    ok(r1.line.indexOf('补发成功') !== -1, 'G2 回执说人话');
    ok(receiptOf(fail, 'nonsense', {}).ok === false, 'G3 四态外的结果拒收');
    ok(receiptOf(fail, 'skipped', {}).ok === false, 'G4 跳过必须给原因');
    ok(receiptOf(fail, 'skipped', { why: 'target-gone' }).ok === true, 'G5 给原因就收');
    const r2 = receiptOf(Object.assign({}, fail, { attempts: 3 }), 'failed', { at: 1 });
    ok(r2.line.indexOf('一共试了 3 次') !== -1, 'G6 多次重试要说清次数');
    ok(receiptOf(fail, 'done', { at: 1, saved: false }).line.indexOf('没落盘') !== -1, 'G7 回执没落盘要说清');

    /* ---- H 汇总 ---- */
    ok(queueSummaryOf(null).state === 'unknown', 'H1 读不到是 unknown');
    ok(queueSummaryOf(null).line.indexOf('不是「没有待发」') !== -1, 'H2 unknown 要说清不是空');
    ok(queueSummaryOf([]).state === 'empty', 'H3 空是 empty');
    ok(queueSummaryOf([]).line.indexOf('不是读不到') !== -1, 'H4 empty 要说清不是读不到');
    const mix = [op('a', 'x', 't1', 1), Object.assign(op('a', 'x', 't2', 2), { state: 'failed' }),
        Object.assign(op('a', 'x', 't3', 3), { state: 'dropped' })];
    const s1 = queueSummaryOf(mix, { maxItems: 2 });
    ok(s1.state === 'ok' && s1.counts.queued === 1 && s1.counts.failed === 1 && s1.counts.dropped === 1, 'H5 五态各算各的');
    ok(s1.line.indexOf('满队被丢') !== -1, 'H6 丢件要在汇总里出现');
    /* ---- I 冲突的存在性与回执台账 ---- */
    ok(conflictOf(it, { text: 'hello' }).face === 'unknown', 'I1 目标没说存在性就是 unknown');
    ok(conflictOf(it, { text: 'hello' }).line.indexOf('不当「没了」') !== -1, 'I2 unknown 不许往 gone 上凑');
    const emptyAt = { appId: 'a', op: 'set', target: 'k', payload: { seed: '', exists: false } };
    ok(conflictOf(emptyAt, { exists: true, text: 'someone' }).face === 'conflict', 'I3 入队时是空的现在有值要报冲突');
    ok(conflictOf(emptyAt, { exists: true, text: 'someone' }).line.indexOf('盖掉') !== -1, 'I4 冲突要说清会盖掉新值');
    ok(receiptTallyOf(null).state === 'unknown', 'I5 回执台账读不到是 unknown');
    ok(receiptTallyOf(null).line.indexOf('不是「没补发过」') !== -1, 'I6 unknown 要说清不是没补发过');
    ok(receiptTallyOf([]).state === 'empty' && receiptTallyOf([]).line.indexOf('不是读不到') !== -1, 'I7 空台账说清不是读不到');
    const tall = receiptTallyOf([{ outcome: 'done' }, { outcome: 'failed' }, { outcome: 'skipped' }, { outcome: 'what' }]);
    ok(tall.counts.done === 1 && tall.counts.failed === 1 && tall.counts.skipped === 1 && tall.counts.other === 1, 'I8 四态各算各的，认不出的单列');
    ok(receiptTallyOf([{ outcome: 'done' }, { outcome: 'done' }], { cap: 2 }).line.indexOf('顶到上限') !== -1, 'I9 顶到上限要说清会挤掉最旧');

    return {
        ok: bad.length === 0,
        bad,
        sample: 'items=' + String(e3.items.length) + ' keys=' + String(d1.keys)
            + ' inversions=' + String(o1.inversions) + ' dropped=' + String(e5.dropped.length)
    };
}

export default {
    OQ_STATES,
    OQ_CONFLICT,
    OQ_LIMITS,
    stateOf,
    opKeyOf,
    enqueueOf,
    orderOf,
    dedupeOf,
    conflictOf,
    retryGateOf,
    receiptOf,
    queueSummaryOf,
    receiptTallyOf,
    offlineQueueSelfCheck
};