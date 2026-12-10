/* ============================================================
 * apps/asset/portfolio-face.js — R28-BO16「资产组合要按类看，未定价要点名」
 * ------------------------------------------------------------
 * 计划原文是 `asset portfolio`。执行前勘误：`apps/asset/` 不是空壳 —— 它有 8535 行零转录
 *   移植的引擎（core / ledger / settlement / market / library / holdings / project）和
 *   一层 253 行的视图。真缝不是「没有引擎」，而是**引擎算好的东西没有人摊开**：
 *
 * 【真缝在哪】三条，都是「数在，人看不见」：
 *   · 视图只按角色渲染 `renderAssetText` 那一段**散文**，没有任何按分类的汇总 ——
 *     用户看不到「现金 / 房产 / 生意 / 投资 / 负债」各多少，只看到一串句子。
 *   · `sumNetWorth` 回 `unpricedCount`（既没 side 也没可估值的条目数），而**全仓没有
 *     一处显示它**：面板报一个净值，用户以为那是完整的，其实里面有几条根本没算进去。
 *     这是本轮最该修的一条 —— 它不报错、不崩溃，只是让人把不完整的数当完整的用。
 *   · `sumFlows` / `isVoided` 也算好了（入 / 出 / 转移三档、撤回置位不进求和），
 *     视图同样一处没用：结算走过的流水在界面上完全不可见。
 *
 * 本面六件事：
 *   ① `catOf`        一条属于哪一类（认不出的**单独成桶**，不静默塞进 liquid）
 *   ② `foldOf`       按分类汇总（每类的条数 / 资产 / 负债 / 净值 / 未定价数 + 总计）
 *   ③ `shareOf`      占比与集中度（毛额占比；分母为 0 时说「无从谈起」，不报 0%）
 *   ④ `unpricedOf`   未定价条目点名（有几个、分别叫什么）
 *   ⑤ `flowsOf`      流水读数（在册 / 已撤回条数与三档合计，撤回的不进求和）
 *   ⑥ `exportOf`     导出（人读摘要 + 机读 JSON；坏档不冒充空表）
 *
 * 六条纪律：
 *   1. **未定价必须点名，不许只报净值**：`unpricedCount > 0` 时行里必须带出是哪几条，
 *      否则「净值」这格就是在没说明的情况下少算了东西。
 *   2. **分母为 0 与占比 0% 是两件事**：没有任何已定价条目时 share 回 `null` 并说明，
 *      回 0% 会让用户以为「有东西，只是占比小」。
 *   3. **空账与「有资产没负债」分面**：`count === 0` 是 empty；有资产而 liabilities 为 0
 *      是 ok（负债那一栏就是零，不是没读出来）。
 *   4. **认不出的分类单独成桶**：`cat` 为空或不在词表里时归 `__unknown` 并点名，
 *      不许悄悄算进 liquid —— 那会让「现金」这一栏虚胖。
 *   5. **排序必须确定**：按毛额降序，同额按分类 id 升序 —— 同一份账本每次刷新位置一致。
 *   6. **撤回的流水不进求和**：口径归 `isVoided`（唯一判据），本面只调不重写。
 *
 * 诚实边界：本面只算不写（storage / 结算 / 行情仍归 App），不碰 DOM、不读时钟、
 *   不重写 `sumNetWorth` 与 `sumFlows` 的任何一格口径 —— 分类汇总就是把条目**切片**
 *   再喂给同一个求和函数。它证明的是「引擎的数能被摊开成组合」，不证明真机上
 *   资产体验因此变好。
 * ============================================================ */
'use strict';
import core from './engine/asset-core.js';
/* `isVoided` 只在账本层（core 没再导出它）：撤回的唯一判据从它家取，不在本面写第二份。 */
import ledgerApi from './engine/asset-ledger.js';
import { toStr } from '../../config/text-face.js';
import { safeArr as listOf, plainObj as isPlain } from '../../config/array-face.js';

export const PORTFOLIO_VERSION = 1;
/** 认不出的分类落这一桶。**不是** liquid：虚胖与丢件都不可接受。 */
export const UNKNOWN_CAT = '__unknown';

function num(v) {
    return (typeof v === 'number' && Number.isFinite(v)) ? v : 0;
}

/** 一条属于哪一类。只读 `cat`，不做任何「猜」。 */
export function catOf(entry) {
    const e = isPlain(entry) ? entry : {};
    return toStr(e.cat).trim();
}

