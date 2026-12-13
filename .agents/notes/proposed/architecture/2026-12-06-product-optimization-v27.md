# Agent Note: 第二十七期·优化计划（R27-O）

Status: proposed

定稿日：2026-12-06
口径：本期不再加 App。`apps/` 已有 **102 个目录 / 265515 行 / 2247 处交互绑定**（统计口径：逐目录累加 `.js`/`.mjs` 行数，累加 `addEventListener|onclick=` 出现次数，可复跑）。真正稀缺的不是「功能」，是**玩家面**：
· **7 个 App 交互绑定数为 0**：`moments`(305 行) / `investigation`(321) / `darknet` / `audio` / `network` / `security` / `hardware`；
· **8 个 App 只有 1~4 处**：`caphealth`(314 行/1) / `accessdesk`(357/1) / `sullydesk`(370/1) / `ledger`(365/3) / `tarot`(370/4) / `lexiscore`(302/1) / `freehome`(336/1) / `keyboard`(350/1)；
· 同时两极分化：`wechat` **42581 行 / 396 处**、`settings` **15356 / 332**、`games` **22391 / 289**；
· 最刺眼的是**万行级却没有面**：`asset` **9402 行 / 7 处**、`memory` **9966 / 30**。

所以 O1 到 O15 逐个给「零交互 / 近零交互」的 App 装上真页面，O16 到 O17 拆两只巨兽，O18 治「万行无面」。
### 但这套口径已被实测推翻（2026-12-06，执行前审计）
**「交互绑定数」量的是 `addEventListener|onclick=`，不是「有没有页面」。** 逐目录实测（`files / js 行 / css 行 / 交互 / render* / 导出的 View 类`）：
`album` 10 件 / 2877 / 2496 / 55 / 65 / `AlbumView`+`AlbumApp` —— 相册**早就有完整照片 UI**；
`caphealth` 314 / 7 / `CaphealthView`、`accessdesk` 357 / 7 / `AccessdeskView`、`sullydesk` 370 / 7、`ledger` 365 / 3、`tarot` 370 / 3、`lexiscore` 302 / 9、`freehome` 336 / 9、`keyboard` 350 / 4 —— **O8~O15 的九个目标全都已有页面**，交互数少只是「静态列表不挂监听」。
`asset` 9402 / 7、`memory` 9966 / 30 也各有 `AssetView` / `MemoryView`。
另外「注册但没有目录的 12 个」不是死图标：它们是**寄居在别的 app 目录里的子 App**（`wwrules` → `apps/games/werewolf/werewolf-rules-app.js`，`musiccore` → `apps/music/music-core-app.js`，见 `config/app-lazy-routes.js`），
`o1-app-enumeration.scen.js` 真跑一遍得 `home-reachable-ids 107/106 missing=[]`，**106 个入口全可点开、零盒 0、未命中 0**。
⇒ **真正剩下的缝只有两类**：① 7 个引擎目录（O2~O7 那批）确实没有面，但它们是引擎、要接进已注册 App（见各条「落点（勘误后）」）；
② `asset` / `memory` 是「万行无面」的真嫌疑，但那也要先量「它的 7 / 30 处交互分别落在哪一页」，不许拿行数当结论。
**纪律（新）**：任何「某 App 没有页面」的断言，必须先贴 `render*` 计数与 `*View` 类名，否则不许立项。
纪律：门禁、判据、审计脚本是每一项交付的默认附属，不占条目；三态不塌（有 / 没有 / 判不了必须不同形）。

## Problem

本节的立案依据与范围见紧随其后的「执行前勘误」一节；为满足笔记规范，此处只补首节标题，原文结构与内容一字未改。


## 执行前勘误（2026-12-06，改写 O2~O7 的前提）
`config/apps.js` 的 `APPS` 注册表与 `apps/` 目录**不是同一集合**，逐项对账（可复跑：`import('./config/apps.js')` 的 id 集合 比 `fs.readdirSync('apps')`）：
· 注册 **106** 个唯一 id；`apps/` 只有 **102** 个目录；
· **未注册目录 8 个**：`audio` `call` `darknet` `hardware` `investigation` `moments` `network` `security`；
· **注册但没有目录 12 个**：`weibotext` `honeytext` `phonetext` `gamesprotocol` `diagnosereason` `graph` `callscene` `pokereval` `wwrules` `ucrules` `bilifmt` `musiccore`。
上面那句「7 个 App 交互数为 0」里的 7 个（`moments` / `investigation` / `audio` / `darknet` / `network` / `security` / `hardware`）
**根本不是 App，是引擎目录**：`apps/moments/moments-core.js` 是纯函数投影器，`moments-dynamic-interaction-network.js` 是挂 `RubyMomentsNetwork` 的 UMD 引擎，其余六个同理。
⇒ O2~O7 原写的「给零交互 App 补页面」不成立（没有 App 壳、没有 `APPS` 里的一格图标、没有入口）。
改法逐条写在各条的**落点（勘误后）**里：一律改成「把引擎接进**已注册**的 App 面」，判据另加一条「入口从已注册 App 点得进去」。
O1（`album`）与 O8~O15 的靶点都在注册表里，前提不变。
## Proposal

以下条目即本计划的交付内容；本节标题按规范补记，条目正文与判据未改动。

## O1 · 相册有页面
**缺什么**：`album`（已注册 App）自己没有照片面；照片的投影器是 `apps/moments/moments-core.js`（305 行纯函数，交互 0，**引擎目录、不是 App**）—— 引擎有了、App 没长出页面，所以现在没有任何地方能看见一张照片。
**做什么**：1. 新页面：按时间倒序的照片网格，每格给缩略图、拍摄时间、拍摄地点、关联人物；2. 点开进单张详情，可看全部元数据与「谁在这张图里」；3. 空库与「有库但零张」两种状态分开显示，不合并成一张空图。
**验收口径**：空库显示「还没有照片」并给入口；注入三张后网格恰三格且时间倒序；点开第一格能看到拍摄地点字段。

## O2 · 调查有页面
**缺什么**：`investigation` 321 行、交互 0 —— 线索在数据里躺着，玩家看不到。
**落点（勘误后）**：`investigation` **不是注册 App**（`config/apps.js` 的 `APPS` 里没有它，`apps/investigation/` 只是引擎目录），所以不新开 App，
挂到已注册的**线索/案件面**（`social` 的动态流里的案件卡，或 `phone` 的「调查」入口页），页面归属写进那一页的路由表。
**做什么**：1. 一页「调查」列出全部案件及状态（未结 / 已结 / 已归档）；2. 点案件进线索列表，每条给来源与获得时间；3. 支持把两条线索标记为相关，标记后同案列表里出现一条连线说明。
**验收口径**：未结案件数 + 已结 + 已归档 = 案件总数；标记相关的两条在列表里带同一关联组标识；**入口必须从已注册 App 点得进去**（不是只存在于引擎里）。
**交付（2026-12-07 已落地第一片，可复核）**：落点 = 已注册的 `archive`（档案）第 6 个页签「案卷」。
`apps/archive/case-face.js`（新，150 行）：物证行 / 矛盾对 / 取证异常 / 对质线索四段，全部由内核产出——
`detectEvidenceContradictions` 判矛盾（本文件不重算两两比对）、`reconstructForensicTimeline` 判异常、
`resolveInvestigationDirectives` + `generateForensicDirectives` 出对质句。
`archive-view.js` 加 `_casePanel()` 与 `case` 分派；`archive-app.js` 的 `setTab` 白名单加 `case`（不加就点了也进不去）。
判据：`tests/apps-archive-case-face.test.mjs`（9 条，含「读不到 / 空案卷 / 有内容」三态不同形、「同一地点不成对」「>1 小时不成对」负控制）。
证据：`_probe-case.scen.js` 真 Chromium 7 ok/0 fail。实读：空案卷 `state=empty` + `空 ≠ 没矛盾`；
挂两条矛盾物证后 `state=ok nodes=2 contra=1`，矛盾句 `时间间隔仅 30 分钟，但 wechat 记录在“公司”，而 wallet 记录在“奢侈品店”`。
**发现（勘误补记）**：内核 `registerEvidenceNode` 会把畸形 timestamp 兜底成 `Date.now()`、非法 source 归为 `MEMO` ——
   所以「时间读不到 / 未登记来源」两档只有宿主自写节点时才出现；判据按这个真口径写，没有假装内核会保留畸形值。
