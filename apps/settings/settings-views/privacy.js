/**
 * apps/settings/settings-views/privacy.js — [R27-O17] 设置页「隐私页（记忆权限 / 标签过滤）」页的视图层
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
import { SETTINGS_FOLD_ARROW_HTML, getMemoryTagFilterInfo, readPhoneTagFilterConfig } from './shared.js';
import { probeCrossRepoClockAlignment } from '../../memory/cross-repo-clock-alignment.js';
/* [R27-X14] 角色可见汇总面（只读派生；真源是记忆权限 map，不另设第二套开关）。 */
import { factVisibilityFace } from '../fact-visibility-face.js';

/* 自 settings-app.js 原文搬出（renderMemoryPermissionSection）：签名只多一个前置的 __app */
export function renderMemoryPermissionSection(__app) {
        const isMemoryPermissionOpen = __app.storage.get('phone-settings-memory-permission-open') === true;
        const userMessageListenerRaw = __app.storage.get('phone-user-message-listener-enabled');
        const isUserMessageListenerEnabled = userMessageListenerRaw !== false && userMessageListenerRaw !== 'false';
        const wechatOfflineUserCleanRaw = __app.storage.get('phone-wechat-offline-clean-user-reply-enabled');
        const isWechatOfflineUserCleanEnabled = wechatOfflineUserCleanRaw !== false && wechatOfflineUserCleanRaw !== 'false';
        const injectionRequireVariableRaw = __app.storage.get('phone-injection-require-variable-enabled');
        const isInjectionRequireVariableEnabled = injectionRequireVariableRaw !== false
            && injectionRequireVariableRaw !== 'false'
            && injectionRequireVariableRaw !== 0
            && injectionRequireVariableRaw !== '0';
        const userMessageListenerInfo = '关闭后，酒馆正文生成时不做用户消息自动监听；明确的 <回复联系人> 标签仍会同步微信线上。如果你使用数据库插件，建议优先关闭；否则默认开启。';
        const wechatOfflineUserCleanInfo = '开启：清洗 AI 伪造的玩家发言，适合不让 AI 抢话的玩家。关闭：不清洗这类内容，适合允许 AI 代替玩家抢话的玩法。';
        const injectionRequireVariableInfo = '开启后，小手机只会在本次请求中找到对应的 {{PHONE_PROMPT}}、{{PHONE_HISTORY}} 等变量时注入内容；未使用手机变量的酒馆后台任务不会被注入。关闭后恢复旧行为：缺少变量时也会自动插入手机内容。';
        const appDefs = [
            { id: 'wechat', name: '微信', desc: '聊天与社交场景' },
            { id: 'weibo', name: '微博', desc: '动态与评论场景' },
            { id: 'diary', name: '日记', desc: '日记生成场景' },
            { id: 'wangxiang', name: '万象', desc: '任务大厅生成场景' },
            { id: 'honey', name: '蜜语', desc: '直播互动场景' },
            { id: 'phone_online', name: '通话', desc: '语音/视频通话场景' }
        ];
        const allPerms = __app._getMemoryPermissionMap();
        const clockAlignment = probeCrossRepoClockAlignment(typeof window !== 'undefined' ? window : null);
        /* [R27-X14] 角色可见汇总（派生读数；默认值取 __app 的唯一真源）。 */
        return `
            <div class="setting-section" style="margin: 12px 0 8px; padding: 10px 12px;">
                <div class="setting-item" style="padding: 4px 0 8px; border-bottom: 1px solid var(--lt-line, rgba(15, 23, 42, 0.10)); margin-bottom: 8px;">
                    <div style="font-size: 13px; font-weight: 600; color: var(--lt-text-1, #0f172a); display: flex; align-items: center; justify-content: space-between;">
                        <span>🔗 手机与记忆中枢</span>
                        <span class="phone-clock-alignment-badge" style="font-size: 11px; padding: 2px 6px; border-radius: 4px; font-weight: normal; background: ${clockAlignment.state === 'aligned' ? 'var(--lt-success-soft, rgba(4, 120, 87, 0.10))' : (clockAlignment.state === 'skewed' ? 'var(--lt-warn-soft, rgba(251, 191, 36, 0.10))' : 'var(--lt-surface-2, #f1f5f9)')}; color: ${clockAlignment.state === 'aligned' ? 'var(--lt-success, #047857)' : (clockAlignment.state === 'skewed' ? 'var(--lt-warn, #a15c07)' : 'var(--lt-text-3, #5b6a80)')}">${__app._escapeHtml(clockAlignment.label)}</span>
                    </div>
                </div>
                <div class="setting-item setting-toggle">
                    <div>
                        <div class="setting-label" style="display:inline-flex; align-items:center; gap:6px;">
                            <span>用户消息监听</span>
                            <button type="button" class="phone-version-info-btn phone-memory-toggle-info" data-info-title="用户消息监听" data-info-message="${__app._escapeHtml(userMessageListenerInfo)}" aria-label="查看用户消息监听说明" title="查看说明">
                                <i class="fa-solid fa-circle-info" aria-hidden="true"></i>
                            </button>
                        </div>
                    </div>
                    <label class="toggle-switch">
                        <input type="checkbox" id="phone-user-message-listener-enabled" ${isUserMessageListenerEnabled ? 'checked' : ''}>
                        <span class="toggle-slider"></span>
                    </label>
                </div>

                <div class="setting-item setting-toggle" style="margin-top: 10px;">
                    <div>
                        <div class="setting-label" style="display:inline-flex; align-items:center; gap:6px;">
                            <span>微信线下用户发言清洗</span>
                            <button type="button" class="phone-version-info-btn phone-memory-toggle-info" data-info-title="微信线下用户发言清洗" data-info-message="${__app._escapeHtml(wechatOfflineUserCleanInfo)}" aria-label="查看微信线下用户发言清洗说明" title="查看说明">
                                <i class="fa-solid fa-circle-info" aria-hidden="true"></i>
                            </button>
                        </div>
                    </div>
                    <label class="toggle-switch">
                        <input type="checkbox" id="phone-wechat-offline-clean-user-reply-enabled" ${isWechatOfflineUserCleanEnabled ? 'checked' : ''}>
                        <span class="toggle-slider"></span>
                    </label>
                </div>

                <div class="setting-item setting-toggle" style="margin-top: 10px;">
                    <div>
                        <div class="setting-label" style="display:inline-flex; align-items:center; gap:6px;">
                            <span>仅变量命中时注入</span>
                            <button type="button" class="phone-version-info-btn phone-memory-toggle-info" data-info-title="仅变量命中时注入" data-info-message="${__app._escapeHtml(injectionRequireVariableInfo)}" aria-label="查看仅变量命中时注入说明" title="查看说明">
                                <i class="fa-solid fa-circle-info" aria-hidden="true"></i>
                            </button>
                        </div>
                    </div>
                    <label class="toggle-switch">
                        <input type="checkbox" id="phone-injection-require-variable-enabled" ${isInjectionRequireVariableEnabled ? 'checked' : ''}>
                        <span class="toggle-slider"></span>
                    </label>
                </div>
            </div>

            <details data-settings-fold-key="phone-settings-memory-permission-open" ${isMemoryPermissionOpen ? 'open' : ''} style="margin: 12px 0 8px; border: 1px solid var(--lt-line, rgba(15, 23, 42, 0.10)); border-radius: 10px; background: var(--lt-surface-1, #ffffff); overflow: hidden;">
                <summary style="height: 38px; padding: 0 12px; display: flex; align-items: center; justify-content: space-between; cursor: pointer; list-style: none; font-size: 13px; font-weight: 700; color: var(--lt-text-1, #0f172a); background: var(--lt-surface-1, #ffffff);">
                    <span>联动设置（柚月の记忆）</span>
                    ${SETTINGS_FOLD_ARROW_HTML}
                </summary>
                <div style="padding: 10px 10px 4px;">
                    <div class="setting-info">
                        控制柚月の记忆插件在小手机上聊天时注入内容开关。
                    </div>

                    ${appDefs.map(def => {
                        const merged = {
                            ...__app._getMemoryPermissionDefaults(def.id),
                            ...(allPerms[def.id] || {})
                        };

                        return `
                            <div class="setting-item">
                                <div class="setting-label" style="font-size: 14px; color: var(--lt-text-1, #0f172a);">${def.name}</div>
                                <div class="setting-desc">${def.desc}</div>
                                <div style="display:grid; grid-template-columns:repeat(3, minmax(0, 1fr)); gap:8px 6px; margin-top:8px;">
                                    <label style="display:flex; min-width:0; align-items:center; gap:6px; font-size:12px; color:var(--lt-text-1, #0f172a); white-space:nowrap;">
                                        <input type="checkbox" class="phone-memory-perm" data-app-id="${def.id}" data-perm-key="allowSummary" ${merged.allowSummary ? 'checked' : ''}>
                                        总结
                                    </label>
                                    <label style="display:flex; min-width:0; align-items:center; gap:6px; font-size:12px; color:var(--lt-text-1, #0f172a); white-space:nowrap;">
                                        <input type="checkbox" class="phone-memory-perm" data-app-id="${def.id}" data-perm-key="allowTable" ${merged.allowTable ? 'checked' : ''}>
                                        表格数据
                                    </label>
                                    <label style="display:flex; min-width:0; align-items:center; gap:6px; font-size:12px; color:var(--lt-text-1, #0f172a); white-space:nowrap;">
                                        <input type="checkbox" class="phone-memory-perm" data-app-id="${def.id}" data-perm-key="allowVector" ${merged.allowVector ? 'checked' : ''}>
                                        向量检索
                                    </label>
                                </div>
                            </div>
                        `;
                    }).join('')}
                </div>
            </details>

            ${''/* [R27-X14] 角色能看到什么（只读汇总）：真源是上方记忆权限开关，这里只折成一句话面，不另设开关。 */}
            <div class="setting-section" data-fact-summary style="margin: 8px 0 8px; padding: 10px 12px; border: 1px solid var(--lt-line, rgba(15, 23, 42, 0.10)); border-radius: 10px; background: var(--lt-surface-1, #ffffff);">
                ${renderFactVisibilitySummary(__app, allPerms)}
            </div>`;
}

