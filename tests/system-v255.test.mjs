/**
 * system-v255.test.mjs — v2.55.0 懒加载单例重绑单一真源
 *
 * 背景：index.js 里「换会话 / 清当前数据 / 清全部数据」三条路径各自硬编码了一份
 *   19 个懒加载单例 App 的 onChatChanged 重绑清单（v2.23 起逐版手抄，v2.24/v2.46/
 *   v2.47/v2.49/v2.51/v2.52/v2.53 每加一个 App 都要记得补三份）。
 *   漏补其中任一份 = 该 App 在对应路径上静默串味（换会话写回旧数据 / 清数据后仍持旧数据），
 *   与 v2.54 修掉的「钩子接线静默失效」同属**不报错、不崩溃、只错数据**的缺陷形态。
 *
 * v2.55 改为表驱动单一真源：index.js 顶部 ST_PHONE_REBIND_APP_KEYS + 函数 rebindLazyApps()，
 *   三处路径一律只调 rebindLazyApps()。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
/* 全仓 JS 面（构造点可能不在 index.js）：一次采样，各 key 反复复用。只拿 apps/ config/ phone/ 与根目录的 .js，
 * 不扫 tests/（判据自己里的字面量不能当构造点，否则这条判据会自我满足）。 */
const REPO_JS = (() => {
  const out = [];
  const walk = (dir) => {
    for (const ent of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
      if (ent.name === 'node_modules' || ent.name.startsWith('.')) continue;
      const rel = dir ? dir + '/' + ent.name : ent.name;
      if (ent.isDirectory()) { walk(rel); continue; }
      /* ★ 跳过 `.__neg__.js`：那是别的判据套件临时落盘的「故意弄坏的真源码副本」
       *   （本仓负控制的既定约定）。它们读完就删，本文件若在采样时恰好看到、
       *   执行时又已被删，读文件就是 ENOENT —— 实测多文件并行时会把 A3 打红，
       *   而 A3 报的是「某 key 没有构造点」这种极误导的话。 */
      if (ent.name.endsWith('.js') && !ent.name.includes('.__neg__.')) out.push(rel);
    }
  };
  for (const top of ['apps', 'config', 'phone']) walk(top);
  for (const f of fs.readdirSync(root)) if (f.endsWith('.js')) out.push(f);
  return out;
})();

const idx = read('index.js');
const tblSrc = (idx.match(/ST_PHONE_REBIND_APP_KEYS = \[([\s\S]*?)\];/) || [])[1] || '';
const KEYS = [...tblSrc.matchAll(/'([A-Za-z0-9_]+)'/g)].map((m) => m[1]);

// ---------- A. 单一真源结构 ----------
test('A1 重绑表存在且非空', () => {
  assert.ok(tblSrc.length > 0, 'ST_PHONE_REBIND_APP_KEYS 未找到');
  assert.ok(KEYS.length >= 19, `keys=${KEYS.length}`);
});

test('A2 重绑表 key 无重复', () => {
  assert.equal(new Set(KEYS).size, KEYS.length, 'keys 有重复：' + KEYS.filter((k, i) => KEYS.indexOf(k) !== i));
});

