/* ========================================================
 * diagnose-view.js - 诊断中心 · 视图 [v2.99.0]
 * --------------------------------------------------------
 * 纯渲染：本文件不做任何判断，一切结论由 diagnose-data.js 给出。
 * 为什么把「判断」全部推到内核：本仓反复踩到「视图自己兜底推出一个结论」，
 * 于是不同 App 对同一份读数给出互相矛盾的说法（v2.98 的 FACE_META 键形
 * 漂移就是这类：视图的键与真源常量不同形，兜底改写归因）。
 * ======================================================== */
'use strict';
import { collectDiagnose, fieldReasonText, bridgeReasonText, projAbsentText, sourceStateText, injectionLine, injectionVerdictText, blockLine, summarizeDiagnose } from './diagnose-data.js';
import { schemaStateText, storageFaceLine, secretFaceText, evidenceFaceText, knowledgeFaceText, storyClockFaceText } from './diagnose-data.js';
/* [v4.98.0 · R11-O8 收口] 图标覆盖率面的一行文案转发（视图不自己拼，与全页同纪律）。 */
import { iconFaceText } from './diagnose-data.js';
/* [v4.105.0 · R13-O2] 销毁动作分级面的一行文案转发（同 iconFaceText：视图不自拼结论）。 */
import { undoFaceText } from './diagnose-data.js';
/* [v4.155.0 · R21-X3] 静音叙事文案面（同 undoFaceText 范式：视图不自拼结论）。 */
import { silenceFaceText } from './diagnose-data.js';
/* [v4.106.0 · R13-O4] 时间双轨面的一行文案转发（同 iconFaceText：视图不自拼结论）。 */
import { timeFaceText } from './diagnose-data.js';
import { rollbackPreviewFaceText, rollbackPreviewRows } from './diagnose-data.js';
/* [v3.13.0 · 计划 #14] 启动耗时面：一行文案与逐段明细**都走内核转发**（本文件不自拼）。 */
import { bootTimingFaceText, bootTimingRows, crashBoundaryFaceText, crashBoundaryRows, errorReadableFaceText, bootBudgetFaceText, bootBudgetRows, batteryPerfFaceText, batteryPerfRows, mediaCacheFaceText, mediaCacheRows, logGateFaceText, logGateRows } from './diagnose-data.js';
/* [R25-O7] 无障碍三档：一行文案走内核（「读了什么 / 真读回来什么」的比较口径只允许有一份）。 */
import { a11yTriadText } from '../../config/a11y-triad.js';
/* [R25-X4] 时间格式：卡片里的 8 格全部来自 `pkg.timeFormat.matrix`（真算）。 */
import { timeFormatText } from '../../config/time-format.js';
/* [R25-X6] 通知分级：三档逐档判决与回执都来自 pkg.notifyTier（本视图不重算）。 */
import { notifyTierText } from '../../config/notify-tiers.js';
/* [v3.19.0 · 计划一「共同配套」第 2 条] 跨仓功能登记面：一行总述走内核转发（本文件不自拼）。 */
import { crossRepoFaceText } from './diagnose-data.js';
/* [v3.20.2] 上游检查点「内容级只读对照」面：一行文案与逐条明细**都走内核转发**（本文件不自拼结论，
 *   也不直摸上游全局 —— 本仓纪律：视图纯渲染，一切结论由 diagnose-data.js 给出）。 */
import { checkpointFaceText, provenanceFaceText, inlineActionFaceText, sessionGateFaceText, scheduleFaceText, financeFaceText, financeCommitFaceText, workflowFaceText, groupPaceFaceText, relationAlbumFaceText, perspectiveFaceText, datePlayFaceText, resumeWorkbenchFaceText, creationWorkbenchFaceText, backupFaceText, capHealthFaceText, selfCheckFaceText, knowledgeBridgeFaceText, creationFaceText, characterSlotFaceText, craftFaceText, disposalFaceText, handoffFaceText } from './diagnose-data.js';
import { outcomeText, injectionFaceKeys } from '../../config/injection-contract.js';
import { projectionLine } from '../../config/projection-contract.js';
import { projectionFreshnessText } from '../../config/world-bridge.js';
import { noteSilenceCycle, silenceAlerts, silenceLedgerFace, resetSilenceLedger } from '../../config/silence-guard.js';
/* [R27-X6] 网络排查向导纯面（只读）：推荐现象 + 分步排查清单；本视图只转义排版。 */
import { phenomena, wizardFor, recommendPhenomenon, recommendSelfCheck } from './network-wizard-face.js';
/* [R27-X8] 硬件越线告警纯面（只读）：电量/温度阈值 + 成因；本视图只转义输出。 */
import { hardwareTrendFace, hardwareTrendSelfCheck } from './hardware-trend-face.js';
/* [R27-X16] 离线模式纯面（只读分级 + 待发队列模型）：诊断中心只读，故只做参照面。 */
import { offlineModeFace, offlineModeSelfCheck } from './offline-mode-face.js';

const Q = String.fromCharCode(34);

/** 样式表 URL（自注入；与 album/diary 的 view 同做法）*/
const DIAGNOSE_CSS_URL = new URL('./diagnose.css?v=1.0.0', import.meta.url).href;

/** HTML 转义（不写字面双引号：本仓视图一律单引号属性，避免转义层数手数） */
export function escapeHtml(v) {
    return String(v == null ? '' : v)
        .split('&').join('&amp;')
        .split('<').join('&lt;')
        .split('>').join('&gt;')
        .split(Q).join('&#34;')
        .split(String.fromCharCode(39)).join('&#39;');
}

export class DiagnoseView {
    constructor(app) {
        this.app = app;
        this._cssLoaded = false;
        /* [R27-X6] 装配点自检：三现象首步不同形 / 读不到≠无信号 / 不擅自判死。失败不阻断首屏。 */
        try {
            const wc = recommendSelfCheck();
            if (wc && Array.isArray(wc.problems) && wc.problems.length) {
                console.warn('[RubyPhone] R27-X6 网络排查向导自检未过：', wc.problems);
            }
        } catch (_e) { /* 自检失败不阻断渲染 */ }
        /* [R27-X8] 装配点自检：越线判档 / 读不到≠无告警。 */
        try {
            const hc = hardwareTrendSelfCheck();
            if (hc && Array.isArray(hc.problems) && hc.problems.length) {
                console.warn('[RubyPhone] R27-X8 硬件告警自检未过：', hc.problems);
            }
        } catch (_e) { /* 自检失败不阻断渲染 */ }
        /* [R27-X16] 装配点自检：三档并集=总数 / 在线无阻塞 / unknown 不臆断 / 待发 FIFO。 */
        try {
            const oc = offlineModeSelfCheck();
            if (oc && Array.isArray(oc.problems) && oc.problems.length) {
                console.warn('[RubyPhone] R27-X16 离线模式自检未过：', oc.problems);
            }
        } catch (_e) { /* 自检失败不阻断渲染 */ }
    }

    /** 自注入样式（幂等；已存在同 id 则不重注） */
    loadCSS() {
        try {
            if (this._cssLoaded) return;
            if (document.getElementById('diagnose-css')) { this._cssLoaded = true; return; }
            const link = document.createElement('link');
            link.id = 'diagnose-css';
            link.rel = 'stylesheet';
            link.href = DIAGNOSE_CSS_URL;
            document.head.appendChild(link);
            this._cssLoaded = true;
        } catch (_e) { /* CSS 注入失败不得阻断渲染 */ }
    }

    _esc(v) { return escapeHtml(v); }

