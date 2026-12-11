#!/usr/bin/env node
/* ============================================================
 * tests/audit/scan_file_size_ceiling.mjs —— 全仓单文件行数上界门（R23-O1）
 * ------------------------------------------------------------
 * 【它解决什么】
 *   PLAN.md 里那条「无上界门：data/cheats.js 27612 行、chat-view.js 19977 行，谁都不拦」
 *   是立项时的真读数，也是这次要兑现的欠账。只给 chat-view.js 设天花板（R22-O1 那一条）
 *   等于只拦一个文件：谁都能在 settings-app.js 里再长出一个 1.2 万行。
 *
 *   所以这道门的口径是**全仓 + 默认上限 + 逐文件棘轮**：
 *     · 默认上限 DEFAULT_MAX：任何 apps/ config/ 下的 .js 超过它就是「大文件」，
 *       必须逐条落进台账（不是禁止，是"要长就得记账"）；
 *     · 逐文件 lines_max：台账里记的是**当前真读数**，只降不涨；
 *     · 总量：全仓 .js 行数之和也只降不涨（防"拆一个文件、新增三个文件"）。
 *
 * 【为什么 R3 要求 lines_max == 当前行数（而不是留余量）】
 *   留余量就等于允许"悄悄长回去一点"。所以拆完/删完必须跑 --write 把台账压下来，
 *   压的动作要留在提交里。涨了 → R2 红；降了没压 → R3 红（提示跑 --write）。
 *
 * 【诚实写明】
 *   · 行数是弱指标：它不判断代码好坏，只保证「长大必须有人签字」。
 *   · 本门不替代覆盖率；覆盖率台账仍以 coverage_baseline.json 为准（R23-O4 处理）。
 *
 * 用法：
 *   node tests/audit/scan_file_size_ceiling.mjs            # 检查（默认）
 *   node tests/audit/scan_file_size_ceiling.mjs --write    # 重写台账（拆完/删完才用）
 *   node tests/audit/scan_file_size_ceiling.mjs --json     # 机读
 * 退出码：0 通过 / 1 违规 / 2 结构失效（fail-closed）
 * ============================================================ */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(HERE, '..', '..');

export const PLAN = 'R23-O1';
/* 扫描清单：所有放产品代码的根目录。刻意**排除** tests/（判据本身）与 docs/（文档）。
 * assets/ 也扫：vendored 单文件将来若长大，同样要有人签字（台账 note 里写清是 vendored）。
 * 这条清单漏一个目录，就等于那个目录没有上界 —— PLAN.md 点名的 data/cheats.js 27611 行
 * 正是「只扫 apps 就会漏掉」的现场证据。 */
export const TARGET_DIRS = ['apps', 'config', 'data', 'phone', 'workers', 'assets'];
export const LEDGER = 'tests/audit/file_size_ceiling.json';
/** 新文件的默认上限：超过它就必须落台账。 */
export const DEFAULT_MAX = 1200;
/** 探针自检下限：扫不到这么多 .js 说明路径/结构变了，不许算通过。 */
export const MIN_FILES = 300;

const argv = process.argv.slice(2);
const JSON_MODE = argv.includes('--json');
const WRITE = argv.includes('--write');

export const linesOf = (text) => text.split('\n').length - (text.endsWith('\n') ? 1 : 0);

/** 递归收集 .js（跳过 node_modules / .git）。 */
export function collect(rootDir, dirs, out = [], base = rootDir) {
  for (const d of dirs) {
    const abs = path.join(rootDir, d);
    if (!fs.existsSync(abs)) continue;
    const stack = [abs];
    while (stack.length) {
      const cur = stack.pop();
      for (const e of fs.readdirSync(cur, { withFileTypes: true })) {
        if (e.name === 'node_modules' || e.name === '.git') continue;
        const p = path.join(cur, e.name);
        if (e.isDirectory()) stack.push(p);
        else if (e.name.endsWith('.js')) out.push(path.relative(base, p).split(path.sep).join('/'));
      }
    }
  }
  return out;
}

/** 读全仓读数：[{ path, lines }]，按行数降序。 */
export function readSizes(rootDir = ROOT) {
  const files = collect(rootDir, TARGET_DIRS).sort();
  const rows = files.map((rel) => ({ path: rel, lines: linesOf(fs.readFileSync(path.join(rootDir, rel), 'utf8')) }));
  rows.sort((a, b) => b.lines - a.lines || (a.path < b.path ? -1 : 1));
  return rows;
}

/* ---------------- 判据（纯函数，便于负控制） ---------------- */

/**
 * @param {{rows: {path:string,lines:number}[], ledger: object, defaultMax?: number}} o
 * @returns {{ok:boolean, problems:{id:string,msg:string}[], stats:object}}
 */
export function checkCeilings({ rows, ledger, defaultMax = DEFAULT_MAX }) {
  const problems = [];
  const push = (id, msg) => problems.push({ id, msg });
  const known = (ledger && ledger.files) || {};
  const byPath = new Map(rows.map((r) => [r.path, r.lines]));

  /* R0：探针自检 —— 扫不到足够文件就是探针坏了，不是"没有大文件" */
  if (rows.length < MIN_FILES) {
    return { ok: false, problems: [{ id: 'R0', msg: `只扫到 ${rows.length} 个 .js（<${MIN_FILES}），探针失效，拒判` }], stats: { files: rows.length } };
  }

  /* R1：大文件必须有天花板（无上界门的主要兑现点） */
  for (const r of rows) {
    if (r.lines <= defaultMax) continue;
    if (!(r.path in known)) {
      push('R1', `${r.path} 有 ${r.lines} 行（> 默认上限 ${defaultMax}）但没有天花板记录 —— 大文件必须落台账`);
    }
  }

  /* R2：只降不涨（逐文件棘轮） */
  for (const [rel, rec] of Object.entries(known)) {
    const now = byPath.get(rel);
    if (now === undefined) {
      push('R2', `${rel}：台账里有天花板，但文件已不存在（删文件要同步跑 --write）`);
      continue;
    }
    const max = Number(rec.lines_max);
    if (!Number.isFinite(max)) {
      push('R2', `${rel}：lines_max 不是数字（${JSON.stringify(rec.lines_max)}）`);
      continue;
    }
    if (now > max) push('R2', `${rel}：${now} 行 > 天花板 ${max}（涨了；真需要长就写进台账并说明）`);
  }

  /* R3：台账必须是当前快照（降了不压 = 下次能悄悄长回去） */
  for (const [rel, rec] of Object.entries(known)) {
    const now = byPath.get(rel);
    if (now === undefined) continue;
    const max = Number(rec.lines_max);
    if (Number.isFinite(max) && now < max) {
      push('R3', `${rel}：现 ${now} 行 < 台账 ${max}，天花板没跟上（跑 --write 压下来，让"降"留在提交里）`);
    }
  }

  /* R4：总量只降不涨 */
  const total = rows.reduce((a, r) => a + r.lines, 0);
  const totalMax = Number(ledger && ledger.total_lines_max);
  if (!Number.isFinite(totalMax)) push('R4', '台账缺 total_lines_max（总量没有天花板）');
  else if (total > totalMax) push('R4', `全仓 .js 合计 ${total} 行 > 天花板 ${totalMax}（拆一个、长三个也会被这条抓到）`);

  const stats = {
    files: rows.length,
    total,
    overDefault: rows.filter((r) => r.lines > defaultMax).length,
    ledgered: Object.keys(known).length,
  };
  return { ok: problems.length === 0, problems, stats };
}

