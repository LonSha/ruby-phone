/* ========================================================
 * config/tab-source.js — [v3.65.0 · 拓展计划 X1 第一切片] 页签真源快照（声明面）
 * --------------------------------------------------------
 * 【为什么需要这张表】
 *   任务入口要能说「这个入口会把用户送到曲库的歌词页」。这句话是一个**声明**，
 *   而声明的靶心在别的文件里（apps/<id>/<id>-app.js 的 setTab 夹取语句）。
 *   声明与靶心一旦漂移，用户点下去会落在**兜底页**上 —— 不报错、只错结果，
 *   正是本仓最贵的形态。
 *   故本表是「从 apps/** 真源码摘录的**快照**」，并由
 *   `tests/system-v3650_task_entry.test.mjs` 的 B 组**真读源码逐条核**：
 *   源码抽取结果与表逐 appId 比集合相等，漂移即红。
 *   ⇒ 本表不是第二真源，是**可被证伪的声明**。
 *
 * 【table 口径：登记「事实上可达的页签」，不是「setTab 收下的串」】
 *   这两者在本仓**不是一回事**，逐 shape 说明：
 *     · array   —— app 层 `const ok = [...]` 显式夹取。收下 = 可达（形同构）。
 *     · ifchain —— app 层 `if (s === 'a' || s === 'b')` 白名单。收下 = 可达。
 *     · view    —— app 层 `toStr(tab) || '<兜底>'` **不夹取**（收下任意串），
 *                  事实上能渲染出来的页签列在 **view 层的 tabs 数组**里。
 *                  故本条登记 view 层的数组（app 层会收下别的串但渲染等价于兜底页）。
 *     · single  —— app 层不夹取、view 层**没有任何 tab 分支**（单页 App）。
 *                  登记那个唯一的兜底页签；判据核「view 层不含第二个 tab 字面量」。
 *   ⇒ 分 shape 是必要的：把 view/single 混进 array 会让判据核错对象（核到不存在的数组）。
 *
 * 【刻意不做的事】
 *   · 不登记「setTab 收得下但渲染不出来」的串（那正是要做成红的东西）。
 *   · 不在这里 import 任何 App 模块（本表是数据，运行时不加载 App）。
 *   · 不把兜底页签当成白名单成员之外的东西隐藏起来 —— 每条都显式写在 tabs 里。
 * ======================================================== */
'use strict';

/** 本表的存在理由与可证伪方式（供读数展示与判据引用，避免同一句话说三遍）。 */
export const TAB_SOURCE_NOTE = 'apps/** 真源码的页签白名单快照；由 X1 判据 B 组真读源码逐条核，漂移即红。';

/**
 * 逐 App 页签真源。
 * @type {Readonly<Record<string, {tabs: readonly string[], file: string, shape: string, note: string}>>}
 */
