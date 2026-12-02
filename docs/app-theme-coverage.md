# App 内页样式：主题跟随覆盖表

本表回答一个问题：**102 个 App 里，每一个在「深色 / 浅色」两档主题下是否都读得清、是否跟随主题。**

判据全部来自真宿主实测（Chromium 131 / 420×900 / 真 SillyTavern，主题经 `theme.setScheme()` 切换，
读数用 `getComputedStyle` 取计算值），不是静态推断。

## 一、判据

一个 App 计入「已跟随」需同时满足：

1. 深色档与浅色档的根面 `background-color` **不同**（跟随主题）；
2. 根字色与根面之间的 WCAG 对比度 ≥ 4.5；
3. 没有出现「浅面 + 浅字」或「暗面 + 深字」的成对错误。

三条里任何一条不满足，就必须改，或者必须写明为什么这个 App 例外。

## 二、结论总览

| 分类 | 数量 | 处置 |
|---|---|---|
| A. 已收编，双档实测跟随 | 29 | 本轮新增 v4 样式文件 |
| B. 自带配色身份（深色肤 / 纸色），实测可读 | 15 | 保留，不改 |
| C. 根样式是行内 `style`，CSS 层无法覆盖 | 1 | 保留，记录 |
| D. 文字色由全机「全局文字颜色」持有 | 1 | **本轮已收编**（见第六节） |
| E. 无界面（后台内核模块） | 7 | 豁免，不需要样式 |
| 合计 | 53 | —— |

另：本表只统计「此前没有 v4 样式」的 53 个 App。已有 v4 的 49 个不在此表。

## 三、A 类：已收编（29）

这些 App 的改前读数有一个共同点：**深色档与浅色档逐字节相同**，说明完全没做过深浅适配。
根因三种：根上不写颜色（继承 SillyTavern 的 `--SmartThemeBodyColor`，而它不随虚拟手机主题变）、
写死深字（`#000` / `#2b2b2b`）、写死整页底色（`#0b0f14` / `#f7f1e8`）。

处置方式：把原样式里的写死面 / 字 / 线按亮度与饱和度分派到 `--lt-*` 语义 token
（深字 → `text-1/2/3`，浅面 → `surface-1/2/3`，半透明白 → `surface-glass`，
白/黑描边 → `line` / `line-strong`，高饱和强调 → `accent` 配 `on-accent` 字色，
语义类名 `ok` / `warn` / `err` / `danger` 优先给 `success` / `warn` / `danger`）。
凡改写背景的规则一律补一级字色，避免造出新的「浅面 + 浅字」。