    /**
     * [v3.11.0 · F-1 替代轴] 回滚影响预览卡：把「删这一楼会连带丢掉什么」摆在删之前。
     *  纯渲染：四态与逐域文案全部来自真源（`rollbackPreviewFaceText` / `rollbackPreviewRows`），
     *  本方法**不做任何判断**（不数条数、不猜域）。
     *  三条必须看见的东西（缺一条这张卡就失去意义）：
     *    · **两种语义分列**：`及之后`（删楼/回滚）与 `正好该楼`（编辑重放该楼）给出的条数
     *      方向相反，混成一格用户会照着一个方向的数去做另一个方向的决定；
     *    · **读不到 ≠ 0 条**：`absent` 域显式写「读不到（不等于 0 条）」，
     *      与 `zero` 的「0 条（这一楼不影响它）」在界面上长得不一样；
     *    · **下界说出来**：微信正文按会话懒加载，未加载的会话只算已加载部分，
     *      读数标注为下界，绝不静默给一个偏低但看起来完整的数。
     */
    _rollbackPreviewHtml(pkg) {
        const pv = (pkg && pkg.rollbackPreview) || null;
        if (!pv) return '<div class=' + Q + 'dg-note' + Q + '>回滚影响预览读取失败（已降级）</div>';
        let html = '<div class=' + Q + 'dg-sub' + Q + '>' + escapeHtml(rollbackPreviewFaceText(pv.rollback)) + '</div>';
        html += '<div class=' + Q + 'dg-sub' + Q + '>另一种语义：' + escapeHtml(rollbackPreviewFaceText(pv.replay)) + '</div>';
        if (pv.floorOk !== true) {
            html += '<div class=' + Q + 'dg-note' + Q + '>楼层不可算 —— 当前会话读不到楼层（**不是**「0 条影响」）。'
                + '没有楼层就没有作废范围，此时任何一个域的「0 条」都不是结论。</div>';
            return html;
        }
        const rows = rollbackPreviewRows(pv.rollback);
        const toneOf = (st) => (st === 'hit' ? 'warn' : (st === 'partial' ? 'warn' : 'muted'));
        html += '<div class=' + Q + 'dg-table' + Q + '>'
            + this._chip('当前楼层 ' + String(pv.floor), 'muted')
            + rows.map((r) => '<div class=' + Q + 'dg-trow' + Q + '><code class=' + Q + 'dg-key' + Q + '>'
                + escapeHtml(r.id) + '</code>' + this._chip(r.label, 'muted')
                + this._chip(r.text, toneOf(r.state)) + '</div>').join('')
            + '</div>';
        const srcs = Array.isArray(pv.sources) ? pv.sources : [];
        if (srcs.length) {
            html += '<div class=' + Q + 'dg-note' + Q + '>取数归因：'
                + srcs.map((s) => escapeHtml(s.id + '=' + s.state)).join(' · ') + '</div>';
        }
        html += '<div class=' + Q + 'dg-note' + Q + '>口径纪律：<b>只算不执行</b> —— 本卡只回答「这次动作会让哪些域各丢几条」，'
            + '**不会**替你回滚、不会备份、也不报金额（钱包流水作废时会反向冲回余额，报金额等于预演副作用，'
            + '而副作用是否与真回滚逐分一致、本层无法自证 —— 如实少报一层，好过给出一个没人能核对的数）。</div>';
        return html;
    }
    /** [v3.20.2] 上游检查点「内容级只读对照」卡：把「两份检查点之间内容级差了什么」摆出来。
     *
     *  【这张卡治的欠债】上游 v3.252.0 交付了 `diffPayloadsDeep`（键面之上叠一层逐条内容差异），
     *    而下游零消费 ⇒ 用户看到的仍只有「键一样、字节差不多」，而计划二 F7 点名的那类改变
     *    （「余额 100→900」「朋友→仇人」：**同键同长度但值不同**）在手机端**零读数**。
     *
     *  【三条必须看见的东西（缺一条这张卡就失去意义）】
     *    · **五态各有各的话**：记忆插件不在场 / 本版没这面（旧版）/ 清单读不到 /
     *      还没有检查点（**真读数**）/ 有 —— 全由内核真源分好，卡片只转发。
     *      把「读不到」渲染成「还没有检查点」是本仓最贵的那类错读数；
     *    · **半成功不得当失败**：上游在「深比较这版没有」时仍给键面读数，
     *      卡片必须把这句话原样念出来（与「两边内容完全一样」不是一回事）；
     *    · **文案走上游**：多行对照文案的唯一实现是上游 `checkpointContentDiffLines`，
     *      本卡只转发（不自拼 —— 自拼一份就是第二处「这句话该怎么说」的知识）。
     *  纯渲染：不取数、不判定、不重算差异。 */
    _checkpointHtml(pkg) {
        const cp = (pkg && pkg.checkpoint) || null;
        if (!cp) {
            return '<div class=' + Q + 'dg-note dg-bad' + Q + '>检查点面读取失败（已降级）—— '
                + '这是「本层读不出」，**不是**「还没有检查点」。</div>';
        }
        let html = '<div class=' + Q + 'dg-sub' + Q + '>' + escapeHtml(checkpointFaceText(cp)) + '</div>';
        /* 对照只在「有两份及以上」时才有意义；只有一份时**明说没什么可比**，
         *   不渲染成一格空白（空白与「比过了，一样」同形）。 */
        if (!cp.pair || !cp.diff) {
            if (cp.state === 'ok') {
                html += '<div class=' + Q + 'dg-note' + Q + '>只有一份检查点，暂无可对照的两份 —— '
                    + '这里**不是**「比过了、内容一样」。</div>';
            }
            return html;
        }
        const d = cp.diff;
        html += '<div class=' + Q + 'dg-sub' + Q + '>对照 <code class=' + Q + 'dg-key' + Q + '>'
            + escapeHtml(cp.pair.a) + '</code> ↔ <code class=' + Q + 'dg-key' + Q + '>'
            + escapeHtml(cp.pair.b) + '</code>（只对照，不改任何一份）</div>';
        if (d.state !== 'readable') {
            html += '<div class=' + Q + 'dg-note dg-bad' + Q + '>对照读不到（'
                + escapeHtml(String(d.reason || 'unknown')) + '）—— 这是「本层读不出」，**不是**「没有差异」。</div>';
            return html;
        }
        if (String(cp.diffLines || '').trim()) {
            html += '<pre class=' + Q + 'dg-pre' + Q + '>' + escapeHtml(cp.diffLines) + '</pre>';
        }
        return html;
    }
    /** [v3.58.0 · 计划 O4] 会话世代栅栏卡：把「被挡下的旧会话回信」摆到可见面上。
     *
     *  【这张卡治的欠债】v3.58.0 给七族回信写回点（生图 / 微博 / 蜜语 / 日程 / 日记 /
     *    微信图片 / 朋友圈图片）装了会话世代栅栏，挡下时**不抛异常、不弹窗**
     *    （抛异常会打断调用方的 finally 清理，弹窗会吵）—— 于是它「安静地正确」，
     *    也「安静到没人知道它是否真的挡过谁」。计划 O4 的验收原文点名：
     *    「旧响应有**可读的拒绝原因**」。本卡就是那份可读。
     *
     *  【三条必须看见的东西（缺一条这张卡就失去意义）】
     *    · **三态各有各的话**（全在内核真源 `sessionGateFaceText` 里分好）：
     *      读不到账本 / 读到但零条 / 读到有挡下 —— 三句文案互不相同；
     *      把「读不到账本」渲染成「本轮没挡过」是本仓最贵的那类反向错读数；
     *    · **零条是正常读数，不是坏消息**：本轮没有跨会话回信时不该出现任何告警色 ——
     *      把「没有异常」谎报成「机制坏了」会让人去修一个没坏的东西；
     *    · **每条给得出域名与中文原因**：域名叫得出「是哪一族回信」（如 wechat-image），
     *      原因为四种裁决之一（令牌畸形 / 身份取不到 / 会话已切换 / 世代已变）——
     *      只说「挡了一条」而不能说「挡了谁、为什么」等于没说。
     *  纯渲染：取数与三态判定全在内核（`collectDiagnose` 的 `sessionGate` 面 + `sessionGateFaceText`），
     *  本方法不自己数条数、不自己判原因（那都是同一口径的第二份实现）。 */
    /* [v4.120.0 · R14-O5] 「就地办」幂等台账卡。三条口径与全页一致：
     *   · 视图只排版：一行读数与闭集表都由内核面给，本卡不再自己数一遍；
     *   · 面缺席必须与「自检通过」**文案互不同形**（读不到不等于没问题）；
     *   · 有问题必须逐条点名（读的人才知道是哪条规矩破了）。 */
    _inlineActionHtml(pkg) {
        const face = (pkg && pkg.inlineActionFace) || null;
        if (!face || face.ok === undefined) {
            return '<div class=' + Q + 'dg-note dg-bad' + Q + '>就地办台账读数读取失败（已降级）—— '
                + '这只说明本页取不到该面，**不代表**台账自检就没问题。</div>';
        }
        let html = '<div class=' + Q + 'dg-sub' + Q + '>' + escapeHtml(inlineActionFaceText(face)) + '</div>';
        const statuses = Array.isArray(face.statuses) ? face.statuses : [];
        const decisions = Array.isArray(face.decisions) ? face.decisions : [];
        if (statuses.length || decisions.length) {
            html += '<div class=' + Q + 'dg-table' + Q + '>'
                + '<div class=' + Q + 'dg-trow' + Q + '><code class=' + Q + 'dg-key' + Q + '>记录状态</code>'
                + this._chip(statuses.join(' / '), 'muted') + '</div>'
                + '<div class=' + Q + 'dg-trow' + Q + '><code class=' + Q + 'dg-key' + Q + '>提交判定</code>'
                + this._chip(decisions.join(' / '), 'ok') + '</div>'
                + '<div class=' + Q + 'dg-trow' + Q + '><code class=' + Q + 'dg-key' + Q + '>台账键</code>'
                + this._chip(String(face.key || '（空）'), 'muted')
                + this._chip('上限 ' + String(face.limit || 0) + ' 条', 'muted') + '</div>'
                + '</div>';
        }
        const problems = Array.isArray(face.problems) ? face.problems : [];
        if (problems.length) {
            html += '<div class=' + Q + 'dg-note dg-bad' + Q + '><b>台账自检报了问题</b>'
                + '（这些会让「办过没有」答错 —— 日历里多一条、或撤销指到别人那条上，都不报错）：</div>';
            html += problems.map((p) => '<div class=' + Q + 'dg-sub' + Q + '>' + escapeHtml(String(p)) + '</div>').join('');
        }
        html += '<div class=' + Q + 'dg-note' + Q + '>为什么判据要看闭集：双击 / 刷新 / 源句漂 / 撤后重办四种重复形态'
            + '各自处置相反（拦 / 拦 / 放行并作废旧条 / 放行），一旦状态与判定名漂了，'
            + '四种形态就会混成一种 —— 而混错的方向恰好是「用户点了两下，数据错一次」。</div>';
        return html;
    }
    /* [v3.66.0 · X2 第一切片] 跨 App 靶心协议卡（表自检 + 自等自证）。
     *   与「App 消费面矩阵」的分工：矩阵答「哪些 App 接上了哪些平台面」（静态接线面），
     *   本卡答「投靶心这套协议自身现在还自洽吗」—— 表坏了（kind 漂 / 归属写错）时
     *   用户点搜索结果会落在**别人的首屏**上，而那种病不报错、只是显示不对。
     *   内核只陈列，本视图只排版（与全页同规格：视图不自算读数）。 */
    _openRefHtml(pkg) {
        const face = (pkg && pkg.openRefFace) || null;
        if (!face || face.ok === undefined) {
            return '<div class=' + Q + 'dg-note dg-bad' + Q + '>跨 App 靶心协议读数读取失败（已降级）—— '
                + '这只说明本页取不到该面，**不代表**靶心投递就坏了。</div>';
        }
        let html = '<div class=' + Q + 'dg-sub' + Q + '>' + escapeHtml(face.line) + '</div>';
        const kinds = Array.isArray(face.kinds) ? face.kinds : [];
        if (kinds.length) {
            html += '<div class=' + Q + 'dg-table' + Q + '>' + kinds.map((r) =>
                '<div class=' + Q + 'dg-trow' + Q + '><code class=' + Q + 'dg-key' + Q + '>' + escapeHtml(r.kind) + '</code>'
                + this._chip(escapeHtml(r.label), 'muted')
                + this._chip('→ ' + escapeHtml(r.appId), 'ok') + '</div>').join('') + '</div>';
        }
        const problems = Array.isArray(face.problems) ? face.problems : [];
        if (problems.length) {
            html += '<div class=' + Q + 'dg-note dg-bad' + Q + '><b>表自检/自等自证报了问题</b>（这些会让点进来的用户落到别人的首屏）：</div>';
            html += problems.map((p) => '<div class=' + Q + 'dg-sub' + Q + '>' + escapeHtml(p) + '</div>').join('');
        }
        html += '<div class=' + Q + 'dg-note' + Q + '>自等自证为什么两侧都跑：只报「同一支笔写的两条判等」时，'
            + '一个**恒真**的判等函数也会让这面全绿 —— 故必须同时报「改一个字段就必须判不等」那一边。</div>';
        return html;
    }
    /* [v3.86.0 · 拓展计划 R-X2] 来源链协议卡（表自检 + 宿主这一轮的来源图读数）。
     *   与「跨 App 靶心协议」卡的分工：靶心卡答「这条结论**能不能落到**那一条上」
     *   （单点定位能力），本卡答「这条结论**从哪来、中途经过谁、上游没了会怎样**」
     *   （多点关系与失效传播）—— 两张卡常被混为一谈，摆在一起才看得出分工。
     *   三态互不同形（本页老规矩）：
     *     · 面缺席 → 说「读不到」并给归因，**不说**「本机没有来源关系」；
     *     · 图未跑 → 说「尚未取数」（这一轮还没跳），**不是**「查无此物」；
     *     · 有读数 → 分列陈列，并把被隔离的节点**按原因归类**（跨段 / 跨段边 / 不可见）。
     *   内核只陈列，本视图只排版（视图不自算读数是本仓纪律）。 */
    _provenanceHtml(pkg) {
        const face = (pkg && pkg.provenanceFace) || null;
        if (!face) {
            return '<div class=' + Q + 'dg-note dg-bad' + Q + '>读不到来源链协议面（已降级）—— '
                + '这是「本层读不出」，**不是**「本机没有来源关系」。</div>';
        }
        let html = '<div class=' + Q + 'dg-sub' + Q + '>' + escapeHtml(provenanceFaceText(face)) + '</div>';
        const nodeKinds = Array.isArray(face.nodeKinds) ? face.nodeKinds : [];
        if (nodeKinds.length) {
            html += '<div class=' + Q + 'dg-table' + Q + '>' + nodeKinds.map((r) =>
                '<div class=' + Q + 'dg-trow' + Q + '><code class=' + Q + 'dg-key' + Q + '>'
                + escapeHtml(r.icon + ' ' + r.kind) + '</code>'
                + this._chip(escapeHtml(r.label), 'muted')
                + this._chip(r.durable ? '可长期定位' : '不可长期定位（同名会有多条）', r.durable ? 'ok' : 'warn')
                + '</div>').join('') + '</div>';
        }
        const edgeKinds = Array.isArray(face.edgeKinds) ? face.edgeKinds : [];
        if (edgeKinds.length) {
            html += '<div class=' + Q + 'dg-table' + Q + '>' + edgeKinds.map((r) =>
                '<div class=' + Q + 'dg-trow' + Q + '><code class=' + Q + 'dg-key' + Q + '>'
                + escapeHtml(r.kind) + '</code>' + this._chip(escapeHtml(r.label), 'muted') + '</div>').join('') + '</div>';
        }
        /* 读数面：**图未跑**与**图跑了但空**必须分开说，绝不塌成一格。 */
        if (!face.hasGraph) {
            html += '<div class=' + Q + 'dg-note' + Q + '>宿主这一轮还没取数 —— 这张图是**跳跑刷新**的（与剧情时间无关），'
                + '看得到它才有读数。它**不代表**「本机没有来源关系」。</div>';
        } else {
            const c = face.counts || {};
            html += '<div class=' + Q + 'dg-table' + Q + '>'
                + this._chip('节点 ' + String(c.nodes || 0), 'muted')
                + this._chip('边 ' + String(c.edges || 0), 'muted')
                + this._chip('已失效 ' + String(c.withdrawn || 0), (c.withdrawn ? 'warn' : 'ok'))
                + this._chip('悬空 ' + String(c.dangling || 0), (c.dangling ? 'warn' : 'ok'))
                + this._chip('隔离/不可见 ' + String(c.blocked || 0), (c.blocked ? 'warn' : 'ok'))
                + this._chip('不可长期定位 ' + String(c.notDurable || 0), 'muted')
                + this._chip('派生 ' + String(c.derived || 0), 'muted')
                + this._chip('未取到的源 ' + String(c.gaps || 0), 'muted')
                + '</div>';
            /* 为什么「已失效」与「悬空」要分开两个格子：两者的**处置不同** ——
             *   前者等上游恢复（源被撤回），后者要去看看哪条不见了（上游认不出）。 */
            html += '<div class=' + Q + 'dg-note' + Q + '>「已失效」与「悬空」分列两格：前者是源被撤回 / 删除'
                + '（下游**留位显示失效**，不静默消失）；后者是上游认不出 / 不在场 —— 是同一条链上的两件事，处置相反。'
                + '「未取到的源」说的是**读不到**，不是「没有」。</div>';
            const blocked = Array.isArray(face.blocked) ? face.blocked : [];
            if (blocked.length) {
                html += '<div class=' + Q + 'dg-sub' + Q + '>被隔离/不可见的节点（**只报壳与原因，内容一个字不带**）：</div>';
                html += '<div class=' + Q + 'dg-table' + Q + '>' + blocked.map((b) =>
                    '<div class=' + Q + 'dg-trow' + Q + '><code class=' + Q + 'dg-key' + Q + '>'
                    + escapeHtml(b.kind || '?') + '</code>'
                    + this._chip(escapeHtml((face.blockText && face.blockText[b.reason]) || b.reason || 'unknown'), 'warn')
                    + this._chip(b.hasRef ? '本来有靶心' : '无靶心', 'muted') + '</div>').join('') + '</div>';
            }
            if (face.chainText) {
                html += '<div class=' + Q + 'dg-sub' + Q + '>' + escapeHtml(face.chainText) + '</div>';
            }
        }
        const problems = Array.isArray(face.problems) ? face.problems : [];
        if (problems.length) {
            html += '<div class=' + Q + 'dg-note dg-bad' + Q + '><b>表自检/自等自证报了问题</b>（这些会让用户在关系图上看到错的来源）：</div>';
            html += problems.map((p) => '<div class=' + Q + 'dg-sub' + Q + '>' + escapeHtml(p) + '</div>').join('');
        }
        html += '<div class=' + Q + 'dg-note' + Q + '>撤回判定只认调用方**显式声明读过**的那一类源：'
            + '只凭「图里有这个 kind 的一条」证明不了「这一类全在」—— 拿部分当全部就是把「读不到」当「没有」；'
            + '上游撤回时悬空边也会把失效传下去，否则「上游撤回」会退化成「莫名其妙悬空」。</div>';
        return html;
    }
    _sessionGateHtml(pkg) {
        const face = (pkg && pkg.sessionGate) || null;
        if (!face) {
            return '<div class=' + Q + 'dg-note dg-bad' + Q + '>读不到会话世代栅栏面（已降级）—— '
                + '这是「本层读不出」，**不是**「没有被挡下的回信」。</div>';
        }
        let html = '<div class=' + Q + 'dg-sub' + Q + '>' + escapeHtml(sessionGateFaceText(face)) + '</div>';
        if (face.ok !== true) return html;
        if (!face.count) {
            html += '<div class=' + Q + 'dg-note' + Q + '>零条是**正常**读数：本轮没有跨会话回信落地，'
                + '不代表栅栏没生效（栅栏只在该挡的时候出现读数）。</div>';
            return html;
        }
        const rows = Array.isArray(face.rows) ? face.rows : [];
        html += '<div class=' + Q + 'dg-table' + Q + '>' + rows.map((r) => (
            '<div class=' + Q + 'dg-trow' + Q + '><code class=' + Q + 'dg-key' + Q + '>'
            + escapeHtml(String(r.domain || 'unknown')) + '</code>'
            + this._chip(String(r.reason || 'unknown'), 'warn')
            + '<span class=' + Q + 'dg-face' + Q + '>' + escapeHtml(String(r.text || '')) + '</span></div>'
        )).join('') + '</div>';
        html += '<div class=' + Q + 'dg-note' + Q + '>口径：被挡下的回信**一条都没落盘**（不写正文、不推游标、不点红点），'
            + '账本有界（只留最近若干条）—— 遥测本身不得成为新的泄漏源。</div>';
        return html;
    }
    /** [v3.67.0 · 拓展计划 X3] 日程提醒协议卡：四源归一结果 + 账本状态 + 缺口。
     *  与 _openRefHtml 同规格：内核只陈列，本视图只排版（视图不自算读数是本仓纪律）。 */
    _scheduleHtml(pkg) {
        const face = (pkg && pkg.scheduleFace) || null;
        if (!face) {
            return '<div class=' + Q + 'dg-note dg-bad' + Q + '>读不到日程提醒协议面（已降级）—— '
                + '这是「本层读不出」，**不是**「没有到期项」。</div>';
        }
        let html = '<div class=' + Q + 'dg-sub' + Q + '>' + escapeHtml(scheduleFaceText(face)) + '</div>';
        const sources = Array.isArray(face.sources) ? face.sources : [];
        if (sources.length) {
            html += '<div class=' + Q + 'dg-table' + Q + '>' + sources.map((r) =>
                '<div class=' + Q + 'dg-trow' + Q + '><code class=' + Q + 'dg-key' + Q + '>' + escapeHtml(r.source) + '</code>'
                + this._chip(escapeHtml(r.label), 'muted')
                + this._chip(r.timeBasis === 'story' ? '剧情基' : '现实基', r.timeBasis === 'story' ? 'ok' : 'warn')
                + this._chip(r.deliver === 'self' ? '自带投递' : '协议层投', r.deliver === 'self' ? 'muted' : 'ok')
                + '</div>').join('') + '</div>';
        }
        const gaps = Array.isArray(face.gaps) ? face.gaps : [];
        if (gaps.length) {
            html += '<div class=' + Q + 'dg-note' + Q + '>缺口（这些源本轮没取数或剧情钟读不出）：</div>';
            html += gaps.map((g) => '<div class=' + Q + 'dg-sub' + Q + '>'
                + escapeHtml(String(g.source || '')) + '：' + escapeHtml(String(g.reason || '')) + '</div>').join('');
        }
        const problems = Array.isArray(face.problems) ? face.problems : [];
        if (problems.length) {
            html += '<div class=' + Q + 'dg-note dg-bad' + Q + '><b>表自检/账本自检报了问题</b>：</div>';
            html += problems.map((p) => '<div class=' + Q + 'dg-sub' + Q + '>' + escapeHtml(p) + '</div>').join('');
        }
        return html;
     }
     /** [v3.68.0 · 拓展计划 X4] 财务总览协议卡：七源归一结果 + 结算账本状态 + 缺口。
      *  与 _scheduleHtml 同规格：内核只陈列，本视图只排版。 */
     _financeHtml(pkg) {
         const face = (pkg && pkg.financeFace) || null;
         if (!face) {
             return '<div class=' + Q + 'dg-note dg-bad' + Q + '>读不到财务总览协议面（已降级）—— '
                 + '这是「本层读不出」，**不是**「没钱」。</div>';
         }
         let html = '<div class=' + Q + 'dg-sub' + Q + '>' + escapeHtml(financeFaceText(face)) + '</div>';
         const sources = Array.isArray(face.sources) ? face.sources : [];
         if (sources.length) {
             html += '<div class=' + Q + 'dg-table' + Q + '>' + sources.map((r) =>
                 '<div class=' + Q + 'dg-trow' + Q + '><code class=' + Q + 'dg-key' + Q + '>' + escapeHtml(r.source) + '</code>'
                 + this._chip(escapeHtml(r.label), 'muted')
                 + this._chip(escapeHtml(r.currency), r.currency === 'CNY' ? 'ok' : 'warn')
                 + this._chip(r.certainty === 'fact' ? '事实' : (r.certainty === 'suggestion' ? '建议' : '预测'), r.certainty === 'fact' ? 'ok' : 'warn')
                 + '</div>').join('') + '</div>';
         }
         const gaps = Array.isArray(face.gaps) ? face.gaps : [];
         if (gaps.length) {
             html += '<div class=' + Q + 'dg-note' + Q + '>缺口（这些来源本轮没打开或读不出）：</div>';
             html += gaps.map((g) => '<div class=' + Q + 'dg-sub' + Q + '>'
                 + escapeHtml(String(g.source || '')) + '：' + escapeHtml(String(g.reason || '')) + '</div>').join('');
         }
         const problems = Array.isArray(face.problems) ? face.problems : [];
         if (problems.length) {
             html += '<div class=' + Q + 'dg-note dg-bad' + Q + '><b>表自检/账本自检报了问题</b>：</div>';
             html += problems.map((p) => '<div class=' + Q + 'dg-sub' + Q + '>' + escapeHtml(p) + '</div>').join('');
         }
         return html;
     }
     /** [v3.87.0 · 拓展计划 R-X3] 财务提交向导协议卡：四态表 + 结算草稿 + 提交账本 + 预览。
      *  与 _financeHtml 分工：那张卡答「各来源各有多少钱」；本卡答「建议 → 已确认」这条路通不通。
      *  三态不同形（面缺席 / 尚未取数 / 有读数）。 */
     _financeCommitHtml(pkg) {
         const face = (pkg && pkg.financeCommitFace) || null;
         if (!face) {
             return '<div class=' + Q + 'dg-note dg-bad' + Q + '>读不到财务提交协议面（已降级）—— '
                 + '这是「本层读不出」，**不是**「没有待确认的提交」。</div>';
         }
         let html = '<div class=' + Q + 'dg-sub' + Q + '>' + escapeHtml(financeCommitFaceText(face)) + '</div>';
         const states = Array.isArray(face.states) ? face.states : [];
         if (states.length) {
             html += '<div class=' + Q + 'dg-table' + Q + '>' + states.map((r) =>
                 '<div class=' + Q + 'dg-trow' + Q + '><code class=' + Q + 'dg-key' + Q + '>' + escapeHtml(r.key) + '</code>'
                 + this._chip(escapeHtml(r.label), 'muted')
                 + '<span class=' + Q + 'dg-sub' + Q + '>' + escapeHtml(r.text) + '</span>'
                 + '</div>').join('') + '</div>';
         }
         html += '<div class=' + Q + 'dg-note' + Q + '>结算草稿：'
             + (face.draftPresent
                 ? escapeHtml(String(face.draftLineCount)) + ' 行 · 落账 owner ' + (face.draftOwnerWritable ? '本机可写' : '上游写（本机不代记）')
                 : (face.draftLineCount === 0 ? '这一轮没取到（旅行记账没打开不算「没有待结算」）' : '—'))
             + '</div>';
         html += '<div class=' + Q + 'dg-note' + Q + '>提交账本：'
             + (face.ledgerRead
                 ? escapeHtml(String((face.ledger && face.ledger.total) || 0)) + ' 条（提交 ' + escapeHtml(String((face.ledger && face.ledger.committed) || 0)) + '）'
                 : '<b>读不到</b>（**不是「没有提交」**）')
             + (face.duplicate ? ' · 已提交过（幂等命中，不重复记账）' : '')
             + '</div>';
         const problems = Array.isArray(face.problems) ? face.problems : [];
         if (problems.length) {
             html += '<div class=' + Q + 'dg-note dg-bad' + Q + '><b>四态/幂等地基自检报了问题</b>：</div>';
             html += problems.map((p) => '<div class=' + Q + 'dg-sub' + Q + '>' + escapeHtml(p) + '</div>').join('');
         }
         return html;
     }
    /** [v3.69.0 · 拓展计划 X5] 社媒知情边界协议卡：知情账本状态 + 表自检。
      *  与 _financeHtml 同规格：内核只陈列，本视图只排版。 */
    /** [v3.89.0 · 拓展计划 R-X5] 声明式工作流协议卡：九态表 + 三档权限 + 流程步骤 + 运行台账读数。
     *  与 R-X1..R-X4 四张卡分工：那四张各答「某一面的读数对不对」；本卡答
     *  「把几步串成一条流水这条路通不通（默认 dry-run / 幂等 / 不执行任意脚本）」。
     *  三态不同形（面缺席 / 尚未取数 / 有读数）。 */
    /** [v3.90.0 · 拓展计划 R-X6] 创作工作台协议卡：五类素材状态 + 四类检查 + 目标 owner + 发布台账三态。
     *  与 _workflowHtml 同规格：内核只陈列，本视图只排版；三态不同形（面缺席 / 尚未取数 / 有读数）。 */
    /** [v3.91.0 · 拓展计划 R-X7] 本地备份与恢复协议卡：范围四维 + 两分面 + 迁移表 + 键枚举/台账三态 + 计划计数。
     *  与 _workflowHtml / _creationWorkbenchHtml 同规格：内核只陈列，本视图只排版。 */
    _backupHtml(pkg) {
        const face = (pkg && pkg.backupFace) || null;
        if (!face) {
            return '<div class=' + Q + 'dg-note dg-bad' + Q + '>读不到备份协议面（已降级）—— '
                + '这是「本层读不出」，**不是**「没有数据」。</div>';
        }
        let html = '<div class=' + Q + 'dg-sub' + Q + '>' + escapeHtml(backupFaceText(face)) + '</div>';
        const dims = Array.isArray(face.dims) ? face.dims : [];
        if (dims.length) {
            html += '<div class=' + Q + 'dg-table' + Q + '>' + dims.map((d) =>
                '<div class=' + Q + 'dg-trow' + Q + '><code class=' + Q + 'dg-key' + Q + '>' + escapeHtml(d.key) + '</code>'
                + this._chip(escapeHtml(d.label), 'muted')
                + '<span class=' + Q + 'dg-sub' + Q + '>' + escapeHtml(String(d.note || '')) + '</span>'
                + '</div>').join('') + '</div>';
        }
        const scopes = Array.isArray(face.scopes) ? face.scopes : [];
        if (scopes.length) {
            html += '<div class=' + Q + 'dg-table' + Q + '>' + scopes.map((sc) =>
                '<div class=' + Q + 'dg-trow' + Q + '><code class=' + Q + 'dg-key' + Q + '>' + escapeHtml(sc.key) + '</code>'
                + this._chip(escapeHtml(sc.label), 'muted')
                + '<span class=' + Q + 'dg-sub' + Q + '>' + escapeHtml(String(sc.note || '')) + '</span>'
                + '</div>').join('') + '</div>';
        }
        html += '<div class=' + Q + 'dg-note' + Q + '>迁移表：' + escapeHtml(face.migrationLine || '（无）')
            + '（当前 schema v' + escapeHtml(String(face.schema)) + '；旧包要么明确迁移要么明确拒绝，不静默丢字段）</div>';
        const keys = face.keys || {};
        html += '<div class=' + Q + 'dg-note' + Q + '>键枚举：'
            + (keys.readable === null ? '尚未取数' : keys.readable
                ? ('会话面 ' + escapeHtml(String(keys.chat)) + ' · 全局面 ' + escapeHtml(String(keys.global)))
                : '<b>读不到</b>（**不是「没有数据」**）：' + escapeHtml(String(keys.why || '')))
            + '</div>';
        const led = face.ledger || {};
        html += '<div class=' + Q + 'dg-note' + Q + '>备份台账：'
            + (led.readable === null ? '尚未取数' : led.readable
                ? escapeHtml(String(led.count)) + ' 条'
                : '<b>读不到</b>（**不是「没备份过」**）')
            + '</div>';
        if (face.packLine) html += '<div class=' + Q + 'dg-note' + Q + '>包体：' + escapeHtml(String(face.packLine)) + '</div>';
        if (face.planLine) html += '<div class=' + Q + 'dg-note' + Q + '>导入计划：' + escapeHtml(String(face.planLine)) + '</div>';
        if (face.undoCount) html += '<div class=' + Q + 'dg-note' + Q + '>可撤销项 ' + escapeHtml(String(face.undoCount)) + ' 个（按写入逆序）</div>';
        const problems = Array.isArray(face.problems) ? face.problems : [];
        if (problems.length) {
            html += '<div class=' + Q + 'dg-note dg-bad' + Q + '><b>范围/分面/迁移地基自检报了问题</b>：</div>';
            html += problems.map((p) => '<div class=' + Q + 'dg-sub' + Q + '>' + escapeHtml(p) + '</div>').join('');
        }
        return html;
    }
    _creationWorkbenchHtml(pkg) {
        const face = (pkg && pkg.creationWorkbenchFace) || null;
        if (!face) {
            return '<div class=' + Q + 'dg-note dg-bad' + Q + '>读不到创作工作台协议面（已降级）—— '
                + '这是「本层读不出」，**不是**「没有素材」。</div>';
        }
        let html = '<div class=' + Q + 'dg-sub' + Q + '>' + escapeHtml(creationWorkbenchFaceText(face)) + '</div>';
        const kinds = Array.isArray(face.kinds) ? face.kinds : [];
        if (kinds.length) {
            html += '<div class=' + Q + 'dg-table' + Q + '>' + kinds.map((k) =>
                '<div class=' + Q + 'dg-trow' + Q + '><code class=' + Q + 'dg-key' + Q + '>' + escapeHtml(k.key) + '</code>'
                + this._chip(escapeHtml(k.label), 'muted')
                + '<span class=' + Q + 'dg-sub' + Q + '>' + (k.publishable ? '可作发布载荷' : '上下文素材（不作发布载荷）') + '</span>'
                + '</div>').join('') + '</div>';
        }
        const states = Array.isArray(face.states) ? face.states : [];
        if (states.length) {
            html += '<div class=' + Q + 'dg-table' + Q + '>' + states.map((r) =>
                '<div class=' + Q + 'dg-trow' + Q + '>' + this._chip(escapeHtml(r.label), r.state === 'unreadable' ? 'muted' : '')
                + '<span class=' + Q + 'dg-sub' + Q + '>' + escapeHtml(String(r.note || '')) + '</span>'
                + '</div>').join('') + '</div>';
        }
        const checks = Array.isArray(face.checks) ? face.checks : [];
        html += '<div class=' + Q + 'dg-note' + Q + '>发布前检查四类：' + escapeHtml(face.checksLine || '—')
            + '（前三类是 blocker：缺素材 / 坏链接 / 目标权限；敏感类是需确认）</div>';
        if (checks.length) {
            html += '<div class=' + Q + 'dg-table' + Q + '>' + checks.map((c) =>
                '<div class=' + Q + 'dg-trow' + Q + '><code class=' + Q + 'dg-key' + Q + '>' + escapeHtml(c.code) + '</code>'
                + this._chip(escapeHtml(c.label), c.level === 'blocker' ? '' : 'muted')
                + '<span class=' + Q + 'dg-sub' + Q + '>' + (c.level === 'blocker' ? '不通过即不得显示发布成功' : '需显式确认') + '</span>'
                + '</div>').join('') + '</div>';
        }
        const pubs = face.published || {};
        html += '<div class=' + Q + 'dg-note' + Q + '>发布台账：'
            + (pubs.readable === null ? '尚未取数' : pubs.readable
                ? escapeHtml(String(pubs.count ?? '—')) + ' 条'
                : '<b>读不到</b>（**不是「没发过」**）')
            + '</div>';
        const owners = Array.isArray(face.owners) ? face.owners : [];
        if (owners.length) {
            html += '<div class=' + Q + 'dg-table' + Q + '>' + owners.map((o) =>
                '<div class=' + Q + 'dg-trow' + Q + '><code class=' + Q + 'dg-key' + Q + '>' + escapeHtml(o.target) + '</code>'
                + '<span class=' + Q + 'dg-sub' + Q + '>' + escapeHtml(o.what || o.owner) + '</span>'
                + '</div>').join('') + '</div>';
        }
        const steps = Array.isArray(face.steps) ? face.steps : [];
        if (steps.length) {
            html += '<div class=' + Q + 'dg-table' + Q + '>' + steps.map((st) =>
                '<div class=' + Q + 'dg-trow' + Q + '>' + this._chip(escapeHtml(st.label), st.writes ? '' : 'muted')
                + '<span class=' + Q + 'dg-sub' + Q + '>' + escapeHtml(st.line || '') + '</span>'
                + '</div>').join('') + '</div>';
        }
        if (face.planLine) {
            html += '<div class=' + Q + 'dg-note' + Q + '>当前计划：' + escapeHtml(String(face.planLine)) + '</div>';
        }
        const problems = Array.isArray(face.problems) ? face.problems : [];
        if (problems.length) {
            html += '<div class=' + Q + 'dg-note dg-bad' + Q + '><b>五类/检查/owner 地基自检报了问题</b>：</div>';
            html += problems.map((p) => '<div class=' + Q + 'dg-sub' + Q + '>' + escapeHtml(p) + '</div>').join('');
        }
        return html;
    }
    /** [v3.92.0 · 拓展计划 R-X8] 宿主与能力健康协议卡：六项能力四态行（含替代操作）+ 设备身份 + 零写入证据。
     *  与 _backupHtml / _workflowHtml 同规格：内核只陈列，本视图只排版；三态不同形。
     *  ★ 状态符号是**本卡局部**的（不是模块级第二份实现）：它只服务「不只依赖颜色」这一条验收，
     *    文案唯一实现仍在内核（CAP_STATE_TEXT，经 face.rows[].stateText 送达）。 */
    _capHealthHtml(pkg) {
        const symOfState = (st) => (st === 'ok' ? '[可用]'
            : (st === 'partial' ? '[部分]' : (st === 'unavailable' ? '[不可用]' : '[未验证]')));
        const toneOfState = (st) => (st === 'ok' ? 'ok' : (st === 'unverified' ? 'muted' : 'bad'));
        const face = (pkg && pkg.capHealthFace) || null;
        if (!face) {
            return '<div class=' + Q + 'dg-note dg-bad' + Q + '>读不到能力体检协议面（已降级）—— '
                + '这是「本层读不出」，**不是**「六项能力都不可用」。</div>';
        }
        let html = '<div class=' + Q + 'dg-sub' + Q + '>' + escapeHtml(capHealthFaceText(face)) + '</div>';
        /* 设备身份：本机 / 宿主 / 上游（功能点 ①）。与「能力四态」分开摆 —— 前者是身份，后者是处境。 */
        if (face.hostLine) {
            html += '<div class=' + Q + 'dg-note' + Q + '>' + escapeHtml(String(face.hostLine))
                + '（宿主版本读不出与「宿主不支持」是两件事：前者去确认装没装，后者去换环境）</div>';
        }
        const rows = Array.isArray(face.rows) ? face.rows : [];
        if (!rows.length) {
            html += '<div class=' + Q + 'dg-note' + Q + '>'
                + (face.linked ? '能力读数尚未取数（**不是**「六项都不可用」）' : '语义：读数口不在位（咽喉未挂）')
                + '</div>';
        } else {
            html += '<div class=' + Q + 'dg-table' + Q + '>' + rows.map((r) => {
                const bits = '<div class=' + Q + 'dg-trow' + Q + '><code class=' + Q + 'dg-key' + Q + '>' + escapeHtml(r.label || r.id) + '</code>'
                    + this._chip(symOfState(r.state) + ' ' + String(r.state || ''), toneOfState(r.state))
                    + '<span class=' + Q + 'dg-sub' + Q + '>' + escapeHtml(String(r.stateText || '')) + '</span>'
                    + '</div>';
                const why = r.why ? ('<div class=' + Q + 'dg-sub' + Q + '>' + escapeHtml(r.why) + '</div>') : '';
                /* 验收②：缺能力时给替代操作（不可用 / 部分可用才给；未验证不需要动手）。 */
                const fb = (r.state === 'unavailable' || r.state === 'partial')
                    ? ('<div class=' + Q + 'dg-note' + Q + '>替代操作（顺序即优先级）：'
                        + escapeHtml((r.fallbacks || []).join(' -> ')) + '</div>')
                    : (r.state === 'unverified'
                        ? ('<div class=' + Q + 'dg-note' + Q + '>现在不必动手：跑一次才知道（未验证不是坏）</div>')
                        : '');
                return bits + why + fb;
            }).join('') + '</div>';
            html += '<div class=' + Q + 'dg-note' + Q + '>四态计数：可用 '
                + escapeHtml(String((face.counts && face.counts.ok) || 0)) + ' · 部分可用 '
                + escapeHtml(String((face.counts && face.counts.partial) || 0)) + ' · 不可用 '
                + escapeHtml(String((face.counts && face.counts.unavailable) || 0)) + ' · 未验证 '
                + escapeHtml(String((face.counts && face.counts.unverified) || 0))
                + '（未验证 = **没测过**，不等于坏）</div>';
        }
        if (face.crossLine) {
            html += '<div class=' + Q + 'dg-note' + Q + '>跨仓联动：' + escapeHtml(String(face.crossLine))
                + (face.crossStale ? '（版本读不出与版本偏低处置相反：前者去确认装没装，后者去升级）' : '') + '</div>';
        }
        /* 验收③的可见证据：检测本身零写入。取不到就如实说「取不到」，不写 0。 */
        html += '<div class=' + Q + 'dg-note' + Q + '>检测副作用：'
            + (face.writes === null ? '写入计数<b>取不到</b>（不是 0）' : ('写入计数 ' + escapeHtml(String(face.writes))))
            + '（能力判定内核零 import 零 IO ⇒ 结构上不可能写存储 / 发网络 / 调模型）</div>';
        const problems = Array.isArray(face.problems) ? face.problems : [];
        if (problems.length) {
            html += '<div class=' + Q + 'dg-note dg-bad' + Q + '><b>四态/替代操作/跨仓段地基自检报了问题</b>：</div>';
            html += problems.map((p) => '<div class=' + Q + 'dg-sub' + Q + '>' + escapeHtml(p) + '</div>').join('');
        }
        return html;
    }
    _workflowHtml(pkg) {
        const face = (pkg && pkg.workflowFace) || null;
        if (!face) {
            return '<div class=' + Q + 'dg-note dg-bad' + Q + '>读不到工作流协议面（已降级）—— '
                + '这是「本层读不出」，**不是**「没有流程」。</div>';
        }
        let html = '<div class=' + Q + 'dg-sub' + Q + '>' + escapeHtml(workflowFaceText(face)) + '</div>';
        const states = Array.isArray(face.states) ? face.states : [];
        if (states.length) {
            html += '<div class=' + Q + 'dg-table' + Q + '>' + states.map((r) =>
                '<div class=' + Q + 'dg-trow' + Q + '><code class=' + Q + 'dg-key' + Q + '>' + escapeHtml(r.key) + '</code>'
                + this._chip(escapeHtml(r.label), 'muted')
                + '<span class=' + Q + 'dg-sub' + Q + '>' + escapeHtml(r.text) + '</span>'
                + '</div>').join('') + '</div>';
        }
        html += '<div class=' + Q + 'dg-note' + Q + '>权限三档：' + escapeHtml(face.levelLine || '—')
            + '（书面写步必须指向可写 owner；表外名字一律不认）</div>';
        const runs = face.runs || {};
        html += '<div class=' + Q + 'dg-note' + Q + '>运行台账：'
            + (face.runReadable === null ? '尚未取数' : face.runReadable
                ? escapeHtml(String(runs.total ?? '—')) + ' 条'
                : '<b>读不到</b>（**不是「没跑过」**）')
            + (face.lastRun ? ' · 上次运行 ' + escapeHtml(String(face.lastRun.flowId)) + ' · ' + escapeHtml(String(face.lastRun.state)) : ' · 还没跑过任何一条')
            + '</div>';
        const flows = Array.isArray(face.flows) ? face.flows : [];
        if (flows.length) {
            html += '<div class=' + Q + 'dg-table' + Q + '>' + flows.map((f) =>
                '<div class=' + Q + 'dg-trow' + Q + '>' + this._chip(escapeHtml(f.label || f.id), f.blocked ? 'muted' : '')
                + (f.blocked ? '<span class=' + Q + 'dg-sub' + Q + '>开不了工</span>' : '')
                + (f.needsConfirm ? '<span class=' + Q + 'dg-sub' + Q + '>写步需显式确认</span>' : '')
                + '</div>').join('') + '</div>';
            const stepBits = flows.map((f) => (Array.isArray(f.steps) ? f.steps.length : 0)).reduce((a, b) => a + b, 0);
            html += '<div class=' + Q + 'dg-note' + Q + '>步骤合计 ' + escapeHtml(String(stepBits))
                + ' 步（每步都声明输入 / 输出 / 权限 / owner；单条上限 ' + escapeHtml(String(face.stepsMax)) + ' 步）</div>';
        }
        const problems = Array.isArray(face.problems) ? face.problems : [];
        if (problems.length) {
            html += '<div class=' + Q + 'dg-note dg-bad' + Q + '><b>九态/权限/dry-run 地基自检报了问题</b>：</div>';
            html += problems.map((p) => '<div class=' + Q + 'dg-sub' + Q + '>' + escapeHtml(p) + '</div>').join('');
        }
        return html;
    }
    /** [v3.88.0 · 拓展计划 R-X4] 跳项目续玩工作台协议卡：三态表 + 项目清单 + 影响范围 + 缺口。
     *  与既有受控恢复交接卡分工：那张答「这一次恢复的预检过了没有」；本卡答「跳项目续玩这条路通不通」。 */
    /* [第三期 R3-O3] 群聊节奏卡:与 _workflowHtml 同范式(只转发与排版,不自己判读数)。
    /* 四态归因词与四态私密度都在这里面职一次拆开给读者:「读不到」与「不行」不同形。 */
    /* [第三期 R3-X5] 人物回忆册卡:与 _groupPaceHtml 同范式(只转发与排版)。
    /* 三份归属与上游五态都在这里拆开给读者:「读不到」与「没什么可回忆的」不同形。 */
    /* [第三期 R3-X3] 约会可玩流程卡:与 _relationAlbumHtml 同范式(只转发与排版)。
    /* 五步台面与八词归因都在这里拆开给读者;
     *   「到点了就当到了」与「等人证」必须在界面上看得出区别。 */
    /* [第三期 R3-O2] 视角卡卡:与 _relationAlbumHtml 同范式(只转发与排版)。
     *   ★ 四格**分列**给读者看(亲历 / 听说 / 误信 / 明确不知 / 未记录),
     *     并把「未记录」与「明确不知」在版面上分开 —— 合并任意两格就会把
     *     「我们没记过」读成「该角色确实不知道」,那正是上游明令禁止的一条。
     *   面缺席时的话术与「没记过」不同形:前者是「本层读不出」,后者是「真跑过、没轨迹」。 */
    /**
     * [v4.89.0 · 第九批缝入] 子系统自检卡。纯渲染：全部文案来自 `selfCheckFaceText`。
     *   与能力体检卡**并列**（分工：那张量「六项能力现在通不通」，本卡量「十一件内核自检还绿不绿」）。
     */
    _selfCheckHtml(pkg) {
        const face = (pkg && pkg.selfCheckFace) || null;
        if (!face) {
            return '<div class=' + Q + 'dg-note dg-bad' + Q + '>读不到子系统自检面（已降级）—— '
                + '这是「本层读不出」，**不是**「全部自检通过」。</div>';
        }
        let html = '<div class=' + Q + 'dg-sub' + Q + '>' + escapeHtml(selfCheckFaceText(face)) + '</div>';
        const lines = (face.lines && typeof face.lines === 'object') ? face.lines : {};
        const keys = Object.keys(lines);
        if (keys.length) {
            html += '<div class=' + Q + 'dg-table' + Q + '>' + keys.map((k) =>
                '<div class=' + Q + 'dg-trow' + Q + '><code class=' + Q + 'dg-key' + Q + '>'
                + escapeHtml(k) + '</code><span class=' + Q + ' dg-sub' + Q + '>'
                + escapeHtml(String(lines[k])) + '</span></div>').join('') + '</div>';
        }
        if (face.linked === false) {
            html += '<div class=' + Q + 'dg-note' + Q + '>语义：挂载点没起来。查启动段而不是查内核 —— '
                + '口不在位时一条内核都没检过，全绿是假象。</div>';
        }
        return html;
    }
    _perspectiveHtml(pkg) {
        const face = (pkg && pkg.perspectiveFace) || null;
        if (!face) {
            return '<div class=' + Q + 'dg-note dg-bad' + Q + '>读不到视角卡面(已降级) —— '
                + '这是「本层读不出」,**不是**「这个角色什么都不知道」。</div>';
        }
        let html = '<div class=' + Q + 'dg-sub' + Q + '>'
            + escapeHtml(perspectiveFaceText(face)) + '</div>';
        const slots = Array.isArray(face.slots) ? face.slots : [];
        if (slots.length) {
            html += '<div class=' + Q + 'dg-table' + Q + '>' + slots.map((r) =>
                '<div class=' + Q + 'dg-trow' + Q + '><code class=' + Q + 'dg-key' + Q + '>'
                + escapeHtml(r.key) + '</code>'
                + '<span class=' + Q + 'dg-sub' + Q + '>' + escapeHtml(r.text) + '</span>'
                + '</div>').join('') + '</div>';
        }
        const sample = face.sample || {};
        const verdict = face.verdict || {};
        const live = face.live || {};
        html += '<div class=' + Q + 'dg-note' + Q + '>本机上游面:<b>'
            + escapeHtml(String(live.state || 'unusable')) + '</b>'
            + '(能替沉默作证:' + (live.silentCapable ? '是' : '否') + ')。'
            + '样本格位:未记录 ' + escapeHtml(String(sample.unrecorded || 0))
            + ' / 明确不知 ' + escapeHtml(String(sample.unknown || 0))
            + '(两格不许并成一格)。'
            + '没记过的事判成 <b>' + escapeHtml(String(verdict.verdict || 'cannot-say'))
            + '</b>(归因 ' + escapeHtml(String(verdict.reason || '')) + ')。</div>';
        const problems = Array.isArray(face.problems) ? face.problems : [];
        if (problems.length) {
            html += '<div class=' + Q + 'dg-note dg-bad' + Q + '><b>内核自检报了问题</b>:</div>';
            html += '<div class=' + Q + 'dg-table' + Q + '>' + problems.map((x) =>
                '<div class=' + Q + 'dg-trow dg-bad' + Q + '>' + escapeHtml(String(x)) + '</div>').join('') + '</div>';
        }
        return html;
    }
    _datePlayHtml(pkg) {
        const face = (pkg && pkg.datePlayFace) || null;
        if (!face) {
            return '<div class=' + Q + 'dg-note dg-bad' + Q + '>读不到约会流程面(已降级) —— '
                + '这是「本层读不出」,**不是**「没有约定」。</div>';
        }
        let html = '<div class=' + Q + 'dg-sub' + Q + '>'
            + escapeHtml(datePlayFaceText(face)) + '</div>';
        const steps = Array.isArray(face.steps) ? face.steps : [];
        if (steps.length) {
            html += '<div class=' + Q + 'dg-note' + Q + '>五步:'
                + escapeHtml(steps.map((x) => x.label).join(' → '))
                + '。**到场必须等人证**(正文或用户确认)——'
                + '到点了就当到了是把时间当成了事实。</div>';
        }
        const reasons = Array.isArray(face.reasons) ? face.reasons : [];
        if (reasons.length) {
            html += '<div class=' + Q + 'dg-table' + Q + '>' + reasons.map((r) =>
                '<div class=' + Q + 'dg-trow' + Q + '><code class=' + Q + 'dg-key' + Q + '>'
                + escapeHtml(r.key) + '</code>'
                + '<span class=' + Q + 'dg-sub' + Q + '>' + escapeHtml(r.text) + '</span>'
                + '</div>').join('') + '</div>';
        }
        const sample = face.sample || {};
        html += '<div class=' + Q + 'dg-note' + Q + '>样本实测:当前能做 '
            + escapeHtml(String(sample.ready || '无')) + ' · 到场步骤状态 '
            + escapeHtml(String(sample.arriveState || '—')) + ' · 回档后作废 '
            + escapeHtml(String(sample.rolledStale || 0)) + ' 步 · '
            + (sample.hasDraft ? '有回顾草稿' : '**没互动故不给回顾草稿**') + '</div>';
        const problems = Array.isArray(face.problems) ? face.problems : [];
        if (problems.length) {
            html += '<div class=' + Q + 'dg-note dg-bad' + Q + '><b>内核自检报了问题</b>:</div>';
            html += '<div class=' + Q + 'dg-table' + Q + '>' + problems.map((x) =>
                '<div class=' + Q + 'dg-trow dg-bad' + Q + '>' + escapeHtml(String(x)) + '</div>').join('') + '</div>';
        }
        return html;
    }
    _relationAlbumHtml(pkg) {
        const face = (pkg && pkg.relationAlbumFace) || null;
        if (!face) {
            return '<div class=' + Q + 'dg-note dg-bad' + Q + '>读不到人物回忆册面(已降级) —— '
                + '这是「本层读不出」,**不是**「你们没什么可回忆的」。</div>';
        }
        let html = '<div class=' + Q + 'dg-sub' + Q + '>'
            + escapeHtml(relationAlbumFaceText(face)) + '</div>';
        const scopes = Array.isArray(face.scopes) ? face.scopes : [];
        if (scopes.length) {
            html += '<div class=' + Q + 'dg-table' + Q + '>' + scopes.map((r) =>
                '<div class=' + Q + 'dg-trow' + Q + '><code class=' + Q + 'dg-key' + Q + '>'
                + escapeHtml(r.key) + '</code>'
                + '<span class=' + Q + 'dg-sub' + Q + '>' + escapeHtml(r.text) + '</span>'
                + '</div>').join('') + '</div>';
            html += '<div class=' + Q + 'dg-note' + Q + '>三份归属**不得合并**:'
                + '把「听说」混进「共同经历」就是把没发生过的事写成两人的回忆。</div>';
        }
        const kinds = Array.isArray(face.kinds) ? face.kinds : [];
        if (kinds.length) {
            html += '<div class=' + Q + 'dg-note' + Q + '>纪念页素材:'
                + escapeHtml(kinds.map((x) => x.label).join(' / '))
                + '。每条素材都必须带**出处**(楼层或事件 id)——无出处的「共同回忆」与编造无异。</div>';
        }
        const up = face.upstream || {};
        const states = Array.isArray(face.states) ? face.states : [];
        if (states.length) {
            html += '<div class=' + Q + 'dg-table' + Q + '>' + states.map((r) =>
                '<div class=' + Q + 'dg-trow' + Q + '><code class=' + Q + 'dg-key' + Q + '>'
                + escapeHtml(r.key) + '</code>'
                + '<span class=' + Q + 'dg-sub' + Q + '>' + escapeHtml(r.text) + '</span>'
                + '</div>').join('') + '</div>';
        }
        html += '<div class=' + Q + 'dg-note' + Q + '>上游转折面(relationHistory):**'
            + escapeHtml(String(up.state || '—')) + '**'
            + (Number(up.pairs) ? (' · ' + escapeHtml(String(up.pairs)) + ' 对人物')
                : ' —— 转折面不在场时,不拿一个空转折列表冒充「你们关系没变过」')
            + '</div>';
        const problems = Array.isArray(face.problems) ? face.problems : [];
        if (problems.length) {
            html += '<div class=' + Q + 'dg-note dg-bad' + Q + '><b>内核自检报了问题</b>:</div>';
            html += '<div class=' + Q + 'dg-table' + Q + '>' + problems.map((x) =>
                '<div class=' + Q + 'dg-trow dg-bad' + Q + '>' + escapeHtml(String(x)) + '</div>').join('') + '</div>';
        }
        return html;
    }
    _groupPaceHtml(pkg) {
        const face = (pkg && pkg.groupPaceFace) || null;
        if (!face) {
            return '<div class=' + Q + 'dg-note dg-bad' + Q + '>读不到群聊节奏面(已降级) —— '
                + '这是「本层读不出」,**不是**「没人说话」。</div>';
        }
        let html = '<div class=' + Q + 'dg-sub' + Q + '>'
            + escapeHtml(groupPaceFaceText(face)) + '</div>';
        const reasons = Array.isArray(face.reasons) ? face.reasons : [];
        if (reasons.length) {
            html += '<div class=' + Q + 'dg-table' + Q + '>' + reasons.map((r) =>
                '<div class=' + Q + 'dg-trow' + Q + '><code class=' + Q + 'dg-key' + Q + '>'
                + escapeHtml(r.key) + '</code>'
                + '<span class=' + Q + 'dg-sub' + Q + '>' + escapeHtml(r.text) + '</span>'
                + '</div>').join('') + '</div>';
        }
        const privacy = Array.isArray(face.privacy) ? face.privacy : [];
        if (privacy.length) {
            html += '<div class=' + Q + 'dg-note' + Q + '>私密度四档与它们要求的**最低**关系刻度:`'
                + escapeHtml(privacy.map((x) => x.key + '→' + (x.label || '无下限')).join(' / '))
                + '`。关系刻度**只判够不够格,不用来排序** </div>';
        }
        const pReasons = Array.isArray(face.privacyReasons) ? face.privacyReasons : [];
        if (pReasons.length) {
            html += '<div class=' + Q + 'dg-table' + Q + '>' + pReasons.map((r) =>
                '<div class=' + Q + 'dg-trow' + Q + '><code class=' + Q + 'dg-key' + Q + '>'
                + escapeHtml(r.key) + '</code>'
                + '<span class=' + Q + 'dg-sub' + Q + '>' + escapeHtml(r.text) + '</span>'
                + '</div>').join('') + '</div>';
        }
        const noFace = face.noFace || {};
        const sample = face.sample || {};
        html += '<div class=' + Q + 'dg-note' + Q + '>两种情形必须不同形: **空历史**('
            + '真的还没人说过话)报 ' + escapeHtml(String(sample.reason || '—'))
            + ' · **历史读不到**报 ' + escapeHtml(String(noFace.reason || '—')) + '</div>';
        html += '<div class=' + Q + 'dg-note' + Q + '>历史读不到时不拿空数组顶替;'
            + '没人够格时允许沉默,不为凑人数硬塞发言。</div>';
        const problems = Array.isArray(face.problems) ? face.problems : [];
        if (problems.length) {
            html += '<div class=' + Q + 'dg-note dg-bad' + Q + '><b>内核自检报了问题</b>:</div>';
            html += '<div class=' + Q + 'dg-table' + Q + '>' + problems.map((x) =>
                '<div class=' + Q + 'dg-trow dg-bad' + Q + '>' + escapeHtml(String(x)) + '</div>').join('') + '</div>';
        }
        return html;
    }

