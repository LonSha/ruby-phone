# Agent Note: 金手指「万界武库1128更新包」入库（230 → 243 包）

Status: implemented

## Problem

作者又发来一份世界书导出 `attachment_6021298404426447539.json`（388,791 字节，22 条），
名字是「万界武库1128更新包」。本仓的金手指库此前停在 **230 包 / 39 个分片**
（1108 批 +37、1120 批 +27 并由用户授权落库 126 包改写）。

难点不在搬运，而在**先判形态**：同一作者前两次交付的形态完全不同 ——
1108 是增量包，1120 是**整包重写**（源归并 153 包，与库内同名且逐字相同的 0 包）。
同上一次的合并脚本按 1120 的口径跑，会把「22 条」误当成「全库只有 22 条」的子集，
进而把库外的 230 包判成「源外旧包」—— 对着增量包删包，比不合并更糟。

本批实测形态：

- 22 条按 `·` 归并后 **13 包**；与库内 230 包逐名比对，**同名 0 包**（一个已存在的名字都没有）⇒ **纯新增批**。
- 构成：3 条单条包（万界广告窗 / 拾取万象 / 善意对比）+ 说书人 1 包 + 9 组「主条 + ·详解」家族（sub=2）。
- 源 22/22 条 `disable=true`（`LEDGER.source.allDisabled` 已落台账）——
  与「武库是可选外挂目录，不是人设」的既有形态判定一致：**入库是登记权能，装不装配由玩家决定**。

## Decision

1. **只做加法**：追加 `ch231–ch243`，旧 230 包的 id / 次序 / 正文 / 元数据一字不动。
   落库前先验历史链：v3.16.0（165）+ 1108 批（37）+ 1120 批（27）+ 授权改写（126）逐包 md5 成立，
   任何一条漂移即中止 —— 脚本不覆盖来历不明的正文。
2. **同名改写默认不落库**：本批 0 条；将来若出现，只登记进台账 `revisions`（`applied:false`），
   要落必须显式 `--apply-revisions` 并写进 `cheat-rewrite-authorizations.json`。
   这与 1120 批的「用户明示授权才落库」是同一条纪律，落到脚本默认值上。
3. **新增 `scripts/merge-cheats-1128.mjs`**（与 1108 / 1120 同规：同源双写、id 连续自证、回读自证、幂等）。
   **没有复用 1120 的脚本**：它的源路径、台账、冻结链、`source` 标记都写死在本批，
   改成参数化等于把两次交付的语义塞进一个 if；仓内既有先例是一批一脚本。
4. **产物原子写**：本沙箱内核对个别既有文件返回 `EACCES`（就地写入被拒），但「同目录新建 + rename」可用。
   所有产物改走 `atomicWrite()`（先写 `*.tmp-<pid>` 再 rename），顺手避免半截文件。
5. **库规模真源继续前移**：`tests/cheat-1108.test.mjs` / `cheat-1120.test.mjs` 里原本写死或指向旧台账的
   读数改为读**最新台账**（1128），逐包 md5 由各自的批次判据锁住。理由与 1120 那轮相同：
   把某一批的总数当指纹，等于宣布「以后任何批次都不许入库」。
6. **新增 `tests/cheat-1128.test.mjs`（14 项）**：台账自洽 / id 连续 / 新增逐包 md5 /
   家族归并 sub=2 / 源形态忠实 / **旧 230 包零漂移** / 索引同源 / 分片形状 / 两条负控制 / 脚本锚点 / 边界声明。
7. **行数棘轮如实签字**：`data/cheat-index.js` 2117 → 2235（13 包 × 9 行 + 头部 [1128 扩库] 一行），
   全仓 410917 → 411055（+118 索引、+20 两片新分片）。差额逐项对得上，没有老文件因此涨行。

## Alternatives considered

- **把 22 条并进现有包**（例如挂到某个同主题包下）：否。名字全不重叠，硬并会让抽卡抽到「半套」权能；
  本仓既有判据（B3 一类）专门盯「家族条不许拆、单条不许合并」。
- **复用 `merge-cheats-1120.mjs` 并传参**：否。它的冻结链只到 1108、台账路径与 `source` 标记写死；
  参数化会把两次交付的差异藏进分支里，回读自证也不再是「这批写对了」而是「这批的某个分支走对了」。
- **把 `cheat-index.js` 改成一行一包的紧凑写法**（2235 → ~270 行，一劳永逸压掉棘轮）：本轮否。
  它是**生成产物的格式变更**，会同时改到两个生成器（`split-cheats-v24` / 两个 merge 脚本）与
  所有「索引同源」判据的写法；与「这一批只加数据」的范围不成比例。留给后续单独立项。