| App | 改前（深色档 = 浅色档） | 改后 深色 | 改后 浅色 |
|---|---|---|---|
| lexiscore | 透明底 / `rgb(0,0,0)` | `rgb(10,15,24)` / `#f1f5f9` | `rgb(245,247,251)` / `#0f172a` |
| caphealth | 透明底 / 黑 | 同上 | 同上 |
| freehome | 透明底 / 黑 | 同上 | 同上 |
| stickerdesk | 透明底 / 黑 | 同上 | 同上 |
| sullydesk | 透明底 / 黑 | 同上 | 同上 |
| summdesk | 透明底 / 黑 | 同上 | 同上 |
| accessdesk | 透明底 / 黑 | 同上 | 同上 |
| cardtable | 透明底 / 黑 | 同上 | 同上 |
| socialguard | 透明底 / `rgb(43,43,43)` | 同上 | 同上 |
| workflow | 透明底 / `rgb(43,43,43)` | 同上 | 同上 |
| backupdesk | 透明底 / `rgb(43,43,43)` | 同上 | 同上 |
| creationdesk | 透明底 / `rgb(43,43,43)` | 同上 | 同上 |
| comms | 透明底 / `rgb(232,238,242)` | 同上 | 同上 |
| ledger | 透明底 / `rgb(220,220,210)` | 同上 | 同上 |
| regexfilter | 透明底 / `rgb(220,220,210)` | 同上 | 同上 |
| avatarframe | 透明底 / `rgb(220,220,210)` | 同上 | 同上 |
| accounting | 透明底 / `rgb(220,220,210)` | 同上 | 同上 |
| line | 透明底 / `rgb(220,220,210)` | 同上 | 同上 |
| block | 透明底 / `rgb(220,220,210)` | 同上 | 同上 |
| widget | 透明底 / `rgb(220,220,210)` | 同上 | 同上 |
| memtable | 透明底 / `rgb(220,220,210)` | 同上 | 同上 |
| date | 透明底 / `rgb(220,220,210)` | 同上 | 同上 |
| loverspace | 透明底 / `rgb(220,220,210)` | 同上 | 同上 |
| profile | `rgb(11,15,20)` / `rgb(232,238,246)` | 同上 | 同上 |
| asset | `rgb(11,15,20)` / `rgb(232,238,246)` | 同上 | 同上 |
| chars | `rgb(11,15,20)` / `rgb(232,238,246)` | 同上 | 同上 |
| affairs | `rgb(13,16,23)` / `rgb(233,237,246)` | 同上 | 同上 |
| daily | `rgb(18,20,26)` / `rgb(230,230,230)`（`--rp-bg` 无赋值点的兜底值） | 同上 | 同上 |
| diagnose | 透明底 / `rgb(232,232,232)`，落到白屏，对比度 1.17 | `rgb(10,15,24)` / `#f1f5f9` | `rgb(245,247,251)` / `#0f172a` |

`diagnose` 用的特异性是 `[data-rp-refresh="4"] #phone-screen .dg-root`（1,3,0），
因为它的 v3 皮肤规则是 `#phone-panel[data-rp-ios="3"] .dg-root`（1,2,0），v4 层默认 (0,2,0) 压不过。

## 四、B 类：自带配色身份（15）

这些 App 的**面与字在同一份样式里成对写死**，构成它自己的视觉身份：游戏大厅的深绿、体检的深紫、
塔罗 / 剧本 / 作弊器 / 情趣 / 时间织机的暗色、剧场 / 偷窥的纸色、档案库 / 子宫 / 创作台 / 诊断台的深色。
实测它们在整个根上铺满了自己的底色（实色或渐变），对比度在 13:1 以上：

| App | 根面（深色档 = 浅色档） | 字色 | 对比度 |
|---|---|---|---|
| wangxiang | `rgb(3,18,31)` | `rgb(220,220,210)` | 13.7 |
| archive | `rgb(16,22,28)` | `rgb(232,238,244)` | 15.6 |
| uterus | `rgb(28,23,38)` | `rgb(240,234,244)` | 14.8 |
| cotdesk | `rgb(15,18,32)` | `rgb(233,236,246)` | 15.8 |
| diagdesk | `rgb(17,21,26)` | `rgb(232,237,242)` | 15.6 |
| theater | `rgb(247,241,232)` | `rgb(44,36,28)` | 13.6 |
| peek | `rgb(244,241,236)` | `rgb(43,36,28)` | 13.6 |
| games | 深绿径向渐变 | `rgb(247,243,232)` | 渐变覆盖整根 |
| health | 深紫渐变 | `rgb(252,231,243)` | 同上 |
| achievement | 深紫渐变 | `rgb(243,240,247)` | 同上 |
| playbook | 深紫渐变 | `rgb(240,234,252)` | 同上 |
| tarot | 深色渐变 | `rgb(226,232,240)` | 同上 |
| cheat | 深黄褐渐变 | `rgb(242,237,224)` | 同上 |
| dirtytalk | 深紫褐渐变 | `rgb(244,232,242)` | 同上 |
| timeweaver | 深色渐变 | `rgb(230,237,243)` | 同上 |

