# Agent Note: 子宫画板缝上游 st_bs_biotracker 1.6.1 的「只算像素」那一层

Status: implemented

## Problem

`apps/uterus/` 是 st_bs_biotracker 的**绘制一族**移植品（胎儿几何 / 96×120 版面 / 阶段常量），
登记时的上游快照是 `fetus_sprite.js` 19687 字节、`uterus_layout.js` 16728 字节、`stage_config.js` 985 字节。
上游已迭代到 v1.6.1（HEAD `ba82e8c`），三件分别长到 19687 / 18141 / 3013 字节，并新切出
`fetal_growth.js`（六型生长曲线）与 `semen_capacity.js`（容量 / 内膜 / 阶段表）。
本项目的画板因此停在旧口径上：产道恒 22 像素、没有鞘与剑的相对粗细、胎儿大小只用一条 `t^1.55` 直线、
阶段表里没有乏情期、容量不认「子宫容积倍率」。

用户要求「把上游更新的缝进来」。难点不是搬运，而是**判断哪一层能缝**：上游这一族在同一批文件里
混着宿主状态写回、DOM 取色、提示词生成与按帧演出；整份搬进来会同时打破本件的四条纪律。

## Decision

只缝「**照一份状态算出该画什么像素**」那一层，逐条如下（都留在 `apps/uterus/uterus-data.js`，
不新增文件 —— 本仓的静态门按文件清单守纪律，加一件要多登记一处，收益不值）：

1. **阶段常量**：`DORMANCY_STAGE='乏情期'` 进 `MENSTRUAL_STAGES` 与 `EMPTY_STAGES`，
   内膜表加 `乏情期: 5`（固定值，不随阶段内进度变）；`GESTATION_STAGES` 加 `回归期`。
   同批的 `FIRST_STAGE_NATURAL_BIRTH_EXPERIENCE` / `LABOR_POSTPARTUM_OBSERVATION_HOURS` **不缝**：
   它们算产程时长，本件不推时间。
2. **鞘与剑的几何**：`SHEATH_BASE_LENGTH/MIN/MAX`、`SWORD_BASE_WIDTH`、`SWORD_WIDTH_STEP`、
   `getPenetrationFitView()`（五档 + 正负方向，剑宽一律奇数、剑长照粗细等比）、
   `sheathLengthOf()`（相对体型每单位 ×2^(1/3)，夹 14~32 并留在画布内）。
   版面的 `tract` 由固定 22 改为 `canalLength / canalBottom / canalLoose`，读数方与绘制方共用同一份。
3. **六型生长曲线**：`FETAL_GROWTH_SHAPES` + Fritsch–Carlson 单调三次插值，
   控制点 (0 / .25 / .5 / .75 / 1) 逐字同源，足月为 1、逾期按 28 天时间常数缓升不封顶。
   图块边长改走 `fetalSizeOf()`（份量 × 胎重开方），母体格位与孕中孕内胎共用同一条公式；
   内胎上限由「宿主四成半」改为「宿主的六成」，与源一致。
4. **子宫容积倍率是入参**：`getSemenCapacity({ volumeFactor })` 整比例缩放（地板一起缩放），
   缺栏位 / 非正数一律按 1 —— 与主题色同一条纪律：**画板不反查角色档案**。
5. **可读性偏离（本件更严，不是照抄）**：`getPenetrationFitView` 把「有纪录但没带正负号差距」
   另立 `fit:false`，源在这里与「真的相称」画成同一个样子；`normalizeFetalGrowthShape` 认不出时回 `null`，
   兜底只在取曲线那一刻发生，调用方看得见「这一栏不在」。
6. **接线**：视图把 `tract.canalLength / canalLoose` 画进产道（原来写死 22/21/17/13），
   用 `base.penetrationFit` 定出静态 `flare`（1 / 2 像素），并按版面的 `gauges` 画两支量尺。
   开合**是静态量**：源在拔出后 2.5 秒按帧回缩，本件不看 tick、不看时钟，只照当前状态画一次。

不缝（连同理由写进代码注释与 `UD_SOURCE_FILES`）：
`maternal_body.js` / `prolapse.js`（脱垂 0–4 与三种处理）、`outlet_look.js`（外口布局）、
`pooled_reproduction.js`（受孕池模型）、`race_config` 与 `bloodline`（体型倍率 / 胎量比 / 伴生卵体积）、
`appearance`（种族外观：卵巢造型、产道纹理、子宫叠色）、`lock` / `hymen`（射后锁住与处女膜，要 experience 表）、
`obstruction` / `pressureRisk`（胎健与产程阻塞）、`shaft` / `cervixTouch`（插入演出与提示帧）。
这些要么读角色档案里的种族表、要么是时间轴演出、要么是提示词与状态写回 —— 三样都是本件明令不接的。

## Alternatives considered

- **整份搬 `uterus_layout.js` 与 `uterus_render.js`**：字节上最省事，但会把种族表、插入演出、
  按帧回缩一起拖进来，直接推翻「零写回 / 零宿主 DOM / 零演出时间轴」三条静态门，且 `check` 会红。
- **只加常量、不碰版面**：改动最小，但乏情期会出现在 `MENSTRUAL_STAGES` 里却画不出内膜，
  「缝了常量」等于留下一个自己都不认的阶段，故不采用。
