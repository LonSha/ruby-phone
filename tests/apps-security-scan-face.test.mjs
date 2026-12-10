/* tests/apps-security-scan-face.test.mjs — R28-BO6 安全扫描可玩面
 * 覆盖六件事（扫描/权限清单/日志/修复/告警/回执）+ 六条纪律 + 沙盒权限矩阵真接线。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
    SECURITY_SCAN_VERSION,
    SCAN_AREAS,
    FINDING_LEVELS,
    PERMISSION_STATES,
    DANGEROUS_PERMISSIONS,
    ALERT_THRESHOLDS,
    createSecurityState,
    normalizeSecurityState,
    runScan,
    findingsOf,
    permissionsOf,
    logsOf,
    remediationOf,
    applyRemediation,
    alertOf,
    scanReceiptOf,
    securityLine,
    securityScanSelfCheck
} from '../apps/security/security-scan-face.js';

const FACE = new URL('../apps/security/security-scan-face.js', import.meta.url);
const MATRIX = new URL('../apps/security/app-sandbox-permission-matrix.js', import.meta.url);
const MOUNT = new URL('../phone/domain-engines-mount.js', import.meta.url);

/** 一份「授权过多」的账：4 项 granted 里 4 项危险。 */
function heavyPerms() {
    return [
        { appId: 'chat', permission: 'CAMERA', status: 'granted' },
        { appId: 'chat', permission: 'MICROPHONE', status: 'granted' },
        { appId: 'chat', permission: 'LOCATION', status: 'granted' },
        { appId: 'chat', permission: 'CONTACTS', status: 'granted' },
        { appId: 'notes', permission: 'STORAGE', status: 'ask_once' }
    ];
}
function logsOneEach() {
    return [
        { appId: 'chat', permission: 'LOCATION', result: 'denied', at: 1 },
        { appId: 'notes', permission: 'STORAGE', result: 'allowed', at: 2 }
    ];
}
function base(spec) {
    return createSecurityState(Object.assign({ permissions: heavyPerms(), logs: logsOneEach() }, spec));
}
/** 全通过的一手素材：权限只有一项非危险，日志无拦下，文件已加密，网络非明文。 */
function allPassState() {
    return createSecurityState({
        permissions: [{ appId: 'notes', permission: 'BLUETOOTH', status: 'granted' }],
        logs: [{ appId: 'notes', permission: 'BLUETOOTH', result: 'allowed', at: 1 }]
    });
}
function cleanSpec() {
    return { files: [{ classification: 'SECRET', encrypted: true }], network: { plaintext: false } };
}

test('BO6-1 自检没有遗留问题', () => {
    const report = securityScanSelfCheck();
    assert.equal(report.ok, true, '自检问题：' + JSON.stringify(report.problems));
    assert.deepEqual(report.problems, []);
    assert.match(report.line, /安全：/);
});

test('BO6-2 常量闭集', () => {
    assert.equal(SECURITY_SCAN_VERSION, 1);
    assert.deepEqual([...SCAN_AREAS], ['permissions', 'storage', 'encryption', 'network']);
    assert.deepEqual([...FINDING_LEVELS], ['pass', 'warn', 'fail', 'unknown']);
    assert.deepEqual([...PERMISSION_STATES], ['granted', 'denied', 'ask_once']);
    assert.deepEqual([...DANGEROUS_PERMISSIONS], ['CAMERA', 'MICROPHONE', 'LOCATION', 'CONTACTS', 'STORAGE']);
    assert.deepEqual({ ...ALERT_THRESHOLDS }, { fail: 1, warn: 1 });
});

test('BO6-3 空状态：四项读数一律说没扫过，不含糊成安全', () => {
    const empty = createSecurityState();
    assert.equal(findingsOf(empty).reason, 'no-scan');
    assert.equal(findingsOf(empty).rows.length, 0);
    assert.match(findingsOf(empty).line, /没扫过/);
    assert.equal(remediationOf(empty).reason, 'no-scan');
    assert.equal(alertOf(empty).level, 'no-scan');
    assert.equal(scanReceiptOf(empty).reason, 'no-scan');
    assert.equal(scanReceiptOf(empty).receipt, null);
});

