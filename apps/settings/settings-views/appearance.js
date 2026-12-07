/**
 * apps/settings/settings-views/appearance.js — [R27-O17] 设置页「外观页（桌面 / 图标 / 应用名 / 时间格式 / 无障碍）」页的视图层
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
import { DEFAULT_FORMAT, readFormatSettings, timeFormatText } from '../../../config/time-format.js';
import { DEFAULT_READABILITY_SETTINGS } from '../../../config/touch-readability-baseline.js';
import { readA11yTriad } from '../../../config/a11y-triad.js';

/* 自 settings-app.js 原文搬出（renderDockConfig）：签名只多一个前置的 __app */
export function renderDockConfig(__app) {
        const APPS = __app._getDefaultAppsForCustomization();
        const customNames = __app._getCustomAppNames();

        // 获取当前配置
        let dockAppIds = ['wechat', 'weibo', 'phone', 'settings'];
        const saved = __app.storage.get('dock-apps');
        if (saved) {
            try {
                dockAppIds = JSON.parse(saved);
            } catch (e) {}
        }

        return APPS.map((app, index) => {
            const isSelected = dockAppIds.includes(app.id);
            const customIcon = __app.imageManager.getAppIcon(app.id);
            const iconImage = customIcon || app.defaultIcon;
            const displayName = __app._getAppDisplayName(app, customNames);

            return `
                <div class="dock-config-item" data-app="${app.id}" style="text-align: center; cursor: pointer;">
                    <div style="width: 40px; height: 40px; border-radius: 10px;
                                ${iconImage ? `background-image: url('${iconImage}'); background-size: contain; background-position: center; background-repeat: no-repeat; background-color: transparent;` : `background: ${app.color};`}
                                display: flex; align-items: center; justify-content: center; margin: 0 auto;
                                font-size: 20px; position: relative;
                                border: 2px solid ${isSelected ? 'var(--lt-line-strong, rgba(15, 23, 42, 0.18))' : 'transparent'};
                                box-shadow: ${isSelected ? '0 0 6px rgba(7, 193, 96, 0.5)' : 'none'};">
                        ${iconImage ? '' : app.icon}
                        ${isSelected ? '<span style="position: absolute; bottom: -2px; right: -2px; background: var(--lt-accent-soft, rgba(3, 105, 161, 0.10)); color: var(--lt-on-accent, #ffffff); width: 14px; height: 14px; border-radius: 50%; font-size: 9px; display: flex; align-items: center; justify-content: center;">✓</span>' : ''}
                    </div>
                    /* [iOS 观感 · 字号下限] 图标下的 App 名是正文的一部分，不是标注：9px 在任何机型上都读不清。 */
                                                    <div style="font-size: 12px; margin-top: 4px; color: var(--lt-text-2, #3f4d63);">${__app._escapeHtml(displayName)}</div>
                </div>
            `;
        }).join('');
}

/* 自 settings-app.js 原文搬出（renderAppIconUpload）：签名只多一个前置的 __app */
export function renderAppIconUpload(__app) {
        // 从APPS配置中获取
        const APPS = __app._getDefaultAppsForCustomization();
        const customNames = __app._getCustomAppNames();
        
        return APPS.map(app => {
            const customIcon = __app.imageManager.getAppIcon(app.id);
            const iconImage = customIcon || app.defaultIcon;
            const displayName = __app._getAppDisplayName(app, customNames);
            return `
                <div class="upload-app-icon-item" data-app="${app.id}" data-upload-icon-target="upload-icon-${app.id}" role="button" tabindex="0" style="text-align: center; position: relative; touch-action: manipulation;">
                    <div style="display: block;">
                        <div style="width: 40px; height: 40px; border-radius: 10px;
                                    ${iconImage ? `background-image: url('${iconImage}'); background-size: contain; background-position: center; background-repeat: no-repeat; background-color: transparent;` : `background: ${app.color};`}
                                    display: flex; align-items: center; justify-content: center; margin: 0 auto;
                                    font-size: 20px;">
                            ${iconImage ? '' : app.icon}
                        </div>
                        /* [iOS 观感 · 字号下限] 图标下的 App 名是正文的一部分，不是标注：9px 在任何机型上都读不清。 */
                                                    <div style="font-size: 12px; margin-top: 4px; color: var(--lt-text-2, #3f4d63);">${__app._escapeHtml(displayName)}</div>
                    </div>
                    <input type="file" id="upload-icon-${app.id}" accept="image/png, image/jpeg, image/gif, image/webp, image/svg+xml, image/*" style="position: fixed; left: -9999px; top: -9999px; width: 1px; height: 1px; opacity: 0;" class="app-icon-upload" data-app-id="${app.id}" tabindex="-1">
                </div>
            `;
        }).join('');
}