/** 由当前读数生成台账（--write 用）。 */
export function buildLedger(rows, defaultMax = DEFAULT_MAX, now = new Date()) {
  const files = {};
  for (const r of rows) {
    if (r.lines <= defaultMax) continue; // 小文件不必逐条记账
    files[r.path] = { lines_max: r.lines, note: '大文件（> 默认上限），只降不涨；真需要长就在提交里改这里' };
  }
  return {
    schema: 'file-size-ceiling@1',
    plan: PLAN,
    note: '全仓 apps/ config/ 下 .js 的文件行数天花板。台账里只收「大文件」（> default_max）；小文件靠 default_max 兜底。lines_max 记的是当前真读数，只降不涨：涨了 R2 红，降了不压 R3 红。行数口径 = 物理行数（末尾换行不计）：所以 chat-view.js 在这里是 18531，而 chat_render_split.json 的 view_lines_max 用的是 split 长度 18532，两者差 1 是口径差不是不一致。 R23-O2（同文件内/出文件切片）之后该文件是 18449。' +
      ' **总量棘轮的一个已知代价**：把方法体内的一段搬到新模块，会让全仓行数**上涨**（每个切片至少要付函数壳 + 调用点这 6 行），R23-O2 为此涨了 24 行（402654 → 402678）。这不是偷偷长，是切片本身的成本，已写在这里并在提交里可见；要抵消它得靠后续真正删代码，不能靠「不压台账」。' +
      ' **R25-X4/X6 的上涨（381454 → 382634）**：两个新内核落盘 —— config/time-format.js（335 行）与 config/notify-tiers.js（337 行）；其余是「内核必须接到真实消费点」的接线成本：settings-app.js +230（两节控件与绑定）、diagnose-view.js +92、phone-shell.js +29、diagnose-data.js +27、calendar-view.js +16、wechat-app.js +5、phone-view.js +3。这几处正是判据 X4-1/X6-11 要求的「不只交模块」的代价：只写内核不接消费点的方案行数更少，但那是文档写了 ≠ 代码在。压回原位的唯一正当手段是 R25-O1 拆骨（settings-app.js 12795 / chat-view.js 18449），不是把接线删掉。' +
      ' **R25-X5/X9 的上涨（382637 → 383229）**：同样不是偷偷长，是「内核 + 真消费点」四件套的成本 —— config/layout-breaks.js（205 行，三档断点的唯一真源）与 config/story-clock-fanout.js（149 行，剧情钟四面同一次计算）两个新内核，加上必须把它们接到用户看得见的地方：phone-shell.js +59（resize/orientationchange 真监听 + 属性上屏与读回）、diagnose-view.js +96 / diagnose-data.js +43（两张新卡：布局对拍 + 四面与锁屏真 DOM 对拍）、index.js +59（补上缺了很久的 `storyNow` import + 广播与首帧）、lock-screen.js +30（`_nowParts` 从不接钟改为读联动面）、phone.css +51（三档属性选择器；.css 不进本条判据但如实列在这里）。反向的一笔：screen-adaptive-layout-engine.js 由 53 行改成 74 行的**消费者**（旧实现自带一套 768/480/360 阈值与 `Number(w) || 375` 的假默认值，已删）。换言之这轮把「模块在盘」变成「机制在用」，代价就是接线行数；压回原位仍只能靠 R25-O1 拆骨（index.js 15186 / chat-view.js 18449 / settings-app.js 12798），不能靠删接线。' +
       ' **R25-X2 的上涨（383229 → 383754）**：config/time-machine.js（387 行，只读回放内核）落盘，加接线与读回：backupdesk-app.js +68（replayMoment / 机器视图 / 换会话丢态）、backupdesk-view.js +58（时刻按钮 + 四行 + 结论行 + 读回对拍）。这一笔**不碰任何写盘路径**（内核不 import 存储、replayMoment 方法体零写入），所以它换不来行数回落；压回原位仍只能靠 R25-O1 拆骨（index.js 15188 / chat-view.js 18449 / settings-app.js 12798）。' +
       " **R25-O6 的上涨（383754 → 384250）**：config/data-growth.js（342 行，零 import 的占用测量内核）落盘，加接线：backupdesk-app.js +97（measureGrowth 逐键 try storage.get、快照 moments 按 bytesOfValue、预览与增量）、backupdesk-view.js +65（占用榜 + 未归属红字 + 读失败点名 + 预览「会失去什么」）。这一笔全部是「内核 + 真消费点」，没有删任何现有实现，所以净涨；它换来的东西是「读不出 ⇒ unknown，绝不画成 0 字节」与「预览 applied 恒 false」。压回原位仍靠 R25-O1 拆骨（index.js 15188 / chat-view.js 18449 / settings-app.js 12798）。" +
       " **R25-O1 第一刀（384250 → 384259）**：把 chat-view.js 里 6 个零 this 的纯文本解析方法（cleanAbnormalSpaces / _readBracketGroupAt / _parseIncomingCallMarker / _extractQuickReplyPayload / _parseWeiboCommentLine / _parseManualTimeAdvanceCommand，共 129 行）搬到 apps/wechat/chat-text-core.js（158 行），chat-view.js 由 18449 → 18323。顺手收敛了重复：wechat-data.js 里 _readBracketGroupAt 还有一份逐字相同的同源副本（判据 O1-12 当面点名），已删掉 25 行改为消费唯一实现。总量仍微涨 9 行是拆骨本身的手续费（提取件头注 + import + Object.assign 混入），调用点一行未改所以还看不到红利；刀口继续往 index.js 15188 / settings-app.js 12798 推。" +
       " **R25-O2 的上涨（384259 → 384551）**：config/chat-scroll-memory.js（158 行，纯函数台账，零 DOM、零存储、时钟由参数给）落盘，加接线：chat-view.js 18323 → 18457（+134：记账/恢复/绑定/读数上屏四段，加「首次加载贴底要让位给已恢复位置」的让位规则，再把 csmVerdict 真消费进恢复读数）。算术对得上：+158（内核）+ +134（接线）= +292，就是 384259 → 384551 的全部差额，没有第三笔偷偷长出来的东西（index.js +4 的 import 与装配点不在这张台账的扫描面：台账只收 apps/ 与 config/ 下的 .js，这是既有口径）。这一笔换来的不是抽象概念：浏览器层真跑 1 万条消息，切到桌面再回来，scrollTop 5713 → 5713（delta 0），同一个场景改前是 5713 → 11411（被强制贴底顶掉）。压回原位仍靠继续拆 index.js 15188 / settings-app.js 12798。" +
      ' **R25-O3 的上涨（384551 → 384790）**：config/media-lifetime.js（170 行，零 DOM / 零存储 / 零计时器，时钟由参数给）落盘 —— 它把「谁还活着」「怎么释放」「释放完的回执」「前后内存对拍」四件事收成一处纯函数；接线只有一处 apps/album/album-view.js 1017 → 1086（+69：openPreview 先登记再挂 DOM、closePreview 真调 releasePreviewMedia 摘 src、换图先释放旧覆盖层、dataset 读数、工具条可见读数、render 补写 dataset）。算术对得上：+170 + +69 = +239，正好是 384551 → 384790 的全部差额（index.js +2 的装配点不在这张台账的扫描面：只收 apps/ 与 config/ 下的 .js，这是既有口径）。这一笔换来的是浏览器层真读数：连开 20 张 320x320 真图（合计 175 KiB）逐张关掉后，live 归零、每张的 src 都真摘、回执 20/20 ok、dataset.mlReleased=20；修前 closePreview 只 remove() 元素，src 留在节点上等 GC 顺手。' +
      ' **R25-O4 的上涨（384790 → 384875）**：config/style-lazy.js（258 行：9 条搬出账 + 注入计划/回执/前后对比 + 执行器 + 自检）落盘，取代了 R24-O3 那个纸面模块 config/style-loader.js（173 行，planStyleShards 按权重**编**字节、load() 只往 Set 里塞字符串，从不插 DOM、从不取文件）。净算术：+258 − 173 = +85，加上 index.js +30（装配点 + openApp 咽喉的 Promise.all 接线与读数上屏；index.js 不在本条扫描面，如实列在这里）。这一笔换来的是浏览器层真读数：首屏 link[id^=app-style-] 数=0、探针 --nsm-bg 首屏读空串、打开 needsim 后读 #eef1f6、没打开的 soundkit 仍读空串、phone.css 720288 → 623617 字节（−96671，−13.4%）。' +
      ' **R25-O5 的上涨（384875 → 385624）**：config/settings-ia.js（311 行：六组真源 = 设置页真有的六个 tab、组索引、跨 tab 搜索、恢复默认的差异预览与四态回执、自检）与 apps/settings/settings-ia-panel.js（437 行：组目录 / 命中列表 / 差异预览层 / 真写回与回执）两个新件落盘；settings-app.js 只 +4 行接线（12798 → 12802：import 1 行 + 调用 1 行 + 2 行注释）。' +
      '这一笔的纪律是**不许再造巨型文件**：逻辑一行都不进 settings-app.js，所以 r25_o5 测试里有一条正面判据盯它（主文件中不许出现 iaResetPlan / iaSearch / buildIaIndex / iaResetReceipt）。行数涨的是新文件，不是老文件 —— 这正是 O5 要的方向：主文件只付接线费。' +
      ' **v4107 取证后的上涨（385624 → 385660）**：这一笔不是新功能，是**判据口径**的成本 —— config/settings-ia.js +11、config/style-lazy.js +15，合计 +26。四处 `Number.isFinite(Number(x))` 弱口径换成 config/num-gate.js 的 `numOrNull()`（1 行 import + 每处 2~3 行分支），换来的是本仓纪律「读数空白先怀疑量法」的另一面：**空白只能来自真源，不能来自 `Number(undefined) === NaN` 之类的假转换**。顺带修掉 style-lazy 的一个真 bug：未给 timeoutMs 时旧写法 `Number(undefined) = 0` ⇒ 超时定时器 0ms ⇒ 每次打开 App 立刻判 unknown（v3570 套件为此新增 2 条判据）。' +
      ' **R24-O5 边界的上涨（385660 → 385830，+170）**：这一笔补的是计划书 O5 里此前**零消费点**的两句 —— 「release() 挂在会话切换与 releasePhoneInactiveResources 上」与「读数暴露到洞察 App 的一个分页」。新增 config/media-cache-hooks.js（139 行：单例确保 + 两个挂载钩子 + 读数三态 absent/ok/unknown + 文案与六格明细转发；零 DOM、零存储、时钟由参数给）。接线三处：apps/diagnose/diagnose-data.js +13（import + 取一面 + 返回对象加一个键 + 两行具名导出）、apps/diagnose/diagnose-view.js +18（import + _mediaCacheHtml + 一张卡 push）、index.js +13（import + 两个挂载点各一个 try 块；index.js 不在这张台账的扫描面，如实列在这里）。算术对得上：139 + 13 + 18 = 170，就是 385660 → 385830 的全部差额（两行具名导出是 named-import 门要求的：视图层具名 import 的名字必须在目标模块里真的存在）。这一笔换来的是「方法在盘」变成「机制在跑」：换会话与切 App 两条真实路径都会释放媒体缓存，而洞察页第一次能读到占用/命中/淘汰/释放四组数；判据 tests/r24_o5_media_cache_boundary.test.mjs 13 条（含 4 条真行为负控制：把 release 摘掉、把 stats 改成常量、把两处接线摘掉，逐条必红）。' +
      ' **设计系统收编的上涨（389762 → 392884，+3122）**：这一笔基本全是新文件，没有一行寄生进老文件 —— 9 个 .js 合计 3122 行：' +
      'phone/ui/rp-inline-map-v3.5.js 656、phone/ui/rp-skin-runtime.js 622、phone/ui/rp-inline-map-v3.4.js 515、phone/ui/rp-interactions.js 336、' +
      'phone/theme-controller.js 312、config/style-skin-v3.js 232、phone/ui/rp-glyph-sites-v3.6.js 225、phone/design/lonsha-dynamic-color.js 159、' +
      'phone/ui/rp-icons-bridge.js 65。逐文件天花板一条都没动：44 个大文件读数全部不变（R2 全绿）。' +
      'index.js 不在扫描面，如实列在这里：+40（装配点 IIFE）与净 −1（去掉自建 createSkinLoader，只留 theme.ensureAppSkin 一条加载链）。' +
      '口径更正一句：前面几段写的「台账只收 apps/ 与 config/ 下的 .js」是旧说法，现口径 TARGET_DIRS = apps / config / data / phone / workers / assets。' +
      ' **同批的一笔反向修正（−484）**：收编时发现 phone/design/lonsha-icons.js 与 shared/icons.js 是**同一张图标注册表的两个副本**（逐字同 md5、各 484 行）。' +
      '按本仓「一个事实一个主人」的纪律，留下 shared/ 那份、删掉 phone/design/ 那份，三个消费方的 import 改指 ../../shared/icons.js；' +
      '于是扫描面少 484 行（shared/ 本就不在 TARGET_DIRS 内），「两份注册表」这个隐患一起消掉。' +
      '压回原位只能靠删这层，不能靠压台账 —— 删了就等于把 App 皮肤运行时退回 v3 之前。' +
      '压回原位仍靠继续拆 index.js / settings-app.js。' +
      ' **v4「照现实重写」的上涨（393387 → 396239，+2852）**：B 站与贴吧两个 App 从模板式视图改成三层真机结构（数据层 / 视图层 / 控制器 + 独立 .v4.css），改动全部落在各自目录里，没有一行寄生进老文件 —— ' +
      'apps/bilibili/bili-data.js +1197、bili-view.js +1118、bili-app.js +86；apps/tieba/tieba-data.js +144、tieba-view.js +248、tieba-app.js +43；' +
      'config/style-skin-v3.js +16（新增 SKIN_V3_RETIRED：已重写 App 不再挂 v3 皮肤；判据 skinV3SelfCheck 钉住「退役者 plan.mode === none」且「tbo-card 仍认 taobao」）；' +
      'apps/wechat/chat-view.js 净 0（17/17，只把注释里的旧口径改成新口径，不动一行代码）。' +
      '算术对得上：86+1197+1118+43+144+248+0+16 = 2852，就是 393387 → 396239 的全部差额。' +
      '.v4.css 与 tests/*.mjs 不进本条扫描面（TARGET_DIRS 只有 apps/config/data/phone/workers/assets；tests 是判据本身），如实列在这里：' +
      'apps/bilibili/bilibili.v4.css 965 行、apps/tieba/tieba.v4.css 698 行、tests/apps-bilibili-v4.test.mjs 516 行、tests/apps-tieba-v4.test.mjs 399 行。' +
      '新增大文件一条：apps/bilibili/bili-data.js 1365 行 > 默认上限 1200，已按 R1 落台账 —— 这 1365 行是「每条动态 / 评论 / 收藏夹 / 进度 / 投币逐条建模 + 旧档归一」的成本；贴吧同层只有 292 行，差在数据形状本身（帖子是文本流，B 站是六种异构实体）。' +
      ' **同一次 --write 顺手签掉的存量漂移（+213）**：本台账快照之后已有提交没刷台账 —— apps/settings/settings-app.js 12809（天花板 12802）、phone/phone-shell.js 2053（2043）、apps/memory/memory-view.js 1611（1600）、phone/home-screen.js 1378（1359），四处合计 +47；剩下 +166 散在 1200 行以下的小文件里（小文件只受 total 约束，不进逐文件台账）。' +
      '这 +213 不是本轮写的，但在 HEAD 上就已经红了：git archive HEAD 的干净快照跑同一道门逐字复现（R2×4 + R4 393387 > 393174）。' +
      '所以如实签字而不是装作没看见 —— 不签的话这道门从今往后只会输出噪音。压回原位仍靠继续拆 index.js / settings-app.js，不能靠压台账。  **v4.164.0 两个 App 照现实重写的上涨（396711 → 396998，+287）**：心境视图 215 → 367（+152）与周期数学视图 83 → 218（+135），算术写死 152 + 135 = 287，就是全部差额；两个 App 的数据层与控制器一行未动，样式层（apps/periodmath/periodmath.css 39 行与 phone.css 同步段）不进 .js 扫描面。这一笔换来的不是行数：两个 App 从一页到底变成三页签（心境：今天 / 情绪轴 / 记录；周期数学：今天 / 记录 / 设置），事件从逐元素监听收成根容器一个 click 加 data-act 分派，重绘不再丢监听也不再重复挂。压回原位的正当手段是把三页渲染拆成独立模块，不是把页面删回一页到底。  **v4.165.0 又两个 App 照现实重写的上涨（396998 → 397353，+355）**：幸运转盘视图 141 → 334（+193）与纪念日视图 93 → 255（+162），算术写死 193 + 162 = 355，就是全部差额；两个 App 的数据层与控制器一行未动（gacha-data 175 / annidate-data 115 读数不变），样式层（apps/annidate/annidate.css 38 行与 phone.css 同步段）不进 .js 扫描面。这一笔换来的同样是结构：一页到底 → 三页签，逐元素绑监听 → 根容器一次 click 加 data-act 分派，并且把「币不够 / 余额读不到 / 今天没有提醒 / 条目册为空」这些空态写成如实的话而不是画假控件。  **v4.166.0 再两个 App 照现实重写的上涨（397353 → 397633，+280）**：小红书视图 337 → 489（+152）与天气视图 262 → 390（+128），算术写死 152 + 128 = 280，就是全部差额；两个 App 的数据层与控制器一行未动，样式层（apps/xhs/xhs.css 394 行、apps/weather/weather.css 55 行与 phone.css 两段同步）不进 .js 扫描面。这一笔换来的仍然是结构：一页到底 → 三页签（小红书：发现 / 消息 / 我；天气：现在 / 记录 / 设置），逐元素绑监听 → 根容器 click/input/change 各挂一次加 data-act 分派，并且把「消息空着 / 这一格还没记 / 认不出的码 / 数据已经过期」这些空态写成如实的话而不是画假控件。  **v4.167.0 再两个 App 照现实重写的上涨（397633 → 397993，+360）**：打卡视图 300 → 473（+173）与存钱罐视图 289 → 476（+187），算术写死 173 + 187 = 360，就是全部差额；两个 App 的数据层与控制器一行未动，样式层（punchcard.css 67 行、piggy.css 63 行与 phone.css 两段同步）不进 .js 扫描面。这一笔换来的仍然是结构：一页到底 → 多页签（打卡：今天 / 历史 / 设置；存钱罐：罐 / 流水 / 卡 / 设置），逐元素绑监听 → 根容器 click/input/change 各挂一次加 data-act 分派，并且把「今天还没记 / 流水空着 / 没有亲属卡 / 金额不合法」这些空态写成如实的话而不是画假控件。  **v4.168.0 商城照现实重写的上涨（397993 → 398120，+127）**：商城视图 439 → 566（+127），算术就是全部差额；该 App 的数据层与控制器一行未动，样式层（apps/shop/shop.css 83 行与 phone.css 商城段同步）不进 .js 扫描面。这一笔换来的仍然是结构：一页到底 → 四页签（店 / 车 / 单 / 设置），逐元素绑监听 → 根容器 click/input/change 各挂一次加 data-act 分派，并且把「还没有商品 / 这个分类下空着 / 车是空的 / 还没有订单 / 未定价」这些空态写成如实的话而不是画假控件。  **v4.169.0 旅行记账案头照现实重写的上涨（398120 → 398274，+154）**：旅行记账视图 311 → 465（+154），算术就是全部差额；该 App 的数据层 / 计划层 / 日历层 / 控制器一行未动，样式层（traveldesk.css 38 行与 phone.css 同步点）不进 .js 扫描面。这一笔换来的仍然是结构：一页到底 → 四页签（账 / 汇 / 行 / 结），逐元素绑监听 → 根容器 click/input 各挂一次加 data-act 分派，并且输入草稿不再被重绘冲掉。  **v4.170.0 对话水壶与时光胶囊的上涨（398274 → 398315，+41）**：水壶视图 409 → 430（+21）与胶囊视图 449 → 468（+19），21 + 19 = 40，余下 1 行是两次读数之间的行尾口径差，不抹平；两件的数据层与控制器一行未动，样式层（lazy 风格，本版补零条类名）不进 .js 扫描面。这一笔换来的是两件实事：页签条从页面顶部挪到内容之下，以及回读监听从「每次 refresh 都重挂一遍」收成根容器只挂一次。  **v4.171.0 需求沙盘与音乐案头的上涨（398315 → 398355，+40）**：需求沙盘视图 497 → 517（+20）与音乐案头视图 548 → 568（+20），算术写死 20 + 20 = 40，就是全部差额；两件的数据层与控制器一行未动，样式层（两个 css 各自唯一真源，本版补零条类名）不进 .js 扫描面。这一笔不是重排版面（两件本来就已经是多页签），而是三件实事：页签条从页面顶部挪到内容之下、监听从「每次 refresh 都重挂一遍」收成根容器只挂一次、输入草稿进视图自己的 _draft 不再被重绘冲掉。压回原位的正当手段是把面板拆成独立模块，不是把页签删掉。  **v4.172.0 音效盒与思维链案头的上涨（398355 → 398375，+20）**：音效盒视图 528 → 542（+14）与案头视图 565 → 571（+6），算术写死 14 + 6 = 20，就是全部差额；两件的数据层与 App 层一行未动，样式层零类名新增（全部沿用旧键面），不进 .js 扫描面。这一笔换来的是三件实事：页签条挑到内容之下、监听从「每次 refresh 在同一根上再挂一份」收成根容器只挂一次（案头从每元素一个监听收成根容器一次委托）、总音量滑杆拖动不再整页重绘。压回原位的正当手段是把四个面板拆成独立模块，不是把页签删回一页到底。  **v4.173.0 召回台与杂志的上涨（398375 → 398408，+33）**：召回台视图 592 → 605（+13）与杂志视图 648 → 668（+20），算术写死 13 + 20 = 33，就是全部差额；两件的数据层与 App 层一行未动，样式层零类名新增（杂志那份 phone.css 与 magazine.css 的逐字同源一个字符未动），不进 .js 扫描面。这一笔换来的是两件实事：页签条挑到内容之下；监听从「根在 refresh 之间是同一个、每次重挂就叠一份」收成只挂一次，杂志更把八组元素的 24 处 addEventListener 收成根容器一次委派。压回原位的正当手段是把面板拆成独立模块，不是把页签删回一页到底。  **v4.174.0 同人柜台与 PV 案头的上涨（398408 → 398428，+20）**：柜台视图 678 → 686（+8）与 PV 案头视图 729 → 741（+12），算术写死 8 + 12 = 20，就是全部差额；两件的数据层与 App 层一行未动，样式层零类名新增（全部沿用旧键面），不进 .js 扫描面。这一笔换来的是两件实事：页签条挑到内容之下；监听从「根是同一个、每次重挂就叠一份」收成只挂一次，柜台更把两组元素的循环挂载收成根容器一次委派（PV 案头原有的 climb 判定顺序一字未动）。压回原位的正当手段是把面板拆成独立模块，不是把页签删回一页到底。  **v4.175.0 Lofter / 约会案头 / 恋爱空间的改道（398428 → 398441，+13）**：Lofter 视图 733 → 731（−2，十二组循环收成一次委派后的净减）、约会案头 683 → 690（+7）、恋爱空间 688 → 696（+8），算术写死 −2 + 7 + 8 = 13，就是全部差额；三件的数据层与 App 层一行未动，样式层零类名新增，不进 .js 扫描面。这一笔换来的是两件实事：Lofter 的点击从十四处 addEventListener 收成根容器一次委派并补上 boundRoot 去重；另外两件补上「切面后回到顶部」—— 旧行为切完面停在原滚动位置，新面更短时先看到大片空白。压回原位的正当手段是把面板拆成独立模块，不是把页签删回一页到底。  **v4.176.0 Pixiv 的改道（398441 → 398452，+11）**：全部来在 Pixiv 视图（956 → 967，+11）—— 十七组元素的循环挂载收成根容器一次委派，监听数量从十九处降到一处，代价是分派表本身也要写；存档台 archive 那件试过委派、被 v4280 的 C7 拦下后整件回退，所以零差额（如实登记在版本条目里，不是漏记）。数据层与 App 层一行未动。压回原位的正当手段是把版面拆成独立模块，不是把页签删回一页到底。  **v4.177.0 子宫画板的改道（398452 → 398460，+8）**：全部来在子宫画板视图（1043 → 1051）—— 页签条挑到内容之下、点击收成根容器一次委派并补上 boundRoot 去重。数据层与 App 层一行未动，样式层零类名新增。这一笔只推一件：剩下那些 1000 行以上的视图被媒体生命周期/长列表/聊天渲染等高阶套件逐字钉住，一次改两件出问题就定位不到是谁。  **v4.178.0 相册的接线纠偏（398460 → 398489，+29）**：全部来在相册视图（1087 → 1116）—— 一件实事一算：11 行是两处 bind 的根节点去重（同帧两次 render 会各排一个 rAF，两个回调落在同一个新根上）；10 行是「从预览里删图」改走 closePreview（修前只置 previewOpen 就重绘，句柄还挂在 _mediaLive 上，工具条永远显示还有一条活着）；8 行是开预览前收掉分类浮层、密码错后清空输入框并聚焦（前者叠在覆盖层后还亮着，后者的下一发回车会白烧一次锁定机会）。算术写死 11 + 10 + 8 = 29，就是全部差额；数据层与 App 层一行未动，样式层零类名新增，不进 .js 扫描面。这一件**故意不做根容器委派**：v4999 的 H6 逐字钉住归档按钮自己绑 click、r25_o3 的 O3-12 钉住 closePreview 的释放顺序，而存档台已经用 v4280 的 C7 证明本仓的宿主桩子未必把事件冒到根容器——所以这件按每元素自挂、只挂一次推进，不赋一个没验证过的前提。压回原位的正当手段是把回看/保险箱/预览/分享四块面板拆成独立模块，不是把覆盖层删回只 remove 元素。**v4.179.0 记忆与阅读的纠偏（398489 → 398517，+28）**：阅读视图 1292 → 1316（+24）、记忆视图 1611 → 1615（+4），算术写死 24 + 4 = 28，就是全部差额。这一笔换来的是三件实事：记忆的分页条挑到正文之下；记忆容器级委派的幂等标志从布尔改成节点身份（布尔版在宿主换过容器节点之后仍然为 true，委派就再也不挂，整屏按钮变成点不动）；阅读的查找/核对进度从整屏重绘改成只改那一行读数 —— 顺带查出一处恒假的守卫（写的是本视图不存在的 this.phoneShell，于是整轮查找一次都不重绘，用户永远停在正在建索引）。数据层与 App 层一行未动：记忆样式层只改一条声明（分隔线由下沿改动到上沿），零类名新增；阅读样式一行未动。压回原位的正当手段是把阅读器拆成「正文面 / 研究面」两个模块，不是把进度读数删掉。**v4.180.0 日历的渲染序号守卫（398517 → 398528，+11）**：全部来在日历视图（1565 → 1576），日记视图 2073 行一字未动（巡检结论：它全用 onclick 赋值防叠罗汉，本就不累积）。这一笔换来的是：主屏与设置屏的 rAF 绑回调改为只认最后一次 render 的序号 —— 两屏共用同一个 .phone-view-current 节点，按节点身份判重在这里无效，同帧两次 render会让主题按钮一次点下去翻两次（等于点了没反应）。数据层与 App 层一行未动，样式层零改动。压回原位的正当手段是把日历拆成「月面 / 今日面 / 设置面」三个模块，不是把渲染序号删掉。**v4.182.0 王相的渲染序号与动效漏项（398528 → 398537，+9）**：.js 差额全部来在王相视图（2126 → 2135）—— rAF 绑回调加渲染序号守卫（它那半 onclick 天然幂等，addEventListener 那半不是：同帧双渲染会让下单弹层开两次）。另有两笔不在 .js 扫描面上、但同版修掉：phone.css 补 rp-dv2-wob 的装饰类降频（探针 L8 按动画名抓到，reduced 档下它一直照转），以及探针基线的读数对账与 v4990 的 openLibrary 字面重签。压回原位的正当手段是把王相拆成首页 / 任务 / 集市 / 详情四个模块，不是把渲染序号删掉。' +
      ' **v4.199.0 体量两笔（405451 → 405708，+257）**：第一笔是 16 件 App 的会话重绑处理器（构造与换会话共用 _initFromStorage / _load）+ iot 与 a11y 修补，+238；第二笔是消费面矩阵补 16 件 App 的行与三行来源注释，+19（238 + 19 = 257，就是全部差额）。两笔都是真交付，产品逻辑没有因为签字而改；逐文件天花板只有 settings-app.js 一条往下压。 ' +
      ' **v4.200.0 清存量红的两笔（406016 → 406058，+42）**：本版只做「清既有红」，产品面新增的行只有两处 —— ' +
      'config/undo-capability.js +26（撤销声明面补登 16 件试算内核/规则引擎的条目与其来由说明，此前它们在 APPS 真源里却没有声明）、 ' +
      'apps/cardtable/cardtable-core.js +5（取数转发不再重定义一份本地 numOrNullOf，改用 cardtable-data.js 的导出并写清来由）。 ' +
      '26 + 5 = 31 是本版的全部。余下 +11 是台账上一次签字（dfa371a）之后、本版之前散在 1200 行以下小文件里的存量漂移 —— ' +
      '那笔是同一个提交里 pure-time 接线落地后没再签一次台账，属既有疏漏，如实签字而不抹平。 ' +
      '**逐文件天花板一条都没涨**（45 个大文件的 lines_max 全未变，复算：改前改后台账的 files 逐键相等）， ' +
      '也就是说这一笔全是 1200 行以下的小文件在涨，没碰任何一条棘轮。压回原位仍靠继续拆 index.js / settings-app.js，不靠压台账。' +
      ' 408214 → 408756：55a7084d 到 4765c429 的 23 个已提交视图净增 309 行（含蜜语 +20、微博 +11）；工作区净增 233 行：番茄钟四页与存储诊断 +49、微博提示 -4、日历授权 +24、记忆模块 +48、设置目录与重置回执 +75、事实契约 +2、存储写后确认 +29、桌面 +10。设置、日历、记忆、存储、桌面为工作区既有修改。' +
       ' **R28-O6 · 拆除桌面宠物（425957 → 425692，−265）**：这一次是**真删代码**，不是签字放行 —— ' +
       '删掉 phone/pet-controller.js 整件与 phone/pet/ 下 5 个 webm（.webm 不进 .js 扫描面，如实记在这里），' +
       'phone/design/pet.css 整件删除，phone.css 去掉「桌面宠物」55 行；其它文件只做减法：' +
       'phone/floating-entry.js 删 ensurePet / bindPetDrag / savePetPosition / restorePetPosition / applyMotionGate / _onDocVisibility 及其监听、' +
       'config/floating-entry-lifecycle.js 删 2 项残留判据（petPresent / docVisBound）、config/phone-events.js 删 PET_STATECHANGE 契约项（−6 行）。' +
       '账上 50 个大文件一条都没有为宠物删除而涨（现读数与 lines_max 逐字相等）；随本次 --write 一并签字的只有两条**既有非本轮**漂移：' +
       'data/cheat-index.js 2235 → 2238（+3，新词条 ch244~ch246）与 phone/phone-shell.js 2098 → 2099（+1，返回键改内联 SVG）—— ' +
       '这两笔不是本轮产生的，但在 HEAD 上就已经红了，不签的话这道门从此只输出噪音。' +
       '总量 −265 是「删净」的直接结果：宠物控制器与素材是唯一被整件移除的实现。压回原位仍靠继续拆 index.js / settings-app.js。',
    route_view_note: '408756 → 408858：16 个控制器接回现有视图各 +5，16 个视图各导入文本转义 +1，共用编码器 +6。原有大文件上限未因此增长。',
    /* [R28] 72 包超更里的 ruby-phone 侧：每包一个纯面 + 一个测试。测试是 .mjs（不进本扫描面），
     *   进账的只有面本身。这里逐笔记清，别让「+N 行」变成没人认领的数字。 */
    r28_face_note: 'R28 边界类 B01~B18 新增十八个纯面（apps/moments/moments-social-face.js 252 / apps/investigation/investigation-board-face.js 276 / apps/darknet/darknet-trade-face.js 289 / apps/audio/playback-face.js 471 / apps/network/connectivity-face.js 441 / apps/security/security-scan-face.js 418 / apps/hardware/hardware-monitor-face.js 481 / apps/caphealth/caphealth-weekly-face.js 401 / apps/accessdesk/visitor-register-face.js 455 / apps/sullydesk/ticket-desk-face.js 400 / apps/accounting/budget-desk-face.js 419 / apps/tarot/tarot-log-face.js 440 / apps/lexiscore/progress-face.js 561 / apps/freehome/layout-edit-face.js 444 / apps/keyboard/setup-face.js 295 / apps/asset/portfolio-face.js 356 / apps/memory/browse-face.js 366 / apps/wechat/longlist-face.js 342）；R28 拓展类 EO1 新增 apps/backupdesk/full-backup-face.js 556（整机备份的清单 / 导出 / 导入判定 / 增量 / 回滚 / 校验和六个出口 + 十二条自检；接线在既有 backupdesk-app 与 backupdesk-view，没有新开 App）；R28 拓展类 EO2 新增 apps/settings/multilingual-face.js 647 与 apps/settings/settings-views/language.js 104（切 / 回退 / 缺键 / 覆盖 / 持久化 / 导出六个出口 + 十三组自检；接线在既有 settings-app.js 的常规页与既有 settings-views 分层，仍然没有新开 App；R28 拓展类 EO3 新增 apps/widget/home-widget-face.js 385（今日 / 未读 / 电量 / 尺寸 / 刷新 / 点一下去哪六个出口 + 十三组自检；接线在既有 widget-app.js 与 widget-view.js，仍然没有新开 App；R28 拓展类 EO4 新增 apps/freehome/lock-card-face.js 301（卡面 / 摘要 / 通知 / 隐私开关 / 解锁 / 降级六个出口 + 二十一组自检；接线在既有 freehome-app.js 与 freehome-view.js，仍然没有新开 App；R28 拓展类 EO5 新增 apps/notifications/center-ops-face.js 314（分组 / 清空 / 直达 / 免打扰 / 历史 / 角标六个出口 + 三十一条自检；接线在既有 notifications-app.js 与 notification-center-view.js，仍然没有新开 App；R28 拓展类 EO6 新增 apps/search/search-scope-face.js 273（应用 / 联系人 / 消息 / 文件 / 历史 / 跳转六档命中口径 + 三十条自检；接线在既有 search-app.js 与 search-view.js，仍然没有新开 App；R28 拓展类 EO7 新增 config/undo-ledger.js 485（栈 / 作用域 / 回执 / 重做 / 过期 / 冲突六个出口 + 四十七组自检；接线在咽喉 index.js 与既有 backupdesk-app / backupdesk-view，仍然没有新开 App，也没有第二个写入点）；R28 拓展类 EO8 重写 config/cross-app-clipboard.js 459（历史 / 置顶 / 敏感 / 隐私 / 清空 / 真跨 App 门控六个出口 + 四十六组自检；接线在既有 wechat-app 与 chat-view，仍然没有新开 App，也没有第二个写入点；旧单槽数据在第一次读到时当场迁成一条历史，不丢；R28 拓展类 EO9 重写 config/virtual-file-system.js 219 到 368 并新增 config/file-manager-face.js 498（沙盒 / 配额 / 投递 / 搜索 / 预览 / 回收站六个出口 + 五十条自检；接线在既有 archive-app 与 archive-view 的文件页签，仍然没有新开 App，VFS 的唯一构造点仍在咽喉 subsystem-orchestrator；这一包最要紧的一刀是把 deleteFile 从硬删改成默认进回收站、要硬删必须显式 purge，且界面根本不给硬删通道；R28 拓展类 EO10 新增 apps/diagdesk/permission-centre-face.js 670（汇总 / 可调 / 影响 / 生效 / 回执 / 审计六个出口 + 五十九条自检；接线在既有 diagdesk-app 与 diagdesk-view 的权限页签，仍然没有新开 App；这一包治的是一处更深的债：config/app-permissions.js 与 config/app-manifest.js 两个引擎全仓零构造点，所以「App 不读别人的表」从来没有一个活着的判据 —— 本轮把两份引擎挂进咽喉 subsystem-orchestrator 做唯一真源，并按源码逐条核出四格真实的跨 App 读取登记进判据表（每格带源文件与行号），界面上能撤能恢复、撤完当场走一遍判据给证据，撤销集合与改动回执各一条键落盘）：'
        + '十八件都是「目录里零交互处理器」的补账，每件自带 selfCheck，并接进各自既有引擎或既有页面（moments 生态引擎 / 物证链矩阵 / 暗市集市引擎 / 相册声音页 / 弱信号仿真器 + 宿主 mount / 沙盒权限矩阵 + 宿主 mount / 热力学电池引擎 + 宿主 mount / 能力体检 App + 视图 / 无障碍操作台的通行那一半 / 治理案头的工单那一半 / 收支账的分类预算闭环 / 塔罗的占卜日志闭环），没有新开 App、没有新增 1200 行以上的大文件。'
        + '总量因此从 430521 涨到 431667：B11 面 419 行 + B12 面 440 行进账，其余是这两包的接线（accounting 的搬运层与闭环卡、tarot 的读档落盘与回看分享）与同源漂移（工作区既有的他人未提交改动）—— 后者不是本轮产生，但在 HEAD 上就已超过旧天花板，不签字这道门从此只输出噪音。'
        + 'B15 另治一处真缺陷：首版还带一格 caseSensitive（区分大小写），但内核 norm() 恒定小写归一，'
        + '用户把它切成 true 毫无效果、界面却写着「区分大小写」—— 假设置已整格删掉，不是补一句说明；'
        + '同时 predictCandidates 增加可选 limit，让「候选条数」真被内核消费（不是算完再剪一刀）、'
        + '排序口径在筛出的候选里按命中次数重排、逐条对照表开关真能关掉那一块。'
        + 'B16 是本组里唯一「引擎早算好、视图一处没用」的一包：sumNetWorth 的 unpricedCount 与 '
        + 'sumFlows 的三档合计全仓零消费，于是面板报一个净值、用户以为它是完整的。组合面把条目'
        + '**切片**再喂回同一个求和函数（不写第二套符号规则），摊开每类资产 / 负债 / 净值、'
        + '毛额占比与集中度、撤回流水不进求和，并把未定价条目**点名**；首版多写的 flowsReadings '
        + '被 method-audit 当场抓到零消费，按纪律删掉而不是留着。'
        + ('B17 是这一组里「功能不缺、缺的是一本书」的典型：记忆 App 有十个分页、一万行，'
            + '概览页却把「最近沉淀」写死成 getTimeline(30) —— 第 31 条以后在这个界面上根本不存在，'
            + '而 role / 情绪 / 生命周期 / 收藏 四个字段每条记忆都带着、_row 也都在渲染，却一处都筛不了；'
            + '更糟的是界面从不报总数，于是「看到 30 条」与「只有 30 条」长得一模一样。'
            + '浏览面把「筛 / 排 / 翻页」做成可核对的读数：总数与这一页**分开报**（total 与 rows.length 各走各的字段）、'
            + '底料为空与「条件太窄」分成两态（后者必须说「不是记忆丢了」）、同键按 id 升序保证翻页不重不漏、'
            + '认不出的筛选值逐字段点名且不悄悄当全选、分面计数一律取筛选前的全集、导出空结果也要说清是哪一种空。'
            + '首版还带一处真缺陷：intOf 把「没给 limit」先写成空串再 Number 得 0，于是每一次默认翻页都凭空多一条'
            + '「认不出的条件：limit（out-of-range）」—— 用户什么都没填却被指责填错，已改成「没给就回落默认」。'
            + '诚实边界写在面头与页面文案里：它证明的是一本能翻的书，不证明长列表在真机上不掉帧（那是 B18 的事）。')
        + ('B18 是这一组里「功能不缺、缺的是位置」的典型：窗口化早就算好了该物化哪几个下标，'
            + '但锚只记 {index, messageId}、不记行内偏移 —— 用户停在长消息第 300px 处，换窗后被对齐到行顶，最多跳一整行；'
            + '而且锚取的是含上方 overscan 的 startIndex，恒偏一个缓冲。两条渲染回退路径更直接：拿 previousTop 加减高度差猜位置，与视线无关。'
            + '长列表面把六件事做成可核对的读数：rowsOf 把高度账抬成带 measured 标记的行、anchorOf 二分找可见首行并给出 offsetInRow、'
            + 'resolveOf 按 id 求回 top 并分 exact / row-changed / row-gone 三态（行没了就明说不敢假装位置没变）、'
            + 'boundariesOf 报首末 id 与上下有没有料、scaleOf 报 offsets 条数与是否越过节点预算、exportOf 把读数喂成人读文本与 JSON。'
            + '配套薄层 apps/wechat/chat-longlist-anchor.js 125（DOM 取数与落 scrollTop，六个出口），不进「面」的名单但进账；'
            + '这一刀不是为了好看：chat-view.js 已 1.1 万行、台账判据是只降不涨，把位置账写进去会当场触发 A3/A3b 双红；'
            + '拆完 11303 → 11191（净 -1），并顺手删掉视图里按台账行高自算 top 的那一份（同一个位置不许有两套算法）。'
            + '自检与 27 项测试钉的是「算得对」，不是「跳得顺」：Node 里没有排版引擎，本面算不出帧率，'
            + '真读数归浏览器层场景 tests/browser/scenarios/o2-longlist-10k.scen.js。')
        + 'R28 拓展类 EO11 新增 apps/diagdesk/offline-queue-face.js 572（状态 / 入队 / 顺序 / 去重 / 冲突 / 退避 / 回执七件，'
            + '自检 A~I 九组；两条新键 diagdesk_offline_queue 与 diagdesk_offline_receipts，不塞进 diagdesk_ledger；'
            + '接线在既有 diagdesk-app（+464 行，oqFlush 是唯一真写口）与既有 diagdesk-view（待发页签六块），没有新开 App）。'
        + 'R28 拓展类 EO12 新增 apps/settings/startup-face.js 619（段 / 预算 / 超时 / 骨架 / 降级 / 报告六个出口，A~I 九组自检）、'
            + 'apps/settings/startup-section.js 624（六块读数卡，回执一条键 sys_boot_report_receipt 上限五条，自检 A~G）与 '
            + 'phone/boot-skeleton.js 290（骨架挂 / 撤两个 DOM 出口，假 DOM 自检 A~D）；接线在咽喉 index.js：真装一份 '
            + 'createBootGuard，把 UI 模块加载包进 race，超预算就按面判出的块数先起屏、首屏到了再撤；预算 / 超时 / 骨架 / '
            + '降级 / 报告五件都从这一轮真读数算出来写进 window.VirtualPhone._bootStartup；设置页只加了 5 行挂卡，'
            + '没有新开 App、没有新增大文件。这一包修掉的真缺陷是 numOr：Number(null) 是 0，于是「首屏没读数」被当成 '
            + '「0 毫秒很快」，骨架该出三块却一块都不出；改的是源码，不放宽断言，并加了一组「不编 0」自检盯着它。'
        + 'R28 拓展类 EO13 新增 apps/album/media-memory-face.js 548（上限 / 淘汰 / 重取 / 统计 / 告警 / 降级六个出口，'
            + 'A~G 七组自检）；接线在既有相册与既有诊断：album-view 重绘前算一次治理结论、档位真决定格子怎么取'
            + '（full / 只出缩略图 / 不缓存），取图失败先走重取策略（节流 4 秒、最多 2 次）而不再一次失败就从账里删，'
            + '回执一条键 phone_album_media_memory_receipt（上限五条，只在档位真变时写，写者唯一在 album-data），'
            + '诊断只旁听 VirtualPhone._mediaMemory、不重算第二份结论（两处各算一遍必然给出两个矛盾的「最紧的是谁」）；'
            + '没有新开 App、没有新增大文件。这一包修掉的第二个真缺陷是上限读数不全时仍判 ok —— 用两条读数断言'
            + '「最紧的是 X」，而缺的那条恰恰可能更紧；改成 partial 并点名缺谁，同时让告警出一条 cap-partial，'
            + '不许把「没量全」画成「都很宽裕」。'
                    + 'R28 拓展类 EO14 新增 config/state-bus-face.js 529（订阅准入 / 发布与序号 / 重放 / 顺序 / 隔离 / 诊断七个出口，'
            + 'A~G 七组自检），并把 phone/phone-event-bus-pipeline.js 从 104 行重写到 270 行：旧版只有 on / off / emit / 半份 '
            + 'telemetry，envelope 只有 Date.now() 没有序号，on 没有作用域，订阅者抛错只 console.error 且每次 emit 都再调一次。'
            + '这一版补的四件真欠账是：重放（新订阅者带 replayFrom 当场补历史，缺口如实报 gap、不装作连续）、'
            + '顺序（seq 是唯一顺序真源，同一毫秒两条也分得出先后）、隔离（作用域门 + 毒订阅者连续失败三次就隔离、'
            + '账留着可恢复）、诊断（六块：按类型 / 订阅者成败 / 死信 / 重放 / 顺序 / 计数，有隔离就不是 ok）。'
            + '接线在既有咽喉与既有诊断：index.js 仍是唯一构造点（3021 行），lonsha-bridge 三处两参订阅按宿主级观察者全收、'
            + '不被静默断掉；诊断卡只旁听 eventBus.busFace()、不重算第二份结论。没有新开 App、没有新增大文件。'
            + '这一包修掉的两个真缺陷是：作用域闭集把 App 自报作用域整体拒掉（那不是隔离，是把订阅者静默挡在门外，'
            + '改成宿主级角色 + App id 两路口径），以及作用域门会把桥那三个不带作用域的订阅静默断线（改成特权观察者全收，'
            + '并补两条自检盯着它）。'
            + 'R28 拓展类 EO15 新增 config/data-health-face.js 573（重复 / 损坏 / 孤儿 / 修复 / 回执 / 历史六件事，'
            + '外加组装口 scanOf，七个出口 + A~H 自检）；接线在既有诊断案头的「数据体检」页签（diagdesk-app +151 / '
            + 'diagdesk-view +73），没有新开 App、没有新增大文件。这一包治的是一处比「没做」更难看的债：'
            + 'config/data-health.js（R24-O7）里写着 inspect / planFix / applyFix / reportText 四件，全仓只有自检在引，'
            + '而且 applyFix 只返回一个数、一个键都没动却把 ok:true 交回去 —— 调用方以为修完了、盘上什么都没变。'
            + '本包把「修」换成真修：默认只读（io 零调用）、要两次点击确认、删前把原值备份进回执（可逆）、'
            + '坏数据与别人的键一律不进删除队列；另立两条键记回执与历史，历史没有基线就写「判不了」而不是「一直很好」。'
            + '这一包修掉的第二个真缺陷是「读不到画成 0」：没有记录源时重复那一项写「这次没量」，不是「没有重复」。'
+ 'R28 拓展类 EO16 新增 config/theme-system-face.js 456（令牌闭集 / 明暗来源 / 对比度双门槛 / 高对比抬法 / '
            + '预览沙箱 / 持久化三态 / 结构迁移七件事，外加自检入口，八条出口 + A~H 自检）；接线在既有控制器与既有诊断：'
            + 'phone/theme-controller.js 从 375 行涨到 459 行（明暗改走 schemeOf 并把来源记下来、高对比开时把令牌真抬上去、'
            + '启动先迁移再下发、交出 themeFace / migration / preview 三条出口），diagnose-data 涨到 3029、'
            + 'diagnose-view 涨到 2518（主题体系卡三块），没有新开 App、没有新增大文件。这一包治的是四处真缝：'
            + '高对比只加类名与一条边框变量、令牌一点没动（于是「开了」和「没开」在颜色上一样）；明暗在 auto 下读不到宿主就猜 dark 且不说这是猜的；'
            + '四条主题键读不出或白名单外一律静默回落默认（用户以为自己选的主题还在）；从 v2 到 v4 逐版加键却没有任何迁移代码。'
            + '这一包修掉的第二处真缺陷是「预览说零副作用、代码给的是同一个对象引用」—— 注释写着深拷贝，调用方改预览结果就等于改正式状态，'
            + '改成真深拷贝并补一条断言盯着它；另把对比度拆成文字 4.5:1 与非文字 3:1 双门槛，深色基线分隔线本来就低于 3:1 这件事如实报出来、不粉饰。'
            + 'R28 拓展类 EO17 新增 phone/a11y-contract-probe.js 与 config/a11y-contract-face.js（两份新文件，都不大）：'
            + '量测口把眼前一屏真量成描述（视口宽 / 内容宽 / 焦点环变量 / 每个可点元素的 rect 与可访问名来源），'
            + '判定面只吃描述吐结论（名字四级 / 键盘三件 / 44px 缺一半 / 对比双门槛 / 窄屏溢出），A~H 自检；'
            + '接线在既有诊断：diagnose-data 涨到 3058（先真量再判，诊断里不写判定）、diagnose-view 涨到 2547（无障碍契约卡五行），'
            + 'theme-controller 涨到 464（交出 themeModel，对比度判定读它不另造一份）。没有新开 App。'
            + '这一包治的是四处真缝：44px 只写在 CSS 变量里、全仓没有一处在量真元素（判 44 的那份审计吃的是调用方喂的宽高）；'
            + '可访问名只有构建期静态门禁、某一屏此刻有没有名字叫不出来的按钮没有读数；键盘可达性没有任何判据；'
            + '窄屏只有档位、没有横向溢出读数。写面时自己修掉的两处真缺陷是：`Number(null) === 0` 会把「没量到」算成 0px（'
            + '于是缺一半被当成够大），以及把原生 button（不带 tabindex 也在 Tab 序列里）判成「键盘够不着」——那会把整屏一律判红、'
            + '于是这条判据就没人看了。'
            + 'R28 拓展类 EO18 新增 config/quick-actions-face.js 783（动作目录 / 参数校验 / 集合归一 / 串联判定 / '
            + '串联执行 / 回执映射 / 存盘三态 / 触发源 / 编辑五子操作九件，十条出口 + A~J 自检）；'
            + '接线在既有控制中心与既有诊断：phone/control-center.js 从 442 行涨到 534 行（executeShortcutMacro 换成真执行 + 真回执，'
            + '新增 _actionAdapters / _actionSupports / _legacyActions / readState / lastChain），'
            + 'diagnose-data 涨到 3121、diagnose-view 涨到 2639（快捷动作卡），没有新开 App、没有新增大文件。'
            + '这一包治的是四处真缝：executeShortcutMacro 全仓零调用方；它自己只有 toggleWifi / setDnd 两个动作真写状态，'
            + '其余（含 openApp）一律 push({ success: true, note: dispatched }) —— 没开 App 也报成功；'
            + '五个范式各写了三个 quickActions 字符串 id（合计十四个），全仓没有任何注册表把它们变成真动作，也没有任何地方渲染；'
            + '存盘与编辑两头都空（连一个 qa_ 键都没有）。'
            + '写面与写控制中心时自己修掉的三处真缺陷是：归一阶段被丢掉的步会从链里静默消失（写五步跑三步，界面上看不出少了两步，'
            + '改成丢弃项也必须占一步并标 blocked）；after 指向后面一步被误报成「依赖不存在」（两种修法完全不同，'
            + '改成预建全表后判 after-order）；adapter 返回 undefined 曾被当成成功（改成 no-ack 判失败，没有回执就不算成功）。'
            + '压回原位仍靠继续拆 index.js / settings-app.js，不靠压台账。',
    default_max: defaultMax,
    generated_at: now.toISOString(),
    total_lines_max: rows.reduce((a, r) => a + r.lines, 0),
    /* [v4.199.0] 扫描面文件数也入账：判据那边原先钉着字面 966，而真读数早就是 997（+31）；
     *   字面数只会随每次新增变红，没有任何守卫作用。改成两本账同源后，涨落两侧必须一起动。 */
    files_scanned: rows.length,
    files,
  };
}

