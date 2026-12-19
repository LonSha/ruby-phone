# R30 · App 合并与精简计划（先合并 → 再精简）

> 用户口径（2026-12-17）：**先合并同类，再精简薄壳，目标是十几个 App**。
> 本文只写「怎么减」，判据与门禁仍以 `CONTEXT.md` 为准。

## 一、现状读数（实测，2026-12-17）

| 项 | 数值 |
|---|---|
| App 目录 | 102 |
| `config/apps.js` 注册项 | 106 |
| `apps/` 内行数 | 503,745 |
| 全仓 js/mjs/css/html 行数 | 818,750 |
| 测试文件 | 724 |
| `npm run check` 门 | 29 |

体量头部：games 100,164 · wechat 80,217 · honey 44,898 · settings 19,962 ·
calendar 16,730 · wangxiang 15,317 · memory 14,451 · weibo 10,344 · asset 10,232。

**真正的问题不是「多」，是「同构重复 + 接线点太散」**：删一个 App 要同步改
六张注册表（config/apps.js、config/app-lazy-routes.js、config/app-consumption-matrix.js、
config/app-library.js、config/app-surfaces.js、index.js 的懒加载表）＋ phone.css 皮肤段
＋ 它自己的 tests。实测接线点数（同一份 git grep 口径）：

| App | 配置引用 | index.js | phone.css | tests |
|---|---|---|---|---|
| ledger | 25 | 0 | 7 | 47 |
| wallet | 22 | 0 | 1 | 34 |
| comms | 5 | 0 | 0 | 13 |
| call | 12 | 0 | 200 | 18 |
| xhs | 11 | 0 | 0 | 27 |
| bilibili | 11 | 0 | 0 | 43 |
| uterus | 4 | 0 | 0 | 37 |
| caphealth | 5 | 0 | 0 | 21 |

## 二、两步走（顺序不可换）

- **第 A 步「合并」**：同族只保留**一个入口**，被并的 App 能力挂进保留者的页签/子视图。
  合并期间入口数下降但**能力不减**。
  > 【2026-12-17 修订 · 用户硬约束「功能最好不要少」】第 1 组执行时定形为
  > **「入口收敛、模块本体一行不删」**：`apps/<id>/`、它的 CSS、键前缀、专属测试全部留在盘上，
  > 只是不再各自占一个桌面图标。所以上表「可删行数」在**第 A 步不兑现**（那是第 B 步的事）。
  > 被并关系登记在 `config/app-merge-aliases.js`（唯一真源），判据按「自己注册 或 宿主已注册」两种形态对账。
- **第 B 步「精简」**：合并没有价值的薄壳（500～600 行却挂 5～13 个测试文件的那些）直接删。

## 三、第 A 步：合并表（五组）

| 组 | 保留 | 吸收 | 可删行数 | 备注 |
|---|---|---|---|---|
| 信息流 | weibo | xhs · bilibili · pixiv · lofter · tieba · taobao · social · socialguard | 18,377 | moments 并进 wechat 的朋友圈，不算独立 App |
| 财务 | asset | wallet · ledger · accounting | 4,840 | asset 已有 engine/asset-ledger.js，账本内核不必重写 |
| 通讯 | phone | comms · call | 1,459 | phone 已有 phone-text-app / sms-popup，短信/通话各一页签 |
| 健康 | health | uterus · caphealth · periodmath · needsim | 8,257 | R30 第 4 组已执行：挂 health 的五档页签（健康 / 子宫画板 / 能力体检 / 周期数学 / 需求沙盘） |
| 知识 | memory | sourcebook · playbook · recall · lexiscore · magazine | 10,148 | 记忆/设定/检索同族，挂 memory 的子页签 |

合计 **43,081 行**（未计 test 与皮肤段的连带删除，实际删量更大）。

## 四、第 B 步：精简表（按组砍）

1. **玩法 / 娱乐组**（约 156,034 行）：games 100,164 · honey 44,898 · doujin · loverspace ·
   dirtytalk · cheat · theater · darknet · gacha · tarot。
   建议整组只留一个「小游戏」薄壳（或整组移除，待用户签字）。
2. **桌面小件 / 子系统**：widget · workflow · keyboard · regexfilter · iot · network ·
   security · backupdesk · accessdesk · timeweaver · avatarframe · stickerdesk ·
   achievement · share · punchcard · investigation · cardtable · annidate · daily ·
   summdesk · mood · focus · peek · usage · place · plotline · worldpulse。
   建议：并入 settings 的二级页，或直接删。
3. **诊断类不删**：diagnose · diagdesk 收进 settings 的「开发者诊断」二级页 ——
   删掉以后排障没有工具。

## 五、目标形态（十几个入口）

settings · wechat · weibo · album · diary · calendar · asset · memory · phone ·
music · reading · weather · clock · profile ＋（可选）games、diagnose。
即 **14～16 个**，与用户口径一致。

## 六、执行纪律

- **一次一组、一组一提交**：`合并组` 与 `删除组` 分开提交，单片可回退。
- 每组合并后按「**降规模后的门**」验证：不再跑保护被删 App 的 9684 条判据；
  只跑语法 / 导入 / 注册一致性 / 与被改文件相关的定向套件。
- 账本（`config/engine-ledger.js`、`tests/audit/file_size_ceiling.json`、
  `tests/audit/status-ledger.json`、`PLAN.md`）**按事实重压**，不许用 `--update` 抹平。
- **入口数 ratchet**：注册 App 数 106 → 14，每完成一组下调一次，**只许降不许升**。
- 第 A 步做完前不许新增 App；第 B 步做完前不许给被删 App 的目录加回代码。

## 七、不做的事

- 不重写 wechat —— 它是唯一的核心资产（80,217 行，71 处产品引用）。
- 不用「冻结账本」掩护红点：合并过程中出现的门红必须当次修掉或写进本文的欠账段。

## 八、执行记录

### 第 1 组·通讯（phone ← comms / callscene）【已完成】
- **入口**：`config/apps.js` / `config/app-lazy-routes.js` / `config/app-consumption-matrix.js` /
  `config/app-library.js` / `config/app-surfaces.js` / `index.js` 的 REBIND 表里删 `comms`、`callscene` 两项
  （注册数 106 → 104）。
- **能力挂载点**：`apps/phone/phone-view.js` 顶部 import `CommsApp` / `CallApp`，hub 切条从
  「通话 / 短信」扩为「通话 / 短信 / 会话 / 声场」四档页签；`_ensureSubApps()` 懒建两个实例，
  `renderCommsBoard()` / `renderCallScene()` 分别挂载。
- **外观不丢**（`功能最好不要少`）：被并的两个 App 不再走 `index.js` 的 `phone:openApp` 通路，
  而它们的 **v3 皮肤 + v4 样式表** 原本正是那条通路投递的；故新增 `_ensureSubAppAssets(id)`
  补投 `theme.ensureAppSkin(id)` 与 `deliverV4(v4PlanFor(id))`（同源同表，失败只缺外观）。
- **实例态**：`apps/phone/phone-app.js` 的 `clearCache()` 里补丢 `_commsApp` / `_callSceneApp`
  （原先进 `index.js` 的 REBIND 表就是为了换会话丢实例态，现在由宿主自己丢，语义不变）。
- **旧入口不失效**（另一条「功能不减」）：`index.js` 的 `phone:openApp` 咽喉里加**别名重定向** ——
  `{appId:'comms'}` / `{appId:'callscene'}` 改写成 `{appId:'phone', tab:'comms'|'callscene'}`
  （真源 `config/app-merge-aliases.js` 的 `mergedHostOf` / `mergedTabOf`），
  `apps/phone/phone-app.js` 新增 `setTab()` 接住这个页签（按 `config/app-open-detail.js` 的
  「先 setTab 再 render」口径）。全局搜索 / 通知中心 / 跨 App 靶心指向旧 appId 时仍然落在对的页签上。
- **换会话重绑不断**：两个被并的类都有 `onChatChanged`，故 `'commsApp'` / `'callApp'` 两个键
  **留在** `index.js` 的 `ST_PHONE_REBIND_APP_KEYS` 里；实例由 phone 视图挂在
  `window.VirtualPhone.commsApp` / `.callApp` 上（`_ensureSubApps`），`clearCache()` 连挂载点一起丢。
  声场页（`.call-root`）也补进了 `handleSwipeBack` 的领地判据。
- **入口数有门**：新增 `scripts/app-entry-ratchet.mjs` + 基线 `tests/audit/app-entry-ratchet.json`
  （ceiling 104），已串进 `npm run check`（29 → 30 道）。
- **对账真源**：新增 `config/app-merge-aliases.js`（`comms → phone`、`callscene → phone`），
  判据改成「自己注册 **或** 被并且宿主已注册」两种合法形态。
- **改过的判据**（不删只换规格）：`tests/system-v4490.test.mjs` D1/D4、
  `tests/system-v4188.test.mjs` E1、`tests/style-v4-delivery.test.mjs` D8（+新增 D8b 防「别名表当漏洞」）、
  `tests/system-v3650_task_entry.test.mjs` 的 B1（页签真源：允许「被并且宿主已注册」，页签仍逐条对源码）。
- **定向验证**：syntax 2076 文件 · registry（APPS 104 / 懒加载 104 / 样式未覆盖 0）·
  import-resolve 1121 文件 2473 条 · style-v4-delivery 10/10 · v4188 19/19 · v4490 22/22 ·
  v4194 11/11 · r14_x1_reply_board 27/27 · v255 13/13 · v4153 13/13 · v3550 18/18 ·
  v3650 24/24 · v4940 22/22 · v3730 16/16 · v4107 15/15 · v4980 11/11 ·
  r23_o1 14/14 · config-engine-ledger 9/9 · 浏览器场景 o1-app-enumeration 21/21（104/104 图标可达）。

### 第 2 组·财务（asset ← wallet / ledger / accounting）【已完成】
- **入口**：`config/apps.js` / `config/app-lazy-routes.js` / `config/app-consumption-matrix.js` /
  `config/app-library.js` / `config/app-surfaces.js` 删 `wallet`、`ledger`、`accounting` 三项
  （注册数 104 → **101**，ratchet 基线同步下调）。
- **能力挂载点**：`apps/asset/asset-app.js` 改造成宿主 —— 新增 `ASSET_HOST_TABS` 四档
  （资产 / 钱袋 / 账本 / 记账）、`setTab()`（白名单写成**内联字符串数组**，好让
  `tests/system-v3650` B 组按 shape `array` 从源码抽取对账）、`_ensureSubApps()`（懒建三个子实例并挂
  `window.VirtualPhone.walletApp / .ledgerApp / .accountingApp`）、`_renderHostShell()`（页签条 + 挂载点，
  点页签「先 setTab 再 render」）、`onChatChanged()` 丢子实例与其挂载点。
- **子 App 接宿主容器**：`wallet-app.js` / `ledger-app.js`（转发 `ledger-view.js`）/
  `accounting-app.js`（转发 `accounting-view.js`）的 `render()` 增加**可选** `container` 参数；
  不传参时与合并前逐字一致（旧入口、旧测试照旧）。
- **公用件**：新增 `config/app-merge-host.js`（`ensureMergedAppAssets` / `hostTabBarHtml` / `bindHostTabBar`），
  第 1 组 phone-view.js 的补投逻辑也改调它，所以 phone-view.js 反而从 4245 降到 4239 行。
- **外观不丢**：被并的三个 App 不再走 `index.js` 的 `phone:openApp` 通路，v3 皮肤与 v4 样式表
  由宿主 `_renderHostShell` 里 `ensureMergedAppAssets(tab)` 补投（同源同表，失败只缺外观）。
- **旧入口不失效**：`index.js` 咽喉处的别名重定向自动覆盖（`config/app-merge-aliases.js` 增
  `wallet / ledger / accounting → asset` 与三个页签 id）；任务入口卡表 `config/task-entry.js` 的
  `money` 卡靶心改投 `asset#wallet` / `asset#accounting`（不再指向已不单列的 appId）；
  `config/tab-source.js` 增 `asset` 行（array 形，`['asset','wallet','ledger','accounting']`）。
