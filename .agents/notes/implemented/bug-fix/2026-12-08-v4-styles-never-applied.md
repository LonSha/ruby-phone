# Agent Note: App 外观「改了没变化」的真因 —— v4 样式表从未参与层叠

Status: implemented

## Problem

用户反复反馈同一件事：「微信这些 App 做的最多，为什么还是原本的垃圾样子」「桌面做了这么久一点变化都没有」。

仓库表面上不缺 UI 工作：`apps/*/` 下 102 个目录里有 **79 个 `.v4.css`**，`phone/design/rp-entry.css` 里也有 **89 条对应 `@import`**。这正是最容易误导人的状态——「样式写了、入口也登记了」，看起来只差审美。

真宿主（Chromium 131 / 390×844 / rp-entry.css 全链）逐步量出来的事实：

1. **下载了**：Performance API 显示 90 个 CSS 资源、其中 **68 个 `.v4.css`** 拿到 HTTP 200。
2. **没成为样式表**：`document.styleSheets` 里 `.v4.css` 数量 = **0**。
3. **v4 一条都没参与层叠**：在微信页收集所有匹配 `.wechat-app` 的规则，共 11 条，**全部来自 `wechat.v3.css`**（层 `rp.skins.roles` / `rp.skins.remap`），v4 零条。
4. **计算值证伪**：`.wechat-app` 的 `font-size` = **15px**，而 `wechat.v4.css` 写的是 `16px` ⇒ v4 没赢。
5. **对照组**：手动插一条 `<link href=wechat.v4.css>`，`onload` 立刻触发，`document.styleSheets` 出现 `wechat.v4.css`，`ruleCount = 1`（那个 `@layer rp.skins.curated { … }` 块）。

即：`@import` 那条链**拿到了字节但没产出规则**。这不是样式写得不好，是投递层失效。于是每一版 UI 改动都「看起来没有变化」——而所有源码级判据（类名在不在、规则写没写）全绿。

## Decision

### 1. 不再依赖 `@import`，改为运行时 `<link>` 投递

新增 `config/style-v4-delivery.js`：

- `V4_SHEETS`：登记表（appId → css 路径 → linkId）。名字与目录不一致的走 `V4_CSS_OVERRIDES`（实测抓到 `apps/call/` 下只有 `callscene.v4.css`）。
- `deliverV4(plan, opts)`：插 `<link id=rp-v4-<appId> rel=stylesheet>`，**返回 receipt** `{appId, loaded, href, reason, ruleCount}`，永不 reject。
  - `ruleCount` 是「拿到字节 ≠ 产出规则」的唯一可机检差别 —— 只报 `loaded` 会把本 bug 原样藏回去。
  - `reason` 区分 `load` / `already-present` / `error` / `timeout` / `no-dom` / `no-plan` / `throw:*`，失败**不静默**。
- `deliverV4All(appIds)`：批量并发，一条失败不影响其他条。
- `v4DeliverySelfCheck()`：表自洽（重复 id / 路径与 id 不符 / linkId 规则），期望路径按 override 算。

### 2. 接在 `ensureApp`（每次打开 App 的唯一中枢）

`index.js` 里 `ensureApp` 原本只调 `theme.ensureAppSkin(appId)`（那条链只加载 v3 皮肤）。在同一函数里补一行 v4 投递，与皮肤共用同一个 appId 来源，不新增监听器、不改监听器总数账。

投递模块与 `theme-controller` 同批 import，避免每开一个 App 再 `await` 一次。

### 3. 顺手修掉三处「几何契约」缺陷（都用真读数定位）

- **聚合壳变成一堆色块**：`rp-app-shell.css` 的 `[class*="-cell"] { min-height: 52px }` 命中了 `.cluster-preview-cell`（42×42 容器里的 1/4 格）。实测格子被撑成 15×47、第 3/4 格 y=195 整个跑出容器。把它加进既有否定清单，并在 `rp-home-fix.css` 里用 `minmax(0,1fr)` + 绝对定位锁死格内图片 ⇒ 格子回到 15×15 正方形。
- **相册标题压住按钮**：`.album-title` 是 **34px**（v3 皮肤的 `largetitle`），标题盒 x=165..225，而按钮组从 x=203 起 ⇒ **重叠 22px**。改成导航栏居中 17px/600（iPhone 照片的导航栏标题形态），重叠归零，≥20px 大字清零。
- **日历图标比例失控**：`--rp3-cal-day-size: 32px` 写死绝对值，而小屏图标底只有 47×47 ⇒ 日号占 68%。改为 `clamp(15px, 40cqw, 30px)` + 给图标底加 `container-type: inline-size`，内容盒 18×41 → **13×27**。

### 4. 判据（9/9，含负控制）

`tests/style-v4-delivery.test.mjs`：表自洽 / 计划查得到与查不到 / 真投递拿到 receipt / 幂等（同 App 两次只一条 link）/ 失败不吞 / 无 DOM 不抛 / 未登记给 `no-plan` / **登记表与磁盘同源** / `index.js` 真接线（且必须在 `ensureApp` 附近）。

其中 D8 当场抓到本表的真实错误（`call` 的文件名），并因此改成「按表里实际写的 css 路径判」——否则「表写错、判据也按同一套错规则算」会一起绿。

