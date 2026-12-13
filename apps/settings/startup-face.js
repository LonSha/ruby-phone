import { numOrNull as gate } from '../../config/num-gate.js';
/**
 * apps/settings/startup-face.js — R28-EO12 启动性能面（纯函数，不碰 storage、不碰 DOM）
 *
 * 【这一包治的债】启动的读数早就有了，但**六件事里只有一件是真接上的**：
 *   · `config/boot-timing.js` 有完整计时（`createBootTiming`），`index.js` 也真的在收段 ——
 *     但收完只 `console.log` 一行，用户侧一处都看不到；
 *   · `config/boot-budget.js` 有预算表与 `judgeBoot`，`STAGE_SOURCES` 甚至把「预算阶段名」
 *     与「真实段名」对上了 —— 可判定只被 `config/shell-acceptance.js`（验收脚本）与
 *     `apps/diagnose/diagnose-data.js`（诊断页）调用，**真启动的快照从来没被自己的预算判过**；
 *   · `config/boot-fallback.js` 有 `awaitWithBudget` 与 `createBootGuard`，
 *     但 `awaitWithBudget` 全仓**零调用**（除自身），`createBootGuard` 只有诊断页为了读数造过一个 ——
 *     也就是说一个挂住的动态 import 到今天仍然能把启动一直卡住；
 *   · 骨架屏：全仓没有任何一处在首屏数据没到时先给个骨架；
 *   · 降级：没有任何一处按「这次启动超没超预算」改变启动行为；
 *   · 报告：只有控制台那一行。
 *   这一包把六件事做成**可核对的读数**，并只在这里出判断 —— 真启动、真守卫、真骨架
 *   分别在 `index.js` 与 `phone/boot-skeleton.js`，本文件一个 storage 都不碰。
 *
 * 【六件事】段（phases）/ 预算（budget）/ 超时（timeout）/ 骨架（skeleton）/
 *   降级（degradation）/ 报告（report）。
 *
 * 【四条不许含糊的地方】
 *   ① 没有钟就不许报「达标」：`clock === 'absent'` 时一律 unmeasurable，
 *      段只有次数没有毫秒 —— 不拿 0 冒充「很快」；
 *   ② 预算表与阶段名只读真源（`BOOT_BUDGET` / `BUDGET_STAGES` / `STAGE_SOURCES`），
 *      本文件绝不另写一份阈值；
 *   ③ 「没装守卫」与「装了一路没超时」不是一回事：前者 state 是 `absent`，
 *      不许写成「零超时」；
 *   ④ 骨架出不出、降几档都要给依据（哪一段超了多少），不给无凭据的建议。
 */