    _resumeWorkbenchHtml(pkg) {
        const face = (pkg && pkg.resumeWorkbenchFace) || null;
        if (!face) {
            return '<div class=' + Q + 'dg-note dg-bad' + Q + '>读不到续玩工作台协议面（已降级）—— '
                + '这是「本层读不出」，**不是**「没有选中项目」。</div>';
        }
        let html = '<div class=' + Q + 'dg-sub' + Q + '>' + escapeHtml(resumeWorkbenchFaceText(face)) + '</div>';
        const states = Array.isArray(face.states) ? face.states : [];
        if (states.length) {
            html += '<div class=' + Q + 'dg-table' + Q + '>' + states.map((r) =>
                '<div class=' + Q + 'dg-trow' + Q + '><code class=' + Q + 'dg-key' + Q + '>' + escapeHtml(r.key) + '</code>'
                + this._chip(escapeHtml(r.label), 'muted') + '</div>').join('') + '</div>';
        }
        html += '<div class=' + Q + 'dg-note' + Q + '>项目清单：'
            + (face.listReadable === null
                ? '<b>尚未取数</b>'
                : (face.listReadable
                    ? ('读到（' + escapeHtml(String(face.projectCount === null ? '—' : face.projectCount)) + ' 个项目）')
                    : '<b>读不到</b>（**不是「没有作品」**）'))
            + '</div>';
        html += '<div class=' + Q + 'dg-note' + Q + '>影响范围：未了 '
            + escapeHtml(String(face.openItems === null ? '—' : face.openItems))
            + ' · 角色 ' + escapeHtml(String(face.characterCount || 0))
            + ' · 停点 ' + ((face.lastFloor === null || face.lastFloor === undefined)
                ? '未记录' : ('第 ' + escapeHtml(String(face.lastFloor)) + ' 楼'))
            + '</div>';
        html += '<div class=' + Q + 'dg-note' + Q + '>恢复：'
            + (face.canRestore ? '可请求恢复（委托真实 owner）' : '不可恢复（读写分离，本机不自己改主档）')
            + ' · 缺面 ' + escapeHtml(String(face.gapCount || 0))
            + ' · 冲突 ' + escapeHtml(String(face.conflictCount || 0))
            + '</div>';
        const problems = Array.isArray(face.problems) ? face.problems : [];
        if (problems.length) {
            html += '<div class=' + Q + 'dg-note dg-bad' + Q + '><b>三态/隔离地基自检报了问题</b>：</div>';
            html += problems.map((p) => '<div class=' + Q + 'dg-sub' + Q + '>' + escapeHtml(p) + '</div>').join('');
        }
        return html;
    }
     _knowledgeBridgeHtml(pkg) {
         const face = (pkg && pkg.knowledgeBridgeFace) || null;
         if (!face) {
             return '<div class=' + Q + 'dg-note dg-bad' + Q + '>读不到社媒知情边界面（已降级）—— '
                 + '这是「本层读不出」，**不是**「没有帖子」。</div>';
         }
         let html = '<div class=' + Q + 'dg-sub' + Q + '>' + escapeHtml(knowledgeBridgeFaceText(face)) + '</div>';
         const ledger = face.ledger || {};
         if (ledger.total !== undefined) {
             html += '<div class=' + Q + 'dg-table' + Q + '>'
                 + this._chip('总 ' + String(ledger.total || 0), 'muted')
                 + this._chip('活跃 ' + String(ledger.active || 0), 'ok')
                 + this._chip('陈旧 ' + String(ledger.stale || 0), 'warn')
                 + this._chip('上限 ' + String(ledger.limit || 0), 'muted')
                 + '</div>';
         }
         const problems = Array.isArray(face.problems) ? face.problems : [];
         if (problems.length) {
             html += '<div class=' + Q + 'dg-note dg-bad' + Q + '><b>表自检报了问题</b>：</div>';
             html += problems.map((p) => '<div class=' + Q + 'dg-sub' + Q + '>' + escapeHtml(p) + '</div>').join('');
         }
         return html;
     }
     /** [v3.70.0 · 拓展计划 X6] 创作草稿协议卡：来源登记表 + 草稿账本 + 表自检。 */
     _creationHtml(pkg) {
         const face = (pkg && pkg.creationFace) || null;
         if (!face) {
             return '<div class=' + Q + 'dg-note dg-bad' + Q + '>读不到创作草稿协议面（已降级）—— '
                 + '这是「本层读不出」，**不是**「没有素材」。</div>';
         }
         let html = '<div class=' + Q + 'dg-sub' + Q + '>' + escapeHtml(creationFaceText(face)) + '</div>';
         const ledger = face.ledger || {};
         if (ledger.total !== undefined) {
             html += '<div class=' + Q + 'dg-table' + Q + '>'
                 + this._chip('总 ' + String(ledger.total || 0), 'muted')
                 + this._chip('草稿 ' + String(ledger.draft || 0), 'warn')
                 + this._chip('已发布 ' + String(ledger.published || 0), 'ok')
                 + this._chip('上限 ' + String(ledger.limit || 0), 'muted')
                 + '</div>';
         }
         const problems = Array.isArray(face.problems) ? face.problems : [];
         if (problems.length) {
             html += '<div class=' + Q + 'dg-note dg-bad' + Q + '><b>表自检报了问题</b>：</div>';
             html += problems.map((p) => '<div class=' + Q + 'dg-sub' + Q + '>' + escapeHtml(p) + '</div>').join('');
         }
         return html;
    }
    /** [v3.71.0 · X7] 多角色生图协议卡：角色槽位 + payload 预检 + 幂等回执账本。 */
    _characterSlotHtml(pkg) {
        const face = (pkg && pkg.characterSlotFace) || null;
        if (!face) {
            return '<div class=' + Q + 'dg-note dg-bad' + Q + '>读不到多角色生图协议面（已降级）—— '
                + '这是「本层读不出」，**不是**「没有角色槽位」。</div>';
        }
        let html = '<div class=' + Q + 'dg-sub' + Q + '>' + escapeHtml(characterSlotFaceText(face)) + '</div>';
        const ledger = face.ledger || {};
        if (ledger.total !== undefined) {
            html += '<div class=' + Q + 'dg-table' + Q + '>'
                + this._chip('总 ' + String(ledger.total || 0), 'muted')
                + this._chip('待出 ' + String(ledger.pending || 0), 'warn')
                + this._chip('已完成 ' + String(ledger.completed || 0), 'ok')
                + this._chip('上限 ' + String(ledger.limit || 0), 'muted')
                + '</div>';
        }
        const problems = Array.isArray(face.problems) ? face.problems : [];
        if (problems.length) {
            html += '<div class=' + Q + 'dg-note dg-bad' + Q + '><b>表自检报了问题</b>：</div>';
            html += problems.map((p) => '<div class=' + Q + 'dg-sub' + Q + '>' + escapeHtml(p) + '</div>').join('');
        }
        return html;
    }
    /** [v3.82.0 · B 清单] 写作面八张卡：氛围池 / 关系七级 / 判定与平行线 / 状态字段 /
     *  事实表 / 二级摘要 / 人工纠错 / 叙述语言扫描。与其余协议卡同规格：内核只陈列、本视图只排版。 */
    _craftHtml(pkg) {
        const face = (pkg && pkg.craftFace) || null;
        if (!face) {
            return '<div class=' + Q + 'dg-note dg-bad' + Q + '>读不到写作面（已降级）—— '
                + '这是「本层读不出」，**不是**「八张卡都不在」。</div>';
        }
        let html = '<div class=' + Q + 'dg-sub' + Q + '>' + escapeHtml(craftFaceText(face)) + '</div>';
        const cards = Array.isArray(face.cards) ? face.cards : [];
        for (const c of cards) {
            html += '<div class=' + Q + 'dg-sub' + Q + '>' + escapeHtml(String(c.line || '')) + '</div>';
        }
        const problems = Array.isArray(face.problems) ? face.problems : [];
        if (problems.length) {
            html += '<div class=' + Q + 'dg-note dg-bad' + Q + '><b>写作面自检报了问题</b>：</div>';
            html += problems.map((p) => '<div class=' + Q + 'dg-sub' + Q + '>' + escapeHtml(p) + '</div>').join('');
        }
        return html;
    }
    /** [v3.83.0 · 计划 R-O7] 诊断处置卡：五态分布 + 需要动的项 + 一步到处置入口。
     *  与其余协议卡同规格：内核只陈列、本视图只排版。**视图不自行推测**（本仓纪律）。 */
    _disposalHtml(pkg) {
        const face = (pkg && pkg.disposalFace) || null;
        if (!face) {
            return '<div class=' + Q + 'dg-note dg-bad' + Q + '>读不到诊断处置面（已降级）—— '
                + '这是「本层读不出」，**不是**「没有待处置项」。</div>';
        }
        let html = '<div class=' + Q + 'dg-sub' + Q + '>' + escapeHtml(disposalFaceText(face)) + '</div>';
        const counts = face.counts || {};
        html += '<div class=' + Q + 'dg-table' + Q + '>'
            + this._chip('空 ' + String(counts.empty || 0), 'muted')
            + this._chip('未知 ' + String(counts.unknown || 0), 'warn')
            + this._chip('缺席 ' + String(counts.absent || 0), 'muted')
            + this._chip('失败 ' + String(counts.failed || 0), (counts.failed ? 'bad' : 'ok'))
            + this._chip('部分成功 ' + String(counts.partial || 0), 'warn')
            + '</div>';
        const items = Array.isArray(face.items) ? face.items : [];
        for (const it of items) {
            const bad = it.state === 'failed';
            html += '<div class=' + Q + 'dg-sub' + (bad ? ' dg-bad' : '') + Q + '>'
                + escapeHtml(String(it.line || ''))
                + (it.appId ? ' --- 处置入口：' + escapeHtml(String(it.appId)) : ' --- 无处置入口') + '</div>';
        }
        const problems = Array.isArray(face.problems) ? face.problems : [];
        if (problems.length) {
            html += '<div class=' + Q + 'dg-note dg-bad' + Q + '><b>处置面自检报了问题</b>：</div>';
            html += problems.map((p) => '<div class=' + Q + 'dg-sub' + Q + '>' + escapeHtml(p) + '</div>').join('');
        }
        return html;
    }
    /** [v3.72.0 · X8] 受控恢复交接卡：交接世代栅栏 + 被挡下的旧回信。
     *  与会话栅栏面**分列**（两种拒绝原因不同形）：会话栅栏说「换会话了」；
     *  交接栅栏说「恢复过数据了」—— 恢复不改会话身份，前者对这类回信完全无感。 */
    _handoffHtml(pkg) {
        const face = (pkg && pkg.handoff) || null;
        if (!face) {
            return '<div class=' + Q + 'dg-note dg-bad' + Q + '>读不到受控恢复交接面（已降级）—— '
                + '这是「本层读不出」，**不是**「没有被挡下的回信」。</div>';
        }
        let html = '<div class=' + Q + 'dg-sub' + Q + '>' + escapeHtml(handoffFaceText(face)) + '</div>';
        if (face.epoch !== null && face.epoch !== undefined) {
            html += '<div class=' + Q + 'dg-table' + Q + '>'
                + this._chip('交接世代 ' + String(face.epoch), 'muted')
                + this._chip('已挡下 ' + String(face.count || 0), face.count ? 'warn' : 'ok')
                + '</div>';
        }
        const rows = Array.isArray(face.rows) ? face.rows : [];
        if (rows.length) {
            html += '<div class=' + Q + 'dg-note dg-bad' + Q + '><b>恢复前被挡下的旧回信</b>：</div>';
            html += rows.map((r) => '<div class=' + Q + 'dg-sub' + Q + '>'
                + escapeHtml(r.domain) + ' — ' + escapeHtml(r.text)
                + '</div>').join('');
        }
        return html;
    }
    /** [v3.13.0 · 计划 #14] 启动耗时卡：把「谁拖慢了启动」摆在用户面前。
     *  三条必须看见的东西（缺一条这张卡就失去意义）：
     *    · **逐段**而不是只有总数：既有那两句 console.log 只报合计，
     *      读得出「慢不慢」读不出「谁慢」—— 卡片的主体是段表；
     *    · **不可测时的段单独列出、绝不进耗时排序**：没有 ms 的段混进耗时表里，
     *      会把「测不出」伪装成「很快」（本仓最贵的错读数形态）；
     *    · **重复加载点单列**：同一模块被多路 import（带不同 cache-busting query 时
     *      浏览器不共享实例）是真开销，也是真线索。
     *  纯渲染：段表排序与截断都在内核（`bootTimingRows`），本方法不自己排。 */
    /** [R25-X1] 崩溃边界卡片：一行读数 + 逐来源行表。
     *  为什么把「没挂」与「零崩溃」分成两句：前者是「不知道」，后者是「真没事」，
     *  手机在用户手里出问题时，这两句的下一步动作完全不同。 */
    /** [R25-O9] 错误可读卡片：最近一次给用户看的人话 + 建议（人话在宿主算，本处只渲染）。 */
    _errorReadableHtml(pkg) {
        const face = (pkg && pkg.errorReadable) || null;
        const pack = (pkg && pkg.errorReadablePack) || null;
        let html = '<div class=' + Q + 'dg-sub' + Q + '>' + escapeHtml(errorReadableFaceText(face)) + '</div>';
        if (pack) {
            html += '<pre class=' + Q + 'dg-pack' + Q + '>' + escapeHtml(pack) + '</pre>'
                + '<div class=' + Q + 'dg-note' + Q + '>点选上方文本即可复制（不含聊天正文；同输入重算逐字节一致）</div>';
        }
        return html;
    }
    _crashBoundaryHtml(pkg) {
        const face = (pkg && pkg.crashBoundary) || null;
        let html = '<div class=' + Q + 'dg-sub' + Q + '>' + escapeHtml(crashBoundaryFaceText(face)) + '</div>';
        const rows = crashBoundaryRows(face);
        if (rows.length) {
            html += '<ul class=' + Q + 'dg-list' + Q + '>';
            rows.forEach((r) => {
                const bad = r.degraded ? ' dg-bad' : '';
                html += '<li class=' + Q + 'dg-row' + bad + Q + '>'
                    + escapeHtml(r.label) + ' · 崩 ' + escapeHtml(String(r.count)) + ' 次'
                    + ' · 已重启 ' + escapeHtml(String(r.restarts)) + ' 次'
                    + (r.lastKind ? ' · 最近类：' + escapeHtml(r.lastKind) : '')
                    + (r.degraded ? ' · <b>已转人工</b>' : '')
                    + '</li>';
            });
            html += '</ul>';
        }
        return html;
    }
    /** [R24-O5 边界] 媒体缓存卡片：一行读数 + 六格明细（缺/读不出各成态，不画成 0）。 */
    _mediaCacheHtml(pkg) {
        const face = (pkg && pkg.mediaCache) || null;
        let html = '<div class=' + Q + 'dg-sub' + Q + '>' + escapeHtml(mediaCacheFaceText(face)) + '</div>';
        const rows = mediaCacheRows(face);
        if (rows.length) {
            html += '<ul class=' + Q + 'dg-list' + Q + '>';
            rows.forEach((r) => {
                html += '<li class=' + Q + 'dg-row' + Q + '>'
                    + escapeHtml(r.label) + ' · ' + escapeHtml(String(r.value))
                    + '</li>';
            });
            html += '</ul>';
        }
        /* [R28-EO13] 六件治理面：相册算好的那一份旁听过来（本视图不重算结论）。 */
        html += this._mediaMemoryHtml((pkg && pkg.mediaMemory) || null);
        return html;
    }
    /** [R28-EO13] 媒体内存六块（上限 / 淘汰 / 重取 / 统计 / 告警 / 降级）。
     *   对象为 null 就写「还没算过」，不写「一切正常」。降级那一块还要写清「真生效的动作是什么」。 */
    _mediaMemoryHtml(mm) {
        if (!mm || typeof mm !== 'object') {
            return '<div class=' + Q + 'dg-sub' + Q + '>媒体内存治理：相册还没算过（不是「都很宽裕」）</div>';
        }
        const legs = [
            { name: '上限', part: mm.cap, state: mm.cap && mm.cap.state },
            { name: '淘汰', part: mm.eviction, state: mm.eviction && mm.eviction.state },
            { name: '重取', part: mm.refetch, state: mm.refetch ? 'ok' : 'unknown' },
            { name: '统计', part: mm.statistics, state: mm.statistics && mm.statistics.state },
            { name: '告警', part: mm.alert, state: mm.alert && mm.alert.level },
            { name: '降级', part: mm.degradation, state: mm.degradation && mm.degradation.tier }
        ];
        let out = '<ul class=' + Q + 'dg-list' + Q + '>';
        legs.forEach((leg) => {
            const line = leg.part && typeof leg.part.line === 'string' ? leg.part.line : '读不到';
            const bad = (leg.state === 'unknown' || leg.state === 'crit') ? ' dg-bad' : '';
            out += '<li class=' + Q + 'dg-row' + bad + Q + '>'
                + escapeHtml(leg.name) + ' · ' + escapeHtml(String(leg.state || 'unknown'))
                + ' · ' + escapeHtml(line)
                + '</li>';
        });
        out += '</ul>';
        /* 回执那一格：只在档位真变时才写盘。 number/boolean 三态分开写，不混成一个「已记」。 */
        const saved = mm.receiptSaved;
        const receiptText = saved === true
            ? ('档位变更已落回执（从 ' + String(mm.receiptTierFrom || '无') + ' 到 ' + String(mm.tier || 'unknown') + '）')
            : (saved === false
                ? '档位变了但回执写失败（不假装记过）'
                : '档位没变，本次不写盘');
        out += '<div class=' + Q + 'dg-sub' + Q + '>' + escapeHtml(receiptText
            + ' · 读数来源 ' + String(mm.statsKind || 'absent') + '（' + String(mm.statsWhy || '') + '）') + '</div>';
        return out;
    }
    /** [R28-EO14] 跨应用状态总线卡：顺序 / 重放 / 隔离 / 诊断四块逐行（读总线算好的那一份）。
     *  拿不到对象就写「总线还没起来」，**不写「总线正常」** —— 那是把「没量过」画成绿。 */
    _stateBusHtml(pkg) {
        const face = (pkg && pkg.stateBus) || null;
        if (!face) {
            return '<div class=' + Q + 'dg-sub' + Q + '>状态总线：还没起来或没挂上（不是「总线正常」）</div>';
        }
        const rows = Array.isArray(face.rows) ? face.rows : [];
        let html = '<div class=' + Q + 'dg-sub' + Q + '>' + escapeHtml(String(face.line || '总线路由读数')) + '</div>';
        if (rows.length) {
            html += '<ul class=' + Q + 'dg-list' + Q + '>';
            rows.forEach((r) => {
                const bad = (face.state === 'warn' && /隔离|缺口|问题/.test(String(r.line))) ? ' dg-bad' : '';
                html += '<li class=' + Q + 'dg-row' + bad + Q + '>' + escapeHtml(String(r.line || '')) + '</li>';
            });
            html += '</ul>';
        }
        /* 拒收与隔离两份账**分开写**：拒收是「压根没订上」，隔离是「订上了但被打死」—— 处置完全不同。 */
        const rejected = Array.isArray(face.rejected) ? face.rejected : [];
        const quarantined = Array.isArray(face.quarantined) ? face.quarantined : [];
        const notes = [];
        notes.push('已发事件序号 ' + String(face.seq === undefined ? '读不到' : face.seq));
        notes.push(rejected.length ? ('订阅被拒 ' + String(rejected.length) + ' 条（最近：' + String(rejected[rejected.length - 1].reason || '') + '）') : '没有被拒的订阅');
        notes.push(quarantined.length ? ('被隔离 ' + String(quarantined.length) + ' 条（最近：' + String(quarantined[quarantined.length - 1].id || '') + '）') : '没有订阅者被隔离');
        if (face.isolation && face.isolation.line) notes.push(String(face.isolation.line));
        html += '<div class=' + Q + 'dg-sub' + Q + '>' + escapeHtml(notes.join(' · ')) + '</div>';
        return html;
    }
    /** [R28-EO18] 快捷动作卡片：目录 / 范式声明 / 存盘三态 / 最近一次真账。
     *   本卡不执行任何动作（诊断不该改变被诊断物），只摆面算好的读数与控制器留下的那本账。
     *   读不到就写「读不到」，不写「都配好了」。 */
    _quickActionsHtml(pkg) {
        const face = (pkg && pkg.quickActions) || null;
        if (!face) {
            return '<div class=' + Q + 'dg-sub' + Q + '>快捷动作：读不到（不是「一条都没配」）</div>';
        }
        let html = '';
        const catalog = Array.isArray(face.catalog) ? face.catalog : [];
        html += '<div class=' + Q + 'dg-sub' + Q + '>'
            + escapeHtml('目录 ' + String(catalog.length) + ' 类动作，每一类都写死背后那个面的名字（不是「什么都接」）')
            + '</div>';
        if (catalog.length) {
            html += '<ul class=' + Q + 'dg-list' + Q + '>';
            catalog.forEach(function (d) {
                const trg = Array.isArray(d.triggers) ? d.triggers.join(' / ') : '';
                html += '<li class=' + Q + 'dg-row' + Q + '>' + escapeHtml(String(d.kind) + '：' + String(d.label)
                    + ' · 面 ' + String(d.adapter) + ' · 触发 ' + trg) + '</li>';
            });
            html += '</ul>';
        }
        const declared = Number(face.paradigmDeclared) || 0;
        const runnable = Number(face.paradigmRunnable) || 0;
        html += '<div class=' + Q + 'dg-sub' + Q + '>'
            + escapeHtml('范式里声明 ' + String(declared) + ' 个快捷动作，归一后能执行 ' + String(runnable) + ' 个')
            + (declared > 0 && runnable === 0 ? escapeHtml('：这不是「范式没写」，是写了名字但没有任何动作目录认它') : '')
            + '</div>';
        const paras = Array.isArray(face.paradigms) ? face.paradigms : [];
        if (paras.length) {
            html += '<ul class=' + Q + 'dg-list' + Q + '>';
            paras.forEach(function (p) {
                const list = Array.isArray(p.declared) ? p.declared : [];
                const unk = Array.isArray(p.unknownKinds) ? p.unknownKinds : [];
                html += '<li class=' + Q + 'dg-row' + Q + '>' + escapeHtml(String(p.name) + '：声明 ' + String(list.length)
                    + ' 个，能执行 ' + String(Number(p.runnable) || 0) + ' 个'
                    + (unk.length ? '（认不出：' + unk.join('、') + '）' : '')) + '</li>';
            });
            html += '</ul>';
        }
        const stored = face.stored || null;
        if (!stored) {
            html += '<div class=' + Q + 'dg-sub' + Q + '>存盘：没读到（不是「没存过」）</div>';
        } else {
            const stateName = {
                absent: '没配过（按空处理，这不算坏档）',
                malformed: '读不出来（按空处理并点名：不是「你一个都没配」）',
                unreadable: '存储读不了（不是「没配」）',
                ok: '读到 ' + String(Number(stored.count) || 0) + ' 步'
            };
            const st = String(stored.state || 'unknown');
            html += '<div class=' + Q + 'dg-sub' + Q + '>'
                + escapeHtml('存盘：' + (stateName[st] || ('状态「' + st + '」认不出'))) + '</div>';
            if (stored.note) html += '<div class=' + Q + 'dg-sub' + Q + '>' + escapeHtml(String(stored.note)) + '</div>';
            if (Number(stored.dropped) > 0) {
                html += '<div class=' + Q + 'dg-sub' + Q + '>'
                    + escapeHtml('存盘里有 ' + String(stored.dropped) + ' 步没进链（类型不认识 / 缺参数 / id 撞了 / 超上限）')
                    + '</div>';
            }
        }
        const last = face.lastChain || null;
        if (!last) {
            html += '<div class=' + Q + 'dg-sub' + Q + '>'
                + escapeHtml(face.hasControlCenter ? '还没跑过一条链（不是「跑过都成了」）' : '控制中心还没起来，所以没有账')
                + '</div>';
            return html;
        }
        if (last.line) html += '<div class=' + Q + 'dg-sub' + Q + '>' + escapeHtml('最近一次：' + String(last.line)) + '</div>';
        if (last.receiptLine) html += '<div class=' + Q + 'dg-sub' + Q + '>' + escapeHtml('回执：' + String(last.receiptLine)) + '</div>';
        const steps = Array.isArray(last.steps) ? last.steps : [];
        if (steps.length) {
            const stateName2 = { done: '成了', failed: '败了', unsupported: '没接上', skipped: '没跑' };
            html += '<ul class=' + Q + 'dg-list' + Q + '>';
            steps.forEach(function (st, i) {
                const nm = stateName2[st.state] || String(st.state || '认不出');
                html += '<li class=' + Q + 'dg-row' + Q + '>' + escapeHtml('第 ' + String(i + 1) + ' 步 '
                    + String(st.kind) + '：' + nm + (st.why ? '（' + String(st.why) + '）' : '')) + '</li>';
            });
            html += '</ul>';
        }
        const rs = face.readState || null;
        if (rs) {
            html += '<div class=' + Q + 'dg-sub' + Q + '>'
                + escapeHtml('开关真值：免打扰 ' + (rs.dnd ? '开' : '关') + ' · Wi-Fi ' + (rs.wifi ? '开' : '关')
                    + ' · 手电筒 ' + (rs.torch ? '开' : '关') + ' · 防偷窥 ' + (rs.antiPeek ? '开' : '关')
                    + ' · 缩放 ' + String(rs.scale) + '%')
                + '</div>';
        }
        return html;
    }
    /** [R28-EO17] 无障碍契约卡片：名字 / 键盘 / 44px 热区 / 对比度 / 窄屏，逐块一行。
     *   读不到就写「没量到」，不写「这屏没问题」。 */
    _a11yContractHtml(pkg) {
        const face = (pkg && pkg.a11yContract) || null;
        if (!face) {
            return '<div class=' + Q + 'dg-sub' + Q + '>无障碍契约：没量到（不是「这屏没问题」）</div>';
        }
        const verdictName = {
            ok: '六件都量到、没有缺口',
            gaps: '有缺口（下面逐条点名）',
            unmeasured: '有该量的没量到（这不是「都达标」）'
        };
        let html = '<div class=' + Q + 'dg-sub' + Q + '>' + escapeHtml('总判：' + (verdictName[face.verdict] || ('状态「' + String(face.verdict) + '」认不出'))) + '</div>';
        if (face.line) html += '<div class=' + Q + 'dg-sub' + Q + '>' + escapeHtml(String(face.line)) + '</div>';
        const rows = Array.isArray(face.rows) ? face.rows : [];
        if (rows.length) {
            html += '<ul class=' + Q + 'dg-list' + Q + '>';
            rows.forEach(function (r) {
                html += '<li class=' + Q + 'dg-row' + Q + '>' + escapeHtml(String(r.line || '')) + '</li>';
            });
            html += '</ul>';
        }
        if (face.truncated === true) {
            html += '<div class=' + Q + 'dg-sub' + Q + '>' + escapeHtml('这一屏元素超过量测上限，只量了前 ' + String(face.scanned) + ' 个里的上限那些 —— 剩下的没量到') + '</div>';
        }
        return html;
    }
    /** [R28-EO16] 主题体系卡片：明暗从哪来 / 高对比抬没抬 / 结构迁移迁了什么。
     *   三件事都只读控制器算好的那一份；读不到就写「还没起来」，不写「一切正常」。 */
    _themeSystemHtml(pkg) {
        const face = (pkg && pkg.themeSystem) || null;
        if (!face) {
            return '<div class=' + Q + 'dg-sub' + Q + '>主题控制器还没起来（不是「主题一切正常」）</div>';
        }
        const srcName = {
            user: '用户选的（说得清）',
            host: '跟随宿主（读到了宿主的明暗）',
            media: '宿主读不到，跟随系统（这条要说清是系统，不是用户）',
            unknown: '判不了（宿主与系统都没给明暗，先按深色画：这不是「跟随成功」）',
            'bad-pref': '用户存了个认不出的值，按深色回落（这是回落，不是用户的选择）'
        };
        const hcName = {
            off: '没开（令牌按普通档下发）',
            ok: '开着且复核达标（令牌已抬到高对比档）',
            partial: '开着但复核没过（这组底色给不出，要改底色而不是改字色）'
        };
        const src = String(face.schemeSource || 'unknown');
        const hc = String(face.highContrast || 'off');
        let html = '<div class=' + Q + 'dg-sub' + Q + '>'
            + escapeHtml('明暗：' + (srcName[src] || ('来源「' + src + '」认不出')))
            + '</div>';
        html += '<div class=' + Q + 'dg-sub' + Q + '>'
            + escapeHtml('高对比：' + (hcName[hc] || ('状态「' + hc + '」认不出')))
            + '</div>';
        const m = face.migration;
        if (!m) {
            html += '<div class=' + Q + 'dg-sub' + Q + '>结构迁移：这次启动还没跑过（不是「不用迁」）</div>';
            return html;
        }
        const changed = Array.isArray(m.changed) ? m.changed : [];
        const kept = Array.isArray(m.kept) ? m.kept : [];
        const rejected = Array.isArray(m.rejected) ? m.rejected : [];
        const shape = (m.state === 'current')
            ? '当前结构，没动任何键'
            : (m.state === 'migrated'
                ? ('补到新结构：从 v' + String(m.from) + ' 到 v' + String(m.to) + '，补了 ' + String(changed.length) + ' 条')
                : (m.state === 'newer-than-code'
                    ? ('这档比代码还新（v' + String(m.from) + '），不动它')
                    : ('迁移只做了一半：认不出的值留着 ' + String(kept.length) + ' 条，由人决定')));
        html += '<div class=' + Q + 'dg-sub' + Q + '>' + escapeHtml('结构迁移：' + shape) + '</div>';
        const rows = [];
        if (changed.length) rows.push('补的键：' + changed.slice(0, 6).join('、'));
        if (kept.length) rows.push('原样留着（认不出来，没改）：' + kept.map(function (k) { return String((k && k.key) || '') + '=' + String((k && k.value) || ''); }).slice(0, 5).join('、'));
        if (rejected.length) rows.push('白名单外（保留原值不覆盖）：' + rejected.slice(0, 5).join('、'));
        if (m.persistence) rows.push('四条主题键读到：' + String(m.persistence));
        if (rows.length) {
            html += '<ul class=' + Q + 'dg-list' + Q + '>';
            rows.forEach(function (r) { html += '<li class=' + Q + 'dg-row' + Q + '>' + escapeHtml(r) + '</li>'; });
            html += '</ul>';
        }
        if (m.line) html += '<div class=' + Q + 'dg-sub' + Q + '>' + escapeHtml(String(m.line)) + '</div>';
        return html;
    }
    /** [R26-O4] 日志分级与采样卡片：分级留/丢逐级列出，error 那一格写「恒留」。 */
    _logGateHtml(pkg) {
        const face = (pkg && pkg.logGate) || null;
        let html = '<div class=' + Q + 'dg-sub' + Q + '>' + escapeHtml(logGateFaceText(face)) + '</div>';
        const rows = logGateRows(face);
        if (rows.length) {
            html += '<ul class=' + Q + 'dg-list' + Q + '>';
            rows.forEach((r) => {
                html += '<li class=' + Q + 'dg-row' + Q + '>'
                    + escapeHtml(r.label) + ' · ' + escapeHtml(String(r.value))
                    + '</li>';
            });
            html += '</ul>';
        }
        return html;
    }
    /** [R26-O6] 存储迁移矩阵卡片：逐格写「可升 / 拒载」，不渲染成一句话。 */
    _migrationMatrixHtml(pkg) {
        const face = (pkg && pkg.migration) || null;
        const rows = (face && Array.isArray(face.rows)) ? face.rows : [];
        let html = '<div class=' + Q + 'dg-sub' + Q + '>'
            + escapeHtml(face
                ? ('存储代际 ' + String(face.state || 'unknown') + ' · 当前 v' + String(face.current || '?')
                   + ' · 未登记的边一律拒载（不许静默降级）')
                : '迁移矩阵：没有读数（没量过）')
            + '</div>';
        if (rows.length) {
            html += '<ul class=' + Q + 'dg-list' + Q + '>';
            rows.forEach((r) => {
                html += '<li class=' + Q + 'dg-row' + Q + '>'
                    + escapeHtml(r.label) + ' · ' + escapeHtml(String(r.value))
                    + '</li>';
            });
            html += '</ul>';
        }
        return html;
    }
    /** [R26-O1] 首屏预算卡片：一行判定 + 逐段预算/实测（超线的那段标红）。 */
    /** [P3-17] 电池与性能卡：一行结论 + 逐行「值 / 为什么读不到」。
     *  没有读数的那一行**不许**留空或填 0 —— 必须把原因（absent / unprobed /
     *  unsupported / count-missing）原样印出来，玩家才知道「没测」与「很省电」的区别。 */
    _batteryPerfHtml(pkg) {
        const face = (pkg && pkg.batteryPerf) || null;
        let html = '<div class=' + Q + 'dg-sub' + Q + '>' + escapeHtml(batteryPerfFaceText(face)) + '</div>';
        const rows = batteryPerfRows(face);
        if (rows.length) {
            html += '<ul class=' + Q + 'dg-list' + Q + '>';
            rows.forEach((r) => {
                const bad = (r.ok === true) ? '' : ' dg-bad';
                const shown = (r.ok === true) ? String(r.value || '') : ('读不到 · ' + String(r.why || '没说原因'));
                html += '<li class=' + Q + 'dg-row' + bad + Q + '>' + escapeHtml(r.label) + ' · ' + escapeHtml(shown) + '</li>';
            });
            html += '</ul>';
        }
        return html;
    }
    /** [R27-O5] 网络面：制式 / 信号 / 热点 / 叙事提示词。
     *  一行总述与逐行读数**都来自诊断内核**（device-faces.js），本视图只做转义与排版 ——
     *  同 _batteryPerfHtml 的范式：读不到的那一行必须把原因原样印出来，
     *  绝不留空、绝不印 0（0 格会被读成「无服务」，0% 会被读成「已关机」）。 */
    _networkFaceHtml(pkg) {
        const face = (pkg && pkg.networkFace) || null;
        const line = face && typeof face.line === 'string' && face.line
            ? face.line
            : '网络面：读不到（诊断包没带这一面）—— 这是「没这个读数」，不是「无服务」';
        let html = '<div class=' + Q + 'dg-sub' + Q + '>' + escapeHtml(line) + '</div>';
        const rows = (face && Array.isArray(face.rows)) ? face.rows : [];
        if (rows.length) {
            html += '<ul class=' + Q + 'dg-list' + Q + '>';
            rows.forEach((r) => {
                const bad = (r.ok === true) ? '' : ' dg-bad';
                const shown = (r.ok === true) ? String(r.value || '') : ('读不到 · ' + String(r.why || '没说原因'));
                html += '<li class=' + Q + 'dg-row' + bad + Q + '>' + escapeHtml(r.label) + ' · ' + escapeHtml(shown) + '</li>';
            });
            html += '</ul>';
        }
        return html;
    }
    /** [R27-X6] 网络排查向导（只读）：依当前读数推荐现象 + 三现象有序排查清单。
     *  诊断中心是只读看板（零事件 / 零 storage），故这里只「给建议」，不做点击态 / 进度持久化；
     *  信号格读不到时 recommendPhenomenon 判 unknown，绝不印成「无信号」。 */
    _networkWizardHtml(pkg) {
        const rec = recommendPhenomenon(pkg && pkg.networkFace);
        let html = '<div class=' + Q + 'dg-sub' + Q + '>' + escapeHtml(rec.line) + '</div>';
        phenomena().forEach(({ key, label }) => {
            const w = wizardFor(key);
            const head = '「' + label + '」' + (rec.key === key ? '（当前推荐）' : '');
            html += '<div class=' + Q + 'dg-sub' + Q + '><b>' + escapeHtml(head) + '</b></div>';
            html += '<ul class=' + Q + 'dg-list' + Q + '>';
            w.steps.forEach((s) => {
                html += '<li class=' + Q + 'dg-row' + Q + '>' + escapeHtml(String(s.n) + '. ' + s.title)
                    + ' · 查：' + escapeHtml(s.check) + ' · 过：' + escapeHtml(s.pass) + ' · 不过：' + escapeHtml(s.fail) + '</li>';
            });
            html += '</ul>';
        });
        return html;
    }
    /** [R27-X16] 离线模式（只读参照）：断网时可做什么 / 只读降级 / 不可用 + 待发队列模型说明。
     *  诊断中心只读、模拟宿主无真实联网状态，故默认按 unknown 给「断网参照」，绝不臆断已离线。 */
    _offlineModeHtml(pkg) {
        const conn = (pkg && pkg.connectivity) || 'unknown';
        const f = offlineModeFace(conn);
        let html = '<div class=' + Q + 'dg-sub' + Q + ' data-offline-state=' + escapeHtml(f.state) + '>' + escapeHtml(f.line) + '</div>';
        const usable = ' dg-row';
        const bad = ' dg-row dg-bad';
        html += '<ul class=' + Q + 'dg-list' + Q + '>';
        f.canDo.forEach((l) => { html += '<li class=' + Q + usable + Q + '>✓ 可用 · ' + escapeHtml(l) + '</li>'; });
        f.degraded.forEach((l) => { html += '<li class=' + Q + usable + Q + '>◐ 只读降级 · ' + escapeHtml(l) + '</li>'; });
        f.cannotDo.forEach((l) => { html += '<li class=' + Q + bad + Q + '>✕ 必须联网 · ' + escapeHtml(l) + '</li>'; });
        html += '</ul>';
        html += '<div class=' + Q + 'dg-sub' + Q + '>待发队列：离线期间的操作按入队顺序补发（纯逻辑模型；本只读页不落盘）。</div>';
        return html;
    }
    /** [R27-O7] 硬件面：电量 / 电源档位 / 温度 / 环境光 / 运动 / 屏幕损伤。口径同网络面。 */
    _hardwareFaceHtml(pkg) {
        const face = (pkg && pkg.hardwareFace) || null;
        const line = face && typeof face.line === 'string' && face.line
            ? face.line
            : '硬件面：读不到（诊断包没带这一面）—— 这是「没这个读数」，不是「电量 0%」';
        let html = '<div class=' + Q + 'dg-sub' + Q + '>' + escapeHtml(line) + '</div>';
        const rows = (face && Array.isArray(face.rows)) ? face.rows : [];
        if (rows.length) {
            html += '<ul class=' + Q + 'dg-list' + Q + '>';
            rows.forEach((r) => {
                const bad = (r.ok === true) ? '' : ' dg-bad';
                const shown = (r.ok === true) ? String(r.value || '') : ('读不到 · ' + String(r.why || '没说原因'));
                html += '<li class=' + Q + 'dg-row' + bad + Q + '>' + escapeHtml(r.label) + ' · ' + escapeHtml(shown) + '</li>';
            });
            html += '</ul>';
        }
        const trend = hardwareTrendFace(rows);
        html += '<div class=' + Q + 'dg-sub' + Q + ' data-hw-trend="' + escapeHtml(trend.state) + '">' + escapeHtml(trend.line) + '</div>';
        return html;
    }
    /** [P3-18] 外壳验收表卡：八张脸一行一条「达标 / 读数」，读数就是现算出来的那个。
     *  掉红的脸直接点名（带 reading 原因），不做「部分通过」的糊弄表述。 */
    _shellAcceptanceHtml(pkg) {
        const face = (pkg && pkg.shellAcceptance) || null;
        const line = face && typeof face.line === 'string' && face.line
            ? face.line
            : '外壳验收：读不到（诊断包未带这一面）—— 这是「没这个读数」，不是「达标」';
        let html = '<div class=' + Q + 'dg-sub' + Q + '>' + escapeHtml(line) + '</div>';
        const rows = (face && Array.isArray(face.rows)) ? face.rows : [];
        if (rows.length) {
            html += '<ul class=' + Q + 'dg-list' + Q + '>';
            rows.forEach((r) => {
                const bad = (r.reading === 'ok') ? '' : ' dg-bad';
                html += '<li class=' + Q + 'dg-row' + bad + Q + '>' + escapeHtml(r.face) + ' · '
                    + escapeHtml(r.reading === 'ok' ? '达标' : String(r.reading)) + ' · '
                    + escapeHtml(String(r.title || '')) + '</li>';
            });
            html += '</ul>';
        }
        return html;
    }
    _bootBudgetHtml(pkg) {
        const face = (pkg && pkg.bootBudget) || null;
        let html = '<div class=' + Q + 'dg-sub' + Q + '>' + escapeHtml(bootBudgetFaceText(face)) + '</div>';
        const rows = bootBudgetRows(face);
        if (rows.length) {
            html += '<ul class=' + Q + 'dg-list' + Q + '>'; 
            rows.forEach((r) => {
                const bad = r.over ? ' dg-bad' : '';
                const act = (r.actual === null) ? '测不出' : (Math.round(r.actual) + 'ms');
                html += '<li class=' + Q + 'dg-row' + bad + Q + '>' + escapeHtml(r.stage) + ' · 实测 ' + escapeHtml(act) + ' / 预算 ' + escapeHtml(String(r.budget)) + 'ms</li>';
            });
            html += '</ul>';
        }
        return html;
    }
    /** [R25-O7] 无障碍三档卡片：一行对拍结论 + 逐轴「要什么 / 读回来什么」。
     *  逐轴把 expected 与 actual 都摆出来：只写「已应用」等于让人相信调用方的口头声明。 */
    _a11yTriadHtml(pkg) {
        const face = (pkg && pkg.a11yTriad) || null;
        let html = '<div class=' + Q + 'dg-sub' + Q + '>' + escapeHtml(a11yTriadText(face)) + '</div>';
        const rows = (face && Array.isArray(face.rows)) ? face.rows : [];
        if (rows.length) {
            html += '<ul class=' + Q + 'dg-list' + Q + '>';
            rows.forEach((r) => {
                const bad = (r.status === 'mismatch' || r.status === 'unreadable') ? ' dg-bad' : '';
                const want = (r.want === null || r.want === undefined) ? '要不到' : String(r.want);
                const got = (r.got === null || r.got === undefined) ? '读不到' : String(r.got);
                html += '<li class=' + Q + 'dg-row' + bad + Q + '>'
                    + escapeHtml(r.label) + ' · ' + escapeHtml(r.carrier)
                    + ' · 应为 ' + escapeHtml(want) + ' · 实为 ' + escapeHtml(got)
                    + ' · ' + escapeHtml(String(r.status))
                    + '</li>';
            });
            html += '</ul>';
        }
        if (face && face.triad && Array.isArray(face.triad.rejected) && face.triad.rejected.length) {
            html += '<div class=' + Q + 'dg-note dg-bad' + Q + '>这些轴存了不合法值已回退默认：'
                + escapeHtml(face.triad.rejected.join('、')) + '</div>';
        }
        return html;
    }
    /** [R25-X4] 时间格式卡片：一行结论 + 五面投影 + 8 格矩阵。
     *  为什么要摆矩阵：只写「12 小时制已生效」是一句声明，用户无法验证；
     *  矩阵是逐格真算的，哪一格算不出来会当天显示原因。 */
    _timeFormatHtml(pkg) {
        const face = (pkg && pkg.timeFormat) || null;
        if (!face) {
            return '<div class=' + Q + 'dg-note' + Q + '>读不到时间格式面 —— 宿主未提供 storage。'
                + '这是「没这个读数」，**不是**「默认档也够用」。</div>';
        }
        let html = '<div class=' + Q + 'dg-sub' + Q + '>' + escapeHtml(timeFormatText(face)) + '</div>';
        const st = face.settings || {};
        if (face.projection) {
            const pv = face.projection;
            html += '<ul class=' + Q + 'dg-list' + Q + '>'
                + '<li class=' + Q + 'dg-row' + Q + '>状态栏 / 消息戳：' + escapeHtml(String(pv.statusBar)) + '</li>'
                + '<li class=' + Q + 'dg-row' + Q + '>日记 / 日历日期：' + escapeHtml(String(pv.diaryDate)) + '</li>'
                + '<li class=' + Q + 'dg-row' + Q + '>锁屏摘要：' + escapeHtml(String(pv.lockscreenSummary)) + '</li>'
                + '</ul>';
        } else {
            html += '<div class=' + Q + 'dg-note dg-bad' + Q + '>这个设置下算不出投影（'
                + escapeHtml(String(face.projectionUnreadable || '')) + '）—— 例如「跟随本机」但拿不到本机偏移。'
                + '界面此时不会展示一个猜的时间。</div>';
        }
        const rows = Array.isArray(face.matrix) ? face.matrix : [];
        if (rows.length) {
            html += '<div class=' + Q + 'dg-sub' + Q + '>8 种组合逐格（当前时区档：'
                + escapeHtml(String(st.zone || '?')) + '）</div><ul class=' + Q + 'dg-list' + Q + '>';
            rows.forEach((r) => {
                const bad = r.ok ? '' : ' dg-bad';
                const body = r.ok
                    ? (escapeHtml(String(r.clock)) + ' · ' + escapeHtml(String(r.date)))
                    : ('算不出：' + escapeHtml(String(r.reason || '')));
                html += '<li class=' + Q + 'dg-row' + bad + Q + '>'
                    + escapeHtml(String(r.hourCycle)) + ' + ' + escapeHtml(String(r.dateStyle))
                    + ' → ' + body + '</li>';
            });
            html += '</ul>';
        }
        if (Array.isArray(face.rejected) && face.rejected.length) {
            html += '<div class=' + Q + 'dg-note dg-bad' + Q + '>这些字段存了不合法值已回退默认：'
                + escapeHtml(face.rejected.join('、')) + '</div>';
        }
        const ap = (pkg && pkg.timeFormatApplied) || null;
        if (ap) {
            const cls = ap.state === 'same' ? 'dg-sub' : ('dg-note dg-bad');
            html += '<div class=' + Q + cls + Q + '>' + escapeHtml(String(ap.line || ''))
                + (ap.rendered ? ('（状态栏最后显示：' + escapeHtml(String(ap.rendered)) + '）') : '')
                + '</div>';
        }
        return html;
    }
        /** [R25-X6] 通知分级卡片：三档逐档判决（真算）+ 时段读数 + 回执。
     *  为什么不只画行为表：表是「设计上应该怎样」，逐档判决才是「现在真会怎样」。 */
    _notifyTierHtml(pkg) {
        const face = (pkg && pkg.notifyTier) || null;
        if (!face) {
            return '<div class=' + Q + 'dg-note' + Q + '>读不到通知分级面 —— 宿主未提供 storage。'
                + '这是「没这个读数」，**不是**「三档都一样」。</div>';
        }
        let html = '<div class=' + Q + 'dg-sub' + Q + '>' + escapeHtml(notifyTierText(face)) + '</div>';
        const rows = Array.isArray(face.rows) ? face.rows : [];
        if (rows.length) {
            html += '<ul class=' + Q + 'dg-list' + Q + '>';
            rows.forEach((r) => {
                const who = String(r.deliver) === 'banner' ? '弹横幅 + 进中心' : '只进中心';
                const bad = (String(r.deliver) === 'center') ? ' dg-bad' : '';
                html += '<li class=' + Q + 'dg-row' + bad + Q + '>'
                    + escapeHtml(String(r.label)) + '（' + escapeHtml(String(r.tier)) + '）→ '
                    + escapeHtml(who)
                    + (r.reasons && r.reasons.length ? (' · 原因：' + escapeHtml(r.reasons.join('、'))) : '')
                    + ' · 免打扰面：' + escapeHtml(String(r.dndFace || ''))
                    + '</li>';
            });
            html += '</ul>';
        }
        const sch = face.schedule || {};
        html += '<div class=' + Q + 'dg-note' + Q + '>时段读数：' + escapeHtml(String(sch.state || '?'))
            + (sch.rejected && sch.rejected.length ? (' · 不合法字段：' + escapeHtml(sch.rejected.join('、'))) : '')
            + ' · 免打扰=' + escapeHtml(face.dndEnabled ? '开' : '关')
            + ' · 此刻 ' + escapeHtml(face.hour === null || face.hour === undefined ? '（时刻读不到）' : String(face.hour) + ' 点')
            + '</div>';
        const rc = face.receipts || {};
        html += '<div class=' + Q + (rc.face === 'unreadable' ? 'dg-note dg-bad' : 'dg-note') + Q + '>回执：'
            + escapeHtml(String(rc.line || '')) + '</div>';
        return html;
    }
    /** [R25-X5] 布局档位卡片：量测面 + 三档语义 + 与根节点属性对拍。
     *  为什么不只画「你现在是宽屏」：档位是**量出来的**，属性是**写上去的**，
     *  两者可能不一致（壳没挂、根节点没建好、写了但被覆盖），所以必须把 observed 一起画出来。 */
    _layoutHtml(pkg) {
        const sc = (pkg && pkg.layout) || null;
        if (!sc || !sc.face) {
            return '<div class=' + Q + 'dg-note' + Q + '>读不到布局档位面 —— 宿主窗口尺寸未提供。'
                + '这是「没这个读数」，**不是**「标准档」。</div>';
        }
        const face = sc.face;
        let html = '<div class=' + Q + 'dg-sub' + Q + '>' + escapeHtml(String(sc.text || '')) + '</div>';
        if (face.state !== 'measured') {
            html += '<div class=' + Q + 'dg-note dg-bad' + Q + '>量不到窗口尺寸（原因：'
                + escapeHtml(String(face.reason || 'unknown')) + '），所以壳**没有**写档位属性 —— '
                + '界面此刻走的是 CSS 原有的媒体查询兜底，不是「三档里的某一档」。</div>';
        } else {
            html += '<ul class=' + Q + 'dg-list' + Q + '>';
            html += '<li class=' + Q + 'dg-row' + Q + '>档位：' + escapeHtml(String(face.tier))
                + ' · 朝向：' + escapeHtml(face.orientation === 'landscape' ? '横屏' : '竖屏')
                + ' · 窗口：' + escapeHtml(face.width + '×' + face.height) + '</li>';
            html += '<li class=' + Q + 'dg-row' + Q + '>该档布局：' + escapeHtml(String(face.note)) + '</li>';
            const ob = sc.observed || null;
            html += '<li class=' + Q + 'dg-row' + Q + '>根节点属性：'
                + (ob ? escapeHtml('data-layout=' + String(ob.layout || '（空）')
                    + ' · data-orientation=' + String(ob.orientation || '（空）'))
                    : '（读不到 #phone-panel）')
                + '</li>';
            const applied = String(sc.applied || 'unknown');
            const cls = applied === 'same' ? 'dg-ok' : (applied === 'mismatch' ? 'dg-bad' : 'dg-warn');
            const label = applied === 'same' ? '写入与读回一致'
                : (applied === 'mismatch' ? '写入与读回不一致（壳写的与根节点上的不是一回事）'
                    : '无法判定（面没量到或属性读不到）');
            html += '<li class=' + Q + 'dg-row' + Q + '><span class=' + Q + 'dg-chip ' + cls + Q + '>'
                + escapeHtml(label) + '</span></li>';
            html += '</ul>';
        }
        const bp = face.breakpoints || {};
        html += '<div class=' + Q + 'dg-note' + Q + '>三档阈值（单一真源 config/layout-breaks.js）：'
            + 'compact ≤ ' + escapeHtml(String(bp.compactMax === undefined ? 479 : bp.compactMax))
            + ' · standard &lt; ' + escapeHtml(String(bp.wideMin === undefined ? 900 : bp.wideMin))
            + ' · wide ≥ ' + escapeHtml(String(bp.wideMin === undefined ? 900 : bp.wideMin))
            + '；横竖切换只改属性、不重建 DOM（丢草稿的正是重建）。</div>';
        return html;
    }

/** [R25-X9] 剧情钟联动卡片：四个面 + 与锁屏真 DOM 的读回对拍。
     *  为什么必须画 observed：修前锁屏用 `new Date()` 拼本机日期，
     *  只画「广播面」是自述，画上「屏幕上真显示的」才叫对拍。 */
    _storyFanoutHtml(pkg) {
        const sc = (pkg && pkg.storyFanout) || null;
        if (!sc) {
            return '<div class=' + Q + 'dg-note' + Q + '>读不到剧情钟联动面 —— 宿主未挂 '
                + '<code class=' + Q + 'dg-key' + Q + '>VirtualPhone._storyFanout</code>。'
                + '这是「没这个读数」，**不是**「四处一致」。</div>';
        }
        const face = sc.face || null;
        let html = '<div class=' + Q + 'dg-sub' + Q + '>' + escapeHtml(String(sc.text || '')) + '</div>';
        if (!face || face.state !== 'ok' || !face.surfaces) {
            html += '<div class=' + Q + 'dg-note dg-bad' + Q + '>剧情时刻读不到（'
                + escapeHtml(String((face && face.reason) || 'unknown'))
                + '）—— 四个面都停在上一帧，**没有**回落到本机墙钟。'
                + '（修前的做法是锁屏直接用 `new Date()` 拼本机日期，那才是假读数。）</div>';
            return html;
        }
        html += '<ul class=' + Q + 'dg-list' + Q + '>';
        ['chatStamp', 'diaryDate', 'scheduleDate', 'lockscreenSummary'].forEach((k) => {
            html += '<li class=' + Q + 'dg-row' + Q + '>' + escapeHtml(k) + '：'
                + escapeHtml(String(face.surfaces[k] || '')) + '</li>';
        });
        html += '</ul>';
        const vd = String(sc.verdict || 'unknown');
        const cls = vd === 'same' ? 'dg-ok' : (vd === 'mismatch' ? 'dg-bad' : 'dg-warn');
        const label = vd === 'same' ? '锁屏显示与广播面一致'
            : (vd === 'mismatch' ? '锁屏显示与广播面**不一致**（各算各的还没收口）'
                : '无法判定（锁屏没显示 / 没挂）');
        html += '<div class=' + Q + 'dg-note' + Q + '><span class=' + Q + 'dg-chip ' + cls + Q + '>'
            + escapeHtml(label) + '</span>';
        if (sc.observed && sc.observed.lockscreenSummary) {
            html += ' 屏幕上是：' + escapeHtml(String(sc.observed.lockscreenSummary));
        }
        html += '</div>';
        if (Array.isArray(sc.diffs) && sc.diffs.length) {
            html += '<ul class=' + Q + 'dg-list' + Q + '>';
            sc.diffs.forEach((d) => {
                html += '<li class=' + Q + 'dg-row dg-bad' + Q + '>' + escapeHtml(String(d.surface))
                    + '：广播=' + escapeHtml(String(d.want)) + ' · 实际=' + escapeHtml(String(d.got)) + '</li>';
            });
            html += '</ul>';
        }
        html += '<div class=' + Q + 'dg-note' + Q + '>四个面由同一次 composeMoment 得出；'
            + '会话戳与日记/日程本来就共用 time-format，锁屏此前是唯一没接钟的面。</div>';
        return html;
    }

