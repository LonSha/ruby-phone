/* ========================================================
 * storage-checkup.js — [P4-15 · 数据体检] 本机键清单的体积体检（纯判据）
 * --------------------------------------------------------
 * 【修前实测（本仓真实处境）】
 *   `config/storage.js` 早就有 `enumerateKeys()`（会话层 / 全局层两层键清单，带 readable 与 why），
 *   也有两条**写入熔断**：`ARRAY_CEILING = 300`（顶层数组条数）与
 *   `BASE64_IMAGE_CEILING = 102400`（单值内联 data:image 的字符上限，超了拒写）。
 *   但实测没有任何一处回答这三个问题：
 *     · 本机现在一共有多少个键、各层各多少？
 *     · 哪个键最大（存档体积到底被谁吃掉）？
 *     · 熔断口那条规则**在已存在的存档里有没有被违反**（旧数据 / 绕过写入路径塞进来的）？
 *   `apps/diagdesk` 的体检单只体检**一份外部存档对象**（版本 / 六态 / 缺栏位 / 迁移计划），
 *   从不体检本机真实存储 —— 于是「存档很大但不知道谁大」这件事一直无解。
 *
 * 【本模块只做三件事】
 *   ① **分层计数**：会话层 / 全局层各多少键，可判大小几个、不可判几个；
 *   ② **最大键排行**：按字符数降序取前 `CHECKUP_LIMITS.top` 个；
 *   ③ **熔断违反**：值以 `data:image/` 开头且超过 `BASE64_IMAGE_CEILING` 的键逐条列出
 *      （阈值直接取 `PhoneStorage.BASE64_IMAGE_CEILING`，不抄第二份数字）。
 *
 * 【不做什么】
 *   · 不读存储：键清单与逐键大小全部由调用方给（`measureOf(key)`）；
 *   · 不写任何键、不裁剪、不迁移（体检单不改存档 —— 与 `diagdesk` 同一条边界）；
 *   · 不读时钟、不碰 DOM。
 *
 * 【三条口径纪律（每条都有判据钉住）】
 *   · **读不到 ≠ 没有数据**：键清单读不出是 `not-readable`（带 why），与「一个键都没有」分开；
 *   · **不可判的大小不填 0**：`measureOf` 抛错 / 返回 null 记进 `unsized`，
 *     总量因此标 `lowerBound: true`（「至少这么多」，不写「一共这么多」）；
 *   · **阈值只有一份**：熔断阈值取 `PhoneStorage.BASE64_IMAGE_CEILING`，本模块不写死数字。
 * ======================================================== */
'use strict';

import { PhoneStorage } from './storage.js';
import { numOrNull } from './num-gate.js';

export const CHECKUP_STATES = Object.freeze({
    NOT_READABLE: 'not-readable',
    EMPTY: 'empty',
    READY: 'ready'
});

export const CHECKUP_LIMITS = Object.freeze({ top: 5 });

const SCOPE_LABELS = Object.freeze({ chat: '会话', global: '全局' });

function strOf(v) {
    return String(v == null ? '' : v).trim();
}

function listOf(v) {
    return Array.isArray(v) ? v : [];
}

/** 字符数分档（只用于显示；判据内部一律用原始整数）。 */
function charsText(n) {
    const v = Number(n);
    if (!Number.isFinite(v) || v <= 0) return '0 字';
    if (v < 10000) return String(Math.round(v)) + ' 字';
    if (v < 1000000) return (Math.round(v / 1000) / 10) + ' K 字';
    return (Math.round(v / 100000) / 10) + ' M 字';
}

function emptyScope() {
    return { count: 0, sized: 0, unsized: 0, chars: 0 };
}

/**
 * 本机数据体检。
 * @param {object} input
 *   `{ keys: {chat:[], global:[]} | null, readable?: boolean, why?: string,
 *      measureOf?: (key, scope) => {chars:number|null, dataUrl?:boolean} | null }`
 * @returns {object} `{state, why, scope, total, biggest, overCeiling, hidden, ceilings, line}`
 */
