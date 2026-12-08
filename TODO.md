# TODO / 迭代积压 — ruby-phone
>
> **第二十七期已立项（2026-12-06，目标版待定 / 基线 v4.218.0）**：`R27-O1～O18 / R27-X1～X18`
> （双仓合计 72 项，全部为产品项；判据/台账/审计脚本为每项默认纪律，不占名额）。
> **本期不加 App**：`apps/` 已 102 个目录 / 265515 行 / 2247 处交互绑定 —— 缺的不是功能，是玩家面。
> 实测：**7 个 App 交互数为 0**（`moments` / `investigation` / `darknet` / `audio` / `network` / `security` / `hardware`），
> **8 个只有 1~4 处**（`caphealth` / `accessdesk` / `sullydesk` / `ledger` / `tarot` / `lexiscore` / `freehome` / `keyboard`），
> 而 `asset` **9402 行只有 7 处**、`memory` **9966 / 30** —— 万行级却没有面。
> O 线：`O1~O15` 逐 App 补页面，`O16~O17` 拆 `wechat` / `settings`，`O18` 治万行无面。
> X 线：十八项一律**成对交付**（机制内核 + 玩家可操作面 + 随存档持久化），缺一件不立项 ——
> 时长专注 / 往年今日 / 线索墙 / 转写摘要 / 暗网信誉 / 网络诊断 / 安全体检 / 硬件仪表盘 / 健康周报 /
> 访客登记 / 预算分类 / 塔罗日志 / 大事记 / 角色可见范围 / 桌面小组件 / 离线模式 / 权限面板 / 备份迁移。
> · [优化十八项](.agents/notes/proposed/architecture/2026-12-06-product-optimization-v27.md)
> · [拓展十八项](.agents/notes/proposed/feature/2026-12-06-product-expansion-v27.md)。
>
> **交付进行中（2026-12-08）**：`R27-O17` 已落地 —— 设置页立 View 边界：12 段 `render*Section` 的整函数体搬到
> `apps/settings/settings-views/`（6 个页文件 171/96/203/109/102/1,047 行 + `shared.js` 31 行），主文件
> **12,863 → 11,334 行**，同名方法只留一行委派；12 个分区与改前基线**逐字节相同**（最大 83,100 字符）。
> 判据 `tests/r27_o17_settings_view_boundary.test.mjs` **140/140 绿**（A 边界结构 / B 字节对拍 / C 负控制三件 / D 台账）。
> `R27-O16` **第一批已落地**（2026-12-08）：微信第四页 **设置=`apps/wechat/settings-view.js`** 立起来（`showSettings` 530 行 HTML 整段搬出、
> `this.`→`app.`、`wechat-app.js` 8,801→8,273 行）；**统一数据口**锁死（全仓唯一 `new WechatData`，四页都经 `app.wechatData`）；
> **逐页字节/存档对拍地基**建好（设置页 HTML sha + 四页操作序列存档字节 sha，判据 `tests/r27_o16_wechat_view_boundary.test.mjs` **15/15 绿**）。
> `R27-O16` **第二批已落地**（2026-12-08）：`chat-view.js` 拆骨 —— 媒体/表情内核 `apps/wechat/chat-media-core.js`（`chatMediaCore` 85 方法 2,362 行）+ 互动面板内核 `apps/wechat/chat-panel-core.js`（`chatPanelCore` 73 方法 4,942 行）按 R22-O1/O2/R25-O1 配方搬出（对象字面量 + 类体后 `Object.assign` 原型混入 / `body_sha256` 逐字节 **158/158** / 单份实现 / 运行时原型全在）；**`chat-view.js` 18,455 → 11,192 行**，计划验收「单文件 <12000」达成。判据 `tests/r27_o16_chat_split.test.mjs` **9/9 绿**（台账 `tests/audit/wechat_chat_split.json`）。
> **O16 已收尾（2026-12-08）**：真机交互回归补齐 —— `tests/browser/scenarios/_probe-wechat-o16.scen.js` 真 Chromium **13/13**（四页 会话/通讯录/发现/我 逐个切过去真渲染 + 设置页 settings-view 整页 29,312 字符真渲染 + 朋友圈 moments-view 可进 + 两拆分内核在浏览器真 import 执行 getTwemojiUrl('😀')→…/1f600.svg / handleMoreAction 73 方法 + 无未捕获错误）；并修掉一处账实不符弱守卫：`tests/audit/wechat_page_boundary.json` 的 chat-view `line_count` 18,455→**11,192**、`remaining_work` 清空，判据加 **A3b**（行数=真读数 + <12000 + 与 chat_split 台账同源）→ `r27_o16_wechat_view_boundary` **15→17/17 绿**。诚实边界：探针覆盖「四页能开+关键页真渲染+两内核真执行+无报错」，不替代逐个红包/通话/生图弹窗的状态机全路径点检。
> `R27-O18` **已落地**（2026-12-08）：治「万行无面」——① 引擎账目 `tools/gen_engine_ledger.mjs`（`822b674`）把每个 App 劈成「面层 / 内核」两摞**逐文件数行**并点名「未被面层 import 的内核模块」；asset 页 `_engineCard` + memory 账目页签各挂一张只读总览。② **memory「删一条」做成真入口**：`MemoryCore.deleteEntry(id)` + 视图「最近沉淀」每行 `🗑`（`.mem-del-btn`，span 不触图标按钮 a11y 门），删单条**连记忆池同正文副本一起摘并重建感官索引** —— 删后总数 -1 且 `recall()` 不再命中；判据 `tests/r27_o18_memory_delete.test.mjs` **31/31 绿**（含负控制：只删 longTerm 不摘池副本则仍能检索到）。③ **`asset`「释放无用资源」改判不成立**（`apps/asset/` 是理财 App，无语义，硬造只会是假按钮），只交付「如实说明 + 引擎账目卡」这一半。台账 `file_size_ceiling`（memory-view 1,773→1,781、全仓 423,987→424,039）/ `app-refactor-ledger` / `engine-ledger`（memory 面 3,897→3,905、内核 6,092→6,136）已 `--write`。
>
> ---
>
> **第二十四期（2026-11-18，历史留档 · 陈旧，勿当现行读）**：`R24-O1～O9 / R24-X1～X9`
> （双仓合计 36 项，全部为产品项；判据/台账为每项默认纪律，不占名额）。
> **本期不给「再加一个 App」名额**：101 个 app / 345 个 config 模块，「记录 / 展示 / 追踪」这一层已经饱和。
> 只做底座与整机级：`O1` 持久层 v2（schema/迁移/配额）· `O2` 虚拟滚动兑现（R21-O1 的欠账）·
> `O3` 启动预算 · `O4` 主题令牌与双模 · `O5` 媒体内存 · `O6` 设置中心信息架构 · `O7` 数据体检 ·
> `O8` 键盘与焦点 · `O9` `cheats.js` 数据/代码分离（**接 R23-O8「未开工」那一项**）；
> `X1` 状态总线 · `X2` 权限面 · `X3` 第三方 App 装载 · `X4` 整机可携 · `X5` 离线演示 ·
> `X6` 多语言 · `X7` 角色自主行为预算 · `X8` 后台语义 · `X9` 锁屏与「今天」。
> 证据：[2026-11-18-product-evidence-v24](docs/planning/2026-11-18-product-evidence-v24.md)
> · [优化九项](.agents/notes/proposed/architecture/2026-11-18-product-optimization-v24.md)
> · [拓展九项](.agents/notes/proposed/feature/2026-11-18-product-expansion-v24.md)。
>
> **排队中（非现行排序，勿当现行读）**：第二十五期【兜底与拆骨】[roadmap-v25](docs/planning/2026-11-18-product-roadmap-v25.md) ·
> 第二十六期【从能跑到能移交】[roadmap-v26](docs/planning/2026-11-18-product-roadmap-v26.md)。两期各 18 项，双仓每期合计 36 项。
> 路线图条目带 `【实读】` / `【待复核】` 两态：**`【待复核】` 开工前必须先出实读证据**，否则当轮不进交付。
> **R24 立项前核对已记账，勿再当缺口重提**：全局搜索 `config/spotlight-universal-search.js`、撤销面 `config/undo-capability.js`、
> 文件级沙箱 `config/virtual-file-system.js`（`APP_SCOPES`）、租约内核 `config/runtime-resource-lease-budget.js`、
> 跨 App 事务 `config/crossapp-transaction-stack.js` —— 五项均已存在。
>
> **交付进行中（R24，2026-11-18）**：`R24-X1` 已落地 —— `config/phone-facts.js`（事实通道：known/stale/unknown 三态 +
> 单发布者铁律 + 回执环形台账），判据 `tests/r24_x1_phone_facts.test.mjs` **26/26 绿**；
> `R24-X7` 已落地 —— `config/actor-autonomy-budget.js`（四态 allowed/suppressed/exhausted/disabled + 可回源铁律 +
> 五类默认额度），判据 `tests/r24_x7_actor_autonomy.test.mjs` **30/30 绿**。两者均进 `index.js` 的 `_bridgeChecks`。
> 已过门：`syntax` / `import-resolve` / `dead-exports` / `named-import` / `doc-path-claim` / `weak-coercion`（新文件零命中）。
> **存量红（与本轮无关，留待全量阶段统一处理）**：`system-v4980` A1（PLAN 基线表 348/450/14805 vs 磁盘 349/472/14808）、
> `weak-coercion` 报 `config/v23-trace.js` 两处弱口径（R23 交付件，本轮未改）。
> **[v4.199.0 已修] `system-v255` A5**（「rebind 表内每个 App 都实现了 onChatChanged」）——表内 `v4.187.0`~`v4.192.0`
> 新增的 **15 个表项从未实现该处理器**：share / call / social / daily / keyboard / pokerEval / wwRules / ucRules /
> biliFmt / musicCore / weiboText / honeyText / phoneText / gamesProtocol / diagnoseReason。换会话时
> `phone[key]?.onChatChanged?.()` 是可选调用，所以只是**静默不重绑**（不报错）；`v3550` C1/C3 只守反方向
> （「定义了必须在表里」与「表里键要有挂载点」），因此这条口径长期无人看守。缺陷形态两类：**本就有 `_load()` 的**
> （5 个）让 `onChatChanged()` 直接调 `_load()`（keyboard 需先回默认值，因为 `_load` 只在存储有值时才覆盖）；
> **试算台类**（10 个）把构造函数里的初始化体抽成 `_initFromStorage()`，构造与换会话共用同一条路径（不抄第二份）。
> `iotApp` 顺手补 `_load()` 重取（它真的把设备状态串了会话）。判据仍由 `system-v255` / `system-v3550` 守。
>
> **[v4.199.0 全量实跑：HEAD 上就已红的 20 个套件，本版不掩盖也不假装修完]**。证据：用 `git archive HEAD`
> 打干净快照，逐个串行复跑并与工作区结果逐条对比；本版自己弄红的 4 个（v225 album 监听器 / v3201 文档读数 /
> v3730 status-ledger / v4148 event_subscribers）已全部修完并验证 OK。既有红清单：`system-v300` / `v3160`
> （`ENOENT .sourcematerial/Adult_Romance_DirtyTalk_WorldInfo_v941.json`）/ `v3170` / `v3204` / `v3211` / `v324` /
> `v325` / `v326` / `v327` / `v328` / `v3370` / `v3380` / `v3410` / `v3770` / `v4030` / `v4105` / `v4106` /
> `v4940` / `v4990` / `wechat-dynamic-avatar-glass`；`v299` 在串行复跑里超时，未进对比表（同样未修）。
> `v4990` 的病形：5 个试算台（weibotext / honeytext / phonetext / gamesprotocol / diagnosereason）没进
> `APP_CATEGORY`、没有像素图标 URL、于是被静默 fallback 进 system 壳 —— 三条都是「缺一行数据」，但补之前要先定
> 图标资产口径（`phone/icons/` 的命名与产出方式），故留待单独一轮。19 道静态门除 `check:file`（rc=2「门
> `browser` 没有登记主读数」，HEAD 上同样 rc=2，非本轮引入）外全绿。
>
> **[v4.209.0 浏览器层：新增红 0 条 / 已知红 6 条，其中 2 条本版新登记]** 全矩阵 30 场景 × 4 视口 = 1452 读数，6 条 FAIL 全是存量：4 条 o6m-background-throttle（账本里本就标了 flaky，runningAnims 受真帧驱动）+ 2 条 o2-scroll-after-app-switch（320x568 delta=68 / 768x1024 delta=64；用 git stash 在 HEAD 复现同一 delta，非本版引入）。台账 tests/audit/browser_readings.json 已从 24 场景 992 读数重生到 30 场景 1452 读数。
> **[2026-12-04 · 浏览器层真跑归因：新增红 4 条 → 判据跟随产品变更后 0 条；顺带修掉一处「永不触发的到期判据」]**
> ① 首跑 `node scripts/browser-gate-run.mjs` 得 `fail=4`，全部是 `o8-clock-bottomnav / absent-note-is-honest`（320x568 / 390x844 /
> 768x1024 / 1280x800 四档全红，excerpt「闹钟：不支持系统唤醒。」）。**不是产品坏了**：判据要求文案含「置灰」，而 `af8a2e69`
> 把秒表 / 计时器从「禁用格」接成了**真页签**（`_navCells` 里只剩闹钟 disabled、`_counterHtml` 有真面），`.cl-absent` 随之收窄成
> 一句「闹钟：不支持系统唤醒。」——这是有意的产品变更，**判据漏同步**。修法：改判据不改产品，但新契约钉死四条 ——
> `absent-note-is-honest`（点名闹钟 + 说出成因「不支持系统唤醒」+ **不得再虚报「三格」**）、新增 `counter-cells-are-real`
> （真格不许带 aria-disabled，与 ③ 成对：只钉「禁用格确实禁了」而不钉「真格没被误禁」，产品把真格标成禁用时判据反而全绿）、
> `switch-to-stopwatch-face`（切过去真有面：标题 / 按钮 / 读数位 / 高亮）、`stopwatch-keeps-nav-flush`（两屏共用外壳且底栏仍贴底）。
> o8 读数 21 → 24 条。
> ② 复跑整层：**34 场景 × 4 视口 = 1696 读数 · fail=0 · 新增红 0 条**（`ver=4.218.0`）。读数 1684 → 1696 正好是 o8 新增 3 条 × 4 档，
> 这条算术自洽本身就是「新判据确实被加载了」的证据。台账 `tests/audit/browser_readings.json` 已走 `tools/browser-readings.mjs`
> 直线模式重生：34/34 场景 · 1696 读数 · FAIL 0 · 962020ms · gate exit=0。
> ③ 顺手照出一处真缺陷：`browser-gate-run.mjs` 的到期判定写成 `curVer === KB.expires_at`，而版本号**单调上升** ⇒ 过了 4.110.0 就恒 false。
> 现场：账本 140 条全 open / 到期版本 4.110.0 / 当前 4.218.0，门照样打印「账本到期版本 4.110.0」并 exit 0 —— **到期纪律从未被执行过**。
> 抽 `scripts/browser-ledger.mjs`（纯函数 `verCmp` / `ledgerExpired` / `ledgerZeroHit`）改为 `>=` 比较，并补「账本挂着但本期零命中」
> 提示（不自动清账，清账要人签字）。新套件 `tests/browser-ledger.test.mjs` **15/15 绿**，其中 B1 逐字复刻修前表达式：
> 断言它在本现场为 `false`、新函数为 `true` —— 负控制钉的是缺陷本身，不是「函数存在」。
> ④ 全量第二跑（`--test-concurrency=1`）当场撞上一条时间相关 flaky：`apps-bilibili-v4` 的 A2。原因是 `buildFallbackBilibiliPayload` 的种子
> 是 `query|floor(now/60000)`（**每分钟换一批**），而判据把「生活这一格必须非空」当硬条件。扫 3000 个分钟窗口实测：旧判据 **11/3000 红（0.37%）**
> ⇒ 平均约 270 分钟必红一次。修法仍是「改判据不改产品」（分钟级换批是有意的刷新节奏）：把「某个分区非空」换成
> `assertPartitionIndex()` 三条与窗口无关的口径（数据里有的分区都取得到且本分区内容在自己页里在场 / 被别页捞进来的内容自己也必须有出口 /
> 数据里没有的分区必须为空），并配 A2N 负控制五条（取不到 / 本区不在 / 藏内容 / 凭空造 / 分区不足）+ 一条正控制。
> 新判据在同一批 3000 窗口上 **0 红**。**过程中被产品当场纠正一次**：第一版写的「分区页签只出本分区」在真数据上立刻红（`getFeed('运动')`
> 返回 `tname='体育'`）—— 查真源得知 `bili-data.js` 有**同义组**表（`追番=番剧/国创/动画`、`科技=科技/数码`、`运动=运动/体育`、
> `娱乐=娱乐/影视`、`影视=影视/电影`），兄弟分区共页是产品语义，不是串味。
> **未做**：`npm run check` 的 22 道门一条都没全跑（只跑了新增套件）；下文那 20 个 HEAD 既有红套件一个都没重跑核对。
> **v4.210.0 待办（v4.218.0 实测复核后降级为「待观察」）**：apps/wechat/chat-view.js 的窗口化重算 —— 当初记的是「重开时渲染条数变少（nodes 2251 → 2206），恢复的 scrollTop 落在与原窗口不同的行边界上，差约一行高（68 / 64px）」。
> **2026-12-04 复核**：同一现象跑了 8 次（320x568 ×2 / 390x844 / 768x1024 ×3 / 1280x800，外加 1 次 8 个 `yes` 占满核心的负载档），nodes 仍按同一量少（2285 → 2240，−45，与当初 −45 同量），但 `before = ledger = target = landed = after`、`restoreMax === finalMax`、锚点读数同一条消息同一位移（`m9898 @ -39.3245` / `m9893 @ -28.8544` …）⇒ **「差一行高」在现行代码上复现不了**。故不按「确认缺陷」处置，但**代码里那两条成因仍在**，不撤销记录：
> ① 恢复后只在 `maxTop === 0` 时补一次复校（`maxTop` 非零但内容还没排完的 clamp 情形没人管）；② 记账是纯 px，而窗口化列表渲染条数会变 —— 纯 px 在没有「锚点」兜底时天然会漂。
> 若要彻底消除（而不是「现在不发作」），仍应做方向 ②：按 `message id + 行内偏移` 记账。真做时判据现成：`o2-scroll-after-app-switch`（px ≤2）+ 兄弟读数 `o2-visible-message-after-app-switch`（锚点 ≤2px），两条必须同时绿才算「位置真记住了」。