import {
    BOOT_BUDGET, BUDGET_STAGES, STAGE_SOURCES, judgeBoot
} from '../../config/boot-budget.js';
import { BOOT_PHASES, DEFAULT_FALLBACK_MS } from '../../config/boot-fallback.js';
/* ---------------------------------------------------------------- 常量 */
/** 六件事（少一件就是半包）。 */
export const STARTUP_LEGS = Object.freeze(['phases', 'budget', 'timeout', 'skeleton', 'degradation', 'report']);
/** 骨架的三块（闭集：出哪几块要能被点名，不许"随便画点东西"）。 */
export const SKELETON_BLOCKS = Object.freeze(['shell', 'nav', 'list']);
/** 降级三档。 */
export const DEGRADE_TIERS = Object.freeze({
    normal: '照常（预算内，没有超时）',
    lean: '省一档（把非首屏必需的加载挪后）',
    minimal: '最小档（只出壳与骨架，其余等首屏之后再补）'
});
/** 本面的几个自家阈值（**不与预算表混**：这些是骨架与降级的口径，不是启动预算）。 */
export const STARTUP_LIMITS = Object.freeze({
    /** 首屏数据超过这个数就说明"慢"（骨架不该在 200ms 内闪一下）。 */
    slowFirstPaintMs: 600,
    /** 骨架最多留多久（留太久比没有骨架更糟：用户会以为卡死了）。 */
    maxHoldMs: 12000,
    /** 守卫的默认兜底预算（与真源同一条）。 */
    fallbackMs: DEFAULT_FALLBACK_MS
});
/** 预算阶段与真实段名的反查表（由真源现算，不抄第二份）。 */
const SOURCE_TO_STAGE = (function () {
    const m = new Map();
    const keys = Object.keys(STAGE_SOURCES);
    for (let i = 0; i < keys.length; i += 1) {
        const stage = keys[i];
        const srcs = STAGE_SOURCES[stage] || [];
        for (let j = 0; j < srcs.length; j += 1) m.set(srcs[j], stage);
    }
    return m;
})();
/* ---------------------------------------------------------------- 工具 */
function isPlain(v) {
    return !!v && typeof v === 'object' && !Array.isArray(v);
}
function str(v) {
    return typeof v === 'string' ? v : (v === null || v === undefined ? '' : String(v));
}
function numOr(v) {
    /* 纪律：**没读数就是没读数**。`Number(null)` 是 0、`Number('')` 也是 0，
     * 谁把这两个漏过去，就会把「没拿到」当成「很快」——本面不许这样。
     * [R29 收口] 光挡 null / undefined / 空串还不够：这个写法会把 [] 读成 0、把 true 读成 1。
     * 口径不在本地重写，直接转发到全仓唯一实现。 */
    return gate(v);
}
function listOf(v) {
    return Array.isArray(v) ? v : [];
}
function dash() {
    return '\u2014';
}
function msText(ms) {
    const n = numOr(ms);
    return n === null ? dash() : (String(Math.round(n)) + ' 毫秒');
}
/* ---------------------------------------------------------------- 一、段 */
/**
 * 段：把 `bootTiming.collect()` 的读数按**段名**归并成一张表。
 *
 * @param {object|null} snap collect() 读数（`{clock, segments, totalMs, modules, firstDataMs}`）
 * @returns `{state, clock, rows, unknownNames, total, firstDataMs, line}`
 *   - `state`：`unknown`（读不到快照）/ `empty`（快照在但一段都没有）/ `ok`；
 *   - 同名段**累加**（重复加载要靠次数看出来，靠 ms 看不出来）；
 *   - 段名映射不到任何预算阶段时进 `unknownNames` 并**不编预算**。
 */
export function phasesOf(snap) {
    if (!isPlain(snap)) {
        return {
            state: 'unknown',
            clock: 'absent',
            rows: [],
            unknownNames: [],
            total: null,
            firstDataMs: null,
            line: '读不到启动快照（不是「启动很快」：是这份读数没拿到）'
        };
    }
    const clock = str(snap.clock) === 'ok' ? 'ok' : 'absent';
    const segs = listOf(snap.segments);
    const sums = new Map();
    const counts = new Map();
    for (let i = 0; i < segs.length; i += 1) {
        const seg = isPlain(segs[i]) ? segs[i] : null;
        if (!seg) continue;
        const name = str(seg.name);
        if (!name) continue;
        counts.set(name, (counts.get(name) || 0) + 1);
        const ms = numOr(seg.ms);
        if (ms === null) continue;
        sums.set(name, (sums.get(name) || 0) + ms);
    }
    const names = [];
    counts.forEach(function (_v, k) { names.push(k); });
    names.sort();
    const rows = [];
    const unknownNames = [];
    for (let i = 0; i < names.length; i += 1) {
        const name = names[i];
        const stage = SOURCE_TO_STAGE.get(name) || '';
        const budget = stage && typeof BOOT_BUDGET[stage] === 'number' ? BOOT_BUDGET[stage] : null;
        const ms = sums.has(name) ? sums.get(name) : null;
        if (!stage) unknownNames.push(name);
        rows.push({
            name,
            stage,
            budget,
            ms,
            count: counts.get(name) || 0,
            state: ms === null ? 'unmeasurable' : 'measured',
            over: (ms !== null && budget !== null) ? ms > budget : false
        });
    }
    const total = numOr(snap.totalMs);
    const firstDataMs = numOr(snap.firstDataMs);
    const parts = [];
    if (!rows.length) {
        parts.push('快照在，但一段都没有（没钟或没开过段）');
    } else {
        parts.push(String(rows.length) + ' 段');
        if (clock === 'absent') parts.push('没有钟：只有段数，没有毫秒（不拿 0 当「很快」）');
        else parts.push('合计 ' + msText(total));
        if (firstDataMs !== null) parts.push('首屏数据 ' + msText(firstDataMs));
        const repeat = rows.filter(function (r) { return r.count > 1; });
        if (repeat.length) {
            parts.push('有 ' + String(repeat.length) + ' 段被记了多次（重复加载线索）');
        }
        if (unknownNames.length) {
            parts.push('有 ' + String(unknownNames.length) + ' 个段名对不上任何预算阶段（不编预算）：' + unknownNames.join('、'));
        }
    }
    return {
        state: rows.length ? 'ok' : 'empty',
        clock,
        rows,
        unknownNames,
        total,
        firstDataMs,
        line: parts.join('；')
    };
}
/* ---------------------------------------------------------------- 二、预算 */
const VERDICT_TEXT = Object.freeze({
    absent: '没有快照，判不了',
    unmeasurable: '没有钟或总量读不出，判不了（不写「达标」）',
    over: '超预算',
    incomplete: '没超，但有段测不出（不许说达标）',
    within: '预算内'
});
/**
 * 预算：**只问真源 `judgeBoot`**，本函数不重算任何阈值，只把结论翻成人话。
 *
 * @param {object|null} snap collect() 读数
 * @returns `{state, verdict, verdictText, ok, totalMs, totalSource, totalBudget,
 *            exceeded, worst, stages, modules, line}`
 */
