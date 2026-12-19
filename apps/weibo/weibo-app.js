/* ========================================================
 *  RubyPhone — SillyTavern 虚拟智能手机 UI
 *  作者 (Author): LonSha
 *
 * 本仓为独立实现（Zero-Database Architecture），不含任何第三方未授权代码。
 * 对外显示名统一为 RubyPhone。
 *
 * 版权 (c) 2026 LonSha。采 MIT 许可。
 * ======================================================== */
// ========================================
// 微博APP - 主控制器
// ========================================
import { WeiboData } from './weibo-data.js';
import { WeiboView } from './weibo-view.js';
// [v2.28.0] 实例级资源域（App 内一次性轮询等常驻资源随实例回收）
import { childRuntime } from '../../config/runtime-lifecycle.js';
/* [R30 · 合并第 3 组] 信息流组合并：weibo 当宿主，吸收 8 个同族 App 的入口。
 *   模块本体一行未删（各 apps/<id>/ 全留），只是不再各占一个桌面图标；
 *   被并关系真源 config/app-merge-aliases.js，宿主侧补投/页签条公用件 config/app-merge-host.js。 */
import {
    ensureMergedAppAssets, hostTabBarHtml, bindHostTabBar, mergedAppShell, hostSubBodies
} from '../../config/app-merge-host.js';
/* [R30 · 第 18 组] 创作台并进内容信息流（本体与视图一行未改，走代理 shell）。 */
import { CreationdeskApp } from '../creationdesk/creationdesk-app.js';
/* [R30 · 第 22 组] 三面内容台：世界脉搏 / 同人商店 / PV 案头（本体与视图一行未改，走代理 shell）。 */
import { WorldpulseApp } from '../worldpulse/worldpulse-app.js';
import { DoujinApp } from '../doujin/doujin-app.js';
import { PvdeskApp } from '../pvdesk/pvdesk-app.js';
/* 表面色：被并的 5 个 App（B站/贴吧/桃宝/老福特/Pixiv）是深底设计（浅字），
 *   在宿主 weibo 的浅底图层里必须按各自的表面色铺底，否则浅字压浅底看不见。 */
import { appSurfaceColor } from '../../config/app-surfaces.js';
import { XhsApp } from '../xhs/xhs-app.js';
import { BiliApp } from '../bilibili/bili-app.js';
import { PixivApp } from '../pixiv/pixiv-app.js';
import { LofterApp } from '../lofter/lofter-app.js';
import { TiebaApp } from '../tieba/tieba-app.js';
import { TaobaoApp } from '../taobao/taobao-app.js';
import { SocialApp } from '../social/social-app.js';
import { SocialguardApp } from '../socialguard/socialguard-app.js';
/* [R30 · 合并第 6 组] 文本试算器同族：微博文本（weibotext）/ B站换算（bilifmt）挂进 weibo 的第十、十一档。 */
import { WeiboTextApp } from './weibo-text-app.js';
import { BiliFormatApp } from '../bilibili/bili-format-app.js';
/** 宿主四档→九档：微博本体 + 8 个被并进来的同族 App（顺序即页签条顺序）。 */
const WEIBO_HOST_TABS = [
    { id: 'weibo', label: '微博' },
    { id: 'xhs', label: '小红书' },
    { id: 'bilibili', label: 'B站' },
    { id: 'pixiv', label: 'Pixiv' },
    { id: 'lofter', label: '老福特' },
    { id: 'tieba', label: '贴吧' },
    { id: 'taobao', label: '桃宝' },
    { id: 'social', label: '朋友圈' },
    { id: 'socialguard', label: '熟人案头' },
    /* [R30 · 合并第 6 组] 文本试算器两档：微博文本解析 / B站换算。 */
    { id: 'weibotext', label: '微博文本' },
    { id: 'bilifmt', label: 'B站换算' },
    /* [R30 · 第 18 组] 创作台 */
    { id: 'creationdesk', label: '创作台' },
    /* [R30 · 第 22 组] 三面内容台 */
    { id: 'worldpulse', label: '世界脉搏' },
    { id: 'doujin', label: '同人商店' },
    { id: 'pvdesk', label: 'PV 案头' }
];

