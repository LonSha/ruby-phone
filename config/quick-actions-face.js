/* ========================================================
 * config/quick-actions-face.js — [EO18] 快捷动作判据面（纯函数）
 * --------------------------------------------------------
 * 【这一刀治的是什么】
 *   控制中心里早有一个 `executeShortcutMacro(actions)`，但全仓**零调用方**，
 *   而它自己的执行逻辑只对 `toggleWifi` / `setDnd` 两个写过状态，**其余一律**
 *   `push({ success: true, note: 'dispatched' })` —— `openApp` 根本没开 App，
 *   回执却报成功。这就是「假执行 + 假回执」：界面上有动作，动作有回执，
 *   回执里全是 success，而机器上什么都没发生。
 *
 *   同时 `config/usage-paradigm.js` 五个范式各写了三个 `quickActions` 字符串 id
 *   （`new_chat` / `check_calendar` / ...），全仓没有任何注册表把它们变成真动作，
 *   也没有任何地方渲染它们 —— 声明了十三个名字，能执行的是零个。
 *
 * 【这一层的口径（EO18 六项验收）】
 *   ① actions  —— 动作必须是**目录里的类型**，参数逐项校验；目录外的类型一律拒绝并点名，
 *                  不允许「不认识的 type 就当 dispatched」。
 *   ② chaining —— 串联是**顺序**语义：某一步过不去，后面全部标 gated/skipped 并说出被谁挡住；
 *                  依赖（after）必须指向前面一步，指后面 / 指不存在 / 指已经过不去的一步都算挡。
 *   ③ save     —— 存盘走 `qa_quick_actions_v1` + 版本号；读不出来**不许当空**，
 *                  写不进去**不许报已保存**。
 *   ④ trigger  —— 每个动作类型声明自己允许的触发源（手动 / 磁贴 / 定时）；不认识的触发源拒绝。
 *   ⑤ receipt  —— 回执不自己造五态，直接映射到既有的 `config/action-receipt.js`
 *                  （saved / retryable_failure / rejected / cancelled），复用它的幂等窗口；
 *                  只要有一格不是 done，汇总行就不许出现「全部成功」。
 *   ⑥ edit     —— 增删移改清五种子操作，逐条给出接受或拒绝理由，绝不静默丢。
 *
 * 【诚实边界】
 *   · 本层**不接触存储、不碰 DOM、不开 App**：执行靠外部注入 adapters，本层只判「能不能跑」
 *     并把每一步的真实结果如实记账；写盘只在 saveActions 一处发生。
 *   · 「有面」只看 adapter 是不是函数、`supports` 有没有登记这个目标，
 *     不看它内部是否真的生效（各自的判据管各自的）。
 *   · adapter 返回 undefined 一律判 no-ack（没有回执就不算成功），
 *     宁可报失败也不替别人撒谎。
 * ======================================================== */
'use strict';
import { safeStr } from './str-face.js';
import { AR_STATUS, planActionReceipt, normalizeReceiptList } from './action-receipt.js';

/** 快捷动作集合的存储键（qa_ 前缀，随会话隔离，已在 config/storage.js 登记）。 */
export const QA_STORAGE_KEY = 'qa_quick_actions_v1';
/** 落盘格式版本。改了字段就要抬它，读到更高版本不许猜。 */
export const QA_SCHEMA = 1;
/** 一个集合最多几步：再多就不叫「快捷」了，编辑时直接拒。 */
export const QA_MAX_ACTIONS = 12;
/** 允许的触发源三档。 */
export const QA_TRIGGERS = Object.freeze(['manual', 'tile', 'timer']);
/** 系统开关动作允许的四个目标（与控制中心磁贴同一套 id）。 */
export const QA_SYS_TARGETS = Object.freeze(['dnd', 'wifi', 'torch', 'anti-peek']);

/**
 * 动作目录。每一条都必须回答三件事：
 *   adapter  —— 背后那个能力函数叫什么（运行期在注入的 adapters 里查）；
 *   args     —— 参数逐项规格（id / bool / enum），少一个就是 missing-arg；
 *   triggers —— 这个类型允许从哪儿触发（手点 / 磁贴 / 定时）。
 */
