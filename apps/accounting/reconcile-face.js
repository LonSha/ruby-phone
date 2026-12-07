/* ============================================================
 * apps/accounting/reconcile-face.js — R27-O11「账本对账 + 分类筛选」
 * ------------------------------------------------------------
 * 计划 O11 原文：「一页账本按日期分组列收支…顶部给本月收入/支出/结余三数，
 *   与明细逐条可对上…给分类筛选，筛选后三数同步重算。」
 *
 * 执行前勘误：原文把 App 名写成了 `ledger`，但 `ledger` 是**世界账本**
 *   （worldaxis 的人物/事实/舆情对读，`projectLedger` 里根本没有金额字段）。
 *   真正的收支账本在 `apps/accounting/`（`ACCOUNT_TYPES` / `formatMoney` / `projectAccounting`）。
 *   所以 O11 落在 `accounting`，`ledger` 那边**无对象**。
 *
 * 这一面补的是 `AccountingView` 唯一缺的两件事：
 *   ① 明细按**日期分组**（原流水是平铺的）；
 *   ② 明细累加与顶部三数的**对账**（原自检卡只对「净值 = 资产 − 负债」，不对「本月三数 = 明细」）。
 * 纪律：**只读**。不写 records、不重算 stats、不改任何存档。
 *   分类筛选时不假装还对得上账 —— 筛选后 `balanced` 为 null，页上要写清「筛选中，不对账」。
 * ============================================================ */
'use strict';
import { formatMoney } from './accounting-data.js';
import { numOrNull } from '../../config/num-gate.js';

const MONTHS = ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12'];

/** 本地月份键 `YYYY-MM`（与内核 `monthKey` 同口径，不引它是因为它没导出）。 */
export function monthKeyOf(ms) {
    const n = numOrNull(ms);
    if (n === null) return '';
    const d = new Date(n);
    if (Number.isNaN(d.getTime())) return '';
    return String(d.getFullYear()) + '-' + MONTHS[d.getMonth()];
}

const dayKeyOf = (ms) => {
    const n = numOrNull(ms);
    if (n === null) return '日期读不到';
    const d = new Date(n);
    if (Number.isNaN(d.getTime())) return '日期读不到';
    return String(d.getMonth() + 1) + '/' + String(d.getDate());
};
const timeOf = (ms) => {
    const n = numOrNull(ms);
    if (n === null) return '--:--';
    const d = new Date(n);
    if (Number.isNaN(d.getTime())) return '--:--';
    return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
};

/**
 * @param {object} input
 * @param {Array} input.records 账目流水（`app.recordList()`）
 * @param {object} input.stats `app.projection()`（含 monthKey / monthIncome / monthExpense / monthBalance）
 * @param {string} [input.category] 'all' 或具体分类（'/收入' 与 '/支出' 同名分类不混，用 kind 区分见 `categoryKeyOf`）
 * @param {number} [input.now]
 */
