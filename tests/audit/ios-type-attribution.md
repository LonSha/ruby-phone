<!-- 由 /home/user/probe-attr3.mjs 实测生成（390x844 浅色档，真宿主 8123） -->

# iOS 字号 / 投影 / 渐变 归因账（106 个 App 全扫）

**这份账是什么**：一个 App 一行，三列读数来自真渲染引擎的 computedStyle：

- `tiny`：可见叶子文字里 `font-size < 13px` 的个数；
- `shadow`：computed `box-shadow !== none` 的元素数；
- `grad`：computed `background-image` 含 gradient 的元素数。

**它不是「越小越差」的排行榜**。仓内已知三类合法小字，改到 13px 反而是另一种不像 iOS：

1. 底栏 / 页签标签 10-12px（iOS UITabBar 就是 10pt）；

2. 星期行 / 时间戳 / 注脚 11-12px（iOS caption）；

3. 装饰字形：扑克牌面上的 A/K 是 8px 的**图形**，不是文字；诊断类 App（diagnose 1292 条）
   的 11px chip 是密集读数面，抬到 13px 会把一屏读数挤成三屏。

**怎么用**：先看偏移明细里「谁写了这条」，再判它属于上面哪一类；只有真正文（一句话、
一个按钮文字、一条空态说明）才抬到 13px。判定完用同一支探针复量，读数变化写进提交信息。

**怎么重跑**：`node /home/user/probe-attr3.mjs`（每 App 一行明细，末尾给这张表）；
只想看几个：`ONLY=wechat,album node /home/user/probe-attr3.mjs`。

| App | tiny | shadow | grad |
|---|---|---|---|
| diagnose | 1292 | 0 | 0 |
| taskentry | 158 | 0 | 0 |
| search | 87 | 0 | 0 |
| pokereval | 57 | 0 | 0 |
| ucrules | 57 | 0 | 0 |
| creationdesk | 56 | 0 | 0 |
| doujin | 55 | 1 | 0 |
| bilibili | 53 | 0 | 16 |
| usage | 49 | 1 | 7 |
| archive | 49 | 0 | 0 |
| lofter | 47 | 1 | 0 |
| accessdesk | 40 | 0 | 0 |
| workflow | 39 | 0 | 0 |
| wwrules | 39 | 0 | 0 |
| games | 36 | 16 | 16 |
| soundkit | 35 | 1 | 0 |
| pixiv | 30 | 2 | 0 |
| caphealth | 30 | 0 | 0 |
| cotdesk | 30 | 0 | 0 |
| reading | 30 | 0 | 0 |
| backupdesk | 29 | 0 | 0 |
| needsim | 27 | 0 | 6 |
| pvdesk | 26 | 1 | 0 |
| peek | 22 | 1 | 0 |
| gacha | 22 | 0 | 2 |
| line | 20 | 3 | 0 |
| avatarframe | 20 | 2 | 0 |
| recall | 20 | 2 | 0 |
| tieba | 20 | 0 | 0 |
| diagdesk | 19 | 0 | 0 |
| loverspace | 18 | 3 | 0 |
| date | 17 | 2 | 0 |
| socialguard | 17 | 0 | 0 |
| music | 15 | 1 | 0 |
| gamesprotocol | 15 | 0 | 0 |
| sourcebook | 15 | 0 | 0 |
| place | 14 | 7 | 0 |
| widget | 14 | 1 | 0 |
| taobao | 14 | 0 | 0 |
| weather | 14 | 0 | 0 |
| kettle | 13 | 1 | 0 |
| shop | 13 | 1 | 0 |
| punchcard | 13 | 0 | 0 |
| chars | 12 | 1 | 0 |
| regexfilter | 12 | 1 | 0 |
| worldpulse | 12 | 0 | 0 |
| health | 11 | 4 | 3 |
| block | 11 | 1 | 0 |
| uterus | 11 | 0 | 0 |
| asset | 10 | 5 | 0 |
| xhs | 10 | 1 | 0 |
| daily | 10 | 0 | 0 |
| keyboard | 10 | 0 | 0 |
| periodmath | 9 | 0 | 2 |
| callscene | 9 | 0 | 0 |
| diagnosereason | 9 | 0 | 0 |
| iot | 9 | 0 | 0 |
| phonetext | 9 | 0 | 0 |
| weibotext | 9 | 0 | 0 |
| traveldesk | 8 | 1 | 0 |
| tarot | 8 | 0 | 2 |
| weibo | 8 | 0 | 1 |
| honeytext | 8 | 0 | 0 |
| memtable | 8 | 0 | 0 |
| mood | 8 | 0 | 0 |
| piggy | 8 | 0 | 0 |
| wangxiang | 7 | 6 | 0 |
| honey | 7 | 5 | 4 |
| calendar | 7 | 0 | 1 |
| annidate | 7 | 0 | 0 |
| freehome | 7 | 0 | 0 |
| musicdesk | 7 | 0 | 0 |
| plotline | 7 | 0 | 0 |
| share | 7 | 0 | 0 |
| memory | 6 | 1 | 1 |
| accounting | 6 | 1 | 0 |
| magazine | 6 | 1 | 0 |
| profile | 6 | 1 | 0 |
| bilifmt | 6 | 0 | 0 |
| musiccore | 6 | 0 | 0 |
| stickerdesk | 6 | 0 | 0 |
| mofo | 5 | 1 | 1 |
| wallet | 5 | 1 | 0 |
| album | 5 | 0 | 0 |
| cardtable | 5 | 0 | 0 |
| lexiscore | 5 | 0 | 0 |
| notifications | 5 | 0 | 0 |
| sullydesk | 5 | 0 | 0 |
| timeweaver | 4 | 0 | 1 |
| comms | 4 | 0 | 0 |
| summdesk | 4 | 0 | 0 |
| wechat | 4 | 0 | 0 |
| affairs | 3 | 0 | 0 |
| social | 3 | 0 | 0 |
| cheat | 2 | 0 | 1 |
| dirtytalk | 2 | 0 | 1 |
| playbook | 1 | 3 | 2 |
| diary | 1 | 1 | 0 |
| ledger | 0 | 2 | 0 |
| phone | 0 | 2 | 0 |
| achievement | 0 | 1 | 1 |
| graph | 0 | 0 | 1 |
| clock | 0 | 0 | 0 |
| focus | 0 | 0 | 0 |
| settings | 0 | 0 | 0 |
| theater | 0 | 0 | 0 |