    _bootTimingHtml(pkg) {
        const face = (pkg && pkg.bootTiming) || null;
        if (!face) {
            return '<div class=' + Q + 'dg-note' + Q + '>读不到启动耗时面 —— 宿主未挂 '
                + '<code class=' + Q + 'dg-key' + Q + '>VirtualPhone.bootTiming</code>'
                + '（旧版插件或本页在插件初始化前打开）。这是「没这个读数」，**不是**「启动很快」。</div>';
        }
        let html = '<div class=' + Q + 'dg-sub' + Q + '>' + escapeHtml(bootTimingFaceText(face)) + '</div>';
        if (face.clock === 'absent') {
            html += '<div class=' + Q + 'dg-note dg-bad' + Q + '>本环境无 <code class=' + Q + 'dg-key' + Q + '>performance.now</code>：'
                + '只记了 ' + escapeHtml(String(face.spans || 0)) + ' 段的**顺序**，'
                + '所有耗时如实留空（不编 0）—— 顺序信息仍然有用：它就是加载先后。</div>';
        }
        const rows = bootTimingRows(face, 40);
        const spanRows = rows.filter((r) => !r.isMark);
        const marks = rows.filter((r) => r.isMark);
        if (spanRows.length) {
            html += '<div class=' + Q + 'dg-table' + Q + '>' + spanRows.map((r) => {
                const tone = r.failed ? 'warn' : (r.state === 'measured' ? 'ok' : 'muted');
                const msText = (r.ms === null) ? '不可测时' : (Math.round(r.ms) + 'ms');
                return '<div class=' + Q + 'dg-trow' + Q + '><code class=' + Q + 'dg-key' + Q + '>' + escapeHtml(r.name) + '</code>'
                    + this._chip(msText, tone)
                    + (r.failed ? this._chip('加载失败', 'warn') : '')
                    + (r.spec && r.spec !== r.name ? '<span class=' + Q + 'dg-face' + Q + '>' + escapeHtml(r.spec) + '</span>' : '')
                    + '</div>';
            }).join('') + '</div>';
        } else {
            html += '<div class=' + Q + 'dg-note' + Q + '>还没有任何段被记账 —— 本页可能在启动完成之前就被打开了。</div>';
        }
        if (marks.length) {
            html += '<div class=' + Q + 'dg-chips' + Q + '>顺序打点：'
                + marks.map((r) => this._chip(r.name, 'muted')).join('') + '</div>';
        }
        if ((face.unmeasurable || 0) > 0 && face.clock !== 'absent') {
            html += '<div class=' + Q + 'dg-note dg-bad' + Q + '>【注意】有 ' + escapeHtml(String(face.unmeasurable))
                + ' 段**不可测时**（它们已从上面的耗时排序里摘出、也不计入合计）：'
                + '这些段没坏，只是钟在那一刻读不到 —— 把它们的耗时当 0 会把「读不到」当成「很快」。</div>';
        }
        if ((face.overflow || 0) > 0) {
            html += '<div class=' + Q + 'dg-note' + Q + '>另有 ' + escapeHtml(String(face.overflow))
                + ' 段超出明细上限（只计数不留明细，防长会话膨胀）。</div>';
        }
        const rep = Array.isArray(face.repeatedSpecs) ? face.repeatedSpecs : [];
        if (rep.length) {
            html += '<div class=' + Q + 'dg-note' + Q + '>重复加载点 ' + rep.length + ' 个：'
                + rep.slice(0, 6).map((x) => escapeHtml(x.spec + '×' + x.times)).join(' · ')
                + '（带不同 cache-busting query 时浏览器不共享模块实例，是真开销也是真线索）</div>';
        }
        html += '<div class=' + Q + 'dg-note' + Q + '>口径纪律：<b>本卡只读数，不做优化</b> —— 本版一条加载路径都没改'
            + '（不改顺序、不改并发、不拆包、不预加载）。读数是优化的**前置条件**：先能看见谁慢，再谈改哪'
            + '（没有读数的优化是把直觉当证据）。耗时缺失一律如实报「不可测时」，绝不报 0ms。</div>';
        return html;
    }
    _chip(text, tone) {
        return '<span class=' + Q + 'dg-chip dg-' + escapeHtml(tone || 'muted') + Q + '>' + escapeHtml(text) + '</span>';
    }

