/* tests/apps-accounting-budget-face.test.mjs — R28-BO11 分类预算闭环面
 * 覆盖六件事（分类预算 / 明细 / 超支 / 导出 / 分类管理 / 对账）+ 六条纪律 + App 与视图真接线。
 * 载体说明：R28 计划把本包写成 `ledger budget`，但 apps/ledger 是世界账本（无金额字段），
 * 真正的收支账在 apps/accounting/，故本包落在 accounting（见面头注释）。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
    BUDGET_VERSION,
    BUILTIN_CATEGORIES,
    MONEY_MAX,
    CATEGORY_NAME_MAX,
    CUSTOM_MAX,
    yuanText,
    createBudgetState,
    normalizeBudgetState,
    budgetRowsOf,
    detailOf,
    overspendOf,
    exportOf,
    addCategory,
    removeCategory,
    setCategoryBudget,
    categoriesOf,
    reconcileOf,
    budgetLine,
    budgetSelfCheck,
} from '../apps/accounting/budget-desk-face.js';
import { EXPENSE_CATEGORIES } from '../apps/accounting/accounting-data.js';
import { AccountingApp } from '../apps/accounting/accounting-app.js';
import { AccountingView } from '../apps/accounting/accounting-view.js';

/* 造一个带预算的状态。**顺序要紧**：先登记自定义分类，再给它设预算
   （反过来会被 setCategoryBudget 的 unknown-category 正确拒绝，预算根本设不上）。 */
function withBudgets(pairs, custom) {
    let state = createBudgetState();
    for (const name of (custom || [])) state = addCategory(state, name).state;
    for (const [name, cents] of pairs) state = setCategoryBudget(state, name, cents).state;
    return state;
}
/* 本月某天的时间戳（按本地正午造，避免时区把月份推到隔壁）。 */
const dayAt = (y, m, d) => new Date(y, m - 1, d, 12, 0, 0).getTime();

test('BO11-1 常量闭集：内置分类就是支出八类，上限都有实数', () => {
    assert.equal(BUDGET_VERSION, 1);
    assert.deepEqual(BUILTIN_CATEGORIES.slice(), EXPENSE_CATEGORIES.slice());
    assert.equal(BUILTIN_CATEGORIES.length, 8);
    assert.equal(MONEY_MAX, 100000000);
    assert.equal(CATEGORY_NAME_MAX, 12);
    assert.equal(CUSTOM_MAX, 12);
});

test('BO11-2 面自检零问题', () => {
    const r = budgetSelfCheck();
    assert.equal(r.ok, true);
    assert.deepEqual(r.problems, []);
    assert.match(r.line, /预算：已设 \d+ 项/);
});

test('BO11-3 归一化只留已知分类的正整数分，脏数据不放大', () => {
    const dirty = {
        version: 99,
        budgets: { 餐饮: 100000, 不存在: 500, 交通: -1, 住房: 0, 娱乐: 'abc', 医疗: 1.4 },
        custom: ['宠物', '宠物', '餐饮', '', '这是一个特别特别长的自定义分类名', 123, null],
    };
    const s = normalizeBudgetState(dirty);
    assert.equal(s.version, 1);
    assert.deepEqual(Object.keys(s.budgets).sort(), ['医疗', '餐饮'].sort());
    assert.equal(s.budgets['餐饮'], 100000);
    assert.equal(s.budgets['医疗'], 1);
    /* 自定义分类只收字符串：数字 / null 不许被 String() 变成「123」这种名字。 */
    assert.deepEqual(s.custom, ['宠物', '这是一个特别特别长的自定']);
    assert.ok(s.custom.every((n) => n.length <= CATEGORY_NAME_MAX));
    /* 非对象输入不许炸。 */
    for (const bad of [null, undefined, 42, 'x', []]) {
        const e = normalizeBudgetState(bad);
        assert.deepEqual(e.budgets, {});
        assert.deepEqual(e.custom, []);
    }
});

