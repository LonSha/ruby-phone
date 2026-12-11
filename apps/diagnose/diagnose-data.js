/* ========================================================
 * diagnose-data.js — 诊断中心 · 数据内核 [v2.99.0]
 * --------------------------------------------------------
 * 【本 App 治的欠债】用户计划书里 ruby-phone 的 v2.99 落点写的是
 *   「派生库登记表、源键规则和统一诊断」。前两项落成了
 *   `scripts/source-derivation-audit.mjs`（v2.96 台账）与
 *   `config/source-key-rules.js`（v2.99 新增）；这一份是第三项：
 *   把散在多个 App 里的「归因/健康」读数收敛到**一个可看的出口**。
 *   现状是：桥归因只活在 worldpulse 的卡片里、字段三态只在 7 个内核的 reason 里、
 *   返回栈与源键规则**根本没有界面出口** —— 用户看不见，工程师也不容易看见。
 *
 * 【三条纪律（与 config/world-bridge.js 同规格）】
 *   ① 只读：只调各真源的**读出口**（bridgeReport / backGuardReport / auditSourceKeys），
 *      绝不写任何状态；
 *   ② 不抛：每个面单独 try/catch，一个面坏不拖垮其余；
 *   ③ 不猜：拿不到就如实说「拿不到」，并以**归因**区分不同原因。
 *
 * 【刻意不做的事（不是遗漏，是纪律）】
 *   · 不显示构建期门禁（npm run check）的结果：那是「上一次构建的结论」，
 *     不是此刻的运行时事实。把它摆在诊断页上就是**拿旧结论当新事实**。
 *   · 不缓存读数：每次 render 现取（本仓治理过多轮的陈旧读数形态）。
 * ======================================================== */
'use strict';

import {
    bridgeReport,
    worldBridgeAvailability,
    readPushProbe,
    readPushField,
    faceFieldState,
    evidenceFaceOf,
    evidenceFaceLine,
    readProjectionFreshness,
    projectionFreshnessText
} from '../../config/world-bridge.js';
import { backGuardReport } from '../../config/back-guard.js';
/* [R28-EO18] 快捷动作：目录 / 归一 / 存盘三态都在 config/quick-actions-face.js，
 *   范式里那十四个 quickActions 名字也在这里被归一（它们此前从没被执行过）。 */
import { ACTION_CATALOG, ACTION_KINDS, loadActions, normalizeActionSet } from '../../config/quick-actions-face.js';
import { DEFAULT_PARADIGMS } from '../../config/usage-paradigm.js';
/* [R28-EO17] 无障碍契约：量测口在 phone/，判定在 config/（本文件只把两边接起来）。 */
import { probeA11yPage } from '../../phone/a11y-contract-probe.js';
import { contractOf } from '../../config/a11y-contract-face.js';
/* [R27-O5/O7] 硬件面 / 网络面：引擎（apps/hardware/hardware-core.js）的唯一可见出口。
 *   为什么挂在诊断内核而不是新开 App：这两个目录**不是注册 App**（APPS 里没有它们），
 *   玩家面要落在已注册的 App 上 —— 诊断中心是现成的落点，且它本来就是「一切读数面的出口」。 */
import { collectDeviceFaces, envFromWindow } from './device-faces.js';
/* [R24-O5 边界] 媒体缓存读数面：内核与挂载钩子都在 config/，本文件只把它读成一张卡。
 *   为什么必须在这里露一面：计划书 O5 第 4 条要求「读数暴露到洞察 App 的一个分页」——
 *   内核有 stats() 而没人读，就是本仓反复出现的「登记面不算交付」。 */
import { mediaCacheFace, mediaCacheFaceText, mediaCacheRows } from '../../config/media-cache-hooks.js';
/* [v4.192.0] 归因文案与存档健康行：纯函数内核（本文件只再导出，实现不再留在这里）。 */
import {
    fieldReasonText, bridgeReasonText, projAbsentText,
    sourceStateText, schemaStateText, storageFaceLine
} from './diagnose-reason-core.js';
import { logGateFace, logGateFaceText, logGateRows } from '../../config/log-gate.js';
/* [P3-17] 电池与性能面板：装配层在 config 侧（电量口径仍归 batteryFaceOf，性能仍归 perf-sampler）。 */
import { batteryPerfPanel, batteryPerfLine } from '../../config/battery-perf-panel.js';
/* [P3-18] 外壳验收表：八张脸现算（判据仍在 config/shell-acceptance.js，这里只转发）。 */
import { shellAcceptanceTable, shellAcceptanceLine } from '../../config/shell-acceptance.js';
import { matrixRows as migrationMatrixRows, planMigration as migrationPlanOf, migrationCountsText, migrationFaceText } from '../../config/migration-matrix.js';
import { BOOT_PHASES, createBootGuard, probeCapabilities, bootFallbackFaceText } from '../../config/boot-fallback.js';
/* [v3.58.0 · 计划 O4] 会话世代栅栏的**被挡回信账本**（唯一真源 `config/session-gate.js`）。
 *   计划验收要求「旧响应有可读拒绝原因」—— 那条要求正落在这里：
 *   栅栏在写回口挡下旧会话回信时只 `console.warn`（不抛、不弹窗，见该模块文件头），
 *   若没有这一面，用户与工程师都**看不到**它挡过谁 —— 「安静地知道」需要有人读账本。 */
import { sessionDropLog } from '../../config/session-gate.js';
import { validateSourceKey, auditSourceKeys, sourceKeyRulebook } from '../../config/source-key-rules.js';
/* [v3.0.0] 上游投影契约（L-F5 的消费侧）：把记忆插件 v3.212.0 新外供的投影 envelope
 *   读成手机端可看的面。接在这里的理由：本仓一切「上游读数」的可见出口就是诊断中心，
 *   而投影此前**全库零消费**——出口做出来了，下游没人读，等于白做（本仓六次欠债的同形）。 */
import { readProjection, projectionValue, projectionLine } from '../../config/projection-contract.js';
/* [v3.0.2] R2-C 上游注入读数的消费侧单一真源（Gate R2-A/R2-B 的外供面）。
 *   接在这里的理由与本仓一切「上游读数」的可见出口相同：投影接诊断、探针自述接诊断，
 *   注入面同族 —— 而它此前**全库零消费**（上游 v3.215.0 做出来，下游没人读）。 */
import { readInjection, injectionLine, injectionVerdictText, outcomeText, blockLine, injectionPriorityLine } from '../../config/injection-contract.js';
/* ★ 真浏览器逐开 82 入口实测抓到的真缺陷：本文件对外**只有 default 导出对象**里带着
 *   injectionLine / injectionVerdictText / blockLine，没有具名导出；而 diagnose-view.js 写的是
 *   `import { ... blockLine } from './diagnose-data.js'` ⇒ **模块整体加载失败**（SyntaxError:
 *   does not provide an export named 'blockLine'），连带 diagnose 入口点开后永远是空白（外壳不崩、日志一行错）。
 *   修法：把它们原样转出（不新造第二份实现）—— 与 default 对象共用同一个来源。 */
export { injectionLine, injectionVerdictText, blockLine };
/* [v4.88.0 · 第七批缝入] 导出脱敏（config/secret-redaction.js）。
 *   接在诊断中心：这里是本仓**一切可粘贴出去的东西**的出口，配了密钥的 profile
 *   正是从这里被人复制进 issue。修前全库零脱敏 —— 导出即明文。 */
import { redact, redactSummaryLine } from '../../config/secret-redaction.js';

/* [v3.10.0 · G-3] 知情网络的消费侧真源（上游 worldProg.knowledge 的「谁不知道」面）。
 *   接在诊断中心的理由与投影面/注入面/证据面**同一族**：本仓一切「上游读数」的
 *   可见出口就是这里。修前实测：`worldProg.knowledge` 只有 plotline 的列表出口在读，
 *   而「这条事实谁不知道」**全库零消费** —— 于是用户永远看不到「为什么某个角色
 *   表现得像是知道了一件他本不该知道的事」。 */
import { knowledgeLine } from '../../config/knowledge-contract.js';
/* [v3.10.0 · G-3] 面级三态的**唯一入口**走剧情线内核的 `knowledgeBoundary()` —— 那里
 *   已经把 `faceFieldState` 与知识面拼好了；诊断侧不再自己拼一次（否则「同一口径两份实现」
 *   会在某一天分叉，而分叉是无声的）。本文件只消费它的输出。 */
import { knowledgeBoundary } from '../plotline/plotline-data.js';
/* [v3.10.0 · G-4] 跨 App 时间编排：把三处「时间」收成**单一当前剧情时刻读数面**。
 *   修前：世界钟（WorldAxis）、插件剧情日期（lonsha `clock` 面）、手机日历三者各说各的，
 *   没有任何出口回答「现在到底是哪一天」，更不会告诉用户「它们互相矛盾」。
 *   本模块只归一与陈述（两源/三源对比 + 确定性 primary 规则），不选边、不猜。 */
import { storyClock, storyClockLine, storyClockProbe } from '../../config/story-clock.js';
/* [v3.11.0 · F-1 替代轴] 回滚影响的**只算不执行**预览面（消费侧）。
 *   接在诊断中心的理由与投影面 / 注入面 / 证据面 / 知识面 / 剧情时刻面**同一族**：
 *   本仓一切「按楼层作废会连带丢掉什么」的读数，可见出口就是这里。
 *   修前实测：v3.9.0 的 F-1 取证判定 not_now，但同轮留下了一条有读数支持的替代轴
 *   （下游 41 个回滚点已有确定的按楼层作废语义，缺的是**读前即知**）。
 *   本模块只**转发**真源文案，不自己算一遍（自己再算一次就是同一口径两份实现）。 */
import {
    rollbackPreviewFace,
    rollbackPreviewLine,
    rollbackPreviewTable
} from '../../config/rollback-preview.js';
/* [v3.13.0 · 计划 #14] 启动耗时的可观测面（消费侧）。
 *   接在诊断中心的理由与投影面 / 注入面 / 证据面 / 知识面 / 剧情时刻面 / 回滚预览面**同一族**：
 *   本仓一切「读数」的可见出口就是这里。修前实测：启动期只有两句 `console.log` 总数汇总，
 *   78 处动态 import 零时计，**没有任何面向用户的可见面** —— 计划 #14 要的
 *   「追加启动耗时分析工具，识别哪个模块拖慢了启动」里，分析工具这一半根本不存在。
 *   本文件只**转发**真源读数（一行文案的唯一实现在 config/boot-timing.js），
 *   不在视图里重新拼一次（自己再拼一次就是同一口径两份实现）。 */
import { bootTimingLine } from '../../config/boot-timing.js';
/* [v3.20.2] 上游检查点**内容级只读对照**的消费侧（上游 v3.252.0 F7 首阶段的外供面）。
 *   接在诊断中心的理由与投影面 / 注入面 / 证据面 / 知识面 / 剧情时刻面 / 删楼影响预览面**同一族**：
 *   本仓一切「上游读数」的可见出口就是这里。
 *   修前实测：上游 v3.237.0 交付检查点族、v3.252.0 补上 `diffPayloadsDeep` 与引擎侧
 *   `compareBranchCheckpointsDeep` / `checkpointContentDiffLines`，而本仓
 *   `grep -RIn 'compareCheckpoints|diffPayloads|snapshot-checkpoint|LonShaSnapshot' apps config`
 *   **零命中** —— 于是「同键同长度但值不同」（计划二 F7 点名的「余额 100→900、朋友→仇人」）
 *   在手机端**零读数**，用户看到的只有「键一样、字节差不多」。
 *   本文件只**转发**真源读数（五态判定与一句话文案的唯一实现在 checkpoint-content-contract.js），
 *   不在这里重算对照（下游再算一份就是同一口径的第二份实现）。 */
import {
    readLonshaCheckpointFace,
    readCheckpointContentDiff,
    checkpointFaceLine,
    checkpointContentLines
} from '../../config/checkpoint-content-contract.js';
/* [v3.19.0 · 计划一「共同配套」第 2 条] 跨仓功能登记面。
 *   计划原文：「跨仓功能登记拥有者、生产者版本、契约形状、消费者、失效条件和单独安装行为。
 *   缺席、旧版、不产出和空数据分别呈现。」
 *   修前实测：本仓与两个上游之间有十几条面级契约，**没有任何一处登记过它们** ——
 *   归属仓 / 起始版本 / 契约形状 / 本仓消费点 / 失效条件 / 只装一个插件会怎样，
 *   全都要逐个文件读注释（而注释不随对面漂移）。
 *   ★ 取数**复用本文件已有的两份读数**（统一探针的 `probe`/`snapshot` 与桥可观测面 `report`），
 *     不新增任何取数点 —— 本仓治理过多轮的「同一读数的两个来源必然漂移」。
 *     判定组合在 config/crossrepo-registry.js（该模块**零 import**，结构上不可能自持桥名）。 */
import { registryFace, registryLine, CROSSREPO_FEATURES } from '../../config/crossrepo-registry.js';
/* [v3.63.0 · X8 第二切片] 受控恢复交接面（预检 → 执行 → 回读 三段闸门）。
 *   接在诊断中心的理由与「会话世代栅栏」同族：本仓一切「被挡下的回信」的可见出口就是这里。
 *   与 session-gate 面**分列**（两者常被混为一谈，是两个不同的问题）：
 *     会话栅栏说「换会话/清数据之后，旧回信有没有被挡」；
 *     交接栅栏说「**恢复过数据**之后，恢复前飞出的回信有没有被挡」—— 恢复不改会话身份，
 *     故前者对这类回信**完全无感**，必须单列。
 *   ★ 只调真源读出口（本内核不复算判定、不另数一遍条数）。 */
import { precheckLine, handoffLine, handoffGateLine, handoffDropLog } from '../../config/resume-handoff.js';
/* [v3.55.0 · 计划 A2] App 消费面矩阵面（80 件 App × 六条平台级消费面）。
 *   接在诊断中心的理由与投影面 / 注入面 / 知识面 / 跨仓登记面同一族：本仓一切「平台级覆盖读数」的可见出口就是这里。
 *   ★ 本内核只**陈列**矩阵模块的读数，不在这里复算第二份：六个布尔值的真源复算在判据套件里
 *     （声明与事实分开存放，两者不一致时才有判别力）；内核再算一份就变成同源自述、必然恒绿。 */
import { FACE_KEYS, FACE_META, NA, MATRIX, faceCounts } from '../../config/app-consumption-matrix.js';
/* [v4.105.0 · R13-O2] 销毁能力声明面的读数来源。
 *   为什么接在这里：`config/undo-capability.js` 与 `config/destructive-confirm.js` 是本轮新增的
 *   唯一实现，而本仓 dead-export 门的口径是「**测试不算消费** —— 只有测试引用 = 产品端零消费」。
 *   诊断中心是本仓「一切平台级读数的可见出口」，故这两个模块的产品消费点就在这里。
 *   ★ 内核只**陈列**声明与自证结果，不复算分档 —— 事实复算（磁盘上有没有 registerRestorer /
 *     confirmDestroy）是判据套件的事；内核再算一份就是同源自述、必然恒绿。 */
import { undoModeCounts, undoSummaryLine, undoDeclarationOf } from '../../config/undo-capability.js';
import { describeDestroy } from '../../config/destructive-confirm.js';
import { APPS } from '../../config/apps.js';
/* [v4.98.0 · R11-O8 收口] 像素图标覆盖率读数面。
 *   为什么要接在这里（此前只有判据在读它）：R11-O8 把图标从 8/89 补到 89/89 之后，
 *   `unifiedIconCoverage()` 的读数**只被测试消费** —— 也就是说「覆盖率掉了」这件事
 *   只有在跑 `npm test` 时才可见，用户手上的手机看不到。而本仓纪律是
 *   「一切平台级读数的可见出口就是诊断中心」。
 *   ★ 这个面尤其需要的理由：图标缺件的**症状是静默的**（只是那张图不是像素风、
 *     或是一个指向不存在文件的 URL）。它不报错、不崩溃、覆盖率还可能显示 100%
 *     （v4.98.0 首版 `__folder` 就是「在册、URL 非空、文件不存在」的形态），
 *     故必须把 `missing` 与 `unmapped` **分开点名**陈列。 */
import { unifiedIconCoverage } from '../../config/app-icons.js';
/* [v3.66.0 · 拓展计划 X2 第一切片] 跨 App「定位引用」协议面的**运行时可见出口**。
 *   为什么要接在这里：本切片新造了七条靶心（旅行费用 / 总结记忆 / 纪念日条目 / 曲库曲目 /
 *   Pixiv 作品 / Pixiv 插画 / 老福特文章），消费侧散在六个 App 里。协议件自己的登记表
 *   与「同一支笔写出的两条 ref 必须自等」这两件事，此前**只有测试在跑** ——
 *   而本仓的纪律是「一切读数的可见出口就是诊断中心」：表坏了（kind 漂、归属写错、
 *   同一 kind 挂两个 App）应当**在手机上看得见**，而不是只在 CI 里红。
 *   与矩阵卡的分工：矩阵答「哪些 App 接上了哪些平台面」（静态接线面），
 *   本面答「投靶心这套协议**自身**现在还自洽吗」（表自检 + 自等自证）。 */
import { OPEN_REF_KINDS, OPEN_REF_REASONS, openRefSelfCheck, buildOpenRef, normalizeOpenRef, sameRef } from '../../config/open-ref.js';
/* [v4.120.0 · R14-O5] 「就地办」幂等台账协议面：与 openRefFace 同一族 —— 协议件自身现在还自洽吗。
 *   为什么这一面必须有：动作条点下去**会真写数据**，而它的幂等判定藏在纯函数件里
 *   （`config/inline-action-ledger.js`）。表坏了（状态闭集漂 / 判定名重名）时，
 *   行为是「双击偶尔还是写出两条」或「撤销某天忽然指到别人那条上」——
 *   两种都不报错，只在数据里留下一处错。故把它的自检摆到诊断页，与其余协议面同规格。 */
import { iaLedgerSelfCheck, IA_RECORD_STATUS, IA_LEDGER_WHY, IA_LEDGER_KEY, IA_LEDGER_LIMIT } from '../../config/inline-action-ledger.js';
/* [v3.86.0 · 拓展计划 R-X2] 来源链协议面：与 openRefFace 同一族——协议件自身现在还自洽吗。
 *   与靶心协议面的分工（两面常被混为一谈，是两个不同的问题）：
 *     靶心面答「这条结论**能不能落到**那一条上」（单点定位能力）；
 *     本面答「这条结论**是从哪来的、中途经过了谁、上游没了会怎样**」（多点关系与失效传播）。
 *   为什么必须有这一面：全局搜索能找到内容，但用户此前**看不到**一条信息如何从原始记录
 *   流转到通知 / 草稿 / 记忆 / 生成请求 —— 关系只活在代码里，不在界面上。 */
import { provenanceSelfCheck, pgSummaryLine, PG_NODE_KINDS, PG_EDGE_KINDS, PG_STATES, PG_BLOCK_REASONS } from '../../config/provenance-graph.js';
/* [v3.67.0 · 拓展计划 X3] 日程提醒协议面：与 openRefFace 同一族——协议件自身现在还自洽吗。
 *   四源归一结果、账本状态、缺口、投递计划，在此面陈列（不重算，只读缓存）。 */
import { scheduleBridgeSelfCheck, scheduleLedgerSelfCheck, scheduleAdviceLine, SCHEDULE_SOURCES } from '../../config/schedule-bridge.js';
/* [v4.155.0 · R21-X3] 静音叙事桥的协议自检面：诊断只问『桥自身自洽吗』，
 *   不重算业务判定（现场态由通知咽喉在免打扰门处判定并挂 _x3，同源不重取）。 */
import { silenceNarrativeSelfCheck } from '../../config/silence-narrative-bridge.js';
/* [v3.68.0 · 拓展计划 X4] 财务总览协议面：与 scheduleFace 同一族——协议件自身现在还自洽吗。
 *   七源归一结果、结算草稿状态、提交账本状态、缺口，在此面陈列（不重算，只读缓存）。 */
import { financeSourceSelfCheck, financeLedgerSelfCheck, FINANCE_SOURCES, FINANCE_LEDGER_LIMIT } from '../../config/finance-overview.js';
/* [v3.87.0 · 拓展计划 R-X3] 财务提交向导协议面：与 financeFace **分工明确**——
 *   财务总览面答「这台机器上各个来源各有多少钱，各自算准了吗」；
 *   本面答「有哪些『建议』还没变成『已确认』、确认了会不会重复扣款」。 */
import { FC_STATE_KEYS, FC_STATES, fcSummaryLine, financeCommitSelfCheck, FINANCE_COMMIT_LEDGER_KEY } from '../../config/finance-commit.js';
import {
    WF_STATES, WF_STATE_KEYS, WF_LEVEL_KEYS, WF_LEVELS, WF_STEPS_MAX,
    wfLevelLine, wfStateText, workflowSelfCheck
} from '../../config/workflow.js';
/* [v3.69.0 · 拓展计划 X5] 社媒知情边界协议面：与 scheduleFace / financeFace 同一族——协议件自身现在还自洽吗。
 *   可见性判定结果、知情账本状态、通知过滤、缺口，在此面陈列（不重算，只读缓存与自检）。 */
import { knowledgeSelfCheck, KNOWLEDGE_LEDGER_LIMIT } from '../../config/social-knowledge-bridge.js';
/* [v3.70.0 · 拓展计划 X6] 创作素材到发布草稿协议面：与 knowledgeBridgeFace 同一族。
 *   来源登记表 + 草稿账本状态 + 表自检。 */
import { creationSelfCheck, CREATION_LEDGER_LIMIT } from '../../config/creation-pipeline.js';
/* [第三期 R3-O3] 群聊节奏面的唯一消费口(诊断中心同族卡)。 */
import { groupPaceSelfCheck, groupPaceLine, planGroupPace, GROUP_PACE_REASONS, GROUP_PACE_PRIVACY, GROUP_PACE_PRIVACY_REASONS, GROUP_PACE_TIERS, GROUP_PACE_LIMITS } from '../../config/group-pace.js';
/* [第三期 R3-X5] 人物回忆册面的唯一消费口(诊断中心同族卡)。 */
import { relationAlbumSelfCheck, relationAlbumLine, buildRelationAlbum, readRelationHistory, RELATION_ALBUM_STATES, RELATION_ALBUM_REASONS, ALBUM_SCOPES, ALBUM_SCOPE_TEXT, ALBUM_KINDS, ALBUM_LIMITS } from '../../config/relation-album-contract.js';
/* [第三期 R3-O2] 视角卡面的唯一消费口(诊断中心同族卡)。
 *   上游 v3.323.0(M3-X4)交付 perspectiveCard 面后本仓 consumer=none@0,
 *   理由台账逐字写着「手机侧还没有一处能分辨『未知道』与『面不在场』」——
 *   本卡就是那一处:五态分形 + 四格原样透传 + unrecorded 与 unknown 结构上不可混读。 */
import { readPerspectiveFace, knowsFact, perspectiveLine, perspectiveSelfCheck, PERSPECTIVE_STATES, PERSPECTIVE_REASONS, PERSPECTIVE_SLOTS, PERSPECTIVE_LIMITS } from '../../config/perspective-card-contract.js';
/* [第三期 R3-X3] 约会与日程可玩流程面的唯一消费口(诊断中心同族卡)。 */
import { datePlaybookSelfCheck, datePlaybookLine, buildDatePlaybook, PLAY_STEPS, PLAY_STEP_TEXT, PLAY_STATES, PLAY_REASONS, PLAY_LIMITS } from '../../config/date-playbook.js';
import { characterSlotSelfCheck, IMAGE_RECEIPT_LEDGER_LIMIT, normalizeImageReceiptLedger } from '../../config/character-slot-manager.js';
/* [v3.82.0 · B 清单] 写作面八张卡的**唯一消费口**：氛围池（B1）/ 关系七级（B2）/
 *   判定与平行线（B3+B4）/ 状态字段（B5）/ 二级摘要（B6）/ 事实表（B7）/ 人工纠错（B8）。
 *   接在诊断中心的理由与投影面 / 注入面 / 证据面**同一族**：本仓一切「上游读数」
 *   的可见出口就是这里 —— 八份纯函数若没有这一个消费点，就是本仓被点过六次的
 *   「内核建好了、导出挂出来了、产品端零消费」。 */
import { craftFaces, craftLine } from '../../config/craft-cards.js';
import { numOrNull } from '../../config/num-gate.js';
/* [v4.106.0 · R13-O4] 时间双轨面：两个钟的边界与字段级归属（唯一实现在 config/time-source.js）。
 *   诊断中心消费它，是因为「哪个 App 在什么条件下用了墙钟」必须是**可答的问题** ——
 *   把这张表建好却不读，等于又造一个「建好了没人用」的面。 */
import { CLOCKS, FIELD_CLOCKS, FIELD_CLOCK_WHY, fieldClockOf, storyNow, storyNowMs, storySourceLine, wallNow } from '../../config/time-source.js';
/* [v3.88.0 · 拓展计划 R-X4] 跳项目续玩工作台协议面：与 financeCommitFace 同范式——
 *   只读自检 + 三态表 + 宿主缓存读数（选中项 / 清单 / 影响范围 / 在飞旧回信）+ 缺口。
 *   ★ 本面与既有的受控恢复交接面**不是重复**：那张量的是「这一次恢复的预检」，
 *     本面量的是「跳项目续玩这条路通不通」—— 项目 / 卷 / 停点 / 同名异宇宙 / 三级操作。 */