test('BO6-4 权限清单：按 App 汇总授权数，危险权限单独标', () => {
    const perm = permissionsOf(base());
    assert.equal(perm.appCount, 2);
    assert.equal(perm.rows.length, 5);
    assert.equal(perm.dangerousGranted, 4);
    const chat = perm.apps.find((a) => a.appId === 'chat');
    assert.deepEqual(chat, { appId: 'chat', granted: 4, denied: 0, askOnce: 0, dangerous: 4 });
    const notes = perm.apps.find((a) => a.appId === 'notes');
    assert.deepEqual(notes, { appId: 'notes', granted: 0, denied: 0, askOnce: 1, dangerous: 0 });
    /* 危险标记只看权限名：STORAGE 哪怕只是 ask_once，也要被标出来（5 条全中） */
    assert.equal(perm.rows.filter((r) => r.dangerous).length, 5);
    assert.match(perm.line, /2 个 App · 5 条 · 危险权限已授予 4 项/);
});

test('BO6-5 权限清单为空时明说一条都没有', () => {
    const perm = permissionsOf(createSecurityState());
    assert.equal(perm.appCount, 0);
    assert.equal(perm.dangerousGranted, 0);
    assert.equal(perm.line, '权限：一条授权记录都没有');
});

test('BO6-6 日志：放行与拦下分开计数，拦下的要点名', () => {
    const logs = logsOf(base());
    assert.equal(logs.allowed, 1);
    assert.equal(logs.denied, 1);
    assert.equal(logs.deniedRows.length, 1);
    assert.equal(logs.deniedRows[0].appId, 'chat');
    assert.equal(logs.deniedRows[0].permission, 'LOCATION');
    assert.match(logs.line, /2 条 · 放行 1 · 拦下 1/);
    assert.equal(logsOf(createSecurityState()).line, '日志：还没有越权记录');
});

test('BO6-7 扫描：没给素材的面一律 unknown，不冒充通过', () => {
    const scan = runScan(base(), { at: 1 });
    assert.equal(scan.ok, true);
    const byId = new Map(scan.scan.findings.map((f) => [f.id, f]));
    assert.equal(byId.get('perm-excessive').level, 'fail', '4 项 granted 且 4 项危险必须是 fail');
    assert.equal(byId.get('storage-plain').level, 'unknown', '没给 files 只能是 unknown');
    assert.equal(byId.get('encryption-coverage').level, 'warn', '有被拦下的访问是 warn');
    assert.equal(byId.get('network-plaintext').level, 'unknown', '没给 network 只能是 unknown');
    assert.equal(scan.receipt.counts.unknown, 2);
    assert.equal(scan.receipt.grade, 'D');
});

test('BO6-8 扫描：敏感文件明文落盘是 fail，已加密是 pass', () => {
    const leaked = runScan(base(), { at: 2, files: [{ classification: 'SECRET', encrypted: false }] });
    const f1 = leaked.scan.findings.find((f) => f.id === 'storage-plain');
    assert.equal(f1.level, 'fail');
    assert.match(f1.why, /明文落盘/);
    const ok = runScan(base(), { at: 3, files: [{ classification: 'SECRET', encrypted: true }] });
    assert.equal(ok.scan.findings.find((f) => f.id === 'storage-plain').level, 'pass');
    /* 非 SECRET 的文件不参与判定：不算泄漏，也不算「已加密」的功劳 */
    const publicOnly = runScan(base(), { at: 4, files: [{ classification: 'PUBLIC', encrypted: false }] });
    assert.equal(publicOnly.scan.findings.find((f) => f.id === 'storage-plain').level, 'pass');
});

test('BO6-9 扫描：网络面明文是 fail，非明文是 pass', () => {
    const plain = runScan(base(), { at: 5, network: { plaintext: true } });
    const f1 = plain.scan.findings.find((f) => f.id === 'network-plaintext');
    assert.equal(f1.level, 'fail');
    assert.match(f1.why, /明文/);
    const safe = runScan(base(), { at: 6, network: { plaintext: false } });
    assert.equal(safe.scan.findings.find((f) => f.id === 'network-plaintext').level, 'pass');
});

test('BO6-10 扫描：权限面三档（pass / warn / fail）由素材算出来', () => {
    const passState = createSecurityState({ permissions: [{ appId: 'notes', permission: 'CAMERA', status: 'denied' }] });
    assert.equal(runScan(passState, { at: 7 }).scan.findings
        .find((f) => f.id === 'perm-excessive').level, 'pass');
    const warnState = createSecurityState({ permissions: [{ appId: 'chat', permission: 'CAMERA', status: 'granted' }] });
    assert.equal(runScan(warnState, { at: 8 }).scan.findings
        .find((f) => f.id === 'perm-excessive').level, 'warn');
    const failState = createSecurityState({ permissions: heavyPerms() });
    assert.equal(runScan(failState, { at: 9 }).scan.findings
        .find((f) => f.id === 'perm-excessive').level, 'fail');
    /* 授权数够多但危险项不够多：不算 fail */
    const manySafe = createSecurityState({
        permissions: [
            { appId: 'chat', permission: 'CAMERA', status: 'granted' },
            { appId: 'chat', permission: 'BLUETOOTH', status: 'granted' },
            { appId: 'chat', permission: 'NFC', status: 'granted' },
            { appId: 'chat', permission: 'VIBRATE', status: 'granted' }
        ]
    });
    assert.equal(runScan(manySafe, { at: 10 }).scan.findings
        .find((f) => f.id === 'perm-excessive').level, 'warn');
});

