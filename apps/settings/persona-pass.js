/* ============================================================
 * apps/settings/persona-pass.js — R29-PP1「分身空间四源第二遍面」（挂设置 App，不新增 App）
 * ------------------------------------------------------------
 * 【为何不新建 App】分身空间是 config 层的引擎，不是一张屏。读数卡接在「设置 ·
 *   安全与隐私」面板，与 R29-SE1 同一宿主。
 * 【四条曾零调用的方法】createPersonaSpace / unlockAndSwitchSpace /
 *   triggerCamouflagePanic / isAppVisibleInCurrentSpace。
 * 【探针只走用完即弃的临时实例】真实例一字不动。
 * ============================================================ */
import { ParallelPersonaSpaces, DEFAULT_SPACE_ID } from '../../config/parallel-persona-spaces.js';
import {
    PP_DEFAULTS, PP_LIMITS, collectOf, rowsOf, filterOf, groupOf, sliceOf, receiptOf,
    exportOf as exportPpPassOf, selfCheck as ppPassSurfaceCheck,
} from '../../config/pp-face.js';
const esc = (v) => String(v === null || v === undefined ? '' : v)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&#34;').replace(/'/g, '&#39;');
let live = null;
function sys() { if (!live) live = new ParallelPersonaSpaces(); return live; }
let passState = { source: '', keyword: '', page: 1, size: 6, exported: null, note: '' };
function state() { return passState; }
/** 四源读数探针：每条都在临时实例上跑。 */
export function personaPassProbes() {
    const p = { space: null, unlock: null, panic: null, visible: null };
    try {
        const problems = [];
        const t = new ParallelPersonaSpaces();
        let threw = false;
        try { t.createPersonaSpace({ name: '', pin: '' }); } catch (_e) { threw = true; }
        if (!threw) problems.push('缺 name/pin 竟然也建出了空间');
        const sp = t.createPersonaSpace({ name: '副号', pin: '2468', hiddenAppIds: ['wechat'] });
        if (!sp || String(sp.id || '').indexOf('space_') !== 0) problems.push('新空间 id 不是 space_ 开头');
        if (!sp || sp.isPrivate !== true) problems.push('新空间没标成私密');
        if (!sp || !Array.isArray(sp.hiddenAppIds) || sp.hiddenAppIds.indexOf('wechat') < 0) problems.push('新空间没记住隐藏应用');
        p.space = { problems, checked: 4, spaces: t.spaces.size - 1 };
    } catch (_e) { p.space = null; }
    try {
        const problems = [];
        const t = new ParallelPersonaSpaces();
        const sp = t.createPersonaSpace({ name: '副号', pin: '2468' });
        const bad = t.unlockAndSwitchSpace('0000');
        if (!bad || bad.success !== false) problems.push('错 PIN 竟然切成功');
        if (!bad || bad.reason !== 'INVALID_PIN') problems.push('错 PIN 没说清拒因');
        const ok = t.unlockAndSwitchSpace('2468');
        if (!ok || ok.success !== true || !ok.space || ok.space.id !== sp.id) problems.push('对 PIN 没切到新空间');
        if (t.getActiveSpace().id !== sp.id) problems.push('切完当前空间不是新空间');
        p.unlock = { problems, checked: 4, probes: 4 };
    } catch (_e) { p.unlock = null; }
    try {
        const problems = [];
        const t = new ParallelPersonaSpaces();
        const sp = t.createPersonaSpace({ name: '副号', pin: '2468' });
        t.unlockAndSwitchSpace('2468');
        if (t.getActiveSpace().id !== sp.id) problems.push('前置断言没过：还没切进分身空间');
        const r = t.triggerCamouflagePanic();
        if (!r || r.success !== true) problems.push('紧急伪装没报成功');
        if (!r || !r.activeSpace || r.activeSpace.id !== DEFAULT_SPACE_ID) problems.push('紧急伪装没退回主空间');
        if (t.getActiveSpace().id !== DEFAULT_SPACE_ID) problems.push('紧急伪装后当前空间还在分身');
        p.panic = { problems, checked: 3, probes: 3 };
    } catch (_e) { p.panic = null; }
    try {
        const problems = [];
        const t = new ParallelPersonaSpaces();
        t.createPersonaSpace({ name: '副号', pin: '2468', hiddenAppIds: ['wechat', 'weibo'] });
        if (t.isAppVisibleInCurrentSpace('wechat') !== true) problems.push('主空间下竟然把微信藏了');
        t.unlockAndSwitchSpace('2468');
        if (t.isAppVisibleInCurrentSpace('wechat') !== false) problems.push('分身空间下微信竟然可见');
        if (t.isAppVisibleInCurrentSpace('diary') !== true) problems.push('分身空间下没列进隐藏的日记竟然也看不见');
        p.visible = { problems, checked: 3, probes: 3 };
    } catch (_e) { p.visible = null; }
    return p;
}
export function personaPassReadings(raw) {
    const collected = collectOf(personaPassProbes());
    const merged = Object.assign({}, PP_DEFAULTS, (raw && typeof raw === 'object') ? raw : {});
    const filtered = filterOf(rowsOf(collected), merged);
    const page = sliceOf(filtered.rows, merged.page, merged.size);
    const cur = sys().getActiveSpace();
    return {
        collected, filtered, page,
        query: filtered.query, rejected: filtered.rejected, truncated: filtered.truncated,
        groups: groupOf(filtered.rows),
        receipt: receiptOf(collected),
        live: {
            spaces: sys().spaces.size,
            active: String(cur && cur.name ? cur.name : ''),
            isDefault: cur && cur.id === DEFAULT_SPACE_ID,
            wechatVisible: sys().isAppVisibleInCurrentSpace('wechat') === true,
        },
    };
}
export function exportPersonaPass(raw) {
    try { return exportPpPassOf(collectOf(personaPassProbes()), raw || {}); }
    catch (_e) { return { ok: false, text: '', json: null }; }
}
export function personaPassStanding() {
    try {
        const r = ppPassSurfaceCheck();
        return { ok: r.problems.length === 0, problems: r.problems, checks: r.checks };
    } catch (_e) { return { ok: false, problems: ['thrown'], checks: 0 }; }
}
/** 九个按钮的真动作：只改本会话内存里的空间。 */
export function personaPassAct(act) {
    const st = state();
    if (act === 'apply') { st.keyword = String(st.pendingKw || ''); st.source = String(st.pendingSource || ''); st.page = 1; st.exported = null; return '筛好了'; }
    if (act === 'clear') { st.keyword = ''; st.source = ''; st.page = 1; st.exported = null; return '条件清了'; }
    if (act === 'export') { st.exported = exportPersonaPass(st); return st.exported.ok ? '导出好了' : '没读数可导'; }
    if (act === 'prev') { st.page = Math.max(1, Number(st.page) - 1); return '上一页'; }
    if (act === 'next') { st.page = Number(st.page) + 1; return '下一页'; }
    if (act === 'space') {
        const s = sys();
        const sp = s.createPersonaSpace({ name: '分身' + String(s.spaces.size), pin: String(2468), hiddenAppIds: ['wechat', 'weibo'] });
        return sp ? ('建了一个分身空间（现在 ' + String(s.spaces.size) + ' 个）') : '没建成';
    }
    if (act === 'unlock') {
        const r = sys().unlockAndSwitchSpace('2468');
        return r && r.success ? ('已切到「' + String(r.space.name) + '」') : '没切过去（PIN 对不上）';
    }
    if (act === 'panic') { const r = sys().triggerCamouflagePanic(); return r && r.success ? '已紧急伪装退回主空间' : '伪装没生效'; }
    if (act === 'visible') {
        const s = sys();
        return s.isAppVisibleInCurrentSpace('wechat') ? '当前空间下微信可见' : '当前空间下微信被藏起来了';
    }
    return '';
}
/** 第二遍读数卡（接在安全体检卡下面）。 */
export function personaPassHtml() {
    const st = state();
    let r = null;
    try { r = personaPassReadings(st); } catch (_e) { return ''; }
    if (!r) return '';
    let h = '<div class="yzp-pp-pass" data-pp-pass-card="1">';
    h += '<div class="setting-section-title">\u{1f3ad} 分身空间第二遍读数</div>';
    h += '<div class="setting-desc yzp-pp-pass-receipt is-' + esc(r.receipt.state) + '">' + esc(r.receipt.line) + '</div>';
    h += '<div class="yzp-pp-pass-sources">';
    for (const s of r.collected.sources) {
        const line = s.present ? ('检查 ' + String(s.checked) + ' · 问题 ' + String(s.problemCount)) : '没取到读数';
        h += '<div class="yzp-pp-pass-src' + (s.present ? '' : ' is-miss') + '"><b>' + esc(s.label) + '</b><span>' + esc(line) + '</span></div>';
    }
    h += '</div>';
    h += '<div class="yzp-pp-pass-row">';
    h += '<input class="yzp-pp-pass-input" data-pp-pass-in="kw" placeholder="按关键词筛问题" value="' + esc(st.keyword) + '" />';
    h += '<select class="yzp-pp-pass-input" data-pp-pass-in="source"><option value="">全部来源</option>';
    for (const s of r.collected.sources) {
        h += '<option value="' + esc(s.id) + '"' + (st.source === s.id ? ' selected' : '') + '>' + esc(s.label) + '</option>';
    }
    h += '</select>';
    h += '<button type="button" class="yzp-pp-pass-btn" data-pp-pass="apply">筛</button>';
    h += '<button type="button" class="yzp-pp-pass-btn" data-pp-pass="clear">清条件</button>';
    h += '<button type="button" class="yzp-pp-pass-btn" data-pp-pass="export">导出</button>';
    h += '</div>';
    if (r.page.total > 0) {
        h += '<div class="yzp-pp-pass-list">';
        for (const it of r.page.items) {
            h += '<div class="yzp-pp-pass-item"><span>' + esc(it.sourceLabel) + ' #' + esc(it.index) + '</span>' + esc(it.text) + '</div>';
        }
        h += '</div>';
    } else {
        h += '<div class="setting-desc yzp-pp-pass-note">这一页没有待修条目（共 ' + esc(r.page.total) + ' 条）。</div>';
    }
    h += '<div class="yzp-pp-pass-row">';
    h += '<button type="button" class="yzp-pp-pass-btn" data-pp-pass="prev">上一页</button>';
    h += '<span class="setting-desc yzp-pp-pass-note">第 ' + esc(r.page.page) + '/' + esc(r.page.pages) + ' 页 · 共 ' + esc(r.page.total) + ' 条</span>';
    h += '<button type="button" class="yzp-pp-pass-btn" data-pp-pass="next">下一页</button>';
    h += '</div>';
    h += '<div class="yzp-pp-pass-row">';
    for (const g of r.groups.bySource) {
        h += '<span class="yzp-pp-pass-chip">' + esc(g.label) + ' ' + esc(g.count) + '</span>';
    }
    h += '</div>';
    h += '<div class="yzp-pp-pass-row">';
    h += '<button type="button" class="yzp-pp-pass-btn" data-pp-pass="space">建个分身空间</button>';
    h += '<button type="button" class="yzp-pp-pass-btn" data-pp-pass="unlock">输 PIN 切空间</button>';
    h += '<button type="button" class="yzp-pp-pass-btn" data-pp-pass="panic">紧急伪装</button>';
    h += '<button type="button" class="yzp-pp-pass-btn" data-pp-pass="visible">查微信可见性</button>';
    h += '</div>';
    h += '<div class="setting-desc yzp-pp-pass-note">本会话现场：空间 ' + esc(r.live.spaces) + ' 个 · 当前「' + esc(r.live.active) + '」' + (r.live.isDefault ? '（主空间）' : '（分身）') + ' · 微信' + (r.live.wechatVisible ? '可见' : '已隐藏') + '</div>';
    if (st.note) h += '<div class="setting-desc yzp-pp-pass-note">' + esc(st.note) + '</div>';
    if (st.exported && st.exported.ok) h += '<pre class="yzp-pp-pass-export">' + esc(st.exported.text) + '</pre>';
    try {
        const stg = personaPassStanding();
        h += '<div class="setting-desc yzp-pp-pass-note">面自检：' + (stg.ok ? ('通过（' + esc(stg.checks) + ' 条）') : ('未通过（' + esc((stg.problems || []).join('；')) + '）')) + '</div>';
    } catch (_e2) { }
    h += '</div>';
    return h;
}
/** 绑定第二遍卡上的按钮。 */
export function bindPersonaPassEvents(section, app) {
    if (!section || typeof section.addEventListener !== 'function') return;
    if (section.dataset.ppPassBound === 'true') return;
    section.dataset.ppPassBound = 'true';
    section.addEventListener('click', (e) => {
        const btn = e.target && e.target.closest ? e.target.closest('[data-pp-pass]') : null;
        if (!btn) return;
        e.preventDefault();
        e.stopPropagation();
        const st = state();
        const kw = section.querySelector('[data-pp-pass-in="kw"]');
        const src = section.querySelector('[data-pp-pass-in="source"]');
        st.pendingKw = kw && kw.value ? String(kw.value) : '';
        st.pendingSource = src && src.value ? String(src.value) : '';
        st.note = personaPassAct(String(btn.dataset.ppPass || ''));
        if (app && typeof app.render === 'function') app.render();
    });
}
export default { personaPassProbes, personaPassReadings, exportPersonaPass, personaPassStanding, personaPassAct, personaPassHtml, bindPersonaPassEvents };
