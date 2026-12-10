/* ============================================================
 * tests/apps-asset-portfolio-face.test.mjs — R28-BO16「资产组合要按类看，未定价要点名」
 * ------------------------------------------------------------
 * 只证明「面 + 接线」在最小上下文里成对：切片汇总沿用内核求和 / 认不出的分类单独成桶 /
 * 未定价条目点名 / 分母为 0 不报 0% / 撤回流水不进求和 / 坏档不冒充空表。
 * 不证明真机上资产体验因此变好（那是 _realhost_suite 的事）。
 * ============================================================ */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import core from '../apps/asset/engine/asset-core.js';
import {
    PORTFOLIO_VERSION, UNKNOWN_CAT, catOf, labelOf, catLabelOf,
    foldOf, shareOf, unpricedOf, flowsOf, portfolioOf, exportOf, portfolioSelfCheck,
} from '../apps/asset/portfolio-face.js';
import { AssetApp } from '../apps/asset/asset-app.js';
import { AssetView } from '../apps/asset/asset-view.js';

const APP_SRC = fs.readFileSync(new URL('../apps/asset/asset-app.js', import.meta.url), 'utf8');
const VIEW_SRC = fs.readFileSync(new URL('../apps/asset/asset-view.js', import.meta.url), 'utf8');

const CATS = { liquid: '现金', estate: '房产', business: '生意', invest: '投资', debt: '负债' };

function tplOf(cat) {
    const list = core.BUILTIN_CATEGORIES || [];
    return list.filter((c) => c && c.id === cat)[0] || null;
}
/* 夹具走内核自己的建条目口：priced 字段名按分类真实取（存银 / 估值 / 余欠），不手写假结构。 */
function mk(id, cat, key, amount, label) {
    return core.createEntry({
        id: id, cat: cat, label: label || id,
        state: key ? { [key]: amount } : {},
        template: tplOf(cat),
    });
}
function liquid(id, amount, label) { return mk(id, 'liquid', '存银', amount, label); }
function estate(id, amount, label) { return mk(id, 'estate', '估值', amount, label); }
function debt(id, amount, label) { return mk(id, 'debt', '余欠', amount, label); }

/* ---------- 面 ---------- */

test('BO16-1 面自检全绿且导出六个能力', () => {
    const r = portfolioSelfCheck();
    assert.equal(r.ok, true, JSON.stringify(r.problems));
    assert.ok(r.line.includes('资产组合'));
    for (const fn of [catOf, foldOf, shareOf, unpricedOf, flowsOf, exportOf]) {
        assert.equal(typeof fn, 'function');
    }
    assert.equal(PORTFOLIO_VERSION, 1);
    assert.equal(UNKNOWN_CAT, '__unknown');
});

test('BO16-2 显示名：label 优先、退到 id、再退到「未命名」', () => {
    assert.equal(labelOf({ label: '老宅' }), '老宅');
    assert.equal(labelOf({ id: 'e9' }), 'e9');
    assert.equal(labelOf({}), '未命名');
    assert.equal(catOf({ cat: ' liquid ' }), 'liquid');
    assert.equal(catOf({}), '');
});

test('BO16-3 分类的词：词表里有就用词表，认不出的类别名如实说', () => {
    assert.equal(catLabelOf('liquid', CATS), '现金');
    assert.equal(catLabelOf(UNKNOWN_CAT, CATS), '认不出的分类');
    assert.equal(catLabelOf('nope', CATS), 'nope');
});

test('BO16-4 空账是 empty（不是「全都归零」的 ok）', () => {
    const f = foldOf([], CATS);
    assert.equal(f.state, 'empty');
    assert.equal(f.count, 0);
    assert.deepEqual(f.rows, []);
    assert.equal(f.total.count, 0);
});

test('BO16-5 按分类汇总：每类各自求和，总计与分类之和一致', () => {
    const f = foldOf([liquid('a', 100), estate('b', 300), debt('c', 40)], CATS);
    assert.equal(f.state, 'ok');
    assert.equal(f.rows.length, 3);
    const byCat = {};
    for (const r of f.rows) byCat[r.cat] = r;
    assert.equal(byCat.liquid.assets, 100);
    assert.equal(byCat.estate.assets, 300);
    assert.equal(byCat.debt.liabilities, 40);
    assert.equal(byCat.debt.net, -40);
    assert.equal(f.total.assets, 400);
    assert.equal(f.total.liabilities, 40);
    assert.equal(f.total.net, 360);
});

test('BO16-6 认不出的分类单独成桶，不许悄悄算进 liquid', () => {
    const f = foldOf([liquid('a', 100), { id: 'x', cat: 'nope', label: '旧物' }, { id: 'y', label: '没类别' }], CATS);
    const unknown = f.rows.filter((r) => r.cat === UNKNOWN_CAT);
    assert.equal(unknown.length, 1);
    assert.equal(unknown[0].count, 2);
    assert.equal(unknown[0].label, '认不出的分类');
    const liquidRow = f.rows.filter((r) => r.cat === 'liquid')[0];
    assert.equal(liquidRow.assets, 100);
    assert.equal(liquidRow.count, 1);
});