test('BO6-11 评级阶梯：有 fail 是 D，只有 warn 是 C，有 unknown 是 B，全通过是 A', () => {
    const d = runScan(base(), { at: 11 });
    assert.equal(d.receipt.grade, 'D');
    const warnState = createSecurityState({
        permissions: [{ appId: 'chat', permission: 'CAMERA', status: 'granted' }],
        logs: [{ appId: 'chat', permission: 'CAMERA', result: 'allowed', at: 1 }]
    });
    const c = runScan(warnState, cleanSpec());
    assert.equal(c.receipt.grade, 'C', '只有 warn 应是 C：' + JSON.stringify(c.receipt.counts));
    const b = runScan(allPassState(), { at: 13 });
    assert.equal(b.receipt.grade, 'B', '有 unknown 应是 B：' + JSON.stringify(b.receipt.counts));
    const a = runScan(allPassState(), cleanSpec());
    assert.equal(a.receipt.grade, 'A', '全通过应是 A：' + JSON.stringify(a.receipt.counts));
    assert.equal(a.receipt.counts.pass, 4);
});

test('BO6-12 回执摘要：同一份发现两次扫摘要相同，改一条必变', () => {
    const one = runScan(base(), { at: 20 });
    const two = runScan(base(), { at: 21 });
    assert.equal(one.receipt.digest, two.receipt.digest, '时刻不同不该改摘要');
    assert.match(one.receipt.digest, /^s-[0-9a-f]{8}$/);
    const changed = runScan(base(), { at: 22, network: { plaintext: true } });
    assert.notEqual(changed.receipt.digest, one.receipt.digest);
    const changedPerm = runScan(createSecurityState({ permissions: heavyPerms().slice(0, 1), logs: logsOneEach() }), { at: 23 });
    assert.notEqual(changedPerm.receipt.digest, one.receipt.digest);
});

test('BO6-13 发现清单：逐项带中文标签与一行总读数', () => {
    const scan = runScan(base(), { at: 24 });
    const log = findingsOf(scan.state);
    assert.equal(log.ok, true);
    assert.equal(log.rows.length, 4);
    for (const row of log.rows) {
        assert.ok(row.levelLabel && row.levelLabel.length >= 2, '每项都要有中文标签');
        assert.ok(['permissions', 'storage', 'encryption', 'network'].includes(row.area));
    }
    assert.equal(log.grade, 'D');
    assert.match(log.line, /4 项 · 通过 0 · 注意 1 · 不通过 1 · 判不了 2 · 评级 D/);
});

test('BO6-14 修复清单：只给 fail 与 warn 出按钮，unknown 与 pass 都不出', () => {
    const scan = runScan(base(), { at: 25 });
    const plan = remediationOf(scan.state);
    assert.equal(plan.ok, true);
    /* 本扫描里 fail 是 permissions，warn 是 encryption；storage / network 是 unknown */
    assert.deepEqual(plan.rows.map((r) => r.findingId), ['perm-excessive', 'encryption-coverage']);
    assert.deepEqual(plan.rows.map((r) => r.action), ['收回多余授权', '给敏感文件补加密']);
    assert.equal(plan.pending, 2);
    assert.match(plan.line, /待修 2 \/ 共 2 项/);
});

test('BO6-15 修复动作：修一次成功，重复修说 already-done', () => {
    const scan = runScan(base(), { at: 26 });
    const first = applyRemediation(scan.state, 'perm-excessive', 27);
    assert.equal(first.ok, true);
    assert.equal(first.receipt.findingId, 'perm-excessive');
    assert.equal(first.receipt.action, '收回多余授权');
    assert.equal(first.state.remediations.length, 1);
    const again = applyRemediation(first.state, 'perm-excessive', 28);
    assert.equal(again.ok, false);
    assert.equal(again.reason, 'already-done');
    assert.equal(remediationOf(first.state).pending, 1, '修掉一条后还剩一条');
});