export const TABS_BY_APP = Object.freeze({
    /* ---------- shape: array（app 层显式数组夹取） ---------- */
    archive: Object.freeze({
        tabs: Object.freeze(['pack', 'face', 'reset', 'ledger', 'canon', 'case', 'files']),
        file: 'apps/archive/archive-app.js', shape: 'array',
        note: '存档台；兜底包页；canon=支线结局（v4.28.0 · R4-X4）'
    }),
    cotdesk: Object.freeze({
        tabs: Object.freeze(['items', 'config', 'sides', 'ledger']),
        file: 'apps/cotdesk/cotdesk-app.js', shape: 'array',
        note: '思维链案头；兜底条目页'
    }),
    daily: Object.freeze({
        tabs: Object.freeze(['daily', 'summdesk', 'annidate', 'mood', 'achievement', 'weather', 'timeweaver',
            'calendar', 'focus']),
        file: 'apps/daily/daily-app.js', shape: 'array',
        note: '生活织机宿主九档：生活织机 / 总结案头 / 纪念日 / 心境 / 成就簿 / 天气 / 织光机 / 日历 / 番茄钟（R30 合并第 11·17·23·28 组）'
    }),
    /* [R30 · 第 26 组·聊天同族合并] wechat 当宿主挂三档页签（微信 / LINE / 小剧场）：
     *   白名单写在 wechat-app.js 的 setTab（array 形），本行逐条对账。
     *   被并的 line / theater 源文件仍在（它们的页签声明不在本表，是 single 形态）。 */
    wechat: Object.freeze({
        tabs: Object.freeze(['wechat', 'line', 'theater']),
        file: 'apps/wechat/wechat-app.js', shape: 'array',
        note: '微信宿主三档：微信 / LINE / 小剧场（R30 合并第 26 组）'
    }),
    /* [R30 · 第 27 组·系统小件合并] settings 当宿主挂七档页签（设置 / 通知中心 / 桌面布局 /
     *   拉黑 / 自定义组件 / 工作流 / 诊断）。后三档是**自带页签壳的宿主**，嵌套挂在这里。 */
    settings: Object.freeze({
        tabs: Object.freeze(['settings', 'notifications', 'freehome', 'block', 'widget', 'workflow', 'diagnose']),
        file: 'apps/settings/settings-app.js', shape: 'array',
        note: '设置宿主七档：设置 / 通知中心 / 桌面布局 / 拉黑 / 自定义组件 / 工作流 / 诊断（R30 合并第 27 组）'
    }),
    /* [R30 · 第 12 组·外观自定义合并] widget 当宿主挂四档页签（自定义组件 / 头像框 / 口癖联想 / 表情包册）：
     *   四档白名单写在 widget-app.js 的 setTab（array 形），本行逐条对账。
     *   被并的三个 App 源文件仍在，它们的页签声明各自留在本表（keyboard / stickerdesk 等行）。 */
    widget: Object.freeze({
        tabs: Object.freeze(['widget', 'avatarframe', 'keyboard', 'stickerdesk']),
        file: 'apps/widget/widget-app.js', shape: 'array',
        note: '自定义组件宿主四档：自定义组件 / 头像框 / 口癖联想 / 表情包册（R30 合并第 12 组）'
    }),
    /* [R30 · 第 13 组·案头小件合并] focus 当宿主挂四档页签（番茄钟 / 打卡 / 洞察 / 牌桌案头）：
     *   四档白名单写在 focus-app.js 的 setTab（array 形），本行逐条对账。 */
    focus: Object.freeze({
        tabs: Object.freeze(['focus', 'punchcard', 'usage', 'cardtable', 'clock', 'taskentry']),
        file: 'apps/focus/focus-app.js', shape: 'array',
        note: '番茄钟宿主四档：番茄钟 / 打卡 / 洞察 / 牌桌案头（R30 合并第 13 组）'
    }),
    /* [R30 · 第 24 组·同族六只合并] honey 当宿主挂七档页签（蜜语 / 蜜语文本 / 撩语 / 恋爱空间 /
     *   约会大作战 / 塔罗 / 查手机）：白名单写在 honey-app.js 的 setTab（array 形），本行逐条对账。 */
    honey: Object.freeze({
        tabs: Object.freeze(['honey', 'honeytext', 'dirtytalk', 'loverspace', 'date', 'tarot', 'peek']),
        file: 'apps/honey/honey-app.js', shape: 'array',
        note: '蜜语宿主七档：蜜语 / 蜜语文本 / 撩语 / 恋爱空间 / 约会大作战 / 塔罗 / 查手机（R30 合并第 24 组）'
    }),
    /* [R30 · 第 25 组·玩法八件合并] games 当宿主挂八档页签（游戏大厅 / 游戏协议 / 幸运转盘 /
     *   牌型评估 / 狼人杀规则 / 卧底规则 / 金手指 / 魔坊）。 */
    games: Object.freeze({
        tabs: Object.freeze(['games', 'gamesprotocol', 'gacha', 'pokereval', 'wwrules', 'ucrules', 'cheat', 'mofo']),
        file: 'apps/games/games-app.js', shape: 'array',
        note: '游戏大厅宿主八档：游戏大厅 / 游戏协议 / 幸运转盘 / 牌型评估 / 狼人杀规则 / 卧底规则 / 金手指 / 魔坊（R30 合并第 25 组）'
    }),
    /* [R30 · 第 14 组·系统小件合并] workflow 当宿主挂四档页签（工作流 / 正则过滤 / 近场快传 / 智能家居）：
     *   四档白名单写在 workflow-app.js 的 setTab（array 形），本行逐条对账。 */
    workflow: Object.freeze({
        tabs: Object.freeze(['workflow', 'regexfilter', 'share', 'iot']),
        file: 'apps/workflow/workflow-app.js', shape: 'array',
        note: '工作流宿主四档：工作流 / 正则过滤 / 近场快传 / 智能家居（R30 合并第 14 组）'
    }),
    doujin: Object.freeze({
        tabs: Object.freeze(['shop', 'market', 'cart', 'shelf']),
        file: 'apps/doujin/doujin-app.js', shape: 'array',
        note: '同人商店；兜底逛店页'
    }),
    kettle: Object.freeze({
        tabs: Object.freeze(['notes', 'rounds', 'options', 'ledger', 'policy']),
        file: 'apps/kettle/kettle-app.js', shape: 'array',
        note: '对话水壶；兜底笔记页'
    }),
    lofter: Object.freeze({
        tabs: Object.freeze(['home', 'follow', 'me', 'search']),
        file: 'apps/lofter/lofter-app.js', shape: 'array',
        note: '老福特；兜底首页'
    }),
    magazine: Object.freeze({
        tabs: Object.freeze(['list', 'new', 'search', 'settings']),
        file: 'apps/magazine/magazine-app.js', shape: 'array',
        note: '杂志排版；兜底列表页'
    }),
    music: Object.freeze({
        tabs: Object.freeze(['music', 'musicdesk', 'soundkit', 'musiccore']),
        file: 'apps/music/music-app.js', shape: 'array',
        note: '音乐宿主四档：音乐 / 曲库案头 / 音效盒 / 歌词与模式（R30 合并第 10 组）'
    }),
    musicdesk: Object.freeze({
        tabs: Object.freeze(['shelf', 'lyrics', 'queue', 'source', 'form', 'policy']),
        file: 'apps/musicdesk/musicdesk-app.js', shape: 'array',
        note: '曲库案头；兜底书架页（歌词页是本条存在的直接理由）。[R30 第 10 组] 入口已并进 music 的页签，本行仍守它自己的源码白名单'
    }),
    needsim: Object.freeze({
        tabs: Object.freeze(['needs', 'pool', 'wish', 'memory', 'ledger', 'policy']),
        file: 'apps/needsim/needsim-app.js', shape: 'array',
        note: '需求沙盘；兜底需求页'
    }),
    pixiv: Object.freeze({
        tabs: Object.freeze(['illust', 'novel', 'me', 'search']),
        file: 'apps/pixiv/pixiv-app.js', shape: 'array',
        note: 'Pixiv；兜底小说页（插画页与兜底**不同页**，最易做错的一处）'
    }),
    pvdesk: Object.freeze({
        tabs: Object.freeze(['brief', 'shots', 'cast', 'lyrics', 'compose', 'shelf']),
        file: 'apps/pvdesk/pvdesk-app.js', shape: 'array',
        note: 'PV 案头；兜底简报页'
    }),
    recall: Object.freeze({
        /* [v4.113.0 · 回补欠账] 补上 narrate（复述）一页。
         *   v4.111.0 在 recall-app 的 setTab 里加了这一格，当时没同步本表 ——
         *   同一版只跑单门、没跑到 system-v3650，于是漂移没被抓到。
         *   **表是声明，不是真源**：源码变了表不跟就是假声明，故在这里对齐。 */
        tabs: Object.freeze(['channels', 'fusion', 'ledger', 'policy', 'narrate']),
        file: 'apps/recall/recall-app.js', shape: 'array',
        note: '召回治理台；兜底通道页（narrate=复述，v4.111.0 · R13-X8）'
    }),
    soundkit: Object.freeze({
        tabs: Object.freeze(['slots', 'editor', 'share', 'settings']),
        file: 'apps/soundkit/soundkit-app.js', shape: 'array',
        note: '白盒音效盒；兜底槽位页。[R30 第 10 组] 入口已并进 music 的页签，本行仍守它自己的源码白名单'
    }),
    sourcebook: Object.freeze({
        tabs: Object.freeze(['shelf', 'span', 'tone', 'ledger', 'policy']),
        file: 'apps/sourcebook/sourcebook-app.js', shape: 'array',
        note: '素材书；兜底书架页'
    }),
    /* ---------- shape: ifchain（app 层 if 链白名单） ---------- */
    diagdesk: Object.freeze({
        /* [R29-DM6] 协调台页签：中枢二十几个没人调的接口在这里能真跑一次。 */
        tabs: Object.freeze(['overview', 'fields', 'pipeline', 'ledger', 'health', 'offline', 'perms', 'coord']),
        file: 'apps/diagdesk/diagdesk-app.js', shape: 'ifchain',
        note: '诊断案头；兜底总览页'
    }),
    uterus: Object.freeze({
        tabs: Object.freeze(['board', 'fetuses', 'readings', 'ledger', 'extarch']),
        file: 'apps/uterus/uterus-app.js', shape: 'ifchain',
        note: '子宫画板；兜底画板页（v4.153.0 增外部档案只读页签）'
    }),
    /* ---------- shape: view（app 层不夹取；白名单在 view 层 tabs 数组） ---------- */
    memtable: Object.freeze({
        tabs: Object.freeze(['board', 'templates', 'xml', 'history', 'ledger']),
        file: 'apps/memtable/memtable-view.js', shape: 'view',
        note: '记忆表；app 层 toStr 兜底 board，页签真源在视图'
    }),
    socialguard: Object.freeze({
        tabs: Object.freeze(['board', 'feed', 'contacts', 'check', 'ledger']),
        file: 'apps/socialguard/socialguard-view.js', shape: 'view',
        note: '熟人可见性；app 层 toStr 兜底 board，页签真源在视图'
    }),
    /* ---------- shape: single（单页 App：app 层不夹取、view 层无 tab 分支） ---------- */
    freehome: Object.freeze({
        tabs: Object.freeze(['board']),
        file: 'apps/freehome/freehome-app.js', shape: 'single',
        note: '自由桌面（案头布局）：单页，视图无 tab 分支'
    }),
    lexiscore: Object.freeze({
        tabs: Object.freeze(['board']),
        file: 'apps/lexiscore/lexiscore-app.js', shape: 'single',
        note: '词法计分：单页，视图无 tab 分支'
    }),
    stickerdesk: Object.freeze({
        tabs: Object.freeze(['board']),
        file: 'apps/stickerdesk/stickerdesk-app.js', shape: 'single',
        note: '表情包册：单页，视图无 tab 分支'
    }),
    sullydesk: Object.freeze({
        tabs: Object.freeze(['guard']),
        file: 'apps/sullydesk/sullydesk-app.js', shape: 'single',
        note: '外发前体检：单页，视图无 tab 分支（兜底串是 guard，不是 board —— 三个案头各有各的兜底名）'
    }),
    affairs: Object.freeze({
        tabs: Object.freeze(['board']),
        file: 'apps/affairs/affairs-app.js', shape: 'single',
        note: '事务台（v4.48.0 · R6-O1）：单页，视图无 tab 分支（不设页签 —— 事务只有一屏读数，分页会把它拆成两份）'
    }),
    comms: Object.freeze({
        tabs: Object.freeze(['board']),
        file: 'apps/comms/comms-app.js', shape: 'single',
        note: '[v4.49.0 · R6-O2] 会话台：单页读数（一段交流的接触点四类含漏接/注意面三态含未读未回/漏接续谈），视图无 tab 分支。',
    }),
    /* [R30 · 第 2 组·财务合并] asset 当宿主挂 wallet / ledger / accounting 三档页签：
     *   四档白名单写在 asset-app.js 的 setTab（array 形），本行逐条对账。
     *   被并的三个 App 源文件仍在，它们的页签声明各自留在本表（见 ledger / 其它行）。 */
    /* [R30 · 第 3 组·信息流合并] weibo 当宿主挂八档页签：九档白名单写在 weibo-app.js 的 setTab
     *   （array 形），本行逐条对账。被并的 8 个 App 源文件仍在（功能不少），它们的页签声明
     *   各自留在本表（lofter / pixiv / socialguard 等行）。 */
    weibo: Object.freeze({
        tabs: Object.freeze(['weibo', 'xhs', 'bilibili', 'pixiv', 'lofter', 'tieba', 'taobao', 'social', 'socialguard',
            'weibotext', 'bilifmt', 'creationdesk', 'worldpulse', 'doujin', 'pvdesk']),
        file: 'apps/weibo/weibo-app.js', shape: 'array',
        note: '信息流宿主十一档：微博 / 小红书 / B站 / Pixiv / 老福特 / 贴吧 / 桃宝 / 朋友圈 / 熟人案头 / 微博文本 / B站换算（R30 合并第 3 组 + 第 6 组）'
    }),
    asset: Object.freeze({
        tabs: Object.freeze(['asset', 'wallet', 'ledger', 'accounting', 'shop', 'piggy',
            'traveldesk', 'affairs']),
        file: 'apps/asset/asset-app.js', shape: 'array',
        note: '资产宿主六档：资产 / 钱袋 / 账本 / 记账 / 商城 / 存钱罐（R30 合并第 2 组 + 第 9 组）'
    }),
    /* [R30 · 第 4 组·健康合并] health 当宿主挂四档被并页签：五档白名单写在 health-app.js 的
     *   setTab（array 形），本行逐条对账。被并的 4 个 App 源文件仍在（功能不少），
     *   它们的页签声明各自留在本表（needsim / uterus 行仍在；caphealth / periodmath
     *   本就未登记页签表 —— 它们的 setTab 不夹取，视图按单页渲染）。 */
    health: Object.freeze({
        tabs: Object.freeze(['health', 'uterus', 'caphealth', 'periodmath', 'needsim']),
        file: 'apps/health/health-app.js', shape: 'array',
        note: '健康宿主五档：健康 / 子宫画板 / 能力体检 / 周期数学 / 需求沙盘（R30 合并第 4 组）'
    }),
    /* [R30 · 第 5 组·知识合并] memory 当宿主挂五档被并页签：六档白名单写在 memory-app.js 的
     *   setTab（array 形），本行逐条对账。被并的 5 个 App 源文件仍在（功能不少），
     *   它们的页签声明各自留在本表（sourcebook / recall / magazine / lexiscore 行仍在；
     *   playbook 本就未登记页签表 —— 它的 setTab 不夹取，视图按单页渲染）。 */
    memory: Object.freeze({
        tabs: Object.freeze(['memory', 'sourcebook', 'playbook', 'recall', 'lexiscore', 'magazine',
            'memtable', 'cotdesk', 'kettle',
            'graph', 'search', 'plotline', 'chars', 'place', 'profile']),
        file: 'apps/memory/memory-app.js', shape: 'array',
        note: '记忆宿主九档：记忆 / 时光胶囊 / 灵感工坊 / 召回治理台 / 词法评分案头 / 杂志 / 结构化记忆案头 / 思维链案头 / 对话水壶（R30 合并第 5 组 + 第 15 组）'
    }),
    /* [R30 · 第 7 组·诊断合并] diagnose 当宿主挂三档：诊断本体 / 诊断归因 / 诊断案头。
     *   白名单写在 diagnose-app.js 的 setTab（内联 array 形），本行逐条对账。 */
    diagnose: Object.freeze({
        tabs: Object.freeze(['diagnose', 'diagnosereason', 'diagdesk', 'sullydesk', 'backupdesk', 'accessdesk']),
        file: 'apps/diagnose/diagnose-app.js', shape: 'array',
        note: '诊断宿主三档：诊断 / 诊断归因 / 诊断案头（R30 合并第 7 组）'
    })
});

