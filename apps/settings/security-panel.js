import { wallNow } from '../../config/time-source.js';
/* ============================================================
 * apps/settings/security-panel.js — R27-X7 安全体检面（读数 / 去修 / 按天历史）
 * ------------------------------------------------------------
 * 【本轮治的病】`_securityFaceHtml()` 早先读 `window.VirtualPhone.security.{duressState,fileState}`，
 *   而那个挂点**全仓从未被赋值**（真源是 `config/device-runtime.js` 的 `device_runtime_v1`）。
 *   于是无论用户做过什么，页面都回落到 `createInitial*` 的「刚开机」默认值 ——
 *   一张写着「已设 4 位密码」的卡，背后没有任何一次真实写入。这是本仓最贵的那族：
 *   不报错、不崩溃、只错读数。
 *
 * 【本文件三件事，一件不多】
 *   ① 读数：`readSecurityStates()`（device-runtime 的唯一读面）→ `securityFace` → `securityScoreFace`；
 *   ② 去修：每条读得到的项给一个**真动作**（`securityFixFor` / `applySecurityFix`），
 *      没有可执行修法的项（空的保险库、已擦除、派生项）**不给按钮**，而不是给个点了没用的；
 *   ③ 历史：`recordSecurityCheck` 按天留点（读不到不留点），`securityHistoryFace` 折趋势。
 *
 * 【为什么 HTML 不在 settings-app.js 里拼】主文件已有行数天花板（逐文件棘轮只降不涨）。
 *   面板整段搬出来，主文件只留一行委派 —— 与 R27-O17 的十二个分区同一条纪律。
 * ============================================================ */
'use strict';
import { securityFace, confirmTextOf, panicWipePreview } from './security-face.js';
import { securityScoreFace, securityScoreSelfCheck } from './security-score-face.js';
import { recordSecurityCheck, securityHistoryFace, SECURITY_HISTORY_KEY } from './security-history.js';
import {
    readSecurityStates, securityFixCatalog, securityFixFor, applySecurityFix,
} from '../../config/device-runtime.js';
import { phoneConfirm, phonePrompt, phoneNotice } from '../../config/phone-feedback.js';
/* [R29-SE1] 沙盒权限/密信/胁迫伪装的第二遍读数卡：挂在本面板下，不新增 App 。 */
import { securityPassHtml, bindSecurityPassEvents } from './security-pass.js';
/* [R29-PP1] 分身空间四源第二遍卡：同一宿主（设置·安全面板），仍不新增 App。 */
import { personaPassHtml, bindPersonaPassEvents } from './persona-pass.js';
const esc = (v) => String(v === null || v === undefined ? '' : v)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&#34;').replace(/'/g, '&#39;');
/** 分数环用的档位色（只有三档；未知不给色）。 */
const TIER_TONE = Object.freeze({ '安全': 'ok', '有隐患': 'warn', '危险': 'bad' });
/**
 * 取一份完整的安全快照（只读；`recordHistory` 为 true 时顺带记今天的点）。
 */
