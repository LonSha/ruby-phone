/**
 * apps/settings/settings-views/about.js — [R27-O17] 设置页「关于页（大厅互联）」页的视图层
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
import { LOBBY_LINK_CHARACTER_IDS_KEY, LOBBY_LINK_GROUP_IDS_KEY } from './shared.js';

/* 自 settings-app.js 原文搬出（renderLobbyLinkSection）：签名只多一个前置的 __app */
export function renderLobbyLinkSection(__app, context = null) {
        const ctx = context || __app._safeGetContext();
        const characters = __app._extractLobbyCharacters(ctx);
        const groups = __app._extractLobbyGroups(ctx);
        const storedCharacterIds = __app._parseIdList(__app.storage.get(LOBBY_LINK_CHARACTER_IDS_KEY));
        const storedGroupIds = __app._parseIdList(__app.storage.get(LOBBY_LINK_GROUP_IDS_KEY));

        const selectedCharacterSet = new Set(
            storedCharacterIds.hasStored ? storedCharacterIds.list : characters.map(item => item.id)
        );
        const selectedGroupSet = new Set(
            storedGroupIds.hasStored ? storedGroupIds.list : groups.map(item => item.id)
        );

        const selectedCharacterCount = characters.filter(item => selectedCharacterSet.has(item.id)).length;
        const selectedGroupCount = groups.filter(item => selectedGroupSet.has(item.id)).length;

        const renderGroupRows = groups.length > 0
            ? groups.map(group => `
                <label class="phone-lobby-item-row" style="display:flex; align-items:flex-start; gap:8px; padding:8px 4px; border-bottom:1px solid var(--lt-line, rgba(15, 23, 42, 0.10));">
                    <input type="checkbox" class="phone-lobby-group-check" data-group-id="${__app._escapeHtml(group.id)}" ${selectedGroupSet.has(group.id) ? 'checked' : ''}>
                    <div style="min-width:0;">
                        <div style="font-size:13px; color:var(--lt-text-1, #0f172a); font-weight:600; line-height:1.35;">${__app._escapeHtml(group.name)}</div>
                    </div>
                </label>
            `).join('')
            : '<div style="font-size:12px; color:var(--lt-text-2, #3f4d63); padding:10px 4px;">未读取到用户组（当前环境可能未提供分组数据）。</div>';

        const renderCharacterRows = characters.length > 0
            ? characters.map(character => {
                return `
                    <label class="phone-lobby-item-row" style="display:flex; align-items:flex-start; gap:8px; padding:8px 4px; border-bottom:1px solid var(--lt-line, rgba(15, 23, 42, 0.10));">
                        <input type="checkbox" class="phone-lobby-character-check" data-character-id="${__app._escapeHtml(character.id)}" ${selectedCharacterSet.has(character.id) ? 'checked' : ''}>
                        <div style="min-width:0;">
                            <div style="font-size:13px; color:var(--lt-text-1, #0f172a); font-weight:600; line-height:1.35;">${__app._escapeHtml(character.name)}</div>
                        </div>
                    </label>
                `;
            }).join('')
            : '<div style="font-size:12px; color:var(--lt-text-2, #3f4d63); padding:10px 4px;">未读取到角色卡列表。</div>';

        return `
            <div class="setting-section">
                <div class="setting-section-title">🏛️ 大厅现实联动</div>
                <div class="setting-info">
                    当前模式：大厅（仅主界面生效）<br>
                    说明：仅按下方勾选名单联动微信，不改写会话内用户设定/人设。
                </div>
                <div class="setting-item" style="display:flex; align-items:center; justify-content:space-between;">
                    <div>
                        <div class="setting-label">用户组白名单</div>
                        <div class="setting-desc">已勾选 <span id="phone-lobby-groups-count">${selectedGroupCount}</span> / <span id="phone-lobby-groups-total">${groups.length}</span></div>
                    </div>
                    <div style="display:flex; gap:6px;">
                        <button class="setting-btn" id="phone-lobby-groups-select-all" style="height:30px; padding:0 10px; border:1px solid var(--lt-line-strong, rgba(15, 23, 42, 0.18)); background:var(--lt-surface-1, #ffffff); color:var(--lt-text-1, #0f172a);">全选</button>
                        <button class="setting-btn" id="phone-lobby-groups-clear" style="height:30px; padding:0 10px; border:1px solid var(--lt-line-strong, rgba(15, 23, 42, 0.18)); background:var(--lt-surface-1, #ffffff); color:var(--lt-danger, #dc2626);">清空</button>
                    </div>
                </div>
                <div class="setting-item" style="padding-top:0;">
                    <div class="phone-lobby-groups-list">${renderGroupRows}</div>
                </div>
                <div class="setting-item" style="display:flex; align-items:center; justify-content:space-between;">
                    <div>
                        <div class="setting-label">角色卡白名单</div>
                        <div class="setting-desc">已勾选 <span id="phone-lobby-characters-count">${selectedCharacterCount}</span> / <span id="phone-lobby-characters-total">${characters.length}</span></div>
                    </div>
                    <div style="display:flex; gap:6px;">
                        <button class="setting-btn" id="phone-lobby-characters-select-all" style="height:30px; padding:0 10px; border:1px solid var(--lt-line-strong, rgba(15, 23, 42, 0.18)); background:var(--lt-surface-1, #ffffff); color:var(--lt-text-1, #0f172a);">全选</button>
                        <button class="setting-btn" id="phone-lobby-characters-clear" style="height:30px; padding:0 10px; border:1px solid var(--lt-line-strong, rgba(15, 23, 42, 0.18)); background:var(--lt-surface-1, #ffffff); color:var(--lt-danger, #dc2626);">清空</button>
                    </div>
                </div>
                <div class="setting-item" style="padding-top:0;">
                    <div class="phone-lobby-characters-list">${renderCharacterRows}</div>
                </div>
                <div class="setting-item setting-button">
                    <button class="setting-btn" id="phone-lobby-refresh" style="width:100%; height:34px; border:1px solid var(--lt-line-strong, rgba(15, 23, 42, 0.18)); background:var(--lt-surface-1, #ffffff); color:var(--lt-text-1, #0f172a);">
                        重新读取大厅列表
                    </button>
                </div>
            </div>
        `;
}