> **第二十三期（2026-11-17，已收口 · 历史留档）**：`R23-O1～O9` 收口 8/9（`O8` 未开工，已移交 `R24-O9`），
> `R23-X1～X9` 全部交付（`config/v23-trace.js` 166 行 + 32 条判据）。下方记录保留为历史。
>
> **交付记录（2026-11-17）：R23-X1~X9 九项已落地并带闸。** 桥在 `config/v23-trace.js`（166 行），
> 消费点 `index.js#_bridgeChecks['_r23Trace']`；判据 `tests/r23_x_trace.test.mjs` 32 条全绿（含 2 条负控制）。
> 行数台账重压：837 文件 / 402843 行（+165）。**O8 `cheats.js` 数据治理仍未开工。**> **第二十三期已立项（2026-11-17，目标版待定 / 基线 v4.157.0 `7cac358`）**：`R23-O1～O9 / R23-X1～X9`
> （双仓合计 36 项，全部为产品项；判据/台账为每项默认纪律，不占名额）。
> 证据：[2026-11-17-product-evidence-v23](docs/planning/2026-11-17-product-evidence-v23.md)
> · [优化九项](.agents/notes/proposed/architecture/2026-11-17-product-optimization-v23.md)
> · [拓展九项](.agents/notes/proposed/feature/2026-11-17-product-expansion-v23.md)。
>
> **第 0 刀（不占名额，先于一切施工）：v22 账实对账。**
> 立项实勘发现 R22 **拓展九项桥文件已全部落盘**（`settings-filter` / `a11y-audit` / `pin-top` / `dnd-schedule` /
> `contact-group` / `call-transcript-segments` / `diary-search` / `wishlist` / `chat-bubble-theme` /
> `cross-app-clipboard` / `reading-progress`，共 11 座），但**优化九项多数未落地**
> （`chat-view.js` 仍 19977 行 / 裸钟仍 83 处 / `zero_test_dirs` 仍 10 / 事件欠账仍 5），
> 而 CHANGELOG 写的是「十八项同批交付」。按本仓纪律：**发现账实不符先记账**，
> 把 R22-O1~O9 逐条重登为 **已做 / 部分 / 未做**，**不许用一个「补登」抹平两种事实**。
>
> 下方第二十二期记录保留为历史；**其优化九项不得按「已交付」读取**，拓展九项可按已交付读取但不得重做。
>
> **【R23-O1 读数更正（2026-11-17，`52863c48` 之后）】** 上面「`chat-view.js` 仍 19977 行 / 裸钟仍 83 处 / `zero_test_dirs` 仍 10 / 事件欠账仍 5」
> 是**立项实勘时**的读数，**现已全部收口**，原文保留只为留痕：
> · `chat-view.js` **18531 物理行**（R22-O1 抽渲染内核 389 行、R22-O2 抽通话内核 1137 行，均逐字节搬迁 + 闸）；
> · 裸钟 **71 处**（wall 71 / story 0 / unknown 0；跨 `chat-view.js` 63 + `chat-call-core.js` 8，白名单按 `file:line` 对账）；
> · 零测试目录、5 条事件欠账、通知横幅、未读角标、无障碍均已带闸收口。
> · 「无上界门」**已关**：`tests/audit/scan_file_size_ceiling.mjs` + `file_size_ceiling.json`（全仓 **835 个 `.js` / 402654 行 / 大文件 45 个**，最大 `data/cheats.js` 27611；默认上限 1200 + 逐文件 / 总量双棘轮）。
> · 所以 R23 的施工起点不是「先补十项欠账」，而是**在已收口的基线上做结构与方法学**（方法体内切片的等价性口径 → 第二大的 `settings-app.js`）。
> **【R23-O2 结构线交付（2026-11-17）】方法体内切片从「想法」变成「可复跑的读数 + 真切片」**：
> · 读数：`tests/audit/scan_body_slice_candidates.mjs` → `body_slice_candidates.json`（READY/TUPLE/NOT_YET 三档 + 每档理由 + `own_depth_returns` 行号）。它自己也被现场纠错四次：
> ① `switch` 的 `case` 片段不是合法语句块；② 按行深度过滤会把 `if` 块里的 `return` 误判成「嵌套回调」→ 改成按字符扫 + 花括号**种类**栈；
> ③ 段内声明在段后仍被用（`executeSend`）要回传；④ 只出现在模板字面量 `${}` 里的引用会被 scrub 抹掉（`presetHtml`）→ 逃逸检测同时看原文行。
> · 落地：`bindEvents` 体内两段 → `apps/wechat/chat-input-bind.js`（逐字节不动 / `this` 经 `.call` / 零 import）。`chat-view.js` 18531 → **18449**，`bindEvents` 690 → **607**，事件挂载 48 条逐条不变。
> · 判据：`tests/r23_o2_body_slice.test.mjs` 23 条（L1 逐字节 4 / L2 调用点 6 / L3 运行时 5 / 探针自检 6 / 台账 2），含负控制。
> · 诚实的代价：全仓行数 402654 → **402678（+24）**（切片固有成本），已压在 `file_size_ceiling.json` 并写在 note 里。
> **【R23-O3 前置发现（2026-11-17，已并入上一提交之后的同一轮）】先测再切，测出的第一个问题不是「切哪段」而是「账本不对」**：
> · `settings-app.js`（12362 行 / 104 方法，`bindEvents` **5374 行**、`render` 2308、`renderImageGenerationSection` 1028、`bindApiConfigEvents` 649）—— 前两个大方法在探针里都报 **0 个候选**。
> · 查清是**括号账本漂移**：`findMethod` 用原文行靠花括号配对定方法边界，深度判定却用清洗后的行，两本账混用 ⇒ `settings-app.bindEvents` 漂移 **-2**、`chat-view.renderMessage` 漂移 **+1**；基准一错，所有块都被「深度≠基线」挡掉。
> · 已加漂移自检：方法体首尾净深度不相等 ⇒ 盖 `unreliable` 章并进 `summary.unreliable_methods`；R23-O2 已切两段 drift 均为 0，本批结论不受影响。
> · 也试过「边界改用清洗后行算」：结果 renderMessage / settings-app.bindEvents / renderImageGenerationSection 直接**找不到方法**。两边各有一本错账 —— 必须修账本，不能二选一。
> · 所以 **O3 第一步不是切片**：让 scrub 抹内容时保留括号计数，把两本账收成一本；之后读数才从 unreliable 变可信。本项已写成判据（`tests/r23_o2_body_slice.test.mjs` 的漂移自检条，修好会翻红提醒更新）。
>
> ---
> **第二十二期原立项（2026-11-16，目标版 v4.157.0 / 9a8adcf）**：`R22-O1～O9 / R22-X1～X9`
> （双仓合计 36 项，全部为产品项；判据/台账为每项默认纪律，不占名额）。
> 证据：[2026-11-16-product-evidence-v22](docs/planning/2026-11-16-product-evidence-v22.md)
> · [优化九项](.agents/notes/proposed/architecture/2026-11-16-product-optimization-v22.md)
> · [拓展九项](.agents/notes/proposed/feature/2026-11-16-product-expansion-v22.md)。
> 下方第二十一期记录（R21 十八项，已于 v4.156.0 全部交付）保留为历史，不按旧勾选直接施工。

> **现行产品待办（2026-11-11）**：第二十一期 `R21-O1～O9 / R21-X1～X9`（双仓合计 36 项）。
> 立项依据全部来自 2026-11-11 实勘机器读数，见 [第二十一期产品证据](docs/planning/2026-11-11-product-evidence-v21.md)。
> [优化提升九项](.agents/notes/proposed/architecture/2026-11-11-product-optimization-v21.md) · [拓展创新九项](.agents/notes/proposed/feature/2026-11-11-product-expansion-v21.md)。
> **基线** v4.140.0 / `827ecdc`。下方所有更早期号均为历史记录，不按旧勾选直接施工。
>
> **本期只开四条真缺口（每条都有机器读数）**：
> ①`R21-O1` R17-O2 的 60fps 虚拟滚动**只出读数不改渲染**（`chat-view.js` 3618–3651 行注释自认）⇒ 兑现它；
> ②`R21-O2`/`X1` 时间单源 story 档还剩 6 处真·内容时间轴（`loverspace`×2 / `music` / `piggy` / `chat-view`×2）⇒ 收口；
> ③`R21-O3`/`O4` `chat-view.js` 19775 行无上界判据 + 覆盖率从未被读过 ⇒ 补上机器守；
> ④`R21-O7`/`O8`/`O9` `FORWARD=2` 纯转发层 + 跨 App 一物多账 + 事件派发无订阅 ⇒ 三笔结构性收尾。

---
> **最近更新：v4.218.0**（两段：① 修用户贴出的真机族缺陷 —— 15 格被切成 12+3、dock 前三格只有底色、`!important` 被摘后 legacy 层内部反压，并补上「样式链路不可观测」这条自证；② 把 `apps/hardware/` 整目录内核化：8 个文件 637 行 → `hardware-core.js`（785 行 / 54 导出，只引 `config/num-gate.js`）+ 8 个只剩「取钟 + 写回」的壳，新增 `tests/apps-hardware-core.test.mjs` 19 条。本版自己抓到的缺陷形态：判据只验「属性在场」不验「几何与层序」（七套静态判据全绿而手机是坏的）；以及内核化后四处判据把「判定搬进内核」读成「声明与源码不一致」（页签真源只扫 app 一面 / 交接清单锚点停在旧版号 / 边界文档读数停在 1751 / 大文件台账停在旧行数）。本版验收：浏览器门四档视口 × 34 场景 1676 读数全绿（含新加的「可视区不得压 dock、溢出必须可滚」两条），但**真机仍未验收**——「背景黑的烂的、不像 iOS 26/27」这条等用户看控制台有无「宿主未加载设计系统样式」提示。详见 [ITERATION_LOG.md](ITERATION_LOG.md) 迭代 323）
> **上一更新：v4.199.0**（App 重构：回改沿用了 8 个版本却没有出处的「20 版 60 只 App」这个数，22 处文字改为不带手抄数的「App 重构」；新增 tools/gen_app_ledger.mjs + tests/audit/app-refactor-ledger.json 把「已重构 8 / 待重构 93 / 目录 101 / id 105」变成机器可读账；判据 tests/system-v4199.test.mjs 16 条，全绿）
> **上一更新：v4.198.0**（App 重构计划第八批：跨 App 重复口径收敛第六炮 —— HTML 转义面 `esc`，18 份逐字全等的复制件收敛为 `config/esc-face.js`；判据 tests/system-v4198.test.mjs 14 条，三道静态门禁全绿）
> **上一更新：v4.197.0**（App 重构计划第七批：跨 App 重复口径收敛第五炮 —— 宽松文本规整读取面 `str`，24 份逐字等价的复制件收敛为 `config/loose-str-face.js`；判据 tests/system-v4197.test.mjs 10 条，19 道门禁全绿）
> **上一更新：v4.196.0**（App 重构计划第六批：跨 App 重复口径收敛第四炮 —— 字符串规整读取面 `safeStr`，15 份逐字等价的复制件收敛为 `config/str-face.js`；判据 tests/system-v4196.test.mjs 9 条，19 道门禁全绿）
> **上一更新：v4.194.0**（App 重构计划第四批：跨 App 重复口径收敛第二炮 —— 文本读取面 `toStr`，31 处逐字等价的复制件收敛为 `config/text-face.js`，12 处 export 形 + 19 处私有形转调；判据 tests/system-v4194.test.mjs 11 条，19 道门禁全绿）
> **上一更新：v4.191.0**（App 重构计划第一炮：weibo / honey 两件的文本与数值归一面抽成独立内核，源类 15 个方法体改为一行转调；wechat 件纯度未达抽取条件顺延；判据 tests/system-v4191.test.mjs 15 条，19 道门禁全绿）
> **上一更新：v4.190.0**（大件抽取：undercover 规则 / bilibili 换算 / music 歌词与播放模式 三件可纯化部分一次抽成独立内核，源类一行未动（music 只把 6 个方法体改成转调内核）；判据 tests/system-v4190.test.mjs 19 门全绿，16 道门禁全绿）
> **上一更新：v4.189.0**（大件抽取：poker 牌型评估 / werewolf 规则判定 两件可纯化部分抽成独立内核，源类一行未动；判据 tests/system-v4189.test.mjs 21 门全绿，16 道门禁全绿）
> **上一更新：v4.188.0**（R21-X6/X7/X8/X9 批次 F 收官四座一次交付：X6 App 变动摘要 —— 唯一桥 config/app-change-digest.js 三态面七归因，phone:goHome / phone:openApp 双咽喉只记剧情毫秒锚点不补墙钟，微信列表顶部画变动条且仅 digest 面出现（一直待着不动不出现 = 验收语对照半边）；X7 设备物理叙事 —— config/device-physical-narrative.js 六档四态、电量档压过温度档、normal 恒零候选（电量 90% 一句都不提 = 对照半边）、频率门 fail-closed（权重读不到不许提），挂生活流 onTick 电量被 tick 后那一拍，face 走中枢唯一读数口、weight 来自在场仲裁，候选挂 _x7 由角色挑；X8 恢复点差异预览 —— config/backup-diff-view.js 覆盖先于新增、appsTotal 全量计数与可截列表分离（自检抓到计数被上限污染的真缺陷：18 个 app 被截成 12 仍按 12 报）、默认只勾新增不默勾覆盖，backupdesk 快照面接线并消掉 App 层自拼的第二份文案（文案唯一实现归桥）；X9 剧情周回顾 —— config/weekly-recap.js 四态分形每条可回源、空周逐字说「本周没什么特别的事」不编条目、轮转抽取防话痨 app 独吞、自检首跑抓到用例设计错（perAppCap=2 时 2 个 app 永远凑不满 5 条是上限语义在工作），宿主惰性聚合四源事件账挂 _x9Events，日记封面顶部画「📅 本周回顾」。判据 tests/system-v4157.test.mjs 48 例全绿（v4156 E4 版本锚同步改下限形，复跑 19 例全绿）。上一版：R21-X3 静音与勿扰的剧情内解释：唯一桥 config/silence-narrative-bridge.js 纯函数六时段桶五态分形，通知咽喉在免打扰门处把「为什么没看到」只讲成候选句挂 window.VirtualPhone._x3，宿主只在产候选时记 silence_told_cursor，桥零写零 IO。判据 tests/system-v4156.test.mjs 19 例全绿。批次 F 至此全部交付（X4 于 v4.154.0、X3 于 v4.155.0、X6/X7/X8/X9 于本版）。）
> **现行产品待办（2026-11-03）**：第十四期 `R14-O1～O9 / R14-X1～X9`，见[优化计划](.agents/notes/proposed/architecture/2026-11-03-product-optimization-v14.md)、[拓展计划](.agents/notes/proposed/feature/2026-11-03-product-expansion-v14.md)及[批次与证据](docs/planning/2026-11-03-product-evidence-v14.md)。下方第十三期和更早状态均为历史记录；第十四期十八项（R14-O1~O9 / R14-X1~X9）已于 v4.124.0 全部实施并通过十九道门禁 Exit Code 0 全绿收口，已完成提交与推送（commit 2c06d60）。
> 上一版留痕 v4.54.0（第六期批次 F 两项：R6-X7 跨媒介互动连载 + R6-X9 平行人生试玩场）保留在下方历史段。
# TODO / 迭代积压

> **历史产品待办（2026-10-31）**：见 [PLAN.md](PLAN.md) 的**第十三期 R13-O1～O9 / R13-X1～X9**（优化九项 + 拓展九项，与上游 LonSha 第十三期 `L13-*` 合计 36 项）；本轮仅完成计划制定，不代表功能已实施或升版。下面保留旧迭代记录，不按“最近更新”或旧勾选直接施工，不把守卫/台账扩建当新产品项。
>
> **本文件此前从未被机器守住过**（这正是 R13-O7 的立项理由）：`PLAN.md` 有 `tools/gen_plan_baseline.mjs` 守着三行读数，而本文件顶面版本自 v4.54.0 起一路落后 45 个版本无人察觉。R13-O7 要求把该工具射程扩到 PLAN / TODO 两处并新增换挡判据。
>
> **历史期号指针（勿当待办）**：第四期 R4 见本文件下方 `2026-10-15` 段；第六期 R6 见 `v4.54.0` 段。
> 自主迭代模式下的待办清单。按「先修缺陷 → 再优化体验 → 后加功能」排序。
> 每轮迭代完成后更新（完成项移入 `ITERATION_LOG.md` 对应迭代并在此删除）。
---
- **跨仓分歧的收账闭环 —— v3.20.5 已交付（交接前收尾：真去上游改对并提交，台账自动归零）**
  v3.20.4 把上游那两格登记成台账项等提交，本轮走完另一条路 —— 上游提交 `813ab3a`
  （`checkpointCompare` 三格：`v3.252.0` / `readLonshaCheckpointFace@1` / 下游已接入；
  上游门禁 236/236 · 2397 断言 · 0 失败）。下游按**提交态**重冻，R11 **反向转红两处**逼删台账
  （登记着不存在的分歧就是掩饰）⇒ 删两条后门禁报「本次 0 条（逐面一致）」rc 0 ——
  **双向闭合两向都真响过**。**判据改造 14 处**（v3204 11 处 + v3203 3 处）：原本以
  「真仓此刻有活分歧」为前提的负控制，上游一提交就失去判别力（有的直接抛异常），
  全部改为**夹具自造分歧** ⇒ 任何干净检出从上游提交态重冻都能复现同一结果（绿），
  **前提不是别人的进度，而是本仓自己的夹具**。判据 `tests/system-v3203.test.mjs`（38 条）/ 
  `tests/system-v3204.test.mjs`（35 条）/ 冻读取 `tests/audit/upstream_face_cache.json`（提交态）/ 
  台账 `tests/audit/upstream_face_lag.json`（收账空表）。
  遗留：上游那份账是否还会变（本门只读）；真宿主实机验证归 R-O3。
