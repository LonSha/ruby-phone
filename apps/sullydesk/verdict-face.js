/* ========================================================
 * apps/sullydesk/verdict-face.js — [v3.59.0 · R27-O10] 审计三态给人看
 *
 * 前提第 7 次被改写：计划写「sullydesk 工单三态」，实测这 App 是**SullyOS 治理案头**
 *   （导出凭据审计 + 分组档位 + 台账），没有工单、没有流转。但「三态」在这里真有对象：
 *   `auditExport()` 返回的 level 就是三档（safe / contains-secret / unexpected-secret），
 *   而且后两档**处置相反** —— 一档「别外发」，一档「先查来源」。
 *
 * 这一片治四条「内核算好了、页面说半句或干脆说机器话」的缝：
 *   ① `esc(la.level)` 直接把 safe / contains-secret 端给用户（英文键名 + 中文句子混排），
 *      且两档含密钥的处置差别一个字都没说。
 *   ② 命中只印 `slice(0, 10)`，不说还有几处 —— 与 O8/O9 同病（全仓第 3 次，通病）。
 *   ③ 每处命中的 `why` 是 cred_name / sk_prefix / bearer / jwt / long_opaque 机器码。
 *   ④ 上一次审计「读不出来」「没审计过」是两种处境，旧版都压成 lastAudit=null → 同一种沉默。
 *   另加：贴错 JSON 时页面**毫无反应**（返回值被丢掉），这一条也在这里给话。
 *
 * 只读：不碰 storage、不碰 DOM、零时间零随机（台账的时间戳由 app 存，本件不读）。
 * ======================================================== */
'use strict';
import { toStr } from '../../config/text-face.js';
import { safeArr } from '../../config/array-face.js';
import { EG_SECRET_WHY } from './sullydesk-data.js';

/* ---------- ① 三档：名字、色调、以及「这一档该怎么办」 ---------- */
/* 关键差别必须写在文案里：contains-secret 是**预期内**（配置备份本该带密钥），
 *   unexpected-secret 是**预期外**（这个导出不该带）。两者处置相反，合并就是骗人。 */
const LEVEL_TEXT = Object.freeze({
    safe: '安全（可以分享）',
    'contains-secret': '含明文密钥（这份数据本该带）',
    'unexpected-secret': '含不该出现的明文密钥'
});
const LEVEL_TONE = Object.freeze({
    safe: 'ok',
    'contains-secret': 'warn',
    'unexpected-secret': 'bad'
});
const LEVEL_ADVICE = Object.freeze({
    safe: '字段名与值面特征都没命中 —— 这份导出可以直接发给别人。',
    'contains-secret': '这一档是「预期内」：配置备份本来就该带密钥 —— 处置是别外发，不是改数据。',
    'unexpected-secret': '这一档是「预期外」：这个导出本来不该带密钥 —— 处置是先查这份数据从哪来，别急着分享。'
});
export function levelOf(code) {
    const c = toStr(code);
    if (LEVEL_TEXT[c]) return { code: c, known: true, tone: LEVEL_TONE[c], text: LEVEL_TEXT[c], advice: LEVEL_ADVICE[c] };
    /* 认不出的档一律不许落到「安全」。 */
    return {
        code: c,
        known: false,
        tone: 'muted',
        text: c ? ('认不出的审计档：' + c) : '还没有审计结果',
        advice: '没有结果不等于安全 —— 贴一份 JSON 审一遍再说。'
    };
}

/* ---------- ② 命中列表：前 N 处 + 另有几处 ---------- */
export function hitsOf(result, limit) {
    const r = (result && typeof result === 'object') ? result : {};
    const all = safeArr(r.hits);
    const cap = (typeof limit === 'number' && limit > 0) ? Math.floor(limit) : 10;
    return { total: all.length, cap: cap, shown: all.slice(0, cap), hidden: Math.max(0, all.length - cap) };
}
export function hitsNoteOf(hits) {
    const h = (hits && typeof hits === 'object') ? hits : {};
    const hidden = Number(h.hidden) > 0 ? Number(h.hidden) : 0;
    if (hidden === 0) return '';
    /* 截断必须说出来，且要说清「没显示的也算命中」，否则用户会以为只有列出来的那几处。 */
    return '此处只列 ' + String(h.cap || 10) + ' 处，另有 ' + String(hidden) + ' 处没显示（没显示的也算命中）';
}

