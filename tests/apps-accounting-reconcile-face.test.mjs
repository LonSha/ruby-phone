/* ============================================================
 * R27-O11 判据：对账面（`apps/accounting/reconcile-face.js`）
 * ------------------------------------------------------------
 * 计划原文把 App 写成 `ledger`（世界账本，无金额字段）。真收支账本在 `accounting`。
 * 本判据盯四件事：
 *   ① 三数（收/支/结）由明细逐条累加得出，且与顶部派生量**对账**；
 *   ② 跨月条目必须被排除（否则「本月」是假的）；
 *   ③ 分类筛选后**不许**再声称「对得上账」；
 *   ④ 空 / 读不到 / 有账，三态不同形，且「空」不许冒充「账平」。
 * ============================================================ */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { reconcileFace, monthKeyOf } from '../apps/accounting/reconcile-face.js';
import { projectAccounting, formatMoney } from '../apps/accounting/accounting-data.js';

/* 固定在 2026-05 月中，避免月末跨月抖动 */
const NOW = new Date(2026, 4, 15, 12, 0, 0).getTime();
const day = (d, h) => new Date(2026, 4, d, h || 10, 0, 0).getTime();
const rec = (id, kind, amount, category, at, note) => ({ id, kind, category, amount, at, note: note || '', accountId: 'acc1' });

const STATS = projectAccounting(
    [{ id: 'acc1', name: '现金', group: '流动资产', type: '现金', balance: 100000 }],
    [
        rec('r1', 'expense', 3500, '餐饮', day(14, 12)),
        rec('r2', 'income', 800000, '工资', day(10, 9)),
        rec('r3', 'expense', 12000, '购物', day(3, 20)),
        rec('old', 'expense', 9999, '餐饮', new Date(2026, 3, 28, 10).getTime()),
    ],
    NOW,
);

test('reconcile: 没给流水 → unknown，不许说成「本月没花钱」', () => {
    const f = reconcileFace({ stats: STATS, now: NOW });
    assert.equal(f.state, 'unknown');
    assert.ok(f.line.includes('读不到'));
    assert.ok(f.summary.includes('读不到 ≠ 没有账'));
    assert.equal(f.groups.length, 0);
    /* 负控制：不许退化成 empty 那句 */
    assert.ok(!f.summary.includes('空 ≠ 账平'));
});

test('reconcile: 有账时三数由明细累加得出，且与顶部三数对得上', () => {
    const f = reconcileFace({ records: [
        rec('r1', 'expense', 3500, '餐饮', day(14, 12)),
        rec('r2', 'income', 800000, '工资', day(10, 9)),
        rec('r3', 'expense', 12000, '购物', day(3, 20)),
    ], stats: STATS, now: NOW });
    assert.equal(f.state, 'ok');
    assert.equal(f.sums.expense, 3500 + 12000);
    assert.equal(f.sums.income, 800000);
    assert.equal(f.sums.balance, 800000 - 15500);
    assert.equal(f.balanced, true);
    assert.deepEqual(f.diff, { income: 0, expense: 0, balance: 0 });
    assert.ok(f.line.includes('对得上'));
    /* 分组：按日倒序，14 号在最前 */
    assert.equal(f.groups[0].day, '5/14');
    assert.equal(f.groups.length, 3);
    assert.ok(f.groups[0].expenseText.includes(formatMoney(3500)));
});

test('reconcile: 跨月条目被排除，且页上写清「更早的 N 笔」', () => {
    /* 本月三笔齐全 + 一笔四月的：这样才能把「跨月被排除」和「明细与顶部对得上」同时验到。 */
    const f = reconcileFace({ records: [
        rec('r1', 'expense', 3500, '餐饮', day(14, 12)),
        rec('r2', 'income', 800000, '工资', day(10, 9)),
        rec('r3', 'expense', 12000, '购物', day(3, 20)),
        rec('old', 'expense', 9999, '餐饮', new Date(2026, 3, 28, 10).getTime()),
    ], stats: STATS, now: NOW });
    assert.equal(f.skippedOtherMonth, 1);
    assert.equal(f.sums.expense, 3500 + 12000, '旧账不许算进本月（本月两笔支出 35 + 120 元）');
    assert.ok(f.summary.includes('1 笔'), '实际<' + f.summary + '>');
    /* 负控制：本月确实没有旧那笔的金额出现 */
    const flat = JSON.stringify(f.groups);
    assert.ok(!flat.includes(formatMoney(9999)), '旧账漏进明细：' + flat.slice(0, 200));
});

