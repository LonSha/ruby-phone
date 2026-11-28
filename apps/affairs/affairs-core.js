/* ========================================================
 * affairs-core.js — 事务台纯内核（判定与措辞的唯一真源）
 *
 * 【为什么要抽这一层】本层原来「长在类上」，于是三格只能用「起假宿主读 innerHTML」验，
 *   而这三格各自都藏着一次真实事故：
 *   ① 时钟读不到时，`dateKeyOf(0)` 返回空串 ⇒ `monthRows(list,'')` 只放出**到期日为空**
 *      的那几条 ⇒ 读数句写「（0 条在清单上）」，而清单上明明有六条。
 *      这不是少显示，是**读数句在说谎**：用户读到「没有」就不会再去找。
 *   ② 「判不了到没到期」与「没过期」在措辞上原本靠同一个 warn 通道，
 *      判不了的条目只要有一条没被点到名，界面上就与「没事」同形。
 *   ③ 「这个月还欠着的事」原来挂在 `if (!list.length) return ''` 之后 ——
 *      **一条进行中事务都没建的人，永远收不到缴费提醒**。两块是两层
 *      （一层是「进行到哪」，一层是「欠着什么」），不该互为前提。
 *
 * 【本层的纪律】
 *   · 不取时间：now 是参数；读不到就是 0，绝不拿墙钟顶替（顶替会让还有三天的条目立刻过期）。
 *   · 不碰宿主：无 document / window / storage / 定时器；读写全留在 App 里。
 *   · 措辞即判据：三态（读不出 / 判不了 / 正常）必须给三句不同的话，不许合流。
 * ======================================================== */
'use strict';
import { advanceErrands, dateKeyOf } from '../../config/errand-lifecycle.js';
import { monthRows } from '../../config/errand-store.js';
import { ERRAND_STATES } from '../../config/errand-terms.js';
import { affairSummaryLine } from '../../config/affair-state.js';

/** 单页 App 的兜底页签（与 tab-source 的 single 口径一致）。 */
export const AFF_PAGE_TAB = 'board';
/** 找不到这件事务时的读数句：说「读不出」，不说「没有」。 */
export const AFF_NO_AFFAIR_LINE = '没有这件事务（或形态读不出）';
/** 生成侧两块各自的标题：合成一块会让角色把「缴费」读成「筹备已推进」。 */
export const AFF_ACTIVE_HEAD = '【进行中的事务（手机事务台）】';
export const ERRAND_HEAD = '【这个月还欠着的事（手机事务台）】';
/** 三态（互斥）：ok 正常 / no-time 时钟读不到 / unreadable 存储读不出。 */
export const MONTH_STATE = Object.freeze({
    OK: 'ok',
    NO_TIME: 'no-time',
    UNREADABLE: 'unreadable',
});

/** 页签归一：认不出的一律回兜底页，不默默记住脏值。 */
export function normalizePageTab(tab) {
    const s = String(tab == null ? '' : tab).trim();
    return s || AFF_PAGE_TAB;
}

/** 存储读不出：如实报「读不出来」，**不得**冒充「这个月没事」（两件事处置相反）。 */
export function unreadableMonthFace() {
    return {
        rows: [],
        line: '读不出来（不等于这个月没事）',
        warn: '清单读不出来：这不等于「这个月没事」',
        state: MONTH_STATE.UNREADABLE,
        nowMs: 0,
        counts: { pending: 0, expired: 0, done: 0 },
    };
}

/** 计数三格（视图与读数句共用同一份计数，不各算一次）。 */
function countsOf(rows) {
    const out = { pending: 0, expired: 0, done: 0 };
    for (const e of rows) {
        if (!e) continue;
        if (e.state === ERRAND_STATES.pending) out.pending += 1;
        else if (e.state === ERRAND_STATES.expired) out.expired += 1;
        else if (e.state === ERRAND_STATES.done) out.done += 1;
    }
    return out;
}

/**
 * 本月清单读数（纯函数）。
 *
 * ★ 时钟读不到时**不按月过滤**：那时拿不到月键，按月过滤等于把整份清单藏起来，
 *   读数句里的条数就会是一个谎（实测：六条在清单上，界面写「0 条在清单上」）。
 *   此时放出整份清单（仍排除已豁免）并在 warn 里说清「这是整份清单，不是本月」。
 *
 * @returns {{ face: object, listToPersist: Array|null }} listToPersist 非 null 表示
 *   推进真改了状态、必须当场写回（返回 null 时调用方一次都不该写盘）。
 */
export function buildMonthFaceOf(raw, nowMs) {
    const ms = Number(nowMs);
    const hasTime = Number.isFinite(ms) && ms > 0;
    const adv = advanceErrands(raw, hasTime ? ms : 0);
    const rows = hasTime
        ? monthRows(adv.list, dateKeyOf(ms).slice(0, 7))
        : adv.list.filter((e) => e && e.state !== ERRAND_STATES.waived);
    const counts = countsOf(rows);
    const warns = [];
    if (!hasTime) {
        /* 时钟读不到时所有待办都进 skipped，再说一句「有 N 条判不了」只是同义重复。 */
        warns.push('时间读不出来：下面列的是整份清单（不是本月），到没到期判不了');
    } else if (adv.skipped.length) {
        warns.push('有 ' + adv.skipped.length + ' 条到期日读不出，判不了到没到期（'
            + adv.skipped.map((s) => s.id).join('、') + '）—— 这不等于它们没过期');
    }
    return {
        face: {
            rows: rows,
            line: hasTime
                ? ('待办 ' + counts.pending + ' · 过期 ' + counts.expired + ' · 已办 ' + counts.done)
                : ('时间读不出来，到没到期判不了（' + rows.length + ' 条在清单上）'),
            warn: warns.join(' '),
            state: hasTime ? MONTH_STATE.OK : MONTH_STATE.NO_TIME,
            nowMs: hasTime ? ms : 0,
            counts: counts,
        },
        listToPersist: adv.expired.length ? adv.list : null,
    };
}

/** 「这个月还欠着的事」块：只收待办，最多 5 条；没有就返回 ''（不产生空块）。 */
export function buildErrandPromptBlockOf(rows) {
    const src = Array.isArray(rows) ? rows : [];
    const pend = src.filter((e) => e && e.state === ERRAND_STATES.pending);
    if (!pend.length) return '';
    return ERRAND_HEAD + '\n'
        + pend.slice(0, 5).map((e) => '- ' + e.title + '（' + e.dueAt + '）').join('\n');
}

/**
 * 生成侧一致性块：进行中事务 + 欠着的事，**两块各自成段、各自有标题**。
 * ★ 两块互不为前提：没有进行中事务并不等于「什么都不欠」——
 *   实测这一支原本写成 `if (!list.length) return ''`，于是没建过事务的人永远收不到催缴。
 */
export function buildAffairPromptBlockOf(activeList, errandBlock) {
    const list = Array.isArray(activeList) ? activeList : [];
    const parts = [];
    if (list.length) {
        parts.push(AFF_ACTIVE_HEAD + '\n'
            + list.slice(0, 5).map((a) => '- ' + affairSummaryLine(a)).join('\n'));
    }
    const eb = String(errandBlock == null ? '' : errandBlock);
    if (eb) parts.push(eb);
    return parts.join('\n');
}

/** 一件事的读数句（没有就是「读不出」，不是「没有这件事」）。 */
export function affairLineOf(aff) {
    return aff ? affairSummaryLine(aff) : AFF_NO_AFFAIR_LINE;
}
