/**
 * tests/apps-search-scope.test.mjs — R28-EO6 全局搜索的六档命中范围
 *
 * 【这一档在验什么】六件子能力各有正负两向：
 *   应用（只挑 SETTINGS 域 / 能不能开 / 读不到与没命中不同形）、
 *   联系人（按名字命中 / 空 / 读不到）、
 *   消息（只到会话级 / **必须带着「更早的正文搜不到」那句说明**）、
 *   文件（大小写不敏感 / 名字与路径都能中 / 总大小汇总 / 没关键词不猜 / 空与读不到不同形）、
 *   历史（去重保序 / 上限截断 / 丢掉多少要报 / 空与读不到）、
 *   跳转（有靶心 / 只有 App / 缺 App 三档，且三档不许塌成一档）。
 *
 * 【为什么还要验接线】本包立项时两个真缺口：
 *   · `config/virtual-file-system.js` 的 listFiles 全仓只被 orchestrator 装配，**零搜索入口**；
 *   · `SpotlightUniversalSearch._recordHistory` 每次搜索都记一笔，但 `apps/search/*` 对它零消费。
 *   面写对了却没挂上去，等于这两个缺口一个没补。
 *
 * 【诚实边界】这些断言只证明模块在最小上下文成对通过；不证明真机里宿主会装 vfs、
 *   也不证明搜索词一定能命中。文件档不读正文（只比名字与路径），这一点写进话术也写进断言。
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const ROOT = process.cwd();
const FACE_REL = 'apps/search/search-scope-face.js';
const APP_REL = 'apps/search/search-app.js';
const VIEW_REL = 'apps/search/search-view.js';
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
let pass = 0;
let fail = 0;
function ok(label, cond, detail) {
    if (cond) { pass += 1; console.log('ok ' + label); }
    else { fail += 1; console.log('FAIL ' + label + (detail === undefined ? '' : ' -> ' + detail)); }
}
function near(src, a, b, label) {
    const ia = src.indexOf(a);
    const ib = src.indexOf(b);
    ok(label, ia >= 0 && ib >= 0 && ia < ib, 'a=' + ia + ' b=' + ib);
}
const FACE = await import(pathToFileURL(path.join(ROOT, FACE_REL)).href);
const {
    SCOPE_DOMAINS, HISTORY_CAP, SIZE_UNITS, SCOPE_TEXT,
    appsOf, contactsOf, messagesOf, filesOf, historyOf, jumpOf, searchScopeSelfCheck
} = FACE;
const faceSrc = read(FACE_REL);
const appSrc = read(APP_REL);
const viewSrc = read(VIEW_REL);
const ROWS = [
    { domain: 'SETTINGS', title: '微信', appId: 'wechat', snippet: 'wechat' },
    { domain: 'SETTINGS', title: '备份台', appId: 'backupdesk', snippet: 'backupdesk' },
    { domain: 'CONTACTS', title: '张三', appId: 'phone', snippet: '通话联系人' },
    { domain: 'WECHAT', title: '和李四', appId: 'wechat', snippet: '明天见' },
    { domain: 'DIARY', title: '1601', appId: 'diary', snippet: '今天天气' }
];

/* ---- A. 应用档（只挑 SETTINGS）---- */
const a = appsOf({ rows: ROWS });
ok('A1 只挑 SETTINGS 域（2 个应用）', a.ok === true && a.count === 2 && a.rows.length === 2);
ok('A2 每行带去处', a.rows[0].appId !== '' && a.rows[0].canOpen === true);
ok('A3 全都能开时说「直接开」', a.line.indexOf('直接开') >= 0);
ok('A4 没有 SETTINGS 命中说 none', appsOf({ rows: [{ domain: 'DIARY', title: 'x', appId: 'diary' }] }).state === 'none');
const au = appsOf({});
ok('A5 读不到是 unreadable 且写「不等于没搜到」', au.state === 'unreadable' && au.line.indexOf('不等') >= 0);
ok('A6 空数组也是 none 不是 unreadable', appsOf({ rows: [] }).state === 'none');
ok('A7 缺 title 不印 undefined', appsOf({ rows: [{ domain: 'SETTINGS', appId: 'x' }] }).rows[0].title === '（未命名）');

/* ---- B. 联系人档 ---- */
const c = contactsOf({ rows: ROWS });
ok('B1 只挑 CONTACTS', c.count === 1 && c.rows[0].title === '张三');
ok('B2 话术点名命中的人', c.line.indexOf('张三') >= 0);
ok('B3 空说 none', contactsOf({ rows: [] }).state === 'none');
ok('B4 读不到说 unreadable', contactsOf({ rows: null }).state === 'unreadable');
ok('B5 超过五人只点前五个', contactsOf({ rows: new Array(7).fill('').map((_, i) => ({ domain: 'CONTACTS', title: 'p' + i, appId: 'phone' })) }).line.indexOf('等') >= 0);
ok('B6 非对象条目跳过不炸', contactsOf({ rows: [null, 5, { domain: 'CONTACTS', title: 'q', appId: 'phone' }] }).count === 1);

