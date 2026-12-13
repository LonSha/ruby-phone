/* ================================================================
 * apps/wechat/group-admin-wire.js — 群管理 / 撤回落盘 的两处**外挂接线**
 *
 * 为什么外挂而不是改方法体：
 *   `showGroupSettings` 与 `recallMessage` 都在 chat-panel-core.js 里，而 R27-O16 的
 *   S1 判据用 body_sha256 把它们的**方法体逐字节锁着**（那是「只搬不改」的证据）。
 *   往方法体里加一行，哈希就变，等于把「搬运未被篡改」这条证据作废。
 *   所以这里用装饰器（先调原方法，再在原方法之外补做），原方法一个字不动。
 *
 * 两件事各自的真缺陷（都不是设想）：
 *   ① 撤回只改了内存里那条消息，没有把**独立消息分片**重写。saveData() 只重写
 *      `_messagesDirty` 里为真的会话，而撤回这条路从来没置过这个标记 ——
 *      于是重载后原文又回来了。修法：改完调 updateMessageById（它内部会置脏、
 *      立刻 _saveMessages、再 saveData），撤回状态才真的落盘。
 *   ② 群头像走 syncAvatarByChat，而它会「按名字」同步联系人 —— 群名与某个好友
 *      同名时，换群头像会把那个好友的头像一起改掉（跨群 / 跨人串改）。
 *      修法在数据层（syncAvatarByChat 按 type 分流），本文件只负责把改动落到
 *      当前这一群，并按群 id 记住换了什么。
 * ================================================================ */
import { groupPanel, bindGroupPanel, policy, groupInstructions, allowGroupSender } from './group-admin.js';

/** 撤回之后把这条消息的分片重写一遍（撤回状态才算真落盘）。 */
export function persistRecalledMessage(chatView, messageIndex, messageId = '') {
    const data = chatView && chatView.app && chatView.app.wechatData;
    const chat = chatView && chatView.app && chatView.app.currentChat;
    if (!data || !chat) return false;
    const messages = data.getMessages(chat.id);
    if (!Array.isArray(messages) || !messages.length) return false;
    const wanted = String(messageId || '').trim();
    const picked = wanted
        ? messages.find(msg => String((msg && msg.id) || '').trim() === wanted)
        : messages[Number(messageIndex)];
    if (!picked) return false;
    const id = String(picked.id || '').trim();
    if (!id) return false;
    if (typeof data.updateMessageById !== 'function') return false;
    const written = data.updateMessageById(chat.id, id, {
        type: picked.type,
        from: picked.from,
        content: picked.content,
        recalled: true
    });
    return !!written;
}

/** 群设置页挂上面板：插在「保存」按钮之前，找不到就挂在内容区末尾。 */
export function mountGroupAdmin(chatView) {
    const app = chatView && chatView.app;
    const chat = app && app.currentChat;
    if (!app || !chat || chat.type !== 'group') return null;
    const root = (typeof document !== 'undefined' ? document : null);
    const view = root && (root.querySelector('.phone-view-current') || root);
    if (!view) return null;
    const query = (selector) => view.querySelector(selector);
    if (!query('#wx-group-admin')) {
        const host = query('#save-group-settings');
        const anchor = host && host.parentElement;
        if (anchor && typeof anchor.insertAdjacentHTML === 'function') {
            anchor.insertAdjacentHTML('afterbegin', groupPanel);
        } else if (query('.wechat-content') && typeof query('.wechat-content').insertAdjacentHTML === 'function') {
            query('.wechat-content').insertAdjacentHTML('beforeend', groupPanel);
        } else {
            return null;
        }
    }
    const live = app.wechatData && app.wechatData.getChat ? (app.wechatData.getChat(chat.id) || chat) : chat;
    try { policy(live); } catch (e) {
        const out = query('#wx-receipt');
        if (out) out.textContent = '群设置读不出来 ' + e.message;
        return null;
    }
    return bindGroupPanel(app, live, query);
}

/**
 * 群管理怎么进 AI 上下文。
 * 这两件都不是「面板的事」而是**产品的事**：
 *   ① 群管理（管理员 / 公告 / 禁言 / @ 谁）只画在面板上，模型永远看不到 ——
 *      于是公告写了等于没写、禁言了照样替被禁言的人说话。必须进 systemPrompt。
 *   ② 禁言只在 UI 上是个标记，群聊回填时没有任何一处拦 ——
 *      被禁言的人照样能在群里发消息，这个「禁言」就是假的。
 * 两处都走装饰器：buildMessagesArray 不在 R27-O16 的 158 个锁哈希方法里，
 * 但同族的 writeGroupMemory / recallMessage 都在，所以按同一条纪律办 —— 不改方法体。
 */
