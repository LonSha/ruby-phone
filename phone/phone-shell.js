/* ========================================================
 *  RubyPhone — SillyTavern 虚拟智能手机 UI
 *  作者 (Author): LonSha
 *
 * 本仓为独立实现（Zero-Database Architecture），不含任何第三方未授权代码。
 * 对外显示名统一为 RubyPhone。
 *
 * 版权 (c) 2026 LonSha。采 MIT 许可。
 * ======================================================== */
// 手机外壳
import { PHONE_CONFIG } from '../config/apps.js';
import { DynamicIsland } from './dynamic-island.js';
import { syncIslandActivities } from './island-activity-bridge.js';   // [P3-5] 岛三型真源同步   // [v4.218.0] 灵动岛渲染层（此前只有数据类，零渲染）
import { LockScreen } from './lock-screen.js';
import { ImeDraftGuardian } from './ime-draft-guardian.js';
import { AmbientCallSimulator } from './ambient-call-simulator.js';
import { VirtualListScroller } from './virtual-scroller.js';
import { ThemePackEngine } from './theme-pack-engine.js';
import { DigitalRelicsVault } from './digital-relics-vault.js';
import { ManagedRuntime, childRuntime } from '../config/runtime-lifecycle.js';   // [v2.26.0/v2.31.0] 运行时资源登记与统一回收
import { PHONE_EVENTS } from '../config/phone-events.js';          // [v2.26.0] 事件名单一真源
/* [v4.99.6 · R11-X8] 设备读数面（电量 / 信号）：
 *   两个域此前在壳里各有自己的假值（85% 与恒定 Wi-Fi 图标），读数与中枢内核无关。
 *   本版把显示层改成只认「注入的读数面」（index.js 装配时注入），壳自己不做业务判断；
 *   三态（ok / missing / threw）的判定由 config/device-face-bridge.js 单一实现，
 *   壳只负责把结论画出来 —— 免得壳里再长出一份口径。 */
import { batteryFaceOf, signalFaceOf, seedFromHost } from '../config/device-face-bridge.js';
// [v2.99.0] 返回键守卫：缝合自上游「瑟瑟小手机 V1.059」的 __ubBackGuard。
//   本仓此前全库零 popstate —— 物理返回键与浏览器返回完全不响应；
//   [P3-11] 右滑手势（SWIPE_BACK）与返回键现在共用同一套语义：都先问
//   config/back-semantics.js 的 decideBack（closer → view → app），见 _dispatchSwipeBackWithFallback 头注。
import { installBackGuard, registerBackCloser, closerCount, closeTopmost } from '../config/back-guard.js';
/* [P3-11] 返回语义的唯一决策器：手势与返回键都先问它（closer → view → app）。 */
import { decideBack } from '../config/back-semantics.js';
/* [v4.87.0] App 表面色（深/浅两档的唯一真源）。
 *   为什么要它：真机实测「约会大作战」整页透出桌面壁纸与状态栏 —— 图层建的时候是
 *   `background: transparent`，而该 App 的 CSS 从未声明根容器背景（只有 padding），
 *   且它的字色是**浅色**（标题色是 #f0f0f0 一类的浅灰）。
 *   所以修法不能一律补白：浅底 + 浅字 = 字直接消失（比透底更糟）。
 *   深/浅两档按各 App 的实际字色统计得出，表与判据同在 config/app-surfaces.js。 */
import { appSurface, appSurfaceColor, normalizeSurfaceAppId } from '../config/app-surfaces.js';
/* [R25-X4] 时间格式单一真源（12/24 小时制 · 日期顺序 · 时区）。
 *   在此之前本文件的 getCurrentTime() 自己 `String(h).padStart(2,'0')` ——
 *   于是「用户设了 12 小时制」对状态栏完全无效。 */
import { formatClockText, readFormatSettings } from '../config/time-format.js';
/* [R25-X5] 多设备布局的断点单一真源（三档 + 朝向 + 读回对拍）。
 *   修前：`phone.css` 里阈值各写各的（310/359/360/420/500/501/520/600/768/900），
 *   且脚本面**零** resize / orientationchange 处理 ⇒ 横竖切换只能靠媒体查询自己重排，
 *   「现在是哪一档」在 JS 面根本不存在，也就谈不上「切换不丢状态」。
 *   现在壳只做一件事：量窗口 → 往根节点写 `data-layout` / `data-orientation`，
 *   **只写属性、不重建 DOM**（重建才是丢状态的根源）。 */
import { layoutFace, judgeLayoutApplied, FACE_STATES as LAYOUT_STATES } from '../config/layout-breaks.js';

export class PhoneShell {
    constructor() {
        this.container = null;
        this.screen = null;
        this.isVisible = false;
        this.currentApp = null;
        // 🎨 左滑关闭手势相关
        this.touchStartX = 0;
        this.touchStartY = 0;
        this.touchCurrentX = 0;
        this.isSwiping = false;
        this.swipeThreshold = 80; // 滑动触发阈值
        /* [v4.99.6 · R11-X8] 电量初值**不再凭空写 85**。
         *   修前状态栏读 `navigator.getBattery()`（宿主真机的电池），
         *   与虚拟手机自己 tick 出来的电量是两个真源：剧情里手机放电到 5%，
         *   状态栏仍显示宿主那格 100%。现在宿主那格只当**一次性种子**，
         *   此后一律读中枢的 BatteryThermodynamics；读数没接上时显示「--」，
         *   绝不拿上一次的值冒充当前读数。
         *   故此处初值是 null（未知），不是 85（假装知道）。 */
        this.batteryLevel = null;
        this.isCharging = false;
        /* [v4.99.6 · R11-X8] 设备读数面注入点（index.js 装配）：返回
         *   { battery:{ok,why,battery}, signal:{ok,why,signal} } 一类的读数元信息。
         *   由壳自己画到状态栏，壳**主动去读读数的对象**（不反查中枢，避免壳变成第二个真源）。 */
        this.readDeviceFace = null;
        this._lastDeviceFace = null;
        this._seedBatteryRequested = false;
        this.lockScreen = null;
        this.imeGuardian = new ImeDraftGuardian(); // [v4.130.0 · R15-O4] 输入法草稿中枢真实挂载
        this.ambientCallSimulator = AmbientCallSimulator; // [v4.130.0 · R15-X3/X4] 通话环境音模拟器真实挂载
        this.virtualScroller = new VirtualListScroller(); // [v4.132.0 · R15-O7] 虚拟切片渲染器
        this.themeEngine = new ThemePackEngine(); // [v4.132.0 · R15-X7] 角色专属主题引擎
        this.relicsVault = new DigitalRelicsVault(); // [v4.132.0 · R15-X8] 数字遗物档案柜
        // 🔥 视觉历史栈（滑动返回用）
        this.viewHistory = [];
        /* [v4.87.0] 视图状态版本号：**唯一**用于「App 到底接没接住这次返回」的判据。
         *   为什么要这个数：修前返回键的判据是「550ms 后图层还偏着没偏」——
         *   而滑动残留的 transform 与「App 有没有换页」是两件事，于是把
         *   「已换页但仍带 transform」误判成「没退」，反过来把弹出的历史栈又压回去
         *   （真机实测：返回键点了原地不动，下一次点击被判定在桌面而静默拒绝）。
         *   现在改成：派发 `phone:swipeBack` 前后对比本计数器 —— 只要 App 中途走过
         *   `_applyViewLayerState`（setContent / layerHost 任一），就是真接住了。 */
        this._viewStateVersion = 0;
        // [v2.17.0] 横幅交互回调（由 index.js 注入）：
        //   onBannerAction(appId, notif)  点击横幅 → 跳转目标 App；未注入则点击仅收起横幅。
        //   onBannerDismiss(notif)        点击收起时通知宿主（用于把该条落账标记已读）。
        this.onBannerAction = null;
        this.onBannerDismiss = null;
        // 🔔 通知队列管理
        this.notificationQueue = [];
        this.isShowingNotification = false;
        this.currentNotificationData = null;
        this._lastStatusBarStoryTime = null;
    }

    createInPanel(panelContainer) {
        if (!panelContainer) {
            console.error('❌ 面板容器不存在');
            return;
        }

        this.container = document.createElement('div');
        this.container.className = 'phone-in-panel';
        // [v2.99.0] 外壳建起即接管返回键：压一层哨兵，于是「有浮层时按返回」
        //   会先被手机接住、逐层关闭，而不是直接退出宿主页面。
        //   幂等；无 history（沙箱）时内部静默降级，不影响外壳创建。
        try { installBackGuard(); } catch (_e) { /* 降级：返回键不接管，外壳照常 */ }

        this.container.innerHTML = `
    <div class="phone-body-panel">
        <!-- 🔥 灵动岛（v5）：真状态机（idle / activity），不再是「左上角一块黑胶布」 -->
        <div class="phone-punch-hole rp-island" data-state="idle" role="img" aria-label="灵动岛：待机">
            <span class="rp-island-icon" hidden aria-hidden="true"></span>
            <span class="rp-island-text" aria-hidden="true">
                <span class="rp-island-title"></span>
                <span class="rp-island-sub"></span>
            </span>
        </div>

        <!-- 🔥 新状态栏：时间在左，信号电量在右 -->
        <div class="phone-statusbar">
            <div class="statusbar-left">
                <span class="time">${this.getCurrentTime()}</span>
                <!-- [v4.99.4 · R11-X3] 生活流时钟的**前台可见指示**：旧行为是「推进了也无人知道」。
                     ★ 内容由 index.js 的 refreshLifeClockFace() 回填；此处只画一个空壳，
                       不在模板里提前写一个假的读数（否则会出现「显示 0 步」的谎报）。 -->
                <span class="life-clock-chip" data-status="unmounted" title="生活流时钟：待启动"></span>
            </div>
            <div class="statusbar-right">
                <!-- [v4.99.6 · R11-X8] 蜂窝信号格：修前这里是一个**恒定**的 Wi-Fi 图标，
                     电梯/地下密室把信号打到 0 也看不出任何变化。现在画成真格子，
                     内容由 refreshDeviceFace() 回填；此处只画空壳，不预写一个假读数。 -->
                <div class="phone-cell-signal" role="img" aria-label="蜂窝信号：读数待接" data-status="missing">
                    <i class="cell-bar" data-bar="1"></i><i class="cell-bar" data-bar="2"></i><i class="cell-bar" data-bar="3"></i><i class="cell-bar" data-bar="4"></i><i class="cell-bar" data-bar="5"></i>
                </div>
                <!-- Wi-Fi 信号（保留：系统控制中心仍用它表示 Wi-Fi 开关） -->
                <div class="phone-wifi-signal" role="img" aria-label="Wi-Fi 已连接">
                    <i class="fa-solid fa-wifi" aria-hidden="true"></i>
                </div>
                <!-- 🔋 横向电池：百分比显示在电池槽内 -->
                <!-- [v4.99.6 · R11-X8] 修前这里直接渲染 this.batteryLevel（构造期写的假值 85）。
                     现在只画空壳（--），由 refreshDeviceFace() 按**中枢读数**回填；
                     读数没接上就停在 -- 并标 data-status=missing，不显示一个假数字。 -->
                <div class="battery-icon" id="battery-icon" data-status="missing" aria-label="电量：读数待接">
                    <div class="battery-body">
                        <div class="battery-level" id="battery-level" style="width: 0%"></div>
                        <span class="battery-text" id="battery-text">--</span>
                    </div>
                    <div class="battery-head"></div>
                </div>
            </div>
        </div>

        <div class="phone-screen" id="phone-screen">
            <!-- [v3.56.0] App 内返回键：此前**从未渲染过**任何返回按钮（全库零 back-btn），
                 唯一返回路径是「左边缘 1/2 区域右滑」—— 对用户不可见、不可发现。
                 故用户报障「进入应用后左上角没有返回按钮」。
                 它由 .phone-screen 直系持有（不在 view-stack 内），因此切视图不会重建它；
                 常驻但按 isAtHomeScreen() 切换可见性，主屏幕时隐藏。
                 触发链路与右滑返回同一条：goHome() → PHONE_EVENTS.GO_HOME。 -->
            <button type="button" class="phone-back-button" id="phone-back-button"
                    aria-label="返回上一页" title="返回">
                <svg aria-hidden="true" focusable="false" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round"><path d="m15 18-6-6 6-6"/></svg>
                <span class="phone-back-button-text">返回</span>
            </button>
        </div>
    </div>
`;

        panelContainer.appendChild(this.container);
        this.screen = this.container.querySelector('.phone-screen');
        this.syncHomeLayoutChromeClass();
        this.bindBackButton();
        this.syncBackButtonVisibility();

        this.bindPanelEvents();
        this.bindSwipeGesture();
        this.bindTimeUpdateEvent();
        this.bindLayoutFace();   // [R25-X5] 三档断点：量窗口 → 写属性（不重建 DOM）
        this.startClock();
        this.initBattery();  // 🔋 初始化电池
        this.lockScreen = new LockScreen(this);
        this._bindLockGesture();
        /* [v4.218.0] 灵动岛挂载：把「岛上显示什么」交给真状态机（phone/dynamic-island.js）。
         *   旧状：`.phone-punch-hole` 只是 CSS 画的黑药丸，没有任何渲染层消费它 ——
         *   于是「灵动岛」永远是静止的，用户看到的只是一块压在状态栏上的黑胶布。 */
        try {
            this.island = new DynamicIsland(this.container.querySelector('.phone-punch-hole'));
            this.island.mount();
        } catch (_e) { this.island = null; /* 岛挂不上不影响手机其余部分 */ }

        return this.container;
    }

    /** [v2.31.0] 惰性取得本实例的运行时登记层（升级为**可诊断的实例域**）。
     *  v2.26 建的是裸 ManagedRuntime：资源确实被回收了，但这个域不在全局域表里 ——
     *  runtimeStats() 看不见它、childRuntimeStats('phone-shell') 也数不到它，
     *  于是「手机壳重建时旧壳的监听器与时钟收净了没有」既不可见、也无法被判据锁定。
     *  改用 childRuntime 后它与其它实例域同构：进域表、可计数、回收留痕。 */
    _rt() {
        if (!this._runtime) this._runtime = childRuntime('phone-shell');
        return this._runtime;
    }

