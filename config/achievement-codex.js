/* ========================================================
 * achievement-codex.js — [P4-13 · 成就与图鉴] 图鉴面的纯判据内核
 * --------------------------------------------------------
 * 【修前实测（两个真缺陷，都在 `apps/achievement/`）】
 *   ① **遮蔽从来没生效过**：`achievement-view.js:_renderList` 写的是
 *      `const isHidden = a.hidden && !isUnlocked;` —— 而 `data/achievements.json` 的 666 条里
 *      **没有任何一条带 `hidden` 字段**；隐藏成就靠的是 `cat === '隐藏'`（167 条）。
 *      于是 `isHidden` 恒为 false ⇒ 167 条隐藏成就的名称与达成条件**全部原样暴露**，
 *      「？？？神秘成就」这个分支在真数据上是死代码。
 *   ② **图鉴面不存在**：全 App 只有一个「全卡总览达成率」（`getStats()` 给一项 percent），
 *      7 个分类各自完成了多少、隐藏类揭了几条、最近解锁了什么，一处都看不到。
 *      而 666 条按类分布极不均（功能 212 / 隐藏 167 / 剧情 91 / 养成 78 / 收集 53 / 纪事 41 / 称号 24），
 *      单一个百分比把「养成 3/78」和「称号 20/24」读成同一件事。
 *   ③ 附带：`_loadCatalog()` 是 async fetch，首屏可能在目录未到时渲染 ⇒ 屏上是「0 / 0 项 · 0%」，
 *      与「目录为空」分不开。本模块为此给第三种状态 `no-catalog`。
 *
 * 【本模块只做三件事】
 *   ① **遮蔽**：`achievementMask(row, unlocked)` —— 未解锁的隐藏类条目一律「？？？」，条件不公开；
 *   ② **分类图鉴**：每类 `total / unlocked / percent`（按类体量降序）+ 隐藏类单独给出「已揭几条」；
 *   ③ **归因**：目录没读到 / 目录空 / 解锁记录与目录对不上（孤儿）/ 解锁时间不可判，逐项计数。
 *
 * 【不做什么】
 *   · 不取数：目录与解锁记录都由调用方给（与 `config/action-center.js` 同一分工）；
 *   · 不解锁、不写存储、不读时钟：本模块是纯函数；
 *   · 不改写 `cat` / `hidden` 的真源：遮蔽依据只认**目录里真有的字段**（见 `isSecretRow`）。
 *
 * 【三条口径纪律（每条都有判据钉住）】
 *   · **0/0 不是 0%**：目录零条时 `percent` 给 `null`，屏上写「—」，绝不写「0%」
 *     （那会把「还没有目录」读成「一条都没解锁」）。
 *   · **对不上账的解锁不静默丢**：解锁记录里目录中不存在的 id 记 `orphanUnlocked`；
 *     目录内已解锁但时间不可判的记 `undatedUnlocked`（0 与 null 是两件事，`numOrNull` 判）。
 *   · **截断只影响显示**：分类与最近解锁都有上限，未列出的计数照报，`stats` 不受截断影响。
 * ======================================================== */
'use strict';

import { numOrNull } from './num-gate.js';

/** 遮蔽依据的分类名（真数据里 167 条走这一条，不是 `hidden` 字段）。 */
export const CODEX_SECRET_CAT = '隐藏';

/** 图鉴三态（`no-catalog` 与 `empty` 必须分开：前者等 fetch，后者是目录真的空）。 */
export const CODEX_STATES = Object.freeze({
    NO_CATALOG: 'no-catalog',
    EMPTY: 'empty',
    READY: 'ready'
});

export const CODEX_LIMITS = Object.freeze({ recent: 4, cats: 8, labelChars: 12 });

/** 遮蔽文案（未解锁的隐藏条目就显示这两句，一字不改）。 */
export const CODEX_MASK_TEXT = Object.freeze({
    name: '？？？神秘成就',
    intro: '未公开成就解锁条件，在旅途中探索触发'
});

function strOf(v) {
    return String(v == null ? '' : v).trim();
}

function clip(v, n) {
    const s = strOf(v).replace(/\s+/g, ' ');
    return s.length > n ? s.slice(0, n - 1) + '…' : s;
}

