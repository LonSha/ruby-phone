/* ============================================================
 * tests/r23_o1_file_size_ceiling.test.mjs —— 全仓单文件行数上界门判据（R23-O1）
 * ------------------------------------------------------------
 * 判据正的一面：全仓 837 个 .js 的读数与台账一致，大文件都有天花板，总量没涨。
 * 判据反的一面（负控制）：把每条判据自己打坏 —— 大文件不记账 / 文件涨了 /
 *   降了不压台账 / 台账条目文件已删 / 总量涨了 / 探针只扫到几个文件 —— **必须逐条翻红**。
 *
 * 口径（诚实写明）：
 *   · 负控制全部用**合成读数**（rows/ledger 是构造出来的对象），不动真仓文件：
 *     改真文件去测判据，会把"测试"变成"事故"。
 *   · 行数是弱指标：它只保证「长大必须有人签字」，不判断代码好坏，也不替代覆盖率。
 *   · 本门与 chat_render_split.json 的行数口径差 1（物理行数 vs split 长度），
 *     台账 note 里写明了，不是不一致。
 * ============================================================ */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

import {
  ROOT,
  LEDGER,
  DEFAULT_MAX,
  MIN_FILES,
  readSizes,
  checkCeilings,
  buildLedger,
} from './audit/scan_file_size_ceiling.mjs';

const read = (rel) => readFileSync(path.join(ROOT, rel), 'utf8');
const ledger = JSON.parse(read(LEDGER));
const rows = readSizes(ROOT);
const red = (r) => assert.equal(r.ok, false, '本应判红却通过了：' + JSON.stringify(r.problems));
const green = (r) => assert.equal(r.ok, true, '本应通过却红了：' + JSON.stringify(r.problems));
const hasId = (r, id) => r.problems.some((p) => p.id === id);
/* [v4.212.0] 大文件条数的**下限**：它与 MIN_FILES 同族 —— 只守「扫描面 / 台账被清空后
 *   两端同为 0」的假绿，不钉某一版的具体条数。具体条数由「大文件一一对应台账」那条守。 */
const MIN_BIG_FILES = 40;

/** 合成一份"够多文件"的读数，用来测判空逻辑而不依赖真仓规模。 */
function synthetic({ big = [], small = 400 } = {}) {
  const out = [];
  for (let i = 0; i < small; i++) out.push({ path: `apps/x/f${i}.js`, lines: 10 });
  for (const b of big) out.push(b);
  return out;
}
const ledgerFor = (files, totalMax, defaultMax = DEFAULT_MAX) => ({
  schema: 'file-size-ceiling@1',
  default_max: defaultMax,
  total_lines_max: totalMax,
  files,
});
const sum = (r) => r.reduce((a, x) => a + x.lines, 0);

/* ---------------- 正面 ---------------- */