    /**
     * [v2.26.0] 长期存活对象监听器的统一登记入口。
     * 与 addEventListener 同参（target/type/handler/opts），差别仅在于引用被登记层
     * 持有，于是 destroy() 能精确解绑 —— 内联匿名 handler 同样能被持有，因为登记
     * 发生在调用侧而非 handler 侧，无需重构回调本体。
     * 元素自身（如 phoneBody，随 container.innerHTML='' 一起消失）不在此列：
     * 其监听器随节点摘除自然回收，登记反而会让 destroy 去解绑已无用的监听。
     */
    bindGlobal(target, type, handler, opts = false) {
        const short = String(type).split(':').pop();
        this._rt().addListener(target, type, handler, opts, `shell:${short}`);
    }

    /**
     * [v2.26.0] 实例销毁：回收本壳登记的全部全局监听器与定时器。
     * 由 index.js createPhoneInPanel() 在重建前调用（幂等，可重复调用）。
     * @returns {number} 实际回收项数
     */
    destroy() {
        let n = 0;
        // [v2.31.0] 级联：锁屏实例随旧壳被**整体丢弃**（lockScreen 字段失去引用），
        //   而它的 10s 时钟定时器与两个 window 鼠标监听器并不在壳的登记表里。
        //   v2.26 只收了壳自己登记的资源，锁屏那一份没人收 —— 若重建瞬间正处
        //   锁屏态，旧锁屏的定时器会永久累积，且其闭包钉住已废弃的 root 节点。
        try { this.lockScreen?.dispose?.(); } catch (_e) { /* 忽略 */ }
        this.lockScreen = null;
        try { this.island?.dispose?.(); } catch (_e) { /* 忽略 */ }   // [v4.218.0] 灵动岛的自动收起定时器随壳回收
        this.island = null;
        try { n = this._runtime ? this._runtime.dispose() : 0; } catch (_) { /* 回收失败不阻断重建 */ }
        this._timeUpdateEventBound = false;
        /* [R25-X5] 与上一行同理：登记层回收后监听器已经没了，guard 必须一起复位，
         *   否则「destroy 后重建」的壳会跳过 bindLayoutFace —— 监听不再登记、
         *   链首那个属性也不再写，界面就停在上一次的档位上而无人知晓。 */
        this._layoutFaceBound = false;
        this._lastLayoutFace = null;
        return n;
    }

    /* ============ [R25-X5] 三档断点：量窗口 → 写属性（不重建 DOM） ============
     * 为什么长在壳上：属性要写在**手机根节点**（#phone-panel）上，而这一点只有壳知道；
     *   三档语义与阈值在 config/layout-breaks.js（单一真源），壳不记数字。
     * 为什么只写属性：横竖切换时任何 `innerHTML=` / 重建都会丢草稿与滚动位 ——
     *   「切换不丢状态」的兑现方式就是**不动子树**，只换两个属性让 CSS 重排。
     */
    bindLayoutFace() {
        if (this._layoutFaceBound) return;   // 幂等：重复 createInPanel 不叠加监听
        this._layoutFaceBound = true;
        const onResize = () => {
            try { this.applyLayoutFace('resize'); }
            catch (_e) { /* 量不到就停在上一次档位，**不清空**已有属性（清空=界面变无档） */ }
        };
        this.bindGlobal(window, 'resize', onResize);
        this.bindGlobal(window, 'orientationchange', onResize);
        this.applyLayoutFace('mount');
    }

    /**
     * 量一次窗口，把档位写到手机根节点，并做读回对拍。
     * @param {'mount'|'resize'|string} reason
     * @returns {object} 量测面（诊断/判据读这个）
     */
    applyLayoutFace(reason) {
        const w = (typeof window !== 'undefined') ? window.innerWidth : undefined;
        const h = (typeof window !== 'undefined') ? window.innerHeight : undefined;
        const face = layoutFace({ width: w, height: h });
        /* 宿主可能只有半个 document（测试/嵌入宿主常见：有 createElement 没有 getElementById）。
         * 修前这里直接调 document.getElementById(...)，在这种宿主上会抛 —— 而它挂在
         * createInPanel 的链首，一抛就把整个壳的创建打断（量布局失败不该有这种权限）。 */
        const doc = (typeof document !== 'undefined') ? document : null;
        const panelOf = (doc && typeof doc.getElementById === 'function')
            ? doc.getElementById('phone-panel') : null;
        const root = panelOf || this.container || null;
        /* 量到了才写：量不到时写一个 standard 会让界面「看起来正常」，从此没人再发现量测坏了。 */
        if (face.state === LAYOUT_STATES.measured && root && typeof root.setAttribute === 'function') {
            const attrs = face.attributes;
            for (const k in attrs) {
                if (Object.prototype.hasOwnProperty.call(attrs, k)) root.setAttribute(k, attrs[k]);
            }
        }
        const observed = (root && typeof root.getAttribute === 'function')
            ? { layout: root.getAttribute('data-layout'), orientation: root.getAttribute('data-orientation') }
            : null;
        const applied = judgeLayoutApplied(face, observed);
        /* 回执挂宿主面：写属性失败/根节点没建好时，「写了」与「没生效」在外部完全同形，
         * 所以把 observed 与 applied 一起挂出去。**不写墙钟时间戳**（壳层不在裸 Date.now 白名单）。 */
        try {
            if (typeof window !== 'undefined' && window.VirtualPhone) {
                window.VirtualPhone._layoutFace = { face: face, applied: applied, reason: reason, observed: observed };
            }
        } catch (_e) { /* 挂不上不影响布局 */ }
        this._lastLayoutFace = face;
        return face;
    }

    bindTimeUpdateEvent() {
        if (this._timeUpdateEventBound) return;
        this._timeUpdateEventBound = true;
        this.bindGlobal(window, PHONE_EVENTS.TIME_UPDATED, () => {
            this.updateStatusBarTime();
            /* [v4.99.6 · R11-X8] 时间一推进，设备读数跟着重画：
             *   电量是 tick 出来的、信号是场景打档打出来的，而「时间推进」正是这两件事
             *   发生的时刻 —— 不在这里重画，状态栏就会一直停在上一拍的读数上（显示旧值）。 */
            try { this.refreshDeviceFace(); } catch (_e) { /* 读数面挂了不影响时钟 */ }
        });
    }

    /* [v4.99.6 · R11-X8] 宿主真机电量 → **一次性种子**。
     *   修前：`navigator.getBattery()` 的每一次 levelchange 都直接改状态栏 —— 于是宿主
     *   笔记本的电池成了手机电量的真源；虚拟手机自己 tick 到 5%，状态栏还是 100%。
     *   现在：宿主那格只允许进一次（由中枢的 BatteryThermodynamics.seedOnce 决定收不收），
     *   此后显示一律由 refreshDeviceFace() 从中枢读数回填 —— 一个真源。
     *   ★ 拿不到宿主读数时**什么都不做**（不回落 78% 那种编出来的值）。 */
    async initBattery() {
        /* [v4.99.6 · R11-X8] 幂等门：播种**一个壳实例只请求一次**。
         *   为什么要这个读数：`createInPanel` 在宿主里可重入（本仓有 4 条重入路径），
         *   同一实例重复走这条链路时，宿主那格会被反复当「初值」递进去 ——
         *   真正拦住的仍是中枢的 seedOnce（盘上已有状态就不收），但壳这一侧
         *   不该重复发请求（发了也白发，且日志会骗人）。
         *   ★ 拦的只是**播种**：末尾那次 refreshDeviceFace() 每次都照走
         *     （重入时状态栏本就该重画一遍，提前 return 会让它停在旧读数上）。 */
        if (!this._seedBatteryRequested) {
            this._seedBatteryRequested = true;
            try {
                if ('getBattery' in navigator) {
                    const battery = await navigator.getBattery();
                    const seed = seedFromHost({ ok: true, level: battery.level * 100, charging: battery.charging });
                    if (seed.ok && typeof this.seedDeviceBattery === 'function') {
                        const res = this.seedDeviceBattery(seed);
                        console.log('[DeviceFace] 宿主电量作为一次性初值：' + (res && res.seeded ? ('已采纳 ' + res.level + '%') : ('未采纳（' + ((res && res.why) || 'no_hub') + '）')));
                    }
                } else {
                    console.log('[DeviceFace] 宿主无电池 API：不编造初值，等中枢读数');
                }
            } catch (e) {
                console.warn('[DeviceFace] 宿主电池读数失败（不编造初值）:', e);
            }
        }
        this.refreshDeviceFace();
    }

    /* [v4.99.6 · R11-X8] 状态栏设备读数刷新：电量与信号**都只读中枢**。
     *   两个真源合并成一个之后，「显示旧值」这条谎报路径也就一并被堵住：
     *   读数不是 ok 时一律画 -- / 灰格，并标 data-status（missing / threw），
     *   **绝不沿用 this.batteryLevel 的上一次值**。 */
    refreshDeviceFace() {
        const host = this.container;
        if (!host || typeof host.querySelector !== 'function') return false;
        let raw = null;
        try {
            raw = (typeof this.readDeviceFace === 'function') ? this.readDeviceFace() : null;
        } catch (e) {
            raw = { battery: { ok: false, why: 'read_threw' }, signal: { ok: false, why: 'read_threw' } };
        }
        const bFace = batteryFaceOf(raw && raw.battery);
        const sFace = signalFaceOf(raw && raw.signal);
        this._lastDeviceFace = { battery: bFace, signal: sFace };
        this.batteryLevel = (bFace.state === 'ok') ? bFace.level : null;
        this.isCharging = bFace.charging === true;

        const levelEl = host.querySelector('.battery-level');
        const textEl = host.querySelector('.battery-text');
        const iconEl = host.querySelector('.battery-icon');
        const ok = bFace.state === 'ok';
        if (levelEl) levelEl.style.width = ok ? (bFace.level + '%') : '0%';
        if (textEl) textEl.textContent = ok ? String(bFace.level) : '--';
        if (iconEl) {
            iconEl.classList.toggle('charging', this.isCharging);
            iconEl.classList.toggle('battery-low', ok && bFace.level <= 20);
            iconEl.classList.toggle('battery-medium', ok && bFace.level > 20 && bFace.level <= 50);
            iconEl.classList.toggle('battery-unknown', !ok);
            iconEl.setAttribute('data-status', bFace.state);
            iconEl.setAttribute('aria-label', bFace.line);
            iconEl.setAttribute('title', bFace.line);
        }
        const sigEl = host.querySelector('.phone-cell-signal');
        if (sigEl) {
            const bars = (sFace.bars === null) ? 0 : sFace.bars;
            const bars_ = sigEl.querySelectorAll?.('.cell-bar') || [];
            for (const el of bars_) {
                const idx = Number(el.getAttribute('data-bar'));
                el.classList.toggle('on', Number.isFinite(idx) && idx <= bars);
            }
            sigEl.classList.toggle('cell-weak', sFace.state === 'weak');
            sigEl.classList.toggle('cell-unknown', sFace.state !== 'ok' && sFace.state !== 'weak');
            sigEl.setAttribute('data-status', sFace.state);
            /* [v4.99.6 · R11-X8] 点亮格数另记一份 `data-bars`：
             *   ① 无障碍：读屏念得出「几格」，不必去数五个 <i> 的 class；
             *   ② 可判性：格子是靠 `classList.toggle('on')` 点亮的，而那种「画出来才看得见」
             *      的效果在无头夹具里没有样式可依 —— 把格数做成一个属性，判据才有落脚处
             *      （读数面这条链上的判据一律只读属性与文案，不依赖排版）。 */
            sigEl.setAttribute('data-bars', String(bars));
            sigEl.setAttribute('aria-label', sFace.line);
            sigEl.setAttribute('title', sFace.line);
        }
        return true;
    }

    /* [v4.99.6 · R11-X8] 兼容口：外部（含旧测试夹具）仍可能直接推一个电量进来。
     *   本版起它**不再改真源**，只把值写进显示层 —— 真源在中枢实例里。
     *   之所以保留而不是删掉：仓外调用点无法穷举，删掉会让那些调用静默失效。 */
    updateBatteryDisplay(level, charging) {
        const parsedLevel = Number(level);
        if (!Number.isFinite(parsedLevel)) return;
        this.batteryLevel = Math.min(100, Math.max(0, Math.round(parsedLevel)));
        this.isCharging = Boolean(charging);
        const levelEl = this.container?.querySelector('.battery-level');
        const textEl = this.container?.querySelector('.battery-text');
        const iconEl = this.container?.querySelector('.battery-icon');
        if (levelEl) levelEl.style.width = `${this.batteryLevel}%`;
        if (textEl) textEl.textContent = String(this.batteryLevel);
        if (iconEl) {
            iconEl.classList.toggle('charging', this.isCharging);
            iconEl.classList.toggle('battery-low', this.batteryLevel <= 20);
            iconEl.classList.toggle('battery-medium', this.batteryLevel > 20 && this.batteryLevel <= 50);
            iconEl.setAttribute('aria-label', `电量 ${this.batteryLevel}%${this.isCharging ? '，充电中' : ''}`);
        }
    }

