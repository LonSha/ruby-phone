# Agent Note: R27-X7 安全体检接真实读数（真源换位 + 去修入口 + 按天历史）

Status: implemented

## Problem

X7 第一片交付的是「评分环」：`_securityFaceHtml()` 读取
`window.VirtualPhone.security.{duressState,fileState}`，折 `securityScoreFace` 出 0~100 与三档。

那一片的判据全绿，页面看起来也对——**但它读的挂点在仓里从来不存在**。
`rg 'VirtualPhone\.security'` 只有这一处读、零处写。于是 `?? createInitialDuressVaultState()`
兜底永远命中：设置页一直在展示「刚开机」的出厂默认值（已设 4 位密码、文件未加密、无泄露记录），
而本会话的真实安全状态（`device_runtime_v1` 里的 duress / security 两模块）一次都没被读过。

病灶是本仓反复出现的同一类：**不报错、不崩溃、只错读数**。评分环把假读数乘上了权重，
看起来比原来更"专业"，实际上把"读不到"彻底盖住了。

安全状态的真源是 `config/device-runtime.js`：`DEVICE_RUNTIME_KEY='device_runtime_v1'`（会话键，
`config/storage.js` 与 `scripts/keys-audit.mjs` 两处都登记 chat 域），`read/save/moduleOf` 三者模块私有，
外部拿不到，工厂是 `Duress.createInitialDuressVaultState` / `Security.createInitialFileSecurityState`。
所以"设置页改一个开关"在旧结构下**物理上不可能生效**——没有写口。

## Decision

### 1. 真源一分为三，且"读不到"必须能以数据结构表达

`config/device-runtime.js` 新增三个出口，纪律写进注释：

- `readSecurityStates(storage)` —— 唯一读面。模块未激活时返回 `duressState:null / fileState:null`，
  **绝不拿 `createInitial*` 顶替**。这是本篇最重要的一条：默认值是"刚开机"的合法状态，
  拿它冒充读数，面板就永远说不出"你还没开模拟"。
- `securityFixCatalog()` —— 9 条可执行动作的白名单。
- `securityFixFor(item)` —— 按项选动作；`on` 不是布尔（即读不到）时返回 `null` ⇒ 不出按钮。

### 2. 写口只做开关态变更，不做它做不到的事

`applySecurityFix(storage, fixId, params)` 返回 `{ok,changed}` 或 `{ok:false,error}`，**绝不抛**
（设置页按钮不允许把异常抛到渲染链上）。约束逐条写进代码：

- 只有 `enable-runtime` 免"模拟已开启"前置——否则新会话永远开不了第一枪；
- 关锁屏 = 把 `normalPin` 置空，**不删 duress 模块**（删模块会把胁迫码一起丢，用户下次开锁屏
  会发现胁迫码不见了，这是不可逆的信息损失）；
- 密码必须 4~8 位数字，且**不得与另一个码相同**——相同即拒绝并说明，不静默覆盖（两个码相同时
  胁迫解锁等于正常解锁，安全语义直接崩塌）；
- `vault-encrypt-all` 只翻 `isEncrypted` 标志，不碰文件内容；
- `leak-reset` 只把 `leakIndex` 归零并**追加**一条 `accessLog`——访问记录必须保留，否则"清泄露"
  等于"销毁审计线索"；
- **恐慌擦除（`panic_wipe`）在表里刻意没有恢复项**。擦除是终态，内核不提供反向动作，
  面板对它的处置只有一句"擦除不可逆，没有反向动作"。

### 3. 历史按天留点，且不补造没观察到的日子

`apps/settings/security-history.js`（纯内核，无 DOM）持有唯一新存储键 `security_history_v1`
（会话域，14 天保留）：

- `score===null` 不留点——读不到的一天不是"0 分的一天"；
- 脏点**逐条丢弃**，不整份作废（一条坏记录不该毁掉十三天真读数）；
- 同日覆盖（重开设置面板不该让曲线多两个尖）；
- **不补空白日**：没有观察到的日期不生成假点，所以曲线不会被 1970 或 0 分压低；
- 只有一天时 `delta=null` 且文案明说"还看不出趋势"。

### 4. 面板搬出主文件，主文件只留一行委派

`apps/settings/security-panel.js` 承接 `readSecuritySnapshot / securityPanelHtml / bindSecurityPanelEvents`
三件。`settings-app.js` 的 `_securityFaceHtml()` 收缩为 `return securityPanelHtml(this.storage);`，
`bindEvents()` 加一行绑定。这条不是审美：安全面要继续长（逐项去修、历史、后续的细分档），
留在 11k 行主文件里每加一项都要动主文件台账。

逐项按钮带 `data-security-key/state/fix`，高风险项带 `data-security-highrisk`，点下去先过
`phoneConfirm`（文案取内核 `consequence`，不在视图里另编一套）；设码先过 `phonePrompt`。
整页读不到时出一行**真能点**的"开启剧情设备模拟"（`data-security-fix="enable-runtime"`），
其余按钮 `disabled`——空态必须给出一条可执行的下一步，光说"先去开启"是把问题退回给用户。