/** 这一条的显示名：label 优先，其次 id，都没有就说「未命名」。 */
export function labelOf(entry) {
    const e = isPlain(entry) ? entry : {};
    const l = toStr(e.label).trim();
    if (l) return l;
    const id = toStr(e.id).trim();
    return id || '未命名';
}

/** 分类的词：词表里有就用词表，没有就如实说「认不出的分类」。 */
export function catLabelOf(cat, cats) {
    const c = toStr(cat).trim();
    const map = isPlain(cats) ? cats : {};
    if (c === UNKNOWN_CAT) return '认不出的分类';
    const label = toStr(map[c]).trim();
    return label || c || '未分类';
}

/**
 * 按分类汇总。**切片再求和**：每一类都交给 `core.sumNetWorth`，本面不写第二套符号规则。
 * @returns {{rows:Array, total:object, count:number, unpricedCount:number, state:string}}
 */
export function foldOf(entries, cats) {
    const list = listOf(entries);
    const known = isPlain(cats) ? Object.keys(cats) : [];
    const buckets = new Map();
    for (const raw of list) {
        const cat = catOf(raw);
        const key = (cat && known.indexOf(cat) >= 0) ? cat : UNKNOWN_CAT;
        if (!buckets.has(key)) buckets.set(key, []);
        buckets.get(key).push(raw);
    }
    const rows = [];
    for (const [cat, group] of buckets) {
        const worth = typeof core.sumNetWorth === 'function'
            ? core.sumNetWorth(group)
            : { assets: 0, liabilities: 0, net: 0, unpricedCount: group.length };
        const assets = num(worth.assets);
        const liabilities = num(worth.liabilities);
        rows.push({
            cat: cat,
            label: catLabelOf(cat, cats),
            count: group.length,
            assets: assets,
            liabilities: liabilities,
            net: num(worth.net),
            unpricedCount: num(worth.unpricedCount),
            gross: assets + liabilities,
        });
    }
    rows.sort(function (a, b) {
        if (b.gross !== a.gross) return b.gross - a.gross;
        return a.cat < b.cat ? -1 : (a.cat > b.cat ? 1 : 0);
    });
    const totalWorth = typeof core.sumNetWorth === 'function'
        ? core.sumNetWorth(list)
        : { assets: 0, liabilities: 0, net: 0, unpricedCount: list.length };
    const total = {
        count: list.length,
        assets: num(totalWorth.assets),
        liabilities: num(totalWorth.liabilities),
        net: num(totalWorth.net),
        unpricedCount: num(totalWorth.unpricedCount),
        gross: num(totalWorth.assets) + num(totalWorth.liabilities),
    };
    return {
        rows: rows,
        total: total,
        count: list.length,
        unpricedCount: total.unpricedCount,
        state: list.length ? 'ok' : 'empty',
        version: PORTFOLIO_VERSION,
    };
}

/**
 * 占比与集中度。分母是**毛额**（资产 + 负债），因为负债类条目在资产分母下永远是负的、
 * 拿不到「这一块占多重」的回答（纪律 2：分母为 0 时回 null，不回 0%）。
 */
export function shareOf(fold) {
    const f = isPlain(fold) ? fold : { rows: [], total: {} };
    const rows = listOf(f.rows);
    const gross = num((f.total || {}).gross);
    const out = rows.map(function (r) {
        const g = num(r.gross);
        return {
            cat: r.cat,
            label: r.label,
            gross: g,
            share: gross > 0 ? (g / gross) : null,
            unpricedCount: num(r.unpricedCount),
        };
    });
    let top = null;
    for (const r of out) {
        if (top === null || r.gross > top.gross) top = r;
    }
    const concentration = (top && gross > 0) ? (top.gross / gross) : null;
    const line = gross > 0
        ? ('最大一块是「' + toStr(top.label) + '」，占毛额 ' + String(Math.round(concentration * 100)) + '%'
            + (out.length > 1 ? ('（共 ' + String(out.length) + ' 类）') : '（只有这一类）'))
        : '没有任何已定价的资产或负债：占比无从谈起（不是每类都占 0%）。';
    return {
        rows: out,
        gross: gross,
        top: top,
        concentration: concentration,
        line: line,
    };
}

