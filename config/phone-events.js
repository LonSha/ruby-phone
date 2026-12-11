/* ========================================================
 * phone-events.js — 跨模块事件契约单一真源 [v2.26.0]
 * --------------------------------------------------------
 * 动机（v2.25 的延伸）：v2.25 修掉的是「已注册监听器没解绑」，
 *   但整个跨模块通信层仍建立在 **16 个手写事件名字符串** 上。实测：
 *   29 处 addEventListener(手机事件) + 83 处 dispatchEvent(CustomEvent(手机事件))
 *   （散布在 42 个文件）各自拼写字面量，
 *   没有任何编译期/测试期约束。一处打错（如 panelVisiblity）不会
 *   报错，只会静默失联——这是 v2.25 那类「结构上可能出错」的根。
 *
 * 本模块是**权威声明**：事件名、语义类别、发布者、订阅者一次说清。
 *   由 tests/system-v226.test.mjs 双向对账锁定：
 *     ① 全仓出现的任何手机事件字面量必须能映射到本契约（防漂移）；
 *     ② 本契约登记的每个事件必须至少有一处真实使用（防孤儿/死契约）。
 *
 * 取舍（刻意为之，勿"顺手优化"）：
 *   不做全仓 40 文件的机械字面量替换 —— 那会产生巨大 diff 与真实的
 *   破坏风险，却不增加任何约束力（对账测试直接扫字面量，用常量或用
 *   字符串同样被覆盖）。新代码应引用 PHONE_EVENTS；
 *   高频/本轮改动过的模块（album / calendar / phone-shell）已切换。
 * ======================================================== */

/** 事件语义类别（用于文档与诊断分组） */
export const PHONE_EVENT_KINDS = Object.freeze({
    NAVIGATION: 'navigation',      // 导航手势：影响界面栈
    DATA: 'data',                  // 数据变更：订阅方需重取/重绘
    LIFECYCLE: 'lifecycle',        // 宿主生命周期：面板显隐、清理、时间推进
    COMMUNICATION: 'communication' // 对外动作：发消息给聊天、来电等
});

/**
 * 事件名权威表。键为 SCREAMING_SNAKE（供代码引用），值为实际派发字符串。
 * 新增事件的唯一正确姿势：先在此登记（并在 EVENTS 里补元数据），再使用。
 */