import { resumeWorkbenchSelfCheck, RW_PROJECT_STATES, RW_STATE_LABELS } from '../../config/resume-workbench.js';
/* [v3.90.0 · 拓展计划 R-X6] 创作工作台协议面：与 workflowFace / resumeWorkbenchFace 同范式——
 *   只读自检 + 五类素材状态表 + 四类检查行 + 宿主缓存读数（素材 / 目标 / 发布台账 / 计划）+ 每步 owner。
 *   ★ 本卡修的是**上一版的真实缺口**：v3.70.0 的 creation-pipeline 导出面 11 项里，
 *     产品端只消费了 1 项（normalizeCreationLedger），其余 10 项全仓零调用。 */
import {
    cwSelfCheck, CW_KINDS, CW_CHECK_CODES, CW_STEPS, CW_TARGET_OWNERS,
    cwPlanLine, cwStepLine, cwCheckLine,
} from '../../config/creation-workbench.js';
/* [v3.91.0 · 拓展计划 R-X7] 本地备份与恢复协议面：与 workflowFace / creationWorkbenchFace 同范式——
 *   只读自检 + 范围四维 + 两个分面 + 迁移表 + 键枚举三态 + 台账三态 + 计划计数。
 *   ★ 本卡量的是「把这一整部手机搬走这条路通不通」。 */
import {
    backupSelfCheck, BACKUP_DIMENSIONS, BACKUP_SCOPES, BACKUP_SCOPE_KEYS,
    BACKUP_MIGRATIONS, BACKUP_SCHEMA_VERSION, BACKUP_ENTRY_STATES,
    backupPackLine, backupPlanLine,
} from '../../config/data-backup.js';
/* [v3.92.0 · 拓展计划 R-X8] 宿主与能力健康协议面：与 backupFace / workflowFace 同范式 ——
 *   只读自检 + 六项能力四态行（含替代操作）+ 设备身份读数 + 零写入证据。
 *   ★ 本卡答的问题与上面几张**都不重叠**：那几张各答「某一功能这条路通不通」，
 *     本卡答「这台机器**有没有能力**跑那条路」—— 设备级前提，不是功能级读数。
 *   四态刻意不同形（可用 / 部分可用 / 不可用 / **未验证**）：压平任何两态都会造出
 *   「两种处置相反的处境长得一模一样」，而「没测过」被报成「坏了」正是本卡要防的那一类。 */
import {
    capHealthSelfCheck,
    CAPABILITY_IDS, CAPABILITY_LABELS, CAP_STATE_TEXT as CH_STATE_TEXT,
} from '../../config/capability-health.js';
/* [v3.83.0 · 计划 R-O7] 诊断处置面：把「有读数」翻成「能处置」。
 *   五态互不同形（empty / unknown / absent / failed / partial）+ 每个失败五项必答
 *   + 按域登记的稳定错误码 + 一步到处置入口（复用既有 open-ref 口径）。 */
import { DIAG_STATES, DIAG_DOMAINS, CODE_TABLE, buildDisposal, disposalLine, canJump, codeTableSelfCheck } from '../../config/diagnose-action.js';
/* [R25-X1] 崩溃回执的一行文案走**边界模块自己**的实现：诊断页不另写一套说法，
 *   否则同一次崩溃在两处措辞不同，用户就得分不清是不是两件事。 */
import { crashLine as crashReceiptLine } from '../../config/app-crash-boundary.js';
/* [R25-O9] 诊断包文本也走内核同一实现 —— 页面上的包与用户自己贴的包必须是同一份。 */
import { diagnosticPackText } from '../../config/error-readable.js';
/* [R26-O1] 首屏预算：判定与趋势都走内核，诊断页不自己算阈值。 */
import { judgeBoot, judgeBootSamples, bootTrend, bootBudgetLine } from '../../config/boot-budget.js';
/* [R25-O7] 无障碍三档：对拍面走内核（期望值与读回值的比较口径只允许有一份）。 */
import { a11yTriadFace as a11yTriadFaceOf } from '../../config/a11y-triad.js';
/* [R25-X4] 时间格式面：设置真相 + 五面投影 + 8 格矩阵（全部真算）。 */
import { timeFormatFace as timeFormatFaceOf, judgeTimeFormatApplied } from '../../config/time-format.js';
/* [R25-X6] 通知分级：三档逐档真算 + 时段读数 + 挡下回执。 */
import { notifyTierFace as notifyTierFaceOf, summarizeReceipts } from '../../config/notify-tiers.js';
/* [R25-X5] 布局档位：三档断点单一真源（判档 + 读回对拍 + 人话）。 */
import { layoutFace as layoutFaceOf, judgeLayoutApplied as judgeLayoutAppliedOf, layoutText } from '../../config/layout-breaks.js';
/* [R25-X9] 剧情钟联动：四面的唯一真源 + 读回对拍 + 人话。 */
import { judgeFanout as judgeStoryFanoutOf, fanoutText as storyFanoutTextOf } from '../../config/story-clock-fanout.js';
import { isDndOn as isDndOnState } from '../../config/system-controls.js';


/** [R26-O1] 首屏预算面：从宿主读 boot-timing 现算（不自建实例，不缓存读数）。
 *  趋势读宿主累积的 `_bootBudgetHistory`（宿主每版追加一条；不足三版如实说不足）。 */
export function bootBudgetFace(win) {
    const w = hostWindow(win);
    const host = w && w.VirtualPhone ? w.VirtualPhone : null;
    const inst = host && host.bootTiming ? host.bootTiming : null;
    if (!inst || typeof inst.collect !== 'function') return null;
    try {
        const snap = inst.collect();
        /* [R26-O1] 连跑三次取中位：宿主把多次采样放在 `_bootSamples`（不足三份就按最后一次判，
         *  不做「中位」假装）。单次抖动量不出这台机器真实的启动水平。 */
        const samples = Array.isArray(host._bootSamples) ? host._bootSamples : [];
        const judge = samples.length >= 3 ? judgeBootSamples(samples) : judgeBoot(snap);
        const trend = bootTrend(Array.isArray(host._bootBudgetHistory) ? host._bootBudgetHistory : []);
        return { judge: judge, trend: trend, line: bootBudgetLine(judge, trend) };
    } catch (_e) { return null; }
}

export function bootBudgetFaceText(face) {
    if (!face) return '首屏预算：读不到（宿主未挂 VirtualPhone.bootTiming）—— 这是「没这个读数」，不是「达标」';
    return (typeof face.line === 'string' && face.line) ? face.line : bootBudgetLine(face.judge, face.trend);
}

export function bootBudgetRows(face) {
    const j = (face && face.judge) ? face.judge : null;
    if (!j || !Array.isArray(j.stages)) return [];
    return j.stages.map((s) => ({
        stage: s.stage, budget: s.budget,
        actual: (typeof s.actual === 'number' && Number.isFinite(s.actual)) ? s.actual : null,
        over: (typeof s.actual === 'number' && s.actual > s.budget)
    }));
}

/** [P3-17] 电池与性能面板：**两个真源都从宿主取**（电量走 deviceFace 的 battery 域，
 *  性能走 motion.perf()）。取不到就把原因交给装配层 —— 缺读数要说得出来，
 *  不许在这里补一个 85% 或「0 条」（本仓最贵的错读数形态）。 */
export function batteryPerfFace(win) {
    const w = hostWindow(win);
    const host = w && w.VirtualPhone ? w.VirtualPhone : null;
    let batteryRead = null;
    if (host && typeof host.deviceFace === 'function') {
        try {
            const df = host.deviceFace();
            batteryRead = (df && df.battery) ? df.battery : null;
        } catch (_e) { batteryRead = { ok: false, why: 'read_threw' }; }
    }
    let perf = null;
    if (host && host.motion && typeof host.motion.perf === 'function') {
        try { perf = host.motion.perf(); } catch (_e) { perf = null; }
    }
    return batteryPerfPanel({ battery: batteryRead, perf: perf });
}

export function batteryPerfFaceText(face) {
    if (!face) return '电池与性能：读不到（宿主未挂 deviceFace / motion）—— 这是「没这个读数」，不是「很省电」';
    return batteryPerfLine(face);
}

/** 面板行（视图只渲染，不重算）。 */
export function batteryPerfRows(face) {
    return (face && Array.isArray(face.rows)) ? face.rows : [];
}

/** [P3-18] 外壳验收表：**现算**（每次 render 都重算一遍固定探针，不缓存、不读历史结论）。
 *  为什么放在诊断页：这八张脸是外壳的验收面，读数是「现在达不达标」，
 *  而不是「当初修的时候达标过」—— 只有每次现算才对得起「可复算」三个字。 */
export function shellAcceptanceFace() {
    try {
        const t = shellAcceptanceTable();
        return {
            kind: 'shell-acceptance',
            ok: t.ok === true,
            rows: Array.isArray(t.rows) ? t.rows : [],
            bad: Array.isArray(t.bad) ? t.bad : [],
            line: shellAcceptanceLine(t)
        };
    } catch (_e) {
        /* 现算本身抛了：如实报「测不出」，不拿旧结论顶上。 */
        return { kind: 'shell-acceptance', ok: false, rows: [], bad: ['probe-threw'], line: '外壳验收：现算失败（不是「达标」）' };
    }
}

/** [v3.13.0] 启动耗时面：从宿主读实例读数。
 *  为什么走 `window.VirtualPhone.bootTiming` 而不是自己新建一个实例：
 *  新建的那个只会看见「诊断页打开之后」发生的事 —— 读启动耗时却从页打开时起算，
 *  是一个看起来完美、实际毫无意义的读数（本仓「读数必须来自真源」同族纪律）。
 *  取不到就如实 null：那是「宿主没挂」（旧版插件 / 无宿主），不是「启动很快」。 */
export function bootTimingFace(win) {
    const w = hostWindow(win);
    const host = w && w.VirtualPhone ? w.VirtualPhone : null;
    const inst = host && host.bootTiming ? host.bootTiming : null;
    if (!inst || typeof inst.collect !== 'function') return null;
    try {
        const face = inst.collect();
        return (face && typeof face === 'object') ? face : null;
    } catch (_e) { return null; }
}

/** [R25-X1] 崩溃边界面：同样**从宿主实例读**（不自建实例 —— 自建的那个只会看见
 *  「诊断页打开之后」的崩溃，那不是本节要回答的问题）。
 *  取不到就 null：那是「宿主没挂边界」（旧版插件），不是「零崩溃」—— 两者在文案里
 *  必须不同形（本仓「没这个读数」≠「读数是 0」）。 */
export function crashBoundaryFace(win) {
    const w = hostWindow(win);
    const host = w && w.VirtualPhone ? w.VirtualPhone : null;
    const inst = host && host._crashBoundary ? host._crashBoundary : null;
    if (!inst || typeof inst.state !== 'function') return null;
    try {
        const st = inst.state();
        return (st && typeof st === 'object') ? st : null;
    } catch (_e) { return null; }
}

/** 崩溃边界面的一行文案（三态：没挂 / 零崩溃 / 有崩溃并点名）。 */
export function crashBoundaryFaceText(face) {
    if (!face) {
        return '崩溃边界：读不到（宿主未挂 VirtualPhone._crashBoundary）—— 这是「没这个读数」，**不是**「没崩过」';
    }
    const total = (typeof face.total === 'number' && Number.isFinite(face.total)) ? face.total : 0;
    const apps = Array.isArray(face.apps) ? face.apps : [];
    if (total === 0) {
        return '崩溃边界：本次会话零崩溃（已监 window error + unhandledrejection，重启预算 ' + String(face.maxRestarts) + ' 次）';
    }
    const parts = ['崩溃边界：共 ' + total + ' 次 / 涉及 ' + apps.length + ' 个来源'];
    const degraded = Array.isArray(face.degraded) ? face.degraded : [];
    if (degraded.length) parts.push('★ 转人工：' + degraded.map((x) => (x ? x : '整机级')).join('、'));
    const events = Array.isArray(face.events) ? face.events : [];
    const last = events.length ? events[events.length - 1] : null;
    if (last) {
        try { parts.push('最近：' + crashReceiptLine(last)); } catch (_e) { /* 文案坏了不影响读数 */ }
    }
    return parts.join(' · ');
}

/** [R25-O9] 错误可读面：读宿主记的「最近一次给用户看的人话」。
 *  取不到就 null（旧版插件 / 本会话还没走到用户侧失败）—— 不得说成「没有错误」。 */
export function errorReadableFace(win) {
    const w = hostWindow(win);
    const host = w && w.VirtualPhone ? w.VirtualPhone : null;
    const last = host && host._lastError ? host._lastError : null;
    return (last && typeof last === 'object') ? last : null;
}

/** [R25-O9] 诊断包文本（页面直接渲染成可点选复制的 pre）。
 *  取不到最近错误就 null —— 不生成一份「空包」冒充可用。 */
export function errorReadablePack(win) {
    const face = errorReadableFace(win);
    if (!face) return null;
    try {
        return diagnosticPackText({
            family: face.family, code: face.code, name: face.name, message: face.message,
            module: face.module, version: face.version, at: face.at, recent: face.recent
        });
    } catch (_e) { return null; }
}

export function errorReadableFaceText(face) {
    if (!face) return '错误可读化：本次会话没有记录到用户可见的错误（这不等于「从未出错」—— 只是没走到用户侧）';
    const human = (typeof face.human === 'string' && face.human) ? face.human : '（无人话）';
    const advice = (typeof face.advice === 'string' && face.advice) ? face.advice : '（无建议）';
    const who = (typeof face.module === 'string' && face.module) ? ('「' + face.module + '」') : '';
    return '最近一次' + who + '：' + human + '。建议：' + advice;
}

/** 崩溃边界的行表（诊断页逐 App 展开用；排序与「整机级」标注都在内核里定）。 */
export function crashBoundaryRows(face) {
    if (!face || !Array.isArray(face.apps)) return [];
    return face.apps.map((r) => ({
        appId: r.appId || '',
        label: r.appId ? r.appId : '整机级',
        count: Number(r.count) || 0,
        restarts: Number(r.restarts) || 0,
        lastKind: r.lastKind || '',
        degraded: r.degraded === true
    }));
}

/**
 * 上游快照里**已被本仓消费**的字段清单（每个字段对应一个真实 App 面）。
 * 为什么写在这里而不是从代码扫：这是「展示面」，需要中文名与归属 App；
 * 但它不得与真消费点脱节 —— `tests/system-v299.test.mjs` 逐条核对
 * 清单里的 key 确实在对应文件的 `faceFieldState(...)` / `readPushField(...)`
 * 调用里出现，多一个少一个即红灯。
 */
export const CONSUMED_FIELDS = Object.freeze([
    { key: 'protagonist', face: 'profile', app: '个人档案' },
    { key: 'lifeDetails', face: 'profile', app: '个人档案' },
    { key: 'moneyLedger', face: 'wallet', app: '钱包' },
    /* 【实测修】这里原写 `chars`，而真实消费点（apps/chars/chars-data.js:72）
     *   写的是 `faceFieldState(snap, ['characters'])`——上游契约里的字段名就是 `characters`。
     *   后果：诊断中心会把一个**根本不存在的字段**显示成 absent / 无快照，而真正的
     *   `characters` 反而不在清单里 —— 诊断页自己给出一个错读数，正是本仓最贵形态。
     *   同样漏了 plotline 的 `worldProg`（plotline-data.js:81 的两键调用只登了 outline）。
     *   两处已按真源清单修正；并由 tests/system-v299.test.mjs 的 A组**逐键对账**
     *   （扫描各内核的 faceFieldState 调用，与本清单逐键比对），防下一次漂移。 */
    { key: 'characters', face: 'chars', app: '角色图鉴' },
    { key: 'scene', face: 'place', app: '地点图景' },
    { key: 'outline', face: 'plotline', app: '剧情线' },
    { key: 'worldProg', face: 'plotline', app: '剧情线' },
    { key: 'clock', face: 'clock', app: '时钟' },
    { key: 'worldLedgerRead', face: 'ledger', app: '账本' }
]);

/**
 * 源键现场（与 `scripts/source-derivation-audit.mjs` 台账同源）。
 * `sample` 是**已实例化**的形（不是 `<memoId>` 这类占位符），因为校验器要拿真键跑；
 * `mustContain` 是它在真源码里的字面量锚点 —— 测试用它撑住「清单与真仓库不脱节」。
 */
export const SOURCE_KEY_SITES = Object.freeze([
    { file: 'apps/calendar/calendar-data.js', mustContain: "'calendar:'", sample: 'calendar:m1:work', note: '日历备忘 → 生活事件（尾段是领域类型，固定枚举）' },
    { file: 'apps/wangxiang/wangxiang-app.js', mustContain: '`task:${', sample: 'task:t1:0', note: '万象任务奖励物品（尾段是第几份奖励下标）' },
    { file: 'apps/wangxiang/wangxiang-app.js', mustContain: '`order:${', sample: 'order:o1', note: '万象订单送达物品' }
]);

function safe(fn, fallback) {
    try { return fn(); } catch (_e) { return fallback; }
}

function hostWindow(win) {
    if (win) return win;
    return (typeof window !== 'undefined') ? window : null;
}

/**
 * 一次取齐五个面。每个面单独降级，返回值**结构恒定**（缺字段一律给空形，
 * 消费方不必判 undefined —— 与 index.js getRuntimeStats 的降级契约同规格）。
 *
 * @param {object} [win]
 * @returns {{ bridges, bridgeReport, fields, backStack, sourceKeys, rulebook, at }}
 */
