/* ============================================================
 * apps/accounting/category-budget-face.js — R27-X11「分类预算」纯面（只读）
 * ------------------------------------------------------------
 * 计划 X11：账本只记已发生的收支，没有「这个月还能花多少」。账本原本只有**全局** monthlyBudget；
 *   本片补**分类**预算：按分类设月预算、算已用/剩余、超预算标红。
 *
 * 纪律：
 *   · 不设预算（budget<=0）是 unset，**不是超支也不是 0 限额**（要如实标「未设」）；
 *   · 超支只在 spent > budget 时成立（spent == budget 不算超支，剩余恰为 0）；
 *   · 金额以分存（与账本一致），本 face 只算比值与差额，不做四舍五入以外的推断。
 * ============================================================ */
'use strict';

/** 规范化分类预算：只留「已知分类 + 正整数分」，其余丢弃（缺省即不设）。 */
export function normalizeCategoryBudgets(raw) {
    const o = (raw && typeof raw === 'object') ? raw : {};
    const out = {};
    for (const k of Object.keys(o)) {
        if (typeof k !== 'string' || !k) continue;
        const n = Number(o[k]);
        if (Number.isFinite(n) && n > 0) out[k] = Math.min(Math.round(n), 100000000);
    }
    return out;
}

/**
 * 分类预算面：把「本月分类支出」与「分类预算」对起来。
 * @param {Array} expenseByCat [{category, amount}]（分）
 * @param {object} budgets {category: 分}
 * @returns {{rows:Array, overCount:number, setCount:number, line:string}}
 */
export function categoryBudgetFace(expenseByCat, budgets) {
    const spentMap = new Map();
    (Array.isArray(expenseByCat) ? expenseByCat : []).forEach((e) => {
        if (e && e.category) spentMap.set(e.category, (spentMap.get(e.category) || 0) + (Number(e.amount) || 0));
    });
    const b = (budgets && typeof budgets === 'object') ? budgets : {};
    const cats = new Set([...spentMap.keys(), ...Object.keys(b)]);
    const rows = [];
    let overCount = 0;
    let setCount = 0;
    for (const category of cats) {
        const spent = spentMap.get(category) || 0;
        const budget = Number(b[category]) > 0 ? Number(b[category]) : 0;
        if (budget <= 0) {
            rows.push({ category, spent, budget: 0, usedPct: null, state: 'unset', remaining: null, overAmount: 0 });
            continue;
        }
        setCount += 1;
        const usedPct = Math.round(spent * 100 / budget);
        const over = spent > budget;
        if (over) overCount += 1;
        rows.push({
            category, spent, budget, usedPct,
            state: over ? 'over' : (usedPct >= 90 ? 'near' : 'ok'),
            remaining: budget - spent,
            overAmount: over ? (spent - budget) : 0
        });
    }
    /* 超支/接近优先排在前面（usedPct 降序；unset 排最后）。 */
    rows.sort((a, c) => {
        const pa = a.usedPct === null ? -1 : a.usedPct;
        const pc = c.usedPct === null ? -1 : c.usedPct;
        return pc - pa;
    });
    const line = setCount
        ? ('分类预算：' + String(setCount) + ' 项已设 · 超支 ' + String(overCount) + ' 项')
        : '分类预算：还没设任何分类（不设 = 不限额，不是 0）';
    return { rows, overCount, setCount, line };
}

/** 自检：不设≠超支 / 超支判定与超支额 / 剩余 / 恰好用尽不算超支。 */
export function categoryBudgetSelfCheck() {
    const problems = [];
    const face = categoryBudgetFace(
        [{ category: '餐饮', amount: 500 }, { category: '交通', amount: 300 }, { category: '购物', amount: 1200 }],
        { '餐饮': 1000, '交通': 300, '购物': 1000 }
    );
    const eat = face.rows.find((r) => r.category === '餐饮');
    const tra = face.rows.find((r) => r.category === '交通');
    const shop = face.rows.find((r) => r.category === '购物');
    if (eat.state !== 'ok' || eat.remaining !== 500) problems.push('餐饮 500/1000 应为 ok 且剩余 500');
    /* 恰好用尽：交通 300/300，remaining 0，**不算超支**。 */
    if (tra.state === 'over' || tra.remaining !== 0) problems.push('恰好用尽不算超支（remaining=0）');
    /* 超支：购物 1200/1000。 */
    if (shop.state !== 'over' || shop.overAmount !== 200) problems.push('购物 1200/1000 应超支 200');
    /* 不设：某分类有支出但没预算 → unset，不是 over/ok。 */
    const unsetFace = categoryBudgetFace([{ category: '娱乐', amount: 50 }], {});
    if (unsetFace.rows[0].state !== 'unset') problems.push('没设预算必须 unset（不是超支也不是 0 限额）');
    if (unsetFace.overCount !== 0) problems.push('没设预算不计入超支');
    return { problems };
}

export default { normalizeCategoryBudgets, categoryBudgetFace, categoryBudgetSelfCheck };
// Keep observed months only. Never manufacture a zero-spend result for a skipped month.
export function normalizeBudgetMonths(raw) {
    if (!Array.isArray(raw)) return [];
    const months = new Map();
    for (const item of raw) {
        if (typeof item?.month !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(item.month)) continue;
        if (!Number.isSafeInteger(item.over) || !Number.isSafeInteger(item.set)
            || item.over < 0 || item.set < item.over || item.set < 0) continue;
        months.set(item.month, { month: item.month, set: item.set, over: item.over });
    }
    return [...months.values()].sort((a, b) => a.month.localeCompare(b.month)).slice(-13);
}

export function observeBudgetMonth(previous, stats, budgets) {
    const months = normalizeBudgetMonths(previous);
    if (!stats?.monthKey || !Array.isArray(stats.expenseByCat)) return months;
    const face = categoryBudgetFace(stats.expenseByCat, budgets);
    if (!face.setCount && !months.some((m) => m.month === stats.monthKey)) return months;
    return normalizeBudgetMonths([...months, { month: stats.monthKey, set: face.setCount, over: face.overCount }]);
}