**未做（诚实边界）**：① 「案件」实体与状态（未结/已结/已归档）在本仓内核里**不存在**，只有证据节点与矛盾对，所以「案件总数对账」这条验收无对象；
   ② 把两条线索标记相关的写入（`cluesLinks`）未做 —— 本片只读。
## O3 · 音频有页面
**缺什么**：`audio` 交互 0 —— 录音与播放能力在，玩家不知道有。
**落点（勘误后）**：`audio` 不是注册 App；落点是已注册的 `album`（相册的「录音」分区）或 `phone`（通话录音列表），不新开 App。
**做什么**：1. 一页「录音」列出全部音频条目与时长；2. 点条播放，播放中显示进度并允许暂停；3. 播放失败（文件缺失 / 解码失败）给具体原因，不静默。
**验收口径**：条数与音频库条目数一致；删掉一条的底层文件后点播放，显示「文件缺失」而不是无声；入口从已注册 App 进得去。
**交付（2026-12-07 已落地第一片，可复核）**：先纠前提 —— `apps/album/album-voice-view.js`（269 行，R13-O3）**早就有**一个音频页
（「声音叙事」：时间轴 / 预演 / 改词），所以「音频交互 0」不成立。真缝是 `apps/audio/` 7 件 404 行没有任何面。
落点 = 那个音频页的**末段**：`apps/album/voice-forensics-face.js`（新，118 行）做 AI 语音伪造检测面。
判定全交内核（`analyzeAudioClip` 纯函数 / `generateTamperDetectionDirectives` / `generateVoiceTamperDirectives`），
**不调** `auditIncomingAudio`（它会 push 一条假审计）。三档：`forged` / `suspicious`（有瑕疵未达阈值）/ `clean`。
判据：`tests/apps-album-voice-forensics.test.mjs`（8 条，含「可疑 ≠ 伪造」「读不到不印 0」「干净时不注入伪造警报」负控制）。
证据：`_probe-voice.scen.js` 真 Chromium 7 ok/0 fail，实读 `empty`（空 ≠ 没伪造）→ `forged`（置信度 100% + 3 条瑕疵）→ `clean`（0 条瑕疵）。
**未做（诚实边界）**：① 录音条目库与播放（`covert-audio-voice-memo-recorder` 仍是 class，没有条目容器）；
   ② 「删掉底层文件后点播放显示文件缺失」——本机根本没有音频文件，这条验收无对象；
   ③ 空间音频 / 复古合成器 / 通话环境音三件仍是引擎，没有面。
## O4 · 暗网有页面
**缺什么**：`darknet` 交互 0 —— 这是全仓最需要「界面」的地方：没有面就等于没有内容。
**落点（已决 · 用户口径「并进去」）**：`darknet` **不注册成 App**，落点 = 已注册的 `shop`（商城）的第五张脸「暗市」。
理由：暗市本来就是「卖东西」，`shop` 已经有店/车/单/设置四页与车-单-核销的完整语汇；另开 App 只会让桌面多一格，而 `APPS` 里没有 `darknet`。
所以「该页在注册表里查得到」这条验收改成：**`shop` 的子页**（`SHP_FACES` 里第五格），并加负控制断言「`config/apps.js` 里不许出现 `darknet`/`bazaar`」。
**做什么**：1. 一页「暗网」按分类列挂在售条目（名称 / 价格 / 卖家 / 剩余量）；2. 每条给风险等级与「下单会有什么后果」一句话；3. 玩家资金不够时按钮禁用并写清差多少。
**验收口径**：余额不足时按钮不可点且写明差额；风险等级只有三档且逐档可造；**该页在注册表里查得到**（`APPS` 有一格，或明确挂名到某个已注册 App 的子页）。
**交付（2026-12-07 已落地，可复核）**：`apps/shop/bazaar-face.js`（新，144 行）—— `bazaarFace()` 把内核四件读成一面：
`bazaarAccessOf`（暗号 / 时段）→ 可达性；`listingOf` → 行；`orderVerdictOf` → 每行一句裁决；`resolveWalletBalance` → 余额三级回落（钱包投影 / `economy.balance()` / **null**）。
`shop-view.js`：`TABS` 加 `bazaar`、`render()` 加分支、`_onInput` 加 `dial`（命中暗号才重绘**一次**，不每键重绘）；`shop.v4.css` 加 11 条暗市规则。
判据：`tests/apps-shop-bazaar-face.test.mjs`（9 条，含「余额读不到 ≠ 余额不足」「缺货 ≠ 库存读不到」「风险未分级不塞进低」逐条负控制）。
证据：`_probe-bazaar.scen.js` 真 Chromium 8 ok/0 fail，实读 `店铺5张脸：store,cart,orders,bazaar,settings`、
三行裁决 `余额读不到 · 先记账才判得出能不能下单`，并发现**宿主当时是小 1 点**（深夜档 ⇒ 不用暗号也开着，内核口径，非漏洞）。
**未做（诚实边界）**：这一页**只判不卖** —— 下单写入（`decrementStock` + `orderOf` + `receiptOf` + 状态落盘）不在本片，页面尾注已写明。
## O5 · 网络有页面
**缺什么**：`network` 交互 0 —— 信号、延迟、流量全是后台数。
**落点（勘误后）**：`network` 不是注册 App；落点是已注册的 `diagnose`（诊断）里的一页。
**做什么**：1. 一页「网络」给当前连接类型、信号强度、上下行读数；2. 历史曲线按分钟留点；3. 断网时整页转为「无连接」态并给重试，不留旧读数冒充在线。
**验收口径**：切断连接后页面转无连接态且旧数值不再显示；恢复后曲线继续留点不断裂。
**交付（2026-12-06 已落地，可复核）**：落点定在诊断中心的一页 —— `apps/diagnose/device-faces.js`（新，212 行）
把 `apps/hardware/hardware-core.js` 的状态读成行（制式 / 信号格 / AP 扫描 / 叙事提示词），
`diagnose-data.js` 出包（`networkFace`）、`diagnose-view.js` 出「网络」卡。
判据：`tests/apps-diagnose-device-faces.test.mjs`（8 条，含「0 格=无服务 / 1~2 格=2G / Wi-Fi 不受蜂窝格影响」逐档与负控制）；
证据：`_probe-diagnose.scen.js` 在真 Chromium 上读出「4G · 信号读不到 · AP 2 个」并逐行带原因。
**口径**：格数读不到不印 0 格（0 格会被读成无服务）。
## O6 · 安全有页面
**缺什么**：`security` 交互 0 —— 有安全机制，玩家没有任何感知。
**落点（勘误后）**：`security` 不是注册 App；落点是已注册的 `settings`（设置 → 安全）里的一页。
**做什么**：1. 一页「安全」给当前防护项清单（锁屏 / 加密 / 备份 / 权限）与各自一句话现状；2. 每项可单独开关并即时生效；3. 关掉高风险项要二次确认，确认文案写清关掉会发生什么。
**验收口径**：关掉锁屏后重启 App 不再要求解锁；高风险项点一次不生效，必须过确认层。
**交付（2026-12-07 已落地第一片，可复核）**：`apps/settings/security-face.js`（新，171 行）—— 七行读面：
锁屏密码 / 胁迫暗码 / 胁迫指纹 / 恐慌擦除 / 绝密文件加密 / 泄露溯源 / 安全态势注入提示词，
全部来自 `apps/security/` 两个内核（`generateDuressDirectives` / `generateSecurityLeakDirectives` 实调，不复制阈值）。
`settings-app.js` 在「常规」页设备读数之后挂 `_securityFaceHtml()` 一张卡（`data-security-source` 自证状态来源）。
判据：`tests/apps-settings-security-face.test.mjs`（9 条，含「读不到 ≠ 关着」「擦过之后不再待命」「预览只读不写」负控制）。
证据：`_probe-security.scen.js` 真 Chromium 7 ok/0 fail，实读 `防护项 7 条：4 条开着 · 1 条读不到 · 高风险 3 条`，
七行 `data-security-state` 全部落在 on/off/unknown，**无未捕获错误**。
**未做（诚实边界，留给 O6b）**：① 开关的**写入**与宿主登录流程消费；② 点击的二段确认交互 ——
   本片把确认文案（`confirmTextOf`）与后果预览（`panicWipePreview`）都算好了并渲染在页上，但还没有 `data-security-key` 的点击处理器。
   所以「关掉锁屏后重启不再要求解锁」这条验收**未达成**，只达成了「关掉会发生什么写得清楚」。
