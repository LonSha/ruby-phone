# R30 · App 合并与精简计划（先合并 → 再精简）

> 用户口径（2026-12-17）：**先合并同类，再精简薄壳，目标是十几个 App**。
> 本文只写「怎么减」，判据与门禁仍以 `CONTEXT.md` 为准。

## 一、现状读数（实测，2026-12-17）

| 项 | 数值 |
|---|---|
| App 目录 | 102 |
| `config/apps.js` 注册项 | 106 |
| `apps/` 内行数 | 503,745 |
| 全仓 js/mjs/css/html 行数 | 818,750 |
| 测试文件 | 724 |
| `npm run check` 门 | 29 |

体量头部：games 100,164 · wechat 80,217 · honey 44,898 · settings 19,962 ·
calendar 16,730 · wangxiang 15,317 · memory 14,451 · weibo 10,344 · asset 10,232。

**真正的问题不是「多」，是「同构重复 + 接线点太散」**：删一个 App 要同步改
六张注册表（config/apps.js、config/app-lazy-routes.js、config/app-consumption-matrix.js、
config/app-library.js、config/app-surfaces.js、index.js 的懒加载表）＋ phone.css 皮肤段
＋ 它自己的 tests。实测接线点数（同一份 git grep 口径）：

| App | 配置引用 | index.js | phone.css | tests |
|---|---|---|---|---|
| ledger | 25 | 0 | 7 | 47 |
| wallet | 22 | 0 | 1 | 34 |
| comms | 5 | 0 | 0 | 13 |
| call | 12 | 0 | 200 | 18 |
| xhs | 11 | 0 | 0 | 27 |
| bilibili | 11 | 0 | 0 | 43 |
| uterus | 4 | 0 | 0 | 37 |
| caphealth | 5 | 0 | 0 | 21 |

## 二、两步走（顺序不可换）

- **第 A 步「合并」**：同族只保留**一个入口**，被并的 App 目录删除，能力挂进保留者的页签/子视图。
  合并期间入口数下降但**能力不减**。
- **第 B 步「精简」**：合并没有价值的薄壳（500～600 行却挂 5～13 个测试文件的那些）直接删。

## 三、第 A 步：合并表（五组）

| 组 | 保留 | 吸收 | 可删行数 | 备注 |
|---|---|---|---|---|
| 信息流 | weibo | xhs · bilibili · pixiv · lofter · tieba · taobao · social · socialguard | 18,377 | moments 并进 wechat 的朋友圈，不算独立 App |
| 财务 | asset | wallet · ledger · accounting | 4,840 | asset 已有 engine/asset-ledger.js，账本内核不必重写 |
| 通讯 | phone | comms · call | 1,459 | phone 已有 phone-text-app / sms-popup，短信/通话各一页签 |
| 健康 | health | uterus · caphealth · periodmath · needsim | 8,257 | 四个子面折成 health 的四张卡片 |
| 知识 | memory | sourcebook · playbook · recall · lexiscore · magazine | 10,148 | 记忆/设定/检索同族，挂 memory 的子页签 |

合计 **43,081 行**（未计 test 与皮肤段的连带删除，实际删量更大）。

## 四、第 B 步：精简表（按组砍）

1. **玩法 / 娱乐组**（约 156,034 行）：games 100,164 · honey 44,898 · doujin · loverspace ·
   dirtytalk · cheat · theater · darknet · gacha · tarot。
   建议整组只留一个「小游戏」薄壳（或整组移除，待用户签字）。
2. **桌面小件 / 子系统**：widget · workflow · keyboard · regexfilter · iot · network ·
   security · backupdesk · accessdesk · timeweaver · avatarframe · stickerdesk ·
   achievement · share · punchcard · investigation · cardtable · annidate · daily ·
   summdesk · mood · focus · peek · usage · place · plotline · worldpulse。
   建议：并入 settings 的二级页，或直接删。
3. **诊断类不删**：diagnose · diagdesk 收进 settings 的「开发者诊断」二级页 ——
   删掉以后排障没有工具。

## 五、目标形态（十几个入口）

settings · wechat · weibo · album · diary · calendar · asset · memory · phone ·
music · reading · weather · clock · profile ＋（可选）games、diagnose。
即 **14～16 个**，与用户口径一致。

## 六、执行纪律

- **一次一组、一组一提交**：`合并组` 与 `删除组` 分开提交，单片可回退。
- 每组合并后按「**降规模后的门**」验证：不再跑保护被删 App 的 9684 条判据；
  只跑语法 / 导入 / 注册一致性 / 与被改文件相关的定向套件。
- 账本（`config/engine-ledger.js`、`tests/audit/file_size_ceiling.json`、
  `tests/audit/status-ledger.json`、`PLAN.md`）**按事实重压**，不许用 `--update` 抹平。
- **入口数 ratchet**：注册 App 数 106 → 14，每完成一组下调一次，**只许降不许升**。
- 第 A 步做完前不许新增 App；第 B 步做完前不许给被删 App 的目录加回代码。

## 七、不做的事

- 不重写 wechat —— 它是唯一的核心资产（80,217 行，71 处产品引用）。
- 不用「冻结账本」掩护红点：合并过程中出现的门红必须当次修掉或写进本文的欠账段。