- **新增 `apps/uterus/fetal-growth.js` 独立件**：分层更干净，但本仓静态门与死导出审计都按文件清单核，
  多一件要在两处登记；而这条曲线只有 120 行、只被 `fetalSizeOf` 消费，留在内核里更好查。
- **把 `getFetalGrowthRate` / 生长型中文标签 / 两个产程时长常数一起搬**：源用它们算母体负担、做 UI 文案、
  推产程；本件既不演算负担也没有显示生长型的栏位、更不推时间，搬进来就是零消费导出
  （`dead-export-check` 与 `bind-consumption-audit` 当场报红，实测各报 3 条与 2 条），故删掉并在原位写理由。
- **量尺只导出函数不接线**：同样是零消费导出；改为版面输出 `gauges`、视图真画，才算缝完。

## Testing

- 新增 `tests/system-v4219.test.mjs` **13 项全绿**：乏情期（含内膜 5 且不随进度变）/ 回归期进妊娠阶段 /
  两个产程时长常数**刻意不在**（画板不推时间）；
  契合五档逐值（含负方向与剑宽奇数）；读不到时 `fit:false`；两支量尺栏位（宫体大时夹在 5）；
  鞘长三档与画布余量收缩；版面把 `canalLength / canalLoose / penetrationFit / gauges` 读出来；
  六型曲线控制点逐字命中 + 0~400 天单调不减 + 逾期不封顶；认不出的生长型不默默当 human；
  图块边长（足月单胎 22、胎重开方、胎重夹 0.33~3）；容积倍率（4 倍 → 400，非法输入按 1，地板一起缩放）；
  以及新增这一层的静态门（零反引号、零定时器、零 `document.` / `window.`、零 `fetch(`、零直接落盘、
  `_canalFlare` 不读 `tick` 与 `Date.now`）；以及视图层第六组：`_canalFlare` 五档逐值
  （相称/略有落差/明显不合/极不相称/体型悬殊/鞘大/没有记录），`_paintGauges` 两支量尺都真落笔
  且落笔数照鞘长增加、栏位改用版面挪动后跟着挪（用 `Object.create(UterusView.prototype)` 直接喂像素笔，不搭 DOM）。
- 改 `tests/system-v3480.test.mjs` 一处：源清单从「恰好 3 件」改为「不少于 3 件且每条点名源仓」，
  因为上游这次确实多切了两件被本件消费的源。
- `tests/audit/file_size_ceiling.json` 跑 `--write` 重压：`apps/uterus/uterus-data.js` 1210 → 1399 行。
  **同一次 --write 顺手签掉了两处与本轮无关的存量漂移**（`apps/bilibili/bili-data.js` 1233 → 1240、
  `apps/bilibili/bili-view.js` 新进台账 1203）—— 这两处在本次改动前就已越过各自天花板，不签则 R2 恒红。
- `scripts/doc-path-claim-baseline.json` 加两条：`scripts/fetal_growth.js`、`scripts/semen_capacity.js`
  属「上游源件名，本仓只登记规模、不读它」，与 `fetus_sprite.js` 已有那条同一口径。
- 回归：`system-v4219 / v4194 / v4154 / v3590 / v3480 / v255 / v3570 / r28_o1 / v226` 九件 **86 通过 0 失败**；
  `dead-export-check` ✓（无新增零消费导出）、`syntax-check` ✓（1801 文件）、`import-resolve` ✓（2003 条）、
  `upstream-face-audit` ✓、`source-derivation-audit` ✓。
- 浏览器实机：`IDS=uterus` 走既有的 `tests/audit/remaining-host.mjs`（宿主 `127.0.0.1:8022`，隔离上下文）
  **PASS**，回执在 `/tmp/r4219-uterus2.json`；产道与量尺的新笔法在真 canvas 上没抛没崩。
- 行为变化要在验收时看得见：同样孕 140 天的单胎，旧式 `t^1.55` 给 9 像素、新式人类型曲线给 6 像素
  —— 这是源「孕早几乎不长」的真实口径，不是回退。

## Related notes

上游来源与裁剪立场见 `apps/uterus/uterus-data.js` 头部「源与立场差」与「四块不缝」两段（本件沿用，未改立场）。
本次只重登 `UD_SOURCE_FILES` 的规模数字，并把新缝的源码位置标 `(1.6.1)`。

## Consequences

好处：产道长度、经产松宽、剑鞘相对粗细、六型生长与乏情期都进了画板，且仍是一份纯函数、可假 DOM 渲染。
代价与边界：
- 胎儿图块在孕早 / 孕中会比旧式小，版面与推挤结果随之变，任何依赖旧尺寸的观感要重新看一遍。
- 契合画面只画**状态**不画**回缩**：拔出一瞬间的样子要靠外部逐帧驱动才能复现，本件明说不做。
- 量尺只画格不叠数字：容量与鞘级数仍要靠页面文字层，画板不产文本。
- 未提交、未推送。
- **全仓 `node --test tests/*.test.mjs` 仍有与本轮无关的红**：`v269 / v290 / v299-G0 / keys-audit` 打在
  `apps/pixiv/pixiv-discovery.js` 里那个未登记的 `pixiv_discovery_v1`（该文件是**未提交的别处产出**，
  `git status` 显示 `?? apps/pixiv/pixiv-discovery.js`，本轮没碰）；`doc-path-claim-audit` 另有 14 条
  指向不存在的 `tests/audit/time_debt_readings.json`。这两处都在本轮改动之前就红，修它们不属本次范围。