export const ACTION_CATALOG = Object.freeze([
    Object.freeze({
        kind: 'app.open', label: '打开 App', adapter: 'openApp',
        args: Object.freeze([Object.freeze({ key: 'appId', type: 'id' })]),
        triggers: Object.freeze(['manual', 'tile'])
    }),
    Object.freeze({
        kind: 'app.home', label: '回主屏', adapter: 'goHome',
        args: Object.freeze([]),
        triggers: Object.freeze(['manual', 'tile', 'timer'])
    }),
    Object.freeze({
        kind: 'sys.toggle', label: '系统开关', adapter: 'setFlag',
        args: Object.freeze([
            Object.freeze({ key: 'target', type: 'enum', values: QA_SYS_TARGETS }),
            Object.freeze({ key: 'value', type: 'bool' })
        ]),
        triggers: Object.freeze(['manual', 'tile', 'timer'])
    }),
    Object.freeze({
        kind: 'sys.lock', label: '立即锁屏', adapter: 'lockNow',
        args: Object.freeze([]),
        triggers: Object.freeze(['manual', 'tile'])
    }),
    Object.freeze({
        kind: 'media.toggle', label: '播放 / 暂停', adapter: 'musicControl',
        args: Object.freeze([]),
        triggers: Object.freeze(['manual', 'tile'])
    }),
    Object.freeze({
        kind: 'media.next', label: '下一首', adapter: 'musicControl',
        args: Object.freeze([]),
        triggers: Object.freeze(['manual', 'tile', 'timer'])
    })
]);

/** 目录里所有合法类型。 */
export const ACTION_KINDS = Object.freeze(ACTION_CATALOG.map((d) => d.kind));

/** 挡路理由的中文名（界面与回执共用一处，避免各写一套说法）。 */
export const QA_WHY = Object.freeze({
    'unknown-kind': '不认识的类型',
    'adapter-absent': '背后那个面没接上',
    'target-not-wired': '这个开关目标没接上',
    'after-unknown': '依赖的那一步不存在',
    'after-order': '依赖写在后面了',
    'after-blocked': '依赖的那一步过不去',
    'after-stop': '前面已经停了',
    'no-ack': 'equipment 没回话',
    'adapter-said-no': '动作自己说没做成',
    'unavailable': '这台机器上没有这个能力',
    threw: '动作抛错了',
    'missing-arg': '参数缺了一项',
    'bad-arg': '参数格式不对',
    'dup-id': 'id 撞了',
    'over-cap': '步数超上限',
    'no-such-id': '没有这一步',
    'out-of-range': '位置越界',
    'missing-op': '没说要改什么',
    'empty-trigger': '没说从哪儿触发',
    'unknown-trigger': '不认识的触发源',
    'trigger-not-allowed': '这个类型不支持这个触发源'
});

/** 按类型取目录定义；没有就是 null（不编一个默认项出来）。 */
export function defOf(kind) {
    const k = safeStr(kind);
    if (k === '') return null;
    for (const d of ACTION_CATALOG) { if (d.kind === k) return d; }
    return null;
}

/** 参数里的 id（App 名 / 目标名）允许的字符：字母数字加三个分隔符。 */
const ID_RE = /^[A-Za-z0-9_.:-]+$/;

function parseBool(v) {
    if (v === true || v === false) return v;
    if (typeof v === 'string') {
        const s = v.trim().toLowerCase();
        if (s === '1' || s === 'true' || s === 'on' || s === 'yes') return true;
        if (s === '0' || s === 'false' || s === 'off' || s === 'no') return false;
    }
    return null;
}

/**
 * 逐项校验参数。返回 {ok, args, why, arg}：
 *   少一项 -> missing-arg（并把 key 说出来）；类型不对 -> bad-arg。
 */
function normalizeArgs(def, rawArgs) {
    const src = (rawArgs && typeof rawArgs === 'object' && !Array.isArray(rawArgs)) ? rawArgs : {};
    const out = {};
    for (const spec of def.args) {
        const raw = src[spec.key];
        if (spec.type === 'id') {
            const v = safeStr(raw);
            if (v === '') return { ok: false, why: 'missing-arg', arg: spec.key };
            if (!ID_RE.test(v)) return { ok: false, why: 'bad-arg', arg: spec.key };
            out[spec.key] = v;
        } else if (spec.type === 'bool') {
            const b = parseBool(raw);
            if (b === null) {
                return { ok: false, why: (raw === undefined || raw === null) ? 'missing-arg' : 'bad-arg', arg: spec.key };
            }
            out[spec.key] = b;
        } else if (spec.type === 'enum') {
            const v = safeStr(raw);
            if (v === '') return { ok: false, why: 'missing-arg', arg: spec.key };
            if (spec.values.indexOf(v) < 0) return { ok: false, why: 'bad-arg', arg: spec.key };
            out[spec.key] = v;
        }
    }
    return { ok: true, args: out, why: '', arg: '' };
}

/**
 * 归一一个动作。
 *   · 类型必须在目录里，目录外必拒（并把原写法带回去点名）；
 *   · id 允许省略，省略时按位次生成确定性 id（`a<index>-<kind>`），便于测试对拍；
 *   · after 只做格式校验，指向关系由 planChain 判（那里才有顺序上下文）。
 */
