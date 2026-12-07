/**
 * apps/settings/settings-views/image-generation.js — [R27-O17] 设置页「图像生成页」页的视图层
 *
 * 【这层真做的事】把 `settings-app.js` 里这一页的 `render*Section()` **整函数体逐字搬过来**：
 *   原实现里的 `this.` 逐字换成前置形参 `__app.`，其余字节不动。
 *   主文件只留同名方法做一行委派 —— 调用点、签名、返回串全不变。
 *
 * 【为什么形参叫 __app 而不是 app】函数体里本来就有叫 `app` 的局部变量
 *   （如 `APPS.map((app, index) => …)`），用具名形参会把它遮掉 —— 实测踩到：
 *   整页渲染当场 `Cannot read properties of undefined (reading getAppIcon)`。
 *   双下划线前缀在本仓是全仓无冲突的命名，故用它。
 *
 * 【搬没搬坏谁说了算】字节对拍：tests/_settings_sections_probe.mjs 取数、
 *   tests/audit/settings_sections_baseline.json 存**改前**基线，二者逐字节相同才算过。
 *
 * 【边界】本层只**拼 HTML 串**，不绑事件、不读时钟；读 storage 一律经 `__app.storage`。
 */

/* 自 settings-app.js 原文搬出（renderImageGenerationSection）：签名只多一个前置的 __app */
export function renderImageGenerationSection(__app) {
        const provider = String(__app.storage.get('phone-image-provider') || 'novelai').trim() || 'novelai';
        const enabled = __app.storage.get('phone-image-enabled') === true || __app.storage.get('phone-image-enabled') === 'true';
        const novelaiKey = __app._getImageSiteApiKey('novelai', 'official');
        const novelaiPublicKey = __app._getImageSiteApiKey('novelai', 'public');
        const novelaiCustomKey = __app._getImageSiteApiKey('novelai', 'custom');
        const openaiKey = __app._getImageSiteApiKey('openai', 'official');
        const openaiPublicKey = __app._getImageSiteApiKey('openai', 'public');
        const openaiCustomKey = __app._getImageSiteApiKey('openai', 'custom');
        const siliconflowKey = String(__app.storage.get('phone-image-siliconflow-key') || __app.storage.get('siliconflow_api_key') || '').trim();
        const novelaiModel = String(__app.storage.get('phone-image-novelai-model') || 'nai-diffusion-4-5-full').trim();
        const openaiModel = String(__app.storage.get('phone-image-openai-model') || 'gpt-image-2').trim();
        const siliconflowModel = String(__app.storage.get('phone-image-siliconflow-model') || __app.storage.get('image_generation_model') || 'Kwai-Kolors/Kolors').trim();
        const sdUrl = String(__app.storage.get('phone-image-sd-url') || 'http://127.0.0.1:7860').trim();
        const sdModel = String(__app.storage.get('phone-image-sd-model') || '').trim();
        const sdSampler = String(__app.storage.get('phone-image-sd-sampler') || 'Euler a').trim() || 'Euler a';
        const sdAuth = String(__app.storage.get('phone-image-sd-auth') || '').trim();
        const sdVae = String(__app.storage.get('phone-image-sd-vae') || '').trim();
        const sdScheduler = String(__app.storage.get('phone-image-sd-scheduler') || '').trim();
        const sdLora = String(__app.storage.get('phone-image-sd-lora') || '').trim();
        const sdHiresFix = __app.storage.get('phone-image-sd-hires-fix') === true || __app.storage.get('phone-image-sd-hires-fix') === 'true';
        const sdUpscaler = String(__app.storage.get('phone-image-sd-upscaler') || '').trim();
        const sdRestoreFaces = __app.storage.get('phone-image-sd-restore-faces') === true || __app.storage.get('phone-image-sd-restore-faces') === 'true';
        const sdADetailer = __app.storage.get('phone-image-sd-adetailer') === true || __app.storage.get('phone-image-sd-adetailer') === 'true';
        const comfyuiMode = String(__app.storage.get('phone-image-comfyui-mode') || 'local').trim() === 'remote' ? 'remote' : 'local';
        const comfyuiTransport = String(__app.storage.get('phone-image-comfyui-transport') || 'tavern').trim() === 'direct' ? 'direct' : 'tavern';
        const comfyuiUrl = String(__app.storage.get('phone-image-comfyui-url') || 'http://127.0.0.1:8188').trim();
        const comfyuiRemoteUrl = String(__app.storage.get('phone-image-comfyui-remote-url') || '').trim();
        const comfyuiModel = String(__app.storage.get('phone-image-comfyui-model') || '').trim();
        const comfyuiSampler = String(__app.storage.get('phone-image-comfyui-sampler') || 'euler').trim() || 'euler';
        const comfyuiScheduler = String(__app.storage.get('phone-image-comfyui-scheduler') || 'normal').trim() || 'normal';
        const comfyuiVae = String(__app.storage.get('phone-image-comfyui-vae') || '').trim();
        const comfyuiClip = String(__app.storage.get('phone-image-comfyui-clip') || '').trim();
        const comfyuiWorkflow = String(__app.storage.get('phone-image-comfyui-workflow') || '').trim();
        const comfyuiNodeMapping = String(__app.storage.get('phone-image-comfyui-node-mapping') || '').trim();
        const novelaiSite = String(__app.storage.get('phone-image-novelai-site') || 'official').trim() || 'official';
        const novelaiUrl = String(__app.storage.get('phone-image-novelai-url') || '').trim();
        const novelaiPublicUrl = String(__app.storage.get('phone-image-novelai-public-url') || '').trim();
        const novelaiQueueUrl = String(__app.storage.get('phone-image-novelai-queue-url') || '').trim();
        const openaiSite = String(__app.storage.get('phone-image-openai-site') || 'official').trim() || 'official';
        const openaiUrl = String(__app.storage.get('phone-image-openai-url') || '').trim();
        const openaiPublicUrl = String(__app.storage.get('phone-image-openai-public-url') || '').trim();
        const openaiPublicRelayUrl = String(__app.storage.get('phone-image-openai-public-relay-url') || '').trim();
        const openaiQuality = String(__app.storage.get('phone-image-openai-quality') || 'auto').trim() || 'auto';
        const sampler = String(__app.storage.get('phone-image-novelai-sampler') || 'k_euler').trim() || 'k_euler';
        const schedule = String(__app.storage.get('phone-image-novelai-schedule') || 'native').trim() || 'native';
        const isNovelAIV5 = /^nai-diffusion-5(?:-|$)/i.test(novelaiModel);
        const novelaiSamplers = [
            ['k_euler', 'Euler'],
            ['ddim_v3', 'DDIM'],
            ['k_dpmpp_2s_ancestral', 'DPM++ 2S Ancestral'],
            ['k_dpmpp_2m', 'DPM++ 2M'],
            ['k_euler_ancestral', 'Euler Ancestral'],
            ['k_dpmpp_2m_sde', 'DPM++ 2M SDE'],
            ['k_dpmpp_sde', 'DPM++ SDE']
        ];
        const novelaiSchedules = [
            ['native', 'native'],
            ['exponential', 'exponential'],
            ['polyexponential', 'polyexponential'],
            ['karras', 'karras']
        ];
        const sdSamplers = [
            'Euler a',
            'Euler',
            'LMS',
            'Heun',
            'DPM2',
            'DPM2 a',
            'DPM++ 2S a',
            'DPM++ 2M',
            'DPM++ SDE',
            'DPM fast',
            'DPM adaptive',
            'LMS Karras',
            'DPM2 Karras',
            'DPM2 a Karras',
            'DPM++ 2S a Karras',
            'DPM++ 2M Karras',
            'DPM++ SDE Karras',
            'DDIM',
            'PLMS'
        ];
        const samplerValue = novelaiSamplers.some(([value]) => value === sampler) ? sampler : 'k_euler';
        const scheduleValue = isNovelAIV5
            ? 'karras'
            : (novelaiSchedules.some(([value]) => value === schedule) ? schedule : 'native');
        const readImageNumber = (key, fallback, min = null, max = null, integer = true) => {
            const raw = __app.storage.get(key);
            const num = raw === null || raw === undefined || raw === '' ? NaN : Number(raw);
            let value = Number.isFinite(num) ? num : fallback;
            if (integer) value = Math.round(value);
            if (min !== null) value = Math.max(min, value);
            if (max !== null) value = Math.min(max, value);
            return value;
        };
        const readImageSizePair = (widthKey, heightKey, fallbackWidth, fallbackHeight) => {
            const widthValue = readImageNumber(widthKey, fallbackWidth, 64, 2048, true);
            const heightValue = readImageNumber(heightKey, fallbackHeight, 64, 2048, true);
            return widthValue <= 64 && heightValue <= 64
                ? { width: fallbackWidth, height: fallbackHeight }
                : { width: widthValue, height: heightValue };
        };
        const sdClipSkip = readImageNumber('phone-image-sd-clip-skip', 0, 0, 12, true);
        const sdHiresSteps = readImageNumber('phone-image-sd-hires-steps', 0, 0, 80, true);
        const sdUpscaleFactor = readImageNumber('phone-image-sd-upscale-factor', 1.5, 1, 4, false);
        const sdDenoisingStrength = readImageNumber('phone-image-sd-denoising-strength', 0.45, 0, 1, false);
        const fallbackSize = readImageSizePair('phone-image-width', 'phone-image-height', 832, 1216);
        const honeySize = readImageSizePair('phone-image-honey-width', 'phone-image-honey-height', 832, 1216);
        const wechatSize = readImageSizePair('phone-image-wechat-width', 'phone-image-wechat-height', 512, 512);
        const weiboSize = readImageSizePair('phone-image-weibo-width', 'phone-image-weibo-height', 1024, 1024);
        const diarySize = readImageSizePair('phone-image-diary-width', 'phone-image-diary-height', 512, 512);
        const width = fallbackSize.width;
        const height = fallbackSize.height;
        const honeyWidth = honeySize.width;
        const honeyHeight = honeySize.height;
        const wechatWidth = wechatSize.width;
        const wechatHeight = wechatSize.height;
        const weiboWidth = weiboSize.width;
        const weiboHeight = weiboSize.height;
        const diaryWidth = diarySize.width;
        const diaryHeight = diarySize.height;
        const readStoredNumber = (key, fallback) => {
            const raw = __app.storage.get(key);
            if (raw === null || typeof raw === 'undefined' || raw === '') return fallback;
            const value = Number(raw);
            return Number.isFinite(value) ? value : fallback;
        };
        const steps = readStoredNumber('phone-image-steps', 28);
        const scale = readStoredNumber('phone-image-scale', 6);
        const cfgRescale = readStoredNumber('phone-image-cfg-rescale', 0.2);
        const seed = Number(__app.storage.get('phone-image-seed') ?? -1);
        const debugPayload = __app.storage.get('phone-image-debug-payload') === true || __app.storage.get('phone-image-debug-payload') === 'true';
        const novelaiSkipCfgCompat = __app.storage.get('phone-image-novelai-skip-cfg-compat') !== false
            && __app.storage.get('phone-image-novelai-skip-cfg-compat') !== 'false';
        const imagePromptAppDefs = __app._getImagePromptAppDefs();
        const activeImagePromptApp = __app._normalizeImagePromptApp(__app.storage.get('phone-image-active-prompt-app') || 'honey');
        const activeImagePresetScope = __app._normalizeImagePresetScope(activeImagePromptApp);
        const imagePromptDraft = __app._getImagePromptDraft(activeImagePresetScope);
        const fixedPrompt = __app._escapeHtml(imagePromptDraft.fixedPrompt);
        const fixedPromptEnd = __app._escapeHtml(imagePromptDraft.fixedPromptEnd);
        const negativePrompt = __app._escapeHtml(imagePromptDraft.negativePrompt);
        const imagePromptPresets = __app._getImagePromptPresets(activeImagePresetScope);
        const activeImagePromptPresetId = String(__app.storage.get(`phone-image-${activeImagePresetScope}-active-prompt-preset`) || '').trim();
        const activeImagePromptPreset = imagePromptPresets.find(preset => preset.id === activeImagePromptPresetId) || null;
        const activeImagePromptPresetName = __app._escapeHtml(activeImagePromptPreset?.name || '');
        const imagePromptAppOptions = imagePromptAppDefs.map((def) => {
            const safeId = __app._escapeHtml(def.id);
            const safeName = __app._escapeHtml(def.name);
            return `<option value="${safeId}" ${def.id === activeImagePromptApp ? 'selected' : ''}>${safeName}</option>`;
        }).join('');
        const imagePromptPresetOptions = imagePromptPresets.map((preset) => {
            const safeId = __app._escapeHtml(preset.id);
            const safeName = __app._escapeHtml(preset.name);
            return `<option value="${safeId}" ${preset.id === activeImagePromptPresetId ? 'selected' : ''}>${safeName}</option>`;
        }).join('');
        const activeComfyUIApp = __app._normalizeImagePromptApp(
            __app.storage.get('phone-image-active-comfyui-app') || activeImagePromptApp
        );
        const comfyuiAppOptions = imagePromptAppDefs.map((def) => {
            const safeId = __app._escapeHtml(def.id);
            const safeName = __app._escapeHtml(def.name);
            return `<option value="${safeId}" ${def.id === activeComfyUIApp ? 'selected' : ''}>${safeName}</option>`;
        }).join('');
        const openaiImagePresets = __app._getOpenAIImagePresets(activeImagePresetScope);
        const activeOpenaiImagePresetId = String(
            __app.storage.get(`phone-image-openai-${activeImagePresetScope}-active-preset`)
            || (activeImagePresetScope === 'honey' ? __app.storage.get('phone-image-openai-active-preset') : '')
            || ''
        ).trim();
        const activeOpenaiImagePreset = openaiImagePresets.find(preset => preset.id === activeOpenaiImagePresetId) || null;
        const activeOpenaiImagePresetName = __app._escapeHtml(activeOpenaiImagePreset?.name || '');
        const openaiImagePresetOptions = openaiImagePresets.map((preset) => {
            const safeId = __app._escapeHtml(preset.id);
            const safeName = __app._escapeHtml(preset.name);
            return `<option value="${safeId}" ${preset.id === activeOpenaiImagePresetId ? 'selected' : ''}>${safeName}</option>`;
        }).join('');
        const comfyuiWorkflows = __app._getComfyUIWorkflows();
        const activeComfyUIWorkflowId = __app._getComfyUIActiveWorkflowId(activeComfyUIApp);
        const activeComfyUIWorkflow = comfyuiWorkflows.find(workflow => workflow.id === activeComfyUIWorkflowId) || null;
        const activeComfyUIWorkflowName = __app._escapeHtml(activeComfyUIWorkflow?.name || '');
        const comfyuiLoras = __app._normalizeComfyUILoras(
            activeComfyUIWorkflow?.comfyuiLoras
            ?? __app.storage.get('phone-image-comfyui-loras')
            ?? []
        );
        const comfyuiLoraSummary = comfyuiLoras.length
            ? `已选择 ${comfyuiLoras.length} 个：${comfyuiLoras.map(lora => lora.name).join('、')}`
            : '尚未选择 LoRA';
        const comfyuiWorkflowOptions = comfyuiWorkflows.map((workflow) => {
            const safeId = __app._escapeHtml(workflow.id);
            const safeName = __app._escapeHtml(workflow.name);
            return `<option value="${safeId}" ${workflow.id === activeComfyUIWorkflowId ? 'selected' : ''}>${safeName}</option>`;
        }).join('');
        const novelaiVibeGroups = __app._getNovelAIVibeGroups();
        const activeNovelAIVibeGroupId = String(__app.storage.get('phone-image-novelai-active-vibe-group') || '').trim();
        const activeNovelAIVibeGroup = novelaiVibeGroups.find(group => group.id === activeNovelAIVibeGroupId) || null;
        const activeNovelAIVibeGroupName = __app._escapeHtml(activeNovelAIVibeGroup?.name || '');
        const novelaiVibeGroupOptions = novelaiVibeGroups.map((group) => {
            const safeId = __app._escapeHtml(group.id);
            const safeName = __app._escapeHtml(group.name);
            return `<option value="${safeId}" ${group.id === activeNovelAIVibeGroupId ? 'selected' : ''}>${safeName}</option>`;
        }).join('');
        const novelaiVibeEnabled = __app.storage.get('phone-image-novelai-vibe-enabled') === true || __app.storage.get('phone-image-novelai-vibe-enabled') === 'true';
        const novelaiVibeNormalizeStrength = __app.storage.get('phone-image-novelai-vibe-normalize-strength') === true || __app.storage.get('phone-image-novelai-vibe-normalize-strength') === 'true';
        const novelaiVibeGroupItemsHtml = activeNovelAIVibeGroup?.items?.length
            ? activeNovelAIVibeGroup.items.map((item, index) => `
                <div class="phone-image-vibe-item" data-vibe-id="${__app._escapeHtml(item.id)}" style="display:grid; grid-template-columns:44px 1fr 34px; gap:8px; align-items:center; padding:8px; border:1px solid var(--lt-line, rgba(15, 23, 42, 0.10)); border-radius:8px; background:var(--lt-surface-1, #ffffff); margin-top:8px;">
                    <div style="width:44px; height:44px; border-radius:6px; overflow:hidden; background:var(--lt-surface-3, #e2e8f0);">
                        <img src="${__app._escapeHtml(item.image)}" alt="" style="width:100%; height:100%; object-fit:cover; display:block;">
                    </div>
                    <div style="min-width:0;">
                        <input type="text" class="phone-image-vibe-name" value="${__app._escapeHtml(item.name || `Vibe ${index + 1}`)}" placeholder="Vibe 名称" style="width:100%; height:28px; padding:0 8px; border:1px solid var(--lt-line-strong, rgba(15, 23, 42, 0.18)); border-radius:7px; font-size:12px; background:var(--lt-surface-1, #ffffff); box-sizing:border-box;">
                        <div style="display:grid; grid-template-columns:1fr 1fr; gap:6px; margin-top:6px;">
                            <input type="number" class="phone-image-vibe-strength" min="0" max="1" step="0.01" value="${__app._escapeHtml(item.strength)}" title="Reference Strength" style="width:100%; height:26px; padding:0 6px; border:1px solid var(--lt-line-strong, rgba(15, 23, 42, 0.18)); border-radius:7px; font-size:11px; background:var(--lt-surface-1, #ffffff); box-sizing:border-box;">
                            <input type="number" class="phone-image-vibe-info" min="0" max="1" step="0.01" value="${__app._escapeHtml(item.informationExtracted)}" title="Information Extracted" style="width:100%; height:26px; padding:0 6px; border:1px solid var(--lt-line-strong, rgba(15, 23, 42, 0.18)); border-radius:7px; font-size:11px; background:var(--lt-surface-1, #ffffff); box-sizing:border-box;">
                        </div>
                    </div>
                    <button type="button" class="phone-image-vibe-remove" aria-label="删除 Vibe" title="删除 Vibe" style="width:34px; height:34px; border:1px solid var(--lt-line, rgba(255, 255, 255, 0.08)); border-radius:8px; background:var(--lt-surface-1, #ffffff); color:var(--lt-danger, #dc2626); cursor:pointer; display:flex; align-items:center; justify-content:center; padding:0;">
                        <i class="fa-solid fa-trash"></i>
                    </button>
                </div>
            `).join('')
            : '<div class="setting-desc" style="margin-top:8px;">当前组还没有 Vibe 图片。</div>';
        const imageProviderAppBindings = __app._getImageProviderAppBindings();
        const novelaiDisplay = provider === 'novelai' ? '' : 'display: none;';
        const openaiDisplay = provider === 'openai' ? '' : 'display: none;';
        const siliconflowDisplay = provider === 'siliconflow' ? '' : 'display: none;';
        const sdDisplay = provider === 'sd' ? '' : 'display: none;';
        const comfyuiDisplay = provider === 'comfyui' ? '' : 'display: none;';
        const runninghubDisplay = provider === 'runninghub' ? '' : 'display: none;';
        const runninghubKey = String(__app.storage.get('phone-image-runninghub-key') || '').trim();
        const runninghubWorkflowId = String(__app.storage.get('phone-image-runninghub-workflow-id') || '').trim();
        const runninghubInstanceType = String(__app.storage.get('phone-image-runninghub-instance-type') || 'default').trim() || 'default';
        const runninghubDuration = Number(__app.storage.get('phone-image-runninghub-duration') || 5) || 5;
        const runninghubSteps = Number(__app.storage.get('phone-image-runninghub-steps') || 30) || 30;
        const novelaiOnlyDisplay = provider === 'novelai' ? '' : 'display: none !important;';

        return `
            <div class="setting-section">
                <div class="setting-section-title">🖼️ 生图功能</div>

                <div class="setting-item setting-toggle">
                    <div>
                        <div class="setting-label">启用全局生图</div>
                        <div class="setting-desc">蜜语、微博、微信等 App 共用这里的生图服务配置</div>
                    </div>
                    <label class="toggle-switch">
                        <input type="checkbox" id="phone-image-enabled" ${enabled ? 'checked' : ''}>
                        <span class="toggle-slider"></span>
                    </label>
                </div>

                <div class="setting-item">
                    <div style="display: flex; align-items: center; justify-content: space-between;">
                        <span style="font-size: 14px; color: var(--lt-text-1, #0f172a);">生图供应商</span>
                        <select id="phone-image-provider" style="width: 150px; height: 30px; padding: 0 8px; border: 1px solid var(--lt-line-strong, rgba(15, 23, 42, 0.18)); border-radius: 8px; font-size: 12px; background: var(--lt-surface-1, #ffffff);">
                            <option value="novelai" ${provider === 'novelai' ? 'selected' : ''}>NovelAI / NAI</option>
                            <option value="openai" ${provider === 'openai' ? 'selected' : ''}>GPT / OpenAI兼容</option>
                            <option value="sd" ${provider === 'sd' ? 'selected' : ''}>本地 SD</option>
                            <option value="comfyui" ${provider === 'comfyui' ? 'selected' : ''}>ComfyUI</option>
                            <option value="siliconflow" ${provider === 'siliconflow' ? 'selected' : ''}>硅基流动</option>
                            <option value="runninghub" ${provider === 'runninghub' ? 'selected' : ''}>RunningHub 云端工作流</option>
                        </select>
                    </div>
                </div>
            </div>

            <div class="setting-section" id="phone-image-novelai-section" style="${novelaiDisplay}">
                <div class="setting-section-title">🎨 NovelAI / NAI</div>

                ${__app._renderImageProviderAppBinding('novelai', imageProviderAppBindings)}

                <div class="setting-item" style="display: flex; align-items: center; justify-content: space-between;">
                    <span style="font-size: 14px; color: var(--lt-text-1, #0f172a);">接口站点</span>
                    <select id="phone-image-novelai-site" style="width: 150px; height: 30px; padding: 0 8px; border: 1px solid var(--lt-line-strong, rgba(15, 23, 42, 0.18)); border-radius: 8px; font-size: 12px; background: var(--lt-surface-1, #ffffff);">
                        <option value="official" ${novelaiSite === 'official' ? 'selected' : ''}>官方站点</option>
                        <option value="public" ${novelaiSite === 'public' ? 'selected' : ''}>公益站点</option>
                        <option value="custom" ${novelaiSite === 'custom' ? 'selected' : ''}>自定义地址</option>
                    </select>
                </div>

                <div class="setting-item" id="phone-image-novelai-public-url-row" style="${novelaiSite === 'public' ? '' : 'display: none;'}">
                    <div class="setting-label">公益站点 Base URL</div>
                    <div class="setting-desc">填写原始公益站地址；请求会自动通过酒馆 /proxy 转发，需在 config.yaml 开启 enableCorsProxy。</div>
                    <input type="text" id="phone-image-novelai-public-url"
                           value="${__app._escapeHtml(novelaiPublicUrl)}"
                           placeholder="例如：https://your-nai-site.example.com"
                           style="width: 100%; height: 30px; padding: 0 8px; border: 1px solid var(--lt-line-strong, rgba(15, 23, 42, 0.18)); border-radius: 8px; font-size: 12px; background: var(--lt-surface-1, #ffffff); box-sizing: border-box; margin-top: 6px;">
                </div>

                <div class="setting-item" id="phone-image-novelai-url-row" style="${novelaiSite === 'custom' ? '' : 'display: none;'}">
                    <div class="setting-label">自定义 Base URL</div>
                    <input type="text" id="phone-image-novelai-url"
                           value="${__app._escapeHtml(novelaiUrl)}"
                           placeholder="例如：https://image.novelai.net"
                           style="width: 100%; height: 30px; padding: 0 8px; border: 1px solid var(--lt-line-strong, rgba(15, 23, 42, 0.18)); border-radius: 8px; font-size: 12px; background: var(--lt-surface-1, #ffffff); box-sizing: border-box; margin-top: 6px;">
                </div>

                <div class="setting-item" id="phone-image-novelai-queue-row" style="${novelaiSite === 'official' ? '' : 'display: none;'}">
                    <div class="setting-label">共享队列服务 URL</div>
                    <div class="setting-desc">多人共用同一个 NAI Key 时填写；留空则直接请求 NAI。</div>
                    <input type="text" id="phone-image-novelai-queue-url"
                           value="${__app._escapeHtml(novelaiQueueUrl)}"
                           placeholder="例如：https://your-queue.example.com"
                           style="width: 100%; height: 30px; padding: 0 8px; border: 1px solid var(--lt-line-strong, rgba(15, 23, 42, 0.18)); border-radius: 8px; font-size: 12px; background: var(--lt-surface-1, #ffffff); box-sizing: border-box; margin-top: 6px;">
                </div>

                <div class="setting-item" style="display: flex; align-items: center; justify-content: space-between;">
                    <span id="phone-image-novelai-key-label" style="font-size: 14px; color: var(--lt-text-1, #0f172a);">${novelaiSite === 'public' ? '公益站 Key' : (novelaiSite === 'custom' ? '自定义站 Key' : '官方站 Key')}</span>
                    <div class="phone-secret-field" style="width: 150px; height: 30px; border: 1px solid var(--lt-line-strong, rgba(15, 23, 42, 0.18)); border-radius: 8px; background: var(--lt-surface-1, #ffffff);">
                        <input type="text" class="phone-secret-input phone-secret-masked" id="phone-image-novelai-key"
                               value="${__app._escapeHtml(novelaiSite === 'public' ? novelaiPublicKey : (novelaiSite === 'custom' ? novelaiCustomKey : novelaiKey))}"
                               placeholder="${novelaiSite === 'public' ? '公益站 API Key' : (novelaiSite === 'custom' ? '自定义站 API Key' : 'NovelAI 官方 API Key')}"
                               style="width: 100%; min-width: 0; height: 100%; padding: 0 34px 0 8px; border: none; outline: none; font-size: 12px; background: transparent; box-sizing: border-box;">
                        <button type="button" class="phone-password-toggle" data-toggle-password-target="phone-image-novelai-key" aria-label="显示 API Key" title="显示 API Key">
                            <i class="fa-regular fa-eye"></i>
                        </button>
                    </div>
                </div>

                <div class="setting-item">
                    <button id="phone-image-test-novelai" class="phone-image-test-btn" style="width: 100%; height: 34px; border: none; border-radius: 8px; background: var(--lt-accent-soft, rgba(3, 105, 161, 0.10)) !important; color: var(--lt-on-accent, #ffffff) !important; font-size: 13px; font-weight: 600; cursor: pointer;">
                        测试 NAI 生图连接
                    </button>
                    <div class="setting-desc" id="phone-image-test-novelai-result" style="margin-top: 6px;">使用蜜语尺寸和当前 NovelAI 参数生成一张测试图。</div>
                </div>

                <div class="setting-item setting-toggle">
                    <div>
                        <div class="setting-label">控制台调试 NAI 参数</div>
                        <div class="setting-desc">开启后每次 NAI 生图会在浏览器控制台输出完整 payload，不包含 API Key。</div>
                    </div>
                    <label class="toggle-switch">
                        <input type="checkbox" id="phone-image-debug-payload" ${debugPayload ? 'checked' : ''}>
                        <span class="toggle-slider"></span>
                    </label>
                </div>

                <div class="setting-item setting-toggle" id="phone-image-novelai-skip-cfg-row" style="${isNovelAIV5 ? 'opacity:0.55;' : ''}">
                    <div>
                        <div class="setting-label">NAI 4/4.5 自动兼容参数</div>
                        <div class="setting-desc" id="phone-image-novelai-skip-cfg-desc">${isNovelAIV5 ? 'V5 当前不使用 Variety+ 参数。' : 'Euler Ancestral + karras/exponential 时自动发送 skip_cfg_above_sigma；关闭后按原始参数发包。'}</div>
                    </div>
                    <label class="toggle-switch">
                        <input type="checkbox" id="phone-image-novelai-skip-cfg-compat" ${novelaiSkipCfgCompat ? 'checked' : ''} ${isNovelAIV5 ? 'disabled' : ''}>
                        <span class="toggle-slider"></span>
                    </label>
                </div>

                <div class="setting-item">
                    <div class="setting-label">NAI 生图预设</div>
                    <div class="setting-desc">预设按蜜语、微信/日记、微博分别管理；微信和日记使用同一套当前预设。</div>
                    <select id="phone-image-prompt-app-select" style="width: 100%; height: 30px; padding: 0 8px; border: 1px solid var(--lt-line-strong, rgba(15, 23, 42, 0.18)); border-radius: 8px; font-size: 12px; background: var(--lt-surface-1, #ffffff); box-sizing: border-box; margin-top: 6px;">
                        ${imagePromptAppOptions}
                    </select>
                    <select id="phone-image-prompt-preset-select" style="width: 100%; height: 30px; padding: 0 8px; border: 1px solid var(--lt-line-strong, rgba(15, 23, 42, 0.18)); border-radius: 8px; font-size: 12px; background: var(--lt-surface-1, #ffffff); box-sizing: border-box; margin-top: 6px;">
                        <option value="">未选择设定</option>
                        ${imagePromptPresetOptions}
                    </select>
                    <input type="text" id="phone-image-prompt-preset-name"
                           value="${activeImagePromptPresetName}"
                           placeholder="设定名称，例如：画师串A / 厚涂 / 漫画风"
                           style="width: 100%; height: 30px; padding: 0 8px; border: 1px solid var(--lt-line-strong, rgba(15, 23, 42, 0.18)); border-radius: 8px; font-size: 12px; background: var(--lt-surface-1, #ffffff); box-sizing: border-box; margin-top: 6px;">
                    <div style="display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 8px; margin-top: 8px;">
                        <button id="phone-image-prompt-preset-save" class="setting-btn" style="height: 30px; padding: 0 8px; font-size: 12px; background: var(--lt-accent-soft, rgba(3, 105, 161, 0.10)); color: var(--lt-on-accent, #ffffff); border: none; border-radius: 8px; cursor: pointer;">保存</button>
                        <button id="phone-image-prompt-preset-new" class="setting-btn" style="height: 30px; padding: 0 8px; font-size: 12px; background: var(--lt-surface-2, #f1f5f9); color: var(--lt-text-1, #0f172a); border: 1px solid var(--lt-line-strong, rgba(15, 23, 42, 0.18)); border-radius: 8px; cursor: pointer;">新建</button>
                        <button id="phone-image-prompt-preset-delete" class="setting-btn" style="height: 30px; padding: 0 8px; font-size: 12px; background: var(--lt-surface-1, #ffffff); color: var(--lt-danger, #dc2626); border: 1px solid var(--lt-line, rgba(255, 255, 255, 0.08)); border-radius: 8px; cursor: pointer;">删除</button>
                    </div>
                    <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-top: 8px;">
                        <button id="phone-image-prompt-preset-export" class="setting-btn" style="height: 30px; padding: 0 8px; font-size: 12px; background: var(--lt-surface-2, #f1f5f9); color: var(--lt-accent, #0369a1); border: 1px solid var(--lt-line-strong, rgba(15, 23, 42, 0.18)); border-radius: 8px; cursor: pointer;">导出预设</button>
                        <button id="phone-image-prompt-preset-import" class="setting-btn" style="height: 30px; padding: 0 8px; font-size: 12px; background: var(--lt-surface-1, #ffffff); color: var(--lt-danger, #dc2626); border: 1px solid var(--lt-line-strong, rgba(15, 23, 42, 0.18)); border-radius: 8px; cursor: pointer;">导入预设</button>
                    </div>
                    <button id="phone-image-prompt-preset-clear-all" class="setting-btn" style="width: 100%; height: 30px; margin-top: 8px; padding: 0 8px; font-size: 12px; background: var(--lt-surface-1, #ffffff); color: var(--lt-danger, #dc2626); border: 1px solid var(--lt-line, rgba(255, 255, 255, 0.08)); border-radius: 8px; cursor: pointer;">一键删除所有 NAI 预设</button>
                    <input type="file" id="phone-image-prompt-preset-import-file" accept=".json,application/json,text/json" style="display: none;">
                </div>

                <div class="setting-item">
                    <div class="setting-label">模型</div>
                    <select id="phone-image-novelai-model" style="width: 100%; height: 30px; padding: 0 8px; border: 1px solid var(--lt-line-strong, rgba(15, 23, 42, 0.18)); border-radius: 8px; font-size: 12px; background: var(--lt-surface-1, #ffffff); box-sizing: border-box; margin-top: 6px;">
                        ${!['nai-diffusion-5-full', 'nai-diffusion-5-curated', 'nai-diffusion-4-5-full', 'nai-diffusion-4-5-curated', 'nai-diffusion-4-full', 'nai-diffusion-4-curated-preview', 'nai-diffusion-3'].includes(novelaiModel) ? `<option value="${__app._escapeHtml(novelaiModel)}" selected>${__app._escapeHtml(novelaiModel)}</option>` : ''}
                        <option value="nai-diffusion-5-full" ${novelaiModel === 'nai-diffusion-5-full' ? 'selected' : ''}>NAI Diffusion 5 Full</option>
                        <option value="nai-diffusion-5-curated" ${novelaiModel === 'nai-diffusion-5-curated' ? 'selected' : ''}>NAI Diffusion 5 Curated</option>
                        <option value="nai-diffusion-4-5-full" ${novelaiModel === 'nai-diffusion-4-5-full' ? 'selected' : ''}>NAI Diffusion 4.5 Full</option>
                        <option value="nai-diffusion-4-5-curated" ${novelaiModel === 'nai-diffusion-4-5-curated' ? 'selected' : ''}>NAI Diffusion 4.5 Curated</option>
                        <option value="nai-diffusion-4-full" ${novelaiModel === 'nai-diffusion-4-full' ? 'selected' : ''}>NAI Diffusion 4 Full</option>
                        <option value="nai-diffusion-4-curated-preview" ${novelaiModel === 'nai-diffusion-4-curated-preview' ? 'selected' : ''}>NAI Diffusion 4 Curated Preview</option>
                        <option value="nai-diffusion-3" ${novelaiModel === 'nai-diffusion-3' ? 'selected' : ''}>NAI Diffusion 3</option>
                    </select>
                </div>

                <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px;">
                    <div class="setting-item">
                        <div class="setting-label">采样器</div>
                        <select id="phone-image-novelai-sampler" style="width: 100%; height: 30px; padding: 0 8px; border: 1px solid var(--lt-line-strong, rgba(15, 23, 42, 0.18)); border-radius: 8px; font-size: 12px; background: var(--lt-surface-1, #ffffff); box-sizing: border-box; margin-top: 6px;">
                            ${novelaiSamplers.map(([value, label]) => `<option value="${value}" ${samplerValue === value ? 'selected' : ''}>${label}</option>`).join('')}
                        </select>
                    </div>
                    <div class="setting-item">
                        <div class="setting-label">Schedule</div>
                        <select id="phone-image-novelai-schedule" ${isNovelAIV5 ? 'disabled title="NAI V5 当前固定使用 karras"' : ''} style="width: 100%; height: 30px; padding: 0 8px; border: 1px solid var(--lt-line-strong, rgba(15, 23, 42, 0.18)); border-radius: 8px; font-size: 12px; background: var(--lt-surface-1, #ffffff); box-sizing: border-box; margin-top: 6px;">
                            ${novelaiSchedules.map(([value, label]) => `<option value="${value}" ${scheduleValue === value ? 'selected' : ''}>${label}</option>`).join('')}
                        </select>
                    </div>
                    <div class="setting-item">
                        <div class="setting-label">Prompt Guidance</div>
                        <input type="number" id="phone-image-novelai-guidance" data-phone-image-number-key="phone-image-scale" min="0" max="50" step="0.1" value="${scale}" style="width: 100%; height: 30px; padding: 0 8px; border: 1px solid var(--lt-line-strong, rgba(15, 23, 42, 0.18)); border-radius: 8px; font-size: 12px; background: var(--lt-surface-1, #ffffff); box-sizing: border-box; margin-top: 6px;">
                    </div>
                    <div class="setting-item">
                        <div class="setting-label">Guidance Rescale</div>
                        <input type="number" id="phone-image-novelai-guidance-rescale" data-phone-image-number-key="phone-image-cfg-rescale" min="0" max="1" step="0.01" value="${cfgRescale}" style="width: 100%; height: 30px; padding: 0 8px; border: 1px solid var(--lt-line-strong, rgba(15, 23, 42, 0.18)); border-radius: 8px; font-size: 12px; background: var(--lt-surface-1, #ffffff); box-sizing: border-box; margin-top: 6px;">
                    </div>
                    <div class="setting-item">
                        <div class="setting-label">Steps</div>
                        <input type="number" id="phone-image-steps" min="1" max="50" value="${steps}" style="width: 100%; height: 30px; padding: 0 8px; border: 1px solid var(--lt-line-strong, rgba(15, 23, 42, 0.18)); border-radius: 8px; font-size: 12px; background: var(--lt-surface-1, #ffffff); box-sizing: border-box; margin-top: 6px;">
                    </div>
                    <div class="setting-item">
                        <div class="setting-label">Seed</div>
                        <input type="number" id="phone-image-seed" min="-1" value="${seed}" style="width: 100%; height: 30px; padding: 0 8px; border: 1px solid var(--lt-line-strong, rgba(15, 23, 42, 0.18)); border-radius: 8px; font-size: 12px; background: var(--lt-surface-1, #ffffff); box-sizing: border-box; margin-top: 6px;">
                    </div>
                </div>
            </div>

            <div class="setting-section" id="phone-image-openai-section" style="${openaiDisplay}">
                <div class="setting-section-title">🤖 GPT / OpenAI兼容</div>

                ${__app._renderImageProviderAppBinding('openai', imageProviderAppBindings)}

                <div class="setting-item" style="display: flex; align-items: center; justify-content: space-between;">
                    <span style="font-size: 14px; color: var(--lt-text-1, #0f172a);">接口站点</span>
                    <select id="phone-image-openai-site" style="width: 150px; height: 30px; padding: 0 8px; border: 1px solid var(--lt-line-strong, rgba(15, 23, 42, 0.18)); border-radius: 8px; font-size: 12px; background: var(--lt-surface-1, #ffffff);">
                        <option value="official" ${openaiSite === 'official' ? 'selected' : ''}>官方站点</option>
                        <option value="public" ${openaiSite === 'public' ? 'selected' : ''}>公益站点</option>
                        <option value="custom" ${openaiSite === 'custom' ? 'selected' : ''}>自定义地址</option>
                    </select>
                </div>

                <div class="setting-item" id="phone-image-openai-public-url-row" style="${openaiSite === 'public' ? '' : 'display: none;'}">
                    <div class="setting-label">公益站点真实 Base URL</div>
                    <div class="setting-desc">填写真实 GPT 公益站纯域名，不要带 /v1 或 /v1/images/generations。</div>
                    <input type="text" id="phone-image-openai-public-url"
                           value="${__app._escapeHtml(openaiPublicUrl)}"
                           placeholder="例如：https://imagegen.mukyu.me"
                           style="width: 100%; height: 30px; padding: 0 8px; border: 1px solid var(--lt-line-strong, rgba(15, 23, 42, 0.18)); border-radius: 8px; font-size: 12px; background: var(--lt-surface-1, #ffffff); box-sizing: border-box; margin-top: 6px;">
                </div>

                <div class="setting-item" id="phone-image-openai-url-row" style="${openaiSite === 'custom' ? '' : 'display: none;'}">
                    <div class="setting-label">自定义 Base URL</div>
                    <div class="setting-desc">可填 Base URL，也可填完整 /v1/images/generations。</div>
                    <input type="text" id="phone-image-openai-url"
                           value="${__app._escapeHtml(openaiUrl)}"
                           placeholder="例如：https://api.openai.com"
                           style="width: 100%; height: 30px; padding: 0 8px; border: 1px solid var(--lt-line-strong, rgba(15, 23, 42, 0.18)); border-radius: 8px; font-size: 12px; background: var(--lt-surface-1, #ffffff); box-sizing: border-box; margin-top: 6px;">
                </div>

                <div class="setting-item" style="display: flex; align-items: center; justify-content: space-between;">
                    <span id="phone-image-openai-key-label" style="font-size: 14px; color: var(--lt-text-1, #0f172a);">${openaiSite === 'public' ? '公益站 Key' : (openaiSite === 'custom' ? '自定义站 Key' : '官方站 Key')}</span>
                    <div class="phone-secret-field" style="width: 150px; height: 30px; border: 1px solid var(--lt-line-strong, rgba(15, 23, 42, 0.18)); border-radius: 8px; background: var(--lt-surface-1, #ffffff);">
                        <input type="text" class="phone-secret-input phone-secret-masked" id="phone-image-openai-key"
                               value="${__app._escapeHtml(openaiSite === 'public' ? openaiPublicKey : (openaiSite === 'custom' ? openaiCustomKey : openaiKey))}"
                               placeholder="${openaiSite === 'public' ? '公益站 API Key' : (openaiSite === 'custom' ? '自定义站 API Key' : 'OpenAI 官方 API Key')}"
                               style="width: 100%; min-width: 0; height: 100%; padding: 0 34px 0 8px; border: none; outline: none; font-size: 12px; background: transparent; box-sizing: border-box;">
                        <button type="button" class="phone-password-toggle" data-toggle-password-target="phone-image-openai-key" aria-label="显示 API Key" title="显示 API Key">
                            <i class="fa-regular fa-eye"></i>
                        </button>
                    </div>
                </div>

                <div class="setting-item">
                    <button id="phone-image-test-openai" class="phone-image-test-btn" style="width: 100%; height: 34px; border: none; border-radius: 8px; background: var(--lt-accent-soft, rgba(3, 105, 161, 0.10)) !important; color: var(--lt-on-accent, #ffffff) !important; font-size: 13px; font-weight: 600; cursor: pointer;">
                        测试 GPT 生图连接
                    </button>
                    <div class="setting-desc" id="phone-image-test-openai-result" style="margin-top: 6px;">使用 OpenAI 兼容 /v1/images/generations 生成一张测试图。</div>
                </div>

                <div class="setting-item">
                    <div style="display: flex; align-items: center; justify-content: space-between; gap: 8px;">
                        <span style="font-size: 14px; color: var(--lt-text-1, #0f172a);">模型</span>
                        <button type="button" id="phone-image-openai-fetch-models" style="height: 30px; padding: 0 10px; border: none; border-radius: 8px; background: var(--lt-accent-soft, rgba(3, 105, 161, 0.10)) !important; color: var(--lt-on-accent, #ffffff) !important; font-size: 12px; font-weight: 600; cursor: pointer; white-space: nowrap;">
                            拉取模型
                        </button>
                    </div>
                    <select id="phone-image-openai-model-preset" style="width: 100%; height: 30px; padding: 0 8px; border: 1px solid var(--lt-line-strong, rgba(15, 23, 42, 0.18)); border-radius: 8px; font-size: 12px; background: var(--lt-surface-1, #ffffff); box-sizing: border-box; margin-top: 6px;">
                        <option value="">-- 快速选择 --</option>
                        <option value="gpt-image-2">gpt-image-2</option>
                        <option value="gpt-image-1.5">gpt-image-1.5</option>
                        <option value="gpt-image-1">gpt-image-1</option>
                        <option value="gpt-image-1-mini">gpt-image-1-mini</option>
                        <option value="dall-e-3">dall-e-3</option>
                    </select>
                    <input type="text" id="phone-image-openai-model"
                           value="${__app._escapeHtml(openaiModel)}"
                           placeholder="gpt-image-2"
                           style="width: 100%; height: 30px; padding: 0 8px; border: 1px solid var(--lt-line-strong, rgba(15, 23, 42, 0.18)); border-radius: 8px; font-size: 12px; background: var(--lt-surface-1, #ffffff); box-sizing: border-box; margin-top: 6px;">
                    <div class="setting-desc" id="phone-image-openai-models-result" style="margin-top: 6px;">从当前站点的 /v1/models 拉取可用模型。</div>
                </div>

                <div class="setting-item" id="phone-image-openai-public-relay-row" style="${openaiSite === 'public' ? '' : 'display: none;'}">
                    <div class="setting-label">移动端本地中转 URL</div>
                    <div class="setting-desc">仅移动端 Termux 使用本地中转时填写。电脑端留空；Termux 运行 imgrelay 后填 http://127.0.0.1:8787。</div>
                    <input type="text" id="phone-image-openai-public-relay-url"
                           value="${__app._escapeHtml(openaiPublicRelayUrl)}"
                           placeholder="例如：http://127.0.0.1:8787"
                           style="width: 100%; height: 30px; padding: 0 8px; border: 1px solid var(--lt-line-strong, rgba(15, 23, 42, 0.18)); border-radius: 8px; font-size: 12px; background: var(--lt-surface-1, #ffffff); box-sizing: border-box; margin-top: 6px;">
                </div>

                <div class="setting-item">
                    <div class="setting-label">GPT 生图预设</div>
                    <select id="phone-image-openai-preset-app-select" style="width: 100%; height: 30px; padding: 0 8px; border: 1px solid var(--lt-line-strong, rgba(15, 23, 42, 0.18)); border-radius: 8px; font-size: 12px; background: var(--lt-surface-1, #ffffff); box-sizing: border-box; margin-top: 6px;">
                        ${imagePromptAppOptions}
                    </select>
                    <select id="phone-image-openai-preset-select" style="width: 100%; height: 30px; padding: 0 8px; border: 1px solid var(--lt-line-strong, rgba(15, 23, 42, 0.18)); border-radius: 8px; font-size: 12px; background: var(--lt-surface-1, #ffffff); box-sizing: border-box; margin-top: 6px;">
                        <option value="">未选择 GPT 预设</option>
                        ${openaiImagePresetOptions}
                    </select>
                    <input type="text" id="phone-image-openai-preset-name"
                           value="${activeOpenaiImagePresetName}"
                           placeholder="预设名称，例如：GPT 方图 / 高清 / 快速"
                           style="width: 100%; height: 30px; padding: 0 8px; border: 1px solid var(--lt-line-strong, rgba(15, 23, 42, 0.18)); border-radius: 8px; font-size: 12px; background: var(--lt-surface-1, #ffffff); box-sizing: border-box; margin-top: 6px;">
                    <div style="display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 8px; margin-top: 8px;">
                        <button id="phone-image-openai-preset-save" class="setting-btn" style="height: 30px; padding: 0 8px; font-size: 12px; background: var(--lt-accent-soft, rgba(3, 105, 161, 0.10)); color: var(--lt-on-accent, #ffffff); border: none; border-radius: 8px; cursor: pointer;">保存</button>
                        <button id="phone-image-openai-preset-new" class="setting-btn" style="height: 30px; padding: 0 8px; font-size: 12px; background: var(--lt-surface-2, #f1f5f9); color: var(--lt-text-1, #0f172a); border: 1px solid var(--lt-line-strong, rgba(15, 23, 42, 0.18)); border-radius: 8px; cursor: pointer;">新建</button>
                        <button id="phone-image-openai-preset-delete" class="setting-btn" style="height: 30px; padding: 0 8px; font-size: 12px; background: var(--lt-surface-1, #ffffff); color: var(--lt-danger, #dc2626); border: 1px solid var(--lt-line, rgba(255, 255, 255, 0.08)); border-radius: 8px; cursor: pointer;">删除</button>
                    </div>
                    <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-top: 8px;">
                        <button id="phone-image-openai-preset-export" class="setting-btn" style="height: 30px; padding: 0 8px; font-size: 12px; background: var(--lt-surface-2, #f1f5f9); color: var(--lt-accent, #0369a1); border: 1px solid var(--lt-line-strong, rgba(15, 23, 42, 0.18)); border-radius: 8px; cursor: pointer;">导出预设</button>
                        <button id="phone-image-openai-preset-import" class="setting-btn" style="height: 30px; padding: 0 8px; font-size: 12px; background: var(--lt-surface-1, #ffffff); color: var(--lt-danger, #dc2626); border: 1px solid var(--lt-line-strong, rgba(15, 23, 42, 0.18)); border-radius: 8px; cursor: pointer;">导入预设</button>
                    </div>
                    <button id="phone-image-openai-preset-clear-all" class="setting-btn" style="width: 100%; height: 30px; margin-top: 8px; padding: 0 8px; font-size: 12px; background: var(--lt-surface-1, #ffffff); color: var(--lt-danger, #dc2626); border: 1px solid var(--lt-line, rgba(255, 255, 255, 0.08)); border-radius: 8px; cursor: pointer;">一键删除所有 GPT 预设</button>
                    <input type="file" id="phone-image-openai-preset-import-file" accept=".json,application/json,text/json" style="display: none;">
                </div>

                <div class="setting-item">
                    <div class="setting-label">质量</div>
                    <select id="phone-image-openai-quality" style="width: 100%; height: 30px; padding: 0 8px; border: 1px solid var(--lt-line-strong, rgba(15, 23, 42, 0.18)); border-radius: 8px; font-size: 12px; background: var(--lt-surface-1, #ffffff); box-sizing: border-box; margin-top: 6px;">
                        <option value="auto" ${openaiQuality === 'auto' ? 'selected' : ''}>auto</option>
                        <option value="low" ${openaiQuality === 'low' ? 'selected' : ''}>low</option>
                        <option value="medium" ${openaiQuality === 'medium' ? 'selected' : ''}>medium</option>
                        <option value="high" ${openaiQuality === 'high' ? 'selected' : ''}>high</option>
                    </select>
                </div>
            </div>

            <div class="setting-section" id="phone-image-siliconflow-section" style="${siliconflowDisplay}">
                <div class="setting-section-title">🌊 硅基流动</div>

                ${__app._renderImageProviderAppBinding('siliconflow', imageProviderAppBindings)}

                <div class="setting-item" style="display: flex; align-items: center; justify-content: space-between;">
                    <span style="font-size: 14px; color: var(--lt-text-1, #0f172a);">API Key</span>
                    <div class="phone-secret-field" style="width: 150px; height: 30px; border: 1px solid var(--lt-line-strong, rgba(15, 23, 42, 0.18)); border-radius: 8px; background: var(--lt-surface-1, #ffffff);">
                        <input type="text" class="phone-secret-input phone-secret-masked" id="siliconflow-api-key"
                               value="${__app._escapeHtml(siliconflowKey)}"
                               placeholder="SiliconFlow API Key"
                               style="width: 100%; min-width: 0; height: 100%; padding: 0 34px 0 8px; border: none; outline: none; font-size: 12px; background: transparent; box-sizing: border-box;">
                        <button type="button" class="phone-password-toggle" data-toggle-password-target="siliconflow-api-key" aria-label="显示 API Key" title="显示 API Key">
                            <i class="fa-regular fa-eye"></i>
                        </button>
                    </div>
                </div>

                <div class="setting-item">
                    <div class="setting-label">模型名称</div>
                    <input type="text" id="image-generation-model"
                           value="${__app._escapeHtml(siliconflowModel)}"
                           placeholder="Kwai-Kolors/Kolors"
                           style="width: 100%; height: 30px; padding: 0 8px; border: 1px solid var(--lt-line-strong, rgba(15, 23, 42, 0.18)); border-radius: 8px; font-size: 12px; background: var(--lt-surface-1, #ffffff); box-sizing: border-box; margin-top: 6px;">
                </div>
            </div>

            <div class="setting-section" id="phone-image-sd-section" style="${sdDisplay}">
                <div class="setting-section-title">本地 Stable Diffusion</div>

                ${__app._renderImageProviderAppBinding('sd', imageProviderAppBindings)}

                <div class="setting-item">
                    <div class="setting-label">SD WebUI 地址</div>
                    <div class="setting-desc">填写本地或局域网 Stable Diffusion WebUI 地址，WebUI 需要开启 API。</div>
                    <input type="text" id="phone-image-sd-url"
                           value="${__app._escapeHtml(sdUrl)}"
                           placeholder="http://127.0.0.1:7860"
                           style="width: 100%; height: 30px; padding: 0 8px; border: 1px solid var(--lt-line-strong, rgba(15, 23, 42, 0.18)); border-radius: 8px; font-size: 12px; background: var(--lt-surface-1, #ffffff); box-sizing: border-box; margin-top: 6px;">
                </div>

                <div class="setting-item">
                    <div class="setting-label">身份验证</div>
                    <div class="setting-desc">WebUI 设置了 --api-auth 时填写，格式为 用户名:密码；没有则留空。</div>
                    <input type="text" id="phone-image-sd-auth"
                           value="${__app._escapeHtml(sdAuth)}"
                           placeholder="例如：user:password"
                           style="width: 100%; height: 30px; padding: 0 8px; border: 1px solid var(--lt-line-strong, rgba(15, 23, 42, 0.18)); border-radius: 8px; font-size: 12px; background: var(--lt-surface-1, #ffffff); box-sizing: border-box; margin-top: 6px;">
                </div>

                <div class="setting-item">
                    <button id="phone-image-sd-refresh-models" class="phone-image-test-btn" style="width: 100%; height: 34px; border: none; border-radius: 8px; background: var(--lt-accent-soft, rgba(3, 105, 161, 0.10)) !important; color: var(--lt-on-accent, #ffffff) !important; font-size: 13px; font-weight: 600; cursor: pointer;">
                        连接并刷新 SD 数据
                    </button>
                    <div class="setting-desc" id="phone-image-sd-models-status" style="margin-top: 6px;">选择本地 SD 时，可先刷新模型、VAE、采样器、调度器、放大器和 LoRA。</div>
                </div>

                <div class="setting-item">
                    <div class="setting-label">模型</div>
                    <select id="phone-image-sd-model" style="width: 100%; height: 30px; padding: 0 8px; border: 1px solid var(--lt-line-strong, rgba(15, 23, 42, 0.18)); border-radius: 8px; font-size: 12px; background: var(--lt-surface-1, #ffffff); box-sizing: border-box; margin-top: 6px;">
                        <option value="${__app._escapeHtml(sdModel)}">${sdModel ? __app._escapeHtml(sdModel) : '不指定模型'}</option>
                    </select>
                </div>

                <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px;">
                    <div class="setting-item">
                        <div class="setting-label">VAE</div>
                        <select id="phone-image-sd-vae" style="width: 100%; height: 30px; padding: 0 8px; border: 1px solid var(--lt-line-strong, rgba(15, 23, 42, 0.18)); border-radius: 8px; font-size: 12px; background: var(--lt-surface-1, #ffffff); box-sizing: border-box; margin-top: 6px;">
                            <option value="${__app._escapeHtml(sdVae)}">${sdVae ? __app._escapeHtml(sdVae) : '自动'}</option>
                        </select>
                    </div>
                    <div class="setting-item">
                        <div class="setting-label">Clip Skip</div>
                        <input type="number" id="phone-image-sd-clip-skip" min="0" max="12" step="1" value="${sdClipSkip}"
                               style="width: 100%; height: 30px; padding: 0 8px; border: 1px solid var(--lt-line-strong, rgba(15, 23, 42, 0.18)); border-radius: 8px; font-size: 12px; background: var(--lt-surface-1, #ffffff); box-sizing: border-box; margin-top: 6px;">
                    </div>
                    <div class="setting-item">
                        <div class="setting-label">采样器</div>
                        <select id="phone-image-sd-sampler" style="width: 100%; height: 30px; padding: 0 8px; border: 1px solid var(--lt-line-strong, rgba(15, 23, 42, 0.18)); border-radius: 8px; font-size: 12px; background: var(--lt-surface-1, #ffffff); box-sizing: border-box; margin-top: 6px;">
                            ${sdSamplers.map(value => `<option value="${__app._escapeHtml(value)}" ${sdSampler === value ? 'selected' : ''}>${__app._escapeHtml(value)}</option>`).join('')}
                        </select>
                    </div>
                    <div class="setting-item">
                        <div class="setting-label">调度器</div>
                        <select id="phone-image-sd-scheduler" style="width: 100%; height: 30px; padding: 0 8px; border: 1px solid var(--lt-line-strong, rgba(15, 23, 42, 0.18)); border-radius: 8px; font-size: 12px; background: var(--lt-surface-1, #ffffff); box-sizing: border-box; margin-top: 6px;">
                            <option value="${__app._escapeHtml(sdScheduler)}">${sdScheduler ? __app._escapeHtml(sdScheduler) : '自动'}</option>
                        </select>
                    </div>
                </div>

                <div class="setting-item">
                    <div class="setting-label">LoRA</div>
                    <div class="setting-desc">选择 LoRA 后点添加；也可手动填写 name:weight 或 &lt;lora:name:weight&gt;，多个用换行分隔。</div>
                    <div style="display: grid; grid-template-columns: 1fr 64px; gap: 8px; margin-top: 6px;">
                        <select id="phone-image-sd-lora-select" style="width: 100%; height: 30px; padding: 0 8px; border: 1px solid var(--lt-line-strong, rgba(15, 23, 42, 0.18)); border-radius: 8px; font-size: 12px; background: var(--lt-surface-1, #ffffff); box-sizing: border-box;">
                            <option value="">未加载 LoRA</option>
                        </select>
                        <button type="button" id="phone-image-sd-add-lora" style="height: 30px; border: none; border-radius: 8px; background: var(--lt-surface-2, #f1f5f9); color: var(--lt-text-1, #0f172a); font-size: 12px; cursor: pointer;">添加</button>
                    </div>
                    <textarea id="phone-image-sd-lora" rows="3" placeholder="例如：detail_slider_v4:0.8"
                              style="width: 100%; min-height: 66px; padding: 8px; border: 1px solid var(--lt-line-strong, rgba(15, 23, 42, 0.18)); border-radius: 8px; font-size: 12px; background: var(--lt-surface-1, #ffffff); box-sizing: border-box; margin-top: 6px; resize: vertical;">${__app._escapeHtml(sdLora)}</textarea>
                </div>

                <div class="setting-item setting-toggle">
                    <div>
                        <div class="setting-label">高清修复</div>
                        <div class="setting-desc">对应 WebUI Hires.fix，适合先小图再放大修复。</div>
                    </div>
                    <label class="toggle-switch">
                        <input type="checkbox" id="phone-image-sd-hires-fix" ${sdHiresFix ? 'checked' : ''}>
                        <span class="toggle-slider"></span>
                    </label>
                </div>

                <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px;">
                    <div class="setting-item">
                        <div class="setting-label">高清步数</div>
                        <input type="number" id="phone-image-sd-hires-steps" min="0" max="80" step="1" value="${sdHiresSteps}"
                               style="width: 100%; height: 30px; padding: 0 8px; border: 1px solid var(--lt-line-strong, rgba(15, 23, 42, 0.18)); border-radius: 8px; font-size: 12px; background: var(--lt-surface-1, #ffffff); box-sizing: border-box; margin-top: 6px;">
                    </div>
                    <div class="setting-item">
                        <div class="setting-label">放大器</div>
                        <select id="phone-image-sd-upscaler" style="width: 100%; height: 30px; padding: 0 8px; border: 1px solid var(--lt-line-strong, rgba(15, 23, 42, 0.18)); border-radius: 8px; font-size: 12px; background: var(--lt-surface-1, #ffffff); box-sizing: border-box; margin-top: 6px;">
                            <option value="${__app._escapeHtml(sdUpscaler)}">${sdUpscaler ? __app._escapeHtml(sdUpscaler) : '自动'}</option>
                        </select>
                    </div>
                    <div class="setting-item">
                        <div class="setting-label">放大倍数</div>
                        <input type="number" id="phone-image-sd-upscale-factor" min="1" max="4" step="0.1" value="${sdUpscaleFactor}"
                               style="width: 100%; height: 30px; padding: 0 8px; border: 1px solid var(--lt-line-strong, rgba(15, 23, 42, 0.18)); border-radius: 8px; font-size: 12px; background: var(--lt-surface-1, #ffffff); box-sizing: border-box; margin-top: 6px;">
                    </div>
                    <div class="setting-item">
                        <div class="setting-label">去噪强度</div>
                        <input type="number" id="phone-image-sd-denoising-strength" min="0" max="1" step="0.05" value="${sdDenoisingStrength}"
                               style="width: 100%; height: 30px; padding: 0 8px; border: 1px solid var(--lt-line-strong, rgba(15, 23, 42, 0.18)); border-radius: 8px; font-size: 12px; background: var(--lt-surface-1, #ffffff); box-sizing: border-box; margin-top: 6px;">
                    </div>
                </div>

                <div class="setting-item setting-toggle">
                    <div>
                        <div class="setting-label">面部修复</div>
                        <div class="setting-desc">对应 WebUI restore_faces。</div>
                    </div>
                    <label class="toggle-switch">
                        <input type="checkbox" id="phone-image-sd-restore-faces" ${sdRestoreFaces ? 'checked' : ''}>
                        <span class="toggle-slider"></span>
                    </label>
                </div>

                <div class="setting-item setting-toggle">
                    <div>
                        <div class="setting-label">ADetailer 脸部</div>
                        <div class="setting-desc">需要 WebUI 已安装并启用 ADetailer 扩展。</div>
                    </div>
                    <label class="toggle-switch">
                        <input type="checkbox" id="phone-image-sd-adetailer" ${sdADetailer ? 'checked' : ''}>
                        <span class="toggle-slider"></span>
                    </label>
                </div>

                <div class="setting-item">
                    <button id="phone-image-test-sd" class="phone-image-test-btn" style="width: 100%; height: 34px; border: none; border-radius: 8px; background: var(--lt-accent-soft, rgba(3, 105, 161, 0.10)) !important; color: var(--lt-on-accent, #ffffff) !important; font-size: 13px; font-weight: 600; cursor: pointer;">
                        测试 SD 生图连接
                    </button>
                    <div class="setting-desc" id="phone-image-test-sd-result" style="margin-top: 6px;">使用蜜语尺寸和当前 SD 参数生成一张测试图。</div>
                </div>
            </div>

            <div class="setting-section" id="phone-image-comfyui-section" style="${comfyuiDisplay}">
                <div class="setting-section-title">ComfyUI</div>

                ${__app._renderImageProviderAppBinding('comfyui', imageProviderAppBindings)}

                <div class="setting-item">
                    <div style="display: flex; align-items: center; justify-content: space-between; gap: 8px;">
                        <span style="font-size: 14px; color: var(--lt-text-1, #0f172a);">连接方式</span>
                        <select id="phone-image-comfyui-transport" style="width: 180px; height: 30px; padding: 0 8px; border: 1px solid var(--lt-line-strong, rgba(15, 23, 42, 0.18)); border-radius: 8px; font-size: 12px; background: var(--lt-surface-1, #ffffff);">
                            <option value="tavern" ${comfyuiTransport === 'tavern' ? 'selected' : ''}>酒馆后端（免跨域）</option>
                            <option value="direct" ${comfyuiTransport === 'direct' ? 'selected' : ''}>浏览器直连</option>
                        </select>
                    </div>
                    <div class="setting-desc" id="phone-image-comfyui-transport-desc" style="margin-top: 6px;">${comfyuiTransport === 'tavern'
                        ? '资源读取和生成由酒馆后端转发；旧版酒馆没有 LoRA 代理时会尝试浏览器直连，仍可手动输入文件名。'
                        : '浏览器直接请求 ComfyUI，需在 ComfyUI 启动参数中开启跨域。'}</div>
                </div>

                <div class="setting-item" style="display: flex; align-items: center; justify-content: space-between;">
                    <span style="font-size: 14px; color: var(--lt-text-1, #0f172a);">连接位置</span>
                    <select id="phone-image-comfyui-mode" style="width: 150px; height: 30px; padding: 0 8px; border: 1px solid var(--lt-line-strong, rgba(15, 23, 42, 0.18)); border-radius: 8px; font-size: 12px; background: var(--lt-surface-1, #ffffff);">
                        <option value="local" ${comfyuiMode === 'local' ? 'selected' : ''}>本地</option>
                        <option value="remote" ${comfyuiMode === 'remote' ? 'selected' : ''}>远端 / 云端</option>
                    </select>
                </div>

                <div class="setting-item" id="phone-image-comfyui-local-url-row" style="${comfyuiMode === 'local' ? '' : 'display: none;'}">
                    <div class="setting-label">本地 ComfyUI 地址</div>
                    <div class="setting-desc">切到“本地”时使用，默认端口通常是 8188。</div>
                    <input type="text" id="phone-image-comfyui-url"
                           value="${__app._escapeHtml(comfyuiUrl)}"
                           placeholder="http://127.0.0.1:8188"
                           style="width: 100%; height: 30px; padding: 0 8px; border: 1px solid var(--lt-line-strong, rgba(15, 23, 42, 0.18)); border-radius: 8px; font-size: 12px; background: var(--lt-surface-1, #ffffff); box-sizing: border-box; margin-top: 6px;">
                </div>

                <div class="setting-item" id="phone-image-comfyui-remote-url-row" style="${comfyuiMode === 'remote' ? '' : 'display: none;'}">
                    <div class="setting-label">远端 ComfyUI 地址</div>
                    <div class="setting-desc">填写云端 ComfyUI 的公开 Base URL；工作流、模型和占位符仍使用同一套配置。</div>
                    <input type="text" id="phone-image-comfyui-remote-url"
                           value="${__app._escapeHtml(comfyuiRemoteUrl)}"
                           placeholder="https://your-comfyui.example.com"
                           style="width: 100%; height: 30px; padding: 0 8px; border: 1px solid var(--lt-line-strong, rgba(15, 23, 42, 0.18)); border-radius: 8px; font-size: 12px; background: var(--lt-surface-1, #ffffff); box-sizing: border-box; margin-top: 6px;">
                    <div class="setting-desc" style="margin-top: 6px;">浏览器直连时，远端服务需要开放 /object_info、/prompt、/history、/view 和 /upload/image，并允许跨域访问。</div>
                </div>

                <div class="setting-item">
                    <button id="phone-image-comfyui-refresh" class="phone-image-test-btn" style="width: 100%; height: 34px; border: none; border-radius: 8px; background: var(--lt-accent-soft, rgba(3, 105, 161, 0.10)) !important; color: var(--lt-on-accent, #ffffff) !important; font-size: 13px; font-weight: 600; cursor: pointer;">
                        连接并刷新 ComfyUI 数据
                    </button>
                    <div class="setting-desc" id="phone-image-comfyui-status" style="margin-top: 6px;">${comfyuiTransport === 'tavern'
                        ? '通过酒馆后端读取资源；LoRA 会优先走代理，旧版酒馆不支持时尝试直连。'
                        : '从 /object_info 读取模型、采样器、调度器、VAE、CLIP 和 LoRA。'}</div>
                </div>

                <div class="setting-item">
                    <div class="setting-label">模型</div>
                    <select id="phone-image-comfyui-model" style="width: 100%; height: 30px; padding: 0 8px; border: 1px solid var(--lt-line-strong, rgba(15, 23, 42, 0.18)); border-radius: 8px; font-size: 12px; background: var(--lt-surface-1, #ffffff); box-sizing: border-box; margin-top: 6px;">
                        <option value="${__app._escapeHtml(comfyuiModel)}">${comfyuiModel ? __app._escapeHtml(comfyuiModel) : '未选择模型'}</option>
                    </select>
                </div>

                <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px;">
                    <div class="setting-item">
                        <div class="setting-label">采样器</div>
                        <select id="phone-image-comfyui-sampler" style="width: 100%; height: 30px; padding: 0 8px; border: 1px solid var(--lt-line-strong, rgba(15, 23, 42, 0.18)); border-radius: 8px; font-size: 12px; background: var(--lt-surface-1, #ffffff); box-sizing: border-box; margin-top: 6px;">
                            <option value="${__app._escapeHtml(comfyuiSampler)}">${__app._escapeHtml(comfyuiSampler)}</option>
                        </select>
                    </div>
                    <div class="setting-item">
                        <div class="setting-label">调度器</div>
                        <select id="phone-image-comfyui-scheduler" style="width: 100%; height: 30px; padding: 0 8px; border: 1px solid var(--lt-line-strong, rgba(15, 23, 42, 0.18)); border-radius: 8px; font-size: 12px; background: var(--lt-surface-1, #ffffff); box-sizing: border-box; margin-top: 6px;">
                            <option value="${__app._escapeHtml(comfyuiScheduler)}">${__app._escapeHtml(comfyuiScheduler)}</option>
                        </select>
                    </div>
                    <div class="setting-item">
                        <div class="setting-label">VAE</div>
                        <select id="phone-image-comfyui-vae" style="width: 100%; height: 30px; padding: 0 8px; border: 1px solid var(--lt-line-strong, rgba(15, 23, 42, 0.18)); border-radius: 8px; font-size: 12px; background: var(--lt-surface-1, #ffffff); box-sizing: border-box; margin-top: 6px;">
                            <option value="${__app._escapeHtml(comfyuiVae)}">${comfyuiVae ? __app._escapeHtml(comfyuiVae) : '不指定'}</option>
                        </select>
                    </div>
                    <div class="setting-item">
                        <div class="setting-label">CLIP</div>
                        <select id="phone-image-comfyui-clip" style="width: 100%; height: 30px; padding: 0 8px; border: 1px solid var(--lt-line-strong, rgba(15, 23, 42, 0.18)); border-radius: 8px; font-size: 12px; background: var(--lt-surface-1, #ffffff); box-sizing: border-box; margin-top: 6px;">
                            <option value="${__app._escapeHtml(comfyuiClip)}">${comfyuiClip ? __app._escapeHtml(comfyuiClip) : '不指定'}</option>
                        </select>
                    </div>
                </div>

                <div class="setting-item phone-image-comfyui-lora-setting">
                    <div class="setting-label">LoRA</div>
                    <div class="setting-desc">在弹窗内勾选一个或多个 LoRA，并分别调整权重。工作流原有的其他 LoRA 保持不变。</div>
                    <button type="button" id="phone-image-comfyui-lora-open" class="phone-image-comfyui-lora-open">
                        <span><i class="fa-solid fa-sliders"></i> 选择 LoRA</span>
                        <span id="phone-image-comfyui-lora-count" class="phone-image-comfyui-lora-count">${comfyuiLoras.length}</span>
                    </button>
                    <div id="phone-image-comfyui-lora-summary" class="phone-image-comfyui-lora-summary" title="${__app._escapeHtml(comfyuiLoraSummary)}">
                        ${__app._escapeHtml(comfyuiLoraSummary)}
                    </div>
                </div>

                <div class="setting-item">
                    <div style="display: flex; align-items: center; gap: 5px;">
                        <div class="setting-label">工作流 JSON</div>
                        <button type="button" id="phone-image-comfyui-workflow-help" aria-label="查看 ComfyUI 工作流说明" title="查看说明" style="width: 16px; height: 16px; border: 1px solid var(--lt-line-strong, rgba(15, 23, 42, 0.18)); border-radius: 50%; background: var(--lt-surface-1, #ffffff); color: var(--lt-text-2, #3f4d63); display: flex; align-items: center; justify-content: center; padding: 0; cursor: pointer; font-size: 10px; font-weight: 400; line-height: 1; font-family: Arial, sans-serif;">
                            i
                        </button>
                    </div>
                    <div class="setting-desc">工作流按蜜语、微信/日记、微博分别记住当前选择；微信和日记使用同一套工作流。</div>
                    <select id="phone-image-comfyui-app-select" style="width: 100%; height: 30px; padding: 0 8px; border: 1px solid var(--lt-line-strong, rgba(15, 23, 42, 0.18)); border-radius: 8px; font-size: 12px; background: var(--lt-surface-1, #ffffff); box-sizing: border-box; margin-top: 6px;">
                        ${comfyuiAppOptions}
                    </select>
                    <select id="phone-image-comfyui-workflow-select" style="width: 100%; height: 30px; padding: 0 8px; border: 1px solid var(--lt-line-strong, rgba(15, 23, 42, 0.18)); border-radius: 8px; font-size: 12px; background: var(--lt-surface-1, #ffffff); box-sizing: border-box; margin-top: 6px;">
                        <option value="">未选择工作流</option>
                        ${comfyuiWorkflowOptions}
                    </select>
                    <input type="text" id="phone-image-comfyui-workflow-name"
                           value="${activeComfyUIWorkflowName}"
                           placeholder="工作流名称，例如：基础文生图 / 微信参考图 / SDXL 高清"
                           style="width: 100%; height: 30px; padding: 0 8px; border: 1px solid var(--lt-line-strong, rgba(15, 23, 42, 0.18)); border-radius: 8px; font-size: 12px; background: var(--lt-surface-1, #ffffff); box-sizing: border-box; margin-top: 6px;">
                    <div style="display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin-top: 8px;">
                        <button id="phone-image-comfyui-workflow-save" class="setting-btn" style="height: 30px; padding: 0 8px; font-size: 12px; background: var(--lt-surface-1, #ffffff); color: var(--lt-success, #047857); border: 1px solid var(--lt-line, rgba(255, 255, 255, 0.08)); border-radius: 8px; cursor: pointer;">保存</button>
                        <button id="phone-image-comfyui-workflow-new" class="setting-btn" style="height: 30px; padding: 0 8px; font-size: 12px; background: var(--lt-surface-2, #f1f5f9); color: var(--lt-text-1, #0f172a); border: 1px solid var(--lt-line-strong, rgba(15, 23, 42, 0.18)); border-radius: 8px; cursor: pointer;">新建</button>
                        <button id="phone-image-comfyui-workflow-delete" class="setting-btn" style="height: 30px; padding: 0 8px; font-size: 12px; background: var(--lt-surface-1, #ffffff); color: var(--lt-danger, #dc2626); border: 1px solid var(--lt-line, rgba(255, 255, 255, 0.08)); border-radius: 8px; cursor: pointer;">删除</button>
                        <button id="phone-image-comfyui-workflow-export" class="setting-btn" style="height: 30px; padding: 0 8px; font-size: 12px; background: var(--lt-surface-1, #ffffff); color: var(--lt-accent, #0369a1); border: 1px solid var(--lt-line, rgba(255, 255, 255, 0.08)); border-radius: 8px; cursor: pointer;">导出</button>
                        <button id="phone-image-comfyui-workflow-import" class="setting-btn" style="height: 30px; padding: 0 8px; font-size: 12px; background: var(--lt-surface-1, #ffffff); color: var(--lt-danger, #dc2626); border: 1px solid var(--lt-line, rgba(255, 255, 255, 0.08)); border-radius: 8px; cursor: pointer;">导入</button>
                        <button id="phone-image-comfyui-workflow-clear" class="setting-btn" style="height: 30px; padding: 0 8px; font-size: 12px; background: var(--lt-surface-1, #ffffff); color: var(--lt-text-1, #0f172a); border: 1px solid var(--lt-line-strong, rgba(15, 23, 42, 0.18)); border-radius: 8px; cursor: pointer;">内置</button>
                    </div>
                    <input type="file" id="phone-image-comfyui-workflow-import-file" accept=".json,application/json,text/json" style="display: none;">
                    <button type="button" id="phone-image-comfyui-workflow-edit" class="setting-btn" style="width: 100%; min-height: 34px; margin-top: 8px; padding: 0 10px; border: 1px solid var(--lt-line-strong, rgba(15, 23, 42, 0.18)); border-radius: 8px; background: var(--lt-surface-1, #ffffff); color: var(--lt-text-1, #0f172a); font-size: 12px; cursor: pointer; display: flex; align-items: center; justify-content: space-between; gap: 8px;">
                        <span>编辑工作流 JSON</span>
                        <span id="phone-image-comfyui-workflow-summary" style="min-width: 0; flex: 1; text-align: right; color: var(--lt-text-2, #3f4d63); overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${comfyuiWorkflow ? `${__app._escapeHtml(String(comfyuiWorkflow.length))} 字符` : '未填写'}</span>
                    </button>
                    <textarea id="phone-image-comfyui-workflow" class="phone-image-comfyui-hidden-storage" rows="8"
                              hidden aria-hidden="true">${__app._escapeHtml(comfyuiWorkflow)}</textarea>
                </div>

                <textarea id="phone-image-comfyui-node-mapping" class="phone-image-comfyui-hidden-storage"
                          hidden aria-hidden="true">${__app._escapeHtml(comfyuiNodeMapping)}</textarea>

                <div class="setting-item">
                    <button id="phone-image-test-comfyui" class="phone-image-test-btn" style="width: 100%; height: 34px; border: none; border-radius: 8px; background: var(--lt-accent-soft, rgba(3, 105, 161, 0.10)) !important; color: var(--lt-on-accent, #ffffff) !important; font-size: 13px; font-weight: 600; cursor: pointer;">
                        测试 ComfyUI 工作流连接
                    </button>
                    <div class="setting-desc" id="phone-image-test-comfyui-result" style="margin-top: 6px;">使用当前 App 的 ComfyUI 工作流和尺寸生成测试媒体。</div>
                </div>
            </div>
            <div class="setting-section" id="phone-image-runninghub-section" style="${runninghubDisplay}">
                <div class="setting-section-title">RunningHub 云端工作流</div>
                ${__app._renderImageProviderAppBinding('runninghub', imageProviderAppBindings)}
                <div class="setting-item">
                    <div class="setting-label">API Key</div>
                    <div class="setting-desc">在 <a href="https://www.runninghub.ai" target="_blank" rel="noopener">runninghub.ai</a> 个人中心获取 OpenAPI Key。</div>
                    <input type="password" class="phone-secret-input phone-secret-masked" id="phone-image-runninghub-key"
                           value="${__app._escapeHtml(runninghubKey)}"
                           placeholder="rh-xxxx"
                           autocomplete="off"
                           style="width: 100%; height: 30px; padding: 0 8px; border: 1px solid var(--lt-line-strong, rgba(15, 23, 42, 0.18)); border-radius: 8px; font-size: 12px; background: var(--lt-surface-1, #ffffff); box-sizing: border-box; margin-top: 6px;">
                    <button type="button" class="phone-password-toggle" data-toggle-password-target="phone-image-runninghub-key" aria-label="显示 API Key" title="显示 API Key">
                        <i class="fa-solid fa-eye"></i>
                    </button>
                </div>
                <div class="setting-item">
                    <div class="setting-label">Workflow ID</div>
                    <div class="setting-desc">RunningHub 工作流详情页 URL 末段即为 Workflow ID（形如 uuid）。</div>
                    <input type="text" id="phone-image-runninghub-workflow-id"
                           value="${__app._escapeHtml(runninghubWorkflowId)}"
                           placeholder="工作流 ID"
                           style="width: 100%; height: 30px; padding: 0 8px; border: 1px solid var(--lt-line-strong, rgba(15, 23, 42, 0.18)); border-radius: 8px; font-size: 12px; background: var(--lt-surface-1, #ffffff); box-sizing: border-box; margin-top: 6px;">
                </div>
                <div class="setting-item">
                    <div class="setting-label">机器类型</div>
                    <select id="phone-image-runninghub-instance-type" style="width: 150px; height: 30px; padding: 0 8px; border: 1px solid var(--lt-line-strong, rgba(15, 23, 42, 0.18)); border-radius: 8px; font-size: 12px; background: var(--lt-surface-1, #ffffff);">
                        <option value="default" ${runninghubInstanceType === 'default' ? 'selected' : ''}>默认</option>
                        <option value="gpu_4090" ${runninghubInstanceType === 'gpu_4090' ? 'selected' : ''}>RTX 4090</option>
                        <option value="gpu_a100" ${runninghubInstanceType === 'gpu_a100' ? 'selected' : ''}>A100</option>
                    </select>
                </div>
                <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px;">
                    <div class="setting-item">
                        <div class="setting-label">时长（秒）</div>
                        <input type="number" id="phone-image-runninghub-duration" min="1" max="60" step="1"
                               value="${runninghubDuration}"
                               style="width: 100%; height: 30px; padding: 0 8px; border: 1px solid var(--lt-line-strong, rgba(15, 23, 42, 0.18)); border-radius: 8px; font-size: 12px; background: var(--lt-surface-1, #ffffff); box-sizing: border-box; margin-top: 6px;">
                    </div>
                    <div class="setting-item">
                        <div class="setting-label">Steps</div>
                        <input type="number" id="phone-image-runninghub-steps" min="1" max="100" step="1"
                               value="${runninghubSteps}"
                               style="width: 100%; height: 30px; padding: 0 8px; border: 1px solid var(--lt-line-strong, rgba(15, 23, 42, 0.18)); border-radius: 8px; font-size: 12px; background: var(--lt-surface-1, #ffffff); box-sizing: border-box; margin-top: 6px;">
                    </div>
                </div>
                <div class="setting-item">
                    <button id="phone-image-test-runninghub" class="phone-image-test-btn" style="width: 100%; height: 34px; border: none; border-radius: 8px; background: var(--lt-accent-soft, rgba(3, 105, 161, 0.10)) !important; color: var(--lt-on-accent, #ffffff) !important; font-size: 13px; font-weight: 600; cursor: pointer;">
                        测试 RunningHub 任务链路
                    </button>
                    <div class="setting-desc" id="phone-image-test-runninghub-result" style="margin-top: 6px;">用当前 Workflow ID 创建一个任务并轮询到完成（仅在能出图/出视频时算通过）。</div>
                </div>
            </div>
            <div class="setting-section">
                <div class="setting-section-title">⚙️ 尺寸与通用参数</div>

                <div class="setting-item">
                    <div class="setting-label">各 App 生图尺寸</div>
                    <div class="setting-desc">蜜语默认使用 NAI 竖图；微信和日记默认小方图；微博默认方图。</div>
                    <button type="button" id="phone-image-reset-app-sizes" class="setting-btn" style="width: 100%; height: 30px; margin-top: 8px; border: 1px solid var(--lt-line-strong, rgba(15, 23, 42, 0.18)); border-radius: 8px; background: var(--lt-surface-1, #ffffff); color: var(--lt-text-1, #0f172a); font-size: 12px; cursor: pointer;">恢复默认尺寸</button>
                    <div style="display: grid; grid-template-columns: 72px 1fr 1fr; gap: 8px; align-items: center; margin-top: 8px;">
                        <div style="font-size: 13px; color: var(--lt-text-3, #8a8a8e);">App</div>
                        <div style="font-size: 13px; color: var(--lt-text-3, #8a8a8e);">宽度</div>
                        <div style="font-size: 13px; color: var(--lt-text-3, #8a8a8e);">高度</div>

                        <div style="font-size: 12px; color: var(--lt-text-1, #0f172a);">蜜语</div>
                        <input type="number" id="phone-image-honey-width" min="64" max="2048" step="64" value="${honeyWidth}" style="width: 100%; height: 30px; padding: 0 8px; border: 1px solid var(--lt-line-strong, rgba(15, 23, 42, 0.18)); border-radius: 8px; font-size: 12px; background: var(--lt-surface-1, #ffffff); box-sizing: border-box;">
                        <input type="number" id="phone-image-honey-height" min="64" max="2048" step="64" value="${honeyHeight}" style="width: 100%; height: 30px; padding: 0 8px; border: 1px solid var(--lt-line-strong, rgba(15, 23, 42, 0.18)); border-radius: 8px; font-size: 12px; background: var(--lt-surface-1, #ffffff); box-sizing: border-box;">

                        <div style="font-size: 12px; color: var(--lt-text-1, #0f172a);">微信</div>
                        <input type="number" id="phone-image-wechat-width" min="64" max="2048" step="64" value="${wechatWidth}" style="width: 100%; height: 30px; padding: 0 8px; border: 1px solid var(--lt-line-strong, rgba(15, 23, 42, 0.18)); border-radius: 8px; font-size: 12px; background: var(--lt-surface-1, #ffffff); box-sizing: border-box;">
                        <input type="number" id="phone-image-wechat-height" min="64" max="2048" step="64" value="${wechatHeight}" style="width: 100%; height: 30px; padding: 0 8px; border: 1px solid var(--lt-line-strong, rgba(15, 23, 42, 0.18)); border-radius: 8px; font-size: 12px; background: var(--lt-surface-1, #ffffff); box-sizing: border-box;">

                        <div style="font-size: 12px; color: var(--lt-text-1, #0f172a);">微博</div>
                        <input type="number" id="phone-image-weibo-width" min="64" max="2048" step="64" value="${weiboWidth}" style="width: 100%; height: 30px; padding: 0 8px; border: 1px solid var(--lt-line-strong, rgba(15, 23, 42, 0.18)); border-radius: 8px; font-size: 12px; background: var(--lt-surface-1, #ffffff); box-sizing: border-box;">
                        <input type="number" id="phone-image-weibo-height" min="64" max="2048" step="64" value="${weiboHeight}" style="width: 100%; height: 30px; padding: 0 8px; border: 1px solid var(--lt-line-strong, rgba(15, 23, 42, 0.18)); border-radius: 8px; font-size: 12px; background: var(--lt-surface-1, #ffffff); box-sizing: border-box;">

                        <div style="font-size: 12px; color: var(--lt-text-1, #0f172a);">日记</div>
                        <input type="number" id="phone-image-diary-width" min="64" max="2048" step="64" value="${diaryWidth}" style="width: 100%; height: 30px; padding: 0 8px; border: 1px solid var(--lt-line-strong, rgba(15, 23, 42, 0.18)); border-radius: 8px; font-size: 12px; background: var(--lt-surface-1, #ffffff); box-sizing: border-box;">
                        <input type="number" id="phone-image-diary-height" min="64" max="2048" step="64" value="${diaryHeight}" style="width: 100%; height: 30px; padding: 0 8px; border: 1px solid var(--lt-line-strong, rgba(15, 23, 42, 0.18)); border-radius: 8px; font-size: 12px; background: var(--lt-surface-1, #ffffff); box-sizing: border-box;">

                        <div style="font-size: 12px; color: var(--lt-text-1, #0f172a);">全局兜底</div>
                        <input type="number" id="phone-image-width" min="64" max="2048" step="64" value="${width}" style="width: 100%; height: 30px; padding: 0 8px; border: 1px solid var(--lt-line-strong, rgba(15, 23, 42, 0.18)); border-radius: 8px; font-size: 12px; background: var(--lt-surface-1, #ffffff); box-sizing: border-box;">
                        <input type="number" id="phone-image-height" min="64" max="2048" step="64" value="${height}" style="width: 100%; height: 30px; padding: 0 8px; border: 1px solid var(--lt-line-strong, rgba(15, 23, 42, 0.18)); border-radius: 8px; font-size: 12px; background: var(--lt-surface-1, #ffffff); box-sizing: border-box;">
                    </div>
                </div>

                <div class="setting-item">
                    <div class="phone-image-prompt-label-row">
                        <div class="setting-label">固定前置提示词</div>
                        <button type="button" id="phone-image-fixed-prompt-expand" class="phone-image-prompt-expand-btn" aria-label="展开编辑固定前置提示词" title="展开编辑" aria-haspopup="dialog">
                            <i class="fa-solid fa-expand" aria-hidden="true"></i>
                        </button>
                    </div>
                    <div class="setting-desc">按当前 App 生效；使用 ComfyUI 时按 App + 当前工作流独立保存；日记跟随微信。画师串可放这里。</div>
                    <textarea id="phone-image-fixed-prompt" style="width: 100%; min-height: 58px; padding: 8px; border: 1px solid var(--lt-line-strong, rgba(15, 23, 42, 0.18)); border-radius: 8px; font-size: 12px; background: var(--lt-surface-1, #ffffff); box-sizing: border-box; resize: vertical; margin-top: 6px;">${fixedPrompt}</textarea>
                </div>

                <div class="setting-item">
                    <div class="phone-image-prompt-label-row">
                        <div class="setting-label">固定后置提示词</div>
                        <button type="button" id="phone-image-fixed-prompt-end-expand" class="phone-image-prompt-expand-btn" aria-label="展开编辑固定后置提示词" title="展开编辑" aria-haspopup="dialog">
                            <i class="fa-solid fa-expand" aria-hidden="true"></i>
                        </button>
                    </div>
                    <div class="setting-desc">按当前 App 生效；使用 ComfyUI 时按 App + 当前工作流独立保存；日记跟随微信，会拼在 AI 本轮提示词后面。</div>
                    <textarea id="phone-image-fixed-prompt-end" style="width: 100%; min-height: 58px; padding: 8px; border: 1px solid var(--lt-line-strong, rgba(15, 23, 42, 0.18)); border-radius: 8px; font-size: 12px; background: var(--lt-surface-1, #ffffff); box-sizing: border-box; resize: vertical; margin-top: 6px;">${fixedPromptEnd}</textarea>
                </div>

                <div class="setting-item">
                    <div class="phone-image-prompt-label-row">
                        <div class="setting-label">负面提示词</div>
                        <button type="button" id="phone-image-negative-prompt-expand" class="phone-image-prompt-expand-btn" aria-label="展开编辑负面提示词" title="展开编辑" aria-haspopup="dialog">
                            <i class="fa-solid fa-expand" aria-hidden="true"></i>
                        </button>
                    </div>
                    <div class="setting-desc">按当前 App 生效；使用 ComfyUI 时按 App + 当前工作流独立保存；日记跟随微信，例如 low quality、bad hands、text、watermark。</div>
                    <textarea id="phone-image-negative-prompt" style="width: 100%; min-height: 70px; padding: 8px; border: 1px solid var(--lt-line-strong, rgba(15, 23, 42, 0.18)); border-radius: 8px; font-size: 12px; background: var(--lt-surface-1, #ffffff); box-sizing: border-box; resize: vertical; margin-top: 6px;">${negativePrompt}</textarea>
                </div>

                <div class="setting-item phone-image-novelai-only" style="${novelaiOnlyDisplay}">
                    <div class="setting-label">氛围转移设置</div>
                    <div class="setting-desc">对应 NovelAI 官网的 Vibe Transfer，所有 App 的 NAI v4 / 4.5 生图共用当前启用组。</div>
                    <div style="display:grid; grid-template-columns:1fr 84px; gap:8px; margin-top:8px;">
                        <select id="phone-image-novelai-vibe-group-select" style="width:100%; height:30px; padding:0 8px; border:1px solid var(--lt-line-strong, rgba(15, 23, 42, 0.18)); border-radius:8px; font-size:12px; background:var(--lt-surface-1, #ffffff); box-sizing:border-box;">
                            <option value="">未选择 Vibe 组</option>
                            ${novelaiVibeGroupOptions}
                        </select>
                        <button type="button" id="phone-image-novelai-vibe-upload" style="height:30px; border:none; border-radius:8px; background:var(--lt-accent-soft, rgba(3, 105, 161, 0.10)) !important; color:var(--lt-on-accent, #ffffff) !important; font-size:12px; font-weight:600; cursor:pointer;">
                            <i class="fa-solid fa-upload"></i> 添加
                        </button>
                    </div>
                    <input type="text" id="phone-image-novelai-vibe-group-name"
                           value="${activeNovelAIVibeGroupName}"
                           placeholder="Vibe 组名称，例如：官网漫画风 / 暖色电影感"
                           style="width:100%; height:30px; padding:0 8px; border:1px solid var(--lt-line-strong, rgba(15, 23, 42, 0.18)); border-radius:8px; font-size:12px; background:var(--lt-surface-1, #ffffff); box-sizing:border-box; margin-top:6px;">
                    <div style="display:grid; grid-template-columns:1fr 1fr 1fr; gap:8px; margin-top:8px;">
                        <button type="button" id="phone-image-novelai-vibe-save" style="height:30px; padding:0 8px; font-size:12px; background:var(--lt-surface-1, #ffffff); color:var(--lt-success, #047857); border:1px solid var(--lt-line, rgba(255, 255, 255, 0.08)); border-radius:8px; cursor:pointer;">保存组</button>
                        <button type="button" id="phone-image-novelai-vibe-new" style="height:30px; padding:0 8px; font-size:12px; background:var(--lt-surface-2, #f1f5f9); color:var(--lt-text-1, #0f172a); border:1px solid var(--lt-line-strong, rgba(15, 23, 42, 0.18)); border-radius:8px; cursor:pointer;">新建组</button>
                        <button type="button" id="phone-image-novelai-vibe-delete" style="height:30px; padding:0 8px; font-size:12px; background:var(--lt-surface-1, #ffffff); color:var(--lt-danger, #dc2626); border:1px solid var(--lt-line, rgba(255, 255, 255, 0.08)); border-radius:8px; cursor:pointer;">删除组</button>
                    </div>
                    <div id="phone-image-novelai-vibe-list" style="margin-top:8px;">
                        ${novelaiVibeGroupItemsHtml}
                    </div>
                    <input type="file" id="phone-image-novelai-vibe-file" accept="image/png,image/jpeg,image/webp,image/*" multiple style="display:none;">
                    <div class="setting-desc" id="phone-image-novelai-vibe-status" style="margin-top:8px;"></div>
                </div>

                <div class="setting-item setting-toggle phone-image-novelai-only" style="${novelaiOnlyDisplay}">
                    <div>
                        <div class="setting-label">启用 Vibe 组氛围转移</div>
                        <div class="setting-desc">使用当前 Vibe 组进行氛围转移。</div>
                    </div>
                    <label class="toggle-switch">
                        <input type="checkbox" id="phone-image-novelai-vibe-enabled" ${novelaiVibeEnabled ? 'checked' : ''}>
                        <span class="toggle-slider"></span>
                    </label>
                </div>

                <div class="setting-item setting-toggle phone-image-novelai-only" style="${novelaiOnlyDisplay}">
                    <div>
                        <div class="setting-label">Normalize Reference Strength Values</div>
                        <div class="setting-desc">开启后会把当前组内 Vibe 强度归一化为总和 1.0。</div>
                    </div>
                    <label class="toggle-switch">
                        <input type="checkbox" id="phone-image-novelai-vibe-normalize-strength" ${novelaiVibeNormalizeStrength ? 'checked' : ''}>
                        <span class="toggle-slider"></span>
                    </label>
                </div>
            </div>
        `;
}
