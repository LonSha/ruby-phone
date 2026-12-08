/* ============================================================
 * apps/settings/fact-visibility-face.js — R27-X14「角色能看到什么」纯面（只读汇总）
 * ------------------------------------------------------------
 * 计划 X14：记忆插件能读手机事实，但玩家完全不知道「角色能看到我哪些东西」。
 *
 * 【本片的定位（一个事实一个主人）】
 *   本仓**已有**逐 App 的记忆权限开关（`phone_memory_permissions`，
 *   每 App × {总结/表格/向量} 三机制），它就是「记忆插件能读什么」的真源。
 *   本 face **不新造第二套开关**，只把那份真源折成玩家看得懂的一句话面：
 *     · 某 App 只要开了任一机制 ⇒ 该类内容「角色可见」（并列出可见机制）；
 *     · 三机制全关 ⇒ 「已对角色隐藏」。
 *   故本 face 是**派生读数**，不是新的存储/新的授权层 —— 关掉开关后重画即变「已隐藏」。
 *
 * 【纪律】
 *   · 只读：入参是已解析的权限 map + 该 App 的默认值工厂，本 face 不读 storage、不写任何键；
 *   · 不塌三态：可见（列机制）/ 已隐藏 / 读不到（权限对象畸形按默认值，不臆断为「隐藏」）。
 * ============================================================ */
'use strict';

/** 记忆插件读取的手机内容类别（闭集；与 settings 记忆权限面板的 appDefs 同一组 id）。 */
export const MEMORY_FACT_APPS = Object.freeze([
    { id: 'wechat', label: '微信聊天' },
    { id: 'weibo', label: '微博动态' },
    { id: 'diary', label: '日记' },
    { id: 'wangxiang', label: '万象任务' },
    { id: 'honey', label: '蜜语直播' },
    { id: 'phone_online', label: '通话' }
]);

/** 每类的三种记忆读取机制。 */
export const MEMORY_CHANNELS = Object.freeze([
    { key: 'allowSummary', label: '总结' },
    { key: 'allowTable', label: '表格' },
    { key: 'allowVector', label: '向量' }
]);

/**
 * 解析某 App 的有效权限：默认值打底、存档覆盖（缺省键回落默认；非布尔按 falsy 处理）。
 * @param {string} appId
 * @param {object} allPerms 存档里已合并的权限 map（可残缺）
 * @param {Function} defaultsFn (appId)=>默认权限对象
 */
export function resolveFactPerms(appId, allPerms, defaultsFn) {
    const base = (typeof defaultsFn === 'function' ? defaultsFn(appId) : null) || {};
    const got = (allPerms && typeof allPerms === 'object' && allPerms[appId] && typeof allPerms[appId] === 'object')
        ? allPerms[appId] : {};
    const pick = (key) => (got[key] === undefined ? !!base[key] : !!got[key]);
    return { allowSummary: pick('allowSummary'), allowTable: pick('allowTable'), allowVector: pick('allowVector') };
}

/**
 * 角色可见面：把记忆权限折成「逐类 可见/已隐藏」+ 一句汇总。
 * @returns {{rows:Array, visibleCount:number, hiddenCount:number, line:string}}
 */
export function factVisibilityFace(allPerms, defaultsFn) {
    const rows = [];
    let visibleCount = 0;
    let hiddenCount = 0;
    for (const def of MEMORY_FACT_APPS) {
        const p = resolveFactPerms(def.id, allPerms, defaultsFn);
        const channels = MEMORY_CHANNELS.filter((c) => p[c.key]).map((c) => c.label);
        const visible = channels.length > 0;
        if (visible) visibleCount += 1; else hiddenCount += 1;
        rows.push({
            id: def.id,
            label: def.label,
            visible,
            channels,
            permissions: p,
            line: visible ? ('可见（' + channels.join('、') + '）') : '已对角色隐藏'
        });
    }
    const line = visibleCount === 0
        ? ('角色目前看不到任何手机内容（' + hiddenCount + ' 类全部已对角色隐藏）')
        : ('角色能看到 ' + visibleCount + ' 类手机内容' + (hiddenCount ? '，' + hiddenCount + ' 类已对角色隐藏' : '（全部可见）'));
    return { rows, visibleCount, hiddenCount, line };
}

/** 自检：默认态 / 全关=隐藏 / 开一机制=可见 / 关掉已开的=回到隐藏 / 畸形入参不臆断。 */
export function factVisibilitySelfCheck() {
    const problems = [];
    const defaultsFn = (id) => {
        if (id === 'wechat') return { allowSummary: true, allowVector: true };
        if (id === 'wangxiang') return { allowSummary: true, allowTable: true, allowVector: true };
        return { allowSummary: false, allowTable: false, allowVector: false };
    };
    /* 默认态：微信默认开（总结+向量）⇒ 可见；蜜语默认全关 ⇒ 隐藏。 */
    const f0 = factVisibilityFace({}, defaultsFn);
    const wechat0 = f0.rows.find((r) => r.id === 'wechat');
    const honey0 = f0.rows.find((r) => r.id === 'honey');
    if (!wechat0.visible || wechat0.channels.length !== 2) problems.push('微信默认应可见且列 2 个机制');
    if (honey0.visible) problems.push('蜜语默认全关应「已对角色隐藏」');
    /* 全关某 App ⇒ 隐藏（覆盖默认）。 */
    const f1 = factVisibilityFace({ wechat: { allowSummary: false, allowTable: false, allowVector: false } }, defaultsFn);
    if (f1.rows.find((r) => r.id === 'wechat').visible) problems.push('显式三关后微信应隐藏（覆盖默认）');
    /* 开一机制 ⇒ 可见。 */
    const f2 = factVisibilityFace({ honey: { allowSummary: true } }, defaultsFn);
    const honey2 = f2.rows.find((r) => r.id === 'honey');
    if (!honey2.visible || honey2.channels.length !== 1) problems.push('蜜语开总结后应可见且只列总结');
    /* 畸形入参：非对象按默认值，不臆断为隐藏。 */
    const f3 = factVisibilityFace(null, defaultsFn);
    if (!f3.rows.find((r) => r.id === 'wechat').visible) problems.push('畸形入参应按默认值（微信仍可见），不臆断为隐藏');
    /* 汇总口径：visibleCount + hiddenCount === 类别总数。 */
    if (f0.visibleCount + f0.hiddenCount !== MEMORY_FACT_APPS.length) problems.push('可见+隐藏应等于类别总数');
    return { problems };
}

export default { MEMORY_FACT_APPS, MEMORY_CHANNELS, resolveFactPerms, factVisibilityFace, factVisibilitySelfCheck };