export function renderFactVisibilitySummary(__app, allPerms) {
        const factVis = factVisibilityFace(allPerms, (id) => __app._getMemoryPermissionDefaults(id));
        const permissions = Object.fromEntries(factVis.rows.map(r => [r.id, r.permissions]));
        const download = encodeURIComponent(JSON.stringify({ schema: 'memory-permissions@1', permissions }, null, 2));
        return `
                <div style="font-size: 13px; font-weight: 600; color: var(--lt-text-1, #0f172a); margin-bottom: 6px;">👁 角色能看到什么（汇总）</div>
                <div class="setting-desc" style="margin-bottom: 8px;">${__app._escapeHtml(factVis.line)}</div>
                <a download="memory-permissions.json" href="data:application/json;charset=utf-8,${download}"><i class="fa-solid fa-download" aria-hidden="true"></i> 导出权限设置</a>
                ${factVis.rows.map((r) => `
                    <div class="setting-item" data-fact-visibility="${r.id}" data-fact-visible="${r.visible ? '1' : '0'}" style="display:flex; align-items:center; justify-content:space-between; padding:4px 0;">
                        <span class="setting-label" style="font-size:13px; color:var(--lt-text-1, #0f172a);">${__app._escapeHtml(r.label)}</span>
                        <span style="font-size:12px; color:${r.visible ? 'var(--lt-success, #047857)' : 'var(--lt-text-3, #5b6a80)'};">${__app._escapeHtml(r.line)}</span>
                    </div>
                `).join('')}
                <div class="setting-info" style="margin-top:6px;">汇总读数：上方每个 App 只要开启任一记忆机制即「角色可见」，三机制全关则「已对角色隐藏」。开关在上方记忆权限区，这里只做汇总，不另设第二套开关。</div>
        `;
}