export function normalizeAction(raw, index = 0) {
    /* 裸字符串按「只写了类型」处理：已认识的类型记成缺参数的简写，
     *   不认识的必须落进 unknown-kind 并被点名——不能因为「它不是对象」
     *   就降级成 bad-arg，那样范式里那十四个字符串 id 会静默变成「格式不对」。 */
    if (typeof raw === 'string') {
        const only = safeStr(raw);
        const defOnly = defOf(only);
        if (!defOnly) return { ok: false, why: 'unknown-kind', kind: only, action: null };
        return normalizeAction({ kind: only, args: {} }, index);
    }
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        return { ok: false, why: 'bad-arg', where: 'not-an-object', action: null };
    }
    const kind = safeStr(raw.kind);
    const def = defOf(kind);
    if (!def) {
        return { ok: false, why: 'unknown-kind', kind, action: null };
    }
    const args = normalizeArgs(def, raw.args);
    if (!args.ok) {
        return { ok: false, why: args.why, arg: args.arg, kind, action: null };
    }
    let id = safeStr(raw.id);
    if (id === '') id = 'a' + String(index) + '-' + def.kind.replace(/\./g, '-');
    if (!ID_RE.test(id)) {
        return { ok: false, why: 'bad-arg', arg: 'id', kind, action: null };
    }
    const label = safeStr(raw.label) || def.label;
    const after = safeStr(raw.after);
    return {
        ok: true, why: '',
        action: { id, kind: def.kind, label, args: args.args, after }
    };
}

/** 取一份可安全改写的动作副本（args 深拷一层，避免编辑时串到原对象）。 */
function cloneAction(a) {
    const args = {};
    if (a && a.args && typeof a.args === 'object') {
        for (const k of Object.keys(a.args)) args[k] = a.args[k];
    }
    return { id: safeStr(a && a.id), kind: safeStr(a && a.kind), label: safeStr(a && a.label), args, after: safeStr(a && a.after) };
}

/** 动作转成落盘用的纯对象（丢掉空 after，别把 undefined 写进 JSON）。 */
function plainOf(a) {
    const out = { id: a.id, kind: a.kind, label: a.label, args: a.args };
    if (a.after) out.after = a.after;
    return out;
}

/**
 * 归一一个动作集合。
 *   raw 可以是：数组 / JSON 串 / {schema, actions} / null。
 *   · 没配过（null / 空串）-> state='absent'，按空处理且**不算坏**；
 *   · 读不出来（不是数组 / 不是 JSON / 结构不对）-> state='malformed'，configReadable=false，
 *     仍按空处理但必须点名「不是「你一个都没配」」；
 *   · 认识的项逐条归一，不认识的记进 unknownKinds（类型名）与 dropped（带位次与理由）。
 */
export function normalizeActionSet(raw) {
    if (raw === null || raw === undefined || (typeof raw === 'string' && raw.trim() === '')) {
        return {
            ok: true, state: 'absent', configReadable: true, actions: [], items: [],
            dropped: [], unknownKinds: [], note: ''
        };
    }
    let list = null;
    let hadSchema = null;
    if (Array.isArray(raw)) list = raw;
    else if (typeof raw === 'string') {
        try {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed)) list = parsed;
            else if (parsed && typeof parsed === 'object' && Array.isArray(parsed.actions)) {
                list = parsed.actions;
                hadSchema = (typeof parsed.schema === 'number') ? parsed.schema : null;
            }
        } catch (_e) { list = null; }
    } else if (typeof raw === 'object' && Array.isArray(raw.actions)) {
        list = raw.actions;
        hadSchema = (typeof raw.schema === 'number') ? raw.schema : null;
    }
    if (list === null) {
        return {
            ok: false, state: 'malformed', configReadable: false, actions: [], items: [],
            dropped: [], unknownKinds: [],
            note: '快捷动作配置读不出来（不是数组 / 不是 JSON）：按空处理并点名，不静默当「你一个都没配」'
        };
    }
    const actions = [];
    const dropped = [];
    const unknown = [];
    const items = [];
    const seen = new Set();
    for (let i = 0; i < list.length; i++) {
        if (actions.length >= QA_MAX_ACTIONS) {
            dropped.push({ index: i, id: '', why: 'over-cap' });
            items.push({ index: i, action: null, why: 'over-cap', kind: safeStr(list[i] && list[i].kind), id: '' });
            continue;
        }
        const norm = normalizeAction(list[i], i);
        if (!norm.ok) {
            if (norm.why === 'unknown-kind') {
                const k = safeStr(norm.kind);
                if (k !== '' && unknown.indexOf(k) < 0) unknown.push(k);
                dropped.push({ index: i, id: '', why: 'unknown-kind', kind: k });
                items.push({ index: i, action: null, why: 'unknown-kind', kind: k, id: '' });
            } else {
                const id0 = safeStr(list[i] && list[i].id);
                const kind0 = safeStr(list[i] && list[i].kind);
                dropped.push({ index: i, id: id0, why: norm.why, kind: kind0 });
                items.push({ index: i, action: null, why: norm.why, kind: kind0, id: id0 });
            }
            continue;
        }
        if (seen.has(norm.action.id)) {
            dropped.push({ index: i, id: norm.action.id, why: 'dup-id' });
            items.push({ index: i, action: null, why: 'dup-id', kind: norm.action.kind, id: norm.action.id });
            continue;
        }
        seen.add(norm.action.id);
        actions.push(norm.action);
        items.push({ index: i, action: norm.action, why: '', kind: norm.action.kind, id: norm.action.id });
    }
    let note = '';
    if (dropped.length > 0) {
        note = String(dropped.length) + ' 项没进来（'
            + dropped.map((d) => '第' + String(d.index + 1) + '项:' + (QA_WHY[d.why] || d.why)).join('、') + '）';
    }
    return {
        ok: true, state: 'ok', configReadable: true, actions, items,
        dropped, unknownKinds: unknown, schema: hadSchema, note
    };
}

