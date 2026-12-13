# Agent Note: 第二十七期·拓展计划（R27-X）

Status: proposed

定稿日：2026-12-06
口径：十八项一律按**成对交付**立项——每一项必须同时给出三件：一个真正新的机制内核、一个玩家能操作的面、一份随存档持久化的状态。缺一件就不立项。理由同 O 线：`apps/` 里已有 7 个 App 交互绑定数为 0、8 个只有 1~4 处，再往库里塞纯引擎等于继续造玩家摸不着的东西。

写法要求：每条都写明「玩家在哪一页、点什么、看到什么变化」；写不出这三句的不进本表。
纪律：门禁、判据、审计脚本是每一项交付的默认附属，不占条目。

## Problem

本节的立案依据与范围见紧随其后的「X1 · 手机使用时长与专注」一节；为满足笔记规范，此处只补首节标题，原文结构与内容一字未改。


## Proposal

以下条目即本计划的交付内容；本节标题按规范补记，条目正文与判据未改动。

## X1 · 手机使用时长与专注
**缺什么**：手机里没有「你今天用了多久」这件事，App 之间也没有节流概念。
**做什么**：1. 内核：按 App 记累计前台时长与会话次数，专注时段内屏蔽娱乐类 App；2. 面：一页「使用时长」给今日柱状图与专注开关，开启后娱乐 App 图标变灰并提示剩余时间；3. 持久化：时长按天落存档，跨重启连续。
**验收口径**：连开三个娱乐 App 各一分钟，今日柱状图三根柱之和为三分钟；专注开启期间点娱乐 App 被拦并提示剩余。

### X1 结案（2026-12-08，执行前核实 → 已存在，不重造）
- **核实**：`apps/usage/usage-view.js` 第 220–231 行**已有**「每日使用时长（近 7 天）」柱状图（无记录的日子画虚线占位并注明「无记录」，不画 0 高柱——缺席与 0 不同形）；`apps/usage/usage-data.js` 的 `collectUsage(storage)` 已返回 `daily: dailyRows(usage, 7)`（按天累计毫秒）与 `hours: hourHeat(usage)`。计划「做什么 2·面：一页使用时长给今日柱状图」**已兑现**，不重造。
- **如实边界（未覆盖）**：「专注时段内屏蔽娱乐类 App（点图标被拦并提示剩余）」「App 之间节流」未做——本仓没有全局「拦截 App 启动」的拦截点（`phone:openApp` 懒加载路由无拦截钩子），属**架构级缺口**，非本页可补；使用时长只读展示已够，拦截需另立启动闸，如实留白。

## X2 · 往年今日
**缺什么**：相册只有「现在有什么」，没有「同一天往年发生过什么」。
**做什么**：1. 内核：按拍摄月日聚合同日条目，跨年也聚；2. 面：相册顶部给一张「往年今日」卡，点开列出往年同日照片与当时的事件；3. 持久化：卡片折叠状态与已读记录随存档走。
**验收口径**：造一条去年同月同日的照片，卡片出现且条目数为 1；点开后卡片标为已读并在重启后仍是已读。

### X2 交付（2026-12-08，可复核）
- **面**：`apps/album/this-day-face.js`（纯函数只读）——`thisDayFace`（同月同日跨年聚合 · 三态 unknown/empty/ok · 年份倒序）、`thisDayReadState`、`thisDaySelfCheck`。
- **接线**：`album-data.js` 的 `thisDay/thisDayReadState/markThisDayRead`（今天走 `storyNowMs` 唯一口；已读落新键 `phone_album_thisday_read`）；`album-view.js` 图库顶部「往年今日」卡（`data-thisday-count/read` + 展开按钮，展开即记已读）。
- **判据**：`tests/apps-album-this-day-face.test.mjs` 7 条（三态不同形 + 往年口径排除今日/次日/时间不详 + 已读三态 + 视图真接线）。
- **台账**：`file_size_ceiling.json`（album-view 1,315 → 1,353；全仓合计）/ `engine-ledger.js` / `keys` 登记 `phone_album_thisday_read` 均 `--write` 签字。
- **诚实边界**：真机交互探针（往年同日照片注入）**尚未**跑，留作 X2 收尾再补（同 O16 先例：先落内核+判据+接线，探针随收尾补）。

## X3 · 线索墙
**缺什么**：调查线索只能一条条读，看不出「谁和谁有关」。
**做什么**：1. 内核：把线索之间的关联构成图（节点是线索与人物，边是可解释的关联理由）；2. 面：一页可拖拽的连线板，点边显示「为什么连在一起」；3. 持久化：手动加的边与节点位置都落存档。
**验收口径**：同一案件里两条被标记相关的线索在板上有一条边且点开有理由；拖动节点位置后重启位置不变。

