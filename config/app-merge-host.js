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

/** 给被并进宿主的 App 补投 v3 皮肤 + v4 样式表。同源同表，幂等由投递层保证。
 *  【R30 · 补投第三件：R25-O4 懒加载样式】被并的 App 不再走 index.js 的 `phone:openApp`
 *  表驱动分支，而那条分支里还有一次 `appStyleLoader.ensure(appId)`（config/style-lazy.js 的
 *  STYLE_LAZY 表：cotdesk / needsim / sourcebook / soundkit …）。被并的 App 里
 *  `needsim`、`sourcebook` 正在那张表上 ⇒ 不补这一投，页签能打开但样式表根本不载入
 *  （2026-12-18 浏览器门 `o4-style-lazy` 实测：`link#app-style-needsim` 载入=false、
 *  探针 `--nsm-bg` 为空串 —— 这正是本文件头写的「写了 CSS 但没生效」那一族）。
 *  故这里顺手调同一个执行器（`window.VirtualPhone._r25O4.loader`，由 index.js 装配），
 *  不另建第二个加载器（两个加载器会给同一个 App 注入两份 <link>，规则翻倍）。
 *  它返回 Promise 但**不 await**：样式晚到只是晚一点上色，不该把整屏渲染挂住；
 *  失败也只缺外观（执行器自己吞异常，回执记 degraded）。 */