export function collectDiagnose(win, storage) {
    /* [v3.5.1 · F-8] 第二个入参是 storage（PhoneStorage 实例）。
     *   为什么放在诊断内核而不是让视图自己取：本文件头三条纪律的第一条就是
     *   「只读真源出口」—— 诊断中心是**本仓一切读数面的唯一可见出口**，
     *   存储健康面（P-4 的裁定读数）同理。 */
    const w = hostWindow(win);
    const at = Date.now();

    const fallbackReport = {
        worldaxis: { mounted: false, reason: 'report-threw' },
        lonsha: { mounted: false, reason: 'report-threw' },
        clock: { verdict: 'unparsable', days: null },
        consistent: false,
        summary: '桥可观测面读取失败（已降级）',
        anyReadable: false
    };
    const report = safe(() => bridgeReport(w), fallbackReport) || fallbackReport;
    const bridges = safe(() => worldBridgeAvailability(w), {}) || {};

    // ── 上游自述面：字段三态（v2.98 的消费面，这里把它变得可见）──
    const probe = safe(() => readPushProbe(w), {}) || {};
    const snapshot = probe.snapshot || null;
    /* [v3.0.1] 探针自述面收口：`readPushProbe` 的 `sourceState` / `lastError` 自 v2.97.0 起
     *   挂账至今**零消费**（第九道门文件头「本门不说的事」里点名的那一条）。这里把它收成
     *   **结构化的一面**，而不是散着塞进桥面或字段面：
     *     · 不新开读数通路 —— 复用同一份 `probe`（该探针已是取快照的唯一真源）；
     *     · 与 `bridgeReport` 的 `sourceState` 不重复：那份是**账本汇总**（含 enabled/read 等
     *       合成字段），这一面是**裸探针自述**（id/mounted/reason/sourceState/lastError），
     *       用途不同：账本面答「这台桥现在什么样」，本面答「这次读快照时它说了什么」。
     *   取不到一律 null（旧版桥无此字段 ⇒ 如实 null，不伪造）——与下游一贯纪律同源。 */
    const probeSelf = {
        id: (typeof probe.id === 'string') ? probe.id : null,
        mounted: probe.mounted === true,
        reason: String(probe.reason || 'not-mounted'),
        sourceState: (typeof probe.sourceState === 'string') ? probe.sourceState : null,
        lastError: probe.lastError ? String(probe.lastError) : null
    };
    const fields = CONSUMED_FIELDS.map((f) => {
        const r = safe(() => readPushField(snapshot, f.key), { present: false, kind: null, reason: 'no-snapshot' });
        const faceState = safe(() => faceFieldState(snapshot, [f.key]), 'legacy-unknown');
        return {
            key: f.key, face: f.face, app: f.app,
            present: r.present === true, kind: r.kind || null, reason: String(r.reason || ''), faceState: String(faceState)
        };
    });

    // ── 返回栈（v2.99 新增能力，本仓此前无任何界面出口）──
    const backStack = safe(() => backGuardReport(w), {
        mounted: false, armed: false, bound: false, closers: 0, tags: [], dropped: 0, lastClose: null, sentinelTop: false
    }) || { mounted: false, armed: false, bound: false, closers: 0, tags: [], dropped: 0, lastClose: null, sentinelTop: false };

    // ── 源键规则（把 v2.93 的教训变成可看的规则 + 现场自检）──
    const rulebook = safe(() => sourceKeyRulebook(), { knownTypes: [], volatileSegments: [], allowedTail: [] })
        || { knownTypes: [], volatileSegments: [], allowedTail: [] };
    const sourceKeys = SOURCE_KEY_SITES.map((s) => {
        const v = safe(() => validateSourceKey(s.sample), { ok: false, reason: 'validator-threw' });
        return { ...s, ok: v.ok === true, reason: String(v.reason || '') };
    });
    const audit = safe(() => auditSourceKeys(SOURCE_KEY_SITES.map((s) => s.sample)), { total: 0, ok: 0, bad: [], reasons: {} })
        || { total: 0, ok: 0, bad: [], reasons: {} };

    // ── [v3.0.0] 投影契约面（L-F5 消费侧）──
    //   刻意**只经 readProjection**：它内部走 readPushProbe 取快照（形态判定唯一真源），
    //   故这里不再自摸桥全局、也不自判推/拉型（第九道门 J1/J4 的纪律）。
    //   投影的「有值 / 空 / 缺席」三态由上游给，本仓只做**分面展示**：given 显值、
    //   withheld 显原因（绝不把缺席渲染成「这里没人」——那是最贵的错读数形态）。
    const projection = safe(() => readProjection(w), null) || null;
    const projItems = [];
    if (projection && projection.reason === 'ready') {
        for (const id of Object.keys(projection.visibility || {})) {
            const r = safe(() => projectionValue(projection, id), { present: false, value: undefined, reason: 'read-threw' });
            projItems.push({
                id,
                visibility: String(projection.visibility[id] || 'given'),
                present: r.present === true,
                kind: (r.present ? kindOf(r.value) : 'withheld'),
                reason: String(r.reason || '')
            });
        }
        for (const x of (projection.withheld || [])) {
            if (!projItems.some((p) => p.id === x.id)) {
                projItems.push({ id: x.id, visibility: 'withheld', present: false, kind: 'withheld', reason: String(x.reason || '') });
            }
        }
    }

    /* ── [v3.0.2] R2-C：上游**注入读数**面（本轮实际注入，此前零消费）──
     *   为什么接在诊断中心：这里是本仓所有「上游读数」的可见出口。
     *   与「召回自检」的分工（两面常被混为一谈，是两个不同的问题）：
     *     召回自检说「召回了什么」（读 recallAudit，织光机面）；
     *     本面说「**最终送进上下文的是什么**」—— 中间隔着预算裁剪与去重。
     *   四类处境必须分开（没这面 / 没跑过 / 候选空 / 全被裁），故只透传归一后的面，
     *   不在这里再拼结论（结论的唯一真源是 config/injection-contract.js）。 */
    const injection = safe(() => readInjection(w), null) || null;
    const injBlocks = (injection && Array.isArray(injection.blocks)) ? injection.blocks : [];

    /* ── [v3.4.2 · F-5] 快照导出时刻（供「沉默降级」判「久未更新」用）──
     *   为什么要在这里取、而不是让 silence-guard 自己摸桥：诊断中心是**本仓一切上游读数的
     *   唯一取数口**（本文件头三条纪律之一「只读真源出口」）。让告警模块自己去读快照，
     *   就会多出第二个取数点 —— 而「同一口径被抄 N 份」正是 v2.97.0 收敛掉的那条路径。
     *   如实取不到即 null（silence-guard 见到 null 就不判，不猜）。 */
    const snapshotAt = (() => {
        try {
            const exp = snapshot && snapshot.exportedAt;
            const n = Number(exp);
            return Number.isFinite(n) ? n : null;
        } catch (_e) { return null; }
    })();

/* ── F-6 上游口径自述（`observationNotes`）──
     *   上游 v3.232.0 把两条一直只写在注释里的观察项做成了**机器可读自述**
     *   （T17 `shiftFloorRefs` 重复调用会再次平移 / T16 未收结局事件时如实 pending）。
     *   本仓把它如实转述在这里：如实声明的价值在于「读者能看到」——
     *   留在上游注释里，下游用户一辈子看不到。**只转述，不改口径**（上游明确不改，
     *   因为 T17 加重去重需要「记住哪些楼层已平移过」，那份记忆会成为第二个真源）。 */
    const obsNotes = (() => {
        try {
            const s = readPushField(snapshot, 'scene');
            const v = s && s.present ? s.value : null;
            const notes = (v && typeof v === 'object' && v.observationNotes && Array.isArray(v.observationNotes.notes))
                ? v.observationNotes.notes : null;
            if (!notes) return null;
            return notes.map((x) => ({
                id: String((x && x.id) || ''),
                subject: String((x && x.subject) || ''),
                kind: String((x && x.kind) || ''),
                statement: String((x && x.statement) || ''),
                callerDuty: String((x && x.caller_duty) || ''),
                severity: String((x && x.severity) || '')
            })).filter((x) => x.id);
        } catch (_e) { return null; }
    })();

    /* ── [v3.6.0 · R1-E] 九账证据面（上游 v3.214.0 的对账面，此前**全库零消费**）──
     *   上游把九本账（伏笔/约定/平行事实/秘密/前文回扣/回声/事实版本/事件完整性/修复闭环）
     *   收成一份可查表并写进快照 `evidence`；下游全仓无 `.evidence` 读取 ——
     *   「建好不消费」，与投影面 / 注入面 / 探针自述面**同一族**（本仓第九次）。
     *   只经真源出口读（`readLonshaEvidence` 内部走统一探针，本文件不自摸桥全局）。 */
    const evidence = safe(() => evidenceFaceOf(snapshot), null)
        || evidenceFaceOf(null);

    /* ── [v3.20.2] 上游检查点「内容级只读对照」面（上游 v3.252.0 F7 首阶段）──
     *   为什么接在诊断中心：与投影面 / 注入面 / 证据面 / 知识面 / 剧情时刻面 / 删楼影响预览面
     *   同一族 —— 本仓一切「上游读数」的可见出口就是这里。
     *   与「删楼影响预览」的分工（两面常被混为一谈，是两个不同的问题）：
     *     删楼影响预览说「这次删楼会让**本仓自己的五个域**各丢几条」（下游数据）；
     *     本面说「上游记忆插件的**两份检查点**之间，内容级差了什么」（上游账本）。
     *   三态纪律：五态（缺席 / 没这面 / 读不出 / 空 / 有）各有各的话，全在真源里分好；
     *   本文件只搬运，不在这里再判一次（再判一次就是同一口径两份实现）。
     *   对照只对**前两份**做（不是把全部两两组合跑一遍）：`count >= 2` 才出对照，
     *   否则 `null` —— 「只有一份，没什么可比」与「比比看，结果一样」是两件事。 */
    const checkpoint = (() => {
        try {
            const face = readLonshaCheckpointFace(w);
            const line = checkpointFaceLine(face);
            let diff = null;
            let diffLines = null;
            if (face && face.state === 'ok' && face.names.length >= 2) {
                const [a, b] = face.names;
                diff = readCheckpointContentDiff(w, a, b, null);
                diffLines = checkpointContentLines(w, a, b, null);
            }
            return {
                state: face.state, reason: face.reason,
                names: face.names, count: face.count,
                hasContentDiff: face.hasContentDiff === true,
                engineVersion: face.engineVersion,
                line, pair: (face && face.names.length >= 2) ? { a: face.names[0], b: face.names[1] } : null,
                diff, diffLines
            };
        } catch (_e) { return null; }
    })();

    /* ── [v3.6.0 · R1-C] 投影的**导出期新鲜度归因**（上游 `meta.projectionFreshness`）──
     *   修前的真实错读数：上游 v3.213.0 的新鲜度守卫把「切聊 / 回滚后的旧缓存」扣下，
     *   `projection` 缺席、`fieldTypes.projection.present` 也为 false ⇒ 下游一律报
     *   `no-projection-face`（文案「需记忆插件 v3.212+」）——把「有面但被扣下了」
     *   （等宿主重跑一轮）**谎报成**「本版没这面」（等上游升级）。两者处置相反。
     *   本面把真因读出来，并让它在总述首行可见（那是用户能做的事）。 */
    const freshness = safe(() => readProjectionFreshness(snapshot), null)
        || { present: false, dropped: false, reason: '', from: null, to: null };

    /* ── [v3.5.1 · F-8] 存档健康面（P-4 的两个裁定读数，此前**零消费**）──
     *   P-4 落了 `schemaFace` / `migrationLedgerFace` 两个裁定出口，但全库只有测试在读：
     *   用户看不到「这份存档属于哪个存储时代」「一共搬过几条旧键、有没有时间戳坏掉的」。
     *   **机制做完却没人看**，与「建好不消费」同形 —— 本项只做**呈现**，不做任何判定与迁移。
     *   三条约束与全页一致：
     *     ① 只读：只用 storage 的两个裁定出口（它们本就不写）；证据是 F8 组的「零写入」判据；
     *     ② 不抛：storage 不可用 / 接口缺失 / 抛错，一律降级成 `ok:false` + 归因；
     *     ③ 不猜：两个**分域**（本会话档 / 全局档）分开报 —— 它们是两本不同的账，
     *        合成一个读数就会出现「聊天档旧、全局档当」这类互相矛盾的结论被抹平。
     */
    const storageFace = (() => {
        const one = (isChatData) => {
            const s = safe(() => storage.schemaFace(isChatData), null);
            const l = safe(() => storage.migrationLedgerFace(isChatData), null);
            if (!s || !l) return { ok: false, reason: 'storage-absent', schema: null, ledger: null };
            return {
                ok: true, reason: 'ok',
                schema: {
                    state: String(s.state || 'unknown'),
                    version: Number(s.version) || 0,
                    current: Number(s.current) || 0,
                    absent: s.absent === true,
                    corrupt: s.corrupt === true
                },
                ledger: {
                    count: Number(l.count) || 0,
                    unparsableAt: Number(l.unparsableAt) || 0,
                    version: Number(l.version) || 0,
                    absent: l.absent === true,
                    corrupt: l.corrupt === true
                }
            };
        };
        if (!storage) return { ok: false, reason: 'no-storage', chat: null, global: null };
        return { ok: true, reason: 'ok', chat: one(true), global: one(false) };
    })();

    /* ── [v4.88.0 · 第七批缝入] 密钥脱敏面 ──
     *   这一面回答的是「照现在这份配置粘贴出去，会带几个真 key」。
     *   取数走**真源两层**：优先 apiManager 的脱敏投影（它有 _resolvePhoneApiConfig 的
     *   合并语义，能脱到真正生效的那个 profile），没有实例时退回裸 storage 读。
     *   三态互不同形（本仓老规矩）：
     *     · 读不到（无 storage / 无键）→ 说「读不到」，**不说**「没有密钥」；
     *     · 读到但没有敏感字段 → 「未遮」，这是**好读数**；
     *     · 读到且遮了 → 逐条点名遮了哪几处。
     *   只报不写：本面对 storage 零写入。 */
    const secretFace = (() => {
        try {
            /* 必须把入参 win 交给 hostWindow：不传时它回落全局 window，
             *   而无头/套件环境下没有全局 window ⇒ 有实例也读不到（本面会谎报 storage-absent）。 */
            const w2 = hostWindow(win);
            /* 取数优先 apiManager 的**已脱敏投影**：它同时带 hits / line，
             *   本面直接用它，不在这里再 redact 一次 —— 同一份值脱两遍的话，
             *   `***` 这种已经遮过的短值会被判成「太短不遮」，读数与真源分叉。 */
            const pick = () => {
                const mgr = w2 && w2.VirtualPhone ? w2.VirtualPhone.apiManager : null;
                if (mgr && typeof mgr.redactedActiveProfile === 'function') {
                    const r = safe(() => mgr.redactedActiveProfile(), null);
                    if (r && r.ok === true && Array.isArray(r.hits)) {
                        return { source: 'api-manager', value: r.value, hits: r.hits, line: String(r.line || '') };
                    }
                }
                if (!storage || typeof storage.get !== 'function') return { source: 'none', value: null };
                const raw = safe(() => storage.get('phone_api_config'), null);
                if (!raw) return { source: 'no-config', value: null };
                let parsed = raw;
                if (typeof raw === 'string') parsed = safe(() => JSON.parse(raw), null);
                return { source: 'storage', value: parsed, hits: null, line: '' };
            };
            const got = pick();
            if (got.value === null) {
                return {
                    ok: false, reason: got.source === 'no-config' ? 'no-api-config' : 'storage-absent',
                    source: got.source, hits: [], line: '', text: ''
                };
            }
            const own = (got.hits === null)
                ? (safe(() => redact(got.value), null) || { value: null, hits: [] })
                : got;
            const hits = Array.isArray(own.hits) ? own.hits : [];
            const line = got.line || redactSummaryLine(hits);
            return {
                ok: true, reason: '', source: got.source, hits,
                masked: own.value,
                line,
                text: '导出脱敏(第七批):' + line + ';'
                    + (hits.length
                        ? '这些位置原样贴出去就是明文密钥,发 issue 前无需再手改;'
                        : '当前配置没有可遮的凭据 —— 这是**好读数**,不是「脱敏没生效」。')
            };
        } catch (_e) {
            return { ok: false, reason: 'thrown', source: 'none', hits: [], line: '', text: '导出脱敏:取数抛错' };
        }
    })();
    /* ── [v3.10.0 · G-3] 知情网络面（上游 v3.219.0 的 `worldProg.knowledge`）──
     *   修前的真实处境：`knowledgeList()` 把账里的认知列出来了（有渲染出口），
     *   但**「谁不知道某件事」全库零消费** —— 手机里的对话/动态只凭「角色名出现了」说话，
     *   不看账里明确记着的 `unaware`。本面把三档边界（known / unaware / silent）
     *   与**能不能回答这个问题**（`silentCapable`）一并摆出来：
     *     · silent —— 这人有认知记录，但这条事实两边都没记 ⇒ **无从分辨**，不是「不知道」；
     *     · silentCapable === false —— 账里一条 unaware 记录都没有，
     *       此时「谁不知道」在数据上无从回答（与「没人不知道」是两件事，处置相反）。
     *   面级三态仍走 `faceFieldState`（同一个快照、同一份真源），本文件不自写形状判据。 */
    const knowledge = (() => {
        try { return knowledgeBoundary(snapshot); }
        catch (_e) { return knowledgeBoundary(null); }
    })();

    /* ── [v3.10.0 · G-4] 当前剧情时刻（跨 App 时间编排的**单一读数面**）──
     *   为什么接在诊断中心：三处时间读数（世界钟 / 插件剧情日期 / 日历当天）
     *   修前**没有任何一处把它们摆在一起**，用户只能看到互相矛盾的日期而无从判断。
     *   本面把「一致性」与「谁是当前」一次说清，并在不一致时**显式报冲突**。
     *   日历取数走真源 `storyClockProbe()`（本内核不 import 任何 App）：宿主没提供该面就如实
     *   报 `source-missing` —— 那是「这一层没给」，不是「读不到」。
     *   [v3.10.2] 探针上收到 `config/story-clock.js`（本版世界脉搏与织光机读同一面）。 */
    const clockSc = (() => {
        /* [v3.10.2] 探针**上收到真源** `storyClockProbe()`：G-4 首版把这段日历取数写在
         *   本内核里，本版世界脉搏与织光机也要读同一面 —— 三处各写一份必然漂移
         *   （本仓 v2.97 的教训：7 份 probeBridge 各自为政，同一读数三个说法）。 */
        try {
            const probe = storyClockProbe(w);
            return storyClock({ win: probe.win, calendarSource: probe.calendarSource });
        } catch (_e) { return storyClock({}); }
    })();

    /* [v3.11.0 · F-1 替代轴] 回滚影响预览面：**本内核调取数口**（不在视图里取）。
     *   与剧情时刻面同一条纪律 —— 本项目里凡「取数」都在内核、视图只渲染；
     *   视图自己去读宿主单例的形态，本仓治理过多次（同一读数两个取数口 = 会长歪的读数）。
     *   ★ 刻意**不**把五个域的原始数据放进返回值：卡片只需要读数（条数 / 四态 / 归因），
     *   把几万条消息塞进诊断包会让整份读数在其它消费方那里变重（且那些数据本就有自己的出口）。 */
    const previewSc = (() => { try { return rollbackPreviewFace(w); } catch (_e) { return null; } })();
    /* [v3.13.0 · 计划 #14] 启动耗时面：**从宿主实例读**（本内核不自建实例 —— 见 bootTimingFace 注释）。 */
    const bootSc = safe(() => bootTimingFace(w), null) || null;
    /* [R26-O1] 首屏预算面：与启动耗时同源（同一份 collect()），只多一步判定。 */
    const bootBudgetSc = safe(() => bootBudgetFace(w), null) || null;
    /* [P3-17] 电池与性能面板：与状态栏/采样器同一真源，只做装配。 */
    const batteryPerfSc = safe(() => batteryPerfFace(w), null) || null;
    /* [R27-O5/O7 · 引擎第一次有面] 硬件面与网络面：真源是 apps/hardware/hardware-core.js
     *   （信号→制式的梯子、电量、电源档、AP 扫描、四条提示词全在内核里）。
     *   这里刻意**不在渲染时才取**：诊断包一次取齐，视图只转义输出 ——
     *   与「视图不自拼结论」同一条纪律。环境从宿主 window 上取真值，取不到就是空包
     *   （= 每一行如实报「读不到 + 原因」，不许拿 0 顶替）。 */
    const deviceFacesSc = safe(() => collectDeviceFaces(envFromWindow(w), at), null) || null;
    const deviceNetSc = deviceFacesSc ? deviceFacesSc.network : null;
    const deviceHwSc = deviceFacesSc ? deviceFacesSc.hardware : null;
    /* [P3-18] 外壳验收表：与脚本用的是同一份判据（口子只有一处）。 */
    const shellAcceptanceSc = safe(() => shellAcceptanceFace(), null) || null;
    /* [R25-X1] 崩溃边界面：边界实例由宿主安装（index.js 的 phone:openApp 通路 + 全局
     *   error/rejection 监听），诊断页只旁听 —— 自己建一个只会读到「打开诊断页之后」。 */
    const crashSc = safe(() => crashBoundaryFace(w), null) || null;
    /* [R24-O5 边界] 媒体缓存读数：**每次 render 现取**（不缓存），缺 cache 时如实 absent，
     *   读失败时如实 unknown —— 两种「没有数」都不许被画成「占用 0」。 */
    const mediaCacheSc = safe(() => mediaCacheFace(w), null) || null;
    /* [R28-EO14] 跨应用状态总线诊断面：**旁听总线自己算好的那一份**（eventBus.busFace()），
     *   诊断不重算 —— 两处各算一遍必然给出两个矛盾的「顺序对不对 / 谁被隔离了」。
     *   拿不到就是 null（如实写「总线还没起来」，不写成「总线正常」）。 */
    const stateBusSc = safe(() => {
        const vp = w && w.VirtualPhone ? w.VirtualPhone : null;
        const bus = vp && vp.eventBus ? vp.eventBus : null;
        if (!bus || typeof bus.busFace !== 'function') return null;
        const face = bus.busFace();
        return (face && typeof face === 'object') ? face : null;
    }, null) || null;

    /* [R28-EO17] 无障碍契约：**先真量一屏，再判**（量在 phone/a11y-contract-probe.js，判在面上）。
     *   修前这一层只有构建期的静态门禁（扫源码找纯图标按钮），运行时没有任何读数；
     *   44px 更是从来没量过真元素 —— 判据干净、没人喂真数据。拿不到 document 就是 null（如实写「没量到」）。 */
    const a11yContractSc = safe(() => {
        const doc = w && w.document ? w.document : null;
        if (!doc) return null;
        const probe = probeA11yPage(doc);
        if (probe.state !== 'measured') return { state: 'unmeasured', line: probe.line, rows: [], verdict: 'unmeasured' };
        const vp = w && w.VirtualPhone ? w.VirtualPhone : null;
        const theme = (vp && vp.theme && typeof vp.theme.themeModel === 'function') ? vp.theme.themeModel() : null;
        const c = contractOf(
            { nodes: probe.nodes, viewportWidth: probe.viewportWidth, contentWidth: probe.contentWidth, focusRing: probe.focusRing },
            { theme: theme }
        );
        return {
            state: probe.state,
            scanned: probe.scanned,
            truncated: probe.truncated,
            verdict: c.verdict,
            exits: c.exits,
            gapNow: c.gapNow,
            unknownNow: c.unknownNow,
            rows: c.rows.concat([{ key: 'probe', line: probe.line }]),
            line: c.line
        };
    }, null) || null;
    /* [R28-EO16] 主题体系面：旁听控制器自己算好的那一份（VirtualPhone.theme 的 themeFace / migration），
     *   诊断**不重算** —— 两处各算一遍必然给出两个矛盾的「明暗从哪来 / 高对比抬没抬」。
     *   拿不到就是 null（如实写「主题控制器还没起来」，不写成「主题一切正常」）。 */
    const themeSc = safe(() => {
        const vp = w && w.VirtualPhone ? w.VirtualPhone : null;
        const theme = vp && vp.theme ? vp.theme : null;
        if (!theme) return null;
        const tf = (typeof theme.themeFace === 'function') ? theme.themeFace() : null;
        const mg = (typeof theme.migration === 'function') ? theme.migration() : null;
        if (!tf && !mg) return null;
        const mig = mg || (tf && tf.migration) || null;
        return {
            schemeSource: String((tf && tf.schemeSource) || 'unknown'),
            highContrast: String((tf && tf.highContrast) || 'off'),
            migration: mig || null
        };
    }, null) || null;
    /* [R28-EO18] 快捷动作面：本块只做三件**只读**的事 ——
     *   ① 摆目录（六类动作、各自背后的面叫什么、允许从哪儿触发）；
     *   ② 把五个范式里声明的 quickActions 归一：它们全是字符串名字，
     *      `normalizeActionSet` 逐条判，认不出的落进 unknownKinds 并点名；
     *      这一条是整包最扎人的读数：声明了十四个，能执行的是零个；
     *   ③ 旁听控制中心最近一次真账（lastChain）与开关真值（readState）。
     *   **不执行任何动作**：诊断不该改变被诊断物。 */
    const quickActionsSc = safe(() => {
        const vp = w && w.VirtualPhone ? w.VirtualPhone : null;
        const loaded = loadActions(storage);
        const paradigms = DEFAULT_PARADIGMS || {};
        const declared = [];
        let declaredCount = 0;
        let declaredRunnable = 0;
        for (const key of Object.keys(paradigms)) {
            const para = paradigms[key] || {};
            const list = Array.isArray(para.quickActions) ? para.quickActions : [];
            const norm = normalizeActionSet(list);
            declaredCount += list.length;
            declaredRunnable += norm.actions.length;
            declared.push({
                id: String(key),
                name: String(para.name || key),
                declared: list.map((x) => String(x)),
                runnable: norm.actions.length,
                unknownKinds: norm.unknownKinds.slice()
            });
        }
        const cc = vp && vp.controlCenter ? vp.controlCenter : null;
        const last = (cc && typeof cc.lastChain === 'function') ? cc.lastChain() : null;
        return {
            kinds: ACTION_KINDS.slice(),
            catalog: ACTION_CATALOG.map((d) => ({
                kind: d.kind, label: d.label, adapter: d.adapter, triggers: d.triggers.slice()
            })),
            stored: {
                state: String(loaded.state || 'unknown'),
                configReadable: loaded.configReadable !== false,
                count: loaded.actions.length,
                dropped: loaded.dropped.length,
                unknownKinds: loaded.unknownKinds.slice(),
                note: String(loaded.note || '')
            },
            paradigmDeclared: declaredCount,
            paradigmRunnable: declaredRunnable,
            paradigms: declared,
            lastChain: last ? {
                steps: (last.run && Array.isArray(last.run.steps))
                    ? last.run.steps.map((st) => ({ id: String(st.id || ''), kind: String(st.kind || ''), state: String(st.state || ''), why: String(st.why || '') }))
                    : [],
                line: String((last.run && last.run.note) || ''),
                receiptLine: String((last.receipt && last.receipt.line) || ''),
                verdict: String((last.receipt && last.receipt.verdict) || ''),
                trigger: String(last.trigger || '')
            } : null,
            readState: (cc && typeof cc.readState === 'function') ? cc.readState() : null,
            hasControlCenter: !!cc
        };
    }, null) || null;
    /* [R28-EO13] 媒体内存治理六面：旁听相册算好的那一份（album-view 写的 VirtualPhone._mediaMemory），
     *   本面不重算 —— 两处各算一遍必然给出两个矛盾的「最紧的是谁」。
     *   拿不到就是 null（如实写「还没算过」，不写成「一切正常」）。 */
    const mediaMemorySc = safe(() => {
        const vp = w && w.VirtualPhone ? w.VirtualPhone : null;
        const view = vp && vp._mediaMemory ? vp._mediaMemory : null;
        return view && typeof view === 'object' ? view : null;
    }, null) || null;
    /* [R26-O4] 日志闸读数：装桥后才有。没装 ⇒ absent（「没量过」而不是「日志 0 条」），
     *   读失败 ⇒ unknown。两种「没有数」都不许被写成 0。 */
    const logGateSc = safe(() => logGateFace(w), null) || null;
    /* [R26-O6] 迁移矩阵面：逐对版本「可升 / 拒载」。取的是同一份 storageFace 的当前代，
     *   不另读一遍存储（同一读数不两处各算一次）。 */
    const migrationSc = safe(() => {
        const sch = storageFace && storageFace.chat && storageFace.chat.schema ? storageFace.chat.schema : null;
        return {
            state: String((sch && sch.state) || 'unknown'),
            current: Number((sch && sch.current) || 2),
            rows: migrationMatrixRows({ current: Number((sch && sch.current) || 2) })
        };
    }, null) || null;
    /* [R26-O1b] 启动兜底面：不在这里跑真启动（诊断不该改变被诊断物），
     *   只派生一份「空 guard 的裁定」+ 运行时能力探针，供诊断卡显示「本机缺什么能力」。
     *   依赖超时的真实读数由 boot-timing / boot-budget 那条线出，本面不重复量。 */
    const bootFallbackSc = safe(() => {
        const scope = w || globalThis;
        const caps = probeCapabilities(scope);
        const guard = createBootGuard({ fallbackMs: 12000, scope: scope });
        const bf = guard.face();
        return {
            state: bf.state,
            text: bootFallbackFaceText(bf) + '（本面不跑真启动）',
            missing: caps.missing,
            phases: BOOT_PHASES.slice(),
            rows: caps.rows
        };
    }, null) || null;
    /* [R26-O6b] 迁移报数：迁移只喊「升了」无法对账，必须报动几组/归档几键/跳几条/拒几条。 */
    const migrationLedger = safe(() => {
        const sch0 = storageFace && storageFace.chat && storageFace.chat.schema ? storageFace.chat.schema : null;
        const st0 = String((sch0 && sch0.state) || 'unknown');
        const cur0 = Number((sch0 && sch0.current) || 2);
        const plan0 = migrationPlanOf({ face: { state: st0, version: cur0, current: cur0 }, evidence: null });
        return { countsText: migrationCountsText(plan0), text: migrationFaceText(plan0) };
    }, null) || null;
    /* [R25-O9] 错误可读面：同一取数纪律 —— 从宿主读，不自建。 */
    const errReadSc = safe(() => errorReadableFace(w), null) || null;
    const errPackSc = safe(() => errorReadablePack(w), null) || null;
    /* [R25-O7] 无障碍三档对拍面：把「真源想要的值」与「documentElement 上真读回来的值」逐轴比。
     *   ★ 这一面必须读**真实宿主 document**（`w.document`），不是诊断页自己的根：
     *     三档是写到 `documentElement` 上的，读别的根只会读到「这张卡自己的样式」。 */
    const a11ySc = safe(() => a11yTriadFaceOf((w && w.document) ? w : null, storage), null) || null;
    /* [R25-X4] 时间格式面：只从宿主读（storage 真源），不在诊断页自建一份设置。 */
    const timeFormatSc = safe(() => timeFormatFaceOf(storage, {}), null) || null;
    /* [R25-X4] 与**状态栏最后一次渲染**对拍：存的是 X，界面真用的是 Y。
     *   「已生效」只能靠两边各读一次来证明，不能靠设置页自己说。 */
    /* [R25-X4] 与**状态栏最后一次渲染**对拍（判据在 config/time-format.js，不在本页）。 */
    /* [R25-X6] 通知分级面：三档逐档判决 + 时段 + 回执。
     *   hour 取剧情钟（与咽喉同一来源）；回执读宿主账（宿主没挂 ⇒ summarizeReceipts 报 unreadable）。 */
    const notifySc = safe(() => {
        const receipts = (w && w.VirtualPhone) ? w.VirtualPhone._notifyReceipts : null;
        const st = safe(() => w.VirtualPhone?.timeManager?.getCurrentStoryTime?.(), null) || {};
        const hm = String(st.time || '').match(/(\d{1,2}):/);
        return notifyTierFaceOf(storage, {
            hour: hm ? Number(hm[1]) : null,
            dndEnabled: safe(() => isDndOnState(storage), false) === true,
            ledger: { summary: (o) => summarizeReceipts(Array.isArray(receipts) ? receipts : null, o) }
        });
    }, null) || null;
    const timeFormatApplied = (() => {
        if (!timeFormatSc) return null;
        const receipt = safe(() => (w && w.VirtualPhone) ? w.VirtualPhone._timeFormat : null, null);
        return judgeTimeFormatApplied(timeFormatSc, receipt);
    })();
    /* [R25-X9] 剧情钟联动面：四个面是否来自同一次计算，以及**锁屏真显示的文本**是否就是这一份。
     *   ★ 读回必须读真实 DOM（#pls-date / #pls-time），不能读「我们以为写进去的变量」：
     *     修前锁屏压根没接钟，读变量只会得到一份漂亮的自述。 */
    const storyFanoutSc = safe(() => {
        const vp = (w && w.VirtualPhone) ? w.VirtualPhone : null;
        const face = vp ? (vp._storyFanout || null) : null;
        const doc = (w && w.document) ? w.document : null;
        const dateEl = doc && doc.querySelector ? doc.querySelector('#pls-date') : null;
        const timeEl = doc && doc.querySelector ? doc.querySelector('#pls-time') : null;
        const observed = {};
        if (dateEl && timeEl) {
            const d = String(dateEl.textContent || '').trim();
            const t = String(timeEl.textContent || '').trim();
            if (d || t) observed.lockscreenSummary = (d + ' ' + t).trim();
        }
        const verdict = judgeStoryFanoutOf(face, (Object.keys(observed).length ? observed : null));
        return {
            face: face,
            text: storyFanoutTextOf(face),
            observed: (Object.keys(observed).length ? observed : null),
            verdict: verdict.verdict,
            diffs: verdict.diffs
        };
    }, null) || null;

    /* [R25-X5] 布局档位面：量宿主窗口 → 三档 + 朝向，再与壳**真写到根节点上的属性**对拍。
     *   ★ 必须读宿主 `window.innerWidth/innerHeight`：诊断页自身的容器宽度是画在页面里的，
     *     读它只会得到「这张卡有多宽」。壳没挂（或属性没写成功）时对拍给 `unknown`，
     *     不是「一致」。 */
    const layoutSc = safe(() => {
        const face = layoutFaceOf({ width: (w ? w.innerWidth : undefined), height: (w ? w.innerHeight : undefined) });
        const root = safe(() => (w && w.document) ? w.document.getElementById('phone-panel') : null, null);
        const observed = (root && typeof root.getAttribute === 'function')
            ? { layout: root.getAttribute('data-layout'), orientation: root.getAttribute('data-orientation') }
            : null;
        return { face: face, observed: observed, applied: judgeLayoutAppliedOf(face, observed), text: layoutText(face) };
    }, null) || null;
    /* ── [v3.19.0 · 计划一「共同配套」第 2 条] 跨仓功能登记面 ──
     *   ★ 取数**全部复用本函数已经取到的两份读数**，一个新取数点都不开：
     *     · lonsha 侧  ← `probe`（统一探针：mounted / reason / sourceState / lastError）+ `snapshot`
     *     · worldaxis 侧 ← `report.worldaxis`（桥可观测面：mounted / enabled / stat / read）
     *   字段三态一律走 `readPushField()`（本仓唯一真源）—— 本内核不自写形状判据。
     *   `producerVersion` 取 `snapshot.pluginVersion`（上游快照里就有）；取不到即 null，
     *   由登记面如实报「无从分辨」，**绝不拿本仓版本去代替对面版本**。 */
    const repoProbe = (() => {
        try {
            const wa = (report && report.worldaxis) ? report.worldaxis : null;
            const lonshaMounted = !!(probe && probe.mounted === true);
            const producerVersion = (() => {
                try {
                    const v = snapshot && snapshot.pluginVersion;
                    return (typeof v === 'string' && v) ? v : null;
                } catch (_e) { return null; }
            })();
            /* 登记面用到的字段键：从真源推导（不在这里手抄一份键名清单 ——
             *   手抄的键名清单就是下一个「展示面与真源脱节」的种子）。 */
            const keys = new Set();
            for (const f of CROSSREPO_FEATURES) {
                for (const k of (Array.isArray(f.fieldKeys) ? f.fieldKeys : [])) if (k) keys.add(k);
            }
            const fields = {};
            for (const k of keys) {
                fields[k] = safe(() => readPushField(snapshot, k), { present: false, kind: null, reason: 'no-snapshot' });
            }
            return {
                lonsha: {
                    mounted: lonshaMounted,
                    producerVersion,
                    fields
                },
                worldaxis: {
                    mounted: !!(wa && wa.mounted === true),
                    /* 「闸门关着」只认**上游自述的开关位**：`enabled === false` 或明确拒绝读取。
                     *   绝不把「没有快照」也算成闸门 —— 那是两件处置相反的事。 */
                    gated: !!(wa && (wa.enabled === false || wa.reason === 'disabled' || wa.reason === 'refused')),
                    gatedReason: wa ? String(wa.reason || 'gated') : 'bridge-absent',
                    hasSnapshot: !!(wa && wa.hasSnapshot === true),
                    readOk: (wa && wa.read) ? (wa.read.ok === true) : null,
                    readReason: (wa && wa.read) ? String(wa.read.reason || '') : ''
                }
            };
        } catch (_e) { return null; }
    })();
    const repoFace = safe(() => registryFace(repoProbe), null);
    /* ── [v3.63.0 · X8 第二切片] 受控恢复交接面 ──
     *   摆的是什么：当前交接世代号、**被挡下的恢复前回信**（与 session-gate 面分列 ——
     *   恢复不改会话身份，会话栅栏对这类回信完全无感）。
     *   三条纪律与全页一致：
     *     ① 只读：只调真源读出口 `handoffDropLog()`（它返回快照副本），本内核不自摸栅栏内部状态；
     *     ② 不抛：读不到 / 抛错 ⇒ `ok:false` + 归因，不伪造一张空表；
     *     ③ 不猜：**账本在位但一条都没挡过 ⇒ 那是正常读数**（本轮没做过恢复），
     *        绝不能渲染成「栅栏没生效」—— 把「没有异常」谎报成「机制坏了」是本仓最忌的反向错读数。 */
    const handoff = (() => {
        try {
            const log = handoffDropLog();
            if (!log || typeof log !== 'object') return { ok: false, reason: 'gate-absent', epoch: null, count: 0, rows: [] };
            const rows = Array.isArray(log.rows) ? log.rows.map((r) => ({
                domain: String((r && r.domain) || 'unknown'),
                reason: String((r && r.reason) || 'unknown'),
                text: String((r && r.text) || ''),
                at: Number((r && r.at) || 0) || 0
            })) : [];
            return { ok: true, reason: 'ok', epoch: Number(log.epoch) || 0, count: rows.length, rows };
        } catch (_e) { return { ok: false, reason: 'gate-threw', epoch: null, count: 0, rows: [] }; }
    })();
    /* ── [v3.55.0 · 计划 A2] App 消费面矩阵面 ──
     *   修前实测：第 1~3 层共缝入三十余件 App，每件都做到了「四层齐备 + 六处接线 + 判据带负控制」，
     *   但缝完之后「这些 App 有没有被平台级六面覆盖」全仓没有一处能回答 ——
     *   要么逐文件读注释（注释不随对面漂移），要么人肉 review。而本仓最贵的缺陷形态正是这一类：
     *   不报错、不崩溃、只是**默默不生效**（App 打不开全局搜索、发不出通知、换会话后数据落旧会话）。
     *   取不到即 null（模块缺失 / 抛错 ⇒ 如实报降级，不伪造一张全空的表）。 */
    const appFaces = (() => {
        try {
            const total = MATRIX.length;
            const cons = faceCounts(MATRIX);
            const faces = FACE_KEYS.map((k) => ({
                key: k,
                label: String((FACE_META[k] && FACE_META[k].label) || k),
                count: Number(cons[k] || 0)
            }));
            const rows = MATRIX.map((r) => {
                const on = FACE_KEYS.filter((k) => !!(r.faces && r.faces[k] === true));
                return { appId: String(r.appId), name: String(r.name), count: on.length, faces: on };
            });
            const na = Object.keys(NA).map((id) => {
                const row = MATRIX.find((r) => r.appId === id);
                return { appId: String(id), name: row ? String(row.name) : String(id), reason: String(NA[id] || '') };
            });
            const zero = rows.filter((r) => r.count === 0).length;
            return {
                total: total,
                faces: faces,
                rows: rows,
                na: na,
                zeroCount: zero,
                line: '消费面矩阵：' + String(total) + ' 件 App × ' + String(FACE_KEYS.length)
                    + ' 条平台级消费面（逐面命中数见下）；六面全无 ' + String(zero)
                    + ' 件已入「不适用」台账（逐条附理由）。'
            };
        } catch (_e) { return null; }
    })();
    /* ── [v4.98.0 · R11-O8 收口] 像素图标覆盖率面 ──
     *   摆的是什么：89 件 App 的像素图标覆盖读数（分子 / 分母 / 百分比）、
     *   缺件点名（会被静默 emoji 兜底的）、以及在册却无磁盘映射的点名。
     *   三条纪律与全页一致：只读（读的是 config/app-icons.js 的现算读数）、
     *   不抛（单面 try/catch）、不猜（取不到即 null 并如实说，不伪造 100%）。 */
    const iconFace = (() => {
        try {
            const cov = unifiedIconCoverage();
            if (!cov) return null;
            const missing = Array.isArray(cov.missing) ? cov.missing.map(String) : [];
            const unmapped = Array.isArray(cov.unmapped) ? cov.unmapped.map(String) : [];
            /* ★ 判红的口径与判据一致：缺件 或 在册无映射 —— 两者都让「统一像素」这个声明失真。
             *   `unmapped` 尤其不能漏判：那种格子看起来有图（URL 非空），实际是 404。 */
            const problems = [];
            if (missing.length) problems.push('有 ' + String(missing.length) + ' 件 App 没有像素图标');
            if (unmapped.length) problems.push('有 ' + String(unmapped.length) + ' 件在册但磁盘无对应文件');
            return {
                ok: problems.length === 0,
                problems: problems,
                total: Number(cov.total || 0),
                covered: Number(cov.covered || 0),
                ratio: Number(cov.ratio || 0),
                missing: missing,
                unmapped: unmapped,
                line: String(cov.line || '图标覆盖率：无读数')
            };
        } catch (_e) { return null; }
    })();
    /* ── [v4.105.0 · R13-O2] 销毁动作分级面（89 件 App 各自「删了能不能回来」）──
     *   摆的是什么：三档分布（可撤销 / 不可撤销但已确认 / 不可撤销且未确认）、逐档点名、
     *   以及一条**两侧都跑的自证** —— 这是本面最要紧的部分。
     *   为什么必须两侧都跑：本仓最贵的形态是**恒真判据**。只验「undo 档的文案说能恢复」
     *   时，一个永远返回 recoverable=true 的实现也会让这面全绿。故同时验反向：
     *   irreversible 档的文案必须说「不可撤回」，且**调用方传 undoable:true 也不许改口**
     *   （这句是 `config/destructive-confirm.js` 头注里那条纪律的可执行形式：
     *    可撤销性只认声明面，不认调用方 —— 调用方只想少弹一个框）。
     *   三条纪律与全页一致：只读（只算字符串，不投递、不碰 App 实例）、不抛（单面 try/catch）、
     *   不猜（取不到即 null，不伪造「89 件全覆盖」）。 */
    /* [v4.155.0 · R21-X3] 静音叙事面（只读，与其它协议面同纪律：不抛、不猜、不重算）。
     *   两层读数分形：桥自检（协议自洽性）+ 咽喉现场态（上一次静音判定的冻结读数）。
     *   取不到即 null —— 绝不洗成『自检全绿』。 */
    const silenceFace = (() => {
        try {
            const check = silenceNarrativeSelfCheck();
            const live = win && win.VirtualPhone ? win.VirtualPhone._x3 : null;
            const selfCheck = win && win.VirtualPhone ? win.VirtualPhone._x3SelfCheck : null;
            return {
                ok: check && check.ok === true,
                bad: (check && Array.isArray(check.bad)) ? check.bad : [],
                buckets: (check && Array.isArray(check.buckets)) ? check.buckets : [],
                sample: String((check && check.sample) || ''),
                live: (live && typeof live === 'object') ? live : null,
                selfCheck: (selfCheck && typeof selfCheck === 'object') ? selfCheck : null,
                line: ''
            };
        } catch (_e) { return null; }
    })();
    /* 一行读数在这里判好（视图不自拼结论，与 undoFace 同范式）。 */
    if (silenceFace) {
        if (silenceFace.ok !== true) {
            silenceFace.line = '静音叙事桥：自检红 —— ' + (silenceFace.bad.length ? silenceFace.bad.join(' · ') : '原因不明');
        } else {
            silenceFace.line = '静音叙事桥：自检绿（六桶 ' + String(silenceFace.buckets.length) + ' 桶 · 样句「' + silenceFace.sample + '」）'
                + ' · 现场' + (silenceFace.live ? ('：' + String(silenceFace.live.note || '')) : '态未挂载（尚未有静音期通知过）');
        }
    }

    const undoFace = (() => {
        try {
            const count = undoModeCounts();
            /* 取数走全仓唯一口径 `numOrNull`（本文件第 208 行已 import）：
             *   `Number.isFinite(Number(x))` 会把「没给」与「给了 0」塌成同一个读数，
             *   而这两者在这里的处置相反 —— 没给 ⇒ 面缺席（说不出来）；给了 0 ⇒ 真读数。
             *   ★ 这一处是本版自己写的弱口径，被 weak-coercion 门当场抓出来的。 */
            const declared = numOrNull(count && count.total);
            if (!count || declared === null || declared <= 0) return null;
            const realApps = Array.isArray(APPS) ? APPS.length : 0;
            const problems = [];
            /* 声明条数必须等于 APPS 真源条数。★ 这是本面唯一一处**跨源**对账，故有判别力：
             *   声明表（config/undo-capability.js）与 App 清单（config/apps.js）是两份独立的真源，
             *   任一边增删而另一边没跟，这里当场点名 —— 目录口径漏 graph 那一类正是这么发生的。 */
            if (realApps > 0 && declared !== realApps) {
                problems.push('声明 ' + String(declared) + ' 条，而 APPS 真源有 ' + String(realApps)
                    + ' 件 App —— 有 App 没被声明（或声明里多了不存在的 id）');
            }
            /* ★ 残留账（irreversible）**不记成 problem**：它是本轮如实记账的那一部分，
             *   不是「这张卡坏了」。若记成 problem，这张卡会永久红 —— 而永久红会训练用户忽略红，
             *   比不报更糟。故它只作为 warn 芯片 + 一句话摆出来，并由判据套件把它冻结成数字
             *   （59 这个数一旦变动，判据当场红），责任落在该落的地方。 */
            /* 两侧自证：正向（undo 档文案必须说回收站）+ 反向（irreversible 档文案必须说不可撤回，
             *   且调用方传 undoable:true 也不许改口）。任一侧不成立即记一条。 */
            const undoProbe = describeDestroy({ appId: 'diary', action: '删除', what: 'x' });
            if (!undoProbe || undoProbe.recoverable !== true) {
                problems.push('自证正向：undo 档（diary）的文案必须判为可恢复');
            } else if (!String(undoProbe.text || '').includes('回收站')) {
                problems.push('自证正向：可恢复的文案里必须指出「设置 → 回收站」这条路，否则用户不知道去哪找');
            }
            const irrProbe = describeDestroy({ appId: 'archive', action: '删除', what: 'x', undoable: true });
            if (!irrProbe || irrProbe.recoverable !== false) {
                problems.push('自证反向：irreversible 档（archive）传 undoable:true 之后仍必须判为不可恢复'
                    + '（可撤销性只认声明面，不认调用方）');
            } else if (!String(irrProbe.text || '').includes('不可撤回')) {
                problems.push('自证反向：不可恢复的文案里必须明确说「不可撤回」');
            }
            /* 逐档点名：诊断卡要能一眼看到哪些 App 落在哪一档（只说计数等于没说）。
             *   只点名 undo / confirm 两档：irreversible 有 59 件，逐条铺开会把卡片撑爆 ——
             *   它靠「不可撤销且未确认 N」那个计数芯片 + 判据套件逐条守，不在这里铺。 */
            const named = { undo: [], confirm: [] };
            for (const app of (Array.isArray(APPS) ? APPS : [])) {
                const id = String((app && app.id) || '');
                if (!id) continue;
                const decl = undoDeclarationOf(id);
                if (!decl) continue;
                if (decl.mode === 'undo' || decl.mode === 'confirm') named[decl.mode].push(id);
            }
            const rows = ['undo', 'confirm', 'irreversible'].map((m) => ({
                mode: m,
                count: Number(count[m] || 0),
                apps: named[m] || [],
            }));
            return {
                ok: problems.length === 0,
                problems: problems,
                total: declared,
                appsTotal: realApps,
                undo: Number(count.undo || 0),
                confirm: Number(count.confirm || 0),
                irreversible: Number(count.irreversible || 0),
                residual: Number(count.irreversible || 0),
                rows: rows,
                line: String(undoSummaryLine() || '销毁动作分级：无读数')
            };
        } catch (_e) { return null; }
    })();
    /* ── [v3.66.0 · X2 第一切片] 跨 App 靶心协议面（表自检 + 自等自证）──
     *   摆的是什么：七个 kind 各自挂在哪个 App（逐条 label 可读）、表的自检结论、
     *   以及一条**真跑出来的自等自证** —— 用同一支笔 `buildOpenRef` 造两条 ref，
     *   经 `normalizeOpenRef` 归一后用 `sameRef` 比对必须为真；再造一条改一个字段的，
     *   比对必须为假（这一对「真 + 假」才是证明；只报一边等于没报）。
     *   为什么必须带上「必须为假」那一边：本仓最贵的形态是**恒真判据**
     *   （写完发现它对任何输入都点头），只报「自等为真」时，一个永远返回 true 的
     *   `sameRef` 也会让这面全绿。
     *   三条纪律与全页一致：只读（不投任何 ref、不碰任何 App 实例）、不抛（单面 try/catch）、
     *   不猜（取不到即 null，如实说取不到，不伪造一张空表）。 */
    const openRefFace = (() => {
        try {
            const kinds = Object.keys(OPEN_REF_KINDS || {});
            if (!kinds.length) return { ok: false, reason: 'table-empty', problems: [], kinds: [], apps: [], line: '' };
            const self = openRefSelfCheck();
            const problems = Array.isArray(self && self.problems) ? self.problems.map(String) : [];
            const rows = kinds.map((k) => {
                const rec = OPEN_REF_KINDS[k] || {};
                return { kind: String(k), appId: String(rec.appId || ''), label: String(rec.label || '') };
            });
            const apps = Array.from(new Set(rows.map((r) => r.appId))).sort();
            /* 自等自证（真 + 假两侧都跑）：任一侧不成立即 problems 里记一条，
             *   绝不把「只跑通真的一侧」当成协议自洽的证据。 */
            const probe = rows[0];
            const a = buildOpenRef(probe.kind, 'diag-probe-id', probe.appId);
            const same = buildOpenRef(probe.kind, 'diag-probe-id', probe.appId);
            const other = buildOpenRef(probe.kind, 'diag-probe-other', probe.appId);
            const na = normalizeOpenRef(a);
            if (!na.ok) problems.push('自等自证：同一支笔写出的 ref 归一必须成立（' + String(na.why) + '）');
            if (!sameRef(a, same)) problems.push('自等自证：同一支笔写出的两条 ref 必须判等');
            if (sameRef(a, other)) problems.push('自等自证：id 不同却判等 ⇒ 判等口径坏了（恒真）');
            const reasons = Object.keys(OPEN_REF_REASONS || {}).filter((k) => k !== 'OK').length;
            return {
                ok: problems.length === 0,
                reason: 'ok',
                problems: problems,
                kinds: rows,
                apps: apps,
                reasonStates: reasons,
                line: '跨 App 靶心协议：' + String(rows.length) + ' 个 kind 挂在 ' + String(apps.length)
                    + ' 个 App 上；归因 ' + String(reasons) + ' 态；表自检与自等自证'
                    + (problems.length ? '**有 ' + String(problems.length) + ' 条问题**（见下）' : '全部通过') + '。'
            };
        } catch (_e) { return null; }
    })();
    /* ── [v4.120.0 · R14-O5] 「就地办」幂等台账协议面 ──
     *   摆的是什么：状态闭集 / 判定闭集 / 台账键与上限 / 纯函数件的自检结论。
     *   为什么要摆到这里：这一面答的不是「用户点了会不会成功」，而是
     *   「这套『办过没有』的判据自身还成立吗」—— 它坏了的表现是点击仍然好好返回、
     *   只是日历里偶尔多一条、或者撤销指到别人那条上（本仓最贵的那种不报错的错）。
     *   三条纪律与全页一致：只读（不读盘、不写盘，只调纯函数自检）、
     *   不抛（单面 try/catch）、不猜（自检跑不出来就如实说跑不出来，不当成通过）。 */
    const inlineActionFace = (() => {
        try {
            const self = iaLedgerSelfCheck();
            if (!self || !Array.isArray(self.problems)) {
                return { ok: false, reason: 'self-check-unavailable', problems: ['台账自检跑不出来（不是「没问题」）'], line: '' };
            }
            const problems = self.problems.map(String);
            const statuses = Object.keys(IA_RECORD_STATUS || {});
            const whys = Object.keys(IA_LEDGER_WHY || {});
            const decisions = ['new', 'replayed', 'drifted', 'recommit', 'invalid'];
            /* 自证第二侧：闭集必须**真的分得开**（恒真的命名集合会让上面那条判据全绿）。 */
            if (new Set(Object.values(IA_RECORD_STATUS || {})).size !== statuses.length) problems.push('状态值重名');
            if (new Set(Object.values(IA_LEDGER_WHY || {})).size !== whys.length) problems.push('判定值重名');
            /* 一行读数只算一次：`line` 与 `text` 取同一个值 —— 视图与本文件的文案转发
             *   都从这里读，不许两边各拼一遍（那是同一口径两份实现的第三种形态）。 */
            const line = '就地办台账：键 ' + String(IA_LEDGER_KEY || '（空）') + '（随会话隔离）；'
                + '状态 ' + String(statuses.length) + ' 态 · 判定 ' + String(decisions.length) + ' 态 · 归因 '
                + String(whys.length) + ' 条；上限 ' + String(Number(IA_LEDGER_LIMIT) || 0) + ' 条；'
                + (problems.length ? '**有 ' + String(problems.length) + ' 条问题**（见下）' : '自检全部通过') + '。';
            return {
                ok: problems.length === 0,
                reason: 'ok',
                problems: problems,
                key: String(IA_LEDGER_KEY || ''),
                limit: Number(IA_LEDGER_LIMIT) || 0,
                statuses: statuses,
                decisions: decisions,
                whys: whys.map((k) => String(IA_LEDGER_WHY[k])),
                text: line,
                line: line
            };
        } catch (_e) { return null; }
    })();
    /* ── [v3.86.0 · 拓展计划 R-X2] 来源链协议面（一条信息从哪来、经过谁、上游没了会怎样）──
     *   摆的是什么：五类节点表 / 四类边表 / 三态表的自检，加上**宿主这一轮的来源图读数**
     *   （节点数、边数、已失效、悬空、被隔离、不可长期定位、派生、未取到的源、转述链）。
     *   与靶心协议面的分工：靶心面答「能不能落到那一条上」，本面答「这条是从哪来的」。
     *   三条纪律与全页一致：
     *     ① 只读：只读自检出口与宿主缓存 `_provenanceCache`／`_provenanceLine`（唯一读数出口），
     *        不自己查图、不自己数第二遍；
     *     ② 不抛：单面 try/catch，读不到即 null；
     *     ③ 不猜：**「宿主这一轮还没取数」与「取到了、确实空」是两件事** ——
     *        图不在位就说「尚未取数」，绝不说「没有来源关系」（本仓最忌的反向错读数）；
     *        被隔离的节点只报**壳与原因**（跨段 / 不可见），内容一个字不带（验收④）。 */
    const provenanceFace = (() => {
        try {
            const self = provenanceSelfCheck();
            const problems = Array.isArray(self && self.problems) ? self.problems.map(String) : [];
            const nodeKinds = Object.keys(PG_NODE_KINDS || {}).map((k) => {
                const rec = PG_NODE_KINDS[k] || {};
                return { kind: String(k), label: String(rec.label || ''), icon: String(rec.icon || ''), durable: rec.durable === true };
            });
            const edgeKinds = Object.keys(PG_EDGE_KINDS || {}).map((k) => ({
                kind: String(k), label: String((PG_EDGE_KINDS[k] || {}).label || '')
            }));
            const states = Object.keys(PG_STATES || {}).map((k) => String(PG_STATES[k]));
            const w = hostWindow();
            const vp = (w && w.VirtualPhone) ? w.VirtualPhone : null;
            const graph = vp ? vp._provenanceCache : null;
            const line = vp ? vp._provenanceLine : null;
            const hasGraph = !!(graph && typeof graph === 'object' && Array.isArray(graph.nodes));
            const rawCounts = (hasGraph && graph.counts && typeof graph.counts === 'object') ? graph.counts : {};
            const counts = {};
            for (const k of ['nodes', 'edges', 'live', 'withdrawn', 'dangling', 'blocked', 'notDurable', 'derived', 'gaps', 'chains', 'retoldChains']) {
                counts[k] = Number(rawCounts[k]) || 0;
            }
            const rawBlocked = (hasGraph && Array.isArray(graph.blocked)) ? graph.blocked : [];
            const blocked = rawBlocked.map((b) => ({
                key: String((b && b.key) || ''), kind: String((b && b.kind) || ''),
                reason: String((b && b.reason) || ''), hasRef: !!(b && b.hasRef === true)
            }));
            /* 按原因归类（跨段 / 跨段边 / 不可见）—— 读的人才知道**被拦下的是哪一类**，
             *   而不是笼统一句「有一些被挡了」。 */
            const blockedByReason = {};
            for (const b of blocked) blockedByReason[b.reason] = (blockedByReason[b.reason] || 0) + 1;
            /* 归因文案从**内核词表**拿（本视图不自己造第二份原因表）：
             *   跨段 / 跨段边 / 不可见 —— 三者处置不同（前两者去切会话或分支，后者去查可见性）。 */
            const BLOCK_TEXT = {};
            BLOCK_TEXT[PG_BLOCK_REASONS.CROSS_SCOPE] = '跨会话/跨分支';
            BLOCK_TEXT[PG_BLOCK_REASONS.CROSS_SCOPE_EDGE] = '跨段的边';
            BLOCK_TEXT[PG_BLOCK_REASONS.NOT_VISIBLE] = '这条对当前角色不可见';
            const rawGaps = (hasGraph && Array.isArray(graph.gaps)) ? graph.gaps : [];
            const gaps = rawGaps.map((g) => ({ source: String((g && g.source) || ''), reason: String((g && g.reason) || '') }));
            const tablesText = '五类节点 ' + String(nodeKinds.length) + ' · 四类边 ' + String(edgeKinds.length)
                + ' · 三态 ' + String(states.length) + ' 态';
            const readText = hasGraph
                ? String(line || pgSummaryLine(graph))
                : '尚未取数（宿主这一轮还没跳跑来源图刷新）';
            const blockedText = blocked.length
                ? ('；被隔离/不可见 ' + String(blocked.length) + ' 条（'
                    + Object.keys(blockedByReason).map((k) => String(BLOCK_TEXT[k] || k) + ' ' + String(blockedByReason[k])).join(' / ') + '）')
                : '';
            const gapText = gaps.length ? ('；未取到的源 ' + gaps.map((g) => g.source).join(' / ')) : '';
            return {
                ok: problems.length === 0,
                reason: 'ok',
                problems: problems,
                nodeKinds: nodeKinds,
                edgeKinds: edgeKinds,
                states: states,
                hasGraph: hasGraph,
                counts: counts,
                blocked: blocked,
                blockedByReason: blockedByReason,
                blockText: BLOCK_TEXT,
                gaps: gaps,
                chainText: hasGraph ? String(graph.chainText || '') : '',
                readLine: hasGraph ? String(line || '') : null,
                text: '来源链协议：' + tablesText + '；' + readText + blockedText + gapText
                    + (problems.length ? '**有 ' + String(problems.length) + ' 条问题**（见下）' : '；表自检与自等自证全部通过') + '。'
            };
        } catch (_e) { return null; }
    })();
    /* ── [v3.58.0 · 计划 O4] 会话世代栅栏面（**被挡下的旧会话回信**）──
     *   摆的是什么：当前世代号、被挡下的回信条数、以及每一条的（域 / 拒绝原因 / 中文文案 / 时刻）。
     *   与「App 消费面矩阵」的分工（两面常被混为一谈，是两个不同的问题）：
     *     矩阵说「哪些 App **接上了**平台面」（接线在场）；
     *     本面说「这些接线**真的挡下过谁**」（行为发生过）。
     *   三条纪律与全页一致：
     *     ① 只读：只调真源读出口 `sessionDropLog()`（它返回快照副本），本内核不自摸栅栏内部状态、
     *        也不自己再数一遍条数（数第二遍就是同一口径两份实现）；
     *     ② 不抛：读不到 / 抛错 ⇒ `ok:false` + 归因，不伪造一张空表；
     *     ③ 不猜：**账本在位但一条都没挡过 ⇒ 那是正常读数**（本轮没有跨会话回信），
     *        绝不能渲染成「栅栏没生效」—— 把「没有异常」谎报成「机制坏了」是本仓最忌的反向错读数。 */
    const sessionGate = (() => {
        try {
            const log = sessionDropLog();
            if (!log || typeof log !== 'object') return { ok: false, reason: 'gate-absent', epoch: null, count: 0, rows: [] };
            const rows = Array.isArray(log.rows) ? log.rows.map((r) => ({
                domain: String((r && r.domain) || 'unknown'),
                reason: String((r && r.reason) || 'unknown'),
                text: String((r && r.text) || ''),
                at: Number((r && r.at) || 0) || 0
            })) : [];
            return { ok: true, reason: 'ok', epoch: Number(log.epoch) || 0, count: rows.length, rows };
        } catch (_e) { return { ok: false, reason: 'gate-threw', epoch: null, count: 0, rows: [] }; }
    })();
    const scheduleFace = (() => {
        try {
            const bridgeSelf = scheduleBridgeSelfCheck();
            const ledgerSelf = scheduleLedgerSelfCheck();
            const problems = []
                .concat(Array.isArray(bridgeSelf && bridgeSelf.problems) ? bridgeSelf.problems.map(String) : [])
                .concat(Array.isArray(ledgerSelf && ledgerSelf.problems) ? ledgerSelf.problems.map(String) : []);
            const sources = Object.keys(SCHEDULE_SOURCES || {}).map((k) => {
                const reg = SCHEDULE_SOURCES[k] || {};
                return { source: String(k), label: String(reg.label || ''), timeBasis: String(reg.timeBasis || ''), deliver: String(reg.deliver || '') };
            });
            /* 从宿主读缓存（index.js 的 checkCalendarScheduleReminders 投递后写入；未跑即 null） */
            const w = hostWindow();
            const advice = (w && w.VirtualPhone) ? w.VirtualPhone._scheduleAdviceCache : null;
            const ledgerCache = (w && w.VirtualPhone) ? w.VirtualPhone._scheduleLedgerCache : null;
            const line = advice ? scheduleAdviceLine(advice) : null;
            const ledgerEntries = (ledgerCache && Array.isArray(ledgerCache.entries)) ? ledgerCache.entries : [];
            const delivered = ledgerEntries.filter((e) => e.state === 'delivered').length;
            const withdrawn = ledgerEntries.filter((e) => e.state === 'withdrawn').length;
            const gaps = (advice && Array.isArray(advice.gaps)) ? advice.gaps.map((g) => ({ source: String(g.source || ''), reason: String(g.reason || '') })) : [];
            return {
                ok: problems.length === 0,
                reason: 'ok',
                problems: problems,
                sources: sources,
                adviceLine: line,
                gaps: gaps,
                ledger: { total: ledgerEntries.length, delivered: delivered, withdrawn: withdrawn },
                text: '日程提醒协议：' + String(sources.length) + ' 个源（'
                    + sources.map((s) => s.label).join(' / ') + '）；'
                    + (line ? line.detail : '尚未取数')
                    + '；账本 ' + String(ledgerEntries.length) + ' 条（投递 ' + String(delivered) + ' · 撤回 ' + String(withdrawn) + '）'
                    + (problems.length ? '**有 ' + String(problems.length) + ' 条问题**' : '；表自检与账本自检全部通过') + '。'
            };
        } catch (_e) { return null; }
    })();
    /* [v3.68.0 · 拓展计划 X4] 财务总览协议面：与 scheduleFace 同范式——
     * 只读自检 + 来源登记表 + 宿主缓存读数 + 缺口。 */
    const financeFace = (() => {
        try {
            const sourceSelf = financeSourceSelfCheck();
            const ledgerSelf = financeLedgerSelfCheck();
            const problems = []
                .concat(Array.isArray(sourceSelf && sourceSelf.problems) ? sourceSelf.problems.map(String) : [])
                .concat(Array.isArray(ledgerSelf && ledgerSelf.problems) ? ledgerSelf.problems.map(String) : []);
            const sources = FINANCE_SOURCES.map((s) => ({
                source: String(s.source), label: String(s.label), currency: String(s.currency),
                certainty: String(s.certainty), openable: s.openable, ownerWrite: s.ownerWrite
            }));
            const w = hostWindow();
            const overview = (w && w.VirtualPhone) ? w.VirtualPhone._financeOverviewCache : null;
            const ledgerCache = (w && w.VirtualPhone) ? w.VirtualPhone._financeLedgerCache : null;
            const ledgerEntries = (ledgerCache && Array.isArray(ledgerCache.entries)) ? ledgerCache.entries : [];
            const committed = ledgerEntries.filter((e) => e.action === 'commit').length;
            const gaps = (overview && Array.isArray(overview.gaps)) ? overview.gaps.map((g) => ({ source: String(g.source || ''), reason: String(g.reason || '') })) : [];
            return {
                ok: problems.length === 0,
                reason: 'ok',
                problems: problems,
                sources: sources,
                readyCount: overview ? overview.readyCount : null,
                notOpenedCount: overview ? overview.notOpenedCount : null,
                gaps: gaps,
                ledger: { total: ledgerEntries.length, committed: committed, limit: FINANCE_LEDGER_LIMIT },
                text: '财务总览：' + String(sources.length) + ' 个来源（'
                    + sources.map((s) => s.label).join(' / ') + '）；'
                    + (overview ? String(overview.readyCount) + ' 就绪 · ' + String(overview.notOpenedCount) + ' 未打开' : '尚未取数')
                    + '；账本 ' + String(ledgerEntries.length) + ' 条（提交 ' + String(committed) + ' / 上限 ' + String(FINANCE_LEDGER_LIMIT) + '）'
                    + (problems.length ? '**有 ' + String(problems.length) + ' 条问题**' : '；表自检与账本自检全部通过') + '。'
            };
        } catch (_e) { return null; }
    })();
    /* [v3.87.0 · 拓展计划 R-X3] 财务提交向导协议面：与 financeFace 同范式——
     *   只读自检 + 四态表 + 宿主缓存读数（草稿/账本/预览）+ 缺口。
     *   ★ 本面与 financeFace 的读数**不是重复**：总览面量余额，本面量「建议 → 确认」这条路通不通。 */
    const financeCommitFace = (() => {
        try {
            const self = financeCommitSelfCheck();
            const problems = Array.isArray(self && self.problems) ? self.problems.map(String) : [];
            const states = FC_STATE_KEYS.map((k) => ({
                key: String(k), label: String(FC_STATES[k].label), text: String(FC_STATES[k].text),
            }));
            const w = hostWindow();
            const cache = (w && w.VirtualPhone && w.VirtualPhone._financeCommitCache) ? w.VirtualPhone._financeCommitCache : null;
            const draft = cache ? cache.draft : null;
            const ledgerRead = cache ? (cache.ledgerRead === true) : false;
            const preview = cache ? cache.preview : null;
            const ledgerEntries = (cache && Array.isArray(cache.ledger)) ? cache.ledger : [];
            const committed = ledgerEntries.filter((e) => e.action === 'commit').length;
            const hasDraft = !!(draft && draft.lines && draft.lines.length);
            const duplicate = !!(preview && preview.duplicate && preview.duplicate.isDuplicate);
            const stateKey = preview ? String(preview.state || '') : '';
            const line = cache ? String(cache.line || '') : fcSummaryLine(null);
            return {
                ok: problems.length === 0,
                reason: 'ok',
                problems: problems,
                states: states,
                draftPresent: hasDraft,
                draftLineCount: (draft && Array.isArray(draft.lines)) ? draft.lines.length : 0,
                draftOwnerWritable: draft ? (draft.ownerWritable === true) : null,
                ledgerRead: ledgerRead,
                ledger: { total: ledgerEntries.length, committed: committed },
                previewState: stateKey,
                previewStateLabel: stateKey ? String(FC_STATES[stateKey].label) : '',
                duplicate: duplicate,
                line: line,
                text: '财务提交：四态（' + states.map((x) => x.label).join(' / ') + '）；'
                    + (cache ? (hasDraft ? '草稿 ' + String((draft.lines || []).length) + ' 行 · 态 ' + String(stateKey || '—') : '这一轮没取到结算草稿') : '尚未取数')
                    + '；' + (ledgerRead ? '账本 ' + String(ledgerEntries.length) + ' 条（提交 ' + String(committed) + '）' : '账本读不到（**不是「没有提交」**）')
                    + (duplicate ? '；已提交过（幂等命中，不重复记账）' : '')
                    + (problems.length ? '**有 ' + String(problems.length) + ' 条问题**' : '；四态互不同值 / 幂等 / 多币种守卫自检全部通过') + '。'
            };
        } catch (_e) { return null; }
    })();
    /* [v3.89.0 · 拓展计划 R-X5] 声明式工作流协议面：与 financeCommitFace / resumeWorkbenchFace 同范式——
     *   只读自检 + 九态表 + 三档权限 + 宿主缓存读数（流程 / 运行台账 / 上次运行）+ 每步 owner。
     *   ★ 与 R-X1..R-X4 四张卡分工：那四张各答「某一面的读数对不对」，本卡答
     *     「把几步串成一条流水这条路通不通（默认 dry-run / 幂等 / 不执行任意脚本）」。 */
    const workflowFace = (() => {
        try {
            const self = workflowSelfCheck();
            const problems = Array.isArray(self && self.problems) ? self.problems.map(String) : [];
            const states = WF_STATE_KEYS.map((k) => ({
                key: String(k), label: String(WF_STATES[k].label), text: wfStateText(k),
            }));
            const levels = WF_LEVEL_KEYS.map((k) => ({
                key: String(k), label: String(WF_LEVELS[k].label), writes: WF_LEVELS[k].writes === true,
            }));
            const w = hostWindow();
            const vp = (w && w.VirtualPhone) ? w.VirtualPhone : null;
            const cache = vp ? (vp._workflow || null) : null;
            const runs = (cache && cache.runs) ? cache.runs : null;
            const runReadable = !!(runs && runs.readable === true);
            const runCount = runReadable ? (runs.entries || []).length : null;
            const flows = (cache && Array.isArray(cache.flows)) ? cache.flows : [];
            const lastRun = (cache && cache.run) ? cache.run : null;
            const blocked = flows.filter((f) => f.blocked === true).length;
            const line = vp ? String(vp._workflowLine || '') : '';
            let head = '尚未取数';
            if (cache) {
                head = runReadable
                    ? ('流程 ' + String(flows.length) + ' 条 · 运行台账 ' + String(runCount) + ' 条'
                        + (blocked ? (' · 有 ' + String(blocked) + ' 条开不了工') : ''))
                    : ('流程 ' + String(flows.length) + ' 条 · 运行台账**读不到**（**不是「没跑过」**）');
            }
            return {
                ok: problems.length === 0,
                reason: 'ok',
                problems: problems,
                states: states,
                levels: levels,
                levelLine: wfLevelLine(),
                flows: flows.map((f) => ({
                    id: String(f.id || ''), label: String(f.label || ''),
                    blocked: f.blocked === true, needsConfirm: f.needsConfirm === true,
                    problems: Array.isArray(f.problems) ? f.problems.map(String) : [],
                    steps: Array.isArray(f.steps) ? f.steps.map((st) => ({
                        id: String(st.id || ''), label: String(st.label || ''),
                        level: String(st.level || ''), writes: st.writes === true,
                        owner: String(st.owner || ''), out: String(st.out || ''),
                    })) : [],
                })),
                runReadable: cache ? runReadable : null,
                stepsMax: WF_STEPS_MAX,
                runs: { total: runCount, unreadable: cache ? !runReadable : null },
                lastRun: lastRun ? { flowId: String(lastRun.flowId || ''), state: String(lastRun.state || '') } : null,
                line: line,
                text: '声明式工作流：九态（' + states.map((x) => x.label).join(' / ') + '）；'
                    + '权限三档（' + wfLevelLine() + '）；'
                    + (cache ? (head + (lastRun ? ('；上次运行 ' + String(lastRun.flowId) + ' · ' + String(lastRun.state)) : '；还没跑过任何一条')) : '尚未取数')
                    + (blocked ? '；有 ' + String(blocked) + ' 条开不了工' : '')
                    + (problems.length ? '**有 ' + String(problems.length) + ' 条问题**' : '；九态互不同值 / 默认 dry-run / 幂等 / 不执行任意脚本自检全部通过') + '。'
            };
        } catch (_e) { return null; }
    })();

    /* [第三期 R3-O3] 群聊节奏面:内核自检 + 三态归因词 + 上限读数 + 默认样本跑一遍。
     *   与 workflowFace 同族:本仓一切纯函数面的可见出口就在这里 —— 没有这一个消费点,
     *   内核就只剩「写了没人用」。
     *   本卡只读**内核**的自检与常量;不读存储、不读聊天消息(模型侧的真实读数在 wechat 那一层)。 */
    const groupPaceFace = (() => {
        try {
            const self = groupPaceSelfCheck();
            const problems = Array.isArray(self && self.problems) ? self.problems.map(String) : [];
            const reasons = Object.keys(GROUP_PACE_REASONS).map((k) => ({
                key: String(k), text: String(GROUP_PACE_REASONS[k]),
            }));
            const privacy = Object.keys(GROUP_PACE_PRIVACY).map((k) => ({
                key: String(k), need: GROUP_PACE_PRIVACY[k], label: GROUP_PACE_TIERS[GROUP_PACE_PRIVACY[k]] || '',
            }));
            /* 样本跑一遍:验证内核在**空历史**与**读不到历史**两种情形下不同形 */
            const sample = planGroupPace({
                members: [{ name: 'A' }, { name: 'B' }, { name: 'C' }],
                history: [], topic: '样本'
            });
            const noFace = planGroupPace({ members: [{ name: 'A' }] });
            const distinct = (sample.reason === 'ok' || sample.reason === 'all-cooled' || sample.reason === 'no-eligible');
            let head = '尚未取数';
            if (!problems.length) {
                head = distinct
                    ? ('空历史可判(台面 ' + String(sample.speakers.length) + ' 人) · 读不到历史报 ' + String(noFace.reason))
                    : '内核自检过而样本归因不对形';
            }
            return {
                ok: problems.length === 0 && distinct,
                reason: problems.length ? 'self-check' : (distinct ? 'ok' : 'sample-shape'),
                problems: problems,
                reasons: reasons,
                privacy: privacy,
                privacyReasons: Object.keys(GROUP_PACE_PRIVACY_REASONS).map((k) => ({
                    key: String(k), text: String(GROUP_PACE_PRIVACY_REASONS[k]),
                })),
                tiers: GROUP_PACE_TIERS.slice(),
                limits: {
                    coolWindow: GROUP_PACE_LIMITS.coolWindow,
                    coolPenalty: GROUP_PACE_LIMITS.coolPenalty,
                    topicBonus: GROUP_PACE_LIMITS.topicBonus,
                    repeatPenalty: GROUP_PACE_LIMITS.repeatPenalty,
                    maxSpeakers: GROUP_PACE_LIMITS.maxSpeakers,
                    minHistory: GROUP_PACE_LIMITS.minHistory,
                },
                sample: {
                    reason: String(sample.reason || ''),
                    speakers: Array.isArray(sample.speakers) ? sample.speakers.map((m) => String((m && m.name) || '')) : [],
                    silent: sample.silent === true,
                },
                noFace: { reason: String(noFace.reason || ''), ok: noFace.ok === true },
                line: groupPaceLine(sample),
                text: '群聊节奏(第三期 R3-O3):冷却窗 ' + String(GROUP_PACE_LIMITS.coolWindow)
                    + ' 条 / 未接话题加权 ' + String(GROUP_PACE_LIMITS.topicBonus)
                    + ' / 已接过降权 ' + String(GROUP_PACE_LIMITS.repeatPenalty)
                    + ';四态私密度(' + privacy.map((x) => x.key).join(' / ') + ');'
                    + '允许沉默(没人够格时不硬塞)。',
            };
        } catch (e) {
            return { ok: false, reason: 'thrown', problems: [String(e && e.message || e)], line: '' };
        }
    })();

    /* [第三期 R3-X5] 人物关系回忆册面:内核自检 + 三份归属的人读字样
     *   + 七类纪念页素材 + 上游转折面的五态 + 一个样本跑一遍。
     *   与 groupPaceFace 同族:本仓一切纯函数面的可见出口就在这里。
     *   本卡只读**内核**与**上游读面**;不读本仓存储。 */
    const relationAlbumFace = (() => {
        try {
            const self = relationAlbumSelfCheck();
            const problems = Array.isArray(self && self.problems) ? self.problems.map(String) : [];
            const scopes = Object.keys(ALBUM_SCOPES).map((k) => ({
                key: String(ALBUM_SCOPES[k]), text: String(ALBUM_SCOPE_TEXT[ALBUM_SCOPES[k]] || ''),
            }));
            const kinds = Object.keys(ALBUM_KINDS).map((k) => ({
                key: String(k), label: String(ALBUM_KINDS[k].label),
            }));
            const states = Object.keys(RELATION_ALBUM_REASONS).map((k) => ({
                key: String(k), text: String(RELATION_ALBUM_REASONS[k]),
            }));
            const upstream = (() => { try { return readRelationHistory(null, {}); } catch (_e) { return null; } })();

    /* [第三期 R3-X3] 约会可玩流程面:五步台面 + 五态 + 八词归因
     *   + 一个样本跑一遍(验证「到场必须等人证」与「没互动不给回顾」两条硬口径)。
     *   与 relationAlbumFace 同族:本仓一切纯函数面的可见出口就在这里。 */

            const sample = buildRelationAlbum({
                subject: { id: 'u', name: '样本' },
                events: [
                    { id: 's1', kind: 'firstMeet', present: ['u', 'B'], floor: 1 },
                    { id: 's2', kind: 'gift', with: { id: 'B' }, present: ['B'], floor: 2 },
                ],
                upstream: upstream,
            });
            const distinct = sample.counts.shared === 1 && sample.counts.onesided === 1;
            let head = '尚未取数';
            if (!problems.length) {
                head = distinct
                    ? ('样本可判(共同 ' + String(sample.counts.shared) + ' / 单方 ' + String(sample.counts.onesided)
                        + ') · 上游转折面 ' + String(upstream ? upstream.state : 'unusable'))
                    : '内核自检过而样本归属不对形';
            }
            return {
                ok: problems.length === 0 && distinct,
                reason: problems.length ? 'self-check' : (distinct ? 'ok' : 'sample-shape'),
                problems: problems,
                scopes: scopes,
                kinds: kinds,
                states: states,
                limits: { entries: ALBUM_LIMITS.entries, turns: ALBUM_LIMITS.turns, label: ALBUM_LIMITS.label },
                sample: {
                    state: String(sample.state || ''), reason: String(sample.reason || ''),
                    shared: sample.counts.shared, onesided: sample.counts.onesided,
                    hearsay: sample.counts.hearsay, revoked: sample.counts.revoked, pairs: sample.counts.pairs,
                },
                upstream: {
                    state: String(upstream ? upstream.state : 'unusable'),
                    reason: String(upstream ? upstream.reason : 'unusable'),
                    pairs: Array.isArray(upstream && upstream.pairs) ? upstream.pairs.length : 0,
                },
                line: relationAlbumLine(sample),
                text: '人物回忆册(第三期 R3-X5):三份归属不得合并('
                    + scopes.map((x) => x.text).join(' / ') + ');七类素材('
                    + kinds.map((x) => x.label).join(' / ') + ');'
                    + '转折直接用上游 relationHistory 的产物,不在本仓重算;'
                    + '撤回的事件不进册。',
            };
        } catch (e) {
            return { ok: false, reason: 'thrown', problems: [String(e && e.message || e)], line: '' };
        }
    })();

    const datePlayFace = (() => {
        try {
            const self = datePlaybookSelfCheck();
            const problems = Array.isArray(self && self.problems) ? self.problems.map(String) : [];
            const steps = PLAY_STEPS.map((k) => ({ key: String(k), label: String(PLAY_STEP_TEXT[k] || '') }));
            const states = Object.keys(PLAY_STATES).map((k) => ({
                key: String(PLAY_STATES[k]), label: String(PLAY_REASONS[PLAY_STATES[k]] || ''),
            }));
            const reasons = Object.keys(PLAY_REASONS).map((k) => ({
                key: String(k), text: String(PLAY_REASONS[k]),
            }));
            const c = { id: 'sample', actor: 'A', with: 'B', content: '样本约会', status: 'confirmed', dateKey: '2026-01-01', time: '19:00', place: 'P' };
            const sample = buildDatePlaybook({ commitment: c, currentFloor: 10 });
            const withProof = buildDatePlaybook({ commitment: c, currentFloor: 10, marks: {
                prepare: { floor: 5, eventKey: 'e1' }, depart: { floor: 6, eventKey: 'e2' } } });
            const rolled = buildDatePlaybook({ commitment: c, currentFloor: 3, marks: { prepare: { floor: 5, eventKey: 'e1' } } });
            const arr = sample.steps.find((x) => x.key === 'arrive');
            const distinct = arr && arr.state === PLAY_STATES.NEEDS_EVIDENCE
                && Array.isArray(rolled.steps) && rolled.steps.some((x) => x.state === PLAY_STATES.STALE)
                && !sample.draft;
            let head = '尚未取数';
            if (!problems.length) {
                head = distinct
                    ? ('五步台面可算(当前能做 ' + String(sample.ready || '无') + ' · 到场 ' + String(arr.state) + ')')
                    : '内核自检过而样本形态不对';
            }
            return {
                ok: problems.length === 0 && distinct,
                reason: problems.length ? 'self-check' : (distinct ? 'ok' : 'sample-shape'),
                problems: problems,
                steps: steps,
                states: states,
                reasons: reasons,
                limits: { steps: PLAY_LIMITS.steps, todoItems: PLAY_LIMITS.todoItems,
                    invitationChars: PLAY_LIMITS.invitationChars, draftChars: PLAY_LIMITS.draftChars },
                sample: {
                    ready: String(sample.ready || ''),
                    arriveState: String(arr ? arr.state : ''),
                    withProofReady: String(withProof.ready || ''),
                    rolledStale: rolled.steps.filter((x) => x.state === PLAY_STATES.STALE).length,
                    hasDraft: !!sample.draft,
                },
                line: datePlaybookLine(sample),
                text: '约会可玩流程(第三期 R3-X3):五步('
                    + steps.map((x) => x.label).join(' → ') + ');到场必须等人证'
                    + '(正文或用户确认)——到点了就当到了是把时间当成了事实;'
                    + '回档后未来步骤作废;用剧情时钟不用现实闹钟。',
            };
        } catch (e) {
            return { ok: false, reason: 'thrown', problems: [String(e && e.message || e)], line: '' };
        }
    })();


    /* [v3.90.0 · 拓展计划 R-X6] 创作工作台协议面：与 workflowFace 同范式 ——
     *   五类素材状态 / 四类检查行 / 目标 owner 表 / 发布台账三态。
     *   ★ 与 R-X5 那张卡的分工：那张答「把几步串成流水这条路通不通」，
     *     本卡答「把一个素材发到一个 App 这条路通不通（谁检查、谁落账、谁真写）」。 */
    const creationWorkbenchFace = (() => {
        try {
            const self = cwSelfCheck('');
            const problems = Array.isArray(self && self.problems) ? self.problems.map(String) : [];
            const kinds = CW_KINDS.map((k) => ({
                key: k.key, label: k.label, publishable: k.publishable === true, acceptsKey: String(k.acceptsKey || ''),
            }));
            const checks = CW_CHECK_CODES.map((c) => ({ code: c.code, level: c.level, label: c.label }));
            const steps = CW_STEPS.map((st) => ({ id: st.id, label: st.label, level: st.level, writes: st.writes === true, line: cwStepLine(st) }));
            const owners = Object.keys(CW_TARGET_OWNERS).map((t) => ({
                target: t, owner: CW_TARGET_OWNERS[t].owner, what: CW_TARGET_OWNERS[t].ownerWhat,
            }));
            const w = hostWindow();
            const vp = (w && w.VirtualPhone) ? w.VirtualPhone : null;
            const cache = vp ? (vp._creationWorkbench || null) : null;
            const mats = (cache && cache.materials) ? cache.materials : null;
            const items = (mats && Array.isArray(mats.items)) ? mats.items : [];
            const states = (mats && Array.isArray(mats.states)) ? mats.states : [];
            const unreadable = (mats && Array.isArray(mats.unreadable)) ? mats.unreadable : [];
            const pub = (cache && cache.published) ? cache.published : null;
            const pubReadable = !!(pub && pub.readable === true);
            const plan = (cache && cache.plan) ? cache.plan : null;
            let head = '尚未取数';
            if (cache && mats) {
                head = mats.readable
                    ? ('素材 ' + String(items.length) + ' 条（认不出 ' + String(mats.dropped || 0) + ' 条）')
                    : ('有 ' + String(unreadable.length) + ' 类清单**读不到**（**不是「没有素材」**）');
                head += pubReadable
                    ? (' · 已发布台账 ' + String((pub.entries || []).length) + ' 条')
                    : ' · 已发布台账**读不到**（**不是「没发过」**）';
            }
            return {
                ok: problems.length === 0,
                reason: 'ok',
                problems: problems,
                kinds: kinds,
                checks: checks,
                checksLine: checks.map((c) => c.label).join(' / '),
                steps: steps,
                owners: owners,
                states: states,
                materials: {
                    readable: mats ? mats.readable === true : null,
                    count: mats ? items.length : null,
                    dropped: mats ? (mats.dropped || 0) : null,
                    unreadable: unreadable,
                    items: items.map((it) => ({
                        ref: String(it.ref || ''), kind: String(it.kind || ''), label: String(it.label || ''),
                        source: String(it.source || ''), sourceId: String(it.sourceId || ''),
                        version: it.version || 0, present: it.present === true,
                        linkOk: it.linkOk !== false,
                        publishable: it.publishable === true,
                    })),
                },
                targets: (cache && Array.isArray(cache.targets)) ? cache.targets.map((t) => ({
                    target: String(t.target || ''), label: String(t.label || ''),
                    owner: String(t.owner || ''), selectable: !!t.owner,
                })) : [],
                published: {
                    readable: cache ? pubReadable : null,
                    count: cache && pubReadable ? (pub.entries || []).length : null,
                    unreadable: cache ? !pubReadable : null,
                },
                planBlocked: plan ? plan.blocked === true : null,
                planLine: plan ? cwPlanLine(plan) : '',
                planBlockers: plan ? (plan.blockers || []).map((b) => String(b.note || b.code)) : [],
                line: head,
                text: '创作工作台：五类素材（' + kinds.map((k) => k.label).join(' / ') + '）；'
                    + '四类检查（' + checks.map((c) => c.label).join(' / ') + '）；'
                    + '目标 owner ' + String(owners.length) + ' 个；'
                    + (cache ? head : '尚未取数')
                    + (plan ? ('；计划 ' + cwPlanLine(plan)) : '')
                    + (problems.length ? '**有 ' + String(problems.length) + ' 条问题**' : '；五类互不同形 / 默认 dry-run / 发布只委托真源 owner / 幂等不复制第二个状态源自检全部通过') + '。'
            };
        } catch (_e) { return null; }
    })();
    /* [v3.91.0 · 拓展计划 R-X7] 本地备份与恢复协议面：与 creationWorkbenchFace 同范式 ——
     *   范围四维 / 两个分面 / 迁移表 / 键枚举三态 / 台账三态 / 包体与计划读数。
     *   ★ 与 R-X5 / R-X6 两张卡的分工：那两张分别答「几步串成一条路」与「一个素材发到一个 App」，
     *     本卡答「把这一整部手机搬走这条路通不通（范围 / 身份 / 迁移 / 幂等 / 撤销）」。 */
    const backupFace = (() => {
        try {
            const self = backupSelfCheck();
            const problems = Array.isArray(self && self.problems) ? self.problems.map(String) : [];
            const dims = BACKUP_DIMENSIONS.map((d) => ({ key: d.key, label: d.label, note: d.note }));
            const scopes = BACKUP_SCOPE_KEYS.map((k) => ({ key: k, label: BACKUP_SCOPES[k].label, note: BACKUP_SCOPES[k].note }));
            const migrations = BACKUP_MIGRATIONS.map((m) => ({ from: m.from, to: m.to, why: m.why }));
            const w = hostWindow();
            const vp = (w && w.VirtualPhone) ? w.VirtualPhone : null;
            const cache = vp ? (vp._backup || null) : null;
            const keys = (cache && cache.keys) ? cache.keys : null;
            const enu = keys ? (keys.readable === true) : null;
            const led = (cache && cache.ledger) ? cache.ledger : null;
            const ledReadable = led ? (led.readable === true) : null;
            const plan = (cache && cache.plan) ? cache.plan : null;
            let head = '尚未取数';
            if (cache && keys) {
                head = enu
                    ? ('键面：会话面 ' + String((keys.chat || []).length) + ' · 全局面 ' + String((keys.global || []).length))
                    : ('键枚举**读不到**（' + String(keys.why || '') + '）—— **不是「没有数据」**');
                head += ledReadable
                    ? (' · 台账 ' + String((led.entries || []).length) + ' 条')
                    : ' · 台账**读不到**（**不是「没备份过」**）';
            }
            const entryStates = Object.keys(BACKUP_ENTRY_STATES).map((k) => BACKUP_ENTRY_STATES[k]);
            return {
                ok: problems.length === 0,
                reason: 'ok',
                problems: problems,
                dims: dims,
                dimLine: dims.map((d) => d.label).join(' / '),
                scopes: scopes,
                migrations: migrations,
                migrationLine: migrations.map((m) => ('v' + String(m.from) + '→v' + String(m.to))).join(' / '),
                schema: BACKUP_SCHEMA_VERSION,
                entryStates: entryStates,
                keys: {
                    readable: cache ? enu : null,
                    chat: keys ? (keys.chat || []).length : null,
                    global: keys ? (keys.global || []).length : null,
                    why: keys ? String(keys.why || '') : '',
                },
                ledger: {
                    readable: cache ? ledReadable : null,
                    count: cache && ledReadable ? (led.entries || []).length : null,
                    unreadable: cache ? !ledReadable : null,
                },
                packLine: (cache && cache.pack) ? backupPackLine(cache.pack) : '',
                planLine: plan ? backupPlanLine(plan, (cache && cache.commit) ? cache.commit : null) : '',
                planTotals: plan ? plan.totals : null,
                undoCount: (cache && cache.undo && cache.undo.count) ? cache.undo.count : 0,
                line: head,
                text: '本地备份：范围四维（' + dims.map((d) => d.label).join(' / ') + '）；'
                    + '两个分面（' + scopes.map((sc) => sc.label).join(' / ') + '）；'
                    + '迁移 ' + String(migrations.length) + ' 步（当前 v' + String(BACKUP_SCHEMA_VERSION) + '）；'
                    + (cache ? head : '尚未取数')
                    + (plan ? ('；导入计划 ' + backupPlanLine(plan, null)) : '')
                    + (problems.length ? '**有 ' + String(problems.length) + ' 条问题**' : '；四维取交集 / 分面不互换 / 老包明确迁移或拒 / 重复导入幂等 / 导入前不改现有数据自检全部通过') + '。'
            };
        } catch (_e) { return null; }
    })();
    /* [v3.92.0 · 拓展计划 R-X8] 宿主与能力健康协议面：与 backupFace 同范式 ——
     *   只读自检 + 六项能力四态行 + 设备身份读数（本机 / 宿主 / 上游）+ 零写入证据。
     *   ★ 读数**只从咽喉那一份缓存读**（`vp._caphealth`），本内核不自己采观测 ——
     *     再采一份就是「同一读数的两个来源必然漂移」。缓存不在就如实报「尚未取数」。 */
    const capHealthFace = (() => {
        try {
            const self = capHealthSelfCheck();
            const problems = Array.isArray(self && self.problems) ? self.problems.map(String) : [];
            const w = hostWindow();
            const vp = (w && w.VirtualPhone) ? w.VirtualPhone : null;
            const cache = vp ? (vp._caphealth || null) : null;
            const summary = (cache && cache.summary) ? cache.summary : null;
            const notice = (cache && cache.notice) ? cache.notice : null;
            const rows = (summary && Array.isArray(summary.rows)) ? summary.rows.map((r) => ({
                id: String(r.id || ''),
                label: String(r.label || CAPABILITY_LABELS[r.id] || r.id || ''),
                state: String(r.state || ''),
                stateText: String(r.stateText || CH_STATE_TEXT[r.state] || ''),
                probe: String(r.probe || ''),
                why: String(r.why || ''),
                fallbacks: Array.isArray(r.fallbacks) ? r.fallbacks.slice() : [],
            })) : [];
            const counts = (summary && summary.counts) ? summary.counts : null;
            /* 「面缺席」与「尚未取数」必须分开：前者是咽喉没挂（本层读不出），
             *   后者是挂了但那一轮还没跑。压成一态就是本仓最贵的那类错读数。 */
            const linked = !!(vp && typeof vp.capHealthFace === 'function');
            const head = !linked
                ? '能力体检读数口不在位（咽喉未挂）—— **不是「六项都不可用」**'
                : (cache
                    ? (summary ? String(summary.line || '') : '读数在但汇总面读不出')
                    : '尚未取数（能力体检那一路还没跑过）');
            return {
                ok: problems.length === 0,
                reason: 'ok',
                problems: problems,
                linked: linked,
                cacheReadable: !!cache,
                counts: counts,
                total: summary ? summary.total : CAPABILITY_IDS.length,
                rows: rows,
                hostVersion: cache ? String(cache.hostVersion || '') : '',
                hostLine: cache ? String(cache.hostVersionText || '') : '',
                crossLine: notice ? String(notice.line || '') : '',
                crossStale: !!(notice && notice.stale),
                crossMissing: (notice && Array.isArray(notice.missing)) ? notice.missing.slice() : [],
                crossOutdated: (notice && Array.isArray(notice.outdated)) ? notice.outdated.slice() : [],
                writes: cache ? numOrNull(cache.writes) : null,
                states: 4,
                capabilities: CAPABILITY_IDS.length,
                line: head,
                text: '能力体检：四态（' + ['ok', 'partial', 'unavailable', 'unverified'].map((k) => CH_STATE_TEXT[k]).join(' / ') + '）；'
                    + '六项能力（' + CAPABILITY_IDS.map((k) => CAPABILITY_LABELS[k]).join(' / ') + '）；'
                    + head
                    + (notice ? ('；' + String(notice.line || '')) : '')
                    + (problems.length ? '**有 ' + String(problems.length) + ' 条问题**' : '；四态不同形 / 接口存在不报成服务可用 / 检测零写入零模型调用自检全部通过') + '。'
            };
        } catch (_e) { return null; }
    })();
    /* [v3.88.0 · 拓展计划 R-X4] 跳项目续玩工作台协议面：与 financeCommitFace 同范式——
     *   只读自检 + 三态表 + 宿主缓存读数（选中项 / 清单 / 影响范围）+ 缺口。
     *   ★ 与既有受控恢复交接面分工：那张答「这一次恢复的预检过了没有」，本面答「跳项目续玩这条路通不通」。 */
    const resumeWorkbenchFace = (() => {
        try {
            const self = resumeWorkbenchSelfCheck();
            const problems = Array.isArray(self && self.problems) ? self.problems.map(String) : [];
            const stateKeys = Object.keys(RW_PROJECT_STATES);
            const states = stateKeys.map((k) => ({
                key: String(RW_PROJECT_STATES[k]),
                label: String(RW_STATE_LABELS[RW_PROJECT_STATES[k]] || ''),
            }));
            const w = hostWindow();
            const vp = (w && w.VirtualPhone) ? w.VirtualPhone : null;
            const cache = vp ? (vp._resumeWorkbench || null) : null;
            const stateKey = cache ? String(cache.state || '') : '';
            const proj = (cache && cache.project) ? cache.project : null;
            const impact = (cache && cache.impact) ? cache.impact : null;
            const chars = (cache && Array.isArray(cache.characters)) ? cache.characters : [];
            const gaps = (cache && Array.isArray(cache.gaps)) ? cache.gaps : [];
            const conflicts = (cache && Array.isArray(cache.conflicts)) ? cache.conflicts : [];
            const line = vp ? String(vp._resumeWorkbenchLine || '') : '';
            const openItems = impact ? numOrNull(impact.openItems) : null;
            const lastFloor = impact ? numOrNull(impact.lastFloor) : null;
            let head = '尚未取数';
            if (cache) {
                if (stateKey === String(RW_PROJECT_STATES.NO_SELECTION)) head = '尚未选择项目 —— 维持会话隔离（**不是**「没有作品」）';
                else if (stateKey === String(RW_PROJECT_STATES.UNREADABLE)) head = '项目清单读不到（**不是**「没有作品」）';
                else head = '《' + String((proj && (proj.title || proj.projectId)) || '—') + '》 · 未了 ' + String(openItems === null ? '—' : openItems)
                    + ' · 角色 ' + String(chars.length)
                    + ' · 停点 ' + (lastFloor === null ? '未记录' : ('第 ' + String(lastFloor) + ' 楼'))
                    + ' · ' + (cache.canRestore === true ? '可请求恢复' : '不可恢复');
            }
            return {
                ok: problems.length === 0,
                reason: 'ok',
                problems: problems,
                states: states,
                stateKey: stateKey,
                stateLabel: stateKey ? String(RW_STATE_LABELS[stateKey] || '') : '',
                listReadable: cache ? (cache.listReadable === true) : null,
                projectPresent: !!proj,
                projectCount: cache ? numOrNull(cache.projectCount) : null,
                characterCount: chars.length,
                openItems: openItems,
                lastFloor: lastFloor,
                gapCount: gaps.length,
                conflictCount: conflicts.length,
                canDraft: cache ? (cache.canDraft === true) : false,
                canRestore: cache ? (cache.canRestore === true) : false,
                levelCount: (cache && Array.isArray(cache.levels)) ? cache.levels.length : 0,
                line: line,
                text: '续玩工作台：三态（' + states.map((x) => x.label).join(' / ') + '）；'
                    + head
                    + (cache && gaps.length ? '；缺面 ' + String(gaps.length) : '')
                    + (cache && conflicts.length ? '；冲突 ' + String(conflicts.length) : '')
                    + (problems.length ? '**有 ' + String(problems.length) + ' 条问题**' : '；三态互不同形 / 同名不合并 / 旧回信拦截自检全部通过') + '。'
            };
        } catch (_e) { return null; }
    })();
    /* [v3.69.0 · 拓展计划 X5] 社媒知情边界协议面：与 financeFace 同范式——
     * 只读自检 + 知情账本状态 + 宿主缓存读数 + 缺口。 */
    const knowledgeBridgeFace = (() => {
        try {
            const self = knowledgeSelfCheck();
            const problems = Array.isArray(self && self.problems) ? self.problems.map(String) : [];
            const w = hostWindow();
            const ledgerCache = (w && w.VirtualPhone) ? w.VirtualPhone._knowledgeLedgerCache : null;
            const ledgerEntries = (ledgerCache && Array.isArray(ledgerCache.entries)) ? ledgerCache.entries : [];
            const active = ledgerEntries.filter((e) => e.state === 'active').length;
            const stale = ledgerEntries.filter((e) => e.state === 'stale').length;
            return {
                ok: problems.length === 0,
                reason: 'ok',
                problems: problems,
                ledger: { total: ledgerEntries.length, active: active, stale: stale, limit: KNOWLEDGE_LEDGER_LIMIT },
                text: '社媒知情边界：知情账本 ' + String(ledgerEntries.length) + ' 条（活跃 '
                    + String(active) + ' · 陈旧 ' + String(stale) + ' / 上限 ' + String(KNOWLEDGE_LEDGER_LIMIT) + '）'
                    + (problems.length ? '**有 ' + String(problems.length) + ' 条问题**' : '；表自检全部通过') + '。'
            };
        } catch (_e) { return null; }
    })();
    /* [v3.70.0 · 拓展计划 X6] 创作素材到发布草稿协议面：与 knowledgeBridgeFace 同范式。 */
    const creationFace = (() => {
        try {
            const self = creationSelfCheck();
            const problems = Array.isArray(self && self.problems) ? self.problems.map(String) : [];
            const w = hostWindow();
            const ledgerCache = (w && w.VirtualPhone) ? w.VirtualPhone._creationLedgerCache : null;
            const ledgerEntries = (ledgerCache && Array.isArray(ledgerCache.entries)) ? ledgerCache.entries : [];
            const draft = ledgerEntries.filter((e) => e.status === 'draft').length;
            const published = ledgerEntries.filter((e) => e.status === 'published').length;
            return {
                ok: problems.length === 0,
                reason: 'ok',
                problems: problems,
                ledger: { total: ledgerEntries.length, draft: draft, published: published, limit: CREATION_LEDGER_LIMIT },
                text: '创作草稿：来源 8 · 目标 6；账本 ' + String(ledgerEntries.length) + ' 条（草稿 '
                    + String(draft) + ' · 已发布 ' + String(published) + ' / 上限 ' + String(CREATION_LEDGER_LIMIT) + '）'
                    + (problems.length ? '**有 ' + String(problems.length) + ' 条问题**' : '；表自检全部通过') + '。'
            };
        } catch (_e) { return null; }
    })();
    const characterSlotFace = (() => {
        try {
            const self = characterSlotSelfCheck();
            const problems = Array.isArray(self && self.problems) ? self.problems.map(String) : [];
            const w = hostWindow();
            const ledgerCache = (w && w.VirtualPhone) ? w.VirtualPhone._imageReceiptLedgerCache : null;
            const ledgerEntries = (ledgerCache && Array.isArray(ledgerCache.entries)) ? ledgerCache.entries : [];
            const pending = ledgerEntries.filter((e) => e.status === 'pending').length;
            const completed = ledgerEntries.filter((e) => e.status === 'completed').length;
            return {
                ok: problems.length === 0,
                reason: 'ok',
                problems: problems,
                ledger: { total: ledgerEntries.length, pending: pending, completed: completed, limit: IMAGE_RECEIPT_LEDGER_LIMIT },
                text: '多角色生图：槽位上限 6；回执账本 ' + String(ledgerEntries.length) + ' 条（待出 '
                    + String(pending) + ' · 已完成 ' + String(completed) + ' / 上限 ' + String(IMAGE_RECEIPT_LEDGER_LIMIT) + '）'
                    + (problems.length ? '**有 ' + String(problems.length) + ' 条问题**' : '；表自检全部通过') + '。'
            };
        } catch (_e) { return null; }
    })();
    /* [v3.82.0 · B 清单] 写作面：八张卡的结构面读数（每张自带一行活读数）。
     *  取不到一律 null（与其余面同纪律：**不伪造**）。 */
    const craftFace = (() => {
        try {
            const faces = craftFaces();
            const problems = [];
            for (const f of faces) {
                /* 取数一律走全仓唯一口径 `numOrNull`（不得写 `Number.isFinite(Number(x))` ——
                 *  那不是「更宽松」，而是把 null/''/[] 全读成 0，属本仓点名的弱口径形态）。 */
                if (!f || !f.line || numOrNull(f.rows) === null) {
                    problems.push('写作面读数缺失：' + String(f && f.id));
                }
            }
            return {
                ok: problems.length === 0,
                reason: 'ok',
                problems: problems,
                cards: faces.map((f) => ({ id: f.id, label: f.label, rows: f.rows, kinds: f.kinds, line: f.line })),
                text: craftLine(faces) + (problems.length ? '**有 ' + String(problems.length) + ' 条问题**' : '；八张卡全部给出活读数')
            };
        } catch (_e) { return null; }
    })();
    /* [v3.83.0 · 计划 R-O7] 诊断处置面：把各面**已经取到的读数**翻成五态处置。
     *  为什么在这里做而不在视图里：本仓纪律 —— 视图纯渲染，一切结论由内核给出；
     *  且「处置」必须与读数**同一次取数**（分两次取会读到不同的现场）。
     *  这里不做任何新的 IO，只把上面已取到的 face 读数当输入。 */
    const disposalFace = (() => {
        try {
            const self = codeTableSelfCheck(CODE_TABLE);
            const items = [];
            /* ① 续玩交接：预检三态 → 处置（有真实回执才报失败，没跑过一律 unknown）。 */
            (() => {
                const face = handoff && typeof handoff === 'object' ? handoff : null;
                if (!face) {
                    items.push(buildDisposal({
                        domain: 'resume-handoff', symptom: 'precheck-blocked', present: false,
                        action: { appId: 'diagnose' }
                    }));
                    return;
                }
                const pre = face.precheck || face.pre || null;
                const state = String((pre && pre.state) || '');
                if (!state) {
                    items.push(buildDisposal({ domain: 'resume-handoff', symptom: 'epoch-stale', unknown: true, reason: '未跑过预检' }));
                    return;
                }
                if (state === 'unusable' || state === 'blocked') {
                    items.push(buildDisposal({
                        domain: 'resume-handoff', symptom: 'precheck-blocked', failed: true,
                        stage: '预检', scope: '受控恢复交接（回档前的可测性）',
                        retry: true, hostSwitch: false, needConfirm: true,
                        action: { appId: 'diagnose' }, reason: String(pre.why || '')
                    }));
                    return;
                }
                items.push(buildDisposal({ domain: 'resume-handoff', symptom: 'readback-mismatch' }));
            })();
            /* ② 注入面：两种「0 块」不同处置（候选空 ⇒ 查召回；全被裁 ⇒ 调预算）。 */
            (() => {
                const inj = (typeof injection === 'object' && injection) ? injection : null;
                if (!inj || inj.reason !== 'ready') {
                    items.push(buildDisposal({ domain: 'injection', symptom: 'candidates-empty', present: inj ? true : false, unknown: !!inj }));
                    return;
                }
                if (inj.verdict === 'all-dropped') {
                    items.push(buildDisposal({
                        domain: 'injection', symptom: 'all-dropped', failed: true,
                        stage: '预算裁剪', scope: '注入上下文（本轮 0 块进入）',
                        retry: true, hostSwitch: false, needConfirm: false,
                        action: { appId: 'settings' }, reason: '候选 ' + String(inj.total || 0) + ' 块全被裁'
                    }));
                    return;
                }
                if (inj.verdict === 'candidates-empty') {
                    items.push(buildDisposal({
                        domain: 'injection', symptom: 'candidates-empty', failed: true,
                        stage: '召回取数', scope: '注入候选（召回没给出素材）',
                        retry: true, hostSwitch: true, needConfirm: false,
                        action: { appId: 'memory' }
                    }));
                    return;
                }
                items.push(buildDisposal({ domain: 'injection', symptom: 'stray-origin', absent: true, present: true }));
            })();
            /* ③ 世界书写回：本仓一次真失败才报失败，其余如实空。 */
            (() => {
                /* 真回执来源：宿主的 WorldbookManager 实例（v3.83.0 起把每次写入的结论留一份
                 *   在实例的 _lastWriteReceipt 上）。**没有回执就说没跑过**，不编失败。 */
                const host = hostWindow();
                const inst = (host && host.VirtualPhone && host.VirtualPhone.worldbookManager) || null;
                const wb = (inst && inst._lastWriteReceipt) ? inst._lastWriteReceipt : null;
                if (!wb || typeof wb !== 'object') {
                    items.push(buildDisposal({ domain: 'worldbook', symptom: 'write-failed', present: false }));
                    return;
                }
                if (wb.ok === false) {
                    items.push(buildDisposal({
                        domain: 'worldbook', symptom: 'write-failed', failed: true,
                        stage: '写回', scope: '世界书条目（本机记忆写不进去）',
                        retry: true, hostSwitch: true, needConfirm: true,
                        action: { appId: 'settings' }, reason: String(wb.reason || '')
                    }));
                    return;
                }
                items.push(buildDisposal({ domain: 'worldbook', symptom: 'duplicate-content' }));
            })();
            /* ④ 存储与搜索、生命周期：本版只登记码面与「面在不在」（无回执的**不编失败**）。 */
            for (const [domain, symptom, present] of [
                ['storage', 'key-unregistered', !!(storageFace && storageFace.ok !== undefined)],
                ['search', 'source-threw', false],
                ['lifecycle', 'no-exit-wired', true]
            ]) {
                items.push(buildDisposal({ domain: domain, symptom: symptom, present: present }));
            }
            const counts = {};
            for (const s of Object.values(DIAG_STATES)) counts[s] = 0;
            for (const it of items) counts[it.state] += 1;
            const needAction = items.filter((it) => it.state === DIAG_STATES.FAILED);
            const jumpable = needAction.filter((it) => canJump(it).ok);
            return {
                ok: self.ok && items.every((it) => it.ok),
                reason: 'ok',
                problems: (self.ok ? [] : self.problems).concat(items.filter((it) => !it.ok).map((it) => it.why)),
                domains: DIAG_DOMAINS.length,
                codes: self.count,
                counts: counts,
                items: items.map((it) => ({
                    state: it.state, code: it.code, ok: it.ok, why: it.why,
                    appId: it.action.appId, kind: it.action.kind, id: it.action.id,
                    line: disposalLine(it)
                })),
                text: '诊断处置：' + DIAG_DOMAINS.length + ' 域 · ' + self.count + ' 个码面 · 五态 '
                    + Object.values(DIAG_STATES).map((s) => s + ' ' + counts[s]).join(' / ')
                    + '；需要动的 ' + needAction.length + ' 项（可一步跳转 ' + jumpable.length + '）'
                    + (needAction.length === jumpable.length ? '' : '**有 ' + (needAction.length - jumpable.length) + ' 项跳不过去**')
            };
        } catch (_e) { return null; }
    })();
    /* [第三期 R3-O2] 视角卡面:内核自检 + 五态 + 四格人读字样
     *   + 一个样本跑一遍(验证「unrecorded 与 unknown 结构上不可混读」这条硬口径)。
     *   与 relationAlbumFace 同族:本仓一切纯函数面的可见出口就在这里。
     *   本卡只读**内核**与**上游读面**;不读本仓存储,也不替角色下结论。 */
    const perspectiveFace = (() => {
        try {
            const self = perspectiveSelfCheck();
            const problems = Array.isArray(self && self.problems) ? self.problems.map(String) : [];
            const states = Object.keys(PERSPECTIVE_REASONS).map((k) => ({
                key: String(k), text: String(PERSPECTIVE_REASONS[k]),
            }));
            const slots = Object.keys(PERSPECTIVE_SLOTS).map((k) => ({
                key: String(k), text: String(PERSPECTIVE_SLOTS[k]),
            }));
            /* 真实读数:插件不在场时必须是 engine-absent(**不是** empty)。 */
            const live = (() => { try { return readPerspectiveFace(null, {}); } catch (_e) { return null; } })();
            /* 样本:一张**只有 unrecorded** 的卡 —— 它必须落 ok、unknown 必须为 0;
             *   再问一条没记过的事实,判决必须是 cannot-say(不许答成 unaware)。 */
            const probeWin = {
                LonShaPerspectiveCard: {
                    build: () => ({
                        kind: 'perspective_card', version: 1,
                        cards: [{
                            character: '样本', lived: [], heard: [], misled: [], unknown: [],
                            unrecorded: 3, viaUnknown: 0, ambiguousIdentity: false
                        }]
                    })
                }
            };
            const sample = (() => { try { return readPerspectiveFace(probeWin, { character: '样本' }); } catch (_e) { return null; } })();
            const verdict = (() => {
                try { return knowsFact(probeWin, '样本', '一条没记过的事'); }
                catch (_e) { return null; }
            })();
            const unrecordedKept = !!sample && sample.state === PERSPECTIVE_STATES.OK
                && sample.counts.unrecorded === 3 && sample.counts.unknown === 0;
            const cannotSay = !!verdict && verdict.verdict === 'cannot-say';
            let head = '尚未取数';
            if (!problems.length) {
                head = (unrecordedKept && cannotSay)
                    ? ('样本可判(未记录 ' + String(sample.counts.unrecorded) + ' 未计入 unknown;没记过的事判 cannot-say)'
                        + ' · 本机上游面 ' + String(live ? live.state : 'unusable'))
                    : '内核自检过而样本格位不对形';
            }
            return {
                ok: problems.length === 0 && unrecordedKept && cannotSay,
                reason: problems.length ? 'self-check' : ((unrecordedKept && cannotSay) ? 'ok' : 'sample-shape'),
                problems: problems,
                states: states,
                slots: slots,
                limits: { cards: PERSPECTIVE_LIMITS.cards, perSlot: PERSPECTIVE_LIMITS.perSlot, fact: PERSPECTIVE_LIMITS.fact },
                sample: {
                    state: String(sample ? sample.state : ''),
                    unrecorded: sample ? sample.counts.unrecorded : 0,
                    unknown: sample ? sample.counts.unknown : 0,
                    silentCapable: !!(sample && sample.silentCapable),
                },
                verdict: {
                    verdict: String(verdict ? verdict.verdict : ''),
                    reason: String(verdict ? verdict.reason : ''),
                    slot: String(verdict ? verdict.slot : ''),
                },
                live: {
                    state: String(live ? live.state : 'unusable'),
                    reason: String(live ? live.reason : 'unusable'),
                    silentCapable: !!(live && live.silentCapable),
                },
                line: perspectiveLine(live),
                text: '视角卡(第三期 R3-O2):四格('
                    + slots.map((x) => x.text).join(' / ')
                    + ');「未记录」**不当「不知道」用**(上游明令:禁止把降级读成确实不知道);'
                    + '判不了的动作只落 unrecorded,silentCapable 为假时不替沉默作证。',
            };
        } catch (_e) {
            return { ok: false, reason: 'thrown', problems: ['视角卡面取数抛错'], states: [], slots: [], limits: {}, sample: {}, verdict: {}, live: {}, line: '视角卡:取数抛错', text: '视角卡(第三期 R3-O2):取数抛错' };
        }
    })();
    /* [v4.89.0 · 第九批缝入] 子系统自检面。三态互不相同：
     *   · 口不在位 → 说「不在位」（不是全绿，也不是全红）；
     *   · 口在但那一轮还没跑完 → 说「尚未完成」；
     *   · 跑完了 → 报 passed / skipped / problems 三个数并逐条点名。
     *   ★ 四件异步件按设计不参与同步口 ⇒ skipped>0 是正常的，**不当作问题**，
     *     但也绝不把它算进 passed —— 两者一混，「有 4 件没检」就被读成「全绿」。
     */
    const selfCheckFace = (() => {
        try {
            const vp = (w && w.VirtualPhone) ? w.VirtualPhone : null;
            const hasSync = !!(vp && typeof vp.subsystemSelfCheckSync === 'function');
            const hasAsync = !!(vp && typeof vp.subsystemSelfCheckAsync === 'function');
            const cache = (vp && vp._selfcheck && vp._selfcheck.report) ? vp._selfcheck.report : null;
            if (!hasSync && !hasAsync) {
                return { ok: false, linked: false, reason: 'not-mounted', at: 0, passed: 0, skipped: 0, problems: [], lines: {}, text: '' };
            }
            const srcReport = cache || (hasSync ? safe(() => vp.subsystemSelfCheckSync(), null) : null);
            if (!srcReport || typeof srcReport !== 'object') {
                return { ok: true, linked: true, reason: 'not-run-yet', at: 0, passed: 0, skipped: 0, problems: [], lines: {}, text: '' };
            }
            const problems = Array.isArray(srcReport.problems) ? srcReport.problems.map(String) : [];
            return {
                ok: problems.length === 0,
                linked: true,
                /* 缓存里那份是**含异步**的完整结论；同步口那份一定带 skipped。
                 *   把来源写进面里，读的人才不会把「同步那份」当成「全部检过」。 */
                reason: cache ? 'full' : 'sync-only',
                at: Number((vp && vp._selfcheck && vp._selfcheck.at) || 0),
                passed: Number(srcReport.passedChecks || 0),
                skipped: Number(srcReport.skippedChecks || 0),
                problems: problems,
                lines: (srcReport.lines && typeof srcReport.lines === 'object') ? Object.assign({}, srcReport.lines) : {},
                text: ''
            };
        } catch (_e) {
            return { ok: false, linked: true, reason: 'thrown', at: 0, passed: 0, skipped: 0, problems: ['自检面取数抛错'], lines: {}, text: '' };
        }
    })();
    /* ── [v4.106.0 · R13-O4] 时间双轨面 ──
     *   摆的是什么：本机此刻**两个钟**各自的读数（剧情钟 / 墙钟）、两者相差多久、以及
     *   `FIELD_CLOCKS` 那张归属表的逐字段理由。
     *   为什么算「用户能处理的事」：本仓同时存在两个钟，而用户最容易察觉、又最难描述
     *   的一类错就是「微信说 2044 年、相册说 2026 年」—— 这一面把那句话说成一个读数，
     *   并指明**该去哪一侧找**（字段归属）。
     *   第三样东西是**写点对账**：批次 1 七处落盘的字段名逐个过一遍归属表，未登记的
     *   当场点名 —— 下一个写点随手加个 `xxAt` 就会在这里现形，而不是等用户某天发现
     *   两个 App 显示的年份不同。
     *   三条纪律与全页一致：只读（不写任何存储）、不抛（单面 try/catch）、不猜
     *   （剧情钟读不到就如实说读不到，**绝不拿墙钟充数**）。 */
    const timeFace = (() => {
        try {
            const before = wallNow();
            const s = storyNow(w);
            /* 便捷口 `storyNowMs` 与全量口 `storyNow` **必须同源**：它只该是一个解构
             *   包装，不能自己再写一份取数（那就是口径第五度形态）。拿「同一次读数」
             *   给它作判据 —— 若哪天它被改写成独立实现，这里当场报。
             *   两者都只问同一个 timeManager，故正常时恒相等。 */
            const storyMs = storyNowMs(w);
            /* 两个钟的定义取自 `CLOCKS`（不在这里写一遍字面量）：本仓只承认两个钟，
             *   出现第三个就意味着又有一处「各挑各的钟」。 */
            const clockKeys = Object.keys(CLOCKS);
            const byClock = {};
            for (const k of clockKeys) byClock[k] = [];
            const badClock = [];
            const noWhy = [];
            for (const f of Object.keys(FIELD_CLOCKS)) {
                const c = fieldClockOf(f);
                if (!Object.prototype.hasOwnProperty.call(byClock, c)) { badClock.push(f); continue; }
                byClock[c].push({ field: f, why: String(FIELD_CLOCK_WHY[f] || '') });
                if (!String(FIELD_CLOCK_WHY[f] || '').trim()) noWhy.push(f);
            }
            /* 批次 1 已落盘的写点（逐处列出它写了哪些字段）。这份清单的价值不在计数，
             *   而在**未登记即报**：字段名写错或忘了登记归属，这里会点名。 */
            const WRITE_SITES = [
                { app: '微信·消息', site: 'wechat-data.js addMessage', fields: ['timestamp', 'storyAt', 'realTimestamp'] },
                { app: '微信·钱包流水', site: 'wechat-data.js _appendWalletTransaction', fields: ['timestamp', 'realTimestamp'] },
                { app: '微信·朋友圈快照', site: 'wechat-data.js _getMomentStoryTimeSnapshot', fields: ['date', 'time', 'weekday', 'timestamp'] },
                { app: '相册·索引', site: 'album-data.js getMedia', fields: ['storyAt', 'createdAt'] },
                { app: '相册·上传', site: 'settings/image-upload.js', fields: ['storyAt', 'createdAt'] },
                { app: '日历·备忘', site: 'calendar-data.js addMemo', fields: ['storyAt', 'createdAt'] },
                { app: '日记·条目', site: 'diary-data.js addEntry', fields: ['storyAt', 'createdAt'] }
            ];
            const unregistered = [];
            const sites = WRITE_SITES.map((it) => {
                const rows = it.fields.map((f) => {
                    const c = fieldClockOf(f);
                    if (c === null) unregistered.push(it.site + '::' + f);
                    return { field: f, clock: c };
                });
                return { app: it.app, site: it.site, rows: rows };
            });
            const wallMs = wallNow();
            const storyOk = s.ok === true && storyMs !== null;
            const skewDays = storyOk ? Math.round((storyMs - wallMs) / 86400000) : null;
            const problems = [];
            if (badClock.length) problems.push('归属表里这些字段的钟不合法：' + badClock.join('、'));
            if (noWhy.length) problems.push('归属表里这些字段没有理由：' + noWhy.join('、'));
            if (unregistered.length) problems.push('批次 1 写点写了未登记归属的字段：' + unregistered.join('、'));
            if (storyMs !== s.ms) problems.push('取数口自相矛盾：storyNowMs 与 storyNow 读数不同（便捷口另写了一份取数？）');
            return {
                ok: problems.length === 0,
                problems: problems,
                line: storySourceLine(s),
                story: {
                    ok: s.ok, ms: storyMs, date: String(s.date || ''), time: String(s.time || ''),
                    weekday: String(s.weekday || ''), source: String(s.source || ''),
                    reason: String(s.reason || ''), degraded: s.degraded === true
                },
                wall: { ms: wallMs },
                skewDays: skewDays,
                clocks: clockKeys,
                byClock: byClock,
                sites: sites,
                unregistered: unregistered,
                costMs: Math.max(0, wallMs - before)
            };
        } catch (_e) { return null; }
    })();
    return { at, snapshotAt, secretFace, bridges, bridgeReport: report, probeSelf, fields, backStack, sourceKeys, rulebook, audit, projection, projItems, injection, injBlocks, obsNotes, storageFace, evidence, freshness, knowledge, storyClock: clockSc, rollbackPreview: previewSc, checkpoint, bootTiming: bootSc, bootBudget: bootBudgetSc, batteryPerf: batteryPerfSc, networkFace: deviceNetSc, hardwareFace: deviceHwSc, shellAcceptance: shellAcceptanceSc, crashBoundary: crashSc, mediaCache: mediaCacheSc, mediaMemory: mediaMemorySc, stateBus: stateBusSc, themeSystem: themeSc, a11yContract: a11yContractSc, quickActions: quickActionsSc, logGate: logGateSc, bootFallback: bootFallbackSc, migration: migrationSc, migrationLedger, errorReadable: errReadSc, errorReadablePack: errPackSc, a11yTriad: a11ySc, timeFormat: timeFormatSc, timeFormatApplied, notifyTier: notifySc, layout: layoutSc, storyFanout: storyFanoutSc, crossRepo: repoFace, appFaces, iconFace, undoFace, openRefFace, silenceFace, inlineActionFace, provenanceFace, scheduleFace, financeFace, financeCommitFace, resumeWorkbenchFace, workflowFace, groupPaceFace, relationAlbumFace, perspectiveFace, datePlayFace, creationWorkbenchFace, backupFace, capHealthFace, knowledgeBridgeFace, creationFace, characterSlotFace, craftFace, disposalFace, handoff, sessionGate, selfCheckFace, timeFace };
}

