/**
 * apps/search/search-scope-face.js — R28-EO6 全局搜索的六个「命中范围」口径
 *
 * 【这一包要治的缺陷】全局搜索已经能搜到东西（Spotlight 四域 + 二十多个旧源），
 *   但「搜到了什么、在哪一档、能不能落到那一条」全靠面板自己说：
 *   · **文件根本搜不到**：`config/virtual-file-system.js` 有 listFiles / readFile，
 *     全仓唯一消费者是 subsystem-orchestrator（只装配），**没有任何搜索入口** ——
 *     沙盒里放进去的文件，用户搜名字搜不出来，只能一层层点进去找；
 *   · **搜索历史只记不显**：`SpotlightUniversalSearch._recordHistory` 每次搜索都记一笔，
 *     但 `apps/search/*` 里对 `searchHistory` 零消费 —— 用户搜过什么既看不到也清不掉；
 *   · 「应用 / 联系人 / 会话」三档命中的**说法**只活在面板私有分支里：
 *     搜到 3 个应用与搜到 3 个联系人在界面上长得一样，而它们点下去的去处完全不同。
 *
 * 【本面真做的六件事（全部复用既有真源，不写第二套）】
 *   ① 应用：从命中行里按 domain=SETTINGS 挑出来，报「几个应用、能不能开」；
 *   ② 联系人：按 domain=CONTACTS 挑，说清「按名字命中」；
 *   ③ 消息：按 domain=WECHAT 挑，并**如实写明只索引会话名与最后一条**；
 *   ④ 文件：对沙盒文件清单按名字 / 路径做包含匹配，给条数与总大小（不读正文）；
 *   ⑤ 历史：去重保序 + 上限截断 + 「空 / 读不到」不同形；
 *   ⑥ 跳转：直接叫 `spotlight-face-bridge@spotlightJumpFace`，本面只把三档折成一句话。
 *
 * 【六条纪律】
 *   D1 范围不自己猜（domain 照 spotlight 给的，FILES 是本面自有的「非域范围」）／
 *   D2 空与读不到不同形／D3 没关键词不猜（文件档返回 no-query）／
 *   D4 只算不写（不读 storage、不取墙钟、不碰 DOM、不读文件正文）／
 *   D5 跳转口径不重写（复用 spotlightJumpFace）／D6 不新开搜索机制（文件搜索走平面清单匹配）。
 *
 * 【诚实边界】
 *   · 本面不拉数据：rows / files / list 全由 App 侧注入；读不到就报「读不到」。
 *   · WECHAT 域只索引会话名与最后一条消息——搜不到更早的正文，这不是本面的缺陷，
 *     是那个域的真形态，本面把它写在读数里而不是默默换一句话。
 *   · 文件档不读正文（读正文要 I/O 且可能很贵），只按名字与路径比。
 */