export function ensureMergedAppAssets(appId) {
    const id = String(appId || '');
    if (!id) return;
    try {
        if (typeof window !== 'undefined') window.VirtualPhone?.theme?.ensureAppSkin?.(id);
    } catch (_e) { /* 单 App 皮肤失败只缺皮 */ }
    try {
        const loader = (typeof window !== 'undefined') ? window.VirtualPhone?._r25O4?.loader : null;
        if (loader && typeof loader.ensure === 'function') loader.ensure(id);
    } catch (_e) { /* 懒加载样式失败只缺那一张表（回执由执行器自己记） */ }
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

export default {
    ensureMergedAppAssets, hostTabBarHtml, bindHostTabBar,
    mergedAppShell, ensureHostBodies, refreshHostTabBar, hostSubBodies,
    hostBarInto, ensureHostBarWatch, renderMergedHost
};

/** [R30 · 第 15 组起] 让被并 App **不必改一行**就画进宿主页签体。
 *  返回一个继承真 shell 的代理：只覆盖三个「挂载点读数口」
 *  （getContentContainer / layerHost / screen），三者当场都指向 getTarget() 给的容器；
 *  原型链保留 shell 的其余一切（storage / 事件 / 图层登记 ……）。
 *  为什么这么做：前 14 组是逐只改子 App 的 render(container) + 视图 render(target)，一只改两处；
 *  代理把这件事变成**宿主侧一次改完**，被并 App 的模块本体与视图一行不动 ——
 *  与用户口径「入口收敛、功能最好不要少」一致，也是剩下几十只能够连推的前提。
 *  用法：host._ensureSubApps 里 new XxxApp(mergedAppShell(this.shell, () => this._proxyTarget), storage)，
 *        _renderHostShell 里先 this._proxyTarget = body; 再 sub.render()。 */
export function mergedAppShell(shell, getTarget) {
    const base = shell || {};
    const proxy = Object.create(base);
    const pick = () => {
        try { return (typeof getTarget === 'function' ? getTarget() : null) || null; } catch (_e) { return null; }
    };
    proxy.getContentContainer = () => pick()
        || (typeof base.getContentContainer === 'function' ? base.getContentContainer() : null);
    proxy.layerHost = (name) => pick()
        || (typeof base.layerHost === 'function' ? base.layerHost(name) : null);
    Object.defineProperty(proxy, 'screen', {
        configurable: true,
        get: () => pick() || base.screen || null
    });
    /* [R30 · 第 20 组起] 第三个读数口：`setContent(html, viewId)`。
     *   被并的 App 里有一族（calendar / notifications / search / gacha / worldpulse / tarot …）
     *   不读 getContentContainer，而是走壳的 setContent —— 那条路会**另建图层**并顺手改历史栈，
     *   在宿主页签体里用就等于「把宿主壳整个换掉」（页签条一起没）。
     *   故这里把它改写成「往本次挂载现场写这一段 html」，语义与 setContent 的被并用法一致，
     *   但不碰图层栈（栈归宿主，不归被并的 App）。 */
    proxy.setContent = (html) => {
        const t = pick();
        if (!t) {
            if (typeof base.setContent === 'function') base.setContent(html);
            return;
        }
        try {
            t.removeAttribute('data-raw-html');
            t.innerHTML = String(html == null ? '' : html);
        } catch (_e) { /* 目标不可写时保持原样，不抛 */ }
    };
    return proxy;
}

/** [R30 · 第 15 组] 宿主壳里的**常驻页签体**：每档一个 div（懒建），只显示当前档，其余 display:none。
 *  为什么必须常驻（这是实测踩到的坑）：被并 App 的视图常把 root **缓存**在自己的字段里
 *  （memtable-view._mount 就是 `if (this.root) return this.root`），若宿主每次换档都重建 body，
 *  它的 root 就落到游离 DOM 上 —— 画面「在」，用户看不见，控制台不报错。
 *  常驻之后：每档有自己的容器，视图缓存照样命中，切档只是 display 开关。 */
export function ensureHostBodies(hub, tabs, bodyClass, active) {
    const out = {};
    if (!hub || typeof hub.querySelector !== 'function') return out;
    for (const t of tabs) {
        const id = String((t && t.id) || '');
        if (!id) continue;
        let el = hub.querySelector('[data-host-body="' + id + '"]');
        if (!el) {
            el = document.createElement('div');
            el.className = bodyClass;
            el.setAttribute('data-host-body', id);
            el.style.cssText = 'flex:1 1 auto;min-height:0;overflow:auto;';
            hub.appendChild(el);
        }
        const on = id === active;
        el.style.display = on ? '' : 'none';
        el.setAttribute('data-host-active', on ? 'true' : 'false');
        out[id] = el;
    }
    return out;
}

/** [R30 · 第 15 组] 重画页签条并保留页签体：只在壳里替换 .host-tab-bar 这一个节点，
 *  页签体（ensureHostBodies 造的那些 div）原样留着 —— 缓存 root 的视图不会被打断。 */
export function refreshHostTabBar(hub, tabs, active, opts, onPick) {
    if (!hub || typeof hub.insertBefore !== 'function') return null;
    const html = hostTabBarHtml(tabs, active, opts);
    const tmp = document.createElement('div');
    tmp.innerHTML = html;
    const bar = tmp.firstElementChild;
    if (!bar) return null;
    const old = hub.querySelector('.host-tab-bar');
    if (old && old.parentNode === hub) hub.replaceChild(bar, old); else hub.insertBefore(bar, hub.firstChild);
    bindHostTabBar(bar, onPick);
    return bar;
}

/** [R30 · 第 16 组] 宿主页签体里**每档常驻**的子容器：换档时把这个 div 搬进新的页签体，其余留在外面。
 *  为什么：老壳每档都是重建 body（`container.innerHTML = ...`），而被并 App 的视图往往把 root 缓存
 *  在自己的字段里（`if (this.root) return this.root`）—— 重建 body 会让缓存 root 落到游离 DOM，
 *  画面「在」但用户看不见、控制台也不报错。常驻子容器把这一步兜住：容器身份不变，缓存照样命中。
 *  用法：宿主分派前 `this._proxyTarget = hostSubBodies(this, body, tab);` 再调 sub.render()。 */
export function hostSubBodies(host, body, tab) {
    if (!host || !body || typeof body.appendChild !== 'function') return body;
    if (!host._subBodies) host._subBodies = Object.create(null);
    let el = host._subBodies[tab];
    if (!el) {
        el = document.createElement('div');
        el.className = 'host-sub-body';
        host._subBodies[tab] = el;
    }
    if (el.parentNode !== body) {
        body.innerHTML = '';
        body.appendChild(el);
    }
    /* [R30 · 第 20 组] **两跳链的第二跳真投**：链形如 punchcard → focus → daily，
     *   index.js 的咽喉把它写成 { appId: daily, tab: focus, innerTab: punchcard }，并在
     *   applyOpenDetail 里存成宿主的 `_pendingInnerTab`。若没人消费它，用户会停在中间宿主的
     *   **上一档**上（实测：点旧入口 punchcard 落到 daily#focus 但 focus 还停在 cardtable）。
     *   放在这一支笔里而不是每个宿主各写一遍：所有宿主挂载子 App 前都要过这里。
     *   投完就清掉（不让上一次的深靶心串到下一次打开）。 */
    const inner = String((host && host._pendingInnerTab) || '');
    if (inner) {
        host._pendingInnerTab = null;
        try {
            const subs = (typeof host._ensureSubApps === 'function') ? host._ensureSubApps() : null;
            const midHost = subs && subs[tab];
            if (midHost && typeof midHost.setTab === 'function') midHost.setTab(inner);
        } catch (_e) { /* 投不到只少一档，不抛 */ }
    }
    return el;
}

/* ============================================================
 * [R30 · 第 20 组起] 通用宿主壳：**一次装完一家宿主**的三件公用件
 * ------------------------------------------------------------
 * 为什么要通用（前 19 组是逐只手写壳，一只 30~60 行）：
 *   剩 8 家宿主里只有 3 家已经带页签壳（asset / daily / diagnose / memory / music /
 *   weibo / widget / workflow / health / focus 之外的那一批 —— wechat / phone / honey /
 *   games / album / archive / settings 都没有）。逐只手写会把「组」变成「户」，
 *   而真正每次都要重写的只有三件事：
 *     ① 页签条贴哪（本体那一档渲染完之后贴进渲染结果的顶部、视图内部重绘掉了要补贴）；
 *     ② 被并那一档的页签体（挂载现场 + 常驻子容器）；
 *     ③ 切档（setTab + 重画）。
 *   故把这三件事收成 `renderMergedHost(host, spec)` 一支笔：
 *     本体档 = `spec.selfRender()` 照旧画（**一行不改本体的渲染**）→ 再把页签条贴到
 *              渲染结果的顶部（sticky，随内容滚动不跑）；
 *     被并档 = 画 hub（页签条 + 空页签体）→ 挂载现场指到本档常驻子容器 → `sub.render()`。
 *   这与前面各宿主手写壳的口径逐条一致（页签体常驻、样式补投、失败只写一行提示），
 *   只是不再每户抄一遍。
 *
 * 【贴条的幂等】本体档重绘常把 container.innerHTML 整体换掉 ⇒ 页签条会跟着没。
 *   故容器上挂一个 MutationObserver：条没了就补贴（条在就什么都不做，不会自激）。
 *   同一容器只挂一次观察器（`host._hostBarWatch`），换容器时自动改挂。
 * ============================================================ */

/** 把页签条贴到容器顶部（幂等：已有就只更新高亮与点击绑定）。
 *  opts.sticky=false 时不加 sticky（宿主容器自己不是滚动容器时用）。 */
export function hostBarInto(container, tabs, active, opts, onPick) {
    if (!container || typeof container.insertBefore !== 'function') return null;
    const o = (opts && typeof opts === 'object') ? opts : {};
    let bar = null;
    const kids = container.children || [];
    for (let i = 0; i < kids.length; i++) {
        const el = kids[i];
        if (el && typeof el.className === 'string' && el.className.split(/\s+/).indexOf('host-tab-bar') >= 0) { bar = el; break; }
    }
    const html = hostTabBarHtml(tabs, active, o);
    if (!bar) {
        const tmp = document.createElement('div');
        tmp.innerHTML = html;
        bar = tmp.firstElementChild;
        if (!bar) return null;
        if (o.sticky !== false) {
            bar.style.position = 'sticky';
            bar.style.top = '0';
            bar.style.zIndex = '30';
        }
        bar.style.flex = '0 0 auto';
        container.insertBefore(bar, container.firstChild);
    } else {
        /* 只换按钮（保留节点身份，免得观察器把「换内容」当成「条没了」）。 */
        const tmp = document.createElement('div');
        tmp.innerHTML = html;
        const fresh = tmp.firstElementChild;
        if (fresh) bar.innerHTML = fresh.innerHTML;
        if (o.sticky !== false) {
            bar.style.position = 'sticky';
            bar.style.top = '0';
            bar.style.zIndex = '30';
        }
    }
    bindHostTabBar(bar, onPick);
    return bar;
}

/** 容器上的补贴观察器：本体档重绘把条冲掉了就再贴一次（同一容器只挂一次）。 */
export function ensureHostBarWatch(host, container, tabs, active, opts, onPick) {
    if (!host || !container || typeof MutationObserver === 'undefined') return;
    const prev = host._hostBarWatch;
    if (prev && prev.__host === host && prev.__container === container) return;
    try { if (prev && typeof prev.disconnect === 'function') prev.disconnect(); } catch (_e) { /* 旧观察器已断 */ }
    const obs = new MutationObserver(() => {
        try {
            hostBarInto(container, tabs, host._hostTab || active, opts, onPick);
        } catch (_e) { /* 补贴失败不放大：下一次 render 还会再贴 */ }
    });
    try { obs.observe(container, { childList: true }); } catch (_e) { return; }
    obs.__host = host;
    obs.__container = container;
    host._hostBarWatch = obs;
}

/** 通用宿主分发（用法见第 20 组各宿主的 render()）。
 *  spec = {
 *    self: 'wechat',                       // 宿主自己的页签 id
 *    tabs: [...],                          // 全档页签（含 self）
 *    container: () => Element|null,        // 挂载点（通常 .phone-view-current）
 *    selfRender: () => void,               // 本体那一档怎么画（原 render 本体，一行不改）
 *    subs: () => ({ id: appInstance }),    // 被并档的懒建表
 *    maxCols: 3,                           // 页签条一行最多几格
 *    sticky: true,                         // 本体档的条是否 sticky
 *  } */
export function renderMergedHost(host, spec) {
    const s = (spec && typeof spec === 'object') ? spec : {};
    const self = String(s.self || '');
    const tabs = Array.isArray(s.tabs) ? s.tabs : [];
    const tab = String(host && host._hostTab ? host._hostTab : self);
    const pick = (id) => { if (host && typeof host.setTab === 'function') host.setTab(id); if (host && typeof host.render === 'function') host.render(); };
    const opts = { maxCols: s.maxCols, sticky: s.sticky };
    let container = null;
    try { container = (typeof s.container === 'function') ? s.container() : null; } catch (_e) { container = null; }
    /* 本体档（或拿不到挂载点）：原样画，只多贴一条页签条。
     *   ★ 拿不到容器时**不画页签条**：宁可不给入口装饰，也不许画成一条点不动的死条。 */
    if (!container || tab === self) {
        const run = () => { if (typeof s.selfRender === 'function') s.selfRender(); };
        if (host) host._proxyTarget = null;
        if (container && typeof container.removeAttribute === 'function') {
            /* 上一档是被并档时容器里留着 hub；本体档的视图有些用 data-raw-html 去重，
             *   不摘掉那个指纹就会「以为内容没变」而停在被并档的画面上（weibo 同款修法）。 */
            try { container.removeAttribute('data-raw-html'); } catch (_e) { /* 无属性可摘 */ }
        }
        run();
        /* [R30 · 第 26 组] 画完再取一次挂载点：本体档有些走 `phoneShell.setContent(html)`，
         *   那条路会按 viewId **建/换图层**（wechat 是 `wechat-main` / `wechat-chat-<id>`，
         *   settings 是按 html 推断的 `settings`）。若还往「画之前」抓到的那个节点贴条，
         *   条就贴在已经不显示的那一层上 —— 画面正常、入口没了，且控制台一声不响。
         *   取到新的就用新的；取不到（node 判据 / 无 DOM）就退回原容器。 */
        let live = container;
        try {
            const again = (typeof s.container === 'function') ? s.container() : null;
            if (again) live = again;
        } catch (_e) { /* 保持原容器 */ }
        if (!live) return;
        hostBarInto(live, tabs, self, opts, pick);
        ensureHostBarWatch(host, live, tabs, self, opts, pick);
        return;
    }
    /* 被并档：整层画 hub（页签条 + 本档页签体）。 */
    container.innerHTML = '<div class="host-hub" style="display:flex;flex-direction:column;height:100%;min-height:0;">'
        + hostTabBarHtml(tabs, tab, opts)
        + '<div class="host-hub-body" data-host-body="' + tab + '" style="flex:1 1 auto;min-height:0;overflow:auto;"></div>'
        + '</div>';
    bindHostTabBar(container, pick);
    const body = (typeof container.querySelector === 'function') ? container.querySelector('.host-hub-body') : null;
    if (!body) return;
    /* 被并的 App 不再走 index.js 的 phone:openApp 通路 ⇒ 皮肤 / v4 样式没人投，这里补投。 */
    try { ensureMergedAppAssets(tab); } catch (_e) { /* 只缺外观 */ }
    let sub = null;
    try { sub = (typeof s.subs === 'function') ? (s.subs() || {})[tab] : null; } catch (_e) { sub = null; }
    if (!sub) { body.textContent = '页签加载失败：' + tab; return; }
    /* [R30 · 第 27 组] 二级页签：旧入口可能靶在被并宿主**内部**的一档
     *   （settings#diagnose + innerTab=diagdesk）。由 applyOpenDetail 落在宿主上，
     *   这里投给子宿主自己的 setTab —— 子宿主再画它自己的页签条，深度不再丢。
     *   投完即清：一次性意图，不留给下一次打开。 */
    const innerTab = (host && typeof host._pendingInnerTab === 'string') ? host._pendingInnerTab : '';
    if (host) host._pendingInnerTab = null;
    if (innerTab && typeof sub.setTab === 'function') {
        try { sub.setTab(innerTab); } catch (_e) { /* 子宿主不认这一档：落它自己的默认档 */ }
    }
    if (host) host._proxyTarget = hostSubBodies(host, body, tab);
    try { if (typeof sub.render === 'function') sub.render(); } catch (_e) { body.textContent = '页签加载失败：' + tab; }
}