/* 自 settings-app.js 原文搬出（renderAppNameCustomization）：签名只多一个前置的 __app */
export function renderAppNameCustomization(__app) {
        const apps = __app._getDefaultAppsForCustomization();
        const customNames = __app._getCustomAppNames();
        return apps.map(app => `
            <label class="app-name-custom-row">
                <span class="app-name-custom-label">${__app._escapeHtml(app.name)}</span>
                <input class="app-name-custom-input" data-app-id="${__app._escapeHtml(app.id)}" maxlength="8" value="${__app._escapeHtml(String(customNames[app.id] || ''))}" placeholder="${__app._escapeHtml(app.name)}">
            </label>
        `).join('');
}

/* 自 settings-app.js 原文搬出（renderTimeFormatSection）：签名只多一个前置的 __app */
export function renderTimeFormatSection(__app) {
        const face = readFormatSettings(__app.storage);
        const cur = face.settings || DEFAULT_FORMAT;
        const pick = (value, label, now) => `<option value="${value}"${value === now ? ' selected' : ''}>${__app._escapeHtml(label)}</option>`;
        return `
            <div class="setting-section" data-time-format-section="1" style="margin: 12px 0 8px; padding: 10px 12px;">
                <div class="setting-item" style="padding: 4px 0 8px; border-bottom: 1px solid var(--lt-line, rgba(15, 23, 42, 0.10)); margin-bottom: 8px;">
                    <div style="font-size: 13px; font-weight: 600; color: var(--lt-text-1, #0f172a);">时间与格式</div>
                    <div data-time-format-state style="font-size: 11px; color: var(--lt-text-2, #3f4d63); margin-top: 2px;">${__app._escapeHtml(timeFormatText(face))}</div>
                </div>
                <div class="setting-item" style="display: flex; align-items: center; justify-content: space-between; padding: 6px 0;">
                    <label for="setting-time-hour-cycle" style="font-size: 13px; color: var(--lt-text-1, #0f172a);">小时制</label>
                    <select id="setting-time-hour-cycle" data-time-format="hourCycle" style="font-size: 12px; padding: 2px 6px;">
                        ${pick('h24', '24 小时制', cur.hourCycle)}${pick('h12', '12 小时制', cur.hourCycle)}
                    </select>
                </div>
                <div class="setting-item" style="display: flex; align-items: center; justify-content: space-between; padding: 6px 0;">
                    <label for="setting-time-date-style" style="font-size: 13px; color: var(--lt-text-1, #0f172a);">日期顺序</label>
                    <select id="setting-time-date-style" data-time-format="dateStyle" style="font-size: 12px; padding: 2px 6px;">
                        ${pick('ymd', '2026-11-18（年-月-日）', cur.dateStyle)}${pick('mdy', '11/18/2026（月/日/年）', cur.dateStyle)}${pick('dmy', '18/11/2026（日/月/年）', cur.dateStyle)}${pick('cn', '2026年11月18日', cur.dateStyle)}
                    </select>
                </div>
                <div class="setting-item" style="display: flex; align-items: center; justify-content: space-between; padding: 6px 0;">
                    <label for="setting-time-zone" style="font-size: 13px; color: var(--lt-text-1, #0f172a);">时区</label>
                    <select id="setting-time-zone" data-time-format="zone" style="font-size: 12px; padding: 2px 6px;">
                        ${pick('system', '跟随本机', cur.zone)}${pick('utc', 'UTC', cur.zone)}${pick('fixed', '固定偏移', cur.zone)}
                    </select>
                </div>
                <div class="setting-item" style="display: flex; align-items: center; justify-content: space-between; padding: 6px 0;">
                    <label for="setting-time-zone-offset" style="font-size: 13px; color: var(--lt-text-1, #0f172a);">固定偏移（分钟，东为正）</label>
                    <input type="number" id="setting-time-zone-offset" data-time-format="zoneOffsetMinutes" min="-840" max="840" step="15" value="${Number(cur.zoneOffsetMinutes) || 0}" style="width: 92px; font-size: 12px; padding: 2px 6px;">
                </div>
                <div data-time-format-preview style="font-size: 12px; color: var(--lt-text-1, #0f172a); margin-top: 6px; padding: 6px 8px; background: var(--lt-surface-1, #ffffff); border-radius: 6px;">${__app._escapeHtml(__app._timeFormatSampleText(cur, face))}</div>
                <div style="font-size: 11px; color: var(--lt-text-2, #3f4d63); margin-top: 6px; line-height: 1.5;">状态栏时钟、微信 / 短信会话列表、日历头部都跟随这里。诊断中心「时间格式」卡片会把 8 种组合逐格真算一遍，不是文案。固定偏移只在「固定偏移」档生效。</div>
            </div>`;
}