export function budgetOf(snap) {
    const j = judgeBoot(snap);
    const verdict = str(j.verdict) || 'absent';
    const totalBudget = (j.budget && typeof j.budget.total === 'number') ? j.budget.total : BOOT_BUDGET.total;
    const exceeded = listOf(j.exceeded).map(function (x) {
        return {
            stage: str(x.stage),
            budget: numOr(x.budget),
            actual: numOr(x.actual),
            overBy: numOr(x.overBy),
            unit: str(x.unit) || 'ms'
        };
    });
    const parts = [];
    parts.push(VERDICT_TEXT[verdict] || ('判据给了「' + verdict + '」'));
    if (j.totalMs !== null && j.totalMs !== undefined) {
        parts.push('合计 ' + msText(j.totalMs) + '（上限 ' + msText(totalBudget) + '）');
    }
    if (str(j.totalSource) === 'sum-of-spans') {
        parts.push('这个合计是「各段之和」，不是首屏墙钟（两者不是一回事）');
    }
    if (exceeded.length) {
        const top = exceeded.slice(0, 3).map(function (x) {
            return x.stage + ' 超 ' + (x.unit === 'count' ? (String(x.overBy) + ' 个') : msText(x.overBy));
        });
        parts.push('超的地方：' + top.join('、'));
    }
    const mods = isPlain(j.modules) ? j.modules : null;
    if (mods && mods.over === true) {
        parts.push('模块加载 ' + String(mods.actual) + ' 个，超过上限 ' + String(mods.budget) + ' 个');
    }
    return {
        state: verdict === 'absent' ? 'unknown' : 'ok',
        verdict,
        verdictText: VERDICT_TEXT[verdict] || verdict,
        ok: j.ok === true,
        totalMs: numOr(j.totalMs),
        totalSource: str(j.totalSource) || 'unmeasurable',
        totalBudget,
        exceeded,
        worst: isPlain(j.worst) ? j.worst : null,
        stages: listOf(j.stages),
        unmeasurableStages: listOf(j.unmeasurableStages),
        modules: mods,
        line: parts.join('；')
    };
}
/** 预算阶段清单（供页面画「三段各自多少预算」；读真源，不抄）。 */
export function budgetStagesOf() {
    return BUDGET_STAGES.map(function (stage) {
        return {
            stage,
            budget: typeof BOOT_BUDGET[stage] === 'number' ? BOOT_BUDGET[stage] : null,
            sources: (STAGE_SOURCES[stage] || [stage]).slice()
        };
    });
}
/* ---------------------------------------------------------------- 三、超时 */
/**
 * 超时：读守卫的面（`createBootGuard(...).face()`）。
 *
 * @param {object|null} guardFace
 * @returns `{state, timeouts, late, failures, fallbackMs, line}`
 *   `state`：`absent`（真启动没装守卫 —— 这一腿没有证据）/ `clean`（装了且一路按时）/
 *            `late`（有过超时并已兜底）/ `failed`（有步骤失败）。
 *   注：absent 与 clean **不同形**：前者是「没兜过底」，后者是「兜了没派上用场」。
 */