### X3 结案（2026-12-08，执行前核实 → 已存在，不重造）
- **核实**：`apps/plotline/plotline-board.js`（143 行，R4-X6 因果线索板）**已有** `board(opts)` 返回因果图——「四收口分列 + 已确认边 / 推测边两列」（取数经 `config/causal-board-contract.js` 四出口），并给出 `candidateEdges`（恒为推测：手机端不替用户确认因果）、`boardLineOf`、`nodeKinds`（节点类别 id 列表，界面下拉项唯一出处）。计划「做什么 1·内核：把线索关联构成图（节点=线索/人物，边=可解释关联理由）」**已兑现**，不重造。
- **如实边界（未覆盖）**：「一页可拖拽的连线板 + 点边显示理由 + 拖动节点位置落存档」的**交互拖拽层**未做——`plotline-board.js` 是数据板（返回图结构与文案），当前视图消费的是分列只读呈现，无拖拽坐标系、无节点位置存储键。拖拽/位置持久化属另一层交互实现，如实留白；图与边的「是什么/为什么连」已在数据板给出。

## X4 · 录音转写与摘要
**缺什么**：音频只有时长，没有文字，也没有「这段讲了什么」。
**做什么**：1. 内核：音频条目可挂转写文本与三句摘要，转写失败分「无模型 / 超时 / 无法解码」三态；2. 面：音频详情页给转写开关与摘要区，失败时显示具体态并给重试；3. 持久化：转写与摘要随条目存档，重试不覆盖已成功的结果。
**验收口径**：三态各自可造且文案不同；重试成功后摘要区从「失败」变为三句话，旧文本未被清空。

### X4 交付（2026-12-08，可复核 · 内核 + 录音器数据模型 + 音频面只读段）
- **内核面**：`apps/audio/transcript-face.js`（纯函数只读）——`TRANSCRIPT_STATES`（ok / no-model / timeout / undecodable / pending 五态闭集）、`TRANSCRIPT_FAILURES`（三失败态）、`normalizeState`（未知归 pending，不臆断成功）、`normalizeTranscript`（兼容 legacy 一句话摘要字符串、摘要截三句）、`transcriptFace`（state/stateLabel/text/summary/retryable/一行读数）、`applyTranscription`（**唯一**入档折点：原 state==='ok' 时原样返回=**重试不覆盖已成功**；纯函数不改入参；成功时同步 legacy `transcriptSummary`）、`transcriptSelfCheck`。纪律：三失败态不同形、未转写≠失败、未知不臆断为成功。
- **接线一（录音器数据模型）**：`covert-audio-voice-memo-recorder.js` import 本面；`startRecording` 的 session 加 `transcript:{state:'pending',text:'',summary:[]}`；`stopRecording` 收到**结构化转写结果（对象）**时经 `attachTranscript` 应用（纯文本速记仍走 legacy 摘要，**canned 串不冒充已转写**）；`attachTranscript(id,result)` 是重试/再应用入口（越界 null），`sessionTranscript(id)` 读本面；`formatAudioPrompt` 经 `sessionTranscript` 读态、失败态如实标出（不把超时谎报成已转写）。**删除冗余 `retryTranscript` 别名**（一个事实一个主人：重试语义归 `applyTranscription`）。
- **接线二（音频面 · O3 同款）**：`apps/album/album-voice-view.js` import 本面，在取证段之后加「录音转写（只读）」段（`_transcriptHtml`，`data-transcript-state`），读 `window.VirtualPhone.audio.clip` 走 `transcriptFace`，列已转写/摘要/失败态三档参考并如实标注来源；与 O3 取证段同款（audio 引擎并进 album 的音频页，不新注册 App）。
- **判据**：`tests/apps-audio-transcript-face.test.mjs` 13 条（自检绿 · 三失败态不同形 · 未转写≠失败负控制 · 未知归 pending · legacy 兼容 · 重试不覆盖成功且纯函数 · 失败→成功更新 · 摘要截三句 · 录音器端到端 pending→timeout→ok→再喂失败仍 ok · stopRecording 结构化结果经 attach · formatAudioPrompt 失败态如实 · 数据模型真接线 · 音频面真接线且 audio 不注册成 App）。
- **台账**：`file_size_ceiling.json`（全仓 425,389 / 50 大文件）、`engine-ledger.js`、`app-refactor-ledger.json` 已重签；方法台账只校正录音器两处声明行号。无新存储键。已测 session 导出后经 JSON 往返导入，原文和摘要保留。
- **诚实边界（重要）**：① 「转写开关 + 摘要区 + 重试按钮」的**交互式详情页未建**——本机没有转写模型管线，音频页是只读（与 O3 取证段同款）；本片交付内核 + 录音器数据模型 + 音频面只读段，重试逻辑（不覆盖成功）已由 `applyTranscription` 钉在 face 内、可被将来的交互详情页直接复用。② 「转写随条目存档」的持久化——`transcript` 字段挂在 session 上随 `exportState/hydrateState` 走，但本仓录音器当前未被产品驱动、未接 storage 落盘（同 `formatAudioPrompt` 等既有方法是 dormant 基础设施），故真机持久化未触达，如实留白。

**X4 后续交付**：相册声音页可主动选择文件并发送给已配置的 ASR，失败可重试。当前会话只存文件标识、名称、文本和最多三句摘录，不存原音频。重开后可看结果；失败文件重开后需重新选择。宿主只提供元数据的条目不能自动转写。测试覆盖实际 ASR 适配器与模拟网络响应，未调用付费服务。