    // 🎨 绑定左滑关闭手势
    bindSwipeGesture() {
        const phoneBody = this.container.querySelector('.phone-body-panel');
        if (!phoneBody) return;

        // 🔥 滑动目标变量（根据场景动态切换）
        let slideTarget = null;
        const resolveEditableHost = (node) => {
            if (!node || typeof node.closest !== 'function') return null;
            return node.closest('textarea, input, [contenteditable], [contenteditable="plaintext-only"]');
        };
        const isTextEditableElement = (el) => {
            if (!el) return false;
            const tag = String(el.tagName || '').toUpperCase();
            if (tag === 'TEXTAREA') {
                return !el.disabled && !el.readOnly;
            }
            if (tag === 'INPUT') {
                const type = String(el.type || '').toLowerCase() || 'text';
                const textInputTypes = new Set(['text', 'search', 'password', 'email', 'number', 'url', 'tel']);
                return textInputTypes.has(type) && !el.disabled && !el.readOnly;
            }
            return !!el.isContentEditable;
        };
        const resolveGestureControlHost = (node) => {
            if (!node || typeof node.closest !== 'function') return null;
            return node.closest('input[type="range"], [role="slider"], .phone-gesture-control, .games-2048-board, .honey-live-visibility-modal, .mofo-app, #wechat-werewolf-preview-modal');
        };
        const resolveInteractiveHost = (node) => {
            if (!node || typeof node.closest !== 'function') return null;
            return node.closest('button, a, select, option, label, [role="button"], [role="tab"], [data-no-swipe-back]');
        };
        const hasActiveSelection = () => {
            const selection = window.getSelection?.();
            return !!selection && !selection.isCollapsed && String(selection).length > 0;
        };

        // 🔥 核心修复 1：移除屏幕宽度限制，全面接管虚拟手机的触摸滑动！
        phoneBody.addEventListener('touchmove', (e) => {
            const target = e.target;
            const touchEditableHost = resolveEditableHost(target);
            const activeEditableHost = resolveEditableHost(document.activeElement);
            const hasFocusedTextInput = !!(activeEditableHost && isTextEditableElement(activeEditableHost) && phoneBody.contains(activeEditableHost));
            if (isTextEditableElement(touchEditableHost) || hasFocusedTextInput) return;
            if (resolveGestureControlHost(target) || resolveInteractiveHost(target)) return;

            // 动态判断当前手势是否是明显的水平滑动
            let isHorizontalSwipe = false;
            if (e.touches && e.touches.length > 0 && this.touchStartX !== undefined) {
                const deltaX = Math.abs(e.touches[0].clientX - this.touchStartX);
                const deltaY = Math.abs(e.touches[0].clientY - this.touchStartY);
                if (deltaX > deltaY && deltaX > 5) {
                    isHorizontalSwipe = true;
                }
            }

            // 🔥 绝杀：如果是水平右滑，立刻阻止浏览器原生行为，彻底修复平板端返回崩溃问题！
            if (isHorizontalSwipe) {
                if (e.cancelable) e.preventDefault();
                return;
            }

            // 垂直滑动时的可滚动区域白名单
            const scrollableAreas =[
                '.home-dashboard', '.home-app-cluster-scroll',
                '.chat-messages', '#voice-chat-messages', '#video-chat-messages',
                '.quick-reply-panel', '.quick-time-column', '.emoji-panel', '.emoji-scroll',
                '.wechat-content', '.wechat-profile-edit-content', '.wechat-wallet-ledger-scroll', '.app-body', '.settings-app', '.app-name-custom-list', '.moments-list',
                '.yzp-frame-color-picker-overlay', '.yzp-frame-color-picker-dialog', '.yzp-frame-color-picker-body',
                '.wechat-moment-visibility-list',
                '#tab-memory', '.settings-app #tab-memory',
                '#tab-lobby', '.settings-app #tab-lobby', '.phone-lobby-groups-list', '.phone-lobby-characters-list',
                '.contact-list', '.chat-list', '.diary-toc-list', '.diary-page-body', '.diary-photo-back',
                '.wangxiang-progress-popup', '.wangxiang-info-dialog-body', '.wangxiang-form-dialog-body',
                '.diary-settings-body', '.diary-edit-body',
                '.music-settings-body',
                '.honey-gift-picker','.honey-live-gifts-list',
                '.honey-scene-desc', '#honey-ui-scene',
                '.honey-recommend-wrap', '.honey-content', '#honey-custom-video-list',
                '.honey-follow-video-modal-panel', '.honey-follow-video-modal-list',
                '.honey-recharge-modal', '.honey-recharge-panel','#honey-ui-scene-modal','.honey-scene-modal-card',
                '.honey-live-visibility-modal', '.honey-live-visibility-panel',
                '.honey-settings-content', '.honey-prompt-editor', '#honey-prompt-editor',
                '#wallet-eval-modal', '.wallet-eval-modal-panel', '.wallet-eval-modal-body', '.wallet-eval-reasoning',
                '.weibo-app', '.weibo-tab-content', '.weibo-detail-posts', '.weibo-settings-content', '.weibo-detail-page-body',
                '.weibo-profile-wrapper', '.weibo-recommend-container', '.weibo-pull-refresh-indicator',
                '.weibo-forward-overlay', '.weibo-forward-dialog', '.weibo-forward-dialog-compose', '.weibo-forward-list',
                '#wechat-weibo-preview-modal', '#wechat-weibo-preview-modal > div',
                '#wechat-poker-preview-modal', '#wechat-poker-preview-modal > div', '.wechat-poker-preview-body',
                '#wechat-wangxiang-task-modal', '#wechat-wangxiang-task-modal > div', '.wechat-wangxiang-task-modal-body',
                '#wechat-werewolf-preview-modal', '#wechat-werewolf-preview-modal > div', '.wechat-werewolf-preview-body',
                '#wechat-undercover-preview-modal', '#wechat-undercover-preview-modal > div', '.wechat-undercover-preview-body',
                '.wechat-call-transcript-overlay', '.wechat-call-transcript-panel', '.wechat-call-transcript-body',
                '.wechat-image-prompt-editor-overlay', '.wechat-image-prompt-editor-dialog', '.wechat-image-prompt-editor-body', '.wechat-image-prompt-editor-textarea',
                '.phone-image-viewer-overlay', '.phone-image-viewer-stage',
                '.phone-image-viewer-workflow-picker', '.phone-image-viewer-workflow-dialog', '.phone-image-viewer-workflow-list',
                '#st-phone-update-modal', '.st-phone-update-dialog', '.st-phone-update-content', '.st-phone-update-list',
                '#phone-image-preset-share-modal', '#phone-image-preset-share-modal > div', '#phone-image-preset-share-text',
                '#phone-image-preset-export-chooser', '.phone-image-preset-export-dialog', '.phone-image-preset-export-list',
                '#phone-image-comfyui-lora-modal', '.phone-image-comfyui-lora-dialog', '.phone-image-comfyui-lora-picker-list',
                '.phone-call-history-list', '.phone-call-main', '.phone-call-contacts', '.phone-call-contact-list',
                '.phone-sms-main', '.phone-sms-conversation-list', '.phone-sms-thread', '.phone-sms-thread-messages',
                '.phone-sms-new-overlay', '.phone-sms-new-sheet', '.phone-sms-new-message', '.phone-sms-new-recipient-options',
                '#phone-sms-popup-root', '.phone-sms-popup-dialog', '.phone-sms-popup-body',
                '.phone-call-transcript', '#phone-call-transcript-messages',
                '.phone-call-settings', '.phone-call-settings-body', '.phone-call-settings-section',
                '.phone-call-prompt-textarea', '#phone-call-call-prompt', '#phone-call-sms-prompt',
                '.phone-worldbook-entry-modal', '.phone-worldbook-entry-dialog', '.phone-worldbook-entry-list',
                '.weibo-clear-data-overlay', '.weibo-clear-data-dialog',
                '.phone-call-active', '.phone-call-messages', '#phone-call-messages', '.phone-call-bottom', '#phone-call-input',
                '.honey-live-gifts', '.honey-live-gifts-list', '.honey-live-bottom',
                '.mofo-app', '.mofo-list-col', '.mofo-detail-col',
                '.mofo-editor-overlay', '.mofo-editor-panel', '.mofo-editor-body',
                '.games-app', '.games-lobby-content', '.games-log', '.games-contact-list', '.games-settings-panel', '.games-worldbook-list', '.games-ai-error-message',
                '.games-werewolf-chat', '.games-werewolf-chat-scroll', '.games-werewolf-contact-list', '.games-werewolf-invite-panel',
                '.games-werewolf-settings-panel', '.games-werewolf-settings-textarea',
                '.games-werewolf-user-speech', '.games-werewolf-night-targets', '.games-werewolf-wolf-chat', '.games-werewolf-record-panel',
                '.games-werewolf-record-overlay', '.games-werewolf-record-list', '.games-werewolf-record-item',
                '.games-undercover-home', '.games-undercover-settings-overlay', '.games-undercover-settings-panel', '.games-undercover-settings-textarea',
                '.games-undercover-start-choice-overlay', '.games-undercover-start-choice-panel',
                '.games-undercover-error-overlay', '.games-undercover-error-dialog', '.games-undercover-error-message',
                '.games-undercover-game-stage', '.games-undercover-chat-panel', '.games-undercover-chat-scroll',
                '.games-undercover-invite-overlay', '.games-undercover-invite-panel', '.games-undercover-contact-list',
                '.games-undercover-share-overlay', '.games-undercover-share-dialog', '.games-undercover-share-list',
                '.games-catbox-inventory-overlay', '.games-catbox-inventory-panel', '.games-catbox-inventory-list',
                '.games-catbox-coadopt-overlay', '.games-catbox-coadopt-panel', '.games-catbox-coadopt-list',
                '.games-catbox-letters-overlay', '.games-catbox-letter-paper', '.games-catbox-letter-list',
                '.album-body', '.album-grid', '.album-source-menu', '.album-preview-panel',
                '.album-image-picker-content', '.album-image-picker-grid', '.album-image-picker-menu',
                '.wangxiang-content-scroll',
                '.yzp-calendar-main', '.yzp-calendar-settings-body', '.yzp-calendar-prompt-editor',
                '.yzp-calendar-memo-list', '.yzp-calendar-add-sheet', '.yzp-calendar-month-sheet', '.yzp-calendar-detail-sheet', '.yzp-calendar-detail-body', '.yzp-calendar-memo-input', '.yzp-calendar-type-menu',
                '#phone-inline-reply-menu-pop', '.inline-reply-tabbar', '.inline-reply-page',
                '#mofo-list-wrap', '#mofo-preview-wrap'
            ];

            const isInScrollableArea = scrollableAreas.some(selector => target.closest(selector));

            // 如果垂直滑动且不在滚动区内，阻止整个网页被拉扯
            if (!isInScrollableArea && e.cancelable) {
                e.preventDefault();
            }
        }, { passive: false });

        // 触摸开始
        phoneBody.addEventListener('touchstart', (e) => {
            if (!e.target?.closest?.('.phone-screen')) {
                this.touchStartX = undefined;
                this.touchStartY = undefined;
                this.touchCurrentX = undefined;
                this.isSwiping = false;
                slideTarget = null;
                return;
            }

            // 🔥 核心修复：输入中（含光标拖拽手柄）时放弃全局滑动判断，避免抢占文本光标拖动
            const touchEditableHost = resolveEditableHost(e.target);
            const activeEditableHost = resolveEditableHost(document.activeElement);
            const hasFocusedTextInput = !!(activeEditableHost && isTextEditableElement(activeEditableHost) && phoneBody.contains(activeEditableHost));
            if (isTextEditableElement(touchEditableHost) || hasFocusedTextInput || resolveGestureControlHost(e.target) || resolveInteractiveHost(e.target)) {
                this.touchStartX = undefined;
                return;
            }

            const touch = e.touches[0];
            this.touchStartX = touch.clientX;
            this.touchStartY = touch.clientY;
            this.touchCurrentX = touch.clientX;
            this.isSwiping = false;
            slideTarget = null;
        }, { passive: false });

        // 触摸移动
        phoneBody.addEventListener('touchmove', (e) => {
            if (!Number.isFinite(this.touchStartX) || !e.target?.closest?.('.phone-screen')) return;
            const touch = e.touches[0];
            this.touchCurrentX = touch.clientX;
            const deltaX = this.touchCurrentX - this.touchStartX;
            const deltaY = Math.abs(touch.clientY - this.touchStartY);

            // 🔥 计算相对于手机的位置
            const phoneRect = phoneBody.getBoundingClientRect();
            const relativeStartX = this.touchStartX - phoneRect.left;
            const relativeStartY = this.touchStartY - phoneRect.top;
            const phoneWidth = phoneRect.width;
            const phoneHeight = phoneRect.height;

            // 🔥 确保触摸起始点在手机屏幕内
            const isInsidePhone = relativeStartX >= 0 && relativeStartX <= phoneWidth &&
                                  relativeStartY >= 0 && relativeStartY <= phoneHeight;

            if (!isInsidePhone) return;

            // 🔥 修复卡死Bug：通过历史栈精准判断，防止底层垫片干扰
            const isHome = this.isAtHomeScreen();

            // 🔥 滑动条件：
            // - 主屏幕：从左边缘1/3区域开始右滑 → 关闭手机
            // - APP内：从左边缘1/2区域开始右滑 → 返回上一级
            const triggerZone = isHome ? phoneWidth / 3 : phoneWidth / 2;

            if (relativeStartX < triggerZone && deltaX > 20 && deltaX > deltaY) {
                // 标记滑动类型：主屏幕关闭手机，APP内返回
                this.isSwiping = true;
                this.swipeAction = isHome ? 'close' : 'back';
                e.stopPropagation();

                // 🔥 动态获取滑动目标：back时只滑动屏幕内容，close时滑动整个手机
                slideTarget = this.swipeAction === 'back'
                    ? (this.container.querySelector('.phone-view-current') || this.container.querySelector('.phone-screen > div'))
                    : phoneBody;

                // 🔥 阻止原生手势冲突
                if (e.cancelable) e.preventDefault();

                // 🔥 添加滑动视觉反馈
                if (slideTarget) {
                    const progress = Math.min(deltaX / this.swipeThreshold, 1);
                    slideTarget.style.transform = `translate3d(${deltaX * 0.85}px, 0, 0)`;
                    // 只有关闭手机时才改变透明度
                    if (this.swipeAction === 'close') {
                        slideTarget.style.opacity = 1 - (progress * 0.5);
                    }
                }
            }
        }, { passive: false });

        // 触摸结束
        phoneBody.addEventListener('touchend', (e) => {
            if (!Number.isFinite(this.touchStartX)) return;
            const deltaX = this.touchCurrentX - this.touchStartX;

            // 🔥 保存引用，防止 setTimeout 回调时变量已被重置
            const target = slideTarget;
            const action = this.swipeAction;

            if (this.isSwiping && target && deltaX > this.swipeThreshold) {
                if (action === 'close') {
                    // 🔥 主屏幕：滑动关闭手机
                    target.style.transition = 'transform 0.3s ease-out, opacity 0.3s ease-out';
                    target.style.transform = 'translate3d(100px, 0, 0)';
                    target.style.opacity = '0';

                    setTimeout(() => {
                        // 关闭抽屉
                        const drawerIcon = document.getElementById('phoneDrawerIcon');
                        const drawerPanel = document.getElementById('phone-panel');
                        if (drawerIcon && drawerPanel) {
                            drawerPanel.classList.remove('openDrawer', 'phone-panel-open', 'drawer-content', 'fillRight');
                            drawerPanel.classList.add('phone-panel-hidden');
                            drawerPanel.style.cssText = 'display:none !important; visibility:hidden !important; opacity:0 !important; pointer-events:none !important; position:absolute !important; width:0 !important; height:0 !important; overflow:hidden !important;';
                            window.dispatchEvent(new CustomEvent('phone:panelVisibility', { detail: { open: false } }));
                        }
                        // 重置样式
                        if (target) {
                            target.style.transition = '';
                            target.style.transform = '';
                            target.style.opacity = '';
                        }
                    }, 300);
                } else if (action === 'back') {
                    // 🔥 APP内：页面滑出屏幕右侧，像真实手机一样
                    target.style.transition = 'transform 0.25s ease-out';
                    target.style.transform = 'translate3d(100%, 0, 0)';

                    this._dispatchSwipeBackWithFallback(target);
                }
            } else if (this.isSwiping && target) {
                // 滑动距离不够，回弹恢复原位
                this._resetSwipeLayer(target, { animate: true, resetOpacity: action === 'close' });
            }

            this.isSwiping = false;
            this.swipeAction = null;
            slideTarget = null;
        }, { passive: true });

        phoneBody.addEventListener('touchcancel', () => {
            if (slideTarget) {
                this._resetSwipeLayer(slideTarget, { animate: true, resetOpacity: this.swipeAction === 'close' });
            }
            this.isSwiping = false;
            this.swipeAction = null;
            slideTarget = null;
        }, { passive: true });

        // Pointer 支持（PC端模拟）
        let pointerStartX = 0;
        let pointerStartY = 0;
        let pointerCurrentX = 0;
        let activeSwipePointerId = null;
        let isPointerDown = false;
        let pointerSlideTarget = null;

        const clearPointerSwipeState = () => {
            isPointerDown = false;
            this.isSwiping = false;
            this.swipeAction = null;
            pointerSlideTarget = null;
            activeSwipePointerId = null;
        };
        const cancelPointerSwipe = ({ animate = true } = {}) => {
            if (pointerSlideTarget) {
                this._resetSwipeLayer(pointerSlideTarget, {
                    animate,
                    resetOpacity: this.swipeAction === 'close'
                });
            }
            clearPointerSwipeState();
        };

        phoneBody.addEventListener('pointerdown', (e) => {
            if (e.pointerType && e.pointerType !== 'mouse') return;
            if (e.button !== undefined && e.button !== 0) return;
            if (isPointerDown || pointerSlideTarget) {
                cancelPointerSwipe({ animate: false });
            }
            if (!e.target?.closest?.('.phone-screen')) {
                return;
            }

            const pointerEditableHost = resolveEditableHost(e.target);
            if (isTextEditableElement(pointerEditableHost) || resolveGestureControlHost(e.target) || resolveInteractiveHost(e.target)) {
                return;
            }

            activeSwipePointerId = e.pointerId;
            pointerStartX = e.clientX;
            pointerStartY = e.clientY;
            pointerCurrentX = e.clientX;
            isPointerDown = true;
            pointerSlideTarget = null;
            this.isSwiping = false;
            this.swipeAction = null;
        });

        this.bindGlobal(document, 'pointermove', (e) => {
            if (!isPointerDown || activeSwipePointerId !== e.pointerId) return;
            if (e.pointerType === 'mouse' && e.buttons === 0) {
                cancelPointerSwipe();
                return;
            }
            if (document.getElementById('phone-panel')?.classList?.contains('phone-panel-desktop-dragging')) {
                cancelPointerSwipe();
                return;
            }
            const deltaX = e.clientX - pointerStartX;
            const deltaY = Math.abs(e.clientY - pointerStartY);
            pointerCurrentX = e.clientX;

            const phoneRect = phoneBody.getBoundingClientRect();
            const relativeStartX = pointerStartX - phoneRect.left;
            const relativeStartY = pointerStartY - phoneRect.top;
            const phoneWidth = phoneRect.width;
            const phoneHeight = phoneRect.height;
            const isInsidePhone = relativeStartX >= 0 && relativeStartX <= phoneWidth &&
                                  relativeStartY >= 0 && relativeStartY <= phoneHeight;

            if (!isInsidePhone) return;

            const isHome = this.isAtHomeScreen();
            if (e.pointerType === 'mouse' && isHome) return;

            const triggerZone = e.pointerType === 'mouse'
                ? (isHome ? phoneWidth / 3 : phoneWidth / 2)
                : (isHome ? phoneWidth / 3 : phoneWidth / 2);

            if (hasActiveSelection()) {
                cancelPointerSwipe();
                return;
            }

            if (relativeStartX < triggerZone && deltaX > 18 && deltaX > deltaY) {
                this.isSwiping = true;
                this.swipeAction = isHome ? 'close' : 'back';
                e.preventDefault();
                e.stopPropagation();

                pointerSlideTarget = this.swipeAction === 'back'
                    ? (this.container.querySelector('.phone-view-current') || this.container.querySelector('.phone-screen > div'))
                    : phoneBody;

                if (pointerSlideTarget) {
                    const progress = Math.min(deltaX / this.swipeThreshold, 1);
                    pointerSlideTarget.style.transform = `translate3d(${deltaX * 0.85}px, 0, 0)`;
                    if (this.swipeAction === 'close') {
                        pointerSlideTarget.style.opacity = 1 - (progress * 0.5);
                    }
                }
            }
        });

        this.bindGlobal(document, 'pointerup', (e) => {
            if (!isPointerDown || activeSwipePointerId !== e.pointerId) return;
            isPointerDown = false;
            const deltaX = pointerCurrentX - pointerStartX;

            const target = pointerSlideTarget;
            const action = this.swipeAction;

            if (this.isSwiping && target && deltaX > this.swipeThreshold) {
                e.preventDefault();
                e.stopPropagation();
                if (action === 'close') {
                    // 🔥 主屏幕：滑动关闭手机
                    target.style.transition = 'transform 0.3s ease-out, opacity 0.3s ease-out';
                    target.style.transform = 'translate3d(100px, 0, 0)';
                    target.style.opacity = '0';

                    setTimeout(() => {
                        const drawerIcon = document.getElementById('phoneDrawerIcon');
                        const drawerPanel = document.getElementById('phone-panel');
                        if (drawerIcon && drawerPanel) {
                            drawerPanel.classList.remove('openDrawer', 'phone-panel-open', 'drawer-content', 'fillRight');
                            drawerPanel.classList.add('phone-panel-hidden');
                            drawerPanel.style.cssText = 'display:none !important; visibility:hidden !important; opacity:0 !important; pointer-events:none !important; position:absolute !important; width:0 !important; height:0 !important; overflow:hidden !important;';
                            window.dispatchEvent(new CustomEvent('phone:panelVisibility', { detail: { open: false } }));
                        }
                        if (target) {
                            target.style.transition = '';
                            target.style.transform = '';
                            target.style.opacity = '';
                        }
                    }, 300);
                } else if (action === 'back') {
                    // 🔥 APP内：页面滑出屏幕右侧
                    target.style.transition = 'transform 0.25s ease-out';
                    target.style.transform = 'translate3d(100%, 0, 0)';

                    this._dispatchSwipeBackWithFallback(target);
                }
            } else if (this.isSwiping && target) {
                // 滑动距离不够，回弹恢复原位
                this._resetSwipeLayer(target, { animate: true, resetOpacity: action === 'close' });
            }

            clearPointerSwipeState();
        }, true);

        this.bindGlobal(document, 'pointercancel', (e) => {
            if (!isPointerDown || activeSwipePointerId !== e.pointerId) return;
            cancelPointerSwipe();
        }, true);

        this.bindGlobal(window, 'blur', () => cancelPointerSwipe());
    }