/* ---- C. 消息档（会话级，必须带限制说明）---- */
const m = messagesOf({ rows: ROWS });
ok('C1 只挑 WECHAT', m.count === 1 && m.rows[0].title === '和李四');
ok('C2 必须带「更早的正文搜不到」', m.limitNote.indexOf('更早的正文搜不到') >= 0);
ok('C3 零命中时也带限制说明', messagesOf({ rows: [] }).limitNote.indexOf('更早的正文搜不到') >= 0);
ok('C4 零命中说 none', messagesOf({ rows: [] }).state === 'none');
ok('C5 读不到时 limitNote 为空（不报不相干的限制）', messagesOf({ rows: 7 }).limitNote === '');
ok('C6 读不到 state 是 unreadable', messagesOf({ rows: 7 }).state === 'unreadable');
ok('C7 DIARY 命中不算消息', messagesOf({ rows: [{ domain: 'DIARY', title: 'd', appId: 'diary' }] }).count === 0);

/* ---- D. 文件档 ---- */
const FILES = [
    { name: 'note.txt', path: '/Documents/note.txt', dir: '/Documents', bytes: 2048 },
    { name: 'note-big.txt', path: '/Downloads/note-big.txt', dir: '/Downloads', bytes: 1048576 },
    { name: 'a.png', path: '/Pictures/a.png', dir: '/Pictures', bytes: 500 },
    { name: '日本語.txt', path: '/Documents/日本語.txt', dir: '/Documents', bytes: 10 }
];
const f = filesOf({ files: FILES, query: 'NOTE' });
ok('D1 大小写不敏感命中两个', f.count === 2);
ok('D2 单文件大小会格式化', f.hits[0].sizeText === '2.0 KB' && f.hits[1].sizeText === '1.0 MB');
ok('D3 总大小是求和', f.totalBytes === 2048 + 1048576);
ok('D4 中文名也能命中', filesOf({ files: FILES, query: '日本語' }).count === 1);
ok('D5 按路径也能命中', filesOf({ files: FILES, query: 'Downloads' }).count === 1);
ok('D6 没关键词给 no-query（不倒全库）', filesOf({ files: FILES, query: '   ' }).state === 'no-query');
ok('D7 空说 none', filesOf({ files: [], query: 'zz' }).state === 'none');
ok('D8 读不到说 unreadable（与空不同形）', filesOf({ files: null, query: 'zz' }).state === 'unreadable');
ok('D9 没有 sizeBytes 说「大小未知」', filesOf({ files: [{ name: 'x', path: '/Documents/x' }], query: 'x' }).hits[0].sizeText === '大小未知');
ok('D10 零字节不当作未知', filesOf({ files: [{ name: 'z', path: '/Documents/z', bytes: 0 }], query: 'z' }).hits[0].sizeText === '0 B');

/* ---- E. 历史档 ---- */
const h = historyOf({ list: ['苹果', '苹果', '香蕉', '', '橘子'], cap: 2 });
ok('E1 去重且保序', h.items.length === 2 && h.items[0] === '苹果' && h.items[1] === '香蕉');
ok('E2 丢掉的条数要报', h.dropped === 3);
ok('E3 默认上限就是 20', historyOf({ list: new Array(HISTORY_CAP + 5).fill('').map((_, i) => 'q' + i) }).items.length === HISTORY_CAP);
ok('E4 cap 给小了按小的来', historyOf({ list: ['a', 'b', 'c'], cap: 1 }).items.length === 1);
ok('E5 空说 empty', historyOf({ list: [] }).state === 'empty');
ok('E6 读不到说 unreadable（不等 empty）', historyOf({ list: 'x' }).state === 'unreadable');
ok('E7 全空串时 dropped 计满', historyOf({ list: ['', '  '] }).dropped === 2 && historyOf({ list: ['', '  '] }).state === 'empty');
ok('E8 超上限时会说「另有 N 条」', h.line.indexOf('另有 3 条') >= 0);

/* ---- F. 跳转档 ---- */
const j = jumpOf({ rows: [
    { title: 'a', appId: 'wechat', openDetail: { appId: 'wechat', ref: { kind: 'wechat-chat', id: 'c1' } } },
    { title: 'b', appId: 'diary', openDetail: { appId: 'diary' } },
    { title: 'c', openDetail: {} }
] });
ok('F1 三档各自计数', j.locatable === 1 && j.appOnly === 1 && j.dead === 1);
ok('F2 有死行时 state=partial 且 ok=false', j.state === 'partial' && j.ok === false);
ok('F3 全部能落到那一条时 state=ok', jumpOf({ rows: [{ title: 'a', appId: 'w', openDetail: { appId: 'w', ref: { kind: 'k', id: 'i' } } }] }).state === 'ok');
ok('F4 只能开 App 时 state=app-only', jumpOf({ rows: [{ title: 'b', appId: 'diary', openDetail: { appId: 'diary' } }] }).state === 'app-only');
ok('F5 空结果是 empty', jumpOf({ rows: [] }).state === 'empty');
ok('F6 读不到是 unreadable', jumpOf({ rows: null }).state === 'unreadable');
ok('F7 话术里三档都点名', j.line.indexOf('能落到那一条') >= 0 && j.line.indexOf('只能打开 App') >= 0 && j.line.indexOf('打不开') >= 0);
ok('F8 跳转口径复用既有面（不自算靶心）', faceSrc.indexOf('spotlightJumpFace') >= 0 && faceSrc.indexOf("ref.id") < 0);