/** [v3.83.0 · 计划 R-O7] 诊断处置面的一行读数（视图不自拼）。
 *  三态：面缺席说「读不到」；有问题逐条点名；就绪则把五态分布与「需要动的项」说出来。 */
export function disposalFaceText(face) {
    const f = (face && typeof face === 'object') ? face : null;
    if (!f) return '诊断处置：读不到（诊断内核未取到这一面）';
    if (f.ok !== true) {
        return '诊断处置：**有 ' + String((f.problems || []).length) + ' 条问题** —— '
            + (f.problems || []).map(String).join(' · ');
    }
    return String(f.text || '诊断处置：无读数');
}

/** [v4.88.0 · 第七批缝入] 脱敏面的一行读数（唯一实现在 collectDiagnose 内那一面）。
 *  三态：读不到说读不到；遮了逐条点名；未遮也说出来（「未遮」是好读数）。 */
export function secretFaceText(face) {
    const f = (face && typeof face === 'object') ? face : null;
    if (!f || f.ok !== true) {
        return '导出脱敏：读不到（归因 ' + String((f && f.reason) || 'unknown')
            + '）—— 这不是「配置里没有密钥」';
    }
    return '导出脱敏（来源 ' + String(f.source || '') + '）：' + String(f.line || '未遮');
}
/** [v3.82.0 · B 清单] 写作面的一行读数（**唯一实现**在 `collectDiagnose` 内取的那一面）。
 *  这里只做转发与文案：视图不自己拼。三态互不相同：
 *   · 面缺席 → 说「读不到」并给归因，**不说**「八张卡都在」；
 *   · 面在场但有问题 → 逐条点名（读的人才知道是哪一张）。 */