test('BO6-16 修复动作：清单外 / 没扫过 / 通过项三拒收', () => {
    const scan = runScan(base(), { at: 29, network: { plaintext: false } });
    assert.equal(applyRemediation(scan.state, 'ghost').reason, 'not-fixable');
    assert.equal(applyRemediation(scan.state, 'network-plaintext').reason, 'not-fixable', '通过项不给修');
    assert.equal(applyRemediation(createSecurityState(), 'perm-excessive').reason, 'no-scan');
});

test('BO6-17 告警五级：alert / notice / unknown / none / no-scan', () => {
    assert.equal(alertOf(createSecurityState()).level, 'no-scan');
    assert.equal(alertOf(runScan(base(), { at: 30 }).state).level, 'alert');
    const warnOnly = createSecurityState({
        permissions: [{ appId: 'chat', permission: 'CAMERA', status: 'granted' }],
        logs: [{ appId: 'chat', permission: 'CAMERA', result: 'allowed', at: 1 }]
    });
    assert.equal(alertOf(runScan(warnOnly, cleanSpec()).state).level, 'notice');
    const unknownAll = runScan(createSecurityState(), { at: 31 });
    assert.equal(unknownAll.receipt.counts.fail, 0);
    assert.equal(alertOf(unknownAll.state).level, 'unknown');
    const none = runScan(allPassState(), cleanSpec());
    const noneAlert = alertOf(none.state);
    assert.equal(noneAlert.level, 'none');
    assert.match(noneAlert.line, /四项全通过/);
});

test('BO6-18 回执：总数、分档计数、评级、摘要一次给齐', () => {
    const scan = runScan(base(), { at: 32 });
    const got = scanReceiptOf(scan.state);
    assert.equal(got.ok, true);
    assert.equal(got.receipt.kind, 'scan');
    assert.equal(got.receipt.total, 4);
    assert.equal(got.receipt.counts.fail, 1);
    assert.equal(got.receipt.counts.warn, 1);
    assert.equal(got.receipt.counts.unknown, 2);
    assert.equal(got.receipt.grade, 'D');
    assert.equal(got.receipt.digest, scan.receipt.digest);
});

test('BO6-19 归一化：脏数据四类都要被收口，不许蒙混过关', () => {
    const dirty = normalizeSecurityState({
        permissions: [
            { appId: 'a', permission: 'camera', status: 'weird' },
            { appId: '', permission: 'X' },
            { appId: 'b', permission: 'LOCATION', status: 'ask_once' }
        ],
        logs: [
            { appId: 'a', permission: 'x', result: 'weird' },
            { appId: '', permission: 'y' }
        ],
        scans: [
            { findings: [{ id: 'x', area: 'nope', level: 'pass' }, { id: 'y', area: 'storage', level: 'nope' }], digest: 123 },
            null
        ],
        remediations: [{ findingId: '' }, { findingId: 'perm-excessive', action: '收回多余授权' }]
    });
    assert.equal(dirty.permissions.length, 2, '缺 appId 的那条要丢');
    assert.equal(dirty.permissions[0].permission, 'CAMERA', '权限名要大写');
    assert.equal(dirty.permissions[0].status, 'denied', '不认识的状态落 denied，不许落 granted');
    assert.equal(dirty.permissions[1].status, 'ask_once', '认识的 ask_once 要保留');
    assert.equal(dirty.logs.length, 1);
    assert.equal(dirty.logs[0].result, 'denied', '不认识的日志结果落 denied');
    assert.equal(dirty.scans.length, 1);
    assert.equal(dirty.scans[0].findings.length, 1, '不认识的 area 要丢');
    assert.equal(dirty.scans[0].findings[0].level, 'unknown', '不认识的 level 落 unknown');
    assert.equal(dirty.scans[0].digest, '123');
    assert.equal(dirty.remediations.length, 1, '空 findingId 的修复记录要丢');
    assert.equal(normalizeSecurityState(null).permissions.length, 0);
    assert.equal(normalizeSecurityState('nope').scans.length, 0);
});

test('BO6-20 一行总读数：安全段 / 导出共用，措辞带四块信息', () => {
    const scan = runScan(base(), { at: 33 });
    const line = securityLine(scan.state);
    assert.match(line, /^安全：/);
    assert.match(line, /1 项不通过/);
    assert.match(line, /2 个 App/);
    assert.match(line, /拦下 1 次/);
    const empty = securityLine(createSecurityState());
    assert.match(empty, /还没扫过/);
    assert.match(empty, /一条授权记录都没有/);
});

