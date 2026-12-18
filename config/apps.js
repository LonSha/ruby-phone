/* ========================================================
 *  RubyPhone — SillyTavern 虚拟智能手机 UI
 *  作者 (Author): LonSha
 *
 * 本仓为独立实现（Zero-Database Architecture），不含任何第三方未授权代码。
 * 对外显示名统一为 RubyPhone。
 *
 * 版权 (c) 2026 LonSha。采 MIT 许可。
 * ======================================================== */
import { decorateApps } from './app-library.js';
// APP配置文件
export const DEFAULT_APP_ICONS = Object.freeze({
    wechat: new URL('../phone/wechat.png', import.meta.url).href,
    weibo: new URL('../phone/weibo.png', import.meta.url).href,
    honey: new URL('../phone/honey.png', import.meta.url).href,
    mofo: new URL('../phone/mofo.png', import.meta.url).href,
    wangxiang: new URL('../phone/wanxiang.png', import.meta.url).href,
    phone: new URL('../phone/phone.png', import.meta.url).href,
    diary: new URL('../phone/diary.png', import.meta.url).href,
    music: new URL('../phone/music.png', import.meta.url).href,
    album: new URL('../phone/album.png', import.meta.url).href,
    calendar: new URL('../phone/calendar.png', import.meta.url).href,
    games: new URL('../phone/games.png', import.meta.url).href,
    settings: new URL('../phone/settings.png', import.meta.url).href,
    memory: new URL('../phone/memory.png', import.meta.url).href,
    graph: new URL('../phone/graph.png', import.meta.url).href,
    mood: new URL('../phone/mood.png', import.meta.url).href,
    tarot: new URL('../phone/tarot.png', import.meta.url).href
});

export const DEFAULT_PHONE_WALLPAPER = new URL('../phone/phone-background.jpg', import.meta.url).href;