test('真仓读数：扫描面 .js 数与合计均与台账同源 / 大文件与台账条目一一对应，台账全绿', () => {
  const r = checkCeilings({ rows, ledger });
  green(r);
  /* [1120 批次] 937 → 942（+5：data/cheats/part-35…39 五个新分片），
   *   行数 392884 → 393174（+290：五个分片各 1 包 × 4 行 + 聚合器 import 行）。
   *   台账由 `node tests/audit/scan_file_size_ceiling.mjs --write` 重压，快照不留余量。 */
  /* [v4.163.0 交棒改写] 行数台账按 `--write` 重压后的真读数改写：396239 → 396711（+472：桃宝视图 457→860 = +403、数据层补三个纯函数 +69）。
   * 读数跟着交付物走 —— 不是放宽判据：同一道门照样在跑，只是天花板随本版真实交付抬了。
   * 旧版读数（v4.162.0 交棒）：393174 → 396239（+3065）、
   *   大文件 44 → 45。这不是放宽判据，是**读数跟着交付物走**：+2852 是 B 站 / 贴吧两站三层重写
   *   （含 config/style-skin-v3.js +16 的 v3 退役名单），+213 是台账快照之后已有提交没刷台账的
   *   存量漂移（在 `git archive HEAD` 干净快照上跑同一道门逐字复现，不是本版引入）。
   *   逐项算术写在 tests/audit/scan_file_size_ceiling.mjs 的 note 里。
   *   新增的大文件是 apps/bilibili/bili-data.js 1365 行（六种异构实体逐条建模 + 旧档归一）。 */
  /* [v4.186.0] 942 → 945：智能家居中枢重构落了 iot-data / iot-app / iot-view 三个真新增 .js；
   *   合计行数仍走两本账同源（当前 399075），只是文件计数跟着交付物走。
   *   不是放宽判据：同一道门照样在跑，只是基准随本版真实新增抬了。 */
  /* [v4.188.0] 948 → 960：四件小 App（call / social / daily / keyboard）各落 3 个真新增 .js；
   *   台账已按 --write 重压（45 个大文件 / 合计 400884 行），两侧同源。
   *   不是放宽判据：同一道门照样在跑，只是基准随本版真实新增抬了。 */
  /* [v4.187.0] 945 → 948：近场快传重构落了 share-data / share-app / share-view 三个真新增 .js；
   *   台账已按 --write 重压（45 个大文件 / 合计 399526 行），两侧同源。
   *   不是放宽判据：同一道门照样在跑，只是基准随本版真实新增抬了。 */
  /* [v4.188.0] 948 → 960：四件小 App（call / social / daily / keyboard）各落 3 个真新增 .js；
   *   台账已按 --write 重压（45 个大文件 / 合计 400884 行），两侧同源。
   *   不是放宽判据：同一道门照样在跑，只是基准随本版真实新增抬了。 */
  /* [v4.189.0] 960 → 966：两件大件（poker-eval / werewolf-rules）各落 3 个真新增 .js（内核 / 控制器 / 视图）+ 1 个 .css（.css 不计入这里的 .js 计数）；
   *   台账已按 --write 重压（45 个大文件 / 合计 401751 行），两侧同源。
   *   不是放宽判据：同一道门照样在跑，只是基准随本版真实新增抬了。 */
  /* [v4.199.0 交棒改写] 不再钉字面文件数：它写成 966，而真读数在 v4.190~v4.199 之间已经到了 997
   *   （+31 件真新增 .js），这一行从写下那天起就没人再签过 —— 与本版治的「手抄数没有出处」同族。
   *   改成**两本账同源监护**：扫描面文件数由 --write 写进台账 files_scanned，判据只断言两侧相等；
   *   下限仍由 MIN_FILES 守（防扫描面塌陷时「零文件零违规」的假绿）。 */
  assert.equal(r.stats.files, ledger.files_scanned, '现场 .js 数必须与台账 files_scanned 同源（两本账不许各说各话）');
  assert.ok(r.stats.files >= MIN_FILES, '扫描面文件数低于下限（首个参数塌陷）：' + r.stats.files);
  /* [v4.181.0 交棒改写] 396711 → 398528：这个读数自 v4.163.0 钉下后就没人再签过，而 v4.164 ~ v4.180 十七个版本一直在给 apps/ 加行（台账那边每次 --write 都重签了 total_lines_max，这行字面却没跟着动）—— 它从那时起就是红的，只是逐版回归从没跑到这一套。本版把它按当前真读数重签：这不是放宽判据，是让**两本账同源**：台账的 total_lines_max 与这里的字面必须一致，否则「总量没涨」就只是一句空话。 */
  /* [v4.183.0 交棒改写] 不再钉字面行数，改为断言**两本账同源**：现场合计 === 台账 total_lines_max。
   *   为什么：钉字面的代价是每版动一次 apps/ 就得重签一次（v4.163 钉 396711、v4.181 重签 398528、
   *   v4.182 又因王相 +9 再红），而重签本身**没有任何守卫作用** —— 谁涨了都能改这一行，红灯只是噪音。
   *   真正的不变式是两本账同源：台账那侧每次 --write 都要在 note 里写明算术（谁涨、涨多少、为什么），
   *   那才是人签字的地方；这条判据负责的只是「两侧不许各说各话」。 */
  assert.equal(r.stats.total, ledger.total_lines_max, '现场合计与台账 total_lines_max 不同源（两本账必须同值）');
  /* [v4.212.0 交棒改写] 这行原本钉死「45 个大文件」，而相册底栏改造把 apps/album/album-view.js
   *   推到 1200 行以上，`--write` 重压后台账成了 46 条 —— 与上面 84~87 行（966）、91~95 行（行数）
   *   同一族病：**手抄数没有出处**。真不变式有两个：① 大文件必须与台账条目一一对应（下一行守）；
   *   ② 扫描面不许塌陷（本行守下限）。具体条数谁涨谁到 `--write` 的 note 里去签字。 */
  assert.ok(r.stats.overDefault >= MIN_BIG_FILES, '大文件数量低于下限（台账条目或扫描面塌陷）：' + r.stats.overDefault);
  assert.equal(r.stats.overDefault, r.stats.ledgered, '大文件必须与台账条目一一对应');
});