## O7 · 硬件有页面
**缺什么**：`hardware` 交互 0；本期刚把 8 个文件 637 行内核化成 `hardware-core.js`，八个壳只剩「取钟 + 写回」，**一个页面都没有**。
**落点（勘误后）**：`hardware` 不是注册 App；落点是已注册的 `diagnose`（诊断 → 硬件）或 `settings`（关于本机）里的一页。
**做什么**：1. 一页「硬件」把八项（电量 / 温度 / 存储 / 内存 / 屏幕 / 传感器 / 外设 / 状态灯）排成卡片；2. 每张卡给当前值与最近趋势一句话；3. 取不到的项显示「读不到」并写原因，不显示 0。
**验收口径**：摘掉某一项的数据源后该卡显示「读不到」而不是 0 或空白；其余七卡数值不变。
**交付（2026-12-06 已落地，可复核）**：同一支 `apps/diagnose/device-faces.js` 的 `hardwareFace` ——
电量 / 电源档位 / 电池温度 / 环境光 / 运动状态 / 屏幕损伤六行，全部来自 `hardware-core.js`
（`applyEnvironment` / `powerModeOf` / `damageProfileOf`），诊断页出「硬件」卡。
判据同文件：读不到必须带原因（电量 null ≠ 0%）、电源三档 + 滞回逐档验（插电 4% 只留省电）。

## O8 · 健康有页面
**缺什么**：`caphealth` 314 行只有 1 处交互，健康数据等于没人看。
**做什么**：1. 一页「健康」给步数 / 睡眠 / 心率三项今日值与七日趋势；2. 每项给一句判语（正常 / 偏高 / 数据不足）；3. 数据不足必须单独成态，不许并入「正常」。
**验收口径**：清空某天的数据后该天显示「数据不足」而不是 0；三项判语与阈值表逐条对得上。

## O9 · 门禁台有页面
**缺什么**：`accessdesk` 357 行只有 1 处交互，谁能进谁不能进没有界面。
**做什么**：1. 一页「门禁」给人员名单与权限档（全通 / 限时 / 禁入）；2. 改权限要留痕（谁改、何时、从什么改到什么）；3. 支持临时授权并写明到期时间，到期自动失效且留痕。
**验收口径**：临时授权到期后再查该人权限回到原档；留痕条数等于改动次数。

## O10 · 服务台有页面
**缺什么**：`sullydesk` 370 行只有 1 处交互。
**做什么**：1. 一页「服务台」列工单与状态（待接 / 处理中 / 已闭）；2. 每条工单给提出者、提出时间、当前负责人；3. 状态流转只允许前进，回退要给原因并留痕。
**验收口径**：三态计数之和等于工单总数；尝试把已闭工单改回处理中时必须填原因。

## O11 · 账本有页面
**缺什么**：`ledger` 365 行只有 3 处交互，收支记录玩家读不到。
**做什么**：1. 一页「账本」按日期分组列收支，每条给金额、对方、用途；2. 顶部给本月收入 / 支出 / 结余三数，与明细逐条可对上；3. 给分类筛选，筛选后三数同步重算。
**验收口径**：明细累加等于顶部三数；切到某个分类后三数只统计该分类。

## O12 · 塔罗有页面
**缺什么**：`tarot` 370 行只有 4 处交互，抽牌没有仪式感也没有记录。
**做什么**：1. 一页「塔罗」按牌阵摆位，点位置翻牌；2. 每张牌给正逆位与一句解读；3. 抽过的牌阵进历史，可回看当时抽了什么。
**验收口径**：历史条数等于抽牌次数；同一牌阵回看时牌面与当时逐张一致。

## O13 · 词汇分有页面
**缺什么**：`lexiscore` 302 行只有 1 处交互，分数在后台涨，玩家不知道。
**做什么**：1. 一页「词汇」给当前分数、等级、距下一级还差多少；2. 给最近涨分来源列表（哪句话带来几分）；3. 分数变化要有历史点，可看曲线。
**验收口径**：涨分来源列表分值之和等于本次涨幅；等级提升时页面出现一次提示且只出现一次。

## O14 · 自由家装页
**缺什么**：`freehome` 336 行只有 1 处交互，房间摆了什么看不见。
**做什么**：1. 一页「房间」画网格布局，家具占格可见；2. 点空格可放家具，点家具可移走；3. 布局落存档，重开还在。
**验收口径**：放三件家具后网格占用格数恰为三件之和；重开 App 布局逐格一致。

## O15 · 键盘页
**缺什么**：`keyboard` 350 行只有 1 处交互，自定义键盘没有配置面。
**做什么**：1. 一页「键盘」给键位预览与主题选择；2. 可改键位顺序并即时预览；3. 恢复默认要确认，恢复后预览回到出厂布局。
**验收口径**：改键位后预览序列与改动逐项一致；恢复默认后序列等于出厂序列。

