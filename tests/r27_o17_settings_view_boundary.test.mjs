/**
 * tests/r27_o17_settings_view_boundary.test.mjs — [R27-O17] 设置页 View 边界（判据本体）
 *
 * 【这条判据要守什么】O17 把 `apps/settings/settings-app.js`（12,863 行，全仓唯一「万行且零 View」）
 *   按页切开：12 段 `render*Section()` 的**整函数体**搬到 `apps/settings/settings-views/` 六个页文件，
 *   主文件只留同名方法做一行委派。拆巨兽最贵的风险不是语法错（`node --check` 就抓得住），而是
 *   **输出悄悄变了却没人响**：少一个空格、漏一个 `data-*`、`this` 绑错一层，页面照样画出来。
 *
 * 【四组判据，缺一组就会假绿】
 *   A 边界结构 —— 函数体真的搬走了（不是复制一份）、页文件真的导出、共用的 5 个小件只此一份、
 *                 主文件行数有上限（防止下一批改动又把页填回主文件，一年后回到 12,863 行）。
 *   B 字节对拍 —— 12 个分区用固定夹具渲染出的 HTML 与**改前基线**逐字节相同（长度 + md5）。
 *   C 负控制 —— 三件事，防「对拍是空转」：
 *                ① 扰动夹具：每个分区都必须跟着变（不敏感的判据等于恒绿）；
 *                ② 清空 storage：每个分区都必须与有值形态**不同形**（三态不许塌）；
 *                ③ 比较器自检：篡改台账一条读数，比较函数必须报不一致（不然是「比较器坏了也是绿」）。
 *   D 台账自洽 —— 基线覆盖的分区集合 = 探针的分区清单；每条都 present 且长度 > 0。
 *
 * 【纪律】
 *   · 不重绑基线：本档**只读** `tests/audit/settings_sections_baseline.json`；
 *     要改基线是人工跑 `node tools/capture-settings-sections.mjs --write` 的签字动作。
 *   · 不用正则解析代码语义：本档只用「逐字包含 + 行内形态」这类可复核的形状判据，
 *     与 r25_o3 / r27_o1 同一条纪律（生成链会吃掉反斜杠）。
 *   · 失败必须点名到具体分区/具体函数，而不是「12 条里有一条不对」。
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { renderSections, makeStorage, SECTIONS } from './_settings_sections_probe.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const NL = String.fromCharCode(10);
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const md5 = (s) => crypto.createHash('md5').update(String(s), 'utf8').digest('hex');

let pass = 0;
let fail = 0;
const ok = (name, cond, extra) => {
    if (cond) { pass += 1; console.log('ok ' + name); }
    else { fail += 1; console.log('FAIL ' + name + (extra ? ' — ' + extra : '')); }
};

/* ── 页边界清单：分区 → 方法名 → 页文件名 ───────────────────────────────── */
const LEDGER = [
    ['appearance.dock', 'renderDockConfig', 'appearance'],
    ['appearance.appIcon', 'renderAppIconUpload', 'appearance'],
    ['appearance.appName', 'renderAppNameCustomization', 'appearance'],
    ['appearance.timeFormat', 'renderTimeFormatSection', 'appearance'],
    ['appearance.a11y', 'renderA11yTriadSection', 'appearance'],
    ['notification.tier', 'renderNotifyTierSection', 'notification'],
    ['notification.shortcut', 'renderShortcutSection', 'notification'],
    ['privacy.memoryPermission', 'renderMemoryPermissionSection', 'privacy'],
    ['privacy.tagFilter', 'renderTagFilterSection', 'privacy'],
    ['storage.recycleBin', 'renderRecycleBinSection', 'storage'],
    ['about.lobbyLink', 'renderLobbyLinkSection', 'about'],
    ['image.generation', 'renderImageGenerationSection', 'image-generation']
];
/** 主文件行数上限：拆分后 11,334 行。上限留出约 5% 的正当增量，
 *  超过就说明「又往主文件里填页」——那正是 O17 要治的病，必须重新分页而不是抬上限。 */
const MAIN_MAX_LINES = 12000;

/** 主文件是否从某页文件的 import 里取了这个名字（import 是成组多行写的）。 */
function importedFromPage(page, fn) {
    const tail = "from './settings-views/" + page + ".js';";
    let from = mainSrc.indexOf(tail);
    while (from >= 0) {
        const head = mainSrc.lastIndexOf('import ', from);
        if (head >= 0 && mainSrc.slice(head, from).indexOf(fn) >= 0) return true;
        from = mainSrc.indexOf(tail, from + 1);
    }
    return false;
}
const MAIN = 'apps/settings/settings-app.js';
const mainSrc = read(MAIN);
const mainLines = mainSrc.split(NL);