export function readSecuritySnapshot(storage, recordHistory = false) {
    let raw = null;
    try {
        raw = readSecurityStates(storage);
    } catch (e) {
        raw = { ok: false, error: String(e && e.message ? e.message : e), duressState: null, fileState: null, enabled: false };
    }
    const duressState = raw && raw.duressState ? raw.duressState : null;
    const fileState = raw && raw.fileState ? raw.fileState : null;
    /* 来源必须如实说：读不到就是读不到。绝不在这里回落 `createInitial*` ——
     *   那份默认值会被读成「你自己设的」，正是本轮要治的错读数。 */
    const source = !raw || raw.ok === false
        ? ('读取抛错：' + (raw && raw.error ? raw.error : '未知'))
        : (duressState || fileState ? '剧情设备模拟（device_runtime_v1）' : '模拟未开启 · 安全状态尚未落盘');
    const face = securityFace({ duressState, fileState });
    const score = securityScoreFace(face.items);
    const preview = panicWipePreview(duressState);
    if (recordHistory && score.state === 'scored') {
        try {
            const prev = storage && typeof storage.get === 'function' ? storage.get(SECURITY_HISTORY_KEY, []) : [];
            const next = recordSecurityCheck(prev, { score: score.score, tier: score.tier }, wallNow());
            if (storage && typeof storage.set === 'function') storage.set(SECURITY_HISTORY_KEY, next, true);
        } catch (_e) { /* 历史写失败不影响读数面 */ }
    }
    let historyRows = [];
    try { historyRows = storage && typeof storage.get === 'function' ? storage.get(SECURITY_HISTORY_KEY, []) : []; } catch (_e) { historyRows = []; }
    return {
        ok: !!raw && raw.ok !== false,
        source,
        enabled: !!(raw && raw.enabled === true),
        face,
        score,
        preview,
        history: securityHistoryFace(historyRows),
        error: raw && raw.error ? String(raw.error) : ''
    };
}
/** 一天一个点的迷你柱条（无历史时如实说「还没有」）。 */
function historyHtml(history) {
    if (!history || history.state !== 'ready') {
        return '<div class="setting-desc yzp-security-history" data-security-history="empty">' + esc(history ? history.line : '') + '</div>';
    }
    const bars = history.points.map((p) => {
        const h = Math.max(2, Math.round(p.score * 0.34));
        return '<span class="yzp-security-bar" title="' + esc(p.day + ' · ' + p.score + ' 分 ' + (p.tier || ''))
            + '" style="height:' + String(h) + 'px" data-day="' + esc(p.day) + '" data-score="' + esc(p.score) + '"></span>';
    }).join('');
    return '<div class="setting-desc yzp-security-history" data-security-history="ready">'
        + '<span class="yzp-security-bars">' + bars + '</span>'
        + '<span class="yzp-security-history-line">' + esc(history.line) + '</span></div>';
}
/** 一项的修复按钮：没有可执行修法时**不出按钮**，只留一句为什么。 */
function fixHtmlFor(item, enabled) {
    const fixId = securityFixFor(item);
    if (!fixId) {
        const why = item.key === 'panic_wipe' ? '擦除不可逆，没有反向动作'
            : (item.key === 'file_vault' && item.state === 'empty' ? '还没有登记文件，没有可加密的对象'
                : (item.key === 'prompt_inject' ? '派生项，由上面几项的状态决定'
                    : (item.on === null ? '读不到状态，先开启模拟' : '')));
        return why ? '<div class="setting-desc yzp-security-nofix">' + esc(why) + '</div>' : '';
    }
    const entry = securityFixCatalog().find((c) => c.id === fixId) || null;
    if (!entry) return '';
    const disabled = entry.id === 'enable-runtime' ? '' : (enabled ? '' : ' disabled');
    return '<button type="button" class="yzp-security-fix" data-security-fix="' + esc(entry.id)
        + '" data-security-key="' + esc(item.key) + '"' + (entry.highRisk ? ' data-security-highrisk="true"' : '')
        + (disabled ? ' disabled title="先开启剧情设备模拟"' : '') + '>' + esc(entry.label) + '</button>';
}
/**
 * 整卡 HTML。`storage` 是 PhoneStorage；`opts.recordHistory` 默认 true（打开页面即记今天的点）。
 */
