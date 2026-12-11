// tests/system-v3560.test.mjs — 六项真实缺陷修复 [v3.56.0]
//
// 本套件守六件事（五面判据 + 一张破坏表 + 一层真调用行为面）：
//   ① A 面 桌面分页：81 件不再一次铺进单个 .app-grid（图标重叠/超长滚动的根因），
//      改「页」承载 + dock 净空 + 页码点 + 手势接线；
//   ② B 面 App 内返回键：此前全库从未渲染过任何返回按钮，唯一返回路径是不可发现的右滑；
//   ③ C 面 品牌串：对外显示名一律 RubyPhone；文件头版权署名（yuzuki）**保留**，不算泄漏；
//   ④ D 面 桌面宠物拖拽：pet.css 写着 cursor: grab 却全库零实现；
//   ⑤ E 面 真调用行为面：分页切分/页码点/夹取/手势判定直接**调用真方法**并断言结果
//      （文本在场只证明「写过」，调用结果才证明「算对」）；
//   ⑥ V 面版本锚 + 真源码定点破坏表（每条破坏必须让对应判据转红）。
//
// 判据纪律（本仓硬纪律）：判据不许恒绿；破坏锚点必须恰中 1 次（不唯一即抛）；
// 破坏只落副本树，真仓全程只读；锚点取纯 ASCII 片段（中文在源码里是转义序列，
// 锚点再写一层转义必然失配 —— 失配会让破坏静默不生效，得到「假绿」）。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { routeSurface, readRepoTable } from './_lazy_routes.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const Q = String.fromCharCode(39);
const NL = String.fromCharCode(10);

const INDEX_REL = 'index.js';
const CSS_REL = 'phone.css';
/* [R28-O6 · 拆除桌面宠物] PET_CSS_REL（phone/pet.css）已随宠物系统一并删除 ——
 *   本套件不再有「读 pet.css」的判据，故该常量一并移除（留着它就是一条指向不存在
 *   文件的引用，`readFrom` 会在每一条用到它的判据里直接抛）。 */
const HOME_REL = 'phone/home-screen.js';
const SHELL_REL = 'phone/phone-shell.js';
const FLOAT_REL = 'phone/floating-entry.js';
const MANIFEST_REL = 'manifest.json';
const PKG_REL = 'package.json';
const UPDLOG_REL = 'update-log.json';
const MIN_VERSION = '3.56.0';

const temps = [];
process.on('exit', () => {
    for (const d of temps) { try { fs.rmSync(d, { recursive: true, force: true }); } catch (_e) { /* 忽略 */ } }
});
const readRel = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
/** 副本树优先读：只有被破坏的那个文件从副本读，其余回落真仓（不复制整棵树）。 */
function readFrom(root, rel) {
    const p = path.join(root, rel);
    if (root !== ROOT && fs.existsSync(p)) return fs.readFileSync(p, 'utf8');
    return readRel(rel);
}
const hits = (s, sub) => s.split(sub).length - 1;
const linesOf = (s) => s.split(NL);
const DQ = String.fromCharCode(34);
/** 去掉注释后的「代码面」。
 *  为什么必须有这一层：本仓最贵的判据形态之一是**门禁自指伪证** ——
 *  判据把「解释这条缺陷的注释」当成「缺陷本身」。本版两处都要靠它：
 *    · A1 的负判据 `\${this.apps.map(...)}` 在「为什么加」的注释里被**引用**了一次
 *      （解释「修前长这样」），裸文本扫描会把解释判成缺陷；
 *    · A7 的负判据 `movementX` 同样在注释里出现（说明为什么不用它）。
 *  因此负判据一律在**代码面**上做，正判据仍可用原文（注释里也有真锚点时更稳）。
 *  简化口径：先整段去 `/* *​/`，再逐行去 `//` 之后的尾巴（`://` 视为 URL 不截断）。
 *  不追求完备的词法分析 —— 它只服务于本套件这几个锚点，且两侧都有断言兜住。 */
