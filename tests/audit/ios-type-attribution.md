# iOS 字号 / 投影 / 渐变 归因账（106 个 App 全扫）

> 生成方式：`/home/user/probe-attr3.mjs` 在真 SillyTavern 宿主（`http://127.0.0.1:8000/`）+
> Chromium 无头（390x844）里真跑渲染，读 computedStyle 与 CSSOM 反查「谁写的这条」。
> 本文件由脚本按真读数写出，**不手抄**。

## 一、读数定义（口径跟着 iOS HIG 走，不跟着数字好看走）

| 列 | 含义 | 判据 |
|---|---|---|
| `tiny` | **< 11px** 的可见叶子文字 | iOS caption2 = 11pt 是 HIG 里最小合法文字档，低于它就是真缺陷 |
| `sub12` | **< 12px** 的可见叶子文字 | 含合法的 11px caption2，**只作参考，不判红** |
| `shadow` | 计算值 `box-shadow` 非 none 的可见元素数 | 只说明「有影」，不等于缺陷（见第四节的合法例外） |
| `grad` | 计算值 `background-image` 含 gradient 的可见元素数 | 同上 |

**口径变更史**（每次变更都写明原因，避免「换个尺子让读数好看」）：
`<13` → `<12` → `<11`。前两版把 iOS 合法的 12px caption1、11px caption2 都算成缺陷，
于是出现过「11px 抬到 12px、读数一点不降」的假象。现在两列并存：`tiny` 判缺陷，`sub12` 报参考。

## 二、读数可比性（这一节是本轮新增的硬约束）

**同一行数字必须满足四条，否则这条读数不可用：**

1. **量的是哪一层**：只量 `.phone-view-layer.phone-view-current`，且必须等到该层首子元素的
   类名**真的换成目标 App 的根节点**。固定等待 1100ms 会量到上一个 App 的残留层 ——
   本轮实测到 `focus` 被量成 `diagnose`（593 条）、`diagnose` 被量成 `usage`（41 条）。
   所以每行都带 `根类` 列：根类对不上就是串层，别拿它改 UI。
2. **样式表到位**：App 会自己 `new <link>` 挂样式（见第五节），量太早会把「还没加载」记成「字太小」。
   探针现在等「所有 `link[rel=stylesheet]` 的 `sheet` 非空」。
3. **网络静默**：App 打开时会拉 JS/数据。同一进程内 `honey` 曾读出 `8/1/0` 与 `5/4/2` 两组值，
   探针现在等 `networkidle` + 300ms，连跑两次一致才采信。
4. **不跨宿主重启比**：宿主重启会换端口/换配置（本轮端口从 8123 变 8000，`config.yaml` 里是 8000），
   深色皮肤与 v3 层会给同一元素加 inset/渐变。跨进程比 = 自造假红。

## 三、全量读数（106 个 App，按 tiny 降序）

