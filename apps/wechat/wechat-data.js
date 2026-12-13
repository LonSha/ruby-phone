import { receivedReplyCondition } from '../../config/condition-reminder-runtime.js';
/* [R25-O1] 括号组读取此前在本文件与 chat-view 各有一份**同源副本**（判据 O1-12 当面点名）。
 *   现改为消费唯一实现（chat-text-core）；两份变一份。 */
import { chatTextCore } from './chat-text-core.js';
const readBracketGroupAtCore = (value, startIndex) => chatTextCore._readBracketGroupAt(value, startIndex);
/* ========================================================
 *  RubyPhone — SillyTavern 虚拟智能手机 UI
 *  作者 (Author): LonSha
 *
 * 本仓为独立实现（Zero-Database Architecture），不含任何第三方未授权代码。
 * 对外显示名统一为 RubyPhone。
 *
 * 版权 (c) 2026 LonSha。采 MIT 许可。
 * ======================================================== */
// 微信数据管理
import { GlobalSocialStore } from '../../config/global-social-store.js';
import { parseWechatVoiceContent } from './voice-text.js';
import { numOrNull } from '../../config/num-gate.js';
import { orderChats as _r22OrderChats } from '../../config/pin-top.js?v=4.157.0&r=20261116-r22';
import {
    matchMemberByName,
    matchMemberCandidates,
    parseSpeakers,
    scheduleSpeakers,
    validateSpeakers,
    buildForceSpeakInstruction,
    buildCritiquePrompt,
    parseCritique
} from './group-scheduler.js';
/* [第三期 R3-O3] 群聊节奏与角色表达差异:冷却 / 未接话 题 / 关系相关度 / 允许沉默。
 *   纯函数内核,不读存储不写状态;历史与关系刻度由本层从真源喂进去。 */
import { planGroupPace, groupPaceLine, normalizeGroupHistory, GROUP_PACE_LIMITS } from '../../config/group-pace.js';
/* [第三期 R3-X5] 人物关系回忆册:消费上游 relationHistory 面
 *   (转折直接用它的产物,不在这里重算一份)与本仓事件面。 */
import { buildRelationAlbum, readRelationHistory, relationAlbumLine, RELATION_ALBUM_STATES } from '../../config/relation-album-contract.js';
/* [v3.97.0 · R3-O1 续] 身份消歧走**上游同一份实体映射**（M3-O3）：本仓自己的成员名归一
 *   只解决「群成员表里谁叫什么」，解决不了「手机侧与主聊天是不是同一个人」。
 *   消费侧只搬运，不重算候选（见 config/entity-candidates-contract.js 档头）。 */
import { readEntityCandidates, entityFaceLine } from '../../config/entity-candidates-contract.js';
/* [v4.149.0 · R21-X1] 阅读游标：未读判定只比剧情钟，墙钟只做机器记账。
 *   判定唯一出口在 chat-read-cursor.js，本文件只负责落盘与读取。 */
import { markRead, readCursorOf, unreadStateOf } from './chat-read-cursor.js';

const LOBBY_LINK_CHARACTER_IDS_KEY = 'phone-lobby-link-character-ids';
const LOBBY_LINK_GROUP_IDS_KEY = 'phone-lobby-link-group-ids';
const GLOBAL_WECHAT_CHAT_BACKGROUND_KEY = 'global_wechat_chat_background';
const GLOBAL_WECHAT_CHATLIST_BACKGROUND_KEY = 'global_wechat_chatlist_background';
const GLOBAL_WECHAT_CHATLIST_BACKGROUND_NONE = '__none__';
const PINYIN_INITIALS = 'ABCDEFGHJKLMNOPQRSTWXYZ';
const PINYIN_BOUNDARIES = Array.from('阿八嚓哒妸发旮哈讥咔垃妈拿噢啪期然撒塌挖昔压匝');
const GB2312_PINYIN_BOUNDARIES = [
    1601, 1637, 1833, 2078, 2274, 2302, 2433, 2594, 2787, 3106, 3212,
    3472, 3635, 3722, 3730, 3858, 4027, 4086, 4390, 4558, 4684, 4925, 5249
];

let pinyinCollator = null;
let gb2312PinyinCodeMap;

function getGb2312PinyinCodeMap() {
    if (gb2312PinyinCodeMap !== undefined) return gb2312PinyinCodeMap;
    gb2312PinyinCodeMap = null;
    if (typeof TextDecoder !== 'function') return gb2312PinyinCodeMap;

    try {
        const bytes = [];
        const codes = [];
        const addRow = (lead, lastTrail) => {
            for (let trail = 0xA1; trail <= lastTrail; trail++) {
                bytes.push(lead, trail);
                codes.push((lead - 0xA0) * 100 + trail - 0xA0);
            }
        };
        for (let lead = 0xB0; lead <= 0xD6; lead++) addRow(lead, 0xFE);
        addRow(0xD7, 0xF9);

        const characters = Array.from(new TextDecoder('gb18030').decode(Uint8Array.from(bytes)));
        if (characters.length !== codes.length) return gb2312PinyinCodeMap;
        gb2312PinyinCodeMap = new Map(characters.map((character, index) => [character, codes[index]]));
    } catch (error) {
        console.warn('GB2312 拼音映射不可用:', error);
    }

    return gb2312PinyinCodeMap;
}

function getPinyinInitialByGb2312(char) {
    const code = getGb2312PinyinCodeMap()?.get(char);
    if (!code) return '';

    for (let index = GB2312_PINYIN_BOUNDARIES.length - 1; index >= 0; index--) {
        if (code >= GB2312_PINYIN_BOUNDARIES[index]) return PINYIN_INITIALS[index];
    }
    return '';
}

function getPinyinInitialByCollation(char) {
    if (typeof Intl === 'undefined' || typeof Intl.Collator !== 'function') return '#';

    try {
        pinyinCollator ||= new Intl.Collator('zh-CN-u-co-pinyin');
        for (let index = PINYIN_BOUNDARIES.length - 1; index >= 0; index--) {
            if (pinyinCollator.compare(char, PINYIN_BOUNDARIES[index]) >= 0) {
                return PINYIN_INITIALS[index];
            }
        }
    } catch (error) {
        console.warn('中文拼音排序不可用:', error);
    }

    return '#';
}

export function extractMomentsJsonPayloads(rawText = '') {
    const source = String(rawText || '');
    if (!source) return { payloads: [], cleanedText: '' };

    const structuralSource = source.replace(/[｛｝［］：，“”]/g, char => ({
        '｛': '{',
        '｝': '}',
        '［': '[',
        '］': ']',
        '：': ':',
        '，': ',',
        '“': '"',
        '”': '"'
    })[char]);

    const removeTrailingCommas = (value) => {
        let result = '';
        let quote = '';
        let escaped = false;
        for (let index = 0; index < value.length; index++) {
            const char = value[index];
            if (quote) {
                result += char;
                if (escaped) {
                    escaped = false;
                } else if (char === '\\') {
                    escaped = true;
                } else if (char === quote) {
                    quote = '';
                }
                continue;
            }
            if (char === '"' || char === "'") {
                quote = char;
                result += char;
                continue;
            }
            if (char === ',') {
                let nextIndex = index + 1;
                while (nextIndex < value.length && /\s/.test(value[nextIndex])) nextIndex++;
                if (value[nextIndex] === '}' || value[nextIndex] === ']') continue;
            }
            result += char;
        }
        return result;
    };

    const normalizeSingleQuotedStrings = (value) => {
        let result = '';
        let quote = '';
        let escaped = false;
        for (let index = 0; index < value.length; index++) {
            const char = value[index];
            if (!quote) {
                if (char === '"' || char === "'") {
                    quote = char;
                    result += '"';
                } else {
                    result += char;
                }
                continue;
            }
            if (escaped) {
                result += char;
                escaped = false;
                continue;
            }
            if (char === '\\') {
                result += char;
                escaped = true;
                continue;
            }
            if (char === quote) {
                quote = '';
                result += '"';
                continue;
            }
            if (quote === "'" && char === '"') {
                result += '\\"';
                continue;
            }
            result += char;
        }
        return result;
    };

    const parseMomentsCandidate = (candidate) => {
        const attempts = [
            candidate,
            removeTrailingCommas(candidate),
            normalizeSingleQuotedStrings(candidate),
            removeTrailingCommas(normalizeSingleQuotedStrings(candidate))
        ];
        for (const attempt of [...new Set(attempts)]) {
            try {
                const parsed = JSON.parse(attempt);
                if (parsed && Array.isArray(parsed.moments)) return parsed;
            } catch (error) {
                // 继续尝试下一种常见 JSON 容错格式。
            }
        }
        return null;
    };

    const findObjectEnd = (startIndex) => {
        let depth = 0;
        let inString = false;
        let escaped = false;
        for (let index = startIndex; index < structuralSource.length; index++) {
            const char = structuralSource[index];
            if (inString) {
                if (escaped) {
                    escaped = false;
                } else if (char === '\\') {
                    escaped = true;
                } else if (char === '"') {
                    inString = false;
                }
                continue;
            }
            if (char === '"') {
                inString = true;
            } else if (char === '{') {
                depth++;
            } else if (char === '}') {
                depth--;
                if (depth === 0) return index;
            }
        }
        return -1;
    };

    const payloads = [];
    const ranges = [];
    for (let start = structuralSource.indexOf('{'); start >= 0; start = structuralSource.indexOf('{', start + 1)) {
        const end = findObjectEnd(start);
        if (end < 0) continue;
        const parsed = parseMomentsCandidate(structuralSource.slice(start, end + 1));
        if (!parsed) continue;
        payloads.push(parsed);
        ranges.push([start, end + 1]);
        start = end;
    }

    let cleanedText = source;
    ranges.slice().reverse().forEach(([start, end]) => {
        cleanedText = `${cleanedText.slice(0, start)}${cleanedText.slice(end)}`;
    });
    cleanedText = cleanedText
        .replace(/```(?:json)?\s*```/gi, '')
        .replace(/\n{3,}/g, '\n\n')
        .trim();

    return { payloads, cleanedText };
}

/* [v4.104.0 · R13-O8] 删除先落回收站（唯一软删实现在 config/recycle-bin.js）。
 *   微信是本仓最贵的数据面：一条消息背后是一次 AI 生成，一次误删就是一整段剧情没了。
 *   批量路径（删到末尾 / 多选删除）**不逐条写盘** —— 见 _recycleBatch 的三行说明。 */
import * as recycleBin from '../../config/recycle-bin.js';
/* [v4.106.0 · R13-O4] 两个钟的唯一取数口（剧情钟 = 角色世界里的现在；墙钟 = 本机时间）。
 *   本文件的写点此前一律 `Date.now()` —— 于是「消息发生在剧情里的哪一刻」这件事，
 *   在手机消息侧从来没有落过盘（`realTimestamp` 存的也是墙钟）。 */
import { stampPair, storyTsOf, storyNow, storyNowWallFallback } from '../../config/time-source.js';

/* [v4.106.0 · R13-O4] 剧情钟时刻；读不到时**显式**降级到墙钟（唯一出口在 config/time-source.js）。
 *   为什么要有这个小函数：本文件有 8 处 `chat.timestamp` 写点各自写了一遍 `|| Date.now()`，
 *   而那是「用户看见的会话时间」，属剧情钟字段（FIELD_CLOCKS.timestamp = 'story'）。
 *   散着写兜底的后果：同一个会话在消息页与列表页显示两个时代，且都不报错。 */
const storyTsNow = () => storyNowWallFallback(typeof window === 'undefined' ? null : window).ms;