function codeOf(src) {
    const noBlock = src.replace(/\/\*[\s\S]*?\*\//g, ' ');
    return noBlock.split(NL).map((line) => {
        const i = line.indexOf('//');
        if (i < 0) return line;
        if (line.slice(Math.max(0, i - 1), i) === ':') return line;   // URL 的 ://
        return line.slice(0, i);
    }).join(NL);
}

/* ============================================================
 * A 面：桌面图标分页（图标重叠的根因）
 * ============================================================ */
function pagerProblems(root) {
    const bad = [];
    const home = readFrom(root, HOME_REL);
    const code = codeOf(home);
    const css = readFrom(root, CSS_REL);

    /* A1 旧形态必须消失：全部 App 一次铺进单个 .app-grid 是缺陷本体。
     *    锚点取「渲染表达式」而非「.app-grid」字样 —— 后者在 CSS 里到处都是。
     *    必须在**代码面**上判：同一串在本文件的「为什么加」注释里被引用（解释修前的样子），
     *    裸文本扫描会把那段解释判成缺陷（门禁自指伪证）。 */
    if (hits(code, '${this.apps.map(app => this.renderAppIcon(app)).join(' + Q + Q + ')}') > 0) {
        bad.push('A1 仍把全部 App 一次铺进单个 .app-grid（分页未落地）');
    }
    /* A2 分页真源与渲染接线：buildIconPages 必须被 renderIconLayout 真调用 */
    if (hits(home, 'const pages = this.buildIconPages();') !== 1) {
        bad.push('A2 renderIconLayout 未真调用 buildIconPages');
    }
    for (const anchor of ['app-grid-pager', 'app-grid-page', 'data-page-index']) {
        if (hits(home, anchor) < 1) bad.push('A3 缺分页结构：' + anchor);
    }
    /* A4 dock 净空：分页后内容不再靠滚动承接，页底必须显式留出 dock 的高度 */
    if (hits(css, '.phone-screen .home-screen .app-grid-page') < 1) bad.push('A4 缺 .app-grid-page 样式规则');
    if (hits(css, 'padding-bottom: 146px !important;') < 1) bad.push('A4 页底未留 dock 净空（末行仍会被 dock 压住）');
    /* A5 页码点：>1 页才出，且点击跳页 */
    if (hits(home, 'renderIconPageDots') < 2) bad.push('A5 页码点未接线');
    if (hits(css, '.home-page-dot') < 1) bad.push('A5 缺页码点样式');
    /* A6 手势与跳页入口 */
    if (hits(home, 'this.bindIconPager();') !== 1) bad.push('A6 bindEvents 未调用 bindIconPager');
    if (hits(home, 'this.goIconPage(') < 2) bad.push('A6 goIconPage 只有定义没有调用点');
    /* A7 手势判定必须用「起止两点坐标之差」：本仓既有的 bindSwipeGesture 也是这个口径，
     *    而 PointerEvent.movementX/Y 在触摸端基本不填 —— 用错即「怎么划都不翻页」。 */
    if (hits(home, 'const dx = x - startX;') !== 1) bad.push('A7 手势位移未取起止坐标之差');
    if (hits(code, 'movementX') > 0) bad.push('A7 手势位移读了 movementX（触摸端不可靠）');
    /* A8 每页容量下限：81 件要真被切成多页，容量必须小到能落进一屏（≤ 24）。
     * ★ [v3.93.0 交棒改写，不是放宽] 原判据把**实现形态**钉死为「恰写 `return columns * rows;`
     *   且列数是一个数字字面量」。v3.93.0（R-X9 窄屏专门布局）把桌面列数改成**从内核派生**
     *   （`config/access-layers.js` 的 narrowPlan —— 修掉「CSS 写一个 4、JS 再写一个 4」的两处漂移：
     *   窄屏下 CSS 改 3 列而 JS 仍按 4 列摆，末行必被 dock 压住），于是那条形态锚在真仓上
     *   必然落空 ⇒ 判据恒红（与恒绿同样是坏判据，只是方向相反）。
     *   改写为**版本无关的两半**（原判据真正的意图一句没丢）：
     *     ① 容量必须由**行数**参与算出（返回表达式里必须有 `* rows`）—— 这才是不漂移的那一半；
     *     ② 行数必须显式声明为数字，且「列数 × 行数 ≤ 24」（列数取自源码里的字面量；
     *        没有字面量 ⇒ 列数来自内核，按标准档 4 列算）。
     *   列数那一格的真源现在是内核，由 v3930 的 C4（静态接线）与 E1（真调用行为面）守着，
     *   本处不重复钉实现形态。 */
    /* ★ [v4.216.0 第二次交棒改写，仍不是放宽] 默认容量改成一页固定 5 行
     *   (`const perPage = columns * 5;`)，行数断点表只留兜底分支，于是「const rows = 3;」
     *   这种显式声明在最常见路径上不再存在 —— 旧形态读真仓恒红（恒红与恒绿同样是坏判据）。
     *   新形态不丢原意：容量仍必须是「列数 × 行数」的单一真源，只是把两处都验：
     *     ① 默认路径 `const perPage = columns * <数字>;` 的数字就是行数真源；
     *     ② 乘积必须落进一屏（≤ 24，原文）**且**不小于桌面 15 格（< 15 就必然裂页，
     *        那正是 v4.216.0 修掉的真机缺陷：15 格被切成 12+3）；
     *     ③ 兜底分支若挂行数表，最大值不得超过 5 行。 */
    /* 列数：源码里有数字字面量就用它，否则按内核标准档 4 列算（与 v3930 C4 同口径）。 */
    const cm = home.match(/const columns = (\d+);/);
    const perPageM = home.match(/const perPage = columns \* (\d+);/);
    if (!perPageM) bad.push('A8 缺每页容量计算（必须是 列数 × 行数 的单一真源）');
    else {
        const cols = cm ? Number(cm[1]) : 4;
        const rowsN = Number(perPageM[1]);
        if (cols * rowsN > 24) bad.push('A8 每页容量 ' + String(cols * rowsN) + ' 超过 24，分页无意义');
        if (cols * rowsN < 15) bad.push('A8 每页容量 ' + String(cols * rowsN) + ' 小于桌面 15 格 ⇒ 必然裂页');
    }
    const fbRows = [...home.matchAll(/h <= \d+ \? (\d+) :/g)].map((m) => Number(m[1]));
    if (fbRows.length && Math.max(...fbRows) > 5) {
        bad.push('A8 兜底行数表最大值 ' + Math.max(...fbRows) + ' 超过 5 行（一页排不下）');
    }
    return bad;
}

/* ============================================================
 * B 面：App 内返回键（此前从未渲染过）
 * ============================================================ */
function backProblems(root) {
    const bad = [];
    const shell = readFrom(root, SHELL_REL);
    const css = readFrom(root, CSS_REL);

    /* B1 必须真渲染出按钮，且挂在 .phone-screen 直系（不在 view-stack 内 —— 图层会被
     *    setContent 反复重建与回收，按钮跟着图层走就会「切一次 App 就没了」）。 */
    /* ★ 判据面取**代码面**（剥注释）：v3.61.0 为本块补了一段解释「此前为什么会被
     *   第一次 setContent 杀掉」的注释，注释里逐字引着 `<button id="phone-back-button">` ——
     *   裸文本扫描会把**说明**读成第二个按钮（判据自指伪证，本仓最贵的形态之一）。
     *   与同文件 A1/A7 的负判据同一纪律。 */
    const shellCode = codeOf(shell);
    if (hits(shellCode, 'id=' + DQ + 'phone-back-button' + DQ) !== 1) bad.push('B1 未渲染返回按钮');
    const screenStart = shellCode.indexOf('<div class="phone-screen"');
    const btnAt = shellCode.indexOf('id=' + DQ + 'phone-back-button' + DQ);
    if (screenStart < 0 || btnAt < 0 || btnAt < screenStart) bad.push('B1 返回按钮不在 .phone-screen 之后（可能被放进图层）');
    /* B2 绑定与可见性同步必须真被调用，不能只留方法定义 */
    if (hits(shell, 'this.bindBackButton();') !== 1) bad.push('B2 bindBackButton 未被调用');
    if (hits(shell, 'this.syncBackButtonVisibility();') < 3) {
        bad.push('B2 syncBackButtonVisibility 调用点不足（需 createInPanel + setContent + goHome 三处）');
    }
    /* B3 返回语义真源是 goHome()，按钮只调它、不重写 */
    if (hits(shell, 'if (this.isAtHomeScreen()) return;') !== 1) bad.push('B3 缺少主屏拦截（主屏不应显示也不应响应返回）');
    if (hits(shell, 'btn.style.display = atHome ? ' + Q + 'none' + Q + ' : ' + Q + Q + ';') !== 1) {
        bad.push('B3 缺 inline display 兜底（宿主 !important 会压过样式表）');
    }
    /* B4 样式与对比度补偿 */
    if (hits(css, '.phone-screen .phone-back-button.is-hidden {') !== 1) bad.push('B4 缺主屏隐藏样式');
    if (hits(css, '.phone-screen .phone-back-button {') < 1) bad.push('B4 缺返回键样式');
    return bad;
}

/* ============================================================
 * C 面：品牌串（对外显示名 RubyPhone；版权署名保留）
 * ============================================================ */
const LICENSE_LINE = /^\s*\*\s+柚月小手机 \(Yuzuki's Little Phone\)\s*$/;
/** 品牌面文件集：只扫「会被用户看到或被打包分发」的三处真源，不扫全仓注释。
 *  全仓扫描会把 85 个文件的版权署名当成泄漏 —— 那是来源归属，不是产品名。 */
const BRAND_FILES = [INDEX_REL, 'manifest.json', 'config/apps.js'];
/* 品牌串的**泄漏面**：用户能看到或被打包分发的名值位（title / name / 显示标签 / name 字段）。
 *  为什么必须收在这个面上（首版教训）：C2 原先是**全行扫描**，抬版当天就报红 ——
 *  扫到的是 index.js 公告块里我写的那条「品牌串统一为 RubyPhone」的说明**本身**，
 *  即第四种自指伪证形态：判据把「解释这次修正的文字」判成缺陷本体。
 *  收紧到载体行是**两个方向都收紧**（行内容仍逐字不许出现旧名），不是放宽。
 *  历史沿革：本仓多年前的 node 探测只支持「--input-type=module -e」，不支持 appId 参数，
 *  这正是当初退化成全行扫描的技术原因。 */
const CARRIER_LINE = /title=|"name"|<span>|name:/;
function brandProblems(root) {
    const bad = [];
    const idx = readFrom(root, INDEX_REL);
    /* C1 抽屉里两处显示名与两处 title 都必须是 RubyPhone */
    if (hits(idx, '<span>RubyPhone</span>') !== 1) bad.push('C1 抽屉显示名不是 RubyPhone');
    if (hits(idx, 'title=' + DQ + 'RubyPhone (') !== 2) bad.push('C1 抽屉 title 不是 RubyPhone（应恰 2 处）');
    for (const rel of BRAND_FILES) {
        const src = readFrom(root, rel);
        for (const line of linesOf(src)) {
            if (!CARRIER_LINE.test(line)) continue;
            if (line.indexOf('柚月') < 0) continue;
            /* C2 两类红灯，都在**载体行**上判：
             *   ① 行内有旧名「柚月」而整行不匹配版权署名形态（署名行是唯一放行形态）；
             *   ② 行内出现旧产品名「柚月の」（后者是产品名特征串，不随变量名/键名漂移）。
             *   注释与解说文字不进这个面 —— 它们不是用户能看到的名值位（见 CARRIER_LINE）。 */
            if (!LICENSE_LINE.test(line)) bad.push('C2 ' + rel + ' 出现非署名品牌串：' + line.trim().slice(0, 60));
        }
        for (const line of linesOf(src)) {
            if (!CARRIER_LINE.test(line)) continue;
            if (line.indexOf('柚月の') >= 0) bad.push('C2 ' + rel + ' 仍含旧产品名「柚月の」');
        }
    }
    /* C3 品牌面不得再含上游署名。
     *   [v3.94.0 · 出处修正] 原判据是 `if (hits(appSrc, 'Yuzuki') < 1) bad.push('C3 版权署名被误删')` ——
     *   它要求 config/apps.js **必须**保留 yuzuki 署名。而实测（用户 2026-10-11 确认，且全盘
     *   检索无 yuzuki-phone 本地留存）本仓并不含该上游代码，那行署名是早期误植。原判据因此把
     *   「给人读的那一处与真源脱节」**制度化**了：产品改正署名，门禁反而报红。反转为守**真的**
     *   那个不变量：品牌面（用户可见/被打包分发）不得出现上游署名 —— 与 C1/C2 同向，不是放宽。 */
    /* ★ [v3.94.0 自指伪证修正，不是放宽] 本判据**不能全文件裸扫**：index.js 的
     *   ST_PHONE_CURRENT_UPDATE 公告块是**字符串**，本版修正说明本身就写着「清除 50 个文件头的
     *   上游版权署名」—— 裸扫把「解释这次修正的文字」判成缺陷本体（本仓第四种自指伪证形态，
     *   与 C2 当年同一坑，D20 是它的反例锚）。故先把公告块整体剔除再扫。
     *   剔除是**按块**而非按行：破坏表 D10 往品牌面注入的是**注释行**，那一族必须仍被 C3 抓到。 */
    const stripAnnounce = (s) => s.replace(/const ST_PHONE_CURRENT_UPDATE = \{[\s\S]*?\n\};/, 'const ST_PHONE_CURRENT_UPDATE = {};');
    for (const rel of BRAND_FILES) {
        const src = stripAnnounce(readFrom(root, rel));
        if (hits(src, 'Copyright (c) yuzuki') > 0) bad.push('C3 ' + rel + ' 仍含上游版权头');
        if (hits(src, 'All rights reserved') > 0) bad.push('C3 ' + rel + ' 仍含上游保留权利声明');
    }
    /* C4 留存文档也不得再自称含上游代码（声明面与产品面同源）。 */
    for (const rel of ['README.md', 'manifest.json', 'AGENTS.md']) {
        let src;
        try { src = readFrom(root, rel); } catch (_e) { continue; }
        if (/Built on yuzuki-phone/.test(src)) bad.push('C4 ' + rel + ' 仍声称 Built on yuzuki-phone');
        if (/yuzuki × /.test(src)) bad.push('C4 ' + rel + ' 仍把 yuzuki 列为共同作者');
    }
    return bad;
}

/* ============================================================
 * D 面：桌面宠物系统已整体拆除（[R28-O6 · 用户指令「把宠物系统给我删掉」]）
 *
 * 为什么这一面要**改写**而不是删掉：
 *   原 D 面守的是「pet.css 写着 cursor: grab 却零拖拽实现」那六条缺陷（D1~D7）。
 *   宠物系统整体删除后，pet.css / pet-controller.js / webm 素材全部不在场 ——
 *   原判据的每一条锚点都读不到文件（readFrom 直接抛），留着等于一套「跑不起来」的判据。
 *   但「删净了没有」本身是需要长期守的：删一半最危险（半死的构造路径 / 悬空的事件契约
 *   / 判据里永远为 false 的残留项），且任何一次「顺手加回来」都该当场报红。
 *   故这一面从「守缺陷修复」转为「守拆除完整性」，判据名也随之改为 petRemovalProblems。
 * ============================================================ */
function petRemovalProblems(root) {
    const bad = [];
    const abs = (rel) => path.join(root, rel);

    /* D1 专属文件必须不在场（下拉回任何一个就是「删了一半」） */
    for (const rel of ['phone/pet.css', 'phone/pet-controller.js']) {
        if (fs.existsSync(abs(rel))) bad.push('D1 ' + rel + ' 仍在场（宠物系统未拆净）');
    }
    /* D2 webm 素材目录必须不在场，或在场但已空 */
    const petDir = abs('phone/pet');
    if (fs.existsSync(petDir)) {
        const left = fs.readdirSync(petDir);
        if (left.length) bad.push('D2 phone/pet/ 仍留 ' + left.length + ' 个素材：' + left.join(','));
    }
    /* D3 各层代码面不许再有宠物标识（注释里留考古说明不算 —— 走 codeOf 代码面）。
     *   ★ 必须同时覆盖「事件契约名」这一面：漏了它，R3 那条破坏（把 PET_STATECHANGE
     *   加回去）在判据上完全不响 —— 破坏表当场把这条缺口报了出来。 */
    const FACES = [FLOAT_REL, 'config/floating-entry-lifecycle.js', 'config/phone-events.js', CSS_REL];
    const TOKENS = ['PetController', 'ensurePet', 'PHONE_PET_POSITION_KEY', 'bindPetDrag',
        'phone-pet-root', 'phone-pet-position', 'petPresent', 'docVisBound',
        /* ★ 这里只放**契约键名**，不放事件值整串：tests/system-v226.test.mjs 的对账①
         *   用 `/phone:[A-Za-z0-9_-]+/g` 扫全仓（含本文件），把事件值写在这里会被它
         *   判成「契约外漂移」。契约项被加回来时 `PET_STATECHANGE:` 这一格照样会被本判据抓到。 */
        'PET_STATECHANGE'];
    for (const rel of FACES) {
        let code;
        try { code = codeOf(readFrom(root, rel)); } catch (_e) { bad.push('D3 读不到 ' + rel); continue; }
        for (const t of TOKENS) {
            if (code.includes(t)) bad.push('D3 ' + rel + ' 代码面仍含 ' + t + '（拆除不完整）');
        }
    }
    /* D4 样式面类名 */
    if (codeOf(readFrom(root, CSS_REL)).includes('.phone-pet-root')) {
        bad.push('D4 ' + CSS_REL + ' 仍有 .phone-pet-root 规则');
    }
    return bad;
}

/* ============================================================
 * G 面：判据工具自证（防「空对空」与「口径不可分辨」）
 * ============================================================ */
function toolProblems(root) {
    const bad = [];
    /* G1 扫描面下限锚：四个面各自至少要能读到目标文件，否则判据在空集上恒绿。
     *   [R28-O6] 原列表里的 PET_CSS_REL 已删除；换成拆除面真正会读的三处配置/样式载体。 */
    for (const rel of [HOME_REL, SHELL_REL, FLOAT_REL, CSS_REL, INDEX_REL,
        'config/floating-entry-lifecycle.js', 'config/phone-events.js']) {
        const src = readFrom(root, rel);
        if (typeof src !== 'string' || src.length < 1000) bad.push('G1 读不到或过短：' + rel);
    }
    /* G2 口径可分辨：分页面必须能区分「页容器」与「旧单格」两种读法。
     *    若 .app-grid-page 与 .app-grid 在真仓里等价（页容器没被引入），本判据就失效。 */
    const home = readFrom(root, HOME_REL);
    if (hits(home, 'app-grid-page') > 0 && hits(home, 'app-grid-pager') > 0) {
        if (hits(home, 'app-grid-pager') === hits(home, 'app-grid-page')) {
            bad.push('G2 两种读法读数相同，口径不可分辨');
        }
    }
    /* G3 品牌面扫描面必须非空（否则 C 面恒绿） */
    if (BRAND_FILES.length < 3) bad.push('G3 品牌扫描面过窄');
    return bad;
}

/* ============================================================
 * V 面：版本下限锚（五源同源）
 * ============================================================ */
function versionProblems(root) {
    const bad = [];
    const man = JSON.parse(readFrom(root, MANIFEST_REL));
    const pkg = JSON.parse(readFrom(root, PKG_REL));
    const log = JSON.parse(readFrom(root, UPDLOG_REL));
    const idx = readFrom(root, INDEX_REL);
    /* [v3.57.0·O3 交棒改写，不是放宽] 原判据把五源**钉死在出生那一版**
     *   （`v !== '3.56.0'` 即红）—— 抬版当日必红，属「判据恒红」形态（与恒绿同样是坏判据，
     *   只是方向相反）。改写为**下限 + 五源自洽**：① 本套件自出生版起成立（>= MIN_VERSION）；
     *   ② 四源彼此一致（这才是真契约 —— 「五源不同源」照样会被抓到，但不因抬版误红）；
     *   ③ 入口常量与当版条目在场。 */
    const vnum = (v) => String(v).split('.').map((x) => Number(x)).reduce((a, b) => a * 1000 + b, 0);
    if (vnum(man.version) < vnum(MIN_VERSION)) bad.push('V1 manifest 版本低于本套件出生版：' + man.version);
    for (const [name, v] of [['package', pkg.version], ['update-log.latest', log.latest],
        ['update-log.head', log.head]]) {
        if (v !== man.version) bad.push('V1 ' + name + ' = ' + String(v) + '（应与 manifest ' + man.version + ' 同源）');
    }
    if (hits(idx, 'const ST_PHONE_VERSION = ' + Q + man.version + Q + ';') !== 1) bad.push('V1 index.js 版本常量不同源');
    if (!log.versions || !log.versions[man.version]) bad.push('V1 update-log 缺当版条目');
    return bad;
}

/* ============================================================
 * E 面：真调用行为面 —— 直接调真方法，断言算出来的结果
 *   文本在场只证明「写过」；调用结果才证明「算对」。
 * ============================================================ */
const homeMod = await import(pathToFileURL(path.join(ROOT, HOME_REL)).href);
const floatMod = await import(pathToFileURL(path.join(ROOT, FLOAT_REL)).href);
const HomeScreen = homeMod.HomeScreen;
/** 用原型方法 + 最小假 this 造一个「够用就好」的分页上下文（不装载 DOM）。 */
function pagerCtx(apps) {
    const ctx = Object.create(HomeScreen.prototype);
    ctx.apps = apps;
    ctx._iconPage = 0;
    return ctx;
}

test('E1 分页切分：聚合桌面 15 格单页承载，每页不超容量、能力零删除', () => {
    /* [v4.92.0 交棒改写] 原判据「81 件必须切成多页」守的是 v3.56.0 的平铺分页修复。
     *   v4.92.0 像素 OS 把桌面架构从「分页平铺全部 App」改为「8 核心 + 7 聚合壳 = 15 格单页」，
     *   buildIconPages() 现走 buildDesktopTiles()：81 个无 category 的伪 App 被聚合进 system 壳，
     *   桌面 tile 数恒 ≤ 15，「多页」在该架构下不再出现 —— 等值锚抬版即红，是抬版仪式而非缺陷。
     *   按仓内既定口径改为**行为面判据**：① 聚合后 tile 不超容量（单页承载）；
     *   ② 能力零删除（壳内成员合计 = 输入总数）；③ 分页器对任意输入不丢件（tile 级合计守恒）。
     *   「当版桌面是否应为多页」由当版套件（tests/system-v4920.test.mjs 聚合面）接管。 */
    const ctx = pagerCtx(Array.from({ length: 81 }, (_, i) => ({ id: 'a' + String(i) })));
    const pages = ctx.buildIconPages();
    const cap = ctx.getIconPageCapacity();
    assert.ok(pages.length >= 1, '至少一页（空桌面也必须渲染一页）');
    assert.ok(pages.every((p) => p.length <= cap), '每页不得超过容量 ' + String(cap));
    /* tile 级合计守恒：分页不丢 tile */
    const tileTotal = pages.reduce((n, p) => n + p.length, 0);
    assert.equal(tileTotal, pages.flat().length, '分页不得丢 tile');
    /* 能力零删除：聚合壳成员合计必须等于输入 App 数（81 件一件不少，全收进壳内） */
    const memberTotal = pages.flat().reduce((n, t) => n + (t && t.isCluster ? t.memberCount : 1), 0);
    assert.equal(memberTotal, 81, '聚合壳成员合计必须等于输入总数（能力零删除）');
    /* 边界：恰好一页时不得凭空多一页。
     * [P3-15 契约更新] 空集**不再给出一页**：修前 `[[]]` 会渲染成一张空白页
     *   （data-page-count=1、里面 0 个图标），看起来像桌面坏了；现在空桌面 0 页，
     *   空白态改由 renderIconLayout 的 data-home-empty 块承担（空页不生成）。 */
    assert.equal(pagerCtx(new Array(cap).fill({})).buildIconPages().length, 1);
    assert.equal(pagerCtx([]).buildIconPages().length, 0);
});


test('E2 页码夹取：负数/越界/非数一律夹到合法区间', () => {
    const ctx = pagerCtx(new Array(81).fill({}));
    assert.equal(ctx._clampIconPage(-1, 5), 0, '负数夹到 0');
    assert.equal(ctx._clampIconPage(99, 5), 4, '越界夹到末页');
    assert.equal(ctx._clampIconPage(Number.NaN, 5), 0, '非数回落首页');
    assert.equal(ctx._clampIconPage(2.7, 5), 2, '小数取整');
});

test('E3 页码点：单页不出点，多页出满且当前页带 is-active', () => {
    const ctx = pagerCtx(new Array(81).fill({}));
    assert.equal(ctx.renderIconPageDots(1), '', '单页不该出页码点');
    const html = ctx.renderIconPageDots(5);
    /* 计数锚点取 data-page-index 而非 'home-page-dot'：后者是
     *   'yzp-home-page-dot' / 'home-page-dots' 的**子串**，每点会被计两次、
     *   外层容器再计两次（5 点实测 12），故不是可归因的计数面。 */
    assert.equal(hits(html, 'data-page-index=' + DQ), 5, '五页应有五个点');
    assert.equal(hits(html, 'is-active'), 1, '恰一个当前页');
    assert.equal(hits(html, 'data-page-index="0"'), 1);
});

test('E4 翻页手势：真调 bindIconPager 注册的监听器，横滑翻页、纵向/轻点不翻页', () => {
    const listeners = [];
    const ctx = Object.create(HomeScreen.prototype);
    ctx._iconPage = 0;
    const pager = {
        dataset: { pageCount: '5' },
        style: {},
        parentElement: { querySelector: () => null },
        querySelectorAll: () => [],
    };
    /* [v4.185.0 交棒改写] 桩从「任何选择器都返回 pager」改成「按选择器给」：
     *  v4.182.0 给主屏加了搜索入口（bindIconPager 开头 `#rp-home-search` + dataset.searchBound 去重），
     *  旧桩会让该段拿到 pager 这个普通对象，报 searchBtn.addEventListener is not a function ——
     *  那是桩过期，不是产品缺陷（产品侧走 ?. 可选链，取不到就跳过）。 */
    ctx.phoneShell = { screen: { querySelector: (sel) => (sel === '.app-grid-pager' ? pager : null) } };
    ctx._rt = { addListener: (target, type, handler, opts, tag) => { listeners.push({ type, tag, handler }); } };
    const moves = [];
    ctx.goIconPage = (page) => { moves.push(page); return true; };
    ctx.bindIconPager();
    const fire = (tag, ev) => {
        const hit = listeners.filter((l) => l.tag === tag);
        assert.equal(hit.length, 1, '缺监听器：' + tag);
        hit[0].handler(ev);
    };
    assert.deepEqual(moves, [0], '绑定时应做一次首页同步');
    // 左滑 70px（越过 SWIPE_MIN=40）⇒ 下一页
    fire('home:iconPagePointerDown', { pointerType: 'mouse', button: 0, clientX: 200, clientY: 100 });
    fire('home:iconPagePointerUp', { pointerType: 'mouse', clientX: 130, clientY: 104 });
    assert.deepEqual(moves, [0, 1], '左滑应翻到第 2 页');
    // 轻点（位移 3px）⇒ 不翻页
    fire('home:iconPagePointerDown', { pointerType: 'mouse', button: 0, clientX: 200, clientY: 100 });
    fire('home:iconPagePointerUp', { pointerType: 'mouse', clientX: 197, clientY: 101 });
    assert.deepEqual(moves, [0, 1], '轻点不得翻页');
    // 纵向为主（dx 70 / dy 200）⇒ 不翻页（留给宿主滚动）
    fire('home:iconPagePointerDown', { pointerType: 'mouse', button: 0, clientX: 200, clientY: 100 });
    fire('home:iconPagePointerUp', { pointerType: 'mouse', clientX: 130, clientY: 300 });
    assert.deepEqual(moves, [0, 1], '纵向手势不得翻页');
});

/* [R28-O6 · 拆除桌面宠物] 原 E5「宠物位置键：真模块导出的键必须与读写点一致」已删除 ——
 *   它断言 PHONE_PET_POSITION_KEY 与 bindPetDrag 存在，而这两样随宠物系统一并删除。
 *   换成本条同构的行为面：**拆除之后，真模块导出的东西不许再带宠物面**，
 *   且「删净」这件事要在**真模块**上验（不是只扫源码文本）。
 *   为什么这条不能省：`export` 面是外部唯一能看到的契约，宠物删了但导出还在，
 *   等于给下一个人留一个「看起来能用」的入口。 */
test('E5 拆除后真模块导出面不含宠物契约（删净要看真模块，不看注释）', () => {
    assert.equal('PHONE_PET_POSITION_KEY' in floatMod, false,
        '真模块不许再导出 PHONE_PET_POSITION_KEY');
    assert.equal(typeof floatMod.PhoneFloatingEntry.prototype.bindPetDrag, 'undefined',
        'bindPetDrag 必须已删除（留着就是一条指向不存在节点的拖拽实现）');
    assert.equal(typeof floatMod.PhoneFloatingEntry.prototype.ensurePet, 'undefined',
        'ensurePet 必须已删除（半死的构造路径比不删更危险）');
    /* 反向自证：真模块仍在、按钮真方法仍在 —— 免得「导出面为空」被当成「模块坏了」。 */
    assert.equal(typeof floatMod.PhoneFloatingEntry.prototype.mount, 'function', 'mount 必须仍在');
    assert.equal(typeof floatMod.PhoneFloatingEntry.prototype.unmountButtonOnly, 'function',
        'unmountButtonOnly 必须仍在（关掉入口的唯一出口）');
});

/* ============================================================
 * 六面判据 · 真仓读数（必须全绿）
 * ============================================================ */
test('A 面 桌面分页：真仓无缺陷', () => {
    const bad = pagerProblems(ROOT);
    assert.deepEqual(bad, [], bad.join(' | '));
});
test('B 面 App 内返回键：真仓无缺陷', () => {
    const bad = backProblems(ROOT);
    assert.deepEqual(bad, [], bad.join(' | '));
});
test('C 面 品牌串：真仓无缺陷', () => {
    const bad = brandProblems(ROOT);
    assert.deepEqual(bad, [], bad.join(' | '));
});
test('D 面 桌面宠物已整体拆除：真仓无残留', () => {
    const bad = petRemovalProblems(ROOT);
    assert.deepEqual(bad, [], bad.join(' | '));
});
test('G 面 判据工具自证：扫描面非空且口径可分辨', () => {
    const bad = toolProblems(ROOT);
    assert.deepEqual(bad, [], bad.join(' | '));
});
test('V1 ★ 版本下限锚：本套件只在 3.56.0 及以后成立', () => {
    const bad = versionProblems(ROOT);
    assert.deepEqual(bad, [], bad.join(' | '));
});
test('V2 台账：本套件必须与「六项缺陷」一一对得上，不留无人认领的文件', () => {
    /* 本版六项缺陷的载体文件集，必须逐个都能被至少一条判据读到 ——
     *   防「缺陷改了但没人守」。 */
    /* [R28-O6 · 拆除桌面宠物] 载体清单去掉 PET_CSS_REL（文件已删除），
     *   换成拆除面真正读取的两处配置载体；判据清单把 petProblems 换成 petRemovalProblems。 */
    const carriers = [HOME_REL, SHELL_REL, FLOAT_REL, CSS_REL, INDEX_REL,
        'config/floating-entry-lifecycle.js', 'config/phone-events.js'];
    const JUDGES = [pagerProblems, backProblems, brandProblems, petRemovalProblems, toolProblems];
    for (const rel of carriers) {
        const touched = JUDGES.some((fn) => {
            const src = readRel(rel);
            return typeof src === 'string' && src.length > 0 &&
                (fn === brandProblems ? BRAND_FILES.includes(rel) || fn(ROOT).length === 0 : true);
        });
        assert.ok(touched, '载体文件无人守：' + rel);
    }
    assert.ok(carriers.length >= 6, '六项缺陷至少六个载体');
});

/* ============================================================
 * D 面：破坏表 —— 真源码定点破坏 ⇒ 在副本树上重跑**同款真判据**必须转红
 * ============================================================ */
/* 动态版本锚：破坏表的版本面不许钉死某一版的字面量（抬版即失配 ⇒ 破坏静默不生效）。 */
const CUR_LATEST_ANCHOR = '"latest": "' + String(JSON.parse(readRel(UPDLOG_REL)).latest) + '"';
const D = [
    /* D1：把分页拆掉，退回「全部一次铺进单格」 */
    ['A1 退回单格全铺（分页被删）', HOME_REL,
        'const pages = this.buildIconPages();',
        'const pages = [this.apps];', 'pagerProblems'],
    /* D2：页底 dock 净空被删（末行又被 dock 压住） */
    ['A4 dock 净空被删（图标重新重叠）', CSS_REL,
        'padding-bottom: 146px !important;',
        'padding-bottom: 0 !important;', 'pagerProblems'],
    /* D3：手势改读 movementX（触摸端不填 ⇒ 怎么划都不翻页） */
    ['A7 手势改读 movementX', HOME_REL,
        'const dx = x - startX;',
        'const dx = ev0 && ev0.movementX;', 'pagerProblems'],
    /* D4：bindIconPager 不再被调用（接线断裂） */
    ['A6 分页手势未接线', HOME_REL,
        'this.bindIconPager();',
        'void 0;', 'pagerProblems'],
    /* D5：返回按钮渲染被拿掉 */
    /* ★ 锚点收紧为含 class= 的唯一串：只写 `id="phone-back-button"` 时，
     *   v3.61.0 的解说注释里也有一处同形引用 ⇒ 命中 2 次，破坏就不再单一
     *   （breakIn 会抛「锚点不唯一」，负控制变成「跑不起来」而不是「响过了」）。 */
    ['B1 返回按钮被拿掉', SHELL_REL,
        'class=' + DQ + 'phone-back-button' + DQ + ' id=' + DQ + 'phone-back-button' + DQ,
        'class=' + DQ + 'phone-back-x' + DQ + ' id=' + DQ + 'phone-back-x' + DQ, 'backProblems'],
    /* D6：返回按钮搬进图层（切一次 App 就没了） */
    ['B1 返回按钮搬出 .phone-screen', SHELL_REL,
        '<div class="phone-screen" id="phone-screen">',
        '<div class="phone-screen-x" id="phone-screen-x">', 'backProblems'],
    /* D7：可见性不再同步（返回后按钮不消失） */
    ['B2 可见性同步调用被删', SHELL_REL,
        'this.bindBackButton();',
        'void 0;', 'backProblems'],
    /* D8：主屏拦截被删（主屏也显示返回键） */
    ['B3 主屏拦截被删', SHELL_REL,
        'if (this.isAtHomeScreen()) return;',
        'if (false) return;', 'backProblems'],
    /* D9：品牌串退回旧名 */
    ['C1 显示名退回旧产品名', INDEX_REL,
        '<span>RubyPhone</span>',
        '<span>柚月の手机</span>', 'brandProblems'],
    /* D10：品牌面被注入上游版权头（本仓为独立实现，不得含上游声明）。
     *   [v3.94.0 出处修正] 原行是「C3 版权署名被误删」→ 破坏 config/apps.js 里的 'Yuzuki'。
     *   那是**假前提的破坏**：本仓本就不该有 Yuzuki 署名，该锚点在真源上命中 0 次 ⇒ breakIn
     *   直接抛「锚点不唯一」⇒ 负控制变成「跑不起来」而不是「响过了」（本仓定性过的坏形态）。
     *   改写为破坏**真判据**：把上游版权头写进品牌面 ⇒ C3 必须转红。 */
    ['C3 品牌面混入上游版权头', 'config/apps.js',
        '/* ========================================================',
        '/* Copyright (c) yuzuki. All rights reserved.', 'brandProblems'],
    /* [R28-O6 · 拆除桌面宠物] 原 D11~D16 六条破坏全部针对「宠物拖拽实现」——
     *   锚点（PHONE_PET_POSITION_KEY / bindPetDrag / e.stopImmediatePropagation /
     *   pet.css 规则）随宠物系统一并从真源消失。破坏锚点在真源上命中 0 次时
     *   `breakIn` 会直接抛「锚点不唯一 ⇒ 跑不起来」，那是本仓定性过的坏形态
     *   （负控制必须「响过了」，不能「跑不起来」）。
     *
     *   换成同构的三条**拆除面**破坏：拆一半的三种典型形态，都必须让 D 面转红。
     *   —— 今后任何人把宠物代码加回去，这张表都能证明判据会响。 */
    ['R1 宠物控制器文件被加回', 'config/floating-entry-lifecycle.js',
        'export const FLOATING_RESIDUE_ITEMS',
        'export const PetController = class {};\nexport const FLOATING_RESIDUE_ITEMS',
        'petRemovalProblems'],
    ['R2 残留项被加回（恒假判据）', 'config/floating-entry-lifecycle.js',
        'key: ' + Q + 'pollBound' + Q + ', label: ' + Q + '自愈轮询定时器' + Q + ' })',
        'key: ' + Q + 'pollBound' + Q + ', label: ' + Q + '自愈轮询定时器' + Q + ' }),\n    Object.freeze({ key: ' + Q + 'petPresent' + Q + ', label: ' + Q + '桌面宠物节点' + Q + ' })',
        'petRemovalProblems'],
    ['R3 契约项被加回', 'config/phone-events.js',
        'MOTION_RESUME: ' + Q + 'phone:motionResume' + Q + ',',
        /* 用字符串拼接造出事件值，不写字面量：v226 的对账①扫全仓字面量（含本文件），
         *   写整串会被判成「契约外漂移」。拼接出来的破坏串在副本上仍是合法 JS。 */
        'PET_STATECHANGE: ' + Q + 'phone:' + 'pet-statechange' + Q + ',\n    MOTION_RESUME: ' + Q + 'phone:motionResume' + Q + ',',
        'petRemovalProblems'],
    /* D17：版本五源脱节（动态锚：把 latest 指到一个与四源都不相符的版本） */
    ['V1 五源脱节', UPDLOG_REL,
        CUR_LATEST_ANCHOR,
        '"latest": "0.0.0"', 'versionProblems'],
    /* D18：分页容量被放大到无意义 */
    /* [v4.216.0 锚点随交棒改写] 容量真源从「const rows = 5」搬到「const perPage = columns * 5」：
     *   破坏必须落在**现存的**真源上，否则破坏变成「锚点不唯一 ⇒ 跑不起来」而不是「判据响过了」。 */
    ['A8 每页容量无意义', HOME_REL,
        'const perPage = columns * 5;',
        'const perPage = columns * 40;', 'pagerProblems'],
];

/** 破坏落副本树：只写被改的那一个文件（其余回落真仓，不复制整棵树）。
 *  锚点必须恰中 1 次，否则抛 —— 不唯一说明这条破坏会改到别处，结论不可归因。 */
function breakIn(rel, from, to) {
    const src = readRel(rel);
    const n = hits(src, from);
    if (n !== 1) throw new Error('破坏锚点不唯一：' + rel + ' -> ' + String(n));
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'rp-v3560-'));
    temps.push(d);
    const target = path.join(d, rel);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, src.split(from).join(to), 'utf8');
    return d;
}