### 偏移明细：games

```
S4  http://127.0.0.1:8123/scripts/extensions/third-party/ruby-phone/apps/games/poker/poker.css?v=1.0.2 ‖ .games-sudoku-lobby-art span ‖ rgba(141, 79, 40, 0.18) 0px 0px 0px 1px
S2  http://127.0.0.1:8123/scripts/extensions/third-party/ruby-phone/apps/games/poker/poker.css?v=1.0.2 ‖ .games-lobby-card ‖ rgba(0, 0, 0, 0.22) 0px 4px 9px
S2  http://127.0.0.1:8123/scripts/extensions/third-party/ruby-phone/apps/games/poker/poker.css?v=1.0.2 ‖ .games-board-lobby-art span:nth-child(2), .games-board-lobby-art span:nth-child(3) ‖ rgba(0, 0, 0, 0.25) 0px 0px 0px 1px inse
```

### 偏移明细：diagnose

```
T55  http://127.0.0.1:8123/scripts/extensions/third-party/ruby-phone/apps/diagnose/diagnose.css?v=1.0.0 ‖ .dg-chip ‖ 11px ‖ 11px ‖ 1/6
T50  http://127.0.0.1:8123/scripts/extensions/third-party/ruby-phone/apps/diagnose/diagnose.css?v=1.0.0 ‖ .dg-chip ‖ 11px ‖ 11px ‖ F6_lifecycle
T30  http://127.0.0.1:8123/scripts/extensions/third-party/ruby-phone/apps/diagnose/diagnose.css?v=1.0.0 ‖ .dg-chip ‖ 11px ‖ 11px ‖ F1_inject ·
```

### 偏移明细：place

```
S7  COMPUTED-ONLY rgba(0, 0, 0, 0.05) 0px 1px 2px 0px
T1  (inherited) ‖ 11px ‖ 未检测到 LonSha
T1  (inherited) ‖ 10px ‖ 已登记场所
```

### 偏移明细：wangxiang

```
S4  http://127.0.0.1:8123/scripts/extensions/third-party/ruby-phone/apps/wangxiang/wangxiang.css?v=20260712-order-arrival ‖ #phone-panel-content .phone-screen .wangxiang-primary-nav-icon ‖ rgba(92, 200, 255, 0.08) 0px 0px 9px ins
S1  http://127.0.0.1:8123/scripts/extensions/third-party/ruby-phone/apps/wangxiang/wangxiang.css?v=20260712-order-arrival ‖ #phone-panel-content .phone-screen .wangxiang-primary-nav-item.is-active .wangxiang-primar ‖ rgba(143, 224, 255, 0.18) 0px 0px 10px i
S1  http://127.0.0.1:8123/scripts/extensions/third-party/ruby-phone/apps/wangxiang/wangxiang.css?v=20260712-order-arrival ‖ #phone-panel-content .phone-screen .wangxiang-task-settings-open, #phone-panel-content .ph !imp ‖ rgba(92, 200, 255, 0.1) 0px 0px 10px ins
```

### 偏移明细：honey

```
S1  http://127.0.0.1:8123/scripts/extensions/third-party/ruby-phone/apps/honey/honey.css?v=4.218.0&r=20260902-avatar-gender ‖ .honey-nav ‖ rgba(255, 255, 255, 0.2) 0px 1px 0px ins
S1  http://127.0.0.1:8123/scripts/extensions/third-party/ruby-phone/apps/honey/honey.css?v=4.218.0&r=20260902-avatar-gender ‖ .honey-recommend-wrap ‖ rgba(255, 255, 255, 0.06) 0px 1px 0px in
S1  http://127.0.0.1:8123/scripts/extensions/third-party/ruby-phone/apps/honey/honey.css?v=4.218.0&r=20260902-avatar-gender ‖ .honey-pull-refresh-inner ‖ rgba(255, 255, 255, 0.12) 0px 1px 0px in
```

### 偏移明细：asset

```
S5  http://127.0.0.1:8123/style.css ‖ input[type="checkbox"] ‖ inset 0 0 2px 0 var(--SmartThemeShadowCo
T2  (inherited) ‖ 12px ‖ 资产
T1  (inherited) ‖ 11px ‖ 还没拿到剧情日期，这一期
```