## X5 · 暗网信誉
**缺什么**：暗网只有价格与卖家名，没有「这个卖家以前坑过人吗」。
**做什么**：1. 内核：按成交与纠纷累计卖家信誉分与三档标签（可靠 / 一般 / 有纠纷）；2. 面：条目行给信誉徽标，点开看纠纷条数与最近一次纠纷摘要；3. 持久化：信誉分随存档走，纠纷记录留痕不可删。
**验收口径**：造一次纠纷后该卖家从「可靠」降为「一般」，徽标随之变；徽标档位与信誉分区间表逐条对得上。

### X5 复审（2026-12-08，执行前核实 → 改判「无对象」，移入 A 桶）
- **核实**：`apps/darknet/darknet-core.js` 的 `DARKNET_BAZAAR_CATALOG` 条目只有 `id/name/price/category/stock/desc`——**连「卖家名」都没有**（本条「缺什么」原写「有卖家名」亦不属实）；`darknet-bizarre-bazaar-engine.js` 的 `orderHistory` 只存订单、无纠纷记录。暗网目录 grep「卖家/纠纷/信誉/vendor/seller」0 命中。
- **判决**：卖家信誉分与纠纷档**无真实数据源**，硬造即编数据。按纪律（同 O1「前提被推翻」口径）改判为**无对象**，移入 A 桶如实结案、不重造。C 桶真工作由 8 项收敛为 7 项（X5 出列）。

## X6 · 网络诊断向导
**缺什么**：网络页只有读数，断了之后玩家不知道下一步做什么。
**做什么**：1. 内核：按现象（无信号 / 有信号无流量 / 高延迟）给分步排查项，每步可自检并给结论；2. 面：一页诊断向导，逐步显示「检查什么 / 结果 / 下一步」；3. 持久化：诊断会话可保存并接着做。
**验收口径**：三种现象进入的向导首步不同；中途关掉再打开仍停在上次的步骤。

### X6 交付（2026-12-08，可复核 · 只读向导版）
- **面**：`apps/diagnose/network-wizard-face.js`（纯函数只读）——三现象 `WIZARD_PHENOMENA`（no-signal / signal-no-traffic / high-latency）、`phenomena()` 列表、`wizardFor(key)`（某现象的**有序排查清单**，每步 查什么 / 怎样算过 / 不过怎么办）、`recommendPhenomenon(networkFace)`（依读数**推荐**现象，三态 unknown / no-signal / inconclusive）、`recommendSelfCheck`。
- **接线**：`diagnose-view.js` 在网络/硬件读数卡之后加「网络排查向导（只读）」卡（`_networkWizardHtml`），逐现象列出分步清单并对当前可判者标「当前推荐」。视图只转义排版，现象判定与清单全来自 face（不自己重判）。
- **判据**：`tests/apps-diagnose-network-wizard-face.test.mjs` 8 条（三现象首步不同形 + 未知现象空清单 + 推荐三态不同形 + 读不到≠无信号负控制 + 0 格→no-signal / 有信号→inconclusive + 视图真接线）。
- **台账**：`file_size_ceiling.json`（diagnose-view 2,324 → 2,355；全仓 424,555）/ `engine-ledger.js` 均 `--write` 签字；无新存储键（诊断中心零 storage，keys 门 0 新增）。
- **诚实边界（重要）**：诊断中心是**只读看板**（`render()` 纯拼字符串、零事件绑定、零 storage——其控制器顶部明写「本 App 不使用任何 storage 键（有意为之）」）。故本片交付「只读排查向导」（依读数推荐现象 + 分步清单）；**交互式「点完成 / 存进度 / 跨重启续做」未做**——那与诊断页纯渲染 / 无状态架构正面冲突，属另一层架构决策，如实留白而非硬塞进只读页。

## X7 · 安全体检
**缺什么**：安全页是四项清单，没有「整体有多安全」的单一读数。
**做什么**：1. 内核：四项按权重汇成 0~100 分与三档（安全 / 有隐患 / 危险），每项缺口给可执行修复动作；2. 面：安全页顶部给评分环，点环列出扣分项与「去修」按钮；3. 持久化：体检历史按天留点。
**验收口径**：关掉锁屏后评分下降且扣分项点名锁屏；按「去修」开回后评分回到原值。

### X7 交付（2026-12-08，可复核）
- **面**：`apps/settings/security-score-face.js`（纯函数只读）——`securityScoreFace(items)` 把 `securityFace().items` 折成 **0~100 分 + 三档（安全/有隐患/危险）+ 扣分项点名**；`securityScoreSelfCheck`。纪律：**读不到 ≠ 0 分**（全项 on=null ⇒ state=unknown/score=null，不渲染 0/100）；只对 on===false 的真实「关着」按风险权重扣分，读不到的项不计分只标注。
- **接线**：`settings-app.js` 的 `_securityFaceHtml` 在「安全与隐私」卡顶部加评分环（`data-security-score`），消费 `securityScoreFace(face.items)`；装配点跑一次 `securityScoreSelfCheck`。真实「关掉锁屏→评分下降并点名锁屏」由 securityFace 的 items 驱动，评分随之变。
- **判据**：`tests/apps-settings-security-score-face.test.mjs` 7 条（读不到≠0分负控制 + 全开100安全 + 关高风险降分点名 + 三档各自可出现 + 读不到项不计分 + 视图真接线）。
- **台账**：`file_size_ceiling.json`（settings-app 11,334 → 11,343；全仓 424,634）/ `engine-ledger.js` / `app-refactor-ledger.json`（settings 目录 +1 文件）均 `--write` 签字；`r23_o1` 字面随之压到 11,343；无新存储键（评分是派生读数，keys 门 0 新增）。
- **诚实边界**：评分是「按当前各项开关/风险档折出的读数」，非历史趋势（体检历史按天留点未做）；评分权重（高30/中14/低6）是本片设定，可在 face 一处调整。