为什么不动它们：把它们改成跟随主题，等于把「游戏厅是深绿」「体检是深紫」「剧场是纸」抹平成同一张灰面。
这几个 App 的问题从来不是读不清，而是「深色主题里有个深色 App」——那是身份，不是缺陷。

## 五、C 类：行内样式持有（1）

| App | 情况 |
|---|---|
| mofo | 根元素是 `<div class="mofo-app" style="...">`，浅蓝白渐变与黑字全在行内 `style` 里。v4 样式表即使把特异性提到 (1,3,0) 也覆盖不了行内声明（除非用 `!important`，本仓纪律禁止）。实测对比度 20:1，可读。要真正跟随主题必须改 `mofo-view.js` 的行内字符串 —— 那属于改 App 代码，不在本轮范围。 |

## 六、D 类：全局文字颜色持有（1）— 本轮已收编

| App | 情况与处置 |
|---|---|
| settings | 三层钉死，逐个拆开：<br>① `phone/font-scale.js` 在「用户没自定义颜色」时把 `#000000` 用 `!important` 写到一大串文字类上；<br>② `settings-app.js` 有 434 处行内 `style`、435 个颜色字面量，CSS 层根本盖不住行内声明；<br>③ `settings-directory.css` 的 `--dir-bg:#f2f2f7` 等四个变量是写死的浅色，且它的深色分支挂在 `prefers-color-scheme` 上 —— 手机主题不是 OS 主题，那条永远不会命中。<br>处置：font-scale 收窄为「只在设置页走 `--lt-text-1`」，自定义色改由 `--rp-settings-text` 这条可选通道承载；换掉 763 条声明的字面量；四个 `--dir-*` 变量接 token 并删掉死分支；新增 `apps/settings/settings.v4.css` 只补「面」这一层。<br>实测：深 `rgb(10,15,24)/rgb(241,245,249)`、浅 `rgb(245,247,251)/rgb(15,23,42)`；深色档可读性告警 30 → 1（剩下的是原生 `<select>` 下拉，浏览器自绘）。 |
## 七、E 类：无界面（7）

`investigation`、`moments`、`audio`、`darknet`、`network`、`security`、`hardware`：
在 `config/apps.js` 里没有注册，派发 `phone:openApp` 后界面仍停在桌面 —— 它们是后台内核模块
（调查系统 / 朋友圈数据内核 / 音频引擎 / 暗网数据 / 网络层 / 安全策略 / 硬件桥），没有 DOM 可样式化。

## 八、外壳级修复（本轮附带）

`#phone-screen.phone-screen` 在深色主题下是 `rgb(255,255,255)`（读自真宿主），
即手机面板是暗的、屏幕是白的。所有「根上不写背景」的 App 都直接落在它上面，
这是 B 类之外那批「透明根 + 浅字」App 对比度只有 1.1 的直接原因。

修法见 `phone/design/rp-screen-tokens.css`：只改这一层的底色与默认字色，接 `--lt-*`。
一处生效，所有透明根同时落到主题底色上；自带背景的 App 不受影响（它们的根会盖住这一层）。

## 九、78 个「已有 v4」App 的复验（本轮新增）

对 `docs/registry/apps-with-v4.json` 里的 78 个 App 逐个在真宿主跑双档（4 分片 × 2 主题，
每片写盘，汇总判据同第一节），读数存 `v4-class.json`。

| 结果 | 数量 | 说明 |
|---|---|---|
| 跟随主题 | 53 | 深/浅两档根面与根字色不同 |
| 不跟随（刻意的表面身份） | 25 | 见下表，内部对比度均 ≥ 7:1 |
| 缺失 / 报错 | 0 | 全部有读数 |

### 25 个「不跟随」的分类

