/**
 * apps/settings/settings-views/notification.js — [R27-O17] 设置页「通知页（通知分级 / 快捷面板）」页的视图层
 *
 * 【这层真做的事】把 `settings-app.js` 里这一页的 `render*Section()` **整函数体逐字搬过来**：
 *   原实现里的 `this.` 逐字换成前置形参 `__app.`，其余字节不动。
 *   主文件只留同名方法做一行委派 —— 调用点、签名、返回串全不变。
 *
 * 【为什么形参叫 __app 而不是 app】函数体里本来就有叫 `app` 的局部变量
 *   （如 `APPS.map((app, index) => …)`），用具名形参会把它遮掉 —— 实测踩到：
 *   整页渲染当场 `Cannot read properties of undefined (reading getAppIcon)`。
 *   双下划线前缀在本仓是全仓无冲突的命名，故用它。
 *
 * 【搬没搬坏谁说了算】字节对拍：tests/_settings_sections_probe.mjs 取数、
 *   tests/audit/settings_sections_baseline.json 存**改前**基线，二者逐字节相同才算过。
 *
 * 【边界】本层只**拼 HTML 串**，不绑事件、不读时钟；读 storage 一律经 `__app.storage`。
 */
import { NOTIFY_TIERS, TIER_TABLE, notifyTierText, readDndSchedule, summarizeReceipts } from '../../../config/notify-tiers.js';
import { isDndOn } from '../../../config/system-controls.js';
import { readKeyBindings, shortcutRows, shortcutText } from '../../../config/keyboard-map.js';

/* 自 settings-app.js 原文搬出（renderNotifyTierSection）：签名只多一个前置的 __app */
export function renderNotifyTierSection(__app) {
        const sched = readDndSchedule(__app.storage);
        const dndOn = isDndOn(__app.storage);
        const stateLine = notifyTierText({ schedule: sched, rows: [] });
        const raw = (typeof window !== 'undefined') ? window.VirtualPhone?._notifyReceipts : null;
        const receipt = summarizeReceipts(Array.isArray(raw) ? raw : null, { hours: 24 });
        /* 只生成 option：<select> 的 id 必须是**字面量**写在模板里，
         *   否则「设置页有哪些真控件」的扫描面认不到它（v4108 C1 覆盖率门）。 */
        const hourOptions = (value) => {
            const opts = [];
            for (let h = 0; h < 24; h += 1) {
                opts.push('<option value="' + h + '"' + (h === value ? ' selected' : '') + '>'
                    + String(h).padStart(2, '0') + ':00</option>');
            }
            return opts.join('');
        };
        const tierRows = NOTIFY_TIERS.map((id) => {
            const t = TIER_TABLE[id];
            return `<div class="setting-item" style="padding: 6px 0; border-bottom: 1px dashed var(--lt-line, rgba(15, 23, 42, 0.10));">
                    <div style="font-size: 13px; color: var(--lt-text-1, #0f172a);">${__app._escapeHtml(t.label)}档
                        <span style="font-size: 13px; color: var(--lt-text-3, #5b6a80);">（${t.banner ? '弹横幅' : '不弹横幅'} · 进中心）</span></div>
                    <div style="font-size: 13px; color: var(--lt-text-2, #3f4d63); margin-top: 2px; line-height: 1.5;">${__app._escapeHtml(t.note)}</div>
                </div>`;
        }).join('');
        const receiptLine = receipt.face === 'unreadable'
            ? '回执读不到（宿主未挂挡下账）—— 不等于「什么都没挡」'
            : receipt.line;
        return `
            <div class="setting-section" data-notify-tier-section="1" style="margin: 12px 0 8px; padding: 10px 12px;">
                <div class="setting-item" style="padding: 4px 0 8px; border-bottom: 1px solid var(--lt-line, rgba(15, 23, 42, 0.10)); margin-bottom: 8px;">
                    <div style="font-size: 13px; font-weight: 600; color: var(--lt-text-1, #0f172a);">通知分级与免打扰</div>
                    <div data-notify-tier-state style="font-size: 13px; color: var(--lt-text-2, #3f4d63); margin-top: 2px;">${__app._escapeHtml(stateLine)}</div>
                </div>
                ${tierRows}
                <div class="setting-item" style="display: flex; align-items: center; justify-content: space-between; padding: 6px 0;">
                    <label for="setting-notify-dnd-enabled" style="font-size: 13px; color: var(--lt-text-1, #0f172a);">免打扰</label>
                    <input type="checkbox" id="setting-notify-dnd-enabled" data-notify-dnd="enabled" ${dndOn || sched.enabled ? 'checked' : ''}>
                </div>
                <div class="setting-item" style="display: flex; align-items: center; justify-content: space-between; padding: 6px 0;">
                    <label for="setting-notify-dnd-start" style="font-size: 13px; color: var(--lt-text-1, #0f172a);">时段开始</label>
                    <select id="setting-notify-dnd-start" data-notify-dnd="setting-notify-dnd-start" style="font-size: 12px; padding: 2px 6px;">${hourOptions(sched.window.start)}</select>
                </div>
                <div class="setting-item" style="display: flex; align-items: center; justify-content: space-between; padding: 6px 0;">
                    <label for="setting-notify-dnd-end" style="font-size: 13px; color: var(--lt-text-1, #0f172a);">时段结束</label>
                    <select id="setting-notify-dnd-end" data-notify-dnd="setting-notify-dnd-end" style="font-size: 12px; padding: 2px 6px;">${hourOptions(sched.window.end)}</select>
                </div>
                <div data-notify-receipt style="font-size: 13px; color: var(--lt-text-2, #3f4d63); margin-top: 6px; line-height: 1.5;">${__app._escapeHtml(receiptLine)}</div>
                <div style="font-size: 13px; color: var(--lt-text-2, #3f4d63); margin-top: 4px; line-height: 1.5;">时段内一律只进通知中心、不弹横幅（开始 23 / 结束 07 表示 23:00→次日 07:00）。</div>
            </div>`;
}