test('reconcile: 分类筛选后只统计该类，且不再声称对账', () => {
    const all = reconcileFace({ records: [
        rec('r1', 'expense', 3500, '餐饮', day(14, 12)),
        rec('r3', 'expense', 12000, '购物', day(3, 20)),
    ], stats: STATS, now: NOW });
    const one = reconcileFace({ records: [
        rec('r1', 'expense', 3500, '餐饮', day(14, 12)),
        rec('r3', 'expense', 12000, '购物', day(3, 20)),
    ], stats: STATS, now: NOW, category: 'expense/餐饮' });
    assert.equal(one.sums.expense, 3500);
    assert.ok(one.sums.expense < all.sums.expense);
    assert.equal(one.balanced, null, '筛选后不许有对账结论');
    assert.equal(one.diff, null);
    assert.ok(one.summary.includes('不对账'));
    /* 分类清单含两类，且带 kind 前缀（收支同名分类不混） */
    assert.deepEqual(all.categories.map((c) => c.key).sort(), ['expense/购物', 'expense/餐饮']);
});

test('reconcile: 空账 → empty，且明说「空 ≠ 账平」', () => {
    const f = reconcileFace({ records: [], stats: projectAccounting([], [], NOW), now: NOW });
    assert.equal(f.state, 'empty');
    assert.equal(f.line, '本月 0 笔');
    assert.ok(f.summary.includes('空 ≠ 账平'));
    assert.equal(f.balanced, null, '0 笔时「收支相等」是废话，不许当对账通过');
    /* 三态不同形 */
    assert.notEqual(f.line, reconcileFace({ stats: STATS, now: NOW }).line);
});

test('reconcile: 只有旧账时，空态要指出「旧月份有 N 笔」', () => {
    const f = reconcileFace({ records: [rec('old', 'expense', 9999, '餐饮', new Date(2026, 3, 28, 10).getTime())], stats: STATS, now: NOW });
    assert.equal(f.state, 'empty');
    assert.ok(f.summary.includes('更早的月份有 1 笔'), '实际<' + f.summary + '>');
    assert.ok(!f.summary.includes('空 ≠ 账平'), '这一档已有更具体的解释，不许再套通用句');
});

test('reconcile: 金额读不到的条目被排除并计数，不按 0 元算', () => {
    const f = reconcileFace({ records: [
        rec('r1', 'expense', 3500, '餐饮', day(14, 12)),
        { id: 'bad', kind: 'expense', category: '餐饮', amount: null, at: day(14, 12) },
    ], stats: projectAccounting([], [], NOW), now: NOW });
    assert.equal(f.skippedUnreadable, 1);
    assert.equal(f.sums.expense, 3500);
    assert.ok(f.summary.includes('金额读不到'));
});

test('reconcile: 顶部三数缺失时只列明细，不编差额', () => {
    const f = reconcileFace({ records: [rec('r1', 'expense', 3500, '餐饮', day(14, 12))], stats: null, now: NOW });
    assert.equal(f.state, 'ok');
    assert.equal(f.top, null);
    assert.equal(f.diff, null);
    assert.equal(f.balanced, null);
    assert.ok(f.summary.includes('没有左边'));
});

test('reconcile: 月键口径与内核一致（本地年月）', () => {
    assert.equal(monthKeyOf(new Date(2026, 4, 15).getTime()), '2026-05');
    assert.equal(monthKeyOf(new Date(2026, 11, 31).getTime()), '2026-12');
    assert.equal(monthKeyOf(null), '');
    assert.equal(monthKeyOf('x'), '');
});

test('接线判据：对账卡真的进了记账视图（且不写存档）', () => {
    const view = readFileSync(new URL('../apps/accounting/accounting-view.js', import.meta.url), 'utf8');
    assert.ok(view.includes("from './reconcile-face.js'"));
    assert.ok(view.includes('_reconcileHTML(stats)'), '卡没进 _buildHTML');
    assert.ok(view.includes('data-recon-state=') && view.includes('data-recon-balanced='));
    assert.ok(view.includes("id=\"ac-recon-filter\""));
    assert.ok(view.includes('this._acFilter = e.target.value'), '筛选没接事件');
    /* 负控制：面模块不许出现写操作 */
    const face = readFileSync(new URL('../apps/accounting/reconcile-face.js', import.meta.url), 'utf8');
    assert.ok(!/localStorage|saveSettings|addRecord|removeRecord|setItem/.test(face), '对账面必须是只读的');
});