### O8~O15 交付（2026-12-07）—— 八项同构接线切片逐项落地（2026-12-08 复核全绿）

> 八项均按「从 `*View` 挑最薄路由 → 接真数据 + 空态 + 错误态 + 一个操作」落地，各有 face 纯函数
> （只折参 / 换算，只读）+ 判据 + 真 Chromium 探针。**不是装页面** —— 每个 App 本就有 `*View`，
> 补的是「有数没给人看」的接线与三态。八支判据合计 **92 条全绿**、八支探针合计 **106 条读数全绿**（下表逐项）。

| 项 | App | 交付物（face，纯函数只读） | 判据 | 真机读数 | 提交 |
|---|---|---|---|---|---|
| O8 健康 | `caphealth` | `health-face.js`：countsOf / indicatorsOf / problemsOf / stateTextOf（六档面态） | `tests/apps-caphealth-health-face.test.mjs`（11） | `_probe-caphealth` 10/10 | `b5746ae` |
| O9 操作台 | `accessdesk` | `audit-face.js`：countsOut 三态 / focusRingOut / journal 留痕 | `tests/apps-accessdesk-audit-face.test.mjs`（16） | `_probe-accessdesk` 15/15 | `587ccb1` |
| O10 审计 | `sullydesk` | `verdict-face.js`：三档中文名/色调/怎么办 · 命中五码人话 · 上一审计四处境 | `tests/apps-sullydesk-verdict-face.test.mjs`（13） | `_probe-sullydesk` 13/13 | `9104547` |
| O11 记账 | `accounting` | `reconcile-face.js`：按日分组 · 明细累加对顶部三数 · 分类筛选（收支同名不混） | `tests/apps-accounting-reconcile-face.test.mjs`（10） | `_probe-reconcile` 11/11 | `3f454af` |
| O12 塔罗 | `tarot` | `spread-face.js`：placePositions 坐标摆位/叠放 · historyReviewOf 三态回看 | `tests/apps-tarot-spread-face.test.mjs`（7） | `_probe-tarot` 12/12 | `86a52d5` |
| O13 词法分 | `lexiscore` | `score-face.js`：分数展示换算 · 置顶优先标注 · zeroToken 单字查不了档 | `tests/apps-lexiscore-score-face.test.mjs`（9） | `_probe-score` 14/14 | `92a2afe` |
| O14 自由桌面 | `freehome` | `grid-face.js`：4×4 占格 · out_of_grid/occupied/no_room 三因 · 机器码翻人话 | `tests/apps-freehome-grid-face.test.mjs`（13） | `_probe-freehome` 17/17 | `87479c3` |
| O15 键盘联想 | `keyboard` | `predict-face.js`：rejectText/addRejectText · faceOf 三态 · shadowOf 逐条对照 | `tests/apps-keyboard-predict-face.test.mjs`（13） | `_probe-keyboard` 14/14 | `971dbcd` |

**前提改判（如实记，免得下一轮当缺口重提 / 也免得把旧文案当真）**：
- **O8**：计划「三指标」真身是内核 `capHealthSummary.counts` 早算好的 ok/partial/unavailable/unverified
  （能用 / 要动手 / 没测过），页面只印了一行 —— 属「有数没给人看」；另治自检只印 3 条不说「另有 N 项」。
- **O9**：计划写「门禁 / 通行留痕」，实测 `accessdesk` 是**只读的无障碍操作台**（档位/主题/紧凑/放大 guard），
  无门禁、无通行记录。留痕改落这 App 真有的四条缝（counts 三态不写零 / focusRing unknown 自曝 / 自检另有 N 项 / 保存动作 journal）。
- **O10**：计划写「sullydesk 工单三态」，实测是 SullyOS 治理案头（导出凭据审计），无工单。
  三态落在 `auditExport` 的 level 三档（后两档含密钥处置相反，分开说）。
- **O11**：计划写「`ledger` 365 行」，实测 `ledger` = **世界账本**（`projectLedger` 产物，无金额字段，`LedgerView` 七态齐全，无对象）；
  **真收支账本在 `apps/accounting/`**。真缝只剩「明细按日分组 + 明细累加 = 顶部三数」。
- **O12**：`TarotView` 早有翻牌与历史；真缝是牌阵 x/y 坐标被 `repeat(3,1fr)` 摊平（凯尔特十字「现状/阻碍」同位叠放语义丢失）
  + 历史回看不回显当时牌面与正逆位。
- **O13**：计划当「游戏化词汇等级」，实测是**词法检索兜底**（tokenize→lexicalScore→selectEntries），真缝是 `query()` 把带分数的 rows 直接丢了；
  另抓到 `LS_TOKEN_MIN` 把单字切成 0 词 → 显示「没有这条」而真相是「查不了」。
- **O14**：内核有完整占位模型（sizeOf/areaFree/canFit…）但格子从没被画过，机器码 `no_room_page_1` 直接上屏。
- **O15**：计划写「键位预览」，实测这 App 无任何键位数据（全篇口癖联想 predictCandidates/checkDraft/kbPromptBlock）；
  硬编假键盘才是骗人，改做三条真缝（`empty_query` 码名错义 / 存储读不出冒充「空档没试」/ 只出一条看不到为何不中）。

## O16 · 微信拆页
**缺什么**：`wechat` 42581 行、396 处交互挤在一处，任何改动都可能碰坏别处。
**做什么**：1. 按玩家旅程拆成会话 / 联系人 / 朋友圈 / 设置四页，各自独立文件；2. 共享一套会话与消息数据口，不各读一份；3. 拆分前后逐页对拍：同样的操作序列产生同样的存档字节。
**验收口径**：拆分后单文件行数均低于 12000；四页各跑一遍基本操作序列，存档字节与拆分前一致。
### O16 交付（第一批，2026-12-08）—— 设置页立为第四页 · 统一数据口 · 逐页字节/存档对拍地基
**做了什么**（对得上原「做什么」的前两条 + 第三条的地基；第三条的 chat-view 拆骨是**剩余批次**）：
1. **四页各自独立文件**：会话=`chat-view.js`(ChatView) / 联系人=`contacts-view.js`(ContactsView) / 朋友圈=`moments-view.js`(MomentsView) 本就在；本轮补第四页 **设置=`apps/wechat/settings-view.js`** —— 把 `showSettings()` 里「setup 常量 + 整页 HTML 模板」（原 `wechat-app.js` L7150–L7679，530 行）**整段搬出**，唯一改动 `this.`→`app.`（传入的就是 WechatApp 实例，app===this），逻辑一字未改；事件绑定仍留 `showSettings()`。`wechat-app.js` **8,801 → 8,273 行**（−528）。
2. **共享数据口**：全仓 `new WechatData` 只有 **1 处**（`wechat-app.js:73`），三 View + `settings-view` 全部经 `app.wechatData` 读数，不各持一份（判据 B 组钉住）。
3. **逐页对拍地基**：`tests/_wechat_page_probe.mjs` 两件被测物 —— ① 设置页整页 HTML（给桩 app 渲染、sha256 落账）；② **存档字节**（给 WechatData 确定假 storage 跑「加联系人 / 改联系人 / 建会话 / 发两条消息 / 发两条朋友圈 / 删一条 / 改用户资料 / 落盘」四页操作序列，冻钟 + 冻随机，连跑三次同形）。拆分前后等价走两路证据：设置页 HTML 反向 `app.`→`this.` 与 HEAD 原块**逐字节相同**（530 行零 diff，一次性静态对拍）；`wechat-data.js` 相对 HEAD **零改动**，故存档字节必然同上。
**判据**：`tests/r27_o16_wechat_view_boundary.test.mjs` **15/15 绿**（A 四页独立文件 / B 统一数据口 / C 设置页字节 / D 存档字节；负控制：篡改 hash · 注入第二个 `new WechatData` · 抹掉一个导出 · 空基线，逐条必红）。
**诚实偏差 / 剩余批次（别当完成）**：
- 计划验收「单文件行数均低于 12000」**尚未达成**：`chat-view.js` 仍 **18,455 行**。它不是渲染搬迁能一次解决的 —— 要按 R22-O1 / R22-O2 / R25-O1 既有的「整段方法搬进 `chat-*-core.js` + `Object.assign` 混入 + `body_sha256` 逐字节 + 原型补刀」形态**分批**拆到 <12000。本批刻意不动 chat-view 一刀（18k 行巨兽，一批一批来，每批都要快照/原型证据）。 **→ 第二批已拆骨达成：`chat-view.js` 18,455 → 11,192 行（见下「O16 交付（第二批）」）。**
- 这条落在 `tests/audit/wechat_page_boundary.json` 的 `remaining_work`，不是嘴上说说。