export class WeiboApp {
    constructor(phoneShell, storage) {
        this.phoneShell = phoneShell;
        this.storage = storage;
        this._rt = childRuntime('weibo-app');
        /* [R30 · 合并第 3 组] 宿主页签态与 8 个被并子实例（懒建，见 _ensureSubApps）。 */
        this._hostTab = 'weibo';
        this._xhsApp = null;
        this._bilibiliApp = null;
        this._pixivApp = null;
        this._lofterApp = null;
        this._tiebaApp = null;
        this._taobaoApp = null;
        this._socialApp = null;
        this._socialguardApp = null;
        /* [R30 · 合并第 6 组] 文本试算器两个子实例（懒建，见 _ensureSubApps）。 */
        this._weibotextApp = null;
        this._bilifmtApp = null;
        /* [R30 · 第 18 组] 创作台的槽位 + 代理挂载现场。 */
        this._creationdeskApp = null;
        /* [R30 · 第 22 组] 三面内容台的懒建槽位。 */
        this._worldpulseApp = null;
        this._doujinApp = null;
        this._pvdeskApp = null;
        this._proxyTarget = null;
        this._subShell = mergedAppShell(this.phoneShell, () => this._proxyTarget);

        // 预加载CSS，避免首次打开闪烁
        this._preloadCSS();

        // 初始化数据和视图
        this.weiboData = new WeiboData(storage);
        this.weiboView = new WeiboView(this);

        // 滑动返回防抖
        this._lastSwipeTime = 0;

        // 监听滑动返回事件
        this._swipeHandler = () => this.handleSwipeBack();
        window.addEventListener('phone:swipeBack', this._swipeHandler);
    }

    _preloadCSS() {
        if (document.getElementById('weibo-css')) return;
        const link = document.createElement('link');
        link.id = 'weibo-css';
        link.rel = 'stylesheet';
        link.href = new URL('./weibo.css?v=1.0.0', import.meta.url).href;
        document.head.appendChild(link);
    }

    // ========================================
    // 🎯 主渲染入口
    // ========================================
    /* [R30 · 合并第 3 组] 宿主分派：第一档「微博」走原渲染通路（setContent 首页）；
     *   其余八档挂进宿主页签体（同一个 weibo-home 图层，不新建图层，返回键历史不变）。 */
    render() {
        const tab = this._hostTab || 'weibo';
        if (tab === 'weibo') { this._renderWeiboHome(); return; }
        this._renderHostShell(tab);
    }

    /* 原主渲染入口（v4.203.0 的样式就绪说明原样保留）：微博首页 = 宿主第一档页签。 */
    _renderWeiboHome() {
        /* [v4.203.0 · 修真缺陷] 原判据是 `if (cssLink && !cssLink.sheet)` ——「样式没就绪就先别渲染」。
         *   问题：`link.sheet` 在**跨源**时恒为 null（Chromium 规范行为，无 CORS 头不给 CSSOM）。
         *   本仓的 <link> 由 import.meta.url 拼成 http://127.0.0.1:<每次随机端口>/apps/weibo/weibo.css，
         *   端口变了就是跨源 —— 于是这条守卫**每次都为真**：注册一个 {once:true} 的 load 监听后 return，
         *   而 load 早在这一次调用之前就触发过了，监听器永远等不到第二次 load。
         *   结果不是「晚一点渲染」，是**整个渲染被静默吞掉**：
         *     实测（Chromium 131 / 390x844）第二次 render() 后 renderMs=0、domTitle 仍是旧值、
         *     资料卡不出现、底栏 opacity 读到 1 —— 看上去像「样式没生效」，其实是 DOM 根本没重绘。
         *   取舍：不拿「样式是否就绪」去 gate「是否渲染」。
         *     样式晚到只是短暂 FOUC（几十毫秒）；整页不渲染是功能消失。后者严重得多，
         *     所以先渲染，样式确认到位后再补一次（补渲染幂等，此时用户通常还没滚动）。
         *   [定案] 就绪判据换掉：不用 sheet（跨源不可靠），改用 load/error 事件落 dataset 标记 +
         *     resource timing 兜底（缓存命中时 load 可能早于本函数执行）。 */
        const cssLink = document.getElementById('weibo-css');
        this.weiboView.render();
        if (cssLink && cssLink.dataset.rpCssReady !== '1') {
            this._hookCssReady(cssLink);
        }
    }