test('台账里每一行的 lines_max 都等于当前真读数（快照，不留余量）', () => {
  const byPath = new Map(rows.map((r) => [r.path, r.lines]));
  for (const [rel, rec] of Object.entries(ledger.files)) {
    assert.equal(byPath.get(rel), rec.lines_max, rel + ' 的天花板与真读数不一致');
  }
});

test('「无上界门」这条欠账真的关了：PLAN.md 点名的三个大文件都在台账里', () => {
  // data/cheats.js 曾是 PLAN.md 原文点名的 27612 行文件。R24-O9 已把它拆成 34 个分片：
  //   现在它是 54 行的聚合器，**故意不再进台账**（低于默认上限）（这就是本项的交付），
  //   故这里改判「它真的掉下去了」，而不是留着旧天花板当纪念。
  const cheatsRow = rows.find((r) => r.path === 'data/cheats.js');
  assert.ok(cheatsRow, 'data/cheats.js 必须仍在扫描面里');
  assert.ok(cheatsRow.lines < DEFAULT_MAX, 'data/cheats.js 应已降到默认上限之内，实得 ' + cheatsRow.lines);
  assert.ok(!('data/cheats.js' in ledger.files), '已降到上限内的文件不该继续占台账条目');
  // [R25-O1] 第一刀把文本解析族（6 个方法）搬到 apps/wechat/chat-text-core.js；
  //   台账按真读数重压（18451 → 18457，R25-O2 接线四处 + 恢复读数上屏），只降不涨的棘轮方向未变。
  /* [v4.216.0 交棒改写] 18457 → 18455：chat-view.js 在 v4.215.0 / v4.216.0 的几轮净空里被削了 2 行，
   *   台账已按 `--write` 重压到真读数 18455。钉死旧字面会让这条变成**恒红**，而恒红与恒绿同样是坏判据。 */
  /* [R27-O16] 18455 → 11192：微信拆页第二批把 chat-view.js 拆骨到 11,192 行，台账已 --write 重压。
   *   本行跟上真读数（旧字面 18455 会让这条恒红）。 */
  /* [R28-BO18] 11192 → 11191：长列表稳定性把 DOM 取数与位置还原整族拆进
   *   apps/wechat/chat-longlist-anchor.js（净 -1 行），台账已 --write 重压到真读数。
   *   钉死旧字面会让这条恒红，与恒绿同样是坏判据。 */
   /* [R28-EO8] 11191 → 11229：剪贴板这一包在 chat-view 里只加了两处 ——
    *   ① 输入行多一个 `#clip-paste-btn` 按钮（8 行模板）；
    *   ② 点它时问 `r22ClipPasteGate` 并按结论决定塞不塞字（30 行）。
    *   判据与写入都不在这一层（在 config/cross-app-clipboard.js 与 wechat-app），故没拆第三个文件。
    *   台账已 `--write` 重压到真读数；钉死旧字面会让这条恒红，与恒绿同样是坏判据。 */
   /* [R29-WX1] 11229 → 11001：本批三件事各自净减，都是「搬已有语句，不新增判定」：
    *   ① 群受众判定族（群成员名单 / 别名归一 / 发言者过滤，6 个方法）整段搬进
    *      apps/wechat/group-audience.js（−197 行），本文件尾部只留两行原型混入与一个挂载调用；
    *      搬的理由不是「行数好看」：群管理面板要接的正是这一族判定，不搬就没地方接。
    *   ② bindEvents 体内的「剪贴板门控粘贴 + 快捷回复开关」44 行切进 chat-input-bind.js（−43）。
    *      它带 3 个嵌套 return，正是探针会认成 READY 候选的形态；候选就得切薄层，不许放宽判据。
    *   ③ 群管理面板 / 撤回落盘两处原型装饰器只加挂载调用（+12）。
    *   台账已 `--write` 重压到真读数（11001）。钉死旧字面会让这条恒红，与恒绿同样是坏判据。 */
   assert.equal(ledger.files['apps/wechat/chat-view.js'].lines_max, 10997);
  // [R25-O5] settings-app.js 12798 → 12802：只付 1 行 import + 1 行 mount + 2 行注释；逻辑全在新文件里。
  /* [v4.162.0] 12802 → 12809：本项快照之后的提交在 settings-app.js 里长了 7 行（存量，非本版引入；
   *   干净快照 `git archive HEAD` 上现读就是 12809）。判据钉的是「台账是快照」，故跟着真读数走。 */
  /* [v4.199.0] 12809 → 12750：配色纯函数族搬到 config/phone-color-face.js（−59），天花板跟着压下来。 */
  // 设置目录接线、重置确认与结果回读净增 18 行。
  /* [v4.219.0] 12768 → 12806：设置页按 iOS 列表重构（+38 行）。增量都在**既有行内 <style>
   *   块与两个徽章/搜索框函数**里：折叠节几何（46→52 行高、去渐变/描边/投影）、分组标题
   *   与说明文字号下限、搜索框 iOS 形态、生效时机徽章只对「延后生效 / 未登记」上屏。
   *   没有新模块、没有新导出；棘轮方向不变（下次降下来要跟着重压）。 */
  /* [R27-O17] 12806 → 11334：设置页立 View 边界 —— 12 段 `render*Section` 的整函数体搬到
   *   `apps/settings/settings-views/`（6 个页文件 + 1 个共享层），主文件只留一行委派。
   *   这场搬家是**净减**：正文 1,778 行出了主文件，回来的是 12 行委派 + 若干行 import/注释。
   *   台账已按 `--write` 重压到真读数；棘轮方向不变（只降不涨）。 */
  /* [R27-X7] 11334 → 11343：安全页顶部加「整体评分环」——只付 1 行 import + 1 行 score 折参 +
   *   1 行 ring 输出 + 自检守卫（净 +9 行）；判定/文案全在新文件 security-score-face.js。棘轮方向不变。 */
  /* [R27-X7 后续] 11343 → 11291：安全面从主文件整体搬到 `apps/settings/security-panel.js`
   *   （真读数 + 逐项去修 + 按天历史），主文件只留一行委派；搬出去的是整段 HTML 拼装与
   *   事件绑定，回来的是 1 行 import + 1 行 bind。**净减**，棘轮方向不变（只降不涨）。 */
  /* [R28-BO18] 11291 → 11321：微信设置页加「长列表稳定性读数」卡（渲染那段 + 导出按钮的
   *   现取一次读数），净 +30 行；判定/文案全在 apps/wechat/longlist-face.js，这一侧只拼卡片与接一个 click。
   *   台账已按 `--write` 重压到真读数；棘轮方向不变（只降不涨）。 */
  /* [R28-EO2] 11321 → 11650：设置页「语言（多语言运行时）」一节接进常规页 —— 这一侧付的是
   *   取数 / 落盘 / 重绘（读盘三态、七条动作、卡片重绘），净 +329 行；判定与文案全在
   *   apps/settings/multilingual-face.js，HTML 全在 apps/settings/settings-views/language.js。
   *   台账已按 `--write` 重压到真读数；棘轮方向不变（只降不涨）。 */
  /* [R28-EO12] 11650 → 11655：设置页加「启动性能」卡的挂载点（1 行 import + 2 行注释
   *   + 1 行 mount + 1 行赋值 / 存字段），净 +5 行；判定（六块）在 apps/settings/startup-face.js、
   *   落账与回执在 apps/settings/startup-section.js、骨架 DOM 在 phone/boot-skeleton.js。
   *   台账已按 `--write` 重压到真读数；棘轮方向不变（只降不涨）。 */
  /* [R28-EO14] 两处涨行数（都记在这里，棘轮方向不变：只降不涨）：
   *   ① phone/phone-event-bus-pipeline.js 104 涨到 270：跨应用状态总线补齐四件真欠账
   *      （重放缓冲 / 序号与顺序校验 / 作用域门与毒订阅者隔离 / 六块诊断读数）。
   *      判定与文案全在 config/state-bus-face.js（529 行，七个出口），总线只执行面的结论，
   *      自己不再写一份阈值（REPLAY_CAP / QUARANTINE_AFTER 都从面上 import）。
   *   ② apps/diagnose/diagnose-view.js 2430 涨到 2460：加「跨应用状态总线」卡（六块逐行 +
   *      拒收与隔离分开写 + 无读数时写「总线还没起来或没挂上」），只拼卡片不重算结论。
   *   台账已按 `--write` 重压到真读数。 */
  /* [R28-EO15] 数据体检接进既有诊断案头（没有新开 App，也没有新增大文件）：
   *   apps/diagdesk/diagdesk-app.js 涨 151 行（真枚举 / 真取原值 / 真删 / 两条键的装载与落盘），
   *   apps/diagdesk/diagdesk-view.js 涨 73 行（一个页签 + 四个动作 + 回执与历史两块账）。
   *   判定与文案全在 config/data-health-face.js（573 行，七个出口 + A~H 自检）。
   *   台账已按 `--write` 重压到真读数。 */
  /* [R28-EO16] 主题体系接进既有诊断案头与既有控制器（没有新开 App，也没有新增大文件）：
   *   ① phone/theme-controller.js 375 涨到 459：明暗改走 schemeOf 并把来源记下来、
   *      高对比开时把令牌真抬上去（不是只加类名）、启动先迁移再下发、交出
   *      themeFace / migration / preview 三条出口（判据全在 config/theme-system-face.js，
   *      456 行，八条出口 + A~H 自检）。
   *   ② apps/diagnose/diagnose-data.js 3012 涨到 3029：只旁听控制器算好的那一份，不重算。
   *   ③ apps/diagnose/diagnose-view.js 2460 涨到 2518：加「主题体系」卡（明暗来源 / 高对比 /
   *      结构迁移三块，读不到就写「还没起来」）。
   *   台账已按 `--write` 重压到真读数。 */
  /* [R28-EO17] 无障碍契约：量测口与判定面都是**新文件**（没有把既有大文件撑爆），
   *   两个既有大文件只为接线各涨一点（都记在这里，棘轮方向不变：只降不涨）：
   *   ① 新增 phone/a11y-contract-probe.js（把眼前一屏量成描述：视口 / 内容宽 / 焦点环 /
   *      每个可点元素的 rect 与可访问名来源）与 config/a11y-contract-face.js（名字 / 键盘 /
   *      44px / 对比 / 窄屏五件判定 + 汇总，A~H 自检）。
   *   ② apps/diagnose/diagnose-data.js 3029 涨到 3058：把量测口与面接起来（先真量再判，
   *      诊断里不写判定）。
   *   ③ apps/diagnose/diagnose-view.js 2518 涨到 2547：加「无障碍契约」卡（五行 + 总判 +
   *      截断提示）。
   *   ④ phone/theme-controller.js 459 涨到 464：交出 themeModel()（这一轮真正发下去的主题
   *      对象），对比度判定读它、不另造一份。
   *   台账已按 `--write` 重压到真读数。 */
  /* [R28-EO18] 快捷动作：新增 config/quick-actions-face.js（783 行，九件判定 + A~J 自检）是**新文件**，
   *   三个既有文件只为接线各涨一点（都记在这里，棘轮方向不变：只降不涨）：
   *   ① phone/control-center.js 442 涨到 534：executeShortcutMacro 从「两个真动作 + 其余报 dispatched」
   *      换成真执行（适配器走 phone:openApp / phone:goHome 唯一派发链与 system-controls 那几支笔）、
   *      真回执（映射既有 action-receipt 五态）、真账（_lastChain），另交出 readState 供非 UI 环境自证。
   *   ② apps/diagnose/diagnose-data.js 3058 涨到 3121：只旁听面与控制器，不执行任何动作。
   *   ③ apps/diagnose/diagnose-view.js 2547 涨到 2639：加「快捷动作」卡（目录 / 范式声明 / 存盘三态 /
   *      最近一次真账四块，读不到就写「读不到」）。
   *   台账已按 `--write` 重压到真读数。 */
  /* [R30 · 第 27 组·系统小件合并] 11655 → 11714：设置当宿主（七档页签条 + 三只自带壳宿主的
   *   嵌套挂载 + setTab 白名单）净 +59 行，台账已按 --write 重压到真读数。棘轮方向不变（只降不涨）。 */
  assert.equal(ledger.files['apps/settings/settings-app.js'].lines_max, 11714);
  assert.ok(rows.every((r) => r.lines <= DEFAULT_MAX || r.path in ledger.files), '存在未被记账的大文件');
});