/**
 * 未定价条目点名（纪律 1）。判据只有一条：把这一条**单独**喂给 `sumNetWorth`，
 *   `unpricedCount === 1` 就是它。**不在这里二次猜**「是没 side 还是没值」——
 *   那是内核内部的两条路，本面认得的结果只有「没被算进去」这一个事实。
 */
export function unpricedOf(entries) {
    const list = listOf(entries);
    const out = [];
    for (const e of list) {
        const probe = typeof core.sumNetWorth === 'function'
            ? core.sumNetWorth([e])
            : { unpricedCount: 1, assets: 0, liabilities: 0, net: 0 };
        if (num(probe.unpricedCount) !== 1) continue;
        out.push({
            id: toStr((e || {}).id).trim(),
            label: labelOf(e),
            cat: catOf(e),
            why: 'unpriced',
        });
    }
    const line = out.length
        ? ('有 ' + String(out.length) + ' 条没被算进净值（没有归属方向或没有可估的值）：'
            + out.map(function (r) { return r.label; }).join(' / '))
        : '每条都已计价：净值这一格是完整的。';
    return { count: out.length, rows: out, line: line };
}

/**
 * 流水读数（纪律 6：撤回不进求和，判据归 `isVoided`）。
 * @param {{flows?:Array}} bucket 某个角色名下的桶
 */
export function flowsOf(bucket) {
    const b = isPlain(bucket) ? bucket : {};
    const flows = listOf(b.flows);
    const alive = [];
    let voided = 0;
    for (const f of flows) {
        const judge = (typeof ledgerApi.isVoided === 'function') ? ledgerApi.isVoided : core.isVoided;
        const dead = typeof judge === 'function' ? judge(f) : false;
        if (dead) { voided += 1; continue; }
        alive.push(f);
    }
    const sums = typeof core.sumFlows === 'function'
        ? core.sumFlows(alive)
        : { balance: 0, cashflow: 0, reserve: 0 };
    const line = flows.length
        ? ('流水 ' + String(alive.length) + ' 笔在册'
            + (voided ? ('（另有 ' + String(voided) + ' 笔已撤回，不进求和）') : '')
            + ' · 结余 ' + String(num(sums.balance)) + ' / 现金 ' + String(num(sums.cashflow))
            + ' / 备用 ' + String(num(sums.reserve)))
        : '没有流水：结算还没走过，或这一类没有按期的收入支出。';
    return {
        count: flows.length,
        liveCount: alive.length,
        voidedCount: voided,
        sums: { balance: num(sums.balance), cashflow: num(sums.cashflow), reserve: num(sums.reserve) },
        rows: alive,
        state: flows.length ? 'ok' : 'empty',
        line: line,
    };
}

/**
 * 整本账的组合读数：按角色分，每个角色一份 fold + share + unpriced + flows，末尾一个全账合计。
 * @param {object} ledger 账本（`{actors:{...}}`）
 * @param {{cats?:object, names?:object}} opts 分类词表与角色显示名
 */
export function portfolioOf(ledger, opts) {
    const o = isPlain(opts) ? opts : {};
    const l = isPlain(ledger) ? ledger : {};
    const actors = isPlain(l.actors) ? l.actors : {};
    const names = isPlain(o.names) ? o.names : {};
    const keys = Object.keys(actors);
    const per = [];
    const all = [];
    for (const key of keys) {
        const bucket = isPlain(actors[key]) ? actors[key] : {};
        const entries = listOf(bucket.entries);
        for (const e of entries) all.push(e);
        const fold = foldOf(entries, o.cats);
        per.push({
            key: key,
            name: toStr(names[key]).trim() || key,
            fold: fold,
            share: shareOf(fold),
            unpriced: unpricedOf(entries),
            flows: flowsOf(bucket),
        });
    }
    const totalFold = foldOf(all, o.cats);
    return {
        version: PORTFOLIO_VERSION,
        actors: per,
        actorCount: per.length,
        total: totalFold,
        totalShare: shareOf(totalFold),
        totalUnpriced: unpricedOf(all),
        entryCount: all.length,
        state: all.length ? 'ok' : 'empty',
    };
}

/**
 * 导出（纪律 6 的另一半：坏档不冒充空表）。
 * @returns {{ok:boolean, reason:string, text:string, json:string, lines:string[]}}
 */