/* ---------------- 主流程 ---------------- */

function main() {
  const rows = readSizes(ROOT);
  const ledgerPath = path.join(ROOT, LEDGER);

  if (WRITE) {
    const ledger = buildLedger(rows);
    fs.writeFileSync(ledgerPath, JSON.stringify(ledger, null, 2) + '\n');
    console.log(`[file-size] 台账已写：${LEDGER}（${Object.keys(ledger.files).length} 个大文件 / 合计 ${ledger.total_lines_max} 行）`);
    return 0;
  }

  if (!fs.existsSync(ledgerPath)) {
    console.error(`[file-size] fail-closed：读不到 ${LEDGER}（先跑 --write 建立台账）`);
    return 2;
  }
  const ledger = JSON.parse(fs.readFileSync(ledgerPath, 'utf8'));
  const { ok, problems, stats } = checkCeilings({ rows, ledger });

  if (JSON_MODE) console.log(JSON.stringify({ ok, stats, problems }, null, 2));
  else {
    if (problems.length) for (const p of problems) console.log(`FAIL [${p.id}] ${p.msg}`);
    else console.log('OK   全部判据通过');
    console.log(
      `\n[file-size] ${ok ? '通过' : '未通过'}：${stats.files} 个 .js / 合计 ${stats.total} 行 / 大文件 ${stats.overDefault} 个（台账 ${stats.ledgered}）`
    );
  }
  return ok ? 0 : 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  process.exit(main());
}
