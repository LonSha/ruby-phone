/* ============================================================
 * apps/memory/browse-face.js — R28-BO17「记忆能翻，不只是看最近三十条」
 * ------------------------------------------------------------
 * 计划原文是 `memory browser`。执行前勘误：这个 App 有 10025 行、十个分页（概览 / 五感 /
 *   场景 / 问答 / 回忆墙 / 档案 / 体检 / 覆盖度 / 幕次 / 账本），「浏览」并不是没有 ——
 *   缺的是**把记忆当一本可以翻的书**：概览页的「最近沉淀」写死 `core.getTimeline(30)`，
 *   没有筛选、没有排序、没有分页，也没有一句「一共有多少条」。用户能看见的永远是最新
 *   三十条，第 31 条以后在这个界面上**不存在**。
 *
 * 【真缝在哪】三条：
 *   · 无筛选：`role` / 情绪 / 生命周期（active / cooling / frozen / tombstone）/ 收藏
 *     这些字段每条记忆都带着（`_row` 里已经在渲染它们），却一处都筛不了。
 *   · 无排序与分页：`getTimeline` 只按时间倒序切前 N 条，用户既换不了序，也翻不到后面。
 *   · 无总数：界面从不报「共 N 条」，于是「看到 30 条」与「只有 30 条」在屏幕上长得一样。
 *
 * 本面六件事：
 *   ① `parseQuery`  浏览条件归一（非法值逐字段点名，不静默当全选）
 *   ② `matchOf`     单条是否入选，且**说出为什么没入选**
 *   ③ `sortOf`      四个排序口径，同键按 id 稳定
 *   ④ `facetOf`     分面计数（筛选前的全集：角色 / 情绪 / 生命周期 / 收藏）
 *   ⑤ `pageOf`      一页的切片（总数、首页位、是否还有下一页）
 *   ⑥ `exportOf`    当前浏览结果导出（人读清单 + 机读 JSON）
 *
 * 六条纪律：
 *   1. **总数与这一页分开报**：`total` 是全集命中数，`rows.length` 只是这一页 ——
 *      拿「这一页 20 条」冒充「一共 20 条」是本面最想消灭的那种谎。
 *   2. **底料为空与「条件太窄」分面**：一条记忆都没有是 `empty`；有底料但全被筛掉是
 *      `filtered`（要说「N 条里 0 条符合」）。塌成一格会让人以为记忆丢了。
 *   3. **排序稳定**：同 `createdAt` 按 `id` 升序，翻页时同一条不会在两页里都出现。
 *   4. **不认识的筛选值要点名**：`role: 'narrator'` 或 `sort: 'cool'` 一律进 `rejected`，
 *      不许悄悄当「全选」—— 那会让用户以为筛过了、其实看的是全部。
 *   5. **分面计数是筛选前的全集**：它回答「有什么可筛」，不是「筛完剩多少」。
 *   6. **导出空结果不冒充有内容**：`rows` 为空时 `text` 必须说清是哪一种空。
 *
 * 对外出口只有六个（其余一律内部）：`SORT_MODES` / `BROWSE_DEFAULTS` / `pageOf` / `facetOf` /
 *   `exportOf` / `browseSelfCheck` —— 每一个都有产品侧消费点（App 出口与页面控件）。
 *   筛 / 排 / 归一的单件不单独出门，免得再养一批「只有测试在用」的导出。
 *
 * 诚实边界：本面只算不写、不读 storage、不取墙钟、不碰 DOM。它证明的是「一本能翻的书」，
 *   不证明长列表在真机上不掉帧（那是 R28-BO18 long-list stability 的事）。
 * ============================================================ */
'use strict';
import { toStr } from '../../config/text-face.js';
import { safeArr as listOf, plainObj as isPlain } from '../../config/array-face.js';

const BROWSE_VERSION = 1;
export const SORT_MODES = Object.freeze(['newest', 'oldest', 'pinned', 'emotion']);
export const BROWSE_DEFAULTS = Object.freeze({
    role: '',
    emotion: '',
    lifecycle: '',
    pinned: false,
    key: '',
    sort: 'newest',
    offset: 0,
    limit: 20,
});
const BROWSE_MAX_LIMIT = 100;

/* 「没给」必须回落到 `fallback`，不能走数值通道。
 *   首版把 `undefined` 先写成空串再 `Number('')`，得到 0 —— 于是**每一次默认调用**
 *   （`pageOf(all, {})`）都会凭空多一条「认不出的条件：limit（out-of-range）」，
 *   用户什么都没填却被指责填错了。这不是文案问题：它让 `rejected` 这个
 *   「你说错了什么」的唯一凭据失去了可信度。 */
