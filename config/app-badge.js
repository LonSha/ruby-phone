/* ========================================================
 *  app-badge.js — 主屏图标角标判据（P3-16）
 * --------------------------------------------------------
 *  【为什么有这一层】
 *  修前实测（phone/home-screen.js:762）：
 *      renderAppBadge(app) { return app?.badge > 0 ? `...${app.badge}...` : ''; }
 *  三个毛病都在这三行里：
 *    ① 「取不到」与「是 0」不分 —— badge 缺失、null、NaN、字符串 'abc' 全部静默变成
 *       「不显示」，与「真的没有未读」同一副脸；
 *    ② 裸 `> 0` 弱比较：字符串 '3' 能过，NaN 不能过，'abc' 也能过（'abc' > 0 为 false，侥幸），
 *       不同上限的值走不同分支 —— 判据不该靠运气；
 *    ③ 没有上限：999 条未读就把角标撑成一块砖。
 *
 *  【这一层的口径（P3-16 验收）】
 *   1. 真未读优先：通知落账层（window.VirtualPhone.notificationLog）里该 App 的未读条数
 *      是最接近「真未读数」的读数；取不到才退回 App 自己维护的 badge，并**在机读属性里
 *      标明读数来源**（data-badge-source=log|badge），不把两个来源说成一个。
 *   2. 取不到就不显示数字：源不在场 / 形态不对 ⇒ state=absent，渲染出空串，
 *      **绝不渲染 0 或 NaN**。
 *   3. 计数是「在场但为 0」⇒ state=empty，同样不画角标，但读数里能区分出这一档。
 *
 *  【诚实边界】
 *   · 只判「这个角标该显示什么数字、这个数字从哪来」，不判 App 内部是否已读；
 *   · 不写任何东西（返回都带 writesNothing），不新增存储键；
 *   · 渲染只给一个 span + data- 属性，样式仍由 CSS 负责。
 * ======================================================== */
import { numOrNull } from './num-gate.js';

/** 角标上限：超过就写 99+（不是把数字抹掉）。 */
export const BADGE_LIMIT = 99;

function isPlainObject(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/**
 * 单个 App 的真未读数。
 * @param {Object|null} host window.VirtualPhone（或假宿主）
 * @param {string} appId
 * @param {*} fallbackBadge App 自报的角标。本仓 App 注册表挂在 window.VirtualPhone 之外，
 *        假宿主读不到 host.registry，所以这一份必须由调用方传进来；
 *        传 undefined 就如实算「源不在场」，不假装有 0。
 */
export function unreadCountOf(host, appId, fallbackBadge) {
    const id = String(appId === undefined || appId === null ? '' : appId);
    const out = { appId: id, state: 'absent', count: null, source: '', reason: '', note: '', writesNothing: true };
    if (!id) {
        out.reason = 'no-app-id';
        out.note = '没有 App id，判不出角标';
        return out;
    }
    const log = isPlainObject(host) ? host.notificationLog : null;
    if (log && typeof log.list === 'function') {
        let rows = null;
        try { rows = log.list(); } catch (_e) { rows = null; }
        if (Array.isArray(rows)) {
            let unread = 0;
            for (const n of rows) {
                if (!isPlainObject(n)) continue;
                if (n.read === true) continue;
                const rowApp = String(n.appId || '') || '__sys__';
                if (rowApp !== id) continue;
                const c = numOrNull(n.count);
                unread += (c !== null && c > 0) ? c : 1;
            }
            out.state = unread > 0 ? 'ok' : 'empty';
            out.count = unread;
            out.source = 'log';
            return out;
        }
        out.reason = 'log-threw';
        out.note = '通知落账层读不出来，退回 App 自报的角标';
    }
    /* 退回 App 自己维护的 badge（它也是真实运行时写进去的，只是可能陈旧）。
     * 这一份由调用方传进来：本仓 App 注册表不在 window.VirtualPhone 下。 */
    const badge = fallbackBadge;
    if (badge === undefined || badge === null) {
        out.reason = out.reason || 'no-source';
        out.note = out.note || '两个源都不在场，不显示数字';
        return out;
    }
    const n = numOrNull(badge);
    if (n === null || n < 0) {
        out.reason = 'bad-shape';
        out.note = '角标值不是有限非负数（' + String(badge) + '），不显示数字';
        return out;
    }
    out.state = n > 0 ? 'ok' : 'empty';
    out.count = Math.floor(n);
    out.source = 'badge';
    return out;
}

/** 角标文本：超过上限写 99+，不抹掉。 */
export function badgeText(count) {
    const n = numOrNull(count);
    if (n === null || n <= 0) return '';
    return n > BADGE_LIMIT ? (String(BADGE_LIMIT) + '+') : String(Math.floor(n));
}

/**
 * 渲染一个角标。absent / empty 一律空串 —— 页面上不会出现 0 或 NaN。
 */
export function renderBadge(face, esc) {
    const escape = (typeof esc === 'function') ? esc : (v) => String(v === null || v === undefined ? '' : v);
    const f = isPlainObject(face) ? face : null;
    if (!f || f.state !== 'ok') return '';
    const text = badgeText(f.count);
    if (!text) return '';
    return '<span class="app-badge yzp-home-app-badge"'
        + ' data-badge-count="' + escape(String(f.count)) + '"'
        + ' data-badge-source="' + escape(String(f.source || '')) + '">'
        + escape(text) + '</span>';
}