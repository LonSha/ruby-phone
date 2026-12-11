/**
 * apps/settings/settings-views/storage.js — [R27-O17] 设置页「存储页（回收站）」页的视图层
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
import { SETTINGS_FOLD_ARROW_HTML } from './shared.js';
import * as recycleBin from '../../../config/recycle-bin.js';

/* 自 settings-app.js 原文搬出（renderRecycleBinSection）：签名只多一个前置的 __app */
export function renderRecycleBinSection(__app) {
        const isOpen = __app.storage.get('phone-settings-recycle-bin-open') === true;
        let stats = { total: 0, restorable: 0, noPayload: 0, byApp: {}, totalChars: 0, limit: 200, enabled: true };
        let rows = [];
        try {
            stats = recycleBin.binStats(__app.storage);
            rows = recycleBin.listBin(__app.storage);
        } catch (e) {
            console.warn('[Settings] 回收站读数失败:', e);
        }
        const enabled = stats.enabled !== false;
        const approxKb = stats.totalChars > 0 ? Math.max(1, Math.round(stats.totalChars / 1024)) : 0;

        /* 按 app 分组：分组顺序 = 最近删除时间倒序（listBin 已排好），
         *   组内保持同一顺序 —— 用户找的是「刚删的那条」，不是「字母序」。 */
        const groupOrder = [];
        const grouped = new Map();
        for (const row of rows) {
            const app = String(row?.app || 'unknown');
            if (!grouped.has(app)) { grouped.set(app, []); groupOrder.push(app); }
            grouped.get(app).push(row);
        }

        const rowHtml = (row) => {
            const binId = __app._escapeHtml(String(row?.binId || ''));
            const label = String(row?.label || '').trim();
            const kind = String(row?.kind || '');
            const title = label || (kind === 'entry' ? '（无标题条目）' : `（无标题 · ${kind || 'item'}）`);
            const canRestore = row?.hasPayload === true;
            return `
                <div class="recycle-bin-row" style="display:flex; align-items:center; gap:8px; padding:7px 0; border-top:1px solid var(--lt-line, rgba(15, 23, 42, 0.10));">
                    <div style="flex:1; min-width:0;">
                        <div style="font-size:12px; color:var(--lt-text-1, #0f172a); line-height:1.35; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${__app._escapeHtml(title)}</div>
                        <div style="font-size:12px; color:var(--lt-text-3, #5b6a80); margin-top:2px;">${__app._escapeHtml(__app._recycleBinTimeText(row?.deletedAt))}${canRestore ? '' : ' · 无快照（无法恢复）'}</div>
                    </div>
                    ${canRestore ? `<button type="button" class="recycle-bin-act" data-bin-act="restore" data-bin-id="${binId}" style="flex:none; padding:4px 8px; font-size:13px; border:1px solid var(--lt-line-strong, rgba(15, 23, 42, 0.18)); background:var(--lt-surface-1, #ffffff); color:var(--lt-success, #047857); border-radius:6px; cursor:pointer;">恢复</button>` : ''}
                    <button type="button" class="recycle-bin-act" data-bin-act="purge" data-bin-id="${binId}" style="flex:none; padding:4px 8px; font-size:13px; border:1px solid var(--lt-line-strong, rgba(15, 23, 42, 0.18)); background:var(--lt-surface-1, #ffffff); color:var(--lt-danger, #dc2626); border-radius:6px; cursor:pointer;">彻底删除</button>
                </div>
            `;
        };

        const listHtml = groupOrder.length === 0
            ? '<div style="font-size:13px; color:var(--lt-text-3, #5b6a80); padding:8px 0;">回收站是空的。删掉的内容会先出现在这里，能逐条拿回来。</div>'
            : groupOrder.map((app) => `
                <div class="recycle-bin-group" style="margin-top:8px;">
                    <div style="font-size:13px; font-weight:700; color:var(--lt-text-2, #3f4d63); display:flex; justify-content:space-between;">
                        <span>${__app._escapeHtml(__app._recycleBinAppLabel(app))}</span>
                        <span style="font-weight:400; color:var(--lt-text-3, #5b6a80);">${grouped.get(app).length} 条</span>
                    </div>
                    ${grouped.get(app).map(rowHtml).join('')}
                </div>
            `).join('');

        return `
            <details data-settings-fold-key="phone-settings-recycle-bin-open" ${isOpen ? 'open' : ''} style="margin: 8px 0 0; border: 1px solid var(--lt-line, rgba(15, 23, 42, 0.10)); border-radius: 10px; background: var(--lt-surface-1, #ffffff); overflow: hidden;">
                <summary style="height: 38px; padding: 0 12px; display: flex; align-items: center; justify-content: space-between; cursor: pointer; list-style: none; font-size: 13px; font-weight: 700; color: var(--lt-text-1, #0f172a); background: var(--lt-surface-1, #ffffff);">
                    <span>🗑️ 回收站${stats.total > 0 ? `（${stats.total}）` : ''}</span>
                    ${SETTINGS_FOLD_ARROW_HTML}
                </summary>
                <div style="padding: 10px 10px 12px;">
                    <div class="setting-item setting-toggle" style="margin: 0;">
                        <div>
                            <div class="setting-label">删除先进回收站</div>
                            <div class="setting-desc">开启后删除的内容会先留在这里，可以逐条拿回来。关闭则删除立即生效、无法恢复。</div>
                        </div>
                        <label class="toggle-switch">
                            <input type="checkbox" id="recycle-bin-enabled" ${enabled ? 'checked' : ''}>
                            <span class="toggle-slider"></span>
                        </label>
                    </div>

                    <div style="font-size:13px; color:var(--lt-text-2, #3f4d63); line-height:1.5; margin-top:6px;">
                        共 ${stats.total} 条 · 可恢复 ${stats.restorable} 条${stats.total ? ` · 约 ${approxKb} KB` : ''}${stats.total >= stats.limit ? ` · 已达上限 ${stats.limit} 条（更早的会自动清出）` : ''}
                        ${stats.noPayload > 0 ? `<br>其中 ${stats.noPayload} 条没有快照，只能彻底删除。` : ''}
                        <br>恢复需要对应 App 至少打开过一次；回收站占本地空间，不跨设备同步，也不参与备份。
                    </div>

                    <div id="recycle-bin-list" style="margin-top:4px;">${listHtml}</div>

                    <div style="display:grid; grid-template-columns:1fr; gap:6px; margin-top:12px;">
                        <button type="button" id="recycle-bin-clear" class="setting-btn" style="padding:6px 10px; font-size:13px; background: var(--lt-surface-glass, rgba(255, 255, 255, 0.82)); border:1px solid var(--lt-line-strong, rgba(15, 23, 42, 0.18)); border-radius:6px; color:var(--lt-danger, #dc2626); cursor:pointer;">
                            清空回收站
                        </button>
                    </div>
                </div>
            </details>
        `;
}