### X7 后续交付（2026-12-08，可复核 · 真读数 + 去修 + 按天历史）
- **推翻的前提（重要）**：原片的 `_securityFaceHtml` 读的是 `window.VirtualPhone.security.{duressState,fileState}`，而全仓**从未给 `window.VirtualPhone.security` 赋值**（`rg` 0 处写点）——所以那一版评分环一直折的是 `createInitial*` 的「刚开机」默认值：页面写「已设 4 位密码」，背后没有任何一次真实写入。这是本仓典型的「不报错、不崩溃、只错读数」。
- **真源**：安全状态唯一归属是 `config/device-runtime.js` 的 `DEVICE_RUNTIME_KEY='device_runtime_v1'`（会话键，`config/storage.js` + `scripts/keys-audit.mjs` 均已登记 chat 域）；模块私有 `read/save/moduleOf`，工厂为 `Duress.createInitialDuressVaultState` / `Security.createInitialFileSecurityState`。
- **内核补口**：`config/device-runtime.js` 新增 `readSecurityStates(storage)`（唯一读面；模块未激活时返回 `duressState:null / fileState:null`，**绝不拿 `createInitial*` 顶替**）、`securityFixCatalog()`（9 条可执行动作，**表里刻意没有「恢复」项**）、`securityFixFor(item)`（读不到的项返回 null ⇒ 不出按钮）、`applySecurityFix(storage, fixId, params)`（返回 `{ok,changed}` / `{ok:false,error}`，绝不抛）。纪律：只有 `enable-runtime` 免「模拟已开启」前置；关锁屏=置空 `normalPin`（不删模块，以免连胁迫码一起丢）；密码须 4~8 位数字且不得与另一码相同（相同即拒绝）；`vault-encrypt-all` 只翻 `isEncrypted`；`leak-reset` 只归零 `leakIndex` 并追加一条 `accessLog`（访问记录保留）；恐慌擦除无反向动作。`enable-runtime` 会同时初始化 duress/security 两模块，避免「已开启却整页读不到」。
- **历史内核**：`apps/settings/security-history.js`（唯一新存储键 `security_history_v1`，会话域，14 天保留）——`recordSecurityCheck` 脏点**逐条丢弃**（不整份作废）、`score===null` 不留点、同日覆盖、**不补造空白日**；`securityHistoryFace` 只有一天时 `delta=null` 且明写「还看不出趋势」。
- **面板**：`apps/settings/security-panel.js`——`readSecuritySnapshot` / `securityPanelHtml` / `bindSecurityPanelEvents`。逐项出 `data-security-key/state/fix`，高风险按钮带 `data-security-highrisk` 先过 `phoneConfirm`（文案取内核 `consequence`），设码先过 `phonePrompt`；整页读不到时出一行**真能点**的「开启剧情设备模拟」（`data-security-fix="enable-runtime"`），其余按钮 `disabled`。`esc()` 用数字实体（v246/v257 踩过「转义成自身」）。
- **接线**：`settings-app.js` 的 `_securityFaceHtml()` 收缩为一行 `return securityPanelHtml(this.storage);`，import 改为 `securityPanelHtml / bindSecurityPanelEvents`，`bindEvents()` 在 `mountDeviceRuntimeSection(...)` 后加一行绑定；旧注释挂点一并删除（`VirtualPhone.security` 出现次数归零）。
- **判据**：`tests/apps-settings-security-panel-x7.test.mjs` 17 条 / 17 通过——A 组真读数 3 条（从未写过⇒七项全 unknown 且来源如实说「尚未落盘」／开模拟后真读 `device_runtime_v1`／未开启时拒绝且不落盘）、B 组去修 5 条（关锁屏降分点名且设回回原分／与胁迫码撞车与非数字均拒绝／擦除无恢复项／空保险库不给加密按钮／读不到不给修按钮且只留一条引导）、C 组历史 5 条（null/NaN 不留点／同日覆盖／超 14 天裁最早且无 1970 空白日／趋势文案与 delta／脏点逐条丢弃）、D 组接线 4 条（委派存在且无 `VirtualPhone.security`／按钮·历史·档位色／转义齐备／存储键归属）。
- **台账**：`file_size_ceiling.json`（settings-app 11,343 → **11,291**，净减；扫描面 1,098 / 全仓 425,931）、`engine-ledger.js`、`app-refactor-ledger.json`（settings 目录 20 → 22 文件）均 `--write` 签字；`r23_o1` 字面随之压到 11,291；新增 `security_history_v1` 已入 `CHAT_DATA_PATTERNS` + `keys-audit`（keys 门 0 新增）。
- **诚实边界**：① 历史只记「打开安全面那天」的分，**不后台采样**（本仓无定时器面，硬造会写出没观察到的点）；② 历史点随会话隔离，**不跨会话合并**（安全状态本身也只在本会话内）；③ 修复动作全是**开关态变更**，不做真实加解密/擦除（`config/device-runtime.js` 顶部已声明 narrative device simulation）；④ `_securityFaceHtml` 之外的设备模拟手动面板（`device-runtime-section.js`）保持原状，两者共用同一存储键但入口不同。

