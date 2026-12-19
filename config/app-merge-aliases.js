/* ============================================================
 * config/app-merge-aliases.js — [R30 · App 入口收敛] 被并进宿主的 App 别名表
 * ------------------------------------------------------------
 * 【为什么要有这张表（不写在注释里、写成可判据的真源）】
 *   用户口径（2026-12-17）：**先合并同类，再精简薄壳，目标是十几个 App**，且
 *   **「功能最好不要少」**。故合并形态不是删目录，而是「入口收敛、模块本体一行不删」：
 *   `apps/<id>/` 全留、样式文件全留、键与测试全留，只是不再各自占一个桌面图标，
 *   改由宿主 App 的页签挂载。
 *
 *   代价是：仓库里有一批「按 appId 对账」的判据会两头打红 ——
 *     · `tests/style-v4-delivery.test.mjs` D8：登记表里的每个 appId 必须在
 *       `config/apps.js` 注册，且每个 `.v4.css` 必须有一个 App 路由；
 *     · 浏览器场景 `o1-app-enumeration.scen.js`：按注册表枚举每个 App 的 v4 投递。
 *   这些判据**不能删**（它们治的正是「样式登记了没生效」那类真 bug，
 *   2026-12-17 截图报障里的「点进文件夹裸样式」就是同族）。故改为：
 *   「要么自己是注册 App，要么能在这张表里查到它的宿主 App」。
 *
 * 【纪律】
 *   · 一条 App 只许有一个宿主（值是单个 appId 字符串，不是数组）；
 *   · 宿主自己必须是**已注册**的 App（别处判据会查，别形成链）；
 *   · 被并的 App 的模块本体、CSS、键前缀、专属测试**都必须还在**（只降入口数，不降功能）；
 *   · 第 A 步（五组合并）做完前不许新增 App（见 AGENTS.md · R30）。
 * ============================================================ */
