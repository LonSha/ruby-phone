/* ========================================================
 * config/wallet-report.js — [P4-8] 钱包玩家报表（纯判据）
 * --------------------------------------------------------
 * 【这一刀治的是什么（有真实实现现场）】
 *   `apps/wallet/wallet-data.js` 的 `projectWallet` 只投两块：账户余额、最近流水；
 *   `apps/wallet/wallet-app.js` 的 `summaryLine()` 是全仓唯一一句「总述」，内容是
 *   `账户 N 个 · 流水 M 笔` —— 数字都在，**可用户想知道的事一件都答不出**：
 *   这趟到底赚了多少、花了多少、净下来是正还是负、钱主要花在谁身上、
 *   哪天花得最狠、最大的一笔是什么。
 *   上游快照里每条流水本来就带 `delta`（带符号金额）与 `timestamp`，够算，只是没人算。
 *
 * 【本模块做什么（只做展示判据，不重算任何账）】
 *   把 `moneyLedger`（= `{ money, moneyLog }`）读成一份可渲染的报表：
 *     · 收支合计：收入 / 支出 / 净额，**并报「这些数是由几笔算出来的」**；
 *     · 按名目（对方 / 事由）聚合：每个名目各自收了多少、花了多少、几笔；
 *     · 按日聚合：只认有 `timestamp` 的笔，无时间的**单列成 `untimed` 桶**；
 *     · 最大单笔：按 |delta| 取，带时间（有时间才写）。
 *
 * 【纪律（与 P4-5/P4-6/P4-7 同一套）】
 *   · **缺失不填 0**：`delta` 判不了的笔**不并进收支**，单列 `unknownDelta` 计数；
 *     账户 `amount` 判不了的**不写成 0 元**，单列 `accountsNoAmount` 计数。
 *     把「没记」写成「0 元」是本文件最不能犯的错 —— 报表上「花了 0 元」和
 *     「这笔没记金额」是两句完全不同的话。
 *   · **不编时间**：没有 `timestamp` 的笔进 `untimed` 桶，**永不**排进日序列，
 *     也不拿 `floor` 冒充日期（楼层是剧情位置，不是日历）。
 *   · **不插值不补空桶**：中间没花钱的那天不补一个「0 元」的柱子。
 *   · **三态不同形**：`no-ledger`（这版快照没金钱账面）/ `bad-ledger`（有这面但形状坏）/
 *     `empty`（有这面、读得动，但一笔都没有）；三者句子互不相同。
 *   · **截断只影响显示**：`byName` / `byDay` 只留前 N 条，另报 `hidden` 计数，
 *     全量条数在 `byNameAll` / `byDayAll` 里，计数不因截断而变。
 *
 * 【形态】纯函数、零依赖（只借数值门与日键），不读 DOM、不写盘、不读时钟。
 * ======================================================== */

'use strict';

import { numOrNull } from './num-gate.js';
import { dayKeyOf } from './pure-time.js';

/** 显示上限（只影响显示，不影响计数）。 */
export const WALLET_REPORT_LIMITS = Object.freeze({
    rows: 8,
    nameChars: 12
});

function isObj(v) {
    return !!v && typeof v === 'object' && !Array.isArray(v);
}

function clip(v, max) {
    const s = String(v === null || v === undefined ? '' : v).replace(/\s+/g, ' ').trim();
    return s.length > max ? s.slice(0, max) + '…' : s;
}

/** 给了 0 抬到 floor（而不是回退默认）：0 条也是用户的明确选择。 */
function limitOf(v, fallback, floor) {
    const n = numOrNull(v);
    if (n === null) return fallback;
    const i = Math.floor(n);
    return i < floor ? floor : i;
}

/** 金额显示：判不了写「—」，不写 0。 */
function fmtMoney(v) {
    if (v === null || v === undefined) return '—';
    const n = Number(v);
    if (!Number.isFinite(n)) return '—';
    const r = Math.round(n * 100) / 100;
    return String(r);
}