- **跨仓冻读取的「可回源」与「上游台账待同步」—— v3.20.4 已交付（修上一版自己交付的门）**
  **本版治的不是新功能，是 v3.20.3 自己交付的第十一道门自带的一处真缺陷**，且它是**跨轮复核**
  才现形的（交付当轮门全绿）。实测：冻读取冻下的是上游 `open_face_registry.tsv` 的**工作树态**
  （`f2977b893c27`），而上游 HEAD **提交态**是 `1ba1c5f1f49b` —— 因为上游那份 worktree 里躺着
  **未提交**的对账修正。后果两条：① **不可回源**（换台干净检出必报「表已变」，而红的理由与真处境
  **答非所问**）；② 更贵的是**把真分歧洗白**（上游提交态里 `checkpointCompare` 仍写
  `none@0`/`v3.237.0`/「下游尚未接入」，而本仓 v3.20.2 已接入 —— 判据本该响的那三格被一并冻掉）。
  四件落地：**A** 冻读取 schema `@1`→`@2`（新增 `sourceState`/`upstreamCommit`/`worktreeDirty`）；
  **B** 新增 **R10 可回源**（非 `commit` ⇒ 缺陷；`worktreeDirty` ⇒ 只作 note）；
  **C** 新增 **R11 上游台账待同步**（跨仓分歧必须逐条解释、**双向闭合**、理由必填）；
  **D** R9 复核改比**提交态**，`--from-worktree` 为显式逃生口且其产物被 R10 判缺陷。
  判据 `tests/system-v3204.test.mjs`（34 条，含 13 条真源码破坏负控制）。
  **本版自抓四条缺陷**：① 括号错位被语法门放过、只有夹具真跑才现形（语法门只证明「能解析」）；
  ② `git rev-parse --short HEAD` 尾换行污染 `upstreamCommit`（标识符不许当文本处理）；
  ③ 条目里「本套件 N 条」是**人抄的派生数**，v3.20.3 那两处仍写 32、真读数已 38 ⇒ 判据「无从核对」
  （修法：把派生数交给机器 —— `tools/sync_update_log.py` 单向回写，以判据文件真读数为准）；
  ④ 该回写脚本初版犯了**字符串替换当结构化改写**（`32` 先命中 `v3203` 的 `32` ⇒ 把另一个套件名
  改成 `v3803`，污染两份文件，已回改留档；修法：由捕获组 span 定位替换）。
  遗留（不属本版，留档）：上游那两格尚未提交，故以台账项登记，**上游一提交即自动转红**逼删。
- **跨仓外供面的「声明 ↔ 真码」对账 —— v3.20.3 已交付（第十一道门）**
  **本条此前从未被机器守住过**：上游 lonsha **v3.253.0** 交付跨仓外供登记表
  （`tests/audit/open_face_registry.tsv`，5 面 × 9 列），其守卫 `scan_open_faces.mjs`
  的边界**逐字**写着「`consumer` 列是**声明**，本脚本不跨仓核实……**真核实挂在下游**
  `scripts/bridge-contract-audit.mjs` 的 J8/J10/J11/J12」；而本仓实测
  `grep -RIn 'open_face_registry|producer_version'` **零命中** —— 上游点名的那件事，
  下游一条判据都没有。上一版对齐那三格（consumer / producer_version / standalone_behavior）
  是**人工核对**出来的，不是判据守住的 ⇒ 下次任一侧改动即静默分叉、两边门禁全绿。
  新增第十一道门 `scripts/upstream-face-audit.mjs`（九条判据 R1–R9，全部是「两处必须一致」
  而非「某处应当有」）：冻读取形态 / 面 ↔ 条目双向 / 版本同口径 / 声明（出口名 + 下限）↔ 门禁标签
  逐字一致 / 消费出口真在场 / 接入状态 ↔ 我方证据双向 / 未消费面诚实登记 / 上游实时复核。
  **形态是「冻读取 + 本仓对账」而不是直读兄弟仓** —— 上游 `scan_cross_repo_binding` 的 P2
  明令在役测试面不得引用兄弟仓库，下游直读绝对路径等于把开发机目录布局写进判据。
  两份事实分开存：冻读取记「上游说了什么」，未消费理由台账记「我们为什么还没用它」。
  判据 `tests/system-v3203.test.mjs`（38 条，含 9 条真源码破坏负控制 + 2 条探测器诚实性两向自证）。
  **本版自抓三条缺陷**：① 上一版人工对齐时两侧版本写法不同（`v3.252.0` vs `3.252.0`）而人眼放过，
  门第一次实跑把 5/5 面全列出来（修法：归一比较，不把任一侧改成另一种写法）；
  ② R6 的出口探测器有兜底模式（`^\s*<name>\s*[,:]` 在任何对象里都命中）⇒ 拆掉命名出口后判据照样绿
  ⇒ 那条判据是**假的**（修法：只认真导出语法 + 括号配对取块以支持跨行）；
  ③ 刷新报错答非所问（整表列数不符时先报「解析出 0 行」）。
  同轮更正新门初稿的「两门共号」（第十道门归 v3.12.0 的 weak-coercion，本门为第十一道）。
  **边界**：裸跑只保证「冻读取 ↔ 本仓」一致（未给 `--upstream` 时如实报「未复核」）；
  真宿主里两个插件各是什么版本、用户能否正确处置每一格 —— 属 R-O3。
- **计划二 F7 首阶段：上游检查点「内容级只读对照」的下游消费 —— v3.20.2 已交付**
  **本条此前挂着的缺口（「内容级对照仍是下游要新建的那部分」）在本版收口**。
  上游 lonsha **v3.237.0（R4-C）** 交付检查点族、**v3.252.0（F7 首阶段）** 补上
  `diffPayloadsDeep` + 引擎侧 `compareBranchCheckpointsDeep` / `checkpointContentDiffLines`；
  本仓此前对 `compareCheckpoints|diffPayloads|snapshot-checkpoint|LonShaSnapshot` **零消费**（第十次「建好不消费」）。
  新增只读真源 `config/checkpoint-content-contract.js`（三纪律：只读 / 不抛 / **不重算**上游差异），
  五态（缺席 / 没这面 / 读不到 / 空 / 有）各有各的话；上游**半成功态**（`deep-unavailable` 仍给键面读数）
  照原样搬运；文案口拿不到时**不返回 null**（空行与「没有差异」同形）。诊断中心接线（内核唯一取数口 +
  视图卡片「检查点内容级对照（上游只读）」），第九道门**新增 J13** 常驻守出口在场与真被消费。
  判据 `tests/system-v3202.test.mjs`（18 条，含 4 条真源码破坏负控制）。
  **边界**：真宿主里两份检查点长什么样、上游换版后是否仍同形 —— 属 R-O3。
- **计划一「共同配套」第 4 条：全量输出落文件 —— v3.20.1 已交付**
  新增 `scripts/check-file.mjs`（全量门禁落文件执行器，三条纪律：全程零管道 / 落文件即断言对象 /
  fail-closed 读不到读数即拒判），`package.json` 加 `check:file` 别名（**既有 `check` 链一字未动** ——
  执行器是**包住**它，不是替换它）。判据 `tests/system-v3201.test.mjs`（23 条，含 5 条负控制）。
  **本版自抓 4 处缺陷**：① 日志初版落仓内 ⇒ 本仓既有隔离判据（v315 B1）当场转红
  （结论：**包住门禁的工具不得改动门禁正在观测的树**）；② 执行器照抄 `process.env` ⇒
  内层 `node --test` 门自跳、**exit 0 且零读数**（结论：**不得把自己的上下文塞给门禁**）；
  ③ 判据初版按行前缀剥注释 ⇒ 把自己注释里的事故命令读成产品代码（结论：按字符状态机剥 + 两向自证）。
  ④ 固定临时日志路径导致嵌套/并发争用（结论：默认路径加时间戳 + PID，N1 从汇总读取真实路径）。
  **边界**：门禁本身在真宿主里跑得对与否，是各门自己的边界；真宿主项目另留实机记录属 R-O3。
- **计划一「共同配套」第 2 条：跨仓功能登记面 —— v3.19.0 已交付**
  新增零 import 真源 `config/crossrepo-registry.js`（16 条面级契约 × 九个字段：
  归属仓 / 起始版本 / 版本号出处 / 字段名 / 读取点 / 契约形状 / 消费点 / 失效条件 / 单独安装行为），
  判成七态（计划原文四态逐字保留 + 本仓实测压不进那四态的 gated / unverifiable / ok），
  判定顺序固定「桥在场 → 闸门 → 版本 → 字段三态」。诊断中心接线（内核取数复用既有读数、
  视图新增卡片、一行文案唯一实现）。判据 `tests/system-v3190.test.mjs`（31 条，含 8 条真源码破坏负控制）。
  **本版抓到并修掉一个真缺陷**：版本比较把预发布后缀当版本段 ⇒ 对装了 beta 的人报「版本偏低」。
  **边界**：真宿主里两个插件各是什么版本、用户能否正确处置这一格，不在本版判据范围内。
## 计划批 · 四份计划文本的落地跟踪（v3.13.0 起登记）

- **计划二 F8（手机侧·续玩简报）—— v3.20.0 已交付（本版只做可无头验收的那一半）**
  新增 `config/resume-brief.js`（五面收束 × 三纪律：读不到≠空 / 零项不给绿灯 / 行必须可回源），
  织光机新增第六面卡片（含空态），挡未来事实 + 楼层不补 0，行只指回所属 App（本仓没有跳楼原语）。
  判据 `tests/system-v3200.test.mjs`（21 条，含 4 条真源码破坏）+ 冒烟 12 项。
  **本版自抓 5 处缺陷**（判据把注释当代码 / 数源码字符串 / 注释里留字面量 / 负控制沙盒漏目录 /
  收集器宽 catch 吞掉 ReferenceError），全部留档在迭代日志与当版条目里。
  **本版不做的部分（如实登记）**：F8 的「成长档案按时点回看」「门口总览」属展示面延伸，
  与 R-O3 的实机面同批；F1~F7、F9 依赖真宿主 / 跨仓运行证据，本环境不立无法验收的门。



> 登记口径：**做完的写清编号与证据，没做的也写清**（含「本环境测不了」这一类），
> 不虚报、不用「进行中」含糊过去。计划原文见
> `/sdcard/Download/Operit/cleanOnExit/pasted_text_4509319877432985133.txt`（总纲）
> 与 `pasted_text_5641902553502186167.txt`（拓宽续篇 J~R 段）。

- **M-O3（下游侧）：注入面可选转述 —— v3.17.1 已交付**
  接上游 v3.251.0 的回执旁路（层 / token 口径 / 分阶段 / 经由路径）：**面级 10 键一字不动**，
  四格作可选转述（有则抄、无则 null，不编空对象），不进 `faceDrift`、不改零块两义 verdict。
  判据 `tests/system-v3171.test.mjs`（12 条，含三条真源码破坏负控制）；`npm run check` 十道全过。
  详见 `FOUR_RELEASE_PLAN.md` 的 Gate M-O3（下游侧）与 `ITERATION_LOG.md` 迭代 66。

- [x] **M-64 启动速度优化：追加启动耗时分析工具，识别哪个模块拖慢了启动 —— v3.13.0 完成
      （计划 #14）**：先取证再动手。实测处境三条：启动期只有两句 `console.log` 汇总
      （读得出「慢不慢」、读不出**谁慢**）、`index.js` 78 处动态加载点**零时计**、
      **没有任何面向用户的可见面**（计划里「追加分析工具」这一半根本不存在）。
      本版新增真源 `config/boot-timing.js`（零依赖叶子模块）+ `index.js` 全量接线
      （7 处锚点 + 78 处 `import` 旁听，spec 逐字不变）+ 诊断中心可见面（读数面三函数 +
      「启动耗时」卡片，三条纪律：逐段而非总数 / 不可测时绝不混进耗时排序 / 重复加载点单列）
      + 判据套件 `tests/system-v3130.test.mjs`（18 项，含 4 条真源码破坏负控制）。
      **本版是读数层、不是优化**：一条加载路径都不改（不改顺序 / 并发 / 拆包 / 预加载）,
      理由是本仓老账「没有读数的优化是把直觉当证据」。详见 `ITERATION_LOG.md` 迭代 61。
      **边界**：启动耗时数字只能在真机上看（无头环境无 `performance.now` 时整面如实退化为
      「可记账但不可测时」，不报 0）；真机视觉排版与渲染仍属未验证。
- [x] **M-65 电池优化：后台任务使用「节能模式」（降低同步频率 / 延迟非紧急任务），
      延长续航 —— v3.14.0 完成（计划 #65）**：★ 取证先于动手，实测后**推翻了
      计划预设的归因**：本仓真正的后台成本不在「同步频率太高」，而在**实例被丢弃时其
      1Hz 计时器仍在跑** —— 「没人再看得见它，但它每秒还在唤醒一次」。
      实测确证的泄漏（可复现因果链）：微信通话界面把秒表句柄存在**方法局部变量**
      `videoTimer` / `callTimer`，唯一清点是通话界面的**挂断按钮**；而「通话界面在场时
      微信实例被丢弃」可达（`index.js` 六处 `isCallOverlayVisible` 刻意阻止全局渲染即是证据）。
      **既有判据为何没拦住（两重假绿）**：签名把变量名写死为 `timer`（微信两处带前缀，不命中）；
      白名单又把这两处显式登记为「刻意保留的正常态」。本版接进实例域（`childRuntime`
      + tag 回收），并把**同类丢弃点七处一次收完**（含 `wechat-app.js` 的单例丢弃咽喉点）。
      新增「丢弃点必须先走实例出口」离开约束判据（含 2 条真源码破坏负控制）。
      **边界**：真机上的通话路径复现属未验证（门禁跑不了宿主 DOM）；
      本版修的是**句柄归属**，不是「续航实测变好」。详见 `ITERATION_LOG.md` 迭代 62。
- [x] **M-66 使用统计面板 + 联系人互动分析 —— v3.15.0 完成（计划 #52 + #53）**：
      ★ 两条计划是同一族 —— 都要求先有**采集 / 取数面**，展示面才不是编的。
      取证确认本仓此前两样都没有：全仓对 `phone:openApp` 只有一处路由消费、零处记录
      「谁被打开过、待了多久、集中在哪个时段」；互动痕迹散在微信 / 短信 / 通话三处
      且形状各不相同（会话表 + 按会话分桶的懒加载正文 / 会话套消息 / 扁平列表），
      **没有任何地方做过汇总**，故「谁很久没联系了」此前无从回答。
      实施：采集挂在两个**咽喉点**（`phone:openApp` / `phone:goHome`）而不是逐 App 插桩
      —— 清单总会漏，出口不会。落地 `config/usage-tracker.js`（采集 + 投影内核）+
      `config/contact-insight.js`（三源互动纯函数内核）+ `apps/usage/` 四件套
      （data / app / view / css）。
      **三条纪律落成机制**：单一读写门（统计键只经两个采集出口）/ 不抛（热路径异常一律吞掉）
      / 不猜（未加载会话标「条数未知」而非 0；读不到时间一律 null，**绝不补 0** ——
      0 是 1970-01-01，会算成「55 年没联系」）。
      判据 `tests/system-v3150.test.mjs`（24 条，含 8 条真源码破坏负控制）。建成时它当场报出
      **两个真缺陷**：① 采集内核的次数恒为 0（`noteOpen` 把「是否计次数」传成 `false`，
      于是「最常用功能」退化成按时长排序，界面显示「微信 0 次 · 2 小时」这种自相矛盾的读数）；
      ② 上一轮向 `index.js` 追加公告条目时吃掉了上一条末尾的逗号，导致整个 `index.js`
      无法解析（语法门提示：若损坏在 `index.js`，整个扩展不会被浏览器加载，所有 App 不可用）。
      两处均已修复并立判据钉住。
      **边界**：真机上的时长读数（扩展拿不到宿主前台信号，单次按 4 小时封顶）与
      微信正文是否真按加载标记懒加载属未验证 —— 门禁跑不了宿主 DOM。
      本版交付的是采集面与统计口径，不是「续航 / 使用习惯的实测结论」。
      详见 `ITERATION_LOG.md` 迭代 63。
      **登记迟到说明（v3.16.0 补登）**：本条与 M-64 / M-65 同属「计划批」，但 v3.15.0
      交付时只写进了 `ITERATION_LOG.md` 与公告，**漏登在这里** —— 于是按计划编号 #52 / #53
      查落地状态会查不到。v3.16.0 按该节既有格式补齐（并同时纠正了迭代 64 的门禁读数）。
- [x] **R-O1 全历史检索（搜到末楼）+ R-O2 搜索移除重依赖 —— v3.17.0 完成**：
      ★ 病根先取证：内核只有一档 600/源且是**唯一**预算来源，`items()` 全表物化，
      故第 601 楼之后的正文从未进过检索面；更贵的是它不报错 —— 面板照样说「已检索 N 条」，
      用户把「搜不到」读成「没有」。改为**两档**（快速 600 不变 / 全历史 20000、封顶 60000），
      全历史结果不进快速档缓存；条目加 `bodyFull`（600–4000 尾部余量，只进判分不进摘要，
      治「搜得到开头、搜不到结尾」）；`scanScope` 公共出口报覆盖度，页头 / 计数行 / 空态三处都带上；
      分片扫描（2000/片）带进度与取消，取消即返空（**半份结果比空结果更糟**）；
      控制器用 `_scanGen` 代际而不是清结果（清结果拦不住已在跑的那一轮把旧命中写回面板）。
      R-O2：搜索补名改走同源轻索引，search-app 导入闭包 2,689,609 B → 198,077 B，
      未压缩字节 2,473,764 → 81,144，零新增 npm 依赖。
      判据 `tests/system-v3170.test.mjs`（28 条，含 7 条真源码破坏 + 阳性对照）；
      本轮自抓三处**假绿**（破坏打在判据观测点之外）已如实记入更新说明与迭代日志。
      **边界**：一万楼真宿主里扫多久 / 滚动与渲染是否卡**未验证**（计时读数不可复算、不进判据）
      ⇒ 在拿到可运行浏览器的环境前**不宣称提速**。详见 `ITERATION_LOG.md` 迭代 65。
