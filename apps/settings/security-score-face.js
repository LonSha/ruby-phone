/* ============================================================
 * apps/settings/security-score-face.js — R27-X7「安全体检 · 整体评分」纯面（只读）
 * ------------------------------------------------------------
 * 计划 X7：安全页是四项清单，没有「整体有多安全」的单一读数。本片把 securityFace().items
 *   折成 0~100 分 + 三档（安全 / 有隐患 / 危险）+ 扣分项点名。
 *
 * 关键纪律（本仓治过多次）：
 *   · **读不到 ≠ 0 分**：全项 on=null 时给 state=unknown / score=null，绝不渲染成「0/100 危险」；
 *   · 只对 on===false 的真实「关着」扣分；on===null（读不到）不计入评分，只标注「N 项读不到」；
 *   · 扣分项必须点名是哪一项、扣了几分（用户才知道去开哪一项）。
 * ============================================================ */
'use strict';

/* 风险档 → 扣分权重（关掉这一项扣多少分）。 */
const WEIGHT = Object.freeze({ '高': 30, '中': 14, '低': 6 });

const TIER_OK = '安全';
const TIER_WARN = '有隐患';
const TIER_BAD = '危险';

/**
 * 由 securityFace().items 折出整体评分（纯函数，只读）。
 * @param {Array} items securityFace 的行数组（每行含 {key,label,on,risk}）
 * @returns {{state:string, score:number|null, tier:string, deductions:Array, line:string}}
 */
export function securityScoreFace(items) {
    const list = Array.isArray(items) ? items : [];
    const known = list.filter((i) => i && (i.on === true || i.on === false));
    if (known.length === 0) {
        return {
            state: 'unknown', score: null, tier: '读不到', deductions: [],
            line: '整体评分：读不到（没有任何一项能读到安全状态 —— 读不到 ≠ 0 分）'
        };
    }
    const off = known.filter((i) => i.on === false);
    const deductions = off.map((i) => ({ key: i.key, label: i.label, risk: i.risk, points: WEIGHT[i.risk] || 0 }));
    const penalty = deductions.reduce((s, d) => s + d.points, 0);
    const score = Math.max(0, Math.min(100, 100 - penalty));
    const tier = score >= 80 ? TIER_OK : (score >= 50 ? TIER_WARN : TIER_BAD);
    const unknownCount = list.length - known.length;
    const parts = ['整体安全 ' + String(score) + ' / 100 · ' + tier];
    if (deductions.length) {
        parts.push('扣分 ' + deductions.map((d) => d.label + '(-' + String(d.points) + ')').join('、'));
    }
    if (unknownCount) parts.push(String(unknownCount) + ' 项读不到（未计入评分）');
    return { state: 'scored', score, tier, deductions, line: parts.join(' · ') };
}

/** 自检：读不到≠0分 / 全开 100 安全 / 关高风险降分点名 / 三档各自可出现。 */
export function securityScoreSelfCheck() {
    const problems = [];
    const unk = securityScoreFace([{ key: 'a', label: 'A', risk: '高', on: null }]);
    if (unk.state !== 'unknown' || unk.score !== null) problems.push('全读不到必须 unknown 且 score=null（不得当 0 分）');
    if (/0 \/ 100/.test(unk.line)) problems.push('读不到不得渲染成 0 / 100');
    const allOn = securityScoreFace([{ key: 'a', label: 'A', risk: '高', on: true }, { key: 'b', label: 'B', risk: '中', on: true }]);
    if (allOn.score !== 100 || allOn.tier !== TIER_OK) problems.push('全开必须 100 分 / 安全');
    const offHigh = securityScoreFace([{ key: 'a', label: '锁屏密码', risk: '高', on: false }, { key: 'b', label: 'B', risk: '中', on: true }]);
    if (!(offHigh.score < 100)) problems.push('关掉高风险必须降分');
    if (!offHigh.deductions.some((d) => d.label === '锁屏密码')) problems.push('扣分项必须点名被关的那项');
    /* 三档各自可出现：100→安全；一项高关(70)→有隐患；两项高关(40)→危险。 */
    const tiers = new Set([
        securityScoreFace([{ key: 'a', label: 'A', risk: '低', on: true }]).tier,
        securityScoreFace([{ key: 'a', label: 'A', risk: '高', on: false }]).tier,
        securityScoreFace([{ key: 'a', label: 'A', risk: '高', on: false }, { key: 'b', label: 'B', risk: '高', on: false }]).tier
    ]);
    if (tiers.size !== 3) problems.push('三档（安全/有隐患/危险）必须各自可出现');
    return { problems };
}

export default { securityScoreFace, securityScoreSelfCheck };