| 类别 | App | 说明 |
|---|---|---|
| 深色身份（照现实的深色产品页） | bilibili、taobao、tieba、xhs、plotline、pvdesk、soundkit、worldpulse、doujin、mood、periodmath | 两档都保持深色，字色为浅色，内部对比度 12:1 以上 |
| 纸面 / 暖白身份 | reading、magazine、sourcebook、diary、kettle、musicdesk、place、annidate | 纸色底 + 墨色字，是这类 App 的隐喻本身 |
| 浅色中性底 | album、memory、recall、needsim | 相册/记忆类，白底深字 |
| 品牌色 | honey | 品牌紫 `rgb(181,138,255)` |
| 复刻产品浅灰 | wechat | 微信式 `rgb(237,237,237)` |

这 25 个的共同点：**面与字在同一个 App 内部是成对的**，不存在「浅面浅字」，
所以不构成可读性缺陷；改成跟随主题属于产品/品牌决策，且改造量 ≈ 逐 App 重写数百条字面量。
本轮不动，理由记录在此。

### 复验中修掉的 7 个真缺陷

| App | 缺陷 | 处置 |
|---|---|---|
| backupdesk / creationdesk / socialguard / workflow | v4 规则写在内层 `.xx-wrap`，实测根是 `.xx-root`，根面空白 | 各自补根面兜底块 |
| traveldesk | `.tv-root` 带 `all: initial`，颜色写在内层 | 补根面兜底块 |
| gacha | v4 只有底栏，没有根面规则 | 补根面兜底块 |
| calendar | `calendar.css` 自带一整套 `.yzp-calendar-theme-dark` 变量组，但仓库里没有任何 JS 给它挂类，深色皮肤一直是死代码（实测深档根面 `rgb(251,252,251)`） | 改由外壳 `[data-lonsha-theme="dark"]` 接管同一组变量，取值逐项复刻作者原值，不改 DOM、不动类名 |

复验后这 7 个均已实测跟随：深 `rgb(10,15,24)/#f1f5f9`，浅 `rgb(245,247,251)/#0f172a`。

## 十、这一轮踩出来的三条硬约束（给后来的人）

1. **`@layer` 的声明对未分层样式无条件让位**，与特异性无关。`settings.v3.css` 有 192 处
   `var(--lt-*)` 却完全不生效，就是这个原因。App 级 v4 文件一律不进 `@layer`。
2. **`[data-rp-refresh="4"]` 不能当作用域锚点**：实测打开 App 之后 `#phone-panel` 上的该属性
   会变成 `null`（重渲染时序），拿它做前缀的规则会时灵时不灵。要稳就锚 id（`#phone-screen`、
   `#yzp-settings-app`）。
3. **外壳不要设 `color`**：`#phone-screen` 一旦设字色，「根上不写字色」的纸面 App 会全盘继承，
   实测阅读页对比度掉到 1.08。屏幕底只管底。


## 十一、真机复验（2026-12）：v4 规则到底有没有生效

前面十节的读数是「根元素背景色」，只证明根面跟随，不能证明**内部文字读得清**。
这一节换成逐元素扫描：打开 App 后遍历层内每个可见文本节点，取最近的不透明背景（含半透明合成），
算 WCAG 对比度，低于 3:1 的逐条列出。同一套探针跑两档主题。

### 复验挖出的两个系统级断点

| 断点 | 现象 | 读数 | 修法 |
|---|---|---|---|
| 外壳懒建，`theme.start()` 早于 `createTopPanel()` | `data-rp-refresh` / `data-rp-ds` / `data-lonsha-theme` 一个都没挂上 | `#phone-panel` 只有 id/class/data-layout；`[data-rp-refresh="4"]` 规则命中 0（ledger 25 条全落空） | `theme-controller.start()` 加「根从无到有」观察，面板插入 body 就补一次 apply |
| 宿主护盾 `all: revert-layer` 也作用于 `button/a/label` | 撤销的是整份未分层声明 → App 自己的按钮底色与 v4 一起失效，冻结在 `rp.legacy` 旧拷贝 | 深色档 backupdesk 120 处 / creationdesk 33 处 / workflow 12 处「浅字落白底」(1.03~1.1:1) | 护盾拆两组：表单类继续 revert-layer；按钮/链接/标签改 `:where()` 的 `color:inherit` |

