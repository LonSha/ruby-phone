/* ============================================================
 * apps/accounting/budget-desk-face.js — R28-BO11「分类预算闭环」纯状态面
 * ------------------------------------------------------------
 * 【载体勘误（沿用 reconcile-face.js 头注的同一判断）】R28 计划把本包写成
 *   `ledger budget`，但本仓 `apps/ledger` 是**世界账本**（worldaxis 的人物 / 事实 /
 *   舆情对读，`projectLedger` 里没有金额字段），真正的收支账在 `apps/accounting/`。
 *   故本包落在 accounting，ledger 那边无对象。
 *
 * 【治的欠债】accounting 目录 1280 行里已经有「分类预算读数」
 *   （`category-budget-face.js`，只读）与「按日分组 + 三数对账」
 *   （`reconcile-face.js`，只读），但**没有可操作的闭环**：
 *   预算只能从别处塞进 settings，分类不能增删，明细拿不到「这一笔属于哪个预算」，
 *   超支只能看一个 count，导出一行都没有，对账对不上时也只是页面上一个 null。
 *
 * 【六件事】分类预算 / 明细 / 超支 / 导出 / 分类管理 / 对账。纯函数：
 *   吃旧状态回新状态 + 可读回执，不碰 DOM、不写 storage、不取墙钟（时间由调用方给）。
 *
 * 【六条纪律】
 *   1. 未设预算（<=0）是 unset：不是超支、也不是 0 限额；页面必须写「未设」。
 *   2. 恰好用尽不算超支（spent == budget 时 remaining 为 0、state 不是 over）。
 *   3. 内置分类不许删：删除只对自定义分类生效；删分类时它的预算一并移除并给回执。
 *   4. 明细里没写备注的笔要写「无备注」，不许拿分类名冒充备注。
 *   5. 对账对不上必须把差额原样报出来（不与 0 同形，也不四舍五入吃掉）。
 *   6. 导出是确定性文本：同一份账两次导出逐字相同，改一笔必变（并带 8 位校验）。
 * ============================================================ */
'use strict';
/* 预算读数复用既有内核：同一件事不许两份口径（本面只加「可操作」的那一半）。 */
import { categoryBudgetFace } from './category-budget-face.js';
/* 月份口径复用 reconcile-face 的实现：真实流水只有 `at`、没有 `monthKey` 字段，
   若在这里另写一套月份推导，就会出现「对账算本月、明细算空」的两份口径。 */
import { monthKeyOf } from './reconcile-face.js';
import { EXPENSE_CATEGORIES } from './accounting-data.js';
import { numOrNull } from '../../config/num-gate.js';

export const BUDGET_VERSION = 1;
/** 内置分类（不许删）。 */
export const BUILTIN_CATEGORIES = EXPENSE_CATEGORIES;
/** 每类预算与单笔金额的上限（分）：一亿元，防脏值把汇总撑爆。 */
export const MONEY_MAX = 100000000;
/** 自定义分类名长度上限。 */
export const CATEGORY_NAME_MAX = 12;
/** 自定义分类数量上限。 */
export const CUSTOM_MAX = 12;

function str(v) { return String(v == null ? '' : v).trim(); }
function centsOf(v) {
    const n = numOrNull(v);
    if (n === null || n < 0) return null;
    return Math.min(Math.round(n), MONEY_MAX);
}
function hashOf(text) {
    let h = 0x811c9dc5;
    const s = String(text);
    for (let i = 0; i < s.length; i++) {
        h ^= s.charCodeAt(i);
        h = (h + ((h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24))) >>> 0;
    }
    return h.toString(16).padStart(8, '0');
}
/** 分转元（两位小数的字符串，避免浮点尾巴）。 */
export function yuanText(cents) {
    const n = centsOf(cents);
    if (n === null) return '读不出';
    return String(Math.floor(n / 100)) + '.' + String(n % 100).padStart(2, '0');
}