test('BO11-4 分类预算三档：已设 / 超支 / 未设，且 line 点明未设不是 0', () => {
    const state = withBudgets([['餐饮', 100000], ['交通', 30000], ['购物', 100000]]);
    const spent = [{ category: '餐饮', amount: 50000 }, { category: '交通', amount: 30000 },
        { category: '购物', amount: 120000 }, { category: '娱乐', amount: 5000 }];
    const face = budgetRowsOf(state, spent);
    assert.equal(face.setCount, 3);
    assert.equal(face.overCount, 1);
    assert.deepEqual(face.unset, ['娱乐']);
    const byCat = Object.fromEntries(face.rows.map((r) => [r.category, r]));
    assert.equal(byCat['餐饮'].state, 'ok');
    assert.equal(byCat['餐饮'].remaining, 50000);
    assert.equal(byCat['购物'].state, 'over');
    assert.equal(byCat['购物'].overAmount, 20000);
    assert.equal(byCat['娱乐'].state, 'unset');
    assert.equal(byCat['娱乐'].remaining, null);
    assert.match(face.line, /未设 1 项（不设 = 不限额，不是 0）/);
    /* 同一分类多笔要累加，不能只取最后一笔。 */
    const twice = budgetRowsOf(state, [{ category: '餐饮', amount: 30000 }, { category: '餐饮', amount: 30000 }]);
    assert.equal(twice.rows.find((r) => r.category === '餐饮').spent, 60000);
});

test('BO11-5 恰好用尽不算超支（剩余 0、state 不是 over）', () => {
    const state = withBudgets([['交通', 30000]]);
    const face = budgetRowsOf(state, [{ category: '交通', amount: 30000 }]);
    const row = face.rows[0];
    assert.equal(row.remaining, 0);
    assert.notEqual(row.state, 'over');
    assert.equal(face.overCount, 0);
});

test('BO11-6 明细只计支出、按月份过滤、没备注写「无备注」', () => {
    const state = withBudgets([['餐饮', 100000], ['交通', 30000]]);
    const records = [
        { kind: 'expense', amount: 2500, category: '餐饮', at: dayAt(2026, 12, 2), note: '' },
        { kind: 'expense', amount: 1500, category: '交通', at: dayAt(2026, 12, 1), note: '打车' },
        { kind: 'income', amount: 999999, category: '工资', at: dayAt(2026, 12, 3), note: '收入不算明细' },
        { kind: 'expense', amount: 700, category: '餐饮', at: dayAt(2026, 11, 20), note: '上个月' },
        { kind: 'expense', amount: -5, category: '餐饮', at: dayAt(2026, 12, 4), note: '脏金额' },
        null,
    ];
    const det = detailOf(state, records, '2026-12');
    assert.equal(det.count, 2);
    assert.equal(det.sum, 4000);
    assert.equal(det.sumText, '40.00');
    assert.equal(det.month, '2026-12');
    assert.equal(det.skipped, 2);
    const notes = det.rows.map((r) => r.note);
    assert.equal(notes[0], '打车');
    assert.equal(notes[1], '无备注');
    /* 明细不许把分类名当备注。 */
    assert.notEqual(det.rows[1].note, '餐饮');
});

test('BO11-7 明细按 at 升序、标出该分类设没设预算', () => {
    const state = withBudgets([['餐饮', 100000]]);
    const records = [
        { kind: 'expense', amount: 100, category: '餐饮', at: dayAt(2026, 12, 9), note: '晚' },
        { kind: 'expense', amount: 200, category: '交通', at: dayAt(2026, 12, 3), note: '早' },
    ];
    const det = detailOf(state, records, '2026-12');
    assert.deepEqual(det.rows.map((r) => r.category), ['交通', '餐饮']);
    assert.equal(det.rows[0].budgeted, false);
    assert.equal(det.rows[1].budgeted, true);
    /* 不传月份 = 全部月份，并如实写 all。 */
    const all = detailOf(state, records, '');
    assert.equal(all.count, 2);
    assert.equal(all.month, 'all');
});

