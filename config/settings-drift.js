/* ========================================================
 * settings-drift.js — [P4-14 · 设置信息架构] 「我改过哪几项」与其覆盖面（纯判据）
 * --------------------------------------------------------
 * 【修前实测（本仓真实处境）】
 *   `apps/settings` 的信息架构已经做过一轮（v4.157.0 · R25-O5 的 `settings-ia-panel`：
 *   组目录 / 跨 tab 搜索可见 / 统一恢复默认）。实测缺口只剩一处，而且是最容易被
 *   **假绿**的一处：
 *     · 「改过哪几项」的清单**只在点「恢复默认」时才出现**（`iaResetPlan` 的差异预览），
 *       用户不点那颗按钮就永远不知道自己的设置偏了多少；
 *     · 更要紧的是它能对账的只有 `IA_RESET_ENTRIES` 这 **10 项**（有默认值可比的项），
 *       而设置页真实有几百项（`buildIaIndex().total`）—— 面板从不说明这一点，
 *       于是「都是默认值」这句话会被读成「我什么都没改过」，实际是「剩下几百项没登记、看不见」。
 *
 * 【本模块只做三件事】
 *   ① **常驻清单**：把 `iaResetPlan(entries, read, all)` 的差异预览从「点按钮才出」
 *      变成「一进设置就摆出来」（`drifted` / `clean` / `unknown` / `no-entries` 四态）；
 *   ② **覆盖面归因**：`coverage{tracked, total, percent, untracked}` —— 登记了几项、
 *      设置页总共几项、还剩几百项没有默认值可对账；
 *   ③ **不重算**：差异判定一律走 `settings-ia.js#iaResetPlan`（同一份实现），
 *      本模块不写第二个 `sameValue`。
 *
 * 【不做什么】
 *   · 不读 storage：`read` 由调用方给（与 `iaResetPlan` 同一契约，抛错即该项判「读不到」）；
 *   · 不写任何键、不改默认值、不读时钟；不碰 DOM。
 *
 * 【三条口径纪律（每条都有判据钉住）】
 *   · **读不到 ≠ 没改过**：一项都读不成是 `unknown`，绝不塌成 `clean`。
 *   · **没登记 ≠ 没改过**：`untracked` 必须出现在总述里（「另有 N 项未登记，是否改过看不到」）。
 *   · **0/0 不是 0%**：设置页总项数未知（0 / 非数）时 `percent` 给 `null`，不写「0%」。
 * ======================================================== */
'use strict';

import { iaResetPlan, IA_RESET_ENTRIES } from './settings-ia.js';
import { numOrNull } from './num-gate.js';

export const DRIFT_STATES = Object.freeze({
    NO_ENTRIES: 'no-entries',
    UNKNOWN: 'unknown',
    CLEAN: 'clean',
    DRIFTED: 'drifted'
});

export const DRIFT_LIMITS = Object.freeze({ rows: 6, labelChars: 16 });

function strOf(v) {
    return String(v == null ? '' : v).trim();
}

function clip(v, n) {
    const s = strOf(v).replace(/\s+/g, ' ');
    return s.length > n ? s.slice(0, n - 1) + '…' : s;
}

/**
 * 改动清单读数。
 * @param {object} input `{ entries?, read, indexTotal? }`
 *   entries   登记项（缺省用 `IA_RESET_ENTRIES`）
 *   read      `(storageKey) => any`，抛错即该项读不到
 *   indexTotal 设置页真实项数（`buildIaIndex().total`；不知道就传 0 / 不传）
 * @returns {object} `{state, changed, unreadable, coverage, hidden, line}`
 */
export function settingsDrift(input = {}) {
    const src = (input && typeof input === 'object') ? input : {};
    const entries = Array.isArray(src.entries) ? src.entries : IA_RESET_ENTRIES;
    const tracked = entries.length;

    const rawTotal = numOrNull(src.indexTotal);
    const total = (rawTotal !== null && rawTotal > 0) ? Math.round(rawTotal) : 0;
    const untracked = total > tracked ? (total - tracked) : 0;
    const coverage = {
        tracked: tracked,
        total: total,
        percent: total > 0 ? Math.round((tracked / total) * 100) : null,
        untracked: untracked
    };

    const plan = iaResetPlan(entries, (typeof src.read === 'function') ? src.read : function () { throw new Error('no-reader'); }, { kind: 'all' });
    const changedAll = Array.isArray(plan.changed) ? plan.changed : [];
    const skipped = Array.isArray(plan.skipped) ? plan.skipped : [];

    let state;
    if (tracked === 0) state = DRIFT_STATES.NO_ENTRIES;
    else if (skipped.length >= tracked) state = DRIFT_STATES.UNKNOWN;
    else if (changedAll.length === 0) state = DRIFT_STATES.CLEAN;
    else state = DRIFT_STATES.DRIFTED;

    const rows = changedAll.slice(0, DRIFT_LIMITS.rows).map((i) => ({
        id: strOf(i.id),
        label: clip(i.label, DRIFT_LIMITS.labelChars),
        group: strOf(i.group),
        from: (i.fromSet === true) ? i.from : null,
        to: i.to,
        fromSet: i.fromSet === true
    }));

    const board = {
        state: state,
        changed: rows,
        changedTotal: changedAll.length,
        unreadable: skipped.length,
        coverage: coverage,
        hidden: Math.max(0, changedAll.length - DRIFT_LIMITS.rows),
        line: ''
    };
    board.line = settingsDriftLine(board);
    return board;
}

/** 一行总述（视图把它挂清单段的 `title` 上；文案本身即出口）。 */
export function settingsDriftLine(b) {
    if (!b || typeof b !== 'object') return '改动清单：读不出（没给清单）';
    const c = (b.coverage && typeof b.coverage === 'object') ? b.coverage : { tracked: 0, total: 0, percent: null, untracked: 0 };
    const tracked = Number(c.tracked || 0);
    const tail = c.untracked ? ('；另有 ' + String(c.untracked) + ' 项未登记，是否改过看不到') : '';
    if (b.state === DRIFT_STATES.NO_ENTRIES) return '改动清单：没有可对账的项（登记表为空）';
    if (b.state === DRIFT_STATES.UNKNOWN) return '改动清单：' + String(tracked) + ' 项登记项一项都读不到（不是「都没改过」）' + tail;
    const unread = Number(b.unreadable || 0);
    const unreadTail = unread ? ('（另有 ' + String(unread) + ' 项读不到）') : '';
    if (b.state === DRIFT_STATES.CLEAN) {
        return '改动清单：已登记 ' + String(tracked) + ' 项都是默认值' + unreadTail + tail;
    }
    const n = Number(b.changedTotal || 0);
    const more = b.hidden ? ('，另 ' + String(b.hidden) + ' 项未列出') : '';
    return '改动清单：' + String(tracked) + ' 项登记项里有 ' + String(n) + ' 项改过' + more + unreadTail + tail;
}

export default { settingsDrift, settingsDriftLine, DRIFT_STATES, DRIFT_LIMITS };