/** 空状态：预算表 + 自定义分类表。 */
export function createBudgetState() {
    return { version: BUDGET_VERSION, budgets: {}, custom: [] };
}

/** 归一化：只留「已知分类（内置或自定义）+ 正整数分」的预算。 */
export function normalizeBudgetState(raw) {
    const o = (raw && typeof raw === 'object') ? raw : {};
    const custom = [];
    const seen = {};
    const srcC = Array.isArray(o.custom) ? o.custom : [];
    for (const row of srcC) {
        /* 只收字符串：数字 / null 之类不该被 String() 变成「123」这种分类名。 */
        if (typeof row !== 'string') continue;
        const name = row.trim().slice(0, CATEGORY_NAME_MAX);
        if (!name || seen[name]) continue;
        if (BUILTIN_CATEGORIES.indexOf(name) >= 0) continue;
        seen[name] = true;
        custom.push(name);
        if (custom.length >= CUSTOM_MAX) break;
    }
    const known = function (k) { return BUILTIN_CATEGORIES.indexOf(k) >= 0 || seen[k] === true; };
    const budgets = {};
    const srcB = (o.budgets && typeof o.budgets === 'object') ? o.budgets : {};
    for (const k of Object.keys(srcB)) {
        const name = str(k);
        if (!name || !known(name)) continue;
        const v = centsOf(srcB[k]);
        if (v === null || v <= 0) continue;
        budgets[name] = v;
    }
    return { version: BUDGET_VERSION, budgets: budgets, custom: custom };
}

function copyState(state) {
    const s = normalizeBudgetState(state);
    return { version: BUDGET_VERSION, budgets: Object.assign({}, s.budgets), custom: s.custom.slice() };
}

/** 支出按分类汇总（分）。 */
function spentMapOf(expenseByCat) {
    const out = {};
    const src = Array.isArray(expenseByCat) ? expenseByCat : [];
    for (const row of src) {
        const o = (row && typeof row === 'object') ? row : null;
        if (!o) continue;
        const name = str(o.category);
        if (!name) continue;
        const amt = centsOf(o.amount);
        if (amt === null) continue;
        out[name] = (out[name] || 0) + amt;
    }
    return out;
}

/* ---------------- 1. 分类预算 ---------------- */

/** 分类预算读数：直接复用既有内核，只补「分类总数」与「未设清单」。 */
export function budgetRowsOf(state, expenseByCat) {
    const s = normalizeBudgetState(state);
    const spent = spentMapOf(expenseByCat);
    const pairs = Object.keys(spent).map(function (k) { return { category: k, amount: spent[k] }; });
    const face = categoryBudgetFace(pairs, s.budgets);
    const unset = face.rows.filter(function (r) { return r.state === 'unset'; }).map(function (r) { return r.category; });
    return {
        ok: true,
        rows: face.rows,
        overCount: face.overCount,
        setCount: face.setCount,
        unset: unset,
        line: face.line + (unset.length ? (' · 未设 ' + String(unset.length) + ' 项（不设 = 不限额，不是 0）') : '')
    };
}

/* ---------------- 2. 明细 ---------------- */

