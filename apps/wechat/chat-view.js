import { phoneNotice, phoneConfirm, phonePrompt } from '../../config/phone-feedback.js';
import { confirmEditOwner } from '../../config/edit-buffer-confirm.js';
import { bindEditBuffer } from '../../config/edit-buffer-binding.js';
import { CSM_KEY, CSM_QUARANTINE_SUFFIX, csmParse, csmRemember, csmRestoreOf, csmVerdict } from '../../config/chat-scroll-memory.js';
/* ========================================================
 *  RubyPhone — SillyTavern 虚拟智能手机 UI
 *  作者 (Author): LonSha
 *
 * 本仓为独立实现（Zero-Database Architecture），不含任何第三方未授权代码。
 * 对外显示名统一为 RubyPhone。
 *
 * 版权 (c) 2026 LonSha。采 MIT 许可。
 * ======================================================== */
import { ImageCropper } from '../settings/image-cropper.js';
import { PHONE_EVENTS, makePhoneEvent } from '../../config/phone-events.js';
import { numOrNull } from '../../config/num-gate.js';
import { storyNowWallFallback } from '../../config/time-source.js';
import { captionOf } from '../../config/time-caption.js';
/* [v4.16.0 · R4-O4] 尾部窗口:长聊天只渲染最近 N 条,而不重铺整段记录。
 *   为什么用**尾部**而不是 `windowOf`:后者从头部切(服务瀑布流),
 *   而聊天用户看的是最近 N 条 —— 两种切片方向相反。 */
import { tailWindowOf } from '../../config/list-window.js';
/* [R21-O1] 真·窗口化消息流：与上面的 `tailWindowOf` 分层共存 ——
 *   `tailWindowOf` 管「取多少条数据交给渲染」，本模块管「物化多少条节点进 DOM」。
 *   两个上界各管一层，不合并成一个常量。 */
import { computeWindowedRange, windowItems, normalizeStreamMode, WINDOWED_STREAM_KEY, WINDOWED_STREAM_MODE, WINDOWED_STREAM_LIMIT, WINDOWED_STREAM_ROW_HEIGHT } from './chat-view-windowed-stream.js';
/* [R28-BO18] 长列表位置账：纯算在 longlist-face.js、DOM 取数在 chat-longlist-anchor.js，
 *   本文件只留调用点（视图不重写判据，行数也不因此上涨：R27-O16 只降不涨）。 */
import { longlistSelfCheck } from './longlist-face.js';
import { captureAnchor, settleScroll, restoreWindowed, readingsOf } from './chat-longlist-anchor.js';
/* [v4.157.0 · R22-O1/X7/X8/O5] 四座新桥（纯函数，各自唯一实现）：
 *   `virtualWindow`   —— 物化上界（R22-O1，与上面的 `computeWindowedRange` 同族，只管上界）
 *   `bubbleTheme`     —— 气泡主题投影（R22-X7）；**R22-O1 起由 ./chat-render-core.js 直接 import**，
 *                       本文件不再持一份（避免两处各引一个版本后缀）
 *   `clipboardState`  —— 跨 App 剪贴板门控（R22-X8）
 *   `classifyClockSite` —— 裸时钟分流（R22-O5）
 *   本层只消费它们的判决与形状，不自己再算一份。 */
import { virtualWindow } from '../../config/chat-virtual-window.js?v=4.157.0&r=20261116-r22';
import { clipboardState, clipboardNote } from '../../config/cross-app-clipboard.js?v=4.157.0&r=20261116-r22';
import { classifyClockSite } from '../../config/story-clock-classify.js?v=4.157.0&r=20261116-r22';
/* [R22-O9] 未读角标单口径：合计与封顶只走 config/unread-badge.js 的 badgeOf，
 *   App 层不再自己 reduce（本文件原有一处自算，已按 R22-O9 收口）。 */
import { badgeOf } from '../../config/unread-badge.js?v=4.157.0&r=20261116-r22';

/* [v3.58.0 · 计划 O4] 会话世代栅栏：微信生图是本仓最长的在飞请求之一
 *   （先等英文 TAG 一轮 AI、再等图片 provider、再等上传落盘）。
 *   它写的是 `wechat_messages_*`（按会话隔离的键），旧回信落回来会把图片挂到
 *   新会话的同名消息上 —— 而它自带的 `imageGenerationRuntimeId` 只在**页级**上成立
 *   （同一次页面生命周期内才算同批），换会话后仍然相等，拦不住这一族。 */
import { captureSessionToken, guardSessionWrite } from '../../config/session-gate.js';
import { captureWechatChatSnapshot } from './chat-snapshot.js';
import { applyPhoneTagFilter } from '../../config/tag-filter.js';
import { readPhoneContextLimit } from '../../config/context-settings.js';
import { collectMissingAppInjections } from '../app-injection.js';
/* [v3.18.0 · R-O4] 四条内容生成路径里的「最近正文」循环收敛到同一份实现
 *   （本文件原本藏着全仓最复杂的那个变体：判页系统噪声 + 微信标签剥离），
 *   一致性块（当前剧情时刻 + 知情边界 + 转述链）也由同一面提供。 */
import { collectRecentChat, contextFaces, consistencyBlock } from '../../config/context-compose.js';
import { CatboxData } from '../games/catbox/catbox-data.js';
import { parseWangxiangTaskTags, tokenizeWangxiangTaskTags } from '../wangxiang/wangxiang-task-parser.js';
import { parseWechatVoiceContent } from './voice-text.js';
/* [v4.109.0 · R13-O6] 空态四态（统一属性常量）。本件空态最多（27 处），本版只分形用户真正会停下来的两处：
 *   自定义表情为空（真的没有）／共同往事读不出来（≠ 没有可共享的旧事）。 */
import { FACE_ATTR } from '../../config/empty-face.js';
/* [v4.88.0 · 第七批缝入] 逐句去重（ackem/sentenceDedup）+ 语音回声剥离（SullyOS/voiceTextDedup）。
 *   两件都作用在**同一处**：一批回复上屏之前。去重治「一轮里同一句话说两遍」，
 *   剥回声治「语音条已经说过，正文又用散句复述一遍」。 */
import { shouldEmitSentence, recordShownSentence, createDedupState } from '../../config/turn-claim-dedup.js';
/* [v4.88.0 · 第七批缝入] 话题沉醉守卫（ackem/originEscalationGuard）。
 *   治的是「同一个话题连着聊五六轮，角色越钻越细、把用户忘了」。 */
import { advanceSaturation, saturationInjection, defaultSaturationState, normalizeSaturationState, saturationLine } from '../../config/topic-saturation-guard.js';
/* [v4.88.0 · 第七批缝入] 重绘代次栅栏（SullyOS/amsgCloudOwnerGeneration）。
 *   abort 只能掐传输层；已经 resolve 的回调仍会回来写。代次是**写入侧**的最后一道：
 *   起跑时钉住代次，提交前比对，变过即弃。 */
import { invalidateOwner, captureWriteCheck, epochLine } from '../../config/redraw-generation.js';
/* [v4.88.0 · 第七批缝入] 完成断言门（ackem/outputGuard）。
 *   治「角色说『我已经把日程改好了』但这一轮什么也没做」—— 空口断言比不说更坏：
 *   用户会去找那条根本不存在的日程。 */
import { guardCompletion, gateSummaryLine } from '../../config/completion-claim-gate.js';
/* [v4.88.0 · 第七批缝入] 通话快照轮换保留（SullyOS/callSnapshotRetention）。
 *   视频通话的每一帧都是 base64，全程留着会把会话撑爆；而整条删掉又会让
 *   「那天到底看到了什么」变成一片空白。只清引用 + 补占位，是这个折中的落点。 */
import { applySnapshotRetention, retentionLine, DEFAULT_RETAINED_ROUNDS } from '../../config/snapshot-retention.js';
/* [v4.88.0 · 第七批缝入] 完成断言门（ackem/outputGuard）。
 *   治「角色说『我已经把日程改好了』但这一轮什么也没做」—— 空口断言比不说更坏：
 *   用户会去找那条根本不存在的日程。 */
import { stripVoiceEcho } from '../../config/echo-prose-strip.js';
import { GIFTS, GIFT_CATEGORIES, getGiftById, getGiftImageUrl, listGiftsByCategory } from './gift-catalog.js';
import { detectImageMime, normalizeImageDataUrlMime, resolveImageMime } from '../../config/image-mime.js';
/* [R22-O1] 表情面板与气泡内联表情已随渲染内核搬到 ./chat-render-core.js，
 *   本文件只留仍然在用的 token 替换口（4 处调用）。 */
import { replacePhoneInlineEmojiTokens } from '../../config/phone-emoji.js';
import { chatRenderCore } from './chat-render-core.js?v=4.157.0&r=20261116-r22';
import { chatCallCore } from './chat-call-core.js?v=4.157.0&r=20261116-r22';
import { chatTextCore } from './chat-text-core.js?v=4.157.0&r=20261118-r25';
import { chatMediaCore } from './chat-media-core.js';
import { chatPanelCore } from './chat-panel-core.js';
import { bindVoiceInputButton, bindQuickReplyButtons } from './chat-input-bind.js?v=4.158.0&r=20261117-r23';
import { getMemory as getContactMemory, updateMemory as updateContactMemory } from '../../config/phone-chat-memory.js';
// [v3.14.0 · 计划 #65] 实例级资源域：通话计时器（视频/语音）不再靠「挂断按钮那一处 clearInterval」
import { childRuntime } from '../../config/runtime-lifecycle.js';
/* [v3.74.0 · 计划 R-O4 第 4 条] 渲染层不得顺手写数据：这一格此前直接
 *   `storage.set(...)` 且不看返回值 —— 真机上 set 是 async，读数永远「成功」，
 *   于是通道缓存写失败也被当成写下去了（下次用同一张图再挂一次远端请求）。 */
import { writeReceipt } from '../../config/write-receipt.js';
/* [v4.44.0 · R5-O2] 群投票交接的状态常量。**本侧不自持状态串** ——
 *   回执全文（`read.line` / `read.ok` / `read.state`）由宿主（`index.js`）经契约件给出，
 *   本侧只挑一个图标。修前首版这里写的是裸字面量 `'received'`：
 *   那让「状态」有了第二份出处（契约件一份、本文件一份），
 *   而本仓对同族缺陷的判定很明确 —— 同名不同物比改名更该防。 */
import { GV_HANDOFF_STATES } from '../../config/group-vote-handoff.js';

const LOBBY_LINK_CHARACTER_IDS_KEY = 'phone-lobby-link-character-ids';
const LOBBY_LINK_GROUP_IDS_KEY = 'phone-lobby-link-group-ids';
const WECHAT_STICKER_ALAPI_CACHE_KEY = 'phone_wechat_alapi_sticker_cache_v1';
const WECHAT_STICKER_ALAPI_CACHE_MAX = 240;
const WECHAT_STICKER_ALAPI_CACHE_TTL = 90 * 24 * 60 * 60 * 1000;
// 聊天界面视图
/* [v4.16.0 · R4-O4] 同时渲染的消息上限(满足计划原文验收的「同时渲染不超过 300 条消息」)。
 *   值取 **200** 而不是 300:`normalizePageSize` 的硬上限就是 200(它防的正是「一次铺太多」),
 *   写 300 会与**实际发生的事**不符 —— 声明与真码脱节是本仓治过多次的那一类。
 *   为什么写成模块常量而不是散在调用处:改上限只该改一处(本仓「同一口径只许一份实现」)。 */
const CHAT_WINDOW_SIZE = 200;
export class ChatView {
    constructor(wechatApp) {
        this.app = wechatApp;
        this.inputText = '';
        /* [v4.44.0 · R5-O2] 群投票转交的**回执位**：宿主（index.js）在
         *   `phone:groupVoteConfirm` 的监听器里**同步**把它写进来，`confirmGroupVote`
         *   随后念的就是这份真实结果 —— 修前那句「已转交」在没有任何接收者时也照样念。
         *   ★ 只留内存：回执是「刚刚那一次派发的答复」，跨会话留着只会读到陈的。 */
        this._groupVoteHandoffReceipt = null;
        this.showEmoji = false;
        this.showMore = false;
        this.showQuickReplies = false;
        this.activeQuickReplyKey = '';
        this.quickReplyTimeText = '';
        this._quickTimeScrollTimers = new Map();
        this._suppressEmptySendUntil = 0;
        this.showToolbar = false; // 工具栏默认折叠
        this.emojiTab = 'default';
        this.isSending = false;  // 🔥 发送状态
        this._activeSendingChatId = null;
        this._isFlushingPending = false;
        this.abortController = null;  // 🔥 用于中断请求
        this.batchTimer = null;  // 🔥 智能连发倒计时
        this.pendingChatIds = new Set(); // 🔥 记录等待统一发送的会话队列
        this.activeQuote = null;  // 🔥 当前激活的引用消息
        this.audioPlayer = new Audio();
        this.currentPlayingMsgId = null;
        this.currentPlayingCallMsgId = null;
        this.currentTtsRound = null;
        this._suppressWeiboCardClickUntil = 0;
        this._suppressWangxiangCardClickUntil = 0;
        this._suppressPokerCardClickUntil = 0;
        this._suppressWerewolfCardClickUntil = 0;
        this._suppressUndercoverCardClickUntil = 0;
        this._inlineStickerHydrateTimer = null;
        this._missingBoundVoiceWarned = new Set();
        this._aiReplyTimeCursor = null;
        this._aiReplyRequestStartedAt = 0;
        this._isMessageInlineEditing = false;
        this._wechatTtsCache = new Map();
        this._wechatTtsCacheOrder = [];
        this._wechatTtsCacheLimit = 24;
        this._imagePromptGenerationLocks = new Set();
        /* [R14-O7] 每个会话各自已加载的尾部窗口深度（`chatId → 条数`）。
         *   修前这是一个标量 `_loadedWindow`，切会话会串味（探针 _dbg_o7d 实测）。 */
        this._windowByChat = new Map();
        /* [R25-O2] 会话滚动位置记忆：修前 `_lastScrollTop` 只有读、**全仓零写**，
         *   所以那个万条探针永远读到 0，位置也从来没被记住；重开一律贴底。
         *   草稿那一半在 config/edit-buffer-binding.js（key = chat:<id>），本处只补位置。 */
        this._scrollMemory = null;
        this._scrollMemoryLoaded = false;
        this._scrollMemoryFace = 'unknown';
        this._scrollMemoryWhy = '';
        this._loadedWindow = undefined;
        /* [v4.00.0 · R3-O7] 在飞生图的中止控制面：任务键 → AbortController。
         *   传输层（NAI 队列等待 / ComfyUI 历史轮询 / fetch）早已接 signal，
         *   只差把用户侧的取消接到同一个 signal 上。 */
        this._imageAbortControllers = new Map();
        this.customEmojiSelectionMode = false;
        this.customEmojiManageMenuOpen = false;
        this.selectedCustomEmojiIds = new Set();
        this.messageSelectionMode = false;
        this.selectedMessageIds = new Set();
        this.messageSelectionChatId = null;
        this._lobbyPersonaProfileCache = new Map();
        this._lobbyPersonaCacheTTL = 10 * 60 * 1000;
        this._lobbyPersonaEmptyCacheTTL = 45 * 1000;
        this._lobbyPersonaCacheMax = 128;
        // [v3.14.0 · 计划 #65] 通话资源域：域对象**只在构造期建一次**。
        //   为什么不能在各用法里 childRuntime('wechat-chat-view')：内核每次调用都新建一个域，
        //   同名的活域会进 childRuntimeDuplicates —— 域表逐年膨胀而「看着像正常」。
        this._rt = childRuntime('wechat-chat-view');
    }

    _readNonNegativeLimit(key, defaultValue = 0, maxValue = 9999) {
        const storage = window.VirtualPhone?.storage || this.app?.storage;
        const raw = storage?.get?.(key);
        if (raw === undefined || raw === null || raw === '') return defaultValue;
        const parsed = Number.parseInt(raw, 10);
        if (!Number.isFinite(parsed)) return defaultValue;
        return Math.max(0, Math.min(maxValue, parsed));
    }

    _resolveCallRecordStartTime(message = {}) {
        const stored = String(message.callStartTime || '').trim();
        if (/^\d{1,2}:\d{2}$/.test(stored)) return stored;

        const endMatch = String(message.time || '').trim().match(/^(\d{1,2}):(\d{2})$/);
        const durationMatch = String(message.duration || '').match(/(?:(\d+)\s*分)?\s*(?:(\d+)\s*秒)?/);
        if (!endMatch || !durationMatch || (!durationMatch[1] && !durationMatch[2])) return '';

        const durationSeconds = (Number(durationMatch[1]) || 0) * 60 + (Number(durationMatch[2]) || 0);
        const elapsedMinutes = Math.max(1, Math.ceil(durationSeconds / 60));
        const endMinutes = (Number(endMatch[1]) * 60) + Number(endMatch[2]);
        const startMinutes = (endMinutes - elapsedMinutes + 24 * 60) % (24 * 60);
        return `${String(Math.floor(startMinutes / 60)).padStart(2, '0')}:${String(startMinutes % 60).padStart(2, '0')}`;
    }

    _formatCallRecordForPrompt(message = {}, userName = '用户', endTimePrefix = '') {
        const callTypeName = message.callType === 'video' ? '视频通话' : '语音通话';
        if (message.status !== 'answered') {
            const statusText = (message.status === 'rejected' || message.status === 'declined')
                ? '对方已拒绝'
                : message.status === 'cancelled'
                    ? '已取消'
                    : '未接听';
            return `${endTimePrefix}[${callTypeName} - ${statusText}]\n`;
        }

        const callStartTime = this._resolveCallRecordStartTime(message);
        const lines = [`${callStartTime ? `[${callStartTime}] ` : ''}[${callTypeName}聊天记录]`];
        if (Array.isArray(message.transcript)) {
            message.transcript.forEach((entry) => {
                const speaker = entry?.from === 'me' ? userName : String(entry?.from || '对方');
                const content = String(entry?.text || '').trim();
                if (content) lines.push(`${speaker}: ${content}`);
            });
        }
        const durationText = message.duration ? `，时长 ${message.duration}` : '';
        lines.push(`${endTimePrefix}[${callTypeName}聊天结束${durationText}]`);
        return `${lines.join('\n')}\n`;
    }

    _stripWechatTagsFromTavernContext(text = '') {
        let out = String(text || '');
        if (!out) return out;

        // 线上微信请求会单独注入结构化的小手机聊天记录；这里剥掉酒馆正文里的原始
        // <wechat> 标签，避免同一条手机消息从正文标签和手机存档各进入一次上下文。
        const tagBoundary = '(?:<|&lt;)\\s*wechat\\b(?:(?!>|&gt;)[\\s\\S])*?(?:>|&gt;)';
        const closeBoundary = '(?:<|&lt;)\\s*\\/\\s*wechat\\s*(?:>|&gt;)';
        out = out.replace(new RegExp(`${tagBoundary}[\\s\\S]*?${closeBoundary}`, 'gi'), '');

        return out.replace(/\n{3,}/g, '\n\n').trim();
    }

    _formatRealDateTime(timestamp = Date.now()) {
        const dateObj = new Date(Number(timestamp || Date.now()));
        const pad = (value) => String(value).padStart(2, '0');
        return {
            date: `${dateObj.getFullYear()}年${pad(dateObj.getMonth() + 1)}月${pad(dateObj.getDate())}日`,
            time: `${pad(dateObj.getHours())}:${pad(dateObj.getMinutes())}`,
            timestamp: dateObj.getTime()
        };
    }

    _safeGetContext() {
        try {
            return (typeof SillyTavern !== 'undefined' && SillyTavern.getContext)
                ? SillyTavern.getContext()
                : null;
        } catch (e) {
            return null;
        }
    }

    _getCurrentTavernChatId() {
        try {
            const context = this._safeGetContext();
            return String(context?.chatMetadata?.file_name || context?.chatId || 'default_chat');
        } catch (e) {
            return 'default_chat';
        }
    }

    _isLobbyMode(context = null) {
        const ctx = context || this._safeGetContext();
        const charName = String(ctx?.name2 || '').trim();
        if (/^SillyTavern System$/i.test(charName)) return true;
        const chatId = String(ctx?.chatMetadata?.file_name || ctx?.chatId || '').trim();
        if (chatId) return false;
        if (charName) return false;
        return true;
    }

    _parseIdList(raw) {
        if (!raw) return { hasStored: false, list: [] };
        try {
            const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
            if (!Array.isArray(parsed)) return { hasStored: true, list: [] };
            return {
                hasStored: true,
                list: parsed.map(item => String(item || '').trim()).filter(Boolean)
            };
        } catch (e) {
            return { hasStored: true, list: [] };
        }
    }

    _normalizeLobbyId(prefix, value, fallbackIndex = 0) {
        const raw = String(value || '').trim();
        if (raw) return `${prefix}:${raw}`;
        return `${prefix}:idx_${fallbackIndex}`;
    }

    _collectLobbyEntries(candidates = []) {
        const result = [];
        const push = (value) => {
            if (value === null || value === undefined) return;
            if (Array.isArray(value)) {
                value.forEach(item => push(item));
                return;
            }
            result.push(value);
        };

        candidates.forEach((candidate) => {
            if (!candidate) return;
            if (Array.isArray(candidate)) {
                push(candidate);
                return;
            }
            if (typeof candidate !== 'object') return;

            ['groups', 'groupList', 'list', 'items', 'data', 'character_groups', 'characterGroups', 'charGroups', 'characters'].forEach((key) => {
                if (candidate[key] !== undefined) push(candidate[key]);
            });

            Object.values(candidate).forEach((value) => {
                if (Array.isArray(value)) push(value);
            });
        });

        return result;
    }

    _normalizeLookupName(value = '') {
        return String(value || '')
            .trim()
            .replace(/\s+/g, '')
            .replace(/[（(][^（）()]*[）)]/g, '')
            .toLowerCase();
    }

    _isCurrentWechatUserName(name = '') {
        const rawName = String(name || '').trim();
        const key = this._normalizeLookupName(rawName);
        if (!key) return false;
        if (['me', '我', '用户', '玩家', 'user', '{{user}}'].includes(key)) return true;

        const aliases = [];
        const pushAlias = (value) => {
            const alias = String(value || '').trim();
            if (alias) aliases.push(alias);
        };

        try {
            pushAlias(this.app.wechatData?.getUserInfo?.()?.name);
        } catch (e) { }

        try {
            pushAlias(this._safeGetContext?.()?.name1);
        } catch (e) { }

        return aliases.some(alias => this._normalizeLookupName(alias) === key);
    }

    _isOfflineUserReplyCleanEnabled() {
        const raw = window.VirtualPhone?.storage?.get?.('phone-wechat-offline-clean-user-reply-enabled');
        return raw !== false && raw !== 'false';
    }

    _normalizeGeneratedUserReply(message = null, contextLabel = '微信') {
        if (!message || !this._isCurrentWechatUserName(message.sender)) return message;
        if (this._isOfflineUserReplyCleanEnabled()) {
            console.warn('⚠️ [微信] 已按用户发言清洗开关丢弃AI生成的用户发言:', {
                context: contextLabel,
                sender: message.sender,
                content: message.content || message.specialMessage?.content || ''
            });
            return null;
        }
        return { ...message, sender: 'me' };
    }

    _getContactForChat(chat = null) {
        if (!chat) return null;
        const contactId = String(chat.contactId || '').trim();
        const chatName = String(chat.name || '').trim();
        return (contactId ? this.app.wechatData?.getContact?.(contactId) : null)
            || this.app.wechatData?.findContactByNameLoose?.(chatName, { includeChats: false })
            || (this.app.wechatData?.getContacts?.() || [])
                .find(item => this._normalizeLookupName(item?.name) === this._normalizeLookupName(chatName))
            || null;
    }

    _isBlockedSingleChat(chat = null) {
        if (!chat || chat.type === 'group') return false;
        return !!this._getContactForChat(chat)?.blocked;
    }

    _getContactByDisplayName(name = '') {
        const safeName = String(name || '').trim();
        if (!safeName) return null;
        return this.app.wechatData?.findContactByNameLoose?.(safeName, { includeChats: false })
            || (this.app.wechatData?.getContacts?.() || [])
                .find(item => this._normalizeLookupName(item?.name) === this._normalizeLookupName(safeName))
            || null;
    }

    _formatWechatContactNameForPrompt(name = '') {
        const safeName = String(name || '').trim();
        if (!safeName) return '';
        const contact = this._getContactByDisplayName(safeName);
        return contact?.blocked ? `${safeName}（已拉黑）` : safeName;
    }

    _formatWechatContactListForPrompt(contacts = []) {
        const names = (Array.isArray(contacts) ? contacts : [])
            .map(contact => {
                const name = String(contact?.name || '').trim();
                return name ? (contact?.blocked ? `${name}（已拉黑）` : name) : '';
            })
            .filter(Boolean);
        return names.length > 0 ? names.join('、') : '暂无好友';
    }

    _formatGroupMembersForPrompt(members = []) {
        return (Array.isArray(members) ? members : [])
            .map(name => this._formatWechatContactNameForPrompt(name))
            .filter(Boolean);
    }

    _notifyBlockedChatSend(chat = null) {
        const name = String(chat?.name || '该好友').trim() || '该好友';
        this.app.phoneShell?.showNotification('无法发送', `${name}已被拉黑，请先移除黑名单`, '⚠️');
    }

    _extractPersonaUsers(context = null) {
        const ctx = context || this._safeGetContext();
        const users = [];
        const seen = new Set();
        const isLikelyValidPersonaName = (value) => {
            const text = String(value || '').trim();
            if (!text) return false;
            const lower = text.toLowerCase();
            if (text === '无') return false;
            if (lower === 'user avatar' || lower === 'avatar' || lower === 'default') return false;
            if (/\.png$|\.jpe?g$|\.webp$|\.gif$/i.test(text)) return false;
            if (/^\d{10,}[-_a-z0-9.]*$/i.test(text)) return false;
            if (text.length > 40) return false;
            if (/当前聊天|当前角色|绑定|映射|设定描述|persona|avatar/i.test(text)) return false;
            return true;
        };
        const append = (nameRaw, idRaw = '') => {
            const name = String(nameRaw || '').trim();
            if (!isLikelyValidPersonaName(name)) return;
            const key = String(idRaw || name).trim().toLowerCase();
            if (!key || seen.has(key)) return;
            seen.add(key);
            users.push({ id: key, name });
        };

        const candidates = [
            window?.power_user?.personas,
            ctx?.power_user?.personas
        ];

        candidates.forEach((personaStore) => {
            if (!personaStore) return;
            if (Array.isArray(personaStore)) {
                personaStore.forEach((item, index) => {
                    if (typeof item === 'string') {
                        append(item, `arr_${index}_${item}`);
                        return;
                    }
                    append(item?.name || item?.personaName || item?.user || item?.displayName, item?.avatar || item?.id || index);
                });
                return;
            }
            if (typeof personaStore === 'object') {
                Object.entries(personaStore).forEach(([avatar, value]) => {
                    if (typeof value === 'string') {
                        append(value, avatar);
                        return;
                    }
                    append(value?.name || value?.personaName || value?.displayName || value?.user, avatar);
                });
            }
        });

        const avatarContainers = document.querySelectorAll('#user_avatar_block .avatar-container, #user_avatar_block .avatar-container.interactable');
        avatarContainers.forEach((node, index) => {
            const text = String(
                node.querySelector?.('.ch_name')?.textContent
                || node.querySelector?.('.avatar_name')?.textContent
                || node.querySelector?.('.name')?.textContent
                || node.querySelector?.('.avatar_label')?.textContent
                || ''
            ).trim();
            const avatarId = String(node.getAttribute?.('data-avatar-id') || '').trim();
            append(text, avatarId || `dom_${index}_${text}`);
        });

        return users;
    }

    _extractLobbyCharacters(context = null) {
        const ctx = context || this._safeGetContext();
        const source = this._collectLobbyEntries([
            window?.characters,
            ctx?.characters,
            window?.character_list,
            ctx?.character_list
        ]);
        if (!Array.isArray(source) || source.length === 0) return [];
        const list = [];
        const seen = new Set();
        source.forEach((char, index) => {
            if (!char) return;
            const name = String(char.name || char.data?.name || '').trim();
            if (!name) return;
            const id = this._normalizeLobbyId(
                'char',
                char.avatar || char.id || char.character_id || char.data?.name || name,
                index
            );
            if (seen.has(id)) return;
            seen.add(id);
            const data = (char && typeof char.data === 'object') ? char.data : {};
            list.push({
                id,
                name,
                personality: String(char.personality || data.personality || '').trim(),
                description: String(char.description || data.description || data.context || '').trim(),
                scenario: String(char.scenario || data.scenario || '').trim(),
                systemPrompt: String(char.system_prompt || data.system_prompt || '').trim()
            });
        });
        return list;
    }

    _extractLobbyGroups(context = null) {
        const ctx = context || this._safeGetContext();
        const source = this._collectLobbyEntries([
            window?.groups,
            window?.character_groups,
            window?.charGroups,
            window?.characterGroups,
            ctx?.groups,
            ctx?.character_groups,
            ctx?.characterGroups,
            window?.groupCandidates,
            ctx?.groupCandidates
        ]);
        const list = [];
        const seen = new Set();
        if (Array.isArray(source) && source.length > 0) {
            source.forEach((group, index) => {
                const isString = typeof group === 'string';
                const name = String(isString ? group : (group?.name || group?.title || group?.id || '')).trim();
                if (!name) return;
                const rawMembers = Array.isArray(group?.members)
                    ? group.members
                    : (Array.isArray(group?.characters) ? group.characters : []);
                const members = rawMembers
                    .map(member => String(member?.name || member?.avatar || member || '').trim())
                    .filter(Boolean);
                const id = this._normalizeLobbyId('group', group?.id || group?.name || name, index);
                if (seen.has(id)) return;
                seen.add(id);
                list.push({ id, name, members });
            });
        }

        const personaUsers = this._extractPersonaUsers(ctx);
        personaUsers.forEach((user, index) => {
            const id = this._normalizeLobbyId('group_persona', user.id || user.name, index);
            if (seen.has(id)) return;
            seen.add(id);
            list.push({ id, name: user.name, members: [user.name] });
        });
        return list;
    }

    _buildLobbySelection(context = null) {
        const ctx = context || this._safeGetContext();
        const isLobby = this._isLobbyMode(ctx);
        if (!isLobby) return { isLobby: false, characters: [], groups: [] };

        const storage = window.VirtualPhone?.storage;
        const allCharacters = this._extractLobbyCharacters(ctx);
        const allGroups = this._extractLobbyGroups(ctx);
        const characterIds = this._parseIdList(storage?.get(LOBBY_LINK_CHARACTER_IDS_KEY));
        const groupIds = this._parseIdList(storage?.get(LOBBY_LINK_GROUP_IDS_KEY));
        const characterSet = new Set(
            characterIds.hasStored ? characterIds.list : allCharacters.map(item => item.id)
        );
        const groupSet = new Set(
            groupIds.hasStored ? groupIds.list : allGroups.map(item => item.id)
        );
        const selectedGroups = allGroups.filter(item => groupSet.has(item.id));
        const byId = new Map(allCharacters.map(item => [String(item.id), item]));
        const byName = new Map(allCharacters.map(item => [this._normalizeLookupName(item.name), item]));
        const selectedCharacterMap = new Map();
        allCharacters.forEach((item) => {
            if (characterSet.has(item.id)) selectedCharacterMap.set(item.id, item);
        });
        selectedGroups.forEach((group) => {
            const members = Array.isArray(group.members) ? group.members : [];
            members.forEach((member) => {
                const raw = String(member || '').trim();
                if (!raw) return;
                const memberIdKey = raw.startsWith('char:') ? raw : `char:${raw}`;
                const matchedById = byId.get(memberIdKey);
                if (matchedById) {
                    selectedCharacterMap.set(matchedById.id, matchedById);
                    return;
                }
                const matchedByName = byName.get(this._normalizeLookupName(raw));
                if (matchedByName) {
                    selectedCharacterMap.set(matchedByName.id, matchedByName);
                }
            });
        });
        return {
            isLobby: true,
            characters: Array.from(selectedCharacterMap.values()),
            groups: selectedGroups
        };
    }

    _resolveLobbySelectedUsers(lobbySelection = null) {
        const selection = lobbySelection || this._buildLobbySelection(this._safeGetContext());
        if (!selection?.isLobby) return [];
        return (selection.groups || [])
            .filter(item => String(item?.id || '').startsWith('group_persona:'))
            .map(item => {
                const members = Array.isArray(item?.members) ? item.members : [];
                return String(members[0] || item?.name || '').trim();
            })
            .filter(Boolean);
    }

    _setLobbyPersonaCache(name = '', description = '') {
        const key = this._normalizeLookupName(name);
        if (!key || !this._lobbyPersonaProfileCache) return;
        this._lobbyPersonaProfileCache.set(key, {
            description: String(description || '').trim(),
            ts: Date.now()
        });
        if (this._lobbyPersonaProfileCache.size > this._lobbyPersonaCacheMax) {
            const oldestKey = this._lobbyPersonaProfileCache.keys().next().value;
            if (oldestKey) this._lobbyPersonaProfileCache.delete(oldestKey);
        }
    }

    _getLobbyPersonaCache(name = '') {
        const key = this._normalizeLookupName(name);
        if (!key || !this._lobbyPersonaProfileCache) return { hit: false, description: '' };
        const entry = this._lobbyPersonaProfileCache.get(key);
        if (!entry) return { hit: false, description: '' };
        const description = String(entry.description || '').trim();
        const ttl = description ? this._lobbyPersonaCacheTTL : this._lobbyPersonaEmptyCacheTTL;
        if ((Date.now() - Number(entry.ts || 0)) > ttl) {
            this._lobbyPersonaProfileCache.delete(key);
            return { hit: false, description: '' };
        }
        return { hit: true, description };
    }

    _extractPersonaProfiles(context = null) {
        const ctx = context || this._safeGetContext();
        const profiles = [];
        const seen = new Set();
        const normalizeKey = (value = '') => this._normalizeLookupName(String(value || ''));
        const pushProfile = (nameRaw, idRaw = '', descriptionRaw = '') => {
            const name = String(nameRaw || '').trim();
            if (!name) return;
            const key = normalizeKey(name);
            if (!key) return;
            const description = String(descriptionRaw || '').trim();
            if (seen.has(key)) {
                if (!description) return;
                const existed = profiles.find(item => item.key === key);
                if (existed && !existed.description) existed.description = description;
                return;
            }
            seen.add(key);
            profiles.push({
                key,
                id: String(idRaw || name).trim().toLowerCase(),
                name,
                description
            });
        };

        const avatarNameMap = new Map();
        document.querySelectorAll('#user_avatar_block .avatar-container, #user_avatar_block .avatar-container.interactable').forEach((node, index) => {
            const name = String(
                node.querySelector?.('.ch_name')?.textContent
                || node.querySelector?.('.avatar_name')?.textContent
                || node.querySelector?.('.name')?.textContent
                || node.querySelector?.('.avatar_label')?.textContent
                || ''
            ).trim();
            if (!name) return;
            const avatarId = String(node.getAttribute?.('data-avatar-id') || '').trim() || `dom_${index}_${name}`;
            avatarNameMap.set(avatarId, name);
            pushProfile(name, avatarId, '');
        });

        const candidates = [window?.power_user?.personas, ctx?.power_user?.personas];
        candidates.forEach((personaStore) => {
            if (!personaStore) return;
            if (Array.isArray(personaStore)) {
                personaStore.forEach((item, index) => {
                    if (typeof item === 'string') return;
                    const avatarId = String(item?.avatar || item?.id || '').trim();
                    const name = String(item?.name || item?.personaName || item?.user || item?.displayName || avatarNameMap.get(avatarId) || '').trim();
                    const description = String(
                        item?.description
                        || item?.desc
                        || item?.persona
                        || item?.content
                        || item?.text
                        || item?.prompt
                        || item?.bio
                        || item?.details
                        || ''
                    ).trim();
                    pushProfile(name, avatarId || index, description);
                });
                return;
            }
            if (typeof personaStore === 'object') {
                Object.entries(personaStore).forEach(([avatarId, value]) => {
                    const safeAvatarId = String(avatarId || '').trim();
                    if (typeof value === 'string') {
                        const mappedName = String(avatarNameMap.get(safeAvatarId) || '').trim();
                        if (mappedName) {
                            pushProfile(mappedName, safeAvatarId, value);
                        }
                        return;
                    }
                    const name = String(
                        value?.name
                        || value?.personaName
                        || value?.displayName
                        || value?.user
                        || avatarNameMap.get(safeAvatarId)
                        || ''
                    ).trim();
                    const description = String(
                        value?.description
                        || value?.desc
                        || value?.persona
                        || value?.content
                        || value?.text
                        || value?.prompt
                        || value?.bio
                        || value?.details
                        || ''
                    ).trim();
                    pushProfile(name, safeAvatarId, description);
                });
            }
        });

        const selectedName = String(
            document.querySelector('#user_avatar_block .avatar-container.selected .ch_name')?.textContent
            || document.querySelector('#user_avatar_block .avatar-container.selected .avatar_name')?.textContent
            || document.querySelector('#user_avatar_block .avatar-container.selected .name')?.textContent
            || ''
        ).trim();
        const selectedDescription = String(document.getElementById('persona_description')?.value || '').trim();
        if (selectedName) pushProfile(selectedName, selectedName, selectedDescription);

        return profiles;
    }

    async _collectPersonaProfilesByUserSelection(selectedUsers = []) {
        const names = Array.isArray(selectedUsers)
            ? selectedUsers.map(item => String(item || '').trim()).filter(Boolean)
            : [];
        if (names.length === 0) return [];

        const containers = Array.from(document.querySelectorAll('#user_avatar_block .avatar-container, #user_avatar_block .avatar-container.interactable'));
        if (containers.length === 0) return names.map(name => ({ name, description: '' }));

        const normalizeKey = (value = '') => this._normalizeLookupName(String(value || ''));
        const getNameFromNode = (node) => String(
            node?.querySelector?.('.ch_name')?.textContent
            || node?.querySelector?.('.avatar_name')?.textContent
            || node?.querySelector?.('.name')?.textContent
            || node?.querySelector?.('.avatar_label')?.textContent
            || ''
        ).trim();
        const byName = new Map();
        containers.forEach((node) => {
            const name = getNameFromNode(node);
            const key = normalizeKey(name);
            if (!key || byName.has(key)) return;
            byName.set(key, node);
        });

        const sleep = (ms = 120) => new Promise(resolve => setTimeout(resolve, ms));
        const readPersonaDescription = () => String(document.getElementById('persona_description')?.value || '').trim();
        const dispatchSelect = (node) => {
            if (!node) return;
            const target = node.querySelector?.('.avatar, .avatar_img, .avatar-image, img, .ch_name, .avatar_name, .name') || node;
            const mouseTypes = ['mousedown', 'mouseup', 'click'];
            const pointerTypes = ['pointerdown', 'pointerup'];

            pointerTypes.forEach((type) => {
                try {
                    if (typeof window.PointerEvent === 'function') {
                        target.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true }));
                    }
                } catch (_) {}
            });

            mouseTypes.forEach((type) => {
                try {
                    target.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, view: window }));
                } catch (_) {}
            });

            try { node.click?.(); } catch (_) {}
            try { target.click?.(); } catch (_) {}
        };
        const waitNodeSelected = async (node, timeoutMs = 900) => {
            const start = Date.now();
            while (Date.now() - start < timeoutMs) {
                if (node?.classList?.contains('selected')) return true;
                await sleep(60);
            }
            return !!node?.classList?.contains('selected');
        };
        const waitPersonaUpdate = async (beforeText = '', { expectChange = true, timeoutMs = 1400 } = {}) => {
            const base = String(beforeText || '').trim();
            if (!expectChange && base) return base;
            const start = Date.now();
            while (Date.now() - start < timeoutMs) {
                const current = readPersonaDescription();
                if (current && (!expectChange || current !== base)) return current;
                await sleep(60);
            }
            return readPersonaDescription();
        };
        const selectedBefore = document.querySelector('#user_avatar_block .avatar-container.selected');
        const results = [];

        for (const userName of names) {
            const key = normalizeKey(userName);
            const targetNode = byName.get(key);
            if (!targetNode) {
                results.push({ name: userName, description: '' });
                continue;
            }

            let description = '';
            for (let attempt = 0; attempt < 3; attempt++) {
                const wasSelected = targetNode.classList.contains('selected');
                const beforeText = readPersonaDescription();
                if (!wasSelected || !beforeText) {
                    dispatchSelect(targetNode);
                    await waitNodeSelected(targetNode, 900);
                }
                description = await waitPersonaUpdate(beforeText, {
                    expectChange: !wasSelected,
                    timeoutMs: wasSelected ? 700 : 1500
                });
                if (description) break;
                await sleep(140);
            }

            results.push({ name: userName, description });
        }

        if (selectedBefore && document.body.contains(selectedBefore) && !selectedBefore.classList.contains('selected')) {
            dispatchSelect(selectedBefore);
            await waitNodeSelected(selectedBefore, 900);
            await sleep(100);
        }

        return results;
    }

    async _resolveLobbySelectedUserProfiles(lobbySelection = null, context = null) {
        const selectedUsers = this._resolveLobbySelectedUsers(lobbySelection);
        if (selectedUsers.length === 0) return [];
        const profileMap = new Map(
            this._extractPersonaProfiles(context).map(item => [this._normalizeLookupName(item.name), item])
        );
        const mergedProfiles = selectedUsers.map((name) => {
            const matched = profileMap.get(this._normalizeLookupName(name));
            return {
                name: String(name || '').trim(),
                description: String(matched?.description || '').trim()
            };
        }).filter(item => item.name);

        mergedProfiles.forEach((item) => {
            if (item.description) this._setLobbyPersonaCache(item.name, item.description);
        });

        const missingNames = [];
        mergedProfiles.forEach((item) => {
            if (item.description) return;
            const cached = this._getLobbyPersonaCache(item.name);
            if (cached.hit) {
                item.description = cached.description;
                return;
            }
            missingNames.push(item.name);
        });

        if (missingNames.length > 0) {
            const dynamicProfiles = await this._collectPersonaProfilesByUserSelection(missingNames);
            const dynamicMap = new Map(dynamicProfiles.map(item => [this._normalizeLookupName(item.name), String(item.description || '').trim()]));
            mergedProfiles.forEach((item) => {
                if (item.description) return;
                item.description = dynamicMap.get(this._normalizeLookupName(item.name)) || '';
            });
        }

        mergedProfiles.forEach((item) => {
            this._setLobbyPersonaCache(item.name, item.description || '');
        });

        return mergedProfiles;
    }

    _formatLobbyCharacterDetail(item = {}) {
        const name = String(item?.name || '').trim() || '未命名角色';
        const lines = [`- ${name}`];
        const description = String(item?.description || '').trim();
        const personality = String(item?.personality || '').trim();
        const scenario = String(item?.scenario || '').trim();
        const systemPrompt = String(item?.systemPrompt || '').trim();

        if (description) lines.push(`  描述：${description}`);
        if (personality) lines.push(`  性格：${personality}`);
        if (scenario) lines.push(`  场景：${scenario}`);
        if (systemPrompt) lines.push(`  系统提示词：${systemPrompt}`);
        if (lines.length === 1) lines.push('  （暂无可用详情）');
        return lines.join('\n');
    }

    // 🔥 判断当前会话是否开启手机内 AI 互动（互通模式或线上模式）
    isOnlineMode() {
        const storage = window.VirtualPhone?.storage;
        if (!storage) return false;
        const context = this._safeGetContext?.();
        const interopKey = this.app?.wechatData?.getOnlineModeStorageKey?.(context) || 'wechat_online_mode';
        const onlineOnlyKey = this.app?.wechatData?.getOnlineOnlyModeStorageKey?.(context) || 'wechat_online_only_mode';
        const isEnabled = (key) => {
            const val = storage.get(key);
            return val === true || val === 'true' || val === 1;
        };
        return isEnabled(interopKey) || isEnabled(onlineOnlyKey);
    }

    _shouldUseRealTimeForOnlineChat(options = {}) {
        if (options?.realTimeMode === false) return false;
        if (options?.realTimeMode === true) return true;
        const storage = window.VirtualPhone?.storage;
        if (!storage) return false;
        const context = this._safeGetContext?.();
        const interopKey = this.app?.wechatData?.getOnlineModeStorageKey?.(context) || 'wechat_online_mode';
        const onlineOnlyKey = this.app?.wechatData?.getOnlineOnlyModeStorageKey?.(context) || 'wechat_online_only_mode';
        const interopVal = storage.get(interopKey);
        const interopEnabled = interopVal === true || interopVal === 'true' || interopVal === 1;
        if (interopEnabled) return false;
        const onlineOnlyVal = storage.get(onlineOnlyKey);
        const onlineOnlyEnabled = onlineOnlyVal === true || onlineOnlyVal === 'true' || onlineOnlyVal === 1;
        if (!onlineOnlyEnabled) return false;

        const isLobby = this._isLobbyMode?.(context);
        const timeKey = isLobby
            ? 'phone_lobby_wechat_online_only_real_time_enabled'
            : 'wechat_online_only_real_time_enabled';
        const val = storage.get(timeKey);
        return val === undefined || val === null || val === '' || val === true || val === 'true' || val === 1;
    }

    _buildWechatRealTimeFields(timestamp = storyNowWallFallback(window).ms) {
        const info = this._formatRealDateTime(timestamp);
        return {
            time: info.time,
            date: info.date,
            weekday: this._getWechatWeekdayFromTimestamp(info.timestamp, ''),
            timestamp: info.timestamp,
            realTimestamp: info.timestamp
        };
    }

    _notifyOnlineModeRequired() {
        this.app?.phoneShell?.showNotification?.('离线模式', '请先在设置中开启微信互通模式或线上模式', '⚠️');
    }

    _stripWechatCommentWrapper(text) {
        let out = String(text || '').replace(/\r\n/g, '\n').trim();
        if (!out) return '';

        const wrappedMatch = out.match(/^<!--\s*([\s\S]*?)\s*-->$/);
        if (wrappedMatch) {
            out = String(wrappedMatch[1] || '');
        }

        return out
            .replace(/^\s*<!--\s*/i, '')
            .replace(/\s*-->\s*$/i, '')
            .replace(/^\s*<!--\s*$/gim, '')
            .replace(/^\s*-->\s*$/gim, '')
            .trim();
    }

    _normalizeWechatResponseBoundaries(text) {
        let out = String(text || '').replace(/\r\n/g, '\n');
        if (!out) return '';

        // Some compatible proxies HTML-escape the response envelope, sometimes twice.
        // Decode only WeChat tag boundaries so message text and other HTML stay inert.
        const escapedBoundary = /(?:&(?:amp;)*lt;|&#0*60;)(\s*\/?\s*wechat\b[^\r\n]*?)(?:&(?:amp;)*gt;|&#0*62;)/gi;
        for (let pass = 0; pass < 3; pass++) {
            const decoded = out.replace(escapedBoundary, '<$1>');
            if (decoded === out) break;
            out = decoded;
        }
        return out;
    }

    _stripWechatBoundaryArtifacts(text) {
        let out = this._normalizeWechatResponseBoundaries(text).trim();
        if (!out) return '';

        // A proxy assistant-prefill can prepend a second <wechat>, while truncated
        // streams may leave an unmatched boundary. Neither is chat message content.
        out = out
            .replace(/^\s*(?:<\s*wechat\b[^>]*>\s*)+/i, '')
            .replace(/(?:\s*<\s*\/\s*wechat\s*>\s*)+$/i, '')
            .replace(/^[\t ]*<\s*\/?\s*wechat\b[^>]*>[\t ]*$/gmi, '')
            .replace(/\n{3,}/g, '\n\n')
            .trim();
        return out;
    }

    _cleanWechatResponsePayload(text) {
        let out = this._normalizeWechatResponseBoundaries(text).trim();
        for (let pass = 0; pass < 3 && out; pass++) {
            const cleaned = this._stripWechatCommentWrapper(this._stripWechatBoundaryArtifacts(out));
            if (cleaned === out) break;
            out = cleaned;
        }
        return this._stripWechatBoundaryArtifacts(out);
    }

    _extractWechatTagPayload(text) {
        const normalized = this._normalizeWechatResponseBoundaries(text);
        const match = normalized.match(/<\s*wechat\b[^>]*>([\s\S]*?)<\s*\/\s*wechat\s*>/i);
        if (!match) return '';
        return this._cleanWechatResponsePayload(match[1]);
    }

    _extractWechatTagPayloadOrSelf(text) {
        const payload = this._extractWechatTagPayload(text);
        if (payload) return payload;
        return this._cleanWechatResponsePayload(text);
    }

    _getPendingChatIdsOrdered(preferredChatId = null) {
        const preferred = String(preferredChatId || '').trim();
        const ids = Array.from(this.pendingChatIds || []).map(id => String(id || '').trim()).filter(Boolean);
        if (!preferred) return ids;
        const unique = [];
        if (ids.includes(preferred)) unique.push(preferred);
        ids.forEach((id) => {
            if (id !== preferred) unique.push(id);
        });
        return unique;
    }

    _enqueuePendingChat(chatId, { shouldStartTimer = true, shouldShowStatus = true } = {}) {
        const safeChatId = String(chatId || '').trim();
        if (!safeChatId) return false;

        if (!this.isOnlineMode()) {
            clearTimeout(this.batchTimer);
            this.hideTypingStatus(safeChatId);
            return false;
        }

        this.pendingChatIds.add(safeChatId);

        if (shouldStartTimer) {
            clearTimeout(this.batchTimer);
            this.batchTimer = setTimeout(() => this.triggerAI(), 6000);
        }

        if (shouldShowStatus) {
            this.showTypingStatus('等待回复', safeChatId);
        }

        return true;
    }

    _dequeuePendingChat(chatId) {
        const safeChatId = String(chatId || '').trim();
        if (!safeChatId) return;
        this.pendingChatIds.delete(safeChatId);
    }

    _hasPendingChat(chatId = null) {
        if (!chatId) return this.pendingChatIds.size > 0;
        return this.pendingChatIds.has(String(chatId || '').trim());
    }

    _isComposingInCurrentChat(chatId = null) {
        const safeChatId = String(chatId || this.app.currentChat?.id || '').trim();
        const currentChatId = String(this.app.currentChat?.id || '').trim();
        if (!safeChatId || !currentChatId || safeChatId !== currentChatId) {
            return false;
        }

        const currentView = this.getCurrentWechatView ? this.getCurrentWechatView() : document;
        const input = currentView.querySelector('#chat-input') || document.getElementById('chat-input');
        const isInputFocused = !!input && document.activeElement === input;
        const hasInputText = !!input && String(input.value || this.inputText || '').trim() !== '';
        const isPanelOpen = !!(this.showEmoji || this.showMore || this.showQuickReplies);
        const isInlineEditing = this._isMessageInlineEditing
            || !!currentView.querySelector('.inline-edit-input, .call-inline-edit');
        return isInputFocused || hasInputText || isPanelOpen || isInlineEditing;
    }

    _setMessageInlineEditMode(active = false, chatId = null) {
        this._isMessageInlineEditing = !!active;
        if (this._isMessageInlineEditing) {
            clearTimeout(this.batchTimer);
            this.hideTypingStatus();
            return;
        }

        const targetChatId = String(chatId || this.app.currentChat?.id || '').trim();
        if (!targetChatId) return;

        const currentView = this.getCurrentWechatView ? this.getCurrentWechatView() : document;
        const input = currentView.querySelector('#chat-input') || document.getElementById('chat-input');
        const trimmedText = String(input?.value || this.inputText || '').trim();
        const shouldRestart = this._hasPendingChat(targetChatId)
            && !this._isComposingInCurrentChat(targetChatId)
            && trimmedText === ''
            && !this.showEmoji
            && !this.showMore
            && !this.showQuickReplies
            && document.activeElement !== input;
        if (shouldRestart) {
            this._restartPendingTimerIfNeeded(targetChatId);
        }
    }

    _isPendingChatSendable(chatId = null) {
        const safeChatId = String(chatId || '').trim();
        if (!safeChatId) return false;

        // 当前会话正在发送时，禁止进入“等待回复(黄灯)”分支，避免覆盖发送中红灯。
        if (this.isSending && String(this._activeSendingChatId || '').trim() === safeChatId) {
            return false;
        }

        return !this._isComposingInCurrentChat(safeChatId);
    }

    _closeEmojiPanelAndRestoreInputCaret(caretPos = null) {
        const restore = () => {
            const currentView = this.getCurrentWechatView ? this.getCurrentWechatView() : document;
            const input = currentView.querySelector('#chat-input') || document.getElementById('chat-input');
            if (!input) return;
            input.value = this.inputText;
            input.focus();
            const end = input.value.length;
            /* [v3.12.0] 取数走唯一实现：`[]` / `'  '` 经 `Number` 出 0 且通过 isFinite ⇒ 光标
             *  会被放到行首（`end` 那条合法兜底反而不可达）。 */
            const cp = numOrNull(caretPos);
            const targetPos = cp !== null ? Math.max(0, Math.min(end, cp)) : end;
            if (typeof input.setSelectionRange === 'function') {
                input.setSelectionRange(targetPos, targetPos);
            }
        };

        if (this.showEmoji) {
            this.showEmoji = false;
            this.customEmojiManageMenuOpen = false;
            this._setCustomEmojiSelectionMode(false);
            this.app.render();
            setTimeout(restore, 0);
            return;
        }

        restore();
    }

    _closeActionPanelsAfterImmediateSend() {
        this._collapseTransientInputPanels({ render: true });
    }

    _renderChatSendButtonIcon(mode = 'send') {
        if (mode === 'stop') {
            return '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><rect x="9" y="9" width="6" height="6"/></svg>';
        }
        if (mode === 'more') {
            return '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="16"/><line x1="8" y1="12" x2="16" y2="12"/></svg>';
        }
        return '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>';
    }

    _syncChatSendButton(input = null) {
        const currentView = this.getCurrentWechatView ? this.getCurrentWechatView() : document;
        const targetInput = input || currentView.querySelector('#chat-input') || document.getElementById('chat-input');
        const button = currentView.querySelector('#send-btn') || document.getElementById('send-btn');
        if (!button) return;
        const targetChatId = String(this.app?.currentChat?.id || '').trim();
        const isCurrentChatSending = this.isSending && String(this._activeSendingChatId || '') === targetChatId;
        const text = String(targetInput?.value ?? this.inputText ?? '').trim();
        const isInputFocused = !!targetInput && document.activeElement === targetInput;
        const mode = isCurrentChatSending ? 'stop' : ((text || isInputFocused) ? 'send' : 'more');
        if (button.dataset.mode === mode) return;
        button.dataset.mode = mode;
        button.innerHTML = this._renderChatSendButtonIcon(mode);
        button.style.color = mode === 'stop' ? 'var(--rp34-js-red, #ff3b30)' : (mode === 'send' ? 'var(--rp34-js-wx-green, #07c160)' : 'var(--rp34-js-label-2, #555)');
    }

    _insertTextIntoChatInput(text = '') {
        const insertText = String(text || '');
        if (!insertText) return;

        const currentView = this.getCurrentWechatView ? this.getCurrentWechatView() : document;
        const input = currentView.querySelector('#chat-input') || document.getElementById('chat-input');
        const source = String(input?.value ?? this.inputText ?? '');
        const start = input && Number.isInteger(input.selectionStart) ? input.selectionStart : source.length;
        const end = input && Number.isInteger(input.selectionEnd) ? input.selectionEnd : start;
        const insertStart = Math.max(0, Math.min(source.length, start));
        const insertEnd = Math.max(insertStart, Math.min(source.length, end));
        const nextText = `${source.slice(0, insertStart)}${insertText}${source.slice(insertEnd)}`;
        this.inputText = nextText;

        if (input) {
            input.value = nextText;
            input.focus();
            const nextCaret = insertStart + insertText.length;
            if (typeof input.setSelectionRange === 'function') {
                input.setSelectionRange(nextCaret, nextCaret);
            }
            this._syncChatSendButton(input);
        }
    }

    resetTransientInputPanels() {
        this.showEmoji = false;
        this.customEmojiManageMenuOpen = false;
        this.showMore = false;
        this.showQuickReplies = false;
        this.activeQuickReplyKey = '';
        this.quickReplyTimeText = '';
        this._setCustomEmojiSelectionMode(false);
    }

    _collapseTransientInputPanels(options = {}) {
        const shouldRender = this.showEmoji || this.showMore || this.showQuickReplies || this.customEmojiSelectionMode;
        this.hideImageSourceSheet?.();
        this.resetTransientInputPanels();
        if (!shouldRender) return;

        if (options?.render !== false) {
            this.app.render();
            return;
        }

        const currentView = this.getCurrentWechatView ? this.getCurrentWechatView() : document;
        currentView.querySelectorAll('.quick-reply-panel, .emoji-panel, .more-panel').forEach(panel => panel.remove());
        const input = currentView.querySelector('#chat-input') || document.getElementById('chat-input');
        if (input) input.placeholder = '输入消息...';
        this._syncChatSendButton(input);
    }

    _finishImmediateMediaSend(targetChatId, caretPos = null) {
        const safeChatId = String(targetChatId || '').trim();
        if (!safeChatId) return false;

        const currentView = this.getCurrentWechatView ? this.getCurrentWechatView() : document;
        const input = currentView.querySelector('#chat-input') || document.getElementById('chat-input');
        this._collapseTransientInputPanels({ render: false });

        const messagesDiv = this._getVisibleChatMessagesContainer(safeChatId);
        if (messagesDiv) {
            const messages = this.app.wechatData.getMessages(safeChatId);
            const userInfo = this.app.wechatData.getUserInfo();
            this.smartUpdateMessages(messages, userInfo, { chatId: safeChatId });
        }

        if (input) {
            input.value = this.inputText;
            input.focus();
            const end = input.value.length;
            /* [v3.12.0] 取数走唯一实现：`[]` / `'  '` 经 `Number` 出 0 且通过 isFinite ⇒ 光标
             *  会被放到行首（`end` 那条合法兜底反而不可达）。 */
            const cp = numOrNull(caretPos);
            const targetPos = cp !== null ? Math.max(0, Math.min(end, cp)) : end;
            if (typeof input.setSelectionRange === 'function') {
                input.setSelectionRange(targetPos, targetPos);
            }
            this._syncChatSendButton(input);
        }

        const didEnqueue = this._enqueuePendingChat(safeChatId, {
            shouldStartTimer: false,
            shouldShowStatus: false
        });
        if (!didEnqueue) {
            this._notifyOnlineModeRequired();
            return false;
        }

        if (input && document.activeElement === input) {
            clearTimeout(this.batchTimer);
            this.hideTypingStatus();
        } else {
            this._restartPendingTimerIfNeeded(safeChatId);
        }

        return true;
    }
    _setCustomEmojiSelectionMode(enabled = false) {
        this.customEmojiSelectionMode = !!enabled;
        if (!this.customEmojiSelectionMode) {
            this.selectedCustomEmojiIds.clear();
        }
    }

    _toggleCustomEmojiSelection(emojiId) {
        const safeId = String(emojiId || '').trim();
        if (!safeId) return;
        if (this.selectedCustomEmojiIds.has(safeId)) {
            this.selectedCustomEmojiIds.delete(safeId);
        } else {
            this.selectedCustomEmojiIds.add(safeId);
        }
    }

    _syncCustomEmojiSelectionWithData() {
        const existingIds = new Set((this.app.wechatData.getCustomEmojis() || []).map(e => String(e?.id || '').trim()).filter(Boolean));
        this.selectedCustomEmojiIds.forEach(id => {
            if (!existingIds.has(id)) {
                this.selectedCustomEmojiIds.delete(id);
            }
        });
    }

    _toggleSelectAllCustomEmojis() {
        const emojis = this.app.wechatData.getCustomEmojis() || [];
        const ids = emojis.map(e => String(e?.id || '').trim()).filter(Boolean);
        if (ids.length === 0) {
            this.selectedCustomEmojiIds.clear();
            return;
        }
        const allSelected = ids.every(id => this.selectedCustomEmojiIds.has(id));
        if (allSelected) {
            this.selectedCustomEmojiIds.clear();
            return;
        }
        this.selectedCustomEmojiIds = new Set(ids);
    }

    async _deleteCustomEmojiSet(emojiIdList = [], { clearAll = false } = {}) {
        const ids = Array.from(new Set((emojiIdList || []).map(id => String(id || '').trim()).filter(Boolean)));
        if (ids.length === 0) {
            this.app.phoneShell.showNotification('提示', '请先选择要删除的表情', '⚠️');
            return;
        }

        const allCustomEmojis = this.app.wechatData.getCustomEmojis() || [];
        const targetEmojis = allCustomEmojis.filter(e => ids.includes(String(e?.id || '').trim()));
        if (targetEmojis.length === 0) {
            this.app.phoneShell.showNotification('提示', '未找到可删除的表情', '⚠️');
            return;
        }

        const confirmText = clearAll
            ? `确定清空全部 ${targetEmojis.length} 张自定义表情吗？`
            : `确定删除已选中的 ${targetEmojis.length} 张自定义表情吗？`;
        if (!phoneConfirm(confirmText)) return;

        const imageManager = window.VirtualPhone?.imageManager;
        let fileCleanupFailedCount = 0;
        for (const emoji of targetEmojis) {
            if (!imageManager?.deleteManagedBackgroundByPath) continue;
            try {
                const result = await imageManager.deleteManagedBackgroundByPath(emoji.image, { quiet: true });
                if (result?.attempted === true && result?.success !== true) {
                    fileCleanupFailedCount += 1;
                }
            } catch (e) {
                fileCleanupFailedCount += 1;
            }
        }

        ids.forEach(id => this.app.wechatData.deleteCustomEmoji(id));
        this._setCustomEmojiSelectionMode(false);
        this._syncCustomEmojiSelectionWithData();

        const deletedCount = targetEmojis.length;
        if (fileCleanupFailedCount > 0) {
            this.app.phoneShell.showNotification('已删除', `已删除 ${deletedCount} 张（${fileCleanupFailedCount} 张旧图清理失败）`, '⚠️');
        } else {
            this.app.phoneShell.showNotification('已删除', `已删除 ${deletedCount} 张自定义表情`, '🗑️');
        }
        this.app.render();
    }

    getHeaderStatusDotColor(chatId = null) {
        const safeChatId = String(chatId || this.app.currentChat?.id || '').trim();
        if (!safeChatId) return 'green';

        if (this.isSending && String(this._activeSendingChatId || '').trim() === safeChatId) {
            return 'red';
        }

        if (this._hasPendingChat(safeChatId)) {
            if (!this._isPendingChatSendable(safeChatId)) {
                return 'green';
            }
            return 'yellow';
        }

        return 'green';
    }

    getHeaderStatusDotClass(chatId = null) {
        const color = this.getHeaderStatusDotColor(chatId);
        if (color === 'red') return 'dot-red';
        if (color === 'yellow') return 'dot-yellow';
        return 'dot-green';
    }

    _getGlobalTtsVoice() {
        return this._getGlobalTtsVoiceConfig().voice;
    }

    _getGlobalTtsVoiceConfig() {
        const storage = window.VirtualPhone?.storage;
        const provider = String(storage?.get?.('phone-tts-provider') || 'minimax_cn').trim() || 'minimax_cn';
        const scopedVoice = String(storage?.get?.(`phone-tts-${provider}-voice`) || '').trim();
        if (scopedVoice) return { provider, voice: scopedVoice, source: 'global' };
        if (provider !== 'volcengine') {
            return {
                provider,
                voice: String(storage?.get?.('phone-tts-voice') || '').trim(),
                source: 'global'
            };
        }
        return { provider, voice: '', source: 'global' };
    }

    _resolveWechatUserVoice() {
        const globalConfig = this._getGlobalTtsVoiceConfig();
        const userInfo = this.app?.wechatData?.getUserInfo?.() || {};
        const providerVoices = (userInfo.ttsVoices && typeof userInfo.ttsVoices === 'object')
            ? userInfo.ttsVoices
            : {};
        const globalProviderVoice = String(providerVoices[globalConfig.provider] || '').trim();
        if (globalProviderVoice) {
            return { provider: globalConfig.provider, voice: globalProviderVoice, source: 'user_provider' };
        }

        const userProvider = String(userInfo.ttsProvider || '').trim();
        const userProviderVoice = String(providerVoices[userProvider] || '').trim();
        if (userProvider && userProviderVoice) {
            return { provider: userProvider, voice: userProviderVoice, source: 'user_default_provider' };
        }

        const legacyVoice = String(userInfo.ttsVoice || '').trim();
        if (legacyVoice) {
            return { provider: userProvider || globalConfig.provider, voice: legacyVoice, source: 'user_legacy' };
        }

        return globalConfig;
    }

    _normalizeTtsGender(gender = '') {
        const raw = String(gender || '').trim().toLowerCase();
        if (raw === 'male' || raw === 'm' || raw === '男') return 'male';
        if (raw === 'female' || raw === 'f' || raw === '女') return 'female';
        return '';
    }

    _getGenderFallbackTtsVoice(gender = '') {
        const storage = window.VirtualPhone?.storage;
        const safeGender = this._normalizeTtsGender(gender);
        const globalConfig = this._getGlobalTtsVoiceConfig();
        if (!safeGender) return globalConfig;

        const provider = String(storage?.get?.(`phone-tts-fallback-${safeGender}-provider`) || globalConfig.provider || 'minimax_cn').trim() || 'minimax_cn';
        const voice = String(storage?.get?.(`phone-tts-fallback-${safeGender}-voice`) || '').trim();
        if (voice) {
            return { provider, voice, source: `fallback_${safeGender}` };
        }
        return globalConfig;
    }

    _buildWechatTtsCacheKey({ messageId = '', provider = '', voice = '', text = '' } = {}) {
        return [
            String(messageId || '').trim(),
            String(provider || '').trim(),
            String(voice || '').trim(),
            String(text || '').trim()
        ].join('\u001f');
    }

    _touchWechatTtsCacheKey(cacheKey = '') {
        if (!cacheKey) return;
        this._wechatTtsCacheOrder = this._wechatTtsCacheOrder.filter(key => key !== cacheKey);
        this._wechatTtsCacheOrder.push(cacheKey);
    }

    _storeWechatTtsCache(cacheKey = '', blobUrl = '') {
        if (!cacheKey || !blobUrl) return;
        const existed = this._wechatTtsCache.get(cacheKey);
        if (existed && existed !== blobUrl) {
            try { URL.revokeObjectURL(existed); } catch (e) { /* ignore */ }
        }
        this._wechatTtsCache.set(cacheKey, blobUrl);
        this._touchWechatTtsCacheKey(cacheKey);

        while (this._wechatTtsCacheOrder.length > this._wechatTtsCacheLimit) {
            const oldKey = this._wechatTtsCacheOrder.shift();
            const oldUrl = this._wechatTtsCache.get(oldKey);
            this._wechatTtsCache.delete(oldKey);
            if (oldUrl) {
                try { URL.revokeObjectURL(oldUrl); } catch (e) { /* ignore */ }
            }
        }
    }

    _resolveWechatBoundVoiceByName(name, { allowGlobalFallback = false, allowGenderFallback = false } = {}) {
        const wechatData = this.app?.wechatData;
        const resolved = wechatData?.resolveTtsVoiceByName?.(name, { includeChats: true }) || null;
        const voice = String(resolved?.voice || '').trim();
        if (voice) {
            return {
                voice,
                provider: String(resolved?.provider || '').trim(),
                contact: resolved.contact || null,
                source: 'bound'
            };
        }

        if (allowGenderFallback) {
            const resolvedContact = resolved?.contact || null;
            const looseContact = wechatData?.findContactByNameLoose?.(name, { includeChats: true }) || null;
            const currentChat = this.app?.currentChat || null;
            const genderCandidates = [
                resolvedContact?.gender,
                looseContact?.gender,
                wechatData?.getContactGender?.(resolvedContact?.id || ''),
                wechatData?.getContactGender?.(resolvedContact?.name || ''),
                wechatData?.getContactGender?.(looseContact?.id || ''),
                wechatData?.getContactGender?.(looseContact?.name || ''),
                wechatData?.getContactGender?.(name || ''),
                wechatData?.getContactGender?.(currentChat?.contactId || ''),
                wechatData?.getContactGender?.(currentChat?.name || '')
            ];
            const gender = this._normalizeTtsGender(
                genderCandidates.find(value => this._normalizeTtsGender(value))
                || ''
            );
            const fallback = this._getGenderFallbackTtsVoice(gender);
            return {
                voice: String(fallback.voice || '').trim(),
                provider: String(fallback.provider || resolved?.provider || '').trim(),
                contact: resolvedContact || looseContact || null,
                source: fallback.source || 'global'
            };
        }

        if (allowGlobalFallback) {
            const fallback = this._getGlobalTtsVoiceConfig();
            return {
                voice: fallback.voice,
                provider: fallback.provider,
                contact: resolved?.contact || null,
                source: fallback.source
            };
        }

        return {
            voice: '',
            provider: String(resolved?.provider || '').trim(),
            contact: resolved?.contact || null
        };
    }

    _getMissingVoiceWarnKey(senderName = '', { scene = 'chat' } = {}) {
        const safeScene = String(scene || 'chat').trim().toLowerCase() || 'chat';
        const chatId = String(this.app?.currentChat?.id || '').trim() || 'unknown';
        const normalizedSender = String(senderName || '')
            .trim()
            .replace(/\s+/g, ' ')
            .toLowerCase() || 'unknown';
        return `${safeScene}:${chatId}:${normalizedSender}`;
    }

    _clearMissingBoundVoiceWarn(senderName = '', options = {}) {
        const key = this._getMissingVoiceWarnKey(senderName, options);
        this._missingBoundVoiceWarned?.delete(key);
    }

    _notifyMissingBoundVoiceOnce(senderName = '', { scene = 'chat' } = {}) {
        const key = this._getMissingVoiceWarnKey(senderName, { scene });
        if (this._missingBoundVoiceWarned?.has(key)) {
            return false;
        }
        this._missingBoundVoiceWarned?.add(key);
        const safeSender = String(senderName || '').trim() || '当前联系人';
        const title = scene === 'call' ? '静音警告' : '无法播放';
        const message = scene === 'call'
            ? `[${safeSender}] 未绑定专属音色，且没有可用的全局兜底音色`
            : `请先在通讯录编辑[${safeSender}]绑定音色，或在设置里填写全局兜底音色`;
        this.app?.phoneShell?.showNotification(title, message, '⚠️');
        return true;
    }

    _formatErrorForLog(error, fallback = '未知错误') {
        if (error === undefined || error === null) return fallback;
        if (typeof error === 'string') return error || fallback;
        if (typeof error === 'number' || typeof error === 'boolean') return String(error);

        const parts = [];
        const name = String(error?.name || '').trim();
        const message = String(error?.message || '').trim();
        const status = error?.status || error?.statusCode || error?.code || '';
        const statusText = String(error?.statusText || '').trim();

        if (name) parts.push(name);
        if (message) parts.push(message);
        if (status || statusText) parts.push(`status=${status || '?'}${statusText ? ` ${statusText}` : ''}`);

        try {
            const json = JSON.stringify(error);
            if (json && json !== '{}' && !parts.includes(json)) parts.push(json);
        } catch (_e) {
            // ignore
        }

        const causeText = error?.cause ? this._formatErrorForLog(error.cause, '') : '';
        if (causeText) parts.push(`cause=${causeText}`);

        return parts.filter(Boolean).join(' | ') || fallback;
    }

    _escapeRegExp(text) {
        return String(text || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    }

    _getGroupChatParticipants(chat = null) {
        const targetChat = chat || this.app.currentChat;
        if (!targetChat || targetChat.type !== 'group') return [];

        const names = [];
        const seen = new Set();
        const pushName = (rawName) => {
            const name = String(rawName || '').trim();
            if (!name || name === 'me' || name === 'system' || seen.has(name)) return;
            seen.add(name);
            names.push(name);
        };

        (targetChat.members || []).forEach(pushName);

        try {
            const messages = this.app.wechatData.getMessages(targetChat.id) || [];
            messages.forEach(msg => pushName(msg?.from));
        } catch (e) {
            // ignore
        }

        return names;
    }

    _getWechatSupplementalSetting(contact = {}) {
        return String(contact?.wechatSupplementalSetting || '').trim();
    }

    _buildGroupSupplementalContactProfileMessage(targetChat = null) {
        if (!targetChat || targetChat.type !== 'group') return null;

        const contacts = this.app.wechatData.getContacts?.() || [];
        if (!Array.isArray(contacts) || contacts.length === 0) return null;

        const explicitMembers = Array.isArray(targetChat.members)
            ? targetChat.members.map(name => String(name || '').trim()).filter(Boolean)
            : [];
        const memberNames = explicitMembers.length > 0
            ? explicitMembers
            : this._getGroupChatParticipants(targetChat);
        const seenContacts = new Set();
        const memberProfiles = [];

        memberNames.forEach((memberName) => {
            const contact = this.app.wechatData.findContactByNameLoose?.(memberName, { includeChats: false });
            if (!contact) return;

            const isWechatContact = contacts.some((item) => item === contact
                || (item?.id && contact.id && String(item.id) === String(contact.id)));
            if (!isWechatContact) return;

            const contactKey = String(contact.id || contact.name || memberName).trim();
            if (!contactKey || seenContacts.has(contactKey)) return;

            const supplementalSetting = this._getWechatSupplementalSetting(contact);
            if (!supplementalSetting) return;

            seenContacts.add(contactKey);
            memberProfiles.push(`【${contact.name || memberName}】\n${supplementalSetting}`);
        });

        if (memberProfiles.length === 0) return null;
        return {
            role: 'system',
            content: [
                '【当前群聊成员补充档案】',
                '以下设定只适用于对应的当前群成员：',
                ...memberProfiles
            ].join('\n\n'),
            name: 'SYSTEM (群成员设定)',
            isPhoneMessage: true
        };
    }

    async _getHoneyHostSummaryForWechatContact(contact = {}) {
        const hostName = String(contact?.honeyHostName || contact?.honeySource || contact?.name || '').trim();
        if (!hostName) return '';
        try {
            const mod = await import('../honey/honey-data.js');
            const HoneyData = mod?.HoneyData;
            if (!HoneyData) return '';
            const honeyData = window.VirtualPhone?.honeyApp?.honeyData || new HoneyData(this.app.storage || window.VirtualPhone?.storage);
            const summary = honeyData.getHostHistorySummary?.(hostName);
            if (typeof honeyData.formatHostHistorySummaryForContext === 'function') {
                return honeyData.formatHostHistorySummaryForContext(summary);
            }
            return String(summary?.text || '').trim();
        } catch (error) {
            console.warn('[Wechat] 读取蜜语记录总结失败:', error);
            return '';
        }
    }

    _isHoneyHostWechatContact(contact = {}) {
        if (!contact || typeof contact !== 'object') return false;
        const sourceApp = String(contact?.sourceApp || contact?.extra?.sourceApp || '').trim().toLowerCase();
        const sourceLabel = String(contact?.sourceLabel || contact?.extra?.sourceLabel || '').trim();
        const relation = String(contact?.relation || '').trim();
        const hostName = String(contact?.honeyHostName || contact?.extra?.honeyHostName || '').trim();
        return sourceApp === 'honey'
            && (sourceLabel === '主播' || relation.includes('主播') || !!hostName);
    }

    _resolveHoneyHostContactByMemberName(memberName = '', contacts = []) {
        const rawName = String(memberName || '').trim();
        const memberKey = this._normalizeLookupName(rawName);
        if (!rawName || !memberKey) return null;

        const direct = this.app.wechatData?.findContactByNameLoose?.(rawName, { includeChats: false });
        if (this._isHoneyHostWechatContact(direct)) return direct;

        const list = Array.isArray(contacts) ? contacts : [];
        const getKeys = (contact) => [
            contact?.name,
            contact?.remark,
            contact?.honeyHostName,
            contact?.extra?.honeyHostName,
            contact?.honeySource,
            contact?.extra?.honeySource
        ].map(value => this._normalizeLookupName(value)).filter(Boolean);

        return list.find(contact => this._isHoneyHostWechatContact(contact)
            && getKeys(contact).some(key => key === memberKey))
            || list.find(contact => this._isHoneyHostWechatContact(contact)
                && getKeys(contact).some(key => key.includes(memberKey) || memberKey.includes(key)))
            || null;
    }

    async _buildGroupHoneyHostSummaryMessage(targetChat = null, groupMembersArray = []) {
        if (!targetChat || targetChat.type !== 'group') return null;
        const contacts = this.app.wechatData?.getContacts?.() || [];
        const memberNames = [];
        const memberSeen = new Set();
        const pushMember = (value) => {
            const name = String(value || '').trim();
            const key = this._normalizeLookupName(name);
            if (!name || !key || key === 'me' || key === 'system' || memberSeen.has(key)) return;
            memberSeen.add(key);
            memberNames.push(name);
        };

        (Array.isArray(groupMembersArray) ? groupMembersArray : []).forEach(pushMember);
        (Array.isArray(targetChat.members) ? targetChat.members : []).forEach(pushMember);
        this._getGroupChatParticipants(targetChat).forEach(pushMember);

        const entries = [];
        const byHostKey = new Map();
        const bySummaryKey = new Map();
        for (const memberName of memberNames) {
            const contact = this._resolveHoneyHostContactByMemberName(memberName, contacts);
            if (!contact) continue;

            const hostName = String(contact?.honeyHostName || contact?.extra?.honeyHostName || contact?.honeySource || contact?.name || memberName).trim();
            const hostKey = this._normalizeLookupName(hostName);
            if (!hostName || !hostKey) continue;

            let entry = byHostKey.get(hostKey);
            if (!entry) {
                const summary = await this._getHoneyHostSummaryForWechatContact(contact);
                if (!summary) continue;

                const summaryKey = this._normalizeLookupName(summary);
                entry = summaryKey ? bySummaryKey.get(summaryKey) : null;
                if (!entry) {
                    entry = { hostName, summary, memberNames: [] };
                    entries.push(entry);
                    if (summaryKey) bySummaryKey.set(summaryKey, entry);
                }
                byHostKey.set(hostKey, entry);
            }

            const displayName = String(contact?.name || memberName || '').trim();
            const memberLabel = displayName && displayName !== hostName
                ? `${memberName} / ${displayName}`
                : memberName;
            if (memberLabel && !entry.memberNames.includes(memberLabel)) {
                entry.memberNames.push(memberLabel);
            }
        }

        if (entries.length === 0) return null;
        const lines = [
            '【群内蜜语主播总结】',
            '以下微信群成员是蜜语主播；对应直播间总结会影响这些成员在当前群聊里的关系背景和发言，不要逐字复述。'
        ];
        entries.forEach(entry => {
            const memberText = entry.memberNames.length > 0 ? `（群成员：${entry.memberNames.join('、')}）` : '';
            lines.push(`━━━ ${entry.hostName}${memberText} ━━━`);
            lines.push(entry.summary);
            lines.push('');
        });

        return {
            role: 'system',
            content: lines.join('\n').trim(),
            name: 'SYSTEM (群内蜜语主播总结)',
            isPhoneMessage: true
        };
    }

    clearTtsCache({ keepRecent = 0 } = {}) {
        const keepCount = Math.max(0, Number.parseInt(keepRecent, 10) || 0);
        const keepKeys = new Set(keepCount > 0 ? this._wechatTtsCacheOrder.slice(-keepCount) : []);
        this._wechatTtsCache.forEach((blobUrl, key) => {
            if (keepKeys.has(key)) return;
            if (blobUrl) {
                try { URL.revokeObjectURL(blobUrl); } catch (e) { /* ignore */ }
            }
            this._wechatTtsCache.delete(key);
        });
        this._wechatTtsCacheOrder = this._wechatTtsCacheOrder.filter(key => this._wechatTtsCache.has(key));
    }

    releaseInactiveResources() {
        // [v3.14.0 · 计划 #65] 通话计时器在此收口。此前本方法收的是「音频 / TTS / 已载消息」，
        //   而通话计时器一个都没收 —— 本方法正是「离开微信 / 低内存回收 / 清数据」的必经点，
        //   于是通话界面在场时被丢弃的实例，其 1Hz 计时器无人回收。
        //   措辞注意（与 v2.30 修 honey 的教训一致）：**别把全部通话资源都收掉**。
        //   本视图的域里目前只有这两条计时器，将来若把 TTS 队列等也登记进同域，
        //   必须在下面另加名字更窄的出口，而不是把 cancelByTag 放宽成全域回收。
        try {
            this._rt?.cancelByTag?.('call:');
        } catch (_e) { /* 域未建（异常构造路径）时静默跳过，不阻断回收 */ }
        if (this.audioPlayer) {
            try {
                this.audioPlayer.pause();
                this.audioPlayer.removeAttribute('src');
                this.audioPlayer.load?.();
            } catch (e) { /* ignore */ }
        }
        this.currentPlayingMsgId = null;
        this.currentPlayingCallMsgId = null;
        this.currentTtsRound = null;
        this.clearTtsCache({ keepRecent: 6 });
        this.app?.wechatData?.releaseLoadedMessages?.({
            keepChatIds: [this.app?.currentChat?.id].filter(Boolean)
        });
    }

    _collectGroupParticipantsForFilter(chat = null, context = null) {
        const targetChat = chat || this.app.currentChat;
        if (!targetChat || targetChat.type !== 'group') return [];

        const names = [];
        const seen = new Set();
        const normalizeKey = (value) => this._normalizeLookupName(value);
        const pushName = (rawName) => {
            const raw = String(rawName || '').trim();
            if (!raw || raw === 'me' || raw === 'system') return;

            const contactById = this.app.wechatData?.getContact?.(raw);
            const contactByName = this.app.wechatData?.findContactByNameLoose?.(raw, { includeChats: false });
            const candidates = [
                contactById?.name,
                contactByName?.name,
                raw
            ];

            candidates.forEach((candidate) => {
                const name = String(candidate || '').trim();
                const key = normalizeKey(name);
                if (!name || !key || key === 'me' || key === 'system' || seen.has(key)) return;
                seen.add(key);
                names.push(name);
            });
        };

        (Array.isArray(targetChat.members) ? targetChat.members : []).forEach(pushName);
        this._getGroupChatParticipants(targetChat).forEach(pushName);

        const lobbySelection = this._buildLobbySelection(context || this._safeGetContext());
        if (lobbySelection?.isLobby) {
            const groupKey = normalizeKey(targetChat.name);
            const existingMemberKeys = new Set(names.map(item => normalizeKey(item)).filter(Boolean));

            (lobbySelection.groups || []).forEach((group) => {
                const groupNameKey = normalizeKey(group?.name);
                const groupMembers = Array.isArray(group?.members) ? group.members : [];
                const memberKeys = groupMembers.map(item => normalizeKey(item)).filter(Boolean);
                const isCurrentGroup = groupKey && groupNameKey && groupNameKey === groupKey;
                const overlapsSavedMembers = memberKeys.some(key => existingMemberKeys.has(key));
                const onlySelectedPersonaGroup = String(group?.id || '').startsWith('group_persona:');

                if (isCurrentGroup || overlapsSavedMembers || onlySelectedPersonaGroup) {
                    groupMembers.forEach(pushName);
                }
            });

            (lobbySelection.characters || []).forEach(character => pushName(character?.name));
            this._resolveLobbySelectedUsers(lobbySelection).forEach(pushName);
        }

        return names;
    }

    _normalizeGroupParticipantName(name, participants = []) {
        const rawName = String(name || '').trim();
        if (!rawName) return '';
        if (participants.includes(rawName)) return rawName;

        const contact = this.app.wechatData?.findContactByNameLoose?.(rawName, { includeChats: true });
        const contactName = String(contact?.name || '').trim();
        if (contactName && participants.includes(contactName)) return contactName;

        const normalize = (value) => String(value || '')
            .trim()
            .replace(/\s+/g, '')
            .replace(/[（(][^（）()]*[）)]/g, '')
            .toLowerCase();

        const rawKey = normalize(rawName);
        if (!rawKey) return rawName;

        const fuzzy = participants.find(item => {
            const itemKey = normalize(item);
            return itemKey && (itemKey === rawKey || itemKey.includes(rawKey) || rawKey.includes(itemKey));
        });

        return fuzzy || rawName;
    }

    _resolveAllowedGroupSpeaker(name, participants = []) {
        const rawName = String(name || '').trim();
        if (!rawName) return '';
        if (this._isCurrentWechatUserName(rawName)) return rawName;
        const allowed = Array.isArray(participants)
            ? participants.map(item => String(item || '').trim()).filter(Boolean)
            : [];
        if (allowed.length === 0) return rawName;
        const normalized = this._normalizeGroupParticipantName(rawName, allowed);
        return allowed.includes(normalized) ? normalized : '';
    }

    _filterGroupMessagesByParticipants(messages = [], participants = [], contextLabel = '群聊', options = {}) {
        const list = Array.isArray(messages) ? messages : [];
        const allowed = Array.isArray(participants)
            ? participants.map(item => String(item || '').trim()).filter(Boolean)
            : [];
        if (allowed.length === 0) return list;

        const dropped = [];
        const filtered = list
            .map((msg) => {
                const sender = this._resolveAllowedGroupSpeaker(msg?.sender, allowed);
                if (!sender) {
                    dropped.push(msg?.sender);
                    return null;
                }
                return { ...msg, sender };
            })
            .filter(Boolean);

        if (dropped.length > 0) {
            const logData = {
                group: contextLabel,
                senders: Array.from(new Set(dropped.map(item => String(item || '').trim()).filter(Boolean))),
                allowed
            };
            if (options.keepAllWhenAllDropped && filtered.length === 0 && list.length > 0) {
                console.warn('⚠️ [微信大厅] 群成员过滤名单不兼容，已保留本轮AI群聊回复:', logData);
                return list;
            }
            console.warn('⚠️ [微信] 已丢弃非群成员发言:', logData);
        }

        return filtered;
    }

    _collectSingleChatAliasesForFilter(chat = null, context = null) {
        const targetChat = chat || this.app.currentChat;
        if (!targetChat || targetChat.type === 'group') return [];

        const aliases = [];
        const seen = new Set();
        const pushAlias = (rawName) => {
            const name = String(rawName || '').trim();
            const key = this._normalizeLookupName(name);
            if (!name || !key || seen.has(key)) return;
            seen.add(key);
            aliases.push(name);
        };

        pushAlias(targetChat.name);
        pushAlias(targetChat.contactId);

        const contactById = targetChat.contactId ? this.app.wechatData?.getContact?.(targetChat.contactId) : null;
        const contactByName = this.app.wechatData?.findContactByNameLoose?.(targetChat.name, { includeChats: false });
        pushAlias(contactById?.name);
        pushAlias(contactByName?.name);
        pushAlias(contactById?.remark);
        pushAlias(contactByName?.remark);

        const lobbySelection = this._buildLobbySelection(context || this._safeGetContext());
        if (lobbySelection?.isLobby) {
            const chatKey = this._normalizeLookupName(targetChat.name);
            const matchedCharacters = (lobbySelection.characters || []).filter((character) => {
                const charKey = this._normalizeLookupName(character?.name);
                return chatKey && charKey && (chatKey === charKey || chatKey.includes(charKey) || charKey.includes(chatKey));
            });
            matchedCharacters.forEach(character => pushAlias(character?.name));

            (lobbySelection.groups || []).forEach((group) => {
                const members = Array.isArray(group?.members) ? group.members : [];
                const hasTargetMember = members.some(member => {
                    const memberKey = this._normalizeLookupName(member);
                    return chatKey && memberKey && (memberKey === chatKey || memberKey.includes(chatKey) || chatKey.includes(memberKey));
                });
                if (hasTargetMember) members.forEach(pushAlias);
            });
        }

        return aliases;
    }

    _buildSingleChatMomentsContext(chat = null, userName = '用户') {
        const targetChat = chat || this.app.currentChat;
        if (!targetChat || targetChat.type === 'group') return '';

        const contactById = targetChat.contactId
            ? this.app.wechatData?.getContact?.(targetChat.contactId)
            : null;
        const contactByName = this.app.wechatData?.findContactByNameLoose?.(targetChat.name, { includeChats: false });
        const targetKeys = new Set([
            targetChat.name,
            targetChat.remark,
            targetChat.nickname,
            contactById?.name,
            contactById?.remark,
            contactById?.nickname,
            contactByName?.name,
            contactByName?.remark,
            contactByName?.nickname
        ].map(name => this._normalizeLookupName(name)).filter(Boolean));

        const wechatUserName = String(this.app.wechatData?.getUserInfo?.()?.name || '').trim();
        const userKeys = new Set([
            wechatUserName,
            userName,
            this._safeGetContext?.()?.name1
        ].map(name => this._normalizeLookupName(name)).filter(Boolean));
        if (targetKeys.size === 0 && userKeys.size === 0) return '';

        const limit = this._readNonNegativeLimit('wechat-moments-context-limit', 30, 100);
        if (limit <= 0) return '';

        const moments = this.app.wechatData?.getMoments?.();
        if (!Array.isArray(moments) || moments.length === 0) return '';

        const targetViewer = contactById || contactByName || targetChat;
        const userViewer = this.app.wechatData?.getUserInfo?.() || { name: userName };
        const relevantMoments = moments
            .filter((moment) => {
                const authorKey = this._normalizeLookupName(moment?.name);
                if (!authorKey) return false;
                if (userKeys.has(authorKey)) {
                    return this.app.wechatData?.canContactViewMoment?.(moment, targetViewer) !== false;
                }
                if (targetKeys.has(authorKey)) {
                    return this.app.wechatData?.canContactViewMoment?.(moment, userViewer) !== false;
                }
                return false;
            })
            .slice(0, limit);
        if (relevantMoments.length === 0) return '';

        const formatMomentTime = (moment) => {
            const date = String(moment?.date || '').trim();
            const time = String(moment?.time || '').trim();
            if (date && time) return `${date} ${time}`;
            return time || date || '手机时间未知';
        };
        const formatMomentImage = (moment, image, index) => {
            const state = Array.isArray(moment?.imageGenerationStates)
                ? moment.imageGenerationStates[index]
                : null;
            const description = String(state?.description || state?.prompt || '').trim();
            if (description) return `配图${index + 1}：${description}`;

            const raw = typeof image === 'string'
                ? image.trim()
                : String(image?.description || image?.prompt || '').trim();
            if (!raw || /^(?:data:|blob:|https?:\/\/|\/backgrounds\/)/i.test(raw)) {
                return `配图${index + 1}：已发布图片`;
            }
            return `配图${index + 1}：${raw}`;
        };

        const lines = [
            '【当前单聊双方朋友圈】',
            `以下仅包含当前微信好友“${targetChat.name || contactById?.name || contactByName?.name || '当前好友'}”有权查看的双方近期朋友圈及其真实互动。未向该好友开放的动态已被系统剔除，禁止猜测、提及、回应或暗示其内容。评论和回复属于对应动态，只作为双方已知的社交背景，不要将其误当成本轮新微信消息。`
        ];

        relevantMoments.forEach((moment, index) => {
            const authorName = String(moment?.name || '').trim() || '未知发布者';
            const authorKey = this._normalizeLookupName(authorName);
            const authorRole = userKeys.has(authorKey) ? '手机用户本人' : '当前微信好友';
            const text = String(moment?.text || '').trim();
            const images = Array.isArray(moment?.images) ? moment.images : [];
            const likeList = (Array.isArray(moment?.likeList) ? moment.likeList : [])
                .map(name => String(name || '').trim())
                .filter(Boolean);
            const comments = (Array.isArray(moment?.commentList) ? moment.commentList : [])
                .map(comment => ({
                    name: String(comment?.name || '').trim(),
                    text: String(comment?.text || '').trim(),
                    replyTo: String(comment?.replyTo || '').trim()
                }))
                .filter(comment => comment.name && comment.text);

            lines.push('', `--- 朋友圈动态 ${index + 1}（${authorRole}）---`);
            lines.push(`发布者：${authorName}`);
            lines.push(`发布时间：${formatMomentTime(moment)}`);
            lines.push(`正文：${text || (images.length > 0 ? '无文字，仅发布配图' : '无文字')}`);
            images.forEach((image, imageIndex) => lines.push(formatMomentImage(moment, image, imageIndex)));
            lines.push(`点赞：${likeList.length > 0 ? likeList.join('、') : '无'}`);
            if (comments.length > 0) {
                lines.push('评论：');
                comments.forEach((comment) => {
                    const replyText = comment.replyTo ? ` 回复 ${comment.replyTo}` : '';
                    lines.push(`- ${comment.name}${replyText}：${comment.text}`);
                });
            } else {
                lines.push('评论：无');
            }
        });

        return lines.join('\n').trim();
    }

    _buildPhoneCallHistoryContextForSingleChat(chat = null, userName = '用户') {
        const targetChat = chat || this.app.currentChat;
        if (!targetChat || targetChat.type === 'group') return '';

        const contactById = targetChat.contactId
            ? this.app.wechatData?.getContact?.(targetChat.contactId)
            : null;
        const contactByName = this.app.wechatData?.findContactByNameLoose?.(targetChat.name, { includeChats: false });
        const aliasKeys = new Set([
            targetChat.name,
            targetChat.remark,
            targetChat.nickname,
            contactById?.name,
            contactById?.remark,
            contactById?.nickname,
            contactByName?.name,
            contactByName?.remark,
            contactByName?.nickname
        ].map(name => this._normalizeLookupName(name)).filter(Boolean));
        if (aliasKeys.size === 0) return '';

        let callHistory = null;
        try {
            const phoneCallData = window.VirtualPhone?.phoneApp?.phoneCallData;
            if (phoneCallData?.getCallHistory) {
                callHistory = phoneCallData.getCallHistory();
            } else {
                const storage = window.VirtualPhone?.storage || this.app?.storage;
                const saved = storage?.get?.('phone_call_history', null);
                if (saved) {
                    callHistory = typeof saved === 'string' ? JSON.parse(saved) : saved;
                }
            }
        } catch (e) {
            console.warn('[微信] 读取通话 App 历史记录失败:', e);
            return '';
        }

        if (!Array.isArray(callHistory) || callHistory.length === 0) return '';

        const matchedCalls = callHistory.filter(record => {
            const callerKey = this._normalizeLookupName(record?.caller);
            return callerKey
                && aliasKeys.has(callerKey)
                && record?.status === 'answered'
                && Array.isArray(record?.transcript)
                && record.transcript.length > 0;
        });
        if (matchedCalls.length === 0) return '';

        const callLimit = this._readNonNegativeLimit('phone-call-limit', 10);
        if (callLimit <= 0) return '';

        const contactName = String(targetChat.name || matchedCalls[0]?.caller || '当前好友').trim();
        let text = `【📞 与 ${contactName} 的通话 App 历史记录】\n`;
        text += '以下内容来自独立“通话”App，仅作为你们已经发生过的通话时间线和对话背景；不要逐字复述。\n\n';

        matchedCalls.forEach(record => {
            const dateTime = `${record.date || ''} ${record.time || ''}`.trim();
            const duration = record.duration ? `，时长 ${record.duration}` : '';
            text += `━━━ ${dateTime || '历史通话'}${duration} ━━━\n`;
            record.transcript.slice(-callLimit).forEach(message => {
                const speaker = message?.from === 'me' ? userName : contactName;
                const content = String(message?.text || '').trim();
                if (content) text += `${speaker}: ${content}\n`;
            });
            text += '\n';
        });

        return text.trim();
    }

    _buildPhoneSmsHistoryContextForSingleChat(chat = null, userName = '用户') {
        const targetChat = chat || this.app.currentChat;
        if (!targetChat || targetChat.type === 'group') return '';

        const contactById = targetChat.contactId
            ? this.app.wechatData?.getContact?.(targetChat.contactId)
            : null;
        const contactByName = this.app.wechatData?.findContactByNameLoose?.(targetChat.name, { includeChats: false });
        const aliasKeys = new Set([
            targetChat.name,
            targetChat.remark,
            targetChat.nickname,
            contactById?.name,
            contactById?.remark,
            contactById?.nickname,
            contactByName?.name,
            contactByName?.remark,
            contactByName?.nickname
        ].map(name => this._normalizeLookupName(name)).filter(Boolean));
        if (aliasKeys.size === 0) return '';

        let conversations = null;
        try {
            const phoneCallData = window.VirtualPhone?.phoneApp?.phoneCallData;
            if (phoneCallData?.getSmsConversations) {
                conversations = phoneCallData.getSmsConversations();
            } else {
                const storage = window.VirtualPhone?.storage || this.app?.storage;
                const saved = storage?.get?.('phone_call_sms_conversations', null);
                if (saved) {
                    conversations = typeof saved === 'string' ? JSON.parse(saved) : saved;
                }
            }
        } catch (e) {
            console.warn('[微信] 读取通话 App 短信记录失败:', e);
            return '';
        }

        if (!Array.isArray(conversations) || conversations.length === 0) return '';

        const matchedConversations = conversations.filter(conversation => {
            const contactKey = this._normalizeLookupName(conversation?.name);
            return contactKey
                && aliasKeys.has(contactKey)
                && Array.isArray(conversation?.messages)
                && conversation.messages.length > 0;
        });
        if (matchedConversations.length === 0) return '';

        const smsLimit = this._readNonNegativeLimit('phone-sms-limit', 20);
        if (smsLimit <= 0) return '';

        const recentMessages = matchedConversations
            .flatMap((conversation, conversationIndex) => conversation.messages.map((message, messageIndex) => ({
                message,
                order: conversationIndex * 100000 + messageIndex
            })))
            .filter(item => String(item.message?.text || item.message?.content || '').trim())
            .sort((left, right) => {
                const leftCreatedAt = Number(left.message?.createdAt || 0);
                const rightCreatedAt = Number(right.message?.createdAt || 0);
                if (leftCreatedAt > 0 && rightCreatedAt > 0 && leftCreatedAt !== rightCreatedAt) {
                    return leftCreatedAt - rightCreatedAt;
                }
                return left.order - right.order;
            })
            .slice(-smsLimit)
            .map(item => item.message);
        if (recentMessages.length === 0) return '';

        const contactName = String(targetChat.name || matchedConversations[0]?.name || '当前好友').trim();
        let text = `【💬 与 ${contactName} 的短信 App 历史记录】\n`;
        text += '以下内容来自独立“通话”App，仅作为你们已经发生过的短信时间线和对话背景；不要逐字复述。\n\n';
        let lastDate = '';

        recentMessages.forEach(message => {
            const date = String(message?.date || '').trim();
            if (date && date !== lastDate) {
                text += `━━━ ${date} ━━━\n`;
                lastDate = date;
            }
            const time = message?.time ? `[${message.time}] ` : '';
            const speaker = message?.direction === 'outgoing' || message?.from === 'me'
                ? userName
                : contactName;
            const content = String(message?.text || message?.content || '').trim();
            if (content) text += `${time}${speaker}: ${content}\n`;
        });

        return text.trim();
    }

    _getCallPromptFeature(callMode, targetChat = null) {
        const chat = targetChat || this.app.currentChat;
        if (chat?.type === 'group') {
            return callMode === 'video' ? 'groupVideoCall' : 'groupVoiceCall';
        }
        return callMode === 'video' ? 'videoCall' : 'voiceCall';
    }

    _extractWechatBlockByName(content, blockName = '') {
        const source = String(content || '').trim();
        const safeName = String(blockName || '').trim();
        if (!source || !safeName || !source.includes('---')) return source;

        const blockRegex = new RegExp(`---${this._escapeRegExp(safeName)}---([\\s\\S]*?)(?=---[^-]+---|$)`, 'i');
        const matched = source.match(blockRegex);
        return matched ? String(matched[1] || '').trim() : source;
    }

    _parseCallReplyEntries(rawText, { contactName = '', participants = [], groupName = '', isGroupCall = false } = {}) {
        const groupCall = isGroupCall === true || (Array.isArray(participants) && participants.length > 0);
        let content = this._extractWechatTagPayloadOrSelf(rawText);
        if (!content) return [];

        if (groupCall) {
            content = this._extractWechatBlockByName(content, groupName);
        }

        const lines = content
            .split(/\|\|\||\n+/)
            .map(line => String(line || '').trim())
            .filter(Boolean);

        const entries = [];
        const fallbackSender = groupCall ? (participants[0] || contactName || '群成员') : (contactName || '对方');
        let pendingSender = '';

        for (let line of lines) {
            if (/^(接听|answer)$/i.test(line)) continue;
            if (/^(拒绝|reject)$/i.test(line)) continue;
            if (/^type[：:]/i.test(line) || /^date[：:]/i.test(line)) continue;

            const senderOnlyMatch = /^([^:：]{1,20})[：:]\s*$/.exec(line);
            if (groupCall && senderOnlyMatch) {
                pendingSender = this._normalizeGroupParticipantName(senderOnlyMatch[1], participants);
                continue;
            }

            let sender = '';
            let text = '';

            const timedGroupMatch = /^\[[0-9A-Za-z:：]+\]\s*([^:：]{1,20})[：:]\s*(.+)$/.exec(line);
            const simpleGroupMatch = /^([^:：]{1,20})[：:]\s*(.+)$/.exec(line);

            if (groupCall && timedGroupMatch) {
                sender = this._normalizeGroupParticipantName(timedGroupMatch[1], participants);
                text = timedGroupMatch[2];
            } else if (groupCall && simpleGroupMatch) {
                sender = this._normalizeGroupParticipantName(simpleGroupMatch[1], participants);
                text = simpleGroupMatch[2];
            } else if (groupCall) {
                sender = pendingSender || fallbackSender;
                text = line;
            } else {
                sender = fallbackSender;
                text = line;
                if (contactName) {
                    const senderPrefixRegex = new RegExp(`^${this._escapeRegExp(contactName)}\\s*[：:]\\s*`);
                    text = text.replace(senderPrefixRegex, '');
                }
            }

            text = String(text || '')
                .replace(/^\[[0-9A-Za-z:：]+\]\s*/, '')
                .replace(/^from\s+\S+[：:]\s*/i, '');
            text = this._stripCallSpeechPrefix(text).trim();
            if (!text) {
                pendingSender = '';
                continue;
            }

            entries.push({
                sender: sender || fallbackSender,
                text
            });
            pendingSender = '';
        }

        return entries;
    }

    _getOnlineOverridePrompt(promptManager, replacements = {}) {
        let text = '';
        try {
            text = promptManager?.getPromptForFeature?.('wechat', 'override') || '';
        } catch (e) {
            console.warn('⚠️ 获取微信破限词失败:', e);
        }
        text = String(text || '').trim();
        if (!text) return '';
        Object.entries(replacements || {}).forEach(([key, value]) => {
            text = text.replace(new RegExp(`\\{\\{${this._escapeRegExp(key)}\\}\\}`, 'g'), String(value ?? ''));
        });
        return text.trim();
    }

    _formatPersonalImageTagRows(rows = []) {
        const normalized = (Array.isArray(rows) ? rows : [])
            .map((item) => {
                const name = String(item?.name || '').trim();
                const tags = String(item?.tags || '')
                    .split(/[,，\n]+/)
                    .map(tag => tag.trim())
                    .filter(Boolean)
                    .join(', ');
                return name && tags ? `${name}：${tags}` : '';
            })
            .filter(Boolean);
        return normalized.length > 0 ? normalized.join('\n') : '暂无';
    }

    _buildWechatPersonalImageTagInfo({ targetChat = null, isGroupChat = false } = {}) {
        const contacts = this.app?.wechatData?.getContacts?.() || [];
        const userInfo = this.app?.wechatData?.getUserInfo?.() || {};
        const userTags = String(userInfo?.naiPromptTags || userInfo?.imageTags || '').trim();
        const userRow = userTags ? [{ name: '{{user}}', tags: userTags }] : [];
        if (!Array.isArray(contacts) || contacts.length === 0) {
            return this._formatPersonalImageTagRows(userRow);
        }

        if (isGroupChat) {
            const participants = this._collectGroupParticipantsForFilter(targetChat || this.app.currentChat, this._safeGetContext());
            const participantKeys = new Set(participants.map(name => this._normalizeLookupName(name)).filter(Boolean));
            return this._formatPersonalImageTagRows([
                ...userRow,
                ...contacts
                .filter(contact => participantKeys.has(this._normalizeLookupName(contact?.name)))
                .map(contact => ({
                    name: contact?.name,
                    tags: contact?.naiPromptTags || contact?.imageTags
                }))
            ]);
        }

        const chatName = String(targetChat?.name || '').trim();
        const contactId = String(targetChat?.contactId || '').trim();
        const contact = (contactId ? this.app.wechatData?.getContact?.(contactId) : null)
            || this.app.wechatData?.findContactByNameLoose?.(chatName, { includeChats: false })
            || contacts.find(item => this._normalizeLookupName(item?.name) === this._normalizeLookupName(chatName));
        return this._formatPersonalImageTagRows([
            ...userRow,
            ...(contact ? [{
                name: contact.name || chatName,
                tags: contact.naiPromptTags || contact.imageTags
            }] : [])
        ]);
    }

    _renderGroupCallParticipantsStrip(chat = null) {
        const targetChat = chat || this.app.currentChat;
        if (!targetChat || targetChat.type !== 'group') return '';

        const userInfo = this.app.wechatData.getUserInfo?.() || {};
        const members = this._getGroupChatParticipants(targetChat);
        const participantItems = [
            {
                name: userInfo.name || '我',
                avatar: userInfo.avatar || '',
                isSelf: true
            },
            ...members.map(name => ({
                name,
                avatar: this.app.wechatData.findContactByNameLoose?.(name, { includeChats: true })?.avatar || ''
            }))
        ].slice(0, 8);

        return `
            <div style="display:flex; gap:8px; overflow-x:auto; padding:6px 0 2px; -ms-overflow-style:none; scrollbar-width:none;">
                ${participantItems.map(item => `
                    <div style="display:flex; flex-direction:column; align-items:center; min-width:44px; flex-shrink:0;">
                        <div class="call-avatar-fix" style="width:34px; height:34px; border-radius:50%; overflow:hidden; background:rgba(255,255,255,0.72); box-shadow:0 2px 8px rgba(0,0,0,0.08);">
                            ${this.app.renderAvatar(item.avatar, item.isSelf ? '😊' : '👤', item.name)}
                        </div>
                        <div style="margin-top:4px; font-size:9px; color:rgba(0,0,0,0.58); max-width:52px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${item.name}</div>
                    </div>
                `).join('')}
            </div>
        `;
    }

    _restartPendingTimerIfNeeded(preferredChatId = null) {
        if (!this.isOnlineMode() || this.pendingChatIds.size === 0) {
            clearTimeout(this.batchTimer);
            return;
        }

        const pendingIds = Array.from(this.pendingChatIds || []).map(id => String(id || '').trim()).filter(Boolean);
        const sendableIds = pendingIds.filter(id => this._isPendingChatSendable(id));
        clearTimeout(this.batchTimer);
        if (sendableIds.length === 0) {
            this.hideTypingStatus();
            return;
        }

        this.batchTimer = setTimeout(() => this.triggerAI(), 6000);
        const visibleChatId = String(preferredChatId || this.app.currentChat?.id || '').trim();
        if (visibleChatId && this.pendingChatIds.has(visibleChatId)) {
            if (this._isPendingChatSendable(visibleChatId)) {
                this.showTypingStatus('等待回复', visibleChatId);
            } else {
                this.hideTypingStatus();
            }
        }
    }

    _resetAiReplyTimeCursor() {
        this._aiReplyTimeCursor = null;
        this._aiReplyTimestampCursor = null;
    }

    _formatWechatTimeFromTimestamp(timestamp) {
        const dateObj = new Date(Number(timestamp || 0));
        if (!Number.isFinite(dateObj.getTime())) return '';
        return `${String(dateObj.getHours()).padStart(2, '0')}:${String(dateObj.getMinutes()).padStart(2, '0')}`;
    }



    _formatWechatDateFromTimestamp(timestamp) {
        const dateObj = new Date(Number(timestamp || 0));
        if (!Number.isFinite(dateObj.getTime())) return '';
        return `${dateObj.getFullYear()}年${String(dateObj.getMonth() + 1).padStart(2, '0')}月${String(dateObj.getDate()).padStart(2, '0')}日`;
    }

    _normalizeWechatDateDisplay(dateText = '') {
        return String(dateText || '').replace(/^0+(\d{1,6}年)/, '$1');
    }


    _handleManualTimeAdvance(input, text, targetChatId, options = {}) {
        const parsedTime = this._parseManualTimeAdvanceCommand(text);
        if (!parsedTime || !targetChatId) return false;
        const preserveDraft = options?.preserveDraft === true;

        const timeManager = window.VirtualPhone?.timeManager;
        if (typeof timeManager?.setTime === 'function') {
            timeManager.setTime(parsedTime.time, parsedTime.date, parsedTime.weekday, { force: true });
            window.VirtualPhone?.checkCalendarScheduleReminders?.(timeManager.getCurrentStoryTime?.() || parsedTime);
        }

        this.app.wechatData.addMessage(targetChatId, {
            from: 'system',
            type: 'time_marker',
            content: '',
            time: parsedTime.time,
            date: parsedTime.date,
            weekday: parsedTime.weekday,
            timestamp: parsedTime.timestamp,
            isTimeMarker: true,
            hiddenFromPrompt: true,
            hiddenFromPreview: true
        });

        if (!preserveDraft) {
            input.value = '';
            this.inputText = '';
            this.activeQuote = null;
        }

        if (!preserveDraft) {
            const quoteBar = document.querySelector('.active-quote-bar');
            if (quoteBar) quoteBar.remove();
        }

        const messages = this.app.wechatData.getMessages(targetChatId);
        const userInfo = this.app.wechatData.getUserInfo();
        this.smartUpdateMessages(messages, userInfo, { chatId: targetChatId });

        this.app.phoneShell?.updateStatusBarTime?.();
        window.VirtualPhone?.home?.render?.({ forceDomRefresh: true });
        return true;
    }

    _getWechatWeekdayFromTimestamp(timestamp, fallback = '星期一') {
        const dateObj = new Date(Number(timestamp || 0));
        if (!Number.isFinite(dateObj.getTime())) return fallback || '星期一';
        const weekdays = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
        return weekdays[dateObj.getDay()] || fallback || '星期一';
    }

    _getWechatReplySecondsToAdd(content = '', { isFirstInReplyBatch = false } = {}) {
        const text = String(content || '').replace(/\s+/g, '').trim();
        if (isFirstInReplyBatch) {
            return text.length <= 12 ? 6 + Math.floor(Math.random() * 10) : 12 + Math.floor(Math.random() * 18);
        }
        if (!text) return 3 + Math.floor(Math.random() * 4);
        const readingSeconds = Math.ceil(text.length * 0.9);
        const randomThinkSeconds = 3 + Math.floor(Math.random() * 8);
        return Math.max(4, Math.min(55, readingSeconds + randomThinkSeconds));
    }

    _isShortWechatReplyForTimeline(content = '') {
        const text = String(content || '').replace(/\s+/g, '').trim();
        if (!text) return false;

        const timeManager = window.VirtualPhone?.timeManager;
        if (typeof timeManager?.getWechatMessageMinutesToAdd === 'function') {
            const minutes = Number(timeManager.getWechatMessageMinutesToAdd(text, { inBatch: true }));
            if (Number.isFinite(minutes)) {
                return minutes <= 0;
            }
        }

        return text.length <= 12;
    }

    _buildShortWechatReplyGapMap(messageList = []) {
        const extras = new Map();
        if (!Array.isArray(messageList) || messageList.length <= 2) {
            return extras;
        }

        const flushRun = (runIndexes) => {
            if (runIndexes.length <= 2) return;
            for (let i = 2; i < runIndexes.length; i++) {
                const targetIndex = runIndexes[i];
                const randomExtraMinutes = 1 + Math.floor(Math.random() * 3); // 1~3分钟随机分散
                extras.set(targetIndex, randomExtraMinutes);
            }
        };

        let shortRun = [];
        for (let i = 0; i < messageList.length; i++) {
            const msg = messageList[i] || {};
            const cleanContent = this.cleanAbnormalSpaces(msg.content);
            const normalizedTextContent = this._stripCallSpeechPrefix(cleanContent);
            const special = msg.specialMessage || this.parseSpecialMessage(cleanContent);
            const isShortTextReply = !special && this._isShortWechatReplyForTimeline(normalizedTextContent);

            if (isShortTextReply) {
                shortRun.push(i);
            } else {
                flushRun(shortRun);
                shortRun = [];
            }
        }
        flushRun(shortRun);
        return extras;
    }

    _applyAiReplyTimeline(messageObj, fallbackContent = '', options = {}) {
        if (!messageObj || typeof messageObj !== 'object') return;

        const contentText = String(messageObj.content || fallbackContent || '').trim();
        if (this._shouldUseRealTimeForOnlineChat(options)) {
            let baseTimestamp = Number(this._aiReplyTimestampCursor || options?.baseTimestamp || storyNowWallFallback(window).ms);
            if (!Number.isFinite(baseTimestamp) || baseTimestamp <= 0) baseTimestamp = storyNowWallFallback(window).ms;

            let minutesToAdd = contentText.length <= 12 ? 0 : 1;
            const isFirstInReplyBatch = options?.isFirstInReplyBatch === true;
            if (isFirstInReplyBatch) {
                const startedAt = Number(this._aiReplyRequestStartedAt || 0);
                if (Number.isFinite(startedAt) && startedAt > 0) {
                    const waitedMs = Math.max(0, Date.now() - startedAt);
                    if (waitedMs > 60 * 1000) messageObj.forceTimeDivider = true;
                    minutesToAdd = Math.max(minutesToAdd, Math.max(0, Math.floor(waitedMs / (60 * 1000))));
                }
            }

            minutesToAdd += Math.max(0, Number(options?.extraGapMinutes) || 0);
            let nextTimestamp = baseTimestamp + (Math.max(0, minutesToAdd) * 60 * 1000);
            nextTimestamp += this._getWechatReplySecondsToAdd(contentText, { isFirstInReplyBatch }) * 1000;

            messageObj.time = this._formatWechatTimeFromTimestamp(nextTimestamp) || messageObj.time;
            messageObj.date = messageObj.date || this._formatWechatDateFromTimestamp(nextTimestamp);
            messageObj.weekday = messageObj.weekday || this._getWechatWeekdayFromTimestamp(nextTimestamp, '');
            messageObj.timestamp = nextTimestamp;
            messageObj.realTimestamp = storyNowWallFallback(window).ms;
            this._aiReplyTimestampCursor = nextTimestamp;
            this._aiReplyTimeCursor = {
                time: messageObj.time,
                date: messageObj.date,
                weekday: messageObj.weekday,
                timestamp: nextTimestamp
            };
            return;
        }

        const timeManager = window.VirtualPhone?.timeManager;
        if (!timeManager?.getCurrentStoryTime) return;

        let cursor = this._aiReplyTimeCursor || timeManager.getCurrentStoryTime();
        if (!cursor?.time || !cursor?.date) {
            cursor = timeManager.getCurrentStoryTime();
        }
        const cursorTimestamp = Number(this._aiReplyTimestampCursor || cursor.timestamp || 0);
        if (Number.isFinite(cursorTimestamp) && cursorTimestamp > 0) {
            cursor = {
                ...cursor,
                timestamp: cursorTimestamp,
                time: this._formatWechatTimeFromTimestamp(cursorTimestamp) || cursor.time,
                date: this._formatWechatDateFromTimestamp(cursorTimestamp) || cursor.date,
                weekday: this._getWechatWeekdayFromTimestamp(cursorTimestamp, cursor.weekday)
            };
        }

        // 线上微信聊天统一由插件推进时间，忽略 AI 输出的显式时间，避免模型乱算时间造成跳时序。
        const hasExplicitTime = false;
        if (hasExplicitTime) {
            if (!messageObj.date) messageObj.date = cursor?.date || '';
            if (!messageObj.weekday) messageObj.weekday = cursor?.weekday || '';
            if (typeof timeManager.setTime === 'function' && messageObj.date) {
                timeManager.setTime(messageObj.time, messageObj.date, messageObj.weekday || null);
            }
            this._aiReplyTimeCursor = timeManager.getCurrentStoryTime();
            return;
        }

        let minutesToAdd = 1;
        if (typeof timeManager.getWechatMessageMinutesToAdd === 'function') {
            minutesToAdd = timeManager.getWechatMessageMinutesToAdd(contentText, { inBatch: true });
        } else {
            minutesToAdd = contentText.length <= 12 ? 0 : 1;
        }

        const isFirstInReplyBatch = options?.isFirstInReplyBatch === true;
        if (isFirstInReplyBatch) {
            const startedAt = Number(this._aiReplyRequestStartedAt || 0);
            if (Number.isFinite(startedAt) && startedAt > 0) {
                const waitedMs = Math.max(0, Date.now() - startedAt);
                if (waitedMs > 60 * 1000) {
                    // 首条回复等待超过 1 分钟时，强制显示时间胶囊（渲染层识别）
                    messageObj.forceTimeDivider = true;
                }
                const waitedMinutes = Math.max(0, Math.floor(waitedMs / (60 * 1000)));
                minutesToAdd = Math.max(minutesToAdd, waitedMinutes);
            }
        }
        const extraGapMinutes = Math.max(0, Number(options?.extraGapMinutes) || 0);
        if (extraGapMinutes > 0) {
            minutesToAdd += extraGapMinutes;
        }
        minutesToAdd = Math.max(0, Number(minutesToAdd) || 0);

        let nextTime = cursor;
        if (typeof timeManager.addMinutesToStoryTime === 'function') {
            nextTime = timeManager.addMinutesToStoryTime(cursor, minutesToAdd);
        }
        let nextTimestamp = Number(nextTime?.timestamp || cursor?.timestamp || 0);
        if (Number.isFinite(nextTimestamp) && nextTimestamp > 0) {
            nextTimestamp += this._getWechatReplySecondsToAdd(contentText, { isFirstInReplyBatch }) * 1000;
            nextTime = {
                ...nextTime,
                timestamp: nextTimestamp,
                time: this._formatWechatTimeFromTimestamp(nextTimestamp) || nextTime?.time || cursor?.time,
                date: this._formatWechatDateFromTimestamp(nextTimestamp) || nextTime?.date || cursor?.date,
                weekday: this._getWechatWeekdayFromTimestamp(nextTimestamp, nextTime?.weekday || cursor?.weekday)
            };
        }

        messageObj.time = nextTime?.time || cursor?.time || messageObj.time;
        messageObj.date = messageObj.date || nextTime?.date || cursor?.date;
        messageObj.weekday = messageObj.weekday || nextTime?.weekday || cursor?.weekday;
        if (Number.isFinite(nextTimestamp) && nextTimestamp > 0) {
            messageObj.timestamp = nextTimestamp;
        }

        if (typeof timeManager.setTime === 'function' && messageObj.time && messageObj.date) {
            timeManager.setTime(messageObj.time, messageObj.date, messageObj.weekday || null);
            window.VirtualPhone?.checkCalendarScheduleReminders?.(timeManager.getCurrentStoryTime?.() || {
                time: messageObj.time,
                date: messageObj.date,
                weekday: messageObj.weekday
            });
        }

        this._aiReplyTimeCursor = timeManager.getCurrentStoryTime();
        this._aiReplyTimestampCursor = Number(messageObj.timestamp || nextTime?.timestamp || 0) || null;
    }

    _getMessageTimelineFields(messageObj = {}) {
        return {
            time: messageObj.time,
            date: messageObj.date,
            weekday: messageObj.weekday,
            timestamp: messageObj.timestamp,
            realTimestamp: messageObj.realTimestamp
        };
    }

    _attachMessageTimelineFields(target = {}, source = {}) {
        return {
            ...target,
            ...this._getMessageTimelineFields(source)
        };
    }
renderChatRoom(chat) {
        const scope = String(this.app.storage?.currentConversationId || '') + ':' + String(chat.id);
        if (this._inputBufferScope !== scope) { this.inputText = ''; this._inputBufferScope = scope; }
        const messages = this.app.wechatData.getMessages(chat.id);
        const userInfo = this.app.wechatData.getUserInfo();
        /* [R14-O7] **首屏也走尾部窗口**。修前这里直接
         *   `${this.renderMessagesWithDateDividers(messages, userInfo)}` —— 把**全量**铺进 DOM。
         *   前期实测：5000 条的会话，首屏交给渲染函数的数组长度是 **5000**。
         *   R4-O4 只改了 `_refreshCurrentChatMessages` 的回退路径，首屏这条路径漏了。
         *   切片只影响**交给渲染函数的数组** —— 不改数据源、不删历史。 */
        const win = tailWindowOf(messages, {
            loaded: this._windowSizeOf(chat.id), pageSize: CHAT_WINDOW_SIZE
        });
        this._lastRenderedWindow = win;
        /* [v18 · 万条兜底切片引擎真实接入]
         *   virtual-slice-scrolling-fps-booster 自投产起全仓无人 import。
         *   它与其他两份虚拟滚动的分工是**极端场景兜底**：
         *   会话总量 ≥2000 条时，这条路径给出「如果按滚动位置硬切，应该渲染哪一段」，
         *   用于在真机上量化「tailWindowOf 的 200 条窗口是否真的够」。
         *   ★ 只读不留改：tailWindowOf 是当前唯一渲染口径，这里不替换它。 */
        try {
            const total = Array.isArray(messages) ? messages.length : 0;
            if (total >= 2000) {
                const lc = window.VirtualPhone?._lifecycleHandle;
                const booster = lc?.engine?.sliceBooster;
                if (booster) {
                    const probe = booster.computeSlice?.(Math.max(0, Number(this._lastScrollTop) || 0), total);
                    if (probe) {
                        window.VirtualPhone._hugeSliceRead = {
                            at: Date.now(), chatId: String(chat.id || ''), total,
                            windowSize: CHAT_WINDOW_SIZE,
                            sliceStart: probe.startIndex, sliceEnd: probe.endIndex,
                            renderedCount: probe.renderedCount,
                            windowCoversSlice: (total - CHAT_WINDOW_SIZE) <= probe.startIndex
                        };
                        if (lc.read && lc.read.calls) lc.read.calls.listSlice += 1;
                        lc.expose?.();
                    }
                }
            }
        } catch (_e) { /* 兜底读数失败不影响首屏渲染 */ }
        this._lastRenderedMsgIds = this._lastRenderedMsgIds || {};
        this._lastRenderedMsgIds[String(chat.id || '')] = messages.map(m => String(m?.id ?? ''));
        const isCurrentChatSending = this.isSending && String(this._activeSendingChatId || '') === String(chat.id || '');
        const hasInputText = String(this.inputText || '').trim() !== '';
        const rightButtonIsMore = !isCurrentChatSending && !hasInputText;
        const safeChatId = this._escapeHtml(String(chat?.id || '').trim());
        const inputAreaStyle = this.showQuickReplies
            ? ' backdrop-filter: none !important; -webkit-backdrop-filter: none !important; border-top: none !important;'
            : '';
        const inputBarStyle = this.showQuickReplies
            ? ''
            : '';

        return `
    <div class="chat-room" data-chat-id="${safeChatId}">
                <div class="chat-messages" id="chat-messages" data-chat-id="${safeChatId}">
                    ${this.renderLoadEarlierEntry(win)}
                    ${this._windowedFirstPaintHtml(win.items, userInfo, chat.id)}
                </div>

                <!-- 输入区 -->
                <div class="chat-input-area" style="${inputAreaStyle}">
                    <!-- 表情面板 -->
                    ${this.showEmoji ? this.renderEmojiPanel() : ''}

                    <!-- 更多功能面板 -->
                    ${this.showMore ? this.renderMorePanel() : ''}

                    <!-- 快捷回复面板 -->
                    ${this.showQuickReplies ? this.renderQuickReplyPanel() : ''}

                    <!-- 引用预览栏 - 仿真实微信浅灰条 -->
                    ${this.activeQuote ? `<div class="active-quote-bar" style="padding: 2px 8px; background: rgba(0,0,0,0.05); font-size: 10px; color: #888; display: flex; justify-content: space-between; align-items: center; line-height: 1.2;"><div style="overflow: hidden; text-overflow: ellipsis; white-space: nowrap; flex: 1;">${this._escapeHtml(this.activeQuote.sender)}: ${this._escapeHtml(this.activeQuote.content.length > 20 ? this.activeQuote.content.substring(0, 20) + '...' : this.activeQuote.content)}</div><button aria-label="关闭" id="cancel-quote-btn" style=""><i class="fa-solid fa-xmark"></i></button></div>` : ''}

                    <!-- 输入行 -->
                    <div class="chat-input-bar" style="display: flex; align-items: center; justify-content: space-between; ${inputBarStyle}">
                        <div style="display: flex; align-items: center; gap: 0px;">
                            <!-- [R28-EO8] 真跨 App 粘贴：门控在 config/cross-app-clipboard.js，
                                 这里只把「内核怎么说」翻译成「输入框里发生了什么」。 -->
                            <button class="input-btn" id="clip-paste-btn" title="粘贴剪贴板最近一条">
                                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
                                    <rect x="8" y="3" width="8" height="4" rx="1"/>
                                    <path d="M16 5h2a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h2"/>
                                </svg>
                            </button>
                            <button class="input-btn" id="quick-reply-btn" title="快捷回复">
                                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round">
                                    <rect x="4" y="4" width="5.4" height="5.4" rx="1.15"/>
                                    <rect x="14.6" y="4" width="5.4" height="5.4" rx="1.15"/>
                                    <rect x="4" y="14.6" width="5.4" height="5.4" rx="1.15"/>
                                    <rect x="14.6" y="14.6" width="5.4" height="5.4" rx="1.15"/>
                                </svg>
                            </button>
                            <button class="input-btn" id="regenerate-btn" title="重新生成">
                                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/></svg>
                            </button>
                        </div>
                        <div class="chat-input-wrapper" style="flex: 1; margin: 0;">
                            <input type="text" class="chat-input" id="chat-input"
                                   style=""
                                   placeholder="${this._escapeHtml(this._getQuickReplyInputPlaceholder())}" value="${this._escapeHtml(this.inputText)}">
                        </div>
                        <div style="display: flex; align-items: center; gap: 0px;">
                            <button class="input-btn" id="voice-input-btn" title="按住说话 / 语音输入" style="position: relative; color: #555;">
                                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="2" width="6" height="11" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2"/><line x1="12" y1="19" x2="12" y2="22"/></svg>
                            </button>
                            <button class="input-btn" id="emoji-btn" title="表情">
                                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M8 14s1.5 2 4 2 4-2 4-2"/><line x1="9" y1="9" x2="9.01" y2="9"/><line x1="15" y1="9" x2="15.01" y2="9"/></svg>
                            </button>
                            <button class="input-btn" id="send-btn" data-mode="${rightButtonIsMore ? 'more' : 'send'}" style="color: ${isCurrentChatSending ? '#ff3b30' : (rightButtonIsMore ? '#555' : '#07c160')};">
                                ${isCurrentChatSending
                ? `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><rect x="9" y="9" width="6" height="6"/></svg>`
                : rightButtonIsMore
                    ? `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="16"/><line x1="8" y1="12" x2="16" y2="12"/></svg>`
                    : `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>`
            }
                            </button>
                        </div>
                    </div>
                </div>
            </div>
        `;
    }

    /** [R28-BO18] 长列表读数（设置页读数卡与导出共用）：只回答位置账，不回答帧率。 */
    longlistReadings() {
        const chatId = String(this.app?.currentChat?.id || '').trim();
        return readingsOf({
            container: chatId ? this._getVisibleChatMessagesContainer(chatId) : null,
            range: this._lastWindowedRange,
            baseOffset: Number(this._lastWindowedBase?.baseOffset) || 0,
            mode: normalizeStreamMode(this.app?.storage?.get?.(WINDOWED_STREAM_KEY)) === WINDOWED_STREAM_MODE.WINDOWED ? 'windowed' : 'full',
            standing: this._longlistSurface || (this._longlistSurface = longlistSelfCheck()),
            resolved: this._lastLonglistResolved || null,
            by: this._lastLonglist?.by || '',
            nodeBudget: WINDOWED_STREAM_LIMIT,
        });
    }
    _windowedStreamHeightOf(chatId) {
        const key = String(chatId || '').trim();
        if (!key) return { heights: [], avg: WINDOWED_STREAM_ROW_HEIGHT };
        if (!(this._windowedHeightsByChat instanceof Map)) this._windowedHeightsByChat = new Map();
        let entry = this._windowedHeightsByChat.get(key);
        if (!entry) {
            entry = { heights: [], avg: WINDOWED_STREAM_ROW_HEIGHT };
            this._windowedHeightsByChat.set(key, entry);
        }
        return entry;
    }
    /** 把容器里已物化的行高写回台账（真实高度，不是固定 68px 估算）。 */
    _windowedStreamCaptureHeights(container, chatId) {
        if (!container?.querySelectorAll) return;
        const entry = this._windowedStreamHeightOf(chatId);
        const rows = container.querySelectorAll('.chat-message[data-message-index]');
        let sum = 0;
        let count = 0;
        rows.forEach((el) => {
            const idx = Number.parseInt(el?.dataset?.messageIndex || '', 10);
            const h = Number(el?.getBoundingClientRect?.().height || 0);
            if (!Number.isInteger(idx) || idx < 0 || h <= 0) return;
            entry.heights[idx] = h;
            sum += h;
            count += 1;
        });
        if (count > 0) entry.avg = Math.max(1, Math.round(sum / count));
    }
    /** `baseOffset` = 尾部窗口第一条在全量数组里的全局下标；节点 `data-message-index` 用全局下标。 */
    _windowedStreamHtml(messages, userInfo, range, chatId = '', baseOffset = 0) {
        const entries = windowItems(messages, range);
        const html = this.renderMessagesWithDateDividers(entries.map(x => x.item), userInfo, baseOffset + range.startIndex);
        const top = Number(range.topSpacer) || 0;
        const bottom = Number(range.bottomSpacer) || 0;
        return `<div class="wechat-window-spacer" data-window-spacer="top" style="height:${top}px;min-height:${top}px;flex:0 0 ${top}px;pointer-events:none"></div>${html}<div class="wechat-window-spacer" data-window-spacer="bottom" style="height:${bottom}px;min-height:${bottom}px;flex:0 0 ${bottom}px;pointer-events:none"></div>`;
    }
    _windowedFirstPaintHtml(messages, userInfo, chatId) {
        const list = Array.isArray(messages) ? messages : [];
        if (normalizeStreamMode(this.app?.storage?.get?.(WINDOWED_STREAM_KEY)) !== WINDOWED_STREAM_MODE.WINDOWED || list.length <= WINDOWED_STREAM_LIMIT) {
            return this.renderMessagesWithDateDividers(list, userInfo);
        }
        const baseOffset = this._windowedBaseOffsetOf(chatId, list);
        const entry = this._windowedStreamHeightOf(chatId);
        const heights = baseOffset > 0 ? entry.heights.slice(baseOffset, baseOffset + list.length) : entry.heights;
        const approxTotal = entry.avg * list.length;
        const range = computeWindowedRange(list.length, Math.max(0, approxTotal - 640), 640, {
            maxNodes: WINDOWED_STREAM_LIMIT, heights, avgRowHeight: entry.avg
        });
        this._lastWindowedRange = range;
        this._lastWindowedBase = { chatId: String(chatId || ''), baseOffset };
        return this._windowedStreamHtml(list, userInfo, range, chatId, baseOffset);
    }
    /** 尾部窗口在全量里的起点：优先按会话记录，其次从数据源长度反推。 */
    _windowedBaseOffsetOf(chatId, list) {
        const key = String(chatId || '').trim();
        const cached = this._lastWindowedBase;
        if (cached && cached.chatId === key && Number.isInteger(cached.baseOffset)) return cached.baseOffset;
        const total = Number(this.app?.wechatData?.getMessages?.(key)?.length || list.length || 0);
        return Math.max(0, total - (Array.isArray(list) ? list.length : 0));
    }
    bindWindowedStreamEvents(container = null) {
        const target = container || this.getCurrentWechatView?.()?.querySelector?.('#chat-messages') || document.getElementById('chat-messages');
        if (!target || target._windowedStreamScrollBound) return;
        target._windowedStreamScrollBound = true;
        target.addEventListener('scroll', () => {
            if (normalizeStreamMode(this.app?.storage?.get?.(WINDOWED_STREAM_KEY)) !== WINDOWED_STREAM_MODE.WINDOWED) return;
            if (target._windowedStreamFrame) return;
            const raf = globalThis.requestAnimationFrame || ((fn) => setTimeout(fn, 16));
            target._windowedStreamFrame = raf(() => {
                target._windowedStreamFrame = 0;
                const cid = String(target.dataset.chatId || this.app?.currentChat?.id || '');
                const full = this.app?.wechatData?.getMessages?.(cid) || [];
                /* 换窗只换「物化哪一段」，数据窗口仍由 `tailWindowOf` 决定 —— 两层各管一层。 */
                const win = tailWindowOf(full, { loaded: this._windowSizeOf(cid), pageSize: CHAT_WINDOW_SIZE });
                const list = win.items;
                const baseOffset = Math.max(0, full.length - list.length);
                const range = this._computeWindowedRangeFor(list, target, cid, baseOffset);
                const prev = this._lastWindowedRange;
                const sameRange = prev && prev.startIndex === range.startIndex && prev.endIndex === range.endIndex;
                if (sameRange) return;
                this._lastWindowedRange = range;
                this._lastWindowedBase = { chatId: cid, baseOffset };
                this._windowedStreamCaptureHeights(target, cid);
                /* [R28-BO18] 修前记的是 `{index: range.startIndex, messageId}`：没行内偏移
                 *   （最多跳一整行）、且取的是含 overscan 的 startIndex（恒偏一个缓冲）。 */
                const anchor = captureAnchor(target);
                target.innerHTML = this._windowedStreamHtml(list, this.app.wechatData.getUserInfo(), range, cid, baseOffset);
                this._lastLonglistResolved = restoreWindowed(target, range, anchor);
                this.bindMessageLongPressEvents();
                this.bindManualTimeMarkerEvents();
                this.bindSpecialMessageEvents();
                this.bindInnerThoughtEvents();
                this.bindMessageSelectionEvents();
            });
        }, { passive: true });
    }
    /** [v4.157.0 · R22-O1] 物化上界收口：本次换窗到底最多能铺多少节点。
     *   判在上界桥里（`config/chat-virtual-window.js`），本层只把数字取回来用；
     *   **读不出 ≠ 没上界** —— 异常/不适用时返回 null，由调用点回退到本层原常量，
     *   不把「桥没答」涂成「上界是 0」。 */
    _r22WindowUpperBound(container) {
        try {
            const h = Number(container?.clientHeight) || 0;
            if (!(h > 0)) return null;
            /* 宿主算输入：视口能容下几行 = 视口高 / 行高（行高取本层已用的常量）。
             *   桥只回答「这个行数下 DOM 上界是多少」，不替本层猜视口。 */
            const rowH = Number(WINDOWED_STREAM_ROW_HEIGHT) || 1;
            const visible = Math.max(1, Math.ceil(h / rowH));
            const r = virtualWindow(Number(WINDOWED_STREAM_LIMIT) || 1, 0, 1, { windowSize: visible, overscan: 0 });
            const ub = Number(r?.upperBound);
            return Number.isFinite(ub) && ub > 0 ? ub : null;
        } catch (e) {
            return null;
        }
    }
    _computeWindowedRangeFor(list, container, chatId, baseOffset = 0) {
        const entry = this._windowedStreamHeightOf(chatId);
        const heights = Number(baseOffset) > 0 ? entry.heights.slice(Number(baseOffset), Number(baseOffset) + list.length) : entry.heights;
        /* [R22-O1] 上界取「桥算出的上限」与「本层常量」两者较小者：收口只允许更小，
         *   桥读不出时保持本层原样 —— 单侧收口，不会因为桥出错反而放大 DOM。 */
        const _r22Ub = this._r22WindowUpperBound(container);
        const maxNodes = _r22Ub == null ? WINDOWED_STREAM_LIMIT : Math.min(WINDOWED_STREAM_LIMIT, _r22Ub);
        const range = computeWindowedRange(list.length, container?.scrollTop, container?.clientHeight, {
            maxNodes, heights, avgRowHeight: entry.avg
        });
        this._r22LastWindowBound = { face: _r22Ub == null ? 'fallback' : 'bounded', upperBound: _r22Ub, used: maxNodes };
        return range;
    }
    renderWindowedMessageStream(messages, userInfo, container) {
        const list = Array.isArray(messages) ? messages : [];
        const cid = String(container?.dataset?.chatId || this.app?.currentChat?.id || '');
        const baseOffset = this._windowedBaseOffsetOf(cid, list);
        const range = this._computeWindowedRangeFor(list, container, cid, baseOffset);
        this._lastWindowedRange = range;
        this._lastWindowedBase = { chatId: cid, baseOffset };
        if (container) this.bindWindowedStreamEvents(container);
        return this._windowedStreamHtml(list, userInfo, range, cid, baseOffset);
    }
    /** 写入窗口化模式；设置页只调这一个入口，避免「写键」与「立即重画」两处口径。 */
    async setMessageStreamMode(value) {
        const mode = normalizeStreamMode(value);
        try { await this.app?.storage?.set?.(WINDOWED_STREAM_KEY, mode); } catch (_e) { /* 存储不在场时不影响本次重画 */ }
        this._lastWindowedRange = null;
        this._lastWindowedBase = null;
        this._windowedHeightsByChat = new Map();
        this._refreshCurrentChatMessages();
        return mode;
    }

    // 🔥 渲染消息列表（常规3分钟时间胶囊 + AI首条>1分钟强制显示）
    renderMessagesWithDateDividers(messages, userInfo, indexOffset = 0) {
        if (!messages || !Array.isArray(messages) || messages.length === 0) {
            return '';
        }

        let html = '';
        let lastRenderedTimestamp = 0;
        let lastRenderedDate = null;

        messages.forEach((msg, index) => {
            const messageIndex = index + indexOffset;
            try {
                const msgTimestamp = msg.timestamp || 0;
                const msgDate = msg.date ? this._normalizeWechatDateDisplay(msg.date) : null;
                const prevMsg = index > 0 ? messages[index - 1] : null;
                const prevTimestamp = Number(prevMsg?.timestamp || 0);
                const currentBatchId = String(msg?.replyBatchId || '').trim();
                const prevBatchId = String(prevMsg?.replyBatchId || '').trim();
                const isFirstAiReplyMessage = !!currentBatchId && currentBatchId !== prevBatchId;
                const aiFirstGapMs = (msgTimestamp && prevTimestamp) ? (msgTimestamp - prevTimestamp) : 0;
                const shouldShowAiFirstDivider = isFirstAiReplyMessage && (
                    msg?.forceTimeDivider === true || aiFirstGapMs >= 60 * 1000
                );

                // 🔥 日期变化时强制显示日期分隔符（线下转线上跨天场景）
                const isDateChanged = msgDate && msgDate !== lastRenderedDate;
                // 🔥 常规：间隔达到3分钟或日期变化；新增：AI首条>1分钟也显示时间胶囊
                const isManualTimeMarker = msg?.isTimeMarker === true || msg?.type === 'time_marker';
                if (isManualTimeMarker) {
                    const markerText = this._buildWechatTimeDividerText(msg, { forceDate: true });
                    if (markerText) {
                        html += this.renderManualTimeMarkerDivider(msg, messageIndex, markerText);
                        lastRenderedTimestamp = msgTimestamp;
                        if (msgDate) lastRenderedDate = msgDate;
                    }
                    return;
                }

                if (isDateChanged || shouldShowAiFirstDivider || msgTimestamp - lastRenderedTimestamp >= 3 * 60 * 1000 || (index === 0 && msgTimestamp)) {
                    const displayText = this._buildWechatTimeDividerText(msg, { forceDate: !!isDateChanged });

                    if (displayText.trim()) {
                        html += `
                            <div class="message-time-divider" style="
                                display: flex;
                                justify-content: center;
                            ">
                                <span class="time-divider-text" style="
                                    padding: 3px 10px;
                                    font-size: 10px;
                                    color: #b0b0b0;
                                ">${displayText.trim()}</span>
                            </div>
                        `;
                        lastRenderedTimestamp = msgTimestamp;
                        if (msgDate) lastRenderedDate = msgDate;
                    }
                }

                html += this.renderMessage(msg, userInfo, messageIndex);
            } catch (e) {
                console.error('渲染单条消息失败，已跳过:', e, msg);
            }
        });

        // 渲染完成后尝试水合表情包占位符
        this.scheduleInlineStickerHydration();
        return html;
    }

    _buildWechatTimeDividerText(msg = {}, { forceDate = false } = {}) {
        // 历史记录只读自身 face；当前剧情钟不是这条消息发生的时刻。
        const date = msg?.date ? this._normalizeWechatDateDisplay(msg.date) : '';
        const time = String(msg?.time || '').trim();
        /* [v4.157.0 · R22-O5] 裸钟分流：这里是**内容时间轴**上的渲染点，先请桥判它
         *   属于 story 档还是 wall 档。story / unknown 档一律保守 —— 分不出档就不
         *   许拿墙钟顶上；本层不在此补第二份钟（降级只走 time-source 那一个出口）。 */
        const _r22Cls = classifyClockSite({ field: 'timestamp', context: String(msg?.type || 'message') });
        this._r22LastClockClass = { field: _r22Cls.field, cls: _r22Cls.cls, face: _r22Cls.face, reason: _r22Cls.reason };
        const cap = captionOf('timestamp', msg?.timestamp, { face: { date, time } });
        if (!cap.ok) return '时间不详';
        if (forceDate && date) {
            return `${date}${msg.weekday ? ' ' + msg.weekday : ''}${time ? ' ' + time : ''}`.trim();
        }
        return time || cap.text;
    }

    renderManualTimeMarkerDivider(msg, messageIndex, displayText) {
        const messageId = String(msg?.id || '').trim();
        return `
            <div class="message-time-divider wechat-manual-time-marker" data-message-id="${this._escapeHtml(messageId)}" data-message-index="${Number(messageIndex)}" style="
                display: flex;
                justify-content: center;
                position: relative;
            ">
                <span class="time-divider-text" style="
                    padding: 3px 10px;
                    font-size: 10px;
                    color: #b0b0b0;
                    cursor: default;
                    -webkit-user-select: none;
                    user-select: none;
                ">${this._escapeHtml(displayText)}</span>
            </div>
        `;
    }

    _getCurrentMessageSelectionChatId() {
        return String(this.messageSelectionChatId || '').trim();
    }

    _isMessageSelectionActiveForCurrentChat() {
        const currentChatId = String(this.app.currentChat?.id || '').trim();
        return !!this.messageSelectionMode
            && !!currentChatId
            && this._getCurrentMessageSelectionChatId() === currentChatId;
    }

    /**
     * [v4.16.0 · R4-O4] 当前已加载的尾部窗口大小(缺省等于 CHAT_WINDOW_SIZE)。
     *   用户往回翻时靠 `showEarlierMessages()` 把它放大, 而**不是**把整段一次铺出去。
     *
     * 【R14-O7】窗口大小**按会话隔离**。修前 `_loadedWindow` 是**单个标量**：
     *   前期实测——
     *     A 会话翻 3 页 → windowSize=800；
     *     切到只有 10 条的 B → windowSize 仍是 800（继承了 A 的翻页深度）；
     *     B 调一次 showEarlierMessages → next=min(10, 800+200)=10 ⇒ **把标量写成了 10**；
     *     切回 A → windowSize=10 ⇒ A 的 2000 条里只剩 10 条可见，用户的翻页位置被 B 抹掉。
     *   这不是「数值不对」，是**一个会话的浏览深度污染了另一个会话**（本仓最贵的那类
     *   「不报错、只是默默没生效」）。故改成 `chatId → 深度` 的台账，切会话天然隔离。
     */
    _windowSizeOf(chatId) {
        const id = String(chatId || '').trim();
        const map = this._windowByChat;
        const raw = (map && typeof map.get === 'function') ? map.get(id) : null;
        const n = numOrNull(raw);
        return (n !== null && n > 0) ? Math.floor(n) : CHAT_WINDOW_SIZE;
    }
    windowSize() {
        return this._windowSizeOf(this.app.currentChat?.id);
    }
    /**
     * [v4.16.0 · R4-O4] 再往回看一页(把尾部窗口放大 `CHAT_WINDOW_SIZE` 条)。
     *   拉实际数据的“还有更早的”与“已到开头”分开：后者如实返回 false, 不假装还能再拉。
     * @returns {{ok:boolean, loaded:number, hasMore:boolean}}
     */
    showEarlierMessages() {
        const chatId = String(this.app.currentChat?.id || '').trim();
        if (!chatId) return { ok: false, loaded: 0, hasMore: false };
        const total = (this.app.wechatData.getMessages(chatId) || []).length;
        const cur = this._windowSizeOf(chatId);
        const next = Math.min(total, cur + CHAT_WINDOW_SIZE);
        const changed = next > cur;
        if (this._windowByChat && typeof this._windowByChat.set === 'function') {
            this._windowByChat.set(chatId, next);
        }
        /* 兼容旧标量读数（诊断面 / 既有判据可能读过 `_loadedWindow`）：只写**当前会话**的。 */
        this._loadedWindow = next;
        if (changed) this._refreshCurrentChatMessages();
        return { ok: changed, loaded: next, hasMore: next < total };
    }
    /**
     * [R14-O7] 「加载更早的消息」入口的**真渲染**。
     *   【为什么要一个真按钮】修前 `showEarlierMessages()` **全仓零调用方**
     *   （只有定义、它自己、和一条测试字符串）—— 也就是说窗口一旦被切成 200 条，
     *   用户永远看不到更早的，而界面上没有任何「更早的还在，点这里看」的提示。
     *   这正是本仓反复治理的「能力写好了、产品端零消费」。故顶部放一颗真按钮。
     */
    renderLoadEarlierEntry(win) {
        const w = win && typeof win === 'object' ? win : null;
        if (!w || !w.ok || !w.hasMore) return '';
        return `<button class="wechat-load-earlier-entry" data-role="load-earlier" style="display:flex;align-items:center;justify-content:center;gap:5px;width:100%;padding:9px 0;font-size:12px;color:#576b95;background:transparent;border:none;cursor:pointer;">
            <i class="fa-solid fa-angles-up" style="font-size:11px;"></i>
            <span>查看更早的消息</span>
        </button>`;
    }
    /** [R14-O7] 绑定「查看更早的消息」按钮（事件委托到稳定容器，避免每次重画后失效）。 */
    bindLoadEarlierEvents() {
        const currentView = this.getCurrentWechatView ? this.getCurrentWechatView() : null;
        const messagesDiv = currentView?.querySelector?.('#chat-messages')
            || (typeof document !== 'undefined' ? document.getElementById('chat-messages') : null);
        if (!messagesDiv || messagesDiv._loadEarlierEventsBound) return;
        messagesDiv._loadEarlierEventsBound = true;
        messagesDiv.addEventListener('click', (e) => {
            const btn = e.target.closest?.('[data-role="load-earlier"]');
            if (!btn || !messagesDiv.contains(btn)) return;
            e.preventDefault();
            e.stopPropagation();
            const r = this.showEarlierMessages();
            /* 拉到头之后按钮还在（刚才是 hasMore:false 才不渲染）—— 如实说一句。 */
            if (r && r.ok === false && r.hasMore === false) {
                this.app?.phoneShell?.showNotification?.('提示', '已经是最早的消息了', '📜');
            }
        });
    }
    _refreshCurrentChatMessages(options = {}) {
        const chatId = String(this.app.currentChat?.id || '').trim();
        const messagesDiv = this._getVisibleChatMessagesContainer(chatId);
        if (!messagesDiv || !chatId) return false;

        const keepScroll = options.keepScroll !== false;
        const previousTop = messagesDiv.scrollTop;
        const previousHeight = messagesDiv.scrollHeight;
        const wasNearBottom = previousHeight - previousTop - messagesDiv.clientHeight < 100;
        /* [R28-BO18] 重画前先抓「谁在视口顶、偏了多少像素」。
         *   这一抓必须在 innerHTML 之前 —— 之后 DOM 已经是新的，锚就丢了。 */
        const longlistAnchor = captureAnchor(messagesDiv);

        const messages = this.app.wechatData.getMessages(chatId);
        const userInfo = this.app.wechatData.getUserInfo();

        // ========================================
        // [v2.9.0 缝合·mobile 仓 IncrementalRenderer] 增量渲染优化
        // 全量 innerHTML 每次重建整个消息 DOM 树 + 全量重绑事件，长聊天卡顿。
        // 优化：识别「纯尾部追加」场景（最常见：收发新消息），只渲染+追加新消息
        // 的增量 HTML，复用既有 DOM，避免界面跳动与焦点/滚动位置丢失。
        // 消息数减少/非追加变更（删除/编辑/撤回/重roll）时仍回退全量渲染。
        // ========================================
        const prevIds = this._lastRenderedMsgIds?.[chatId] || [];
        const currIds = messages.map(m => String(m?.id ?? ''));
        /* 窗口化模式下「纯尾部追加」不能直接 append：窗口化 DOM 里还有上下占位节点，
         *   直接 append 会让新消息落到占位之后、索引与占位脱节。窗口只物化 ≤40 条，
         *   走窗口重画代价很小，故这里直接跳过增量捷径。 */
        const windowedMode = normalizeStreamMode(this.app?.storage?.get?.(WINDOWED_STREAM_KEY)) === WINDOWED_STREAM_MODE.WINDOWED;
        const isPureAppend = !windowedMode && prevIds.length > 0
            && currIds.length > prevIds.length
            && prevIds.every((id, i) => id === currIds[i]);

        if (isPureAppend) {
            const newMessages = messages.slice(prevIds.length);
            if (newMessages.length > 0) {
                const appendedHtml = this.renderMessagesWithDateDividers(newMessages, userInfo);
                // 用模板元素解析后逐个 append，保留既有 DOM 与事件绑定
                const tpl = document.createElement('template');
                tpl.innerHTML = appendedHtml.trim();
                messagesDiv.appendChild(tpl.content.cloneNode(true));
                this._lastRenderedMsgIds[chatId] = currIds;

                // 仅对新追加节点绑定事件（全量 bind 幂等，代价远低于全量 innerHTML 重建）
                this.bindMessageLongPressEvents();
                this.bindManualTimeMarkerEvents();
                this.bindSpecialMessageEvents();
                this.bindInnerThoughtEvents();
                this.bindMessageSelectionEvents();
                this._syncMessageSelectionBar();

                if (!keepScroll) return true;
                /* [R28-BO18] 修前是像素差启发式（上方高度一变人就被推走）；
                 *   现在按「锚点 id + 行内偏移」落位，锚不可用才回退。 */
                this._lastLonglist = settleScroll(messagesDiv, longlistAnchor, {
                    wasNearBottom: wasNearBottom, previousTop: previousTop, previousHeight: previousHeight
                });
                return true;
            }
        }

        // 全量渲染回退路径（结构变更/删除/编辑/首次渲染）
        /* [v4.16.0 · R4-O4] **只渲染尾部窗口**:几千条的会话一次铺进 DOM 会把首屏变成一次长任务。
         *   切片只影响**交给渲染函数的数组** —— 不改数据源、不删历史。
         *   ★ `currIds` 仍然记**全量** id:增量追加的判据(纯尾部追加)靠它才不会误判。
         *   【R14-O7】窗口深度按**本会话**取（`_windowSizeOf`），不再沿用全局标量。 */
        const win = tailWindowOf(messages, {
            loaded: this._windowSizeOf(chatId), pageSize: CHAT_WINDOW_SIZE
        });
        this._lastRenderedWindow = win;
        messagesDiv.innerHTML = this.renderLoadEarlierEntry(win)
            + (windowedMode
                ? this._windowedFirstPaintHtml(win.items, userInfo, chatId)
                : this.renderMessagesWithDateDividers(win.items, userInfo));
        if (windowedMode) this.bindWindowedStreamEvents(messagesDiv);
        this._lastRenderedMsgIds = this._lastRenderedMsgIds || {};
        this._lastRenderedMsgIds[chatId] = currIds;

        this.bindMessageLongPressEvents();
        this.bindManualTimeMarkerEvents();
        this.bindSpecialMessageEvents();
        this.bindInnerThoughtEvents();
        this.bindMessageSelectionEvents();
        this.bindLoadEarlierEvents();
        this._syncMessageSelectionBar();

        if (!keepScroll) return true;
        this._lastLonglist = settleScroll(messagesDiv, longlistAnchor, {
            wasNearBottom: wasNearBottom, previousTop: previousTop, previousHeight: previousHeight
        });
        return true;
    }

    _renderMessageSelectionBar() {
        const selectedCount = this.selectedMessageIds?.size || 0;
        return `
            <div class="wechat-message-selection-bar">
                <button class="wechat-message-selection-action" data-action="select-all">
                    <i class="fa-regular fa-circle-check"></i>
                    <span>全选</span>
                </button>
                <button class="wechat-message-selection-action ${selectedCount > 0 ? '' : 'is-disabled'}" data-action="delete-tail" ${selectedCount > 0 ? '' : 'disabled'}>
                    <i class="fa-solid fa-arrow-down-long"></i>
                    <span>删至末尾</span>
                </button>
                <button class="wechat-message-selection-action ${selectedCount > 0 ? 'is-danger' : 'is-disabled'}" data-action="delete" ${selectedCount > 0 ? '' : 'disabled'}>
                    <i class="fa-regular fa-trash-can"></i>
                    <span>删除${selectedCount > 0 ? `(${selectedCount})` : ''}</span>
                </button>
                <button class="wechat-message-selection-action is-close" data-action="cancel" aria-label="退出多选">
                    <i class="fa-solid fa-xmark"></i>
                </button>
            </div>
        `;
    }

    _syncMessageSelectionBar() {
        const chatRoom = this._getCurrentChatRoom(this.app.currentChat?.id);
        if (!chatRoom) return;

        const bars = Array.from(chatRoom.querySelectorAll('.wechat-message-selection-bar'));
        const existingBar = bars[0] || null;
        bars.slice(1).forEach(el => el.remove());
        const inputArea = chatRoom.querySelector('.chat-input-area');

        if (!this._isMessageSelectionActiveForCurrentChat()) {
            if (inputArea) inputArea.style.removeProperty('display');
            existingBar?.remove();
            return;
        }

        if (inputArea) inputArea.style.display = 'none';
        let bar = existingBar;
        if (!bar) {
            chatRoom.insertAdjacentHTML('beforeend', this._renderMessageSelectionBar());
            bar = chatRoom.querySelector('.wechat-message-selection-bar');
            this._bindMessageSelectionBarEvents(bar);
        } else {
            this._updateMessageSelectionBarState(bar);
        }
    }

    _bindMessageSelectionBarEvents(bar) {
        if (!bar || bar.dataset.bound === '1') return;
        bar.dataset.bound = '1';
        bar?.querySelector('[data-action="delete"]')?.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            this.deleteSelectedMessages();
        });
        bar?.querySelector('[data-action="delete-tail"]')?.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            this.deleteMessagesFromFirstSelectionToEnd();
        });
        bar?.querySelector('[data-action="select-all"]')?.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            this.selectAllMessagesInCurrentChat();
        });
        bar?.querySelector('[data-action="cancel"]')?.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            this.exitMessageSelectionMode();
        });
    }

    _updateMessageSelectionBarState(bar = null) {
        const targetBar = bar || this.getCurrentWechatView()?.querySelector('.wechat-message-selection-bar');
        if (!targetBar) return;
        const selectedCount = this.selectedMessageIds?.size || 0;
        const deleteBtn = targetBar.querySelector('[data-action="delete"]');
        const deleteTailBtn = targetBar.querySelector('[data-action="delete-tail"]');

        if (deleteBtn) {
            deleteBtn.disabled = selectedCount <= 0;
            deleteBtn.classList.toggle('is-danger', selectedCount > 0);
            deleteBtn.classList.toggle('is-disabled', selectedCount <= 0);
            const label = deleteBtn.querySelector('span');
            if (label) label.textContent = `删除${selectedCount > 0 ? `(${selectedCount})` : ''}`;
        }

        if (deleteTailBtn) {
            deleteTailBtn.disabled = selectedCount <= 0;
            deleteTailBtn.classList.toggle('is-disabled', selectedCount <= 0);
        }
    }

    _syncMessageSelectionDom(messageId = '') {
        const currentView = this.getCurrentWechatView();
        const messagesDiv = currentView?.querySelector('#chat-messages');
        if (!messagesDiv) return;

        const syncItem = (item) => {
            const id = String(item?.dataset?.messageId || '').trim();
            if (!id) return;
            const selected = this.selectedMessageIds?.has(id) || false;
            item.classList.toggle('is-selected', selected);
            const check = item.querySelector('.message-select-check');
            if (check) {
                check.classList.toggle('checked', selected);
                check.setAttribute('aria-label', selected ? '取消选择' : '选择消息');
                check.innerHTML = selected ? '<i class="fa-solid fa-check"></i>' : '';
            }
        };

        const safeMessageId = String(messageId || '').trim();
        if (safeMessageId) {
            Array.from(messagesDiv.querySelectorAll('.chat-message[data-message-id]'))
                .filter(item => String(item.dataset.messageId || '').trim() === safeMessageId)
                .forEach(syncItem);
        } else {
            messagesDiv.querySelectorAll('.chat-message[data-message-id]').forEach(syncItem);
        }
    }

    _syncSelectedMessageIdsWithData(chatId = null) {
        const safeChatId = String(chatId || this.app.currentChat?.id || '').trim();
        if (!safeChatId || !this.selectedMessageIds) return;

        const messages = this.app.wechatData.getMessages(safeChatId) || [];
        const liveIds = new Set(messages.map(msg => String(msg?.id || '').trim()).filter(Boolean));
        Array.from(this.selectedMessageIds).forEach(id => {
            if (!liveIds.has(id)) this.selectedMessageIds.delete(id);
        });
    }

    enterMessageSelectionMode(initialMessageId = null) {
        const chatId = String(this.app.currentChat?.id || '').trim();
        if (!chatId) return;

        this.messageSelectionMode = true;
        this.messageSelectionChatId = chatId;
        this.selectedMessageIds = new Set();

        const safeMessageId = String(initialMessageId || '').trim();
        if (safeMessageId) this.selectedMessageIds.add(safeMessageId);

        this.showEmoji = false;
        this.showMore = false;
        this._setCustomEmojiSelectionMode(false);
        this._syncSelectedMessageIdsWithData(chatId);
        const refreshed = this._refreshCurrentChatMessages({ keepScroll: true });
        if (!refreshed && typeof this.app.render === 'function') {
            this.app.render();
        }
        setTimeout(() => {
            if (!this._isMessageSelectionActiveForCurrentChat()) return;
            this._syncSelectedMessageIdsWithData(chatId);
            this._syncMessageSelectionBar();
            this._syncMessageSelectionDom();
            this.bindMessageSelectionEvents();
        }, 0);
    }

    exitMessageSelectionMode() {
        if (!this.messageSelectionMode && this.selectedMessageIds.size === 0) return;
        this.messageSelectionMode = false;
        this.messageSelectionChatId = null;
        this.selectedMessageIds.clear();
        document.querySelectorAll('.wechat-message-selection-bar').forEach(el => el.remove());
        this._refreshCurrentChatMessages({ keepScroll: true });
    }

    toggleMessageSelection(messageId) {
        if (!this._isMessageSelectionActiveForCurrentChat()) return;
        const safeMessageId = String(messageId || '').trim();
        if (!safeMessageId) return;

        if (this.selectedMessageIds.has(safeMessageId)) {
            this.selectedMessageIds.delete(safeMessageId);
        } else {
            this.selectedMessageIds.add(safeMessageId);
        }
        this._syncMessageSelectionDom(safeMessageId);
        this._syncMessageSelectionBar();
    }

    selectAllMessagesInCurrentChat() {
        if (!this._isMessageSelectionActiveForCurrentChat()) return;
        const chatId = String(this.app.currentChat?.id || '').trim();
        const messages = this.app.wechatData.getMessages(chatId) || [];
        this.selectedMessageIds = new Set(
            messages.map(msg => String(msg?.id || '').trim()).filter(Boolean)
        );
        this._syncMessageSelectionDom();
        this._syncMessageSelectionBar();
    }

    deleteSelectedMessages() {
        if (!this._isMessageSelectionActiveForCurrentChat()) return;
        const chatId = String(this.app.currentChat?.id || '').trim();
        const ids = Array.from(this.selectedMessageIds || []).map(id => String(id || '').trim()).filter(Boolean);
        if (!chatId || ids.length === 0) {
            this.app.phoneShell?.showNotification('提示', '请先选择要删除的消息', '⚠️');
            return;
        }

        const messagesBeforeDelete = this.app.wechatData.getMessages(chatId) || [];
        const deletedImageUrls = this._collectManagedWechatGeneratedImages(
            messagesBeforeDelete.filter(msg => ids.includes(String(msg?.id || '').trim()))
        );
        const deletedCount = this.app.wechatData.deleteMessagesByIds(chatId, ids);
        this._cleanupWechatGeneratedImages(deletedImageUrls);
        this.messageSelectionMode = false;
        this.messageSelectionChatId = null;
        this.selectedMessageIds.clear();
        document.querySelectorAll('.wechat-message-selection-bar').forEach(el => el.remove());
        this._refreshCurrentChatMessages({ keepScroll: true });

        if (this.app.phoneShell && typeof this.app.phoneShell.updateStatusBarTime === 'function') {
            this.app.phoneShell.updateStatusBarTime();
        }
        this.app.phoneShell?.showNotification('已删除', `已删除 ${deletedCount} 条消息`, '🗑️');
    }

    deleteMessagesFromFirstSelectionToEnd() {
        if (!this._isMessageSelectionActiveForCurrentChat()) return;
        const chatId = String(this.app.currentChat?.id || '').trim();
        const selectedIds = new Set(Array.from(this.selectedMessageIds || []).map(id => String(id || '').trim()).filter(Boolean));
        if (!chatId || selectedIds.size === 0) {
            this.app.phoneShell?.showNotification('提示', '请先选择起始消息', '⚠️');
            return;
        }

        const messages = this.app.wechatData.getMessages(chatId) || [];
        const startMessage = messages.find(msg => selectedIds.has(String(msg?.id || '').trim()));
        if (!startMessage?.id) {
            this.app.phoneShell?.showNotification('提示', '未找到起始消息', '⚠️');
            return;
        }

        const startIndex = messages.findIndex(msg => String(msg?.id || '').trim() === String(startMessage.id || '').trim());
        const deletedImageUrls = this._collectManagedWechatGeneratedImages(startIndex >= 0 ? messages.slice(startIndex) : []);
        const deletedCount = this.app.wechatData.deleteMessagesFromId(chatId, startMessage.id);
        this._cleanupWechatGeneratedImages(deletedImageUrls);
        this.messageSelectionMode = false;
        this.messageSelectionChatId = null;
        this.selectedMessageIds.clear();
        document.querySelectorAll('.wechat-message-selection-bar').forEach(el => el.remove());
        this._refreshCurrentChatMessages({ keepScroll: true });

        if (this.app.phoneShell && typeof this.app.phoneShell.updateStatusBarTime === 'function') {
            this.app.phoneShell.updateStatusBarTime();
        }
        this.app.phoneShell?.showNotification('已删除', `已从该处删除 ${deletedCount} 条消息`, '🗑️');
    }

    bindMessageSelectionEvents() {
        const currentView = this.getCurrentWechatView();
        const messagesDiv = currentView?.querySelector('#chat-messages');
        if (!messagesDiv || messagesDiv._messageSelectionEventsBound) return;
        messagesDiv._messageSelectionEventsBound = true;

        messagesDiv.addEventListener('click', (e) => {
            if (!this._isMessageSelectionActiveForCurrentChat()) return;
            const target = e.target.closest('.message-select-check, .message-content, .system-message-bubble');
            if (!target) return;

            const msgElement = target.closest('.chat-message[data-message-id]');
            if (!msgElement) return;
            e.preventDefault();
            e.stopPropagation();
            this.toggleMessageSelection(msgElement.dataset.messageId);
        });
    }

    _resolveMessageAvatarIdentity(msg, userInfo) {
        const isMe = msg.from === 'me' || msg.from === userInfo.name;
        if (isMe) {
            return {
                isMe: true,
                senderName: userInfo.name || '我',
                senderAvatar: userInfo.avatar || ''
            };
        }

        const isGroupChat = this.app.currentChat?.type === 'group';
        if (isGroupChat) {
            const senderName = msg.from || '群成员';
            const senderContact = this.app.wechatData.getContactByName(senderName);
            return {
                isMe: false,
                senderName,
                senderAvatar: senderContact?.avatar || ''
            };
        }

        const currentChat = this.app.currentChat || {};
        const currentContact = currentChat.contactId
            ? this.app.wechatData.getContact(currentChat.contactId)
            : this.app.wechatData.getContactByName(currentChat.name);
        const senderName = currentContact?.name || currentChat.name || msg.from || '对方';
        const senderAvatar = currentContact?.avatar || currentChat.avatar || msg.avatar || '';

        return {
            isMe: false,
            senderName,
            senderAvatar
        };
    }

    // 🔥 智能局部刷新消息列表（移动端安全版防闪烁）
    smartUpdateMessages(messages, userInfo, options = {}) {
        const container = this._getVisibleChatMessagesContainer?.(options.chatId) || document.getElementById('chat-messages');
        if (!container) return;

        // 1. 记录更新前的滚动状态
        const isNearBottom = container.scrollHeight - container.scrollTop - container.clientHeight < 100;

        /* [R14-O7] **这条路径也要走尾部窗口**。修前它把传进来的**全量**再交给渲染：
         *   前期实测，5000 条数据时交给渲染函数的数组长度是 **5000**。
         *   它是本仓**13 处调用方**的主刷新路径（回执、删除、重roll、换会话后刷新……），
         *   所以「只有 `_refreshCurrentChatMessages` 走了窗口」是不够的 —— 只要有一条
         *   刷新路径铺全量，长会话就照样一次长任务。 */
        const cid = String(options.chatId || this.app?.currentChat?.id || '').trim();
        const win = tailWindowOf(messages, {
            loaded: this._windowSizeOf(cid), pageSize: CHAT_WINDOW_SIZE
        });
        this._lastRenderedWindow = win;
        if (cid) {
            this._lastRenderedMsgIds = this._lastRenderedMsgIds || {};
            this._lastRenderedMsgIds[cid] = (Array.isArray(messages) ? messages : []).map(m => String(m?.id ?? ''));
        }

        // 2. 生成新 HTML
        let newHtml = '';
        try {
            const windowedMode = normalizeStreamMode(this.app?.storage?.get?.(WINDOWED_STREAM_KEY)) === WINDOWED_STREAM_MODE.WINDOWED;
            newHtml = this.renderLoadEarlierEntry(win)
                + (windowedMode
                    ? this.renderWindowedMessageStream(win.items, userInfo, container)
                    : this.renderMessagesWithDateDividers(win.items, userInfo));
        } catch (error) {
            console.error('微信消息列表 HTML 生成失败:', error);
            return;
        }
        // 3. 移动端安全替换：抛弃危险的 outerHTML，使用原生 innerHTML 替换
        try {
            container.innerHTML = newHtml;
            if (normalizeStreamMode(this.app?.storage?.get?.(WINDOWED_STREAM_KEY)) === WINDOWED_STREAM_MODE.WINDOWED) {
                this.bindWindowedStreamEvents(container);
            }
        } catch (error) {
            console.error('微信消息列表刷新失败:', error);
            return;
        }

        // 4. 重新绑定事件。这里不能影响发送主流程，否则会出现 API 已完成但微信一直黄灯。
        try {
            this.bindMessageLongPressEvents();
            this.bindManualTimeMarkerEvents();
            this.bindSpecialMessageEvents();
            this.bindInnerThoughtEvents();
            this.bindMessageSelectionEvents();
            this.bindLoadEarlierEvents();
        } catch (error) {
            console.error('微信消息列表事件绑定失败:', error);
        }

        // 5. 恢复滚动状态（如果本来在底部，就继续贴底）
        if (isNearBottom) {
            container.scrollTop = container.scrollHeight;
        }
        /* [v18 · 60fps 虚拟滚动引擎真实接入]
         *   ui-virtual-list-scroller-60fps 自投产起全仓无人 import。这里把它接到
         *   **本仓 13 处刷新路径的主通道**（smartUpdateMessages）上：
         *   用真实的消息条目、真实视口高度、真实滚动位置做一次切片计算，
         *   产出 DOM 池规模 / 内存压力比 / 切片区间，写进 lifecyclye 读数面与
         *   window.VirtualPhone._chatSliceRead，供真机诊断与回归断言。
         *   ★ 只做**并行读数**，不改渲染：本仓已有 tailWindowOf 尾部窗口机制
         *     （5000 条实测已降到窗口大小），再叠一层 DOM 复用属于重复实现，
         *     反而会与手势/长按/引用绑定打架。引擎的价值在这里是「量化」，
         *     不是「再渲染一遍」。 */
        try {
            const lc = window.VirtualPhone?._lifecycleHandle;
            const eng = lc?.engine?.chatScroller60;
            if (eng && typeof eng.setDataset === 'function') {
                const items = Array.isArray(win && win.items) ? win.items : [];
                eng.setDataset(items, container.clientHeight || 640);
                eng.scrollTo(Math.max(0, Number(container.scrollTop) || 0));
                const slice = eng.computeVirtualSlice?.();
                if (slice) {
                    window.VirtualPhone._chatSliceRead = {
                        at: Date.now(),
                        chatId: cid,
                        totalCount: slice.totalCount,
                        startIndex: slice.startIndex,
                        endIndex: slice.endIndex,
                        domPoolSize: slice.domPoolSize,
                        memoryPressureRatio: slice.memoryPressureRatio,
                        fpsMode: slice.fpsMode
                    };
                    if (lc.read && lc.read.calls) lc.read.calls.listSlice += 1;
                    lc.expose?.();
                }
            }
        } catch (_e) { /* 读数失败不得影响消息刷新 */ }
    }

    // 渲染单条消息（全新红包样式）
    renderMessage(msg, userInfo, messageIndex = -1) {
        if (msg?.isTimeMarker === true || msg?.type === 'time_marker') {
            return '';
        }

        const { isMe, senderName, senderAvatar } = this._resolveMessageAvatarIdentity(msg, userInfo);
        const paymentStatus = String(msg.status || '').trim();
        const isRedPacketOpened = paymentStatus === 'opened';
        const isPaymentRefunded = paymentStatus === 'refunded';
        const messageId = String(msg?.id || '').trim();
        const isSelectionMode = this._isMessageSelectionActiveForCurrentChat();
        const isSelected = messageId && this.selectedMessageIds.has(messageId);
        const selectionClass = isSelectionMode ? ' is-selection-mode' : '';
        const selectedClass = isSelected ? ' is-selected' : '';
        const selectionCheckHtml = isSelectionMode && messageId ? `
            <button class="message-select-check ${isSelected ? 'checked' : ''}" data-message-id="${this._escapeHtml(messageId)}" aria-label="${isSelected ? '取消选择' : '选择消息'}" style="order:-1;">
                ${isSelected ? '<i class="fa-solid fa-check"></i>' : ''}
            </button>
        ` : '';

        // 🔥🔥🔥 系统消息特殊处理（居中透明气泡）
        if (msg.type === 'system' || msg.from === 'system') {
            const systemContent = this._escapeHtml(msg.content || '');
            return `
            <div class="chat-message message-system${selectionClass}${selectedClass}" data-message-id="${this._escapeHtml(messageId)}" data-message-index="${Number(messageIndex)}" style="
                display: flex;
                justify-content: center;
                margin: 12px 0;
            ">
                ${selectionCheckHtml}
                <div class="system-message-bubble" style="
                    background: rgba(0, 0, 0, 0.05);
                    border-radius: 4px;
                    padding: 4px 10px;
                    font-size: 12px;
                    color: #888;
                    max-width: 80%;
                    text-align: center;
                ">
                    ${systemContent}
                </div>
            </div>
        `;
        }

        // 🔥🔥🔥 群聊消息处理：获取发送者名字和头像
        const isGroupChat = this.app.currentChat?.type === 'group';

        let messageBody = '';

        const contentStr = String(msg?.content || '').trim();
        const inlineVoiceNewMatch = /^(?:\[\s*(?:语音条|语音)\s*\]|【\s*(?:语音条|语音)\s*】)\s*[:：]?\s*(.+)$/i.exec(contentStr);
        const inlineVoiceOldMatch = /^\[语音\s*(\d+)秒?\]\(?([^)]*)\)?$/i.exec(contentStr);
        const effectiveType = (msg.type === 'text' || !msg.type)
            && (inlineVoiceNewMatch || inlineVoiceOldMatch)
            ? 'voice'
            : msg.type;

        switch (effectiveType) {
            case 'image':
                {
                    const isCustomEmojiImage = !!(msg.customEmojiId || msg.customEmojiName || msg.customEmojiDescription);
                    const safeImageContent = this.escapeInlineStickerAttr(msg.content || '');
                    const customEmojiBoxStyle = isCustomEmojiImage
                        ? 'max-width:min(156px, 100%); max-height:156px;'
                        : '';
                    const customEmojiImgStyle = isCustomEmojiImage
                        ? 'display: block; max-width:100%; max-height:156px; width:auto; height:auto; object-fit:contain;'
                        : '';
                    const photoBoxClass = isCustomEmojiImage
                        ? 'message-image-box-custom-emoji'
                        : 'wechat-chat-photo-box';
                    const photoClass = isCustomEmojiImage ? '' : 'wechat-chat-photo';
                    messageBody = `<div class="message-image-box ${photoBoxClass}" style="position: relative; display: inline-block; line-height: 0; ${customEmojiBoxStyle}"><img src="${safeImageContent}" loading="lazy" decoding="async" class="message-image ${photoClass}" style="${customEmojiImgStyle}"></div>`;
                }
                break;
            case 'image_prompt':
                messageBody = this.renderImagePromptCard(msg);
                break;
            case 'location': {
                const locationRaw = String(msg.locationText || msg.locationAddress || msg.content || '').trim() || '未知位置';
                const locationTitleRaw = locationRaw.length > 22 ? `${locationRaw.slice(0, 22)}...` : locationRaw;
                const locationTitle = this._escapeHtml(locationTitleRaw);
                const locationDetail = this._escapeHtml(locationRaw);
                messageBody = `
                <div class="message-location style-compact">
                    <div class="icon-area">
                        <i class="fa-solid fa-location-dot"></i>
                    </div>
                    <div class="text-area">
                        <div class="title">${locationTitle}</div>
                        <div class="detail">${locationDetail}</div>
                    </div>
                </div>
            `;
                break;
            }
            case 'voice':
                let durationStr = msg.duration || '3"';
                let durationNum = parseInt(durationStr.replace('"', '').replace('秒', '')) || 3;
                let voiceText = msg.voiceText || '';
                let innerThought = String(msg.innerThought || '').trim();
                let hasExplicitLegacyDuration = false;

                // 兼容新老格式提取
                const newVMatch = inlineVoiceNewMatch || /^(?:\[\s*(?:语音条|语音)\s*\]|【\s*(?:语音条|语音)\s*】)\s*[:：]?\s*(.+)$/i.exec(msg.content);
                if (newVMatch) {
                    voiceText = newVMatch[1];
                } else {
                    const oldVMatch = inlineVoiceOldMatch || /^\[语音\s*(\d+)秒?\]\(?([^)]*)\)?$/.exec(msg.content);
                    if (oldVMatch) {
                        durationStr = oldVMatch[1] + '"';
                        voiceText = oldVMatch[2] || '';
                        durationNum = parseInt(oldVMatch[1]);
                        hasExplicitLegacyDuration = true;
                    }
                }
                const parsedVoice = parseWechatVoiceContent(voiceText);
                voiceText = parsedVoice.voiceText;
                if (!innerThought) innerThought = parsedVoice.innerThought;
                if (!hasExplicitLegacyDuration) {
                    durationNum = Math.max(2, Math.min(Math.ceil((voiceText || '语音').length / 3), 60));
                    durationStr = durationNum + '"';
                }

                // 动态宽度
                const minW = 60;
                const maxW = 200;
                let dynamicWidth = minW + (durationNum / 60) * (maxW - minW);
                if (dynamicWidth > maxW) dynamicWidth = maxW;

                // SVG波纹 (微调了垂直对齐) - 带动画 class
                const voiceSvgLeft = `<svg class="voice-wave-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink: 0; margin-top: -1px;"><path d="M8 12h.01"/><path class="voice-arc-1" d="M12 8.5a5 5 0 0 1 0 7"/><path class="voice-arc-2" d="M16 5a10 10 0 0 1 0 14"/></svg>`;
                const voiceSvgRight = `<svg class="voice-wave-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="transform: scaleX(-1); flex-shrink: 0; margin-top: -1px;"><path d="M8 12h.01"/><path class="voice-arc-1" d="M12 8.5a5 5 0 0 1 0 7"/><path class="voice-arc-2" d="M16 5a10 10 0 0 1 0 14"/></svg>`;

                const showInnerThought = !!innerThought && !isGroupChat;
                if (showInnerThought) {
                    messageBody = '<div class="wechat-inner-os-wrapper">';
                }

                // 🔥 包裹容器：竖向排列语音条和转文字
                messageBody += `<div style="display: flex; flex-direction: column; gap: 4px; align-items: ${isMe ? 'flex-end' : 'flex-start'};">`;

                // 🔥 1. 语音条：【完全复用 .message-text 类】，保证 padding、颜色、圆角、小尾巴和纯文字框 100% 像素级一致！
                // 使用 display: flex 实现左右对齐
                messageBody += `
                <div class="message-text voice-bubble-playable" id="voice-bubble-${this.escapeInlineStickerAttr(msg.id || Math.random().toString(36).substr(2, 9))}" data-text="${this.escapeInlineStickerAttr(voiceText || '')}" style="width: ${dynamicWidth}px; display: flex; justify-content: space-between; align-items: center; box-sizing: border-box; cursor: pointer;">
                    ${isMe
                        ? `<span>${this._escapeHtml(durationStr)}</span> ${voiceSvgRight}`
                        : `${voiceSvgLeft} <span>${this._escapeHtml(durationStr)}</span>`}
                    ${showInnerThought && !voiceText ? '<button class="wechat-inner-os-fold" type="button" aria-label="查看内心OS"></button>' : ''}
                </div>
            `;

                // 🔥 2. 语音转文字：仿照文本框手写样式，但不加 .message-text 类（为了避免小尾巴重复出现）
                if (voiceText) {
                    messageBody += `
                    <div${showInnerThought ? ' class="wechat-inner-os-bubble"' : ''} style="
                        position: relative;
                        padding: 7px 10px;
                        border-radius: 4px;
                        ${showInnerThought ? 'padding-right: 22px; border-bottom-right-radius: 0;' : ''}
                        font-size: 14px;
                        line-height: 1.4;
                        background: ${isMe ? (this.app?._r22BubbleThemeFace?.style?.self || '#95ec69') : (this.app?._r22BubbleThemeFace?.style?.other || '#fff')};
                        color: ${isMe ? '#000' : '#1c1c1e'};
                        box-shadow: ${isMe ? 'none' : '0 1px 2px rgba(0,0,0,0.08)'};
                        word-break: break-word;
                        max-width: 100%;
                        box-sizing: border-box;
                        text-align: left;
                    ">${this._escapeHtml(voiceText)}${showInnerThought ? '<button class="wechat-inner-os-fold" type="button" aria-label="查看内心OS"></button>' : ''}</div>
                `;
                }
                messageBody += `</div>`;
                if (showInnerThought) {
                    messageBody += `
                        <div class="wechat-inner-os-popup" role="note">
                            <div class="wechat-inner-os-title">INNER THOUGHTS</div>
                            <div class="wechat-inner-os-content">${this._escapeHtml(innerThought)}</div>
                        </div>
                    </div>`;
                }
                break;
            case 'transfer': {
                const isTransferOpened = paymentStatus === 'received' || isPaymentRefunded;
                const transferSubtitle = isPaymentRefunded
                    ? '已退回'
                    : (isMe
                        ? (paymentStatus === 'received' ? '对方已收款' : '你发起了一笔转账')
                        : (paymentStatus === 'received' ? '已接收' : '收到转账'));
                const formattedAmount = parseFloat(msg.amount || 0).toFixed(2);
                messageBody = `
                <div class="message-transfer ${isTransferOpened ? 'opened' : ''}" data-msg-id="${this._escapeHtml(msg.id || '')}">
                    <div class="rp-main">
                        <div class="rp-icon">
                            <!-- fake-world transfer2-outlined.svg 原版图标 -->
                            <svg viewBox="0 0 24 24" fill="white" xmlns="http://www.w3.org/2000/svg">
                                <path fill-rule="evenodd" clip-rule="evenodd" d="M2 12C2 17.5228 6.47715 22 12 22C17.5228 22 22 17.5228 22 12C22 6.47715 17.5228 2 12 2C6.47715 2 2 6.47715 2 12ZM20.8 12C20.8 16.8601 16.8601 20.8 12 20.8C7.13989 20.8 3.2 16.8601 3.2 12C3.2 7.13989 7.13989 3.2 12 3.2C16.8601 3.2 20.8 7.13989 20.8 12ZM9.7899 9.92367H17V11.1237H9L7.54588 11.1237C7.26974 11.1237 7.04588 10.8998 7.04588 10.6237C7.04588 10.4757 7.11143 10.3353 7.2249 10.2403L10.3863 7.59332C10.5557 7.4515 10.808 7.47384 10.9498 7.64322C11.0632 7.77865 11.0743 7.97241 10.9772 8.11994L9.7899 9.92367ZM7.04588 14.08H14.256L13.0687 15.8837C12.9716 16.0313 12.9827 16.225 13.0961 16.3605C13.2379 16.5298 13.4902 16.5522 13.6596 16.4104L16.821 13.7634C16.9344 13.6684 17 13.528 17 13.38C17 13.1039 16.7761 12.88 16.5 12.88H15.0459H7.04588V14.08Z" />
                            </svg>
                        </div>
                        <div class="rp-content">
                            <div class="rp-title">¥${formattedAmount}</div>
                            <div class="rp-subtitle">${this._escapeHtml(transferSubtitle)}</div>
                        </div>
                    </div>
                    <div class="rp-footer">微信转账</div>
                </div>
            `;
                break;
            }
            case 'gift': {
                const giftName = this._escapeHtml(msg.giftName || msg.content || '礼物');
                const giftPrice = Number(msg.amount || msg.price || 0);
                const giftImg = this._escapeHtml(msg.giftImage || '');
                const imgHtml = giftImg
                    ? `<img class="gift-thumb" src="${giftImg}" alt="${giftName}">`
                    : '<i class="fa-solid fa-gift"></i>';
                messageBody = `
                <div class="message-gift" data-msg-id="${this._escapeHtml(msg.id || '')}">
                    <div class="gift-main">
                        <div class="gift-icon">${imgHtml}</div>
                        <div class="gift-content">
                            <div class="gift-title">${giftName}</div>
                            <div class="gift-subtitle">${isMe ? '你送出了礼物' : '送给你'}${giftPrice ? ` · ¥${giftPrice.toFixed(2)}` : ''}</div>
                        </div>
                    </div>
                    <div class="gift-footer">微信礼物</div>
                </div>
            `;
                break;
            }

            case 'call_record': {
                const callStatusText = msg.status === 'answered'
                    ? `通话时长 ${msg.duration}`
                    : msg.status === 'rejected'
                        ? '对方已拒绝'
                        : msg.status === 'declined'
                            ? '对方已拒绝'
                            : msg.status === 'cancelled'
                                ? '已取消'
                                : '未接听';
                const phoneSvg = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/></svg>`;
                const videoSvg = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="5" width="14" height="14" rx="2" ry="2"/><polygon points="23 7 16 12 23 17 23 7"/></svg>`;
                const callSvg = msg.callType === 'video' ? videoSvg : phoneSvg;
                const safeCallStatusText = this._escapeHtml(callStatusText);
                if (isMe) {
                    messageBody = `<div class="message-text" style="display: inline-flex; align-items: center; gap: 6px;">${safeCallStatusText} ${callSvg}</div>`;
                } else {
                    messageBody = `<div class="message-text" style="display: inline-flex; align-items: center; gap: 6px;">${callSvg} ${safeCallStatusText}</div>`;
                }
                break;
            }

            case 'redpacket': {
                const packetMode = String(msg.packetMode || '').trim();
                const isGroupPacket = isGroupChat && (msg.isGroupPacket === true || packetMode === 'group_lucky' || packetMode === 'group_average');
                const recipientName = String(msg.recipientName || msg.targetName || '').trim();
                const isTargetedGroupPacket = isGroupChat && !isGroupPacket && !!recipientName;
                const packetFooter = isGroupPacket
                    ? '群红包'
                    : (isTargetedGroupPacket ? `给${recipientName}的红包` : '微信红包');
                const claims = Array.isArray(msg.claims) ? msg.claims : [];
                const claimSummary = claims.length > 0
                    ? `<div class="rp-subtitle">${claims.length}人已领取</div>`
                    : '';
                const statusSummary = isPaymentRefunded
                    ? '<div class="rp-subtitle">已退回</div>'
                    : (isRedPacketOpened
                        ? `<div class="rp-subtitle">${isMe ? '已被领取' : '已领取'}</div>`
                        : claimSummary);
                messageBody = `
                <div class="message-redpacket ${(isRedPacketOpened || isPaymentRefunded) ? 'opened' : ''}" data-msg-id="${this._escapeHtml(msg.id || '')}">
                    <div class="rp-main">
                        <div class="rp-icon">
                            <svg viewBox="0 0 24 24" fill="none">
                                <rect x="2" y="4" width="20" height="16" rx="2" fill="#F45448"/>
                                <path d="M2 6 C 2 6, 12 14, 22 6 L 22 4 C 22 4, 2 4, 2 4 Z" fill="#FBD878"/>
                                <circle cx="12" cy="10" r="3.5" fill="#FBD878"/>
                                <rect x="11.2" y="9.2" width="1.6" height="1.6" fill="#F45448"/>
                            </svg>
                        </div>
                        <div class="rp-content">
                            <div class="rp-title">${this._escapeHtml(msg.wish || '恭喜发财，大吉大利')}</div>
                            ${statusSummary}
                        </div>
                    </div>
                    <div class="rp-footer">${this._escapeHtml(packetFooter)}</div>
                </div>
            `;
                break;
            }
            // 表情包消息：本地自定义表情优先，其次 ALAPI，最后关键词占位卡片
           case 'sticker':
                const stickerKeyword = String(msg.keyword || '发呆');
                const directStickerUrl = this.normalizeStickerDirectImageUrl(msg.stickerUrl || stickerKeyword);
                if (directStickerUrl) {
                    messageBody = `
                    <div class="message-sticker-box" style="line-height:0; display:inline-block; max-width:min(156px, 100%); max-height:156px;">
                        ${this.renderDirectStickerImage(directStickerUrl, stickerKeyword || '表情包', { maxHeight: 156 })}
                    </div>`;
                    break;
                }

                const matchedCustomEmoji = this.findCustomEmojiByKeyword(stickerKeyword);

                if (matchedCustomEmoji && matchedCustomEmoji.image) {
                    messageBody = `
                    <div class="message-sticker-box" style="line-height:0; display:inline-block; max-width:min(156px, 100%); max-height:156px;">
                        ${this.renderCustomEmojiStickerImage(matchedCustomEmoji, { maxHeight: 156 })}
                    </div>`;
                    break;
                }

                // 没有匹配到自定义表情，走 API；若失败则显示关键词占位卡片（不再映射 emoji）
                const stickerCacheKey = this.buildStickerCacheKey(stickerKeyword);
                messageBody = `
                <div class="message-sticker-box" style="line-height:1.2;">
                    <span class="wechat-sticker-target"
                        data-key="${this.escapeInlineStickerAttr(stickerCacheKey)}"
                        data-keyword="${this.escapeInlineStickerAttr(stickerKeyword)}"
                        data-fallback-size="56"
                        data-emoji-size="24"
                        style="display:inline-flex;align-items:center;justify-content:center;max-width:min(156px, 100%);max-height:156px;background:transparent;padding:0;">
                        ${this.buildStickerKeywordFallbackMarkup(stickerKeyword, 56)}
                    </span>
                </div>`;
                break;

            case 'weibo_card': {
                const wb = msg.weiboData || {};
                messageBody = `
                <div class="message-weibo-card" data-msg-id="${this._escapeHtml(msg.id || '')}" style="background: #fff; border: 1px solid #e8e8e8; border-radius: 8px; overflow: hidden; max-width: 220px; cursor: pointer;">
                    <div style="padding: 10px;">
                        <div style="font-size: 13px; font-weight: 600; color: #1a1a1a; margin-bottom: 4px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">
                            ${this._escapeHtml(wb.blogger || '微博')}
                        </div>
                        <div style="font-size: 12px; color: #666; line-height: 1.4; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;">
                            ${replacePhoneInlineEmojiTokens(this._escapeHtml((wb.content || '').substring(0, 80)), {
                                size: 16,
                                className: 'wechat-inline-system-emoji'
                            })}
                        </div>
                    </div>
                    <div style="display: flex; align-items: center; justify-content: flex-start; gap: 6px; padding: 6px 10px; background: #f5f5f5; border-top: 1px solid #eee;">
                        <div style="width: 18px; height: 18px; border-radius: 4px; background: #ff9f3d; color: #fff; display: flex; align-items: center; justify-content: center; font-size: 9px; font-weight: 400; flex-shrink: 0;">微</div>
                        <span style="font-size: 11px; color: #999; font-weight: 400;">微博</span>
                    </div>
                </div>
                `;
                break;
            }

            case 'wangxiang_task_card':
            case 'wangxiang_task_confirmation':
            case 'wangxiang_task_invitation': {
                const task = msg.wangxiangTaskData || {};
                const isConfirmation = msg.type === 'wangxiang_task_confirmation';
                const isInvitation = msg.type === 'wangxiang_task_invitation';
                const invitationStatus = String(msg.taskInvitationStatus || 'pending');
                const matched = msg.assignmentMatched !== false;
                const title = this._escapeHtml(task.title || msg.taskTitle || '万象任务');
                const description = this._escapeHtml(task.description || (isConfirmation ? '发布人已确认派发该任务' : '点击查看任务详情'));
                const footerLabel = isInvitation
                    ? (invitationStatus === 'accepted' ? '已同意并加入我的任务' : invitationStatus === 'cancelled' ? '已取消' : '任务邀请')
                    : isConfirmation
                        ? (matched ? '已确认派发' : '未匹配到同名任务')
                        : '任务申请';
                const accentColor = isInvitation
                    ? (invitationStatus === 'accepted' ? '#16a36a' : invitationStatus === 'cancelled' ? '#8b949e' : '#7c5ce7')
                    : isConfirmation ? (matched ? '#16a36a' : '#d97706') : '#1687b8';
                const iconClass = isInvitation ? 'fa-envelope-open-text' : isConfirmation ? 'fa-clipboard-check' : 'fa-list-check';
                messageBody = `
                <div class="message-wangxiang-task-card" data-msg-id="${this._escapeHtml(msg.id || '')}" style="background:#fff; border:1px solid #e3e8ec; border-radius:8px; overflow:hidden; width:220px; max-width:100%; cursor:pointer; box-shadow:0 1px 2px rgba(0,0,0,0.04);">
                    <div style="padding:11px 11px 10px;">
                        <div style="display:flex; align-items:center; gap:8px; margin-bottom:7px;">
                            <div style="width:30px; height:30px; border-radius:7px; background:${accentColor}; color:#fff; display:flex; align-items:center; justify-content:center; font-size:14px; flex:0 0 30px;"><i class="fa-solid ${iconClass}"></i></div>
                            <div style="min-width:0; flex:1;">
                                <div style="font-size:13px; font-weight:700; color:#17212b; line-height:1.3; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${title}</div>
                                <div style="font-size:10px; color:${accentColor}; line-height:1.25; margin-top:2px;">${footerLabel}</div>
                            </div>
                        </div>
                        <div style="font-size:12px; color:#5f6b75; line-height:1.5; display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; overflow:hidden; word-break:break-word;">${description}</div>
                    </div>
                    <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; padding:7px 10px; background:#f5f7f8; border-top:1px solid #e8ecef;">
                        <span style="font-size:11px; color:#77838d;">万象</span>
                        <span style="font-size:10px; color:#9aa4ac;">查看详情</span>
                    </div>
                </div>`;
                break;
            }

            case 'poker_card': {
                const poker = msg.pokerData || {};
                const title = this._escapeHtml(poker.title || '德州扑克牌局记录');
                const desc = this._escapeHtml(poker.desc || poker.content || '点击查看完整牌局内容');
                messageBody = `
                <div class="message-poker-card" data-msg-id="${this._escapeHtml(msg.id || '')}" style="background:#fff; border:1px solid #e8e8e8; border-radius:8px; overflow:hidden; max-width:228px; cursor:pointer; box-shadow:0 1px 2px rgba(0,0,0,0.04);">
                    <div style="padding:11px 11px 10px;">
                        <div style="display:flex; align-items:center; gap:8px; margin-bottom:7px;">
                            <div style="width:28px; height:28px; border-radius:7px; background:linear-gradient(135deg,#2563eb,#0f172a); color:#fff; display:flex; align-items:center; justify-content:center; font-size:14px; font-weight:700; flex-shrink:0;">♠</div>
                            <div style="min-width:0; flex:1;">
                                <div style="font-size:13px; font-weight:700; color:#1a1a1a; line-height:1.25; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${title}</div>
                                <div style="font-size:10px; color:#999; line-height:1.25; margin-top:2px;">牌局分享</div>
                            </div>
                        </div>
                        <div style="font-size:12px; color:#666; line-height:1.45; display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; overflow:hidden; word-break:break-word;">${desc}</div>
                    </div>
                    <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; padding:7px 10px; background:#f6f6f6; border-top:1px solid #eee;">
                        <span style="font-size:11px; color:#999;">德州扑克</span>
                        <span style="font-size:10px; color:#b0b0b0;">查看详情</span>
                    </div>
                </div>
                `;
                break;
            }

            case 'werewolf_card': {
                const werewolf = msg.werewolfData || {};
                const title = this._escapeHtml(werewolf.title || '狼人杀复盘记录');
                const desc = this._escapeHtml(werewolf.desc || werewolf.content || '点击查看完整复盘内容');
                const result = this._escapeHtml(werewolf.result || '复盘分享');
                messageBody = `
                <div class="message-werewolf-card" data-msg-id="${this._escapeHtml(msg.id || '')}" style="background:#fff; border:1px solid #e8e8e8; border-radius:8px; overflow:hidden; max-width:228px; cursor:pointer; box-shadow:0 1px 2px rgba(0,0,0,0.04);">
                    <div style="padding:11px 11px 10px;">
                        <div style="display:flex; align-items:center; gap:8px; margin-bottom:7px;">
                            <div style="width:28px; height:28px; border-radius:7px; background:linear-gradient(135deg,#7f1d1d,#111827); color:#fff; display:flex; align-items:center; justify-content:center; font-size:13px; font-weight:800; flex-shrink:0;">狼</div>
                            <div style="min-width:0; flex:1;">
                                <div style="font-size:13px; font-weight:700; color:#1a1a1a; line-height:1.25; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${title}</div>
                                <div style="font-size:10px; color:#999; line-height:1.25; margin-top:2px;">${result}</div>
                            </div>
                        </div>
                        <div style="font-size:12px; color:#666; line-height:1.45; display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; overflow:hidden; word-break:break-word;">${desc}</div>
                    </div>
                    <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; padding:7px 10px; background:#f6f6f6; border-top:1px solid #eee;">
                        <span style="font-size:11px; color:#999;">狼人杀</span>
                        <span style="font-size:10px; color:#b0b0b0;">查看复盘</span>
                    </div>
                </div>
                `;
                break;
            }

            case 'undercover_card': {
                const undercover = msg.undercoverData || {};
                const title = this._escapeHtml(undercover.title || '谁是卧底本局战绩');
                const desc = this._escapeHtml(undercover.desc || undercover.content || '点击查看完整本局战绩');
                const result = this._escapeHtml(undercover.result || '本局战绩分享');
                messageBody = `
                <div class="message-undercover-card" data-msg-id="${this._escapeHtml(msg.id || '')}" style="background:#fff; border:1px solid #e8e8e8; border-radius:8px; overflow:hidden; max-width:228px; cursor:pointer; box-shadow:0 1px 2px rgba(0,0,0,0.04);">
                    <div style="padding:11px 11px 10px;">
                        <div style="display:flex; align-items:center; gap:8px; margin-bottom:7px;">
                            <div style="width:28px; height:28px; border-radius:7px; background:linear-gradient(135deg,#c27a35,#604126); color:#fff; display:flex; align-items:center; justify-content:center; font-size:13px; font-weight:800; flex-shrink:0;">卧</div>
                            <div style="min-width:0; flex:1;">
                                <div style="font-size:13px; font-weight:700; color:#1a1a1a; line-height:1.25; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${title}</div>
                                <div style="font-size:10px; color:#999; line-height:1.25; margin-top:2px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${result}</div>
                            </div>
                        </div>
                        <div style="font-size:12px; color:#666; line-height:1.45; display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; overflow:hidden; word-break:break-word;">${desc}</div>
                    </div>
                    <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; padding:7px 10px; background:#f6f6f6; border-top:1px solid #eee;">
                        <span style="font-size:11px; color:#999;">谁是卧底</span>
                        <span style="font-size:10px; color:#b0b0b0;">查看战绩</span>
                    </div>
                </div>
                `;
                break;
            }

            case 'catbox_care_card': {
                const petName = this._escapeHtml(msg.catboxPetName || '小猫');
                messageBody = `
                    <div class="message-catbox-care-card" style="width: 190px; border-radius: 10px; overflow: hidden; background: #f5d98a; border: 1px solid #ead7aa; box-shadow: 0 1px 2px rgba(0,0,0,0.08);">
                        <div style="display:flex; align-items:center; gap:7px; padding:8px; background:#f5d98a;">
                            <div style="width:28px; height:28px; border-radius:8px; background:#fffaf0; color:#19120f; display:flex; align-items:center; justify-content:center; font-size:15px; border:1px solid rgba(42,28,25,0.14);">🐾</div>
                            <div style="min-width:0;">
                                <div style="font-size:12px; font-weight:700; color:#2a1c19;">猫盒照顾</div>
                                <div style="font-size:10px; color:#6d4c27; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">帮你喂养了 ${petName}</div>
                            </div>
                        </div>
                    </div>
                `;
                break;
            }

            case 'catbox_coadopt_invite': {
                const status = String(msg.catboxInviteStatus || 'pending').trim();
                const petName = this._escapeHtml(msg.catboxPetName || '小猫');
                const statusText = status === 'accepted' ? '已接收' : (status === 'rejected' ? '已拒绝' : '等待中');
                const statusColor = status === 'accepted' ? '#228b52' : (status === 'rejected' ? '#9a3b42' : '#8a6428');
                messageBody = `
                    <div class="message-catbox-invite-card" style="width: 190px; border-radius: 10px; overflow: hidden; background: #f5d98a; border: 1px solid #ead7aa; box-shadow: 0 1px 2px rgba(0,0,0,0.08);">
                        <div style="display:flex; align-items:center; gap:7px; padding:8px;">
                            <div style="width:28px; height:28px; border-radius:8px; background:#fffaf0; color:#19120f; display:flex; align-items:center; justify-content:center; font-size:15px; border:1px solid rgba(42,28,25,0.14);">🐾</div>
                            <div style="min-width:0; flex:1;">
                                <div style="font-size:12px; font-weight:700; color:#2a1c19;">猫盒共养邀请</div>
                                <div style="font-size:10px; color:#6d4c27; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">一起照顾 ${petName}</div>
                            </div>
                            <span style="flex:0 0 auto; border-radius:999px; padding:3px 6px; background:rgba(255,255,255,0.66); color:${statusColor}; font-size:10px; font-weight:700;">${statusText}</span>
                        </div>
                    </div>
                `;
                break;
            }

            case 'music_listen': {
                const activeSession = this.app.wechatData.getMusicListening?.(this.app.currentChat?.id);
                const musicInfo = msg.musicListen || activeSession || {};
                const listenStatus = String(msg.musicListenStatus || '').trim();
                const sourceMessageId = String(activeSession?.sourceMessageId || '').trim();
                const thisMessageId = String(msg.id || '').trim();
                const savedSongName = String(musicInfo.songName || '').trim();
                const savedArtist = String(musicInfo.artist || '').trim();
                const activeSongName = String(activeSession?.songName || '').trim();
                const activeArtist = String(activeSession?.artist || '').trim();
                const isSameSong = !!savedSongName
                    && savedSongName === activeSongName
                    && (!savedArtist || !activeArtist || savedArtist === activeArtist);
                const isOwnActiveSession = !!activeSession
                    && (sourceMessageId ? sourceMessageId === thisMessageId : isSameSong);
                const isEnded = listenStatus === 'ended' || listenStatus === 'cancelled' || !isOwnActiveSession;
                const songTitle = this._escapeHtml(musicInfo.songName || '正在播放');
                const artistName = this._escapeHtml(musicInfo.artist || '');
                const contactName = this._escapeHtml(activeSession?.contactName || musicInfo.contactName || senderName || this.app.currentChat?.name || '好友');
                const userAvatar = activeSession?.userAvatar || userInfo.avatar || '';
                const normalizeAvatar = value => String(value || '').trim();
                const pickContactAvatar = (...candidates) => {
                    const normalizedUserAvatar = normalizeAvatar(userAvatar);
                    for (const candidate of candidates) {
                        const normalized = normalizeAvatar(candidate);
                        if (normalized && normalized !== normalizedUserAvatar) return candidate;
                    }
                    return '';
                };
                const contactAvatar = pickContactAvatar(
                    this.app.wechatData.getContact?.(activeSession?.contactId || musicInfo.contactId)?.avatar,
                    this.app.wechatData.getContactByName?.(activeSession?.contactName || musicInfo.contactName)?.avatar,
                    this.app.currentChat?.avatar,
                    this.app.wechatData.getContactAutoAvatar?.(activeSession?.contactId || musicInfo.contactId),
                    this.app.wechatData.getContactAutoAvatar?.(activeSession?.contactName || musicInfo.contactName),
                    senderAvatar,
                    musicInfo.contactAvatar,
                    activeSession?.contactAvatar
                );
                const playlistCover = (() => {
                    const list = window.VirtualPhone?.musicApp?.musicData?.getPlaylist?.() || [];
                    const targetSong = String(musicInfo.songName || '').trim();
                    const targetArtist = String(musicInfo.artist || '').trim();
                    const found = Array.isArray(list)
                        ? list.find(song =>
                            String(song?.name || '').trim() === targetSong
                            && (!targetArtist || String(song?.artist || '').trim() === targetArtist)
                        )
                        : null;
                    return found?.pic || '';
                })();
                const coverUrl = this._escapeHtml(musicInfo.cover || musicInfo.pic || playlistCover || this._getDefaultMusicCover());
                const fallbackCover = this._escapeHtml(this._getDefaultMusicCover());
                const stateClass = isEnded ? 'state-ended' : 'state-active';
                const statusText = isEnded ? '共听已结束' : '<span class="message-music-card-dot"></span>正在共听';
                const bottomText = isEnded ? `你和 ${contactName}` : `你和 ${contactName}`;
                messageBody = `
                    <div class="message-music-card ${stateClass}" data-chat-id="${this._escapeHtml(this.app.currentChat?.id || '')}">
                        <div class="message-music-card-bg" style="background-image:url('${coverUrl}')"></div>
                        <div class="message-music-card-overlay"></div>
                        <div class="message-music-card-content">
                            <div class="message-music-card-top">
                                <div class="message-music-card-visual">
                                    <div class="message-music-card-vinyl"></div>
                                    <img class="message-music-card-cover" src="${coverUrl}" alt="" onerror="this.src='${fallbackCover}'">
                                </div>
                                <div class="message-music-card-info">
                                    <div class="message-music-card-status">${statusText}</div>
                                    <div class="message-music-card-title">${songTitle}</div>
                                    <div class="message-music-card-artist">${artistName}</div>
                                </div>
                            </div>
                            <div class="message-music-card-bottom">
                                <div class="message-music-card-users">
                                    <div class="message-music-card-avatars">
                                        <span>${this.app.renderAvatar(userAvatar, '😊', userInfo.name)}</span>
                                        <span>${this.app.renderAvatar(contactAvatar, '👤', contactName)}</span>
                                    </div>
                                    <span class="message-music-card-user-text">${bottomText}</span>
                                </div>
                                ${isEnded ? `
                                    <span class="message-music-card-ended">已结束</span>
                                ` : `
                                    <button type="button" class="message-music-card-btn is-glass message-music-listen-cancel" data-chat-id="${this._escapeHtml(this.app.currentChat?.id || '')}">
                                        取消听歌
                                    </button>
                                `}
                            </div>
                        </div>
                    </div>
                `;
                break;
            }

            case 'music_invite': {
                const activeSession = this.app.wechatData.getMusicListening?.(this.app.currentChat?.id);
                const invite = msg.musicInvite || {};
                const status = String(msg.musicInviteStatus || invite.status || 'pending').trim();
                const sourceMessageId = String(activeSession?.sourceMessageId || '').trim();
                const thisMessageId = String(msg.id || '').trim();
                const inviteSongName = String(invite.songName || msg.songName || '').trim();
                const inviteArtist = String(invite.artist || msg.artist || '').trim();
                const activeSongName = String(activeSession?.songName || '').trim();
                const activeArtist = String(activeSession?.artist || '').trim();
                const isSameSong = !!inviteSongName
                    && inviteSongName === activeSongName
                    && (!inviteArtist || !activeArtist || inviteArtist === activeArtist);
                const isOwnActiveSession = !!activeSession
                    && (sourceMessageId ? sourceMessageId === thisMessageId : isSameSong);
                const isAccepted = status === 'accepted' && isOwnActiveSession;
                const isRejected = status === 'rejected';
                const isEndedByPlayback = status === 'ended' || status === 'cancelled' || (status === 'accepted' && !isOwnActiveSession);
                const isEnded = isRejected || isEndedByPlayback;
                const songTitle = this._escapeHtml(inviteSongName || '未知歌曲');
                const artistName = this._escapeHtml(inviteArtist || '未知歌手');
                const coverUrl = this._escapeHtml(invite.cover || msg.cover || this._getDefaultMusicCover());
                const fallbackCover = this._escapeHtml(this._getDefaultMusicCover());
                const inviterName = this._escapeHtml(msg.from || senderName || this.app.currentChat?.name || '对方');
                const userInfo = this.app.wechatData.getUserInfo();
                const userAvatar = userInfo.avatar || '';
                const inviterAvatar = senderAvatar || this.app.currentChat?.avatar || '';
                const stateClass = isAccepted ? 'state-active' : (isEnded ? 'state-ended' : 'state-invite');
                const statusText = isAccepted ? '<span class="message-music-card-dot"></span>正在共听' : (isEnded ? '共听已结束' : '邀请你一起听歌');
                const bottomText = isAccepted ? `你和 ${inviterName}` : (isEnded ? `你和 ${inviterName}` : `来自 ${inviterName}`);
                messageBody = `
                    <div class="message-music-card ${stateClass}" data-message-id="${this._escapeHtml(msg.id || '')}">
                        <div class="message-music-card-bg" style="background-image:url('${coverUrl}')"></div>
                        <div class="message-music-card-overlay"></div>
                        <div class="message-music-card-content">
                            <div class="message-music-card-top">
                                <div class="message-music-card-visual">
                                    <div class="message-music-card-vinyl"></div>
                                    <img class="message-music-card-cover" src="${coverUrl}" alt="" onerror="this.src='${fallbackCover}'">
                                </div>
                                <div class="message-music-card-info">
                                    <div class="message-music-card-status">${statusText}</div>
                                    <div class="message-music-card-title">${songTitle}</div>
                                    <div class="message-music-card-artist">${artistName}</div>
                                </div>
                            </div>
                            <div class="message-music-card-bottom">
                                <div class="message-music-card-users">
                                    <div class="message-music-card-avatars">
                                        ${isAccepted ? `
                                            <span>${this.app.renderAvatar(userAvatar, '😊', userInfo.name)}</span>
                                            <span>${this.app.renderAvatar(inviterAvatar, '👤', inviterName)}</span>
                                        ` : `
                                            <span>${this.app.renderAvatar(inviterAvatar, '👤', inviterName)}</span>
                                        `}
                                    </div>
                                    <span class="message-music-card-user-text">${bottomText}</span>
                                </div>
                                ${isAccepted || isEnded ? `
                                    <span class="message-music-card-ended">${isAccepted ? '共听中' : (isRejected ? '已拒绝' : '已结束')}</span>
                                ` : `
                                    <div class="message-music-card-actions">
                                        <button type="button" class="message-music-card-btn is-glass" data-action="reject-music-invite" data-message-id="${this._escapeHtml(msg.id || '')}">拒绝</button>
                                        <button type="button" class="message-music-card-btn is-primary" data-action="accept-music-invite" data-message-id="${this._escapeHtml(msg.id || '')}">接受</button>
                                    </div>
                                `}
                            </div>
                        </div>
                    </div>
                `;
                break;
            }

            /* ============================================================
             * [v4.29.0 · R4-X7] 群投票三态卡
             *   ★ 判定词与标签表**只许内核一份**（config/group-vote-contract.js）：
             *     这里不写第二份状态字面量、不写第二份标签表，只把读数摆出来。
             *   ★ 平票与「无人支持」**视觉上也不许同形**：平票给可点的选项行 +
             *     一句「该由你点名」；无人支持只给一句「等人表态」—— 两态处置相反。
             * ============================================================ */
            case 'group_vote': {
                messageBody = this._renderGroupVoteCard(msg);
                break;
            }
            case 'group_vote_statement': {
                const gv = (msg.groupVote && typeof msg.groupVote === 'object') ? msg.groupVote : {};
                const choice = String(gv.choice || '').trim().toLowerCase();
                const cls = choice === 'support' ? 'is-support'
                    : (choice === 'oppose' ? 'is-oppose' : 'is-abstain');
                const choiceText = this.app.voteChoiceLabel
                    ? this.app.voteChoiceLabel(choice)
                    : String(gv.choice || '');
                const optText = String(gv.optionLabel || gv.optionId || '').trim();
                const who = this._escapeHtml(String(gv.memberName || senderName || '').trim());
                messageBody = `
                    <div class="message-group-vote-statement ${cls}">
                        <span>${who}</span><span>${this._escapeHtml(choiceText)}</span>${optText ? `<span>${this._escapeHtml(optText)}</span>` : ''}
                    </div>
                `;
                break;
            }
            case 'group_vote_activity': {
                /* 已成活动：★ 「已生成活动」与「已约好」**不同形** —— 卡面逐字写
                 *   「仍未成为约定」，约定落笔归日历 owner。 */
                const act = (msg.groupVoteActivity && typeof msg.groupVoteActivity === 'object') ? msg.groupVoteActivity : {};
                const parts = Array.isArray(act.participants) ? act.participants : [];
                const absent = Array.isArray(act.absent) ? act.absent : [];
                messageBody = `
                    <div class="message-group-vote">
                        <div class="message-group-vote-head">
                            <span class="message-group-vote-title">已定活动</span>
                            <span class="message-group-vote-badge">第 ${this._escapeHtml(String(act.round || 1))} 轮</span>
                        </div>
                        <div class="message-group-vote-question">${this._escapeHtml(String(act.label || ''))}</div>
                        <div class="message-group-vote-foot">
                            参加 ${parts.length} 人${parts.length ? `：${this._escapeHtml(parts.join('、'))}` : ''}<br>
                            ${absent.length ? `没表态 ${absent.length} 人（**不被代投**）：${this._escapeHtml(absent.join('、'))}<br>` : ''}
                            **仍未成为约定** —— 约定归日历，本卡一个字节都没写。
                        </div>
                    </div>
                `;
                break;
            }

            case 'gathering_card': {
                messageBody = this._renderGatheringCard(msg);
                break;
            }
            case 'gathering_reply': {
                /* ★ 一条答复消息**只是一条答复**：它不改卡上的任何计数
                 *   （计数由卡重绘时从台账现读）—— 消息是证据，台账是读数。 */
                const gr = (msg.gatheringReply && typeof msg.gatheringReply === 'object') ? msg.gatheringReply : {};
                const who = this._escapeHtml(String(gr.name || gr.memberId || senderName || '').trim());
                const label = this.app.replyLabelOf ? String(this.app.replyLabelOf(gr.reply) || '') : '';
                const cls = gr.reply === 'yes' ? 'is-yes' : (gr.reply === 'no' ? 'is-no' : 'is-maybe');
                messageBody = `
                    <div class="message-gather-reply ${cls}">
                        <span>${who}</span><span>${this._escapeHtml(label)}</span>
                    </div>
                `;
                break;
            }
            case 'honey_invite': {
                const statusText = String(msg.honeyInviteStatus || msg.status || '').trim();
                const displayStatus = statusText || (isMe ? '等待回应' : '等待中...');
                const statusClass = /拒绝/.test(displayStatus)
                    ? 'is-rejected'
                    : (/接受/.test(displayStatus) ? 'is-accepted' : 'is-waiting');
                messageBody = `
                <div class="message-honey-invite ${statusClass}">
                    <div class="message-honey-invite-head">
                        <span class="message-honey-invite-title">蜜语邀约</span>
                        <span class="message-honey-invite-badge">${isMe ? '已发送' : '微信好友'}</span>
                    </div>
                    <div class="message-honey-invite-sub">直播间</div>
                    <div class="message-honey-invite-foot">${this._escapeHtml(displayStatus)}</div>
                </div>
            `;
                break;
            }

            default:
                // 🔥 普通文本消息（引用在气泡外下方显示）
                messageBody = this.renderTextMessageBubble(msg.content, { isGroupChat });
                break;
        }

        // 🔥 引用内容：独立的 div，不影响气泡宽度
        const quoteHtml = msg.quote ? `<div style="font-size: 10px; color: #888; background: rgba(0,0,0,0.05); padding: 2px 6px; border-radius: 3px; margin-top: 3px; max-width: 120px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; display: block;">${this._escapeHtml(msg.quote.sender)}: ${this._escapeHtml(msg.quote.content.length > 10 ? msg.quote.content.substring(0, 10) + '...' : msg.quote.content)}</div>` : '';

        return `
        <div class="chat-message ${isMe ? 'message-right' : 'message-left'}${selectionClass}${selectedClass}" data-message-id="${this._escapeHtml(messageId)}" data-message-index="${Number(messageIndex)}">
            ${selectionCheckHtml}
            ${!isMe ? `<div class="message-avatar">${this.app.renderAvatar(senderAvatar, '👤', senderName)}</div>` : ''}
            <div class="message-content" style="display: inline-flex; flex-direction: column; ${isMe ? 'align-items: flex-end;' : 'align-items: flex-start;'}">
                ${!isMe && isGroupChat ? `<div class="message-sender" style="font-size: 12px; color: #576b95; margin-bottom: 2px;">${this._escapeHtml(senderName)}</div>` : ''}
                <div style="display: inline-block; max-width:100%;">${messageBody}</div>
                ${quoteHtml}
            </div>
            ${isMe ? `<div class="message-avatar">${this.app.renderAvatar(userInfo.avatar, '😊', userInfo.name)}</div>` : ''}
        </div>
    `;
    }

    /* [v4.157.0 · R22-O1] 渲染内核已抽到 ./chat-render-core.js（7 个方法：投票卡 /
     * 邀约卡 / 内心 OS / 文本气泡 / 表情面板）。此处**不留第二份实现**：
     * 原型混入在文件末尾 Object.assign(ChatView.prototype, chatRenderCore)，
     * 方法里的 this 仍是本实例，全部调用点一行未改。 */


    _readPersistentStickerCache() {
        const storage = this._getStickerPersistentStorage();
        if (!storage?.get) return {};
        try {
            const raw = storage.get(WECHAT_STICKER_ALAPI_CACHE_KEY, {});
            const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
            if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
            return parsed;
        } catch (e) {
            console.warn('[Wechat] 读取 ALAPI 表情缓存失败:', e);
            return {};
        }
    }

    _normalizePersistentStickerCacheEntry(entry) {
        const normalizeCachedUrl = (url) => {
            const rawUrl = String(url || '').trim();
            if (/^\/backgrounds\/phone_[^?#]+/i.test(rawUrl)) return rawUrl;
            return this.normalizeStickerUrl(rawUrl) || '';
        };
        if (typeof entry === 'string') {
            return {
                url: normalizeCachedUrl(entry),
                savedAt: 0,
                failed: false
            };
        }
        if (!entry || typeof entry !== 'object') return null;
        return {
            url: normalizeCachedUrl(entry.url),
            keyword: String(entry.keyword || '').trim(),
            savedAt: Number(entry.savedAt) || 0,
            failed: entry.failed === true
        };
    }

    _getPersistentStickerCacheEntry(cacheKey) {
        const key = String(cacheKey || '').trim();
        if (!key) return null;
        const cache = this._readPersistentStickerCache();
        const entry = this._normalizePersistentStickerCacheEntry(cache[key]);
        if (!entry) return null;

        const now = Date.now();
        if (entry.savedAt > 0 && now - entry.savedAt > WECHAT_STICKER_ALAPI_CACHE_TTL) {
            delete cache[key];
            this._writePersistentStickerCache(cache);
            return null;
        }
        if (entry.failed) return { ...entry, url: '' };
        if (!entry.url) return null;
        return entry;
    }

    /* [v3.74.0 · 计划 R-O4 第 4 条] 写口收成一处、并**回话**：此前这一格写没写下去
     *   外面无从得知（裸 set 不看返回值，真机上 async 恒「成功」）。
     *   现在返回回执：`saved !== true` 说明调用没落 —— 调用方据此决定要不要重试，
     *   而不是「写完就当缓存有了」（那会让贴纸每轮重开都重新盲搜，且没人知道原因）。 */
    _writePersistentStickerCache(cache) {
        const storage = this._getStickerPersistentStorage();
        if (!storage?.set || !cache || typeof cache !== 'object') {
            return { saved: false, why: 'no_api' };
        }
        const entries = Object.entries(cache)
            .map(([key, value]) => [key, this._normalizePersistentStickerCacheEntry(value)])
            .filter(([key, value]) => key && value && (value.url || value.failed))
            .sort((a, b) => (Number(b[1].savedAt) || 0) - (Number(a[1].savedAt) || 0))
            .slice(0, WECHAT_STICKER_ALAPI_CACHE_MAX);
        const nextCache = Object.fromEntries(entries);
        return writeReceipt(storage, WECHAT_STICKER_ALAPI_CACHE_KEY, nextCache);
    }

    _setPersistentStickerCacheEntry(cacheKey, entry) {
        const key = String(cacheKey || '').trim();
        if (!key) return { saved: false, why: 'no_key' };
        const cache = this._readPersistentStickerCache();
        cache[key] = {
            keyword: String(entry?.keyword || '').trim(),
            url: String(entry?.url || '').trim(),
            failed: entry?.failed === true,
            savedAt: Number(entry?.savedAt) || Date.now()
        };
        return this._writePersistentStickerCache(cache);
    }

    getStickerAlapiToken() {
        const storage = window.VirtualPhone?.storage;
        if (!storage || typeof storage.get !== 'function') return '';
        return String(storage.get('global_alapi_token') || '').trim();
    }

    buildAlapiStickerApiUrl(keyword, token) {
        const params = new URLSearchParams({
            token: String(token || '').trim(),
            keyword: String(keyword || '').trim()
        });
        return `https://v2.alapi.cn/api/doutu?${params.toString()}`;
    }

    normalizeStickerUrl(rawUrl) {
        const value = String(rawUrl || '').trim();
        if (!value) return '';
        if (value.startsWith('//')) return `https:${value}`;
        if (/^https?:\/\//i.test(value)) return value;
        return '';
    }

    extractStickerUrlFromPayload(payload) {
        if (!payload) return '';

        const tryUrl = (candidate) => this.normalizeStickerUrl(candidate);

        if (typeof payload === 'string') {
            const textUrl = tryUrl(payload);
            if (textUrl) return textUrl;
        }

        const candidates = [
            payload?.url,
            payload?.imgurl,
            payload?.image,
            payload?.data?.url,
            payload?.data?.imgurl,
            payload?.data?.image,
            payload?.data?.doutu,
            payload?.data?.img,
            payload?.data?.[0]?.url,
            payload?.data?.[0]?.imgurl,
            payload?.data?.[0]?.image,
            payload?.result?.url,
            payload?.result?.imgurl,
            payload?.result?.image
        ];

        for (const candidate of candidates) {
            const normalized = tryUrl(candidate);
            if (normalized) return normalized;
        }

        try {
            const serialized = JSON.stringify(payload);
            const match = serialized.match(/https?:\\?\/\\?\/[^"\\\s]+/i);
            if (match && match[0]) {
                return tryUrl(match[0].replace(/\\\//g, '/'));
            }
        } catch (e) {
            // ignore
        }

        return '';
    }

    async resolveStickerUrlFromAlapi(apiUrl) {
        const fallbackUrl = String(apiUrl || '').trim();
        if (!fallbackUrl) return '';

        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 4500);

        try {
            const resp = await fetch(fallbackUrl, {
                method: 'GET',
                signal: controller.signal,
                headers: { Accept: 'application/json,text/plain,*/*' }
            });

            if (!resp.ok) return fallbackUrl;

            const contentType = String(resp.headers.get('content-type') || '').toLowerCase();
            if (contentType.startsWith('image/')) {
                return fallbackUrl;
            }

            const raw = await resp.text();
            if (!raw) return fallbackUrl;

            let parsed = null;
            try {
                parsed = JSON.parse(raw);
            } catch (e) {
                parsed = raw;
            }

            const resolved = this.extractStickerUrlFromPayload(parsed);
            return resolved || fallbackUrl;
        } catch (err) {
            // 网络/CORS 失败时，交给 <img src=apiUrl> 再尝试一次
            return fallbackUrl;
        } finally {
            clearTimeout(timeout);
        }
    }

    async _loadRemoteStickerBlob(imageUrl) {
        const safeUrl = String(imageUrl || '').trim();
        if (!safeUrl || !/^https?:\/\//i.test(safeUrl)) return null;
        const response = await fetch(safeUrl, {
            method: 'GET',
            cache: 'no-store',
            credentials: 'omit',
            referrerPolicy: 'no-referrer'
        });
        if (!response.ok) throw new Error(`读取 ALAPI 表情失败（HTTP ${response.status}）`);

        const contentType = String(response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
        const arrayBuffer = await response.arrayBuffer();
        if (!arrayBuffer || arrayBuffer.byteLength <= 0) throw new Error('ALAPI 表情图片为空');

        const bytes = new Uint8Array(arrayBuffer);
        const mime = resolveImageMime(bytes, contentType);
        if (!mime) throw new Error('ALAPI 表情响应不是有效图片');
        return new Blob([arrayBuffer], { type: mime });
    }

    async _persistAlapiStickerImage(remoteUrl, cacheKey, keyword) {
        const safeUrl = String(remoteUrl || '').trim();
        if (!safeUrl) return '';
        if (/^\/backgrounds\/phone_[^?#]+/i.test(safeUrl)) return safeUrl;
        if (!/^https?:\/\//i.test(safeUrl)) return '';

        const imageManager = window.VirtualPhone?.imageManager;
        if (!imageManager?.uploadBlob) return '';

        const blob = await this._loadRemoteStickerBlob(safeUrl);
        if (!blob) return '';
        const seed = `${this._simpleImageHash(`${cacheKey}|${keyword}|${safeUrl}`).toString(36)}`;
        const uploadedUrl = await imageManager.uploadBlob(blob, `wechat_sticker_${seed}`);
        const normalized = String(uploadedUrl || '').trim();
        return /^\/backgrounds\/phone_[^?#]+/i.test(normalized) ? normalized : '';
    }

    getInlineStickerCacheStore() {
        if (!window.VirtualPhone) window.VirtualPhone = {};
        if (!window.VirtualPhone._wechatInlineStickerCache || typeof window.VirtualPhone._wechatInlineStickerCache !== 'object') {
            window.VirtualPhone._wechatInlineStickerCache = {};
        }
        return window.VirtualPhone._wechatInlineStickerCache;
    }

    getInlineStickerPendingStore() {
        if (!window.VirtualPhone) window.VirtualPhone = {};
        if (!(window.VirtualPhone._wechatInlineStickerPending instanceof Set)) {
            window.VirtualPhone._wechatInlineStickerPending = new Set();
        }
        return window.VirtualPhone._wechatInlineStickerPending;
    }

    scheduleInlineStickerHydration() {
        if (this._inlineStickerHydrateTimer) {
            clearTimeout(this._inlineStickerHydrateTimer);
        }
        this._inlineStickerHydrateTimer = setTimeout(() => {
            this._inlineStickerHydrateTimer = null;
            this.hydrateInlineStickers();
        }, 60);
    }

    hydrateInlineStickers() {
        const root = document.getElementById('chat-messages');
        if (!root) return;

        const nodes = Array.from(root.querySelectorAll('.wechat-inline-sticker[data-key][data-keyword], .wechat-sticker-target[data-key][data-keyword]'));
        if (nodes.length === 0) return;

        const cache = this.getInlineStickerCacheStore();
        const pending = this.getInlineStickerPendingStore();

        nodes.forEach(node => {
            if (!node || !node.isConnected) return;
            const key = String(node.dataset.key || '').trim();
            const keyword = String(node.dataset.keyword || '').trim();
            if (!key || !keyword) return;

            if (Object.prototype.hasOwnProperty.call(cache, key)) {
                const cachedUrl = cache[key];
                if (cachedUrl) {
                    this.applyInlineStickerNode(node, cachedUrl, keyword);
                } else {
                    this.applyInlineStickerFallback(node, keyword);
                }
                return;
            }

            const persistentEntry = this._getPersistentStickerCacheEntry(key);
            if (persistentEntry) {
                cache[key] = persistentEntry.url || null;
                if (persistentEntry.url) {
                    this.applyInlineStickerNode(node, persistentEntry.url, keyword);
                } else {
                    this.applyInlineStickerFallback(node, keyword);
                }
                return;
            }

            if (pending.has(key)) return;
            pending.add(key);
            this.fetchInlineStickerByKeyword(key, keyword).finally(() => {
                pending.delete(key);
            });
        });
    }

    applyInlineStickerNode(node, imageUrl, keyword) {
        if (!node || !node.isConnected) return;
        const safeUrl = String(imageUrl || '');
        const safeKeyword = this.escapeInlineStickerAttr(keyword);
        const imageSize = Number(node.dataset.imageSize) || 0;
        const maxImageSize = imageSize > 0 ? `${Math.max(20, imageSize)}px` : 'min(156px, 100%)';
        const maxImageHeight = imageSize > 0 ? `${Math.max(20, imageSize)}px` : '156px';
        node.style.background = 'transparent';
        node.style.padding = '0';
        node.style.minWidth = '0';
        node.style.minHeight = '0';
        node.style.maxWidth = maxImageSize;
        node.style.maxHeight = maxImageHeight;
        node.innerHTML = `<img src="${safeUrl}" alt="${safeKeyword}" title="${safeKeyword}" referrerpolicy="no-referrer" style="display:block;max-width:100%;max-height:${maxImageHeight};width:auto;height:auto;object-fit:contain;vertical-align:middle;border-radius:8px;">`;
        const imgEl = node.querySelector('img');
        if (imgEl) {
            imgEl.addEventListener('error', () => {
                this.applyInlineStickerFallback(node, keyword);
            }, { once: true });
        }
    }

    buildStickerKeywordFallbackMarkup(keyword, size = 56) {
        const rawKeyword = String(keyword || '').trim() || '表情包';
        const safeKeyword = this._escapeHtml(rawKeyword);
        const boxSize = Math.max(20, Number(size) || 56);

        if (boxSize >= 40) {
            const fontSize = Math.max(10, Math.round(boxSize * 0.2));
            return `<span class="wechat-sticker-fallback-card" title="${safeKeyword}" style="display:inline-flex;align-items:center;justify-content:center;width:${boxSize}px;height:${boxSize}px;padding:6px;box-sizing:border-box;border-radius:8px;background:linear-gradient(180deg,#f7f8fa 0%,#eef1f5 100%);border:1px dashed #cfd6e0;color:#596579;font-size:${fontSize}px;line-height:1.2;text-align:center;word-break:break-all;overflow:hidden;">${safeKeyword}</span>`;
        }

        const chipMaxWidth = Math.max(64, Math.round(boxSize * 4));
        const chipMinHeight = Math.max(18, Math.round(boxSize * 0.95));
        const chipFontSize = Math.max(10, Math.round(boxSize * 0.48));
        return `<span class="wechat-sticker-fallback-chip" title="${safeKeyword}" style="display:inline-flex;align-items:center;justify-content:center;max-width:${chipMaxWidth}px;min-height:${chipMinHeight}px;padding:0 7px;box-sizing:border-box;border-radius:999px;background:#f1f3f6;border:1px dashed #cfd6e0;color:#5a667a;font-size:${chipFontSize}px;line-height:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${safeKeyword}</span>`;
    }

    applyInlineStickerFallback(node, keyword) {
        if (!node || !node.isConnected) return;
        const fallbackSize = Math.max(20, Number(node.dataset.fallbackSize) || Number(node.dataset.emojiSize) || 26);
        node.style.background = 'transparent';
        node.style.padding = '0';
        node.style.minWidth = `${Math.round(fallbackSize * 0.8)}px`;
        node.style.minHeight = `${Math.round(fallbackSize * 0.8)}px`;
        node.style.maxWidth = '';
        node.style.maxHeight = '';
        node.innerHTML = this.buildStickerKeywordFallbackMarkup(keyword, fallbackSize);
    }

    applyInlineStickerByCacheKey(cacheKey, imageUrl, keyword) {
        const root = document.getElementById('chat-messages');
        if (!root) return;

        const targets = Array.from(root.querySelectorAll('.wechat-inline-sticker[data-key][data-keyword], .wechat-sticker-target[data-key][data-keyword]'));
        targets.forEach(node => {
            if (!node || !node.isConnected) return;
            if (String(node.dataset.key || '') !== cacheKey) return;
            if (imageUrl) {
                this.applyInlineStickerNode(node, imageUrl, keyword);
            } else {
                this.applyInlineStickerFallback(node, keyword);
            }
        });
    }

    async fetchInlineStickerByKeyword(cacheKey, keyword) {
        const cache = this.getInlineStickerCacheStore();
        const token = this.getStickerAlapiToken();
        if (!token) {
            cache[cacheKey] = null;
            this.applyInlineStickerByCacheKey(cacheKey, null, keyword);
            return;
        }

        const apiUrl = this.buildAlapiStickerApiUrl(keyword, token);
        const resolvedUrl = await this.resolveStickerUrlFromAlapi(apiUrl);
        const normalizedUrl = this.normalizeStickerUrl(resolvedUrl);
        let finalUrl = normalizedUrl || null;
        if (normalizedUrl) {
            try {
                finalUrl = await this._persistAlapiStickerImage(normalizedUrl, cacheKey, keyword) || normalizedUrl;
            } catch (e) {
                console.warn('[Wechat] ALAPI 表情保存到本地失败，临时使用远程地址:', e);
                finalUrl = normalizedUrl;
            }
        }

        cache[cacheKey] = finalUrl || null;
        if (finalUrl && /^\/backgrounds\/phone_[^?#]+/i.test(finalUrl)) {
            /* [v3.74.0 · 计划 R-O4 第 4 条] 写回执现在会回话：没落下去要说出来，
             *   否则用户下一次重开聊天页发现贴纸又没了，而日志里一片安静。 */
            const w = this._setPersistentStickerCacheEntry(cacheKey, {
                keyword,
                url: finalUrl,
                failed: false
            });
            if (w && w.saved !== true) {
                console.warn('[Wechat] ALAPI 表情缓存未能写下去:', w.why || 'set_false');
            }
        }
        this.applyInlineStickerByCacheKey(cacheKey, cache[cacheKey], keyword);
    }

    /**
     * 🔥 清理AI返回文本中的异常字符间空格
     * 某些AI模型会在中文字符之间插入空格，如 "不 过 ， 如 果"
     * 此方法会智能清理这种异常空格，同时保留正常的词间空格
     */

    _stripCallSpeechPrefix(text, options = {}) {
        const preserveVoiceTag = options?.preserveVoiceTag === true;
        let normalized = this.cleanAbnormalSpaces(String(text || ''));
        if (!normalized) return '';

        let previous = null;
        while (normalized !== previous) {
            previous = normalized;
            normalized = normalized
                .replace(
                    preserveVoiceTag
                        ? /^\s*(?:\[\s*(?:视频|语音通话|视频通话|通话)\s*\]|【\s*(?:视频|语音通话|视频通话|通话)\s*】)\s*/i
                        : /^\s*(?:\[\s*(?:语音|视频|语音通话|视频通话|通话)\s*\]|【\s*(?:语音|视频|语音通话|视频通话|通话)\s*】)\s*/i,
                    ''
                )
                .replace(/^\s*(?:语音|视频)(?:通话)?\s*[：:]\s*/i, '')
                .trim();
        }

        return normalized;
    }

    _buildWechatPaymentStatusContext(messages = [], userName = '用户', targetChat = null) {
        const recentPayments = (Array.isArray(messages) ? messages : [])
            .filter(msg => msg && (msg.type === 'transfer' || msg.type === 'redpacket'))
            .slice(-8);
        if (recentPayments.length === 0) return '';

        const isGroupChat = targetChat?.type === 'group';
        const lines = ['【最近资金状态】'];
        recentPayments.forEach((msg, index) => {
            const isMe = msg.from === 'me' || msg.from === userName;
            const sender = String(isMe ? userName : (msg.from || '对方')).trim() || '对方';
            const amount = Number.parseFloat(msg.amount || 0);
            const amountText = Number.isFinite(amount) ? `¥${amount.toFixed(2)}` : '金额未知';
            const timeText = String(msg.time || '').trim();
            const prefix = `${index + 1}. ${timeText ? `[${timeText}] ` : ''}`;

            if (msg.type === 'transfer') {
                const status = String(msg.status || '').trim() === 'received'
                    ? (isMe ? '对方已收款' : '你已收款')
                    : String(msg.status || '').trim() === 'refunded'
                        ? (isMe ? '已退回给你' : '你已退回')
                    : (isMe ? '待对方收款' : '待你收款');
                lines.push(`${prefix}转账 ${amountText}｜发送方：${sender}｜状态：${status}`);
                return;
            }

            const packetMode = String(msg.packetMode || '').trim();
            const isGroupPacket = isGroupChat && (msg.isGroupPacket === true || packetMode === 'group_lucky' || packetMode === 'group_average');
            const claims = Array.isArray(msg.claims) ? msg.claims : [];
            const packetCount = Math.max(0, Number.parseInt(msg.count || msg.packetCount || 0, 10) || 0);
            const rawStatus = String(msg.status || '').trim();
            const redpacketStatus = rawStatus === 'opened'
                ? '已领完'
                : rawStatus === 'refunded'
                    ? '已退回'
                    : (claims.length > 0 ? '部分领取' : '未领取');

            if (isGroupPacket) {
                const packetType = packetMode === 'group_average' ? '均分红包' : '拼手气红包';
                const claimText = claims.length > 0
                    ? claims.map(claim => `${claim.name || '群成员'} ${claim.amount || '0.00'}元`).join('、')
                    : '暂无';
                lines.push(`${prefix}群红包｜类型：${packetType}｜总金额：${amountText}｜红包个数：${packetCount || '未记录'}｜已领取：${claimText}｜状态：${redpacketStatus}`);
                return;
            }

            const recipientName = String(msg.recipientName || msg.targetName || '').trim();
            if (isGroupChat && recipientName) {
                lines.push(`${prefix}给${recipientName}的红包 ${amountText}｜发送方：${sender}｜状态：${redpacketStatus}`);
                return;
            }

            const singleStatus = rawStatus === 'opened'
                ? (isMe ? '已被领取' : '你已领取')
                : rawStatus === 'refunded'
                    ? (isMe ? '已退回给你' : '你已退回')
                    : (isMe ? '待对方领取' : '待你领取');
            lines.push(`${prefix}红包 ${amountText}｜发送方：${sender}｜状态：${singleStatus}`);
        });

        lines.push('以上资金状态是系统真实记录，必须视为当前有效事实，不得擅自篡改已领取/已收款状态。');
        return lines.join('\n');
    }

    _parseWeiboNewsCard(content) {
        const raw = String(content || '');
        const blockMatch = raw.match(/\[微博新闻\]([\s\S]*?)\[\/微博新闻\]/i);
        if (!blockMatch) return null;

        const body = blockMatch[1] || '';
        const lines = body.split('\n').map(line => line.trim()).filter(Boolean);
        if (lines.length === 0) return null;

        let blogger = '';
        let bloggerType = '';
        let time = '';
        let device = '';
        let text = '';
        let forward = 0;
        let comments = 0;
        let likes = 0;
        const images = [];
        const commentList = [];
        let inCommentSection = false;

        for (const line of lines) {
            if (/^博主[：:]/.test(line)) {
                const rawBlogger = line.replace(/^博主[：:]\s*/, '').trim();
                const bm = rawBlogger.match(/^(.+?)(?:\s*[（(]([^）)]+)[）)])?$/);
                blogger = (bm?.[1] || rawBlogger).trim();
                bloggerType = (bm?.[2] || '').trim();
                if (/标注账号类型|如：|比如/.test(bloggerType)) bloggerType = '';
                continue;
            }
            if (/^时间[：:]/.test(line)) {
                time = line.replace(/^时间[：:]\s*/, '').trim();
                continue;
            }
            if (/^来自[：:]/.test(line)) {
                device = line.replace(/^来自[：:]\s*/, '').trim();
                continue;
            }
            if (/^正文[：:]/.test(line)) {
                text = line.replace(/^正文[：:]\s*/, '').trim();
                continue;
            }
            if (/^配图[：:]/.test(line)) {
                const imageLine = line.replace(/^配图[：:]\s*/, '').trim();
                const imgReg = /\[图片\]\s*[（(]([^）)]+)[）)]/g;
                let m;
                while ((m = imgReg.exec(imageLine)) !== null) {
                    const desc = String(m[1] || '').trim();
                    if (desc) images.push(`[图片]（${desc}）`);
                }
                if (images.length === 0 && imageLine.includes('[图片]')) {
                    images.push('[图片]');
                }
                continue;
            }
            if (/^数据[：:]/.test(line)) {
                const dm = line.match(/转发\s*([0-9]+)\s*\|\s*评论\s*([0-9]+)\s*\|\s*点赞\s*([0-9]+)/);
                if (dm) {
                    forward = parseInt(dm[1], 10) || 0;
                    comments = parseInt(dm[2], 10) || 0;
                    likes = parseInt(dm[3], 10) || 0;
                }
                continue;
            }
            if (/^评论区/.test(line)) {
                inCommentSection = true;
                continue;
            }
            if (inCommentSection) {
                const parsed = this._parseWeiboCommentLine(line);
                if (parsed) commentList.push(parsed);
            }
        }

        if (!blogger && !text) return null;
        if (!comments) comments = commentList.length;

        return {
            type: 'weibo_card',
            content: `[微博分享] ${blogger || '微博'}\n${text || ''}`.trim(),
            weiboData: {
                blogger: blogger || '微博',
                bloggerType: bloggerType || '',
                content: text || '',
                images,
                forward,
                comments,
                likes,
                commentList,
                likeList: [],
                time,
                device
            }
        };
    }

    _extractWeiboNewsTokens(text) {
        const source = String(text || '');
        const tokenMap = new Map();
        let index = 0;

        const replaced = source.replace(/\[微博新闻\][\s\S]*?\[\/微博新闻\]/gi, (blockText) => {
            const parsed = this._parseWeiboNewsCard(blockText);
            if (!parsed) return '';
            const token = `__WEIBO_NEWS_TOKEN_${Date.now()}_${index++}__`;
            tokenMap.set(token, parsed);
            return `\n${token}\n`;
        });

        return { text: replaced, tokenMap };
    }

    _extractLeadingQuote(line = '') {
        let rest = String(line || '').trim();
        if (!rest) return { quote: null, rest: '' };

        let quote = null;
        let guard = 0;
        while (guard < 5) {
            guard += 1;
            const match = rest.match(/^「引用\s+([^:：]+)[:：]\s*([^」]+)」\s*(.*)$/);
            if (!match) break;
            quote = { sender: String(match[1] || '').trim(), content: String(match[2] || '').trim() };
            rest = String(match[3] || '').trim();
        }
        return { quote, rest };
    }

    _isStandaloneWechatTimeLine(line = '') {
        const text = String(line || '').trim();
        if (!text) return false;
        return /^(?:\[\s*)?\d{1,2}\s*[:：]\s*\d{2}(?:\s*[:：]\s*\d{2})?(?:\s*[APap][Mm])?\s*(?:\])?$/.test(text)
            || /^【\s*\d{1,2}\s*[:：]\s*\d{2}(?:\s*[:：]\s*\d{2})?(?:\s*[APap][Mm])?\s*】$/.test(text);
    }

    _parseTimedWechatSenderLine(line = '') {
        const text = String(line || '').trim();
        if (!text) return null;
        // 支持：
        // [15:48] 张三: 内容
        // 【15:48】 张三: 内容
        // [15:48:01] 张三: 内容
        const match = text.match(/^(?:\[\s*([^\]\r\n]+?)\s*\]|【\s*([^】\r\n]+?)\s*】)\s*([^\s:：，。,\.!?！？\[\]【】()（）]{1,20})[：:]\s*(.+)$/);
        if (!match) return null;
        return {
            time: String(match[1] || match[2] || '').trim(),
            sender: String(match[3] || '').trim(),
            content: String(match[4] || '').trim()
        };
    }

    _stripLeadingWechatTimePrefix(line = '') {
        return String(line || '')
            .trim()
            .replace(/^(?:\[\s*\d{1,2}\s*[:：]\s*\d{2}(?:\s*[:：]\s*\d{2})?(?:\s*[APap][Mm])?\s*\]|【\s*\d{1,2}\s*[:：]\s*\d{2}(?:\s*[:：]\s*\d{2})?(?:\s*[APap][Mm])?\s*】)\s*/, '')
            .trim();
    }


    // 🔥 解析AI返回的特殊消息格式（转账/红包/定位/微博新闻/来电）
    parseSpecialMessage(content) {
        if (!content || typeof content !== 'string') return null;
        const trimmedContent = String(content || '').trim();

        const invitedTask = parseWangxiangTaskTags(trimmedContent, {
            idPrefix: 'wechat-invitation',
            source: 'wechat_online',
            maxTasks: 1
        })[0];
        if (invitedTask) {
            return {
                type: 'wangxiang_task_invitation',
                content: `[万象任务邀请] ${invitedTask.title}`,
                wangxiangTaskData: invitedTask,
                taskInvitationStatus: 'pending'
            };
        }

        const wangxiangAssignmentMatch = trimmedContent.match(/^\[确认派发任务[：:]\s*([^\]\r\n]+)\]$/);
        if (wangxiangAssignmentMatch) {
            const taskTitle = String(wangxiangAssignmentMatch[1] || '').trim();
            if (taskTitle) {
                return {
                    type: 'wangxiang_task_confirmation',
                    taskTitle,
                    content: `[确认派发任务：${taskTitle}]`
                };
            }
        }

        const coAdoptResponseMatch = trimmedContent.match(/^\[(同意收养|拒绝收养)\]$/);
        if (coAdoptResponseMatch) {
            const decisionText = coAdoptResponseMatch[1];
            return {
                type: 'catbox_coadopt_response',
                decision: decisionText === '同意收养' ? 'accepted' : 'rejected',
                content: `[${decisionText}]`
            };
        }

        const catboxUseMatch = trimmedContent.match(/^\[使用[：:]\s*([^x×\]\s]+)\s*[x×]\s*(\d+)\]\s*(?:[（(]([\s\S]*?)[）)])?$/);
        if (catboxUseMatch) {
            return {
                type: 'catbox_item_use',
                itemName: String(catboxUseMatch[1] || '').trim(),
                quantity: Math.max(1, Number.parseInt(catboxUseMatch[2], 10) || 1),
                note: String(catboxUseMatch[3] || '').trim(),
                content: trimmedContent
            };
        }

        const paymentActionMatch = trimmedContent.match(/^\[(收款|领取(?:拼手气|均分|平均|群)?红包|退回转账|退回红包)\s*(?:[¥￥]\s*(\d+(?:\.\d+)?))?\](?:\s*[（(]\s*([^）)]*)\s*[）)])?$/);
        if (paymentActionMatch) {
            const marker = String(paymentActionMatch[1] || '').trim();
            const claimMode = marker.includes('拼手气')
                ? 'lucky'
                : (marker.includes('均分') || marker.includes('平均') || marker.includes('群') ? 'average' : 'single');
            return {
                type: 'payment_action',
                action: marker.includes('退回') ? 'refund' : 'accept',
                targetType: marker.includes('红包') ? 'redpacket' : 'transfer',
                claimMode,
                amount: paymentActionMatch[2] ? parseFloat(paymentActionMatch[2]).toFixed(2) : '',
                note: String(paymentActionMatch[3] || '').trim(),
                content: `[${marker}${paymentActionMatch[2] ? `¥${parseFloat(paymentActionMatch[2]).toFixed(2)}` : ''}]`
            };
        }

        // 群聊定向红包：只发给指定群成员。
        const targetedGroupRedPacketMatch = content.match(/\[给\s*([^\[\]：:]+?)的红包\s*[¥￥]\s*(\d+(?:\.\d+)?)\]/);
        if (targetedGroupRedPacketMatch) {
            const recipientName = String(targetedGroupRedPacketMatch[1] || '').trim();
            const amount = parseFloat(targetedGroupRedPacketMatch[2] || 0);
            return {
                type: 'redpacket',
                packetMode: 'single',
                recipientName,
                amount: Number.isFinite(amount) ? amount.toFixed(2) : '0.00',
                wish: '恭喜发财，大吉大利',
                status: 'sent',
                content: `[给${recipientName}的红包 ¥${Number.isFinite(amount) ? amount.toFixed(2) : '0.00'}]`
            };
        }

        const detailedGroupRedPacketMatch = content.match(/\[群红包\s*[｜|]\s*类型[：:]\s*(拼手气红包|均分红包|平均分红包)\s*[｜|]\s*总金额[：:]\s*[¥￥]?\s*(\d+(?:\.\d+)?)\s*[｜|]\s*红包个数[：:]\s*(\d+)\s*\](?:\s*[（(]\s*状态[：:]\s*(未领取|部分领取|已领取|已领完|已退回)[^）)]*[）)])?/);
        if (detailedGroupRedPacketMatch) {
            const packetType = String(detailedGroupRedPacketMatch[1] || '').trim();
            const amount = Number.parseFloat(detailedGroupRedPacketMatch[2] || 0);
            const packetCount = Math.max(0, Number.parseInt(detailedGroupRedPacketMatch[3] || 0, 10) || 0);
            const statusText = String(detailedGroupRedPacketMatch[4] || '').trim();
            const status = statusText === '已退回'
                ? 'refunded'
                : (statusText === '已领取' || statusText === '已领完' ? 'opened' : 'sent');
            return {
                type: 'redpacket',
                isGroupPacket: true,
                packetMode: packetType === '拼手气红包' ? 'group_lucky' : 'group_average',
                amount: Number.isFinite(amount) ? amount.toFixed(2) : '0.00',
                count: packetCount,
                packetCount,
                claims: [],
                packetClaimCount: 0,
                wish: '恭喜发财，大吉大利',
                status,
                content: '[群红包]'
            };
        }

        // 兼容旧的简写群红包；新生成的群红包应携带类型、总金额和红包个数。
        const groupRedPacketMatch = content.match(/\[群红包\]/);
        if (groupRedPacketMatch) {
            return {
                type: 'redpacket',
                isGroupPacket: true,
                packetMode: 'group_lucky',
                amount: '0.00',
                count: 0,
                packetCount: 0,
                claims: [],
                packetClaimCount: 0,
                wish: '恭喜发财，大吉大利',
                status: 'sent',
                content: '[群红包]'
            };
        }

        // 匹配 [微博新闻]...[/微博新闻]
        if (content.includes('[微博新闻]') && content.includes('[/微博新闻]')) {
            const parsedWeibo = this._parseWeiboNewsCard(content);
            if (parsedWeibo) return parsedWeibo;
        }

        // 匹配 [定位](地理位置) / [定位]（地理位置）/ 【定位】(地理位置)
        const locationMatch = content.match(/(?:\[\s*定位\s*\]|【\s*定位\s*】)\s*[（(]\s*([^)）]+?)\s*[)）]/);
        if (locationMatch) {
            const locationText = String(locationMatch[1] || '').trim();
            if (locationText) {
                return {
                    type: 'location',
                    locationText,
                    content: locationText
                };
            }
        }

        // 匹配 [转账](金额：xx元) 或 [转账] ¥xx
        const transferMatch = content.match(/\[转账\]\s*(?:[（(]\s*(?:金额[：:]?\s*)?(\d+(?:\.\d+)?)\s*元?\s*[)）]|[¥￥]\s*(\d+(?:\.\d+)?))/);
        if (transferMatch) {
            const amount = transferMatch[1] || transferMatch[2];
            return {
                type: 'transfer',
                amount: amount,
                desc: '转账给你',
                content: `[转账] ¥${parseFloat(amount).toFixed(2)}`
            };
        }

        // 匹配 [红包](金额：xx元) 或 [红包]
        const redpacketMatch = content.match(/\[红包\]\s*(?:[（(]\s*(?:金额[：:]?\s*)?(\d+(?:\.\d+)?)\s*元?\s*[)）])?/);
        if (redpacketMatch) {
            const amount = redpacketMatch[1] || '0.01';
            return {
                type: 'redpacket',
                amount: parseFloat(amount).toFixed(2),
                wish: '恭喜发财，大吉大利',
                status: 'sent',
                content: `[红包] ¥${parseFloat(amount).toFixed(2)}`
            };
        }

        const callMarker = this._parseIncomingCallMarker(content);
        if (callMarker) {
            const callContent = callMarker.isGroupCall
                ? `[拨打微信群${callMarker.callTypeStr}]`
                : `[拨打微信${callMarker.callTypeStr}]`;
            return {
                type: 'incoming_call',
                callType: callMarker.callType,
                isGroupCall: callMarker.isGroupCall,
                content: callContent
            };
        }

        const honeyMatch = String(content || '').trim().match(/^[［\[]\s*蜜语\s*[］\]]\s*(?:[（(]\s*([^）)]*)\s*[）)])?\s*$/i);
        if (honeyMatch) {
            const status = String(honeyMatch[1] || '等待中...').trim() || '等待中...';
            return {
                type: 'honey_invite',
                honeyInviteStatus: status,
                content: `[蜜语]（${status}）`
            };
        }

        const musicInviteMatch = String(content || '').trim().match(/^(?:[［\[]\s*音乐\s*[］\]]|【\s*音乐\s*】)\s*[（(]\s*([^，,）)]+?)(?:\s*[，,]\s*([^）)]+?))?\s*[）)]\s*$/i);
        if (musicInviteMatch) {
            const songName = String(musicInviteMatch[1] || '').trim();
            const artist = String(musicInviteMatch[2] || '').trim();
            if (songName) {
                return {
                    type: 'music_invite',
                    musicInviteStatus: 'pending',
                    musicInvite: { songName, artist },
                    songName,
                    artist,
                    content: artist ? `[音乐]（${songName}，${artist}）` : `[音乐]（${songName}）`
                };
            }
        }

        /* [v4.29.0 · R4-X7] 群投票两条标签（AI 侧唯一入口）。
         *   · `[群投票：问题｜选项1 / 选项2]` → 一张投票卡（选项按原序，**不排序**）；
         *   · `[投票：支持 选项]` / `[投票：反对 选项]` / `[投票：弃权]` → 一条表态。
         *   解析只**读**：把标签里的东西搬成形状，谁算在场由内核判。 */
        const groupVoteMatch = String(content || '').trim().match(/^\[群投票[：:]\s*([^｜|\]]+?)\s*[｜|]\s*([^\]]+?)\s*\]$/);
        if (groupVoteMatch) {
            const question = String(groupVoteMatch[1] || '').trim();
            const options = String(groupVoteMatch[2] || '').split(/[\/、,，]/)
                .map((s) => String(s || '').trim()).filter(Boolean)
                .map((label) => ({ id: label, label: label, kind: 'other' }));
            if (question && options.length) {
                return {
                    type: 'group_vote',
                    groupVote: { question: question, round: 1, options: options },
                    content: `[群投票：${question}｜${options.map((o) => o.label).join(' / ')}]`
                };
            }
        }
        const voteStatementMatch = String(content || '').trim().match(/^\[投票[：:]\s*(支持|反对|弃权)\s*([^\]]*)\]$/);
        if (voteStatementMatch) {
            const choiceText = String(voteStatementMatch[1] || '').trim();
            const optionLabel = String(voteStatementMatch[2] || '').trim();
            /* 中文标签到表态 id 的映射只许内核一份（视图不写第二份表）。 */
            const choice = this.app.voteChoiceIdByLabel
                ? this.app.voteChoiceIdByLabel(choiceText) : '';
            return {
                type: 'group_vote_statement',
                groupVote: { memberName: '', optionId: optionLabel, optionLabel: optionLabel, choice: choice },
                content: `[投票：${choiceText}${optionLabel ? ' ' + optionLabel : ''}]`
            };
        }

        /* [v4.124.0 · R14-X2] 多人邀约两条标签（AI 侧唯一入口）。
         *   · `[邀约：周五 KTV｜甲、乙、丙｜周五晚 8 点 / 周六下午]`
         *     → 一张邀约卡（邀请对象按原序、候选时段按原序，**不排序**）；
         *   · `[答复：甲 来]` / `[答复：乙 不去]` / `[答复：丙 还没定]` → 一条逐人答复。
         *   解析只**读**：把标签里的东西搬成形状，谁算到场由内核判。 */
        const gatherCardMatch = String(content || '').trim()
            .match(/^\[邀约[：:]\s*([^｜|\]]+?)(?:\s*[｜|]\s*([^｜|\]]*))?(?:\s*[｜|]\s*([^\]]*))?\]$/);
        if (gatherCardMatch) {
            const title = String(gatherCardMatch[1] || '').trim();
            const whoRaw = String(gatherCardMatch[2] || '').trim();
            const whenRaw = String(gatherCardMatch[3] || '').trim();
            const invitees = whoRaw
                ? whoRaw.split(/[、,，\/]/).map((s) => String(s || '').trim()).filter(Boolean)
                    .map((name) => ({ id: name, name: name }))
                : [];
            const candidates = whenRaw
                ? whenRaw.split(/[、,，\/]/).map((s) => String(s || '').trim()).filter(Boolean)
                    .map((label) => ({ label: label }))
                : [];
            if (title) {
                return {
                    type: 'gathering_card',
                    gatheringCard: { title: title, invitees: invitees, candidates: candidates },
                    content: `[邀约：${title}${invitees.length ? '｜' + invitees.map((x) => x.name).join('、') : ''}${candidates.length ? '｜' + candidates.map((x) => x.label).join(' / ') : ''}]`
                };
            }
        }
        const gatherReplyMatch = String(content || '').trim()
            .match(/^\[答复[：:]\s*([^\s\]：:]+)\s*[：:]?\s*([^\]]*)\]$/);
        if (gatherReplyMatch) {
            const who = String(gatherReplyMatch[1] || '').trim();
            const word = String(gatherReplyMatch[2] || '').trim();
            /* 中文答复词到内核答复 id 的映射只许接线件一份（视图不写第二份表）。 */
            const reply = this.app.gatheringReplyIdOfWord
                ? this.app.gatheringReplyIdOfWord(word) : '';
            /* 认不出的答复词**不造一条假答复**：返回 null（走原样消息路径），
             *   否则会在名单里留下一个「他说了句听不懂的话却算作答过了」。 */
            if (who && reply) {
                return {
                    type: 'gathering_reply',
                    gatheringReply: { memberId: who, name: who, reply: reply, word: word },
                    content: `[答复：${who} ${word}]`
                };
            }
        }
        const stickerMatch = String(content || '').trim().match(/^\[表情包\]\s*[（(]\s*([^)）]+?)\s*[)）]\s*$/);
        if (stickerMatch) {
            const keyword = String(stickerMatch[1] || '').trim();
            const stickerUrl = this.normalizeStickerDirectImageUrl(keyword);
            return {
                type: 'sticker',
                keyword,
                stickerUrl,
                content: `[表情包]（${keyword || '表情包'}）`
            };
        }
        const namedSticker = this.parseDirectNamedStickerToken(content);
        if (namedSticker) {
            return {
                type: 'sticker',
                keyword: namedSticker.label,
                stickerUrl: namedSticker.url,
                content: `[${namedSticker.label}]（${namedSticker.url}）`
            };
        }

        const imageMatch = String(content || '').trim().match(/^(?:(.{1,40})[：:]\s*)?\[(用户照片|个人图片|图片|视频)\]\s*([\s\S]+?)\s*$/);
        if (imageMatch) {
            const parsedImagePrompt = this._parseImagePromptText(imageMatch[3]);
            const parsed = {
                type: 'image_prompt',
                mediaType: imageMatch[2],
                usePersonalReference: imageMatch[2] === '个人图片',
                useUserReference: imageMatch[2] === '用户照片',
                imageDescription: parsedImagePrompt.description,
                imagePrompt: parsedImagePrompt.prompt,
                content: parsedImagePrompt.prompt
            };
            const inlineSender = String(imageMatch[1] || '').trim();
            if (inlineSender) parsed.sender = inlineSender;
            return parsed;
        }

        return null;
    }

    /**
     * 🔥 混合消息拆分器：
     * 支持 "普通文本 + [转账]/[红包]/[定位]标签 + 普通文本" 的行内拆分，
     * 将标签转换为独立特殊消息，同时保留其余文字内容。
     */
    splitMixedSpecialMessage(message) {
        if (!message || message.specialMessage) return [message];

        const rawContent = String(message.content || '');
        if (!rawContent.trim()) return [message];

        const wholeSpecial = this.parseSpecialMessage(rawContent);
        if (wholeSpecial) {
            return [{
                ...message,
                from: wholeSpecial.sender || message.from,
                sender: wholeSpecial.sender || message.sender,
                content: wholeSpecial.content || rawContent,
                specialMessage: wholeSpecial
            }];
        }

        const inlineSpecialRegex = /\[确认派发任务[：:]\s*[^\]\r\n]+\]|\[(?:同意收养|拒绝收养)\]|\[使用[：:]\s*[^x×\]\s]+\s*[x×]\s*\d+\]\s*(?:[（(][\s\S]*?[）)])?|\[(?:收款|领取(?:拼手气|均分|平均|群)?红包|退回转账|退回红包)\s*(?:[¥￥]\s*\d+(?:\.\d+)?)?\](?:\s*[（(]\s*[^）)]*\s*[）)])?|\[转账\]\s*(?:[（(]\s*(?:金额[：:]?\s*)?\d+(?:\.\d+)?\s*元?\s*[)）]|[¥￥]\s*\d+(?:\.\d+)?)|\[给[^\[\]\r\n]+?的红包\s*[¥￥]\s*\d+(?:\.\d+)?\]|\[群红包\s*[｜|]\s*类型[：:]\s*(?:拼手气红包|均分红包|平均分红包)\s*[｜|]\s*总金额[：:]\s*[¥￥]?\s*\d+(?:\.\d+)?\s*[｜|]\s*红包个数[：:]\s*\d+\s*\](?:\s*[（(]\s*状态[：:]\s*(?:未领取|部分领取|已领取|已领完|已退回)[^）)]*[）)])?|\[群红包\]|\[红包\]\s*(?:[（(]\s*(?:金额[：:]?\s*)?\d+(?:\.\d+)?\s*元?\s*[)）])?|(?:\[\s*定位\s*\]|【\s*定位\s*】)\s*[（(]\s*[^)）]+?\s*[)）]|(?:\[\s*蜜语\s*\]|【\s*蜜语\s*】)\s*(?:[（(]\s*[^）)]*\s*[）)])?|\[\s*群投票[：:][^\]]+\]|\[\s*投票[：:]\s*(?:支持|反对|弃权)[^\]]*\]|(?:\[\s*音乐\s*\]|【\s*音乐\s*】)\s*[（(]\s*[^，,）)]+?(?:\s*[，,]\s*[^）)]+?)?\s*[）)]|(?:\[\s*(?:拨打|发起)\s*(?:微信)?(?:群)?(?:语音|视频)(?:通话)?\s*\]|【\s*(?:拨打|发起)\s*(?:微信)?(?:群)?(?:语音|视频)(?:通话)?\s*】)/g;
        const inlineMatches = [];
        this._collectInlineImagePromptMatches(rawContent).forEach(item => inlineMatches.push(item));
        let regexMatch;
        while ((regexMatch = inlineSpecialRegex.exec(rawContent)) !== null) {
            inlineMatches.push({
                index: regexMatch.index,
                raw: regexMatch[0]
            });
        }
        inlineMatches.sort((a, b) => a.index - b.index || b.raw.length - a.raw.length);
        let hasMatch = false;
        let lastIndex = 0;
        let usedQuote = false;
        const result = [];

        for (const match of inlineMatches) {
            if (match.index < lastIndex) continue;
            hasMatch = true;

            const beforeText = rawContent.slice(lastIndex, match.index).trim();
            if (beforeText) {
                result.push({
                    ...message,
                    content: beforeText,
                    quote: usedQuote ? null : message.quote
                });
                usedQuote = true;
            }

            const specialRaw = match.raw.trim();
            const special = this.parseSpecialMessage(specialRaw);
            if (special) {
                result.push({
                    ...message,
                    from: special.sender || message.from,
                    sender: special.sender || message.sender,
                    content: special.content || specialRaw,
                    specialMessage: special,
                    quote: null
                });
                usedQuote = true;
            }

            lastIndex = match.index + match.raw.length;
        }

        if (!hasMatch) return [message];

        const afterText = rawContent.slice(lastIndex).trim();
        if (afterText) {
            result.push({
                ...message,
                content: afterText,
                quote: usedQuote ? null : message.quote
            });
        }

        return result.filter(m => (m.specialMessage || String(m.content || '').trim()));
    }

    _collectInlineImagePromptMatches(rawContent = '') {
        const content = String(rawContent || '');
        const tagRegex = /\[(用户照片|个人图片|图片|视频)\]/g;
        const matches = [];
        let tagMatch;
        while ((tagMatch = tagRegex.exec(content)) !== null) {
            let cursor = tagRegex.lastIndex;
            while (cursor < content.length && /\s/.test(content[cursor])) cursor += 1;

            const firstGroup = this._readBracketGroupAt(content, cursor);
            if (!firstGroup) continue;
            cursor = firstGroup.endIndex;
            while (cursor < content.length && /\s/.test(content[cursor])) cursor += 1;

            const secondGroup = this._readBracketGroupAt(content, cursor);
            if (secondGroup) cursor = secondGroup.endIndex;

            matches.push({
                index: tagMatch.index,
                raw: content.slice(tagMatch.index, cursor)
            });
            tagRegex.lastIndex = cursor;
        }
        return matches;
    }

    _calculateGroupRedPacketClaimAmount(target = {}, previousClaims = [], requestedAmount = '') {
        const totalAmount = Number.parseFloat(target.amount || 0);
        const packetCount = Math.max(0, Number.parseInt(target.count || target.packetCount || 0, 10) || 0);
        if (!Number.isFinite(totalAmount) || totalAmount <= 0 || packetCount <= 0 || previousClaims.length >= packetCount) return 0;

        const totalCents = Math.max(0, Math.round(totalAmount * 100));
        const claimedCents = previousClaims.reduce((sum, claim) => {
            const amount = Number.parseFloat(claim?.amount || 0);
            return sum + (Number.isFinite(amount) && amount > 0 ? Math.round(amount * 100) : 0);
        }, 0);
        const remainingCents = Math.max(0, totalCents - claimedCents);
        const remainingPacketCount = packetCount - previousClaims.length;
        if (remainingCents <= 0 || remainingPacketCount <= 0) return 0;
        if (remainingPacketCount === 1) return remainingCents / 100;

        const minimumReservedCents = remainingPacketCount - 1;
        const maximumClaimCents = remainingCents - minimumReservedCents;
        if (maximumClaimCents < 1) return 0;

        const packetMode = String(target.packetMode || '').trim();
        if (packetMode === 'group_average') {
            const baseCents = Math.floor(totalCents / packetCount);
            const extraCentSlots = totalCents % packetCount;
            const currentClaimIndex = previousClaims.length;
            const averageClaimCents = baseCents + (currentClaimIndex < extraCentSlots ? 1 : 0);
            return Math.max(1, Math.min(averageClaimCents, maximumClaimCents)) / 100;
        }

        const requestedCents = Math.round(Number.parseFloat(requestedAmount || 0) * 100);
        const claimCents = Number.isFinite(requestedCents) && requestedCents > 0
            ? Math.min(requestedCents, maximumClaimCents)
            : Math.floor(Math.random() * maximumClaimCents) + 1;
        return Math.max(1, claimCents) / 100;
    }

    _applyWechatPaymentAction(chatId, action = {}, actorName = '', timelineSource = {}) {
        const safeChatId = String(chatId || '').trim();
        if (!safeChatId || !action || action.type !== 'payment_action') return null;

        const messages = this.app.wechatData.getMessages(safeChatId) || [];
        const chat = this.app.wechatData.getChat?.(safeChatId);
        const isGroupChat = chat?.type === 'group';
        const targetType = action.targetType === 'redpacket' ? 'redpacket' : 'transfer';
        const actor = String(actorName || '').trim();
        const normalizeName = (value) => this._normalizeLookupName(value);
        const userName = String(this.app.wechatData.getUserInfo()?.name || '').trim();
        let target = null;
        for (let i = messages.length - 1; i >= 0; i--) {
            const msg = messages[i];
            if (!msg || msg.type !== targetType) continue;

            const packetMode = String(msg.packetMode || '').trim();
            const isGroupPacket = targetType === 'redpacket'
                && (msg.isGroupPacket === true || packetMode === 'group_lucky' || packetMode === 'group_average');
            const isUserSent = msg.from === 'me' || normalizeName(msg.from) === normalizeName(userName);
            const senderName = String(msg.from === 'me' ? userName : (msg.from || '')).trim();
            const canClaimMemberGroupPacket = action.action !== 'refund'
                && isGroupChat
                && isGroupPacket
                && normalizeName(senderName) !== normalizeName(actor);
            if (!isUserSent && !canClaimMemberGroupPacket) continue;

            const claims = Array.isArray(msg.claims) ? msg.claims : [];
            const packetCount = Math.max(0, Number.parseInt(msg.count || msg.packetCount || 0, 10) || 0);
            const rawStatus = String(msg.status || '').trim();
            const isPending = targetType === 'redpacket'
                ? isGroupPacket
                    ? rawStatus !== 'refunded' && rawStatus !== 'opened' && packetCount > 0 && claims.length < packetCount
                    : (rawStatus === '' || rawStatus === 'sent')
                : rawStatus !== 'received' && rawStatus !== 'refunded';
            if (!isPending) continue;

            const recipientName = String(msg.recipientName || msg.targetName || '').trim();
            if (targetType === 'redpacket' && packetMode === 'single' && recipientName
                && normalizeName(recipientName) !== normalizeName(actor)) {
                continue;
            }
            target = msg;
            break;
        }

        if (!target?.id) return null;

        const isRefund = action.action === 'refund';
        const targetPacketMode = String(target.packetMode || '').trim();
        const isGroupPacket = targetType === 'redpacket'
            && (target.isGroupPacket === true || targetPacketMode === 'group_lucky' || targetPacketMode === 'group_average');
        const targetAmount = Number.parseFloat(target.amount || 0);

        if (isGroupPacket && !isRefund) {
            const previousClaims = Array.isArray(target.claims) ? target.claims : [];
            const actorKey = normalizeName(actor);
            if (!actorKey || previousClaims.some(claim => normalizeName(claim?.name) === actorKey)) return null;

            const packetCount = Math.max(0, Number.parseInt(target.count || target.packetCount || 0, 10) || 0);
            const claimAmount = this._calculateGroupRedPacketClaimAmount(target, previousClaims, action.amount);
            if (!Number.isFinite(claimAmount) || claimAmount <= 0) return null;

            const claims = [...previousClaims, {
                name: actor,
                amount: claimAmount.toFixed(2),
                mode: targetPacketMode === 'group_lucky' ? 'lucky' : 'average',
                timestamp: storyNowWallFallback(window).ms
            }];
            const claimedAmount = claims.reduce((sum, claim) => sum + Math.round((Number.parseFloat(claim?.amount || 0) || 0) * 100), 0) / 100;
            const isFullyClaimed = (packetCount > 0 && claims.length >= packetCount)
                || (Number.isFinite(targetAmount) && claimedAmount >= targetAmount);
            return this.app.wechatData.updateMessageById(safeChatId, target.id, {
                status: isFullyClaimed ? 'opened' : 'sent',
                claims,
                packetClaimCount: claims.length,
                claimedAmount: claimedAmount.toFixed(2),
                remainingAmount: Number.isFinite(targetAmount) ? Math.max(0, targetAmount - claimedAmount).toFixed(2) : '0.00',
                lastClaimedBy: actor,
                lastClaimedAmount: claimAmount.toFixed(2),
                paymentHandledBy: actor,
                paymentHandledAt: Date.now()
            });
        }

        const nextStatus = isRefund ? 'refunded' : (targetType === 'redpacket' ? 'opened' : 'received');
        const updated = this.app.wechatData.updateMessageById(safeChatId, target.id, {
            status: nextStatus,
            paymentHandledBy: actor,
            paymentHandledAt: Date.now()
        });

        if (isRefund && Number.isFinite(targetAmount) && targetAmount > 0) {
            const previousClaims = Array.isArray(target.claims) ? target.claims : [];
            const claimedAmount = previousClaims.reduce((sum, claim) => sum + (Number.parseFloat(claim?.amount || 0) || 0), 0);
            const refundAmount = isGroupPacket ? Math.max(0, targetAmount - claimedAmount) : targetAmount;
            if (refundAmount > 0) {
                const paymentLabel = targetType === 'redpacket' ? '红包' : '转账';
                this.app.wechatData.updateWalletBalance(refundAmount, null, {
                    type: targetType,
                    title: `${paymentLabel}退款-${actor || this.app.currentChat?.name || '微信好友'}`,
                    detail: `原${paymentLabel}已退回零钱`,
                    source: 'wechat',
                    chatId: safeChatId,
                    counterparty: actor,
                    messageId: String(target.id || ''),
                    referenceId: `wechat:${targetType}:refund:${target.id}`,
                    date: timelineSource?.date,
                    time: timelineSource?.time,
                    weekday: timelineSource?.weekday,
                    timestamp: timelineSource?.timestamp,
                    realTimestamp: timelineSource?.realTimestamp,
                    fromMainChatTag: timelineSource?.fromMainChatTag === true,
                    tavernMessageIndex: timelineSource?.tavernMessageIndex,
                    batchId: timelineSource?.batchId
                });
            }
        }

        if (updated) {
            const recipientName = String(target.recipientName || target.targetName || '').trim();
            const statusText = isRefund
                ? '已退回'
                : (targetType === 'redpacket'
                    ? (isGroupChat && recipientName ? `${actor || recipientName}领取了给${recipientName}的红包` : (isGroupChat ? `${actor || '群成员'}领取了红包` : '对方已领取'))
                    : '对方已收款');
            this.app.wechatData.addMessage(safeChatId, {
                from: 'system',
                type: 'system',
                content: statusText,
                paymentTargetId: target.id,
                paymentTargetType: targetType,
                paymentAction: isRefund ? 'refund' : 'accept'
            });
        }

        return updated;
    }
    _getCatboxData() {
        if (window.VirtualPhone?.gamesApp?.catboxData) return window.VirtualPhone.gamesApp.catboxData;
        if (!this._catboxData) {
            this._catboxData = new CatboxData(this.app?.storage || window.VirtualPhone?.storage);
        }
        return this._catboxData;
    }

    _handleCatboxCoAdoptResponse(chatId, special = {}, senderName = '') {
        const catboxData = this._getCatboxData();
        const chat = this.app.wechatData.getChat?.(chatId);
        const name = String(senderName || chat?.name || '').trim();
        const status = special.decision === 'accepted' ? 'accepted' : 'rejected';
        if (special.decision === 'accepted') {
            catboxData.acceptCoAdopt?.(chatId, name);
        } else {
            catboxData.rejectCoAdopt?.(chatId, name);
        }
        const state = catboxData.getState?.() || {};
        const invite = state.coAdoptInvite || {};
        const messageId = String(invite.messageId || '').trim();
        if (messageId) {
            this.app.wechatData.updateMessageById?.(chatId, messageId, {
                catboxInviteStatus: status,
                catboxInviteResolvedBy: name,
                catboxInviteResolvedAt: Date.now()
            });
        }
        window.VirtualPhone?.gamesApp?.catboxView?.render?.();
        return { content: status === 'accepted' ? `${name || '好友'}同意共同收养` : `${name || '好友'}拒绝共同收养` };
    }

    _buildCatboxCareCardMessage(chatId, special = {}, senderName = '', senderAvatar = '', time = '', replyBatchId = '') {
        const result = this._getCatboxData().applyFriendItemUse?.({
            chatId,
            senderName,
            itemName: special.itemName,
            quantity: special.quantity,
            note: special.note
        });
        window.VirtualPhone?.gamesApp?.catboxView?.render?.();
        if (!result?.success) {
            return {
                from: senderName,
                type: 'text',
                content: result?.content || '猫盒照顾失败',
                time,
                avatar: senderAvatar,
                replyBatchId
            };
        }
        return {
            from: senderName,
            type: 'catbox_care_card',
            content: result.content,
            catboxPetName: result.petName,
            catboxItemName: result.itemName,
            catboxQuantity: result.quantity,
            catboxNote: result.note,
            time,
            avatar: senderAvatar,
            replyBatchId
        };
    }

    _collectIncomingCallFollowUps(messages = [], callIndex = 0) {
        const queuedLines = [];
        let consumedCount = 0;
        const caller = String(messages?.[callIndex]?.sender || '').trim();

        for (let i = callIndex + 1; i < messages.length; i++) {
            const nextMsg = messages[i];
            if (!nextMsg) break;

            const nextSender = String(nextMsg.sender || '').trim();
            if (caller && nextSender && nextSender !== caller) break;

            const nextContent = this._stripCallSpeechPrefix(nextMsg.content || '');
            const nextSpecial = nextMsg.specialMessage || this.parseSpecialMessage(nextContent);
            if (nextSpecial) break;

            consumedCount++;
            if (!nextContent) continue;
            queuedLines.push(nextContent);
        }

        return { queuedLines, consumedCount };
    }

    // 🔥 绑定红包/转账气泡的点击事件
    bindSpecialMessageEvents() {
        const currentView = this.getCurrentWechatView();
        currentView.querySelectorAll('.message-redpacket').forEach(rp => {
            rp.addEventListener('click', (e) => {
                if (this._isMessageSelectionActiveForCurrentChat()) return;
                const messageId = e.currentTarget.dataset.msgId;
                if (messageId) this.openRedPacket(messageId);
            });
        });
        currentView.querySelectorAll('.message-transfer').forEach(tf => {
            tf.addEventListener('click', (e) => {
                if (this._isMessageSelectionActiveForCurrentChat()) return;
                const messageId = e.currentTarget.dataset.msgId;
                if (messageId) this.openTransferDetail(messageId);
            });
        });
        currentView.querySelectorAll('.message-weibo-card').forEach(card => {
            card.addEventListener('click', (e) => {
                if (this._isMessageSelectionActiveForCurrentChat()) return;
                if (Date.now() < (this._suppressWeiboCardClickUntil || 0)) {
                    e.preventDefault();
                    e.stopPropagation();
                    return;
                }
                const messageId = e.currentTarget.dataset.msgId;
                if (messageId) this.openWeiboCard(messageId);
            });
        });
        currentView.querySelectorAll('.message-wangxiang-task-card').forEach(card => {
            card.addEventListener('click', (e) => {
                if (this._isMessageSelectionActiveForCurrentChat()) return;
                if (Date.now() < (this._suppressWangxiangCardClickUntil || 0)) {
                    e.preventDefault();
                    e.stopPropagation();
                    return;
                }
                const messageId = e.currentTarget.dataset.msgId;
                if (messageId) this.openWangxiangTaskCard(messageId);
            });
        });
        currentView.querySelectorAll('.message-poker-card').forEach(card => {
            card.addEventListener('click', (e) => {
                if (this._isMessageSelectionActiveForCurrentChat()) return;
                if (Date.now() < (this._suppressPokerCardClickUntil || 0)) {
                    e.preventDefault();
                    e.stopPropagation();
                    return;
                }
                const messageId = e.currentTarget.dataset.msgId;
                if (messageId) this.openPokerCard(messageId);
            });
        });
        currentView.querySelectorAll('.message-werewolf-card').forEach(card => {
            card.addEventListener('click', (e) => {
                if (this._isMessageSelectionActiveForCurrentChat()) return;
                if (Date.now() < (this._suppressWerewolfCardClickUntil || 0)) {
                    e.preventDefault();
                    e.stopPropagation();
                    return;
                }
                const messageId = e.currentTarget.dataset.msgId;
                if (messageId) this.openWerewolfCard(messageId);
            });
        });
        currentView.querySelectorAll('.message-undercover-card').forEach(card => {
            card.addEventListener('click', (e) => {
                if (this._isMessageSelectionActiveForCurrentChat()) return;
                if (Date.now() < (this._suppressUndercoverCardClickUntil || 0)) {
                    e.preventDefault();
                    e.stopPropagation();
                    return;
                }
                const messageId = e.currentTarget.dataset.msgId;
                if (messageId) this.openUndercoverCard(messageId);
            });
        });
        currentView.querySelectorAll('.message-music-listen-cancel').forEach(btn => {
            btn.addEventListener('click', (e) => {
                if (this._isMessageSelectionActiveForCurrentChat()) return;
                e.preventDefault();
                e.stopPropagation();
                const chatId = btn.dataset.chatId || this.app.currentChat?.id || '';
                this.app.endMusicListening?.(chatId, { reason: 'manual' });
            });
        });
        currentView.querySelectorAll('[data-action="accept-music-invite"], [data-action="reject-music-invite"]').forEach(btn => {
            btn.addEventListener('click', async (e) => {
                if (this._isMessageSelectionActiveForCurrentChat()) return;
                e.preventDefault();
                e.stopPropagation();
                const messageId = btn.dataset.messageId || '';
                if (!messageId) return;
                if (btn.dataset.action === 'accept-music-invite') {
                    await this.acceptMusicInvite(messageId);
                } else {
                    this.rejectMusicInvite(messageId);
                }
            });
        });
        /* [v4.29.0 · R4-X7] 群投票：点选 / 清位 / 确认转交。
         *   ★ 点选与清位只改内存选位（**不落盘**）；确认只把结果转交约定 owner，
         *     本卡零写盘 —— 活动行由 wechat 自己的消息域落一条（幂等键在内核里）。 */
        currentView.querySelectorAll('[data-action="pick-vote-option"]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                if (this._isMessageSelectionActiveForCurrentChat()) return;
                e.preventDefault();
                e.stopPropagation();
                const oid = btn.dataset.optionId || '';
                const now = String(this.app.votePicked ? this.app.votePicked() : '');
                /* 再点已选中的那一个 = 取消（同一按钮两态，界面不写第二份判定）。 */
                this.app.setVotePicked?.(now && now === oid ? '' : oid);
                this.app.render();
            });
        });
        currentView.querySelectorAll('[data-action="clear-vote-option"]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                if (this._isMessageSelectionActiveForCurrentChat()) return;
                e.preventDefault();
                e.stopPropagation();
                this.app.setVotePicked?.('');
                this.app.render();
            });
        });
        currentView.querySelectorAll('[data-action="confirm-group-vote"]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                if (this._isMessageSelectionActiveForCurrentChat()) return;
                e.preventDefault();
                e.stopPropagation();
                /* ★ [v4.31.0 · R5-O3] 把这张卡的**票号**原样带下去（渲染时由接线件写在
                 *   data-poll-id 上）：同群两张票各确认各的。取不到 ⇒ 空串（旧卡零改动）。 */
                this.confirmGroupVote(btn.dataset.pollId || '');
            });
        });
        /* [v4.124.0 · R14-X2] 邀约卡的五个入口。
         *   ★ 全部只调 App 出口，**视图不碰存储、不判阶段**：
         *     「能不能定」「点了算不算」都在内核，这里只把用户点的那一下转过去。 */
        const gatherIdOf = (el) => {
            const card = el?.closest?.('.message-gather');
            return String(card?.dataset?.gatherId || '');
        };
        currentView.querySelectorAll('[data-action="gather-pick-slot"]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                if (this._isMessageSelectionActiveForCurrentChat()) return;
                e.preventDefault();
                e.stopPropagation();
                /* 再点一次同一个 = 取消点选（**不回落成别的那个**）。 */
                const sid = String(btn.dataset.slotId || '');
                const cur = this.app.gatherPickedSlot ? this.app.gatherPickedSlot() : '';
                this.app.gatherSetPickedSlot?.(cur === sid ? '' : sid);
                this.app.render();
            });
        });
        currentView.querySelectorAll('[data-action="gather-mark-yes"], [data-action="gather-mark-no"]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                if (this._isMessageSelectionActiveForCurrentChat()) return;
                e.preventDefault();
                e.stopPropagation();
                const mid = String(btn.dataset.memberId || '');
                /* ★ 「来 / 不来」两个词在这里转成内核答复 id：
                 *   词表唯一映射在接线件，视图不写第二份。 */
                const word = btn.dataset.action === 'gather-mark-yes' ? '来' : '不去';
                const reply = this.app.gatheringReplyIdOfWord ? this.app.gatheringReplyIdOfWord(word) : '';
                if (!reply) return;
                this.app.gatherMarkReply?.(gatherIdOf(btn), mid, reply);
                this.app.render();
            });
        });
        currentView.querySelectorAll('[data-action="gather-reschedule"]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                if (this._isMessageSelectionActiveForCurrentChat()) return;
                e.preventDefault();
                e.stopPropagation();
                /* 改期：旧答复一律转「要复核」（内核判定），已定时段作废。 */
                this.app.gatherChangeDate?.(gatherIdOf(btn), { reason: '用户改期' });
                this.app.render();
            });
        });
        currentView.querySelectorAll('[data-action="gather-cancel"]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                if (this._isMessageSelectionActiveForCurrentChat()) return;
                e.preventDefault();
                e.stopPropagation();
                /* 取消：**只改这场台账的阶段，绝不删聊天**。 */
                this.app.gatherCancel?.(gatherIdOf(btn), '用户取消');
                this.app.render();
            });
        });
        currentView.querySelectorAll('[data-action="gather-confirm-slot"]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                if (this._isMessageSelectionActiveForCurrentChat()) return;
                e.preventDefault();
                e.stopPropagation();
                /* ★ 定时段要把**用户点选的那个**原样带下去：没点选 ⇒ 空串，
                 *   内核如实拒 slot-absent（**不替用户挑第一个**）。 */
                const sid = this.app.gatherPickedSlot ? this.app.gatherPickedSlot() : '';
                if (!sid) return;
                /* ★ 念**回执**，不念假设：宿主收下了说收下了、重复转交说重复、
                 *   拒收说为什么、没有接收者就如实说没有（与 R5-O2 同规格）。 */
                const res = this.app.gatherConfirmSlot?.(gatherIdOf(btn), sid);
                try {
                    const receipt = res && res.receipt ? res.receipt : null;
                    if (res && res.ok === false) {
                        this.app.phoneShell?.showNotification('邀约', '这一场还定不下来：' + String(res.why || ''), '⚠️');
                    } else if (!receipt) {
                        this.app.phoneShell?.showNotification('邀约', '**没有接收者**：日历没接这一份（本卡零写盘，不代建日程）。', '⚠️');
                    } else if (receipt.ok) {
                        this.app.phoneShell?.showNotification('邀约', String(receipt.line || '已转交日历') + '（本卡零写盘，重复确认不会重复建）。', '✅');
                    } else {
                        this.app.phoneShell?.showNotification('邀约', String(receipt.line || '这一份转交不过去。'), '⚠️');
                    }
                } catch (_e) { /* 提示失败不影响已落的台账 */ }
                this.app.render();
            });
        });
        currentView.querySelectorAll('.message-image-prompt-cancel').forEach(btn => {
            btn.addEventListener('click', (e) => {
                if (this._isMessageSelectionActiveForCurrentChat()) return;
                e.preventDefault();
                e.stopPropagation();
                const messageId = e.currentTarget.dataset.messageId;
                if (messageId) this.cancelImageGeneration(messageId);
            });
        });
        currentView.querySelectorAll('.message-image-prompt-generate').forEach(card => {
            card.addEventListener('click', async (e) => {
                if (this._isMessageSelectionActiveForCurrentChat()) return;
                e.preventDefault();
                e.stopPropagation();
                const messageId = e.currentTarget.dataset.messageId;
                if (messageId) {
                    await this.generateImagePromptMessage(messageId);
                }
            });
        });
        currentView.querySelectorAll('.message-image-prompt-regenerate').forEach(btn => {
            btn.addEventListener('click', async (e) => {
                if (this._isMessageSelectionActiveForCurrentChat()) return;
                e.preventDefault();
                e.stopPropagation();
                const messageId = e.currentTarget.dataset.messageId;
                if (messageId) {
                    await this.generateImagePromptMessage(messageId);
                }
            });
        });
        currentView.querySelectorAll('.message-image-prompt-front-panel img').forEach(img => {
            img.addEventListener('click', (e) => {
                if (this._isMessageSelectionActiveForCurrentChat()) return;
                e.preventDefault();
                e.stopPropagation();
                this._openPhoneImageViewer(e.currentTarget.getAttribute('src'), e.currentTarget.getAttribute('alt') || '');
            });
        });
        currentView.querySelectorAll('.message-image').forEach(img => {
            img.addEventListener('click', (e) => {
                if (this._isMessageSelectionActiveForCurrentChat()) return;
                e.preventDefault();
                e.stopPropagation();
                this._openPhoneImageViewer(e.currentTarget.getAttribute('src'), e.currentTarget.getAttribute('alt') || '');
            });
        });
        currentView.querySelectorAll('.message-image-prompt-show-back').forEach(btn => {
            btn.addEventListener('click', (e) => {
                if (this._isMessageSelectionActiveForCurrentChat()) return;
                e.preventDefault();
                e.stopPropagation();
                this._toggleImagePromptCard(e.currentTarget.closest('.message-image-prompt-box'), true);
            });
        });
        currentView.querySelectorAll('.message-image-prompt-edit').forEach(btn => {
            btn.addEventListener('click', (e) => {
                if (this._isMessageSelectionActiveForCurrentChat()) return;
                e.preventDefault();
                e.stopPropagation();
                const messageId = e.currentTarget.dataset.messageId;
                if (messageId) this.openImagePromptEditor(messageId);
            });
        });
        currentView.querySelectorAll('.message-image-prompt-restore').forEach(btn => {
            btn.addEventListener('click', (e) => {
                if (this._isMessageSelectionActiveForCurrentChat()) return;
                e.preventDefault();
                e.stopPropagation();
                this._toggleImagePromptCard(e.currentTarget.closest('.message-image-prompt-box'), false);
            });
        });

        this.scheduleInlineStickerHydration();
    }

    bindInnerThoughtEvents() {
        const currentView = this.getCurrentWechatView();
        const root = currentView?.querySelector('#chat-messages') || currentView;
        if (!root) return;

        root.querySelectorAll('.wechat-inner-os-fold').forEach(btn => {
            if (btn.dataset.innerOsBound === '1') return;
            btn.dataset.innerOsBound = '1';
            btn.addEventListener('click', (e) => {
                if (this._isMessageSelectionActiveForCurrentChat()) return;
                e.preventDefault();
                e.stopPropagation();

                const wrapper = btn.closest('.wechat-inner-os-wrapper');
                if (!wrapper) return;
                const shouldOpen = !wrapper.classList.contains('show-os');
                root.querySelectorAll('.wechat-inner-os-wrapper.show-os').forEach(el => {
                    if (el !== wrapper) el.classList.remove('show-os');
                });
                wrapper.classList.toggle('show-os', shouldOpen);
            });
        });
    }

    async syncWeiboNewsToWeiboApp(weiboPayload, fallbackBlogger = '微博', options = {}) {
        if (!weiboPayload) return null;

        try {
            const suppressNotify = options?.suppressNotify === true;
            let weiboDataEngine = window.VirtualPhone?.weiboApp?.weiboData || window.VirtualPhone?.cachedWeiboDataEngine || null;
            if (!weiboDataEngine) {
                const module = await import('../weibo/weibo-data.js');
                const storage = window.VirtualPhone?.storage || this.app.storage;
                if (!storage) return null;
                weiboDataEngine = new module.WeiboData(storage);
                if (window.VirtualPhone) {
                    window.VirtualPhone.cachedWeiboDataEngine = weiboDataEngine;
                }
            }

            const post = weiboDataEngine.upsertFromWechatWeiboCard(weiboPayload, { fallbackBlogger });

            if (post && !suppressNotify) {
                const bloggerName = String(post.blogger || fallbackBlogger || '微博').trim();
                const rawText = String(post.content || post.text || '').replace(/\s+/g, ' ').trim();
                const preview = rawText ? `${rawText.slice(0, 20)}${rawText.length > 20 ? '...' : ''}` : '收到 1 条微博更新';
                if (window.VirtualPhone?.notify) {
                    window.VirtualPhone.notify('微博', `${bloggerName}：${preview}`, '📱', {
                        avatarText: '微',
                        avatarBg: '#ff8200',
                        avatarColor: '#fff',
                        name: bloggerName || '微博',
                        content: preview,
                        timeText: '刚刚',
                        senderKey: `weibo:wechat-sync:${Date.now()}`
                    });
                } else {
                    this.app.phoneShell?.showNotification('微博', `${bloggerName}：${preview}`, '📱');
                }
            }

            // 即使手机面板没打开，只要微博实例已存在，也标记并刷新推荐页数据
            const weiboApp = window.VirtualPhone?.weiboApp;
            if (post && weiboApp) {
                weiboApp.handleExternalRecommendUpdate?.();
            }

            return post;
        } catch (error) {
            console.error('同步微博新闻到微博APP失败:', error);
            return null;
        }
    }

    async _ensureHoneyAppReady() {
        if (window.VirtualPhone?.honeyApp) return window.VirtualPhone.honeyApp;
        const module = await import('../honey/honey-app.js');
        // [v2.34.0] await 之后重查（同 _ensureMusicAppForInvite 的竞态：此处若不复查，
        //   会与微信「蜜语邀约」入口各自 new 一个 HoneyApp，先建的那个实例的
        //   honey-view 域从此无出口）。
        if (window.VirtualPhone?.honeyApp) return window.VirtualPhone.honeyApp;
        const phoneShell = window.VirtualPhone?.phoneShell || this.app.phoneShell;
        const storage = window.VirtualPhone?.storage || this.app.storage;
        if (!window.VirtualPhone) window.VirtualPhone = {};
        // 与 index.js 的 ensureHoneyAppReady 同款形态：赋值前再判一次（本次 await 期间
        //   可能有别的入口刚写回），确保「同一时刻只有一个实例」。
        if (!window.VirtualPhone.honeyApp) {
            window.VirtualPhone.honeyApp = new module.HoneyApp(phoneShell, storage);
        }
        return window.VirtualPhone.honeyApp;
    }

    async _openHoneyFromWechatContact(contactName, chatId = '', options = {}) {
        const safeName = String(contactName || '').trim();
        if (!safeName) return false;
        const inviteSource = String(options?.inviteSource || 'user_request').trim() || 'user_request';
        const isFriendInvite = inviteSource === 'friend_invite';
        const honeyApp = await this._ensureHoneyAppReady();
        const host = honeyApp.honeyData?.ensureFollowedHostFromWechat?.(safeName, {
            title: '',
            intro: isFriendInvite ? '微信好友邀请用户进入蜜语直播间。' : '微信好友接受了用户发起的蜜语邀约。'
        });
        const hostName = host?.name || safeName;
        this.app.wechatData.recordHoneyInviteDecision?.(safeName, 'accepted', {
            message: isFriendInvite ? '用户接受了微信好友发起的蜜语邀约' : '用户主动发起，AI接受'
        });
        if (chatId) this.app.wechatData.setHoneyHistoryInjectionForChat?.(chatId, true);
        window.dispatchEvent(new CustomEvent('phone:openApp', { detail: { appId: 'honey' } }));
        setTimeout(() => {
            window.VirtualPhone?.honeyApp?.openFollowedHostLive?.(hostName, {
                autoGenerateIfMissing: false,
                title: `${hostName} 的直播间`,
                intro: isFriendInvite ? '你接受了微信好友发起的蜜语邀约。' : '微信好友接受了你发起的蜜语邀约。',
                inviteSource,
                resetSession: isFriendInvite
            });
        }, 180);
        return true;
    }

    _isHoneyInviteWaitingStatus(status = '') {
        return /等待|请求|邀约中|pending|wait/i.test(String(status || '').trim());
    }

    _refreshChatMessagesIfVisible(chatId = '') {
        const safeChatId = String(chatId || '').trim();
        if (!safeChatId || String(this.app.currentChat?.id || '').trim() !== safeChatId) return;
        const messagesDiv = this._getVisibleChatMessagesContainer(safeChatId);
        if (!messagesDiv) return;
        const messages = this.app.wechatData.getMessages(safeChatId) || [];
        const userInfo = this.app.wechatData.getUserInfo();
        this.smartUpdateMessages(messages, userInfo, { chatId: safeChatId });
    }

    _updateHoneyInviteMessageStatus(chatId = '', messageId = '', status = '') {
        const safeChatId = String(chatId || '').trim();
        const safeMessageId = String(messageId || '').trim();
        const safeStatus = String(status || '').trim();
        if (!safeChatId || !safeStatus) return null;

        let targetId = safeMessageId;
        if (!targetId) {
            const messages = this.app.wechatData.getMessages(safeChatId) || [];
            const lastInvite = [...messages].reverse().find(msg => msg?.type === 'honey_invite');
            targetId = String(lastInvite?.id || '').trim();
        }
        if (!targetId) return null;

        const updated = this.app.wechatData.updateMessageById?.(safeChatId, targetId, {
            honeyInviteStatus: safeStatus,
            content: `[蜜语]（${safeStatus}）`
        });
        this._refreshChatMessagesIfVisible(safeChatId);
        return updated;
    }

    _showHoneyInvitePopup({ contactName = '', chatId = '', messageId = '', message = '' } = {}) {
        const safeContactName = String(contactName || '').trim();
        if (!safeContactName) return;
        const fingerprint = `${chatId || ''}:${messageId || ''}:${safeContactName}`;
        const old = document.getElementById('st-phone-honey-invite-modal');
        if (old?.dataset?.fingerprint === fingerprint) return;
        old?.remove();

        const overlay = document.createElement('div');
        overlay.id = 'st-phone-honey-invite-modal';
        overlay.className = 'st-phone-honey-invite-modal honey-live-collab-modal';
        overlay.dataset.fingerprint = fingerprint;
        overlay.innerHTML = `
            <button class="st-phone-honey-invite-backdrop honey-live-collab-modal-backdrop" type="button" data-action="dismiss" aria-label="关闭蜜语邀约"></button>
            <div class="st-phone-honey-invite-panel honey-live-collab-modal-panel" role="dialog" aria-modal="true" aria-label="蜜语邀约">
                <div class="honey-live-collab-modal-head">
                    <div class="honey-live-collab-modal-title">蜜语邀请</div>
                    <button class="honey-live-collab-modal-close" type="button" data-action="dismiss" aria-label="关闭蜜语邀约">
                        <i class="fa-solid fa-xmark"></i>
                    </button>
                </div>
                <div class="st-phone-honey-invite-text">${this._escapeHtml(safeContactName)} 邀请你进入蜜语直播间。</div>
                <div class="st-phone-honey-invite-actions">
                    <button class="st-phone-honey-invite-action is-reject" type="button" data-action="reject">拒绝</button>
                    <button class="st-phone-honey-invite-action is-accept" type="button" data-action="accept">接受</button>
                </div>
            </div>
        `;

        const host = document.querySelector('.phone-view-current .wechat-app')
            || document.querySelector('.phone-view-current')
            || document.getElementById('phone-panel')
            || document.body;
        host.appendChild(overlay);

        const close = () => overlay.remove();
        overlay.querySelectorAll('[data-action="dismiss"]').forEach(el => {
            el.addEventListener('click', close);
        });
        overlay.querySelector('.st-phone-honey-invite-action[data-action="reject"]')?.addEventListener('click', () => {
            close();
            this._updateHoneyInviteMessageStatus(chatId, messageId, '已拒绝');
            this.app.wechatData.recordHoneyInviteDecision?.(safeContactName, 'rejected', { message: message || '用户拒绝' });
            this.app.phoneShell?.showNotification?.('蜜语邀约', '已拒绝，对方会在下轮知道结果', '💔');
        });
        overlay.querySelector('.st-phone-honey-invite-action[data-action="accept"]')?.addEventListener('click', () => {
            close();
            this._updateHoneyInviteMessageStatus(chatId, messageId, '已接受');
            this._openHoneyFromWechatContact(safeContactName, chatId, { inviteSource: 'friend_invite' }).catch((err) => {
                console.error('打开蜜语失败:', err);
                this.app.phoneShell?.showNotification('蜜语', '打开蜜语失败：' + (err?.message || err), '⚠️');
            });
        });
    }

    _handleHoneyInviteResponse(special, { senderName = '', chatId = '' } = {}) {
        if (!special || special.type !== 'honey_invite') return;
        const status = String(special.honeyInviteStatus || '').trim();
        const targetName = String(senderName || this.app.currentChat?.name || '').trim();
        if (!targetName) return;
        if (this._isHoneyInviteWaitingStatus(status)) {
            this._showHoneyInvitePopup({
                contactName: targetName,
                chatId,
                messageId: special.id || special.messageId || '',
                message: status || '等待中...'
            });
            return;
        }
        if (/拒绝|不接受|decline|reject/i.test(status)) {
            this.app.wechatData.recordHoneyInviteDecision?.(targetName, 'rejected', { message: status || '拒绝' });
            return;
        }
        if (/^(?:接受|同意|接收|accept|yes|ok)$/i.test(status)) {
            this._openHoneyFromWechatContact(targetName, chatId, { inviteSource: 'friend_invite' }).catch((err) => {
                console.error('打开蜜语失败:', err);
                this.app.phoneShell?.showNotification('蜜语', '打开蜜语失败：' + (err?.message || err), '⚠️');
            });
        }
    }

    async _ensureWangxiangAppForTaskInvitation() {
        if (window.VirtualPhone?.wangxiangApp) return window.VirtualPhone.wangxiangApp;
        const module = await import('../wangxiang/wangxiang-app.js');
        if (!window.VirtualPhone) window.VirtualPhone = {};
        window.VirtualPhone.wangxiangApp = new module.WangxiangApp(
            this.app.phoneShell,
            this.app.storage || window.VirtualPhone.storage
        );
        return window.VirtualPhone.wangxiangApp;
    }

    _updateWangxiangTaskInvitationStatus(chatId, messageId, status, managedTask = null) {
        const messages = this.app.wechatData.getMessages(chatId) || [];
        const target = messages.find(message => String(message?.id || '') === String(messageId || ''));
        if (!target || target.type !== 'wangxiang_task_invitation') return null;
        const nextTaskData = managedTask
            ? {
                ...(target.wangxiangTaskData || {}),
                ...managedTask,
                objectives: Array.isArray(managedTask.objectives) ? managedTask.objectives.map(item => ({ ...item })) : [],
                comments: Array.isArray(managedTask.comments) ? managedTask.comments.map(item => ({ ...item })) : [],
                status: 'active'
            }
            : target.wangxiangTaskData;
        const updated = this.app.wechatData.updateMessageById?.(chatId, messageId, {
            taskInvitationStatus: status,
            managedTaskId: managedTask?.id || target.managedTaskId || '',
            wangxiangTaskData: nextTaskData
        });
        this._refreshChatMessagesIfVisible(chatId);
        return updated;
    }

    async _acceptWangxiangTaskInvitation(chatId, target) {
        if (!target || target.type !== 'wangxiang_task_invitation') throw new Error('任务邀请不存在');
        if (target.taskInvitationStatus === 'cancelled') throw new Error('该任务邀请已取消');
        const wangxiangApp = await this._ensureWangxiangAppForTaskInvitation();
        const managedTask = await wangxiangApp.acceptWechatTaskInvitation?.(target.wangxiangTaskData || {}, {
            chatId,
            messageId: target.id,
            fromMainChatTag: target.fromMainChatTag === true,
            tavernMessageIndex: target.tavernMessageIndex,
            batchId: target.batchId
        });
        if (!managedTask) throw new Error('任务加入失败');
        this._updateWangxiangTaskInvitationStatus(chatId, target.id, 'accepted', managedTask);
        return managedTask;
    }

    openWangxiangTaskCard(messageId) {
        try {
            const chatId = this.app.currentChat?.id;
            if (!chatId) return;
            const messages = this.app.wechatData.getMessages(chatId) || [];
            const target = messages.find(message => String(message?.id || '') === String(messageId || ''));
            if (!target || !['wangxiang_task_card', 'wangxiang_task_confirmation', 'wangxiang_task_invitation'].includes(target.type)) return;

            const task = target.wangxiangTaskData || {};
            const isInvitation = target.type === 'wangxiang_task_invitation';
            const invitationStatus = String(target.taskInvitationStatus || 'pending');
            const title = this._escapeHtml(task.title || target.taskTitle || '万象任务');
            const publisher = this._escapeHtml(task.publisher || this.app.currentChat?.name || '任务发布人');
            const publisherOrg = this._escapeHtml(task.publisherOrg || '独立委托方');
            const publisherReputation = this._escapeHtml(task.publisherReputation || '未知');
            const description = this._escapeHtml(task.description || '暂无任务描述');
            const location = this._escapeHtml(task.location || '未注明');
            const publishedAt = this._escapeHtml(task.publishedAt || '--');
            const startsAt = this._escapeHtml(task.startsAt || task.startTime || '未注明');
            const estimatedDuration = this._escapeHtml(task.estimatedDuration || task.duration || '未注明');
            const reward = this._escapeHtml(task.reward || '0');
            const prestige = this._escapeHtml(task.prestige || '0');
            const extraReward = this._escapeHtml(task.extraReward || '无');
            const objectives = Array.isArray(task.objectives) ? task.objectives : [];
            const comments = Array.isArray(task.comments) ? task.comments : [];
            const statusText = invitationStatus === 'accepted'
                ? '已同意，任务已加入万象“我的任务”'
                : invitationStatus === 'cancelled' ? '该任务邀请已取消' : '';
            const actionsHtml = isInvitation && invitationStatus === 'pending'
                ? `
                    <div style="display:grid;grid-template-columns:1fr 1fr;gap:9px;padding:11px 13px;border-top:1px solid #e2e7ea;background:#fff;">
                        <button type="button" data-wangxiang-invitation-action="cancel" style="height:38px;margin:0;border:1px solid #dfe4e8;border-radius:6px;background:#f3f5f6;color:#52606b;font-size:13px;font-weight:600;">取消</button>
                        <button type="button" data-wangxiang-invitation-action="accept" style="height:38px;margin:0;border:0;border-radius:6px;background:#1687b8;color:#fff;font-size:13px;font-weight:700;">同意</button>
                    </div>`
                : statusText
                    ? `<div style="padding:11px 13px;border-top:1px solid #e2e7ea;background:#fff;color:${invitationStatus === 'accepted' ? '#16875f' : '#7c8993'};font-size:12px;font-weight:600;text-align:center;">${statusText}</div>`
                    : '';

            const currentView = document.querySelector('.phone-view-current') || document;
            const host = currentView.querySelector('.wechat-app') || currentView;
            if (!host) return;
            currentView.querySelector('#wechat-wangxiang-task-modal')?.remove();

            const modal = document.createElement('div');
            modal.id = 'wechat-wangxiang-task-modal';
            modal.style.cssText = 'position:absolute;inset:0;z-index:9999;background:rgba(0,0,0,.52);display:flex;align-items:center;justify-content:center;padding:14px;box-sizing:border-box;';
            modal.innerHTML = `
                <div role="dialog" aria-modal="true" aria-label="万象任务详情" style="width:100%;max-width:320px;max-height:88%;display:flex;flex-direction:column;overflow:hidden;border-radius:8px;background:#f7f9fa;box-shadow:0 12px 30px rgba(0,0,0,.25);">
                    <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding:12px 13px;border-bottom:1px solid #e2e7ea;background:#fff;">
                        <div style="min-width:0;">
                            <div style="font-size:14px;font-weight:700;color:#17212b;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${title}</div>
                            <div style="margin-top:3px;font-size:11px;color:#1687b8;">${isInvitation ? '任务邀请' : '万象任务'}</div>
                        </div>
                        <button type="button" data-wangxiang-modal-close aria-label="关闭" style="width:30px;height:30px;min-width:30px;margin:0;padding:0;border:0;border-radius:50%;background:#eef2f4;color:#52606b;display:grid;place-items:center;"><i class="fa-solid fa-xmark"></i></button>
                    </div>
                    <div class="wechat-wangxiang-task-modal-body" style="min-height:0;overflow-y:auto;touch-action:pan-y;overscroll-behavior:contain;padding:13px;color:#33404a;">
                        <div style="display:grid;grid-template-columns:68px minmax(0,1fr);gap:7px 8px;padding:10px;border:1px solid #dfe6e9;border-radius:6px;background:#fff;font-size:12px;line-height:1.45;">
                            <span style="color:#7c8993;">发布人</span><strong style="font-weight:600;">${publisher}</strong>
                            <span style="color:#7c8993;">发布组织</span><strong style="font-weight:500;">${publisherOrg}</strong>
                            <span style="color:#7c8993;">发布信誉</span><strong style="font-weight:500;">${publisherReputation}</strong>
                            <span style="color:#7c8993;">任务地点</span><strong style="font-weight:500;">${location}</strong>
                            <span style="color:#7c8993;">发布时间</span><strong style="font-weight:500;">${publishedAt}</strong>
                            <span style="color:#7c8993;">开始时间</span><strong style="font-weight:500;">${startsAt}</strong>
                            <span style="color:#7c8993;">预估耗时</span><strong style="font-weight:500;">${estimatedDuration}</strong>
                            <span style="color:#7c8993;">信用点</span><strong style="font-weight:600;color:#1687b8;">${reward}</strong>
                            <span style="color:#7c8993;">声望值</span><strong style="font-weight:600;color:#8b5cf6;">${prestige}</strong>
                            <span style="color:#7c8993;">额外奖励</span><strong style="font-weight:500;">${extraReward}</strong>
                        </div>
                        <section style="margin-top:10px;padding:11px;border:1px solid #dfe6e9;border-radius:6px;background:#fff;">
                            <div style="font-size:12px;font-weight:700;color:#26343e;margin-bottom:7px;">任务描述</div>
                            <div style="font-size:12px;line-height:1.65;color:#53616c;white-space:pre-wrap;word-break:break-word;">${description}</div>
                        </section>
                        ${objectives.length ? `
                        <section style="margin-top:10px;padding:11px;border:1px solid #dfe6e9;border-radius:6px;background:#fff;">
                            <div style="font-size:12px;font-weight:700;color:#26343e;margin-bottom:7px;">任务目标</div>
                            ${objectives.map(item => `<div style="display:flex;justify-content:space-between;gap:10px;padding:6px 0;border-top:1px solid #edf0f2;font-size:12px;color:#53616c;"><span>${this._escapeHtml(item?.title || '完成任务要求')}</span><strong style="font-weight:500;color:#1687b8;white-space:nowrap;">${Number(item?.current || 0)}/${Math.max(1, Number(item?.total || 1))}</strong></div>`).join('')}
                        </section>` : ''}
                        ${comments.length ? `
                        <section style="margin-top:10px;padding:11px;border:1px solid #dfe6e9;border-radius:6px;background:#fff;">
                            <div style="font-size:12px;font-weight:700;color:#26343e;margin-bottom:7px;">任务讨论</div>
                            ${comments.map(comment => `<div style="padding:7px 0;border-top:1px solid #edf0f2;font-size:12px;line-height:1.55;color:#53616c;"><div style="display:flex;justify-content:space-between;gap:8px;margin-bottom:2px;"><strong style="color:#33404a;">${this._escapeHtml(comment?.name || '匿名执行者')}</strong><span style="color:#9aa4ac;white-space:nowrap;">${this._escapeHtml(comment?.time || '')}</span></div>${this._escapeHtml(comment?.content || '')}</div>`).join('')}
                        </section>` : ''}
                    </div>
                    ${actionsHtml}
                </div>`;
            host.appendChild(modal);
            const close = () => modal.remove();
            modal.querySelector('[data-wangxiang-modal-close]')?.addEventListener('click', close);
            modal.addEventListener('click', event => {
                if (event.target === modal) close();
            });
            modal.querySelector('[data-wangxiang-invitation-action="cancel"]')?.addEventListener('click', () => {
                this._updateWangxiangTaskInvitationStatus(chatId, target.id, 'cancelled');
                close();
                this.app.phoneShell?.showNotification?.('任务邀请', '已取消该任务邀请', 'ℹ️');
            });
            modal.querySelector('[data-wangxiang-invitation-action="accept"]')?.addEventListener('click', async event => {
                const button = event.currentTarget;
                const actionButtons = modal.querySelectorAll('[data-wangxiang-invitation-action]');
                actionButtons.forEach(item => { item.disabled = true; });
                button.textContent = '正在加入...';
                try {
                    const managedTask = await this._acceptWangxiangTaskInvitation(chatId, target);
                    close();
                    this.app.phoneShell?.showNotification?.('任务已接取', `${managedTask.title} 已加入万象“我的任务”`, '✅');
                } catch (error) {
                    actionButtons.forEach(item => { item.disabled = false; });
                    button.textContent = '同意';
                    this.app.phoneShell?.showNotification?.('接取失败', error?.message || '请稍后重试', '❌');
                }
            });
        } catch (error) {
            console.error('打开万象任务卡片失败:', error);
            this.app.phoneShell?.showNotification?.('提示', '万象任务卡片打开失败', '⚠️');
        }
    }

    async openWeiboCard(messageId) {
        try {
            const chatId = this.app.currentChat?.id;
            if (!chatId) return;

            const messages = this.app.wechatData.getMessages(chatId) || [];
            const target = messages.find(m => m.id === messageId);
            if (!target || target.type !== 'weibo_card' || !target.weiboData) return;

            const userInfo = this.app.wechatData.getUserInfo();
            const isUserForwardCard = target.from === 'me' || target.from === userInfo?.name;

            // 用户自己转发的微博：保持微信内弹窗预览样式，不跳微博APP
            if (isUserForwardCard) {
                // 后台同步到微博数据池（不打断弹窗显示）
                this.syncWeiboNewsToWeiboApp(target.weiboData, target.from || '微博', { suppressNotify: true }).catch(() => {});
                this.showWeiboCardPreviewModal(target.weiboData);
                return;
            }

            // AI/他人转发的微博：跳微博正文详情
            const post = await this.syncWeiboNewsToWeiboApp(target.weiboData, target.from || '微博', { suppressNotify: true });
            if (!post) {
                // 兜底：同步失败时仍可在微信内查看
                this.showWeiboCardPreviewModal(target.weiboData);
                return;
            }

            let weiboApp = window.VirtualPhone?.weiboApp || null;
            if (!weiboApp) {
                const module = await import('../weibo/weibo-app.js');
                const phoneShell = window.VirtualPhone?.phoneShell || this.app.phoneShell;
                const storage = window.VirtualPhone?.storage || this.app.storage;
                if (!phoneShell || !storage) return;
                // [v2.34.0] await 之后重查：await 期间微博应用面板可能已经建好实例，
                //   此处不复查就会 new 出第二个 WeiboApp（旧实例的 weibo-app 域被钉住，
                //   而宿主指针指向新的那一个）。
                weiboApp = window.VirtualPhone?.weiboApp || null;
                if (!weiboApp) {
                    weiboApp = new module.WeiboApp(phoneShell, storage);
                    if (window.VirtualPhone) {
                        window.VirtualPhone.weiboApp = weiboApp;
                    }
                }
            }

            weiboApp.weiboView.currentHotSearchTitle = null;
            weiboApp.weiboView.entrySource = {
                appId: 'wechat',
                chatId: chatId,
                chatName: this.app.currentChat?.name || ''
            };
            weiboApp.weiboView.currentPostId = post.id;
            weiboApp.weiboView.currentPostMode = 'recommend';
            weiboApp.weiboView.currentTab = 'recommend';
            weiboApp.weiboView.currentView = 'postDetail';
            weiboApp.render();
        } catch (error) {
            console.error('打开微博卡片失败:', error);
            this.app.phoneShell?.showNotification('提示', '微博卡片打开失败', '⚠️');
        }
    }

    openPokerCard(messageId) {
        try {
            const chatId = this.app.currentChat?.id;
            if (!chatId) return;

            const messages = this.app.wechatData.getMessages(chatId) || [];
            const target = messages.find(m => m.id === messageId);
            if (!target || target.type !== 'poker_card' || !target.pokerData) return;

            this.showPokerCardPreviewModal(target.pokerData);
        } catch (error) {
            console.error('打开德州扑克卡片失败:', error);
            this.app.phoneShell?.showNotification('提示', '德州扑克卡片打开失败', '⚠️');
        }
    }

    showPokerCardPreviewModal(pokerData = {}) {
        const title = this._escapeHtml(pokerData.title || '德州扑克牌局记录');
        const content = this._escapeHtml(pokerData.content || pokerData.desc || '暂无牌局内容');
        const timeText = this._escapeHtml(String(pokerData.sharedAt || '').trim());

        const currentView = document.querySelector('.phone-view-current') || document;
        const host = currentView.querySelector('.wechat-app') || currentView;
        if (!host) return;

        const old = currentView.querySelector('#wechat-poker-preview-modal');
        if (old) old.remove();

        const modal = document.createElement('div');
        modal.id = 'wechat-poker-preview-modal';
        modal.style.cssText = `
            position:absolute; inset:0; z-index:9999;
            background:rgba(0,0,0,0.5);
            display:flex; align-items:center; justify-content:center;
            padding:12px; box-sizing:border-box;
        `;

        modal.innerHTML = `
            <div style="
                background:#fff; border-radius:10px;
                width:100%; max-width:320px; max-height:82%;
                overflow:hidden; display:flex; flex-direction:column;
                box-sizing:border-box;
            ">
                <div style="display:flex; align-items:center; justify-content:space-between; gap:10px; padding:13px 14px 10px; border-bottom:0.5px solid #eee;">
                    <div style="min-width:0;">
                        <div style="font-size:14px; color:#111; font-weight:700; line-height:1.3; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${title}</div>
                        ${timeText ? `<div style="font-size:10px; color:#999; margin-top:3px;">${timeText}</div>` : ''}
                    </div>
                    <button aria-label="关闭" id="wechat-poker-preview-close" style="border:none; background:none; color:#999; font-size:14px; cursor:pointer; line-height:1; flex:0 0 auto;">
                        <i class="fa-solid fa-xmark"></i>
                    </button>
                </div>
                <div class="wechat-poker-preview-body" style="padding:12px 14px 14px; overflow-y:auto; overflow-x:hidden; -webkit-overflow-scrolling:touch; touch-action:pan-y; overscroll-behavior:contain; min-height:0; flex:1;">
                    <div style="font-size:12px; line-height:1.65; color:#333; text-align:left; white-space:pre-wrap; word-break:break-word; font-family:inherit;">${content}</div>
                </div>
            </div>
        `;

        host.appendChild(modal);

        const close = () => modal.remove();
        modal.addEventListener('click', (e) => {
            if (e.target === modal) close();
        });
        modal.querySelector('#wechat-poker-preview-close')?.addEventListener('click', close);
    }

    openWerewolfCard(messageId) {
        try {
            const chatId = this.app.currentChat?.id;
            if (!chatId) return;

            const messages = this.app.wechatData.getMessages(chatId) || [];
            const target = messages.find(m => m.id === messageId);
            if (!target || target.type !== 'werewolf_card' || !target.werewolfData) return;

            this.showWerewolfCardPreviewModal(target.werewolfData);
        } catch (error) {
            console.error('打开狼人杀卡片失败:', error);
            this.app.phoneShell?.showNotification('提示', '狼人杀卡片打开失败', '⚠️');
        }
    }

    showWerewolfCardPreviewModal(werewolfData = {}) {
        const title = this._escapeHtml(werewolfData.title || '狼人杀复盘记录');
        const result = this._escapeHtml(werewolfData.result || '复盘分享');
        const content = this._escapeHtml(werewolfData.content || werewolfData.desc || '暂无复盘内容');
        const timeText = this._escapeHtml(String(werewolfData.sharedAt || '').trim());

        const currentView = document.querySelector('.phone-view-current') || document;
        const host = currentView.querySelector('.wechat-app') || currentView;
        if (!host) return;

        const old = currentView.querySelector('#wechat-werewolf-preview-modal');
        if (old) old.remove();

        const modal = document.createElement('div');
        modal.id = 'wechat-werewolf-preview-modal';
        modal.style.cssText = `
            position:absolute; inset:0; z-index:9999;
            background:rgba(0,0,0,0.5);
            display:flex; align-items:center; justify-content:center;
            padding:12px; box-sizing:border-box;
        `;

        modal.innerHTML = `
            <div class="wechat-werewolf-preview-panel" style="
                background:#fff; border-radius:10px;
                width:100%; max-width:320px; max-height:82%;
                overflow:hidden; display:flex; flex-direction:column;
                box-sizing:border-box;
                transition:transform 0.18s ease, opacity 0.18s ease;
            ">
                <div style="display:flex; align-items:center; justify-content:space-between; gap:10px; padding:13px 14px 10px; border-bottom:0.5px solid #eee;">
                    <div style="min-width:0;">
                        <div style="font-size:14px; color:#111; font-weight:700; line-height:1.3; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${title}</div>
                        <div style="font-size:10px; color:#999; margin-top:3px;">${result}${timeText ? ` · ${timeText}` : ''}</div>
                    </div>
                    <button aria-label="关闭" id="wechat-werewolf-preview-close" style="border:none; background:none; color:#999; font-size:14px; cursor:pointer; line-height:1; flex:0 0 auto;">
                        <i class="fa-solid fa-xmark"></i>
                    </button>
                </div>
                <div class="wechat-werewolf-preview-body" style="padding:12px 14px 14px; overflow-y:auto; overflow-x:hidden; -webkit-overflow-scrolling:touch; touch-action:pan-y; overscroll-behavior:contain; min-height:0; flex:1;">
                    <div style="font-size:12px; line-height:1.65; color:#333; text-align:left; white-space:pre-wrap; word-break:break-word; font-family:inherit;">${content}</div>
                </div>
            </div>
        `;

        host.appendChild(modal);

        const close = () => modal.remove();
        modal.addEventListener('click', (e) => {
            if (e.target === modal) close();
        });
        modal.querySelector('#wechat-werewolf-preview-close')?.addEventListener('click', close);

        const panel = modal.querySelector('.wechat-werewolf-preview-panel');
        const body = modal.querySelector('.wechat-werewolf-preview-body');
        let touchStartY = 0;
        let touchStartX = 0;
        let pullDistance = 0;
        let trackingPullDown = false;

        body?.addEventListener('touchstart', (e) => {
            const touch = e.touches?.[0];
            if (!touch) return;
            touchStartY = Number(touch.clientY || 0);
            touchStartX = Number(touch.clientX || 0);
            pullDistance = 0;
            trackingPullDown = Number(body.scrollTop || 0) <= 0;
        }, { passive: true });

        body?.addEventListener('touchmove', (e) => {
            if (!trackingPullDown || !panel) return;
            const touch = e.touches?.[0];
            if (!touch) return;
            const deltaY = Number(touch.clientY || 0) - touchStartY;
            const deltaX = Math.abs(Number(touch.clientX || 0) - touchStartX);
            if (deltaY <= 0 || deltaY <= deltaX) return;
            pullDistance = Math.min(120, Math.round(deltaY * 0.45));
            if (pullDistance > 8 && e.cancelable) e.preventDefault();
            panel.style.transform = `translateY(${pullDistance}px)`;
            panel.style.opacity = String(Math.max(0.72, 1 - pullDistance / 220));
        }, { passive: false });

        const finishPull = () => {
            if (!panel) return;
            const shouldClose = trackingPullDown && pullDistance >= 54;
            trackingPullDown = false;
            pullDistance = 0;
            panel.style.transform = '';
            panel.style.opacity = '';
            if (shouldClose) close();
        };

        body?.addEventListener('touchend', finishPull, { passive: true });
        body?.addEventListener('touchcancel', finishPull, { passive: true });
    }

    openUndercoverCard(messageId) {
        try {
            const chatId = this.app.currentChat?.id;
            if (!chatId) return;

            const messages = this.app.wechatData.getMessages(chatId) || [];
            const target = messages.find(message => message.id === messageId);
            if (!target || target.type !== 'undercover_card' || !target.undercoverData) return;
            this.showUndercoverCardPreviewModal(target.undercoverData);
        } catch (error) {
            console.error('打开谁是卧底战绩卡片失败:', error);
            this.app.phoneShell?.showNotification('提示', '谁是卧底战绩卡片打开失败', '⚠️');
        }
    }

    showUndercoverCardPreviewModal(undercoverData = {}) {
        const title = this._escapeHtml(undercoverData.title || '谁是卧底本局战绩');
        const result = this._escapeHtml(undercoverData.result || '本局战绩分享');
        const content = this._escapeHtml(undercoverData.content || undercoverData.desc || '暂无战绩内容');
        const timeText = this._escapeHtml(String(undercoverData.sharedAt || '').trim());
        const currentView = document.querySelector('.phone-view-current') || document;
        const host = currentView.querySelector('.wechat-app') || currentView;
        if (!host) return;

        currentView.querySelector('#wechat-undercover-preview-modal')?.remove();
        const modal = document.createElement('div');
        modal.id = 'wechat-undercover-preview-modal';
        modal.style.cssText = `
            position:absolute; inset:0; z-index:9999;
            background:rgba(0,0,0,0.5);
            display:flex; align-items:center; justify-content:center;
            padding:12px; box-sizing:border-box;
        `;
        modal.innerHTML = `
            <div class="wechat-undercover-preview-panel" style="
                background:#fff; border-radius:10px;
                width:100%; max-width:320px; max-height:82%;
                overflow:hidden; display:flex; flex-direction:column;
                box-sizing:border-box;
            ">
                <div style="display:flex; align-items:center; justify-content:space-between; gap:10px; padding:13px 14px 10px; border-bottom:0.5px solid #eee;">
                    <div style="min-width:0;">
                        <div style="font-size:14px; color:#111; font-weight:700; line-height:1.3; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${title}</div>
                        <div style="font-size:10px; color:#999; margin-top:3px;">${result}${timeText ? ` · ${timeText}` : ''}</div>
                    </div>
                    <button aria-label="关闭" id="wechat-undercover-preview-close" style="border:none; background:none; color:#999; font-size:14px; cursor:pointer; line-height:1; flex:0 0 auto;">
                        <i class="fa-solid fa-xmark"></i>
                    </button>
                </div>
                <div class="wechat-undercover-preview-body" style="padding:12px 14px 14px; overflow-y:auto; overflow-x:hidden; -webkit-overflow-scrolling:touch; touch-action:pan-y; overscroll-behavior:contain; min-height:0; flex:1;">
                    <div style="font-size:12px; line-height:1.65; color:#333; text-align:left; white-space:pre-wrap; word-break:break-word; font-family:inherit;">${content}</div>
                </div>
            </div>
        `;
        host.appendChild(modal);
        const close = () => modal.remove();
        modal.addEventListener('click', event => {
            if (event.target === modal) close();
        });
        modal.querySelector('#wechat-undercover-preview-close')?.addEventListener('click', close);
    }

    showWeiboCardPreviewModal(weiboData = {}) {
        const esc = (v) => String(v || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');

        const stripName = (v) => String(v || '').trim().replace(/^@/, '');
        const parseWeiboMediaPreview = (raw) => {
            const txt = String(raw || '').trim();
            if (!txt) return null;
            const m = txt.match(/\[(用户照片|个人图片|图片|视频)\]\s*[（(]([^）)]+)[）)]/);
            if (m && m[2]) {
                return { type: m[1], desc: m[2].trim() };
            }
            const stripped = txt.replace(/^\[(用户照片|个人图片|图片|视频)\]\s*/g, '').trim();
            return stripped ? { type: '图片', desc: stripped } : null;
        };

        const bloggerRaw = String(weiboData.blogger || '微博').trim();
        const blogger = esc(bloggerRaw || '微博');
        const bloggerType = esc(weiboData.bloggerType || '');
        const time = esc(weiboData.time || '');
        const device = esc(weiboData.device || '');
        const avatarChar = esc(stripName(bloggerRaw).charAt(0) || '微');
        const rawContent = String(weiboData.content || '')
            .replace(/\r\n/g, '\n')
            .replace(/&nbsp;/gi, ' ')
            .replace(/\u00a0/g, ' ')
            .replace(/\u3000/g, ' ')
            .split('\n')
            .map(line => line.trim())
            .join('\n')
            .replace(/\n{3,}/g, '\n\n')
            .trim();
        const content = replacePhoneInlineEmojiTokens(esc(this.cleanAbnormalSpaces(rawContent)), {
            size: 16,
            className: 'wechat-inline-system-emoji'
        });

        const forward = Number.parseInt(weiboData.forward, 10) || 0;
        const comments = Number.parseInt(weiboData.comments, 10) || (Array.isArray(weiboData.commentList) ? weiboData.commentList.length : 0);
        const likes = Number.parseInt(weiboData.likes, 10) || 0;

        const imageLines = (Array.isArray(weiboData.images) ? weiboData.images : [])
            .map(parseWeiboMediaPreview)
            .filter(Boolean)
            .slice(0, 6);

        const commentList = (Array.isArray(weiboData.commentList) ? weiboData.commentList : [])
            .slice(0, 30)
            .map((c, idx) => ({
                floor: idx + 1,
                name: stripName(c?.name) || '网友',
                location: String(c?.location || '').trim(),
                replyTo: stripName(c?.replyTo),
                text: String(c?.text || '').replace(/\s+/g, ' ').trim()
            }))
            .filter(c => c.text);

        // 楼中楼：回复楼层挂到被回复人的主评论下面，找不到目标则降级为主评论
        const topLevel = [];
        const mainByName = new Map();
        commentList.forEach((c) => {
            if (c.replyTo && mainByName.has(c.replyTo)) {
                mainByName.get(c.replyTo).replies.push(c);
                return;
            }
            const node = { ...c, replies: [] };
            topLevel.push(node);
            mainByName.set(c.name, node);
        });

        const renderCommentLine = (comment, nested = false) => {
            const name = esc(comment.name || '网友');
            const replyTo = esc(comment.replyTo || '');
            const location = esc(comment.location || '');
            const text = replacePhoneInlineEmojiTokens(esc(comment.text || ''), {
                size: 15,
                className: 'wechat-inline-system-emoji'
            });
            return `
                <div style="padding:${nested ? '5px 0' : '6px 0'}; font-size:11px; line-height:1.5; color:#333; text-align:left; word-break:break-word;">
                    ${nested ? `<span style="color:#aaa;">↳ </span>` : `<span style="color:#999;">${comment.floor}. </span>`}
                    <span style="color:#4a90d9;">${name}</span>
                    ${location ? `<span style="color:#c3c3c3; font-size:10px;"> (ip${location})</span>` : ''}
                    ${replyTo ? `<span style="color:#999;"> 回复 </span><span style="color:#4a90d9;">${replyTo}</span>` : ''}
                    <span style="color:#666;">：${text}</span>
                </div>
            `;
        };

        const commentsHtml = topLevel.map((main) => {
            const replyHtml = main.replies.map(reply => renderCommentLine(reply, true)).join('');
            return `
                <div style="padding: 0 0 6px 0; border-bottom: 0.5px solid #f1f1f1;">
                    ${renderCommentLine(main, false)}
                    ${replyHtml ? `<div style="margin-left: 14px; padding-left: 8px; border-left: 1px solid #eee;">${replyHtml}</div>` : ''}
                </div>
            `;
        }).join('');

        const currentView = document.querySelector('.phone-view-current') || document;
        const host = currentView.querySelector('.wechat-app') || currentView;
        if (!host) return;

        const old = currentView.querySelector('#wechat-weibo-preview-modal');
        if (old) old.remove();

        const modal = document.createElement('div');
        modal.id = 'wechat-weibo-preview-modal';
        modal.style.cssText = `
            position:absolute; inset:0; z-index:9999;
            background:rgba(0,0,0,0.5);
            display:flex; align-items:center; justify-content:center;
            padding:12px; box-sizing:border-box;
        `;

        modal.innerHTML = `
            <div style="
                background:#fff; border-radius:10px;
                width:100%; max-width:320px; max-height:82%;
                overflow-y:auto; -webkit-overflow-scrolling:touch;
                padding:14px; box-sizing:border-box;
            ">
                <div style="display:flex; align-items:center; justify-content:space-between; margin-bottom:10px;">
                    <div style="font-size:13px; color:#111;">微博分享</div>
                    <button aria-label="关闭" id="wechat-weibo-preview-close" style="border:none; background:none; color:#999; font-size:14px; cursor:pointer; line-height:1;">
                        <i class="fa-solid fa-xmark"></i>
                    </button>
                </div>

                <div style="display:flex; align-items:center; gap:8px; margin-bottom:10px;">
                    <div style="
                        width:32px; height:32px; border-radius:50%;
                        background:linear-gradient(135deg,#ff8200,#e85d04);
                        color:#fff; display:flex; align-items:center; justify-content:center;
                        font-size:12px; flex-shrink:0;
                    ">${avatarChar}</div>
                    <div style="min-width:0;">
                        <div style="font-size:13px; color:#1a1a1a; line-height:1.3;">
                            ${blogger}${bloggerType ? ` <span style="font-size:10px; color:#ff8200;">${bloggerType}</span>` : ''}
                        </div>
                        <div style="font-size:10px; color:#999; line-height:1.3;">
                            ${time}${device ? ` ${device}` : ''}
                        </div>
                    </div>
                </div>

                <div style="font-size:13px; line-height:1.6; margin:0 0 10px 0; text-align:left; white-space:pre-wrap; word-break:break-word; text-indent:0; padding:0;">${content}</div>

                ${imageLines.length > 0 ? `
                    <div style="margin-bottom:10px; background:#f7f7f7; border:0.5px solid #eee; border-radius:6px; padding:8px;">
                        ${imageLines.map((item, i) => `<div style="font-size:11px; color:#666; line-height:1.5;">${i + 1}. [${esc(item.type)}]（${esc(item.desc)}）</div>`).join('')}
                    </div>
                ` : ''}

                <div style="display:flex; gap:16px; font-size:11px; color:#999; padding:6px 0; border-top:0.5px solid #eee;">
                    <span>转发 ${forward}</span>
                    <span>评论 ${comments}</span>
                    <span>点赞 ${likes}</span>
                </div>

                ${commentsHtml ? `
                    <div style="margin-top:8px; padding-top:8px; border-top:4px solid #f5f5f5;">
                        <div style="font-size:12px; color:#1a1a1a; margin-bottom:6px;">评论 ${commentList.length}</div>
                        ${commentsHtml}
                    </div>
                ` : ''}
            </div>
        `;

        host.appendChild(modal);

        const close = () => modal.remove();
        modal.addEventListener('click', (e) => {
            if (e.target === modal) close();
        });
        modal.querySelector('#wechat-weibo-preview-close')?.addEventListener('click', close);
    }

    compressChatImage(file) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = (e) => {
                const img = new Image();
                img.onload = () => {
                    const canvas = document.createElement('canvas');
                    const maxW = 1080;
                    let scale = 1;
                    if (img.width > maxW || img.height > maxW) {
                        scale = Math.min(maxW / img.width, maxW / img.height);
                    }
                    canvas.width = img.width * scale;
                    canvas.height = img.height * scale;
                    const ctx = canvas.getContext('2d');
                    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

                    const exportFormat = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
                    const quality = exportFormat === 'image/png' ? undefined : 0.6;
                    resolve(canvas.toDataURL(exportFormat, quality));
                };
                img.onerror = reject;
                img.src = e.target.result;
            };
            reader.onerror = reject;
            reader.readAsDataURL(file);
        });
    }

    waitForNextPaint() {
        return new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    }

    async sendImageMessageFromDataUrl(dataUrl, filenamePrefix = 'phone_chatimg') {
        const targetChatId = String(this.app.currentChat?.id || '').trim();
        if (!dataUrl || !targetChatId) return;

        const currentView = this.getCurrentWechatView ? this.getCurrentWechatView() : document;
        const input = currentView.querySelector('#chat-input') || document.getElementById('chat-input');
        const caretPos = input && Number.isInteger(input.selectionStart)
            ? input.selectionStart
            : String(this.inputText || '').length;

        try {
            const finalUrl = await window.VirtualPhone?.imageManager?.uploadDataUrl?.(dataUrl, filenamePrefix);
            if (!finalUrl) throw new Error('图片上传管理器未初始化');
            const timeFields = this._shouldUseRealTimeForOnlineChat()
                ? this._buildWechatRealTimeFields()
                : {};
            this.app.wechatData.addMessage(targetChatId, {
                from: 'me',
                type: 'image',
                content: finalUrl,
                avatar: this.app.wechatData.getUserInfo().avatar,
                ...timeFields
            });

            if (String(this.app.currentChat?.id || '') === targetChatId) {
                this._finishImmediateMediaSend(targetChatId, caretPos);
            } else if (this.isOnlineMode()) {
                this._enqueuePendingChat(targetChatId);
            }
        } catch (uploadErr) {
            console.warn('聊天图片上传服务器失败:', uploadErr);
            this.app.phoneShell.showNotification('上传失败', uploadErr?.message || '图片上传失败', '❌');
            return;
        }
    }

    async getSnapshotChatRoot() {
        return this.getCurrentWechatRoot();
    }

    async captureAndSendChatSnapshot({ longCapture = false } = {}) {
        if (!this.app.currentChat) return;

        const actionLabel = longCapture ? '长截图' : '截图';
        
        try {
            this.showMore = false;
            this.showEmoji = false;
            this.app.render(); 

            await new Promise(resolve => setTimeout(resolve, 250));

            this.app.phoneShell.showNotification(actionLabel, longCapture ? '正在生成长图(可能需要几秒)...' : '正在生成截图...', '📸');
            
            const snapshotRoot = this.getCurrentWechatRoot();
            if (!snapshotRoot) throw new Error('找不到聊天截图根节点');

            // 拿到 Base64 图片数据
            const imageDataUrl = await captureWechatChatSnapshot(snapshotRoot, { longCapture });
            
            // 🔥🔥🔥 核心修复：手机端完美下载机制（将 Base64 转换为真实的二进制文件 Blob）
            const dataURItoBlob = (dataURI) => {
                const byteString = atob(dataURI.split(',')[1]);
                const mimeString = dataURI.split(',')[0].split(':')[1].split(';')[0];
                const ab = new ArrayBuffer(byteString.length);
                const ia = new Uint8Array(ab);
                for (let i = 0; i < byteString.length; i++) {
                    ia[i] = byteString.charCodeAt(i);
                }
                return new Blob([ab], {type: mimeString});
            };

            const blob = dataURItoBlob(imageDataUrl);
            const blobUrl = URL.createObjectURL(blob); // 生成系统级临时文件链接

            const link = document.createElement('a');
            link.href = blobUrl;
            
            const timeStamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
            link.download = `WeChat_${longCapture ? 'Long' : ''}Snapshot_${timeStamp}.png`;
            
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            
            // 释放内存，防止手机浏览器崩溃
            setTimeout(() => URL.revokeObjectURL(blobUrl), 10000);
            
            this.app.phoneShell.showNotification(actionLabel, '截图已触发下载，请查看相册或通知栏', '✅');
        } catch (err) {
            console.error(`[ChatView] ${actionLabel}失败:`, err);
            this.app.phoneShell.showNotification('错误', `${actionLabel}失败，请看控制台`, '❌');
        }
    }

    getCurrentWechatRoot() {
        return document.querySelector('.phone-view-current .wechat-app') || document.querySelector('.wechat-app');
    }

    getCurrentWechatView() {
        return document.querySelector('.phone-view-current') || document;
    }

    /* ============ [R25-O2] 会话滚动位置记忆（读写只走 CSM_KEY 一个键）============ */
    /** 读台账（懒加载，一次）：读不出**先隔离原文**再重建，不把「读不出」当「没记过」。 */
    _scrollMemoryEnsure() {
        if (this._scrollMemoryLoaded) return this._scrollMemory;
        this._scrollMemoryLoaded = true;
        let raw = null;
        let why = '';
        try { raw = this.app?.storage?.get?.(CSM_KEY) ?? null; } catch (_e) { raw = null; why = 'read-failed'; }
        const parsed = csmParse(raw);
        this._scrollMemory = parsed.state;
        this._scrollMemoryFace = why ? 'unknown' : parsed.face;
        this._scrollMemoryWhy = why || parsed.reason || '';
        if (!why && parsed.face === 'unreadable') {
            try { this.app?.storage?.set?.(CSM_KEY + CSM_QUARANTINE_SUFFIX, parsed.rawText); } catch (_e) { /* 隔离失败不影响本轮 */ }
        }
        return this._scrollMemory;
    }
    /** 记一条位置。还没排版（scrollHeight / clientHeight 读不出）时**不记** —— 不把 0 当位置。 */
    _scrollMemoryRecord(chatId, container) {
        if (!container) return null;
        const top = Math.max(0, Number(container.scrollTop) || 0);
        const h = Number(container.scrollHeight) || 0;
        const ch = Number(container.clientHeight) || 0;
        if (!(h > 0) || !(ch > 0)) return null;
        const id = String(chatId || '').trim();
        if (!id) return null;
        /* 顺手把万条兜底探针那条**死读**接上真数据：修前 _lastScrollTop 全仓零写，探针永远读到 0。 */
        this._lastScrollTop = top;
        const atBottom = (h - top - ch) < 100;
        const r = csmRemember(this._scrollMemoryEnsure(), id, top, Date.now(), atBottom);
        this._scrollMemory = r.state;
        this._scrollMemoryFace = 'ok';
        this._lastScrollMemoryWrite = { chatId: id, top: top, atBottom: atBottom, dropped: r.dropped };
        try {
            this.app?.storage?.set?.(CSM_KEY, JSON.stringify(r.state));
            this._lastScrollMemoryWrite.ok = true;
        } catch (_e) {
            this._lastScrollMemoryWrite.ok = false;
        }
        return this._lastScrollMemoryWrite;
    }
    /** 恢复位置：只有 exact 才动 scrollTop；bottom / absent 保持本层原有贴底行为。 */
    _scrollMemoryRestore(chatId, container, retried) {
        if (!container) return null;
        const maxTop = Math.max(0, (Number(container.scrollHeight) || 0) - (Number(container.clientHeight) || 0));
        if (maxTop === 0 && !retried) {
            /* 刚插进 DOM 还没排版：稍后再试一次（只一次，不设轮询）。
             *   ★ 用 setTimeout 而不是 rAF：本仓实测某些环境（headless 单帧 dump）rAF 整体停摆，
             *     押在帧上就等于「某些环境里位置永远不恢复」—— O2 的浏览器读数就是这么逼出来的。 */
            if (!this._scrollMemoryRetryTimer) {
                this._scrollMemoryRetryTimer = setTimeout(() => {
                    this._scrollMemoryRetryTimer = null;
                    this._scrollMemoryRestore(chatId, container, true);
                }, 32);
            }
            return null;
        }
        const r = csmRestoreOf(this._scrollMemoryEnsure(), String(chatId || '').trim(), maxTop);
        if (r.mode === 'exact') {
            container.scrollTop = r.top;
            this._lastScrollTop = r.top;
            /* 记下「本次进入已按台账落位」：后面那条「首次加载所以贴底」的强制滚动
             *   必须让位，否则恢复完立刻被顶回底部（浏览器层实测 delta=5698 就是这么来的）。 */
            this._scrollMemoryRestoredChatId = String(chatId || '');
        } else {
            this._scrollMemoryRestoredChatId = '';
        }
        this._scrollMemoryVerdict = { face: r.face, top: r.top, maxTop: maxTop, reason: r.reason };
        /* 读数上屏：恢复到底走没走、走的是哪一档，元素自己带住（诊断与浏览器层都读它）。 */
        /* 对拍「想去的」与「实际落到的」：写 scrollTop 不等于真落到那儿
         *   （内容变短、图片未解码都可能让它落到别处）—— 这一读数就是给这种情况留的。 */
        const landed = Number(container.scrollTop) || 0;
        const took = csmVerdict(Number(r.top) || 0, landed, 2);
        try {
            if (container.dataset) {
                container.dataset.csmFace = String(r.face);
                container.dataset.csmTop = String(Math.round(Number(r.top) || 0));
                container.dataset.csmMax = String(Math.round(maxTop));
                container.dataset.csmLanded = String(Math.round(landed));
                container.dataset.csmTook = String(took.face);
            }
        } catch (_e) { /* 读数上屏失败不影响恢复 */ }
        return this._scrollMemoryVerdict;
    }
    /** 绑定滚动记账（每元素一次）。按毫秒节流 + 尾随一次落笔，不新增常驻定时器。 */
    /* 记账节流用**时间**而不是 rAF：本仓实测某些环境（单帧 dump 的 headless）rAF 会整体停摆，
     *   把记账押在帧上就等于「滚动时永远不记」。代价是节流粒度按毫秒算，不是按帧。 */
    bindScrollMemoryEvents(container = null) {
        const target = container || document.getElementById('chat-messages');
        if (!target || target._scrollMemoryBound) return false;
        target._scrollMemoryBound = true;
        target.addEventListener('scroll', () => {
            const now = Date.now();
            const last = Number(this._scrollMemoryLastAt) || 0;
            const flush = () => {
                this._scrollMemoryFlushTimer = null;
                const cid = String(target.dataset.chatId || this.app?.currentChat?.id || '');
                this._scrollMemoryRecord(cid, target);
            };
            if (now - last >= 120) {
                this._scrollMemoryLastAt = now;
                flush();
                return;
            }
            /* 尾随一次：保证「停下不动」之后最后那个位置也记到（否则记的永远是节流窗口里的旧值） */
            if (this._scrollMemoryFlushTimer) return;
            this._scrollMemoryFlushTimer = setTimeout(flush, 160);
        }, { passive: true });
        return true;
    }

    bindEvents() {
        const currentView = this.getCurrentWechatView();
        const input = currentView.querySelector('#chat-input');
        bindEditBuffer(this.app.storage, 'wechatApp', 'chat:' + this.app.currentChat?.id, input);
        /* [R25-O2] 位置恢复接在同一个「DOM 已就位」的时机上（与草稿同一处，别的地方会早于排版）。
         *   顺序：先绑记账再恢复 —— 否则恢复触发的 scroll 事件不会被记下来。 */
        const _scrollBox = currentView.querySelector('#chat-messages') || document.getElementById('chat-messages');
        if (_scrollBox && this.app.currentChat) {
            this.bindScrollMemoryEvents(_scrollBox);
            this._scrollMemoryRestore(this.app.currentChat.id, _scrollBox);
        }
        const sendBtn = currentView.querySelector('#send-btn');
        const query = (selector) => currentView.querySelector(selector);
        const queryAll = (selector) => currentView.querySelectorAll(selector);

        if (this._isMessageSelectionActiveForCurrentChat()) {
            this._syncSelectedMessageIdsWithData(this.app.currentChat?.id);
            this._syncMessageSelectionBar();
        }

        // 📱 输入框聚焦：用户正在编辑，立即打断自动回复倒计时
        input?.addEventListener('focus', () => {
            clearTimeout(this.batchTimer);
            this.hideTypingStatus();
            this._syncChatSendButton(input);

            if (window.innerWidth <= 500) {
                document.body.classList.add('phone-input-active');

                // 滚动消息到底部
                setTimeout(() => {
                    const messagesDiv = document.getElementById('chat-messages');
                    if (messagesDiv) {
                        messagesDiv.scrollTop = messagesDiv.scrollHeight;
                    }
                }, 300);
            }
        });

        // 📱 输入框失焦：仅在空文本 + 有待回复会话 + 面板关闭时，启动6秒倒计时
        input?.addEventListener('blur', () => {
            const restartPendingTimerIfNeeded = () => {
                const currentInput = document.getElementById('chat-input');
                const trimmedText = String(currentInput?.value || '').trim();
                const canRestart = trimmedText === ''
                    && this._hasPendingChat()
                    && !this.showEmoji
                    && !this.showMore;
                if (!canRestart) return;
                this._restartPendingTimerIfNeeded(this.app.currentChat?.id);
            };

            if (window.innerWidth <= 500) {
                setTimeout(() => {
                    const currentInput = document.getElementById('chat-input');
                    if (document.activeElement !== currentInput) {
                        document.body.classList.remove('phone-input-active');
                        restartPendingTimerIfNeeded();
                        this._syncChatSendButton(currentInput);
                    }
                }, 100);
            } else {
                document.body.classList.remove('phone-input-active');
                restartPendingTimerIfNeeded();
                this._syncChatSendButton(input);
            }
        });

        // 📱 输入中：有字就打断等待；删空时若仍在 focus，保持安静等待 blur 再决定
        input?.addEventListener('input', (e) => {
            this.inputText = e.target.value;
            /* [v18 · 生产方接线] 记录打字节奏时间戳：发送时用它与发送时刻的差
             *   估算「犹豫时长」，再交给演化管线生产方判定这条悬念要不要落进记忆。
             *   只记时间，不改变任何发送行为。 */
            this._lastTypingAt = Date.now();
            /* [v18 · 业务引擎接入] 智能回复气泡预测：草稿内容变了就重算三档气泡。
             *   这是 smart-reply-predictive-chips 的唯一真实消费方（此前全仓零调用）。
             *   引擎抛错只记读数，不影响输入。 */
            try {
                const dh = window.VirtualPhone?._domainHandle;
                if (dh && typeof dh.predictReplyChips === 'function') {
                    this._replyChips = dh.predictReplyChips(e.target.value, 'neutral');
                }
                /* 输入法热词候选：另一个引擎，跟着同一个输入事件走（不同引擎不同产出） */
                if (dh && typeof dh.onSlangPredict === 'function') {
                    this._slangCandidates = dh.onSlangPredict(e.target.value, {});
                }
            } catch (_e) { /* 引擎故障不影响输入 */ }
            if (this.activeQuickReplyKey !== 'time') {
                currentView.querySelectorAll('.quick-reply-live-text').forEach(el => {
                    const text = String(e.target.value || '').trim();
                    el.textContent = text || this._getQuickReplyInputPlaceholder();
                });
            }
            this._syncChatSendButton(e.target);
            const text = e.target.value.trim();

            if (text !== '') {
                clearTimeout(this.batchTimer);
                this.hideTypingStatus();
                return;
            }

            if (document.activeElement === e.target) {
                // 用户仍在输入框内编辑（包括删空），不立即触发等待倒计时
                return;
            }
        });

        // 发送按钮 - 智能连发 / 中断发送 / 重试
        // 🔥 终极防抖与多端兼容：彻底解决窄屏失效和连击跳过倒计时问题
        let isHandlingSend = false;
        const executeSend = (e) => {
            if (e) e.preventDefault();
            if (isHandlingSend) return;
            if (Date.now() < Number(this._suppressEmptySendUntil || 0)) return;
            isHandlingSend = true;
            const currentInput = query('#chat-input') || input;
            const currentSendBtn = query('#send-btn') || sendBtn;
            const sendMode = String(currentSendBtn?.dataset.mode || '').trim();
            if (String(currentInput?.value || '').trim() === '' && sendMode !== 'send' && sendMode !== 'stop') {
                this.showMore = !this.showMore;
                this.showEmoji = false;
                this.showQuickReplies = false;
                this._setCustomEmojiSelectionMode(false);
                this.app.render();
            } else {
                if (String(currentInput?.value || '').trim() === '' && sendMode === 'send') {
                    this.showMore = false;
                    this.showEmoji = false;
                    this.showQuickReplies = false;
                    this._setCustomEmojiSelectionMode(false);
                }
                /* [v18 · 业务引擎接入] 真实发送动作 = 两个引擎的真实触发点：
                 *   retro-haptic-acoustic-synthesizer 的 playSendWhoosh（发送音效+上扬触感）
                 *   haptic-spatial-audio-feedback-engine 的发送触感。
                 *   放在 handleSendClick **之前**：发送失败时用户仍能听到/感到反馈。 */
                try {
                    window.VirtualPhone?._domainHandle?.onMessageSent?.();
                } catch (_e) { /* 引擎故障不影响发送 */ }
                this.handleSendClick(currentInput);
            }
            // 300毫秒防抖，防止触屏和鼠标事件同时触发导致跳过6秒等待
            setTimeout(() => { isHandlingSend = false; }, 300);
        };

        sendBtn?.addEventListener('touchstart', (e) => {
            e.preventDefault();  // 阻止 blur，保持键盘弹起
        }, { passive: false });

        sendBtn?.addEventListener('touchend', executeSend);

        sendBtn?.addEventListener('mousedown', (e) => {
            e.preventDefault();  // 阻止 blur
        });

        sendBtn?.addEventListener('click', executeSend);

        // Enter键 - 直接调用 handleSendClick
        input?.addEventListener('keypress', (e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                this.handleSendClick(input);
            }
        });

        // 🔥 重新生成按钮
        query('#regenerate-btn')?.addEventListener('click', () => {
            this.regenerateLastAIMessage();
        });

        // 🔥 取消引用按钮
        query('#cancel-quote-btn')?.addEventListener('click', () => {
            this.activeQuote = null;
            this.app.render();
        });

        /* [R28-EO8] 真跨 App 粘贴：**判**在 config/cross-app-clipboard.js（真比「这条从哪个入口来」
         *   与「要粘到哪个入口」，敏感内容默认不放行），**写**在 wechat-app（键只有一把）。
         *   本层只做最后一格：门控说不行就一个字都不往输入框里塞，并把内核那句原话显示出来。 */
        query('#clip-paste-btn')?.addEventListener('click', () => {
            const app = this.app;
            if (!app || typeof app.r22ClipPasteGate !== 'function') {
                this.app?.phoneShell?.showNotification?.('不能粘贴', '剪贴板门控没接上（这一层不自己判）');
                return;
            }
            const gate = app.r22ClipPasteGate('wechat-chat-input');
            if (!gate || gate.ok !== true) {
                this.app?.phoneShell?.showNotification?.('不能粘贴', (gate && (gate.line || gate.why)) || '剪贴板是空的');
                return;
            }
            const text = String(gate.text == null ? '' : gate.text);
            const input = document.getElementById('chat-input');
            if (!text || !input) {
                this.app?.phoneShell?.showNotification?.('不能粘贴', '这一条读出来是空的');
                return;
            }
            const cur = String(input.value || '');
            const at = (typeof input.selectionStart === 'number') ? input.selectionStart : cur.length;
            const end = (typeof input.selectionEnd === 'number') ? input.selectionEnd : at;
            input.value = cur.slice(0, at) + text + cur.slice(end);
            const caret = at + text.length;
            try { input.setSelectionRange(caret, caret); } catch (e) {}
            try { input.focus(); } catch (e) {}
            this.inputText = input.value;
            this.app?.phoneShell?.showNotification?.('已粘贴', gate.line || '');
        });
        // 快捷回复按钮
        query('#quick-reply-btn')?.addEventListener('click', () => {
            this.showQuickReplies = !this.showQuickReplies;
            if (this.showQuickReplies && !this.activeQuickReplyKey) {
                this.activeQuickReplyKey = 'image';
            } else if (!this.showQuickReplies) {
                this.activeQuickReplyKey = '';
                this.quickReplyTimeText = '';
            }
            if (this.showEmoji) this._setCustomEmojiSelectionMode(false);
            this.showEmoji = false;
            this.showMore = false;
            this.app.render();
        });

        // 🔥 表情按钮
        query('#emoji-btn')?.addEventListener('click', () => {
            if (this.showEmoji) {
                this._setCustomEmojiSelectionMode(false);
            }
            this.showEmoji = !this.showEmoji;
            this.showMore = false;
            this.showQuickReplies = false;
            this.app.render();
        });

        bindVoiceInputButton.call(this, query);

        queryAll('.quick-reply-item').forEach(item => {
            item.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                const key = item.dataset.quickKey || '';
                this._activateQuickReply(key);
            });
        });

        bindQuickReplyButtons.call(this, query);

        queryAll('.quick-time-option').forEach(option => {
            option.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                this._handleQuickReplyTimeOption(option);
            });
        });
        if (this.showQuickReplies && this.activeQuickReplyKey === 'time') {
            queryAll('.quick-time-column').forEach(column => {
                column.addEventListener('scroll', () => {
                    this._handleQuickReplyTimeColumnScroll(column);
                }, { passive: true });
            });
            setTimeout(() => this._scrollQuickReplyTimeSelectionIntoView(), 0);
        }

        // 选择表情
        queryAll('.emoji-item').forEach(item => {
            item.addEventListener('click', () => {
                const emoji = item.dataset.emoji;
                if (!emoji) return;
                const currentInput = query('#chat-input') || document.getElementById('chat-input');
                const source = String(this.inputText || '');
                const start = currentInput && Number.isInteger(currentInput.selectionStart)
                    ? currentInput.selectionStart
                    : source.length;
                const end = currentInput && Number.isInteger(currentInput.selectionEnd)
                    ? currentInput.selectionEnd
                    : start;
                const insertStart = Math.max(0, Math.min(source.length, start));
                const insertEnd = Math.max(insertStart, Math.min(source.length, end));
                this.inputText = `${source.slice(0, insertStart)}${emoji}${source.slice(insertEnd)}`;
                this._closeEmojiPanelAndRestoreInputCaret(insertStart + String(emoji).length);
            });
        });

        // 更多功能
        queryAll('.more-item').forEach(item => {
            item.addEventListener('click', () => {
                const action = item.dataset.action;
                this.handleMoreAction(action);
            });
        });

        // 🔥 点击消息区域空白处，收起功能面板和表情面板
        const messagesDiv = query('#chat-messages');
        messagesDiv?.addEventListener('click', (e) => {
            if (this._isMessageSelectionActiveForCurrentChat()) return;
            // 只有点击空白区域才收起（不是点击消息气泡）
            if (this.showMore || this.showEmoji || this.showQuickReplies) {
                this._collapseTransientInputPanels({ render: true });
            }
        });

        currentView.addEventListener('click', (e) => {
            if (!(this.showMore || this.showEmoji || this.showQuickReplies)) return;
            const target = e.target;
            if (target?.closest?.('.chat-input-area')) return;
            if (target?.closest?.('.wechat-time-marker-menu')) return;
            this._collapseTransientInputPanels({ render: true });
        });

        // 🔥 新增：相册上传处理
        const handleImageFile = async (e) => {
            const file = e.target.files[0];
            if (!file) return;
            e.target.value = ''; // 清空input，允许重复选择同一文件

            try {
                this.app.phoneShell.showNotification('处理中', '正在上传图片...', '⏳');
                const compressedBase64 = await this.compressChatImage(file);
                await this.sendImageMessageFromDataUrl(compressedBase64, 'phone_chatimg');
            } catch (err) {
                console.error('图片处理失败:', err);
                this.app.phoneShell.showNotification('错误', '图片处理失败', '❌');
            }
        };

        query('#photo-upload-input')?.addEventListener('change', handleImageFile);
        query('#camera-upload-input')?.addEventListener('change', handleImageFile);
        queryAll('.wechat-image-source-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                this.hideImageSourceSheet();
                const source = String(btn.dataset.source || '');
                if (source === 'camera') this.takePhoto();
                else this.selectPhoto();
            });
        });

        // 🔥 新增：表情标签切换
        query('.wechat-emoji-manage-trigger')?.addEventListener('click', (event) => {
            event.preventDefault();
            event.stopPropagation();
            if (this.emojiTab !== 'custom') {
                this.emojiTab = 'custom';
                this.customEmojiManageMenuOpen = true;
                this.app.render();
                return;
            }
            const trigger = event.currentTarget;
            const menu = query('.wechat-emoji-manage-menu');
            if (!menu) return;
            const isOpen = menu.classList.toggle('is-open');
            this.customEmojiManageMenuOpen = isOpen;
            menu.setAttribute('aria-hidden', isOpen ? 'false' : 'true');
            trigger.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
        });

        queryAll('.emoji-tab').forEach(tab => {
            const activateTab = () => {
                const nextTab = String(tab.dataset.tab || '').trim();
                if (!['default', 'custom'].includes(nextTab) || nextTab === this.emojiTab) return;
                this.emojiTab = nextTab;
                if (this.emojiTab !== 'custom') {
                    this._setCustomEmojiSelectionMode(false);
                    this.customEmojiManageMenuOpen = false;
                }
                this.app.render();
            };
            tab.addEventListener('click', activateTab);
            tab.addEventListener('keydown', (event) => {
                if (event.key !== 'Enter' && event.key !== ' ') return;
                event.preventDefault();
                activateTab();
            });
        });

        // 🔥 新增：添加自定义表情
        query('#add-custom-emoji')?.addEventListener('click', () => {
            this.showAddCustomEmojiDialog();
        });

        query('#toggle-custom-emoji-manage')?.addEventListener('click', () => {
            this.customEmojiManageMenuOpen = false;
            this._setCustomEmojiSelectionMode(!this.customEmojiSelectionMode);
            this.app.render();
        });

        query('#select-all-custom-emoji')?.addEventListener('click', () => {
            this._toggleSelectAllCustomEmojis();
            this.app.render();
        });

        query('#delete-selected-custom-emoji')?.addEventListener('click', async () => {
            if (!this.customEmojiSelectionMode) return;
            this.customEmojiManageMenuOpen = false;
            await this._deleteCustomEmojiSet(Array.from(this.selectedCustomEmojiIds), { clearAll: false });
        });

        query('#clear-custom-emoji-all')?.addEventListener('click', async () => {
            const ids = (this.app.wechatData.getCustomEmojis() || []).map(emoji => String(emoji?.id || '').trim()).filter(Boolean);
            this.customEmojiManageMenuOpen = false;
            await this._deleteCustomEmojiSet(ids, { clearAll: true });
        });

        // 🔥 新增：选择自定义表情
        queryAll('.custom-emoji-item').forEach(item => {
            this._bindCustomEmojiImageRecovery(item);
            let longPressTimer = null;
            let suppressClick = false;
            const clearLongPressTimer = () => {
                if (longPressTimer) {
                    clearTimeout(longPressTimer);
                    longPressTimer = null;
                }
            };
            const startManageGesture = () => {
                if (this.customEmojiSelectionMode) return;
                clearLongPressTimer();
                suppressClick = false;
                longPressTimer = setTimeout(() => {
                    const emojiId = item.dataset.emojiId;
                    suppressClick = true;
                    this.manageCustomEmoji(emojiId);
                }, 520);
            };

            item.addEventListener('pointerdown', startManageGesture);
            item.addEventListener('pointerup', clearLongPressTimer);
            item.addEventListener('pointerleave', clearLongPressTimer);
            item.addEventListener('pointercancel', clearLongPressTimer);
            item.addEventListener('contextmenu', (e) => {
                e.preventDefault();
                if (this.customEmojiSelectionMode) return;
                clearLongPressTimer();
                suppressClick = true;
                this.manageCustomEmoji(item.dataset.emojiId);
            });
            item.addEventListener('click', () => {
                if (suppressClick) {
                    suppressClick = false;
                    return;
                }
                const emojiId = item.dataset.emojiId;
                if (this.customEmojiSelectionMode) {
                    this._toggleCustomEmojiSelection(emojiId);
                    this.app.render();
                    return;
                }
                if (item.classList.contains('is-broken')) {
                    this.app.phoneShell.showNotification('表情图片失效', '请长按删除后重新添加', '⚠️');
                    return;
                }
                const emoji = this.app.wechatData.getCustomEmoji(emojiId);
                if (emoji) {
                    const imageUrl = String(emoji.image || '').trim();
                    if (imageUrl) {
                        const currentInput = query('#chat-input') || document.getElementById('chat-input');
                        const caretPos = currentInput && Number.isInteger(currentInput.selectionStart)
                            ? currentInput.selectionStart
                            : String(this.inputText || '').length;
                        this.app.wechatData.addMessage(this.app.currentChat.id, {
                            from: 'me',
                            type: 'image',
                            content: imageUrl,
                            customEmojiId: emoji.id,
                            customEmojiName: String(emoji.name || '').trim(),
                            customEmojiDescription: String(emoji.description || emoji.name || '').trim(),
                            avatar: this.app.wechatData.getUserInfo().avatar,
                            ...(this._shouldUseRealTimeForOnlineChat() ? this._buildWechatRealTimeFields() : {})
                        });

                        this._finishImmediateMediaSend(this.app.currentChat.id, caretPos);
                        return;
                    }

                    // 兼容旧数据：若图片字段为空，退回文本占位插入
                    const token = `[${emoji.name}]`;
                    const currentInput = query('#chat-input') || document.getElementById('chat-input');
                    const source = String(this.inputText || '');
                    const start = currentInput && Number.isInteger(currentInput.selectionStart)
                        ? currentInput.selectionStart
                        : source.length;
                    const end = currentInput && Number.isInteger(currentInput.selectionEnd)
                        ? currentInput.selectionEnd
                        : start;
                    const insertStart = Math.max(0, Math.min(source.length, start));
                    const insertEnd = Math.max(insertStart, Math.min(source.length, end));
                    this.inputText = `${source.slice(0, insertStart)}${token}${source.slice(insertEnd)}`;
                    this._closeEmojiPanelAndRestoreInputCaret(insertStart + token.length);
                }
            });
        });

        // 🔥 绑定红包/转账气泡点击事件
        this.bindSpecialMessageEvents();
        this.bindInnerThoughtEvents();

        // 消息列表会局部替换节点，头像点击必须委托给稳定容器。
        const avatarMessagesDiv = query('#chat-messages') || document.getElementById('chat-messages');
        if (avatarMessagesDiv && !avatarMessagesDiv._profileAvatarEventBound) {
            avatarMessagesDiv._profileAvatarEventBound = true;
            avatarMessagesDiv.addEventListener('click', (e) => {
                const avatar = e.target.closest?.('.message-avatar');
                if (!avatar || !avatarMessagesDiv.contains(avatar)) return;
                if (this._isMessageSelectionActiveForCurrentChat()) return;

                const message = avatar.closest('.chat-message');
                if (!message || message.classList.contains('message-right')) return;

                e.stopImmediatePropagation();
                const currentChat = this.app.currentChat;
                const senderName = currentChat?.type === 'group'
                    ? String(message.querySelector('.message-sender')?.textContent || '').trim()
                    : '';
                const senderContact = senderName
                    ? (this.app.wechatData.getContactByName?.(senderName)
                        || this.app.wechatData.findContactByNameLoose?.(senderName, { includeChats: false }))
                    : null;

                if (!senderContact?.id && currentChat?.type === 'group' && senderName) {
                    this.app.contactsView?.showEditGroupMemberPage?.(currentChat.id, senderName);
                    return;
                }

                const targetChat = senderContact?.id
                    ? { ...currentChat, contactId: senderContact.id, name: senderContact.name }
                    : currentChat;
                this.showAvatarSettings(targetChat);
            });
        }

        // 滚动到底部（首次加载时）
        this.scrollToBottomIfNeeded(true);

        // 🔧 绑定消息气泡长按/点击事件
        this.bindMessageLongPressEvents();
        this.bindManualTimeMarkerEvents();
        this.bindMessageSelectionEvents();
        /* [R14-O7] 「查看更早的消息」入口的委托绑定（首屏也有这条路径）。 */
        this.bindLoadEarlierEvents();

        // 🔊 语音气泡点击播放逻辑
        const voiceMessagesDiv = document.getElementById('chat-messages');
        if (voiceMessagesDiv && !voiceMessagesDiv._voiceEventBound) {
            voiceMessagesDiv._voiceEventBound = true;
            voiceMessagesDiv.addEventListener('click', async (e) => {
                if (this._isMessageSelectionActiveForCurrentChat()) return;
                const bubble = e.target.closest('.voice-bubble-playable');
                if (!bubble) return;

                const ttsManager = window.VirtualPhone?.ttsManager;

                if (!ttsManager) {
                    this.app.phoneShell.showNotification('提示', 'TTS 管理器未初始化', '⚠️');
                    return;
                }

                const textToSpeak = bubble.dataset.text;
                if (!textToSpeak) return;

                // 如果点击正在播放的音频，则停止
                if (this.currentPlayingMsgId === bubble.id && !this.audioPlayer.paused) {
                    this.audioPlayer.pause();
                    this.audioPlayer.currentTime = 0;
                    bubble.classList.remove('voice-playing');
                    bubble.style.opacity = '1';
                    return;
                }

                // 动态判定发送者音色；自己的语音优先使用个人资料中的专属配置。
                const userVoice = this._resolveWechatUserVoice();
                let finalVoice = userVoice.voice;
                let finalProvider = userVoice.provider;
                const msgNode = bubble.closest('.chat-message');
                const isMe = msgNode && msgNode.classList.contains('message-right');

                if (!isMe) {
                    // 如果是对方发来的，必须找对方的专属音色
                    let senderName = this.app.currentChat.name;
                    // 如果是群聊，找具体的发送者名字
                    const senderEl = msgNode.querySelector('.message-sender');
                    if (senderEl) senderName = senderEl.innerText;

                    const { voice, provider } = this._resolveWechatBoundVoiceByName(senderName, { allowGenderFallback: true });
                    if (voice) {
                        finalVoice = voice;
                        finalProvider = provider || finalProvider;
                        this._clearMissingBoundVoiceWarn(senderName, { scene: 'chat' });
                    } else {
                        // 没有绑定音色且兜底音色也未配置时才拦截
                        this._notifyMissingBoundVoiceOnce(senderName, { scene: 'chat' });
                        return; // 中止播放
                    }
                }
                const voice = finalVoice;
                const provider = finalProvider;
                const messageId = String(bubble.id || '').replace(/^voice-bubble-/, '');
                const cacheKey = this._buildWechatTtsCacheKey({
                    messageId,
                    provider,
                    voice,
                    text: textToSpeak
                });

                try {
                    bubble.style.opacity = '0.5'; // 加载中视觉反馈
                    // 停止之前正在播放的气泡动画
                    if (this.currentPlayingMsgId) {
                        const prevBubble = document.getElementById(this.currentPlayingMsgId);
                        if (prevBubble) prevBubble.classList.remove('voice-playing');
                    }
                    let blobUrl = this._wechatTtsCache.get(cacheKey) || '';
                    if (blobUrl) {
                        this._touchWechatTtsCacheKey(cacheKey);
                    } else {
                        blobUrl = await ttsManager.requestTTS(textToSpeak, { provider: provider || undefined, voice: voice || undefined });
                        this._storeWechatTtsCache(cacheKey, blobUrl);
                    }

                    // 播放音频
                    this.audioPlayer.src = blobUrl;
                    this.currentPlayingMsgId = bubble.id;

                    this.audioPlayer.onended = () => {
                        bubble.classList.remove('voice-playing');
                        bubble.style.opacity = '1';
                    };

                    await this.audioPlayer.play();
                    bubble.classList.add('voice-playing');
                    bubble.style.opacity = '1';

                } catch (error) {
                    console.error('TTS Error:', error);
                    bubble.classList.remove('voice-playing');
                    bubble.style.opacity = '1';
                    this.app.phoneShell.showNotification('语音播放失败', error.message, '❌');
                }
            });
        }

        if (this._hasPendingChat(this.app.currentChat?.id)) {
            this._restartPendingTimerIfNeeded(this.app.currentChat?.id);
        } else {
            this.hideTypingStatus();
        }
    }

    // 🔥 抽取为独立方法：绑定消息长按事件（性能优化版：事件委托）
    resumeAfterPanelOpen() {
        const chatId = String(this.app.currentChat?.id || '').trim();
        const currentView = this.getCurrentWechatView();
        if (!chatId || !currentView?.querySelector?.('.wechat-app')) return false;

        currentView.querySelectorAll('.message-action-menu, .wechat-time-marker-menu').forEach((menu) => {
            const oldBubble = menu.parentElement;
            menu.remove();
            if (oldBubble?.closest?.('.chat-message')) {
                oldBubble.style.removeProperty('overflow');
            }
        });
        if (typeof this._activeCloseMenu === 'function') {
            document.removeEventListener('click', this._activeCloseMenu);
            document.removeEventListener('touchend', this._activeCloseMenu);
            this._activeCloseMenu = null;
        }
        if (typeof this._activeTimeMarkerCloseMenu === 'function') {
            document.removeEventListener('click', this._activeTimeMarkerCloseMenu);
            document.removeEventListener('touchend', this._activeTimeMarkerCloseMenu);
            this._activeTimeMarkerCloseMenu = null;
        }

        const refreshed = this._refreshCurrentChatMessages({ keepScroll: true });
        const messagesDiv = this._getVisibleChatMessagesContainer(chatId);
        const chatRoom = currentView.querySelector('.chat-room');
        if (chatRoom) {
            const previousScrollTop = messagesDiv?.scrollTop;

            // 面板关闭时会缩成 0x0；重新匹配一次会话根类，刷新自定义 CSS 的 :has()、变量和伪元素贴图。
            chatRoom.classList.remove('chat-room');
            void chatRoom.offsetHeight;
            chatRoom.classList.add('chat-room');

            const inputArea = chatRoom.querySelector('.chat-input-area');
            if (inputArea) void inputArea.offsetHeight;
            if (messagesDiv && Number.isFinite(previousScrollTop)) {
                messagesDiv.scrollTop = previousScrollTop;
            }
        }
        if (messagesDiv) {
            // 读取布局会让移动端浏览器丢弃面板 width/height 为 0 时遗留的合成层缓存。
            void messagesDiv.offsetHeight;
            this.bindMessageLongPressEvents();
        }
        return refreshed;
    }

    bindMessageLongPressEvents() {
        const currentView = this.getCurrentWechatView();
        const messagesDiv = currentView?.querySelector('#chat-messages');
        if (!messagesDiv) return;
        const longPressBubbleSelector = '.message-text, .message-voice, .message-image-box, .message-redpacket, .message-transfer, .message-location, .message-call-record, .message-call-text, .message-sticker-box, .message-weibo-card, .message-wangxiang-task-card, .message-poker-card, .message-werewolf-card, .message-undercover-card, .message-music-card, .message-music-listen-card';
        const resolveMessageIndexFromElement = (msgElement) => {
            const messages = this.app?.wechatData?.getMessages?.(this.app?.currentChat?.id) || [];
            const domIndex = Number.parseInt(msgElement?.dataset?.messageIndex || '', 10);
            if (Number.isInteger(domIndex) && domIndex >= 0 && domIndex < messages.length) {
                return domIndex;
            }

            const messageId = String(msgElement?.dataset?.messageId || '').trim();
            if (messageId) {
                const indexById = messages.findIndex(msg => String(msg?.id || '').trim() === messageId);
                if (indexById !== -1) return indexById;
            }
            const allMessages = messagesDiv.querySelectorAll('.chat-message');
            return Array.from(allMessages).indexOf(msgElement);
        };

        // 🔥 性能核武器：确保整个聊天列表只绑定 1 次事件
        // 不再随消息数量增多而造成几何级卡顿！
        if (messagesDiv._longPressEventsBound) return;
        messagesDiv._longPressEventsBound = true;

        let pressTimer;
        let touchStartTarget = null;
        let touchStartX = 0;
        let touchStartY = 0;
        let longPressTriggered = false;

        // 📱 移动端长按 (事件委托到父容器)
        messagesDiv.addEventListener('touchstart', (e) => {
            if (this._isMessageSelectionActiveForCurrentChat()) return;
            const targetBubble = e.target.closest(longPressBubbleSelector);
            if (!targetBubble) return;

            const msgElement = e.target.closest('.chat-message');
            if (!msgElement) return;

            touchStartTarget = msgElement;
            longPressTriggered = false;
            const firstTouch = e.touches && e.touches[0] ? e.touches[0] : null;
            touchStartX = firstTouch ? Number(firstTouch.clientX) : 0;
            touchStartY = firstTouch ? Number(firstTouch.clientY) : 0;

            // 🌟 对图片消息阻止默认行为，防止浏览器弹出保存图片菜单
            if (e.target.closest('.message-image')) {
                e.preventDefault();
            }

            pressTimer = setTimeout(() => {
                const index = resolveMessageIndexFromElement(msgElement);
                if (index !== -1) {
                    longPressTriggered = true;
                    if (targetBubble.closest('.message-weibo-card')) {
                        this._suppressWeiboCardClickUntil = Date.now() + 800;
                    }
                    if (targetBubble.closest('.message-wangxiang-task-card')) {
                        this._suppressWangxiangCardClickUntil = Date.now() + 800;
                    }
                    if (targetBubble.closest('.message-poker-card')) {
                        this._suppressPokerCardClickUntil = Date.now() + 800;
                    }
                    if (targetBubble.closest('.message-werewolf-card')) {
                        this._suppressWerewolfCardClickUntil = Date.now() + 800;
                    }
                    if (targetBubble.closest('.message-undercover-card')) {
                        this._suppressUndercoverCardClickUntil = Date.now() + 800;
                    }
                    this.showMessageMenu(index);
                }
            }, 500);
        }, { passive: false });

        // 📱 滑动或松开时取消长按
        messagesDiv.addEventListener('touchend', (e) => {
            clearTimeout(pressTimer);
            if (longPressTriggered) {
                // 长按已触发时，阻断这次抬手产生的点击回流，避免菜单“闪现即消失”
                e.preventDefault();
                e.stopPropagation();
            }
            touchStartTarget = null;
            longPressTriggered = false;
        }, { passive: false });
        messagesDiv.addEventListener('touchmove', (e) => {
            if (!touchStartTarget) return;
            const currentTouch = e.touches && e.touches[0] ? e.touches[0] : null;
            if (!currentTouch) return;
            const dx = Math.abs(Number(currentTouch.clientX) - touchStartX);
            const dy = Math.abs(Number(currentTouch.clientY) - touchStartY);
            // 允许轻微抖动，避免手指微动就把长按取消
            if (dx > 10 || dy > 10) {
                clearTimeout(pressTimer);
                touchStartTarget = null;
                longPressTriggered = false;
            }
        }, { passive: true });
        messagesDiv.addEventListener('touchcancel', () => {
            clearTimeout(pressTimer);
            touchStartTarget = null;
            longPressTriggered = false;
        }, { passive: true });

        // 💻 桌面端右键
        messagesDiv.addEventListener('contextmenu', (e) => {
            if (this._isMessageSelectionActiveForCurrentChat()) return;
            const targetBubble = e.target.closest(longPressBubbleSelector);
            if (!targetBubble) return;

            const msgElement = e.target.closest('.chat-message');
            if (!msgElement) return;

            e.preventDefault();
            const index = resolveMessageIndexFromElement(msgElement);
            if (index !== -1) this.showMessageMenu(index);
        });

        // 💻 桌面端双击
        messagesDiv.addEventListener('dblclick', (e) => {
            if (this._isMessageSelectionActiveForCurrentChat()) return;
            const targetBubble = e.target.closest(longPressBubbleSelector);
            if (!targetBubble) return;

            const msgElement = e.target.closest('.chat-message');
            if (!msgElement) return;

            const index = resolveMessageIndexFromElement(msgElement);
            if (index !== -1) this.showMessageMenu(index);
        });
    }

    _bindWechatMenuAction(button, handler) {
        if (!button || typeof handler !== 'function') return;

        let activated = false;
        const activate = (event) => {
            if (event?.cancelable) event.preventDefault();
            event?.stopPropagation?.();
            event?.stopImmediatePropagation?.();
            if (activated) return;
            activated = true;
            handler(event);
        };

        button.addEventListener('click', activate);
        button.style.touchAction = 'manipulation';
        button.addEventListener('touchend', activate, { passive: false });
    }

    bindManualTimeMarkerEvents() {
        const currentView = this.getCurrentWechatView();
        const messagesDiv = currentView?.querySelector('#chat-messages');
        if (!messagesDiv || messagesDiv._manualTimeMarkerEventsBound) return;
        messagesDiv._manualTimeMarkerEventsBound = true;

        let pressTimer = null;
        let touchStartTarget = null;
        let touchStartX = 0;
        let touchStartY = 0;
        let longPressTriggered = false;

        const clearPress = () => {
            if (pressTimer) {
                clearTimeout(pressTimer);
                pressTimer = null;
            }
        };

        const resolveMarkerIndex = (markerEl) => {
            const messages = this.app?.wechatData?.getMessages?.(this.app?.currentChat?.id) || [];
            const messageId = String(markerEl?.dataset?.messageId || '').trim();
            if (messageId) {
                const indexById = messages.findIndex(msg => String(msg?.id || '').trim() === messageId);
                if (indexById !== -1) return indexById;
            }
            const domIndex = Number.parseInt(markerEl?.dataset?.messageIndex || '', 10);
            return Number.isInteger(domIndex) ? domIndex : -1;
        };

        const openMarkerMenu = (markerEl) => {
            const index = resolveMarkerIndex(markerEl);
            if (index < 0) return;
            const messages = this.app?.wechatData?.getMessages?.(this.app?.currentChat?.id) || [];
            const marker = messages[index];
            if (!marker || !(marker?.isTimeMarker === true || marker?.type === 'time_marker')) return;
            this.showManualTimeMarkerMenu(markerEl, index, String(marker?.id || '').trim());
        };

        messagesDiv.addEventListener('touchstart', (e) => {
            if (this._isMessageSelectionActiveForCurrentChat()) return;
            const markerEl = e.target.closest('.wechat-manual-time-marker');
            if (!markerEl) return;

            touchStartTarget = markerEl;
            longPressTriggered = false;
            const firstTouch = e.touches && e.touches[0] ? e.touches[0] : null;
            touchStartX = firstTouch ? Number(firstTouch.clientX) : 0;
            touchStartY = firstTouch ? Number(firstTouch.clientY) : 0;
            clearPress();
            pressTimer = setTimeout(() => {
                longPressTriggered = true;
                openMarkerMenu(markerEl);
            }, 500);
        }, { passive: true });

        messagesDiv.addEventListener('touchmove', (e) => {
            if (!touchStartTarget) return;
            const currentTouch = e.touches && e.touches[0] ? e.touches[0] : null;
            if (!currentTouch) return;
            const dx = Math.abs(Number(currentTouch.clientX) - touchStartX);
            const dy = Math.abs(Number(currentTouch.clientY) - touchStartY);
            if (dx > 10 || dy > 10) {
                clearPress();
                touchStartTarget = null;
                longPressTriggered = false;
            }
        }, { passive: true });

        messagesDiv.addEventListener('touchend', (e) => {
            clearPress();
            if (longPressTriggered) {
                e.preventDefault();
                e.stopPropagation();
            }
            touchStartTarget = null;
            longPressTriggered = false;
        }, { passive: false });

        messagesDiv.addEventListener('touchcancel', () => {
            clearPress();
            touchStartTarget = null;
            longPressTriggered = false;
        }, { passive: true });

        messagesDiv.addEventListener('contextmenu', (e) => {
            const markerEl = e.target.closest('.wechat-manual-time-marker');
            if (!markerEl) return;
            e.preventDefault();
            openMarkerMenu(markerEl);
        });

        messagesDiv.addEventListener('dblclick', (e) => {
            const markerEl = e.target.closest('.wechat-manual-time-marker');
            if (!markerEl) return;
            openMarkerMenu(markerEl);
        });
    }

    showManualTimeMarkerMenu(markerEl, messageIndex, messageId = '') {
        const currentView = this.getCurrentWechatView();
        if (!currentView || !markerEl) return;

        currentView.querySelectorAll('.message-action-menu, .wechat-time-marker-menu').forEach(menu => menu.remove());
        if (typeof this._activeCloseMenu === 'function') {
            document.removeEventListener('click', this._activeCloseMenu);
            document.removeEventListener('touchend', this._activeCloseMenu);
            this._activeCloseMenu = null;
        }
        if (typeof this._activeTimeMarkerCloseMenu === 'function') {
            document.removeEventListener('click', this._activeTimeMarkerCloseMenu);
            document.removeEventListener('touchend', this._activeTimeMarkerCloseMenu);
            this._activeTimeMarkerCloseMenu = null;
        }

        markerEl.style.position = 'relative';
        const menuEl = document.createElement('div');
        menuEl.className = 'wechat-time-marker-menu';
        menuEl.style.cssText = `
            position: absolute;
            left: 50%;
            bottom: 100%;
            transform: translateX(-50%);
            margin-bottom: 4px;
            z-index: 120;
        `;
        menuEl.innerHTML = `
            <div style="display:flex; background:rgba(255,255,255,0.92); backdrop-filter:blur(8px); -webkit-backdrop-filter:blur(8px); border-radius:4px; overflow:hidden; box-shadow:0 1px 4px rgba(0,0,0,0.12); white-space:nowrap;">
                <button class="wechat-time-marker-delete" type="button" style="background:transparent; color:#ff3b30; border:none; padding:5px 10px; font-size:11px; cursor:pointer;">删除时间推进</button>
            </div>
        `;
        markerEl.appendChild(menuEl);

        const cleanupMenu = () => {
            currentView.querySelectorAll('.wechat-time-marker-menu').forEach(menu => menu.remove());
            if (typeof this._activeTimeMarkerCloseMenu === 'function') {
                document.removeEventListener('click', this._activeTimeMarkerCloseMenu);
                document.removeEventListener('touchend', this._activeTimeMarkerCloseMenu);
                this._activeTimeMarkerCloseMenu = null;
            }
        };

        this._bindWechatMenuAction(menuEl.querySelector('.wechat-time-marker-delete'), () => {
            cleanupMenu();
            this.deleteManualTimeMarker(messageIndex, messageId);
        });

        setTimeout(() => {
            const openedAt = Date.now();
            const closeMenu = (evt) => {
                if (Date.now() - openedAt < 350) return;
                if (menuEl.contains(evt.target)) return;
                cleanupMenu();
            };
            this._activeTimeMarkerCloseMenu = closeMenu;
            document.addEventListener('click', closeMenu);
            document.addEventListener('touchend', closeMenu);
        }, 0);
    }

    // 🔥 发送按钮点击处理（抽取为独立方法，方便复用）
    async handleSendClick(input) {
        // 🔥 终极全局防抖：抵抗 DOM 重绘带来的闭合变量失效与幽灵点击中止
        const now = Date.now();
        if (now < Number(this._suppressEmptySendUntil || 0)) {
            return;
        }
        if (this._lastSendClickTime && now - this._lastSendClickTime < 600) {
            return;
        }
        this._lastSendClickTime = now;

        const targetChatId = String(this.app?.currentChat?.id || '').trim();  // 🔥 快照绑定：防止倒计时期间切换窗口导致串味
        if (!targetChatId) return;
        if (this._isBlockedSingleChat(this.app.currentChat)) {
            this._notifyBlockedChatSend(this.app.currentChat);
            return;
        }

        if (this.isSending && String(this._activeSendingChatId || '') === targetChatId) {
            this.abortSending();
            return;
        }

        const rawText = String(input.value || '').trim();
        const activeQuickKey = String(this.activeQuickReplyKey || '').trim();
        if (this.showQuickReplies && activeQuickKey && this._getQuickReplyConfig(activeQuickKey) && !rawText) {
            this.app.phoneShell.showNotification('提示', activeQuickKey === 'time' ? '请先输入目标时间' : '请先输入内容', '⚠️');
            return;
        }
        const text = this._resolveQuickReplySendText(rawText);

        if (this._handleManualTimeAdvance(input, text, targetChatId)) {
            this.resetTransientInputPanels();
            this.app.render();
            return;
        }

        // 🔥 组词保护：打开表情或 + 号面板时，空输入不触发“催更/重试/空提示”逻辑
        // 等用户关闭面板后，再按原有规则检查输入内容
        if (!text && (this.showEmoji || this.showMore)) {
            return;
        }

        if (text) {
            // 🔥 移动端：发送前先阻止页面滚动
            if (window.innerWidth <= 500) {
                document.body.classList.add('phone-input-active');
            }

            // 有文字：发送到屏幕，清空输入框，开始6秒倒计时
            const timeFields = this._shouldUseRealTimeForOnlineChat()
                ? this._buildWechatRealTimeFields()
                : {};
            const submittedText = input.value;
            /* [v18 · 生产方接线] 打字犹豫 → 演化管线：用户打了一段又大幅改动/删减才发出，
             *   正是「打了又删」这种潜台词物证。交一条给生产方，由它决定是否升级为悬念事实。
             *   全程 try 包裹：这条链挂了绝不能影响发送。 */
            try {
                const rt = window.VirtualPhone?.evolutionRuntime;
                const rawDraft = String(submittedText || '');
                const sentText = String(text || '');
                if (rt && typeof rt.onTypingHesitation === 'function'
                    && rawDraft.trim() && rawDraft !== sentText && rawDraft.length > sentText.length) {
                    const durSec = Math.max(0.5, ((Date.now() - Number(this._lastTypingAt || Date.now())) / 1000));
                    rt.onTypingHesitation(targetChatId, rawDraft, sentText, durSec);
                }
                delete this._lastTypingAt;
            } catch (_e) { /* 演化链失败不影响发送 */ }
            const message = {
                from: 'me', content: text, type: 'text', avatar: this.app.wechatData.getUserInfo().avatar,
                quote: this.activeQuote,  // 🔥 携带引用信息
                ...timeFields
            };
            const previousSubmission = this._pendingTextConfirmation;
            if (previousSubmission?.inFlight && previousSubmission.sessionId === this.app.storage?.currentConversationId
                && previousSubmission.chatId === targetChatId) return;
            const pendingMessage = previousSubmission
                && previousSubmission.sessionId === this.app.storage?.currentConversationId
                && previousSubmission.chatId === targetChatId
                ? this.app.wechatData.getMessages(targetChatId)?.find(item => item?.id === previousSubmission.id)
                : null;
            if (pendingMessage) {
                Object.assign(pendingMessage, message, { id: previousSubmission.id });
                this.app.wechatData._saveMessages(targetChatId);
                this.app.wechatData.saveData();
                message.id = previousSubmission.id;
                previousSubmission.inFlight = true;
            } else {
                this.app.wechatData.addMessage(targetChatId, message);
                this._pendingTextConfirmation = { sessionId: this.app.storage?.currentConversationId,
                    chatId: targetChatId, text: submittedText, id: message.id, inFlight: true };
            }
            const receipt = await confirmEditOwner(this.app.storage, this.app.wechatData._getMessageKey(targetChatId),
                (items) => Array.isArray(items) && items.some(item => item?.id === message.id && item.content === text));
            if (!receipt.saved) {
                if (this._pendingTextConfirmation?.id === message.id) this._pendingTextConfirmation.inFlight = false;
                this.app.phoneShell.showNotification('提示', '发送未确认，文字仍保留；请检查连接', '⚠️');
                return;
            }
            await input._rubyEditBuffer?.settle(receipt, submittedText);
            const completed = this._pendingTextConfirmation;
            if (completed?.id !== message.id || this.app.storage?.currentConversationId !== completed.sessionId
                || input.value !== submittedText || String(this.app?.currentChat?.id || '') !== targetChatId) {
                if (completed?.id === message.id) completed.inFlight = false;
                return;
            }
            this._pendingTextConfirmation = null;
            input.value = '';
            this.inputText = '';
            this._collapseTransientInputPanels({ render: false });
            this._syncChatSendButton(input);
            this.activeQuote = null;  // 🔥 发送后清空引用

            // 🔥 移除引用预览栏
            const quoteBar = document.querySelector('.active-quote-bar');
            if (quoteBar) quoteBar.remove();

            // 🔥 只更新消息列表，不重新渲染整个界面（防止键盘收回）
            const messagesDiv = this._getVisibleChatMessagesContainer(targetChatId);
            if (messagesDiv) {
                const messages = this.app.wechatData.getMessages(targetChatId);
                const userInfo = this.app.wechatData.getUserInfo();
                this.smartUpdateMessages(messages, userInfo, { chatId: targetChatId });
            }

            const didEnqueue = this._enqueuePendingChat(targetChatId, {
                shouldStartTimer: false,
                shouldShowStatus: false
            });
            if (!didEnqueue) {
                this._notifyOnlineModeRequired();
                return;
            }
            // 🔥 核心修复：发送后若输入框仍保持焦点（移动端连续输入），不进入倒计时
            if (document.activeElement === input) {
                clearTimeout(this.batchTimer);
                this.hideTypingStatus();
            } else {
                // 仅在输入框失焦时进入倒计时
                this._restartPendingTimerIfNeeded(targetChatId);
            }

        } else {
            // 输入框为空
            if (this._hasPendingChat()) {
                if (!this.isOnlineMode()) {
                    this._clearPendingStateForChat(targetChatId);
                    this._notifyOnlineModeRequired();
                    return;
                }

                // 还在6秒倒计时内：立刻触发AI（催更）
                this.triggerAI(targetChatId, { forceCurrentChat: true });
            } else {
                // 倒计时已结束，检查是否有历史消息可以重试
                const messages = this.app.wechatData.getMessages(this.app.currentChat.id);
                if (messages.length > 0) {
                    if (!this.isOnlineMode()) {
                        this._clearPendingStateForChat(targetChatId);
                        this._notifyOnlineModeRequired();
                        return;
                    }

                    // 有历史消息：强制触发重新请求（用于AI回复失败后重试）
                    const didEnqueue = this._enqueuePendingChat(targetChatId, {
                        shouldStartTimer: false,
                        shouldShowStatus: true
                    });
                    if (!didEnqueue) {
                        this._notifyOnlineModeRequired();
                        return;
                    }
                    this.triggerAI(targetChatId, { forceCurrentChat: true });
                } else {
                    // 完全没聊过，输入框又是空的
                    this.app.phoneShell.showNotification('提示', '请先输入内容', '⚠️');
                }
            }
        }
    }

    // 🔥 智能连发：触发AI回复
    async triggerAI(targetChatId = null, options = {}) {
        if (this._isFlushingPending) return;
        this._isFlushingPending = true;
        clearTimeout(this.batchTimer);

        try {
            const preferredChatId = String(targetChatId || this.app.currentChat?.id || '').trim();
            if (!this.isOnlineMode()) {
                if (preferredChatId) {
                    this._clearPendingStateForChat(preferredChatId);
                }
                this._notifyOnlineModeRequired();
                this.hideTypingStatus();  // 🔥 离线模式未发送，清除"等待回复"状态
                return;
            }

            const forceCurrentChat = options?.forceCurrentChat === true && !!preferredChatId;
            const chatIds = this._getPendingChatIdsOrdered(preferredChatId);
            if (chatIds.length === 0) return;

            for (const chatId of chatIds) {
                if (!this.pendingChatIds.has(chatId)) continue;
                const forceThisChat = forceCurrentChat && chatId === preferredChatId;
                if (!forceThisChat && !this._isPendingChatSendable(chatId)) continue;

                const messages = this.app.wechatData.getMessages(chatId);
                const userInfo = this.app.wechatData.getUserInfo?.() || {};
                const userName = String(userInfo?.name || '').trim();
                const isMyMessage = (msg) => {
                    const from = String(msg?.from || '').trim();
                    return from === 'me' || (!!userName && from === userName);
                };
                const isAssistantMessage = (msg) => {
                    if (!msg || isMyMessage(msg)) return false;
                    const from = String(msg?.from || '').trim().toLowerCase();
                    return from !== 'system';
                };

                // 仅提取“上一轮 AI 回复之后”的新用户输入，避免把上一轮用户消息重复送给模型
                let lastAssistantIndex = -1;
                for (let i = messages.length - 1; i >= 0; i--) {
                    if (isAssistantMessage(messages[i])) {
                        lastAssistantIndex = i;
                        break;
                    }
                }

                const pendingUserMessages = messages
                    .slice(lastAssistantIndex + 1)
                    .filter(m => isMyMessage(m));

                const combinedMessage = pendingUserMessages
                    .map(m => String(this._formatMessageContentForPrompt(m, this.app.wechatData.getChatList().find(c => c.id === chatId)) || '').trim())
                    .filter(Boolean)
                    .join('\n')
                    .trim();

                if (!combinedMessage) {
                    this._dequeuePendingChat(chatId);
                    continue;
                }
                const success = await this.sendToAI(combinedMessage, chatId, {
                    latestUserMessageIds: pendingUserMessages
                        .map(msg => String(msg?.id || '').trim())
                        .filter(Boolean)
                });

                if (success) {
                    this._dequeuePendingChat(chatId);
                    this.syncHeaderStatusDot(chatId);
                } else {
                    break;
                }
            }

            if (this.pendingChatIds.size > 0) {
                this._restartPendingTimerIfNeeded(this.app.currentChat?.id);
            }
        } finally {
            this._isFlushingPending = false;
        }
    }

    /**
     * [v4.88.0 · 第七批缝入] 从一段用户输入里取**话题键**。
     *   取最长的那一段（按标点切），超 8 字截断。刻意不用分词、不用词频：
     *   判据要能被用户复述（「你一直在说这个」），一分词就再也说不清这个键是哪来的。
     *   整段没有 4 字以上的段 ⇒ 交空串，让守卫**不动状态**（不猜）。
     * @param {string} text
     * @returns {string}
     */
    _topicKeyOf(text) {
        const segs = String(text || '')
            .split(/[\s，,。.！!？?；;：:、"“”'‘’（）()\[\]【】…—·]+/)
            .map((x) => x.trim())
            .filter((x) => x.length >= 4);
        if (!segs.length) return '';
        segs.sort((a, b) => b.length - a.length);
        return segs[0].slice(0, 8);
    }
    /**
     * [v4.88.0 · 第七批缝入] 话题沉醉守卫：推进一回合，必要时把硬话插到 user 之前。
     *
     *   状态按**会话**存（`this._saturation = { chatId, state, turn }`）：切了聊天就换段，
     *   否则 A 的话题连击会把 B 的第一句话按住。
     *
     *   三条纪律：
     *     · 判不出话题键 ⇒ 内核保证原样返回，这里也不动状态；
     *     · guard 只在**越线那一轮**注入一次，冷却期内不再注入（内核 hold 挡住）；
     *     · 注入块用 splice 插在**最后一条 user 之前**：它是「本回合怎么聊」的约束，
     *       跟在 user 后面会被当成对上一轮的注解。
     * @param {Array} messages
     * @param {string} chatId
     * @param {string} prompt
     * @returns {object} 本回合读数（排错用）
     */
    _applySaturationGuard(messages, chatId, prompt) {
        const sid = String(chatId || '');
        if (!this._saturation || this._saturation.chatId !== sid) {
            this._saturation = { chatId: sid, state: defaultSaturationState(), turn: 0 };
        }
        this._saturation.turn += 1;
        const next = advanceSaturation(this._saturation.state, this._topicKeyOf(prompt), this._saturation.turn);
        const inj = saturationInjection(next, next.guardTriggered === true);
        this._saturation.state = normalizeSaturationState(next);
        if (inj.block) {
            const at = Math.max(0, messages.length - 1);
            messages.splice(at, 0, { role: 'system', content: inj.block, name: 'SYSTEM (话题转回)', isPhoneMessage: true });
        }
        return {
            state: this._saturation.state.state, streak: this._saturation.state.streak,
            triggered: next.guardTriggered === true, hold: next.hold === true,
            budget: inj.budget, line: saturationLine(this._saturation.state)
        };
    }
    /**
     * [v4.88.0 · 第七批缝入] 一批回复上屏前的两道净化：先剥语音回声、再逐句去重。
     *
     *   为什么两件事必须**同一处、且按这个顺序**：
     *     · 回声剥离要看到 `<语音>` 块才知道哪几行是复述 —— 去重先跑会把语音块当独立句计账，
     *       随后被剥掉的散句白占一份配额，于是真正的重复句反而放行；
     *     · 去重必须**逐句**做且**跨消息**：一句拆成两条气泡，在界面上就是两条，
     *       单条内部去重一条也拦不住。
     *
     *   纪律：
     *     · 只动正文，不动特殊消息（转账 / 红包 —— 它们按类型渲染，正文常为空）；
     *     · 语音条本身（type==='voice'）不剥 —— 那就是「说过的话」的原件；
     *     · 去重态**每批一个**（就地 createDedupState，不挂实例）：
     *       上一轮说过的话这一轮再说在聊天里是正常的，跨轮去重会误杀寒暄；
     *     · 全被去重掉时**原样返回**（一轮不能空手而归）。
     * @param {Array} list
     * @returns {Array}
     */
    _purifyReplyBatch(list) {
        const arr = Array.isArray(list) ? list : [];
        if (!arr.length) return arr;
        const stripped = arr.map((item) => {
            if (!item || item.specialMessage) return item;
            if (item.type === 'voice') return item;
            const text = String(item.content || '');
            if (!text) return item;
            const r = stripVoiceEcho(text);
            if (!r.removed.length || !r.text) return item;
            return { ...item, content: r.text, echoRemoved: r.removed.length };
        });
        const state = createDedupState();
        const kept = [];
        for (const item of stripped) {
            if (!item || item.specialMessage) { kept.push(item); continue; }
            const content = String(item.content || '').trim();
            if (!content) { kept.push(item); continue; }
            const verdict = shouldEmitSentence(content, state);
            if (!verdict.emit) {
                /* 记下被哪一句挡下：排错时一眼看到，不必复现。 */
                kept.push({ ...item, dedupSkipped: verdict.reason, dedupAgainst: verdict.against });
                continue;
            }
            recordShownSentence(state, content);
            kept.push(item);
        }
        const survivors = kept.filter((x) => x && !x.dedupSkipped);
        if (!survivors.length) return arr;
        const alive = kept.filter((x) => x && (!x.dedupSkipped || x.specialMessage));
        return this._gateCompletionClaims(alive);
    }
    /**
     * [v4.88.0 · 第七批缝入] 第三道：完成断言过门。
     *
     *   三条判据（都由内核做，这里只备料）：
     *     · `status: 'succeeded'` —— 这一轮**确实拿到回复了**（否则一律降级成中性句）；
     *     · `runId` —— 本批唯一，回执不会被上一批冒充；
     *     · `receipt` —— 这一批里真带出来的东西：消息本身（message）永远算有；
     *       图片/视频 URL 算 file；带 `[定位]` 算 message；没有的就是没有。
     *   刻意建 receipt 而不用「全放行」：全放行等于这扇门白装。
     * @param {Array} list
     * @returns {Array}
     */
    _gateCompletionClaims(list) {
        const arr = Array.isArray(list) ? list : [];
        if (!arr.length) return arr;
        const runId = 'wf_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
        let demotedTotal = 0;
        const out = arr.map((item, i) => {
            if (!item || item.specialMessage) return item;
            const text = String(item.content || '');
            if (!text) return item;
            const receipt = { message: 'sent:' + i };
            if (/https?:\/\/[^\s]+\.(?:png|jpe?g|gif|webp|mp4)/i.test(text)) receipt.file = 'inline-url';
            if (/\[定位\]/.test(text)) receipt.message += '+loc';
            const r = guardCompletion(text, { status: 'succeeded', runId, receipt });
            if (!r.demoted) return item;
            demotedTotal += r.demoted;
            return { ...item, content: r.text, claimDemoted: r.demoted, claimRows: r.rows.filter((x) => x.kind === 'demoted') };
        });
        this._claimFace = {
            line: gateSummaryLine({ asserted: demotedTotal, evidenced: 0, demoted: demotedTotal }),
            demoted: demotedTotal, runId
        };
        return out;
    }
    async sendToAI(message, targetChatId = null, options = {}) {
        if (!this.isOnlineMode()) {
            return false;
        }

        // 🔥🔥🔥 优先使用传入的 targetChatId，否则使用当前聊天信息
        const savedChatId = targetChatId || this.app.currentChat?.id;
        const targetChat = this.app.wechatData.getChatList().find(c => c.id === savedChatId);
        const savedChatName = targetChat?.name || this.app.currentChat?.name;
        const savedChatAvatar = targetChat?.avatar || this.app.currentChat?.avatar;
        const savedChatType = targetChat?.type || this.app.currentChat?.type;
        
        // 🔥 修复1：在这里定义 isGroupChat 变量！
        const isGroupChat = savedChatType === 'group';

        if (!savedChatId) {
            console.error('❌ 无法获取当前聊天ID');
            return false;
        }
        if (!isGroupChat && this._isBlockedSingleChat(targetChat || this.app.currentChat)) {
            this._dequeuePendingChat(savedChatId);
            this.hideTypingStatus(savedChatId);
            this._notifyBlockedChatSend(targetChat || this.app.currentChat);
            return false;
        }

        let success = false;
        // [v2.9.0 缝合] 供 finally 回写滚动记忆摘要的本轮素材
        let _memRound = null;
        const isProactive = !!options.proactive;
        const responseBatchId = `${isProactive ? 'wechat_proactive' : 'wechat_ai'}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        this._resetAiReplyTimeCursor();
        this._aiReplyRequestStartedAt = Date.now();
        const useRealTimeTimeline = this._shouldUseRealTimeForOnlineChat(options);
        let proactiveStoryGapMinutes = 0;
        if (isProactive && !useRealTimeTimeline) {
            proactiveStoryGapMinutes = Math.max(0, Number.parseInt(options?.proactiveMeta?.elapsedMinutes, 10) || 0);
        }
        const consumeProactiveStoryGapMinutes = () => {
            const gap = proactiveStoryGapMinutes;
            proactiveStoryGapMinutes = 0;
            return gap;
        };

        // 🔥 设置发送状态
        this.isSending = true;
        this._activeSendingChatId = savedChatId;
        this.abortController = new AbortController();

        // 🔥 核心修复：不再全局重绘，避免闪烁与输入焦点丢失
        const isWechatActive = !!document.querySelector('.phone-view-current .wechat-app');
        const isViewingTargetChat = isWechatActive && this.app.currentChat && this.app.currentChat.id === savedChatId;
        if (isViewingTargetChat) {
            // 局部更新发送按钮为“停止”图标
            const sendBtn = document.getElementById('send-btn');
            if (sendBtn) {
                sendBtn.dataset.mode = 'stop';
                sendBtn.innerHTML = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><rect x="9" y="9" width="6" height="6"/></svg>';
                sendBtn.style.color = 'var(--rp34-js-red, #ff3b30)';
            }
        }

        // 🔥 显示正在输入状态
        this.showTypingStatus('正在输入', savedChatId);

        try {
            // 1️⃣ 获取上下文
            const context = window.SillyTavern?.getContext?.();
            if (!context) {
                throw new Error('无法获取酒馆上下文');
            }

            // 2️⃣ 获取完整聊天记录（酒馆历史 + 手机微信记录）
            const chatHistory = [];

            // 酒馆聊天记录
            if (context.chat && Array.isArray(context.chat)) {
                context.chat.forEach(msg => {
                    if (msg.mes && msg.mes.trim()) {
                        const speaker = msg.is_user ? (context.name1 || '用户') : (context.name2 || '角色');
                        let content = msg.mes || msg.content || '';
                        content = applyPhoneTagFilter(content, { storage: this.app?.storage || window.VirtualPhone?.storage });
                        content = content.replace(/<[^>]*>/g, '').replace(/\*.*?\*/g, '').trim().substring(0, 500);

                        if (content.trim()) {
                            chatHistory.push({
                                speaker: speaker,
                                message: content,
                                source: 'tavern'
                            });
                        }
                    }
                });
            }

            // 当前微信聊天记录 - 🔥 使用保存的 chatId
            const wechatMessages = this.app.wechatData.getMessages(savedChatId);
            wechatMessages.forEach(msg => {
                const speaker = msg.from === 'me'
                    ? (context.name1 || '用户')
                    : (context.name2 || savedChatName);

                chatHistory.push({
                    speaker: speaker,
                    message: msg.content || '',
                    source: 'wechat'
                });
            });

            // 🔥 检查是否已中断
            if (this.abortController?.signal.aborted) {
                throw new Error('已中断发送');
            }

            // 3️⃣ 静默发送给AI
            // 直接调用，因为历史记录和系统提示词全在 buildMessagesArray 里处理了
            const aiResponse = await this.sendToAIHidden(message, context, null, this.abortController?.signal, savedChatId, options);

            // 🔥 检查是否已中断
            if (this.abortController?.signal.aborted) {
                throw new Error('已中断发送');
            }

            const sourceTavernChatId = String(options?.sourceTavernChatId || '').trim();
            if (sourceTavernChatId) {
                const currentTavernChatId = this._getCurrentTavernChatId();
                if (currentTavernChatId !== sourceTavernChatId) {
                    console.warn('[微信线上主动触发] 会话已切换，丢弃过期返回结果:', {
                        sourceTavernChatId,
                        currentTavernChatId,
                        targetChatId: savedChatId
                    });
                    return false;
                }
            }

            const momentsIngestResult = this.app.wechatData.ingestMomentsFromChatResponse?.(aiResponse, {
                batchId: responseBatchId,
                sourceChatId: savedChatId,
                markUnread: true
            }) || { cleanedText: String(aiResponse || ''), addedCount: 0 };
            const aiResponseWithoutMoments = momentsIngestResult.cleanedText;

            // 5️⃣ 解析AI回复（支持多窗口路由分发）
            let parsedMessages = []; // 属于当前打开窗口的消息
            let backgroundMessages = {}; // 属于后台其他窗口的消息 { "窗口名": [消息数组] }
            let backgroundGroupHints = {}; // 后台窗口的群聊提示 { "窗口名": true/false }

            let aiRawText = this._extractWechatTagPayloadOrSelf(aiResponseWithoutMoments);
            const wangxiangTaskTokens = tokenizeWangxiangTaskTags(aiRawText, {
                tokenPrefix: 'ST_PHONE_ONLINE_WANGXIANG_TASK',
                idPrefix: 'wechat-invitation',
                source: 'wechat_online'
            });
            aiRawText = wangxiangTaskTokens.text;
            
            let triggerOffline = false;
            const isWechatInteropModeEnabledForOfflineTransfer = () => {
                const storage = window.VirtualPhone?.storage;
                if (!storage) return false;
                const interopKey = this.app?.wechatData?.getOnlineModeStorageKey?.(context) || 'wechat_online_mode';
                const onlineOnlyKey = this.app?.wechatData?.getOnlineOnlyModeStorageKey?.(context) || 'wechat_online_only_mode';
                const isEnabled = (key) => {
                    const val = storage.get(key);
                    return val === true || val === 'true' || val === 1;
                };
                return isEnabled(interopKey) && !isEnabled(onlineOnlyKey);
            };
            const hasOfflineTransferTag = (value = '') => /\[转线下\]/.test(String(value || ''));
            const stripOfflineTransferTag = (value = '') => String(value || '').replace(/\[转线下\]/g, '').trim();
            const messageHasOfflineTransferTag = (message) => hasOfflineTransferTag(message?.content) || hasOfflineTransferTag(message?.specialMessage?.content);
            const stripOfflineTransferTagFromMessage = (message) => {
                if (!message) return message;
                const next = { ...message };
                if (typeof next.content === 'string') {
                    next.content = stripOfflineTransferTag(next.content);
                }
                if (next.specialMessage && typeof next.specialMessage.content === 'string') {
                    next.specialMessage = {
                        ...next.specialMessage,
                        content: stripOfflineTransferTag(next.specialMessage.content)
                    };
                }
                return next;
            };

            // 兼容联系人分隔符：---张三--- / ——张三—— / －－张三－－ 等
            aiRawText = aiRawText.replace(
                /^\s*(?:-{3,}|—{2,}|－{2,}|─{2,}|━{2,}|_{3,})\s*(.+?)\s*(?:-{3,}|—{2,}|－{2,}|─{2,}|━{2,}|_{3,})\s*$/gm,
                '---$1---'
            );

            const normalizeWechatWindowName = (name) => String(name || '')
                .trim()
                .replace(/\s+/g, '')
                .toLowerCase();
            const stripWechatSenderTimePrefix = (name) => String(name || '')
                .trim()
                .replace(/^(?:\[\s*[^\]\r\n]+?\s*\]|【\s*[^】\r\n]+?\s*】)\s*/, '')
                .trim();
            const normalizeWechatSingleName = (name) => normalizeWechatWindowName(name)
                .replace(/[（(][^（）()]*[）)]/g, '');
            const isSameWechatWindowName = (a, b) => {
                const left = normalizeWechatWindowName(a);
                const right = normalizeWechatWindowName(b);
                return !!left && !!right && left === right;
            };
            const isSameWechatSingleName = (a, b) => {
                const left = normalizeWechatSingleName(a);
                const right = normalizeWechatSingleName(b);
                return !!left && !!right && left === right;
            };
            const singleChatAliases = isGroupChat ? [] : this._collectSingleChatAliasesForFilter(targetChat || this.app.currentChat, context);
            const isAllowedSingleChatSender = (sender, expectedSender) => {
                const rawSender = stripWechatSenderTimePrefix(sender);
                const expected = String(expectedSender || '').trim();
                if (!rawSender) return true;
                const allowedNames = [expected, ...singleChatAliases]
                    .map(item => String(item || '').trim())
                    .filter(Boolean);
                return allowedNames.some(name => isSameWechatSingleName(rawSender, name));
            };
            const getAllowedSingleChatCommonGroup = (name) => {
                if (isGroupChat) return null;
                const targetKey = normalizeWechatWindowName(name);
                if (!targetKey) return null;
                const allChats = this.app.wechatData.getChatList();
                const currentSingleName = String(savedChatName || context.name2 || '').trim();
                const currentSingleKey = normalizeWechatSingleName(currentSingleName);
                return allChats.find((chat) => {
                    if (chat?.type !== 'group' || normalizeWechatWindowName(chat.name) !== targetKey) return false;
                    const members = this._collectGroupParticipantsForFilter(chat, context);
                    return members.some(member => normalizeWechatSingleName(member) === currentSingleKey);
                }) || null;
            };
            const filterSingleChatCommonGroupReplies = (messages = []) => {
                const expectedSender = String(savedChatName || context.name2 || '').trim();
                if (!expectedSender) return [];
                return (messages || [])
                    .map((message) => {
                        const rawSender = String(message?.sender || '').trim();
                        const content = String(message?.content || message?.specialMessage?.content || '').trim();
                        if (!content && !message?.specialMessage) return null;
                        if (this._isCurrentWechatUserName(rawSender)) {
                            return this._normalizeGeneratedUserReply({ ...message, content }, expectedSender);
                        }
                        if (!isAllowedSingleChatSender(rawSender, expectedSender)) {
                            console.warn('⚠️ [微信单聊] 已丢弃共同群聊里的非当前好友发言:', {
                                currentChat: expectedSender,
                                sender: rawSender,
                                aliases: singleChatAliases
                            });
                            return null;
                        }
                        return { ...message, sender: expectedSender, content };
                    })
                    .filter(Boolean);
            };
            const normalizeInlineSingleReply = (message) => {
                if (!message || isGroupChat) return message;
                if (this._isCurrentWechatUserName(message.sender)) {
                    return { ...message, sender: 'me', content: String(message.content || '').trim() };
                }
                const expectedSender = String(savedChatName || context.name2 || '').trim();
                if (!expectedSender) return message;

                const next = { ...message, sender: expectedSender };
                next.content = String(next.content || '').trim();
                return next;
            };
            const filterInlineSingleReply = (message) => {
                if (!message || isGroupChat) return message;
                const expectedSender = String(savedChatName || context.name2 || '').trim();
                const rawSender = stripWechatSenderTimePrefix(message.sender);
                const content = String(message.content || message.specialMessage?.content || '').trim();
                if (!content && !message.specialMessage) return null;
                if (this._isCurrentWechatUserName(rawSender)) {
                    return this._normalizeGeneratedUserReply({ ...message, content }, expectedSender || '当前单聊');
                }
                if (!expectedSender) return { ...message, content };
                if (!isAllowedSingleChatSender(rawSender, expectedSender)) {
                    console.warn('⚠️ [微信单聊] 已丢弃非当前好友发言:', {
                        currentChat: expectedSender,
                        sender: rawSender,
                        aliases: singleChatAliases
                    });
                    return null;
                }
                return { ...message, sender: expectedSender, content };
            };
            const currentGroupChat = targetChat || this.app.currentChat || { id: savedChatId, name: savedChatName, type: 'group' };
            const currentGroupParticipants = isGroupChat
                ? this._collectGroupParticipantsForFilter(currentGroupChat, context)
                : [];
            const keepLobbyGroupRepliesOnMismatch = isGroupChat && this._buildLobbySelection(context)?.isLobby;

            // 如果AI使用了跨聊天多开标签 <wechat> 或包含了 --- 分隔符
            if (aiRawText.includes('---')) {
                aiRawText = aiRawText.trim();
                const blocks = aiRawText.split(/(?=---.+---)/); // 按分隔符拆分块

                blocks.forEach(block => {
                    const headerMatch = block.match(/^---(.+?)---/);
                    if (headerMatch) {
                        const targetName = headerMatch[1].trim();
                        const isTargetCurrentChat = isGroupChat
                            ? isSameWechatWindowName(targetName, savedChatName)
                            : [savedChatName, ...singleChatAliases]
                                .some(alias => isSameWechatSingleName(targetName, alias));
                        let blockContent = block.replace(/^---.+---/, '').trim();
                        const blockDeclaredGroup = /(^|\n)\s*type[：:]\s*group\s*(?=\n|$)/i.test(blockContent);
                        blockContent = blockContent.replace(/^type[：:]\s*\S+\s*$/gmi, '');
                        blockContent = blockContent.replace(/^date[：:]\s*.+$/gmi, '');
                        const weiboTokenResult = this._extractWeiboNewsTokens(blockContent);
                        blockContent = weiboTokenResult.text;

                        const lines = blockContent.split('\n').map(l => l.trim()).filter(l => l);
                        const extractedMsgs = [];
                        let pendingSender = '';
                        let deferredQuote = null; // { sender: string, quote: {sender, content} }
                        const consumeDeferredQuote = (sender, quote) => {
                            if (quote || !deferredQuote) return quote;
                            const senderName = String(sender || '').trim();
                            const targetSender = String(deferredQuote.sender || '').trim();
                            const matched = !targetSender || senderName === targetSender;
                            const nextQuote = matched ? deferredQuote.quote : null;
                            deferredQuote = null; // 仅作用于下一条有效消息
                            return nextQuote || quote;
                        };

                        lines.forEach(line => {
                            if (this._isStandaloneWechatTimeLine(line)) {
                                pendingSender = '';
                                return;
                            }
                            line = this._stripLeadingWechatTimePrefix(line);
                            if (!line) return;
                            const senderOnlyMatch = /^([^:：]+)[：:]\s*$/.exec(line);
                            if (senderOnlyMatch) {
                                pendingSender = senderOnlyMatch[1].trim();
                                return;
                            }

                            const wangxiangTaskSpecial = wangxiangTaskTokens.tokenMap.get(line);
                            if (wangxiangTaskSpecial) {
                                extractedMsgs.push({
                                    sender: wangxiangTaskSpecial.sender || pendingSender || (isTargetCurrentChat ? (context.name2 || targetName) : targetName),
                                    content: wangxiangTaskSpecial.content,
                                    specialMessage: wangxiangTaskSpecial
                                });
                                pendingSender = '';
                                return;
                            }

                            const weiboSpecial = weiboTokenResult.tokenMap.get(line);
                            if (weiboSpecial) {
                                extractedMsgs.push({
                                    sender: pendingSender || (isTargetCurrentChat ? (context.name2 || targetName) : targetName),
                                    content: weiboSpecial.content || '[微博分享]',
                                    specialMessage: weiboSpecial
                                });
                                pendingSender = '';
                                return;
                            }

                            const quoteResult = this._extractLeadingQuote(line);
                            let quote = quoteResult.quote;
                            line = quoteResult.rest;
                            if (quote && !line) {
                                deferredQuote = { sender: '', quote };
                                pendingSender = '';
                                return;
                            }

                            const timedLine = this._parseTimedWechatSenderLine(line);
                            if (timedLine) {
                                quote = consumeDeferredQuote(timedLine.sender, quote);
                                extractedMsgs.push({ time: timedLine.time, sender: timedLine.sender, content: timedLine.content, quote });
                                pendingSender = '';
                                return;
                            }

                            // 🔥 格式2: 发送者: 「引用 xxx: 内容」回复 （引用在消息内容中）
                            const innerQuoteMatch = line.match(/^([^\[\]【】\r\n:：]{1,20})[:：]\s*(.+)$/);
                            if (innerQuoteMatch) {
                                const sender = innerQuoteMatch[1].trim();
                                const contentWithMaybeQuote = innerQuoteMatch[2].trim();
                                const innerQuoteResult = this._extractLeadingQuote(contentWithMaybeQuote);
                                if (innerQuoteResult.quote) quote = innerQuoteResult.quote;
                                const content = innerQuoteResult.rest;
                                if (quote && !content) {
                                    deferredQuote = { sender, quote };
                                    pendingSender = '';
                                    return;
                                }
                                quote = consumeDeferredQuote(sender, quote);
                                extractedMsgs.push({ sender, content, quote });
                                return; // 已处理，跳过后续匹配
                            }

                            const simpleMsgMatch = /^([^:：]+)[：:]\s*(.+)$/.exec(line);

                            if (simpleMsgMatch && simpleMsgMatch[1].length < 20) {
                                quote = consumeDeferredQuote(simpleMsgMatch[1].trim(), quote);
                                extractedMsgs.push({ sender: simpleMsgMatch[1].trim(), content: simpleMsgMatch[2].trim(), quote });
                            } else if (line) {
                                const fallbackSender = isTargetCurrentChat ? (context.name2 || targetName) : targetName;
                                quote = consumeDeferredQuote(fallbackSender, quote);
                                extractedMsgs.push({ sender: isTargetCurrentChat ? (context.name2 || targetName) : targetName, content: line, quote });
                            }
                            pendingSender = '';
                        });

                        // 分流：是当前窗口，还是后台窗口？
                        // 仅允许归一化后精确匹配，避免“群名包含好友名”导致串窗
                        const isCurrentChat = isTargetCurrentChat;
                        if (isCurrentChat) {
                            parsedMessages.push(...extractedMsgs);
                        } else {
                            if (!isGroupChat && !isProactive) {
                                const allowedCommonGroup = getAllowedSingleChatCommonGroup(targetName);
                                if (!allowedCommonGroup) {
                                    console.warn('⚠️ [微信单聊] 已丢弃非当前窗口输出:', {
                                        currentChat: savedChatName,
                                        targetName
                                    });
                                    return;
                                }
                                const groupMsgs = filterSingleChatCommonGroupReplies(extractedMsgs);
                                if (groupMsgs.length === 0) {
                                    console.warn('⚠️ [微信单聊] 共同群聊输出无有效当前好友发言，已跳过:', {
                                        currentChat: savedChatName,
                                        targetName
                                    });
                                    return;
                                }
                                if (!backgroundMessages[allowedCommonGroup.name]) backgroundMessages[allowedCommonGroup.name] = [];
                                backgroundMessages[allowedCommonGroup.name].push(...groupMsgs);
                                backgroundGroupHints[allowedCommonGroup.name] = true;
                                console.log('✅ [微信单聊] 已转发当前好友消息到共同群聊:', {
                                    currentChat: savedChatName,
                                    groupName: allowedCommonGroup.name,
                                    count: groupMsgs.length
                                });
                                return;
                            }
                            if (!backgroundMessages[targetName]) backgroundMessages[targetName] = [];
                            backgroundMessages[targetName].push(...extractedMsgs);
                            if (blockDeclaredGroup) {
                                backgroundGroupHints[targetName] = true;
                            } else if (backgroundGroupHints[targetName] === undefined) {
                                backgroundGroupHints[targetName] = false;
                            }
                        }
                    }
                });
            }

            // 修复：只有当既没有解析到当前窗口消息，也没有解析到任何后台消息时，才触发纯文本兜底
            // 防止 AI 只回复了后台好友时，后台消息被错误地当作纯文本塞进当前聊天窗口
            if (parsedMessages.length === 0 && Object.keys(backgroundMessages).length === 0) {
                // 兜底：提取纯文本作为当前窗口消息
                let fallbackText = this._stripWechatCommentWrapper(aiRawText).trim();
                if (!fallbackText) fallbackText = this._stripWechatCommentWrapper(aiRawText.split('---')[0]).trim();

                if (fallbackText) {
                    // 走原有的基础清理逻辑
                    fallbackText = fallbackText.replace(/^from[：:]\s*\S+\s*$/gmi, '');
                    fallbackText = fallbackText.replace(/^\[[0-9A-Za-z:：]+\]\s*/gm, '');
                    const weiboTokenResult = this._extractWeiboNewsTokens(fallbackText);
                    fallbackText = weiboTokenResult.text;
                    const lines = fallbackText.split('\n').map(l => l.trim()).filter(l => l);

                    const isGroupChat = this.app.currentChat?.type === 'group';
                    let pendingSender = '';
                    let deferredQuote = null; // { sender: string, quote: {sender, content} }
                    const consumeDeferredQuote = (sender, quote) => {
                        if (quote || !deferredQuote) return quote;
                        const senderName = String(sender || '').trim();
                        const targetSender = String(deferredQuote.sender || '').trim();
                        const matched = !targetSender || senderName === targetSender;
                        const nextQuote = matched ? deferredQuote.quote : null;
                        deferredQuote = null; // 仅作用于下一条有效消息
                        return nextQuote || quote;
                    };

                    lines.forEach(line => {
                        if (this._isStandaloneWechatTimeLine(line)) {
                            pendingSender = '';
                            return;
                        }
                        line = this._stripLeadingWechatTimePrefix(line);
                        if (!line) return;
                        const senderOnlyMatch = /^([^:：]+)[：:]\s*$/.exec(line);
                        if (senderOnlyMatch) {
                            pendingSender = senderOnlyMatch[1].trim();
                            return;
                        }

                        const wangxiangTaskSpecial = wangxiangTaskTokens.tokenMap.get(line);
                        if (wangxiangTaskSpecial) {
                            parsedMessages.push({
                                sender: wangxiangTaskSpecial.sender || pendingSender || (context.name2 || savedChatName),
                                content: wangxiangTaskSpecial.content,
                                specialMessage: wangxiangTaskSpecial
                            });
                            pendingSender = '';
                            return;
                        }

                        const weiboSpecial = weiboTokenResult.tokenMap.get(line);
                        if (weiboSpecial) {
                            parsedMessages.push({
                                sender: pendingSender || (context.name2 || savedChatName),
                                content: weiboSpecial.content || '[微博分享]',
                                specialMessage: weiboSpecial
                            });
                            pendingSender = '';
                            return;
                        }

                        const quoteResult = this._extractLeadingQuote(line);
                        let quote = quoteResult.quote;
                        line = quoteResult.rest;
                        if (quote && !line) {
                            deferredQuote = { sender: '', quote };
                            pendingSender = '';
                            return;
                        }

                        const timedLine = this._parseTimedWechatSenderLine(line);
                        if (timedLine) {
                            quote = consumeDeferredQuote(timedLine.sender, quote);
                            parsedMessages.push({ time: timedLine.time, sender: timedLine.sender, content: timedLine.content, quote });
                            pendingSender = '';
                            return;
                        }

                        // 🔥 格式2: 发送者: 「引用 xxx: 内容」回复 （引用在消息内容中）
                        const innerQuoteMatch = line.match(/^([^\[\]【】\r\n:：]{1,20})[:：]\s*(.+)$/);
                        if (innerQuoteMatch) {
                            const sender = innerQuoteMatch[1].trim();
                            const contentWithMaybeQuote = innerQuoteMatch[2].trim();
                            const innerQuoteResult = this._extractLeadingQuote(contentWithMaybeQuote);
                            if (innerQuoteResult.quote) quote = innerQuoteResult.quote;
                            const content = innerQuoteResult.rest;
                            if (quote && !content) {
                                deferredQuote = { sender, quote };
                                pendingSender = '';
                                return;
                            }
                            quote = consumeDeferredQuote(sender, quote);
                            parsedMessages.push({ sender, content, quote });
                            return; // 已处理，跳过后续匹配
                        }

                        const simpleMsgMatch = /^([^:：]+)[：:]\s*(.+)$/.exec(line);

                        if (simpleMsgMatch && simpleMsgMatch[1].length < 20) {
                            quote = consumeDeferredQuote(simpleMsgMatch[1].trim(), quote);
                            parsedMessages.push({ sender: simpleMsgMatch[1].trim(), content: simpleMsgMatch[2].trim(), quote });
                        } else if (line) {
                            const fallbackSender = context.name2 || savedChatName;
                            quote = consumeDeferredQuote(fallbackSender, quote);
                            parsedMessages.push({ sender: context.name2 || savedChatName, content: line, quote });
                        }
                        pendingSender = '';
                    });
                }
            }

            // 🔥 统一拆分：支持“文本里夹着 [转账]/[红包] 标签”并转成独立气泡
            const expandMixedSpecialList = (list) => {
                const out = [];
                (list || []).forEach(item => {
                    out.push(...this.splitMixedSpecialMessage(item));
                });
                return out;
            };
            parsedMessages = expandMixedSpecialList(parsedMessages);
            Object.keys(backgroundMessages).forEach(chatName => {
                backgroundMessages[chatName] = expandMixedSpecialList(backgroundMessages[chatName]);
            });
            if (!isGroupChat && !isProactive) {
                parsedMessages = parsedMessages
                    .map(filterInlineSingleReply)
                    .filter(Boolean)
                    .map(normalizeInlineSingleReply);
                triggerOffline = isWechatInteropModeEnabledForOfflineTransfer() && parsedMessages.some(messageHasOfflineTransferTag);
            } else {
                parsedMessages = this._filterGroupMessagesByParticipants(parsedMessages, currentGroupParticipants, savedChatName, {
                    keepAllWhenAllDropped: keepLobbyGroupRepliesOnMismatch
                })
                    .map(message => this._normalizeGeneratedUserReply(message, savedChatName || '当前群聊'))
                    .filter(Boolean);
            }
            parsedMessages = parsedMessages
                .map(stripOfflineTransferTagFromMessage)
                .filter(item => String(item?.content || item?.specialMessage?.content || '').trim() || item?.specialMessage);
            /* [v4.88.0] 上屏前两道净化（剥回声 → 逐句去重）。放在这里而不是渲染循环里：
             *   渲染循环还管打字延迟与已读回执，净化逻辑混进去就再也拆不出来。 */
            parsedMessages = this._purifyReplyBatch(parsedMessages);
            Object.keys(backgroundMessages).forEach(chatName => {
                backgroundMessages[chatName] = (backgroundMessages[chatName] || [])
                    .map(message => this._normalizeGeneratedUserReply(message, chatName))
                    .filter(Boolean)
                    .map(stripOfflineTransferTagFromMessage)
                    .filter(item => String(item?.content || item?.specialMessage?.content || '').trim() || item?.specialMessage);
                backgroundMessages[chatName] = this._purifyReplyBatch(backgroundMessages[chatName]);
            });

            // 处理后台窗口消息 (静默存入，红点提示)
            for (const [targetName, rawMsgs] of Object.entries(backgroundMessages)) {
                let msgs = Array.isArray(rawMsgs) ? rawMsgs : [];
                if (msgs.length === 0) continue;

                const allChats = this.app.wechatData.getChatList();
                const sameNameChats = allChats.filter(c =>
                    c.type === 'group'
                        ? isSameWechatWindowName(c.name, targetName)
                        : isSameWechatSingleName(c.name, targetName)
                );
                const currentUserName = context?.name1 || this.app.wechatData.getUserInfo()?.name || '用户';
                const userSenderKeys = new Set(['me', '我', '用户', normalizeWechatWindowName(currentUserName)]);
                const senderNames = [...new Set(msgs.map(m => String(m?.sender || '').trim()).filter(Boolean))];
                const senderKeys = senderNames.map(name => normalizeWechatWindowName(name)).filter(Boolean);
                const groupMemberCandidates = senderNames.filter(name => !userSenderKeys.has(normalizeWechatWindowName(name)));
                const explicitGroupHint = backgroundGroupHints[targetName] === true;
                const inferredGroupBySenders = [...new Set(senderKeys.filter(key => !userSenderKeys.has(key)))].length > 1;

                let bgChat = null;
                if (sameNameChats.length > 0) {
                    const exactGroupChat = sameNameChats.find(c => c.type === 'group');
                    const exactSingleChat = sameNameChats.find(c => c.type !== 'group');
                    if (exactGroupChat && exactSingleChat) {
                        bgChat = (explicitGroupHint || inferredGroupBySenders) ? exactGroupChat : exactSingleChat;
                    } else {
                        bgChat = exactGroupChat || exactSingleChat || null;
                    }
                }

                if (!bgChat) {
                    if (explicitGroupHint || inferredGroupBySenders) {
                        // 🔥 群聊：查找同名群，没有才创建
                        bgChat = allChats.find(c => c.type === 'group' && isSameWechatWindowName(c.name, targetName));
                        if (!bgChat) {
                            bgChat = this.app.wechatData.createChat({
                                id: `group_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
                                name: targetName,
                                type: 'group',
                                avatar: '👥',
                                members: groupMemberCandidates
                            });
                        }
                    } else {
                        // 🔥 单聊：先查找联系人（严格名称归一匹配）
                        const existingContact = this.app.wechatData.findContactByAlias?.(targetName);

                        if (existingContact) {
                            // 联系人存在，查找或创建聊天窗口
                            bgChat = this.app.wechatData.getChatByContactId(existingContact.id);
                            if (!bgChat) {
                                bgChat = allChats.find(c => c.type !== 'group' && isSameWechatSingleName(c.name, targetName));
                            }
                            if (!bgChat) {
                                bgChat = this.app.wechatData.createChat({
                                    id: `chat_${existingContact.id}`,
                                    contactId: existingContact.id,
                                    name: existingContact.name,
                                    type: 'single',
                                    avatar: existingContact.avatar || '👤'
                                });
                            }
                        } else {
                            // 🔥 也尝试通过名字直接查找聊天（严格名称归一匹配）
                            bgChat = allChats.find(c => c.type !== 'group' && isSameWechatSingleName(c.name, targetName));

                            if (!bgChat) {
                                // 联系人不存在，先添加联系人再创建聊天
                                const newContactId = `contact_${Date.now()}`;
                                const newContact = this.app.wechatData.addContact({
                                    id: newContactId,
                                    name: targetName,
                                    avatar: '👤',
                                    letter: this.app.wechatData.getFirstLetter(targetName)
                                }) || { id: newContactId, name: targetName, avatar: '👤' };

                                bgChat = this.app.wechatData.createChat({
                                    id: `chat_${newContact.id || newContactId}`,
                                    contactId: newContact.id || newContactId,
                                    name: newContact.name || targetName,
                                    type: 'single',
                                    avatar: newContact.avatar || '👤'
                                });
                            }
                        }
                    }
                }

                let bgAddedCount = 0;
                let bgLatestPreview = '';
                const isBgGroupChat = bgChat?.type === 'group';
                let bgGroupParticipants = [];
                if (isBgGroupChat) {
                    bgGroupParticipants = this._collectGroupParticipantsForFilter(bgChat, context);
                    const beforeCount = msgs.length;
                    const isLobbyBgGroup = this._buildLobbySelection(context)?.isLobby;
                    msgs = this._filterGroupMessagesByParticipants(msgs, bgGroupParticipants, targetName, {
                        keepAllWhenAllDropped: isLobbyBgGroup
                    });
                    if (msgs.length === 0) {
                        console.warn('⚠️ [微信] 后台群聊消息全部来自非群成员，已跳过:', { group: targetName, beforeCount });
                        continue;
                    }
                }
                let senderAvatar = bgChat.avatar || '👤';
                const bgDisplayName = isBgGroupChat ? targetName : (bgChat.name || targetName);
                const bgShortGapMap = this._buildShortWechatReplyGapMap(msgs);
                for (let bgIndex = 0; bgIndex < msgs.length; bgIndex++) {
                    const m = msgs[bgIndex];
                    const cleanContent = this.cleanAbnormalSpaces(m.content);
                    const normalizedTextContent = this._stripCallSpeechPrefix(cleanContent, { preserveVoiceTag: true });
                    const special = m.specialMessage || this.parseSpecialMessage(cleanContent);
                    const isGeneratedUserSender = this._isCurrentWechatUserName(m.sender);
                    // 🔥 核心修复2：如果是群聊，绝不能拿群聊头像(bgChat.avatar)给个人用
                    senderAvatar = isGeneratedUserSender
                        ? (this.app.wechatData.getUserInfo?.()?.avatar || '')
                        : (this.app.wechatData.getContactByName(m.sender)?.avatar || (isBgGroupChat ? '' : bgChat.avatar) || '👤');
                    if (special?.type === 'incoming_call') {
                        const { queuedLines, consumedCount } = this._collectIncomingCallFollowUps(msgs, bgIndex);
                        bgIndex += consumedCount;
                        window.VirtualPhone?.triggerWechatIncomingCall?.(
                            bgChat.id,
                            bgDisplayName || m.sender || '对方',
                            special.callType || 'voice',
                            queuedLines
                        );
                        continue;
                    }

                    this._applyAiReplyTimeline(m, normalizedTextContent, {
                        isFirstInReplyBatch: bgIndex === 0,
                        extraGapMinutes: (bgShortGapMap.get(bgIndex) || 0) + consumeProactiveStoryGapMinutes(),
                        baseTimestamp: options?.proactiveMeta?.now || storyNowWallFallback(window).ms
                    });

                    const specialSender = String(special?.sender || '').trim();
                    const resolvedSpecialSender = this._isCurrentWechatUserName(specialSender) ? 'me' : specialSender;
                    const canonicalSender = isGeneratedUserSender
                        ? 'me'
                        : (isBgGroupChat ? (resolvedSpecialSender || m.sender) : bgDisplayName);
                    const senderNameForCatbox = canonicalSender;
                    const senderAvatarForCatbox = senderAvatar;
                    let msgData = special
                        ? this._attachMessageTimelineFields({ ...special, from: canonicalSender, avatar: senderAvatar, replyBatchId: responseBatchId }, m)
                        : this._attachMessageTimelineFields({ from: canonicalSender, content: normalizedTextContent, type: 'text', quote: m.quote, avatar: senderAvatar, replyBatchId: responseBatchId }, m);
                    if (special?.type === 'catbox_item_use') {
                        msgData = this._attachMessageTimelineFields(
                            this._buildCatboxCareCardMessage(bgChat.id, special, senderNameForCatbox, senderAvatarForCatbox, m.time, responseBatchId),
                            m
                        );
                    }
                    if (special?.type === 'payment_action') {
                        this._applyWechatPaymentAction(bgChat.id, special, canonicalSender, m);
                        continue;
                    }
                    if (special?.type === 'catbox_coadopt_response') {
                        this._handleCatboxCoAdoptResponse(bgChat.id, special, senderNameForCatbox);
                        this.app.wechatData.saveData?.();
                        continue;
                    }
                    if (special?.type === 'redpacket') msgData.id = `rp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
                    const candidatePreview = String((special?.content || normalizedTextContent || '')).replace(/\s+/g, ' ').trim();
                    if (candidatePreview) {
                        bgLatestPreview = candidatePreview.length > 34 ? `${candidatePreview.slice(0, 34)}...` : candidatePreview;
                    }
                    const bgAdded = this.app.wechatData.addMessage(bgChat.id, msgData);
                    if (!bgAdded) {
                        continue;
                    }
                    if (special?.type === 'honey_invite') {
                        const latestMessages = this.app.wechatData.getMessages(bgChat.id) || [];
                        const latestMsg = latestMessages[latestMessages.length - 1] || {};
                        this._handleHoneyInviteResponse(
                            { ...special, messageId: latestMsg.id || special.messageId || '' },
                            { senderName: bgDisplayName || m.sender, chatId: bgChat.id }
                        );
                    }
                    bgAddedCount++;
                    if (special?.type === 'weibo_card' && special.weiboData) {
                        this.syncWeiboNewsToWeiboApp(special.weiboData, canonicalSender);
                    }
                }

                if (bgAddedCount > 0) {
                    bgChat.unread = (bgChat.unread || 0) + bgAddedCount;
                    this.app.wechatData.saveData();
                    if (window.VirtualPhone?.notify) {
                        let finalNotifyAvatar = bgChat.avatar || '';
                        if (!this.app._isCustomAvatarValue(finalNotifyAvatar)) {
                            finalNotifyAvatar = this.app.wechatData.getContactAutoAvatar(targetName) || finalNotifyAvatar;
                        }
                        window.VirtualPhone.notify('新微信消息', bgLatestPreview || `${bgDisplayName} 给你发了新消息`, '', {
                            avatar: finalNotifyAvatar,
                            name: bgDisplayName || '微信',
                            content: bgLatestPreview || '发来新消息',
                            timeText: '刚刚',
                            senderKey: `wechat:bg:${bgChat.id}:${Date.now()}`
                        });
                        window.VirtualPhone.playWechatMessageSound?.({ source: 'online_background' });
                    } else {
                        this.app.phoneShell?.showNotification('新微信消息', `${bgDisplayName} 给你发了新消息`, '💬');
                        window.VirtualPhone?.playWechatMessageSound?.({ source: 'online_background' });
                    }
                }
            }

            // 6️⃣ 将AI回复添加到微信界面（使用动态打字延迟）
            const inlineShortGapMap = this._buildShortWechatReplyGapMap(parsedMessages);
            for (let msgIndex = 0; msgIndex < parsedMessages.length; msgIndex++) {
                const msg = parsedMessages[msgIndex];
                if (this.abortController?.signal.aborted) {
                    throw new Error('已中断发送');
                }

                // 检查等待前用户是否还停留在这个聊天界面（必须微信前台可见）
                const isViewingThisChat = !!document.querySelector('.phone-view-current .wechat-app') &&
                    this.app.currentChat && this.app.currentChat.id === savedChatId;

                if (msgIndex > 0) {
                    const baseDelay = 600;
                    const typingDelay = String(msg.content || '').length * 50;
                    const totalDelay = Math.min(1500, baseDelay + typingDelay);

                    if (isViewingThisChat) {
                        this.showTypingStatus('正在输入');
                    }

                    // 首条回复立即显示，仅后续消息保留模拟打字延迟
                    await new Promise((resolve, reject) => {
                        const timer = setTimeout(resolve, totalDelay);
                        if (this.abortController) {
                            this.abortController.signal.addEventListener('abort', () => {
                                clearTimeout(timer);
                                reject(new Error('已中断发送'));
                            });
                        }
                    });
                }

                // 存入数据库
                const senderContact = this.app.wechatData.getContactByName(msg.sender);
                const cleanContent = this.cleanAbnormalSpaces(msg.content);
                const normalizedTextContent = this._stripCallSpeechPrefix(cleanContent, { preserveVoiceTag: true });
                const special = msg.specialMessage || this.parseSpecialMessage(cleanContent);
                const isGeneratedUserSender = this._isCurrentWechatUserName(msg.sender);
                if (special?.type === 'incoming_call') {
                    const { queuedLines, consumedCount } = this._collectIncomingCallFollowUps(parsedMessages, msgIndex);
                    msgIndex += consumedCount;

                    const isStillViewing = !!document.querySelector('.phone-view-current .wechat-app') &&
                        this.app.currentChat && this.app.currentChat.id === savedChatId;

                    if (isStillViewing) {
                        const callContact = this.app.currentChat || targetChat || {
                            name: savedChatName || msg.sender || '对方',
                            avatar: savedChatAvatar || '👤'
                        };
                        // 来电界面不阻塞主发送流程，避免“发送中卡死”体验
                        if ((special.callType || 'voice') === 'video') {
                            this.showIncomingVideoCall(callContact, queuedLines);
                        } else {
                            this.showIncomingVoiceCall(callContact, queuedLines);
                        }
                    } else {
                        // 后台也强制全局弹窗（不再直接记未接）
                        window.VirtualPhone?.triggerWechatIncomingCall?.(
                            savedChatId,
                            savedChatName || msg.sender || '对方',
                            special.callType || 'voice',
                            queuedLines
                        );
                    }
                    continue;
                }

                this._applyAiReplyTimeline(msg, normalizedTextContent, {
                    isFirstInReplyBatch: msgIndex === 0,
                    extraGapMinutes: (inlineShortGapMap.get(msgIndex) || 0) + consumeProactiveStoryGapMinutes(),
                    baseTimestamp: options?.proactiveMeta?.now || storyNowWallFallback(window).ms
                });

                const specialSender = String(special?.sender || '').trim();
                const resolvedSpecialSender = this._isCurrentWechatUserName(specialSender) ? 'me' : specialSender;
                const senderNameForCatbox = resolvedSpecialSender || msg.sender;
                const senderAvatarForCatbox = isGeneratedUserSender
                    ? (this.app.wechatData.getUserInfo?.()?.avatar || '')
                    : (senderContact?.avatar || (isGroupChat ? '' : savedChatAvatar) || '👤');
                let msgData = special
                    // 🔥 核心修复3：如果是群聊，禁止 fallback 到 savedChatAvatar
                    ? this._attachMessageTimelineFields({ from: resolvedSpecialSender || msg.sender, ...special, avatar: senderAvatarForCatbox, replyBatchId: responseBatchId }, msg)
                    : this._attachMessageTimelineFields({ from: msg.sender, content: normalizedTextContent, type: 'text', avatar: senderAvatarForCatbox, quote: msg.quote, replyBatchId: responseBatchId }, msg);
                if (special?.type === 'catbox_item_use') {
                    msgData = this._attachMessageTimelineFields(
                        this._buildCatboxCareCardMessage(savedChatId, special, senderNameForCatbox, senderAvatarForCatbox, msg.time, responseBatchId),
                        msg
                    );
                }
                if (special?.type === 'payment_action') {
                    this._applyWechatPaymentAction(savedChatId, special, msg.sender, msg);
                    if (isViewingThisChat) {
                        this.hideTypingStatus();
                        this._refreshVisibleChatMessages(savedChatId);
                    }
                    continue;
                }
                if (special?.type === 'catbox_coadopt_response') {
                    this._handleCatboxCoAdoptResponse(savedChatId, special, senderNameForCatbox);
                    if (isViewingThisChat) {
                        this.hideTypingStatus();
                        this._refreshVisibleChatMessages(savedChatId);
                    }
                    continue;
                }
                if (special?.type === 'redpacket') msgData.id = `rp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
                const added = this.app.wechatData.addMessage(savedChatId, msgData);
                if (!added) {
                    continue;
                }
                if (special?.type === 'honey_invite') {
                    const latestMessages = this.app.wechatData.getMessages(savedChatId) || [];
                    const latestMsg = latestMessages[latestMessages.length - 1] || {};
                    this._handleHoneyInviteResponse(
                        { ...special, messageId: latestMsg.id || special.messageId || '' },
                        { senderName: msg.sender || savedChatName, chatId: savedChatId }
                    );
                }
                if (special?.type === 'weibo_card' && special.weiboData) {
                    this.syncWeiboNewsToWeiboApp(special.weiboData, msg.sender);
                }

                // ⚠️ 重新检查用户现在是否还在这个界面（因为 await 之后状态可能变了）
                const isStillViewing = !!document.querySelector('.phone-view-current .wechat-app') &&
                    this.app.currentChat && this.app.currentChat.id === savedChatId;

                if (isStillViewing) {
                    window.VirtualPhone?.playWechatMessageSound?.({ source: 'online_inline_foreground' });
                    // 如果还在当前聊天，使用智能防闪烁引擎刷新
                    const messagesDiv = this._getVisibleChatMessagesContainer(savedChatId);
                    if (messagesDiv) {
                        const messages = this.app.wechatData.getMessages(savedChatId);
                        const userInfo = this.app.wechatData.getUserInfo();
                        this.smartUpdateMessages(messages, userInfo, { chatId: savedChatId });
                    }
                } else {
                    // 🔥 核心修复：如果用户切到了别的窗口或退到了列表，将此消息视为"后台新消息"处理
                    const bgChat = this.app.wechatData.getChat(savedChatId);
                    if (bgChat) {
                        bgChat.unread = (bgChat.unread || 0) + 1; // 增加未读红点
                        this.app.wechatData.saveData();
                        if (window.VirtualPhone?.notify) {
                            let finalNotifyAvatar = senderContact?.avatar || savedChatAvatar || bgChat.avatar || '';
                            if (!this.app._isCustomAvatarValue(finalNotifyAvatar)) {
                                finalNotifyAvatar = this.app.wechatData.getContactAutoAvatar(savedChatName) || finalNotifyAvatar;
                            }
                            const inlinePreviewRaw = String((special?.content || cleanContent || '')).replace(/\s+/g, ' ').trim();
                            const inlinePreview = inlinePreviewRaw.length > 34 ? `${inlinePreviewRaw.slice(0, 34)}...` : inlinePreviewRaw;
                            window.VirtualPhone.notify('新微信消息', inlinePreview || `${savedChatName} 给你发了新消息`, '', {
                                avatar: finalNotifyAvatar,
                                name: savedChatName || msg.sender || '微信',
                                content: inlinePreview || '发来新消息',
                                timeText: '刚刚',
                                senderKey: `wechat:inline:${savedChatId}:${Date.now()}`
                            });
                            window.VirtualPhone.playWechatMessageSound?.({ source: 'online_inline_background' });
                        } else {
                            this.app.phoneShell?.showNotification('新微信消息', `${savedChatName} 给你发了新消息`, '💬');
                            window.VirtualPhone?.playWechatMessageSound?.({ source: 'online_inline_background' });
                        }

                        // 同步全局红点
                        if (window.VirtualPhone?.home) {
                            const apps = window.VirtualPhone.home.apps;
                            if (apps) {
                                // [v2.91.0] 唯一写出口（未读合计是 NaN 安全的：缺省按 0 计）
                                /* [R22-O9] 合计唯一出口：badgeOf（config/unread-badge.js），本层不再自算。 */
                                const chatList = this.app.wechatData.getChatList();
                                const unreadTotal = badgeOf(chatList).total;
                                if (typeof window.VirtualPhone.setAppBadge === 'function') {
                                    window.VirtualPhone.setAppBadge('wechat', unreadTotal);
                                } else {
                                    const wechatAppIcon = apps.find(a => a.id === 'wechat');
                                    if (wechatAppIcon) {
                                        wechatAppIcon.badge = unreadTotal;
                                        window.dispatchEvent(makePhoneEvent(PHONE_EVENTS.UPDATE_GLOBAL_BADGE));
                                    }
                                }
                            }
                        }

                        // 仅刷新前台微信列表；后台重绘会把用户正在使用的其他 App 覆盖掉。
                        const isWechatForeground = !!document.querySelector('.phone-view-current .wechat-app');
                        if (isWechatForeground && this.app.currentView === 'chats' && !this.app.currentChat) {
                            this.app.render();
                        }
                    }
                }
            }

            // 🔥 新增：如果触发了线下联动，自动关闭手机并点击酒馆发送按钮
            if (triggerOffline) {
                const markWechatOnlineToOfflineHintPending = () => {
                    window.VirtualPhone?.markWechatOnlineToOfflineTransferPending?.({
                        chatId: savedChatId,
                        chatName: savedChatName
                    });
                };
                markWechatOnlineToOfflineHintPending();
                setTimeout(() => {
                    // 1. 优雅地关闭手机面板
                    const drawerIcon = document.getElementById('phoneDrawerIcon');
                    const drawerPanel = document.getElementById('phone-panel');
                    if (drawerPanel && drawerPanel.classList.contains('phone-panel-open')) {
                        drawerPanel.classList.remove('phone-panel-open', 'openDrawer', 'drawer-content', 'fillRight');
                        drawerPanel.classList.add('phone-panel-hidden');
                        drawerPanel.style.cssText = 'display:none !important; visibility:hidden !important; opacity:0 !important; pointer-events:none !important; position:absolute !important; width:0 !important; height:0 !important; overflow:hidden !important;';
                    }

                    // 2. 延迟触发酒馆的发送按钮，让剧情继续
                    setTimeout(() => {
                        // 🔥 仅释放由于手机面板隐藏导致的死锁焦点，防止浏览器卡死
                        if (document.activeElement) {
                            document.activeElement.blur();
                        }

                        // 🔥 直接点击发送按钮，绝不触发任何 input 事件，完美避开 AutoComplete 报错
                        const sendBtn = document.getElementById('send_but');
                        if (sendBtn) {
                            markWechatOnlineToOfflineHintPending();
                            sendBtn.click();
                        }
                    }, 500);
                }, 1500); // 延迟1.5秒，确保用户有时间看完最后一条微信消息
            }

            // [v2.9.0 缝合] 记录本轮原文/回复，供 finally 回写滚动记忆
            _memRound = { userText: String(message || ''), replyText: String(aiResponse || '') };
            success = true;

        } catch (error) {
            // 🔥 区分中断和其他错误，静默处理中断，彻底干掉恶心的弹窗！
            if (error.message === '已中断发送' || error.name === 'AbortError') {
                console.log('✅ 手机端发送已中断，静默处理');
            } else {
                const errorText = this._formatErrorForLog(error, '发送手机消息失败');
                console.error('❌ 发送手机消息失败:', {
                    message: errorText,
                    stack: error?.stack,
                    raw: error
                });
                this.app.phoneShell?.showNotification('发送失败', errorText, '❌');
                
                // 🔥 修复2：发生严重代码报错时，强制把它从连发等待队列里踢出去，彻底杜绝死循环！
                this._dequeuePendingChat(savedChatId);
            }
        } finally {
            if (success) {
                this._dequeuePendingChat(savedChatId);
                // [v2.9.0 缝合·葵葵机] 回写该联系人的滚动长期记忆摘要（异步不阻塞发送流程）
                if (_memRound && (_memRound.userText || _memRound.replyText)) {
                    try {
                        const _st = this.app?.storage || window.VirtualPhone?.storage;
                        const _am = window.VirtualPhone?.apiManager;
                        const _logs = this.app?.wechatData?.getMessages?.(savedChatId) || [];
                        // 归一化 role：wechat 记录 from='me' 是发送，其余为接收
                        const _normLogs = (Array.isArray(_logs) ? _logs : []).map(m => ({
                            role: m.from === 'me' ? 'send' : 'recv',
                            name: m.sender || m.name || savedChatName,
                            content: m.content || ''
                        }));
                        Promise.resolve(updateContactMemory({
                            storage: _st,
                            apiManager: _am,
                            contactId: savedChatId,
                            logs: _normLogs,
                            userName: context?.name1 || '用户',
                            userText: _memRound.userText,
                            replyText: _memRound.replyText
                        })).catch(e => console.warn('⚠️ 更新手机聊天记忆失败:', e));
                    } catch (_e) { /* 静默，不影响发送 */ }
                }
            }
            // 🔥 无论成功还是失败，都重置状态
            this.isSending = false;
            if (String(this._activeSendingChatId || '') === String(savedChatId || '')) {
                this._activeSendingChatId = null;
            }
            this.abortController = null;
            this._aiReplyRequestStartedAt = 0;
            this._resetAiReplyTimeCursor();
            this.syncHeaderStatusDot(savedChatId);
            this._refreshVisibleChatMessages(savedChatId);
            // 🔥 只有手机还开着才刷新界面（需要更新发送按钮状态）
            if (this.app.currentChat) {
                // 🔥 只更新发送按钮区域，避免整个界面重绘
                const currentView = this.getCurrentWechatView ? this.getCurrentWechatView() : document;
                const input = currentView.querySelector('#chat-input') || document.getElementById('chat-input');
                this._syncChatSendButton(input);
            }
        }
        return success;
    }

    // 🔥 中断发送方法
    abortSending() {
        if (this.abortController) {
            // 1. 中断手机端的流程等待
            this.abortController.abort();

            // 2. 🔥 核心杀招：调用抓取到的酒馆真实全局停止函数
            if (typeof window.stopGeneration === 'function') {
                window.stopGeneration();
            }

            // 3. 🔥 暴力兜底：强制点击界面的停止按钮（去掉了原来愚蠢的可见性判断）
            const stStopBtn = document.getElementById('mes_stop');
            if (stStopBtn) {
                stStopBtn.click();
            }
        }
        this.isSending = false;
        this._activeSendingChatId = null;
        this.hideTypingStatus();
        this.app.render();
    }

    // ✅ 静默调用AI（临时劫持底层配置，强制开启图片发送，由 ApiManager 接管）
    async sendToAIHidden(prompt, context, callMode = null, signal = null, targetChatId = null, options = {}) {
        if (!context) throw new Error('❌ 无法访问 context');

        // 1. 组装手机界面的独特上下文数组 (这里的逻辑不动，完美隔离)
        const messages = await this.buildMessagesArray(prompt, context, callMode, targetChatId, options);

        // 🔥 开启图片发送补丁（应对多模态）
        const stSettings = ['openai_settings', 'chat_completion_settings', 'claude_settings', 'maker_settings', 'google_settings'];
        const backups = {};
        stSettings.forEach(key => {
            if (window[key] && window[key].send_inline_pictures !== undefined) {
                backups[key] = window[key].send_inline_pictures;
                window[key].send_inline_pictures = true;
            }
        });

        try {
            // 🚀 核心：移交 ApiManager 处理
            const apiManager = window.VirtualPhone?.apiManager;
            if (!apiManager) throw new Error('API Manager 未初始化');

            const result = await apiManager.callAI(messages, {
                signal: signal,
                max_tokens: context.max_response_length,
                appId: 'wechat'
            });

            if (!result.success) {
                if (result.aborted) {
                    console.log('✅ 发送已取消');
                    throw new Error('已中断发送');
                }
                throw new Error(result.error || 'AI 返回失败但未提供错误信息');
            }

            return result.summary;

        } catch (error) {
            if (error.message === '已中断发送') throw error;
            console.error('❌ [手机聊天] 静默调用失败:', {
                message: this._formatErrorForLog(error, '静默调用失败'),
                stack: error?.stack,
                raw: error
            });
            throw error;
        } finally {
            // 还原配置
            stSettings.forEach(key => {
                if (window[key] && backups[key] !== undefined) window[key].send_inline_pictures = backups[key];
            });
        }
    }

    // 🔥 构建 messages 数组（参考记忆插件的方式读取酒馆数据）
    // callMode: null=微信聊天, 'voice'=语音通话, 'video'=视频通话
    _blobToDataUrl(blob) {
        return new Promise((resolve, reject) => {
            try {
                const reader = new FileReader();
                reader.onload = () => resolve(String(reader.result || ''));
                reader.onerror = () => reject(new Error('read_blob_failed'));
                reader.readAsDataURL(blob);
            } catch (err) {
                reject(err);
            }
        });
    }

    async _resolveWechatImageForAi(imageValue, cacheMap = null) {
        const raw = String(imageValue || '').trim();
        if (!raw) return '';
        if (/^data:image/i.test(raw)) return normalizeImageDataUrlMime(raw);
        if (cacheMap && cacheMap.has(raw)) return cacheMap.get(raw);

        const normalizedUrl = (() => {
            try {
                if (/^\/backgrounds\//i.test(raw)) return raw;
                if (/^https?:\/\//i.test(raw)) return raw;
                return new URL(raw, window.location.origin).href;
            } catch (e) {
                return raw;
            }
        })();

        let dataUrl = '';
        try {
            const resp = await fetch(normalizedUrl, { credentials: 'include' });
            if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
            const contentType = String(resp.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
            const arrayBuffer = await resp.arrayBuffer();
            if (!arrayBuffer || arrayBuffer.byteLength <= 0) throw new Error('empty_image');
            const mime = resolveImageMime(new Uint8Array(arrayBuffer), contentType);
            if (!mime) throw new Error(`not_image_blob:${contentType || 'unknown'}`);
            const blob = new Blob([arrayBuffer], { type: mime });
            dataUrl = await this._blobToDataUrl(blob);
        } catch (err) {
            console.warn('[Wechat] 图片发送给AI失败，已降级为文字图片标记:', raw, err?.message || err);
            dataUrl = '';
        }

        if (cacheMap) {
            cacheMap.set(raw, dataUrl);
            cacheMap.set(normalizedUrl, dataUrl);
        }
        return dataUrl;
    }

    async buildMessagesArray(prompt, context, callMode = null, targetChatId = null, options = {}) {
        const messages = [];
        const isProactive = !!options.proactive;
        const proactiveMeta = options.proactiveMeta || {};
        const lobbySelection = this._buildLobbySelection(context);
        const lobbyUsers = this._resolveLobbySelectedUsers(lobbySelection);
        const lobbyUserProfiles = await this._resolveLobbySelectedUserProfiles(lobbySelection, context);
        const primaryLobbyUser = lobbyUsers.length > 0 ? lobbyUsers[0] : '';

        // 🔥🔥🔥 快照绑定：优先使用传入的 targetChatId，防止倒计时期间切换窗口导致串味
        const targetChat = targetChatId
            ? this.app.wechatData.getChatList().find(c => c.id === targetChatId)
            : this.app.currentChat;

        // ========================================
        // 1️⃣ 获取角色名和用户名（参考记忆插件）
        // ========================================
        const userName = (lobbySelection.isLobby && primaryLobbyUser) ? primaryLobbyUser : (context.name1 || '用户');
        const wechatUserName = String(this.app?.wechatData?.getUserInfo?.()?.name || '').trim();
        if (wechatUserName && wechatUserName !== userName) {
            messages.push({
                role: 'system',
                content: `【用户身份别名】酒馆正文中的“${userName}”与小手机微信昵称“${wechatUserName}”是同一个人，均指代{{user}}。微信聊天记录里“${wechatUserName}”发出的内容等同于“${userName}”发出的内容，不要把这两个名字当成两个人。`,
                name: 'SYSTEM (用户身份别名)',
                isPhoneMessage: true
            });
        }
        let charName = targetChat?.name || context.name2 || '角色';

        // [v2.14.0] LonSha 记忆注入：经 lonshaBridge.recall 取与当前角色相关的剧情记忆，
        //   注入为角色记忆块，让手机角色「记得」lonsha 正文里发生过的事（跨项目记忆协同）。
        try {
            const _lb = (typeof window !== 'undefined' && window.VirtualPhone?.lonshaBridge) || null;
            if (_lb && typeof _lb.recallBlock === 'function' && targetChat?.type !== 'group') {
                // [v2.15.0] 格式统一收敛到 bridge.recallBlock（单一真源）；本处只负责取查询与 push。
                //   群聊判定用本地 targetChat?.type（此刻 isGroupChat 尚未声明，引用会踩 TDZ）。
                const _q = [charName, prompt].filter(Boolean).join(' ').slice(0, 120);
                const _blk = _lb.recallBlock(_q, { topN: 3, label: charName, userName });
                if (_blk) {
                    messages.push({
                        role: 'system',
                        content: _blk,
                        name: 'SYSTEM (角色记忆)',
                        isPhoneMessage: true
                    });
                }
            }
        } catch (_e) { /* lonsha 记忆注入静默失败，不影响发送 */ }

        // [v2.49.0→v2.50.0] 装配类 App 的生成侧一致性块：微信链路走独立注入路径（不经过
        //   GENERATE_BEFORE_COMBINE_PROMPTS 主钩子），否则这些 App 装配的约束在微信聊天里完全失效
        //   （「孤岛 App」缺口：v2.48 撩语已补，v2.50 补齐地点/钱袋/档案/剧情线四个 v2.46-v2.49 新 App）。
        //   表驱动：每个 App 从 window.VirtualPhone 取已存在实例（未打开 App 则无实例、不触发加载），
        //   promptBlock() 受各自 injectToPrompt 开关控制、空块不 push，注入失败静默不影响发送。
        try {
            const _vp = (typeof window !== 'undefined' && window.VirtualPhone) || null;
            if (_vp) {
                const _injectApps = [
                    { app: _vp.dtApp, name: 'SYSTEM (撩语)' },
                    { app: _vp.cheatApp, name: 'SYSTEM (金手指)' },
                    { app: _vp.placeApp, name: 'SYSTEM (地点)' },
                    { app: _vp.walletApp, name: 'SYSTEM (钱袋)' },
                    { app: _vp.profileApp, name: 'SYSTEM (档案)' },
                    { app: _vp.plotlineApp, name: 'SYSTEM (剧情线)' },
                    { app: _vp.charsApp, name: 'SYSTEM (群像)' },
                    { app: _vp.clockApp, name: 'SYSTEM (时计)' },
                    { app: _vp.ledgerApp, name: 'SYSTEM (世界账本)' },
                    { app: _vp.assetApp, name: 'SYSTEM (资产)' },
                ];
                for (const _item of _injectApps) {
                    const _blk = _item.app?.promptBlock?.();
                    if (_blk) {
                        messages.push({ role: 'system', content: _blk, name: _item.name, isPhoneMessage: true });
                    }
                }
                /* [v3.96.0 · R3-O6] 免实例装配：上面这张表只能取**已实例化**的 App
                 *   （未打开过 App 就没有实例，而设置早就存在存储里）。
                 *   此处补齐「没打开过、但已经保存过设置」的那一批 —— 与上表不重复：
                 *   collectMissingAppInjections 只出没有实例的 App。
                 *   自带 storage：本函数下半部分（11860 行）另有一个 `const storage`，
                 *   它在注入点**之后** ⇒ 此处引用会踩 TDZ，故自取一份。 */
                try {
                    const _missStorage = (typeof window !== 'undefined' && window.VirtualPhone && window.VirtualPhone.storage)
                        ? window.VirtualPhone.storage
                        : (this.app && this.app.storage) || null;
                    const _miss = collectMissingAppInjections(window, _missStorage);
                    for (const _b of _miss.blocks) {
                        messages.push({ role: 'system', content: _b.content, name: _b.name, isPhoneMessage: true });
                    }
                } catch (_e) { /* 免实例装配静默失败，不影响发送 */ }
                /* [v3.18.0 · R-O4] 跨 App 一致性约束：本机四条内容生成路径（微信/微博/日记/日程）
                 *   此前**各自拿不到同一个「现在」**，也都不知道该角色此刻是否知情；
                 *   后果是同一件事在三个 App 里说法不同（不报错、只互相否定）。
                 *   本块把「当前剧情时刻（含冲突）+ 明确不知情的人 + 转述链」交给生成侧，
                 *   与四条路径共用同一份读数（`contextFaces` 内部即 storyClock + knowledgeFace）。
                 *   空块不 push；注入失败静默不影响发送（与上面两个块同规）。 */
                const _cons = consistencyBlock(_vp, { fact: prompt });
                if (_cons) {
                    messages.push({ role: 'system', content: _cons, name: 'SYSTEM (跨App一致性)', isPhoneMessage: true });
                }
            }
        } catch (_e) { /* 一致性块注入静默失败，不影响发送 */ }

        // 优先使用 characterId 获取真实角色名
        if (context.characterId !== undefined && context.characters && context.characters[context.characterId]) {
            charName = context.characters[context.characterId].name || context.name2 || '角色';
        }

        // 🔥🔥🔥 检测是否是群聊
        const isGroupChat = targetChat?.type === 'group';
        const groupName = isGroupChat ? targetChat?.name : '';
        const profileContextEnabled = isGroupChat
            || this.app.wechatData.isProfileContextInjectionEnabledForChat?.(targetChat?.id) !== false;

        // 🔥 从多个来源获取群成员：1.聊天对象的members 2.历史消息中的发送者
        let groupMembersArray = [];
        if (isGroupChat) {
            groupMembersArray = this._collectGroupParticipantsForFilter(targetChat, context);
        }
        const groupMembers = this._formatGroupMembersForPrompt(groupMembersArray).join('、');
        // [v2.15.0] 群聊 lonsha 记忆注入：与单聊同一格式真源（bridge.recallBlock），
        //   但走严格模式——只注入确实提到在场群成员的剧情记忆，避免把某个好友的私密往事
        //   灌进群聊上下文（串味）。查无命中则整块跳过。
        if (isGroupChat && groupMembersArray.length) {
            try {
                const _glb = (typeof window !== 'undefined' && window.VirtualPhone?.lonshaBridge) || null;
                if (_glb && typeof _glb.recallBlock === 'function') {
                    const _gq = [groupMembers, prompt].filter(Boolean).join(' ').slice(0, 140);
                    const _gblk = _glb.recallBlock(_gq, { topN: 3, label: groupName, userName, actors: groupMembersArray, strictActors: true });
                    if (_gblk) {
                        messages.push({
                            role: 'system',
                            content: _gblk,
                            name: 'SYSTEM (群聊角色记忆)',
                            isPhoneMessage: true
                        });
                    }
                }
            } catch (_e) { /* lonsha 群聊记忆注入静默失败，不影响发送 */ }
        }

        // ========================================
        // 2️⃣ 角色信息（从角色卡读取）
        // ========================================
        if (profileContextEnabled && context.characterId !== undefined && context.characters && context.characters[context.characterId]) {
            const char = context.characters[context.characterId];
            let charInfo = `【角色信息】\n角色名: ${char.name || charName}\n`;

            // 基础字段
            if (char.description) {
                charInfo += `描述: ${char.description}\n`;
            }
            if (char.personality) {
                charInfo += `性格: ${char.personality}\n`;
            }
            if (char.scenario) {
                charInfo += `场景/背景: ${char.scenario}\n`;
            }

            // 🔥 新增：读取 data.system_prompt（角色卡的系统提示词）
            if (char.data && char.data.system_prompt) {
                charInfo += `\n${char.data.system_prompt}\n`;
            }

            messages.push({
                role: 'system',
                content: charInfo,
                name: 'SYSTEM (角色卡)',
                isPhoneMessage: true
            });
        }

        await window.VirtualPhone?.worldbookManager?.appendWorldbookMessages?.(messages, 'wechat');

        if (profileContextEnabled && lobbySelection.isLobby && lobbySelection.characters.length > 0) {
            const lobbyCharacterSummary = lobbySelection.characters.map(item => this._formatLobbyCharacterDetail(item)).join('\n');
            messages.push({
                role: 'system',
                content: `【大厅联动白名单】当前是酒馆大厅模式，线上微信聊天只可参考以下角色卡：\n${lobbyCharacterSummary}`,
                name: 'SYSTEM (大厅角色白名单)',
                isPhoneMessage: true
            });
        }

        if (profileContextEnabled && lobbySelection.isLobby && lobbySelection.groups.length > 0) {
            const lobbyGroupSummary = lobbySelection.groups.map(item => {
                const memberText = Array.isArray(item.members) && item.members.length > 0
                    ? `（成员：${item.members.join('、')}）`
                    : '';
                return `${item.name}${memberText}`;
            }).join('；');
            messages.push({
                role: 'system',
                content: `【大厅联动用户组】当前是酒馆大厅模式，线上微信聊天优先使用以下用户组关系：${lobbyGroupSummary}`,
                name: 'SYSTEM (大厅用户组白名单)',
                isPhoneMessage: true
            });
        }

        // ========================================
        // 3️⃣ 用户信息（Persona）
        // ========================================
        // 从 DOM 读取用户 Persona
        const personaTextarea = document.getElementById('persona_description');
        if (profileContextEnabled && !lobbySelection.isLobby && personaTextarea && personaTextarea.value && personaTextarea.value.trim()) {
            messages.push({
                role: 'system',
                content: `【用户信息】\n${personaTextarea.value.trim()}`,
                name: 'SYSTEM (用户Persona)',
                isPhoneMessage: true
            });
        }

        if (profileContextEnabled && lobbySelection.isLobby) {
            if (lobbyUserProfiles.length > 0) {
                const profileText = lobbyUserProfiles.map(item => `【${item.name}】\n${item.description || '暂无该用户人设'}`).join('\n\n');
                messages.push({
                    role: 'system',
                    content: `【大厅用户人设】\n${profileText}`,
                    name: 'SYSTEM (大厅用户人设)',
                    isPhoneMessage: true
                });
            }
            messages.push({
                role: 'system',
                content: lobbyUsers.length > 0
                    ? `【大厅用户规则】当前大厅已勾选用户：${lobbyUsers.join('、')}。以“${primaryLobbyUser}”作为主用户视角，其余勾选用户可作为同场互动消息来源。`
                    : '【大厅用户规则】当前大厅未勾选具体用户，按默认用户视角处理。',
                name: 'SYSTEM (大厅用户规则)',
                isPhoneMessage: true
            });
        }

        let contactProfileMessage = null;
        if (!isGroupChat) {
            const currentContact = targetChat?.contactId
                ? this.app.wechatData.getContact(targetChat.contactId)
                : this.app.wechatData.getContactByName(targetChat?.name || charName);
            if (currentContact) {
                const contactNotes = [
                    `【当前聊天对象档案】`,
                    `联系人：${currentContact.name || targetChat?.name || charName}`
                ];

                if (currentContact.relation) {
                    contactNotes.push(`关系：${currentContact.relation}`);
                }
                const supplementalSetting = this._getWechatSupplementalSetting(currentContact);
                if (supplementalSetting) {
                    contactNotes.push(`补充微信设定：\n${supplementalSetting}`);
                }
                if (currentContact.sourceApp === 'honey' || currentContact.sourceLabel === '蜜语' || currentContact.sourceLabel === '主播') {
                    contactNotes.push(`来源应用：蜜语`);
                    if (currentContact.sourceLabel === '主播' || String(currentContact.relation || '').includes('主播')) {
                        contactNotes.push(`来源身份：主播`);
                    }
                }
                if (currentContact.honeySource) {
                    contactNotes.push(`认识场景：${currentContact.honeySource}`);
                }
                if (currentContact.honeyVisibleIntro) {
                    contactNotes.push(`对外申请话术：${currentContact.honeyVisibleIntro}`);
                }
                if (currentContact.honeyHiddenBackground) {
                    contactNotes.push(`隐藏设定：${currentContact.honeyHiddenBackground}`);
                    contactNotes.push('这段隐藏设定是该联系人在后续微信聊天里的持续前提。你必须记住你们是怎么认识的，但不要生硬复述成说明书。');
                }
                if (currentContact.sourceApp === 'honey' || currentContact.sourceLabel === '蜜语' || currentContact.sourceLabel === '主播') {
                    const honeySummary = await this._getHoneyHostSummaryForWechatContact(currentContact);
                    if (honeySummary) {
                        contactNotes.push(`蜜语记录总结：${honeySummary}`);
                    }
                }
                if (currentContact.remark) {
                    contactNotes.push(`备注：${currentContact.remark}`);
                }

                contactProfileMessage = {
                    role: 'system',
                    content: contactNotes.join('\n'),
                    name: 'SYSTEM (联系人设定)',
                    isPhoneMessage: true
                };
            }
        } else {
            contactProfileMessage = this._buildGroupSupplementalContactProfileMessage(targetChat);
        }

        // ========================================
        // 🔌 兼容记忆插件的向量检索锚点
        // 记忆插件会在 Fetch Hijack 时查找此标识，并在其上方插入检索到的向量数据
        // ========================================
        const storage = window.VirtualPhone?.storage;
        const shouldInjectVectorAnchor = (() => {
            const basePerms = { allowSummary: false, allowTable: false, allowVector: false };
            const defaults = { ...basePerms, allowSummary: true, allowVector: true };
            try {
                const rawPerms = storage?.get('phone_memory_permissions');
                const allPerms = rawPerms
                    ? (typeof rawPerms === 'string' ? JSON.parse(rawPerms) : rawPerms)
                    : {};
                const wechatPerms = (allPerms && typeof allPerms.wechat === 'object') ? allPerms.wechat : {};
                const merged = { ...defaults, ...wechatPerms };
                return merged.allowVector !== false;
            } catch (e) {
                return defaults.allowVector !== false;
            }
        })();

        if (shouldInjectVectorAnchor) {
            messages.push({
                role: 'system',
                content: '[Start a new chat]',
                name: 'SYSTEM (分界线)',
                isPhoneMessage: true
            });
        }

        // ========================================
        // 4️⃣ 酒馆聊天上下文（使用与记忆插件相同的方式读取）
        // ========================================
        const contextLimit = readPhoneContextLimit(window.VirtualPhone?.storage || this.app?.storage);

        if (contextLimit > 0 && context.chat && Array.isArray(context.chat) && context.chat.length > 0) {
            const isLobbySystemNoise = (msg, rawContent = '') => {
                if (!lobbySelection.isLobby) return false;
                if (msg?.is_user) return false;
                const plainText = String(rawContent || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
                if (!plainText) return true;
                if (plainText === '[Start a new chat]') return true;
                if (plainText.includes('API 连接') && plainText.includes('角色管理') && plainText.includes('扩展程序')) return true;
                if (/如果您已连接到一个\s*API/.test(plainText)) return true;
                if (/将角色设为欢迎页面的助手/.test(plainText)) return true;
                if (/menu_button|drawer-opener|sys-settings-button|rightNavHolder|extensions-settings-button/i.test(String(rawContent || ''))) return true;
                return false;
            };

            /* [v3.18.0 · R-O4] 循环/过滤/方向交真源；但**判页噪声与标签剥离是微信侧特有的**，
             *   故通过 clean / toEntry 两个注入口原样带过来（零行为漂移）。
             *   注意 `isLobbySystemNoise` 在清洗**之后**判 —— 保序与重构前逐字一致。 */
            const collected = collectRecentChat(context, {
                limit: contextLimit,
                userName,
                charName,
                clean: (raw) => {
                    let c = applyPhoneTagFilter(raw, { storage: this.app?.storage || window.VirtualPhone?.storage });
                    c = this._stripWechatTagsFromTavernContext(c);
                    c = c.replace(/<img[^>]*src=["']data:image[^"']*["'][^>]*>/gi, '[图片]');
                    c = c.replace(/!\[[^\]]*\]\(data:image[^)]*\)/gi, '[图片]');
                    return c;
                },
                toEntry: ({ msg, text, isUser, userName: un, charName: cn }) => {
                    if (isLobbySystemNoise(msg, text)) return null;
                    if (!text) return null;
                    return { role: isUser ? 'user' : 'assistant', content: `${isUser ? un : cn}: ${text}`, isPhoneMessage: true };
                }
            });
            messages.push(...collected.messages);
        }

        // ========================================
        // 5️⃣ 跨聊天上下文关联 (群聊带私聊 / 私聊带群聊)
        // 🔥 放在提示词上面，让AI先看到历史记录再看规则
        // ========================================
        const allChats = this.app.wechatData.getChatList();
        let relatedContextStr = '';
        let commonGroupNamesForSingleChat = [];
        let commonGroupListForSingleChat = '';
        const normalizeRelatedWechatName = (value) => String(value || '')
            .trim()
            .replace(/\s+/g, '')
            .replace(/[（(][^（）()]*[）)]/g, '')
            .toLowerCase();

        if (!callMode && !isGroupChat) {
            // 单聊只补充“共同群聊”作为参考。
            const normalizeCommonGroupName = (value) => String(value || '')
                .trim()
                .replace(/\s+/g, '')
                .replace(/[（(][^（）()]*[）)]/g, '')
                .toLowerCase();
            const groupChatLimit = this._readNonNegativeLimit('wechat-group-chat-limit', 200);
            const currentChatName = targetChat?.name || charName;
            const currentChatKey = normalizeCommonGroupName(currentChatName);
            const relatedGroupChats = allChats.filter((chat) => {
                if (chat?.type !== 'group') return false;
                const members = this._collectGroupParticipantsForFilter(chat, context);
                return members.some(member => normalizeCommonGroupName(member) === currentChatKey);
            });
            const relatedGroupMeta = relatedGroupChats
                .map((chat) => {
                    const name = String(chat?.name || '').trim();
                    const members = this._formatGroupMembersForPrompt(
                        this._collectGroupParticipantsForFilter(chat, context)
                            .map(member => String(member || '').trim())
                            .filter(Boolean)
                    );
                    return { chat, name, members };
                })
                .filter(item => item.name);
            commonGroupNamesForSingleChat = relatedGroupMeta.map(item => item.name);
            commonGroupListForSingleChat = relatedGroupMeta
                .map(item => `${item.name}${item.members.length > 0 ? `(${item.members.join('、')})` : ''}`)
                .join('、');

            if (relatedGroupChats.length > 0) {
                relatedContextStr += '【补充上下文：共同群聊参考】\n';

                if (groupChatLimit > 0) relatedGroupChats.forEach(c => {
                    const msgs = this.app.wechatData.getMessages(c.id).slice(-groupChatLimit);
                    if (msgs.length > 0) {
                        relatedContextStr += `--- 共同群聊参考：${c.name} ---\n`;
                        let lastDate = null;
                        msgs.forEach(m => {
                            if (m.date && m.date !== lastDate) {
                                relatedContextStr += `[${m.date}]\n`;
                                lastDate = m.date;
                            }
                            const speaker = m.from === 'me' ? userName : (m.from === 'system' ? '系统' : (m.from || '群成员'));
                            let text = this._formatMessageContentForPrompt(m, c);
                            if (m.quote) text = `「引用 ${m.quote.sender}: ${m.quote.content}」 ${text}`;
                            relatedContextStr += `[${m.time || ''}] ${speaker}: ${text}\n`;
                        });
                        relatedContextStr += '\n';
                    }
                });
            }
        } else if (!callMode && isGroupChat) {
            const singleChatLimit = this._readNonNegativeLimit('wechat-single-chat-limit', 200);
            const memberKeys = new Set(groupMembersArray.map(member => normalizeRelatedWechatName(member)).filter(Boolean));
            if (singleChatLimit > 0 && memberKeys.size > 0) {
                const relatedSingleChats = allChats
                    .filter(chat => {
                        if (chat?.type === 'group') return false;
                        const chatNameKey = normalizeRelatedWechatName(chat?.name || '');
                        const contact = chat?.contactId
                            ? this.app.wechatData.getContact(chat.contactId)
                            : this.app.wechatData.getContactByName(chat?.name || '');
                        const contactNameKey = normalizeRelatedWechatName(contact?.name || '');
                        return (chatNameKey && memberKeys.has(chatNameKey)) || (contactNameKey && memberKeys.has(contactNameKey));
                    })
                    .filter((chat, index, arr) => arr.findIndex(item => String(item?.id || '') === String(chat?.id || '')) === index);

                relatedSingleChats.forEach(chat => {
                    const msgs = this.app.wechatData.getMessages(chat.id)
                        .filter(m => !(m?.hiddenFromPrompt === true || m?.isTimeMarker === true || m?.type === 'time_marker'))
                        .slice(-singleChatLimit);
                    if (!msgs.length) return;

                    if (!relatedContextStr.trim()) relatedContextStr += '【补充上下文：群成员单聊参考】\n';
                    relatedContextStr += `--- 群成员单聊参考：${chat.name} ---\n`;
                    let lastDate = null;
                    msgs.forEach(m => {
                        if (m.date && m.date !== lastDate) {
                            relatedContextStr += `[${m.date}]\n`;
                            lastDate = m.date;
                        }
                        const speaker = m.from === 'me' ? userName : (m.from === 'system' ? '系统' : (m.from || chat.name || '群成员'));
                        let text = this._formatMessageContentForPrompt(m, chat);
                        if (m.quote) text = `「引用 ${m.quote.sender}: ${m.quote.content}」 ${text}`;
                        relatedContextStr += `[${m.time || ''}] ${speaker}: ${text}\n`;
                    });
                    relatedContextStr += '\n';
                });
            }
        }

        if (relatedContextStr.trim()) {
            messages.push({
                role: 'system',
                content: relatedContextStr.trim(),
                name: 'SYSTEM (跨聊天记忆)',
                isPhoneMessage: true
            });
        }

        if (isGroupChat) {
            const groupHoneyHostSummaryMessage = await this._buildGroupHoneyHostSummaryMessage(targetChat, groupMembersArray);
            if (groupHoneyHostSummaryMessage) {
                messages.push(groupHoneyHostSummaryMessage);
            }

            messages.push({
                role: 'system',
                content: '【当前窗口隔离规则】你现在只能回复当前这个微信群窗口。系统若提供了【群成员单聊参考】，只表示这些群成员与{{user}}在私聊中已经发生过的共同经历，可作为该成员在群聊中的关系、记忆和语气参考；没有提供单聊参考的群成员就不要假装知道私聊内容。绝对禁止提及、猜测、影射、总结、回应任何非群成员私聊、未读消息或其他无关窗口内容。',
                name: 'SYSTEM (窗口隔离)',
                isPhoneMessage: true
            });
        }

        // ========================================
        // 5.5️⃣ 手机聊天系统提示词（线上模式）
        // 🔥 放在跨聊天上下文之后，让AI先看历史再看规则
        // ========================================
        const promptManager = window.VirtualPhone?.promptManager;
        const myCustomEmojis = this.app.wechatData.getCustomEmojis();
        const customEmojiNames = Array.isArray(myCustomEmojis)
            ? myCustomEmojis.map(e => String(e?.description || e?.name || '').trim()).filter(Boolean)
            : [];
        const customEmojiList = customEmojiNames.length > 0 ? customEmojiNames.join('、') : '暂无可用自定义表情包';
        const personalImageTagInfo = this._buildWechatPersonalImageTagInfo({ targetChat, isGroupChat });
        let systemPrompt = '';
        const overrideReplacements = {
            user: userName,
            chatName: targetChat?.name || charName,
            char: targetChat?.name || charName,
            groupName,
            groupMembers,
            customEmojiList,
            personalImageTagInfo
        };
        const onlineOverridePrompt = this._getOnlineOverridePrompt(promptManager, overrideReplacements);
        if (onlineOverridePrompt) {
            messages.unshift({
                role: 'system',
                content: onlineOverridePrompt,
                name: 'SYSTEM (🧩微信破限词)',
                isPhoneMessage: true
            });
        }

        // 🔥 根据模式选择提示词（非通话模式时）
        if (!callMode) {
            try {
                if (isGroupChat && promptManager?.getPromptForFeature) {
                    // 群聊模式
                    systemPrompt = promptManager.getPromptForFeature('wechat', 'groupChat') || '';

                    // 🔥 获取好友列表用于私聊窗口名
                    const contacts = this.app.wechatData.getContacts() || [];
                    const wechatContactsList = this._formatWechatContactListForPrompt(contacts);

                    // 替换群聊相关变量
                    systemPrompt = systemPrompt
                        .replace(/\{\{groupName\}\}/g, groupName)
                        .replace(/\{\{chatName\}\}/g, '好友完整微信名')
                        .replace(/\{\{groupMembers\}\}/g, groupMembers)
                        .replace(/\{\{wechatContacts\}\}/g, wechatContactsList)
                        .replace(/\{\{customEmojiList\}\}/g, customEmojiList)
                        .replace(/\{\{personalImageTagInfo\}\}/g, personalImageTagInfo);
                    /* [第三期 R3-O3] 群聊节奏读数进提示词。
                     * 为什么要在这里进:本段以前,群聊模式的模型只拿到「群成员有谁」与「历史消息」,
                     * 没有一处告诉它「这一轮该给谁多少台面」—— 于是每轮都是同样那几个人说话、
                     * 同一件往事被六个人各说一遍。读数由内核纯函数产出,
                     * 本处只把它**如实**接进去:读不到就写「读不到」,
                     * 绝不把「没有读数」写成「都可以说」。 */
                    try {
                        const pace = this.app.wechatData.planGroupPace(targetChat?.id, {
                            topic: targetChat?.paceTopic || '',
                            privacy: targetChat?.pacePrivacy || ''
                        });
                        if (pace && pace.line) {
                            systemPrompt += '\n\n【群聊节奏(R3-O3)\n' + pace.line + '\n'
                                + '冷却与未接话题只决定「这一轮谁更适合接」,不要把同一件往事让多人各说一遍;'
                                + '没有到足够资格的人时**允许少说甚至不说**,不要为了凑人数硬塞发言。】';
                        }
                    } catch (_e) { /* 读数取不到就不进:宁可没有这段,也不附一句假的 */ }
                } else if (promptManager?.getPromptForFeature) {
                    // 单聊模式
                    systemPrompt = promptManager.getPromptForFeature('wechat', 'online') || '';
                    // 🔥 替换单聊窗口名变量
                    const chatName = targetChat?.name || charName;
                    systemPrompt = systemPrompt
                        .replace(/\{\{chatName\}\}/g, chatName)
                        .replace(/\{\{commonGroupNames\}\}/g, commonGroupNamesForSingleChat.length > 0 ? commonGroupNamesForSingleChat.join('、') : '无')
                        .replace(/\{\{commonGroupList\}\}/g, commonGroupListForSingleChat || '无')
                        .replace(/\{\{customEmojiList\}\}/g, customEmojiList)
                        .replace(/\{\{personalImageTagInfo\}\}/g, personalImageTagInfo);
                }
                    } catch (e) {
                console.warn('⚠️ 获取微信聊天提示词失败:', e);
            }
        }

        // ========================================
        // 5.6️⃣ [v2.9.0 缝合·葵葵机] 联系人级长期记忆摘要注入
        // 现有微信每轮塞全量（酒馆历史+微信记录），长聊天后关键事实被稀释。
        // 这里注入该联系人/群聊的滚动记忆摘要（事实/承诺/称呼/关系变化/未解决事项），
        // 让 AI 在有限的上下文窗口里优先记住「对这段关系真正重要的事」。
        // ========================================
        try {
            const _memStorage = this.app?.storage || window.VirtualPhone?.storage;
            const _memContactId = targetChat?.id || targetChatId;
            if (_memStorage && _memContactId) {
                const contactMemory = getContactMemory(_memStorage, _memContactId);
                if (contactMemory) {
                    messages.push({
                        role: 'system',
                        content: `【与 ${targetChat?.name || '对方'} 的长期手机聊天记忆】\n${contactMemory}`,
                        name: 'SYSTEM (💭手机记忆)',
                        isPhoneMessage: true
                    });
                }
            }
        } catch (_memErr) {
            console.warn('⚠️ 读取手机聊天记忆摘要失败:', _memErr);
        }

        // ========================================
        // 6️⃣ 当前微信聊天记录 / 通话记录
        // ========================================
        const wechatMessages = this.app.wechatData.getMessages(targetChat.id);
        const latestUserMessageIdSet = new Set(
            (Array.isArray(options.latestUserMessageIds) ? options.latestUserMessageIds : [])
                .map(id => String(id || '').trim())
                .filter(Boolean)
        );
        // 本轮待回复消息会单独放入末尾的“用户最新输入”，不再混入已有聊天记录。
        const latestUserMessages = latestUserMessageIdSet.size > 0
            ? wechatMessages.filter(msg => latestUserMessageIdSet.has(String(msg?.id || '').trim()))
            : [];
        const historyWechatMessages = latestUserMessageIdSet.size > 0
            ? wechatMessages.filter(msg => !latestUserMessageIdSet.has(String(msg?.id || '').trim()))
            : wechatMessages;

        // 🔥 根据聊天类型动态读取限制条数（isGroupChat 和 storage 已在上方声明）
        const wechatLimit = isGroupChat
            ? this._readNonNegativeLimit('wechat-group-chat-limit', 200)
            : this._readNonNegativeLimit('wechat-single-chat-limit', 200);

        // 🔥 展开 call_record 的 transcript 后按交互条数截取
        // 逆序遍历，展开 call_record 内部行数，直到总交互次数达到 wechatLimit
        let recentWechatMessages = [];
        if (wechatLimit > 0) {
            let totalLines = 0;
            let startIdx = historyWechatMessages.length;
            for (let i = historyWechatMessages.length - 1; i >= 0; i--) {
                const msg = historyWechatMessages[i];
                if (msg?.hiddenFromPrompt === true || msg?.isTimeMarker === true || msg?.type === 'time_marker') {
                    continue;
                }
                if (msg.type === 'call_record') {
                    const transcriptCount = Array.isArray(msg.transcript) ? msg.transcript.length : 0;
                    totalLines += msg.status === 'answered' ? transcriptCount + 2 : 1;
                } else {
                    totalLines += 1;
                }
                if (totalLines >= wechatLimit) {
                    startIdx = i;
                    break;
                }
                startIdx = i;
            }
            recentWechatMessages = historyWechatMessages.slice(startIdx);
        }
        const aiImageDataCache = new Map();
        const aiImageNotes = [];
        const aiImageTokenIds = [];

        const musicListeningContext = !callMode
            ? this._buildMusicListeningContext(targetChat, userName)
            : '';
        const catboxCoAdoptContext = !callMode && !isGroupChat
            ? String(this._getCatboxData().getCoAdoptContextForChat?.(targetChat?.id, targetChat?.name || charName) || '').replace(/\{\{user\}\}/g, userName)
            : '';

        const timeManager = window.VirtualPhone?.timeManager;
        const realTimeInfo = this._formatRealDateTime(proactiveMeta.now || storyNowWallFallback(window).ms);
        const useRealTimeForOnlineChat = this._shouldUseRealTimeForOnlineChat(options);
        const storyTimeInfo = timeManager?.getCurrentStoryTime?.();
        const currentTime = useRealTimeForOnlineChat
            ? realTimeInfo.time
            : (storyTimeInfo?.time || '21:30');
        const currentDateTimeText = useRealTimeForOnlineChat
            ? `${realTimeInfo.date} ${realTimeInfo.time}`
            : `${storyTimeInfo?.date || ''} ${storyTimeInfo?.time || currentTime}`.trim();

        const appendWechatChatTranscript = async (chat, messagesForChat, formatOptions = {}) => {
            const includeHeader = formatOptions.includeHeader !== false;
            const includeDates = formatOptions.includeDates !== false;
            const includeVisionImages = formatOptions.includeVisionImages === true;
            let text = includeHeader ? `━━━ ${chat.name} 的聊天记录 ━━━\n` : '';
            let lastDate = null;
            const chatIsGroup = chat?.type === 'group';

            for (const msg of messagesForChat) {
                if (msg?.hiddenFromPrompt === true || msg?.isTimeMarker === true || msg?.type === 'time_marker') {
                    continue;
                }
                const isUser = msg.from === 'me';
                let speaker = isUser ? userName : chat.name;
                if (!isUser && chatIsGroup && msg.from && msg.from !== 'system') {
                    speaker = msg.from;
                }

                if (includeDates && msg.date && msg.date !== lastDate) {
                    text += `--- ${msg.date} ---\n`;
                    lastDate = msg.date;
                }

                const timeStr = msg.time ? `[${msg.time}] ` : '';
                const quoteStr = msg.quote ? `「引用 ${msg.quote.sender}: ${msg.quote.content}」` : '';

                if (msg.from === 'system' || msg.type === 'system') {
                    text += `${timeStr}[系统] ${msg.content || ''}\n`;
                } else if (msg.type === 'call_record') {
                    text += this._formatCallRecordForPrompt(msg, userName, timeStr);
                } else if (msg.type === 'image') {
                    const imageText = this._formatMessageContentForPrompt(msg, chat) || '[图片]';
                    const resolvedImageData = includeVisionImages
                        ? await this._resolveWechatImageForAi(msg.content, aiImageDataCache)
                        : '';
                    if (includeVisionImages && resolvedImageData && resolvedImageData.startsWith('data:image')) {
                        const imgId = `__ST_PHONE_IMAGE_${Date.now()}_${Math.random().toString(36).substr(2, 5)}__`;
                        if (!window.VirtualPhone._pendingImages) {
                            window.VirtualPhone._pendingImages = {};
                        }
                        window.VirtualPhone._pendingImages[imgId] = {
                            url: resolvedImageData,
                            label: imageText
                        };
                        aiImageTokenIds.push(imgId);
                        aiImageNotes.push(`${timeStr}${speaker}: ${quoteStr}${imageText} ${imgId}`);
                        text += `${timeStr}${speaker}: ${quoteStr}${imageText}\n`;
                    } else {
                        text += `${timeStr}${speaker}: ${quoteStr}${imageText}\n`;
                    }
                } else if (msg.type === 'image_prompt') {
                    // 🔥 修复：将 [图片/视频] 标签原样包裹回去
                    text += `${timeStr}${speaker}: ${quoteStr}${this._formatImagePromptTagForPrompt(msg)}\n`;
                } else if (msg.type === 'transfer') {
                    // 🔥 修复：直接将转账状态贴在文字后面
                    const rawStatus = String(msg.status || '').trim();
                    const status = rawStatus === 'received' ? '已收款' : (rawStatus === 'refunded' ? '已退回' : '未收款');
                    text += `${timeStr}${speaker}: ${quoteStr}[转账 ¥${msg.amount}]（状态：${status}）\n`;
                } else if (msg.type === 'redpacket') {
                    const rawStatus = String(msg.status || '').trim();
                    const claims = Array.isArray(msg.claims) ? msg.claims : [];
                    const status = rawStatus === 'opened' ? '已领取' : (rawStatus === 'refunded' ? '已退回' : (claims.length > 0 ? '部分领取' : '未领取'));
                    const transcriptIsGroup = chat?.type === 'group';
                    const packetMode = String(msg.packetMode || '').trim();
                    const isGroupPacket = transcriptIsGroup && (msg.isGroupPacket === true || packetMode === 'group_lucky' || packetMode === 'group_average');
                    const recipientName = String(msg.recipientName || msg.targetName || '').trim();
                    const claimText = claims.length > 0
                        ? `｜已领取：${claims.map(claim => `${claim.name || '群成员'} ¥${Number.parseFloat(claim.amount || 0).toFixed(2)}`).join('、')}`
                        : '';
                    let packetText = '';
                    if (isGroupPacket) {
                        const packetType = packetMode === 'group_average' ? '均分红包' : '拼手气红包';
                        const amount = Number.parseFloat(msg.amount || 0);
                        const amountText = Number.isFinite(amount) ? `¥${amount.toFixed(2)}` : '金额未知';
                        const packetCount = Math.max(0, Number.parseInt(msg.count || msg.packetCount || 0, 10) || 0);
                        const groupStatus = rawStatus === 'opened' ? '已领完' : (rawStatus === 'refunded' ? '已退回' : (claims.length > 0 ? '部分领取' : '未领取'));
                        packetText = `[群红包｜类型：${packetType}｜总金额：${amountText}｜红包个数：${packetCount || '未记录'}]（状态：${groupStatus}${claimText}）`;
                    } else if (transcriptIsGroup && recipientName) {
                        packetText = `[给${recipientName}的红包 ¥${msg.amount}]（状态：${status}）`;
                    } else {
                        packetText = `[红包 ¥${msg.amount}]（状态：${status}）`;
                    }
                    text += `${timeStr}${speaker}: ${quoteStr}${packetText}\n`;
                } else if (msg.type === 'location') {
                    const locationText = String(msg.locationText || msg.locationAddress || msg.content || '').trim();
                    text += `${timeStr}${speaker}: ${quoteStr}[定位]（${locationText || '未知位置'}）\n`;
                } else if (msg.type === 'catbox_care_card') {
                    const noteText = msg.catboxNote ? `，留言：${msg.catboxNote}` : '';
                    text += `${timeStr}${speaker}: ${quoteStr}[猫盒照顾] 使用 ${msg.catboxItemName || '零食'}x${msg.catboxQuantity || 1}${noteText}\n`;
                } else {
                    const lineText = this._formatMessageContentForPrompt(msg, chat);
                    text += `${timeStr}${speaker}: ${quoteStr}${lineText || ''}\n`;
                }
            }
            return text.trim();
        };

        // 先统一构建微信聊天历史（文本 + 图片 + 通话记录），通话模式也复用这段上下文
        let wechatTranscript = '';
        if (isProactive && !callMode) {
            const transcriptSections = [];
            const allWechatChats = this.app.wechatData.getChatList();
            for (const chat of allWechatChats) {
                const limit = chat?.type === 'group'
                    ? this._readNonNegativeLimit('wechat-group-chat-limit', 200)
                    : this._readNonNegativeLimit('wechat-single-chat-limit', 200);
                if (limit <= 0) continue;
                const chatMessages = this.app.wechatData.getMessages(chat.id).slice(-limit);
                if (chatMessages.length === 0) continue;
                const section = await appendWechatChatTranscript(chat, chatMessages);
                if (section) transcriptSections.push(section);
            }
            if (transcriptSections.length > 0) {
                wechatTranscript = '【📱 手机微信已有消息】\n';
                wechatTranscript += `⏰ 当前时间：${currentTime}\n`;
                wechatTranscript += `以下是用户手机已经存在的微信消息记录。使用微信时，请严格遵守当前微信模式规则，不得重复已有聊天记录内容。\n\n`;
                wechatTranscript += transcriptSections.join('\n\n');
            }
        } else {
            if (recentWechatMessages.length > 0) {
                wechatTranscript = '【📱 手机微信已有消息】\n';
                wechatTranscript += `⏰ 当前时间：${currentTime}\n`;
                wechatTranscript += `以下是用户手机已经存在的微信消息记录。使用微信时，请严格遵守当前微信模式规则，并严格执行【微信线下模式】关于历史消息不可重复生成的约束，不得重复已有聊天记录内容。\n`;
                wechatTranscript += `\n`;
                wechatTranscript += await appendWechatChatTranscript(targetChat, recentWechatMessages);
            }
        }
        const formattedLatestUserInput = !isProactive && !callMode && latestUserMessages.length > 0
            ? await appendWechatChatTranscript(targetChat, latestUserMessages, {
                includeHeader: false,
                includeDates: false,
                includeVisionImages: true
            })
            : '';
        const phoneCallHistoryContext = !isGroupChat
            ? this._buildPhoneCallHistoryContextForSingleChat(targetChat, userName)
            : '';
        const phoneSmsHistoryContext = !isGroupChat
            ? this._buildPhoneSmsHistoryContextForSingleChat(targetChat, userName)
            : '';
        const singleChatMomentsContext = !isGroupChat
            ? this._buildSingleChatMomentsContext(targetChat, userName)
            : '';

        if (!callMode && catboxCoAdoptContext) {
            messages.push({
                role: 'system',
                content: catboxCoAdoptContext,
                name: 'SYSTEM (猫盒共同收养)',
                isPhoneMessage: true
            });
        }

        if (systemPrompt) {
            messages.push({
                role: 'system',
                content: systemPrompt,
                name: isGroupChat ? 'SYSTEM (👥群聊模式)' : 'SYSTEM (📱手机聊天)',
                isPhoneMessage: true
            });
        }

        if (isGroupChat && !callMode) {
            messages.push({
                role: 'system',
                content: [
                    '【微信群红包专用规则】',
                    '群聊红包不能套用单聊的 [红包 ¥金额] 格式，必须根据红包类型输出不同标签；定向红包也不要显示单聊红包的备注文字。',
                    '1. 用户在群里指定发给某一位群成员时，只显示为：[给群友名字的红包 ¥20.00]（状态：未领取），不要显示单聊红包的备注文字。',
                    '2. 群成员领取指定红包时，只输出独立标签：[领取红包]；只有被指定的群成员本人可以领取，其他成员不要替领。',
                    '3. 用户发送拼手气或均分群红包后，聊天记录会显示完整类型、总金额、红包个数和状态。群成员也可以主动发送群红包，但必须单独输出完整标签，例如：群友A：[群红包｜类型：拼手气红包｜总金额：¥10.00｜红包个数：4]，或群友A：[群红包｜类型：均分红包｜总金额：¥10.00｜红包个数：4]；不要只输出缺少金额和个数的 [群红包]。',
                    '4. 拼手气红包由不同群成员领取，每次只能由一名群成员输出：[领取拼手气红包¥xx.xx]；每位成员金额可以不同，但所有领取金额之和绝对不能超过红包总额，最后一位领取者获得红包剩余余额。',
                    '5. 均分红包由不同群成员领取，每次输出：[领取均分红包¥xx.xx]；每位成员金额应按红包总额和个数平均分配，最后一位领取者获得因小数取整产生的剩余余额。',
                    '6. 用户本人可以点击领取自己发出的拼手气或均分群红包；AI 群成员发送者不要领取自己发出的红包。其他真实群成员均可领取，每名成员只能领取一次，领取人数不能超过红包个数。',
                    '7. 用户本人通过点击群红包领取（包括自己发出的群红包），系统会自动随机结算金额；你不得替用户输出领取标签。群成员领取时必须使用真实群成员名字，例如：群友B：[领取拼手气红包¥2.80]。',
                    '8. 红包发送和领取标签必须单独成条，不要和普通聊天文字、动作描写或解释混在同一标签内。',
                    '除非用户明确要求，不要擅自改变红包类型、总金额、红包个数、领取状态或群成员名单。'
                ].join('\n'),
                name: 'SYSTEM (👥微信群红包规则)',
                isPhoneMessage: true
            });
        }
        if (isProactive && !callMode) {
            const proactiveRules = this._buildOnlineProactiveRules({
                userName,
                targetChat,
                customEmojiList,
                proactiveMeta
            });
            if (proactiveRules) {
                messages.push({
                    role: 'system',
                    content: proactiveRules,
                    name: 'SYSTEM (微信线上主动触发规则)',
                    isPhoneMessage: true
                });
            }
        }

        // 🔥 通话模式：将通话规则、当前微信聊天历史、本次通话输入分开注入
        if (callMode) {
            const promptManager = window.VirtualPhone?.promptManager;
            const promptFeature = this._getCallPromptFeature(callMode, targetChat);
            const contacts = this.app.wechatData.getContacts() || [];
            const wechatContactsList = this._formatWechatContactListForPrompt(contacts);

            let callSystemPrompt = '';
            if (promptManager?.getPromptForFeature) {
                callSystemPrompt = promptManager.getPromptForFeature('wechat', promptFeature) || '';
            }

            callSystemPrompt = callSystemPrompt
                .replace(/\{\{user\}\}/g, userName)
                .replace(/\{\{char\}\}/g, targetChat.name)
                .replace(/\{\{groupName\}\}/g, groupName)
                .replace(/\{\{groupMembers\}\}/g, groupMembers)
                .replace(/\{\{wechatContacts\}\}/g, wechatContactsList);

            if (callSystemPrompt) {
                messages.push({
                    role: 'system',
                    content: callSystemPrompt,
                    name: `SYSTEM (${isGroupChat ? '群' : ''}${callMode === 'video' ? '视频' : '语音'}通话)`,
                    isPhoneMessage: true
                });
            }


            if (contactProfileMessage) {
                messages.push(contactProfileMessage);
            }

            if (phoneCallHistoryContext) {
                messages.push({
                    role: 'system',
                    content: phoneCallHistoryContext,
                    name: 'SYSTEM (通话 App 记录)',
                    isPhoneMessage: true
                });
            }

            if (phoneSmsHistoryContext) {
                messages.push({
                    role: 'system',
                    content: phoneSmsHistoryContext,
                    name: 'SYSTEM (短信 App 记录)',
                    isPhoneMessage: true
                });
            }

            if (singleChatMomentsContext) {
                messages.push({
                    role: 'system',
                    content: singleChatMomentsContext,
                    name: 'SYSTEM (朋友圈记录)',
                    isPhoneMessage: true
                });
            }

            if (wechatTranscript) {
                messages.push({
                    role: 'system',
                    content: wechatTranscript,
                    name: 'SYSTEM (微信记录)',
                    isPhoneMessage: true
                });
            }

            if (prompt) {
                messages.push({
                    role: 'user',
                    content: prompt,
                    isPhoneMessage: true
                });
            }
        } else {
            if (contactProfileMessage) {
                messages.push(contactProfileMessage);
            }
            if (phoneCallHistoryContext) {
                messages.push({
                    role: 'system',
                    content: phoneCallHistoryContext,
                    name: 'SYSTEM (通话 App 记录)',
                    isPhoneMessage: true
                });
            }
            if (phoneSmsHistoryContext) {
                messages.push({
                    role: 'system',
                    content: phoneSmsHistoryContext,
                    name: 'SYSTEM (短信 App 记录)',
                    isPhoneMessage: true
                });
            }
            if (singleChatMomentsContext) {
                messages.push({
                    role: 'system',
                    content: singleChatMomentsContext,
                    name: 'SYSTEM (朋友圈记录)',
                    isPhoneMessage: true
                });
            }
            if (wechatTranscript) {
                messages.push({
                    role: 'system',
                    content: wechatTranscript,
                    name: 'SYSTEM (微信记录)',
                    isPhoneMessage: true
                });
            }
            if (musicListeningContext) {
                messages.push({
                    role: 'system',
                    content: musicListeningContext,
                    name: 'SYSTEM (一起听歌)',
                    isPhoneMessage: true
                });
            }
        }

        // ========================================
        // 7️⃣ 末尾追加模式强化提示
        // ========================================
        let currentModeName = '微信单聊';
        if (callMode === 'video') currentModeName = isGroupChat ? '微信群视频通话' : '微信视频通话';
        else if (callMode === 'voice') currentModeName = isGroupChat ? '微信群语音通话' : '微信语音通话';
        else if (isGroupChat) currentModeName = '微信群聊';

        let finalUserContent = isProactive
            ? `现在你处于微信线上主动触发模式。线上主动触发时，微信好友或微信群需要主动联系${userName}。请根据以上所有信息、微信单聊规则和微信群聊规则，主动生成新的线上微信消息。`
            : `现在你处于${currentModeName}的模式，请根据以上所有信息，遵守回复格式，自然承接用户的消息进行回复。`;
        if (!callMode) {
            if (isGroupChat) {
                finalUserContent += '\n群聊场景下，通话前后的发言仍需使用“发送者: 内容”格式，且发送者必须是群成员。';
            }

            const latestUserInput = String(formattedLatestUserInput || prompt || '').trim();
            if (latestUserInput) {
                finalUserContent += isProactive
                    ? `\n\n【线上主动触发背景】\n${latestUserInput}`
                    : `\n\n【用户最新输入】\n${formattedLatestUserInput ? latestUserInput : `${userName}: ${latestUserInput}`}`;
            }
            finalUserContent += '\n\n【本轮约束】';
            finalUserContent += '\n- 输出可以由两个并行数据块组成：标准 <wechat>...</wechat> 微信回复，以及已注入世界书要求的独立 {"moments":[...]} 朋友圈 JSON。朋友圈 JSON 必须放在 </wechat> 之后，不得写进聊天窗口；没有朋友圈动态时可省略该 JSON。';
            if (isProactive) {
                const elapsedMinutes = Math.max(0, Number.parseInt(proactiveMeta.elapsedMinutes, 10) || 0);
                const intervalMinutes = Math.max(1, Number.parseInt(proactiveMeta.intervalMinutes, 10) || 1);
                finalUserContent += useRealTimeForOnlineChat
                    ? `\n- 【现实时间】当前现实时间为 ${currentDateTimeText}；距离上次线上主动触发约 ${elapsedMinutes} 分钟，用户设置的触发间隔为 ${intervalMinutes} 分钟。`
                    : `\n- 【剧情时间】当前剧情时间为 ${currentDateTimeText || currentTime}；现实距离上次线上主动触发约 ${elapsedMinutes} 分钟，用户设置的触发间隔为 ${intervalMinutes} 分钟。`;
                finalUserContent += '\n- 本轮不是用户刚刚发消息，而是线上模式定时主动触发；你必须让合适的微信好友或微信群主动联系用户。';
                finalUserContent += '\n- 微信消息部分必须只包含一个 <wechat>...</wechat> 标签；允许按上一条并行输出协议在标签后追加独立 moments JSON，除此之外禁止解释或输出其他标签外文字。';
                finalUserContent += '\n- 必须同时审视【手机微信已有消息】里的单聊窗口和群聊窗口；可以选择一个最合理的单聊、一个最合理的群聊，或在同一个 <wechat> 中输出多个合理窗口。';
                finalUserContent += '\n- 窗口名必须来自已有微信聊天记录窗口，且格式沿用现有微信线上单聊/群聊规则。';
                finalUserContent += `\n- 所有新增消息都必须是发给手机主人“${userName}”的线上微信消息；禁止替${userName}发言。`;
                finalUserContent += '\n- 单聊窗口继续遵守微信单聊模式；群聊窗口继续遵守微信群聊模式，群内发送者必须来自该群成员白名单。';
                finalUserContent += useRealTimeForOnlineChat
                    ? '\n- 消息时间必须按当前现实时间或当前窗口最后一条已存在消息之后自然推进。'
                    : '\n- 消息时间必须按当前剧情时间或当前窗口最后一条已存在消息之后自然推进。';
            } else if (!isGroupChat) {
                finalUserContent += `\n- 【方向锁定】当前微信单聊窗口是“${targetChat?.name || charName}”；手机主人/用户本人是“${userName}”。你只能扮演“${targetChat?.name || charName}”给“${userName}”发新增微信消息。`;
                finalUserContent += `\n- 即使角色卡主角、酒馆 assistant 或正文叙事视角不是“${targetChat?.name || charName}”，当前微信单聊也必须以“${targetChat?.name || charName}”的身份和口吻回复；角色卡和正文只作为背景参考。`;
                finalUserContent += `\n- 【用户最新输入】是“${userName}”刚刚发出的消息，只能作为被回复的内容；禁止把“${userName}”当成聊天对象、联系人、窗口名或回复发送者，禁止输出“${userName}:”、用户:、玩家:。`;
                finalUserContent += '\n- 微信消息内容必须是角色真实打进聊天框里的文字；禁止写动作、环境、神态、写字过程、语气说明，禁止出现“顿了顿/指尖悬停/又补了一条/语气里”等叙事句。';
            }
            finalUserContent += isProactive
                ? '\n- 只输出新的主动微信消息；不得重复任何已有微信消息，也不得把正文里刚发生的对白原样复读成微信消息。'
                : '\n- 只输出当前微信窗口的新增回复；严禁重复“手机微信已有消息”中已经存在的微信消息，严禁将正文里刚发生的对白重复成微信消息。';
            finalUserContent += '\n- 可以基于正文最新事件、情绪、地点变化作出自然回应，但回复必须是新的微信内容。';
            finalUserContent += '\n- 消息时间必须承接当前窗口最后一条已存在消息的时间并向后推进。';
        }

        // 只把本轮最新用户输入中的图片附加到 user 消息末尾；历史图片仅保留文字说明。
        if (!callMode && aiImageTokenIds.length > 0 && aiImageNotes.length > 0) {
            finalUserContent += '\n\n[以下是本轮用户最新输入中的图片，请结合上方时间线理解图片内容]\n';
            aiImageNotes.forEach(note => {
                finalUserContent += `${note}\n`;
            });
        }

        messages.push({
            role: 'user',
            content: finalUserContent,
            name: 'USER (系统指令)',
            isPhoneMessage: true
        });
        /* [v4.88.0] 话题沉醉守卫（越线一轮才注入，其余轮只推进读数）。 */
        try {
            this._saturationFace = this._applySaturationGuard(messages, targetChat?.id || '', prompt);
        } catch (_e) { /* 守卫坏了不影响发送 */ }

        return messages;
    }

    _buildOnlineProactiveRules({ userName = '用户', targetChat = null, customEmojiList = '', proactiveMeta = {} } = {}) {
        const promptManager = window.VirtualPhone?.promptManager;
        const realTimeInfo = this._formatRealDateTime(proactiveMeta.now || storyNowWallFallback(window).ms);
        const timeManager = window.VirtualPhone?.timeManager;
        const useRealTimeForOnlineChat = this._shouldUseRealTimeForOnlineChat();
        const storyTimeInfo = timeManager?.getCurrentStoryTime?.();
        const currentDateTimeText = useRealTimeForOnlineChat
            ? `${realTimeInfo.date} ${realTimeInfo.time}`
            : `${storyTimeInfo?.date || ''} ${storyTimeInfo?.time || ''}`.trim();
        const chats = this.app.wechatData.getChatList();
        const contacts = this.app.wechatData.getContacts?.() || [];
        const wechatContactsList = this._formatWechatContactListForPrompt(contacts);
        const allPersonalImageTagInfo = this._formatPersonalImageTagRows(contacts.map(contact => ({
            name: contact?.name,
            tags: contact?.naiPromptTags || contact?.imageTags
        })));

        const normalizePrompt = (text, replacements = {}) => {
            let out = String(text || '').trim();
            Object.entries(replacements).forEach(([key, value]) => {
                out = out.replace(new RegExp(`\\{\\{${this._escapeRegExp(key)}\\}\\}`, 'g'), String(value ?? ''));
            });
            return out.trim();
        };

        let singlePrompt = '';
        let groupPrompt = '';
        try {
            const sampleSingle = chats.find(chat => chat?.type !== 'group') || targetChat || {};
            const sampleGroup = chats.find(chat => chat?.type === 'group') || {};
            const groupMembers = sampleGroup?.type === 'group'
                ? this._formatGroupMembersForPrompt(this._collectGroupParticipantsForFilter(sampleGroup, this._safeGetContext())).join('、')
                : '请参考【手机微信已有消息】中各群聊窗口的群成员白名单';
            singlePrompt = normalizePrompt(promptManager?.getPromptForFeature?.('wechat', 'online') || '', {
                chatName: sampleSingle?.name || '候选微信好友',
                commonGroupNames: '按【手机微信已有消息】判断',
                commonGroupList: '按【手机微信已有消息】判断',
                customEmojiList,
                personalImageTagInfo: this._buildWechatPersonalImageTagInfo({ targetChat: sampleSingle, isGroupChat: false })
            });
            groupPrompt = normalizePrompt(promptManager?.getPromptForFeature?.('wechat', 'groupChat') || '', {
                groupName: sampleGroup?.name || '候选微信群',
                groupMembers,
                wechatContacts: wechatContactsList,
                chatName: '好友完整微信名',
                customEmojiList,
                personalImageTagInfo: sampleGroup?.type === 'group'
                    ? this._buildWechatPersonalImageTagInfo({ targetChat: sampleGroup, isGroupChat: true })
                    : allPersonalImageTagInfo
            });
        } catch (e) {
            console.warn('⚠️ 构建微信线上主动触发规则失败:', e);
        }

        const elapsedMinutes = Math.max(0, Number.parseInt(proactiveMeta.elapsedMinutes, 10) || 0);
        const intervalMinutes = Math.max(1, Number.parseInt(proactiveMeta.intervalMinutes, 10) || 1);

        return [
            '【微信线上主动触发】',
            useRealTimeForOnlineChat
                ? `当前现实时间：${currentDateTimeText}`
                : `当前剧情时间：${currentDateTimeText || '未知'}`,
            `距离上次线上主动触发约 ${elapsedMinutes} 分钟；用户设置的自动触发间隔为 ${intervalMinutes} 分钟。`,
            '这是线上模式定时主动触发，不是用户主动发消息。你必须复用下方微信线上单聊和微信群聊规则，输出标准 <wechat> 标签，让合适的好友或群聊主动联系用户。',
            '',
            singlePrompt ? `【复用：微信线上单聊提示词】\n${singlePrompt}` : '',
            groupPrompt ? `【复用：微信群聊提示词】\n${groupPrompt}` : ''
        ].filter(Boolean).join('\n\n');
    }

    /* [v4.157.0 · R22-O2] 视频通话界面已抽到 ./chat-call-core.js（这里只留指针）。
     * **不留第二份实现**：原型混入在文件末尾 Object.assign(ChatView.prototype, chatCallCore)，
     * 方法里的 this 仍是本实例，全部调用点一行未改。 */
    /* [v4.157.0 · R22-O2] 语音通话界面已抽到 ./chat-call-core.js（这里只留指针）。
     * **不留第二份实现**：原型混入在文件末尾 Object.assign(ChatView.prototype, chatCallCore)，
     * 方法里的 this 仍是本实例，全部调用点一行未改。 */
}

/* [v4.157.0 · R22-O1] 渲染内核原型混入（实现见 ./chat-render-core.js） */
Object.assign(ChatView.prototype, chatRenderCore);

/* [v4.157.0 · R22-O2] 通话界面原型混入（实现见 ./chat-call-core.js） */
Object.assign(ChatView.prototype, chatCallCore);
/* [R25-O1] 文本解析内核原型混入（实现见 ./chat-text-core.js） */
Object.assign(ChatView.prototype, chatTextCore);
/* [R27-O16] 媒体/表情内核原型混入（实现见 ./chat-media-core.js） */
Object.assign(ChatView.prototype, chatMediaCore);
/* [R27-O16] 互动面板内核原型混入（实现见 ./chat-panel-core.js） */
Object.assign(ChatView.prototype, chatPanelCore);