    _resetSwipeLayer(target, { animate = false, resetOpacity = true } = {}) {
        if (!target || !target.isConnected) return;
        if (animate) {
            target.style.transition = 'transform 0.2s ease-out';
            target.style.transform = 'translate3d(0, 0, 0)';
            if (resetOpacity) target.style.opacity = '1';
            setTimeout(() => {
                if (!target.isConnected) return;
                target.style.transition = '';
                target.style.transform = '';
                if (resetOpacity) target.style.opacity = '';
            }, 220);
            return;
        }
        target.style.transition = '';
        target.style.transform = '';
        if (resetOpacity) target.style.opacity = '';
    }

    /* ============================================================
     * [v4.87.0] 右滑/返回键的**唯一**回退机制
     * ------------------------------------------------------------
     * 修前实测（真机截图：「约会大作战」按返回键点了原地不动）：
     *   ① 派发前先把 `viewHistory` 弹掉一层（`poppedView`），App 若没接住，
     *      历史栈已经和 DOM 脱钩 —— 回弹逻辑再把 `poppedView` 压回去也只是
     *      假装恢复，栈序已经变了；
     *   ② 判定「App 有没有接住」用的是 **550ms 后图层还偏不偏**（transform 字符串）。
     *      transform 残留 ≠ App 没换页：真正换过页的 App 也可能带着手势位移，
     *      于是被判成「没退」，图层被 `_resetSwipeLayer` 拉回原位 —— 用户看到
     *      「点了返回，画面弹回去」，再点一次时 `isAtHomeScreen()` 已因栈错位
     *      返回 true，直接静默 return（返回键彻底瘫痪）。
     *   全仓 89 个 App 只有 13 个实现了 `handleSwipeBack`，其余 76 个**从来
     *   没有人接这个事件**，所以上面两条几乎是必然触发的。
     *
     * 现在做三件事：
     *   ① 不再预先弹栈 —— App 自己 setContent / goHome 会正确维护历史栈；
     *   ② 判据换成 `_viewStateVersion`（`_applyViewLayerState` 每跑一次自增）：
     *      App 只要换过页 / 回过桌面 / 重建过图层，就一定变过，**与 transform 无关**；
     *   ③ 两个观察窗（600ms + 500ms）都没变过 ⇒ 判定「无 App 接住」，由外壳
     *      **代为退一层**（`_forceLayerBack`）；退不动就回桌面。
     *      这是「默认安全降级」：76 个没写返回逻辑的 App 从此也能退出。
     * ============================================================ */
    _dispatchSwipeBackWithFallback(target) {
        /* [P3-11] 手势返回先走统一决策器：有浮层可关就先关（与物理返回键同一条语义）。
         *   修前这里直接派发 SWIPE_BACK ⇒ 开着浮层时右滑会把整层带走，按键却只关浮层，
         *   同一个「返回」动作两种行为。关掉了就不再退视图（一次返回只做一件事）。 */
        const decision = decideBack({
            closers: closerCount(),
            viewDepth: Array.isArray(this.viewHistory) ? this.viewHistory.length : 0
        });
        if (decision.step === 'closer' && closeTopmost()) return;
        const startViewId = target?.getAttribute?.('data-view-id') || '';
        const startVersion = this._viewStateVersion;
        setTimeout(() => {
            window.dispatchEvent(new CustomEvent(PHONE_EVENTS.SWIPE_BACK, { detail: { source: 'back', viewId: startViewId } }));
            const settle = (delay, isFinal) => setTimeout(() => {
                /* 【判据】App 真的动过视图状态 ⇒ 它接住了，外壳不再插手。
                 *   只把可能残留的手势位移复位（这一步纯视觉，幂等）。 */
                if (this._viewStateVersion !== startVersion) {
                    if (target && target.isConnected) this._resetSwipeLayer(target, { animate: true, resetOpacity: false });
                    return;
                }
                if (!isFinal) { settle(500, true); return; }
                /* 【降级】两个窗口都没人接：外壳替它退一层。 */
                this._forceLayerBack(target);
            }, delay);
            settle(600, false);
        }, 250);
    }