| App | tiny(<11) | sub12(<12) | shadow | grad | 根类 |
|---|---|---|---|---|---|
| pokereval | 52 | 53 | 0 | 0 | `pe-root` |
| games | 22 | 24 | 16 | 16 | `games-app` |
| creationdesk | 14 | 43 | 0 | 0 | `cwb-root` |
| lofter | 11 | 34 | 1 | 0 | `lof-root` |
| gacha | 9 | 10 | 0 | 2 | `(none)` |
| backupdesk | 9 | 22 | 0 | 0 | `bk-root` |
| diagdesk | 6 | 19 | 0 | 0 | `dd-root` |
| place | 5 | 6 | 7 | 0 | `pl-root` |
| pixiv | 5 | 17 | 2 | 0 | `pxv-root` |
| shop | 5 | 8 | 1 | 0 | `shp-root` |
| memory | 4 | 5 | 1 | 1 | `mem-root` |
| tieba | 4 | 7 | 0 | 0 | `tb-app` |
| wechat | 4 | 4 | 0 | 0 | `wechat-app` |
| line | 3 | 5 | 3 | 0 | `ln-root` |
| timeweaver | 3 | 4 | 0 | 1 | `(none)` |
| album | 3 | 3 | 0 | 0 | `album-app` |
| tarot | 1 | 1 | 0 | 2 | `(none)` |
| taobao | 1 | 1 | 0 | 0 | `tbo-app` |
| wangxiang | 0 | 7 | 6 | 0 | `wangxiang-app` |
| honey | 0 | 2 | 5 | 4 | `honey-app` |
| asset | 0 | 6 | 5 | 0 | `as-root` |
| health | 0 | 6 | 4 | 3 | `hl-root` |
| playbook | 0 | 1 | 3 | 2 | `playbook-root` |
| loverspace | 0 | 11 | 3 | 0 | `lov-root` |
| avatarframe | 0 | 4 | 2 | 0 | `avf-root` |
| date | 0 | 9 | 2 | 0 | `dat-root` |
| ledger | 0 | 0 | 2 | 0 | `lg-root` |
| phone | 0 | 0 | 2 | 0 | `phone-call-main` |
| recall | 0 | 15 | 2 | 0 | `rcl-root` |
| usage | 0 | 5 | 1 | 7 | `uq-root` |
| achievement | 0 | 0 | 1 | 1 | `ach-root` |
| mofo | 0 | 1 | 1 | 1 | `mofo-app` |
| accounting | 0 | 2 | 1 | 0 | `ac-root` |
| block | 0 | 6 | 1 | 0 | `blk-root` |
| chars | 0 | 1 | 1 | 0 | `cs-root` |
| diary | 0 | 0 | 1 | 0 | `diary-app` |
| doujin | 0 | 0 | 1 | 0 | `djn-root` |
| kettle | 0 | 6 | 1 | 0 | `ktl-root` |
| magazine | 0 | 2 | 1 | 0 | `mgz-root` |
| music | 0 | 5 | 1 | 0 | `music-app` |
| peek | 0 | 22 | 1 | 0 | `pk-root` |
| profile | 0 | 1 | 1 | 0 | `pf-root` |
| pvdesk | 0 | 13 | 1 | 0 | `pvd-root` |
| regexfilter | 0 | 1 | 1 | 0 | `rgx-root` |
| soundkit | 0 | 4 | 1 | 0 | `snd-root` |
| traveldesk | 0 | 1 | 1 | 0 | `tv-root` |
| wallet | 0 | 2 | 1 | 0 | `wl-root` |
| widget | 0 | 5 | 1 | 0 | `wgt-root` |
| xhs | 0 | 5 | 1 | 0 | `xhs-root` |
| bilibili | 0 | 0 | 0 | 16 | `bl-root` |
| needsim | 0 | 24 | 0 | 6 | `nsm-root` |
| periodmath | 0 | 4 | 0 | 2 | `pm-root` |
| calendar | 0 | 7 | 0 | 1 | `yzp-calendar-app` |
| cheat | 0 | 2 | 0 | 1 | `ch-root` |
| dirtytalk | 0 | 2 | 0 | 1 | `dt-root` |
| graph | 0 | 0 | 0 | 1 | `gph-root` |
| weibo | 0 | 0 | 0 | 1 | `weibo-app` |
| accessdesk | 0 | 28 | 0 | 0 | `axd-root` |
| affairs | 0 | 1 | 0 | 0 | `af-root` |
| annidate | 0 | 3 | 0 | 0 | `ad-root` |
| archive | 0 | 8 | 0 | 0 | `arc-root` |
| bilifmt | 0 | 2 | 0 | 0 | `bf-root` |
| callscene | 0 | 1 | 0 | 0 | `call-root` |
| caphealth | 0 | 24 | 0 | 0 | `cph-root` |
| cardtable | 0 | 0 | 0 | 0 | `ct-root` |
| clock | 0 | 0 | 0 | 0 | `cl-root` |
| comms | 0 | 2 | 0 | 0 | `cm-root` |
| cotdesk | 0 | 2 | 0 | 0 | `cd-root` |
| daily | 0 | 2 | 0 | 0 | `daily-root` |
| diagnose | 0 | 0 | 0 | 0 | `dg-root` |
| diagnosereason | 0 | 2 | 0 | 0 | `dr-root` |
| focus | 0 | 0 | 0 | 0 | `fc-root` |
| freehome | 0 | 0 | 0 | 0 | `fh-root` |
| gamesprotocol | 0 | 2 | 0 | 0 | `gp-root` |
| honeytext | 0 | 0 | 0 | 0 | `ht-root` |
| iot | 0 | 5 | 0 | 0 | `iot-root` |
| keyboard | 0 | 1 | 0 | 0 | `kb-root` |
| lexiscore | 0 | 0 | 0 | 0 | `ls-root` |
| memtable | 0 | 8 | 0 | 0 | `mt-root` |
| mood | 0 | 2 | 0 | 0 | `mood-root` |
| musiccore | 0 | 1 | 0 | 0 | `mc-root` |
| musicdesk | 0 | 6 | 0 | 0 | `msd-root` |
| notifications | 0 | 3 | 0 | 0 | `(none)` |
| phonetext | 0 | 2 | 0 | 0 | `pt-root` |
| piggy | 0 | 4 | 0 | 0 | `pg-root` |
| plotline | 0 | 5 | 0 | 0 | `pn-root` |
| punchcard | 0 | 3 | 0 | 0 | `pch-root` |
| reading | 0 | 7 | 0 | 0 | `(none)` |
| search | 0 | 0 | 0 | 0 | `(none)` |
| settings | 0 | 0 | 0 | 0 | `settings-app` |
| share | 0 | 1 | 0 | 0 | `share-root` |
| social | 0 | 1 | 0 | 0 | `social-root` |
| socialguard | 0 | 0 | 0 | 0 | `sg-root` |
| sourcebook | 0 | 8 | 0 | 0 | `sbr-root` |
| stickerdesk | 0 | 0 | 0 | 0 | `sd-root` |
| sullydesk | 0 | 1 | 0 | 0 | `sd2-root` |
| summdesk | 0 | 0 | 0 | 0 | `sm-root` |
| taskentry | 0 | 0 | 0 | 0 | `te-root` |
| theater | 0 | 0 | 0 | 0 | `th-root` |
| ucrules | 0 | 11 | 0 | 0 | `uc-root` |
| uterus | 0 | 11 | 0 | 0 | `ud-root` |
| weather | 0 | 3 | 0 | 0 | `wth-root` |
| weibotext | 0 | 2 | 0 | 0 | `wt-root` |
| workflow | 0 | 34 | 0 | 0 | `wfl-root` |
| worldpulse | 0 | 3 | 0 | 0 | `wp-wrap` |
| wwrules | 0 | 9 | 0 | 0 | `ww-root` |