/** 明细：把本月每一笔按分类摆出来，并标出该分类设没设预算。 */
export function detailOf(state, records, monthKey) {
    const s = normalizeBudgetState(state);
    const month = str(monthKey);
    const src = Array.isArray(records) ? records : [];
    const rows = [];
    let sum = 0;
    let skipped = 0;
    for (const row of src) {
        const o = (row && typeof row === 'object') ? row : null;
        if (!o) { skipped += 1; continue; }
        if (str(o.kind) !== 'expense') continue;
        /* 月份：流水自带 monthKey 就用它，否则从 at 推导（真实流水走后者）。 */
        const rowMonth = str(o.monthKey) || monthKeyOf(o.at);
        if (month && rowMonth !== month) continue;
        const amt = centsOf(o.amount);
        if (amt === null) { skipped += 1; continue; }
        const category = str(o.category) || '未分类';
        sum += amt;
        rows.push({
            at: numOrNull(o.at),
            category: category,
            amount: amt,
            amountText: yuanText(amt),
            note: str(o.note) || '无备注',
            budgeted: !!s.budgets[category]
        });
    }
    rows.sort(function (a, b) {
        const da = a.at === null ? -Infinity : a.at;
        const db = b.at === null ? -Infinity : b.at;
        if (da !== db) return da - db;
        return (a.category > b.category) ? 1 : ((a.category < b.category) ? -1 : 0);
    });
    return {
        ok: true,
        month: month || 'all',
        rows: rows,
        count: rows.length,
        sum: sum,
        sumText: yuanText(sum),
        skipped: skipped,
        line: rows.length
            ? ('明细：' + String(rows.length) + ' 笔 · 合计 ' + yuanText(sum))
            : ('明细：' + (month ? (month + ' 没有支出记录') : '还没有支出记录'))
    };
}

/* ---------------- 3. 超支 ---------------- */

/** 超支：只列 over 的分类，含超支额与超支比例；没超支要如实说没有。 */
export function overspendOf(state, expenseByCat) {
    const face = budgetRowsOf(state, expenseByCat);
    const rows = face.rows.filter(function (r) { return r.state === 'over'; }).map(function (r) {
        const pct = r.budget > 0 ? Math.round(r.overAmount * 100 / r.budget) : null;
        return {
            category: r.category, spent: r.spent, budget: r.budget,
            overAmount: r.overAmount, overText: yuanText(r.overAmount), overPct: pct
        };
    });
    return {
        ok: true,
        rows: rows,
        count: rows.length,
        totalOver: rows.reduce(function (a, r) { return a + r.overAmount; }, 0),
        line: rows.length
            ? ('超支：' + String(rows.length) + ' 项 · 合计超 ' + yuanText(rows.reduce(function (a, r) { return a + r.overAmount; }, 0)))
            : (face.setCount ? '超支：没有（已设预算的分类都没超）' : '超支：没有（一个分类预算都没设，谈不上超支）')
    };
}

/* ---------------- 4. 导出 ---------------- */

/** 导出：确定性文本 + 8 位校验（预算表按分类名排序，明细按时间）。 */
export function exportOf(state, expenseByCat, records, monthKey) {
    const s = normalizeBudgetState(state);
    const face = budgetRowsOf(s, expenseByCat);
    const detail = detailOf(s, records, monthKey);
    const lines = [];
    lines.push('分类预算 v' + String(BUDGET_VERSION) + (monthKey ? (' · ' + str(monthKey)) : ''));
    lines.push('已设 ' + String(face.setCount) + ' 项 · 超支 ' + String(face.overCount) +
        ' 项 · 明细 ' + String(detail.count) + ' 笔 · 合计 ' + detail.sumText);
    const sorted = face.rows.slice().sort(function (a, b) {
        return (a.category > b.category) ? 1 : ((a.category < b.category) ? -1 : 0);
    });
    for (const r of sorted) {
        const budgetText = r.budget > 0 ? yuanText(r.budget) : '未设';
        const remainText = r.remaining === null ? '-' : yuanText(r.remaining);
        lines.push([r.category, '预算 ' + budgetText, '已用 ' + yuanText(r.spent), '剩余 ' + remainText, r.state].join(' | '));
    }
    for (const row of detail.rows) {
        lines.push([row.category, row.amountText, row.note].join(' | '));
    }
    const body = lines.join('\n');
    return body + '\n#' + hashOf(body);
}

/* ---------------- 5. 分类管理 ---------------- */