export function craftFaceText(face) {
    const f = (face && typeof face === 'object') ? face : null;
    if (!f) return '写作面：读不到（诊断内核未取到这一面）';
    if (f.ok !== true) {
        return '写作面：**有 ' + String((f.problems || []).length) + ' 条问题** —— '
            + (f.problems || []).map(String).join(' · ');
    }
    const cards = Array.isArray(f.cards) ? f.cards : [];
    return String(f.text || '写作面：无读数') + ' —— ' + cards.map((c) => c.line).join(' | ');
}
/** [v3.58.0 · 计划 O4] 会话世代栅栏面的一行读数（**唯一实现**在本文件 `collectDiagnose` 内取的那一面）。
 *  这里只做转发与文案：视图不自己拼（拼第二遍就是同一口径两份实现）。
 *  三态文案必须互不相同（本仓老规矩）：
 *    · 读不到账本 → 说「读不到」并给归因，**不说**「没挡过」；
 *    · 读到但零条 → 说「本轮没有被挡下的回信」——这是**好读数**，不是坏消息。 */
export function sessionGateFaceText(face) {
    try {
        const f = (face && typeof face === 'object') ? face : null;
        if (!f || f.ok !== true) {
            return '会话世代栅栏：读不到账本（归因 ' + String((f && f.reason) || 'unknown')
                + '）—— 这不是「没有被挡下的回信」';
        }
        if (!f.count) return '会话世代栅栏：当前世代 ' + String(f.epoch) + '，本轮未被挡下任何回信（正常）。';
        return '会话世代栅栏：当前世代 ' + String(f.epoch) + '，已挡下 ' + String(f.count) + ' 条旧会话回信。';
    } catch (_e) { return '会话世代栅栏：读取异常（已降级）—— 这不是「没有被挡下的回信」'; }
}
/** [v3.67.0 · 拓展计划 X3] 日程提醒协议面的一行读数（唯一实现在本文件 `collectDiagnose` 内取的那一面）。
 *  与 sessionGateFaceText 同范式：只做转发与文案，视图不自己拼。 */
