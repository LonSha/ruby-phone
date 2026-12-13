# Agent Note: 桌面看起来不像 iOS —— Dock 的几何是三处规则叠出来的错值

Status: implemented

## Problem

用户的原话是「你现在继续看桌面像 iOS 的桌面吗」，而在上一轮真截图里，最刺眼的就是底部那一条：
它**没居中**、**悬在半空**、**玻璃是深色墨**。

真宿主读数（Chromium 131 / 390x844 / rp-entry.css 全链；home-screen = 300x655 @ (45,87)）：

| 读数 | 修前 | iOS 语义 |
| --- | --- | --- |
| dock rect | `84,607,250,70` | 贴底、几乎全宽 |
| 左右内缩 | **左 39 / 右 10** | 左右相等 |
| 离屏底 | **65px** | ~11px |
| 圆角 / 材质 | 24px / 深色墨 9% | 同心圆角 / 白玻璃 |
| 图标 vs 桌格 | 47 vs 52 | 同一栅格 |

## Root cause

不是某一条规则写错，而是**三条规则各自正确、叠在一起就错**：

1. `legacy-phone.css`（原 phone.css，进 `@layer rp.legacy`）：`.dock { left:50%; transform:translateX(-50%) }` —— 居中的*意图*。
2. `rp-desktop-v2.css` §7（`@layer rp.components`）：`.dock { margin: 0 16px 14px }` —— 那个 16px 的**左**外边距把盒子整体右推，再被 `translateX(-50%)` 拉回半个宽度 ⇒ 左 39 / 右 10。
3. `rp-refresh-v4.css` §8（**未分层**）：`border-radius / backdrop-filter / background` —— 因为未分层，它压过上面两条里的同名声明，于是圆角与材质停在「深色墨 9%」。

而 `bottom: 8%`（+14px margin）把底栏挂到离屏底 65px 的位置——那是「一个悬浮小胶囊」，不是 iOS 的底栏。

## Decision

在 `rp-refresh-v4.css` §8 把 `[data-rp-refresh="4"] .home-screen .dock` 写成**一条完整的几何声明**（它未分层，是 CSS 层叠链里最后一句话），取值按设计 token v3（440×956 稿：内缩 14 / 底 14 / 高 100 / 图标 64）等比：

- `left/right: 11px; bottom: 11px; margin: 0; transform: none` —— 对称性交给盒模型，不再依赖 `translateX` 的巧合。
- `height: 81px`（= 图标 52 × 100/64）、`border-radius: 31px`（与屏幕 42 同心：42 − 11）。
- `justify-content: space-between` + `padding: 0 11px` —— iOS 的「等距铺满」，不是「居中一坨」。
- 材质改用现有 token `--rp3-dock-bg`（浅色 0.26 白 / 深色 0.3 灰）与 `--rp3-dock-blur`。
- 图标 52px：与桌格同栅格（iOS 里 dock 图标 = 桌面图标尺寸）。

**为什么用 px 不用 %**：手机壳整体是 `transform: scale`，px 随外壳等比；`%` 会分别按 home 的宽（左右）与高（bottom/height）解析，两处不同源。

## 联动改动（必须一起改）

dock 从「离屏底 65 + 高 70」变成「离屏底 11 + 高 81」以后，`rp-home-fix.css` 里按旧几何算的 146px 净空会多留 64px 空白（实测可视区净空 114px，iOS 约 20px）。故：

- `rp-home-fix.css`：`padding-bottom: calc(146px + 2vh)` → `calc(108px + 2vh)`（= dock 占用 92 + 呼吸 16）。
- `tests/system-v4217.test.mjs` CSS-3：不再钉死数字，改钉**咬合**——净空底数必须 ≥ `dock.bottom + dock.height` 且 ≤ 它 +40px。理由：钉死数字只防「改小」，防不住「dock 改了高度、净空没跟着改」，而后者才是本仓反复出现的「两处真源走岔」。

## Testing

- `node tests/browser/run-scenario.mjs`：home-render（8 读数）、o5-settings-ia（390/360/320 三档，16 读数）、o1-app-enumeration（18）、o1-app-data-states（12）、home-wallpaper-visible（5）全绿。
- 修后同视口读数：`dock rect=55,659,280,73`、左右内缩 **10/10**、离屏底 **10**、圆角 31、`bg=rgba(255,255,255,.26)`、图标 47（= 52 CSS × 0.9 外壳缩放）、可视区净空 80。
- `npm run syntax`、`css-brace-check`、`system-v4217 / v3560 / v4990 / v3990 / v3930`、`apps-freehome-grid-face`、`r14_o1`、`r27_o17`、`entry-integrity`（单独跑，79s）全绿。

## 未做（有意留账）

- ~~dock 第 5 格是「应用库」~~ **已做**，见下节 R28-O4。
- ~~桌面 15 格底部天然留白 113px~~ **已做**，见下节 R28-O5。

