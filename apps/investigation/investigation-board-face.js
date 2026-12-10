/* ============================================================
 * apps/investigation/investigation-board-face.js — R28-BO2「侦探案板可玩面」纯状态面
 * ------------------------------------------------------------
 * 【治的欠债】investigation 目录 316 行里**零个交互处理器**：四条取证引擎能算出破绽，
 *   但玩家没有案板 —— 线索录不进去、拖不动、连不起来、更结不了案，也没有回执与归档。
 *
 * 【六件事】线索录入 / 拖拽布局 / 连线 / 结案 / 回执 / 归档。全部纯函数：
 *   吃旧状态回新状态 + 一条可读回执，不碰 DOM、不写 storage、不读墙钟（时间由调用方给）。
 *
 * 【六条纪律（每条对着一个真会出错的读数）】
 *   1. 空正文不是线索；认不出的来源记 other 并如实标 downgraded，不硬塞一个来源。
 *   2. 同一个 id 再录一次是 duplicate-id，不静默覆盖旧线索。
 *   3. 拖到板外是 out-of-bounds，**不静默夹到边界**（夹住会让「我明明放那儿」永远查不出来）。
 *   4. 自连、连不存在的线索、重复连线各有名字，不静默忽略。
 *   5. 结案要有结论，且**每条线索都得至少连着一条**，谁没连上点名（悬空线索结不了案）。
 *   6. 归档后一切写操作都是 archived：归档是只读承诺，不是软建议。
 * ============================================================ */