    /* [R30 · 合并第 3 组] 页签投递口：旧入口（xhs / tieba / …）在 index.js 咽喉处被改写成
     *   { appId: 'weibo', tab: <被并的 appId> }（真源 config/app-merge-aliases.js）。
     *   白名单写成**内联字符串数组**：tests/system-v3650 B 组按 shape 'array' 从本方法窗口里
     *   抽取，与 config/tab-source.js 的 weibo 行逐条对账（投了必须到）。 */
    setTab(tab) {
        const t = String(tab || '');
        /* [R30 · 合并第 6 组] 白名单补进 weibotext / bilifmt 两档（内联数组，v3650 B 组按 shape array 对账）。 */
        const ok = ['weibo', 'xhs', 'bilibili', 'pixiv', 'lofter', 'tieba', 'taobao', 'social', 'socialguard',
            'weibotext', 'bilifmt', 'creationdesk', 'worldpulse', 'doujin', 'pvdesk'];
        if (!ok.includes(t)) return;
        this._hostTab = t;
    }

    /* [R30 · 合并第 3 组] 跨 App 靶心转发：ref 的归属 appId 若是被并的子 App（pixiv / lofter …），
     *   宿主切到那一档并把 ref 转投给子实例。契约与各 App 的 openRef 相同：只点亮详情态、
     *   自己不渲染（index.js 随后调 render，宿主再按 _hostTab 挂载对应页签体）。 */
    openRef(ref) {
        const appId = String((ref && ref.appId) || '');
        if (!appId || appId === 'weibo') return { ok: false, reason: 'not-merged-target' };
        if (!WEIBO_HOST_TABS.some((t) => t.id === appId)) return { ok: false, reason: 'unknown-target' };
        const sub = this._ensureSubApps()[appId];
        if (!sub || typeof sub.openRef !== 'function') return { ok: false, reason: 'no-open-ref' };
        this._hostTab = appId;
        return sub.openRef(ref);
    }