## 追加：R28-O4 撤掉 dock 第 5 格「应用库」

用户点头后做的第二件事。

- `phone/home-screen.js`：删掉 `renderDock()` 里的 `dockTiles.push(this.renderLibraryDockTile())`、`renderLibraryDockTile()` 本体，以及早已零调用的 `_libraryEntry()`（两个调用点都没了，它只剩一条没人读的伪对象）。dock 从此只装 `dock-apps` 里那 4 个 App（默认 wechat / weibo / phone / settings）。
- **库的入口收敛成一处**：主屏搜索胶囊 `#rp-home-search` → `openLibrary()`。`openApp()` 里的伪 id 分流（`appId === APP_LIBRARY_ENTRY_ID`）保留 —— 它不是本仓自己发的 id，而是外部/AI 标签可能发来的历史 id。
- 判据改写（`tests/system-v4990.test.mjs` B1）：从「dock 上必须有库入口格」翻转为「dock 上不得有」——`openLibrary()` 恰两处真调用（搜索胶囊 + 伪 id 分流）、dock 不 push、`renderLibraryDockTile` 与 `.app-library-dock-entry` 都不许复活。B2/B3 的切片锚点从 `_libraryEntry()` 改成 `openLibrary()`。
- 浏览器兜底路径同步：`tests/browser/scenarios/o1-app-data-states.scen.js` 第三级兜底从「点 dock 库入口」改成「点搜索胶囊」——否则那条可达性测的是一个已经不存在的入口。

读数（390x844）：dock `55,659,280,73` 不变，图标 4 个 `66/136/207/277`（间距 23px，等距铺满），左右内缩 10/10、离屏底 10。o5 场景三档（390/360/320）净空 80/79/75，全绿。

## 台账同步（删代码会牵动两个棘轮）

删了约 30 行之后两条冻结台账必须跟上，否则门会红——这是设计如此（「降」要留在提交里）：

- `tests/audit/file_size_ceiling.json`：`phone/home-screen.js` 的 `lines_max` 1495 → 1465。
- `scripts/dead-method-baseline.json`：`renderDiaryCard` / `renderFeatureCard` 两条的行号按新位置改写（删除发生在它们之前，行号整体上移）。

⚠️ **没有**跑 `--write` / `--update` 全量重写：那会把别的文件里**存量**的涨跌一并签掉（`data/cheat-index.js` +3、`phone/phone-shell.js` +1、总量 +274 行、`album-data/diagnose-view/sullydesk` 四条陈旧行号都是本轮之前就在的），等于替别人签字。只改了我自己动到的那几格。

## 存量红点：在**未修改的 2b97abc** 上逐条复现过（不是本轮引入）

本单只改桌面几何与库入口，但全仓门禁本来就不是全绿。为了不把“本来就在的红”记成“本轮回归”，每条都在干净 worktree（`git worktree add /home/user/rp-head3 2b97abc`）上原样跑了一遍：

| 红点 | 干净 HEAD | 本仓（改后） | 判定 |
| --- | --- | --- | --- |
| `browser-gate` 新增 FAIL 4 条（`o6-motion-throttle.scen.js` 的 `o6m-resume-restores`，四档视口同为 `resumes=1→2`） | 同样红（单独跑 320x568 复现） | 同样红 | **存量** |
| `system-v4940` E1（`album-data.js:623 / diagnose-view.js:2131 / sullydesk-app.js:72,76` 四条陈旧行号） | 同样红，同样的四条 | 同样红（`home-screen.js` 那两条已按新行号修正，不在名单里） | **存量** |
| `system-v4940` F8（状态账本链长 23 ≠ 现场 26） | 同样红 | 同样红 | **存量** |
| `file_size_ceiling` 的 `cheat-index.js` +3 / `phone-shell.js` +1 / 总量 +274 | 同样红 | 同样红 | **存量** |

`npm test` 全量：8453 条 / 8384 通过 / 69 失败 —— 失败集里与本次改动相关的只有上表那几条存量，没有一条指向 dock / 应用库入口 / 桌面网格。

改了的地方逐项全绿：`npm run syntax`（1951 文件）、`css-brace-check`、`dead-exports`、`method-consuming`、`bind-consuming`、`lifecycle`、`registry`、`screen-host`、`named-import`、`import-resolve`；单测 `system-v4217 / v3560 / v4990 / v3990 / v3930`、`apps-freehome-grid-face`、`r14_o1`、`r27_o17` 共 92 条；浏览器 `home-render`（390/360/320 三档）、`o5-settings-ia`（三档）、`o1-app-enumeration`、`o1-app-data-states`、`home-wallpaper-visible`，加一条临时探针证实「dock 恰 4 格、无库入口格、搜索胶囊点开库=106 项 / 7 组」。