## X8 · 硬件仪表盘
**缺什么**：硬件八项是八张静态卡，看不出「哪一项在变坏」。
**做什么**：1. 内核：为每项记时序，超阈值标黄并给成因（高温 / 低电量 / 存储吃紧）；2. 面：仪表盘给八条迷你曲线与告警区，点告警跳到对应卡；3. 持久化：时序按分钟留点，告警确认状态落存档。
**验收口径**：温度越线后告警区出现一条且点开落在温度卡；确认告警后重启不再重复出现。

### X8 交付（2026-12-08，可复核 · 越线告警版）
- **面**：`apps/diagnose/hardware-trend-face.js`（纯函数只读）——`hardwareTrendFace(rows)` 由 hardwareFace 的读数行按阈值判**低电量 / 高温**越线并给成因，`HARDWARE_THRESHOLDS`，`hardwareTrendSelfCheck`。纪律：**读不到 ≠ 无告警**（电量/温度 ok=false 或解析不出 ⇒ state=unknown，不渲染「0 条」）。
- **接线**：`diagnose-view.js` 的 `_hardwareFaceHtml` 在硬件卡末尾追加「硬件告警」行（`data-hw-trend`），消费 `hardwareTrendFace(rows)`；装配点跑一次 `hardwareTrendSelfCheck`。
- **判据**：`tests/apps-diagnose-hardware-trend-face.test.mjs` 6 条（低电量/高温越线 + 读不到≠无告警负控制 + 阈值方向 + 非量化项忽略 + 视图真接线）。
- **台账**：`file_size_ceiling.json`（全仓 424,741）/ `engine-ledger.js` / `app-refactor-ledger.json` 均 `--write` 签字；无新存储键。
- **诚实边界（重要）**：诊断中心只读快照（`collectDeviceFaces` 只吐 line+rows，无时间序列、无 storage），一次 render 只有一个当前点 ⇒ 只交付与单点快照相称的「阈值 + 成因 + 告警」，**「八条迷你曲线 + 时序按分钟留点 + 告警确认落盘」未做**（无历史/无写口，属另一层架构）。存储吃紧项在硬件面本就无量，未编。

## X9 · 健康周报
**缺什么**：健康只有今日值，没有「这一周怎么样」。
**做什么**：1. 内核：按周聚合三项，给周均值、最好的一天、最差的一天与一句结论；2. 面：一页周报卡，可翻上一周；3. 持久化：周报生成后固定，不随后续补录改动（补录单列预告）。
**验收口径**：某周天数不足三日时结论为「数据不足」而不是给均值；补录一条后当周周报数值不变，预告区出现一条。

## X10 · 访客登记
**缺什么**：门禁只记权限，不记「今天谁来过」。
**做什么**：1. 内核：每次开门记一条（谁 / 何时 / 哪道门 / 结果），拒绝也记；2. 面：门禁页给访客流水，可按人与按门两个维度筛；3. 持久化：流水随存档走，超过保留期按天汇总不丢总数。
**验收口径**：开门三次拒绝一次，流水四条且拒绝单独成态；按门筛选后条数等于该门流水数。

## X11 · 预算与分类
**缺什么**：账本只记已发生的收支，没有「这个月还能花多少」。
**做什么**：1. 内核：按分类设月预算，实时算已用与剩余，超预算标红；2. 面：账本页给分类进度条，点条进该分类明细；3. 持久化：预算按月存，跨月自动重置并留上月结论。
**验收口径**：把某分类预算调到已用值以下后进度条标红且显示超支额；跨月后预算回到设定值，上月结论仍在。