### O16 交付（第二批，2026-12-08）—— chat-view 拆骨：媒体/表情 + 互动面板两内核出门，chat-view 11,192 行（<12000 达成）
**做了什么**（承第一批「剩余批次」，兑现计划第 1 条剩余部分与验收「单文件 <12000」）：把 `chat-view.js`（18,455 行）按 R22-O1/O2/R25-O1 既有配方拆成两个新内核 ——
1. **`apps/wechat/chat-media-core.js`（`chatMediaCore`，85 方法，2,362 行，源 `chat-view.js` L4632–L6978）**：媒体/表情/生图/表情包/快捷回复一族（`getTwemojiUrl`…`_readPersistentStickerCache` 前）。
2. **`apps/wechat/chat-panel-core.js`（`chatPanelCore`，73 方法，4,942 行，源 L13519–L18446）**：红包/卡片/群设置/通话/互动面板一族（`handleMoreAction`…文件末尾）。
两内核均为 `export const chatXxxCore = { name(...){...}, … };` 对象字面量（每方法尾 `},`，是对象属性分隔符的**语法形态差异，非改代码**）；`chat-view.js` 顶部 `import { … }`，类体之后 `Object.assign(ChatView.prototype, …)` 混入。**`chat-view.js` 18,455 → 11,192 行（<12000 达成）**；三文件 `node --check` 全通过。可裸搬实测：两内核方法体均**不引用** `chat-view.js` 模块作用域局部名（全仓该模块顶层只有 6 个常量 + `ChatView` 类名），其余自由名全是 import / 全局 / `this.*` / 方法内局部；以原型混入回归，`this` 仍绑定 ChatView 实例。
**验收口径兑现**：
- **「单文件行数均低于 12000」** → `chat-view.js` **11,192**、`chat-media-core.js` 2,362、`chat-panel-core.js` 4,942，均 < 12000；四页 + 五内核无任一超线。
- **等价三层机器可验**：① `body_sha256` **逐字节**（158 个方法逐一 = 拆分前源文件原始行真值，`strip` 尾逗号后；158/158 全等）；② **单份实现**（这 158 个方法在 `chat-view.js` 里 0 次类方法定义）；③ **运行时原型**（真 `import ChatView`，`Object.getOwnPropertyNames(prototype)` 含全部搬走的方法）。
**判据**：`tests/r27_o16_chat_split.test.mjs` **9/9 绿**（S1 逐字节 / S2 单份实现 / S3 运行时原型 / S4 blocklist 不引用 + 行数棘轮；负控制：篡改一条 `body_sha256` · 空基线 · 往 chat-view 塞回方法定义，逐条必红）。台账 `tests/audit/wechat_chat_split.json`（schema `wechat-chat-split@1`，两块各带每方法 `body_sha256`、`module_const_blocklist` 7 项、`view_lines_max` 11,192）。
**同期不得不动的既有件（读取面跟着搬，不是重绑基线）**：
- 闸 `tests/audit/scan_chat_render_split.mjs` 的 R8 **从「三个内核」扩到「五个内核」**：按 R25-O1 加第三内核的规矩，`extraCores` 要求 `chat-media-core` / `chat-panel-core` 各自 **import 在盘 + `Object.assign` 在 `class ChatView` 之后**，并把 assign 计数从 3 改 5 —— **不是只改数字**（只改数字等于给新内核开后门）。扩后该闸 OK：12 键渲染快照零差异、chat-view 行数只降不涨。
- `tests/r22_o3_a11y.test.mjs` 的「微信返回按钮」抽查改为按**聊天页整体**（`chat-view` + 5 内核）读：该返回按钮随互动面板方法落到 `chat-panel-core.js`，断言语义不变（聊天页确有带 `aria-label="返回"` 且紧随 chevron 图标的返回按钮），只是不再写死单文件。
- 四张快照台账按真读数 `--write` 重压：`file_size_ceiling.json`（50 大文件 / 合计 423,987 行）、`a11y_baseline.json`（aria 438 / 纯图标 310 全覆）、`app-refactor-ledger.json`（wechat 25→28 文件、登记两新内核及其杂质面）、`engine-ledger.js`。
**诚实边界（别当「全链路真机验收」）**：
- `body_sha256` 逐字节证的是「**方法体文本一字未变**」——对纯搬迁成立即逻辑等价；它不替代「每个交互点真机点击一遍」。
- 本批**未跑真机交互回归**（chat-view 交互路径多）；存档字节对拍依赖 `wechat-data.js` 相对 HEAD 零改动（第一批已立并绿），本批只证「代码等同 + 行数达标 + 原型接通」，不证「每个弹窗/红包/通话点开行为」。真机点检留作后续在真 Chromium 上补。 **→ 收尾批已补：`_probe-wechat-o16.scen.js` 真 Chromium 13/13（见下「O16 交付（收尾）」）。**

### O16 交付（收尾，2026-12-08）—— 真机交互回归 + 台账校准：把两批悬着的「诚实边界」补齐

两批交付的「诚实边界」都写着「未跑真机交互回归，留真 Chromium 补」。本批补这一刀，并顺手修掉一处**账实不符的弱守卫**。