    /* 8 个被并进来的 App 懒建；仍挂在 window.VirtualPhone.<key> 上（换会话重绑表按 key 找它们
     *   调 onChatChanged，见 index.js 的 ST_PHONE_REBIND_APP_KEYS）。 */
    _ensureSubApps() {
        const shell = this._subShell;
        /* [R30 · 第 20 组·统一挂载口] 子实例一律用**代理 shell**：前几组只把后加的几只接上代理，早期并进的那批拿的是真 shell，
         *   渲染写回主屏布层（而不是本档页签体）⇒ 页签体空白、内容跑到外层。浏览器门 r30-*-host 实测：
         *   tab-mount-xhs / -tieba / -punchcard 等 20 多条“子节点=0”。改成同一个代理后，子 App 模块本体与视图一行未改。 */
        const storage = this.storage;
        const hasVp = (typeof window !== 'undefined' && window.VirtualPhone);
        if (!this._xhsApp) this._xhsApp = hasVp ? (window.VirtualPhone.xhsApp = new XhsApp(shell, storage)) : new XhsApp(shell, storage);
        if (!this._bilibiliApp) this._bilibiliApp = hasVp ? (window.VirtualPhone.bilibiliApp = new BiliApp(shell, storage)) : new BiliApp(shell, storage);
        if (!this._pixivApp) this._pixivApp = hasVp ? (window.VirtualPhone.pixivApp = new PixivApp(shell, storage)) : new PixivApp(shell, storage);
        if (!this._lofterApp) this._lofterApp = hasVp ? (window.VirtualPhone.lofterApp = new LofterApp(shell, storage)) : new LofterApp(shell, storage);
        if (!this._tiebaApp) this._tiebaApp = hasVp ? (window.VirtualPhone.tiebaApp = new TiebaApp(shell, storage)) : new TiebaApp(shell, storage);
        if (!this._taobaoApp) this._taobaoApp = hasVp ? (window.VirtualPhone.taobaoApp = new TaobaoApp(shell, storage)) : new TaobaoApp(shell, storage);
        if (!this._socialApp) this._socialApp = hasVp ? (window.VirtualPhone.socialApp = new SocialApp(shell, storage)) : new SocialApp(shell, storage);
        if (!this._socialguardApp) this._socialguardApp = hasVp ? (window.VirtualPhone.socialguardApp = new SocialguardApp(shell, storage)) : new SocialguardApp(shell, storage);
        /* [R30 · 合并第 6 组] 文本试算器两个子实例同样挂 VirtualPhone（换会话重绑表按 key 找它们）。 */
        if (!this._weibotextApp) this._weibotextApp = hasVp ? (window.VirtualPhone.weiboTextApp = new WeiboTextApp(shell, storage)) : new WeiboTextApp(shell, storage);
        if (!this._bilifmtApp) this._bilifmtApp = hasVp ? (window.VirtualPhone.biliFmtApp = new BiliFormatApp(shell, storage)) : new BiliFormatApp(shell, storage);
        /* [R30 · 第 18 组] 创作台走代理 shell。 */
        const sub = this._subShell;
        if (!this._creationdeskApp) this._creationdeskApp = hasVp ? (window.VirtualPhone.creationdeskApp = new CreationdeskApp(sub, storage)) : new CreationdeskApp(sub, storage);
        /* [R30 · 第 22 组] 三面内容台走代理 shell。 */
        if (!this._worldpulseApp) this._worldpulseApp = hasVp ? (window.VirtualPhone.worldpulseApp = new WorldpulseApp(sub, storage)) : new WorldpulseApp(sub, storage);
        if (!this._doujinApp) this._doujinApp = hasVp ? (window.VirtualPhone.doujinApp = new DoujinApp(sub, storage)) : new DoujinApp(sub, storage);
        if (!this._pvdeskApp) this._pvdeskApp = hasVp ? (window.VirtualPhone.pvdeskApp = new PvdeskApp(sub, storage)) : new PvdeskApp(sub, storage);
        return {
            xhs: this._xhsApp, bilibili: this._bilibiliApp, pixiv: this._pixivApp, lofter: this._lofterApp,
            tieba: this._tiebaApp, taobao: this._taobaoApp, social: this._socialApp, socialguard: this._socialguardApp,
            weibotext: this._weibotextApp, bilifmt: this._bilifmtApp, creationdesk: this._creationdeskApp,
            worldpulse: this._worldpulseApp, doujin: this._doujinApp, pvdesk: this._pvdeskApp
        };
    }

    /* 宿主页签壳：九档页签条 + 页签体，全部画在 weibo-home 这一个图层里。
     *   ★ 写之前清掉 data-raw-html：weibo-view 的 setContent 用它对账，不清的话「切回微博」
     *   时会以为内容没变而不重绘（用户会停在别档的页签体上）。 */
    _renderHostShell(tab) {
        const shell = this.phoneShell;
        const container = (shell && typeof shell.layerHost === 'function')
            ? shell.layerHost('weibo-home')
            : (shell ? shell.screen : null);
        if (!container) return;
        try { container.removeAttribute('data-raw-html'); } catch (_e) { /* 无 DOM 时忽略 */ }
        container.innerHTML = '<div class="weibo-hub" style="display:flex;flex-direction:column;height:100%;min-height:0;">'
            + hostTabBarHtml(WEIBO_HOST_TABS, tab, { maxCols: 4 })
            + '<div class="weibo-hub-body" data-host-body="' + tab + '" style="flex:1 1 auto;min-height:0;overflow:auto;"></div>'
            + '</div>';
        bindHostTabBar(container, (id) => { this.setTab(id); this.render(); });
        const body = container.querySelector('.weibo-hub-body');
        if (!body) return;
        /* 被并的子 App 各有各的字色倾向（B站/贴吧/桃宝/老福特/Pixiv 深底，小红书/朋友圈浅底）：
         *   页签体按真源 appSurfaceColor 铺底，不让浅字压在宿主的浅底上。 */
        try { body.style.background = appSurfaceColor(tab); } catch (_e) { /* 无颜色表时保持宿主底 */ }
        const subs = this._ensureSubApps();
        const sub = subs[tab];
        if (!sub) { this._renderWeiboHome(); return; }
        /* 被并的 App 不再走 index.js 的 phone:openApp 通路 ⇒ v3 皮肤与 v4 样式表没人投，这里补投。 */
        ensureMergedAppAssets(tab);
        /* [R30 · 第 18 组] 挂载现场指到本档常驻子容器。 */
        this._proxyTarget = hostSubBodies(this, body, tab);
        try { sub.render(); } catch (_e) { body.textContent = '页签加载失败：' + tab; }
    }

