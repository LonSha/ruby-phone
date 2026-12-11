/* ============================================================
 * config/style-v4-delivery.js — App v4 样式**运行时投递**（R27-UI）
 * ------------------------------------------------------------
 * 【为什么需要这个文件（真宿主实测，不是推演）】
 *   仓库有 79 个 `apps/<id>/<id>.v4.css`，`phone/design/rp-entry.css` 里也有
 *   对应的 89 条 `@import`。看起来「样式写了、入口也登记了」。实测却是：
 *
 *     · Performance API：68 个 .v4.css **确实被下载**（HTTP 200）；
 *     · document.styleSheets：**0 个** .v4.css 成为独立样式表；
 *     · 在微信页收集所有匹配 `.wechat-app` 的规则：共 11 条，**全部来自
 *       wechat.v3.css**（层 rp.skins.roles / rp.skins.remap），
 *       没有一条来自 wechat.v4.css；
 *     · `.wechat-app` 计算 font-size = 15px，而 v4 写的是 16px ⇒ v4 没赢。
 *
 *   结论：`@import` 那条链在当前宿主里**拿到字节但没产出规则**。这不是
 *   「样式写得不好」，是投递层失效 —— 于是每一版 UI 改动看起来都「没有变化」。
 *
 * 【本文件做什么】
 *   不猜 `@import` 为什么不生效，改为**运行时主动用 <link> 投递**：
 *   一条 link 真加载 ⇒ 真成为独立样式表 ⇒ 真参与层叠。
 *   实测（同一宿主、同一文件）：手动插入 `link[href=wechat.v4.css]` 后，
 *   `onload` 立刻触发，`document.styleSheets` 里出现 wechat.v4.css，
 *   `ruleCount = 1`（即那个 `@layer rp.skins.curated { … }` 块）。
 *
 * 【纪律】
 *   · **幂等**：同 id 的 link 已存在且 href 相同 ⇒ 直接复用，不重复插；
 *   · **不吞错**：加载失败要留下可读的 receipt（reason + href），不静默；
 *   · **零依赖**：只碰 document / Promise，可被判据在无 DOM 下桩测；
 *   · **只在 v4 开关打开时投递**：开关关着不该付这份字节。
 * ============================================================ */

/** v4 样式表路径（相对扩展根）；由各自视图自注入的文件不在此表。 */
const V4_CSS_OVERRIDES = Object.freeze({ callscene: './apps/call/callscene.v4.css' });

export const V4_SHEETS = Object.freeze([
    'memory', 'diary', 'reading', 'music', 'calendar', 'phone', 'wechat', 'bilibili', 'tieba',
    'clock', 'xhs', 'usage', 'taskentry', 'wallet', 'focus', 'album', 'worldpulse', 'plotline',
    'place', 'recall', 'honey', 'notifications', 'social', 'callscene', 'search', 'settings',
    'keyboard', 'share', 'iot', 'lexiscore', 'caphealth', 'freehome', 'stickerdesk',
    'sullydesk', 'summdesk', 'accessdesk', 'cardtable', 'socialguard', 'workflow',
    'backupdesk', 'creationdesk', 'comms', 'ledger', 'regexfilter',
    'avatarframe', 'accounting', 'line', 'block', 'widget', 'memtable', 'date',
    'loverspace', 'diagnose', 'profile', 'asset', 'chars', 'affairs', 'daily', 'doujin',
    'kettle', 'lofter', 'musicdesk', 'needsim', 'pixiv', 'pvdesk', 'sourcebook', 'weibo'
].map((id) => Object.freeze({
    appId: id,
    css: V4_CSS_OVERRIDES[id] ?? `./apps/${id}/${id}.v4.css`,
    linkId: `rp-v4-${id}`,
})));

/** appId → 计划（不在这张表里 ⇒ null；与 style-lazy 同口径：'没登记' ≠ '登记了没加载'）。 */
export function v4PlanFor(appId) {
    const id = String(appId || '');
    if (!id) return null;
    const hit = V4_SHEETS.find((s) => s.appId === id);
    return hit ? Object.assign({}, hit) : null;
}

/**
 * 投递一条 v4 样式表。
 * @param {object} plan  v4PlanFor() 的返回
 * @param {object} [opts] { doc, baseUrl, timeoutMs, createLink }
 * @returns {Promise<{appId,loaded,href,reason,ruleCount}>} —— 永不 reject
 */