**做了什么**：
1. **真机交互回归（真 Chromium 131 · 390x844）**：新增 `tests/browser/scenarios/_probe-wechat-o16.scen.js`（`_` 前缀=取证探针，按 `tests/browser/gate.mjs` 的 `listScenes()` 不进静态矩阵门，与 `_probe-ledger` 等同规），单跑 **13/13 全绿**：
   - `wechat-app-open` 打开即渲染；`four-page-tabs` 四页 tab 齐（微信/通讯录/发现/我）；
   - 四页逐个切过去各自根节点真出来：`.wechat-contacts` / `.wechat-discover` / `.wechat-profile` / 会话页（默认 `.wechat-empty`）；
   - `page-settings-renders`：点「我→设置 `#wechat-settings-btn`」→ `#back-from-settings` + `#wechat-settings-change-moments-bg` 俱在、整页 HTML **29,312 字符**真渲染（第一批 `settings-view.js` 在运行时真跑）；`settings-back-ok` 返回正常；
   - `page-moments-renders`：发现→朋友圈入口 `[data-discover="moments"]` → `#moments-post-btn` 在场（`moments-view.js` 页可进）；
   - `core-media-loads-executes` / `core-panel-loads-executes`：两拆分内核**在浏览器里真 import 且执行** —— `chatMediaCore.getTwemojiUrl('😀')` 逐字返回 `…/1f600.svg`、`chatPanelCore.handleMoreAction` 是函数且方法数 **73**（不是只在 node 里被原型查到）；
   - `no-console-error`：全程无未捕获错误。
2. **台账校准（账实不符的弱守卫）**：`tests/audit/wechat_page_boundary.json` 的 `pages.chats.line_count` **停在第二批前的旧值 18,455**、`remaining_work` 仍写「未完成」—— 而实际早已 11,192。原判据只做 `chat <= line_count`（宽松上界），等于**允许 chat-view 悄悄涨回 7k 不报警**，守卫形同虚设。修正：`line_count` 校准为真读数 **11,192**、`remaining_work` 清空并留 `resolved` 说明；新增判据 **A3b** 把守卫收紧成「行数=台账真读数 + <12000 + 与 `wechat_chat_split.json.view_lines_max` 同源 + `remaining_work` 必空」，并配负控制（旧值 18,455 ≠ 真读数 11,192 必判红）。

**判据**：`tests/r27_o16_wechat_view_boundary.test.mjs` **15 → 17/17 绿**（新增 A3b + 其负控制）。真机探针 13/13 单跑绿（取证读数，非静态矩阵门成员）。

**诚实边界**：探针覆盖「四页能打开 + 关键页真渲染 + 两内核真加载执行 + 无未捕获错误」；它**不替代**「逐个红包/通话/生图弹窗的状态机全路径点检」，但把两批一直悬着的「真机交互回归」这条从「未做」变成「有可复跑的真读数」。


## O17 · 设置拆页
**缺什么**：`settings` 15356 行、332 处交互，找一项设置要翻很久。
**做什么**：1. 按对象拆成外观 / 通知 / 隐私 / 存储 / 关于五页；2. 每页顶部给本页搜索框，搜不到给「本页没有，去 XX 页」的指路；3. 设置项总数与拆分前逐项对账。
**验收口径**：拆分后设置项总数不变；在「通知」页搜一个属于「隐私」的项，出现指路文案而不是空结果。

### O17 交付（2026-12-07）—— 设置页立 View 边界：12 段 render*Section 出门，主文件 12,863 → 11,334 行

**做了什么**（逐项对得上原「做什么」三条）：
1. **按对象拆页**：12 段 `render*Section()` 的**整函数体**搬到 `apps/settings/settings-views/`
   （6 个页文件 + 1 个共享层，按函数名归属，不按代码行数切）——
   `appearance.js` 171 行（桌面/图标/应用名/时间格式/无障碍）·`notification.js` 96（通知分级/快捷键）·
   `privacy.js` 203（记忆权限/标签过滤）·`storage.js` 109（回收站）·`about.js` 102（大厅互联）·
   `image-generation.js` 1,047（图像生成，原 1,041 行一整节，独立成页）·`shared.js` 31（5 个跨页共用小件）。
   主文件的同名方法只留**一行委派**（`return renderX(this)`），签名、调用点、返回串全不变。
2. **每页搜索框 + 跨页指路**：**不另造**。全仓已有全局搜索 `#r22-settings-filter`
   （R22-O2）+ IA 面板（R25-O5）：`tests/r25_o5_settings_ia.test.mjs` 的 `O5-4` 断言
   「跨组命中带真 tab、无命中如实 `noMatch`」，`tests/settings-filter-ui.test.mjs` 三条守
   「状态 / 清空 / Esc 恢复 / 不绕过唯一过滤器」。再给每页造一个搜索框 = 同一事实两份实现
   （本仓反复反的形态），故按既有件为准。
3. **设置项逐项对账**：不是数条目，是**逐字节**。12 个分区各用真形态夹具（52 个真键）渲染，
   与拆分前基线 `tests/audit/settings_sections_baseline.json` **12/12 逐字节相同**（最大一件
   `image.generation` 83,100 字符）—— 控件、属性、文案、转义一处没动，比「条数不变」更严。

2026-12-09 基线复核：用 2b97abc 和同一夹具回放，统一 checkout 路径后可复现旧台账 12/12。新输出只含七个分区的字号提升、两个图标网格的注释修正，另三个分区不变。探针仅在这两个网格固定本地 CSS 图标 URL 的目录前缀，文件名、外部 URL 和自定义图标仍参与比较。直接重采原始字节会让不同安装路径各自需要一份基线。具体理由随快照保存。

**验收口径兑现**：
- 「设置项总数不变」→ 由逐字节相同涵盖（HTML 一字不差，条目不可能变）；
- 「在通知页搜一个属于隐私的项，出现指路而不是空结果」→ `O5-4` 跨组命中带真 tab 即此；
  本轮未改动该链路，判据仍绿。

**诚实偏差（写清，免得下一轮当缺口重提）**：
- 计划原文写「拆成外观/通知/隐私/存储/关于**五页**」。实测**玩家可见的「页」不是这五个**：
  设置的真实一级面是目录的 6 个分类（通用 / 记忆与联动 / 模型与 API / 语音与朗读 / 图像生成 / 大厅，
  `apps/settings/settings-directory.js` 第 1~4 行）。那五个名字是「通用」页**内部**的卡片组。
  故本轮按「这些函数属于哪个主题」拆成 6 个页文件（其中 `image-generation` 恰好就是一个真实分类）。
  行数上限门禁按真实页粒度设：主文件 ≤ 12,000 行。
- 判据的「零假绿」靠 C 组三件事：① 夹具扰动 12/12 分区必须跟着变（第一版夹具键名是编的，
  实测 12 个分区里 10 个不响应 —— 那就是空转的对拍）；② 清空 storage 必须与有值形态不同形；
  ③ 比较器自检（篡改台账一条读数必须报不一致）。

**同期不得不动的既有件（都是「读取面跟着搬」，不是重绑基线）**：
- 新增 `tests/_settings_page_source.mjs`：「设置页的源码」= 主文件 + `settings-views/*.js` 的并集口径。
  6 个既有判据改为读它（`settings-theme-isolation` / `r25_x6` X6-13 / `r25_x4` X4-12 /
  `system-v4104` D1·E4 / `system-v4108` C1·C2 / `system-v4151` D3），
  否则它们对着「只剩委派的主文件」断言 —— 恒红，或更糟：等控件被删后仍因别处残留而恒绿。