    /* 微博首页（第一档）用 setContent 整层换 innerHTML，会把页签条冲掉 —— 每次首页重绘后
     *   由 weibo-view 的 renderHome 调这里，把页签条重新贴到 .weibo-app 顶部。 */
    _mountHostBar() {
        if (typeof document === 'undefined') return;
        const layer = document.querySelector('.phone-view-current');
        const appEl = layer && layer.querySelector ? layer.querySelector('.weibo-app') : null;
        if (!appEl) return;
        layer.querySelectorAll('.weibo-host-tabbar').forEach((n) => n.remove());
        const bar = document.createElement('div');
        bar.className = 'weibo-host-tabbar';
        bar.innerHTML = hostTabBarHtml(WEIBO_HOST_TABS, this._hostTab || 'weibo', { maxCols: 4 });
        appEl.prepend(bar);
        bindHostTabBar(bar, (id) => { this.setTab(id); this.render(); });
    }

    /* 样式就绪只用来「知道什么时候补一次渲染」，不用来决定要不要渲染。
     *   幂等：_cssHookBound 保证一生只挂一次监听，避免重复 addEventListener 累积。 */
    _hookCssReady(cssLink) {
        if (this._cssHookBound) return;
        this._cssHookBound = true;
        const markReady = (reRender) => {
            if (cssLink.dataset.rpCssReady === '1') return;
            cssLink.dataset.rpCssReady = '1';
            if (!reRender) return;
            try { this.weiboView.render(); } catch (_e) { /* 补渲染失败不掩盖首发渲染 */ }
        };
        cssLink.addEventListener('load', () => markReady(true), { once: true });
        /* error 也标 ready：否则样式永久加载失败时，每次 render 都会重新进这条分支，
         *   等于把「样式挂了」放大成「页面反复重建」。 */
        cssLink.addEventListener('error', () => markReady(false), { once: true });
        /* 缓存命中 / 监听挂晚了：load 不会再触发。resource timing 里 responseEnd>0 就是
         *   「这次请求确实下载完了」的证据，且跨源也能看到（不像 link.sheet）。 */
        try {
            const href = cssLink.href;
            const alreadyLoaded = href && performance.getEntriesByName(href).some((e) => e.responseEnd > 0);
            if (alreadyLoaded) markReady(true);
        } catch (_e) { /* performance 不可用时退回等 load */ }
    }

    handleExternalRecommendUpdate() {
        this.weiboView?.markExternalRecommendUpdated?.();
    }

    // ========================================
    // ↩️ 滑动返回处理
    // ========================================

    returnToWechatFromCard() {
        const source = this.weiboView.entrySource || {};
        const targetChatId = source.chatId || null;
        const targetChatName = source.chatName || '';

        // 清理微博详情状态，避免后续残留
        this.weiboView.entrySource = null;
        this.weiboView.currentPostId = null;
        this.weiboView.currentPostMode = null;
        this.weiboView.currentHotSearchTitle = null;
        this.weiboView.currentView = 'home';

        const getWechatCandidates = () => {
            const list = [
                window.currentWechatApp,
                window.ggp_currentWechatApp,
                window.VirtualPhone?.wechatApp
            ].filter(Boolean);
            return [...new Set(list)];
        };

        const restoreWechat = () => {
            const candidates = getWechatCandidates();
            if (candidates.length === 0) return false;

            for (const wechatApp of candidates) {
                const wechatData = wechatApp?.wechatData;
                if (!wechatData) continue;

                let targetChat = null;

                if (targetChatId && typeof wechatData.getChat === 'function') {
                    targetChat = wechatData.getChat(targetChatId);
                }

                if (!targetChat && targetChatName) {
                    const chats = typeof wechatData.getChatList === 'function' ? (wechatData.getChatList() || []) : [];
                    targetChat = chats.find(c => c && c.name === targetChatName) || null;
                }

                window.currentWechatApp = wechatApp;
                window.ggp_currentWechatApp = wechatApp;
                if (window.VirtualPhone) {
                    window.VirtualPhone.wechatApp = wechatApp;
                }

                if (targetChat) {
                    wechatApp.currentView = 'chats';
                    wechatApp.currentChat = targetChat;
                    wechatApp.render?.();
                    return true;
                }
            }
            return false;
        };

        // 优先复用现有实例，不存在时再全局打开微信
        if (restoreWechat()) return;

        window.dispatchEvent(new CustomEvent('phone:openApp', { detail: { appId: 'wechat' } }));
        // [v2.28.0] 有界轮询（最多 40 次 × 80ms）入实例域：两个出口都走 cancelByTag，
        //   旧写法两条 clearInterval 分支各写一次；且 App 被销毁时也会随域一并回收。
        let attempts = 0;
        this._rt.cancelByTag('weibo:open-wechat');
        this._rt.addInterval(() => {
            attempts++;
            if (restoreWechat() || attempts >= 40) {
                this._rt.cancelByTag('weibo:open-wechat');
            }
        }, 80, 'weibo:open-wechat');
    }