export function deliverV4(plan, opts = {}) {
    const p = (plan && typeof plan === 'object') ? plan : {};
    const appId = String(p.appId || '');
    const o = (opts && typeof opts === 'object') ? opts : {};
    const doc = o.doc || (typeof document !== 'undefined' ? document : null);
    const timeoutMs = (typeof o.timeoutMs === 'number' && o.timeoutMs > 0) ? o.timeoutMs : 6000;
    const done = (loaded, reason, ruleCount) => ({
        appId: appId,
        loaded: loaded === true,
        href: p.css || '',
        reason: String(reason || ''),
        ruleCount: (typeof ruleCount === 'number' ? ruleCount : null),
    });
    if (!appId || !p.css) return Promise.resolve(done(false, 'no-plan', null));
    if (!doc || !doc.head) return Promise.resolve(done(false, 'no-dom', null));

    let href;
    try { href = new URL(p.css, o.baseUrl || new URL('../', import.meta.url)).href; }
    catch { return Promise.resolve(done(false, 'invalid-url', null)); }
    const linkId = String(p.linkId || ('rp-v4-' + appId));

    return new Promise((resolve) => {
        let settled = false;
        const finish = (loaded, reason) => {
            if (settled) return;
            settled = true;
            /* 读回真实规则数：这是「拿到字节 ≠ 产出规则」的唯一可机检差别。 */
            let ruleCount = null;
            try {
                const sh = Array.from(doc.styleSheets || []).find((s) => s.href === href);
                if (sh) ruleCount = Array.from(sh.cssRules || []).length;
            } catch (_e) { ruleCount = null; }
            resolve(done(loaded, reason, ruleCount));
        };
        try {
            const existing = doc.getElementById ? doc.getElementById(linkId) : null;
            if (existing) {
                if (existing.href === href) {
                    finish(true, 'already-present');
                    return;
                }
                try { existing.remove(); } catch (_e) { /* 旧节点摘不掉也不阻断新投递 */ }
            }
            const link = doc.createElement('link');
            link.id = linkId;
            link.rel = 'stylesheet';
            link.href = href;
            link.addEventListener('load', () => finish(true, 'load'), { once: true });
            link.addEventListener('error', () => finish(false, 'error'), { once: true });
            doc.head.appendChild(link);
            if (typeof setTimeout === 'function') {
                setTimeout(() => finish(false, 'timeout'), timeoutMs);
            }
        } catch (e) {
            finish(false, 'throw:' + String((e && e.message) || e));
        }
    });
}

/**
 * 批量投递：给一批 appId，并发把 v4 送到。
 * 一条失败不影响其他条（每条的 receipt 单独可读）。
 */
export function deliverV4All(appIds, opts = {}) {
    const list = Array.isArray(appIds) ? appIds : [];
    const plans = list.map((id) => v4PlanFor(id)).filter(Boolean);
    return Promise.all(plans.map((p) => deliverV4(p, opts)));
}

/** 自检：表本身不自相矛盾（重复 id / 路径与 id 不符）。 */
export function v4DeliverySelfCheck() {
    const problems = [];
    const seen = new Set();
    for (const s of V4_SHEETS) {
        if (seen.has(s.appId)) problems.push('重复 appId: ' + s.appId);
        seen.add(s.appId);
        /* 期望路径要按 override 算 —— 否则「文件名与目录名不同」的那几个会被误报，
         * 而误报的判据最后一定会被人关掉。 */
        const expect = V4_CSS_OVERRIDES[s.appId] ?? `./apps/${s.appId}/${s.appId}.v4.css`;
        if (s.css !== expect) problems.push('路径与 id 不符: ' + s.appId + ' → ' + s.css + '（应为 ' + expect + '）');
        if (s.linkId !== `rp-v4-${s.appId}`) problems.push('linkId 与 id 不符: ' + s.appId);
    }
    return { ok: problems.length === 0, count: V4_SHEETS.length, problems: problems, overrides: Object.keys(V4_CSS_OVERRIDES) };
}

export default { V4_SHEETS, v4PlanFor, deliverV4, deliverV4All, v4DeliverySelfCheck };