test('BO6-21 真接线：权限矩阵构造期跑自检，扫描面从同一份权限账本读数', () => {
    const src = readFileSync(MATRIX, 'utf8');
    assert.match(src, /import \{[\s\S]*securityScanSelfCheck[\s\S]*\} from '\.\/security-scan-face\.js'/);
    assert.match(src, /this\.scanSurface = securityScanSelfCheck\(\)/);
    assert.match(src, /this\.scanState = createSecurityState\(\)/);
    assert.match(src, /permissionLedger\(\)/);
    assert.match(src, /auditLedger\(\)/);
    assert.match(src, /securityScanReport\(opts = \{\}\)/);
    assert.match(src, /securityReading\(\)/);
    assert.match(src, /fixFinding\(findingId, at = null\)/);
    const faceSrc = readFileSync(FACE, 'utf8');
    assert.equal(/export default/.test(faceSrc), false, '纯面不写 default 导出');
});

test('BO6-22 真接线：矩阵真跑一次扫描，读数与修复都从真账本算出来', async () => {
    const { AppSandboxPermissionMatrix } = await import(MATRIX.href);
    const matrix = new AppSandboxPermissionMatrix();
    assert.equal(matrix.scanSurface.ok, true, '构造期自检必须过：' + JSON.stringify(matrix.scanSurface.problems));
    assert.equal(matrix.securityReading().findings.reason, 'no-scan', '没扫过不许装成扫过');
    matrix.setPermission('chat', 'CAMERA', 'granted');
    matrix.setPermission('chat', 'MICROPHONE', 'granted');
    matrix.setPermission('chat', 'LOCATION', 'granted');
    matrix.setPermission('chat', 'CONTACTS', 'granted');
    matrix.setPermission('notes', 'STORAGE', 'ask_once');
    matrix.checkAndEnforce('chat', 'LOCATION');
    matrix.checkAndEnforce('notes', 'STORAGE');
    const report = matrix.securityScanReport({
        at: 40,
        files: [{ classification: 'SECRET', encrypted: false }],
        network: { plaintext: false }
    });
    assert.equal(report.ok, true);
    assert.equal(report.surfaceOk, true);
    assert.equal(report.permissions.rows.length, 5, '权限清单必须来自矩阵的真账');
    assert.equal(report.logs.allowed, 1);
    assert.equal(report.logs.denied, 1);
    assert.equal(report.receipt.counts.fail, 2, '权限过多 + 明文落盘两条 fail');
    assert.equal(report.receipt.grade, 'D');
    assert.equal(report.alert.level, 'alert');
    assert.equal(report.remediation.pending, 3, '两条 fail + 一条 warn 都要出修复按钮');
    assert.equal(matrix.securityReading().findings.reason, 'ok', '扫过一次之后读数是 ok');
    const fixed = matrix.fixFinding('perm-excessive', 41);
    assert.equal(fixed.ok, true);
    assert.equal(matrix.fixFinding('perm-excessive', 42).reason, 'already-done');
    assert.equal(matrix.securityReading().remediation.pending, 2);
    assert.equal(matrix.fixFinding('storage-plain', 43).ok, true);
    assert.equal(matrix.securityReading().remediation.pending, 1, '只剩加密面那条 warn');
});

test('BO6-23 真接线：宿主出口把矩阵的读数交出去，读不到就交 null', async () => {
    const mount = await import(MOUNT.href);
    const src = readFileSync(MOUNT, 'utf8');
    assert.match(src, /handle\.onSecurityReport/);
    assert.match(src, /handle\.onSecurityReading/);
    assert.match(src, /handle\.onSecurityFix/);
    assert.match(src, /markHosted\('permMatrix'\)/);
    const handle = mount.mountDomainEngines({});
    mount.bindDomainEngines(handle, {});
    const matrix = handle.engine.permMatrix;
    matrix.setPermission('chat', 'CAMERA', 'granted');
    matrix.setPermission('chat', 'MICROPHONE', 'granted');
    matrix.setPermission('chat', 'LOCATION', 'granted');
    matrix.setPermission('chat', 'CONTACTS', 'granted');
    const report = handle.onSecurityReport({ at: 50, network: { plaintext: false } });
    assert.equal(report.ok, true);
    assert.match(report.line, /^安全：/);
    assert.equal(report.receipt.grade, 'D');
    /* 没给 files 也没扫过越权日志：存储面与加密面都只能 unknown */
    assert.equal(report.receipt.counts.unknown, 2);
    const reading = handle.onSecurityReading();
    assert.equal(reading.findings.reason, 'ok');
    const fixed = handle.onSecurityFix('perm-excessive', 51);
    assert.equal(fixed.ok, true);
    assert.equal(handle.read.hosted.permMatrix, true);
    /* 清单外的项不许抛：交给调用方 not-fixable */
    assert.equal(handle.onSecurityFix('ghost').reason, 'not-fixable');
});
