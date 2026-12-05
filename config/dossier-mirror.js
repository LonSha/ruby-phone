/* ========================================================
 * config/dossier-mirror.js — [P4-1] 记忆 App 接插件档案（纯判据）
 * --------------------------------------------------------
 * 【这一刀治的是什么（有真实现场）】
 *   LonSha 记忆插件有「深度档案」（dossier-v1：六类 80 列 —— 人物/地点/势力/
 *   物品/事件/编年，每类带列名与行内说明），但那些档案只活在插件自己的 prompt
 *   与存档里。手机的记忆 App 对此**一无所知**：打开「记忆」看不到「阿绣长什么样、
 *   和谁有旧账、身上带着什么」，只能看到记忆条数与检索结果 ——
 *   「插件记住了整部戏，手机只记得有记忆」。
 *
 * 【本模块的边界（刻意不做的三件事）】
 *   ① 不自己定义列规格：列名/列数/身份列全部**以插件推来的档为准**，
 *      本模块只读 `row.fields` 里有什么，不按自家列清单去补空 ——
 *      补空会把「这一列没填」显示成「这一列是空的」，两者处置相反。
 *   ② 不重算实体数：`rows` 里有几行就是几行；某类缺失时报 `missing:true`，
 *      不把「没这一类」写成「这一类 0 个」（前者是没接上，后者是真的没有）。
 *   ③ 不掩盖旧档：`specVersion` 低于当前口径时 `staleSpec:true` 并给一句人话，
 *      因为插件加过列（v1 57 列 → v2 80 列），旧档看起来「正常」但少一半维度。
 *
 * 【形态】纯函数、零依赖、不读 DOM、不写盘、不读时钟。
 * ======================================================== */

'use strict';

/* 数值取值门（全仓唯一实现）：`Number(x) || 默认` 会把「没给」与「给了 0」读成同一个数，
 *   而这里两者处置相反（没给 = 用默认上限；给了 0 = 明确要求不显示任何行）。 */
import { numOrNull } from './num-gate.js';

/**
 * 插件档案的六类实体（键名与插件 dossier-schema 的 `KINDS[].key` 同口径）。
 *
 * `plural` 是插件 `KINDS[].plural`：插件可能按 `rows.character`（state 形状）
 * 或 `characters`（导出形状）给档，两种都收 —— 只收一种会把「换了个导出形状」
 * 显示成「档案空了」。
 */
export const DOSSIER_MIRROR_KINDS = Object.freeze([
    Object.freeze({ key: 'character', label: '人物', plural: 'characters', icon: 'fa-user' }),
    Object.freeze({ key: 'location', label: '地点', plural: 'locations', icon: 'fa-location-dot' }),
    Object.freeze({ key: 'faction', label: '势力', plural: 'factions', icon: 'fa-flag' }),
    Object.freeze({ key: 'item', label: '物品', plural: 'items', icon: 'fa-box' }),
    Object.freeze({ key: 'event', label: '事件', plural: 'events', icon: 'fa-bolt' }),
    Object.freeze({ key: 'chronicle', label: '编年', plural: 'chronicles', icon: 'fa-book' })
]);

/** 本模块认识的最新档案规格（插件 dossier-schema 的 SPEC_VERSION = 2）。 */
export const DOSSIER_MIRROR_SPEC_VERSION = 2;

/**
 * 显示上限（**只影响显示，不影响计数**）：
 *   `rowsPerKind` 每类给几行、`cellsPerRow` 每行给几列、`cellChars` 单列截断字数。
 *   截断按整字截并加省略号，且**保留原列名**（「外貌：她总穿月白…」比「值被截了」有用）。
 */
export const DOSSIER_MIRROR_LIMITS = Object.freeze({
    rowsPerKind: 3,
    cellsPerRow: 4,
    cellChars: 80
});

function isObj(v) {
    return !!v && typeof v === 'object' && !Array.isArray(v);
}