- **预装核心**：`config/app-library.js` 的 `CORE_APP_IDS` 去掉 `wallet`（21 → 20）；
  模块本体与数据仍在盘上（用户硬约「功能最好不要少」），只是不再单独注册 App。
- **改过的判据**（不删只换规格）：`tests/system-v253.test.mjs` A6/C3、`tests/system-v249.test.mjs` A 组
  A1/A3/A4、`tests/system-v4990.test.mjs` A2（21 → 20）。
- **账本重压**：`tests/audit/file_size_ceiling.json`（并手工补回 `r30_merge_note`，两组合并逐项对账）、
  `config/engine-ledger.js`、`tests/audit/status-ledger.json`、`PLAN.md`、
  `tests/audit/event_subscribers.json`（扫描面 1122）、`method-consumption-audit` 基线、
  `reach-map`、`tests/audit/app-entry-ratchet.json`（ceiling 101）。
- **定向验证**：syntax 2076 · registry（APPS 101 / 懒加载 101 / 样式未覆盖 0）· import-resolve 1122 文件
  2479 条 · 25 道非测试门全 PASS · 46 个相关套件全绿（v249 11/11 · v253 24/24 · v4148 13/13 ·
  v3650 24/24 · v4990 19/19 · v4940 · v3730 · v4107 · v4980 · r23_o1 14/14 · config-engine-ledger 9/9）。

### 第 3 组·信息流（weibo ← xhs / bilibili / pixiv / lofter / tieba / taobao / social / socialguard）【已完成】
- **入口**：`config/apps.js` 删八条注册（注册数 101 → **93**，ratchet 基线同步下调到 93）；
  `config/app-lazy-routes.js` 删 8 行；`config/app-consumption-matrix.js` 删 8 行
  （矩阵行必须是注册 App，v3550 A1 逐行要求）；`config/app-library.js` 删 8 个类目键 +
  `CORE_APP_IDS` 20 → 17。**模块本体一行未删**（apps/xhs、bilibili、pixiv、lofter、tieba、taobao、
  social、socialguard 全部在盘），CSS、键前缀、专属测试全留。
- **能力挂载点**：`apps/weibo/weibo-app.js` 258 → 399 行 —— `WEIBO_HOST_TABS` 九档
  （微博 / 小红书 / B站 / Pixiv / 老福特 / 贴吧 / 桃宝 / 朋友圈 / 熟人案头）、`setTab()`（白名单写成
  **内联九档数组**，好让 v3650 B 组按 shape `array` 对账）、`_ensureSubApps()`（懒建 8 个子实例并挂
  `window.VirtualPhone.xhsApp / bilibiliApp / pixivApp / lofterApp / tiebaApp / taobaoApp / socialApp /
  socialguardApp`）、`_renderHostShell(tab)`（页签条 + 页签体画在 **`weibo-home` 单图层**里；
  写前 `removeAttribute('data-raw-html')` 防 `setContent` 对账跳过重绘；页签体按 `appSurfaceColor(tab)` 铺底）、
  `_mountHostBar()`、`openRef(ref)`（跨 App 靶心转发到子实例）、`clearCache()` 复位 `_hostTab`、
  `handleSwipeBack` 先回微博档。
- **微博首页的页签条**：`weibo-view.renderHome()` 走 `setContent` 整层换 innerHTML 会把页签条冲掉，
  故在 `renderHome()` 末尾调 `this.app._mountHostBar?.()` 把 `.weibo-host-tabbar` 重新 prepend 到 `.weibo-app` 顶部。
- **子 App 接宿主容器**：八个子 App 的 `render()` 全部加可选 `container` 参数（app 层与 view 层都接；
  不传参时与合并前逐字一致）；`socialguard-view` 的 `_mount(target)` 改成「同容器复用旧根、换容器重挂」。
- **★ weibo 从内联分支进表（本轮抓到的真缺口）**：weibo 原在 `index.js` 的 14 个内联分支里，
  而内联分支**不投页签（`applyOpenDetail`）也不投跨 App 靶心（`applyOpenRef`）** —— 合并后
  `weibo#lofter` 这类靶心会被悄悄降级成「微博首屏」（声明与靶心脱钩）。
  修法：`config/app-lazy-routes.js` 增 `weibo` 行（`index.js` 删内联分支），内联名单 14 → 13
  （`tests/r14_o1_app_reachability` 的 `INLINE_BRANCH_APPS`、`config/task-entry.js` 的 `TE_INLINE_ROUTED` 同步去掉 weibo）。
- **旧入口不失效**：`config/app-merge-aliases.js` 增八条别名 + 八个页签；`config/tab-source.js` 增 `weibo` 九档行
  （array 形）；`config/task-entry.js` 六条靶心改投 weibo 页签（`people` 的 `socialguard`、
  `create` 的 `lofter` / `pixiv` / `bilibili`）。
- **公用件增强**：`config/app-merge-host.js` 的 `hostTabBarHtml(tabs, active, opts)` 增 `opts.maxCols`：
  九档按「行数最少、列均分」折成 3 列 × 3 行（四字标签「熟人案头」不挤）；不传参时与原来逐字一致
  （phone 四档仍是一行）。
- **改过的判据**（不删只换规格）：`tests/system-v3340.test.mjs` E1（老福特）、
  `tests/system-v3350.test.mjs` C2（Pixiv）、`tests/system-v3290.test.mjs` F1（桃宝）、
  `tests/system-v4188.test.mjs` E1（social 一档）、`tests/system-v4990.test.mjs` A2（20 → 17）、
  `tests/system-v3660_open_ref.test.mjs` D3（矩阵按**宿主行**看 F2 声明）、
  `tests/r14_o1_app_reachability.test.mjs`（内联名单 14 → 13）。
- **新增真浏览器场景**：`tests/browser/scenarios/r30-weibo-host.scen.js`（Chromium 131 / 390×844）
  —— 19/19：九档页签条与标签 / 老福特·Pixiv·朋友圈·熟人案头四个根节点 / 其余四档子节点 /
  切回微博档页签条仍在（`_mountHostBar` 真生效）/ 旧入口 `xhs` 重定向落到 `weibo#xhs`。
- **账本重压**：`tests/audit/file_size_ceiling.json`（并手工补回 `r30_merge_note`，三组合并逐项对账）、
  `config/engine-ledger.js`、`tests/audit/status-ledger.json`、`PLAN.md`、
  `tests/audit/event_subscribers.json`（扫描面 1122）、`method-consumption-audit` 基线、
  `reach-map`、`tests/audit/app-entry-ratchet.json`（ceiling 93）。
- **定向验证**：25 道非测试门全 PASS · registry（APPS 93 / 懒加载分支 93 / 样式投递 266 · 未覆盖 0）·
  app-entry-ratchet（注册入口 93 / 基线 93 / 已并入宿主的 App 13）· 56 个相关套件全绿 ·
  浏览器 `o1-app-enumeration` 18/18（93/93 图标可达）＋ `r30-weibo-host` 19/19。
### 第 4 组·健康（health ← uterus / caphealth / periodmath / needsim）【已完成】
- **入口**：`config/apps.js` 删四条注册（注册数 93 → **89**，ratchet 基线同步下调到 89，history 追加一条）；
  `config/app-lazy-routes.js` 删 4 行；`config/app-consumption-matrix.js` 删 4 行
  （矩阵行必须是注册 App，v3550 A1 逐行要求）；`config/app-library.js` 删 4 个类目键
  （`CORE_APP_IDS` 17 不变 —— 被并的四个从来不在预装核心位，health 本身在）。**模块本体一行未删**
  （apps/uterus、caphealth、periodmath、needsim 全部在盘），CSS、键前缀、专属测试全留。
- **能力挂载点**：`apps/health/health-app.js` 254 → 328 行 —— `HEALTH_HOST_TABS` 五档
  （健康 / 子宫画板 / 能力体检 / 周期数学 / 需求沙盘）、`setTab()`（白名单写成**内联五档数组**，
  好让 v3650 B 组按 shape `array` 对账）、`_ensureSubApps()`（懒建 4 个子实例并挂
  `window.VirtualPhone.uterusApp / caphealthApp / periodmathApp / needsimApp`）、
  `_renderHostShell(tab)`（页签条 + 页签体画在 **`health-main` 单图层**里，`hostTabBarHtml` 传
  `{ maxCols: 4 }` 折行；页签体按 `appSurfaceColor(tab)` 铺底；被并的 App 走 `ensureMergedAppAssets(tab)`
  补投 v3 皮肤与 v4 样式表）。health 本来就在 `config/app-lazy-routes.js` 的表里（走表驱动路由），
  所以**不需要**像第 3 组的 weibo 那样搬迁（内联 13 个分支名单不动）。
- **子 App 接宿主容器**：四个子 App 的 `render()` **签名保持原样**（仓里有多套判据把
  `onChatChanged(){…}\n    render() {` 当破坏锚点，改签名会把锚点一起打掉），另加
  `renderInto(container)`：先记下宿主容器再走原 `render()`；四个 view 的 `render` 收可选容器
  （`caphealth` / `periodmath` 的 `_mount(target)` 改成「同容器复用旧根、换容器重挂」）。
- **旧入口不失效**：`config/app-merge-aliases.js` 增四条别名 + 四个页签 id；
  `config/tab-source.js` 增 `health` 五档行（array 形）；`config/task-entry.js` 两条靶心改投
  `health#needsim`（people 卡）与 `health#uterus`（clinic 卡）。
- **改过的判据**（不删只换规格）：`tests/system-v3410.test.mjs` C2（需求沙盘 → 查别名表 / 宿主已注册 /
  宿主真 import 并挂 `NeedsimApp` / index.js 咽喉改写）、`tests/system-v3480.test.mjs` 接线面
  （子宫画板 → 同上规格；index.js 三处扫描面换成 `mergedHostOf` 咽喉 / 宿主 `health` 路由 / `uterusApp`
  重绑槽位）、`tests/system-v3920.test.mjs` A1（能力体检 → 同上规格，并要求消费矩阵行随注册一并删）、
  `tests/system-v3650_task_entry.test.mjs` C1 面的夹具（第二项由 `needsim` 换成仍在位的 `kettle`，
  判据治的是「按次数降序」不是「needsim 必须在位」）、`tests/system-v4105.test.mjs` A1/A2
  （撤销声明面 = APPS ∪ 被并 App，反向也查；被并的 App 不占桌面名只守非空）、
  `tests/r24_x6_i18n.test.mjs`（i18n 名键允许落在别名真源上）。
  顺带补正两处**既有漂移**：`CONTEXT.md` 门数口径 26 → 27（R30 第 1 组把 `app-entry-ratchet`
  接进 check 链时漏改，v4100 B2 与 v3190 C4 都在盯这行）；`tests/audit/app-refactor-ledger.json`
  重压（`apps_ids` 漂移，v4199 C2）。
- **新增真浏览器场景**：`tests/browser/scenarios/r30-health-host.scen.js`（Chromium 131 / 390×844）
  —— 16/16：五档页签条与标签（首格 95×40）/ 子宫画板·能力体检·周期数学·需求沙盘四个根节点
  （`.ud-root` 75 子节点 · `.cph-root` 107 · `.pm-root` 25 · `.nsm-root` 68）/ 切回健康档页签条仍在
  （`.hl-root` 重画）/ 旧入口 `uterus` 与 `needsim` 重定向落到 `health#uterus` / `health#needsim` /
  `window.VirtualPhone` 四个槽位齐。
- **账本重压**：`tests/audit/file_size_ceiling.json`（并手工补回 `r30_merge_note`，四组合并逐项对账）、
  `config/engine-ledger.js`、`tests/audit/status-ledger.json`、`PLAN.md`（基线表三行）、
  `tests/audit/event_subscribers.json`（扫描面 1122）、`method-consumption-audit` 基线、
  `reach-map`、`tests/audit/app-refactor-ledger.json`、`tests/audit/app-entry-ratchet.json`（ceiling 89）。
- **定向验证**：25 道非测试门全 PASS · registry（APPS 89 / 懒加载分支 89 / 样式未覆盖 0）·
  app-entry-ratchet（注册入口 89 / 基线 89 / 已并入宿主的 App 17）· 98 个相关套件全绿（复跑后）·
  浏览器 `r30-health-host` 16/16 · `o1-app-enumeration` 89/89 图标可达。