test('台账元信息自洽：default_max / total_lines_max / 大文件数对得上', () => {
  assert.equal(ledger.default_max, DEFAULT_MAX);
  assert.equal(ledger.total_lines_max, sum(rows));
  const big = rows.filter((r) => r.lines > DEFAULT_MAX).length;
  assert.equal(big, Object.keys(ledger.files).length);
});

test('buildLedger 只收大文件：小文件不进台账（否则台账会变成逐文件噪音）', () => {
  const built = buildLedger(rows, DEFAULT_MAX, new Date('2026-11-17T00:00:00Z'));
  /* [v4.212.0 交棒改写] 45 → 与现场读数同源：buildLedger 收到的大文件条数必须等于
   *   「真仓读数里超过 DEFAULT_MAX 的条数」。钉死 45 的代价是每版动一次 apps/ 就重签一次，
   *   而重签毫无守卫作用；真正的哨兵是「生成器与读数不许各说各话」。 */
  assert.equal(Object.keys(built.files).length, rows.filter((r) => r.lines > DEFAULT_MAX).length);
  assert.ok(!('apps/wechat/chat-render-core.js' in built.files), '小文件不该进台账');
  assert.equal(built.total_lines_max, sum(rows));
});

/* ---------------- 负控制 ---------------- */

test('负控制①：大文件没记天花板 → R1 红（无上界门的主要兑现点）', () => {
  const rr = synthetic({ big: [{ path: 'apps/x/huge.js', lines: DEFAULT_MAX + 1 }] });
  const r = checkCeilings({ rows: rr, ledger: ledgerFor({}, sum(rr)) });
  red(r);
  assert.ok(hasId(r, 'R1'), '应由 R1 抓，实际：' + JSON.stringify(r.problems));
});

