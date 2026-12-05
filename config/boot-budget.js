/* ============================================================
 * config/boot-budget.js — 首屏可交互预算 [R26-O1]
 * ------------------------------------------------------------
 * 【治的欠账】
 *   R26-O1 原文：「R25-O4 给的是**读数**，不是**预算**；没有阈值就没有回归」。
 *   验收口径：① 给出预算值；② 超预算时给出「超了哪一段」；③ 连续三版趋势可看。
 *
 * 【本模块的边界（读清楚再改）】
 *   ✅ 预算表 + 判定 + 趋势：纯函数，输入就是 `boot-timing.js` 的 `collect()` 读数。
 *   ❌ 不改任何加载路径：这里只回答「超没超、超在哪、比上一版快了还是慢了」。
 *
 * 【三条必须有名字的形态（否则用户只看到一句「慢」）】
 *   · `over`        —— 超了：`exceeded` 逐段点名（段名、预算、实测、超了多少），
 *                      `worst` 指向最该先修的那一段；**总预算超**也单独占一条（各段都不超
 *                      但加起来超，往往是段太多了 —— 这跟「某一段慢」是两种病）。
 *   · `incomplete`  —— 有段**不可测时**（`ms: null`）：不许判 within（"读不到"不是"很快"）。
 *   · `unmeasurable`—— 整个环境无钟（`clock:'absent'`）：如实说测不了，不编 0。
 *
 * 【趋势怎么算（免得被读成"预测"）】
 *   只看**首尾两版**的 `totalMs` 差：`up` / `down` / `flat`（容差 5%）；少于三版 ⇒
 *   `insufficient` —— 两版之间抖动说明不了趋势，本仓不吃「一版就宣布变快」这套。
 * ============================================================ */

/** 预算表（**唯一真源**：门禁与界面都读这里，不许在别处另写一份阈值）。 */
export const BOOT_BUDGET = Object.freeze({
    shell: 120,        // 壳（面板/样式/壳结构）建起来
    router: 80,        // 路由就位（能识别当前 tab）
    'first-data': 300, // 首屏数据到位（能看见内容而不是骨架）
    total: 600,        // 合计上限：各段都合规但段数失控时由它兜底
    /* [P3-12] 模块加载次数的上限。**单位是个，不是 ms** —— 所以它不进 BUDGET_STAGES、
     *   不与 ms 段按 overBy 混排（「超了 2 个模块」和「超了 20ms」不是一种病）。
     *   为什么要有这条：启动慢最常见的原因不是某段慢，而是**加载点暴涨**；
     *   只给 ms 预算的话，多加载 30 个模块这件事在读数里没有名字。 */
    modules: 40
});

/** 参与分段判定的阶段名（不含 total 与 modules：后两者单位/判法都不同）。 */
export const BUDGET_STAGES = Object.freeze(Object.keys(BOOT_BUDGET).filter((k) => k !== 'total' && k !== 'modules'));

/**
 * [P3-12] 预算阶段名 → **真实段名**（一个阶段可由多个真实段相加）。
 *
 * 修前实测的两套名字：预算表写 `shell`/`router`/`first-data`，而启动路径记的是
 * `core-modules`/`ui-modules`（index.js 的两处 begin）。judgeBoot 直接拿预算键去段表里查，
 * 于是 `actual` 恒为 null ⇒ **分段预算在真机上从来没超过线**，只有 total 兜底。
 * 那份表就一直「有预算、无读数」，与本仓「读数没有真源」同族。
 *
 * 现在把它写成一张显式映射：改任一侧的名字都会在这里被看见。同名映射到自己
 * （`shell`→`shell`）刻意保留 —— 单测与第三方给的读数可以直接用预算阶段的短名。
 */
export const STAGE_SOURCES = Object.freeze({
    shell: Object.freeze(['shell', 'core-modules']),
    router: Object.freeze(['router', 'ui-modules']),
    'first-data': Object.freeze(['first-data'])
});