test('BO16-7 排序确定：毛额降序，同额按分类 id 升序', () => {
    const f = foldOf([liquid('a', 50), estate('b', 50), debt('c', 50)], CATS);
    assert.deepEqual(f.rows.map((r) => r.cat), ['debt', 'estate', 'liquid']);
    const again = foldOf([liquid('a', 50), estate('b', 50), debt('c', 50)], CATS);
    assert.deepEqual(again.rows.map((r) => r.cat), f.rows.map((r) => r.cat));
});

test('BO16-8 未定价条目点名：几个、分别叫什么', () => {
    const u = unpricedOf([liquid('a', 100), { id: 'x', label: '说不清的旧物' }, { id: 'y', label: '另一件' }]);
    assert.equal(u.count, 2);
    assert.deepEqual(u.rows.map((r) => r.label), ['说不清的旧物', '另一件']);
    assert.ok(u.line.includes('没被算进净值'));
    assert.ok(u.line.includes('说不清的旧物'));
});

test('BO16-9 全部已计价时说「净值这一格是完整的」，不说「没用上的」', () => {
    const u = unpricedOf([liquid('a', 1)]);
    assert.equal(u.count, 0);
    assert.equal(u.line, '每条都已计价：净值这一格是完整的。');
});

test('BO16-10 未定价数进总计：净值的完整性不许藏着', () => {
    const f = foldOf([liquid('a', 100), { id: 'x', cat: 'nope', label: '旧物' }], CATS);
    assert.equal(f.total.unpricedCount, 1);
    assert.equal(f.unpricedCount, 1);
});

test('BO16-11 分母为 0：share 回 null 并说「无从谈起」，不回 0%', () => {
    const s = shareOf(foldOf([], CATS));
    assert.equal(s.concentration, null);
    assert.equal(s.gross, 0);
    assert.ok(s.line.includes('无从谈起'));
});

test('BO16-12 占比按毛额算：各类占比之和为 1，集中度取最大一块', () => {
    const f = foldOf([liquid('a', 100), estate('b', 300), debt('c', 100)], CATS);
    const s = shareOf(f);
    const sum = s.rows.reduce((acc, r) => acc + r.share, 0);
    assert.ok(Math.abs(sum - 1) < 1e-9, String(sum));
    assert.equal(s.top.cat, 'estate');
    assert.ok(Math.abs(s.concentration - (300 / 500)) < 1e-9);
    assert.ok(s.line.includes('房产'));
    assert.ok(s.line.includes('60%'));
});

test('BO16-13 流水空态与在册条数分面', () => {
    const empty = flowsOf({ flows: [] });
    assert.equal(empty.state, 'empty');
    assert.equal(empty.count, 0);
    assert.ok(empty.line.includes('没有流水'));
    const one = flowsOf({ flows: [liquid('a', 1)] });
    assert.equal(one.state, 'ok');
});

test('BO16-14 撤回的流水不进求和，且要如实报「另有几笔已撤回」', () => {
    const flows = [
        { amount: 100, direction: 'in', kind: 'cashflow' },
        { amount: 40, direction: 'out', kind: 'cashflow' },
        { amount: 999, direction: 'in', kind: 'cashflow', voided: true },
    ];
    const r = flowsOf({ flows: flows });
    assert.equal(r.count, 3);
    assert.equal(r.liveCount, 2);
    assert.equal(r.voidedCount, 1);
    assert.equal(r.sums.cashflow, 60);
    assert.ok(r.line.includes('已撤回'));
});

test('BO16-15 整账组合：按角色分 + 全账合计（合计不是各角色简单相加的假象）', () => {
    const ledger = {
        actors: {
            甲: { entries: [liquid('a1', 100)], flows: [] },
            乙: { entries: [estate('b1', 300), debt('b2', 40)], flows: [] },
        },
    };
    const p = portfolioOf(ledger, { cats: CATS, names: { 甲: '甲' } });
    assert.equal(p.actorCount, 2);
    assert.equal(p.entryCount, 3);
    assert.equal(p.state, 'ok');
    assert.equal(p.total.total.assets, 400);
    assert.equal(p.total.total.liabilities, 40);
    assert.equal(p.actors[1].fold.total.net, 260);
});

test('BO16-16 空账本：组合是 empty，不是「你没有资产」的结论', () => {
    const p = portfolioOf({ actors: {} }, { cats: CATS });
    assert.equal(p.state, 'empty');
    assert.equal(p.entryCount, 0);
    const p2 = portfolioOf(null, { cats: CATS });
    assert.equal(p2.state, 'empty');
});

test('BO16-17 导出：坏档 ok:false（不拿空表冒充「你没有资产」）', () => {
    for (const bad of [null, 'nope', 42, []]) {
        const r = exportOf(bad, { cats: CATS });
        assert.equal(r.ok, false);
        assert.equal(r.reason, 'bad-shape');
        assert.equal(r.text, '');
    }
});