修后同一批读数：12 个代表 App 两档只剩 wechat 4 处（微信绿 1.88:1，复刻身份，保留）。

### 78 个带 v4 的 App 全扫（每档 78 次）

- 完全干净（≤2 处）：**56 / 78**
- 仍有局部问题：**22 个**，浅色档 185 处 + 深色档 121 处

待修清单（按严重度）：

```
search 52/1  place 16/16  shop 13/6  gacha 22/0  music 5/9  affairs 0/7
usage 7/6   recall 6/6  annidate 5/5  clock 5/0  focus 5/1  iot 0/5
notifications 5/1  pvdesk 5/5  loverspace 0/4  wallet 0/4
chars 3/3  honey 3/3  magazine 3/3  musicdesk 3/3  tieba 3/3
wechat 4/4（身份，记录不修）
```

共性：这些 App 的 v4 只覆盖了根面与少数控件，内部胶囊/页签/空态仍在用旧写死值；
其中 search 的选中态是「浅蓝字落浅蓝底」（1.08:1），place 的 `pl-reason-head` 是「浅字落白」（1.15:1）。

### 追加三条硬约束（与第十节并列）

4. **按钮/链接/标签的样式会被宿主护盾回滚**：写在这几类标签上的面与字，必须同时确认
   「护盾是否会 revert」。护盾收窄后不再影响它们，但任何新增的 `all: revert-layer` 选择器都要避开这三类。
5. **`data-lonsha-theme` 与 `data-rp-refresh` 挂在同一个节点上**：写白名单组合时必须用复合选择器
   `[data-lonsha-theme="dark"][data-rp-refresh="4"]`，写成后代选则永不命中（socialguard 实测）。
6. **App 级 v4 不许进 `@layer`**：`rp.apps` 层对未分层的 `rp.legacy` 无条件让位，
   traveldesk 整份写在层里导致底栏字色被冻结（1.2:1），已出层并补入 `rp-entry.css` 导入表。

### 2026-12 第二轮：22 → 10，并定位剩余项的真因

批量出层 35 份 `apps/*/*.v4.css`（`@layer rp.apps {}` 壳按大括号配对删除，实际出现 0 处），
再按实测读数给 15 个 App 补点（不重写样式，只改实测读到的类）。
27 个重点 App 里 17 个已归零。

**剩余 10 个的真因（已用 CDP matched styles 验到）**：
`phone/design/rp-refresh-v4.css` 在 `[data-rp-refresh="4"]` 根上定义了 `--rf-ink / --rf-ink2 / --rf-ink3`，
`rp.skins.curated` 层用它统管 `[class$="-header"] / [class$="-nav"]` 下的 `h1/h2/h3` 字色：

```css
[data-rp-refresh="4"] :is([class$="-header"], [class$="-nav"]) :is(h1, h2, h3, ...) { color: var(--rf-ink); }
```

`--rf-ink` 兜底是 `currentColor`（= 外壳 `--lt-text-1`），所以**固定深色底**的 App（clock / shop / gacha 这类）
在浅色档会拿到深字落深底（clock 实测 1.04:1）。给这些 App 写 `color` 不管用（层内规则的特异性与顺序都压着它），
正确做法是在 **App 根上覆盖 `--rf-ink` 这组令牌**：

```css
#phone-panel[data-rp-ios="3"][data-rp-refresh="4"] .cl-root {
  --rf-ink: #cfd8e3; --rf-ink2: rgba(207,216,227,.72); --rf-ink3: rgba(207,216,227,.46);
}
```