/* 自 settings-app.js 原文搬出（renderTagFilterSection）：签名只多一个前置的 __app */
export function renderTagFilterSection(__app) {
        const cfg = readPhoneTagFilterConfig(__app.storage);
        const memoryFilterInfo = getMemoryTagFilterInfo();
        const hasMemoryFilter = memoryFilterInfo.available;
        const isTagFilterOpen = __app.storage.get('phone-settings-memory-tag-filter-open') === true;

        const blacklist = __app._escapeHtml(cfg.blacklist);
        const whitelist = __app._escapeHtml(cfg.whitelist);
        const memoryStatusText = hasMemoryFilter
            ? `✅ 已检测到${memoryFilterInfo.name || '记忆插件'}标签过滤器（优先使用记忆插件规则）`
            : '⚠️ 未检测到记忆插件过滤器（可启用下方本地过滤）';

        return `
            <details data-settings-fold-key="phone-settings-memory-tag-filter-open" ${isTagFilterOpen ? 'open' : ''} style="margin: 8px 0 8px; border: 1px solid var(--lt-line, rgba(15, 23, 42, 0.10)); border-radius: 10px; background: var(--lt-surface-1, #ffffff); overflow: hidden;">
                <summary style="height: 38px; padding: 0 12px; display: flex; align-items: center; justify-content: space-between; cursor: pointer; list-style: none; font-size: 13px; font-weight: 700; color: var(--lt-text-1, #0f172a); background: var(--lt-surface-1, #ffffff);">
                    <span>正文标签过滤</span>
                    ${SETTINGS_FOLD_ARROW_HTML}
                </summary>
                <div style="padding: 10px 10px 4px;">

                <div class="setting-item setting-toggle">
                    <div>
                        <div class="setting-label">启用本地标签过滤回退</div>
                        <div class="setting-desc">无记忆插件时，按下方黑白名单规则清洗正文/微博/日记/蜜语内容</div>
                    </div>
                    <label class="toggle-switch">
                        <input type="checkbox" id="phone-tag-filter-enabled" ${cfg.enabled ? 'checked' : ''}>
                        <span class="toggle-slider"></span>
                    </label>
                </div>

                <div class="setting-item" style="padding-top: 6px;">
                    <div class="setting-desc" style="font-size: 12px; color: ${hasMemoryFilter ? '#07a35a' : '#b26a00'};">
                        ${memoryStatusText}
                    </div>
                </div>

                <div class="setting-item" style="display:block;">
                    <div class="setting-label" style="margin-bottom: 6px;">🚫 黑名单标签（去除）</div>
                    <textarea id="phone-tag-filter-blacklist" placeholder="例如：think, system, Memory, [歌曲], !--" style="width: 100%; min-height: 64px; padding: 8px 10px; border: 1px solid var(--lt-line, rgba(15, 23, 42, 0.10)); border-radius: 6px; font-size: 12px; line-height: 1.45; box-sizing: border-box; resize: vertical; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, 'Liberation Mono', monospace;">${blacklist}</textarea>
                </div>

                <div class="setting-item" style="display:block;">
                    <div class="setting-label" style="margin-bottom: 6px;">✅ 白名单标签（仅留）</div>
                    <textarea id="phone-tag-filter-whitelist" placeholder="例如：content, globalTime, [时间]" style="width: 100%; min-height: 64px; padding: 8px 10px; border: 1px solid var(--lt-line, rgba(15, 23, 42, 0.10)); border-radius: 6px; font-size: 12px; line-height: 1.45; box-sizing: border-box; resize: vertical; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, 'Liberation Mono', monospace;">${whitelist}</textarea>
                </div>

                <div class="setting-item setting-button" style="margin-top: 4px;">
                    <button class="setting-btn" id="phone-tag-filter-ai-diagnose" style="padding: 6px 10px; font-size: 12px; background: var(--lt-accent-soft, rgba(3, 105, 161, 0.10)); color: var(--lt-on-accent, #ffffff); border: none; border-radius: 6px;">
                        🤖 AI 智能诊断标签
                    </button>
                </div>

                <div class="setting-info">
                    过滤逻辑：先黑名单删除，再白名单提取。<br>
                    标签格式：尖括号标签填标签名（如 think），方括号标签请完整填（如 [歌曲]），HTML 注释填 !--。
                </div>
                </div>
            </details>
        `;
}