    /** 桥面：两台上游桥的在场 + 来源态 + 读取结果 + 自洽性 */
    _bridgesHtml(rep) {
        const rows = [];
        const one = (label, side) => {
            const s = side || {};
            const mounted = s.mounted === true;
            const tone = !mounted ? 'muted' : (String(s.reason) === 'ready' ? 'ok' : 'warn');
            const read = s.read
                ? ('实际读取：' + (s.read.ok ? '成功' : '失败（' + escapeHtml(s.read.reason) + '）'))
                : '实际读取：未尝试';
            const extra = (s.sourceState || s.enabled !== undefined)
                ? '<div class=' + Q + 'dg-sub' + Q + '>自述：' + escapeHtml(s.sourceState || ('enabled=' + String(s.enabled)))
                  + (s.lastError ? ' · lastError=' + escapeHtml(s.lastError) : '') + '</div>'
                : '';
            rows.push('<div class=' + Q + 'dg-row' + Q + '><span class=' + Q + 'dg-name' + Q + '>' + escapeHtml(label) + '</span>'
                + this._chip(bridgeReasonText(s.reason), tone)
                + '<div class=' + Q + 'dg-sub' + Q + '>' + escapeHtml(read) + '</div>' + extra + '</div>');
        };
        one('WorldAxis 世界桥', rep.worldaxis);
        one('LonSha 记忆插件桥', rep.lonsha);
        const clock = rep.clock || {};
        rows.push('<div class=' + Q + 'dg-row' + Q + '><span class=' + Q + 'dg-name' + Q + '>两钟对账</span>'
            + this._chip(String(clock.verdict || 'unparsable'), clock.verdict === 'same' ? 'ok' : 'muted')
            + '<div class=' + Q + 'dg-sub' + Q + '>'
            + escapeHtml(clock.days === null || clock.days === undefined ? '' : ('相差 ' + clock.days + ' 天')) + '</div></div>');
        rows.push('<div class=' + Q + 'dg-note' + (rep.consistent === true ? '' : ' dg-bad') + Q + '>'
            + (rep.consistent === true
                ? '自洽性：桥自述与实际读取一致。'
                : '【注意】自洽性不成立：桥说它就绪、实际却拉不到（或反之）。这一条不成立时，上面的「就绪」不可信。')
            + '</div>');
        return rows.join('');
    }