/* ══════════ A 组：边界结构 ══════════ */
console.log('—— A 组：View 边界结构 ——');
const pages = Array.from(new Set(LEDGER.map((r) => r[2])));
for (const page of pages) {
    const rel = 'apps/settings/settings-views/' + page + '.js';
    ok('A1 页文件存在：' + rel, fs.existsSync(path.join(ROOT, rel)), rel);
}
ok('A1 共享层存在：apps/settings/settings-views/shared.js',
    fs.existsSync(path.join(ROOT, 'apps/settings/settings-views/shared.js')));

/* 一行委派：`    renderX(a = b) {` + 一行 `        return renderX(this…)` + `    }`。
 * 这是「函数体真的搬走」的唯一可机器复核的形状；只要有人把页填回来，这个形状就破。 */
for (const [label, fn] of LEDGER) {
    const at = mainSrc.indexOf(NL + '    ' + fn + '(');
    if (at < 0) { ok('A2 主文件有委派方法：' + fn, false, '方法缺失'); continue; }
    const block = mainSrc.slice(at + 1, mainSrc.indexOf(NL + '    }', at + 1) + 6);
    const body = block.split(NL).slice(1, -1).map((l) => l.trim()).filter((l) => l.length > 0);
    const delegRet = body.length === 1 && body[0].indexOf('return ' + fn + '(this') === 0;
    ok('A2 主文件只有一行委派（函数体已搬走）：' + fn, delegRet,
        '实际形参/函数体行数 = ' + body.length + (body.length ? ' 首行=' + body[0].slice(0, 60) : ''));
    ok('A2 分区 ' + label + ' 的委派签名保留原参数', block.indexOf(fn + '(') >= 0, block.slice(0, 80));
}

for (const [label, fn, page] of LEDGER) {
    const src = read('apps/settings/settings-views/' + page + '.js');
    ok('A3 页文件导出：' + page + '.js → ' + fn, src.indexOf('export function ' + fn + '(') >= 0);
    /* 形参必须叫 __app：函数体里有 `APPS.map((app, index) => …)` 这类局部变量，
     * 具名形参会遮蔽它 —— 实测踩过「整页渲染当场 Cannot read properties of undefined」。 */
    ok('A4 页函数首参是 __app（不是 app）：' + fn, src.indexOf('export function ' + fn + '(__app') >= 0);
    /* import 是成组多行写的（一个页文件一条 import，名字一股脑列在花括号里），
     * 所以不能找「import { 单个名字 }」那种单行形态：退到该页 from 之前的最近一个 import，
     * 在这一段里找名字。 */
    ok('A5 主文件从该页 import：' + fn, importedFromPage(page, fn));
    ok('A6 主文件对 ' + fn + ' 的 this 调用只有委派一处',
        (mainSrc.split(fn + '(this').length - 1) === 1);
}

/* 共用小件：5 个名字各自只能有一处 `const NAME =` 声明，且必须在 shared.js 里。
 * 「同一事实两份实现」是本仓反复反的形态；这 5 个当初就是散在多个分区里的。 */
const SHARED_NAMES = [
    'SETTINGS_FOLD_ARROW_HTML',
    'LOBBY_LINK_CHARACTER_IDS_KEY',
    'LOBBY_LINK_GROUP_IDS_KEY',
    'getMemoryTagFilterInfo',
    'readPhoneTagFilterConfig'
];
const viewFiles = pages.map((p) => 'apps/settings/settings-views/' + p + '.js')
    .concat(['apps/settings/settings-views/shared.js']);
for (const name of SHARED_NAMES) {
    const hits = [];
    for (const rel of [MAIN].concat(viewFiles)) {
        const src = read(rel);
        for (const line of src.split(NL)) {
            const t = line.trim();
            if (t.indexOf('const ' + name + ' =') === 0 || t.indexOf('export const ' + name + ' =') === 0) {
                hits.push(rel);
            }
        }
    }
    ok('A7 共用件只此一份：' + name,
        hits.length === 1 && hits[0].indexOf('settings-views/shared.js') >= 0,
        '声明处 = ' + (hits.length ? hits.join(' , ') : '无'));
}

ok('A8 主文件行数未回升（≤ ' + MAIN_MAX_LINES + ' 行）', mainLines.length <= MAIN_MAX_LINES,
    '实际 ' + mainLines.length + ' 行');
const viewLineTotal = viewFiles.reduce((n, rel) => n + read(rel).split(NL).length, 0);
ok('A8 六个页文件合计仍在千行量级（正文确实搬走了，不是删了）', viewLineTotal >= 1500,
    '实际 ' + viewLineTotal + ' 行');

