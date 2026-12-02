import { phoneNotice, phoneConfirm, phonePrompt } from '../../config/phone-feedback.js';
/* ========================================================
 *  RubyPhone — SillyTavern 虚拟智能手机 UI
 *  作者 (Author): LonSha
 *
 * 本仓为独立实现（Zero-Database Architecture），不含任何第三方未授权代码。
 * 对外显示名统一为 RubyPhone。
 *
 * 版权 (c) 2026 LonSha。采 MIT 许可。
 * ======================================================== */
// 微信APP主程序
import { ChatView } from './chat-view.js?v=20260906-chat-background-sync-fix';
import { ContactsView } from './contacts-view.js';
import { MomentsView } from './moments-view.js?v=20260802-chat-moments-feed';
import { WechatData } from './wechat-data.js?v=20260906-global-chat-background-sync';
import { ImageCropper } from '../settings/image-cropper.js';
/* [v4.29.0 · R4-X7] 群聊投票接线件（取数 / 持起点 / 落点形状）。
 *   判定词与标签表**只许内核一份**（config/group-vote-contract.js），本件只转发。 */
import { GroupVote } from './group-vote.js';
import { GatheringWire, replyIdOfWord, GP_MESSAGE_KINDS } from './gathering-wire.js';
/* 答复标签走**内核唯一映射**（视图不写第二份映射表）。 */
import { replyLabel, gatherIdOfMessage } from '../../config/gathering-plan.js';
/* [v4.113.0 · R13-X3] 「就地办」动作条（纯旁路：本文件不改 chat-view 一个字节）。
 *   本文件只负责三件事：造一个实例、在 setContent 之后叫它挂上去、在设置页给一个开关。
 *   候选怎么算、写不写盘一律在 `config/inline-action*.js`，这里不重算任何一格。 */
import { InlineActionBar } from './inline-action-bar.js';
/* [v4.39.0 · R5-X4] 传闻源头契约（纯契约：只做读数与归一，不判内容真假）。
 *   本 App 只把「这一条消息在传闻面上的读数」取好交给视图 ——
 *   **独立来源怎么算**只许契约件那一份口径（视图再算一遍必然漂移）。 */
import {
  RUMOR_STATES, RUMOR_ORIGINS, RUMOR_LIMITS, RUMOR_FORBIDDEN_KEYS,
  planRumorState, normalizeRumorFace, rumorLineOf, corroborationLineOf,
  rumorRowsOf, rumorSelfCheck
} from '../../config/rumor-source-contract.js';
/* [v4.40.0 · R5-X5] 共同往事选择器（纯契约：只判「这一组里谁能说哪件旧事」）。
 *   与 R5-X4 的「独立来源」同规：**判不了**（有人没知情数据）必须与**不知情**分形。 */
import {
  SHARED_STATES, SHARED_ITEM_STATES, SHARED_FORBIDDEN_KEYS, SHARED_LIMITS,
  membersKeyOf, normalizeSharedItem, buildSharedPast, sharedPastLine,
  sharedItemRows, handoffGate, sharedPastSelfCheck
} from '../../config/shared-past-contract.js';
import { formatWechatChatListTime } from './chat-list-time.js?v=20260717-wechat-list-time';
/* [R25-X4] 会话列表的时刻/日期跟随时间格式真源（12/24 制 · 日期顺序）。
 *   旧行为：chat-list-time 硬拼 MM/DD，改设置对列表无效。 */
import { readFormatSettings as readTimeFormatSettings } from '../../config/time-format.js';
/* [v4.157.0 · R22] 四座桥接入本 App（各自只判一格，写盘/取数归本层）：
 *   X1 置顶排序、O4 消息全文搜索、X7 气泡主题、X8 剧情内剪贴板、O9 未读角标单口径。 */
import { searchMessages } from '../../config/msg-search.js?v=4.157.0&r=20261116-r22';
import { clipboardState, clipboardNote } from '../../config/cross-app-clipboard.js?v=4.157.0&r=20261116-r22';
import { bubbleTheme, bubbleThemeNote } from '../../config/chat-bubble-theme.js?v=4.157.0&r=20261116-r22';
import { badgeOf } from '../../config/unread-badge.js?v=4.157.0&r=20261116-r22';
import { orderChats as _r22OrderChatsX1 } from '../../config/pin-top.js?v=4.157.0&r=20261116-r22';
import { storyNowWallFallback } from '../../config/time-source.js';
// [v2.27.0] 登记制 + 事件契约（手写 window._xxxBound guard 与字面量事件名收敛到单一真源）
import { globalRuntime, onceFlag } from '../../config/runtime-lifecycle.js';
import { PHONE_EVENTS, makePhoneEvent } from '../../config/phone-events.js';

import {
    DEFAULT_WECHAT_CHAT_STYLE_ID,
    WECHAT_NATIVE_CHAT_STYLE_ID,
    getBuiltinWechatChatStyleProfiles
} from './chat-style-presets.js?v=20260906-wechat-back-color';

const CHAT_CSS_VALUE_KEY = 'phone_global_chat_css';
const CHAT_CSS_PROFILES_KEY = 'phone_chat_css_profiles';
const CHAT_CSS_ACTIVE_PROFILE_KEY = 'phone_chat_css_active_profile';

export class WechatApp {
    constructor(phoneShell, storage) {
        this.phoneShell = phoneShell;
        this.storage = storage;
        this.wechatData = new WechatData(storage);
        this.currentView = 'chats';
        this.currentChat = null;
        this._avatarPool = { male: [], female: [], male_elder: [], female_elder: [], all: [] };
        this._avatarPoolLoaded = false;
        this._avatarPoolLoading = false;
        this._avatarPoolPromise = null;
        this._missingAvatarPaths = new Set();
        this._isAvatarManagerOpen = false;
        this._wechatPanelMode = 'main'; // main | settings | avatar-manager
        this._isWalletEvaluating = false;
        this._walletLedgerMonth = '';
        this._walletLedgerType = 'all';

        // 初始化视图
        this.chatView = new ChatView(this);
        this.contactsView = new ContactsView(this);
        this.momentsView = new MomentsView(this);
        /* [v4.29.0 · R4-X7] 群聊投票面：只持「用户点了哪个选项」，读数一律现取。 */
        this.groupVote = new GroupVote(this);
        /* [v4.124.0 · R14-X2] 多人邀约接线件：只持「用户在看哪一场、点了哪个时段」，
         *   逐人答复与阶段判定一律现取（内核 + 台账）。 */
        this.gathering = new GatheringWire(this);
        /* [v4.113.0 · R13-X3] 动作条：动作条是一层**旁路 DOM**，
         *   它不知道消息怎么画的，只知道画完了在哪里再挂一层。 */
        this.inlineBar = new InlineActionBar(this);
        this._ensureWechatAvatarPoolLoaded();

        // 加载样式
        this._ensureChatCssPresetState();
        this.loadStyles();
        // 应用用户自定义会话样式（气泡/头像框）
        this._applyCustomChatStyle(this._getUserCustomChatCss());

        // 🔥 监听滑动返回事件 (防止切换聊天导致重复绑定)
        // [v2.27.0] 手写 window._xxxBound guard 收敛到 onceFlag，并把 window 监听器
        //   纳入登记层（window 跨会话存活，旧写法一旦注册就无回收面）。
        if (onceFlag('wechatSwipeBack')) {
            globalRuntime.addListener(window, PHONE_EVENTS.SWIPE_BACK, () => {
                if (window.VirtualPhone && window.VirtualPhone.wechatApp) {
                    window.VirtualPhone.wechatApp.handleSwipeBack();
                }
            }, false, 'wechat:swipe-back');
        }
    }

    // 🔥 处理滑动返回（智能模拟点击原生返回按钮）
    /* ========== [v4.40.0 · R5-X5] 群聊前的共同往事选择器 ========== */
    /**
     * 上游共享往事面在不在（**只判「有没有那口」**，不判数据）。
     */
    _sharedPastPlugin() {
        try {
            const win = (typeof window !== 'undefined') ? window : globalThis;
            return win ? win.LonShaMemory : null;
        } catch (_e) { return null; }
    }
    /** 上一次预览的成员指纹（**换会话整块作废**：那是本会话的现场）。 */
    sharedPastPrevKey() {
        return String(this._sharedPastKey || '');
    }
    /**
     * 一次取齐**当前这一组**的共享往事面（只读：本层不判谁该知道、不推算亲密度）。
     *
     * 【取数从哪来】上游 `sharedPastOf(members, opts)`（M5-X5，本版未实现）——
     *   上游不在场时按计划原文落**纯本地降级**：从本机既有的关系回忆册
     *   （`wechatData` 的群成员 + 会话里的旧事）取，**没有知情名单的一律判不了**。
     *
     * @param {Array<string>} members 当前选中的组员
     * @returns {{state:string, line:string, gate:object, rows:Array, face:object}}
     */
    sharedPastPack(members) {
        const group = Array.isArray(members) ? members.filter(Boolean).map((x) => String(x).trim()).filter(Boolean) : [];
        const plugin = this._sharedPastPlugin();
        const hasFace = !!(plugin && typeof plugin.sharedPastOf === 'function');
        let recv = null;
        if (hasFace) {
            try { recv = plugin.sharedPastOf(group, {}) || null; }
            catch (_e) { recv = { thrown: true }; }
        } else {
            recv = this._localSharedPast(group);
        }
        const face = buildSharedPast(Object.assign({}, (recv && typeof recv === 'object') ? recv : {}, {
            members: group,
            /* ★ 上一次指纹原样带上：**成员一变，旧预览整块作废**（验收原文那一格）。 */
            prevKey: this.sharedPastPrevKey(),
        }));
        return {
            state: face.state, face: face, line: sharedPastLine(face),
            gate: handoffGate(face), rows: sharedItemRows(face),
        };
    }
    /**
     * 本机可判的旧事（**只给能判的**：没有知情名单的一律留空 ⇒ 契约件判不了）。
     *   为什么不从「同群成员都见过这条消息」推知情：见计划原文
     *   「不做：不从亲密度推定群成员知情」——同群只证明「都在这群里」，
     *   证明不了「都看过这条」。
     */
    _localSharedPast(group) {
        const out = [];
        try {
            const chatId = this.currentChat?.id;
            const all = this.wechatData?.getMessages?.(chatId) || [];
            const seen = new Set();
            for (const m of all) {
                const text = String(m?.content == null ? '' : m.content).trim();
                if (!text || seen.has(text)) continue;
                seen.add(text);
                /* ★ **不填 knowers**：本机没有知情数据 ⇒ 契约件判 `unknown`
                 *   「判不了」—— 那正是计划原文要求的「无知情数据提示无法判定」。 */
                out.push({ id: String(m?.id || ''), label: text.slice(0, 40) });
                if (out.length >= SHARED_LIMITS.items) break;
            }
        } catch (_e) { /* 取不到即不声明 */ }
        return { items: out, members: group };
    }
    /**
     * 记下本次预览的成员指纹（**交接前**由视图调用）。
     *   为什么要有这一步：验收原文要求「加入丙后重新预览移除秘密，不能沿旧草稿一键误发」——
     *   故每次预览都要把「这次是哪一组」记下来，下次成员变了才判得出作废。
     */
    sharedPastMark() {
        this._sharedPastKey = membersKeyOf(Array.isArray(this._sharedPastMembers) ? this._sharedPastMembers : []);
        return this._sharedPastKey;
    }
    /** 记下本次预览的成员（与 mark 配对使用）。 */
    sharedPastSetMembers(members) {
        this._sharedPastMembers = Array.isArray(members) ? members.slice() : [];
        return this._sharedPastMembers.length;
    }
    /** 共同往事契约件自检的**真消费点**（方法名与 import 不同名，防同类遮蔽）。 */
    sharedPastContractSelfCheck() {
        try { return sharedPastSelfCheck(); }
        catch (_e) { return { problems: ['自检抛了:' + String((_e && _e.message) || _e)], states: 0, itemStates: 0 }; }
    }

    /* ========== [v4.39.0 · R5-X4] 传闻源头读数（只转发，不重判） ========== */
    /**
     * 上游传闻面出口在不在（**只判「有没有那口」**，不判数据）。
     *   严格判 `typeof === 'function'`（与物品卡/目标树同规）。
     */
    _rumorPlugin() {
        try {
            const win = (typeof window !== 'undefined') ? window : globalThis;
            return win ? win.LonShaMemory : null;
        } catch (_e) { return null; }
    }
    /**
     * 一条消息在传闻面上的读数（**只读**：本层不判内容真假、不判独立来源）。
     *
     * 【取数从哪来】上游 `rumorSources(claim, opts)`（M5-X4，本版未实现）——
     *   上游不在场时按计划原文落**纯本地降级**：只有本机可见的转发痕迹
     *   （同群同文的多次出现）能算「转述」，而**独立来源一律判不了**（不硬算）。
     *
     * @param {object} message 微信消息对象
     * @returns {{state:string, line:string, corroboration:string, rows:Array, face:object}}
     */
    rumorFaceOf(message) {
        const msg = (message && typeof message === 'object') ? message : {};
        const claim = String(msg.content == null ? '' : msg.content).trim();
        const plugin = this._rumorPlugin();
        const hasFace = !!(plugin && typeof plugin.rumorSources === 'function');
        /* 本地可见的转发痕迹：同群同文的其它条数（**只算转述，不算独立来源**）。 */
        const local = this._localRetellOf(msg);
        /* ★ 上游不在场时**照样**把本机痕迹交下去（哪怕是空数组）：
         *   空数组 ⇒ 契约件判 `no-chain`「这一条没有可回溯来源」——
         *   那比 `absent`「读不到从哪来」对用户有用得多，且两者**不同形**
         *   （本仓最贵的形态：把「确实没记来源」与「读不到」压成一格）。 */
        const recv = hasFace
            ? (() => {
                try { return plugin.rumorSources(claim, { messageId: String(msg.id || '') }) || null; }
                catch (_e) { return { thrown: true, claim: claim }; }
            })()
            : { claim: claim, sources: local, refutes: [] };
        const face = normalizeRumorFace(recv);
        return {
            state: face.state, face: face,
            line: rumorLineOf(face), corroboration: corroborationLineOf(face),
            rows: rumorRowsOf(face),
        };
    }
    /**
     * 本机可见的同文转发痕迹（**只作转述来源**，绝不算独立来源）。
     *   为什么只算转述：同一段话在本机出现两次，只证明「这句话被说了两次」——
     *   证明不了「有两个人各自知道这件事」（那才是独立来源）。
     */
    _localRetellOf(message) {
        const out = [];
        try {
            const chatId = this.currentChat?.id;
            const all = this.wechatData?.getMessages?.(chatId) || [];
            const text = String(message?.content == null ? '' : message.content).trim();
            if (!text) return out;
            const selfId = String(message?.id || '');
            for (const m of all) {
                if (String(m?.id || '') === selfId) continue;
                if (String(m?.content == null ? '' : m.content).trim() !== text) continue;
                out.push({
                    id: String(m?.id || ''), label: String(m?.sender || m?.senderName || '同一句话的另一处'),
                    origin: RUMOR_ORIGINS.RETELL, rootKey: 'local:' + text.slice(0, 40),
                    state: m?.recalled === true ? 'withdrawn' : 'live',
                });
                if (out.length >= RUMOR_LIMITS.sources) break;
            }
        } catch (_e) { /* 取不到即不声明 */ }
        return out;
    }
    /** 传闻契约件自检的**真消费点**。
     *   ★ 方法名必须与 import 进来的 `rumorSelfCheck` **不同名**：
     *   同类方法同名会在类体内遮蔽那个 import 绑定 —— 于是方法体里那一句
     *   `return rumorSelfCheck()` 变成**调用自己**（无限递归），且**不报语法错**。
     *   本仓治理过的「同名遮蔽」形态之一（与 TDZ 遮蔽同族）。 */
    rumorContractSelfCheck() {
        try { return rumorSelfCheck(); }
        catch (_e) { return { problems: ['自检抛了:' + String((_e && _e.message) || _e)], states: 0, origins: 0 }; }
    }

    handleSwipeBack() {
        // 1. 400ms 防抖
        const now = Date.now();
        if (this._lastSwipeTime && now - this._lastSwipeTime < 400) return;
        this._lastSwipeTime = now;

        // 2. 领地保护
        const currentView = document.querySelector('.phone-view-current');
        if (!currentView || !currentView.querySelector('.wechat-app')) return;

        // 3. 模拟点击返回按钮
        const backBtn = currentView.querySelector('.wechat-back-btn');
        if (backBtn) {
            backBtn.click();
        } else {
            window.dispatchEvent(new CustomEvent('phone:goHome'));
        }

        // 4. Ghost Click Buster：400ms 内禁止点击
        const screen = document.querySelector('.phone-screen');
        if (screen) {
            screen.style.pointerEvents = 'none';
            setTimeout(() => { screen.style.pointerEvents = ''; }, 400);
        }
    }

    /* ================================================================
     * [v4.113.0 · R13-X3] 「就地办」动作条的挂载口（**旁路**：不改 chat-view 一个字节）
     * ----------------------------------------------------------------
     * 为何要在这里多一个方法而不是直接调：两个理由
     *   ① render() 里只能写**一行**（它是全仓最长的渲染函数，多写一行都难审）；
     *   ② 动作条不在也不该把 render 搞崩—— 这里整段包 try，
     *      任何一步失败都只能退回「没有动作条」，不许连消息一起白掉。
     */
    _mountInlineBar() {
        try { return this.inlineBar ? this.inlineBar.mount() : 0; } catch (_e) { return 0; }
    }

    deactivate() {
        this.chatView?.releaseInactiveResources?.();
    }

    resumeAfterPanelOpen() {
        if (!this.currentChat) return false;
        return this.chatView?.resumeAfterPanelOpen?.() === true;
    }

    _getUserCustomChatCss() {
        try {
            // 🔥 改为从全局配置中读取，所有会话共享
            return String(this.storage?.get(CHAT_CSS_VALUE_KEY) || '');
        } catch (e) {
            return '';
        }
    }

    _createChatCssProfileId(existingIds = new Set()) {
        let id = '';
        do {
            id = `chat_css_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
        } while (existingIds.has(id));
        return id;
    }

    _loadChatCssProfiles() {
        let parsed = [];
        try {
            const raw = this.storage?.get(CHAT_CSS_PROFILES_KEY);
            parsed = typeof raw === 'string' ? JSON.parse(raw || '[]') : raw;
        } catch (e) {
            parsed = [];
        }
        if (!Array.isArray(parsed)) return [];

        const usedIds = new Set();
        const profiles = [];
        let migrated = false;
        parsed.forEach((item) => {
            if (!item || typeof item !== 'object') {
                migrated = true;
                return;
            }
            const css = String(item.css || '');
            let name = String(item.name || '').trim();
            if (!name && !css) {
                migrated = true;
                return;
            }
            if (!name) {
                name = `预设 ${profiles.length + 1}`;
                migrated = true;
            }

            let id = String(item.id || '').trim();
            if (!id || usedIds.has(id)) {
                id = this._createChatCssProfileId(usedIds);
                migrated = true;
            }
            usedIds.add(id);
            profiles.push({
                id,
                name,
                css,
                createdAt: Number(item.createdAt) || Date.now(),
                updatedAt: Number(item.updatedAt) || Number(item.createdAt) || Date.now()
            });
        });

        if (migrated) {
            this.storage?.set(CHAT_CSS_PROFILES_KEY, JSON.stringify(profiles));
        }
        return profiles;
    }

    _saveChatCssProfiles(profiles) {
        const safeProfiles = Array.isArray(profiles) ? profiles : [];
        return this.storage?.set(CHAT_CSS_PROFILES_KEY, JSON.stringify(safeProfiles));
    }

    _getAllChatCssProfiles() {
        return [
            ...getBuiltinWechatChatStyleProfiles(),
            ...this._loadChatCssProfiles()
        ];
    }

    _getActiveChatCssProfileId() {
        return String(this.storage?.get(CHAT_CSS_ACTIVE_PROFILE_KEY) || '').trim();
    }

    _setActiveChatCssProfileId(profileId) {
        return this.storage?.set(CHAT_CSS_ACTIVE_PROFILE_KEY, String(profileId || '').trim());
    }

    _ensureChatCssPresetState() {
        const customProfiles = this._loadChatCssProfiles();
        const profiles = [
            ...getBuiltinWechatChatStyleProfiles(),
            ...customProfiles
        ];
        let activeId = this._getActiveChatCssProfileId();
        let activeProfile = profiles.find(profile => profile.id === activeId) || null;
        const appliedCss = this._getUserCustomChatCss();

        // 旧版只有“已应用 CSS”而没有当前预设。升级时自动收纳，避免丢失用户样式。
        if (!activeProfile && appliedCss) {
            activeProfile = customProfiles.find(profile => profile.css === appliedCss) || null;
            if (!activeProfile) {
                const usedIds = new Set(customProfiles.map(profile => profile.id));
                activeProfile = {
                    id: this._createChatCssProfileId(usedIds),
                    name: '现有会话样式',
                    css: appliedCss,
                    createdAt: Date.now(),
                    updatedAt: Date.now()
                };
                customProfiles.push(activeProfile);
                profiles.push(activeProfile);
                this._saveChatCssProfiles(customProfiles);
            }
            activeId = activeProfile.id;
            this._setActiveChatCssProfileId(activeId);
        } else if (!activeProfile) {
            activeProfile = profiles.find(profile => profile.id === DEFAULT_WECHAT_CHAT_STYLE_ID) || null;
            activeId = activeProfile?.id || '';
            this._setActiveChatCssProfileId(activeId);
            this.storage?.set(CHAT_CSS_VALUE_KEY, activeProfile?.css || '');
        } else if (activeProfile.builtin && appliedCss !== activeProfile.css) {
            // 内置样式每次从代码生成，确保升级后立即使用最新本地素材路径。
            this.storage?.set(CHAT_CSS_VALUE_KEY, activeProfile.css);
        }

        return { profiles, activeId, activeProfile };
    }

    _applyCustomChatStyle(cssText) {
        let styleTag = document.getElementById('wechat-custom-chat-style');
        if (!styleTag) {
            styleTag = document.createElement('style');
            styleTag.id = 'wechat-custom-chat-style';
            document.head.appendChild(styleTag);
        }
        styleTag.textContent = String(cssText || '');
    }

    loadStyles() {
        if (!document.getElementById('wechat-styles')) {
            const style = document.createElement('style');
            style.id = 'wechat-styles';
            style.textContent = `
/* ========================================
   微信APP完整样式 - 高仿版
   ======================================== */

.wechat-app {
    width: 100%;
    height: 100%;
    min-height: 0;
    background: #ededed;
    display: flex;
    flex-direction: column;
    font-family: inherit;
    position: relative;

    /* 🔥 新增：基础字体大小，使用变量方便调整 */
    font-size: 14px; /* 默认大小 */

    /* 🔥 继承屏幕圆角，防止四角露出 */
    border-radius: inherit;
    overflow: hidden;
}

/* 🔥 新增：响应式字体 */
@media (max-width: 1024px) {
    .wechat-app {
        font-size: 13px; /* 平板 */
    }
}
@media (max-width: 500px) {
    .wechat-app {
        font-size: 12px; /* 手机 */
    }
}

/* ========================================
   顶部栏样式
   ======================================== */

.wechat-header {
    /* 🔥 同样降到15%透明度，清水玻璃 */
    background: rgba(255, 255, 255, 0.15); 
    backdrop-filter: blur(35px) saturate(200%);
    -webkit-backdrop-filter: blur(35px) saturate(200%);
    height: 68px;
    padding-top: 32px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding-left: 12px;
    padding-right: 12px;
    /* 🔥 边框同样微加深 */
    border-bottom: 0.5px solid rgba(0, 0, 0, 0.15);
    flex-shrink: 0;
    position: relative;
    z-index: 10;
    box-sizing: border-box;
}

/* 聊天列表页专用：让外层顶部观感接近聊天内页的玻璃质感 */
.wechat-header-chatlist-glass {
    /* [iOS 观感收口] 原写法是「两层渐变 + 白色发丝线 + inset 内阴影」拼出的假玻璃：
       渐变在深色壁纸上会显出一条对角亮带，白线落在浅色内容上又整条消失 —— 两头都不像 iOS。
       真 iOS 导航栏 = 半透明材质 + backdrop blur，没有渐变、没有内阴影，
       发丝线用**墨色**（深色主题自动反过来）而不是永远白色。
       故：极薄墨色面纱(color-mix currentColor 4%) + blur(24px) + 0.5px 墨色底线。 */
    background: color-mix(in srgb, currentColor 4%, transparent);
    backdrop-filter: blur(24px) saturate(180%);
    -webkit-backdrop-filter: blur(24px) saturate(180%);
    border-bottom: 0.5px solid color-mix(in srgb, currentColor 12%, transparent);
    box-shadow: none;
}
    
.wechat-header-left {
    width: 50px;  /* 🔥 宽度减小 */
}

.wechat-back-btn {
    background: none;
    border: none;
    color: var(--phone-global-text);
    font-size: 14px;  /* 🔥 字号减小 */
    padding: 6px;
    cursor: pointer;
}

.wechat-header-title {
    font-size: 14px;  /* 🔥 字号减小 */
    font-weight: 400;
    color: #000;
    flex: 1;
    text-align: center;
    display: block;
    position: relative;
}

.wechat-header-title-text {
    display: inline-block;
    position: relative;
    line-height: 1.1;
}

.status-dot {
    width: 5px;
    height: 5px;
    border-radius: 50%;
    display: block;
    position: absolute;
    left: 100%;
    margin-left: 4px;
    top: 50%;
    transform: translateY(-50%);
    transition: background-color 0.2s ease, box-shadow 0.2s ease, transform 0.2s ease;
}

.wechat-header-title-text .wechat-music-listen-indicator {
    display: inline-flex;
    position: absolute;
    left: 100%;
    top: 50%;
    transform: translate(14px, -50%);
    align-items: flex-end;
    gap: 2.5px;
    width: 18px;
    height: 13px;
    color: #34c759 !important;
}

.wechat-header-title-text .wechat-music-listen-indicator span {
    width: 2.5px;
    border-radius: 999px;
    background: #34c759 !important;
    opacity: 0.95;
    animation: wechatMusicListenBars 0.8s ease-in-out infinite;
}

.wechat-header-title-text .wechat-music-listen-indicator span:nth-child(1) {
    height: 6px;
    animation-delay: -0.2s;
}

.wechat-header-title-text .wechat-music-listen-indicator span:nth-child(2) {
    height: 12px;
    animation-delay: -0.4s;
}

.wechat-header-title-text .wechat-music-listen-indicator span:nth-child(3) {
    height: 8px;
    animation-delay: -0.1s;
}

@keyframes wechatMusicListenBars {
    0%, 100% { transform: scaleY(0.58); opacity: 0.64; }
    50% { transform: scaleY(1); opacity: 1; }
}

.dot-green {
    background: #34c759;
    box-shadow: 0 0 4px rgba(52, 199, 89, 0.6);
}

.dot-yellow {
    background: #ffcc00;
    box-shadow: 0 0 4px rgba(255, 204, 0, 0.6);
}

.dot-red {
    background: #ff3b30;
    box-shadow: 0 0 4px rgba(255, 59, 48, 0.62);
}

/* 正在输入动画 */
.typing-status {
    display: block;
    font-size: 12px;
    color: #999;
    font-weight: normal;
    margin-top: 2px;
}

.typing-dots {
    display: inline-block;
    animation: typing 1.4s infinite;
}

@keyframes typing {
    0%, 60%, 100% { opacity: 1; }
    30% { opacity: 0.3; }
}

.header-badge {
    color: #576b95;
    font-size: 14px;
}

.wechat-header-right {
    min-width: 50px;  /* 🔥 宽度减小 */
    display: flex;
    gap: 4px;
    justify-content: flex-end;
}

.wechat-header-btn {
    background: none;
    border: none;
    color: #000;
    font-size: 14px;  /* 🔥 字号减小 */
    cursor: pointer;
}

/* ========================================
   内容区样式
   ======================================== */

.wechat-content {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    background: #fff;
    position: relative;
    display: flex;
    flex-direction: column;
}

.wechat-content.wechat-profile-edit-content {
    display: block;
    overflow-y: auto;
    overflow-x: hidden;
    -webkit-overflow-scrolling: touch;
    touch-action: pan-y;
    overscroll-behavior: contain;
    box-sizing: border-box;
}

/* ========================================
   底部导航栏
   ======================================== */

.wechat-tabbar {
    height: 42px;
    padding-bottom: 5px;  /* 底部空白再缩小 */
    padding-top: 2px;
    background: #f7f7f7;
    border-top: 0.5px solid #d8d8d8;
    display: flex;
    flex-shrink: 0;
    box-sizing: content-box;
    align-items: flex-start;  /* 🔥 内容靠上对齐，图标往下移 */
}

/* 🔥 手机端同样调整 */
@media (max-width: 500px) {
    .wechat-tabbar {
        padding-bottom: 5px;
    }
}

.wechat-tab {
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: flex-start;  /* 🔥 内容从顶部开始 */
    padding-top: 4px;
    cursor: pointer;
    position: relative;
    color: #999;
    /* [iOS 字号阶] 9px → 10px：iOS UITabBar 标签是 10pt；9px 比任何真机 App 都细一档。 */
    font-size: 10px;
    height: 100%;
}

.wechat-tab.active {
    color: #07c160;
}

.wechat-tab i,
.wechat-tab svg {
    font-size: 16px;
    margin-bottom: 1px;
}

.wechat-tab svg {
    width: 17px;
    height: 17px;
    flex: 0 0 17px;
    stroke: currentColor;
}

.tab-badge {
    position: absolute;
    top: 2px;
    right: calc(50% - 17px);
    background: #ff3b30;
    color: #fff;
    font-size: 10px;
    font-weight: 600;
    padding: 1px 5px;
    border-radius: 10px;
    min-width: 16px;
    text-align: center;
}

.wechat-tab .wechat-moments-unread-dot {
    position: absolute;
    top: 2px;
    left: calc(50% + 7px);
    width: 7px;
    height: 7px;
    box-sizing: border-box;
    border: 1px solid rgba(255, 255, 255, 0.92);
    border-radius: 50%;
    background: #fa5151;
    pointer-events: none;
}

/* ========================================
   聊天列表样式
   ======================================== */

.wechat-chat-list {
    flex: 1;
    min-height: 0;
    background: #fff;
    overflow-y: auto;
    -webkit-overflow-scrolling: touch;
    scrollbar-width: none; /* Firefox */
    -ms-overflow-style: none; /* IE and Edge */
}

.wechat-chat-list::-webkit-scrollbar {
    display: none; /* Chrome, Safari */
}

.chat-item {
    display: flex;
    align-items: center;
    padding: 8px 12px 8px 10px;
    border-bottom: 0.5px solid #e5e5e5;
    cursor: pointer;
    background: #fff;
    transition: background 0.2s;
}

.chat-item:active {
    background: #ececec;
}

/* 聊天列表启用背景图时，四个主页面切换为轻透明玻璃效果 */
.wechat-app.wechat-chatlist-bg-enabled {
    --wechat-glass-bg: rgba(255, 255, 255, 0.24);
    --wechat-glass-bg-strong: rgba(255, 255, 255, 0.32);
    --wechat-glass-bg-active: rgba(255, 255, 255, 0.42);
    --wechat-glass-border: rgba(255, 255, 255, 0.34);
}

.wechat-app.wechat-chatlist-bg-enabled .wechat-chat-list {
    background: transparent;
}

.wechat-app.wechat-chatlist-bg-enabled .chat-item {
    background: var(--wechat-glass-bg);
    backdrop-filter: blur(10px) saturate(135%);
    -webkit-backdrop-filter: blur(10px) saturate(135%);
    border-bottom: 0.5px solid var(--wechat-glass-border);
}

.wechat-app.wechat-chatlist-bg-enabled .chat-item:active {
    background: var(--wechat-glass-bg-active);
}

.wechat-app.wechat-chatlist-bg-enabled .wechat-tabbar {
    background: rgba(255, 255, 255, 0.22);
    backdrop-filter: blur(20px) saturate(145%);
    -webkit-backdrop-filter: blur(20px) saturate(145%);
    border-top: 0.5px solid var(--wechat-glass-border);
}

/* 微信四个主页面统一底栏玻璃风格（微信/通讯录/朋友圈/我） */
.wechat-app.wechat-main-shell .wechat-tabbar {
    background: rgba(255, 255, 255, 0.24);
    backdrop-filter: blur(20px) saturate(145%);
    -webkit-backdrop-filter: blur(20px) saturate(145%);
    border-top: 0.5px solid rgba(255, 255, 255, 0.34);
}

/* 四页统一背景时：通讯录容器改为透明/半透明，避免遮掉主背景 */
.wechat-app.wechat-chatlist-bg-enabled .wechat-contacts,
.wechat-app.wechat-chatlist-bg-enabled .contacts-scrollable,
.wechat-app.wechat-chatlist-bg-enabled .contacts-functions,
.wechat-app.wechat-chatlist-bg-enabled .contacts-list {
    background: transparent;
}

.wechat-app.wechat-chatlist-bg-enabled .function-item,
.wechat-app.wechat-chatlist-bg-enabled .contact-item,
.wechat-app.wechat-chatlist-bg-enabled .contact-group-item,
.wechat-app.wechat-chatlist-bg-enabled .contacts-empty-row {
    background: var(--wechat-glass-bg);
    backdrop-filter: blur(10px) saturate(130%);
    -webkit-backdrop-filter: blur(10px) saturate(130%);
    border-bottom-color: var(--wechat-glass-border);
}

.wechat-app.wechat-chatlist-bg-enabled .group-letter {
    background: var(--wechat-glass-bg-strong);
    backdrop-filter: blur(6px);
    -webkit-backdrop-filter: blur(6px);
}

.wechat-app.wechat-chatlist-bg-enabled .function-item:active,
.wechat-app.wechat-chatlist-bg-enabled .contact-item:active {
    background: var(--wechat-glass-bg-active);
}

/* 四页统一背景时：我页面容器改为透明/半透明 */
.wechat-app.wechat-chatlist-bg-enabled .wechat-profile {
    background: transparent;
}

.wechat-app.wechat-chatlist-bg-enabled .profile-card,
.wechat-app.wechat-chatlist-bg-enabled .profile-functions,
.wechat-app.wechat-chatlist-bg-enabled .profile-stats {
    background: var(--wechat-glass-bg);
    backdrop-filter: blur(10px) saturate(130%);
    -webkit-backdrop-filter: blur(10px) saturate(130%);
}

.wechat-app.wechat-chatlist-bg-enabled .profile-function-item:active {
    background: var(--wechat-glass-bg-active);
}

/* 设置页/编辑页大量使用行内白底卡片，这里在全局背景启用时统一压低不透明度 */
.wechat-app.wechat-chatlist-bg-enabled .wechat-content > div[style*="background: #fff"],
.wechat-app.wechat-chatlist-bg-enabled .wechat-content > div[style*="background:#fff"],
.wechat-app.wechat-chatlist-bg-enabled .wechat-content > div[style*="background: rgba(255,255,255"],
.wechat-app.wechat-chatlist-bg-enabled .wechat-content > div[style*="background: rgba(255, 255, 255"] {
    background: var(--wechat-glass-bg-strong) !important;
    backdrop-filter: blur(12px) saturate(135%);
    -webkit-backdrop-filter: blur(12px) saturate(135%);
    border: 1px solid var(--wechat-glass-border);
}

.chat-avatar-wrapper {
    margin-right: 10px;
    flex-shrink: 0;
}

.chat-avatar {
    width: 42px;
    height: 42px;
    border-radius: 50%;
    background: #fff;
    border: 1px solid #d8d8d8;
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.05);
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 22px;
    margin-right: 10px;
    flex-shrink: 0;
    overflow: hidden;
}

.chat-avatar img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    border-radius: inherit;
}

.chat-info {
    flex: 1;
    min-width: 0;
}

.chat-name {
    font-size: 14px;
    color: #000;
    margin-bottom: 3px;
    font-weight: 400;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.chat-pin-mark {
    display: inline-block;
    vertical-align: 0;
    margin-right: 5px;
    color: #9a9a9a;
    font-size: 11px;
    line-height: 1;
}

.group-count {
    font-size: 12px;
    color: #999;
}

.chat-last-msg {
    font-size: 12px;
    color: #999;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.chat-meta {
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    justify-content: center;
    flex-shrink: 0;
}

.chat-time {
    font-size: 12px;
    color: #999;
    margin-bottom: 5px;
}

.chat-badge {
    background: #fa5151;
    color: #fff;
    font-size: 10px;
    font-weight: 500;
    min-width: 16px;
    height: 16px;
    line-height: 16px;
    padding: 0 5px;
    border-radius: 8px;
    text-align: center;
    box-sizing: border-box;
}

/* ========================================
   聊天室样式 - 高仿微信
   ======================================== */

.wechat-app .chat-room {
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    bottom: 0;
    display: flex;
    flex-direction: column;
    background: transparent !important; /* 🔥 致命修复：彻底杀掉白底，让背景图透上来！ */
}

.wechat-app .chat-messages {
    flex: 1;
    min-height: 0; /* 防止无限撑开 */
    padding: 10px 6px 5px 6px; /* 顶部和左右留白，底部交由垫片处理 */
    box-sizing: border-box; 
    overflow-y: auto;
    -webkit-overflow-scrolling: touch;
    scrollbar-width: none; /* 隐藏 Firefox 滚动条 */
    -ms-overflow-style: none; /* 隐藏 IE/Edge 滚动条 */
}

/* 🔥 隐藏 Chrome/Safari/Edge 手机浏览器的滚动条 */
.wechat-app .chat-messages::-webkit-scrollbar {
    display: none;
}

/* 🔥 物理垫片：彻底治愈部分手机浏览器吞掉底部 padding 导致遮挡的绝症 */
.wechat-app .chat-messages::after {
    content: '';
    display: block;
    height: 20px; /* 强制在最底下塞入一个20px的透明方块 */
    width: 100%;
    flex-shrink: 0;
}

/* 时间戳分组 */
.message-time-divider {
    text-align: center;
    margin: 16px 0;
}

.time-divider-text {
    display: inline-block;
    padding: 3px 10px;
    color: #b0b0b0;
    font-size: 10px;
}

/* 聊天消息 */
.chat-message {
    display: flex;
    margin-bottom: 15px;
    align-items: flex-start;
}

.message-left {
    justify-content: flex-start;
}

.message-right {
    justify-content: flex-end;
}

.message-avatar {
    width: 34px;
    height: 34px;
    border-radius: 50%;
    background: #fff;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 17px;
    flex-shrink: 0;
    cursor: pointer;
    transition: transform 0.2s;
    overflow: hidden;
}

.message-avatar img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    border-radius: inherit;
}

/* 动态头像装饰独立合成，避免每帧刷新扩大到输入栏毛玻璃。 */
.wechat-app .message-avatar::after {
    contain: paint;
    transform: translateZ(0);
    -webkit-transform: translateZ(0);
    backface-visibility: hidden;
    -webkit-backface-visibility: hidden;
}

.message-avatar:hover {
    transform: scale(1.05);
}

.message-left .message-avatar {
    margin-right: 8px;
}

.message-right .message-avatar {
    margin-left: 8px;
}

.message-content {
    max-width: 75%;
    position: relative;
}

.message-text {
    padding: 7px 10px; /* 稍微加宽一点左右内边距，更像微信 */
    border-radius: 4px;
    font-size: 14px;
    line-height: 1.4;
    word-wrap: break-word;
    word-break: break-word; /* 🔥 优化：防止英文单词被从中间劈开 */
    text-align: left;       /* 🔥 核心修复：强制左对齐，彻底消灭异常字间距 */
    position: relative;
    width: fit-content;
    max-width: 100%;
}

.message-left .message-text {
    background: #fff;
    color: #1c1c1e;
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.08);
}