/** 被并进宿主的 App：`被并的 appId` → `宿主 appId`（单值，禁止链式）。 */
export const MERGED_APP_ALIASES = Object.freeze({
    /* 第 1 组 · 通讯（宿主：phone 的四档页签 通话/短信/会话/声场） */
    comms: 'phone',
    callscene: 'phone',
    /* 第 2 组 · 财务（宿主：asset 的四档页签 资产/钱袋/账本/记账） */
    wallet: 'asset',
    ledger: 'asset',
    accounting: 'asset',
    /* 第 3 组 · 信息流（宿主：weibo 的九档页签 微博/小红书/B站/Pixiv/老福特/贴吧/桃宝/朋友圈/熟人案头） */
    xhs: 'weibo',
    bilibili: 'weibo',
    pixiv: 'weibo',
    lofter: 'weibo',
    tieba: 'weibo',
    taobao: 'weibo',
    social: 'weibo',
    socialguard: 'weibo',
    /* 第 4 组 · 健康（宿主：health 的五档页签 健康/子宫画板/能力体检/周期数学/需求沙盘） */
    uterus: 'health',
    caphealth: 'health',
    periodmath: 'health',
    needsim: 'health',
    /* 第 5 组 · 知识（宿主：memory 的六档页签 记忆/时光胶囊/灵感工坊/召回治理台/词法评分案头/杂志） */
    sourcebook: 'memory',
    playbook: 'memory',
    recall: 'memory',
    lexiscore: 'memory',
    magazine: 'memory',
    /* 第 6 组 · 文本试算器（宿主：weibo 的十一档页签 微博/小红书/B站/Pixiv/老福特/贴吧/桃宝/朋友圈/熟人案头/微博文本/B站换算） */
    weibotext: 'weibo',
    bilifmt: 'weibo',
    /* 第 7 组 · 诊断（宿主：diagnose 的三档页签 诊断/诊断归因/诊断案头） */
    diagnosereason: 'diagnose',
    diagdesk: 'diagnose',
    /* 第 8 组 · 通话文本（宿主：phone 的五档页签 通话/短信/会话/声场/文本） */
    phonetext: 'phone',
    /* 第 9 组 · 财务续篇（宿主：asset 的六档页签 资产/钱袋/账本/记账/商城/存钱罐） */
    shop: 'asset',
    piggy: 'asset',
    /* 第 10 组 · 音乐（宿主：music 的四档页签 音乐/曲库案头/音效盒/歌词与模式） */
    musicdesk: 'music',
    soundkit: 'music',
    musiccore: 'music',
    /* 第 11 组 · 日常小件（宿主：daily 的五档页签 生活织机/总结案头/纪念日/心境/成就簿） */
    summdesk: 'daily',
    annidate: 'daily',
    mood: 'daily',
    achievement: 'daily',
    /* 第 12 组 · 外观自定义（宿主：widget 的四档页签 自定义组件/头像框/口癖联想/表情包册） */
    avatarframe: 'widget',
    keyboard: 'widget',
    stickerdesk: 'widget',
    /* 第 13 组 · 案头小件（宿主：focus 的四档页签 番茄钟/打卡/洞察/牌桌案头） */
    punchcard: 'focus',
    usage: 'focus',
    cardtable: 'focus',
    /* 第 14 组 · 系统小件（宿主：workflow 的四档页签 工作流/正则过滤/近场快传/智能家居） */
    regexfilter: 'workflow',
    share: 'workflow',
    iot: 'workflow',
    memtable: 'memory',
    cotdesk: 'memory',
    kettle: 'memory',
    sullydesk: 'diagnose',
    backupdesk: 'diagnose',
    accessdesk: 'diagnose',
    weather: 'daily',
    timeweaver: 'daily',
    creationdesk: 'weibo',
    clock: 'focus',
    taskentry: 'focus',
    graph: 'memory',
    search: 'memory',
    plotline: 'memory',
    chars: 'memory',
    place: 'memory',
    profile: 'memory',
    traveldesk: 'asset',
    affairs: 'asset',
    worldpulse: 'weibo',
    doujin: 'weibo',
    pvdesk: 'weibo',
    calendar: 'daily',
    honeytext: 'honey',
    dirtytalk: 'honey',
    loverspace: 'honey',
    date: 'honey',
    tarot: 'honey',
    peek: 'honey',
    gamesprotocol: 'games',
    gacha: 'games',
    pokereval: 'games',
    wwrules: 'games',
    ucrules: 'games',
    cheat: 'games',
    mofo: 'games',
    line: 'wechat',
    theater: 'wechat',
    notifications: 'settings',
    freehome: 'settings',
    block: 'settings',
    widget: 'settings',
    workflow: 'settings',
    diagnose: 'settings',
    focus: 'daily',
});

/** 被并 App 的模块本体目录（默认 `apps/<id>`；与宿主同目录的在这里例外登记）。 */
export const MERGED_APP_HOME_DIRS = Object.freeze({
    /* callscene 的模块本体与 phone 同在 apps/call/ 一带（call-app / call-view / call-data） */
    callscene: 'apps/call',
    /* [R30 · 第 6 组] 两个文本试算器的模块本体就住在宿主那一族目录里（试算台自 v4.190.0 起
     *   就是「宿主目录下的 *-app.js」这一形态，没有自己的 apps/<id>/ 目录 —— 按 appId 硬拼会把
     *   「本体不得删」这条判据打成假红）。 */
    weibotext: 'apps/weibo',
    bilifmt: 'apps/bilibili',
    /* [R30 · 第 7 组] 诊断归因的模块本体住在宿主族目录里（apps/diagnose/diagnose-reason-app.js）。 */
    diagnosereason: 'apps/diagnose',
    /* [R30 · 第 8 组] 通话文本试算台同理：apps/phone/phone-text-app.js，没有自己的 apps/<id>/ 目录。 */
    phonetext: 'apps/phone',
    /* [R30 · 第 10 组] 歌词与模式的本体住在宿主族目录里（apps/music/music-core-app.js）。 */
    musiccore: 'apps/music',
    /* [R30 · 第 20 组] 图谱的本体住在宿主族目录里（apps/memory/graph-app.js）。 */
    graph: 'apps/memory',
    /* [R30 · 第 24~25 组] 五只薄壳的本体住在宿主族目录里（没有自己的 apps/<id>/ 目录）。 */
    honeytext: 'apps/honey',
    gamesprotocol: 'apps/games',
    pokereval: 'apps/games/poker',
    wwrules: 'apps/games/werewolf',
    ucrules: 'apps/games/undercover',
});