- [x] **R-O4 内容调用与跨 App 一致性 —— v3.18.0 完成**：
      ★ 病根先取证：四条内容生成路径（微信 / 微博 / 日记 / 日程）**各自写了一遍**
      「从末楼往回取 N 条正文」，另加短信 / 通话 / 朋友圈 / 游戏通用共 **8 处**循环，
      过滤条件、清洗钩子、正文裁剪、条目格式互不相同；更贵的是**时点面只有三处消费者、
      知情面只有一个消费者** ⇒ 四条路径都答不出「现在到底是哪一天」与「这个角色此刻知不知道这件事」，
      于是同一件事在三个 App 里说法可以不同。
      改为**单一真源** `config/context-compose.js`：`collectRecentChat()` 把循环 / 过滤 / 方向收成一份，
      **清洗与条目格式由调用方注入** ⇒ 八处既有路径行为零漂移；`contextFaces()` 一次取齐两面（走既有真源，不另算）；
      `consistencyBlock()` 收成一段生成侧约束并真接进四条路径；`retellNode()` / `retellChains()`
      把多平台转述归成**同一条来源链**（世界脉搏推给微博的动态带 `origin`），
      链上两个以上平台时明确告知生成侧「这不是互相印证的多个独立证据」。
      三条老账写进实现：三源全缺**不写日期**（绝不拿现实时间顶替剧情时间）、
      知情面只列账里**明确记着**不知情的人（silent / unrecorded 一个字不进块）、**归并规则只许一份实现**。
      判据 `tests/system-v3180.test.mjs`（20 条，含 4 条真源码破坏负控制）；
      本轮自抓三处门禁红灯（上一版专有词当版本锚 / 未记缺陷形态 / **发布条目自带错读数**）已如实记入。
      **边界**：真宿主的四条路径里模型实际收到什么、一致性块是否真影响输出、长会话检索与滚动是否卡
      **未验证** ⇒ 真宿主验证仍归 **R-O3**。详见 `ITERATION_LOG.md` 迭代 67。
- [ ] **渲染性能优化 / 大列表虚拟滚动 —— 未开工**（计划里的同类条目）。
      登记理由：本仓已有一层**能耗取证**可作前置（`tests/audit/memory_growth_probe.cjs`
      的量级基线、`docs/runtime-verification-boundary.md` 的诚实边界），但**大列表滚动的真实
      代价必须在真 DOM 上量**（布局与命中测试），本环境跑不了浏览器 ⇒ 现在立 Gate 只能立
      一个无法验收的 Gate。**在拿到可运行浏览器的环境前不开工**，不虚报进度。
- [ ] **内存泄漏检测（长时程堆增长）—— 本环境测不了**。
      已测的那一段：模块面堆**跨轮趋势**（`memory_growth_probe.cjs`，预热后按斜率判
      `linear-acceptable` / `leak-candidate`，实测 1.25KB/轮）。
      **测不了的那一段**：小时级堆增长、真实 DOM 渲染排版、宿主注入对象内存、
      V8 之外运行时内存 —— 四条已登记在 `memory_growth_baseline.json` 的 `unmeasurable` 段。
      本环境 `process.memoryUsage()` 噪声远大于信号（实测 heapUsed 抖动 GB 级，
      且探针自身即为大对象宿主）⇒ **单次字节数不作结论**。
- [ ] **崩溃自动上报 —— 本环境测不了**。需要真实宿主进程与网络出口；本仓零依赖
      （`package.json` 刻意不声明任何 dependencies，避免宿主尝试安装）且网络不可用。
      可做的前置是**错误落账面**（本仓已有诊断中心与系统通知落账层），
      但「上报通道」本身在无网络环境下无法验收 ⇒ 不立 Gate。

---

## P0 · 缺陷 / 防回归（优先做）

- [x] **上游桥读取面的「同一口径被抄 7 份」—— v2.97.0 收口**
      —— 联动侧查到真缺陷：`clock` / `ledger` 的 `probeBridge()` 把**推送型**桥的
      `snapshot`（对象）当函数调用（`bridge.snapshot ? bridge.snapshot() : null`），
      必然抛 TypeError 并被 catch 吞掉 ⇒ snap 恒为 null ⇒ 两个 App 永久显示
      「桥在但没快照」，而桥里躺着完整快照（修前实测 `桥梁实际有快照: true`）。
      根因是「桥有两种发布方式」这件事没人在机制上防：lonsha 桥 = 推送型（对象）、
      WorldAxis 桥 = 拉取型（函数），于是 9 个消费方各写一遍读取。
      收口为单一真源 `config/world-bridge.js` 的 `readPushProbe(win)`（形态判定只此一份、
      两台桥都探、如实带出上游 `sourceState` / `lastError`），9 个消费方全部改走，
      并新增**第九道门** `scripts/bridge-contract-audit.mjs` 把「同一口径只许一份实现」
      变成常驻判据（桥名单一真源 / 禁 `.snapshot(` 调用式 / 出口真被消费 / 禁自写形态判据 /
      扫描面 fail-closed）。实测：桥名自持点 9 → 0、调用式 2 → 0、自写形态 7 → 0，
      消费点 9。详见 `ITERATION_LOG.md` 迭代 29。

- [x] **上游字段三态零消费 + 归因文案表键形漂移 —— v2.98.0 收口**
      —— 沿「上游桥读取面」继续往下看自述面：上游 lonsha（v3.174 起）已在
      `snapshot.meta.fieldTypes` 里为每个顶层字段声明 `{present, kind}`，明确区分
      「源里根本没这项」与「源里给了这项、值是空」，而本仓实测**零消费**：7 个消费方一律
      写成「按对象形取值、取不到就 null」，两种处境压成同一个 `no-*-face`，
      文案还告诉用户「需插件较新版本」（对后一种处境是事实错误的归因）。
      同族第二处更隐蔽：`clock-view` / `ledger-view` 的 `FACE_META` 键写作
      `no_clock_face`（下划线形），真源常量值是 `no-clock-face`（连字符形），
      兜底又指 bridge_absent ⇒ 三种不同处境**一律显示「桥未连接」**，而当时判据全绿。
      落地：真源新增 `readPushField` / `faceFieldState`（面级裁定优先级
      present > absent > legacy-unknown > declared-empty，旧版桥如实报 legacy-null），
      7 个内核接入（粗态 state 为 empty + 细态 reason 为 upstream-empty），
      视图键改计算属性名 + 兜底如实报未知态，门禁追加 J6/J7。
      详见 `ITERATION_LOG.md` 迭代 30。

- [x] **上游注入读数（Gate R2-A/R2-B 的外供面）零消费 —— v3.0.2 收口（R2-C）**
      —— 上游 v3.215.0 把「AI 这一轮实际看到了什么」外供成快照 `injection`
      （9 键 + 逐块 6 键），v3.216.0 又把落地时机收紧到代际确认之后；本仓实测**全库零消费**
      （这是本仓反复点名的第七次「建好不消费」）。v3.0.2 新增消费侧单一真源
      `config/injection-contract.js` 并把「0 块」的**第二义**判开（候选空 vs 全被裁，
      处置方向相反）、加一格归属复核 `strayOrigin`，接入诊断中心（七卡变八卡）与织光机回望页
      （送达侧观测），并由第九道门新增 **J10** 常驻守住「注入读数真被业务面消费」（下限 2）。
      详见 `ITERATION_LOG.md` 迭代 34。
      边界：上行照旧——**不声称**消除注入槽位之外的其它迟到写（charMem / 各账本），属后续 Gate；
      真实 SillyTavern 宿主实机未验。

- [x] **上游 R1-E 九账证据面 + R1-C 投影新鲜度归因零消费 —— v3.6.0 收口（R1 收口）**
      —— 上游 v3.214.0（R1-E）把九本账收成一份可查对账面（快照 `evidence`）、
      v3.213.0（R1-C）给投影的导出期新鲜度守卫配了归因（快照 `meta.projectionFreshness`）——
      两面在本仓**全库零消费**（第九次「建好不消费」）。本轮一次接完：
      ① 证据面五态（桥未装 / 本版没这面 / 一本账也读不到 / 九账在位但没条目 / 有内容）
      **不许压平** —— 上游两条兜底同形（连 summary 的 0 都一样，归因只能看顶层 `reason`，
      拿计数去猜必猜错）；「读不到」与「没条目」处置相反（重发一轮 / 等上游修 vs 真读数）；
      ② 楼层取不到一律 `null`、**绝不写 0**（0 是「第 0 楼」这个真实读数）；
      ③ 投影新鲜度把「有面但被守卫扣下（重发一轮就好）」与「本版没这面（只能等升级）」
      判开 —— 前者正是**已发生的错读数**（不只是浪费），诊断页对照卡当场纠正。
      三个业务面真消费（诊断内核 / 全局搜索「证据」源 / 织光机出处侧观测——第 4 个同族观测面，
      同时把「取数式出口在 apps 侧零消费」的摆设形态消灭在 J12 落地之前）。
      第九道门新增 **J12** 常驻守（五个出口缺一即 corrupt；消费下限按去重文件数分别判：
      证据面 3 / 新鲜度面 1）；`tests/system-v323.test.mjs`（14 项，含四条真源码破坏负控制）。
      详见 `ITERATION_LOG.md` 迭代 49。
      边界：只读消费面（不写上游任何状态）；未验实机；上游 T8 观察项（各账 `copyItem` 的
      `finite(updatedFloor)` 把 null 读成 0）属上游单独一版的事，下游只保证不二次塌陷。

- [x] **跨仓投影契约（L-F5）—— v3.0.1 收口（下游一半，含两条遗留观察项）**
      上游侧：lonsha-memory-plugin v3.208.0 已有投影管线（声明式 `PROJECTIONS` 表 +
      三态 `ok`/`empty`/`absent` + `reason` 归因），但读数退化成 `this._lastProjection`
      之后**零外供**；**v3.212.0** 补上出口（`buildEnvelope()` + `_buildProjectionEnvelope()`，
      随桥快照 `projection` 字段外供），提交 `a6bdc56`，全量门禁 191/191 文件、1673 断言、
      审计 42/42。
      下游侧（本版）：新增 `config/projection-contract.js` 作为**消费侧单一真源**，把 envelope
      读成手机端可用的面（`contractOf` 五态 / `readProjection` 结构恒定 / given 与 withheld
      **分面** / `projectionValue` 只对 given 面给值 / `projectionLine` 总述），并落成诊断中心
      **第六面**（`collectDiagnose` 的 `projection` + `projItems`、`summarizeDiagnose` 的投影坏消息、
      视图 `_projHtml()`）。字段清单在下游**有意重复一份**（跨仓不能 import + 消费者必须能独立判
      「我认不认得这份结构」），并由 `tests/system-v300.test.mjs` 当跨仓契约快照锁住。
      套件当场捐到一个真缺陷：数值归一 `Number.isFinite(Number(x))` 会把上游**没给**的
      `revision` / `generatedAt` / `expiresAt`（null）报成 **0**（0 全是合法值 ⇒「没给」与「给了 0」
      塌成同形，「从没给过有效期」被算成已过期），已单列 `numOrNull()` 修掉。
      **两条遗留观察项已于 v3.0.1 收口**（详见 `ITERATION_LOG.md` 迭代 33）：① 业务 App
      （place / chars / plotline / clock）各增 `sourceFace()` 归属面并把读数并入 `projection()`，
      四个视图各增「数据来源」卡 —— 迁移形态是「**补归属面**」而不是「换数据源」（上游投影只外供
      6 项窄面，整面塞进投影等于把跨仓稳定契约变成上游内部结构的镜像），数据面与三态归因一个字未动；
      并补上「投影真被业务面消费」的判据（第九道门 J8，消费点下限 4）；② `readPushProbe` 的
      `sourceState` / `lastError` 已收成结构化面 `probeSelf`（诊断页第七卡 + 坏消息先说 + J9 判
      「真读出并落下成面」），与 `bridgeReport` 的账本汇总面刻意不重复。

- [x] **源头变更后的下游对齐普查（v2.77.0 只做了生活事件这一支）** ——
      **已于 v2.96.0 收口**：不再逐轮手查，改为常驻门禁
      `scripts/source-derivation-audit.mjs`（第八道门）+ 三层台账（派生库 3 / 非派生库 7），
      持续回答「枚举面有没有新增未登记的库 / 登记出口是否仍在 / 条目是否仍存活」。
      详见 `ITERATION_LOG.md` 迭代 28。以下为逐轮手查期的过程记录（保留以便追溯）。
      v2.77 修的是「源头改了/删了，下游读数停在旧值」。同一形态在别处可能还有：
      凡是从别处派生出来的读数（生活事件、时间线、搜索索引、看板计数）都要回答
      「源头改了谁负责同步」。建议做法不是逐个手查，而是复用 v2.77 的判据形状：
      给派生层加 `refresh*` / `forget*` 两个出口，逐个源头核对
      「新建 / 编辑 / 删除」三条路径是否都接了。

      进度（v2.79.0）：已查日历备忘（编辑面缺 dateKey，已修）与生活事件库（v2.77 已修）；
      已把「按 sourceId 去重的库必须三条出口齐备」固化为结构判据（system-v279 第 6 条）。

      进度（v2.81.0）：已查**搜索索引** —— `_index` 的失效时机本身没问题（面板每次打开
      `invalidate`），真缺陷在它旁边两条：① 索引**源表**只在构造时建一次，宿主上下文
      （SillyTavern）晚于构造就绪时 `tavern` 源永久缺席、换会话后仍读旧会话数组；
      ② 结果快照 `SearchView._result` 在「重开面板」这条路径上漏了作废，源头改了仍显示旧读数。
      两条均已修，并给出源注册表的「换 / 摘」出口（`replaceSource` / `removeSource`）+
      幂等登记，已固化为 `tests/system-v281.test.mjs`（含真源码破坏型负控制）。
      进度（v2.91.0）：已查**桌面角标**（各 App 看板未读计数的重算时机）。
      真缺陷不是「重算时机」，而是持久真源 `currentApps` 与渲染副本 `home.apps` 两套数组：
      `loadData()` 换新数组后，微信/微博/扑克写渲染副本、`updateAppBadge`/`saveData` 写真源，
      后写者抹掉未读或留下幽灵红点，下一次 `saveData()` 还可能用过期数组覆盖存储。
      已收口为唯一写出口 `setAppBadge`、只读真源的 `getAppBadge`、以及重建/清数据后的
      `mirrorBadgesToHome`（通知中心、微信、微博、扑克分享、打开 App 清零全部改走写出口），
      固化为 `tests/system-v291.test.mjs`。
      进度（v2.92.0）：继续查按 sourceId 去重的派生库，抓到日历这一支的漏网路径——
      `deleteMemo` 与约定投影移除都会 `forgetDomainLifeEvent`，但 `clearExpiredAutoMemos`
      批量删过期自动备忘时只改备忘数组。领域类型（work/study/travel）的过期条目被清掉后，
      时间线仍持有 `calendar:<id>:<type>`。已改走同一条回收出口，固化为 `tests/system-v292.test.mjs`。
      仍未查：日历以外、按 sourceId 去重的其余派生库。

      进度（v2.93.0）：继续摸这一支，但换了**判定入口**：不再只看「删除路径是否回收」，
      而是先问「这条派生库的源身份是否稳定」。约定支因此露馅——源键写作
      `commitment:<id>:<status>:<revision>`，把状态与修订号写进了身份：
      同一条约定每推进一次状态就换一个源身份，时间线上最多并存 5 条同源条目，
      且由于键漂移，预先写好的回收调用根本找不到它们（终态也不回收）。
      已修：源键改回 `commitment:<id>`，store 补 `removeBySourceBase`（基名或 `基名:` 族，
      兼容旧档带后缀的源键），app/data 两条出口接通，并刻意拒绝「凡不在投影里的约定事件
      一律撒掉」（proposed 本来就不进投影，那样写会误删）。
      固化为 `tests/system-v293.test.mjs`（10 条，含两条真源码破坏型负控制）；
      同时修正 `system-v274` 一条把缺陷当预期的历史判据（原先断言「应有 3 条」，
      改为断言「全程恰 1 条 + 正文跟随 + 终态回收」）。
      教训（已进本文件）：**派生库的源键里不放可变状态**——只要身份会随状态漂移，
      「新增/改写/回收三条出口」写得再齐也全是死的。

      进度（v2.94.0）：本轮主线换到**解析面**（不是派生读数，也不是存储层）：缝合「符号级 JSON
      修复器」（来源 atonal519/ST-MyriadKnots 千千结），治的是本仓最贵的那类形态 —— 模型输出的
      半合规 JSON（缺分隔逗号 / 缺冒号 / 裸键 / 尾逗号）此前只有一句朴素正则兜底，一旦不匹配就
      **整批丢数据且不报错**。四个消费点接线：健康状态桥的交接块、蜜语的弹幕/榜单、通话接听判定、
      设置页图片预设导入。
      同轮**自查修掉缝合自带的一处错读缺陷**（本仓典型的「缝合即引入」）：括号配平器原先在首个
      容器未配平时会继续往后跳，于是被截断的大对象会被读成它内层的某个小对象 —— 形状合法、
      不报错、只是内容错位。改为 fail-closed：容器没配平即整体拒判，绝不退读内层。
      固化为 `tests/system-v294.test.mjs`（16 条），含三条真源码破坏型负控制（抽掉截断闸门 /
      拆掉 fail-closed / 删掉重复键纪律，都在破坏副本上重跑同款真判据并断言转红）。
      教训（已进本文件）：**缝合进来的容错器必须自己也过一遍「只错数据」的审计** ——
      它的错法比原缺陷更隐蔽：原缺陷会丢数据（可发现），它会把数据读错成别的形状（难发现）。

      进度（v2.95.0）：这一支继续往**万象（任务/订单/背包）**摸，五条候选逐条跑真宿主探针定性：
      ① 删订单**记录**不回收背包 —— 视图文案「删除这条订单记录？此操作不会退款或恢复库存」
      判定为**设计本意**（删的是记录，不是已到手的物品），**不修**，并立下守卫防误「修」；
      ② 500 条上限与补发出口「打架」跨重载实测稳定（500→500、丢 0 增 0），**未证实**不列缺陷；
      ③ **证实**：剧情回滚移除已完成任务后，奖励物品 `task:<id>:<index>` 全部残留
      （任务已不存在、派生物品无人回收），与 v2.77→v2.93 主线完全同形；
      ④ 同口径 `abandonTask` 也不回收（该出口当前被 UI 挡住，但口径必须一致）。
      已修：新增**整族回收**出口 `_removeInventoryItemsBySourceBase(base)`（收基名本身或 `基名:` 族 ——
      一条任务最多 10 份奖励各占一键，精确键回收凑不出 `<index>`，等于一条都收不掉），
      两条路径接通并落盘，保留精确键出口给进度回滚（快照里有真键）。
      固化为 `tests/system-v295.test.mjs`（11 条，含破坏树自证 + 三条真源码破坏型负控制）。

      进度（v2.82.0）：本轮普查**换了失效面**（从「派生读数」转到「加载链与资源沉淀」），
      抓到三类新形态，已修并固化：① 静态 import 路径指错（`apps/games/sudoku/sudoku-view.js`
      少退一层 ⇒ 游戏大厅 App 打不开；新增第七道门 `npm run import-resolve`，289 条说明符
      全解析）；② 构造期全局监听器重建即沉淀（GamesApp/PokerApp 实测 5 轮 +10，已修至 0）；
      ③ prompt 钩子幂等 guard 不一致（MemoryCore 是六处里唯一缺守卫的，已补齐）。
      下游对齐这条主线本身仍在（看板计数重算时机已于 v2.91.0 收口，见上）。

      进度（v2.83.0）：换到「存储层损坏恢复」这一面，抓到 D1 —— 命名空间被写成
      **非普通对象**时写入静默丢失（`!x` 判据只挡 undefined/null/''/0/false）。
      实测六场景矩阵：字符串与数字 → `set()` 抛错但只进 console.error（调用方拿到
      已 resolve 的 Promise，**丢掉且不报**）；**数组 → 最危险**：字符串键能赋值、
      能读回（本会话正常），但 `JSON.stringify` 不序列化数组的字符串属性 ⇒ 一落盘全丢。
      已修：共用守卫 `_ensureNamespaceStore`（判据收紧为「必须是普通对象」+ 原值留档
      `__corrupt_backup`），chatMetadata 与 extensionSettings 两处同口径；
      `tests/system-v283.test.mjs` 共 15 条固化。
      进度（v2.84.0）：继续沿存储层再下一层，抓到 **D2 —— 「删除」出口同义不同形**：
      `set(key, null)` 实测**不是删除**，而是把 null 写进存档（键仍在 store 里、
      值为 null、并且**真的进 JSON**）。危害不在多存了个 null，而在全仓对同一个键
      存在**两套结论相反的判据**（同一个键、同一份存档：判据 A 说「在」、判据 B
      说「不在」）：`get()`/`set()`/`remove()` 用 `!== undefined` ⇒ 认为「键存在」；
      `loadApps()` 用 truthy 判据 ⇒ 认为「没有存档」，转去读兜底。
      注意分歧面**不是 defaultValue** —— `get()` 另有第二道 `value !== null` 兜底，
      修前它也返回默认值（初稿论断被负控制测试 9 证伪，已据实改正，
      判据改落 `criteriaDisagree`）。
      调用点实测 3 处（`wechat-data.js:542 / :1754 / :4794`），**全部本意就是删除**。
      已修：`set()` 把 null/undefined 交给 `remove()`，收敛到同一条删除出口，
      并刻意不写成 `if (!value)`（0/''/false 是合法载荷，已用测试 7 锁死）。
      `tests/system-v284.test.mjs` 共 16 条固化。
      同轮**证伪**两条看起来像缺陷的候选（避免后续重复投入，探针 probe_sameexit.mjs）：
      ① `clearCurrentData()` / `clearAllData()` 都**会**清掉命名空间内的
         `__corrupt_backup`（实测清后键表为 `[]`）—— 之前担心的「一处清一处不清」不存在；
      ② `saveExtensionSettings()` 虽然是 `async` 且走队列，但实测**入队即触发**
         （计数 1 → 1，不等 60ms 也已发生），与 `_queuedSaveExtensionSettings(true)`
         在「是否已经发生保存调用」上无差别 —— 不构成「以为保存了其实没保存」。
      同轮第三条候选（`localStorage` 兜底的键空间不对齐）**未被证伪**，
      已提升为 P1 待答项（见下方 P1「存储层其余同义出口普查」）。


