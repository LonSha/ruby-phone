/* ================================================================
 * R27-O16 微信媒体/表情/生图渲染内核（从 chat-view.js 抽出）
 *
 * 从 apps/wechat/chat-view.js 整段搬出（4632–6978，85 个方法），
 * 逐字节未改；唯一改动是每个方法结束行 `    }` 后加 `,`（对象字面量属性分隔，语法形态差异不是改代码）。
 * 可裸搬的依据：本文件方法体不引用 chat-view.js 的模块作用域局部名（仅 6 个常量，见 R27-O16 台账），
 *   其余自由名全是 import / 全局 / this.* / 方法内局部；以原型混入回归，this 仍绑定 ChatView 实例。
 * ================================================================ */
import { captureSessionToken, guardSessionWrite } from '../../config/session-gate.js';
import { invalidateOwner, captureWriteCheck } from '../../config/redraw-generation.js';
import { detectImageMime, resolveImageMime } from '../../config/image-mime.js';
import { replacePhoneInlineEmojiTokens } from '../../config/phone-emoji.js';

export const chatMediaCore = {
    getTwemojiUrl(emoji) {
        if (!emoji) return '';
        const codePoints = Array.from(String(emoji))
            .map(ch => ch.codePointAt(0).toString(16).toLowerCase())
            .filter(cp => cp !== 'fe0f');
        return `https://cdn.jsdelivr.net/gh/twitter/twemoji@14.0.2/assets/svg/${codePoints.join('-')}.svg`;
    },

    _getSiliconflowImageConfig() {
        const storage = window.VirtualPhone?.storage || this.app?.storage;
        const apiKey = String(storage?.get('siliconflow_api_key') || '').trim();
        const model = String(storage?.get('image_generation_model') || '').trim() || 'Kwai-Kolors/Kolors';
        const width = Math.max(64, Math.min(2048, Number(storage?.get('phone-image-wechat-width') || 512) || 512));
        const height = Math.max(64, Math.min(2048, Number(storage?.get('phone-image-wechat-height') || 512) || 512));

        return {
            apiKey,
            model,
            endpoint: 'https://api.siliconflow.cn/v1/images/generations',
            imageSize: `${Math.round(width)}x${Math.round(height)}`,
            batchSize: 1,
            numInferenceSteps: 16,
            guidanceScale: 6.5,
            positivePromptSuffix: '二次元插画风, 非真人, 非照片, 非写实, 动漫感, 赛璐璐上色, 游戏CG质感, 杰作, 高质量, 细节清晰, 构图完整, 光线自然, 色彩干净, 单主体突出, 适合手机聊天展示',
            characterPositivePromptSuffix: '人物性别特征明确, 不要中性化, 主体明确, 面部与肢体自然',
            scenePositivePromptSuffix: '纯场景构图, 纯物体特写或空镜画面, 画面中不要出现人物, 不要出现角色, 不要出现路人, 不要出现人形轮廓, 不要出现手脚或身体局部',
            negativePrompt: '真人, 写实, 摄影感, 照片感, 低质量, 最差质量, 模糊, 锯齿, JPEG压缩痕迹, 多余肢体, 畸形手指, 五官错位, 性别模糊, 中性外观, 文本, 水印, 签名, 用户名',
            noPeopleNegativePrompt: '人物, 人类, 角色, 路人, 肖像, 半身像, 全身像, 人脸, 头部特写, 手, 手臂, 腿, 脚, 身体局部, 拟人化角色'
        };
    },

    _buildSiliconflowPrompt(rawPrompt, positivePromptSuffix = '') {
        const prompt = String(rawPrompt || '').trim();
        const suffix = String(positivePromptSuffix || '').trim();
        if (!prompt) return suffix;
        if (!suffix) return prompt;
        return `${prompt}，${suffix}`;
    },

    _promptLikelyNeedsCharacter(rawPrompt) {
        const prompt = String(rawPrompt || '').trim();
        if (!prompt) return false;

        const humanIndicators = [
            '人物', '角色', '人像', '肖像', '少年', '少女', '男生', '女生', '男人', '女人', '男孩', '女孩',
            '帅哥', '美女', '男主', '女主', '主角', '偶像', '主播', '老师', '同学', '妈妈', '爸爸', '情侣',
            'coser', '模特', '骑士', '公主', '王子', '精灵', '猫娘', '狐娘', '兽耳', '女仆', '拟人',
            'character', 'person', 'people', 'girl', 'boy', 'man', 'woman', 'portrait', 'human'
        ];

        return humanIndicators.some(token => prompt.toLowerCase().includes(token.toLowerCase()));
    },

    _buildSiliconflowNegativePrompt(rawPrompt, baseNegativePrompt = '', noPeopleNegativePrompt = '') {
        const negatives = [
            String(baseNegativePrompt || '').trim()
        ];

        if (!this._promptLikelyNeedsCharacter(rawPrompt)) {
            negatives.push(String(noPeopleNegativePrompt || '').trim());
        }

        return negatives.filter(Boolean).join(', ');
    },

    _buildSiliconflowPositivePrompt(rawPrompt, config = {}) {
        const prompt = String(rawPrompt || '').trim();
        const parts = [
            prompt,
            String(config.positivePromptSuffix || '').trim()
        ];

        if (this._promptLikelyNeedsCharacter(prompt)) {
            parts.push(String(config.characterPositivePromptSuffix || '').trim());
        } else {
            parts.push(String(config.scenePositivePromptSuffix || '').trim());
        }

        return parts.filter(Boolean).join('，');
    },

    _getVisibleChatMessagesContainer(chatId = null) {
        const targetChatId = String(chatId || '').trim();
        const activeChatId = String(this.app.currentChat?.id || '').trim();
        if (targetChatId && activeChatId && activeChatId !== targetChatId) return null;

        const currentView = this.getCurrentWechatView ? this.getCurrentWechatView() : null;
        const escapedChatId = this._escapeCssIdentifier(targetChatId);
        const selector = targetChatId
            ? `#chat-messages[data-chat-id="${escapedChatId}"]`
            : '#chat-messages';
        return currentView?.querySelector?.(selector)
            || document.querySelector(`.phone-view-current ${selector}`)
            || currentView?.querySelector?.('#chat-messages')
            || document.querySelector('.phone-view-current #chat-messages')
            || document.getElementById('chat-messages');
    },

    _getCurrentChatRoom(chatId = null) {
        const targetChatId = String(chatId || this.app.currentChat?.id || '').trim();
        const currentView = this.getCurrentWechatView ? this.getCurrentWechatView() : null;
        if (targetChatId) {
            const selector = `.chat-room[data-chat-id="${this._escapeCssIdentifier(targetChatId)}"]`;
            const matched = currentView?.querySelector?.(selector)
                || document.querySelector(`.phone-view-current ${selector}`);
            if (matched) return matched;
        }
        return currentView?.querySelector?.('.chat-room')
            || document.querySelector('.phone-view-current .chat-room')
            || document.querySelector('.chat-room');
    },

    _escapeCssIdentifier(value) {
        const text = String(value || '');
        if (typeof CSS !== 'undefined' && typeof CSS.escape === 'function') {
            return CSS.escape(text);
        }
        return text.replace(/["\\]/g, '\\$&');
    },

    _refreshVisibleChatMessages(chatId) {
        const activeChatId = String(this.app.currentChat?.id || '').trim();
        const targetChatId = String(chatId || '').trim();
        if (!activeChatId || !targetChatId || activeChatId !== targetChatId) return;

        const messages = this.app.wechatData.getMessages(targetChatId);
        const userInfo = this.app.wechatData.getUserInfo();
        this.smartUpdateMessages(messages, userInfo, { chatId: targetChatId });
    },

    _toggleImagePromptCard(cardEl, showBack) {
        if (!cardEl) return;
        const front = cardEl.querySelector('.message-image-prompt-front-panel');
        const back = cardEl.querySelector('.message-image-prompt-back-panel');
        if (!front || !back) return;
        front.style.display = showBack ? 'none' : 'block';
        back.style.display = showBack ? 'block' : 'none';
    },

    _buildImagePromptEditPatch(message = {}, descriptionValue = '', promptValue = '') {
        const prompt = String(promptValue || '').trim();
        if (!prompt) return null;

        const description = String(descriptionValue || '').trim() || prompt;
        return {
            imageDescription: description,
            imagePrompt: prompt,
            content: prompt,
            imageGenStatus: String(message?.generatedImageUrl || '').trim() ? 'done' : 'idle',
            imageGenerationRuntimeId: '',
            imageGenError: ''
        };
    },

    openImagePromptEditor(messageId) {
        const chatId = String(this.app.currentChat?.id || '').trim();
        const safeMessageId = String(messageId || '').trim();
        if (!chatId || !safeMessageId) return;

        const message = this.app.wechatData.getMessages(chatId)
            .find(item => String(item?.id || '').trim() === safeMessageId);
        if (!message || message.type !== 'image_prompt') return;

        const isCurrentGenerationLoading = String(message.imageGenStatus || '').trim() === 'loading'
            && String(message.imageGenerationRuntimeId || '').trim() === String(this.app.wechatData.imageGenerationRuntimeId || '').trim();
        if (isCurrentGenerationLoading) {
            this.app.phoneShell?.showNotification('提示', '图片正在生成，请完成后再修改描述', '⚠️');
            return;
        }

        const currentView = this.getCurrentWechatView ? this.getCurrentWechatView() : document;
        const host = currentView.querySelector?.('.wechat-app') || currentView;
        if (!host?.appendChild) return;

        currentView.querySelector?.('#wechat-image-prompt-editor-modal')?.remove();
        const displayPrompt = this._normalizeImagePromptDisplayFields(message);
        const mediaLabel = String(message.mediaType || '图片').trim() || '图片';
        const modal = document.createElement('div');
        modal.id = 'wechat-image-prompt-editor-modal';
        modal.className = 'wechat-image-prompt-editor-overlay';
        modal.innerHTML = `
            <div class="wechat-image-prompt-editor-dialog" role="dialog" aria-modal="true" aria-labelledby="wechat-image-prompt-editor-title">
                <div class="wechat-image-prompt-editor-header">
                    <div id="wechat-image-prompt-editor-title" class="wechat-image-prompt-editor-title">编辑${this._escapeHtml(mediaLabel)}描述</div>
                    <button type="button" class="wechat-image-prompt-editor-close" data-action="close" title="关闭">
                        <i class="fa-solid fa-xmark"></i>
                    </button>
                </div>
                <div class="wechat-image-prompt-editor-body">
                    <label class="wechat-image-prompt-editor-field">
                        <span>展示描述</span>
                        <textarea class="wechat-image-prompt-editor-textarea" data-field="description" rows="3">${this._escapeHtml(displayPrompt.description)}</textarea>
                    </label>
                    <label class="wechat-image-prompt-editor-field">
                        <span>实际生图内容</span>
                        <textarea class="wechat-image-prompt-editor-textarea is-prompt" data-field="prompt" rows="5">${this._escapeHtml(displayPrompt.prompt)}</textarea>
                    </label>
                </div>
                <div class="wechat-image-prompt-editor-actions">
                    <button type="button" class="wechat-image-prompt-editor-button is-secondary" data-action="cancel">取消</button>
                    <button type="button" class="wechat-image-prompt-editor-button is-secondary" data-action="save">仅保存</button>
                    <button type="button" class="wechat-image-prompt-editor-button is-primary" data-action="save-generate">保存并生成</button>
                </div>
            </div>
        `;
        host.appendChild(modal);
        this._setMessageInlineEditMode(true, chatId);

        const descriptionInput = modal.querySelector('[data-field="description"]');
        const promptInput = modal.querySelector('[data-field="prompt"]');
        const actionButtons = Array.from(modal.querySelectorAll('[data-action="save"], [data-action="save-generate"]'));
        let saving = false;
        let closed = false;

        const close = () => {
            if (closed) return;
            closed = true;
            modal.remove();
            this._setMessageInlineEditMode(false, chatId);
        };
        const stopInputPropagation = (event) => {
            event.stopPropagation();
            if (event.type === 'keydown' && event.key === 'Escape') {
                event.preventDefault();
                close();
            }
        };
        [descriptionInput, promptInput].forEach((input) => {
            ['input', 'keydown', 'keyup', 'focus', 'blur'].forEach(eventName => {
                input?.addEventListener(eventName, stopInputPropagation);
            });
        });

        const save = async (generateAfterSave = false) => {
            if (saving) return;
            const latestMessage = this.app.wechatData.getMessages(chatId)
                .find(item => String(item?.id || '').trim() === safeMessageId);
            if (!latestMessage) {
                close();
                return;
            }
            const latestIsLoading = String(latestMessage.imageGenStatus || '').trim() === 'loading'
                && String(latestMessage.imageGenerationRuntimeId || '').trim() === String(this.app.wechatData.imageGenerationRuntimeId || '').trim();
            if (latestIsLoading) {
                this.app.phoneShell?.showNotification('提示', '图片正在生成，请完成后再保存修改', '⚠️');
                return;
            }

            const patch = this._buildImagePromptEditPatch(
                latestMessage,
                descriptionInput?.value,
                promptInput?.value
            );
            if (!patch) {
                this.app.phoneShell?.showNotification('提示', '实际生图描述不能为空', '⚠️');
                promptInput?.focus();
                return;
            }

            saving = true;
            actionButtons.forEach(button => { button.disabled = true; });
            this.app.wechatData.updateMessageById(chatId, safeMessageId, patch);
            close();
            this._refreshVisibleChatMessages(chatId);
            this.app.phoneShell?.showNotification('已保存', generateAfterSave ? '已按修改后的描述开始生成' : '图片描述已更新', '✅');
            if (generateAfterSave) {
                await this.generateImagePromptMessage(safeMessageId);
            }
        };

        modal.addEventListener('click', (event) => {
            if (event.target === modal) close();
        });
        modal.querySelector('[data-action="close"]')?.addEventListener('click', close);
        modal.querySelector('[data-action="cancel"]')?.addEventListener('click', close);
        modal.querySelector('[data-action="save"]')?.addEventListener('click', () => save(false));
        modal.querySelector('[data-action="save-generate"]')?.addEventListener('click', () => save(true));
        modal.addEventListener('keydown', (event) => {
            if (event.key === 'Escape') {
                event.preventDefault();
                close();
            }
        });

        requestAnimationFrame(() => {
            promptInput?.focus();
            promptInput?.setSelectionRange?.(promptInput.value.length, promptInput.value.length);
        });
    },

    async _resolveWechatImageGenerationPrompt(rawPrompt = '') {
        const sourcePrompt = String(rawPrompt || '').trim();
        if (!sourcePrompt || !this._hasCjkText(sourcePrompt)) return sourcePrompt;

        const apiManager = window.VirtualPhone?.apiManager;
        if (!apiManager || typeof apiManager.callAI !== 'function') {
            throw new Error('小手机 API 未初始化，无法生成英文 TAG');
        }

        const result = await apiManager.callAI([
            {
                role: 'system',
                content: [
                    'You convert Chinese image descriptions into English image-generation prompt tags.',
                    'Output only concise English comma-separated tags.',
                    'Do not output explanations, Markdown, Chinese, labels, or complete sentences.',
                    'Preserve subject, gender, count, appearance, pose, expression, clothing, setting, camera distance, angle, lighting, atmosphere, and illustration style.',
                    'Do not add unrelated content.'
                ].join('\n')
            },
            {
                role: 'user',
                content: `Chinese image description:\n${sourcePrompt}\n\nEnglish comma-separated tags only:`
            }
        ], {
            appId: 'wechat',
            max_tokens: 360,
            stream: false
        });
        if (!result?.success) {
            throw new Error(result?.error || '小手机 API 未能生成英文 TAG');
        }

        const translatedPrompt = String(result?.summary || result?.content || result?.text || '')
            .replace(/<think>[\s\S]*?<\/think>/gi, '')
            .replace(/```[a-z]*|```/gi, '')
            .replace(/^\s*(?:prompt|positive prompt|tags?|english tags?|提示词|正面提示词)\s*[:：]/i, '')
            .replace(/[\r\n;；]+/g, ', ')
            .replace(/[，、]/g, ', ')
            .replace(/[。！？]/g, '')
            .replace(/\s*,\s*/g, ', ')
            .replace(/\s{2,}/g, ' ')
            .replace(/^["'“”‘’\s]+|["'“”‘’\s]+$/g, '')
            .trim();
        if (!translatedPrompt || this._hasCjkText(translatedPrompt)) {
            throw new Error('小手机 API 返回的英文 TAG 无效');
        }
        return translatedPrompt;
    },

    async generateImagePromptMessage(messageId) {
        const chatId = String(this.app.currentChat?.id || '').trim();
        const safeMessageId = String(messageId || '').trim();
        if (!chatId || !safeMessageId) return;
        const generationLockKey = `${chatId}:${safeMessageId}`;
        if (this._imagePromptGenerationLocks.has(generationLockKey)) return;

        const messages = this.app.wechatData.getMessages(chatId);
        const message = messages.find((item) => String(item?.id || '').trim() === safeMessageId);
        if (!message) return;

        const status = String(message.imageGenStatus || '').trim();
        if (
            status === 'loading'
            && String(message.imageGenerationRuntimeId || '').trim() === String(this.app.wechatData.imageGenerationRuntimeId || '').trim()
        ) return;
        this._imagePromptGenerationLocks.add(generationLockKey);
        /* [v4.88.0] 代次栅栏：先作废这一格的旧代次（在飞的老回写从此写不进来），再钉住新代次。
         *   必须钉在**任何 await 之前** —— 钉晚一步，中间那一段 await 归来的旧回调已经写过了。 */
        const redrawOwner = `wechat:img:${chatId}:${safeMessageId}`;
        invalidateOwner(redrawOwner);
        const epochCheck = captureWriteCheck([redrawOwner]);
        const epochStale = () => epochCheck().ok !== true;

        const rawPromptText = String(message.imagePrompt || message.content || '').trim();
        const parsedRawPrompt = this._parseImagePromptText(rawPromptText);
        const sourcePromptText = String(parsedRawPrompt.prompt || rawPromptText).trim();
        if (!sourcePromptText) {
            this._imagePromptGenerationLocks.delete(generationLockKey);
            this.app.phoneShell?.showNotification('提示', '这条图片消息缺少描述，无法生成', '⚠️');
            return;
        }
        const parsedCurrentPrompt = this._parseImagePromptText(String(message.content || rawPromptText || ''));
        const descriptionText = String(message.imageDescription || parsedRawPrompt.description || parsedCurrentPrompt.description || sourcePromptText).trim();
        const imageManager = window.VirtualPhone?.imageGenerationManager;
        if (!imageManager || typeof imageManager.generate !== 'function') {
            this._imagePromptGenerationLocks.delete(generationLockKey);
            this.app.phoneShell?.showNotification('生图失败', '生图管理器未初始化', '❌');
            return;
        }
        const storage = this.app?.storage || window.VirtualPhone?.storage || null;
        if (storage && imageManager.storage !== storage) {
            imageManager.storage = storage;
        }
        const generationId = `wechat_img_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        const previousImageUrl = String(message.generatedImageUrl || '').trim();
        /* [v3.58.0 · 计划 O4] 令牌在**第一次 await 之前**记：下面每一段等待之后都要先过栅栏。
         *   `loading` 那一笔写回就在本行之后、且不在任何 await 之后，故不需要栅栏。 */
        const sessionToken = captureSessionToken(storage);
        /* [v4.00.0 · R3-O7] 任务入统一注册板（会话内存）。
         *   先 remove 旧任务：本轮生成是新任务（重新生成/重试是显式意图），
         *   否则 playable → running 会被迁移白名单拒掉、用户的「重新生成」点了没反应。 */
        const mediaTaskKey = `wechat:img:${chatId}:${safeMessageId}`;
        const mediaBoard = window.VirtualPhone?.mediaTasks || null;
        const mediaAbort = (typeof AbortController === 'function') ? new AbortController() : null;
        if (mediaAbort) this._imageAbortControllers.set(mediaTaskKey, mediaAbort);
        if (mediaBoard) {
            mediaBoard.remove(mediaTaskKey);
            mediaBoard.upsert({
                key: mediaTaskKey, app: 'wechat', kind: 'image',
                state: 'waiting', title: (message.mediaType || '图片') + '生成', hasResult: false
            });
        }
        this.app.wechatData.updateMessageById(chatId, safeMessageId, {
            imageGenStatus: 'loading',
            imageGenerationId: generationId,
            imageGenerationRuntimeId: this.app.wechatData.imageGenerationRuntimeId,
            imageGenError: '',
            imagePrompt: sourcePromptText,
            imageDescription: descriptionText,
            generatedImageUrl: '',
            imageModel: '',
            imageProvider: '',
            imageGenerationWidth: '',
            imageGenerationHeight: ''
        });
        this._refreshVisibleChatMessages(chatId);

        let promptText = '';
        try {
            promptText = await this._resolveWechatImageGenerationPrompt(sourcePromptText);
        } catch (error) {
            /* [v4.00.0 · R3-O7] TAG 阶段的取消也是取消：abort 后 TAG 请求会抛错，
             *   若不拦就写成 failed 并弹「英文 TAG 生成失败」——用户点了取消却看到失败红字。 */
            if (mediaAbort && mediaAbort.signal.aborted) {
                this._cleanupWechatImageAbort(mediaTaskKey);
                this._refreshVisibleChatMessages(chatId);
                this._imagePromptGenerationLocks.delete(generationLockKey);
                return;
            }
            const promptError = String(error?.message || '英文 TAG 生成失败').trim();
            /* 代次已变 ⇒ 这一笔属于上一代，不写（它会盖掉新一代刚写的 loading）。 */
            if (epochStale()) { this._imagePromptGenerationLocks.delete(generationLockKey); return; }
            /* [v3.58.0 · 计划 O4] 失败状态也要过栅栏：把上一段会话的 TAG 失败写进
             *   当前会话的消息、并在当前会话弹通知，同样是串味。跨会话时只收锁走人。 */
            if (!guardSessionWrite(storage, sessionToken, 'wechat-image-prompt-failed')) {
                this._imagePromptGenerationLocks.delete(generationLockKey);
                return;
            }
            this.app.wechatData.updateMessageById(chatId, safeMessageId, {
                imagePrompt: sourcePromptText,
                imageDescription: descriptionText,
                imageGenStatus: 'failed',
                imageGenerationRuntimeId: '',
                imageGenError: promptError
            });
            this._refreshVisibleChatMessages(chatId);
            this._imagePromptGenerationLocks.delete(generationLockKey);
            this.app.phoneShell?.showNotification('英文 TAG 生成失败', promptError, '❌');
            return;
        }
        const latestBeforeGeneration = this.app.wechatData.getMessages(chatId)
            .find((item) => String(item?.id || '').trim() === safeMessageId);
        if (String(latestBeforeGeneration?.imageGenerationId || '') !== generationId) {
            this._imagePromptGenerationLocks.delete(generationLockKey);
            return;
        }
        /* [v3.58.0 · 计划 O4] 过了 TAG 那一轮 await 之后的第一道栅栏：下面要写 imagePrompt/content
         *   并开始真正生图。不当前即收锁走人（**不释放 loading**：那条消息属于上一段会话，
         *   它的 loading 状态会随那段会话一起被丢弃，不该由这里去动新会话的同名消息）。 */
        if (!guardSessionWrite(storage, sessionToken, 'wechat-image-prompt')) {
            this._imagePromptGenerationLocks.delete(generationLockKey);
            return;
        }
        if (promptText !== sourcePromptText) {
            this.app.wechatData.updateMessageById(chatId, safeMessageId, {
                imagePrompt: promptText,
                imageDescription: descriptionText,
                content: promptText
            });
            this._refreshVisibleChatMessages(chatId);
        }

        const novelAIReferences = await this._buildWechatPersonalImageReferences(message);
        const generationPrompt = this._buildWechatImagePromptWithContactTags(message, promptText);

        try {
            if (mediaBoard) {
                mediaBoard.upsert({
                    key: mediaTaskKey, app: 'wechat', kind: 'image',
                    state: 'running', title: (message.mediaType || '图片') + '生成', hasResult: false
                });
            }
            const result = await imageManager.generate({
                app: 'wechat',
                prompt: generationPrompt,
                novelAIReferences,
                referenceImages: novelAIReferences,
                /* [v4.00.0 · R3-O7] 中止通道接进传输层：NAI 队列等待收到 abort 会
                 *   leave-queue（不新增扣费请求），fetch 直接中断。 */
                signal: mediaAbort ? mediaAbort.signal : undefined
            });
            // 视频类 provider（RunningHub 等）返回 videoBlob，走视频持久化并标记媒体类型
            const isVideoResult = result?.mediaType === 'video'
                && (Number(result?.videoBlob?.size || 0) > 0 || String(result?.videoUrl || '').trim());
            if (isVideoResult) {
                const videoUrl = await this._persistWechatGeneratedVideo(result, {
                    chatId,
                    messageId: safeMessageId,
                    promptText,
                    generationId
                });
                if (!videoUrl) throw new Error('接口返回成功，但没有拿到视频地址');
                const latestVideoMessage = this.app.wechatData.getMessages(chatId)
                    .find((item) => String(item?.id || '').trim() === safeMessageId);
                if (String(latestVideoMessage?.imageGenerationId || '') !== generationId) return;
                /* [v3.58.0 · 计划 O4] 视频落盘前的会话栅栏（视频 provider 最慢，此窗口最大）。
                 *   不当前即走人：上传好的文件成为孤儿（无引用），但会话一致性优先 ——
                 *   把上一段会话的视频挂进当前会话是用户看得见的错，孤儿文件不是。 */
                if (!guardSessionWrite(storage, sessionToken, 'wechat-image-video')) return;
                if (epochStale()) return;
                this.app.wechatData.updateMessageById(chatId, safeMessageId, {
                    mediaType: '视频',
                    imagePrompt: promptText,
                    imageDescription: descriptionText,
                    generatedImageUrl: videoUrl,
                    imageGenStatus: 'done',
                    imageGenerationRuntimeId: '',
                    imageGenError: '',
                    imageModel: String(result?.model || '').trim(),
                    imageProvider: String(result?.provider || '').trim(),
                    imageGenerationWidth: Number(result?.width || result?.requestedWidth || 0) || '',
                    imageGenerationHeight: Number(result?.height || result?.requestedHeight || 0) || ''
                });
                if (mediaBoard) {
                    mediaBoard.upsert({
                        key: mediaTaskKey, app: 'wechat', kind: 'video',
                        state: 'playable', title: '视频生成', hasResult: true
                    });
                }
                this._cleanupWechatImageAbort(mediaTaskKey);
                this._refreshVisibleChatMessages(chatId);
                return;
            }
            const rawImageUrl = String(result?.imageUrl || result?.imageData || '').trim();
            const imageUrl = await this._persistWechatGeneratedImage(rawImageUrl, {
                chatId,
                messageId: safeMessageId,
                promptText,
                generationId
            });
            if (!imageUrl) {
                throw new Error('接口返回成功，但没有拿到图片地址');
            }
            const latestMessage = this.app.wechatData.getMessages(chatId)
                .find((item) => String(item?.id || '').trim() === safeMessageId);
            if (String(latestMessage?.imageGenerationId || '') !== generationId) return;
            /* [v3.58.0 · 计划 O4] 图片落盘前的会话栅栏：与上面视频那条同源同理。 */
            if (!guardSessionWrite(storage, sessionToken, 'wechat-image')) return;
            if (epochStale()) return;
            this.app.wechatData.updateMessageById(chatId, safeMessageId, {
                mediaType: '图片',
                imagePrompt: promptText,
                imageDescription: descriptionText,
                generatedImageUrl: imageUrl,
                imageGenStatus: 'done',
                imageGenerationRuntimeId: '',
                imageGenError: '',
                imageModel: String(result?.model || '').trim(),
                imageProvider: String(result?.provider || '').trim(),
                imageGenerationWidth: Number(result?.width || result?.requestedWidth || 0) || '',
                imageGenerationHeight: Number(result?.height || result?.requestedHeight || 0) || ''
            });
            this._cleanupReplacedWechatGeneratedImage(previousImageUrl, imageUrl);
            if (mediaBoard) {
                mediaBoard.upsert({
                    key: mediaTaskKey, app: 'wechat', kind: 'image',
                    state: 'playable', title: (message.mediaType || '图片') + '生成',
                    hasResult: true
                });
            }
            this._cleanupWechatImageAbort(mediaTaskKey);
            this._refreshVisibleChatMessages(chatId);
        } catch (error) {
            /* [v4.00.0 · R3-O7] 用户主动取消不是失败：abort 后传输层会抛错，
             *   而消息状态已由 cancelImageGeneration 收回 idle —— 这里不再写 failed、
             *   也不弹「生图失败」（否则用户点了取消却看到一条失败红字）。 */
            if (mediaAbort && mediaAbort.signal.aborted) {
                this._cleanupWechatImageAbort(mediaTaskKey);
                this._refreshVisibleChatMessages(chatId);
                return;
            }
            const rawMessage = String(error?.message || '').trim();
            const friendlyMessage = /安全策略拒绝|content[_\s-]?policy|content[_\s-]?filter|policy[_\s-]?violation|moderation|safety/i.test(rawMessage)
                ? rawMessage
                : /failed to fetch|networkerror|load failed/i.test(rawMessage)
                ? '请求失败，可能是网络异常或浏览器跨域拦截'
                : (rawMessage || '未知错误');

            console.error('微信图片生成失败:', error);
            const latestMessage = this.app.wechatData.getMessages(chatId)
                .find((item) => String(item?.id || '').trim() === safeMessageId);
            if (String(latestMessage?.imageGenerationId || '') !== generationId) return;
            /* [v3.58.0 · 计划 O4] 失败状态同样过栅栏：跨会话时不把失败写进当前会话，
             *   也不在当前会话弹「生图失败」（那条失败属于上一段会话的那一轮）。
             *   finally 里的收锁照旧执行，锁键按 chatId 命名，不会串到别的会话。 */
            if (!guardSessionWrite(storage, sessionToken, 'wechat-image-failed')) return;
            this.app.wechatData.updateMessageById(chatId, safeMessageId, {
                imagePrompt: promptText,
                imageDescription: descriptionText,
                imageGenStatus: 'failed',
                imageGenerationRuntimeId: '',
                imageGenError: friendlyMessage
            });
            if (mediaBoard) {
                mediaBoard.upsert({
                    key: mediaTaskKey, app: 'wechat', kind: 'image',
                    state: 'failed', title: (message.mediaType || '图片') + '生成', hasResult: false
                });
            }
            this._cleanupWechatImageAbort(mediaTaskKey);
            this._refreshVisibleChatMessages(chatId);
            this.app.phoneShell?.showNotification('生图失败', friendlyMessage, '❌');
        } finally {
            this._imagePromptGenerationLocks.delete(generationLockKey);
        }
    },

    /** 清掉在飞中止记录（终态后不留残管）。 */
    _cleanupWechatImageAbort(key) {
        try { this._imageAbortControllers.delete(String(key || '')); } catch (_e) { /* 静默 */ }
    },
    /**
     * [v4.00.0 · R3-O7] 取消一次在飞的生图。
     *   只有 waiting / running 可取消（白名单在 config/media-task-registry.js）；
     *   取消即 abort 传输层 —— NAI 队列等待会 leave-queue（**不新增扣费请求**）；
     *   消息回 idle（不是 failed —— 用户主动取消不是失败），已有成果保留（重新生成中途取消）。
     * @returns {{ok:boolean, why:string}}
     */
    cancelImageGeneration(messageId) {
        const chatId = String(this.app.currentChat?.id || '').trim();
        const safeMessageId = String(messageId || '').trim();
        if (!chatId || !safeMessageId) return { ok: false, why: '缺少会话或消息 id' };
        const key = `wechat:img:${chatId}:${safeMessageId}`;
        const board = window.VirtualPhone?.mediaTasks || null;
        if (!board) return { ok: false, why: '任务注册板未就绪' };
        const gate = board.cancel(key);
        if (!gate.ok) return { ok: false, why: gate.why || '不可取消' };
        const ac = this._imageAbortControllers.get(key);
        if (ac) {
            try { ac.abort(); } catch (_e) { /* abort 失败也要继续收状态 */ }
            this._imageAbortControllers.delete(key);
        }
        const message = this.app.wechatData.getMessages(chatId)
            .find((item) => String(item?.id || '').trim() === safeMessageId);
        if (!message) return { ok: true, why: '' };
        this.app.wechatData.updateMessageById(chatId, safeMessageId, {
            imageGenStatus: String(message.generatedImageUrl || '').trim() ? 'done' : 'idle',
            imageGenerationId: '',
            imageGenerationRuntimeId: '',
            imageGenError: ''
        });
        this._refreshVisibleChatMessages(chatId);
        this.app.phoneShell?.showNotification('已取消', '已取消这次生成，没有新增扣费请求', '🚫');
        return { ok: true, why: '' };
    },
    async _persistWechatGeneratedImage(imageUrl, { chatId = '', messageId = '', promptText = '', generationId = '' } = {}) {
        const safeUrl = String(imageUrl || '').trim();
        if (!safeUrl) return '';
        if (/^\/backgrounds\/phone_[^?#]+/i.test(safeUrl)) return safeUrl;
        const imageUploader = window.VirtualPhone?.imageManager;
        if (!imageUploader?.uploadBlob) {
            throw new Error('图片上传管理器未初始化，无法保存微信生图');
        }
        const blob = await this._loadGeneratedWechatImageBlob(safeUrl);
        const uniquePart = String(generationId || Date.now()).replace(/[^a-zA-Z0-9_-]/g, '_');
        const seed = `${chatId || 'chat'}_${messageId || 'msg'}_${this._simpleImageHash(promptText || safeUrl).toString(36)}_${uniquePart}`;
        const uploadedUrl = await imageUploader.uploadBlob(blob, `wechat_img_${seed}`);
        const normalized = String(uploadedUrl || '').trim();
        if (!/^\/backgrounds\/phone_[^?#]+/i.test(normalized)) {
            throw new Error('微信生图保存失败：未得到有效本地图片路径');
        }
        return normalized;
    },
    async _persistWechatGeneratedVideo(result, { chatId = '', messageId = '', promptText = '', generationId = '' } = {}) {
        // 优先使用已就绪的 videoBlob；否则回落到远程 videoUrl 拉取
        let blob = result?.videoBlob;
        let sourceUrl = String(result?.videoUrl || result?.originalUrl || '').trim();
        if ((!blob || Number(blob.size || 0) <= 0) && sourceUrl) {
            const response = await fetch(sourceUrl, { cache: 'no-store' });
            if (!response.ok) throw new Error(`读取生成视频失败（HTTP ${response.status}）`);
            blob = await response.blob();
        }
        if (!blob || Number(blob.size || 0) <= 0) throw new Error('生成视频为空');
        const imageUploader = window.VirtualPhone?.imageManager;
        if (!imageUploader?.uploadBlob) {
            throw new Error('媒体上传管理器未初始化，无法保存微信生成视频');
        }
        const uniquePart = String(generationId || Date.now()).replace(/[^a-zA-Z0-9_-]/g, '_');
        const seed = `${chatId || 'chat'}_${messageId || 'msg'}_${this._simpleImageHash(promptText || sourceUrl || 'video').toString(36)}_${uniquePart}`;
        const uploadedUrl = await imageUploader.uploadBlob(blob, `wechat_video_${seed}`);
        const normalized = String(uploadedUrl || '').trim();
        if (!/^\/backgrounds\/phone_[^?#]+/i.test(normalized)) {
            throw new Error('微信生成视频保存失败：未得到有效本地视频路径');
        }
        return normalized;
    },

    async _loadGeneratedWechatImageBlob(imageUrl) {
        const safeUrl = String(imageUrl || '').trim();
        if (!safeUrl) throw new Error('生图结果为空');
        const response = await fetch(safeUrl, { cache: 'no-store' });
        if (!response.ok) {
            throw new Error(`读取微信生图失败（HTTP ${response.status}）`);
        }
        const contentType = String(response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
        const arrayBuffer = await response.arrayBuffer();
        if (!arrayBuffer || arrayBuffer.byteLength <= 0) {
            throw new Error('微信生图结果不是有效图片');
        }
        const bytes = new Uint8Array(arrayBuffer);
        const mime = resolveImageMime(bytes, contentType);
        if (!mime) throw new Error('微信生图结果不是有效图片');
        const blob = new Blob([arrayBuffer], { type: mime });
        return blob;
    },

    _detectGeneratedWechatImageMime(bytes) {
        return detectImageMime(bytes);
    },

    _simpleImageHash(text) {
        const str = String(text || '');
        let hash = 2166136261;
        for (let i = 0; i < str.length; i += 1) {
            hash ^= str.charCodeAt(i);
            hash = Math.imul(hash, 16777619);
        }
        return hash >>> 0;
    },

    _getManagedWechatGeneratedImageUrl(message) {
        const raw = String(message?.generatedImageUrl || '').trim();
        const match = raw.match(/\/backgrounds\/phone_wechat_img_[^?#\s)）]+/i);
        return match?.[0] || '';
    },

    _collectManagedWechatGeneratedImages(messages = []) {
        const list = Array.isArray(messages) ? messages : [messages];
        return [...new Set(list
            .map(msg => this._getManagedWechatGeneratedImageUrl(msg))
            .filter(Boolean))];
    },

    _cleanupWechatGeneratedImages(urls = []) {
        const imageManager = window.VirtualPhone?.imageManager;
        if (!imageManager?.deleteManagedBackgroundByPath) return;
        [...new Set((Array.isArray(urls) ? urls : [urls]).map(url => String(url || '').trim()).filter(Boolean))]
            .forEach((url) => {
                imageManager.deleteManagedBackgroundByPath(url, {
                    quiet: true,
                    skipIfReferenced: true
                }).catch(() => {});
            });
    },

    _cleanupReplacedWechatGeneratedImage(oldUrl, nextUrl) {
        const oldPath = String(oldUrl || '').trim();
        const nextPath = String(nextUrl || '').trim();
        if (!oldPath || oldPath === nextPath || !/^\/backgrounds\/phone_wechat_img_/i.test(oldPath)) return;
        this._cleanupWechatGeneratedImages([oldPath]);
    },

    _openPhoneImageViewer(imageUrl, alt = '') {
        const safeUrl = String(imageUrl || '').trim();
        if (!safeUrl) return;
        this.app?.phoneShell?.showImageViewer?.(safeUrl, { alt });
    },

    async _imageUrlToWechatReferenceDataUrl(url) {
        const safeUrl = String(url || '').trim();
        if (!safeUrl) return '';
        if (safeUrl.startsWith('data:image/')) return safeUrl;
        const response = await fetch(safeUrl, {
            credentials: 'include',
            cache: 'no-store'
        });
        if (!response.ok) {
            throw new Error(`个人形象参考图读取失败 (${response.status})`);
        }
        const blob = await response.blob();
        const dataUrl = await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result || ''));
            reader.onerror = () => reject(reader.error || new Error('个人形象参考图读取失败'));
            reader.readAsDataURL(blob);
        });
        if (!dataUrl.startsWith('data:image/')) return '';
        return dataUrl;
    },

    _resolveWechatPersonalReferenceContact(message = {}) {
        const mediaType = String(message?.mediaType || '').trim();
        const contentText = String(message?.rawContent || message?.displayContent || message?.content || '').trim();
        const explicitPersonalReference = message?.usePersonalReference === true;
        const isPersonalImage = explicitPersonalReference
            || mediaType === '个人图片'
            || /^\[\s*个人图片\s*\]/.test(contentText);
        if (!isPersonalImage || mediaType === '视频') return null;
        if (mediaType === '图片' && !explicitPersonalReference && !/^\[\s*个人图片\s*\]/.test(contentText)) return null;
        const senderName = String(message.from || message.sender || message.contactName || '').trim();
        if (!senderName || senderName === 'me') return null;
        const contacts = this.app?.wechatData?.getContacts?.() || [];
        const normalize = (value) => this._normalizeLookupName(value);
        const senderKey = normalize(senderName);
        return contacts.find(contact => this.app.wechatData._isSameLookupName?.(contact.name, senderName))
            || contacts.find(contact => String(contact?.name || '').trim() === senderName)
            || contacts.find(contact => {
                const contactKey = normalize(contact?.name);
                return contactKey
                    && senderKey
                    && (contactKey.includes(senderKey) || senderKey.includes(contactKey));
            })
            || null;
    },

    _buildWechatImagePromptWithContactTags(message = {}, promptText = '') {
        const parsedPrompt = this._parseImagePromptText(promptText);
        const basePrompt = String(parsedPrompt.prompt || promptText || '').trim();
        if (message?.useUserReference === true || String(message?.mediaType || '').trim() === '用户照片') {
            const userInfo = this.app?.wechatData?.getUserInfo?.() || {};
            const userTags = String(userInfo?.naiPromptTags || userInfo?.imageTags || '')
                .split(/[,，\n]+/)
                .map(tag => tag.trim())
                .filter(Boolean)
                .join(', ');
            if (!userTags) return basePrompt;
            if (!basePrompt) return userTags;
            return `${userTags}, ${basePrompt}`;
        }
        const contact = this._resolveWechatPersonalReferenceContact(message);
        const contactTags = String(contact?.naiPromptTags || contact?.imageTags || '')
            .split(/[,，\n]+/)
            .map(tag => tag.trim())
            .filter(Boolean)
            .join(', ');
        if (!contactTags) return basePrompt;
        if (!basePrompt) return contactTags;
        return `${contactTags}, ${basePrompt}`;
    },

    async _buildWechatPersonalImageReferences(message = {}) {
        const contact = this._resolveWechatPersonalReferenceContact(message);
        if (!contact) return [];
        const referenceImage = String(contact.naiReferenceImage || contact.referenceImage || '').trim();
        if (!referenceImage || contact.naiReferenceEnabled === false || contact.naiReferenceEnabled === 'false') return [];
        try {
            const image = await this._imageUrlToWechatReferenceDataUrl(referenceImage);
            if (!image) return [];
            const rawStrength = Number(contact.naiReferenceStrength ?? 0.7);
            const strength = Math.max(0, Math.min(1, Number.isFinite(rawStrength) ? rawStrength : 0.7));
            const rawInfo = Number(contact.naiReferenceInformationExtracted ?? 1);
            const informationExtracted = Math.max(0, Math.min(1, Number.isFinite(rawInfo) ? rawInfo : 1));
            return [{ image, strength, informationExtracted }];
        } catch (err) {
            console.warn('[Wechat NAI] 个人形象参考图读取失败，已跳过:', err);
            this.app?.phoneShell?.showNotification?.('微信', '个人形象参考图读取失败，本次将不使用参考图', '⚠️');
            return [];
        }
    },

    renderImagePromptCard(msg) {
        const displayPrompt = this._normalizeImagePromptDisplayFields(msg);
        const promptRaw = displayPrompt.prompt || '待生成图片';
        const promptText = this._escapeHtml(promptRaw);
        const descriptionRaw = displayPrompt.description || promptRaw;
        const descriptionText = this._escapeHtml(descriptionRaw);
        const promptLabel = promptRaw;
        const promptLabelHtml = this._escapeHtml(promptLabel);
        const cardId = this.escapeInlineStickerAttr(String(msg?.id || `imgprompt_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`));
        const generatedImageUrl = String(msg?.generatedImageUrl || '').trim();
        const safeImageUrl = this.escapeInlineStickerAttr(generatedImageUrl);
        const generationStatus = generatedImageUrl
            ? 'done'
            : (String(msg?.imageGenStatus || '').trim() || 'idle');
            
        // 🔥 根据是图片还是视频，动态显示不同的提示和图标
        const isVideo = msg?.mediaType === '视频';
        const actionText = isVideo ? '生成视频封面' : '生成图片';
        const defaultIcon = isVideo ? '<i class="fa-solid fa-video"></i>' : '<i class="fa-regular fa-image"></i>';

        const statusText = generationStatus === 'loading'
            ? `正在${actionText}中，请稍候...`
            : generationStatus === 'failed'
                ? '❌ 生成失败，点击重试'
                : `点击${actionText}`;

        return `
            <div class="message-image-box message-image-prompt-box" data-message-id="${cardId}" style="position: relative; display: inline-block; width: 156px; max-width: 100%;">
                <div class="message-image-prompt-front-panel" id="img-prompt-front-${cardId}" style="
                    width: 156px;
                    max-width: 100%;
                    aspect-ratio: 1;
                    border-radius: 10px;
                    overflow: hidden;
                    position: relative;
                    background: ${generatedImageUrl ? 'rgba(0,0,0,0.04)' : 'rgba(255,255,255,0.02)'};
                    border: ${generatedImageUrl ? '1px solid rgba(255,255,255,0.18)' : '2px dashed rgba(156,156,166,0.6)'};
                    box-sizing: border-box;
                    cursor: ${generationStatus === 'loading' ? 'progress' : 'pointer'};
                ">
                    ${generatedImageUrl ? `
                        <img src="${safeImageUrl}" alt="${promptText}" loading="lazy" decoding="async" style="width:100%; height:100%; object-fit:cover; display:block;">
                        ${isVideo ? `<div style="position:absolute; inset:0; display:flex; align-items:center; justify-content:center; pointer-events:none;"><div style="width:40px; height:40px; border-radius:50%; background:rgba(0,0,0,0.5); border:2px solid #fff; display:flex; align-items:center; justify-content:center; color:#fff; font-size:18px; padding-left:4px;"><i class="fa-solid fa-play"></i></div></div>` : ''}
                        <div class="message-image-prompt-regenerate" data-message-id="${cardId}" title="重新生成${msg.mediaType || '图片'}" style="
                            position:absolute;
                            left:6px;
                            bottom:6px;
                            background:rgba(0,0,0,0.55);
                            color:#fff;
                            border-radius:999px;
                            padding:4px 8px;
                            font-size:10px;
                            line-height:1;
                            cursor:pointer;
                            box-shadow:0 2px 8px rgba(0,0,0,0.18);
                        ">重新生成</div>
                        <div class="message-image-prompt-show-back" data-message-id="${cardId}" title="查看${msg.mediaType || '图片'}描述" style="
                            position:absolute;
                            right:6px;
                            bottom:6px;
                            background:rgba(0,0,0,0.55);
                            color:#fff;
                            border-radius:999px;
                            padding:4px 8px;
                            font-size:10px;
                            line-height:1;
                            cursor:pointer;
                            box-shadow:0 2px 8px rgba(0,0,0,0.18);
                        ">描述</div>
                    ` : `
                        <div class="message-image-prompt-generate" data-message-id="${cardId}" title="${generationStatus === 'failed' ? '点击重试' : `点击${actionText}`}" style="position:absolute; inset:0; display:flex; align-items:center; justify-content:center; flex-direction:column; gap:8px; padding:12px; box-sizing:border-box; background:transparent;">
                            <div style="
                                width:38px; height:34px; border-radius:0;
                                display:flex; align-items:center; justify-content:center;
                                background:transparent;
                                border:none;
                                color:rgba(156,156,166,0.9); font-size:25px;
                                box-shadow:none;
                            ">${generationStatus === 'loading' ? '<i class="fa-solid fa-spinner fa-spin"></i>' : defaultIcon}</div>
                            <div style="font-size:12px; line-height:1.35; color:rgba(156,156,166,0.95); text-align:center; font-weight:600; text-shadow:0 1px 2px rgba(0,0,0,0.18);">${statusText}</div>
                            ${generationStatus === 'loading' ? `<div class="message-image-prompt-cancel" data-message-id="${cardId}" title="取消这次生成（不新增扣费请求）" style="
                                position:absolute; right:6px; top:6px; background:rgba(0,0,0,0.55); color:#fff;
                                border-radius:999px; padding:4px 8px; font-size:10px; line-height:1; cursor:pointer;
                                box-shadow:0 2px 8px rgba(0,0,0,0.18);">取消</div>` : ''}
                        </div>
                        <div class="message-image-prompt-show-back" data-message-id="${cardId}" title="查看${msg.mediaType || '图片'}描述" style="
                            position:absolute;
                            right:6px;
                            bottom:6px;
                            background:rgba(80,80,88,0.18);
                            color:rgba(156,156,166,0.95);
                            border-radius:999px;
                            padding:4px 8px;
                            font-size:10px;
                            line-height:1;
                            cursor:pointer;
                            box-shadow:none;
                        ">描述</div>
                    `}
                </div>
                <div class="message-image-prompt-back-panel" id="img-prompt-back-${cardId}" style="
                    display:none;
                    width:156px;
                    max-width:100%;
                    aspect-ratio:1;
                    background:rgba(255,255,255,0.02);
                    border:2px dashed rgba(156,156,166,0.6);
                    border-radius:10px;
                    box-sizing:border-box;
                    position:relative;
                    overflow:hidden;
                ">
                    <div style="
                        width:100%;
                        height:100%;
                        padding:10px;
                        padding-bottom:30px;
                        overflow-y:auto;
                        box-sizing:border-box;
                        display:flex;
                    ">
                        <div style="
                            margin:auto;
                            font-size:11px;
                            color:rgba(156,156,166,0.95);
                            line-height:1.5;
                            word-break:break-word;
                            white-space:pre-wrap;
                            text-align:center;
                            width:100%;
                            text-shadow:0 1px 2px rgba(0,0,0,0.18);
                        ">
                            <div style="font-weight:700; margin-bottom:6px;">中文描述</div>
                            <div>${descriptionText}</div>
                            <div style="font-weight:700; margin:10px 0 6px;">英文Tag</div>
                            <div>${promptLabelHtml}</div>
                        </div>
                    </div>
                    <div class="message-image-prompt-edit" data-message-id="${cardId}" title="编辑${msg.mediaType || '图片'}描述" style="
                        position:absolute;
                        bottom:4px;
                        left:4px;
                        background:rgba(80,80,88,0.18);
                        color:rgba(156,156,166,0.95);
                        border-radius:999px;
                        padding:3px 6px;
                        font-size:10px;
                        cursor:pointer;
                        z-index:10;
                        display:flex;
                        align-items:center;
                        gap:3px;
                        box-shadow:none;
                    ">
                        <i class="fa-solid fa-pen"></i> 编辑
                    </div>
                    <div class="message-image-prompt-restore" data-message-id="${cardId}" title="恢复卡片正面" style="
                        position:absolute;
                        bottom:4px;
                        right:4px;
                        background:rgba(80,80,88,0.18);
                        color:rgba(156,156,166,0.95);
                        border-radius:999px;
                        padding:3px 6px;
                        font-size:10px;
                        cursor:pointer;
                        z-index:10;
                        display:flex;
                        align-items:center;
                        gap:3px;
                        box-shadow:none;
                    ">
                        ${defaultIcon} 恢复
                    </div>
                </div>
            </div>
        `;
    },

    _formatWeiboCardForPrompt(msg = {}) {
        const normalizeText = (value) => this.cleanAbnormalSpaces(String(value || '')
            .replace(/\r\n/g, '\n')
            .replace(/&nbsp;/gi, ' ')
            .replace(/\u00a0/g, ' ')
            .replace(/\u3000/g, ' ')
            .split('\n')
            .map(line => line.trim())
            .join('\n')
            .replace(/\n{3,}/g, '\n\n')
            .trim());

        const isPlaceholderOnly = (value) => {
            const text = normalizeText(value);
            return !text || /^\[(?:微博分享|微博新闻|weibo_card)\]$/i.test(text);
        };

        const formatMedia = (raw, index) => {
            const text = normalizeText(raw);
            if (!text) return '';
            const tagged = text.match(/^\[(用户照片|个人图片|图片|视频)\]\s*([\s\S]*)$/);
            if (tagged) {
                const type = tagged[1] || '图片';
                const desc = String(tagged[2] || '').trim();
                return desc ? `[${type}]${desc}` : `[${type}${index ? index + 1 : ''}]`;
            }
            if (/^(?:https?:|data:image|blob:)/i.test(text) || /\.(?:png|jpe?g|gif|webp|avif)(?:[?#].*)?$/i.test(text)) {
                return `[图片${index ? index + 1 : ''}]`;
            }
            return text;
        };

        const wb = msg?.weiboData && typeof msg.weiboData === 'object' ? msg.weiboData : {};
        const hasWeiboData = Object.keys(wb).length > 0;
        const fullContent = normalizeText(msg.content);
        if (!hasWeiboData) {
            return isPlaceholderOnly(fullContent) ? '[微博分享]' : (fullContent || '[微博分享]');
        }

        const lines = [];
        const blogger = normalizeText(wb.blogger || '');
        const bloggerType = normalizeText(wb.bloggerType || '');
        const body = normalizeText(wb.content || '');
        const time = normalizeText(wb.originalTime || wb.time || '');
        const device = normalizeText(wb.device || '');
        const forward = Number.parseInt(wb.forward, 10) || 0;
        const commentsCount = Number.parseInt(wb.comments, 10) || (Array.isArray(wb.commentList) ? wb.commentList.length : 0);
        const likes = Number.parseInt(wb.likes, 10) || 0;

        lines.push(`[微博分享]${blogger ? ` ${blogger}${bloggerType ? `（${bloggerType}）` : ''}` : ''}`);
        if (time || device) lines.push(`时间：${[time, device ? `来自${device}` : ''].filter(Boolean).join(' ')}`);
        if (body) lines.push(`正文：${body}`);

        const mediaLines = (Array.isArray(wb.images) ? wb.images : [])
            .map((item, index) => formatMedia(item, index))
            .filter(Boolean);
        if (mediaLines.length > 0) lines.push(`配图：${mediaLines.join(' ')}`);
        if (forward || commentsCount || likes) lines.push(`数据：转发 ${forward} | 评论 ${commentsCount} | 点赞 ${likes}`);

        const commentLines = (Array.isArray(wb.commentList) ? wb.commentList : [])
            .map((comment) => {
                const name = normalizeText(comment?.name || '网友');
                const replyTo = normalizeText(comment?.replyTo || '');
                const location = normalizeText(comment?.location || '');
                const text = normalizeText(comment?.text || '');
                if (!text) return '';
                const replyText = replyTo ? `回复${replyTo}` : '';
                const locationText = location ? `（ip${location}）` : '';
                return `${name}${locationText}${replyText}：${text}`;
            })
            .filter(Boolean);
        if (commentLines.length > 0) {
            lines.push('评论区：');
            lines.push(...commentLines);
        }

        const rebuilt = lines.filter(Boolean).join('\n').trim();
        if (rebuilt && rebuilt !== '[微博分享]') return rebuilt;
        return isPlaceholderOnly(fullContent) ? '[微博分享]' : (fullContent || '[微博分享]');
    },

    _formatWangxiangTaskForPrompt(msg = {}) {
        const fullContent = String(msg.content || '').trim();
        const task = msg.wangxiangTaskData && typeof msg.wangxiangTaskData === 'object'
            ? msg.wangxiangTaskData
            : {};
        const isConfirmation = msg.type === 'wangxiang_task_confirmation';
        const isInvitation = msg.type === 'wangxiang_task_invitation';
        const invitationStatus = String(msg.taskInvitationStatus || 'pending');
        const isPlaceholder = !fullContent
            || /^\[(?:wangxiang_task_card|wangxiang_task_confirmation|wangxiang_task_invitation|万象任务申请|万象任务邀请|任务已确认派发|任务派发确认：未匹配)\](?:\s+.*)?$/i.test(fullContent);
        if (!isConfirmation && !isInvitation && !isPlaceholder) return fullContent;
        if (Object.keys(task).length === 0) {
            return fullContent || (isInvitation ? '[万象任务邀请]' : isConfirmation ? '[万象任务确认]' : '[万象任务申请]');
        }

        const objectives = (Array.isArray(task.objectives) ? task.objectives : [])
            .map(item => {
                const title = String(item?.title || '完成任务要求').trim();
                const current = Number(item?.current || 0);
                const total = Math.max(1, Number(item?.total || 1));
                return `${title}（${current}/${total}）`;
            })
            .filter(Boolean);
        const rewards = [
            task.reward ? `${task.reward} 信用点` : '',
            task.prestige ? `${task.prestige} 声望值` : '',
            task.extraReward && task.extraReward !== '无' ? `额外奖励：${task.extraReward}` : ''
        ].filter(Boolean);
        const lines = [
            isInvitation
                ? `[万象任务邀请：${invitationStatus === 'accepted' ? '用户已同意并加入我的任务' : invitationStatus === 'cancelled' ? '用户已取消' : '等待用户处理'}]`
                : isConfirmation
                    ? `[万象任务确认：${msg.assignmentMatched === false ? '未匹配到任务' : '已确认派发'}]`
                    : '[万象任务申请]',
            task.title ? `任务名称：${task.title}` : '',
            task.publisher ? `发布者：${task.publisher}` : '',
            task.description ? `任务描述：${task.description}` : '',
            task.location ? `任务地点：${task.location}` : '',
            objectives.length ? `任务目标：${objectives.join('；')}` : '',
            rewards.length ? `任务奖励：${rewards.join('；')}` : '',
            task.publishedAt ? `发布时间：${task.publishedAt}` : '',
            (task.startsAt || task.startTime) ? `任务开始时间：${task.startsAt || task.startTime}` : '',
            task.estimatedDuration ? `预估耗时：${task.estimatedDuration}` : ''
        ].filter(Boolean);
        return lines.join('\n');
    },

    _formatMessageContentForPrompt(msg, targetChat = null) {
        if (!msg || typeof msg !== 'object') return '';
        if (msg.hiddenFromPrompt === true || msg.isTimeMarker === true || msg.type === 'time_marker') return '';

        const normalizeImageName = (raw = '') => String(raw || '')
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, 20);
        const inferImageNameFromPath = (imagePath = '') => {
            const rawPath = String(imagePath || '').trim();
            if (!rawPath) return '';
            try {
                const noQuery = rawPath.split('?')[0].split('#')[0];
                const basename = noQuery.split('/').pop() || '';
                const decoded = decodeURIComponent(basename);
                const withoutExt = decoded.replace(/\.[^.]+$/, '').trim();
                if (!withoutExt) return '';
                // 服务端生成名对用户无意义，直接回退为通用名称
                if (/^phone_emoji_\d+_\d+$/i.test(withoutExt)) return '图片';
                return normalizeImageName(withoutExt);
            } catch (e) {
                return '';
            }
        };
        const getImageDisplayName = () => {
            const fromDesc = normalizeImageName(msg.customEmojiDescription || msg.customEmojiName || '');
            if (fromDesc) return fromDesc;
            const fromPath = inferImageNameFromPath(msg.content);
            if (fromPath) return fromPath;
            return '图片';
        };

        if (msg.type === 'text') return String(msg.content || '');
        if (msg.type === 'image') {
            return `[图片]（${getImageDisplayName()}）`;
        }
        if (msg.type === 'image_prompt') return this._formatImagePromptTagForPrompt(msg);
        if (msg.type === 'sticker') {
            const stickerValue = String(msg.stickerUrl || msg.keyword || msg.content || '表情包').trim() || '表情包';
            return `[表情包]（${stickerValue}）`;
        }
        if (msg.type === 'call_record') {
            const isGroupCall = targetChat?.type === 'group';
            const callTypeName = msg.callType === 'video' ? '视频通话' : '语音通话';
            const status = String(msg.status || '').trim();
            const statusText = status === 'answered'
                ? `通话时长 ${msg.duration || '未知'}`
                : (status === 'rejected' || status === 'declined')
                    ? (isGroupCall ? '群成员未接听' : '对方已拒绝')
                    : status === 'cancelled'
                        ? '用户已取消'
                        : '未接听';
            return `[微信${isGroupCall ? '群' : ''}${callTypeName} - ${statusText}]`;
        }
        if (msg.type === 'poker_card') {
            const poker = msg.pokerData || {};
            const title = String(poker.title || '德州扑克牌局记录').trim();
            const content = String(poker.content || poker.desc || '').trim();
            const header = `[德州扑克分享]${title ? ` ${title}` : ''}`;
            return content ? `${header}\n${content}` : header;
        }
        if (msg.type === 'werewolf_card') {
            const werewolf = msg.werewolfData || {};
            const title = String(werewolf.title || '狼人杀复盘记录').trim();
            const content = String(werewolf.content || werewolf.desc || '').trim();
            const header = `[狼人杀复盘分享]${title ? ` ${title}` : ''}`;
            return content ? `${header}\n${content}` : header;
        }
        if (msg.type === 'undercover_card') {
            const undercover = msg.undercoverData || {};
            const title = String(undercover.title || '谁是卧底本局战绩').trim();
            const content = String(undercover.content || undercover.desc || '').trim();
            const header = `[谁是卧底战绩分享]${title ? ` ${title}` : ''}`;
            return content ? `${header}\n${content}` : header;
        }
        if (msg.type === 'weibo_card') {
            return this._formatWeiboCardForPrompt(msg);
        }
        if (msg.type === 'wangxiang_task_card' || msg.type === 'wangxiang_task_confirmation' || msg.type === 'wangxiang_task_invitation') {
            return this._formatWangxiangTaskForPrompt(msg);
        }
        if (msg.type === 'music_listen') {
            return this._formatMusicListenMessageForPrompt(msg, targetChat);
        }
        if (msg.type === 'music_invite') {
            const invite = msg.musicInvite || {};
            const songName = String(invite.songName || msg.songName || '').trim() || '未知歌曲';
            const artist = String(invite.artist || msg.artist || '').trim();
            const status = String(msg.musicInviteStatus || 'pending').trim();
            const songText = artist ? `《${songName}》 - ${artist}` : `《${songName}》`;
            if (status === 'accepted') return `${msg.from || '对方'}邀请用户一起听${songText}，用户已接受，双方正在一起听歌。`;
            if (status === 'ended' || status === 'cancelled') return `${msg.from || '对方'}邀请用户一起听${songText}，用户已接受，但现在一起听歌已结束。`;
            if (status === 'rejected') return `${msg.from || '对方'}邀请用户一起听${songText}，用户已拒绝。`;
            return `${msg.from || '对方'}邀请用户一起听${songText}，等待用户接受或拒绝。`;
        }
        if (msg.type === 'transfer') {
            const rawStatus = String(msg.status || '').trim();
            const status = rawStatus === 'received' ? '已收款' : (rawStatus === 'refunded' ? '已退回' : '未收款');
            return `[转账 ¥${msg.amount}]（状态：${status}）`;
        }
        if (msg.type === 'redpacket') {
            const rawStatus = String(msg.status || '').trim();
            const claims = Array.isArray(msg.claims) ? msg.claims : [];
            const status = rawStatus === 'opened' ? '已领取' : (rawStatus === 'refunded' ? '已退回' : (claims.length > 0 ? '部分领取' : '未领取'));
            const isGroupChat = targetChat?.type === 'group';
            const packetMode = String(msg.packetMode || '').trim();
            const isGroupPacket = isGroupChat && (msg.isGroupPacket === true || packetMode === 'group_lucky' || packetMode === 'group_average');
            const recipientName = String(msg.recipientName || msg.targetName || '').trim();
            const claimText = claims.length > 0
                ? `；已领取：${claims.map(claim => `${claim.name || '群成员'} ¥${claim.amount || '0.00'}`).join('、')}`
                : '';
            if (isGroupPacket) return `[群红包]（状态：${status}${claimText}）`;
            if (isGroupChat && recipientName) return `[给${recipientName}的红包 ¥${msg.amount}]（状态：${status}）`;
            return `[红包 ¥${msg.amount}]（状态：${status}）`;
        }
        return `[${msg.type}]`;
    },

    _formatMusicListenMessageForPrompt(msg = {}, targetChat = null) {
        const chat = targetChat || this.app?.currentChat || null;
        const activeSession = this.app?.wechatData?.getMusicListening?.(chat?.id) || null;
        const savedInfo = msg.musicListen || {};
        const snapshot = activeSession
            ? (window.VirtualPhone?.musicApp?.musicData?.getListeningSnapshot?.() || null)
            : null;
        const musicInfo = snapshot || savedInfo || activeSession || {};
        const songName = String(musicInfo.songName || savedInfo.songName || activeSession?.songName || '').trim() || '未知歌曲';
        const artist = String(musicInfo.artist || savedInfo.artist || activeSession?.artist || '').trim();
        const otherName = String(
            activeSession?.contactName
            || savedInfo.contactName
            || chat?.name
            || this.app?.wechatData?.getContact?.(activeSession?.contactId)?.name
            || '对方'
        ).trim();
        const songText = artist ? `《${songName}》 - ${artist}` : `《${songName}》`;
        const currentSeconds = Number(musicInfo.currentTime);
        const durationSeconds = Number(musicInfo.duration);
        const hasCurrentTime = Number.isFinite(currentSeconds) && currentSeconds >= 0;
        const progress = hasCurrentTime
            ? `，当前播放到 ${this._formatMusicListenTime(currentSeconds)}${Number.isFinite(durationSeconds) && durationSeconds > 0 ? ` / ${this._formatMusicListenTime(durationSeconds)}` : ''}`
            : '';
        const listenStatus = String(msg.musicListenStatus || '').trim();
        const isEnded = listenStatus === 'ended' || listenStatus === 'cancelled' || (!activeSession && msg.type === 'music_listen');

        if (isEnded) {
            if (msg.from === 'me') {
                return `用户曾邀请“${otherName}”一起听歌，歌曲是${songText}，但现在一起听歌已结束。`;
            }
            return `${otherName}曾发起一起听歌邀请，歌曲是${songText}，但现在一起听歌已结束。`;
        }

        if (msg.from === 'me') {
            return `用户邀请了“${otherName}”一起听歌。当前正在一起听${songText}${progress}。`;
        }
        return `${otherName}发起了一起听歌邀请。当前正在一起听${songText}${progress}。`;
    },

    _normalizeImagePromptDisplayFields(msg = {}) {
        const fallback = '待生成图片';
        const contentRaw = String(msg?.content || '').trim();
        const imagePromptRaw = String(msg?.imagePrompt || '').trim();
        const imageDescriptionRaw = String(msg?.imageDescription || '').trim();
        let prompt = imagePromptRaw || contentRaw || fallback;
        let description = imageDescriptionRaw || this._parseImagePromptText(contentRaw).description || prompt;
        const parsedCandidates = [imageDescriptionRaw, imagePromptRaw, contentRaw]
            .map(value => this._parseImagePromptText(value))
            .filter(parsed => parsed.description && parsed.prompt && parsed.description !== parsed.prompt);
        const splitCandidate = parsedCandidates.find(parsed => !this._hasCjkText(parsed.prompt)) || parsedCandidates[0];

        if (splitCandidate) {
            const descriptionLooksRaw = !description
                || description === prompt
                || this._looksLikeImagePromptMarkup(description)
                || (this._hasCjkText(description) && !this._hasCjkText(splitCandidate.prompt) && description.includes(splitCandidate.prompt));
            const promptLooksBad = !prompt
                || this._looksLikeImagePromptMarkup(prompt)
                || (this._hasCjkText(prompt) && !this._hasCjkText(splitCandidate.prompt));

            if (descriptionLooksRaw) description = splitCandidate.description;
            if (promptLooksBad) prompt = splitCandidate.prompt;
        }

        return {
            description: String(description || fallback).trim() || fallback,
            prompt: String(prompt || fallback).trim() || fallback
        };
    },

    _looksLikeImagePromptMarkup(value = '') {
        return /^\s*\[(?:用户照片|个人图片|图片|视频)\]/i.test(String(value || '').trim())
            || /^\s*[（(][\s\S]+[）)]\s*[（(][\s\S]+[）)]\s*$/.test(String(value || '').trim());
    },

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
            const group = this._readBracketGroupAt(raw, scanIndex);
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
    },


    _hasCjkText(value = '') {
        return /[\u3400-\u9fff\u3040-\u30ff\uac00-\ud7af]/.test(String(value || ''));
    },

    _isWechatImageProviderOpenAI() {
        const imageManager = window.VirtualPhone?.imageGenerationManager;
        if (imageManager?.resolveProvider) {
            return String(imageManager.resolveProvider({ app: 'wechat' }) || '').trim().toLowerCase() === 'openai';
        }
        const storage = this.app?.storage || window.VirtualPhone?.storage;
        const appBindingsRaw = storage?.get?.('phone-image-provider-app-bindings');
        let appBindings = {};
        try {
            appBindings = typeof appBindingsRaw === 'string' ? JSON.parse(appBindingsRaw || '{}') : (appBindingsRaw || {});
        } catch (_e) {
            appBindings = {};
        }
        return String(appBindings?.wechat || storage?.get?.('phone-image-provider') || 'novelai').trim().toLowerCase() === 'openai';
    },

    _formatImagePromptTagForPrompt(msg = {}) {
        const mediaType = msg.useUserReference ? '用户照片' : (msg.usePersonalReference ? '个人图片' : (msg.mediaType || '图片'));
        const promptText = String(msg.imagePrompt || msg.content || '待生成图片').trim() || '待生成图片';
        const descriptionText = String(msg.imageDescription || '').trim();
        if (descriptionText && descriptionText !== promptText) {
            return `[${mediaType}]（${descriptionText}）（${promptText}）`;
        }
        return `[${mediaType}]（${promptText}）`;
    },

    _getDefaultMusicCover() {
        const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#1ed760"/><stop offset="1" stop-color="#6a5cff"/></linearGradient></defs><rect width="96" height="96" rx="16" fill="url(#g)"/><path d="M60 22v34.5a11 11 0 1 1-5-9.2V31l-24 5v27.5a11 11 0 1 1-5-9.2V30l34-8Z" fill="white" fill-opacity=".9"/></svg>';
        return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
    },

    async _ensureMusicAppForInvite() {
        if (window.VirtualPhone?.musicApp) return window.VirtualPhone.musicApp;
        try {
            const module = await import('../music/music-app.js');
            // [v2.34.0] await 之后必须**重查**槽位：上面那次检查发生在 await 之前，
            //   而 await 期间另一个入口（微信音乐卡片注入 / 应用面板打开音乐）可能
            //   已经把实例建好并写回 —— check-then-act 竞态会在此构造出**第二个
            //   同名实例**：旧实例的 music-view 域被域表钉住（250ms 进度轮询继续跑），
            //   它在回收账本 / 过早账本 / 成因账 / 复原次数四本账上**一笔都记不到**
            //   （重复建域这条路径上回收根本没发生过）。v2.34 的重复存活域读数就是
            //   为这种形态准备的，但根治办法是在赋值前重查。
            if (window.VirtualPhone?.musicApp) return window.VirtualPhone.musicApp;
            window.VirtualPhone.musicApp = new module.MusicApp(this.app.phoneShell, window.VirtualPhone?.storage || this.app.storage);
            window.VirtualPhone.musicApp.initFloatingWidget?.();
            return window.VirtualPhone.musicApp;
        } catch (error) {
            console.error('加载音乐播放器失败:', error);
            return null;
        }
    },

    async acceptMusicInvite(messageId = '') {
        const chatId = this.app.currentChat?.id || '';
        const messages = this.app.wechatData.getMessages(chatId) || [];
        const message = messages.find(item => String(item?.id || '') === String(messageId));
        if (!message) return;

        const invite = message.musicInvite || {};
        const songName = String(invite.songName || message.songName || '').trim();
        const artist = String(invite.artist || message.artist || '').trim();
        if (!songName) return;

        const musicApp = await this._ensureMusicAppForInvite();
        const playedSong = await musicApp?.musicData?.playSongByName?.(songName, artist, {
            pic: invite.cover || message.cover || null
        });
        if (!playedSong) {
            this.app.phoneShell?.showNotification('音乐', '这首歌暂时无法播放', '⚠️');
            return;
        }

        const resolvedSongName = String(playedSong.name || songName).trim() || songName;
        const resolvedArtist = String(playedSong.artist || artist || '').trim();
        const contact = this.app.wechatData.getContactByName?.(message.from)
            || this.app.wechatData.getContact?.(this.app.currentChat?.contactId)
            || this.app.currentChat
            || {};
        const snapshot = musicApp.musicData.getListeningSnapshot?.() || {
            songName: resolvedSongName,
            artist: resolvedArtist,
            cover: invite.cover || message.cover || ''
        };
        snapshot.sourceMessageId = String(messageId || '').trim();
        this.app.wechatData.startMusicListening?.(chatId, contact, snapshot);
        this.app.wechatData.updateMessageById(chatId, messageId, {
            musicInviteStatus: 'accepted',
            content: `已接受一起听《${resolvedSongName}》${resolvedArtist ? ` - ${resolvedArtist}` : ''}`,
            musicInvite: {
                ...invite,
                songName: resolvedSongName,
                artist: resolvedArtist,
                cover: snapshot.cover || playedSong.pic || invite.cover || ''
            }
        });
        this.app.syncMusicListenHeaderIndicator?.(chatId);
        this.smartUpdateMessages(this.app.wechatData.getMessages(chatId), this.app.wechatData.getUserInfo(), { chatId });
    },

    rejectMusicInvite(messageId = '') {
        const chatId = this.app.currentChat?.id || '';
        const message = (this.app.wechatData.getMessages(chatId) || [])
            .find(item => String(item?.id || '') === String(messageId));
        if (!message) return;
        const invite = message.musicInvite || {};
        const songName = String(invite.songName || message.songName || '').trim() || '这首歌';
        const artist = String(invite.artist || message.artist || '').trim();
        this.app.wechatData.updateMessageById(chatId, messageId, {
            musicInviteStatus: 'rejected',
            content: `已拒绝一起听《${songName}》${artist ? ` - ${artist}` : ''}`
        });
        this.smartUpdateMessages(this.app.wechatData.getMessages(chatId), this.app.wechatData.getUserInfo(), { chatId });
    },

    renderTwemojiEmoji(emoji, size = 24, inline = true) {
        if (!emoji) return '';
        const src = this.getTwemojiUrl(emoji);
        const display = inline ? 'inline-block' : 'block';
        const verticalAlign = inline ? 'vertical-align:text-bottom;' : '';
        return `<img src="${src}" alt="${emoji}" draggable="false" class="twemoji-img" style="width:${size}px;height:${size}px;${verticalAlign}display:${display};object-fit:contain;" onerror="this.replaceWith(document.createTextNode(this.alt))">`;
    },

    renderMorePanel() {
        const isGroupChat = this.app.currentChat?.type === 'group';
        const voiceLabel = isGroupChat ? '群语音' : '语音';
        const videoLabel = isGroupChat ? '群视频' : '视频';
        return `
        <div class="more-panel">
            <div class="more-grid">
                <!-- 第一排：图片、截图、蜜语、通话 -->
                <div class="more-item" data-action="image">
                    <div class="more-icon">
                        <i class="fa-solid fa-image" style="font-size: 14px;"></i>
                    </div>
                    <div class="more-name">图片</div>
                </div>

                <div class="more-item" data-action="screenshot">
                    <div class="more-icon">
                        <i class="fa-solid fa-camera-retro" style="font-size: 14px;"></i>
                    </div>
                    <div class="more-name">截图</div>
                </div>

                <div class="more-item" data-action="honey">
                    <div class="more-icon">
                        <i class="fa-solid fa-heart" style="font-size: 14px;"></i>
                    </div>
                    <div class="more-name">蜜语</div>
                </div>

                <div class="more-item" data-action="voice">
                    <div class="more-icon">
                        <i class="fa-solid fa-phone" style="font-size: 14px;"></i>
                    </div>
                    <div class="more-name">${voiceLabel}</div>
                </div>

                <div class="more-item" data-action="video">
                    <div class="more-icon">
                        <i class="fa-solid fa-video" style="font-size: 14px;"></i>
                    </div>
                    <div class="more-name">${videoLabel}</div>
                </div>

                <!-- 第二排：转账、红包 -->
                <div class="more-item" data-action="transfer">
                    <div class="more-icon">
                        <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                            <path d="M3 8l5-5v3h13v4H8v3L3 8Z"/>
                            <path d="M21 16l-5 5v-3H3v-4h13v-3l5 5Z"/>
                        </svg>
                    </div>
                    <div class="more-name">转账</div>
                </div>
                <div class="more-item" data-action="redpacket">
                    <div class="more-icon">
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                            <path d="M5 8V6.5C5 4.6 6.6 3 8.5 3h7C17.4 3 19 4.6 19 6.5V8l-7 4.6L5 8Z"/>
                            <path d="M5 9.2 12 14l7-4.8V20a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V9.2Z"/>
                            <circle cx="12" cy="13.2" r="1.7" fill="#fff"/>
                        </svg>
                    </div>
                    <div class="more-name">红包</div>
                </div>
                <div class="more-item" data-action="gift">
                    <div class="more-icon">
                        <i class="fa-solid fa-gift" style="font-size: 14px;"></i>
                    </div>
                    <div class="more-name">礼物</div>
                </div>
            </div>
            <!-- 隐藏的文件上传input（相册用，不带capture） -->
            <input type="file" id="photo-upload-input" accept="image/png, image/jpeg, image/gif, image/webp, image/*" style="display: none;">
            <!-- 隐藏的拍照input（带capture调用摄像头） -->
            <input type="file" id="camera-upload-input" accept="image/png, image/jpeg, image/gif, image/webp, image/*" capture="environment" style="display: none;">
            <div class="wechat-image-source-sheet" id="wechat-image-source-sheet" style="display:none; position:absolute; left:10px; right:10px; bottom:8px; z-index:50;">
                <div style="background:rgba(255,255,255,0.96); border:0.5px solid rgba(0,0,0,0.08); border-radius:12px; box-shadow:0 8px 24px rgba(0,0,0,0.16); overflow:hidden;">
                    <button class="wechat-image-source-btn" data-source="photo" style="width:100%; height:44px; border:none; border-bottom:0.5px solid rgba(0,0,0,0.08); background:transparent; color:#111; font-size:14px; display:flex; align-items:center; justify-content:center; gap:8px;">
                        <i class="fa-solid fa-image" style="font-size:14px;"></i><span>从相册选择</span>
                    </button>
                    <button class="wechat-image-source-btn" data-source="camera" style="width:100%; height:44px; border:none; background:transparent; color:#111; font-size:14px; display:flex; align-items:center; justify-content:center; gap:8px;">
                        <i class="fa-solid fa-camera" style="font-size:14px;"></i><span>调用摄像头</span>
                    </button>
                </div>
            </div>
        </div>
    `;
    },

    _getQuickReplyItems() {
        return [
            { key: 'image', icon: 'fa-solid fa-image', label: '图片', template: '[图片]（描述）' },
            { key: 'video', icon: 'fa-solid fa-video', label: '视频', template: '[视频]（描述）' },
            { key: 'sticker', icon: 'fa-regular fa-face-smile', label: '表情包', template: '[表情包]（描述）' },
            { key: 'voice-strip', icon: 'fa-solid fa-microphone-lines', label: '语音条', template: '[语音条]（描述）' },
            { key: 'location', icon: 'fa-solid fa-location-dot', label: '定位', template: '[定位]（描述）' },
            { key: 'time', icon: 'fa-regular fa-clock', label: '时间推进', template: '[时间推进：年月日HH:MM]' }
        ];
    },

    _getQuickReplyConfig(key = '') {
        return this._getQuickReplyItems().find(item => item.key === key) || null;
    },

    _getQuickReplyInputPlaceholder() {
        const config = this._getQuickReplyConfig(this.activeQuickReplyKey);
        if (!this.showQuickReplies || !config) return '输入消息...';
        if (config.key === 'image') return '描述想发送的图片内容...';
        if (config.key === 'video') return '描述想发送的视频内容...';
        if (config.key === 'sticker') return '输入表情包关键词或描述...';
        if (config.key === 'voice-strip') return '输入要转成语音的文字...';
        if (config.key === 'location') return '输入定位名称或地址...';
        if (config.key === 'time') return '输入目标时间...';
        return '输入消息...';
    },

    _getQuickReplyDefaultTimeText() {
        const storyTime = window.VirtualPhone?.timeManager?.getCurrentStoryTime?.() || {};
        const date = String(storyTime.date || '').trim();
        const weekday = String(storyTime.weekday || '').trim();
        const time = String(storyTime.time || '').trim();
        if (date || time) return [date, weekday, time].filter(Boolean).join(' ');

        const now = new Date();
        const pad = value => String(value).padStart(2, '0');
        const weekdays = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
        return `${now.getFullYear()}年${pad(now.getMonth() + 1)}月${pad(now.getDate())}日 ${weekdays[now.getDay()]} ${pad(now.getHours())}:${pad(now.getMinutes())}`;
    },

    _makeDateFromQuickReplyParts(parts = {}) {
        const date = new Date(0);
        date.setFullYear(Number(parts.year) || 2000, Math.max(0, (Number(parts.month) || 1) - 1), Number(parts.day) || 1);
        date.setHours(Number(parts.hour) || 0, Number(parts.minute) || 0, 0, 0);
        return date;
    },

    _getQuickReplyWeekday(parts = {}) {
        const dateText = `${Number(parts.year) || 2000}年${Number(parts.month) || 1}月${Number(parts.day) || 1}日`;
        const calculated = window.VirtualPhone?.timeManager?.calculateWeekday?.(dateText);
        if (calculated) return calculated;
        const date = this._makeDateFromQuickReplyParts(parts);
        const weekdays = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
        return weekdays[date.getDay()] || '';
    },

    _shiftQuickReplyWeekday(weekday = '', offsetDays = 0) {
        const weekdays = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
        const normalized = String(weekday || '').replace('星期天', '星期日').trim();
        const index = weekdays.indexOf(normalized);
        if (index < 0) return '';
        const nextIndex = ((index + Number(offsetDays || 0)) % 7 + 7) % 7;
        return weekdays[nextIndex] || '';
    },

    _parseQuickReplyTimeParts(text = '') {
        const fallback = this._getQuickReplyDefaultTimeText();
        const source = String(text || fallback || '').trim();
        const match = source.match(/(\d{1,6})年\s*(\d{1,2})月\s*(\d{1,2})日(?:\s*(星期[一二三四五六日天]))?\s*(\d{1,2})[:：](\d{1,2})/);
        const raw = match ? match : String(fallback || '').match(/(\d{1,6})年\s*(\d{1,2})月\s*(\d{1,2})日(?:\s*(星期[一二三四五六日天]))?\s*(\d{1,2})[:：](\d{1,2})/);
        if (!raw) {
            const now = new Date();
            return {
                year: now.getFullYear(),
                month: now.getMonth() + 1,
                day: now.getDate(),
                weekday: this._getQuickReplyWeekday({ year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate() }),
                hour: now.getHours(),
                minute: now.getMinutes()
            };
        }
        const parts = {
            year: Number.parseInt(raw[1], 10) || 2000,
            month: Number.parseInt(raw[2], 10) || 1,
            day: Number.parseInt(raw[3], 10) || 1,
            weekday: String(raw[4] || '').replace('星期天', '星期日'),
            hour: Math.max(0, Math.min(23, Number.parseInt(raw[5], 10) || 0)),
            minute: Math.max(0, Math.min(59, Number.parseInt(raw[6], 10) || 0))
        };
        if (!parts.weekday) parts.weekday = this._getQuickReplyWeekday(parts);
        return parts;
    },

    _formatQuickReplyTimeParts(parts = {}) {
        const pad = value => String(Math.max(0, Number(value) || 0)).padStart(2, '0');
        const fullParts = {
            year: Number(parts.year) || 2000,
            month: Number(parts.month) || 1,
            day: Number(parts.day) || 1,
            weekday: parts.weekday || this._getQuickReplyWeekday(parts),
            hour: Math.max(0, Math.min(23, Number(parts.hour) || 0)),
            minute: Math.max(0, Math.min(59, Number(parts.minute) || 0))
        };
        return `${fullParts.year}年${pad(fullParts.month)}月${pad(fullParts.day)}日 ${fullParts.weekday} ${pad(fullParts.hour)}:${pad(fullParts.minute)}`;
    },

    _offsetQuickReplyDateParts(parts = {}, offsetDays = 0) {
        const date = this._makeDateFromQuickReplyParts(parts);
        date.setDate(date.getDate() + Number(offsetDays || 0));
        const next = {
            year: date.getFullYear(),
            month: date.getMonth() + 1,
            day: date.getDate(),
            hour: Number(parts.hour) || 0,
            minute: Number(parts.minute) || 0
        };
        next.weekday = this._shiftQuickReplyWeekday(parts.weekday, offsetDays) || this._getQuickReplyWeekday(next);
        return next;
    },


    _buildQuickReplySendText(text = '', key = this.activeQuickReplyKey) {
        const payload = this._extractQuickReplyPayload(text, key);
        if (!payload) return '';
        switch (key) {
            case 'image':
                return `[图片]（${payload}）`;
            case 'video':
                return `[视频]（${payload}）`;
            case 'sticker':
                return `[表情包]（${payload}）`;
            case 'voice-strip':
                return `[语音条]（${payload}）`;
            case 'location':
                return `[定位]（${payload}）`;
            case 'time':
                return `[时间推进：${payload}]`;
            default:
                return payload;
        }
    },

    _resolveQuickReplySendText(text = '') {
        const key = String(this.activeQuickReplyKey || '').trim();
        if (!this.showQuickReplies || !this._getQuickReplyConfig(key)) return String(text || '').trim();
        return this._buildQuickReplySendText(text, key);
    },

    _activateQuickReply(key = '') {
        const config = this._getQuickReplyConfig(key);
        if (!config) return;
        const currentInput = this.getCurrentWechatView?.().querySelector('#chat-input') || document.getElementById('chat-input');
        const source = String(currentInput?.value ?? this.inputText ?? '');
        this.activeQuickReplyKey = config.key;
        this.showQuickReplies = true;
        this.showEmoji = false;
        this.showMore = false;
        this._setCustomEmojiSelectionMode(false);
        if (config.key === 'time') {
            if (!String(this.quickReplyTimeText || '').trim()) {
                this.quickReplyTimeText = this._getQuickReplyDefaultTimeText();
            }
            this.app.render();
            setTimeout(() => this._scrollQuickReplyTimeSelectionIntoView(), 0);
            return;
        }
        this.inputText = this._extractQuickReplyPayload(source, config.key);
        this.app.render();
        setTimeout(() => {
            const input = this.getCurrentWechatView?.().querySelector('#chat-input') || document.getElementById('chat-input');
            if (!input) return;
            input.focus();
            const end = input.value.length;
            if (typeof input.setSelectionRange === 'function') input.setSelectionRange(end, end);
            this._syncChatSendButton(input);
        }, 0);
    },

    _sendActiveQuickReply() {
        const currentView = this.getCurrentWechatView ? this.getCurrentWechatView() : document;
        const input = currentView.querySelector('#chat-input') || document.getElementById('chat-input');
        if (!input) return;
        if (this.activeQuickReplyKey === 'time') {
            const targetChatId = String(this.app?.currentChat?.id || '').trim();
            const timeText = String(this.quickReplyTimeText || this._getQuickReplyDefaultTimeText()).trim();
            if (!targetChatId || !timeText) return;
            const markerText = this._buildQuickReplySendText(timeText, 'time');
            if (this._handleManualTimeAdvance(input, markerText, targetChatId, { preserveDraft: true })) {
                this._suppressEmptySendUntil = Date.now() + 650;
                this.showQuickReplies = false;
                this.activeQuickReplyKey = '';
                this.quickReplyTimeText = '';
                this.app.render();
            }
            return;
        }
        if (!String(input.value || '').trim()) {
            this.app.phoneShell?.showNotification?.('提示', '请先输入内容', '⚠️');
            return;
        }
        this.handleSendClick(input);
    },

    _setQuickReplyInputText(value = '') {
        const next = String(value || '').trim();
        this.inputText = next;
        const currentView = this.getCurrentWechatView ? this.getCurrentWechatView() : document;
        const input = currentView.querySelector('#chat-input') || document.getElementById('chat-input');
        if (input) input.value = next;
        currentView.querySelectorAll('.quick-reply-live-text').forEach(el => {
            el.textContent = next || this._getQuickReplyInputPlaceholder();
        });
        this._syncChatSendButton(input);
    },

    _setQuickReplyTimeText(value = '') {
        const next = String(value || '').trim();
        this.quickReplyTimeText = next;
        const currentView = this.getCurrentWechatView ? this.getCurrentWechatView() : document;
        currentView.querySelectorAll('.quick-reply-live-text').forEach(el => {
            el.textContent = next || this._getQuickReplyDefaultTimeText();
        });
    },

    _refreshQuickReplyTimePanel(parts = null) {
        const currentView = this.getCurrentWechatView ? this.getCurrentWechatView() : document;
        const nextParts = parts || this._parseQuickReplyTimeParts(this.quickReplyTimeText || this._getQuickReplyDefaultTimeText());
        const selectedDateKey = `${nextParts.year}-${nextParts.month}-${nextParts.day}`;

        currentView.querySelectorAll('.quick-time-option').forEach(option => {
            const part = String(option.dataset.timePart || '').trim();
            let isSelected = false;
            if (part === 'date') {
                const optionDateKey = `${option.dataset.year}-${option.dataset.month}-${option.dataset.day}`;
                isSelected = optionDateKey === selectedDateKey;
            } else if (part === 'hour') {
                isSelected = Number.parseInt(option.dataset.value || '-1', 10) === nextParts.hour;
            } else if (part === 'minute') {
                isSelected = Number.parseInt(option.dataset.value || '-1', 10) === nextParts.minute;
            }

            option.style.background = isSelected ? 'var(--rp34-js-blue-soft, rgba(31,122,255,0.1))' : 'transparent';
            option.style.color = isSelected ? 'var(--rp34-js-blue, #1f7aff)' : 'var(--rp34-js-label-3, #aeb4bd)';
            option.style.fontWeight = isSelected ? '700' : '500';
            option.dataset.selected = isSelected ? 'true' : 'false';
            option.setAttribute('aria-selected', isSelected ? 'true' : 'false');
        });
    },

    _clearQuickReplyTimeScrollTimers() {
        if (!this._quickTimeScrollTimers) return;
        this._quickTimeScrollTimers.forEach(timer => clearTimeout(timer));
        this._quickTimeScrollTimers.clear();
    },

    _handleQuickReplyTimeOption(optionEl) {
        if (!optionEl) return;
        const part = String(optionEl.dataset.timePart || '').trim();
        const parts = this._parseQuickReplyTimeParts(this.quickReplyTimeText || this._getQuickReplyDefaultTimeText());
        if (part === 'date') {
            parts.year = Number.parseInt(optionEl.dataset.year || parts.year, 10) || parts.year;
            parts.month = Number.parseInt(optionEl.dataset.month || parts.month, 10) || parts.month;
            parts.day = Number.parseInt(optionEl.dataset.day || parts.day, 10) || parts.day;
            parts.weekday = String(optionEl.dataset.weekday || '') || this._getQuickReplyWeekday(parts);
        } else if (part === 'hour') {
            parts.hour = Math.max(0, Math.min(23, Number.parseInt(optionEl.dataset.value || parts.hour, 10) || 0));
        } else if (part === 'minute') {
            parts.minute = Math.max(0, Math.min(59, Number.parseInt(optionEl.dataset.value || parts.minute, 10) || 0));
        }
        this._setQuickReplyTimeText(this._formatQuickReplyTimeParts(parts));
        this._refreshQuickReplyTimePanel(parts);
    },

    _getCenteredQuickTimeOption(columnEl) {
        if (!columnEl) return null;
        const options = Array.from(columnEl.querySelectorAll('.quick-time-option'));
        if (options.length === 0) return null;
        const columnRect = columnEl.getBoundingClientRect();
        const centerY = columnRect.top + columnRect.height / 2;
        let best = null;
        let bestDistance = Number.POSITIVE_INFINITY;
        options.forEach(option => {
            const rect = option.getBoundingClientRect();
            const optionCenter = rect.top + rect.height / 2;
            const distance = Math.abs(optionCenter - centerY);
            if (distance < bestDistance) {
                bestDistance = distance;
                best = option;
            }
        });
        return best;
    },

    _handleQuickReplyTimeColumnScroll(columnEl) {
        if (!columnEl) return;
        const key = String(columnEl.dataset.timeColumn || Math.random());
        if (this._quickTimeScrollTimers.has(key)) {
            clearTimeout(this._quickTimeScrollTimers.get(key));
        }
        const timer = setTimeout(() => {
            this._quickTimeScrollTimers.delete(key);
            const centered = this._getCenteredQuickTimeOption(columnEl);
            if (centered) this._handleQuickReplyTimeOption(centered);
        }, 140);
        this._quickTimeScrollTimers.set(key, timer);
    },

    _scrollQuickReplyTimeSelectionIntoView() {
        const currentView = this.getCurrentWechatView ? this.getCurrentWechatView() : document;
        currentView.querySelectorAll('.quick-time-column').forEach(column => {
            const selected = column.querySelector('.quick-time-option[data-selected="true"], .quick-time-option[aria-selected="true"], .quick-time-option[style*="font-weight:700"]');
            if (!selected) return;
            const top = selected.offsetTop - Math.max(0, (column.clientHeight - selected.clientHeight) / 2);
            column.scrollTop = Math.max(0, top);
        });
    },

    renderQuickReplyPanel() {
        const items = this._getQuickReplyItems();
        const activeKey = this.activeQuickReplyKey || 'image';
        const active = this._getQuickReplyConfig(activeKey) || items[0];
        const isTime = active.key === 'time';
        const inputText = active.key === 'time'
            ? (String(this.quickReplyTimeText || '').trim() || this._getQuickReplyDefaultTimeText())
            : this._extractQuickReplyPayload(this.inputText, active.key);
        const safeInputText = this._escapeHtml(inputText);
        const quickPreview = (() => {
            if (active.key === 'video') {
                return `<div style="width:58px;height:58px;border-radius:10px;overflow:hidden;background:linear-gradient(160deg,#f3b37b,#7895c9);display:flex;align-items:center;justify-content:center;color:#fff;box-shadow:inset 0 0 0 1px rgba(255,255,255,0.4);"><span style="width:26px;height:26px;border-radius:50%;border:2px solid rgba(255,255,255,0.9);display:flex;align-items:center;justify-content:center;"><i class="fa-solid fa-play" style="font-size:10px;margin-left:2px;"></i></span></div>`;
            }
            if (active.key === 'sticker') {
                return `<div style="width:58px;height:58px;border-radius:14px;background:linear-gradient(145deg,#fff7d6,#e9f3ff);display:flex;align-items:center;justify-content:center;color:#ff9f0a;font-size:25px;border:0.5px solid rgba(0,0,0,0.06);"><i class="fa-regular fa-face-laugh-beam"></i></div>`;
            }
            if (active.key === 'voice-strip') {
                return `<div style="height:34px;border-radius:17px;background:linear-gradient(90deg,#eef5ff,#f8fbff);display:flex;align-items:center;gap:7px;padding:0 9px;color:#2f80ff;border:0.5px solid rgba(47,128,255,0.08);"><span style="width:24px;height:24px;border-radius:50%;background:#e3f0ff;display:flex;align-items:center;justify-content:center;font-size:12px;"><i class="fa-solid fa-microphone"></i></span><span style="flex:1;height:20px;background:repeating-linear-gradient(90deg,#2f80ff 0 2px,transparent 2px 7px);opacity:.75;border-radius:10px;clip-path:polygon(0 40%,4% 25%,8% 60%,12% 20%,16% 70%,20% 35%,24% 55%,28% 15%,32% 78%,36% 32%,40% 48%,44% 28%,48% 68%,52% 40%,56% 55%,60% 18%,64% 76%,68% 38%,72% 58%,76% 26%,80% 66%,84% 36%,88% 52%,92% 30%,96% 58%,100% 42%);"></span><span style="font-size:10px;color:#8b96a8;">00:00</span></div>`;
            }
            if (active.key === 'location') {
                return `<div style="width:58px;height:58px;border-radius:11px;background:linear-gradient(145deg,#eef6ff,#f8fbff);display:flex;align-items:center;justify-content:center;color:#1f7aff;border:0.5px solid rgba(0,0,0,0.06);"><i class="fa-solid fa-location-dot" style="font-size:25px;"></i></div>`;
            }
            return `<div style="width:58px;height:58px;border-radius:10px;background:linear-gradient(145deg,#eef6ff,#f8fbff);position:relative;overflow:hidden;border:0.5px solid rgba(0,0,0,0.06);"><div style="position:absolute;left:0;right:0;bottom:0;height:36px;background:linear-gradient(135deg,#9ecbff,#d6eaff);clip-path:polygon(0 100%,32% 36%,54% 66%,76% 30%,100% 72%,100% 100%);"></div><div style="position:absolute;right:12px;top:12px;width:16px;height:16px;border-radius:50%;background:#b7d9ff;"></div></div>`;
        })();
        const timeParts = this._parseQuickReplyTimeParts(inputText);
        const selectedDateKey = `${timeParts.year}-${timeParts.month}-${timeParts.day}`;
        const selectedStyle = 'background:rgba(31,122,255,0.1);color:#1f7aff;font-weight:700;';
        const normalStyle = 'background:transparent;color:#aeb4bd;font-weight:500;';
        const dateOptionsHtml = Array.from({ length: 15 }, (_, index) => {
            const offset = index - 7;
            const parts = this._offsetQuickReplyDateParts(timeParts, offset);
            const key = `${parts.year}-${parts.month}-${parts.day}`;
            const isSelected = key === selectedDateKey;
            const label = `${parts.month}月${parts.day}日 ${parts.weekday || ''}`;
            return `<button type="button" class="quick-time-option" data-time-part="date" data-year="${parts.year}" data-month="${parts.month}" data-day="${parts.day}" data-weekday="${this._escapeHtml(parts.weekday || '')}" data-selected="${isSelected ? 'true' : 'false'}" aria-selected="${isSelected ? 'true' : 'false'}" style="height:24px;border:none;border-radius:7px;${isSelected ? selectedStyle : normalStyle}font-size:12px;white-space:nowrap;">${this._escapeHtml(label)}</button>`;
        }).join('');
        const hourOptionsHtml = Array.from({ length: 24 }, (_, hour) => {
            const isSelected = hour === timeParts.hour;
            return `<button type="button" class="quick-time-option" data-time-part="hour" data-value="${hour}" data-selected="${isSelected ? 'true' : 'false'}" aria-selected="${isSelected ? 'true' : 'false'}" style="height:24px;border:none;border-radius:7px;${isSelected ? selectedStyle : normalStyle}font-size:12px;">${String(hour).padStart(2, '0')}</button>`;
        }).join('');
        const minuteOptionsHtml = Array.from({ length: 60 }, (_, minute) => {
            const isSelected = minute === timeParts.minute;
            return `<button type="button" class="quick-time-option" data-time-part="minute" data-value="${minute}" data-selected="${isSelected ? 'true' : 'false'}" aria-selected="${isSelected ? 'true' : 'false'}" style="height:24px;border:none;border-radius:7px;${isSelected ? selectedStyle : normalStyle}font-size:12px;">${String(minute).padStart(2, '0')}</button>`;
        }).join('');

        const timePanel = `
            <div style="text-align:center;padding:10px 10px 9px;">
                <div style="font-size:15px;font-weight:700;color:#111;line-height:1.25;">时间推进</div>
                <div style="font-size:10px;color:#9ca3af;margin-top:1px;">选择目标时间</div>
                <div class="quick-reply-live-text" style="margin:6px auto 8px;max-width:238px;height:32px;border-radius:8px;background:rgba(245,249,255,0.92);border:0.5px solid rgba(47,128,255,0.18);display:flex;align-items:center;justify-content:center;color:#1f7aff;font-size:14px;font-weight:600;">${safeInputText || this._escapeHtml(this._getQuickReplyDefaultTimeText())}</div>
                <div style="margin:0 auto 8px;max-width:282px;height:76px;border-radius:13px;background:rgba(255,255,255,0.72);border:0.5px solid rgba(0,0,0,0.07);display:grid;grid-template-columns:1.15fr 0.72fr 0.72fr;align-items:stretch;color:#aeb4bd;font-size:11px;overflow:hidden;position:relative;">
                    <div class="quick-time-column" data-time-column="date" style="display:flex;flex-direction:column;gap:3px;overflow-y:auto;padding:27px 5px;scrollbar-width:none;touch-action:pan-y;overscroll-behavior:contain;">${dateOptionsHtml}</div>
                    <div class="quick-time-column" data-time-column="hour" style="display:flex;flex-direction:column;gap:3px;overflow-y:auto;padding:27px 5px;border-left:0.5px solid #e5eaf2;border-right:0.5px solid #e5eaf2;scrollbar-width:none;touch-action:pan-y;overscroll-behavior:contain;">${hourOptionsHtml}</div>
                    <div class="quick-time-column" data-time-column="minute" style="display:flex;flex-direction:column;gap:3px;overflow-y:auto;padding:27px 5px;scrollbar-width:none;touch-action:pan-y;overscroll-behavior:contain;">${minuteOptionsHtml}</div>
                </div>
                <div style="display:flex;justify-content:center;gap:10px;padding-top:1px;">
                    <button type="button" class="quick-reply-cancel" style="width:72px;height:28px;border:none;border-radius:9px;background:rgba(245,245,247,0.96);color:#111;font-size:12px;font-weight:600;">取消</button>
                    <button type="button" class="quick-reply-send" style="width:82px;height:28px;border:none;border-radius:9px;background:#1f7aff;color:#fff;font-size:12px;font-weight:600;">确定</button>
                </div>
            </div>
        `;

        const mediaPanel = `
            <div style="padding:10px 10px 11px;">
                <div style="font-size:15px;font-weight:700;color:#111;margin:0 0 6px 0;">发送${this._escapeHtml(active.label)}</div>
                <div style="display:grid;grid-template-columns:minmax(0,1fr) auto;gap:10px;align-items:stretch;">
                    <div class="quick-reply-live-text" style="min-height:58px;max-height:58px;overflow:hidden;border-radius:10px;background:rgba(255,255,255,0.7);border:0.5px solid rgba(0,0,0,0.1);box-shadow:0 1px 4px rgba(0,0,0,0.04);padding:9px;color:#9ca3af;font-size:12px;line-height:1.4;">${safeInputText || this._escapeHtml(this._getQuickReplyInputPlaceholder())}</div>
                    <div style="display:flex;align-items:center;justify-content:center;">${quickPreview}</div>
                </div>
            </div>
        `;

        return `
        <div class="quick-reply-panel" style="padding:6px 10px 7px;background:transparent;display:flex;flex-direction:column;gap:9px;touch-action:pan-y;overscroll-behavior:contain;">
            <div class="quick-reply-editor-card" style="background:rgba(255,255,255,0.94);backdrop-filter:blur(28px) saturate(180%);-webkit-backdrop-filter:blur(28px) saturate(180%);border:0.5px solid rgba(255,255,255,0.76);border-radius:18px;box-shadow:0 7px 20px rgba(0,0,0,0.09);overflow:hidden;">
                ${isTime ? timePanel : mediaPanel}
            </div>
            <div class="quick-reply-shortcut-card" style="display:grid; grid-template-columns:repeat(6, minmax(0, 1fr)); gap:6px; padding:7px 4px 3px; background:rgba(255,255,255,0.86);backdrop-filter:blur(22px) saturate(170%);-webkit-backdrop-filter:blur(22px) saturate(170%);border:0.5px solid rgba(255,255,255,0.72);border-radius:15px;box-shadow:0 4px 14px rgba(0,0,0,0.06);">
                ${items.map(item => `
                    <button class="quick-reply-item" data-quick-key="${this._escapeHtml(item.key)}" title="${item.template}" style="
                        min-width:0;
                        border:none;
                        background:transparent;
                        padding:0;
                        display:flex;
                        flex-direction:column;
                        align-items:center;
                        gap:3px;
                        color:${item.key === active.key ? '#1f7aff' : '#555'};
                        cursor:pointer;
                    ">
                        <span style="width:32px; height:32px; border-radius:10px; background:${item.key === active.key ? 'rgba(31,122,255,0.1)' : 'rgba(255,255,255,0.9)'}; border:${item.key === active.key ? '0.5px solid rgba(31,122,255,0.65)' : '0.5px solid rgba(255,255,255,0.7)'}; box-shadow:0 1px 5px rgba(0,0,0,0.08); display:flex; align-items:center; justify-content:center;">
                            <i class="${item.icon}" style="font-size:13px;"></i>
                        </span>
                        <span style="font-size:10px; line-height:1.1; color:${item.key === active.key ? '#1f7aff' : '#666'}; white-space:nowrap;">${item.label}</span>
                    </button>
                `).join('')}
            </div>
        </div>
    `;
    },

    parseEmoji(text) {
        const emojiMap = {
            '[微笑]': '😊',
            '[撇嘴]': '😥',
            '[色]': '😍',
            '[发呆]': '😳',
            '[得意]': '😏',
            '[流泪]': '😭',
            '[害羞]': '😊',
            '[闭嘴]': '🤐',
            '[睡]': '😴',
            '[大哭]': '😭',
            '[尴尬]': '😅',
            '[发怒]': '😠',
            '[调皮]': '😜',
            '[呲牙]': '😁',
            '[惊讶]': '😮',
            '[难过]': '😔',
            '[酷]': '😎',
            '[冷汗]': '😰',
            '[抓狂]': '😤',
            '[吐]': '🤮'
        };

        let result = this._escapeHtml(text);
        result = replacePhoneInlineEmojiTokens(result, {
            size: 16,
            className: 'wechat-inline-system-emoji'
        });
        // 0️⃣ 文本内联表情包：[表情包](关键词) / [表情包]（关键词）
        // 单独一整条的表情包消息会在数据层被识别为 `sticker` 类型，不走这里
        // 这里与单条表情包保持一致：本地自定义表情 -> ALAPI -> 关键词占位卡片
        const inlineNamedStickerRegex = /\[([^\]\r\n]{1,40})\]\s*[（(]\s*((?:https?:)?\/\/[^)）\s]+)\s*[)）]/gi;
        result = result.replace(inlineNamedStickerRegex, (full, labelRaw, urlRaw) => {
            const label = String(labelRaw || '').trim();
            if (this.isReservedStickerLabel(label)) return full;
            const directStickerUrl = this.normalizeStickerDirectImageUrl(urlRaw);
            if (!directStickerUrl) return full;
            return `<span class="wechat-inline-custom-sticker" style="display:inline-flex;align-items:center;vertical-align:text-bottom;line-height:0;">${this.renderDirectStickerImage(directStickerUrl, label || '表情包', { maxHeight: 56, inline: true })}</span>`;
        });

        const inlineStickerRegex = /\[表情包\]\s*[（(]\s*([^)）\n]+?)\s*[)）]/g;
        result = result.replace(inlineStickerRegex, (_, keywordRaw) => {
            const keyword = String(keywordRaw || '').trim();
            if (!keyword) return '';

            const directStickerUrl = this.normalizeStickerDirectImageUrl(keyword);
            if (directStickerUrl) {
                return `<span class="wechat-inline-custom-sticker" style="display:inline-flex;align-items:center;vertical-align:text-bottom;line-height:0;">${this.renderDirectStickerImage(directStickerUrl, '表情包', { maxHeight: 56, inline: true })}</span>`;
            }

            const matchedCustomEmoji = this.findCustomEmojiByKeyword(keyword);
            if (matchedCustomEmoji?.image) {
                return `<span class="wechat-inline-custom-sticker" style="display:inline-flex;align-items:center;vertical-align:text-bottom;line-height:0;">${this.renderCustomEmojiStickerImage(matchedCustomEmoji, { maxHeight: 56, inline: true })}</span>`;
            }

            const stickerCacheKey = this.buildStickerCacheKey(keyword);
            return `<span class="wechat-inline-sticker"
                data-key="${this.escapeInlineStickerAttr(stickerCacheKey)}"
                data-keyword="${this.escapeInlineStickerAttr(keyword)}"
                data-fallback-size="56"
                data-image-size="56"
                style="display:inline-flex;align-items:center;justify-content:center;vertical-align:text-bottom;line-height:1.2;background:transparent;padding:0;">
                ${this.buildStickerKeywordFallbackMarkup(keyword, 56)}
            </span>`;
        });

        // 1️⃣ 替换系统表情
        for (let emoji in emojiMap) {
            result = result.split(emoji).join(emojiMap[emoji]);
        }

        // 2️⃣ 替换自定义表情
        const customEmojis = this.app.wechatData.getCustomEmojis();
        customEmojis.forEach(emoji => {
            const pattern = `[${this._escapeHtml(emoji.name)}]`;
            if (result.includes(pattern)) {
                result = result.split(pattern).join(
                    `<img src="${this.escapeInlineStickerAttr(emoji.image || '')}" style="width:16px;height:16px;vertical-align:text-bottom;border-radius:4px;" alt="${this._escapeHtml(emoji.name || '')}" title="${this._escapeHtml(emoji.name || '')}">`
                );
            }
        });

        // 3️⃣ 将 Unicode emoji 统一渲染为 Twemoji 图片（仅替换纯文本，避免破坏已有 HTML 标签）
        result = this.renderTwemojiOutsideHtml(result, 16);

        return result;
    },

    normalizeCustomEmojiKeyword(value) {
        return String(value || '')
            .trim()
            .toLowerCase()
            .replace(/[【】\[\]（）(){}<>《》「」『』"'“”‘’]/g, '')
            .replace(/\s+/g, '');
    },

    findCustomEmojiByKeyword(keyword) {
        const normalizedKeyword = this.normalizeCustomEmojiKeyword(keyword);
        if (!normalizedKeyword) return null;

        const customEmojis = Array.isArray(this.app?.wechatData?.getCustomEmojis?.())
            ? this.app.wechatData.getCustomEmojis()
            : [];

        const normalizedFields = (emoji) => [
            emoji?.name,
            emoji?.description
        ].map(value => this.normalizeCustomEmojiKeyword(value)).filter(Boolean);

        const exactMatch = customEmojis.find(emoji =>
            normalizedFields(emoji).some(field => field === normalizedKeyword)
        );
        if (exactMatch) return exactMatch;

        return customEmojis.find(emoji =>
            normalizedFields(emoji).some(field =>
                field.length >= 2
                && normalizedKeyword.length >= 2
                && (field.includes(normalizedKeyword) || normalizedKeyword.includes(field))
            )
        ) || null;
    },

    normalizeStickerDirectImageUrl(rawUrl) {
        const value = String(rawUrl || '').trim();
        if (!value) return '';
        const normalized = this.normalizeStickerUrl(value);
        if (!normalized) return '';
        try {
            const urlObj = new URL(normalized);
            if (!/^https?:$/i.test(urlObj.protocol)) return '';
            if (!/\.(?:png|jpe?g|gif|webp|avif|bmp|svg)(?:$|[?#])/i.test(urlObj.pathname)) return '';
            return urlObj.href;
        } catch (e) {
            return '';
        }
    },

    isReservedStickerLabel(label) {
        const key = this.normalizeCustomEmojiKeyword(label);
        return [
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
        ].some(item => this.normalizeCustomEmojiKeyword(item) === key);
    },

    parseDirectNamedStickerToken(content = '') {
        const match = String(content || '').trim().match(/^\[([^\]\r\n]{1,40})\]\s*[（(]\s*((?:https?:)?\/\/[^)）\s]+)\s*[)）]\s*$/i);
        if (!match) return null;
        const label = String(match[1] || '').trim();
        if (!label || this.isReservedStickerLabel(label)) return null;
        const url = this.normalizeStickerDirectImageUrl(match[2]);
        if (!url) return null;
        return { label, url };
    },

    renderDirectStickerImage(imageUrl, label = '表情包', { maxHeight = 156, inline = false } = {}) {
        const safeUrl = this.escapeInlineStickerAttr(imageUrl || '');
        const safeLabel = this._escapeHtml(String(label || '表情包'));
        const height = Math.max(20, Number(maxHeight) || 156);
        const borderRadius = inline ? 6 : 8;
        return `<img src="${safeUrl}" alt="${safeLabel}" title="${safeLabel}" referrerpolicy="no-referrer" style="display:block;max-width:100%;max-height:${height}px;width:auto;height:auto;border-radius:${borderRadius}px;object-fit:contain;">`;
    },

    renderCustomEmojiStickerImage(emoji, { maxHeight = 156, inline = false } = {}) {
        const safeUrl = this.escapeInlineStickerAttr(emoji?.image || '');
        const safeName = this._escapeHtml(String(emoji?.description || emoji?.name || '表情包'));
        const height = Math.max(20, Number(maxHeight) || 156);
        const borderRadius = inline ? 6 : 8;
        return `<img src="${safeUrl}" alt="${safeName}" title="${safeName}" style="display:block;max-width:100%;max-height:${height}px;width:auto;height:auto;border-radius:${borderRadius}px;object-fit:contain;">`;
    },

    _bindCustomEmojiImageRecovery(item) {
        const img = item?.querySelector?.('img[data-custom-emoji-src]');
        if (!img) return;

        let retried = false;
        const showFallback = () => {
            img.removeEventListener('error', handleError);
            img.hidden = true;
            item.classList.add('is-broken');
            if (!item.querySelector('.custom-emoji-broken-placeholder')) {
                const placeholder = document.createElement('span');
                placeholder.className = 'custom-emoji-broken-placeholder';
                placeholder.setAttribute('aria-label', '表情图片失效');
                placeholder.innerHTML = '<i class="fa-regular fa-image" aria-hidden="true"></i>';
                item.appendChild(placeholder);
            }
        };
        const handleError = () => {
            const source = String(img.dataset.customEmojiSrc || '').trim();
            if (!retried && /^\/backgrounds\/phone_[^?#]+/i.test(source)) {
                retried = true;
                const separator = source.includes('?') ? '&' : '?';
                img.src = `${source}${separator}phone_emoji_retry=${Date.now()}`;
                return;
            }
            showFallback();
        };

        img.addEventListener('error', handleError);
        if (img.complete && img.naturalWidth === 0) Promise.resolve().then(handleError);
    },

    renderTwemojiOutsideHtml(text, size = 16) {
        const source = String(text || '');
        if (!source) return source;

        const twemojiRegex = /(?:\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic})*|\p{Regional_Indicator}{2}|[#*0-9]\uFE0F?\u20E3)/gu;
        const segments = source.split(/(<[^>]+>)/g);

        return segments.map(segment => {
            if (!segment) return segment;
            if (segment.startsWith('<') && segment.endsWith('>')) return segment;
            return segment.replace(twemojiRegex, (emoji) => this.renderTwemojiEmoji(emoji, size, true));
        }).join('');
    },

    getSystemEmojiByStickerKeyword(keyword) {
        const raw = String(keyword || '').trim();
        if (!raw) return '';

        const norm = raw.toLowerCase().replace(/\s+/g, '');
        const exactMap = {
            '挑眉': '😏',
            '坏笑': '😏',
            '得意': '😏',
            '斜眼': '😏',
            '白眼': '🙄',
            '微笑': '😊',
            '笑': '😊',
            '大笑': '😁',
            '偷笑': '🤭',
            '害羞': '😊',
            '无语': '😅',
            '捂脸': '🤦',
            '流泪': '😭',
            '大哭': '😭',
            '委屈': '🥺',
            '可怜': '🥺',
            '生气': '😠',
            '发怒': '😠',
            '惊讶': '😮',
            '震惊': '😮',
            '疑惑': '🤔',
            '问号': '🤔',
            '亲亲': '😘',
            '色': '😍',
            '爱心眼': '😍',
            '酷': '😎',
            '晕': '😵',
            '抓狂': '😤',
            '吐': '🤮'
        };

        if (exactMap[norm]) return exactMap[norm];

        const fuzzyMap = [
            { keys: ['挑眉', '坏笑', '斜眼', '轻蔑', '嘴角'], emoji: '😏' },
            { keys: ['白眼', '翻白眼'], emoji: '🙄' },
            { keys: ['笑', '开心'], emoji: '😊' },
            { keys: ['哭', '流泪', '泪'], emoji: '😭' },
            { keys: ['气', '怒'], emoji: '😠' },
            { keys: ['惊', '震惊'], emoji: '😮' },
            { keys: ['疑惑', '问'], emoji: '🤔' }
        ];

        for (const item of fuzzyMap) {
            if (item.keys.some(k => norm.includes(k))) return item.emoji;
        }

        return '';
    },

    escapeInlineStickerAttr(value) {
        return String(value || '')
            .replace(/&/g, '&amp;')
            .replace(/"/g, '&quot;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;');
    },

    buildStickerCacheKey(keyword) {
        const tokenFlag = this.getStickerAlapiToken() ? 'token' : 'no-token';
        const normalizedKeyword = String(keyword || '').trim().toLowerCase();
        return `sticker:${tokenFlag}:${encodeURIComponent(normalizedKeyword)}`;
    },

    _getStickerPersistentStorage() {
        return window.VirtualPhone?.storage || this.app?.storage || null;
    },
};