/** 取上限：缺省/非数 → fallback；给了数 → 不低于 floor（0 是合法值，不当缺省）。 */
function limitOf(v, fallback, floor) {
    const n = numOrNull(v);
    if (n === null) return fallback;
    return n < floor ? floor : n;
}

function str(v) {
    return (typeof v === 'string') ? v.trim() : '';
}

function clip(text, max) {
    const s = str(text);
    if (!s) return '';
    if (!(max > 0) || s.length <= max) return s;
    return s.slice(0, max) + '…';
}

/**
 * 取某一类的行字典。
 *   收三种形状：`state.rows[kind]`（插件 state）、`state[kind]`、`state[plural]`；
 *   后两者可以是数组或 `{id: row}` 字典。
 * @returns {{rows: Array<object>, shape: string}|null} null = 这一类在档里根本没有这个键
 */
function bucketOf(state, kind) {
    if (isObj(state.rows) && isObj(state.rows[kind.key])) return { rows: Object.values(state.rows[kind.key]), shape: 'rows.' + kind.key };
    if (Array.isArray(state[kind.key])) return { rows: state[kind.key], shape: kind.key };
    if (isObj(state[kind.key])) return { rows: Object.values(state[kind.key]), shape: kind.key };
    if (Array.isArray(state[kind.plural])) return { rows: state[kind.plural], shape: kind.plural };
    if (isObj(state[kind.plural])) return { rows: Object.values(state[kind.plural]), shape: kind.plural };
    return null;
}

/**
 * 一行 → 可显示格。**跳过空值**（不补占位），身份列（name/title）优先。
 * 插件 row 形状是 `{ id, fields: {列键: 值} }`，也容忍直接摊平的 row。
 */
function cellsOf(row, limit) {
    if (!isObj(row)) return { id: '', cells: [] };
    const fields = isObj(row.fields) ? row.fields : row;
    const idRaw = str(fields.name) || str(row.name) || str(fields.title) || str(row.title) || str(row.id);
    const cells = [];
    const keys = Object.keys(fields);
    for (let i = 0; i < keys.length; i++) {
        const key = keys[i];
        if (key === 'name' || key === 'title' || key === 'id' || key === 'fields') continue;
        const v = fields[key];
        const text = (typeof v === 'string') ? v.trim() : (typeof v === 'number' && Number.isFinite(v) ? String(v) : '');
        if (!text) continue;
        cells.push(Object.freeze({ col: key, value: clip(text, limit.cellChars), truncated: text.length > limit.cellChars }));
        if (cells.length >= limit.cellsPerRow) break;
    }
    return { id: clip(idRaw, limit.cellChars), cells };
}

/**
 * 把插件推来的档案投影成手机可显示的形状。
 *
 * @param {object|string|null} payload 插件推来的档案（对象或 JSON 字符串）；null/undefined = 没收到
 * @param {{rowsPerKind?:number, cellsPerRow?:number, cellChars?:number}} [opts]
 */