export function timeoutOf(guardFace) {
    if (!isPlain(guardFace)) {
        return {
            state: 'absent',
            timeouts: [],
            late: 0,
            failures: [],
            fallbackMs: STARTUP_LIMITS.fallbackMs,
            line: '真启动没有装守卫 —— 这一腿现在只能报「没兜过底」，不等于「零超时」'
        };
    }
    const fallbackMs = numOr(guardFace.fallbackMs) === null ? STARTUP_LIMITS.fallbackMs : numOr(guardFace.fallbackMs);
    const timeouts = listOf(guardFace.timeouts).map(function (x) {
        if (isPlain(x)) return { name: str(x.name), ms: numOr(x.ms) };
        return { name: str(x), ms: null };
    });
    const failures = listOf(guardFace.failures).map(function (x) {
        return isPlain(x) ? { name: str(x.name), why: str(x.why || x.message) } : { name: str(x), why: '' };
    });
    const late = numOr(guardFace.lateArrived) === null
        ? (listOf(guardFace.lateArrived).length)
        : numOr(guardFace.lateArrived);
    const base = str(guardFace.state);
    let state = 'clean';
    if (failures.length) state = 'failed';
    else if (timeouts.length) state = 'late';
    else if (base === 'absent') state = 'absent';
    const parts = [];
    parts.push('兜底预算 ' + msText(fallbackMs));
    if (state === 'absent') parts.push('守卫还没起过步（不是「零超时」）');
    else if (!timeouts.length) parts.push('一路没有超时');
    else {
        parts.push(String(timeouts.length) + ' 步超时');
        const names = timeouts.slice(0, 3).map(function (t) { return t.name || '(未具名)'; });
        parts.push('超的是：' + names.join('、'));
    }
    if (late) parts.push('有 ' + String(late) + ' 个迟到的结果回来了（已经补进去，不当没发生）');
    if (failures.length) parts.push(String(failures.length) + ' 步失败（不吞，逐条记着）');
    return { state, timeouts, late, failures, fallbackMs, line: parts.join('；') };
}
/* ---------------------------------------------------------------- 四、骨架 */
/**
 * 骨架：该不该出、出哪几块、什么时候撤。
 *
 * 依据三条（都要能说出来）：
 *   ① 首屏数据有没有读数：没有就说明现在还没到内容，骨架有意义；
 *   ② 首屏到得快不快：比 `slowFirstPaintMs` 还快，骨架会闪一下，不如不出；
 *   ③ 有没有钟：没钟时只出壳（不知道多慢，先给个壳，别假装进度）。
 *
 * @param {{state,clock,rows,total,firstDataMs}} phases `phasesOf` 的返回
 * @param {{verdict,totalMs}} budget `budgetOf` 的返回
 * @returns `{show, blocks, dismissAt, why, line}`
 */
export function skeletonOf(phases, budget) {
    const p = isPlain(phases) ? phases : {};
    const b = isPlain(budget) ? budget : {};
    const firstDataMs = numOr(p.firstDataMs);
    const slowAt = STARTUP_LIMITS.slowFirstPaintMs;
    const maxHold = STARTUP_LIMITS.maxHoldMs;
    if (p.state === 'unknown') {
        return {
            show: false,
            blocks: [],
            dismissAt: 'never',
            why: 'no-snapshot',
            line: '读不到启动快照，不猜该不该出骨架'
        };
    }
    if (str(p.clock) === 'absent') {
        return {
            show: true,
            blocks: ['shell'],
            dismissAt: 'first-paint',
            why: 'no-clock',
            line: '没有钟，不知道要等多久 —— 只出一块壳骨架，不给假进度'
        };
    }
    if (firstDataMs === null) {
        const over = str(b.verdict) === 'over';
        return {
            show: true,
            blocks: over ? SKELETON_BLOCKS.slice(0) : ['shell', 'nav'],
            dismissAt: 'first-paint',
            why: over ? 'over-budget' : 'no-first-data',
            line: over
                ? '首屏数据还没有读数，而且这次已经超预算 —— 三块骨架都出，让人知道是在加载不是在卡死'
                : '首屏数据还没有读数 —— 出壳与导航两块，首屏一到就撤'
        };
    }
    if (firstDataMs > maxHold) {
        return {
            show: true,
            blocks: ['shell'],
            dismissAt: 'timeout',
            why: 'too-slow',
            line: '首屏等了 ' + msText(firstDataMs) + '，超过骨架上限 ' + msText(maxHold) + ' —— 只留壳，别装作还在加载'
        };
    }
    if (firstDataMs > slowAt) {
        return {
            show: true,
            blocks: ['shell'],
            dismissAt: 'first-paint',
            why: 'slow-first-paint',
            line: '首屏 ' + msText(firstDataMs) + ' 比 ' + msText(slowAt) + ' 慢 —— 出一块壳骨架，够了就别闪'
        };
    }
    return {
        show: false,
        blocks: [],
        dismissAt: 'none',
        why: 'fast-enough',
        line: '首屏 ' + msText(firstDataMs) + '，比 ' + msText(slowAt) + ' 快 —— 出骨架只会闪一下，不出'
    };
}
/* ---------------------------------------------------------------- 五、降级 */
/**
 * 降级：按预算判定与超时读数决定这一档要不要少做点事。
 *
 * 三档口径（**每一档都说清跳什么**，不许只说"降级了"）：
 *   · normal  —— 预算内且没有超时：什么都不跳；
 *   · lean    —— 超预算 / 有一步超时：把「非首屏必需」的加载挪到首屏之后再补；
 *   · minimal —— 判不了（无钟）或超时两次以上 / 步骤失败：只出壳与骨架。
 *
 * @param {{verdict,exceeded,unmeasurableStages,modules}} budget
 * @param {{state,timeouts,failures}} timeout
 * @returns `{tier, tierText, skip, why, evidence, line}`
 */