/**
 * 串联判定（静态，不执行）。
 *   opts.adapters 能力表；opts.supports 目标登记表 { setFlag: ['dnd','wifi','torch'] }。
 *   顺序语义：**第一个过不去的步之后，后面全部 gated**——链条不是「能跑几步算几步」，
 *   而是「前面断了就别假装后面还在跑」。
 */
export function planChain(actions, opts = {}) {
    const set = normalizeActionSet(actions);
    const opt = (opts && typeof opts === 'object') ? opts : {};
    const adapters = (opt.adapters && typeof opt.adapters === 'object') ? opt.adapters : {};
    const supports = (opt.supports && typeof opt.supports === 'object') ? opt.supports : {};
    const steps = [];
    /* 先建全表：after 可能指向后面一步，那时要能报 after-order（依赖写在后面了）
     *   而不是 after-unknown（那一步不存在）——两者修法完全不同。 */
    const items = (Array.isArray(set.items) && set.items.length > 0)
        ? set.items
        : set.actions.map((a, i) => ({ index: i, action: a, why: '', kind: a.kind, id: a.id }));
    const indexById = new Map();
    for (const it of items) { if (it.action) indexById.set(it.action.id, it.index); }
    const stepByIndex = new Map();
    let stopAt = -1;
    let stopWhy = '';
    for (const it of items) {
        const i = it.index;
        /* 归一就被丢掉的项（类型不认识 / 缺参数 / id 撞了 / 超上限）也必须占一步：
         *   否则「我写了五步」跑完只剩三步，界面上看不出少了两步。 */
        if (!it.action) {
            const why0 = it.why || 'unknown-kind';
            if (stopAt < 0) { stopAt = i; stopWhy = why0; }
            const step0 = {
                index: i, id: safeStr(it.id), kind: safeStr(it.kind), label: '',
                state: 'blocked', why: why0, action: null
            };
            steps.push(step0);
            stepByIndex.set(i, step0);
            continue;
        }
        const a = it.action;
        const def = defOf(a.kind);
        let state = 'runnable';
        let why = '';
        if (stopAt >= 0) {
            state = 'gated';
            why = 'after-stop';
        } else if (!def) {
            state = 'blocked';
            why = 'unknown-kind';
        } else if (a.after !== '') {
            const at = indexById.has(a.after) ? indexById.get(a.after) : -1;
            if (at < 0) { state = 'blocked'; why = 'after-unknown'; }
            else if (at >= i) { state = 'blocked'; why = 'after-order'; }
            else if (!stepByIndex.has(at) || stepByIndex.get(at).state !== 'runnable') { state = 'blocked'; why = 'after-blocked'; }
        }
        if (state === 'runnable') {
            if (typeof adapters[def.adapter] !== 'function') {
                state = 'blocked'; why = 'adapter-absent';
            } else {
                const sp = supports[def.adapter];
                if (Array.isArray(sp) && def.kind === 'sys.toggle' && sp.indexOf(a.args.target) < 0) {
                    state = 'blocked'; why = 'target-not-wired';
                }
            }
        }
        if (state === 'blocked' && stopAt < 0) { stopAt = i; stopWhy = why; }
        const step1 = { index: i, id: a.id, kind: a.kind, label: a.label, state, why, action: a };
        steps.push(step1);
        stepByIndex.set(i, step1);
    }
    const runnable = steps.filter((s) => s.state === 'runnable');
    const blocked = steps.filter((s) => s.state === 'blocked');
    const gated = steps.filter((s) => s.state === 'gated');
    let note = '可跑 ' + String(runnable.length) + ' 步';
    if (blocked.length > 0) {
        note += '；第 ' + String(stopAt + 1) + ' 步过不去（' + (QA_WHY[stopWhy] || stopWhy) + '）'
            + (gated.length > 0 ? '，后面 ' + String(gated.length) + ' 步不会跑' : '');
    }
    if (set.dropped.length > 0) note += '；' + set.note;
    return {
        kind: 'quick-action-chain-plan', ok: set.ok,
        state: set.state, configReadable: set.configReadable,
        steps, runnableIds: runnable.map((s) => s.id), blockedIds: blocked.map((s) => s.id),
        gatedIds: gated.map((s) => s.id),
        runnableCount: runnable.length, blockedCount: blocked.length, gatedCount: gated.length,
        stopAt, stopWhy, unknownKinds: set.unknownKinds, dropped: set.dropped,
        note, wroteNothing: true
    };
}