## 四、合法例外（这些读数**不该治**）

1. **扑克 / 牌面 / 抽卡 / 塔罗**：`pokereval 52`、`games 22`、`gacha 9`、`tarot 1` 的 <11px 是牌面与
   角标里的数字，是**图形尺寸**不是文字排版；抬字号会把牌面挤烂。判定：合法。
2. **iOS UITabBar 10pt**：`wechat 4` 的底栏四字标签，字号来自 token
   `--lt-ios-tabLabel-size: 10px`（`phone/design/lonsha-tokens-v3.css:38`）。
   这是 Apple 的真值，为了把读数刷成 0 而抬到 11px 反而更不像 iOS。判定：合法。
3. **发丝分隔线**：`inset 0 1px 0 <sep>` 这类 1px inset 是**分隔线**，不是拟物投影。
   `honey 5` 条 shadow 全属此类（另有 `--rp33-card-shadow`/`--rp33-shadow-1` 等 token，本身就是 iOS 极轻投影）。
4. **图像上的暗角遮罩**：`bilibili 16` 条渐变全是
   `linear-gradient(180deg, rgba(0,0,0,.55), rgba(0,0,0,0))` / `0deg .62` ——
   封面图上压文字用的 scrim，iOS 的标准做法。判定：合法。
5. **`COMPUTED-ONLY` 不等于找不到**：探针只反查 `background-image` 属性，
   而代码常写 `background:` 简写，于是读成 `COMPUTED-ONLY`。**这不代表没有来源**，
   要按 CSS 文本再核一遍（本轮 `bilibili` 就这样核出来的）。