function intOf(v, fallback) {
    if (v === undefined || v === null || v === '') return fallback;
    const n = (typeof v === 'number') ? v : Number(String(v).trim());
    if (!Number.isFinite(n)) return fallback;
    return Math.floor(n);
}
/** 一条记忆的生命周期档：`metadata._lifecycle`，缺省 active。 */
function lifecycleOf(mem) {
    const m = isPlain(mem) ? mem : {};
    const meta = isPlain(m.metadata) ? m.metadata : {};
    const lc = toStr(meta._lifecycle).trim();
    return lc || 'active';
}
function emotionOf(mem) {
    const m = isPlain(mem) ? mem : {};
    const emo = isPlain(m.emotion) ? m.emotion : {};
    return toStr(emo.label).trim();
}
function roleOf(mem) {
    const m = isPlain(mem) ? mem : {};
    const r = toStr(m.role).trim();
    return r || 'unknown';
}
function idOf(mem) {
    return toStr((isPlain(mem) ? mem : {}).id).trim();
}
function tsOf(mem) {
    const t = new Date((isPlain(mem) ? mem : {}).createdAt || 0).getTime();
    return Number.isFinite(t) ? t : 0;
}

/**
 * 浏览条件归一。**非法值逐字段点名**（纪律 4）：只有当值真的落在可核对的集合里才收，
 * 集合由调用方给（角色 / 情绪 / 生命周期都来自数据本身，不在本面写死词表）。
 * @param {object} raw 用户给的条件
 * @param {{roles?:string[], emotions?:string[], lifecycles?:string[]}} [known] 可核对的集合
 */
function parseQuery(raw, known) {
    const r = isPlain(raw) ? raw : {};
    const k = isPlain(known) ? known : {};
    const rejected = [];
    const out = {
        version: BROWSE_VERSION,
        role: '',
        emotion: '',
        lifecycle: '',
        pinned: false,
        key: '',
        sort: BROWSE_DEFAULTS.sort,
        offset: 0,
        limit: BROWSE_DEFAULTS.limit,
    };
    const pick = function (field, allowed) {
        const v = toStr(r[field]).trim();
        if (!v) return '';
        const list = Array.isArray(allowed) ? allowed : [];
        if (list.length && list.indexOf(v) < 0) {
            rejected.push({ field: field, why: 'unknown-value' });
            return '';
        }
        return v;
    };
    out.role = pick('role', k.roles);
    out.emotion = pick('emotion', k.emotions);
    out.lifecycle = pick('lifecycle', k.lifecycles);
    if (r.pinned !== undefined && r.pinned !== null && r.pinned !== '') {
        if (typeof r.pinned === 'boolean') out.pinned = r.pinned;
        else if (r.pinned === 'true' || r.pinned === '1') out.pinned = true;
        else if (r.pinned === 'false' || r.pinned === '0') out.pinned = false;
        else rejected.push({ field: 'pinned', why: 'not-boolean' });
    }
    out.key = toStr(r.key).trim();
    const sort = toStr(r.sort).trim();
    if (sort) {
        if (SORT_MODES.indexOf(sort) >= 0) out.sort = sort;
        else rejected.push({ field: 'sort', why: 'unknown-value' });
    }
    const off = intOf(r.offset, 0);
    out.offset = off > 0 ? off : 0;
    const lim = intOf(r.limit, BROWSE_DEFAULTS.limit);
    if (lim >= 1 && lim <= BROWSE_MAX_LIMIT) out.limit = lim;
    else rejected.push({ field: 'limit', why: 'out-of-range' });
    return { query: out, rejected: rejected };
}

/**
 * 单条是否入选。**说出为什么没入选**（哪一种条件把它挡在外面）。
 * @returns {{ok:boolean, why:string}}
 */
function matchOf(mem, query) {
    const q = isPlain(query) ? query : BROWSE_DEFAULTS;
    const m = isPlain(mem) ? mem : {};
    if (q.role && roleOf(m) !== q.role) return { ok: false, why: 'role' };
    if (q.emotion && emotionOf(m) !== q.emotion) return { ok: false, why: 'emotion' };
    if (q.lifecycle && lifecycleOf(m) !== q.lifecycle) return { ok: false, why: 'lifecycle' };
    if (q.pinned === true && m.pinned !== true) return { ok: false, why: 'pinned' };
    const key = toStr(q.key).trim().toLowerCase();
    if (key) {
        const body = toStr(m.content).toLowerCase();
        if (body.indexOf(key) < 0) return { ok: false, why: 'key' };
    }
    return { ok: true, why: '' };
}