/**
 * 串联执行。**只调用注入的 adapters**，不写存储、不碰 DOM。
 *   · adapter 返回 undefined -> no-ack（没有回执不算成功）；
 *   · 返回 false 或 {ok:false} 或 {available:false} -> 失败并带上它给的说法；
 *   · 抛错 -> failed（异常不往外抛，链条自己兜住）；
 *   · 某一步失败 / 过不去 -> 后面全部 skipped 并记 skippedBy（第几步挡的）。
 */
export function runChain(actions, opts = {}) {
    const plan = planChain(actions, opts);
    const opt = (opts && typeof opts === 'object') ? opts : {};
    const adapters = (opt.adapters && typeof opt.adapters === 'object') ? opt.adapters : {};
    const steps = [];
    let blockedAt = -1;
    for (const p of plan.steps) {
        if (blockedAt >= 0) {
            steps.push({
                index: p.index, id: p.id, kind: p.kind, label: p.label,
                state: 'skipped', why: 'after-stop', skippedBy: blockedAt, ack: null
            });
            continue;
        }
        if (p.state !== 'runnable') {
            steps.push({
                index: p.index, id: p.id, kind: p.kind, label: p.label,
                state: 'unsupported', why: p.why, skippedBy: -1, ack: null
            });
            blockedAt = p.index;
            continue;
        }
        const def = defOf(p.kind);
        const fn = (def && typeof adapters[def.adapter] === 'function') ? adapters[def.adapter] : null;
        if (!fn) {
            steps.push({
                index: p.index, id: p.id, kind: p.kind, label: p.label,
                state: 'unsupported', why: 'adapter-absent', skippedBy: -1, ack: null
            });
            blockedAt = p.index;
            continue;
        }
        let ack = null;
        let state = 'done';
        let why = '';
        try {
            ack = fn(p.action.args, p.action);
        } catch (_e) {
            ack = null;
            state = 'failed';
            why = 'threw:' + safeStr(String((_e && _e.message) || _e || 'throw')).slice(0, 80);
        }
        if (state === 'done') {
            if (ack === undefined) { state = 'failed'; why = 'no-ack'; }
            else if (ack === false) { state = 'failed'; why = 'adapter-said-no'; }
            else if (ack && typeof ack === 'object') {
                if (ack.ok === false) { state = 'failed'; why = 'adapter-said-no:' + (safeStr(ack.reason) || ''); }
                else if (ack.available === false) { state = 'failed'; why = 'unavailable'; }
            }
        }
        if (state !== 'done' && blockedAt < 0) blockedAt = p.index;
        steps.push({
            index: p.index, id: p.id, kind: p.kind, label: p.label,
            state, why, skippedBy: -1,
            ack: (ack === undefined) ? null : ack
        });
    }
    const done = steps.filter((s) => s.state === 'done').length;
    const failed = steps.filter((s) => s.state === 'failed').length;
    const unsupported = steps.filter((s) => s.state === 'unsupported').length;
    const skipped = steps.filter((s) => s.state === 'skipped').length;
    let note = '跑了 ' + String(done + failed + unsupported) + ' 步，成 ' + String(done) + ' 步';
    if (failed > 0) note += '，败 ' + String(failed) + ' 步';
    if (unsupported > 0) note += '，没接上 ' + String(unsupported) + ' 步';
    if (skipped > 0) note += '，没跑 ' + String(skipped) + ' 步';
    return {
        kind: 'quick-action-chain-run',
        ok: failed === 0 && unsupported === 0,
        plan, steps, doneCount: done, failedCount: failed,
        unsupportedCount: unsupported, skippedCount: skipped,
        blockedAt, note
    };
}

/** 一步的真实说法（回执 detail 用，不修饰）。 */
function detailOf(step) {
    if (step.state === 'done') return '做完了';
    const name = QA_WHY[step.why] || step.why;
    if (step.state === 'skipped') {
        /* 跳过的那步自己的 why 一定是 after-stop（它当然是被前面停的），
         *   所以这里不再把 after-stop 这个名字念一遍，只说是第几步挡的。 */
        return '没跑：第 ' + String(Number(step.skippedBy) + 1) + ' 步没过，它前面就断了';
    }
    return '没成：' + name;
}