export function dossierMirror(payload, opts) {
    const o = isObj(opts) ? opts : {};
    const limit = Object.freeze({
        rowsPerKind: limitOf(o.rowsPerKind, DOSSIER_MIRROR_LIMITS.rowsPerKind, 0),
        cellsPerRow: limitOf(o.cellsPerRow, DOSSIER_MIRROR_LIMITS.cellsPerRow, 0),
        cellChars: limitOf(o.cellChars, DOSSIER_MIRROR_LIMITS.cellChars, 1)
    });
    const empty = {
        present: false, ok: false, why: 'no-payload',
        specVersion: null, staleSpec: false,
        kinds: [], totalRows: 0, shownRows: 0, missingKinds: [],
        limits: limit, note: '插件还没把档案推过来（记忆 App 已接好口，等上游推）'
    };
    if (payload === null || payload === undefined || payload === '') return empty;

    let state = payload;
    if (typeof state === 'string') {
        try { state = JSON.parse(state); } catch (_e) { return Object.assign({}, empty, { why: 'bad-payload', note: '插件推来的档案不是合法 JSON（原样丢弃，不猜）' }); }
    }
    if (!isObj(state)) return Object.assign({}, empty, { why: 'bad-payload', note: '插件推来的档案不是对象（原样丢弃，不猜）' });

    const specVersion = numOrNull(state.specVersion);
    const staleSpec = specVersion !== null && specVersion < DOSSIER_MIRROR_SPEC_VERSION;

    const kinds = [];
    const missingKinds = [];
    let totalRows = 0;
    let shownRows = 0;
    for (let i = 0; i < DOSSIER_MIRROR_KINDS.length; i++) {
        const kind = DOSSIER_MIRROR_KINDS[i];
        const bucket = bucketOf(state, kind);
        if (!bucket) {
            missingKinds.push(kind.label);
            kinds.push(Object.freeze({
                key: kind.key, label: kind.label, icon: kind.icon,
                count: 0, shown: 0, missing: true, rows: []
            }));
            continue;
        }
        const rows = [];
        const take = Math.min(bucket.rows.length, limit.rowsPerKind);
        for (let j = 0; j < take; j++) {
            const c = cellsOf(bucket.rows[j], limit);
            rows.push(Object.freeze({ id: c.id, cells: c.cells }));
        }
        totalRows += bucket.rows.length;
        shownRows += rows.length;
        kinds.push(Object.freeze({
            key: kind.key, label: kind.label, icon: kind.icon,
            count: bucket.rows.length, shown: rows.length, missing: false, rows
        }));
    }

    const hasAnyBucket = kinds.some((k) => !k.missing);
    if (!hasAnyBucket) {
        return Object.assign({}, empty, {
            why: 'bad-payload',
            kinds,
            missingKinds,
            note: '插件推来的对象里六类一行都没有（不是「档案空」，是形状不对 —— 按没接上处理）'
        });
    }

    let note;
    if (staleSpec) note = '插件档案是旧规格 v' + specVersion + '（当前 v' + DOSSIER_MIRROR_SPEC_VERSION + '）：老档少列，显示出来的维度比插件现在记的少';
    else if (specVersion === null) note = '插件档案没带规格版本：按现有列显示，列可能不全';
    else if (missingKinds.length) note = '档案里缺这几类：' + missingKinds.join('、') + '（缺类是没记，不是记了 0 个）';
    else if (totalRows === 0) note = '六类都在，但一行还没填（插件刚建档）';
    else note = '六类齐，共 ' + totalRows + ' 行';

    return {
        present: true,
        ok: true,
        why: '',
        specVersion,
        staleSpec,
        kinds,
        totalRows,
        shownRows,
        missingKinds,
        limits: limit,
        note
    };
}

/**
 * 一行读数（诊断页/概览卡用）。**与 dossierMirror 的结论同源**，不另判一次。
 *   刻意把「没收到」「形状不对」「旧档」「缺类」分开说 —— 四者处置完全不同
 *   （等上游推 / 上游接错 / 让插件补列 / 让插件补记）。
 */
export function dossierMirrorLine(mirror) {
    const m = isObj(mirror) ? mirror : null;
    if (!m) return '插件档案：读数缺失';
    if (!m.present) return '插件档案：' + (m.why === 'bad-payload' ? '推来的形状不对（按没接上处理）' : '没收到（口已接好，等上游推）');
    const parts = [];
    for (let i = 0; i < (m.kinds || []).length; i++) {
        const k = m.kinds[i];
        if (k.missing) continue;
        parts.push(k.label + ' ' + k.count);
    }
    const tail = m.staleSpec ? ' · 旧规格 v' + m.specVersion : '';
    return '插件档案：' + parts.join(' · ') + '（共 ' + m.totalRows + ' 行）' + tail;
}