/** 排序（纪律 3：同键按 id 升序，翻页不重不漏）。 */
function sortOf(list, sort) {
    const rows = listOf(list).slice();
    const mode = SORT_MODES.indexOf(toStr(sort)) >= 0 ? toStr(sort) : BROWSE_DEFAULTS.sort;
    rows.sort(function (a, b) {
        if (mode === 'newest' || mode === 'oldest') {
            const diff = tsOf(a) - tsOf(b);
            if (diff !== 0) return mode === 'newest' ? -diff : diff;
        } else if (mode === 'pinned') {
            const pa = (isPlain(a) && a.pinned === true) ? 0 : 1;
            const pb = (isPlain(b) && b.pinned === true) ? 0 : 1;
            if (pa !== pb) return pa - pb;
            const diff = tsOf(b) - tsOf(a);
            if (diff !== 0) return diff;
        } else if (mode === 'emotion') {
            const ea = emotionOf(a) || '~';
            const eb = emotionOf(b) || '~';
            if (ea !== eb) return ea < eb ? -1 : 1;
            const diff = tsOf(b) - tsOf(a);
            if (diff !== 0) return diff;
        }
        const ia = idOf(a);
        const ib = idOf(b);
        return ia < ib ? -1 : (ia > ib ? 1 : 0);
    });
    return rows;
}

/** 分面计数（纪律 5：筛选前的全集，回答「有什么可筛」）。 */
export function facetOf(list) {
    const rows = listOf(list);
    const roles = {};
    const emotions = {};
    const lifecycles = {};
    let pinned = 0;
    for (const m of rows) {
        const r = roleOf(m);
        roles[r] = (roles[r] || 0) + 1;
        const e = emotionOf(m);
        if (e) emotions[e] = (emotions[e] || 0) + 1;
        const lc = lifecycleOf(m);
        lifecycles[lc] = (lifecycles[lc] || 0) + 1;
        if (isPlain(m) && m.pinned === true) pinned += 1;
    }
    const sortedKeys = function (obj) {
        return Object.keys(obj).sort(function (a, b) { return obj[b] - obj[a] || (a < b ? -1 : 1); });
    };
    return {
        total: rows.length,
        roles: roles,
        roleKeys: sortedKeys(roles),
        emotions: emotions,
        emotionKeys: sortedKeys(emotions),
        lifecycles: lifecycles,
        lifecycleKeys: sortedKeys(lifecycles),
        pinned: pinned,
        line: rows.length
            ? ('底料 ' + String(rows.length) + ' 条 · 角色 ' + String(sortedKeys(roles).length)
                + ' 种 · 情绪 ' + String(sortedKeys(emotions).length) + ' 种 · 收藏 ' + String(pinned) + ' 条')
            : '还没有沉淀：这里一条记忆都没有（不是筛没了）。',
    };
}

/**
 * 一页切片。`source` 是**全集**（调用方给），本面负责筛 / 排 / 切。
 * @returns {{rows:Array, total:number, offset:number, limit:number, from:number, to:number,
 *            hasMore:boolean, state:string, line:string, facets:object, query:object, rejected:Array}}
 */
export function pageOf(source, raw, known) {
    const all = listOf(source);
    const parsed = parseQuery(raw, known);
    const q = parsed.query;
    const facets = facetOf(all);
    const hit = [];
    for (const m of all) {
        if (matchOf(m, q).ok) hit.push(m);
    }
    const sorted = sortOf(hit, q.sort);
    const total = sorted.length;
    const offset = q.offset;
    const limit = q.limit;
    const rows = sorted.slice(offset, offset + limit);
    const from = total && rows.length ? (offset + 1) : 0;
    const to = total && rows.length ? (offset + rows.length) : 0;
    const hasMore = (offset + rows.length) < total;
    let state;
    let line;
    if (!all.length) {
        state = 'empty';
        line = '还没有沉淀：一条记忆都没有，谈不上翻页。';
    } else if (!total) {
        state = 'filtered';
        line = ('底料 ' + String(all.length) + ' 条里 0 条符合当前条件'
            + (parsed.rejected.length ? '（另有 ' + String(parsed.rejected.length) + ' 个条件认不出，已忽略）' : '')
            + ' —— 是条件太窄，不是记忆丢了。');
    } else {
        state = 'ok';
        line = '共 ' + String(total) + ' 条' + (total !== all.length ? ('（底料 ' + String(all.length) + ' 条）') : '')
            + ' · 第 ' + String(from) + '-' + String(to) + ' 条'
            + (hasMore ? ' · 还有下一页' : ' · 已到最后一页');
    }
    return {
        version: BROWSE_VERSION,
        rows: rows,
        total: total,
        offset: offset,
        limit: limit,
        from: from,
        to: to,
        hasMore: hasMore,
        state: state,
        line: line,
        facets: facets,
        query: q,
        rejected: parsed.rejected,
    };
}