test('A3 每个 key 都能映射到真实单例构造点（防拼写错误静默 no-op）', () => {
  /* [v3.61.0 · O6] 构造点面扩为「index.js 内联 ∪ 表字段对」：
   *   67 个懒加载 App 的 `window.VirtualPhone.X = new module.Y(` 已随表驱动搬进
   *   config/app-lazy-routes.js，那里 `key: "X"` 与 `cls: "Y"` 成对 —— 它就是该构造点
   *   在表中的形态（装配器 `new module[lazyRoute.cls](…)` 挂的正是 `[lazyRoute.key]`）。
   *   判断仍是「每个 key 必须真有构造点」，只是把「构造点在哪」扩到表；
   *   表缺席或行数不足即 fail-closed 抛（不静默放过）。 */
  const { parseLazyRoutes, LAZY_ROUTE_TABLE_REL } = require('./_lazy_routes.mjs');
  const rows = parseLazyRoutes(read(LAZY_ROUTE_TABLE_REL));
  /* [R30 · 第 11 组] 入口收敛到 70（懒加载表 58 行），下限与 tests/_lazy_routes.mjs 的
   *   MIN_ROWS 同源口径一起调到 52 —— 仍 fail-closed（0 行会被挡下）。 */
  /* [R30 · 第 26~28 组] 52 → 5：本下限量的是**懒加载表行数**，不是入口数。
   *   入口收敛到 16 个之后，其中 9 只走 index.js 内联分支（settings / daily / wechat /
   *   phone / music / album …），表里只剩 7 行 —— 与 tests/_lazy_routes.mjs 的 MIN_ROWS
   *   同源口径一起下调。仍 fail-closed：0 行、或解析器坏掉（只认到一两行）照样被挡下。 */
  assert.ok(rows.length >= 5, '表解析异常：只有 ' + rows.length + ' 行 —— 拒判');
  /* ★ 构造点的第三种形态（v4.114.0 补）：`window.VirtualPhone.X = new 具体类(` ——
   *   不经 `module.Y`、也不进懒加载表，直接在**实例文件里**绑上单例。
   *   实测案例：`lonshaBridge` 在 apps/memory/lonsha-bridge.js:493 写的是
   *   `window.VirtualPhone.lonshaBridge = new LonShaBridge(storage, memoryCore);`。
   *   旧写法只在 index.js 里找 `new module.` 或查懒加载表，于是它被判成「无构造点」——
   *   不是它没被构造，是判据只认一种写法。修法是把构造点面扫到全仓（仍要求「真有 new」，
   *   不放宽成「名字出现过就算」）。 */
  const skin = REPO_JS.map((p) => { try { return read(p); } catch (_e) { return ''; } }).join('\n');
  const miss = KEYS.filter((k) => {
    if (new RegExp('VirtualPhone\\.' + k + '\\s*=\\s*new\\s+module\\.').test(idx)) return false;
    if (new RegExp('VirtualPhone\\.' + k + '\\s*=\\s*new\\s+[A-Za-z_$]').test(skin)) return false;
    return !rows.some((r) => r.key === k);
  });
  assert.deepEqual(miss, [], '表内有 key 全仓无对应构造点（`window.VirtualPhone.X = new module.Y(...)` 或表内 key/cls 成对）：' + miss.join(','));
});

test('A4 rebindLazyApps 定义为函数且逐个安全调用', () => {
  const m = idx.match(/function rebindLazyApps\(\) \{([\s\S]*?)\n    \}/);
  assert.ok(m, 'rebindLazyApps 未定义');
  const body = m[1];
  assert.ok(body.includes('ST_PHONE_REBIND_APP_KEYS'), '未遍历表');
  assert.match(body, /try \{ phone\[key\]\?\.onChatChanged\?\.\(\); \} catch/, '缺少逐 App 容错（单 App 失败不应阻断其余）');
});

