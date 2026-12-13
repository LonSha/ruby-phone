/* ================================================================
 * R29-WX1 微信群受众判定内核（群成员名单 / 别名归一 / 发言者过滤）
 *
 * 从 apps/wechat/chat-view.js 整段搬出（6 个方法），方法体逐字节未改；
 * 唯一改动是每个方法结束行 `    }` 后加 `,`（对象字面量属性分隔，语法形态差异不是改代码）。
 * 为什么搬：chat-view.js 撞着 R23-O1 的行数天花板（只降不涨），
 *   而群管理面板要接的正是这一族判定 —— 搬出来才有地方接，也不会让视图再长。
 * 本模块仍是 ChatView 的原型混入，this 绑定不变。
 * ================================================================ */

export const groupAudience = {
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
    },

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
    },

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
    },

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
    },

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
    },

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
    },
};