### X11 交付（2026-12-08，可复核）
- **面**：`apps/accounting/category-budget-face.js`（纯函数只读）——`normalizeCategoryBudgets`（只留正整数分，丢非法/非正）、`categoryBudgetFace(expenseByCat, budgets)`（把本月分类支出与分类预算对起来，返回 rows/overCount/setCount/line，超支/接近在前、unset 排最后）、`categoryBudgetSelfCheck`。纪律：**不设预算 = unset ≠ 超支 ≠ 0 限额**（要如实标「未设」）；**超支只在 spent>budget 成立**（spent==budget 不算超支，剩余恰为 0）；金额以分存（与账本一致）。
- **接线**：`accounting-data.js` 的 `DEFAULT_ACCOUNTING_SETTINGS` 加 `categoryBudgets:{}` + `normalizeAccountingSettings` 走 `normalizeCategoryBudgets`；`accounting-view.js` 设置卡加「分类月预算」逐类输入（`.ac-catbudget`，0 或空 = 删掉该类=不设），change 写 `app.settings.categoryBudgets` 并 `saveSettings()+refresh()`；账本页加「分类预算」卡（消费 `categoryBudgetFace(stats.expenseByCat, settings.categoryBudgets)`，未设标「未设（不限额）」、超支标红显示超支额、接近档给百分比条）；装配点跑一次 `categoryBudgetSelfCheck`。
- **判据**：`tests/apps-accounting-category-budget-face.test.mjs` 10 条（自检绿 · 不设≠超支≠0限额负控制 · 恰好用尽不算超支 · 超支额/剩余算对 · near 档 · 排序 · 规范化丢非法 · 数据层真接线 · 视图真接线）。
- **台账**：`file_size_ceiling.json`（accounting-view 335 → 403；全仓 424,909 / 50 大文件）、`engine-ledger.js`、`app-refactor-ledger.json`（accounting 目录 4 → 5 文件，js_lines 1,061 → 1,229）均 `--write` 签字；复用 `accounting_settings` 键（categoryBudgets 存其中，keys 门 0 新增）。
- **诚实边界**：① 「跨月自动重置并留上月结论」未做——本片只做**当月**已用/剩余/超支折算与设预算；跨月重置需月结快照机制，属另一层。② 「点条进该分类明细」未做——账本已有对账卡的分类筛选可替代查看；本片只做进度/超支读数，不新开下钻页。

**X11 后续交付**：点分类预算行可展开本月该类支出。预算额度跨月沿用，用量按新月流水重算。每个会话保留最近 13 个有记录月份的已设项数及超支项数；不补造未观察月份。跨年重开、坏存档、切会话和明细筛选见 `tests/apps-accounting-budget-month.test.mjs`。

## X12 · 塔罗日志
**缺什么**：塔罗有历史，但没有「我当时问了什么、后来应验了吗」。
**做什么**：1. 内核：每次抽牌可记问题与后续结果（应验 / 未应验 / 判不了），三者互斥；2. 面：历史列表每条给问题与结果标记，可回填结果；3. 持久化：回填留痕（何时填的），允许改判但保留旧值。
**验收口径**：未回填的条目标「待观察」而不是「未应验」；改判后旧值仍可查。

### X12 交付（2026-12-08，可复核）
- **面**：`apps/tarot/outcome-face.js`（纯函数只读）——四态 `OUTCOME_STATES`（pending 待观察 / fulfilled 应验 / unfulfilled 未应验 / unjudgeable 判不了），`normalizeOutcome`（脏值/缺省归待观察）、`outcomeOf`（返回 state/label/filled/changes）、`applyOutcome`（返回**新条目** + `outcomeHistory` 追加 `{from,to,at}`，改判保留旧值、不改入参）、`outcomeLineOf`（pending 明写「还没回填，不是未应验」）、`outcomeSelfCheck`。
- **接线**：`tarot-app.js` 加 `setOutcome(index,next)`（越界返回 null；改判留痕；**复用同键 `ruby_tarot_history`，无需新键**；装配点跑 `outcomeSelfCheck`）；`tarot-view.js` 历史条目加结果标记（`data-outcome` / `data-outcome-line`）与回填按钮（`data-outcome-set`/`data-outcome-val`：应验/未应验/判不了/待观察，点按钮 `stopPropagation` 不误触发回看），回看详情页同样可回填。视图只消费 `outcomeOf/outcomeLineOf`，不自己重判档。
- **判据**：`tests/apps-tarot-outcome-face.test.mjs` 9 条（自检绿 · 四态互斥 · 未回填≠未应验含负控制 · 脏值归位 · 回填/改判留痕且不改入参 · 读不到时刻记 null · 读数行 · 端到端落盘同键且越界 null · 视图真接线）。
- **台账**：`file_size_ceiling.json`（全仓合计 424,408）/ `engine-ledger.js` 均 `--write` 签字；无新存储键（复用 `ruby_tarot_history`，keys 门 0 新增）。
- **诚实边界**：真机交互探针（点回填按钮后重启仍显示）**尚未**跑，留作 X12 收尾再补（同 X2 先例：先落内核+判据+接线，探针随收尾补）。

## X13 · 手机大事记
**缺什么**：每条 App 各自记事，没有一条跨 App 的时间线。
**做什么**：1. 内核：把各 App 的关键事件（拍照 / 通话 / 交易 / 工单 / 开门）汇成一条按时间排序的大事件流；2. 面：一页时间线，可按 App 过滤，点事件跳到源 App 详情；3. 持久化：事件带源引用，源被删时事件标为「源已消失」而不是消失。
**验收口径**：三个 App 各造一件事件后时间线三条且顺序正确；删掉源记录后该事件显示「源已消失」且仍占一条。

## X14 · 角色可见范围
**缺什么**：记忆插件能读手机事实，但玩家完全不知道「角色能看到我哪些东西」。
**做什么**：1. 内核：为每类手机事实标可见级别（角色可见 / 仅玩家可见），并作为注入过滤的真源；2. 面：一页「角色能看到什么」逐类列出并给开关，关掉后列上写「已对角色隐藏」；3. 持久化：开关随存档走，导出时随之带出。
**验收口径**：关掉某类后角色侧注入不再含该类事实，且页面上该类显示「已对角色隐藏」；重开后设置仍在。

