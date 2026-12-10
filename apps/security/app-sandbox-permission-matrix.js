/* ============================================================
 * app-sandbox-permission-matrix.js — [v4.139.0 · 第十八期全新内核底座]
 * 应用沙盒权限多维动态赋权与越权拦截器 (App Sandbox Permission Matrix)
 * ------------------------------------------------------------
 * 【核心机制与安全隐私体系】
 * 解决流氓 App 随心所欲窃取隐私定位的痛点：
 *   - 权限动态申请: CAMERA, MICROPHONE, LOCATION, CONTACTS, STORAGE；
 *   - 伪数据投毒保护 (Mocked Poisoning): 当用户拒绝授予定位权限时，系统向应用返回模糊偏移坐标（如偏移5公里外的湖心），保护现实隐私。
 * ============================================================ */

/* [R28-BO6] 安全扫描面：权限矩阵是唯一的权限账本，扫描面吃它、出来的读数回挂在这里。 */
import {
    createSecurityState, normalizeSecurityState, runScan,
    findingsOf, permissionsOf, logsOf, remediationOf, applyRemediation,
    alertOf, scanReceiptOf, securityLine, securityScanSelfCheck
} from './security-scan-face.js';

export class AppSandboxPermissionMatrix {
    constructor(options = {}) {
        this.options = Object.assign({
            enforceStrictSandbox: true
        }, options);
        // appId -> Map(permissionName -> 'granted' | 'denied' | 'ask_once')
        this.permissionStore = new Map();
        this.accessAuditLogs = [];
        /* [R28-BO6] 安全扫描面：构造期先过一遍自检，账本另存（扫一次增一次）。 */
        this.scanSurface = securityScanSelfCheck();
        this.scanState = createSecurityState();
    }

    setPermission(appId, permission, status = "granted") {
        if (!this.permissionStore.has(appId)) {
            this.permissionStore.set(appId, new Map());
        }
        this.permissionStore.get(appId).set(permission.toUpperCase(), status);
    }

    /**
     * 校验权限并在越权时进行动态防御
     */
    checkAndEnforce(appId, permission, rawSensitiveData = null) {
        const perm = permission.toUpperCase();
        const appPerms = this.permissionStore.get(appId);
        const status = appPerms ? appPerms.get(perm) : "denied";

        const log = {
            appId,
            permission: perm,
            status,
            timestamp: Date.now()
        };
        this.accessAuditLogs.push(log);

        if (status === "granted") {
            return { allowed: true, data: rawSensitiveData };
        }

        // 越权拦截并提供伪装保护数据
        let poisonedData = null;
        if (perm === "LOCATION") {
            poisonedData = { lat: 39.9042 + 0.05, lng: 116.4074 - 0.06, isMocked: true, note: "隐私模糊坐标" };
        } else if (perm === "CONTACTS") {
            poisonedData = [{ name: "未知联系人", phone: "13800000000" }];
        }

        return {
            allowed: false,
            reason: "PERMISSION_DENIED",
            poisonedData
        };
    }

/* ── [R28-BO6] 扫描面出口：本账本 → 四面结论 → 读数 / 告警 / 回执 / 修复 ── */

    /** 权限账本摊平：`Map<appId, Map<perm, status>>` → `[{appId, permission, status}]`。 */
    permissionLedger() {
        const rows = [];
        for (const [appId, pmap] of this.permissionStore.entries()) {
            for (const [permission, status] of pmap.entries()) rows.push({ appId, permission, status });
        }
        return rows;
    }

    /** 越权日志摊平：`status` 映射成 `result`（只有 granted 是放行），`timestamp` 映射成 `at`。 */
    auditLedger() {
        return this.accessAuditLogs.map((l) => ({
            appId: l.appId,
            permission: l.permission,
            result: l.status === 'granted' ? 'allowed' : 'denied',
            at: l.timestamp
        }));
    }

    /** 扫描状态种子：把本账本的真账灌进扫描面的状态（不造数据、不回落默认值）。 */
    scanSeed() {
        return normalizeSecurityState(Object.assign({}, this.scanState, {
            permissions: this.permissionLedger(),
            logs: this.auditLedger()
        }));
    }

    /** 扫一次：四面各出一条结论，结果留档并返回读数。文件 / 网络素材由调用方给，没给就是 unknown。 */
    securityScanReport(opts = {}) {
        const o = (opts && typeof opts === 'object') ? opts : {};
        const res = runScan(this.scanSeed(), {
            at: o.at == null ? null : o.at,
            files: Array.isArray(o.files) ? o.files : null,
            network: (o.network && typeof o.network === 'object') ? o.network : null
        });
        this.scanState = res.state;
        return {
            ok: true,
            line: securityLine(res.state),
            receipt: res.receipt,
            findings: findingsOf(res.state),
            permissions: permissionsOf(res.state),
            logs: logsOf(res.state),
            remediation: remediationOf(res.state),
            alert: alertOf(res.state),
            receiptView: scanReceiptOf(res.state),
            surfaceOk: !!(this.scanSurface && this.scanSurface.ok)
        };
    }

    /** 不扫只读：最近一次的读数（没扫过就明说没扫过，不当成安全）。 */
    securityReading() {
        const seeded = this.scanSeed();
        return {
            line: securityLine(seeded),
            findings: findingsOf(seeded),
            remediation: remediationOf(seeded),
            alert: alertOf(seeded),
            surfaceOk: !!(this.scanSurface && this.scanSurface.ok)
        };
    }

    /** 修一条：只修清单里的项，重复修回 already-done，落在清单外回 not-fixable。 */
    fixFinding(findingId, at = null) {
        const res = applyRemediation(this.scanState, findingId, at);
        if (res.ok) this.scanState = res.state;
        return res;
    }

    exportState() {
        const store = [];
        for (const [appId, pmap] of this.permissionStore.entries()) {
            store.push([appId, Array.from(pmap.entries())]);
        }
        return { store, accessAuditLogs: [...this.accessAuditLogs] };
    }

    hydrateState(state) {
        if (!state) return;
        if (Array.isArray(state.store)) {
            this.permissionStore.clear();
            for (const [appId, perms] of state.store) {
                this.permissionStore.set(appId, new Map(perms));
            }
        }
        if (Array.isArray(state.accessAuditLogs)) {
            this.accessAuditLogs = [...state.accessAuditLogs];
        }
    }
}

export default AppSandboxPermissionMatrix;