- **全量浏览器门跑出来的两处真缺陷（本组补正，2026-12-18）**：
  ① `config/app-merge-host.js` 的 `ensureMergedAppAssets` 原来只补两件（v3 皮肤 + v4 样式表），
  **漏了 R25-O4 的懒加载样式**（`config/style-lazy.js` 的 `STYLE_LAZY` 表：`needsim`、`sourcebook`
  正躺在上面）。被并的 App 不再走 `phone:openApp` 的表驱动分支 ⇒ `appStyleLoader.ensure(appId)`
  没人调 ⇒ `link#app-style-needsim` 根本不注入，探针 `--nsm-bg` 空串（「写了 CSS 但没生效」那一族）。
  现在第三件补投调 index.js 装配的同一个执行器 `window.VirtualPhone._r25O4.loader.ensure(id)`
  （不另建加载器，避免同一 App 两份 `<link>`）；实测 `o4-style-lazy` loaded 1 → 2。
  ② `tests/browser/scenarios/o4-style-lazy.scen.js` 从未真打开手机面板（`phoneShell` 为 null ⇒ 宿主页签壳
  画不出来 ⇒ 补投一次都不会发生，属「没走到那条路」不是「样式没到」），补上点抽屉入口这一步；
  `tests/browser/scenarios/o1-app-data-states.scen.js` 的夹具目标 `ledger` 早在第 2 组就并入 `asset`，
  改为走真用户路径（点宿主 `asset` 图标 → 点 `[data-host-tab="ledger"]`），断言一条未减。
  两场景 2 FAIL → 0 FAIL；全量门 **38 场景 / 4 视口 / 1912 条读数 / 0 FAIL**，
  `tests/audit/browser_readings.json` 按这次真跑回放重落（场景 36 → 38、读数 1776 → 1912、
  `scene_coverage complete=true`）。

### 第 5 组·知识（memory ← sourcebook / playbook / recall / lexiscore / magazine）【已完成】
- **入口**：`config/apps.js` 删五条注册（注册数 89 → **84**，每条原地留一行 R30 占位注释；ratchet 基线同步
  下调到 84，`tests/audit/app-entry-ratchet.json` history 追加第 5 组一条）；`config/app-lazy-routes.js`
  删 4 行（playbook / magazine / recall / sourcebook；`APP_LAZY_ROUTES` 89 → 72 条，registry 懒加载分支
  84）；`config/app-consumption-matrix.js` 删 5 行（矩阵行必须是注册 App，v3550 A1 逐行要求）；
  `config/app-library.js` 删 5 个类目键（`magazine:'content'` + `playbook/sourcebook/recall/lexiscore:'creative'`）；
  `index.js` 撤掉 `appId === 'lexiscore'` 的 17 行内联分支（registry 报「有 1 个懒加载分支找不到对应 APPS id：
  lexiscore」——内联分支是「注册的另一种写法」，注册一撤它就是孤儿）。**模块本体一行未删**
  （apps/sourcebook、playbook、recall、lexiscore、magazine 全在盘），CSS、键前缀、专属测试全留。
- **能力挂载点**：`apps/memory/memory-app.js` —— `MEMORY_HOST_TABS` 六档（记忆 / 时光胶囊 / 灵感工坊 /
  召回治理台 / 词法评分案头 / 杂志）、`setTab()`（白名单写成**内联六档数组**，好让 v3650 B 组按 shape
  `array` 对账）、`_ensureSubApps()`（静态 import 五个子 App，懒建实例并挂
  `window.VirtualPhone.sourcebookApp / playbookApp / recallApp / lexiscoreApp / magazineApp`）、
  `_renderSelf(container)`（原 `render()` 三行原样搬迁：`_maybeShowOnboarding()` + 取容器 + `view.render(screen)`）、
  `_renderHostShell(tab)`（页签条 + 页签体画在 **`memory-main` 单图层**里，`hostTabBarHtml` 传
  `{ maxCols: 3 }` 折行；页签体按 `appSurfaceColor(tab)` 铺底；被并的 App 走
  `ensureMergedAppAssets(tab)` 补投 v3 皮肤 / v4 样式表 / R25-O4 懒加载样式），`render()` 改为
  `this._renderHostShell(this._hostTab || 'memory')`。memory 本来就在 `config/app-lazy-routes.js` 的表里
  （走表驱动路由），所以**不需要**搬迁（内联分支名单只减不增）。
- **子 App 接宿主容器**：五个子 App 的 `render()` **签名保持原样**（仓里有多套判据把
  `onChatChanged(){…}\n    render() {` 当破坏锚点，改签名会把锚点一起打掉），另加
  `renderInto(container)`：先记下宿主容器再走原 `render()`；五个 view 的 `render` 收可选容器
  （`lexiscore-view` 的 `_mount(target)` 改成「同容器复用旧根、换容器重挂」）。
- **旧入口不失效**：`config/app-merge-aliases.js` 增五条别名 + 五个页签 id；`config/tab-source.js` 增
  `memory` 六档行（**array 形**：`['memory','sourcebook','playbook','recall','lexiscore','magazine']`）；
  `config/task-entry.js` 三条靶心改投 `memory#sourcebook` / `memory#magazine` / `memory#recall`，
  并把 `lexiscore` 从 `TE_INLINE_ROUTED` 移除（它不再是内联分支）。
- **改过的判据**（不删只换规格）：`tests/system-v3360.test.mjs` C2（杂志）、`tests/system-v3380.test.mjs`
  C2（召回治理台）、`tests/system-v3390.test.mjs` C2（时光胶囊）—— 三条都是「接线落点」判据，老规格查
  `config/apps.js` 有 `id: 'xxx'` 与 `index.js` 有 `appId === 'xxx'` 内联分支；换成 v3410 C2 的同款口径：
  查别名表 → 宿主 `memory` 自己已注册 → 模块本体在盘 → 宿主**真 import 并挂 `<Cls>App`** 到
  `window.VirtualPhone` → 页签条有可读名 → `tab-source` 有 memory 六档行 → `index.js` 咽喉
  `mergedHostOf(appId)` 改写 + 重绑槽位在册（键前缀 / keys-audit / v255 dirMap / 样式三查一条未减）。
  `tests/r14_o1_app_reachability.test.mjs`：`APPS.length >= 89` 硬下限改 `>= 84`（ratchet 随合并下调），
  `INLINE_BRANCH_APPS` 里去掉 `lexiscore`（内联分支已撤）。
  `scripts/lifecycle-audit.mjs`：字面槽位扫描面由「只扫 index.js」扩为 `index.js + apps/**/*-app.js`
  ——被并 App 的 `new` 语句随装配面搬进宿主 `_ensureSubApps()`，**装配面搬家 ⇒ 反查面必须同构跟着搬**
  （不是放宽：扫描面扩大后「无未接线的生命周期出口」这条断言反而更严，实测 99 个类 / 22 个实例槽位全通）。
  `tests/audit/schedule_conflict_baseline.json`：`readings.files_scanned` 1065 → 1067（`config/app-merge-aliases.js`
  与 `config/app-merge-host.js` 进了枚举面），并加 `rebuilds['R30-G1~G5']` 记账。
  `tests/_mirror_tree.mjs` 新增 `copyMergedHostSiblings(root, dir, hostId)`：**宿主 App 静态 import 了被并
  App 的 `*-app.js`**，负控制副本树若只拷 `apps/<宿主>` 就是 `ERR_MODULE_NOT_FOUND`（判据根本没跑到却像
  「破坏没反应」，本仓同一支笔的第四次）；清单从真源 `mergedChildrenOf()` 推、不手抄，顺带补
  `phone/pass-face-kit.js`（兄弟 `*-face.js` 复用，只依赖已复制的 `config/num-gate.js`）。
  v4220 / v4230 / v4360 / v4370 / v4460 五个套件的 `makeMirror()` 改调它 —— 12 条失败（1+6+2+1+2）一次性清零。
- **新增真浏览器场景**：`tests/browser/scenarios/r30-memory-host.scen.js`（Chromium 131 / 390×844）——
  **17/17**：六档页签条与标签 `记忆|时光胶囊|灵感工坊|召回治理台|词法评分案头|杂志`（首格 95×40）/
  时光胶囊·灵感工坊·召回治理台·词法评分案头·杂志五个根节点（`.sbr-root` 70 子节点 · `.playbook-root` 31 ·
  `.rcl-root` 72 · `.ls-root` 29 · `.mgz-root` 19）/ 切回记忆档页签条仍在（`.mem-root` 重画）/
  旧入口 `sourcebook` 与 `magazine` 重定向落到 `memory#sourcebook` / `memory#magazine` /
  `window.VirtualPhone` 五个槽位齐。
- **账本重压**：`tests/audit/app-entry-ratchet.json`（ceiling 84）、`config/engine-ledger.js`、
  `tests/audit/file_size_ceiling.json`（手工补回 `r30_merge_note` + 第 5 组对账段）、
  `tests/audit/status-ledger.json`、`PLAN.md`（基线表三行）、`tests/audit/event_subscribers.json`、
  `method-consumption-audit` 基线、`reach-map`、`tests/audit/schedule_conflict_baseline.json`。
- **定向验证**：registry（APPS 84 / 懒加载分支 84 / 样式未覆盖 0 / 注册三方对账无孤儿）·
  `r30-memory-host` 17/17 · 134 个相关套件全绿（复跑后）· 25 道非测试门全 PASS ·
  全量浏览器门 **39 场景 / 4 视口 / 1980 条读数 / 0 FAIL**（`tests/audit/browser_readings.json`
  按真跑 `/tmp/bgate5.log` 回放重落：场景 38 → 39、读数 1912 → 1980、`scene_coverage complete=true`）。

### 第 6 组·文本试算器（weibo ← weibotext / bilifmt）【已完成】
- **入口**：`config/apps.js` 删两条注册（注册数 84 → **82**，各留一行 R30 占位注释；ratchet 基线下调到
  82 + history 追加第 6 组）；`config/app-lazy-routes.js` 删 2 行（`APP_LAZY_ROUTES` 72 → 70，
  registry 懒加载分支 82）；`config/app-consumption-matrix.js` 删 2 行；`config/app-library.js` 删 2 键。
  **模块本体一行未删**（两个试算台本来就住在宿主那一族目录里：`apps/weibo/weibo-text-app.js`、
  `apps/bilibili/bili-format-app.js`）。
- **能力挂载点**：`apps/weibo/weibo-app.js` —— `WEIBO_HOST_TABS` 九档 → **十一档**
  （末尾两档 `weibotext` 微博文本 / `bilifmt` B站换算）、`setTab()` 白名单（内联数组，v3650 B 组按
  shape `array` 对账）补两档 —— **不补就是「点了没反应」**：白名单拒收 ⇒ `_hostTab` 不变 ⇒ 点第十、
  十一档仍停在上一档页面（本轮真浏览器场景当场抓到的形态：首跑 `tab-mount-bilifmt | 子节点=57 文本=154`
  正是 taobao 那一档的内容）、`_ensureSubApps()` 懒建两个子实例并挂
  `window.VirtualPhone.weiboTextApp / biliFmtApp`（换会话重绑表按 key 找它们）。
- **子 App 接宿主容器**：`weibo-text-app.js` / `bili-format-app.js` 的 `render(container)` 收**可选**容器
  （口径同第 3 组）；两个 view 的 `render(target)` 记下 `_container`（refresh 重绘仍画在宿主页签体），
  没传容器时退回 `shell.getContentContainer()` —— 独立打开那条老路不受影响。
- **旧入口不失效**：`config/app-merge-aliases.js` 增两条别名 + 两个页签 id，并在
  `MERGED_APP_HOME_DIRS` 登记两条例外（`weibotext → apps/weibo`、`bilifmt → apps/bilibili`：
  试算台自 v4.190.0 起**没有自己的 `apps/<id>/` 目录**，按 appId 硬拼会把「本体不得删」这条判据
  打成假红 —— `tests/style-v4-delivery.test.mjs` D8b 当场报了）；`config/tab-source.js` 的 weibo 行
  九档 → 十一档。