export const PHONE_EVENTS = Object.freeze({
    GO_HOME: 'phone:goHome',
    SWIPE_BACK: 'phone:swipeBack',
    OPEN_APP: 'phone:openApp',
    PANEL_VISIBILITY: 'phone:panelVisibility',
    UPDATE_GLOBAL_BADGE: 'phone:updateGlobalBadge',
    UPDATE_WALLPAPER: 'phone:updateWallpaper',
    UPDATE_APP_ICON: 'phone:updateAppIcon',
    UPDATE_CARD_LAYOUT_CSS: 'phone:updateCardLayoutCss',
    TIME_UPDATED: 'phone:timeUpdated',
    ALBUM_IMAGE_DELETED: 'phone:albumImageDeleted',
    SEND_TO_CHAT: 'phone:sendToChat',
    FLOATING_ENTRY_SETTINGS_CHANGED: 'phone:floatingEntrySettingsChanged',
    INCOMING_CALL: 'phone:incomingCall',
    CLEAR_CURRENT_DATA: 'phone:clearCurrentData',
    CLEAR_ALL_DATA: 'phone:clearAllData',
    // [R28-O6 · 拆除桌面宠物] 原 PET_STATECHANGE（值 `phone:` + `pet-statechange`）已随
    //   phone/pet-controller.js 一并移除：那是宠物状态机（Idle/PhoneEnter/…）的广播口，
    //   派发方删掉之后它就是一条**永不派发**的契约项。留着只会让「契约表」里有一条
    //   谁也发不出来的事件，且 event-subscribers 对账会一直把它记成「emit>0 且 on=0」。
    //   ★ 这里刻意**不把旧字面量整串写出来**：tests/system-v226.test.mjs 的「对账①」
    //   用 `/phone:[A-Za-z0-9_-]+/g` 扫全仓（含注释），写成整串就会被判成「契约外漂移」。
    //   想追溯旧名看 git log 的 pet-controller.js 删除提交，不要靠这行注释。
    // [v3.79.0] 动效闸门的恢复信号：后台降频的消费方用它触发「现取」，
    //   避免恢复瞬间每个消费方各跑一次全量重算（合成器管攒下的，本信号管现取）。
    MOTION_RESUME: 'phone:motionResume',
    // [v4.29.0] 由双向对账扫出（第二例）：R4-X4 的支线结局落卷凭据转交与
    //   R4-X6 的因果线追溯起点是两个**真派发**的对外事件，当时漏登本契约表。
    //   与 v2.26.0 的 PET_STATECHANGE 同形：有派发、无契约 ⇒ 打错一个字只会静默失联。
    //   成因同族：全量回归被禁期间没人跑到那条对账判据。
    // [v4.87.0] 外壳代退一层（_forceLayerBack）成功后派发。
    //   [v4.148.0 · R21-O9 事件审计实测修正] 此前注释声称「宿主（index.js）据此把
    //   currentApp 对齐到退到的那一层」—— 实测宿主从未监听本事件（emit 大于 0 且
    //   on 等于 0），那句自述与现实不符。修正后：同步由外壳自己在退层时
    //   setCurrentApp 完成（谁动图层谁同步）；本事件保留为对外遥测，
    //   仓内零订阅是有意为之，理由记在事件审计台账里。
    VIEW_BACK: 'phone:viewBack',
    CANON_ADOPT: 'phone:canonAdopt',
    CAUSAL_SOURCE: 'phone:causalSource',
    // [v4.29.0 · R4-X7] 群聊投票的**确认转交**：本仓只把「哪一份活动、谁参加」
    //   原样交给约定 owner（日历），自己零写盘 —— 表决不直接变成承诺。
    GROUP_VOTE_CONFIRM: 'phone:groupVoteConfirm',
    // [v4.124.0 · R14-X2] 多人邀约的**时段确认转交**：detail 带
    //   {gatherId,title,slotId,slotLabel,slotAt,round,scheduleKey,replayed,going,
    //    participants[],chatRefs[]}。★ 本事件不建日程 —— 建不建、建在哪天是
    //   约定 owner（日历）的事；本仓只把「定的是哪个时段、按什么幂等键」端点出去。
    GATHERING_CONFIRM: 'phone:gatheringConfirm',
    /* [v18 · 生命周期引擎契约补登记] 下面四个是拓展计划里**长期在派发、但一直没登记**
     *   的事件（生命周期引擎接线时才暴露出这件事）。由 system-v226 的对账①抓出：
     *   「契约外: [phone:lock, phone:privacyRisk, phone:screenFlipDown, phone:unlock]」。
     *   这正是本文件开头说的那类病灶 —— 打错一个字只会静默失联，没人发现。 */
    LOCK: 'phone:lock',
    UNLOCK: 'phone:unlock',
    SCREEN_FLIP_DOWN: 'phone:screenFlipDown',
    PRIVACY_RISK: 'phone:privacyRisk'
});

/**
 * 事件元数据：语义说明 + 类别 + 默认目标对象。
 * target 指明该事件应挂在哪个长期存活对象上 —— window 与 document
 * 都是跨会话存活的，因此其监听器必须可解绑（见 v2.25 / runtime-lifecycle）；
 * 'element' 表示挂在随节点一同消失的元素上，监听器随节点回收，不需登记。
 */