/** 登记在案的 appId 列表（升序，供判据遍历与读数展示）。 */
export const TAB_SOURCE_APPS = Object.freeze(Object.keys(TABS_BY_APP).slice().sort());

/** shape 取值表（判据按此表逐值分派抽取器；新 shape 必须同时加抽取器）。 */
export const TAB_SHAPES = Object.freeze(['array', 'ifchain', 'view', 'single']);

/**
 * 纯自检（不读 fs、不起宿主）：把表自身的形状问题说清。
 * 注意：这里**不**核「表与源码是否一致」—— 那件事必须真读源码，在判据里做。
 */
export function tabSourceSelfCheck() {
    const problems = [];
    for (const id of TAB_SOURCE_APPS) {
        const row = TABS_BY_APP[id];
        if (!row || !Array.isArray(row.tabs) || !row.tabs.length) { problems.push(id + ' 无页签'); continue; }
        if (TAB_SHAPES.indexOf(row.shape) < 0) problems.push(id + ' shape 非法：' + row.shape);
        if (!row.file || row.file.indexOf('apps/') !== 0) problems.push(id + ' 源文件路径非法');
        if (row.shape === 'single' && row.tabs.length !== 1) problems.push(id + ' single 却登记了 ' + row.tabs.length + ' 个页签');
        if (row.shape !== 'single' && row.tabs.length < 2) problems.push(id + ' ' + row.shape + ' 只登记了 1 个页签（应走 single）');
        const seen = Object.create(null);
        for (const t of row.tabs) {
            if (typeof t !== 'string' || !t) { problems.push(id + ' 页签非字符串'); continue; }
            if (seen[t]) problems.push(id + ' 页签重复：' + t);
            seen[t] = true;
        }
    }
    return { apps: TAB_SOURCE_APPS.length, shapes: TAB_SHAPES.length, problems: problems };
}