- **改过的判据**（不删只换规格）：`tests/system-v4190.test.mjs` E1 / E2 —— bilifmt 那条改查
  「别名表 → 宿主 weibo 已注册 → weibo 真 import 并挂 `BiliFormatApp` → 换会话重绑槽位在册」；
  路由指向的盘上文件改查宿主 import 的落点真在盘；`tests/r14_o1_app_reachability.test.mjs` 硬下限
  84 → 82；`tests/browser/scenarios/r30-weibo-host.scen.js` 页签数 9 → 11，并把两档新页签纳入
  「页签体真有 DOM」那组（21/21）。
- **定向验证**：registry（APPS 82 / 懒加载分支 82 / 样式未覆盖 0）· `r30-weibo-host` **21/21**
  （十一档页签 + 十一档标签 `微博|小红书|B站|Pixiv|老福特|贴吧|桃宝|朋友圈|熟人案头|微博文本|B站换算`
  / `tab-mount-weibotext` 子节点 17 · `tab-mount-bilifmt` 子节点 12）· 147 个相关套件全绿（复跑后）·
  25 道非测试门全 PASS · 全量浏览器门 **39 场景 / 4 视口 / 1984 条读数 / 0 FAIL**（`browser_readings.json`
  按 `/tmp/bgate6.log` 回放重落，读数 1980 → 1984 = weibo 宿主多出来的两档）。
- **账本重压**：`tests/audit/app-entry-ratchet.json`（ceiling 82）、`config/engine-ledger.js`、
  `tests/audit/file_size_ceiling.json`（+ `r30_merge_note` ⑨段）、`tests/audit/status-ledger.json`、
  `PLAN.md`、`tests/audit/app-refactor-ledger.json`、`reach-map`、`event_subscribers`、
  `dead-method / dead-module` 基线。
### 第 7 组·诊断（diagnose ← diagnosereason / diagdesk）【已完成】
- **入口**：`config/apps.js` 删两条注册（注册数 82 → **80**，各留一行 R30 占位注释；ratchet 基线下调到
  80 + history 追加第 7 组）；`config/app-lazy-routes.js` 删 2 行（`APP_LAZY_ROUTES` 70 → 68）；
  `config/app-consumption-matrix.js` 删 2 行；`config/app-library.js` 删 2 键。**模块本体一行未删**
  （`apps/diagnose/diagnose-reason*.js` 与 `apps/diagdesk/` 全留）。
- **能力挂载点**：`apps/diagnose/diagnose-app.js` 89 → 161 —— `DIAGNOSE_HOST_TABS` 三档
  （诊断 / 诊断归因 / 诊断案头）、`setTab()` 白名单（内联数组，v3650 B 组按 shape `array` 对账）
  → `_hostTab` → `_ensureSubApps()` 懒建两个子实例并挂
  `window.VirtualPhone.diagnoseReasonApp / diagdeskApp`（换会话重绑表按 key 找它们）、
  原 `render()` 那三行原样搬进 `_renderSelf(container)`、新 `_renderHostShell(tab)` 把页签条与页签体
  画在 `diagnose-main` 这一个图层里（`hostTabBarHtml(..., { maxCols: 3 })`），并对被并 App 补投
  `ensureMergedAppAssets`（皮肤 / v4 样式 / R25-O4 懒加载样式）。
- **子 App 接宿主容器**：`diagnose-reason-app.js` / `diagdesk-app.js` 的 `render(container)` 收**可选**
  容器（口径同第 3 / 6 组）；两个 view 的 `render(target)` 记下 `_container` —— `diagdesk-view`
  内部的 `app.render()`（切页签 / 跑动作后的重绘）不传参，靠这个记忆仍画回宿主页签体。
- **旧入口不失效**：`config/app-merge-aliases.js` 增两条别名 + 两个页签 id，并在
  `MERGED_APP_HOME_DIRS` 登记一条例外（`diagnosereason → apps/diagnose`：诊断归因自 v4.192.0 起
  **没有自己的 `apps/<id>/` 目录**）；`config/tab-source.js` 增 diagnose 三档行；
  `config/task-entry.js` 里 `clinic` 卡的 `diagdesk` 靶心改投 `diagnose#diagdesk`（旧 appId 在咽喉处
  就被改写成宿主 + 页签，靶心还指旧 appId 会脱钩 —— `system-v3650_task_entry` A1/C1 当场报了）。
- **改过的判据**（不删只换规格）：`tests/system-v3470.test.mjs` 的 `wireProblems` 六处落点换到入口收敛后的
  真落点（别名真源 → 宿主已注册 → 宿主真 import 并挂 `DiagdeskApp`；会话键前缀 / 三个键登记 / 样式两查
  一条未减），`q21 / q22` 锚点换到 `config/app-merge-aliases.js` 与宿主挂载行，`stageWire` 多拷
  `HOST_APP` / `ALIASES` 两件（57/0）；`tests/system-v4192.test.mjs` E1 的 diagnosereason 同款换规格
  （14/0）；`tests/r14_o1_app_reachability.test.mjs` 硬下限 82 → 80。
- **定向验证**：新增 `tests/browser/scenarios/r30-diagnose-host.scen.js` **15/15**
  （三档页签 / 标签 `诊断|诊断归因|诊断案头` / 首格 95x40 / 本体 `.dg-root` 1862 节点 /
  `tab-mount-diagnosereason` 17 节点 · `tab-mount-diagdesk` 104 节点 / 切回诊断档页签条仍在 /
  两条旧入口重定向 / 两个 VirtualPhone 槽位齐）· 157 个相关套件全绿 · 25 道非测试门全 PASS ·
  全量浏览器门重跑。
- **账本重压**：`tests/audit/app-entry-ratchet.json`（ceiling 80）、`config/engine-ledger.js`、
  `tests/audit/file_size_ceiling.json`（+ `r30_merge_note` ⑩段）、`tests/audit/status-ledger.json`（场景 40）、
  `PLAN.md`、`tests/audit/app-refactor-ledger.json`、`reach-map`、`event_subscribers`、
  `dead-method / dead-module` 基线。
### 第 8 组·通话文本（phone ← phonetext）【已完成】
- **入口**：`config/apps.js` 删一条注册（注册数 80 → **79**，留一行 R30 占位注释；ratchet 基线下调到
  79 + history 追加第 8 组）；`config/app-lazy-routes.js` 删 1 行（`APP_LAZY_ROUTES` 68 → 67）；
  `config/app-consumption-matrix.js` 删 1 行；`config/app-library.js` 删 1 键。
  **模块本体一行未删**（`apps/phone/phone-text*.js` 全留）。
- **能力挂载点**：`apps/phone/phone-view.js` +39 —— 页签条第五格「文本」（`#phone-call-mode-text`）、
  `render()` 增 `case 'phonetext'`、`renderPhoneTextBoard()`（页签体 `.phone-text-host-body`）、
  `_ensureSubApps()` 懒建并挂 `window.VirtualPhone.phoneTextApp`、`renderCallScene()` 的子条也补一格；
  `apps/phone/phone-app.js` 的 `setTab()` 白名单补 `phonetext`（不补就是「点了没反应」）。
- **子 App 接宿主容器**：`phone-text-app.js` 的 `render(container)` 收**可选**容器（口径同第 3 / 6 / 7 组），
  `phone-text-view.js` 的 `render(target)` 记 `_container`。
- **真缺陷修复**：`index.js` +6 —— phone 走的是**内联分支**，那条路上从来没有 `applyOpenDetail`
  投递口（只有表驱动分支有），所以「打开 phone#页签」的旧入口（comms / callscene / phonetext）
  此前只落到电话首屏。本轮补上同一支投递笔（先 `normalizeOpenDetail(e.detail)` → `applyOpenDetail` → `render`）。
  新场景首跑当场抓到：`legacy-entry-redirect-phonetext | currentView=main`。
- **旧入口不失效**：`config/app-merge-aliases.js` 增一条别名 + 一个页签 id，并在
  `MERGED_APP_HOME_DIRS` 登记例外 `phonetext → apps/phone`（试算台住在宿主族目录里）。
- **改过的判据**（不删只换规格）：`tests/system-v4192.test.mjs` E1 的 phonetext 改查
  「别名真源 → 宿主 phone 已注册 → 宿主视图真 import 并挂 `PhoneTextApp`」，懒加载行断言改成
  「不得再占一行」（14/0）；`tests/r14_o1_app_reachability.test.mjs` 硬下限 80 → 79。
- **定向验证**：新增 `tests/browser/scenarios/r30-phone-host.scen.js` **11/11**
  （五档页签条 / 标签 `通话|短信|会话|声场|文本` / 点「文本」真挂 `.pt-root` 17 节点 /
  点回「通话」本体照旧 / phonetext 旧入口重定向到 `phone#phonetext` / `VirtualPhone.phoneTextApp` 在）。
- **账本重压**：`tests/audit/app-entry-ratchet.json`（ceiling 79）、`config/engine-ledger.js`、
  `tests/audit/file_size_ceiling.json`（+ `r30_merge_note` ⑪段）、`tests/audit/status-ledger.json`（场景 41）、
  `PLAN.md`、`tests/audit/app-refactor-ledger.json`、`reach-map`、`event_subscribers`、
  `dead-method / dead-module` 基线。
### 第 9 组·财务续篇（asset ← shop / piggy）【已完成】
- **入口**：`config/apps.js` 删 2 条注册（注册数 79 → **77**，各留一行 R30 占位注释；ratchet 基线下调到
  77 + history 追加第 9 组）；`config/app-lazy-routes.js` 删 2 行（`APP_LAZY_ROUTES` 67 → 65）；
  `config/app-consumption-matrix.js` 删 2 行；`config/app-library.js` 删 2 键。
  **模块本体一行未删**（`apps/shop/`、`apps/piggy/` 全留，它们的目录就是本体目录 ⇒ 不需要
  `MERGED_APP_HOME_DIRS` 例外）。
- **能力挂载点**：`apps/asset/asset-app.js` —— `ASSET_HOST_TABS` 四档 → 六档（资产 / 钱袋 / 账本 /
  记账 / **商城** / **存钱罐**）、`setTab()` 白名单补 `shop` / `piggy`（不补就是「点了没反应」）、
  `_ensureSubApps()` 懒建并挂 `window.VirtualPhone.shopApp` / `piggyApp`、`_renderHostShell()` 的
  子实例选择加两支、`onChatChanged()` 连 window 槽位一起丢。`config/tab-source.js` 的 asset 行同步四档 → 六档。
- **子 App 接宿主容器**：`shop-app.js` / `piggy-app.js` 的 `render(container)` 收**可选**容器转发，
  `shop-view.js` / `piggy-view.js` 的 `render(target)` 首记 `_container`（无参重绘靠它回画，
  不传时与合并前逐字一致）。
- **旧入口不失效**：`config/app-merge-aliases.js` 增 2 别名 + 2 页签；`config/task-entry.js` 的
  `money` 卡片靶心 `piggy` → `asset#piggy`（不再指向不再单列的 appId）。
- **改过的判据**（不删只换规格）：`tests/system-v3250` B1 改查「别名真源 → 宿主 asset 已注册 →
  宿主真 import 并挂 `PiggyApp`」（18/0）；`tests/r14_o1_app_reachability` 硬下限 79 → 77；
  `tests/config-engine-ledger` 的 asset 内核占比阈值 88 → 87（实测 87.9，页签壳与两只子 App 计入面层）。
- **定向验证**：新增 `tests/browser/scenarios/r30-asset-host.scen.js` **14/14**（页签条六档 /
  标签 `资产|钱袋|账本|记账|商城|存钱罐` / 首档 `.as-root` / 点「商城」真挂 `.shp-root` 92 节点 /
  点「存钱罐」真挂 `.pg-root` 31 节点 / 点回「资产」本体照旧 / `shop` 与 `piggy` 两条旧入口重定向到
  `asset#那一档`（hostTab=shop|piggy）/ 两个 VirtualPhone 槽位齐）；相关套件定向复跑全绿。