- [x] **多行对象字面量的成员对账** —— **已于 v2.73.0 落地（E11）**，原立项理由被实测证伪，见下。
  - **原立项理由（已证伪）**：称消费形态为 `import M from './m.js'; M.A`，
    故「须先解析 default 导入的绑定名再取属性——属需数据流的另一量级分析」。
  - **实测（v2.73.0）**：指向这 9 处多行 default 对象的 **default 导入点为 0 / 9**，
    成员消费**全走具名 import**（如 `import { cheatGachaItems } from '../cheat/cheat-data.js'`）；
    全仓真正经 `.default` 取成员的点只有 6 个（`cheat-data` 与 `dt-data` 各 2 个成员），
    **且只在测试里**。⇒ 该缺口**可静态对账、不需要数据流分析**，原「不能做」的结论建立在错误前提上。
  - **落地形态**：`dead-export-check.mjs` 新增 **E11**（default 面的消费通道对账）——
    ① 登记：模块的产品侧通道为 0 而存在经 `.default` 取的成员时，必须进 `TEST_ONLY_DEFAULT_LEDGER`；
    ② 账本校验：条目须仍命中 ≥1 个访问点（零命中 = 幽灵放行条）、成员须仍有依据（= 账本腐坏），
    两者归因合并 fail-closed（exit 2）。
  - **边界**：属性名**不进导出枚举**（枚举器只抽模块导出名，这一分工不变）；E11 对的是**消费通道**。

## P1 · 体验 / 一致性

- [x] **剩余「构造期裸全局监听器」逐项收口（v2.85.0 收口）** ——
      v2.82.0 修的是 GamesApp / PokerApp。同形态四处于 v2.85.0 收进
      `onceFlag + globalRuntime.addListener + 动态取活实例`：
      `apps/achievement/achievement-app.js`（`ruby:unlockAchievement`）、
      `apps/diary/diary-app.js`（`phone:swipeBack`）、
      `apps/wangxiang/wangxiang-app.js`（`phone:swipeBack` + `phone:timeUpdated`）、
      `apps/phone/phone-app.js`（`phone:incomingCall` + `phone:swipeBack`）。
      收口前这四个槽位没有置 null 的重建点，属潜伏而非已泄漏。
      源码面判据在 `tests/system-v285.test.mjs` 第 4 条（四文件不得再有裸 `window.addEventListener`）。
      原「会话键前缀宽匹配收紧」已于 **v2.69.0** 落地（见下方归档）。

- [x] **存储层其余「同义出口」普查（v2.85.0 收口键空间）** ——
      v2.84.0 修掉了 `set(key, null)` 与 `remove(key)` 这一对。剩下的真分歧是
      `localStorage` 兜底的键空间不对齐：写入侧只在 `!isChatData` 时写，删除侧此前无条件 `removeItem`。
      **设计意图已定：会话键不该有 localStorage 兜底。** `remove()` 对会话键显式跳过
      `localStorage.removeItem`，不再靠「键本来就不存在」碰巧无害。全局键仍写仍删。
      判据是键表前后对比（`tests/system-v285.test.mjs` 第 5 条），不是注释。

## S 批 · 素材缝合路线图（v3.24.0 起登记 · 源：`/sdcard/Download/nuo_sources/INVENTORY_V2.md`）

- [x] **第 0 层 · 静态素材接入真消费点 —— v3.24.0 完成**：四类（画框 26 / 分享图标 25 / 纸纹 3 / 环境音 5）此前只是「落了盘、尚未建立消费点」，
  本版接上唯一取数口 `config/l0-assets.js` 与四处产品侧消费点（阅读器 / 日记封面 / 音乐 / 相册分享），判据 `tests/system-v3240.test.mjs` 11 条。
- [x] **第 1 层第一件 · 存钱罐 App —— v3.25.0 完成**：缝源 `piggy_bank.js` 的「罐本身」（余额 / 收支流水 / 亲属卡额度周期）
  成 `apps/piggy/` 三层 + `.css`，判据 `tests/system-v3250.test.mjs` 18 条（含 G 段判据工具两向自证）。
  **三块不搬**：扣款仲裁（不与微信零钱争 —— 用户钱包只认一处账）/ 全局 `db` / 2MB 封面，三条理由写在三个文件头。
  第 1 层的四件骨架（纯函数内核 + PhoneStorage 落盘 + 懒加载单例 + 会话隔离键）由此定形，后续小件复用。
- [x] **第 1 层第二、三件 · 正则过滤器 App + 打卡 App —— v3.26.0 完成**：同轮落两件
  （`apps/regexfilter/` 源 `regex_filter.js` 432 行 / `apps/punchcard/` 源 `punchcard.js` 501 行），各四件套 + 判据 `tests/system-v3260.test.mjs` 30 条。
  **各自的「不搬」**：正则过滤器不争正文（源在渲染前就地改写消息文本，而本仓正文唯一仲裁者是 `config/tag-filter.js`）⇒ 零自动改写、零宿主钩子；
  打卡不替用户叫模型（源自建 IndexedDB 库 + 自己请求角色接口拼 system prompt）⇒ 换 PhoneStorage、模型调用一律走宿主。
  **本版复算抓到的清单失真**：番茄钟（`apps/focus` · v3.21.0）与记账（`apps/accounting` · v3.22.0）**本仓早已存在**，
  却仍列在路线图的「真缺口」表里 —— 起手复算已当场订正，两者从余下清单移除。
- [x] **第 1 层第四~七件 · 头像框 / 商城 / 拉黑 / 天气四 App —— v3.27.0 完成**：同轮落四件
  （`apps/avatarframe/` 源 `avatar-frames/001.js` 365 条框 + `main-app/033.js` / `apps/shop/` 源 `js/modules/shop.js` 1068 行 /
  `apps/block/` 源 `js/modules/block_system.js` 530 行 / `apps/weather/` 源 xINOVO `weather.js` 250 行 + MyPhone `weather.js` 483 行），
  各四件套 + 判据 `tests/system-v3270.test.mjs` 35 条（A 内核 4 / B 内核 5 / C 内核 4 / D 内核 3 / E 接线 5 / F 键归属 1 / G 负控制 10 / H 工具自证 2 / V 版本锚 1）。
  **四件各拦一块「源有本仓不能有」**：① 头像框不接外链图床（源 364 条框全指 `i.postimg.cc`）也不自建 IndexedDB（上传框 base64 直塞 Dexie）
  ⇒ 本件一条 URL 都没有，只做六态认源，源里六个挂载点收敛为两个（我 / 本会话角色）；
  ② 商城不替用户叫模型（源商品桶是空的、等模型填）、不读正文（源正则从 `chat.history` 抠口令）⇒ 商品由用户登记、口令由本 App 自己签发，只缝主叫侧的账；
  ③ 拉黑不往宿主角色对象上挂字段（源按 id `find` 后写 `isBlocked`）、不自己拼 prompt 调模型、不起 60 秒常驻轮询
  ⇒ 改本会话两本账，申请落成 pending 等生成侧回，冷却由 `cooldownRemaining()` **读数**说话；
  ④ 天气不自己发请求（源四家 provider 直连 + 两处 `fetch`）、不自己定位（`navigator.geolocation`）、不读别的 App 的表
  （源直开章鱼助手的 IndexedDB）⇒ 改为自报城市 + 手填观测，时效只标「未必是当下的」、**不删数据**。
  四件沿用第 1 层同一套骨架（纯函数内核 + PhoneStorage 落盘 + 懒加载单例 + 会话隔离键，四条前缀覆盖 12 条键）。
- [x] **第 1 层最后一件 · 自定义组件 App —— v3.28.0 完成（第 1 层当场收干）**：同轮落一件
   （`apps/widget/` 源 `EPhone·xINOVO js/modules/custom-widgets.js` 236 行 / 17009 字节 + `settings/widget-presets.js` 22547 字节），
   四件套 + 判据 `tests/system-v3280.test.mjs` 21 条（A 内核 4 / E 接线 5 / F 键归属 1 / G 负控制 8 / H 判据工具自证 2 / V 版本锚 1）；本版条目 13 条（含一条 `check-file` 全链读数条）。
   **本件最本质的一条定位差**：**源是运行器，本件是工作台** —— 源把用户写的 js 直接当函数体跑（配放开脚本的沙箱 iframe + 放开求值的 CSP），
   而本仓**零动态求值**是硬铁律，故本件只登记 / 对账 / 产描述 / 导出设计稿，**一行用户代码都不执行**（三段代码只当文本存）。
   **四条「不缝」逐条写明**：① 源执行用户代码；② 源自建 iframe + `postMessage` 桥（随机令牌 / bootstrap 注入 / 120 秒超时挂起表）；
   ③ 源用会话级临存存草稿；④ 源导出走 Blob 下载。**四条「偏离」也逐条写明**（代码上限 200000 → 20000、js 段改名 `notes`、各类上限、变量值类型跟着变量类型走）。
   **本版自己抓到的八处缺陷**（都不是门禁抓的；其中两处是**收尾才现形**）：① 视图里 `maxlength` 属性拼了长度后缀（上限当场失真）；② 视图转义函数对半角双引号是**零操作**（属性值带引号会把标签撑破）；
   ③ 内核默认值原来只收 HTML 声明过的变量 ⇒ 改过 HTML 后旧默认值被静默丢弃、**对账里的「死值」恒为空**（两向对账半条成摆设），改为**连死值也全收**；
   ④ **变量提取原来按下标配对** ⇒ 首变量不写类型属性会让类型**整体错配一格**，改为**按标签配对**（逐标签切开、同标签内各取一次）；
   ⑤ 抬版把条目逐字内嵌进公告块、而条目里写了样式前缀字面量 ⇒「前缀全仓唯一」转红（处置：**条目不写前缀字面量、判据保持全强度**）；
   ⑥ 版本锚里公告块的提取正则拄成了「数组」形（真件是「对象」形）⇒ 提取恒空、报「没有公告块」，是判据自己拄错了形状。
    ⑦ 从既有条目派生的段落里留下了同族**标题**、与正文不自洽（按措辞扫的规则不会去比标题与正文的意思）；
    ⑧ **段与公告块之间还差一处同源** —— 收尾时往段尾补的两点在条目里缺席（用户真读的那一面只有一遍），而「公告块 ↔ 条目逐字同源」照旧成立（既有判据只查公告块↔条目，不查段↔条目）；处置：补写内容并回条目、段由条目重生成。
   **v3.28.0 起手复算：真缺口归零** —— 第 1 层至此**全部落地**（八件：存钱罐 / 正则过滤器 / 打卡 / 头像框 / 商城 / 拉黑 / 天气 / 自定义组件）。
   本层验收口径三条已全部满足：消费点落在产品文件里 + 新键在 keys 门登记 + 判据带负控制。
 - [ ] **第 2 / 3 层（未开工）**：中件需重写 storage 接线（淘宝仿真 / 恋爱空间 / 游戏厅 / 老福特 / Pixiv / 杂志 / LINE）；
   大件为机制级重写 + 数据迁移（小鼠机整套 / 记忆宫殿 / 白盒音效编辑器）。**这两层不做整文件搬运** —— 每件都是「取机制、套三层、改持久化」。
   **与第 1 层的差别**：第 1 层是「套同一套骨架即完」（单件 18–50KB），这一层**需重写 storage 接线**且单件更大（115–332KB，一个 App 内部会有多个子模块）。
    **第 2 层起手复算（v3.28.0 收干后当场实测 · 复算结论：路线图与实测一致，无失真）**：
    按本层纪律「起手前按当场 grep 复算缺口矩阵」，逐件在全仓 `--include=*.js` 精确核了一遍专属概念，命中数如下 ——
    **真缺口（0 命中，可缝）**：拼团 0 / 订单状态机（待发货·待收货·待评价）0 / 游戏厅 0 / 杂志 0 /
    提示词中心 0 / 头像识别 0 / 约会日记 0 / 情侣空间 0；LINE 仿真 3 命中但全在 wechat/plotline 的**正文串**里（非 App）；
    淘宝·taobao·Pixiv·老福特 各 1 命中且**全落在 `config/l0-assets.js`**（L0 静态素材登记，不是 App）→ 也属真缺口；
    思维链 2 命中落在 `data/cheats.js` / `data/cheat-index.js`（提示词作弊表，噪声）。
    **源侧实测体积（`du -sb`）**：taobao 154272 / lovers-space 174001 / game-hall 339805 / forum 133414 / date 120530 /
    kk-checkin 104548 / tukey-accounting 86319 / prompt-center 67271 / studio 59714 / thought-chain 50172（以上均在
    `nuo3/src_xintuk/runtime/scripts/<name>/`，是**分片载荷目录**，顶层同名 .js 只是 445 字节的注入壳）；
    perigee 侧 lofter.js 267370 / pixiv-novel.js 213700 + pixiv-illust.js 80350 + pixiv-comments.js 30713 /
    magazine.js 118212 / line.js 167474。
    **起手序**：淘宝仿真 → 恋爱空间 → 日期 → 游戏厅 → 老福特 → Pixiv → 杂志 → LINE（先立「PhoneStorage 重写接线」的范式，再批量套）。

## P2 · 功能 / 架构