/** 页签表的读数（给展示与判据共用；不重复遍历）。 */
export function tabSourceReadings() {
    const byShape = Object.create(null);
    let tabs = 0;
    for (const id of TAB_SOURCE_APPS) {
        const row = TABS_BY_APP[id];
        tabs += row.tabs.length;
        byShape[row.shape] = (byShape[row.shape] || 0) + 1;
    }
    return { apps: TAB_SOURCE_APPS.length, tabs: tabs, byShape: byShape };
}

/**
 * 派生平铺表 `{ appId: string[] }` —— tabState 的入参形状。
 * 为什么不让 tabState 直接吃 TABS_BY_APP：本表每项带 file/shape/note（**登记面**），
 *   判定只需要白名单集合。派生的意义是「判定面不因登记面加字段而改口径」——
 *   下次给本表加一列，判定面一行都不用动。
 * @returns {Readonly<Record<string, readonly string[]>>}
 */
export function tabMapOf() {
    const out = Object.create(null);
    for (const id of TAB_SOURCE_APPS) out[id] = TABS_BY_APP[id].tabs;
    return out;
}

/** 本表覆盖的 appId 集（判定用；`unknown` 就是不在这个集合里）。 */
export function hasTabSource(appId) {
    return Object.prototype.hasOwnProperty.call(TABS_BY_APP, appId);
}