/** 遮蔽依据：**只认目录里真有的字段**（`cat === '隐藏'`，或显式 `hidden === true`）。 */
function isSecretRow(row) {
    if (!row || typeof row !== 'object') return false;
    if (strOf(row.cat) === CODEX_SECRET_CAT) return true;
    return row.hidden === true;
}

/**
 * 一条成就在图鉴里的显示形（遮蔽的唯一实现）。
 *   `unlocked` 由调用方判（本模块不重判「什么算解锁」）。
 *   已解锁的隐藏条目**照实显示**（它就是已经揭开的），未解锁的才遮蔽。
 */
export function achievementMask(row, unlocked) {
    const r = (row && typeof row === 'object') ? row : {};
    const name = strOf(r.name);
    const intro = strOf(r.intro);
    if (isSecretRow(r) && unlocked !== true) {
        return {
            masked: true,
            name: CODEX_MASK_TEXT.name,
            intro: CODEX_MASK_TEXT.intro,
            comment: '',
            cat: strOf(r.cat),
            id: strOf(r.id)
        };
    }
    return {
        masked: false,
        name: name,
        intro: intro,
        comment: strOf(r.comment),
        cat: strOf(r.cat),
        id: strOf(r.id)
    };
}

/** 解锁记录归一：Map / 数组（id 或 `{id, at}`）/ 普通对象 ⇒ `{ id: rawAt }`。 */
function unlockedOf(raw) {
    const out = Object.create(null);
    if (!raw) return out;
    if (typeof Map !== 'undefined' && raw instanceof Map) {
        for (const pair of raw.entries()) out[strOf(pair[0])] = pair[1];
        return out;
    }
    if (Array.isArray(raw)) {
        for (const it of raw) {
            if (typeof it === 'string') out[strOf(it)] = null;
            else if (it && typeof it === 'object') out[strOf(it.id)] = it.at;
        }
        return out;
    }
    if (typeof raw === 'object') {
        for (const k of Object.keys(raw)) out[strOf(k)] = raw[k];
    }
    return out;
}

/** 解锁时刻：`numOrNull` 判「没给」与「给了 0」；只有正有限数才算可判。 */
function atOf(v) {
    const t = numOrNull(v);
    return (t !== null && t > 0) ? t : null;
}

function emptyBoard(state) {
    return {
        state: state,
        stats: { total: 0, unlocked: 0, percent: null, orphanUnlocked: 0, undatedUnlocked: 0 },
        cats: [],
        recent: [],
        hidden: { cats: 0, recent: 0 },
        line: ''
    };
}

/**
 * 图鉴读数。
 * @param {object} input `{ catalog, unlocked }` —— 目录数组与解锁记录（Map/数组/对象）。
 * @returns {object} `{state, stats, cats, recent, hidden, line}`
 */