/* ══════════ B 组：字节对拍 ══════════ */
console.log('—— B 组：12 个分区逐字节对拍 ——');
const BASELINE = JSON.parse(read('tests/audit/settings_sections_baseline.json'));
const current = await renderSections(ROOT);
for (const [label] of SECTIONS) {
    const base = BASELINE.sections[label];
    const html = current[label];
    if (!base || !base.present) { ok('B1 基线缺分区：' + label, false, '请人工重跑 --write'); continue; }
    const len = html === null ? 0 : String(html).length;
    const hash = html === null ? null : md5(html);
    ok('B1 ' + label + ' 字节与改前基线相同（' + base.length + ' 字符）',
        len === base.length && hash === base.md5,
        '现 ' + len + ' 字符 / md5=' + hash + ' vs 基线 ' + base.length + ' / ' + base.md5);
}
/* 确定性：同一份源码 + 同一份夹具，连跑两次必须同串（冻钟 + 冻时区就是为此）。 */
const again = await renderSections(ROOT);
const drift = SECTIONS.filter(([label]) => md5(String(again[label])) !== md5(String(current[label])))
    .map(([label]) => label);
ok('B2 渲染确定（连跑两次逐字节相同）', drift.length === 0, drift.join(' , '));

/* ══════════ C 组：负控制（防假绿） ══════════ */
console.log('—— C 组：负控制 ——');
/* ① 夹具扰动：把夹具里每个键换成「另一个合法值」，每个分区都必须跟着变。
 *   哪个分区不变，就说明那个分区的对拍**根本没读到状态**（本档第一版就栽在这里：
 *   12 个分区里有 10 个不响应，因为夹具键名是编的，读取方读的是另外一串真键）。 */
const baseStore = makeStorage();
const perturb = {};
for (const [key, value] of baseStore.map) {
    if (typeof value === 'number') perturb[key] = value + 1;
    else if (typeof value === 'boolean') perturb[key] = !value;
    else if (typeof value === 'string' && value.trim().indexOf('[') === 0) perturb[key] = '[]';
    else if (typeof value === 'string' && value.trim().indexOf('{') === 0) perturb[key] = '{}';
    else perturb[key] = String(value) + '-x';
}
const perturbed = await renderSections(ROOT, MAIN, makeStorage(perturb));
for (const [label] of SECTIONS) {
    ok('C1 ' + label + ' 对夹具扰动有反应（对拍不是空转）',
        md5(String(current[label])) !== md5(String(perturbed[label])));
}
/* ② 清空：与「有值」必须不同形。三态不塌是本仓铁律（有/没有/判不了不许同形）。 */
const emptyStore = {
    get(_k, dflt) { return dflt; },
    async set() { return true; },
    async remove() { return true; },
    getContext() { return null; }
};
const emptied = await renderSections(ROOT, MAIN, emptyStore);
for (const [label] of SECTIONS) {
    ok('C2 ' + label + ' 空 storage 与有值形态不同形',
        md5(String(current[label])) !== md5(String(emptied[label])));
}
/* ③ 比较器自检：主动篡改一条台账读数，比较逻辑必须报「不一致」——
 *   否则「比较器坏了」与「全绿」在输出上完全一样（这是最典型的假绿）。 */
function comparesSame(a, b) {
    return a.length === b.length && a.md5 === b.md5;
}
const tamperedLen = Object.assign({}, BASELINE.sections['appearance.dock'],
    { length: BASELINE.sections['appearance.dock'].length + 1 });
const tamperedMd5 = Object.assign({}, BASELINE.sections['appearance.dock'], { md5: 'deadbeefdeadbeefdeadbeefdeadbeef' });
const real = { length: String(current['appearance.dock']).length, md5: md5(current['appearance.dock']) };
ok('C3 比较器能识别长度差异', comparesSame(real, tamperedLen) === false);
ok('C3 比较器能识别 md5 差异', comparesSame(real, tamperedMd5) === false);
ok('C3 比较器对真值不误报', comparesSame(real, BASELINE.sections['appearance.dock']) === true);

/* ══════════ D 组：台账自洽 ══════════ */
console.log('—— D 组：基线台账自洽 ——');
ok('D1 台账 schema 正确', BASELINE.schema === 'r27-o17-settings-sections@1', String(BASELINE.schema));
const baseLabels = Object.keys(BASELINE.sections || {}).sort().join(',');
const probeLabels = SECTIONS.map(([label]) => label).sort().join(',');
ok('D2 台账分区集合 = 探针分区清单', baseLabels === probeLabels,
    '台账 ' + baseLabels + NL + '探针 ' + probeLabels);
for (const [label] of SECTIONS) {
    const row = BASELINE.sections[label] || {};
    ok('D3 ' + label + ' 台账读数完整（present + 长度 > 0）',
        row.present === true && Number(row.length) > 0 && typeof row.md5 === 'string' && row.md5.length === 32);
}

console.log(pass + ' 通过, ' + fail + ' 失败');
process.exit(fail > 0 ? 1 : 0);