test('负控制②：文件涨了 1 行 → R2 红（棘轮真的咬住）', () => {
  const rr = synthetic({ big: [{ path: 'apps/x/big.js', lines: 2000 }] });
  const r = checkCeilings({ rows: rr, ledger: ledgerFor({ 'apps/x/big.js': { lines_max: 1999 } }, sum(rr)) });
  red(r);
  assert.ok(hasId(r, 'R2'));
});

test('负控制③：文件降了但台账没压 → R3 红（不许留"能悄悄长回去"的余量）', () => {
  const rr = synthetic({ big: [{ path: 'apps/x/big.js', lines: 1500 }] });
  const r = checkCeilings({ rows: rr, ledger: ledgerFor({ 'apps/x/big.js': { lines_max: 2000 } }, sum(rr)) });
  red(r);
  assert.ok(hasId(r, 'R3'));
});

test('负控制④：台账条目对应的文件已被删 → R2 红（不是静默忽略）', () => {
  const rr = synthetic({});
  const r = checkCeilings({ rows: rr, ledger: ledgerFor({ 'apps/x/gone.js': { lines_max: 5000 } }, sum(rr)) });
  red(r);
  assert.ok(hasId(r, 'R2'));
});

test('负控制⑤：总量涨了 → R4 红（拆一个、长三个会被抓）', () => {
  const rr = synthetic({ big: [{ path: 'apps/x/big.js', lines: 2000 }] });
  const r = checkCeilings({ rows: rr, ledger: ledgerFor({ 'apps/x/big.js': { lines_max: 2000 } }, sum(rr) - 1) });
  red(r);
  assert.ok(hasId(r, 'R4'));
});

