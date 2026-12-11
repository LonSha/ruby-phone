/**
 * tests/_settings_sections_probe.mjs — [R27-O17] 设置页分区渲染的**字节对拍**取数口
 *
 * 【为什么需要它】O17 要把 `settings-app.js`（12,863 行）按「外观/通知/隐私/存储/关于」
 *   立 View 边界：把整段 `render*Section()` 函数体逐字搬到 `apps/settings/settings-views/`。
 *   「搬出去」这件事最贵的风险不是语法（`node --check` 就能抓），而是**输出变了却没人响** ——
 *   少一个空格、漏一个 `data-*`、`this` 绑错一层，页面照样画出来，只是某一项悄悄不显示。
 *   所以本文件只做一件事：用**固定夹具**把每个分区的 HTML 取出来，供改前/改后逐字节对拍。
 *
 * 【夹具必须真的进状态】分区渲染面大量读 storage（开关/数字/JSON），空 storage 会让
 *   大半分区退化成「全是默认值」，那样的对拍只能证明「默认分支没变」，证明不了「有值时没变」。
 *   故本文件种了一批真形态的键（开 / 关 / 数字 / JSON / 历史数组各自都有代表）。
 *
 * 【确定性】同一份源码 + 同一份夹具必须给出同一串字节（md5 稳定）。不读时钟、不读随机数、
 *   不读真实宿主；`window` 用最小桩（只提供被读到的成员，读到未桩的成员一律 undefined，
 *   与「宿主没装」同形 —— 这也是本仓一贯的降级口径）。
 */

import path from 'node:path';
import { pathToFileURL } from 'node:url';

/* ── 宿主桩 ───────────────────────────────────────────────────────────── */
/* 冻钟：设置页的「时间格式」分区会渲染一行**实时预览**（`预览：21:17 · 2026-12-07 …`）。
 *   那是产品行为（预览就该是真时间），但对拍必须确定 —— 否则 md5 每一分钟变一次，
 *   台账秒变陈旧、判据天天假红。故把 Date 换成固定时钟：`Date.now()` 与 `new Date()`
 *   一律返回 FIXED_NOW，带参数的构造与其余静态方法照旧。 */
/* 冻时区：分区预览用**本地时间**格式化（`21:17`），同一串 FIXED_NOW 在 UTC 与 Asia/Shanghai
 *   下会差 8 小时 —— 基线 md5 于是随运行机器的 TZ 变，台账形同虚设。故在模块入口把 TZ
 *   钉成 UTC（必须在任何 Date 取值之前设置；Node 允许运行期改 TZ）。 */
process.env.TZ = 'UTC';
export const FIXED_NOW = Date.UTC(2026, 11, 7, 13, 17, 0);

function freezeClock() {
    const RealDate = globalThis.__rpRealDate || Date;
    globalThis.__rpRealDate = RealDate;
    const Frozen = function (...args) {
        if (args.length === 0) return new RealDate(FIXED_NOW);
        return new RealDate(...args);
    };
    Frozen.prototype = RealDate.prototype;
    Frozen.now = () => FIXED_NOW;
    Frozen.parse = RealDate.parse;
    Frozen.UTC = RealDate.UTC;
    globalThis.Date = Frozen;
}

export function installHostStub() {
    freezeClock();
    if (!globalThis.window) globalThis.window = {};
    if (!globalThis.document) {
        const el = () => ({
            style: {}, dataset: {}, classList: { add() {}, remove() {}, contains: () => false },
            setAttribute() {}, removeAttribute() {}, appendChild() {}, addEventListener() {},
            querySelector: () => null, querySelectorAll: () => [], innerHTML: '', textContent: ''
        });
        globalThis.document = {
            createElement: el, querySelector: () => null, querySelectorAll: () => [],
            addEventListener() {}, body: el(), head: el(), documentElement: el()
        };
    }
    /* 宿主上下文：`_safeGetContext()` 读的是全局 `SillyTavern.getContext()`，
     * 不桩它就一路返回 null —— 「大厅现实联动」分区于是永远画成「未读取到角色卡列表」，
     * 那个分支对拍再准也盖不到真行。故给一份**真形态**的上下文：两张角色卡 + 两个用户组，
     * 且各自的 id 能对上夹具里的 `char:<avatar>` / `group:<id>` 形态。 */
    if (!globalThis.SillyTavern) {
        globalThis.SillyTavern = {
            getContext: () => ({
                characters: [
                    { id: 'c0', name: '阿岚', avatar: 'alan.png' },
                    { id: 'c1', name: '白鹭', avatar: 'egret.png' }
                ],
                groups: [
                    { id: 'g1', name: '夜行组', members: ['alan.png', 'egret.png'] },
                    { id: 'g2', name: '清晨组', members: ['alan.png'] }
                ]
            })
        };
    }
    return globalThis.window;
}