export function groupPromptSuffix(chatView) {
    const app = chatView && chatView.app;
    const data = app && app.wechatData;
    const chat = app && app.currentChat;
    if (!data || !chat || chat.type !== 'group') return '';
    let line = '';
    try { line = groupInstructions(data, chat); } catch (e) {
        /* 读不出群设置就说读不出：宁可明说，也不附一份假的「没有管理员、没有公告」。 */
        line = '【群管理】读不出来（' + ((e && e.message) || '未知原因') + '）：本轮不要假设群里没有公告或禁言。';
    }
    return line ? '\n\n' + line : '';
}

/** 给 ChatView 装群管理相关的三处装饰（幂等）。 */
export function installGroupAdminContext(ChatView) {
    if (!ChatView || !ChatView.prototype) return false;
    const proto = ChatView.prototype;
    if (proto.__r29GroupCtxWired === true) return false;
    const originalBuild = proto.buildMessagesArray;
    if (typeof originalBuild !== 'function') throw new Error('buildMessagesArray 不在原型上，接线点丢了');

    proto.buildMessagesArray = async function buildMessagesArrayWired() {
        const args = Array.from(arguments);
        const messages = await originalBuild.apply(this, args);
        try {
            const suffix = groupPromptSuffix(this);
            if (suffix && Array.isArray(messages)) {
                /* 挂在第一条 system 消息末尾；没有 system 就补一条在开头 —— 但不改任何已有消息的内容。 */
                const sys = messages.find(m => m && m.role === 'system');
                if (sys && typeof sys.content === 'string') sys.content += suffix;
                else messages.unshift({ role: 'system', content: suffix.trim(), name: 'GROUP ADMIN' });
            }
        } catch (_e) { /* 接线失败不影响发送本身 */ }
        return messages;
    };

    proto.__r29GroupCtxWired = true;
    return true;
}

/**
 * 群聊落盘前的禁言拦截：给 wechatData 装一个 addMessage 前置闸。
 * 为什么装在数据层而不是渲染层：渲染层拦掉的只是「显示」，消息早就进存档了 ——
 * 重载之后被禁言的人的话还在，那不叫禁言。
 * 为什么能被真正解开：`me` 与 `system` 永不拦（否则没人能解除禁言），
 * 且本闸只在「这名发送者在禁言名单里」时拒收，并把拒收理由写进 control-center 回执。
 */
export function installGroupSenderGate(data) {
    if (!data) return false;
    if (data.__r29SenderGate === true) return false;
    const originalAdd = data.addMessage;
    if (typeof originalAdd !== 'function') throw new Error('addMessage 不在数据层上，接线点丢了');
    data.addMessage = function addMessageGated(chatId, message) {
        try {
            const chat = this.getChat(chatId);
            const from = message && message.from;
            /* 只在「真的是群聊 + 这个发送者在禁言名单里」时拒收。
             * 不做 `this.getGroupChat &&` 这类守卫 —— 数据层没有这个方法，
             * 写了就是一个永远为假的死条件，等于把整道闸静默关掉。 */
            if (chat && chat.type === 'group' && allowGroupSender(this, chat, from) === false) {
                /* 返回 false = 这条没有落盘（和「亡灵拦截」同一种语义），调用方不会以为存下来了。 */
                return false;
            }
        } catch (_e) { /* 拦截闸自己坏了不能把正常消息也拦掉 */ }
        return originalAdd.call(this, chatId, message);
    };
    data.__r29SenderGate = true;
    return true;
}
export function installGroupAdminWire(ChatView) {
    if (!ChatView || !ChatView.prototype) return false;
    const proto = ChatView.prototype;
    if (proto.__r29GroupAdminWired === true) return false;
    const originalSettings = proto.showGroupSettings;
    const originalRecall = proto.recallMessage;
    if (typeof originalSettings !== 'function') throw new Error('showGroupSettings 不在原型上，接线点丢了');
    if (typeof originalRecall !== 'function') throw new Error('recallMessage 不在原型上，接线点丢了');

    proto.showGroupSettings = function showGroupSettingsWired(options = {}) {
        const result = originalSettings.call(this, options);
        if (this && this.app && this.app.currentChat && this.app.currentChat.type === 'group') {
            try { mountGroupAdmin(this); } catch (e) {
                const root = (typeof document !== 'undefined' ? document : null);
                const out = root && root.querySelector('#wx-receipt');
                if (out) out.textContent = '群管理面板挂载失败 ' + (e && e.message);
            }
        }
        return result;
    };

    proto.recallMessage = function recallMessageWired(messageIndex, messageId = '') {
        const result = originalRecall.call(this, messageIndex, messageId);
        try { persistRecalledMessage(this, messageIndex, messageId); } catch (_e) { /* 撤回本身已完成，落盘失败不回滚用户动作 */ }
        return result;
    };

    proto.__r29GroupAdminWired = true;
    return true;
}