export function scheduleFaceText(face) {
    try {
        const f = (face && typeof face === 'object') ? face : null;
        if (!f) return '日程提醒协议：读取异常（已降级）—— 这不是「没有到期项」';
        return String(f.text || '日程提醒协议：无读数');
    } catch (_e) { return '日程提醒协议：读取异常（已降级）'; }
}
/** [v3.68.0 · 拓展计划 X4] 财务总览协议面的一行读数（唯一实现在本文件 `collectDiagnose` 内取的那一面）。
 *  与 scheduleFaceText 同范式：只做转发与文案，视图不自己拼。 */
export function financeFaceText(face) {
    try {
        const f = (face && typeof face === 'object') ? face : null;
        if (!f) return '财务总览协议：读取异常（已降级）—— 这不是「没钱」';
        return String(f.text || '财务总览协议：无读数');
    } catch (_e) { return '财务总览协议：读取异常（已降级）'; }
}
/** [v3.89.0 · 拓展计划 R-X5] 声明式工作流协议面的一行读数（唯一实现在本文件 collectDiagnose 内取的那一面）。
 *  与 financeCommitFaceText 同范式：只做转发与文案，视图不自己拼。
 *  三态不同形：面缺席 / 尚未取数 / 有读数。 */
export function workflowFaceText(face) {
    try {
        const f = (face && typeof face === 'object') ? face : null;
        if (!f) return '声明式工作流：读取异常（已降级）—— 这不是「没有流程」';
        return String(f.text || '声明式工作流：无读数');
    } catch (_e) { return '声明式工作流：读取异常（已降级）'; }
}
/** [第三期 R3-O3] 群聊节奏协议面的一行读数(唯一实现在本文件 collectDiagnose 内取的那一面)。
 *  与 workflowFaceText 同范式:只做转发与文案,视图不自己拼。
 *  三态不同形:面缺席 / 尚未取数 / 有读数。 */
