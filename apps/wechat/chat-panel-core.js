/* ================================================================
 * R27-O16 微信互动面板内核（红包/卡片/群设置/通话/表达；从 chat-view.js 抽出）
 *
 * 从 apps/wechat/chat-view.js 整段搬出（13519–18446，73 个方法），
 * 逐字节未改；唯一改动是每个方法结束行 `    }` 后加 `,`（对象字面量属性分隔，语法形态差异不是改代码）。
 * 可裸搬的依据：本文件方法体不引用 chat-view.js 的模块作用域局部名（仅 6 个常量，见 R27-O16 台账），
 *   其余自由名全是 import / 全局 / this.* / 方法内局部；以原型混入回归，this 仍绑定 ChatView 实例。
 * ================================================================ */
import { phoneConfirm, phonePrompt } from '../../config/phone-feedback.js';
import { ImageCropper } from '../settings/image-cropper.js';
import { PHONE_EVENTS } from '../../config/phone-events.js';
import { storyNowWallFallback } from '../../config/time-source.js';
import { FACE_ATTR } from '../../config/empty-face.js';
import { applySnapshotRetention, retentionLine, DEFAULT_RETAINED_ROUNDS } from '../../config/snapshot-retention.js';
import { getGiftById, getGiftImageUrl, listGiftsByCategory } from './gift-catalog.js';
import { chatCallCore } from './chat-call-core.js?v=4.157.0&r=20261116-r22';
import { GV_HANDOFF_STATES } from '../../config/group-vote-handoff.js';