export class WechatData {
    constructor(storage) {
        this.storage = storage;
        this.storageKey = 'wechat_data';
        this.lobbyGlobalStorageKey = 'phone_wechat_data_lobby_global';
        this.customEmojiGlobalKey = 'phone_custom_emojis_global';
        this.messageKeyPrefix = 'wechat_msg';  // 🔥 消息单独存储的键前缀
        this.lobbyGlobalMessageKeyPrefix = 'phone_wechat_msg_lobby'; // 🔥 大厅模式消息全局存储键前缀
        this.walletDefaultKey = '__default__'; // 会话钱包默认键（用于未指定chatId时）
        /* [v4.104.0 · R13-O8] 批量删除时的回收站暂存数组。
         *   不是 null 时 deleteMessage 只 push 规格、不落盘；批量入口在末尾 softDeleteMany 一次写。
         *   理由：删到末尾可能一次几千条，逐条 softDelete 是 O(N×M) 的落盘量，实测会卡住几秒。
         *   刻意用「数组即开关」而不是布尔标记 —— 少一个可能与真实数据脱节的状态位。 */
        this._recycleBatch = null;
        /* 回收站写回口：朋友圈 / 消息 / 会话三键各一个（形状不同，不能合成一个） */
        recycleBin.registerRestorer('wechat_moment', (payload, meta) => this._restoreMomentFromBin(payload, meta));
        recycleBin.registerRestorer('wechat_message', (payload, meta) => this._restoreMessageFromBin(payload, meta));
        recycleBin.registerRestorer('wechat_chat', (payload, meta) => this._restoreChatFromBin(payload, meta));
        this.globalSocialStore = new GlobalSocialStore(storage);
        this._lobbyPersonaProfileCache = new Map();
        this._lobbyPersonaCacheTTL = 10 * 60 * 1000;
        this._lobbyPersonaEmptyCacheTTL = 45 * 1000;
        this._lobbyPersonaCacheMax = 128;

        // 🔥 懒加载机制：分离轻量数据和消息内容
        this._messagesLoaded = {};  // 记录哪些聊天的消息已加载
        this._messagesDirty = {};   // 记录哪些聊天的消息需要保存
        this.imageGenerationRuntimeId = `wechat_runtime_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;

        this.data = this.loadData();
    }

    _normalizeContactNameKey(name) {
        return String(name || '')
            .trim()
            .replace(/\s+/g, '')
            .toLowerCase();
    }

    _getHoneyDeletedWechatContactKey(name = '') {
        const key = this._normalizeContactNameKey(name || '');
        return key ? `honey_deleted_wechat_contact_${key}` : '';
    }

    _readHoneyDeletedWechatContact(name = '') {
        const key = this._getHoneyDeletedWechatContactKey(name);
        if (!key) return null;
        try {
            const raw = this.storage?.get?.(key);
            if (!raw) return null;
            const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
            return (parsed && typeof parsed === 'object') ? parsed : null;
        } catch (e) {
            return null;
        }
    }

    _markHoneyDeletedWechatContact(contact = {}) {
        const safeName = String(contact?.name || '').trim();
        const key = this._getHoneyDeletedWechatContactKey(safeName);
        if (!key) return false;
        this.storage?.set?.(key, JSON.stringify({
            name: safeName,
            contactId: String(contact?.id || '').trim(),
            sourceApp: String(contact?.sourceApp || contact?.extra?.sourceApp || '').trim(),
            sourceLabel: String(contact?.sourceLabel || contact?.extra?.sourceLabel || '').trim(),
            deletedAt: Date.now()
        }));
        return true;
    }

    _isHoneySyncedContact(contactLike = {}) {
        const relation = String(contactLike?.relation || '').trim();
        const sourceApp = String(contactLike?.sourceApp || contactLike?.extra?.sourceApp || '').trim().toLowerCase();
        const sourceLabel = String(contactLike?.sourceLabel || contactLike?.extra?.sourceLabel || '').trim();
        return sourceApp === 'honey'
            || sourceLabel.includes('蜜语')
            || sourceLabel.includes('主播')
            || relation.includes('蜜语')
            || relation.includes('主播');
    }

    _normalizeBooleanValue(value, fallback = false) {
        if (value === true || value === 'true' || value === 1 || value === '1') return true;
        if (value === false || value === 'false' || value === 0 || value === '0') return false;
        return !!fallback;
    }

    _normalizeChatList(chats = []) {
        if (!Array.isArray(chats)) return [];
        const seen = new Set();
        return chats
            .filter(chat => chat && typeof chat === 'object')
            .map((chat, index) => {
                const safeId = String(chat.id || chat.contactId || `chat_recovered_${index}`).trim();
                const safeName = String(chat.name || chat.remark || chat.nickname || '未命名聊天').trim();
                if (!safeId || !safeName || seen.has(safeId)) return null;
                seen.add(safeId);
                Object.assign(chat, {
                    id: safeId,
                    name: safeName,
                    type: String(chat.type || '').trim() === 'group' ? 'group' : 'single',
                    members: Array.isArray(chat.members) ? chat.members.filter(Boolean) : [],
                    unread: Math.max(0, Number.parseInt(chat.unread || 0, 10) || 0),
                    timestamp: Number(chat.timestamp || 0) || 0,
                    pinnedAt: Math.max(0, Number(chat.pinnedAt || 0) || 0),
                    lastMessage: String(chat.lastMessage || ''),
                    time: String(chat.time || ''),
                    date: String(chat.date || '')
                });
                return chat;
            })
            .filter(Boolean);
    }

    isOfflineHistoryInjectionEnabledForChat(chatId) {
        const chat = this.getChat(chatId);
        if (!chat) return true;
        return this._normalizeBooleanValue(chat.injectOfflineHistoryEnabled, true);
    }

    setOfflineHistoryInjectionForChat(chatId, enabled) {
        const chat = this.getChat(chatId);
        if (!chat) return false;
        chat.injectOfflineHistoryEnabled = !!enabled;
        this.saveData();
        return true;
    }

    isHoneyHistoryInjectionEnabledForChat(chatId) {
        const chat = this.getChat(chatId);
        if (!chat || chat.type === 'group') return false;
        const contact = chat.contactId ? this.getContact(chat.contactId) : this.getContactByName(chat.name);
        if (this._isHoneySyncedContact(contact) || this._isHoneySyncedContact(chat)) return true;
        return this._normalizeBooleanValue(chat.injectHoneyHistoryEnabled, false)
            || this._normalizeBooleanValue(contact?.injectHoneyHistoryEnabled, false);
    }

    setHoneyHistoryInjectionForChat(chatId, enabled) {
        const chat = this.getChat(chatId);
        if (!chat || chat.type === 'group') return false;
        const nextEnabled = !!enabled;
        chat.injectHoneyHistoryEnabled = nextEnabled;
        if (chat.contactId) {
            const contact = this.getContact(chat.contactId);
            if (contact) contact.injectHoneyHistoryEnabled = nextEnabled;
        }
        this.saveData();
        return true;
    }

    isProfileContextInjectionEnabledForChat(chatId) {
        const chat = this.getChat(chatId);
        if (!chat || chat.type === 'group') return true;
        return chat.injectProfileContextEnabled !== false;
    }

    setProfileContextInjectionForChat(chatId, enabled) {
        const chat = this.getChat(chatId);
        if (!chat || chat.type === 'group') return false;
        chat.injectProfileContextEnabled = !!enabled;
        this.saveData();
        return true;
    }

    getHoneyHistoryInjectionChats() {
        const chats = Array.isArray(this.data?.chats) ? this.data.chats : [];
        return chats.filter(chat => this.isHoneyHistoryInjectionEnabledForChat(chat?.id));
    }

    recordHoneyInviteDecision(contactName, decision, details = {}) {
        const safeName = String(contactName || '').trim();
        if (!safeName) return null;
        const decisionText = String(decision || '').trim() || 'pending';
        const contact = this.getContactByName(safeName);
        const chat = contact?.id ? this.getChatByContactId(contact.id) : this.getChatList().find(item => item.type !== 'group' && this._isSameLookupName(item.name, safeName));
        const nowText = String(details?.time || '').trim() || new Date().toISOString();
        const record = {
            decision: decisionText,
            at: nowText,
            message: String(details?.message || '').trim(),
            source: 'wechat_honey_invite'
        };
        if (chat) {
            chat.honeyInviteState = record;
            if (decisionText === 'accepted') chat.injectHoneyHistoryEnabled = true;
        }
        if (contact?.id) {
            contact.honeyInviteState = record;
            if (decisionText === 'accepted') contact.injectHoneyHistoryEnabled = true;
        }
        this.saveData();
        return record;
    }

    /**
     * 🔥 懒加载：初始化时只加载轻量数据（聊天列表、联系人、用户信息）
     * 消息内容在进入聊天时才从单独的存储键加载
     */
    loadData() {
        try {
            const key = this.getStorageKey();
            let saved = this.storage.get(key, false);
            const isLobby = this._isLobbyMode();
            if ((!saved || String(saved).trim() === '') && isLobby) {
                const legacyKey = this.getStorageKey(null, { legacy: true });
                const legacySaved = this.storage.get(legacyKey, false);
                if (legacySaved && String(legacySaved).trim() !== '') {
                    saved = legacySaved;
                    this.storage.set(key, legacySaved, false);
                }
            }

            if (saved && saved.trim() !== '') {
                try {
                    const data = JSON.parse(saved);
                    const normalizedUserInfo = this._normalizeUserInfo(data.userInfo);

                    // 🔥 先构建 chats 数组（迁移需要用到）
                    const chats = this._normalizeChatList(data.chats || []);
                    this._applyGlobalChatBackgroundSync(chats, normalizedUserInfo);
                    const contacts = (Array.isArray(data.contacts) ? data.contacts : [])
                        .filter(contact => contact && typeof contact === 'object')
                        .map((contact) => {
                            const name = String(contact.name || contact.nickname || contact.remark || '').trim();
                            if (!name) return null;
                            Object.assign(contact, {
                                name,
                                remark: String(contact.remark || '').trim()
                            });
                            return contact;
                        })
                        .filter(Boolean);
                    this._syncSingleChatContactNames(chats, contacts);
                    chats.forEach((chat) => {
                        if (!chat || !chat.contactId) return;
                        const contact = contacts.find(item => item?.id === chat.contactId);
                        if (contact?.injectHoneyHistoryEnabled !== undefined) {
                            chat.injectHoneyHistoryEnabled = this._normalizeBooleanValue(contact.injectHoneyHistoryEnabled, false);
                        }
                    });
                    const legacyCustomEmojis = this._normalizeCustomEmojiList(data.customEmojis || []);
                    const globalCustomEmojis = this._loadGlobalCustomEmojis();
                    const mergedCustomEmojis = this._mergeCustomEmojiLists(globalCustomEmojis, legacyCustomEmojis);
                    const walletTransactions = this._normalizeWalletTransactions(data.walletTransactions || []);

                    // 🔥 迁移：把旧的会话级 customEmojis 合并到全局存储
                    if (!this._isSameCustomEmojiList(globalCustomEmojis, mergedCustomEmojis)) {
                        this._saveGlobalCustomEmojis(mergedCustomEmojis);
                    }

                    // 🔥 数据迁移：检查是否有旧格式的 messages 数据
                    if (data.messages && Object.keys(data.messages).length > 0) {
                        console.log('🔄 [数据迁移] 检测到旧格式数据，开始迁移消息到独立存储...');
                        this._migrateOldMessages(data.messages, chats);

                        // 🔥 迁移完成后，保存更新的基础数据（不含 messages，防止重复迁移）
                        const migratedData = {
                            userInfo: normalizedUserInfo,
                            chats: chats,  // 已更新 timestamp
                            contacts: contacts,
                            moments: data.moments || [],
                            contactGenderMap: data.contactGenderMap || {},
                            contactAvatarGroupMap: data.contactAvatarGroupMap || {},
                            contactAutoAvatarMap: data.contactAutoAvatarMap || {},
                            walletByChat: data.walletByChat || {},
                            walletTransactions,
                            honeyInviteLog: data.honeyInviteLog || []
                            // 🔥 不再包含 messages 字段
                        };
                        this.storage.set(key, JSON.stringify(migratedData), false);
                        console.log('✅ [数据迁移] 基础数据已更新保存');
                    }

                    // 兼容旧版：若还没有会话钱包映射，则把历史全局余额迁移为默认钱包
                    const walletByChat = data.walletByChat || {};
                    if (Object.keys(walletByChat).length === 0) {
                        const legacyBalance = data.userInfo?.walletBalance;
                        if (legacyBalance !== null && legacyBalance !== undefined && !isNaN(legacyBalance)) {
                            walletByChat[this.walletDefaultKey] = parseFloat(legacyBalance);
                        }
                    }

                    // 🔥 懒加载：不加载 messages，初始为空
                    return {
                        userInfo: normalizedUserInfo,
                        chats: chats,
                        contacts: contacts,
                        messages: {},  // 🔥 初始为空，按需从单独存储加载
                        moments: data.moments || [],
                        customEmojis: mergedCustomEmojis,
                        contactGenderMap: data.contactGenderMap || {},
                        contactAvatarGroupMap: data.contactAvatarGroupMap || {},
                        contactAutoAvatarMap: data.contactAutoAvatarMap || {},
                        walletByChat: walletByChat,
                        walletTransactions,
                        musicListening: data.musicListening || {},
                        honeyInviteLog: data.honeyInviteLog || []
                    };
                } catch (parseError) {
                    console.error('❌ JSON解析失败:', parseError.message);
                    this.storage.set(key, null, false);
                    console.warn('⚠️ 已清空损坏的数据，将创建新数据');
                }
            }
        } catch (e) {
            console.error('❌ 加载微信数据失败:', e);
        }

        const defaultUserInfo = this._normalizeUserInfo(null);
        this._applyGlobalChatBackgroundSync([], defaultUserInfo);
        return {
            userInfo: defaultUserInfo,
            chats: [],
            contacts: [],
            messages: {},
            moments: [],
            customEmojis: this._loadGlobalCustomEmojis(),
            contactGenderMap: {},
            contactAvatarGroupMap: {},
            contactAutoAvatarMap: {},
            walletByChat: {},
            walletTransactions: [],
            musicListening: {},
            /* [v4.149.0 · R21-X1] 阅读游标表：{ [chatId]: {chatId,lastReadFloor,lastReadStoryAt,lastReadWallAt} } */
            readCursors: {}
        };
    }
    /**
     * 🔥 数据迁移：将旧格式的 messages 迁移到独立存储
     * @param {Object} oldMessages - 旧格式的消息数据
     * @param {Array} chats - 聊天列表（用于更新 timestamp）
     */
    _migrateOldMessages(oldMessages, chats) {
        let migratedCount = 0;

        for (const chatId in oldMessages) {
            const messages = oldMessages[chatId];
            if (messages && messages.length > 0) {
                try {
                    const msgKey = this._getMessageKey(chatId);
                    this.storage.set(msgKey, JSON.stringify(messages), false);
                    migratedCount++;

                    // 🔥 修复 chat.timestamp：从最后一条消息获取
                    const chat = chats.find(c => c.id === chatId);
                    if (chat && !chat.timestamp) {
                        const lastMsg = messages[messages.length - 1];
                        chat.timestamp = lastMsg.timestamp || storyTsNow();
                        chat.date = lastMsg.date || chat.date || '';
                    }
                } catch (e) {
                    console.error(`❌ 迁移聊天 ${chatId} 消息失败:`, e);
                }
            }
        }

        console.log(`✅ [数据迁移] 已迁移 ${migratedCount} 个聊天的消息到独立存储`);
    }

    /**
     * 🔥 获取消息存储键（每个聊天单独存储）
     */
    _getMessageKey(chatId, context = null, { legacy = false } = {}) {
        const safeChatId = String(chatId || '').trim();
        if (!safeChatId) return `${this.messageKeyPrefix}_unknown`;
        if (legacy) return `${this.messageKeyPrefix}_${safeChatId}`;
        if (this._isLobbyMode(context)) {
            return `${this.lobbyGlobalMessageKeyPrefix}_${safeChatId}`;
        }
        return `${this.messageKeyPrefix}_${safeChatId}`;
    }

    /**
     * 🔥 获取运行时用户名字（优先取 SillyTavern 的 name1）
     */
    _getRuntimeUserName() {
        try {
            const context = (typeof SillyTavern !== 'undefined' && SillyTavern.getContext)
                ? SillyTavern.getContext()
                : null;
            const name = String(context?.name1 || '').trim();
            if (name) return name;
        } catch (e) {
            // ignore
        }
        return '我';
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

    _isLobbyMode(context = null) {
        const ctx = context || this._safeGetContext();
        const charName = String(ctx?.name2 || '').trim();
        if (/^SillyTavern System$/i.test(charName)) return true;
        const chatId = String(ctx?.chatMetadata?.file_name || ctx?.chatId || '').trim();
        if (chatId) return false;
        if (charName) return false;
        return true;
    }

    getOnlineModeStorageKey(context = null) {
        return this._isLobbyMode(context) ? 'phone_lobby_wechat_online_mode' : 'wechat_online_mode';
    }

    getOnlineOnlyModeStorageKey(context = null) {
        return this._isLobbyMode(context) ? 'phone_lobby_wechat_online_only_mode' : 'wechat_online_only_mode';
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

    _normalizeExactContactName(value = '') {
        return String(value || '')
            .trim()
            .replace(/\s+/g, '')
            .toLowerCase();
    }

    _getContactAliasValues(contact = {}) {
        const aliases = [];
        const seen = new Set();
        [contact?.name, contact?.nickname, contact?.remark].forEach((value) => {
            const alias = String(value || '').trim();
            const key = this._normalizeLookupName(alias);
            if (!alias || !key || seen.has(key)) return;
            seen.add(key);
            aliases.push(alias);
        });
        return aliases;
    }

    _contactMatchesAlias(contact, name, { loose = false } = {}) {
        const lookupKey = this._normalizeLookupName(name);
        if (!contact || !lookupKey) return false;
        const aliasKeys = this._getContactAliasValues(contact)
            .map(alias => this._normalizeLookupName(alias))
            .filter(Boolean);
        if (aliasKeys.includes(lookupKey)) return true;
        return loose && aliasKeys.some(key => key.includes(lookupKey) || lookupKey.includes(key));
    }

    findContactByAlias(name, { excludeContactId = '' } = {}) {
        const excludedId = String(excludeContactId || '').trim();
        return (this.data?.contacts || []).find(contact =>
            String(contact?.id || '').trim() !== excludedId
            && this._contactMatchesAlias(contact, name)
        ) || null;
    }

    findContactAliasConflict(names = [], { excludeContactId = '' } = {}) {
        const candidates = Array.isArray(names) ? names : [names];
        for (const name of candidates) {
            const matched = this.findContactByAlias(name, { excludeContactId });
            if (matched) return matched;
        }
        return null;
    }

    _syncSingleChatContactNames(chats = [], contacts = []) {
        let changed = false;
        (Array.isArray(chats) ? chats : []).forEach((chat) => {
            if (!chat || chat.type === 'group') return;
            const contact = (chat.contactId
                ? contacts.find(item => String(item?.id || '').trim() === String(chat.contactId || '').trim())
                : null)
                || contacts.find(item => this._contactMatchesAlias(item, chat.name));
            if (!contact) return;
            if (!chat.contactId && contact.id) {
                chat.contactId = contact.id;
                changed = true;
            }
            const nickname = String(contact.name || '').trim();
            if (nickname && chat.name !== nickname) {
                chat.name = nickname;
                changed = true;
            }
        });
        return changed;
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
                const memberNames = rawMembers
                    .map(member => String(member?.name || member?.avatar || member || '').trim())
                    .filter(Boolean);
                const id = this._normalizeLobbyId('group', group?.id || group?.name || name, index);
                if (seen.has(id)) return;
                seen.add(id);
                list.push({ id, name, members: memberNames });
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

    _buildLobbyLinkSelection(context = null) {
        const ctx = context || this._safeGetContext();
        const isLobby = this._isLobbyMode(ctx);
        if (!isLobby) return { isLobby: false, characters: [], groups: [] };

        const allCharacters = this._extractLobbyCharacters(ctx);
        const allGroups = this._extractLobbyGroups(ctx);
        const characterIds = this._parseIdList(this.storage.get(LOBBY_LINK_CHARACTER_IDS_KEY));
        const groupIds = this._parseIdList(this.storage.get(LOBBY_LINK_GROUP_IDS_KEY));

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
        const selection = lobbySelection || this._buildLobbyLinkSelection(this._safeGetContext());
        if (!selection?.isLobby) return [];
        return (selection.groups || [])
            .filter(item => String(item?.id || '').startsWith('group_persona:'))
            .map(item => {
                const members = Array.isArray(item?.members) ? item.members : [];
                return String(members[0] || item?.name || '').trim();
            })
            .filter(Boolean);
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
                    if (typeof item === 'string') {
                        return;
                    }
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
                        // In many ST builds, object value is persona text and key is avatar-id.
                        if (mappedName) {
                            pushProfile(mappedName, safeAvatarId, value);
                        } else {
                            const isLikelyDescription = /[\r\n]|[:：]/.test(value) || value.length > 30;
                            if (!isLikelyDescription) {
                                pushProfile(value, safeAvatarId, '');
                            }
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
        if (selectedName) {
            pushProfile(selectedName, selectedName, selectedDescription);
        }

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
        const description = this._truncateAiContextText(item?.description, 1000);
        const personality = this._truncateAiContextText(item?.personality, 600);
        const scenario = this._truncateAiContextText(item?.scenario, 600);
        const systemPrompt = this._truncateAiContextText(item?.systemPrompt, 600);

        if (description) lines.push(`  描述：${description}`);
        if (personality) lines.push(`  性格：${personality}`);
        if (scenario) lines.push(`  场景：${scenario}`);
        if (systemPrompt) lines.push(`  系统提示词：${systemPrompt}`);
        if (lines.length === 1) lines.push('  （暂无可用详情）');
        return lines.join('\n');
    }

    _truncateAiContextText(value, maxChars, suffix = '\n...[内容过长已截断]') {
        const text = String(value || '').trim();
        const limit = Math.max(0, Number.parseInt(maxChars, 10) || 0);
        if (!text || limit === 0) return '';
        if (text.length <= limit) return text;
        const safeSuffix = String(suffix || '').slice(0, limit);
        const headLength = Math.max(0, limit - safeSuffix.length);
        return `${text.slice(0, headLength).trimEnd()}${safeSuffix}`;
    }

    /**
     * 🔥 归一化用户信息：
     * - 首次默认昵称取 user 名
     * - 历史默认值“我”自动升级为当前 user 名
     * - 用户手动改过的昵称保持不变
     */
    _normalizeUserInfo(userInfo) {
        const normalized = {
            ...this._getDefaultUserInfo(),
            ...(userInfo || {})
        };

        const currentName = String(normalized.name || '').trim();
        if (!currentName || currentName === '我') {
            normalized.name = this._getRuntimeUserName();
        }

        normalized.ttsProvider = String(normalized.ttsProvider || '').trim();
        normalized.ttsVoice = String(normalized.ttsVoice || '').trim();
        const rawTtsVoices = (normalized.ttsVoices && typeof normalized.ttsVoices === 'object' && !Array.isArray(normalized.ttsVoices))
            ? normalized.ttsVoices
            : {};
        normalized.ttsVoices = Object.fromEntries(
            Object.entries(rawTtsVoices)
                .map(([provider, voice]) => [String(provider || '').trim(), String(voice || '').trim()])
                .filter(([provider, voice]) => provider && voice)
        );

        return normalized;
    }

    /**
     * 🔥 获取默认用户信息
     */
    _getDefaultUserInfo() {
        return {
            name: this._getRuntimeUserName(),
            wxid: 'wxid_' + Math.random().toString(36).substr(2, 9),
            avatar: '',
            signature: '',
            naiPromptTags: '',
            ttsProvider: '',
            ttsVoices: {},
            ttsVoice: '',
            chatCustomCss: '',
            coverImage: null,
            momentsBackground: null,
            walletBalance: null,
            globalChatBackground: null, // 🔥新增：存储全局聊天背景
            chatListBackground: null // 🔥新增：微信聊天列表背景
        };
    }
    
    getStorageKey(context = null, { legacy = false } = {}) {
        if (legacy) return this.storageKey;
        return this._isLobbyMode(context) ? this.lobbyGlobalStorageKey : this.storageKey;
    }

    _getCustomEmojiGlobalKey() {
        return this.customEmojiGlobalKey;
    }

    _buildLegacyEmojiId(emoji = {}) {
        const seed = `${String(emoji?.name || '').trim()}|${String(emoji?.image || '').trim()}`;
        let hash = 0;
        for (let i = 0; i < seed.length; i++) {
            hash = ((hash * 31) + seed.charCodeAt(i)) >>> 0;
        }
        return `emoji_legacy_${hash.toString(36)}`;
    }

    normalizeCustomEmojiImagePath(pathLike) {
        const raw = String(pathLike || '').trim();
        if (!raw) return '';
        if (/^(?:data:|blob:)/i.test(raw)) return raw;

        const managedAbsolute = raw.match(/^(?:https?:)?\/\/[^/]+(\/backgrounds\/phone_[^?#]+(?:[?#].*)?)$/i);
        if (managedAbsolute?.[1]) return managedAbsolute[1];
        if (/^backgrounds\/phone_[^?#]+/i.test(raw)) return `/${raw}`;
        if (/^phone_[\w-]+\.(?:png|jpe?g|gif|webp|avif|bmp|svg)(?:[?#].*)?$/i.test(raw)) {
            return `/backgrounds/${raw}`;
        }
        return raw;
    }

    _normalizeCustomEmojiList(list = []) {
        if (!Array.isArray(list)) return [];

        return list.map((emoji, index) => {
            const safeImage = this.normalizeCustomEmojiImagePath(emoji?.image);
            if (!safeImage) return null;

            const safeName = String(emoji?.name || '').trim() || `表情${index + 1}`;
            const safeDescription = String(emoji?.description || emoji?.name || '').trim() || safeName;
            const safeId = String(emoji?.id || '').trim() || this._buildLegacyEmojiId({ name: safeName, image: safeImage });
            const safeCreatedAt = String(emoji?.createdAt || '').trim() || '1970-01-01T00:00:00.000Z';

            return {
                ...emoji,
                id: safeId,
                name: safeName,
                description: safeDescription,
                image: safeImage,
                createdAt: safeCreatedAt
            };
        }).filter(Boolean);
    }

    _mergeCustomEmojiLists(primaryList = [], secondaryList = []) {
        const merged = [];
        const seenIds = new Set();
        const seenImages = new Set();

        const append = (emoji) => {
            const safeId = String(emoji?.id || '').trim();
            const safeImage = String(emoji?.image || '').trim();
            if (!safeImage) return;
            if (safeId && seenIds.has(safeId)) return;
            if (seenImages.has(safeImage)) return;

            if (safeId) seenIds.add(safeId);
            seenImages.add(safeImage);
            merged.push(emoji);
        };

        this._normalizeCustomEmojiList(primaryList).forEach(append);
        this._normalizeCustomEmojiList(secondaryList).forEach(append);
        return merged;
    }

    _isSameCustomEmojiList(a = [], b = []) {
        return JSON.stringify(a || []) === JSON.stringify(b || []);
    }

    _loadGlobalCustomEmojis() {
        const raw = this.storage.get(this._getCustomEmojiGlobalKey(), '[]');
        if (Array.isArray(raw)) {
            const normalized = this._normalizeCustomEmojiList(raw);
            if (!this._isSameCustomEmojiList(raw, normalized)) this._saveGlobalCustomEmojis(normalized);
            return normalized;
        }
        if (typeof raw !== 'string' || raw.trim() === '') {
            return [];
        }

        try {
            const parsed = JSON.parse(raw);
            const normalized = this._normalizeCustomEmojiList(parsed);
            if (!this._isSameCustomEmojiList(parsed, normalized)) this._saveGlobalCustomEmojis(normalized);
            return normalized;
        } catch (e) {
            console.warn('⚠️ [微信] 读取全局自定义表情失败:', e);
            return [];
        }
    }

    _saveGlobalCustomEmojis(list = []) {
        const normalized = this._normalizeCustomEmojiList(list);
        this.storage.set(this._getCustomEmojiGlobalKey(), JSON.stringify(normalized), false);
        return normalized;
    }

    _normalizeManagedBackgroundPath(pathLike) {
        const raw = String(pathLike || '').trim();
        if (!raw) return '';
        try {
            if (/^https?:\/\//i.test(raw)) {
                return new URL(raw).pathname.split('?')[0].split('#')[0];
            }
        } catch (e) { }
        return raw.split('?')[0].split('#')[0];
    }

    _collectManagedImagePathsFromValue(value, paths = new Set(), seen = new Set()) {
        if (value === null || value === undefined) return paths;

        if (typeof value === 'string') {
            const raw = value.trim();
            if (!raw) return paths;
            const direct = this._normalizeManagedBackgroundPath(raw);
            if (/^\/backgrounds\/phone_[^?#\s)）"'<>]+/i.test(direct)) {
                paths.add(direct);
            }
            const matches = raw.match(/\/backgrounds\/phone_[^?#\s)）"'<>]+/gi) || [];
            matches.forEach(match => {
                const normalized = this._normalizeManagedBackgroundPath(match);
                if (normalized) paths.add(normalized);
            });
            return paths;
        }

        if (typeof value !== 'object' || seen.has(value)) return paths;
        seen.add(value);

        if (Array.isArray(value)) {
            value.forEach(item => this._collectManagedImagePathsFromValue(item, paths, seen));
            return paths;
        }

        Object.values(value).forEach(item => this._collectManagedImagePathsFromValue(item, paths, seen));
        return paths;
    }

    _collectManagedImagePathsFromMessage(message, paths = new Set()) {
        if (!message || typeof message !== 'object') return paths;

        // 自定义表情虽然以 image 消息保存，但它的图片属于全局表情库，
        // 不能随着聊天记录清理而被物理删除。表情库只能由相册或表情管理明确清理。
        if (message.customEmojiId || message.customEmojiName || message.customEmojiDescription) {
            return paths;
        }

        const mediaFields = [
            message.generatedImageUrl,
            message.imageUrl,
            message.imageData,
            message.mediaUrl,
            message.fileUrl,
            message.url,
            message.src
        ];

        if (String(message.type || '').trim() === 'image') {
            mediaFields.push(message.content, message.image);
        }

        // 兼容早期没有 customEmoji* 标记的历史消息：按当前全局表情图片路径排除。
        const messagePaths = new Set();
        mediaFields.forEach(value => this._collectManagedImagePathsFromValue(value, messagePaths));
        const customEmojiPaths = new Set(
            (Array.isArray(this.data?.customEmojis) ? this.data.customEmojis : [])
                .map(emoji => this._normalizeManagedBackgroundPath(emoji?.image))
                .filter(Boolean)
        );
        messagePaths.forEach(path => {
            if (!customEmojiPaths.has(this._normalizeManagedBackgroundPath(path))) paths.add(path);
        });
        return paths;
    }

    _collectManagedImagePathsFromMessages(messages = []) {
        const list = Array.isArray(messages) ? messages : [messages];
        const paths = new Set();
        list.forEach(message => this._collectManagedImagePathsFromMessage(message, paths));
        return Array.from(paths);
    }

    _cleanupManagedImagesForDeletedMessages(messages = []) {
        const paths = this._collectManagedImagePathsFromMessages(messages);
        if (paths.length === 0) return;

        const imageManager = window.VirtualPhone?.imageManager;
        if (!imageManager?.deleteManagedBackgroundByPath) return;

        const runCleanup = () => {
            paths.forEach(path => {
                imageManager.deleteManagedBackgroundByPath(path, {
                    quiet: true,
                    skipIfReferenced: true
                }).catch((e) => {
                    console.warn('⚠️ [微信数据] 清理消息图片文件失败:', path, e);
                });
            });
        };

        if (typeof queueMicrotask === 'function') {
            queueMicrotask(runCleanup);
        } else {
            Promise.resolve().then(runCleanup);
        }
    }

    _loadMessagesForChatIds(chatIds = []) {
        if (!Array.isArray(chatIds) || chatIds.length === 0) return;
        chatIds.forEach(chatId => {
            if (chatId) this.getMessages(chatId);
        });
    }
    
    async saveData() {
        try {
            // 🔥 验证数据有效性
            if (!this.data) {
                console.error('❌ 无效的数据，无法保存');
                return;
            }

            // 🔥 1. 保存基础数据（不含消息内容）
            const baseData = {
                userInfo: this.data.userInfo,
                chats: this.data.chats,
                contacts: this.data.contacts,
                moments: this.data.moments,
                contactGenderMap: this.data.contactGenderMap || {},
                contactAvatarGroupMap: this.data.contactAvatarGroupMap || {},
                contactAutoAvatarMap: this.data.contactAutoAvatarMap || {},
                walletByChat: this.data.walletByChat || {},
                walletTransactions: this.data.walletTransactions || [],
                musicListening: this.data.musicListening || {},
                honeyInviteLog: this.data.honeyInviteLog || [],
                /* [v4.149.0 · R21-X1] 阅读游标随主数据落盘（不含消息内容，与 chats 同级）。 */
                readCursors: this.data.readCursors || {}
                // 🔥 messages 不再保存到主数据中
            };

            const key = this.getStorageKey();
            const jsonStr = JSON.stringify(baseData);

            if (!jsonStr || jsonStr === 'null' || jsonStr === 'undefined') {
                console.error('❌ JSON序列化失败:', jsonStr);
                return;
            }

            await this.storage.set(key, jsonStr, false);

            // 🔥 2. 保存已修改的消息（每个聊天单独存储）
            for (const chatId in this._messagesDirty) {
                if (this._messagesDirty[chatId]) {
                    this._saveMessages(chatId);
                    this._messagesDirty[chatId] = false;
                }
            }
            return true;
        } catch (e) {
            console.error('❌ 保存微信数据失败:', e);
            /* [R29-WX4] 失败必须**如实返回 false**：撤回 / 群设置这些调用方要据此决定
             *   回滚，原来这里恒返回 undefined，于是「保存失败」和「保存成功」在调用侧
             *   长得一模一样 —— 谁也判不出该不该回滚。 */
            return false;
        }
    }

    /**
     * 🗑️ 彻底重置微信数据（清空当前角色的所有微信内容）
     * 会删除独立存储的 wechat_msg_xxx 消息键，防止幽灵数据残留
     */
    resetAllData() {
        // 1. 删除每个聊天的独立消息存储键
        const chatIds = Array.isArray(this.data.chats) ? this.data.chats.map(c => c.id) : [];
        this._loadMessagesForChatIds(chatIds);
        const deletedMessages = Object.values(this.data.messages || {}).flatMap(messages => Array.isArray(messages) ? messages : []);
        this._removeMessageStoresByChatIds(chatIds);
        this.globalSocialStore?.removeAllAppContacts?.('wechat');
        this._clearLinkedHoneyFriendsForWechatReset();

        // 2. 清空内存中的懒加载标记
        this._messagesLoaded = {};
        this._messagesDirty = {};

        // 3. 重置内存数据为出厂状态
        this.data = {
            userInfo: this._getDefaultUserInfo(),
            chats: [],
            contacts: [],
            messages: {},
            moments: [],
            // 全清微信数据也保留全局自定义表情；图片资产统一由相册 App 管理。
            customEmojis: this._loadGlobalCustomEmojis(),
            contactGenderMap: {},
            contactAvatarGroupMap: {},
            contactAutoAvatarMap: {},
            walletByChat: {},
            walletTransactions: [],
            musicListening: {},
            readCursors: {}
        };

        this._cleanupManagedImagesForDeletedMessages(deletedMessages);

        // 4. 保存重置后的空数据
        this.saveData();

        // 5. 触发 chatMetadata 立即持久化
        this._flushChatMetadata();
    }

    // 🧹 清理全部聊天数据（保留联系人/朋友圈）
    clearAllChatData() {
        const chatIds = Array.isArray(this.data.chats) ? this.data.chats.map(c => c.id) : [];
        this._loadMessagesForChatIds(chatIds);
        const deletedMessages = Object.values(this.data.messages || {}).flatMap(messages => Array.isArray(messages) ? messages : []);
        this._removeMessageStoresByChatIds(chatIds);

        this.data.chats = [];
        this.data.messages = {};
        this.data.walletByChat = {};
        this.data.walletTransactions = [];
        this._messagesLoaded = {};
        this._messagesDirty = {};

        window.VirtualPhone?.timeManager?.resetTime();
        this._cleanupManagedImagesForDeletedMessages(deletedMessages);
        this.saveData();
        this._flushChatMetadata();
    }

    clearContactsAndGroupsForSmartLoad() {
        const chatIds = Array.isArray(this.data.chats) ? this.data.chats.map(c => c.id) : [];
        this._loadMessagesForChatIds(chatIds);
        const deletedMessages = Object.values(this.data.messages || {}).flatMap(messages => Array.isArray(messages) ? messages : []);
        this._removeMessageStoresByChatIds(chatIds);
        this.globalSocialStore?.removeAllAppContacts?.('wechat');
        this._clearLinkedHoneyFriendsForWechatReset();

        this.data.contacts = [];
        this.data.chats = [];
        this.data.messages = {};
        this.data.contactGenderMap = {};
        this.data.contactAvatarGroupMap = {};
        this.data.contactAutoAvatarMap = {};
        this.data.walletByChat = {};
        this.data.walletTransactions = [];
        this.data.musicListening = {};
        this.data.honeyInviteLog = [];
        this._messagesLoaded = {};
        this._messagesDirty = {};

        this._cleanupManagedImagesForDeletedMessages(deletedMessages);
        this.saveData();
        this._flushChatMetadata();
        return true;
    }

    // 🧹 清理朋友圈数据（仅朋友圈内容）
    clearMomentsData() {
        this.data.moments = [];
        this.saveData();
    }

    _removeMessageStoresByChatIds(chatIds = []) {
        if (!Array.isArray(chatIds) || chatIds.length === 0) return;

        const chatStore = this.storage._getChatMetadataStore?.();
        chatIds.forEach(chatId => {
            if (!chatId) return;
            const msgKey = this._getMessageKey(chatId);

            if (chatStore && chatStore[msgKey] !== undefined) {
                delete chatStore[msgKey];
            }

            try {
                this.storage.set(msgKey, null, false);
            } catch (e) {
                // ignore
            }

            try {
                const legacyKey = `${this.storage.storageKey}_${this.storage.getStorageKey(msgKey)}`;
                localStorage.removeItem(legacyKey);
            } catch (e) {
                // ignore
            }

            delete this._messagesLoaded[chatId];
            delete this._messagesDirty[chatId];
        });
    }

    _flushChatMetadata() {
        if (this.storage._saveChatTimer) {
            clearTimeout(this.storage._saveChatTimer);
        }
        const context = this.storage.getContext();
        if (context && typeof context.saveChat === 'function') {
            context.saveChat();
        }
    }

    _getSillyTavernPersonaAvatar() {
        try {
            // 根据酒馆的 DOM 结构，精准抓取当前选中的 Persona 头像
            const selectedAvatarEl = document.querySelector('#user_avatar_block .avatar-container.selected img');
            if (selectedAvatarEl && selectedAvatarEl.src) {
                return selectedAvatarEl.src;
            }
            // 兜底抓取：部分酒馆主题的顶部快捷栏头像
            const topBarAvatar = document.querySelector('#rm_button_panel_persona img');
            if (topBarAvatar && topBarAvatar.src) {
                return topBarAvatar.src;
            }
        } catch (e) {
            console.warn('[微信数据] 获取默认Persona头像失败:', e);
        }
        return '';
    }

    getUserInfo() {
        const info = this.data.userInfo;
        const globalChatBackgroundState = this._getGlobalChatBackgroundState();
        const withGlobalChatBackground = globalChatBackgroundState.exists
            && globalChatBackgroundState.background !== (info.globalChatBackground || null)
            ? { ...info, globalChatBackground: globalChatBackgroundState.background }
            : info;
        const globalChatListBackground = this.getChatListBackground();
        const withGlobalBg = globalChatListBackground === (withGlobalChatBackground.chatListBackground || '')
            ? withGlobalChatBackground
            : { ...withGlobalChatBackground, chatListBackground: globalChatListBackground };
        // 如果用户没有手动上传过自定义头像，则动态抓取酒馆默认的 Persona 头像
        if (!withGlobalBg.avatar || withGlobalBg.avatar.trim() === '') {
            const stAvatar = this._getSillyTavernPersonaAvatar();
            if (stAvatar) {
                // 返回一个包含了默认头像的拷贝，绝不污染原始数据库
                return { ...withGlobalBg, avatar: stAvatar };
            }
        }
        return withGlobalBg;
    }

    _normalizeWalletTransactions(records = []) {
        if (!Array.isArray(records)) return [];
        const allowedTypes = new Set(['transfer', 'redpacket', 'honey', 'shopping', 'other']);
        const seenIds = new Set();
        return records.map((record, index) => {
            if (!record || typeof record !== 'object') return null;
            const delta = Number.parseFloat(record.delta);
            if (!Number.isFinite(delta) || Math.abs(delta) < 0.000001) return null;
            let id = String(record.id || '').trim();
            if (!id || seenIds.has(id)) id = `wallet_tx_recovered_${index}_${Date.now().toString(36)}`;
            seenIds.add(id);
            const timestamp = Number(record.timestamp);
            const realTimestamp = Number(record.realTimestamp);
            const tavernMessageIndex = Number(record.tavernMessageIndex);
            return {
                ...record,
                id,
                delta: Math.round(delta * 100) / 100,
                amount: Math.abs(Math.round(delta * 100) / 100),
                type: allowedTypes.has(String(record.type || '')) ? String(record.type) : 'other',
                title: String(record.title || (delta > 0 ? '零钱收入' : '零钱支出')).trim(),
                detail: String(record.detail || '').trim(),
                source: String(record.source || record.sourceApp || 'wechat').trim() || 'wechat',
                sourceApp: String(record.sourceApp || record.source || 'wechat').trim() || 'wechat',
                chatId: String(record.chatId || '').trim(),
                referenceId: String(record.referenceId || '').trim(),
                messageId: String(record.messageId || '').trim(),
                walletKey: String(record.walletKey || this.walletDefaultKey).trim() || this.walletDefaultKey,
                date: String(record.date || '').trim(),
                time: String(record.time || '').trim(),
                timestamp: Number.isFinite(timestamp) && timestamp > 0 ? timestamp : 0,
                realTimestamp: Number.isFinite(realTimestamp) && realTimestamp > 0 ? realTimestamp : Date.now(),
                fromMainChatTag: record.fromMainChatTag === true,
                tavernMessageIndex: Number.isFinite(tavernMessageIndex) ? tavernMessageIndex : undefined,
                affectsBalance: record.affectsBalance !== false
            };
        }).filter(Boolean);
    }

    _findWalletTransactionDuplicate(meta = {}) {
        if (!meta || typeof meta !== 'object') return null;
        const records = Array.isArray(this.data.walletTransactions) ? this.data.walletTransactions : [];
        const referenceId = String(meta.referenceId || '').trim();
        const id = String(meta.id || '').trim();
        if (referenceId) return records.find(record => String(record?.referenceId || '') === referenceId) || null;
        if (id) return records.find(record => String(record?.id || '') === id) || null;
        return null;
    }

    _appendWalletTransaction(delta, meta = {}, balanceState = {}) {
        if (!this.data.walletTransactions) this.data.walletTransactions = [];
        const parsedDelta = Number.parseFloat(delta);
        if (!Number.isFinite(parsedDelta) || Math.abs(parsedDelta) < 0.000001) return null;
        const duplicate = this._findWalletTransactionDuplicate(meta);
        if (duplicate) return duplicate;

        const storyTime = this._getStoryTimeFallback();
        const timestamp = Number(meta.timestamp);
        const tavernMessageIndex = Number(meta.tavernMessageIndex);
        const safeDelta = Math.round(parsedDelta * 100) / 100;
        const record = {
            id: String(meta.id || '').trim() || `wallet_tx_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
            delta: safeDelta,
            amount: Math.abs(safeDelta),
            type: ['transfer', 'redpacket', 'honey', 'shopping', 'other'].includes(String(meta.type || '')) ? String(meta.type) : 'other',
            title: String(meta.title || (safeDelta > 0 ? '零钱收入' : '零钱支出')).trim(),
            detail: String(meta.detail || '').trim(),
            source: String(meta.source || meta.sourceApp || 'wechat').trim() || 'wechat',
            sourceApp: String(meta.sourceApp || meta.source || 'wechat').trim() || 'wechat',
            chatId: String(meta.chatId || '').trim(),
            counterparty: String(meta.counterparty || '').trim(),
            referenceId: String(meta.referenceId || '').trim(),
            messageId: String(meta.messageId || '').trim(),
            walletKey: String(balanceState.walletKey || meta.walletKey || this.walletDefaultKey).trim() || this.walletDefaultKey,
            date: String(meta.date || storyTime.date || '').trim(),
            time: String(meta.time || storyTime.time || '').trim(),
            weekday: String(meta.weekday || storyTime.weekday || '').trim(),
            /* [v4.106.0 · R13-O4] `timestamp` 是用户看见的「这笔钱什么时候转的」⇒ 剧情钟；
             *   读不到剧情时刻就**留 null**（`storyTsOf` 的强口径会把 null 读回 null，
             *   界面如实显示「时间未知」），不再拿墙钟冒充 —— 冒充的后果是账本上出现
             *   「2044 年剧情里有一笔 2026 年的转账」，而且没人能看出这是冒充的。
             *   `realTimestamp` 仍是墙钟（审计用：这笔流水是哪次生成写下的）。 */
            timestamp: Number.isFinite(timestamp) && timestamp > 0
                ? timestamp
                : storyTsOf({ timestamp: storyTime.timestamp }),
            realTimestamp: Number(meta.realTimestamp) || stampPair(typeof window === 'undefined' ? null : window).wallAt,
            /* [v3.12.0] 取数走唯一实现：`null` 经 `Number` 是 0，于是「这笔转账没记余额」
             *  会被写成 `balanceBefore: 0` —— 流水一旦落盘就再也分不出「余额是 0」还是「没记」。 */
            balanceBefore: numOrNull(balanceState.balanceBefore),
            balanceAfter: numOrNull(balanceState.balanceAfter),
            affectsBalance: balanceState.affectsBalance === true,
            fromMainChatTag: meta.fromMainChatTag === true,
            tavernMessageIndex: Number.isFinite(tavernMessageIndex) ? tavernMessageIndex : undefined,
            batchId: String(meta.batchId || '').trim()
        };
        this.data.walletTransactions.push(record);
        return record;
    }

    getWalletTransactions() {
        if (!Array.isArray(this.data.walletTransactions)) this.data.walletTransactions = [];
        return [...this.data.walletTransactions].sort((a, b) => {
            const aTime = Number(a?.timestamp || a?.realTimestamp || 0);
            const bTime = Number(b?.timestamp || b?.realTimestamp || 0);
            if (bTime !== aTime) return bTime - aTime;
            return Number(b?.realTimestamp || 0) - Number(a?.realTimestamp || 0);
        });
    }

    recordWalletTransaction(delta, meta = {}) {
        const duplicate = this._findWalletTransactionDuplicate(meta);
        if (duplicate) return duplicate;
        const record = this._appendWalletTransaction(delta, meta, { affectsBalance: false });
        if (record) this.saveData();
        return record;
    }

    _removeWalletTransactionsForChat(chatId) {
        const safeChatId = String(chatId || '').trim();
        if (!safeChatId || !Array.isArray(this.data.walletTransactions)) return false;
        const originalLength = this.data.walletTransactions.length;
        this.data.walletTransactions = this.data.walletTransactions.filter(record => String(record?.chatId || '') !== safeChatId);
        return this.data.walletTransactions.length !== originalLength;
    }

    _rollbackWalletTransactions(predicate) {
        if (!Array.isArray(this.data.walletTransactions) || typeof predicate !== 'function') return false;
        const removed = this.data.walletTransactions.filter(predicate);
        if (removed.length === 0) return false;
        this.data.walletTransactions = this.data.walletTransactions.filter(record => !predicate(record));

        const reversedByWallet = new Map();
        removed.forEach(record => {
            if (record?.affectsBalance !== true) return;
            const key = String(record.walletKey || this.walletDefaultKey);
            reversedByWallet.set(key, (reversedByWallet.get(key) || 0) + Number(record.delta || 0));
        });
        reversedByWallet.forEach((delta, key) => {
            const current = Number(this.data.walletByChat?.[key]);
            if (!Number.isFinite(current)) return;
            this.data.walletByChat[key] = Math.max(0, Math.round((current - delta) * 100) / 100);
        });
        return true;
    }

    getWalletBalance(chatId = null) {
        if (!this.data.walletByChat) this.data.walletByChat = {};
        const key = chatId || this.walletDefaultKey;
        let balance = this.data.walletByChat[key];

        // chatId 没有独立钱包时，回落到默认钱包（仅读取，不写入）
        if (balance === undefined && chatId) {
            balance = this.data.walletByChat[this.walletDefaultKey];
        }
        return balance === undefined ? null : balance;
    }

    spendWalletBalance(amount, chatId = null, transaction = null) {
        const parsedAmount = Number.parseFloat(amount);
        const spendAmount = Number.isFinite(parsedAmount) ? Math.round(parsedAmount * 100) / 100 : 0;
        const rawBalance = this.getWalletBalance(chatId);
        const parsedBalance = Number.parseFloat(rawBalance);
        const balanceBefore = Number.isFinite(parsedBalance) && parsedBalance > 0
            ? Math.round(parsedBalance * 100) / 100
            : 0;

        if (spendAmount <= 0) {
            return { success: false, balanceBefore, balanceAfter: balanceBefore, reason: 'invalid_amount' };
        }
        if (balanceBefore < spendAmount) {
            return { success: false, balanceBefore, balanceAfter: balanceBefore, reason: 'insufficient_balance' };
        }

        const expectedBalance = Math.round((balanceBefore - spendAmount) * 100) / 100;
        const updatedBalance = Number.parseFloat(this.updateWalletBalance(-spendAmount, chatId, transaction));
        const balanceAfter = Number.isFinite(updatedBalance) ? Math.round(updatedBalance * 100) / 100 : balanceBefore;
        const success = Math.abs(balanceAfter - expectedBalance) < 0.001;
        return {
            success,
            balanceBefore,
            balanceAfter,
            reason: success ? '' : 'deduction_failed'
        };
    }

    // 设置钱包金额（初始化用）
    setWalletBalance(amount, chatId = null) {
        if (!this.data.walletByChat) this.data.walletByChat = {};
        const key = chatId || this.walletDefaultKey;
        this.data.walletByChat[key] = parseFloat(amount);
        this.saveData();
    }

    // 重新评估资产时，以新余额重新开始并永久清空全部零钱流水
    async resetWalletBalance(amount) {
        const normalizedAmount = Number.parseFloat(amount);
        if (!Number.isFinite(normalizedAmount) || normalizedAmount < 0) {
            throw new Error('重置的零钱金额无效');
        }

        this.data.walletByChat = {
            [this.walletDefaultKey]: normalizedAmount
        };
        this.data.walletTransactions = [];
        if (this.data.userInfo) this.data.userInfo.walletBalance = null;
        await this.saveData();
        return normalizedAmount;
    }

    // 变更钱包金额（收发红包/转账用，传入正数加钱，负数扣钱）
    updateWalletBalance(delta, chatId = null, transaction = null) {
        if (!this.data.walletByChat) this.data.walletByChat = {};
        const key = chatId || this.walletDefaultKey;
        const parsedDelta = Number.parseFloat(delta);
        if (!Number.isFinite(parsedDelta)) return this.getWalletBalance(chatId);
        if (transaction && this._findWalletTransactionDuplicate(transaction)) {
            return this.getWalletBalance(chatId);
        }
        let current = this.data.walletByChat[key];

        // chatId 首次使用时，若存在默认钱包则继承默认值
        if ((current === null || current === undefined) && chatId) {
            const inherited = this.data.walletByChat[this.walletDefaultKey];
            if (inherited !== null && inherited !== undefined && !isNaN(inherited)) {
                current = parseFloat(inherited);
            }
        }

        if (current === null || current === undefined || isNaN(current)) {
            current = 0; // 如果没初始化就强行收发，默认从0开始算
        }

        const balanceBefore = Number(current);
        const balanceAfter = Math.max(0, Math.round((balanceBefore + parsedDelta) * 100) / 100);
        this.data.walletByChat[key] = balanceAfter;
        if (transaction) {
            this._appendWalletTransaction(balanceAfter - balanceBefore, transaction, {
                affectsBalance: true,
                balanceBefore,
                balanceAfter,
                walletKey: key
            });
        }
        this.saveData();
        return balanceAfter;
    }
    
    updateUserInfo(info) {
        Object.assign(this.data.userInfo, info);
        this.saveData();
    }

    _normalizeChatBackground(background) {
        return String(background || '').trim() || null;
    }

    _normalizeGlobalChatBackgroundState(rawState) {
        if (rawState === undefined || rawState === null || rawState === '') {
            return {
                exists: false,
                background: null,
                syncedBackground: null,
                syncRevision: 0
            };
        }

        let parsed = rawState;
        if (typeof rawState === 'string') {
            const trimmed = rawState.trim();
            if (!trimmed) {
                return {
                    exists: false,
                    background: null,
                    syncedBackground: null,
                    syncRevision: 0
                };
            }
            try {
                parsed = JSON.parse(trimmed);
            } catch (e) {
                parsed = trimmed;
            }
        }

        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
            return {
                exists: true,
                background: this._normalizeChatBackground(parsed),
                syncedBackground: null,
                syncRevision: 0
            };
        }

        const syncRevision = Math.max(0, Number(parsed.syncRevision || parsed.revision || 0) || 0);
        const background = this._normalizeChatBackground(
            Object.prototype.hasOwnProperty.call(parsed, 'background')
                ? parsed.background
                : parsed.defaultBackground
        );
        const syncedBackground = this._normalizeChatBackground(
            Object.prototype.hasOwnProperty.call(parsed, 'syncedBackground')
                ? parsed.syncedBackground
                : (syncRevision > 0 ? background : null)
        );

        return {
            exists: true,
            background,
            syncedBackground,
            syncRevision
        };
    }

    _getGlobalChatBackgroundState() {
        return this._normalizeGlobalChatBackgroundState(
            this.storage?.get?.(GLOBAL_WECHAT_CHAT_BACKGROUND_KEY, undefined)
        );
    }

    _saveGlobalChatBackgroundState(background, { syncAll = false } = {}) {
        const current = this._getGlobalChatBackgroundState();
        const nextBackground = this._normalizeChatBackground(background);
        const nextState = {
            background: nextBackground,
            syncedBackground: syncAll ? nextBackground : current.syncedBackground,
            syncRevision: syncAll
                ? Math.max(Date.now(), current.syncRevision + 1)
                : current.syncRevision
        };
        this.storage?.set?.(GLOBAL_WECHAT_CHAT_BACKGROUND_KEY, nextState);
        return { exists: true, ...nextState };
    }

    _applyGlobalChatBackgroundSync(chats, userInfo) {
        const state = this._getGlobalChatBackgroundState();
        if (!state.exists) return false;

        userInfo.globalChatBackground = state.background;
        if (state.syncRevision <= 0 || !Array.isArray(chats)) return false;

        let changed = false;
        chats.forEach((chat) => {
            if (!chat || typeof chat !== 'object') return;
            const appliedRevision = Math.max(0, Number(chat.globalChatBackgroundSyncRevision || 0) || 0);
            if (appliedRevision === state.syncRevision) return;
            chat.background = state.syncedBackground;
            chat.globalChatBackgroundSyncRevision = state.syncRevision;
            changed = true;
        });
        return changed;
    }

    getGlobalChatBackground() {
        const state = this._getGlobalChatBackgroundState();
        if (state.exists) return state.background;
        return this._normalizeChatBackground(this.data.userInfo?.globalChatBackground);
    }

    _getGlobalChatBackgroundSyncRevision() {
        return this._getGlobalChatBackgroundState().syncRevision;
    }

    _getInitialChatBackground(background = null) {
        return this._normalizeChatBackground(background)
            || this.getGlobalChatBackground();
    }

    // 🔥 新增：设置全局聊天背景
    setGlobalChatBackground(background) {
        const state = this._saveGlobalChatBackgroundState(background);
        this.data.userInfo.globalChatBackground = state.background;
        this.saveData();
    }

    setAllChatBackgrounds(background) {
        const next = this._normalizeChatBackground(background);
        const state = this._saveGlobalChatBackgroundState(next, { syncAll: true });
        const chats = this._normalizeChatList(this.data?.chats || []);
        chats.forEach((chat) => {
            chat.background = next;
            chat.globalChatBackgroundSyncRevision = state.syncRevision;
        });
        this.data.chats = chats;
        this.data.userInfo.globalChatBackground = next;
        this.saveData();
        return { background: next, chatCount: chats.length };
    }

    // 🔥 新增：设置微信聊天列表背景
    setChatListBackground(background) {
        const next = String(background || '').trim() || null;
        this.data.userInfo.chatListBackground = next;
        if (next) {
            this.storage?.set?.(GLOBAL_WECHAT_CHATLIST_BACKGROUND_KEY, next);
        } else {
            this.storage?.set?.(GLOBAL_WECHAT_CHATLIST_BACKGROUND_KEY, GLOBAL_WECHAT_CHATLIST_BACKGROUND_NONE);
        }
        this.saveData();
    }

    getChatListBackground() {
        const rawGlobalBg = this.storage?.get?.(GLOBAL_WECHAT_CHATLIST_BACKGROUND_KEY, undefined);
        if (rawGlobalBg !== undefined && rawGlobalBg !== null) {
            const globalBg = String(rawGlobalBg || '').trim();
            if (globalBg === GLOBAL_WECHAT_CHATLIST_BACKGROUND_NONE) return '';
            return globalBg;
        }
        return String(this.data.userInfo?.chatListBackground || '').trim();
    }

    getMusicListening(chatId) {
        const safeChatId = String(chatId || '').trim();
        if (!safeChatId) return null;
        const sessions = this.data.musicListening || {};
        const session = sessions[safeChatId];
        return session && session.active !== false ? session : null;
    }

    startMusicListening(chatId, contact = {}, snapshot = {}) {
        const safeChatId = String(chatId || '').trim();
        if (!safeChatId) return null;
        if (!this.data.musicListening || typeof this.data.musicListening !== 'object') {
            this.data.musicListening = {};
        }

        const userInfo = this.getUserInfo();
        const userAvatar = String(userInfo?.avatar || '').trim();
        let contactAvatar = String(contact?.avatar || '').trim();
        if (contactAvatar && userAvatar && contactAvatar === userAvatar) {
            contactAvatar = String(
                this.getContactAutoAvatar?.(contact?.id)
                || this.getContactAutoAvatar?.(contact?.name)
                || ''
            ).trim();
        }
        const session = {
            active: true,
            chatId: safeChatId,
            contactId: String(contact?.id || '').trim(),
            contactName: String(contact?.name || '').trim(),
            contactAvatar,
            userName: String(userInfo?.name || '我').trim(),
            userAvatar,
            startedAt: Date.now(),
            sourceMessageId: String(snapshot?.sourceMessageId || '').trim(),
            songName: String(snapshot?.songName || '').trim(),
            artist: String(snapshot?.artist || '').trim(),
            cover: String(snapshot?.cover || '').trim()
        };

        this.data.musicListening[safeChatId] = session;
        this.saveData();
        return session;
    }

    stopMusicListening(chatId) {
        const safeChatId = String(chatId || '').trim();
        if (!safeChatId || !this.data.musicListening) return false;
        if (!this.data.musicListening[safeChatId]) return false;
        this.data.musicListening[safeChatId].active = false;
        this.saveData();
        return true;
    }

    endMusicListening(chatId, options = {}) {
        const safeChatId = String(chatId || '').trim();
        if (!safeChatId) return false;

        const stopped = this.stopMusicListening(safeChatId);
        const messages = this.getMessages(safeChatId);
        if (!Array.isArray(messages) || messages.length === 0) return stopped;

        let changed = false;
        let latestChangedIndex = -1;
        for (let i = messages.length - 1; i >= 0; i--) {
            const msg = messages[i];
            if (msg?.type !== 'music_listen' && !(msg?.type === 'music_invite' && ['accepted', 'ended', 'cancelled'].includes(String(msg?.musicInviteStatus || '').trim()))) continue;
            const isInvite = msg?.type === 'music_invite';
            messages[i] = {
                ...msg,
                ...(isInvite ? { musicInviteStatus: 'ended' } : { musicListenStatus: 'ended' }),
                musicListenEndedAt: Date.now(),
                musicListenEndReason: String(options.reason || '').trim(),
                content: String(options.content || '已结束一起听歌').trim() || '已结束一起听歌'
            };
            changed = true;
            if (latestChangedIndex < 0) latestChangedIndex = i;
        }

        if (changed) {
            const chat = this.getChat(safeChatId);
            if (chat && latestChangedIndex === messages.length - 1) {
                chat.lastMessage = this.getMessagePreview(messages[latestChangedIndex]);
                chat.time = messages[latestChangedIndex].time || chat.time || '';
                chat.date = messages[latestChangedIndex].date || '';
                chat.timestamp = messages[latestChangedIndex].timestamp || chat.timestamp || storyTsNow();
            }

            this._messagesLoaded[safeChatId] = true;
            this._messagesDirty[safeChatId] = true;
            this._saveMessages(safeChatId);
            this.saveData();
            return true;
        }

        return stopped;
    }
    
    getChatList() {
        // 🔥 按时间排序：最新消息的聊天在最前面
        // 使用 chat.timestamp，不读取消息（保持懒加载）
        const chats = this._normalizeChatList(this.data?.chats || []);
        const identityChanged = this._syncSingleChatContactNames(chats, this.data?.contacts || []);
        if (identityChanged || chats.length !== (Array.isArray(this.data?.chats) ? this.data.chats.length : 0)) {
            this.data.chats = chats;
            this.saveData();
        }
        /* [v4.157.0 · R22-X1] 置顶排序唯一实现收口到 config/pin-top.js 桥。
         *   置顶集合与时刻仍在本层存（chat.pinnedAt），桥只回答「按什么顺序排」；
         *   未置顶者按最后消息时间降序，置顶者按置顶时刻正序（与旧行为一致），
         *   排序数据由桥统一给出，App 层不再自拼第二份比较器。 */
        const _r22Pins = chats
            .filter((c) => Number(c.pinnedAt || 0) > 0)
            .map((c) => ({ chatId: c.id, pinnedAt: Number(c.pinnedAt) }));
        const _r22Ordered = _r22OrderChats(chats, _r22Pins);
        const _r22PinnedIds = new Set(_r22Ordered.chats.slice(0, _r22Ordered.pinnedCount).map((c) => String(c.id)));
        const _r22Rest = [...chats]
            .filter((c) => !_r22PinnedIds.has(String(c.id)))
            .sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
        return _r22Ordered.chats.slice(0, _r22Ordered.pinnedCount).concat(_r22Rest);
    }

    setChatPinned(chatId, pinned = true) {
        const chat = this.getChat(chatId);
        if (!chat) return false;
        const isPinned = !!pinned;
        if (isPinned && !(Number(chat.pinnedAt || 0) > 0)) {
            chat.pinnedAt = Date.now();
        } else if (!isPinned) {
            chat.pinnedAt = 0;
        }
        this.saveData();
        return true;
    }
    
    getChat(chatId) {
        const safeChatId = String(chatId || '').trim();
        if (!safeChatId) return null;
        return this._normalizeChatList(this.data?.chats || []).find(c => String(c.id || '') === safeChatId) || null;
    }
    /* ══════ [v4.149.0 · R21-X1] 阅读游标：三个入口，判定逻辑全在 chat-read-cursor.js ══════ */
    /**
     * 落一次读进度（打开会话时调用）。楼层 = 当前消息数 - 1（最后一条的下标）。
     * 剧情钟经 stampPair 取（可能 null：读不到如实存 null，判定面会退到楼层兜底）；
     * 墙钟只进 lastReadWallAt（机器记账用），判定面永远碰不到它。
     */
    markChatRead(chatId) {
        const safeChatId = String(chatId || '').trim();
        if (!safeChatId) return false;
        const messages = this.getMessages(safeChatId);
        const floor = (Array.isArray(messages) ? messages.length : 0) - 1;
        if (floor < 0) return false;
        const stamp = stampPair(typeof window === 'undefined' ? null : window);
        const next = markRead(this.data.readCursors || {}, safeChatId, {
            floor,
            storyAt: stamp.storyAt,
            wallAt: stamp.wallAt
        });
        if (next === this.data.readCursors) return false; /* 没前进就不写盘。 */
        this.data.readCursors = next;
        return true;
    }
    /** 读一个会话的游标（坏 / 无 ⇒ null，调用方据此落 no-cursor）。
     *  消费面：`_cursorBadgeHtml` 的 no-cursor 分支（角标只在 behind 态亮，但必须先读游标判态）
     *  与判据 B 组的持久化往返对账。 */
    getChatReadCursor(chatId) {
        return readCursorOf(this.data.readCursors || {}, chatId);
    }
    /**
     * 未读判定转发（判定唯一出口是 chat-read-cursor.unreadStateOf）。
     * 注意与既有 chat.unread 计数器分工：那个是「收到就 +1、打开就清零」的粗计数器，
     * 本判定回答「按剧情钟到底落后几条」—— 两套并存，本方法不改 chat.unread。
     */
    unreadCursorStateOf(chatId) {
        const safeChatId = String(chatId || '').trim();
        if (!safeChatId) return { state: 'no-cursor', count: 0, firstUnreadIndex: null };
        return unreadStateOf({
            cursors: this.data.readCursors || {},
            chatId: safeChatId,
            messages: this.getMessages(safeChatId) || []
        });
    }

    /**
     * [v2.39.0] 群聊发言调度引擎接线（消费 group-scheduler.js 纯函数）。
     *   此前 group-scheduler 的 director/force-speak/critique 三 agent 纯函数全部零消费——
     *   缝合了完整引擎但群聊回复链路（triggerAI→sendToAI）从不询问「谁该发言」。
     *   数据层补齐消费入口，把群成员字符串数组归一化为 { id, name } 后喂给纯函数。
     */
    /** 群成员归一化：字符串数组 → [{ id, name }]（用户自己排除，调度只针对 AI 成员） */
    getGroupMembers(chatId) {
        const chat = this.getChat(chatId);
        if (!chat || chat.type !== 'group') return [];
        const raw = Array.isArray(chat.members) ? chat.members : [];
        return raw.map((m, i) => {
            if (m && typeof m === 'object') {
                return { id: m.id || ('m-' + i), name: String(m.name || '').trim() || ('成员' + i), aliases: m.aliases || [] };
            }
            const name = String(m || '').trim();
            return name ? { id: name, name, aliases: [] } : null;
        }).filter(Boolean);
    }

    /**
     * 群成员匹配：把 LLM/用户给的名字映射回群成员对象。
     * 消费 group-scheduler.matchMemberByName。未命中返回 null（永不抛）。
     */
    resolveGroupSpeaker(chatId, name) {
        const members = this.getGroupMembers(chatId);
        if (!members.length) return null;
        /* [第三期 R3-O1] 同名多解时返回 null（不猜第一个）：
         *   此前静默取首个 ⇒ 成员顺序一变归属就变，而界面上完全看不出来。 */
        try { return matchMemberByName(name, members, { rejectAmbiguous: true }); }
        catch (_e) { return null; }
    }
    /**
     * 身份消歧：把「一个名字」的本仓成员归属与**上游实体映射**的候选合并上报。
     * [v3.97.0 · R3-O1 续] 消费上游 entityMapping 面（M3-O3 「手机和主聊天采用同一实体映射」）。
     *   · 本仓成员表给出「群里谁叫什么」（`matchMemberCandidates`）；
     *   · 上游注册表给出「主聊天里这个名字指向哪些实体」（`readEntityCandidates`）；
     *   两者**并列上报、互不覆盖**：本仓成员表为空不代表上游也没有这个人
     *   （用户可能加了好友但没建群成员行），反之亦然。任一为空都不得写成「查无此人」。
     *   上游面缺席时**如实归因**（等装插件 / 等升级 / 本机读不出），与「查过了没有」不同形。
     * @returns {{target, members, candidates, ambiguous, member, upstream:{state,reason,line,candidates}}} 永不抛
     */
    resolveGroupSpeakerIdentity(chatId, name) {
        const base = this.resolveGroupSpeakerDetail(chatId, name);
        let up;
        try {
            up = readEntityCandidates(typeof window !== 'undefined' ? window : null, 'person', name, {});
        } catch (_e) {
            up = { state: 'unusable', reason: 'thrown', candidates: [] };
        }
        const upCandidates = Array.isArray(up.candidates) ? up.candidates : [];
        return Object.assign({}, base, {
            upstream: {
                state: String(up.state || ''),
                reason: String(up.reason || ''),
                line: entityFaceLine(up),
                candidates: upCandidates.map((c) => ({ id: c.id, name: c.name, via: c.via, matchedAlias: c.matchedAlias, blockedBy: c.blockedBy }))
            },
            /* 合并后的歧义判据：本仓成员表多解 **或** 上游候选多于一条。
             *   只取其一都会漏：本仓表里唯一、上游却有并列实体（同名异人）时，静默取首个照样串台。 */
            ambiguous: base.ambiguous === true || upCandidates.length > 1
        });
    }
    /**
     * 群成员归因明细：这个名字**能落到谁身上**，全部如实交给调用方。
     * 消费 group-scheduler.matchMemberCandidates。
     * @returns {{target:string, members:Array, candidates:Array, ambiguous:boolean, member:object|null}} 永不抛
     */
    resolveGroupSpeakerDetail(chatId, name) {
        const members = this.getGroupMembers(chatId);
        const empty = { target: '', members: members, candidates: [], ambiguous: false, member: null };
        if (!members.length) return empty;
        try {
            const c = matchMemberCandidates(name, members);
            return {
                target: c.target,
                members: members,
                candidates: c.exact.map(m => ({ id: m?.id ?? m?.name, name: String(m?.name || '') })),
                ambiguous: c.ambiguous,
                member: c.exact.length === 1 ? c.exact[0] : (c.exact.length === 0 ? (c.looseBest || null) : null)
            };
        } catch (_e) { return empty; }
    }

    /**
     * 群发言调度：容错解析 LLM 返回的 speakers → 映射回成员 → 去重保序 → cap → 校验可用成员。
     * 消费 parseSpeakers + scheduleSpeakers + validateSpeakers 三个纯函数。
     * @returns {{ ok, speakers, names, skipped, reason }} 永不抛
     */
    planGroupSpeakers(chatId, rawSpeakers, opts = {}) {
        const members = this.getGroupMembers(chatId);
        if (!members.length) return { ok: false, reason: 'no-members', speakers: [], names: [], skipped: [] };
        let parsed;
        try { parsed = parseSpeakers(rawSpeakers); }
        catch (_e) { parsed = { speakers: [], reason: '', scripts: null }; }
        const decision = scheduleSpeakers(parsed.speakers, members, opts);
        /* [第三期 R3-O1] 多解名字单独上报：调度层不替用户挑人。 */
        const ambiguous = Array.isArray(decision.ambiguous) ? decision.ambiguous : [];
        const validated = validateSpeakers(decision, members);
        if (!validated) return { ok: false, reason: 'no-valid-speakers', speakers: [], names: [], skipped: decision.skipped || [], ambiguous };
        return { ok: true, speakers: validated.speakers, names: validated.names, skipped: validated.skipped || [], ambiguous, reason: parsed.reason || '' };
    }

    /**
     * 强制发言指令：@某人强制本轮只由 ta 发言。
     * 消费 buildForceSpeakInstruction。memberName 为空时返回通用占位。
     */
    buildGroupForceSpeakInstruction(memberName, opts = {}) {
        try { return buildForceSpeakInstruction({ name: memberName || '' }, opts); }
        catch (_e) { return buildForceSpeakInstruction({ name: memberName || '' }, {}); }
    }

    /** 群聊导演批判 prompt。消费 buildCritiquePrompt。 */
    buildGroupCritiquePrompt(opts = {}) {
        try { return buildCritiquePrompt(opts); }
        catch (_e) { return buildCritiquePrompt({}); }
    }

    /** 容错解析导演批判输出。消费 parseCritique。未命中返回 null（永不抛）。 */
    parseGroupCritique(raw) {
        try { return parseCritique(raw); }
        catch (_e) { return null; }
    }


    /**
     * 群聊节奏读数:把「最近谁说过什么」从真源读出来,喂给纯函数内核。
     * [第三期 R3-O3] 本层只做「读与搬」:
     *   · 最近发言  —— 取该群最后几条**带发言者标识**的消息(取多少条由内核上限决定,本层不自己拟一个);
     *   · 未接话题  —— 消息自带的话题标识(没有就是没有,不抽前 24 字拼一个 —— 拼出来的话题会把「同一件事荡成好几件」);
     *   · 关系刻度  —— 从群成员行自带的 tier 读(读不到就是读不到,不默认成陌生人);
     *   · 私密度    —— 由调用方显式传入(本层**不从正文推断私密度** —— 推断出来的私密度会把不该说的话放给不该说的人)。
     * 历史读不到时**不拿空数组顶替**:内核会如实报 no-recent-face,
     * 与「真的没人说过话」不同形。
     * @returns {{members, history, topic, mentions, privacy, tiers}} 永不抛
     */
    groupPaceReadings(chatId, opts = {}) {
        const base = { members: this.getGroupMembers(chatId), history: null, topic: opts.topic,
            mentions: opts.mentions, privacy: opts.privacy, tiers: null };
        if (!base.members.length) return base;
        /* 历史:读不到(该群读不出消息面)时保持 null,不退化成空数组 */
        try {
            const msgs = this.getMessages(chatId);
            if (Array.isArray(msgs)) {
                const rows = [];
                for (const m of msgs.slice(-(GROUP_PACE_LIMITS.coolWindow * 4))) {
                    const who = String((m && (m.senderName || m.speaker || m.name)) || '').trim();
                    if (!who) continue;
                    rows.push({ name: who, topic: String((m && (m.topic || m.topicKey)) || '').trim() });
                }
                base.history = rows;
            }
        } catch (_e) { base.history = null; }
        /* 关系刻度:从成员行自带 tier 读;一个都读不到 ⇒ 保持 null */
        const tiers = {};
        let anyTier = false;
        for (const m of base.members) {
            const t = String((m && m.tier) || '').trim();
            if (t) { tiers[String(m.name)] = t; anyTier = true; }
        }
        base.tiers = anyTier ? tiers : null;
        return base;
    }

    /**
     * 本轮台面分配(R3-O3 主出口):读真源 → 纯函数内核 → 一行读数。
     * 永不抛;内核异常时如实回报而不假装「没人说话」。
     */
    planGroupPace(chatId, opts = {}) {
        const readings = this.groupPaceReadings(chatId, opts);
        try {
            const r = planGroupPace({
                members: readings.members, history: readings.history, topic: opts.topic,
                mentions: opts.mentions, privacy: opts.privacy, tiers: readings.tiers
            }, opts);
            r.line = groupPaceLine(r);
            return r;
        } catch (_e) {
            return { ok: false, state: 'absent', reason: 'thrown', speakers: [], forced: [],
                cooled: [], silent: [], readings: {},
                line: '群聊节奏:读数时抛了' };
        }
    }

    /**
     * 人物关系回忆册(R3-X5 主出口):把上游转折面与本仓事件面合成一本。
     * [第三期 R3-X5] 本层只做「读与搬」:
     *   · 事件面  —— 从该聊天的消息取已**标了类型与在场名单**的那些;没标类型的不拟一个(拟出来的「共同细历」与编造无异);
     *   · 转折面  —— 从上游 relationHistory 读;不在场就如实标不在场,不拿空转折列表冒充「关系没变过」;
     *   · 撤回    —— 已撤回的事件不进册(由内核判,本层不过滤也不补救)。
     * @returns 恒定键面的读数 永不抛
     */
    relationAlbumOf(chatId, subjectName) {
        const w = (typeof window !== 'undefined' && window) ? window : null;
        let upstream = null;
        try { upstream = readRelationHistory(w, {}); }
        catch (_e) { upstream = null; }
        let events = [];
        try {
            const msgs = this.getMessages(chatId);
            if (Array.isArray(msgs)) {
                events = msgs.map((m) => ({
                    id: String((m && (m.id || m.msgId)) || ''),
                    kind: String((m && (m.albumKind || m.eventKind)) || ''),
                    label: String((m && (m.albumLabel || m.eventLabel)) || ''),
                    floor: (m && Number.isFinite(Number(m.floor))) ? Number(m.floor) : null,
                    present: Array.isArray(m && m.present) ? m.present : null,
                    with: (m && m.with != null) ? m.with : null,
                    revoked: !!(m && (m.revoked === true || m.withdrawn === true))
                })).filter((e) => e.id || e.label || e.with);
            }
        } catch (_e) { events = null; }
        try {
            const r = buildRelationAlbum({ subject: { name: String(subjectName || '').trim() }, events: events, upstream: upstream }, {});
            r.line = relationAlbumLine(r);
            r.upstreamState = upstream ? upstream.state : RELATION_ALBUM_STATES.UNUSABLE;
            return r;
        } catch (_e) {
            return { state: RELATION_ALBUM_STATES.UNUSABLE, reason: 'unusable', subject: { id: '', name: String(subjectName || '') },
                albums: [], counts: { pairs: 0, entries: 0, shared: 0, onesided: 0, hearsay: 0, revoked: 0, dropped: 0, byName: 0 },
                turnsFace: false, line: '人物回忆册:读数时抛了', truncated: 0, degraded: true, upstreamState: 'unusable' };
        }
    }

    getChatBackground(chatId, fallback = '') {
        const chat = this.getChat(chatId);
        return String(
            chat?.background
            || this.getGlobalChatBackground()
            || fallback
            || ''
        ).trim();
    }

    _isSameLookupName(a, b) {
        const left = this._normalizeLookupName(a);
        const right = this._normalizeLookupName(b);
        return !!left && !!right && left === right;
    }
    
    createChat(chatInfo) {
        const chatType = chatInfo.type || 'single';
        const safeName = String(chatInfo.name || '').trim();
        let contactByName = null;
        if (chatType !== 'group') {
            const contactById = chatInfo.contactId
                ? this.data.contacts.find(c => c.id === chatInfo.contactId)
                : null;
            contactByName = contactById || this.findContactByAlias(safeName);
            const existingSingleChat = this.data.chats.find(c =>
                c.type !== 'group'
                && (
                    (chatInfo.contactId && c.contactId === chatInfo.contactId)
                    || (contactByName?.id && c.contactId === contactByName.id)
                    || this._isSameLookupName(c.name, safeName)
                    || (contactByName && this._contactMatchesAlias(contactByName, c.name))
                )
            );
            if (existingSingleChat) {
                if (!existingSingleChat.contactId && contactByName?.id) existingSingleChat.contactId = contactByName.id;
                if (contactByName?.name) existingSingleChat.name = contactByName.name;
                if ((!existingSingleChat.avatar || existingSingleChat.avatar === '👤') && (contactByName?.avatar || chatInfo.avatar)) {
                    existingSingleChat.avatar = contactByName?.avatar || chatInfo.avatar;
                }
                this.saveData();
                return existingSingleChat;
            }
        } else {
            const existingGroupChat = this.data.chats.find(c =>
                c.type === 'group'
                && String(c.name || '').trim() === safeName
            );
            if (existingGroupChat) return existingGroupChat;
        }

        const chat = {
            id: chatInfo.id || Date.now().toString(),
            contactId: contactByName?.id || chatInfo.contactId,
            name: chatType === 'group' ? chatInfo.name : (contactByName?.name || chatInfo.name),
            type: chatType,
            avatar: chatInfo.avatar,
            background: this._getInitialChatBackground(chatInfo.background),
            globalChatBackgroundSyncRevision: this._getGlobalChatBackgroundSyncRevision(),
            lastMessage: '',
            time: '刚刚',
            date: '',
            unread: 0,
            timestamp: storyTsNow(),
            members: chatInfo.members || []
        };

        this.data.chats.push(chat);
        this.saveData();
        return chat;
    }
    
    getChatByContactId(contactId) {
        const contact = this.data.contacts.find(c => c.id === contactId);
        const chat = this.data.chats.find(c =>
            c.type !== 'group'
            && (
                c.contactId === contactId
                || (contact && this._contactMatchesAlias(contact, c.name))
            )
        );
        if (chat && contact) {
            if (!chat.contactId) chat.contactId = contact.id;
            if (contact.name) chat.name = contact.name;
        }
        return chat;
    }
    
    /**
     * 🔥 懒加载：只在需要时才从单独存储加载该聊天的消息
     */
    getMessages(chatId) {
        const isFirstRuntimeLoad = !this._messagesLoaded[chatId];

        // 🔥 如果内存中还没有这个数组，先初始化
        if (!this.data.messages[chatId]) {
            this.data.messages[chatId] = [];
        }

        // 🔥 如果该聊天的消息还没加载，且内存中当前也没有新消息，才从单独存储加载
        if (!this._messagesLoaded[chatId]) {
            try {
                const msgKey = this._getMessageKey(chatId);
                let saved = this.storage.get(msgKey, false);
                if ((!saved || String(saved).trim() === '') && this._isLobbyMode()) {
                    const legacyMsgKey = this._getMessageKey(chatId, null, { legacy: true });
                    const legacySaved = this.storage.get(legacyMsgKey, false);
                    if (legacySaved && String(legacySaved).trim() !== '') {
                        saved = legacySaved;
                        this.storage.set(msgKey, legacySaved, false);
                    }
                }

                if (saved && saved.trim() !== '') {
                    const parsedData = JSON.parse(saved);
                    // 🛡️ 防覆盖结界：只有当本地解析出来的数据比内存多，或者内存完全为空时，才合并进去
                    if (Array.isArray(parsedData) && parsedData.length > 0) {
                        if (this.data.messages[chatId].length === 0) {
                            this.data.messages[chatId] = parsedData;
                        }
                    }
                }
            } catch (e) {
                console.warn(`⚠️ 加载聊天 ${chatId} 消息失败:`, e);
            }
            this._messagesLoaded[chatId] = true;
        }

        // 🔥 给没有id的旧消息补上id
        let patched = false;
        let recoveredInterruptedGeneration = false;
        this.data.messages[chatId].forEach((m, i) => {
            if (!m.id) {
                m.id = `msg_legacy_${chatId}_${i}`;
                patched = true;
            }
            if (
                isFirstRuntimeLoad
                && String(m?.imageGenStatus || '').trim() === 'loading'
                && String(m?.imageGenerationRuntimeId || '').trim() !== this.imageGenerationRuntimeId
            ) {
                m.imageGenStatus = 'failed';
                m.imageGenError = '页面刷新后，之前的生成任务已中断，请点击重试';
                m.imageGenerationId = '';
                m.imageGenerationRuntimeId = '';
                patched = true;
                recoveredInterruptedGeneration = true;
            }
        });
        if (patched) {
            this._messagesDirty[chatId] = true;
            if (recoveredInterruptedGeneration) {
                this._saveMessages(chatId);
            }
        }
        return this.data.messages[chatId];
    }

    /**
     * 🔥 保存单个聊天的消息（独立存储），完全同步化，拒绝异步抢占
     */
    _saveMessages(chatId) {
        if (!this.data.messages[chatId]) return;

        try {
            const msgKey = this._getMessageKey(chatId);
            // 强行同步序列化，确保存储的绝对是最新切片
            const safeData = JSON.stringify(this.data.messages[chatId]);
            this.storage.set(msgKey, safeData, false);
        } catch (e) {
            console.error(`❌ 保存聊天 ${chatId} 消息失败:`, e);
        }
    }

    releaseLoadedMessages({ keepChatIds = [] } = {}) {
        const keep = new Set((Array.isArray(keepChatIds) ? keepChatIds : [])
            .map(id => String(id || '').trim())
            .filter(Boolean));
        Object.keys(this.data.messages || {}).forEach((chatId) => {
            if (keep.has(chatId)) return;
            if (this._messagesDirty[chatId]) {
                this._saveMessages(chatId);
                this._messagesDirty[chatId] = false;
            }
            delete this.data.messages[chatId];
            delete this._messagesLoaded[chatId];
        });
    }

    getContactByName(name) {
        // 优先从联系人列表找
        let contact = this.findContactByAlias(name);
        if (contact) return contact;

        // 如果找不到，再从聊天列表里找（比如群聊或者临时会话）
        contact = this.data.chats.find(c => c.name === name)
            || this.data.chats.find(c => c.type !== 'group' && this._isSameLookupName(c.name, name))
            || this.data.chats.find(c => c.type === 'group' && String(c.name || '').trim() === String(name || '').trim());
        if (contact) return contact;

        // 如果还是找不到，检查是不是自己
        if (name === this.data.userInfo.name || name === 'me') {
            return this.data.userInfo;
        }
        
        return null;
    }

    _normalizeLookupName(name) {
        return String(name || '')
            .trim()
            .replace(/\s+/g, '')
            .replace(/[（(][^（）()]*[）)]/g, '')
            .toLowerCase();
    }

    findContactByNameLoose(name, { includeChats = true } = {}) {
        const rawName = String(name || '').trim();
        const normalizedName = this._normalizeLookupName(rawName);
        if (!rawName && !normalizedName) return null;

        const pickFromList = (list = [], { allowLooseIncludes = true } = {}) => {
            if (!Array.isArray(list) || list.length === 0) return null;

            let exact = list.find(item => this._contactMatchesAlias(item, rawName));
            if (exact) return exact;

            exact = list.find(item => this._getContactAliasValues(item)
                .some(alias => this._normalizeLookupName(alias) === normalizedName));
            if (exact) return exact;

            if (!normalizedName || !allowLooseIncludes) return null;

            return list.find(item => {
                return this._getContactAliasValues(item).some((alias) => {
                    const itemName = this._normalizeLookupName(alias);
                    return itemName && (itemName.includes(normalizedName) || normalizedName.includes(itemName));
                });
            }) || null;
        };

        const contact = pickFromList(this.data.contacts);
        if (contact) return contact;

        if (includeChats) {
            const singleChats = (this.data.chats || []).filter(chat => chat?.type !== 'group');
            const groupChats = (this.data.chats || []).filter(chat => chat?.type === 'group');
            const chat = pickFromList(singleChats) || pickFromList(groupChats, { allowLooseIncludes: false });
            if (chat) return chat;
        }

        const userInfo = this.data.userInfo || {};
        const userName = String(userInfo.name || '').trim();
        if (rawName === 'me' || rawName === userName || this._normalizeLookupName(userName) === normalizedName) {
            return userInfo;
        }

        return null;
    }

    resolveTtsVoiceByName(name, { includeChats = true } = {}) {
        const contact = this.findContactByNameLoose(name, { includeChats });
        const globalProvider = String(this.storage?.get?.('phone-tts-provider') || 'minimax_cn').trim() || 'minimax_cn';
        const boundProvider = String(contact?.ttsProvider || '').trim();
        const providerVoices = (contact?.ttsVoices && typeof contact.ttsVoices === 'object')
            ? contact.ttsVoices
            : {};
        const globalProviderVoice = String(providerVoices?.[globalProvider] || '').trim();
        const provider = globalProviderVoice ? globalProvider : (boundProvider || globalProvider);
        const providerVoice = String(providerVoices?.[provider] || '').trim();
        const hasProviderVoiceConfig = Object.values(providerVoices).some(value => String(value || '').trim());
        const voice = providerVoice || (hasProviderVoiceConfig ? '' : String(contact?.ttsVoice || '').trim());
        return {
            contact,
            voice,
            provider
        };
    }

    _getStoryTimeFallback() {
        /* [v4.106.0 · R13-O4] 取数与降级都收敛到 `config/time-source.js` 一个出口：
         *   · 取数：`storyNowWallFallback` 内部先问 timeManager（唯一剧情源），
         *     读不到才降级到墙钟，并把**为什么降级**带回来（`degraded` / `reason`）；
         *   · 旧写法在这里自己拼了一遍墙钟兜底（`new Date()` + 自家 pad/weekdays），
         *     与相册 / 日历 / 日记各自拼的那几份形状不同 —— 于是「同一时刻」在四个
         *     App 里能读出四个值。这正是本版要治的缺陷。
         * 保留旧返回形状（time/date/weekday/timestamp）不改：调用点多达二十余处，
         *   改形状会把「时间源收口」变成「数据结构迁移」。 */
        const s = storyNowWallFallback(typeof window === 'undefined' ? null : window);
        return {
            time: s.time,
            date: s.date,
            weekday: s.weekday || '星期一',
            timestamp: s.ms,
            degraded: s.degraded === true,
            source: s.source,
            reason: s.reason
        };
    }
    
       addMessage(chatId, message) {
        // 🔥 关键修复：先触发懒加载，避免在“未打开聊天”的情况下把历史消息数组覆盖成空
        const loadedMessages = this.getMessages(chatId);
        if (!Array.isArray(loadedMessages)) {
            this.data.messages[chatId] = [];
        }

        // 🔥 记录消息在酒馆对话中的位置 (只在外部未传入时才兜底计算，极为重要)
        if (message.tavernMessageIndex === undefined) {
            try {
                const context = typeof SillyTavern !== 'undefined' && SillyTavern.getContext ? SillyTavern.getContext() : null;
                if (context && context.chat && Array.isArray(context.chat)) {
                    message.tavernMessageIndex = Math.max(0, context.chat.length - 1);
                } else {
                    message.tavernMessageIndex = 0;
                }
            } catch (e) {
                console.error('❌ 记录索引失败:', e);
                message.tavernMessageIndex = 0;
            }
        }

        // 🔥🔥🔥 核心防御：亡灵拦截结界 🔥🔥🔥
        let chat = this.getChat(chatId);
        const shouldApplyClearFloorGuard = !!message.fromMainChatTag;
        if (shouldApplyClearFloorGuard && chat && chat.clearedAt_tavernIndex !== undefined && message.tavernMessageIndex !== undefined) {
            // 如果这条消息的楼层小于用户点击清空时的楼层，直接拒收
            if (message.tavernMessageIndex < chat.clearedAt_tavernIndex) {
                return false; 
            }
        }

        // 🔥🔥🔥 核心清洗：同楼层流式碎片与废案清洗机制 🔥🔥🔥
        let replayInsertAnchorIndex = -1;
        if (message.tavernMessageIndex !== undefined && message.batchId && message.fromMainChatTag) {
            const originalLen = this.data.messages[chatId].length;
            this.data.messages[chatId] = this.data.messages[chatId].filter((m, index) => {
                // 如果是同一层楼，且来自于正文解析，但是批次号不同，说明是 AI 重新生成的废案或者旧的流式碎片，直接抛弃！
                if (m.tavernMessageIndex === message.tavernMessageIndex && m.fromMainChatTag && m.batchId !== message.batchId) {
                    if (replayInsertAnchorIndex < 0) replayInsertAnchorIndex = index;
                    return false; 
                }
                return true;
            });
            if (this.data.messages[chatId].length !== originalLen) {
                this._messagesDirty[chatId] = true;
            }
        }

        // 🔥 动态拦截表情包与语音（线上模式）
        if ((message.type === 'text' || !message.type) && message.content) {
            const contentStr = message.content.trim();
            const normalizeStickerDirectImageUrl = (rawUrl) => {
                const value = String(rawUrl || '').trim();
                if (!value) return '';
                const normalized = value.startsWith('//') ? `https:${value}` : value;
                if (!/^https?:\/\//i.test(normalized)) return '';
                try {
                    const urlObj = new URL(normalized);
                    if (!/^https?:$/i.test(urlObj.protocol)) return '';
                    if (!/\.(?:png|jpe?g|gif|webp|avif|bmp|svg)(?:$|[?#])/i.test(urlObj.pathname)) return '';
                    return urlObj.href;
                } catch (e) {
                    return '';
                }
            };
            const normalizeStickerLabel = (value) => String(value || '')
                .trim()
                .toLowerCase()
                .replace(/[【】\[\]（）(){}<>《》「」『』"'“”‘’]/g, '')
                .replace(/\s+/g, '');
            const reservedStickerLabels = new Set([
                '表情包',
                '用户照片',
                '个人图片',
                '图片',
                '视频',
                '红包',
                '转账',
                '定位',
                '语音',
                '语音条',
                '音乐',
                '蜜语'
            ].map(normalizeStickerLabel));
            const imageMatch = /^\[(用户照片|个人图片|图片|视频)\]\s*([\s\S]+?)\s*$/.exec(contentStr);
            if (imageMatch) {
                const parsedImagePrompt = this._parseImagePromptText(imageMatch[2]);
                message.type = 'image_prompt';
                message.mediaType = imageMatch[1]; // 记录是图片还是视频
                message.usePersonalReference = imageMatch[1] === '个人图片';
                message.useUserReference = imageMatch[1] === '用户照片';
                message.imageDescription = parsedImagePrompt.description;
                message.imagePrompt = parsedImagePrompt.prompt;
                message.content = message.imagePrompt;
            }
            const locationMatch = /^\[定位\]\s*[（(]\s*([^)）]+?)\s*[)）]\s*$/.exec(contentStr);
            if (locationMatch) {
                message.type = 'location';
                message.locationText = locationMatch[1].trim();
                message.content = message.locationText;
            }
            const stickerMatch = /^\[表情包\]\s*[（(]\s*([^)）]+?)\s*[)）]\s*$/.exec(contentStr);
            if (stickerMatch) {
                message.type = 'sticker';
                message.keyword = stickerMatch[1].trim();
                message.stickerUrl = normalizeStickerDirectImageUrl(message.keyword);
            }
            const namedStickerMatch = /^\[([^\]\r\n]{1,40})\]\s*[（(]\s*((?:https?:)?\/\/[^)）\s]+)\s*[)）]\s*$/i.exec(contentStr);
            if (namedStickerMatch) {
                const stickerLabel = String(namedStickerMatch[1] || '').trim();
                const stickerUrl = normalizeStickerDirectImageUrl(namedStickerMatch[2]);
                if (stickerLabel && stickerUrl && !reservedStickerLabels.has(normalizeStickerLabel(stickerLabel))) {
                    message.type = 'sticker';
                    message.keyword = stickerLabel;
                    message.stickerUrl = stickerUrl;
                }
            }
            const newVoiceMatch = /^(?:\[\s*(?:语音条|语音)\s*\]|【\s*(?:语音条|语音)\s*】)\s*[:：]?\s*(.+)$/i.exec(contentStr);
            if (newVoiceMatch) {
                const parsedVoice = parseWechatVoiceContent(newVoiceMatch[1]);
                message.type = 'voice';
                message.voiceText = parsedVoice.voiceText;
                message.innerThought = parsedVoice.innerThought;
                let seconds = Math.ceil((message.voiceText || '语音').length / 3);
                seconds = Math.max(2, Math.min(seconds, 60));
                message.duration = seconds + '"';
            }
        }
        if (message.type === 'sticker' && !message.keyword && message.content) {
            const stickerMatch = /^\[表情包\]\s*[（(]\s*([^)）]+?)\s*[)）]\s*$/.exec(String(message.content || '').trim());
            if (stickerMatch) {
                message.keyword = stickerMatch[1].trim();
            }
        }

        // 🔥 防重复检测：仅用于正文标签同步，避免 AI 流式/重算导致消息重影
        // 注意：手动发送（from=me）也可能出现同内容连发，不能被这里吞掉。
        if (message.fromMainChatTag) {
            const recentMessages = this.data.messages[chatId].slice(-30);
            const msgType = String(message.type || 'text');
            const msgFrom = String(message.from || '');
            const msgContent = String(message.content || '');
            const hasSamePayload = (existing) => (
                String(existing?.from || '') === msgFrom
                && String(existing?.content || '') === msgContent
                && String(existing?.type || 'text') === msgType
            );

            const isDuplicate = recentMessages.some(m => {
                if (!hasSamePayload(m)) return false;

                // 只要同楼层且内容完全一致，必定是重复触发
                if (message.tavernMessageIndex !== undefined && m.tavernMessageIndex !== undefined) {
                    return Number(m.tavernMessageIndex) === Number(message.tavernMessageIndex);
                }
                return false;
            });
            if (isDuplicate) return false; // 拦截重复

            // AI 偶尔会在下一次正文更新中原样复读上一条微信消息。
            // 仅比较紧邻的正文同步消息，避免吞掉用户手动连发或非连续复述。
            const previousMessage = this.data.messages[chatId][this.data.messages[chatId].length - 1];
            if (previousMessage?.fromMainChatTag === true && hasSamePayload(previousMessage)) {
                return false;
            }
        }

        // 🔥 时间戳保底机制
        const storyTimeFallback = this._getStoryTimeFallback();
        if (!message.time) {
            message.time = storyTimeFallback.time;
        }
        if (!message.date) {
            message.date = storyTimeFallback.date;
        }
        if (!message.weekday) {
            message.weekday = storyTimeFallback.weekday;
        }
        /* [v4.106.0 · R13-O4] 两个钟分开取、分开落：
         *   · `stamp.storyAt` —— 剧情时刻（用户看见的那一行时间）；
         *   · `stamp.wallAt`  —— 墙钟（`realTimestamp`：这是第几次生成写下的）。
         * 旧写法三条分支各自 `|| Date.now()`，意味着**剧情时间解析失败时消息 timestamp
         *   会静默变成墙钟**，而界面照常显示 —— 「不报错、只错结果」的典型形态。
         * 新写法：解析不出来就留 `storyAt`（null），由 `_stampMessageId` 之后的读取口径
         *   `storyTsOf` 如实回答「这条消息没有剧情时刻」，不拿墙钟冒充。 */
        const stamp = stampPair(typeof window === 'undefined' ? null : window);
        if (!message.timestamp) {
            // 🔥 优先根据 date + time 计算剧情时间戳（修复线下转线上跨天时间不更新）
            if (message.date && message.time) {
                try {
                    const dateParts = message.date.match(/(\d{1,6})[-\/年]\s*(\d{1,2})[-\/月]\s*(\d{1,2})\s*日?/);
                    const timeParts = message.time.match(/(\d{1,2})[:：](\d{2})/);
                    if (dateParts && timeParts) {
                        const dateObj = new Date(parseInt(dateParts[1]), parseInt(dateParts[2]) - 1, parseInt(dateParts[3]), parseInt(timeParts[1]), parseInt(timeParts[2]));
                        message.timestamp = dateObj.getTime();
                    } else {
                        message.timestamp = storyTimeFallback.timestamp;
                    }
                } catch (e) {
                    message.timestamp = storyTimeFallback.timestamp;
                }
            } else {
                message.timestamp = storyTimeFallback.timestamp;
            }
        }
        /* 剧情轨落盘（新字段，历史数据没有它；读取一律走 `storyTsOf` 兼容）。 */
        if (message.storyAt === undefined || message.storyAt === null) {
            message.storyAt = storyTsOf({ timestamp: message.timestamp }) !== null
                ? storyTsOf({ timestamp: message.timestamp })
                : stamp.storyAt;
        }
        if (!message.realTimestamp) {
            message.realTimestamp = stamp.wallAt;
        }
        if (!message.id) {
            message.id = `msg_${stamp.wallAt}_${Math.random().toString(36).slice(2, 6)}`;
        }

        if (message.type === 'wangxiang_task_confirmation') {
            const wangxiangApp = window.VirtualPhone?.wangxiangApp;
            const confirmedTask = wangxiangApp?.confirmTaskAssignmentByTitle?.(message.taskTitle, {
                chatId,
                messageId: message.id,
                publisherName: chat?.name || message.from || '',
                fromMainChatTag: message.fromMainChatTag === true,
                tavernMessageIndex: message.tavernMessageIndex,
                batchId: message.batchId
            });
            message.assignmentMatched = !!confirmedTask;
            if (confirmedTask && wangxiangApp?._buildWechatTaskData) {
                message.wangxiangTaskData = wangxiangApp._buildWechatTaskData(confirmedTask);
            }
        }

        // 🔥 将消息真正塞入内存
        const shouldOrderedInsert = message.fromMainChatTag
            && message.tavernMessageIndex !== undefined
            && message.batchId
            && numOrNull(message.mainChatOrder) !== null;
        if (shouldOrderedInsert) {
            const nextOrder = Number(message.mainChatOrder);
            let insertIndex = replayInsertAnchorIndex >= 0
                ? Math.min(replayInsertAnchorIndex, this.data.messages[chatId].length)
                : this.data.messages[chatId].length;
            let foundSameMainChatBatch = false;
            for (let i = 0; i < this.data.messages[chatId].length; i += 1) {
                const existing = this.data.messages[chatId][i];
                if (!existing?.fromMainChatTag) continue;
                if (Number(existing.tavernMessageIndex) !== Number(message.tavernMessageIndex)) continue;
                if (String(existing.batchId || '') !== String(message.batchId || '')) continue;
                foundSameMainChatBatch = true;
                const existingOrder = Number(existing.mainChatOrder);
                if (Number.isFinite(existingOrder) && existingOrder > nextOrder) {
                    insertIndex = i;
                    break;
                }
                if (Number.isFinite(existingOrder) && existingOrder <= nextOrder) {
                    insertIndex = i + 1;
                }
            }
            if (!foundSameMainChatBatch && replayInsertAnchorIndex < 0) {
                const nextFloor = Number(message.tavernMessageIndex);
                for (let i = 0; i < this.data.messages[chatId].length; i += 1) {
                    const existing = this.data.messages[chatId][i];
                    if (!existing?.fromMainChatTag) continue;
                    const existingFloor = Number(existing.tavernMessageIndex);
                    if (Number.isFinite(existingFloor) && Number.isFinite(nextFloor) && existingFloor > nextFloor) {
                        insertIndex = i;
                        break;
                    }
                }
            }
            this.data.messages[chatId].splice(insertIndex, 0, message);
        } else {
            this.data.messages[chatId].push(message);
        }

        // 🔥 同步更新聊天列表的预览
        chat = this.getChat(chatId);
        if (chat) {
            const latestPreviewMsg = [...(this.data.messages[chatId] || [])]
                .reverse()
                .find(m => m?.hiddenFromPreview !== true && m?.isTimeMarker !== true && m?.type !== 'time_marker');
            if (latestPreviewMsg) {
                chat.lastMessage = this.getMessagePreview(latestPreviewMsg);
                chat.time = latestPreviewMsg.time || chat.time || '';
                chat.date = latestPreviewMsg.date || '';
                chat.timestamp = latestPreviewMsg.timestamp || chat.timestamp || storyTsNow();
            }
        }

        // 🔥 标记需要持久化
        this._messagesLoaded[chatId] = true;
        this._messagesDirty[chatId] = true;

        // 🔥🔥🔥 核心修复：立即同步保存消息到独立存储，不依赖 async saveData() 的延迟调度！
        // 这确保了 render() 中 loadData() 重新加载时，存储里已经有最新消息。
        this._saveMessages(chatId);

        this.saveData();
        receivedReplyCondition(this.storage, chatId, message);
        return true;
    }
    updateMessageById(chatId, messageId, patch = {}) {
        const safeChatId = String(chatId || '').trim();
        const safeMessageId = String(messageId || '').trim();
        if (!safeChatId || !safeMessageId || !patch || typeof patch !== 'object') return null;

        const messages = this.getMessages(safeChatId);
        if (!Array.isArray(messages) || messages.length === 0) return null;

        const targetIndex = messages.findIndex(msg => String(msg?.id || '').trim() === safeMessageId);
        if (targetIndex < 0) return null;

        messages[targetIndex] = {
            ...messages[targetIndex],
            ...patch
        };

        const chat = this.getChat(safeChatId);
        if (chat && targetIndex === messages.length - 1) {
            chat.lastMessage = this.getMessagePreview(messages[targetIndex]);
            chat.time = messages[targetIndex].time || chat.time || '';
            chat.date = messages[targetIndex].date || '';
            chat.timestamp = messages[targetIndex].timestamp || chat.timestamp || storyTsNow();
        }

        this._messagesLoaded[safeChatId] = true;
        this._messagesDirty[safeChatId] = true;
        this._saveMessages(safeChatId);
        this.saveData();
        return messages[targetIndex];
    }

/**
 * 🔥 获取消息预览文本（用于聊天列表显示）
 */
getMessagePreview(message) {
    if (message?.hiddenFromPreview === true || message?.isTimeMarker === true || message?.type === 'time_marker') {
        return '';
    }

    const stripSpeechPrefix = (text) => String(text || '')
        .replace(/^\s*(?:\[\s*(?:语音|视频|语音通话|视频通话|通话)\s*\]|【\s*(?:语音|视频|语音通话|视频通话|通话)\s*】)\s*/i, '')
        .replace(/^\s*(?:语音|视频)(?:通话)?\s*[：:]\s*/i, '')
        .trim();

    switch (message.type) {
        case 'image':
            if (message.customEmojiId || message.customEmojiName || message.customEmojiDescription) {
                return '[表情包]';
            }
            return '[图片]';
       case 'image_prompt':
            return `[${message.useUserReference ? '用户照片' : (message.usePersonalReference ? '个人图片' : (message.mediaType || '图片'))}]`;
        case 'location':
            return `[定位] ${stripSpeechPrefix(message.content || message.locationText || '')}`.trim();
        case 'voice':
            return '[语音]';
        case 'video':
            return '[视频]';
        case 'sticker':
            return '[表情包]';
        case 'transfer':
            return `[转账] ¥${message.amount || ''}`;
        case 'redpacket':
            return '[红包]';
        case 'call_record':
            return message.callType === 'video' ? '[视频通话]' : '[语音通话]';
        case 'call_text':
            const icon = message.callType === 'video' ? '📹' : '📞';
            return `${icon} ${stripSpeechPrefix(message.content || '')}`;
        case 'weibo_card':
            return '[微博分享]';
        case 'wangxiang_task_card':
            return '[万象任务申请]';
        case 'wangxiang_task_confirmation':
            return message.assignmentMatched === false ? '[任务派发确认：未匹配]' : '[任务已确认派发]';
        case 'wangxiang_task_invitation':
            if (message.taskInvitationStatus === 'accepted') return '[任务邀请：已同意]';
            if (message.taskInvitationStatus === 'cancelled') return '[任务邀请：已取消]';
            return '[万象任务邀请]';
        case 'poker_card':
            return '[德州扑克分享]';
        case 'werewolf_card':
            return '[狼人杀复盘分享]';
        case 'undercover_card':
            return '[谁是卧底战绩分享]';
        case 'catbox_coadopt_invite':
            return message.catboxInviteStatus === 'accepted'
                ? '[猫盒共养邀请：已接收]'
                : (message.catboxInviteStatus === 'rejected' ? '[猫盒共养邀请：已拒绝]' : '[猫盒共养邀请]');
        case 'catbox_care_card':
            return '[猫盒照顾]';
        case 'music_listen':
            return '[一起听歌]';
        case 'music_invite':
            return '[音乐邀请]';
        /* [v4.29.0 · R4-X7] 群投票三态在列表页**不同形**（合成一句就分不出
         *   「等人表态」与「已定活动」）。 */
        case 'group_vote':
            return '[群投票]';
        case 'group_vote_statement':
            return '[投票表态]';
        case 'group_vote_activity':
            return '[群投票结果：已定活动，仍未成为约定]';
        default:
            return stripSpeechPrefix(message.content || '');
    }
}

/**
 * 🔧 辅助方法：获取星期几
 */
getWeekday(date) {
    const weekdays = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
    return weekdays[date.getDay()];
}
    
    getContacts() {
        return this.data.contacts;
    }

    getContact(contactId) {
        return this.data.contacts.find(c => c.id === contactId);
    }

    _normalizeGenderValue(gender) {
        const raw = String(gender || '').trim().toLowerCase();
        if (raw === 'male' || raw === 'm' || raw === '男') return 'male';
        if (raw === 'female' || raw === 'f' || raw === '女') return 'female';
        return 'unknown';
    }

    _getContactGenderMapKey(contactIdOrName) {
        const raw = String(contactIdOrName || '').trim();
        if (!raw) return '';
        const byId = this.data.contacts.find(c => c.id === raw);
        if (byId?.id) return byId.id;
        const byName = this.findContactByAlias(raw);
        if (byName?.id) return byName.id;
        return raw;
    }

    getContactGenderMap() {
        if (!this.data.contactGenderMap || typeof this.data.contactGenderMap !== 'object') {
            this.data.contactGenderMap = {};
        }
        return this.data.contactGenderMap;
    }

    getContactGender(contactIdOrName) {
        const key = this._getContactGenderMapKey(contactIdOrName);
        if (!key) return 'unknown';
        const map = this.getContactGenderMap();
        const mappedGender = this._normalizeGenderValue(map[key]);
        if (mappedGender !== 'unknown') return mappedGender;

        const raw = String(contactIdOrName || '').trim();
        const contact = this.data.contacts.find(c => c.id === key)
            || this.data.contacts.find(c => c.id === raw)
            || this.findContactByAlias(raw);
        return this._normalizeGenderValue(contact?.gender);
    }

    setContactGender(contactIdOrName, gender) {
        const key = this._getContactGenderMapKey(contactIdOrName);
        if (!key) return false;
        const safeGender = this._normalizeGenderValue(gender);
        const map = this.getContactGenderMap();
        const previousGender = this._normalizeGenderValue(map[key]);
        map[key] = safeGender;
        if (previousGender !== safeGender) {
            delete this.getContactAutoAvatarMap()[key];
        }
        this.saveData();
        return true;
    }

    _normalizeAvatarGroupValue(group) {
        const raw = String(group || '').trim().toLowerCase().replace(/[-\s]+/g, '_');
        if (raw === 'male' || raw === 'female' || raw === 'male_elder' || raw === 'female_elder') return raw;
        return '';
    }

    getContactAvatarGroupMap() {
        if (!this.data.contactAvatarGroupMap || typeof this.data.contactAvatarGroupMap !== 'object') {
            this.data.contactAvatarGroupMap = {};
        }
        return this.data.contactAvatarGroupMap;
    }

    getContactAvatarGroup(contactIdOrName) {
        const key = this._getContactGenderMapKey(contactIdOrName);
        if (!key) return '';
        const map = this.getContactAvatarGroupMap();
        return this._normalizeAvatarGroupValue(map[key]);
    }

    setContactAvatarGroup(contactIdOrName, group) {
        const key = this._getContactGenderMapKey(contactIdOrName);
        if (!key) return false;
        const safeGroup = this._normalizeAvatarGroupValue(group);
        const map = this.getContactAvatarGroupMap();
        const previousGroup = this._normalizeAvatarGroupValue(map[key]);
        if (safeGroup) {
            map[key] = safeGroup;
        } else {
            delete map[key];
        }
        if (previousGroup !== safeGroup) {
            delete this.getContactAutoAvatarMap()[key];
        }
        this.saveData();
        return true;
    }

    getContactAutoAvatarMap() {
        if (!this.data.contactAutoAvatarMap || typeof this.data.contactAutoAvatarMap !== 'object') {
            this.data.contactAutoAvatarMap = {};
        }
        return this.data.contactAutoAvatarMap;
    }

    getContactAutoAvatar(contactIdOrName) {
        const key = this._getContactGenderMapKey(contactIdOrName);
        if (!key) return '';
        const map = this.getContactAutoAvatarMap();
        return String(map[key] || '').trim();
    }

    setContactAutoAvatar(contactIdOrName, avatarUrl) {
        const key = this._getContactGenderMapKey(contactIdOrName);
        if (!key) return false;
        const map = this.getContactAutoAvatarMap();
        const safeUrl = String(avatarUrl || '').trim();
        if (!safeUrl) {
            delete map[key];
        } else {
            map[key] = safeUrl;
        }
        this.saveData();
        return true;
    }

    addContact(contact) {
        const safeName = String(contact?.name || contact?.nickname || '').trim();
        if (!safeName) return null;
        const safeRemark = String(contact?.remark || '').trim();
        const existed = this.findContactAliasConflict([safeName, safeRemark].filter(Boolean));
        if (existed) {
            if (!existed.avatar && contact?.avatar) existed.avatar = contact.avatar;
            if (!existed.remark && contact?.remark) existed.remark = contact.remark;
            if (!existed.relation && contact?.relation) existed.relation = contact.relation;
            if (contact?.sourceApp) existed.sourceApp = contact.sourceApp;
            if (contact?.sourceLabel) existed.sourceLabel = contact.sourceLabel;
            if (contact?.honeyHostName) existed.honeyHostName = contact.honeyHostName;
            if (contact?.honeySource) existed.honeySource = contact.honeySource;
            if (contact?.honeyVisibleIntro) existed.honeyVisibleIntro = contact.honeyVisibleIntro;
            if (contact?.honeyHiddenBackground) existed.honeyHiddenBackground = contact.honeyHiddenBackground;
            if (!existed.letter && safeName) existed.letter = this.getFirstLetter(existed.name || safeName);
            this.saveData();
            return existed;
        }
        const normalizedContact = {
            ...contact,
            name: safeName,
            remark: safeRemark
        };
        this.data.contacts.push(normalizedContact);
        this.saveData();
        return normalizedContact;
    }

    // 🔥 更新联系人信息（包括头像和名字双向同步）
    updateContact(contactId, updates) {
        const safeContactId = String(contactId || '').trim();
        let contact = this.data.contacts.find(c => c.id === safeContactId);
        if (!contact && safeContactId) {
            contact = this.findContactByAlias(safeContactId);
        }
        if (contact) {
            const oldName = contact.name; // 记录旧名字
            const nextUpdates = { ...(updates || {}) };
            if (Object.prototype.hasOwnProperty.call(nextUpdates, 'name')) {
                nextUpdates.name = String(nextUpdates.name || '').trim();
            }
            if (Object.prototype.hasOwnProperty.call(nextUpdates, 'remark')) {
                nextUpdates.remark = String(nextUpdates.remark || '').trim();
            }
            const nextName = nextUpdates.name || contact.name;
            const nextRemark = Object.prototype.hasOwnProperty.call(nextUpdates, 'remark')
                ? nextUpdates.remark
                : contact.remark;
            const hasIdentityUpdate = Object.prototype.hasOwnProperty.call(nextUpdates, 'name')
                || Object.prototype.hasOwnProperty.call(nextUpdates, 'remark');
            if (hasIdentityUpdate && this.findContactAliasConflict(
                [nextName, nextRemark].filter(Boolean),
                { excludeContactId: contact.id }
            )) {
                return false;
            }
            const hasAvatarUpdate = Object.prototype.hasOwnProperty.call(updates || {}, 'avatar');
            Object.assign(contact, nextUpdates);

            // 🔥 新增：如果修改了名字，同步更新关联的聊天窗口名字
            if (nextUpdates.name && nextUpdates.name !== oldName) {
                const chat = this.getChatByContactId(contact.id || safeContactId);
                if (chat) {
                    chat.name = nextUpdates.name;
                } else {
                    // 兜底：兼容没有 contactId 的旧数据，通过旧名字匹配单聊
                    const chatByName = this.data.chats.find(c => c.type !== 'group' && this._isSameLookupName(c.name, oldName));
                    if (chatByName) {
                        chatByName.name = nextUpdates.name;
                    }
                }
            }

            if (hasAvatarUpdate) {
                const nextAvatar = String(updates.avatar || '').trim();
                this.data.chats.forEach((chat) => {
                    if (chat.type === 'group') return;
                    if (String(chat.contactId || '').trim() === String(contact.id || safeContactId).trim()
                        || this._isSameLookupName(chat.name, oldName)
                        || this._isSameLookupName(chat.name, contact.name)) {
                        chat.avatar = nextAvatar;
                    }
                });
            }

            this.saveData();
            return true;
        }
        return false;
    }

    // 🔥 同步头像到所有相关位置（聊天、联系人）
    syncContactAvatar(contactIdOrName, avatar) {
        const lookup = String(contactIdOrName || '').trim();
        const safeAvatar = String(avatar || '').trim();
        if (!lookup || !safeAvatar) return false;

        let foundContact = false;
        let foundChat = false;

        // 1. 尝试通过 contactId 查找联系人
        let contact = this.data.contacts.find(c => c.id === lookup);

        // 2. 如果找不到，尝试通过名字查找
        if (!contact) {
            contact = this.findContactByAlias(lookup);
        }

        if (contact) {
            contact.avatar = safeAvatar;
            foundContact = true;
        }

        // 3. 更新相关聊天（通过 contactId 或名字）
        this.data.chats.forEach(chat => {
            if (String(chat.contactId || '').trim() === lookup || String(chat.name || '').trim() === lookup ||
                (contact && chat.contactId === contact.id)
                || (contact && this._isSameLookupName(chat.name, contact.name))
                || (chat.type !== 'group' && this._isSameLookupName(chat.name, lookup))) {
                chat.avatar = safeAvatar;
                foundChat = true;
            }
        });

        if (foundContact || foundChat) {
            this.saveData();
        }
        return foundContact || foundChat;
    }

    _parseImagePromptText(rawValue = '') {
        const raw = String(rawValue || '').trim()
            .replace(/^\[(?:用户照片|个人图片|图片|视频)\]\s*/i, '')
            .trim();
        const parts = [];
        let scanIndex = 0;
        while (scanIndex < raw.length && /\s/.test(raw[scanIndex])) scanIndex += 1;
        if (raw[scanIndex] !== '（' && raw[scanIndex] !== '(') {
            return {
                description: raw,
                prompt: raw
            };
        }

        while (scanIndex < raw.length) {
            while (scanIndex < raw.length && /\s/.test(raw[scanIndex])) scanIndex += 1;
            if (raw[scanIndex] !== '（' && raw[scanIndex] !== '(') break;
            const group = readBracketGroupAtCore(raw, scanIndex);
            if (!group) {
                scanIndex += 1;
                continue;
            }
            const text = String(group.text || '').trim();
            if (text) parts.push(text);
            scanIndex = group.endIndex;
        }

        const trailingText = raw.slice(scanIndex).trim();
        if (trailingText) {
            return {
                description: raw,
                prompt: raw
            };
        }

        if (parts.length >= 2) {
            return {
                description: parts[0],
                prompt: parts.slice(1).join(', ')
            };
        }

        const single = parts[0] || raw.replace(/^[（(]\s*|\s*[)）]$/g, '').trim();
        return {
            description: single,
            prompt: single
        };
    }

    // 🔥 通过聊天对象同步头像（更可靠）
    syncAvatarByChat(chat, avatar) {
        const safeAvatar = String(avatar || '').trim();
        if (!chat || !safeAvatar) return false;
        let foundContact = false;
        const isGroup = chat.type === 'group';

        // 1. 更新聊天本身
        chat.avatar = safeAvatar;

        // 2. 通过 contactId 更新联系人
        if (chat.contactId) {
            const contact = this.data.contacts.find(c => c.id === chat.contactId);
            if (contact) {
                contact.avatar = safeAvatar;
                foundContact = true;
            }
        }

        /* [R29-WX3] 群聊**不许**按名字同步联系人。
         *   修前第 3 步（按 chat.name 找联系人）对群也照样跑：群名与某个好友同名时，
         *   换个群头像会把那个好友的头像一起改掉 —— 跨人串改，且界面上完全看不出来。
         *   群的名字不是一个「人的名字」，按名字回指本来就不成立。
         *   私聊这条保持原样（会话名就是那个人），一个字不动。 */
        if (!isGroup) {
            // 3. 通过名字更新联系人
            const contactByName = this.findContactByAlias(chat.name);
            if (contactByName) {
                contactByName.avatar = safeAvatar;
                foundContact = true;
            }
        }

        this.saveData();
        return true;
    }
    
    getMoments() {
        return this.data.moments;
    }

    hasUnreadMoments() {
        return Array.isArray(this.data.moments)
            && this.data.moments.some(moment => moment?.isUnread === true);
    }

    markAllMomentsRead() {
        if (!Array.isArray(this.data.moments)) return false;
        let changed = false;
        this.data.moments.forEach(moment => {
            if (moment?.isUnread !== true) return;
            moment.isUnread = false;
            changed = true;
        });
        if (changed) {
            this.saveData();
            globalThis.window?.VirtualPhone?.wechatApp?.syncMomentsUnreadIndicator?.();
        }
        return changed;
    }
    
    getMoment(momentId) {
        return this.data.moments.find(m => m.id === momentId);
    }

    normalizeMomentVisibility(moment) {
        const rawVisibility = moment?.visibility && typeof moment.visibility === 'object'
            ? moment.visibility
            : {};
        const rawType = String(
            rawVisibility.type
            || moment?.visibilityType
            || 'public'
        ).trim().toLowerCase();
        const type = ['exclude', 'hidden', 'deny'].includes(rawType)
            ? 'exclude'
            : (['include', 'only', 'allow'].includes(rawType) ? 'include' : 'public');
        const normalizeList = (value) => (Array.isArray(value) ? value : [])
            .map(item => String(item || '').trim())
            .filter(Boolean);

        return {
            type,
            contactIds: [...new Set(normalizeList(
                rawVisibility.contactIds
                || rawVisibility.ids
                || moment?.visibilityContactIds
            ))],
            contactNames: [...new Set(normalizeList(
                rawVisibility.contactNames
                || rawVisibility.names
                || moment?.visibilityContactNames
            ))]
        };
    }

    canContactViewMoment(moment, contactOrName) {
        const visibility = this.normalizeMomentVisibility(moment);
        if (visibility.type === 'public') return true;

        const contact = typeof contactOrName === 'object' && contactOrName
            ? contactOrName
            : (
                this.getContact(String(contactOrName || '').trim())
                || this.findContactByNameLoose(contactOrName, { includeChats: false })
            );
        const candidateIds = new Set([
            contact?.id
        ].map(value => String(value || '').trim()).filter(Boolean));
        const candidateNameKeys = new Set([
            contact?.name,
            contact?.remark,
            contact?.nickname,
            typeof contactOrName === 'string' ? contactOrName : ''
        ].map(value => this._normalizeLookupName(value)).filter(Boolean));
        const canUseStableIds = visibility.contactIds.length > 0 && candidateIds.size > 0;
        const isSelected = canUseStableIds
            ? visibility.contactIds.some(id => candidateIds.has(id))
            : visibility.contactNames.some(name => candidateNameKeys.has(this._normalizeLookupName(name)));

        return visibility.type === 'include' ? isSelected : !isSelected;
    }

    getMomentVisibleContacts(moment) {
        return (this.getContacts() || []).filter(contact => this.canContactViewMoment(moment, contact));
    }

    _getMomentStoryTimeSnapshot() {
        /* [v4.106.0 · R13-O4] 三天前发的朋友圈，不该因为「现在读不到剧情钟」而显示成本机此刻。
         *   旧写法三处兜底都落墙钟（`new Date()` 的 toLocaleTimeString、以及 timestamp 的
         *   `|| Date.now()`）—— 于是「没记到剧情时间」被静默伪装成「就是现在」。
         *   新写法：日期 / 时刻 / 星期 / 时间戳**一律只从剧情钟取**；读不到就留空 / null，
         *   由视图显式显示「时间未知」（`storySourceLine` 那句话就是给这个场景准备的）。 */
        const s = storyNow(typeof window === 'undefined' ? null : window);
        return {
            time: s.ok ? s.time : '',
            date: s.ok ? s.date : '',
            weekday: s.ok ? s.weekday : '',
            timestamp: s.ms,
            degraded: s.degraded === true,
            reason: s.reason
        };
    }

    _resolveChatMomentStoryTime(rawTime = '') {
        const timeManager = globalThis.window?.VirtualPhone?.timeManager;
        const base = this._getMomentStoryTimeSnapshot();
        const label = String(rawTime || '').trim();
        let minutesOffset = 0;
        const minuteMatch = label.match(/(\d+)\s*分钟前/);
        const hourMatch = label.match(/(\d+(?:\.\d+)?)\s*小时前/);
        if (minuteMatch) {
            minutesOffset = -Math.max(0, Number.parseInt(minuteMatch[1], 10) || 0);
        } else if (hourMatch) {
            minutesOffset = -Math.max(0, Math.round((Number.parseFloat(hourMatch[1]) || 0) * 60));
        } else if (/半小时前/.test(label)) {
            minutesOffset = -30;
        }

        if (minutesOffset < 0 && base.date && typeof timeManager?.addMinutesToStoryTime === 'function') {
            return timeManager.addMinutesToStoryTime(base, minutesOffset);
        }

        const clockMatch = label.match(/^(\d{1,2})[:：](\d{2})$/);
        if (clockMatch && base.date) {
            const time = `${String(Number.parseInt(clockMatch[1], 10) || 0).padStart(2, '0')}:${clockMatch[2]}`;
            const timestamp = typeof timeManager?.parseTimeToTimestamp === 'function'
                ? Number(timeManager.parseTimeToTimestamp({ ...base, time }))
                : base.timestamp;
            return { ...base, time, timestamp };
        }

        return base;
    }

    _normalizeChatMoment(item, metadata = {}, itemIndex = 0) {
        if (!item || typeof item !== 'object') return null;
        const rawName = String(item.name || item.author || '').trim();
        if (!rawName) return null;

        const userInfo = this.data.userInfo || {};
        if (this._isSameLookupName(rawName, userInfo.name) || rawName.toLowerCase() === 'me') return null;

        const identity = this.getContactByName(rawName);
        if (!identity || identity === userInfo || identity.type === 'group') return null;

        const name = String(identity.name || rawName).trim();
        const text = String(item.text || item.content || '').trim();
        const images = (Array.isArray(item.images) ? item.images : [])
            .map(value => String(value || '').trim())
            .filter(Boolean);
        if (!text && images.length === 0) return null;

        const isUserName = (value) => this._isSameLookupName(value, userInfo.name)
            || String(value || '').trim().toLowerCase() === 'me';
        const likeList = (Array.isArray(item.likeList) ? item.likeList : (Array.isArray(item.likes) ? item.likes : []))
            .map(value => String(value || '').trim())
            .filter(value => value && !isUserName(value));
        const rawComments = Array.isArray(item.commentList)
            ? item.commentList
            : (Array.isArray(item.comments) ? item.comments : []);
        const commentList = rawComments
            .map(comment => ({
                name: String(comment?.name || comment?.user || '').trim(),
                text: String(comment?.text || comment?.content || '').trim(),
                replyTo: String(comment?.replyTo || comment?.reply_to || '').trim() || null
            }))
            .filter(comment => comment.name && comment.text && !isUserName(comment.name));
        const momentStoryTime = this._resolveChatMomentStoryTime(item.time);
        const batchId = String(metadata.batchId || '').trim();
        const tavernMessageIndex = Number(metadata.tavernMessageIndex);

        return {
            id: `moment_chat_${Date.now().toString(36)}_${itemIndex.toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
            name,
            avatar: String(identity.avatar || '').trim() || '👤',
            text,
            images,
            time: momentStoryTime.time,
            date: momentStoryTime.date,
            weekday: momentStoryTime.weekday,
            timestamp: momentStoryTime.timestamp,
            likes: likeList.length,
            likeList: [...new Set(likeList)],
            comments: commentList.length,
            commentList,
            isUnread: metadata.markUnread !== false,
            fromWechatChatResponse: true,
            fromMainChatTag: metadata.fromMainChatTag === true,
            tavernMessageIndex: Number.isFinite(tavernMessageIndex) ? tavernMessageIndex : undefined,
            batchId,
            sourceChatId: String(metadata.sourceChatId || '').trim(),
            sourceTimeLabel: String(item.time || '').trim()
        };
    }

    ingestMomentsFromChatResponse(rawText = '', metadata = {}) {
        const extraction = extractMomentsJsonPayloads(rawText);
        const rows = extraction.payloads.flatMap(payload => payload.moments || []);
        if (rows.length === 0) {
            if (/["'“”]?moments["'“”]?\s*[：:]/i.test(String(rawText || ''))) {
                console.warn('⚠️ [朋友圈] 检测到 moments 数据，但未能解析为有效 JSON:', String(rawText || '').slice(0, 800));
            }
            return { cleanedText: extraction.cleanedText, moments: [], addedCount: 0 };
        }

        if (!Array.isArray(this.data.moments)) this.data.moments = [];
        const batchId = String(metadata.batchId || '').trim();
        if (batchId && this.data.moments.some(moment =>
            moment?.fromWechatChatResponse === true
            && String(moment.batchId || '').trim() === batchId
        )) {
            return { cleanedText: extraction.cleanedText, moments: [], addedCount: 0 };
        }

        const seenAuthors = new Set();
        const moments = [];
        rows.forEach((item, itemIndex) => {
            const moment = this._normalizeChatMoment(item, metadata, itemIndex);
            if (!moment) return;
            const authorKey = this._normalizeLookupName(moment.name);
            if (!authorKey || seenAuthors.has(authorKey)) return;
            seenAuthors.add(authorKey);
            moments.push(moment);
        });

        if (rows.length > 0 && moments.length === 0) {
            console.warn('⚠️ [朋友圈] moments JSON 已解析，但发布者未匹配到通讯录好友或动态内容为空:', rows.map(item => item?.name || item?.author || '').filter(Boolean));
        }

        if (moments.length > 0) {
            this.data.moments.unshift(...moments);
            this.saveData();
            globalThis.window?.VirtualPhone?.wechatApp?.syncMomentsUnreadIndicator?.();
        }

        return { cleanedText: extraction.cleanedText, moments, addedCount: moments.length };
    }
    
    addMoment(moment) {
        this.data.moments.unshift(moment);
        this.saveData();
    }

    /** [v4.118.0 · R14-O8] 已发朋友圈改可见性规则（发布前后同一份规则的「编辑刷新」入口）。
     *   归一复用 normalizeMomentVisibility 的口径（别名闭集 + 名单去重），
     *   写回 moment.visibility 后落盘。返回 { ok, reason }，不装成已验证。 */
    updateMomentVisibility(momentId, visibility) {
        const safeId = String(momentId || '').trim();
        if (!safeId) return { ok: false, reason: 'no-id' };
        const moment = this.getMoment(safeId);
        if (!moment) return { ok: false, reason: 'not-found' };
        const raw = (visibility && typeof visibility === 'object') ? visibility : { type: 'public' };
        /* 复用 normalizeMomentVisibility：把别名收进三型闭集、名单去重（与读取同口径） */
        const normalized = this.normalizeMomentVisibility({ visibility: raw });
        moment.visibility = {
            type: normalized.type,
            contactIds: normalized.contactIds,
            contactNames: normalized.contactNames
        };
        this.saveData();
        return { ok: true, reason: '' };
    }
    deleteMoment(momentId) {
        const safeId = String(momentId || '').trim();
        if (!safeId || !Array.isArray(this.data.moments)) return false;
        const index = this.data.moments.findIndex(m => String(m?.id || '').trim() === safeId);
        if (index < 0) return false;
        const removed = this.data.moments[index];
        /* [v4.104.0 · R13-O8] 朋友圈先落回收站（正文 + 配图链接 + 点赞评论全在 payload 里） */
        recycleBin.softDelete(this.storage, {
            app: 'wechat_moment',
            kind: 'moment',
            id: safeId,
            label: String(removed?.content || removed?.author || '').replace(/\s+/g, ' ').slice(0, 40),
            payload: removed,
            meta: { index },
            hard: () => {}
        });
        this.data.moments.splice(index, 1);
        this.saveData();
        return true;
    }

    /** [v4.104.0 · R13-O8] 回收站写回口：朋友圈
     *   【v4.121.0 · R14-O6】同 id 已存在时区分幂等重放与真冲突（见 restoreConflict 注释）。 */
    _restoreMomentFromBin(payload, meta) {
        if (!payload || typeof payload !== 'object') return false;
        const id = String(payload?.id || '').trim();
        if (!id) return false;
        if (!Array.isArray(this.data.moments)) this.data.moments = [];
        const exist = this.data.moments.find(m => String(m?.id || '').trim() === id);
        if (exist) {
            if (recycleBin.samePayload(exist, payload)) return true;
            return recycleBin.restoreConflict();
        }
        const at = Number(meta && meta.index);
        if (Number.isFinite(at) && at >= 0 && at <= this.data.moments.length) this.data.moments.splice(at, 0, payload);
        else this.data.moments.unshift(payload);
        this.saveData();
        return true;
    }
    
 // ✅ 智能加载联系人（调用AI）
async loadContactsFromCharacter() {
    let aiResponse = '';
    try {
        // 🔑 定义 context
        const context = typeof SillyTavern !== 'undefined' && SillyTavern.getContext 
            ? SillyTavern.getContext() 
            : null;
        
        if (!context) {
            return { success: false, message: '❌ 无法获取SillyTavern上下文' };
        }
        
        
        // ✅ 构建AI消息
        const messages = await this.buildContactPrompt(context);
        
        
        // ✅ 调用AI
        aiResponse = await this.sendToAI(messages);
        
        if (!aiResponse) {
            throw new Error('AI未返回数据');
        }
        
        
        // ✅ 解析AI返回
        const generatedData = this.parseAIResponse(aiResponse);
        
        if (!generatedData || !generatedData.contacts) {
            throw new Error('AI返回的数据格式错误');
        }
        
        // 🔒 幂等保护：已存在的好友/群绝不覆盖，仅新增不存在的
        const normalizeName = (raw) => {
            return String(raw || '')
                .trim()
                .replace(/\s+/g, '')
                .replace(/[（(][^（）()]*[）)]/g, '') // 忽略尾部关系备注
                .toLowerCase();
        };

        // ✅ 添加联系人（仅补全缺失，不覆盖已有）
        let addedCount = 0;
        let addedGroupCount = 0;
        const selfNameKey = normalizeName(context?.name1 || '用户');

        const ensureContact = (rawName, options = {}) => {
            const displayName = String(rawName || '').trim();
            const key = normalizeName(displayName);
            if (!displayName || !key || key === selfNameKey) return null;

            const existed = this.findContactAliasConflict([
                displayName,
                String(options.remark || '').trim()
            ].filter(Boolean));
            if (existed) return { contact: existed, created: false };

            const relation = options.relation || '';
            const avatar = options.avatar || '';
            const newContact = {
                id: `contact_${Date.now()}_${Math.random()}`,
                name: displayName,
                avatar,
                remark: options.remark || '',
                letter: this.getFirstLetter(displayName),
                relation,
                gender: this._normalizeGenderValue(options.gender)
            };
            this.data.contacts.push(newContact);
            return { contact: newContact, created: true };
        };

        generatedData.contacts.forEach(contact => {
            const result = ensureContact(contact?.name, {
                avatar: contact?.avatar || '',
                relation: contact?.relation || '',
                remark: contact?.remark || '',
                gender: contact?.gender || ''
            });
            if (result?.created) addedCount++;
            const parsedGender = this._normalizeGenderValue(contact?.gender);
            if (result?.contact && parsedGender !== 'unknown') {
                const currentGender = this.getContactGender(result.contact.id || result.contact.name);
                if (result.created || currentGender === 'unknown') {
                    this.setContactGender(result.contact.id || result.contact.name, parsedGender);
                }
            }
        });
        
        // ✅ 添加群聊（仅补全缺失，不覆盖已有）
        if (generatedData.groups && generatedData.groups.length > 0) {
            const existingChatKeys = new Set(this.data.chats.map(c => normalizeName(c.name)));
            const batchGroupKeys = new Set();

            generatedData.groups.forEach(group => {
                const groupName = String(group?.name || '').trim();
                const key = normalizeName(groupName);
                if (!groupName || !key) return;

                // 先规范化群成员：
                // - 允许不是好友的人出现在群里
                // - 但绝不因为群成员而自动新增通讯录联系人
                const groupMemberNames = [];
                const groupMemberKeys = new Set();
                const sourceMembers = Array.isArray(group?.members) ? group.members : [];

                sourceMembers.forEach(memberRaw => {
                    const raw = String(memberRaw || '').trim();
                    if (!raw) return;
                    const cleaned = raw.replace(/\s*[（(][^()（）]+[）)]\s*$/g, '').trim();
                    const memberKey = normalizeName(cleaned);
                    if (!cleaned || !memberKey || memberKey === selfNameKey || groupMemberKeys.has(memberKey)) return;

                    // 若该成员本身在通讯录里，优先使用通讯录中的规范名称
                    const existedContact = this.data.contacts.find(c => normalizeName(c.name) === memberKey);
                    const finalName = existedContact?.name || cleaned;
                    const finalKey = normalizeName(finalName);
                    if (!finalKey || finalKey === selfNameKey || groupMemberKeys.has(finalKey)) return;

                    groupMemberKeys.add(finalKey);
                    groupMemberNames.push(finalName);
                });

                // 已有群：仅补充 AI 明确给出的成员（不覆盖、不清空、不自动新增好友）
                const existedGroup = this.data.chats.find(c => c.type === 'group' && normalizeName(c.name) === key);
                if (existedGroup) {
                    const existedMembers = Array.isArray(existedGroup.members) ? existedGroup.members : [];
                    const existedMemberKeys = new Set(existedMembers.map(m => normalizeName(m)).filter(Boolean));
                    const mergedMembers = [...existedMembers];

                    groupMemberNames.forEach(memberName => {
                        const mk = normalizeName(memberName);
                        if (!mk || mk === selfNameKey || existedMemberKeys.has(mk)) return;
                        existedMemberKeys.add(mk);
                        mergedMembers.push(memberName);
                    });

                    existedGroup.members = mergedMembers;
                    return;
                }

                // 本批次重复群名 -> 跳过
                if (batchGroupKeys.has(key)) return;

                const chatId = `group_${Date.now()}_${Math.random()}`;
                this.data.chats.push({
                    id: chatId,
                    name: groupName,
                    type: 'group',
                    avatar: group.avatar || '',
                    background: this._getInitialChatBackground(group.background),
                    globalChatBackgroundSyncRevision: this._getGlobalChatBackgroundSyncRevision(),
                    lastMessage: '',
                    time: '刚刚',
                    date: '',
                    unread: 0,
                    members: groupMemberNames
                });
                addedGroupCount++;
                existingChatKeys.add(key);
                batchGroupKeys.add(key);
                
                if (group.lastMessage) {
                    this.addMessage(chatId, {
                        from: groupMemberNames[0] || '群成员',
                        content: group.lastMessage,
                        time: '刚刚',
                        type: 'text',
                        avatar: '👤'
                    });
                }
            });
        }

        // 🔥 保存初始时间（如果有）
        if (generatedData.initialTime) {
            this.storage.set('story-initial-time', JSON.stringify(generatedData.initialTime), true);
        }

        await this.saveData();
        
        return {
            success: true,
            count: addedCount,
            time: generatedData.initialTime || null,
            message: `✅ 新增${addedCount}个联系人，新增${addedGroupCount}个群聊（已有项已跳过）`
        };
        
    } catch (error) {
        console.error('❌ AI生成失败:', error);
        if (aiResponse) {
            console.error('📋 API实际返回:', aiResponse);
        }
        return {
            success: false,
            message: `生成失败: ${error.message}`,
            rawResponse: typeof aiResponse === 'string'
                ? aiResponse
                : JSON.stringify(aiResponse, null, 2)
        };
    }
}
    
// 🔧 构建联系人生成提示词（重构版）
async buildContactPrompt(context) {
    const charName = context?.name2 || context?.name || '角色';
    const lobbySelection = this._buildLobbyLinkSelection(context);
    const lobbyUsers = this._resolveLobbySelectedUsers(lobbySelection);
    const lobbyUserProfiles = await this._resolveLobbySelectedUserProfiles(lobbySelection, context);
    const primaryLobbyUser = lobbyUsers.length > 0 ? lobbyUsers[0] : '';
    const userName = (lobbySelection.isLobby && primaryLobbyUser) ? primaryLobbyUser : (context?.name1 || '用户');
    const char = (context?.characters && context.characterId !== undefined)
        ? context.characters[context.characterId]
        : null;

    const description = this._truncateAiContextText(char?.description, 2400);
    const personality = this._truncateAiContextText(char?.personality, 1200);
    const scenario = this._truncateAiContextText(context?.scenario || char?.scenario, 1600);
    const systemPrompt = this._truncateAiContextText(char?.data?.system_prompt || char?.system_prompt, 800);
    const mesExample = this._truncateAiContextText(char?.mes_example || char?.data?.mes_example, 1000);
    const firstMes = this._truncateAiContextText(char?.first_mes || char?.data?.first_mes, 600);

    let persona = '';
    const personaTextarea = document.getElementById('persona_description');
    if (!lobbySelection.isLobby && personaTextarea && personaTextarea.value) {
        persona = this._truncateAiContextText(personaTextarea.value, 1800);
    } else if (lobbySelection.isLobby) {
        if (lobbyUserProfiles.length === 1) {
            persona = this._truncateAiContextText(lobbyUserProfiles[0].description, 1800) || '暂无该用户人设';
        } else if (lobbyUserProfiles.length > 1) {
            const lines = lobbyUserProfiles.map(item => {
                const desc = this._truncateAiContextText(item.description, 700) || '暂无该用户人设';
                return `【${item.name}】\n${desc}`;
            });
            persona = this._truncateAiContextText(`大厅勾选用户人设如下：\n${lines.join('\n\n')}`, 2200);
        }
    }

    let chatHistory = '';
    if (Array.isArray(context?.chat) && context.chat.length > 0) {
        const isLobbySystemNoise = (msg, cleanText) => {
            if (!lobbySelection.isLobby) return false;
            if (msg?.is_user) return false;
            const text = String(cleanText || '').trim();
            if (!text) return true;
            if (text.includes('API 连接') && text.includes('角色管理') && text.includes('扩展程序')) return true;
            if (/如果您已连接到一个\s*API/.test(text)) return true;
            if (/将角色设为欢迎页面的助手/.test(text)) return true;
            return false;
        };

        const lines = [];
        context.chat.forEach((msg) => {
            const rawText = msg?.mes || msg?.content || '';
            const cleanText = String(rawText).replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
            if (isLobbySystemNoise(msg, cleanText)) return;
            const speaker = msg?.is_user ? userName : charName;
            lines.push(`${speaker}: ${cleanText.substring(0, 180)}`);
        });
        chatHistory = lines.slice(-10).join('\n');
    }

    const promptManager = window.VirtualPhone?.promptManager;
    if (!promptManager) {
        throw new Error('PromptManager 未初始化');
    }
    if (!promptManager._loaded && typeof promptManager.ensureLoaded === 'function') {
        promptManager.ensureLoaded();
    }

    const loadContactsPrompt = promptManager.getPromptForFeature('wechat', 'loadContacts');
    if (!loadContactsPrompt) {
        throw new Error('未找到智能加载联系人提示词');
    }

    const messages = [];

    await window.VirtualPhone?.worldbookManager?.appendWorldbookMessages?.(messages, 'wechat');

    const charCardParts = [
        `【当前主角角色卡】`,
        `姓名：${charName}`,
        description ? `描述：${description}` : '',
        personality ? `性格：${personality}` : '',
        scenario ? `场景/背景：${scenario}` : '',
        systemPrompt ? `系统提示词：${systemPrompt}` : '',
        firstMes ? `开场白：${firstMes}` : '',
        mesExample ? `对话示例：${mesExample}` : ''
    ].filter(Boolean);
    messages.push({
        role: 'system',
        content: charCardParts.join('\n')
    });

    messages.push({
        role: 'system',
        content: `【最近聊天记录】\n${chatHistory || '暂无聊天记录'}`
    });

    messages.push({
        role: 'system',
        content: '以上是故事的参考背景。现在你是一个数据分析助手，不是角色扮演AI。请根据以下用户信息、最近聊天记录和上方故事背景，生成专属于用户的微信联系人列表、群聊和手机初始时间。'
    });

    const userInfoParts = [
        `【用户信息】`,
        `姓名：${userName}`,
        persona || '暂无用户信息'
    ];
    messages.push({
        role: 'system',
        content: userInfoParts.join('\n')
    });

    if (lobbySelection.isLobby) {
        const selectedCharacterText = lobbySelection.characters.length > 0
            ? this._truncateAiContextText(
                lobbySelection.characters.map(item => this._formatLobbyCharacterDetail(item)).join('\n'),
                3500
            )
            : '未勾选角色卡';
        const selectedGroupText = lobbySelection.groups.length > 0
            ? lobbySelection.groups.map(item => {
                const members = Array.isArray(item.members) && item.members.length > 0 ? `：${item.members.join('、')}` : '';
                return `${item.name}${members}`;
            }).join('；')
            : '未勾选用户组';
        const selectedUserHint = lobbyUsers.length > 0
            ? `\n大厅用户：${lobbyUsers.join('、')}\n主用户（优先视角）：${primaryLobbyUser}`
            : '\n大厅用户：未勾选';
        messages.push({
            role: 'system',
            content: `【大厅联动白名单】\n仅允许使用下列对象构建联系人与群聊。\n角色卡详情：\n${selectedCharacterText}\n用户组：${selectedGroupText}${selectedUserHint}`
        });
    }

    const lobbyHardRule = lobbySelection.isLobby
        ? '\n\n【大厅模式硬规则】\n当前是大厅模式。请将上面所有char信息创建联系人，不得遗漏。不需要为user创建其他联系人。'
        : '';
    messages.push({
        role: 'user',
        content: `${loadContactsPrompt}${lobbyHardRule}`
    });
    return messages;
}

// 🔧 辅助方法：判断是否可能是人名
isPossibleName(str) {
    if (!str || typeof str !== 'string') return false;
    
    const s = str.trim();
    
    // 长度检查
    if (s.length < 2 || s.length > 10) return false;
    
    // 排除系统字段
    if (this.isSystemField(s)) return false;
    
    // 排除纯数字
    if (/^\d+$/.test(s)) return false;
    
    // 排除包含特殊符号的
    if (/[【】\{\}\[\]<>\/\\]/.test(s)) return false;
    
    // 中文名字规则（2-4个汉字）
    if (/^[\u4e00-\u9fa5]{2,4}$/.test(s)) return true;
    
    // 称呼类
    if (['妈妈', '爸爸', '爷爷', '奶奶', '老师', '同学', '朋友', '同事', '老板'].includes(s)) return true;
    
    // 带姓氏的可能性更大
    const commonSurnames = ['张', '王', '李', '赵', '刘', '陈', '杨', '黄', '周', '吴', '徐', '孙', '马', '朱', '胡'];
    if (commonSurnames.some(surname => s.startsWith(surname))) return true;
    
    return false;
}

// 🔧 辅助方法：判断是否是系统字段
isSystemField(str) {
    if (!str) return true;
    
    const systemKeywords = [
        '时代', '天气', '地点', '年龄', '全局时间', '待办', '区域', '方位', 
        '生理', '物品', '静态', '动态', '状态', '数值', '日期', '时间',
        '服装', '服饰', '佩戴', '位置', '当前', '主角', '用户', 'NPC'
    ];
    
    return systemKeywords.some(keyword => str.includes(keyword));
}
    
async sendToAI(prompt) {
        try {
            const context = typeof SillyTavern !== 'undefined' ? SillyTavern.getContext() : null;
            if (!context) throw new Error('无法获取 SillyTavern 上下文');

            const messages = Array.isArray(prompt)
                ? prompt
                : [
                    { role: 'system', content: '你是一个数据分析助手，不要进行角色扮演。严格遵循用户消息中的输出格式要求。' },
                    { role: 'user', content: prompt }
                ];

            // 🚀 核心：移交 ApiManager 处理
            const apiManager = window.VirtualPhone?.apiManager;
            if (!apiManager) throw new Error('API Manager 未初始化');

            const result = await apiManager.callAI(messages, { appId: 'wechat' });

            if (!result.success) {
                throw new Error(result.error);
            }

            return result.summary; // 直接返回字符串，后续逻辑会自动解析 JSON

        } catch (error) {
            console.error('❌ [AI调用] 失败:', error);
            throw error;
        }
    }
    
// 📥 解析AI返回（正则版）
parseAIResponse(text) {
    if (!text || typeof text !== 'string') {
        throw new Error('AI 返回为空');
    }

    const initMatch = text.match(/<初始化设定>([\s\S]*?)<\/初始化设定>/);
    if (!initMatch) {
        throw new Error('未找到 <初始化设定> 标签');
    }
    const initText = initMatch[1];

    const normalizeParsedGender = (value = '') => {
        const raw = String(value || '').trim().toLowerCase();
        if (/^(男|男性|男生|男孩|male|m|boy)$/.test(raw)) return 'male';
        if (/^(女|女性|女生|女孩|female|f|girl)$/.test(raw)) return 'female';
        return 'unknown';
    };
    const stripInlineGender = (value = '') => {
        let textValue = String(value || '').trim();
        textValue = textValue.replace(/\s*(?:-|—|–|：|:|=|＝)\s*(?:性别\s*[:：]?\s*)?(男|男性|男生|男孩|女|女性|女生|女孩|male|female|m|f|boy|girl)\s*$/i, '').trim();
        textValue = textValue.replace(/\s*(?:性别\s*[:：]\s*)(男|男性|男生|男孩|女|女性|女生|女孩|male|female|m|f|boy|girl)\s*$/i, '').trim();
        textValue = textValue.replace(/\s*性别\s*$/i, '').trim();
        return textValue;
    };
    const parseContactLine = (line = '') => {
        let rawLine = String(line || '').trim();
        if (!rawLine) return null;

        let gender = 'unknown';
        const genderMatch = rawLine.match(/\s*(?:-|—|–|：|:|=|＝)\s*(?:性别\s*[:：]?\s*)?(男|男性|男生|男孩|女|女性|女生|女孩|male|female|m|f|boy|girl)\s*$/i)
            || rawLine.match(/\s*(?:性别\s*[:：]\s*)(男|男性|男生|男孩|女|女性|女生|女孩|male|female|m|f|boy|girl)\s*$/i);
        if (genderMatch) {
            gender = normalizeParsedGender(genderMatch[1]);
            rawLine = stripInlineGender(rawLine);
        }

        let name = rawLine;
        let relation = '';
        const relationMatch = rawLine.match(/^(.+?)\s*[（(]\s*([^()（）]+)\s*[）)]\s*$/);
        if (relationMatch) {
            name = relationMatch[1].trim();
            relation = relationMatch[2].trim();
        }
        name = stripInlineGender(name);
        relation = stripInlineGender(relation);
        if (!name) return null;
        return {
            name,
            avatar: '',
            relation,
            remark: '',
            gender
        };
    };

    const groupBlockMatch = initText.match(/---【微信群】---([\s\S]*?)(?=---【微信好友】---)/);
    if (!groupBlockMatch) {
        throw new Error('未找到微信群段落');
    }
    const parseMemberList = (raw) => {
        return String(raw || '')
            .split(/[、,，/|；;]+/)
            .map(s => s.trim())
            .map(s => stripInlineGender(s))
            .map(s => s.replace(/\s*[（(][^()（）]+[）)]\s*$/g, '').trim())
            .filter(Boolean);
    };
    const groups = groupBlockMatch[1]
        .split('\n')
        .map(line => line.replace(/^\s*\d+\.\s*/, '').replace(/^[\-•]\s*/, '').trim())
        .filter(Boolean)
        .map(rawLine => {
            let name = rawLine;
            let members = [];

            // 格式1：群名（成员1、成员2）/ 群名（成员1）
            const withParenMatch = rawLine.match(/^(.+?)\s*[（(]\s*([\s\S]+)\s*[）)]\s*$/);
            if (withParenMatch) {
                name = withParenMatch[1].trim();
                members = parseMemberList(withParenMatch[2]);
            } else {
                // 格式2：群名: 成员1、成员2 / 群名-成员: 成员1、成员2 / 群名: 成员1
                const withColonMatch = rawLine.match(/^(.+?)(?:[：:\-]\s*成员)?[：:]\s*(.+)$/);
                if (withColonMatch) {
                    name = withColonMatch[1].trim();
                    members = parseMemberList(withColonMatch[2]);
                }
            }

            return {
                name,
                avatar: '',
                members: Array.from(new Set(members))
            };
        })
        .filter(g => g.name);

    const contactBlockMatch = initText.match(/---【微信好友】---([\s\S]*?)(?=---【初始时间】---)/);
    if (!contactBlockMatch) {
        throw new Error('未找到微信好友段落');
    }
    const contacts = contactBlockMatch[1]
        .split('\n')
        .map(line => line.replace(/^\s*\d+\.\s*/, '').replace(/^[\-•]\s*/, '').trim())
        .filter(Boolean)
        .map(rawLine => parseContactLine(rawLine))
        .filter(Boolean);

    const timeBlockMatch = initText.match(/---【初始时间】---([\s\S]*)/);
    if (!timeBlockMatch) {
        throw new Error('未找到初始时间段落');
    }
    const timeBlock = timeBlockMatch[1];

    // 🔥 核心修复：年份改为 \d{1,8}，支持 1年 到 99999999年 的修仙/科幻/古代背景
    // 允许年月日和时间之间有任意空格，支持中文冒号
    let datetimeLineMatch = timeBlock.match(/年月日[：:]\s*(\d{1,8}年[0-9]{1,2}月[0-9]{1,2}日)\s*([0-9]{1,2}[:：][0-9]{2})/);
    const weekdayLineMatch = timeBlock.match(/星期[：:]\s*(?:星期|周)?([一二三四五六日天])/);
    
    if (!datetimeLineMatch) {
        // 兜底方案：如果找不到带"年月日："前缀的，直接在段落里找时间格式
        const fallbackMatch = timeBlock.match(/(\d{1,8}年[0-9]{1,2}月[0-9]{1,2}日)\s*([0-9]{1,2}[:：][0-9]{2})/);
        if (!fallbackMatch) {
            throw new Error('初始时间格式不完整：AI未按格式返回 年月日 HH:mm');
        }
        datetimeLineMatch = [fallbackMatch[0], fallbackMatch[1], fallbackMatch[2]];
    }

    let weekdayStr = '星期一'; // 兜底默认值
    if (weekdayLineMatch) {
        weekdayStr = '星期' + weekdayLineMatch[1];
    } else {
        // 二次兜底：如果没抓到"星期："前缀，直接全文匹配
        const fallbackWeekday = timeBlock.match(/(星期|周)([一二三四五六日天])/);
        if (fallbackWeekday) {
            weekdayStr = '星期' + fallbackWeekday[2];
        }
    }

    const initialTime = {
        date: datetimeLineMatch[1],
        time: datetimeLineMatch[2].replace('：', ':'), // 兼容中文冒号
        weekday: weekdayStr
    };

    if (contacts.length === 0 && groups.length === 0) {
        throw new Error('未解析到任何联系人或群聊');
    }

    return { contacts, groups, initialTime };
}
    
    // 🎨 根据名字和关系猜测头像
    guessAvatar(name, relation) {
        const relationMap = {
            '妈妈': '👩', '母亲': '👩', 
            '爸爸': '👨', '父亲': '👨',
            '哥哥': '👨', '弟弟': '👨', '姐姐': '👩', '妹妹': '👩',
            '老师': '👨‍🏫', '教授': '👨‍🏫',
            '同事': '👔', '上司': '💼', '老板': '💼',
            '朋友': '👤', '同学': '🎓',
            '医生': '👨‍⚕️', '护士': '👩‍⚕️'
        };
        
        for (const [key, emoji] of Object.entries(relationMap)) {
            if (relation.includes(key)) {
                return emoji;
            }
        }
        
        // 根据性别猜测
        if (name.includes('女') || name.includes('小红') || name.includes('小芳')) {
            return '👩';
        }
        if (name.includes('男') || name.includes('小明') || name.includes('小刚')) {
            return '👨';
        }
        
        return '👤';
    }

    getFirstLetter(name) {
        if (!name || name.length === 0) return '#';

        const firstChar = name[0];

        // 英文字母直接返回大写
        if (/[a-zA-Z]/.test(firstChar)) {
            return firstChar.toUpperCase();
        }

        // 数字归到#
        if (/\d/.test(firstChar)) {
            return '#';
        }

        // 汉字使用中文拼音排序规则取首字母。
        const code = firstChar.charCodeAt(0);

        // 常用汉字区域 (0x4E00 - 0x9FA5)
        if (code >= 0x4E00 && code <= 0x9FA5) {
            return this.getChinesePinyinInitial(firstChar) || '#';
        }

        return '#';
    }

    // 获取汉字拼音首字母（常见多音姓氏优先，其余按拼音规则排序）
    getChinesePinyinInitial(char) {
        // 优先使用精确映射
        const exactMap = {
            // 常见姓氏和名字用字
            '艾': 'A', '安': 'A', '敖': 'A', '奥': 'A', '阿': 'A', '爱': 'A', '昂': 'A',
            '白': 'B', '柏': 'B', '班': 'B', '包': 'B', '鲍': 'B', '贝': 'B', '毕': 'B', '卞': 'B', '边': 'B', '冰': 'B', '波': 'B', '博': 'B',
            '蔡': 'C', '曹': 'C', '岑': 'C', '柴': 'C', '昌': 'C', '常': 'C', '车': 'C', '陈': 'C', '成': 'C', '程': 'C', '池': 'C', '储': 'C', '楚': 'C', '褚': 'C', '崔': 'C', '春': 'C', '辰': 'C', '沧': 'C', '苍': 'C',
            '戴': 'D', '邓': 'D', '狄': 'D', '刁': 'D', '丁': 'D', '董': 'D', '窦': 'D', '杜': 'D', '段': 'D', '大': 'D', '德': 'D', '冬': 'D',
            '鄂': 'E', '恩': 'E', '尔': 'E',
            '樊': 'F', '范': 'F', '方': 'F', '房': 'F', '费': 'F', '冯': 'F', '封': 'F', '凤': 'F', '伏': 'F', '扶': 'F', '符': 'F', '傅': 'F', '付': 'F', '富': 'F', '芳': 'F', '飞': 'F', '风': 'F',
            '盖': 'G', '甘': 'G', '高': 'G', '戈': 'G', '葛': 'G', '耿': 'G', '弓': 'G', '龚': 'G', '宫': 'G', '巩': 'G', '贡': 'G', '勾': 'G', '古': 'G', '谷': 'G', '顾': 'G', '关': 'G', '管': 'G', '郭': 'G', '桂': 'G', '光': 'G', '国': 'G',
            '韩': 'H', '杭': 'H', '郝': 'H', '何': 'H', '贺': 'H', '赫': 'H', '衡': 'H', '洪': 'H', '侯': 'H', '胡': 'H', '花': 'H', '华': 'H', '滑': 'H', '怀': 'H', '黄': 'H', '惠': 'H', '霍': 'H', '海': 'H', '红': 'H', '虎': 'H', '辉': 'H',
            '姬': 'J', '嵇': 'J', '吉': 'J', '汲': 'J', '籍': 'J', '纪': 'J', '季': 'J', '贾': 'J', '简': 'J', '江': 'J', '姜': 'J', '蒋': 'J', '焦': 'J', '金': 'J', '靳': 'J', '荆': 'J', '景': 'J', '居': 'J', '鞠': 'J', '嘉': 'J', '佳': 'J', '杰': 'J', '静': 'J', '俊': 'J', '军': 'J', '君': 'J', '见': 'J',
            '康': 'K', '柯': 'K', '孔': 'K', '寇': 'K', '匡': 'K', '况': 'K', '邝': 'K', '凯': 'K', '可': 'K',
            '赖': 'L', '蓝': 'L', '郎': 'L', '劳': 'L', '雷': 'L', '冷': 'L', '黎': 'L', '李': 'L', '厉': 'L', '利': 'L', '连': 'L', '廉': 'L', '梁': 'L', '林': 'L', '凌': 'L', '令': 'L', '刘': 'L', '柳': 'L', '龙': 'L', '娄': 'L', '卢': 'L', '鲁': 'L', '陆': 'L', '路': 'L', '吕': 'L', '栾': 'L', '伦': 'L', '罗': 'L', '骆': 'L', '兰': 'L', '乐': 'L', '丽': 'L', '亮': 'L', '琳': 'L', '玲': 'L', '露': 'L', '璐': 'L', '老': 'L', '里': 'L',
            '麻': 'M', '马': 'M', '满': 'M', '毛': 'M', '茅': 'M', '梅': 'M', '孟': 'M', '糜': 'M', '米': 'M', '宓': 'M', '苗': 'M', '闵': 'M', '明': 'M', '缪': 'M', '莫': 'M', '牟': 'M', '母': 'M', '木': 'M', '穆': 'M', '慕': 'M', '美': 'M', '敏': 'M', '梦': 'M', '妙': 'M',
            '那': 'N', '南': 'N', '倪': 'N', '聂': 'N', '宁': 'N', '牛': 'N', '钮': 'N', '农': 'N', '娜': 'N', '妮': 'N', '念': 'N',
            '欧': 'O', '区': 'O',
            '潘': 'P', '庞': 'P', '裴': 'P', '彭': 'P', '皮': 'P', '平': 'P', '蒲': 'P', '濮': 'P', '朴': 'P', '鹏': 'P', '佩': 'P',
            '戚': 'Q', '齐': 'Q', '祁': 'Q', '钱': 'Q', '强': 'Q', '乔': 'Q', '秦': 'Q', '丘': 'Q', '邱': 'Q', '裘': 'Q', '屈': 'Q', '瞿': 'Q', '全': 'Q', '权': 'Q', '琪': 'Q', '琴': 'Q', '青': 'Q', '清': 'Q', '晴': 'Q', '庆': 'Q',
            '冉': 'R', '饶': 'R', '任': 'R', '荣': 'R', '容': 'R', '茹': 'R', '阮': 'R', '芮': 'R', '瑞': 'R', '蕊': 'R', '若': 'R', '然': 'R', '日': 'R',
            '桑': 'S', '沙': 'S', '山': 'S', '单': 'S', '尚': 'S', '邵': 'S', '佘': 'S', '申': 'S', '沈': 'S', '盛': 'S', '施': 'S', '石': 'S', '史': 'S', '舒': 'S', '束': 'S', '司': 'S', '宋': 'S', '苏': 'S', '孙': 'S', '索': 'S', '思': 'S', '诗': 'S', '淑': 'S', '书': 'S', '帅': 'S', '双': 'S', '爽': 'S', '水': 'S', '顺': 'S', '松': 'S', '素': 'S', '小': 'X',
            '谈': 'T', '谭': 'T', '汤': 'T', '唐': 'T', '陶': 'T', '滕': 'T', '田': 'T', '童': 'T', '佟': 'T', '涂': 'T', '屠': 'T', '天': 'T', '甜': 'T', '婷': 'T', '亭': 'T', '庭': 'T', '桐': 'T',
            '万': 'W', '汪': 'W', '王': 'W', '危': 'W', '韦': 'W', '卫': 'W', '魏': 'W', '温': 'W', '文': 'W', '翁': 'W', '邬': 'W', '巫': 'W', '吴': 'W', '伍': 'W', '武': 'W', '薇': 'W', '微': 'W', '伟': 'W', '炜': 'W', '维': 'W', '威': 'W', '婉': 'W', '皖': 'W', '晚': 'W',
            '奚': 'X', '席': 'X', '习': 'X', '夏': 'X', '项': 'X', '萧': 'X', '肖': 'X', '谢': 'X', '辛': 'X', '邢': 'X', '熊': 'X', '徐': 'X', '许': 'X', '宣': 'X', '薛': 'X', '荀': 'X', '小': 'X', '晓': 'X', '笑': 'X', '心': 'X', '欣': 'X', '新': 'X', '星': 'X', '馨': 'X', '秀': 'X', '雪': 'X', '旭': 'X', '轩': 'X', '萱': 'X', '璇': 'X', '雅': 'Y',
            '严': 'Y', '颜': 'Y', '言': 'Y', '阎': 'Y', '晏': 'Y', '燕': 'Y', '杨': 'Y', '羊': 'Y', '仰': 'Y', '姚': 'Y', '叶': 'Y', '伊': 'Y', '易': 'Y', '殷': 'Y', '尹': 'Y', '应': 'Y', '英': 'Y', '游': 'Y', '尤': 'Y', '于': 'Y', '余': 'Y', '俞': 'Y', '虞': 'Y', '元': 'Y', '袁': 'Y', '岳': 'Y', '云': 'Y', '月': 'Y', '悦': 'Y', '越': 'Y', '瑶': 'Y', '怡': 'Y', '依': 'Y', '宜': 'Y', '艺': 'Y', '忆': 'Y', '义': 'Y', '亦': 'Y', '奕': 'Y', '逸': 'Y', '毅': 'Y', '莹': 'Y', '盈': 'Y', '颖': 'Y', '映': 'Y', '永': 'Y', '咏': 'Y', '勇': 'Y', '友': 'Y', '有': 'Y', '又': 'Y', '右': 'Y', '幼': 'Y', '羽': 'Y', '雨': 'Y', '语': 'Y', '玉': 'Y', '育': 'Y', '郁': 'Y', '煜': 'Y', '裕': 'Y', '豫': 'Y', '渊': 'Y', '媛': 'Y', '缘': 'Y', '远': 'Y', '苑': 'Y', '愿': 'Y', '韵': 'Y',
            '臧': 'Z', '曾': 'Z', '翟': 'Z', '詹': 'Z', '湛': 'Z', '张': 'Z', '章': 'Z', '赵': 'Z', '甄': 'Z', '郑': 'Z', '钟': 'Z', '仲': 'Z', '周': 'Z', '朱': 'Z', '祝': 'Z', '竺': 'Z', '诸': 'Z', '庄': 'Z', '卓': 'Z', '邹': 'Z', '祖': 'Z', '左': 'Z', '子': 'Z', '梓': 'Z', '紫': 'Z', '自': 'Z', '字': 'Z', '宗': 'Z', '姿': 'Z', '智': 'Z', '志': 'Z', '芝': 'Z', '之': 'Z', '知': 'Z', '直': 'Z', '芷': 'Z', '止': 'Z', '至': 'Z', '致': 'Z', '稚': 'Z', '珍': 'Z', '真': 'Z', '振': 'Z', '镇': 'Z', '争': 'Z', '正': 'Z', '政': 'Z', '哲': 'Z', '喆': 'Z', '辙': 'Z', '者': 'Z', '这': 'Z', '浙': 'Z', '兆': 'Z', '照': 'Z', '召': 'Z', '朝': 'Z', '长': 'Z', '忠': 'Z', '中': 'Z', '众': 'Z', '舟': 'Z', '州': 'Z', '洲': 'Z', '重': 'Z', '竹': 'Z', '珠': 'Z', '株': 'Z', '主': 'Z', '柱': 'Z', '助': 'Z', '住': 'Z', '注': 'Z', '著': 'Z', '筑': 'Z', '铸': 'Z', '祝': 'Z', '驻': 'Z', '专': 'Z', '转': 'Z', '撰': 'Z', '赚': 'Z', '桩': 'Z', '装': 'Z', '壮': 'Z', '追': 'Z', '准': 'Z', '卓': 'Z', '拙': 'Z', '茁': 'Z', '着': 'Z', '灼': 'Z'
        };

        if (exactMap[char]) {
            return exactMap[char];
        }

        return getPinyinInitialByGb2312(char) || getPinyinInitialByCollation(char);
    }

    // 🗑️ 删除消息
    deleteMessage(chatId, messageIndex) {
        if (this.data.messages[chatId] && this.data.messages[chatId][messageIndex]) {
            const deletedMsg = this.data.messages[chatId][messageIndex];
            const deletedMessages = [deletedMsg];

            /* [v4.104.0 · R13-O8] 先落回收站。批量上下文里只暂存（见 _recycleBatch），
             *   单条删除时立即写盘。kind 记 'message'，meta 带 chatId + index ——
             *   **chatId 是必需的**：只存消息本身的话，恢复时不知道该放回哪个会话。 */
            const binSpec = {
                app: 'wechat_message',
                kind: 'message',
                id: String(deletedMsg?.id || (chatId + ':' + messageIndex)),
                label: String(this.getMessagePreview ? this.getMessagePreview(deletedMsg) : '')
                    .replace(/\s+/g, ' ').slice(0, 40),
                payload: deletedMsg,
                meta: { chatId: String(chatId || ''), index: messageIndex },
                hard: () => {}
            };
            if (Array.isArray(this._recycleBatch)) this._recycleBatch.push(binSpec);
            else recycleBin.softDelete(this.storage, binSpec);

            // 🔥 如果删除的是通话记录(call_record)，同时删除相关的通话文字(call_text)
            if (deletedMsg.type === 'call_record') {
                const callType = deletedMsg.callType;
                const callTime = deletedMsg.time;

                // 找到这个通话记录之前连续的 call_text 消息并删除
                // 从当前位置往前找，删除同一通话的 call_text
                let i = messageIndex - 1;
                while (i >= 0) {
                    const msg = this.data.messages[chatId][i];
                    if (msg.type === 'call_text' && msg.callType === callType) {
                        // 同一类型的通话文字，删除
                        deletedMessages.push(msg);
                        this.data.messages[chatId].splice(i, 1);
                        messageIndex--; // 调整索引
                        i--;
                    } else if (msg.type === 'call_text') {
                        // 不同类型的通话文字，停止
                        break;
                    } else {
                        // 遇到其他类型消息，停止
                        break;
                    }
                }
            }

            // 删除目标消息
            this.data.messages[chatId].splice(messageIndex, 1);
            this._cleanupManagedImagesForDeletedMessages(deletedMessages);

            // 🔥 更新聊天列表的 lastMessage
            const chat = this.getChat(chatId);
            if (chat) {
                const messages = this.data.messages[chatId];
                if (messages && messages.length > 0) {
                    // 获取新的最后一条消息
                    const lastMsg = messages[messages.length - 1];
                    chat.lastMessage = this.getMessagePreview(lastMsg);
                    chat.time = lastMsg.time;
                    chat.date = lastMsg.date || '';
                } else {
                    // 没有消息了
                    chat.lastMessage = '';
                    chat.time = '';
                    chat.date = '';
                }
            }

            // 🔥 标记消息已修改
            this._messagesDirty[chatId] = true;

            // 🔥 完全重置 TimeManager，让它重新从消息中计算最新时间
            window.VirtualPhone?.timeManager?.resetTime();

            this.saveData();
        }
    }

    // 🗑️ 按消息 ID 批量删除，供聊天多选模式使用
    deleteMessagesByIds(chatId, messageIds = []) {
        const safeChatId = String(chatId || '').trim();
        const ids = Array.from(new Set(
            (Array.isArray(messageIds) ? messageIds : [])
                .map(id => String(id || '').trim())
                .filter(Boolean)
        ));
        if (!safeChatId || ids.length === 0) return 0;

        this.getMessages(safeChatId);
        let deletedCount = 0;

        /* [v4.104.0 · R13-O8] 批量上下文：回收站只暂存，末尾一次落盘 */
        const outer = this._recycleBatch;
        this._recycleBatch = [];
        try {
            ids.forEach((id) => {
                const messages = this.data.messages[safeChatId] || [];
                const index = messages.findIndex(msg => String(msg?.id || '').trim() === id);
                if (index === -1) return;
                this.deleteMessage(safeChatId, index);
                deletedCount++;
            });
        } finally {
            const specs = this._recycleBatch;
            this._recycleBatch = outer;
            if (!Array.isArray(outer) && specs.length) recycleBin.softDeleteMany(this.storage, specs);
            else if (Array.isArray(outer)) outer.push.apply(outer, specs);
        }

        return deletedCount;
    }

    // 🗑️ 从指定消息开始，一直删除到当前聊天末尾
    deleteMessagesFromId(chatId, messageId) {
        const safeChatId = String(chatId || '').trim();
        const safeMessageId = String(messageId || '').trim();
        if (!safeChatId || !safeMessageId) return 0;

        this.getMessages(safeChatId);
        const messages = this.data.messages[safeChatId] || [];
        const startIndex = messages.findIndex(msg => String(msg?.id || '').trim() === safeMessageId);
        if (startIndex === -1) return 0;

        let deletedCount = 0;
        /* [v4.104.0 · R13-O8] 同上：从这条删到尾可能几千条，回收站只在末尾写一次。
         *   越界保护靠原条件（length > startIndex），不改判定 —— 本项只加落盘方式。 */
        const outer = this._recycleBatch;
        this._recycleBatch = [];
        try {
            while ((this.data.messages[safeChatId] || []).length > startIndex) {
                this.deleteMessage(safeChatId, startIndex);
                deletedCount++;
            }
        } finally {
            const specs = this._recycleBatch;
            this._recycleBatch = outer;
            if (!Array.isArray(outer) && specs.length) recycleBin.softDeleteMany(this.storage, specs);
            else if (Array.isArray(outer)) outer.push.apply(outer, specs);
        }

        return deletedCount;
    }

    // 🗑️ 清空聊天的所有消息
    clearMessages(chatId) {
        if (this.data.messages[chatId]) {
            const deletedMessages = Array.isArray(this.data.messages[chatId]) ? [...this.data.messages[chatId]] : [];
            // 清空消息数组
            this.data.messages[chatId] =[];
            this._cleanupManagedImagesForDeletedMessages(deletedMessages);

            // 更新聊天列表信息
            const chat = this.getChat(chatId);
            if (chat) {
                chat.lastMessage = '';
                chat.time = '';
                chat.date = '';
                chat.unread = 0;
                
                // 🔥 核心防御：记录清空发生时的酒馆正文层数，防止旧楼层标签亡灵复活
                try {
                    const context = typeof SillyTavern !== 'undefined' && SillyTavern.getContext ? SillyTavern.getContext() : null;
                    if (context && context.chat) {
                        chat.clearedAt_tavernIndex = context.chat.length - 1;
                    }
                } catch(e) {}
            }

            // 标记消息已修改
            this._messagesDirty[chatId] = true;
            this._removeWalletTransactionsForChat(chatId);

            // 🔥 完全重置 TimeManager，让它重新从消息中计算最新时间
            window.VirtualPhone?.timeManager?.resetTime();

            this.saveData();
        }
    }
     
    // 精确替换某一酒馆楼层产出的微信正文消息，用于用户手动编辑正文 <wechat> 后重放该楼层。
    removeMainChatTagMessagesAtFloor(targetTavernIndex) {
        const targetIndex = Number.parseInt(targetTavernIndex, 10);
        if (!Number.isFinite(targetIndex) || targetIndex < 0) return false;

        const allChats = this.data.chats || [];
        allChats.forEach(chat => {
            if (chat && chat.id) {
                this.getMessages(chat.id);
            }
        });

        let isDirty = false;
        const deletedMessages = [];

        for (const chatId in this.data.messages) {
            const messages = Array.isArray(this.data.messages[chatId]) ? this.data.messages[chatId] : [];
            const originalLen = messages.length;
            this.data.messages[chatId] = messages.filter(m => {
                if (!m?.fromMainChatTag) return true;
                const shouldDelete = Number(m.tavernMessageIndex) === targetIndex;
                if (shouldDelete) deletedMessages.push(m);
                return !shouldDelete;
            });

            if (this.data.messages[chatId].length !== originalLen) {
                this._messagesDirty[chatId] = true;
                isDirty = true;

                const chat = this.getChat(chatId);
                if (chat) {
                    const remaining = this.data.messages[chatId];
                    const latestPreviewMsg = [...remaining].reverse().find(msg =>
                        msg && msg.hiddenFromPreview !== true && msg.isTimeMarker !== true && msg.type !== 'time_marker'
                    );
                    chat.unread = 0;
                    if (latestPreviewMsg) {
                        chat.lastMessage = this.getMessagePreview(latestPreviewMsg);
                        chat.time = latestPreviewMsg.time || '';
                        chat.date = latestPreviewMsg.date || '';
                        chat.timestamp = latestPreviewMsg.timestamp || storyTsNow();
                    } else {
                        chat.lastMessage = '';
                        chat.time = '';
                        chat.date = '';
                    }
                }
            }
        }

        if (Array.isArray(this.data.moments)) {
            const originalMomentsLength = this.data.moments.length;
            this.data.moments = this.data.moments.filter(moment => !(
                moment?.fromMainChatTag === true
                && Number(moment.tavernMessageIndex) === targetIndex
            ));
            if (this.data.moments.length !== originalMomentsLength) {
                isDirty = true;
            }
        }

        const walletDirty = this._rollbackWalletTransactions(record =>
            record?.fromMainChatTag === true
            && Number(record.tavernMessageIndex) === targetIndex
        );
        isDirty = isDirty || walletDirty;

        if (isDirty) {
            this._cleanupManagedImagesForDeletedMessages(deletedMessages);
            for (const chatId in this._messagesDirty) {
                if (this._messagesDirty[chatId]) {
                    this._saveMessages(chatId);
                }
            }
            this.saveData();
            globalThis.window?.VirtualPhone?.wechatApp?.syncMomentsUnreadIndicator?.();
            window.VirtualPhone?.timeManager?.resetTime?.();
        }

        window.VirtualPhone?.wangxiangApp?.rollbackWechatAssignmentsAtFloor?.(targetIndex);

        return isDirty;
    }

    // 🔥🔥🔥 强力时光机：物理截断指定楼层及之后的所有微信消息 (完美对齐记忆插件的回档逻辑) 🔥🔥🔥
    rollbackToFloor(targetTavernIndex) {
        if (targetTavernIndex === undefined || targetTavernIndex === null) return;

        // 🔥🔥🔥 核心修复：由于懒加载机制，data.messages 可能是空的！
        // 必须先遍历所有聊天，强制触发 getMessages() 从独立存储加载消息到内存，
        // 否则回滚时遍历空对象，什么都删不掉！
        const allChats = this.data.chats || [];
        allChats.forEach(chat => {
            if (chat && chat.id) {
                this.getMessages(chat.id); // 强制加载到内存
            }
        });

        let isDirty = false;
        const deletedMessages = [];

        for (const chatId in this.data.messages) {
            const originalLen = this.data.messages[chatId].length;

            this.data.messages[chatId] = this.data.messages[chatId].filter(m => {
                // 首楼空会话的特殊保护：
                // 用户先在小手机里发消息时，tavernMessageIndex 会兜底成 0。
                // 首条 AI 正文生成/转线下也会触发 rollbackToFloor(0)，不能把这些本地手机消息误删。
                if (!m.fromMainChatTag) {
                    return true;
                }
                // 只有正文 <wechat>/<回复> 标签同步出来的消息，才跟随酒馆楼层回滚。
                // 小手机线上聊天是独立会话流，不能被正文生成/重抽/滑动清掉。
                if (m.tavernMessageIndex !== undefined && m.tavernMessageIndex >= targetTavernIndex) {
                    deletedMessages.push(m);
                    return false;
                }
                return true;
            });

           // 如果该聊天有被截断的废案，更新状态
            if (this.data.messages[chatId].length !== originalLen) {
                this._messagesDirty[chatId] = true;
                isDirty = true;

                // 更新聊天列表的最后一条消息预览
                const chat = this.getChat(chatId);
                if (chat) {
                    chat.unread = 0; // 🔥 核心修复：发生回档时，必须把未读红点强制清零，消灭幽灵红点！

                    const msgs = this.data.messages[chatId];
                    if (msgs.length > 0) {
                        const lastMsg = msgs[msgs.length - 1];
                        chat.lastMessage = this.getMessagePreview(lastMsg);
                        chat.time = lastMsg.time;
                        chat.date = lastMsg.date || '';
                        chat.timestamp = lastMsg.timestamp || storyTsNow();
                    } else {
                        chat.lastMessage = '';
                        chat.time = '';
                        chat.date = '';
                    }
                }
            }
        }

        if (Array.isArray(this.data.moments)) {
            const originalMomentsLength = this.data.moments.length;
            this.data.moments = this.data.moments.filter(moment => {
                if (moment?.fromMainChatTag !== true) return true;
                const floor = Number(moment.tavernMessageIndex);
                return !Number.isFinite(floor) || floor < Number(targetTavernIndex);
            });
            if (this.data.moments.length !== originalMomentsLength) {
                isDirty = true;
            }
        }

        const walletDirty = this._rollbackWalletTransactions(record =>
            record?.fromMainChatTag === true
            && numOrNull(record.tavernMessageIndex) !== null
            && numOrNull(record.tavernMessageIndex) >= numOrNull(targetTavernIndex)
        );
        isDirty = isDirty || walletDirty;

        window.VirtualPhone?.wangxiangApp?.rollbackWechatAssignmentsToFloor?.(targetTavernIndex);

        // 如果真的发生了回滚，保存并重置时间锚点
        if (isDirty) {
            this._cleanupManagedImagesForDeletedMessages(deletedMessages);
            // 🔥 核心修复：必须同步保存每个被修改的聊天消息，确保存储立即更新
            for (const chatId in this._messagesDirty) {
                if (this._messagesDirty[chatId]) {
                    this._saveMessages(chatId);
                }
            }
            this.saveData();
            globalThis.window?.VirtualPhone?.wechatApp?.syncMomentsUnreadIndicator?.();
            if (window.VirtualPhone?.timeManager) {
                window.VirtualPhone.timeManager.resetTime();
            }
            console.log(`⏪ [微信数据] 时光倒流成功：已抹除第 ${targetTavernIndex} 楼及之后的所有未来数据！`);
            return true; // 🔥 新增：返回 true 表示确实发生了数据回滚
        }
        return false; // 🔥 新增：没删数据则返回 false
    }

    // ✏️ 编辑消息
    editMessage(chatId, messageIndex, newContent) {
        if (this.data.messages[chatId] && this.data.messages[chatId][messageIndex]) {
            const targetMessage = this.data.messages[chatId][messageIndex];
            targetMessage.content = newContent;
            if (targetMessage.type === 'location') {
                targetMessage.locationText = newContent;
            }
            // 🔥 标记消息已修改
            this._messagesDirty[chatId] = true;
            this.saveData();
        }
    }

    // 🎨 设置聊天背景
    setChatBackground(chatId, background) {
        const chat = this.getChat(chatId);
        if (chat) {
            chat.background = this._normalizeChatBackground(background);
            chat.globalChatBackgroundSyncRevision = this._getGlobalChatBackgroundSyncRevision();
            this.saveData();
        }
    }

    // 🗑️ 删除聊天
    deleteChat(chatId) {
        this.getMessages(chatId);
        const deletedMessages = Array.isArray(this.data.messages[chatId]) ? [...this.data.messages[chatId]] : [];
        /* [v4.104.0 · R13-O8] 整个会话进回收站：payload = 会话元信息 + 它的全部消息。
         *   一次删除动的是「联系人 + 所有聊天记录」，最贵的一类操作，必须能回来。
         *   消息**不逐条**再进一次回收站（那样恢复会变成「恢复会话 + 恢复几千条消息」两套
         *   互相打架的路径）；恢复器按 meta 一次性写回。 */
        const chatMeta = (Array.isArray(this.data.chats) ? this.data.chats : [])
            .find(c => String(c?.id || '') === String(chatId || '')) || null;
        if (chatMeta) {
            recycleBin.softDelete(this.storage, {
                app: 'wechat_chat',
                kind: 'chat',
                id: String(chatMeta.id || chatId),
                label: String(chatMeta.name || chatMeta.contactName || '').slice(0, 40),
                payload: { chat: chatMeta, messages: deletedMessages },
                meta: { chatId: String(chatMeta.id || chatId) },
                hard: () => {}
            });
        }
        this.data.chats = this.data.chats.filter(c => c.id !== chatId);
        delete this.data.messages[chatId];
        this._removeWalletTransactionsForChat(chatId);
        this._cleanupManagedImagesForDeletedMessages(deletedMessages);

        // 🔥 同时删除独立存储的消息
        try {
            const msgKey = this._getMessageKey(chatId);
            this.storage.set(msgKey, null, false);
        } catch (e) {
            console.warn(`⚠️ 删除聊天 ${chatId} 的消息存储失败:`, e);
        }

        // 清除加载和脏标记
        delete this._messagesLoaded[chatId];
        delete this._messagesDirty[chatId];

        this.saveData();
    }
    
    /** [v4.104.0 · R13-O8] 回收站写回口：单条消息回原会话原位置（chatId 从 meta 取） */
    _restoreMessageFromBin(payload, meta) {
        if (!payload || typeof payload !== 'object') return false;
        const chatId = String((meta && meta.chatId) || '').trim();
        if (!chatId) return false;
        this.getMessages(chatId);
        if (!Array.isArray(this.data.messages[chatId])) this.data.messages[chatId] = [];
        const mid = String(payload?.id || '').trim();
        const dup = mid ? this.data.messages[chatId].find(m => String(m?.id || '').trim() === mid) : null;
        if (dup) {
            /* [v4.121.0 · R14-O6] 同 id 已在会话里：逐字相同 ⇒ 幂等重放，回成功；
             *   不同 ⇒ 真冲突（同 id 不可能是两条不同消息，说明有新写入撞了号），
             *   如实说不覆盖、回收站条目留着。 */
            if (recycleBin.samePayload(dup, payload)) return true;
            return recycleBin.restoreConflict();
        }
        const at = Number(meta && meta.index);
        if (Number.isFinite(at) && at >= 0 && at <= this.data.messages[chatId].length) {
            this.data.messages[chatId].splice(at, 0, payload);
        } else {
            this.data.messages[chatId].push(payload);
        }
        this._messagesDirty[chatId] = true;
        this.saveData();
        return true;
    }

    /** [v4.104.0 · R13-O8] 回收站写回口：整个会话 + 它的全部消息一起回来
     *   【v4.121.0 · R14-O6 修复】原实现是 `this.data.messages[chatId] = msgs` ——
     *   **整份覆盖**。实测（R14-O6 探针）：
     *
     *       删会话 c1（含 m1/m2）→ 用户又建了同 id 的会话并聊了 n1
     *       → 恢复：「ok:true, 已恢复」
     *       → chats: [{"id":"c1","name":"A群（新建）"}]      ← 新会话元信息保住了
     *       → messages.c1: [m1, m2]                          ← 新消息 n1 没了
     *
     *   用户看到的是「恢复成功」，实际丢的是**删除之后新写的内容**。
     *   本仓最贵的那族缺陷形态：不报错、只是默默少了东西。
     *   故改为按 id **合并**：旧消息回来、新消息保留；同 id 以恢复的那份为准
     *   （它才是用户当初删掉的原件，新会话里若有同 id 说明是复用了旧 id 的新记录，
     *   这种撞号留旧的那份更能保证「恢复 = 回到删除前」这条语义）。
     */
    _restoreChatFromBin(payload) {
        if (!payload || typeof payload !== 'object') return false;
        const chat = payload.chat;
        const chatId = String(chat?.id || '').trim();
        if (!chatId) return false;
        const msgs = Array.isArray(payload.messages) ? payload.messages : [];
        const current = Array.isArray(this.data.messages[chatId]) ? this.data.messages[chatId] : [];
        /* [v4.121.0 · R14-O6] 先做**冲突检查**、后写任何东西。
         *   同 id 在恢复批次与现存消息里各有一条、且内容不同 ⇒ 这是撞号（不是幂等重放），
         *   保留哪一份都会静默丢掉另一份 ⇒ 如实说不覆盖，回收站条目留着，
         *   用户先处理现有那条再来恢复。这一检查必须在 `chats.unshift` 之前：
         *   否则会话元信息已经写进去了，再报失败就成了一次「写了一半」。 */
        const restoredById = new Map();
        for (const m of msgs) {
            const id = String(m?.id || '').trim();
            if (id && !restoredById.has(id)) restoredById.set(id, m);
        }
        for (const m of current) {
            const id = String(m?.id || '').trim();
            if (!id) continue;
            const twin = restoredById.get(id);
            if (twin && !recycleBin.samePayload(twin, m)) return recycleBin.restoreConflict();
        }
        if (!Array.isArray(this.data.chats)) this.data.chats = [];
        if (!this.data.chats.some(c => String(c?.id || '') === chatId)) this.data.chats.unshift(chat);
        if (msgs.length > 0) {
            /* [v4.121.0 · R14-O6] 合并而不是覆盖。三步：
             *   ① 恢复的这批按原顺序排在前面（它们时间上更早）；
             *   ② 现存里**不在恢复批次内**的追加到后面（删除之后新写的）；
             *   ③ 现存里与恢复批次同 id 的丢弃 —— 上面已确认它们内容逐字相同（幂等重放），
             *      丢掉的是**重复的那份**而不是不同的内容。 */
            const kept = current.filter(m => {
                const id = String(m?.id || '').trim();
                /* 没有 id 的现存消息无法判重 —— 一律保留（宁可多留一条，
                 *   也不要在恢复路径上静默丢用户数据）。 */
                return !id || !restoredById.has(id);
            });
            this.data.messages[chatId] = msgs.concat(kept);
            this._messagesDirty[chatId] = true;
        }
        this.saveData();
        return true;
    }

    // 🚫 拉黑联系人
    blockContact(contactId) {
        const contact = this.getContact(contactId);
        if (contact) {
            contact.blocked = true;
            this.saveData();
        }
    }

    // ✅ 移除黑名单
    unblockContact(contactId) {
        const contact = this.getContact(contactId);
        if (contact) {
            contact.blocked = false;
            this.saveData();
            return true;
        }
        return false;
    }

    // 🗑️ 删除联系人及对应的单聊会话
    deleteContactAndChat(contactId) {
        // 1. 找到对应的单聊会话并删除
        const chat = this.getChatByContactId(contactId);
        if (chat && chat.type !== 'group') {
            this.deleteChat(chat.id);
        }

        // 2. 删除联系人
        const removedContact = this.data.contacts.find(c => c.id === contactId) || null;
        this.data.contacts = this.data.contacts.filter(c => c.id !== contactId);
        if (this._isHoneySyncedContact(removedContact)) {
            this._markHoneyDeletedWechatContact(removedContact);
            this.globalSocialStore?.removeAppContact?.('wechat', String(contactId || '').trim());
            this._removeLinkedHoneyFriend(removedContact);
        }
        if (this.data.contactGenderMap && typeof this.data.contactGenderMap === 'object') {
            delete this.data.contactGenderMap[contactId];
        }
        if (this.data.contactAvatarGroupMap && typeof this.data.contactAvatarGroupMap === 'object') {
            delete this.data.contactAvatarGroupMap[contactId];
        }
        if (this.data.contactAutoAvatarMap && typeof this.data.contactAutoAvatarMap === 'object') {
            delete this.data.contactAutoAvatarMap[contactId];
        }

        // 3. 保存数据
        this.saveData();
    }

    _removeLinkedHoneyFriend(contact) {
        const safeName = String(contact?.name || '').trim();
        if (!safeName) return;
        const safeHostName = String(contact?.honeyHostName || contact?.extra?.honeyHostName || contact?.honeySource || '').trim();
        try {
            const honeyData = window.VirtualPhone?.honeyApp?.honeyData || null;
            if (honeyData && typeof honeyData.removeHoneyFriend === 'function') {
                honeyData.removeHoneyFriend(safeName, { skipWechatDelete: true });
                if (typeof honeyData.removeFollowedHost === 'function') {
                    honeyData.removeFollowedHost(safeName);
                    if (safeHostName && safeHostName !== safeName) {
                        honeyData.removeFollowedHost(safeHostName);
                    }
                }
                return;
            }

            const globalHoneyContacts = this.globalSocialStore?.getContactsByApp?.('honey') || [];
            globalHoneyContacts
                .filter(item => {
                    const entryNameKey = this._normalizeContactNameKey(item?.name || '');
                    const hostNameKey = this._normalizeContactNameKey(item?.extra?.honeyHostName || item?.extra?.honeySource || '');
                    const safeNameKey = this._normalizeContactNameKey(safeName);
                    const safeHostNameKey = this._normalizeContactNameKey(safeHostName);
                    return entryNameKey === safeNameKey
                        || (safeHostNameKey && entryNameKey === safeHostNameKey)
                        || (safeHostNameKey && hostNameKey === safeHostNameKey);
                })
                .forEach((match) => {
                    if (match?.appContactId) {
                        this.globalSocialStore?.removeAppContact?.('honey', match.appContactId);
                    }
                });
            this._removeLegacyHoneyFriendByName(safeName);
        } catch (e) {
            console.warn('⚠️ 删除微信蜜语联系人时同步清理蜜语好友失败:', e);
        }
    }

    _clearLinkedHoneyFriendsForWechatReset() {
        try {
            const honeyContacts = this.globalSocialStore?.getContactsByApp?.('honey') || [];
            honeyContacts
                .filter(item => this._isHoneySyncedContact(item))
                .forEach(item => {
                    if (item?.appContactId) {
                        this.globalSocialStore?.removeAppContact?.('honey', item.appContactId);
                    }
                });

            const honeyData = window.VirtualPhone?.honeyApp?.honeyData || null;
            if (honeyData && typeof honeyData.saveHoneyFriends === 'function') {
                honeyData.saveHoneyFriends([]);
            }
            this._removeLegacyHoneyFriendByName('');
        } catch (e) {
            console.warn('⚠️ 微信全清时同步清理蜜语好友失败:', e);
        }
    }

    _removeLegacyHoneyFriendByName(name = '') {
        const targetKey = this._normalizeContactNameKey(name);
        const keys = ['global_honey_my_friends', 'honey_my_friends'];
        keys.forEach((key) => {
            try {
                const raw = this.storage?.get?.(key);
                if (!raw) return;
                const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
                if (!Array.isArray(parsed)) {
                    this.storage?.remove?.(key);
                    return;
                }
                const next = targetKey
                    ? parsed.filter(item => this._normalizeContactNameKey(item?.name || item?.nickname || '') !== targetKey)
                    : [];
                if (next.length > 0) {
                    this.storage?.set?.(key, JSON.stringify(next));
                } else {
                    this.storage?.remove?.(key);
                }
            } catch (e) {
                // 旧格式无法解析时直接移除，避免继续回灌幽灵蜜语好友
                this.storage?.remove?.(key);
            }
        });
    }

    // ========================================
    // 🆕 群聊管理（新增）
    // ========================================
    
    // 创建群聊
    createGroupChat(groupInfo) {
        const chatId = `group_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

        const groupChat = {
            id: chatId,
            name: groupInfo.name || '群聊',
            type: 'group',
            avatar: groupInfo.avatar || '',
            background: this._getInitialChatBackground(groupInfo.background),
            globalChatBackgroundSyncRevision: this._getGlobalChatBackgroundSyncRevision(),
            lastMessage: '',
            time: '刚刚',
            date: '',
            unread: 0,
            timestamp: storyTsNow(),
            members: groupInfo.members || [],
            createdAt: new Date().toISOString()
        };

        this.data.chats.push(groupChat);
        
        const storyTime = window.VirtualPhone?.timeManager?.getCurrentStoryTime?.() || null;

        // 🔥 添加系统消息：谁创建了群聊
        this.addMessage(chatId, {
            from: 'system',
            content: `你创建了群聊"${groupInfo.name}"`,
            time: storyTime?.time || new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }),
            date: storyTime?.date || '',
            weekday: storyTime?.weekday || '',
            type: 'system',
            avatar: '📢'
        });
        
        this.saveData();
        return groupChat;
    }
    
    // 添加群成员
    /**
     * 加一个群成员。
     * [R29-WX2] 返回值改成**如实三态**（此前恒返回 undefined，调用方无法区分
     *   「加进去了」「本来就在」「根本不是群」——于是只能在外面再写一遍判定，
     *   也就是第二份派生规则）。现在：
     *   · true  —— 真的加进去了（新成员，已落盘）
     *   · false —— 本来就在（**没有重复加**，也没有落盘）
     *   · null  —— 这个 id 不是群聊（**不是「加失败了」**，是根本没有这个群）
     */
    addGroupMember(chatId, memberId) {
        const chat = this.getChat(chatId);
        if (!chat || chat.type !== 'group') return null;
        if (!Array.isArray(chat.members)) chat.members = [];
        if (chat.members.includes(memberId)) return false;
        chat.members.push(memberId);
        this.saveData();
        return true;
    }

    // 移除群成员
    /**
     * 移出一个群成员。
     * [R29-WX2] 返回值同样如实三态（理由同 addGroupMember）：
     *   · true  —— 真的移出了（名单里原来有 ta）
     *   · false —— 名单里本来就没有 ta（**没有改动，也没有落盘**）
     *   · null  —— 不是群聊
     */
    removeGroupMember(chatId, memberId) {
        const chat = this.getChat(chatId);
        if (!chat || chat.type !== 'group') return null;
        if (!Array.isArray(chat.members)) chat.members = [];
        if (chat.members.indexOf(memberId) < 0) return false;
        chat.members = chat.members.filter(id => id !== memberId);
        this.saveData();
        return true;
    }

    /**
     * [v4.128.0 · R15-X2] 群聊实时协同工作台：发布协同任务/投票清单
     * @param {string} chatId 群聊 ID
     * @param {{title:string, items:string[], initiator:string}} taskInfo
     */
    postGroupCollaborationTask(chatId, taskInfo = {}) {
        const chat = this.getChat(chatId);
        if (!chat || chat.type !== 'group') return { ok: false, reason: 'not-a-group-chat' };
        const taskId = 'task_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
        const title = String(taskInfo.title || '团队即时协同任务').trim();
        const initiator = String(taskInfo.initiator || '我').trim();
        const items = Array.isArray(taskInfo.items) ? taskInfo.items.map(it => ({ title: String(it), done: false, assignee: null })) : [];

        const task = {
            taskId,
            chatId,
            title,
            initiator,
            items,
            createdAt: Date.now(),
            status: 'active'
        };

        if (!chat.collaborationTasks) chat.collaborationTasks = [];
        chat.collaborationTasks.push(task);

        this.addMessage(chatId, {
            from: 'system',
            content: `📋【群协同任务】${initiator} 发起了新任务：「${title}」（共 ${items.length} 个子项）`,
            type: 'system',
            avatar: '📌'
        });

        this.saveData();
        return { ok: true, task };
    }    

    async updateGroupMemberProfile(chatId, oldName, updates = {}) {
        const chat = this.getChat(chatId);
        const previousName = String(oldName || '').trim();
        const nextName = String(updates.name || previousName).trim();
        if (!chat || chat.type !== 'group' || !previousName || !nextName) return false;

        const previousKey = this._normalizeLookupName(previousName);
        const nextKey = this._normalizeLookupName(nextName);
        const hasCollision = (chat.members || []).some(member => {
            const memberKey = this._normalizeLookupName(member);
            return memberKey && memberKey !== previousKey && memberKey === nextKey;
        });
        if (hasCollision) return false;

        let memberMatched = false;
        const renamedMembers = (chat.members || []).map(member => {
            if (this._normalizeLookupName(member) !== previousKey) return member;
            memberMatched = true;
            return nextName;
        });
        if (!memberMatched) renamedMembers.push(nextName);
        chat.members = Array.from(new Set(renamedMembers));

        const messages = this.getMessages(chat.id);
        messages.forEach(message => {
            ['from', 'sender', 'senderName'].forEach(field => {
                if (this._normalizeLookupName(message?.[field]) === previousKey) {
                    message[field] = nextName;
                }
            });
            if (this._normalizeLookupName(message?.quote?.sender) === previousKey) {
                message.quote.sender = nextName;
            }
        });
        this._messagesDirty[chat.id] = true;

        const oldMapKey = this._getContactGenderMapKey(previousName);
        const genderMap = this.getContactGenderMap();
        const avatarGroupMap = this.getContactAvatarGroupMap();
        const autoAvatarMap = this.getContactAutoAvatarMap();
        if (oldMapKey && oldMapKey !== nextName) {
            delete genderMap[oldMapKey];
            delete avatarGroupMap[oldMapKey];
            delete autoAvatarMap[oldMapKey];
        }

        genderMap[nextName] = this._normalizeGenderValue(updates.gender);
        const avatarGroup = this._normalizeAvatarGroupValue(updates.avatarGroup);
        if (avatarGroup) avatarGroupMap[nextName] = avatarGroup;
        else delete avatarGroupMap[nextName];
        delete autoAvatarMap[nextName];

        await this.saveData();
        return true;
    }
    
