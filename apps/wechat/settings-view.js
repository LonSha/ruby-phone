/* ============================================================
 * apps/wechat/settings-view.js — 微信「设置」页渲染面（R27-O16 第四页）
 * ------------------------------------------------------------
 * 纯渲染：把「微信设置」整页 HTML 从 wechat-app.js 的 showSettings() 里
 *   整段搬出（原 L7150–L7679 的 setup 常量 + 巨型模板），一个字节没改，
 *   只把方法体里的 `this.` 换成入参 `app.`（传入的就是 WechatApp 实例，
 *   故 app === 原 this），返回同一段 HTML 串。事件绑定仍留在 showSettings()。
 * 为什么单开一页文件：O16 要「会话 / 联系人 / 朋友圈 / 设置」四页各自独立文件，
 *   会话=chat-view.js / 联系人=contacts-view.js / 朋友圈=moments-view.js / 设置=本件。
 * 数据口：本件不 new 任何数据实例，只经 app.wechatData 读（全仓唯一 WechatData）。
 * ============================================================ */
export function renderWechatSettingsHtml(app) {
        const promptManager = window.VirtualPhone?.promptManager;
        const prompts = promptManager?.prompts?.wechat || {};
        const shellBg = app._getMainShellBackgroundConfig();
        const settingsContentStyle = shellBg.contentBgStyle || 'background: #ededed;';
        const useWechatWorldbook = window.VirtualPhone?.worldbookManager?.getEnabled?.('wechat') ?? true;
        /* [v4.113.0 · R13-X3] 开关读数走动作条自己的 enabled()：存储键只许它一处读，这里再读一遍就是第二份口径（两处必然漂移）。 */
        const inlineActionOn = app.inlineBar ? app.inlineBar.enabled() : false;
        const userInfo = app.wechatData.getUserInfo();
        const momentsBackground = String(userInfo?.momentsBackground || '').trim();
        const chatCssState = app._ensureChatCssPresetState();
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
            const interopOn = storage.get(app.wechatData.getOnlineModeStorageKey?.() || 'wechat_online_mode');
            const onlineOnlyOn = storage.get(app.wechatData.getOnlineOnlyModeStorageKey?.() || 'wechat_online_only_mode');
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
            ${typeof app.wxPassSettingsHtml === 'function' ? app.wxPassSettingsHtml() : ''}
        </div>
    `;
    return html;
}