- **账本重压**：`tests/audit/app-entry-ratchet.json`（ceiling 77）、`config/engine-ledger.js`、
  `tests/audit/file_size_ceiling.json`（+ `r30_merge_note` ⑫段，458251 行）、`tests/audit/status-ledger.json`（场景 42）、
  `PLAN.md`、`tests/audit/app-refactor-ledger.json`、`reach-map`、`event_subscribers`、
  `dead-method / dead-module` 基线。
### 第 10 组·音乐（music ← musicdesk / soundkit / musiccore）【已完成】
- **入口**：`config/apps.js` 删 3 条注册（注册数 77 → **74**，各留一行 R30 占位注释；ratchet 基线下调到
  74 + history 追加第 10 组）；`config/app-lazy-routes.js` 删 3 行（`APP_LAZY_ROUTES` 65 → 62）；
  `config/app-consumption-matrix.js` 删 3 行；`config/app-library.js` 删 3 键。
  **模块本体一行未删**（`apps/musicdesk/`、`apps/soundkit/` 全留，`musiccore` 的本体本来就在
  `apps/music/` ⇒ `MERGED_APP_HOME_DIRS` 加一条例外 `musiccore → apps/music`）。
- **能力挂载点**：`apps/music/music-app.js`（296 → 387）—— `MUSIC_HOST_TABS` 四档（音乐 / 曲库案头 /
  音效盒 / 歌词与模式）、`setTab()` 白名单写成内联四档数组（不补就是「点了没反应」）、
  `_ensureSubApps()` 懒建三只子实例并挂 `window.VirtualPhone.musicdeskApp` / `soundkitApp` /
  `musicCoreApp`、`_renderHostShell()` 把页签条 + 页签体画在 `music-main` 单图层
  （`hostTabBarHtml(..., { maxCols: 2 })`，首档走 `view.renderSettings(body)`）、`render()` 改走宿主壳。
  `config/tab-source.js` 新增 `music` 四档 array 行（与 `setTab` 逐条对账）。
- **子 App 接宿主容器**：`musicdesk-app.js` / `soundkit-app.js` 的 `render(container)` 收**可选**容器转发，
  两个 view 的 `render(target)` 记 `_container`（无参重绘靠它回画，不传时与合并前逐字一致）；
  `music-view.js` 的 `renderSettings(target)` 收可选容器就地渲染、`_bindSettingsEvents(root)` 用
  `root || phoneShell.screen`；`music-core-app.js` / `music-core-view.js` 同口径。
- **旧入口不失效**：`config/app-merge-aliases.js` 增 3 别名 + 3 页签；`config/task-entry.js` 的
  `materials` 卡片靶心 `musicdesk#shelf` → `music#musicdesk`（不再指向不再单列的 appId）。
- **两处真缺陷（场景首跑 40 FAIL 当场抓到，不是推演）**：① 宿主 import 写成 `MusicDeskApp`，而导出类名是
  `MusicdeskApp`（小写 d）—— 静态 import 不报错，只在实例化时炸；② `index.js` 的 `music` 内联分支与
  第 8 组 `phone` 同型：那条路上从来没有 `applyOpenDetail` 投递口，「打开 `music#页签`」的旧入口
  （musicdesk / soundkit / musiccore）会**静默降级成音乐首屏**。补上同一支笔（先 `normalizeOpenDetail`
  再 `applyOpenDetail` 再 `render`），`index.js` 15941 → 15947。
- **改过的判据**（不删只换规格）：`tests/system-v3370` C2（soundkit）/ `tests/system-v3420` C2（musicdesk）/
  `tests/system-v4190` E1 + E2（musiccore）改按「别名真源 → 宿主已注册 → 宿主真 import 并挂 `<Cls>App` →
  宿主页签表含该档 + 懒加载行不得再占」四段口径；`tests/system-v3370` 的 I10 负控制破坏锚点同步到
  `render(container)`（签名已收可选容器，锚点不跟就变成「破坏没发生」）；`tests/system-v3650` 的 A6 / C2
  夹具从 `musicdesk` 换到 `pvdesk` / `kettle`（被并的 appId 不再自己路由，夹具必须用仍在位的），
  C1 的「有 tab 声明必须在表驱动装配器上」扩为「必须在**真会投页签的装配点**上」（表驱动装配器 ∪
  带 `applyOpenDetail` 投递口的内联分支），E3 破坏锚点换到新靶心 `music#musicdesk`；
  `tests/r14_o1_app_reachability` 硬下限 77 → 74。
- **定向验证**：新增 `tests/browser/scenarios/r30-music-host.scen.js`（四视口 **64 条读数、fail=0**：
  四档页签条 / 标签 `音乐|曲库案头|音效盒|歌词与模式` / 首档本体 / 点「曲库案头」真挂 `.msd-root` /
  点「音效盒」真挂 `.snd-root` / 点「歌词与模式」真挂 `.mc-root` / 切回「音乐」页签条仍在 /
  三条旧入口重定向到 `music#那一档` / 三个 VirtualPhone 槽位齐）；相关套件定向复跑全绿
  （v3370 58/0、v3420 84/0、v4190 19/0、v3650 24/0、v4100 25/0、config-engine-ledger 9/0）。
- **账本重压**：`tests/audit/app-entry-ratchet.json`（ceiling 74）、`config/engine-ledger.js`、
  `tests/audit/file_size_ceiling.json`（+ `r30_merge_note` ⑬段，458305 行）、`tests/audit/status-ledger.json`（场景 43）、
  `PLAN.md`、`tests/audit/app-refactor-ledger.json`、`reach-map`、`event_subscribers`、
  `dead-method / dead-module` 基线。

### 第 11 组·日常小件（daily ← summdesk / annidate / mood / achievement）【已完成】
- **入口**：`config/apps.js` 删 4 条注册（注册数 74 → **70**，各留一行 R30 占位注释；ratchet 基线下调到
  70 + history 追加第 11 组）；`config/app-lazy-routes.js` 删 4 行（`APP_LAZY_ROUTES` 62 → 58）；
  `config/app-consumption-matrix.js` 删 4 行；`config/app-library.js` 删 4 键。
  **模块本体一行未删**（`apps/summdesk/`、`apps/annidate/`、`apps/mood/`、`apps/achievement/` 全留，
  它们的目录就是本体目录 ⇒ 不需要 `MERGED_APP_HOME_DIRS` 例外）。
- **宿主选型（为什么不按文档建议的 settings）**：第四节建议桌面小件并入 `settings` 的二级页或直接删，
  但 `settings` 是 11,655 行的巨型主 App 且**没有现成页签白名单**，`calendar` 只有 `render()`；
  而 `daily`（生活织机）是活着的 App、体量小（`daily-app.js` 77 行）、已有独立视图与壳，
  把四只日常小件挂进去最省接线、也不往巨型文件里再塞壳。沿用前 10 组的判据「先选活着的宿主」。
- **能力挂载点**：`apps/daily/daily-app.js` 77 → 191（+114/−2）—— `DAILY_HOST_TABS` 五档
  （生活织机 / 总结案头 / 纪念日 / 心境 / 成就簿）、`setTab()` 白名单写成内联五档数组（不补就是「点了没反应」）、
  `_ensureSubApps()` 懒建四只子实例并挂 `window.VirtualPhone.summdeskApp` / `annidateApp` / `moodApp` /
  `achievementApp`、`_renderHostShell()` 把页签条 + 页签体画在 `phoneShell.getContentContainer()`
  （`hostTabBarHtml(..., { maxCols: 3 })`，页签体 `.daily-hub-body`，`ensureMergedAppAssets(tab)` 补投子 App 样式，
  子页签渲染异常写「页签加载失败：<tab>」）、`render()` 改走宿主壳、构造期 `_hostTab='daily'` 与四个子槽位全部置 null、
  `onChatChanged()` 连 `window.VirtualPhone.*` 槽位一起丢。`config/tab-source.js` 新增 `daily` 五档 array 行
  （与 `setTab` 逐条对账）。`apps/daily/daily-view.js` 110 → 113（`render(target)` 记 `_container`）。
- **子 App 接宿主容器**：`summdesk-app` / `annidate-app`（121→122 / 119→120）+ 两个 view（109→113 / 263→270）的
  `render(vm, target)` 收**可选**宿主容器并 `_mount(target)`，用 `_rootContainer` 判断「同容器复用旧根、换容器重挂」
  （`daily` / `summdesk` / `annidate` 原来都把 root 缓存在 `this.root` 且只认 `shell.getContentContainer()`）；
  `mood-app` 62 → 65、`mood-view` 385 → 391 的 `render(drives, jiwen, memory, target)` 有宿主容器时直接
  `host.innerHTML = html; this._syncBinding(host)`（无参调用与合并前逐字一致，原来走 `shell.setContent` + `layerHost`）；
  `achievement-app` 90 → 92 的 `render(container)` 记 `_container` 后转 `view.render(screen)`。
  九件 App 侧合计净增 **141** 行。
- **新增 `openRef(ref)`**：宿主必须自己按 `ref.kind` 拨页签（`{ memory: 'summdesk', item: 'annidate' }`），
  未知 kind 返回 `{ ok:false, reason:'unknown_kind' }` 而不是静默 —— 沿用第 10 组「宿主不能假装收下」的口径。
- **旧入口不失效**：`config/app-merge-aliases.js` +10（4 别名 + 4 页签 + 注释）；
  `config/task-entry.js` 的 `today` 卡片靶心 `{ appId:'annidate', tab:null }` → `{ appId:'daily', tab:'annidate' }`。
- **改过的判据**（不删只换规格）：`tests/_lazy_routes.mjs` 的 `MIN_ROWS` 60 → 52 与 `tests/system-v255` A3 同口径
  （懒加载表只剩 58 行，仍 fail-closed）；`tests/system-v3130` D4 锚点 `apps/mood/mood-app.js` → `apps/kettle/kettle-app.js`
  （被并的 appId 不再自己路由）；`tests/system-v3550` 的 `recompute` 给 F2 集合补「被并子 App 的 F2 命中回填给宿主」
  （`import { mergedHostOf }`，引擎仍按被并 appId 发靶心、咽喉处经别名改写 ⇒ 宿主行必须声明 `F2_search: true`），
  同时把 D3/D5 破坏夹具从 `mood` 换成仍在册的 `settings`；`config/app-consumption-matrix.js` 撤掉 `NA.mood` 台账条
  （台账键集必须等于「六面全无」行集），并把 `daily` 与 `asset` 的 `F2_search` 由 false 改 true；
  `tests/audit/app-entry-ratchet.json` ceiling 74 → 70 + history；
  `tests/r14_o1_app_reachability` 硬下限 74 → 70；
  `tests/audit/lifecycle_declarative_baseline.json` 刷读数 `slots 84 → 80` / `app_slots 68 → 65` /
  `app_slot_share 81.0% → 81.25%`（接线点 59、App 出口 47、非 App 12、P1/P2/P3 16/20/23、签名 89/1/1/8、
  App 类 99 一字未动，`criteria_pass_count 0`，verdict 仍 `not_done`）。
- **定向验证**：新增 `tests/browser/scenarios/r30-daily-host.scen.js`，四视口 **72 条读数、fail=0**：
  首屏页签条五档与标签 `生活织机|总结案头|纪念日|心境|成就簿` / 首档真挂 `.daily-root` /
  点「总结案头」真挂 `.sm-root`（18 子节点）/「纪念日」`.ad-root`（14）/「心境」`.mood-root`（23）/
  「成就簿」`.ach-root`（30）/ 点回「生活织机」本体与页签条同在 / 四条旧入口重定向到 `daily#那一档`
  （`hostTab=summdesk|annidate|mood|achievement`）/ `VirtualPhone` 四个槽位齐。
  相关套件定向复跑：v324 16/0、v255 13/0、v3130 19/0、v3550 18/0、v3650 24/0、v3660 23/0、v4190 19/0、
  v3370 58/0、v3420 84/0、v4100 24/1（只差 C2 的 readings 回放，见下）、config-engine-ledger 9/0。
- **账本重压**：`tests/audit/app-entry-ratchet.json`（ceiling 70）、`config/engine-ledger.js`、
  `tests/audit/file_size_ceiling.json`（+ `r30_merge_note` ⑭段，**458418 行 / 51 个大文件**，比第 10 组 +113；
  注：`scan_file_size_ceiling --write` 不会保留 `r30_merge_note`，需像前几组一样手工补回并追加新段）、
  `tests/audit/status-ledger.json`（场景 43 → 44）、`PLAN.md`（`apps_id` 70 条 id）、`tests/audit/app-refactor-ledger.json`、
  `reach-map`、`event_subscribers`、`dead-method / dead-module` 基线（新增 0）。