.message-left .message-text::before {
    content: '';
    position: absolute;
    left: -6px;
    top: 10px;
    border: 6px solid transparent;
    border-right-color: #fff;
    border-left: 0;
}

.message-right .message-text {
    background: #95ec69;
    color: #000;
}

.message-right .message-text::before {
    content: '';
    position: absolute;
    right: -6px;
    top: 10px;
    border: 6px solid transparent;
    border-left-color: #95ec69;
    border-right: 0;
}

.wechat-inner-os-wrapper {
    position: relative;
    display: inline-block;
    max-width: 100%;
}

.wechat-inner-os-bubble {
    padding-right: 22px;
    border-bottom-right-radius: 0;
    overflow: visible;
}

.wechat-inner-os-fold {
    position: absolute;
    right: 0;
    bottom: 0;
    width: 16px;
    height: 16px;
    padding: 0;
    border: 0;
    background: transparent;
    cursor: pointer;
    z-index: 3;
}

.wechat-inner-os-fold::after {
    content: '';
    position: absolute;
    right: 0;
    bottom: 0;
    width: 0;
    height: 0;
    border-width: 16px 16px 0 0;
    border-style: solid;
    border-color: #d4d4d4 #ededed transparent transparent;
    box-shadow: -2px -2px 3px rgba(0, 0, 0, 0.08);
    transition: all 0.2s ease;
}

.wechat-inner-os-fold:hover::after {
    border-width: 20px 20px 0 0;
    border-color: #c0c0c0 #ededed transparent transparent;
    box-shadow: -3px -3px 5px rgba(0, 0, 0, 0.15);
}

.wechat-inner-os-popup {
    display: none;
    position: relative;
    bottom: auto;
    right: auto;
    left: auto;
    width: min(230px, calc(100vw - 96px));
    min-width: 150px;
    max-width: calc(100vw - 96px);
    box-sizing: border-box;
    margin-top: 6px;
    padding: 9px 12px 10px;
    border-radius: 8px;
    border: 1px solid rgba(255, 255, 255, 0.15);
    background: rgba(40, 40, 40, 0.65);
    backdrop-filter: blur(12px);
    -webkit-backdrop-filter: blur(12px);
    box-shadow: 0 8px 22px rgba(0, 0, 0, 0.18);
    color: #fff;
    font-size: 12px;
    line-height: 1.35;
    font-style: italic;
    white-space: pre-wrap;
    z-index: 100;
    gap: 5px;
    flex-direction: column;
    align-items: flex-start;
    transform-origin: top left;
    animation: wechatInnerOsPopUp 0.22s ease-out forwards;
}

.wechat-inner-os-popup::after {
    display: none;
    content: none;
}

.message-left .wechat-inner-os-popup {
    align-self: flex-start;
}

.message-right .wechat-inner-os-popup {
    align-self: flex-end;
}

.wechat-inner-os-title {
    display: block;
    margin: 0;
    padding: 0;
    color: #ff5e5e;
    font-size: 10px;
    line-height: 1;
    font-weight: 700;
    font-style: normal;
    letter-spacing: 1px;
}

.wechat-inner-os-content {
    display: block;
    margin: 0;
    padding: 0;
    word-break: break-word;
    font-weight: 400;
    line-height: 1.38;
}

.wechat-inner-os-wrapper.show-os .wechat-inner-os-popup {
    display: inline-flex;
}

@media (max-width: 500px) {
    .wechat-inner-os-popup {
        width: min(210px, calc(100vw - 82px));
        max-width: calc(100vw - 82px);
        min-width: 132px;
        padding: 8px 10px 9px;
        font-size: 11px;
        line-height: 1.32;
        gap: 4px;
    }

    .message-left .wechat-inner-os-popup {
        transform-origin: top left;
    }

    .message-right .wechat-inner-os-popup {
        transform-origin: top right;
    }

    .wechat-inner-os-title {
        font-size: 9px;
    }

    .wechat-inner-os-content {
        line-height: 1.34;
    }
}

@keyframes wechatInnerOsPopUp {
    0% {
        opacity: 0;
        transform: scale(0.5);
    }
    100% {
        opacity: 1;
        transform: scale(1);
    }
}

.message-music-listen-card {
    width: 230px;
    max-width: 72vw;
    box-sizing: border-box;
    padding: 10px;
    border-radius: 10px;
    background: rgba(255, 255, 255, 0.92);
    border: 1px solid rgba(0, 0, 0, 0.06);
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.08);
    color: #1c1c1e;
}

.message-music-listen-avatars {
    display: flex;
    align-items: center;
    height: 30px;
    margin-bottom: 8px;
}

.message-music-listen-avatars > span {
    width: 30px;
    height: 30px;
    flex: 0 0 30px;
    box-sizing: border-box;
    border-radius: 50%;
    overflow: hidden;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    background: #f2f2f2;
    border: 2px solid #fff;
}

.message-music-listen-avatars > span + span {
    margin-left: -8px;
}

.message-music-listen-avatars > span > img,
.message-music-listen-avatars > span > div {
    width: 100%;
    height: 100%;
    object-fit: cover;
    border-radius: inherit;
    display: block;
}

.message-music-listen-title {
    font-size: 13px;
    font-weight: 600;
    color: #222;
}

.message-music-listen-song {
    margin-top: 3px;
    font-size: 12px;
    color: #666;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.message-music-listen-sub {
    margin-top: 3px;
    font-size: 11px;
    color: #999;
}

.message-music-listen-cancel {
    margin-top: 9px;
    width: 100%;
    height: 28px;
    border: none;
    border-radius: 7px;
    background: rgba(0, 0, 0, 0.06);
    color: #666;
    font-size: 12px;
    cursor: pointer;
}

.message-music-listen-card.is-cancelled {
    opacity: 0.76;
}

.message-music-listen-card.is-cancelled .message-music-listen-title,
.message-music-listen-card.is-cancelled .message-music-listen-song {
    color: #8e8e93;
}

.message-music-listen-ended {
    margin-top: 9px;
    width: 100%;
    height: 28px;
    border-radius: 7px;
    background: rgba(0, 0, 0, 0.04);
    color: #9a9a9a;
    font-size: 12px;
    display: flex;
    align-items: center;
    justify-content: center;
}

.message-music-card {
    width: clamp(190px, 56vw, 224px);
    max-width: calc(100vw - 128px);
    position: relative;
    overflow: hidden;
    box-sizing: border-box;
    box-shadow: 0 6px 24px rgba(0, 0, 0, 0.15);
    border: 1px solid rgba(255, 255, 255, 0.2);
    color: #fff;
}

.message-left .message-music-card {
    border-radius: 4px 18px 18px 18px;
}

.message-right .message-music-card {
    border-radius: 18px 4px 18px 18px;
}

.message-music-card-bg {
    position: absolute;
    top: -10%;
    left: -10%;
    width: 120%;
    height: 120%;
    background-size: cover;
    background-position: center;
    filter: blur(16px) saturate(1.08);
    z-index: 0;
}

.message-music-card-overlay {
    position: absolute;
    inset: 0;
    background: linear-gradient(135deg, rgba(0,0,0,0.4) 0%, rgba(0,0,0,0.6) 100%);
    z-index: 1;
}

.message-music-card-content {
    position: relative;
    z-index: 2;
    padding: clamp(9px, 2.5vw, 12px);
    display: flex;
    flex-direction: column;
    gap: clamp(7px, 2vw, 10px);
}

.message-music-card-top,
.message-music-card-bottom {
    display: flex;
    align-items: center;
}

.message-music-card-visual {
    position: relative;
    width: clamp(38px, 10vw, 46px);
    height: clamp(38px, 10vw, 46px);
    flex: 0 0 clamp(38px, 10vw, 46px);
    margin-right: clamp(22px, 6vw, 28px);
}

.message-music-card-cover {
    position: absolute;
    left: 0;
    top: 0;
    width: clamp(38px, 10vw, 46px);
    height: clamp(38px, 10vw, 46px);
    border-radius: 6px;
    object-fit: cover;
    z-index: 2;
    box-shadow: 2px 0 10px rgba(0,0,0,0.4);
}

.message-music-card-vinyl {
    position: absolute;
    right: clamp(-19px, -4.6vw, -15px);
    top: 3px;
    width: clamp(32px, 8.6vw, 39px);
    height: clamp(32px, 8.6vw, 39px);
    background: #111;
    border-radius: 50%;
    z-index: 1;
    display: flex;
    align-items: center;
    justify-content: center;
    box-shadow: 0 2px 6px rgba(0,0,0,0.5);
}

.message-music-card-vinyl::before {
    content: '';
    width: clamp(10px, 2.8vw, 13px);
    height: clamp(10px, 2.8vw, 13px);
    border-radius: 50%;
}

.message-music-card-vinyl::after {
    content: '';
    position: absolute;
    width: 4px;
    height: 4px;
    background: rgba(255,255,255,0.8);
    border-radius: 50%;
}

.message-music-card-info {
    flex: 1;
    min-width: 0;
}

.message-music-card-status {
    font-size: clamp(8px, 2.2vw, 10px);
    font-weight: 600;
    display: flex;
    align-items: center;
    gap: 5px;
    margin-bottom: 4px;
    text-shadow: 0 1px 2px rgba(0,0,0,0.3);
}

.message-music-card-title {
    font-size: clamp(12px, 3.2vw, 14px);
    font-weight: 600;
    margin-bottom: 2px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    text-shadow: 0 1px 3px rgba(0,0,0,0.5);
}

.message-music-card-artist {
    font-size: clamp(9px, 2.5vw, 11px);
    color: rgba(255, 255, 255, 0.7);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
}

.message-music-card-bottom {
    justify-content: space-between;
    border-top: 1px solid rgba(255, 255, 255, 0.15);
    padding-top: clamp(7px, 1.8vw, 9px);
    gap: 6px;
}

.message-music-card-users {
    min-width: 0;
    display: flex;
    align-items: center;
    gap: 6px;
}

.message-music-card-avatars {
    display: flex;
    flex: 0 0 auto;
}

.message-music-card-avatars > span {
    width: 20px;
    height: 20px;
    flex: 0 0 20px;
    border-radius: 50%;
    overflow: hidden;
    border: 1.5px solid rgba(255,255,255,0.5);
    background: rgba(255,255,255,0.18);
}

.message-music-card-avatars > span + span {
    margin-left: -8px;
}

.message-music-card-avatars > span > img,
.message-music-card-avatars > span > div {
    width: 100%;
    height: 100%;
    object-fit: cover;
    border-radius: inherit;
    display: block;
}

.message-music-card-user-text {
    min-width: 0;
    font-size: 10px;
    color: rgba(255,255,255,0.86) !important;
    text-shadow: 0 1px 3px rgba(0,0,0,0.72);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
}

.message-music-card-actions {
    display: flex;
    gap: 8px;
    flex: 0 0 auto;
}

.message-music-card-btn {
    border: none;
    font-size: 11px;
    font-weight: 500;
    padding: 5px 12px;
    border-radius: 20px;
    cursor: pointer;
    backdrop-filter: blur(5px);
}

.message-music-card-btn.is-glass {
    background: rgba(255, 255, 255, 0.15);
    color: #fff;
    border: 1px solid rgba(255, 255, 255, 0.2);
}

.message-music-card-btn.is-primary {
    background: #1ed760;
    color: #000;
    font-weight: 600;
}

.message-music-listen-cancel.message-music-card-btn {
    width: clamp(72px, 22vw, 88px);
    height: 22px;
    padding: 0 8px;
    flex: 0 0 clamp(72px, 22vw, 88px);
    color: rgba(255,255,255,0.9) !important;
    font-size: 10px;
    text-shadow: 0 1px 2px rgba(0,0,0,0.65);
    border-radius: 999px;
}

.message-music-card-ended {
    flex: 0 0 auto;
    font-size: 11px;
    color: rgba(255,255,255,0.66) !important;
    text-shadow: 0 1px 3px rgba(0,0,0,0.72);
}

/* ========================================
   [v4.29.0 · R4-X7] 群聊投票卡
   平票与「无人支持」在**视觉上也不许同形**：前者给可点的选项行，
   后者只给一句「等人表态」—— 两态处置相反（你来挑 / 等大家回）。
   ======================================== */