test('BO11-8 真实流水只有 at 没有 monthKey 也能按月统计', () => {
    const state = createBudgetState();
    const records = [{ kind: 'expense', amount: 1200, category: '餐饮', at: dayAt(2026, 12, 5), note: '' }];
    const det = detailOf(state, records, '2026-12');
    assert.equal(det.count, 1);
    assert.equal(det.sum, 1200);
    assert.equal(detailOf(state, records, '2026-11').count, 0);
});

test('BO11-9 超支只列真超的，给超支额与比例；没超支两种文案分开', () => {
    const state = withBudgets([['购物', 100000], ['餐饮', 100000]]);
    const over = overspendOf(state, [{ category: '购物', amount: 120000 }, { category: '餐饮', amount: 10000 }]);
    assert.equal(over.count, 1);
    assert.equal(over.totalOver, 20000);
    assert.equal(over.rows[0].overText, '200.00');
    assert.equal(over.rows[0].overPct, 20);
    assert.match(over.line, /超支：1 项 · 合计超 200\.00/);
    /* 设了预算但都没超：说「没超」，不说「一个预算都没设」。 */
    const calm = overspendOf(state, [{ category: '餐饮', amount: 1000 }]);
    assert.equal(calm.count, 0);
    assert.match(calm.line, /没有（已设预算的分类都没超）/);
    const none = overspendOf(createBudgetState(), [{ category: '餐饮', amount: 1000 }]);
    assert.match(none.line, /一个分类预算都没设，谈不上超支/);
});