- [x] **`计划.txt` 第 386~394 行「四项优先」的落地状态（v2.82.0 结算）**：
      - [x] ① 浏览器运行时冒烟基础设施 —— **已落地但诚实降级**。
        实测无 `node_modules`、无 playwright/puppeteer/jsdom、无网络，真浏览器层
        **不可执行**；改为交付 `tests/_runtime_host.mjs`（进程内零依赖最小宿主夹具
        + 加载真实模块 + 登记每次监听器增删），并在
        `docs/runtime-verification-boundary.md` 里**逐条列出不能验证的东西**。
        将来拿到可运行浏览器的环境，按该文档第四节的四步法补真实层即可。
      - [x] ② 事件监听器 / 生命周期重复注册检测 —— **已落地**：
        `_runtime_host.mjs` 的登记面使「重建 N 轮后还剩几个监听器」可断言；
        `system-v282` 第 7 条即该判据（修前 5 轮 +10，修后 0）。
        余量见 P1 的「剩余构造期裸全局监听器逐项收口」。
      - [~] ③ 关键 App 的存储增长与恢复测试 —— **分维推进中，已交付 3 / 6 维**。
        - [x] **listener 数量**（v2.82.0）：最小宿主夹具登记每次 addEventListener，
          使「重建 N 轮后还剩几个」可断言（修前 5 轮 +10，修后 0）。
        - [x] **chatMetadata 键数 / 字节数**（v2.83.0）：幂等写入 50 次不膨胀、
          数组熔断方向断言（`ruby_xhs_notes` 保留头部）、超大 Base64 拒写、
          损坏自愈幂等且不产生嵌套备份键。
        - [x] **storage 损坏与版本落后 —— v3.4.0 收口（P-4，并纠正一条陈旧记载）**：
          **本条目此前写错了**（如实留痕，防后人照抄）：原文称「本仓存储层目前**没有**
          schema 版本号」，而实测 `STORAGE_SCHEMA_VERSION = 2` **自 v2.89.0 起就在**
          （`config/storage.js:37`），且已被写进迁移账本。真缺口**更难看见**：
          **版本被写入、从不被裁定** —— 全仓 `grep -rn 'ledger.version'` **零命中**，
          于是「这份存档是旧档 / 当档 / 更新版插件写的档」在机制上无从回答，一律静默按当前口径读。
          已落：`schemaFace()` 四态裁定（`current`/`legacy`/`future`/`unknown` + `absent`/`corrupt` 细因）、
          `migrationLedgerFace()` 逐条读取面（坏时间戳如实计数）、`_readMigrationLedger` 三态分面
          （缺失/损坏/抛错不再塌成一个 `{version:0,keys:{}}`）、`tests/audit/migration_points.tsv`
          迁移点台账（11 条，判据为「锚点必须仍存活」）、`tests/system-v317.test.mjs`（13 项）。
          口径纪律：**裁定不等于迁移**（读取路径上不做破坏性写）。详见 `ITERATION_LOG.md` 迭代 43。
          读侧「降级路径」**刻意不做**：现在有了裁定面，降级属**策略**、须由调用方显式发起；
          在读取路径上顺手降级/迁移，正是本版立判据要防的那个形状。
        - [x] **1000 楼长会话 —— v3.9.1 完成（取证后只登记一个面，不立 Gate）**：
          合成宿主 10/100/400/1000/2000 楼 + 真模块驱动消费路径。实测：有界消费者输出恒定
          （`recentStoryContext` 8/8/8/8/8、`recentStoryDigest` 6/6/6/6/6）；全表物化站点 **8 个**
          且物化对象数 == 楼层数（酒馆源 `items()` 是 `ctx.chat.map(...)`）；引擎侧上限
          `MAX_SCAN_PER_SOURCE = 600` **作用在物化之后**（索引 10/100/400/600/600）。
          → 唯一有读数支持的优化轴 =「把截断前移到取数口」，准入判据为三面等价；
          本版**只取证不改取数口**，详见 `ITERATION_LOG.md` 迭代 53 与 `tests/system-v327.test.mjs`（14 项）。
        - [x] **流式中断重试 / chatMetadata 保存失败注入 —— v3.4.1 收口（P-5，并纠正一条不准确的记载）**：
          **本条目此前写得不准**（如实留痕）：原文称「需在夹具里让 `saveChat` 可控失败
           （当前是 `async () => {}`）」。实测发现 `installRuntimeHost` 返回的 `host.context`
           就是那个活对象，`host.context.saveChat = async () => { throw … }` **当场生效**
           （探针第 1 例实测 1 次调用）—— **缺的不是能力，是把注入做成一眼可读的用法与判据**。
           真缺口：`_debouncedSaveChat` 的「串行队列 + 四档退避重试（0/350/900/1800ms）+ 放弃」
           **从来没有被任何判据观察过**（默认永远成功），而它跑在**数据丢失路径**上。
           已落：夹具补 `saveChatFails`（默认 0 ⇒ 与加它前逐字同行为）+ `saveChatCalls()` 读数；
           `tests/system-v318.test.mjs`（14 项）。实测读数：全失败恰好重试 4 次 / 总耗 3057ms /
           **绝不外抛**；第 2 次成功即停（351ms）；退避实测 0/352/901/1803ms；
           并发三次立即保存 ⇒ **同时在飞峰值恒为 1**；等待重试期间切会话 ⇒ 被身份守卫拦下
           （不会把旧会话数据写进新会话）。详见 `ITERATION_LOG.md` 迭代 44。
           **仍余**：`内存快照增长 / 单次渲染耗时`一维未做（本环境不可测，
           已登记在 `docs/runtime-verification-boundary.md`）。`1000 楼长会话`已在 v3.9.1 收口。
        - [x] **内存快照增长 / 单次渲染耗时 —— v3.10.0 拆分收口（能测的那一段已测，不能测的诚实登记）**：
          新增探针 `tests/audit/memory_growth_probe.cjs` 与基线 `tests/audit/memory_growth_baseline.json`，
          把这一维拆成**两段**：
          ① **能测的一段**（本环境读数）：模块面堆**跨轮趋势**（预热后取样、按后半段斜率判
          `linear-acceptable` / `leak-candidate`，阈值 32KB/轮；实测 1.25KB/轮 ⇒ 无泄漏候选）、
          事件源 handler 回收（`listenerCount()` 与 `eventSource.total()` 双口径，实测峰值 2 → 收净 0）、
          串生成单次耗时（实测 0.074ms/op）。
          ② **不能测的一段**（诚实登记，不再含糊成「不可测」一坨）：真实 DOM 渲染排版、
          宿主注入对象内存、小时级堆增长、V8 之外运行时内存 —— 四条写进基线的 `unmeasurable` 段。
          ★ 两条纪律：读数必须带**噪声声明**，只判跨轮趋势、**单次字节数不作结论**；
          冒烟必须自证「**峰值高于基线**」，否则是「根本没订上」的假绿
          （本探针首版只看全局监听器得恒 0 —— App 走 `ctx.eventSource.on` 而非 `window.addEventListener`）。
          判据 `tests/system-v3210.test.mjs` E1/E2。
        - [x] **跨会话残留**：夹具可切 `chatId`/`chatMetadata` 实例，属可做项。**v2.90.0 已落地**：`CalendarData.clearCache()` 补清 `_lifeEvents`，`tests/system-v290.test.mjs` B1 固化。
        推进原则：一版只做一维、每维都能单独证伪，避免一次性堆庞大模拟器。
      - [x] ④ 更新文档中的运行时验证边界 —— **v3.9.2 完成**：把边界压成
        「一句话版本」写进 `docs/runtime-verification-boundary.md`，并让它出现在
        `update-log.json` 当前版本条目（即 App 内「本版更新」弹窗）里，用户第一次
        真的能读到「门禁保证什么 / 不保证什么」。同轮把该文档**复校到当版实测**
        （语法 412 文件 / 导入 239 文件 338 条；**v3.9.3 复校为 414 / 240 文件 339 条**），并新增「当版实测数字」节作为
        **机器可读的复校契约**（判据 `tests/system-v328.test.mjs` 12 项会真跑两道门
        比对数字，不一致即转红）。判据纪律：用户可见条与文档必须共用同一句标志语，
        防「工程写下边界、用户侧另说一套」。

- [x] （已取证评估）会话切换生命周期出口的**声明式注册**：让每个 App 自声明其出口与
      覆盖关系（如 `static lifecycleExits = { onChatChanged: {...} }`），
      由框架统一调用，从根上消除「写了出口但没人调」与「槽位没人回收」两类形态。
      与 v2.55 的 REBIND 表驱动同源思路，但覆盖面从「重绑」扩到「回收」。
      **→ 本条已在 v3.7.0 取证并判定 `not_done`**（准入判据四项全不达：覆盖 79.7% /
      参数契约三态不可统一 / 三路径语义一致率 45.5% / 非 App 接线占 20.3%）；
      详见下方 P 批的「P-6 声明式生命周期注册可行性取证」条与 `ITERATION_LOG.md` 迭代 50。

---

## 已完成（归档，详见 ITERATION_LOG.md）

- [x] **v3.2.0** 接入上游 R3-D 场所覆盖度补面：`coverageLines()` 增场景头列号行（三态：
      没这面 / 有面为空 / 有数），`projectScene` 增 `hasHeaderFloorsFace`（判格子在不在）；
      `tests/system-v311.test.mjs` 18 项全绿；同轮捐到测试侧两处真缺陷（`withMirror` 抢跑
      删镜像造成假红、`jHeaderCovFace` 缺探针造成假绿）并修掉。详见 `ITERATION_LOG.md` 迭代 37。

- [x] **v2.63.0** 会话生命周期接线收口：`memoryApp` 接线 + `timeweaverApp.onChatChanged` +
      `_calendarReminderApp` 回收单一真源（含两处实例覆盖点前置回收）
- [x] **v2.64.0** 会话级「槽位 × 三路径」审计：修 `wangxiangApp` 只在换会话路径被清理
      （补 `onChatChanged` 并接入 REBIND 单一真源，收敛 P1 重复显式调用）
- [x] **v2.65.0** 生命周期接线门禁固化：`scripts/lifecycle-audit.mjs`（L1 方法出口 / L2 槽位覆盖 /
      L3 白名单源码派生 / L4 枚举面自证）+ `tests/system-v265.test.mjs`（10 条，含 5 例真源码破坏）
- [x] **v2.66.0** 注册联动门禁固化：`scripts/registry-audit.mjs`（R1 双向覆盖 / R2 宽匹配登记 /
      R3 结构自证）+ `tests/system-v266.test.mjs`（10 条）；README 补 v2.62~v2.65 四段
- [x] **v2.67.0** 注册门禁补第四面：R3 样式投递覆盖（打包 / 自注入 / 显式豁免三选一），
      实测 30 个样式文件零未覆盖；v266 测试扩到 11 条（新增 R3 负控制）
- [x] **v2.68.0** 准入清单存活自证：`dead-export` E10 + `registry` R2b/R3b/R3c
      （三张硬编码白名单零命中即 exit 2 拒判）+ 证据面纯度修复（散文串与门禁自指伪证）
      + `games.css` 版本号修正；`tests/system-v268.test.mjs`（13 条），测试总数 516
- [x] **v2.69.0** 会话键归属显式化：`/^ruby_/` 兜底桶收紧为 11 条精确 + 1 条前缀型；
      新增第六道门 `scripts/keys-audit.mjs`（K1 登记完整 / K2 声明与机制一致 / K3 条目存活，
      一律 fail-closed）+ `tests/system-v269.test.mjs`（16 条，含防「剥引号」回归的守卫）
      + 同轮修四处 items 同源判据的结构缺陷（假红灯/假绿灯）+ v268-N6 去前置数据依赖；
      测试总数 532、六道门全绿

---

## P 批 · 优化方向（v3.4.0 起登记）

- [x] **P-4 存储层 schema 版本戳**（本仓，v3.4.0 完成）—— 见上方 P2 的「storage 损坏与版本落后」条
      （含**陈旧记载纠正**：常量早就在，缺的是「把常量变成结论的地方」）。
- [x] **P-5 运行时模拟器剩余三维（首选 `saveChat` 失败注入）—— v3.4.1 完成**：
      见上方 P2 的「流式中断重试 / chatMetadata 保存失败注入」条（含**陈旧记载纠正**：
      夹具本来就可控，缺的是显式用法与判据）。
- [x] **P-6 声明式生命周期注册可行性取证 —— v3.7.0 完成（判定 `not_done`，按读数否掉）**：
      准入判据（覆盖率 ≥80% 才实施）第一次被真正算出来，**四条判据全不达**：
      ① 覆盖率 **79.7%**（47 / 59 个手写接线点指向 App 实例）；另 12 个目标不是 App 实例
      （cachedWechatData / cachedMofoData / cachedPhoneCallData / imageManager / `_autoWeibo*Keys` /
      memoryCore / lonshaBridge / storage / version / _pendingImages）—— 没有「实例」可挂声明。
      ② **决定性否决**：三路径语义一致率 **45.5%**（5 / 11 槽位），而追因后**六条差异全是设计意图、
      一条也不是遗漏**：`gamesApp` / `worldpulseApp` 在 P2/P3 是**有意**走咽喉点回收
      （`reloadPhoneSurface()` → `retireSessionScopedSlots()`，index.js:2600，三路径都经它）——
      P1「换会话」实例必须**活**、P2/P3「清数据」实例必须**死**，语义互斥。
      **声明式注册的前提「三条路径干同一件事」实测不成立。**
      ③ onChatChanged 参数契约不可统一：`MusicApp(newStorage)` 是**必选参**（体内直接读，传 undefined 即抛），
      而 `rebindLazyApps()` 是无参调用（`phone[key]?.onChatChanged?.()`）；`GamesApp(storage = this.storage)` 是第三态。
      ④ 非 App 接线点占 20.3% —— 留成例外清单等于「统一框架 + 一张与今天同样长的例外表」。
      **★ 本轮最重的一次自我纠正**：基线初稿把 `gamesApp` 只在 P1 有 `onChatChanged` 读成「清数据路径漏了重绑」
      （本仓历史反复出现过的缺陷形态），追调用链后**推翻** —— 那是有意走咽喉点回收。
      教训：**「某槽位在某路径零处理」只有两种成因（遗漏 / 有意分档），取证不能只读「缺没缺」、
      必须追「为什么缺」**；误读会直接反转结论（初稿指向「补上就好」，真相是「互斥、不能归并」）。
      **替代轴（有读数支持的方向）**：不要「声明式注册出口」，改立「**按路径分档的处置矩阵**」
      （每条路径 × 每个槽位声明本路径该做什么）—— 同样消除手写散点，且不要求三路径语义相同。
      **现有门禁不动**：`scripts/lifecycle-audit.mjs` 的四层判据原样保留、仍在九门链里
      —— **否决一个候选不等于放过现状**。
      落地：`tests/audit/lifecycle_declarative_probe.cjs`（只读、可复算、锚点缺失与枚举面不足一律 fail-closed）
      + `tests/audit/lifecycle_declarative_baseline.json`（读数由 `--json` 直接落盘、零手抄）
      + `tests/system-v324.test.mjs`（15 项，含四条真源码破坏负控制）。产品代码零改动；未验实机。
      详见 `ITERATION_LOG.md` 迭代 50。

## F 批 · 功能拓展拓宽（v3.9.0 交付完毕：六项完成 + F-1 取证后否掉；F-9 于 v3.9.3 追加）

- [x] **F-2 跨平台事件来源构成 —— v3.5.0 完成（消费侧）**：接入上游 v3.233.0 的
      `snapshot.eventPlatforms`。**★ 真跑取证抓出一条错读数**：上游空账是
      `ok:true` + `reason:'no-events'`，两条兜底是 `ok:false`（模块未挂上 / 抛错）；
      一律按 `ok !== true` 归一就会把「上游模块没挂上」谎报成「还没有事件线」，
      故分五态（缺席 / 没这面 / 读不出 / 空 / 有构成），处置方向各不相同。
      **建好不消费的防治**：收集器建卡 + 织光机卡片 + 世界脉动桥卡片三处真消费，
      并由第九道门 **J11** 常驻守「该出口真被业务面消费」（下限 1）。
      落地：`config/world-bridge.js` + `timeweaver-collector.js` + `timeweaver-view.js`
      + `worldpulse-app.js` / `worldpulse-view.js` + `tests/system-v321.test.mjs`（12 项）。
- [x] **F-4 剧情日程冲突 —— v3.8.0 完成（取证后判定 `not_now`，按读数否掉）**：
      TODO 一直挂着「先取证再立 Gate」，本版第一次真跑 —— **要接的面不存在**，
      而不是「面存在但工作量不够」。四条读数：
      ① 上游**无任何「日程 / 时刻表」外供面**（对象键形态搜 schedule / timetable / agenda /
      calendarFace / dayPlan 全部 0 命中；唯一带 `schedule` 之名的东西是**内部周期调度器**
      `_scheduleFloorHeal`，注释「[v3.19] 周期调度纯函数（收编 RUBY scheduler.js）」）；
      ② 上游时间轴**只有楼层这一条**：promises 条目形状 `{id, character, content, deadlineFloor,
      status, floor}`，`scheduledAt` / `dueTime` 缺席；时间推进只有整体跳日 `time_advance_days`，
      **无日内时刻轴**、`story_date` 是自由文本；
      ③ 上游把「冲突**判断**」刻意留给下游：`scene-book.js` 的 `coPresence()` **函数体内**零
      判断字段；上游 CHANGELOG v3.232.0 原话「账本能回答『两人此刻都在钟楼』，不能回答
      『他们会不会打起来』；把后者塞进读数就是拿猜测冒充事实」；
      ④ 下游已有基础：4 个文件 / 22 个消费点已在读承诺 `deadlineFloor` 与 `status`
      （plotline-data / plotline-app / plotline-view / global-search-engine）⇒ 增量只剩「撞车提醒」。
      **为什么不立 Gate 的理由不是工作量**：要接的面不存在 ⇒ 真做 F-4 只能由下游**自己造一个日程模型**
      （含数据模型 / 存储 / UI / 与承诺面一致性维护），那就从「接外供面」变成「新做一个业务域」；
      而且**上游与下游两侧都已明确拒绝判断面**（同 F-3 在卡片上守住的「不写冲突 / 对峙 / 碰面风险」，
      由判据钉在剥注释后的代码上）。
      **替代轴（有读数支持）**：把上游已给的 `status` 三态（pending / imminent / overdue）与
      `deadlineFloor` 在 plotline 面按紧迫度显式分档（上游 `describePromise` 已有三档文案），
      「同楼层截止的承诺」做**并排呈现**而非冲突判定。本版只立读数与判据，不动手。
      **同轮抓到两条假阳性并修正判据**：① 裸子串搜 `schedule` 把内部调度器误报成「有日程面」；
      ② 只搜整文件把 `observationNotes()` 里 T16/T17 自述的 `severity` 误报成「coPresence 面含判断字段」
      ⇒ 改为只在**函数体（花括号配平抽取）**内搜。教训同族：**范围粒度错会造成假阳性**。
      另两条同轮缺陷：③ 探针初版 **O(n²)**（`index.js` 行切分写在 for 条件与体内 ⇒ 单次 24 秒、      全量门禁超时；改为只切一次后 0.64 秒，读数逐项不变）；
      ④ 负控制 D3 初版**假绿**（用「改名 deadlineFloor」作破坏，而判据 token 是子串匹配 ⇒ 同行为另一
      token 命中、点数不变，判据看起来通过其实没被测到；改为摘**整行**后点数恰好少 1）。
      **探针位置无关**：上游证据以**冻结读数**入基线（上游 v3.204.0 的跨仓纪律 —— 路径依赖的绿
      只在一台机器上成立），复核走 `--upstream <dir>` 或 `RP_UPSTREAM_ROOT`，**不传即跳过**
      （且未复核 ⇏ 通过）。
      落地：`tests/audit/schedule_conflict_probe.cjs` + `tests/audit/schedule_conflict_baseline.json`
      + `tests/system-v325.test.mjs`（14 项，含四条负控制）。产品代码零改动；未验实机。
      详见 `ITERATION_LOG.md` 迭代 51。