/**
 * 把一条链的执行结果映射成**既有回执内核**的五态，并给出不许撒谎的汇总。
 *   done -> saved；failed -> retryable_failure；unsupported -> rejected；skipped -> cancelled。
 *   actionKey = chainId + ':' + 步 id，走 planActionReceipt 的一分钟幂等窗口：
 *   同一条链在窗口内重算，会拿到 replayed=true 的原回执，不重复记。
 */
export function receiptOf(chain, opts = {}) {
    const opt = (opts && typeof opts === 'object') ? opts : {};
    const steps = (chain && Array.isArray(chain.steps)) ? chain.steps : [];
    const appId = safeStr(opt.appId) || 'quick-actions';
    const chainId = safeStr(opt.chainId) || 'chain';
    const now = (typeof opt.now === 'number') ? opt.now : Date.now();
    let list = normalizeReceiptList(opt.existing);
    const receipts = [];
    for (const s of steps) {
        const status = s.state === 'done' ? AR_STATUS.SAVED
            : s.state === 'failed' ? AR_STATUS.RETRYABLE_FAILURE
                : s.state === 'unsupported' ? AR_STATUS.REJECTED
                    : AR_STATUS.CANCELLED;
        const draft = {
            actionKey: chainId + ':' + s.id,
            appId,
            actionType: safeStr(s.kind) || 'unknown',
            title: safeStr(s.label) || '快捷动作',
            detail: detailOf(s),
            status,
            confirmed: true
        };
        const planned = planActionReceipt(list, draft, now);
        if (planned.ok) {
            list = planned.nextList;
            receipts.push(planned.receipt);
        } else {
            receipts.push({
                id: '', actionKey: draft.actionKey, appId, actionType: draft.actionType,
                title: draft.title, detail: draft.detail, status, replayed: false,
                unplanned: planned.why
            });
        }
    }
    const count = (st) => receipts.filter((r) => r.status === st).length;
    const saved = count(AR_STATUS.SAVED);
    const failed = count(AR_STATUS.RETRYABLE_FAILURE);
    const rejected = count(AR_STATUS.REJECTED);
    const cancelled = count(AR_STATUS.CANCELLED);
    const replayed = receipts.filter((r) => r.replayed === true).length;
    const verdict = (failed > 0 || rejected > 0) ? 'blocked'
        : (cancelled > 0 ? 'partial' : 'all-done');
    let line = '回执 ' + String(receipts.length) + ' 条：成 ' + String(saved) + '，失败 ' + String(failed)
        + '，没接上 ' + String(rejected) + '，没跑 ' + String(cancelled);
    if (replayed > 0) line += '（其中 ' + String(replayed) + ' 条是重复提交，用回原来的回执）';
    if (verdict !== 'all-done') line += '：不是「全部成功」';
    return {
        kind: 'quick-action-receipt',
        receipts, nextList: list,
        savedCount: saved, failedCount: failed, rejectedCount: rejected,
        cancelledCount: cancelled, replayedCount: replayed,
        verdict, line
    };
}

/** 触发源判定：这个类型能不能从这儿触发。 */
export function triggerOf(kind, trigger) {
    const def = defOf(kind);
    const t = safeStr(trigger);
    if (!def) {
        return {
            ok: false, allowed: false, why: 'unknown-kind', kind: safeStr(kind),
            triggers: [], note: ''
        };
    }
    const triggers = def.triggers.slice();
    if (t === '') {
        return { ok: false, allowed: false, why: 'empty-trigger', kind: def.kind, trigger: '', triggers, note: '没说从哪儿触发' };
    }
    if (QA_TRIGGERS.indexOf(t) < 0) {
        return {
            ok: false, allowed: false, why: 'unknown-trigger', kind: def.kind, trigger: t, triggers,
            note: '不认识的触发源：' + t
        };
    }
    const allowed = triggers.indexOf(t) >= 0;
    return {
        ok: true, allowed, why: allowed ? '' : 'trigger-not-allowed',
        kind: def.kind, trigger: t, triggers,
        note: allowed ? '' : (def.label + ' 不支持从「' + t + '」触发（只允许 ' + triggers.join(' / ') + '）')
    };
}

/**
 * 编辑。五种子操作：add / remove / move / update / clear。
 *   一律返回**新数组**，原集合一个字都不动；每一步接受或拒绝都写进 rejected。
 */