export function reconcileFace(input) {
    const o = (input && typeof input === 'object') ? input : {};
    const raw = o.records;
    const stats = (o.stats && typeof o.stats === 'object') ? o.stats : null;
    const filter = (typeof o.category === 'string' && o.category) ? o.category : 'all';
    if (!Array.isArray(raw)) {
        return {
            state: 'unknown',
            filter,
            groups: [],
            sums: null,
            top: null,
            diff: null,
            balanced: null,
            categories: [],
            line: '明细读不到（记账数据还没就绪）',
            summary: '读不到 ≠ 没有账：这里说的是「这台手机没把流水给我」，不是「本月没花钱」。',
        };
    }
    const thisMonth = (stats && typeof stats.monthKey === 'string') ? stats.monthKey : monthKeyOf(o.now);
    const rows = [];
    let skippedOtherMonth = 0;
    let skippedUnreadable = 0;
    const catSet = [];
    const catSeen = new Set();
    for (const r of raw) {
        if (!r || typeof r !== 'object') { skippedUnreadable += 1; continue; }
        if (thisMonth && monthKeyOf(r.at) !== thisMonth) { skippedOtherMonth += 1; continue; }
        const kind = (r.kind === 'income') ? 'income' : 'expense';
        const amount = numOrNull(r.amount);
        if (amount === null) { skippedUnreadable += 1; continue; }
        const category = (typeof r.category === 'string' && r.category) ? r.category : '未分类';
        const key = kind + '/' + category;
        if (!catSeen.has(key)) { catSeen.add(key); catSet.push({ key, kind, category }); }
        if (filter !== 'all' && key !== filter) continue;
        rows.push({
            id: typeof r.id === 'string' ? r.id : '',
            kind,
            kindLabel: kind === 'income' ? '收入' : '支出',
            amount,
            amountText: formatMoney(amount),
            category,
            categoryKey: key,
            note: typeof r.note === 'string' ? r.note : '',
            at: numOrNull(r.at),
            timeText: timeOf(r.at),
            dayKey: dayKeyOf(r.at),
        });
    }
    /* 分组：按日倒序；同日按时倒序。`Map` 保插入序，所以先排序再塞。 */
    rows.sort((a, b) => ((b.at === null ? -1 : b.at) - (a.at === null ? -1 : a.at)));
    const order = [];
    const byDay = new Map();
    for (const r of rows) {
        if (!byDay.has(r.dayKey)) { byDay.set(r.dayKey, []); order.push(r.dayKey); }
        byDay.get(r.dayKey).push(r);
    }
    let income = 0;
    let expense = 0;
    for (const r of rows) {
        if (r.kind === 'income') income += r.amount; else expense += r.amount;
    }
    const groups = order.map((day) => {
        const list = byDay.get(day);
        let gIn = 0;
        let gOut = 0;
        for (const r of list) { if (r.kind === 'income') gIn += r.amount; else gOut += r.amount; }
        return { day, rows: list, income: gIn, expense: gOut, incomeText: formatMoney(gIn), expenseText: formatMoney(gOut) };
    });
    if (rows.length === 0) {
        const onlyOtherMonth = skippedOtherMonth > 0;
        return {
            state: 'empty',
            filter,
            groups: [],
            sums: { income: 0, expense: 0, balance: 0 },
            top: stats ? {
                income: numOrNull(stats.monthIncome),
                expense: numOrNull(stats.monthExpense),
                balance: numOrNull(stats.monthBalance),
            } : null,
            diff: null,
            balanced: null,
            categories: catSet,
            line: filter === 'all' ? '本月 0 笔' : ('本月该分类 0 笔'),
            summary: onlyOtherMonth
                ? '本月还没有账，但更早的月份有 ' + String(skippedOtherMonth) + ' 笔 —— 这一页只算本月，别把旧账当成「本月没花钱」。'
                : '空 ≠ 账平：0 笔时「收入 − 支出 = 0」是恒真的废话，不构成对账通过。',
        };
    }
    const sums = { income, expense, balance: income - expense };
    const top = stats ? {
        income: numOrNull(stats.monthIncome),
        expense: numOrNull(stats.monthExpense),
        balance: numOrNull(stats.monthBalance),
    } : null;
    let diff = null;
    let balanced = null;
    if (top && filter === 'all' && top.income !== null && top.expense !== null) {
        diff = {
            income: sums.income - top.income,
            expense: sums.expense - top.expense,
            balance: sums.balance - (top.balance === null ? (top.income - top.expense) : top.balance),
        };
        balanced = diff.income === 0 && diff.expense === 0 && diff.balance === 0;
    }
    const line = '本月 ' + String(rows.length) + ' 笔 · 收 ' + formatMoney(sums.income)
        + ' / 支 ' + formatMoney(sums.expense) + ' / 结 ' + formatMoney(sums.balance)
        + (balanced === true ? ' · 与顶部三数对得上' : (balanced === false ? ' · 与顶部三数**对不上**' : ''));
    let summary = '';
    if (filter !== 'all') {
        summary = '当前按「' + filter.split('/').slice(1).join('/') + '」筛选：只统计这一类，所以**不对账** —— '
            + '筛选后的数与顶部本月三数本来就不该相等，写「对得上」才是骗人。';
    } else if (balanced === false) {
        summary = '明细累加与顶部三数不一致（差 ' + formatMoney(diff.income) + ' / ' + formatMoney(diff.expense)
            + ' / ' + formatMoney(diff.balance) + '）：上面那张卡是现算的派生量，明细是存档里的条目，两者不同源就该差出来。';
    } else if (balanced === true) {
        summary = '明细逐条累加 = 顶部本月三数（差 0）。这条对得上，是因为两边都只算本月：'
            + (skippedOtherMonth > 0 ? ('更早的 ' + String(skippedOtherMonth) + ' 笔已排除在外。') : '本月没有跨月条目。');
    } else if (!stats) {
        summary = '顶部三数没取到，所以只列明细、不做对账 —— 没有左边就谈不上「两边一致」。';
    }
    if (skippedUnreadable > 0) {
        summary += ' 另有 ' + String(skippedUnreadable) + ' 条金额读不到，已被排除（不是按 0 元算）。';
    }
    return {
        state: 'ok',
        filter,
        groups,
        sums,
        top,
        diff,
        balanced,
        categories: catSet,
        skippedOtherMonth,
        skippedUnreadable,
        line,
        summary,
    };
}