test('BO11-10 导出确定性：两次逐字相同、改一笔必变、带 8 位校验', () => {
    const state = withBudgets([['餐饮', 100000], ['交通', 30000]]);
    const records = [
        { kind: 'expense', amount: 2500, category: '餐饮', at: dayAt(2026, 12, 2), note: '' },
        { kind: 'expense', amount: 1500, category: '交通', at: dayAt(2026, 12, 1), note: '打车' },
    ];
    const a = exportOf(state, [{ category: '餐饮', amount: 2500 }], records, '2026-12');
    const b = exportOf(state, [{ category: '餐饮', amount: 2500 }], records, '2026-12');
    assert.equal(a, b);
    assert.match(a, /^分类预算 v1 · 2026-12/);
    assert.match(a, /\n#([0-9a-f]{8})$/);
    assert.match(a, /餐饮 \| 预算 1000\.00 \| 已用 25\.00/);
    assert.match(a, /交通 \| 15\.00 \| 打车/);
    const c = exportOf(state, [{ category: '餐饮', amount: 2600 }], records, '2026-12');
    assert.notEqual(a, c);
    /* 校验位是对正文算的：改正文而不改校验，尾巴就对不上。 */
    const tail = a.slice(a.lastIndexOf('#'));
    assert.notEqual(tail, c.slice(c.lastIndexOf('#')));
});

test('BO11-11 加分类：空名 / 内置重名 / 已存在 / 到上限各有回执', () => {
    const empty = createBudgetState();
    assert.equal(addCategory(empty, '   ').reason, 'name-required');
    assert.equal(addCategory(empty, '餐饮').reason, 'builtin-exists');
    const one = addCategory(empty, '宠物');
    assert.equal(one.ok, true);
    assert.deepEqual(one.state.custom, ['宠物']);
    assert.equal(addCategory(one.state, '宠物').reason, 'duplicate-category');
    /* 超长名要截到上限，不是拒绝。 */
    const long = addCategory(empty, '一二三四五六七八九十十一十二十三');
    assert.equal(long.state.custom[0].length, CATEGORY_NAME_MAX);
    /* 到上限后如实拒绝。 */
    let full = createBudgetState();
    for (let i = 0; i < CUSTOM_MAX; i++) full = addCategory(full, '自定' + String(i)).state;
    assert.equal(full.custom.length, CUSTOM_MAX);
    assert.equal(addCategory(full, '再来一个').reason, 'custom-full');
});

test('BO11-12 删分类：内置不许删、删自定义连带清预算、不存在有回执', () => {
    let state = withBudgets([['宠物', 50000]], ['宠物']);
    state = setCategoryBudget(state, '餐饮', 1000).state;
    assert.deepEqual(state.custom, ['宠物']);
    assert.equal(state.budgets['宠物'], 50000);
    const kept = removeCategory(state, '餐饮');
    assert.equal(kept.reason, 'builtin-protected');
    assert.equal(kept.state.budgets['餐饮'], 1000);
    const gone = removeCategory(state, '宠物');
    assert.equal(gone.ok, true);
    assert.equal(gone.budgetCleared, true);
    assert.deepEqual(gone.state.custom, []);
    assert.equal(gone.state.budgets['宠物'], undefined);
    assert.equal(removeCategory(state, '不存在').reason, 'not-found');
});

test('BO11-13 设预算：非正数 = 清预算（不是 0 限额），未知分类不许塞', () => {
    const state = withBudgets([['餐饮', 100000]]);
    assert.equal(state.budgets['餐饮'], 100000);
    const cleared = setCategoryBudget(state, '餐饮', 0);
    assert.equal(cleared.ok, true);
    assert.equal(cleared.cleared, true);
    assert.equal(cleared.state.budgets['餐饮'], undefined);
    /* 负数同理。 */
    assert.equal(setCategoryBudget(state, '餐饮', -100).state.budgets['餐饮'], undefined);
    /* 清一个本来就没有的预算：如实说没有，不当成功。 */
    assert.equal(setCategoryBudget(withBudgets([['餐饮', 1000]]), '交通', 0).reason, 'budget-absent');
    assert.equal(setCategoryBudget(state, '不存在', 100).reason, 'unknown-category');
    /* 超上限要被夹住，不能撑爆汇总。 */
    const big = setCategoryBudget(state, '餐饮', MONEY_MAX * 10);
    assert.equal(big.state.budgets['餐饮'], MONEY_MAX);
    /* 自定义分类可以设。 */
    const custom = setCategoryBudget(withBudgets([], ['宠物']), '宠物', 8000);
    assert.equal(custom.ok, true);
    assert.equal(custom.state.budgets['宠物'], 8000);
});

test('BO11-14 分类清单：内置全在、自定义标可删、两口径计数', () => {
    const state = withBudgets([['餐饮', 1000]], ['宠物']);
    const cats = categoriesOf(state);
    assert.equal(cats.builtinCount, EXPENSE_CATEGORIES.length);
    assert.equal(cats.customCount, 1);
    assert.equal(cats.rows.length, EXPENSE_CATEGORIES.length + 1);
    const pet = cats.rows.find((r) => r.name === '宠物');
    assert.equal(pet.builtin, false);
    assert.equal(pet.budget, 0);
    assert.equal(pet.budgetText, '未设');
    assert.equal(cats.rows.find((r) => r.name === '餐饮').budgetText, '10.00');
    assert.match(cats.line, /内置 8 个 · 自定义 1 个 · 已设预算 1 项/);
});

test('BO11-15 纯函数不改进来的状态（预算表与自定义表都不许被就地写）', () => {
    const state = withBudgets([['餐饮', 100000]], ['宠物']);
    const before = JSON.stringify(state);
    setCategoryBudget(state, '餐饮', 0);
    removeCategory(state, '宠物');
    addCategory(state, '装修');
    categoriesOf(state);
    budgetRowsOf(state, [{ category: '餐饮', amount: 1 }]);
    detailOf(state, [], '2026-12');
    reconcileOf(state, [], [], '2026-12', 0);
    exportOf(state, [], [], '2026-12');
    assert.equal(JSON.stringify(state), before);
});

test('BO11-16 对账：对上 / 差多少报多少 / 总额没取到不是对上', () => {
    const state = withBudgets([['餐饮', 100000]]);
    const records = [
        { kind: 'expense', amount: 2500, category: '餐饮', at: dayAt(2026, 12, 2), note: '' },
        { kind: 'expense', amount: 1500, category: '交通', at: dayAt(2026, 12, 1), note: '打车' },
    ];
    const spent = [{ category: '餐饮', amount: 2500 }, { category: '交通', amount: 1500 }];
    const ok = reconcileOf(state, spent, records, '2026-12', 4000);
    assert.equal(ok.ok, true);
    assert.equal(ok.balanced, true);
    assert.equal(ok.diff, 0);
    assert.equal(ok.diffText, '0.00');
    assert.equal(ok.detailSum, 4000);
    assert.equal(ok.byCatSum, 4000);
    assert.match(ok.line, /对上了/);
    /* 差 1 分也要报，不许四舍五入吃掉。 */
    const bad = reconcileOf(state, spent, records, '2026-12', 4001);
    assert.equal(bad.balanced, false);
    assert.equal(bad.diff, 1);
    assert.equal(bad.diffText, '+0.01');
    assert.match(bad.line, /差 \+0\.01/);
    const short = reconcileOf(state, spent, records, '2026-12', 3900);
    assert.equal(short.diffText, '-1.00');
    /* 总额取不到：balanced 必须是 null（不是 true，也不是 false）。 */
    const missing = reconcileOf(state, spent, records, '2026-12', undefined);
    assert.equal(missing.ok, false);
    assert.equal(missing.reason, 'stats-missing');
    assert.equal(missing.balanced, null);
    assert.equal(missing.diff, null);
    assert.match(missing.line, /没取到（不是「对上了」）/);
});

test('BO11-17 一行读数三档：没支出 / 有支出没预算 / 已设预算', () => {
    assert.match(budgetLine(createBudgetState(), []), /一个分类都还没有支出/);
    assert.match(budgetLine(createBudgetState(), [{ category: '餐饮', amount: 100 }]), /未设 1 项/);
    const state = withBudgets([['购物', 100000]]);
    const line = budgetLine(state, [{ category: '购物', amount: 120000 }]);
    assert.match(line, /已设 1 项 · 超支 1 项/);
});

/* ---------------- App 真接线 ---------------- */

function makeApp(seed) {
    const chat = new Map(seed || []);
    const storage = { get: (k) => chat.get(k), set: (k, v) => chat.set(k, v) };
    const app = new AccountingApp(null, storage);
    app.probe();
    return { app, chat, storage };
}

test('BO11-18 App 构造期真跑面自检，结果不是 null 且零问题', () => {
    const { app } = makeApp();
    assert.ok(app._budgetSurface);
    assert.equal(app._budgetSurface.ok, true);
    assert.deepEqual(app._budgetSurface.problems, []);
});

test('BO11-19 真接线：设预算落进 settings 的分类预算表，重开仍在', (t) => {
    t.mock.method(Date, 'now', () => dayAt(2026, 12, 10));
    const { app, chat } = makeApp();
    const acc = app.addAccount('现金', '现金', '现金', 1000);
    app.addRecord('expense', 120, '购物', acc.id, '外套');
    assert.equal(app.budgetOverview().setCount, 0);
    const r = app.budgetSetCategory('购物', 10000);
    assert.equal(r.ok, true);
    assert.equal(app.settings.categoryBudgets['购物'], 10000);
    const row = app.budgetOverview().rows.find((x) => x.category === '购物');
    assert.equal(row.state, 'over');
    assert.equal(row.overAmount, 2000);
    /* 落盘：settings 被真写进 storage。 */
    const saved = JSON.parse(chat.get('accounting_settings'));
    assert.equal(saved.categoryBudgets['购物'], 10000);
    /* 重开仍在（没有第二份预算）。 */
    const again = new AccountingApp(null, { get: (k) => chat.get(k), set: (k, v) => chat.set(k, v) });
    again.probe();
    assert.equal(again.settings.categoryBudgets['购物'], 10000);
    /* 设 0 = 清掉，不是 0 限额。 */
    app.budgetSetCategory('购物', 0);
    assert.equal(app.settings.categoryBudgets['购物'], undefined);
    assert.equal(app.budgetOverview().rows.find((x) => x.category === '购物').state, 'unset');
});

test('BO11-20 真接线：加/删分类落进 settings，删分类连带清预算', (t) => {
    t.mock.method(Date, 'now', () => dayAt(2026, 12, 10));
    const { app, chat } = makeApp();
    assert.equal(app.budgetAddCategory('宠物').ok, true);
    assert.deepEqual(app.settings.budgetCategories, ['宠物']);
    assert.equal(app.budgetSetCategory('宠物', 5000).ok, true);
    assert.equal(app.settings.categoryBudgets['宠物'], 5000);
    const saved = JSON.parse(chat.get('accounting_settings'));
    assert.deepEqual(saved.budgetCategories, ['宠物']);
    /* 内置不许删，且不许把内置名当自定义塞进来。 */
    assert.equal(app.budgetRemoveCategory('餐饮').reason, 'builtin-protected');
    assert.equal(app.budgetAddCategory('餐饮').reason, 'builtin-exists');
    const rm = app.budgetRemoveCategory('宠物');
    assert.equal(rm.ok, true);
    assert.deepEqual(app.settings.budgetCategories, []);
    assert.equal(app.settings.categoryBudgets['宠物'], undefined);
    assert.equal(app.budgetCategoryList().customCount, 0);
});

test('BO11-21 真接线：明细 / 超支 / 导出 / 对账四个出口都走真流水', (t) => {
    t.mock.method(Date, 'now', () => dayAt(2026, 12, 10));
    const { app } = makeApp();
    const acc = app.addAccount('现金', '现金', '现金', 5000);
    app.addRecord('expense', 120, '购物', acc.id, '');
    app.addRecord('expense', 30, '交通', acc.id, '地铁');
    app.budgetSetCategory('购物', 10000);
    const det = app.budgetDetail();
    assert.equal(det.month, app.monthKeyNow());
    assert.equal(det.count, 2);
    assert.equal(det.sum, 15000);
    assert.ok(det.rows.some((r) => r.note === '无备注'));
    const over = app.budgetOverspend();
    assert.equal(over.count, 1);
    assert.equal(over.rows[0].category, '购物');
    assert.equal(over.totalOver, 2000);
    const text = app.budgetExportText();
    assert.equal(text, app.budgetExportText());
    assert.match(text, /^分类预算 v1 · \d{4}-\d{2}/);
    /* 对账默认取投影里的本月支出：本例两笔都在本月，应当对上。 */
    const rec = app.budgetReconcile();
    assert.equal(rec.ok, true);
    assert.equal(rec.balanced, true);
    assert.equal(rec.diff, 0);
    /* 显式给一个错的总额：差多少报多少。 */
    assert.equal(app.budgetReconcile(15001).diff, 1);
    assert.match(app.budgetSummary(), /已设 1 项/);
});

/* ---------------- 视图段 ---------------- */

test('BO11-22 视图段：超支 / 明细 / 分类 / 导出按钮 / 对账行都排出来', () => {
    const records = [
        { kind: 'expense', amount: 12000, category: '购物', at: dayAt(2026, 12, 3), note: '' },
        { kind: 'expense', amount: 3000, category: '交通', at: dayAt(2026, 12, 2), note: '<地铁>' },
    ];
    const app = {
        settings: { categoryBudgets: { 购物: 10000 }, budgetCategories: ['宠物'] },
        recordList: () => records,
        projection: () => ({ monthKey: '2026-12', expenseByCat: [{ category: '购物', amount: 12000 }, { category: '交通', amount: 3000 }] }),
        budgetOverview: () => budgetRowsOf({ budgets: { 购物: 10000 }, custom: ['宠物'] }, [{ category: '购物', amount: 12000 }, { category: '交通', amount: 3000 }]),
        budgetOverspend: () => overspendOf({ budgets: { 购物: 10000 }, custom: ['宠物'] }, [{ category: '购物', amount: 12000 }]),
        budgetDetail: () => detailOf({ budgets: { 购物: 10000 }, custom: ['宠物'] }, records, '2026-12'),
        budgetCategoryList: () => categoriesOf({ budgets: { 购物: 10000 }, custom: ['宠物'] }),
        budgetReconcile: () => reconcileOf({ budgets: { 购物: 10000 }, custom: ['宠物'] },
            [{ category: '购物', amount: 12000 }, { category: '交通', amount: 3000 }], records, '2026-12', 15000),
        budgetSummary: () => budgetLine({ budgets: { 购物: 10000 }, custom: ['宠物'] },
            [{ category: '购物', amount: 12000 }, { category: '交通', amount: 3000 }]),
        budgetExportText: () => 'x',
    };
    const html = new AccountingView(app)._budgetDeskHTML(app.projection());
    assert.match(html, /分类预算闭环/);
    assert.match(html, /ac-bd-sum">预算：已设 1 项 · 超支 1 项/);
    assert.match(html, /data-ac-bd-over="1"/);
    assert.match(html, /购物 超 20\.00（20%）/);
    assert.match(html, /明细：2 笔 · 合计 150\.00/);
    assert.match(html, /无备注/);
    assert.match(html, /&lt;地铁&gt;/);
    assert.match(html, /对账：对上了/);
    assert.match(html, /内置 8 个|分类（8 内置 \/ 1 自定义）/);
    /* 自定义分类出删除键，内置的不出。 */
    assert.match(html, /data-ac-bd-del="宠物"/);
    assert.doesNotMatch(html, /data-ac-bd-del="餐饮"/);
    assert.match(html, /id="ac-bd-export"/);
    assert.match(html, /id="ac-bd-catname"/);
    /* 面没接上的老夹具不许炸：返回空串而不是抛。 */
    assert.equal(new AccountingView({ settings: {} })._budgetDeskHTML({}), '');
});

test('BO11-23 源码级接线：App 与视图都真引了面，且写路径只有一处', () => {
    const appSrc = readFileSync(new URL('../apps/accounting/accounting-app.js', import.meta.url), 'utf8');
    assert.match(appSrc, /from '\.\/budget-desk-face\.js'/);
    assert.match(appSrc, /budgetSelfCheck\(\)/);
    assert.match(appSrc, /_budgetSurface/);
    assert.match(appSrc, /budgetSetCategory\(/);
    assert.match(appSrc, /budgetReconcile\(/);
    assert.match(appSrc, /budgetExportText\(/);
    /* 预算只往 settings.categoryBudgets 与 budgetCategories 两个键里写。 */
    assert.match(appSrc, /categoryBudgets: Object\.assign/);
    assert.match(appSrc, /budgetCategories: Array\.isArray/);
    const viewSrc = readFileSync(new URL('../apps/accounting/accounting-view.js', import.meta.url), 'utf8');
    assert.match(viewSrc, /this\._budgetDeskHTML\(stats\)/);
    assert.match(viewSrc, /app\.budgetSetCategory\(cat, cents\)/);
    assert.match(viewSrc, /BUDGET_REASON_TEXT/);
    assert.match(viewSrc, /内置分类不能删/);
    /* 视图不许自己写 storage（预算的写盘只归 App）。 */
    assert.doesNotMatch(viewSrc.slice(viewSrc.indexOf('_budgetDeskHTML'), viewSrc.indexOf('_selfCheckHTML')),
        /storage\.set|saveSettings\(/);
});