/* 自 settings-app.js 原文搬出（renderShortcutSection）：签名只多一个前置的 __app */
export function renderShortcutSection(__app) {
        const face = readKeyBindings(__app.storage);
        const rows = shortcutRows(face.bindings);
        const list = rows.map((r) => `
                <div class="setting-item" data-shortcut-row="${r.id}" style="display: flex; align-items: center; justify-content: space-between; padding: 6px 0; border-bottom: 1px dashed var(--lt-line, rgba(15, 23, 42, 0.10));">
                    <span style="font-size: 13px; color: var(--lt-text-1, #0f172a);">${__app._escapeHtml(r.label)}</span>
                    <span style="display: flex; align-items: center; gap: 6px;">
                        <code data-shortcut-combo="${r.id}" style="font-size: 13px; padding: 2px 6px; background: var(--lt-surface-2, #f1f5f9); border-radius: 4px; color: var(--lt-text-1, #0f172a);">${__app._escapeHtml(r.human)}</code>
                        <button type="button" data-shortcut-capture="${r.id}" style="font-size: 13px; padding: 2px 8px; border: 1px solid var(--lt-line-strong, rgba(15, 23, 42, 0.18)); border-radius: 4px; background: var(--lt-surface-1, #ffffff); color: var(--lt-text-1, #0f172a); cursor: pointer;">改键</button>
                        <button type="button" data-shortcut-reset="${r.id}" style="font-size: 13px; padding: 2px 8px; border: 1px solid var(--lt-line, rgba(15, 23, 42, 0.10)); border-radius: 4px; background: var(--lt-surface-1, #ffffff); color: var(--lt-text-2, #3f4d63); cursor: pointer;">默认</button>
                    </span>
                </div>`).join('');
        return `
            <div class="setting-section" style="margin: 12px 0 8px; padding: 10px 12px;">
                <div class="setting-item" style="padding: 4px 0 8px; border-bottom: 1px solid var(--lt-line, rgba(15, 23, 42, 0.10)); margin-bottom: 8px;">
                    <div style="font-size: 13px; font-weight: 600; color: var(--lt-text-1, #0f172a);">键盘快捷键（桌面 / 外接键盘）</div>
                    <div style="font-size: 13px; color: var(--lt-text-2, #3f4d63); margin-top: 2px;">${__app._escapeHtml(shortcutText(face))}</div>
                </div>
                ${list}
                <div data-shortcut-hint style="font-size: 13px; color: var(--lt-text-2, #3f4d63); margin-top: 6px; line-height: 1.5;">点「改键」后按下你想要的组合（必须带 Ctrl / Alt / Shift / Cmd；Esc 只给「返回」用）。冲突的键位不会生效，并会在这里如实告诉你。</div>
            </div>`;
}