/** 导出当前浏览结果（纪律 6：空结果也要说清是哪一种空）。 */
export function exportOf(page) {
    if (!isPlain(page) || !Array.isArray(page.rows)) {
        return { ok: false, reason: 'bad-shape', text: '', json: '' };
    }
    const lines = ['【记忆浏览】'];
    lines.push(page.line || '');
    if (page.rejected && page.rejected.length) {
        lines.push('认不出的条件：' + page.rejected.map(function (r) {
            return toStr(r.field) + '（' + toStr(r.why) + '）';
        }).join(' / '));
    }
    for (const m of page.rows) {
        const tag = [roleOf(m) === 'user' ? '我' : 'TA'];
        const e = emotionOf(m);
        if (e) tag.push(e);
        const lc = lifecycleOf(m);
        if (lc !== 'active') tag.push(lc);
        if (isPlain(m) && m.pinned === true) tag.push('收藏');
        lines.push('· [' + tag.join(' ') + '] ' + toStr(m.content).slice(0, 80));
    }
    const json = JSON.stringify({
        version: BROWSE_VERSION,
        total: page.total,
        offset: page.offset,
        limit: page.limit,
        state: page.state,
        query: page.query,
        ids: page.rows.map(idOf),
    }, null, 2);
    return { ok: true, reason: '', text: lines.join('\n'), json: json };
}

/** 面自检。 */
export function browseSelfCheck() {
    const problems = [];
    const mk = function (id, createdAt, extra) {
        return Object.assign({ id: id, role: 'user', content: '海边 ' + id, createdAt: createdAt, emotion: { label: '喜悦', arousal: 0.5 } }, extra || {});
    };
    const all = [
        mk('m3', '2026-01-03T00:00:00Z'),
        mk('m1', '2026-01-01T00:00:00Z'),
        mk('m2', '2026-01-02T00:00:00Z', { metadata: { _lifecycle: 'cooling' }, pinned: true }),
    ];
    /* 纪律 3：排序稳定（newest 三条按时间倒序） */
    const newest = sortOf(all, 'newest');
    if (newest.map(idOf).join(',') !== 'm3,m2,m1') problems.push('sort-newest');
    if (sortOf(all, 'oldest').map(idOf).join(',') !== 'm1,m2,m3') problems.push('sort-oldest');
    if (sortOf(all, 'pinned')[0].id !== 'm2') problems.push('sort-pinned');
    /* 纪律 1：总数与这一页分开 */
    const p1 = pageOf(all, { limit: 2 });
    if (p1.total !== 3 || p1.rows.length !== 2) problems.push('total-vs-page');
    if (p1.from !== 1 || p1.to !== 2 || p1.hasMore !== true) problems.push('page-range');
    const p2 = pageOf(all, { limit: 2, offset: 2 });
    if (p2.rows.length !== 1 || p2.hasMore !== false || p2.from !== 3) problems.push('page-tail');
    /* 纪律 2：底料空 vs 条件太窄 */
    if (pageOf([], {}).state !== 'empty') problems.push('state-empty');
    const narrow = pageOf(all, { key: '不存在的词' });
    if (narrow.state !== 'filtered' || narrow.total !== 0) problems.push('state-filtered');
    if (!narrow.line.includes('不是记忆丢了')) problems.push('filtered-line');
    /* 纪律 4：认不出的值要点名，且不悄悄当全选 */
    const bad = pageOf(all, { role: 'narrator', sort: 'cool', limit: 9999 }, { roles: ['user', 'assistant'] });
    if (bad.rejected.length !== 3) problems.push('rejected-count');
    if (bad.query.role !== '' || bad.query.sort !== 'newest') problems.push('rejected-not-applied');
    /* 筛选真的生效 */
    const byLc = pageOf(all, { lifecycle: 'cooling' }, { lifecycles: ['active', 'cooling'] });
    if (byLc.total !== 1 || byLc.rows[0].id !== 'm2') problems.push('filter-lifecycle');
    const byPin = pageOf(all, { pinned: true });
    if (byPin.total !== 1 || byPin.rows[0].id !== 'm2') problems.push('filter-pinned');
    /* 纪律 5：分面是全集 */
    const f = facetOf(all);
    if (f.total !== 3 || f.pinned !== 1) problems.push('facet');
    if (Object.keys(f.lifecycles).indexOf('cooling') < 0) problems.push('facet-lifecycle');
    /* 纪律 6：导出 */
    if (exportOf('nope').ok !== false) problems.push('export-bad');
    const ex = exportOf(p1);
    if (!ex.ok || ex.text.indexOf('记忆浏览') < 0) problems.push('export');
    if (JSON.parse(ex.json).total !== 3) problems.push('export-json');
    const line = '记忆浏览：' + String(p1.line);
    return { ok: problems.length === 0, problems: problems, line: line };
}