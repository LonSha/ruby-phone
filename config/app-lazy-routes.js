/* ============================================================
 * config/app-lazy-routes.js — [v3.61.0 · 计划 O6] App 懒加载路由表（单源）
 * ------------------------------------------------------------
 * 为什么存在：index.js 的 phone:openApp 处理器此前对**每个 App** 手写一段
 *   「import → 单例 new → render → catch」五件套（67 段几乎逐字重复，
 *   合计约 48KB）。每新增一个 App 都要复制粘贴一段，漏改 catch 文案、
 *   重复通知（v3.61.0 在 lexiscore 分支抓到 catch 里 showNotification
 *   重复两次的真缺陷——复制粘贴的直接产物）就是这种形态的必然结果。
 * 本表把五件套收敛成数据行；index.js 只留一个通用装配器。
 *   结构相同、文案不同 ⇒ 文案进表字段（errTitle），不进代码分支。
 *
 * 不进表的 13 个分支（见 index.js 内联保留）：settings / wechat / diary /
 *   phone / music / honey / mofo / wangxiang / games / album /
 *   calendar / lexiscore / graph —— 它们在五件套之外还有**真实差异逻辑**
 *   （构造参数不同、缓存同步、通话界面避让、双 import 兜底、按会话
 *   状态分流等），表驱动会把差异抹掉（把差异代码写进表反而是倒退）。
 *
 * 字段：
 *   id      — APPS 里的 appId（路由键）
 *   module  — 动态 import 说明符（与原五件套逐字一致，含缓存串）
 *   key     — window.VirtualPhone 上的单例键名
 *   cls     — 模块导出的类名
 *   errTitle— 加载失败通知的标题（原 catch 文案逐字保留）
 * 刻意不做的事：不在表里放构造参数、渲染钩子或状态同步 —— 需要那些的
 *   App 留在内联分支（见上）。表只描述「结构上完全同构」的那一族。
 * ============================================================ */

/** @type {ReadonlyArray<{id:string,module:string,key:string,cls:string,errTitle:string}>} */
export const APP_LAZY_ROUTES = [
    /* [R30 · 第 3 组·信息流合并] weibo 成了九档宿主（微博/小红书/B站/Pixiv/老福特/贴吧/
     *   桃宝/朋友圈/熟人案头）后**必须进表**：只有表驱动装配器才会在 render 之前
     *   `applyOpenDetail`（投页签）与 `applyOpenRef`（跨 App 靶心）。它原来是内联分支，
     *   内联分支两样都不做 ⇒ `weibo#lofter` 这类靶心会被悄悄降级成「微博首屏」。 */
    { id: "weibo", module: "./apps/weibo/weibo-app.js", key: "weiboApp", cls: "WeiboApp", errTitle: "微博App" },
    { id: "health", module: "./apps/health/health-app.js", key: "healthApp", cls: "HealthApp", errTitle: "健康App" },
    { id: "memory", module: "./apps/memory/memory-app.js", key: "memoryApp", cls: "MemoryApp", errTitle: "记忆App" },
    { id: "reading", module: "./apps/reading/reading-app.js", key: "readingApp", cls: "ReadingApp", errTitle: "阅读App" },
    { id: "archive", module: "./apps/archive/archive-app.js", key: "archiveApp", cls: "ArchiveApp", errTitle: "存档台App" },
    { id: "asset", module: "./apps/asset/asset-app.js", key: "assetApp", cls: "AssetApp", errTitle: "资产App" },
    /* [v4.48.0 · 第六期 R6-O1] 事务台：结构上与其他行完全同构（无额外构造参数/缓存同步），
     *   故走表驱动装配器；生成侧注入由 App 自己挂 GENERATE_BEFORE_COMBINE_PROMPTS（F1 面）。 */
    { id: "daily", module: "./apps/daily/daily-app.js", key: "dailyApp", cls: "DailyApp", errTitle: "生活织机App" },
];

/* 索引（appId → 行）：装配器查表用，一次建好避免每次 openApp 线性扫。 */
export const APP_LAZY_ROUTE_INDEX = new Map(APP_LAZY_ROUTES.map((r) => [r.id, r]));