export function degradationOf(budget, timeout) {
    const b = isPlain(budget) ? budget : {};
    const t = isPlain(timeout) ? timeout : {};
    const verdict = str(b.verdict) || 'absent';
    const timeouts = listOf(t.timeouts).length;
    const failures = listOf(t.failures).length;
    const skipLean = ['主题与皮肤（首屏之后补）', '非首屏 App 的样式投递', '更新检查'];
    const skipMinimal = skipLean.concat(['首屏之外的模块加载', '后台维护任务']);
    const evidence = [];
    if (verdict === 'over') {
        const worst = isPlain(b.worst) ? b.worst : null;
        if (worst) evidence.push('最超的一段是 ' + str(worst.stage) + '，超 ' + (str(worst.unit) === 'count' ? (String(worst.overBy) + ' 个') : msText(worst.overBy)));
    }
    if (verdict === 'unmeasurable') evidence.push('没有钟或总量读不出，没有证据说这次达标');
    if (timeouts) evidence.push('有 ' + String(timeouts) + ' 步超时（已经兜底过）');
    if (failures) evidence.push('有 ' + String(failures) + ' 步失败');
    if (verdict === 'absent' && !timeouts && !failures) {
        return {
            tier: 'normal',
            tierText: DEGRADE_TIERS.normal,
            skip: [],
            why: 'no-data',
            evidence,
            line: '没有判定也没有超时读数 —— 不拿「没数据」当降级理由，这一档照常'
        };
    }
    if (verdict === 'unmeasurable' || failures || timeouts >= 2) {
        return {
            tier: 'minimal',
            tierText: DEGRADE_TIERS.minimal,
            skip: skipMinimal,
            why: verdict === 'unmeasurable' ? 'unmeasurable' : (failures ? 'failed-step' : 'many-timeouts'),
            evidence,
            line: '降到最小档：' + skipMinimal.join('、') + '（依据：' + evidence.join('；') + '）'
        };
    }
    if (verdict === 'over' || timeouts === 1) {
        return {
            tier: 'lean',
            tierText: DEGRADE_TIERS.lean,
            skip: skipLean,
            why: verdict === 'over' ? 'over-budget' : 'one-timeout',
            evidence,
            line: '降到省一档：' + skipLean.join('、') + '（依据：' + evidence.join('；') + '）'
        };
    }
    return {
        tier: 'normal',
        tierText: DEGRADE_TIERS.normal,
        skip: [],
        why: 'within',
        evidence,
        line: '预算内且没有超时 —— 这一档什么都不跳'
    };
}
/* ---------------------------------------------------------------- 六、报告 */
/**
 * 报告：把六件事拼成一份**可复制的文本**（也可当 JSON 传出去）。
 *
 * @param {object} input `{version, at, phases, budget, timeout, skeleton, degradation, caps}`
 * @returns `{text, rows, json, line}`
 */