export function groupPaceFaceText(face) {
    try {
        const f = (face && typeof face === 'object') ? face : null;
        if (!f) return '群聊节奏:读取异常(已降级) —— 这不是「没人说话」';
        return String(f.text || '群聊节奏:无读数');
    } catch (_e) { return '群聊节奏:读取异常(已降级)'; }
}
/** [第三期 R3-X5] 人物回忆册面的一行读数(唯一实现在本文件 collectDiagnose 内取的那一面)。
 *  与 groupPaceFaceText 同范式:只做转发与文案,视图不自己拼。
 *  三态不同形:面缺席 / 尚未取数 / 有读数。 */
export function relationAlbumFaceText(face) {
    try {
        const f = (face && typeof face === 'object') ? face : null;
        if (!f) return '人物回忆册:读取异常(已降级) —— 这不是「你们没什么可回忆的」';
        return String(f.text || '人物回忆册:无读数');
    } catch (_e) { return '人物回忆册:读取异常(已降级)'; }
}
/** [第三期 R3-O2] 视角卡面的一行读数(唯一实现在本文件 collectDiagnose 内取的那一面)。
 *  与 relationAlbumFaceText 同范式:只做转发与文案,视图不自己拼。
 *  三态不同形:面缺席(读不出) / 尚未取数 / 有读数;
 *  ★ 且**四格逐格报出** —— 把 unrecorded 并进 unknown 就是把「我们没记过」
 *    读成「该角色确实不知道」,与上游「禁止把降级读成确实不知道」正面冲突。 */
export function perspectiveFaceText(face) {
    try {
        const f = (face && typeof face === 'object') ? face : null;
        if (!f) return '视角卡:读取异常(已降级) —— 这不是「这个角色什么都不知道」';
        return String(f.text || '视角卡:无读数');
    } catch (_e) { return '视角卡:读取异常(已降级)'; }
}
/**
 * [v4.89.0 · 第九批缝入] 子系统自检面的一行读数。四态互不相同：
 *   · 面缺席 → 说「读不到」并说清不是「全绿」；
 *   · 口不在位 → 说「不在位」（挂载点没起来，与「检过没问题」是两回事）；
 *   · 尚未跑完 → 说「尚未完成」；
 *   · 有结论 → passed / skipped / problems 三个数分列。
 *   ★ skipped 单列到底：四件异步件按设计不进同步口，「跳过」既不算过也不算错，
 *     所以本函数**永远不在 skipped>0 时说「全绿」**。
 */
export function selfCheckFaceText(face) {
    try {
        const f = (face && typeof face === 'object') ? face : null;
        if (!f) return '子系统自检：读取异常（已降级）—— 这不是「全部自检通过」';
        if (f.linked === false) return '子系统自检：读数口不在位（挂载未起）—— 这不是「全绿」';
        const passed = Number(f.passed || 0);
        const skipped = Number(f.skipped || 0);
        const problems = Array.isArray(f.problems) ? f.problems : [];
        const scope = (f.reason === 'sync-only') ? '仅同步面' : '含异步面';
        if (problems.length) {
            return '子系统自检（' + scope + '）：**有 ' + String(problems.length) + ' 条问题** —— '
                + problems.join(' · ') + '（通过 ' + String(passed) + ' 项，跳过 ' + String(skipped) + ' 项）';
        }
        const tail = skipped > 0
            ? '；跳过 ' + String(skipped) + ' 项（异步件不进同步口，**不等于**通过）'
            : '；无跳过';
        return '子系统自检（' + scope + '）：通过 ' + String(passed) + ' 项' + tail;
    } catch (_e) { return '子系统自检：读取异常（已降级）'; }
}
/** [第三期 R3-X3] 约会可玩流程面的一行读数(唯一实现在本文件 collectDiagnose 内取的那一面)。
 *  与 relationAlbumFaceText 同范式:只做转发与文案,视图不自己拼。
 *  三态不同形:面缺席 / 尚未取数 / 有读数。 */
export function datePlayFaceText(face) {
    try {
        const f = (face && typeof face === 'object') ? face : null;
        if (!f) return '约会流程:读取异常(已降级) —— 这不是「没有约定」';
        return String(f.text || '约会流程:无读数');
    } catch (_e) { return '约会流程:读取异常(已降级)'; }
}



/** [v3.90.0 · 拓展计划 R-X6] 创作工作台协议面的一行读数（唯一实现在本文件 collectDiagnose 内取的那一面）。
 *  与 workflowFaceText 同范式：只做转发与文案，视图不自己拼。
 *  三态不同形：面缺席 / 尚未取数 / 有读数。 */