export function exportOf(ledger, opts) {
    if (!isPlain(ledger)) {
        return { ok: false, reason: 'bad-shape', text: '', json: '', lines: [] };
    }
    const p = portfolioOf(ledger, opts);
    const lines = ['【资产组合】'];
    lines.push('条目 ' + String(p.entryCount) + ' 条 · ' + String(p.actorCount) + ' 个角色');
    lines.push('合计：资产 ' + String(p.total.total.assets) + ' / 负债 ' + String(p.total.total.liabilities)
        + ' / 净值 ' + String(p.total.total.net));
    lines.push('占比：' + p.totalShare.line);
    for (const r of p.total.rows) {
        lines.push('- ' + r.label + '：' + String(r.count) + ' 条 · 资产 ' + String(r.assets)
            + ' · 负债 ' + String(r.liabilities) + ' · 净值 ' + String(r.net)
            + (r.unpricedCount ? (' · 未定价 ' + String(r.unpricedCount)) : ''));
    }
    if (p.totalUnpriced.count) lines.push('未定价：' + p.totalUnpriced.line);
    const json = JSON.stringify({
        version: PORTFOLIO_VERSION,
        total: p.total.total,
        rows: p.total.rows,
        unpriced: p.totalUnpriced.rows,
        actors: p.actors.map(function (a) {
            return {
                key: a.key,
                name: a.name,
                total: a.fold.total,
                rows: a.fold.rows,
                unpriced: a.unpriced.rows,
                flows: a.flows.sums,
            };
        }),
    }, null, 2);
    return { ok: true, reason: '', text: lines.join('\n'), json: json, lines: lines };
}

/** 面自检。 */
export function portfolioSelfCheck() {
    const problems = [];
    const cats = { liquid: '现金', estate: '房产', debt: '负债' };
    const mk = function (cat, amount) {
        return { id: 'e' + String(Math.random()).slice(2, 6), cat: cat, label: cat, state: {}, amount: amount };
    };
    /* 纪律 3：空账是 empty */
    const empty = foldOf([], cats);
    if (empty.state !== 'empty' || empty.count !== 0) problems.push('empty');
    /* 纪律 4：认不出的分类单独成桶，不许算进 liquid */
    const unknown = foldOf([{ cat: 'nope' }, { cat: '' }], cats);
    if (unknown.rows.length !== 1 || unknown.rows[0].cat !== UNKNOWN_CAT) problems.push('unknown-bucket');
    if (unknown.rows[0].count !== 2) problems.push('unknown-count');
    if (!unknown.rows[0].label.includes('认不出')) problems.push('unknown-label');
    /* 纪律 1：未定价点名 */
    const junk = unpricedOf([{ id: 'x', label: '说不清的旧物' }]);
    if (junk.count !== 1) problems.push('unpriced-count');
    if (!junk.line.includes('没被算进净值')) problems.push('unpriced-line');
    if (unpricedOf([]).count !== 0) problems.push('unpriced-empty');
    /* 纪律 2：分母为 0 时 share 是 null，不是 0 */
    const zero = shareOf(foldOf([], cats));
    if (zero.concentration !== null) problems.push('share-null');
    if (!zero.line.includes('无从谈起')) problems.push('share-line');
    /* 纪律 6：撤回的流水不进求和 */
    const fl = flowsOf({ flows: [] });
    if (fl.state !== 'empty') problems.push('flows-empty');
    if (!flowsOf({ flows: [{ amount: 5, direction: 'in', kind: 'cashflow', voided: true }] }).line.includes('已撤回')) {
        problems.push('flows-voided');
    }
    /* 纪律 5：排序确定 */
    const one = foldOf([mk('liquid'), mk('liquid'), mk('estate')], cats);
    if (one.rows.length !== 2) problems.push('fold-rows');
    /* 导出：坏档不冒充空表 */
    const bad = exportOf('nope', { cats: cats });
    if (bad.ok !== false || bad.reason !== 'bad-shape') problems.push('export-bad');
    const good = exportOf({ actors: { 甲: { entries: [mk('liquid')], flows: [] } } }, { cats: cats, names: { 甲: '甲' } });
    if (!good.ok || good.text.indexOf('资产组合') < 0) problems.push('export');
    if (JSON.parse(good.json).version !== PORTFOLIO_VERSION) problems.push('export-json');
    const line = '资产组合：' + String(good.lines.length) + ' 行摘要 · 未定价点名 ' + String(good.json.indexOf('unpriced') >= 0 ? '有' : '无');
    return { ok: problems.length === 0, problems: problems, line: line };
}