- **顺手修了一处 HEAD 上既有的红（不是本组引入，已实测对比 HEAD 同样红）**：
  `tests/browser/scenarios/o4-style-lazy.scen.js` 的 `o4-receipts` 读数 `loaded=0` ——
  `index.js:12807` 在懒加载分支里把 `window.VirtualPhone._r25O4.collect` 覆盖成**冻结快照** `() => col`
  （打开宿主时 needsim / soundkit 的样式回执还没落盘，快照就永久停在 0），改成
  `() => (appStyleLoader ? appStyleLoader.collect() : col)`（活读数）。一行改动，`index.js` 仍 15947 行（天花板未动）。
  改后 `o4-style-lazy` 四视口 fail=0、`tests/r25_o4_style_lazy.test.mjs` 10/0；全量浏览器门分 8 批重跑
  （44 场景 / **2272 条读数** / FAIL 0）并回放落盘 `tests/audit/browser_readings.json`（mode=replay，
  `tests/system-v4100.test.mjs` C2 转绿 25/0）。
- **与文档的分歧（如实记下）**：第四节原建议桌面小件「并入 settings 的二级页或直接删」，本轮选了 `daily` 当宿主；
  这是执行口径上的偏离，理由是宿主可用性与体积（见上）。若后续坚持并入 `settings`，需先给 `settings` 造页签白名单
  与 `config/tab-source.js` 行，再按同一支笔迁移。

### 第 12 组·外观自定义（widget ← avatarframe / keyboard / stickerdesk）【已完成】
- **入口**：`config/apps.js` 删 3 条注册（注册数 70 → **67**，各留一行 R30 占位注释；ratchet 基线下调到 67 +
  history 追加第 12 组）；`config/app-lazy-routes.js` 删 3 行（`APP_LAZY_ROUTES` 58 → 55）；
  `config/app-consumption-matrix.js` 删 3 行；`config/app-library.js` 删 3 键。
  **模块本体一行未删**（`apps/avatarframe/`、`apps/keyboard/`、`apps/stickerdesk/` 全留，
  它们的目录就是本体目录 ⇒ 不需要 `MERGED_APP_HOME_DIRS` 例外）。
- **宿主选型**：三只同属「外观自定义」族（头像框 / 口癖联想 / 表情包册），宿主取 `widget`（自定义组件）——
  它自身早就有页签语义（`APPS` 引用 + `home-widget-face.js` 读数面）且体量可控（`widget-app.js` 337 行）；
  `clock` 虽然自带四档底栏，但那条底栏是它自己的路由（`cl-tabbar`），不能当宿主。沿用前 11 组「先选活着的宿主」。
- **能力挂载点**：`apps/widget/widget-app.js` 337 → 425（+88）—— `WIDGET_HOST_TABS` 四档
  （自定义组件 / 头像框 / 口癖联想 / 表情包册）、`setTab()` 白名单写成内联四档数组、
  `_ensureSubApps()` 懒建三只子实例并挂 `window.VirtualPhone.avatarFrameApp` / `keyboardApp` / `stickerdeskApp`、
  `_renderSelf(body)`、`_renderHostShell(tab)`（`hostTabBarHtml(..., { maxCols: 2 })`，页签体 `.wgt-hub-body`，
  `ensureMergedAppAssets(tab)` 补投子 App 样式，异常写「页签加载失败：<tab>」）、`render(container)` 改走宿主壳、
  构造期 `_hostTab='widget'` 与三个子槽位全部置 null、`onChatChanged()` 连 `window.VirtualPhone.*` 槽位一起丢。
  `config/tab-source.js` 新增 `widget` 四档 array 行（与 `setTab` 逐条对账）。
- **子 App 接宿主容器**：`avatarframe-view` / `keyboard-view` 的 `render(target)` 记 `_container`、
  `avatarframe-app` / `keyboard-app` 的 `render(container)` 记 `_mountTarget` 再转发；
  `widget-view` 的 `render(target)` 记 `_container` 且 `_bindEvents` 事件根改为
  `this._container || shell.getContentContainer()`；`stickerdesk-view` 的 `_mount(target)` 改成
  「同容器复用旧根、换容器重建 root」（`this._container === container` 判断）。
- **旧入口不失效**：`config/app-merge-aliases.js` +3 别名 +3 页签（`avatarframe` / `keyboard` / `stickerdesk` → `widget`，
  页签同名）；`config/task-entry.js` 的 `materials` 卡片靶心 `{ appId:'stickerdesk', tab:'board' }` →
  `{ appId:'widget', tab:'stickerdesk' }`。本组三只**没有** `OPEN_REF_KINDS` 靶心，故宿主未加 `openRef`。
- **踩到的坑（写在账上）**：宿主自身**不能**被自己的合并删掉 —— 删条目脚本按 id 列表误删了 `widget`，
  `config/apps.js` / `config/app-lazy-routes.js` / `config/app-consumption-matrix.js` 三处都得从 HEAD 取回原行才恢复
  （registry 报「R1 有 1 个 App 定义了桌面图标却没有懒加载分支：widget」、`system-v3550` 报 `row-missing:widget`）。
- **改过的判据**（不删只换规格）：`tests/system-v3270` E1（`avatarframe` 已并 ⇒ 改按
  「别名真源 → 宿主已注册 → 宿主真 import 并挂 `<Cls>App` → 懒加载行不得再占」；`shop` 第 9 组并进 `asset`
  后同型，一并换口径）；`tests/system-v3270` E4 / `tests/system-v3280` E4 的「前缀全仓唯一」给
  「浏览器只读探针场景（一个写样式动作都没有）」开窄豁免（与 `_probe-bazaar` 同规格，源码与 `index.js` **不**豁免）；
  `tests/system-v4188` E1（`keyboard` 不再单列，改查 `widget` 的真 import / new / 槽位）；
  `tests/audit/app-entry-ratchet.json` ceiling 70 → 67 + history；`tests/r14_o1_app_reachability` 硬下限 70 → 67。
- **定向验证**：新增 `tests/browser/scenarios/r30-widget-host.scen.js`，四视口 **64 条读数、fail=0**：
  四档页签条与标签 `自定义组件|头像框|口癖联想|表情包册` / 首档真挂 `.wgt-root` /
  点「头像框」真挂 `.avf-root`（71 子节点）/「口癖联想」`.kb-root`（52）/「表情包册」`.sd-root`（66）/
  点回「自定义组件」本体与页签条同在 / 三条旧入口重定向到 `widget#那一档`
  （`hostTab=avatarframe|keyboard|stickerdesk`）/ `VirtualPhone` 三个槽位齐。
  定向套件：21 个相关套件 **345/0**（重压台账后 `r23_o1_file_size_ceiling` 转绿）；
  全量浏览器门分 8 批重跑（**45 场景 / 2336 条读数 / FAIL 0**）并回放落盘 `tests/audit/browser_readings.json`
  （mode=replay，`system-v4100` C2 转绿 43/0）；
  权门 `syntax`（2087 文件）/ `registry`（APPS 67 · 懒加载分支 67 · 未覆盖 0）/ `import-resolve`（2524 条）/ `keys` /
  `app-entry-ratchet`（注册 67 · ceiling 67 · 已并入 39）全绿。
- **账本重压**：`tests/audit/app-entry-ratchet.json`（ceiling 67）、`config/engine-ledger.js`、
  `tests/audit/file_size_ceiling.json`（+ `r30_merge_note` ⑮段，**458505 行 / 51 个大文件**，比第 11 组 +87；
  注：`scan_file_size_ceiling --write` 不保留 `r30_merge_note`，需像前几组一样手工补回并追加新段）、
  `tests/audit/status-ledger.json`（场景 44 → 45）、`PLAN.md`（`apps_id` **67 条 id**）、
  `tests/audit/app-refactor-ledger.json`（目录 102 / 已重构 64 / 内核不纯 32 / 无内核 6 / unknown=0）、
  `tests/audit/lifecycle_declarative_baseline.json`（`rebuilds.R30-收尾-12`：`slots 80 → 77` / `app_slots 65 → 62` /
  `app_slot_share 81.25% → 80.52%`，接线点 59、App 出口 47、非 App 12、P1/P2/P3 16/20/23、签名 89/1/1/8、
  App 类 99 一字未动，`criteria_pass_count 0`，verdict 仍 `not_done`）、`reach-map`、`event_subscribers`。
- **与文档的分歧**：无分组偏离 —— 外观自定义三只未在第四节单列，本轮按「先合并同类」自选成组；
  若后续想把 `widget` 本体再并进 `settings`，需先给它造页签白名单与 `config/tab-source.js` 行，再按同一支笔迁移。
### 第 13 组·案头小件（focus ← punchcard / usage / cardtable）【已完成】
- **入口**：`config/apps.js` 删 3 条注册（注册数 67 → **64**，各留一行 R30 占位注释；ratchet 基线下调到 64 + history 追加第 13 组）；
  `config/app-lazy-routes.js` 删 3 行（`APP_LAZY_ROUTES` 55 → 52）；`config/app-consumption-matrix.js` 删 3 行；
  `config/app-library.js` 删 3 条库条目 + 3 条类目键。**模块本体一行未删**（`apps/punchcard/`、`apps/usage/`、`apps/cardtable/` 全留）。
- **宿主选型**：三只同属「案头小件」（打卡 / 洞察 / 牌桌案头），宿主取 `focus`（番茄钟）—— 它常驻案头、
  `focus-app.js` 体量小且没有自己的多档页签；`usage` 自带 `uq-tabs` 两档、`timeweaver` 自带 `tw-tabs` 五档，
  「已经有页签面」的一律不当宿主（否则套两层页签），这条口径沿用前 12 组。
- **能力挂载点**：`apps/focus/focus-app.js` **+89/-2** —— `FOCUS_HOST_TABS` 四档（番茄钟 / 打卡 / 洞察 / 牌桌案头）、
  `setTab()` 白名单写成内联四档数组、`_ensureSubApps()` 懒建三只并挂
  `window.VirtualPhone.punchcardApp` / `usageApp` / `cardtableApp`、`_renderSelf(body)`、
  `_renderHostShell(tab)`（`hostTabBarHtml(..., { maxCols: 2 })`，页签体 `.fc-hub-body`，`ensureMergedAppAssets(tab)` 补投子 App 样式）、
  `render(container)` 改走宿主壳、构造期 `_hostTab='focus'` / `_mountTarget=null` / 三个子槽位全部置 null、
  `onChatChanged()` 连 `window.VirtualPhone.*` 槽位一起丢。`config/tab-source.js` 新增 `focus` 四档 array 行（与 `setTab` 逐条对账）。
- **子 App 接宿主容器**：`focus-view` / `punchcard-view` / `usage-view` 的 `render(target)` 改为
  `const container = target || (…getContentContainer…)`；`punchcard-app` / `usage-app` 的 `render(container)` 记 `_mountTarget` 再转发；
  `cardtable-app` 的 `render(container)` + `cardtable-view` 的 `_mount(target)` 改成「同容器复用旧根、换容器重建」
  （`this._container === container` 判断，多一行 `_container` 记账）。
- **旧入口不失效**：`config/app-merge-aliases.js` +3 别名 +3 页签（`punchcard` / `usage` / `cardtable` → `focus`，页签同名）；
  `config/task-entry.js` 的 `materials` 卡片靶心 `{ appId:'punchcard', tab:null }` → `{ appId:'focus', tab:'punchcard' }`。
- **踩到的坑（写在账上）**：① 锚点脚本第一次半途失败（`ANCHOR FAIL focus-ctor 0`）—— 脚本在改 ctor 之前就已经把
  import / `FOCUS_HOST_TABS` / view 侧改动写盘，重跑必撞锚点；核实 8 个文件改动齐全（`FOCUS_HOST_TABS`、`_ensureSubApps`、
  `.fc-hub-body` 都在位）后**没有重跑**，直接续接验证。② 新场景里「根节点 className 以 `-root` 结尾」的断言在焦点本体上会红 ——
  `focus-view` 的根节点是 `fc-root fc-app`（多类名串，`endsWith('-root')` 为假），改 `includes('-root')` 才成立。
