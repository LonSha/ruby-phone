/* ============================================================
 * case-face.js — 案卷面（R27-O2 的「引擎 → 已注册 App」接线）
 * ------------------------------------------------------------
 * 病灶（本轮实测）：`apps/investigation/` 5 件 321 行引擎全在，交互 0、render 0、没有 `*View`。
 *   物证链、矛盾裁决、跨设备取证这三件事只写进提示词，玩家在界面上一条也看不到。
 *
 * 落点（按用户「并进去」）：不新开 App，接进已注册的 `archive`（档案 → 案卷页签）。
 *
 * 本文件只做三件事，**不复制内核任何判定**：
 *   ① 折参（证据链 state / 取证 state 原样交给内核）；
 *   ② 调内核拿真读数：`detectEvidenceContradictions` / `reconstructForensicTimeline` /
 *      `resolveInvestigationDirectives`（这三条是矛盾的唯一实现，本文件不重算）；
 *   ③ 排成行 + 三态。
 *
 * 三态纪律：
 *   · `state:'unknown'` —— 宿主一份状态都没给（**不是「没有案件」**）；
 *   · `state:'empty'`   —— 状态给了，但里面一条物证/一条日志都没有（空 ≠ 没矛盾）；
 *   · `state:'ok'`      —— 有内容。三者输出必须不同形。
 * ============================================================ */
'use strict';
import { EVIDENCE_SOURCE, detectEvidenceContradictions, resolveInvestigationDirectives } from '../investigation/cross-app-evidence-chain-matrix.js';
import { reconstructForensicTimeline, generateForensicDirectives } from '../investigation/cross-device-forensic-timeline-reconstructor.js';
import { numOrNull } from '../../config/num-gate.js';

const SOURCE_LABEL = Object.freeze({
    [EVIDENCE_SOURCE.WECHAT]: '微信',
    [EVIDENCE_SOURCE.ALBUM]: '相册',
    [EVIDENCE_SOURCE.WALLET]: '账单',
    [EVIDENCE_SOURCE.MEMO]: '备忘录',
});
const ANOMALY_LABEL = Object.freeze({
    STRESS_SPIKE: '生理应激尖峰',
    FLIGHT_OR_CRASH: '制动后关机（潜逃/毁证）',
});
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const str = (v) => (typeof v === 'string' ? v : '');
const pad2 = (n) => (n < 10 ? '0' + String(n) : String(n));
/** 时间读数：拿不到就是「时间读不到」，不印 00:00（那会被读成「午夜」）。 */
function timeTextOf(ts) {
    const n = numOrNull(ts);
    if (n === null) return '时间读不到';
    const d = new Date(n);
    const h = numOrNull(d.getHours());
    const m = numOrNull(d.getMinutes());
    if (h === null || m === null) return '时间读不到';
    return pad2(h) + ':' + pad2(m);
}
const sourceLabelOf = (s) => SOURCE_LABEL[s] || '未登记来源（' + String(s || '空') + '）';

/** Map / Array / object 三种容器都认（内核用 Map，宿主可能给数组）—— 只做容器适配，不做判定。 */
function nodeListOf(evidenceState) {
    if (!isObj(evidenceState)) return null;
    const box = evidenceState.evidenceNodes;
    if (box instanceof Map) return Array.from(box.values()).filter(isObj);
    if (Array.isArray(box)) return box.filter(isObj);
    if (isObj(box)) return Object.values(box).filter(isObj);
    return null;
}

/**
 * 案卷面。
 * @param {object} opts { evidenceState, forensicState, suspect }
 * @returns {{state:string, line:string, summary:string, nodes:Array, contradictions:Array, anomalies:Array, directives:Array, counts:object}}
 */
export function caseFace(opts) {
    const o = isObj(opts) ? opts : {};
    const evidence = isObj(o.evidenceState) ? o.evidenceState : null;
    const forensic = isObj(o.forensicState) ? o.forensicState : null;
    const suspect = str(o.suspect).trim();

    /* ---------- 物证节点（只读快照，不改内核容器） ---------- */
    const rawNodes = nodeListOf(evidence);
    const nodes = (rawNodes || []).map((n) => ({
        id: str(n.id),
        source: str(n.source),
        sourceLabel: sourceLabelOf(n.source),
        actor: str(n.actor) || '未署名当事人',
        timeText: timeTextOf(n.timestamp),
        location: str(n.location) || '（没记地点）',
        claim: str(n.claimOrFact) || '（没写内容）',
        isAlibi: n.isAlibi === true,
    }));

    /* ---------- 矛盾：**调内核**，不在这里两两比对 ---------- */
    let contradictions = [];
    if (evidence) {
        try {
            contradictions = detectEvidenceContradictions(evidence) || [];
        } catch (_e) { contradictions = []; }
    }
    const contraRows = contradictions.map((c) => ({
        id: str(c.id),
        actor: str(c.actor) || '未署名当事人',
        reason: str(c.reason),
        aId: str(c.evidenceA && c.evidenceA.id),
        bId: str(c.evidenceB && c.evidenceB.id),
    }));

    /* ---------- 取证时序异常：同样调内核 ---------- */
    let anomalies = [];
    if (forensic) {
        try {
            anomalies = reconstructForensicTimeline(forensic) || [];
        } catch (_e) { anomalies = []; }
    }
    const anomalyRows = anomalies.map((a) => ({
        type: str(a.type),
        typeLabel: ANOMALY_LABEL[a.type] || ('未登记异常（' + String(a.type || '空') + '）'),
        timeText: timeTextOf(a.timestamp),
        description: str(a.description),
    }));

    /* ---------- 对质指令（破绽句）：两条内核各出一份 ---------- */
    const directives = [];
    try {
        if (evidence) directives.push(...(resolveInvestigationDirectives(evidence, suspect) || []));
    } catch (_e) { /* 保持空 */ }
    try {
        if (forensic) {
            const line = str(generateForensicDirectives(forensic));
            if (line) directives.push(line);
        }
    } catch (_e) { /* 保持空 */ }

    const counts = {
        nodes: nodes.length,
        contradictions: contraRows.length,
        anomalies: anomalyRows.length,
        directives: directives.length,
    };
    let state = 'ok';
    let line = '';
    let summary = '';
    if (!evidence && !forensic) {
        state = 'unknown';
        line = '案卷读不到（宿主没给证据链状态，也没给取证状态）';
        summary = '读不到 ≠ 没有案件：这一页现在既不知道有没有物证，也不知道有没有矛盾。';
    } else if (nodes.length === 0 && anomalyRows.length === 0) {
        state = 'empty';
        line = '案卷是空的：0 条物证 · 0 条取证事件';
        summary = '空 ≠ 没矛盾：一条物证都没有的时候，矛盾判定根本无从谈起（内核要求至少 2 条同类当事人记录）。';
    } else {
        line = '物证 ' + String(counts.nodes) + ' 条 · 矛盾 ' + String(counts.contradictions) + ' 对'
            + ' · 取证异常 ' + String(counts.anomalies) + ' 条 · 对质线索 ' + String(counts.directives) + ' 条';
        if (nodes.length > 0 && contraRows.length === 0) {
            summary = '有物证但**没判出矛盾** —— 这是内核的结论（要求同一当事人、1 小时内、地点不同），不是「查过了都没事」。';
        }
    }
    return { state, line, summary, nodes, contradictions: contraRows, anomalies: anomalyRows, directives, counts };
}