/* ---- G. 面纪律 ---- */
const self = searchScopeSelfCheck();
ok('G1 面自检通过', self.ok === true && self.bad.length === 0, JSON.stringify(self.bad));
const body = faceSrc.split('export function searchScopeSelfCheck')[0];
ok('G2 不碰存储 / DOM / 网络', body.indexOf('localStorage') < 0 && body.indexOf('document.') < 0 && body.indexOf('fetch(') < 0);
ok('G3 不取墙钟', body.indexOf('Date.now') < 0 && body.indexOf('new Date') < 0);
ok('G4 不读文件正文', body.indexOf('readFile(') < 0 && body.indexOf('.content') < 0);
ok('G5 不自己建搜索实例', body.indexOf('new Spotlight') < 0);
ok('G6 域映射来自一处闭集', SCOPE_DOMAINS.apps === 'SETTINGS' && SCOPE_DOMAINS.contacts === 'CONTACTS' && SCOPE_DOMAINS.messages === 'WECHAT');
ok('G7 上限与单位是具名常量', HISTORY_CAP === 20 && SIZE_UNITS.length === 4);
ok('G8 六个入口 + 自检 + default 都在', ['appsOf', 'contactsOf', 'messagesOf', 'filesOf', 'historyOf', 'jumpOf', 'searchScopeSelfCheck'].every((n) => typeof FACE[n] === 'function') && !!FACE.default);

/* ---- H. App 接线（取数 / 落写 / 复用宿主）---- */
ok('H1 App import 了面的六个入口', appSrc.indexOf("from './search-scope-face.js'") >= 0 && ['appsOf', 'contactsOf', 'messagesOf', 'filesOf', 'historyOf', 'jumpOf'].every((n) => appSrc.indexOf(n) >= 0));
ok('H2 六档都有公开出口', ['scopeApps(kw)', 'scopeContacts(kw)', 'scopeMessages(kw)', 'scopeFiles(query)', 'scopeHistory()', 'clearScopeHistory()', 'scopeJump(kw)'].every((x) => appSrc.indexOf(x) >= 0));
ok('H3 读不到行就传 null', appSrc.indexOf('(face && Array.isArray(face.rows)) ? face.rows : null') >= 0);
ok('H4 文件从宿主沙盒取（不另建文件表）', appSrc.indexOf('subsystems.vfs') >= 0 && appSrc.indexOf('listFiles(d)') >= 0);
ok('H5 只收四个目录（VFS 闭集）', appSrc.indexOf("'/Documents'") >= 0 && appSrc.indexOf("'/Audio'") >= 0);
ok('H6 大小走 numOrNull（不裸 Number）', appSrc.indexOf('numOrNull(n.sizeBytes)') >= 0);
ok('H7 历史读宿主内核那份', appSrc.indexOf('eng.searchHistory') >= 0);
ok('H8 清历史真清并报清掉几条', appSrc.indexOf('eng.searchHistory.length = 0') >= 0 && appSrc.indexOf('removed: before') >= 0);
ok('H9 `_spotlight` 优先复用宿主内核（否则重开即空历史）', appSrc.indexOf('subsystems && window.VirtualPhone.subsystems.spotlight') >= 0);

/* ---- I. 视图接线 ---- */
ok('I1 视图有命中范围段', viewSrc.indexOf('_scopeBoard()') >= 0);
ok('I2 渲染链真的调它', viewSrc.indexOf('${this._scopeBoard()}') >= 0);
near(viewSrc, '${this._spotlightHtml()}', '${this._scopeBoard()}', 'I3 排在全局检索块之后（先结果再解读）');
ok('I4 历史 chips 与清空按钮都在 DOM 里', viewSrc.indexOf('data-hist="') >= 0 && viewSrc.indexOf('data-hist-clear') >= 0);
ok('I5 点历史会重跑搜索（不是只改显示）', viewSrc.indexOf('this._keyword = q;') >= 0 && viewSrc.indexOf('this._paint()') >= 0);
ok('I6 六档数据全问 App 出口', viewSrc.indexOf('app.scopeApps(') >= 0 && viewSrc.indexOf('app.scopeContacts(') >= 0 && viewSrc.indexOf('app.scopeMessages(') >= 0 && viewSrc.indexOf('app.scopeFiles(') >= 0 && viewSrc.indexOf('app.scopeHistory(') >= 0 && viewSrc.indexOf('app.scopeJump(') >= 0);
ok('I7 视图不 import 本包的面（不写第二份判据）', viewSrc.indexOf('search-scope-face') < 0);
ok('I8 消息档的限制说明会真的显示出来', viewSrc.indexOf('m.limitNote') >= 0);

console.log('---');
console.log('pass ' + pass + ' / fail ' + fail);
process.exitCode = fail === 0 ? 0 : 1;