- **改过的判据**（不删只换规格）：`tests/system-v3260` C1 改 `async () =>` 并按 `mergedHostOf(id)` 分叉 ——
  `punchcard` 走「别名真源 → 宿主已登记 → 别名页签非空 → 宿主懒加载分支在场 → 该 appId 不得再占独立懒加载行 →
  宿主真 import / new `PunchcardApp`」，`regexfilter` 未并，原断言一字未动；
  `tests/audit/app-entry-ratchet.json` ceiling 67 → 64 + history；`tests/r14_o1_app_reachability` 地板 67 → 64；
  `tests/_lazy_routes.mjs` `MIN_ROWS` 52 → 49。
- **定向验证**：新增 `tests/browser/scenarios/r30-focus-host.scen.js`（四视口 **64 条读数、fail=0**）：四档页签条与标签
  `番茄钟|打卡|洞察|牌桌案头` / 首档本体根节点挂上 / 点三档各挂子根（`.pc-root` / `.uq-root` / `.ct-root`）/
  点回「番茄钟」本体与页签条同在 / 三条旧入口重定向到 `focus#那一档`（`hostTab=punchcard|usage|cardtable`）/
  `VirtualPhone` 三槽位齐。定向套件：19 个相关套件 **285/1**（唯一红是 C1），改判据后 **30/0**，再补跑 7 套 **118/0**；
  权门 `syntax`（2087 文件）/ `registry`（APPS 64 · 懒加载分支 64 · 未覆盖 0）/ `app-entry-ratchet`（超基线 0）全绿。
- **与文档的分歧**：第四节未单列「案头小件」这一组，本轮按「先合并同类」自选成组；宿主取 `focus` 而非主屏壳，与第 12 组同一支笔。

### 第 14 组·系统小件（workflow ← regexfilter / share / iot）【已完成】
- **入口**：`config/apps.js` 删 3 条注册（注册数 64 → **61**，各留一行 R30 占位注释；ratchet 基线下调到 61 + history 追加第 14 组）；
  `config/app-lazy-routes.js` 删 3 行（`APP_LAZY_ROUTES` 52 → 46）；`config/app-consumption-matrix.js` 删 3 行；
  `config/app-library.js` 删 3 条库条目。**模块本体一行未删**（`apps/regexfilter/`、`apps/share/`、`apps/iot/` 全留）。
- **宿主选型**：三只都是「系统小件」（正则过滤 / 近场快传 / 智能家居），宿主取 `workflow`（工作流）——
  它自己本来就有设计段与运行台账，是这一族里唯一带「宿主面」的；`share` / `iot` 都是单页案头，没有自己的页签。
- **能力挂载点**：`apps/workflow/workflow-app.js` **+87/-2** —— `WORKFLOW_HOST_TABS` 四档（工作流 / 正则过滤 / 近场快传 / 智能家居）、
  `setTab()` 白名单内联四档数组、`_ensureSubApps()` 懒建三只并挂
  `window.VirtualPhone.regexFilterApp` / `shareApp` / `iotApp`、`_renderSelf(body)`、
  `_renderHostShell(tab)`（`hostTabBarHtml(..., { maxCols: 2 })`，页签体 `.wfl-hub-body`，`ensureMergedAppAssets(tab)` 补投样式、
  异常写「页签加载失败：<tab>」）、`render(container)` 走宿主壳、构造期 `_hostTab='workflow'` / `_mountTarget=null` / 三个子槽位置 null；
  换会话清理写进**原有的** `onChatChanged()`。`config/tab-source.js` 新增 `workflow` 四档 array 行。
- **子 App 接宿主容器**：`regexfilter-app` / `share-app` / `iot-app` 的 `render(container)` 记 `_mountTarget` 再转发；
  `regexfilter-view` / `share-view` / `iot-view` 的 `render(target)` 记 `_target`（`this._target = target || this._target || null`），
  并把 `refresh()` 里的回退调用改成 `this.render(this._target || undefined)` —— 否则子页签一刷新就把自己画到外壳上；
  `workflow-view` 的 `_mount(target)` 加 `this._container` 判断（`this.root.isConnected` 判断保留）。
- **旧入口不失效**：`config/app-merge-aliases.js` +3 别名 +3 页签（`regexfilter` / `share` / `iot` → `workflow`，页签同名）。
  本组三只**没有** `task-entry` 靶心，故 `config/task-entry.js` 一字未动。
- **踩到的坑（写在账上）**：① `workflow-app.js` 原本就有一个 `onChatChanged()`（里面有 `this._design = new WorkflowDesign(this); this.render();`），
  合并脚本在 ctor 之后又插了一个同名方法 —— `tests/system-v4040` C7 的 `app.indexOf('onChatChanged()')` 命中到**假的那个**，
  前 400 字符里找不到 `new WorkflowDesign(this)` 就报红。处置：删掉新增的方法，把清理语句并入原有 `onChatChanged()`，
  且**必须放在 `this._design = new WorkflowDesign(this);` 之后**（放在前面会把设计段挤出 400 字符窗口，实测距离 289 字符才安全）。
  教训：宿主已有同名方法时先 grep 再决定插入位置。② `apps.js` 的块删除脚本在 `share-app.js` 上撞 `ANCHOR FAIL 2`（
  `this._view = null;` + `this._load();` 在构造函数与 `onChatChanged` 各出现一次），改用含
  `this.state = defaultShareState();` 的唯一上下文才定位成功。
  ③ 顺带发现第 12 组漏账：`config/app-library.js` 的 `APP_CATEGORY` 没有 `widget`（`tests/system-v4990` A1 红），
  本轮补 `widget: 'social'`（自定义组件＝形象族）并删掉第 14 组三只被并 App 残留的类目键（`regexfilter` / `iot` / `share`）——
  该套件 19/0 转绿。
- **改过的判据**（不删只换规格）：`tests/system-v4186` E1（`iot` 已并 ⇒ `async () =>` + `mergedHostOf('iot')==='workflow'`、
  `apps.js` 不得再有 `id: 'iot'`、别名页签非空、`app-lazy-routes` 不得再有 `apps/iot/iot-app.js`、宿主真 import / new `IotApp`，
  会话前缀 / 键归属 / 重绑表三处一字未放）；`tests/system-v4187` E1（`share` 同型，断言 `ShareApp`）；
  `tests/system-v4040` C7 未改判据，产品侧按「只留一个 `onChatChanged`」修正；
  `scripts/dead-export-check.mjs` 的 lazy-route `cls` 下限 52 → 46（与 `tests/_lazy_routes.mjs` 的 `MIN_ROWS=46` 同一口径，仍 fail-closed）；
  `tests/audit/app-entry-ratchet.json` ceiling 64 → 61 + history；`tests/r14_o1_app_reachability` 地板 64 → 61；
  `tests/_lazy_routes.mjs` `MIN_ROWS` 49 → 46。
- **定向验证**：新增 `tests/browser/scenarios/r30-workflow-host.scen.js`（四视口 **64 条读数、fail=0**）：四档页签条与标签
  `工作流|正则过滤|近场快传|智能家居` / 首档真挂 `.wfl-root` / 点三档真挂 `.rgx-root`（50 子节点）· `.share-root`（14）· `.iot-root`（56）/
  点回「工作流」本体与页签条同在 / 三条旧入口重定向到 `workflow#那一档`（`hostTab=regexfilter|share|iot`）/
  `VirtualPhone` 三槽位齐。定向套件：11 个相关套件 **201/3**（`v4040` C7、`v4186` E1、`v4187` E1）→ 三红全消后
  18 套 **372/1**（唯一红是 `v4100` C2 台账未重压）；权门 18 道全绿（`syntax` 2089 文件 / `registry`（APPS 61 · 样式投递 266 · 未覆盖 0）/
  `dead-exports`（下限 46）/ `keys` 582 / `named-import` 2470 / `bind-consuming` 新增 0 / `method-consuming` 新增 0 /
  `screen-host` 直接写外壳 0 / `app-entry-ratchet` 超基线 0）。
- **与文档的分歧**：第四节未单列「系统小件」，本轮按「先合并同类」自选成组；宿主取 `workflow` 而非 `settings`
  （`settings` 没有页签白名单，真要并进去得先造 `config/tab-source.js` 行，与第 12 组同一条口径）。

### 第 15~19 组·代理 shell 一轮推五组（memory / diagnose / daily / weibo / focus 各挂新页签）【已完成】
- **入口**：61 → **50**。逐组读数：第 15 组 61→58（`memtable` / `cotdesk` / `kettle` → `memory` 九档）；
  第 16 组 58→55（`sullydesk` / `backupdesk` / `accessdesk` → `diagnose` 六档）；
  第 17 组 55→53（`weather` / `timeweaver` → `daily` 七档）；第 18 组 53→52（`creationdesk` → `weibo` 十二档）；
  第 19 组 52→50（`clock` / `taskentry` → `focus` 六档）。**模块本体与视图一行未删、也一行未改**。
- **机制换笔（本轮的要点）**：前 14 组是「一只 App 改两处」（`app.render(container)` + `view.render(target)`），一只一只改；
  这五组把挂载收进公用件 `config/app-merge-host.js`：
  - `mergedAppShell(shell, getTarget)` —— **代理 shell**：`Object.create(真 shell)` 继承一切，只覆盖三个「挂载点读数口」
    （`getContentContainer` / `layerHost` / `screen`），三者当场都指向宿主给的容器；
  - `hostSubBodies(host, body, tab)` —— **每档常驻子容器**：每档一个 div，换档时把它搬进新页签体，其余留在外面。
  于是「把一只 App 挂进页签」变成宿主侧的一次改动，被并 App 不需要知道自己被并了。
- **踩到的坑（写在账上）**：先只做代理、不做常驻子容器时，`r30-memory-extra` 场景四视口红：
  记忆案头的**旧入口重定向**后根节点不出现（直接点页签是好的）。原因是 `memtable-view._mount` 缓存 root
  （`if (this.root) return this.root`），而宿主壳每次换档都 `container.innerHTML = …` 重建 body ⇒
  缓存 root 落到游离 DOM：画面「在」、用户看不见、控制台不报错。加 `hostSubBodies` 后 60 条读数转绿。
  这条对后面每一只「缓存 root」的视图都成立，是本轮最有复用价值的一条。
- **配置七件同口径**：`apps.js` 各留一行 R30 占位注释；`app-lazy-routes` 46 → 35；`app-consumption-matrix` 逐条删；
  `app-library` 删库条目与类目键；`app-merge-aliases` +11 别名 +11 页签；`config/tab-source.js` 五行走廊跟改
  （`memory` 九档 / `diagnose` 六档 / `daily` 七档 / `weibo` 十二档 / `focus` 六档）。
- **靶心改投（产品侧）**：`config/task-entry.js` 的 `kettle`（`#notes`）/ `cotdesk`（`#items`）两条卡片靶心
  → `{ appId:'memory', tab:'kettle' }` / `{ appId:'memory', tab:'cotdesk' }`。
- **改过的判据**（不删只换规格）：`tests/system-v3650` A6 夹具 `kettle` → `search`（kettle 已并，不再自己注册路由；
  判据治的是「按次数降序」）；同套件 C2 夹具 `kettle` → `weibo`（治的是「页签坏要如实点名」，不许被「靶心无路由」抢先）；
  `app-entry-ratchet` ceiling 61 → 50 + history；`tests/r14_o1_app_reachability` 地板 61 → 50；
  `tests/_lazy_routes.mjs` `MIN_ROWS` 46 → 35；`scripts/dead-export-check.mjs` 的 lazy-route `cls` 下限 46 → 35。