/** 加一个自定义分类（内置分类名不许重复登记）。 */
export function addCategory(state, name) {
    const s = copyState(state);
    const n = str(name).slice(0, CATEGORY_NAME_MAX);
    if (!n) return { ok: false, reason: 'name-required', state: s };
    if (BUILTIN_CATEGORIES.indexOf(n) >= 0) return { ok: false, reason: 'builtin-exists', state: s };
    if (s.custom.indexOf(n) >= 0) return { ok: false, reason: 'duplicate-category', state: s };
    if (s.custom.length >= CUSTOM_MAX) return { ok: false, reason: 'custom-full', state: s };
    s.custom.push(n);
    return { ok: true, state: s, name: n, note: '已加分类「' + n + '」' };
}

/** 删一个自定义分类（内置不许删；它的预算一并移除并回执）。 */
export function removeCategory(state, name) {
    const s = copyState(state);
    const n = str(name);
    if (!n) return { ok: false, reason: 'name-required', state: s };
    if (BUILTIN_CATEGORIES.indexOf(n) >= 0) return { ok: false, reason: 'builtin-protected', state: s };
    const idx = s.custom.indexOf(n);
    if (idx < 0) return { ok: false, reason: 'not-found', state: s };
    s.custom.splice(idx, 1);
    const hadBudget = s.budgets[n] !== undefined;
    delete s.budgets[n];
    return {
        ok: true, state: s, name: n, budgetCleared: hadBudget,
        note: hadBudget ? ('已删分类「' + n + '」，预算一并移除') : ('已删分类「' + n + '」')
    };
}

/** 设 / 清分类预算：非正数视为清（清不是设 0 限额）。 */
export function setCategoryBudget(state, name, cents) {
    const s = copyState(state);
    const n = str(name);
    if (!n) return { ok: false, reason: 'name-required', state: s };
    const known = BUILTIN_CATEGORIES.indexOf(n) >= 0 || s.custom.indexOf(n) >= 0;
    if (!known) return { ok: false, reason: 'unknown-category', state: s };
    const v = centsOf(cents);
    const cleared = (v === null || v <= 0);
    if (cleared) {
        if (s.budgets[n] === undefined) return { ok: false, reason: 'budget-absent', state: s };
        delete s.budgets[n];
        return { ok: true, state: s, name: n, cleared: true, note: '已清掉「' + n + '」的预算（清掉 = 不限额）' };
    }
    const before = s.budgets[n] === undefined ? null : s.budgets[n];
    s.budgets[n] = v;
    return {
        ok: true, state: s, name: n, cleared: false, before: before,
        note: '「' + n + '」预算 ' + (before === null ? '从无到有 ' : (yuanText(before) + ' 改成 ')) + yuanText(v)
    };
}

/** 分类清单：内置与自定义分开摆，并标出各自的预算。 */
export function categoriesOf(state) {
    const s = normalizeBudgetState(state);
    const rows = BUILTIN_CATEGORIES.map(function (n) {
        return { name: n, builtin: true, budget: s.budgets[n] || 0, budgetText: s.budgets[n] ? yuanText(s.budgets[n]) : '未设' };
    }).concat(s.custom.map(function (n) {
        return { name: n, builtin: false, budget: s.budgets[n] || 0, budgetText: s.budgets[n] ? yuanText(s.budgets[n]) : '未设' };
    }));
    return {
        ok: true, rows: rows,
        builtinCount: BUILTIN_CATEGORIES.length, customCount: s.custom.length,
        line: '分类：内置 ' + String(BUILTIN_CATEGORIES.length) + ' 个 · 自定义 ' + String(s.custom.length) +
            ' 个 · 已设预算 ' + String(Object.keys(s.budgets).length) + ' 项'
    };
}

/* ---------------- 6. 对账 ---------------- */