/** [v3.91.0 · 拓展计划 R-X7] 本地备份与恢复协议面的一行读数（唯一实现在本文件 collectDiagnose 内取的那一面）。 */
export function backupFaceText(face) {
    try {
        const f = (face && typeof face === 'object') ? face : null;
        if (!f) return '本地备份：读取异常（已降级）—— 这不是「没有数据」';
        return String(f.text || '本地备份：无读数');
    } catch (_e) { return '本地备份：读取异常（已降级）'; }
}
/** [v3.92.0 · 拓展计划 R-X8] 宿主与能力健康协议面的一行读数（唯一实现在本文件 collectDiagnose 内取的那一面）。
 *  与 backupFaceText 同范式：只做转发与文案，视图不自己拼。
 *  三态不同形：面缺席 / 尚未取数 / 有读数。 */
export function capHealthFaceText(face) {
    try {
        const f = (face && typeof face === 'object') ? face : null;
        if (!f) return '能力体检：读取异常（已降级）—— 这不是「六项都不可用」';
        return String(f.text || '能力体检：无读数');
    } catch (_e) { return '能力体检：读取异常（已降级）'; }
}
/* 原函数名保留：上面那个是新增，下面这个是既有实现。 */
export function creationWorkbenchFaceText(face) {
    try {
        const f = (face && typeof face === 'object') ? face : null;
        if (!f) return '创作工作台：读取异常（已降级）—— 这不是「没有素材」';
        return String(f.text || '创作工作台：无读数');
    } catch (_e) { return '创作工作台：读取异常（已降级）'; }
}
/** [v3.88.0 · 拓展计划 R-X4] 跳项目续玩工作台协议面的一行读数（唯一实现在本文件 collectDiagnose 内取的那一面）。
 *  与 financeCommitFaceText 同范式：只做转发与文案，视图不自己拼。
 *  三态不同形：面缺席 / 尚未取数 / 有读数。 */
export function resumeWorkbenchFaceText(face) {
    try {
        const f = (face && typeof face === 'object') ? face : null;
        if (!f) return '续玩工作台：读取异常（已降级）—— 这不是「没有选中项目」';
        return String(f.text || '续玩工作台：无读数');
    } catch (_e) { return '续玩工作台：读取异常（已降级）'; }
}
/** [v3.87.0 · 拓展计划 R-X3] 财务提交向导协议面的一行读数（与 financeFaceText 同范式）。
 *  三态不同形：面缺席 / 尚未取数 / 有读数。 */
export function financeCommitFaceText(face) {
    try {
        const f = (face && typeof face === 'object') ? face : null;
        if (!f) return '财务提交向导：读取异常（已降级）—— 这不是「没有待确认的提交」';
        return String(f.text || '财务提交向导：无读数');
    } catch (_e) { return '财务提交向导：读取异常（已降级）'; }
}
/** [v4.120.0 · R14-O5] 「就地办」幂等台账协议面的一行读数（唯一实现在 `collectDiagnose` 内的那一面）。
 *  与 provenanceFaceText 同范式：只做转发与文案，视图不自己拼。
 *  面缺席必须说「读不到」并给归因 —— **不说**「台账没问题」（那是最危险的反向错读数）。 */
export function inlineActionFaceText(face) {
    try {
        const f = (face && typeof face === 'object') ? face : null;
        if (!f) return '就地办台账：读取异常（已降级）—— 这不是「台账没问题」';
        const text = String(f.text || f.line || '');
        if (!text) return '就地办台账：无读数（自检未给出结论）—— 这不是「没问题」';
        return text;
    } catch (_e) { return '就地办台账：读取异常（已降级）—— 这不是「台账没问题」'; }
}
/** [v3.86.0 · 拓展计划 R-X2] 来源链协议面的一行读数（唯一实现在本文件 `collectDiagnose` 内取的那一面）。
 *  与 financeFaceText 同范式：只做转发与文案，视图不自己拼。
 *  三态必须互不同形（这是验收①与③在读数上的落点）：
 *   · 面缺席 → 说「读不到」并给归因，**不说**「没有来源关系」；
 *   · 图未跑 → 说「尚未取数」（这一轮还没跳）—— 它**不是**「查无此物」；
 *   · 有读数 → 报五类/四类/三态表规模 + 分列计数 + 被隔离归类。 */
export function provenanceFaceText(face) {
    try {
        const f = (face && typeof face === 'object') ? face : null;
        if (!f) return '来源链协议：读取异常（已降级）—— 这不是「本机没有来源关系」';
        return String(f.text || '来源链协议：无读数');
    } catch (_e) { return '来源链协议：读取异常（已降级）—— 这不是「本机没有来源关系」'; }
}
/** [v3.69.0 · 拓展计划 X5] 社媒知情边界协议面的一行读数（与 financeFaceText 同范式）。 */
export function knowledgeBridgeFaceText(face) {
    try {
        const f = (face && typeof face === 'object') ? face : null;
        if (!f) return '社媒知情边界：读取异常（已降级）—— 这不是「没有帖子」';
        return String(f.text || '社媒知情边界：无读数');
    } catch (_e) { return '社媒知情边界：读取异常（已降级）'; }
}
/** [v3.70.0 · 拓展计划 X6] 创作草稿协议面的一行读数（与 knowledgeBridgeFaceText 同范式）。 */
export function creationFaceText(face) {
    try {
        const f = (face && typeof face === 'object') ? face : null;
        if (!f) return '创作草稿协议：读取异常（已降级）—— 这不是「没有素材」';
        return String(f.text || '创作草稿协议：无读数');
    } catch (_e) { return '创作草稿协议：读取异常（已降级）'; }
}
/** [v3.71.0 · 拓展计划 X7] 多角色生图协议面的一行读数（与 creationFaceText 同范式）。 */
export function characterSlotFaceText(face) {
    try {
        const f = (face && typeof face === 'object') ? face : null;
        if (!f) return '多角色生图协议：读取异常（已降级）—— 这不是「没有角色槽位」';
        return String(f.text || '多角色生图协议：无读数');
    } catch (_e) { return '多角色生图协议：读取异常（已降级）'; }
}
/** [v3.20.2] 上游检查点面的一行读数（**唯一实现**在真源 `config/checkpoint-content-contract.js`）。
 *  这里只做转发 —— 视图不再自己拼（拼第二遍就是同一口径两份实现）。 */
export function checkpointFaceText(cp) {
    try {
        const c = (cp && typeof cp === 'object') ? cp : null;
        if (!c) return '检查点面：读取异常（已降级）—— 这不是「还没有检查点」';
        return String(c.line || checkpointFaceLine(c));
    } catch (_e) { return '检查点面：读取异常（已降级）'; }
}
/** [v3.19.0] 跨仓登记面的一行总述（**唯一实现**在真源：`config/crossrepo-registry.js` 的 `registryLine`）。
 *  这里只做转发 —— 视图不再自己拼（拼第二遍就是同一口径两份实现）。 */
/** [v3.63.0 · X8 第二切片] 受控恢复交接面的一行读数（**唯一实现**在真源 `config/resume-handoff.js`）。
 *  这里只做转发 —— 视图不再自己拼（拼第二遍就是同一口径两份实现）。
 *  三态文案必须互不相同（本仓老规矩）：
 *    · 读不到账本 → 说「读不到」并给归因，**不说**「没挡过」；
 *    · 读到但零条 → 说「本轮无恢复，未被挡下任何回信」——这是**好读数**，不是坏消息。 */
export function handoffFaceText(face, pre, hand) {
    try {
        const lines = [];
        if (pre) lines.push(precheckLine(pre));
        if (hand) lines.push(handoffLine(hand));
        lines.push(handoffGateLine(face));
        return lines.join('　');
    } catch (_e) { return '受控恢复交接：读取异常（已降级）—— 这不是「没有被挡下的回信」'; }
}
export function crossRepoFaceText(face) {
    try { return registryLine(face); }
    catch (_e) { return '跨仓功能：读取异常（已降级）'; }
}

/** [v3.13.0] 启动耗时一行读数（**唯一实现**在真源：`config/boot-timing.js` 的 `bootTimingLine`）。
 *  这里只做转发：诊断内核持有读数面，视图不再自己拼文案（拼第二遍就是同一口径两份实现）。 */
export function bootTimingFaceText(face) {
    return bootTimingLine(face);
}

/** [v3.13.0] 启动耗时逐段明细（**排序与截断在内核**，视图只渲染）。
 *  排序口径：可测时按耗时降序在前 ⇒ 「谁拖慢了启动」一眼可见；不可测时的段按原顺序排在后面
 *  （它们没有 ms，混进耗时排序里会把「测不出」伪装成「很快」）。 */
export function bootTimingRows(face, limit) {
    const f = (face && typeof face === 'object') ? face : null;
    if (!f || !Array.isArray(f.segments)) return [];
    const cap = (typeof limit === 'number' && limit > 0) ? limit : 24;
    const measured = f.segments.filter((s) => s.state === 'measured')
        .slice().sort((a, b) => b.ms - a.ms);
    const unknown = f.segments.filter((s) => s.state !== 'measured');
    return measured.concat(unknown).slice(0, cap).map((s) => ({
        name: String(s.name || ''),
        ms: (typeof s.ms === 'number') ? s.ms : null,
        state: String(s.state || 'unmeasurable'),
        spec: String(s.spec || ''),
        failed: s.failed === true,
        kind: String(s.kind || 'span'),
        /* 「这段是不是 mark」在视图要分开渲染（mark 没有耗时语义，不该进耗时表）。 */
        isMark: String(s.kind || 'span') === 'mark'
    }));
}

/** [v3.10.0 · G-4] 当前剧情时刻一行读数（**唯一实现**在真源：`storyClockLine`）。 */
/** [v3.11.0 · F-1 替代轴] 回滚影响预览的一行读数（**唯一实现**在真源 `rollbackPreviewLine`）。
 *  这里只做转发 —— 本内核持有读数面，视图不再自己拼文案。 */
export function rollbackPreviewFaceText(pv) {
    return rollbackPreviewLine(pv);
}
/** [v3.11.0 · F-1 替代轴] 回滚影响预览的逐域明细（**唯一实现**在真源 `rollbackPreviewTable`）。 */
export function rollbackPreviewRows(pv) {
    return rollbackPreviewTable(pv);
}
/** [v3.10.0 · G-4] 当前剧情时刻一行读数（**唯一实现**在真源：`storyClockLine`）。 */
export function storyClockFaceText(sc) {
    return storyClockLine(sc);
}

/** [v3.10.0 · G-3] 知情网络一行读数（**唯一实现**在真源：`knowledgeLine`）。
 *  这里只做转发 —— 诊断内核持有 face，视图不再重取快照（同轮两个取数口即「错读数记录」形态）。 */
export function knowledgeFaceText(face) {
    return knowledgeLine(face);
}

/** [v4.192.0] 归因文案一族（字段 / 桥 / 投影缺席 / 桥自述态 / 存档 schema）与存档健康行
 *  已抽成纯函数内核 `diagnose-reason-core.js`；这里只做再导出，保持既有 import 面不变
 *  （诊断视图与 tests/system-v299|v300|v322 都从这里取）。 */
export {
    FIELD_REASON_TEXT, BRIDGE_REASON_TEXT, PROJ_ABSENT_TEXT, SOURCE_STATE_TEXT, SCHEMA_STATES,
    fieldReasonText, bridgeReasonText, projAbsentText, sourceStateText, schemaStateText, storageFaceLine
} from './diagnose-reason-core.js';

/** 值形状（与 readPushField 的 kind 同族；只用于展示，不参与判定） */
function kindOf(v) {
    try {
        if (v === null) return 'null';
        if (Array.isArray(v)) return 'array';
        return typeof v;
    } catch (_e) { return 'unknown'; }
}



/**
 * 一句话总述（供视图头部与宿主诊断）。
 * **有坏消息先说坏消息**（本仓 v2.36 桥卡片学到的教训：首行报好消息会误导）。
 */
export function summarizeDiagnose(pkg) {
    const p = pkg || {};
    const bad = [];
    const rep = p.bridgeReport || {};
    if (rep.consistent !== true) bad.push('桥自述与实际读取不一致');
    // [v3.0.0] 投影面的坏消息（有坏消息先说坏消息）：
    //   · 投影在场却结构超前/畸形 ⇒ 本机读不懂，必须说（不是「没数据」）
    //   · 管线缺席（上游明说没跑）⇒ 与「跑了但空」处置相反，必须分开说
    //   · 有投影被扣下 ⇒ 用户会看到「这项没有」，必须说清是上游没给
    const pj = p.projection || null;
    if (pj) {
        if (pj.reason === 'contract-ahead') bad.push('上游投影结构版高于本机（请升级手机端）');
        else if (pj.reason === 'contract-malformed') bad.push('上游投影结构不完整：缺 ' + ((pj.contract && pj.contract.missing) || []).join('、'));
        else if (pj.reason === 'pipeline-absent') bad.push('上游投影管线缺席（没跑，不是空的）');
        else if (pj.reason === 'ready' && Array.isArray(pj.withheld) && pj.withheld.length) {
            bad.push('上游扣下 ' + pj.withheld.length + ' 项投影（' + pj.withheld.map((x) => x.id).join('、') + '）');
        }
    }
    /* [v3.0.1] 探针自述面的坏消息也要先说：上游 v3.174 起把「记忆引擎没就位 / 返回空 / 取值抛错」
     *   写进了桥自己的 `sourceState`，并让 `lastError` 不吞。这两件事此前**零消费** ⇒ 用户只能
     *   看到一个笼统的「不可读」。既然自述就在手上，坏消息必须进首行（与投影面同规格）。 */
    const ps = p.probeSelf || null;
    if (ps) {
        if (ps.lastError) bad.push('上游桥自报错误：' + ps.lastError);
        else if (ps.sourceState === 'thrown') bad.push('上游桥自述：取快照抛错');
        else if (ps.sourceState === 'engine-absent') bad.push('上游桥自述：记忆引擎未就位');
        else if (ps.sourceState === 'engine-empty') bad.push('上游桥自述：引擎在位但返回空');
    }
    /* [v3.0.2] R2-C 注入面的坏消息也要先说，且**两种「0 块」措辞必须不同**：
     *   · 候选空  ⇒ 召回没给出素材（查召回键 / 上游编辑 / 键漂移）
     *   · 全被裁  ⇒ 素材有、预算关门（调注入预算）
     *   两者处置方向相反，压成同一句话就是错读数 —— 这正是本 Gate 要治的形态。
     *   另：「没这面」「没跑过」**不构成坏消息**（那是等升级 / 等跑一轮），不入首行。 */
    const inj = p.injection || null;
    if (inj && inj.reason === 'ready') {
        if (inj.verdict === 'all-dropped') bad.push('最近一轮注入：候选 ' + inj.total + ' 块全部被注入预算裁掉（0 块进入上下文）');
        else if (inj.verdict === 'candidates-empty') bad.push('最近一轮注入：读到 0 块候选（召回没给出可用素材，0 块进入上下文）');
        if (inj.strayOrigin) bad.push('注入读数不是真生成写的（origin=' + String(inj.origin) + '）');
        /* [v3.0.3] R2-E：**被中止**是坏消息 —— 用户看到「最近一次实际注入」会以为回复在路上，
         *   其实那一轮被 Esc 中止了（该重发）。而「已完成」不是坏消息（回复已经在那儿了），
         *   刻意不进首行 —— 那会把「需要用户做的事」稀释掉（本仓「坏消息先说」纪律的反面）。
         *   「结局未定」同样不入：它是等宿主发事件，不是用户该做的事。 */
        if (inj.outcome === 'aborted') bad.push('最近一轮生成被中止：注入已发生但回复未产出（可重发）');
    }
    /* [v3.6.0 · R1-C] 投影**被新鲜度守卫扣下**必须进首行：这是用户**能处理**的处境
     *   （重发一轮 / 切回原会话），而「本版没这面」只能等升级 —— 两者此前同形。
     *   注：「管线缺席 / 投影空 / 没这面」都不是坏消息（等上游或等跑一轮），不入首行。 */
    if (p.freshness && p.freshness.dropped === true) {
        const ftxt = projectionFreshnessText(p.freshness);
        bad.push(ftxt || '投影被新鲜度守卫扣下（原因未给）');
    }
    /* [v3.6.0 · R1-E] 九账证据面的坏消息：**九本账一本也读不到**必须说
     *   （模块没挂 = 上游/宿主的事）；而「账在位但没条目」是**真读数**，不是坏消息 ——
     *   把后者塞进首行会把「需要用户做的事」稀释掉（本仓「坏消息先说」纪律的反面）。 */
    const ev = p.evidence || null;
    if (ev && ev.state === 'unusable') {
        bad.push('九账证据面：一本账也读不到（归因 ' + String(ev.reason || 'unknown') + '）');
    }
    if (Number(p.backStack && p.backStack.dropped) > 0) bad.push('返回栈压入被拒 ' + p.backStack.dropped + ' 次');
    /* [v3.13.0 · 计划 #14] 启动耗时的坏消息：**有段加载失败**进首行（那是用户能处理的：
     *   某个 App 的资源没加载到 ⇒ 打开它会白屏）；「不可测时」不进首行（那是环境事实，
     *   用户做不了什么）—— 但它在卡片里必须显式可见（本仓「坏消息先说，但不制造噪声」）。 */
    const bt = p.bootTiming || null;
    if (bt && Array.isArray(bt.segments)) {
        const failed = bt.segments.filter((s) => s.failed === true);
        if (failed.length) bad.push('启动期有 ' + failed.length + ' 个模块加载失败（' + failed.map((s) => s.name).slice(0, 3).join('、') + '）');
    }
    if (p.audit && Array.isArray(p.audit.bad) && p.audit.bad.length) bad.push('源键规则违规 ' + p.audit.bad.length + ' 处');
    /* [v4.98.0 · R11-O8 收口] 图标覆盖率的坏消息：**有缺件 / 有在册无映射**进首行。
     *   为什么这算「用户能处理的事」：缺件的症状是**静默**的（那张图不是像素风，
     *   或干脆是一个空图），用户看得见异常却不知道为什么 —— 首行一句话把它接到这里。
     *   ★ 面缺席（内核没取到）**不进首行**：那是本页读数的降级，与「真没落地」不同形，
     *     它已经在卡片里如实说明了（本仓「坏消息先说，但不把降级当缺陷报」）。 */
    const icf = p.iconFace || null;
    if (icf && Array.isArray(icf.problems) && icf.problems.length) {
        bad.push('像素图标：' + icf.problems.join('、'));
    }
    if (bad.length) return '需注意：' + bad.join(' · ');
    const ok = [];
    if (rep.anyReadable) ok.push('至少一台上游桥可读');
    ok.push('源键规则零违规');
    return '正常：' + ok.join(' · ');
}

/** [v3.6.0 · R1-E] 九账证据面的一行读数（**唯一实现**在真源：`evidenceFaceLine`）。
 *  这里只做转发 —— 诊断内核持有 face，不再重取快照（同轮两个取数点即错记录形态）。 */
export function evidenceFaceText(face) {
    return evidenceFaceLine(face);
}
/** [v4.98.0 · R11-O8 收口] 像素图标覆盖率面的一行读数（唯一实现在 `collectDiagnose` 内取的那一面）。
 *  与 capHealthFaceText 同范式：只做转发与文案，视图不自己拼。
 *  ★ 三态不同形：面缺席（内核没取到）/ 面在但读数缺失 / 有读数 —— 压成一态就会把
 *    「取不到」洗成「覆盖率 100%」，而图标缺件本身就是静默症状，正是最不该洗的那一类。 */
export function iconFaceText(face) {
    try {
        const f = (face && typeof face === 'object') ? face : null;
        if (!f) return '图标覆盖率：读取异常（已降级）—— 这不是「89 件全覆盖」';
        return String(f.line || '图标覆盖率：无读数');
    } catch (_e) { return '图标覆盖率：读取异常（已降级）'; }
}

/* [v4.105.0 · R13-O2] 销毁动作分级面的一行读数（唯一实现在 `collectDiagnose` 内取的那一面）。
 *  三态不同形（与全页同纪律）：
 *   · 面缺席 ⇒ 明说「读取异常」，并**禁止**读成「89 件全覆盖」——
 *     声明面取不到时最容易被洗成「都分级好了」；
 *   · 面在、有问题 ⇒ 逐条点名（残留账数量 / 条数对不上 / 自证失败）；
 *   · 面在、没问题 ⇒ 报三档分布 + 可撤销与已确认两档的 App id（点得出名字才算说清）。 */
/* [v4.155.0 · R21-X3] 静音叙事面的一行读数（唯一实现在 collectDiagnose 内取的那一面）。
 *  三态不同形（与全页同纪律）：面缺席 ⇒ 明说读取异常，并**禁止**读成『自检绿』；
 *   面在、自检红 ⇒ 逐条点名 bad；面在、自检绿 ⇒ 报桶数 + 样句 + 现场态。 */
export function silenceFaceText(face) {
    try {
        const f = (face && typeof face === 'object') ? face : null;
        if (!f) return '静音叙事桥：读取异常（已降级）—— 这不是「自检绿」';
        return String(f.line || '静音叙事桥：无读数');
    } catch (_e) { return '静音叙事桥：读取异常（已降级）'; }
}

export function undoFaceText(face) {
    try {
        const f = (face && typeof face === 'object') ? face : null;
        if (!f) return '销毁动作分级：读取异常（已降级）—— 这不是「89 件都分好级了」';
        if (f.ok !== true) {
            return '销毁动作分级：**有 ' + String((f.problems || []).length) + ' 条问题** —— '
                + (f.problems || []).map(String).join(' · ');
        }
        return String(f.line || '销毁动作分级：无读数');
    } catch (_e) { return '销毁动作分级：读取异常（已降级）'; }
}

/** [v4.106.0 · R13-O4] 时间双轨面的一行读数（视图不自拼结论）。
 *  三态不同形（与全页同纪律）：
 *   · 面缺席 ⇒ 明说「读取异常」，并**禁止**读成「两个钟一致」；
 *   · 面在、有问题 ⇒ 逐条点名（未登记归属 / 没有理由 / 钟不合法）；
 *   · 面在、没问题 ⇒ 报两个钟各自的读数 + 相差多久 + 该去两侧里哪一侧找。 */
export function timeFaceText(face) {
    try {
        const f = (face && typeof face === 'object') ? face : null;
        if (!f) return '时间双轨：读取异常（已降级）—— 这不是「两个钟已经一致」';
        if (Array.isArray(f.problems) && f.problems.length) {
            return '时间双轨：**有 ' + String(f.problems.length) + ' 条问题** —— ' + f.problems.map(String).join(' · ');
        }
        const st = f.story || {};
        const wl = f.wall || {};
        const storySide = st.ok === true
            ? ('剧情钟 ' + String(st.date || '') + ' ' + String(st.time || '')
                + (st.weekday ? '（' + String(st.weekday) + '）' : '')
                + (st.source ? ' · 来源 ' + String(st.source) : ''))
            : ('剧情钟**读不到**（' + String(f.line || '原因未给') + '）—— 本页不拿墙钟充数');
        const skew = (typeof f.skewDays === 'number')
            ? '；两钟相差 ' + (f.skewDays >= 0 ? '' : '−') + String(Math.abs(f.skewDays)) + ' 天'
            : '';
        return '时间双轨：' + storySide + ' / 墙钟 ' + String(wl.ms || 0) + '（本机真实毫秒）' + skew
            + '。字段归属见下（剧情钟 ' + String((f.byClock && f.byClock.story || []).length)
            + ' 个 / 墙钟 ' + String((f.byClock && f.byClock.wall || []).length) + ' 个）。';
    } catch (_e) { return '时间双轨：读取异常（已降级）'; }
}

/* [R24-O5 边界] 视图层要具名导入这两个（named-import 门盯的就是「import 的名字在目标模块里真的存在」）。
 *   `mediaCacheFace` 不外给：它只在本文件内部取一面，外给就多一个零跨文件消费的导出。 */
export { mediaCacheFaceText, mediaCacheRows, logGateFaceText, logGateRows };
export default {
    CONSUMED_FIELDS,
    schemaStateText,
    storageFaceLine,
    secretFaceText,
    evidenceFaceText,
    SOURCE_KEY_SITES,
    collectDiagnose,
    fieldReasonText,
    bridgeReasonText,
    projAbsentText,
    sourceStateText,
    injectionLine,
    injectionPriorityLine,
    injectionVerdictText,
    blockLine,
    rollbackPreviewFaceText,
    rollbackPreviewRows,
    bootTimingFace,
    bootTimingFaceText,
    bootBudgetFace,
    bootBudgetFaceText,
    bootBudgetRows,
    batteryPerfFace,
    batteryPerfFaceText,
    batteryPerfRows,
    shellAcceptanceFace,
    crashBoundaryFace,
    crashBoundaryFaceText,
    crashBoundaryRows,
    mediaCacheFace,
    mediaCacheFaceText,
    mediaCacheRows,
    errorReadableFace,
    errorReadableFaceText,
    errorReadablePack,
    bootTimingRows,
    checkpointFaceText,
    sessionGateFaceText,
    handoffFaceText,
    summarizeDiagnose,
    scheduleFaceText,
    financeFaceText,
    financeCommitFaceText,
    workflowFaceText,
groupPaceFaceText,
relationAlbumFaceText,
perspectiveFaceText,
datePlayFaceText,
    resumeWorkbenchFaceText,
    creationWorkbenchFaceText,
    backupFaceText,
    capHealthFaceText,
    selfCheckFaceText,
    provenanceFaceText,
    inlineActionFaceText,
    knowledgeBridgeFaceText,
    creationFaceText,
    characterSlotFaceText,
    iconFaceText,
    silenceFaceText,
    undoFaceText,
    timeFaceText
};