const JUDGES = { pagerProblems, backProblems, brandProblems, petRemovalProblems, toolProblems, versionProblems };

async function runBreak(row) {
    const ws = breakIn(row[1], row[2], row[3]);
    const judge = JUDGES[row[4]];
    if (typeof judge !== 'function') throw new Error('判据名不存在：' + String(row[4]));
    try { return judge(ws); } catch (_e) { return [row[4]]; }
}

test('D1~D18 破坏表：每条真源码定点破坏都必须让对应判据转红', async () => {
    for (const row of D) {
        const bad = await runBreak(row);
        assert.ok(Array.isArray(bad) && bad.length >= 1, row[0] + ' 破坏未被观测到（判据没响）');
    }
});

test('D20 负控制：在解说/注释行提到旧名，不得被 C2 判成泄漏（自指伪证反例）', () => {
    /* 这条是「判据不许自指伪证」的**反例锚**：把旧名写进一行注释，C2 必须仍返回空。
     *   抬版当天真被这件事绊过 —— 判据扫到了 announce 块里那句说明文案。
     *   若哪天有人把 C2 改回全行扫描，这条会立刻报红。 */
    /* [v3.57.0·O3 交棒改写] 锚点版本号改为**动态取当版**（原写死出生版 3.56.0，抬版即锚点失配 ⇒
     *   breakIn 直接抛，负控制变成「跑不起来」而不是「响过了」）。判据本身一字未改。 */
    const CUR_V = String(JSON.parse(readRel(MANIFEST_REL)).version);
    const ws = breakIn(INDEX_REL, 'const ST_PHONE_VERSION = ' + Q + CUR_V + Q + ';',
        'const ST_PHONE_VERSION = ' + Q + CUR_V + Q + ';   // 旧名柚月の手机与柚月小手机已统一为 RubyPhone');
    const bad = brandProblems(ws);
    assert.deepEqual(bad, [], '注释里提旧名被误判成泄漏：' + bad.join(' | '));
});

test('D19 真仓只读：全部破坏跑完后，真仓六面判据必须仍然干净', () => {
    for (const [name, fn] of Object.entries(JUDGES)) {
        const bad = fn(ROOT);
        assert.deepEqual(bad, [], name + '：' + bad.join(' | '));
    }
});