/** 对账：本月支出总额（stats）对明细累加；对不上把差额原样报出来。 */
export function reconcileOf(state, expenseByCat, records, monthKey, statsExpense) {
    const detail = detailOf(state, records, monthKey);
    const byCat = budgetRowsOf(state, expenseByCat);
    const sumByCat = byCat.rows.reduce(function (a, r) { return a + r.spent; }, 0);
    const stats = centsOf(statsExpense);
    if (stats === null) {
        return {
            ok: false, reason: 'stats-missing', balanced: null, diff: null,
            detailSum: detail.sum, byCatSum: sumByCat,
            line: '对账：这月的支出总额没取到（不是「对上了」）'
        };
    }
    const diff = stats - detail.sum;
    return {
        ok: true,
        balanced: diff === 0,
        diff: diff,
        diffText: (diff === 0 ? '0.00' : (diff > 0 ? '+' : '-') + yuanText(Math.abs(diff))),
        detailSum: detail.sum,
        byCatSum: sumByCat,
        statsExpense: stats,
        line: diff === 0
            ? ('对账：对上了（本月支出 ' + yuanText(stats) + ' = 明细 ' + String(detail.count) + ' 笔累加）')
            : ('对账：差 ' + (diff > 0 ? '+' : '-') + yuanText(Math.abs(diff)) + '（总额 ' + yuanText(stats) +
                ' / 明细 ' + yuanText(detail.sum) + '，差多少就是多少，不四舍五入）')
    };
}

/** 一行总读数。 */
export function budgetLine(state, expenseByCat) {
    const face = budgetRowsOf(state, expenseByCat);
    if (!face.setCount && !face.unset.length) return '预算：一个分类都还没有支出，也还没设预算';
    return '预算：已设 ' + String(face.setCount) + ' 项 · 超支 ' + String(face.overCount) +
        ' 项 · 未设 ' + String(face.unset.length) + ' 项';
}

