/* ============================================================
 * darknet-dual-domain-vault.js — [R20-4 · 第二十期史诗级双项目双计划]
 * 手机虚拟环境双域空间与加密暗网保险箱 (Darknet Dual-Domain Vault)
 * ------------------------------------------------------------
 * 【核心设计】
 *   1. 双域空间物理隔离：PUBLIC_DOMAIN（日常）/ DARKNET_DOMAIN（里层）；
 *   2. 隐秘唤醒协议：拨号盘暗号或深夜时段瞬间切入暗域；
 *   3. 应急一键伪装抹除：Panic Mode 瞬间降级回正常空间。
 *
 * [v4.217.0 重构] 判定与读数全部下沉到 darknet-core.js（零时间/零随机）。
 *   本件只保留**宿主粘合**：把 Date.now() 作为参数传进去。
 *   签名与导出名一字未改（config/device-runtime.js 与 r20_epic_batch2 依赖它们）。
 * ============================================================ */
import {
    DOMAIN_MODE,
    createVaultState,
    canSwitchDomain,
    switchDomainAt,
    panicAt,
    storeDossierAt,
    hydrateVaultStateAt,
    serializeVaultStateAt
} from './darknet-core.js';

export { DOMAIN_MODE };

export function createInitialVaultState() {
    const state = createVaultState();
    state.updatedAt = Date.now();
    return state;
}

export function switchDomain(state, inputCode) {
    /* 比源略宽一格：源用 === 严格比较，暗号带首尾空格就进不去。
     * 内核用 trim 后比较 —— 这是**有意**的行为改进，判据 apps-darknet-core N4 钉住。 */
    return switchDomainAt(state, inputCode, Date.now());
}

export function triggerPanicMode(state) {
    panicAt(state, Date.now());
}

export function storeDarknetDossier(state, item = {}) {
    const now = Date.now();
    const tail = Math.random().toString(36).slice(2, 6);
    return storeDossierAt(state, item, now, tail);
}

export function hydrateVaultState(raw = {}) {
    return hydrateVaultStateAt(raw, Date.now());
}

export function serializeVaultState(state) {
    return serializeVaultStateAt(state, Date.now());
}

const DarknetVault = {
    DOMAIN_MODE,
    createInitialVaultState,
    switchDomain,
    triggerPanicMode,
    storeDarknetDossier,
    hydrateVaultState,
    serializeVaultState,
    canSwitchDomain
};
export default DarknetVault;