test('A5 表中每个 App 自身都实现了 onChatChanged', () => {
  const dirMap = {
    lineApp: 'line',
    tiebaApp: 'tieba', xhsApp: 'xhs', gachaApp: 'gacha', readingApp: 'reading', tarotApp: 'tarot',
    healthApp: 'health', achievementApp: 'achievement', playbookApp: 'playbook',
    bilibiliApp: 'bilibili', theaterApp: 'theater', placeApp: 'place', cheatApp: 'cheat',
    dtApp: 'dirtytalk', walletApp: 'wallet', profileApp: 'profile', plotlineApp: 'plotline',
    charsApp: 'chars', clockApp: 'clock', ledgerApp: 'ledger', assetApp: 'asset',
    graphApp: 'memory', memoryApp: 'memory',
    timeweaverApp: 'timeweaver', wangxiangApp: 'wangxiang',
    usageApp: 'usage',         // [v3.15.0] 洞察：读数现取（onChatChanged 只丢缓存、不强取）
    diagnoseApp: 'diagnose',  // [v2.99.0] 诊断中心（无状态，但仍实现了空的 onChatChanged）
    focusApp: 'focus',        // [v3.21.0] 番茄钟：换会话重取任务与记录（不持跨轮副本）
    accountingApp: 'accounting', // [v3.22.0] 记账：账户 / 流水 / 月度投影换会话重取
    piggyApp: 'piggy',        // [v3.25.0] 存钱罐：换会话丢缓存、余额与卡片从 storage 现取
    regexFilterApp: 'regexfilter', // [v3.26.0] 正则过滤器：换会话丢缓存，规则与预设从 storage 现取
    punchcardApp: 'punchcard', // [v3.26.0] 打卡：换会话重取卡片，不持跨轮副本（源按下标改项，本仓按项 id）
    avatarFrameApp: 'avatarframe', // [v3.27.0] 头像框：换会话必须丢未保存草稿（_mountsDirty）并重取挂载点
    shopApp: 'shop',           // [v3.27.0] 商城：换会话重取目录 / 车 / 订单，不持跨轮副本
    blockApp: 'block',         // [v3.27.0] 拉黑：换会话重取两本账（我拉黑谁 / 谁拉黑我）
    weatherApp: 'weather',     // [v3.27.0] 天气：换会话重取两份观测（角色所在地 / 你所在地）
    widgetApp: 'widget',       // [v3.28.0] 自定义组件：换会话必须丢未保存草稿（widget_draft）并重取组件库/桌面实例
    taobaoApp: 'taobao',       // [v3.29.0] 桃宝：换会话重取目录 / 车 / 订单 / 抓取记录，不持跨轮副本
    loverApp: 'loverspace',    // [v3.30.0] 恋爱空间：换会话丢草稿（足迹 / 情书 / 回答）与视图态（_replyTo / _focusDiary）并全量重取
    dateApp: 'date',           // [v3.31.0] 约会大作战：换会话丢草稿（场景三格 / 剧情与日志）与视图态（_current / _editScene）并全量重取
    lofterApp: 'lofter',       // [v3.34.0] 老福特：换会话丢草稿（短文批量 / 续章 / 评论 / 作者与文风格）与视图态并全量重取
    pixivApp: 'pixiv',         // [v3.35.0] Pixiv：换会话丢草稿（作品三格 / 续章正文 / 评论 / 插画登记 / 文风与作者）与视图态并全量重取
    magazineApp: 'magazine',   // [v3.36.0] 杂志：换会话丢稿件与译文与台账（视图态一并重置）并全量重取
    soundkitApp: 'soundkit',   // [v3.37.0] 音效盒：换会话丢配方草稿（音符表 / 名字 / 音量）、分享码与 CSS 探针并全量重取
    recallApp: 'recall',       // [v3.38.0] 召回治理台：换会话丢候选快照草稿与标签页详情态，四路配置 / 策略 / 台账全量重取
    sourcebookApp: 'sourcebook', // [v3.39.0] 时光胶囊：换会话丢存信表单草稿与贴回的回信草稿，信 / 策略 / 台账全量重取
    kettleApp: 'kettle',        // [v3.40.0] 对话水壶：换会话丢表单字段与要求文本草稿与详情态，记录 / 策略 / 台账全量重取
    needsimApp: 'needsim',      // [v3.41.0] 需求沙盘：换会话丢愿望表单字段与台账保留数草稿，需求 / 池子 / 记忆与愿望 / 台账四格全量重取
    musicdeskApp: 'musicdesk',  // [v3.42.0] 曲库案头：换会话丢贴回的回信与要求文本草稿与队列上限 / 台账保留数，曲库 / 歌词 / 来源读数 / 台账四格全量重取
    pvdeskApp: 'pvdesk',        // [v3.43.0] PV 案头：换会话丢贴回的分镜脚本 / 歌词与要求文本草稿与时长 / 主行上限 / 宽素材开关，题面 / 台账 / 歌词 / 策略四格全量重取
    doujinApp: 'doujin',        // [v3.44.0] 同人商店 · 柜台：换会话丢贴回的商品原文 / 二手在售原文与要求文本草稿，店头（含存档）/ 市场 / 收银台 / 台账四格全量重取
    archiveApp: 'archive',      // [v3.45.0] 存档台：换会话丢贴回的包原文与要求文本草稿，已收包 / 对账面 / 要求草稿 / 动作台账四格全量重取
    cotdeskApp: 'cotdesk',      // [v3.46.0] 思维链案头：换会话丢贴回的条目册与配置与要求文本草稿，条目册 / 配置 / 要求草稿 / 动作台账四格全量重取
    diagdeskApp: 'diagdesk',   // [v3.47.0] 诊断案头：换会话丢贴回的存档与摘要草稿，存档原文 / 摘要草稿 / 动作台账三格全量重取
    uterusApp: 'uterus',       // [v3.48.0] 子宫画板：换会话丢贴回的角色状态与读数文本，状态原文 / 动作台账两格全量重取
    memtableApp: 'memtable',   // [v3.49.0] 结构化记忆案头：换会话丢贴回的模板与更新包，模板库 / 数据 / 更新包 / 台账四格全量重取
    socialguardApp: 'socialguard',  // [v3.50.0] 熟人可见性案头：换会话丢帖子库与人脉册，四格全量重取
    freehomeApp: 'freehome',        // [v3.50.0] 自由桌面布局案头：换会话丢布局与台账，两格全量重取
    stickerdeskApp: 'stickerdesk',  // [v3.50.0] 表情包册案头：换会话丢册与分类，三格全量重取
    lexiscoreApp: 'lexiscore',      // [v3.50.0] 词法评分案头：换会话丢词条库与台账，两格全量重取
    periodmathApp: 'periodmath',    // [v3.51.0] 周期数学案头：换会话丢周期记录与设置，两格全量重取
    annidateApp: 'annidate',        // [v3.51.0] 纪念日数学案头：换会话丢条目册与预警幂等，两格全量重取
    cardtableApp: 'cardtable',      // [v3.51.0] 牌桌案头：换会话丢牌组与台账，三格全量重取
    summdeskApp: 'summdesk',        // [v3.52.0] 总结案头：换会话丢记忆册与双游标，两格全量重取
    sullydeskApp: 'sullydesk',      // [v3.53.0] SullyOS 治理案头：换会话丢审计读数与台账，两格全量重取
    traveldeskApp: 'traveldesk',    // [v3.54.0] 旅行记账案头：换会话丢账本与台账，两格全量重取
    taskentryApp: 'taskentry',      // [v3.65.0] 任务入口：换会话必须丢筛选态（_cap）与台账挤掉计数（_dropped，都是实例态），收藏与台账随会话重取
    workflowApp: 'workflow',        // [v3.89.0] 工作流：换会话必须丢展开态（_openId）与提示行，
                                    //            运行台账由咽喉下一次 render 重取
    creationdeskApp: 'creationdesk', // [v3.90.0] 创作台：换会话必须丢选中素材 / 目标 / 敏感标记 / 提示行（上一个
                                          //            角色的选中项不能留着），素材与台账由咽喉重取
    backupdeskApp: 'backupdesk',        // [v3.91.0] 备份恢复：换会话必须丢选中范围（四维勾选）与提示行，
                                    //            键枚举与台账由咽喉重取（备份范围含会话面，不能带着别人的选择）
    accessdeskApp: 'accessdesk',    // [v3.93.0] 无障碍操作台：换会话必须丢提示行与预览档（都是实例态）；
                                    //             三个设置键走 ^sys_ 前缀随会话隔离，档位属性由咽喉下一次 render 重写。
    caphealthApp: 'caphealth',      // [v3.92.0] 能力体检：换会话必须丢提示行与已生成的报告（都是实例态）；
                                    //            六项能力观测是**设备级**读数（本机 / 宿主 / 插件共用），
                                    //            不随会话变 —— 由咽喉下一次 render 现采
    searchApp: 'search',            // [v3.58.0] 全局搜索：换会话作废在跑的全历史扫描（_scanGen）并重对齐宿主源表
    gamesApp: 'games',
    musicApp: 'music',             // [v4.103.0 · R13-O9] 音乐：换会话必须重扫当前会话卡片并刷新悬浮窗——
                                    //             否则 B 会话的悬浮窗还挂着 A 会话的曲目
    worldpulseApp: 'worldpulse',    // [v4.103.0 · R13-O9] 世界脉搏：换会话必须重绑楼层监听并重校基线
                                    //             （实例跨会话复用，旧基线会把 B 会话的楼层按 A 判定）
    lonshaBridge: 'memory',         // [v4.103.0 · R13-O9] 上游桥：换会话只把 _bm25Dirty 置真（表驱动三路径同一出口）
              // [v4.103.0 · R13-O9] 游戏厅：换会话必须丢回合态并重取八款游戏台账
    affairsApp: 'affairs',          // [v4.48.0·第六期 R6-O1] 事务台：换会话必须丢上一次动作归因（_lastAction）
                                    //             与页签（都是实例态），事务 / 参与者 / 待决由咽喉下一次 render 重取
    commsApp: 'comms',              // [v4.49.0·第六期 R6-O2] 会话台：换会话必须丢选中会话与输入草稿（都是实例态），
                                    //             消息 / 来电 / 漏接 / 短信四路都随会话重取（不能把别人的草稿带过来）
    iotApp: 'iot',                  // [v4.199.0] 智能家居中枢：设备状态是会话数据（关键 iot_state 命中 /^iot_/），
                                    //            换会话必须整份重取，A 会话的房间读数不能留在 B
    shareApp: 'share',            // [v4.187.0] 近场快传：有 destroy 出口，读数随会话走
    callApp: 'call',              // [v4.188.0] 情境通话：同上
    socialApp: 'social',          // [v4.188.0] 朋友圈：同上
    dailyApp: 'daily',            // [v4.188.0] 生活织机：同上
    keyboardApp: 'keyboard',      // [v4.188.0] 口癖联想：同上
    pokerEvalApp: 'games/poker',  // [v4.189.0] 牌型评估：试算台（子目录）
    wwRulesApp: 'games/werewolf', // [v4.189.0] 狼人杀规则：试算台（子目录）
    ucRulesApp: 'games/undercover', // [v4.190.0] 谁是卧底规则：试算台（子目录）
    biliFmtApp: 'bilibili',       // [v4.190.0] B 站换算：试算台
    musicCoreApp: 'music',        // [v4.190.0] 歌词/播放模式：试算台
    weiboTextApp: 'weibo',        // [v4.191.0] 微博文本解析：试算台
    honeyTextApp: 'honey',        // [v4.191.0] 蜜语文本清洗：试算台
    phoneTextApp: 'phone',        // [v4.192.0] 通话文本归一：试算台
    gamesProtocolApp: 'games',    // [v4.192.0] 游戏协议解析：试算台
    diagnoseReasonApp: 'diagnose', // [v4.192.0] 诊断归因：试算台
  };
  // 同一目录下可能有多份 *-app.js（apps/memory/ 下 memory-app.js 与 graph-app.js 并存），
  // 须按 key 精确命中对应文件，否则文件系统顺序可能先命中错的那个而假绿。
  const fileOverride = { graphApp: 'graph-app.js', memoryApp: 'memory-app.js', lonshaBridge: 'lonsha-bridge.js',
    pokerEvalApp: 'poker-eval-app.js', wwRulesApp: 'werewolf-rules-app.js', ucRulesApp: 'undercover-rules-app.js',
    biliFmtApp: 'bili-format-app.js', musicCoreApp: 'music-core-app.js', weiboTextApp: 'weibo-text-app.js',
    honeyTextApp: 'honey-text-app.js', phoneTextApp: 'phone-text-app.js', gamesProtocolApp: 'games-protocol-app.js', diagnoseReasonApp: 'diagnose-reason-app.js' };
  const missing = [];
  for (const k of KEYS) {
    const dir = dirMap[k];
    assert.ok(dir, `新 App ${k} 未登记 dirMap（本测试需同步扩展）`);
    let f = fileOverride[k];
    if (!f) f = fs.readdirSync(path.join(root, 'apps', dir)).find((n) => n.endsWith('-app.js'));
    assert.ok(f, `${dir} 无 *-app.js`);
    const s = fs.readFileSync(path.join(root, 'apps', dir, f), 'utf8');
    if (!/\n\s*onChatChanged\s*\(/.test(s)) missing.push(k);
  }
  assert.deepEqual(missing, [], '表中 App 未实现 onChatChanged：' + missing.join(','));
});

// ---------- B. 三处路径接线 ----------
test('B1 三处 rebbind 调用点（换会话 / 清当前数据 / 清全部数据）', () => {
  const calls = [...idx.matchAll(/( *)(?:window\.VirtualPhone\.)?rebindLazyApps\(\);/g)];
  assert.equal(calls.length, 3, `实际 ${calls.length}`);
  assert.ok(calls.every((m) => m[1].length % 4 === 0), '缩进均为 4 空格倍数：' + calls.map((m) => m[1].length).join('/'));
});

test('B2 换会话路径：rebindLazyApps 紧邻 wechatApp = null 之前', () => {
  const rb = idx.indexOf('rebindLazyApps();');
  const wx = idx.indexOf('window.VirtualPhone.wechatApp = null;', rb);
  assert.ok(rb > 0, 'rebindLazyApps 未找到');
  assert.ok(wx > rb, 'wechatApp = null 未在 rebind 之后');
  assert.ok(wx - rb < 200, `gap=${wx - rb}，疑似脱离单例缓存清理块`);
});

test('B3 clearCurrentData / clearAllData 路径均接入', () => {
  for (const key of ['clearCurrentData', 'clearAllData']) {
    assert.ok(new RegExp(key + '[\\s\\S]{0,4000}rebindLazyApps\\(\\);').test(idx), `${key} 路径未接入`);
  }
});

test('B4 旧的三份硬编码清单已彻底移除（防回归）', () => {
  const leftovers = [...idx.matchAll(/window\.VirtualPhone\.\w+App\?\.onChatChanged\?\.\(\);/g)].map((m) => m[0]);
  assert.deepEqual(leftovers, [], '仍有硬编码重绑调用：' + leftovers.join(' | '));
});

// ---------- C. 版本同源 ----------
test('C1 version 格式（最新版由最新套件锚定）', () => {
  const v = JSON.parse(read('manifest.json')).version;
  assert.match(String(v), /^\d+\.\d+\.\d+$/);
});

test('C2 四源同源', () => {
  const v = JSON.parse(read('manifest.json')).version;
  assert.equal(JSON.parse(read('package.json')).version, v);
  const m = read('index.js').match(/const ST_PHONE_VERSION = '([^']+)'/);
  assert.ok(m, 'ST_PHONE_VERSION 未找到');
  assert.equal(m[1], v);
  const log = JSON.parse(read('update-log.json'));
  assert.equal(log.latest, v);
  assert.ok(Object.prototype.hasOwnProperty.call(log.versions, v), `update-log 缺 ${v} 条目`);
});