/** 时间可读化：有 timestamp 用日键，否则只报楼层；两样都没有就是空串（不编）。 */
function stampOf(x) {
    const ts = numOrNull(x && x.timestamp);
    const fl = numOrNull(x && x.floor);
    const parts = [];
    if (ts !== null) {
        const k = dayKeyOf(ts);
        if (k) parts.push(k);
    }
    if (fl !== null) parts.push('第' + fl + '楼');
    return parts.join(' · ');
}

/** 聚合桶的「体量」：收支各取可判部分之和，用来排序（判不了的不参与）。 */
function volOf(b) {
    return (b.income === null ? 0 : b.income) + (b.expense === null ? 0 : b.expense);
}

function addTo(bucket, delta) {
    bucket.count++;
    if (delta === null) { bucket.unknown++; return; }
    if (delta > 0) bucket.income = (bucket.income === null ? 0 : bucket.income) + delta;
    else if (delta < 0) bucket.expense = (bucket.expense === null ? 0 : bucket.expense) + (-delta);
    // delta === 0：算「可判」但不动收支（0 元转账不是收入也不是支出）
}

/**
 * 玩家报表：把 `moneyLedger` 读成收支合计 + 按名目 + 按日 + 最大单笔。
 *
 * @param {object|null} ledger 快照上的 `moneyLedger`（= `{ money, moneyLog }`）
 * @param {{rows?:number, nameChars?:number}} [opts]
 * @returns {{
 *   state:'no-ledger'|'bad-ledger'|'empty'|'ready',
 *   reason:string,
 *   accounts:number, accountsNoAmount:number,
 *   txCount:number, droppedTx:number, counted:number, unknownDelta:number,
 *   income:number|null, expense:number|null, net:number|null,
 *   top:object|null,
 *   byName:Array, byNameAll:number,
 *   byDay:Array, byDayAll:number,
 *   untimed:object|null,
 *   hidden:{byName:number, byDay:number}
 * }}
 */