/* 真形态夹具：开 / 关 / 数字 / JSON / 数组 各有代表，且集中在设置页真正读的键上 */
/* 真形态夹具：**键名必须是各读取口自己用的那串字面量**（这一条踩过两次）——
 *   第一版夹具按「看上去合理」命名（`phone-dock-count` 之类），跑出来 12 个分区里
 *   有 10 个对扰动毫无反应：它们读的是 `dock-apps` / `sys_time_format` / `trb_touch_readability_v1`
 *   这些**真实键**，夹具根本没进它们的读口。空响应的对拍只能证明「缺省分支没变」，
 *   而那恰好是拆分最不容易弄坏的分支。故本表逐个按「读取方源码里 `storage.get('…')`
 *   或配置模块导出的 `_KEY` 常量」抄下来，值取各读取方期待的形态（JSON 串 / 布尔 / 数字）。
 *   敏感度由 tests/r27_o17_settings_view_boundary.test.mjs 的 C 组逐分区验证（不敏感就红）。 */
const FIXTURE = [
    /* ── 外观 · 桌面：renderDockConfig 读 dock-apps（JSON 数组） */
    ['dock-apps', JSON.stringify(['wechat', 'weibo', 'phone', 'settings'])],
    /* 外观 · 桌面/应用名：_getCustomAppNames 读 phone-app-custom-names（JSON 对象） */
    ['phone-app-custom-names', JSON.stringify({ wechat: '微信', weibo: '微博', settings: '设置' })],
    /* 外观 · 图标：ImageManager 的落盘键 phone_image_paths（图标缓存就在这一档里） */
    ['phone_image_paths', JSON.stringify({ appIcons: { wechat: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==' }, customIcons: {}, wallpapers: [], albumIndex: [] })],
    /* 外观 · 时间格式：config/time-format.js 的 FORMAT_STORAGE_KEY = sys_time_format */
    ['sys_time_format', JSON.stringify({ hourCycle: 'h12', dateStyle: 'cn', zone: 'fixed', zoneOffsetMinutes: 480 })],
    /* 外观 · 无障碍三档：config/touch-readability-baseline.js 的 STORAGE_KEY */
    ['trb_touch_readability_v1', JSON.stringify({ fontScale: 1.15, motion: 'reduced', contrast: 'high' })],
    /* ── 通知 · 分级与免打扰：config/notify-tiers.js 的 DND_SCHEDULE_KEY / system-controls 的 sys_dnd */
    ['rp22_dnd_schedule', JSON.stringify({ enabled: true, window: { start: 22, end: 8 } })],
    ['sys_dnd', true],
    /* 通知 · 快捷键：config/keyboard-map.js 的 SHORTCUT_STORAGE_KEY */
    ['sys_keyboard_shortcuts', JSON.stringify({ back: 'Escape', home: 'Ctrl+Shift+H' })],
    /* ── 隐私 · 记忆权限：_getMemoryPermissionMap 读 phone_memory_permissions（JSON 对象） */
    ['phone_memory_permissions', JSON.stringify({ wechat: 'allow', diary: 'deny', weibo: 'ask' })],
    ['phone-settings-memory-permission-open', true],
    ['phone-user-message-listener-enabled', false],
    ['phone-wechat-offline-clean-user-reply-enabled', false],
    ['phone-injection-require-variable-enabled', true],
    /* 隐私 · 标签过滤：config/tag-filter.js 的 PHONE_TAG_FILTER_KEYS 三键 */
    ['phone_tag_filter_enabled', true],
    ['phone_tag_filter_blacklist', '["nsfw","meta"]'],
    ['phone_tag_filter_whitelist', '["daily"]'],
    ['phone-settings-memory-tag-filter-open', true],
    /* ── 存储 · 回收站：config/recycle-bin.js 的 RECYCLE_BIN_KEY / RECYCLE_BIN_SWITCH_KEY
     *   条目形态照 record() 写出的字段（binId / app / kind / label / deletedAt / payload） */
    ['recycle_bin_v1', JSON.stringify([
        { binId: 'wechat:entry:1796500000000', app: 'wechat', kind: 'entry', label: '与阿岚的一段对话', deletedAt: 1796500000000, payload: { text: '被删掉的那条记录内容' } },
        { binId: 'album:photo:1796400000000', app: 'album', kind: 'photo', label: '雨夜街角', deletedAt: 1796400000000, payload: { path: 'album/2026/12/rain.jpg' } },
        { binId: 'diary:entry:1796300000000', app: 'diary', kind: 'entry', label: '（无快照）', deletedAt: 1796300000000, payload: null }
    ])],
    ['recycle_bin_enabled', true],
    ['phone-settings-recycle-bin-open', true],
    /* ── 关于 · 大厅互联：settings-views/shared.js 的两个键 */
    ['phone-lobby-link-character-ids', '["char:alan.png"]'],
    ['phone-lobby-link-group-ids', '["group:g1"]'],
    /* ── 图像生成：renderImageGenerationSection 直接读的那批 phone-image-* 真键 */
    ['phone-image-enabled', 'true'],
    ['phone-image-provider', 'sd'],
    ['phone-image-sd-url', 'http://127.0.0.1:7860'],
    ['phone-image-sd-model', 'anime-v3'],
    ['phone-image-sd-vae', 'vae-ft'],
    ['phone-image-sd-sampler', 'DPM++ 2M'],
    ['phone-image-sd-scheduler', 'Karras'],
    ['phone-image-sd-steps', '28'],
    ['phone-image-sd-cfg', '7'],
    ['phone-image-sd-width', '832'],
    ['phone-image-sd-height', '1216'],
    ['phone-image-sd-negative', 'lowres, bad hands'],
    ['phone-image-sd-lora', 'detail-tweak'],
    ['phone-image-sd-hires-fix', 'true'],
    ['phone-image-sd-upscaler', 'R-ESRGAN 4x+'],
    ['phone-image-sd-adetailer', 'false'],
    ['phone-image-sd-restore-faces', 'true'],
    ['phone-image-seed', '1234567'],
    ['phone-image-novelai-model', 'nai-diffusion-3'],
    ['phone-image-novelai-url', 'https://api.novelai.net'],
    ['phone-image-novelai-sampler', 'k_euler_ancestral'],
    ['phone-image-novelai-site', 'official'],
    ['phone-image-openai-model', 'gpt-image-1'],
    ['phone-image-openai-quality', 'high'],
    ['phone-image-openai-site', 'official'],
    ['phone-image-comfyui-url', 'http://127.0.0.1:8188'],
    ['phone-image-comfyui-model', 'sd_xl_base_1.0.safetensors'],
    ['phone-image-comfyui-sampler', 'euler'],
    ['phone-image-comfyui-scheduler', 'normal'],
    ['phone-image-runninghub-workflow-id', 'wf-42'],
    ['phone-image-runninghub-steps', '30'],
    ['phone-image-siliconflow-model', 'Kwai-Kolors/Kolors'],
    ['phone-image-active-comfyui-app', 'wechat'],
    ['phone-image-active-prompt-app', 'wechat'],
    ['image_generation_model', 'sd'],
    ['siliconflow_api_key', 'sk-fixture'],
    ['phone-tts-provider', 'minimax_cn'],
    ['phone-tts-voice', 'female-shaonv'],
    ['phone-asr-provider', 'openai']
];

export function makeStorage(overrides) {
    const map = new Map(FIXTURE);
    /* overrides：负控制用 —— 把夹具里某个键换成另一个值，看该分区输出是否真的跟着变。
     * 传 null 表示删除该键（走缺省分支）。 */
    if (overrides) {
        for (const [k, v] of Object.entries(overrides)) {
            if (v === null) map.delete(k); else map.set(k, v);
        }
    }
    return {
        map,
        get(key, dflt) { return map.has(key) ? map.get(key) : dflt; },
        async set(key, value) { map.set(key, value); return true; },
        async remove(key) { map.delete(key); return true; },
        getContext() {
            return { name2: '对拍角色', characterId: '0', characters: [{ name: '对拍角色' }] };
        }
    };
}

/** 分区清单：名字 → 调用参数（与主文件里的既有签名一致，不动签名） */
export const SECTIONS = [
    ['appearance.dock', 'renderDockConfig', []],
    ['appearance.appIcon', 'renderAppIconUpload', []],
    ['appearance.appName', 'renderAppNameCustomization', []],
    ['appearance.timeFormat', 'renderTimeFormatSection', []],
    ['appearance.a11y', 'renderA11yTriadSection', []],
    ['notification.tier', 'renderNotifyTierSection', []],
    ['notification.shortcut', 'renderShortcutSection', []],
    ['privacy.memoryPermission', 'renderMemoryPermissionSection', []],
    ['privacy.tagFilter', 'renderTagFilterSection', []],
    ['storage.recycleBin', 'renderRecycleBinSection', []],
    ['about.lobbyLink', 'renderLobbyLinkSection', [null]],
    ['image.generation', 'renderImageGenerationSection', []]
];

/**
 * 取一次全部分区的 HTML。
 * @param {string} repoRoot 仓库根（绝对路径）
 * @returns {Promise<Record<string, string>>}
 */
export async function renderSections(repoRoot, appRelPath = 'apps/settings/settings-app.js', storage = null) {
    installHostStub();
    /* appRelPath：允许指向「改前的同一份源码」副本（如 `_head_app.js`）——
     *   这样基线与现状可以在同一个冻钟、同一套夹具下逐字节对拍。 */
    const mod = await import(pathToFileURL(path.resolve(repoRoot, appRelPath)).href);
    const localIconDir = pathToFileURL(path.resolve(repoRoot, 'phone') + path.sep).href;
    const app = new mod.SettingsApp({}, storage || makeStorage(), {});
    const out = {};
    for (const [label, method, args] of SECTIONS) {
        const fn = app[method];
        if (typeof fn !== 'function') {
            out[label] = null;
            continue;
        }
        out[label] = String(fn.apply(app, args));
        // 两个网格的默认图标来自 import.meta.url；只固定目录，保留资源名和自定义图标。
        if (label === 'appearance.dock' || label === 'appearance.appIcon') {
            out[label] = out[label].replaceAll("url('" + localIconDir, "url('file:///__rp_fixture__/phone/");
        }
    }
    return out;
}
