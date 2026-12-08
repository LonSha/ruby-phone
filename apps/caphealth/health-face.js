/* ========================================================
 * caphealth/health-face.js — [v3.59.0 · R27-O8] 健康三个数，以及「还有几项没说出来」
 *
 * 缝在两处（都是「有数没给人看」）：
 *   ① 内核 capHealthSummary 已经把 counts（ok/partial/unavailable/unverified）
 *      算出来了，页面只印了 summary.line 一行字。用户问「几项要动手」「几项没测过」
 *      得自己从六个徽章里数。本面把三个数单独拎出来 —— 这就是计划里说的「三指标」，
 *      它的真身不是三个新发明，是三个**已经算好、此前没摆出来**的数。
 *   ② 自检会攒出二十几条问题，视图只印 `probs.slice(0, 3)` —— **且不说还有几条没印**。
 *      三行红字安静地躺在那儿，用户以为就三项。本面把「共 N 项、此处只列 3 项」写出来。
 *
 * 另有两条自曝：
 *   ③ summary.counts 与本面数 rows 得到的计数不一致 → 明说「两处计数不一致」，
 *      不挑一个当真（挑错了就是替内核撒谎）。
 *   ④ 六个能力里少了谁 → 点名报到册缺口，不许把「缺一行」显示成「那一项正常」。
 *
 * 只读：不取数、不判态、不写存储、不碰 DOM。
 * ======================================================== */
'use strict';
import {
    CAPABILITY_IDS, CAP_STATE_KEYS, CAP_STATES, CAP_STATE_TEXT, emptyCapCounts
} from '../../config/capability-health.js';

export { CAPABILITY_IDS, CAP_STATE_KEYS };

/* 从 rows 自己数一遍（不信任 summary.counts —— 那正是要被核对的对象）。 */
export function countsOf(rows) {
    const c = emptyCapCounts();
    const list = Array.isArray(rows) ? rows : [];
    for (const r of list) {
        const st = r && r.state;
        if (st && Object.prototype.hasOwnProperty.call(c, st)) c[st] += 1;
    }
    return c;
}

/* 两处计数逐态比对。返回 disagree=false 才叫一致；
 * 任一侧读不到（summary 没有 counts）就报 unknown，不当成「一致」。 */
export function countsCheck(rows, summary) {
    const mine = countsOf(rows);
    const theirs = (summary && typeof summary === 'object' && summary.counts && typeof summary.counts === 'object')
        ? summary.counts : null;
    if (!theirs) return { known: false, mine: mine, theirs: null, disagreements: [] };
    const bad = [];
    for (const k of CAP_STATE_KEYS) {
        if (Number(theirs[k]) !== mine[k]) bad.push({ key: k, mine: mine[k], theirs: Number(theirs[k]) });
    }
    return { known: true, mine: mine, theirs: theirs, disagreements: bad };
}

/* 三指标。三个数的口径写死在这里，页面不再各自解释：
 *   · 能用：ok 项数 / 六项 —— 「现在就能直接用的有几项」
 *   · 要动手：partial + unavailable —— 这两态才需要人去处置（未验证不需要动手）
 *   · 没测过：unverified —— 单独一列，不许并进「不可用」 */
export function indicatorsOf(rows, summary) {
    const chk = countsCheck(rows, summary);
    const c = chk.known ? chk.theirs : chk.mine;
    const total = CAPABILITY_IDS.length;
    const need = Number(c.partial || 0) + Number(c.unavailable || 0);
    let tone = 'ok';
    if (Number(c.unavailable || 0) > 0) tone = 'bad';
    else if (Number(c.partial || 0) > 0) tone = 'warn';
    return [
        {
            key: 'usable', label: '现在能用', value: Number(c.ok || 0), total: total, tone: tone,
            text: String(c.ok || 0) + '/' + String(total)
        },
        {
            key: 'act', label: '要动手', value: need, total: total,
            tone: need > 0 ? (Number(c.unavailable || 0) > 0 ? 'bad' : 'warn') : 'ok',
            text: String(need) + ' 项（部分 ' + String(c.partial || 0) + ' + 不可用 ' + String(c.unavailable || 0) + '）'
        },
        {
            key: 'untested', label: '没测过', value: Number(c.unverified || 0), total: total,
            /* 没测过单独一色：它**不是坏**，也不是好 —— 用中性色，避免读成「有问题」。 */
            tone: 'muted',
            text: String(c.unverified || 0) + ' 项（不等于坏）'
        }
    ];
}

/* 一句话读数（页头用）。空 rows 与全可用必须分开说。 */
export function healthLineOf(rows, summary) {
    const list = Array.isArray(rows) ? rows : [];
    if (!list.length) return '能力读数还没取到（这不是「全部不可用」）';
    const chk = countsCheck(list, summary);
    if (!chk.known) return '六项读数在场，但汇总计数读不到（本面自己数：' + compact(chk.mine) + '）';
    const r = compact(chk.theirs);
    if (chk.disagreements.length) return '两处计数不一致：本面数出 ' + compact(chk.mine) + '，内核给 ' + r;
    return '六项：' + r;
}