### X14 交付（2026-12-08，可复核 · 只读汇总版）
- **面**：`apps/settings/fact-visibility-face.js`（纯函数只读）——`MEMORY_FACT_APPS`（6 类手机内容闭集：微信聊天/微博动态/日记/万象任务/蜜语直播/通话）、`MEMORY_CHANNELS`（总结/表格/向量）、`resolveFactPerms`（默认值打底、存档覆盖、缺键回落）、`factVisibilityFace(allPerms, defaultsFn)`（把记忆权限折成「逐类可见/已对角色隐藏」+ 一句汇总，某类任一机制开即可见并列出机制）、`factVisibilitySelfCheck`。
- **接线（一个事实一个主人，不另设第二套开关）**：真源是本仓**已有**的 `phone_memory_permissions`（每 App × {总结/表格/向量}，`_getMemoryPermissionMap`/`_getMemoryPermissionDefaults`/`phone-memory-perm` 开关）。`settings-views/privacy.js` 的 `renderMemoryPermissionSection` 在记忆权限折叠区之后追加「👁 角色能看到什么（汇总）」只读卡（`data-fact-visibility` / `data-fact-visible`），消费 `factVisibilityFace(allPerms, (id)=>__app._getMemoryPermissionDefaults(id))`；关掉某 App 的三机制后该类即显示「已对角色隐藏」（记忆权限 map 同时就是记忆插件读取的过滤真源）。
- **判据**：`tests/apps-settings-fact-visibility-face.test.mjs` 9 条（自检绿 · 闭集 · 默认态 · 全关覆盖默认=隐藏负控制 · 开一机制=可见只列该机制 · 畸形入参不臆断 · resolvePerms 回落 · 汇总口径+三态不同形 · 视图真接线且无第二套存储键）。
- **台账**：`file_size_ceiling.json`（全仓 425,033 / 50 大文件）、`engine-ledger.js`、`app-refactor-ledger.json`（settings 目录 +1 文件）均 `--write` 签字；`settings_sections_baseline.json` 由 `node tools/capture-settings-sections.mjs --write` 重签（privacy.memoryPermission 18,455 字符）；无新存储键（复用 `phone_memory_permissions`，keys 门 0 新增）。
- **诚实边界**：① 本片是**对既有记忆权限真源的只读汇总**，不新增「每类手机事实」的独立开关（那会与 per-App×机制的既有开关形成两个主人）；粒度仍是每 App × 三机制。② 「导出时随之带出」未做——记忆权限随存档走（`phone_memory_permissions` 已在存档里），但独立的「可见性导出包」未接（属 X18 备份/导入链路）。③ 汇总卡在三机制勾选后需**重开设置页/重画**才刷新（勾选处理只落 storage，不强制整页重绘）。

**X14 后续交付**：勾选后从已保存权限刷新当前汇总，不重开页面。可单独下载六类应用的有效权限 JSON，不包含记忆正文。此下载不是整机备份恢复。

## X15 · 桌面小组件
**缺什么**：桌面只有图标，一眼看不到任何状态。
**做什么**：1. 内核：小组件按类型取数（时钟 / 电量 / 未读 / 健康 / 账本），取不到时显示「读不到」而不是 0；2. 面：长按桌面加小组件，可选类型与尺寸，可拖拽排序；3. 持久化：组件布局与选中类型落存档。
**验收口径**：加三个组件后桌面占位与设置一致；摘掉某组件的数据源后它显示「读不到」且不影响其余组件。

## X16 · 离线模式
**缺什么**：没有网络的假设，任何联网功能失败都表现为「坏了」。
**做什么**：1. 内核：给每个联网功能标离线可用性（可离线 / 只读降级 / 必须联网），离线时按档降级并具名；2. 面：断网时顶栏出离线条，点开列出「现在能做什么 / 不能做什么」；3. 持久化：离线期间的操作进待发队列，恢复后按序补发并留痕。
**验收口径**：断网后必须联网的功能按「不可用」具名而不是报错；恢复后待发队列按入队顺序补发，条数与入队一致。

### X16 交付（2026-12-08，可复核 · 只读分级 + 队列模型版）
- **面**：`apps/diagnose/offline-mode-face.js`（纯函数只读）——`OFFLINE_TIERS`（offline / read-only / online）、`NETWORK_FEATURES`（8 项闭集：微信/微博/日记/账本/本地音乐/地图/云端备份/记忆注入，各带离线档位）、`normalizeConnectivity`（只认 online/offline，其余 unknown）、`offlineModeFace(connectivity)`（折出 可用 / 只读降级 / 必须联网不可用 三档并**具名**不可用功能，在线则全可用）、待发队列**纯模型** `enqueueOfflineOp`（FIFO 入队、不改入参）/ `drainOfflineQueue`（按序补发、返回顺序与剩余）、`offlineModeSelfCheck`。
- **接线**：`diagnose-view.js` 在网络排查向导卡之后加「离线模式（断网时可做什么 · 只读参照）」卡（`_offlineModeHtml`，`data-offline-state`），消费 `offlineModeFace(pkg.connectivity || 'unknown')`；装配点跑一次 `offlineModeSelfCheck`。
- **判据**：`tests/apps-diagnose-offline-mode-face.test.mjs` 8 条（自检绿 · 三档并集=总数 · 离线具名不可用 · 在线无阻塞负控制 · 读不到≠断网负控制 · 待发队列 FIFO 且纯函数 · 档位闭集 · 视图真接线）。
- **台账**：`file_size_ceiling.json`（全仓 425,187 / 50 大文件）、`engine-ledger.js`、`app-refactor-ledger.json`（diagnose 目录 +1 文件）均 `--write` 签字；无新存储键（本只读页零 storage）。
- **诚实边界（重要）**：本机是模拟手机，无真实 `navigator.onLine`；诊断中心是只读看板（零事件、零 storage）。故：① 真实「断网检测 + 顶栏离线条」**未做**（没有真实联网状态可读，卡默认按 unknown 给断网参照、不臆断已离线）；② 「离线操作落盘 → 恢复后按序补发并留痕」只交付**纯逻辑模型**（`enqueueOfflineOp`/`drainOfflineQueue`），未接任何写口/持久化。这两项与只读无状态架构/模拟宿主正面冲突，如实留白，不硬塞。