    /* [v4.87.0] 无 App 接住返回事件时的安全降级：退到历史栈里的**真正上一层**。
     *   为什么不是一律 goHome：从搜索点进某个没写返回逻辑的 App，用户的预期是
     *   回到搜索而不是回桌面（本仓 v4.15.0 已把「逐层退」定为返回语义，这里沿用）。
     *   为什么退不动才 goHome：回桌面永远是最后一档，不取消。
     *   退成后派发 `phone:viewBack`，让宿主（index.js）把 currentApp 同步过去 ——
     *   否则 `getContentContainer()` 仍按旧 appId 建层，下一次渲染会写进错误的图层。 */
    /** 这一层是不是「加载占位层」（不是用户导航出来的一页）。
     *   来源单一：setContent 第三参数 `{ transient: true }` 打在图层上的 data-transient。
     *   为什么不在历史栈里直接不压占位层：`_applyViewLayerState` 同时负责压栈、置顶、
     *   Z-index 与返回键可见性四件事，拆开会让占位层「可见但不在栈里」——
     *   而图层 GC 只认栈。故保留它进栈（视觉/回收语义不变），只在**退层选靶**时跳过。 */
    _isTransientLayer(viewId) {
        if (!viewId) return false;
        try {
            const stack = this.screen?.querySelector?.('.view-stack-container');
            const el = stack?.querySelector?.('[data-view-id="' + String(viewId) + '"]');
            return !!(el && el.getAttribute && el.getAttribute('data-transient') === '1');
        } catch (_e) { return false; }
    }
    _forceLayerBack(target) {
        const hist = Array.isArray(this.viewHistory) ? this.viewHistory : [];
        const startViewId = target?.getAttribute?.('data-view-id') || '';
        const idx = hist.findIndex(v => v && v.id === startViewId);
        const from = Math.max(0, (idx > 0 ? idx - 1 : hist.length - 2));
        for (let i = from; i >= 0; i--) {
            const id = hist[i] && hist[i].id;
            if (!id || id === 'home') continue;
            /* [R30 · 第 25 组·真产品缺陷] 跳过「加载占位层」——它是**壳自己垫的一层**，
             *   不是用户导航出来的一页。带 `data-transient="1"`（见 setContent 的 opts.transient）。
             *   实测（真 Chromium，浏览器门 o1-core-flow）：点了首页「游戏」图标 → 壳垫
             *   `games-loading` 占位 → 模块到位后渲染 `games-lobby`，此时
             *   viewHistory = [home, games-loading, games-lobby]。按返回键时
             *   本函数退一层退到了 `games-loading` —— 用户被丢回**永远转不完的
             *   『游戏加载中…』转圈图**，返回键同时一直亮在桌面上（isAtHomeScreen 为假）。
             *   跳过占位层后同一次返回直接回桌面：hist 清空、返回键隐藏、占位层被下一次
             *   setContent 的 GC 回收（不在 hist 里且不是 view- 前缀）。 */
            if (this._isTransientLayer(id)) continue;
            this._applyViewLayerState(id);
            /* [v4.148.0 · R21-O9] 外壳自己把 currentApp 对齐到退到的层。
             *   此前契约注释声称「宿主（index.js）据此同步」—— 本版事件审计
             *   实测宿主从未监听 viewBack（emit>0 且 on=0），那句自述是假的，
             *   图层漂移风险真实存在。同步动作归退层的执行者（谁动图层谁同步），
             *   事件保留为对外遥测；仓内零订阅是有意为之（审计台账有理由）。 */
            this.setCurrentApp(id);
            try {
                window.dispatchEvent(new CustomEvent('phone:viewBack', {
                    detail: { appId: normalizeSurfaceAppId(id), from: normalizeSurfaceAppId(startViewId) }
                }));
            } catch (_e) { /* 宿主没接也无妨：图层已经退回上一层 */ }
            return { ok: true, reason: 'layer-back', to: id };
        }
        this.goHome();
        return { ok: true, reason: 'home' };
    }

     bindPanelEvents() {
        // 🔥 初始绑定 Home 指示器
        this.bindHomeIndicator();
        this.bindPhoneInputIsolation();
    }

    bindPhoneInputIsolation() {
        if (!this.container || this.container._phoneInputIsolationBound) return;
        this.container._phoneInputIsolationBound = true;

        const isPhoneEditableTarget = (target) => {
            if (!target || typeof target.closest !== 'function') return false;
            const editable = target.closest('input, textarea, select, [contenteditable="true"], [contenteditable="plaintext-only"], [contenteditable]');
            return !!editable && !!editable.closest('.phone-screen');
        };
        const isolate = (event) => {
            if (!isPhoneEditableTarget(event.target)) return;
            event.stopPropagation();
        };
        const updateInputState = (event, active) => {
            if (!isPhoneEditableTarget(event.target)) return;
            // 蜜语使用该 body 状态调整直播输入栏；面板尺寸由 index.js 统一管理。
            document.body?.classList?.toggle?.('phone-input-active', !!active);
        };
        [
            'beforeinput',
            'input',
            'change',
            'keydown',
            'keyup',
            'keypress',
            'compositionstart',
            'compositionupdate',
            'compositionend',
            'paste',
            'cut',
            'copy'
        ].forEach((eventName) => {
            this.container.addEventListener(eventName, isolate);
        });
        this.container.addEventListener('focusin', (event) => updateInputState(event, true));
        this.container.addEventListener('focusout', (event) => {
            setTimeout(() => {
                const active = document.activeElement;
                if (active && isPhoneEditableTarget(active)) return;
                updateInputState(event, false);
            }, 80);
        });
    }
    
    _isLobbyMode(context = null) {
        const ctx = context || window.VirtualPhone?.storage?.getContext?.() || window.SillyTavern?.getContext?.() || {};
        const charName = String(ctx?.name2 || '').trim();
        if (/^SillyTavern System$/i.test(charName)) return true;
        const chatId = String(ctx?.chatMetadata?.file_name || ctx?.chatId || '').trim();
        if (chatId) return false;
        return !charName;
    }

    _isStorageTruthy(key) {
        const raw = window.VirtualPhone?.storage?.get?.(key);
        return raw === true || raw === 'true' || raw === 1;
    }

    _isStorageEnabledByDefault(key) {
        const raw = window.VirtualPhone?.storage?.get?.(key);
        if (raw === undefined || raw === null || raw === '') return true;
        return raw === true || raw === 'true' || raw === 1;
    }

    _shouldUseRealTimeForPhoneDisplay() {
        const context = window.VirtualPhone?.storage?.getContext?.() || window.SillyTavern?.getContext?.() || {};
        const isLobby = this._isLobbyMode(context);
        const onlineOnlyKey = isLobby ? 'phone_lobby_wechat_online_only_mode' : 'wechat_online_only_mode';
        const interopKey = isLobby ? 'phone_lobby_wechat_online_mode' : 'wechat_online_mode';
        const realTimeKey = isLobby ? 'phone_lobby_wechat_online_only_real_time_enabled' : 'wechat_online_only_real_time_enabled';
        return this._isStorageTruthy(onlineOnlyKey)
            && !this._isStorageTruthy(interopKey)
            && this._isStorageEnabledByDefault(realTimeKey);
    }

    /* [R25-X4] 状态栏时钟：**只认时间格式真源**。
     *   上游（剧情钟 / 墙钟双源）给的是 `HH:MM` 文本，这里不把它换成毫秒再格式化 ——
     *   剧情钟不是真时刻，换算成毫秒会把「这不是真实时间」这件事糊掉。
     *   所以真正的输入源仍是 `_readRawClockText()`，本方法只做「按用户选的 12/24 制重排」。
     *   设置读不到（storage 缺失 / 抛错）时 `readFormatSettings` 会回报 unreadable，
     *   此时按默认档显示，并把「用的是默认档、不是你选的那份」记在 `_timeFormatFace` 上，
     *   供诊断页读回 —— 不许悄悄当成「已生效」。 */
    getCurrentTime() {
        let raw = null;
        try { raw = this._readRawClockText(); }
        catch (_e) { raw = null; }
        if (raw == null) return raw;
        const host = (typeof window !== 'undefined') ? window : (typeof globalThis !== 'undefined' ? globalThis : null);
        const storage = host && host.VirtualPhone ? host.VirtualPhone.storage : null;
        const face = readFormatSettings(storage);
        const text = formatClockText(raw, face.settings);
        /* 读回对拍面：把「界面最后一次真用的那份设置与渲染结果」留在宿主上，
         * 诊断页拿它跟 storage 里的真源对比 —— 只声明「已生效」是没人能验的。 */
        const receipt = { ...face, at: Date.now(), surface: 'statusBar', raw: String(raw), text: String(text) };
        this._timeFormatFace = receipt;
        try { if (host && host.VirtualPhone) host.VirtualPhone._timeFormat = receipt; } catch (_e) { /* 只读宿主 */ }
        return text;
    }

    /** 上游原文（剧情钟 / 实时钟 / 本机墙钟）——不做任何格式改写。 */
    _readRawClockText() {
        const timeManager = window.VirtualPhone?.timeManager;

        if (timeManager) {
            if (this._shouldUseRealTimeForPhoneDisplay() && typeof timeManager.getRealTime === 'function') {
                return timeManager.getRealTime()?.time;
            }
            const storyTime = timeManager.getCurrentStoryTime();
            if (storyTime?.time && !storyTime.isReal) {
                this._lastStatusBarStoryTime = storyTime;
                return storyTime.time;
            }
            if (this._lastStatusBarStoryTime?.time) {
                return this._lastStatusBarStoryTime.time;
            }
            return storyTime?.time;
        }

        const now = new Date();
        const hours = String(now.getHours()).padStart(2, '0');
        const minutes = String(now.getMinutes()).padStart(2, '0');
        return `${hours}:${minutes}`;
    }
    
    /**
     * [v4.131.0 · R15-O6] 整机镜像打包备份
     */
    createBackupImage() {
        return {
            timestamp: Date.now(),
            version: '4.131.0',
            settings: {
                personaSign: this.personaSign || '',
                currentWeather: this.currentWeather || '晴朗'
            },
            multitaskApps: this.multitaskApps ? [...this.multitaskApps] : []
        };
    }

    /**
     * [v4.131.0 · R15-X6] 突发物理限制探测（低电量/无信号）
     */
    evaluatePhysicalLimit(options = {}) {
        const battery = typeof options.battery === 'number' ? options.battery : 100;
        const signal = typeof options.signal === 'number' ? options.signal : 4;
        let isPowerCut = false;
        let isNetworkDisconnected = false;
        let warning = '';

        if (battery <= 5) {
            isPowerCut = true;
            warning = '电量即将耗尽，手机自动关机';
        } else if (signal <= 0) {
            isNetworkDisconnected = true;
            warning = '当前区域无蜂窝网络服务';
        }

        return {
            isPowerCut,
            isNetworkDisconnected,
            warning,
            canMakeCall: !isPowerCut && !isNetworkDisconnected
        };
    }

    startClock() {
    // 初始化显示
    this.updateStatusBarTime();

    // 改为30秒更新一次（剧情时间不会秒秒变化）
    let lastTime = this.getCurrentTime();
    // [v2.26.0] 原写法既不存句柄也无清理路径：手机壳重建后旧轮询永久残留，
    //   且其闭包钉住已废弃实例的 container 引用。改由登记层持有。
    this._rt().addInterval(() => {
        const newTime = this.getCurrentTime();
        if (newTime !== lastTime) {  // 只在时间变化时更新DOM
            lastTime = newTime;
            this.updateStatusBarTime();
        }
    }, 30000, 'shell-clock');  // 30秒检查一次
}

    // 🔥 强制刷新状态栏时间（供外部调用）
    updateStatusBarTime() {
        const timeEl = this.container?.querySelector('.statusbar-left .time');
        if (timeEl) {
            timeEl.textContent = this.getCurrentTime();
        }
    }

    // 🔥 辅助方法：通过历史栈精准判断是否在主屏幕
    isAtHomeScreen() {
        return this.viewHistory.length <= 1 && (this.viewHistory.length === 0 || this.viewHistory[0].id === 'home');
    }