（本轮试过一版，深色档归零但浅色档反而从 1.88 掉到 1.04 —— 值要按 App 的实际底色定，不能一把梭，故已回滚，留作下一轮的做法。）

**下一轮清单**：clock(10/0) music(5/9) affairs(0/7) recall(0/6) notifications(5/1) place(5/1) pvdesk(0/5) honey(4/0) magazine(3/3)；wechat(4/4) 是复刻身份，不修。

### 2026-12 第三轮：9 个残留里 6 个归零，并追加一道括号门

**新增门 `npm run css-brace-check`**（`scripts/css-brace-check.mjs`）：
79 份 App 级 v4 样式表去掉注释后花括号必须平衡、不得提前闭合。
起因是本轮批量出层时，`@layer rp.apps` 嵌在 `@layer rp.skins` 里的写法被多删了一个 `}`，
clock.v4.css 的 `.cl-root.cl-app { … }` 从此吞掉后面全部规则 —— 整份 v4 静默失效，
不报错、不 404，字色停在 1.88:1，改什么规则都不动。补回括号后 clock 从 10 处降到 0。

**字色的两条线（这轮才摸清）**：
1. App 自己的 `color`；
2. `--phone-global-text`（`phone/font-scale.js` 那条全局文字色线）；
3. `rp.skins.curated` 的 `--rf-ink / --rf-ink2 / --rf-ink3`。

固定底色的 App（clock 深底、music 浅灰、place 暖白、pvdesk 深蓝）必须在根上换掉这组令牌，
写 `color` 会被层内规则压回去（clock/music/place 都验过）。

**结果**：9 个里 6 个归零（clock / recall / pvdesk / honey / magazine + place 浅色档）；
剩 music 0/5、affairs 1/6、notifications 2/0、place 0/6。

### 2026-12 第四轮：改测法之后，77/78 干净（只剩 wechat 身份保留）

**测法变了，结论才变**：上一轮的扫法是「先开 App，再在 App 开着的时候切主题」，
读到的其实是「切主题的瞬时态」——但如果 App 自己被 inline 写死了底色，切主题时它并不重渲染，
于是扫出一批**假的**「深底配深字」。这轮改成两个**固定主题会话**：
一个会话里 setScheme(light) 只调一次，然后逐个 App「goHome → openApp → 扫」；深色同理另起一轮。
每个 App 只打开一次，主题不变 —— 这才是用户「主题已定、打开 App」看到的常态。

同一套 78 个 App，测法一换，基线从 69 → 71，再经过下列五个断点修完 → **77/78**。

#### 断点 ④：深色档的 `--lt-on-accent` 写成了白色

`lonsha-tokens.css` 深色块里 `--lt-accent: #38bdf8`（亮蓝），而 `--lt-on-accent: #ffffff` ——
亮色底上白字只有 **1.9:1**。pack 版本（`[data-lt-accent="ice"]` 等）早就写成
`light-dark(#ffffff, #04121e)`，只有基础块漏了。改成 `#04121e` 后，
所有「accent 实底 + on-accent 字」的按钮一次过全好。

#### 断点 ⑤：批量生成的 accent 块把背景和字色写成同一个 token

28 个规则块是 `background: var(--lt-accent, #2563eb); color: var(--lt-accent, #2563eb)` 的同色写法，
对比度恒为 **1.00**（asset 的 .as-btn 实测「开始」两个字完全看不见）。
统一脚本改成：**同一块里 background 用 accent 时，color 一律 `var(--lt-on-accent)`**。
（口径注意：`--lt-accent-soft` / `-line` / `-strong` 的浅底是**对的**，必须排除，否则会把好的一起改坏。）

#### 断点 ⑥：20 份 App 级 v4 从来没被投递过（只在门禁账面上「已投递」）