export function reportOf(input) {
    const o = isPlain(input) ? input : {};
    const phases = isPlain(o.phases) ? o.phases : phasesOf(null);
    const budget = isPlain(o.budget) ? o.budget : budgetOf(null);
    const timeout = isPlain(o.timeout) ? o.timeout : timeoutOf(null);
    const skeleton = isPlain(o.skeleton) ? o.skeleton : skeletonOf(phases, budget);
    const degradation = isPlain(o.degradation) ? o.degradation : degradationOf(budget, timeout);
    const rows = [];
    rows.push({ leg: '版本', v: str(o.version) || dash() });
    rows.push({ leg: '时刻', v: str(o.at) || dash() });
    rows.push({ leg: '段', v: phases.line || dash() });
    rows.push({ leg: '预算', v: budget.line || dash() });
    rows.push({ leg: '超时', v: timeout.line || dash() });
    rows.push({ leg: '骨架', v: skeleton.line || dash() });
    rows.push({ leg: '降级', v: degradation.tierText + '（' + degradation.line + '）' });
    if (isPlain(o.caps)) {
        const missing = listOf(o.caps.missing);
        rows.push({
            leg: '运行时能力',
            v: missing.length ? ('缺 ' + missing.join('、')) : '六项都在'
        });
    }
    const text = rows.map(function (r) { return r.leg + '：' + r.v; }).join('\n');
    const json = {
        schema: 'phone-startup-report@1',
        version: str(o.version),
        at: str(o.at),
        budgetVerdict: budget.verdict,
        totalMs: budget.totalMs,
        degradation: degradation.tier,
        skeleton: { show: skeleton.show, blocks: skeleton.blocks.slice(0), dismissAt: skeleton.dismissAt },
        timeoutState: timeout.state,
        phases: phases.rows.map(function (r) {
            return { name: r.name, ms: r.ms, count: r.count, state: r.state, stage: r.stage };
        })
    };
    return {
        text,
        rows,
        json,
        line: '报告 ' + String(rows.length) + ' 行（判定「' + (budget.verdictText || dash())
            + '」，降级「' + degradation.tier + '」）'
    };
}
/* ---------------------------------------------------------------- 自检 */
export function startupSelfCheck() {
    const bad = [];
    const ok = function (cond, msg) { if (!cond) bad.push(msg); };
    const seg = function (name, ms) { return { name, ms }; };
    /* ---- A 真源对齐 ---- */
    ok(BUDGET_STAGES.length === 3, 'A1 预算阶段三个（shell / router / first-data）');
    ok(BOOT_PHASES.length === 5, 'A2 启动阶段闭集五项');
    ok(budgetStagesOf().length === 3, 'A3 预算清单读真源');
    ok(budgetStagesOf()[0].budget === BOOT_BUDGET.shell, 'A4 预算值不另写一份');
    ok(SOURCE_TO_STAGE.get('core-modules') === 'shell', 'A5 预算阶段与真实段名的映射读真源');
    /* ---- B 段 ---- */
    const p1 = phasesOf({ clock: 'ok', segments: [seg('core-modules', 90), seg('ui-modules', 70), seg('first-data', 120)], totalMs: 260, firstDataMs: 260 });
    ok(p1.state === 'ok' && p1.rows.length === 3, 'B1 三段各一行');
    ok(p1.rows[0].stage === 'shell' && p1.rows[0].budget === BOOT_BUDGET.shell, 'B2 段上带预算');
    const uiRow = p1.rows.find(function (r) { return r.name === 'ui-modules'; });
    ok(!!uiRow && uiRow.stage === 'router', 'B3 ui-modules 归到 router');
    ok(phasesOf(null).state === 'unknown', 'B4 读不到快照是 unknown');
    ok(phasesOf(null).line.indexOf('不是「启动很快」') !== -1, 'B5 unknown 要说清不是很快');
    const p2 = phasesOf({ clock: 'ok', segments: [seg('core-modules', 50), seg('core-modules', 30)] });
    ok(p2.rows.length === 1 && p2.rows[0].ms === 80 && p2.rows[0].count === 2, 'B6 同名段累加且记次数');
    ok(p2.line.indexOf('重复加载') !== -1, 'B7 多次记要说是重复加载线索');
    const p3 = phasesOf({ clock: 'absent', segments: [{ name: 'shell' }] });
    ok(p3.clock === 'absent' && p3.rows[0].ms === null, 'B8 无钟的段给 null 不编 0');
    ok(p3.rows[0].state === 'unmeasurable', 'B9 无钟的段是 unmeasurable');
    ok(p3.line.indexOf('不拿 0') !== -1, 'B10 无钟要说清不拿 0 冒充');
    const p4 = phasesOf({ clock: 'ok', segments: [seg('weird-stage', 10)] });
    ok(p4.unknownNames.length === 1 && p4.rows[0].budget === null, 'B11 对不上阶段的段不编预算');
    ok(p4.line.indexOf('不编预算') !== -1, 'B12 要说清不编预算');
    ok(phasesOf({ clock: 'ok', segments: [] }).state === 'empty', 'B13 没段是 empty');
    /* ---- C 预算 ---- */
    const b1 = budgetOf({ clock: 'ok', segments: [seg('core-modules', 90)], totalMs: 90, firstDataMs: 90 });
    ok(b1.verdict === 'within' && b1.ok === true, 'C1 预算内判 within');
    ok(b1.totalBudget === BOOT_BUDGET.total, 'C2 总量上限读真源');
    const b2 = budgetOf({ clock: 'ok', segments: [seg('core-modules', 900)], totalMs: 900, firstDataMs: 900 });
    ok(b2.verdict === 'over' && b2.exceeded.length > 0, 'C3 超了就 over');
    ok(b2.line.indexOf('超的地方') !== -1, 'C4 要说清哪段超了多少');
    const b3 = budgetOf({ clock: 'absent', segments: [seg('core-modules', 10)], totalMs: 10 });
    ok(b3.verdict === 'unmeasurable', 'C5 无钟判不了');
    ok(b3.verdictText.indexOf('不写「达标」') !== -1, 'C6 无钟不许说达标');
    ok(budgetOf(null).state === 'unknown', 'C7 没快照是 unknown');
    const b4 = budgetOf({ clock: 'ok', segments: [], totalMs: null });
    ok(b4.verdict === 'unmeasurable', 'C8 总量读不出也是判不了');
    /* ---- D 超时 ---- */
    const t1 = timeoutOf(null);
    ok(t1.state === 'absent', 'D1 没装守卫是 absent');
    ok(t1.line.indexOf('不等于「零超时」') !== -1, 'D2 absent 与零超时不同形');
    const t2 = timeoutOf({ state: 'ok', timeouts: [], failures: [], lateArrived: [], fallbackMs: 12000 });
    ok(t2.state === 'clean', 'D3 装了没超时是 clean');
    const t3 = timeoutOf({ state: 'degraded', timeouts: [{ name: 'core-modules', ms: 12000 }], failures: [], lateArrived: [{}] });
    ok(t3.state === 'late' && t3.timeouts.length === 1, 'D4 超时是 late 并点名');
    ok(t3.late === 1, 'D5 迟到的结果要计数');
    ok(t3.line.indexOf('不当没发生') !== -1, 'D6 迟到不许当没发生');
    const t4 = timeoutOf({ timeouts: [], failures: [{ name: 'storage', why: 'boom' }] });
    ok(t4.state === 'failed' && t4.failures.length === 1, 'D7 步骤失败单列');
    /* ---- E 骨架 ---- */
    const s1 = skeletonOf(phasesOf(null), budgetOf(null));
    ok(s1.show === false && s1.why === 'no-snapshot', 'E1 没读数不猜骨架');
    const s2 = skeletonOf(p3, budgetOf({ clock: 'absent', segments: [], totalMs: null }));
    ok(s2.show === true && s2.blocks.length === 1 && s2.blocks[0] === 'shell', 'E2 无钟只出壳');
    ok(s2.line.indexOf('不给假进度') !== -1, 'E3 无钟不许假装进度');
    const s3 = skeletonOf(p1, b1);
    ok(s3.show === false && s3.why === 'fast-enough', 'E4 首屏够快就不出骨架');
    const pNoData = phasesOf({ clock: 'ok', segments: [seg('core-modules', 900)], totalMs: 900 });
    const s4 = skeletonOf(pNoData, b2);
    ok(s4.show === true && s4.blocks.length === 3, 'E5 没首屏读数且超预算，三块都出');
    ok(s4.why === 'over-budget', 'E6 依据是 over-budget');
    const s5 = skeletonOf(pNoData, b1);
    ok(s5.blocks.length === 2 && s5.why === 'no-first-data', 'E7 没超预算时出两块');
    const pSlow = phasesOf({ clock: 'ok', segments: [seg('first-data', 15000)], firstDataMs: 15000, totalMs: 15000 });
    ok(skeletonOf(pSlow, b2).dismissAt === 'timeout', 'E8 慢过头只留壳并按时撤');
    const pMid = phasesOf({ clock: 'ok', segments: [seg('first-data', 900)], firstDataMs: 900, totalMs: 900 });
    ok(skeletonOf(pMid, b2).why === 'slow-first-paint', 'E9 比阈值慢就出一块壳');
    /* ---- F 降级 ---- */
    const d1 = degradationOf(b1, t2);
    ok(d1.tier === 'normal' && d1.skip.length === 0, 'F1 预算内无超时照常');
    const d2 = degradationOf(b2, t2);
    ok(d2.tier === 'lean' && d2.skip.length > 0, 'F2 超预算降到省一档');
    ok(d2.line.indexOf('依据：') !== -1, 'F3 降级要给依据');
    const d3 = degradationOf(b3, t2);
    ok(d3.tier === 'minimal' && d3.why === 'unmeasurable', 'F4 判不了降到最小档');
    const d4 = degradationOf(b1, t3);
    ok(d4.tier === 'lean' && d4.why === 'one-timeout', 'F5 一次超时省一档');
    const t5 = timeoutOf({ timeouts: [{ name: 'a' }, { name: 'b' }], failures: [] });
    ok(degradationOf(b1, t5).tier === 'minimal', 'F6 两次超时最小档');
    const d5 = degradationOf(budgetOf(null), timeoutOf(null));
    ok(d5.tier === 'normal' && d5.why === 'no-data', 'F7 没数据不当降级理由');
    /* ---- G 报告 ---- */
    const r1 = reportOf({ version: '4.218.0', at: '2026-12-11 08:00', phases: p1, budget: b1, timeout: t2, skeleton: s3, degradation: d1 });
    ok(r1.rows.length === 7, 'G1 七行（六腿 + 版本时刻）');
    ok(r1.text.indexOf('预算：') !== -1 && r1.text.indexOf('降级：') !== -1, 'G2 文本里六腿都在');
    ok(r1.json.schema === 'phone-startup-report@1', 'G3 JSON 带版本标记');
    ok(r1.json.phases.length === 3, 'G4 JSON 带逐段');
    const r2 = reportOf({ caps: { missing: ['allSettled'] } });
    ok(r2.rows.length === 8, 'G5 给能力读数就多一行');
    ok(r2.text.indexOf('缺 allSettled') !== -1, 'G6 缺能力要点名');
    ok(reportOf({}).rows[0].v === dash(), 'G7 没版本就给横线不编');
    /* ---- H 六件事齐全 ---- */
    ok(STARTUP_LEGS.length === 6, 'H1 六件事');
    ok(SKELETON_BLOCKS.length === 3, 'H2 骨架三块闭集');
    ok(Object.keys(DEGRADE_TIERS).length === 3, 'H3 降级三档');
    ok(STARTUP_LIMITS.fallbackMs === DEFAULT_FALLBACK_MS, 'H4 兜底预算与真源同一条');
    /* ---- I 「不编 0」纪律（没读数不许变成 0 毫秒） ---- */
    ok(phasesOf({ clock: 'ok', segments: [{ name: 'shell', ms: null }] }).rows[0].ms === null, 'I1 段毫秒是 null 就不给 0');
    ok(phasesOf({ clock: 'ok', segments: [{ name: 'shell', ms: '' }] }).rows[0].state === 'unmeasurable', 'I2 空串也不当 0 毫秒');
    ok(budgetOf({ clock: 'ok', segments: [], totalMs: null }).totalMs === null, 'I3 总量 null 不变 0');
    const bFast = budgetOf({ clock: 'ok', segments: [seg('core-modules', 100)], totalMs: 100 });
    ok(skeletonOf(phasesOf({ clock: 'ok', segments: [seg('core-modules', 100)], totalMs: 100 }), bFast).why === 'no-first-data', 'I4 首屏没读数就是没读数（不当 0 毫秒的快）');
    ok(timeoutOf({ timeouts: [{ name: 'a' }], failures: [] }).timeouts[0].ms === null, 'I5 超时没记毫秒就不给 0');
    return {
        ok: bad.length === 0,
        bad,
        sample: 'phases=' + String(p1.rows.length) + ' verdict=' + b2.verdict
            + ' tier=' + d2.tier + ' skeleton=' + String(s4.blocks.length)
    };
}
export default {
    STARTUP_LEGS,
    SKELETON_BLOCKS,
    DEGRADE_TIERS,
    STARTUP_LIMITS,
    phasesOf,
    budgetOf,
    budgetStagesOf,
    timeoutOf,
    skeletonOf,
    degradationOf,
    reportOf,
    startupSelfCheck
};