## 五、架构发现：25 个 App 自己挂样式，绕过 `@layer`

`phone/design/rp-entry.css` 用 `@import ... layer(rp.apps)` 注册了 266 个样式投递，
但**25 个 App 的 JS 里另有 `link.href = new URL('./xxx.css')`**（`registry` 门的「JS 自注入 51」就是这批）。
后果：这些样式是**未分层**的，而未分层规则**天然压过任何 `@layer`** ——
所以 `honey` 运行时真正生效的是自挂的 `honey.css`（4606 行），而不是 rp-entry 里的 `honey.v4.css`。
本轮据此把 `honey` 的收口做在 `honey.css` 上，并把 `usage` 的 `COMPUTED-ONLY` 归因到它自挂的样式。

**这意味着「改了 v4 但界面没变」是常态**，改样式前先看这一行的 `shadow/grad/tiny` 明细里
写的到底是哪份文件（明细里带完整 href）。下一轮若要做收敛，方向是：
把自挂文件收编进 `layer(rp.apps)`，或给自挂文件加 `@layer` 声明（需要同时改 `_loadCSS` 的版本号）。

## 六、本轮（第二批）判定结论

| App | 动作 | 改前 → 改后（tiny） |
|---|---|---|
| `usage` | `usage.v4.css` 10/11px 抬到 11/12px；热力轴 9px → 11px | 30 → 5 |
| `taskentry` | `taskentry.v4.css` 10/11px 抬到 11/12px | 47 → 0 |
| `diagnose` | `diagnose.css` 的 `.dg-chip` 11px → 12px（574 条 chip 面） | 593 → 0 |
| `honeytext` | `honey-text.css` 的 `.ht-sub`/`.ht-out` 11px → 12px | 2 → 0 |
| `lofter` | `lofter.css` ≤10px → 11px | 34 → 0 |
| `pixiv` | `pixiv.css` ≤10px → 11px | 17 → 0 |
| `shop` / `place` / `taobao` / `line` | 同上（各自 css ≤10px → 11px） | 5/6/5/3 → 0 |
| `creationdesk` / `backupdesk` / `diagdesk` | 同上 | 43/22/19 → 0 |
| `memory` | `memory.css`/`memory.v4.css`/`graph.css` 9.5/10px → 11px | 4 → 0 |
| `album` / `tieba` | 各自 css ≤10px → 11px | 3/4 → 0 |
| `wechat` | 只抬 `wechat.v4.css` 里非底栏的 1 条；底栏 10px 按 HIG 保留 | 4（合法例外，不治） |
| `needsim` / `wangxiang` / `music` / `soundkit` / `sourcebook` / `kettle` / `musicdesk` / `pvdesk` / `calendar` / `weibo-text` / `phone-text` / `games-protocol` / `diagnose-reason` / `honey` | 明细里产出 ≤10px 的声明抬到 11px | 明细已归零 |
| `phone/design/legacy-phone.css` | 全局 `font-size: 10px` → 11px（170 处）：`place/taobao/line` 的 10px 全出自这里 | — |
| `timeweaver` | 用 `data-view-id=timeweaver-main` 核实归属；视图内 `.tw-curve-label`、`.tw-chip` 从 10px 调到 11px | 3 → 0 |
| `tarot` / `gacha` | 调整塔罗副标题、奖池数量与消耗提示 | 1 / 9 → 0 / 0 |
| `pokereval` | 可选牌面的 52 个点数从 10px 调到 11px | 52 → 0 |
| `games` | 大厅 12 条游戏说明从 10px 调到 11px；缩略图内的两张牌、四个 2048 字符与四个数独数字不变 | 22 → 10（均为插画字符） |
| `search` / `bilibili` / `doujin` / `place` 字号 | 上一批已处理；`place` 最终读数见下方复测 | — |