`registry-audit.mjs` 的投递判定有三档：bundle（phone.css 里有同类前缀族）> link（JS 引用文件名字面量）> import（@import 链）。
**bundle 判定优先，于是那些历史上被合进 phone.css 的 App 全部标成「已投递」**，
而它们的 `apps/<id>/<id>.v4.css` 在运行时根本没人加载 —— 文件里写什么都不会生效，也不报错。
实测证据：lofter 的 `.lof-tab-sub` 命中链里找不到 v4 的规则，只有 App 自己的 `.lof-tab-sub{color:#94a3b8}`
和通用层的 `[data-rp-refresh="4"] :is([class*="-sub"])`。
修法：在 `rp-entry.css` 的 @import 区块内补 9 条（doujin / kettle / lofter / musicdesk / needsim / pixiv / pvdesk / sourcebook / weibo）。
lofter 一处补完，28 处问题直接归零。

#### 断点 ⑦：图层底板是「按 App 分类的固定色」，不跟主题

`phone-shell.js` 的 `layerHost()` 在**创建图层时**把 `appSurfaceColor(id)` 算成 inline `background`，
之后主题怎么切都不改。于是「内容直接挂在图层上、没套 App 根」的那部分（实测 affairs 的「事件实况」区）
在深色档落成浅面配浅字 **1.05:1**。
试过改成 `background: var(--lt-bg, …)` 让底板跟主题 —— **反噬**：piggy / punchcard / pixiv 这一批
「根是透明、身份完全靠固定深底板撑着」的 App 立刻变成浅底配浅字（11/2、17/0、44/0）。已回滚。
结论：这批 App 的身份就是**固定深底**，正确修法是在它们根上无条件锁浅字（见下条），不是改底板。

#### 断点 ⑧（新写的规则自己造成的）：全局锚点污染

给 affairs 的裸内容补规则时用了
`.phone-view-layer.phone-view-current > div > :is(section, .er-root) :is(…button)` —— 不带任何 App 指纹，
特异性 (1,4,0) 压在所有 App 的按钮上，piggy 的橙底按钮字被打回 `#e2e8f0`（2.47:1）。
改成 `:has(.af-root)` 限定后归零。**新规则必须带 App 指纹**，这条要进纪律。

#### 纪律增补（在第十一节六条之上）

7. **固定底色的 App 一律在根上无条件锁字色**：`color` / `--rf-ink1-3` / `--phone-global-text` 四件套写齐，
   不写主题分支 —— 底色两档相同，字色就不该跟主题走。（lofter / weather / piggy / punchcard / pixiv 都是这套）
8. **新规则必须带 App 指纹**（`:has(.af-root)` / `.af-root` / `#af-errand-slot`…），
   裸 `view-current > div > section` 这种写法会跨 App 生效。
9. **属性作用域要能被重新补挂**：`theme-controller` 的 MutationObserver 原来只守「根从无到有」，
   重渲染把根**换掉**时不补 —— 于是「单测 0/0 的 App 在第 N 个打开时又回到 5~21 处」。
   判据改成「有根但有人缺 `data-rp-refresh` / `data-lonsha-theme` 就补一次」（加锁防自触发）。

#### 最终读数（本机 8123 · Chromium 1148 · 420×900 · 两个固定主题会话）

| 项 | 值 |
| --- | --- |
| App 总数 | 78 |
| 干净（两档合计 ≤2 处 <3.0:1） | **77** |
| 浅色档合计 | 18 |
| 深色档合计 | 14 |
| 唯一未修 | **wechat 4/4** —— 微信绿 1.88:1 属复刻身份，按约定不修 |

另有一个**已知遗留**（不在 App 范围）：`--phone-global-text` 在「用户没自定义过颜色」时仍落 `#000000`，
深色档首页的 `time-large` / `app-name` 就是黑字落深底（1.09:1）。
`font-scale.js` v4.220.1 的注释已写明这是**有意保留**（一刀切跟主题会让浅色纸面 App 变浅字落浅底），
故本轮未动，留作后续单独决策。