- [x] **F-1 分支与玩法（R4 第一批）—— v3.9.0 完成（取证后判定 `not_now`，按读数否掉）**：
      **【v3.251.0 轮追加当前复核（计划一「共同配套」第 1 条点名要做）—— 三条前提中的第 ①② 条已被上游推翻】**
      复核读数（只读比对上游磁盘，非复述结论）：
      · ①「持久检查点」：上游 **v3.237.0** 已交付 `snapshot-checkpoint.js`（450 行，**在 `manifest.extra_js` 里**，
        属随插件分发面），导出 `saveCheckpoint` / `listCheckpoints` / `readCheckpoint` / `dropCheckpoint`，
        载荷形状就是 `collectExport()` 出口（与恢复侧对称）。⇒ 原文「以 checkpoint / 存档点 为名的**零个**」
        **已不成立**。（当时确证的另一半仍成立：`branch-guard` 仍是内存态 Map / TTL 3 分钟 / 上限 200。）
      · ②「回滚预览」：上游 **v3.235.0（R4-A）** 交付只读预览路径 `previewDrop` / `previewShift` / `previewLine` /
        `DROP_NOTHING` + 宿主 `previewFloorRollback()` + 删楼点「先预告后破坏」；**v3.236.0（R4-B）** 把
        `restoreFromPayload` 的 `opts.dryRun` 预检路径与恢复整条流程下沉引擎；`previewRestore()` 出计划不出手。
        ⇒ 原文「分支 / 回滚域 18 个模块内 dryRun / 预检 / 干跑 / 预演**零命中**」**已不成立**。
       · ③「分支只读对照」：上游 **v3.237.0（R4-C）** 交付 `compareCheckpoints(store, chatId, nameA, nameB)`，
         只读并排。**【本轮复核修正（改了上一轮的口径）】并排出来的 `diffPayloads` 实测是「顶层键面级」**——
         返回 `onlyInA` / `onlyInB` / `shared`（键名集合）+ `payloadMeta` 的 `bytes` / `bytesDelta` /
         `schemaVersion` / 代际，源码 `snapshot-checkpoint.js:343-364` 与测试 `tests/v3237` F 组断言口径
         （「键面差异 / 代际跨代标记 / 缺失侧如实报」）**都只到这一层，没有任何内容级断言**。
         ⇒ 原文「面上没有内容」**只能算部分推翻**：键面 / 规模 / 代际有读数，**内容级对照仍无**
         —— 计划二 F7 点名的「余额 100→900、朋友→仇人」这类**同键同长度但值不同**的改变，
         按现读数是**呈现不了**的（`changeset.js` 是运行时单池行级前后值账，**不是两载荷对拍**，不能顶替）。
         上一轮此处写的「内容级 `diffPayloads`」**是错的，已按磁盘修正**（残留在下方对账文件同步更正）。
       **复核结论（如实分级，不推翻整条）**：原文的 `not_now` 判定建立在「面不存在 ⇒ 真做只能由下游自造业务域」上；
      该前提里 **① ② 两条已由上游补齐**；**③ 只算部分补齐**（键面 / 规模 / 代际有读数，**内容级对照仍无**）
      ⇒ 下游这一支的性质从「**新做一个业务域**」变为「**消费上游已存在的外供面**」（与 F-2 / F-3 / F-8 同形：接面 + 分态 + 常驻判据），
      但 **③ 的缺口意味着「只读内容对照」这一步仍是要新建的那部分**（计划二 F7 首阶段点名）。
      但**本轮不改判定、不动手**：① 下游消费是否要做属**产品决策**（计划二 T4 把 F7 只读对照排在那里）；
      ② ~~上游 v3.237.0 尚未在 FOUR_RELEASE_PLAN 的「后续增量（未启动）」里销账~~ —— **该句已在本轮失效**：
      上游 `FOUR_RELEASE_PLAN.md:874` 的「未启动」本轮已按磁盘更正（两项均由 v3.237.0 交付），
      ⇒ 风险面口径**不再需要按旧句保留等待**；但更正块同时写明「内容级只读对照仍待做」，故 **③ 的缺口仍在**。
      ③ 真做仍须先立 Gate（跨仓消费属新一轮），本环境连 fork 都不可用，**测不出就不声明可做**。
      ⇒ 登记为**下游可选后续项**，原文保留以便追溯，**禁止把它当「已确认缺陷」在原地直接开工**。
      **【v3.20.2 轮更新（缺口已收口，本条由「可选后续项」转为「已交付」）】** 上面这条挂账的**③**已落地：
      上游 **v3.252.0（F7 首阶段）** 补上了内容级对照（`diffPayloadsDeep` + 引擎侧
      `compareBranchCheckpointsDeep` / `checkpointContentDiffLines`），本仓 **v3.20.2** 把这一面接进消费侧 ——
      新增只读真源 `config/checkpoint-content-contract.js`、诊断中心内核取数 + 视图卡片、
      第九道门新增 **J13** 常驻守；判据 `tests/system-v3202.test.mjs`（18 条，含 4 条真源码破坏负控制）。
      ⇒ 原文「**内容级对照仍无**」**已不成立**；原文保留以便追溯，**不重做 R4 已完成的三件**。
      仍未做的部分：真宿主实机验证（两份检查点长什么样、上游换版后是否仍同形）仍归 **R-O3**。
      原立项理由（保留以便追溯）：
      持久检查点 / 回滚预览 / 分支只读对照，三件里**两件要接的面不存在**、第三件**面上没有内容**。
      ① 持久检查点：枚举 65 个上游模块，以 checkpoint / 存档点 为名的**零个**；上游确有持久化，
      但持久化的是「每楼一份的附注」（账随楼走），不是「把整个运行时冻成一个点」的检查点；
      分支态唯一载体 branch-guard 是**内存态 Map**（TTL 3 分钟 / 上限 200 条 / 会话切走即无）。
      ② 回滚预览：分支 / 回滚域 18 个模块内 dryRun / 预检 / 干跑 / 预演**零命中**；
      回放函数形参只有 host / floor / registry，调用即真撤。
      ③ 分支只读对照：两模块运行时**确实可达**（真加载真调用：9 + 8 个 API 键），
      但 `stats()` 只出楼层号与计数、**没有内容** —— 那是仪表读数，不是对照。
      ④ 下游已有强基础：41 个回滚点 / 4 个文件 / 12 个入口定义。
      **真做 F-1 的形状**：面不存在 ⇒ 若实施只能由下游自造一套运行时快照与回退语义
      （哪些域进快照 / 跨域一致性 / 退回时旧派生怎么作废），那是「新做一个业务域」；
      而且上游**刻意不保存**分支内容（分支态以会话为自然边界）。
      **替代轴（有读数支持）**：**回滚影响的可见性提升** —— 下游 41 个回滚点已有确定的
      「按楼层作废」语义，缺的从来不是引擎而是**读前即知**：在删楼 / 翻页 / 重生成之前，
      把「这次动作会让哪些域各丢几条」在**下游自己的数据上**算一遍并呈现（只呈现、不执行）。
      **★ 同轮抓到六处「读数说谎」并固化进机制**：① 写死枚举面 ⇒ 假阴性（初版只读两个文件）；
      ② 把「外供」等同于「进快照」⇒ 口径错（下游本来就在直读模块全局，实测 8 站点）；
      ③ 未限定域 ⇒ 假阳性（全模块裸搜预检 token 命中注入链路诊断）；
      ④ 中文 token 撞词 ⇒ 假阳性（步进流水线的「取消检查点」是取消信号轮询点）；
      ⑤ 范围粒度错 ⇒ 假阳性（裸搜 preview 命中图片预览几十处）；
      ⑥ **判据面被公告侵入** —— 本版公告描述了这三个面，而判据把「公告写了」当成「代码实现了」
      ⇒ 修法为剥离公告块后再扫（保留行数），并加 B4 负控制钉住剥离逻辑。
      另修掉一条真 fail-open（「指定了上游根却读不到」不再静默降级成「未复核」，改 fail-closed
      `exit 2`），并自审纠正 A3 的口径错（裸跑读数不得用来要求 R3 成立，与 A4 的 fail-closed 语义打架）。
- [x] **F-1 替代轴（回滚影响的可见性提升）—— v3.11.0 完成**（v3.9.0 取证后判 `not_now`，本版把
      「有读数支持的替代轴」做出来）：在删楼 / 翻页 / 重生成**之前**，把「这次动作会让哪些域各丢几条」
      在下游自己的数据上算一遍并呈现。真源 `config/rollback-preview.js`（只算不写）+ 诊断面接线。
      **五域冻结表**（sms / wechatMessages / wechatMoments / walletTransactions / taskProgress），
      逐域谓词与真实现同源（短信域走**会话套消息**形状 —— 按扁平列表数会得到「漂亮的假零」；
      任务进度只有楼层一条、无正文标记，是结构差异，已显式写明）。
      **四态分治**：`no-floor` / `absent`（读不到）/ `partial`（只算得出下界）/ `zero`（真的是 0 条）/ `hit`。
      两条纪律写进代码与判据：① **读不到 ≠ 0 条**；② **缺失不得兜底成 0**。
      **本版自己抓到两条同族真缺陷**（`Number(null) === 0`）：① 楼层入参 `Number(floor)` ⇒ 新增
      `floorNum()` 把 `null` / `undefined` / `''` 归为 NaN（`0` 仍是合法楼层）；② 逐域取值分支的
      `Number.isFinite(Number(r))` 对 `r === null` 误判 ⇒ 判空必须先于数值化（残留的第二处）。
      **代价如实报出**：微信正文按会话懒加载，未加载的会话只算已加载部分并标 `partial` + note（下界），
      不去调会补 id / 改状态 / 落盘的按会话取消息出口（打开诊断页不会改数据）。
      **只报条数、不报金额**（报金额等于预演副作用，而副作用是否与真回滚逐分一致本层无法自证）。
      落地 `config/rollback-preview.js` + 诊断内核四处补丁 + 诊断视图三处补丁 +
      `tests/system-v3213.test.mjs`（28 项，含四条真源码破坏负控制）+ **两架交棒改写**
      （v326 的 A2 / B1 / B4，v3212 的 H1）+ 基线复校（枚举面 229 → 230）。
      详见 `ITERATION_LOG.md` 迭代 59。      落地：`tests/audit/branch_play_probe.cjs` + `tests/audit/branch_play_baseline.json` +
      `tests/system-v326.test.mjs`（17 项，含五条真源码破坏负控制 + B4）。产品代码零改动；未验实机；
      上游本轮零改动（冻结证据 v3.233.0 / c97808c）。详见 `ITERATION_LOG.md` 迭代 52。
       **【v3.251.0 轮复核补记】** 上面登记的「后续候选」——「把上游补三件回滚面（检查点 / 预检 / 带回滚内容）
       作为跨仓契约变更另立 Gate」——**上游侧已于 v3.235.0 / v3.236.0 / v3.237.0 补齐**（见上方 F-1 条的复核块），
       故该候选的**前置条件已就绪**：不再需要「等上游补面」，只剩「下游是否接」这一步产品决策。
       **但「补齐」须按第三节复核的口径读**：检查点与预检是整件补齐，**对照面只补到顶层键面**
       （`diffPayloads`，见上方 ③）⇒ 若候选的验收里含「带回滚内容」的**内容级**对照，那一半**仍未就绪**。
       本环境 fork 不可用 ⇒ 下游消费面的定向套件跑不了，故本轮只登记、不开工。
       **【v3.20.2 轮更新：缺口已收口，本条「后续候选」的前置条件全部就绪且下游已接】**
       上面那句「若候选的验收里含『带回滚内容』的**内容级**对照，那一半**仍未就绪**」**已不成立**：
       上游 **v3.252.0（F7 首阶段）** 交付了 `diffPayloadsDeep`（键面读数**之上**叠内容级差异）
       + 引擎侧 `compareBranchCheckpointsDeep` / `checkpointContentDiffLines`；
       本仓 **v3.20.2** 把这一面接进消费侧（只读真源 `config/checkpoint-content-contract.js`
       + 诊断中心接线 + 第九道门 **J13**），判据 `tests/system-v3202.test.mjs`（18 条，含 4 条真源码破坏负控制）。
       ⇒ 三个前提（持久检查点 / 回滚预览 / 带回滚内容的对照）**全部就绪且下游已接**；
       「本环境 fork 不可用 ⇒ 跑不了」这句**亦已失效**（本环境 `node --test` 可跑，本版已实跑）。
       仍未做的部分：真宿主实机（两份检查点长什么样、上游换版后是否仍同形）归 **R-O3**。
- [x] **F-3 到访冲突（消费侧）—— v3.4.3 完成**：接入上游 v3.232.0 的 `scene.coPresence` 事实面，
      place App 出「同楼同刻」三态卡（缺格 / 空 / 有内容三句话各不相同）。
      **边界已守住**：卡片只写「这几个人此刻都在这里」，**不写**冲突 / 对峙 / 碰面风险这类词
      （由 B2 判据在**剥注释后的代码**上钉住 —— 注释里点名这些禁用词是允许且必要的）。
      落地：`apps/place/place-data.js` + `place-view.js` + `tests/system-v320.test.mjs`（11 项）。
- [x] **F-5 沉默降级告警面 —— v3.4.2 完成**：三类沉默各一句话 + 证据（阈值与实测值并列），
      **只进诊断页、不弹窗**（弹窗提示用户也做不了什么，只会把「安静地降级」换成「吵闹地降级」）。
      落地 `config/silence-guard.js`（阈值表：快照陈旧 5 分钟 / pending 连续 3 轮 / empty 连续 3 轮）
      + 诊断页「沉默降级告警」卡（置最前、零告警不出绿灯结论）+ `tests/system-v319.test.mjs`（17 项）。
      **口径要点**：台账只记计数与轮次身份、不记读数内容（不产生陈旧读数、不构成第二份真源）；
      跨轮计数必须能区分「新的一轮」与「又被渲染了一次」（pending 用 `round` 去重、empty 用快照导出时刻去重），
      实测同一轮连记 10 次 ⇒ 计数仍为 1、不报警。详见 `ITERATION_LOG.md` 迭代 45。
- [x] **F-6 T16/T17 观察项读数化 —— v3.4.3 完成**（上游 v3.232.0 出 `observationNotes()`，本版接消费侧）：
      诊断页新增「上游口径自述（T16/T17）」卡，如实转述两条观察项与其**调用方职责**。
      **只转述，不改口径**（上游明确不改：T17 加重去重需要「记住哪些楼层已平移过」，那份记忆会成为第二个真源）。
      价值点：留在上游注释里下游用户一辈子看不到；接到诊断页才第一次抵达读者。
- [x] **F-9 世界书干跑取数层 —— v3.9.3 追加完成（外部仓库吸收评估立项）**：
      两个外部仓库里只有 Persona-Arena（MIT）的「世界书干跑扫描」对应本仓**真缺口**：
      全仓 `getWorldInfoPrompt` / `WORLD_INFO_ACTIVATED` **双零命中**，App 侧只能凭
      「用户在设置里手选的设定集」说话，无法凭「此刻真正会被触发的设定」说话。
      XLDB 为自定义许可（禁止修改 / 衍生 / 再发布）且形态不同构（TS 服务端 +
      本地权重 + Windows x64 only）⇒ 代码不可缝、机制亦已被上游 `decayScore` /
      睡眠周期归档 / 召回加热（`heatOnRecallEnabled`）覆盖，故不缝。
      落地：`config/worldbook-dryrun.js` + `tests/system-v329.test.mjs`（14 项）+
      夹具 `worldInfo` 入参 + `apps/worldpulse/worldpulse-app.js` 真消费。
      详见 `ITERATION_LOG.md` 迭代 55。
- [x] **F-8 存档健康面板 —— v3.5.1 完成**（P-4 的两个裁定读数接入消费侧）：
      诊断中心新增「存档健康」卡，把 `schemaFace` / `migrationLedgerFace` 呈现给用户。
      **只呈现，不判定、不迁移**：P-4 当时把「裁定不等于迁移」写在注释里，本项第一次呈现给用户；
      **两个分域分开报**（本会话档 / 全局档是两本不同的账，合成一个读数就会抹平矛盾结论）；
      **缺失与损坏分开**（正常旧档 vs 数据事故，处置方向相反），时间戳坏掉的条目如实计数；
      读不到时说读不到（且不说「正常」）。落地 `diagnose-data.js`（`collectDiagnose` 第二参 +
      `storageFace` + `schemaStateText` / `SCHEMA_STATES` / `storageFaceLine`）+ 卡片 +
      控制器两条路径都真传 storage + `tests/system-v322.test.mjs`（12 项，含零写入逐字对账
      与三条真源码破坏负控制）。详见 `ITERATION_LOG.md` 迭代 48。