    /* ============================================================
     * [v3.56.0] App 内返回键
     * ------------------------------------------------------------
     * 为什么加（真实报障，不是整洁性偏好）：
     *   用户反馈「进入应用后，左上角没有返回按钮」。实查：`createInPanel` 的 innerHTML
     *   只渲染 punch-hole / statusbar / phone-screen 三块，`grep back-btn|返回` 全库只命中
     *   注释与手势逻辑 —— **从未渲染过任何返回按钮**。唯一返回路径是
     *   `bindSwipeGesture` 的「左边缘 1/2 区域右滑」，对用户不可见、不可发现。
     *
     * 为什么挂在 .phone-screen 而不是 view-stack 内的图层：
     *   图层（[data-view-id]）会被 setContent 反复重建与回收，按钮挂在里面会随视图
     *   一起被销毁（切一次 App 就没了）。.phone-screen 是常驻容器，按钮跟着它活。
     *
     * 为什么走 goHome() 而不是自己维护一份返回逻辑：
     *   右滑返回（bindSwipeGesture 的 SWIPE_BACK 分支）已经是本仓的返回语义真源，
     *   它负责压栈/弹栈与「返回桌面后 500ms 屏蔽误 reopen」。第二个真源必然漂移，
     *   故这里只调它、不重写。
     * ============================================================ */
    bindBackButton() {
        const btn = this.container?.querySelector?.('#phone-back-button');
        if (!btn || btn.dataset.backBound === '1') return;
        btn.dataset.backBound = '1';
        // pointerdown 的 stopPropagation 是必须的：否则同一次触摸会被 bindSwipeGesture
        //   的 touchmove 判定读成「从边缘起手的右滑」，触发一次额外返回（双退）。
        btn.addEventListener('pointerdown', (e) => e.stopPropagation());
        btn.addEventListener('touchstart', (e) => e.stopPropagation(), { passive: true });
        btn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            /* [v4.92.0] 像素 B 键：优先走 HomeScreen 的掌机视图栈（聚合壳等）。
             *   栈在桌面根层级时 pressPixelBack 返回 {shook:true} —— 桌面再按 B 键只抖动，
             *   不再像旧逻辑那样「在桌面按返回=静默 return」。 */
            const hs = window.VirtualPhone?.home;
            if (hs && typeof hs.pressPixelBack === 'function') {
                const r = hs.pressPixelBack();
                // Direct opens (notifications, search) need not push the desktop icon stack.
                if (r && r.shook && this.isAtHomeScreen()) return;
                if (r && r.popped && r.popped.level === 'cluster') return; // 聚合壳已退
            }
            if (this.isAtHomeScreen()) return;
            /* [v4.15.0 · R4-O3] 逐层退优先:与右滑同一条路。
             *   修前这里直接 `goHome()` —— 从搜索跳进某个 App 再按返回,
             *   用户被**丢回桌面**而不是回到搜索;而右滑那条路是逐层退。
             *   两条路给出两个语义,用户看到的却是**同一个「返回」**。
             *   退不动(已在第二层 / 无当前层)才回桌面 —— 回桌面仍是最后一档,不取消。 */
            const back = this.backOneLayer();
            if (!back || back.ok !== true) this.goHome();
        });
    }
    /* ============================================================
     * [v4.15.0 · R4-O3] 逐层退一层(可回报)。
     * ------------------------------------------------------------
     * 【为什么是包一层而不是重写】右滑返回(SWIPE_BACK)已经是本仓的
     *   **返回语义真源**：它负责压栈与弹栈、并带 250ms 派发 → 550ms
     *   检查层是否真的移动(没动就回弹并把层推回历史栈)。
     *   再写一份必然漂移（本仓「同一口径只许一份实现」）。
     *
     * 【回报里没有一种叫「点了但没退」】这里只回报**能不能发起**：
     *   `at-home`（已在主屏）/ `last-layer`（已在第二层，再退就是桌面）/
     *   `no-current-layer`（取不到当前层，无法滑）/ `ok`。
     *   发起之后真正退不退得动由应用自己的 handleSwipeBack 说话，
     *   且底层还有 `_dispatchSwipeBackWithFallback` 的回弹保护 —— 故此处不假报「已退成」。
     * ============================================================ */
    backOneLayer() {
        if (this.isAtHomeScreen()) return { ok: false, reason: 'at-home' };
        if (!Array.isArray(this.viewHistory) || this.viewHistory.length <= 1) {
            return { ok: false, reason: 'last-layer' };
        }
        const target = this.container?.querySelector?.('.phone-view-current');
        if (!target) return { ok: false, reason: 'no-current-layer' };
        try {
            this._dispatchSwipeBackWithFallback(target);
        } catch (_e) {
            return { ok: false, reason: 'dispatch-threw' };
        }
        return { ok: true, reason: '', layers: this.viewHistory.length };
    }

    /* 可见性：主屏幕隐藏，其余视图显示。
     *   只切 class 不做 DOM 增删 —— 按钮常驻，避免每次切视图都重建（并因此丢监听）。 */
    syncBackButtonVisibility() {
        const btn = this.container?.querySelector?.('#phone-back-button');
        if (!btn) return false;
        const atHome = this.isAtHomeScreen();
        btn.classList.toggle('is-hidden', atHome);
        btn.setAttribute('aria-hidden', String(atHome));
        /* [v4.87.0] 深色表面 App 上返回键要换成深底浅字，否则白胶囊压在深色页上
         *   会像一块补丁（真机截图里它比 App 内容还亮）。
         *   为什么用类而不是 CSS 兄弟选择器：按钮在 `.phone-screen` 直系、
         *   图层在 `.view-stack-container` 里，二者是堂兄弟，`~` 够不到。 */
        const curId = this.container?.querySelector?.('.phone-view-current')?.getAttribute?.('data-view-id') || '';
        const darkSurface = !atHome && appSurface(curId) === 'dark';
        btn.classList.toggle('is-dark-surface', darkSurface);
        // 内联 display 兜底：宿主可能在别处用 !important 压过样式表（本仓已知形态），
        //   故走 inline style 直写，不依赖 CSS 优先级。
        btn.style.display = atHome ? 'none' : '';
        return !atHome;
    }

    goHome() {
        this.setCurrentApp(null);
        this.viewHistory = [];  // 🔥 清空视觉历史栈
        if (window.VirtualPhone) {
            // 返回桌面后短时间屏蔽一次图标点击导致的误 reopen
            window.VirtualPhone._homeReturnGuardUntil = Date.now() + 500;
        }
        // [v3.56.0] 栈已清空 ⇒ 已在主屏幕，返回键必须立刻隐藏。
        //   不依赖随后的 setContent（home 视图重建可能走缓存 diff 而**不**触发重渲染），
        //   故在此显式同步一次。
        this.syncBackButtonVisibility();
        window.dispatchEvent(new CustomEvent(PHONE_EVENTS.GO_HOME));
    }
    
    toggleScreen() {
        if (!this.lockScreen) this.lockScreen = new LockScreen(this);
        this.lockScreen.toggle();
    }

    _bindLockGesture() {
        const punch = this.container?.querySelector('.phone-punch-hole');
        if (!punch || punch.dataset.lockBound === '1') return;
        punch.dataset.lockBound = '1';
        punch.style.pointerEvents = 'auto';
        punch.style.cursor = 'pointer';
        punch.title = '点击锁屏';
        punch.addEventListener('click', (e) => {
            e.stopPropagation();
            this.toggleScreen();
        });
    }

    showImageViewer(imageUrl, options = {}) {
        const safeUrl = String(imageUrl || '').trim();
        if (!safeUrl || !this.container) return;
        const allowDownload = options.download !== false;
        const downloadName = this._buildImageViewerDownloadName(options.filename || options.downloadName || 'phone-image');
        const videoGeneration = options?.videoGeneration && typeof options.videoGeneration === 'object'
            ? options.videoGeneration
            : null;
        const allowVideoGeneration = typeof videoGeneration?.onGenerate === 'function';
        const videoWorkflows = (Array.isArray(videoGeneration?.workflows) ? videoGeneration.workflows : [])
            .filter(item => item && String(item.id || '').trim() && String(item.name || '').trim());

        const phoneBody = this.container.querySelector('.phone-body-panel') || this.container;
        phoneBody.querySelector('#phone-image-viewer-overlay')?.remove();

        const overlay = document.createElement('div');
        overlay.id = 'phone-image-viewer-overlay';
        overlay.className = 'phone-image-viewer-overlay';
        overlay.setAttribute('role', 'dialog');
        overlay.setAttribute('aria-modal', 'true');
        overlay.innerHTML = `
            <button class="phone-image-viewer-close" type="button" aria-label="关闭图片预览">
                <i class="fa-solid fa-chevron-left"></i>
            </button>
            ${allowDownload ? `
                <button class="phone-image-viewer-download" type="button" aria-label="下载图片">
                    <i class="fa-solid fa-download"></i>
                </button>
            ` : ''}
            ${allowVideoGeneration ? `
                <button class="phone-image-viewer-video" type="button" aria-label="生成视频" title="生成视频" style="right: ${allowDownload ? '54px' : '12px'};">
                    <i class="fa-solid fa-video"></i>
                </button>
                <div class="phone-image-viewer-video-progress" role="status" aria-live="polite" hidden>
                    <i class="fa-solid fa-spinner fa-spin" aria-hidden="true"></i>
                    <span class="phone-image-viewer-video-progress-label">视频生成中</span>
                </div>
            ` : ''}
            <div class="phone-image-viewer-stage">
                <img class="phone-image-viewer-img" alt="">
            </div>
        `;

        const img = overlay.querySelector('.phone-image-viewer-img');
        img.src = safeUrl;
        img.alt = String(options.alt || '图片预览');

        // [v2.99.0] 返回键可关：把「关闭本浮层」注册进返回栈（后开的先关）。
        //   为什么用闭包变量而不是直接 registerBackCloser(close)：close 定义在后面，
        //   而注册必须在 overlay 进 DOM 前完成（否则中间一段时间返回键关不到它）。
        let releaseBackCloser = () => {};
        const close = () => {
            try { releaseBackCloser(); } catch (_e) { /* 注销失败不得阻断关闭 */ }
            /* [R25-O8] 出栈：焦点层随浮层一起关（否则 Tab 会继续困在一个已经不存在的层里）。 */
            try { this._focusLayers?.close?.('image-viewer'); } catch (_e) { /* 出栈失败不得阻断关闭 */ }
            overlay.remove();
        };
        try {
            releaseBackCloser = registerBackCloser(() => {
                if (!overlay.isConnected) return false;   // 已经不在了：不是我的（交下一层）
                close();
                return true;
            }, { tag: 'image-viewer' });
        } catch (_e) { /* 注册失败：返回键关不到本浮层，但浮层本身照常可用（降级） */ }
        const closeFromControl = (e) => {
            e?.preventDefault?.();
            e?.stopPropagation?.();
            close();
        };
        overlay.addEventListener('click', (e) => {
            if (e.target === overlay || e.target?.classList?.contains('phone-image-viewer-stage')) {
                close();
            }
        });
        const closeBtn = overlay.querySelector('.phone-image-viewer-close');
        closeBtn?.addEventListener('pointerdown', closeFromControl);
        closeBtn?.addEventListener('touchstart', closeFromControl, { passive: false });
        closeBtn?.addEventListener('click', closeFromControl);
        const downloadBtn = overlay.querySelector('.phone-image-viewer-download');
        let lastDownloadTriggerTs = 0;
        let downloadInFlight = false;
        const downloadFromControl = async (e) => {
            e?.preventDefault?.();
            e?.stopPropagation?.();
            const now = Date.now();
            if (downloadInFlight || now - lastDownloadTriggerTs < 800) return;
            lastDownloadTriggerTs = now;
            downloadInFlight = true;
            if (downloadBtn) downloadBtn.disabled = true;
            try {
                await this._downloadImageFromViewer(safeUrl, downloadName);
            } finally {
                downloadInFlight = false;
                if (downloadBtn?.isConnected) {
                    downloadBtn.disabled = false;
                }
            }
        };
        downloadBtn?.addEventListener('click', downloadFromControl);

        const videoBtn = overlay.querySelector('.phone-image-viewer-video');
        const videoProgress = overlay.querySelector('.phone-image-viewer-video-progress');
        let videoGenerationInFlight = false;
        let videoProgressTimer = null;
        const setVideoProgress = (state = 'idle', label = '') => {
            if (!videoProgress?.isConnected) return;
            clearTimeout(videoProgressTimer);
            videoProgress.classList.remove('is-success', 'is-error');
            const icon = videoProgress.querySelector('i');
            const text = videoProgress.querySelector('.phone-image-viewer-video-progress-label');
            if (state === 'idle') {
                videoProgress.hidden = true;
                return;
            }
            videoProgress.hidden = false;
            if (state === 'success') {
                videoProgress.classList.add('is-success');
                if (icon) icon.className = 'fa-solid fa-check';
                if (text) text.textContent = label || '视频已生成';
                videoProgressTimer = setTimeout(() => setVideoProgress('idle'), 1800);
                return;
            }
            if (state === 'error') {
                videoProgress.classList.add('is-error');
                if (icon) icon.className = 'fa-solid fa-triangle-exclamation';
                if (text) text.textContent = label || '生成失败';
                videoProgressTimer = setTimeout(() => setVideoProgress('idle'), 2800);
                return;
            }
            if (icon) icon.className = 'fa-solid fa-spinner fa-spin';
            if (text) text.textContent = label || '视频生成中';
        };
        const runVideoGeneration = async (workflow) => {
            if (videoGenerationInFlight || !workflow) return;
            videoGenerationInFlight = true;
            if (videoBtn) {
                videoBtn.disabled = true;
                videoBtn.setAttribute('aria-busy', 'true');
                videoBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i>';
            }
            setVideoProgress('loading', `正在生成 · ${String(workflow.name || '视频工作流')}`);
            try {
                await videoGeneration.onGenerate(workflow, {
                    imageUrl: safeUrl,
                    overlay,
                    setProgress: (label) => setVideoProgress('loading', label)
                });
                setVideoProgress('success', '视频已生成');
                videoProgressTimer = setTimeout(() => {
                    if (overlay.isConnected) close();
                }, 900);
            } catch (err) {
                const message = String(err?.message || err || '视频生成失败').trim();
                setVideoProgress('error', '视频生成失败');
                this.showNotification?.('视频生成失败', message, '⚠️');
            } finally {
                videoGenerationInFlight = false;
                if (videoBtn?.isConnected) {
                    videoBtn.disabled = false;
                    videoBtn.removeAttribute('aria-busy');
                    videoBtn.innerHTML = '<i class="fa-solid fa-video"></i>';
                }
            }
        };
        const openVideoWorkflowPicker = (e) => {
            e?.preventDefault?.();
            e?.stopPropagation?.();
            if (videoGenerationInFlight) return;
            if (videoWorkflows.length === 0) {
                this.showNotification?.('生成视频', '请先在生图设置中保存可接收首帧的视频工作流', '⚠️');
                return;
            }

            overlay.querySelector('.phone-image-viewer-workflow-picker')?.remove();
            const picker = document.createElement('div');
            picker.className = 'phone-image-viewer-workflow-picker';
            picker.setAttribute('role', 'presentation');
            picker.innerHTML = `
                <div class="phone-image-viewer-workflow-dialog" role="dialog" aria-modal="true" aria-label="选择视频工作流">
                    <div class="phone-image-viewer-workflow-header">
                        <span>选择视频工作流</span>
                        <button class="phone-image-viewer-workflow-close" type="button" aria-label="关闭">
                            <i class="fa-solid fa-xmark"></i>
                        </button>
                    </div>
                    <div class="phone-image-viewer-workflow-list"></div>
                </div>
            `;
            const list = picker.querySelector('.phone-image-viewer-workflow-list');
            videoWorkflows.forEach((workflow) => {
                const item = document.createElement('button');
                item.className = 'phone-image-viewer-workflow-item';
                item.type = 'button';
                item.innerHTML = '<i class="fa-solid fa-clapperboard" aria-hidden="true"></i><span></span><i class="fa-solid fa-chevron-right" aria-hidden="true"></i>';
                const name = item.querySelector('span');
                if (name) name.textContent = String(workflow.name || '视频工作流');
                item.addEventListener('click', () => {
                    picker.remove();
                    runVideoGeneration(workflow);
                });
                list?.appendChild(item);
            });
            const closePicker = (event) => {
                event?.preventDefault?.();
                event?.stopPropagation?.();
                picker.remove();
            };
            picker.querySelector('.phone-image-viewer-workflow-close')?.addEventListener('click', closePicker);
            picker.addEventListener('click', (event) => {
                if (event.target === picker) closePicker(event);
            });
            overlay.appendChild(picker);
        };
        videoBtn?.addEventListener('click', openVideoWorkflowPicker);
        overlay.addEventListener('wheel', (e) => e.stopPropagation(), { passive: true });
        overlay.addEventListener('touchmove', (e) => e.stopPropagation(), { passive: true });

        phoneBody.appendChild(overlay);
        /* [R25-O8] 入栈：浮层一进 DOM 就占一层，Tab 只在它内部循环、Esc 只关它。
         *   为什么要显式入栈：这个浮层挂在 phone-body 上，而「当前 App 内容层」在它**下面** ——
         *   没有栈的话 Tab 会跑到被遮住的按钮上（这正是 R25-O8 要治的那条）。 */
        try { this._focusLayers?.open?.('image-viewer', overlay); } catch (_e) { /* 入栈失败不影响浮层 */ }
    }

    _buildImageViewerDownloadName(rawName = 'phone-image') {
        const base = String(rawName || 'phone-image')
            .trim()
            .replace(/[\\/:*?"<>|]+/g, '_')
            .replace(/\s+/g, '_')
            .slice(0, 80) || 'phone-image';
        return /\.(?:png|jpe?g|webp|gif)$/i.test(base) ? base : `${base}.png`;
    }

    async _downloadImageFromViewer(imageUrl, filename) {
        const safeUrl = String(imageUrl || '').trim();
        if (!safeUrl) return;
        let objectUrl = '';
        try {
            let href = safeUrl;
            if (!safeUrl.startsWith('data:image/')) {
                const response = await fetch(safeUrl, { credentials: 'include', cache: 'no-store' });
                if (!response.ok) throw new Error(`HTTP ${response.status}`);
                const blob = await response.blob();
                objectUrl = URL.createObjectURL(blob);
                href = objectUrl;
            }

            const link = document.createElement('a');
            link.href = href;
            link.download = filename;
            link.rel = 'noopener';
            document.body.appendChild(link);
            link.click();
            link.remove();
            this.showNotification?.('图片', '已触发下载', '⬇️');
        } catch (err) {
            console.warn('[PhoneShell] 图片下载失败，已尝试打开原图:', err);
            window.open(safeUrl, '_blank', 'noopener');
            this.showNotification?.('图片', '浏览器不支持直接下载，已打开原图', 'ℹ️');
        } finally {
            if (objectUrl) {
                setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
            }
        }
    }
    
    _syncChromeThemeForView(viewId = '', html = '') {
        const panel = this.container?.querySelector?.('.phone-body-panel') || document.querySelector('.phone-body-panel');
        if (!panel) return;

        panel.classList.remove('phone-body-panel-honey', 'phone-body-panel-games', 'phone-body-panel-wangxiang');

        const safeViewId = String(viewId || '');
        const safeHtml = String(html || '');
        if (safeViewId.startsWith('honey-') || /\bhoney-app\b/.test(safeHtml)) {
            panel.classList.add('phone-body-panel-honey');
            return;
        }
        if (safeViewId.startsWith('games-') || /\bgames-app\b/.test(safeHtml)) {
            panel.classList.add('phone-body-panel-games');
            return;
        }
        if (safeViewId.startsWith('wangxiang-') || /\bwangxiang-app\b/.test(safeHtml)) {
            panel.classList.add('phone-body-panel-wangxiang');
        }
    }

    _scopePhoneFormControls(root) {
        if (!root) return;
        root.querySelectorAll?.('.toggle-switch, .honey-toggle-switch, .phone-call-toggle, .st-phone-toggle-switch').forEach((el) => {
            el.classList.add('st-phone-toggle-switch');
            el.querySelectorAll?.('input[type="checkbox"]').forEach((input) => {
                input.classList.add('st-phone-toggle-input');
            });
        });
        root.querySelectorAll?.('.toggle-slider, .honey-toggle-slider, .phone-call-toggle-slider, .st-phone-toggle-slider').forEach((el) => {
            el.classList.add('st-phone-toggle-slider');
        });
    }

    /* ============================================================
     * 建栈 / 取图层宿主（唯一实现）
     * ------------------------------------------------------------
     * 为什么抽出来（真浏览器实测抓到的真缺陷，不是整洁性偏好）：
     *   v3.61.0 把 setContent 自己的「覆盖 screen.innerHTML」改成了「逐件补齐」，
     *   但它只修了**自己**这一条路径—— 全仓另有 18 个 App 的 render() 直接
     *   把内容写进 `phoneShell.screen`（实例： `this.view.render(this.phoneShell.screen)`），
     *   而那些 view 的 `_draw()` 写的是 `this.container.innerHTML = html` ⇒
     *   **一次点击就把 `.phone-screen` 的子节点整体换掉**：
     *     栈、返回键、小白条全没，且栈没了之后**再也回不来**
     *     （setContent 会以为自己是首帧而重建一份空栈，但旧图层已随 screen 一起被消灭）。
     *   真浏览器逐开 82 入口实测：18 个入口毁掉外壳（playbook / achievement / xhs / tieba /
     *   health / memory / graph / peek / bilibili / theater / place / cheat / dirtytalk / wallet /
     *   profile / plotline / chars / asset），且后续回键全部失灵。
     *
     * 为什么不把它们全改成 setContent：
     *   那 18 个 view 的内部重绘写的是 `this.container.innerHTML`（容器就是图层），
     *   而 setContent 会把传入的 html 字符串**整体重写进图层**（并以
     *   `data-raw-html` 做指纹去重）—— 与那些 view 的自重绘形成**两个真源**，
     *   且需要把它们的内部重绘全部改成调 setContent（面大、易漏）。
     *   而「把宿主从 screen 换成图层」是同一件事的最小动作：
     *   图层本就是那些 view 应该写的地方（它们只是拿错了祖先节点），
     *   且 view 内部的 `container.querySelector` / `_draw` 一字不用改。
     *
     * 为什么要幂等降级：
     *   单元测试用模拟 shell（`{ screen }`，无栈、无 setContent）直接 new 这些 App
     *   并断言它们渲染出主体。若取不到栈就丢弃渲染，那些套件会从「验证行为」
     *   退化成「验证我不会渲染」。故实现层允许回退到 screen，
     *   但**回退路径必须可观测**：只要真壳在场（有 screen）就一律走图层，
     *   不会出现「真壳在场但走了回退」这种模棱两可。
     *   真壳路径的守卫在浏览器层：「逐开 82 入口后外壳仍完整」。
     * ============================================================ */
    /** 建栈（缺哪件补哪件，绝不触碰 screen 里已有的兄弟节点）。
     *   子节点顺序不影响视觉（两者都是 absolute 定位，back-button 走 z-index:40）。
     *   建栈后需要它的路径有两条：setContent（正常渲染）与 layerHost（给直接写宿主的 view 取图层）。 */
    _ensureViewStack() {
        if (!this.screen) return null;
        if (!this.screen.querySelector('.view-stack-container')) {
            const stackEl = document.createElement('div');
            stackEl.className = 'view-stack-container';
            stackEl.style.cssText = 'position:relative;width:100%;height:100%;';
            this.screen.appendChild(stackEl);
            if (!this.screen.querySelector('.phone-home-indicator')) {
                const indicatorEl = document.createElement('div');
                indicatorEl.className = 'phone-home-indicator';
                this.screen.appendChild(indicatorEl);
            }
            this.bindHomeIndicator();
        }
        return this.screen.querySelector('.view-stack-container');
    }
    /** 取某个图层的宿主节点（供 App 把内容写进图层而非 .phone-screen）。
     *   @param viewId  图层名（同 setContent 的 viewId）
     *   @param create  缺失时是否创建（默认 true）
     *   返回：图层元素；无栈且无 screen 时返回 null（调用方回退）。 */
    layerHost(viewId, { create = true } = {}) {
        const stack = this._ensureViewStack();
        if (!stack) return null;
        const id = String(viewId || '').trim();
        if (!id) return null;
        let layer = stack.querySelector(`[data-view-id="${id}"]`);
        if (!layer) {
            if (!create) return null;
            layer = document.createElement('div');
            layer.setAttribute('data-view-id', id);
            /* [v4.87.0] 底板按 App 的**字色倾向**铺深/浅两档，不再一律透明也不再一律白。
             *   修前：`background: transparent` ⇒ 整个应用层透出桌面壁纸、状态栏时钟与电量
             *   （真机实测截图「约会大作战」整页透底）。
             *   修法：home 图层保持透明（桌面自己要显示壁纸），其余图层铺实底。 */
            const surface = (normalizeSurfaceAppId(id) === 'home') ? 'transparent' : appSurfaceColor(id);
            layer.style.cssText = 'position:absolute;top:0;left:0;width:100%;height:100%;'
                + `background:${surface};overflow:hidden;border-radius:inherit;`;
            layer.setAttribute('data-app-surface', normalizeSurfaceAppId(id) === 'home' ? 'home' : appSurface(id));
            stack.appendChild(layer);
        }
        /* 登记为当前层：否则这个图层不会被置顶（返回键不出现），且下一次 setContent
         *   的 GC 会因它不在 viewHistory 里而把它删掉。这里走的是与 setContent
         *   完全同一条实现（_applyViewLayerState）。 */
        this._applyViewLayerState(id);
        return layer;
    }
    /** 将某个图层登记为「当前层」：维护历史栈、Z-index/堆叠、孤儿图层回收、返回键可见性。
     *   这四件事原本只在 setContent 里做（第 2/6/7 步）；抽出来是因为
     *   「直接写图层宿主」的 App 也必须走同一套—— 否则它们写进去的图层不会被置顶（返回键不出现），
     *   且会在下一次 setContent 的 GC 里被当成孤儿删掉。 */
    _applyViewLayerState(viewId) {
        /* [v4.87.0] 视图状态版本号自增：**只**用于回答「这次返回有没有 App 接住」。
         *   任何一次真正的换页/建层都会走到这里（setContent 与 layerHost 共用），
         *   故它是比「图层 transform 还偏不偏」可靠得多的判据（详见
         *   `_dispatchSwipeBackWithFallback` 头注里记的那两个真机缺陷）。 */
        this._viewStateVersion = (Number(this._viewStateVersion) || 0) + 1;
        if (viewId === 'home') this.viewHistory = [];
        const existingIndex = this.viewHistory.findIndex(v => v.id === viewId);
        if (existingIndex !== -1) {
            this.viewHistory.splice(existingIndex + 1); // 后退：弹出顶部多余页面
        } else {
            this.viewHistory.push({ id: viewId }); // 前进：压入新页面
        }
        const stack = this.screen?.querySelector?.('.view-stack-container');
        if (stack) {
            const allViews = stack.querySelectorAll('[data-view-id]');
            allViews.forEach(v => {
                const id = v.getAttribute('data-view-id');
                const historyIndex = this.viewHistory.findIndex(item => item.id === id);
                if (id === viewId) {
                    v.className = 'phone-view-layer phone-view-current';
                    v.style.display = 'block';
                    v.style.zIndex = '10';
                    v.style.boxShadow = '-5px 0 20px rgba(0,0,0,0.15)';
                    v.style.transform = 'translate3d(0,0,0)';
                    v.style.transition = 'none';
                    v.style.opacity = '1';
                } else if (historyIndex === this.viewHistory.length - 2) {
                    v.className = 'phone-view-layer phone-view-prev';
                    v.style.display = 'block';
                    v.style.zIndex = '5';
                    v.style.boxShadow = 'none';
                    v.style.transform = 'translate3d(0,0,0)';
                    v.style.transition = 'none';
                    v.style.opacity = '1';
                } else {
                    v.className = 'phone-view-layer';
                    v.style.display = 'none';
                }
            });
            allViews.forEach(v => {
                const id = v.getAttribute('data-view-id');
                // [v4.127.0 · R15-O1] 桌面多任务栈与原位悬浮：保留已打开 App 的 DOM 图层，禁止暴力销毁
                if (!this.viewHistory.find(item => item.id === id)) {
                    if (id && id.startsWith('view-') && id !== 'view-home') {
                        v.className = 'phone-view-layer phone-view-suspended';
                        v.style.display = 'none';
                        v.style.zIndex = '1';
                        // 记录后台挂起时刻
                        v.dataset.suspendedAt = String(Date.now());
                    } else {
                        v.remove();
                    }
                }
            });
        }
        window.VirtualPhone?.refreshGlobalTextColorStyle?.();
        window.VirtualPhone?.refreshGlobalFontScale?.();
        // [v3.56.0] 视图切换后同步返回键可见性（栈刚被改过，这里是唯一收口点）。
        this.syncBackButtonVisibility();
    }
    /* ============================================================
     * 当前 App / 内容宿主（唯一实现）
     * ------------------------------------------------------------
     * 为什么存在（真浏览器逐开 82 入口实测抓到的真缺陷）：
     *   全仓 **43 个 App 的 view** 写的是
     *     `const container = this.shell?.getContentContainer?.();`
     *     `if (!container) return;`
     *   而 `getContentContainer` 在本仓**根本没有定义**（全仓 grep 只命中 43 处调用点、零处定义）。
     *   于是那 43 个 App 点开后**什么都不渲染**：不报错、不崩溃、图层不出现，
     *   用户看到的是一个**点了没反应的图标**—— 正是本仓最贵的缺陷形态（静默失效）。
     *   为什么不把 43 处调用改成别的写法：那会产生 43 份各自取宿主的逻辑（必然漂移）；
     *   而「缺一个已被 43 处引用的方法」正好是一个单点：它本就是大家已经约定好的接口。
     *
     * 返回什么：**当前 App 的真图层**（而不是 `.phone-screen`）。
     *   回退顺序：① 当前 App 图层（创建）→ ② 已有的 `.phone-view-current`
     *   → ③ `screen`（无壳的单元测试场景）。
     *   ② 是为了让「已有当前层」的路径（例如已经走 setContent 渲染过的 App）
     *   不被新建一个空层抢走渲染位。
     * ============================================================ */
    /** 取当前多任务栈中处于后台挂起状态的 App 列表 */
    getSuspendedAppList() {
        const stack = this.screen?.querySelector?.('.view-stack-container');
        if (!stack) return [];
        const suspended = stack.querySelectorAll('.phone-view-suspended');
        return Array.from(suspended).map(el => ({
            viewId: el.getAttribute('data-view-id') || '',
            suspendedAt: Number(el.dataset.suspendedAt) || 0,
            hasContent: el.children.length > 0,
            /* [P3-6] 真实内容节点数：多任务卡上「有没有内容」不再靠猜。 */
            nodes: el.children.length
        }));
    }

    /**
     * [v4.129.0 · R15-O3] 调起跨 App 媒体分享中枢
     * @param {Object} payload { text, mediaUrl, mediaUrls, title, targetContactId, visibility }
     * @returns {Promise<Object>}
     */
    async openShareSheet(payload) {
        if (!this._shareSheet) {
            const { ShareSheet } = await import('./share-sheet.js');
            this._shareSheet = new ShareSheet({ phone: this });
        }
        return this._shareSheet;
    }

    /** 告诉壳「现在在哪个 App 里」（index.js 的 phone:openApp 咽喉点调）。
     *   不做其他任何事：历史栈 / Z-index / 回键都归 setContent（唯一收口点）。 */
    /** [P3-5] 把灵动岛三型活动同步到真源（幂等；随路由变更调用）。 */
    _syncIslandActivities() {
        if (!this.island) return null;
        const host = (typeof window !== 'undefined') ? (window.VirtualPhone || null) : null;
        const report = syncIslandActivities(this.island, host);
        /* 句柄数一并记进读数：泄漏（每秒一次）在这里就是一行可见的数字，而不是看不见的定时器。 */
        if (report) report.handles = this.island.handleCount();
        this._lastIslandSync = report;
        return this._lastIslandSync;
    }

    setCurrentApp(appId) {
        this.currentApp = (appId === undefined || appId === null) ? null : String(appId);
        /* [UI 刷新 v4] 把当前 App id 印到手机根节点上：让 rp-refresh-v4.css 能按 App
         *   取品牌色（--rf-accent）而不得不用 102 份选择器。不控制渲染、不改历史栈。 */
        try {
            const els = ['phone-panel', 'phone-floating-entry-root', 'phone-sms-popup-root']
                .map((id) => document.getElementById(id)).filter(Boolean);
            for (const el of els) {
                if (this.currentApp) el.setAttribute('data-app-id', this.currentApp);
                else el.removeAttribute('data-app-id');
            }
        } catch (_e) { /* 非致命：无 DOM 时仅不染色 */ }
        try { this.island?.showApp?.(this.currentApp); } catch (_e) { /* [v4.218.0] 岛只是展示面，失败不影响路由 */ }
        /* [P3-5] 岛上的三型活动（计时 / 进度 / 来电）每次路由变更都从真源重新同步一次：
         *   该开的开、源没了的型在这里被**真回收**（清掉每秒句柄），不留残影。 */
        try { this._syncIslandActivities(); } catch (_e) { /* 岛只是展示面，失败不影响路由 */ }
    }
    /** 当前 App 的内容宿主（供 view 写入）。无壳 / 无栈时返回 null（调用方自行退化）。 */
    getContentContainer() {
        if (!this.screen) return null;
        if (this.currentApp) {
            const host = this.layerHost('view-' + this.currentApp);
            if (host) return host;
        }
        const cur = this.screen.querySelector?.('.view-stack-container .phone-view-current');
        if (cur) return cur;
        return this.screen;
    }
    setContent(html, viewId = null, opts = null) {
        if (!this.screen) return;
        this.syncHomeLayoutChromeClass();

        // 1. 自动推断 viewId
        if (!viewId) {
            if (/class=["'][^"']*\bhome-screen\b/i.test(html)) viewId = 'home';
            else if (/class=["'][^"']*\bsettings-app\b/i.test(html)) viewId = 'settings';
            else {
                const titleMatch = html.match(/class="wechat-header-title"[^>]*>([\s\S]*?)<\/div>/i);
                viewId = titleMatch ? 'view-' + titleMatch[1].replace(/<[^>]+>/g, '').trim() : 'view-' + Math.random().toString(36).substr(2, 5);
            }
        }
        this._syncChromeThemeForView(viewId, html);

        // 2. 维护历史栈（唯一实现，见 _applyViewLayerState）
        this._applyViewLayerState(viewId);
        const stack = this.screen.querySelector('.view-stack-container');
        // 3. 获取或创建目标图层（与 layerHost 同一条建层实现）
        const targetView = this.layerHost(viewId, { create: true });
        if (!targetView) return;
        /* [R30 · 第 25 组·加载占位层不是一页] 见 `_isTransientLayer` 的头注。
         *   `opts.transient` 只在「加载中占位」这种**不是用户导航出来**的层上写。
         *   同 id 再用普通方式渲染时把标记摘掉 —— 层一旦变成真页面就不再被跳过。 */
        try {
            if (opts && opts.transient) targetView.setAttribute('data-transient', '1');
            else if (targetView.removeAttribute) targetView.removeAttribute('data-transient');
        } catch (_e) { /* 宿主无属性写入口时忽略：跳层保护少一层不影响其他判据 */ }

        // 5. 终极 DOM Diffing：比对原始字符串，避免浏览器序列化导致的误判！
        const normalize = (str) => str.replace(/diary-view-enter/g, '').replace(/diary-view-exit/g, '').trim();
        const prevRawHtml = targetView.getAttribute('data-raw-html') || '';

        // 只有内容真正改变时才替换 HTML，彻底消灭 Base64 图片的重绘闪烁！
        if (normalize(prevRawHtml) !== normalize(html)) {
            targetView.innerHTML = html;
            // 存下原始生成的 HTML 字符串，作为指纹
            targetView.setAttribute('data-raw-html', html);
        }
        this._scopePhoneFormControls(targetView);

        // 6. 图层 Z-index / GC / 回键同步（唯一实现，见 _applyViewLayerState）
        window.VirtualPhone?.refreshGlobalTextColorStyle?.();
        window.VirtualPhone?.refreshGlobalFontScale?.();
        // [v3.56.0] 视图切换后同步返回键可见性（栈刚被改过，这里是唯一收口点）。
        this.syncBackButtonVisibility();
    }

    syncHomeLayoutChromeClass() {
        if (!this.container) return;
        const layout = String(window.VirtualPhone?.storage?.get?.('phone-home-layout') || 'icons');
        this.container.classList.toggle('phone-card-home-layout', layout === 'cards');
    }

    // 🔥 绑定 Home 指示器点击事件
    bindHomeIndicator() {
        const homeIndicator = this.screen?.querySelector('.phone-home-indicator');
        if (homeIndicator) {
            homeIndicator.style.cursor = 'pointer';
            homeIndicator.addEventListener('click', () => {
                if (this.isAtHomeScreen()) {
                    // 关闭抽屉
                    const drawerIcon = document.getElementById('phoneDrawerIcon');
                    const drawerPanel = document.getElementById('phone-panel');
                    if (drawerIcon && drawerPanel) {
                        drawerPanel.classList.remove('openDrawer', 'phone-panel-open', 'drawer-content', 'fillRight');
                        drawerPanel.classList.add('phone-panel-hidden');
                        drawerPanel.style.cssText = 'display:none !important; visibility:hidden !important; opacity:0 !important; pointer-events:none !important; position:absolute !important; width:0 !important; height:0 !important; overflow:hidden !important;';
                        window.dispatchEvent(new CustomEvent('phone:panelVisibility', { detail: { open: false } }));
                    }
                } else {
                    this.goHome();
                }
            });
        }
    }
    
    showNotification(title, message, icon = '📱', meta = {}) {
        if (!this.container) return;

        // 提取发件人标识用于防刷屏
        const safeMeta = (meta && typeof meta === 'object') ? meta : {};
        const senderMatch = String(message || '').match(/^(.+?)\s*给你发了/);
        const senderKey = String(safeMeta.senderKey || (senderMatch ? senderMatch[1] : title));

        // 防刷屏1：如果队列中已经在等候这个人的通知，只更新文字内容
        const existingInQueue = this.notificationQueue.find(n => n.senderKey === senderKey);
        if (existingInQueue) {
            existingInQueue.message = message;
            existingInQueue.title = title;
            existingInQueue.meta = safeMeta;
            return;
        }

        // 防刷屏2：如果当前屏幕上正好在显示这个人的通知，直接热更新文字
        if (this.isShowingNotification && this.currentNotificationData?.senderKey === senderKey) {
            const targetContainer = this.container.querySelector('.phone-body-panel') || this.container;
            const currentTitleEl = targetContainer.querySelector('.phone-notification .notification-title');
            const currentMsgEl = targetContainer.querySelector('.phone-notification .notification-message');
            const currentTimeEl = targetContainer.querySelector('.phone-notification .notification-time');
            if (currentTitleEl) {
                currentTitleEl.textContent = String(safeMeta.name || title || '');
            }
            if (currentMsgEl) {
                currentMsgEl.textContent = String(safeMeta.content || message || '');
            }
            if (currentTimeEl) {
                currentTimeEl.textContent = String(safeMeta.timeText || '刚刚');
            }
            return;
        }

        // 推入队列并尝试处理
        this.notificationQueue.push({ title, message, icon, senderKey, meta: safeMeta });
        this.processNotificationQueue();
    }

    processNotificationQueue() {
        if (this.isShowingNotification || this.notificationQueue.length === 0) return;

        this.isShowingNotification = true;
        const data = this.notificationQueue.shift();
        this.currentNotificationData = data;

        // 将 emoji 图标映射为 FontAwesome 图标
        const iconMap = {
            '📱': 'fa-solid fa-mobile-screen',
            '💬': 'fa-solid fa-comment',
            '✅': 'fa-solid fa-check',
            '❌': 'fa-solid fa-xmark',
            '⚠️': 'fa-solid fa-triangle-exclamation',
            '🎵': 'fa-solid fa-music',
            '🌐': 'fa-solid fa-globe',
            '🚧': 'fa-solid fa-wrench',
            '📞': 'fa-solid fa-phone',
            '📵': 'fa-solid fa-phone-slash',
            '📹': 'fa-solid fa-video',
            '⏳': 'fa-solid fa-hourglass-half',
            '🔄': 'fa-solid fa-rotate',
            '📋': 'fa-solid fa-clipboard',
            '🏷️': 'fa-solid fa-tag',
            '📰': 'fa-solid fa-newspaper',
            '📍': 'fa-solid fa-location-dot',
            '🧧': 'fa-solid fa-envelope',
            '🗑️': 'fa-solid fa-trash',
        };
        const faClass = iconMap[data.icon] || 'fa-solid fa-bell';
        const iconHTML = `<i class="${faClass}"></i>`;
        const meta = data.meta || {};
        const useRichLayout = !!(meta.avatar || meta.avatarText || meta.name || meta.content || meta.timeText);

        const notification = document.createElement('div');
        notification.className = `phone-notification${useRichLayout ? ' phone-notification-rich' : ''}`;

        if (useRichLayout) {
            const isLikelyImagePath = (value) => /^(https?:\/\/|data:image\/|\/)/i.test(String(value || '').trim());

            const avatarEl = document.createElement('div');
            avatarEl.className = 'notification-avatar';
            if (meta.avatarBg) avatarEl.style.background = String(meta.avatarBg);
            if (meta.avatarColor) avatarEl.style.color = String(meta.avatarColor);

            const avatarRaw = String(meta.avatar || '').trim();
            if (avatarRaw && isLikelyImagePath(avatarRaw)) {
                const img = document.createElement('img');
                img.onerror = () => {
                    img.remove();
                    if (avatarEl.querySelector('.notification-avatar-text')) return;
                    const avatarText = document.createElement('span');
                    avatarText.className = 'notification-avatar-text';
                    avatarText.textContent = String(meta.avatarText || (meta.isGroup ? Array.from(String(meta.name || '').trim())[0] || '群' : (data.icon === '📱' ? '微' : '👤')));
                    avatarEl.appendChild(avatarText);
                    window.VirtualPhone?.wechatApp?.handleWechatAvatarImageError?.(img, avatarRaw);
                };
                img.src = avatarRaw;
                img.alt = String(meta.name || 'avatar');
                avatarEl.appendChild(img);
            } else {
                const avatarText = document.createElement('span');
                avatarText.className = 'notification-avatar-text';
                avatarText.textContent = avatarRaw || String(meta.avatarText || (meta.isGroup ? Array.from(String(meta.name || '').trim())[0] || '群' : (data.icon === '📱' ? '微' : '👤')));
                avatarEl.appendChild(avatarText);
            }

            const contentEl = document.createElement('div');
            contentEl.className = 'notification-content';

            const headerEl = document.createElement('div');
            headerEl.className = 'notification-header';

            const titleEl = document.createElement('div');
            titleEl.className = 'notification-title';
            titleEl.textContent = String(meta.name || data.title || '');

            const timeEl = document.createElement('div');
            timeEl.className = 'notification-time';
            timeEl.textContent = String(meta.timeText || '刚刚');

            const messageEl = document.createElement('div');
            messageEl.className = 'notification-message';
            messageEl.textContent = String(meta.content || data.message || '');

            headerEl.appendChild(titleEl);
            headerEl.appendChild(timeEl);
            contentEl.appendChild(headerEl);
            contentEl.appendChild(messageEl);
            notification.appendChild(avatarEl);
            notification.appendChild(contentEl);
        } else {
            notification.innerHTML = `
                <div class="notification-icon">${iconHTML}</div>
                <div class="notification-content">
                    <div class="notification-title">${data.title}</div>
                    <div class="notification-message">${data.message}</div>
                </div>
            `;
        }

        const phoneBody = this.container.querySelector('.phone-body-panel');
        const targetContainer = phoneBody || this.container;
        targetContainer.appendChild(notification);

        // [v2.17.0] 横幅交互：点击直达目标 App（真机语义）。
        //   appId 解析顺序：显式 meta.appId → senderKey/图标推断（复用落账层推断器）→ '__sys__'（仅收起）。
        //   点击即收起并复位队列状态，让下一条立即可弹（不必干等满 4 秒）。
        let _bannerDone = false;
        const dismissBanner = (viaUser = true) => {
            if (_bannerDone) return;
            _bannerDone = true;
            if (viaUser) {
                try {
                    const appId = String(data.meta?.appId || '') ||
                        String(window.VirtualPhone?.notificationLog?._guessAppId?.(data.senderKey || '', data.icon) || '__sys__');
                    if (typeof this.onBannerDismiss === 'function') {
                        try { this.onBannerDismiss(data); } catch (_e) { /* 忽略 */ }
                    }
                    if (appId && appId !== '__sys__' && typeof this.onBannerAction === 'function') {
                        try { this.onBannerAction(appId, data); } catch (_e) { /* 忽略 */ }
                    }
                } catch (_e) { /* 忽略 */ }
            }
            notification.classList.add('fade-out');
            setTimeout(() => {
                notification.remove();
                this.isShowingNotification = false;
                this.currentNotificationData = null;
                // 继续处理队列中的下一个通知
                this.processNotificationQueue();
            }, 300);
        };
        notification.classList.add('phone-notification-tappable');
        notification.addEventListener('click', () => dismissBanner(true));
        // [v2.17.0] 超时收起复用 dismissBanner(false)：不算用户点击（不跳转/不标已读），
        //   但同样复位队列状态，杜绝「点过之后状态残留」与「超时/点击双路径」两份实现漂移。
        setTimeout(() => dismissBanner(false), 4000);
    }
}