## 追加：R28-O5 图标区铺满（撤掉底部 113px 天然留白）

第三件，用户点头后做的。

### 病因不是“网格小”，是“行分配”

真宿主读数（390x844）：`pager` 高 438、`page` 高只有 325 ⇒ **113px 空白全堆在页底**。
根因是 `align-content: start`：它把「页高 − 内容高」的差额整条丢在页底，于是 4 行图标（15 格）只占了上面 3/4。

### 改法（两处，各一项职责）

1. `rp-home-fix.css` `.app-grid-pager` 加 `align-items: stretch` —— 让**页吃满轨道高度**（否则页只有内容高，谈不上分配）。
2. `rp-desktop-v2.css` §3 的 `.app-grid`：`align-content: start` → `space-between` —— 把差额平摊到行间。图标尺寸、格子宽度一个不动。
3. 同一条规则 `padding: 2px 18px 0` → `2px 18px 14px`：铺满后末行会正贴可视区底边（实测空档 **−1px**），而底边下面就是搜索胶囊；14px 是呼吸，不是净空。

### ⚠️ 首版踩的坑（值得留档）

第一版把 `align-content: space-between` 写在 `rp-home-fix.css` 的 `.app-grid-page` 上。**真宿主读数一动不动**（页高仍 325、空白仍 113），而源码看着“改了”。
原因：两条规则同在 `@layer rp.components`，但 `rp-desktop-v2.css` 那条带 ID 前缀（`#phone-panel-content`，特异性 1,3,0），`rp-home-fix.css` 那条没有（0,3,0）⇒ 这里写什么都输。
**所以 `align-content` 的唯一出处是 `rp-desktop-v2.css` §3**，`rp-home-fix.css` 里只留一句注释指向它，避免下一个人再踩。

### 读数（改后）

| 视口 | 页高 | 行 y | 末行底 → 可视区底 | 判定 |
| --- | --- | --- | --- | --- |
| 390x844 | 438 | 143 / 261 / 380 / 498 | 空档 12px | 铺满 |
| 360x780 | 389 | 136 / 242 / 348 / 455 | 空档 12px | 铺满 |
| 768x1024 | 509 | — | 空档 13px | 铺满 |
| 1280x800 | 404 | — | 空档 12px | 铺满 |
| 320x568 | 228（内容 434 装不下） | 111 / 196 / 262 / 347 / 432 | 空档 −163px | **不打分**：滚动取舍 |

### 新判据

`home-render.scen.js` 加 `desktop-fills-vertically`：内容装得下时，末行图标底到可视区底的空档必须 ≤ 一个行距（18px）+ 8px 余量；装不下时本项不打分（由 `icons-vs-dock` 的“可滚”承担），避免把正确的滚动取舍判成红（本仓治过的“判据与设计取舍打架”）。

### 验收

`home-render` 五档视口（390/360/320/768/1280）全绿 9 条；`o5-settings-ia`、`o1-app-enumeration`、`o1-app-data-states`、`home-wallpaper-visible` 五档 390+320 全绿；`syntax / css-brace-check / dead-exports / method-consuming / registry / lifecycle` 全绿；单测 `system-v4200-layer / v4217 / v3560 / v4990 / v3990 / v3930 / r27_o17 / r14_o1 / apps-freehome-grid-face` 共 126 条通过。
唯一非绿：`system-v4200-layer` B1（`legacy-phone.css` 与生成器不同源）—— **存量**，本轮改动没有碰 `phone.css`（`legacy-phone.css` 是 `phone.css` 的生成物），且该门在上一轮的全量 `npm test` 里同样红。

## Alternatives considered
- **用 `translateX` 居中**：上一版就是靠 `translateX` 的巧合实现「看起来居中」，实测左右内缩 39 / 10 并不对称。否掉，改用盒模型 `left/right: 11px` 对称。
- **用百分比写内缩与高度**：手机壳整体是 `transform: scale`，`%` 会分别按 home 的宽与高解析，两处不同源。否掉，一律用 px 随外壳等比。
- **沿用深色墨 9% 材质**：那是上一轮里最刺眼的一项（iOS 是白玻璃）。否掉，改用现有 token `--rp3-dock-bg` / `--rp3-dock-blur`。
- **dock 图标保持 47px**：与桌格 52px 不同栅格，视觉上会显得 dock 图标偏小。否掉，统一 52px。

## Consequences
代价：dock 几何被写成一条完整声明并占据 CSS 层叠链最后一位，后续任何改动都必须在这条声明上改，否则会被它覆盖；设计 token v3（440×956）与真机 390×844 之间靠等比换算，换稿需要重算。

收益：左右内缩、离屏底、圆角同心、图标栅格四项从「靠换算与巧合」变成「盒模型直接给出」；桌面与 iOS 的观感差异从主观描述变成可对照的读数表。