.message-group-vote {
    width: clamp(200px, 62vw, 248px);
    max-width: calc(100vw - 120px);
    background: #fff;
    border-radius: 10px;
    padding: 10px 11px 9px;
    box-shadow: 0 1px 2px rgba(0,0,0,0.06);
    font-size: 12px;
    color: #111;
}
.message-left .message-group-vote { border-top-left-radius: 3px; }
.message-right .message-group-vote { border-top-right-radius: 3px; }
.message-group-vote-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 6px;
}
.message-group-vote-title { font-size: 12px; font-weight: 600; color: #111; }
.message-group-vote-badge {
    font-size: 10px;
    color: #8a8a8a;
    background: rgba(0,0,0,0.04);
    border-radius: 999px;
    padding: 1px 7px;
}
.message-group-vote-question {
    font-size: 13px;
    font-weight: 600;
    color: #111;
    line-height: 1.4;
    margin-bottom: 7px;
    word-break: break-word;
}
.message-group-vote-row {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 6px 7px;
    border-radius: 7px;
    background: rgba(0,0,0,0.03);
    margin-bottom: 5px;
}
.message-group-vote-row.is-picked { background: rgba(7,193,96,0.10); }
.message-group-vote-row.is-tied { background: rgba(255,152,0,0.12); }
.message-group-vote-opt { flex: 1; min-width: 0; }
.message-group-vote-opt-name {
    font-size: 12px;
    color: #111;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
}
.message-group-vote-opt-meta { font-size: 10px; color: #8a8a8a; margin-top: 1px; }
.message-group-vote-pick {
    flex: 0 0 auto;
    height: 24px;
    padding: 0 10px;
    border: none;
    border-radius: 999px;
    background: #07c160;
    color: #fff;
    font-size: 11px;
    cursor: pointer;
}
.message-group-vote-pick.is-on { background: rgba(0,0,0,0.08); color: #444; }
.message-group-vote-foot {
    margin-top: 6px;
    padding-top: 6px;
    border-top: 0.5px solid rgba(0,0,0,0.06);
    font-size: 10px;
    color: #8a8a8a;
    line-height: 1.5;
}
.message-group-vote-actions { display: flex; gap: 6px; margin-top: 7px; }
.message-group-vote-btn {
    flex: 1;
    height: 28px;
    border: none;
    border-radius: 7px;
    font-size: 12px;
    cursor: pointer;
}
.message-group-vote-btn.is-glass { background: rgba(0,0,0,0.05); color: #444; }
.message-group-vote-btn.is-primary { background: #07c160; color: #fff; font-weight: 600; }
.message-group-vote-btn:disabled { opacity: 0.5; cursor: default; }
.message-group-vote-line {
    margin-top: 6px;
    font-size: 10px;
    color: #9a9a9a;
    line-height: 1.5;
    word-break: break-word;
}
.message-group-vote-statement {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    background: rgba(0,0,0,0.04);
    border-radius: 999px;
    padding: 3px 9px;
    font-size: 11px;
    color: #444;
}
.message-group-vote-statement.is-support { background: rgba(7,193,96,0.12); color: #07883f; }
.message-group-vote-statement.is-oppose { background: rgba(244,67,54,0.12); color: #c62828; }
.message-group-vote-statement.is-abstain { background: rgba(0,0,0,0.05); color: #757575; }
/* ========================================
   [v4.124.0 · R14-X2] 群聊邀约卡
   · 五态**视觉不许同形**：说来(绿) / 不来(红) / 还没定(灰黄) /
     要复核(橙·带「第 N 轮说」出处) / 还没说(虚线框)。
     把「要复核」画成「还没说」，用户就不知道自己在等什么；
     把「还没说」画成「不来」，就是把沉默当成拒绝。
   · 时段按钮 is-on = 用户点过的那一个（再点即取消，不回落成别的）。
   · 主按钮 disabled 时**不做半透明假可点**：说了「还定不下来」就真的不许点。
   ======================================== */
.message-gather {
    width: clamp(200px, 62vw, 248px);
    max-width: calc(100vw - 120px);
    background: #fff;
    border-radius: 10px;
    padding: 10px 11px 9px;
    box-shadow: 0 1px 2px rgba(0,0,0,0.06);
    font-size: 12px;
    color: #111;
}
.message-left .message-gather { border-top-left-radius: 3px; }
.message-right .message-gather { border-top-right-radius: 3px; }
.message-gather-head {
    display: flex;
    align-items: center;
    gap: 5px;
    margin-bottom: 6px;
}
.message-gather-title { font-size: 12px; font-weight: 600; color: #111; margin-right: auto; }
.message-gather-badge {
    font-size: 10px;
    color: #8a8a8a;
    background: rgba(0,0,0,0.04);
    border-radius: 999px;
    padding: 1px 7px;
}
.message-gather-badge.is-round { color: #576b95; background: rgba(87,107,149,0.10); }
.message-gather-quest {
    font-size: 13px;
    font-weight: 600;
    color: #111;
    line-height: 1.4;
    margin-bottom: 7px;
    word-break: break-word;
}
.message-gather-line {
    font-size: 10px;
    color: #9a9a9a;
    line-height: 1.5;
    margin-bottom: 6px;
    word-break: break-word;
}
.message-gather-rows { margin-bottom: 2px; }
.message-gather-row {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 5px 7px;
    border-radius: 7px;
    background: rgba(0,0,0,0.03);
    margin-bottom: 4px;
    border: 0.5px solid transparent;
}
.message-gather-row.is-yes { background: rgba(7,193,96,0.10); }
.message-gather-row.is-no { background: rgba(244,67,54,0.09); }
.message-gather-row.is-maybe { background: rgba(255,193,7,0.13); }
.message-gather-row.is-stale {
    background: rgba(255,152,0,0.12);
    border-color: rgba(255,152,0,0.35);
}
.message-gather-row.is-pending {
    background: transparent;
    border-style: dashed;
    border-color: rgba(0,0,0,0.16);
}
.message-gather-who {
    flex: 1;
    min-width: 0;
    font-size: 12px;
    color: #111;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
}
.message-gather-reply-text { flex: 0 0 auto; font-size: 11px; color: #666; }
.message-gather-row.is-yes .message-gather-reply-text { color: #07883f; font-weight: 600; }
.message-gather-row.is-no .message-gather-reply-text { color: #c62828; }
.message-gather-row.is-maybe .message-gather-reply-text { color: #a17400; }
.message-gather-row.is-stale .message-gather-reply-text { color: #c46a00; font-weight: 600; }
.message-gather-row.is-pending .message-gather-reply-text { color: #9a9a9a; font-style: italic; }
.message-gather-set {
    flex: 0 0 auto;
    height: 22px;
    padding: 0 8px;
    border: none;
    border-radius: 999px;
    background: rgba(0,0,0,0.06);
    color: #444;
    font-size: 11px;
    cursor: pointer;
}
.message-gather-slots { display: flex; flex-wrap: wrap; gap: 5px; margin: 6px 0 2px; }
.message-gather-slot {
    height: 26px;
    padding: 0 10px;
    border: 0.5px solid rgba(0,0,0,0.12);
    border-radius: 999px;
    background: #fff;
    color: #444;
    font-size: 11px;
    cursor: pointer;
}
.message-gather-slot.is-on {
    background: rgba(7,193,96,0.12);
    border-color: rgba(7,193,96,0.55);
    color: #07883f;
    font-weight: 600;
}
.message-gather-foot {
    margin-top: 6px;
    padding-top: 6px;
    border-top: 0.5px solid rgba(0,0,0,0.06);
    font-size: 10px;
    color: #8a8a8a;
    line-height: 1.5;
    word-break: break-word;
}
.message-gather-actions { display: flex; gap: 6px; margin-top: 7px; }
.message-gather-btn {
    flex: 1;
    height: 28px;
    border: none;
    border-radius: 7px;
    font-size: 12px;
    cursor: pointer;
}
.message-gather-btn.is-glass { background: rgba(0,0,0,0.05); color: #444; }
.message-gather-btn.is-primary { background: #07c160; color: #fff; font-weight: 600; }
.message-gather-btn:disabled { opacity: 0.45; cursor: not-allowed; }
/* 单条答复气泡（[答复：甲 来]）：只报「他说了什么」，不改卡上计数 ——
   消息是证据、台账是读数，两族不许合成一格。 */
.message-gather-reply {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    background: rgba(0,0,0,0.04);
    border-radius: 999px;
    padding: 3px 9px;
    font-size: 11px;
    color: #444;
}
.message-gather-reply.is-yes { background: rgba(7,193,96,0.12); color: #07883f; }
.message-gather-reply.is-no { background: rgba(244,67,54,0.12); color: #c62828; }
.message-gather-reply.is-maybe { background: rgba(255,193,7,0.16); color: #a17400; }
.message-music-card.state-invite .message-music-card-status {
    color: #1ed760;
}

.message-music-card.state-invite .message-music-card-vinyl::before {
    background: #1ed760;
}

.message-music-card.state-active .message-music-card-status {
    color: rgba(255,255,255,0.9);
}

.message-music-card.state-active .message-music-card-dot {
    width: 6px;
    height: 6px;
    background-color: #ff3b30;
    border-radius: 50%;
    animation: messageMusicCardPulse 1.5s infinite;
}

.message-music-card.state-active .message-music-card-vinyl {
    animation: messageMusicCardSpin 3s linear infinite;
}

.message-music-card.state-active .message-music-card-vinyl::before {
    background: #ff3b30;
}

.message-music-card.state-ended .message-music-card-bg {
    filter: blur(16px) saturate(0.95);
    opacity: 0.9;
}

.message-music-card.state-ended .message-music-card-overlay {
    background: linear-gradient(135deg, rgba(0,0,0,0.46) 0%, rgba(0,0,0,0.68) 100%);
}

.message-music-card.state-ended .message-music-card-status,
.message-music-card.state-ended .message-music-card-title {
    color: rgba(255,255,255,0.55);
}

.message-music-card.state-ended .message-music-card-artist {
    color: rgba(255,255,255,0.4);
}

.message-music-card.state-ended .message-music-card-cover {
    filter: saturate(0.85) opacity(0.9);
}

.message-music-card.state-ended .message-music-card-vinyl {
    right: -8px;
    opacity: 0.4;
}

.message-music-card.state-ended .message-music-card-vinyl::before {
    background: #555;
}

@keyframes messageMusicCardPulse {
    0% { transform: scale(0.95); box-shadow: 0 0 0 0 rgba(255, 59, 48, 0.7); }
    70% { transform: scale(1.2); box-shadow: 0 0 0 4px rgba(255, 59, 48, 0); }
    100% { transform: scale(0.95); box-shadow: 0 0 0 0 rgba(255, 59, 48, 0); }
}

@keyframes messageMusicCardSpin {
    100% { transform: rotate(360deg); }
}


.message-time {
    font-size: 10px;
    color: #b0b0b0;
    margin-top: 4px;
    text-align: right;
}

.message-left .message-time {
    text-align: left;
}

/* 微信聊天多选删除 */
.chat-message.is-selection-mode {
    position: relative;
    align-items: center;
    min-height: 42px;
    margin-left: -6px;
    margin-right: -6px;
    padding: 4px 6px;
    box-sizing: border-box;
}

.chat-message.is-selection-mode.is-selected {
    background: rgba(0, 0, 0, 0.07);
}

.message-right.is-selection-mode .message-select-check {
    margin-right: auto;
}

.chat-message.is-selection-mode .message-select-check {
    width: 20px;
    height: 20px;
    flex: 0 0 20px;
    margin-left: 8px;
    margin-right: 10px;
    border-radius: 50%;
    border: 1.5px solid rgba(0, 0, 0, 0.24);
    background: rgba(255, 255, 255, 0.88);
    color: #fff !important;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: 0;
    box-sizing: border-box;
    cursor: pointer;
}

.chat-message.is-selection-mode .message-select-check.checked {
    background: #07c160;
    border-color: #07c160;
}

.chat-message.is-selection-mode .message-select-check i {
    color: #fff !important;
    font-size: 11px;
    line-height: 1;
}

.chat-message.is-selection-mode .message-avatar {
    pointer-events: none;
}

.chat-message.is-selection-mode .message-content {
    cursor: pointer;
}

.chat-message.is-selection-mode.message-system {
    justify-content: flex-start !important;
}

.chat-message.is-selection-mode.message-system .system-message-bubble {
    margin-left: auto;
    margin-right: auto;
}

.wechat-message-selection-bar {
    flex-shrink: 0;
    height: 108px;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: clamp(10px, 4vw, 28px);
    padding: 12px 12px 14px;
    box-sizing: border-box;
    border-top: 0.5px solid rgba(0, 0, 0, 0.12);
    background: rgba(255, 255, 255, 0.92);
    backdrop-filter: blur(18px) saturate(160%);
    -webkit-backdrop-filter: blur(18px) saturate(160%);
}

.wechat-message-selection-action {
    width: 48px;
    min-width: 42px;
    border: none;
    background: transparent;
    color: #222 !important;
    display: inline-flex;
    flex-direction: column;
    align-items: center;
    justify-content: flex-start;
    gap: 7px;
    padding: 0;
    font-size: 11px;
    line-height: 1.15;
    text-align: center;
    cursor: pointer;
}

.wechat-message-selection-action i {
    color: currentColor !important;
    font-size: 17px;
    line-height: 1;
}

.wechat-message-selection-action span {
    color: currentColor !important;
    width: 100%;
}

.wechat-message-selection-action.is-muted,
.wechat-message-selection-action.is-disabled {
    color: rgba(0, 0, 0, 0.34) !important;
    cursor: default;
}

.wechat-message-selection-action.is-danger {
    color: #1f2329 !important;
}

.wechat-message-selection-action.is-close {
    width: 32px;
    min-width: 32px;
    align-self: center;
    color: rgba(0, 0, 0, 0.36) !important;
}

.wechat-message-selection-action.is-close i {
    font-size: 18px;
}

/* 特殊消息类型 */
.message-image {
    max-width: 100%;
    border-radius: 12px;
    cursor: pointer;
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.1);
}

/* 相册原图只缩小到图片占位框上限，小图保持原始尺寸。 */
#phone-panel-content .phone-screen .wechat-app .chat-room .wechat-chat-photo-box {
    width: fit-content;
    height: fit-content;
    max-width: min(156px, 100%);
    max-height: 156px;
}

#phone-panel-content .phone-screen .wechat-app .chat-room .message-right .message-image-box {
    display: block !important;
    width: fit-content;
    margin-left: auto !important;
    margin-right: 0 !important;
}

#phone-panel-content .phone-screen .wechat-app .chat-room .message-left .message-image-box {
    display: block !important;
    width: fit-content;
    margin-left: 0 !important;
    margin-right: auto !important;
}

#phone-panel-content .phone-screen .wechat-app .chat-room .wechat-chat-photo {
    display: block;
    width: auto !important;
    height: auto !important;
    max-width: min(156px, 100%) !important;
    max-height: 156px !important;
    object-fit: contain;
}

/* 定位卡片：横向紧凑极简版 */
.message-location.style-compact {
    display: flex;
    align-items: center;
    width: 220px;
    max-width: 100%;
    background: #ffffff;
    padding: 10px 12px;
    border-radius: 12px;
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.06);
    gap: 12px;
    box-sizing: border-box;
}

.message-location.style-compact .icon-area {
    width: 36px;
    height: 36px;
    min-width: 36px;
    background: #f0f7ff;
    color: #1677ff;
    border-radius: 50%;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 16px;
}

.message-location.style-compact .text-area {
    flex: 1;
    min-width: 0;
}

.message-location.style-compact .title {
    font-size: 14px;
    color: #1f2937;
    font-weight: 500;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
}

.message-location.style-compact .detail {
    font-size: 10px;
    color: #6b7280;
    margin-top: 3px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
}

@media (max-width: 500px) {
    .message-location.style-compact {
        width: 188px;
        padding: 8px 10px;
        border-radius: 10px;
        gap: 10px;
    }

    .message-location.style-compact .icon-area {
        width: 30px;
        height: 30px;
        min-width: 30px;
        font-size: 14px;
    }

    .message-location.style-compact .title {
        font-size: 13px;
    }

    .message-location.style-compact .detail {
        font-size: 9px;
        margin-top: 2px;
    }
}

.message-voice {
    padding: 10px 14px;
    border-radius: 18px;
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 80px;
    cursor: pointer;
    font-size: 14px;
}

.message-left .message-voice {
    background: #fff;
    border-top-left-radius: 4px;
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.08);
}

.message-right .message-voice {
    background: #95ec69;
    border-top-right-radius: 4px;
}

/* ========================================
   🧧 红包与转账消息样式 (Fake-world 像素级复刻)
   ======================================== */
.message-redpacket, .message-transfer {
    width: 160px !important;
    border-radius: 4px !important;
    display: flex !important;
    flex-direction: column !important;
    cursor: pointer;
    position: relative;
    overflow: hidden !important;
    background-color: #F79C3E !important; /* 统一使用高级橙黄色 */
    border: none !important;
    padding: 0 !important;
    box-shadow: none !important;
}

.message-transfer:active, .message-redpacket:active { background-color: #E08D38 !important; }
.message-transfer.opened, .message-redpacket.opened { background-color: #F9C594 !important; }

/* 气泡小尾巴 (与背景色统一) */
.message-left .message-transfer::before, .message-left .message-redpacket::before {
    content: ''; position: absolute; top: 10px; left: -4px;
    border: 4px solid transparent; border-right-color: #F79C3E; border-left: 0;
}
.message-right .message-transfer::before, .message-right .message-redpacket::before {
    content: ''; position: absolute; top: 10px; right: -4px;
    border: 4px solid transparent; border-left-color: #F79C3E; border-right: 0;
}
.message-left .message-redpacket.opened::before, .message-left .message-transfer.opened::before { border-right-color: #F9C594; }
.message-right .message-redpacket.opened::before, .message-right .message-transfer.opened::before { border-left-color: #F9C594; }

/* 主体内容区 */
.rp-main {
    display: flex !important;
    padding: 8px 10px !important;
    align-items: center !important;
    background: transparent !important;
}
.rp-icon {
    width: 24px !important;
    height: 24px !important;
    margin-right: 8px !important;
    flex-shrink: 0 !important;
}
.rp-icon svg { width: 100%; height: 100%; }
.rp-content {
    flex: 1; display: flex; flex-direction: column; justify-content: center; min-width: 0; text-align: left;
}
.rp-title {
    color: #fff !important; font-size: 13px !important; font-weight: 500 !important; line-height: 1.2 !important; margin-bottom: 1px !important; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.rp-subtitle {
    color: rgba(255,255,255,0.75) !important; font-size: 10px !important; font-weight: 400 !important;
}

/* 底部透明分割线与文字 */
 .message-gift {
    width: 168px !important;
    border-radius: 8px !important;
    background: #fff7ed !important;
    border: 1px solid rgba(247,156,62,.35) !important;
    overflow: hidden !important;
    padding: 0 !important;
}
.gift-main { display:flex; gap:8px; padding:8px 10px; align-items:center; }
.gift-icon { width:42px; height:42px; flex-shrink:0; display:flex; align-items:center; justify-content:center; }
.gift-icon img, .gift-thumb { width:42px; height:42px; object-fit:contain; }
.gift-title { font-size:13px; font-weight:600; color:#7c2d12; }
.gift-subtitle { font-size:11px; color:#9a3412; }
.gift-footer { font-size:10px; color:#c2410c; padding:4px 10px 6px; border-top:1px solid rgba(247,156,62,.25); }
.gift-sec { margin-bottom:12px; }
.gift-sec-title { font-size:12px; color:#666; margin:8px 0; }
.gift-grid { display:grid; grid-template-columns:repeat(3,1fr); gap:8px; }
.gift-pick { border:1px solid #eee; background:#fff; border-radius:10px; padding:8px 4px; display:flex; flex-direction:column; align-items:center; gap:4px; }
.gift-pick img { width:44px; height:44px; object-fit:contain; }
.gift-pick strong { font-size:11px; color:#333; }
.gift-pick span { font-size:11px; color:#c2410c; }

.rp-footer {
    display: block !important;
    background-color: transparent !important;
    color: rgba(255,255,255,0.65) !important;
    font-size: 9px !important;
    padding: 2px 0 4px 0 !important;
    line-height: 1.2 !important;
    text-align: left !important;
    margin: 0 10px !important;
    width: auto !important;
    border-top: 0.5px solid rgba(255,255,255,0.2) !important;
}

/* ========================================
   输入区样式
   ======================================== */

.wechat-app .chat-input-area {
    flex-shrink: 0; 
    /* 🔥 透明度降到极限15%，近乎纯透明，拒绝白上加白 */
    background: rgba(255, 255, 255, 0.15) !important; 
    backdrop-filter: blur(35px) saturate(200%);       /* 🔥 加大模糊和饱和度，吸取底部颜色 */
    -webkit-backdrop-filter: blur(35px) saturate(200%);
    /* 🔥 边框稍微加深一点，强行勾勒出玻璃边缘 */
    border-top: 0.5px solid rgba(0, 0, 0, 0.15);
    padding-bottom: env(safe-area-inset-bottom, 8px);
    position: relative;
    z-index: 10;
    overflow: hidden;
    contain: paint;
    transform: translateZ(0);
    -webkit-transform: translateZ(0);
    backface-visibility: hidden;
    -webkit-backface-visibility: hidden;
}

.wechat-app .chat-input {
    width: 100%;
    background: rgba(255, 255, 255, 0.6) !important; /* 🔥 纯白改为60%半透明白 */
    color: #000000 !important;
    border: 0.5px solid rgba(0, 0, 0, 0.1);
    border-radius: 6px;
    padding: 6px 10px;
    outline: none;
    box-sizing: border-box;
    transition: border-color 0.2s;
}

/* 🔥 聊天输入栏 - 重构后的样式 */
.wechat-app .chat-input-bar {
    display: flex;
    align-items: center;
    padding: 8px 12px;
    gap: 6px;
}

/* 🔥 输入框包装器 - 自动填充剩余空间 */
.wechat-app .chat-input-wrapper {
    flex: 1;
    min-width: 0;
    position: relative;
}

/* 🔥 输入框样式 */
.wechat-app .chat-input {
    width: 100%;
    background: rgba(255, 255, 255, 0.42) !important;
    color: #111111 !important;
    border: 0.5px solid rgba(255, 255, 255, 0.58);
    border-radius: 8px;
    padding: 6px 10px;
    /* 外层输入栏已经执行毛玻璃，避免动态头像下的嵌套滤镜重复合成。 */
    backdrop-filter: none;
    -webkit-backdrop-filter: none;
    /* 🔥 移除硬编码字体大小，继承父元素设置 */
    outline: none;
    box-sizing: border-box;
    transition: border-color 0.2s;
}

.wechat-app .chat-input:focus {
    border-color: rgba(7, 193, 96, 0.78);
    background: rgba(255, 255, 255, 0.58) !important;
}

/* 🔥 输入栏按钮 - 统一尺寸 */
.wechat-app .input-btn {
    width: 32px;
    height: 32px;
    display: flex;
    align-items: center;
    justify-content: center;
    background: none;
    border: none;
    font-size: 18px;
    color: #666;
    cursor: pointer;
    flex-shrink: 0;
    transition: color 0.2s;
}

/* 🔥 重新生成按钮稍小 */
.wechat-app .chat-input-bar #regenerate-btn {
    font-size: 14px;
    color: #888;
}

.wechat-app .input-btn:hover {
    color: #07c160;
}

.wechat-app .input-btn:active {
    transform: scale(0.9);
}

/* 🔥 移动端微调 - 不再限制输入框宽度 */
@media (max-width: 500px) {
    .wechat-app .chat-input-bar {
        padding: 6px 8px;
        gap: 4px;
    }
    /* 🔥 移动端按钮稍大 */
    .wechat-app .input-btn {
        width: 32px;
        height: 32px;
    }
    .wechat-app .input-btn svg {
        width: 22px;
        height: 22px;
    }
}

.wechat-app .send-btn {
    background: #07c160;
    color: #fff;
    border: none;
    border-radius: 4px;
    padding: 6px 12px;
    /* 🔥 移除硬编码字体大小，继承父元素设置 */
    cursor: pointer;
    font-weight: 500;
    transition: background 0.2s;
}

.wechat-app .send-btn:hover {
    background: #06a752;
}

.wechat-app .send-btn:active {
    transform: scale(0.95);
}

/* ========================================
   表情面板样式
   ======================================== */

.wechat-app .emoji-panel {
    padding: 8px 10px 6px;
    background: transparent; /* 🔥 去掉死白底色 */
    border-top: 0.5px solid rgba(0,0,0,0.1);
    max-height: 220px;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    touch-action: pan-y;
    scrollbar-width: none;
    -ms-overflow-style: none;
}

/* 🔥 新增：隐藏滚动条 for Chrome, Safari */
.wechat-app .emoji-panel::-webkit-scrollbar {
    display: none;
}

.wechat-app .emoji-scroll {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    overflow-x: hidden;
    -webkit-overflow-scrolling: touch;
    touch-action: pan-y;
    overscroll-behavior: contain;
    padding-top: 8px;
    scrollbar-width: none;
    -ms-overflow-style: none;
}

.wechat-app .emoji-scroll::-webkit-scrollbar {
    display: none;
}

.emoji-grid {
    display: grid;
    /* ✅ 响应式布局，自动填充，不再有横向滚动条 */
    grid-template-columns: repeat(auto-fill, minmax(30px, 1fr)); 
    gap: 8px;
}

.emoji-item {
    font-size: 20px;
    text-align: center;
    cursor: pointer;
    padding: 1px;
    border-radius: 4px;
    transition: background 0.2s;
}

/* ======================================== 
   表情面板标签样式（新增）
   ======================================== */

.emoji-tabs {
    display: flex;
    flex-shrink: 0;
    position: sticky;
    top: 0;
    z-index: 2;
    background: transparent; /* 🔥 去掉死白底色 */
    border-bottom: 1px solid rgba(0,0,0,0.1);
}

.emoji-tab {
    flex: 1;
    padding: 8px;
    text-align: center;
    font-size: 13px;
    color: #666;
    cursor: pointer;
    transition: all 0.2s;
    border-bottom: 2px solid transparent;
    touch-action: manipulation;
    -webkit-tap-highlight-color: transparent;
    -webkit-user-select: none;
    user-select: none;
}

.emoji-tab.active {
    color: #07c160;
    border-bottom-color: #07c160;
    font-weight: 600;
}

.emoji-tab:hover {
    background: #f8f8f8;
}

.wechat-app .wechat-emoji-custom-tab {
    position: relative;
    flex: 1;
    min-width: 0;
}

.wechat-app .wechat-emoji-custom-tab > .emoji-tab {
    width: 100%;
    height: 100%;
    box-sizing: border-box;
}

.wechat-app .wechat-emoji-manage-trigger {
    position: absolute;
    top: 50%;
    right: 10px;
    transform: translateY(-50%);
    width: 22px;
    height: 22px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: transparent;
    color: currentColor;
    font-size: 12px;
    line-height: 1;
    cursor: pointer;
    opacity: 0.72;
}

.wechat-app .wechat-emoji-manage-trigger:hover,
.wechat-app .wechat-emoji-manage-trigger:focus-visible {
    background: rgba(7, 193, 96, 0.12);
    opacity: 1;
    outline: none;
}

.wechat-app .wechat-emoji-manage-menu {
    display: none;
    flex-direction: row;
    gap: 6px;
    padding: 8px 10px 6px;
    border-bottom: 1px solid rgba(0, 0, 0, 0.08);
}

.wechat-app .wechat-emoji-manage-menu.is-open {
    display: flex;
}

.wechat-app .wechat-emoji-manage-action {
    flex: 1 1 0;
    min-width: 0;
    min-height: 32px;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 4px;
    padding: 6px 5px;
    border: 1px solid rgba(7, 193, 96, 0.22);
    border-radius: 9px;
    background: rgba(7, 193, 96, 0.1);
    color: #0b8f52;
    font-size: 12px;
    font-weight: 600;
    line-height: 1.2;
    white-space: nowrap;
    cursor: pointer;
}

.wechat-app .wechat-emoji-manage-action.is-danger {
    border-color: rgba(255, 59, 48, 0.2);
    background: rgba(255, 59, 48, 0.08);
    color: #b54742;
}

.wechat-app .wechat-emoji-manage-action:disabled {
    border-color: rgba(0, 0, 0, 0.08);
    background: rgba(0, 0, 0, 0.05);
    color: #aaa;
    cursor: default;
    opacity: 0.75;
}

.wechat-app .wechat-emoji-selection-hint {
    padding: 0 10px 6px;
    color: #888;
    font-size: 11px;
    line-height: 1.4;
}

.wechat-app .wechat-emoji-selection-hint button {
    padding: 0;
    margin-left: 4px;
    border: 0;
    background: transparent;
    color: #07c160;
    font-size: 11px;
    cursor: pointer;
}

/* 自定义表情样式 */
#phone-panel-content .phone-screen .wechat-app .wechat-custom-emoji-grid {
    grid-template-columns: repeat(auto-fill, minmax(56px, 1fr));
    justify-items: center;
    align-items: center;
    gap: 12px 10px;
    padding: 2px 0 8px;
}

#phone-panel-content .phone-screen .wechat-app .wechat-custom-emoji-empty {
    grid-column: 1 / -1;
    width: 100%;
    min-height: 54px;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 3px;
    color: #7f8792;
    font-size: 12px;
    line-height: 1.35;
    text-align: center;
}

#phone-panel-content .phone-screen .wechat-app .wechat-custom-emoji-empty small {
    color: #a0a6af;
    font-size: 10px;
}

#phone-panel-content .phone-screen .wechat-app .custom-emoji-item,
#phone-panel-content .phone-screen .wechat-app .wechat-custom-emoji-grid .emoji-add {
    width: 56px;
    height: 56px;
    padding: 0;
    overflow: hidden;
    border-radius: 8px;
    box-sizing: border-box;
}

#phone-panel-content .phone-screen .wechat-app .custom-emoji-item img {
    width: 100%;
    height: 100%;
    object-fit: cover;
}

.wechat-app .custom-emoji-item.is-broken {
    border: 1px dashed rgba(120, 128, 140, 0.5);
    box-sizing: border-box;
    background: rgba(238, 241, 245, 0.9);
}

.wechat-app .custom-emoji-broken-placeholder {
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    color: #8b95a3;
    font-size: 15px;
    pointer-events: none;
}

.emoji-add {
    border: 2px dashed #ccc;
    color: #999;
    font-size: 18px;
    display: flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    transition: all 0.2s;
}

.emoji-add:hover {
    border-color: #07c160;
    color: #07c160;
    background: #f0f9f4;
}

.emoji-item {
    font-size: 20px;
    text-align: center;
    cursor: pointer;
    padding: 2px;
    border-radius: 4px;
    transition: background 0.2s;
}

.emoji-item:hover {
    background: #f0f0f0;
}

.emoji-item:active {
    background: #e0e0e0;
}

/* ========================================
   更多功能面板样式 (已修复布局和美化)
   ======================================== */

.more-panel {
    padding: 10px 0 6px 0;
    background: transparent; /* 🔥 去掉灰白底色 */
    border-top: 0.5px solid rgba(0,0,0,0.1);
    max-height: 160px;
    overflow-y: auto;
}

.more-grid {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-start;
    padding: 0 10px; /* 🔥 缩小左右内边距 */
}

.more-item {
    display: flex;
    flex-direction: column;
    align-items: center;
    width: 25%;
    margin-bottom: 10px; /* 🔥 缩小行间距 */
    cursor: pointer;
    text-align: center;
    padding: 0;
}

.more-icon {
    width: 36px; /* 🔥 缩小图标框 */
    height: 36px;
    background: #fff;
    border: 1px solid #f0f0f0;
    border-radius: 8px; /* 🔥 缩小圆角 */
    display: flex !important;
    align-items: center !important;
    justify-content: center !important;
    color: #333;
    margin-bottom: 4px; /* 🔥 缩小间距 */
    transition: all 0.2s;
    box-shadow: 0 1px 3px rgba(0,0,0,0.05);
    line-height: 1;
    padding: 0;
}

/* ========================================
   图标居中和尺寸控制（合并版）
   ======================================== */
.more-icon i,
.more-icon svg {
    display: block !important;
    margin: auto !important;
    fill: currentColor;
    /* 注意：不要在这里设置 font-size、width、height */
    /* 让 HTML 中的内联样式生效 */
}

.more-item:hover .more-icon {
    background: #f8f8f8;
    transform: scale(1.05);
}

.more-item:active .more-icon {
    background: #f0f0f0;
    transform: scale(0.95);
}

.more-name {
    font-size: 10px; /* 🔥 缩小字体 */
    color: #888;
    text-align: center;
    line-height: 1.2;
}

/* 移动端响应式保持不变，但新的样式已足够灵活，这里可以留空或删除 */
@media (max-width: 500px) {
    /* 新的Flex布局已足够好，这里可以不需要特殊规则 */
    /* 如果需要微调，可以在这里添加 */
}

/* ========================================
   头像设置弹窗
   ======================================== */

.avatar-settings-modal {
    position: fixed;
    top: 0;
    left: 0;
    right: 0;
    bottom: 0;
    background: rgba(0, 0, 0, 0.5);
    display: flex;
    align-items: center;
    justify-content: center;
    z-index: 1000;
}

.avatar-settings-content {
    background: #fff;
    border-radius: 12px;
    padding: 20px;
    width: 90%;
    max-width: 300px;
}

.avatar-settings-title {
    font-size: 18px;
    font-weight: 600;
    margin-bottom: 15px;
    text-align: center;
}

.avatar-preview {
    width: 80px;
    height: 80px;
    border-radius: 8px;
    background: #f0f0f0;
    margin: 0 auto 15px;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 40px;
    cursor: pointer;
    position: relative;
    overflow: hidden;
}

.avatar-preview img {
    width: 100%;
    height: 100%;
    object-fit: cover;
}

.avatar-upload-btn {
    display: block;
    width: 100%;
    padding: 10px;
    background: #f0f0f0;
    border: none;
    border-radius: 6px;
    font-size: 14px;
    cursor: pointer;
    margin-bottom: 10px;
}

.remark-input {
    width: 100%;
    padding: 10px;
    border: 0.5px solid #ddd;
    border-radius: 6px;
    font-size: 14px;
    margin-bottom: 15px;
    outline: none;
}

.remark-input:focus {
    border-color: #07c160;
}

.avatar-settings-buttons {
    display: flex;
    gap: 10px;
}

.avatar-settings-buttons button {
    flex: 1;
    padding: 10px;
    border: none;
    border-radius: 6px;
    font-size: 14px;
    cursor: pointer;
}

.save-avatar-btn {
    background: #07c160;
    color: #fff;
}

.cancel-avatar-btn {
    background: #f0f0f0;
    color: #666;
}

/* ========================================
   空状态优化
   ======================================== */

.wechat-empty {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    padding: 100px 20px;
    color: #b2b2b2;
}

.wechat-empty i {
    font-size: 64px;
    color: #ddd;
    margin-bottom: 15px;
}

/* ========================================
   滚动条美化
   ======================================== */

/* 🔥 默认隐藏 wechat-content 滚动条 */
.wechat-content {
    scrollbar-width: none; /* Firefox */
    -ms-overflow-style: none; /* IE and Edge */
}

.wechat-content::-webkit-scrollbar {
    display: none; /* Chrome, Safari */
}

/* 🔥 隐藏聊天消息区的滚动条 */
.wechat-app .chat-messages::-webkit-scrollbar {
    display: none;
}

/* 🔥 当内容区包含朋友圈时隐藏滚动条 */
.wechat-content:has(.moments-page)::-webkit-scrollbar {
    display: none;
}

.wechat-content:has(.moments-page) {
    scrollbar-width: none;
    -ms-overflow-style: none;
}

.wechat-app .chat-messages {
    scrollbar-width: none; /* Firefox */
    -ms-overflow-style: none; /* IE and Edge */
}

/* 🔥 新增：隐藏通讯录的滚动条 */
.contacts-scrollable::-webkit-scrollbar {
    display: none;
}

/* ========================================
   个人页样式优化 - 紧凑设计
   ======================================== */

.wechat-profile {
    background: linear-gradient(to bottom, #ededed 0%, #f5f5f5 100%);
    min-height: 100%;
    padding-bottom: 10px;
}

/* 个人信息卡片 */
.profile-card {
    background: #fff;
    padding: 15px 12px;
    display: flex;
    align-items: center;
    gap: 12px;
    position: relative;
}

.profile-avatar-large {
    width: 50px;
    height: 50px;
    border-radius: 50%;
    background: #fff;
    border: 1px solid #d8d8d8;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 26px;
    flex-shrink: 0;
    cursor: pointer;
    position: relative;
    overflow: hidden;
    transition: transform 0.3s ease, box-shadow 0.3s ease;
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.05);
}

.profile-avatar-large:hover {
    transform: scale(1.05);
    box-shadow: 0 2px 6px rgba(0, 0, 0, 0.12);
}

.profile-avatar-large:active {
    transform: scale(0.95);
}

/* 头像编辑提示 */
.avatar-edit-hint {
    position: absolute;
    bottom: 0;
    left: 0;
    right: 0;
    background: rgba(0, 0, 0, 0.6);
    color: #fff;
    font-size: 10px;
    padding: 2px;
    text-align: center;
    opacity: 0;
    transition: opacity 0.3s;
}

.profile-avatar-large:hover .avatar-edit-hint {
    opacity: 1;
}

.profile-avatar-large img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    border-radius: 50%;
}

.profile-user-info {
    flex: 1;
}

.profile-username {
    font-size: 15px;
    font-weight: 600;
    color: #000;
    margin-bottom: 3px;
}

.profile-signature {
    font-size: 11px;
    color: #888;
    margin-bottom: 2px;
    line-height: 1.3;
}

/* 分隔线 */
.profile-divider {
    height: 6px;
    background: transparent;
}

/* 功能列表 */
.profile-functions {
    background: #fff;
}

.profile-function-item {
    display: flex;
    align-items: center;
    padding: 10px 12px;
    border-bottom: 0.5px solid #f0f0f0;
    cursor: pointer;
    transition: background 0.2s;
}

.profile-function-item:last-child {
    border-bottom: none;
}

.profile-function-item:active {
    background: #f8f8f8;
}

.function-icon-wrapper {
    width: 32px;
    height: 32px;
    border-radius: 8px;
    display: flex;
    align-items: center;
    justify-content: center;
    color: #fff;
    font-size: 14px;
    flex-shrink: 0;
    margin-right: 10px;
    box-shadow: 0 2px 6px rgba(0, 0, 0, 0.1);
}

.function-content {
    flex: 1;
}

.function-title {
    font-size: 13px;
    font-weight: 500;
    color: #000;
    margin-bottom: 1px;
}

.function-desc {
    font-size: 10px;
    color: #999;
}

.function-arrow {
    color: #c8c8c8;
    font-size: 12px;
    margin-left: 8px;
}

/* 数据统计 */
.profile-stats {
    background: #fff;
    display: flex;
    padding: 8px 0;
}

.stat-item {
    flex: 1;
    text-align: center;
}

.stat-number {
    font-size: 14px;
    font-weight: 600;
    color: #07c160;
    margin-bottom: 1px;
}

.stat-label {
    font-size: 10px;
    color: #888;
}

/* 编辑资料弹窗优化 */
.profile-edit-modal {
    position: fixed;
    top: 0;
    left: 0;
    right: 0;
    bottom: 0;
    background: rgba(0, 0, 0, 0.6);
    display: flex;
    align-items: center;
    justify-content: center;
    z-index: 10000;
    animation: fadeIn 0.3s;
}

@keyframes fadeIn {
    from { opacity: 0; }
    to { opacity: 1; }
}

.profile-edit-content {
    background: #fff;
    border-radius: 16px;
    padding: 25px;
    width: 90%;
    max-width: 320px;
    box-shadow: 0 10px 40px rgba(0, 0, 0, 0.3);
    animation: slideUp 0.3s;
}

@keyframes slideUp {
    from { transform: translateY(50px); opacity: 0; }
    to { transform: translateY(0); opacity: 1; }
}

.profile-edit-title {
    font-size: 20px;
    font-weight: 600;
    text-align: center;
    margin-bottom: 20px;
    color: #000;
}

.profile-edit-avatar {
    width: 90px;
    height: 90px;
    border-radius: 12px;
    background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
    margin: 0 auto 20px;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 45px;
    cursor: pointer;
    position: relative;
    overflow: hidden;
    box-shadow: 0 6px 20px rgba(102, 126, 234, 0.4);
    transition: transform 0.2s;
}

.profile-edit-avatar:hover {
    transform: scale(1.05);
}

.profile-edit-avatar img {
    width: 100%;
    height: 100%;
    object-fit: cover;
}

.profile-edit-input {
    width: 100%;
    padding: 12px 15px;
    border: 1.5px solid #e5e5e5;
    border-radius: 8px;
    font-size: 15px;
    margin-bottom: 12px;
    box-sizing: border-box;
    transition: border-color 0.3s;
}

.profile-edit-input:focus {
    outline: none;
    border-color: #07c160;
}

.profile-edit-upload-btn {
    display: block;
    width: 100%;
    padding: 12px;
    background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
    color: #fff;
    border: none;
    border-radius: 8px;
    font-size: 14px;
    font-weight: 500;
    cursor: pointer;
    margin-bottom: 15px;
    transition: transform 0.2s, box-shadow 0.3s;
    box-shadow: 0 4px 12px rgba(102, 126, 234, 0.4);
}

.profile-edit-upload-btn:hover {
    transform: translateY(-2px);
    box-shadow: 0 6px 20px rgba(102, 126, 234, 0.6);
}

.profile-edit-upload-btn:active {
    transform: translateY(0);
}

.profile-edit-buttons {
    display: flex;
    gap: 12px;
    margin-top: 20px;
}

.profile-save-btn {
    flex: 1;
    padding: 12px;
    border: none;
    border-radius: 8px;
    font-size: 15px;
    font-weight: 500;
    cursor: pointer;
    background: #07c160;
    color: #fff;
    transition: background 0.2s;
}

.profile-save-btn:hover {
    background: #06a752;
}

.profile-cancel-btn {
    flex: 1;
    padding: 12px;
    border: 1.5px solid #e5e5e5;
    border-radius: 8px;
    font-size: 15px;
    font-weight: 500;
    cursor: pointer;
    background: #fff;
    color: #666;
    transition: background 0.2s;
}

.profile-cancel-btn:hover {
    background: #f8f8f8;
}

/* ========================================
   📇 通讯录美化
   ======================================== */

.wechat-contacts {
    position: relative;
    height: 100%;
    display: flex;
    flex-direction: column;
    background: #f5f5f5;
    overflow: hidden;
}

.contacts-search {
    padding: 10px 15px;
    background: #ededed;
    flex-shrink: 0;
}

.contacts-scrollable {
    flex: 1;
    overflow-y: auto;
    overflow-x: hidden;
    -webkit-overflow-scrolling: touch;
}

.search-input {
    width: 100%;
    padding: 8px 12px;
    border: none;
    border-radius: 6px;
    background: #fff;
    font-size: 14px;
    outline: none;
}

.contacts-functions {
    background: #fff;
    padding: 0;
    margin-bottom: 8px;
}

.function-item {
    display: flex;
    align-items: center;
    padding: 8px 12px;
    cursor: pointer;
    transition: background 0.2s;
    border-bottom: 0.5px solid #e5e5e5;  /* 🔥 添加分隔线 */
}

.function-item:last-child {
    border-bottom: none;  /* 🔥 最后一个不要分隔线 */
}

.function-item:active {
    background: #f0f0f0;
}

.function-icon {
    width: 32px;
    height: 32px;
    border-radius: 6px;
    display: flex;
    align-items: center;
    justify-content: center;
    color: #fff;
    font-size: 15px;
    margin-right: 10px;
}

.function-name {
    font-size: 13px;
    color: #000;
}

.contacts-function-main {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
}

.contacts-list {
    background: #fff;
    /* 🔥 删除这行（如果有）：overflow-y: auto; */
}
.contacts-group {
    position: relative;
}

.group-letter {
    position: sticky;
    top: 0;
    background: #f5f5f5;
    padding: 5px 15px;
    font-size: 13px;
    font-weight: 600;
    color: #666;
    z-index: 10;
}

.contacts-group-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    cursor: pointer;
}

.contacts-group-title {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    min-width: 0;
}

.contacts-group-create-btn {
    border: none;
    background: transparent;
    color: #576b95;
    font-size: 18px;
    line-height: 1;
    width: 24px;
    height: 20px;
    padding: 0;
    cursor: pointer;
    font-weight: 400;
    flex-shrink: 0;
}

.contact-item,
.contact-group-item {
    display: flex;
    align-items: center;
    padding: 6px 15px;
    border-bottom: 0.5px solid #e5e5e5;
    cursor: pointer;
    transition: background 0.2s;
}

.contact-item:active,
.contact-group-item:active {
    background: #f0f0f0;
}

.contacts-empty-row {
    padding: 10px 15px;
    color: #999;
    font-size: 13px;
    background: #fff;
    border-bottom: 0.5px solid #e5e5e5;
}

.contact-avatar {
    width: 36px;
    height: 36px;
    border-radius: 50%;
    background: #fff;
    border: 1px solid #d8d8d8;
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.05);
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 18px;
    margin-right: 10px;
    flex-shrink: 0;
    overflow: hidden;
}

.contact-avatar img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    border-radius: inherit;
}

.contact-name {
    font-size: 15px;
    color: #000;
    font-weight: 500;
}

.letter-index {
    position: absolute;
    right: 2px;
    top: 126px;
    bottom: 52px;
    transform: none;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    gap: 0;
    z-index: 100;
    padding: 4px 0 8px;
    overflow: visible;
    box-sizing: border-box;
}

.letter-item {
    font-size: 9px;
    color: #667eea;
    font-weight: 600;
    cursor: pointer;
    padding: 0 4px;
    transition: all 0.2s;
    line-height: 1;
    text-align: center;
    box-sizing: border-box;
    min-height: 12px;
}

.letter-item:active {
    background: #667eea;
    color: #fff;
    border-radius: 50%;
}

/* 聊天背景支持 */
.wechat-app .chat-room {
    background-size: cover !important;
    background-position: center !important;
}

/* ========================================
   ⚙️ 设置页面开关样式
   ======================================== */

.toggle-switch {
    position: relative;
    display: inline-block;
    width: 50px;
    height: 28px;
}

.toggle-switch input {
    opacity: 0;
    width: 0;
    height: 0;
}

.toggle-slider {
    position: absolute;
    cursor: pointer;
    top: 0;
    left: 0;
    right: 0;
    bottom: 0;
    background-color: #ccc;
    transition: 0.3s;
    border-radius: 28px;
}

.toggle-slider:before {
    position: absolute;
    content: "";
    height: 20px;
    width: 20px;
    left: 4px;
    bottom: 4px;
    background-color: white;
    transition: 0.3s;
    border-radius: 50%;
    box-shadow: 0 2px 4px rgba(0, 0, 0, 0.2);
}

.toggle-switch input:checked + .toggle-slider {
    background-color: #07c160;
}

.toggle-switch input:checked + .toggle-slider:before {
    transform: translateX(22px);
}

/* ========================================
   📸 朋友圈样式 - 高仿微信
   ======================================== */

/* 朋友圈页面容器 */
.moments-page {
    min-height: 100%;
}

/* 朋友圈顶部栏特殊样式 */
.moments-header-style {
    /* 保留按钮布局调整，不再覆盖顶部玻璃背景 */
}

/* 🔥 朋友圈头部按钮特殊样式 */
.moments-header-style .wechat-header-right {
    gap: 0;
    min-width: auto;
    align-items: center;
    padding-top: 2px;
}

.moments-header-style .wechat-header-btn {
    font-size: 13px;
    padding: 6px;
}

.moments-header-style .wechat-header-title {
    white-space: nowrap;
    text-align: center;
}

.moments-header-style .wechat-header-left {
    min-width: 30px;
}

/* 🔥 删除白色强制样式，跟随全局文字颜色 */

/* 朋友圈列表 */
.moments-feed {
    padding: 0;
    /* 🔥 移除硬编码背景，由内联样式控制 */
}

.moments-pull-refresh-indicator {
    height: 0;
    overflow: hidden;
    transition: height 0.18s ease;
    display: flex;
    align-items: center;
    justify-content: center;
    color: #8a8a8a;
    font-size: 12px;
}

.moments-pull-refresh-inner {
    height: 36px;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
}

.moments-pull-refresh-indicator.ready .moments-pull-refresh-inner {
    color: #07c160;
}

.moments-pull-refresh-indicator.loading .moments-pull-refresh-inner {
    color: #576b95;
}

.moments-pull-refresh-indicator.success .moments-pull-refresh-inner {
    color: #07c160;
}

.moments-pull-refresh-indicator.error .moments-pull-refresh-inner {
    color: #d93025;
}

.moments-empty-tip {
    text-align: center;
    padding: 60px 20px;
    color: #999;
}

.moments-empty-tip p {
    margin: 8px 0;
}

.moments-empty-tip .tip-sub {
    font-size: 12px;
    color: #bbb;
}

/* 单条朋友圈 */
.moment-item {
    display: flex;
    padding: 12px 15px;
    border-bottom: 0.5px solid #e5e5e5;
    position: relative;
}

.moment-delete-btn {
    position: absolute;
    top: 10px;
    right: 12px;
    display: none;
    align-items: center;
    justify-content: center;
    width: 20px;
    height: 20px;
    border: none;
    border-radius: 0;
    background: transparent;
    color: #ff4d4f;
    font-size: 12px;
    line-height: 1;
    box-shadow: none;
    z-index: 6;
    cursor: pointer;
    padding: 0;
}

.moment-item.show-delete .moment-delete-btn {
    display: inline-flex;
}

/* 头像列 */
.moment-avatar-col {
    width: 44px;
    height: 44px;
    margin-right: 10px;
    flex-shrink: 0;
    border-radius: 50%;
    background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 22px;
    overflow: hidden;
}

.moment-avatar-col img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    border-radius: inherit;
}

.moment-avatar-img {
    width: 44px;
    height: 44px;
    border-radius: 6px;
    object-fit: cover;
}

.moment-avatar-emoji {
    width: 44px;
    height: 44px;
    border-radius: 6px;
    background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 22px;
}

.moment-image-prompt-box,
.moment-image-generated-box {
    position: relative;
    width: 100%;
    height: 100%;
    min-height: 86px;
    border-radius: 4px;
    overflow: hidden;
    cursor: pointer;
    background: #f3f3f3;
}

.moment-image-prompt-front {
    position: relative;
    width: 100%;
    height: 100%;
    min-height: inherit;
}

.moment-image-prompt-box.is-desc-open .moment-image-prompt-front,
.moment-image-generated-box.is-desc-open > .moment-img,
.moment-image-generated-box.is-desc-open > .moment-image-regenerate,
.moment-image-generated-box.is-desc-open > .moment-image-show-desc {
    display: none !important;
}

.moment-image-prompt-box.is-desc-open .moment-image-desc-panel,
.moment-image-generated-box.is-desc-open .moment-image-desc-panel {
    display: flex;
}

.moment-image-prompt-mask {
    position: absolute;
    inset: 0;
    background: linear-gradient(180deg, rgba(0,0,0,0.08), rgba(0,0,0,0.52));
}

.moment-image-prompt-generate {
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-direction: column;
    gap: 6px;
    padding: 10px;
    box-sizing: border-box;
    color: #fff;
    text-align: center;
}

.moment-image-prompt-icon {
    width: 32px;
    height: 32px;
    border-radius: 9px;
    display: flex;
    align-items: center;
    justify-content: center;
    background: rgba(255,255,255,0.18);
    border: 1px solid rgba(255,255,255,0.24);
    font-size: 15px;
}

.moment-image-prompt-text {
    font-size: 10px;
    line-height: 1.2;
    font-weight: 600;
}

.moment-image-prompt-error {
    max-width: 100%;
    font-size: 9px;
    line-height: 1.25;
    color: rgba(255,255,255,0.9);
    word-break: break-word;
}

.moment-image-show-desc,
.moment-image-regenerate,
.moment-image-restore {
    position: absolute;
    z-index: 4;
    appearance: none;
    -webkit-appearance: none;
    border: none;
    cursor: pointer;
    font-family: inherit;
    background: transparent;
    color: #fff;
    box-shadow: none;
    text-shadow: 0 1px 3px rgba(0,0,0,0.55);
    backdrop-filter: none;
    -webkit-backdrop-filter: none;
}

.moment-image-show-desc {
    right: 5px;
    bottom: 5px;
    max-width: calc(100% - 8px);
    padding: 4px 7px;
    border-radius: 4px;
    font-size: 10px;
    line-height: 1.1;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
}

.moment-image-regenerate {
    left: 5px;
    bottom: 5px;
    width: 26px;
    height: 26px;
    border-radius: 4px;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 10px;
    font-weight: 400;
    line-height: 1;
}

.moment-image-desc-panel {
    display: none;
    position: absolute;
    inset: 0;
    padding: 8px;
    padding-bottom: 30px;
    box-sizing: border-box;
    align-items: center;
    justify-content: center;
    background: #f7f7f7;
    border: 1px dashed #dedede;
    border-radius: 4px;
    color: #666;
    z-index: 3;
}

.moment-image-desc-text {
    width: 100%;
    max-height: 100%;
    overflow-y: auto;
    font-size: 10px;
    line-height: 1.45;
    text-align: center;
    white-space: pre-wrap;
    word-break: break-word;
}

.moment-image-restore {
    right: 5px;
    bottom: 5px;
    padding: 4px 7px;
    border-radius: 4px;
    font-size: 10px;
    line-height: 1.1;
}

/* 内容列 */
.moment-content-col {
    flex: 1;
    min-width: 0;
}

.moment-author {
    font-size: 15px;
    font-weight: 500;
    color: #576b95;
    margin-bottom: 4px;
}

.moment-text {
    font-size: 15px;
    color: #000;
    line-height: 1.5;
    margin-bottom: 8px;
    word-wrap: break-word;
}

/* 图片网格 */
.moment-images {
    display: grid;
    gap: 4px;
    margin-bottom: 8px;
}

.moment-images.single {
    grid-template-columns: 1fr;
    max-width: 180px;
}

.moment-images.double {
    grid-template-columns: repeat(2, 1fr);
    max-width: 180px;
}

.moment-images.quad {
    grid-template-columns: repeat(2, 1fr);
    max-width: 180px;
}

.moment-images.grid {
    grid-template-columns: repeat(3, 1fr);
    max-width: 220px;
}

.moment-img-wrapper {
    aspect-ratio: 1;
    overflow: hidden;
    border-radius: 4px;
    background: #f5f5f5;
}

.moment-images.double .moment-image-prompt-generate,
.moment-images.quad .moment-image-prompt-generate,
.moment-images.grid .moment-image-prompt-generate {
    gap: 3px;
    padding: 5px;
}

.moment-images.double .moment-image-prompt-icon,
.moment-images.quad .moment-image-prompt-icon,
.moment-images.grid .moment-image-prompt-icon {
    width: clamp(20px, 22%, 26px);
    height: clamp(20px, 22%, 26px);
    border-radius: 6px;
    font-size: clamp(11px, 3vw, 13px);
}

.moment-images.double .moment-image-prompt-text,
.moment-images.quad .moment-image-prompt-text,
.moment-images.grid .moment-image-prompt-text {
    max-width: 100%;
    font-size: clamp(8px, 2.5vw, 9px);
    line-height: 1.1;
}

.moment-images.double .moment-image-show-desc,
.moment-images.quad .moment-image-show-desc,
.moment-images.grid .moment-image-show-desc,
.moment-images.double .moment-image-restore,
.moment-images.quad .moment-image-restore,
.moment-images.grid .moment-image-restore {
    right: 3px;
    bottom: 3px;
    padding: 3px 5px;
    border-radius: 3px;
    font-size: clamp(8px, 2.45vw, 9px);
    line-height: 1;
}

.moment-images.grid .moment-image-show-desc,
.moment-images.grid .moment-image-restore {
    padding: 2px 4px;
}

.moment-img {
    width: 100%;
    height: 100%;
    object-fit: cover;
}

.moment-img-placeholder {
    width: 100%;
    height: 100%;
    display: flex;
    align-items: center;
    justify-content: center;
    background: #e8e8e8;
    color: #999;
    font-size: 11px;
    text-align: center;
    padding: 4px;
    box-sizing: border-box;
}

/* 底部：时间+操作 */
.moment-footer {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 8px;
}

.moment-time {
    font-size: 12px;
    color: #b2b2b2;
}

.moment-action-btn {
    width: 28px;
    height: 20px;
    background: #f7f7f7;
    border-radius: 4px;
    display: flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    position: relative;
}

.moment-action-btn i {
    font-size: 12px;
    color: #576b95;
}

/* 操作弹窗 - 白色玻璃风格 */
.action-popup {
    position: absolute;
    right: 30px;
    top: 50%;
    transform: translateY(-50%);
    background: rgba(255, 255, 255, 0.95);
    backdrop-filter: blur(10px);
    -webkit-backdrop-filter: blur(10px);
    border-radius: 6px;
    display: flex;
    z-index: 100;
    animation: popupFade 0.15s ease;
    box-shadow: 0 2px 12px rgba(0, 0, 0, 0.15);
}

@keyframes popupFade {
    from { opacity: 0; transform: translateY(-50%) scale(0.9); }
    to { opacity: 1; transform: translateY(-50%) scale(1); }
}

.action-popup-btn {
    display: flex;
    align-items: center;
    gap: 3px;
    padding: 5px 10px;
    color: #576b95;
    font-size: 12px;
    cursor: pointer;
    white-space: nowrap;
}

.action-popup-btn:first-child {
    border-right: 1px solid #e5e5e5;
}

.action-popup-btn i {
    font-size: 10px;
}

.action-popup-btn:active {
    background: rgba(0, 0, 0, 0.05);
}

/* 互动区（点赞+评论） */
.moment-interactions {
    background: #f7f7f7;
    border-radius: 4px;
    overflow: hidden;
}

.interaction-likes {
    padding: 6px 10px;
    display: flex;
    align-items: flex-start;
    gap: 6px;
    border-bottom: 0.5px solid #e5e5e5;
}

.interaction-likes i {
    color: #576b95;
    font-size: 12px;
    margin-top: 2px;
}

.like-names {
    font-size: 13px;
    color: #576b95;
    line-height: 1.4;
}

.interaction-comments {
    padding: 6px 10px;
}

.comment-row {
    font-size: 13px;
    line-height: 1.5;
    margin-bottom: 2px;
    cursor: pointer;
    padding: 2px 4px;
    margin-left: -4px;
    margin-right: -4px;
    border-radius: 4px;
    transition: background 0.2s;
}

.comment-row:hover {
    background: rgba(0, 0, 0, 0.05);
}

.comment-row:active {
    background: rgba(0, 0, 0, 0.1);
}

.comment-row:last-child {
    margin-bottom: 0;
}

.comment-author {
    color: #576b95;
    font-weight: 500;
}

.comment-reply {
    color: #000;
    margin: 0 4px;
}

.comment-colon {
    color: #000;
}

.comment-content {
    color: #000;
}

/* ========================================
   📝 朋友圈内嵌评论输入框
   ======================================== */

.inline-comment-box {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 6px 8px;
    background: #fff;
    border-top: 0.5px solid #e5e5e5;
    margin-top: 4px;
}

.inline-comment-input {
    flex: 1;
    padding: 6px 10px;
    border: 0.5px solid #ddd;
    border-radius: 4px;
    font-size: 13px;
    background: #f7f7f7;
    outline: none;
    min-width: 0;
}

.inline-comment-input:focus {
    border-color: #576b95;
    background: #fff;
}

.inline-comment-send {
    background: none;
    color: #576b95;
    border: none;
    font-size: 18px;
    cursor: pointer;
    flex-shrink: 0;
    padding: 4px 8px;
}

.inline-comment-send:active {
    color: #4a5a7a;
}

/* 🔥 禁止朋友圈下拉刷新 */
.moments-page {
    overscroll-behavior: none !important;
    -webkit-overflow-scrolling: touch;
    /* 🔥 隐藏滚动条 */
    scrollbar-width: none; /* Firefox */
    -ms-overflow-style: none; /* IE and Edge */
    /* 🔥 相对定位，让评论输入框能正确定位 */
    position: relative;
    height: 100%;
    overflow-y: auto;
}

.moments-page::-webkit-scrollbar {
    display: none;
}

/* 🔥 朋友圈内容区也隐藏滚动条 */
.moments-feed {
    scrollbar-width: none;
    -ms-overflow-style: none;
}

.moments-feed::-webkit-scrollbar {
    display: none;
}

/* ========================================
   微信零钱明细
   ======================================== */
#phone-panel-content .phone-screen .wechat-app.wechat-wallet-ledger-page {
    background: #f2f3f5;
    color: #202124;
}

#phone-panel-content .phone-screen .wechat-wallet-ledger-scroll {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    overflow-x: hidden;
    touch-action: pan-y;
    overscroll-behavior: contain;
    scrollbar-width: none;
}

#phone-panel-content .phone-screen .wechat-wallet-ledger-scroll::-webkit-scrollbar {
    display: none;
}

#phone-panel-content .phone-screen .wechat-wallet-ledger-hero {
    background: linear-gradient(145deg, #08c86d 0%, #06b65b 58%, #05a94f 100%);
    color: #fff;
    padding: 30px 14px 24px;
}

#phone-panel-content .phone-screen .wechat-wallet-ledger-nav {
    display: grid;
    grid-template-columns: 34px minmax(0, 1fr) 34px;
    align-items: center;
    min-height: 34px;
}

#phone-panel-content .phone-screen .wechat-wallet-ledger-nav button {
    width: 34px;
    height: 34px;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: transparent;
    color: #fff;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-size: 16px;
    cursor: pointer;
}

#phone-panel-content .phone-screen .wechat-wallet-ledger-nav button:active {
    background: rgba(255, 255, 255, 0.16);
}

#phone-panel-content .phone-screen .wechat-wallet-ledger-title {
    min-width: 0;
    text-align: center;
    font-size: 16px;
    font-weight: 600;
    line-height: 1.3;
}

#phone-panel-content .phone-screen .wechat-wallet-ledger-brand {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 7px;
    margin-top: 18px;
    color: rgba(255, 255, 255, 0.86);
    font-size: 13px;
}

#phone-panel-content .phone-screen .wechat-wallet-ledger-stats {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    margin-top: 26px;
}

#phone-panel-content .phone-screen .wechat-wallet-ledger-stat {
    min-width: 0;
    padding: 0 7px;
    text-align: center;
    border-right: 1px solid rgba(255, 255, 255, 0.13);
}

#phone-panel-content .phone-screen .wechat-wallet-ledger-stat:last-child {
    border-right: 0;
}

#phone-panel-content .phone-screen .wechat-wallet-ledger-stat-label {
    display: block;
    color: rgba(255, 255, 255, 0.78);
    font-size: 10px;
    line-height: 1.3;
    white-space: nowrap;
}

#phone-panel-content .phone-screen .wechat-wallet-ledger-stat-value {
    display: block;
    margin-top: 7px;
    color: #fff;
    font-size: 18px;
    font-weight: 650;
    line-height: 1.2;
    font-variant-numeric: tabular-nums;
    overflow: hidden;
    text-overflow: ellipsis;
}

#phone-panel-content .phone-screen .wechat-wallet-ledger-stat-value.is-compact { font-size: 14px; }
#phone-panel-content .phone-screen .wechat-wallet-ledger-stat-value.is-tight { font-size: 12px; }

#phone-panel-content .phone-screen .wechat-wallet-ledger-filters {
    display: grid !important;
    grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
    align-items: stretch !important;
    gap: 10px !important;
    width: 100% !important;
    height: 48px !important;
    min-height: 48px !important;
    max-height: 48px !important;
    margin: 0 !important;
    padding: 0 12px !important;
    box-sizing: border-box !important;
    overflow: hidden !important;
    background: #fff !important;
    border: 0 !important;
    border-bottom: 1px solid #e8e8e8 !important;
    border-radius: 0 !important;
    box-shadow: none !important;
}