    /** 上游自述面：字段三态逐字段列出（把 v2.98 的消费面变成可看的） */
    _fieldsHtml(pkg) {
        const list = Array.isArray(pkg.fields) ? pkg.fields : [];
        if (!list.length) return '<div class=' + Q + 'dg-note' + Q + '>无字段清单（本版未登记消费面）。</div>';
        return '<div class=' + Q + 'dg-table' + Q + '>' + list.map((f) => {
            const tone = f.reason === 'value' ? 'ok' : (f.reason === 'absent' ? 'muted' : 'warn');
            return '<div class=' + Q + 'dg-trow' + Q + '><code class=' + Q + 'dg-key' + Q + '>' + escapeHtml(f.key) + '</code>'
                + '<span class=' + Q + 'dg-face' + Q + '>' + escapeHtml(f.face) + ' · ' + escapeHtml(f.app) + '</span>'
                + this._chip(fieldReasonText(f.reason), tone)
                + '<span class=' + Q + 'dg-face' + Q + '>面级：' + escapeHtml(f.faceState) + '</span></div>';
        }).join('') + '</div>'
        + '<div class=' + Q + 'dg-note' + Q + '>「上游明说：源里没这项」与「上游明说：这面是空」是两种不同处境，'
        + '此前被压成同一个读不出；「旧版桥：读不出」是第三种，本页把三者分开报（v2.98.0 的消费面）。</div>';
    }

    /** 返回栈（v2.99 新增能力） */
    _backHtml(pkg) {
        const b = pkg.backStack || {};
        const tags = Array.isArray(b.tags) ? b.tags : [];
        let html = '<div class=' + Q + 'dg-row' + Q + '><span class=' + Q + 'dg-name' + Q + '>返回键守卫</span>'
            + this._chip(b.armed ? '已接管' : '未接管', b.armed ? 'ok' : 'muted')
            + this._chip('可关层 ' + String(b.closers || 0), (b.closers || 0) > 0 ? 'ok' : 'muted') + '</div>';
        if (tags.length) {
            html += '<div class=' + Q + 'dg-sub' + Q + '>层序（后开的先关）：' + escapeHtml(tags.slice().reverse().join(' < ')) + '</div>';
        }
        if (Number(b.dropped) > 0) {
            html += '<div class=' + Q + 'dg-note dg-bad' + Q + '>【注意】有 ' + escapeHtml(String(b.dropped)) + ' 次压入被拒（层数超过上限）：'
                + '说明有浮层注册了却没注销，返回栈在累积。</div>';
        }
        if (b.lastClose) {
            html += '<div class=' + Q + 'dg-sub' + Q + '>上一次返回关掉的是：' + escapeHtml(b.lastClose) + '</div>';
        }
        html += '<div class=' + Q + 'dg-note' + Q + '>返回顺序 = 后开的先关（LIFO）。此机制 v2.99.0 从上游「瑟瑟小手机 V1.059」的 __ubBackGuard 缝入；'
            + '本仓此前全库零 popstate，物理返回键与浏览器返回完全不响应，右滑也只退视图、不关浮层。</div>';
        return html;
    }

    /** 源键规则 + 现场自检 */
    _sourceKeysHtml(pkg) {
        const rb = pkg.rulebook || {};
        const sites = Array.isArray(pkg.sourceKeys) ? pkg.sourceKeys : [];
        let html = '<div class=' + Q + 'dg-sub' + Q + '>源键基名不放可变状态（v2.93.0 教训）：'
            + '身份一旦随状态漂移，「新增/改写/回收」三条出口写得再齐也全是死的。</div>';
        html += '<div class=' + Q + 'dg-chips' + Q + '>规则词表：'
            + (rb.volatileSegments || []).map((t) => this._chip(t, 'warn')).join('') + '</div>';
        html += '<div class=' + Q + 'dg-chips' + Q + '>允许尾缀（分类而非状态）：'
            + (rb.allowedTail || []).map((t) => this._chip(t, 'ok')).join('') + '</div>';
        html += '<div class=' + Q + 'dg-table' + Q + '>' + sites.map((s) => {
            return '<div class=' + Q + 'dg-trow' + Q + '><code class=' + Q + 'dg-key' + Q + '>' + escapeHtml(s.sample) + '</code>'
                + this._chip(s.ok ? '合规' : ('违规：' + s.reason), s.ok ? 'ok' : 'bad')
                + '<span class=' + Q + 'dg-face' + Q + '>' + escapeHtml(s.file) + '</span></div>'
                + '<div class=' + Q + 'dg-sub' + Q + '>' + escapeHtml(s.note || '') + '</div>';
        }).join('') + '</div>';
        return html;
    }

    /** [v3.0.0] 投影契约面：上游投影的「有值 / 空 / 缺席」分面展示 */
    _projHtml(pkg) {
        const pj = pkg.projection || null;
        if (!pj) return '<div class=' + Q + 'dg-note' + Q + '>投影面读取失败（已降级）</div>';
        let html = '<div class=' + Q + 'dg-sub' + Q + '>' + escapeHtml(projectionLine(pj)) + '</div>';
        /* [v3.6.0 · R1-C] 「投影缺席」必须先回答「是扔掉了还是本来就没这面」：
         *   本卡上方原样显示上游给的那句话（`no-projection-face` 的文案），
         *   但若 `meta.projectionFreshness` 说它被守卫扣下了，这里必须**当场纠正**，
         *   否则用户读到的是「需记忆插件 v3.212+」——一句对「被扣下」处境**事实错误**的归因。 */
        const fresh = pkg.freshness || null;
        if (fresh && fresh.dropped === true) {
            html += '<div class=' + Q + 'dg-note dg-bad' + Q + '>【注意】上面这句话在本轮**不成立**：'
                + escapeHtml(projectionFreshnessText(fresh)) + '。这不是「本版没这面」，'
                + '重发一轮（或切回原会话再切回来）即会重取。</div>';
        }
        if (pj.reason !== 'ready') return html;
        html += '<div class=' + Q + 'dg-sub' + Q + '>身份：会话 ' + escapeHtml(pj.identity.conversationId == null ? '（未提供）' : pj.identity.conversationId)
            + ' · 场景 ' + escapeHtml(pj.identity.sceneId == null ? '（未提供）' : pj.identity.sceneId)
            + ' · 世界 ' + escapeHtml(pj.identity.worldId == null ? '（未提供）' : pj.identity.worldId)
            + ' · 修订 ' + escapeHtml(pj.revision == null ? '（未提供）' : String(pj.revision)) + '</div>';
        const items = Array.isArray(pkg.projItems) ? pkg.projItems : [];
        html += '<div class=' + Q + 'dg-table' + Q + '>' + items.map((it) => {
            const isW = it.visibility === 'withheld';
            const tone = isW ? 'warn' : (it.present ? 'ok' : 'muted');
            const label = isW ? ('上游扣下：' + projAbsentText(it.reason)) : (it.present ? ('有值（' + it.kind + '）') : '上游明说：这项是空');
            return '<div class=' + Q + 'dg-trow' + Q + '><code class=' + Q + 'dg-key' + Q + '>' + escapeHtml(it.id) + '</code>'
                + this._chip(label, tone) + '</div>';
        }).join('') + '</div>';
        return html;
    }

    /** [v3.0.1] 探针自述面：`readPushProbe` 的 `sourceState` / `lastError`（此前零消费）。
     *  与「上游桥」卡的分工：那张卡读的是 `bridgeReport` 的**汇总**（含 enabled / read 等合成字段），
     *  这张卡读的是**裸探针自述**（这次取快照时上游说了什么）。两者不同源、不互相顶替。 */
    _probeSelfHtml(pkg) {
        const s = pkg.probeSelf || null;
        if (!s) return '<div class=' + Q + 'dg-note' + Q + '>探针自述面读取失败（已降级）</div>';
        const tone = !s.mounted ? 'muted' : (s.lastError || s.sourceState === 'thrown' ? 'bad' : (s.sourceState === 'ready' ? 'ok' : 'warn'));
        let html = '<div class=' + Q + 'dg-row' + Q + '><span class=' + Q + 'dg-name' + Q + '>统一探针</span>'
            + this._chip(s.mounted ? '在场' : '未装', s.mounted ? 'ok' : 'muted')
            + this._chip(String(s.id == null ? '（未报 id）' : s.id), 'muted') + '</div>';
        html += '<div class=' + Q + 'dg-sub' + Q + '>探针归因：' + escapeHtml(bridgeReasonText(s.reason)) + '</div>';
        html += '<div class=' + Q + 'dg-sub' + Q + '>上游自述 sourceState：'
            + this._chip(s.sourceState == null ? '（未提供）' : sourceStateText(s.sourceState), tone) + '</div>';
        html += '<div class=' + Q + 'dg-sub' + Q + '>' + (s.lastError
            ? ('lastError：' + escapeHtml(s.lastError))
            : 'lastError：（未提供）') + '</div>';
        html += '<div class=' + Q + 'dg-note' + Q + '>上游 v3.174 起把「记忆引擎没就位 / 返回空 / 取值抛错」'
            + '写进桥自己的 sourceState，并让 lastError 不吞。这一面自 v2.97.0 起下游零消费 —— '
            + '用户只能看到一个笼统的「不可读」；v3.0.1 起收进本页并进总述首行（坏消息先说）。</div>';
        return html;
    }

    /** [v3.0.2] R2-C 注入读数卡：本轮**最终实际注入**（此前全库零消费）。
     *  与织光机「回望」卡的分工：那张读的是召回侧（想起了什么），
     *  这张读的是**送达侧**（真正进了上下文的块 / 被预算裁掉的块）。 */
    _injectionHtml(pkg) {
        const inj = pkg.injection || null;
        if (!inj) return '<div class=' + Q + 'dg-note' + Q + '>注入面读取失败（已降级）</div>';
        const tone = (inj.reason !== 'ready') ? 'muted'
            : (inj.verdict === 'injected' ? 'ok' : 'warn');
        let html = '<div class=' + Q + 'dg-sub' + Q + '>' + escapeHtml(injectionLine(inj)) + '</div>';
        html += '<div class=' + Q + 'dg-row' + Q + '><span class=' + Q + 'dg-name' + Q + '>裁定</span>'
            + this._chip(inj.reason === 'ready' ? injectionVerdictText(inj.verdict) : inj.reason, tone) + '</div>';
        /* [v3.0.3] R2-E：结局单独一格 —— 「被中止」与「已完成」处置相反
         *   （前者该重发、后者该看回复），压成一格就是本仓最贵的错读数。
         *   上游没外供该格（v3.217 及以前）时如实说「未提供」，不预填成「进行中」。 */
        if (inj.reason === 'ready') {
            const _ocTone = inj.outcome === 'completed' ? 'ok' : (inj.outcome === 'aborted' ? 'bad' : 'muted');
            html += '<div class=' + Q + 'dg-row' + Q + '><span class=' + Q + 'dg-name' + Q + '>结局</span>'
                + this._chip(inj.outcome ? outcomeText(inj.outcome) : '未提供（上游这版还没外供 outcome）', _ocTone) + '</div>';
            if (Array.isArray(inj.faceDrift) && inj.faceDrift.length) {
                /* [v3.0.3] 契约快照**必须在这里真消费**（本仓 dead-export 门禁当场捐到：
                 *   `injectionFaceKeys` 建好却产品端零消费 = 又一次「建好不消费」）。
                 *   而且它在这里是**用户能不能自证**的关键：只说「缺了 outcome」，
                 *   用户无从判断是上游旧版还是本机认错了格子；说出本机认得的整份键面，
                 *   他才能自己核对。 */
                const faceKeys = injectionFaceKeys();
                html += '<div class=' + Q + 'dg-note' + Q + '>上游注入面缺少本机认得的格子：'
                    + escapeHtml(inj.faceDrift.join('、')) + '（契约快照对账，非故障——旧版上游缺新格属正常）。'
                    + '本机认得的注入面共 ' + faceKeys.length + ' 格：'
                    + escapeHtml(faceKeys.join('、')) + '。</div>';
            }
        }
        if (inj.reason === 'ready') {
            html += '<div class=' + Q + 'dg-sub' + Q + '>来源：' + escapeHtml(String(inj.origin == null ? '（未给）' : inj.origin))
                + ' · 轮次 ' + escapeHtml(String(inj.round == null ? '（未给）' : inj.round))
                + ' · 候选 ' + escapeHtml(String(inj.total)) + ' 块 · 保留 ' + escapeHtml(String(inj.kept))
                + ' · 裁掉 ' + escapeHtml(String(inj.dropped)) + '</div>';
            if (inj.strayOrigin) {
                html += '<div class=' + Q + 'dg-note dg-bad' + Q + '>【注意】这份读数**不是真生成写的**（origin=' + escapeHtml(String(inj.origin))
                    + '）—— 「AI 真实所见」被别的东西改写过，读数不可信。</div>';
            }
            const blocks = Array.isArray(pkg.injBlocks) ? pkg.injBlocks : [];
            if (blocks.length) {
                html += '<div class=' + Q + 'dg-table' + Q + '>' + blocks.map((b) => {
                    return '<div class=' + Q + 'dg-trow' + Q + '><code class=' + Q + 'dg-key' + Q + '>' + escapeHtml(b.ref || ('#' + b.id)) + '</code>'
                        + this._chip(b.kept ? '进了上下文' : '被预算裁掉', b.kept ? 'ok' : 'warn')
                        + '<span class=' + Q + 'dg-face' + Q + '>' + escapeHtml(blockLine(b)) + '</span></div>';
                }).join('') + '</div>';
            }
        }
        html += '<div class=' + Q + 'dg-note' + Q + '>上游记忆插件的「最终实际注入」读数（v3.215.0 起外供，v3.216.0 起落地不早于代际确认）。'
            + '「读到 0 块候选（召回没给素材）」与「候选全被预算裁掉（素材有、预算关门）」是两件处置方向相反的事，本页分开报。</div>';
        return html;
    }

    /** [v3.4.2 · F-5] 沉默降级卡：每类一句话 + 证据（阈值与实测值并列，便于判断「差多少」）。
     *  纯渲染：结论与文案全部来自 `config/silence-guard.js`，本方法不做任何判断。
     *  卡尾附**台账面**（计数与轮次身份）：它回答「这几轮是怎么数出来的」——
     *  没有它，用户看到「连续 4 轮」却不知道这 4 轮是怎么来的，也就无法判断该不该信。 */
    _silenceHtml(alerts) {
        const rows = [];
        /* [R29-DM3 接线] 一句话总述走 `app.silenceSummaryLine()`（内核 `silenceSummary` 的
         *   唯一出口）：无告警时它返回空串，故这里**不放绿灯结论** —— 「没有读数」与
         *   「一切正常」在这块面里必须是两种形。 */
        let summary = '';
        try { summary = String(this.app.silenceSummaryLine?.() || ''); } catch (_e) { summary = ''; }
        if (summary) {
            rows.push('<div class=' + Q + 'dg-row' + Q + '><span class=' + Q + 'dg-name' + Q + '>总述</span>'
                + '<div class=' + Q + 'dg-sub' + Q + '>' + escapeHtml(summary) + '</div></div>');
        }
        for (const a of alerts) {
            const ev = a.evidence || {};
            const evText = Object.keys(ev).map((k) => k + '=' + String(ev[k])).join(' · ');
            rows.push('<div class=' + Q + 'dg-row' + Q + '><span class=' + Q + 'dg-name' + Q + '>' + escapeHtml(a.id) + '</span>'
                + '<div class=' + Q + 'dg-sub' + Q + '>' + escapeHtml(a.text) + '</div>'
                + '<div class=' + Q + 'dg-sub' + Q + '>' + escapeHtml(evText) + '</div></div>');
        }
        const face = silenceLedgerFace(typeof window !== 'undefined' ? window : null);
        rows.push('<div class=' + Q + 'dg-row' + Q + '><span class=' + Q + 'dg-name' + Q + '>台账</span>'
            + '<div class=' + Q + 'dg-sub' + Q + '>累计 ' + escapeHtml(face.cycles) + ' 轮 · pending 连续 ' + escapeHtml(face.pendingStreak)
            + '（末轮 ' + escapeHtml(face.pendingLastRound === null ? '—' : face.pendingLastRound) + '）'
            + ' · empty 连续 ' + escapeHtml(face.emptyStreak) + '（末次 ' + escapeHtml(face.emptyLastRoundKey === null ? '—' : face.emptyLastRoundKey) + '）</div>'
            + '<div class=' + Q + 'dg-sub' + Q + '>重载页面即从零计数（台账在内存里）；只记计数与轮次身份，不存读数内容。</div></div>');
        return rows.join('');
    }

    /** [v3.4.3 · F-6] 上游口径自述卡：只转述上游声明，不加任何本仓判断。
     *  没有这面（上游旧版 / 没装场景模块）⇒ 明说「这版上游没带」。 */
    _notesHtml(pkg) {
        const notes = (pkg && pkg.obsNotes) || null;
        if (!notes || !notes.length) {
            return '<div class=' + Q + 'dg-sub' + Q + '>上游这版没有口径自述面（需记忆插件 v3.232 或更新）。</div>';
        }
        const rows = notes.map((x) => [
            '<div class=' + Q + 'dg-row' + Q + '>',
            '  <span class=' + Q + 'dg-name' + Q + '>' + escapeHtml(x.id) + '</span>',
            '  <div class=' + Q + 'dg-sub' + Q + '>' + escapeHtml(x.subject + ' · ' + x.kind) + '</div>',
            '  <div class=' + Q + 'dg-sub' + Q + '>' + escapeHtml(x.statement) + '</div>',
            '  <div class=' + Q + 'dg-sub' + Q + '>调用方职责：' + escapeHtml(x.callerDuty) + '</div>',
            '</div>'
        ].join(''));
        return rows.join('');
    }

    /** [v3.4.2 · F-5] 重置沉默台账（用户显式动作：看完告警后清一次计数）。
     *  为什么给出口而不是留给测试：台账是**进程内**的，若没有清零点，用户重开诊断页
     *  只会在同一份计数上继续累加，「刚清零过」这个动作在界面上无处可做。 */
    /**
     * [v3.10.0 · G-4] 当前剧情时刻卡：三处时间读数的**唯一对照面**。
     * 纯渲染（归因与文案来自真源 `storyClockFaceText`）。三条必须可见：
     *   · 每个来源的**原值或在场性**（缺就是缺，不补默认值）；
     *   · 一致性三态：一致 / **不一致（冲突）** / **无法验证**（给出日期的来源不足两个）；
     *   · 「无法验证」与「一致」在界面上必须长得不一样 —— 处置相反（前者去补数据，后者可放心用）。
     */
    _storyClockHtml(pkg) {
        const sc = (pkg && pkg.storyClock) || null;
        if (!sc) return '<div class=' + Q + 'dg-note' + Q + '>剧情时刻读取失败（已降级）</div>';
        const line = storyClockFaceText(sc);
        const tone = sc.conflict ? 'warn' : (sc.agree === true ? 'ok' : 'muted');
        const label = sc.conflict ? '不一致' : (sc.agree === true ? '一致' : '无法验证');
        let html = '<div class=' + Q + 'dg-sub' + Q + '>'
            + escapeHtml('当前剧情时刻：' + (sc.primaryDate || '—')) + ' ' + this._chip(label, tone) + '</div>';
        if (sc.conflict) {
            html += '<div class=' + Q + 'dg-note' + Q + '>三处读数互不相同 —— 正文时间与手机时间此刻**不是同一个**，先确认哪个才是当前。</div>';
        } else if (sc.agree === null) {
            html += '<div class=' + Q + 'dg-note' + Q + '>给出日期的来源少于两个 ⇒ **无法交叉验证**（不是「已确认一致」）。</div>';
        }
        const rows = [['worldaxis', '世界钟（WorldAxis）'], ['lonsha', '记忆插件剧情日期'], ['calendar', '手机日历当天']];
        html += '<div class=' + Q + 'dg-table' + Q + '>' + rows.map(([k, name]) => {
            const s = (sc.sources && sc.sources[k]) || { state: 'source-missing', date: null };
            const ok = s.state === 'ok';
            const text = ok ? String(s.date) : ('取不到：' + s.state);
            return '<div class=' + Q + 'dg-trow' + Q + '><code class=' + Q + 'dg-key' + Q + '>' + escapeHtml(k) + '</code>'
                + this._chip(ok ? (s.precision ? s.precision : '有日期') : '缺', ok ? 'ok' : 'muted')
                + '<span class=' + Q + 'dg-face' + Q + '>' + escapeHtml(name + ' · ' + text) + '</span></div>';
        }).join('') + '</div>';
        html += '<div class=' + Q + 'dg-sub' + Q + '>' + escapeHtml(line.detail) + '</div>';
        return html;
    }

    /**
     * [v3.10.0 · G-3] 知情网络卡：三档边界（known / unaware / silent）的**可视面**。
     * 纯渲染：归因与文案全部来自真源（`knowledgeFaceText`），本方法不做任何判断。
     * 三条必须看见的东西（缺一条这张卡就失去意义）：
     *   · `silent` —— **不是**「不知道」，是「账里没记，无从分辨」；
     *   · `silentCapable === false` —— 账里一条 unaware 记录都没有，
     *     此时「谁不知道」在数据上无从回答（与「没人不知道」处置相反）；
     *   · 明确的不知情事实逐条列出（这是用户唯一能据以纠正正文的东西）。
     */
    _knowledgeHtml(pkg) {
        const k = (pkg && pkg.knowledge) || null;
        if (!k) return '<div class=' + Q + 'dg-note' + Q + '>知情网络读取失败（已降级）</div>';
        const line = knowledgeFaceText(k);
        let html = '<div class=' + Q + 'dg-sub' + Q + '>' + escapeHtml(line.label + ' · ' + line.detail) + '</div>';
        if (k.state === 'ok') {
            if (k.silentCapable !== true) {
                html += '<div class=' + Q + 'dg-note' + Q + '>账里**没有**任何「明确不知情」记录 —— 问「谁不知道」只能得到「没记录」，'
                    + '这不是「没人不知道」。</div>';
            }
            const rows = [];
            for (const p of k.people) {
                const u = Array.isArray(p.unaware) ? p.unaware : [];
                for (const fact of u) rows.push({ fact, who: p.character, kind: 'unaware' });
            }
            if (rows.length) {
                html += '<div class=' + Q + 'dg-table' + Q + '>' + rows.slice(0, 20).map((r) => {
                    return '<div class=' + Q + 'dg-trow' + Q + '><code class=' + Q + 'dg-key' + Q + '>' + escapeHtml(r.who) + '</code>'
                        + this._chip('明确不知情', 'warn')
                        + '<span class=' + Q + 'dg-face' + Q + '>' + escapeHtml(r.fact) + '</span></div>';
                }).join('') + '</div>';
                if (rows.length > 20) html += '<div class=' + Q + 'dg-sub' + Q + '>（共 ' + rows.length + ' 条，此处只列前 20 条）</div>';
            }
        }
        return html;
    }