/* ---------- ③ 命中原因：五个机器码各有中文名 ---------- */
/* 键取内核常量（J7）：机器码由 sullydesk-data 的 EG_SECRET_WHY 给出，本面不另写一套。
 *   手写键一旦与内核返回值不同形，五种原因会一律走兜底「命中原因没取到」。 */
const WHY_TEXT = Object.freeze({
    [EG_SECRET_WHY.credName]: '字段名像凭据',
    [EG_SECRET_WHY.skPrefix]: 'sk- 开头的密钥',
    [EG_SECRET_WHY.bearer]: 'Bearer 令牌',
    [EG_SECRET_WHY.jwt]: 'JWT 三段式令牌',
    [EG_SECRET_WHY.longOpaque]: '32 位以上连续字符（长密钥兜底）'
});
export function whyTextOf(why) {
    const c = toStr(why);
    if (!c) return '命中原因没取到';
    if (WHY_TEXT[c]) return WHY_TEXT[c];
    return '认不出的命中原因：' + c;
}

/* ---------- ④ 上一次审计：读不出 / 没审计过 / 读到了 ---------- */
/* 入参是 app._readRaw 的返回（{ ok, why }）。三种处境**必须三句话**：
 *   no_api / read_threw = 读不出（不知道有没有），absent = 真的没审计过。 */
export function readStateOf(read, hasFresh) {
    const r = (read && typeof read === 'object') ? read : {};
    const why = toStr(r.why);
    /* 本会话刚审完、但存盘是异步的：回读还没看到 sd2_audit。
     *   这不是「没审计过」（结果就在下面），也不是「已读回」—— 单独一档，说清两件事。 */
    if (hasFresh === true && !(r.ok === true && why === 'present')) {
        return { state: 'session', text: '这一次刚审完，结果在下面；存储里还没回读到 sd2_audit（落盘可能还没确认）' };
    }
    if (r.ok === true && why === 'present') {
        return { state: 'present', text: '上一次的审计结果已从存储读回（sd2_audit）' };
    }
    if (r.ok === true && why === 'absent') {
        return { state: 'absent', text: '还没有审计过（存储里没有 sd2_audit —— 这不是「审计过了、结果是安全」）' };
    }
    if (why === 'present_bad') {
        /* 键在、值也在，但不是对象 —— 旧版会把这种情况也压成「没有审计结果」，
         *   与「真的没审计过」同一种沉默。 */
        return { state: 'unreadable', text: '存储里有 sd2_audit，但读出来的不是对象（脏值）—— 不把它当审计结果' };
    }
    if (why === 'no_api') {
        return { state: 'unreadable', text: '存储接口没挂上，读不出上一次的审计结果 —— 不是「没审计过」，是根本没读到' };
    }
    if (why === 'read_threw') {
        return { state: 'unreadable', text: '存储读取抛错，读不出上一次的审计结果 —— 不是「没审计过」，是读失败' };
    }
    return { state: 'unknown', text: '读数形态认不出（' + (r.ok === true ? 'ok' : 'not-ok') + '/' + (why || '空') + '）—— 这不是「没审计过」' };
}

/* ---------- 附：贴错 JSON 必须有话 ---------- */
export function jsonErrorTextOf() {
    return '贴进来的不是合法 JSON —— 这一次没有审计（不是「审过了、结果是安全」）';
}

/* ---------- 附：台账被挤掉的条数 ---------- */
export function ledgerNoteOf(dropped, max) {
    const d = Number(dropped);
    const m = Number(max);
    if (!(d > 0)) return '';
    return '台账只留最近 ' + (m > 0 ? String(m) : '?') + ' 条，更早有 ' + String(d) + ' 条被挤掉';
}