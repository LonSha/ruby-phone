import test from 'node:test';
import assert from 'node:assert/strict';
import { AccountingApp } from '../apps/accounting/accounting-app.js';
import { AccountingView } from '../apps/accounting/accounting-view.js';

test('月结跨年重开保留，不造跳过月份，坏流水与切会话不冲掉原账', (t) => {
    let day = new Date(2025, 11, 30, 12).valueOf();
    t.mock.method(Date, 'now', () => day);
    let chat = new Map([['accounting_settings', JSON.stringify({ categoryBudgets: { 餐饮: 900 } })]]);
    const storage = { get: k => chat.get(k), set: (k, v) => chat.set(k, v) };
    let app = new AccountingApp(null, storage);
    app.probe();
    const account = app.addAccount('现金', '现金', '现金', 100);
    app.addRecord('expense', 10, '餐饮', account.id, '昨日');
    assert.equal(app.settings.budgetMonths[0].over, 1);
    day = new Date(2026, 1, 2, 12).valueOf();
    app = new AccountingApp(null, storage);
    app.probe();
    assert.equal(app.stats.monthExpense, 0);
    assert.deepEqual(app.settings.budgetMonths, [
        { month: '2025-12', set: 1, over: 1 }, { month: '2026-02', set: 1, over: 0 }
    ]);
    assert.equal(app.settings.categoryBudgets['餐饮'], 900);
    const saved = chat.get('accounting_settings');
    chat.set('accounting_records', '{broken');
    day = new Date(2026, 2, 2, 12).valueOf();
    app.probe();
    assert.equal(chat.get('accounting_settings'), saved);
    chat = new Map();
    app.onChatChanged();
    assert.deepEqual(app.settings.budgetMonths, []);
    assert.deepEqual(app.settings.categoryBudgets, {});
    assert.equal(chat.has('accounting_settings'), false);
});

test('预算展开只列当月同类支出，转义备注并显示往月结论', () => {
    const date = new Date(2026, 0, 2).valueOf();
    const rows = [['expense', date, '<午饭>'], ['income', date, '收入不显示'],
        ['expense', new Date(2025, 11, 1).valueOf(), '旧流水不显示']];
    const app = { settings: { categoryBudgets: { 餐饮: 200 }, budgetMonths: [{ month: '2025-12', set: 1, over: 1 }] },
        recordList: () => rows.map(([kind, at, note]) => ({ kind, at, note, category: '餐饮', amount: 100 })) };
    const html = new AccountingView(app)._categoryBudgetHTML({ monthKey: '2026-01', expenseByCat: [{ category: '餐饮', amount: 100 }] });
    assert.match(html, /<details data-catbud-state=/);
    assert.match(html, /&lt;午饭&gt;/);
    assert.match(html, /2025-12 · 已设 1 项 · 超支 1 项/);
    assert.doesNotMatch(html, /收入不显示|旧流水不显示|<午饭>/);
});