- **定向验证**：新增 `tests/browser/scenarios/r30-memory-extra.scen.js`（四视口 **60 条读数 / fail=0**）：九档页签条与标签、
  点「结构化记忆案头 / 思维链案头 / 对话水壶」各挂根节点（`.mt-root` / `.cd-root` / `.ktl-root`）、点回「记忆」本体照旧、
  三条旧入口重定向到 `memory#那一档`、`VirtualPhone` 三槽位齐。
  权门：`syntax` 2090 文件 / `registry`（样式投递 266 · 未覆盖 0）/ `app-entry-ratchet`（超基线 0）/ `dead-exports` /
  `keys` / `named-import` 全绿；`system-v3650` + `r14_o1` + `v4190` 合计 **45/0**。
- **与文档的分歧**：这几组都不在第四节的分组表里（第四节只给了大族），本轮按「先合并同类、宿主挑已有的页签壳」自选成组；
  同样的口径会继续用到收尾（目标 14~16 个入口）。

### 第 20~23 组·四家大宿主续收（入口 50 → 38）【已完成】
- **入口**：`config/apps.js` 删十二条注册（50 → **38**，ratchet 基线同步下调到 38，history 追加一条）；
  `config/app-lazy-routes.js` 删 12 行；`config/app-consumption-matrix.js` 删 12 行。
  分组：memory ← graph / search / plotline / chars / place / profile（九档 → 十五档）；
  asset ← traveldesk / affairs（六档 → 八档）；weibo ← worldpulse / doujin / pvdesk；
  daily ← calendar（七档 → 八档）。
- **机制补丁**：给 `mergedAppShell`（代理 shell）补第三个读数口 `setContent` ——
  `phone-shell.setContent(html, viewId)` 会 `_applyViewLayerState` 改历史栈并 `layerHost(viewId)` **另建图层**，
  被并 App 在宿主页签体里调它等于「把宿主壳整个换掉」（页签条一起没）。代理把它改写成
  「往本次挂载现场写这一段 html，不碰图层栈」，语义与 setContent 的被并用法一致。
  这一条覆盖 calendar / notifications / search / gacha / worldpulse / tarot / honey-view / poker-view 一族。
- **改过的判据**（不删只换规格）：`config/task-entry.js` 五条靶心改投宿主 + 页签
  （`search` → `memory#search`、`pvdesk`/`doujin` → `weibo#pvdesk`/`weibo#doujin`、`calendar` → `daily#calendar`、
  `traveldesk` → `asset#traveldesk`）；`system-v3650` A6 夹具两次换人（`pvdesk`/`search` → `music`/`album`，
  判据治的是「按次数降序」，不是「某只 App 必须在位」）；`system-v4990` A2 17 → 14、
  `CORE_APP_IDS` 撤 calendar/worldpulse/search、A4 负控制锚点 `calendar` → `album`、C1 覆盖率下限 50 → 30；
  `config/app-clusters.js` 的 `CORE_DESKTOP_IDS` 里 `calendar` → `memory`（八格不变）。
- **踩到的坑**：① 脚本向 ctor 插槽位时锚点被别处命中 ⇒ 重复声明（daily 的 `_calendarApp` 插了两回）；
  ② `index.js` 的分支切割不能按固定尾串（calendar 的分支尾部多一个空行），改成「按行定位 + 前向扫描 keep_marker」；
  ③ `graph` 分支后面紧跟的是 `} else {` 而不是下一个 `} else if`，keep_marker 要特别指定。

### 第 24~25 组·两家大宿主（入口 38 → 25）【已完成】
- **入口**：注册数 38 → **25**（ratchet 25 / 地板 25 / MIN_ROWS 16 / dead-export cls 下限 16）。
  honey ← honeytext / dirtytalk / loverspace / date / tarot / peek（七档）；
  games ← gamesprotocol / gacha / pokereval / wwrules / ucrules / cheat / mofo（八档）。
- **机制**：honey-view 与 poker-view 都走 `phoneShell.setContent(html, '<宿主>-main')`，
  render 本体不能直搬 ⇒ 两家宿主同款处理：原 `render()` 改名 `_renderSelf()`（正文一行不改），
  新增 `setTab`（内联白名单）/ `render()`（调 `renderMergedHost`）/ `_hostContainer()`
  （统一取 `.phone-view-current`）/ `_ensureSubApps()`（懒建被并实例）。
- **配置七件之外的两处结构下限**：`scripts/registry-audit.mjs` 的 `MIN_APPS` 30 → 12 与
  `MIN_BRANCHES` 30 → 12（治的是「枚举器挂了导致空对空全绿」；真基线由 app-entry-ratchet 看守）。
  顺带修掉一处文案错用（懒加载分支那条报错原先引用了 `MIN_APPS`）。
- **踩到的坑**：`lazy-routes 少删了: mofo` —— mofo 根本不在懒加载表里，它在 `index.js` 的内联分支上；
  撤入口时要按「这只 App 的入口到底写在哪」分头删，不能只看一张表。

### 第 26~28 组·收尾三组（入口 25 → 16）【已完成】
- **入口**：注册数 25 → **16**（ratchet 16 / 地板 16 / MIN_ROWS 10）。
  wechat ← line / theater（三档）；settings ← notifications / freehome / block 三只系统小件
  **+ widget / workflow / diagnose 三只自带页签壳的宿主**（七档，嵌套）；daily ← focus（九档，focus 自身六档嵌套）。
- **通用宿主壳三件套**（`config/app-merge-host.js`，本轮新增，前 19 组是逐只手写壳、一只 30~60 行）：
  `hostBarInto`（幂等贴页签条 + sticky）、`ensureHostBarWatch`（MutationObserver 补贴观察器：
  本体档重绘常把条整体换掉，条没了就再贴；同一容器只挂一次）、
  `renderMergedHost(host, spec)`（一支笔：本体档 `selfRender()` 原样画再贴条；被并档画 hub +
  `hostSubBodies` 常驻子容器 + `ensureMergedAppAssets` 补投样式 + `sub.render()`）。
  **画完再取一次挂载点**：本体档走 `phoneShell.setContent` 时会按 viewId 建/换图层
  （wechat 是 `wechat-main` / `wechat-chat-<id>`，settings 是按 html 推断的 `settings`），
  往「画之前」抓到的节点贴条等于贴在已经不显示的那一层上 —— 画面正常、入口没了。
- **宿主套宿主（嵌套合并）的两件配套机制**：
  ① `config/app-merge-aliases.js` 的 `mergedChainOf(appId)` —— `mergedHostOf` 保持「单值、禁链式」
  （id 改写面的真源，被多套件按字面断言），另开一支给出整条链：`tab` = 最后一跳（宿主自己那一档）、
  `innerTab` = 第一跳（被并宿主内部那一档）。`index.js` 的别名改写从「单跳」改成「整条链的落点」——
  否则 `diagdesk → diagnose`（而 diagnose 已并进 settings）会落在**没人注册的中间宿主**上：
  点了没反应、控制台一声不响。
  ② `config/app-open-detail.js` 的 `innerTab` 字段 + `renderMergedHost` 的消费点：
  外层 tab 投宿主的 setTab，内层 innerTab 投**子宿主自己的** setTab —— 深度不再丢。
- **settings 的内联分支补投递口**：`index.js` 的 `appId === 'settings'` 分支此前没有 `applyOpenDetail`
  （投递只在表驱动分支上），「打开 settings#页签」的六条旧入口会悄悄降级成设置首屏。
  按第 8 组 phone / 第 10 组 music 的同型修法补上：先归一载荷、再投页签、最后 render。
- **改过的判据**（不删只换规格，逐条留痕）：
  `system-v3650` 的 B 面改为「沿别名链跟到最后一跳」（表项 ≥ 一层宿主即可，但必须落到注册入口上）；
  `system-v4990` A2 14 → 12（`CORE_APP_IDS` 撤 mofo / notifications）、
  A3 由「system 壳必须存在」换成「壳的有无必须与数据一致」（system 只剩 settings 且在桌面核心八格里，
  壳成员为 0 ⇒ 桌面不该凭空多一个空文件夹）、C1 覆盖率下限 30 → 12；
  `style-v4-delivery` D8/D8b 由「宿主必须已注册（禁链式）」换成「链必须终止在已注册 App 上」；
  `r24_line_sim` A11 由「line 自己注册六处」换成「line 并进 wechat 的三处接法」（库类目那条撤掉：
  不在 APPS 里的类目键会被 v4990 A1 判红）；
  `tests/_lazy_routes.mjs` MIN_ROWS 10 → 5（量的是**表行数**：16 个入口里 9 只走内联分支，表里只剩 7 行）；
  `scripts/dead-export-check.mjs` 的 cls 种数下限 10 → 5（16 条入口共用 7 种 cls）；
  `scripts/lifecycle-audit.mjs` 的槽位下限 20 → 10（内联分支新建实例只剩 19 个，其余由宿主懒建）；
  `tests/audit.test.mjs` 的「APPS 顺序稳定」下限 25 → 12；`tests/r24_o4_theme_tokens` 主色抽取下限 20 → 12；
  `tests/r23_o1_file_size_ceiling` 里 settings-app.js 天花板 11655 → 11714（真读数重压）。
- **删掉的一处死口**：`apps/calendar/calendar-app.js` 的 `attachPhoneShell` —— 它唯一的调用点
  （index.js 日历内联分支的「实例已存在 ⇒ 接上新 shell」）随第 23 组撤掉，method-consumption 判据实测
  全仓零调用。删除处留了墓碑注释（为什么删、真要改 shell 该怎么做）。这不是「功能变少」：
  日历实例现在只由 daily 的 `_ensureSubApps` 创建，构造期就拿到代理 shell。
- **改过的一个真缺陷**：honey 的 `_ensureSubApps` 曾把两只子实例挂成 `dirtytalkApp` / `loverspaceApp`，
  而换会话重绑表（`ST_PHONE_REBIND_APP_KEYS`）与懒加载表里的键一直是 `dtApp` / `loverApp` ⇒
  lifecycle 门报「定义了 onChatChanged 但无任何接线路径」。改成与表一致的键后转绿。
  这条说明：**被并 App 的 `VirtualPhone.<key>` 槽位名不是随便起的**，它是壳与重绑表之间的契约。

### 第一阶段收口：入口 16 个 · 合并已完成，下一步才是「真融合」
- **现状**：注册入口 **16**（wechat / weibo / honey / games / wangxiang / phone / diary / music / album /
  settings / health / memory / reading / asset / archive / daily）；已并入宿主、模块本体与视图**一行未删**的
  App **90** 只（见 `scripts/app-entry-ratchet.mjs` 的读数行）。
- **这一阶段做成的是「入口收敛」**：注册位、懒加载路由、库条目、矩阵行撤掉，能力靠宿主页签 + 代理 shell 挂载。
  **还没做成的是「真融合」**——被并的 App 仍然以「一个完整的、独立的 App」的形态活在页签体里：
  自己持有 `phoneShell` 读数口（走代理）、自己的页签条、自己的 `onChatChanged`、自己的存储前缀、
  自己的一套 `<id>.v3.css` / `<id>.v4.css`。用户在页签里点开的仍然是「另一个 App」，不是一个页面的一个区块。
- **第二阶段要做的三件事**（按代价从低到高，下一轮从这里接着做）：
  ① **槽位与生命周期统一**：被并实例不再各挂 `window.VirtualPhone.<key>`，改由宿主的一个注册表持有；
  换会话只调宿主的 `rebind()`，宿主按表转发 —— 现在这张表在两个地方各写一遍（`ST_PHONE_REBIND_APP_KEYS`
  与宿主的 `_ensureSubApps`），已经出过一次键名漂移（见上一节的 honey 缺陷）。
  ② **样式合流**：合并后 `<id>.v4.css` 与 `<id>.v3.css` 仍按「一只 App 一份」投递，页签体里其实只用到
  其中几块；第二阶段按「宿主一份 + 各档差量」重排，顺带把 `ensureMergedAppAssets` 的三次投递收成一次。
  ③ **视图去壳**：真正「成为所属 App 的一部分」要求被并的视图不再自带整页骨架（标题栏 / 页签条 / 滚动容器），
  而是接受宿主给的区块容器。这一刀要逐只改视图，代价最高，也最接近用户说的「不是独立的存在」。
- **纪律不变**：任何一步都不许「为了让判据变绿」而删功能；判据只换规格、不删判据；
  入口数只许降（`app-entry-ratchet` 的 ceiling 已到 16）。