/** 被并 App 的模块本体目录（判据查「本体不得删」用这个，别按 appId 硬拼）。 */
export function mergedHomeDirOf(appId) {
    const id = String(appId || '');
    if (!id) return null;
    return MERGED_APP_HOME_DIRS[id] || ('apps/' + id);
}

/** 宿主 appId；不是被并的 App 时返回 null。 */
export function mergedHostOf(appId) {
    const id = String(appId || '');
    if (!id) return null;
    const hit = MERGED_APP_ALIASES[id];
    return hit ? String(hit) : null;
}

/** 这个 appId 是否已经被并进别的 App（入口不单列）。 */
export function isMergedApp(appId) {
    return mergedHostOf(appId) !== null;
}

/** 所有被并的 appId（顺序即登记顺序，便于判据稳定比较）。 */
export function mergedAppIds() {
    return Object.keys(MERGED_APP_ALIASES);
}

/** 某个宿主下挂了哪些被并的 App。 */
export function mergedChildrenOf(hostId) {
    const host = String(hostId || '');
    if (!host) return [];
    return mergedAppIds().filter((id) => MERGED_APP_ALIASES[id] === host);
}


/** 被并 App 落到宿主上的**页签 id**（旧入口重定向时投给宿主的 setTab）。
 *  宿主没有这个页签时别写进来 —— 写了就是「投了但没到」。 */
export const MERGED_APP_TABS = Object.freeze({
    comms: 'comms',
    callscene: 'callscene',
    wallet: 'wallet',
    ledger: 'ledger',
    accounting: 'accounting',
    /* 第 3 组 · 信息流（宿主页签 id 即被并的 appId） */
    xhs: 'xhs',
    bilibili: 'bilibili',
    pixiv: 'pixiv',
    lofter: 'lofter',
    tieba: 'tieba',
    taobao: 'taobao',
    social: 'social',
    socialguard: 'socialguard',
    /* 第 4 组 · 健康（宿主页签 id 即被并的 appId） */
    uterus: 'uterus',
    caphealth: 'caphealth',
    periodmath: 'periodmath',
    needsim: 'needsim',
    /* 第 5 组 · 知识（宿主页签 id 即被并的 appId） */
    sourcebook: 'sourcebook',
    playbook: 'playbook',
    recall: 'recall',
    lexiscore: 'lexiscore',
    magazine: 'magazine',
    /* 第 6 组 · 文本试算器（宿主页签 id 即被并的 appId） */
    weibotext: 'weibotext',
    bilifmt: 'bilifmt',
    /* 第 7 组 · 诊断（宿主页签 id 即被并的 appId） */
    diagnosereason: 'diagnosereason',
    diagdesk: 'diagdesk',
    phonetext: 'phonetext',
    /* 第 9 组 · 财务续篇（宿主页签 id 即被并的 appId） */
    shop: 'shop',
    piggy: 'piggy',
    /* 第 10 组 · 音乐（宿主页签 id 即被并的 appId） */
    musicdesk: 'musicdesk',
    soundkit: 'soundkit',
    musiccore: 'musiccore',
    /* 第 11 组 · 日常小件（宿主页签 id 即被并的 appId） */
    summdesk: 'summdesk',
    annidate: 'annidate',
    mood: 'mood',
    achievement: 'achievement',
    /* 第 12 组 · 外观自定义（宿主页签 id 即被并的 appId） */
    avatarframe: 'avatarframe',
    keyboard: 'keyboard',
    stickerdesk: 'stickerdesk',
    /* 第 13 组 · 案头小件（宿主页签 id 即被并的 appId） */
    punchcard: 'punchcard',
    usage: 'usage',
    cardtable: 'cardtable',
    /* 第 14 组 · 系统小件（宿主页签 id 即被并的 appId） */
    regexfilter: 'regexfilter',
    share: 'share',
    iot: 'iot',
    memtable: 'memtable',
    cotdesk: 'cotdesk',
    kettle: 'kettle',
    sullydesk: 'sullydesk',
    backupdesk: 'backupdesk',
    accessdesk: 'accessdesk',
    weather: 'weather',
    timeweaver: 'timeweaver',
    creationdesk: 'creationdesk',
    clock: 'clock',
    taskentry: 'taskentry',
    graph: 'graph',
    search: 'search',
    plotline: 'plotline',
    chars: 'chars',
    place: 'place',
    profile: 'profile',
    traveldesk: 'traveldesk',
    affairs: 'affairs',
    worldpulse: 'worldpulse',
    doujin: 'doujin',
    pvdesk: 'pvdesk',
    calendar: 'calendar',
    honeytext: 'honeytext',
    dirtytalk: 'dirtytalk',
    loverspace: 'loverspace',
    date: 'date',
    tarot: 'tarot',
    peek: 'peek',
    gamesprotocol: 'gamesprotocol',
    gacha: 'gacha',
    pokereval: 'pokereval',
    wwrules: 'wwrules',
    ucrules: 'ucrules',
    cheat: 'cheat',
    mofo: 'mofo',
    line: 'line',
    theater: 'theater',
    notifications: 'notifications',
    freehome: 'freehome',
    block: 'block',
    widget: 'widget',
    workflow: 'workflow',
    diagnose: 'diagnose',
    focus: 'focus',
});