    /**
     * [v3.6.0 · R1-E] 九账证据面卡：上游 v3.214.0 把九本账收成一份可查表（此前**全库零消费**）。
     *  纯渲染：五态归因与文案全部来自真源（`evidenceFaceText`），本方法不做任何判断。
     *  卡尾附**逐账读数表**：用户据此看到「哪本读到、哪本缺席、缺席的两种原因分别是什么」
     *  —— 没有它，用户看到「读不到」也无从判断该等升级还是该等重跑。 */
    _evidenceHtml(pkg) {
        const ev = (pkg && pkg.evidence) || null;
        if (!ev) return '<div class=' + Q + 'dg-note' + Q + '>证据面读取失败（已降级）</div>';
        let html = '<div class=' + Q + 'dg-sub' + Q + '>' + escapeHtml(evidenceFaceText(ev)) + '</div>';
        const ledgers = Array.isArray(ev.ledgers) ? ev.ledgers : [];
        if (ledgers.length) {
            html += '<div class=' + Q + 'dg-table' + Q + '>' + ledgers.map((l) => {
                const tone = l.state === 'ok' ? 'ok' : (l.state === 'empty' ? 'muted' : 'warn');
                const label = l.state === 'ok' ? ('条目 ' + l.count + (l.truncated ? '（已截断）' : ''))
                    : (l.state === 'empty' ? '空账（在位，无条目）' : ('取不到：' + l.reason));
                return '<div class=' + Q + 'dg-trow' + Q + '><code class=' + Q + 'dg-key' + Q + '>' + escapeHtml(l.id) + '</code>'
                    + '<span class=' + Q + 'dg-face' + Q + '>' + escapeHtml(l.label) + '</span>'
                    + this._chip(label, tone) + '</div>';
            }).join('') + '</div>';
        }
        const items = Array.isArray(ev.items) ? ev.items : [];
        if (items.length) {
            html += '<div class=' + Q + 'dg-table' + Q + '>' + items.slice(0, 20).map((it) => {
                /* ★ 楼层「取不到」显示「—」而**绝不显示 0**：0 是「第 0 楼」这个真实读数。 */
                const f = (it.floor === null || it.floor === undefined) ? '—' : String(it.floor);
                return '<div class=' + Q + 'dg-trow' + Q + '><code class=' + Q + 'dg-key' + Q + '>' + escapeHtml(it.ref) + '</code>'
                    + this._chip(it.status || '（无状态）', it.status === 'open' ? 'warn' : 'muted')
                    + '<span class=' + Q + 'dg-face' + Q + '>' + escapeHtml(it.ledgerLabel + ' · 出处 ' + f + ' 楼') + '</span></div>'
                    + '<div class=' + Q + 'dg-sub' + Q + '>' + escapeHtml(it.title) + '</div>';
            }).join('') + '</div>';
            if (items.length > 20) {
                html += '<div class=' + Q + 'dg-sub' + Q + '>（共 ' + items.length + ' 条，此处只列前 20 条）</div>';
            }
        }
        html += '<div class=' + Q + 'dg-note' + Q + '>本卡只答「能查到几条证据、还有几本账读不到、为什么」，'
            + '<b>不复述上游的九账对账结论</b>（那是上游工作台的职责）。'
            + '「九本账一本也读不到」（模块没挂，等上游修）与「账在位但没有条目」（真读数，等剧情推进）'
            + '是两件处置相反的事，本卡分开报。出处楼层取不到时显示「—」—— <b>不写 0</b>（0 是「第 0 楼」这个真实读数）。</div>';
        return html;
    }

    /** [v3.6.0 · R1-C] 投影新鲜度归因卡：上游 v3.213.0 的新鲜度守卫扣下的旧投影**此前被谎报成「本版没这面」**。
     *  两种处境处置相反：被扣下 ⇒ 等宿主重跑一轮（用户可重发）；本版没这面 ⇒ 等上游升级。 */
    _freshnessHtml(pkg) {
        const f = (pkg && pkg.freshness) || null;
        if (!f || f.present !== true) {
            return '<div class=' + Q + 'dg-sub' + Q + '>本轮没有投影被新鲜度守卫扣下'
                + '（或上游这版还没外供该归因面 —— 那与「扣下了」是两件事，本卡不混报）。</div>';
        }
        const dropped = f.dropped === true;
        const line = dropped
            ? (projectionFreshnessText(f) || ('投影已被扣下（原因 ' + String(f.reason || '未知') + '）'))
            : ('新鲜度归因在场，但本轮未扣下任何投影（dropped=false，原因 ' + String(f.reason || '—') + '）');
        return '<div class=' + Q + 'dg-row' + Q + '>'
            + this._chip(dropped ? '投影被扣下' : '未扣下', dropped ? 'warn' : 'muted') + '</div>'
            + '<div class=' + Q + 'dg-sub' + Q + '>' + escapeHtml(line) + '</div>'
            + '<div class=' + Q + 'dg-sub' + Q + '>归属：从 ' + escapeHtml(f.from === null ? '（未提供）' : String(f.from))
            + ' → 到 ' + escapeHtml(f.to === null ? '（未提供）' : String(f.to)) + '</div>'
            + '<div class=' + Q + 'dg-note' + Q + '>上游 v3.213.0 起，切聊 / 回滚后的旧投影缓存**不再导出**'
            + '（它属于别的会话或上一代）。修前这条归因下游零消费，于是「有面但被守卫扣下」与'
            + '「本版没这面」同形 —— 前者<b>重发一轮就好</b>，后者只能等升级，压成一态就是错读数。</div>';
    }

    /**
     * [v4.88.0 · 第七批缝入] 导出脱敏面：把「照这份配置贴出去会不会带出真 key」摆出来。
     *  三态互不同形（与 _storageHtml 同范式）：
     *   · 读不到 → `dg-bad` 并给归因，明确写「这不是配置里没有密钥」；
     *   · 读到但未遮 → 说「未遮」并标明这是**好读数**；
     *   · 读到且遮了 → 逐条点名（读到哪一处就是哪一处，不汇总成「若干」）。
     */
    _secretHtml(pkg) {
        const f = (pkg && pkg.secretFace) || {};
        if (f.ok !== true) {
            return '<div class=' + Q + 'dg-note dg-bad' + Q + '>导出脱敏：读不到（归因 '
                + escapeHtml(String(f.reason || 'unknown'))
                + '）—— 这只说明本页取不到配置，不代表配置里没有密钥。</div>';
        }
        const hits = Array.isArray(f.hits) ? f.hits : [];
        let html = '<div class=' + Q + 'dg-row' + Q + '>'
            + this._chip(hits.length ? ('已遮 ' + hits.length + ' 处') : '未遮（无敏感字段）', hits.length ? 'warn' : 'muted')
            + this._chip('来源 ' + String(f.source || ''), 'muted') + '</div>';
        if (hits.length) {
            html += '<div class=' + Q + 'dg-table' + Q + '>'
                + hits.map((p) => '<div class=' + Q + 'dg-sub' + Q + '>· ' + escapeHtml(String(p)) + '</div>').join('')
                + '</div>';
        }
        html += '<div class=' + Q + 'dg-note' + Q + '>' + escapeHtml(secretFaceText(f)) + '</div>'
            + '<div class=' + Q + 'dg-note' + Q + '>口径纪律：<b>只遮不删</b> —— 数字 / 布尔 / 短值原样留着'
            + '（版本号、端口、开关一眼要能读），被遮的保留前 4 后 4 以便对号；'
            + '前缀能认出的 token（sk- / ghp_ / glpat- 等）不看键名也遮 —— 键名会拼错，前缀不会。</div>';
        return html;
    }
    /** [v3.5.1 · F-8] 存档健康面：P-4 的两个裁定读数（存储时代 / 迁移账本）**首次可见**。
     *  只呈现，不判定也不迁移：卡片上写下的每一个字都来自 storage 的两个只读出口，
     *  两个分域（本会话档 / 全局档）分开列 —— 它们是两本不同的账。 */
    _storageHtml(pkg) {
        const f = (pkg && pkg.storageFace) || {};
        if (f.ok !== true) {
            /* 读不到就说读不到（不是「一切正常」）：存储实例没接上 / 接口缺失 / 抛错。 */
            return '<div class=' + Q + 'dg-note dg-bad' + Q + '>存档健康：读不到（归因 '
                + escapeHtml(String(f.reason || 'unknown')) + '）—— 这只说明本页取不到读数，不代表存档有问题。</div>';
        }
        const one = (label, x) => {
            if (!x || x.ok !== true) {
                return '<div class=' + Q + 'dg-row' + Q + '><span class=' + Q + 'dg-name' + Q + '>' + escapeHtml(label) + '</span>'
                    + this._chip('读不到（' + String((x && x.reason) || 'unknown') + '）', 'muted') + '</div>';
            }
            const sc = x.schema || {}, lg = x.ledger || {};
            const tone = sc.state === 'current' ? 'ok' : (sc.state === 'future' ? 'warn' : 'muted');
            const corrupt = (sc.corrupt || lg.corrupt) ? '<div class=' + Q + 'dg-sub dg-bad' + Q + '>账本形状损坏（已降级为空账本读）</div>' : '';
            const noted = lg.unparsableAt
                ? '<div class=' + Q + 'dg-sub' + Q + '>其中 ' + lg.unparsableAt + ' 条时间戳不可解析（<b>如实计数</b>，不当成 0 条，也不丢弃）</div>'
                : '';
            return '<div class=' + Q + 'dg-row' + Q + '><span class=' + Q + 'dg-name' + Q + '>' + escapeHtml(label) + '</span>'
                + this._chip(schemaStateText(sc.state), tone)
                + this._chip('存储版 ' + sc.version + ' / 本机 ' + sc.current, 'muted')
                + this._chip('已搬 ' + (lg.count || 0) + ' 条键', (lg.count ? 'muted' : 'muted'))
                + '<div class=' + Q + 'dg-sub' + Q + '>账本：' + (lg.absent ? '从未写过（正常旧档）' : ('在位，版本 ' + lg.version))
                + (sc.absent ? ' · 存储版本账从未写过' : '') + '</div>' + noted + corrupt + '</div>';
        };
        return '<div class=' + Q + 'dg-table' + Q + '>'
            + one('本会话档', f.chat) + one('全局档', f.global) + '</div>'
            + '<div class=' + Q + 'dg-note' + Q + '>' + escapeHtml(storageFaceLine(f)) + '</div>'
            + '<div class=' + Q + 'dg-note' + Q + '>口径纪律：<b>裁定不等于迁移</b> —— 本卡只回答「这份存档属于哪个存储时代」'
            + '与「一共搬过几条旧键」，迁移必须由调用方显式发起（读取路径上顺手做破坏性写操作，'
            + '是所有「打开一下就改了数据」事故的同一个形状）。</div>';
    }

    /**
     * [v3.19.0 · 计划一「共同配套」第 2 条] 跨仓功能登记卡：把「本仓在消费上游哪些面」一次列全。
     *  纯渲染：七态文案、分组计数与总述全部来自真源（`crossRepoFaceText` 转发
     *  `config/crossrepo-registry.js` 的 `registryLine`），本方法**不做任何判定**
     *  （不数条数、不判版本、不猜谁该动手 —— 判断只在登记面里做一次）。
     *
     *  三条必须看见的东西（缺一条这张卡就变成装饰）：
     *    · **两种处置相反的处境不得同形**：「缺席」（等对面装）／「闸门关着」（用户自己去开）／
     *      「本版不产出」（等对面升级）／「明确为空」（真读数，什么都不用做）—— 这四件事
     *      在用户侧的动作完全不同，压成一格就会把人指去做无用功；
     *    · **逐条带归属与起始版本**：读者要能回答「这条是谁产的、我装的够不够新」；
     *    · **失效条件写在行上**：同一句「现在没读数」，是「重发一轮就好」还是「只能等升级」，
     *      取决于失效条件，不写出来读者只能猜。
     *  排版：逐条按登记顺序列出（**不重排** —— 本仓列表一律按原始顺序），非 ok 的行给对应色调。
     */
    _crossRepoHtml(pkg) {
        const face = (pkg && pkg.crossRepo) || null;
        if (!face) {
            return '<div class=' + Q + 'dg-note dg-bad' + Q + '>跨仓功能登记面读取失败（已降级）—— '
                + '这只说明本页取不到登记读数，**不代表**上游缺席（缺席是登记面里的一格状态）。</div>';
        }
        const rows = Array.isArray(face.rows) ? face.rows : [];
        if (!rows.length) {
            return '<div class=' + Q + 'dg-note' + Q + '>登记表为空：本版没有登记任何跨仓面（无面可判，不等于全部就绪）。</div>';
        }
        /* 状态 → 色调：ok 才是绿；empty 是**真读数**（中性）；其余都是「有事要看」。
         *   empty 刻意不给绿也不给红 —— 它既不是好消息也不是坏消息，是数据本身。 */
        const toneOf = (st) => (st === 'ok' ? 'ok' : (st === 'empty' ? 'muted' : 'warn'));
        let html = '<div class=' + Q + 'dg-sub' + Q + '>' + escapeHtml(crossRepoFaceText(face)) + '</div>';
        html += '<div class=' + Q + 'dg-table' + Q + '>' + rows.map((r) => {
            const since = (r.since === null || r.since === undefined) ? '无版本判据' : ('since ' + String(r.since));
            const ver = (r.producerVersion === null || r.producerVersion === undefined)
                ? '对面版本读不到' : ('对面 ' + String(r.producerVersion));
            return '<div class=' + Q + 'dg-trow' + Q + '><code class=' + Q + 'dg-key' + Q + '>' + escapeHtml(r.label) + '</code>'
                + this._chip(r.stateText, toneOf(r.state))
                + this._chip(r.owner + ' · ' + since, 'muted')
                + this._chip(ver, 'muted')
                /* 失效条件只对**非 ok** 的行显示：那是「这格怎么了」的解释；
                 *   全列出会把卡片变成一张没人读的清单。 */
                + (r.state === 'ok' ? '' : '<div class=' + Q + 'dg-sub' + Q + '>' + escapeHtml(r.invalidation) + '</div>')
                + (r.state === 'ok' ? '' : '<div class=' + Q + 'dg-sub' + Q + '>只装一个插件时：' + escapeHtml(r.standalone) + '</div>')
                + '</div>';
        }).join('') + '</div>';
        html += '<div class=' + Q + 'dg-note' + Q + '>口径纪律：<b>本卡只登记，不改行为</b> —— 它不装上游、不开闸门、不替代缺面，'
            + '只把「本仓在消费谁产出的哪一面、现在处于哪一格」摆出来。判定顺序固定在真源里：'
            + '<b>桥在场 → 闸门 → 版本 → 字段三态</b>（先比版本会把「桥缺席」报成「版本偏低」，那是编造归因）。</div>';
        return html;
    }

    /** [v4.106.0 · R13-O4] 时间双轨卡：两个钟各自的读数 + 字段级归属 + 写点对账。
     *   本方法**只排版**：两个钟的读数、相差几天、逐字段理由、未登记点名全部来自内核。
     *   三态不同形：面缺席 ⇒ 红档说读取异常（不许读成「两个钟一致」）；有问题 ⇒ 红档点名；
     *   没问题 ⇒ 绿档，并把剧情钟 / 墙钟两侧的字段逐个列出 —— 只说计数等于没说
     *   （「该去两侧里哪一侧找」正是这一面的用处）。 */
    _timeFaceHtml(pkg) {
        const face = (pkg && pkg.timeFace) || null;
        const text = timeFaceText(face);
        if (!face) {
            return '<div class=' + Q + 'dg-note dg-bad' + Q + '>' + escapeHtml(text) + '</div>';
        }
        let html = '<div class=' + Q + 'dg-sub' + Q + '>' + escapeHtml(text) + '</div>';
        const st = face.story || {};
        const byClock = face.byClock || {};
        const storyN = (byClock.story || []).length;
        const wallN = (byClock.wall || []).length;
        html += '<div class=' + Q + 'dg-chips' + Q + '>'
            + this._chip('剧情钟 ' + (st.ok ? '可读' : '读不到'), st.ok ? 'ok' : 'warn')
            + this._chip('两钟相差 ' + (typeof face.skewDays === 'number' ? String(face.skewDays) + ' 天' : '不可算'),
                typeof face.skewDays === 'number' && Math.abs(face.skewDays) > 30 ? 'warn' : 'ok')
            + this._chip('剧情钟字段 ' + String(storyN), 'ok')
            + this._chip('墙钟字段 ' + String(wallN), 'ok')
            + this._chip('未登记 ' + String((face.unregistered || []).length), (face.unregistered || []).length ? 'bad' : 'ok')
            + '</div>';
        if (!st.ok) {
            html += '<div class=' + Q + 'dg-note' + Q + '>剧情钟读不到（' + escapeHtml(String(st.reason || '原因未给'))
                + '）。本页**不拿墙钟充数** —— 那种写法会把「剧情里是 1943 年」读成「现在是 2026 年」。</div>';
        }
        /* 两侧字段逐条列出（含理由）：这一面的用处是「该去哪一侧找」，只说计数等于没说。 */
        [['story', '剧情钟（用户能看见的时刻）'], ['wall', '墙钟（机器自己用的时刻）']].forEach(([k, label]) => {
            const rows = Array.isArray(byClock[k]) ? byClock[k] : [];
            if (!rows.length) return;
            html += '<div class=' + Q + 'dg-note' + Q + '>' + escapeHtml(label) + '：'
                + escapeHtml(rows.map((r) => r.field).join(' · ')) + '</div>';
            rows.forEach((r) => {
                html += '<div class=' + Q + 'dg-trow' + Q + '>'
                    + this._chip(String(r.field), k === 'story' ? 'ok' : '')
                    + '<span>' + escapeHtml(String(r.why || '（无理由）')) + '</span></div>';
            });
        });
        const sites = Array.isArray(face.sites) ? face.sites : [];
        if (sites.length) {
            html += '<div class=' + Q + 'dg-note' + Q + '>批次 1 写点对账（字段名逐个过归属表，未登记当场点名）：</div>';
            sites.forEach((it) => {
                html += '<div class=' + Q + 'dg-trow' + Q + '>'
                    + this._chip(String(it.app), 'ok')
                    + '<span>' + escapeHtml(String(it.site)) + ' → '
                    + escapeHtml((it.rows || []).map((r) => r.field + (r.clock ? '(' + r.clock + ')' : '(未登记)')).join(' · '))
                    + '</span></div>';
            });
        }
        if (Array.isArray(face.problems) && face.problems.length) {
            html += '<div class=' + Q + 'dg-note dg-bad' + Q + '>' + escapeHtml(face.problems.join(' · ')) + '</div>';
        }
        return html;
    }
    /** [v4.98.0 · R11-O8 收口] 像素图标覆盖率面。
     *  三态不同形（与全页同纪律）：
     *    · 面缺席（内核没取到）⇒ 明说「读取异常」，并**禁止**读成「89 件全覆盖」；
     *    · 面在、有缺件 ⇒ 红档 + 逐件点名（缺件 = 会掉 emoji 兜底的那些）；
     *    · 面在、在册却无磁盘映射 ⇒ 红档点名 —— 这一类在册、URL 非空、**文件不存在**，
     *      是最容易被当成「已覆盖」的形态，故与「缺件」分开陈列而不是合并计数。 */
    _iconFaceHtml(pkg) {
        const face = (pkg && pkg.iconFace) || null;
        const text = iconFaceText(face);
        if (!face) {
            return '<div class=' + Q + 'dg-note dg-bad' + Q + '>' + escapeHtml(text) + '</div>';
        }
        const missing = Array.isArray(face.missing) ? face.missing : [];
        const unmapped = Array.isArray(face.unmapped) ? face.unmapped : [];
        let html = '<div class=' + Q + 'dg-sub' + Q + '>' + escapeHtml(text) + '</div>';
        html += '<div class=' + Q + 'dg-chips' + Q + '>'
            + this._chip('覆盖 ' + String(face.covered) + '/' + String(face.total), face.ok ? 'ok' : 'warn')
            + this._chip('百分比 ' + String(Math.round(face.ratio * 100)) + '%', face.ratio >= 1 ? 'ok' : 'warn')
            + this._chip('缺件 ' + String(missing.length), missing.length ? 'bad' : 'ok')
            + this._chip('在册无映射 ' + String(unmapped.length), unmapped.length ? 'bad' : 'ok')
            + '</div>';
        if (missing.length) {
            html += '<div class=' + Q + 'dg-note dg-bad' + Q + '>这些 App 没有像素图标（会落到 emoji / PNG 兜底，'
                + '外观与「统一像素」的声明不符）：' + escapeHtml(missing.join(' · ')) + '</div>';
        }
        if (unmapped.length) {
            html += '<div class=' + Q + 'dg-note dg-bad' + Q + '>这些 id 在册但**磁盘上找不到对应文件**'
                + '（URL 非空、覆盖率显示覆盖，实际是空图）：' + escapeHtml(unmapped.join(' · ')) + '</div>';
        }
        if (!missing.length && !unmapped.length) {
            html += '<div class=' + Q + 'dg-note' + Q + '>全部 ' + String(face.total) + ' 件 App 都有像素图标，且在册 id 都能落到磁盘上。'
                + '新增 App 若忘了跑生成器，这里会当场点名。</div>';
        }
        return html;
    }
    /** [v4.105.0 · R13-O2] 销毁动作分级卡：89 件 App 各自「删了能不能回来」。
     *   本方法**只排版**：三档计数、逐档 id 与「有问题的提示」全部来自内核读数。
     *   三态不同形：面缺席 ⇒ 红档说读取异常（不许读成「全覆盖」）；有问题 ⇒ 红档点名；
     *   没问题 ⇒ 绿档，并把 undo / confirm 两档的 App id 逐个列出 —— 只说计数等于没说。 */
    /* [v4.155.0 · R21-X3] 静音叙事卡（协议自洽面）：单面 try/catch，不拖垮全页。
     *   三态不同形：面缺席 ⇒ 红档明说读取异常（不许洗成自检绿）；自检红 ⇒ 红档点名；
     *   自检绿 ⇒ 绿档一行读数 + 桶名芯片。 */
    _silenceFaceHtml(pkg) {
        const face = (pkg && pkg.silenceFace) || null;
        const text = silenceFaceText(face);
        if (!face) {
            return '<div class=' + Q + 'dg-note dg-bad' + Q + '>' + escapeHtml(text) + '</div>';
        }
        let html = '<div class=' + Q + 'dg-sub' + Q + '>' + escapeHtml(text) + '</div>';
        const rows = Array.isArray(face.buckets) ? face.buckets : [];
        if (face.ok === true && rows.length) {
            html += '<div class=' + Q + 'dg-chips' + Q + '>';
            rows.forEach((b) => {
                html += this._chip(String(b), 'ok');
            });
            html += '</div>';
        }
        return html;
    }

    _undoFaceHtml(pkg) {
        const face = (pkg && pkg.undoFace) || null;
        const text = undoFaceText(face);
        if (!face) {
            return '<div class=' + Q + 'dg-note dg-bad' + Q + '>' + escapeHtml(text) + '</div>';
        }
        let html = '<div class=' + Q + 'dg-sub' + Q + '>' + escapeHtml(text) + '</div>';
        html += '<div class=' + Q + 'dg-chips' + Q + '>'
            + this._chip('可撤销 ' + String(face.undo), face.undo > 0 ? 'ok' : 'warn')
            + this._chip('不可撤销但已确认 ' + String(face.confirm), 'ok')
            + this._chip('不可撤销且未确认 ' + String(face.irreversible), face.irreversible > 0 ? 'warn' : 'ok')
            + this._chip('声明 ' + String(face.total) + '/' + String(face.appsTotal), face.total === face.appsTotal ? 'ok' : 'bad')
            + '</div>';
        const rows = Array.isArray(face.rows) ? face.rows : [];
        rows.forEach((r) => {
            if (!r || !Array.isArray(r.apps) || !r.apps.length) return;
            const tone = r.mode === 'undo' ? 'ok' : '';
            html += '<div class=' + Q + 'dg-trow' + Q + '>'
                + this._chip(r.mode === 'undo' ? '可撤销' : '已二次确认', tone)
                + '<span>' + escapeHtml(r.apps.join(' · ')) + '</span></div>';
        });
        if (Array.isArray(face.problems) && face.problems.length) {
            html += '<div class=' + Q + 'dg-note dg-bad' + Q + '>'
                + escapeHtml(face.problems.join(' · ')) + '</div>';
        }
        return html;
    }
    /** [v3.55.0 · 计划 A2] App 消费面矩阵卡：把「哪些 App 接上了哪些平台面」摆出来。
     *   本方法**只排版**：逐面命中数、逐行命中面、台账理由全部来自内核读数（一句话总述也是内核给的）。
     *   视图自己数一遍条数就是同一口径的第二份实现 —— 本仓治理过多轮的形态。 */
    _appFacesHtml(pkg) {
        const face = (pkg && pkg.appFaces) || null;
        if (!face) {
            return '<div class=' + Q + 'dg-note dg-bad' + Q + '>消费面矩阵读数读取失败（已降级）—— '
                + '这只说明本页取不到矩阵读数，**不代表**这些 App 就全面没接上。</div>';
        }
        let html = '<div class=' + Q + 'dg-sub' + Q + '>' + escapeHtml(face.line) + '</div>';
        const faces = Array.isArray(face.faces) ? face.faces : [];
        if (faces.length) {
            html += '<div class=' + Q + 'dg-chips' + Q + '>' + faces.map((f) =>
                this._chip(f.label + ' ' + String(f.count), f.count > 0 ? 'ok' : 'muted')).join('') + '</div>';
        }
        const rows = Array.isArray(face.rows) ? face.rows : [];
        if (!rows.length) {
            html += '<div class=' + Q + 'dg-note' + Q + '>矩阵为空：本版没有可列的 App（无表可判，不等于全部适配）。</div>';
            return html;
        }
        html += '<div class=' + Q + 'dg-table' + Q + '>' + rows.map((r) => {
            const on = Array.isArray(r.faces) ? r.faces : [];
            return '<div class=' + Q + 'dg-trow' + Q + '><code class=' + Q + 'dg-key' + Q + '>' + escapeHtml(r.name) + '</code>'
                + this._chip(r.count + '/' + String(faces.length), r.count > 0 ? 'ok' : 'muted')
                + (on.length ? this._chip(on.join(' · '), 'muted')
                    : this._chip('六面全无（见下台账）', 'warn'))
                + '</div>';
        }).join('') + '</div>';
        const na = Array.isArray(face.na) ? face.na : [];
        if (na.length) {
            html += '<div class=' + Q + 'dg-note' + Q + '><b>「不适用」台账</b>（只有六面全无的 App 才需理由，且与磁盘双向对账）：</div>';
            html += na.map((x) => '<div class=' + Q + 'dg-sub' + Q + '><b>' + escapeHtml(x.name) + '</b>：' + escapeHtml(x.reason) + '</div>').join('');
        }
        html += '<div class=' + Q + 'dg-note' + Q + '>口径纪律：<b>本卡只陈列事实，不做取数</b> —— 六个布尔值的真源复算在判据套件里，'
            + '与本表双向对账（同源自述必然恒绿）。「false」格不逐格写理由：只有「六面全无」才是真需要说明的那一类，'
            + '其余一面命中即说明它确实在被消费。</div>';
        return html;
    }