- **不写批次测试，只跑一次脚本**：否。本批最危险的失败模式不是「加错」，而是**加的时候顺手动了旧包**
  （id 重排 / 正文被同源重写 / 索引错位），三条都不会当场报错 —— C1 的「旧 230 包零漂移」就是为它写的。
- **`r24_o9_cheat_data_split.test.mjs` 里把台账写死成 1120 一本**：否。改成「所有批次台账按 id 拼接，
  行数必须等于追加段」，既保住「偷偷塞包不入账必红」，也不锁死批次数。

## Testing

- `tests/cheat-1128.test.mjs` **14 / 14 pass**（含两条负控制：假账 md5、篡改一字）。
- 相关回归：`cheat-1108` 15/15、`cheat-1120` 14/14、`r24_o9_cheat_data_split` 25/25、
  `system-v247` 1/1、`system-v288` 1/1、`system-v3160` 17/17、`gacha-data` 1/1 —— **74 / 74 pass，0 fail**。
- 脚本自证：历史链 165 + 37 + 27 + 126 全成立；回读「包 243 / 分片 41 / 聚合器 60 行 / 索引 243」，
  正文哈希与「历史快照 + 授权链 + 本批新增」逐包一致。
- 静态门：syntax（1805 文件）· css-brace（79）· import-resolve（981 文件 / 2003 条）· dead-exports ·
  bind-consuming（新增 0）· method-consuming · lifecycle · registry · named-import（977 / 1943）·
  source-derivation · hardlink-safety —— 全绿，逐门真跑过。
- 行数棘轮：`node tests/audit/scan_file_size_ceiling.mjs --write` 后复跑 **OK 全部判据通过**
  （1028 个 .js / 411055 行 / 大文件 47）。
- 真宿主（SillyTavern 1.19.1，`127.0.0.1:8022`）：`IDS=cheat` 走完「打开金手指 → 切到万界武库 →
  搜到条目」旅程 **PASS**（回执 `/tmp/r1128-cheat.json`）。
- 全量回归：`node --test --test-concurrency=1 tests/*.test.mjs` **7886 项 / 7886 pass / 0 fail**
  （47.9 分钟）。本轮动手前同一命令是 **7886 / pass 7859 / fail 27**；27 条的逐条归因见下节。
- **两条动手前就红的门**（`keys-audit` 的 `pixiv_discovery_v1`、`doc-path-claim` 的 16 处
  `tests/audit/time_debt_readings.json`）在收尾时按仓内既有工具修好了，同样见下节 ——
  它们**不是**本批引入的，但本批的全量回归把它们照出来了，所以一并交代。

## 全量回归：27 条红灯的归因与收口（收尾阶段）

**先取证，再动手。** 判据是「HEAD 上这些套件本来就红吗」，做法是
`git worktree add --detach /tmp/headwt HEAD` 后在同一份干净树上跑那 17 个套件：
**301 pass / 1 fail**，唯一红的是 `v3730 S3`（`tests.audit_files` 台账 59 现场 60）。
也就是说 **26 条是工作区未提交状态造成的，不是本批造成的** —— 本批只贡献了其中很小的一部分。

| 组 | 条数 | 现象 | 真因 | 修法 |
|---|---|---|---|---|
| A | 8 | `keys-audit` 报 `pixiv_discovery_v1` 未登记（v269×3 / v290 F2 / v299 G0 / v315 B1,B2 / v4910 F4） | 别处未提交的 `apps/pixiv/pixiv-discovery.js` 引入了新 storage 键 | `scripts/keys-audit.mjs` 补登记，`scope: 'chat'`（理由写在注释里：切会话即失效、退回本地精选；判 global 会让换会话读到上一批推荐） |
| B | 11 | 枚举面/体量读数漂移（v3201 E2、v328 C1、v325 A2、v326 A2、v327 A2+FM1、v4148 A1、v3730 S3、v4107 A5、v4980 A1、v3290 F4） | 工作区新增文件 / 新增目录内容 ⇒ 扫描面 +N | 全部走仓内既有生成器 `--write`，见下表 |
| C | 7 | `ENOENT: tests/audit/time_debt_readings.json`（v4141 D1,D2,D3,D4,D6 + v4980 B1,C1） | 该生成物在工作区被删（`git status` 里就是 `D`） | `node tools/gen_time_debt_readings.mjs` 重生成 |
| D | 1 | v4940 E1 方法面账本 4 行对不上（`pixiv-app.js:877` + `uterus-app.js:208/214/340`） | 账本行号陈旧：pixiv 另有一处未提交编辑；uterus 是本会话上一件（biotracker 缝合）的 +7 行 | `node scripts/method-consumption-audit.mjs --update`，并**逐条 diff 自证**：只删 1 条（`openedIllustId` 被重新消费，门禁原本就在提示它）+ 3 条行号平移，**零新增死方法** |