/* ============================================================
 * [R30 · 第 26~28 组] 宿主可以**套**：diagdesk → diagnose → settings。
 * ------------------------------------------------------------
 * `mergedHostOf` 的口径是「单值、禁链式」（id 改写面的真源，被多套件按字面断言），
 * 而嵌套合并之后**派发侧**需要的是另一件事：这条旧入口最终该落到哪个**已注册**的
 * 宿主、以及一路上的两级页签。故单开这一支，不动 mergedHostOf 的语义。
 *   · tab      = 最后一跳的页签（宿主自己那一档，如 settings 的 'diagnose'）
 *   · innerTab = 第一跳的页签（被并宿主内部那一档，如 diagnose 的 'diagdesk'）
 *     单跳时恒为 null（与合并前逐字同构：只投一层页签）
 * 环与超深链一律停（最多 4 跳），不返回半条链。
 */
export function mergedChainOf(appId) {
    const id = String(appId || '');
    const out = { host: id, tab: null, innerTab: null, hops: 0 };
    if (!id) return out;
    let cur = id;
    const seen = new Set([cur]);
    const tabsSeen = [];
    while (out.hops < 4) {
        const next = MERGED_APP_ALIASES[cur];
        if (!next || seen.has(next)) break;
        tabsSeen.push(MERGED_APP_TABS[cur] || null);
        seen.add(next);
        cur = next;
        out.hops += 1;
    }
    out.host = cur;
    if (tabsSeen.length) out.tab = tabsSeen[tabsSeen.length - 1];
    if (tabsSeen.length > 1) out.innerTab = tabsSeen[0];
    return out;
}
/** 被并 App 的宿主页签；没有则 null。 */
export function mergedTabOf(appId) {
    const id = String(appId || '');
    if (!id) return null;
    const hit = MERGED_APP_TABS[id];
    return hit ? String(hit) : null;
}

export default { MERGED_APP_ALIASES, MERGED_APP_HOME_DIRS, MERGED_APP_TABS, mergedHostOf, mergedChainOf, mergedHomeDirOf, mergedTabOf, isMergedApp, mergedAppIds, mergedChildrenOf };