/** 自检：六件事各跑一遍最小路径，问题按名字点名。 */
export function budgetSelfCheck() {
    const problems = [];
    const empty = createBudgetState();
    /* 1. 分类预算：未设是 unset、恰好用尽不算超支、超支额对。 */
    let s1 = setCategoryBudget(empty, '餐饮', 100000).state;
    s1 = setCategoryBudget(s1, '交通', 30000).state;
    s1 = setCategoryBudget(s1, '购物', 100000).state;
    const spent = [{ category: '餐饮', amount: 50000 }, { category: '交通', amount: 30000 },
        { category: '购物', amount: 120000 }, { category: '娱乐', amount: 5000 }];
    const face = budgetRowsOf(s1, spent);
    if (face.setCount !== 3) problems.push('budget-set-count');
    if (face.overCount !== 1) problems.push('budget-over-count');
    if (face.unset.indexOf('娱乐') < 0) problems.push('budget-unset');
    const tra = face.rows.filter(function (r) { return r.category === '交通'; })[0];
    if (tra.state === 'over' || tra.remaining !== 0) problems.push('budget-exact');
    /* 2. 明细：合计、无备注、非支出不计、月份过滤。 */
    const records = [
        { kind: 'expense', amount: 2500, category: '餐饮', at: 2, note: '', monthKey: '2026-12' },
        { kind: 'expense', amount: 1500, category: '交通', at: 1, note: '打车', monthKey: '2026-12' },
        { kind: 'income', amount: 999999, category: '工资', at: 3, monthKey: '2026-12' },
        { kind: 'expense', amount: 700, category: '餐饮', at: 4, monthKey: '2026-11' }
    ];
    const det = detailOf(s1, records, '2026-12');
    if (det.count !== 2 || det.sum !== 4000) problems.push('detail-sum');
    if (det.rows[0].category !== '交通' || det.rows[0].note !== '打车') problems.push('detail-order');
    /* 明细按 at 升序：at=1 的交通在前、at=2 的空备注餐饮在后，所以空备注要在第二行上验。 */
    if (det.rows[1].note !== '无备注') problems.push('detail-note');
    if (det.rows.filter(function (r) { return r.category === '餐饮'; })[0].budgeted !== true) problems.push('detail-budgeted');
    if (detailOf(s1, records, '2026-10').count !== 0) problems.push('detail-month');
    /* 真实流水只有 at、没有 monthKey：必须能按 at 推出月份，否则接进 App 后明细永远是空的。 */
    const atOnly = [{ kind: 'expense', amount: 1200, category: '餐饮', at: new Date(2026, 11, 5, 12, 0, 0).getTime(), note: '' }];
    const detAt = detailOf(s1, atOnly, '2026-12');
    if (detAt.count !== 1 || detAt.sum !== 1200) problems.push('detail-at-month');
    if (detailOf(s1, atOnly, '2026-11').count !== 0) problems.push('detail-at-month-miss');
    /* 3. 超支：只列 over、合计超支额。 */
    const over = overspendOf(s1, spent);
    if (over.count !== 1 || over.totalOver !== 20000) problems.push('over-rows');
    if (overspendOf(s1, [{ category: '餐饮', amount: 1000 }]).count !== 0) problems.push('over-none');
    /* 4. 导出：同一份账两次相同、改一笔必变、带校验。 */
    const e1 = exportOf(s1, spent, records, '2026-12');
    if (e1 !== exportOf(s1, spent, records, '2026-12')) problems.push('export-stable');
    const s2 = setCategoryBudget(s1, '餐饮', 90000).state;
    if (exportOf(s2, spent, records, '2026-12') === e1) problems.push('export-changes');
    if (!/^#[0-9a-f]{8}$/.test(e1.split('\n').slice(-1)[0])) problems.push('export-digest');
    /* 5. 分类管理：内置不许删、自定义可加删、删时预算一并清、清预算不是设 0。 */
    if (removeCategory(s1, '餐饮').reason !== 'builtin-protected') problems.push('cat-builtin');
    if (addCategory(s1, '餐饮').reason !== 'builtin-exists') problems.push('cat-builtin-add');
    const added = addCategory(s1, '宠物');
    if (!added.ok || added.state.custom.length !== 1) problems.push('cat-add');
    if (addCategory(added.state, '宠物').reason !== 'duplicate-category') problems.push('cat-dup');
    const withBudget = setCategoryBudget(added.state, '宠物', 20000);
    if (!withBudget.ok || withBudget.state.budgets['宠物'] !== 20000) problems.push('cat-budget');
    const removed = removeCategory(withBudget.state, '宠物');
    if (!removed.ok || removed.budgetCleared !== true || removed.state.budgets['宠物'] !== undefined) problems.push('cat-remove');
    const cleared = setCategoryBudget(s1, '餐饮', 0);
    if (!cleared.ok || cleared.cleared !== true || cleared.state.budgets['餐饮'] !== undefined) problems.push('cat-clear');
    if (setCategoryBudget(s1, '不存在', 100).reason !== 'unknown-category') problems.push('cat-unknown');
    if (categoriesOf(s1).builtinCount !== BUILTIN_CATEGORIES.length) problems.push('cat-list');
    /* 6. 对账：对上 / 差多少就是多少 / 总额没取到不是对上。 */
    const okRec = reconcileOf(s1, spent, records, '2026-12', 4000);
    if (!okRec.ok || okRec.balanced !== true || okRec.diff !== 0) problems.push('rec-ok');
    const bad = reconcileOf(s1, spent, records, '2026-12', 4100);
    if (bad.balanced !== false || bad.diff !== 100) problems.push('rec-diff');
    if (bad.diffText !== '+1.00') problems.push('rec-diff-text');
    const missing = reconcileOf(s1, spent, records, '2026-12', undefined);
    if (missing.ok !== false || missing.reason !== 'stats-missing' || missing.balanced !== null) problems.push('rec-missing');
    /* 7. 一行读数两口径。 */
    if (budgetLine(empty, []).indexOf('一个分类都还没有支出') < 0) problems.push('line-empty');
    if (budgetLine(s1, spent).indexOf('超支 1 项') < 0) problems.push('line-count');
    return { ok: problems.length === 0, problems: problems, line: budgetLine(s1, spent) };
}