export const PHONE_EVENT_CONTRACT = Object.freeze({
    [PHONE_EVENTS.GO_HOME]: {
        kind: PHONE_EVENT_KINDS.NAVIGATION, target: 'window',
        note: '回到桌面：各 App 收起子页/预览。全仓最高频事件。'
    },
    [PHONE_EVENTS.SWIPE_BACK]: {
        kind: PHONE_EVENT_KINDS.NAVIGATION, target: 'window',
        note: '右滑返回：detail 携手势信息，App 经 handleSwipeBack(e) 消费。'
    },
    [PHONE_EVENTS.OPEN_APP]: {
        kind: PHONE_EVENT_KINDS.NAVIGATION, target: 'window',
        note: '打开指定 App：detail.appId 由 index.js 的路由分支消费。'
    },
    [PHONE_EVENTS.PANEL_VISIBILITY]: {
        kind: PHONE_EVENT_KINDS.LIFECYCLE, target: 'window',
        note: '手机面板显隐：detail.open 为布尔。关闭时各视图应暂停播放/预览。'
    },
    [PHONE_EVENTS.UPDATE_GLOBAL_BADGE]: {
        kind: PHONE_EVENT_KINDS.DATA, target: 'window',
        note: '全局角标重算：桌面图标与悬浮入口的未读数汇聚点。'
    },
    [PHONE_EVENTS.UPDATE_WALLPAPER]: {
        kind: PHONE_EVENT_KINDS.DATA, target: 'window',
        note: '壁纸变更：相册设为壁纸后通知桌面/锁屏刷新。'
    },
    [PHONE_EVENTS.UPDATE_APP_ICON]: {
        kind: PHONE_EVENT_KINDS.DATA, target: 'window',
        note: 'App 图标自定义变更后刷新桌面。'
    },
    [PHONE_EVENTS.UPDATE_CARD_LAYOUT_CSS]: {
        kind: PHONE_EVENT_KINDS.DATA, target: 'window',
        note: '卡片布局自定义 CSS 热更新。'
    },
    [PHONE_EVENTS.TIME_UPDATED]: {
        kind: PHONE_EVENT_KINDS.LIFECYCLE, target: 'window',
        note: '剧情时间推进：time-manager 广播，状态栏/日历/心跳类消费。'
    },
    [PHONE_EVENTS.ALBUM_IMAGE_DELETED]: {
        kind: PHONE_EVENT_KINDS.DATA, target: 'window',
        note: '相册图片删除：壁纸等引用方需自检失效。'
    },
    [PHONE_EVENTS.SEND_TO_CHAT]: {
        kind: PHONE_EVENT_KINDS.COMMUNICATION, target: 'window',
        note: '把 App 内文本投递进聊天输入框。'
    },
    [PHONE_EVENTS.FLOATING_ENTRY_SETTINGS_CHANGED]: {
        kind: PHONE_EVENT_KINDS.LIFECYCLE, target: 'window',
        note: '悬浮入口设置变更：floating-entry 重定位/重样式。'
    },
    [PHONE_EVENTS.INCOMING_CALL]: {
        kind: PHONE_EVENT_KINDS.COMMUNICATION, target: 'window',
        note: '来电演出：电话 App 与通知层消费。'
    },
    [PHONE_EVENTS.CLEAR_CURRENT_DATA]: {
        kind: PHONE_EVENT_KINDS.LIFECYCLE, target: 'window',
        note: '清空当前会话数据：各 App 需清缓存并按需 destroy（v2.25 站点）。'
    },
    [PHONE_EVENTS.CLEAR_ALL_DATA]: {
        kind: PHONE_EVENT_KINDS.LIFECYCLE, target: 'window',
        note: '清空全部数据：同上，但跨会话全量重置。'
    },
    [PHONE_EVENTS.MOTION_RESUME]: {
        kind: PHONE_EVENT_KINDS.LIFECYCLE, target: 'window',
        note: '动效闸门恢复：detail 带 {active,reason,panelOpen,docVisible,flushed}。'
    },
    [PHONE_EVENTS.CANON_ADOPT]: {
        kind: PHONE_EVENT_KINDS.COMMUNICATION, target: 'window',
        note: '支线结局落卷凭据转交（v4.28.0 · R4-X4）：detail 带 '
            + '{adoptionId,packId,volumeId}。手机侧零写盘，落卷与撤销归上游 owner —— '
            + '本事件只是把上游给的凭据原样递出去。'
    },
    [PHONE_EVENTS.CAUSAL_SOURCE]: {
        kind: PHONE_EVENT_KINDS.COMMUNICATION, target: 'window',
        note: '因果线追溯起点（v4.27.0 · R4-X6）：detail 带 {ref,id}。'
            + '把「用户要追哪条线」转给宿主，本仓不替它确认因果。'
    },
    [PHONE_EVENTS.VIEW_BACK]: {
        kind: PHONE_EVENT_KINDS.NAVIGATION, target: 'window',
        note: '外壳代退一层成功（v4.87.0）：detail 带 {appId, from}，宿主消费。'
            + '仅在外壳替「没实现返回逻辑的 App」退层时派发；App 自行处理返回不派发。'
    },
    [PHONE_EVENTS.GROUP_VOTE_CONFIRM]: {
        kind: PHONE_EVENT_KINDS.COMMUNICATION, target: 'window',
        note: '群聊投票结果确认转交（v4.29.0 · R4-X7）：detail 带 '
            + '{activityId,optionId,round,participants[]}。★ 本事件**不产出承诺** —— '
            + '约定 owner（日历）拿到这份活动读数后由用户显式落笔，'
            + '手机侧一个字节都不写（writesNothing 恒 true）。'
    },
    [PHONE_EVENTS.GATHERING_CONFIRM]: {
        kind: PHONE_EVENT_KINDS.COMMUNICATION, target: 'window',
        note: '多人邀约的时段确认转交（v4.124.0 · R14-X2）：detail 带 '
            + '{gatherId,title,slotId,slotLabel,slotAt,round,scheduleKey,replayed,going,'
            + 'participants[],chatRefs[]}。★ 本事件**不建日程**：建不建、建在哪天是'
            + '约定 owner（日历）的事；`scheduleKey` 是幂等键，重复确认恒同键（不双建）。'
    },
    /* [v18] 锁屏四事件：派发方是 lock-screen.js 与壳层手势，
     *   消费方是生命周期引擎（动态岛/隐私罩）与域引擎（氛围壁纸）。
     *   detail 一律为对象（makePhoneEvent 保证），无字段时为空对象。 */
    [PHONE_EVENTS.LOCK]: {
        kind: PHONE_EVENT_KINDS.LIFECYCLE, target: 'window',
        note: '屏幕锁上：动态岛转未解锁态、有未读则上隐私罩、按时刻推导壁纸主题。'
    },
    [PHONE_EVENTS.UNLOCK]: {
        kind: PHONE_EVENT_KINDS.LIFECYCLE, target: 'window',
        note: '屏幕解锁：撤掉隐私罩（不撤会出现「已解锁但仍显示伪装时钟」）。'
    },
    [PHONE_EVENTS.SCREEN_FLIP_DOWN]: {
        kind: PHONE_EVENT_KINDS.LIFECYCLE, target: 'window',
        note: '手机反扣（屏幕朝下）：隐私罩升到最严档，遮蔽通知正文。'
    },
    [PHONE_EVENTS.PRIVACY_RISK]: {
        kind: PHONE_EVENT_KINDS.LIFECYCLE, target: 'window',
        note: '外部感知到窥视风险：detail.mode 指定遮蔽样式（默认 DISGUISE_CLOCK）。'
    },
});