#phone-panel-content .phone-screen .wechat-wallet-ledger-filter {
    position: relative !important;
    display: block !important;
    min-width: 0 !important;
    width: auto !important;
    height: 48px !important;
    min-height: 48px !important;
    max-height: 48px !important;
    margin: 0 !important;
    padding: 0 !important;
    border: 0 !important;
    border-radius: 0 !important;
    background: transparent !important;
    box-shadow: none !important;
    line-height: normal !important;
    overflow: hidden !important;
}

#phone-panel-content .phone-screen .wechat-wallet-ledger-filter:last-child {
    text-align: right;
}

#phone-panel-content .phone-screen .wechat-wallet-ledger-filter select {
    position: static !important;
    display: block !important;
    width: 100% !important;
    min-width: 0 !important;
    max-width: 100% !important;
    height: 48px !important;
    min-height: 48px !important;
    max-height: 48px !important;
    margin: 0 !important;
    padding: 0 22px 0 2px !important;
    box-sizing: border-box !important;
    border: 0 !important;
    border-radius: 0 !important;
    outline: none !important;
    background: transparent !important;
    background-image: none !important;
    box-shadow: none !important;
    color: #303134 !important;
    font-family: inherit !important;
    font-size: 13px !important;
    font-weight: 400 !important;
    line-height: normal !important;
    appearance: none !important;
    -webkit-appearance: none !important;
    transform: none !important;
    cursor: pointer !important;
}

#phone-panel-content .phone-screen .wechat-wallet-ledger-filter:last-child select {
    padding-left: 2px !important;
    padding-right: 22px !important;
    text-align: right !important;
    text-align-last: right !important;
}

#phone-panel-content .phone-screen .wechat-wallet-ledger-filter i {
    position: absolute;
    right: 3px;
    top: 50%;
    transform: translateY(-50%);
    color: #5f6368;
    font-size: 10px;
    pointer-events: none;
}

#phone-panel-content .phone-screen .wechat-wallet-ledger-filter:last-child i {
    right: 3px;
    left: auto;
}

#phone-panel-content .phone-screen .wechat-wallet-ledger-day {
    height: 34px;
    padding: 0 14px;
    display: flex;
    align-items: center;
    background: #f2f3f5;
    color: #8a8d91;
    font-size: 11px;
    border-bottom: 1px solid #eceef0;
}

#phone-panel-content .phone-screen .wechat-wallet-ledger-row {
    min-height: 66px;
    display: grid;
    grid-template-columns: 36px minmax(0, 1fr) minmax(74px, auto);
    gap: 10px;
    align-items: center;
    padding: 8px 14px;
    background: #fff;
    box-sizing: border-box;
}

#phone-panel-content .phone-screen .wechat-wallet-ledger-icon {
    width: 34px;
    height: 34px;
    border-radius: 50%;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    color: #fff;
    font-size: 14px;
}

#phone-panel-content .phone-screen .wechat-wallet-ledger-icon.is-transfer { background: #2d8cf0; }
#phone-panel-content .phone-screen .wechat-wallet-ledger-icon.is-redpacket { background: #e45b4b; }
#phone-panel-content .phone-screen .wechat-wallet-ledger-icon.is-honey { background: #cf4f8d; }
#phone-panel-content .phone-screen .wechat-wallet-ledger-icon.is-shopping { background: #f28c28; }
#phone-panel-content .phone-screen .wechat-wallet-ledger-icon.is-other { background: #14ad60; }

#phone-panel-content .phone-screen .wechat-wallet-ledger-copy,
#phone-panel-content .phone-screen .wechat-wallet-ledger-money {
    min-width: 0;
    align-self: stretch;
    display: flex;
    flex-direction: column;
    justify-content: center;
    border-bottom: 1px solid #ececec;
}

#phone-panel-content .phone-screen .wechat-wallet-ledger-name {
    color: #25272a;
    font-size: 13px;
    line-height: 1.35;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
}

#phone-panel-content .phone-screen .wechat-wallet-ledger-detail {
    margin-top: 4px;
    color: #92969b;
    font-size: 10px;
    line-height: 1.3;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
}

#phone-panel-content .phone-screen .wechat-wallet-ledger-money {
    align-items: flex-end;
    text-align: right;
}

#phone-panel-content .phone-screen .wechat-wallet-ledger-amount {
    color: #202124;
    font-size: 14px;
    font-weight: 600;
    line-height: 1.35;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
}

#phone-panel-content .phone-screen .wechat-wallet-ledger-amount.is-income {
    color: #08b85d;
}

#phone-panel-content .phone-screen .wechat-wallet-ledger-time {
    margin-top: 4px;
    color: #9a9da1;
    font-size: 10px;
    line-height: 1.3;
    font-variant-numeric: tabular-nums;
}

#phone-panel-content .phone-screen .wechat-wallet-ledger-empty {
    min-height: 180px;
    padding: 32px 20px;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 10px;
    color: #9aa0a6;
    background: #fff;
    font-size: 12px;
}

#phone-panel-content .phone-screen .wechat-wallet-ledger-empty i {
    font-size: 30px;
    color: #c2c6ca;
}

#phone-panel-content .phone-screen .wechat-wallet-ledger-footer {
    padding: 15px 0 22px;
    text-align: center;
    color: #a1a5a9;
    font-size: 10px;
    background: #fff;
}

/* ========================================
   其他组件样式保持原样
   ======================================== */

/* 这里保留原有的发现页、个人页、通讯录、朋友圈等样式... */

