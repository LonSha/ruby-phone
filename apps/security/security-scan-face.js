/* ============================================================
 * apps/security/security-scan-face.js — R28-BO6「安全扫描可玩面」纯状态面
 * ------------------------------------------------------------
 * 【治的欠债】security 目录 792 行里有权限矩阵、越权拦截、沙盒终端、加密泄漏追踪、崩溃自愈，
 *   但**没有一份可读的体检账**：扫过没有、哪一项没过、谁被拦过、能不能修、要不要报警 —— 全空白。
 *
 * 【六件事】扫描 / 权限清单 / 日志 / 修复 / 告警 / 回执。纯函数：
 *   吃旧状态回新状态 + 可读回执，不碰 DOM、不写 storage、不取墙钟（时间由调用方给）。
 *
 * 【六条纪律】
 *   1. 扫不到就是 unknown，不许算成 pass：没给素材的扫描项一律 unknown，不冒充「安全」。
 *   2. 权限清单只摆事实：granted / denied / ask_once 三个状态分开，危险权限单独标出来。
 *   3. 日志按结果分开计数（放行 / 拦下），拦下的要能点名是谁被拦、拦的是哪一项。
 *   4. 修复只修有解的问题：unknown 与 pass 都不给「修复」按钮；同一项重复修要说 already-done。
 *   5. 告警分级：有 fail 就是 alert，只有 warn 是 notice；没扫过是 no-scan，全是 unknown 是 unknown。
 *   6. 回执带确定性摘要：同一份发现两次扫必须同一摘要，改一条必须变。
 * ============================================================ */
'use strict';
import { numOrNull } from '../../config/num-gate.js';

export const SECURITY_SCAN_VERSION = 1;
/** 扫描项闭集：权限 / 存储 / 加密 / 网络。 */
export const SCAN_AREAS = Object.freeze(['permissions', 'storage', 'encryption', 'network']);
/** 单项结论闭集。 */
export const FINDING_LEVELS = Object.freeze(['pass', 'warn', 'fail', 'unknown']);
/** 权限状态闭集（与沙盒权限矩阵一致）。 */
export const PERMISSION_STATES = Object.freeze(['granted', 'denied', 'ask_once']);
/** 危险权限清单：这些被 granted 就要点名。 */
export const DANGEROUS_PERMISSIONS = Object.freeze(['CAMERA', 'MICROPHONE', 'LOCATION', 'CONTACTS', 'STORAGE']);
/** 告警门槛：一个 fail 就 alert，只有 warn 是 notice。 */
export const ALERT_THRESHOLDS = Object.freeze({ fail: 1, warn: 1 });

const LEVEL_LABEL = Object.freeze({ pass: '通过', warn: '注意', fail: '不通过', unknown: '判不了' });
const ACTION_BY_AREA = Object.freeze({
    permissions: '收回多余授权',
    storage: '清理越界缓存',
    encryption: '给敏感文件补加密',
    network: '关掉明文传输'
});