export const APPS = [
    // 第一行
    {
        id: 'wechat',
        name: '微信',
        icon: '💬',
        defaultIcon: DEFAULT_APP_ICONS.wechat,
        color: '#07c160',
        badge: 0,
        data: {
            contacts: [],
            messages: [],
            moments: []
        }
    },
    {
        id: 'weibo',
        name: '微博',
        icon: '👁️‍🗨️',
        defaultIcon: DEFAULT_APP_ICONS.weibo,
        color: '#ff8200',
        badge: 0,
        data: {
            hotSearches: [],
            recommends: [],
            cacheTopic: null // 用于记录当前打开的热搜词
        }
    },
        /* [R30 · 第 6 组·文本试算器合并] weibotext（微博文本）入口已并进 weibo（十一档页签），此处不再单列。 */
    {
        id: 'honey',
        name: '蜜语',
        icon: '💕',
        defaultIcon: DEFAULT_APP_ICONS.honey,
        color: '#ff6b9d',
        badge: 0,
        data: {
            messages: []
        }
    },
    {
        // [v4.191.0] 蜜语文本清洗试算器：重构自 honey-data.js 的 HTML 剥除/
        //   好感度钳制/参考图归一/评论行归一四族。源类构造器接 storage、
        //   持一票全局社交键、generate* 一族全是 async，是有副作用的编排；
        //   本件改为纯函数内核 + PhoneStorage，注入只给读数。
        //   会话键走 ^honey_text_ 前缀，随会话隔离。
        id: 'honeytext',
        name: '蜜语文本',
        icon: '🍯',
        defaultIcon: DEFAULT_APP_ICONS.honey,
        color: '#ff6b9d',
        badge: 0,
        data: {}
    },
            /* [R30 · 第 8 组·通话文本合并] phonetext（通话文本）入口已并进 phone（五档页签），此处不再单列。 */
    {
        // [v4.192.0] 游戏 AI 协议解析试算器：重构自 games-app.js 3837 行聚合壳的
        //   狼人杀/谁是卧底回包解析面（20 个方法体转调内核）。源类继承 PokerApp、
        //   持一票游戏 data 实例与 API 冷却态，是编排面；本件只包纯解析。
        //   会话键走 ^games_protocol_ 前缀，随会话隔离。
        id: 'gamesprotocol',
        name: '游戏协议',
        icon: '\u{1F3B2}',
        defaultIcon: DEFAULT_APP_ICONS.games,
        color: '#8b5cf6',
        badge: 0,
        data: {}
    },
            /* [R30 · 第 7 组·诊断合并] diagnosereason（诊断归因）入口已并进 diagnose（三档页签），此处不再单列。 */
    {
        id: 'mofo',
        name: '魔坊',
        icon: '🪄',
        defaultIcon: DEFAULT_APP_ICONS.mofo,
        color: '#1677ff',
        data: {
            scenes: [],
            presets: []
        }
    },
    {
        id: 'wangxiang',
        name: '万象',
        icon: '🧿',
        defaultIcon: DEFAULT_APP_ICONS.wangxiang,
        color: '#315c50',
        data: {}
    },
    // 第二行
    {
        id: 'phone',
        name: '通话',
        icon: '📞',
        defaultIcon: DEFAULT_APP_ICONS.phone,
        color: '#52c41a',
        data: {
            contacts: [],
            callHistory: []
        }
    },
    {
        id: 'diary',
        name: '日记',
        icon: '📔',
        defaultIcon: DEFAULT_APP_ICONS.diary,
        color: '#faad14',
        data: {
            entries: []
        }
    },
    {
        id: 'music',
        name: '音乐',
        icon: '🎵',
        defaultIcon: DEFAULT_APP_ICONS.music,
        color: '#eb2f96',
        data: {
            playlists: [],
            nowPlaying: null
        }
    },
    {
        id: 'album',
        name: '相册',
        icon: '🖼️',
        defaultIcon: DEFAULT_APP_ICONS.album,
        color: '#4096ff',
        data: {
            images: []
        }
    },
    {
        id: 'calendar',
        name: '日历',
        icon: '📅',
        defaultIcon: DEFAULT_APP_ICONS.calendar,
        color: '#5d83a8',
        data: {
            memos: []
        }
    },
    {
        id: 'games',
        name: '游戏',
        icon: '🎮',
        defaultIcon: DEFAULT_APP_ICONS.games,
        color: '#722ed1',
        data: {
            installed: ['2048', '贪吃蛇', '俄罗斯方块']
        }
    },
    // 第三行
    {
        id: 'settings',
        name: '设置',
        icon: '⚙️',
        defaultIcon: DEFAULT_APP_ICONS.settings,
        color: '#8c8c8c',
        data: { }
    },
    // 第四行：新增整合扩展生态 (灵感工坊/成就簿/小红书/贴吧)
        /* [R30 · 第 5 组·知识合并] playbook（灵感工坊）入口已并进 memory（六档页签），此处不再单列。 */
    /* [R30 · 第 11 组·日常小件合并] achievement（成就簿）入口已并进 daily（五档页签），此处不再单列。 */
    /* [R30 · 第 3 组·信息流合并] xhs 入口已并进 weibo（九档页签），此处不再单列。 */
    /* [R30 · 第 3 组·信息流合并] tieba 入口已并进 weibo（九档页签），此处不再单列。 */
    {
        id: 'health',
        name: '健康',
        icon: '💗',
        color: '#f43f5e',
        badge: 0,
        data: {}
    },
    {
        id: 'memory',
        name: '记忆',
        icon: '🧠',
        color: '#6366f1',
        badge: 0,
        data: {}
    },
    {
        id: 'graph',
        name: '图谱',
        icon: '🕸️',
        color: '#8b5cf6',
        badge: 0,
        data: {}
    },
    {
        id: 'peek',
        name: '查手机',
        icon: '🔍',
        color: '#8b6914',
        badge: 0,
        data: {}
    },
    /* [R30 · 第 3 组·信息流合并] bilibili 入口已并进 weibo（九档页签），此处不再单列。 */
    {
        id: 'theater',
        name: '小剧场',
        icon: '🎭',
        color: '#7c3aed',
        badge: 0,
        data: {}
    },
    /* [R30 · 第 11 组·日常小件合并] mood（心境）入口已并进 daily（五档页签），此处不再单列。 */
    {
        id: 'tarot',
        name: '塔罗',
        icon: '🃏',
        color: '#8b5cf6',
        badge: 0,
        data: {}
    },
    {
        id: 'reading',
        name: '阅读',
        icon: '📖',
        color: '#b08968',
        badge: 0,
        data: {}
    },
    {
        id: 'gacha',
        name: '幸运转盘',
        icon: '🎰',
        color: '#f59e0b',
        badge: 0,
        data: {}
    },
    /* [R30 · 第 16~18 组] timeweaver 入口已并进宿主页签，注册块删（模块本体与视图一行未删）。 */
    {
        id: 'worldpulse',
        name: '世界脉搏',
        icon: '🌍',
        color: '#1f6feb',
        badge: 0,
        data: {}
    },
    // [v2.46.0] 地点图景：消费记忆插件的场所面（人在哪儿/谁在这个地方/到访与覆盖）
    {
        id: 'place',
        name: '地点图景',
        icon: '🗺️',
        color: '#14b8a6',
        badge: 0,
        data: {}
    },
    // [v2.47.0] 金手指：万界武库外挂库（抽出即入包，装配即生效）
    {
        id: 'cheat',
        name: '金手指',
        icon: '⚡',
        color: '#d4af37',
        badge: 0,
        data: {}
    },
    // [v2.48.0] 撩语：聊骚语料词库（抽出即入包，装配即生效）
    {
        id: 'dirtytalk',
        name: '撩语',
        icon: '💋',
        color: '#e879f9',
        badge: 0,
        data: {}
    },
    /* [R30 · 第 2 组·财务合并] wallet 入口已并进 asset（四档页签），此处不再单列。 */
    {
        id: 'profile',
        name: '档案',
        icon: '🪪',
        color: '#818cf8',
        badge: 0,
        data: {}
    },
    {
        id: 'plotline',
        name: '剧情线',
        icon: '📜',
        color: '#b08d57',
        badge: 0,
        data: {}
    },
    {
        id: 'chars',
        name: '群像',
        icon: '👥',
        color: '#38bdf8',
        badge: 0,
        data: {}
    },
    /* [R30 · 第 19 组] clock 入口已并进宿主页签，注册块删（模块本体与视图一行未删）。 */
    /* [R30 · 第 2 组·财务合并] ledger 入口已并进 asset（四档页签），此处不再单列。 */
    {
        id: 'asset',
        name: '资产',
        icon: '🏦',
        color: '#34d399',
        badge: 0,
        data: {}
    },
    {
        id: 'search',
        name: '全局搜索',
        icon: '🔎',
        color: '#4c8bf5',
        badge: 0,
        data: {}
    },
    {
        id: 'notifications',
        name: '通知中心',
        icon: '🔔',
        color: '#6c5ce7',
        badge: 0,
        data: {}
    },
    /* [R30 · 第 13 组·案头小件合并] usage（洞察）入口已并进 focus（四档页签），此处不再单列。 */
    {
        // [v2.99.0] 诊断中心：上游桥归因 / 字段三态 / 返回栈 / 源键规则，
        //   全部现取，不持久化任何状态（故无 storage 键、无需会话隔离登记）。
        id: 'diagnose',
        name: '诊断',
        icon: '🩺',
        color: '#0ea5a4',
        badge: 0,
        data: {}
    },
    {
        // [v3.21.0] 番茄钟：专注计时 + 时长统计 + 事实注入（缝合自 EPhone·xINOVO pomodoro）。
        //   只记时长，不替用户发消息；会话键走 ^focus_ 前缀，随会话隔离。
        id: 'focus',
        name: '番茄钟',
        icon: '⏱️',
        color: '#3b82f6',
        badge: 0,
        data: {}
    },
    /* [R30 · 第 2 组·财务合并] accounting（记账）入口已并进 asset（四档页签），此处不再单列。 */
    /* [R30 · 第 9 组·财务续篇] piggy（存钱罐）入口已并进 asset（六档页签），此处不再单列。 */
    /* [R30 · 第 14 组·系统小件合并] regexfilter（正则过滤）入口已并进 workflow（四档页签），此处不再单列。 */
    /* [R30 · 第 13 组·案头小件合并] punchcard（打卡）入口已并进 focus（四档页签），此处不再单列。 */
    /* [R30 · 第 12 组·外观自定义合并] avatarframe 入口已并进 widget（四档页签），此处不再单列。 */
    /* [R30 · 第 9 组·财务续篇] shop（商城）入口已并进 asset（六档页签），此处不再单列。 */
    {
        // [v3.27.0] 拉黑：双向两本账（你拉黑它 / 它拉黑你）+ 各自的申请流（缝合自 EPhone·xINOVO block_system）。
        //   源「拉黑标记写在宿主角色对象上、自己拼 prompt 调模型、60 秒轮询」三块都不缝
        //   （角色对象归宿主，模型调用归生成侧，本仓不转常驻定时器 —— 冷却改走**读数**）。
        //   会话键走 ^block_ 前缀，随会话隔离。
        id: 'block',
        name: '拉黑',
        icon: '🚫',
        color: '#e11d48',
        badge: 0,
        data: {}
    },
    /* [R30 · 第 16~18 组] weather 入口已并进宿主页签，注册块删（模块本体与视图一行未删）。 */
    /* [R30 · 第 3 组·信息流合并] taobao 入口已并进 weibo（九档页签），此处不再单列。 */
    {
        // [v3.30.0] 恋爱空间：天数 / 今日足迹 / 心情日记 + 心情罐子 / 情书 / 提问与回答 五块
        //   （缝合自 EPhone·xintuk lovers-space 四片，174001 字节 / 77 函数）。
        //   四处不缝：① 说说·相册·照片·分享 —— 让位本仓 apps/weibo/（同一件事两个权威）；
        //   ② 番茄钟 + 白噪音 —— 让位本仓 apps/focus/，且一个模块里两处计时器是本仓忌的形态；
        //   ③ 直连模型的 fetch（源 handleGenerateDailyActivity 自己拼 systemPrompt 发请求）——
        //     本仓模型调用走宿主生成侧；④ Dexie / db.chats / chat.history 写入
        //     （源把整份 chat 落库、还往 history 塞 isHidden 系统消息驱动模型）——
        //     零数据库铁律，且 App 不替宿主写楼层。另加：12 条外链素材一条不收。
        //   四条偏离：不做实时定时器（源每分钟 setInterval 重画 / 改惰性显形）；
        //   时间一律本地时区（源用 UTC 日期串，东八区凌晨会算到昨天）；足迹封顶 24 条并如实计数；
        //   心情日记空串归一成「没记」（「没记」不等于「记了空」）。
        //   会话键走 ^lover_ 前缀，随会话隔离。
        id: 'loverspace',
        name: '恋爱空间',
        icon: '💞',
        color: '#ec4899',
        badge: 0,
        data: {}
    },
    {
        // [v3.31.0] 约会大作战：场景册 / 出资四路 / 计划到收场 / 结算卡 / 欠账台账 五块
        //   （缝合自 EPhone·xintuk date 三片，120530 字节 / 3195 行 / 51 个函数）。
        //   两块不取：① 立绘库（源靠 x/y/size 滑块把图叠在背景上 —— 那是一套完整的编辑器，
        //   与「约会」不是一件事，本仓也没有立绘权威）；② BGM 面板（源读 window.state.musicState.playlist，
        //   那是「一起听」的曲库 —— 本仓有第二个权威；音量写 projectStorage 是全局键，会跨会话串味）。
        //   四处不缝：① **不碰钱包**（源四处 updateUserBalanceAndLogTransaction /
        //   updateCharacterPhoneBankBalance 直改用户余额与角色银行卡；本仓用户钱包的仲裁源是
        //   **微信零钱**）—— 本件只算「谁出多少」与「够不够」，出账入账交给那个权威；
        //   ② **不直连模型**（源三处自己拼 systemPrompt 直发，连 Gemini 分支都自己走）—— 走宿主生成侧；
        //   ③ **不写 Dexie、不碰 db.chats / chat.history**（源整份 chat 落库、往 history 塞 isHidden
        //   系统消息驱动模型、结束时塞 pat_message）—— 零数据库铁律 + 不替宿主写楼层；
        //   ④ **一张图都不存、一条外链都不收**（源把生图 URL 含 data: 写进场景与立绘、背景靠外链）——
        //   只登记宿主给的路径与用户自填提示词。
        //   四条偏离：金额一律**整数金币**且 `我出的 + Ta 出的 === 花费` 是不变量（源用 cost / 2 浮点
        //   算 AA、toFixed(2) 显示、四路各写一份扣款）；不做实时定时器与逐句动画（源 4 处 setTimeout）；
        //   历史只留最近 40 场并如实计数（源无上界增长）；「没走到结束」不许当成一场完整的约会
        //   （源只在 isDateOver && completion >= 100 时结算，否则状态静静挂内存里、重开全丢）。
        //   会话键走 ^date_ 前缀，随会话隔离。
        id: 'date',
        name: '约会大作战',
        icon: '💖',
        color: '#f43f5e',
        badge: 0,
        data: {}
    },
    /* [R30 · 第 3 组·信息流合并] lofter 入口已并进 weibo（九档页签），此处不再单列。 */
    /* [R30 · 第 3 组·信息流合并] pixiv 入口已并进 weibo（九档页签），此处不再单列。 */
        /* [R30 · 第 5 组·知识合并] magazine（杂志）入口已并进 memory（六档页签），此处不再单列。 */
    /* [R30 · 第 10 组·音乐合并] soundkit（音效盒）入口已并进 music（四档页签），此处不再单列。 */
        /* [R30 · 第 5 组·知识合并] recall（召回治理台）入口已并进 memory（六档页签），此处不再单列。 */
        /* [R30 · 第 5 组·知识合并] sourcebook（时光胶囊）入口已并进 memory（六档页签），此处不再单列。 */
    {
        // [v3.28.0] 自定义组件：登记 / 对账 / 产描述 / 导出设计稿（缝合自 EPhone·xINOVO custom-widgets + uwu widget_market）。
        //   源四块都不缝：① 源把用户写的 js 用 new Function 直接跑 —— 本件一行用户代码都不执行，
        //   宿主想渲染就取 toHostPayload；② 源自建 iframe + postMessage 桥（整块不搬）；
        //   ③ 源用 sessionStorage 存编辑草稿 —— 本仓走 PhoneStorage 的 widget_draft 键；
        //   ④ 源导出走 Blob 下载 —— 本仓收敛成纯字符串 toExportText / fromImportText。
        //   源 js 段在本件改名 notes：避免造成「写进去就会跑」的误解。
        //   会话键走 ^widget_ 前缀，随会话隔离。
        id: 'widget',
        name: '自定义组件',
        icon: '🧱',
        color: '#8b5cf6',
        badge: 0,
        data: {}
    },

    /* [R30 · 第 15 组] kettle 入口已并进宿主页签，注册块删（模块本体与视图一行未删）。 */
    /* [R30 · 第 4 组·健康合并] needsim 入口已并进 health（五档页签），此处不再单列。 */
    /* [R30 · 第 10 组·音乐合并] musicdesk（曲库案头）入口已并进 music（四档页签），此处不再单列。 */
    {
        // [v3.43.0] PV 案头：把分镜脚本与歌词收拾成一份可复制的要求文本
        //   源：Perigee OS 的「ニコニコ 音乐PV工房」一族
        //   （niconico.js 1467 行 + pv-form / pv-frames / pv-lyrics / pv-media /
        //   pv-storyboard / pv-submit 六件，合计 4450 行 / 126 方法；
        //   块文件 nuo_sources/nuo3/live/blk_pv.txt 136942 字符）。
        //   取四块治理面：分镜脚本解析（区间反了逐条报 / 空体逐条报 / 超硬限报截断）/
        //   逐镜要求文本组装（画风锚 + 机型 + 情绪 + 立绘号 + 一帧约束，逐格报填写态）/
        //   歌词时间轴与字幕版式（三态不压平 / 坏行逐项列 / 主副行切法与出处）/ 
        //   三项上限余量（四项读数 / 上限，取不出来画横线不许画 0）。
        //   ★ 立场差：源是「工房并且是出片的那个人」（自己起 WebAudio 合成与三段试听、
        //   自己切参考音频并编码 WAV、自己把分镜图逐镜喂给生图入口、自己调视频生成任务
        //   队列出片、落 IndexedDB 与 GitHub 备份、满篇 document.getElementById 直读
        //   宿主界面元素），本件是「案头」：只把分镜与歌词收拾好并产一份可复制的要求文本。
        //   四块不缝：① **零音频元件**（源 createGain / createOscillator 自起试听）；
        //   ② **零网络**（源直连生图与视频生成入口）；③ **零出图零成片**
        //   （源 dispatchGenerate 逐镜出图、任务队列出片、落 IndexedDB 与 GitHub 备份）；
        //   ④ **零宿主界面读**（源满篇 document.getElementById 直读宿主元素）。
        //   四条偏离：① 镜头区间反了不许静默跳过；② 镜头体为空不许静默收下；
        //   ③ 歌词坏行不许静默丢；④ 上限不许只丢一句「已裁剪」（画余量与拒绝原因）。
        //   写盘四条键走 ^pvdesk_ 前缀随会话隔离。
        id: 'pvdesk',
        name: 'PV 案头',
        icon: '🎬',
        color: '#3f6f8a',
        badge: 0,
        data: {}
    },
    {
        // [v3.44.0] 同人商店 · 柜台：缝合自 Perigee OS 的メロンブックス（melonbooks.js，
        //   1837 行 / 56 方法）与メルカリ（mercari.js，906 行 / 49 方法）两件，
        //   合计 2743 行 / 113 方法（块文件 nuo_sources/nuo3/live/blk_melon.txt，60805 字节）。
        //   为什么两件合一件：源 melonbooks 的定数注释逐字写着「goods（グッズ）は旧データ
        //   表示用に残す。新規生成では使わない — 周边は将来の Mercari モジュールへ」——
        //   商店与二手市场在源里本就是一条流水线（商店出货 → 周边 → 市场转手），
        //   拆成两件会把「同一件周边的两次身价」劈开（一手价在甲件、二手均价在乙件，
        //   而两处用的角色热度算法是同一套）。
        //   源是**店员而且是收银的那个人**（自己起 AI 会话生成新刊与市场行情、自己把出售
        //   按钮接进钱包余额与交易流水 LinePay、自己按剧情节点推进售罄与价格波动、自己直读
        //   宿主界面元素 getElementById 二十余处）；本件是「柜台」：只把商品 / 社团 / 即卖会 /
        //   二手在售收拾成一份账，产可复制的要求文本（requestText），把价算准、把不合法行
        //   逐条报出来。
        //   四块不缝：① **不连钱包**（源 purchase() 直接扣 LinePay 余额并写交易流水）；
        //   ② **不落库不落外部备份**（源 Utils.saveData / IndexedDB / GitHub 备份）；
        //   ③ **不出图**（源 _buildCoverPrompt + dispatchGenerate 逐件出封面）；
        //   ④ **不读宿主界面元素**（源满篇 document.getElementById 直读宿主 td/div）。
        //   四条偏离（源静默失效的地方一律升为读数）：① 价格解析不许把「没数字」读成 0
        //   （源是「把非数字字符全剥掉 → parseInt → 再 || 0」，于是「¥500」与「面议」同得 0，
        //   购物车里两件不同商品都能算出 0 元合计）；② 商品行不许静默跳过（源在
        //   _generateProducts 里「找到社团就收下、找不到就直接 return 跳过这一条」，
        //   整个商品被丢掉，只留一句「一致に失敗しました」）；③ 价格档不许只丢一句「波动了」
        //   （源 refreshMarket 只在幅度超 8% 时改价且不留旧值语义）；④ 盲盒与普通周边不许同形
        //   （源 _avgPriceFor 在盲盒时按单款角色热度、普通周边取最高热度，两路都只返回一个数，
        //   界面看不出差别）。
        //   写盘四条键走 ^doujin_ 前缀随会话隔离（店头 / 市场 / 收银台 / 动作台账四类分开存，
        //   源把四类全塞进一个 AppState.data 大对象，换角色后一起串味）。
        id: 'doujin',
        name: '同人商店',
        icon: '🎪',
        color: '#e8530e',
        badge: 0,
        data: {}
    },
    // [v3.45.0] 存档台（素材缝合第 3 层第九件）：缝 EPhone·xintuk
    //   main-app 的存档 / 备份生命周期一族（源 045 / 046 / 049 / 011 / 007
    //   五片，块文件 blk_xintuk_backup.txt）。
    //   只把一份包收拾成可对账的账（包型 / 版本 / 覆盖性 /
    //   表名 / 条数 / 体积 / 结构可疑 / 重置影响），产可复制的要求文本（requestText）。
    //   四块不缝：① **不落库不落外部备份**（源 Utils.saveData /
    //   IndexedDB 全表 / GitHub 上传）；② **不下载不上传**（源 Blob +
    //   URL.createObjectURL + a.click() 造下载，以及 uploadBackupToGitHub /
    //   restoreBackupFromGitHub）；③ **不出图不压图**（源 compressImage /
    //   canvas 重编码 / compressAllImagesInDB）；④ **不读宿主界面元素**（源满篇
    //   document.getElementById 直读宿主）。
    //   四条偏离：① 包型不许猜（源靠「有没有 type 字段」三分支，
    //   认不出就按全量处理并**直接覆盖**）；② 覆盖性不许含糊（源的
    //   「补充式导入」用 bulkPut，而「330 格式导入」**先 clear
    //   全部表再 bulkAdd**，同一个界面上两个按钮）；③ 版本号不许只数值比
    //   （源里 version 有两套语义：1 = 流式包 / 3 = 分块包与 330 包）；
    //   ④ 表不许静默丢（源只对交集开事务，交集外一字不说）。
    //   写盘四条键走 ^archive_ 前缀随会话隔离（已收包 / 对账面 /
    //   要求文本草稿 / 动作台账四类分开存，源把四类全塞进
    //   一个 AppState 大对象，换角色后一起串味）。
    //   ★ 本件不写任何宿主数据：一个字段都不写、一张表都不碰。
    {
        id: 'archive',
        name: '存档台',
        icon: '💾',
        color: '#3f9bd0',
        badge: 0,
        data: {}
        },    // [v3.46.0] 思维链案头（素材缝合第 3 层第十件）：缝 EPhone·xintuk
    //   思维链注入内核片与 UwU 思维链设置片（两片同族，合计 95292 字节 / 1993 行）。
    //   只把**一份条目册**收拾成可对账的账（条目 / 落点 / 接口 /
    //   锁定 / 字数），产可复制的要求文本（requestText）。
    //   四块不缝：① **不改写宿主提示词**（源自己拼系统提示与消息数组）；
    //   ② **不发请求不塞参数**（源写推理强度 / 思考预算 / 额外请求体）；
    //   ③ **不抠正文**（源按起止标记从回复里截出思考段并删掉）；
    //   ④ **不读宿主界面元素**（源满篇直读宿主元素）。
    //   四条偏离：① 位置不许塔平（源里首部与中段的非系统条目落成同一处）；
    //   ② 策略不许猜（源按模型名猜末尾预填策略，猜不出就默认助手预填）；
    //   ③ 参数不许静默丢（源对认不出的接口把思考参数整块丢掉）；
    //   ④ 锁定不许两边不同形（源装载时还有一段静默解锁）。
    //   写盘四条键走 ^cotdesk_ 前缀随会话隔离（条目册 / 配置 /
    //   要求草稿 / 动作台账四类分开存，源把四类全塞进
    //   一个宿主大对象，换角色后一起串味）。
    //   ★ 本件**不发请求、不改提示词、不抠正文、不注入条目**（裁定不等于注入）。
    /* [R30 · 第 15 组] cotdesk 入口已并进宿主页签，注册块删（模块本体与视图一行未删）。 */
    // [v3.47.0] 诊断案头（素材缝合第 3 层第十一件）：缝 ST-MyriadKnots
    //   的准备阶段诊断片与迁识词表片、st_bs_biotracker 的存档迁移片
    //   （三片同族，合计 20613 字节 / 379 行）。
    //   只把这三种事**读成一张可对账的体检单**（总体判定 / 六态逐格 /
    //   缺失栏位 / 迁移逐版计划 / 流水线逐格 / 逐处诊断 / 摘要文本）。
    //   五块不缝：① **不往错误对象上挂旁路**（源用 WeakMap 把步骤名挂在 Error 实例上）；
    //   ② **不从堆栈里抠定位**（源解析 stack 取文件 / 行 / 列）；
    //   ③ **不往答案里编失败原因**（源的技术细节是按错误名硬编的几行中文）；
    //   ④ **不就地改存档**（源的迁移函数直接写对象）；
    //   ⑤ **不改写宿主的任何键**。
    //   六条偏离：① 空不等于说不清；② 说不清不等于没发生；
    //   ③ 缺栏位不等于 0；④ 自订值不许覆盖；⑤ 迁移不许越版；
    //   ⑥ 条数与状态不许矛盾。
    //   写盘三条键走 ^diagdesk_ 前缀随会话隔离（存档原文 / 摘要草稿 /
    //   动作台账三类分开存，源把三类全挂在宿主大对象上，换角色后一起串味）。
    //   ★ 本件**不挂错误对象、不改存档、不写宿主任何字段**（裁定不等于动手）。
            /* [R30 · 第 7 组·诊断合并] diagdesk（诊断案头）入口已并进 diagnose（三档页签），此处不再单列。 */
    /* [R30 · 第 4 组·健康合并] uterus 入口已并进 health（五档页签），此处不再单列。 */

    /* [R30 · 第 15 组] memtable 入口已并进宿主页签，注册块删（模块本体与视图一行未删）。 */

    /* [R30 · 第 3 组·信息流合并] socialguard 入口已并进 weibo（九档页签），此处不再单列。 */
    {
        // [v3.50.0] 自由桌面布局案头（freehome）：缝合自 EPhone·xINOVO 自由主屏幕布局治理一族（free-home.js 1558 行 / 70 函数）。
        // 取两块：① 两套合法性门（显式坐标逐件验位 / 无坐标按序试装配）与占位三算（面积 / 标记 / 首个空位）；
        // ② 形状治理（app / folder≥2 / widget 三型与 wide 4x2·square 2x2 查表）与页数 30 / 页内 16 上限；
        // 不缝：拖拽手势与指针画布与底部抽屉（DOM 演出面）一律不进；
        // 偏离：问题逐因报出（源布尔一票否决看不出哪里坏）；
        // ★ 零手势、零画布、零定时器。
        id: 'freehome',
        name: '自由桌面布局案头',
        icon: '🧩',
        color: '#4a6848',
        badge: 0,
        data: {}
    },
    /* [R30 · 第 12 组·外观自定义合并] stickerdesk 入口已并进 widget（四档页签），此处不再单列。 */
        /* [R30 · 第 5 组·知识合并] lexiscore（词法评分案头）入口已并进 memory（六档页签），此处不再单列。 */
    /* [R30 · 第 4 组·健康合并] periodmath 入口已并进 health（五档页签），此处不再单列。 */
    /* [R30 · 第 11 组·日常小件合并] annidate（纪念日数学案头）入口已并进 daily（五档页签），此处不再单列。 */
    /* [R30 · 第 13 组·案头小件合并] cardtable（牌桌案头）入口已并进 focus（四档页签），此处不再单列。 */

    /* [R30 · 第 11 组·日常小件合并] summdesk（总结案头）入口已并进 daily（五档页签），此处不再单列。 */

    /* [R30 · 第 16~18 组] sullydesk 入口已并进宿主页签，注册块删（模块本体与视图一行未删）。 */
    {
        // [v3.54.0] 旅行记账案头（traveldesk）：缝合自 Perigee OS travel.js 的分账清算一族
        //   （toCNY 汇率折算 / 三型费用 shared·split·private / 余额计算 / 家庭归并 / 贪心内部清算双指针 / 外部债务表）。
        //   不缝：DOM 渲染 / confirm 弹层 / 宿主存储（AppState.data.travelData）/ 汇率源拉取（fetch）。
        //   偏离：账本经 JSON 贴回入账，不入表单逐笔录；上限 500 条 / 20 人；|差额|≤0.01 清零。
        id: 'traveldesk',
        name: '旅行记账案头',
        icon: '🧳',
        color: '#2a5a6a',
        badge: 0,
        data: {},
    },
    /* [R30 · 第 19 组] taskentry 入口已并进宿主页签，注册块删（模块本体与视图一行未删）。 */
    {
        // [v3.89.0 · 拓展计划 R-X5] 声明式工作流：把需要手动串联的几步先声明成一条流程，
        //   默认 dry-run（先预览再确认），写步只能委托真实 owner（通知 / 日历 / 存档台草稿 /
        //   财务账本）。不执行任意用户 JS：能跑的流程由内置声明表固定，没有步骤编辑器。
        //   零网络、零 AI、零外链；一条会话键 wf_runs 随会话隔离。
        id: 'workflow',
        name: '工作流',
        icon: '🧩',
        color: '#5a6a4a',
        badge: 0,
        data: {},
    },
    /* [R30 · 第 16~18 组] creationdesk 入口已并进宿主页签，注册块删（模块本体与视图一行未删）。 */
    /* [R30 · 第 16~18 组] backupdesk 入口已并进宿主页签，注册块删（模块本体与视图一行未删）。 */
    /* [R30 · 第 4 组·健康合并] caphealth 入口已并进 health（五档页签），此处不再单列。 */
    /* [R30 · 第 16~18 组] accessdesk 入口已并进宿主页签，注册块删（模块本体与视图一行未删）。 */
    {
        // [v4.48.0 · 第六期 R6-O1] 以事情为中心的手机：进行中事务的阶段 / 参与者 / 待决 / 动作引用。
        //   与「任务入口」（点过什么）/「剧情线」（账里有什么）分形：本 App 回答「这件事进行到哪一步」。
        id: 'affairs',
        name: '事务台',
        icon: '🗂️',
        color: '#6f7bb8',
        badge: 0,
        data: {},
    },
    /* [R30 · 合并第 1 组] comms（会话台）不再单独注册：入口收进 phone 的「会话」页签，
     *   index.js 侧由 phone 直接实例化 CommsApp；模块与测试原地保留。 */
    /* [R30 · 第 14 组·系统小件合并] iot（智能家居）入口已并进 workflow（四档页签），此处不再单列。 */
    /* [R30 · 第 14 组·系统小件合并] share（近场快传）入口已并进 workflow（四档页签），此处不再单列。 */
            // [v4.188.0] 情境通话声场：入口已并入 phone 的「声场」页签（R30 合并第 1 组），不再占注册项。
    /* [R30 · 第 3 组·信息流合并] social 入口已并进 weibo（九档页签），此处不再单列。 */
    {
        // [v4.188.0] 生活织机：重构自 cross-app-daily-life-fabric.js 的 100 行内核。
        //   源用四条正则猜事件、命中就编一段推介清单叙事、自己造 id。
        //   本件改成封闭词表 + 可审计规则表，注入只给事件计数；会话键走 ^daily_ 前缀。
        id: 'daily',
        name: '生活织机',
        icon: '🗓',
        color: '#34d399',
        badge: 0,
        data: {},
    },
    /* [R30 · 第 12 组·外观自定义合并] keyboard 入口已并进 widget（四档页签），此处不再单列。 */
    {
        // [v4.189.0] 牌型评估：从 apps/games/poker/poker-data.js 那 1038 行类里抽出
        //   **唯一可纯化**的评估面（_createDeck/_shuffle/_rankFive/_compareHands/...
        //   十个方法全是给定牌->给定结论）。类的其余 69 个方法动 this.state 做
        //   下注轮/盲注/AI/侧池，是有副作用的编排，本件只包无副作用的评估面。
        id: 'pokereval',
        name: '牌型评估',
        icon: '🃏',
        color: '#f43f5e',
        badge: 0,
        data: {},
    },
    {
        // [v4.189.0] 狼人杀规则：从 apps/games/werewolf/werewolf-data.js 那 1100 行类里
        //   抽出规则面（_assignRoles/_advanceNightStep/_checkWinCondition/...）。
        //   类持 state 且 _persist，是编排面；本件只做规则判定，一座 8 人空桌试算。
        id: 'wwrules',
        name: '狼人杀规则',
        icon: '🌚',
        color: '#8b5cf6',
        badge: 0,
        data: {},
    },
    {
        // [v4.190.0] 谁是卧底规则：从 apps/games/undercover/undercover-data.js 那 724 行类里
        //   抽出规则面（_shuffle/_advanceTurn/_resolveVotes/_splitSpeechSegments/...）。
        //   源类散落 6 处 Math.random，本件内核一律 rng 由调用方传：同一输入 => 同一局。
        id: 'ucrules',
        name: '谁是卧底规则',
        icon: '🕵',
        color: '#64748b',
        badge: 0,
        data: {},
    },
        /* [R30 · 第 6 组·文本试算器合并] bilifmt（B站换算）入口已并进 weibo（十一档页签），此处不再单列。 */
    /* [R30 · 第 10 组·音乐合并] musiccore（歌词与模式）入口已并进 music（四档页签），此处不再单列。 */
    {
        // [v4.159.0 · 第 2 层最后一件] LINE：1:1 / 群 / 官方三种房间 + 每房间消息环形上限 +
        //   已读回执（读到第几条，不是布尔）+ 贴图包（只有名字，没有图）。
        //   缝合自 nuo3/perigee 两侧的 LINE 模块（源 167474 字节，本机没有那份源 ⇒ 取机制、独立实现）。
        //   四处不缝：① 源自己发 fetch 拉贴图与历史（图床 URL）—— 本件零网络、零 URL；
        //   ② 源把「已读」做成布尔并写进宿主角色对象 —— 本件只记本会话的读游标，不碰角色；
        //   ③ 源起常驻定时器轮询新消息 —— 本件零定时器（消息由用户/宿主喂进来）；
        //   ④ 源按时间重排全局消息流（一份大数组）—— 本件按房间分账 + 环形上限，跨房间只出引用。
        //   会话键走 ^line_ 前缀，随会话隔离。
        id: 'line',
        name: 'LINE',
        icon: '💬',
        color: '#06c755',
        badge: 0,
        data: {},
    },
];

/* [v4.87.0] 桌面分层：核心 20 → 桌面直接可见；其余 → 「应用库」按类目收纳。
：核心 20 → 桌面直接可见；其余 → 「应用库」按类目收纳。
 *   为什么不删 id：删 id 就得同步删路由与存储前缀，用户已落盘的数据会成孤儿，
 *   而这些 App 本身是有真实功能的（见 config/app-library.js 头注）。
 *   不改 APPS 的数组长度 ⇒ registry-audit 的 R1 双向覆盖与 R3 计数闸全部不受影响。 */
decorateApps(APPS);

// 手机配置
export const PHONE_CONFIG = {
    brand: 'iPhone',
    model: 'iPhone 14 Pro',
    theme: 'light',
    wallpaper: DEFAULT_PHONE_WALLPAPER,
    defaultWallpaper: DEFAULT_PHONE_WALLPAPER,
    position: 'right',
    size: 'medium'
};