- `tools/gen_engine_ledger.mjs` 口径补一条：`*-views/*.js` 也算**面层**（旧口径「子目录 = 内核」
  会把 1,800 行拼 HTML 的展示代码记进内核，把「内核为什么这么厚」算高）。settings 面层
  9 文件 / 13,272 行，内核 9 文件 / 2,549 行不变。
- 三张快照台账按真读数重压（`--write`）：`file_size_ceiling.json`（settings-app 12,806 → 11,334）、
  `app-refactor-ledger.json`（settings 目录递归口径 18 文件）、`engine-ledger.js`。
- `system-v4199b` 第 15 条口径澄清：台账生成器是**递归**数的，判据此前只数目录根，一有子目录
  就分叉（实测 11 vs 18）；改为同口径递归，并写明「否则视图层那 1,800 行在台账里等于不存在」。

## O18 · 万行无面两件
**缺什么**：`asset` **9402 行只有 7 处交互**、`memory` **9966 行只有 30 处** —— 代码量是别人的几十倍，玩家面却比 300 行的小 App 还薄。
**做什么**：1. 各给一页只读总览：`asset` 列资源清单（名称 / 类型 / 大小 / 被谁用），`memory` 列记忆条数与最近写入；2. 每页给一条「为什么这么多代码却没有界面」的如实说明（哪部分是判定内核、哪部分是数据）；3. 两项各挑一个最该给玩家的操作（`asset` 释放无用资源、`memory` 删一条）做成真入口。
**验收口径**：`asset` 释放后资源总数下降且释放条数与清单减少条数一致；`memory` 删一条后总数 -1 且该条不再被检索到。

### O18 交付（2026-12-08）—— 引擎账目页 + memory 删一条：把「为什么这么多行代码却没有界面」做成机器算的活账

**做了什么**（逐项对得上原「做什么」三条）：

1. **各给一页只读总览**（`822b674`）：新增 `tools/gen_engine_ledger.mjs` 把每个 App 劈成
   **面层（face）/ 内核（kernel）** 两摞并**逐文件数行数**、点名「未被面层 import 的内核模块」；
   生成物 `config/engine-ledger.js`（`ENGINE_LEDGER`）+ 折参 `config/engine-ledger-face.js`
   的 `engineLedgerFace` / `engineLedgerTotals`（三态：有账 / 无账 / 生成物漂移）。
   面层据此在 **asset 页**（`asset-view.js` 的 `_engineCard`）与 **memory 页**
   （`memory-view.js` 的账目页签）各挂一张只读总览卡。
2. **每页一条「这么多行为什么是内核」的如实说明**：不是写文案，是**算**出来的——
   `engine-ledger` 当场把这句拆成可核对的数：`asset` 面 **646** / 内核 **8,784**（内核占 **93.1%**）；
   `memory` 面 **3,905** / 内核 **6,136**（内核占 **61.1%**）。真相不是「没界面」，而是
   「**内核本来就不长界面**」——它们算的是资产结算 / 记忆衰减 / 换代 / 召回，本就与像素无关。
   每个 App 还列出「**内核里存在、但面层一个 import 都没用**」的模块清单（asset 有 7 件，如
   `engine/asset-project.js` / `asset-terms.js` / `extract-core.js`），把「哪部分是真没接上面」指出来。
3. **两项各挑一个最该给玩家的操作做成真入口**：
   - **memory 删一条**（本批真做）：`MemoryCore.deleteEntry(memoryId)` + 视图「最近沉淀」每行一个
     `🗑` 按钮（`.mem-del-btn`，span 而非 `<button>`，照 `mem-pin-btn` 先例不触发图标按钮 a11y 门）。
     实现关键：删单条**必须连记忆池里同正文的副本一起摘并重建感官索引** —— 否则 `recall()` 的池触发
     仍能把删掉的条目捞回来，「不再被检索」就是空话（池条目无 longTerm id，只能按 content 认定同一件事）。
   - **asset 释放无用资源**：**改判不成立**（详见下「诚实偏差」）。

**验收口径兑现**：
- **「memory 删一条后总数 -1 且该条不再被检索到」** → `tests/r27_o18_memory_delete.test.mjs` **31 条全绿**：
  删后 `getStats().longTerm` 2→1、`recall()` / `pool.trigger()` 均不再命中该正文、池副本一并摘、
  `_save(true)` 落盘后换新实例重载仍 -1；**负控制**（只删 longTerm 不摘池副本 ⇒ `recall()` 仍命中）
  证明「摘池副本」这一步才是「检索不到」的关键；`not-found` / `no-id` 如实返 `ok:false` 不假装删掉。
- **「asset 释放后资源总数下降」** → 前提被推翻，不再按此验收（见改判）。改以「**如实说明内核占比 + 点出未接面上的内核模块**」兑现计划精神，由 `tests/config-engine-ledger.test.mjs` **9 条**（含 `--check` 漂移即红）+ 真 Chromium `_probe-ledger` **10/10** 守。

**诚实偏差（写清，免得下一轮当缺口重提）**：
- 计划把 asset 的那个动作写成「**释放无用资源**」。实测 `apps/asset/` 是**理财/资产 App**
  （`asset-market` / `asset-project` / `asset-settlement` / `asset-terms` / `asset-store`），
  `asset-view.js` 253 行 7 交互、六张卡（reason/onboard/actors/entry/settle/settings/engine）。
  在理财语义下「释放无用资源」**不成立**——没有「资源池满要释放」这种东西，硬造一个只会是假按钮。
  故本项**只交付「如实说明 + 引擎账目卡」这一半**，操作入口以 memory 删一条代表「真操作」。
  这一条按「一个事实一个主人」如实记改判，不用一个假入口凑齐「两项各一个」。
- 计划「缺什么」写 asset 9402 行 / memory 9966 行。实测（含本批）：asset 面+内核 **9,430** 行、
  memory **10,041** 行；交互数 7 / 30 属实但**面在**（`AssetView` / `MemoryView`+`GraphView`），
  真问题是「面薄 + 内核占比高」，已在卡上如实标出。

**同期不得不动的既有件（都是「读取面跟着真功能走」，不是重绑基线）**：
- `file_size_ceiling.json` 按真读数 `--write`：`memory-view.js` 1,773 → **1,781**（+8，删按钮与委托）、
  全仓合计 423,987 → **424,039**（含 `memory-data.js` 新增 `deleteEntry` ~44 行）。这是 O18 要求的真功能，
  属台账 note 里「真需要长就在提交里改这里」的签字，**不是悄悄长回去**。
- `app-refactor-ledger.json` / `engine-ledger.js` 同步 `--write`：memory 层 face 3,897 → **3,905**、
  kernel 6,092 → **6,136**（`config-engine-ledger.test.mjs` 9/9 复核 `--check` 一致）。

## R27 总账（2026-12-07 实测盘点 · 这就是「18 项」的真实分布）

口径先说清：**O 系列只有 18 项**（O1~O18），58 项不存在；用户印象中的「72 项」应是把 O 系列 + X 系列 + lonsha L27 三张表加在一起。
本表只盘 O 系列，X 与 L27 的单子在本仓 `.agents/notes/` 与 lonsha 仓，另行盘点。

### 一、已交付（O2~O7 共 6 项，逐项有判据 + 真 Chromium 读数 + 提交；O8~O15 见下「O8~O15 交付」、O16~O18 见各自交付段）