/** 契约内全部事件名（已排序，供审计对账） */
export function listPhoneEventNames() {
    return Object.values(PHONE_EVENTS).sort();
}

/** 是否为已登记的手机事件名 */
export function isPhoneEventName(name) {
    return Object.values(PHONE_EVENTS).includes(String(name || ''));
}

/**
 * 事件名 → 契约元数据。未登记事件返回 null（不抛，供诊断/守卫使用）。
 */
export function phoneEventMeta(name) {
    return PHONE_EVENT_CONTRACT[String(name || '')] || null;
}

/**
 * 统一派发形态：detail 一律为对象（历史上有的派发传裸值，订阅方
 * 需 `typeof detail === 'object'` 兜底）。返回事件对象供调用方判 defaultPrevented。
 */
export function makePhoneEvent(name, detail = {}, opts = {}) {
    const payload = (detail && typeof detail === 'object' && !Array.isArray(detail))
        ? detail
        : { value: detail === undefined ? null : detail };
    // [v2.41.0] 派发即落账：让契约自带的事件名查询面（isPhoneEventName /
    //   phoneEventMeta / listPhoneEventNames / PHONE_EVENT_TARGETS）从只有测试引用
    //   变为**生产侧真消费** —— 此前它们四个全是「建了没人用」的死导出。
    //   落账本身回答一个测试答不了的问题：**运行时到底哪些契约事件真的在发**，
    //   以及「有没有人手写了一个没登记的 phone:未登记名」。
    _recordFire(String(name));
    return new CustomEvent(String(name), {
        bubbles: opts.bubbles !== false,
        cancelable: opts.cancelable === true,
        detail: payload
    });
}