test('BO16-18 导出：人读四段 + 机读 JSON 带 total/rows/unpriced', () => {
    const ledger = { actors: { 甲: { entries: [liquid('a1', 100), { id: 'u', label: '旧物' }], flows: [] } } };
    const r = exportOf(ledger, { cats: CATS, names: { 甲: '甲' } });
    assert.equal(r.ok, true);
    assert.ok(r.text.includes('【资产组合】'));
    assert.ok(r.text.includes('合计：资产 100'));
    assert.ok(r.text.includes('占比：'));
    assert.ok(r.text.includes('未定价：'));
    const j = JSON.parse(r.json);
    assert.equal(j.version, PORTFOLIO_VERSION);
    assert.equal(j.total.assets, 100);
    assert.equal(j.total.unpricedCount, 1);
    assert.equal(j.unpriced.length, 1);
    assert.equal(j.actors.length, 1);
});

/* ---------- 接线：App ---------- */

test('BO16-19 App 源码真接线：import 面 + 构造期自检 + 三个出口', () => {
    assert.ok(APP_SRC.includes("from './portfolio-face.js'"));
    assert.ok(APP_SRC.includes('this._portfolioSurface = portfolioSelfCheck();'));
    assert.ok(APP_SRC.includes('portfolioReadings()'));
    assert.ok(APP_SRC.includes('exportPortfolio()'));
});

test('BO16-20 无存储时组合读数如实是 empty，且面自检在构造期就跑了', () => {
    const app = new AssetApp(null, null);
    assert.equal(app._portfolioSurface.ok, true);
    const p = app.portfolioReadings();
    assert.equal(p.state, 'empty');
    assert.equal(p.face, 'off');
    assert.equal(p.surface.ok, true);
});

test('BO16-21 没有账本时导出如实说导不出（不冒充空表）', () => {
    const app = new AssetApp(null, null);
    const r = app.exportPortfolio();
    assert.equal(r.ok, false);
    assert.equal(r.reason, 'bad-shape');
    assert.equal(r.face, 'off');
});

test('BO16-22 每角色流水只从组合读数带出，App 不另开第二条读取口', () => {
    /* 首版这里有一个 `flowsReadings(actorKey)`，method-audit 当场抓到它是零消费死方法
     *   （视图用的是组合读数里自带的 flows）—— 按纪律删掉，不留「第二个真相」。 */
    assert.equal(APP_SRC.includes('flowsReadings'), false);
    const app = new AssetApp(null, null);
    const p = app.portfolioReadings();
    assert.deepEqual(p.actors, []);
});

/* ---------- 接线：视图 ---------- */

function fakeApp(p) {
    return {
        portfolioReadings() { return p; },
        exportPortfolio() { return { ok: true, text: '摘要', json: '{}' }; },
    };
}

const FIXTURE = (function () {
    const fold = foldOf([liquid('a', 100), estate('b', 300), debt('c', 40), { id: 'u', label: '旧物', cat: 'nope' }], CATS);
    return {
        version: 1,
        state: 'ok',
        entryCount: 4,
        total: fold,
        totalShare: shareOf(fold),
        totalUnpriced: unpricedOf([liquid('a', 100), { id: 'u', label: '旧物', cat: 'nope' }]),
        actors: [{ key: '甲', name: '甲', flows: flowsOf({ flows: [{ amount: 10, direction: 'in', kind: 'cashflow' }] }) }],
        surface: { ok: true, problems: [] },
    };
})();

test('BO16-23 组合卡：每类一行 + 占比 + 未定价点名 + 流水行 + 导出按钮', () => {
    const view = new AssetView(fakeApp(FIXTURE));
    const html = view._portfolioCard({ reason: 'ready' }, {}, {});
    assert.ok(html.includes('data-pf-state="ok"'));
    assert.ok(html.includes('data-pf-cat="estate"'));
    assert.ok(html.includes('占比：'));
    assert.ok(html.includes('data-pf-unpriced="1"'));
    assert.ok(html.includes('没被算进净值'));
    assert.ok(html.includes('data-pf-actor="甲"'));
    assert.ok(html.includes('id="as-pf-export"'));
    assert.equal(html.includes('data-pf-export="1"'), false);
    assert.ok(VIEW_SRC.includes('_portfolioCard(face, T, pkg)'));
    assert.ok(VIEW_SRC.includes("q('#as-pf-export')"));
});

test('BO16-24 导出文本只在点了导出之后才出现（默认不摆一份看着像最新的摘要）', () => {
    const view = new AssetView(fakeApp(FIXTURE));
    view._pfExport = '';
    assert.equal(view._portfolioCard({ reason: 'ready' }, {}, {}).includes('data-pf-export="1"'), false);
    view._pfExport = '【资产组合】x';
    const html = view._portfolioCard({ reason: 'ready' }, {}, {});
    assert.ok(html.includes('data-pf-export="1"'));
    assert.ok(html.includes('【资产组合】x'));
});

test('BO16-25 未就绪（未引导 / 已关分类）时不出组合卡', () => {
    const view = new AssetView(fakeApp(FIXTURE));
    assert.equal(view._portfolioCard({ reason: 'off' }, {}, {}), '');
    assert.equal(view._portfolioCard({ reason: 'disabled' }, {}, {}), '');
});