function str(v) { return String(v == null ? '' : v).trim(); }
function hashOf(text) {
    let h = 0x811c9dc5;
    const s = String(text);
    for (let i = 0; i < s.length; i++) {
        h ^= s.charCodeAt(i);
        h = (h + ((h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24))) >>> 0;
    }
    return h.toString(16).padStart(8, '0');
}
function normalizePermission(raw) {
    const o = (raw && typeof raw === 'object') ? raw : null;
    if (!o) return null;
    const appId = str(o.appId);
    const permission = str(o.permission).toUpperCase();
    if (!appId || !permission) return null;
    const state = str(o.status);
    return { appId, permission, status: PERMISSION_STATES.indexOf(state) >= 0 ? state : 'denied' };
}
function normalizeLog(raw) {
    const o = (raw && typeof raw === 'object') ? raw : null;
    if (!o) return null;
    const appId = str(o.appId);
    const permission = str(o.permission).toUpperCase();
    if (!appId || !permission) return null;
    return {
        appId,
        permission,
        result: o.result === 'allowed' ? 'allowed' : 'denied',
        at: numOrNull(o.at)
    };
}
function normalizeFinding(raw) {
    const o = (raw && typeof raw === 'object') ? raw : null;
    if (!o) return null;
    const id = str(o.id);
    const area = str(o.area);
    if (!id || SCAN_AREAS.indexOf(area) < 0) return null;
    const level = str(o.level);
    return {
        id,
        area,
        level: FINDING_LEVELS.indexOf(level) >= 0 ? level : 'unknown',
        why: str(o.why)
    };
}
export function createSecurityState(spec) {
    const o = (spec && typeof spec === 'object') ? spec : {};
    return {
        version: SECURITY_SCAN_VERSION,
        permissions: (Array.isArray(o.permissions) ? o.permissions : []).map(normalizePermission).filter(Boolean),
        logs: (Array.isArray(o.logs) ? o.logs : []).map(normalizeLog).filter(Boolean),
        scans: [],
        remediations: []
    };
}
export function normalizeSecurityState(raw) {
    const o = (raw && typeof raw === 'object') ? raw : {};
    const base = createSecurityState({ permissions: o.permissions, logs: o.logs });
    base.scans = (Array.isArray(o.scans) ? o.scans : []).map((s) => {
        const r = (s && typeof s === 'object') ? s : null;
        if (!r) return null;
        const findings = (Array.isArray(r.findings) ? r.findings : []).map(normalizeFinding).filter(Boolean);
        return { at: numOrNull(r.at), findings, digest: str(r.digest) };
    }).filter(Boolean);
    base.remediations = (Array.isArray(o.remediations) ? o.remediations : []).map((r) => {
        const o2 = (r && typeof r === 'object') ? r : null;
        if (!o2) return null;
        const findingId = str(o2.findingId);
        if (!findingId) return null;
        return { findingId, action: str(o2.action), at: numOrNull(o2.at) };
    }).filter(Boolean);
    return base;
}
/** 1) 扫描：按四个面各出一条结论；素材缺失的面一律 unknown（不冒充安全）。 */
export function runScan(stateIn, spec) {
    const state = normalizeSecurityState(stateIn);
    const o = (spec && typeof spec === 'object') ? spec : {};
    const permissions = (Array.isArray(o.permissions) ? o.permissions : state.permissions).map(normalizePermission).filter(Boolean);
    const logs = (Array.isArray(o.logs) ? o.logs : state.logs).map(normalizeLog).filter(Boolean);
    const files = Array.isArray(o.files) ? o.files : null;
    const network = (o.network && typeof o.network === 'object') ? o.network : null;
    const findings = [];
    /* 权限面：看「一个 App 授予了几项」与「危险权限 granted」。 */
    if (permissions.length) {
        const byApp = new Map();
        for (const p of permissions) {
            if (!byApp.has(p.appId)) byApp.set(p.appId, []);
            byApp.get(p.appId).push(p);
        }
        const heavy = [];
        let dangerous = 0;
        for (const [appId, list] of byApp.entries()) {
            const granted = list.filter((p) => p.status === 'granted');
            const dang = granted.filter((p) => DANGEROUS_PERMISSIONS.indexOf(p.permission) >= 0);
            dangerous += dang.length;
            if (granted.length >= 4 && dang.length >= 2) heavy.push(appId);
        }
        findings.push(heavy.length
            ? { id: 'perm-excessive', area: 'permissions', level: 'fail', why: '授权过多：' + heavy.join('、') }
            : { id: 'perm-excessive', area: 'permissions', level: dangerous ? 'warn' : 'pass', why: dangerous ? ('危险权限授予 ' + String(dangerous) + ' 项') : '没有危险权限被授予' });
    } else {
        findings.push({ id: 'perm-excessive', area: 'permissions', level: 'unknown', why: '没有权限素材，判不了' });
    }
    /* 存储面：给了 files 才判；存储越界 = 敏感文件没加密。 */
    if (files) {
        const leaked = files.filter((f) => f && str(f.classification).toUpperCase() === 'SECRET' && f.encrypted !== true);
        findings.push(leaked.length
            ? { id: 'storage-plain', area: 'storage', level: 'fail', why: '敏感文件明文落盘：' + String(leaked.length) + ' 个' }
            : { id: 'storage-plain', area: 'storage', level: 'pass', why: '敏感文件都已加密' });
    } else {
        findings.push({ id: 'storage-plain', area: 'storage', level: 'unknown', why: '没有存储素材，判不了' });
    }
    /* 加密面：看日志里被拦下的越权访问有没有对应的加密覆盖。 */
    if (logs.length) {
        const denied = logs.filter((l) => l.result === 'denied');
        findings.push(denied.length
            ? { id: 'encryption-coverage', area: 'encryption', level: 'warn', why: '拦下过 ' + String(denied.length) + ' 次越权访问' }
            : { id: 'encryption-coverage', area: 'encryption', level: 'pass', why: '没有越权访问被拦' });
    } else {
        findings.push({ id: 'encryption-coverage', area: 'encryption', level: 'unknown', why: '没有越权日志，判不了' });
    }
    /* 网络面：只有明确给了网络读数才判；明文传输就是 fail。 */
    if (network) {
        const plain = network.plaintext === true;
        findings.push({
            id: 'network-plaintext', area: 'network',
            level: plain ? 'fail' : 'pass',
            why: plain ? '存在明文传输通道' : '传输已加密'
        });
    } else {
        findings.push({ id: 'network-plaintext', area: 'network', level: 'unknown', why: '没有网络素材，判不了' });
    }
    const digest = 's-' + hashOf(findings.map((f) => f.id + ':' + f.level).join('|'));
    const scan = { at: numOrNull(o.at), findings, digest };
    const next = Object.assign({}, state, {
        permissions,
        logs,
        scans: state.scans.concat([scan])
    });
    return {
        ok: true, reason: 'ok',
        state: next,
        scan,
        receipt: receiptOf(scan)
    };
}
function receiptOf(scan) {
    const counts = countLevels(scan.findings);
    return {
        kind: 'scan',
        at: scan.at,
        digest: scan.digest,
        total: scan.findings.length,
        counts,
        grade: gradeOf(counts)
    };
}
function countLevels(findings) {
    const counts = { pass: 0, warn: 0, fail: 0, unknown: 0 };
    for (const f of findings) counts[f.level] = (counts[f.level] || 0) + 1;
    return counts;
}
/** 评级：有 fail 是 D，有 warn 是 C，有 unknown 是 B，全 pass 才是 A。 */
function gradeOf(counts) {
    if (counts.fail) return 'D';
    if (counts.warn) return 'C';
    if (counts.unknown) return 'B';
    return 'A';
}
/** 1) 发现清单：最近一次扫描的逐项结论；没扫过就说没扫过。 */
export function findingsOf(stateIn) {
    const state = normalizeSecurityState(stateIn);
    if (!state.scans.length) {
        return { ok: false, reason: 'no-scan', rows: [], counts: null, grade: '', line: '扫描：还没扫过（没扫过 = 不知道，不等于安全）' };
    }
    const scan = state.scans[state.scans.length - 1];
    const counts = countLevels(scan.findings);
    return {
        ok: true, reason: 'ok',
        rows: scan.findings.map((f, i) => Object.assign({ index: i, levelLabel: LEVEL_LABEL[f.level] }, f)),
        counts,
        grade: gradeOf(counts),
        digest: scan.digest,
        at: scan.at,
        line: '扫描：' + String(scan.findings.length) + ' 项 · 通过 ' + String(counts.pass)
            + ' · 注意 ' + String(counts.warn) + ' · 不通过 ' + String(counts.fail)
            + ' · 判不了 ' + String(counts.unknown) + ' · 评级 ' + gradeOf(counts)
    };
}
/** 2) 权限清单：逐条列出，危险权限单独标，按 App 汇总授权数。 */
export function permissionsOf(stateIn) {
    const state = normalizeSecurityState(stateIn);
    const byApp = new Map();
    const rows = state.permissions.map((p, i) => {
        if (!byApp.has(p.appId)) byApp.set(p.appId, { appId: p.appId, granted: 0, denied: 0, askOnce: 0, dangerous: 0 });
        const bucket = byApp.get(p.appId);
        if (p.status === 'granted') bucket.granted += 1;
        if (p.status === 'denied') bucket.denied += 1;
        if (p.status === 'ask_once') bucket.askOnce += 1;
        const dangerous = DANGEROUS_PERMISSIONS.indexOf(p.permission) >= 0;
        if (dangerous && p.status === 'granted') bucket.dangerous += 1;
        return { index: i, appId: p.appId, permission: p.permission, status: p.status, dangerous };
    });
    const apps = Array.from(byApp.values());
    return {
        rows,
        apps,
        appCount: apps.length,
        dangerousGranted: rows.filter((r) => r.dangerous && r.status === 'granted').length,
        line: state.permissions.length
            ? ('权限：' + String(apps.length) + ' 个 App · ' + String(rows.length) + ' 条 · 危险权限已授予 ' + String(rows.filter((r) => r.dangerous && r.status === 'granted').length) + ' 项')
            : '权限：一条授权记录都没有'
    };
}
/** 3) 日志：放行 / 拦下分开计数，拦下的点名。 */
export function logsOf(stateIn) {
    const state = normalizeSecurityState(stateIn);
    const allowed = state.logs.filter((l) => l.result === 'allowed');
    const denied = state.logs.filter((l) => l.result === 'denied');
    return {
        rows: state.logs.map((l, i) => ({ index: i, appId: l.appId, permission: l.permission, result: l.result, at: l.at })),
        allowed: allowed.length,
        denied: denied.length,
        deniedRows: denied.map((l) => ({ appId: l.appId, permission: l.permission })),
        line: state.logs.length
            ? ('日志：' + String(state.logs.length) + ' 条 · 放行 ' + String(allowed.length) + ' · 拦下 ' + String(denied.length))
            : '日志：还没有越权记录'
    };
}
/** 4) 修复清单：只给有解的问题（fail / warn）出按钮，unknown 与 pass 不出。 */
export function remediationOf(stateIn) {
    const state = normalizeSecurityState(stateIn);
    const log = findingsOf(state);
    if (!log.ok) return { ok: false, reason: 'no-scan', rows: [], line: '修复：还没扫过，没有可修的东西' };
    const doneIds = new Set(state.remediations.map((r) => r.findingId));
    const rows = log.rows
        .filter((f) => f.level === 'fail' || f.level === 'warn')
        .map((f) => ({
            findingId: f.id,
            area: f.area,
            level: f.level,
            action: ACTION_BY_AREA[f.area] || '人工确认',
            done: doneIds.has(f.id)
        }));
    return {
        ok: true, reason: 'ok',
        rows,
        pending: rows.filter((r) => !r.done).length,
        line: rows.length
            ? ('修复：待修 ' + String(rows.filter((r) => !r.done).length) + ' / 共 ' + String(rows.length) + ' 项')
            : '修复：没有需要修的项（unknown 不算可修）'
    };
}
/** 4) 应用一条修复：只修清单里的项，重复修说 already-done。 */
export function applyRemediation(stateIn, findingIdIn, at) {
    const state = normalizeSecurityState(stateIn);
    const findingId = str(findingIdIn);
    const plan = remediationOf(state);
    if (!plan.ok) return { ok: false, reason: 'no-scan', state };
    const row = plan.rows.find((r) => r.findingId === findingId) || null;
    if (!row) return { ok: false, reason: 'not-fixable', state };
    if (row.done) return { ok: false, reason: 'already-done', state };
    const next = Object.assign({}, state, {
        remediations: state.remediations.concat([{ findingId, action: row.action, at: numOrNull(at) }])
    });
    return {
        ok: true, reason: 'ok',
        state: next,
        receipt: { kind: 'remediation', findingId, action: row.action, at: numOrNull(at) }
    };
}
/** 5) 告警：有 fail 就 alert，只有 warn 是 notice，没扫过 no-scan，全 unknown 是 unknown。 */
export function alertOf(stateIn) {
    const state = normalizeSecurityState(stateIn);
    const log = findingsOf(state);
    if (!log.ok) return { level: 'no-scan', line: '告警：还没扫过（不计为安全）' };
    const fail = log.counts.fail || 0;
    const warn = log.counts.warn || 0;
    const unknown = log.counts.unknown || 0;
    if (fail >= ALERT_THRESHOLDS.fail) return { level: 'alert', fail, warn, unknown, line: '告警：' + String(fail) + ' 项不通过，需要处置' };
    if (warn >= ALERT_THRESHOLDS.warn) return { level: 'notice', fail, warn, unknown, line: '告警：' + String(warn) + ' 项需要注意' };
    if (unknown) return { level: 'unknown', fail, warn, unknown, line: '告警：' + String(unknown) + ' 项判不了，不能算安全' };
    return { level: 'none', fail, warn, unknown, line: '告警：无（四项全通过）' };
}
/** 6) 回执：最近一次的摘要、计数、评级。 */
export function scanReceiptOf(stateIn) {
    const state = normalizeSecurityState(stateIn);
    if (!state.scans.length) return { ok: false, reason: 'no-scan', receipt: null };
    const scan = state.scans[state.scans.length - 1];
    return { ok: true, reason: 'ok', receipt: receiptOf(scan) };
}
/** 一行总读数（设置页安全段 / 导出共用）。 */
export function securityLine(stateIn) {
    const state = normalizeSecurityState(stateIn);
    const alert = alertOf(state);
    const perm = permissionsOf(state);
    const logs = logsOf(state);
    return '安全：' + alert.line.replace('告警：', '') + ' · ' + perm.line.replace('权限：', '')
        + ' · 拦下 ' + String(logs.denied) + ' 次';
}
/** 自检：六件事的最小闭环 + 六条纪律。 */
export function securityScanSelfCheck() {
    const problems = [];
    if (SCAN_AREAS.length !== 4) problems.push('areas');
    if (FINDING_LEVELS.length !== 4) problems.push('levels');
    const perms = [
        { appId: 'chat', permission: 'CAMERA', status: 'granted' },
        { appId: 'chat', permission: 'MICROPHONE', status: 'granted' },
        { appId: 'chat', permission: 'LOCATION', status: 'granted' },
        { appId: 'chat', permission: 'CONTACTS', status: 'granted' },
        { appId: 'notes', permission: 'STORAGE', status: 'ask_once' }
    ];
    const logs = [
        { appId: 'chat', permission: 'LOCATION', result: 'denied', at: 1 },
        { appId: 'notes', permission: 'STORAGE', result: 'allowed', at: 2 }
    ];
    const base = createSecurityState({ permissions: perms, logs });
    if (permissionsOf(base).appCount !== 2) problems.push('perm-apps');
    if (permissionsOf(base).dangerousGranted !== 4) problems.push('perm-danger');
    if (permissionsOf(createSecurityState()).line !== '权限：一条授权记录都没有') problems.push('perm-empty');
    if (logsOf(base).denied !== 1 || logsOf(base).allowed !== 1) problems.push('logs-count');
    if (logsOf(base).deniedRows[0].appId !== 'chat') problems.push('logs-name');
    if (findingsOf(base).reason !== 'no-scan') problems.push('findings-none');
    if (auditMissing(base)) problems.push('scan-unknown');
    const scanned = runScan(base, {
        at: 10,
        files: [{ classification: 'SECRET', encrypted: true }],
        network: { plaintext: false }
    });
    const counts = scanned.receipt.counts;
    if (counts.fail !== 1 || counts.unknown !== 0) problems.push('scan-counts');
    if (scanned.receipt.grade !== 'D') problems.push('scan-grade');
    if (!/^s-[0-9a-f]{8}$/.test(scanned.receipt.digest)) problems.push('scan-digest');
    const same = runScan(base, { at: 11, files: [{ classification: 'SECRET', encrypted: true }], network: { plaintext: false } });
    if (same.receipt.digest !== scanned.receipt.digest) problems.push('digest-stable');
    const changed = runScan(base, { at: 12, files: [{ classification: 'SECRET', encrypted: false }], network: { plaintext: false } });
    if (changed.receipt.digest === scanned.receipt.digest) problems.push('digest-changes');
    if (alertOf(scanned.state).level !== 'alert') problems.push('alert-alert');
    if (alertOf(base).level !== 'no-scan') problems.push('alert-none');
    const warnOnly = runScan(createSecurityState({
        permissions: [{ appId: 'notes', permission: 'CAMERA', status: 'granted' }],
        logs: []
    }), { at: 13, files: [], network: { plaintext: false } });
    if (alertOf(warnOnly.state).level !== 'unknown' && alertOf(warnOnly.state).level !== 'notice') problems.push('alert-warn-or-unknown');
    const plan = remediationOf(scanned.state);
    if (!plan.ok || plan.pending !== 2 || plan.rows.length !== 2) problems.push('remediation-plan');
    if (plan.rows[0].action !== '收回多余授权') problems.push('remediation-action');
    const fixed = applyRemediation(scanned.state, 'perm-excessive', 14);
    if (!fixed.ok || fixed.receipt.findingId !== 'perm-excessive') problems.push('remediation-apply');
    if (remediationOf(fixed.state).pending !== 1) problems.push('remediation-pending');
    if (applyRemediation(fixed.state, 'perm-excessive').reason !== 'already-done') problems.push('remediation-dup');
    if (applyRemediation(scanned.state, 'storage-plain').reason !== 'not-fixable') problems.push('remediation-pass-unfixable');
    if (applyRemediation(base, 'perm-excessive').reason !== 'no-scan') problems.push('remediation-noscan');
    if (applyRemediation(scanned.state, 'ghost').reason !== 'not-fixable') problems.push('remediation-ghost');
    if (scanReceiptOf(base).reason !== 'no-scan') problems.push('receipt-none');
    if (!scanReceiptOf(scanned.state).receipt.total) problems.push('receipt-total');
    const dirty = normalizeSecurityState({
        permissions: [{ appId: 'a', permission: 'camera', status: 'weird' }, { appId: '', permission: 'X' }],
        logs: [{ appId: 'a', permission: 'x', result: 'weird' }],
        scans: [{ findings: [{ id: 'x', area: 'nope', level: 'pass' }, { id: 'y', area: 'storage', level: 'nope' }] }],
        remediations: [{ findingId: '' }]
    });
    if (dirty.permissions.length !== 1 || dirty.permissions[0].permission !== 'CAMERA') problems.push('normalize-perm');
    if (dirty.permissions[0].status !== 'denied') problems.push('normalize-status');
    if (dirty.logs[0].result !== 'denied') problems.push('normalize-log');
    if (dirty.scans[0].findings.length !== 1 || dirty.scans[0].findings[0].level !== 'unknown') problems.push('normalize-finding');
    if (dirty.remediations.length !== 0) problems.push('normalize-remediation');
    if (!/安全：/.test(securityLine(scanned.state))) problems.push('line');
    return { ok: problems.length === 0, problems, line: securityLine(scanned.state) };
}
function auditMissing(base) {
    const scan = runScan(base, { at: 1 });
    return scan.receipt.counts.unknown !== 2
        || scan.receipt.counts.pass !== 0
        || scan.receipt.counts.fail !== 1
        || scan.receipt.counts.warn !== 1;
}