| 项 | 交付物 | 判据 | 真机读数 | 提交 |
|---|---|---|---|---|
| O2 调查 | `apps/archive/case-face.js` + `archive` 第 6 页签「案卷」 | `tests/apps-archive-case-face.test.mjs`（9 条） | `_probe-case` 7/7 | `ba92c17` |
| O3 音频 | `apps/album/voice-forensics-face.js` + 声音页末段 | `tests/apps-album-voice-forensics.test.mjs`（8 条） | `_probe-voice` 7/7 | `0385511` |
| O4 暗网 | `apps/shop/bazaar-face.js` + 商城第 5 张脸「暗市」 | `tests/apps-shop-bazaar-face.test.mjs`（9 条） | `_probe-bazaar` 8/8 | `b508eae` |
| O5 网络 | `apps/diagnose/device-faces.js` 的 `networkFace` + 诊断页「网络」卡 | `tests/apps-diagnose-device-faces.test.mjs`（8 条） | `_probe-diagnose` 5/5 | `32c193f` |
| O6 安全 | `apps/settings/security-face.js` + 设置「安全与隐私」卡 | `tests/apps-settings-security-face.test.mjs`（9 条） | `_probe-security` 7/7 | `7e881e6` |
| O7 硬件 | 同一支 `device-faces.js` 的 `hardwareFace` + 诊断页「硬件」卡 | 同上 | 同上 | `32c193f` |

### 二、前提被推翻（不是「没做」，是「不许照原样做」）

| 项 | 原文 | 实测 | 处置 |
|---|---|---|---|
| O1 相册 | 「`album` 自己没有照片面」 | **完全错**：`album-view.js` 有 `album-grid` + `renderTile` + 图库/相簿/搜索三格 + 井字月分组 + 预览 + 时间角标（R21-X4），是完整的照片 App | **O1 结案：无对象**。要补的只剩「空态/错误态」细活，不立项 |
| O3 音频 | 「`audio` 交互 0，玩家不知道有」 | 半错：`album-voice-view.js`（269 行，R13-O3）早就有音频页；真缝是 `apps/audio/` 7 件 404 行无面 | 已改为「接进那个音频页」并交付 |
| O8~O15 | 「只有 1 处交互」 | `inter` 1~9 属实 **但每个都有 `*View`**（`CaphealthView` / `AccessdeskView` / `SullydeskView` / `LedgerView` / `TarotView` / `LexiscoreView` / `FreehomeView` / `KeyboardView`），`render*` 3~9 处 | 改判为「界面在、交互薄」：要做的是**真数据接线 + 空态/错误态 + 每项一个关键操作**，不是「装页面」 |
| O16 微信 | 「42581 行挤一处」 | **属实**：`apps/wechat/` 106 文件 42581 行 / 395 处交互 / 275 处 render / 已有 `ChatView`、`ContactsView`、`MomentsView` 三个 View | 真拆：四页边界已在（会话/联系人/朋友圈/设置），缺的是**共享数据口 + 逐页对拍** |
| O17 设置 | 「15356 行 332 处交互」 | **属实且更差**：`apps/settings/` 14 文件 **15584 行 / 329 处交互 / 0 个 View 类** —— 全仓唯一「万行且无 View」的真案例 | 真拆：先立 View 边界，再谈五页 |
| O18 两件 | 「万行无面」 | 半错：`asset` 有 `AssetView`（9402 行 / 7 交互）、`memory` 有 `MemoryView` + `GraphView`（9966 行 / 30 交互）。**面在，但 7 处交互撑不起 9402 行** | 改判为「面薄 + 内核占比高」：要的是**如实说明哪部分是判定内核**，并各给一个真操作 |

### 三、收口状态（原「待做」，2026-12-08 复核：O8~O18 已全部交付）

> 本节原为 2026-12-07 执行前的「待做」快照。截至 2026-12-08，**O8~O18 全部交付并推送，无剩余待做**。

1. ~~**O18**（最省）~~ → **已交付**（见上「O18 交付」）：引擎账目页把「面 vs 内核」行数算成活账并点名未接面上的内核模块；`memory` 删一条做成真入口（`deleteEntry` 连池副本一起摘）；`asset`「释放」改判不成立。判据 `r27_o18_memory_delete` 31 条 + `config-engine-ledger` 9 条全绿。
2. ~~**O8~O15**（八项同构）~~ → **已交付**（见上「O8~O15 交付」）：八项接线切片逐项落地，判据合计 **92 条** + 八支真 Chromium 探针 **106 条读数**全绿。
3. ~~**O17**（最重）~~ → **已交付**（见上「O17 交付」）：12 段 render*Section 出门，主文件 12,863 → 11,334 行，12 分区逐字节相同。
4. ~~**O16**（次重）~~ → **已交付**（见上「O16 交付」三批）：四页立齐 + 统一数据口 + 真机交互回归 13/13。

### 四、本轮的纪律沉淀（下一轮直接照用）

- **任何「某 App 没有页面」的断言，必须先贴 `inter / render* / *View 类名` 三个数**，否则不许立项（本轮 O1、O3、O8~O15 全部栽在这一条上）。
- **面模块三件套**：`*Face()` 纯函数（只折参 + 排行）→ 视图只转义输出 → 判据必须含「三态不同形」与一条负控制。
- **状态来源必须写在页上**（`data-*-source`）：宿主挂了真状态就用它，没挂就用内核 `createInitial*`，**并且说出来**。
- **不可逆的东西不许做成开关**（恐慌擦除是状态位）；**只读面不许调写日志的内核函数**（`auditIncomingAudio`）。

## Acceptance criteria
每项条目的「**验收口径**」即本标准；本计划共 18 条，逐条写明判据与「没做到时怎么被抓」。本节标题按规范补记，验收口径原文未改。

## Risks
本计划的主要风险：① 条目按印象立项而非按实测 —— 本仓已多次因「凭印象写的缺什么」而重复造或造错对象（见 R27-X 执行前勘误）；② 判据写成愿望 —— 只验「代码在」而验不了「在什么输入下成立」；③ 计划期读数随实施漂移，收口时不重算就会拿旧数当证据。缓解：每项交付时重算读数，判据须带负控制，不达标不记为完成。

## Alternatives considered

> **补记说明（2026-12-13）**：本节不是立项当时的原始讨论记录——原文未留下备选方案的比较。以下两条是该计划所走路线最自然的两个对手方案，以及当时材料中能支撑的否定理由；按笔记规范补记，供后人复核。

- **直接按立项原文的「缺什么」开工**：原文凭印象写，实测后大面积失真（部分所述的东西其实已存在，或目标 App 根本不是它说的那个）。否掉，先出执行前勘误再落地。
- **把这一期改成「先扩 App 数量」而非先补既有面的缺口**：App 数量是最容易看见的进度指标，但本仓已反复实证「零件造了没人摸」（多个 App 交互绑定数为 0）。否掉，改为按实测缺口立项。
- **把验收压成「代码在不在」的静态正则**：实现成本最低，但证不了「在什么输入下成立」，本仓已有「判据在、但永远不成立」的先例。否掉，要求每条判据带正反两面与负控制。