export function storageCheckup(input = {}) {
    const src = (input && typeof input === 'object') ? input : {};
    const keysIn = (src.keys && typeof src.keys === 'object') ? src.keys : null;
    const readable = (src.readable === false) ? false : !!keysIn;
    const ceiling = numOrNull(PhoneStorage.BASE64_IMAGE_CEILING);
    const ceilings = { base64: (ceiling === null ? 0 : ceiling) };

    const board = {
        state: CHECKUP_STATES.NOT_READABLE,
        why: strOf(src.why),
        scope: { chat: emptyScope(), global: emptyScope() },
        total: { count: 0, sized: 0, unsized: 0, chars: 0, lowerBound: false },
        biggest: [],
        overCeiling: [],
        hidden: { biggest: 0 },
        ceilings: ceilings,
        line: ''
    };

    if (!readable) {
        board.line = storageCheckupLine(board);
        return board;
    }

    const measure = (typeof src.measureOf === 'function') ? src.measureOf : null;
    const all = [];

    for (const scope of ['chat', 'global']) {
        for (const rawKey of listOf(keysIn[scope])) {
            const key = strOf(rawKey);
            if (!key) continue;
            const slot = board.scope[scope];
            slot.count += 1;
            let size = null;
            let dataUrl = false;
            if (measure) {
                let m = null;
                try { m = measure(key, scope); } catch (_e) { m = null; }
                if (m && typeof m === 'object') {
                    size = numOrNull(m.chars);
                    dataUrl = m.dataUrl === true;
                }
            }
            if (size === null || size < 0) {
                slot.unsized += 1;
            } else {
                slot.sized += 1;
                slot.chars += size;
                all.push({ key: key, scope: scope, chars: size, dataUrl: dataUrl });
            }
        }
    }

    board.total.count = board.scope.chat.count + board.scope.global.count;
    board.total.sized = board.scope.chat.sized + board.scope.global.sized;
    board.total.unsized = board.scope.chat.unsized + board.scope.global.unsized;
    board.total.chars = board.scope.chat.chars + board.scope.global.chars;
    board.total.lowerBound = board.total.unsized > 0;

    if (board.total.count === 0) {
        board.state = CHECKUP_STATES.EMPTY;
        board.line = storageCheckupLine(board);
        return board;
    }
    board.state = CHECKUP_STATES.READY;

    const sorted = all.slice().sort((a, b) => (b.chars - a.chars) || (a.key < b.key ? -1 : (a.key > b.key ? 1 : 0)));
    const top = CHECKUP_LIMITS.top;
    board.biggest = sorted.slice(0, top).map((r) => ({
        key: r.key, scope: r.scope, scopeText: SCOPE_LABELS[r.scope] || r.scope, chars: r.chars
    }));
    board.hidden.biggest = Math.max(0, sorted.length - top);

    /* 熔断违反：内联图片超限（storage.js 的写入路径本该拒写，存在即说明是旧数据或旁路写入）。 */
    board.overCeiling = all
        .filter((r) => r.dataUrl === true && ceilings.base64 > 0 && r.chars > ceilings.base64)
        .sort((a, b) => (b.chars - a.chars) || (a.key < b.key ? -1 : (a.key > b.key ? 1 : 0)))
        .map((r) => ({
            key: r.key, scope: r.scope, scopeText: SCOPE_LABELS[r.scope] || r.scope,
            chars: r.chars, ceiling: ceilings.base64
        }));

    board.line = storageCheckupLine(board);
    return board;
}

/** 一行总述（视图挂段 `title` 上；文案本身即出口）。 */
export function storageCheckupLine(b) {
    if (!b || typeof b !== 'object') return '数据体检：读不出（没给体检单）';
    if (b.state === CHECKUP_STATES.NOT_READABLE) {
        const why = strOf(b.why);
        return '数据体检：键清单读不出（不是「没有数据」）' + (why ? '：' + why : '');
    }
    if (b.state === CHECKUP_STATES.EMPTY) return '数据体检：键清单读得到，一个键都没有';
    const t = (b.total && typeof b.total === 'object') ? b.total : {};
    const sc = (b.scope && typeof b.scope === 'object') ? b.scope : {};
    const chat = Number((sc.chat && sc.chat.count) || 0);
    const global = Number((sc.global && sc.global.count) || 0);
    const parts = [
        '共 ' + String(Number(t.count || 0)) + ' 个键（会话 ' + String(chat) + ' · 全局 ' + String(global) + '）',
        '可判 ' + charsText(t.chars) + (t.lowerBound ? '（至少，另有 ' + String(Number(t.unsized || 0)) + ' 个键大小不可判）' : '')
    ];
    const over = Array.isArray(b.overCeiling) ? b.overCeiling.length : 0;
    if (over) parts.push('内联图片超限 ' + String(over) + ' 个');
    return '数据体检：' + parts.join(' · ');
}

export default { storageCheckup, storageCheckupLine, CHECKUP_STATES, CHECKUP_LIMITS };