'use strict';
import { numOrNull } from '../../config/num-gate.js';
export const BOARD_VERSION = 1;
/** 线索来源：与取证引擎的四个来源对齐，多一个 other 兜底。 */
export const CLUE_SOURCES = Object.freeze(['wechat', 'album', 'wallet', 'memo', 'other']);
/** 案板坐标是有界的：拖到板外是错，不是「夹住」。 */
export const BOARD_BOUNDS = Object.freeze({ minX: 0, minY: 0, maxX: 1000, maxY: 1000 });
function str(v) { return String(v == null ? '' : v).trim(); }
function strList(v, cap) {
    const out = [];
    if (!Array.isArray(v)) return out;
    for (const item of v) {
        const s = str(item);
        if (s && out.indexOf(s) < 0) out.push(s);
        if (out.length >= (cap || 200)) break;
    }
    return out;
}
/** 确定性摘要：同线索集必得同摘要，供结案回执与归档对账。 */
function digestOf(parts) {
    const text = strList(parts, 500).join('|');
    let h = 2166136261;
    for (let i = 0; i < text.length; i += 1) {
        h ^= text.charCodeAt(i);
        h = (h * 16777619) >>> 0;
    }
    return 'd-' + String(text.length) + '-' + h.toString(16);
}
export function emptyBoardState() {
    return { version: BOARD_VERSION, clues: [], links: [], closed: null, archived: null };
}
/** 一条线索归一：没 id 或没正文的不算线索（回 null，上层丢弃并计数）。 */
export function normalizeClue(raw) {
    const o = (raw && typeof raw === 'object') ? raw : null;
    if (!o) return null;
    const id = str(o.id);
    const text = str(o.text);
    if (!id || !text) return null;
    const src = str(o.source).toLowerCase();
    const x = numOrNull(o.x);
    const y = numOrNull(o.y);
    return {
        id, text,
        source: CLUE_SOURCES.indexOf(src) >= 0 ? src : 'other',
        at: numOrNull(o.at),
        x: x == null ? 0 : x,
        y: y == null ? 0 : y
    };
}
/** 一个连线归一：自连、缺端的丢弃。 */
function normalizeLink(raw) {
    const o = (raw && typeof raw === 'object') ? raw : null;
    if (!o) return null;
    const from = str(o.from);
    const to = str(o.to);
    if (!from || !to || from === to) return null;
    return { from, to, relation: str(o.relation) || 'related' };
}
export function normalizeBoardState(raw) {
    const o = (raw && typeof raw === 'object') ? raw : {};
    const clues = [];
    const seen = new Set();
    for (const item of (Array.isArray(o.clues) ? o.clues : [])) {
        const c = normalizeClue(item);
        if (!c || seen.has(c.id)) continue;
        seen.add(c.id);
        clues.push(c);
    }
    const links = [];
    const linkSeen = new Set();
    for (const item of (Array.isArray(o.links) ? o.links : [])) {
        const l = normalizeLink(item);
        if (!l) continue;
        const key = l.from + '>' + l.to + '>' + l.relation;
        if (linkSeen.has(key)) continue;
        linkSeen.add(key);
        links.push(l);
    }
    const closed = (o.closed && typeof o.closed === 'object' && str(o.closed.verdict))
        ? { verdict: str(o.closed.verdict), at: numOrNull(o.closed.at), digest: str(o.closed.digest), clueCount: numOrNull(o.closed.clueCount) }
        : null;
    const archived = (o.archived && typeof o.archived === 'object')
        ? { at: numOrNull(o.archived.at), digest: str(o.archived.digest) }
        : null;
    return { version: BOARD_VERSION, clues, links, closed, archived };
}
function guard(stateIn) {
    const state = normalizeBoardState(stateIn);
    if (state.archived) return { state, blocked: 'archived' };
    return { state, blocked: '' };
}
/** 1) 线索录入：空正文拒收；认不出的来源记 other 并标 downgraded；同 id 不覆盖。 */
export function addClue(stateIn, spec) {
    const g = guard(stateIn);
    if (g.blocked) return { ok: false, reason: 'archived', downgraded: false, state: g.state, clue: null };
    const o = (spec && typeof spec === 'object') ? spec : {};
    const text = str(o.text);
    if (!text) return { ok: false, reason: 'empty-text', downgraded: false, state: g.state, clue: null };
    const id = str(o.id);
    if (id && g.state.clues.some((c) => c.id === id)) {
        return { ok: false, reason: 'duplicate-id', downgraded: false, state: g.state, clue: null };
    }
    const src = str(o.source).toLowerCase();
    const known = CLUE_SOURCES.indexOf(src) >= 0;
    const clue = normalizeClue({
        id: id || ('c' + String(g.state.clues.length + 1)),
        text, source: src || 'other', at: o.at, x: o.x, y: o.y
    });
    return {
        ok: true, reason: known ? 'ok' : 'source-unknown', downgraded: !known, clue,
        state: Object.assign({}, g.state, { clues: g.state.clues.concat([clue]) })
    };
}
/** 2) 拖拽布局：坐标必须在板内，落在板外是 out-of-bounds，不夹、不吞。 */
export function moveClue(stateIn, clueId, x, y) {
    const g = guard(stateIn);
    if (g.blocked) return { ok: false, reason: 'archived', state: g.state, clue: null };
    const id = str(clueId);
    const clue = g.state.clues.find((c) => c.id === id) || null;
    if (!clue) return { ok: false, reason: 'not-found', state: g.state, clue: null };
    const nx = numOrNull(x);
    const ny = numOrNull(y);
    if (nx == null || ny == null) return { ok: false, reason: 'bad-coordinates', state: g.state, clue: null };
    if (nx < BOARD_BOUNDS.minX || nx > BOARD_BOUNDS.maxX || ny < BOARD_BOUNDS.minY || ny > BOARD_BOUNDS.maxY) {
        return { ok: false, reason: 'out-of-bounds', state: g.state, clue: null };
    }
    const moved = Object.assign({}, clue, { x: nx, y: ny });
    return {
        ok: true, reason: 'ok', clue: moved,
        state: Object.assign({}, g.state, {
            clues: g.state.clues.map((c) => (c.id === id ? moved : c))
        })
    };
}
/** 3) 连线：自连、找不到、重复各有名字。 */
export function linkClues(stateIn, from, to, relation) {
    const g = guard(stateIn);
    if (g.blocked) return { ok: false, reason: 'archived', state: g.state, link: null };
    const a = str(from);
    const b = str(to);
    if (!a || !b) return { ok: false, reason: 'bad-endpoints', state: g.state, link: null };
    if (a === b) return { ok: false, reason: 'self-link', state: g.state, link: null };
    const has = (id) => g.state.clues.some((c) => c.id === id);
    if (!has(a) || !has(b)) return { ok: false, reason: 'not-found', state: g.state, link: null };
    const rel = str(relation) || 'related';
    if (g.state.links.some((l) => l.from === a && l.to === b && l.relation === rel)) {
        return { ok: false, reason: 'duplicate-link', state: g.state, link: null };
    }
    const link = { from: a, to: b, relation: rel };
    return {
        ok: true, reason: 'ok', link,
        state: Object.assign({}, g.state, { links: g.state.links.concat([link]) })
    };
}
/** 悬空线索：没有任何连线的 clueId（结案前必须点名，不能放过）。 */
export function danglingClues(stateIn) {
    const state = normalizeBoardState(stateIn);
    const linked = new Set();
    state.links.forEach((l) => { linked.add(l.from); linked.add(l.to); });
    return state.clues.filter((c) => !linked.has(c.id)).map((c) => c.id);
}
/** 4) 结案 + 5) 回执：结论必填、线索至少两条、每条都要连上。 */
export function closeCase(stateIn, spec) {
    const g = guard(stateIn);
    if (g.blocked) return { ok: false, reason: 'archived', state: g.state, receipt: null, dangling: [] };
    if (g.state.closed) return { ok: false, reason: 'already-closed', state: g.state, receipt: null, dangling: [] };
    const o = (spec && typeof spec === 'object') ? spec : {};
    const verdict = str(o.verdict);
    if (!verdict) return { ok: false, reason: 'no-verdict', state: g.state, receipt: null, dangling: [] };
    if (g.state.clues.length < 2) return { ok: false, reason: 'too-few-clues', state: g.state, receipt: null, dangling: [] };
    const dangling = danglingClues(g.state);
    if (dangling.length) return { ok: false, reason: 'dangling-clues', state: g.state, receipt: null, dangling };
    const closed = {
        verdict, at: numOrNull(o.at), clueCount: g.state.clues.length,
        digest: digestOf(g.state.clues.map((c) => c.id + ':' + c.text).concat(g.state.links.map((l) => l.from + '>' + l.to)))
    };
    const receipt = {
        kind: 'close', at: closed.at, verdict,
        clueCount: g.state.clues.length, linkCount: g.state.links.length, digest: closed.digest
    };
    return { ok: true, reason: 'ok', receipt, dangling: [], state: Object.assign({}, g.state, { closed }) };
}
/** 6) 归档：结案之后才可归档；归档即只读。 */
export function archiveCase(stateIn, at) {
    const g = guard(stateIn);
    if (g.blocked) return { ok: false, reason: 'archived', state: g.state, receipt: null };
    if (!g.state.closed) return { ok: false, reason: 'not-closed', state: g.state, receipt: null };
    const archived = { at: numOrNull(at), digest: g.state.closed.digest };
    return {
        ok: true, reason: 'ok',
        receipt: { kind: 'archive', at: archived.at, digest: archived.digest, clueCount: g.state.clues.length },
        state: Object.assign({}, g.state, { archived })
    };
}
/** 案板一行行读数：位置、来源、连了几条（玩家看得见的唯一出口）。 */
export function boardRows(stateIn) {
    const state = normalizeBoardState(stateIn);
    const degree = new Map();
    state.links.forEach((l) => {
        degree.set(l.from, (degree.get(l.from) || 0) + 1);
        degree.set(l.to, (degree.get(l.to) || 0) + 1);
    });
    const rows = state.clues.map((c) => ({
        id: c.id, text: c.text, source: c.source, x: c.x, y: c.y,
        degree: degree.get(c.id) || 0, dangling: !(degree.get(c.id) || 0)
    }));
    return {
        rows, links: state.links.slice(),
        closed: state.closed ? state.closed.verdict : '',
        archived: !!state.archived,
        line: boardLine(state)
    };
}
function boardLine(state) {
    if (!state.clues.length) return '案板：还没有一条线索';
    const dangling = danglingClues(state).length;
    return '案板：' + String(state.clues.length) + ' 条线索 · ' + String(state.links.length) + ' 条连线'
        + (dangling ? (' · 悬空 ' + String(dangling) + ' 条') : '')
        + (state.closed ? (' · 已结案（' + state.closed.verdict + '）') : '')
        + (state.archived ? ' · 已归档（只读）' : '');
}
/** 自检：六件事的最小闭环 + 六条纪律。 */
export function investigationBoardSelfCheck() {
    const problems = [];
    if (CLUE_SOURCES.indexOf('other') < 0) problems.push('clue-sources');
    let state = emptyBoardState();
    const a = addClue(state, { id: 'c1', text: '账单显示当晚在奢侈品店', source: 'wallet', at: 10 });
    if (!a.ok || a.clue.source !== 'wallet') problems.push('add-clue');
    state = a.state;
    const b = addClue(state, { id: 'c2', text: '聊天说在公司加班', source: 'chatting' });
    if (!b.ok || b.clue.source !== 'other' || !b.downgraded) problems.push('source-fail-open');
    state = b.state;
    if (addClue(state, { text: '   ' }).reason !== 'empty-text') problems.push('empty-text');
    if (addClue(state, { id: 'c1', text: '重复' }).reason !== 'duplicate-id') problems.push('duplicate-id');
    const moved = moveClue(state, 'c1', 120, 80);
    if (!moved.ok || moved.clue.x !== 120) problems.push('move');
    if (moveClue(state, 'c1', 5000, 80).reason !== 'out-of-bounds') problems.push('out-of-bounds');
    if (moveClue(state, 'nope', 1, 1).reason !== 'not-found') problems.push('move-not-found');
    state = moved.state;
    if (linkClues(state, 'c1', 'c1').reason !== 'self-link') problems.push('self-link');
    const linked = linkClues(state, 'c1', 'c2', 'contradicts');
    if (!linked.ok || linked.link.relation !== 'contradicts') problems.push('link');
    if (linkClues(linked.state, 'c1', 'c2', 'contradicts').reason !== 'duplicate-link') problems.push('duplicate-link');
    state = linked.state;
    const tooFew = closeCase(addClue(emptyBoardState(), { id: 'x', text: '孤证' }).state, { verdict: '结论' });
    if (tooFew.reason !== 'too-few-clues') problems.push('too-few-clues');
    if (closeCase(state, { verdict: '' }).reason !== 'no-verdict') problems.push('no-verdict');
    const closed = closeCase(state, { verdict: '赵副总当晚并不在公司', at: 99 });
    if (!closed.ok || !closed.receipt || closed.receipt.clueCount !== 2) problems.push('close');
    if (closeCase(closed.state, { verdict: '再结一次' }).reason !== 'already-closed') problems.push('already-closed');
    if (archiveCase(state, 100).reason !== 'not-closed') problems.push('archive-before-close');
    const archived = archiveCase(closed.state, 100);
    if (!archived.ok || !archived.state.archived) problems.push('archive');
    if (addClue(archived.state, { text: '归档后还想加' }).reason !== 'archived') problems.push('archived-readonly');
    const rows = boardRows(closed.state);
    if (rows.rows.length !== 2 || rows.rows.some((r) => r.dangling)) problems.push('board-rows');
    if (!/已结案/.test(rows.line)) problems.push('board-line');
    return { ok: problems.length === 0, problems, line: boardLine(state) };
}