// ========================================
// 🎨 自定义表情管理
// ========================================

// 获取所有自定义表情
getCustomEmojis() {
    if (!Array.isArray(this.data.customEmojis)) {
        this.data.customEmojis = this._loadGlobalCustomEmojis();
    }
    return this.data.customEmojis;
}

// 获取单个自定义表情
getCustomEmoji(emojiId) {
    return this.data.customEmojis?.find(e => e.id === emojiId);
}

// 更新自定义表情
updateCustomEmoji(emojiId, patch = {}) {
    if (!this.data.customEmojis || !patch || typeof patch !== 'object') return null;

    const targetIndex = this.data.customEmojis.findIndex(e => e.id === emojiId);
    if (targetIndex < 0) return null;

    const current = this.data.customEmojis[targetIndex] || {};
    const nextName = String(patch.name ?? current.name ?? '').trim() || current.name || `表情${targetIndex + 1}`;
    const nextDescription = String(patch.description ?? patch.name ?? current.description ?? current.name ?? '').trim() || nextName;

    this.data.customEmojis[targetIndex] = {
        ...current,
        ...patch,
        name: nextName,
        description: nextDescription
    };

    this.data.customEmojis = this._normalizeCustomEmojiList(this.data.customEmojis);
    this._saveGlobalCustomEmojis(this.data.customEmojis);
    this.saveData();
    return this.data.customEmojis[targetIndex];
}

// 添加自定义表情
addCustomEmoji(emojiData) {
    if (!Array.isArray(this.data.customEmojis)) {
        this.data.customEmojis = this._loadGlobalCustomEmojis();
    }
    
    const emoji = {
        id: `emoji_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
        name: String(emojiData?.name || '').trim() || `表情${(this.data.customEmojis?.length || 0) + 1}`,
        description: String(emojiData?.description || emojiData?.name || '').trim() || `表情${(this.data.customEmojis?.length || 0) + 1}`,
        image: emojiData.image,
        createdAt: new Date().toISOString()
    };
    
    this.data.customEmojis.push(emoji);
    this.data.customEmojis = this._normalizeCustomEmojiList(this.data.customEmojis);
    this._saveGlobalCustomEmojis(this.data.customEmojis);
    this.saveData();
    
    return emoji;
}

// 删除自定义表情
deleteCustomEmoji(emojiId) {
    if (!Array.isArray(this.data.customEmojis)) {
        this.data.customEmojis = this._loadGlobalCustomEmojis();
    }
    
    this.data.customEmojis = this.data.customEmojis.filter(e => e.id !== emojiId);
    this._saveGlobalCustomEmojis(this.data.customEmojis);
    this.saveData();
    
   }
}