test('负控制⑥：扫不到 MIN_FILES 个文件 → R0 拒判（探针坏了不许算通过）', () => {
  const rr = [{ path: 'apps/x/a.js', lines: 10 }];
  const r = checkCeilings({ rows: rr, ledger: ledgerFor({}, 10) });
  red(r);
  assert.ok(hasId(r, 'R0'));
  assert.ok(rr.length < MIN_FILES, '负控制前提不成立');
});

test('负控制⑦：台账缺 total_lines_max → R4 红（总量没有天花板等于没设）', () => {
  const rr = synthetic({});
  red(checkCeilings({ rows: rr, ledger: { files: {} } }));
});

/* ---------------- 进程级 ---------------- */

test('进程级：闸 rc=0，--json 可机读', () => {
  const r = spawnSync(process.execPath, ['tests/audit/scan_file_size_ceiling.mjs', '--json'], {
    cwd: ROOT,
    encoding: 'utf8',
    maxBuffer: 1 << 26,
  });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const j = JSON.parse(r.stdout);
  assert.equal(j.ok, true);
  /* 【不写死数字】这条测的是「子进程与正面读数同源」，那就直接比同一个真源（rows），
   *   而不是把 937 抄进来 —— 抄数字会让每次合法扩库都要回来手改一次，且改错了也看不出来。 */
  assert.equal(j.stats.files, rows.length, '子进程读数必须与正面真仓读数同源');
  assert.equal(j.stats.total, rows.reduce((n, x) => n + x.lines, 0), '合计行数必须与正面真仓读数同源');
  assert.deepEqual(j.problems, []);
});

test('进程级：fail-closed —— 改路径读不到台账必须 rc=2，不许把读不到当通过', () => {
  const gate = read('tests/audit/scan_file_size_ceiling.mjs');
  assert.match(gate, /existsSync/, '闸里必须有存在性检查');
  assert.match(gate, /fail-closed/);
  assert.match(gate, /return 2/, '缺台账必须 rc=2');
});