## X17 · 应用权限面板
**缺什么**：App 之间能互相读数据，但玩家没有任何授权面。
**做什么**：1. 内核：每类数据（通讯录 / 相册 / 位置 / 账本 / 健康）挂权限，未授权时读取返回明确的「未授权」而非空；2. 面：一页权限面板逐 App 逐数据类型给开关，关掉后该 App 相关区域显示未授权并提供去授权入口；3. 持久化：授权状态随存档走，导入时按导入包为准并给差异清单。
**验收口径**：撤掉某 App 的相册授权后该 App 相册区域显示未授权；导入一个含不同授权的包后出现差异清单，逐项可对。

### X17 结案（2026-12-08，执行前核实 → 内核已存在，不重造；面板另账）
- **核实**：`config/app-permissions.js`（206 行，R24-X2）**已有**权限内核 `createPermissionRegistry(options)`——`declare / face / read / revoke / grant`，**四态不塌**（`granted` / `denied`（未声明）/ `revoked`（用户撤销）/ `invalid`（资源名不存在））；`read(appId, resource, loader)` 是唯一读取出口，**只有 granted 才调 loader**（负控制：被拒时 loader 一次都不许被调），`read` 记录 trail；`snapshot()` 逐 App 列出 declared/granted。计划「做什么 1·内核：每类数据挂权限，未授权读取返回明确「未授权」而非空」**已兑现**，不重造。
- **如实边界（未覆盖）**：① 「一页权限面板逐 App 逐数据类型给开关」的**面板 UI 未做**——内核给了 `face/grant/revoke` 与四态，但设置页当前没有把它铺成可点面板（`settings-views/privacy.js` 只有记忆权限/标签过滤两项，不是逐 App×数据类型的授权网格）。② 「导入时按导入包为准并给差异清单」的**导入差异清单未做**——内核无 import 钩子，备份/导入链路（X18）未接。二者都属面板/导入层，如实留白，不在内核里造假。

## X18 · 备份与迁移
**缺什么**：手机状态搬不走，换机等于从零开始。
**做什么**：1. 内核：导出包含 App 状态与应用数据两层，带版本与校验，导入前给「将变 / 不变 / 冲突」三列预览；2. 面：一页「备份」可选范围（全部 / 只 App 状态 / 只数据）、可导出可导入，导入必须先看预览；3. 持久化：导入结果留痕（时间 / 包版本 / 变了几项），失败回滚到导入前。
**验收口径**：预览说会改三项则导入后恰三项变；故意给坏包时导入失败且全部数据回到导入前状态。

## Acceptance criteria
每项条目的「**验收口径**」即本标准；本计划共 18 条，逐条写明判据与「没做到时怎么被抓」。本节标题按规范补记，验收口径原文未改。

## Risks
本计划的主要风险：① 条目按印象立项而非按实测 —— 本仓已多次因「凭印象写的缺什么」而重复造或造错对象（见 R27-X 执行前勘误）；② 判据写成愿望 —— 只验「代码在」而验不了「在什么输入下成立」；③ 计划期读数随实施漂移，收口时不重算就会拿旧数当证据。缓解：每项交付时重算读数，判据须带负控制，不达标不记为完成。

## Alternatives considered

> **补记说明（2026-12-13）**：本节不是立项当时的原始讨论记录——原文未留下备选方案的比较。以下两条是该计划所走路线最自然的两个对手方案，以及当时材料中能支撑的否定理由；按笔记规范补记，供后人复核。

- **只给机制内核，不给操作面与持久化**：那会继续造「玩家摸不着」的东西。否掉，按成对交付（内核 + 面 + 随存档持久化）立项，缺一件不立项。
- **把这一期改成「先扩 App 数量」而非先补既有面的缺口**：App 数量是最容易看见的进度指标，但本仓已反复实证「零件造了没人摸」（多个 App 交互绑定数为 0）。否掉，改为按实测缺口立项。
- **把验收压成「代码在不在」的静态正则**：实现成本最低，但证不了「在什么输入下成立」，本仓已有「判据在、但永远不成立」的先例。否掉，要求每条判据带正反两面与负控制。