/* 一句话里的短名：内核 CAP_STATE_TEXT 是**整句解释**（「未验证：没测过，不等于坏 —— 跑一次…」），
 * 塞进一行读数会读不动。这里只用四态的名字，不写第二份解释 —— 解释仍然只有内核那一份。 */
const STATE_SHORT = Object.freeze({ ok: '可用', partial: '部分可用', unavailable: '不可用', unverified: '未验证' });

function compact(c) {
    const parts = [];
    for (const k of CAP_STATE_KEYS) {
        const n = Number(c[k] || 0);
        if (n > 0) parts.push((STATE_SHORT[k] || k) + ' ' + String(n));
    }
    return parts.length ? parts.join(' · ') : '四项全 0';
}

/* 到册缺口：六个能力里 rows 没给出的那几个。 */
export function missingIdsOf(rows) {
    const seen = {};
    for (const r of (Array.isArray(rows) ? rows : [])) {
        const id = r && r.id;
        if (id) seen[id] = true;
    }
    return CAPABILITY_IDS.filter(function (id) { return !seen[id]; });
}

/* 自检问题：全量 + 显示前几条 + **还有几条没显示**。
 * 视图此前用 slice(0,3) 直接印，等于把「共 20 项」缩写成「3 项」而不加一个字。 */
export function problemsOf(selfCheck, limit) {
    const sc = (selfCheck && typeof selfCheck === 'object') ? selfCheck : {};
    const all = Array.isArray(sc.problems) ? sc.problems.map(String) : [];
    const cap = (typeof limit === 'number' && limit > 0) ? Math.floor(limit) : 3;
    return {
        rows: all,
        shown: all.slice(0, cap),
        hidden: Math.max(0, all.length - cap),
        total: all.length,
        bad: all.length > 0,
        limit: cap,
        /* 自检没跑过（连 states 都没有）与「跑了但零问题」也要分开。 */
        ran: typeof sc.states === 'number' || typeof sc.capabilities === 'number'
    };
}

/* 页级面态：四档，且「读数没到」不许说成「全坏」。
 * 键先立成常量：FACE_STATE_TEXT 的键必须取这里的值 —— J7 门禁钉的就是
 * 「表键手写标识符形 ⇒ 与状态值不同形 ⇒ 查不到、静默走兜底」这一族缺陷。 */
export const CAP_FACE_STATES = Object.freeze({
    FACE_MISSING: 'face_missing',
    NO_READINGS: 'no_readings',
    DEGRADED: 'degraded',
    PARTIAL: 'partial',
    UNTESTED_ONLY: 'untested_only',
    OK: 'ok'
});
export function faceStateOf(rows, readable) {
    const list = Array.isArray(rows) ? rows : [];
    if (readable === false) return CAP_FACE_STATES.FACE_MISSING;
    if (!list.length) return CAP_FACE_STATES.NO_READINGS;
    const c = countsOf(list);
    if (c.unavailable > 0) return CAP_FACE_STATES.DEGRADED;
    if (c.partial > 0) return CAP_FACE_STATES.PARTIAL;
    if (c.unverified === list.length) return CAP_FACE_STATES.UNTESTED_ONLY;
    return CAP_FACE_STATES.OK;
}
export const FACE_STATE_TEXT = Object.freeze({
    [CAP_FACE_STATES.FACE_MISSING]: '取数口不在位（咽喉未就绪）—— 这不是「全部不可用」',
    [CAP_FACE_STATES.NO_READINGS]: '读数还没取到 —— 这不是「全部不可用」',
    [CAP_FACE_STATES.DEGRADED]: '有不可用的项：先看要动手那一列',
    [CAP_FACE_STATES.PARTIAL]: '有部分可用的项：能用一半，另一半看替代操作',
    [CAP_FACE_STATES.UNTESTED_ONLY]: '六项全是没测过：跑一次才知道（没测过不等于坏）',
    [CAP_FACE_STATES.OK]: '六项都能直接用'
});

export function faceOf(rows, readable) {
    const st = faceStateOf(rows, readable);
    const tone = (st === 'degraded') ? 'bad' : (st === 'partial' ? 'warn' : (st === 'ok' ? 'ok' : 'muted'));
    return { state: st, label: FACE_STATE_TEXT[st], tone: tone };
}

/* 状态文字的唯一兜底（内核给了就用内核的，别在本面另写一套文案）。 */
export function stateTextOf(state) {
    return CAP_STATE_TEXT[state] || CAP_STATE_TEXT[CAP_STATES.UNVERIFIED] || '';
}