/** 趋势容差：±5% 之内算平（读数抖动不该被说成涨/跌）。 */
export const TREND_TOLERANCE = 0.05;

/** 中位数（连跑三次取中位数；空 ⇒ null，不编 0）。**模块内部**：
 *  对外只有 judgeBootSamples（它才是产品需要的那件事）。 */
function medianOf(samples) {
    const list = Array.isArray(samples)
        ? samples.filter((x) => typeof x === 'number' && Number.isFinite(x))
        : [];
    if (!list.length) return null;
    const s = list.slice().sort((a, b) => a - b);
    const mid = Math.floor(s.length / 2);
    return (s.length % 2) ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

/** 把 collect() 的段表按阶段名汇总（同名段累加；不可测时的段只计数）。 */
function stageTotals(snap) {
    const sums = new Map();
    const nulls = new Map();
    const segs = (snap && Array.isArray(snap.segments)) ? snap.segments : [];
    for (const seg of segs) {
        const name = String(seg && seg.name ? seg.name : '');
        if (!name) continue;
        if (typeof seg.ms === 'number' && Number.isFinite(seg.ms)) {
            sums.set(name, (sums.get(name) || 0) + seg.ms);
        } else {
            nulls.set(name, (nulls.get(name) || 0) + 1);
        }
    }
    return { sums, nulls };
}

/**
 * 判预算。
 *
 * @param {Object|null} snap boot-timing 的 collect() 读数
 * @param {{budget?:Object}} [opts]
 * @returns {{verdict:string, ok:boolean, totalMs:(number|null), budget:Object,
 *            exceeded:Array<{stage:string,budget:number,actual:number,overBy:number}>,
 *            worst:(Object|null), unmeasurableStages:string[], stages:Array}}
 */
export function judgeBoot(snap, opts) {
    const o = (opts && typeof opts === 'object') ? opts : {};
    const budget = (o.budget && typeof o.budget === 'object') ? o.budget : BOOT_BUDGET;
    const totalBudget = (typeof budget.total === 'number' && Number.isFinite(budget.total)) ? budget.total : BOOT_BUDGET.total;

    if (!snap || typeof snap !== 'object') {
        return { verdict: 'absent', ok: false, totalMs: null, budget: budget, exceeded: [], worst: null, unmeasurableStages: [], stages: [] };
    }
    const { sums, nulls } = stageTotals(snap);
    const unmeasurableStages = [...nulls.keys()].sort();
    const stages = [];
    const exceeded = [];

    for (const stage of BUDGET_STAGES) {
        const limit = (typeof budget[stage] === 'number' && Number.isFinite(budget[stage])) ? budget[stage] : null;
        if (limit === null) continue;
        /* [P3-12] 按 STAGE_SOURCES 映射读真实段（可以是多个段相加）。
         *   修前这里直接 `sums.has(stage)`：预算键与真实段名根本不是同一套名字，永远查不到。 */
        const sources = STAGE_SOURCES[stage] || [stage];
        let actual = null;
        for (const src of sources) {
            if (!sums.has(src)) continue;
            actual = (actual === null ? 0 : actual) + sums.get(src);
        }
        stages.push({ stage, budget: limit, actual, sources: sources.slice() });
        if (actual !== null && actual > limit) {
            exceeded.push({ stage, budget: limit, actual, overBy: actual - limit, unit: 'ms' });
        }
    }

    /* [P3-12] 首屏时间：有 first-data 的墙钟读数就用它；没有才退回「各段之和」。
     *   两者是不同的读数（段和可以并发重叠，也漏掉模块求值之外的空档），
     *   故返回值里用 totalSource 如实标明这是哪一种，免得把「段和」当「首屏」。 */
    const firstDataMs = (typeof snap.firstDataMs === 'number' && Number.isFinite(snap.firstDataMs)) ? snap.firstDataMs : null;
    const totalSource = firstDataMs !== null ? 'first-data' : 'sum-of-spans';
    const totalMs = firstDataMs !== null
        ? firstDataMs
        : ((typeof snap.totalMs === 'number' && Number.isFinite(snap.totalMs)) ? snap.totalMs : null);
    if (totalMs !== null && totalMs > totalBudget) {
        exceeded.push({ stage: 'total', budget: totalBudget, actual: totalMs, overBy: totalMs - totalBudget, unit: 'ms' });
    }
    exceeded.sort((a, b) => b.overBy - a.overBy);

    /* [P3-12] 模块加载数：单位是个，判定后**追加在末尾**（不参与上面的 overBy 混排）。 */
    const mods = (snap.modules && typeof snap.modules === 'object') ? snap.modules : null;
    const moduleBudget = (typeof budget.modules === 'number' && Number.isFinite(budget.modules)) ? budget.modules : BOOT_BUDGET.modules;
    const moduleLoads = (mods && typeof mods.loads === 'number' && Number.isFinite(mods.loads)) ? mods.loads : null;
    const modules = {
        budget: moduleBudget,
        actual: moduleLoads,
        over: (moduleLoads !== null && moduleLoads > moduleBudget),
        unique: (mods && typeof mods.unique === 'number' && Number.isFinite(mods.unique)) ? mods.unique : null
    };
    if (modules.over) {
        exceeded.push({ stage: 'modules', budget: moduleBudget, actual: moduleLoads, overBy: moduleLoads - moduleBudget, unit: 'count' });
    }

    /* 无钟：整份读数都不可信 —— 一律 unmeasurable，绝不落 within。 */
    if (snap.clock === 'absent' || totalMs === null) {
        return {
            verdict: 'unmeasurable', ok: false, totalMs: null, budget: budget,
            exceeded: [], worst: null, unmeasurableStages, stages,
            modules: modules, totalSource: 'unmeasurable'
        };
    }
    if (exceeded.length) {
        return {
            verdict: 'over', ok: false, totalMs, budget: budget,
            exceeded, worst: exceeded[0], unmeasurableStages, stages,
            modules: modules, totalSource: totalSource
        };
    }
    if (unmeasurableStages.length) {
        /* 没超，但有段测不出：不能说「达标」（可能是那一段真慢、只是没钟）。 */
        return {
            verdict: 'incomplete', ok: false, totalMs, budget: budget,
            exceeded: [], worst: null, unmeasurableStages, stages,
            modules: modules, totalSource: totalSource
        };
    }
    return {
        verdict: 'within', ok: true, totalMs, budget: budget, exceeded: [], worst: null, unmeasurableStages: [], stages,
        modules: modules, totalSource: totalSource
    };
}


/**
 * 连跑三次（或多份）读数取中位后判预算 —— 单次抖动不该决定「达标/超线」。
 * 少于 3 份时退化成「用最后一份」（并如实是单次读数，不做中位假装）。
 * @param {Array<Object>} snaps
 * @param {{budget?:Object}} [opts]
 */
export function judgeBootSamples(snaps, opts) {
    const list = Array.isArray(snaps) ? snaps.filter((s) => s && typeof s === 'object') : [];
    if (!list.length) return judgeBoot(null, opts);
    if (list.length < 3) return judgeBoot(list[list.length - 1], opts);
    const stageMap = new Map();
    for (const s of list) {
        const { sums } = stageTotals(s);
        for (const [k, v] of sums) {
            if (!stageMap.has(k)) stageMap.set(k, []);
            stageMap.get(k).push(v);
        }
    }
    const segments = [];
    for (const [name, arr] of stageMap) {
        const ms = medianOf(arr);
        segments.push({ name, ms, state: ms === null ? 'unmeasurable' : 'measured' });
    }
    const totals = list.map((s) => (typeof s.totalMs === 'number' && Number.isFinite(s.totalMs)) ? s.totalMs : null)
        .filter((v) => v !== null);
    const totalMs = totals.length ? medianOf(totals) : null;
    const clock = list.every((s) => s.clock === 'absent') ? 'absent' : 'ok';
    return judgeBoot({ clock, segments, totalMs }, opts);
}

/**
 * 三版趋势。`history` 是 `[{ version, totalMs }]`（按时间升序）。
 * @returns {{dir:string, delta:(number|null), from:(string|null), to:(string|null), points:number}}
 */
export function bootTrend(history) {
    const list = Array.isArray(history)
        ? history.filter((h) => h && typeof h.totalMs === 'number' && Number.isFinite(h.totalMs))
        : [];
    if (list.length < 3) {
        return { dir: 'insufficient', delta: null, from: null, to: null, points: list.length };
    }
    const first = list[0];
    const last = list[list.length - 1];
    const delta = last.totalMs - first.totalMs;
    const base = Math.abs(first.totalMs) || 1;
    const rel = delta / base;
    let dir = 'flat';
    if (rel > TREND_TOLERANCE) dir = 'up';
    else if (rel < -TREND_TOLERANCE) dir = 'down';
    return {
        dir: dir, delta: delta,
        from: (typeof first.version === 'string') ? first.version : null,
        to: (typeof last.version === 'string') ? last.version : null,
        points: list.length
    };
}

/** 一行预算文案（诊断卡与日志共用）。 */
export function bootBudgetLine(judge, trend) {
    const j = (judge && typeof judge === 'object') ? judge : null;
    if (!j) return '首屏预算：无判定';
    let head;
    if (j.verdict === 'absent') head = '首屏预算：没有读数（宿主未安装 boot-timing）';
    else if (j.verdict === 'unmeasurable') head = '首屏预算：**测不了**（本环境无 performance.now）—— 不判达标';
    else if (j.verdict === 'over') {
        const w = j.worst || { stage: '?', actual: 0, budget: 0, overBy: 0, unit: 'ms' };
        /* [P3-12] 模块数是「个」，不能套 ms 的句式（「超了 2 个」写成「超了 2ms」就是假读数）。 */
        const isCount = w.unit === 'count' || w.stage === 'modules';
        const detail = isCount
            ? '（' + Math.round(w.actual) + ' 个 / 上限 ' + w.budget + ' 个，超 ' + Math.round(w.overBy) + ' 个）'
            : '（' + Math.round(w.actual) + 'ms / 预算 ' + w.budget + 'ms，超 ' + Math.round(w.overBy) + 'ms）';
        head = '首屏预算：**超了** —— 最该先修的是 ' + w.stage + detail
            + (j.exceeded.length > 1 ? '；共 ' + j.exceeded.length + ' 项超线' : '');
        if (j.modules && j.modules.over && w.stage !== 'modules') {
            head += '；另外模块数 ' + j.modules.actual + ' 个 / 上限 ' + j.modules.budget + ' 个也超了';
        }
        if (j.totalSource === 'sum-of-spans') head += '（total 读的是各段之和，不是首屏墙钟）';
    } else if (j.verdict === 'incomplete') {
        head = '首屏预算：没超，但 ' + j.unmeasurableStages.join('、') + ' 段**测不出** —— 不算达标';
    } else {
        head = '首屏预算：达标（合计 ' + Math.round(j.totalMs) + 'ms / 预算 ' + j.budget.total + 'ms）';
    }
    const t = (trend && typeof trend === 'object') ? trend : null;
    if (!t) return head;
    const tail = {
        up: '趋势：比 ' + (t.from || '早版') + ' 慢了 ' + Math.round(t.delta) + 'ms（' + t.points + ' 版）',
        down: '趋势：比 ' + (t.from || '早版') + ' 快了 ' + Math.round(-t.delta) + 'ms（' + t.points + ' 版）',
        flat: '趋势：基本持平（' + t.points + ' 版）',
        insufficient: '趋势：版数不足（' + t.points + ' 版，至少要 3 版才谈趋势）'
    }[t.dir] || '趋势：未知';
    return head + ' · ' + tail;
}