新增五页在 SillyTavern 1.19.1、390 × 844、浅色模式下用独立浏览器会话做前后对照。`tiny` 指当前图层中有尺寸的文本叶节点计算字号 `<11px`。五页的阴影与渐变计数前后不变。

**同口径复核：** 上表第二批的历史计数混有 `sub12`，不能直接当作 `<11px` 的前后对照。展开 `CSSImportRule.styleSheet` 后，发现 App 源样式与公共样式的同名规则仍有字号差异。对齐实际命中的 10 个选择器后，在相同首屏重测：`place` 5→0、`taobao` 1→0、`lofter` 11→0、`pixiv` 5→0、`diagdesk` 6→0、`creationdesk` 14→0、`backupdesk` 9→0、`line` 3→0。`wechat` 仍为 4，均为原有底栏标签；`usage` 的 `tiny=0`、`sub12=5`。本次未做全量 106 个 App 或深色模式验收。

`bilibili` 的 16 条 `grad`、`honey` 的 5 条 `shadow`/4 条 `grad`、`games` 的 16 条 `shadow`/`grad`、
`place` 的 7 条 `shadow`：**逐条核过来源后判为合法**（见第四节），不再改动。

## 七、探针自身的坑（踩过的，都写在这里）

1. `tiny` 起初用 `<13`：把合法 caption 算成缺陷 → 改 `<12` → 仍把 11px caption2 算成缺陷 → 改 `<11`。
2. 取「第一个 `.phone-view-layer`」= 桌面层，8 个 App 读数雷同 → 改 `.phone-view-current`。
3. 枚举面取桌面 `[data-app]` 只剩十来个入口（89 个无 category 的 App 被聚合成 7 个壳）
   → 改读 `config/apps.js` 的 `APPS` 真源（106 条）。
4. 固定等待 1100ms → 串层（`focus` 读成 `diagnose`）→ 改「等根节点类名变」。
5. 只等根节点 → 懒加载样式表还没到位（`honeytext` 读到 11px，实际 12px）→ 加等 `link.sheet`。
6. 只等样式表 → JS/数据仍在拉（`honey` 读出两组值）→ 加 `networkidle`。
7. 探针 URL 硬编码 8123，宿主重启后变 8000 直接 `ERR_CONNECTION_REFUSED` → 改 `ST_URL` 环境变量，默认 8000。

## 八、全量首屏验收（浅色与深色）

在 SillyTavern 1.19.1、RubyPhone 4.218.0 的本地工作区、390 × 844 视口下，从运行中的 `APPS` 读取 106 个应用。浅色、深色各使用独立浏览器上下文。每次采样核对面板的 `data-app-id`、`data-lonsha-theme`、当前图层以及非空文本读数。两种主题逐项命中相同图层。

| 模式 | 有效首屏 | 没有低于 11px 的文本 | 保留项 | 非例外小字 |
|---|---:|---:|---|---:|
| 浅色 | 106/106 | 104 | 微信底栏 4；游戏缩略图 10 | 0 |
| 深色 | 106/106 | 104 | 微信底栏 4；游戏缩略图 10 | 0 |

[完整读数](./ios-first-screen-readings.json)记录每项的图层、文本叶节点数、阴影、渐变和小字计数。阴影和渐变仅作对照，不是无障碍或视觉验收指标。此结果只针对首屏，不代表每个子页面或交互状态。

复跑：在装有当前工作区版本的本地测试宿主上，执行 `ST_URL=http://127.0.0.1:8000 REPORT=/tmp/ios-first-screen.json node tests/audit/ios-first-screen.mjs`。需要可导入的 `playwright-core` 和 Chromium；非默认安装可通过 `PW_MODULE` 和 `CHROME` 指定。
