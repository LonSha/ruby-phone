/* ============================================================
 * apps/settings/security-pass.js — R29-SE1「安全：四源第二遍面」（挂设置 App，不新增 App）
 * ------------------------------------------------------------
 * 【为何不新建 App】apps/security 是一组引擎，不是一张屏。第二遍读数卡直接接在「设置 ·
 *   安全与隐私」面板里已有的安全体检卡下面，宿主仍是设置这一个 App。
 * 【四条曾零调用的方法】checkAccess / revokePermission / setPermission /
 *   depositSealedLetter / checkSwitchState / getTriggeredLetters / isDisguiseActive。
 * 【探针只走用完即弃的临时实例】真实例一字不动。
 * ============================================================ */
import { AppSandboxPermissionInterceptor } from '../security/app-sandbox-permission-interceptor.js';
import { AppSandboxPermissionMatrix } from '../security/app-sandbox-permission-matrix.js';
import { DeadManSwitchDigitalVault } from '../security/dead-man-switch-digital-vault.js';
import { DuressPrivacyVaultDisguise } from '../security/duress-privacy-vault-disguise.js';
import {
    SE_DEFAULTS, SE_LIMITS, collectOf, rowsOf, filterOf, groupOf, sliceOf, receiptOf,
    exportOf as exportSePassOf, selfCheck as sePassSurfaceCheck,
} from '../security/se-face.js';
const esc = (v) => String(v === null || v === undefined ? '' : v)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&#34;').replace(/'/g, '&#39;');
/* 会话内单例：真实例只活到本会话结束，不落盘。 */
const live = { interceptor: null, matrix: null, vault: null, duress: null };
function interceptor() { if (!live.interceptor) live.interceptor = new AppSandboxPermissionInterceptor(); return live.interceptor; }
function matrix() { if (!live.matrix) live.matrix = new AppSandboxPermissionMatrix(); return live.matrix; }
function vault() { if (!live.vault) live.vault = new DeadManSwitchDigitalVault(); return live.vault; }
function duress() { if (!live.duress) live.duress = new DuressPrivacyVaultDisguise(); return live.duress; }
let passState = { source: '', keyword: '', page: 1, size: 6, exported: null, note: '' };
function state() { return passState; }
/** 四源读数探针：每条都在临时实例上跑。 */
export function securityPassProbes() {
    const p = { sandbox: null, matrix: null, deadman: null, duress: null };
    try {
        const problems = [];
        const t = new AppSandboxPermissionInterceptor();
        if (t.checkAccess('demo.app', 'location') !== false) problems.push('没授权的访问竟然放行');
        const asked = t.requestPermission('demo.app', 'location', true);
        if (!asked.granted) problems.push('玩家同意后没放行');
        if (t.checkAccess('demo.app', 'location') !== true) problems.push('同意后查权限还是不放行');
        t.revokePermission('demo.app', 'location');
        if (t.checkAccess('demo.app', 'location') !== false) problems.push('收回后查权限还在放行');
        p.sandbox = { problems, checked: 4, probes: 4 };
    } catch (_e) { p.sandbox = null; }
    try {
        const problems = [];
        const t = new AppSandboxPermissionMatrix();
        t.setPermission('demo.app', 'CAMERA', 'denied');
        const denied = t.checkAndEnforce('demo.app', 'CAMERA', { photo: 'x' });
        if (!denied || denied.allowed !== false) problems.push('设为拒绝后竟然放行');
        if (!denied || denied.reason !== 'PERMISSION_DENIED') problems.push('拒绝时没说清拒因');
        t.setPermission('demo.app', 'LOCATION', 'granted');
        const granted = t.checkAndEnforce('demo.app', 'LOCATION', { lat: 1 });
        if (!granted || granted.allowed !== true) problems.push('设为允许后还是不放行');
        p.matrix = { problems, checked: 3, probes: 3 };
    } catch (_e) { p.matrix = null; }
    try {
        const problems = [];
        const t = new DeadManSwitchDigitalVault(1000);
        const letter = t.depositSealedLetter('玩家', '告别信', '内容', 'OFFLINE_TIMEOUT');
        if (!letter || letter.status !== 'SEALED') problems.push('封存后状态不是 SEALED');
        const calm = t.checkSwitchState(Date.now());
        if (!calm || calm.deadManSwitchTriggered !== false) problems.push('心跳新鲜时竟然就触发了');
        const late = t.checkSwitchState(Date.now() + 5000);
        if (!late || late.deadManSwitchTriggered !== true) problems.push('超时后竟然没触发');
        if (t.getTriggeredLetters().length !== 1) problems.push('已触发密信计数不是 1');
        p.deadman = { problems, checked: 4, letters: 1 };
    } catch (_e) { p.deadman = null; }
    try {
        const problems = [];
        const t = new DuressPrivacyVaultDisguise('1314', '0000');
        if (t.isDisguiseActive() !== false) problems.push('刚构造就已在伪装空间');
        t.authenticate('0000');
        if (t.isDisguiseActive() !== true) problems.push('输胁迫密码后没进伪装空间');
        t.authenticate('1314');
        if (t.isDisguiseActive() !== false) problems.push('输真密码后没退回主空间');
        p.duress = { problems, checked: 3, probes: 3 };
    } catch (_e) { p.duress = null; }
    return p;
}
export function securityPassReadings(raw) {
    const collected = collectOf(securityPassProbes());
    const merged = Object.assign({}, SE_DEFAULTS, (raw && typeof raw === 'object') ? raw : {});
    const filtered = filterOf(rowsOf(collected), merged);
    const page = sliceOf(filtered.rows, merged.page, merged.size);
    return {
        collected, filtered, page,
        query: filtered.query, rejected: filtered.rejected, truncated: filtered.truncated,
        groups: groupOf(filtered.rows),
        receipt: receiptOf(collected),
        live: {
            granted: live.interceptor ? live.interceptor.grantedRegistry.size : 0,
            sealed: live.vault ? live.vault.sealedLetters.length : 0,
            disguise: live.duress ? live.duress.isDisguiseActive() === true : false,
        },
    };
}
export function exportSecurityPass(raw) {
    try { return exportSePassOf(collectOf(securityPassProbes()), raw || {}); }
    catch (_e) { return { ok: false, text: '', json: null }; }
}
export function securityPassStanding() {
    try {
        const r = sePassSurfaceCheck();
        return { ok: r.problems.length === 0, problems: r.problems, checks: r.checks };
    } catch (_e) { return { ok: false, problems: ['thrown'], checks: 0 }; }
}
/** 八个按钮的真动作：只改本会话内存里的那几条。 */
export function securityPassAct(act) {
    const st = state();
    if (act === 'apply') { st.keyword = String(st.pendingKw || ''); st.source = String(st.pendingSource || ''); st.page = 1; st.exported = null; return '筛好了'; }
    if (act === 'clear') { st.keyword = ''; st.source = ''; st.page = 1; st.exported = null; return '条件清了'; }
    if (act === 'export') { st.exported = exportSecurityPass(st); return st.exported.ok ? '导出好了' : '没读数可导'; }
    if (act === 'prev') { st.page = Math.max(1, Number(st.page) - 1); return '上一页'; }
    if (act === 'next') { st.page = Number(st.page) + 1; return '下一页'; }
    if (act === 'grant') {
        interceptor().requestPermission('demo.app', 'location', true);
        return interceptor().checkAccess('demo.app', 'location') ? '已授权放行 demo.app 的定位' : '没授上';
    }
    if (act === 'revoke') { interceptor().revokePermission('demo.app', 'location'); return '已收回 demo.app 的定位授权'; }
    if (act === 'deny') { matrix().setPermission('demo.app', 'CAMERA', 'denied'); return '已把 demo.app 的相机设为拒绝（越权时给伪装数据）'; }
    if (act === 'letter') {
        const letter = vault().depositSealedLetter('玩家', '告别信', '（本会话试封一封）', 'OFFLINE_TIMEOUT');
        const r = vault().checkSwitchState(Date.now());
        return (letter && letter.status === 'SEALED') ? ('封存了 1 封密信 · 现在心跳正常（' + String(r.deadManSwitchTriggered === true) + '）') : '没封上';
    }
    if (act === 'disguise') { duress().authenticate('0000'); return duress().isDisguiseActive() ? '已切到胁迫伪装空间' : '没切过去'; }
    if (act === 'master') { duress().authenticate('1314'); return duress().isDisguiseActive() ? '还在伪装空间' : '已退回主空间'; }
    return '';
}
/** 第二遍读数卡（接在安全体检卡下面，只在设置 App 内）。 */
export function securityPassHtml() {
    const st = state();
    let r = null;
    try { r = securityPassReadings(st); } catch (_e) { return ''; }
    if (!r) return '';
    let h = '<div class="yzp-se-pass" data-se-pass-card="1">';
    h += '<div class="setting-section-title">\u{1f6e1} 沙盒与密信第二遍读数</div>';
    h += '<div class="setting-desc yzp-se-pass-receipt is-' + esc(r.receipt.state) + '">' + esc(r.receipt.line) + '</div>';
    h += '<div class="yzp-se-pass-sources">';
    for (const s of r.collected.sources) {
        const line = s.present ? ('检查 ' + String(s.checked) + ' · 问题 ' + String(s.problemCount)) : '没取到读数';
        h += '<div class="yzp-se-pass-src' + (s.present ? '' : ' is-miss') + '"><b>' + esc(s.label) + '</b><span>' + esc(line) + '</span></div>';
    }
    h += '</div>';
    h += '<div class="yzp-se-pass-row">';
    h += '<input class="yzp-se-pass-input" data-se-pass-in="kw" placeholder="按关键词筛问题" value="' + esc(st.keyword) + '" />';
    h += '<select class="yzp-se-pass-input" data-se-pass-in="source"><option value="">全部来源</option>';
    for (const s of r.collected.sources) {
        h += '<option value="' + esc(s.id) + '"' + (st.source === s.id ? ' selected' : '') + '>' + esc(s.label) + '</option>';
    }
    h += '</select>';
    h += '<button type="button" class="yzp-se-pass-btn" data-se-pass="apply">筛</button>';
    h += '<button type="button" class="yzp-se-pass-btn" data-se-pass="clear">清条件</button>';
    h += '<button type="button" class="yzp-se-pass-btn" data-se-pass="export">导出</button>';
    h += '</div>';
    if (r.page.total > 0) {
        h += '<div class="yzp-se-pass-list">';
        for (const it of r.page.items) {
            h += '<div class="yzp-se-pass-item"><span>' + esc(it.sourceLabel) + ' #' + esc(it.index) + '</span>' + esc(it.text) + '</div>';
        }
        h += '</div>';
    } else {
        h += '<div class="setting-desc yzp-se-pass-note">这一页没有待修条目（共 ' + esc(r.page.total) + ' 条）。</div>';
    }
    h += '<div class="yzp-se-pass-row">';
    h += '<button type="button" class="yzp-se-pass-btn" data-se-pass="prev">上一页</button>';
    h += '<span class="setting-desc yzp-se-pass-note">第 ' + esc(r.page.page) + '/' + esc(r.page.pages) + ' 页 · 共 ' + esc(r.page.total) + ' 条</span>';
    h += '<button type="button" class="yzp-se-pass-btn" data-se-pass="next">下一页</button>';
    h += '</div>';
    h += '<div class="yzp-se-pass-row">';
    for (const g of r.groups.bySource) {
        h += '<span class="yzp-se-pass-chip">' + esc(g.label) + ' ' + esc(g.count) + '</span>';
    }
    h += '</div>';
    h += '<div class="yzp-se-pass-row">';
    h += '<button type="button" class="yzp-se-pass-btn" data-se-pass="grant">授权放行</button>';
    h += '<button type="button" class="yzp-se-pass-btn" data-se-pass="revoke">收回授权</button>';
    h += '<button type="button" class="yzp-se-pass-btn" data-se-pass="deny">相机设拒绝</button>';
    h += '<button type="button" class="yzp-se-pass-btn" data-se-pass="letter">封一封密信</button>';
    h += '<button type="button" class="yzp-se-pass-btn" data-se-pass="disguise">切胁迫空间</button>';
    h += '<button type="button" class="yzp-se-pass-btn" data-se-pass="master">退回主空间</button>';
    h += '</div>';
    h += '<div class="setting-desc yzp-se-pass-note">本会话现场：已授权应用 ' + esc(r.live.granted) + ' 个 · 已封密信 ' + esc(r.live.sealed) + ' 封 · 伪装空间' + (r.live.disguise ? '开着' : '关着') + '</div>';
    if (st.note) h += '<div class="setting-desc yzp-se-pass-note">' + esc(st.note) + '</div>';
    if (st.exported && st.exported.ok) h += '<pre class="yzp-se-pass-export">' + esc(st.exported.text) + '</pre>';
    try {
        const stg = securityPassStanding();
        h += '<div class="setting-desc yzp-se-pass-note">面自检：' + (stg.ok ? ('通过（' + esc(stg.checks) + ' 条）') : ('未通过（' + esc((stg.problems || []).join('；')) + '）')) + '</div>';
    } catch (_e2) { }
    h += '</div>';
    return h;
}
/** 绑定第二遍卡上的按钮：只重画整页（设置 App 自己会 render）。 */
export function bindSecurityPassEvents(section, app) {
    if (!section || typeof section.addEventListener !== 'function') return;
    if (section.dataset.sePassBound === 'true') return;
    section.dataset.sePassBound = 'true';
    section.addEventListener('click', (e) => {
        const btn = e.target && e.target.closest ? e.target.closest('[data-se-pass]') : null;
        if (!btn) return;
        e.preventDefault();
        e.stopPropagation();
        const st = state();
        const kw = section.querySelector('[data-se-pass-in="kw"]');
        const src = section.querySelector('[data-se-pass-in="source"]');
        st.pendingKw = kw && kw.value ? String(kw.value) : '';
        st.pendingSource = src && src.value ? String(src.value) : '';
        st.note = securityPassAct(String(btn.dataset.sePass || ''));
        if (app && typeof app.render === 'function') app.render();
    });
}
export default { securityPassProbes, securityPassReadings, exportSecurityPass, securityPassStanding, securityPassAct, securityPassHtml, bindSecurityPassEvents };