/* 自 settings-app.js 原文搬出（renderA11yTriadSection）：签名只多一个前置的 __app */
export function renderA11yTriadSection(__app) {
        const triad = readA11yTriad(__app.storage);
        const p = triad.profile || DEFAULT_READABILITY_SETTINGS;
        const pct = Math.round(Number(p.fontScale) * 100);
        const stateLine = triad.state === 'unreadable'
            ? ('读不到三档设置（' + String(triad.reason || '') + '）—— 当前界面显示的是兜底默认值，不是你的选择')
            : (triad.state === 'invalid'
                ? ('存了不合法的值，已回退默认：' + triad.rejected.join('、'))
                : (triad.state === 'absent' ? '还没设置过（三轴均为默认）' : '已设置'));
        return `
            <div class="setting-section" style="margin: 12px 0 8px; padding: 10px 12px;">
                <div class="setting-item" style="padding: 4px 0 8px; border-bottom: 1px solid var(--lt-line, rgba(15, 23, 42, 0.10)); margin-bottom: 8px;">
                    <div style="font-size: 13px; font-weight: 600; color: var(--lt-text-1, #0f172a);">无障碍三档</div>
                    <div style="font-size: 11px; color: var(--lt-text-2, #3f4d63); margin-top: 2px;">${__app._escapeHtml(stateLine)}</div>
                </div>
                <div class="setting-item" style="display: flex; align-items: center; justify-content: space-between; padding: 6px 0;">
                    <label for="setting-a11y-font-scale" style="font-size: 13px; color: var(--lt-text-1, #0f172a);">字号</label>
                    <span style="display: flex; align-items: center; gap: 8px;">
                        <input type="range" id="setting-a11y-font-scale" data-a11y-axis="font" min="85" max="130" step="5" value="${pct}" style="width: 120px;">
                        <span data-a11y-readout="font" style="font-size: 12px; color: var(--lt-text-2, #3f4d63); min-width: 44px; text-align: right;">${pct}%</span>
                    </span>
                </div>
                <div class="setting-item" style="display: flex; align-items: center; justify-content: space-between; padding: 6px 0;">
                    <label for="setting-a11y-reduced-motion" style="font-size: 13px; color: var(--lt-text-1, #0f172a);">减弱动效</label>
                    <input type="checkbox" id="setting-a11y-reduced-motion" data-a11y-axis="motion" ${p.reducedMotion ? 'checked' : ''}>
                </div>
                <div class="setting-item" style="display: flex; align-items: center; justify-content: space-between; padding: 6px 0;">
                    <label for="setting-a11y-high-contrast" style="font-size: 13px; color: var(--lt-text-1, #0f172a);">高对比</label>
                    <input type="checkbox" id="setting-a11y-high-contrast" data-a11y-axis="contrast" ${p.highContrast ? 'checked' : ''}>
                </div>
                <div style="font-size: 13px; color: var(--lt-text-3, #8a8a8e); line-height: 1.4;">改完立即生效。诊断中心的「无障碍三档」卡片会核对写入值与读回值。</div>
            </div>`;
}
