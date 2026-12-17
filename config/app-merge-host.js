/* ============================================================
 * config/app-merge-host.js — [R30 · App 入口收敛] 宿主侧的「补投」与「页签壳」公用件
 * ------------------------------------------------------------
 * 【为什么要有这一件（不是重复代码，是一条被合并逼出来的真需求）】
 *   被并进宿主的 App（见 config/app-merge-aliases.js）不再走 index.js 的 `phone:openApp` 通路。
 *   而那条通路**顺手干了两件事**（index.js:2213 的 ensureApp）：
 *     ① theme.ensureAppSkin(appId)  → v3 皮肤
 *     ② deliverV4(v4PlanFor(appId)) → v4 样式表（真参与层叠的那一份）
 *   入口收敛之后这两件事没人做了 ⇒ 页签能点开、样式是裸的。
 *   2026-12-17 的截图报障（「点进文件夹这么垃圾」）就是「写了 CSS 但没生效」那一族 ——
 *   故这里把补投做成宿主可直接调的一支笔，而不是每个宿主各写一遍。
 *
 * 【边界（诚实，三条）】
 *   · 只补投**已在表里登记**的 App（v4PlanFor 返回 null 时什么都不做，不假装成功）；
 *   · 失败只缺外观、绝不抛（与 index.js 那条 try/catch 同口径）；
 *   · 无 DOM 环境（node 判据）下整段跳过，不制造假读数。
 * ============================================================ */
import { v4PlanFor, deliverV4 } from './style-v4-delivery.js';

/** 给被并进宿主的 App 补投 v3 皮肤 + v4 样式表。同源同表，幂等由投递层保证。 */
export function ensureMergedAppAssets(appId) {
    const id = String(appId || '');
    if (!id) return;
    try {
        if (typeof window !== 'undefined') window.VirtualPhone?.theme?.ensureAppSkin?.(id);
    } catch (_e) { /* 单 App 皮肤失败只缺皮 */ }
    try {
        if (typeof document !== 'undefined') deliverV4(v4PlanFor(id));
    } catch (_e) { /* 单 App v4 投递失败只缺 v4 样式 */ }
}

/** 宿主页签条的 HTML（按钮共用 phone.css 里既有的切条样式，不新增一套视觉语言）。
 *  opts.maxCols：一行最多几格。页签多到一行放不下时按「行数最少、列均分」折行
 *  （九档宿主：maxCols=4 → 3 列 × 3 行，每格 ~110px，四字标签「熟人案头」不挤）。
 *  不传时与合并前逐字一致（列数 = 页签数，一行放完）。 */
export function hostTabBarHtml(tabs, active, opts) {
    const list = Array.isArray(tabs) ? tabs : [];
    const cur = String(active || '');
    const o = (opts && typeof opts === 'object') ? opts : {};
    let maxCols = Number(o.maxCols);
    if (!Number.isFinite(maxCols) || maxCols < 1) maxCols = Math.max(list.length, 1);
    maxCols = Math.floor(maxCols);
    const rows = Math.max(1, Math.ceil(list.length / maxCols));
    const cols = Math.max(1, Math.ceil(list.length / rows));
    const btns = list.map((t) => {
        const id = String((t && t.id) || '');
        const label = String((t && t.label) || id);
        const on = id === cur;
        return '<button class="phone-call-mode-tab host-tab' + (on ? ' is-active' : '')
            + '" data-host-tab="' + id + '" role="tab" aria-selected="' + (on ? 'true' : 'false') + '">'
            + label + '</button>';
    }).join('');
    /* 列数按页签数内联给：它复用 phone.css 里那条切条样式，而那条写死了 repeat(2)
     *   （两档时正对）。多档时靠内联列数盖住，不去改已经打包的 phone.css。 */
    const style = 'grid-template-columns:repeat(' + cols + ',minmax(0,1fr))';
    return '<div class="phone-call-mode-switch host-tab-bar" role="tablist" style="' + style + '">' + btns + '</div>';
}

/** 绑定页签条的点击（宿主只负责「点了要换哪一档」，怎么画是宿主自己的事）。 */
export function bindHostTabBar(root, onPick) {
    if (!root || typeof root.querySelectorAll !== 'function') return;
    const btns = root.querySelectorAll('[data-host-tab]');
    for (const btn of btns) {
        btn.addEventListener('click', () => {
            const id = btn.getAttribute('data-host-tab') || '';
            if (id && typeof onPick === 'function') onPick(id);
        });
    }
}

export default { ensureMergedAppAssets, hostTabBarHtml, bindHostTabBar };