export function walletReport(ledger, opts = {}) {
    const o = isObj(opts) ? opts : {};
    const nameChars = limitOf(o.nameChars, WALLET_REPORT_LIMITS.nameChars, 1);
    const out = {
        state: 'no-ledger', reason: 'no-ledger',
        accounts: 0, accountsNoAmount: 0,
        txCount: 0, droppedTx: 0, counted: 0, unknownDelta: 0,
        income: null, expense: null, net: null,
        top: null,
        byName: [], byNameAll: 0,
        byDay: [], byDayAll: 0,
        untimed: null,
        hidden: { byName: 0, byDay: 0 }
    };
    // ① 没这面：快照根本没有 moneyLedger（旧版插件），与「空账」不同形
    if (!isObj(ledger)) return out;
    const money = isObj(ledger.money) ? ledger.money : null;
    const rawLog = ledger.moneyLog;
    const logIsArray = Array.isArray(rawLog);
    // ② 形状坏：给了 moneyLog 却不是数组（读不动 ≠ 没有）
    if (rawLog !== undefined && rawLog !== null && !logIsArray) {
        out.state = 'bad-ledger'; out.reason = 'bad-ledger'; return out;
    }
    // 两面都没有 ⇒ 这面在，但结构不可读
    if (!money && !logIsArray) {
        out.state = 'bad-ledger'; out.reason = 'bad-ledger'; return out;
    }

    // 账户：金额判不了的**不写成 0 元**，单列计数
    const accountKeys = money ? Object.keys(money) : [];
    out.accounts = accountKeys.length;
    let noAmount = 0;
    for (const k of accountKeys) {
        const a = isObj(money[k]) ? money[k] : {};
        if (numOrNull(a.amount) === null) noAmount++;
    }
    out.accountsNoAmount = noAmount;

    const log = logIsArray ? rawLog : [];
    out.txCount = log.length;
    const rows = log.filter((x) => isObj(x));
    out.droppedTx = out.txCount - rows.length;

    // ③ 有面、读得动，但一笔都没有 ⇒ empty（不是「花了 0 元」）
    if (!out.accounts && !rows.length) {
        out.state = 'empty'; out.reason = 'empty'; return out;
    }

    let income = null, expense = null, counted = 0, unknown = 0;
    let top = null;
    const nameMap = new Map();
    const dayMap = new Map();
    let untimed = null;

    for (const x of rows) {
        const d = numOrNull(x.delta);
        const nm = clip(x.name, nameChars) || clip(x.key, nameChars) || '（未具名）';
        let nb = nameMap.get(nm);
        if (!nb) { nb = { name: nm, income: null, expense: null, count: 0, unknown: 0 }; nameMap.set(nm, nb); }
        addTo(nb, d);

        if (d === null) { unknown++; }
        else {
            counted++;
            if (d > 0) income = (income === null ? 0 : income) + d;
            else if (d < 0) expense = (expense === null ? 0 : expense) + (-d);
            if (top === null || Math.abs(d) > Math.abs(top.delta)) {
                top = { name: nm, delta: d, time: stampOf(x) };
            }
        }

        // 日桶只认 timestamp；没有就进 untimed（楼层不当日期用）
        const ts = numOrNull(x.timestamp);
        const day = ts === null ? '' : (dayKeyOf(ts) || '');
        if (!day) {
            if (!untimed) untimed = { income: null, expense: null, count: 0, unknown: 0 };
            addTo(untimed, d);
        } else {
            let db = dayMap.get(day);
            if (!db) { db = { day, income: null, expense: null, count: 0, unknown: 0 }; dayMap.set(day, db); }
            addTo(db, d);
        }
    }

    out.counted = counted;
    out.unknownDelta = unknown;
    out.income = income;
    out.expense = expense;
    // 净额：一笔都判不了 ⇒ null（不是 0 元）；只判得了收入/支出之一时，另一侧按 0 参与减法。
    // 有一种边界：可判笔全是 0 元转账（收支两侧都没动）—— 那时净额**是** 0，因为每个 delta 都已知。
    out.net = (income === null && expense === null)
        ? (counted > 0 ? 0 : null)
        : (income === null ? 0 : income) - (expense === null ? 0 : expense);
    out.top = top;
    out.untimed = untimed;

    const rowsLimit = limitOf(o.rows, WALLET_REPORT_LIMITS.rows, 1);
    const nameArr = Array.from(nameMap.values())
        .sort((a, b) => volOf(b) - volOf(a) || a.name.localeCompare(b.name));
    out.byNameAll = nameArr.length;
    out.byName = nameArr.slice(0, rowsLimit);
    out.hidden.byName = Math.max(0, nameArr.length - rowsLimit);

    // 日序列按日键升序；截断取**最近** N 天（报表看近况），被截掉的报计数
    const dayArr = Array.from(dayMap.values()).sort((a, b) => a.day.localeCompare(b.day));
    out.byDayAll = dayArr.length;
    out.byDay = dayArr.length > rowsLimit ? dayArr.slice(dayArr.length - rowsLimit) : dayArr;
    out.hidden.byDay = Math.max(0, dayArr.length - rowsLimit);

    out.state = 'ready'; out.reason = 'ready';
    return out;
}

/**
 * 一行总述（供视图 / host 诊断）。三态各说各的话，不共用一句。
 * @param {object|null} ledger
 * @param {object} [opts]
 */
export function walletReportLine(ledger, opts = {}) {
    try {
        const r = walletReport(ledger, opts);
        if (r.state === 'no-ledger') return '报表：没有金钱账面（需插件较新版本）';
        if (r.state === 'bad-ledger') return '报表：账面形状不可读（money / moneyLog 均非可读结构）';
        if (r.state === 'empty') return '报表：这个会话还没有记过账';
        const parts = [];
        if (r.income !== null) parts.push('收入 ' + fmtMoney(r.income) + ' 元');
        if (r.expense !== null) parts.push('支出 ' + fmtMoney(r.expense) + ' 元');
        parts.push('净 ' + (r.net === null ? '不可判' : fmtMoney(r.net) + ' 元'));
        let s = '报表：' + parts.join(' · ');
        s += '（可判 ' + r.counted + ' 笔';
        if (r.unknownDelta) s += '，另有 ' + r.unknownDelta + ' 笔金额不可判';
        s += '）';
        if (r.accountsNoAmount) s += ' · ' + r.accountsNoAmount + ' 个账户金额未记';
        return s;
    } catch (_e) { return '报表失败（已降级）'; }
}