`esc()` 用数字实体 `&#34;` / `&#39;`：本仓 v246 / v257 两次踩过"转义成自身"。

## Alternatives considered

**A. 继续在 `settings-app.js` 里就地补读数。**
最强理由：改动面最小，不用新文件、不用动台账、不用新键。
否掉的原因：`_securityFaceHtml` 旁边已经堆着 `securityFace` / `securityScoreFace` /
设备模拟面板三条线，再塞写口与历史进去，主文件必涨；而且历史要单独一个键、单独一套
"同日覆盖 / 不补空白日"规则，塞在视图里会变成隐式契约。

**B. 在 `settings-app.js` 的 `bindEvents` 里给 `window.VirtualPhone.security` 真正赋值，旧读法就能用。**
最强理由：一处赋值即可让 `VirtualPhone.security` 变成真挂点，读法完全不用改。
否掉的原因：那会造出**第二份状态**（`window` 上的镜像 + `device_runtime_v1` 里的真值），
两份状态迟早不同步，而不同步时页面显示的和真正生效的会分叉——这正是本次要修的病的加倍版。
真源只能有一份。

**C. 让 `readSecurityStates` 在模块未激活时返回 `createInitial*`，让面板永远有值。**
最强理由：面板代码不用处理 `null`，模板里少一批分支，看起来更"稳"。
否掉的原因：那就是本次事故的原始成因。读不到必须能被数据结构表达，面板才有机会说
"你还没开模拟"，而不是展示一份看起来一切正常的出厂状态。

**D. 历史按"每次打开面板"留点（一天多个点）。**
最强理由：曲线粒度更细，短时间内的多次变化看得见。
否掉的原因：安全状态是开关态，一天内反复开关不构成"趋势"，却会让曲线锯齿化；
且本仓没有后台采样面，多点的信息量全是"用户点了多少次设置页"，不是安全状况。

## Consequences

收益：

- 设置页的安全读数第一次真的来自 `device_runtime_v1`；关掉锁屏会真降分并点名锁屏，设回密码回到原分
  （B1 判据逐值对锚）。
- "读不到"与"关着"在数据结构、文案、按钮三层都分开：读不到的项 `data-security-state="unknown"`、
  不出修按钮、明细说"读不到状态，先开启模拟"。
- 用户有了一条能走完的路径：开模拟 → 看真实分 → 点去修 → 分数变 → 第二天回来看趋势。

代价与限制（如实留着）：

- 历史只记"打开安全面那天"的分，**不后台采样**。本仓无定时器面，硬造会写出没观察到的点，
  这与"不补空白日"是同一条纪律的两面。
- 历史点随会话隔离，**不跨会话合并**（安全状态本身也只在本会话内），所以换存档后曲线从零开始。
- 修复动作全是开关态变更，**不做真实加解密/擦除**：`config/device-runtime.js` 顶部已声明
  narrative device simulation only。
- `device-runtime-section.js`（设备模拟手动面板）保持原状，与安全面共用同一存储键但入口不同——
  两条入口写同一份状态是既有事实，本次没有合并它们。

## Testing

`tests/apps-settings-security-panel-x7.test.mjs` 17 条，17 通过：

- A 组（真读数）3 条：从未写过 ⇒ 七项全 `unknown` 且来源如实说"尚未落盘"／开模拟后读数真取自
  `device_runtime_v1`（删键回 `unknown`）／未开启时拒绝执行且不落盘。
- B 组（去修）5 条：关锁屏降分点名且设回 5221 回原分／与胁迫码撞车与非数字均拒绝且状态不变／
  擦除无恢复项且 `securityFixFor` 返回 `null`／空保险库不给加密按钮／读不到不给修按钮
  （整页只许留一条开启引导）。
- C 组（历史）5 条：`null`/`NaN` 不留点（附正控制：真读数必须留点，否则前两条空转）／同日覆盖取最后一次／
  超 14 天裁最早且无 1970 空白日／趋势文案与 `delta`／脏点逐条丢弃且合法旧点保留。
- D 组（接线）4 条：委派存在且 `VirtualPhone.security` 归零／按钮·历史·档位色齐备／转义齐备／
  存储键归属（`security_history_v1` 与 `device_runtime_v1` 是会话键，`phone_memory_permissions` 不是）。

静态门与台账：`keys`（566 键全登记）· `dead-exports`（无新增零消费）· `bind-consuming` ·
`method-consuming` · `named-import` · `import-resolve` · `registry` · `lifecycle` · `reach-map` 全部 rc 0；
`file_size_ceiling.json` 重压（settings-app 11,343 → 11,291，扫描面 1,098 / 全仓 425,931）、
`engine-ledger.js`、`app-refactor-ledger.json`（settings 20 → 22 文件）均 `--write` 签字；
`r23_o1` 的写死字面同步压到 11,291（不压就是恒红，恒红与恒绿同样是坏判据）；
`capture-settings-sections.mjs` 12 分区 md5 无变化（安全卡不在该基线内）。