/** 在当前长期存活对象上登记/派发（供生命周期守卫与诊断使用）。 */
export const PHONE_EVENT_TARGETS = Object.freeze(['window', 'document', 'element']);

/* ---------------- [v2.41.0] 派发落账与契约一致性自检 ----------------
 * 动机（本仓反复出现的病）：v2.26 建了 PHONE_EVENTS 契约表，但表里给的四个查询面
 *   （isPhoneEventName / phoneEventMeta / listPhoneEventNames / PHONE_EVENT_TARGETS）
 *   全仓只有测试引用 —— 契约的作用因此全靠「测试跑过了」保证，运行期无人问津。
 *   本段把它们接进一条真实消费链：makePhoneEvent 落账 → 报告读落账 + 用四个查询面
 *   判定 → index.js 诊断面展示。于是契约不再是只能看不能用的文档。
 *
 * 报告回答两个此前**不可见**的问题：
 *   ① 契约里哪些事件在运行时真的发过（未发的即「声明了但没人发」的静默项）；
 *   ② 有没有人派发了**未登记**的 phone:* 名（此前无任何运行时信号）。
 * 两向都只报告不抛：落账层异常绝不能影响派发本身（派发路径在 UI 热路径上）。
 */
const _fireLog = new Map();      // eventName -> count
const _unknownFires = new Map(); // 未登记的 eventName -> count

function _recordFire(name) {
    try {
        if (isPhoneEventName(name)) {
            _fireLog.set(name, (_fireLog.get(name) || 0) + 1);
        } else {
            _unknownFires.set(name, (_unknownFires.get(name) || 0) + 1);
        }
    } catch (_e) { /* 落账失败不得阻断派发 */ }
}

/**
 * 契约一致性运行时报告。
 * @returns {{contractSize:number, fired:Object, neverFired:string[], unknownFired:Object,
 *            unknownDomains:string[], targetDomains:string[], ok:boolean}}
 */
export function phoneEventFireReport() {
    const names = listPhoneEventNames();                                    // ← 消费 listPhoneEventNames
    const fired = {};
    const neverFired = [];
    for (const n of names) {
        const c = _fireLog.get(n) || 0;
        if (c > 0) fired[n] = c; else neverFired.push(n);
    }
    const unknownFired = {};
    for (const [n, c] of _unknownFires) unknownFired[n] = c;
    const unknownDomains = Object.keys(unknownFired).sort();
    return {
        contractSize: names.length,
        fired,
        neverFired,
        unknownFired,
        // 未登记事件名所属的域（取 phone: 之后一段）——便于定位是谁在私自扩大协议
        unknownDomains,
        // 合法目标域（消费 PHONE_EVENT_TARGETS；元数据里 target 越界即为契约腐坏）
        targetDomains: [...PHONE_EVENT_TARGETS],
        // 健康态定义：无未登记派发、且每个契约事件都至少有一个明确的合法目标域
        ok: unknownDomains.length === 0
            && names.every(n => PHONE_EVENT_TARGETS.includes((phoneEventMeta(n) || {}).target))
    };
}

/** 清空落账（测试/换会话用）。不影响派发能力。 */
export function resetPhoneEventFireLog() {
    _fireLog.clear();
    _unknownFires.clear();
}
