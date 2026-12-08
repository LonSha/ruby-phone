/* ============================================================
 * apps/settings/security-history.js — R27-X7「安全体检历史 · 按天留点」纯内核
 * ------------------------------------------------------------
 * 计划 X7 第 3 句是「体检历史按天留点」。此前只交了「一次 render 一个当前分」，
 *   关掉页面分就没了 —— 用户看不出「这周比上周松了还是紧了」。
 *
 * 三条纪律（都是本仓反复治过的形态）：
 *   · **读不到不留点**：`score === null`（整页读不到）不许写成一个 0 分点，
 *     否则趋势线上会出现一条「今天突然归零」的假历史；
 *   · **同一天只留一个点**：同一天开两次设置不该让曲线多两个尖；
 *     第二次覆盖第一次（记的是当天最后一次真实读数）；
 *   · **不补造没观察到的日子**：空白天不插 0，也不做插值 —— 缺口就是缺口。
 *
 * 纯函数：不读 storage、不读时钟（`at` 由调用方给）、不碰 DOM。
 * ============================================================ */
'use strict';
/** 会话隔离键：安全状态（`device_runtime_v1`）随会话走，它的历史也必须随会话走。 */
export const SECURITY_HISTORY_KEY = 'security_history_v1';
/** 只留最近 14 天：趋势看的是「这半个月」，长尾只会撑存档。 */
export const SECURITY_HISTORY_DAYS = 14;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
/** 本地日期键（YYYY-MM-DD）。跨年跨月由 Date 自己算，不做字符串拼月。 */
export function securityDayKey(at) {
    const n = Number(at);
    if (!Number.isFinite(n)) return '';
    const d = new Date(n);
    if (Number.isNaN(d.getTime())) return '';
    const p2 = (v) => String(v).padStart(2, '0');
    return String(d.getFullYear()) + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate());
}
/** 一条点是否可用：日期键合法 + 分数是 0..100 的整数。 */
function sanitizePoint(raw) {
    if (!isObj(raw)) return null;
    const day = typeof raw.day === 'string' ? raw.day.trim() : '';
    if (!DAY_RE.test(day)) return null;
    const score = Number(raw.score);
    if (!Number.isFinite(score) || score < 0 || score > 100) return null;
    const tier = typeof raw.tier === 'string' && raw.tier ? raw.tier : '';
    return { day, score: Math.round(score), tier };
}
/**
 * 记一次体检：返回**新数组**（不改入参）。
 * @param {Array} previous 已有历史（脏数据逐条丢弃，不整份作废）
 * @param {{score:number|null, tier?:string}} sample 本次读数
 * @param {number} at 毫秒时间戳
 * @param {number} keep 保留天数
 */
export function recordSecurityCheck(previous, sample, at, keep = SECURITY_HISTORY_DAYS) {
    const rows = Array.isArray(previous) ? previous.map(sanitizePoint).filter(Boolean) : [];
    const limit = Number.isFinite(keep) && keep > 0 ? Math.floor(keep) : SECURITY_HISTORY_DAYS;
    const s = isObj(sample) ? sample : {};
    const score = Number(s.score);
    /* 读不到（null / NaN）就不留点 —— 不许写 0 分点顶替。 */
    if (s.score === null || s.score === undefined || !Number.isFinite(score)) {
        return rows.slice(-limit);
    }
    if (score < 0 || score > 100) return rows.slice(-limit);
    const day = securityDayKey(at);
    if (!day) return rows.slice(-limit);
    const point = { day, score: Math.round(score), tier: typeof s.tier === 'string' ? s.tier : '' };
    const out = rows.filter((r) => r.day !== day);
    out.push(point);
    out.sort((a, b) => a.day.localeCompare(b.day));
    return out.slice(-limit);
}
/**
 * 折出趋势读数。
 * @returns {{state:string, points:Array, days:number, best:object|null, worst:object|null, delta:number|null, line:string}}
 */
export function securityHistoryFace(rows) {
    const points = Array.isArray(rows) ? rows.map(sanitizePoint).filter(Boolean).sort((a, b) => a.day.localeCompare(b.day)) : [];
    if (points.length === 0) {
        return { state: 'empty', points: [], days: 0, best: null, worst: null, delta: null, line: '体检历史：还没有留过点（打开这一页会自动记下今天的分）' };
    }
    let best = points[0];
    let worst = points[0];
    for (const p of points) {
        if (p.score > best.score) best = p;
        if (p.score < worst.score) worst = p;
    }
    const first = points[0];
    const last = points[points.length - 1];
    const delta = points.length >= 2 ? last.score - first.score : null;
    const parts = ['体检历史 ' + String(points.length) + ' 天'];
    parts.push('最好 ' + String(best.score) + '（' + best.day + '）');
    parts.push('最差 ' + String(worst.score) + '（' + worst.day + '）');
    if (delta === null) parts.push('只有一天的点，还看不出趋势');
    else if (delta === 0) parts.push('与最早一天持平');
    else parts.push((delta > 0 ? '比最早一天高 ' : '比最早一天低 ') + String(Math.abs(delta)) + ' 分');
    return { state: 'ready', points, days: points.length, best, worst, delta, line: parts.join(' · ') };
}
export default { SECURITY_HISTORY_KEY, SECURITY_HISTORY_DAYS, securityDayKey, recordSecurityCheck, securityHistoryFace };