export function securityPanelHtml(storage, opts = {}) {
    const recordHistory = opts.recordHistory !== false;
    const snap = readSecuritySnapshot(storage, recordHistory);
    try {
        if (!securityPanelHtml._selfChecked) {
            securityPanelHtml._selfChecked = true;
            const wc = securityScoreSelfCheck();
            if (wc && wc.problems && wc.problems.length) console.warn('[RubyPhone] R27-X7 安全评分自检未过：', wc.problems);
        }
    } catch (_e) { /* 自检失败不阻断渲染 */ }
    const { face, score, preview, history } = snap;
    const rows = face.items.map((it) => {
        const tone = it.on === null ? 'unknown' : (it.on ? 'on' : 'off');
        const confirm = confirmTextOf(it);
        return '<div class="setting-item yzp-security-row" data-security-key="' + esc(it.key)
            + '" data-security-state="' + esc(tone) + '">'
            + '<div class="setting-label">' + esc(it.label) + '<span class="yzp-security-risk">' + esc(it.risk) + '风险</span></div>'
            + '<div class="setting-value"><span class="yzp-security-line">' + esc(it.stateText) + '</span></div>'
            + '<div class="setting-desc yzp-security-why">' + esc(it.why || ('关掉会发生什么：' + it.consequence)) + '</div>'
            + (confirm ? '<div class="setting-desc yzp-security-confirm">' + esc(confirm) + '</div>' : '')
            + fixHtmlFor(it, snap.enabled)
            + '</div>';
    }).join('');
    const tone = TIER_TONE[score.tier] || 'unknown';
    /* 整页读不到时，页面上必须有一个**真能点**的下一步，而不是一句「先开启模拟」。
     *   这个按钮不挂在哪一项上（它的来源是「一条都没落盘」），故单独出一行。 */
    const boot = snap.enabled ? '' : ('<div class="setting-item yzp-security-boot">'
        + '<div class="setting-label">还没开启剧情设备模拟</div>'
        + '<div class="setting-desc">安全状态未落盘，上面每一项都读不到（不是「全都没开」）。开启后才会写入本会话的真实安全状态。</div>'
        + '<button type="button" class="yzp-security-fix" data-security-fix="enable-runtime">开启剧情设备模拟</button>'
        + '</div>');
    return '<div class="setting-section yzp-settings-security-face" data-security-source="' + esc(snap.source) + '">'
        + '<div class="setting-section-title">\u{1f512} 安全与隐私</div>'
        + '<div class="setting-desc yzp-security-score" data-security-score="' + esc(score.state)
        + '" data-security-tier="' + esc(tone) + '">' + esc(score.line) + '</div>'
        + historyHtml(history)
        + boot
        + rows
        + '<div class="setting-desc yzp-security-panic">' + esc(preview.text) + '</div>'
        + '<div class="setting-desc yzp-security-sum">' + esc(face.line)
        + (face.summary ? (' · ' + esc(face.summary)) : '')
        + ' · 状态来源：' + esc(snap.source) + '</div>'
        + securityPassHtml()
        + personaPassHtml()
        + '</div>';
}
/**
 * 绑定「去修」按钮：只重画这一张卡，不动整页（保住滚动位置与折叠态）。
 * 高风险动作（关掉锁屏 / 胁迫码 / 胁迫指纹）先过一次确认，文案来自内核 `consequence`。
 */
export function bindSecurityPanelEvents(root, app) {
    const host = root && typeof root.querySelector === 'function' ? root : null;
    if (!host) return;
    const section = host.querySelector('.yzp-settings-security-face');
    if (!section) return;
    if (section.dataset.securityBound === 'true') return;
    section.dataset.securityBound = 'true';
    const storage = app && app.storage ? app.storage : null;
    section.addEventListener('click', async (e) => {
        const btn = e.target && e.target.closest ? e.target.closest('[data-security-fix]') : null;
        if (!btn || btn.disabled) return;
        e.preventDefault();
        e.stopPropagation();
        const fixId = String(btn.dataset.securityFix || '');
        const key = String(btn.dataset.securityKey || '');
        if (!fixId) return;
        if (btn.dataset.securityHighrisk === 'true') {
            const snap = readSecuritySnapshot(storage, false);
            const item = snap.face.items.find((i) => i.key === key) || null;
            const text = item ? (confirmTextOf(item) || ('确认关闭「' + item.label + '」？' + item.consequence)) : '确认执行这一项？';
            const ok = await Promise.resolve(phoneConfirm(text));
            if (!ok) return;
        }
        const params = {};
        if (fixId === 'lockscreen-on' || fixId === 'duress-pin-on') {
            const label = fixId === 'lockscreen-on' ? '锁屏密码' : '胁迫暗码';
            const given = await Promise.resolve(phonePrompt('设置' + label + '（4~8 位数字，留空用默认）', ''));
            if (given === null) return;
            if (String(given).trim()) {
                if (fixId === 'lockscreen-on') params.normalPin = String(given).trim();
                else params.duressPin = String(given).trim();
            }
        }
        const result = applySecurityFix(storage, fixId, params);
        if (result.ok) phoneNotice('安全体检', '已更新：' + fixId);
        else phoneNotice('安全体检', '未完成：' + result.error);
        if (app && typeof app.render === 'function') app.render();
    });
    bindSecurityPassEvents(section, app);
    bindPersonaPassEvents(section, app);
}
export default { readSecuritySnapshot, securityPanelHtml, bindSecurityPanelEvents };