/* 🔥 只要手机屏幕内存在聊天输入区，就自动隐藏底部的 Home 指示器三个点 */
.phone-screen:has(.chat-input-area) .phone-home-indicator {
    display: none !important;
}
        `;
            document.head.appendChild(style);
        }
    }

    _getMainShellBackgroundConfig() {
        const rawBg = String(this.wechatData?.getUserInfo?.()?.chatListBackground || '').trim();
        if (!rawBg) {
            return {
                appClass: 'wechat-app',
                appStyle: '',
                contentBgStyle: ''
            };
        }

        let appStyle = '';
        if (rawBg.startsWith('data:') || rawBg.startsWith('/') || rawBg.startsWith('http')) {
            appStyle = `background-image: url('${rawBg}'); background-size: cover; background-position: center;`;
        } else {
            appStyle = `background: ${rawBg};`;
        }

        return {
            appClass: 'wechat-app wechat-main-shell wechat-chatlist-bg-enabled',
            appStyle,
            contentBgStyle: 'background: transparent;'
        };
    }

    // 显示提示词编辑器
    showPromptEditor(app, feature) {
        const promptManager = window.VirtualPhone?.promptManager;

        // 🔥 确保提示词已加载（修复懒加载导致的 null 问题）
        if (promptManager && !promptManager._loaded) {
            promptManager.ensureLoaded();
        }

        let prompt = promptManager?.prompts?.[app]?.[feature];


        // 🔥 如果提示词不存在，尝试从默认配置获取
        if (!prompt) {
            console.warn('⚠️ 提示词不存在，尝试从默认配置获取');
            const defaults = promptManager?.getDefaultPrompts();
            prompt = defaults?.[app]?.[feature];
            if (prompt) prompt = { ...prompt };
        }

        if (!prompt) {
            console.error('❌ 无法找到提示词:', app, feature);
            this.phoneShell.showNotification('错误', '无法找到该提示词配置', '❌');
            return;
        }
        const shellBg = this._getMainShellBackgroundConfig();
        const editorContentStyle = `${shellBg.contentBgStyle || 'background: #ededed;'} padding: 15px;`;

        const html = `
        <div class="${shellBg.appClass}" style="${shellBg.appStyle}">
            <div class="wechat-header">
                <div class="wechat-header-left">
                    <button aria-label="返回" class="wechat-back-btn" id="back-from-editor">
                        <i class="fa-solid fa-chevron-left"></i>
                    </button>
                </div>
                <div class="wechat-header-title">编辑提示词</div>
                <div class="wechat-header-right">
                    <button class="wechat-header-btn" id="copy-prompt" style="color: #07c160; font-size: 14px;">
                        复制
                    </button>
                </div>
            </div>
            
            <div class="wechat-content" style="${editorContentStyle}">
                <div style="background: rgba(255,255,255,0.94); color: #1f2933; border-radius: 12px; padding: 15px;">
                    <div style="font-size: 16px; font-weight: 500; color: #1f2933; margin-bottom: 8px;">
                        ${prompt.name}
                    </div>
                    <div style="font-size: 12px; color: #5f6368; margin-bottom: 15px;">
                        ${prompt.description}
                    </div>
                    
                    ${promptManager?.renderPromptPresetControls?.(app, feature) || ''}

                    <textarea id="prompt-editor" style="
                        width: 100%;
                        min-height: 300px;
                        padding: 12px;
                        background: #f7f7f7;
                        color: #1f2933;
                        caret-color: #07c160;
                        border: 1px solid #e5e5e5;
                        border-radius: 8px;
                        font-size: 14px;
                        font-family: monospace;
                        resize: vertical;
                        box-sizing: border-box;
                    ">${prompt.content}</textarea>
                    
                    <div style="margin-top: 15px; display: flex; gap: 10px;">
                        <button id="reset-prompt" style="
                            flex: 1;
                            padding: 10px;
                            background: #f0f0f0;
                            color: #666;
                            border: none;
                            border-radius: 6px;
                            font-size: 14px;
                            cursor: pointer;
                        ">恢复默认</button>

                        <button id="save-prompt" style="
                            flex: 1;
                            padding: 10px;
                            background: #07c160;
                            color: #fff;
                            border: none;
                            border-radius: 6px;
                            font-size: 14px;
                            cursor: pointer;
                        ">保存</button>
                    </div>
                </div>
            </div>
        </div>
    `;

        this.phoneShell.setContent(html);
        promptManager?.bindPromptPresetControls?.(
            document.querySelector('.phone-view-current') || document,
            app,
            feature,
            '#prompt-editor',
            {
                notify: (title, message, icon) => this.phoneShell.showNotification(title, message, icon)
            }
        );

        // 返回按钮
        document.getElementById('back-from-editor')?.addEventListener('click', () => {
            this.showSettings();
        });

        // 保存按钮
        document.getElementById('save-prompt')?.addEventListener('click', () => {
            const content = document.getElementById('prompt-editor').value;
            try {
                promptManager?.updateActivePromptUserPreset?.(app, feature, content) ?? promptManager?.updatePrompt(app, feature, content);
                this.phoneShell.showNotification('保存成功', '提示词已更新', '✅');
            } catch (e) {
                this.phoneShell.showNotification('不能保存默认', e?.message || '请先新增预设再保存', '⚠️');
            }
        });

        // 恢复默认按钮
        document.getElementById('reset-prompt')?.addEventListener('click', () => {
            const defaultContent = promptManager?.resetPromptToDefault?.(app, feature)
                ?? promptManager?.getDefaultPrompts?.()?.[app]?.[feature]?.content
                ?? '';
            document.getElementById('prompt-editor').value = defaultContent;
            this.phoneShell.showNotification('已恢复', '已恢复为默认提示词', '🔄');
        });

        // 复制按钮
        document.getElementById('copy-prompt')?.addEventListener('click', () => {
            const textarea = document.getElementById('prompt-editor');
            textarea.select();
            document.execCommand('copy');
            /* [v4.157.0 · R22-X8] 跨 App 剪贴板：把「刚复制了什么、还能不能跨 App 粘」
             *   交给唯一桥判决，本层只写暂存（写入归宿主）。门控不通过时照样提示已复制，
             *   但**不再声称可以跨 App 粘** —— 失败态如实说出，不塌陷成一句话。 */
            const _r22State = this._r22StageClipboard(textarea.value, 'prompt-editor');
            const _r22Note = clipboardNote(_r22State);
            this.phoneShell.showNotification('已复制', _r22Note || '提示词已复制到剪贴板', '📋');
        });
    }

    /** [v4.157.0 · R22-X8] 把一段文本登记为「可跨 App 粘贴」的暂存项。
     *   暂存的写盘与生命期归宿主（这里），能不能粘由 `config/cross-app-clipboard.js` 判。
     *   键固定为 `rp22_clipboard`，同时挂 `_r22Clipboard` 供诊断面/角色读取。 */
    _r22StageClipboard(text, srcApp) {
        const body = String(text == null ? '' : text);
        if (!body.trim()) {
            this._r22Clipboard = { face: 'empty' };
            try { window.VirtualPhone._r22Clipboard = this._r22Clipboard; } catch (e) {}
            return this._r22Clipboard;
        }
        const rec = { text: body, at: Date.now(), srcApp: String(srcApp || '') };
        try { this.storage?.set?.('rp22_clipboard', rec); } catch (e) {}
        const state = clipboardState(rec, Date.now());
        this._r22Clipboard = state;
        try { window.VirtualPhone._r22Clipboard = state; } catch (e) {}
        return state;
    }
    /** [R22-X8] 反向读口：某个 App 想粘贴时先问这一句（读不到 ≠ 能粘，读不到就是 empty）。 */
    _r22PasteGate(targetApp) {
        let rec = null;
        try { rec = this.storage?.get?.('rp22_clipboard') || null; } catch (e) { rec = null; }
        const state = clipboardState(rec, Date.now());
        this._r22Clipboard = state;
        try { window.VirtualPhone._r22Clipboard = state; } catch (e) {}
        return state;
    }

    // 🔥 新增：批量添加联系人（支持AI生成的联系人）
    addContacts(contactsArray) {
        if (!Array.isArray(contactsArray)) {
            console.error('❌ addContacts 参数必须是数组');
            return;
        }

        let addedCount = 0;

        contactsArray.forEach(contact => {
            // 检查是否已存在
            const exists = this.wechatData.findContactAliasConflict?.(
                [contact.name, contact.remark].filter(Boolean)
            );

            if (!exists) {
                const addedContact = this.wechatData.addContact({
                    id: `contact_${Date.now()}_${Math.random()}`,
                    name: contact.name,
                    avatar: contact.avatar || '👤',
                    remark: contact.remark || '',
                    relation: contact.relation || '',
                    letter: this.wechatData.getFirstLetter(contact.name)
                });
                if (contact.gender) {
                    this.wechatData.setContactGender?.(addedContact?.id || contact.name, contact.gender);
                }
                addedCount++;
            } else if (contact.gender && this.wechatData.getContactGender?.(exists.id || exists.name) === 'unknown') {
                this.wechatData.setContactGender?.(exists.id || exists.name, contact.gender);
            }
        });

        if (addedCount > 0) {

            // 如果当前在通讯录页面，刷新界面
            if (this.currentView === 'contacts') {
                this.render();
            }
        }

        return addedCount;
    }

    render() {
        // 🔥 终极修复：强制从存储重新加载数据，彻底解决前后台实例脱步（Desync）问题
        // 🔥🔥🔥 核心修复：loadData() 返回 messages:{} 空对象（懒加载机制），
        // 所以必须同时重置 _messagesLoaded 标记，否则 getMessages() 会误以为已加载而跳过从存储读取！
        this.wechatData._messagesLoaded = {};
        this.wechatData._messagesDirty = {};
        this.wechatData.data = this.wechatData.loadData();

        // 🔥🔥🔥 核心修复：loadData() 后 currentChat 仍指向旧对象，必须重新绑定到新数据中的同ID聊天！
        // 否则 currentChat.unread = 0 只修改了旧对象，新数据中的未读数不变，红点无法消除。
        if (this.currentChat) {
            const refreshedChat = this.wechatData.getChat(this.currentChat.id);
            if (refreshedChat) {
                this.currentChat = refreshedChat;
            }
        }
        this._reconcileMusicListeningWithPlayback();

        this._wechatPanelMode = 'main';
        this._isAvatarManagerOpen = false;
        if (!this.currentChat) {
            this.chatView?.resetTransientInputPanels?.();
        }
        this._applyCustomChatStyle(this._getUserCustomChatCss());
        const chatList = this.wechatData.getChatList();

        // 🔥 强制消红点：只要用户看到了这个聊天，立即清空未读
        if (this.currentChat && this.currentChat.unread > 0) {
            this.currentChat.unread = 0;
            this.wechatData.saveData();
        }

        // 重新计算真实的未读总数
        /* [v4.157.0 · R22-O9] 未读角标单口径：汇总与封顶（99+）由 config/unread-badge.js 唯一给出，
         *   本层不再自己 reduce；每会话的 unread 仍来自阅读游标（chat-read-cursor）那一份。 */
        const _r22Badge = badgeOf(chatList);
        window.VirtualPhone._r22UnreadBadge = { face: _r22Badge.face, total: _r22Badge.total, label: _r22Badge.label };
        const unreadCount = _r22Badge.total;

        // 🔥 始终同步最新的未读总数到全局 App 图标
        if (window.VirtualPhone?.home) {
            const apps = window.VirtualPhone.home.apps;
            if (apps) {
                // [v2.91.0] 唯一写出口：写入 currentApps 并镜像到 home.apps，不再各自写一份
                if (typeof window.VirtualPhone.setAppBadge === 'function') {
                    window.VirtualPhone.setAppBadge('wechat', unreadCount);
                } else {
                    const wechatAppIcon = apps.find(a => a.id === 'wechat');
                    if (wechatAppIcon && wechatAppIcon.badge !== unreadCount) {
                        wechatAppIcon.badge = unreadCount;
                        window.dispatchEvent(makePhoneEvent(PHONE_EVENTS.UPDATE_GLOBAL_BADGE));
                        if (window.VirtualPhone.storage) window.VirtualPhone.storage.saveApps(apps);
                    }
                }
            }
        }

        // 根据当前视图决定顶部栏内容
        const getHeaderTitle = () => {
            if (this.currentChat) {
                // 🔥 群聊：标题可点击，显示群人数（+1 代表用户自己）
                if (this.currentChat.type === 'group') {
                    const memberCount = (this.currentChat.members?.length || 0) + 1;
                    const shortName = this.getShortGroupName(this.currentChat.name, 6);
                    return `<span id="group-header-title" style="cursor: pointer;">${shortName}<span style="color:#666;">(${memberCount})</span></span>`;
                }
                const currentContact = this.currentChat.contactId
                    ? this.wechatData.getContact(this.currentChat.contactId)
                    : this.wechatData.getContactByName(this.currentChat.name);
                const nickname = String(currentContact?.name || this.currentChat.name || '').trim();
                const isHoneyContact = currentContact?.sourceApp === 'honey' || currentContact?.sourceLabel === '蜜语' || currentContact?.sourceLabel === '主播';
                if (!isHoneyContact) return nickname;
                const honeyLabel = currentContact?.sourceLabel === '主播' || String(currentContact?.relation || '').includes('主播') ? '主播' : '蜜语';
                return `
                    <span style="position:relative; display:inline-flex; align-items:center; justify-content:center; line-height:1.1; overflow:visible;">
                        <span style="position:absolute; left:50%; top:-11px; transform:translateX(-50%); display:inline-flex; align-items:center; gap:3px; padding:1px 5px; border-radius:999px; background:rgba(255,105,180,0.14); color:#ff5fa2; font-size:8px; line-height:1; border:1px solid rgba(255,105,180,0.24); white-space:nowrap;">
                            <i class="fa-solid fa-heart" style="font-size:7px;"></i>${honeyLabel}
                        </span>
                        <span>${nickname}</span>
                    </span>
                `;
            }
            if (this.currentView === 'discover') return '发现';
            return '微信';
        };

        const getMusicListenIndicator = () => {
            if (!this.currentChat) return '';
            const session = this.wechatData.getMusicListening?.(this.currentChat.id);
            if (!session) return '';
            return `
                <span class="wechat-music-listen-indicator" title="正在一起听歌" aria-label="正在一起听歌">
                    <span></span><span></span><span></span>
                </span>
            `;
        };

        const getHeaderRight = () => {
            if (this.currentChat) {
                return `<button aria-label="更多" class="wechat-header-btn" id="chat-info">
                    <i class="fa-solid fa-ellipsis"></i>
                </button>`;
            }
            if (this.currentView === 'moments') {
                return `
                    <button class="wechat-header-btn" id="moments-post-btn" title="发朋友圈" aria-label="发朋友圈">
                        <i class="fa-solid fa-camera"></i>
                    </button>`;
            }
            if (this.currentView === 'discover') {
                /* 官方「发现」页右上角是「搜索」胶囊 + 「＋」；本仓无全局搜索实现，
                 * 只保留视觉位置中的「＋」，点击给「未实现」提示，不静默。 */
                return `
                    <button aria-label="更多" class="wechat-header-btn" id="discover-more-btn">
                        <i class="fa-solid fa-plus"></i>
                    </button>`;
            }
            return `
                <button aria-label="搜索" class="wechat-header-btn" id="wechat-search">
                    <i class="fa-solid fa-search"></i>
                </button>
                <button aria-label="放大" class="wechat-header-btn" id="wechat-add">
                    <i class="fa-solid fa-plus"></i>
                </button>
            `;
        };

        const userInfo = this.wechatData.getUserInfo();
        const isMainRootView = !this.currentChat;
        const chatListBg = String(userInfo?.chatListBackground || '').trim();
        const hasMainShellBackground = isMainRootView && !!chatListBg;

        // 🔥 新增：把背景贴在整个APP最底层
        let appBgStyle = '';
        if (this.currentChat) {
            const defaultChatBg = this._getWechatAssetUrl('backgrounds/bg1.png');
            const targetBg = this.wechatData.getChatBackground(this.currentChat.id, defaultChatBg);
            if (targetBg.startsWith('data:') || targetBg.startsWith('/') || targetBg.startsWith('http')) {
                appBgStyle = `background-image: url('${targetBg}'); background-size: cover; background-position: center;`;
            } else {
                appBgStyle = `background: ${targetBg};`;
            }
        } else if (hasMainShellBackground) {
            if (chatListBg.startsWith('data:') || chatListBg.startsWith('/') || chatListBg.startsWith('http')) {
                appBgStyle = `background-image: url('${chatListBg}'); background-size: cover; background-position: center;`;
            } else {
                appBgStyle = `background: ${chatListBg};`;
            }
        }

        const headerClass = [
            'wechat-header',
            (this.currentView === 'discover' || this.currentView === 'moments') ? 'moments-header-style' : '',
            isMainRootView ? 'wechat-header-chatlist-glass' : ''
        ].filter(Boolean).join(' ');
        const appClass = [
            'wechat-app',
            isMainRootView ? 'wechat-main-shell' : '',
            hasMainShellBackground ? 'wechat-chatlist-bg-enabled' : ''
        ].filter(Boolean).join(' ');
        const contentBgStyle = (this.currentChat || hasMainShellBackground) ? 'background: transparent;' : '';

        const html = `
            <div class="${appClass}" style="${appBgStyle}">
                <!-- 顶部栏 -->
                <div class="${headerClass}">
                    <div class="wechat-header-left">
                        <button class="wechat-back-btn" id="wechat-back" type="button"
                                aria-label="${this.currentChat ? '返回微信列表' : '返回手机桌面'}"
                                title="${this.currentChat ? '返回微信列表' : '返回桌面'}">
                            <i class="fa-solid fa-chevron-left" aria-hidden="true"></i>
                        </button>
                    </div>
                    <div class="wechat-header-title">
                        <span class="wechat-header-title-text">
                            ${getHeaderTitle()}
                            ${this.currentChat ? `<span class="status-dot ${this.chatView?.getHeaderStatusDotClass?.(this.currentChat.id) || 'dot-green'}"></span>` : ''}
                            ${getMusicListenIndicator()}
                        </span>
                        ${unreadCount > 0 && !this.currentChat && this.currentView !== 'discover' ? `<span class="header-badge">(${unreadCount})</span>` : ''}
                    </div>
                    <div class="wechat-header-right">
                        ${getHeaderRight()}
                    </div>
                </div>

                <!-- 内容区 (如果在聊天中，让内容区变透明以透出底部背景) -->
                <div class="wechat-content" id="wechat-content" style="${contentBgStyle}">
                    ${this.renderContent()}
                </div>

                <!-- 底部导航（主页才显示）-->
                ${!this.currentChat ? `
                    <div class="wechat-tabbar">
                        <div class="wechat-tab ${this.currentView === 'chats' ? 'active' : ''}" data-view="chats">
                            <i class="fa-solid fa-comment"></i>
                            <span>微信</span>
                            ${unreadCount > 0 ? `<span class="tab-badge">${unreadCount}</span>` : ''}
                        </div>
                        <div class="wechat-tab ${this.currentView === 'contacts' ? 'active' : ''}" data-view="contacts">
                            <i class="fa-solid fa-address-book"></i>
                            <span>通讯录</span>
                        </div>
                        <div class="wechat-tab ${this.currentView === 'discover' ? 'active' : ''}" data-view="discover">
                            <svg class="wechat-moments-tab-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                                <circle cx="12" cy="12" r="10"></circle>
                                <path d="m14.31 8 5.74 9.94"></path>
                                <path d="M9.69 8h11.48"></path>
                                <path d="m7.38 12 5.74-9.94"></path>
                                <path d="M9.69 16 3.95 6.06"></path>
                                <path d="M14.31 16H2.83"></path>
                                <path d="m16.62 12-5.74 9.94"></path>
                            </svg>
                            <span>发现</span>
                            ${this.wechatData.hasUnreadMoments?.() ? '<span class="wechat-moments-unread-dot" aria-label="有未查看的朋友圈"></span>' : ''}
                        </div>
                        <div class="wechat-tab ${this.currentView === 'me' ? 'active' : ''}" data-view="me">
                            <i class="fa-solid fa-user"></i>
                            <span>我</span>
                        </div>
                    </div>
                ` : ''}
            </div>
        `;

        // 🔥 让4个主页面共享同一个底层 ID，防止互相切换时不断增加历史记录栈
        const viewId = this.currentChat ? `wechat-chat-${this.currentChat.id}` : `wechat-main`;
        this.phoneShell.setContent(html, viewId);
        this.bindEvents();
        /* [v4.113.0 · R13-X3] **必须在 setContent 之后**：容器没写完时 mount 只能拿到上一屏的旧 DOM。
         *   本步只负责「挂一次」；后续局部刷新由动作条自己的观察器跟进。 */
        this._mountInlineBar();

        if (this.currentView === 'contacts' && !this.currentChat) {
            setTimeout(() => {
                this.contactsView.bindEvents();
            }, 50);
        }
    }

    // ========================================
    // 🔥 头像渲染辅助函数
    // ========================================
    _getWechatBaseUrl() {
        const normalizeBase = (value) => {
            const raw = String(value || '').trim();
            if (!raw) return '';
            return raw.endsWith('/') ? raw : `${raw}/`;
        };

        const configured = normalizeBase(window.VirtualPhone?.extensionBaseUrl);
        if (configured) return configured;

        const metaBase = normalizeBase(new URL('../../', import.meta.url).href);
        const runtimePath = String(window.location?.pathname || '');
        const runtimeMatch = runtimePath.match(/(\/scripts\/extensions\/third-party\/)([^/]+)(\/)/i);
        const metaMatch = metaBase.match(/(\/scripts\/extensions\/third-party\/)([^/]+)(\/)/i);
        if (!runtimeMatch || !metaMatch || runtimeMatch[2] === metaMatch[2]) {
            return metaBase;
        }

        return metaBase.replace(metaMatch[0], `${metaMatch[1]}${runtimeMatch[2]}${metaMatch[3]}`);
    }

    _getWechatAssetUrl(relPath) {
        const safeRel = String(relPath || '').replace(/^\/+/, '');
        const base = this._getWechatBaseUrl();
        return new URL(`apps/wechat/${safeRel}`, base).href;
    }

    _resolveWechatAvatarAssetUrl(inputPath) {
        const raw = String(inputPath || '').trim().replace(/\\/g, '/');
        if (!raw || raw.includes('..')) return '';
        if (/^(?:https?:)?\/\//i.test(raw) || raw.startsWith('data:') || raw.startsWith('/')) {
            return raw;
        }
        return this._getWechatAssetUrl(`avatars/${raw.replace(/^\.?\//, '')}`);
    }

    _normalizeWechatAvatarList(list) {
        const src = Array.isArray(list) ? list : [];
        const out = [];
        const seen = new Set();
        src.forEach((item) => {
            const resolved = this._resolveWechatAvatarAssetUrl(item);
            if (!resolved || seen.has(resolved)) return;
            seen.add(resolved);
            out.push(resolved);
        });
        return out;
    }

    _normalizeWechatAvatarPool(rawPayload) {
        const payload = (rawPayload && typeof rawPayload === 'object') ? rawPayload : {};
        const male = this._normalizeWechatAvatarList([
            ...(Array.isArray(payload.male) ? payload.male : []),
            ...(Array.isArray(payload.maleAvatars) ? payload.maleAvatars : [])
        ]);
        const female = this._normalizeWechatAvatarList([
            ...(Array.isArray(payload.female) ? payload.female : []),
            ...(Array.isArray(payload.femaleAvatars) ? payload.femaleAvatars : [])
        ]);
        const maleElder = this._normalizeWechatAvatarList([
            ...(Array.isArray(payload.male_elder) ? payload.male_elder : []),
            ...(Array.isArray(payload.maleElder) ? payload.maleElder : []),
            ...(Array.isArray(payload.elderMale) ? payload.elderMale : [])
        ]);
        const femaleElder = this._normalizeWechatAvatarList([
            ...(Array.isArray(payload.female_elder) ? payload.female_elder : []),
            ...(Array.isArray(payload.femaleElder) ? payload.femaleElder : []),
            ...(Array.isArray(payload.elderFemale) ? payload.elderFemale : [])
        ]);
        const all = this._normalizeWechatAvatarList([
            ...(Array.isArray(payload.all) ? payload.all : []),
            ...male,
            ...female,
            ...maleElder,
            ...femaleElder
        ]);
        return { male, female, male_elder: maleElder, female_elder: femaleElder, all };
    }

    async _probeAvatarUrlExists(url) {
        const target = String(url || '').trim();
        if (!target) return false;
        try {
            let resp = await fetch(target, { method: 'HEAD', cache: 'no-cache' });
            if (resp.ok) return true;
            if (resp.status === 405 || resp.status === 403) {
                resp = await fetch(target, { method: 'GET', cache: 'no-cache' });
                return !!resp.ok;
            }
        } catch (e) {
            return false;
        }
        return false;
    }

    async _discoverWechatAvatarSeries(prefix, maxCount = 200) {
        const safePrefix = String(prefix || '').trim().toLowerCase();
        if (!safePrefix) return [];
        const exts = ['png', 'jpg', 'jpeg', 'webp', 'gif'];
        const out = [];
        let missBeforeStart = 0;
        let missStreakAfterStart = 0;
        let hasFoundAny = false;

        for (let idx = 1; idx <= maxCount; idx++) {
            const num = String(idx).padStart(3, '0');
            let foundUrl = '';
            for (const ext of exts) {
                const url = this._getWechatAssetUrl(`avatars/${safePrefix}${num}.${ext}`);
                // eslint-disable-next-line no-await-in-loop
                const exists = await this._probeAvatarUrlExists(url);
                if (exists) {
                    foundUrl = url;
                    break;
                }
            }

            if (foundUrl) {
                out.push(foundUrl);
                hasFoundAny = true;
                missStreakAfterStart = 0;
                continue;
            }

            if (!hasFoundAny) {
                missBeforeStart += 1;
                if (missBeforeStart >= 6) break;
            } else {
                missStreakAfterStart += 1;
                if (missStreakAfterStart >= 8) break;
            }
        }

        return out;
    }

    _hashText(text) {
        const input = String(text || '');
        let hash = 0;
        for (let i = 0; i < input.length; i++) {
            hash = ((hash << 5) - hash) + input.charCodeAt(i);
            hash |= 0;
        }
        return Math.abs(hash);
    }

    _getAvatarPoolByGender(gender = 'unknown', avatarGroup = '') {
        const safeGender = String(gender || '').trim().toLowerCase();
        const safeGroup = String(avatarGroup || '').trim().toLowerCase().replace(/[-\s]+/g, '_');
        const male = Array.isArray(this._avatarPool?.male) ? this._avatarPool.male : [];
        const female = Array.isArray(this._avatarPool?.female) ? this._avatarPool.female : [];
        const maleElder = Array.isArray(this._avatarPool?.male_elder) ? this._avatarPool.male_elder : [];
        const femaleElder = Array.isArray(this._avatarPool?.female_elder) ? this._avatarPool.female_elder : [];
        const all = Array.isArray(this._avatarPool?.all) ? this._avatarPool.all : [];

        if (safeGroup === 'male_elder' && maleElder.length > 0) return maleElder;
        if (safeGroup === 'female_elder' && femaleElder.length > 0) return femaleElder;
        if ((safeGroup === 'male_elder' || safeGroup === 'male') && male.length > 0) return male;
        if ((safeGroup === 'female_elder' || safeGroup === 'female') && female.length > 0) return female;
        if (safeGender === 'male' && male.length > 0) return male;
        if (safeGender === 'female' && female.length > 0) return female;
        if (all.length > 0) return all;
        if (male.length > 0 || female.length > 0 || maleElder.length > 0 || femaleElder.length > 0) return [...male, ...female, ...maleElder, ...femaleElder];
        return [];
    }

    _isCustomAvatarValue(avatarStr = '') {
        const raw = String(avatarStr || '').trim();
        if (!raw) return false;
        return raw.startsWith('data:image')
            || raw.startsWith('http://')
            || raw.startsWith('https://')
            || raw.startsWith('/');
    }

    _isWechatAvatarPoolAssetValue(avatarStr = '') {
        const normalized = this._normalizeAvatarPathForLookup(avatarStr).replace(/\\/g, '/');
        if (!normalized) return false;
        if (/(?:^|\/)apps\/wechat\/avatars\/(?:male|female)(?:_elder)?\d+\.(?:png|jpe?g|webp|gif)$/i.test(normalized)) {
            return true;
        }
        return (Array.isArray(this._avatarPool?.all) ? this._avatarPool.all : [])
            .some(item => this._normalizeAvatarPathForLookup(item).replace(/\\/g, '/') === normalized);
    }

    _resolveContactGenderByName(name = '') {
        const safeName = String(name || '').trim();
        if (!safeName) return 'unknown';
        const contact = this.wechatData?.findContactByNameLoose?.(safeName, { includeChats: false })
            || this.wechatData?.getContactByName?.(safeName);
        return this.wechatData?.getContactGender?.(contact?.id || safeName) || 'unknown';
    }

    _resolveContactAvatarGroupByName(name = '') {
        const safeName = String(name || '').trim();
        if (!safeName) return '';
        const contact = this.wechatData?.findContactByNameLoose?.(safeName, { includeChats: false })
            || this.wechatData?.getContactByName?.(safeName);
        return this.wechatData?.getContactAvatarGroup?.(contact?.id || safeName) || '';
    }

    _pickStableAvatarFromPool(pool = [], seed = '') {
        if (!Array.isArray(pool) || pool.length === 0) return '';
        const idx = this._hashText(String(seed || '')) % pool.length;
        return String(pool[idx] || '').trim();
    }

    _collectUsedAutoAvatarsInPool(pool = [], ignoreContactId = '') {
        const out = new Set();
        if (!Array.isArray(pool) || pool.length === 0) return out;
        const contacts = Array.isArray(this.wechatData?.getContacts?.()) ? this.wechatData.getContacts() : [];
        const poolSet = new Set(pool);
        contacts.forEach((contact) => {
            const contactId = String(contact?.id || '').trim();
            if (!contactId || contactId === ignoreContactId) return;
            if (this._isCustomAvatarValue(contact?.avatar || '')) return;
            const assigned = String(this.wechatData?.getContactAutoAvatar?.(contactId) || '').trim();
            if (assigned && poolSet.has(assigned)) {
                out.add(assigned);
            }
        });
        return out;
    }

    _resolveAutoAvatarForName(name = '', gender = 'unknown', avatarGroup = '') {
        const safeName = String(name || '').trim();
        if (!safeName || !this._avatarPoolLoaded) return '';
        const safeGroup = String(avatarGroup || '').trim().toLowerCase().replace(/[-\s]+/g, '_');
        const pool = this._getAvatarPoolByGender(gender, safeGroup);
        if (!Array.isArray(pool) || pool.length === 0) return '';

        const contact = this.wechatData?.findContactByNameLoose?.(safeName, { includeChats: false })
            || this.wechatData?.getContactByName?.(safeName);
        const contactId = String(contact?.id || '').trim();
        const stableSeed = `${safeName}|${gender}|${safeGroup}`;

        // 非通讯录临时对象：使用稳定映射，避免每次重绘随机跳变
        if (!contactId) {
            return this._pickStableAvatarFromPool(pool, stableSeed);
        }

        const existing = String(this.wechatData?.getContactAutoAvatar?.(contactId) || '').trim();
        const poolSet = new Set(pool);
        const usedByOthers = this._collectUsedAutoAvatarsInPool(pool, contactId);

        // 已分配头像仍有效且未与他人冲突，直接复用
        if (existing && poolSet.has(existing) && !usedByOthers.has(existing)) {
            return existing;
        }

        // 优先选未被其他角色占用的头像；池耗尽后允许复用
        const available = pool.filter(url => !usedByOthers.has(url));
        const candidatePool = available.length > 0 ? available : pool;
        const picked = this._pickStableAvatarFromPool(candidatePool, stableSeed);
        if (picked) {
            this.wechatData?.setContactAutoAvatar?.(contactId, picked);
        }
        return picked;
    }

    _shouldApplyContactPoolAvatar(defaultEmoji = '👤', fallbackName = '') {
        if (String(defaultEmoji || '') === '👥') return false;
        const safeName = String(fallbackName || '').trim();
        if (!safeName) return false;
        const selfName = String(this.wechatData?.getUserInfo?.()?.name || '').trim();
        return !selfName || safeName !== selfName;
    }

    _ensureWechatAvatarPoolLoaded() {
        if (this._avatarPoolLoaded || this._avatarPoolLoading) return this._avatarPoolPromise;
        this._avatarPoolLoading = true;
        const manifestUrl = this._getWechatAssetUrl(`avatars/manifest.json?t=${Date.now()}`);

        const finalize = (pool) => {
            this._avatarPool = this._normalizeWechatAvatarPool(pool);
            this._avatarPoolLoaded = true;
            this._avatarPoolLoading = false;
            const isWechatActive = !!document.querySelector('.phone-view-current .wechat-app');
            const isCallOverlayVisible = !!document.querySelector('.phone-view-current .call-fullscreen');

            if (this._wechatPanelMode === 'avatar-manager' || this._isAvatarManagerOpen) {
                this.showAvatarManager();
                return;
            }

            // 仅在微信主界面可见且不在通话全屏时刷新，避免打断设置页/通话页
            const isChatSending = !!this.chatView?.isSending;
            if (this._wechatPanelMode === 'main' && isWechatActive && !isCallOverlayVisible && !isChatSending) {
                this.render();
            }
        };

        this._avatarPoolPromise = fetch(manifestUrl, { cache: 'no-store' })
            .then(resp => (resp.ok ? resp.text() : ''))
            .then(async (rawText) => {
                let payload = null;
                try {
                    const normalizedText = String(rawText || '').replace(/^\uFEFF/, '').trim();
                    payload = normalizedText ? JSON.parse(normalizedText) : null;
                } catch (e) {
                    payload = null;
                }

                let pool = this._normalizeWechatAvatarPool(payload);
                const groups = [
                    ['male', 'male'],
                    ['female', 'female'],
                    ['male_elder', 'male_elder'],
                    ['female_elder', 'female_elder']
                ];
                const discovered = await Promise.all(groups.map(([key, prefix]) => (
                    pool[key].length > 0
                        ? Promise.resolve([])
                        : this._discoverWechatAvatarSeries(prefix, 200)
                )));
                pool = this._normalizeWechatAvatarPool({
                    all: pool.all,
                    male: pool.male.length > 0 ? pool.male : discovered[0],
                    female: pool.female.length > 0 ? pool.female : discovered[1],
                    male_elder: pool.male_elder.length > 0 ? pool.male_elder : discovered[2],
                    female_elder: pool.female_elder.length > 0 ? pool.female_elder : discovered[3]
                });
                finalize(pool);
            })
            .catch(() => finalize(null));
        return this._avatarPoolPromise;
    }

    _normalizeAvatarPathForLookup(value = '') {
        const raw = String(value || '').trim();
        if (!raw) return '';
        try {
            if (/^https?:\/\//i.test(raw)) {
                return new URL(raw).pathname.split('?')[0].split('#')[0];
            }
        } catch (e) { }
        return raw.split('?')[0].split('#')[0];
    }

    _isManagedWechatAvatarPath(value = '') {
        return /^\/backgrounds\/phone_(?:contact|avatar|wechat|chat|group|friend)_/i.test(this._normalizeAvatarPathForLookup(value));
    }

    handleWechatAvatarImageError(img, avatarValue = '') {
        const normalizedPath = this._normalizeAvatarPathForLookup(avatarValue || img?.getAttribute?.('data-avatar-src') || img?.getAttribute?.('src') || '');
        img?.remove?.();
        if (!normalizedPath || !this._isManagedWechatAvatarPath(normalizedPath) || this._missingAvatarPaths.has(normalizedPath)) return;
        this._missingAvatarPaths.add(normalizedPath);
        this._clearMissingWechatAvatarPath(normalizedPath);
    }

    _clearMissingWechatAvatarPath(pathLike = '') {
        const path = this._normalizeAvatarPathForLookup(pathLike);
        if (!path) return false;
        const data = this.wechatData?.data;
        if (!data) return false;
        let changed = false;
        const samePath = (value) => this._normalizeAvatarPathForLookup(value) === path;

        if (samePath(data.userInfo?.avatar)) {
            data.userInfo.avatar = '';
            changed = true;
        }
        (Array.isArray(data.contacts) ? data.contacts : []).forEach((contact) => {
            if (samePath(contact?.avatar)) {
                contact.avatar = '';
                changed = true;
                this.wechatData?._syncHoneyContactToGlobalStore?.(contact);
            }
        });
        (Array.isArray(data.chats) ? data.chats : []).forEach((chat) => {
            if (samePath(chat?.avatar)) {
                chat.avatar = '';
                changed = true;
            }
        });
        Object.values(data.messages || {}).forEach((messages) => {
            if (!Array.isArray(messages)) return;
            messages.forEach((message) => {
                if (samePath(message?.avatar)) {
                    message.avatar = '';
                    changed = true;
                }
                if (samePath(message?.senderAvatar)) {
                    message.senderAvatar = '';
                    changed = true;
                }
            });
        });

        if (changed) {
            this.wechatData.saveData?.();
            this.render?.();
        }
        return changed;
    }

    renderAvatar(avatar, defaultEmoji = '👤', fallbackName = '') {
        const avatarStr = String(avatar || '').trim();
        this._ensureWechatAvatarPoolLoaded();

        const pickFirstChar = (text) => {
            const arr = Array.from(String(text || '').trim());
            return arr.length > 0 ? arr[0] : '';
        };
        const isEmojiLike = (text) => /[\u{1F000}-\u{1FAFF}\u2600-\u27BF]/u.test(String(text || ''));
        const escapeHtml = (text) => String(text || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
        const escapeAttr = (text) => escapeHtml(text);

        // 优先使用显示名首字；其次使用非emoji头像文本首字
        let initial = pickFirstChar(fallbackName);
        if (!initial && avatarStr && !isEmojiLike(avatarStr)) {
            initial = pickFirstChar(avatarStr);
        }

        if (!initial) {
            if (defaultEmoji === '👥') {
                initial = '群';
            } else {
                initial = '我';
            }
        }

        const initialHtml = `<div style="position:relative;width:100%;height:100%;background:#fff;color:#000;border:none;outline:none;box-shadow:none;"><span style="position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);line-height:1;white-space:nowrap;">${escapeHtml(initial)}</span></div>`;
        const imageStyle = 'display:block;width:100%;height:100%;object-fit:cover;border:none;outline:none;box-shadow:none;border-radius:inherit;';

        let autoAvatar = '';
        if (this._shouldApplyContactPoolAvatar(defaultEmoji, fallbackName)) {
            const resolvedGender = this._resolveContactGenderByName(fallbackName);
            const resolvedGroup = this._resolveContactAvatarGroupByName(fallbackName);
            autoAvatar = this._resolveAutoAvatarForName(fallbackName, resolvedGender, resolvedGroup);
        }

        // 用户自定义头像优先；如果图片资源被删除/失效，自动回退到性别默认头像。
        if (this._isCustomAvatarValue(avatarStr) && !this._isWechatAvatarPoolAssetValue(avatarStr)) {
            if (this._missingAvatarPaths.has(this._normalizeAvatarPathForLookup(avatarStr))) return autoAvatar
                ? `<span style="display:block;position:relative;width:100%;height:100%;">${initialHtml}<img src="${escapeAttr(autoAvatar)}" style="${imageStyle};position:absolute;inset:0;" onerror="this.remove();"></span>`
                : initialHtml;
            const errorHandler = 'window.VirtualPhone?.wechatApp?.handleWechatAvatarImageError?.(this)';
            if (autoAvatar) {
                return `<span style="display:block;position:relative;width:100%;height:100%;">${initialHtml}<img src="${escapeAttr(avatarStr)}" data-avatar-src="${escapeAttr(avatarStr)}" style="${imageStyle};position:absolute;inset:0;" onerror="${errorHandler};this.onerror=function(){this.remove();};this.src='${escapeAttr(autoAvatar)}';"></span>`;
            }
            return `<span style="display:block;position:relative;width:100%;height:100%;">${initialHtml}<img src="${escapeAttr(avatarStr)}" data-avatar-src="${escapeAttr(avatarStr)}" style="${imageStyle};position:absolute;inset:0;" onerror="${errorHandler}"></span>`;
        }

        // 联系人头像池：无自定义头像时，按性别随机分配（稳定映射）
        if (autoAvatar) {
            return `<span style="display:block;position:relative;width:100%;height:100%;">${initialHtml}<img src="${escapeAttr(autoAvatar)}" style="${imageStyle};position:absolute;inset:0;" onerror="this.remove();"></span>`;
        }

        return initialHtml;
    }

    syncMusicListenHeaderIndicator(chatId = '') {
        const safeChatId = String(chatId || this.currentChat?.id || '').trim();
        if (!safeChatId || String(this.currentChat?.id || '').trim() !== safeChatId) return;
        const title = document.querySelector('.phone-view-current .wechat-header-title-text')
            || document.querySelector('.wechat-header-title-text');
        if (!title) return;

        title.querySelector('.wechat-music-listen-indicator')?.remove();
        const session = this.wechatData.getMusicListening?.(safeChatId);
        if (!session) return;

        const indicator = document.createElement('span');
        indicator.className = 'wechat-music-listen-indicator';
        indicator.title = '正在一起听歌';
        indicator.setAttribute('aria-label', '正在一起听歌');
        indicator.innerHTML = '<span></span><span></span><span></span>';
        title.appendChild(indicator);
    }

    endMusicListening(chatId = '', options = {}) {
        const safeChatId = String(chatId || this.currentChat?.id || '').trim();
        if (!safeChatId) return false;
        const changed = this.wechatData.endMusicListening?.(safeChatId, options)
            || this.wechatData.stopMusicListening?.(safeChatId);
        if (!changed) return false;

        if (String(this.currentChat?.id || '').trim() === safeChatId) {
            const messages = this.wechatData.getMessages(safeChatId);
            const userInfo = this.wechatData.getUserInfo();
            this.chatView?.smartUpdateMessages?.(messages, userInfo);
            this.syncMusicListenHeaderIndicator(safeChatId);
        }
        return true;
    }

    _reconcileMusicListeningWithPlayback() {
        const sessions = this.wechatData?.data?.musicListening || {};
        const activeChatIds = Object.keys(sessions).filter(chatId => sessions[chatId]?.active !== false);
        if (activeChatIds.length === 0) return;

        const musicData = window.VirtualPhone?.musicApp?.musicData || null;
        const isActuallyPlaying = !!(
            musicData
            && musicData.isPlaying
            && musicData.audioPlayer
            && !musicData.audioPlayer.paused
        );
        if (isActuallyPlaying) return;

        activeChatIds.forEach(chatId => {
            this.wechatData.endMusicListening?.(chatId, { reason: 'playback_not_active' });
        });
    }

    // 群名显示：超过6个字时缩写，人数不参与缩写
    getShortGroupName(name, maxLen = 6) {
        const chars = Array.from(String(name || '').trim());
        if (chars.length <= maxLen) return chars.join('');
        return `${chars.slice(0, maxLen).join('')}...`;
    }

    renderContent() {
        if (this.currentChat) {
            return this.chatView.renderChatRoom(this.currentChat);
        }

        switch (this.currentView) {
            case 'chats':
                return this.renderChatList();
            case 'contacts':
                return this.contactsView.render();
            case 'discover':
                return this.renderDiscover();
            case 'moments':
                return this.momentsView.renderMomentsPage();
            case 'me':
                return this.renderProfile();
            default:
                return this.renderChatList();
        }
    }

    renderChatList() {
        const chats = this.wechatData.getChatList();
        const storyTime = window.VirtualPhone?.timeManager?.getCurrentStoryTime?.() || {};
        /* [R25-X4] 真源读一次，整列共用 —— 逐行读会让同一屏出现两种格式（渲染到一半用户改了设置）。 */
        const timeFormat = readTimeFormatSettings(this.storage);

        if (chats.length === 0) {
            return `
                <div class="wechat-empty">
                    <i class="fa-solid fa-comments" style="font-size: 48px; color: #ccc;"></i>
                    <p>暂无聊天</p>
                </div>
            `;
        }

        /* [v4.156.0 · R21-X6] 你不在时的变动条（宿主咽喉判好挂 _x6，这里只画）。
         *   只有 face === 'digest' 才出现：nothing（一直在/离开没新事）与 unavailable
         *   （读不到/回拨）一律不画 —— 「没事」不冒充「有事」，「读不到」不冒充「没事」。 */
        const _digest = (typeof window !== 'undefined') ? window.VirtualPhone?._x6 : null;
        const _digestLineEsc = String((_digest && _digest.line) || '').replace(/[&<>"']/g, (c) => {
            const k = c.charCodeAt(0);
            if (k === 38) return '&amp;';
            if (k === 60) return '&lt;';
            if (k === 62) return '&gt;';
            if (k === 34) return '&quot;';
            return '&#39;';
        });
        const _digestBar = (_digest && _digest.face === 'digest' && Array.isArray(_digest.items) && _digest.items.length)
            ? `<div class="wechat-change-digest" data-x6="1"><span>${_digestLineEsc}</span></div>`
            : '';
        return `
            <div class="wechat-chat-list">
                ${_digestBar}
                ${chats.map(chat => `
                    <div class="chat-item" data-chat-id="${chat.id}">
                        <div class="chat-avatar">
                            ${this.renderAvatar(chat.avatar, chat.type === 'group' ? '👥' : '👤', chat.name)}
                        </div>
                        <div class="chat-info">
                            <div class="chat-name">
                                ${Number(chat.pinnedAt || 0) > 0 ? '<i class="fa-solid fa-thumbtack chat-pin-mark" aria-label="置顶"></i>' : ''}
                                ${chat.type === 'group' ? this.getShortGroupName(chat.name, 6) : chat.name}
                                ${chat.type === 'group' ? `<span class="group-count">(${(chat.members?.length || 0) + 1})</span>` : ''}
                            </div>
                            <div class="chat-last-msg">${chat.lastMessage || '暂无消息'}</div>
                        </div>
                        <div class="chat-meta">
                            <div class="chat-time">${formatWechatChatListTime(chat, storyTime, timeFormat)}</div>
                            ${chat.unread > 0 ? `<span class="chat-badge">${chat.unread > 99 ? '99+' : chat.unread}</span>` : ''}
                            ${this._cursorBadgeHtml(chat)}
                        </div>
                    </div>
                `).join('')}
            </div>
        `;
    }

    renderDiscover() {
        /* [v4.200.0 · 照现实重写] 官方微信 8.0.80（2026-10-23 App Store）的「发现」tab
         *   是一个**入口列表**，不是朋友圈本身：朋友圈 / 视频号 / 直播 / 扫一扫 / 搜一搜 /
         *   看一看 / 购物 / 游戏 / 小程序，点「朋友圈」才进朋友圈页。
         *   旧实现 renderDiscover() 直接 `return momentsView.renderMomentsPage()`，
         *   于是「发现」tab 和「朋友圈」是同一屏，tab 文案也写成了「朋友圈」。
         *
         *   本仓只有朋友圈真的有内容（momentsView），其余入口在本仓没有对应实现。
         *   按「照现实做结构，但不假装有功能」的纪律：
         *   - 朋友圈：可点，进朋友圈页（唯一真入口）；
         *   - 其余：照官方**位置与文案**列出，但加 `is-disabled` + `aria-disabled`，
         *     点击给一句「本机未实现」，不静默无反应（静默无反应会被当成 bug 排查）。
         *   互通说明：卡片、分组标题、行高、右侧箭头全部走官方尺寸（卡片 8px 圆角、
         *   行高 56px、分组标题 13px 灰字）。 */
        const row = (key, icon, label, extra = '') => `
            <div class="wechat-discover-row${key === 'moments' ? '' : ' is-disabled'}" data-discover="${key}"
                 ${key === 'moments' ? '' : 'aria-disabled="true" tabindex="-1"'} role="button">
                <span class="wechat-discover-icon">${icon}</span>
                <span class="wechat-discover-label">${label}</span>
                ${extra}
                <i class="fa-solid fa-chevron-right wechat-discover-arrow" aria-hidden="true"></i>
            </div>`;
        const grp = (rows) => `<div class="wechat-discover-card">${rows.join('')}</div>`;

        const hasUnread = this.wechatData.hasUnreadMoments?.();
        const momentsExtra = hasUnread
            ? '<span class="wechat-discover-dot" aria-label="有未查看的朋友圈"></span>'
            : '';

        return `
            <div class="wechat-discover">
                ${grp([
                    row('moments', '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><circle cx="12" cy="12" r="9"></circle><circle cx="8.5" cy="10" r="1.4" fill="currentColor" stroke="none"></circle><circle cx="15.5" cy="10" r="1.4" fill="currentColor" stroke="none"></circle><path d="M12 6.5c4.2 0 7.5 2.6 7.5 6s-3.3 6-7.5 6-7.5-2.6-7.5-6c0-1.3.5-2.5 1.4-3.5"></path></svg>', '朋友圈', momentsExtra),
                ])}
                ${grp([
                    row('channels', '<i class="fa-solid fa-play"></i>', '视频号'),
                    row('live', '<i class="fa-solid fa-tower-broadcast"></i>', '直播'),
                ])}
                ${grp([
                    row('scan', '<i class="fa-solid fa-expand"></i>', '扫一扫'),
                    row('search', '<i class="fa-solid fa-magnifying-glass"></i>', '搜一搜'),
                ])}
                ${grp([
                    row('look', '<i class="fa-regular fa-eye"></i>', '看一看'),
                    row('shopping', '<i class="fa-solid fa-bag-shopping"></i>', '购物'),
                    row('games', '<i class="fa-solid fa-gamepad"></i>', '游戏'),
                ])}
                ${grp([
                    row('miniprogram', '<i class="fa-solid fa-shapes"></i>', '小程序'),
                ])}
            </div>`;
    }

    renderProfile() {
        const userInfo = this.wechatData.getUserInfo();
        return `
        <div class="wechat-profile">
            <!-- 🎨 个人信息卡片 -->
            <div class="profile-card">
                <div class="profile-avatar-large" id="edit-avatar-btn">
                    ${this.renderAvatar(userInfo.avatar, '😊', userInfo.name)}
                    <div class="avatar-edit-hint">
                        <i class="fa-solid fa-camera"></i>
                    </div>
                </div>
                <div class="profile-user-info">
                    <div class="profile-username">${userInfo.name || '用户'}</div>
                    <div class="profile-signature">${userInfo.signature || '设置个性签名'}</div>
                </div>
            </div>

            <div class="profile-divider"></div>

            <!-- 🔧 功能区 -->
            <div class="profile-functions">
                <div class="profile-function-item" id="wechat-wallet-btn">
                    <div class="function-icon-wrapper" style="background: rgba(255,255,255,0.6); backdrop-filter: blur(10px); border: 1px solid rgba(255,255,255,0.3);">
                        <i class="fa-solid fa-wallet" style="color: #666;"></i>
                    </div>
                    <div class="function-content">
                        <div class="function-title">服务</div>
                        <div class="function-desc">零钱、收支明细</div>
                    </div>
                    <div class="function-arrow">
                        <i class="fa-solid fa-chevron-right"></i>
                    </div>
                </div>

                <div class="profile-function-item" id="smart-load-contacts">
                    <div class="function-icon-wrapper" style="background: rgba(255,255,255,0.6); backdrop-filter: blur(10px); border: 1px solid rgba(255,255,255,0.3);">
                        <i class="fa-solid fa-user-group" style="color: #666;"></i>
                    </div>
                    <div class="function-content">
                        <div class="function-title">智能加载联系人</div>
                        <div class="function-desc">从角色卡和聊天记录生成</div>
                    </div>
                    <div class="function-arrow">
                        <i class="fa-solid fa-chevron-right"></i>
                    </div>
                </div>

                <div class="profile-function-item" id="edit-profile-btn">
                    <div class="function-icon-wrapper" style="background: rgba(255,255,255,0.6); backdrop-filter: blur(10px); border: 1px solid rgba(255,255,255,0.3);">
                        <i class="fa-solid fa-user-pen" style="color: #666;"></i>
                    </div>
                    <div class="function-content">
                        <div class="function-title">编辑个人资料</div>
                        <div class="function-desc">修改昵称、头像、签名</div>
                    </div>
                    <div class="function-arrow">
                        <i class="fa-solid fa-chevron-right"></i>
                    </div>
                </div>

                <div class="profile-function-item" id="wechat-settings-btn">
                    <div class="function-icon-wrapper" style="background: rgba(255,255,255,0.6); backdrop-filter: blur(10px); border: 1px solid rgba(255,255,255,0.3);">
                        <i class="fa-solid fa-gear" style="color: #666;"></i>
                    </div>
                    <div class="function-content">
                        <div class="function-title">设置</div>
                        <div class="function-desc">通用、隐私、数据管理</div>
                    </div>
                    <div class="function-arrow">
                        <i class="fa-solid fa-chevron-right"></i>
                    </div>
                </div>
            </div>
            
            <!-- 📊 数据统计（可选显示） -->
            <div class="profile-divider"></div>
            <div class="profile-stats">
                <div class="stat-item">
                    <div class="stat-number">${this.wechatData.getContacts().length}</div>
                    <div class="stat-label">联系人</div>
                </div>
                <div class="stat-item">
                    <div class="stat-number">${this.wechatData.getChatList().length}</div>
                    <div class="stat-label">聊天</div>
                </div>
                <div class="stat-item">
                    <div class="stat-number">${this.wechatData.getMoments().length}</div>
                    <div class="stat-label">朋友圈</div>
                </div>
            </div>
        </div>
    `;
    }

    syncMomentsUnreadIndicator() {
        const currentView = document.querySelector('.phone-view-current') || document;
        const momentsTab = currentView.querySelector?.('.wechat-app .wechat-tab[data-view="discover"]');
        if (!momentsTab) return;

        const shouldShow = this.wechatData.hasUnreadMoments?.() === true;
        const existingDot = momentsTab.querySelector('.wechat-moments-unread-dot');
        if (shouldShow && !existingDot) {
            const dot = document.createElement('span');
            dot.className = 'wechat-moments-unread-dot';
            dot.setAttribute('aria-label', '有未查看的朋友圈');
            momentsTab.appendChild(dot);
        } else if (!shouldShow && existingDot) {
            existingDot.remove();
        }
    }

    bindEvents() {
        // 🔥🔥 统一管理事件监听，避免重复绑定 🔥🔥
        const currentView = document.querySelector('.phone-view-current') || document;
        const wechatRoot = currentView.querySelector?.('.wechat-app') || currentView;
        const addClickListener = (selector, handler) => {
            // 🔥 核心修复1：强制在当前可视图层中查找元素，防止被历史栈中残留的隐藏旧页面拦截事件！
            const element = wechatRoot.querySelector?.(selector);
            if (element) element.onclick = handler; // 🔥 使用 onclick 覆盖
        };

        // 首页的“+”号和搜索按钮
        addClickListener('#wechat-search', () => this.showSearch());
        addClickListener('#wechat-add', () => this.showAddFriendMenu());

        // 通用返回按钮
        addClickListener('#wechat-back', () => {
            if (this.currentChat) {
                this.chatView?.resetTransientInputPanels?.();
                this.currentChat = null;
                this.render();
            } else {
                if (typeof this.phoneShell?.goHome === 'function') {
                    this.phoneShell.goHome();
                } else {
                    window.dispatchEvent(new CustomEvent('phone:goHome'));
                }
            }
        });

        // 底部导航切换
        wechatRoot.querySelectorAll?.('.wechat-tab').forEach(tab => {
            tab.onclick = (e) => {
                const view = e.currentTarget.dataset.view;
                if (view) {
                    this.currentView = view;
                    this.render();
                }
            };
        });

        // 聊天列表点击
        wechatRoot.querySelectorAll?.('.wechat-chat-list .chat-item').forEach(item => {
            item.onclick = (e) => {
                const chatId = e.currentTarget.dataset.chatId;
                if (chatId) {
                    this.openChat(chatId);
                }
            };
        });
        this.bindChatListLongPressDelete();

        // 官方「发现」页是一个入口列表，点「朋友圈」才进朋友圈（v4.200.0 照现实重写）
        if (this.currentView === 'discover') {
            addClickListener('[data-discover="moments"]', () => {
                this.currentView = 'moments';
                this.render();
            });
            /* 其余入口本仓没有实现：点了要给一句人话，不静默无反应
             * （静默无反应会被当成 bug 反复排查，这是「假装有功能」的另一种形态）。 */
            document.querySelectorAll?.('.wechat-discover-row.is-disabled')?.forEach((el) => {
                el.addEventListener('click', () => {
                    const label = el.querySelector('.wechat-discover-label')?.textContent || '该功能';
                    this.app?.phoneShell?.showNotification?.('提示', `本机未实现「${label}」`, 'ℹ️');
                });
            });
        }
        // 「朋友圈」独立视图（从发现页进入）
        if (this.currentView === 'moments') {
            this.momentsView.bindMomentsEvents();
            addClickListener('#moments-post-btn', () => this.momentsView.showPostMomentPage());
        }

        // “我”页面的功能入口
        addClickListener('#edit-avatar-btn', () => this.showEditProfile());
        addClickListener('#wechat-wallet-btn', () => this.showWalletPage());
        addClickListener('#smart-load-contacts', () => this.showLoadContactsConfirm());
        addClickListener('#edit-profile-btn', () => this.showEditProfile());
        addClickListener('#wechat-settings-btn', () => this.showSettings());

        // 聊天窗口右上角的"..."按钮
        addClickListener('#chat-info', () => {
            this.chatView?.resetTransientInputPanels?.();
            this.chatView.showChatMenu();
        });

        // 🔥 群聊头部标题点击 - 进入群设置页面
        addClickListener('#group-header-title', () => {
            this.chatView?.resetTransientInputPanels?.();
            this.chatView.showGroupSettings();
        });

        // 🔥 确保子视图的事件也被绑定
        if (this.currentChat) {
            this.chatView.bindEvents();
        }

        if (this.currentView === 'contacts' && !this.currentChat) {
            // 使用 setTimeout 确保 DOM 渲染完成
            setTimeout(() => {
                if (this.contactsView) {
                    this.contactsView.bindEvents();
                }
            }, 50);
        }
    }

    _escapeWalletHtml(value = '') {
        return String(value ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');
    }

    _getWalletDateParts(record = {}) {
        const rawDate = String(record?.date || '').trim();
        const match = rawDate.match(/(\d{1,6})\s*(?:年|[-/.])\s*(\d{1,2})\s*(?:月|[-/.])\s*(\d{1,2})/);
        if (match) {
            return {
                year: Number(match[1]),
                month: Number(match[2]),
                day: Number(match[3])
            };
        }
        const timestamp = Number(record?.timestamp || record?.realTimestamp || 0);
        const date = timestamp > 0 ? new Date(timestamp) : null;
        if (date && !Number.isNaN(date.getTime())) {
            return { year: date.getFullYear(), month: date.getMonth() + 1, day: date.getDate() };
        }
        return null;
    }

    _getWalletMonthKey(record = {}) {
        const parts = this._getWalletDateParts(record);
        if (!parts) return '';
        return `${String(parts.year).padStart(4, '0')}-${String(parts.month).padStart(2, '0')}`;
    }

    _getWalletDateKey(record = {}) {
        const parts = this._getWalletDateParts(record);
        if (!parts) return 'unknown';
        return `${String(parts.year).padStart(4, '0')}-${String(parts.month).padStart(2, '0')}-${String(parts.day).padStart(2, '0')}`;
    }

    _formatWalletMonthLabel(monthKey = '') {
        const match = String(monthKey || '').match(/^(\d+)-(\d{2})$/);
        return match ? `${Number(match[1])}年${match[2]}月` : '本月';
    }

    _formatWalletDateLabel(record = {}) {
        const parts = this._getWalletDateParts(record);
        return parts ? `${parts.year}年${String(parts.month).padStart(2, '0')}月${String(parts.day).padStart(2, '0')}日` : '日期未记录';
    }

    _formatWalletNumber(value) {
        const amount = Number(value || 0);
        return Number.isFinite(amount)
            ? amount.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
            : '0.00';
    }

    _getWalletTransactionVisual(type = 'other') {
        const visuals = {
            transfer: { className: 'is-transfer', icon: 'fa-user' },
            redpacket: { className: 'is-redpacket', icon: 'fa-envelope' },
            honey: { className: 'is-honey', icon: 'fa-droplet' },
            shopping: { className: 'is-shopping', icon: 'fa-cart-shopping' },
            other: { className: 'is-other', icon: 'fa-wallet' }
        };
        return visuals[type] || visuals.other;
    }

    _renderWalletTransactionRows(transactions = []) {
        if (!transactions.length) {
            return `
                <div class="wechat-wallet-ledger-empty">
                    <i class="fa-solid fa-receipt"></i>
                    <span>本月暂无收支记录</span>
                </div>
            `;
        }

        let currentDateKey = '';
        return transactions.map(record => {
            const dateKey = this._getWalletDateKey(record);
            const dateHeader = dateKey !== currentDateKey
                ? `<div class="wechat-wallet-ledger-day">${this._escapeWalletHtml(this._formatWalletDateLabel(record))}</div>`
                : '';
            currentDateKey = dateKey;
            const visual = this._getWalletTransactionVisual(record.type);
            const delta = Number(record.delta || 0);
            const amountText = `${delta > 0 ? '+' : '-'}${this._formatWalletNumber(Math.abs(delta))}`;
            const timeText = String(record.time || '').trim() || (() => {
                const date = new Date(Number(record.realTimestamp || record.timestamp || 0));
                return Number.isNaN(date.getTime())
                    ? '--:--'
                    : `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
            })();
            const detail = String(record.detail || ({
                transfer: '微信转账',
                redpacket: '微信红包',
                honey: '蜜语',
                shopping: '微信支付'
            }[record.type] || '微信零钱')).trim();
            return `${dateHeader}
                <div class="wechat-wallet-ledger-row">
                    <span class="wechat-wallet-ledger-icon ${visual.className}"><i class="fa-solid ${visual.icon}"></i></span>
                    <div class="wechat-wallet-ledger-copy">
                        <div class="wechat-wallet-ledger-name">${this._escapeWalletHtml(record.title || '零钱收支')}</div>
                        <div class="wechat-wallet-ledger-detail">${this._escapeWalletHtml(detail)}</div>
                    </div>
                    <div class="wechat-wallet-ledger-money">
                        <div class="wechat-wallet-ledger-amount ${delta > 0 ? 'is-income' : ''}">${amountText}</div>
                        <div class="wechat-wallet-ledger-time">${this._escapeWalletHtml(timeText)}</div>
                    </div>
                </div>
            `;
        }).join('');
    }

    // 显示微信零钱明细
    showWalletPage() {
        const balance = this.wechatData.getWalletBalance();
        const isInitialized = balance !== null;
        const displayBalance = isInitialized ? this._formatWalletNumber(balance) : '***';
        const isEvaluating = !!this._isWalletEvaluating;
        const transactions = this.wechatData.getWalletTransactions?.() || [];
        const storyTime = window.VirtualPhone?.timeManager?.getCurrentStoryTime?.() || {};
        const defaultMonth = this._getWalletMonthKey(transactions[0] || storyTime)
            || this._getWalletMonthKey({ timestamp: Date.now() });
        const monthKeys = [...new Set(transactions.map(record => this._getWalletMonthKey(record)).filter(Boolean))];
        if (defaultMonth && !monthKeys.includes(defaultMonth)) monthKeys.push(defaultMonth);
        monthKeys.sort((a, b) => b.localeCompare(a));
        if (!monthKeys.includes(this._walletLedgerMonth)) this._walletLedgerMonth = monthKeys[0] || defaultMonth;
        if (!['all', 'transfer', 'redpacket', 'honey', 'shopping'].includes(this._walletLedgerType)) {
            this._walletLedgerType = 'all';
        }

        const monthlyTransactions = transactions.filter(record => this._getWalletMonthKey(record) === this._walletLedgerMonth);
        const visibleTransactions = this._walletLedgerType === 'all'
            ? monthlyTransactions
            : monthlyTransactions.filter(record => record.type === this._walletLedgerType);
        const monthlyIncome = monthlyTransactions.reduce((sum, record) => sum + Math.max(0, Number(record.delta || 0)), 0);
        const monthlyExpense = monthlyTransactions.reduce((sum, record) => sum + Math.abs(Math.min(0, Number(record.delta || 0))), 0);
        const incomeText = `+${this._formatWalletNumber(monthlyIncome)}`;
        const expenseText = `-${this._formatWalletNumber(monthlyExpense)}`;
        const longestStatValueLength = Math.max(incomeText.length, expenseText.length, displayBalance.length);
        const statValueClass = longestStatValueLength > 12 ? 'is-tight' : (longestStatValueLength > 9 ? 'is-compact' : '');
        const monthOptions = monthKeys.map(monthKey => `
            <option value="${monthKey}" ${monthKey === this._walletLedgerMonth ? 'selected' : ''}>${this._formatWalletMonthLabel(monthKey)}</option>
        `).join('');
        const typeOptions = [
            ['all', '全部类型'],
            ['transfer', '转账'],
            ['redpacket', '红包'],
            ['honey', '蜜语'],
            ['shopping', '购物']
        ].map(([value, label]) => `<option value="${value}" ${value === this._walletLedgerType ? 'selected' : ''}>${label}</option>`).join('');
        const evalLabel = isEvaluating ? '资产评估中' : (isInitialized ? '重新评估资产' : '初始资产评估');
        const evalIcon = isEvaluating ? 'fa-spinner fa-spin' : (isInitialized ? 'fa-rotate' : 'fa-wand-magic-sparkles');

        const html = `
        <div class="wechat-app wechat-wallet-ledger-page">
            <div class="wechat-wallet-ledger-scroll">
                <section class="wechat-wallet-ledger-hero">
                    <div class="wechat-wallet-ledger-nav">
                        <button class="wechat-back-btn" id="back-from-wallet" type="button" title="返回" aria-label="返回">
                            <i class="fa-solid fa-chevron-left"></i>
                        </button>
                        <div class="wechat-wallet-ledger-title">零钱明细</div>
                        <button class="wechat-wallet-eval-action" id="ai-eval-wallet-btn" type="button" title="${evalLabel}" aria-label="${evalLabel}">
                            <i class="fa-solid ${evalIcon}"></i>
                        </button>
                    </div>
                    <div class="wechat-wallet-ledger-brand"><i class="fa-solid fa-shield-halved"></i><span>微信零钱</span></div>
                    <div class="wechat-wallet-ledger-stats">
                        <div class="wechat-wallet-ledger-stat">
                            <span class="wechat-wallet-ledger-stat-label">本月收入(元)</span>
                            <strong class="wechat-wallet-ledger-stat-value ${statValueClass}">${incomeText}</strong>
                        </div>
                        <div class="wechat-wallet-ledger-stat">
                            <span class="wechat-wallet-ledger-stat-label">本月支出(元)</span>
                            <strong class="wechat-wallet-ledger-stat-value ${statValueClass}">${expenseText}</strong>
                        </div>
                        <div class="wechat-wallet-ledger-stat">
                            <span class="wechat-wallet-ledger-stat-label">当前余额(元)</span>
                            <strong class="wechat-wallet-ledger-stat-value ${statValueClass}">${displayBalance}</strong>
                        </div>
                    </div>
                </section>
                <div class="wechat-wallet-ledger-filters">
                    <div class="wechat-wallet-ledger-filter">
                        <select id="wechat-wallet-month-filter" aria-label="选择月份">${monthOptions}</select>
                        <i class="fa-solid fa-chevron-down"></i>
                    </div>
                    <div class="wechat-wallet-ledger-filter">
                        <select id="wechat-wallet-type-filter" aria-label="选择收支类型">${typeOptions}</select>
                        <i class="fa-solid fa-chevron-down"></i>
                    </div>
                </div>
                <div class="wechat-wallet-ledger-list">
                    ${this._renderWalletTransactionRows(visibleTransactions)}
                    ${visibleTransactions.length ? '<div class="wechat-wallet-ledger-footer">— 已加载全部 —</div>' : ''}
                </div>
            </div>
        </div>
        `;
        this.phoneShell.setContent(html);

        const currentView = document.querySelector('.phone-view-current') || document;
        currentView.querySelector('#back-from-wallet')?.addEventListener('click', () => this.render());
        const evalBtn = currentView.querySelector('#ai-eval-wallet-btn');
        if (evalBtn) {
            evalBtn.disabled = isEvaluating;
            evalBtn.addEventListener('click', () => this.evaluateWalletByAI());
        }
        currentView.querySelector('#wechat-wallet-month-filter')?.addEventListener('change', (event) => {
            this._walletLedgerMonth = String(event.currentTarget.value || '');
            this.showWalletPage();
        });
        currentView.querySelector('#wechat-wallet-type-filter')?.addEventListener('change', (event) => {
            this._walletLedgerType = String(event.currentTarget.value || 'all');
            this.showWalletPage();
        });
    }

    _updateWalletEvalButtonState(buttonEl, isLoading) {
        if (!buttonEl) return;
        const isInitialized = this.wechatData.getWalletBalance() !== null;
        buttonEl.disabled = isLoading;
        buttonEl.style.opacity = isLoading ? '0.78' : '';
        buttonEl.style.cursor = isLoading ? 'not-allowed' : '';
        if (buttonEl.classList.contains('wechat-wallet-eval-action')) {
            const label = isLoading ? '资产评估中' : (isInitialized ? '重新评估资产' : '初始资产评估');
            buttonEl.title = label;
            buttonEl.setAttribute('aria-label', label);
            buttonEl.innerHTML = isLoading
                ? '<i class="fa-solid fa-spinner fa-spin"></i>'
                : (isInitialized ? '<i class="fa-solid fa-rotate"></i>' : '<i class="fa-solid fa-wand-magic-sparkles"></i>');
            return;
        }
        buttonEl.innerHTML = isLoading
            ? '<i class="fa-solid fa-spinner fa-spin"></i> 评估中...'
            : (isInitialized ? '<i class="fa-solid fa-rotate"></i> 重新评估资产' : '<i class="fa-solid fa-wand-magic-sparkles"></i> 初始资产评估');
    }

    // AI 评估钱包金额
    async evaluateWalletByAI() {
        if (this._isWalletEvaluating) {
            this.phoneShell.showNotification('资产评估中', '请稍候，正在生成评估结果...', '⏳');
            return;
        }

        const isWalletReset = this.wechatData.getWalletBalance() !== null;
        if (isWalletReset) {
            const confirmed = phoneConfirm(
                '确定要重新评估微信零钱吗？\n\n' +
                '评估成功后，当前余额会被新余额替换，全部零钱收支明细也会永久清空，且无法恢复。\n\n' +
                '如果评估失败，现有余额和明细不会变更。'
            );
            if (!confirmed) return;
        }

        const context = typeof SillyTavern !== 'undefined' ? SillyTavern.getContext() : null;
        if (!context) return;

        this._isWalletEvaluating = true;
        const currentView = document.querySelector('.phone-view-current') || document;
        const evalBtn = currentView.querySelector('#ai-eval-wallet-btn');
        this._updateWalletEvalButtonState(evalBtn, true);

        this.phoneShell.showNotification('资产评估中', '正在让AI查你的底细...', '⏳');
        
        // 1. 收集信息
        const userName = context.name1 || '用户';
        let charInfo = '', userInfo = '';

        const char = (context.characters && context.characterId !== undefined)
            ? context.characters[context.characterId]
            : null;

        // 钱包评估只需要身份背景；角色扮演提示词、示例和内置世界书不应进入请求。
        if (char) {
            const limitContext = (value, maxChars) => this.wechatData?._truncateAiContextText?.(value, maxChars) || '';
            const charLines = [];
            charLines.push(`名字: ${char.name || context.name2 || '角色'}`);
            const description = limitContext(char.description, 2400);
            const personality = limitContext(char.personality, 1200);
            const scenario = limitContext(char.scenario, 1600);
            if (description) charLines.push(`描述: ${description}`);
            if (personality) charLines.push(`性格: ${personality}`);
            if (scenario) charLines.push(`场景/背景: ${scenario}`);
            charInfo = charLines.join('\n');
        } else {
            charInfo = `名字: ${context.name2 || '角色'}`;
        }

        // 用户信息：同时带入微信昵称/签名 + Persona
        const wxUser = this.wechatData?.getUserInfo?.() || {};
        const personaTextarea = document.getElementById('persona_description');
        const personaText = (personaTextarea?.value || '').trim();
        const userLines = [];
        userLines.push(`名字: ${userName}`);
        if (wxUser?.name) userLines.push(`微信昵称: ${wxUser.name}`);
        if (wxUser?.signature) userLines.push(`微信签名: ${wxUser.signature}`);
        if (personaText) {
            const limitedPersona = this.wechatData?._truncateAiContextText?.(personaText, 1600) || personaText.substring(0, 1600);
            userLines.push(`设定: ${limitedPersona}`);
        }
        userInfo = userLines.join('\n');

        // 2. 获取提示词
        const promptManager = window.VirtualPhone?.promptManager;
        if (promptManager && !promptManager._loaded && typeof promptManager.ensureLoaded === 'function') {
            promptManager.ensureLoaded();
        }
        const promptTemplate = promptManager?.getPromptForFeature('wechat', 'walletEval') || '';
        if (!promptTemplate) {
            this.phoneShell.showNotification('错误', '找不到钱包评估提示词', '❌');
            this._isWalletEvaluating = false;
            this._updateWalletEvalButtonState(evalBtn, false);
            return;
        }

        const messages = [];
        await window.VirtualPhone?.worldbookManager?.appendWorldbookMessages?.(messages, 'wechat');
        messages.push({
            role: 'system',
            content: `【当前主角角色卡】\n${charInfo || '无'}`
        });
        messages.push({
            role: 'system',
            content: '以上是参考背景，以下是 user 的信息。你是一个数据处理引擎，只负责根据背景和用户信息评估微信零钱余额，不要进行角色扮演。'
        });
        messages.push({
            role: 'system',
            content: `【用户信息】\n${userInfo || '无'}`
        });
        messages.push({
            role: 'user',
            content: promptTemplate
        });

        try {
            const apiManager = window.VirtualPhone?.apiManager;
            const result = await apiManager.callAI(messages, { appId: 'wechat' });

            if (!result.success) throw new Error(result.error);

            // 3. 解析JSON
            const jsonMatch = result.summary.match(/\{[\s\S]*\}/);
            if (!jsonMatch) throw new Error('AI返回格式有误');
            const data = JSON.parse(jsonMatch[0]);
            
            if (data.amount === undefined || data.reasoning === undefined) throw new Error('解析不到金额或原因');
            const normalizedAmount = parseFloat(data.amount);
            if (!Number.isFinite(normalizedAmount) || normalizedAmount < 0) throw new Error('AI返回的金额无效');

            // 4. 首次评估只初始化余额；重新评估则以新余额开始并清空旧流水
            if (isWalletReset) {
                await this.wechatData.resetWalletBalance(normalizedAmount);
                this._walletLedgerMonth = '';
                this._walletLedgerType = 'all';
            } else {
                this.wechatData.setWalletBalance(normalizedAmount);
            }
            
            // 5. 渲染结果弹窗
            this.showWalletResultModal(normalizedAmount, data.reasoning);
            
        } catch (e) {
            console.error('钱包评估失败:', e);
            this.phoneShell.showNotification('评估失败', e.message, '❌');
        } finally {
            this._isWalletEvaluating = false;
            const activeView = document.querySelector('.phone-view-current') || document;
            const activeBtn = activeView.querySelector('#ai-eval-wallet-btn');
            this._updateWalletEvalButtonState(activeBtn, false);
        }
    }

    showWalletResultModal(amount, reasoning) {
        // 清理遗留弹窗，避免旧图层中的同名ID干扰事件绑定
        document.querySelectorAll('#wallet-eval-modal').forEach(el => el.remove());

        const modalHtml = `
        <div id="wallet-eval-modal" class="wallet-eval-modal" style="position: absolute; inset: 0; background: rgba(0,0,0,0.6); z-index: 100; display: flex; align-items: center; justify-content: center; padding: 14px; box-sizing: border-box; animation: fadeIn 0.3s;">
            <div class="wallet-eval-modal-panel" style="background: #fff; width: 100%; max-width: 320px; max-height: 100%; border-radius: 16px; overflow: hidden; box-shadow: 0 10px 30px rgba(0,0,0,0.3); animation: slideUp 0.3s; display: flex; flex-direction: column;">
                <div style="background: linear-gradient(135deg, #07c160 0%, #06a752 100%); padding: 25px 20px 15px; text-align: center; color: #fff; flex-shrink: 0;">
                    <i class="fa-solid fa-sack-dollar" style="font-size: 40px; margin-bottom: 10px; text-shadow: 0 2px 4px rgba(0,0,0,0.2);"></i>
                    <div style="font-size: 14px; opacity: 0.9;">资产评估完成</div>
                    <div style="font-size: 32px; font-weight: bold; margin-top: 5px;">¥ ${parseFloat(amount).toFixed(2)}</div>
                </div>
                <div class="wallet-eval-modal-body" style="padding: 20px; display: flex; flex-direction: column; gap: 10px; min-height: 0;">
                    <div style="font-size: 12px; color: #999; margin-bottom: 8px;">AI 评估报告：</div>
                    <div class="wallet-eval-reasoning" style="font-size: 13px; color: #333; line-height: 1.6; background: #f5f5f5; padding: 12px; border-radius: 8px; max-height: 180px; overflow-y: auto;">
                        ${reasoning}
                    </div>
                    <button id="close-wallet-modal" style="width: 100%; padding: 12px; background: #07c160; color: #fff; border: none; border-radius: 8px; font-size: 15px; font-weight: 500; margin-top: 8px; cursor: pointer; flex-shrink: 0;">
                        开心收下
                    </button>
                </div>
            </div>
        </div>
        `;
        
        const currentView = document.querySelector('.phone-view-current') || document;
        currentView.insertAdjacentHTML('beforeend', modalHtml);

        const modalEl = currentView.querySelector('#wallet-eval-modal');
        const closeBtn = modalEl?.querySelector('#close-wallet-modal');
        if (!modalEl || !closeBtn) return;

        closeBtn.onclick = (e) => {
            e.preventDefault();
            e.stopPropagation();
            modalEl.remove();
            this.showWalletPage(); // 刷新钱包页面显示最新余额
        };
    }

    // 会话列表：长按松开后弹出“编辑/删除”操作
    bindChatListLongPressDelete() {
        if (this.currentChat || this.currentView !== 'chats') return;
        const currentView = document.querySelector('.phone-view-current') || document;
        const list = currentView.querySelector?.('.wechat-chat-list');
        if (!list) return;

        const closeDeleteMenu = () => {
            const old = document.querySelector('.wechat-chat-delete-pop');
            if (old) old.remove();
        };

        const openChatEditor = (chatId) => {
            const chat = this.wechatData.getChat(chatId);
            if (!chat) return;

            if (chat.type === 'group') {
                this.currentView = 'chats';
                this.currentChat = chat;
                this.wechatData.getMessages(chat.id);
                this.chatView?.showGroupSettings?.({ returnToChatList: true });
                return;
            }

            const contact = (chat.contactId ? this.wechatData.getContact(chat.contactId) : null)
                || this.wechatData.getContactByName?.(chat.name)
                || this.wechatData.findContactByNameLoose?.(chat.name, { includeChats: false });
            if (contact?.id && this.contactsView?.showEditContactPage) {
                this.currentView = 'contacts';
                this.currentChat = null;
                this.contactsView.showEditContactPage(contact.id, { returnToChatList: true });
                return;
            }

            this.phoneShell.showNotification('提示', '未找到对应联系人，请先到通讯录添加', '⚠️');
        };

        const showDeleteMenu = (chatId, itemEl) => {
            closeDeleteMenu();

            const rect = itemEl.getBoundingClientRect();
            const host = document.querySelector('.phone-screen') || document.body;
            const hostRect = host.getBoundingClientRect ? host.getBoundingClientRect() : { top: 0, left: 0 };
            const isBodyHost = host === document.body;
            const topPx = Math.max(8, rect.top + (rect.height / 2) - 16);
            const leftPx = Math.max(8, rect.right - 176);
            const menu = document.createElement('div');
            menu.className = 'wechat-chat-delete-pop';
            menu.style.cssText = `
                position: ${isBodyHost ? 'fixed' : 'absolute'};
                top: ${isBodyHost ? topPx : (topPx - hostRect.top)}px;
                left: ${isBodyHost ? leftPx : (leftPx - hostRect.left)}px;
                z-index: 2147483646;
                background:var(--rp34-js-surface, #fff);
                border:1px solid var(--rp34-js-sep, #e5e5e5);
                border-radius: 6px;
                padding: 0;
                box-shadow: 0 2px 10px rgba(0,0,0,0.2);
                overflow: hidden;
                display: flex;
            `;

            const baseBtnStyle = `
                border: none;
                background: transparent;
                color: #111;
                font-size: 12px;
                padding: 5px 9px;
                line-height: 1.2;
                cursor: pointer;
            `;

            const chat = this.wechatData.getChat(chatId);
            const isPinned = Number(chat?.pinnedAt || 0) > 0;

            const pinBtn = document.createElement('button');
            pinBtn.type = 'button';
            pinBtn.textContent = isPinned ? '取消置顶' : '置顶';
            pinBtn.style.cssText = `${baseBtnStyle}border-right:0.5px solid var(--rp34-js-sep, #e5e5e5);color:var(--rp34-js-wx-green, #07c160);`;
            pinBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                const targetChat = this.wechatData.getChat(chatId);
                if (!targetChat) {
                    closeDeleteMenu();
                    return;
                }
                const nextPinned = !(Number(targetChat.pinnedAt || 0) > 0);
                this.wechatData.setChatPinned?.(chatId, nextPinned);
                this.phoneShell.showNotification('微信', nextPinned ? `已置顶${targetChat.name}` : `已取消置顶${targetChat.name}`, '✅');
                closeDeleteMenu();
                this.render();
            });

            const editBtn = document.createElement('button');
            editBtn.type = 'button';
            editBtn.textContent = '编辑';
            editBtn.style.cssText = `${baseBtnStyle}border-right:0.5px solid var(--rp34-js-sep, #e5e5e5);color:var(--rp34-js-link, #576b95);`;
            editBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                closeDeleteMenu();
                openChatEditor(chatId);
            });

            const deleteBtn = document.createElement('button');
            deleteBtn.type = 'button';
            deleteBtn.textContent = '删除';
            deleteBtn.style.cssText = baseBtnStyle;
            deleteBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                const chat = this.wechatData.getChat(chatId);
                if (!chat) {
                    closeDeleteMenu();
                    return;
                }

                const ok = phoneConfirm(`确定删除与「${chat.name}」的聊天吗？\n\n删除后将清空该会话的聊天记录与相关零钱流水，且不可恢复。`);
                if (!ok) return;

                this.wechatData.deleteChat(chatId);
                this.phoneShell.showNotification('已删除', `已删除与${chat.name}的聊天`, '✅');
                closeDeleteMenu();
                this.render();
            });

            menu.appendChild(pinBtn);
            menu.appendChild(editBtn);
            menu.appendChild(deleteBtn);
            host.appendChild(menu);

            setTimeout(() => {
                document.addEventListener('click', function closeOnOutside(ev) {
                    if (!menu.contains(ev.target)) {
                        closeDeleteMenu();
                    }
                }, { once: true });
            }, 0);
        };

        // 桌面端兜底：容器级捕获，保证右键一定能弹出删除菜单
        list.addEventListener('contextmenu', (e) => {
            const item = e.target.closest('.chat-item');
            if (!item || !list.contains(item)) return;
            const chatId = item.dataset.chatId;
            if (!chatId) return;
            e.preventDefault();
            e.stopPropagation();
            showDeleteMenu(chatId, item);
        }, true);

        list.addEventListener('mousedown', (e) => {
            if (e.button !== 2) return;
            const item = e.target.closest('.chat-item');
            if (!item || !list.contains(item)) return;
            const chatId = item.dataset.chatId;
            if (!chatId) return;
            e.preventDefault();
            e.stopPropagation();
            showDeleteMenu(chatId, item);
        }, true);

        list.querySelectorAll?.('.chat-item').forEach(item => {
            const chatId = item.dataset.chatId;
            if (!chatId) return;

            let pressTimer = null;
            let longPressReady = false;
            let startX = 0;
            let startY = 0;
            let suppressOpen = false;

            const clearPress = () => {
                if (pressTimer) {
                    clearTimeout(pressTimer);
                    pressTimer = null;
                }
            };

            const startPress = (x, y) => {
                startX = x;
                startY = y;
                longPressReady = false;
                clearPress();
                pressTimer = setTimeout(() => {
                    longPressReady = true;
                }, 450);
            };

            const movePress = (x, y) => {
                if (!pressTimer) return;
                if (Math.abs(x - startX) > 10 || Math.abs(y - startY) > 10) {
                    clearPress();
                }
            };

            const endPress = () => {
                clearPress();
                if (!longPressReady) return;
                longPressReady = false;
                suppressOpen = true;
                showDeleteMenu(chatId, item);
                setTimeout(() => { suppressOpen = false; }, 350);
            };

            item.addEventListener('touchstart', (e) => {
                if (!e.touches || e.touches.length === 0) return;
                const t = e.touches[0];
                startPress(t.clientX, t.clientY);
            }, { passive: true });

            item.addEventListener('touchmove', (e) => {
                if (!e.touches || e.touches.length === 0) return;
                const t = e.touches[0];
                movePress(t.clientX, t.clientY);
            }, { passive: true });

            item.addEventListener('touchend', () => {
                endPress();
            });

            item.addEventListener('touchcancel', () => {
                clearPress();
                longPressReady = false;
            });

            item.addEventListener('mousedown', (e) => {
                // 桌面端右键：立即弹出删除菜单（不依赖 contextmenu 事件）
                if (e.button === 2) {
                    e.preventDefault();
                    e.stopPropagation();
                    suppressOpen = true;
                    showDeleteMenu(chatId, item);
                    setTimeout(() => { suppressOpen = false; }, 350);
                    return;
                }
                if (e.button !== 0) return;
                startPress(e.clientX, e.clientY);
            });

            item.addEventListener('mousemove', (e) => {
                movePress(e.clientX, e.clientY);
            });

            item.addEventListener('mouseup', () => {
                endPress();
            });

            item.addEventListener('mouseleave', () => {
                clearPress();
                longPressReady = false;
            });

            item.addEventListener('contextmenu', (e) => {
                e.preventDefault();
                e.stopPropagation();
                suppressOpen = true;
                showDeleteMenu(chatId, item);
                setTimeout(() => { suppressOpen = false; }, 350);
            });

            item.onclick = (e) => {
                if (suppressOpen || document.querySelector('.wechat-chat-delete-pop')) return;
                const targetChatId = e.currentTarget.dataset.chatId;
                if (targetChatId) this.openChat(targetChatId);
            };
        });
    }

    /** [v4.149.0 · R21-X1] 按剧情钟算的会话级未读角标（与粗计数器并排，不替换它）。
     *  消费 getChatReadCursor：no-cursor 态不亮（游标刚上线时全仓都是 no-cursor，
     *  若那时也亮角标就等于把「没读过」误报成「有新消息」，比没有这个角标更糟）。 */
    _cursorBadgeHtml(chat) {
        if (!chat?.id || !this.currentChat) return '';
        try {
            if (!this.wechatData.getChatReadCursor(chat.id)) return ''; /* no-cursor 不亮。 */
            const st = this.wechatData.unreadCursorStateOf(chat.id);
            if (st.state !== 'behind' || !(st.count > 0)) return '';
            /* 只在「当前打开的就是本会话」之外才显示 —— 自己正在看的会话不弹角标。 */
            if (String(this.currentChat.id) === String(chat.id)) return '';
            return `<span class="chat-badge chat-badge-cursor" aria-label="按剧情时间落后 ${st.count} 条">⏱${st.count > 99 ? '99+' : st.count}</span>`;
        } catch (_e) {
            return '';
        }
    }

    openChat(chatId) {
        const chat = this.wechatData.getChat(chatId);
        if (chat) {
            if (String(this.currentChat?.id || '') !== String(chatId || '')) {
                this.chatView?.resetTransientInputPanels?.();
                /* [v4.29.0 · R4-X7] 换会话作废「点了哪个选项」—— 上一个群的选位
                 *   拿到这个群来用会把 A 群的共识当成 B 群的结果（读数本来就不缓存）。 */
                try { this.groupVote?.resetScene?.(); } catch (_e) { }
            }
            // 🔥 核心修复：在进入聊天窗口之前，强行触发一次 getMessages 拉取独立存储，防止界面白板
            this.wechatData.getMessages(chatId);
            this.currentChat = chat;
            /* [v4.149.0 · R21-X1] 打开会话即落阅读游标（楼层推进 + 双钟记账）。
             *   失败不阻塞打开：游标是记账，不是门禁。 */
            try { this.wechatData.markChatRead(chatId); } catch (_e) { }
            this.render();
        }
    }

    enqueueExternalMessageForAI(chatId) {
        const safeChatId = String(chatId || '').trim();
        if (!safeChatId || !this.chatView?.isOnlineMode?.()) return false;
        const queued = this.chatView._enqueuePendingChat?.(safeChatId, {
            shouldStartTimer: false,
            shouldShowStatus: true
        });
        if (queued) this.chatView._restartPendingTimerIfNeeded?.(safeChatId);
        return !!queued;
    }

    openMoments() {
        this.momentsView.render();
    }

    // 接收新消息（从AI正文）
    receiveMessage(data) {
        const fromName = data.from || 'AI助手';
        const isGroup = data.type === 'group' || data.isGroup;
        const groupName = data.groupName || data.chatId; // 群名
        const senderInGroup = data.sender || fromName; // 群内发送者
        let chatId = data.chatId || null;
        let chat = null;

        // 🔥 优先通过 chatId 查找聊天
        if (chatId) {
            chat = this.wechatData.getChat(chatId);
        }

        // 🔥 如果没找到聊天，根据类型查找
        if (!chat) {
            const allChats = this.wechatData.getChatList();

            if (isGroup) {
                // 🔥 群聊：通过群名查找是否有同名的群
                const searchName = groupName || fromName;
                chat = allChats.find(c => c.type === 'group' && c.name === searchName);

                if (chat) {
                    chatId = chat.id;
                } else {
                    // 🔥 群不存在，创建新群聊
                    chatId = `group_${Date.now()}`;
                    chat = this.wechatData.createChat({
                        id: chatId,
                        name: searchName,
                        type: 'group',
                        avatar: data.avatar || '👥',
                        members: data.members || [senderInGroup]
                    });
                }
            } else {
                // 🔥 单聊：通过发送者名字在通讯录中查找联系人
                const existingContact = this.wechatData.findContactByAlias?.(fromName);

                if (existingContact) {
                    // 🔥 联系人存在，查找或创建对应的聊天窗口
                    chat = this.wechatData.getChatByContactId(existingContact.id);

                    if (!chat) {
                        // 也尝试通过名字查找聊天（兼容旧数据）
                        chat = allChats.find(c => c.type !== 'group' && c.name === fromName);
                    }

                    if (!chat) {
                        // 联系人存在但没有聊天窗口，创建聊天（不重复添加联系人）
                        chat = this.wechatData.createChat({
                            id: `chat_${existingContact.id}`,
                            contactId: existingContact.id,
                            name: existingContact.name,
                            type: 'single',
                            avatar: existingContact.avatar || '👤'
                        });
                    }
                    chatId = chat.id;
                } else {
                    // 🔥 也尝试通过名字直接查找聊天（可能之前没关联联系人）
                    chat = allChats.find(c => c.type !== 'group' && c.name === fromName);

                    if (chat) {
                        chatId = chat.id;
                    } else {
                        // 🔥 联系人不存在，先添加联系人再创建聊天
                        const newContactId = `contact_${Date.now()}`;
                        const createdContact = this.wechatData.addContact({
                            id: newContactId,
                            name: fromName,
                            avatar: data.avatar || '👤',
                            letter: this.wechatData.getFirstLetter(fromName)
                        });

                        const resolvedContactId = createdContact?.id || newContactId;
                        chatId = `chat_${resolvedContactId}`;
                        chat = this.wechatData.createChat({
                            id: chatId,
                            contactId: resolvedContactId,
                            name: createdContact?.name || fromName,
                            type: 'single',
                            avatar: createdContact?.avatar || data.avatar || '👤'
                        });
                    }
                }
            }
        }

        // 添加消息
        const msgSender = isGroup ? senderInGroup : (chat?.name || fromName);

        if (data.messages && Array.isArray(data.messages)) {
            data.messages.forEach(msg => {
                this.wechatData.addMessage(chatId, {
                    from: isGroup ? (msg.sender || msgSender) : msgSender,
                    content: msg.text || msg.message,
                    time: msg.timestamp || data.timestamp || '刚刚',
                    type: 'text'
                });
            });

            // 如果不在当前聊天，增加未读
            if (!this.currentChat || this.currentChat.id !== chatId) {
                chat.unread = (chat.unread || 0) + data.messages.length;
            }
        } else if (data.message) {
            this.wechatData.addMessage(chatId, {
                from: msgSender,
                content: data.message,
                time: data.timestamp || '刚刚',
                type: 'text'
            });

            if (!this.currentChat || this.currentChat.id !== chatId) {
                chat.unread = (chat.unread || 0) + 1;
            }
        }

        // 刷新界面
        if (this.currentChat && this.currentChat.id === chatId) {
            this.render();
        }

        this.wechatData.saveData();
    }

    /// ✅ 编辑个人资料（手机内部界面，不用弹窗）
    showEditProfile() {
        const userInfo = this.wechatData.getUserInfo();
        const shellBg = this._getMainShellBackgroundConfig();
        const profileContentStyle = `${shellBg.contentBgStyle || 'background: #f2f2f7;'} padding: 16px 12px;`;
        const ttsProviderOptions = this.contactsView?._getTtsProviderOptions?.() || [];
        const currentTtsProvider = this.contactsView?._getCurrentTtsProvider?.() || 'minimax_cn';
        const userTtsProvider = String(userInfo.ttsProvider || '').trim();
        const userTtsVoices = (userInfo.ttsVoices && typeof userInfo.ttsVoices === 'object')
            ? userInfo.ttsVoices
            : {};
        const legacyTtsVoice = String(userInfo.ttsVoice || '').trim();
        const ttsHistoryOptions = this.contactsView?._getTtsVoiceHistoryOptions?.() || '';
        const escapeAttr = (value) => String(value ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
        const safeNaiPromptTags = String(userInfo.naiPromptTags || userInfo.imageTags || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;');
            
        const avatarHtml = this.renderAvatar(userInfo.avatar, '😊', userInfo.name);

        const html = `
        <div class="${shellBg.appClass}" style="${shellBg.appStyle}">
            <div class="wechat-header">
                <div class="wechat-header-left">
                    <button aria-label="返回" class="wechat-back-btn" id="back-from-profile-edit">
                        <i class="fa-solid fa-chevron-left"></i>
                    </button>
                </div>
                <div class="wechat-header-title">编辑个人资料</div>
                <div class="wechat-header-right"></div>
            </div>

            <div class="wechat-content wechat-profile-edit-content" style="${profileContentStyle}">
                
                <!-- 📸 头像卡片 -->
                <div style="background: #fff; border-radius: 12px; padding: 24px 16px; text-align: center; margin-bottom: 16px;">
                    <div id="user-avatar-preview" style="
                        width: 72px;
                        height: 72px;
                        border-radius: 50%;
                        background: #f0f0f0;
                        margin: 0 auto 12px;
                        display: flex;
                        align-items: center;
                        justify-content: center;
                        font-size: 36px;
                        overflow: hidden;
                        border: 0.5px solid #e5e5ea;
                    ">${avatarHtml}</div>
                    <div id="upload-user-avatar-btn" style="
                        color: #576b95;
                        font-size: 14px;
                        font-weight: 500;
                        cursor: pointer;
                        display: inline-block;
                        padding: 4px 12px;
                    ">更换头像</div>
                    <input type="file" id="user-avatar-upload" accept="image/png, image/jpeg, image/gif, image/webp, image/*" style="display: none;">
                </div>

                <!-- 📝 基础资料卡片 (iOS 列表风格) -->
                <div style="background: #fff; border-radius: 12px; padding: 0 16px; margin-bottom: 16px;">
                    <div style="display: flex; align-items: center; padding: 16px 0; border-bottom: 0.5px solid #f0f0f0;">
                        <div style="width: 70px; font-size: 15px; color: #000;">昵称</div>
                        <input type="text" id="user-name-input" placeholder="未设置" value="${userInfo.name || ''}" maxlength="20" style="
                            flex: 1; border: none; outline: none; background: transparent; 
                            font-size: 15px; color: #333; text-align: right; min-width: 0;
                        ">
                    </div>
                    <div style="display: flex; align-items: center; padding: 16px 0;">
                        <div style="width: 70px; font-size: 15px; color: #000;">签名</div>
                        <input type="text" id="user-signature-input" placeholder="未设置" value="${userInfo.signature || ''}" maxlength="50" style="
                            flex: 1; border: none; outline: none; background: transparent; 
                            font-size: 15px; color: #333; text-align: right; min-width: 0;
                        ">
                    </div>
                    <div style="padding: 14px 0; border-top: 0.5px solid #f0f0f0;">
                        <div style="font-size: 15px; color: #000; margin-bottom: 6px;">用户固定形象Tag</div>
                        <textarea id="user-nai-prompt-tags-input" placeholder="例如：1girl, long black hair, brown eyes, casual outfit" style="
                            width: 100%; min-height: 70px; padding: 10px; border: none; border-radius: 8px;
                            background: #f9f9f9; font-size: 13px; color: #333; line-height: 1.45;
                            font-family: inherit; resize: vertical; outline: none; box-sizing: border-box;
                        ">${safeNaiPromptTags}</textarea>
                        <div style="font-size: 11px; color: #8e8e93; line-height: 1.45; margin-top: 5px;">
                            生成 [用户照片] 时会拼在 AI 图片描述前面，用于固定用户外观。
                        </div>
                    </div>
                </div>

                <div class="phone-prompt-fold wechat-user-tts-fold" data-default-open="false" style="margin-bottom: 16px;">
                    <div class="phone-prompt-fold-header" id="edit-user-tts-fold-header" role="button" tabindex="0"
                         aria-expanded="false" aria-controls="edit-user-tts-fold-content">
                        <div class="phone-prompt-fold-main">
                            <div class="phone-prompt-fold-title"><i class="fa-solid fa-microphone" aria-hidden="true" style="margin-right: 6px;"></i>专属语音音色</div>
                            <div class="phone-prompt-fold-desc">点击展开查看各服务商音色</div>
                        </div>
                        <i class="fa-solid fa-chevron-right phone-prompt-fold-arrow" aria-hidden="true"></i>
                    </div>
                    <div class="phone-prompt-fold-content" id="edit-user-tts-fold-content" aria-hidden="true">
                        <div style="display: flex; justify-content: space-between; align-items: center; gap: 8px; margin-bottom: 8px;">
                            <div style="font-size: 11px; color: #666;">历史音色快速填入</div>
                            <select id="edit-user-tts-history-select" style="border: 1px solid #ddd; background: rgba(255,255,255,0.82); border-radius: 4px; font-size: 11px; padding: 2px 4px; outline: none; max-width: 128px;">
                                <option value="">-- 历史音色 --</option>
                                ${ttsHistoryOptions}
                            </select>
                        </div>
                        <label style="display: block; margin-bottom: 7px;">
                            <div style="font-size: 11px; color: #666; margin-bottom: 3px;">用户默认语音服务商</div>
                            <select id="edit-user-tts-provider-select" style="width: 100%; height: 30px; padding: 0 8px; border: 1px solid #ddd; background: rgba(255,255,255,0.82); border-radius: 6px; font-size: 12px; box-sizing: border-box;">
                                <option value="" ${!userTtsProvider ? 'selected' : ''}>跟随全局设置</option>
                                ${ttsProviderOptions.map(option => `
                                    <option value="${escapeAttr(option.id)}" ${userTtsProvider === option.id ? 'selected' : ''}>${escapeAttr(option.label)}</option>
                                `).join('')}
                            </select>
                        </label>
                        <div style="display: flex; flex-direction: column; gap: 7px;">
                            ${ttsProviderOptions.map(option => {
                                const providerVoice = String(userTtsVoices?.[option.id] || '').trim();
                                const value = providerVoice || (option.id === currentTtsProvider ? legacyTtsVoice : '');
                                return `
                                    <label style="display: block;">
                                        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 3px;">
                                            <span style="font-size: 11px; color: #666;">${escapeAttr(option.label)}</span>
                                            ${option.id === currentTtsProvider ? '<span style="font-size: 10px; color: #07c160;">当前</span>' : ''}
                                        </div>
                                        <input type="text" class="edit-user-tts-provider-input" data-provider="${escapeAttr(option.id)}"
                                               placeholder="${escapeAttr(option.placeholder)}" value="${escapeAttr(value)}" style="width: 100%; padding: 8px 10px; border: 1px solid #ddd; background: rgba(255,255,255,0.82); border-radius: 6px; font-size: 12px; box-sizing: border-box;">
                                    </label>
                                `;
                            }).join('')}
                        </div>
                        <div style="font-size: 10px; color: #8e8e93; line-height: 1.4; margin-top: 7px;">点击自己发送的文字语音条时，会优先使用这里设置的音色。</div>
                    </div>
                </div>

                <!-- iOS蓝按钮 -->
                <button id="save-user-profile" style="
                    width: 100%; padding: 14px; background: #ffffff; color: #050505; 
                    border: none; border-radius: 12px; font-size: 16px; font-weight: 500; 
                    cursor: pointer; margin-bottom: 20px; transition: transform 0.1s;
                ">应用并保存所有更改</button>

            </div>
        </div>
        `;

        this.phoneShell.setContent(html);

        const userTtsFold = document.querySelector('.wechat-user-tts-fold');
        const userTtsFoldHeader = document.getElementById('edit-user-tts-fold-header');
        const userTtsFoldContent = document.getElementById('edit-user-tts-fold-content');
        const setUserTtsFoldExpanded = (expanded) => {
            const isExpanded = expanded === true;
            userTtsFold?.classList.toggle('is-open', isExpanded);
            userTtsFoldHeader?.setAttribute('aria-expanded', String(isExpanded));
            userTtsFoldContent?.setAttribute('aria-hidden', String(!isExpanded));
        };
        const toggleUserTtsFold = () => {
            setUserTtsFoldExpanded(!userTtsFold?.classList.contains('is-open'));
        };
        userTtsFoldHeader?.addEventListener('click', toggleUserTtsFold);
        userTtsFoldHeader?.addEventListener('keydown', (event) => {
            if (event.key !== 'Enter' && event.key !== ' ') return;
            event.preventDefault();
            toggleUserTtsFold();
        });
        setUserTtsFoldExpanded(false);

        document.getElementById('edit-user-tts-history-select')?.addEventListener('change', (event) => {
            const selectedVoice = String(event.target?.value || '').trim();
            if (!selectedVoice) return;
            const targetProvider = String(document.getElementById('edit-user-tts-provider-select')?.value || currentTtsProvider).trim() || currentTtsProvider;
            const targetInput = Array.from(document.querySelectorAll('.edit-user-tts-provider-input'))
                .find(input => String(input.dataset.provider || '').trim() === targetProvider)
                || document.querySelector('.edit-user-tts-provider-input');
            if (targetInput) targetInput.value = selectedVoice;
        });

        // 返回按钮
        document.getElementById('back-from-profile-edit')?.addEventListener('click', () => {
            this.render();
        });

        // ==================================================
        // 📸 头像上传
        // ==================================================
        document.getElementById('upload-user-avatar-btn')?.addEventListener('click', () => {
            document.getElementById('user-avatar-upload').click();
        });

        document.getElementById('user-avatar-upload')?.addEventListener('change', async (e) => {
            const file = e.target.files[0];
            if (!file) return;
            e.target.value = '';

            if (file.size > 5 * 1024 * 1024) {
                this.phoneShell.showNotification('提示', '图片太大，请选择小于5MB的图片', '⚠️');
                return;
            }

            try {
                const cropper = new ImageCropper({
                    title: '裁剪头像',
                    aspectRatio: 1,
                    outputWidth: 512,
                    outputHeight: 512,
                    quality: 0.92,
                    maxFileSize: 5 * 1024 * 1024
                });
                const croppedImage = await cropper.open(file);

                const preview = document.getElementById('user-avatar-preview');
                if (preview) {
                    preview.innerHTML = `<img src="${croppedImage}" style="width:100%;height:100%;object-fit:cover;">`;
                }

                this.phoneShell.showNotification('处理中', '正在上传头像...', '⏳');

                const imageManager = window.VirtualPhone?.imageManager;
                const finalUrl = await imageManager?.uploadDataUrl?.(croppedImage, 'wechat_avatar');
                if (!finalUrl) throw new Error('图片上传管理器未初始化');
                if (finalUrl) {
                    const oldAvatar = String(this.wechatData.getUserInfo()?.avatar || '').trim();
                    this.wechatData.updateUserInfo({ avatar: finalUrl });
                    if (oldAvatar && oldAvatar !== finalUrl) {
                        const cleanupTask = window.VirtualPhone?.imageManager?.deleteManagedBackgroundByPath?.(oldAvatar, { quiet: true, skipIfReferenced: true });
                        cleanupTask?.catch?.(() => { });
                    }
                    this.phoneShell.showNotification('成功', '头像已上传并保存', '✅');
                } else {
                    throw new Error('上传接口返回错误');
                }
            } catch (err) {
                if (String(err?.message || '') === '用户取消') return;
                console.warn('微信头像上传服务器失败:', err);
                this.phoneShell.showNotification('提示', '上传服务器失败，请检查酒馆后台', '⚠️');
            }
        });

        // ==================================================
        // 💾 保存所有设置
        // ==================================================
        const saveBtn = document.getElementById('save-user-profile');
        saveBtn?.addEventListener('click', async () => {
            saveBtn.style.transform = 'scale(0.96)';
            setTimeout(() => saveBtn.style.transform = 'scale(1)', 100);

            const newName = document.getElementById('user-name-input').value.trim();
            const newSignature = document.getElementById('user-signature-input').value.trim();
            const naiPromptTags = document.getElementById('user-nai-prompt-tags-input')?.value?.trim() || '';
            const ttsProvider = String(document.getElementById('edit-user-tts-provider-select')?.value || '').trim();
            const ttsVoices = {};
            let currentProviderTtsVoice = '';
            document.querySelectorAll('.edit-user-tts-provider-input').forEach((input) => {
                const provider = String(input.dataset.provider || '').trim();
                const value = String(input.value || '').trim();
                if (provider && value) ttsVoices[provider] = value;
                if (provider === currentTtsProvider) currentProviderTtsVoice = value;
            });

            if (!newName) {
                this.phoneShell.showNotification('提示', '请输入昵称', '⚠️');
                return;
            }

            this.wechatData.updateUserInfo({
                name: newName,
                signature: newSignature,
                naiPromptTags,
                ttsProvider,
                ttsVoices,
                ttsVoice: currentProviderTtsVoice
            });
            
            setTimeout(() => this.render(), 200);
        });
    }

    showSettings() {
        this._isAvatarManagerOpen = false;
        this._wechatPanelMode = 'settings';
        const promptManager = window.VirtualPhone?.promptManager;
        const prompts = promptManager?.prompts?.wechat || {};
        const shellBg = this._getMainShellBackgroundConfig();
        const settingsContentStyle = shellBg.contentBgStyle || 'background: #ededed;';
        const useWechatWorldbook = window.VirtualPhone?.worldbookManager?.getEnabled?.('wechat') ?? true;
        /* [v4.113.0 · R13-X3] 开关读数走动作条自己的 enabled()：存储键只许它一处读，这里再读一遍就是第二份口径（两处必然漂移）。 */
        const inlineActionOn = this.inlineBar ? this.inlineBar.enabled() : false;
        const userInfo = this.wechatData.getUserInfo();
        const momentsBackground = String(userInfo?.momentsBackground || '').trim();
        const chatCssState = this._ensureChatCssPresetState();
        const escapeChatCssHtml = (value) => String(value ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
        const safeCustomCss = escapeChatCssHtml(chatCssState.activeProfile?.css || '');
        const chatCssProfileOptions = chatCssState.profiles.map(profile => `
            <option value="${escapeChatCssHtml(profile.id)}" ${profile.id === chatCssState.activeId ? 'selected' : ''}>${escapeChatCssHtml(profile.name)}${profile.builtin ? '（内置）' : ''}</option>
        `).join('');
        const hasActiveChatCssProfile = !!chatCssState.activeProfile;
        const isActiveChatCssProfileBuiltin = chatCssState.activeProfile?.builtin === true;
        const canEditActiveChatCssProfile = hasActiveChatCssProfile && !isActiveChatCssProfileBuiltin;
        const momentsBackgroundPreview = momentsBackground
            ? `background-image:url('${momentsBackground}');background-size:cover;background-position:center;`
            : 'background:linear-gradient(135deg,#f3f4f6,#e9edf2);';
        const html = `
        <div class="${shellBg.appClass}" style="${shellBg.appStyle}">
            <div class="wechat-header">
                <div class="wechat-header-left">
                    <button aria-label="返回" class="wechat-back-btn" id="back-from-settings">
                        <i class="fa-solid fa-chevron-left"></i>
                    </button>
                </div>
                <div class="wechat-header-title">微信设置</div>
                <div class="wechat-header-right"></div>
            </div>
            
            <div class="wechat-content" style="${settingsContentStyle}">
                <!-- 模式提示 -->
<div style="background: #e3f2fd; border-radius: 12px; padding: 15px; margin: 15px;">
    <div style="font-size: 14px; color: #1976d2;">
        <i class="fa-solid fa-info-circle"></i> 
        互动模式状态：${(() => {
            const storage = window.VirtualPhone?.storage;
            if (!storage) return '❌ 未开启';
            const isOn = (value) => value === true || value === 'true' || value === 1;
            const interopOn = storage.get(this.wechatData.getOnlineModeStorageKey?.() || 'wechat_online_mode');
            const onlineOnlyOn = storage.get(this.wechatData.getOnlineOnlyModeStorageKey?.() || 'wechat_online_only_mode');
            return (isOn(interopOn) || isOn(onlineOnlyOn)) ? '✅ 已开启' : '❌ 未开启';
        })()}
        <div style="font-size: 12px; margin-top: 5px; color: #666;">
            如需修改，请前往手机"设置"APP（每个会话独立设置）
        </div>
    </div>
</div>

                <!-- 生成上下文设置 -->
                <div style="background: #fff; border-radius: 12px; margin: 15px; padding: 15px;">
                    <div style="font-size: 14px; font-weight: 600; color: #333; margin-bottom: 12px;">
                        生成上下文
                    </div>
                    <div style="display: flex; align-items: center; justify-content: space-between; gap: 12px;">
                        <div style="min-width: 0;">
                            <div style="font-size: 14px; color: #222;">使用酒馆世界书</div>
                            <div style="font-size: 12px; color: #888; line-height: 1.45; margin-top: 4px;">
                                开启后，微信生成会注入下方勾选的酒馆世界书；不受酒馆启用状态影响。
                            </div>
                        </div>
                        <label class="toggle-switch" style="flex: 0 0 auto;">
                            <input type="checkbox" id="wechat-use-worldbook" ${useWechatWorldbook ? 'checked' : ''}>
                            <span class="toggle-slider"></span>
                        </label>
                    </div>
                    <div class="phone-prompt-fold wechat-worldbook-fold" data-default-open="false" style="margin-top: 12px;">
                        <div class="phone-prompt-fold-header">
                            <div class="phone-prompt-fold-main">
                                <div class="phone-prompt-fold-title">世界书选择</div>
                                <div class="phone-prompt-fold-desc">展开后勾选要注入的酒馆世界书</div>
                            </div>
                            <i class="fa-solid fa-chevron-right phone-prompt-fold-arrow"></i>
                        </div>
                        <div class="phone-prompt-fold-content">
                            <div id="wechat-worldbook-list">
                                <div style="font-size: 12px; color: #888; padding: 8px 0;">正在读取当前可用世界书...</div>
                            </div>
                        </div>
                    </div>
                </div>

                <!-- 功能提示词设置 -->
                <div style="background: #fff; border-radius: 12px; margin: 15px; padding: 15px;">
                    <div style="font-size: 14px; font-weight: 600; color: #333; margin-bottom: 15px;">
                        📝 功能提示词
                    </div>

                    <!-- 线上破限词 -->
                    <div class="prompt-item" style="border-bottom: 1px solid #f0f0f0; padding-bottom: 12px; margin-bottom: 12px;">
                        <div class="prompt-header" style="display: flex; align-items: center; cursor: pointer;"
                             data-feature="override">
                            <div style="display: flex; align-items: center; flex: 1;">
                                <i class="fa-solid fa-chevron-right prompt-arrow"
                                   style="color: #999; font-size: 12px; margin-right: 8px; transition: transform 0.2s;"></i>
                                <span style="font-size: 15px;">${prompts.override?.name || '🧩 线上破限词'}</span>
                            </div>
                        </div>
                        <div class="prompt-content" style="display: none; margin-top: 10px; padding-left: 20px;">
                            <div style="font-size: 12px; color: #666; margin-bottom: 8px;">
                                ${prompts.override?.description || '微信线上聊天、语音、通话、视频请求开头注入'}
                            </div>
                            <button class="edit-prompt-btn" data-feature="override" style="
                                padding: 6px 12px;
                                background: #f0f0f0;
                                border: none;
                                border-radius: 4px;
                                font-size: 12px;
                                color: #333;
                                cursor: pointer;
                            ">编辑提示词</button>
                        </div>
                    </div>

                    <!-- 线下模式 -->
                    <div class="prompt-item" style="border-bottom: 1px solid #f0f0f0; padding-bottom: 12px; margin-bottom: 12px;">
                        <div class="prompt-header" style="display: flex; align-items: center; cursor: pointer;"
                             data-feature="offline">
                            <div style="display: flex; align-items: center; flex: 1;">
                                <i class="fa-solid fa-chevron-right prompt-arrow"
                                   style="color: #999; font-size: 12px; margin-right: 8px; transition: transform 0.2s;"></i>
                                <span style="font-size: 15px;">📴 线下模式</span>
                            </div>
                        </div>
                        <div class="prompt-content" style="display: none; margin-top: 10px; padding-left: 20px;">
                            <div style="font-size: 12px; color: #666; margin-bottom: 8px;">
                                ${prompts.offline?.description || '酒馆正文中的微信消息规则'}
                            </div>
                            <button class="edit-prompt-btn" data-feature="offline" style="
                                padding: 6px 12px;
                                background: #f0f0f0;
                                border: none;
                                border-radius: 4px;
                                font-size: 12px;
                                color: #333;
                                cursor: pointer;
                            ">编辑提示词</button>
                        </div>
                    </div>

                    <!-- 线上模式（展开式父级） -->
                    <div class="prompt-item" style="border-bottom: 1px solid #f0f0f0; padding-bottom: 12px; margin-bottom: 12px;">
                        <div class="prompt-header" style="display: flex; align-items: center; justify-content: space-between; cursor: pointer;"
                             data-feature="online-group">
                            <div style="display: flex; align-items: center; flex: 1;">
                                <i class="fa-solid fa-chevron-right prompt-arrow"
                                   style="color: #999; font-size: 12px; margin-right: 8px; transition: transform 0.2s;"></i>
                                <span style="font-size: 15px;">📱 线上模式</span>
                            </div>
                        </div>
                        <!-- 🔥 展开后显示三个子项 -->
                        <div class="prompt-content" style="display: none; margin-top: 10px; padding-left: 20px;">
                            <div style="font-size: 12px; color: #666; margin-bottom: 12px;">
                                手机内在线聊天和通话规则
                            </div>

                            <!-- 子项1：微信聊天 -->
                            <div style="background: #f9f9f9; border-radius: 8px; padding: 12px; margin-bottom: 10px;">
                                <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px;">
                                    <span style="font-size: 14px;">💬 微信聊天</span>
                                </div>
                                <div style="font-size: 11px; color: #999; margin-bottom: 8px;">
                                    ${prompts.online?.description || '手机内微信聊天规则'}
                                </div>
                                <button class="edit-prompt-btn" data-feature="online" style="
                                    padding: 5px 10px;
                                    background: #fff;
                                    border: 1px solid #e0e0e0;
                                    border-radius: 4px;
                                    font-size: 11px;
                                    color: #333;
                                    cursor: pointer;
                                ">编辑提示词</button>
                            </div>

                            <!-- 子项2：语音通话 -->
                            <div style="background: #f9f9f9; border-radius: 8px; padding: 12px; margin-bottom: 10px;">
                                <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px;">
                                    <span style="font-size: 14px;">📞 语音通话</span>
                                </div>
                                <div style="font-size: 11px; color: #999; margin-bottom: 8px;">
                                    ${prompts.voiceCall?.description || '微信语音通话规则'}
                                </div>
                                <button class="edit-prompt-btn" data-feature="voiceCall" style="
                                    padding: 5px 10px;
                                    background: #fff;
                                    border: 1px solid #e0e0e0;
                                    border-radius: 4px;
                                    font-size: 11px;
                                    color: #333;
                                    cursor: pointer;
                                ">编辑提示词</button>
                            </div>

                            <!-- 子项3：视频通话 -->
                            <div style="background: #f9f9f9; border-radius: 8px; padding: 12px;">
                                <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px;">
                                    <span style="font-size: 14px;">📹 视频通话</span>
                                </div>
                                <div style="font-size: 11px; color: #999; margin-bottom: 8px;">
                                    ${prompts.videoCall?.description || '微信视频通话规则'}
                                </div>
                                <button class="edit-prompt-btn" data-feature="videoCall" style="
                                    padding: 5px 10px;
                                    background: #fff;
                                    border: 1px solid #e0e0e0;
                                    border-radius: 4px;
                                    font-size: 11px;
                                    color: #333;
                                    cursor: pointer;
                                ">编辑提示词</button>
                            </div>

                            <!-- 子项4：群聊 -->
                            <div style="background: #f9f9f9; border-radius: 8px; padding: 12px; margin-top: 10px;">
                                <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px;">
                                    <span style="font-size: 14px;">👥 群聊</span>
                                </div>
                                <div style="font-size: 11px; color: #999; margin-bottom: 8px;">
                                    ${prompts.groupChat?.description || '微信群聊规则'}
                                </div>
                                <button class="edit-prompt-btn" data-feature="groupChat" style="
                                    padding: 5px 10px;
                                    background: #fff;
                                    border: 1px solid #e0e0e0;
                                    border-radius: 4px;
                                    font-size: 11px;
                                    color: #333;
                                    cursor: pointer;
                                ">编辑提示词</button>
                            </div>

                            <!-- 子项5：群语音通话 -->
                            <div style="background: #f9f9f9; border-radius: 8px; padding: 12px; margin-top: 10px;">
                                <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px;">
                                    <span style="font-size: 14px;">👥📞 群语音通话</span>
                                </div>
                                <div style="font-size: 11px; color: #999; margin-bottom: 8px;">
                                    ${prompts.groupVoiceCall?.description || '微信群语音通话规则'}
                                </div>
                                <button class="edit-prompt-btn" data-feature="groupVoiceCall" style="
                                    padding: 5px 10px;
                                    background: #fff;
                                    border: 1px solid #e0e0e0;
                                    border-radius: 4px;
                                    font-size: 11px;
                                    color: #333;
                                    cursor: pointer;
                                ">编辑提示词</button>
                            </div>

                            <!-- 子项6：群视频通话 -->
                            <div style="background: #f9f9f9; border-radius: 8px; padding: 12px; margin-top: 10px;">
                                <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px;">
                                    <span style="font-size: 14px;">👥📹 群视频通话</span>
                                </div>
                                <div style="font-size: 11px; color: #999; margin-bottom: 8px;">
                                    ${prompts.groupVideoCall?.description || '微信群视频通话规则'}
                                </div>
                                <button class="edit-prompt-btn" data-feature="groupVideoCall" style="
                                    padding: 5px 10px;
                                    background: #fff;
                                    border: 1px solid #e0e0e0;
                                    border-radius: 4px;
                                    font-size: 11px;
                                    color: #333;
                                    cursor: pointer;
                                ">编辑提示词</button>
                            </div>
                        </div>
                    </div>

                    <!-- 朋友圈 -->
                    <div class="prompt-item" style="border-bottom: 1px solid #f0f0f0; padding-bottom: 12px; margin-bottom: 12px;">
                        <div class="prompt-header" style="display: flex; align-items: center; cursor: pointer;" 
                             data-feature="moments">
                            <div style="display: flex; align-items: center; flex: 1;">
                                <i class="fa-solid fa-chevron-right prompt-arrow" 
                                   style="color: #999; font-size: 12px; margin-right: 8px; transition: transform 0.2s;"></i>
                                <span style="font-size: 15px;">${prompts.moments?.name || '📸 朋友圈'}</span>
                            </div>
                        </div>
                        <div class="prompt-content" style="display: none; margin-top: 10px; padding-left: 20px;">
                            <div style="font-size: 12px; color: #666; margin-bottom: 8px;">
                                ${prompts.moments?.description || '朋友圈动态生成规则'}
                            </div>
                            <button class="edit-prompt-btn" data-feature="moments" style="
                                padding: 6px 12px;
                                background: #f0f0f0;
                                border: none;
                                border-radius: 4px;
                                font-size: 12px;
                                color: #333;
                                cursor: pointer;
                            ">编辑提示词</button>

                            <div style="margin-top: 10px;">
                                <div style="font-size: 12px; color: #666; margin-bottom: 8px;">
                                    ${prompts.momentsInteraction?.description || '发圈后好友点赞/评论互动规则'}
                                </div>
                                <button class="edit-prompt-btn" data-feature="momentsInteraction" style="
                                    padding: 6px 12px;
                                    background: #f0f0f0;
                                    border: none;
                                    border-radius: 4px;
                                    font-size: 12px;
                                    color: #333;
                                    cursor: pointer;
                                ">编辑互动提示词</button>
                            </div>
                        </div>
                    </div>

                    <!-- 智能加载联系人 -->
                    <div class="prompt-item">
                        <div class="prompt-header" style="display: flex; align-items: center; cursor: pointer;" 
                             data-feature="loadContacts">
                            <div style="display: flex; align-items: center; flex: 1;">
                                <i class="fa-solid fa-chevron-right prompt-arrow" 
                                   style="color: #999; font-size: 12px; margin-right: 8px; transition: transform 0.2s;"></i>
                                <span style="font-size: 15px;">${prompts.loadContacts?.name || '🤖 智能加载联系人'}</span>
                            </div>
                        </div>
                        <div class="prompt-content" style="display: none; margin-top: 10px; padding-left: 20px;">
                            <div style="font-size: 12px; color: #666; margin-bottom: 8px;">
                                ${prompts.loadContacts?.description || '从角色卡生成联系人'}
                            </div>
                            <button class="edit-prompt-btn" data-feature="loadContacts" style="
                                padding: 6px 12px;
                                background: #f0f0f0;
                                border: none;
                                border-radius: 4px;
                                font-size: 12px;
                                color: #333;
                                cursor: pointer;
                            ">编辑提示词</button>
                        </div>
                    </div>
                </div>

                <!-- 表情包 API 设置 -->
                <div style="background: #fff; border-radius: 12px; margin: 15px; padding: 12px;">
                    <div style="font-size: 13px; font-weight: 600; color: #333; margin-bottom: 8px;">
                        🖼️ 表情包 API 密钥
                    </div>
                    <div style="display: flex; gap: 6px;">
                        <div class="phone-secret-field" style="flex: 1; min-width: 0; border: 1px solid #e5e5e5; border-radius: 6px; background: #fff;">
                            <input type="text" class="phone-secret-input phone-secret-masked" id="alapi-token-input" placeholder="输入 ALAPI Token"
                                   value="${window.VirtualPhone?.storage?.get('global_alapi_token') || ''}" style="
                                width: 100%;
                                min-width: 0;
                                padding: 8px 34px 8px 8px;
                                border: none;
                                font-size: 12px;
                                outline: none;
                                box-sizing: border-box;
                                background: transparent;
                            ">
                            <button type="button" class="phone-password-toggle" id="toggle-alapi-token-visibility" aria-label="显示表情包 API 密钥" title="显示表情包 API 密钥">
                                <i class="fa-regular fa-eye"></i>
                            </button>
                        </div>
                        <button id="save-alapi-token-btn" style="
                            padding: 8px 12px;
                            background: #07c160;
                            color: #fff;
                            border: none;
                            border-radius: 6px;
                            font-size: 12px;
                            cursor: pointer;
                            flex-shrink: 0;
                        ">保存</button>
                    </div>
                </div>

                <!-- 头像管理 -->
                <div style="background: #fff; border-radius: 12px; margin: 15px; padding: 15px;">
                    <div style="font-size: 14px; font-weight: 600; color: #333; margin-bottom: 10px;">
                        👤 头像管理器
                    </div>
                    <div style="font-size: 12px; color: #888; line-height: 1.45; margin-bottom: 10px;">
                        为通讯录联系人标记男女。无自定义头像时，将从 <code>apps/wechat/avatars/</code> 里按性别随机分配默认头像。
                    </div>
                    <button id="wechat-avatar-manager-btn" style="
                        width: 100%;
                        padding: 10px 12px;
                        border: 1px solid #e7e7e7;
                        border-radius: 8px;
                        background: #fafafa;
                        color: #333;
                        font-size: 13px;
                        cursor: pointer;
                    ">打开头像管理器</button>
                </div>

                <!-- [v4.113.0 · R13-X3] 消息下方的「就地办」动作条（整条由这个开关一键控制） -->
                <div style="background: #fff; border-radius: 12px; margin: 15px; padding: 15px;">
                    <div style="display: flex; align-items: center; justify-content: space-between; gap: 12px;">
                        <div style="min-width: 0;">
                            <div style="font-size: 14px; color: #222;">消息里就地办</div>
                            <div style="font-size: 12px; color: #888; line-height: 1.45; margin-top: 4px;">
                                对方说「周六有空吗」这种句子，消息下方会多一条动作条（加日程 / 记到备忘 / 回一句）。
                                只有真认出来的才出条，认不出来就不出。关掉后界面与没有这个功能时一模一样。
                            </div>
                        </div>
                        <label class="toggle-switch" style="flex: 0 0 auto;">
                            <input type="checkbox" id="wechat-inline-action-enabled" ${inlineActionOn ? 'checked' : ''}>
                            <span class="toggle-slider"></span>
                        </label>
                    </div>
                </div>

                <!-- 外观背景设置 -->
                <div style="background: #fff; border-radius: 12px; margin: 15px; padding: 15px;">
                    <div style="font-size: 14px; font-weight: 600; color: #333; margin-bottom: 12px;">
                        外观背景
                    </div>
                    <input type="file" id="wechat-settings-moments-bg-upload" accept="image/png, image/jpeg, image/gif, image/webp, image/*" style="display: none;">
                    <div style="display: flex; align-items: center; gap: 12px;">
                        <div style="width: 54px; height: 78px; border-radius: 10px; overflow: hidden; flex: 0 0 auto; border: 1px solid #e7e7e7; ${momentsBackgroundPreview}">
                        </div>
                        <div style="min-width: 0; flex: 1;">
                            <div style="font-size: 14px; color: #222;">朋友圈背景</div>
                            <div style="font-size: 12px; color: #888; line-height: 1.45; margin-top: 4px;">
                                设置朋友圈列表页背景图，适合放角色、场景或主题图。
                            </div>
                        </div>
                    </div>
                    <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-top: 12px;">
                        <button id="wechat-settings-change-moments-bg" style="
                            padding: 9px 10px;
                            border: 1px solid #e7e7e7;
                            border-radius: 8px;
                            background: #fafafa;
                            color: #222;
                            font-size: 13px;
                            cursor: pointer;
                        ">更换背景</button>
                        <button id="wechat-settings-clear-moments-bg" ${momentsBackground ? '' : 'disabled'} style="
                            padding: 9px 10px;
                            border: 1px solid ${momentsBackground ? '#ffd0d0' : '#ececec'};
                            border-radius: 8px;
                            background: ${momentsBackground ? '#fff7f7' : '#f7f7f7'};
                            color: ${momentsBackground ? '#d93025' : '#aaa'};
                            font-size: 13px;
                            cursor: ${momentsBackground ? 'pointer' : 'default'};
                        ">清除背景</button>
                    </div>
                </div>

                <!-- 会话样式 -->
                <div style="background: #fff; border-radius: 12px; margin: 15px; padding: 15px;">
                    <div style="font-size: 14px; font-weight: 600; color: #333; margin-bottom: 10px;">
                        💬 会话样式
                    </div>
                    <div style="font-size: 12px; color: #888; line-height: 1.45; margin-bottom: 10px;">
                        自定义微信聊天气泡、头像框等会话显示样式。
                    </div>
                    <div style="position: relative; margin-bottom: 10px;">
                        <select id="chat-css-profile-select" style="
                            width: 100%; padding: 9px 30px 9px 10px; border: 1px solid #e7e7e7; border-radius: 8px;
                            background: #fafafa; font-size: 13px; color: #000;
                            -webkit-appearance: none; outline: none; cursor: pointer;
                        ">
                            <option value="" ${hasActiveChatCssProfile ? '' : 'selected'} disabled>-- 请选择会话样式预设 --</option>
                            ${chatCssProfileOptions}
                        </select>
                        <i class="fa-solid fa-chevron-down" style="position: absolute; right: 12px; top: 50%; transform: translateY(-50%); color: #8e8e93; font-size: 12px; pointer-events: none;"></i>
                    </div>
                    <div style="display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; margin-bottom: 10px;">
                        <button id="new-css-profile-btn" style="
                            min-width: 0; padding: 8px 6px; background: #fff; color: #333;
                            border: 1px solid #e7e7e7; border-radius: 8px; font-size: 12px; cursor: pointer;
                        ">新增预设</button>
                        <button id="import-css-profile-btn" style="
                            min-width: 0; padding: 8px 6px; background: #fff; color: #333;
                            border: 1px solid #e7e7e7; border-radius: 8px; font-size: 12px; cursor: pointer;
                        "><i class="fa-solid fa-file-import" style="margin-right: 4px;"></i>导入 TXT</button>
                        <button id="save-css-profile-btn" ${canEditActiveChatCssProfile ? '' : 'disabled'} style="
                            min-width: 0; padding: 8px 6px; background: #07c160; color: #fff;
                            border: none; border-radius: 8px; font-size: 12px; cursor: ${canEditActiveChatCssProfile ? 'pointer' : 'default'};
                            opacity: ${canEditActiveChatCssProfile ? '1' : '0.45'};
                        ">保存当前</button>
                        <button id="delete-css-profile-btn" ${canEditActiveChatCssProfile ? '' : 'disabled'} style="
                            min-width: 0; padding: 8px 6px; background: #fff; color: #ff3b30;
                            border: 1px solid #f1c6c2; border-radius: 8px; font-size: 12px; cursor: ${canEditActiveChatCssProfile ? 'pointer' : 'default'};
                            opacity: ${canEditActiveChatCssProfile ? '1' : '0.45'};
                        ">删除预设</button>
                    </div>
                    <input id="import-css-profile-file" type="file" accept=".txt,text/plain,text/css" style="display: none;">
                    <div style="font-size: 11px; color: #999; margin-bottom: 6px; line-height: 1.45;">
                        可覆盖类名：.message-avatar、.message-text 等
                    </div>
                    <textarea id="wechat-chat-custom-css" ${hasActiveChatCssProfile ? '' : 'disabled'} ${isActiveChatCssProfileBuiltin ? 'readonly' : ''} placeholder="${hasActiveChatCssProfile ? '.message-right .message-text { border-radius: 14px; background: #c9f7b9; }' : '请先新增或选择一个会话样式预设'}" style="
                        width: 100%; min-height: 120px; padding: 10px; border: 1px solid #e7e7e7; border-radius: 8px;
                        background: ${canEditActiveChatCssProfile ? '#fbfbfb' : '#f3f3f3'}; font-size: 12px; color: #333; line-height: 1.45;
                        font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
                        resize: vertical; outline: none; box-sizing: border-box; touch-action: pan-y; overscroll-behavior: contain;
                    ">${safeCustomCss}</textarea>
                </div>

                <!-- 数据管理 -->
                <div style="background: #fff3cd; border-radius: 12px; padding: 15px; margin: 15px; border: 1px solid #ffc107;">
                    <div style="font-size: 14px; font-weight: 600; color: #856404; margin-bottom: 12px;">
                        <i class="fa-solid fa-triangle-exclamation"></i> 数据管理
                    </div>
                    <button id="clear-wechat-data" style="
                        width: 100%;
                        padding: 12px;
                        background: #fff;
                        border: 1px solid #ffc107;
                        border-radius: 8px;
                        color: #856404;
                        font-size: 14px;
                        font-weight: 500;
                        cursor: pointer;
                        margin-bottom: 8px;
                    ">管理微信数据</button>
                </div>
            </div>
        </div>
    `;

        this.phoneShell.setContent(html);
        this.renderWechatWorldbookList();

        // 返回按钮
        const backBtn = document.getElementById('back-from-settings');
        if (backBtn) backBtn.onclick = () => {
            this._wechatPanelMode = 'main';
            this.render();
        };

        document.getElementById('wechat-settings-change-moments-bg')?.addEventListener('click', () => {
            document.getElementById('wechat-settings-moments-bg-upload')?.click();
        });

        document.getElementById('wechat-settings-clear-moments-bg')?.addEventListener('click', async () => {
            const currentUserInfo = this.wechatData.getUserInfo();
            const oldBackground = String(currentUserInfo?.momentsBackground || '').trim();
            if (!oldBackground) return;
            currentUserInfo.momentsBackground = null;
            this.wechatData.saveData();
            const cleanupTask = window.VirtualPhone?.imageManager?.deleteManagedBackgroundByPath?.(oldBackground, { quiet: true });
            cleanupTask?.catch?.(() => { });
            this.phoneShell.showNotification('成功', '朋友圈背景已清除', '✅');
            this.showSettings();
        });

        document.getElementById('wechat-settings-moments-bg-upload')?.addEventListener('change', async (e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            e.target.value = '';

            try {
                const cropper = new ImageCropper({
                    title: '裁剪朋友圈背景',
                    outputWidth: 1080,
                    outputHeight: 1920,
                    quality: 0.9,
                    maxFileSize: 5 * 1024 * 1024
                });

                const croppedImage = await cropper.open(file);
                const finalUrl = await window.VirtualPhone?.imageManager?.uploadDataUrl?.(croppedImage, 'moments_bg');
                if (!finalUrl) throw new Error('图片上传管理器未初始化');
                const currentUserInfo = this.wechatData.getUserInfo();
                const oldBackground = String(currentUserInfo?.momentsBackground || '').trim();
                currentUserInfo.momentsBackground = finalUrl;
                this.wechatData.saveData();
                if (oldBackground && oldBackground !== finalUrl) {
                    const cleanupTask = window.VirtualPhone?.imageManager?.deleteManagedBackgroundByPath?.(oldBackground, { quiet: true, skipIfReferenced: true });
                    cleanupTask?.catch?.(() => { });
                }
                this.phoneShell.showNotification('成功', '朋友圈背景已更新', '✅');
                this.showSettings();
            } catch (error) {
                if (error?.message !== '用户取消') {
                    this.phoneShell.showNotification('提示', error?.message || String(error || '背景上传失败'), '⚠️');
                }
            }
        });

        // 折叠展开功能
        document.querySelectorAll('.phone-prompt-fold').forEach(fold => {
            if (fold.dataset.foldInited !== '1') {
                fold.dataset.foldInited = '1';
                fold.classList.toggle('is-open', String(fold.dataset.defaultOpen || '').toLowerCase() === 'true');
            }
        });
        document.querySelectorAll('.phone-prompt-fold-header').forEach(header => {
            if (header.dataset.foldBound === '1') return;
            header.dataset.foldBound = '1';
            header.addEventListener('click', () => {
                const fold = header.closest('.phone-prompt-fold');
                if (!fold) return;
                fold.classList.toggle('is-open');
            });
        });

        document.querySelectorAll('.prompt-header').forEach(header => {
            header.onclick = (e) => {
                const content = header.nextElementSibling;
                const arrow = header.querySelector('.prompt-arrow');

                if (content.style.display === 'none') {
                    content.style.display = 'block';
                    arrow.style.transform = 'rotate(90deg)';
                } else {
                    content.style.display = 'none';
                    arrow.style.transform = 'rotate(0deg)';
                }
            };
        });

        // 功能开关切换
        document.querySelectorAll('.feature-toggle').forEach(toggle => {
            toggle.onchange = (e) => {
                const feature = e.target.dataset.feature;
                promptManager?.toggleFeature('wechat', feature);

                this.phoneShell.showNotification(
                    e.target.checked ? '已启用' : '已禁用',
                    `${feature} 功能${e.target.checked ? '已启用' : '已禁用'}`,
                    e.target.checked ? '✅' : '❌'
                );
            };
        });

        // 编辑提示词按钮
        document.querySelectorAll('.edit-prompt-btn').forEach(btn => {
            btn.onclick = (e) => {
                e.stopPropagation(); // 阻止事件冒泡
                const feature = btn.dataset.feature;
                this.showPromptEditor('wechat', feature);
            };
        });

        // 清空数据按钮
        const clearDataBtn = document.getElementById('clear-wechat-data');
        if (clearDataBtn) clearDataBtn.onclick = () => {
            this.showDataManagePopup();
        };
        const avatarManagerBtn = document.getElementById('wechat-avatar-manager-btn');
        if (avatarManagerBtn) avatarManagerBtn.onclick = () => {
            this.showAvatarManager();
        };

        const profileSelect = document.getElementById('chat-css-profile-select');
        const newProfileBtn = document.getElementById('new-css-profile-btn');
        const importProfileBtn = document.getElementById('import-css-profile-btn');
        const importProfileFile = document.getElementById('import-css-profile-file');
        const saveProfileBtn = document.getElementById('save-css-profile-btn');
        const deleteProfileBtn = document.getElementById('delete-css-profile-btn');
        const cssTextarea = document.getElementById('wechat-chat-custom-css');
        let cssProfiles = this._getAllChatCssProfiles();

        const setCssProfileControlsState = (profile) => {
            const hasProfile = !!profile;
            const isBuiltin = profile?.builtin === true;
            const canEdit = hasProfile && !isBuiltin;
            if (cssTextarea) {
                cssTextarea.disabled = !hasProfile;
                cssTextarea.readOnly = isBuiltin;
                cssTextarea.placeholder = hasProfile
                    ? '.message-right .message-text { border-radius: 14px; background: #c9f7b9; }'
                    : '请先新增或选择一个会话样式预设';
                cssTextarea.style.background = canEdit ? 'var(--rp34-js-fill, #fbfbfb)' : 'var(--rp34-js-fill, #f3f3f3)';
            }
            [saveProfileBtn, deleteProfileBtn].forEach((button) => {
                if (!button) return;
                button.disabled = !canEdit;
                button.style.opacity = canEdit ? '1' : '0.45';
                button.style.cursor = canEdit ? 'pointer' : 'default';
            });
        };

        const applyChatCssValue = async (css) => {
            const safeCss = String(css || '');
            await this.storage?.set(CHAT_CSS_VALUE_KEY, safeCss);
            this._applyCustomChatStyle(safeCss);
        };

        const renderCssSelect = (selectedId = this._getActiveChatCssProfileId()) => {
            if (!profileSelect) return;
            cssProfiles = this._getAllChatCssProfiles();
            profileSelect.replaceChildren();

            const placeholder = document.createElement('option');
            placeholder.value = '';
            placeholder.textContent = '-- 请选择会话样式预设 --';
            placeholder.disabled = true;
            profileSelect.appendChild(placeholder);

            cssProfiles.forEach((profile) => {
                const option = document.createElement('option');
                option.value = profile.id;
                option.textContent = profile.builtin ? `${profile.name}（内置）` : profile.name;
                profileSelect.appendChild(option);
            });

            const activeProfile = cssProfiles.find(profile => profile.id === selectedId) || null;
            profileSelect.value = activeProfile?.id || '';
            if (!activeProfile) placeholder.selected = true;
            setCssProfileControlsState(activeProfile);
        };

        renderCssSelect();

        profileSelect?.addEventListener('change', async () => {
            const profile = cssProfiles.find(item => item.id === profileSelect.value) || null;
            if (!profile) return;
            await this._setActiveChatCssProfileId(profile.id);
            if (cssTextarea) cssTextarea.value = profile.css;
            setCssProfileControlsState(profile);
            await applyChatCssValue(profile.css);
            this.phoneShell.showNotification('已切换', `会话样式「${profile.name}」已应用`, '✅');
        });

        newProfileBtn?.addEventListener('click', async () => {
            const name = String(phonePrompt('请输入会话样式预设名称', '') || '').trim();
            if (!name) return;
            const profiles = this._loadChatCssProfiles();
            if (this._getAllChatCssProfiles().some(profile => profile.name === name)) {
                this.phoneShell.showNotification('新增失败', `预设「${name}」已存在`, '⚠️');
                return;
            }

            const now = Date.now();
            const profile = {
                id: this._createChatCssProfileId(new Set(profiles.map(item => item.id))),
                name,
                css: '',
                createdAt: now,
                updatedAt: now
            };
            profiles.push(profile);
            await this._saveChatCssProfiles(profiles);
            await this._setActiveChatCssProfileId(profile.id);
            await applyChatCssValue('');
            renderCssSelect(profile.id);
            if (cssTextarea) {
                cssTextarea.value = '';
                cssTextarea.focus();
            }
            this.phoneShell.showNotification('已新增预设', profile.name, '✅');
        });

        importProfileBtn?.addEventListener('click', () => {
            if (!importProfileFile) return;
            importProfileFile.value = '';
            importProfileFile.click();
        });

        importProfileFile?.addEventListener('change', async () => {
            const file = importProfileFile.files?.[0] || null;
            importProfileFile.value = '';
            if (!file) return;

            const fileName = String(file.name || '').trim();
            if (!/\.txt$/i.test(fileName)) {
                this.phoneShell.showNotification('导入失败', '请选择 TXT 文件', '⚠️');
                return;
            }
            if (Number(file.size || 0) > 1024 * 1024) {
                this.phoneShell.showNotification('导入失败', 'TXT 文件不能超过 1MB', '⚠️');
                return;
            }

            try {
                const css = String(await file.text()).replace(/^\uFEFF/, '');
                if (!css.trim()) {
                    this.phoneShell.showNotification('导入失败', 'TXT 文件内容为空', '⚠️');
                    return;
                }

                const name = fileName.replace(/\.txt$/i, '').trim() || '导入会话样式';
                if (getBuiltinWechatChatStyleProfiles().some(profile => profile.name === name)) {
                    this.phoneShell.showNotification('导入失败', `「${name}」是内置样式，请修改 TXT 文件名后再导入`, '⚠️');
                    return;
                }
                const profiles = this._loadChatCssProfiles();
                let profile = profiles.find(item => item.name === name) || null;
                const now = Date.now();

                if (profile) {
                    if (!phoneConfirm(`会话样式预设「${name}」已存在，是否用该 TXT 覆盖？`)) return;
                    profile.css = css;
                    profile.updatedAt = now;
                } else {
                    profile = {
                        id: this._createChatCssProfileId(new Set(profiles.map(item => item.id))),
                        name,
                        css,
                        createdAt: now,
                        updatedAt: now
                    };
                    profiles.push(profile);
                }

                await this._saveChatCssProfiles(profiles);
                await this._setActiveChatCssProfileId(profile.id);
                await applyChatCssValue(profile.css);
                renderCssSelect(profile.id);
                if (cssTextarea) cssTextarea.value = profile.css;
                this.phoneShell.showNotification('导入成功', `预设「${profile.name}」已设为当前样式`, '✅');
            } catch (error) {
                console.warn('[Wechat] 导入会话样式 TXT 失败:', error);
                this.phoneShell.showNotification('导入失败', error?.message || '无法读取 TXT 文件', '❌');
            }
        });

        saveProfileBtn?.addEventListener('click', async () => {
            const activeId = String(profileSelect?.value || '').trim();
            const selectedProfile = this._getAllChatCssProfiles().find(item => item.id === activeId) || null;
            if (selectedProfile?.builtin) {
                this.phoneShell.showNotification('保存失败', '内置样式不能覆盖，请新增自定义预设', '⚠️');
                return;
            }
            const profiles = this._loadChatCssProfiles();
            const profile = profiles.find(item => item.id === activeId) || null;
            if (!profile) {
                this.phoneShell.showNotification('保存失败', '请先新增或选择一个会话样式预设', '⚠️');
                return;
            }
            profile.css = String(cssTextarea?.value || '');
            profile.updatedAt = Date.now();
            await this._saveChatCssProfiles(profiles);
            await this._setActiveChatCssProfileId(profile.id);
            await applyChatCssValue(profile.css);
            this.phoneShell.showNotification('已保存', `预设「${profile.name}」已更新并应用`, '✅');
        });

        deleteProfileBtn?.addEventListener('click', async () => {
            const activeId = String(profileSelect?.value || '').trim();
            const selectedProfile = this._getAllChatCssProfiles().find(item => item.id === activeId) || null;
            if (selectedProfile?.builtin) {
                this.phoneShell.showNotification('删除失败', '内置样式不能删除', '⚠️');
                return;
            }
            const profiles = this._loadChatCssProfiles();
            const profileIndex = profiles.findIndex(item => item.id === activeId);
            const profile = profileIndex >= 0 ? profiles[profileIndex] : null;
            if (!profile) {
                renderCssSelect();
                this.phoneShell.showNotification('删除失败', '请先选择一个会话样式预设', '⚠️');
                return;
            }
            if (!phoneConfirm(`删除会话样式预设「${profile.name}」？`)) return;

            profiles.splice(profileIndex, 1);
            await this._saveChatCssProfiles(profiles);
            const fallbackProfile = getBuiltinWechatChatStyleProfiles()
                .find(item => item.id === WECHAT_NATIVE_CHAT_STYLE_ID) || null;
            await this._setActiveChatCssProfileId(fallbackProfile?.id || '');
            await applyChatCssValue(fallbackProfile?.css || '');
            if (cssTextarea) cssTextarea.value = fallbackProfile?.css || '';
            renderCssSelect(fallbackProfile?.id || '');
            this.phoneShell.showNotification('已删除预设', profile.name, '✅');
        });

        /* [v4.113.0 · R13-X3] 开关写口只有一个：`inlineBar.setEnabled`。
         *   本段不碰存储键、不碰 DOM：写键与重画都在动作条那一侧，否则开关与效果会各自半对。 */
        document.getElementById('wechat-inline-action-enabled')?.addEventListener('change', (e) => {
            const on = !!(e && e.target && e.target.checked);
            const done = this.inlineBar ? this.inlineBar.setEnabled(on) : false;
            if (!done) this.phoneShell.showNotification('没改成', '开关没写进去（存储不在）', '⚠️');
            this.phoneShell.showNotification(on ? '已开启' : '已关掉',
                on ? '消息下方会出现动作条' : '动作条已摘掉，界面与没有它时一模一样', on ? '✅' : 'ℹ️');
        });

        document.getElementById('wechat-use-worldbook')?.addEventListener('change', async (e) => {
            const enabled = !!e.target.checked;
            await window.VirtualPhone?.worldbookManager?.setEnabled?.('wechat', enabled);
            if (enabled) this.renderWechatWorldbookList();
            this.phoneShell.showNotification(
                enabled ? '已开启' : '已关闭',
                `微信生成${enabled ? '会' : '不会'}注入勾选的世界书`,
                enabled ? '✅' : 'ℹ️'
            );
        });

        const toggleAlapiTokenBtn = document.getElementById('toggle-alapi-token-visibility');
        if (toggleAlapiTokenBtn) toggleAlapiTokenBtn.onclick = () => {
            const input = document.getElementById('alapi-token-input');
            if (!input) return;
            const isMasked = input.classList.toggle('phone-secret-masked');
            const nextAction = isMasked ? '显示' : '隐藏';
            toggleAlapiTokenBtn.setAttribute('aria-label', `${nextAction}表情包 API 密钥`);
            toggleAlapiTokenBtn.setAttribute('title', `${nextAction}表情包 API 密钥`);
            const icon = toggleAlapiTokenBtn.querySelector('i');
            if (icon) {
                icon.className = isMasked ? 'fa-regular fa-eye' : 'fa-regular fa-eye-slash';
            }
        };

        // 保存 ALAPI Token
        const saveAlapiBtn = document.getElementById('save-alapi-token-btn');
        if (saveAlapiBtn) saveAlapiBtn.onclick = async () => {
            const token = document.getElementById('alapi-token-input').value.trim();
            await window.VirtualPhone?.storage?.set('global_alapi_token', token);
            this.phoneShell.showNotification('保存成功', '表情包密钥已更新', '✅');
        };
    }

    async renderWechatWorldbookList() {
        const container = document.getElementById('wechat-worldbook-list');
        const manager = window.VirtualPhone?.worldbookManager;
        if (!container || !manager) return;
        await manager.renderWorldbookSelector(container, 'wechat');
    }

    showAvatarManager() {
        this._isAvatarManagerOpen = true;
        this._wechatPanelMode = 'avatar-manager';
        this._ensureWechatAvatarPoolLoaded();
        const shellBg = this._getMainShellBackgroundConfig();
        const avatarManagerContentStyle = `${shellBg.contentBgStyle || 'background:#ededed;'} padding:12px; box-sizing:border-box;`;
        const contacts = [...(this.wechatData?.getContacts?.() || [])]
            .sort((a, b) => String(a?.name || '').localeCompare(String(b?.name || ''), 'zh-Hans-CN'));

        const maleCount = Array.isArray(this._avatarPool?.male) ? this._avatarPool.male.length : 0;
        const femaleCount = Array.isArray(this._avatarPool?.female) ? this._avatarPool.female.length : 0;
        const maleElderCount = Array.isArray(this._avatarPool?.male_elder) ? this._avatarPool.male_elder.length : 0;
        const femaleElderCount = Array.isArray(this._avatarPool?.female_elder) ? this._avatarPool.female_elder.length : 0;
        const emptyPoolHint = (maleCount + femaleCount + maleElderCount + femaleElderCount) === 0
            ? '<div style="font-size:11px;color:#d46b08;margin-top:6px;">未检测到头像素材，请将 male001/female001 系列图片放入目录后点击刷新。</div>'
            : '';
        const escapeHtml = (text) => String(text || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');

        const rowsHtml = contacts.length > 0
            ? contacts.map((contact) => {
                const contactId = String(contact?.id || '').trim();
                const contactName = String(contact?.name || '').trim() || '未命名';
                const safeContactName = escapeHtml(contactName);
                const gender = this.wechatData?.getContactGender?.(contactId) || 'unknown';
                const avatarGroup = this.wechatData?.getContactAvatarGroup?.(contactId) || '';
                const avatarGroupOptions = [
                    { value: 'unknown', label: '未标记' },
                    { value: 'male', label: '男' },
                    { value: 'female', label: '女' },
                    { value: 'male_elder', label: '年长男' },
                    { value: 'female_elder', label: '年长女' }
                ];
                const selectedAvatarGroup = avatarGroup || gender || 'unknown';
                return `
                    <div class="wechat-avatar-row" style="display:grid; grid-template-columns:minmax(0,1fr); row-gap:7px; padding:10px 0; border-bottom:0.5px solid #f1f1f1;">
                        <div style="min-width:0; font-size:14px; color:#111; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; line-height:1.2;">${safeContactName}</div>
                        <div style="display:flex; align-items:center; gap:6px; min-width:0;">
                            <span style="font-size:11px; color:#888; flex:0 0 auto;">头像类型</span>
                            <select class="wechat-contact-avatar-group-select" data-contact-id="${contactId}" style="flex:1; min-width:0; height:28px; border:1px solid #e1e1e1; border-radius:8px; background:#fafafa; color:#333; font-size:11px; padding:0 7px;">
                                ${avatarGroupOptions.map(option => `<option value="${option.value}" ${selectedAvatarGroup === option.value ? 'selected' : ''}>${option.label}</option>`).join('')}
                            </select>
                        </div>
                    </div>
                `;
            }).join('')
            : '<div style="font-size:13px; color:#888; text-align:center; padding:24px 12px;">通讯录为空，先添加联系人。</div>';

        const html = `
            <div class="${shellBg.appClass}" style="${shellBg.appStyle}">
                <div class="wechat-header">
                    <div class="wechat-header-left">
                        <button aria-label="返回" class="wechat-back-btn" id="back-from-avatar-manager">
                            <i class="fa-solid fa-chevron-left"></i>
                        </button>
                    </div>
                    <div class="wechat-header-title">头像管理器</div>
                    <div class="wechat-header-right"></div>
                </div>
                <div class="wechat-content" style="${avatarManagerContentStyle}">
                    <div style="background:#fff; border-radius:12px; padding:12px; margin-bottom:10px;">
                        <div style="font-size:13px; color:#333; font-weight:600;">默认头像池与性别标记</div>
                        <div style="font-size:11px; color:#888; margin-top:4px; line-height:1.45;">
                            素材目录：\`apps/wechat/avatars/\`<br>
                            普通头像：\`male001.png\`、\`female001.jpg\`；年长头像：\`male_elder001.png\`、\`female_elder001.jpg\`<br>
                            当前已识别：男 ${maleCount} 张，女 ${femaleCount} 张，年长男 ${maleElderCount} 张，年长女 ${femaleElderCount} 张<br>
                            通讯录联系人：${contacts.length} 人（显示姓名与头像类型）
                        </div>
                        ${emptyPoolHint}
                        <button id="wechat-avatar-pool-refresh" style="margin-top:8px; padding:6px 10px; border:1px solid #e1e1e1; border-radius:8px; background:#fafafa; font-size:12px; cursor:pointer;">刷新头像池</button>
                    </div>
                    <div style="background:#fff; border-radius:12px; padding:0 12px;">
                        ${rowsHtml}
                    </div>
                </div>
            </div>
        `;

        this.phoneShell.setContent(html);

        document.getElementById('back-from-avatar-manager')?.addEventListener('click', () => {
            this._isAvatarManagerOpen = false;
            this._wechatPanelMode = 'settings';
            this.showSettings();
        });

        document.getElementById('wechat-avatar-pool-refresh')?.addEventListener('click', () => {
            this._avatarPoolLoaded = false;
            this._avatarPoolLoading = false;
            this._ensureWechatAvatarPoolLoaded();
            this.phoneShell.showNotification('头像池', '正在刷新头像素材...', '🔄');
        });

        document.querySelectorAll('.wechat-contact-avatar-group-select').forEach((selectEl) => {
            selectEl.addEventListener('change', (e) => {
                const select = e.currentTarget;
                const contactId = String(select?.dataset?.contactId || '').trim();
                const value = String(select.value || 'unknown').trim();
                if (!contactId) return;
                const gender = value.includes('female') ? 'female' : (value.includes('male') ? 'male' : 'unknown');
                const avatarGroup = value === 'male_elder' || value === 'female_elder' ? value : '';
                this.wechatData?.setContactGender?.(contactId, gender);
                this.wechatData?.setContactAvatarGroup?.(contactId, avatarGroup);
                this.wechatData?.setContactAutoAvatar?.(contactId, '');
            });
        });
    }

    _resetWechatSingletonCaches() {
        if (window.VirtualPhone) {
            // [v3.14.0 · 计划 #65] 丢弃实例前先走实例出口：本函数是微信单例的唯一丢弃咽喉点
            //   （清聊天 / 全清 / 设置页清数据三条路径共用），而通话计时器属实例域（chat-view 的 call: 标签）。
            //   若在此处裸置 null，通话界面在场时计时器将永久重发。
            //   挂在哽喉点而不在三个调用点各写一次：清单式回收总会漏（v2.31 修 homeScreen 的教训）。
            try { this.deactivate?.(); } catch (_e) { /* 忽略 */ }
            window.VirtualPhone.wechatApp = null;
            window.VirtualPhone.cachedWechatData = null;

            // [v2.91.0] 清角标走唯一写出口（写 currentApps + 镜像 home.apps + 落盘 + 派发）
            if (typeof window.VirtualPhone.setAppBadge === 'function') {
                window.VirtualPhone.setAppBadge('wechat', 0);
            } else if (window.VirtualPhone.home && window.VirtualPhone.home.apps) {
                const wechatIcon = window.VirtualPhone.home.apps.find(a => a.id === 'wechat');
                if (wechatIcon) wechatIcon.badge = 0;
                if (window.VirtualPhone.storage) window.VirtualPhone.storage.saveApps(window.VirtualPhone.home.apps);
                window.dispatchEvent(makePhoneEvent(PHONE_EVENTS.UPDATE_GLOBAL_BADGE));
            }
        }
        window.currentWechatApp = null;
        window.ggp_currentWechatApp = null;
    }

    // 🧭 数据管理小弹窗：聊天 / 朋友圈 / 全清
    showDataManagePopup() {
        const host = document.querySelector('.phone-view-current') || document.body;
        document.getElementById('wechat-data-manage-modal')?.remove();

        const html = `
        <div id="wechat-data-manage-modal" style="position:absolute; inset:0; background:rgba(0,0,0,0.34); z-index:2200; display:flex; align-items:center; justify-content:center; padding:16px; box-sizing:border-box;">
            <div style="width:100%; max-width:300px; background:#fff; border-radius:14px; box-shadow:0 10px 28px rgba(0,0,0,0.22); overflow:hidden;">
                <div style="padding:14px 14px 10px; border-bottom:0.5px solid #efefef;">
                    <div style="font-size:15px; color:#111; text-align:center; font-weight:500;">微信数据管理</div>
                    <div style="font-size:11px; color:#888; text-align:center; margin-top:4px;">选择要清理的范围</div>
                </div>
                <button class="wechat-data-action-btn" data-action="chat" style="width:100%; border:none; background:#fff; padding:12px 14px; text-align:left; border-bottom:0.5px solid #f0f0f0; cursor:pointer;">
                    <div style="font-size:14px; color:#222;">清理聊天数据</div>
                    <div style="font-size:11px; color:#999; margin-top:2px;">清空会话、消息与零钱流水，保留联系人和朋友圈</div>
                </button>
                <button class="wechat-data-action-btn" data-action="moments" style="width:100%; border:none; background:#fff; padding:12px 14px; text-align:left; border-bottom:0.5px solid #f0f0f0; cursor:pointer;">
                    <div style="font-size:14px; color:#222;">清理朋友圈</div>
                    <div style="font-size:11px; color:#999; margin-top:2px;">仅清空朋友圈动态与互动</div>
                </button>
                <button class="wechat-data-action-btn" data-action="all" style="width:100%; border:none; background:#fff; padding:12px 14px; text-align:left; border-bottom:0.5px solid #f0f0f0; cursor:pointer;">
                    <div style="font-size:14px; color:#d93025;">全清（含联系人）</div>
                    <div style="font-size:11px; color:#999; margin-top:2px;">清空聊天、朋友圈、联系人与设置数据</div>
                </button>
                <button id="wechat-data-manage-cancel" style="width:100%; border:none; background:#fff; color:#666; padding:11px 0; font-size:14px; cursor:pointer;">取消</button>
            </div>
        </div>
        `;

        host.insertAdjacentHTML('beforeend', html);
        const modal = document.getElementById('wechat-data-manage-modal');
        if (!modal) return;

        const closeModal = () => modal.remove();
        modal.addEventListener('click', (e) => {
            if (e.target === modal) closeModal();
        });
        document.getElementById('wechat-data-manage-cancel')?.addEventListener('click', closeModal);

        modal.querySelectorAll('.wechat-data-action-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                const action = btn.dataset.action;
                if (action === 'chat') {
                    const ok = phoneConfirm('确定清理微信聊天数据吗？\n\n将清空全部会话、消息和零钱流水，但保留联系人与朋友圈。');
                    if (!ok) return;
                    const chatCount = this.wechatData.getChatList().length;
                    this.wechatData.clearAllChatData();
                    this._resetWechatSingletonCaches();
                    closeModal();
                    this.phoneShell.showNotification('已清理', `聊天数据已清空（${chatCount} 个会话）`, '✅');
                    this.currentView = 'chats';
                    this.currentChat = null;
                    setTimeout(() => {
                        // 🔥 核心修复：清空聊天后遣返桌面，销毁僵尸UI并同步角标
                        window.dispatchEvent(new CustomEvent('phone:goHome'));
                    }, 300);
                    return;
                }

                if (action === 'moments') {
                    const ok = phoneConfirm('确定清理微信朋友圈吗？\n\n将清空所有朋友圈动态与互动记录。');
                    if (!ok) return;
                    const moments = this.wechatData.getMoments();
                    const momentsCount = moments.length;
                    const managedImageUrls = moments.flatMap(moment => this.momentsView?._collectMomentManagedImageUrls?.(moment) || []);
                    this.wechatData.clearMomentsData();
                    this.momentsView?._cleanupManagedMomentImages?.(managedImageUrls);
                    closeModal();
                    this.phoneShell.showNotification('已清理', `朋友圈已清空（${momentsCount} 条）`, '✅');
                    return;
                }

                if (action === 'all') {
                    const ok = phoneConfirm('确定全清微信数据吗？\n\n将删除聊天、朋友圈、联系人等所有微信数据，且不可恢复。');
                    if (!ok) return;
                    this.wechatData.resetAllData();
                    this._resetWechatSingletonCaches();
                    closeModal();
                    this.phoneShell.showNotification('已清空', '微信数据已重置', '✅');
                    setTimeout(() => {
                        // 🔥 核心修复：全清数据后直接遣返桌面，彻底销毁僵尸UI，强制下次打开时重建同步实例
                        window.dispatchEvent(new CustomEvent('phone:goHome'));
                    }, 300);
                }
            });
        });
    }

    // 📋 显示智能加载联系人确认界面
    showLoadContactsConfirm() {
        const shellBg = this._getMainShellBackgroundConfig();
        const loadContactsContentStyle = `${shellBg.contentBgStyle || 'background: #ededed;'} padding: 20px;`;
        const html = `
        <div class="${shellBg.appClass}" style="${shellBg.appStyle}">
            <div class="wechat-header">
                <div class="wechat-header-left">
                    <button aria-label="返回" class="wechat-back-btn" id="back-from-load">
                        <i class="fa-solid fa-chevron-left"></i>
                    </button>
                </div>
                <div class="wechat-header-title">智能加载联系人</div>
                <div class="wechat-header-right"></div>
            </div>
            
            <div class="wechat-content" style="${loadContactsContentStyle}">
                <div style="background: #fff; border-radius: 12px; padding: 30px; text-align: center;">
                    <div style="width: 60px; height: 60px; border-radius: 50%; background: rgba(255,255,255,0.6); backdrop-filter: blur(10px); border: 1px solid rgba(0,0,0,0.1); margin: 0 auto 20px; display: flex; align-items: center; justify-content: center;">
                        <i class="fa-solid fa-robot" style="font-size: 28px; color: #666;"></i>
                    </div>
                    <div style="font-size: 16px; font-weight: 500; color: #000; margin-bottom: 8px;">使用AI生成联系人</div>
                    <div style="font-size: 12px; color: #999; margin-bottom: 24px; line-height: 1.5;">
                        将使用AI分析当前角色卡和聊天记录，智能生成联系人。
                    </div>

                    <button id="confirm-load" style="
                        padding: 10px 20px;
                        background: rgba(255,255,255,0.6);
                        backdrop-filter: blur(10px);
                        border: 1px solid rgba(0,0,0,0.1);
                        color: #333;
                        border-radius: 8px;
                        font-size: 12px;
                        cursor: pointer;
                    ">开始生成</button>

                    <div id="contact-generation-error" style="
                        display: none;
                        margin-top: 20px;
                        padding: 12px;
                        border: 1px solid rgba(255, 59, 48, 0.28);
                        border-radius: 8px;
                        background: rgba(255, 59, 48, 0.06);
                        text-align: left;
                    ">
                        <div style="font-size: 12px; font-weight: 600; color: #c62828; margin-bottom: 8px;">API 实际返回</div>
                        <pre id="contact-generation-raw-response" style="
                            margin: 0;
                            max-height: 260px;
                            overflow: auto;
                            white-space: pre-wrap;
                            overflow-wrap: anywhere;
                            touch-action: pan-y;
                            overscroll-behavior: contain;
                            font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
                            font-size: 10px;
                            line-height: 1.5;
                            color: #333;
                            user-select: text;
                            -webkit-user-select: text;
                        "></pre>
                    </div>
                </div>
            </div>
        </div>
    `;

        this.phoneShell.setContent(html);

        document.getElementById('back-from-load')?.addEventListener('click', () => {
            this.render();
        });

        document.getElementById('confirm-load')?.addEventListener('click', async () => {
            const shouldClear = phoneConfirm('智能加载联系人前，是否先清空当前微信里的所有联系人、群聊和聊天记录？\n\n点击“确定”会先清空再生成，避免重复联系人/群聊；点击“取消”则保留现有数据并继续追加补全。');
            const confirmBtn = document.getElementById('confirm-load');
            const errorPanel = document.getElementById('contact-generation-error');
            const rawResponseEl = document.getElementById('contact-generation-raw-response');
            if (confirmBtn?.dataset?.loading === '1') return;
            if (errorPanel) errorPanel.style.display = 'none';
            if (rawResponseEl) rawResponseEl.textContent = '';
            if (confirmBtn) {
                confirmBtn.dataset.loading = '1';
                confirmBtn.disabled = true;
                confirmBtn.textContent = '生成中...';
                confirmBtn.style.opacity = '0.7';
                confirmBtn.style.cursor = 'not-allowed';
            }
            this.phoneShell.showNotification('AI分析中', '正在生成联系人...', '⏳');

            try {
                if (shouldClear) {
                    this.wechatData.clearContactsAndGroupsForSmartLoad?.();
                }

                const result = await this.wechatData.loadContactsFromCharacter();

                if (result.success) {
                    let message = result.message;

                    // 🔥 如果生成了时间，显示在通知中
                    if (result.time) {
                        message += `\n⏰ 剧情时间: ${result.time.date} ${result.time.time}`;

                        // 🔥 刷新主屏幕时间显示
                        if (window.VirtualPhone?.home) {
                            setTimeout(() => window.VirtualPhone.home.render(), 500);
                        }
                    }

                    this.phoneShell.showNotification('✅ 生成成功', message, '✅');
                    setTimeout(() => {
                        this.currentView = 'contacts';
                        this.render();
                    }, 800);
                } else {
                    this.phoneShell.showNotification('❌ 生成失败', result.message, '❌');
                    const rawResponse = String(result.rawResponse || '').trim();
                    if (errorPanel && rawResponseEl && rawResponse) {
                        rawResponseEl.textContent = rawResponse;
                        errorPanel.style.display = 'block';
                    }
                    if (confirmBtn) {
                        confirmBtn.dataset.loading = '0';
                        confirmBtn.disabled = false;
                        confirmBtn.textContent = '重试生成';
                        confirmBtn.style.opacity = '1';
                        confirmBtn.style.cursor = 'pointer';
                    }
                }

            } catch (error) {
                console.error('❌ 加载联系人失败:', error);
                this.phoneShell.showNotification('❌ 错误', error.message, '❌');
                if (confirmBtn) {
                    confirmBtn.dataset.loading = '0';
                    confirmBtn.disabled = false;
                    confirmBtn.textContent = '重试生成';
                    confirmBtn.style.opacity = '1';
                    confirmBtn.style.cursor = 'pointer';
                }
            }
        });
    }
    // 🗑️ 显示清空数据确认界面
    showClearDataConfirm() {
        const html = `
        <div class="wechat-app">
            <div class="wechat-header">
                <div class="wechat-header-left">
                    <button aria-label="返回" class="wechat-back-btn" id="back-from-clear">
                        <i class="fa-solid fa-chevron-left"></i>
                    </button>
                </div>
                <div class="wechat-header-title">清空数据</div>
                <div class="wechat-header-right"></div>
            </div>
            
            <div class="wechat-content" style="background: #ededed; padding: 20px;">
                <div style="background: #fff; border-radius: 12px; padding: 30px; text-align: center;">
                    <i class="fa-solid fa-triangle-exclamation" style="font-size: 64px; color: #ff3b30; margin-bottom: 20px;"></i>
                    <div style="font-size: 20px; font-weight: 600; color: #000; margin-bottom: 15px;">确定要清空所有微信数据吗？</div>
                    <div style="font-size: 14px; color: #999; margin-bottom: 10px; line-height: 1.6;">
                        此操作将删除：<br>
                        • 所有聊天记录<br>
                        • 所有联系人<br>
                        • 朋友圈内容<br>
                    </div>
                    <div style="font-size: 16px; color: #ff3b30; font-weight: 600; margin-bottom: 30px;">
                        ⚠️ 此操作不可恢复！
                    </div>
                    
                    <button id="confirm-clear-data" style="
                        width: 100%;
                        padding: 14px;
                        background: #ff3b30;
                        color: #fff;
                        border: none;
                        border-radius: 8px;
                        font-size: 16px;
                        font-weight: 600;
                        cursor: pointer;
                        margin-bottom: 10px;
                    ">确定清空</button>
                    
                    <button id="cancel-clear-data" style="
                        width: 100%;
                        padding: 14px;
                        background: #f0f0f0;
                        color: #666;
                        border: none;
                        border-radius: 8px;
                        font-size: 16px;
                        cursor: pointer;
                    ">取消</button>
                </div>
            </div>
        </div>
    `;

        this.phoneShell.setContent(html);

        document.getElementById('back-from-clear')?.addEventListener('click', () => {
            this.showSettings();
        });

        document.getElementById('cancel-clear-data')?.addEventListener('click', () => {
            this.showSettings();
        });

        document.getElementById('confirm-clear-data')?.addEventListener('click', () => {
            // 🔥 使用 resetAllData 彻底清空（包括独立存储的消息键）
            this.wechatData.resetAllData();

            // 🔥 清空内存单例缓存，防止残留
            this._resetWechatSingletonCaches();

            this.phoneShell.showNotification('已清空', '微信数据已重置', '✅');
            setTimeout(() => {
                this.currentView = 'chats';
                this.currentChat = null;
                this.render();
            }, 1000);
        });
    }
    showSearch() {
        const html = `
        <div class="wechat-app">
            <div class="wechat-header" style="background: #f7f7f7; gap: 10px;">
               <div style="flex-grow: 1; display:flex; align-items:center; background:#fff; border-radius:6px; padding: 8px 10px;">
    <i class="fa-solid fa-search" style="color:#aaa; margin-right: 5px;"></i>
    <input type="text" id="search-input" placeholder="搜索" style="border:none; width: 100%; padding:0; background:transparent; outline:none;" autofocus>
</div>
                <button id="cancel-search" class="wechat-back-btn" style="border:none; background:none; color:#576b95; padding:0; cursor:pointer; flex-shrink: 0;">取消</button>
            </div>
            <div class="wechat-content" id="search-results" style="background:#fff; padding-top: 10px;">
                <div style="text-align:center;color:#999;padding-top:50px;">输入关键词搜索聊天记录或联系人</div>
            </div>
        </div>
    `;
        this.phoneShell.setContent(html);

        const searchInput = document.getElementById('search-input');
        const searchResults = document.getElementById('search-results');
        const cancelBtn = document.getElementById('cancel-search');

        if (searchInput && searchResults) {
            searchInput.addEventListener('input', (e) => {
                const query = e.target.value.trim().toLowerCase();
                if (!query) {
                    searchResults.innerHTML = '<div style="text-align:center;color:#999;padding-top:50px;">输入关键词搜索...</div>';
                    return;
                }

                const contacts = this.wechatData.getContacts().filter(c =>
                    [c.name, c.remark].some(value => String(value || '').toLowerCase().includes(query))
                );
                const chats = this.wechatData.getChatList().filter(c => c.name.toLowerCase().includes(query));
                /* [v4.157.0 · R22-O4] 消息全文搜索：跨会话搜消息正文，命中给「会话+消息」定位，
                 *   点一下跳回原会话。判定/排序/截断全在 config/msg-search.js（本层只备输入、只绑点击）。 */
                const _r22Convs = this.wechatData.getChatList().map(c => ({
                    id: c.id, name: c.name, messages: this.wechatData.getMessages(c.id)
                }));
                const _r22Hits = searchMessages(_r22Convs, query);
                window.VirtualPhone._r22MsgSearch = { face: _r22Hits.face, total: _r22Hits.total, hits: _r22Hits.hits.slice(0, 10) };

                let resultsHtml = '';

                if (contacts.length > 0) {
                    resultsHtml += '<div style="font-size:12px;color:#888;padding:5px 15px;">联系人</div>';
                    resultsHtml += contacts.map(contact => `
                    <div class="contact-item" data-contact-id="${contact.id}" style="padding: 8px 15px; cursor:pointer;">
                        <div class="contact-avatar" style="width:36px;height:36px;">${this.renderAvatar(contact.avatar, '👤', contact.name)}</div>
                        <div class="contact-name">${contact.name}</div>
                    </div>
                `).join('');
                }

                if (chats.length > 0) {
                    resultsHtml += '<div style="font-size:12px;color:#888;padding:15px 15px 5px;">聊天</div>';
                    resultsHtml += chats.map(chat => `
                    <div class="chat-item" data-chat-id="${chat.id}" style="padding: 8px 15px; cursor:pointer;">
                        <div class="chat-avatar" style="width:36px;height:36px;">${this.renderAvatar(chat.avatar, '👤', chat.name)}</div>
                        <div class="chat-info">
                            <div class="chat-name">${chat.name}</div>
                            <div class="chat-last-msg">${chat.lastMessage}</div>
                        </div>
                    </div>
                `).join('');
                }

                if (_r22Hits.face === 'results') {
                    resultsHtml += '<div style="font-size:12px;color:#888;padding:15px 15px 5px;">聊天记录（' + String(_r22Hits.total) + ' 条）</div>';
                    resultsHtml += _r22Hits.hits.slice(0, 20).map(h => `
                    <div class="chat-item r22-msg-hit" data-chat-id="${h.chatId}" data-msg-id="${h.msgId == null ? '' : h.msgId}" style="padding: 8px 15px; cursor:pointer;">
                        <div class="chat-info">
                            <div class="chat-name">${h.chatName || '会话'}</div>
                            <div class="chat-last-msg">${h.snippet}</div>
                        </div>
                    </div>
                `).join('');
                }

                if (resultsHtml === '') {
                    searchResults.innerHTML = `<div style="text-align:center;color:#999;padding-top:50px;">未找到相关内容</div>`;
                } else {
                    searchResults.innerHTML = resultsHtml;
                }

                this.bindSearchResultsEvents();
            });
        }

        if (cancelBtn) {
            cancelBtn.addEventListener('click', () => {
                this.render();
            });
        } else {
            console.error('未找到取消按钮');
        }
    }

    // 🔥 新增：绑定搜索结果点击事件
    bindSearchResultsEvents() {
        document.querySelectorAll('#search-results .contact-item').forEach(item => {
            item.addEventListener('click', () => {
                const contactId = item.dataset.contactId;
                this.contactsView.openContactChat(contactId);
            });
        });
        document.querySelectorAll('#search-results .chat-item').forEach(item => {
            item.addEventListener('click', () => {
                const chatId = item.dataset.chatId;
                /* [v4.157.0 · R22-O4] 消息命中：带上 msgId 跳回原会话，
                 *   由会话视图负责把那条滚到可见（本层不重复实现定位）。 */
                const msgId = String(item.dataset.msgId || '').trim();
                this.openChat(chatId);
                if (msgId) {
                    this._r22PendingFocusMsgId = msgId;
                    try { this.chatView?.focusMessageById?.(msgId); } catch (_e) { /* 定位失败不影响打开会话 */ }
                }
            });
        });
    }

    // 🔥 新增：显示添加菜单（替代 showAddMenu）
    showAddFriendMenu() {
        this.currentView = 'contacts';
        this.render(); // 先渲染通讯录视图
        setTimeout(() => {
            this.contactsView.showAddFriendPage(); // 再打开添加好友页面
        }, 50);
    }
    /* ================================================================
     * [v4.29.0 · R4-X7] 群聊投票面出口（十个）
     *   与 plotline/archive 两件同规格：本层只转发，**不重判任何一格**。
     *   本层一个字节都不落盘：表决结果要变成约定得用户显式转交、落点在约定 owner。
     * ================================================================ */
    /** 一次取齐（读数 + 计数 + 确认 + 两行读数 + 门 + 选位）。 */
    votePack(chatId, opts) {
        const id = String(chatId == null ? (this.currentChat?.id || '') : chatId);
        try { return this.groupVote.pack(id, opts || {}); }
        catch (_e) { return this.groupVote.pack(id, {}); }
    }
    /** 主读数（四态分形）。 */
    voteRead(chatId, opts) {
        const id = String(chatId == null ? (this.currentChat?.id || '') : chatId);
        try { return this.groupVote.tally(id, opts || {}); }
        catch (_e) { return this.groupVote.tally(id, {}); }
    }
    /** 用户点选的选项（'' = 还没点）。 */
    votePicked() {
        try { return this.groupVote.picked; } catch (_e) { return ''; }
    }
    /** 设为要点的那一个；空值即清空（**不回落成票最多的那个**）。 */
    setVotePicked(optionId) {
        try { return this.groupVote.setPicked(optionId); } catch (_e) { return ''; }
    }
    /** 这一面能不能读（判定词只许内核一份，本层只转发）。 */
    voteGate(read) {
        try { return this.groupVote.gate(read); } catch (_e) { return this.groupVote.gate(null); }
    }
    /** 读数的一句说明（'' = 没有要说的）。 */
    voteNote(read) {
        try { return this.groupVote.note(read); } catch (_e) { return ''; }
    }
    /** 三态表态的 id 列表与标签（界面文案的唯一出处 = 内核表）。 */
    voteChoiceIds() {
        try { return this.groupVote.choiceIds(); } catch (_e) { return []; }
    }
    voteChoiceLabel(c) {
        try { return this.groupVote.choiceLabel(c); } catch (_e) { return String(c == null ? '' : c); }
    }
    /** 四类人的 id 列表与标签（缺席不被代投 / 表外不计票 两格在界面上的唯一出处）。 */
    voteBucketIds() {
        try { return this.groupVote.memberBucketIds(); } catch (_e) { return []; }
    }
    voteBucketLabel(b) {
        try { return this.groupVote.memberBucketLabel(b); } catch (_e) { return String(b == null ? '' : b); }
    }
    /** 被拒时的一句话（判定词与文案只许内核一份，本层只转发）。 */
    voteReasonHint(r) {
        try { return this.groupVote.reasonHint(r); } catch (_e) { return ''; }
    }
    /** 中文标签 -> 表态 id（唯一映射在内核）。 */
    voteChoiceIdByLabel(t) {
        try { return this.groupVote.choiceIdByLabel(t); } catch (_e) { return ''; }
    }
    /** 确认一份活动（幂等）：只把结果转交给约定 owner，**本层零写盘**。 */
    voteConfirm(chatId, optionId, pollId) {
        const id = String(chatId == null ? (this.currentChat?.id || '') : chatId);
        try { return this.groupVote.confirm(id, optionId, pollId); }
        catch (_e) { return this.groupVote.confirm(id, '', pollId); }
    }
    /** [v4.31.0 · R5-O3] 该群**所有**票身份（视图据此先选一张再统计）。 */
    votePollIds(chatId) {
        const id = String(chatId == null ? (this.currentChat?.id || '') : chatId);
        try { return this.groupVote.pollIds(id); } catch (_e) { return []; }
    }
    /** [v4.31.0 · R5-O3] 按消息 id 取票身份（票号算法只许接线件一份）。 */
    votePollIdOfMessage(chatId, messageId) {
        const id = String(chatId == null ? (this.currentChat?.id || '') : chatId);
        try { return this.groupVote.pollIdOfMessage(id, messageId); } catch (_e) { return ''; }
    }
    /** 自检：转发内核十条口径真跑。 */
    voteSelfCheck() {
        try { return this.groupVote.selfCheck(); } catch (_e) { return { problems: ['selfcheck-threw'] }; }
    }
    /* ================================================================
     * [v4.124.0 · R14-X2] 多人邀约面出口（十个）
     *   与 votePack 同规格：本层只转发，**不重判任何一格**。
     *   逐人答复与阶段判定全在 `config/gathering-plan.js`；
     *   本层只持「用户在看哪一场、点了哪个时段」（实例态，不是读数）。
     * ================================================================ */
    /** 一次取齐（逐人清单 + 门 + 一行读数 + 状态标签）。 */
    gatherPack(gatherId) {
        try { return this.gathering.pack(gatherId); }
        catch (_e) { return this.gathering.pack(''); }
    }
    /** 当前焦点场（读不到 ⇒ null）。 */
    gatherFocused() {
        try { return this.gathering.focused(); } catch (_e) { return null; }
    }
    /** 设焦点场（'' = 清掉）。 */
    gatherSetFocus(gatherId) {
        try { return this.gathering.setFocus(gatherId); } catch (_e) { return ''; }
    }
    /** 用户点了哪个时段（'' = 还没点）。 */
    gatherPickedSlot() {
        try { return this.gathering.pickedSlot; } catch (_e) { return ''; }
    }
    /** 设为要定的那个时段；空值即清空（**不回落成第一个**）。 */
    gatherSetPickedSlot(slotId) {
        try { return this.gathering.setPickedSlot(slotId); } catch (_e) { return ''; }
    }
    /** 中文答复词 → 内核答复 id（唯一映射在接线件，视图不写第二份表）。 */
    gatheringReplyIdOfWord(word) {
        try { return replyIdOfWord(word); } catch (_e) { return ''; }
    }
    /** 由一条邀约消息派生场次 id（视图与接线件共用同一条规则，不写第二份算法）。 */
    gatherIdOfMessage(messageId, chatId, title) {
        try { return gatherIdOfMessage(messageId, chatId, title); } catch (_e) { return ''; }
    }
    /** 答复 id → 中文标签（唯一映射在内核，视图不写第二份映射）。 */
    replyLabelOf(reply) {
        try { return replyLabel(reply); } catch (_e) { return ''; }
    }
    /** 本件认识的两条邀约消息类别（视图不写第二份类型字面量）。 */
    gatheringMessageKinds() {
        try { return GP_MESSAGE_KINDS.slice(); } catch (_e) { return []; }
    }
    /** 记一条**用户手动**答复（origin='manual'，与消息回执分开记）。 */
    gatherMarkReply(gatherId, memberId, reply) {
        try { return this.gathering.markReply(gatherId, memberId, reply); }
        catch (_e) { return { ok: false, why: 'wire-threw', gathering: null }; }
    }
    /** 改期（旧答复降为「要复核」，已定时段作废）。 */
    gatherChangeDate(gatherId, input) {
        try { return this.gathering.changeDate(gatherId, input || {}); }
        catch (_e) { return { ok: false, why: 'wire-threw', gathering: null, stale: [] }; }
    }
    /** 确认时段 → 转交日历 owner（本层零写盘建日程）。 */
    gatherConfirmSlot(gatherId, slotId) {
        try { return this.gathering.confirmSlot(gatherId, slotId); }
        catch (_e) { return { ok: false, why: 'wire-threw', gathering: null, wrote: false }; }
    }
    /** 取消（**不删聊天**；取消后不再建日程）。 */
    gatherCancel(gatherId, reason) {
        try { return this.gathering.cancel(gatherId, undefined, reason); }
        catch (_e) { return { ok: false, why: 'wire-threw', gathering: null }; }
    }
    /** 散场（活动结束回执：谁真到了）。 */
    gatherClose(gatherId, receipt) {
        try { return this.gathering.close(gatherId, undefined, receipt || {}); }
        catch (_e) { return { ok: false, why: 'wire-threw', gathering: null }; }
    }
    /** 从一条邀约卡消息建一场（幂等：同一条消息恒同一场）。 */
    gatherOpenFromMessage(msg) {
        try { return this.gathering.openFromMessage(msg); }
        catch (_e) { return { ok: false, why: 'wire-threw', gathering: null }; }
    }
    /** 从一条答复消息记一条答复（归属当前焦点场）。 */
    gatherApplyReply(msg) {
        try { return this.gathering.applyReplyFromMessage(msg); }
        catch (_e) { return { ok: false, why: 'wire-threw', gathering: null }; }
    }
}