export function editOf(set, op) {
    const base = normalizeActionSet(set);
    let actions = base.actions.map(cloneAction);
    const rejected = [];
    const o = (op && typeof op === 'object' && !Array.isArray(op)) ? op : {};
    const name = safeStr(o.op);
    if (name === '') {
        return { ok: false, actions, changed: false, rejected: [{ index: -1, id: '', why: 'missing-op' }], note: '没说要改什么' };
    }
    let changed = false;
    if (name === 'clear') {
        changed = actions.length > 0;
        actions = [];
    } else if (name === 'add') {
        const norm = normalizeAction(o.action, actions.length);
        if (!norm.ok) {
            rejected.push({ index: -1, id: '', why: norm.why, kind: safeStr(norm.kind), arg: safeStr(norm.arg) });
        } else if (actions.length >= QA_MAX_ACTIONS) {
            rejected.push({ index: -1, id: norm.action.id, why: 'over-cap' });
        } else if (actions.some((a) => a.id === norm.action.id)) {
            rejected.push({ index: -1, id: norm.action.id, why: 'dup-id' });
        } else {
            actions.push(norm.action);
            changed = true;
        }
    } else if (name === 'remove') {
        const id = safeStr(o.id);
        const at = actions.findIndex((a) => a.id === id);
        if (at < 0) rejected.push({ index: -1, id, why: 'no-such-id' });
        else { actions.splice(at, 1); changed = true; }
    } else if (name === 'move') {
        const id = safeStr(o.id);
        const at = actions.findIndex((a) => a.id === id);
        const to = Number.parseInt(String(o.to ?? ''), 10);
        if (at < 0) rejected.push({ index: -1, id, why: 'no-such-id' });
        else if (!Number.isFinite(to) || to < 0 || to >= actions.length) {
            rejected.push({ index: at, id, why: 'out-of-range' });
        } else if (to !== at) {
            const [item] = actions.splice(at, 1);
            actions.splice(to, 0, item);
            changed = true;
        }
    } else if (name === 'update') {
        const id = safeStr(o.id);
        const at = actions.findIndex((a) => a.id === id);
        if (at < 0) {
            rejected.push({ index: -1, id, why: 'no-such-id' });
        } else {
            const cur = actions[at];
            const patch = (o.patch && typeof o.patch === 'object') ? o.patch : {};
            const merged = {
                id: cur.id,
                kind: safeStr(patch.kind) || cur.kind,
                label: patch.label !== undefined ? safeStr(patch.label) : cur.label,
                args: (patch.args && typeof patch.args === 'object') ? patch.args : cur.args,
                after: patch.after !== undefined ? safeStr(patch.after) : cur.after
            };
            const norm = normalizeAction(merged, at);
            if (!norm.ok) {
                rejected.push({ index: at, id, why: norm.why, arg: safeStr(norm.arg) });
            } else {
                actions[at] = norm.action;
                changed = true;
            }
        }
    } else {
        rejected.push({ index: -1, id: '', why: 'missing-op', op: name });
    }
    let note = changed ? '改了' : '没改';
    if (rejected.length > 0) {
        note = '拒了 ' + String(rejected.length) + ' 条（'
            + rejected.map((r) => (QA_WHY[r.why] || r.why) + (r.arg ? ':' + r.arg : '')).join('、') + '）';
    }
    return { ok: rejected.length === 0, actions, changed, rejected, note };
}

/** 读存储。absent / malformed / ok 三态分开报；存储抛错报 unreadable，不按空处理。 */
export function loadActions(storage) {
    let raw = null;
    let threw = false;
    try { raw = storage?.get?.(QA_STORAGE_KEY, null); } catch (_e) { threw = true; }
    if (threw) {
        return {
            state: 'unreadable', configReadable: false, actions: [], dropped: [], unknownKinds: [],
            note: '快捷动作读不出来（存储抛错）：不按空处理，如实报读不出来'
        };
    }
    const set = normalizeActionSet(raw);
    return {
        state: set.state, configReadable: set.configReadable,
        actions: set.actions, dropped: set.dropped, unknownKinds: set.unknownKinds,
        note: set.note
    };
}

/**
 * 写存储。写不进去必须报 ok:false —— 不许把「没写进去」说成「已保存」。
 * 落盘形态固定为 { schema, actions }，版本号随 QA_SCHEMA 走。
 */
export function saveActions(storage, list) {
    const set = normalizeActionSet(list);
    const payload = JSON.stringify({
        schema: QA_SCHEMA,
        actions: set.actions.map(plainOf)
    });
    let wrote = false;
    try {
        const s = storage?.set?.(QA_STORAGE_KEY, payload);
        wrote = (s === undefined || s === null || s === true);
    } catch (_e) { wrote = false; }
    if (!wrote) {
        return {
            ok: false, why: 'storage-unavailable', wrote: false, count: 0,
            payload, skipped: set.dropped, note: '没写进去（不是「已保存」）'
        };
    }
    let note = '存了 ' + String(set.actions.length) + ' 步';
    if (set.dropped.length > 0) note += '；' + set.note;
    return { ok: true, why: '', wrote: true, count: set.actions.length, payload, skipped: set.dropped, note };
}