## Alternatives considered

**A. 继续修 `@import`，直到它在宿主里生效。**
最强理由：根上解决，改一处所有 89 个 App 都受益。
否掉原因：89 条 `@import` 全部位于首个普通规则之前，语法合法；字节也确认下载了。要定位到「为什么不产出规则」需要读宿主 CSSOM 内部行为，而且它可能随宿主版本变化。**运行时 `<link>` 是已实测可行的路径**（对照组当场见效），先让用户看到变化，比继续考古更有价值。

**B. 把 v4 规则合并进 `wechat.v3.css`（或把 v3 删掉）。**
最强理由：少一层，不用投递。
否掉原因：v3 皮肤由另一条链按需加载且服务其他 App；合并会让「哪条规则来自哪版」彻底不可辨，下一次再出问题更难查。

**C. 提高 v4 选择器特异性（加 `!important` / 叠 id）。**
最强理由：不改投递层，看起来最快。
否掉原因：`F1` 已经证明 v4 的 11 条规则里**一条都没进入样式表**。没进入层叠的规则，特异性再高也不参与——这条路完全无效，只会制造「我改了但没用」的第二次困惑。

**D. 只改 `rp-entry.css` 的写法（比如换成多层嵌套 `@import`）。**
最强理由：改动集中在一个文件。
否掉原因：无法在无真宿主的情况下验证；而 `<link>` 投递的每个 receipt 都带 `ruleCount`，**可被判据在桩 DOM 下验**，不依赖宿主内部行为。

## Consequences

收益：

- 微信（以及所有登记 App）的 v4 样式**第一次真正参与层叠**。同一场景实测：`font-size` 15px → **16px**；`#EDEDED` 的出现位置从「只有 inline」变成 **`wechat.v4.css` + inline**。
- 每条投递都有可读 receipt，`ruleCount` 让「下载了但没生效」这类问题下次直接可判，不必再靠人工考古。
- 三处桌面/相册/日历的几何缺陷有了**真实读数**（重叠 22px、格子 15×47、内容盒 18×41）作为回归基线。

代价与限制：

- 投递是按 App 打开触发（懒加载），所以**首次打开**会有一次样式请求；已加载的复用 `already-present`，不重复插。
- v4 现在与 v3 皮肤**同时存在**。v4 在 `rp.skins.curated`（层序最后），理应压过 v3 的 `remap`/`roles`；但这是层序契约，不是本次能穷举证明的——**仍需逐 App 真机复核**。
- 以桌面路由为口径，106 个入口中 79 个有独立 App v4 文件；另有 10 个试算工具使用 `rp-app-shell.css` 的共用样式。其余 17 个没有独立 v4，不以开屏通过代替逐页外观验收。
- 79 份文件分别由 67 条公共投递计划和 12 个自注入视图负责。`callscene` 是路由名，`call` 是目录；旅行记账保留视图自注入。此前仅按入口 import 表判断 11 份样式投递不到是不成立的。
- 更关键的跨 App 问题发生在加载之后：`adoptLink` 会禁用没有 `@layer` 的 App 样式，转存到 `rp.apps`。这适用于旧样式，不适用于有意保留原层级的 v4。不得以是否出现在 document.styleSheets 顶层来判断 @import 是否生效；它只列出直接样式表，导入表要递归遍历 CSSImportRule.styleSheet。跨 App 回归以真实路由开屏、独立 link 未被禁用、规则非空及重点控件计算值为准。
- Chromium 131（390×844）逐开 106/106 个入口；79/79 份独立 v4 有且仅有一份启用的直接样式表。10 个共用工具页的标题实测为 18px，7 个命令网格的按钮高度为 44px。

## Testing

```
node --test tests/style-v4-delivery.test.mjs        # 9/9
node tests/browser/run-scenario.mjs tests/browser/scenarios/home-render.scen.js   # 8/8 无回归
```

`tests/browser/scenarios/wechat-v4.scen.js` 从桌面图标进入微信，使用双向文本消息夹具。Chromium 131（390×844）中，会话行从 61px 到 64px，底栏从 62px 到通栏直角 50px，输入框从 40px 到 36px，双方气泡从 17px 到 15px，发出气泡从 #34C759 到 #95EC69。层内样式已送达仍不代表每个控件命中：文字消息用 `.message-text`；公共行高规则消费 `--sh-row-h`。这两项都要在实际节点上验证。

投递 URL 以模块的扩展根目录为基准。测试站点的根目录与扩展根重合，单靠浏览器场景不能发现按网页地址解析的错误，故另测嵌套安装路径。浏览器场景使用模拟宿主数据，不代替用户安装实例验收。

真宿主对照（390×844，同场景前后各一次）：

| 读数 | 修复前 | 修复后 |
|---|---|---|
| `.wechat-app` font-size | 15px（v3 胜） | **16px**（v4 胜） |
| `#EDEDED` 所在样式表 | 仅 `(inline)` | **`wechat.v4.css`** + inline |
| `.cluster-preview-cell` 盒 | 15×47（跑出容器） | **15×15**（2×2 内） |
| `.album-title` 与按钮重叠 | 22px | **0** |
| `.lt-appicon-cal` 内容盒 | 18×41（近溢出） | **13×27** |