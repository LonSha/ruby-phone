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
    /* [R30 · 第 24~25 组] honeytext 入口已并进宿主页签，注册块删（模块本体与视图一行未删）。 */
            /* [R30 · 第 8 组·通话文本合并] phonetext（通话文本）入口已并进 phone（五档页签），此处不再单列。 */
    /* [R30 · 第 24~25 组] gamesprotocol 入口已并进宿主页签，注册块删（模块本体与视图一行未删）。 */
            /* [R30 · 第 7 组·诊断合并] diagnosereason（诊断归因）入口已并进 diagnose（三档页签），此处不再单列。 */
    /* [R30 · 第 24~25 组] mofo 入口已并进宿主页签，注册块删（模块本体与视图一行未删）。 */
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
    /* [R30 · 第 20~23 组] calendar 入口已并进宿主页签，注册块删（模块本体与视图一行未删）。 */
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
    /* [R30 · 第 20~23 组] graph 入口已并进宿主页签，注册块删（模块本体与视图一行未删）。 */
    /* [R30 · 第 24~25 组] peek 入口已并进宿主页签，注册块删（模块本体与视图一行未删）。 */
    /* [R30 · 第 3 组·信息流合并] bilibili 入口已并进 weibo（九档页签），此处不再单列。 */
    /* [R30] theater 入口已并进宿主页签，注册块删（模块本体与视图一行未删）。 */
    /* [R30 · 第 11 组·日常小件合并] mood（心境）入口已并进 daily（五档页签），此处不再单列。 */
    /* [R30 · 第 24~25 组] tarot 入口已并进宿主页签，注册块删（模块本体与视图一行未删）。 */
    {
        id: 'reading',
        name: '阅读',
        icon: '📖',
        color: '#b08968',
        badge: 0,
        data: {}
    },
    /* [R30 · 第 24~25 组] gacha 入口已并进宿主页签，注册块删（模块本体与视图一行未删）。 */
    /* [R30 · 第 16~18 组] timeweaver 入口已并进宿主页签，注册块删（模块本体与视图一行未删）。 */
    /* [R30 · 第 20~23 组] worldpulse 入口已并进宿主页签，注册块删（模块本体与视图一行未删）。 */
    // [v2.46.0] 地点图景：消费记忆插件的场所面（人在哪儿/谁在这个地方/到访与覆盖）
    /* [R30 · 第 20~23 组] place 入口已并进宿主页签，注册块删（模块本体与视图一行未删）。 */
    // [v2.47.0] 金手指：万界武库外挂库（抽出即入包，装配即生效）
    /* [R30 · 第 24~25 组] cheat 入口已并进宿主页签，注册块删（模块本体与视图一行未删）。 */
    // [v2.48.0] 撩语：聊骚语料词库（抽出即入包，装配即生效）
    /* [R30 · 第 24~25 组] dirtytalk 入口已并进宿主页签，注册块删（模块本体与视图一行未删）。 */
    /* [R30 · 第 2 组·财务合并] wallet 入口已并进 asset（四档页签），此处不再单列。 */
    /* [R30 · 第 20~23 组] profile 入口已并进宿主页签，注册块删（模块本体与视图一行未删）。 */
    /* [R30 · 第 20~23 组] plotline 入口已并进宿主页签，注册块删（模块本体与视图一行未删）。 */
    /* [R30 · 第 20~23 组] chars 入口已并进宿主页签，注册块删（模块本体与视图一行未删）。 */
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
    /* [R30 · 第 20~23 组] search 入口已并进宿主页签，注册块删（模块本体与视图一行未删）。 */
    /* [R30] notifications 入口已并进宿主页签，注册块删（模块本体与视图一行未删）。 */
    /* [R30 · 第 13 组·案头小件合并] usage（洞察）入口已并进 focus（四档页签），此处不再单列。 */
    /* [R30] diagnose 入口已并进宿主页签，注册块删（模块本体与视图一行未删）。 */
    /* [R30] focus 入口已并进宿主页签，注册块删（模块本体与视图一行未删）。 */
    /* [R30 · 第 2 组·财务合并] accounting（记账）入口已并进 asset（四档页签），此处不再单列。 */
    /* [R30 · 第 9 组·财务续篇] piggy（存钱罐）入口已并进 asset（六档页签），此处不再单列。 */
    /* [R30 · 第 14 组·系统小件合并] regexfilter（正则过滤）入口已并进 workflow（四档页签），此处不再单列。 */
    /* [R30 · 第 13 组·案头小件合并] punchcard（打卡）入口已并进 focus（四档页签），此处不再单列。 */
    /* [R30 · 第 12 组·外观自定义合并] avatarframe 入口已并进 widget（四档页签），此处不再单列。 */
    /* [R30 · 第 9 组·财务续篇] shop（商城）入口已并进 asset（六档页签），此处不再单列。 */
    /* [R30] block 入口已并进宿主页签，注册块删（模块本体与视图一行未删）。 */
    /* [R30 · 第 16~18 组] weather 入口已并进宿主页签，注册块删（模块本体与视图一行未删）。 */
    /* [R30 · 第 3 组·信息流合并] taobao 入口已并进 weibo（九档页签），此处不再单列。 */
    /* [R30 · 第 24~25 组] loverspace 入口已并进宿主页签，注册块删（模块本体与视图一行未删）。 */
    /* [R30 · 第 24~25 组] date 入口已并进宿主页签，注册块删（模块本体与视图一行未删）。 */
    /* [R30 · 第 3 组·信息流合并] lofter 入口已并进 weibo（九档页签），此处不再单列。 */
    /* [R30 · 第 3 组·信息流合并] pixiv 入口已并进 weibo（九档页签），此处不再单列。 */
        /* [R30 · 第 5 组·知识合并] magazine（杂志）入口已并进 memory（六档页签），此处不再单列。 */
    /* [R30 · 第 10 组·音乐合并] soundkit（音效盒）入口已并进 music（四档页签），此处不再单列。 */
        /* [R30 · 第 5 组·知识合并] recall（召回治理台）入口已并进 memory（六档页签），此处不再单列。 */
        /* [R30 · 第 5 组·知识合并] sourcebook（时光胶囊）入口已并进 memory（六档页签），此处不再单列。 */
    /* [R30] widget 入口已并进宿主页签，注册块删（模块本体与视图一行未删）。 */

    /* [R30 · 第 15 组] kettle 入口已并进宿主页签，注册块删（模块本体与视图一行未删）。 */
    /* [R30 · 第 4 组·健康合并] needsim 入口已并进 health（五档页签），此处不再单列。 */
    /* [R30 · 第 10 组·音乐合并] musicdesk（曲库案头）入口已并进 music（四档页签），此处不再单列。 */
    /* [R30 · 第 20~23 组] pvdesk 入口已并进宿主页签，注册块删（模块本体与视图一行未删）。 */
    /* [R30 · 第 20~23 组] doujin 入口已并进宿主页签，注册块删（模块本体与视图一行未删）。 */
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
    /* [R30] freehome 入口已并进宿主页签，注册块删（模块本体与视图一行未删）。 */
    /* [R30 · 第 12 组·外观自定义合并] stickerdesk 入口已并进 widget（四档页签），此处不再单列。 */
        /* [R30 · 第 5 组·知识合并] lexiscore（词法评分案头）入口已并进 memory（六档页签），此处不再单列。 */
    /* [R30 · 第 4 组·健康合并] periodmath 入口已并进 health（五档页签），此处不再单列。 */
    /* [R30 · 第 11 组·日常小件合并] annidate（纪念日数学案头）入口已并进 daily（五档页签），此处不再单列。 */
    /* [R30 · 第 13 组·案头小件合并] cardtable（牌桌案头）入口已并进 focus（四档页签），此处不再单列。 */

    /* [R30 · 第 11 组·日常小件合并] summdesk（总结案头）入口已并进 daily（五档页签），此处不再单列。 */

    /* [R30 · 第 16~18 组] sullydesk 入口已并进宿主页签，注册块删（模块本体与视图一行未删）。 */
    /* [R30 · 第 20~23 组] traveldesk 入口已并进宿主页签，注册块删（模块本体与视图一行未删）。 */
    /* [R30 · 第 19 组] taskentry 入口已并进宿主页签，注册块删（模块本体与视图一行未删）。 */
    /* [R30] workflow 入口已并进宿主页签，注册块删（模块本体与视图一行未删）。 */
    /* [R30 · 第 16~18 组] creationdesk 入口已并进宿主页签，注册块删（模块本体与视图一行未删）。 */
    /* [R30 · 第 16~18 组] backupdesk 入口已并进宿主页签，注册块删（模块本体与视图一行未删）。 */
    /* [R30 · 第 4 组·健康合并] caphealth 入口已并进 health（五档页签），此处不再单列。 */
    /* [R30 · 第 16~18 组] accessdesk 入口已并进宿主页签，注册块删（模块本体与视图一行未删）。 */
    /* [R30 · 第 20~23 组] affairs 入口已并进宿主页签，注册块删（模块本体与视图一行未删）。 */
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
    /* [R30 · 第 24~25 组] pokereval 入口已并进宿主页签，注册块删（模块本体与视图一行未删）。 */
    /* [R30 · 第 24~25 组] wwrules 入口已并进宿主页签，注册块删（模块本体与视图一行未删）。 */
    /* [R30 · 第 24~25 组] ucrules 入口已并进宿主页签，注册块删（模块本体与视图一行未删）。 */
        /* [R30 · 第 6 组·文本试算器合并] bilifmt（B站换算）入口已并进 weibo（十一档页签），此处不再单列。 */
    /* [R30 · 第 10 组·音乐合并] musiccore（歌词与模式）入口已并进 music（四档页签），此处不再单列。 */
    /* [R30] line 入口已并进宿主页签，注册块删（模块本体与视图一行未删）。 */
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