import { numOrNull } from '../../config/num-gate.js';
import { spotlightJumpFace } from '../../config/spotlight-face-bridge.js';
/** 三个话题范围到 spotlight 域的映射（域枚举在 spotlight-universal-search 里冻结，本面不新增）。 */
export const SCOPE_DOMAINS = Object.freeze({
    apps: 'SETTINGS',
    contacts: 'CONTACTS',
    messages: 'WECHAT'
});
/** 搜索历史上限：与 `SpotlightUniversalSearch` 的 maxHistory 默认值一致。 */
export const HISTORY_CAP = 20;
/** 文件命中的大小单位（只影响显示，不影响判定）。 */
export const SIZE_UNITS = Object.freeze(['B', 'KB', 'MB', 'GB']);
export const SCOPE_TEXT = Object.freeze({
    unreadable: '搜索结果读不到（不等于「没搜到」）',
    filesUnreadable: '沙盒文件清单读不到（不等于「沙盒是空的」）',
    historyUnreadable: '搜索历史读不到（不等于「没搜过」）',
    noQuery: '还没输入关键词：文件这一档不猜你要哪个'
});
function textOf(v) { return typeof v === 'string' ? v.trim() : ''; }
function isPlainObject(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
function rowsOf(input) {
    const src = isPlainObject(input) ? input : {};
    return Array.isArray(src.rows) ? src.rows : null;
}
/** 命中行只保留四处读数：标题 / 去处 / 摘要 / 能不能开（多抄一层就是两份口径）。 */
function pickRows(list, domain) {
    const out = [];
    for (const r of list) {
        if (!r || typeof r !== 'object') continue;
        if (String(r.domain || '') !== domain) continue;
        out.push({
            title: textOf(r.title) || '（未命名）',
            appId: textOf(r.appId),
            snippet: textOf(r.snippet).slice(0, 60),
            canOpen: textOf(r.appId) !== ''
        });
    }
    return out;
}
function sizeText(b) {
    const n = numOrNull(b);
    if (n === null) return '大小未知';
    const v = Math.max(0, n);
    if (v < 1024) return v + ' B';
    if (v < 1024 * 1024) return (v / 1024).toFixed(1) + ' KB';
    if (v < 1024 * 1024 * 1024) return (v / 1024 / 1024).toFixed(1) + ' MB';
    return (v / 1024 / 1024 / 1024).toFixed(2) + ' GB';
}
/**
 * ① 应用：`input` = `{rows}`。只挑 domain=SETTINGS 的命中（其余域归别的档）。
 */
export function appsOf(input) {
    const list = rowsOf(input);
    if (list === null) return { ok: false, state: 'unreadable', count: 0, rows: [], line: SCOPE_TEXT.unreadable };
    const hits = pickRows(list, SCOPE_DOMAINS.apps);
    if (!hits.length) return { ok: true, state: 'none', count: 0, rows: [], line: '这次没有搜到应用（应用名或包名都没命中）' };
    const openable = hits.filter(function (h) { return h.canOpen; }).length;
    return {
        ok: true, state: 'ok', count: hits.length, rows: hits,
        line: '搜到 ' + hits.length + ' 个应用' + (openable === hits.length ? '，点一下直接开' : '，其中 ' + openable + ' 个有去处')
    };
}
/**
 * ② 联系人：`input` = `{rows}`。只挑 domain=CONTACTS。
 */
export function contactsOf(input) {
    const list = rowsOf(input);
    if (list === null) return { ok: false, state: 'unreadable', count: 0, rows: [], line: SCOPE_TEXT.unreadable };
    const hits = pickRows(list, SCOPE_DOMAINS.contacts);
    if (!hits.length) return { ok: true, state: 'none', count: 0, rows: [], line: '没有联系人命中（只按名字与备注比）' };
    const names = hits.slice(0, 5).map(function (h) { return h.title; });
    return {
        ok: true, state: 'ok', count: hits.length, rows: hits,
        line: '命中 ' + hits.length + ' 位联系人（' + names.join(' / ') + (hits.length > 5 ? ' 等' : '') + '）'
    };
}
/**
 * ③ 消息：`input` = `{rows}`。只挑 domain=WECHAT；**如实写明这个域只索引会话名与最后一条**。
 */
export function messagesOf(input) {
    const list = rowsOf(input);
    if (list === null) return { ok: false, state: 'unreadable', count: 0, rows: [], line: SCOPE_TEXT.unreadable, limitNote: '' };
    const hits = pickRows(list, SCOPE_DOMAINS.messages);
    const limitNote = '这个域只索引会话名与最后一条消息，更早的正文搜不到';
    if (!hits.length) return { ok: true, state: 'none', count: 0, rows: [], line: '没有会话命中（只到会话级）', limitNote: limitNote };
    return {
        ok: true, state: 'ok', count: hits.length, rows: hits,
        line: '命中 ' + hits.length + ' 个会话', limitNote: limitNote
    };
}
/**
 * ④ 文件：`input` = `{files, query}`。`files` 是平面清单 `[{name, path, dir, bytes}]`。
 *   不读正文，只比名字与路径；没关键词时给 no-query 而不是把所有文件倒出来。
 */
export function filesOf(input) {
    const src = isPlainObject(input) ? input : {};
    const files = src.files;
    if (!Array.isArray(files)) {
        return { ok: false, state: 'unreadable', count: 0, hits: [], totalBytes: 0, line: SCOPE_TEXT.filesUnreadable };
    }
    const q = textOf(src.query);
    if (!q) return { ok: true, state: 'no-query', count: 0, hits: [], totalBytes: 0, line: SCOPE_TEXT.noQuery };
    const needle = q.toLowerCase();
    const hits = [];
    let bytes = 0;
    for (const f of files) {
        if (!f || typeof f !== 'object') continue;
        const name = textOf(f.name);
        const path = textOf(f.path);
        if (!name && !path) continue;
        if (name.toLowerCase().indexOf(needle) < 0 && path.toLowerCase().indexOf(needle) < 0) continue;
        const b = numOrNull(f.bytes);
        if (b !== null) bytes += Math.max(0, b);
        hits.push({
            name: name || path, path: path, dir: textOf(f.dir),
            bytes: b, sizeText: sizeText(b), canOpen: path !== ''
        });
    }
    if (!hits.length) {
        return { ok: true, state: 'none', count: 0, hits: [], totalBytes: 0, line: '沙盒里没有名字带「' + q + '」的文件' };
    }
    return {
        ok: true, state: 'ok', count: hits.length, hits: hits, totalBytes: bytes,
        line: '命中 ' + hits.length + ' 个文件（共 ' + sizeText(bytes) + '）'
    };
}
/**
 * ⑤ 历史：`input` = `{list, cap}`。去重保序 + 上限截断；空与读不到不同形。
 */
export function historyOf(input) {
    const src = isPlainObject(input) ? input : {};
    const list = src.list;
    if (!Array.isArray(list)) {
        return { ok: false, state: 'unreadable', items: [], dropped: 0, line: SCOPE_TEXT.historyUnreadable };
    }
    const cap = numOrNull(src.cap);
    const limit = cap === null ? HISTORY_CAP : Math.max(1, Math.min(HISTORY_CAP * 5, Math.floor(cap)));
    const items = [];
    let dropped = 0;
    for (const raw of list) {
        const q = textOf(raw);
        if (!q) { dropped += 1; continue; }
        if (items.indexOf(q) >= 0) { dropped += 1; continue; }
        if (items.length >= limit) { dropped += 1; continue; }
        items.push(q);
    }
    if (!items.length) {
        return { ok: true, state: 'empty', items: [], dropped: dropped, line: '还没搜过什么（搜过之后这里会有记录）' };
    }
    return {
        ok: true, state: 'ok', items: items, dropped: dropped,
        line: '最近搜过 ' + items.length + ' 个词' + (dropped ? '（另有 ' + dropped + ' 条重复或超出上限）' : '')
    };
}
/**
 * ⑥ 跳转：`input` = `{rows}`。三档折成一句：能落到那一条 / 只能开 App / 打不开。
 */
export function jumpOf(input) {
    const list = rowsOf(input);
    const face = spotlightJumpFace(list);
    if (face.absent) {
        return { ok: false, state: 'unreadable', total: 0, locatable: 0, appOnly: 0, dead: 0, line: face.note };
    }
    const total = face.total;
    const locatable = face.locatable.length;
    const appOnly = face.appOnly.length;
    const dead = face.dead.length;
    const state = total === 0 ? 'empty' : (dead > 0 ? 'partial' : (appOnly > 0 ? 'app-only' : 'ok'));
    return { ok: dead === 0, state: state, total: total, locatable: locatable, appOnly: appOnly, dead: dead, line: face.note };
}
/**
 * 本面自检：六档各走正负两向；读不到 / 空 / 没关键词三种「不是成功」必须各有各的形。
 */
export function searchScopeSelfCheck() {
    const bad = [];
    const want = function (name, cond) { if (!cond) bad.push(name); };
    const rows = [
        { domain: 'SETTINGS', title: '微信', appId: 'wechat', snippet: 'wechat' },
        { domain: 'SETTINGS', title: '备份台', appId: 'backupdesk', snippet: 'backupdesk' },
        { domain: 'CONTACTS', title: '张三', appId: 'phone', snippet: '通话联系人' },
        { domain: 'WECHAT', title: '和李四', appId: 'wechat', snippet: '明天见' },
        { domain: 'DIARY', title: '1601', appId: 'diary', snippet: '今天天气' }
    ];
    /* 1 应用：只挑 SETTINGS；读不到与没命中不同形。 */
    const a = appsOf({ rows: rows });
    want('a-count', a.count === 2 && a.rows.length === 2);
    want('a-openable', a.rows[0].canOpen === true && a.line.indexOf('直接开') >= 0);
    want('a-none', appsOf({ rows: [{ domain: 'DIARY', title: 'x', appId: 'diary' }] }).state === 'none');
    want('a-unreadable', appsOf({}).state === 'unreadable' && appsOf({}).line.indexOf('不等') >= 0);
    /* 2 联系人 */
    const c = contactsOf({ rows: rows });
    want('c-count', c.count === 1 && c.rows[0].title === '张三');
    want('c-none', contactsOf({ rows: [] }).state === 'none');
    want('c-unreadable', contactsOf({ rows: null }).state === 'unreadable');
    /* 3 消息：必须附带「只到会话级」的说明。 */
    const m = messagesOf({ rows: rows });
    want('m-count', m.count === 1 && m.rows[0].title === '和李四');
    want('m-limit-note', m.limitNote.indexOf('更早的正文搜不到') >= 0);
    want('m-none', messagesOf({ rows: [{ domain: 'SETTINGS', title: 'x', appId: 'y' }] }).state === 'none');
    want('m-unreadable-no-note', messagesOf({ rows: 7 }).state === 'unreadable' && messagesOf({ rows: 7 }).limitNote === '');
    /* 4 文件：名字 / 路径都能命中；大小会汇总；没关键词不猜。 */
    const files = filesOf({ files: [
        { name: 'note.txt', path: '/Documents/note.txt', dir: '/Documents', bytes: 2048 },
        { name: 'note-big.txt', path: '/Downloads/note-big.txt', dir: '/Downloads', bytes: 1048576 },
        { name: 'a.png', path: '/Pictures/a.png', dir: '/Pictures', bytes: 500 }
    ], query: 'NOTE' });
    want('f-case-insensitive', files.count === 2);
    want('f-parallel-scan', files.hits.length === 2 && files.hits[0].sizeText === '2.0 KB');
    want('f-bytes-summed', files.totalBytes === 2048 + 1048576);
    want('f-no-query', filesOf({ files: [], query: '  ' }).state === 'no-query');
    want('f-empty-vs-unreadable', filesOf({ files: [], query: 'z' }).state === 'none' && filesOf({ files: null, query: 'z' }).state === 'unreadable');
    want('f-bytes-unknown', filesOf({ files: [{ name: 'x', path: '/Documents/x' }], query: 'x' }).hits[0].sizeText === '大小未知');
    /* 5 历史：去重保序 + 截断 + 空 / 读不到。 */
    const h = historyOf({ list: ['苹果', '苹果', '香蕉', '', '橘子'], cap: 2 });
    want('h-dedupe-order', h.items.length === 2 && h.items[0] === '苹果' && h.items[1] === '香蕉');
    want('h-dropped-counted', h.dropped === 3);
    want('h-default-cap', historyOf({ list: new Array(HISTORY_CAP + 5).fill('').map(function (_, i) { return 'q' + i; }) }).items.length === HISTORY_CAP);
    want('h-empty', historyOf({ list: [] }).state === 'empty');
    want('h-unreadable', historyOf({ list: 'x' }).state === 'unreadable');
    /* 6 跳转：有靶心 / 只有 App / 缺 App 三档。 */
    const j = jumpOf({ rows: [
        { title: 'a', appId: 'wechat', openDetail: { appId: 'wechat', ref: { kind: 'wechat-chat', id: 'c1' } } },
        { title: 'b', appId: 'diary', openDetail: { appId: 'diary' } },
        { title: 'c', openDetail: {} }
    ] });
    want('j-three-buckets', j.locatable === 1 && j.appOnly === 1 && j.dead === 1);
    want('j-partial-state', j.state === 'partial' && j.ok === false);
    want('j-app-only-state', jumpOf({ rows: [{ title: 'b', appId: 'diary', openDetail: { appId: 'diary' } }] }).state === 'app-only');
    want('j-empty', jumpOf({ rows: [] }).state === 'empty');
    want('j-unreadable', jumpOf({ rows: null }).state === 'unreadable');
    /* 纪律 */
    want('d-domains', SCOPE_DOMAINS.apps === 'SETTINGS' && SCOPE_DOMAINS.contacts === 'CONTACTS' && SCOPE_DOMAINS.messages === 'WECHAT');
    want('d-cap', HISTORY_CAP === 20);
    want('d-units', SIZE_UNITS.length === 4);
    return {
        ok: bad.length === 0, bad,
        sample: 'apps=' + a.count + ' contacts=' + c.count + ' msg=' + m.count + ' files=' + files.count + ' history=' + h.items.length + ' jump=' + j.state
    };
}
export default { appsOf, contactsOf, messagesOf, filesOf, historyOf, jumpOf, searchScopeSelfCheck };
