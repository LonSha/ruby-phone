/* ============================================================
 * tests/apps-accounting-category-budget-face.test.mjs — R27-X11 判据（分类预算）
 * 判据取向：不设≠超支≠0限额 · spent==budget 不算超支 · 超支额/剩余算对 ·
 *   near 档 · 规范化丢非法 · 数据层与视图真接线。
 * ============================================================ */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { categoryBudgetFace, categoryBudgetSelfCheck, normalizeCategoryBudgets } from '../apps/accounting/category-budget-face.js';

test('自检无问题', () => {
    assert.deepEqual(categoryBudgetSelfCheck().problems, []);
});

test('不设预算 → unset，不计超支，也不是 0 限额', () => {
    const f = categoryBudgetFace([{ category: '娱乐', amount: 5000 }], {});
    const row = f.rows.find((r) => r.category === '娱乐');
    assert.equal(row.state, 'unset');
    assert.equal(row.budget, 0);
    assert.equal(row.overAmount, 0);
    assert.equal(f.overCount, 0, '不设预算不能算超支');
    assert.equal(f.setCount, 0);
    assert.equal(row.usedPct, null, '未设预算没有百分比，不能伪装成 0% 或 100%');
});

test('恰好用尽（spent==budget）不算超支，剩余恰为 0', () => {
    const f = categoryBudgetFace([{ category: '交通', amount: 300 }], { 交通: 300 });
    const row = f.rows.find((r) => r.category === '交通');
    assert.equal(row.state, 'near', '100% 落 near 档但不是超支');
    assert.notEqual(row.state, 'over');
    assert.equal(row.remaining, 0);
    assert.equal(row.overAmount, 0);
    assert.equal(f.overCount, 0);
});

test('超支（spent>budget）→ over，超支额正确', () => {
    const f = categoryBudgetFace([{ category: '购物', amount: 1200 }], { 购物: 1000 });
    const row = f.rows.find((r) => r.category === '购物');
    assert.equal(row.state, 'over');
    assert.equal(row.overAmount, 200);
    assert.equal(row.remaining, -200);
    assert.equal(f.overCount, 1);
});

test('未超支 → ok，剩余正确（负控制：500/1000 剩 500）', () => {
    const f = categoryBudgetFace([{ category: '餐饮', amount: 500 }], { 餐饮: 1000 });
    const row = f.rows.find((r) => r.category === '餐饮');
    assert.equal(row.state, 'ok');
    assert.equal(row.remaining, 500);
    assert.equal(row.usedPct, 50);
    assert.equal(row.overAmount, 0);
});

test('near 档：usedPct>=90 且未超支', () => {
    const f = categoryBudgetFace([{ category: '医疗', amount: 950 }], { 医疗: 1000 });
    assert.equal(f.rows.find((r) => r.category === '医疗').state, 'near');
});

test('排序：超支/接近在前，unset 排最后', () => {
    const f = categoryBudgetFace(
        [{ category: 'A', amount: 1200 }, { category: 'B', amount: 100 }, { category: 'C', amount: 50 }],
        { A: 1000, B: 1000 } // C 未设
    );
    assert.equal(f.rows[0].category, 'A', '超支排最前');
    assert.equal(f.rows[f.rows.length - 1].category, 'C', 'unset 排最后');
});

test('normalizeCategoryBudgets：只留正整数分，丢非法/非正', () => {
    const out = normalizeCategoryBudgets({ 餐饮: 1000, 交通: 0, 购物: -5, 娱乐: 'abc', 医疗: 2.6 });
    assert.deepEqual(out, { 餐饮: 1000, 医疗: 3 });
    assert.deepEqual(normalizeCategoryBudgets(null), {});
});

test('数据层真接线：DEFAULT 有 categoryBudgets + normalize 走 face 规范化', () => {
    const data = readFileSync(new URL('../apps/accounting/accounting-data.js', import.meta.url), 'utf8');
    assert.match(data, /from '\.\/category-budget-face\.js'/);
    assert.match(data, /categoryBudgets:\s*\{/);
    assert.match(data, /categoryBudgets:\s*normalizeCategoryBudgets\(o\.categoryBudgets\)/);
});

test('视图真接线：分类预算卡 + 消费 face + 输入处理 + 自检', () => {
    const view = readFileSync(new URL('../apps/accounting/accounting-view.js', import.meta.url), 'utf8');
    assert.match(view, /from '\.\/category-budget-face\.js'/);
    assert.match(view, /categoryBudgetFace\(byCat, budgets\)/);
    assert.match(view, /data-catbud-over=/);
    assert.match(view, /class="ac-catbudget"/);
    assert.match(view, /categoryBudgetSelfCheck\(\)/);
    assert.match(view, /categoryBudgets:\s*next/);
});