export function achievementCodex(input = {}) {
    const src = (input && typeof input === 'object') ? input : {};
    const rows = Array.isArray(src.catalog) ? src.catalog : null;
    const map = unlockedOf(src.unlocked);
    if (!rows) {
        const b = emptyBoard(CODEX_STATES.NO_CATALOG);
        b.line = achievementCodexLine(b);
        return b;
    }
    if (!rows.length) {
        const b = emptyBoard(CODEX_STATES.EMPTY);
        b.line = achievementCodexLine(b);
        return b;
    }

    const known = new Set();
    const byCat = new Map();
    let unlockedInCatalog = 0;
    let undatedUnlocked = 0;
    const unlockList = [];

    for (const row of rows) {
        if (!row || typeof row !== 'object') continue;
        const id = strOf(row.id);
        if (id) known.add(id);
        const cat = strOf(row.cat) || '未分类';
        let slot = byCat.get(cat);
        if (!slot) {
            slot = { cat: cat, total: 0, unlocked: 0, secret: isSecretRow(row), secretLocked: 0 };
            byCat.set(cat, slot);
        }
        slot.total += 1;
        const isUnlocked = id ? Object.prototype.hasOwnProperty.call(map, id) : false;
        if (isUnlocked) {
            slot.unlocked += 1;
            unlockedInCatalog += 1;
            const at = atOf(map[id]);
            if (at === null) undatedUnlocked += 1;
            else unlockList.push({ id: id, at: at, name: strOf(row.name), cat: cat });
        } else if (isSecretRow(row)) {
            slot.secretLocked += 1;
        }
    }

    /* 孤儿：解锁记录里有、目录里没有的 id（目录改版删条目后必然出现，不许静默丢）。 */
    let orphanUnlocked = 0;
    for (const k of Object.keys(map)) {
        if (k && !known.has(k)) orphanUnlocked += 1;
    }

    const catsAll = Array.from(byCat.values()).map((s) => ({
        cat: s.cat,
        total: s.total,
        unlocked: s.unlocked,
        percent: s.total > 0 ? Math.round((s.unlocked / s.total) * 100) : null,
        secret: s.secret === true,
        secretLocked: s.secretLocked
    }));
    catsAll.sort((a, b) => (b.total - a.total) || (a.cat < b.cat ? -1 : (a.cat > b.cat ? 1 : 0)));

    unlockList.sort((a, b) => (b.at - a.at) || (a.id < b.id ? -1 : (a.id > b.id ? 1 : 0)));

    const total = rows.length;
    const catsCap = CODEX_LIMITS.cats;
    const recentCap = CODEX_LIMITS.recent;

    const board = {
        state: CODEX_STATES.READY,
        stats: {
            total: total,
            unlocked: unlockedInCatalog,
            percent: total > 0 ? Math.round((unlockedInCatalog / total) * 100) : null,
            orphanUnlocked: orphanUnlocked,
            undatedUnlocked: undatedUnlocked
        },
        cats: catsAll.slice(0, catsCap).map((c) => ({
            cat: clip(c.cat, CODEX_LIMITS.labelChars),
            total: c.total,
            unlocked: c.unlocked,
            percent: c.percent,
            secret: c.secret,
            secretLocked: c.secretLocked
        })),
        recent: unlockList.slice(0, recentCap).map((r) => ({
            id: r.id,
            name: clip(r.name, CODEX_LIMITS.labelChars),
            cat: r.cat,
            at: r.at
        })),
        hidden: {
            cats: Math.max(0, catsAll.length - catsCap),
            recent: Math.max(0, unlockList.length - recentCap)
        },
        line: ''
    };
    board.line = achievementCodexLine(board);
    return board;
}

/** 一行总述（视图把它挂图鉴段的 `title` 上；文案本身就是出口）。 */
export function achievementCodexLine(b) {
    if (!b || typeof b !== 'object') return '图鉴：读不出（没给图鉴）';
    if (b.state === CODEX_STATES.NO_CATALOG) return '图鉴：成就目录还没读到（不是「一条成就都没有」）';
    if (b.state === CODEX_STATES.EMPTY) return '图鉴：目录读到了，但一条成就都没有';
    const s = (b.stats && typeof b.stats === 'object') ? b.stats : {};
    const total = Number(s.total || 0);
    const unlocked = Number(s.unlocked || 0);
    const pct = (s.percent === null || s.percent === undefined) ? '—' : (String(s.percent) + '%');
    const secret = (Array.isArray(b.cats) ? b.cats : []).find((c) => c && c.secret === true);
    const parts = ['已解锁 ' + String(unlocked) + ' / ' + String(total) + '（' + pct + '）'];
    if (secret) {
        parts.push('隐藏已揭 ' + String(secret.unlocked) + ' / ' + String(secret.total));
    }
    if (s.orphanUnlocked) parts.push('另有 ' + String(s.orphanUnlocked) + ' 条解锁记录不在目录里');
    if (s.undatedUnlocked) parts.push(String(s.undatedUnlocked) + ' 条解锁时间不可判');
    if (b.hidden && b.hidden.cats) parts.push('另 ' + String(b.hidden.cats) + ' 类未列出');
    return '图鉴：' + parts.join(' · ');
}

export default {
    achievementCodex, achievementCodexLine, achievementMask,
    CODEX_STATES, CODEX_LIMITS, CODEX_MASK_TEXT, CODEX_SECRET_CAT
};