    handleSwipeBack() {
        // 检查微博APP是否可见
        const currentView = document.querySelector('.phone-view-current');
        if (!currentView?.querySelector('.weibo-app')) return;

        // 防抖 400ms
        const now = Date.now();
        if (now - this._lastSwipeTime < 400) return;
        this._lastSwipeTime = now;

        this.weiboView.isBackNav = true;

        // 根据当前视图决定返回行为
        switch (this.weiboView.currentView) {
            case 'postDetail':
                this.weiboView.returnFromPostDetail?.(this.weiboView.currentPostMode);
                break;

            case 'hotSearchDetail':
                this.weiboView.currentView = 'home';
                this.weiboView.currentHotSearchTitle = null;
                this.weiboView.render();
                break;

            case 'settings':
                this.weiboView.currentView = 'home';
                this.weiboView.render();
                break;

            case 'hotSearchSettings':
                if (this.weiboView.currentHotSearchTitle) {
                    this.weiboView.currentView = 'hotSearchDetail';
                } else {
                    this.weiboView.currentView = 'home';
                }
                this.weiboView.render();
                break;

            case 'home':
            default:
                /* [R30 · 合并第 3 组] 停在别的页签上右滑返回：先回宿主首页（微博），不直接回桌面。 */
                if (this._hostTab && this._hostTab !== 'weibo') {
                    this.setTab('weibo');
                    this.render();
                    break;
                }
                if (this.weiboView.entrySource?.appId === 'wechat') {
                    this.returnToWechatFromCard();
                    break;
                }
                // 在首页，返回手机主屏幕
                window.dispatchEvent(new CustomEvent('phone:goHome'));
                break;
        }

        // 防止幽灵点击
        const phoneScreen = document.querySelector('.phone-screen');
        if (phoneScreen) {
            phoneScreen.style.pointerEvents = 'none';
            setTimeout(() => {
                phoneScreen.style.pointerEvents = '';
            }, 400);
        }
    }

    // ========================================
    // 🔄 缓存管理
    // ========================================

    clearCache() {
        this.weiboData.clearCache();
        this.weiboView.currentView = 'home';
        this.weiboView.currentTab = 'hotSearch';
        this.weiboView.currentHotSearchTitle = null;
        /* [R30 · 合并第 3 组] 换会话回到宿主首页（微博）档，与「视图态回到 home」同一语义。 */
        this._hostTab = 'weibo';
    }

    // ========================================
    // 🗑️ 销毁
    // ========================================

    destroy() {
        window.removeEventListener('phone:swipeBack', this._swipeHandler);
        // [v2.29.0] 域随 App 销毁一并注销。旧写法只解了 swipeHandler，域内登记的
        //   open-wechat 有界轮询与域本身都要靠宿主侧手写 disposeChildRuntimes，
        //   而手工清单漏一个就漏一个（sudoku/worldpulse 就是零出口的实例）。
        this._rt.cancelByTag('weibo:open-wechat');
        this._rt.dispose();
    }
}