    resetSilence() {
        try { resetSilenceLedger(typeof window !== 'undefined' ? window : null); } catch (_e) { /* 不抛 */ }
    }

    render(container) {
        if (!container) return;
        this.loadCSS();
        /* [v3.5.1 · F-8] 存档健康面要读 storage（P-4 的两个裁定出口）；
         *   本 App 不自持副本，storage 由宿主注入到构造器（与其它 App 同规格）。 */
        const pkg = collectDiagnose(null, this.app && this.app.storage);
        /* [v3.4.2 · F-5] 沉默降级告警面：先记这一轮（跨轮计数），再算告警。
         *   顺序不能反 —— 反了的话「连续 3 轮」永远差一轮（当轮还没记）。
         *   本卡**只进诊断页、不弹窗**：三类沉默都是上游或宿主那边的事，
         *   弹窗提示用户也做不了什么，只会把「安静地降级」换成「吵闹地降级」。 */
        noteSilenceCycle(typeof window !== 'undefined' ? window : null, pkg);
        const silence = silenceAlerts(typeof window !== 'undefined' ? window : null, pkg);
        const summary = summarizeDiagnose(pkg);
        const bad = /^需注意/.test(summary);
        const h = [];
        h.push('<div class=' + Q + 'dg-root' + Q + '>');
        h.push('  <div class=' + Q + 'dg-head' + Q + '>');
        h.push('    <div class=' + Q + 'dg-title' + Q + '>诊断中心</div>');
        h.push('    <div class=' + Q + 'dg-summary' + (bad ? ' dg-bad' : '') + Q + '>' + escapeHtml(summary) + '</div>');
        h.push('  </div>');
        /* 沉默告警卡放**最前**：有坏消息先说坏消息（本仓 v2.36 桥卡片学到的教训）。
         *   零告警时**不出卡片** —— 不给「一切正常」的绿灯结论（那是另一个判据面的事）。 */
        if (silence.length > 0) {
            h.push('  <section class=' + Q + 'dg-card dg-bad' + Q + '><h3>沉默降级告警</h3>'
                + this._silenceHtml(silence) + '</section>');
        } else if (bad) {
            h.push('  <section class=' + Q + 'dg-card' + Q + '><h3>沉默降级告警</h3>'
                + '<div class=' + Q + 'dg-sub' + Q + '>本轮未观察到三类沉默（快照久未更新 / 注入连续 pending / 投影长期 empty）。</div></section>');
        }
        h.push('  <section class=' + Q + 'dg-card' + Q + '><h3>上游桥</h3>' + this._bridgesHtml(pkg.bridgeReport || {}) + '</section>');
        /* [v3.10.0 · G-4] 当前剧情时刻卡放桥之后、其余读数之前：
         *   「现在是哪一天」是所有其它读数（投影新鲜度 / 账龄 / 承诺期限）的解释前提 ——
         *   它若不一致，后面每一格的相对时间都不可信。 */
        h.push('  <section class=' + Q + 'dg-card' + Q + '><h3>当前剧情时刻（三源对照）</h3>' + this._storyClockHtml(pkg) + '</section>');
        h.push('  <section class=' + Q + 'dg-card' + Q + '><h3>探针自述（sourceState / lastError）</h3>' + this._probeSelfHtml(pkg) + '</section>');
        h.push('  <section class=' + Q + 'dg-card' + Q + '><h3>上游自述面 · 字段三态</h3>' + this._fieldsHtml(pkg) + '</section>');
        h.push('  <section class=' + Q + 'dg-card' + Q + '><h3>投影契约（上游投影面）</h3>' + this._projHtml(pkg) + '</section>');
        h.push('  <section class=' + Q + 'dg-card' + Q + '><h3>投影新鲜度归因</h3>' + this._freshnessHtml(pkg) + '</section>');
        h.push('  <section class=' + Q + 'dg-card' + Q + '><h3>注入读数（本轮实际注入）</h3>' + this._injectionHtml(pkg) + '</section>');
        h.push('  <section class=' + Q + 'dg-card' + Q + '><h3>九账证据面</h3>' + this._evidenceHtml(pkg) + '</section>');
        /* [v3.10.0 · G-3] 知情网络卡：放在剧情/证据两族之后 —— 它回答的是
         *   「为什么某个角色像是知道了不该知道的事」，属于「解读型」读数而非「在场型」。 */
        h.push('  <section class=' + Q + 'dg-card' + Q + '><h3>知情网络（谁不知道某件事）</h3>' + this._knowledgeHtml(pkg) + '</section>');
        h.push('  <section class=' + Q + 'dg-card' + Q + '><h3>上游口径自述（T16/T17）</h3>' + this._notesHtml(pkg) + '</section>');
        /* [v3.19.0 · 计划一「共同配套」第 2 条] 跨仓功能登记卡放在「上游口径自述」之后、
         *   「回滚影响预览」之前：它属**契约型/解读型**读数（「本仓在消费谁产出的哪一面、
         *   现在处于哪一格」），而不是「这一次动作的范围」—— 后者与存档健康同族，
         *   都属「动手前先看清」，登记面答的不是这个问题。 */
        h.push('  <section class=' + Q + 'dg-card' + Q + '><h3>跨仓功能登记（消费了上游哪些面）</h3>' + this._crossRepoHtml(pkg) + '</section>');
        /* [v3.55.0 · 计划 A2] App 消费面矩阵卡放在「跨仓功能登记」之后、
         *   「检查点内容级对照」之前：两者同族（都答「本仓在消费谁产出的哪一面」），
         *   但登记面答的是**向外看**的上游契约，本卡答的是**向内看**的平台级覆盖 —— 先看外部哪些面在，再看自己家的 App 有没有接上。 */
        h.push('  <section class=' + Q + 'dg-card' + Q + '><h3>App 消费面矩阵（哪些 App 接上了哪些平台面）</h3>' + this._appFacesHtml(pkg) + '</section>');
        /* [v4.98.0 · R11-O8 收口] 图标覆盖率面：与上面那张矩阵同族 ——
         *   都是「平台级覆盖读数」，此前只有测试在跑，手机上不可见。
         *   本面尤其需要可见：缺件的症状是**静默**的（只是那张图不是像素风）。 */
        h.push('  <section class=' + Q + 'dg-card' + Q + '><h3>时间双轨（剧情钟 / 墙钟 · 字段级归属 · 批次 1 写点对账）</h3>' + this._timeFaceHtml(pkg) + '</section>');
        h.push('  <section class=' + Q + 'dg-card' + Q + '><h3>像素图标覆盖率（统一像素声明是否成立）</h3>' + this._iconFaceHtml(pkg) + '</section>');
        /* [v4.105.0 · R13-O2] 销毁动作分级卡紧跟图标覆盖率卡：两张卡同族 ——
         *   都是「平台级声明是否成立」的读数（一张问图标齐不齐，一张问删了能不能回来）。
         *   放在这里而不是页面尾部：用户最需要看到它的时候，正是他准备点「清空」之前。 */
        h.push('  <section class=' + Q + 'dg-card' + Q + '><h3>静音叙事桥（勿扰的解释素材自洽吗）</h3>' + this._silenceFaceHtml(pkg) + '</section>');
        h.push('  <section class=' + Q + 'dg-card' + Q + '><h3>销毁动作分级（' + String((pkg && pkg.undoFace && pkg.undoFace.appsTotal) || 0) + ' 件 App 删了能不能回来）</h3>' + this._undoFaceHtml(pkg) + '</section>');
        /* [v3.58.0 · 计划 O4] 会话世代栅栏卡紧跟在消费面矩阵**之后**：两张卡常被混为一谈，
         *   摆在一起才看得出分工 —— 矩阵答「哪些 App **接上了**平台面」（接线在场），
         *   本卡答「这些接线**真的挡下过谁**」（行为发生过）。接线在场不等于行为发生过。 */
        /* [v3.66.0 · X2 第一切片] 跨 App 靶心协议卡紧跟矩阵卡之后：两张卡是同一族的两个问题 ——
         *   矩阵答「哪些 App 接上了平台面」，本卡答「这套投靶心的协议自身自洽吗」。 */
        h.push('  <section class=' + Q + 'dg-card' + Q + '><h3>跨 App 靶心协议（结果能不能落到那一条上）</h3>' + this._openRefHtml(pkg) + '</section>');
         /* [v4.120.0 · R14-O5] 「就地办」幂等台账卡紧跟靶心卡：「点得回去」之后紧接着的问题是
          *   「点多了会不会写出两条」。两张都是协议自洽面，摆在一起才看得出同一族的分工。 */
         h.push('  <section class=' + Q + 'dg-card' + Q + '><h3>就地办幂等台账（双击 / 刷新 / 源句漂 / 撤后重办分得开吗）</h3>' + this._inlineActionHtml(pkg) + '</section>');
        /* [v3.86.0 · 拓展计划 R-X2] 来源链协议卡紧跟在靶心协议卡之后：两张卡问的是同一条链
         *   的两件不同事 —— 靶心卡答「这条结论能不能落到那一条上」（单点），本卡答
         *   「这条从哪来、中途经过谁、上游没了会怎样」（多点与失效传播）。 */
        h.push('  <section class=' + Q + 'dg-card' + Q + '><h3>来源链协议（一条信息从哪来 · 经过谁 · 上游没了会怎样）</h3>' + this._provenanceHtml(pkg) + '</section>');
        h.push('  <section class=' + Q + 'dg-card' + Q + '><h3>会话世代栅栏（哪些旧会话回信被挡下）</h3>' + this._sessionGateHtml(pkg) + '</section>');
        h.push('  <section class=' + Q + 'dg-card' + Q + '><h3>日程提醒协议（四源归一 + 幂等账本）</h3>' + this._scheduleHtml(pkg) + '</section>');
        h.push('  <section class=' + Q + 'dg-card' + Q + '><h3>财务总览协议（七源归一 + 结算草稿 + 幂等账本）</h3>' + this._financeHtml(pkg) + '</section>');
        /* [v3.87.0 · R-X3] 提交向导卡与总览卡**并列**（分工：总览量余额，本卡量「建议→已确认」通不通）。 */
        h.push('  <section class=' + Q + 'dg-card' + Q + '><h3>财务提交向导（四态：已发生 / 待确认 / 模拟报价 / 结算建议）</h3>' + this._financeCommitHtml(pkg) + '</section>');
        /* [v3.88.0 · R-X4] 续玩工作台卡与受控恢复交接卡**并列**（分工：交接卡量这一次的预检，本卡量跳项目这条路）。 */
        h.push('  <section class=' + Q + 'dg-card' + Q + '><h3>跳项目续玩工作台（三态：未选项目 / 清单读不到 / 已选中）</h3>' + this._resumeWorkbenchHtml(pkg) + '</section>');
         h.push('  <section class=' + Q + 'dg-card' + Q + '><h3>声明式工作流（九态：空闲 / 阻塞 / 预览 / 待确认 / 运行中 / 已暂停 / 完成 / 部分完成 / 已回滚）</h3>' + this._workflowHtml(pkg) + '</section>');
        /* [第三期 R3-O3] 群聊节奏卡:跟在工作流卡之后
         *   (两者都是「把读数落成可读面」同族的诊断卡)。 */
        h.push('  <section class=' + Q + 'dg-card' + Q + '><h3>群聊节奏(冷却 / 未接话题 / 关系相关度 / 允许沉默)</h3>' + this._groupPaceHtml(pkg) + '</section>');
        /* [第三期 R3-X5] 人物回忆册卡:跟在群聊节奏卡之后(两者都是「把关系读数落成可读面」同族的诊断卡)。 */
        h.push('  <section class=' + Q + 'dg-card' + Q + '><h3>人物关系回忆册(三份归属 / 上游转折面 / 撤回即不再生成)</h3>' + this._relationAlbumHtml(pkg) + '</section>');
        /* [第三期 R3-O2] 视角卡卡:跟在回忆册卡之后(两者都是「把关系读数落成可读面」同族的诊断卡;
         *   回忆册答「这对人之间发生过什么」,视角卡答「这条事实这个人此刻知不知道」)。 */
        h.push('  <section class=' + Q + 'dg-card' + Q + '><h3>角色可知范围(视角卡:亲历 / 听说 / 误信 / 明确不知 / 未记录)</h3>' + this._perspectiveHtml(pkg) + '</section>');
        /* [v4.89.0 · 第九批缝入] 子系统自检卡紧跟其后（同族：都是「把内部读数落成可看的面」）。 */
        h.push('  <section class=' + Q + 'dg-card' + Q + '><h3>子系统自检（同步面绿不绿 / 跳过几件异步件 / 逐条问题）</h3>' + this._selfCheckHtml(pkg) + '</section>');
        /* [第三期 R3-X3] 约会流程卡:跟在回忆册卡之后(两者都是「把约定读数落成可读面」同族的诊断卡)。 */
        h.push('  <section class=' + Q + 'dg-card' + Q + '><h3>约会与日程的可玩执行流程(五步 / 到场等人证 / 回档即作废)</h3>' + this._datePlayHtml(pkg) + '</section>');
         /* [v3.90.0 · R-X6] 创作工作台卡与声明式工作流卡**并列**（分工：那张量「几步串成一条路」，本卡量「一个素材发到一个 App」）。 */
         h.push('  <section class=' + Q + 'dg-card' + Q + '><h3>创作工作台（五类素材 / 四类发布前检查；发布只委托目标 App 的真源写口）</h3>' + this._creationWorkbenchHtml(pkg) + '</section>');
         /* [v3.91.0 · R-X7] 备份恢复卡与上面两张**并列**（分工：那两张管「一次操作」，本卡管「把整部手机搬走」）。 */
         h.push('  <section class=' + Q + 'dg-card' + Q + '><h3>本地备份与恢复（范围四维 / 分面不互换 / 老包明确迁移或拒 / 重复导入幂等）</h3>' + this._backupHtml(pkg) + '</section>');
         /* [v3.92.0 · R-X8] 能力体检卡与功能卡**并列**（分工：那几张答「某条功能路通不通」，
          *   本卡答「这台机器有没有能力跑那条路」—— 设备级前提）。 */
         h.push('  <section class=' + Q + 'dg-card' + Q + '><h3>宿主与能力健康（四态：可用 / 部分可用 / 不可用 / 未验证 · 接口存在不报成服务可用）</h3>' + this._capHealthHtml(pkg) + '</section>');
         h.push('  <section class=' + Q + 'dg-card' + Q + '><h3>社媒知情边界（可见性判定 + 幂等账本）</h3>' + this._knowledgeBridgeHtml(pkg) + '</section>');
         h.push('  <section class=' + Q + 'dg-card' + Q + '><h3>创作草稿协议（八源素材 + 草稿构建 + 幂等账本）</h3>' + this._creationHtml(pkg) + '</section>');
        h.push('  <section class=' + Q + 'dg-card' + Q + '><h3>受控恢复交接（预检 → 执行 → 回读 · 交接栅栏）</h3>' + this._handoffHtml(pkg) + '</section>');
        h.push('  <section class=' + Q + 'dg-card' + Q + '><h3>多角色生图协议（槽位编辑 + payload 预检 + 幂等回执）</h3>' + this._characterSlotHtml(pkg) + '</section>');
        /* [v3.82.0 · B 清单] 写作面卡与其余协议卡同列（它回答的是「写正文要用到的那几件事
         *  各自的真源在不在」，与多角色生图/创作草稿同属「生成链上的一环」）。 */
        h.push('  <section class=' + Q + 'dg-card' + Q + '><h3>写作面（氛围池 / 关系七级 / 判定与平行线 / 状态字段 / 二级摘要 / 纠错）</h3>' + this._craftHtml(pkg) + '</section>');
        h.push('  <section class=' + Q + 'dg-card' + Q + '><h3>诊断处置（五态：空 / 未知 / 缺席 / 失败 / 部分成功 · 一步到入口）</h3>' + this._disposalHtml(pkg) + '</section>');
        h.push('  <section class=' + Q + 'dg-card' + Q + '><h3>检查点内容级对照（上游只读）</h3>' + this._checkpointHtml(pkg) + '</section>');
        /* [v3.11.0 · F-1 替代轴] 回滚影响预览卡放在「存档健康」之前：
         *   它与存档健康同属「动手前先看清」，但本卡说的是**这一次动作的范围**，
         *   而存档健康说的是**这份存档属于哪个时代** —— 先看范围，再看时代。 */
        h.push('  <section class=' + Q + 'dg-card' + Q + '><h3>回滚影响预览（只算不执行）</h3>' + this._rollbackPreviewHtml(pkg) + '</section>');
        h.push('  <section class=' + Q + 'dg-card' + Q + '><h3>返回栈</h3>' + this._backHtml(pkg) + '</section>');
        /* [v3.13.0 · 计划 #14] 启动耗时卡放在最后：它是**启动期**的读数（其余卡片都是当前态
         *   的读数）—— 摆在前面的卡会让人以为「启动慢」是当前正在发生的事。 */
        h.push('  <section class=' + Q + 'dg-card' + Q + '><h3>启动耗时（谁拖慢了启动）</h3>' + this._bootTimingHtml(pkg) + '</section>');
        h.push('  <section class=' + Q + 'dg-card' + Q + '><h3>首屏预算（超了哪一段）</h3>' + this._bootBudgetHtml(pkg) + '</section>');
        /* [P3-18] 外壳验收表卡：八张脸现算读数（判据在 config/shell-acceptance.js）。 */
        h.push('  <section class=' + Q + 'dg-card' + Q + '><h3>外壳验收表（八张脸 · 可复算）</h3>' + this._shellAcceptanceHtml(pkg) + '</section>');
        /* [P3-17] 电池与性能卡：读数来自 pkg.batteryPerf（本视图不重算，也不补值）。 */
        h.push('  <section class=' + Q + 'dg-card' + Q + '><h3>电池与性能（真读数；读不到会说原因）</h3>' + this._batteryPerfHtml(pkg) + '</section>');
        h.push('  <section class=' + Q + 'dg-card' + Q + '><h3>网络（制式 / 信号 / 热点 · 引擎 hardware-core 直出）</h3>' + this._networkFaceHtml(pkg) + '</section>');
        h.push('  <section class=' + Q + 'dg-card' + Q + '><h3>硬件（电量 / 电源档 / 温度 / 环境光 · 同一内核）</h3>' + this._hardwareFaceHtml(pkg) + '</section>');
        /* [R27-X6] 网络排查向导：断网时下一步做什么（只读清单 + 现象推荐）。紧接网络/硬件读数卡之后，
         *   不插在「网络↔硬件」之间（O5/O7 约定这两张「同一内核」卡紧邻）。 */
        h.push('  <section class=' + Q + 'dg-card' + Q + '><h3>网络排查向导（按现象给分步建议 · 只读）</h3>' + this._networkWizardHtml(pkg) + '</section>');
        /* [R27-X16] 离线模式参照卡：断网时可做什么/不能做什么（只读；读不到联网状态不臆断断网）。 */
        h.push('  <section class=' + Q + 'dg-card' + Q + '><h3>离线模式（断网时可做什么 · 只读参照）</h3>' + this._offlineModeHtml(pkg) + '</section>');
        /* [R26-O6] 迁移矩阵卡：逐格可升/拒载（数据来自 pkg.migration）。 */
        h.push('  <section class=' + Q + 'dg-card' + Q + '><h3>存储迁移矩阵（哪版能升、哪版明确拒载）</h3>' + this._migrationMatrixHtml(pkg) + '</section>');
        /* [R26-O4] 日志闸卡：分级/采样计数来自 pkg.logGate（本视图不重算）。 */
        h.push('  <section class=' + Q + 'dg-card' + Q + '><h3>日志分级与采样（留下多少、丢了什么）</h3>' + this._logGateHtml(pkg) + '</section>');
        h.push('  <section class=' + Q + 'dg-card' + Q + '><h3>崩溃边界（谁挂了、还救不救）</h3>' + this._crashBoundaryHtml(pkg) + '</section>');
        /* [R24-O5 边界] 媒体缓存读数卡：数据来自 pkg.mediaCache（本视图不重算）。 */
        h.push('  <section class=' + Q + 'dg-card' + Q + '><h3>媒体缓存（图片占多少、谁会放）</h3>' + this._mediaCacheHtml(pkg) + '</section>');
        /* [R28-EO14] 状态总线卡与媒体缓存卡并列：那张答「图片占多少」，本卡答「事件怎么排、谁能收、丢了哪段」。 */
        h.push('  <section class=' + Q + 'dg-card' + Q + '><h3>跨应用状态总线（序号 / 重放 / 隔离 / 诊断）</h3>' + this._stateBusHtml(pkg) + '</section>');
        /* [R28-EO17] 无障碍契约卡：主题卡答「颜色够不够」，本卡答「键盘能不能到、热区够不够、读屏叫不叫得出名字」。 */
        h.push('  <section class=' + Q + 'dg-card' + Q + '><h3>无障碍契约（名字 / 键盘 / 44px / 对比 / 窄屏）</h3>' + this._a11yContractHtml(pkg) + '</section>');
        /* [R28-EO16] 主题体系卡：总线卡答「事件怎么排」，本卡答「明暗从哪来、高对比抬没抬、旧档迁了什么」。 */
        h.push('  <section class=' + Q + 'dg-card' + Q + '><h3>主题体系（明暗来源 / 高对比 / 结构迁移）</h3>' + this._themeSystemHtml(pkg) + '</section>');
        /* [R28-EO18] 快捷动作卡：主题卡答「颜色够不够」，本卡答「点了会不会真发生、回执会不会说谎」。 */
        h.push('  <section class=' + Q + 'dg-card' + Q + '><h3>快捷动作（目录 / 串联 / 存盘 / 触发 / 回执 / 编辑）</h3>' + this._quickActionsHtml(pkg) + '</section>');
        h.push('  <section class=' + Q + 'dg-card' + Q + '><h3>错误可读化（用户看到的那句话）</h3>' + this._errorReadableHtml(pkg) + '</section>');
        h.push('  <section class=' + Q + 'dg-card' + Q + '><h3>无障碍三档（字号 / 减弱动效 / 高对比 · 写入与读回对拍）</h3>' + this._a11yTriadHtml(pkg) + '</section>');
        h.push('  <section class=' + Q + 'dg-card' + Q + '><h3>时间格式（12/24 制 · 日期顺序 · 时区 · 8 格逐算）</h3>' + this._timeFormatHtml(pkg) + '</section>');
        h.push('  <section class=' + Q + 'dg-card' + Q + '><h3>通知分级（重要 / 普通 / 静默 · 免打扰时段 · 挡下回执）</h3>' + this._notifyTierHtml(pkg) + '</section>');
         h.push('  <section class=' + Q + 'dg-card' + Q + '><h3>布局档位（三档断点 · 朝向 · 写入与读回对拍）</h3>' + this._layoutHtml(pkg) + '</section>');
         h.push('  <section class=' + Q + 'dg-card' + Q + '><h3>剧情钟联动（会话 / 日记 / 日程 / 锁屏 · 与屏幕读回对拍）</h3>' + this._storyFanoutHtml(pkg) + '</section>');
        h.push('  <section class=' + Q + 'dg-card' + Q + '><h3>源键规则</h3>' + this._sourceKeysHtml(pkg) + '</section>');
        h.push('  <section class=' + Q + 'dg-card' + Q + '><h3>存档健康</h3>' + this._storageHtml(pkg) + '</section>');
        h.push('  <section class=' + Q + 'dg-card' + Q + '><h3>导出脱敏</h3>' + this._secretHtml(pkg) + '</section>');
        h.push('</div>');
        container.innerHTML = h.join('');
    }
}

export default DiagnoseView;