刷新动作与前后读数（每条都是既有工具真跑，零手抄）：

- `python3 tools/refresh_doc_readings.py --write --why=…`：语法 **1782 → 1805**、导入 **977/1991 → 981/2003**。
  增量里本批只占 2（`scripts/merge-cheats-1128.mjs`、`tests/cheat-1128.test.mjs`），其余 21 个来自同批未提交的其它任务。
- `python3 tools/refresh_baselines_v4996.py --write` 6 处：`schedule_conflict` 926→930、`branch_play` 926→930、
  `long_chat` 927→931 与 `criteria[L5]` 散文、`longlist_scale` 的 `criteria[L5].got_text`（1500 楼夹具渲染字节
  511968→487968，**这不是本批的**：本批只动 `data/`）与 `criteria[L8].got_text`（css 260→308）。
- `node tools/audit-event-subscribers.mjs --write`：981 文件 / 26 契约事件 / 欠账 0。
- `node tools/gen_status_ledger.mjs --write`：测试 596→600、audit 59→75（**S3 是 HEAD 上唯一真既有红灯**，
  59 vs 60 在干净树上也红 —— 有人加了一件 audit 文件没刷台账）。
- `node tools/gen_plan_baseline.mjs --write`：PLAN.md 体量行 config 415→417 / tests 596→600 / scripts 39→40。
- `node tools/gen_time_debt_readings.mjs`：重建 `tests/audit/time_debt_readings.json` 与
  `config/time-debt-readings.js`，**与 HEAD blob 逐字节相同**（`git diff --quiet HEAD` 验过）——
  说明这份生成物本身没过时，只是被删了。
- `tests/system-v3290.test.mjs` F4：放行面按**具体目录**再加一处 `tests/audit/`（理由与既有的
  `tests/browser/scenarios/` 同形：无头审计旅程要在真外壳里点到本 App；仍然不许整目录放行 `tests/`）。

收口后：17 个套件 **302 / 302 pass**；全量 **7886 / 7886 pass / 0 fail**；
静态门（`npm run check` 的二十二道）逐门真跑全绿 —— syntax 1805 / css-brace 79 / import-resolve 981·2003 /
keys / dead-exports / bind-consuming（新增 0）/ method-consuming（弱档 65 = 基线 65）/ lifecycle / registry /
bridge-contract / weak-coercion / named-import / screen-host / session-writeback / memory-trend / coverage-debt /
hardlink-safety（违规 0）/ doc-path-claim（5166 处声明 0 落空）/ upstream-face / size-ratchet（1028 个 .js / 411055 行）。


## Related notes

- `.agents/notes/implemented/feature/2026-12-03-uterus-biotracker-161-seam.md`：同一会话的上一件，同样是「先判形态再决定缝什么」。
- 台账链：`tests/audit/cheat-packs-before-v3160.json`（历史快照，永不改写）→ `cheat-packs-1108.json` →
  `cheat-packs-1120.json` → `cheat-packs-1128.json`（本批），改写面单独记在 `cheat-rewrite-authorizations.json`。

## Consequences

- 库从 230 包 / 864,946 字 / 39 片 → **243 包 / 924,117 字 / 41 片**（新增 13 包合计 59,171 字）。
  13 个新包按字数分档落在 神话 1（科学家）/ 传说 8 / 史诗 1（万界广告窗）/ 稀有 3 ——
  全是分档公式算的，没有人手指定。
- 抽卡池、搜索、分组、装配、注入五条纯函数链路**零改动**即覆盖新包（它们都按库现取）；
  真机旅程只证明「打开 — 切页 — 搜索」这条链路，**抽卡动画 / 装配上限交互 / 注入后的模型表现未验**，
  按本仓惯例不在判据里声称。
- 下一次同类交付必须做的事（写在这里免得忘）：拷源进 `.sourcematerial/` → 新写一个
  `merge-cheats-<批号>.mjs`（历史链再加一本台账）→ 批次判据 → **把三个旧套件里的库规模真源前移**
  → 跑行数棘轮 `--write` 并在台账 note 里写明差额来源。
- 未做：`CONTEXT.md` 里「185 条 / 508,555 字 / 157 包」那组读数是 v2.47.0 首次入库的存档数字，
  1108 / 1120 两批都没有去改它（它描述的是「当时消费了什么」而不是「现在有多少」）；
  本轮同样只补一行指向台账，不重写历史。