export const chatPanelCore = {
    async handleMoreAction(action) {
        switch (action) {
            case 'emoji':
                // 🔥 打开表情面板
                this.showMore = false;
                this.showEmoji = true;
                this.app.render();
                break;
            case 'image':
                this.showImageSourceSheet();
                break;
            case 'screenshot':
                await this.captureAndSendChatSnapshot({ longCapture: false });
                break;
            case 'honey':
                await this.startHoneyInviteFromWechat();
                break;
            case 'video':
                this.startVideoCall();
                break;
            case 'voice':
                this.startVoiceCall();
                break;
            case 'location':
                this.app.phoneShell.showNotification('位置', '正在获取位置...', '📍');
                break;
            case 'transfer':
                this.resetTransientInputPanels();
                this.showTransferDialog();
                break;
            case 'redpacket':
                this.resetTransientInputPanels();
                this.showRedPacketDialog();
                break;
            case 'gift':
                this.resetTransientInputPanels();
                this.showGiftDialog();
                break;
        }
    },

    /**
     * [v4.44.0 · R5-O2] 收下宿主对本次转交的**回执**（由 `index.js` 的
     *   `phone:groupVoteConfirm` 监听器**同步**调用）。
     *   【为什么要有这个口】修前 `confirmGroupVote` 派发完就无条件念「已转交日历确认」——
     *   而全仓接收者为 0，那句是**谎报**。回执位让提示念的是真结果：
     *   收下了 / 重复转交 / 拒收（带归因词），三种说法互不同形。
     *   【只收不判】判定与读数全部在契约件（`handoffLine`）里，本口不写第二份文案表。
     */
    noteGroupVoteHandoffReceipt(read) {
        this._groupVoteHandoffReceipt = (read && typeof read === 'object') ? read : null;
        return this._groupVoteHandoffReceipt;
    },

    /**
     * [v4.29.0 · R4-X7] 确认一份群投票结果。
     *   【这一步做两件事，都不是「变成约定」】
     *     ① 把**用户点选的那一个选项**交给内核判定（平票点名非并列项会被内核拒收 ——
     *        本方法不替内核挑，也不替用户挑）；
     *     ② 幂等落一条**自己的消息行**（type=group_vote_activity，幂等键在内核里
     *        由「选项 + 参与名单」确定性派生）⇒ 第二次确认恒得同一个 id，如实报
     *        「未重复生成」；再把结果经 `phone:groupVoteConfirm` 转交给约定 owner。
     *   ★ 本卡**不产出承诺**：约定落笔在日历，这里一个字节都没写上游。
     */
    confirmGroupVote(pollId) {
        const chatId = this.app.currentChat?.id || '';
        if (!chatId) return;
        /* ★ [v4.31.0 · R5-O3] 票号由**调用方**（按钮的 data-poll-id）传进来：
         *   同群两张票各确认各的，不再都落到第一张票的读数上。
         *   不传 ⇒ 空串，退回既有兼容形状（旧调用点与旧消息零改动）。 */
        const want = String(pollId == null ? '' : pollId).trim();
        const res = this.app.voteConfirm ? this.app.voteConfirm(chatId, undefined, want) : null;
        if (!res) return;
        if (!res.ok) {
            /* 拒收理由**原样**转出（含内核给的归因词），视图不自己编一句。 */
            const why = String(res.reason || '');
            const hint = this.app.voteReasonHint ? this.app.voteReasonHint(why) : '';
            this.app.phoneShell?.showNotification('投票', hint || '这一份还确认不了。', '⚠️');
            return;
        }
        const act = res.activity || null;
        if (!act) return;
        if (res.reason === 'replayed') {
            const rp = this.app.voteReasonHint ? this.app.voteReasonHint('replayed') : '';
            this.app.phoneShell?.showNotification('投票', rp || '这份活动已经生成过了。', 'ℹ️');
            return;
        }
        /* 幂等落一条自己的消息行（重复确认进不来这里：上面已按 replayed 短路）。 */
        try {
            const exists = (this.app.wechatData.getMessages(chatId) || [])
                .some((m) => m && m.type === 'group_vote_activity'
                    && String(m.groupVoteActivity?.id || '') === String(act.id || ''));
            if (!exists) {
                this.app.wechatData.addMessage(chatId, {
                    id: 'msg_gv_' + String(act.id || ''),
                    from: 'system',
                    type: 'group_vote_activity',
                    content: `[群投票结果] ${String(act.label || '')}（参加 ${(act.participants || []).length} 人）`,
                    groupVoteActivity: act
                });
            }
        } catch (_e) { /* 落消息失败不得阻断转交 */ }
        /* 转交约定 owner（日历）：本卡只把「哪一份活动、谁参加」原样递出去。 */
        try {
            const win = (typeof window !== 'undefined') ? window : globalThis;
            /* ★ [v4.44.0 · R5-O2] 派发前先把回执位清空：上一次确认的答复不能当这一次的。
             *   监听器（宿主）是**同步**跑的，所以下一行返回时回执已就位 ——
             *   修前这里紧接着无条件念「已转交日历确认」，而实测接收者为 0，那是谎报。 */
            this._groupVoteHandoffReceipt = null;
            win.dispatchEvent(new win.CustomEvent(PHONE_EVENTS.GROUP_VOTE_CONFIRM, {
                detail: {
                    activityId: String(act.id || ''),
                    optionId: String(act.optionId || ''),
                    round: Number(act.round || 1) || 1,
                    participants: Array.isArray(act.participants) ? act.participants.slice() : []
                }
            }));
            /* 念**回执**，不念假设：收下了说收下了、重复转交说重复、拒收说为什么。 */
            const receipt = this._groupVoteHandoffReceipt;
            const line = String((receipt && receipt.line) || '');
            if (!receipt) {
                /* 没有任何接收者 ⇒ 如实说「没有接收者」，不再假装已转交。 */
                this.app.phoneShell?.showNotification('投票', '**没有接收者**：日历没接这一份（本卡零写盘，不代写事项）。', '⚠️');
            } else if (receipt.ok) {
                this.app.phoneShell?.showNotification('投票', line + '（本卡零写盘，重复确认不会重复生成）。', receipt.state === GV_HANDOFF_STATES.RECEIVED ? '✅' : 'ℹ️');
            } else {
                this.app.phoneShell?.showNotification('投票', line || '这一份转交不过去。', '⚠️');
            }
        } catch (_e) {
            this.app.phoneShell?.showNotification('投票', '宿主没接确认口 —— 活动：' + String(act.label || '') + '（本卡不代写）。', '⚠️');
        }
        this.app.render();
    },
    _buildMusicListeningContext(targetChat, userName = '用户') {
        if (!targetChat?.id) return '';
        const session = this.app.wechatData.getMusicListening?.(targetChat.id);
        if (!session) return '';

        const snapshot = window.VirtualPhone?.musicApp?.musicData?.getListeningSnapshot?.() || null;
        const songName = String(snapshot?.songName || session.songName || '').trim() || '未知歌曲';
        const artist = String(snapshot?.artist || session.artist || '').trim() || '未知歌手';
        const currentSeconds = Number(snapshot?.currentTime || 0);
        const currentTime = this._formatMusicListenTime(currentSeconds);
        const duration = Number(snapshot?.duration || 0) > 0 ? this._formatMusicListenTime(Number(snapshot.duration)) : '';
        const lyric = String(snapshot?.lyric || '').trim();
        const translation = String(snapshot?.lyricTranslation || '').trim();
        const around = Array.isArray(snapshot?.lyricAround)
            ? snapshot.lyricAround.map(item => String(item || '').trim()).filter(Boolean)
            : [];
        const lyricWindow = Array.isArray(snapshot?.lyricWindow)
            ? snapshot.lyricWindow.map(item => String(item || '').trim()).filter(Boolean)
            : [];
        const playlistSongs = Array.isArray(snapshot?.playlistSongs)
            ? snapshot.playlistSongs.map(item => String(item || '').trim()).filter(Boolean)
            : [];
        const favoriteSongs = Array.isArray(snapshot?.favoriteSongs)
            ? snapshot.favoriteSongs.map(item => String(item || '').trim()).filter(Boolean)
            : [];
        const otherName = String(session.contactName || targetChat.name || '对方').trim();

        const lines = [
            '【一起听歌状态】',
            `${userName} 已邀请微信好友“${otherName}”一起听歌，双方当前仍处于一起听歌状态。`,
            `当前实时播放歌曲：《${songName}》`,
            `歌手/演唱者：${artist}`,
            `当前播放位置：${currentTime}${duration ? ` / ${duration}` : ''}`
        ];

        if (lyric) lines.push(`当前唱到的歌词：${lyric}${translation ? `（${translation}）` : ''}`);
        if (around.length > 0) lines.push(`附近歌词节选：${around.join(' / ')}`);
        if (lyricWindow.length > 0) {
            lines.push('预计AI回复时段歌词节选（当前播放点后约40-80秒）：');
            lyricWindow.forEach(item => lines.push(`- ${item}`));
        }
        if (playlistSongs.length > 0) lines.push(`用户普通歌单：${playlistSongs.join('；')}`);
        if (favoriteSongs.length > 0) lines.push(`用户收藏歌单：${favoriteSongs.join('；')}`);
        lines.push('后续微信回复必须知道双方正在一起听这首歌，可以自然提及歌曲、歌手、当前歌词或播放位置，但不要机械复述这段系统说明。');

        return lines.join('\n');
    },

    _formatMusicListenTime(seconds = 0) {
        const value = Math.max(0, Number(seconds || 0));
        const m = Math.floor(value / 60);
        const s = Math.floor(value % 60);
        return `${m}:${String(s).padStart(2, '0')}`;
    },

    showImageSourceSheet() {
        const sheet = document.getElementById('wechat-image-source-sheet');
        if (!sheet) {
            this.selectPhoto();
            return;
        }
        sheet.style.display = sheet.style.display === 'none' ? 'block' : 'none';
    },

    hideImageSourceSheet() {
        const sheet = document.getElementById('wechat-image-source-sheet');
        if (sheet) sheet.style.display = 'none';
    },

    async startHoneyInviteFromWechat() {
        const chat = this.app.currentChat;
        if (!chat || chat.type === 'group') {
            this.app.phoneShell.showNotification('蜜语', '蜜语邀约仅支持微信单聊', '⚠️');
            return;
        }
        if (!this.isOnlineMode()) {
            this.app.phoneShell.showNotification('离线模式', '请在设置中开启在线模式', '⚠️');
            return;
        }

        this.showMore = false;
        this.showEmoji = false;
        this._setCustomEmojiSelectionMode(false);

        const userInfo = this.app.wechatData.getUserInfo();
        this.app.wechatData.addMessage(chat.id, {
            from: 'me',
            type: 'honey_invite',
            content: '[蜜语]（等待回应）',
            honeyInviteStatus: '等待回应',
            avatar: userInfo.avatar,
            ...(this._shouldUseRealTimeForOnlineChat() ? this._buildWechatRealTimeFields() : {})
        });
        this.app.render();

        await this.sendToAI('用户主动发起了蜜语邀约。', chat.id);
    },

    showTransferDialog() {
        const chat = this.app.currentChat;
        const avatarHtml = this.app.renderAvatar(chat.avatar, '👤', chat.name);

        const html = `
        <div class="wechat-app">
            <!-- 顶部灰色区域 -->
            <div style="background: #ededed; padding: 34px 12px 14px 12px;">
                <button aria-label="返回" class="wechat-back-btn" id="back-from-transfer" style="color:#000; background:none; border:none; font-size:14px; cursor:pointer; padding:0; margin-bottom:12px;">
                    <i class="fa-solid fa-chevron-left"></i>
                </button>
                <div style="display:flex; align-items:center; justify-content:space-between;">
                    <div style="font-size:14px; font-weight:500; color:#000;">转账给 ${chat.name}</div>
                    <div style="width:36px; height:36px; border-radius:50%; background:#ddd; display:flex; align-items:center; justify-content:center; overflow:hidden;">
                        ${avatarHtml}
                    </div>
                </div>
            </div>

            <!-- 白色卡片区 -->
            <div class="wechat-content" style="background: #f5f5f5; padding: 0; overflow:hidden;">
                <div style="background:#fff; border-radius: 8px 8px 0 0; margin-top:6px; padding: 14px 14px 20px;">
                    <div style="font-size:12px; color:#888; margin-bottom:10px;">转账金额</div>
                    <div style="display:flex; align-items:baseline; border-bottom:1px solid #e5e5e5; padding-bottom:8px;">
                        <span style="font-size:22px; font-weight:bold; color:#000; margin-right:4px;">¥</span>
                        <input type="number" id="transfer-amount" placeholder="0.00" style="
                            border:none; outline:none; font-size:22px; font-weight:bold; color:#000;
                            flex:1; min-width:0; background:transparent;
                        ">
                    </div>
                    <div style="margin-top:10px;">
                        <input type="text" id="transfer-desc" placeholder="添加转账说明" style="
                            border:none; outline:none; font-size:12px; color:#07c160; background:transparent; padding:0; width:100%;
                        ">
                    </div>
                </div>

                <!-- 底部转账按钮（右下角） -->
                <div style="flex:1;"></div>
                <div style="padding: 12px 14px; display:flex; justify-content:flex-end;">
                    <button id="confirm-transfer" style="
                        padding: 10px 28px; background: #07c160; color: #fff;
                        border: none; border-radius: 6px; font-size: 13px; cursor: pointer;
                    ">转账</button>
                </div>
            </div>
        </div>
    `;

        this.app.phoneShell.setContent(html);

        const backBtn = document.getElementById('back-from-transfer');
        if (backBtn) backBtn.onclick = () => this.app.render();

        document.getElementById('confirm-transfer')?.addEventListener('click', async () => {
            const amount = document.getElementById('transfer-amount').value;
            const desc = document.getElementById('transfer-desc').value || '转账给你';

            if (!amount || isNaN(amount) || amount <= 0) {
                this.app.phoneShell.showNotification('提示', '请输入正确的金额', '⚠️');
                return;
            }

            const transferAmount = parseFloat(amount);
            const transferId = `transfer_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
            const transferTransaction = {
                type: 'transfer',
                title: `${this.app.currentChat?.type === 'group' ? '群聊转账' : '转账'}-${this.app.currentChat.name}`,
                detail: desc,
                source: 'wechat',
                chatId: this.app.currentChat.id,
                counterparty: this.app.currentChat.name,
                messageId: transferId,
                referenceId: `wechat:transfer:send:${transferId}`
            };
            const spendResult = this.app.wechatData.spendWalletBalance(transferAmount, null, transferTransaction);
            if (!spendResult?.success) {
                this.app.phoneShell.showNotification('余额不足', `你的零钱只剩 ¥${Number(spendResult?.balanceBefore || 0).toFixed(2)} 啦`, '❌');
                return;
            }

            this.app.wechatData.addMessage(this.app.currentChat.id, {
                id: transferId,
                from: 'me',
                type: 'transfer',
                content: `[转账] ¥${amount} ${desc}`,
                amount: amount,
                desc: desc,
                ...(this._shouldUseRealTimeForOnlineChat() ? this._buildWechatRealTimeFields() : {})
            });

            this.app.phoneShell.showNotification('转账成功', `已向${this.app.currentChat.name}转账¥${amount}`, '✅');

            // 🔥 如果开启在线模式，触发连发倒计时
            if (this.isOnlineMode()) {
                this._enqueuePendingChat(this.app.currentChat.id);
            }

            setTimeout(() => this.app.render(), 1000);
        });
    },

    showGiftDialog() {
        const chat = this.app.currentChat;
        if (!chat) return;
        const groups = listGiftsByCategory();
        const sections = groups.map((cat) => {
            const cards = cat.items.map((g) => {
                const src = getGiftImageUrl(g.id);
                return `<button type="button" class="gift-pick" data-gift-id="${g.id}">
                    <img src="${src}" alt="${this._escapeHtml(g.name)}">
                    <strong>${this._escapeHtml(g.name)}</strong>
                    <span>¥${Number(g.price).toFixed(0)}</span>
                </button>`;
            }).join('');
            return `<div class="gift-sec"><div class="gift-sec-title">${this._escapeHtml(cat.name)}</div><div class="gift-grid">${cards}</div></div>`;
        }).join('');
        const html = `
        <div class="wechat-app">
            <div style="background:#ededed;padding:34px 12px 10px;">
                <button class="wechat-back-btn" id="back-from-gift" type="button" style="color:#000;background:none;border:none;font-size:14px;">
                    <i class="fa-solid fa-chevron-left"></i> 礼物
                </button>
            </div>
            <div class="wechat-content" style="background:#f5f5f5;overflow:auto;padding:8px 12px 20px;">${sections}</div>
        </div>`;
        this.app.phoneShell.setContent(html);
        document.getElementById('back-from-gift')?.addEventListener('click', () => this.app.render());
        document.querySelectorAll('[data-gift-id]').forEach((btn) => {
            btn.addEventListener('click', () => this._sendGift(btn.getAttribute('data-gift-id')));
        });
    },

    _sendGift(giftId) {
        const gift = getGiftById(giftId);
        const chat = this.app.currentChat;
        if (!gift || !chat) return;
        const giftMsgId = `gift_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
        const spendResult = this.app.wechatData.spendWalletBalance(gift.price, null, {
            type: 'other',
            title: `礼物-${gift.name}-${chat.name}`,
            detail: gift.desc || gift.name,
            source: 'wechat',
            chatId: chat.id,
            counterparty: chat.name,
            messageId: giftMsgId,
            referenceId: `wechat:gift:send:${giftMsgId}`
        });
        if (!spendResult?.success) {
            this.app.phoneShell.showNotification('余额不足', `你的零钱只剩 ¥${Number(spendResult?.balanceBefore || 0).toFixed(2)} 啦`, '❌');
            return;
        }
        this.app.wechatData.addMessage(chat.id, {
            id: giftMsgId,
            from: 'me',
            type: 'gift',
            content: `[礼物] ${gift.name}`,
            giftId: gift.id,
            giftName: gift.name,
            giftImage: getGiftImageUrl(gift.id),
            amount: gift.price,
            ...(this._shouldUseRealTimeForOnlineChat() ? this._buildWechatRealTimeFields() : {})
        });
        this.app.phoneShell.showNotification('已送出', `送给${chat.name}：${gift.name}`, '🎁');
        if (this.isOnlineMode()) this._enqueuePendingChat(chat.id);
        setTimeout(() => this.app.render(), 400);
    },

    selectPhoto() {
        const input = document.getElementById('photo-upload-input');
        if (!input) {
            console.error('找不到文件上传input');
            return;
        }

        // 点击隐藏的input，触发相册选择
        input.click();
    },

    // 🔥 拍照功能
    takePhoto() {
        const input = document.getElementById('camera-upload-input');
        if (!input) {
            console.error('找不到拍照input');
            return;
        }

        // 点击隐藏的input，触发摄像头
        input.click();
    },

    showAvatarSettings(chat) {
        const contact = (chat?.contactId ? this.app.wechatData.getContact(chat.contactId) : null)
            || this.app.wechatData.getContactByName?.(chat?.name)
            || this.app.wechatData.findContactByNameLoose?.(chat?.name, { includeChats: false });

        if (contact?.id && this.app.contactsView?.showEditContactPage) {
            this.app.contactsView.showEditContactPage(contact.id, {
                returnToChatId: chat?.id
            });
            return;
        }

        this.app.phoneShell.showNotification('提示', '未找到对应联系人，请先到通讯录添加', '⚠️');
    },

    _setHeaderStatusDot(color = 'green', targetChatId = null) {
        if (targetChatId && (!this.app.currentChat || String(this.app.currentChat.id || '') !== String(targetChatId))) {
            return;
        }

        const dot = document.querySelector('.phone-view-current .wechat-header-title .status-dot')
            || document.querySelector('.wechat-header-title .status-dot');
        if (!dot) return;

        dot.classList.remove('dot-green', 'dot-yellow', 'dot-red');
        if (color === 'red') {
            dot.classList.add('dot-red');
            return;
        }
        if (color === 'yellow') {
            dot.classList.add('dot-yellow');
            return;
        }
        dot.classList.add('dot-green');
    },

    syncHeaderStatusDot(targetChatId = null) {
        this._setHeaderStatusDot(this.getHeaderStatusDotColor(targetChatId), targetChatId);
    },

    showTypingStatus(statusText = '正在输入', targetChatId = null) {
        const text = String(statusText || '').trim();
        if (/等待回复/.test(text)) {
            this._setHeaderStatusDot('yellow', targetChatId);
            return;
        }
        if (/正在输入/.test(text)) {
            this._setHeaderStatusDot('red', targetChatId);
            return;
        }
        this._setHeaderStatusDot('yellow', targetChatId);
    },

    hideTypingStatus(targetChatId = null) {
        this.syncHeaderStatusDot(targetChatId);
    },

    _getChatSettingsShellBackgroundConfig() {
        const userInfo = this.app.wechatData.getUserInfo?.() || {};
        const defaultChatBg = this.app._getWechatAssetUrl?.('backgrounds/bg1.png') || '';
        const rawBg = String(
            this.app.currentChat?.background
            || userInfo.globalChatBackground
            || userInfo.chatListBackground
            || defaultChatBg
            || ''
        ).trim();

        if (!rawBg) {
            return {
                appClass: 'wechat-app',
                appStyle: '',
                contentBgStyle: 'background: #ededed;'
            };
        }

        const isImageBg = rawBg.startsWith('data:') || rawBg.startsWith('/') || rawBg.startsWith('http');
        const appStyle = isImageBg
            ? `background-image: url('${rawBg}'); background-size: cover; background-position: center;`
            : `background: ${rawBg};`;

        return {
            appClass: 'wechat-app wechat-main-shell wechat-chatlist-bg-enabled',
            appStyle,
            contentBgStyle: 'background: transparent;'
        };
    },

    _getWechatCallBackgroundStyle(chat = null, fallback = 'linear-gradient(135deg, #a8edea 0%, #fed6e3 50%, #d299c2 100%)') {
        const userInfo = this.app.wechatData.getUserInfo?.() || {};
        const defaultChatBg = this.app._getWechatAssetUrl?.('backgrounds/bg1.png') || '';
        const rawBg = String(
            chat?.background
            || this.app.currentChat?.background
            || userInfo.globalChatBackground
            || userInfo.chatListBackground
            || defaultChatBg
            || ''
        ).trim();

        if (!rawBg) return `background: ${fallback};`;

        const safeBg = rawBg.replace(/'/g, "\\'");
        const isImageBg = safeBg.startsWith('data:') || safeBg.startsWith('/') || safeBg.startsWith('http');
        return isImageBg
            ? `background-image: url('${safeBg}'); background-size: cover; background-position: center;`
            : `background: ${safeBg};`;
    },

    _clearPendingStateForChat(chatId = null) {
        const safeChatId = String(chatId || '').trim();
        if (!safeChatId) return;

        this._dequeuePendingChat(safeChatId);
        if (this.pendingChatIds.size === 0) {
            clearTimeout(this.batchTimer);
        } else {
            this._restartPendingTimerIfNeeded(this.app.currentChat?.id);
        }

        this.syncHeaderStatusDot(safeChatId);
    },
    // 🔧 显示聊天设置菜单
    showChatMenu() {
        const currentChat = this.app.currentChat || {};
        const isGroupChat = currentChat.type === 'group';
        const offlineHistoryInjectEnabled = this.app.wechatData.isOfflineHistoryInjectionEnabledForChat?.(currentChat.id) !== false;
        const honeyInjectEnabled = !isGroupChat && this.app.wechatData.isHoneyHistoryInjectionEnabledForChat?.(currentChat.id);
        const profileContextEnabled = isGroupChat || this.app.wechatData.isProfileContextInjectionEnabledForChat?.(currentChat.id) !== false;
        const isBlocked = this._isBlockedSingleChat(currentChat);
        const shellBg = this._getChatSettingsShellBackgroundConfig();
        const html = `
            <div class="${shellBg.appClass}" style="${shellBg.appStyle}">
                <div class="wechat-header">
                    <div class="wechat-header-left">
                        <button aria-label="返回" class="wechat-back-btn" id="back-from-menu">
                            <i class="fa-solid fa-chevron-left"></i>
                        </button>
                    </div>
                    <div class="wechat-header-title">聊天设置</div>
                    <div class="wechat-header-right"></div>
                </div>
                
                <div class="wechat-content" style="${shellBg.contentBgStyle}">
                    <!-- 聊天背景 -->
                    <div style="background: #fff; padding: 15px 20px; margin-bottom: 10px; cursor: pointer;" id="set-bg-btn">
                        <div style="display: flex; justify-content: space-between; align-items: center;">
                            <div>
                                <div style="font-size: 16px; color: #000;">设置聊天背景</div>
                                <div style="font-size: 12px; color: #999; margin-top: 3px;">更换当前聊天的背景图片</div>
                            </div>
                            <i class="fa-solid fa-chevron-right" style="color: #c8c8c8;"></i>
                        </div>
                    </div>

                    ${!isGroupChat ? `
                    <div style="background: #fff; padding: 15px 20px; margin-bottom: 10px;">
                        <div style="display: flex; justify-content: space-between; align-items: center; gap: 14px;">
                            <div style="min-width: 0;">
                                <div style="font-size: 16px; color: #000;">注入角色卡和用户信息</div>
                                <div style="font-size: 12px; color: #999; margin-top: 3px; line-height: 1.35;">关闭后，仅当前好友聊天不再带入角色卡、用户 Persona 和大厅角色/用户资料</div>
                            </div>
                            <label class="toggle-switch" style="flex: 0 0 auto;">
                                <input type="checkbox" id="wechat-profile-context-toggle" ${profileContextEnabled ? 'checked' : ''}>
                                <span class="toggle-slider"></span>
                            </label>
                        </div>
                    </div>
                    ` : ''}

                    <div style="background: #fff; padding: 15px 20px; margin-bottom: 10px;">
                        <div style="display: flex; justify-content: space-between; align-items: center; gap: 14px;">
                            <div style="min-width: 0;">
                                <div style="font-size: 16px; color: #000;">注入正文聊天记录</div>
                                <div style="font-size: 12px; color: #999; margin-top: 3px; line-height: 1.35;">关闭后，当前会话的微信聊天记录不会注入酒馆正文，不影响本窗口内保存和查看</div>
                            </div>
                            <label class="toggle-switch" style="flex: 0 0 auto;">
                                <input type="checkbox" id="wechat-offline-history-toggle" ${offlineHistoryInjectEnabled ? 'checked' : ''}>
                                <span class="toggle-slider"></span>
                            </label>
                        </div>
                    </div>

                    ${!isGroupChat ? `
                    <div style="background: #fff; padding: 15px 20px; margin-bottom: 10px;">
                        <div style="display: flex; justify-content: space-between; align-items: center; gap: 14px;">
                            <div style="min-width: 0;">
                                <div style="font-size: 16px; color: #000;">注入蜜语聊天记录</div>
                                <div style="font-size: 12px; color: #999; margin-top: 3px; line-height: 1.35;">开启后，此好友在蜜语直播间互动时会带上当前微信聊天记录</div>
                            </div>
                            <label class="toggle-switch" style="flex: 0 0 auto;">
                                <input type="checkbox" id="wechat-honey-history-toggle" ${honeyInjectEnabled ? 'checked' : ''}>
                                <span class="toggle-slider"></span>
                            </label>
                        </div>
                    </div>
                    ` : ''}

                    <!-- 拉黑好友 / 移除黑名单 -->
                    <div style="background: #fff; padding: 15px 20px; margin-bottom: 10px; cursor: pointer;" id="${isBlocked ? 'unblock-contact-btn' : 'block-contact-btn'}">
                        <div style="display: flex; justify-content: space-between; align-items: center;">
                            <div>
                                <div style="font-size: 16px; color: ${isBlocked ? '#07c160' : '#ff3b30'};">${isBlocked ? '移除黑名单' : '拉黑好友'}</div>
                                ${isBlocked ? '<div style="font-size: 12px; color: #999; margin-top: 3px;">移除后可以重新发送和接收消息</div>' : ''}
                            </div>
                            <i class="fa-solid fa-chevron-right" style="color: #c8c8c8;"></i>
                        </div>
                    </div>

                    <!-- 🔥 清空聊天记录 -->
                    <div style="background: #fff; padding: 15px 20px; margin-top: 10px; cursor: pointer;" id="clear-chat-btn">
                        <div style="display: flex; justify-content: space-between; align-items: center;">
                            <div style="font-size: 16px; color: #ff3b30;">清空聊天记录</div>
                            <i class="fa-solid fa-chevron-right" style="color: #c8c8c8;"></i>
                        </div>
                    </div>
                </div>
            </div>
        `;

        this.app.phoneShell.setContent(html);

        // 返回按钮
        document.getElementById('back-from-menu')?.addEventListener('click', () => {
            this.app.render();
        });

        // 设置背景按钮
        document.getElementById('set-bg-btn')?.addEventListener('click', () => {
            this.showBackgroundPicker();
        });

        document.getElementById('wechat-offline-history-toggle')?.addEventListener('change', (e) => {
            const enabled = !!e.target.checked;
            const ok = this.app.wechatData.setOfflineHistoryInjectionForChat?.(this.app.currentChat?.id, enabled);
            if (ok) {
                this.app.phoneShell.showNotification('微信', enabled ? '已允许当前会话聊天记录注入正文' : '已禁止当前会话聊天记录注入正文', '💬');
            }
        });

        document.getElementById('wechat-profile-context-toggle')?.addEventListener('change', (e) => {
            const enabled = !!e.target.checked;
            const ok = this.app.wechatData.setProfileContextInjectionForChat?.(this.app.currentChat?.id, enabled);
            if (ok) {
                this.app.phoneShell.showNotification('微信', enabled ? '已开启角色卡和用户信息注入' : '已关闭此好友的角色卡和用户信息注入', '💬');
            }
        });

        document.getElementById('wechat-honey-history-toggle')?.addEventListener('change', (e) => {
            const enabled = !!e.target.checked;
            const ok = this.app.wechatData.setHoneyHistoryInjectionForChat?.(this.app.currentChat?.id, enabled);
            if (ok) {
                this.app.phoneShell.showNotification('微信', enabled ? '已开启蜜语记录注入' : '已关闭蜜语记录注入', '💬');
            }
        });

        // 拉黑好友按钮
        document.getElementById('block-contact-btn')?.addEventListener('click', () => {
            this.showBlockContactDialog(false);
        });

        document.getElementById('unblock-contact-btn')?.addEventListener('click', () => {
            this.showBlockContactDialog(true);
        });

        // 🔥 清空聊天记录按钮
        document.getElementById('clear-chat-btn')?.addEventListener('click', () => {
            if (phoneConfirm('确定清空与「' + this.app.currentChat.name + '」的所有聊天记录？\n\n相关零钱流水也会清除，此操作不可恢复！')) {
                const chatId = this.app.currentChat.id;

                // 🔥 改用底层封装好的 clearMessages 方法，它内置了清空时间缓存的逻辑
                this.app.wechatData.clearMessages(chatId);
                this._clearPendingStateForChat(chatId);

                // 🔥🔥🔥 核心修复：通知手机外壳立即刷新左上角状态栏时间
                if (this.app.phoneShell && typeof this.app.phoneShell.updateStatusBarTime === 'function') {
                    this.app.phoneShell.updateStatusBarTime();
                }

                this.app.phoneShell.showNotification('已清空', '聊天记录已清空', '✅');
                setTimeout(() => this.app.render(), 1000);
            }
        });
    },

    // 🎨 显示背景选择器
    showBackgroundPicker() {
        // 🔥 在这里配置你的本地预设壁纸路径
        // 🔥 在这里配置你的本地预设壁纸路径
        const presetBgs = [
            this.app._getWechatAssetUrl('backgrounds/bg1.png'),
            this.app._getWechatAssetUrl('backgrounds/bg2.png'),
            this.app._getWechatAssetUrl('backgrounds/bg3.png'),
            this.app._getWechatAssetUrl('backgrounds/bg4.png'),
            this.app._getWechatAssetUrl('backgrounds/bg5.png'),
            this.app._getWechatAssetUrl('backgrounds/bg6.png'),
            this.app._getWechatAssetUrl('backgrounds/bg7.jpg')
        ];

        // 动态生成预设图的HTML
        const presetHtml = presetBgs.map(bg => {
            const style = bg.startsWith('#') 
                ? `background: ${bg}; border: 1px solid #e5e5e5;` 
                : `background-image: url('${bg}'); background-size: cover; background-position: center;`;
            return `<div class="preset-bg" data-bg="${bg}" style="height: 100px; border-radius: 8px; ${style} cursor: pointer; position: relative;"></div>`;
        }).join('');
        const userInfo = this.app.wechatData.getUserInfo?.() || {};
        const listBgActive = String(userInfo.chatListBackground || '').trim();
        const allChatsBgActive = String(userInfo.globalChatBackground || '').trim();
        const shellBg = this._getChatSettingsShellBackgroundConfig();
        const pickerContentStyle = `${shellBg.contentBgStyle} padding: 20px;`;
        const backgroundActionButtonStyle = `
            width: 100%;
            min-height: 54px;
            padding: 9px 8px;
            background: #ffffff;
            color: #333;
            border: 1px solid #d8d8d8;
            border-radius: 8px;
            font-size: 13px;
            font-weight: 500;
            line-height: 1.35;
            cursor: pointer;
        `;

        const html = `
            <div class="${shellBg.appClass}" style="${shellBg.appStyle}">
                <div class="wechat-header">
                    <div class="wechat-header-left">
                        <button aria-label="返回" class="wechat-back-btn" id="back-from-bg">
                            <i class="fa-solid fa-chevron-left"></i>
                        </button>
                    </div>
                    <div class="wechat-header-title">选择背景</div>
                    <div class="wechat-header-right"></div>
                </div>
                
                <div class="wechat-content" style="${pickerContentStyle}">
                    <!-- 上传自定义背景 -->
                    <div style="background: #fff; border-radius: 10px; padding: 20px; margin-bottom: 15px; text-align: center;">
                        <div style="font-size: 14px; color: #999; margin-bottom: 12px;">上传自定义背景</div>
                        <input type="file" id="bg-upload" accept="image/png, image/jpeg, image/gif, image/webp, image/*" style="display: none;">
                        <button id="upload-bg-btn" style="
                            width: 100%;
                            padding: 12px;
                            background: #ffffff;
                            color: #333;
                            border: 1px solid #d8d8d8;
                            border-radius: 8px;
                            font-size: 14px;
                            font-weight: 500;
                            cursor: pointer;
                        ">
                            <i class="fa-solid fa-upload"></i> 选择图片
                        </button>
                    </div>

                    <!-- 微信背景同步 -->
                    <div style="background: #fff; border-radius: 10px; padding: 20px; margin-bottom: 15px;">
                        <div style="font-size: 14px; color: #999; margin-bottom: 4px;">微信背景同步</div>
                        <div style="font-size: 11px; color: #07c160; margin-bottom: 12px;">
                            微信主页：${listBgActive ? '已同步' : '未同步'} · 所有会话默认：${allChatsBgActive ? '已设置' : '未设置'}
                        </div>
                        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px;">
                            <button id="sync-current-bg-to-chatlist" style="${backgroundActionButtonStyle}">同步当前会话背景</button>
                            <button id="sync-current-bg-to-all-chats" style="${backgroundActionButtonStyle}">同步所有会话背景</button>
                            <button id="clear-wechat-backgrounds" style="${backgroundActionButtonStyle} grid-column: 1 / -1; min-height: 44px;">清除背景</button>
                        </div>
                    </div>
                    
                    <!-- 预设背景 -->
                    <div style="background: #fff; border-radius: 10px; padding: 20px;">
                        <div style="font-size: 14px; color: #999; margin-bottom: 4px;">预设背景</div>
                        <div style="font-size: 11px; color: #07c160; margin-bottom: 15px;">💡 短按设为当前聊天，长按设为全局默认</div>
                        <div style="display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px;">
                            ${presetHtml}
                        </div>
                    </div>
                </div>
            </div>
        `;

        this.app.phoneShell.setContent(html);

        // 返回按钮
        document.getElementById('back-from-bg')?.addEventListener('click', () => {
            this.showChatMenu();
        });

        // 上传背景按钮
        document.getElementById('upload-bg-btn')?.addEventListener('click', () => {
            document.getElementById('bg-upload').click();
        });

        const tryCleanupBackground = (oldBg, keepSet = new Set()) => {
            const oldValue = String(oldBg || '').trim();
            if (!oldValue) return;
            if (keepSet.has(oldValue)) return;
            const cleanupTask = window.VirtualPhone?.imageManager?.deleteManagedBackgroundByPath?.(oldValue, {
                quiet: true,
                skipIfReferenced: true
            });
            cleanupTask?.catch?.(() => { });
        };

        const cleanupBackgrounds = (backgrounds, keepSet = new Set()) => {
            [...new Set((Array.isArray(backgrounds) ? backgrounds : [backgrounds])
                .map(item => String(item || '').trim())
                .filter(Boolean))]
                .forEach(item => tryCleanupBackground(item, keepSet));
        };

        const getCurrentBackgroundForSync = () => {
            const chatId = String(this.app.currentChat?.id || '').trim();
            const defaultChatBg = this.app._getWechatAssetUrl?.('backgrounds/bg1.png') || '';
            return String(this.app.wechatData.getChatBackground?.(chatId, defaultChatBg) || '').trim();
        };

        document.getElementById('sync-current-bg-to-chatlist')?.addEventListener('click', () => {
            const latestUserInfo = this.app.wechatData.getUserInfo?.() || {};
            const sourceBg = getCurrentBackgroundForSync();
            if (!sourceBg) {
                this.app.phoneShell.showNotification('提示', '当前没有可同步的聊天背景', '⚠️');
                return;
            }

            const oldListBg = String(latestUserInfo.chatListBackground || '').trim();
            this.app.wechatData.setChatListBackground(sourceBg);

            if (oldListBg && oldListBg !== sourceBg) {
                const keepSet = new Set([
                    sourceBg,
                    String(this.app.currentChat?.background || '').trim(),
                    String(latestUserInfo.globalChatBackground || '').trim(),
                    String(latestUserInfo.momentsBackground || '').trim()
                ].filter(Boolean));
                tryCleanupBackground(oldListBg, keepSet);
            }

            this.app.phoneShell.showNotification('设置成功', '当前会话背景已同步到微信主页', '✅');
            setTimeout(() => this.app.render(), 320);
        });

        document.getElementById('sync-current-bg-to-all-chats')?.addEventListener('click', () => {
            const sourceBg = getCurrentBackgroundForSync();
            if (!sourceBg) {
                this.app.phoneShell.showNotification('提示', '当前没有可同步的聊天背景', '⚠️');
                return;
            }

            const latestUserInfo = this.app.wechatData.getUserInfo?.() || {};
            const replacedBackgrounds = [
                latestUserInfo.globalChatBackground,
                ...this.app.wechatData.getChatList().map(chat => chat?.background)
            ];
            const result = this.app.wechatData.setAllChatBackgrounds(sourceBg);
            cleanupBackgrounds(replacedBackgrounds, new Set([sourceBg]));

            const chatCount = Number(result?.chatCount || 0);
            const message = chatCount > 0
                ? `已同步 ${chatCount} 个现有会话，并设为新会话默认背景`
                : '已设为所有会话和新会话的默认背景';
            this.app.phoneShell.showNotification('设置成功', message, '✅');
            setTimeout(() => this.app.render(), 320);
        });

        document.getElementById('clear-wechat-backgrounds')?.addEventListener('click', () => {
            const modalId = 'wechat-background-clear-modal';
            document.getElementById(modalId)?.remove();

            const modal = document.createElement('div');
            modal.id = modalId;
            modal.style.cssText = 'position:absolute;inset:0;z-index:100000;background:rgba(0,0,0,.32);display:flex;align-items:flex-end;justify-content:center;padding:12px;box-sizing:border-box;';
            modal.innerHTML = `
                <div role="dialog" aria-modal="true" aria-label="选择要清除的背景" style="width:100%;max-width:330px;overflow:hidden;border-radius:8px;background:#f2f2f7;box-shadow:0 12px 36px rgba(0,0,0,.22);">
                    <div style="padding:14px 16px 10px;text-align:center;background:rgba(255,255,255,.94);">
                        <div style="font-size:14px;font-weight:600;color:#111;">清除背景</div>
                        <div style="margin-top:4px;font-size:11px;line-height:1.45;color:#888;">选择清除范围</div>
                    </div>
                    <button type="button" data-wechat-background-clear="current" style="width:100%;min-height:50px;padding:8px 14px;border:0;border-top:1px solid #e5e5e5;background:#fff;color:#111;font-size:14px;cursor:pointer;">清除当前会话背景</button>
                    <button type="button" data-wechat-background-clear="global" style="width:100%;min-height:50px;padding:8px 14px;border:0;border-top:1px solid #e5e5e5;background:#fff;color:#111;font-size:14px;cursor:pointer;">清除全局背景</button>
                    <button type="button" data-wechat-background-clear="all" style="width:100%;min-height:50px;padding:8px 14px;border:0;border-top:1px solid #e5e5e5;background:#fff;color:#d93025;font-size:14px;font-weight:600;cursor:pointer;">清除所有会话及全局背景</button>
                    <button type="button" data-wechat-background-clear="cancel" style="width:100%;min-height:48px;margin-top:7px;padding:8px 14px;border:0;background:#fff;color:#576b95;font-size:14px;font-weight:600;cursor:pointer;">取消</button>
                </div>
            `;

            const host = document.querySelector('.phone-view-current') || document.body;
            host.appendChild(modal);
            const close = () => modal.remove();
            const finish = (message, oldBackgrounds = []) => {
                close();
                cleanupBackgrounds(oldBackgrounds);
                this.app.phoneShell.showNotification('已清除', message, '✅');
                setTimeout(() => this.app.render(), 320);
            };

            modal.addEventListener('click', (event) => {
                if (event.target === modal) close();
            });
            modal.querySelector('[data-wechat-background-clear="cancel"]')?.addEventListener('click', close);

            modal.querySelector('[data-wechat-background-clear="current"]')?.addEventListener('click', () => {
                const chatId = String(this.app.currentChat?.id || '').trim();
                const latestUserInfo = this.app.wechatData.getUserInfo?.() || {};
                const oldCurrentBg = String(this.app.currentChat?.background || '').trim();
                const globalBg = String(latestUserInfo.globalChatBackground || '').trim();
                if (!oldCurrentBg && !globalBg) {
                    close();
                    this.app.phoneShell.showNotification('提示', '当前会话已经使用默认背景', 'ℹ️');
                    return;
                }

                const defaultChatBg = this.app._getWechatAssetUrl('backgrounds/bg1.png');
                this.app.wechatData.setChatBackground(chatId, globalBg ? defaultChatBg : null);
                finish('当前会话背景已恢复默认', [oldCurrentBg]);
            });

            modal.querySelector('[data-wechat-background-clear="global"]')?.addEventListener('click', () => {
                const latestUserInfo = this.app.wechatData.getUserInfo?.() || {};
                const oldListBg = String(latestUserInfo.chatListBackground || '').trim();
                const oldGlobalBg = String(latestUserInfo.globalChatBackground || '').trim();
                if (!oldListBg && !oldGlobalBg) {
                    close();
                    this.app.phoneShell.showNotification('提示', '当前未设置全局背景', 'ℹ️');
                    return;
                }

                this.app.wechatData.setChatListBackground(null);
                this.app.wechatData.setGlobalChatBackground(null);
                finish('全局背景已恢复默认，单独会话背景保持不变', [oldListBg, oldGlobalBg]);
            });

            modal.querySelector('[data-wechat-background-clear="all"]')?.addEventListener('click', () => {
                const latestUserInfo = this.app.wechatData.getUserInfo?.() || {};
                const oldBackgrounds = [
                    latestUserInfo.chatListBackground,
                    latestUserInfo.globalChatBackground,
                    ...this.app.wechatData.getChatList().map(chat => chat?.background)
                ];

                this.app.wechatData.setChatListBackground(null);
                this.app.wechatData.setAllChatBackgrounds(null);
                finish('所有会话及全局背景已恢复默认', oldBackgrounds);
            });
        });

        // 上传背景 - 支持裁剪
        document.getElementById('bg-upload')?.addEventListener('change', async (e) => {
            const file = e.target.files[0];
            if (!file) return;
            e.target.value = '';

            try {
                const cropper = new ImageCropper({
                    title: '裁剪聊天背景',
                    outputWidth: 1080,
                    outputHeight: 1920,
                    quality: 0.9,
                    maxFileSize: 5 * 1024 * 1024
                });

                const croppedImage = await cropper.open(file);

                const finalUrl = await window.VirtualPhone?.imageManager?.uploadDataUrl?.(croppedImage, 'chatbg');
                if (!finalUrl) throw new Error('图片上传管理器未初始化');
                const imageManager = window.VirtualPhone?.imageManager;

                // 🔥 提示用户：全局还是局部？
                const isGlobal = phoneConfirm("上传成功！\n\n点击【确定】将此图片设为「全局微信背景」\n点击【取消】仅设为「当前聊天背景」");
                if (isGlobal) {
                    const latestUserInfo = this.app.wechatData.getUserInfo?.() || {};
                    const oldGlobalBg = String(latestUserInfo.globalChatBackground || '').trim();
                    const oldListBg = String(latestUserInfo.chatListBackground || '').trim();
                    this.app.wechatData.setGlobalChatBackground(finalUrl);
                    this.app.wechatData.setChatListBackground(finalUrl);
                    // 清空当前聊天的独立背景，让它跟随全局
                    this.app.wechatData.setChatBackground(this.app.currentChat.id, null); 
                    if (oldGlobalBg && oldGlobalBg !== finalUrl) {
                        const cleanupTask = imageManager?.deleteManagedBackgroundByPath?.(oldGlobalBg, { quiet: true, skipIfReferenced: true });
                        cleanupTask?.catch?.(() => { });
                    }
                    if (oldListBg && oldListBg !== finalUrl && oldListBg !== oldGlobalBg) {
                        const cleanupTask = imageManager?.deleteManagedBackgroundByPath?.(oldListBg, { quiet: true, skipIfReferenced: true });
                        cleanupTask?.catch?.(() => { });
                    }
                    this.app.phoneShell.showNotification('设置成功', '全局微信背景已更新', '✅');
                } else {
                    const oldChatBg = String(this.app.currentChat?.background || '').trim();
                    this.app.wechatData.setChatBackground(this.app.currentChat.id, finalUrl);
                    if (oldChatBg && oldChatBg !== finalUrl) {
                        const cleanupTask = imageManager?.deleteManagedBackgroundByPath?.(oldChatBg, { quiet: true, skipIfReferenced: true });
                        cleanupTask?.catch?.(() => { });
                    }
                    this.app.phoneShell.showNotification('设置成功', '当前聊天背景已更新', '✅');
                }
                
                setTimeout(() => this.app.render(), 500);
            } catch (error) {
                if (error.message !== '用户取消') {
                    this.app.phoneShell.showNotification('上传失败', error.message, '❌');
                }
            }
        });

        // 🔥 预设背景点击/长按事件绑定
        document.querySelectorAll('.preset-bg').forEach(item => {
            const bg = item.dataset.bg;
            let pressTimer;
            let isLongPress = false;

            const startPress = () => {
                isLongPress = false;
                pressTimer = setTimeout(() => {
                    isLongPress = true;
                    // 长按逻辑：设置为全局
                    this.app.wechatData.setGlobalChatBackground(bg);
                    this.app.wechatData.setChatListBackground(bg);
                    // 清空当前聊天的局部设置，跟随全局
                    this.app.wechatData.setChatBackground(this.app.currentChat.id, null);
                    this.app.phoneShell.showNotification('设置成功', '已设为全局微信背景', '✅');
                    
                    // 触觉反馈（如果设备支持）
                    if (navigator.vibrate) navigator.vibrate(50);
                    
                    setTimeout(() => this.app.render(), 800);
                }, 600); // 600毫秒触发长按
            };

            const endPress = (e) => {
                clearTimeout(pressTimer);
                if (!isLongPress) {
                    // 短按逻辑：设置为当前聊天
                    this.app.wechatData.setChatBackground(this.app.currentChat.id, bg);
                    this.app.phoneShell.showNotification('设置成功', '当前聊天背景已更新', '✅');
                    setTimeout(() => this.app.render(), 800);
                }
            };

            // 电脑端鼠标事件
            item.addEventListener('mousedown', startPress);
            item.addEventListener('mouseup', endPress);
            item.addEventListener('mouseleave', () => clearTimeout(pressTimer));

            // 手机端触摸事件
            item.addEventListener('touchstart', (e) => {
                // e.preventDefault(); // 不要阻止默认事件，否则无法滚动
                startPress();
            }, { passive: true });
            item.addEventListener('touchend', endPress);
            item.addEventListener('touchmove', () => clearTimeout(pressTimer));
            
            // 屏蔽右键菜单，防止长按时跳出浏览器菜单
            item.addEventListener('contextmenu', e => { e.preventDefault(); });
        });
    },

    /* ================= [v4.40.0 · R5-X5] 「共同往事」选择器面板 ================= */
    /**
     * 为**当前这一组**挑安全可共享的旧事。
     *
     * 【这一面治的欠债】群聊里想提一件旧事时，此前只能凭人脑记「丙不知道这件事」；
     *   而**加一个人就整个结论作废**这件事在界面上没有任何落点。
     *   本面板分列「可共享 / 不许说 / 判不了」，并在成员变更时**整块作废**。
     *
     * 【三条纪律】
     *   ① 判定走 `app.sharedPastPack(members)`（控制器转交纯契约件）——
     *      本视图**不自己判**谁该知道（那是本项最容易写错的一处）；
     *   ② 交接前必须过 `gate`（成员变了 ⇒ **拦住**，不能沿旧草稿一键误发）；
     *   ③ 不从亲密度推定知情：本机没有知情数据时**如实报判不了**。
     */
    openSharedPastPanel() {
        const currentView = this.getCurrentWechatView();
        if (!currentView) return;
        const members = (() => {
            try {
                const id = this.app?.currentChat?.id;
                const list = this.app?.wechatData?.getGroupMembers?.(id) || [];
                return Array.isArray(list) ? list.map((x) => String(x == null ? '' : x).trim()).filter(Boolean) : [];
            } catch (_e) { return []; }
        })();
        let pack = null;
        try {
            this.app?.sharedPastSetMembers?.(members);
            pack = this.app?.sharedPastPack?.(members) || null;
        } catch (_e) { pack = null; }
        /* 每次预览都记下「这次是哪一组」：下次成员变了才判得出作废。 */
        try { this.app?.sharedPastMark?.(); } catch (_e) { /* 忽略 */ }
        const line = pack ? String(pack.line || '') : '共同往事：本版 App 未接线（不是「没有可共享的旧事」）';
        const gate = (pack && pack.gate) ? pack.gate : { ok: false, line: '判不了（没有这一面）' };
        const rows = (pack && Array.isArray(pack.rows)) ? pack.rows : [];
        /* [R13-O6] 「判不了（没有这一面）」与「这一组真的没有旧事」处置相反：前者去看诊断，后者换一组。 */
        const rowWhy = !(pack && pack.face) ? 'not-mounted' : (!gate.ok ? 'read-failed' : 'no-data');
        const rowHtml = rows.length
            ? rows.map((r) => '<div class="wx-shared-row">' + this._escapeHtml(String((r && r.line) || '')) + '</div>').join('')
            : '<div class="wx-shared-none" ' + FACE_ATTR + '="' + rowWhy + '" data-face="' + (rowWhy === 'no-data' ? 'empty' : 'absent') + '">'
                + (rowWhy === 'no-data' ? '这一组还没有可列的旧事' : '这一组的旧事读不出来（这不等于没有旧事）') + '</div>';

        currentView.querySelectorAll('.wx-shared-panel').forEach((p) => p.remove());
        const panel = document.createElement('div');
        panel.className = 'wx-shared-panel';
        panel.style.cssText = 'position:absolute;left:0;right:0;bottom:0;z-index:10060;'
            + 'background:rgba(255,255,255,0.97);backdrop-filter:blur(8px);'
            + 'border-top-left-radius:12px;border-top-right-radius:12px;'
            + 'box-shadow:0 -2px 12px rgba(0,0,0,0.16);padding:12px 14px;max-height:66%;overflow:auto;';
        panel.innerHTML = ''
            + '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px;">'
            + '<b style="font-size:14px;">共同往事（这一组）</b>'
            + '<button type="button" class="wx-shared-close" style="border:none;background:transparent;font-size:16px;cursor:pointer;color:#666;">×</button>'
            + '</div>'
            + '<div style="font-size:12px;color:#333;line-height:1.6;">' + this._escapeHtml(line) + '</div>'
            + '<div style="font-size:12px;color:#9a3412;background:#fff7ed;border-radius:6px;padding:6px 8px;margin:6px 0;">'
            + this._escapeHtml(String(gate.line || '')) + '</div>'
            + '<div style="font-size:11px;color:#8a8aa0;margin:4px 0;">逐件（「不许说」与「判不了」是两件事）</div>'
            + '<div>' + rowHtml + '</div>'
            + '<div style="font-size:11px;color:#8a8aa0;margin-top:8px;">本面板不从亲密度推定知情：本机没有知情数据时如实说「判不了」。</div>';
        const host = currentView.querySelector('.wechat-app') || currentView;
        if (!host?.appendChild) return;
        host.appendChild(panel);
        panel.querySelector('.wx-shared-close')?.addEventListener('click', () => panel.remove());
    },

    /* ================= [v4.39.0 · R5-X4] 「来自哪里」传闻源头面板 ================= */
    /**
     * 从一条消息进入传闻源头图。
     *
     * 【这一面治的欠债】「一条消息被转了三次」与「三个目击者各说了一遍」此前完全同形，
     *   而两者处置相反（前者仍是孤证、后者才算互相印证）。本面板把
     *   **独立来源数 / 转述数 / 未标注数 / 反证数 / 已撤回数**分列摆出来。
     *
     * 【三条纪律】
     *   ① 取数走 `app.rumorFaceOf(msg)`（控制器转交纯契约件）—— 本视图**不自己判**
     *      「算不算独立来源」（那是本项最容易写错的一处）；
     *   ② 没有证据链就**不画任何线**（只列真实存在的来源，不猜）；
     *   ③ 被撤回的源**照旧列出**并标失效，不许从清单里拿掉。
     */
    openRumorSourcePanel(messageIndex, messageId) {
        const currentView = this.getCurrentWechatView();
        if (!currentView) return;
        const messages = this.app?.wechatData?.getMessages?.(this.app?.currentChat?.id) || [];
        const byId = String(messageId || '').trim();
        const message = byId
            ? (messages.find((m) => String(m?.id || '').trim() === byId) || messages[messageIndex])
            : messages[messageIndex];
        if (!message) return;
        let face = null;
        try { face = this.app.rumorFaceOf?.(message) || null; } catch (_e) { face = null; }
        /* 取数口读不出时**如实说读不出**，不假装「没有来源」（两者处置相反）。 */
        const line = face ? String(face.line || '') : '来源：本版 App 未接线（不是「没有来源」）';
        const corroboration = face ? String(face.corroboration || '') : '判不了';
        const rows = (face && Array.isArray(face.rows)) ? face.rows : [];
        const rowHtml = rows.length
            ? rows.map((r) => '<div class="wx-rumor-row">' + this._escapeHtml(String((r && r.line) || '')) + '</div>').join('')
            : '<div class="wx-rumor-none">没有可列出的来源（**不画编造的连线**）</div>';

        currentView.querySelectorAll('.wx-rumor-panel').forEach((p) => p.remove());
        const panel = document.createElement('div');
        panel.className = 'wx-rumor-panel';
        panel.style.cssText = 'position:absolute;left:0;right:0;bottom:0;z-index:10050;'
            + 'background:rgba(255,255,255,0.97);backdrop-filter:blur(8px);'
            + 'border-top-left-radius:12px;border-top-right-radius:12px;'
            + 'box-shadow:0 -2px 12px rgba(0,0,0,0.16);padding:12px 14px;max-height:62%;overflow:auto;';
        panel.innerHTML = ''
            + '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px;">'
            + '<b style="font-size:14px;">来自哪里</b>'
            + '<button type="button" class="wx-rumor-close" style="border:none;background:transparent;font-size:16px;cursor:pointer;color:#666;">×</button>'
            + '</div>'
            + '<div style="font-size:12px;color:#333;line-height:1.6;">' + this._escapeHtml(line) + '</div>'
            + '<div style="font-size:12px;color:#9a3412;background:#fff7ed;border-radius:6px;padding:6px 8px;margin:6px 0;">'
            + this._escapeHtml(corroboration) + '</div>'
            + '<div style="font-size:11px;color:#8a8aa0;margin:4px 0;">逐条来源（反证排在最前；被撤回的照旧列出）</div>'
            + '<div>' + rowHtml + '</div>'
            + '<div style="font-size:11px;color:#8a8aa0;margin-top:8px;">本面板只列**真实存在的来源**：没有证据链时一条都不画。</div>';
        const host = currentView.querySelector('.wechat-app') || currentView;
        if (!host?.appendChild) return;
        host.appendChild(panel);
        panel.querySelector('.wx-rumor-close')?.addEventListener('click', () => panel.remove());
    },

    /**
     * 取一条消息在传闻面上的读数（**只转发**：控制器转交纯契约件）。
     *   与 `pgRowFace` 同族：视图不查图、不自己判「算不算独立来源」。
     */
    rumorFaceOf(message) {
        try { return this.app?.rumorFaceOf?.(message) || null; } catch (_e) { return null; }
    },

    showMessageMenu(messageIndex) {
        const currentView = this.getCurrentWechatView();
        const messagesDiv = currentView?.querySelector('#chat-messages');
        if (!messagesDiv) return;

        // 🔥 核心修复：打开新菜单前，先解绑上一轮全局关闭监听，避免事件泄露（闪烁元凶）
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

        const messages = this.app.wechatData.getMessages(this.app.currentChat.id);
        const message = messages[messageIndex];
        if (!message) return;

        // 移除当前视图旧菜单
        currentView.querySelectorAll('.message-action-menu, .wechat-time-marker-menu').forEach(menu => menu.remove());

        // 获取消息元素并判断对齐方向。优先用 message id 定位，避免隐藏/过滤消息导致 DOM 顺序和数据下标偏移。
        const messageId = String(message.id || '').trim();
        const allMessageElements = Array.from(messagesDiv.querySelectorAll('.chat-message'));
        const messageElement = messageId
            ? allMessageElements.find(el => String(el?.dataset?.messageId || '').trim() === messageId)
            || allMessageElements.find(el => Number.parseInt(el?.dataset?.messageIndex || '', 10) === messageIndex)
            : allMessageElements.find(el => Number.parseInt(el?.dataset?.messageIndex || '', 10) === messageIndex)
            || allMessageElements[messageIndex];
        if (!messageElement) return;

        const isRight = messageElement.classList.contains('message-right');

        // 找到消息内容区域
        const contentEl = messageElement.querySelector('.message-content');
        if (!contentEl) return;

        // 找到气泡元素（包括图片）
        const bubbleEl = contentEl.querySelector('.message-text, .message-voice, .message-redpacket, .message-image-box, .message-transfer, .message-location, .message-call-record, .message-call-text, .message-sticker-box, .message-weibo-card, .message-wangxiang-task-card, .message-poker-card, .message-werewolf-card, .message-undercover-card, .message-music-card, .message-music-listen-card');
        if (!bubbleEl) return;

        const isTextMessage = message.type === 'text' || !message.type;
        const isLocationMessage = message.type === 'location';
        const isImageMessage = message.type === 'image';
        const isImagePromptMessage = message.type === 'image_prompt';
        const isSystemMessage = message.type === 'system';
        const hasCallTranscript = message.type === 'call_record'
            && message.status === 'answered'
            && Array.isArray(message.transcript)
            && message.transcript.length > 0;

        // 系统消息不显示菜单
        if (isSystemMessage) return;

        let buttonsHtml = '';

        if (isTextMessage || isLocationMessage || isImagePromptMessage) {
            buttonsHtml += `<button type="button" class="msg-action-btn" data-action="edit" data-index="${messageIndex}" data-message-id="${this._escapeHtml(messageId)}" style="background: transparent; color: #333; border: none; border-right: 0.5px solid rgba(0,0,0,0.08); padding: 4px 8px; font-size: 11px; cursor: pointer;">编辑</button>`;
        }
        buttonsHtml += `<button type="button" class="msg-action-btn" data-action="multi-select" data-index="${messageIndex}" data-message-id="${this._escapeHtml(messageId)}" style="background: transparent; color: #333; border: none; border-right: 0.5px solid rgba(0,0,0,0.08); padding: 4px 8px; font-size: 11px; cursor: pointer;">多选</button>`;
        if (isTextMessage || isImageMessage) {
            buttonsHtml += `<button type="button" class="msg-action-btn" data-action="quote" data-index="${messageIndex}" data-message-id="${this._escapeHtml(messageId)}" style="background: transparent; color: #333; border: none; border-right: 0.5px solid rgba(0,0,0,0.08); padding: 4px 8px; font-size: 11px; cursor: pointer;">引用</button>`;
        }
        if (hasCallTranscript) {
            buttonsHtml += `<button type="button" class="msg-action-btn" data-action="view" data-index="${messageIndex}" data-message-id="${this._escapeHtml(messageId)}" style="background: transparent; color: #333; border: none; border-right: 0.5px solid rgba(0,0,0,0.08); padding: 4px 8px; font-size: 11px; cursor: pointer;">查看</button>`;
        }
        /* [v4.39.0 · R5-X4] 「来自哪里」：从一条消息进入传闻源头图。
         *   只在**文本 / 图片 / 微博卡**这类「可以是被转述的内容」上给；
         *   它回答的是本项要的那一问：「这几条到底是一个来源，还是几个独立来源」——
         *   **热度高 ≠ 独立来源多**。 */
        if (isTextMessage || isImageMessage) {
            buttonsHtml += `<button type="button" class="msg-action-btn" data-action="rumor-source" data-index="${messageIndex}" data-message-id="${this._escapeHtml(messageId)}" style="background: transparent; color: #333; border: none; border-right: 0.5px solid rgba(0,0,0,0.08); padding: 4px 8px; font-size: 11px; cursor: pointer;">来自哪里</button>`;
        }
        /* [v4.40.0 · R5-X5] 「共同往事」：为**当前这一组**挑安全可共享的旧事。
         *   只在**群聊**里给（本项要治的是「一屋子人里谁能说哪件旧事」）。 */
        if (this.app?.currentChat?.type === 'group') {
            buttonsHtml += `<button type="button" class="msg-action-btn" data-action="shared-past" data-index="${messageIndex}" data-message-id="${this._escapeHtml(messageId)}" style="background: transparent; color: #333; border: none; border-right: 0.5px solid rgba(0,0,0,0.08); padding: 4px 8px; font-size: 11px; cursor: pointer;">共同往事</button>`;
        }
        buttonsHtml += `<button type="button" class="msg-action-btn" data-action="recall" data-index="${messageIndex}" data-message-id="${this._escapeHtml(messageId)}" style="background: transparent; color: #333; border: none; border-right: 0.5px solid rgba(0,0,0,0.08); padding: 4px 8px; font-size: 11px; cursor: pointer;">撤回</button>`;
        buttonsHtml += `<button type="button" class="msg-action-btn" data-action="delete" data-index="${messageIndex}" data-message-id="${this._escapeHtml(messageId)}" style="background: transparent; color: #ff3b30; border: none; padding: 4px 8px; font-size: 11px; cursor: pointer;">删除</button>`;

        const menuEl = document.createElement('div');
        menuEl.className = 'message-action-menu wechat-message-action-menu';
        menuEl.style.cssText = `
            position: absolute !important;
            left: 0 !important;
            top: 0 !important;
            right: auto !important;
            bottom: auto !important;
            z-index: 10040 !important;
            max-width: calc(100% - 16px) !important;
            margin: 0 !important;
            visibility: hidden !important;
            transform: none !important;
        `;
        menuEl.innerHTML = `
            <div style="display: flex; background: rgba(255,255,255,0.9); backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px); border-radius: 4px; overflow: hidden; box-shadow: 0 1px 4px rgba(0,0,0,0.12); white-space: nowrap;">
                ${buttonsHtml}
            </div>
        `;

        const menuHost = bubbleEl.closest('.phone-view-layer')
            || currentView?.querySelector?.('.wechat-app')
            || currentView;
        if (!menuHost?.appendChild || !menuHost?.getBoundingClientRect) return;
        menuHost.appendChild(menuEl);

        const positionMenu = () => {
            if (!menuEl.isConnected || !bubbleEl.isConnected) return;
            const hostRect = menuHost.getBoundingClientRect();
            const bubbleRect = bubbleEl.getBoundingClientRect();
            const menuRect = menuEl.getBoundingClientRect();
            const hostWidth = hostRect.width || menuHost.clientWidth || 0;
            const hostHeight = hostRect.height || menuHost.clientHeight || 0;
            const edge = 8;
            const gap = 4;

            let left = isRight
                ? bubbleRect.right - hostRect.left - menuRect.width
                : bubbleRect.left - hostRect.left;
            const maxLeft = Math.max(edge, hostWidth - menuRect.width - edge);
            left = Math.min(Math.max(edge, left), maxLeft);

            const above = bubbleRect.top - hostRect.top - menuRect.height - gap;
            const below = bubbleRect.bottom - hostRect.top + gap;
            const maxTop = Math.max(edge, hostHeight - menuRect.height - edge);
            const top = above >= edge
                ? above
                : Math.min(Math.max(edge, below), maxTop);

            menuEl.style.setProperty('left', `${Math.round(left)}px`, 'important');
            menuEl.style.setProperty('top', `${Math.round(top)}px`, 'important');
            menuEl.style.setProperty('right', 'auto', 'important');
            menuEl.style.setProperty('bottom', 'auto', 'important');
            menuEl.style.setProperty('visibility', 'visible', 'important');
        };
        positionMenu();
        requestAnimationFrame(positionMenu);

        // 🔥 定义统一的菜单清理函数，彻底切断内存泄漏
        const cleanupMenu = () => {
            currentView.querySelectorAll('.message-action-menu').forEach(m => m.remove());
            if (typeof this._activeCloseMenu === 'function') {
                document.removeEventListener('click', this._activeCloseMenu);
                document.removeEventListener('touchend', this._activeCloseMenu);
                this._activeCloseMenu = null;
            }
        };

        // 按钮点击事件
        menuEl.querySelectorAll('.msg-action-btn').forEach(btn => {
            this._bindWechatMenuAction(btn, () => {
                const action = btn.dataset.action;
                const index = parseInt(btn.dataset.index);
                const actionMessageId = String(btn.dataset.messageId || '').trim();
                const messages = this.app.wechatData.getMessages(this.app.currentChat.id) || [];
                const resolvedIndex = actionMessageId
                    ? messages.findIndex(msg => String(msg?.id || '').trim() === actionMessageId)
                    : index;
                const safeIndex = resolvedIndex !== -1 ? resolvedIndex : index;

                cleanupMenu(); // 🔥 核心：执行任何操作前，先打扫干净战场！

                if (action === 'delete') {
                    this.deleteMessage(safeIndex, actionMessageId);
                } else if (action === 'edit') {
                    const targetMessage = messages?.[safeIndex];
                    if (targetMessage?.type === 'image_prompt') {
                        this.openImagePromptEditor(targetMessage.id || actionMessageId);
                    } else {
                        this.editMessage(safeIndex, actionMessageId);
                    }
                } else if (action === 'multi-select') {
                    const targetMessage = messages?.[safeIndex];
                    this.enterMessageSelectionMode(targetMessage?.id || null);
                } else if (action === 'rumor-source') {
                    this.openRumorSourcePanel(safeIndex, actionMessageId);
                } else if (action === 'shared-past') {
                    this.openSharedPastPanel();
                } else if (action === 'recall') {
                    this.recallMessage(safeIndex, actionMessageId);
                } else if (action === 'quote') {
                    this.quoteMessage(safeIndex, actionMessageId);
                } else if (action === 'view') {
                    this.viewCallTranscript(safeIndex, actionMessageId);
                }
            });
        });

        // 外部点击关闭事件
        setTimeout(() => {
            const openedAt = Date.now();
            const closeMenu = (evt) => {
                // 移动端长按后的首个回流点击不关菜单，避免闪现
                if (Date.now() - openedAt < 350) return;
                if (menuEl.contains(evt.target)) return;
                cleanupMenu(); // 点击外侧时打扫战场
            };
            this._activeCloseMenu = closeMenu;
            document.addEventListener('click', closeMenu);
            document.addEventListener('touchend', closeMenu);
        }, 0);
    },

    // 📄 查看通话 transcript（长按菜单 -> 查看）
    viewCallTranscript(messageIndex, messageId = '') {
        const messages = this.app.wechatData.getMessages(this.app.currentChat.id);
        const safeMessageId = String(messageId || '').trim();
        const message = safeMessageId
            ? messages.find(msg => String(msg?.id || '').trim() === safeMessageId)
            : messages[messageIndex];
        if (!message || message.type !== 'call_record') return;

        const transcript = Array.isArray(message.transcript) ? message.transcript : [];
        if (transcript.length === 0) {
            this.app.phoneShell?.showNotification('提示', '该通话没有可查看的记录', 'ℹ️');
            return;
        }

        document.getElementById('wechat-call-transcript-modal')?.remove();

        const userInfo = this.app.wechatData.getUserInfo();
        const userName = userInfo?.name || '我';
        const callTypeName = message.callType === 'video' ? '视频通话' : '语音通话';
        const title = `${callTypeName} · ${message.duration || ''}`.trim();

        const transcriptHtml = transcript.map(item => {
            const from = String(item?.from || '').trim();
            const text = String(item?.text || '').trim();
            if (!text) return '';

            const isMe = from === 'me' || from === userName;
            const speaker = isMe ? userName : from;

            return `
                <div style="display:flex; ${isMe ? 'justify-content:flex-end;' : 'justify-content:flex-start;'} margin-bottom:8px;">
                    <div style="max-width:82%; display:flex; flex-direction:column; ${isMe ? 'align-items:flex-end;' : 'align-items:flex-start;'}">
                        <div style="font-size:10px; color:#888; margin-bottom:2px;">${this._escapeHtml(speaker)}</div>
                        <div style="
                            background:${isMe ? '#95ec69' : '#fff'};
                            color:#222;
                            border-radius:10px;
                            padding:7px 10px;
                            font-size:12px;
                            line-height:1.45;
                            box-shadow:${isMe ? 'none' : '0 1px 2px rgba(0,0,0,0.08)'};
                            word-break:break-word;
                        ">${this._escapeHtml(text)}</div>
                    </div>
                </div>
            `;
        }).join('');

        const html = `
            <div id="wechat-call-transcript-modal" class="wechat-call-transcript-overlay" style="
                position:absolute; inset:0; z-index:9999;
                background:rgba(0,0,0,0.36);
                display:flex; align-items:center; justify-content:center;
                padding:18px 14px;
                box-sizing:border-box;
            ">
                <div class="wechat-call-transcript-panel" style="
                    width:100%; max-width:330px; max-height:78%;
                    background:#f5f5f5;
                    border-radius:14px;
                    box-shadow:0 12px 28px rgba(0,0,0,0.22);
                    overflow:hidden;
                    display:flex; flex-direction:column;
                ">
                    <div style="
                        height:42px; flex-shrink:0;
                        display:flex; align-items:center; justify-content:space-between;
                        padding:0 10px 0 12px;
                        border-bottom:1px solid rgba(0,0,0,0.06);
                        background:#fff;
                    ">
                        <div style="font-size:13px; color:#222; font-weight:500; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">
                            ${this._escapeHtml(title)}
                        </div>
                        <button aria-label="关闭" id="wechat-call-transcript-close" style="
                            border:none; background:transparent; color:#666;
                            width:28px; height:28px; border-radius:6px; cursor:pointer;
                            display:flex; align-items:center; justify-content:center;
                        ">
                            <i class="fa-solid fa-xmark"></i>
                        </button>
                    </div>
                    <div class="wechat-call-transcript-body" style="
                        flex:1; overflow-y:auto; overflow-x:hidden;
                        -webkit-overflow-scrolling:touch;
                        padding:10px 10px 12px;
                        box-sizing:border-box;
                    ">
                        ${transcriptHtml || '<div style="font-size:12px;color:#999;text-align:center;padding:14px 0;">暂无内容</div>'}
                    </div>
                </div>
            </div>
        `;

        const host = document.querySelector('.phone-view-current') || document.body;
        host.insertAdjacentHTML('beforeend', html);

        const close = () => {
            document.getElementById('wechat-call-transcript-modal')?.remove();
        };
        document.getElementById('wechat-call-transcript-close')?.addEventListener('click', close);
        document.getElementById('wechat-call-transcript-modal')?.addEventListener('click', (e) => {
            if (e.target?.id === 'wechat-call-transcript-modal') close();
        });
    },

    // 🗑️ 删除消息
    deleteMessage(messageIndex, messageId = '') {
        // 直接删除，不需要确认（因为已经是长按操作了）
        const chatId = this.app.currentChat.id;
        const messages = this.app.wechatData.getMessages(chatId) || [];
        const safeMessageId = String(messageId || '').trim();
        const resolvedIndex = safeMessageId
            ? messages.findIndex(msg => String(msg?.id || '').trim() === safeMessageId)
            : messageIndex;
        const safeIndex = resolvedIndex !== -1 ? resolvedIndex : messageIndex;
        if (!messages[safeIndex]) return;

        const deletedImageUrls = this._collectManagedWechatGeneratedImages(messages[safeIndex]);
        this.app.wechatData.deleteMessage(chatId, safeIndex);
        this._cleanupWechatGeneratedImages(deletedImageUrls);

        // 🔥 局部刷新：只更新消息列表，不重绘整个界面
        this._refreshCurrentChatMessages({ keepScroll: true });

        // 🔥🔥🔥 核心修复：通知手机外壳立即刷新左上角状态栏时间
        if (this.app.phoneShell && typeof this.app.phoneShell.updateStatusBarTime === 'function') {
            this.app.phoneShell.updateStatusBarTime();
        }
    },

    deleteManualTimeMarker(messageIndex, messageId = '') {
        const chatId = String(this.app?.currentChat?.id || '').trim();
        if (!chatId) return;

        const messages = this.app.wechatData.getMessages(chatId) || [];
        const safeMessageId = String(messageId || '').trim();
        const resolvedIndex = safeMessageId
            ? messages.findIndex(msg => String(msg?.id || '').trim() === safeMessageId)
            : messageIndex;
        const safeIndex = resolvedIndex !== -1 ? resolvedIndex : messageIndex;
        const marker = messages[safeIndex];
        if (!marker || !(marker?.isTimeMarker === true || marker?.type === 'time_marker')) return;

        this.app.wechatData.deleteMessage(chatId, safeIndex);
        this._refreshCurrentChatMessages({ keepScroll: true });

        this.app.phoneShell?.updateStatusBarTime?.();
        window.VirtualPhone?.home?.render?.({ forceDomRefresh: true });
        this.app.phoneShell?.showNotification?.('已删除', '时间推进已删除', '✅');
    },

    // 🔄 撤回消息
    recallMessage(messageIndex, messageId = '') {
        const messages = this.app.wechatData.getMessages(this.app.currentChat.id);
        const safeMessageId = String(messageId || '').trim();
        const message = safeMessageId
            ? messages.find(msg => String(msg?.id || '').trim() === safeMessageId)
            : messages[messageIndex];
        if (!message) return;

        // 获取发送者名字
        const userInfo = this.app.wechatData.getUserInfo();
        const isMe = message.from === 'me' || message.from === userInfo.name;
        const senderName = isMe ? (userInfo.name || '你') : message.from;

        // 将消息替换为系统消息
        message.type = 'system';
        message.from = 'system';
        message.content = `"${senderName}"撤回了一条消息`;

        // 保存数据
        this.app.wechatData.saveData();

        // 🔥 局部刷新：只更新消息列表，不重绘整个界面
        const currentView = this.getCurrentWechatView();
        const messagesDiv = currentView?.querySelector('#chat-messages');
        if (messagesDiv) {
            const updatedMessages = this.app.wechatData.getMessages(this.app.currentChat.id);
            messagesDiv.innerHTML = this.renderMessagesWithDateDividers(updatedMessages, userInfo);
            // 🔥 重新绑定长按事件
            this.bindMessageLongPressEvents();
            this.bindManualTimeMarkerEvents();
        }
    },

    // 💬 引用消息
    quoteMessage(messageIndex, messageId = '') {
        const messages = this.app.wechatData.getMessages(this.app.currentChat.id);
        const safeMessageId = String(messageId || '').trim();
        const message = safeMessageId
            ? messages.find(msg => String(msg?.id || '').trim() === safeMessageId)
            : messages[messageIndex];
        if (!message || message.type === 'system') return;

        // 获取发送者名字
        const userInfo = this.app.wechatData.getUserInfo();
        const isMe = message.from === 'me' || message.from === userInfo.name;
        const sender = isMe ? (userInfo.name || '我') : (message.from || this.app.currentChat.name);

        // 获取消息内容（截取前50个字符）
        let content = message.content || '';
        if (content.length > 50) {
            content = content.substring(0, 50) + '...';
        }

        // 设置当前引用
        this.activeQuote = {
            sender,
            content
        };
        this.app.render();

        // 聚焦输入框
        setTimeout(() => {
            const input = document.querySelector('.chat-input');
            if (input) input.focus();
        }, 100);
    },

    // ✏️ 编辑消息（直接在气泡上编辑）
    editMessage(messageIndex, messageId = '') {
        const messages = this.app.wechatData.getMessages(this.app.currentChat.id);
        const safeMessageId = String(messageId || '').trim();
        const resolvedIndex = safeMessageId
            ? messages.findIndex(msg => String(msg?.id || '').trim() === safeMessageId)
            : messageIndex;
        const safeIndex = resolvedIndex !== -1 ? resolvedIndex : messageIndex;
        const message = messages[safeIndex];
        if (!message) return;

        // 🔥 找到对应的消息气泡
        const currentView = this.getCurrentWechatView();
        const messagesDiv = currentView?.querySelector('#chat-messages');
        if (!messagesDiv) return;
        const targetMessageId = String(message.id || '').trim();
        const messageElements = Array.from(messagesDiv.querySelectorAll('.chat-message'));
        const messageEl = targetMessageId
            ? messageElements.find(el => String(el?.dataset?.messageId || '').trim() === targetMessageId)
            || messageElements.find(el => Number.parseInt(el?.dataset?.messageIndex || '', 10) === safeIndex)
            : messageElements.find(el => Number.parseInt(el?.dataset?.messageIndex || '', 10) === safeIndex)
            || messageElements[safeIndex];
        if (!messageEl) return;

        const textEl = messageEl.querySelector('.message-text, .message-location');
        if (!textEl) return;
        this._setMessageInlineEditMode(true, this.app.currentChat?.id);

        // 保存原始内容
        const isCallRecord = message.type === 'call_record';
        const isLocationMessage = message.type === 'location';
        let originalContent;
        if (isCallRecord) {
            // 将 transcript 数组格式化为可编辑文本
            const userInfo = this.app.wechatData.getUserInfo();
            const userName = userInfo?.name || '我';
            originalContent = (message.transcript || []).map(t => {
                const speaker = t.from === 'me' ? userName : t.from;
                return `${speaker}: ${t.text}`;
            }).join('\n') || '';
        } else {
            originalContent = message.content;
        }
        const isRight = messageEl.classList.contains('message-right');

        // 🔥 将气泡替换为编辑框
        textEl.innerHTML = `
            <textarea class="inline-edit-input" style="
                width: 100%;
                min-height: 40px;
                max-height: 150px;
                padding: 8px;
                border: none;
                border-radius: 6px;
                font-size: 15px;
                line-height: 1.5;
                resize: none;
                background: ${isLocationMessage ? '#fff' : (isRight ? '#95ec69' : '#fff')};
                color: #000;
                outline: none;
                font-family: -apple-system, BlinkMacSystemFont, sans-serif;
                box-sizing: border-box;
            ">${originalContent}</textarea>
            <div class="inline-edit-actions" style="
                display: flex;
                justify-content: flex-end;
                gap: 8px;
                margin-top: 6px;
            ">
                <button class="inline-edit-cancel" style="
                    padding: 4px 10px;
                    background: #f0f0f0;
                    color: #666;
                    border: none;
                    border-radius: 4px;
                    font-size: 12px;
                    cursor: pointer;
                ">取消</button>
                <button class="inline-edit-save" style="
                    padding: 4px 10px;
                    background: #07c160;
                    color: #fff;
                    border: none;
                    border-radius: 4px;
                    font-size: 12px;
                    cursor: pointer;
                ">保存</button>
            </div>
        `;

       // 自动聚焦并选中文本
        const textarea = textEl.querySelector('.inline-edit-input');
        if (textarea) {
            textarea.focus();
            textarea.select();
            
            // 🛡️ 核心护盾：阻止键盘和输入事件冒泡给酒馆，防止 AutoComplete 插件报错崩溃
            textarea.addEventListener('input', (ev) => ev.stopPropagation());
            textarea.addEventListener('keydown', (ev) => ev.stopPropagation());
            textarea.addEventListener('keyup', (ev) => ev.stopPropagation());
            textarea.addEventListener('focus', (ev) => ev.stopPropagation());
            textarea.addEventListener('blur', (ev) => ev.stopPropagation());
        }

        // 自动调整高度
        const adjustHeight = () => {
            textarea.style.height = 'auto';
            textarea.style.height = Math.min(textarea.scrollHeight, 150) + 'px';
        };
        textarea?.addEventListener('input', adjustHeight);
        adjustHeight();

        const finishInlineEditAndRefresh = () => {
            const view = this.getCurrentWechatView();
            const scopedMessagesDiv = view?.querySelector('#chat-messages');
            if (scopedMessagesDiv) {
                const latestMessages = this.app.wechatData.getMessages(this.app.currentChat.id);
                const userInfo = this.app.wechatData.getUserInfo();
                scopedMessagesDiv.innerHTML = this.renderMessagesWithDateDividers(latestMessages, userInfo);
                this.bindMessageLongPressEvents();
            }
            setTimeout(() => this._setMessageInlineEditMode(false, this.app.currentChat?.id), 0);
        };

        // 取消按钮
        textEl.querySelector('.inline-edit-cancel')?.addEventListener('click', (e) => {
            e.stopPropagation();
            finishInlineEditAndRefresh();
        });

        // 保存按钮
        textEl.querySelector('.inline-edit-save')?.addEventListener('click', (e) => {
            e.stopPropagation();
            const newContent = textarea.value.trim();
            if (newContent) {
                if (isCallRecord) {
                    this._saveCallRecordTranscript(safeIndex, newContent);
                } else {
                    this.app.wechatData.editMessage(this.app.currentChat.id, safeIndex, newContent);
                }
                finishInlineEditAndRefresh();
                this.app.phoneShell.showNotification('已修改', '消息已更新', '✅');
            }
        });

        // 按 Enter 保存，Escape 取消
        textarea?.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                const newContent = textarea.value.trim();
                if (newContent) {
                    if (isCallRecord) {
                        this._saveCallRecordTranscript(safeIndex, newContent);
                    } else {
                        this.app.wechatData.editMessage(this.app.currentChat.id, safeIndex, newContent);
                    }
                    finishInlineEditAndRefresh();
                    this.app.phoneShell.showNotification('已修改', '消息已更新', '✅');
                }
            } else if (e.key === 'Escape') {
                finishInlineEditAndRefresh();
            }
        });
    },

    // 🔥 保存 call_record 的 transcript 编辑结果
    _saveCallRecordTranscript(messageIndex, textContent) {
        const messages = this.app.wechatData.getMessages(this.app.currentChat.id);
        const message = messages[messageIndex];
        if (!message) return;

        const userInfo = this.app.wechatData.getUserInfo();
        const userName = userInfo?.name || '我';

        // 将文本按行解析回 {from, text} 数组
        const transcript = textContent.split('\n').filter(l => l.trim()).map(line => {
            const colonIdx = line.indexOf(':');
            const colonIdx2 = line.indexOf('：');
            const idx = colonIdx === -1 ? colonIdx2 : (colonIdx2 === -1 ? colonIdx : Math.min(colonIdx, colonIdx2));
            if (idx > 0) {
                const speaker = line.substring(0, idx).trim();
                const text = line.substring(idx + 1).trim();
                return { from: speaker === userName ? 'me' : speaker, text };
            }
            return { from: 'me', text: line.trim() };
        });

        message.transcript = transcript;
        this.app.wechatData._messagesDirty[this.app.currentChat.id] = true;
        this.app.wechatData.saveData();
    },

    // 🔄 重新生成最后的AI消息
    async regenerateLastAIMessage() {
        if (!this.isOnlineMode()) {
            this.app.phoneShell?.showNotification('提示', '请先开启在线模式', '⚠️');
            return;
        }

        const messages = this.app.wechatData.getMessages(this.app.currentChat.id);
        if (messages.length === 0) {
            this.app.phoneShell?.showNotification('提示', '没有记录可重新生成', '⚠️');
            return;
        }

        const currentChatId = this.app.currentChat.id;
        const userInfo = this.app.wechatData.getUserInfo();
        const isMyMessage = (msg) => !!msg && (msg.from === 'me' || msg.from === userInfo.name);
        const deletableIndexes = [];
        const tailMessage = messages[messages.length - 1];
        const tailBatchId = String(tailMessage?.replyBatchId || '').trim();

        // 优先按上一轮 AI 批次精确回滚，适配“一次连发多条”
        if (tailBatchId && !isMyMessage(tailMessage)) {
            for (let i = messages.length - 1; i >= 0; i--) {
                const msg = messages[i];
                if (String(msg?.replyBatchId || '').trim() !== tailBatchId) break;
                deletableIndexes.push(i);
            }
        }

        // 兼容旧消息：没有批次标记时，回退到“删掉最后一条用户消息之后的连续回复”
        if (deletableIndexes.length === 0) {
            let lastUserMessageIndex = -1;

            for (let i = messages.length - 1; i >= 0; i--) {
                if (isMyMessage(messages[i])) {
                    lastUserMessageIndex = i;
                    break;
                }
            }

            if (lastUserMessageIndex !== -1) {
                for (let i = messages.length - 1; i > lastUserMessageIndex; i--) {
                    if (isMyMessage(messages[i])) break;
                    deletableIndexes.push(i);
                }
            } else {
                deletableIndexes.push(messages.length - 1);
            }
        }

        if (deletableIndexes.length === 0) {
            this.app.phoneShell?.showNotification('提示', '上一轮没有可撤销的 AI 回复', '⚠️');
            return;
        }

        deletableIndexes.sort((a, b) => b - a).forEach((index) => {
            this.app.wechatData.deleteMessage(currentChatId, index);
        });

        const updatedMessages = this.app.wechatData.getMessages(currentChatId);
        const currentView = document.querySelector('.phone-view-current .wechat-app');
        if (currentView && this.app.currentChat?.id === currentChatId) {
            const messagesDiv = this._getVisibleChatMessagesContainer(currentChatId);
            if (messagesDiv) {
                this.smartUpdateMessages(updatedMessages, userInfo, { chatId: currentChatId });
            } else {
                this.app.render();
            }
        } else {
            this.app.render();
        }

        // 🔥🔥🔥 通知手机外壳立即刷新左上角状态栏时间
        if (this.app.phoneShell && typeof this.app.phoneShell.updateStatusBarTime === 'function') {
            this.app.phoneShell.updateStatusBarTime();
        }

        // 🔥 重新发送请求
        this._enqueuePendingChat(currentChatId, {
            shouldStartTimer: false,
            shouldShowStatus: true
        });
        await this.triggerAI(currentChatId);
    },

    // 📋 显示删除聊天确认界面
    showDeleteConfirm() {
        const html = `
            <div class="wechat-app">
                <div class="wechat-header">
                    <div class="wechat-header-left">
                        <button aria-label="返回" class="wechat-back-btn" id="back-from-delete">
                            <i class="fa-solid fa-chevron-left"></i>
                        </button>
                    </div>
                    <div class="wechat-header-title">删除聊天</div>
                    <div class="wechat-header-right"></div>
                </div>
                
                <div class="wechat-content" style="background: #ededed; padding: 20px;">
                    <div style="background: #fff; border-radius: 12px; padding: 30px; text-align: center;">
                        <i class="fa-solid fa-trash" style="font-size: 48px; color: #ff3b30; margin-bottom: 20px;"></i>
                        <div style="font-size: 18px; font-weight: 600; color: #000; margin-bottom: 10px;">确定要删除这个聊天吗？</div>
                        <div style="font-size: 14px; color: #999; margin-bottom: 30px;">删除后将清空聊天记录与相关零钱流水</div>
                        
                        <button id="confirm-delete" style="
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
                        ">确定删除</button>
                        
                        <button id="cancel-delete" style="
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

        this.app.phoneShell.setContent(html);

        document.getElementById('back-from-delete')?.addEventListener('click', () => {
            this.showChatMenu();
        });

        document.getElementById('cancel-delete')?.addEventListener('click', () => {
            this.showChatMenu();
        });

        document.getElementById('confirm-delete')?.addEventListener('click', () => {
            this.app.wechatData.deleteChat(this.app.currentChat.id);
            this.app.phoneShell.showNotification('已删除', '聊天已删除', '✅');
            this.app.currentChat = null;
            this.app.currentView = 'chats';
            setTimeout(() => this.app.render(), 1000);
        });
    },

    showBlockContactDialog(isUnblock = false) {
        const chat = this.app.currentChat;
        if (!chat || chat.type === 'group') return;

        const modalId = 'wechat-block-contact-modal';
        document.getElementById(modalId)?.remove();

        const title = isUnblock ? '移除黑名单' : '拉黑好友';
        const message = isUnblock
            ? `将「${chat.name}」移出黑名单？`
            : `确定要拉黑「${chat.name}」吗？`;
        const desc = isUnblock
            ? '移除后可以重新发送和接收消息'
            : '拉黑后将无法收到对方消息';
        const actionText = isUnblock ? '移除' : '拉黑';
        const actionColor = isUnblock ? '#07c160' : '#ff3b30';

        const html = `
            <div id="${modalId}" style="
                position: fixed;
                inset: 0;
                background: rgba(0,0,0,0.28);
                z-index: 100000;
                display: flex;
                align-items: center;
                justify-content: center;
                padding: 18px;
                box-sizing: border-box;
            ">
                <div style="
                    width: min(270px, 100%);
                    background: #fff;
                    border-radius: 14px;
                    overflow: hidden;
                    box-shadow: 0 12px 36px rgba(0,0,0,0.18);
                    text-align: center;
                ">
                    <div style="padding: 22px 18px 16px;">
                        <div style="font-size: 17px; font-weight: 700; color: #111; margin-bottom: 8px;">${title}</div>
                        <div style="font-size: 14px; color: #333; line-height: 1.45; margin-bottom: 6px;">${message}</div>
                        <div style="font-size: 12px; color: #999; line-height: 1.45;">${desc}</div>
                    </div>
                    <button id="wechat-block-dialog-confirm" style="
                        width: 100%;
                        height: 46px;
                        border: none;
                        border-top: 1px solid #eee;
                        background: #fff;
                        color: ${actionColor};
                        font-size: 16px;
                        font-weight: 600;
                        cursor: pointer;
                    ">${actionText}</button>
                    <button id="wechat-block-dialog-cancel" style="
                        width: 100%;
                        height: 46px;
                        border: none;
                        border-top: 1px solid #eee;
                        background: #fff;
                        color: #333;
                        font-size: 16px;
                        cursor: pointer;
                    ">取消</button>
                </div>
            </div>
        `;

        const host = document.querySelector('.phone-view-current') || document.body;
        host.insertAdjacentHTML('beforeend', html);

        const close = () => document.getElementById(modalId)?.remove();
        document.getElementById('wechat-block-dialog-cancel')?.addEventListener('click', close);
        document.getElementById(modalId)?.addEventListener('click', (e) => {
            if (e.target?.id === modalId) close();
        });
        document.getElementById('wechat-block-dialog-confirm')?.addEventListener('click', () => {
            const ok = isUnblock
                ? this.app.wechatData.unblockContact?.(chat.contactId)
                : (this.app.wechatData.blockContact(chat.contactId), true);
            close();
            this.app.phoneShell.showNotification(
                ok ? (isUnblock ? '已移除' : '已拉黑') : '操作失败',
                ok ? (isUnblock ? `${chat.name}已移出黑名单` : `${chat.name}已被拉黑`) : '找不到该联系人',
                ok ? '✅' : '❌'
            );
            this.showChatMenu();
        });
    },

    // 📹 视频通话界面（带AI接听/拒绝逻辑）- 白色玻璃风格
    async startVideoCall() {
        // 🔥 关闭更多面板
        this.showMore = false;

        // 🔥 检查在线模式
        if (!this.isOnlineMode()) {
            this.app.phoneShell?.showNotification('离线模式', '请先在设置中开启在线模式才能发起通话', '⚠️');
            return;
        }

        const contact = this.app.currentChat;
        const isGroupCall = contact?.type === 'group';
        const groupParticipantsStrip = isGroupCall ? this._renderGroupCallParticipantsStrip(contact) : '';
        const callBgStyle = this._getWechatCallBackgroundStyle(contact);

        // ========================================
        // 阶段1：呼叫界面 - 白色玻璃风格
        // ========================================
        const callingHtml = `
        <div class="call-fullscreen">
        <div class="wechat-app" style="${callBgStyle} height: 100%; display: flex; flex-direction: column; overflow: hidden;">
            <div class="wechat-header" style="background: rgba(255,255,255,0.3); backdrop-filter: blur(20px); border-bottom: 1px solid rgba(255,255,255,0.3);">
                <div class="wechat-header-left">
                    <!-- 隐藏的返回按钮，用于接管并拦截右滑手势，防止路由迷失直接退回桌面 -->
                    <button aria-label="返回" class="wechat-back-btn" id="overlay-hidden-back" style="display:none;"></button>
                </div>
                <div class="wechat-header-title" style="color: #333;">${isGroupCall ? '群视频通话' : '视频通话'}</div>
                <div class="wechat-header-right"></div>
            </div>

            <div class="wechat-content" style="flex: 1; background: transparent; display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 40px 20px;">
                <div id="call-avatar" class="call-avatar-fix" style="
                    width: 110px;
                    height: 110px;
                    border-radius: 55px;
                    background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    font-size: 55px;
                    margin-bottom: 25px;
                    box-shadow: 0 8px 32px rgba(102, 126, 234, 0.4);
                    animation: video-calling-pulse 1.5s ease-in-out infinite;
                    overflow: hidden;
                ">${this.app.renderAvatar(contact.avatar, '👤', contact.name)}</div>

                <div style="font-size: 24px; font-weight: 600; color: #333; margin-bottom: 8px;">
                    ${contact.name}
                </div>
                ${groupParticipantsStrip}

                <div id="call-status" style="font-size: 15px; color: rgba(0,0,0,0.5); margin-bottom: 50px;">
                    ${isGroupCall ? '正在呼叫群成员...' : '正在呼叫...'}
                </div>

                <button aria-label="挂断" id="cancel-call-btn" style="
                    width: 65px;
                    height: 65px;
                    border-radius: 50%;
                    background: #ff3b30;
                    border: none;
                    color: #fff;
                    font-size: 26px;
                    cursor: pointer;
                    box-shadow: 0 6px 20px rgba(255, 59, 48, 0.4);
                ">
                    <i class="fa-solid fa-phone-slash"></i>
                </button>
                <div style="font-size: 12px; color: rgba(0,0,0,0.4); margin-top: 10px;">取消</div>
            </div>
        </div>
        </div>

        <style>
            @keyframes video-calling-pulse {
                0%, 100% {
                    transform: scale(1);
                    box-shadow: 0 8px 32px rgba(102, 126, 234, 0.4);
                }
                50% {
                    transform: scale(1.05);
                    box-shadow: 0 12px 40px rgba(102, 126, 234, 0.6);
                }
            }
            .call-avatar-fix img {
                width: 100% !important;
                height: 100% !important;
                margin: 0 !important;
                border-radius: 50% !important;
            }
            .call-avatar-fix div {
                border-radius: 50% !important;
            }
        </style>
    `;

        this.app.phoneShell.setContent(callingHtml, 'wechat-call-overlay');
        // 拦截右滑返回手势，将其等同于点击挂断/取消/拒绝按钮
        document.getElementById('overlay-hidden-back')?.addEventListener('click', () => {
            const cancelBtn = document.getElementById('cancel-call-btn') || 
                              document.getElementById('video-hangup-btn') || 
                              document.getElementById('voice-hangup-btn') || 
                              document.getElementById('incoming-call-reject-btn');
            if (cancelBtn) cancelBtn.click();
            else this.app.render();
        });

        let isCancelled = false;
        const callAbortController = new AbortController();
        document.getElementById('cancel-call-btn')?.addEventListener('click', () => {
            isCancelled = true;
            callAbortController.abort();
            // 🔥 核心杀招：调用酒馆真实全局停止函数
            if (typeof window.stopGeneration === 'function') {
                window.stopGeneration();
            }
            // 🔥 暴力兜底：强制点击界面的停止按钮
            const stStopBtn = document.getElementById('mes_stop');
            if (stStopBtn) {
                stStopBtn.click();
            }
            this.addCallRecord('video', 'cancelled', '0分0秒');
            this.app.phoneShell.showNotification('已取消', isGroupCall ? '群视频通话已取消' : '视频通话已取消', '📹');
            setTimeout(() => this.app.render(), 500);
        });

        // ========================================
        // 阶段2：AI决策（接听/拒绝）
        // ========================================

        try {
            await new Promise(resolve => setTimeout(resolve, 2000)); // 呼叫2秒

            if (isCancelled) return;

            // 🔥 调用AI决策
            const decision = await this.askAIForCallDecision('video', contact.name);

            // 🔥 等AI思考完返回时，再次检查用户是否已经点击了取消，或者是否已经退出了聊天界面
            if (isCancelled || !this.app.currentChat) return;

            if (decision.action === 'reject') {
                // 拒绝
                const statusDiv = document.getElementById('call-status');
                if (statusDiv) {
                    statusDiv.textContent = isGroupCall ? '群成员未接听' : '对方已拒绝';
                    statusDiv.style.color = 'var(--rp34-js-red, #ff3b30)';
                }

                this.addCallRecord('video', 'rejected', '0分0秒');

                setTimeout(() => {
                    this.app.phoneShell.showNotification('通话结束', isGroupCall ? '群成员未接听视频通话' : '对方拒绝了视频通话', '❌');
                    setTimeout(() => this.app.render(), 1000);
                }, 2000);

                return;
            }

            // ========================================
            // 阶段3：接听成功，显示通话界面
            // ========================================

            this.showVideoCallInterface(contact, decision.firstMessage);

        } catch (error) {
            // 🔥 区分中断和其他错误，静默处理中断
            if (isCancelled || error.name === 'AbortError') {
                console.log('✅ 视频通话已取消，静默处理');
            } else {
                console.error('❌ 视频通话失败:', error);
                this.app.phoneShell.showNotification('通话失败', 'API请求失败，请检查网络和在线模式设置', '❌');
                setTimeout(() => this.app.render(), 1000);
            }
        }
    },


    // 🔥 新增：向AI询问是否接听
    async askAIForCallDecision(callType, contactName) {
        try {
            const context = window.SillyTavern?.getContext?.();
            if (!context) {
                throw new Error('无法获取SillyTavern上下文，通话连接失败');
            }

            const callTypeName = callType === 'video' ? '视频通话' : '语音通话';
            const targetChat = this.app.currentChat;
            const isGroupCall = targetChat?.type === 'group';
            const groupParticipants = this._getGroupChatParticipants(targetChat);

            const prompt = isGroupCall
                ? `【剧情事件】${context.name1 || '用户'}向微信群"${contactName}"发起了${callTypeName}请求。

当前可接听成员白名单：
${groupParticipants.join('、') || '暂无成员'}

你需要根据当前剧情和群成员状态，决定是否有人接听。

如果接听，请用<wechat>标签回复。允许1-4人发言，且每一句必须使用“发送者: 内容”格式：
<wechat>
接听
张三: 第一位成员的开场白
李四: 第二位成员的开场白
</wechat>

如果拒绝或无人接听，请回复：
<wechat>
拒绝
</wechat>`.trim()
                : `【剧情事件】${context.name1 || '用户'}向你发起了${callTypeName}请求。

你现在扮演${contactName}，请根据当前剧情和角色性格决定是否接听。

如果接听，请用<wechat>标签回复你的第一句话：
<wechat>
接听
你的第一句话（可以多行）
</wechat>

如果拒绝，请回复：
<wechat>
拒绝
</wechat>`.trim();

            // 🔥 传递 callType 作为 callMode，避免加载微信聊天提示词
            const aiResponse = await this.sendToAIHidden(prompt, context, callType);

            // 🔥 解析 <wechat> 标签格式
            const content = this._extractWechatTagPayloadOrSelf(aiResponse);
            if (content) {
                const lines = content.split('\n').map(l => l.trim()).filter(l => l);

                if (lines.length > 0) {
                    const firstLine = lines[0];

                    // 判断是拒绝还是接听
                    if (firstLine.includes('拒绝') || firstLine.includes('reject')) {
                        return { action: 'reject', reason: lines.slice(1).join(' ') || '对方忙碌' };
                    }

                    // 接听：提取第一句话（跳过"接听"标记行）
                    let messageLines = lines;
                    if (firstLine.includes('接听') || firstLine.includes('answer')) {
                        messageLines = lines.slice(1);
                    }
                    const firstMessage = messageLines.join('\n').trim();
                    if (!firstMessage) {
                        throw new Error('AI接听了通话但未提供开场白');
                    }
                    return { action: 'answer', firstMessage };
                }
            }

            // 🔥 兼容容错：AI 没有用标签
            if (aiResponse.includes('拒绝') || aiResponse.includes('reject') || aiResponse.includes('不方便')) {
                return { action: 'reject', reason: '对方忙碌' };
            }

            // 兼容旧版 JSON 格式
            try {
                const jsonMatch = aiResponse.match(/\{[\s\S]*?"action"[\s\S]*?\}/);
                if (jsonMatch) {
                    const decision = JSON.parse(jsonMatch[0].trim());
                    if (decision.action === 'answer' || decision.action === 'reject') {
                        return decision;
                    }
                }
            } catch (e) { /* 忽略 JSON 解析失败 */ }

            // 最终容错：提取任何可用文本作为开场白
            let firstMessage = this.extractContactMessageFromResponse(aiResponse, contactName, {
                isGroupCall,
                groupName: contactName,
                participants: groupParticipants
            });
            if (!firstMessage) {
                throw new Error('无法从AI回复中解析出有效的通话决策');
            }

            return { action: 'answer', firstMessage: firstMessage };

        } catch (error) {
            console.error('❌ AI决策失败:', error);
            throw error;
        }
    },

    // 🔥 从AI回复中提取指定联系人的消息（处理 <wechat> 格式等）
    extractContactMessageFromResponse(response, contactName, options = {}) {
        const isGroupCall = options?.isGroupCall === true;
        const participants = Array.isArray(options?.participants) ? options.participants : [];
        const groupName = String(options?.groupName || contactName || '').trim();

        if (isGroupCall) {
            const groupEntries = this._parseCallReplyEntries(response, {
                contactName,
                participants,
                groupName,
                isGroupCall
            });
            return groupEntries.map(item => `${item.sender}: ${item.text}`).join('\n');
        }

        let messages = [];
        const normalizedResponse = String(response || '').replace(
            /^\s*(?:-{3,}|—{2,}|－{2,}|─{2,}|━{2,}|_{3,})\s*(.+?)\s*(?:-{3,}|—{2,}|－{2,}|─{2,}|━{2,}|_{3,})\s*$/gm,
            '---$1---'
        );

        // 方式1: 处理 <wechat> 格式
        const wechatContent = this._extractWechatTagPayload(normalizedResponse) || this._stripWechatCommentWrapper(normalizedResponse);
        if (wechatContent) {

            // 1a: 尝试找到当前联系人的 ---name--- 区块
            const contactAliases = [
                contactName,
                ...this._collectSingleChatAliasesForFilter(this.app.currentChat, this._safeGetContext())
            ].map(name => String(name || '').trim()).filter(Boolean);
            const escapedAliases = [...new Set(contactAliases)]
                .map(name => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
            const contactBlockRegex = escapedAliases.length > 0
                ? new RegExp(`---(?:${escapedAliases.join('|')})---([\\s\\S]*?)(?=---[^-]+---|$)`, 'i')
                : null;
            const contactBlock = contactBlockRegex ? wechatContent.match(contactBlockRegex) : null;

            if (contactBlock) {
                const msgLines = contactBlock[1].match(/\[[0-9A-Za-z:：]+\]\s*(.+)/g);
                if (msgLines) {
                    messages = msgLines.map(line => line.replace(/\[[0-9A-Za-z:：]+\]\s*/, '').trim());
                }
                // 如果没有时间戳格式，按行提取（线上模式 发送者: 内容）
                if (messages.length === 0) {
                    messages = contactBlock[1].split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('type:') && !l.startsWith('date:'));
                }
            }

            // 1b: 🔥 无 ---name--- 标头（语音/视频通话格式）：直接按行提取全部内容
            if (messages.length === 0 && !wechatContent.includes('---')) {
                const lines = wechatContent.split('\n').map(l => l.trim()).filter(l => l);
                // 移除可能的 type:/date: 行和时间戳前缀
                messages = lines
                    .filter(l => !l.startsWith('type:') && !l.startsWith('date:'))
                    .map(l => l.replace(/^\[[0-9A-Za-z:：]+\]\s*/, '').trim())
                    .filter(l => l);
            }
        }

        // 方式2: 处理纯文本消息（移除格式标记）
        if (messages.length === 0) {
            let cleanText = normalizedResponse
                .replace(/<wechat>[\s\S]*?<\/wechat>/gi, '') // 移除wechat标签
                .replace(/```[\s\S]*?```/g, '') // 移除代码块
                .replace(/\{[\s\S]*?\}/g, '') // 移除JSON
                .replace(/---[^-]+---/g, '') // 移除分隔符
                .replace(/date:\d{1,6}年\d{1,2}月\d{1,2}日/gi, '') // 移除日期
                .replace(/\[[0-9A-Za-z:：]+\]/g, '') // 移除时间戳
                .trim();
            cleanText = this._stripWechatCommentWrapper(cleanText);

            if (cleanText) {
                messages = cleanText.split('\n').map(l => l.trim()).filter(l => l && l.length > 0);
            }
        }

        // 返回合并的消息（用换行分隔，方便后续拆分显示）
        return messages.join('\n');
    },

    _getCurrentStoryTimeText() {
        const timeManager = window.VirtualPhone?.timeManager;
        return timeManager
            ? timeManager.getCurrentStoryTime().time
            : new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
    },

    _resolveCallEndStoryTime(callStartTime = null, elapsedSeconds = 0, { forceAdvanceMinute = false } = {}) {
        const timeManager = window.VirtualPhone?.timeManager;
        const safeElapsed = Math.max(0, Number(elapsedSeconds) || 0);
        const useRealTime = this._shouldUseRealTimeForOnlineChat();

        const fallbackNow = () => {
            const now = new Date();
            const weekdays = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
            return {
                time: now.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }),
                date: `${now.getFullYear()}年${String(now.getMonth() + 1).padStart(2, '0')}月${String(now.getDate()).padStart(2, '0')}日`,
                weekday: weekdays[now.getDay()],
                timestamp: now.getTime()
            };
        };

        if (useRealTime) {
            const baseTimestamp = Number(callStartTime?.timestamp || storyNowWallFallback(window).ms);
            const endTimestamp = (Number.isFinite(baseTimestamp) && baseTimestamp > 0 ? baseTimestamp : storyNowWallFallback(window).ms) + safeElapsed * 1000;
            return this._buildWechatRealTimeFields(endTimestamp);
        }

        const baseTime = (callStartTime && callStartTime.time && callStartTime.date)
            ? callStartTime
            : (timeManager?.getCurrentStoryTime?.() || fallbackNow());

        const minutesElapsedRaw = Math.ceil(safeElapsed / 60);
        const minutesElapsed = Math.max(forceAdvanceMinute ? 1 : 0, minutesElapsedRaw);

        let endTime = baseTime;
        if (minutesElapsed > 0 && timeManager?.addMinutesToStoryTime) {
            endTime = timeManager.addMinutesToStoryTime(baseTime, minutesElapsed);
        }

        if (timeManager?.setTime && endTime?.time && endTime?.date) {
            timeManager.setTime(endTime.time, endTime.date, endTime.weekday || null);
            const latestTime = timeManager.getCurrentStoryTime?.() || endTime;
            window.VirtualPhone?.checkCalendarScheduleReminders?.(latestTime);
            return latestTime;
        }

        return endTime;
    },

    // 🔥 添加通话记录到聊天（使用剧情时间）
    /**
     * [v4.88.0 · 第七批缝入] 给通话记录挑出「快照引用」，并按轮次只留最近几张。
     *
     *   引用从消息**自身**取（`content` / `transcript[].text` 里的图片地址或 data URI）——
     *   本仓没有独立帧存储层，帧就是塞在 transcript 里的。取不到就不标：
     *   内核的 `isCallSnapshotOf` 因 ref 为空而跳过（认不出的不算快照）。
     * @param {string} chatId
     * @returns {{cleared:number, line:string}}
     */
    _pruneCallSnapshots(chatId) {
        const data = this.app?.wechatData;
        if (!data || typeof data.getMessages !== 'function' || typeof data.updateMessageById !== 'function') {
            return { cleared: 0, line: '' };
        }
        const sid = String(chatId || '');
        if (!sid) return { cleared: 0, line: '' };
        const messages = data.getMessages(sid) || [];
        const withRefs = messages.map((m) => {
            if (!m || m.type !== 'call_record') return m;
            const meta = (m.metadata && typeof m.metadata === 'object') ? { ...m.metadata } : {};
            if (meta.source !== 'call' || !meta.callSessionId) {
                meta.source = 'call';
                meta.callSessionId = sid;
            }
            if (!meta.cameraSnapshotRef) {
                const pool = [String(m.content || '')]
                    .concat(Array.isArray(m.transcript) ? m.transcript.map((t) => String((t && t.text) || '')) : []);
                const hit = pool.join(' ').match(/(?:data:image\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/=]{40,}|https?:\/\/[^\s"')]+\.(?:png|jpe?g|webp))/i);
                if (hit) meta.cameraSnapshotRef = hit[0];
            }
            return { ...m, metadata: meta };
        });
        const applied = applySnapshotRetention(withRefs, sid, DEFAULT_RETAINED_ROUNDS);
        if (!applied.cleared) return { cleared: 0, line: retentionLine(0) };
        for (const m of applied.messages) {
            if (!m || !m._expiredRef) continue;
            data.updateMessageById(sid, m.id, { metadata: m.metadata, content: m.content });
        }
        return { cleared: applied.cleared, line: retentionLine(applied.cleared) };
    },
    addCallRecord(callType, status, duration, options = {}) {
        const elapsedSeconds = Math.max(0, Number(options?.elapsedSeconds) || 0);
        const callStartTime = options?.callStartTime || null;
        const shouldAdvance = String(status || '').trim() === 'answered';
        const storyTime = shouldAdvance
            ? this._resolveCallEndStoryTime(callStartTime, elapsedSeconds, { forceAdvanceMinute: true })
            : (this._shouldUseRealTimeForOnlineChat() ? this._buildWechatRealTimeFields() : (window.VirtualPhone?.timeManager?.getCurrentStoryTime?.() || null));
        const currentTime = storyTime?.time || this._getCurrentStoryTimeText();

        this.app.wechatData.addMessage(this.app.currentChat.id, {
            from: 'me',
            type: 'call_record',
            callType: callType,
            status: status,
            duration: duration,
            transcript: Array.isArray(options?.transcript) && options.transcript.length > 0 ? options.transcript : undefined,
            callStartTime: String(callStartTime?.time || '').trim() || undefined,
            callStartDate: String(callStartTime?.date || '').trim() || undefined,
            callStartWeekday: String(callStartTime?.weekday || '').trim() || undefined,
            time: currentTime,  // ✅ 使用剧情时间
            date: storyTime?.date,
            weekday: storyTime?.weekday
        });
        /* 只在通话记录落库之后轮换：先保新再清旧，顺序反了会把刚写的那张清掉。 */
        try { this._callRetention = this._pruneCallSnapshots(this.app.currentChat?.id); } catch (_e) { /* 忽略 */ }

    },

    async showIncomingVoiceCall(contact, queuedAiLines = []) {
        const safeContact = contact || this.app.currentChat || { name: '对方', avatar: '👤' };
        const contactName = safeContact.name || '对方';
        const isGroupCall = safeContact?.type === 'group';
        const groupParticipantsStrip = isGroupCall ? this._renderGroupCallParticipantsStrip(safeContact) : '';
        const callBgStyle = this._getWechatCallBackgroundStyle(safeContact);
        const incomingHtml = `
        <div class="call-fullscreen">
        <div class="wechat-app" style="${callBgStyle} height: 100%; display: flex; flex-direction: column; overflow: hidden;">
            <div class="wechat-header" style="background: rgba(255,255,255,0.3); backdrop-filter: blur(20px); border-bottom: 1px solid rgba(255,255,255,0.3);">
                <div class="wechat-header-left">
                    <!-- 隐藏的返回按钮，用于接管并拦截右滑手势，防止路由迷失直接退回桌面 -->
                    <button aria-label="返回" class="wechat-back-btn" id="overlay-hidden-back" style="display:none;"></button>
                </div>
                <div class="wechat-header-title" style="color: #333;">${isGroupCall ? '群语音来电' : '语音来电'}</div>
                <div class="wechat-header-right"></div>
            </div>

            <div class="wechat-content" style="flex: 1; background: transparent; display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 30px 20px;">
                <div class="call-avatar-fix" style="
                    width: 78px;
                    height: 78px;
                    border-radius: 50%;
                    background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    font-size: 34px;
                    margin-bottom: 20px;
                    box-shadow: 0 8px 24px rgba(102, 126, 234, 0.4);
                    animation: incoming-pulse 1.35s ease-in-out infinite;
                    overflow: hidden;
                ">${this.app.renderAvatar(safeContact.avatar, '👤', contactName)}</div>

                <div style="font-size: 18px; font-weight: 600; color: #333; margin-bottom: 6px;">
                    ${contactName}
                </div>
                ${groupParticipantsStrip}
                <div style="font-size: 13px; color: rgba(0,0,0,0.52); margin-bottom: 44px;">
                    ${isGroupCall ? '邀请你加入群语音通话...' : '邀请你语音通话...'}
                </div>

                <div style="display: flex; align-items: center; gap: 36px;">
                    <button aria-label="挂断" id="incoming-call-reject-btn" style="
                        width: 56px;
                        height: 56px;
                        border-radius: 50%;
                        background: #ff3b30;
                        border: none;
                        color: #fff;
                        font-size: 17px;
                        cursor: pointer;
                        box-shadow: 0 4px 16px rgba(255, 59, 48, 0.35);
                    "><i class="fa-solid fa-phone-slash"></i></button>
                    <button aria-label="拨打" id="incoming-call-answer-btn" style="
                        width: 56px;
                        height: 56px;
                        border-radius: 50%;
                        background: #34c759;
                        border: none;
                        color: #fff;
                        font-size: 17px;
                        cursor: pointer;
                        box-shadow: 0 4px 16px rgba(52, 199, 89, 0.35);
                    "><i class="fa-solid fa-phone"></i></button>
                </div>
                <div style="display: flex; align-items: center; justify-content: center; gap: 52px; margin-top: 8px; font-size: 10px; color: rgba(0,0,0,0.45);">
                    <span>拒绝</span>
                    <span>接听</span>
                </div>
            </div>
        </div>
        </div>

        <style>
            @keyframes incoming-pulse {
                0%, 100% {
                    transform: scale(1);
                    box-shadow: 0 8px 24px rgba(102, 126, 234, 0.4);
                }
                50% {
                    transform: scale(1.04);
                    box-shadow: 0 10px 30px rgba(102, 126, 234, 0.48);
                }
            }
            .call-avatar-fix img {
                width: 100% !important;
                height: 100% !important;
                margin: 0 !important;
                border-radius: 50% !important;
            }
            .call-avatar-fix div {
                border-radius: 50% !important;
            }
        </style>
    `;

        this.app.phoneShell.setContent(incomingHtml, 'wechat-call-overlay');
        // 拦截右滑返回手势，将其等同于点击挂断/取消/拒绝按钮
        document.getElementById('overlay-hidden-back')?.addEventListener('click', () => {
            const cancelBtn = document.getElementById('cancel-call-btn') || 
                              document.getElementById('video-hangup-btn') || 
                              document.getElementById('voice-hangup-btn') || 
                              document.getElementById('incoming-call-reject-btn');
            if (cancelBtn) cancelBtn.click();
            else this.app.render();
        });

        return new Promise((resolve) => {
            let handled = false;
            const done = (accepted) => {
                if (handled) return;
                handled = true;
                resolve(accepted);
            };

            document.getElementById('incoming-call-reject-btn')?.addEventListener('click', () => {
                this.addCallRecord('voice', 'rejected', '0分0秒');
                this.app.phoneShell?.showNotification('已拒绝', `你拒绝了${contactName}的${isGroupCall ? '群语音通话' : '语音通话'}`, '📞');
                this.app.render();
                done(false);
            });

            document.getElementById('incoming-call-answer-btn')?.addEventListener('click', () => {
                const aiGreeting = (Array.isArray(queuedAiLines) ? queuedAiLines : [])
                    .map(line => String(line || '').trim())
                    .filter(Boolean)
                    .join('\n');
                this.showVoiceCallInterface(safeContact, aiGreeting);
                done(true);
            });
        });
    },

    async showIncomingVideoCall(contact, queuedAiLines = []) {
        const safeContact = contact || this.app.currentChat || { name: '对方', avatar: '👤' };
        const contactName = safeContact.name || '对方';
        const isGroupCall = safeContact?.type === 'group';
        const groupParticipantsStrip = isGroupCall ? this._renderGroupCallParticipantsStrip(safeContact) : '';
        const callBgStyle = this._getWechatCallBackgroundStyle(safeContact);
        const incomingHtml = `
        <div class="call-fullscreen">
        <div class="wechat-app" style="${callBgStyle} height: 100%; display: flex; flex-direction: column; overflow: hidden;">
            <div class="wechat-header" style="background: rgba(255,255,255,0.3); backdrop-filter: blur(20px); border-bottom: 1px solid rgba(255,255,255,0.3);">
                <div class="wechat-header-left">
                    <!-- 隐藏的返回按钮，用于接管并拦截右滑手势，防止路由迷失直接退回桌面 -->
                    <button aria-label="返回" class="wechat-back-btn" id="overlay-hidden-back" style="display:none;"></button>
                </div>
                <div class="wechat-header-title" style="color: #333;">${isGroupCall ? '群视频来电' : '视频来电'}</div>
                <div class="wechat-header-right"></div>
            </div>

            <div class="wechat-content" style="flex: 1; background: transparent; display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 30px 20px;">
                <div class="call-avatar-fix" style="
                    width: 78px;
                    height: 78px;
                    border-radius: 50%;
                    background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    font-size: 34px;
                    margin-bottom: 20px;
                    box-shadow: 0 8px 24px rgba(102, 126, 234, 0.4);
                    animation: incoming-pulse 1.35s ease-in-out infinite;
                    overflow: hidden;
                ">${this.app.renderAvatar(safeContact.avatar, '👤', contactName)}</div>

                <div style="font-size: 18px; font-weight: 600; color: #333; margin-bottom: 6px;">
                    ${contactName}
                </div>
                ${groupParticipantsStrip}
                <div style="font-size: 13px; color: rgba(0,0,0,0.52); margin-bottom: 44px;">
                    ${isGroupCall ? '邀请你加入群视频通话...' : '邀请你视频通话...'}
                </div>

                <div style="display: flex; align-items: center; gap: 36px;">
                    <button aria-label="挂断" id="incoming-call-reject-btn" style="
                        width: 56px;
                        height: 56px;
                        border-radius: 50%;
                        background: #ff3b30;
                        border: none;
                        color: #fff;
                        font-size: 17px;
                        cursor: pointer;
                        box-shadow: 0 4px 16px rgba(255, 59, 48, 0.35);
                    "><i class="fa-solid fa-phone-slash"></i></button>
                    <button aria-label="拨打" id="incoming-call-answer-btn" style="
                        width: 56px;
                        height: 56px;
                        border-radius: 50%;
                        background: #34c759;
                        border: none;
                        color: #fff;
                        font-size: 17px;
                        cursor: pointer;
                        box-shadow: 0 4px 16px rgba(52, 199, 89, 0.35);
                    "><i class="fa-solid fa-phone"></i></button>
                </div>
                <div style="display: flex; align-items: center; justify-content: center; gap: 52px; margin-top: 8px; font-size: 10px; color: rgba(0,0,0,0.45);">
                    <span>拒绝</span>
                    <span>接听</span>
                </div>
            </div>
        </div>
        </div>

        <style>
            @keyframes incoming-pulse {
                0%, 100% {
                    transform: scale(1);
                    box-shadow: 0 8px 24px rgba(102, 126, 234, 0.4);
                }
                50% {
                    transform: scale(1.04);
                    box-shadow: 0 10px 30px rgba(102, 126, 234, 0.48);
                }
            }
            .call-avatar-fix img {
                width: 100% !important;
                height: 100% !important;
                margin: 0 !important;
                border-radius: 50% !important;
            }
            .call-avatar-fix div {
                border-radius: 50% !important;
            }
        </style>
    `;

        this.app.phoneShell.setContent(incomingHtml, 'wechat-call-overlay');
        // 拦截右滑返回手势，将其等同于点击挂断/取消/拒绝按钮
        document.getElementById('overlay-hidden-back')?.addEventListener('click', () => {
            const cancelBtn = document.getElementById('cancel-call-btn') || 
                              document.getElementById('video-hangup-btn') || 
                              document.getElementById('voice-hangup-btn') || 
                              document.getElementById('incoming-call-reject-btn');
            if (cancelBtn) cancelBtn.click();
            else this.app.render();
        });

        return new Promise((resolve) => {
            let handled = false;
            const done = (accepted) => {
                if (handled) return;
                handled = true;
                resolve(accepted);
            };

            document.getElementById('incoming-call-reject-btn')?.addEventListener('click', () => {
                this.addCallRecord('video', 'rejected', '0分0秒');
                this.app.phoneShell?.showNotification('已拒绝', `你拒绝了${contactName}的${isGroupCall ? '群视频通话' : '视频通话'}`, '📞');
                this.app.render();
                done(false);
            });

            document.getElementById('incoming-call-answer-btn')?.addEventListener('click', () => {
                const aiGreeting = (Array.isArray(queuedAiLines) ? queuedAiLines : [])
                    .map(line => String(line || '').trim())
                    .filter(Boolean)
                    .join('\n');
                this.showVideoCallInterface(safeContact, aiGreeting);
                done(true);
            });
        });
    },

    // 📞 语音通话（新增完整方法）
    async startVoiceCall() {
        // 🔥 关闭更多面板
        this.showMore = false;

        // 🔥 检查在线模式
        if (!this.isOnlineMode()) {
            this.app.phoneShell?.showNotification('离线模式', '请先在设置中开启在线模式才能发起通话', '⚠️');
            return;
        }

        const contact = this.app.currentChat;
        const isGroupCall = contact?.type === 'group';
        const groupParticipantsStrip = isGroupCall ? this._renderGroupCallParticipantsStrip(contact) : '';
        const callBgStyle = this._getWechatCallBackgroundStyle(contact);

        // 呼叫界面 - 白色玻璃风格
        const callingHtml = `
        <div class="call-fullscreen">
        <div class="wechat-app" style="${callBgStyle} height: 100%; display: flex; flex-direction: column; overflow: hidden;">
            <div class="wechat-header" style="background: rgba(255,255,255,0.3); backdrop-filter: blur(20px); border-bottom: 1px solid rgba(255,255,255,0.3);">
                <div class="wechat-header-left">
                    <!-- 隐藏的返回按钮，用于接管并拦截右滑手势，防止路由迷失直接退回桌面 -->
                    <button aria-label="返回" class="wechat-back-btn" id="overlay-hidden-back" style="display:none;"></button>
                </div>
                <div class="wechat-header-title" style="color: #333;">${isGroupCall ? '群语音通话' : '语音通话'}</div>
                <div class="wechat-header-right"></div>
            </div>

            <div class="wechat-content" style="flex: 1; background: transparent; display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 30px 20px;">
                <div class="call-avatar-fix" style="
                    width: 70px;
                    height: 70px;
                    border-radius: 50%;
                    background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    font-size: 32px;
                    margin-bottom: 20px;
                    box-shadow: 0 6px 24px rgba(102, 126, 234, 0.4);
                    animation: calling-pulse 1.5s ease-in-out infinite;
                    overflow: hidden;
                ">${this.app.renderAvatar(contact.avatar, '👤', contact.name)}</div>

                <div style="font-size: 18px; font-weight: 600; color: #333; margin-bottom: 6px;">
                    ${contact.name}
                </div>
                ${groupParticipantsStrip}

                <div id="call-status" style="font-size: 13px; color: rgba(0,0,0,0.5); margin-bottom: 40px;">
                    ${isGroupCall ? '正在呼叫群成员...' : '正在呼叫...'}
                </div>

                <button aria-label="挂断" id="cancel-call-btn" style="
                    width: 50px;
                    height: 50px;
                    border-radius: 50%;
                    background: #ff3b30;
                    border: none;
                    color: #fff;
                    font-size: 20px;
                    cursor: pointer;
                    box-shadow: 0 4px 16px rgba(255, 59, 48, 0.4);
                ">
                    <i class="fa-solid fa-phone-slash"></i>
                </button>
                <div style="font-size: 10px; color: rgba(0,0,0,0.4); margin-top: 6px;">取消</div>
            </div>
        </div>
        </div>

        <style>
            @keyframes calling-pulse {
                0%, 100% {
                    transform: scale(1);
                    box-shadow: 0 6px 24px rgba(102, 126, 234, 0.4);
                }
                50% {
                    transform: scale(1.03);
                    box-shadow: 0 8px 32px rgba(102, 126, 234, 0.5);
                }
            }
            .call-avatar-fix img {
                width: 100% !important;
                height: 100% !important;
                margin: 0 !important;
                border-radius: 50% !important;
            }
            .call-avatar-fix div {
                border-radius: 50% !important;
            }
        </style>
    `;

        this.app.phoneShell.setContent(callingHtml, 'wechat-call-overlay');
        // 拦截右滑返回手势，将其等同于点击挂断/取消/拒绝按钮
        document.getElementById('overlay-hidden-back')?.addEventListener('click', () => {
            const cancelBtn = document.getElementById('cancel-call-btn') || 
                              document.getElementById('video-hangup-btn') || 
                              document.getElementById('voice-hangup-btn') || 
                              document.getElementById('incoming-call-reject-btn');
            if (cancelBtn) cancelBtn.click();
            else this.app.render();
        });

        let isCancelled = false;
        const callAbortController = new AbortController();
        document.getElementById('cancel-call-btn')?.addEventListener('click', () => {
            isCancelled = true;
            callAbortController.abort();
            // 🔥 核心杀招：调用酒馆真实全局停止函数
            if (typeof window.stopGeneration === 'function') {
                window.stopGeneration();
            }
            // 🔥 暴力兜底：强制点击界面的停止按钮
            const stStopBtn = document.getElementById('mes_stop');
            if (stStopBtn) {
                stStopBtn.click();
            }
            this.addCallRecord('voice', 'cancelled', '0分0秒');
            this.app.phoneShell.showNotification('已取消', isGroupCall ? '群语音通话已取消' : '语音通话已取消', '📞');
            setTimeout(() => this.app.render(), 500);
        });

        try {
            await new Promise(resolve => setTimeout(resolve, 2000));

            if (isCancelled) return;

            const decision = await this.askAIForCallDecision('voice', contact.name);

            // 🔥 等AI思考完返回时，再次检查用户是否已经点击了取消，或者是否已经退出了聊天界面
            if (isCancelled || !this.app.currentChat) return;

            if (decision.action === 'reject') {
                const statusDiv = document.getElementById('call-status');
                if (statusDiv) {
                    statusDiv.textContent = isGroupCall ? '群成员未接听' : '对方已拒绝';
                    statusDiv.style.color = 'var(--rp34-js-red, #ff3b30)';
                }

                this.addCallRecord('voice', 'rejected', '0分0秒');

                setTimeout(() => {
                    this.app.phoneShell.showNotification('通话结束', isGroupCall ? '群成员未接听语音通话' : '对方拒绝了语音通话', '❌');
                    setTimeout(() => this.app.render(), 1000);
                }, 2000);

                return;
            }

            // 接通后显示通话界面，并处理AI的开场白
            this.showVoiceCallInterface(contact, decision.firstMessage);

        } catch (error) {
            // 🔥 区分中断和其他错误，静默处理中断
            if (isCancelled || error.name === 'AbortError') {
                console.log('✅ 语音通话已取消，静默处理');
            } else {
                console.error('❌ 语音通话失败:', error);
                this.app.phoneShell.showNotification('通话失败', 'API请求失败，请检查网络和在线模式设置', '❌');
                setTimeout(() => this.app.render(), 1000);
            }
        }
    },

    _normalizeCallReplyLines(rawText, contactName = '') {
        const source = String(rawText || '')
            .replace(/\r\n/g, '\n')
            .replace(/\[微信\][^:：]*[：:]\s*/g, '')
            .trim();
        if (!source) return [];

        const escapedName = String(contactName || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const senderPrefixRegex = escapedName ? new RegExp(`^${escapedName}\\s*[：:]\\s*`) : null;

        return source
            .split(/\|\|\||\n+/)
            .map(line => String(line || '').trim())
            .map(line => line.replace(/^\[[0-9A-Za-z:：]+\]\s*/, ''))
            .map(line => line.replace(/^from\s+\S+[：:]\s*/i, ''))
            .map(line => senderPrefixRegex ? line.replace(senderPrefixRegex, '') : line)
            .map(line => this._stripCallSpeechPrefix(line))
            .map(line => line.trim())
            .filter(Boolean);
    },

    // 📹 通话中发送消息给AI（语音/视频通用）
    async sendCallMessageToAI(message, contactName, chatHistory, callType = 'voice') {
        try {
            const context = window.SillyTavern?.getContext?.();
            if (!context) return '...';

            const callTypeName = callType === 'video' ? '视频' : '语音';
            const userName = context.name1 || '用户';
            const targetChat = this.app.currentChat;
            const isGroupCall = targetChat?.type === 'group';
            const groupParticipants = this._getGroupChatParticipants(targetChat);
            const callHistoryLimit = isGroupCall
                ? this._readNonNegativeLimit('wechat-group-call-history-limit', 50)
                : this._readNonNegativeLimit('wechat-single-call-history-limit', 30);
            const recentCallHistory = callHistoryLimit > 0 ? chatHistory.slice(-callHistoryLimit) : [];

            const callTranscript = recentCallHistory
                .map(h => `${h.from === 'me' ? userName : (isGroupCall ? h.from : contactName)}: ${h.text}`)
                .join('\n') || '暂无通话记录';
            const prompt = `【微信${callTypeName}通话中】
通话记录：
${callTranscript}`;

            // 🔥 传递 callType 作为 callMode
            const aiResponse = await this.sendToAIHidden(prompt, context, callType);

            // 🔥 使用统一方法提取当前联系人的消息
            let cleanedResponse = this.extractContactMessageFromResponse(aiResponse, contactName, {
                isGroupCall,
                groupName: contactName,
                participants: groupParticipants
            });

            // 如果提取失败，尝试简单清理
            if (!cleanedResponse) {
                cleanedResponse = this._extractWechatTagPayloadOrSelf(aiResponse).trim();
            }

            if (isGroupCall) {
                const groupEntries = this._parseCallReplyEntries(cleanedResponse, {
                    contactName,
                    participants: groupParticipants,
                    groupName: contactName,
                    isGroupCall
                });
                if (groupEntries.length > 0) {
                    return groupEntries.map(item => `${item.sender}: ${item.text}`).join('\n');
                }
                return String(cleanedResponse || '').trim() || '...';
            }

            const lines = this._normalizeCallReplyLines(cleanedResponse, contactName);
            return lines.length > 0 ? lines.join('\n') : '...';

        } catch (error) {
            console.error(`❌ ${callType}通话消息发送失败:`, error);
            return '...';
        }
    },

    // 📹 视频通话中发送消息给AI（兼容旧调用）
    async sendVideoCallMessageToAI(message, contactName, chatHistory) {
        return this.sendCallMessageToAI(message, contactName, chatHistory, 'video');
    },


    // 💰 转账后通知AI
    async notifyTransfer(amount, desc) {
        if (!this.isOnlineMode()) return;

        const message = `用户通过微信向你转账了¥${amount}，备注：${desc}`;
        await this.notifyAI(message);
    },

    // 🧧 显示发红包界面（高仿微信原版）
    showRedPacketDialog() {
        const currentChat = this.app.currentChat || {};
        const isGroupChat = currentChat.type === 'group';
        const groupMembers = isGroupChat
            ? this._collectGroupParticipantsForFilter(currentChat).filter(name => !this._isCurrentWechatUserName(name))
            : [];
        const claimableGroupMemberCount = isGroupChat ? groupMembers.length + 1 : 0;
        const escapeHtml = (value) => String(value ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
        const memberOptions = groupMembers.length > 0
            ? groupMembers.map(name => `<option value="${escapeHtml(name)}" style="text-align: left; text-align-last: left; direction: ltr;">${escapeHtml(name)}</option>`).join('')
            : '<option value="" style="text-align: left; text-align-last: left; direction: ltr;">暂无可选群成员</option>';

        const singleChatForm = `
            <div class="wechat-redpacket-single-form" style="display: flex; flex-direction: column; flex: 1; min-height: 0;">
                <div style="background: #fff; border-radius: 12px; margin: 0 12px 10px; padding: 6px 10px; box-sizing: border-box;">
                    <div style="display: flex; align-items: center; justify-content: space-between; height: 46px;">
                        <span style="font-size: 14px; color: #222;">单个金额</span>
                        <div style="display: flex; align-items: center; justify-content: flex-end; height: 42px; min-width: 130px; padding: 0 11px; border-radius: 10px; background: #fff; box-sizing: border-box;">
                            <span style="font-size: 14px; color: #b8b8b8; margin-right: 7px;">¥</span>
                            <input type="text" id="redpacket-amount" placeholder="0.00" inputmode="decimal" style=" border: none !important; outline: none !important; box-shadow: none !important; font-size: 16px; line-height: 1; text-align: right; color: #a8a8a8; width: 64px; padding: 0;">
                        </div>
                    </div>
                </div>
                <div style="display: flex; align-items: center; background: #fff; border-radius: 12px; margin: 0 12px 10px; padding: 0 12px; box-sizing: border-box; min-height: 58px;">
                    <input type="text" id="redpacket-wish" placeholder="恭喜发财，大吉大利" maxlength="25" style="flex: 1; min-width: 0; height: 42px;  border: none !important; outline: none !important; box-shadow: none !important; font-size: 14px; color: #222; padding: 0;">
                    <i class="fa-regular fa-face-smile" aria-hidden="true" style="font-size: 18px; color: #8a8a8a; margin-left: 8px; flex-shrink: 0;"></i>
                </div>
                <div style="text-align: center; margin: 25px 0 15px;">
                    <span style="font-size: 30px; font-weight: 500; color: #000;">¥ </span>
                    <span id="redpacket-amount-main" style="font-size: 30px; font-weight: 500; color: #000;">0.00</span>
                </div>
                <div style="padding: 0 30px;">
                    <button id="confirm-redpacket" style="width: 100%; padding: 10px; background: #e54c45; color: #fff; border: none; border-radius: 6px; font-size: 13px; cursor: pointer; box-sizing: border-box;">塞钱进红包</button>
                </div>
                <div style="text-align: center; font-size: 11px; color: #aaa; margin-top: auto; padding: 10px 0;">可直接使用收到的零钱发红包</div>
            </div>
        `;

        const groupSingleForm = `
            <div class="wechat-redpacket-group-panel" data-redpacket-mode="single" style="display: flex; flex-direction: column; flex: 1; min-height: 0;">
                <div style="background: #fff; border-radius: 14px; margin: 0 12px 10px; padding: 0 14px; box-sizing: border-box;">
                    <div style="display: flex; align-items: center; justify-content: space-between; min-height: 58px; border-bottom: 1px solid #f1f1f1;">
                        <span style="font-size: 14px; color: #222;">单个金额</span>
                        <div style="display: flex; align-items: center;">
                            <span style="font-size: 14px; color: #b8b8b8; margin-right: 8px;">¥</span>
                            <input type="text" id="redpacket-amount" placeholder="0.00" inputmode="decimal" style=" border: none !important; outline: none !important; box-shadow: none !important; font-size: 17px; text-align: right; color: #a8a8a8; width: 64px; padding: 0;">
                        </div>
                    </div>
                    <div style="display: flex; align-items: center; justify-content: space-between; min-height: 58px; border-bottom: 1px solid #f1f1f1;">
                        <span style="font-size: 14px; color: #222;">发给</span>
                        <div style="display: flex; align-items: center; min-width: 0; max-width: 68%;">
                            <select id="redpacket-group-recipient" aria-label="选择群成员" style="max-width: 170px; border: none !important; outline: none !important; box-shadow: none !important;  color: #999; font-size: 13px; text-align: right; text-align-last: right; appearance: none; padding: 0 16px 0 0;">
                                <option value="" style="text-align: left; text-align-last: left; direction: ltr;">选择群成员</option>
                                ${memberOptions}
                            </select>
                            <i class="fa-solid fa-chevron-right" aria-hidden="true" style="font-size: 10px; color: #bbb; margin-left: -10px;"></i>
                        </div>
                    </div>
                    <div style="display: flex; align-items: center; min-height: 58px;">
                        <span style="font-size: 14px; color: #222; margin-right: 24px;">祝福语</span>
                        <input type="text" id="redpacket-wish" placeholder="恭喜发财，大吉大利" maxlength="25" style="flex: 1; min-width: 0;  border: none !important; outline: none !important; box-shadow: none !important; font-size: 13px; color: #222; padding: 0;">
                        <i class="fa-regular fa-face-smile" aria-hidden="true" style="font-size: 17px; color: #8a8a8a; margin-left: 8px; flex-shrink: 0;"></i>
                    </div>

                </div>
                <div style="background: #fff; border-radius: 14px; margin: 0 12px 10px; padding: 20px 16px 18px; text-align: center; box-sizing: border-box;">
                    <div style="font-size: 13px; color: #333; margin-bottom: 16px;">金额</div>
                    <div><span style="font-size: 30px; font-weight: 500; color: #000;">¥ </span><span id="redpacket-amount-main" style="font-size: 34px; font-weight: 500; color: #000;">0.00</span></div>
                    <div style="display: inline-flex; align-items: center; gap: 5px; margin-top: 18px; padding: 5px 9px; border-radius: 5px; background: #f7f7f7; color: #999; font-size: 11px;"><i class="fa-solid fa-circle-info" aria-hidden="true"></i>单独红包仅发给一个人</div>
                    <button id="confirm-redpacket" style="width: 100%; margin-top: 28px; padding: 11px; background: #ff3f45; color: #fff; border: none; border-radius: 9px; font-size: 14px; cursor: pointer; box-sizing: border-box;">塞钱进红包</button>
                </div>
                <div style="text-align: center; font-size: 11px; color: #aaa; margin-top: auto; padding: 8px 0 10px;">可直接使用收到的零钱发红包</div>
            </div>
        `;

        const groupPacketForm = `
            <div class="wechat-redpacket-group-panel" data-redpacket-mode="group" style="display: none; flex-direction: column; flex: 1; min-height: 0;">
                <div data-redpacket-group-note style="margin: 0 12px 10px; padding: 10px 12px; border-radius: 7px; background: #fff5f2; color: #c98778; font-size: 11px; text-align: center;"><i class="fa-solid fa-circle-info" aria-hidden="true" style="margin-right: 4px;"></i>群成员领取后随机拆分</div>
                <div style="background: #fff; border-radius: 14px; margin: 0 12px 10px; padding: 0 14px; box-sizing: border-box;">
                    <div style="display: flex; align-items: center; justify-content: space-between; min-height: 58px; border-bottom: 1px solid #f1f1f1;">
                        <span style="font-size: 14px; color: #222;">红包类型</span>
                        <button id="redpacket-group-kind-toggle" type="button" style="display: inline-flex; align-items: center; gap: 8px; border: none !important; outline: none !important;  color: #666; font-size: 13px; padding: 0; cursor: pointer;"><span>拼手气红包</span><i class="fa-solid fa-chevron-right" aria-hidden="true" style="font-size: 10px; color: #bbb;"></i></button>
                    </div>
                    <div style="display: flex; align-items: center; justify-content: space-between; min-height: 58px; border-bottom: 1px solid #f1f1f1;">
                        <span style="font-size: 14px; color: #222;">总金额</span>
                        <div style="display: flex; align-items: center;"><span style="font-size: 14px; color: #b8b8b8; margin-right: 8px;">¥</span><input type="text" id="redpacket-group-total" placeholder="0.00" inputmode="decimal" style=" border: none !important; outline: none !important; box-shadow: none !important; font-size: 17px; text-align: right; color: #999; width: 64px; padding: 0;"></div>
                    </div>
                    <div style="display: flex; align-items: center; justify-content: space-between; min-height: 58px; border-bottom: 1px solid #f1f1f1;">
                        <span style="font-size: 14px; color: #222;">红包个数</span>
                        <div style="display: flex; align-items: center; color: #aaa; font-size: 13px;"><input id="redpacket-group-count" type="text" inputmode="numeric" pattern="[0-9]*" maxlength="3" placeholder="填写个数" aria-label="红包个数" style="width: 72px;  border: none !important; outline: none !important; box-shadow: none !important; color: #888; font-size: 13px; text-align: right; padding: 0;"><span style="margin-left: 5px; color: #888;">个</span></div>
                    </div>
                    <div style="display: flex; align-items: center; min-height: 58px;">
                        <span style="font-size: 14px; color: #222; margin-right: 24px;">祝福语</span>
                        <input type="text" id="redpacket-group-wish" placeholder="恭喜发财，大吉大利" maxlength="25" style="flex: 1; min-width: 0;  border: none !important; outline: none !important; box-shadow: none !important; font-size: 13px; color: #222; padding: 0;">
                        <i class="fa-regular fa-face-smile" aria-hidden="true" style="font-size: 17px; color: #8a8a8a; margin-left: 8px; flex-shrink: 0;"></i>
                    </div>

                </div>
                <div style="background: #fff; border-radius: 14px; margin: 0 12px 10px; padding: 20px 16px 18px; text-align: center; box-sizing: border-box;">
                    <div style="font-size: 13px; color: #333; margin-bottom: 16px;">金额</div>
                    <div><span style="font-size: 30px; font-weight: 500; color: #000;">¥ </span><span id="redpacket-group-amount-main" style="font-size: 34px; font-weight: 500; color: #000;">0.00</span></div>
                    <div data-redpacket-group-summary style="display: inline-flex; align-items: center; gap: 5px; margin-top: 18px; padding: 5px 9px; border-radius: 5px; background: #f7f7f7; color: #999; font-size: 11px;"><i class="fa-solid fa-circle-info" aria-hidden="true"></i>群成员领取后随机拆分</div>
                    <button id="confirm-group-redpacket" type="button" style="width: 100%; margin-top: 28px; padding: 11px; background: #ff3f45; color: #fff; border: none; border-radius: 9px; font-size: 14px; cursor: pointer; box-sizing: border-box;">塞钱进红包</button>
                </div>
                <div style="text-align: center; font-size: 11px; color: #aaa; margin-top: auto; padding: 8px 0 10px;">可直接使用收到的零钱发红包</div>
            </div>
        `;

        const groupTabs = isGroupChat ? `
                <div style="display: flex; align-items: center; margin: 0 12px 10px; padding: 0 7px; height: 52px; border-radius: 13px; background: #fff;">
                    <button class="wechat-redpacket-group-tab" data-redpacket-mode="single" type="button" style="flex: 1; height: 100%; border: none !important; outline: none !important;  color: #fa5151; font-size: 14px; font-weight: 600; cursor: pointer;"><span style="display: inline-flex; align-items: center; height: 100%; border-bottom: 2px solid #fa5151; box-sizing: border-box;">单独红包</span></button>
                    <button class="wechat-redpacket-group-tab" data-redpacket-mode="group" type="button" style="flex: 1; height: 100%; border: none !important; outline: none !important;  color: #888; font-size: 14px; cursor: pointer;"><span style="display: inline-flex; align-items: center; height: 100%; border-bottom: 2px solid transparent; box-sizing: border-box;">群红包</span></button>
                </div>
            ` : '';
        const dialogBody = isGroupChat
            ? `${groupTabs}<div class="wechat-redpacket-group-forms" style="display: flex; flex-direction: column; flex: 1; min-height: 0;">${groupSingleForm}${groupPacketForm}</div>`
            : singleChatForm;
        const html = `
        <div class="wechat-app">
            <div class="wechat-header" style="background: #f7f7f7;">
                <div class="wechat-header-left">
                    <button aria-label="返回" class="wechat-back-btn" id="back-from-redpacket" style="color: #000;">
                        <i class="fa-solid fa-chevron-left"></i>
                    </button>
                </div>
                <div class="wechat-header-title" style="font-size:14px;">发红包</div>
                <div class="wechat-header-right">
                    <button aria-label="更多" class="wechat-header-btn" style="font-size: 12px; color: #666;">
                        <i class="fa-solid fa-ellipsis"></i>
                    </button>
                </div>
            </div>
            <div class="wechat-content" style="background: #f7f7f7; padding: ${isGroupChat ? '10px 0 0' : '8px 0 0'}; display: flex; flex-direction: column; overflow-y: auto; overflow-x: hidden; box-sizing: border-box;">
                ${dialogBody}
            </div>
        </div>
    `;

        this.app.phoneShell.setContent(html);

        const amountInput = document.getElementById('redpacket-amount');
        const amountMainDisplay = document.getElementById('redpacket-amount-main');

        if (amountInput && amountMainDisplay) {
            amountInput.addEventListener('input', () => {
                let valueStr = amountInput.value.replace(/[^\d.]/g, '');
                const parts = valueStr.split('.');
                if (parts.length > 2) valueStr = parts[0] + '.' + parts.slice(1).join('');
                if (parts[1] && parts[1].length > 2) valueStr = parts[0] + '.' + parts[1].substring(0, 2);
                amountInput.value = valueStr;
                const parsedValue = parseFloat(valueStr);
                amountMainDisplay.textContent = Number.isFinite(parsedValue) ? parsedValue.toFixed(2) : '0.00';
            });

            amountInput.addEventListener('focus', () => {
                amountInput.style.color = 'var(--rp34-js-label, #000)';
                if (amountInput.value === '0.00' || amountInput.value === '') amountInput.placeholder = '';
            });

            amountInput.addEventListener('blur', () => {
                if (amountInput.value === '') {
                    amountInput.style.color = 'var(--rp34-js-label-3, #ccc)';
                    amountInput.placeholder = '0.00';
                }
            });
        }

        document.getElementById('back-from-redpacket')?.addEventListener('click', () => this.app.render());

        if (isGroupChat) {
            const tabs = document.querySelectorAll('.wechat-redpacket-group-tab');
            const panels = document.querySelectorAll('.wechat-redpacket-group-panel');
            tabs.forEach(tab => {
                tab.addEventListener('click', () => {
                    const mode = tab.dataset.redpacketMode;
                    tabs.forEach(item => {
                        const active = item.dataset.redpacketMode === mode;
                        item.style.color = active ? 'var(--rp34-js-red, #fa5151)' : 'var(--rp34-js-label-3, #888)';
                        item.style.fontWeight = active ? '600' : '400';
                        const label = item.querySelector('span');
                        if (label) label.style.borderBottomColor = active ? '#fa5151' : 'transparent';
                    });
                    panels.forEach(panel => {
                        panel.style.display = panel.dataset.redpacketMode === mode ? 'flex' : 'none';
                    });
                });
            });

            const groupCountInput = document.getElementById('redpacket-group-count');
            groupCountInput?.addEventListener('input', () => {
                const digits = groupCountInput.value.replace(/\D/g, '').replace(/^0+/, '');
                groupCountInput.value = digits.slice(0, 3);
            });

            const groupTotalInput = document.getElementById('redpacket-group-total');
            const groupAmountMainDisplay = document.getElementById('redpacket-group-amount-main');
            groupTotalInput?.addEventListener('input', () => {
                let valueStr = groupTotalInput.value.replace(/[^\d.]/g, '');
                const parts = valueStr.split('.');
                if (parts.length > 2) valueStr = parts[0] + '.' + parts.slice(1).join('');
                if (parts[1] && parts[1].length > 2) valueStr = parts[0] + '.' + parts[1].substring(0, 2);
                groupTotalInput.value = valueStr;
                const parsedValue = parseFloat(valueStr);
                if (groupAmountMainDisplay) {
                    groupAmountMainDisplay.textContent = Number.isFinite(parsedValue) ? parsedValue.toFixed(2) : '0.00';
                }
            });

            const groupKindToggle = document.getElementById('redpacket-group-kind-toggle');
            groupKindToggle?.addEventListener('click', () => {
                const isLucky = groupKindToggle.dataset.redpacketKind !== 'average';
                groupKindToggle.dataset.redpacketKind = isLucky ? 'average' : 'lucky';
                const label = groupKindToggle.querySelector('span');
                if (label) label.textContent = isLucky ? '平均分红包' : '拼手气红包';
                const note = document.querySelector('[data-redpacket-group-note]');
                if (note) note.textContent = isLucky ? '群成员领取后每人金额相同' : '群成员领取后随机拆分';
                const groupNote = document.querySelector('[data-redpacket-group-summary]');
                if (groupNote) groupNote.textContent = isLucky ? '群成员领取后每人金额相同' : '群成员领取后随机拆分';
            });

            const sendGroupRedPacket = (packetMode) => {
                const chat = this.app.currentChat || currentChat;
                const isTargetedPacket = packetMode === 'single';
                const rawAmount = isTargetedPacket ? amountInput?.value : groupTotalInput?.value;
                const amount = Number.parseFloat(rawAmount || '0');
                if (!Number.isFinite(amount) || amount <= 0) {
                    this.app.phoneShell.showNotification('提示', '请输入正确的金额', '⚠️');
                    return;
                }

                const recipientName = String(document.getElementById('redpacket-group-recipient')?.value || '').trim();
                if (isTargetedPacket && !recipientName) {
                    this.app.phoneShell.showNotification('提示', '请选择要发给的群成员', '⚠️');
                    return;
                }

                const packetCount = isTargetedPacket ? 1 : Number.parseInt(groupCountInput?.value || '0', 10);
                if (!isTargetedPacket && (!Number.isInteger(packetCount) || packetCount <= 0)) {
                    this.app.phoneShell.showNotification('提示', '请输入正确的红包个数', '⚠️');
                    return;
                }
                if (!isTargetedPacket && packetCount > claimableGroupMemberCount) {
                    this.app.phoneShell.showNotification('提示', '红包个数不能超过群内可领取人数（包括自己）', '⚠️');
                    return;
                }
                if (!isTargetedPacket && Math.round(amount * 100) < packetCount) {
                    this.app.phoneShell.showNotification('提示', '总金额不足，需保证每个红包至少 ¥0.01', '⚠️');
                    return;
                }

                const amountText = amount.toFixed(2);
                const wish = isTargetedPacket
                    ? (document.getElementById('redpacket-wish')?.value || '恭喜发财，大吉大利')
                    : (document.getElementById('redpacket-group-wish')?.value || '恭喜发财，大吉大利');
                const redpacketId = `rp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
                const redpacketTransaction = {
                    type: 'redpacket',
                    title: `群聊红包-${chat.name}`,
                    detail: wish,
                    source: 'wechat',
                    chatId: chat.id,
                    counterparty: chat.name,
                    messageId: redpacketId,
                    referenceId: `wechat:redpacket:send:${redpacketId}`
                };
                const spendResult = this.app.wechatData.spendWalletBalance(amount, null, redpacketTransaction);
                if (!spendResult?.success) {
                    this.app.phoneShell.showNotification('余额不足', `你的零钱只剩 ¥${Number(spendResult?.balanceBefore || 0).toFixed(2)} 啦`, '❌');
                    return;
                }

                const isLuckyPacket = groupKindToggle?.dataset.redpacketKind !== 'average';
                this.app.wechatData.addMessage(chat.id, {
                    id: redpacketId,
                    from: 'me',
                    type: 'redpacket',
                    content: isTargetedPacket ? `[给${recipientName}的红包 ¥${amountText}]` : '[群红包]',
                    amount: amountText,
                    wish,
                    status: 'sent',
                    ...(isTargetedPacket
                        ? { packetMode: 'single', recipientName }
                        : {
                            isGroupPacket: true,
                            packetMode: isLuckyPacket ? 'group_lucky' : 'group_average',
                            count: packetCount,
                            packetCount,
                            claims: [],
                            packetClaimCount: 0
                        }),
                    ...(this._shouldUseRealTimeForOnlineChat() ? this._buildWechatRealTimeFields() : {})
                });

                this.app.render();
                this.app.phoneShell.showNotification(
                    '红包已发送',
                    isTargetedPacket ? `已向${recipientName}发送 ¥${amountText} 红包` : `已发送 ¥${amountText} 群红包`,
                    '🧧'
                );
                if (this.isOnlineMode()) this._enqueuePendingChat(chat.id);
            };

            document.getElementById('confirm-redpacket')?.addEventListener('click', () => {
                sendGroupRedPacket('single');
            });
            document.getElementById('confirm-group-redpacket')?.addEventListener('click', () => {
                sendGroupRedPacket('group');
            });
            return;
        }

        document.getElementById('confirm-redpacket')?.addEventListener('click', async () => {
            const amount = amountInput.value;
            const wish = document.getElementById('redpacket-wish').value || '恭喜发财，大吉大利';

            if (!amount || isNaN(amount) || amount <= 0) {
                this.app.phoneShell.showNotification('提示', '请输入正确的金额', '⚠️');
                return;
            }

            const redpacketAmount = parseFloat(amount);
            const redpacketId = `rp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
            const redpacketTransaction = {
                type: 'redpacket',
                title: `${this.app.currentChat?.type === 'group' ? '群聊红包' : '红包支出'}-${this.app.currentChat.name}`,
                detail: wish,
                source: 'wechat',
                chatId: this.app.currentChat.id,
                counterparty: this.app.currentChat.name,
                messageId: redpacketId,
                referenceId: `wechat:redpacket:send:${redpacketId}`
            };
            const spendResult = this.app.wechatData.spendWalletBalance(redpacketAmount, null, redpacketTransaction);
            if (!spendResult?.success) {
                this.app.phoneShell.showNotification('余额不足', `你的零钱只剩 ¥${Number(spendResult?.balanceBefore || 0).toFixed(2)} 啦`, '❌');
                return;
            }

            this.app.wechatData.addMessage(this.app.currentChat.id, {
                id: redpacketId,
                from: 'me',
                type: 'redpacket',
                content: `[红包] ¥${parseFloat(amount).toFixed(2)} ${wish}`,
                amount: parseFloat(amount).toFixed(2),
                wish: wish,
                status: 'sent',
                ...(this._shouldUseRealTimeForOnlineChat() ? this._buildWechatRealTimeFields() : {})
            });

            this.app.render();
            this.app.phoneShell.showNotification('红包已发送', `已向${this.app.currentChat.name}发送¥${amount}红包`, '🧧');
            if (this.isOnlineMode()) this._enqueuePendingChat(this.app.currentChat.id);
        });
    },
    // 🎨 添加自定义表情弹窗
    showAddCustomEmojiDialog() {
        const html = `
        <div class="wechat-app">
            <div class="wechat-header">
                <div class="wechat-header-left">
                    <button aria-label="返回" class="wechat-back-btn" id="back-from-add-emoji">
                        <i class="fa-solid fa-chevron-left"></i>
                    </button>
                </div>
                <div class="wechat-header-title">添加表情</div>
                <div class="wechat-header-right"></div>
            </div>
            
            <div class="wechat-content" style="background: #ededed; padding: 20px;">
                <div style="background: #fff; border-radius: 12px; padding: 25px; text-align: center;">
                    <div style="font-size: 14px; color: #666; margin-bottom: 12px;">选择图片后自动上传（支持批量）</div>
                    <input type="file" id="emoji-image-upload" accept="image/png, image/jpeg, image/gif, image/webp, image/*" multiple style="display: none;">
                    <button id="pick-custom-emoji" style="
                        width: 100%;
                        padding: 14px;
                        background: #07c160;
                        color: #fff;
                        border: none;
                        border-radius: 8px;
                        font-size: 16px;
                        font-weight: 500;
                        cursor: pointer;
                    ">选择图片</button>
                    <div id="emoji-select-hint" style="text-align:left; font-size:12px; color:#999; margin-top:12px;">大图会在上传前等比缩小到最长边 1024px，原图超过 10MB 会跳过。</div>
                </div>
            </div>
        </div>
    `;

        this.app.phoneShell.setContent(html);
        const currentView = document.querySelector('.phone-view-current') || document;
        const query = (selector) => currentView.querySelector(selector);

        const EMOJI_MAX_DIMENSION = 1024;
        const EMOJI_RAW_FILE_MAX_SIZE = 10 * 1024 * 1024;
        const selectedNameSet = new Set();
        let isUploading = false;
        const buildEmojiName = (fileName = '', fallbackIndex = 1) => {
            const rawBase = String(fileName || '')
                .replace(/\.[^.]+$/, '')
                .replace(/[\r\n\t]/g, ' ')
                .replace(/[<>]/g, ' ')
                .replace(/\s+/g, ' ')
                .trim();
            // 默认直接采用文件名（去扩展名），让用户可通过电脑改名后一键上传
            const base = rawBase.slice(0, 20);
            const defaultBase = base || `表情${fallbackIndex}`;
            let candidate = defaultBase;
            let i = 2;
            while (selectedNameSet.has(candidate)) {
                candidate = `${defaultBase.slice(0, Math.max(1, 20 - String(i).length))}${i}`;
                i += 1;
            }
            selectedNameSet.add(candidate);
            return candidate;
        };
        const sanitizeEmojiName = (value = '', fallback = '') => {
            const trimmed = String(value || '')
                .replace(/\s+/g, ' ')
                .trim()
                .slice(0, 20);
            return trimmed || fallback;
        };

        const resizeEmojiImageIfNeeded = async (file) => {
            if (!file?.type?.startsWith?.('image/')) {
                return { file, resized: false };
            }
            // GIF 可能包含动画，保持原文件避免破坏动图
            if (file.type === 'image/gif') {
                return { file, resized: false };
            }

            const objectUrl = URL.createObjectURL(file);
            try {
                const img = await new Promise((resolve, reject) => {
                    const image = new Image();
                    image.onload = () => resolve(image);
                    image.onerror = () => reject(new Error('图片解码失败'));
                    image.src = objectUrl;
                });

                const srcWidth = Number(img?.naturalWidth || 0);
                const srcHeight = Number(img?.naturalHeight || 0);
                if (srcWidth <= 0 || srcHeight <= 0) {
                    return { file, resized: false };
                }

                const scale = Math.min(1, EMOJI_MAX_DIMENSION / Math.max(srcWidth, srcHeight));
                if (scale >= 1) {
                    return { file, resized: false };
                }

                const targetWidth = Math.max(1, Math.round(srcWidth * scale));
                const targetHeight = Math.max(1, Math.round(srcHeight * scale));
                const canvas = document.createElement('canvas');
                canvas.width = targetWidth;
                canvas.height = targetHeight;

                const ctx = canvas.getContext('2d');
                if (!ctx) {
                    return { file, resized: false };
                }
                ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

                const targetType = file.type === 'image/png'
                    ? 'image/png'
                    : (file.type === 'image/webp' ? 'image/webp' : 'image/jpeg');
                const quality = targetType === 'image/jpeg' || targetType === 'image/webp' ? 0.9 : undefined;

                const resizedBlob = await new Promise((resolve, reject) => {
                    canvas.toBlob((blob) => {
                        if (blob) resolve(blob);
                        else reject(new Error('图片缩放失败'));
                    }, targetType, quality);
                });

                const resizedFile = new File([resizedBlob], file.name, {
                    type: resizedBlob.type || targetType,
                    lastModified: Date.now()
                });
                return { file: resizedFile, resized: true };
            } catch (err) {
                console.warn('表情图片缩放失败，已回退原图上传:', err);
                return { file, resized: false };
            } finally {
                URL.revokeObjectURL(objectUrl);
            }
        };

        const uploadCustomEmojiBatch = async (items = []) => {
            let successCount = 0;
            let failCount = 0;
            let resizedCount = 0;

            for (let i = 0; i < items.length; i += 1) {
                const item = items[i];
                const originalFile = item.file;
                const emojiDescription = sanitizeEmojiName(item.name, `表情${i + 1}`);

                try {
                    const { file, resized } = await resizeEmojiImageIfNeeded(originalFile);
                    if (resized) resizedCount += 1;

                    const finalUrl = await window.VirtualPhone?.imageManager?.uploadBlob?.(file, 'emoji');
                    if (!finalUrl) throw new Error('图片上传管理器未初始化');

                    this.app.wechatData.addCustomEmoji({
                        name: emojiDescription,
                        description: emojiDescription,
                        image: finalUrl
                    });
                    successCount += 1;
                } catch (err) {
                    failCount += 1;
                    console.warn('表情包上传失败:', err);
                }
            }

            return { successCount, failCount, resizedCount };
        };

        query('#back-from-add-emoji')?.addEventListener('click', () => {
            this.app.render();
        });

        query('#pick-custom-emoji')?.addEventListener('click', () => {
            if (isUploading) return;
            query('#emoji-image-upload')?.click();
        });

        query('#emoji-image-upload')?.addEventListener('change', async (e) => {
            const files = Array.from(e?.target?.files || []);
            e.target.value = '';
            if (!files.length || isUploading) return;

            let skipped = 0;
            const selectedItems = [];
            for (const file of files) {
                if (!file?.type?.startsWith?.('image/')) {
                    skipped += 1;
                    continue;
                }
                if (file.size > EMOJI_RAW_FILE_MAX_SIZE) {
                    skipped += 1;
                    continue;
                }
                try {
                    const autoName = buildEmojiName(file?.name, selectedItems.length + 1);
                    selectedItems.push({
                        file,
                        name: autoName
                    });
                } catch (err) {
                    skipped += 1;
                }
            }

            if (skipped > 0) {
                this.app.phoneShell.showNotification('提示', `已跳过 ${skipped} 张不合规图片`, '⚠️');
            }
            if (selectedItems.length === 0) {
                this.app.phoneShell.showNotification('提示', '请先选择至少一张图片', '⚠️');
                return;
            }

            isUploading = true;
            const pickBtn = query('#pick-custom-emoji');
            if (pickBtn) pickBtn.disabled = true;
            this.app.phoneShell.showNotification('处理中', `正在上传 ${selectedItems.length} 张表情...`, '⏳');

            try {
                const { successCount, failCount, resizedCount } = await uploadCustomEmojiBatch(selectedItems);

                if (successCount > 0) {
                    const suffix = failCount > 0 ? `，失败 ${failCount} 张` : '';
                    const resizedHint = resizedCount > 0 ? `，已等比缩小 ${resizedCount} 张` : '';
                    this.app.phoneShell.showNotification('添加成功', `已添加 ${successCount} 张表情${resizedHint}${suffix}`, '✅');
                    this.emojiTab = 'custom';
                    setTimeout(() => this.app.render(), 300);
                } else {
                    this.app.phoneShell.showNotification('上传失败', '表情上传失败，请检查酒馆后台', '❌');
                }
            } finally {
                if (pickBtn) pickBtn.disabled = false;
                isUploading = false;
            }
        });
    },

    async manageCustomEmoji(emojiId) {
        const emoji = this.app.wechatData.getCustomEmoji(emojiId);
        if (!emoji) return;

        const currentDescription = String(emoji.description || emoji.name || '').trim();
        const nextDescriptionRaw = phonePrompt(
            '修改这个自定义表情的线下描述。\n\n线上发送时仍然发图片；只有线下正文注入时会转成这个描述。\n\n输入 /delete 可删除该表情。',
            currentDescription
        );

        if (nextDescriptionRaw === null) return;

        const normalized = String(nextDescriptionRaw || '').replace(/\s+/g, ' ').trim().slice(0, 20);
        if (normalized === '/delete') {
            const ok = phoneConfirm(`确定删除表情“${emoji.name || currentDescription || '未命名表情'}”吗？`);
            if (!ok) return;

            let fileCleanupFailed = false;
            const imageManager = window.VirtualPhone?.imageManager;
            if (imageManager?.deleteManagedBackgroundByPath) {
                try {
                    const result = await imageManager.deleteManagedBackgroundByPath(emoji.image, { quiet: true });
                    fileCleanupFailed = result?.attempted === true && result?.success !== true;
                } catch (e) {
                    fileCleanupFailed = true;
                }
            }

            this.app.wechatData.deleteCustomEmoji(emojiId);
            this.app.phoneShell.showNotification(
                '已删除',
                fileCleanupFailed ? '自定义表情已删除（旧图片清理失败）' : '自定义表情已删除',
                fileCleanupFailed ? '⚠️' : '🗑️'
            );
            this.app.render();
            return;
        }

        if (!normalized) {
            this.app.phoneShell.showNotification('提示', '描述不能为空', '⚠️');
            return;
        }

        this.app.wechatData.updateCustomEmoji(emojiId, {
            name: normalized,
            description: normalized
        });
        this.app.phoneShell.showNotification('已更新', '表情描述已保存', '✅');
        this.app.render();
    },

    // 🔔 通用AI通知方法
    async notifyAI(message) {
        if (!this.isOnlineMode()) return;

        try {
            const context = window.SillyTavern?.getContext?.();
            if (!context) return;

            const prompt = `${context.name1 || '用户'}${message}`;

            // 静默调用AI
            await this.sendToAIHidden(prompt, context);

        } catch (error) {
            console.error('❌ 通知AI失败:', error);
        }
    },

    _claimGroupRedPacketForCurrentUser(chatId, message = {}) {
        const safeChatId = String(chatId || '').trim();
        const packetMode = String(message.packetMode || '').trim();
        const isGroupPacket = message.isGroupPacket === true || packetMode === 'group_lucky' || packetMode === 'group_average';
        const packetStatus = String(message.status || '').trim();
        if (!safeChatId || !message?.id || !isGroupPacket || packetStatus === 'refunded' || packetStatus === 'opened') return null;

        const userInfo = this.app.wechatData.getUserInfo?.() || {};
        const userName = String(userInfo.name || '我').trim() || '我';
        const senderName = String(message.from === 'me' ? userName : (message.from || '')).trim();

        const previousClaims = Array.isArray(message.claims) ? message.claims : [];
        const userKey = this._normalizeLookupName(userName);
        if (!userKey || previousClaims.some(claim => this._normalizeLookupName(claim?.name) === userKey)) return null;

        const claimAmount = this._calculateGroupRedPacketClaimAmount(message, previousClaims);
        if (!Number.isFinite(claimAmount) || claimAmount <= 0) return null;

        const packetCount = Math.max(0, Number.parseInt(message.count || message.packetCount || 0, 10) || 0);
        const totalAmount = Number.parseFloat(message.amount || 0);
        const claims = [...previousClaims, {
            name: userName,
            amount: claimAmount.toFixed(2),
            mode: packetMode === 'group_lucky' ? 'lucky' : 'average',
            timestamp: storyNowWallFallback(window).ms
        }];
        const claimedAmount = claims.reduce((sum, claim) => sum + Math.round((Number.parseFloat(claim?.amount || 0) || 0) * 100), 0) / 100;
        const isFullyClaimed = (packetCount > 0 && claims.length >= packetCount)
            || (Number.isFinite(totalAmount) && claimedAmount >= totalAmount);
        const updatedMessage = this.app.wechatData.updateMessageById(safeChatId, message.id, {
            status: isFullyClaimed ? 'opened' : 'sent',
            claims,
            packetClaimCount: claims.length,
            claimedAmount: claimedAmount.toFixed(2),
            remainingAmount: Number.isFinite(totalAmount) ? Math.max(0, totalAmount - claimedAmount).toFixed(2) : '0.00',
            lastClaimedBy: userName,
            lastClaimedAmount: claimAmount.toFixed(2),
            paymentHandledBy: userName,
            paymentHandledAt: Date.now()
        });
        if (!updatedMessage) return null;

        this.app.wechatData.updateWalletBalance(claimAmount, null, {
            type: 'redpacket',
            title: `群红包收入-${senderName || this.app.currentChat?.name || '群成员'}`,
            detail: packetMode === 'group_average' ? '均分群红包' : '拼手气群红包',
            source: 'wechat',
            chatId: safeChatId,
            counterparty: senderName,
            messageId: String(message.id || ''),
            referenceId: `wechat:redpacket:group-claim:${message.id}:${userKey}`,
            date: message.date,
            time: message.time,
            weekday: message.weekday,
            timestamp: message.timestamp,
            realTimestamp: message.realTimestamp,
            fromMainChatTag: message.fromMainChatTag === true,
            tavernMessageIndex: message.tavernMessageIndex,
            batchId: message.batchId
        });

        return { message: updatedMessage, amount: claimAmount };
    },

    // 🧧 打开红包详情界面（全新）
    openRedPacket(messageId) {
        const chatId = this.app.currentChat?.id;
        if (!chatId) return;
        const messages = this.app.wechatData.getMessages(chatId);
        let message = messages.find(m => m.id === messageId);
        if (!message) return;

        const initialPacketMode = String(message.packetMode || '').trim();
        const initialIsGroupPacket = message.isGroupPacket === true || initialPacketMode === 'group_lucky' || initialPacketMode === 'group_average';
        if (initialIsGroupPacket) {
            const claimResult = this._claimGroupRedPacketForCurrentUser(chatId, message);
            if (claimResult?.message) {
                message = claimResult.message;
                this.app.phoneShell.showNotification('领取群红包', `已领取 ¥${claimResult.amount.toFixed(2)}`, '🧧');
            }
        }

        const isMe = message.from === 'me' || message.from === this.app.wechatData.getUserInfo().name;
        const packetMode = String(message.packetMode || '').trim();
        const isGroupPacket = message.isGroupPacket === true || packetMode === 'group_lucky' || packetMode === 'group_average';
        const claims = Array.isArray(message.claims) ? message.claims : [];
        const packetCount = Math.max(0, Number.parseInt(message.count || message.packetCount || 0, 10) || 0);
        const totalAmount = Number.parseFloat(message.amount || 0);
        const claimedAmount = claims.reduce((sum, claim) => {
            const amount = Number.parseFloat(claim?.amount || 0);
            return sum + (Number.isFinite(amount) ? amount : 0);
        }, 0);
        let resolvedStatus = String(message.status || '').trim();
        let isOpened = resolvedStatus === 'opened';
        let isRefunded = resolvedStatus === 'refunded';
        const contact = this.app.wechatData.getContactByName(message.from);

        if (!isMe && !isGroupPacket && !isOpened && !isRefunded) {
            const updatedMessage = this.app.wechatData.updateMessageById(chatId, messageId, { status: 'opened' });
            resolvedStatus = String(updatedMessage?.status || 'opened').trim();
            isOpened = resolvedStatus === 'opened';
            isRefunded = resolvedStatus === 'refunded';
            // 收红包，加钱
            const rpAmount = parseFloat(message.amount) || 0;
            this.app.wechatData.updateWalletBalance(rpAmount, null, {
                type: 'redpacket',
                title: `红包收入-${String(message.from || this.app.currentChat?.name || '微信好友')}`,
                detail: String(message.wish || '微信红包'),
                source: 'wechat',
                chatId,
                counterparty: String(message.from || ''),
                messageId,
                referenceId: `wechat:redpacket:receive:${messageId}`,
                date: message.date,
                time: message.time,
                weekday: message.weekday,
                timestamp: message.timestamp,
                realTimestamp: message.realTimestamp,
                fromMainChatTag: message.fromMainChatTag === true,
                tavernMessageIndex: message.tavernMessageIndex,
                batchId: message.batchId
            });
            this.app.phoneShell.showNotification('微信红包', `已存入零钱: ¥${rpAmount.toFixed(2)}`, '');
        }

        const senderName = message.from === 'me' ? this.app.wechatData.getUserInfo().name : message.from;
        const av = contact?.avatar || (message.from === 'me' ? this.app.wechatData.getUserInfo().avatar : '👤');
        const avatarHtml = this.app.renderAvatar(av, '👤', senderName);
        const isFullyClaimed = isGroupPacket && packetCount > 0 && claims.length >= packetCount;
        const redPacketStatusText = isGroupPacket
            ? (isRefunded
                ? (isMe ? '红包已退回' : '红包已被退回')
                : (isFullyClaimed ? '红包已领完' : (claims.length > 0 ? `已领取 ${claims.length}/${packetCount || claims.length} 个` : '红包已发出')))
            : (isRefunded
                ? (isMe ? '红包已退回' : '红包已被退回')
                : (isMe ? (isOpened ? '红包已被领取' : '红包已发出') : '已存入零钱'));
        const groupClaimProgressText = packetCount > 0
            ? `已领取 ${claims.length}/${packetCount} 个，共 ${claimedAmount.toFixed(2)}/${Number.isFinite(totalAmount) ? totalAmount.toFixed(2) : '0.00'} 元`
            : `已领取 ${claims.length} 个，共 ${claimedAmount.toFixed(2)} 元`;
        const groupClaimRowsHtml = claims.map(claim => {
            const claimName = String(claim?.name || '群成员').trim() || '群成员';
            const isCurrentUserClaim = this._isCurrentWechatUserName(claimName);
            const claimContact = this.app.wechatData.getContactByName(claimName);
            const claimAvatarValue = isCurrentUserClaim ? this.app.wechatData.getUserInfo()?.avatar : claimContact?.avatar;
            const claimAvatar = this.app.renderAvatar(claimAvatarValue || '👤', '👤', claimName);
            const claimAmount = Number.parseFloat(claim?.amount || 0);
            const claimTimestamp = Number(claim?.timestamp || 0);
            const claimTime = Number.isFinite(claimTimestamp) && claimTimestamp > 0
                ? new Date(claimTimestamp).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false })
                : '';
            return `
                <div style="display:flex; align-items:center; min-height:58px; padding:8px 16px; border-bottom:1px solid #f2f2f2; box-sizing:border-box;">
                    <div style="width:36px; height:36px; border-radius:4px; overflow:hidden; background:#eee; flex-shrink:0; display:flex; align-items:center; justify-content:center;">${claimAvatar}</div>
                    <div style="min-width:0; flex:1; margin-left:10px; text-align:left;">
                        <div style="font-size:13px; color:#222; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${this._escapeHtml(claimName)}</div>
                        ${claimTime ? `<div style="font-size:10px; color:#aaa; margin-top:3px;">${this._escapeHtml(claimTime)}</div>` : ''}
                    </div>
                    <div style="font-size:14px; color:#222; font-variant-numeric:tabular-nums; margin-left:12px;">${Number.isFinite(claimAmount) ? claimAmount.toFixed(2) : '0.00'} 元</div>
                </div>
            `;
        }).join('');

        const html = `
            <div class="wechat-app" style="position: relative;">
                <div id="redpacket-detail-view" style="
                    position: absolute; top: 0; left: 0; width: 100%; height: 100%;
                    background-color: #fff; z-index: 10; display: flex; flex-direction: column;
                ">
                    <!-- 顶部红色弧形 -->
                    <div style="background: #e75a46; height: 60px; border-radius: 0 0 50% 50% / 0 0 20px 20px; position: relative;">
                        <button aria-label="关闭" class="wechat-back-btn" id="back-from-rp-detail" style="position:absolute; top:30px; right:12px; background:none; border:none; color:#fff; font-size:14px; cursor:pointer;">
                            <i class="fa-solid fa-xmark"></i>
                        </button>
                    </div>

                    <!-- 红包内容 -->
                    <div style="text-align: center; padding: 20px 16px 0;">
                        <div style="display:flex; align-items:center; justify-content:center; margin-bottom:6px;">
                            <div style="width:28px; height:28px; border-radius:50%; background:#ddd; margin-right:6px; display:flex; align-items:center; justify-content:center; overflow:hidden; font-size:14px;">
                                ${avatarHtml}
                            </div>
                            <span style="font-size:13px; color:#000;">${senderName}发出的红包</span>
                        </div>
                        <div style="font-size:11px; color:#999; margin-bottom:16px;">${message.wish || '恭喜发财，大吉大利'}</div>
                        <div style="margin-bottom:4px;">
                            <span style="font-size:28px; font-weight:bold; color:#c4884f;">${message.amount}</span>
                            <span style="font-size:12px; color:#c4884f; margin-left:2px;">元</span>
                        </div>
                        <div style="font-size:11px; color:#e6a158;">${redPacketStatusText}</div>
                    </div>
                    ${isGroupPacket ? `
                        <div style="height:8px; background:#f7f7f7; margin-top:24px; flex-shrink:0;"></div>
                        <div style="padding:12px 16px 9px; font-size:11px; color:#999; text-align:left; border-bottom:1px solid #f2f2f2; flex-shrink:0;">${groupClaimProgressText}</div>
                        <div style="flex:1; min-height:0; overflow-y:auto; background:#fff;">
                            ${groupClaimRowsHtml || '<div style="padding:32px 16px; text-align:center; color:#bbb; font-size:12px;">暂时还没有群成员领取</div>'}
                        </div>
                    ` : ''}
                </div>
            </div>
        `;

        this.app.phoneShell.setContent(html, 'wechat-redpacket-detail');

        const backBtn = document.getElementById('back-from-rp-detail');
        if (backBtn) backBtn.onclick = () => this.app.render();
    },

    _getTransferDetailPhoneTime(fallbackMessage = {}) {
        const timeManager = window.VirtualPhone?.timeManager;
        const phoneShell = this.app?.phoneShell;
        let current = null;
        try {
            const useRealTime = phoneShell?._shouldUseRealTimeForPhoneDisplay?.() === true;
            if (useRealTime && typeof timeManager?.getRealTime === 'function') {
                current = timeManager.getRealTime() || null;
            } else {
                timeManager?.clearCache?.();
                current = timeManager?.getCurrentStoryTime?.() || null;
            }
            const displayedTime = String(phoneShell?.getCurrentTime?.() || '').trim();
            if (current && displayedTime) current = { ...current, time: displayedTime };
        } catch (e) {
            console.warn('⚠️ [微信转账] 获取手机时间失败，使用消息时间兜底:', e);
        }

        const source = current?.date && current?.time ? current : fallbackMessage;
        const timestamp = Number(source?.timestamp);
        return {
            date: String(source?.date || fallbackMessage?.date || '').trim(),
            time: String(source?.time || fallbackMessage?.time || '').trim(),
            weekday: String(source?.weekday || fallbackMessage?.weekday || '').trim(),
            timestamp: Number.isFinite(timestamp) && timestamp > 0 ? timestamp : null
        };
    },

    _formatTransferDetailTime(timeData = {}, fallbackMessage = {}) {
        let date = String(timeData?.date || fallbackMessage?.date || '').trim();
        let time = String(timeData?.time || fallbackMessage?.time || '').trim();
        const timestamp = Number(timeData?.timestamp || fallbackMessage?.timestamp || 0);

        if ((!date || !time) && Number.isFinite(timestamp) && timestamp > 0) {
            if (!date) date = this._formatWechatDateFromTimestamp(timestamp);
            if (!time) time = this._formatWechatTimeFromTimestamp(timestamp);
        }

        const timeMatch = time.match(/(\d{1,2})[:：](\d{2})/);
        const normalizedTime = timeMatch
            ? `${timeMatch[1].padStart(2, '0')}:${timeMatch[2]}`
            : time;
        return [date, normalizedTime].filter(Boolean).join(' ') || '时间未知';
    },

    // 💰 打开转账详情界面
    openTransferDetail(messageId) {
        const chatId = this.app.currentChat?.id;
        if (!chatId) return;
        const messages = this.app.wechatData.getMessages(chatId);
        const message = messages.find(m => m.id === messageId);
        if (!message) return;

        const isMe = message.from === 'me' || message.from === this.app.wechatData.getUserInfo().name;
        const formattedAmount = parseFloat(message.amount || 0).toFixed(2);
        let resolvedStatus = String(message.status || '').trim();
        let resolvedMessage = message;
        let transferReceivedTime = message.transferReceivedTime || null;
        let transferRefundedTime = message.transferRefundedTime || null;
        
        // 对方发来的转账，如果还没被收款（用 status 记录），点击后存入钱包
        if (!isMe && resolvedStatus !== 'received' && resolvedStatus !== 'refunded') {
            transferReceivedTime = this._getTransferDetailPhoneTime(message);
            const updatedMessage = this.app.wechatData.updateMessageById(chatId, messageId, {
                status: 'received',
                transferReceivedTime
            });
            resolvedMessage = updatedMessage || resolvedMessage;
            resolvedStatus = String(updatedMessage?.status || 'received').trim();
            this.app.wechatData.updateWalletBalance(parseFloat(formattedAmount), null, {
                type: 'transfer',
                title: `转账收入-${String(message.from || this.app.currentChat?.name || '微信好友')}`,
                detail: String(message.desc || '微信转账'),
                source: 'wechat',
                chatId,
                counterparty: String(message.from || ''),
                messageId,
                referenceId: `wechat:transfer:receive:${messageId}`,
                date: transferReceivedTime.date,
                time: transferReceivedTime.time,
                weekday: transferReceivedTime.weekday,
                timestamp: transferReceivedTime.timestamp,
                realTimestamp: message.realTimestamp,
                fromMainChatTag: message.fromMainChatTag === true,
                tavernMessageIndex: message.tavernMessageIndex,
                batchId: message.batchId
            });
            this.app.wechatData.addMessage(chatId, {
                from: 'system',
                type: 'system',
                content: '你已收款'
            });
        }

        const isTransferRefunded = resolvedStatus === 'refunded';
        const isTransferReceived = resolvedStatus === 'received';
        if (isTransferReceived && !transferReceivedTime) {
            transferReceivedTime = this._getTransferDetailPhoneTime(message);
            resolvedMessage = this.app.wechatData.updateMessageById(chatId, messageId, {
                transferReceivedTime
            }) || resolvedMessage;
        } else if (isTransferRefunded && !transferRefundedTime) {
            transferRefundedTime = this._getTransferDetailPhoneTime(message);
            resolvedMessage = this.app.wechatData.updateMessageById(chatId, messageId, {
                transferRefundedTime
            }) || resolvedMessage;
        }

        const transferTimeStr = this._formatTransferDetailTime(message);
        const completionTime = isTransferRefunded ? transferRefundedTime : transferReceivedTime;
        const completionTimeStr = completionTime
            ? this._formatTransferDetailTime(completionTime, resolvedMessage)
            : '';
        const statusTitle = isTransferRefunded
            ? (isMe ? '转账已退回' : '你已退回该笔转账')
            : (isMe
                ? (isTransferReceived ? '对方已收款' : '待对方确认收款')
                : '你已收款，资金已存入零钱');
        const balanceLabel = isTransferRefunded
            ? (isMe ? '已退回零钱' : '未存入零钱')
            : '零钱余额';
        const receiveTimeLabel = isTransferRefunded ? '退回时间' : '收款时间';

        const html = `
            <div class="wechat-app" style="position: relative;">
                <div id="transfer-detail-view" style="
                    position: absolute; top: 0; left: 0; width: 100%; height: 100%;
                    background-color: #fff; z-index: 10; display: flex; flex-direction: column;
                ">
                    <!-- 顶部返回 -->
                    <div style="padding: 34px 12px 0;">
                        <div class="wechat-header-title" style="display:none;">转账详情</div>
                        <button aria-label="返回" class="wechat-back-btn" id="back-from-transfer-detail" style="background:none; border:none; color:#000; font-size:14px; cursor:pointer; padding:0;">
                            <i class="fa-solid fa-chevron-left"></i>
                        </button>
                    </div>

                    <!-- 主内容 -->
                    <div style="text-align:center; padding: 24px 16px 0;">
                        <!-- 绿色勾 -->
                        <div style="width:44px; height:44px; border-radius:50%; background:#07c160; margin:0 auto 12px; display:flex; align-items:center; justify-content:center;">
                            <i class="fa-solid fa-check" style="color:#fff; font-size:20px;"></i>
                        </div>
                        <div style="font-size:12px; color:#000; margin-bottom:10px;">${statusTitle}</div>
                        <div style="font-size:28px; font-weight:bold; color:#000; margin-bottom:4px;">¥ ${formattedAmount}</div>
                        <div style="font-size:11px; color:#07c160; margin-bottom:16px;">${balanceLabel}</div>
                    </div>

                    <!-- 时间信息 -->
                    <div style="margin: 0 16px; border-top:1px solid #f0f0f0; padding:10px 0;">
                        <div style="display:flex; justify-content:space-between; font-size:11px; color:#888; margin-bottom:6px;">
                            <span>转账时间</span><span>${this._escapeHtml(transferTimeStr)}</span>
                        </div>
                        ${completionTimeStr ? `
                            <div style="display:flex; justify-content:space-between; font-size:11px; color:#888;">
                                <span>${receiveTimeLabel}</span><span>${this._escapeHtml(completionTimeStr)}</span>
                            </div>
                        ` : ''}
                    </div>

                    <!-- 零钱通广告 -->
                    <div style="margin: 0 16px; border-top:1px solid #f0f0f0; padding:10px 0; display:flex; align-items:center;">
                        <div style="width:28px; height:28px; border-radius:50%; background:linear-gradient(135deg,#f7d86c,#e6b422); margin-right:8px; display:flex; align-items:center; justify-content:center; flex-shrink:0;">
                            <span style="font-size:12px;">💎</span>
                        </div>
                        <div style="flex:1; min-width:0;">
                            <div style="font-size:10px; color:#888;">零钱通 七日年化2.59%</div>
                            <div style="font-size:11px; color:#000;">转入零钱通 省心赚收益</div>
                        </div>
                        <button style="background:#07c160; color:#fff; border:none; border-radius:4px; padding:4px 12px; font-size:11px; cursor:pointer; flex-shrink:0;">转入</button>
                    </div>
                </div>
            </div>
        `;

        this.app.phoneShell.setContent(html, 'wechat-transfer-detail');

        const currentView = document.querySelector('.phone-view-current') || document;
        const backBtn = currentView.querySelector('#back-from-transfer-detail');
        if (backBtn) backBtn.onclick = () => this.app.render();
    },

    // 🔥 群聊设置页面（点击群聊头部标题进入）
    showGroupSettings(options = {}) {
        const chat = this.app.currentChat;
        if (!chat || chat.type !== 'group') return;
        const returnToChatList = options?.returnToChatList === true;
        const liveChat = this.app.wechatData.getChat(chat.id) || chat;
        let isGroupMutating = false;

        // 🔥 群成员数量 +1，因为用户自己也在群里（但不加入白名单）
        const memberCount = (liveChat.members?.length || 0) + 1;
        const userInfo = this.app.wechatData.getUserInfo();

        const html = `
        <div class="wechat-app">
            <div class="wechat-header">
                <div class="wechat-header-left">
                    <button aria-label="返回" class="wechat-back-btn" id="back-from-group-settings">
                        <i class="fa-solid fa-chevron-left"></i>
                    </button>
                </div>
                <div class="wechat-header-title">聊天信息(${memberCount})</div>
                <div class="wechat-header-right"></div>
            </div>

            <div class="wechat-content" style="background: #ededed;">
                <!-- 群头像区域 -->
                <div style="background: #fff; padding: 20px; margin-bottom: 10px;">
                    <div style="text-align: center; margin-bottom: 15px; color: #999; font-size: 13px;">
                        点击头像更换
                    </div>
                    <div id="group-avatar-preview" style="
                        width: 80px;
                        height: 80px;
                        border-radius: 10px;
                        background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
                        margin: 0 auto;
                        display: flex;
                        align-items: center;
                        justify-content: center;
                        font-size: 40px;
                        cursor: pointer;
                        overflow: hidden;
                    ">${this.app.renderAvatar(chat.avatar, '👥', chat.name)}</div>
                    <input type="file" id="group-avatar-upload" accept="image/png, image/jpeg, image/gif, image/webp, image/*" style="display: none;">
                </div>

                <!-- 群名称 -->
                <div style="background: #fff; padding: 15px 20px; margin-bottom: 10px;">
                    <div style="color: #999; font-size: 13px; margin-bottom: 8px;">群名称</div>
                    <input type="text" id="group-name-input" value="${liveChat.name}"
                           placeholder="设置群名称" style="
                        width: 100%;
                        padding: 10px;
                        border: 1px solid #e5e5e5;
                        border-radius: 6px;
                        font-size: 15px;
                        box-sizing: border-box;
                    ">
                </div>

                <!-- 群成员列表 -->
                <div style="background: #fff; padding: 15px 20px; margin-bottom: 10px;">
                    <div style="color: #999; font-size: 13px; margin-bottom: 12px;">群成员(${memberCount}人)</div>
                    <div id="group-members-grid" style="display: flex; flex-wrap: wrap; gap: 10px;">
                        ${(liveChat.members || []).map(member => {
            const contact = this.app.wechatData.getContactByName(member);
            const avatar = contact?.avatar || '👤';
            const memberToken = this._encodeDataToken(member);
            const memberLabel = this._escapeHtml(member);
            return `
                                <div class="group-member-item" data-member="${memberToken}" style="text-align: center; width: 50px; position: relative;">
                                    <div style="
                                        width: 44px;
                                        height: 44px;
                                        border-radius: 6px;
                                        background: #f0f0f0;
                                        display: flex;
                                        align-items: center;
                                        justify-content: center;
                                        font-size: 22px;
                                        overflow: hidden;
                                        margin: 0 auto 4px;
                                    ">${this.app.renderAvatar(avatar, '👤', member)}</div>
                                    <div style="font-size: 10px; color: #666; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${memberLabel}</div>
                                    <button aria-label="缩小" class="remove-member-btn" data-member="${memberToken}" style="
                                        position: absolute;
                                        top: -4px;
                                        right: 0;
                                        width: 16px;
                                        height: 16px;
                                        border-radius: 50%;
                                        background: #ff3b30;
                                        color: #fff;
                                        border: none;
                                        font-size: 10px;
                                        cursor: pointer;
                                        display: flex;
                                        align-items: center;
                                        justify-content: center;
                                    "><i class="fa-solid fa-minus" style="font-size: 8px;"></i></button>
                                </div>
                            `;
        }).join('')}
                        <!-- 添加成员按钮 -->
                        <div id="add-member-btn" style="text-align: center; width: 50px; cursor: pointer;">
                            <div style="
                                width: 44px;
                                height: 44px;
                                border-radius: 6px;
                                background: #fff;
                                border: 1px dashed #ccc;
                                display: flex;
                                align-items: center;
                                justify-content: center;
                                font-size: 18px;
                                color: #ccc;
                                margin: 0 auto 4px;
                            "><i class="fa-solid fa-plus"></i></div>
                            <div style="font-size: 10px; color: #999;">添加</div>
                        </div>
                    </div>
                </div>

                <!-- 保存按钮 -->
                <div style="padding: 20px;">
                    <button id="save-group-settings" style="
                        width: 100%;
                        padding: 12px;
                        background: transparent;
                        color: #576b95;
                        border: 1px solid #576b95;
                        border-radius: 6px;
                        font-size: 15px;
                        cursor: pointer;
                    ">保存</button>
                </div>
            </div>
        </div>
    `;

        this.app.phoneShell.setContent(html, `wechat-group-settings-${liveChat.id}`);

        // 🔥 临时存储
        let newAvatar = null;
        const originalName = liveChat.name;
        const currentView = document.querySelector('.phone-view-current') || document;
        const query = (selector) => currentView.querySelector(selector);

        // 返回按钮
        query('#back-from-group-settings')?.addEventListener('click', () => {
            if (returnToChatList) {
                this.app.currentChat = null;
                this.app.currentView = 'chats';
            }
            this.app.render();
        });

        // 点击头像区域
        query('#group-avatar-preview')?.addEventListener('click', () => {
            query('#group-avatar-upload')?.click();
        });

        // 上传头像
        query('#group-avatar-upload')?.addEventListener('change', async (e) => {
            const file = e.target.files[0];
            if (file) {
                if (file.size > 5 * 1024 * 1024) {
                    this.app.phoneShell.showNotification('提示', '图片太大，请选择小于5MB的图片', '⚠️');
                    return;
                }

                // 本地预览（不写入持久数据）
                const reader = new FileReader();
                reader.onload = (e) => {
                    const preview = query('#group-avatar-preview');
                    if (preview) preview.innerHTML = `<img src="${e.target.result}" style="width:100%;height:100%;object-fit:cover;">`;
                };
                reader.readAsDataURL(file);

                // 上传到服务器
                try {
                    this.app.phoneShell.showNotification('处理中', '正在上传群头像...', '⏳');
                    newAvatar = await window.VirtualPhone?.imageManager?.uploadBlob?.(file, 'group_avatar');
                    if (!newAvatar) throw new Error('图片上传管理器未初始化');
                    this.app.phoneShell.showNotification('成功', '群头像已上传', '✅');
                } catch (err) {
                    console.warn('群头像上传失败:', err);
                    this.app.phoneShell.showNotification('上传失败', err?.message || '群头像上传失败', '❌');
                }
            }
        });

        // 🔥 移除成员按钮
        currentView.querySelectorAll('.remove-member-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                if (isGroupMutating) return;
                const memberName = this._decodeDataToken(btn.dataset.member);
                if (!memberName) return;
                isGroupMutating = true;

                if (!liveChat.members || liveChat.members.length <= 2) {
                    this.app.phoneShell.showNotification('提示', '群聊至少需要2人', '⚠️');
                    isGroupMutating = false;
                    return;
                }

                // 从成员列表移除
                liveChat.members = liveChat.members.filter(m => m !== memberName);

                // 🔥 同步更新 wechatData 中的聊天数据
                const dataChat = this.app.wechatData.getChat(liveChat.id);
                if (dataChat) {
                    dataChat.members = liveChat.members;
                    this.app.currentChat = dataChat;
                }

                // 添加系统消息
                this.app.wechatData.addMessage(liveChat.id, {
                    type: 'system',
                    from: 'system',
                    content: `"${memberName}" 被移出了群聊`
                });

                // 刷新页面
                setTimeout(() => this.showGroupSettings({ returnToChatList }), 300);
            });
        });

        // 🔥 添加成员按钮
        query('#add-member-btn')?.addEventListener('click', () => {
            this.showAddMemberDialog(liveChat, { returnToChatList });
        });

        // 保存按钮
        query('#save-group-settings')?.addEventListener('click', () => {
            const newName = query('#group-name-input')?.value?.trim() || '';

            // 🔥 如果群名改变，添加系统消息
            if (newName && newName !== originalName) {
                liveChat.name = newName;
                this.app.wechatData.addMessage(liveChat.id, {
                    type: 'system',
                    from: 'system',
                    content: `群名已改为"${newName}"`
                });
            }

            if (newAvatar) {
                const oldAvatar = String(liveChat.avatar || '').trim();
                liveChat.avatar = newAvatar;
                if (oldAvatar && oldAvatar !== newAvatar) {
                    const cleanupTask = window.VirtualPhone?.imageManager?.deleteManagedBackgroundByPath?.(oldAvatar, { quiet: true, skipIfReferenced: true });
                    cleanupTask?.catch?.(() => { });
                }
            }

            // 保存数据
            this.app.wechatData.saveData();

            if (returnToChatList) {
                this.app.currentChat = null;
                this.app.currentView = 'chats';
            }
            this.app.render();
        });
    },

    // 🔥 添加群成员弹窗
    showAddMemberDialog(chat, options = {}) {
        const returnToChatList = options?.returnToChatList === true;
        let isAddingMember = false;
        // 获取所有联系人（排除已在群里的）
        const contacts = this.app.wechatData.getContacts();
        const existingMembers = chat.members || [];
        const availableContacts = contacts.filter(c => !existingMembers.includes(c.name));

        const html = `
        <div class="wechat-app">
            <div class="wechat-header">
                <div class="wechat-header-left">
                    <button aria-label="返回" class="wechat-back-btn" id="back-from-add-member">
                        <i class="fa-solid fa-chevron-left"></i>
                    </button>
                </div>
                <div class="wechat-header-title">添加群成员</div>
                <div class="wechat-header-right"></div>
            </div>

            <div class="wechat-content" style="background: #ededed;">
                <div style="background: #fff; padding: 12px 15px; margin-bottom: 8px; border-bottom: 0.5px solid #f0f0f0;">
                    <div style="font-size: 12px; color: #999; margin-bottom: 8px;">手动添加（可添加非好友）</div>
                    <div style="display: flex; gap: 8px;">
                        <input id="manual-member-input" type="text" placeholder="输入成员名字" style="
                            flex: 1;
                            min-width: 0;
                            padding: 8px 10px;
                            border: 1px solid #e5e5e5;
                            border-radius: 6px;
                            font-size: 13px;
                            outline: none;
                            box-sizing: border-box;
                        ">
                        <button id="manual-member-add-btn" style="
                            padding: 8px 12px;
                            border: 1px solid #d9d9d9;
                            background: #fff;
                            color: #333;
                            border-radius: 6px;
                            font-size: 12px;
                            cursor: pointer;
                            flex-shrink: 0;
                        ">添加</button>
                    </div>
                </div>

                ${availableContacts.length > 0 ? `
                    <div style="background: #fff; padding: 10px 0;">
                        ${availableContacts.map(contact => `
                            <div class="add-member-item" data-name="${this._encodeDataToken(contact.name)}" style="
                                display: flex;
                                align-items: center;
                                padding: 10px 15px;
                                cursor: pointer;
                                border-bottom: 0.5px solid #f0f0f0;
                            ">
                                <div style="
                                    width: 40px;
                                    height: 40px;
                                    border-radius: 6px;
                                    background: #f0f0f0;
                                    display: flex;
                                    align-items: center;
                                    justify-content: center;
                                    font-size: 20px;
                                    margin-right: 12px;
                                    overflow: hidden;
                                ">${this.app.renderAvatar(contact.avatar, '👤', contact.name)}</div>
                                <div style="flex: 1;">
                                    <div style="font-size: 15px; color: #000;">${contact.name}</div>
                                </div>
                                <i class="fa-solid fa-plus" style="color: #07c160; font-size: 16px;"></i>
                            </div>
                        `).join('')}
                    </div>
                ` : `
                    <div style="text-align: center; padding: 40px; color: #999;">
                        没有可添加的联系人
                    </div>
                `}
            </div>
        </div>
    `;

        this.app.phoneShell.setContent(html, `wechat-add-member-${chat.id}`);
        const currentView = document.querySelector('.phone-view-current') || document;
        const query = (selector) => currentView.querySelector(selector);

        // 返回按钮
        query('#back-from-add-member')?.addEventListener('click', () => {
            this.showGroupSettings({ returnToChatList });
        });

        const addMemberByName = (rawName) => {
            if (isAddingMember) return;
            const memberName = String(rawName || '').trim();
            if (!memberName) return;
            isAddingMember = true;

            const exists = (chat.members || []).some(m => String(m || '').trim() === memberName);
            if (exists) {
                this.app.phoneShell.showNotification('提示', '该成员已在群里', '⚠️');
                isAddingMember = false;
                return;
            }

            if (!chat.members) chat.members = [];
            chat.members.push(memberName);

            const dataChat = this.app.wechatData.getChat(chat.id);
            if (dataChat) {
                if (!dataChat.members) dataChat.members = [];
                dataChat.members = chat.members;
                this.app.currentChat = dataChat;
            }

            this.app.wechatData.addMessage(chat.id, {
                type: 'system',
                from: 'system',
                content: `"${memberName}" 加入了群聊`
            });
            setTimeout(() => this.showGroupSettings({ returnToChatList }), 220);
        };

        query('#manual-member-add-btn')?.addEventListener('click', () => {
            const input = query('#manual-member-input');
            addMemberByName(input?.value || '');
        });

        query('#manual-member-input')?.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                e.preventDefault();
                addMemberByName(e.currentTarget.value || '');
            }
        });

        // 点击添加成员
        currentView.querySelectorAll('.add-member-item').forEach(item => {
            item.addEventListener('click', () => {
                addMemberByName(this._decodeDataToken(item.dataset.name));
            });
        });
    },

    _encodeDataToken(value) {
        return encodeURIComponent(String(value || ''));
    },

    _decodeDataToken(value) {
        try {
            return decodeURIComponent(String(value || ''));
        } catch (_) {
            return String(value || '');
        }
    },

    _escapeHtml(text) {
        const div = document.createElement('div');
        div.textContent = String(text ?? '');
        return div.innerHTML;
    },

    _decodeHtmlEntities(text) {
        const div = document.createElement('div');
        div.innerHTML = String(text ?? '');
        return div.textContent || '';
    },

    _resolveCallTTSContent(text, callType = 'voice') {
        let raw = this._stripCallSpeechPrefix(this._decodeHtmlEntities(text));
        if (callType === 'video') {
            // 视频通话：只读对白，跳过括号内的画面描写（支持中英文括号）
            let prev = '';
            while (raw !== prev) {
                prev = raw;
                raw = raw.replace(/（[^（）]*）|\([^()]*\)/g, ' ');
            }
            raw = raw.replace(/\s+/g, ' ').trim();
        }
        return raw;
    },

    _resolveCallBubbleSenderName(bubble = null) {
        const normalizeName = (value) => String(value || '').replace(/\s+/g, ' ').trim();
        if (!bubble) return normalizeName(this.app?.currentChat?.name || '对方') || '对方';

        let senderName = normalizeName(this._decodeHtmlEntities(bubble.dataset?.sender || ''));
        if (senderName) return senderName;

        const row = bubble.closest('.call-msg-row');
        const senderLabel = row?.querySelector('.call-msg-sender-label') || bubble.parentElement?.querySelector('.call-msg-sender-label');
        senderName = normalizeName(senderLabel?.textContent || senderLabel?.innerText || '');
        if (senderName) return senderName;

        return normalizeName(this.app?.currentChat?.name || '对方') || '对方';
    },

    // 停止微信通话的TTS播放
    stopWechatCallTTS() {
        this.currentTtsRound = null; // 打断任何正在进行的队列
        if (this.audioPlayer) {
            this.audioPlayer.pause();
            this.audioPlayer.src = '';
        }
        if (this.currentPlayingCallMsgId) {
            const prevBubble = document.getElementById(this.currentPlayingCallMsgId);
            if (prevBubble) prevBubble.classList.remove('voice-playing');
            this.currentPlayingCallMsgId = null;
        }
    },

    // 播放微信通话的TTS
    async playWechatCallTTS(text, bubble) {
        const storage = window.VirtualPhone?.storage;
        const ttsManager = window.VirtualPhone?.ttsManager;
        if (!storage) return;
        // 对方必须使用绑定音色；自己的语音优先使用个人资料中的专属配置。
        const userVoice = this._resolveWechatUserVoice();
        let finalVoice = userVoice.voice;
        let finalProvider = userVoice.provider;
        const row = bubble?.closest?.('.call-msg-row');
        const isMe = !!(bubble && !bubble.classList.contains('wechat-call-ai-bubble')) ||
            (row && String(row.style?.justifyContent || '').trim() === 'flex-end');
        
        if (!isMe) {
            // 通话中对方说话，优先使用气泡绑定的发送者，再回退到发送者标签
            const senderName = this._resolveCallBubbleSenderName(bubble);
            if (senderName) {
                const { voice, provider } = this._resolveWechatBoundVoiceByName(senderName, { allowGenderFallback: true });
                if (voice) {
                    finalVoice = voice;
                    finalProvider = provider || finalProvider;
                    this._clearMissingBoundVoiceWarn(senderName, { scene: 'call' });
                } else {
                    // 未绑定音色且兜底音色也未配置时，跳过当前语音的生成
                    this._notifyMissingBoundVoiceOnce(senderName, { scene: 'call' });
                    return; 
                }
            }
        }
        const voice = finalVoice;
        const provider = finalProvider;

        if (!ttsManager) return;

        try {
            // 停止上一个
            if (this.currentPlayingCallMsgId) {
                const prevBubble = document.getElementById(this.currentPlayingCallMsgId);
                if (prevBubble) prevBubble.classList.remove('voice-playing');
            }

            const blobUrl = await ttsManager.requestTTS(text, { provider: provider || undefined, voice: voice || undefined });

            this.audioPlayer.src = blobUrl;
            this.currentPlayingCallMsgId = bubble ? bubble.id : null;
            if (bubble) bubble.classList.add('voice-playing');

            await new Promise((resolve, reject) => {
                this.audioPlayer.onended = () => {
                    if (bubble) bubble.classList.remove('voice-playing');
                    URL.revokeObjectURL(blobUrl);
                    this.currentPlayingCallMsgId = null;
                    resolve();
                };
                this.audioPlayer.onerror = (e) => {
                    if (bubble) bubble.classList.remove('voice-playing');
                    URL.revokeObjectURL(blobUrl);
                    this.currentPlayingCallMsgId = null;
                    resolve(); // 容错继续下一个
                };
                this.audioPlayer.play().catch(() => resolve());
            });
        } catch (error) {
            console.error('Call TTS Error:', error);
            if (bubble) bubble.classList.remove('voice-playing');
        }
    },

    // 绑定微信通话气泡点击连播事件
    bindCallBubbleClickEvents(messagesDiv) {
        if (!messagesDiv || messagesDiv._callEventBound) return;
        messagesDiv._callEventBound = true;
        messagesDiv.addEventListener('click', async (e) => {
            const bubble = e.target.closest('.wechat-call-ai-bubble');
            if (!bubble) return;
            
            // 🔥 如果正在编辑文本，或者刚刚结束长按，禁止触发语音播报
            if (bubble.dataset.isEditing === "true" || bubble.dataset.suppressClick === "true") return;

            // 再次点击正在播放的气泡 -> 停止播放并中断当前序列
            if (this.currentPlayingCallMsgId === bubble.id && !this.audioPlayer.paused) {
                this.stopWechatCallTTS();
                return;
            }

            const roundId = bubble.dataset.roundId;
            this.currentTtsRound = 'manual_' + Date.now(); // 生成新手工队列标记，打断旧队列
            const currentManualRound = this.currentTtsRound;

            const allBubbles = Array.from(messagesDiv.querySelectorAll(`.wechat-call-ai-bubble[data-round-id="${roundId}"]`));
            const startIndex = allBubbles.indexOf(bubble);
            if (startIndex !== -1) {
                for (let i = startIndex; i < allBubbles.length; i++) {
                    if (this.currentTtsRound !== currentManualRound) break; // 中途被打断
                    const b = allBubbles[i];
                    const ttsText = this._resolveCallTTSContent(b.dataset.text, b.dataset.callType || 'voice');
                    if (!ttsText) continue;
                    await this.playWechatCallTTS(ttsText, b);
                }
            }
        });
    },

    // 🔥 智能滚动：只有用户在底部附近时才自动滚动
    scrollToBottomIfNeeded(force = false) {
        const messagesDiv = document.getElementById('chat-messages');
        if (!messagesDiv) return;
        /* [R25-O2] 「首次加载所以贴底」不再是无条件的：本会话本次进入已经按台账
         *   落到位（exact）时，这条强制滚动是**第二名裁判**，必须让位。
         *   只让 exact 这一档：absent / bottom 仍然贴底（那两种的更正确结果就是底部）。 */
        if (force) {
            const cid = String(this.app?.currentChat?.id || '');
            const restored = String(this._scrollMemoryRestoredChatId || '');
            if (cid && cid === restored) return;
        }

        // 计算用户是否在底部附近（距离底部100px以内）
        const isNearBottom = messagesDiv.scrollHeight - messagesDiv.scrollTop - messagesDiv.clientHeight < 100;

        // 强制滚动（首次加载）或用户在底部附近时才滚动
        if (force || isNearBottom) {
            messagesDiv.scrollTop = messagesDiv.scrollHeight;
        }
    },

    // 🔥 新增：绑定通话界面中的气泡长按（编辑/删除）事件
    bindCallMessageLongPressEvents(messagesDiv, chatMessages) {
        if (!messagesDiv || messagesDiv._callLongPressBound) return;
        messagesDiv._callLongPressBound = true;

        let pressTimer;
        let touchStartTarget = null;

        const showMenu = (bubbleEl, index) => {
            // 先移除已有的菜单
            document.querySelectorAll('.call-action-menu').forEach(m => m.remove());

            const isRight = bubbleEl.parentElement.style.justifyContent === 'flex-end';

            const menuEl = document.createElement('div');
            menuEl.className = 'call-action-menu';
            menuEl.style.cssText = `
                position: absolute;
                top: -36px;
                ${isRight ? 'right: 0;' : 'left: 0;'}
                z-index: 1000;
                display: flex;
                background:var(--rp34-js-surface, rgba(255,255,255,0.95));
                backdrop-filter: blur(8px);
                -webkit-backdrop-filter: blur(8px);
                border-radius: 6px;
                overflow: hidden;
                box-shadow: 0 2px 8px rgba(0,0,0,0.15);
                white-space: nowrap;
            `;
            menuEl.innerHTML = `
                <button class="call-action-btn" data-action="edit" style="background:transparent;color:#333;border:none;border-right:1px solid #eee;padding:6px 12px;font-size:12px;cursor:pointer;">编辑</button>
                <button class="call-action-btn" data-action="delete" style="background:transparent;color:#ff3b30;border:none;padding:6px 12px;font-size:12px;cursor:pointer;">删除</button>
            `;

            bubbleEl.appendChild(menuEl);

            menuEl.querySelectorAll('.call-action-btn').forEach(btn => {
                btn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    const action = btn.dataset.action;
                    menuEl.remove();

                    if (action === 'delete') {
                        // 隐藏气泡并打上删除标记
                        bubbleEl.closest('.call-msg-row').style.display = 'none';
                        chatMessages[index].isDeleted = true;
                    } else if (action === 'edit') {
                        const originalText = chatMessages[index].text;
                        const isMe = chatMessages[index].from === 'me';
                        this._setMessageInlineEditMode(true, this.app.currentChat?.id);
                        
                        // 🔥 修复1：记录原宽度，并在编辑时强行撑满气泡（不超过 max-width 75% 的限制）
                        const originalWidth = bubbleEl.style.width;
                        bubbleEl.style.width = '100%';
                        bubbleEl.style.minWidth = '140px'; 
                        
                        // 🔥 修复2：移除 textarea 的固定 min-width，改为高度自适应 (overflow-y:auto)
                        bubbleEl.innerHTML = `
                            <textarea class="call-inline-edit" style="width:100%; height:auto; min-height:40px; max-height:120px; padding:6px; border:none; border-radius:6px; font-size:13px; resize:none; background:${isMe ? 'rgba(255,255,255,0.6)' : 'rgba(0,0,0,0.05)'}; color:#000; outline:none; box-sizing:border-box; font-family:inherit; overflow-y:auto;">${originalText}</textarea>
                            <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:6px;">
                                <button class="call-edit-cancel" style="padding:4px 10px;font-size:11px;border:none;border-radius:4px;background:rgba(0,0,0,0.1);color:#333;cursor:pointer;">取消</button>
                                <button class="call-edit-save" style="padding:4px 10px;font-size:11px;border:none;border-radius:4px;background:#07c160;color:#fff;cursor:pointer;">保存</button>
                            </div>
                        `;
                        
                        const textarea = bubbleEl.querySelector('.call-inline-edit');
                        textarea.focus();

                        // 🔥 修复3：加入文本框高度动态自适应逻辑
                        const adjustHeight = () => {
                            textarea.style.height = '40px'; // 先重置，才能往下缩
                            textarea.style.height = Math.min(textarea.scrollHeight, 120) + 'px';
                        };
                        textarea.addEventListener('input', adjustHeight);
                        setTimeout(adjustHeight, 10); // 初始化时调一次高度
                        
                        // 🛡️ 核心护盾：阻止键盘和输入事件冒泡给酒馆，防止 AutoComplete 插件报错崩溃
                        textarea.addEventListener('input', (ev) => ev.stopPropagation());
                        textarea.addEventListener('keydown', (ev) => ev.stopPropagation());
                        textarea.addEventListener('keyup', (ev) => ev.stopPropagation());
                        textarea.addEventListener('focus', (ev) => ev.stopPropagation());
                        textarea.addEventListener('blur', (ev) => ev.stopPropagation());
                        
                        // 标记处于编辑状态，防止点击触发语音播报
                        bubbleEl.dataset.isEditing = "true";

                        bubbleEl.querySelector('.call-edit-cancel').onclick = (ev) => {
                            ev.stopPropagation();
                            // 🔥 恢复气泡原来的宽度
                            bubbleEl.style.width = originalWidth;
                            bubbleEl.style.minWidth = '';
                            bubbleEl.innerHTML = this._escapeHtml(chatMessages[index].text);
                            delete bubbleEl.dataset.isEditing;
                            this._setMessageInlineEditMode(false, this.app.currentChat?.id);
                        };

                        bubbleEl.querySelector('.call-edit-save').onclick = (ev) => {
                            ev.stopPropagation();
                            const newText = textarea.value.trim();
                            // 🔥 恢复气泡原来的宽度
                            bubbleEl.style.width = originalWidth;
                            bubbleEl.style.minWidth = '';
                            
                            if (newText) {
                                chatMessages[index].text = newText;
                                bubbleEl.innerHTML = this._escapeHtml(newText);
                                // 同步更新 TTS 朗读的文本
                                if(bubbleEl.classList.contains('wechat-call-ai-bubble')) {
                                    bubbleEl.dataset.text = newText;
                                }
                            } else {
                                bubbleEl.innerHTML = this._escapeHtml(chatMessages[index].text);
                            }
                            delete bubbleEl.dataset.isEditing;
                            this._setMessageInlineEditMode(false, this.app.currentChat?.id);
                        };
                    }
                });
            });

            // 点击其他区域自动关闭菜单
            setTimeout(() => {
                document.addEventListener('click', function closeMenu(e) {
                    if (!menuEl.contains(e.target)) {
                        menuEl.remove();
                        document.removeEventListener('click', closeMenu);
                    }
                }, { once: true });
            }, 100);
        };

        const handleStart = (e) => {
            const bubble = e.target.closest('.call-msg-bubble');
            if (!bubble || bubble.dataset.isEditing === "true") return;
            touchStartTarget = bubble;
            
            pressTimer = setTimeout(() => {
                const idx = parseInt(bubble.dataset.msgIdx, 10);
                if (!isNaN(idx)) {
                    showMenu(bubble, idx);
                    // 标记压制点击，防止长按松开时触发TTS
                    bubble.dataset.suppressClick = "true";
                    setTimeout(() => delete bubble.dataset.suppressClick, 400); 
                }
            }, 500);
        };

        const handleEnd = () => { clearTimeout(pressTimer); touchStartTarget = null; };

        messagesDiv.addEventListener('touchstart', handleStart, { passive: true });
        messagesDiv.addEventListener('touchend', handleEnd);
        messagesDiv.addEventListener('touchmove', handleEnd);
        
        // 兼容 PC 端右键和长按
        messagesDiv.addEventListener('mousedown', (e) => {
            if(e.button === 2) { // 右键
                e.preventDefault();
                const bubble = e.target.closest('.call-msg-bubble');
                if (bubble && bubble.dataset.isEditing !== "true") {
                    const idx = parseInt(bubble.dataset.msgIdx, 10);
                    if (!isNaN(idx)) showMenu(bubble, idx);
                }
            } else {
                handleStart(e);
            }
        });
        messagesDiv.addEventListener('mouseup', handleEnd);
        messagesDiv.addEventListener('mouseleave', handleEnd);
        messagesDiv.addEventListener('contextmenu', e => {
            if(e.target.closest('.call-msg-bubble')) e.preventDefault();
        });
    },
};