---

## ⚠️ 事故与纪律（务必遵守）

- **血泪教训（v2.65.0 开发期）**：**绝不对真仓库执行 `cp -al` / 硬链接复制**。
  本环境该操作会把已跟踪文件替换成指向临时 l2s 收容所名字的符号链接，造成工作区大面积损坏
  （本次 425 个文件；`git status` 全报 `Operation not permitted`）。
  - 需要副本做破坏性负控制时：走**夹具通道**（合成最小仓库 + `RP_*_FIXTURE=1`），
    与 `scripts/dead-export-check.mjs` / `scripts/lifecycle-audit.mjs` 同款；
  - 确实需要整树副本时先 `tar` 备份，并优先只用判据的真实输入面（如 `index.js` + `apps/**/*-app.js`）；
  - 恢复路径：`git status` 若只显示 `T`（类型变化）而无 `M`（内容修改），
    内容可信，可直接 `git checkout -- .` 从索引恢复。

<!-- R21-O5 v4.142.0 -->
- R21-O5 已完成源码与定点验证：时间文案三处同源，7 条通过，未做实机验收；批次 A 收口，下一项 R21-O1。
<!-- R21-O1 v4.143.0 -->
<!-- R21-O6 v4.144.0 -->
- R21-O1 已完成源码与定点验证：窗口化通道物化上界 40，与 tailWindowOf 的 200 条数据窗口分层共存；20 条系统判据 + 三视口浏览器场景全绿；默认全量、显式开启。批次 B 进行中，下一项 R21-O6。
- R21-O6 已完成源码与定点验证：趋势门真启子进程跑探针（必带 --expose-gc），尾段上界 8KB（实测 2KB）/ 总增长上界 64KB（实测 15KB），不可比（未强制回收 / 样本不足）一律 exit 2 拒判而不发合格证；15 条判据全绿（含真跑三次与每轮真留 1MB 的负控制，实测尾段 3074KB 转红）；批次 B 两项已全部完成，下一项是批次 C 的 R21-O4。
<!-- R21-O4 v4.145.0 -->
- R21-O4 已完成源码与定点验证：覆盖率读数进账本 —— 新增 coverage-debt 门拆两档（链上跑秒级结构自检实测 673ms，--verify 才真跑或离线复算判退步），账本记 101 个 app 目录三列读数（437 个盘上文件 / 115 个零覆盖 / 10 个零测试目录 / 2483 条覆盖行），门禁只判「不许退步」（降幅超 0.5pp 或零测试目录增加即红，绝不设绝对下限）；21 条判据全绿（含抬基线 10pp 必红、删目录必拒判两条负控制，以及从 630703 字节真跑日志离线复算逐字对账）；批次 C 进行中，下一项 R21-O3。
<!-- R21-O7 v4.146.0 -->
- R21-O7 已完成源码与定点验证：FORWARD=2 纯转发层清零（走「删」路）—— 实测两个 6 行壳全仓零说明符引用、无动态构造路径后删除，删后 dead-export-check 立刻暴露 poker-data.js 的 HAND_LABELS 真零消费（删对了的自证：此前靠壳冒充有人用），按仓内口径冻结并写明理由（26→25 条，不为 DEAD=0 好看而假删）；判据取空闲号 v4146（计划给的 v4160 早在 v4.16.0 被占，号是指纹不许叠），11 例全绿含两态互斥与两向负控制；本版自己抓到三个缺陷形态并当场钉住：①判据号同号两用风险（改取 v4146）②简易剥注释状态机不认含引号的正则字面量、致真注释剥不掉假红（补词法启发式）③版本公告文本内嵌可执行导入语法、把 import-resolve 门与引用扫描同时带假（改写自述文本，不内嵌导入语法）；文档读数刷新 1361→1360 / 797/1419→795/1417 与真跑对齐；遵用户纪律未跑全量回归，只做定向验证（v4143～v4146、v3201、v3190、v3730、v4930 共 8 套全绿）；批次 D 进行中，下一项 R21-O8。
<!-- R21-O8 v4.147.0 -->
- R21-O8 已完成源码与定点验证：跨 App 实体归并 —— 新增 config/entity-link.js 纯函数内核（linkEntity 时间窗 + 金额指纹双向匹配，三态 linked/ambiguous/unlinked 由候选数唯一决定，ambiguous 候选全列不给 entityId 不替用户挑），底座实勘持久账恰好两本（shop_orders 与 accounting_records），规格例子的 apps/delivery 是 lonsha-bridge 内存态无落盘、如实登记不假造第三本账；entityId FNV-1a 确定性派生（两次调用同值、两侧发起同值、键序无关）；只读铁律字节级自证（entity-link 零 import 零写存储，accounting-app 对 shop_orders 只有 get）；判据取空闲号 v4147（规格号 v4170 已被 v4.17.0 占用，连续第二版抓到同号两用形态）；玩家入口为记账 App 支出行关联徽标（linked 显对侧订单号、ambiguous 显候选数并把全部候选列进悬停提示）；11 例全绿含两向负控制（复刻「取第一个」坏实现必被同款断言抓住 + 真实现同输入确实全列）；定向验证 14 套全绿；批次 D 进行中，下一项 R21-O9。

<!-- R21-O9 v4.148.0 -->
- R21-O9 已完成源码与定点验证：事件「派发无订阅」收口 —— 新增 `tools/audit-event-subscribers.mjs`，把 emit 方向（CustomEvent 构造 / makePhoneEvent / 别名变量）与 on 方向（addEventListener / addListener / on 助手）拆开扫，扫描面与 import-resolve 门同面（796 文件 / 26 事件）；`emit>0 且 on===0` 的进 `debt`，每条必须在 `DEBT_LEDGER` 有 ≥20 字实证理由，否则 `exit 2` 拒判；当前欠账 5 条（pet-statechange 构造器回调 + dataset 镜像 / motionResume 合成器重取 + config/motion.js 对外 API / viewBack 本版已修真缺陷 / canonAdopt 跨仓转交 / causalSource 对外遥测），`zeroUse` 为空。**本版唯一玩家可见修复**：`phone/phone-shell.js` 的 `_forceLayerBack` 内补 `this.setCurrentApp(id)`（谁动图层谁同步），`config/phone-events.js` 的 `VIEW_BACK` 注释由「宿主据此同步」改为「外壳自己同步、事件保留为对外遥测」。收口口径不写「debt 必须为零」（那会逼着删掉跨仓转交与对外 API 面），改成两路互斥：进 debt ⇒ 台账必须有据；不进 debt ⇒ 要么有订阅要么双向无使用。判据取空闲号 v4148（规格写的 v4180 早在 v4.18.0 被占，连续第三版抓到同号两用形态），13 例 A～E 五组全绿含负控制真删 `apps/album/album-app.js` 唯一订阅行后 debt 5→6 且工具 exit 2。**本版自己抓到的假绿**：A1 初版用 `await import()` 当第二证人，而工具结尾的 `process.exit(0)` 直接终止调用方进程 —— 运行器把 13 例报成「1 例 ok」，余下 12 例根本没跑；且它读同一个盘上文件，自己与自己比恒真。修成子进程真跑 `--json` 取独立读数 + 工具加 `IS_MAIN` 守卫（被 import 时不得替调用方决定生命周期）；修完 C1 那条从未执行过的断言当场转红（单反斜杠 vs 双反斜杠转义失配）。遵用户纪律未跑全量回归，只做定向验证：v4148 13/0、v4147 11/0、v280/v300/v301/v302/v303 五套因元信息抬版全绿、v328 10/0、v3730 16/0、v4940 22/0、v4980 11/0、v4109 18/0、v324～v327 各 15~18/0、v4144/v4450/v4460/v4470/v4900/v4910 全绿；十七道静态门逐门 rc=0。**未验证**：真宿主里各 App 监听器的注册时序与运行期派发表现（本环境无真机），扫描面读不动 `addEventListener` 动态拼串 —— 那一条仍归 `docs/runtime-verification-boundary.md` / R-O3。批次 D 三项（R21-O7 / O8 / O9）已全部完成。
<!-- R21-X2 v4.150.0 -->
- R21-X2 已完成源码与定点验证：双仓剧情钟对齐校验 —— 新增 `apps/memory/cross-repo-clock-alignment.js` **严格纯读**内核：`clockFace(clock)` 归一入参（`date`/`storyDate`、`time`/`storyTime`/`label`、`precision`、`timestamp`），`label`-only 且 `precision` 不在 `['minute','second','exact']` 时返回 `{ display, ms: null }` 明确不可比；`parseClockToTimestamp()` 要求**日期与精确时分同时可解析**，用 `setUTCFullYear` + `setUTCHours` 并**回读校验**（避开 `2/29`、月底进位把无效日期算成有效）；阈值经 `config/num-gate.js` 的 `numOrNull` 归一（不新造数值口径），未舍入的 `minutes` 参与判定、返回时 `toFixed(2)`。三态由事实唯一决定：`memory-bridge-absent`（无桥）/ `memory-no-snapshot`（有桥无快照）/ `memory-clock-absent`（有快照无钟）/ `unavailable`（精度不足）。**纯读硬证据**：手机侧只走 `storyNow(w, { readOnly: true })`（→ `peekCurrentStoryTime`），记忆侧只走 `readPushProbe(w, { publishedOnly: true, bridgeId: LONSHA_BRIDGE_ID })`，故判据能用**调用计数守卫**证明 `refresh` / 拉取型 `snapshot` / storage 读写一次都没发生。判据取空闲号 v4151（规格未指定号；`tests/cheat-1108.test.mjs` 注释里曾把该号登记为「未来可能占用」，本版实占并如实留痕），12 例 A～D 四组全绿含三条负控制。**未验证**：真机跨仓两侧同刻读数（本环境无上游实时剧情钟）；面板可见文案的真机呈现。边界见 `docs/runtime-verification-boundary.md`。计划原文「面板立刻显示偏差」如实收窄为「面板显示可比或读不到」。
<!-- 金手指 1108 扩库（数据批次增强，不抬主版本、不占判据号指纹） -->
- 金手指 1108 扩库已完成源码与定点验证：以作者四份世界书（1013 V4.1 / 1026 / 1108 / 漫漫长路）为源，`scripts/merge-cheats-1108.mjs` 可复现地把 `data/cheats.js` + `data/cheat-index.js` 从 166 包扩到 **203 包**（ch167–ch203，新增 37 包）；前 166 包 id/次序/正文逐字冻结，v3.16.0 冻结台账 165 条 md5 全部仍成立。新增包按家族归并：1026 的「骇客 + 技术与权能详解」合 1 包、漫漫长路 21 段合 1 包（45,736 字），不拆半套卡；判据 `tests/cheat-1108.test.mjs` 15 例 A～E 五组全绿，含假账 md5 必转红与未知 id 如实丢弃的负控制。抽卡池现取 203 项、搜索/分组/装配/注入四条纯函数链路实证命中新包；`tests/system-v3160.test.mjs` 的「恰好 166 包 / ch166 收尾」按同仓下限形纪律改成只追加不判死，守住旧台账与 ch166 原位。定向验证 10 套全绿（cheat-1108 / v247 / v288 / v3160 / v3170 / gacha-data / gacha-app / dead-surface-triage / settings-image-source-selection 等）。**明确未做**：1013 附件对 36 个旧同名包的 V4.1 修订、6 条冻结 `·子条` 的家族补全 —— 两者都要改已进玩家存档的旧包正文，另开版本并刷新冻结台账，清单见 `docs/cheat-1108-pending-revisions.md`；无真机、不能保证浏览器 DOM/真实模型/动态抽卡表现，边界见 `docs/cheat-1108-verification-boundary.md`。本批不写 R21-O9 在途六源，不与 `system-v4148` 抢版本指纹。

<!-- coverage-debt:begin（本段由 scripts/coverage-report.mjs --write 生成，勿手改） -->
### 覆盖率欠账清单（v4.216.1 机器读数，勿手改）

- app 目录 102 个 · 盘上文件 513 个 · 一行都没覆盖 63 个
- **零测试目录 0 个**：（无）
- 口径：`line%` 是**行加权**（不是各文件百分比的平均）；「零测试」= 磁盘上有这个文件、量出来一行都没覆盖，含**从未被 import**的那些。
- 重算：`node scripts/coverage-report.mjs --write`（真跑一次全量覆盖，约 11 分钟）。

| app 目录 | line% | 有测试的文件 | 零测试的文件 |
|---|---|---|---|
| `settings` | 8.13 | 10 | 0 |
| `honey` | 8.48 | 4 | 2 |
| `wechat` | 12.73 | 25 | 0 |
| `music` | 14.10 | 7 | 0 |
| `weibo` | 14.63 | 6 | 0 |
| `mofo` | 15.91 | 1 | 3 |
| `wangxiang` | 20.80 | 4 | 0 |
| `tarot` | 21.20 | 3 | 0 |
| `peek` | 22.62 | 3 | 0 |
| `avatarframe` | 23.83 | 3 | 0 |
| `accessdesk` | 24.15 | 3 | 0 |
| `punchcard` | 25.50 | 3 | 0 |
| `doujin` | 25.98 | 3 | 0 |
| `playbook` | 27.01 | 3 | 0 |
| `diary` | 27.34 | 3 | 0 |
| `regexfilter` | 28.47 | 3 | 0 |
| `xhs` | 28.70 | 3 | 0 |
| `achievement` | 29.00 | 3 | 0 |
| `caphealth` | 30.53 | 3 | 0 |
| `games` | 30.87 | 4 | 39 |
| `loverspace` | 33.03 | 3 | 0 |
| `shop` | 33.17 | 4 | 0 |
| `weather` | 33.28 | 3 | 0 |
| `freehome` | 33.53 | 3 | 0 |
| `calendar` | 33.55 | 4 | 0 |
| `album` | 34.17 | 5 | 0 |
| `comms` | 34.72 | 2 | 0 |
| `stickerdesk` | 34.98 | 3 | 0 |
| `sullydesk` | 37.33 | 3 | 0 |
| `periodmath` | 38.20 | 3 | 0 |
| `traveldesk` | 38.58 | 7 | 0 |
| `socialguard` | 43.22 | 3 | 0 |
| `notifications` | 45.86 | 6 | 0 |
| `usage` | 45.91 | 3 | 0 |
| `annidate` | 46.50 | 3 | 0 |
| `cardtable` | 46.67 | 4 | 0 |
| `taskentry` | 46.96 | 2 | 0 |
| `keyboard` | 47.11 | 4 | 0 |
| `taobao` | 48.53 | 3 | 0 |
| `summdesk` | 50.13 | 3 | 0 |
| `line` | 50.31 | 3 | 0 |
| `lofter` | 51.42 | 3 | 0 |
| `diagnose` | 52.25 | 6 | 0 |
| `pvdesk` | 52.33 | 3 | 0 |
| `pixiv` | 53.09 | 3 | 0 |
| `wallet` | 53.29 | 4 | 0 |
| `affairs` | 53.73 | 7 | 0 |
| `widget` | 54.23 | 3 | 0 |
| `date` | 54.32 | 3 | 0 |
| `piggy` | 54.66 | 3 | 0 |
| `block` | 55.35 | 3 | 0 |
| `worldpulse` | 55.86 | 4 | 0 |
| `magazine` | 56.41 | 3 | 0 |
| `iot` | 57.12 | 4 | 0 |
| `workflow` | 57.48 | 4 | 0 |
| `lexiscore` | 57.66 | 1 | 2 |
| `call` | 57.96 | 5 | 0 |
| `cotdesk` | 58.49 | 3 | 0 |
| `clock` | 59.65 | 3 | 0 |
| `asset` | 60.29 | 3 | 13 |
| `focus` | 62.84 | 3 | 0 |
| `profile` | 62.87 | 3 | 0 |
| `memory` | 63.07 | 16 | 0 |
| `share` | 63.61 | 5 | 0 |
| `social` | 64.44 | 4 | 0 |
| `ledger` | 64.58 | 3 | 0 |
| `diagdesk` | 65.63 | 3 | 0 |
| `daily` | 66.91 | 4 | 0 |
| `soundkit` | 66.91 | 3 | 0 |
| `musicdesk` | 66.98 | 3 | 0 |
| `creationdesk` | 67.37 | 4 | 0 |
| `archive` | 67.62 | 7 | 0 |
| `health` | 67.70 | 23 | 0 |
| `recall` | 69.70 | 3 | 0 |
| `accounting` | 69.99 | 3 | 0 |
| `backupdesk` | 71.88 | 4 | 0 |
| `cheat` | 72.09 | 3 | 0 |
| `dirtytalk` | 72.24 | 3 | 0 |
| `theater` | 74.78 | 3 | 0 |
| `needsim` | 75.42 | 3 | 0 |
| `network` | 76.13 | 8 | 0 |
| `chars` | 76.21 | 4 | 0 |
| `search` | 76.71 | 4 | 0 |
| `timeweaver` | 77.22 | 6 | 0 |
| `gacha` | 77.76 | 3 | 0 |
| `sourcebook` | 77.81 | 3 | 0 |
| `kettle` | 77.92 | 3 | 0 |
| `uterus` | 78.24 | 3 | 0 |
| `phone` | 80.64 | 6 | 4 |
| `mood` | 81.56 | 3 | 0 |
| `reading` | 82.43 | 5 | 0 |
| `place` | 82.66 | 3 | 0 |
| `memtable` | 82.96 | 3 | 0 |
| `bilibili` | 85.11 | 6 | 0 |
| `security` | 86.60 | 12 | 0 |
| `plotline` | 86.72 | 4 | 0 |
| `hardware` | 89.47 | 9 | 0 |
| `tieba` | 93.14 | 3 | 0 |
| `audio` | 93.18 | 7 | 0 |
| `moments` | 97.39 | 4 | 0 |
| `investigation` | 97.53 | 5 | 0 |
| `darknet` | 100.00 | 4 | 0 |
<!-- coverage-debt:end -->