test('C3 items 逐字同源（index.js 与 update-log）', () => {
  const v = JSON.parse(read('manifest.json')).version;
  const log = JSON.parse(read('update-log.json'));
  const from = idx.indexOf('ST_PHONE_CURRENT_UPDATE = {');
  const to = idx.indexOf('防重复加载检查', from);
  assert.ok(from > 0 && to > from, 'ST_PHONE_CURRENT_UPDATE 未找到');
  const body = idx.slice(from, to);
  const items = [...body.split('\n')]
    .map((l) => l.trim())
    .filter((l) => l.startsWith('"'))
  // [v2.69.0 修复] 原判据是「逐行剥引号」，隐含假设「串内无转义引号」：
  //   条目里出现 ".get(\"active\")" 这类内容时会剥出残留 \" ⇒ 假红灯（内容其实逐字同源）；
  //   条目跨行时后几条漏比 ⇒ 假绿灯。改为**真解析字符串字面量**，escape 语义由语言保证。
    .map((l) => JSON.parse(l.replace(/,\s*$/, '')));
  const logItems = log.versions[v].items;
  assert.ok(items.length > 0, 'index.js items 未解析到');
  // [v3.54.0 修复] 公告块为累积式（历版本 items 新在前），update-log 每版仅当版 items：
  //   原判据 logItems.slice(0, items.length) 方向写反 —— 拿整块 67 条去跟当版 6 条比，
  //   公告块一旦累积即必然红（历史三版 3.52/3.53/3.54 头部 6 条均与当版逐字一致，纯方向缺陷）。
  //   真实契约是「update-log 当版 = 公告块头部前缀」，改前缀方向比对（与 D8 公共前缀口径一致）。
  assert.deepEqual(items.slice(0, logItems.length), logItems, 'items 未逐字同源（update-log 当版应为公告块头部前缀）');
});

test('C4 v255 条目记录本轮变更（锚定自身版本，不随升版漂移）', () => {
  const items = JSON.parse(read('update-log.json')).versions['2.55.0'].items.join('\\n');
  assert.match(items, /rebindLazyApps|重绑/);
});

console.log('\\nv255 done');