/** 自检 A 到 H：把上面每条口径各钉一条，跑不绿就是口径漏了。 */
export function quickActionsSelfCheck() {
    const checks = [];
    const push = (id, ok, detail) => { checks.push({ id, ok: !!ok, detail: String(detail || '') }); };

    /* A：目录完整性——每个类型都要有 adapter、参数规格、触发源。 */
    let catalogOk = ACTION_CATALOG.length > 0;
    for (const d of ACTION_CATALOG) {
        if (safeStr(d.adapter) === '') catalogOk = false;
        if (!Array.isArray(d.args)) catalogOk = false;
        if (!Array.isArray(d.triggers) || d.triggers.length === 0) catalogOk = false;
    }
    push('A', catalogOk, '目录 ' + String(ACTION_CATALOG.length) + ' 类');

    /* B：目录外类型必拒，并把原写法带回去。 */
    const b = normalizeAction({ kind: 'new_chat', args: {} });
    push('B', b.ok === false && b.why === 'unknown-kind' && b.kind === 'new_chat', b.why);

    /* C：缺参数必拒，且说清缺哪个。 */
    const c1 = normalizeAction({ kind: 'app.open' });
    const c2 = normalizeAction({ kind: 'app.open', args: { appId: 'wechat' } });
    push('C', c1.ok === false && c1.why === 'missing-arg' && c1.arg === 'appId' && c2.ok === true, c1.why + '/' + c2.why);

    /* D：串联的第一个过不去，后面全 gated（不是能跑几步算几步）。 */
    const dSet = [
        { id: 's1', kind: 'app.open', args: { appId: 'wechat' } },
        { id: 's2', kind: 'app.home' },
        { id: 's3', kind: 'sys.lock' }
    ];
    const dPlan = planChain(dSet, { adapters: { openApp: () => true } });
    push('D', dPlan.runnableCount === 1 && dPlan.blockedCount === 1 && dPlan.gatedCount === 1
        && dPlan.stopAt === 1 && dPlan.blockedIds[0] === 's2', dPlan.note);

    /* E：执行时某步失败，后面跳过，且 skippedBy 指向那一步。 */
    const eRun = runChain([
        { id: 'e1', kind: 'app.open', args: { appId: 'wechat' } },
        { id: 'e2', kind: 'app.home' }
    ], { adapters: { openApp: () => ({ ok: false, reason: 'no-such-app' }), goHome: () => true } });
    push('E', eRun.doneCount === 0 && eRun.failedCount === 1 && eRun.skippedCount === 1
        && eRun.steps[1].state === 'skipped' && eRun.steps[1].skippedBy === 0, eRun.note);

    /* F：adapter 返回 undefined 判 no-ack（没有回执不算成功）。 */
    const fRun = runChain([{ id: 'f1', kind: 'sys.lock' }], { adapters: { lockNow: () => undefined } });
    push('F', fRun.steps[0].state === 'failed' && fRun.steps[0].why === 'no-ack', fRun.steps[0].why);

    /* G：回执不许在没全成的时候说「全部成功」。 */
    const g = receiptOf(fRun, { chainId: 'g', appId: 'quick-actions', now: 1000 });
    push('G', g.verdict !== 'all-done' && g.line.indexOf('不是「全部成功」') >= 0, g.line);

    /* H：触发源矩阵——打开 App 不许从定时触发。 */
    const h1 = triggerOf('app.open', 'timer');
    const h2 = triggerOf('app.open', 'manual');
    const h3 = triggerOf('app.open', 'everyday');
    push('H', h1.allowed === false && h1.why === 'trigger-not-allowed'
        && h2.allowed === true && h3.ok === false && h3.why === 'unknown-trigger',
        h1.why + '/' + h3.why);

    /* I：归一就被丢掉的项也必须占一步（链条不许静默变短）。 */
    const iPlan = planChain([
        { id: 'i1', kind: 'app.home' },
        { id: 'i2', kind: 'app.open', args: {} }
    ], { adapters: { goHome: () => true } });
    push('I', iPlan.steps.length === 2 && iPlan.steps[1].state === 'blocked'
        && iPlan.steps[1].why === 'missing-arg', '步数 ' + String(iPlan.steps.length) + '/' + (iPlan.steps[1] || {}).why);

    /* J：依赖写在后面判 after-order，写在不存在判 after-unknown（两种修法不同）。 */
    const j1 = planChain([
        { id: 'j1', kind: 'app.home', after: 'j2' },
        { id: 'j2', kind: 'sys.lock' }
    ], { adapters: { goHome: () => true, lockNow: () => true } });
    const j2 = planChain([{ id: 'k1', kind: 'app.home', after: 'nope' }], { adapters: { goHome: () => true } });
    push('J', j1.stopWhy === 'after-order' && j2.stopWhy === 'after-unknown', j1.stopWhy + '/' + j2.stopWhy);

    const ok = checks.every((x) => x.ok);
    return { ok, checks, line: ok ? ('快捷动作自检 ' + String(checks.length) + ' 项全过') : '快捷动作自检有红' };
}
