/**
 * tests/apps-wechat-clipboard.test.mjs — [R28-EO8] 剪贴板：历史 / 置顶 / 敏感 / 隐私 / 清空 / 跨 App
 *
 * 【这一包要证明什么】内核那六个出口真的成立（不是只有定义），而且**接线是真的**：
 *   ① wechat 侧的读旧账 / 写新账真的走内核那六个函数（不是自己又判一遍）；
 *   ② 全仓写 `rp22_clipboard` 的地方**只有一处**（多一处就多一条能漂的分支）；
 *   ③ 「跨 App」在修前是**不成立**的 —— 旧门控只判「有没有东西」，从不比 srcApp 与 targetApp。
 *      本测试用「同源 / 异源」两跑把这件事钉死。
 *
 * 【口径】内核是纯函数，本测试把 storage 换成 Map 夹具（写入被记流水），
 *   于是「读了什么 / 写了什么」都能逐条对账，不依赖任何宿主。
 */
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FACE_REL = 'config/cross-app-clipboard.js';
const APP_REL = 'apps/wechat/wechat-app.js';
const VIEW_REL = 'apps/wechat/chat-view.js';

let pass = 0;
const fails = [];
function ok(name, fn) {
    try { fn(); pass += 1; } catch (e) { fails.push(name + ' :: ' + (e && e.message ? e.message : String(e))); }
}
function read(rel) { return readFileSync(path.join(ROOT, rel), 'utf8'); }

globalThis.window = globalThis.window || {};

const C = await import(pathToFileURL(path.join(ROOT, FACE_REL)).href);
const { WechatApp } = await import(pathToFileURL(path.join(ROOT, APP_REL)).href);

/* 造一个只有 storage / phoneShell 的假 App：方法体是真的，宿主是假的。 */
function fakeApp(seed) {
    const store = new Map();
    const writes = [];
    if (seed) for (const k of Object.keys(seed)) store.set(k, seed[k]);
    const app = Object.create(WechatApp.prototype);
    app.storage = {
        get(k) { return store.has(k) ? store.get(k) : undefined; },
        set(k, v) { store.set(k, v); writes.push(k); },
    };
    app.phoneShell = { showNotification() {} };
    app._store = store;
    app._writes = writes;
    return app;
}
const NOW = 1800000000000;

/* ── A. 存储三态与旧单槽迁移 ───────────────────────────────────────────── */
ok('A1 键不存在 = empty（「没用过」）', () => {
    const n = C.normalizeClipStore(null);
    assert.equal(n.state, 'empty');
    assert.deepEqual(n.entries, []);
    assert.equal(n.migrated, false);
});
ok('A2 不是对象 = unreadable（「坏了」，不是「没用过」）', () => {
    assert.equal(C.normalizeClipStore('junk').state, 'unreadable');
    assert.equal(C.normalizeClipStore([1, 2]).state, 'unreadable');
    assert.notEqual(C.normalizeClipStore('junk').state, C.normalizeClipStore(null).state);
});
ok('A3 旧单槽 {text,at,srcApp} 当场迁成一条历史', () => {
    const n = C.normalizeClipStore({ text: '旧的一笔', at: 100, srcApp: 'prompt-editor' });
    assert.equal(n.state, 'ok');
    assert.equal(n.migrated, true);
    assert.equal(n.entries.length, 1);
    assert.equal(n.entries[0].text, '旧的一笔');
    assert.equal(n.entries[0].srcApp, 'prompt-editor');
});
ok('A4 历史里全是坏条目 = empty（一条可用的都没有），dropped 记账', () => {
    const n = C.normalizeClipStore({ entries: [{ text: '' }, null, { at: 1 }] });
    assert.equal(n.state, 'empty');
    assert.equal(n.dropped, 3);
});

/* ── B. 压入：去重 / 上限 / 置顶不被挤 ─────────────────────────────────── */
ok('B1 同文本同源不重复入库，只提到最前（replaced:true）', () => {
    let store = C.pushEntryOf(null, 'AAA', 'prompt-editor', NOW).store;
    store = C.pushEntryOf(store, 'BBB', 'prompt-editor', NOW + 1).store;
    const again = C.pushEntryOf(store, 'AAA', 'prompt-editor', NOW + 2);
    assert.equal(again.replaced, true);
    assert.equal(again.store.entries.length, 2);
    assert.equal(again.store.entries[0].text, 'AAA');
});
ok('B2 同文本**不同源**算两条（它是另一处的复制，不能互相覆盖）', () => {
    let store = C.pushEntryOf(null, 'SAME', 'prompt-editor', NOW).store;
    const two = C.pushEntryOf(store, 'SAME', 'chat-input', NOW + 1);
    assert.equal(two.replaced, false);
    assert.equal(two.store.entries.length, 2);
});
ok('B3 超过上限挤掉最旧的**未置顶**条目', () => {
    let store = { entries: [{ id: 'keep', text: '钉住的', at: NOW, srcApp: 'a', pinned: true }] };
    for (let i = 0; i < 20; i += 1) store = C.pushEntryOf(store, 'text-' + String(i), 'a', NOW + i).store;
    const norm = C.normalizeClipStore(store);
    assert.equal(norm.entries.length, C.CLIP_MAX_ENTRIES);
    assert.equal(norm.entries.some((e) => e.pinned && e.text === '钉住的'), true, '置顶的那条不许被挤掉');
});
ok('B4 空文本压入 = 不写（返回 ok:false，且不动账）', () => {
    const keep = C.pushEntryOf(null, 'x', 'a', NOW).store;
    const r = C.pushEntryOf(keep, '   ', 'a', NOW + 1);
    assert.equal(r.ok, false);
    assert.equal(r.store, keep);
});
ok('B5 压入的 line 会说真发生的事（重复 / 敏感 / 挤掉）', () => {
    const r = C.pushEntryOf(null, '123456', 'a', NOW);
    assert.equal(r.line.indexOf('敏感') >= 0, true);
});

/* ── C. 历史读数：三种 face 与打码预览 ────────────────────────────────── */
ok('C1 新压入的是 fresh', () => {
    const store = C.pushEntryOf(null, 'hello', 'a', NOW).store;
    const h = C.historyOf(store, NOW + 1000);
    assert.equal(h.rows[0].face, 'fresh');
    assert.equal(h.total, 1);
});
ok('C2 过了窗口是 expired（窗口外的那条不许再说「能粘」）', () => {
    const store = C.pushEntryOf(null, 'hello', 'a', NOW).store;
    const h = C.historyOf(store, NOW + C.CLIPBOARD_LIMITS.ttlMs + 1);
    assert.equal(h.rows[0].face, 'expired');
});
ok('C3 置顶的那条 face 是 pinned（不是 expired），窗口对它不生效', () => {
    let store = C.pushEntryOf(null, 'pinned-one', 'a', NOW).store;
    store = C.pinOf(store, C.normalizeClipStore(store).entries[0].id, true, NOW).store;
    const h = C.historyOf(store, NOW + C.CLIPBOARD_LIMITS.ttlMs * 10);
    assert.equal(h.rows[0].face, 'pinned');
});
ok('C4 敏感条目的 preview 是打码后的样子（原文不出内核门）', () => {
    const store = C.pushEntryOf(null, '4111111111111111', 'a', NOW).store;
    const row = C.historyOf(store, NOW).rows[0];
    assert.equal(row.sensitive, true);
    assert.notEqual(row.preview, '4111111111111111');
    assert.equal(row.preview.indexOf('1') === 0 || row.preview.indexOf('1') > 0, true);
});
ok('C5 读不出（unreadable）与空（empty）给不同的 line，不许塌成一句', () => {
    const bad = C.historyOf('junk', NOW);
    const empty = C.historyOf(null, NOW);
    assert.equal(bad.state, 'unreadable');
    assert.equal(empty.state, 'empty');
    assert.notEqual(bad.line, empty.line);
});

/* ── D. 敏感与隐私 ───────────────────────────────────────────────────── */
ok('D1 纯数字 4 到 8 位判验证码', () => {
    assert.equal(C.sensitiveOf('123456').kind, 'otp');
    assert.equal(C.sensitiveOf('123').sensitive, false);
});
ok('D2 纯数字 16 到 19 位判银行卡', () => {
    assert.equal(C.sensitiveOf('4111111111111111').kind, 'bank');
});
ok('D3 18 位且前 17 位数字判证件号', () => {
    assert.equal(C.sensitiveOf('110101199003071234').kind, 'id');
});
ok('D4 出现密码 / 令牌字样也判敏感（形状判不了时靠字样兜底）', () => {
    assert.equal(C.sensitiveOf('password=abc123').kind, 'password');
    assert.equal(C.sensitiveOf('Authorization: bearer abc').kind, 'token');
});
ok('D5 打码留首尾各一字，短于 4 位全遮', () => {
    assert.equal(C.privacyOf('ABCDEFG', { mask: true }).text, 'A*****G');
    assert.equal(C.privacyOf('abc', { mask: true }).text, '***');
});
ok('D6 不敏感的原文不打码（打码不是无条件下手）', () => {
    const p = C.privacyOf('今天天气不错', {});
    assert.equal(p.masked, false);
    assert.equal(p.text, '今天天气不错');
});

/* ── E. 清空三档 ─────────────────────────────────────────────────────── */
ok('E1 全清：一条不留', () => {
    let store = C.pushEntryOf(null, 'a1', 'x', NOW).store;
    store = C.pushEntryOf(store, 'a2', 'x', NOW + 1).store;
    const r = C.clearOf(store, 'all', NOW);
    assert.equal(r.ok, true);
    assert.equal(C.normalizeClipStore(r.store).entries.length, 0);
});
ok('E2 清未置顶：置顶的留着（否则置顶没意义）', () => {
    let store = C.pushEntryOf(null, 'p', 'x', NOW).store;
    store = C.pinOf(store, C.normalizeClipStore(store).entries[0].id, true, NOW).store;
    store = C.pushEntryOf(store, 'u', 'x', NOW + 1).store;
    const r = C.clearOf(store, 'unpinned', NOW);
    assert.equal(r.ok, true);
    const left = C.normalizeClipStore(r.store).entries;
    assert.equal(left.length, 1);
    assert.equal(left[0].pinned, true);
});
ok('E3 单条清空按 id 删（置顶的也删得掉，这是用户手指定的一条）', () => {
    let store = C.pushEntryOf(null, 'only', 'x', NOW).store;
    const id = C.normalizeClipStore(store).entries[0].id;
    store = C.pinOf(store, id, true, NOW).store;
    const r = C.clearOneOf(store, id);
    assert.equal(r.ok, true);
    assert.equal(C.normalizeClipStore(r.store).entries.length, 0);
});
ok('E4 档位拼错 = ok:false（不兜底成 all，「我不认识」不能当成「全清」）', () => {
    const r = C.clearOf(null, 'everything', NOW);
    assert.equal(r.ok, false);
});

/* ── F. 跨 App 门控：修前那一格是空的，这里逐条钉死 ───────────────────── */
function seeded(text, srcApp, at) {
    return C.pushEntryOf(null, text, srcApp, at === undefined ? NOW : at).store;
}
ok('F1 没东西 = empty', () => {
    assert.equal(C.pasteGateOf(null, 'chat-input', NOW).face, 'empty');
});
ok('F2 读不出 = unreadable（与 empty 不同形）', () => {
    assert.equal(C.pasteGateOf('junk', 'chat-input', NOW).face, 'unreadable');
});
ok('F3 不知道粘到哪 = no-target', () => {
    assert.equal(C.pasteGateOf(seeded('x', 'a'), '', NOW).face, 'no-target');
});
ok('F4 同源 = own-ok，并明说「这不算跨 App」', () => {
    const g = C.pasteGateOf(seeded('x', 'chat-input'), 'chat-input', NOW);
    assert.equal(g.ok, true);
    assert.equal(g.face, 'own-ok');
    assert.equal(g.sameApp, true);
    assert.equal(g.line.indexOf('不算跨 App') >= 0, true);
});
ok('F5 异源 = foreign-ok（**这就是修前不成立的那一格**：旧门控只判「有没有东西」）', () => {
    const g = C.pasteGateOf(seeded('x', 'prompt-editor'), 'chat-input', NOW);
    assert.equal(g.ok, true);
    assert.equal(g.face, 'foreign-ok');
    assert.equal(g.sameApp, false);
    assert.equal(g.line.indexOf('prompt-editor') >= 0, true, '要说出来自哪个入口');
});
ok('F6 敏感且没放行 = sensitive-locked，给打码值而不是原文', () => {
    const g = C.pasteGateOf(seeded('4111111111111111', 'prompt-editor'), 'chat-input', NOW);
    assert.equal(g.ok, false);
    assert.equal(g.face, 'sensitive-locked');
    assert.equal(String(g.masked || '').indexOf('4111111111111111') < 0, true);
});
ok('F7 过期 = expired（窗口过了不许粘）', () => {
    const g = C.pasteGateOf(seeded('x', 'a', NOW), 'b', NOW + C.CLIPBOARD_LIMITS.ttlMs + 1);
    assert.equal(g.ok, false);
    assert.equal(g.face, 'expired');
});
ok('F8 置顶的那条照样受敏感门控管（置顶不是「放行开关」）', () => {
    let store = seeded('password=x', 'prompt-editor');
    store = C.pinOf(store, C.normalizeClipStore(store).entries[0].id, true, NOW).store;
    const g = C.pasteGateOf(store, 'chat-input', NOW);
    assert.equal(g.ok, false);
    assert.equal(g.face, 'sensitive-locked');
});
ok('F9 旧三件不回归：canPaste 明说它不判跨 App，且签名与行为照旧', () => {
    const st = C.clipboardState({ text: 'x', at: NOW, srcApp: 'a' }, NOW);
    assert.equal(st.face, 'fresh');
    const cp = C.canPaste(st, 'b');
    assert.equal(cp.ok, true, '旧件本来就不比 srcApp，这里如实保留（真门控在 pasteGateOf）');
    assert.equal(C.canPaste({ face: 'empty' }, 'b').ok, false);
    assert.equal(C.clipboardNote({ face: 'expired' }).indexOf('过期') >= 0, true);
    assert.equal(C.CLIPBOARD_LIMITS.maxChars, 4000);
});

/* ── G. App 出口：六件事都从公开口走，且写盘只落在那一把键上 ──────────── */
ok('G1 六个出口都在 App 上（不是只在内核里躺着）', () => {
    const app = fakeApp();
    for (const m of ['r22ClipHistory', 'r22ClipPin', 'r22ClipClear', 'r22ClipDelete', 'r22ClipPasteGate', '_r22StageClipboard']) {
        assert.equal(typeof app[m], 'function', m + ' 缺失');
    }
});
ok('G2 暂存真的进历史：连复制两段，两段都在（旧实现会踩掉上一段）', () => {
    const app = fakeApp();
    app._r22StageClipboard('第一段', 'prompt-editor');
    const st = app._r22StageClipboard('第二段', 'prompt-editor');
    const h = app.r22ClipHistory();
    assert.equal(h.total, 2);
    assert.equal(h.rows[0].text, '第二段');
    assert.equal(st.count, 2);
});
ok('G3 置顶，再清未置顶，置顶那条还在', () => {
    const app = fakeApp();
    app._r22StageClipboard('要留的', 'prompt-editor');
    const id = app.r22ClipHistory().rows[0].id;
    assert.equal(app.r22ClipPin(id, true).ok, true);
    app._r22StageClipboard('可清的', 'prompt-editor');
    const res = app.r22ClipClear('unpinned');
    assert.equal(res.ok, true);
    const left = app.r22ClipHistory();
    assert.equal(left.total, 1);
    assert.equal(left.rows[0].pinned, true);
});
ok('G4 单条删除与全清都真的落到账上', () => {
    const app = fakeApp();
    app._r22StageClipboard('a', 'x');
    app._r22StageClipboard('b', 'x');
    assert.equal(app.r22ClipDelete(app.r22ClipHistory().rows[0].id).ok, true);
    assert.equal(app.r22ClipHistory().total, 1);
    assert.equal(app.r22ClipClear('all').ok, true);
    assert.equal(app.r22ClipHistory().total, 0);
});
ok('G5 门控走 App 出口时，同源与异源分得开（这是「真跨 App」的验收点）', () => {
    const app = fakeApp();
    app._r22StageClipboard('一段话', 'prompt-editor');
    assert.equal(app.r22ClipPasteGate('prompt-editor').face, 'own-ok');
    assert.equal(app.r22ClipPasteGate('chat-input').face, 'foreign-ok');
});
ok('G6 敏感内容在同源时也不放行（敏感锁先于同源判断）', () => {
    const app = fakeApp();
    app._r22StageClipboard('123456', 'prompt-editor');
    assert.equal(app.r22ClipPasteGate('prompt-editor').face, 'sensitive-locked');
});
ok('G7 整个流水下来只写了一把键（多一把就多一条能漂的账）', () => {
    const app = fakeApp();
    app._r22StageClipboard('a', 'x');
    app.r22ClipPin(app.r22ClipHistory().rows[0].id, true);
    app.r22ClipDelete(app.r22ClipHistory().rows[0].id);
    app.r22ClipClear('all');
    assert.equal(app._writes.length > 0, true);
    for (const k of app._writes) assert.equal(k, 'rp22_clipboard');
});
ok('G8 旧镜像形状还在（face / text 两个字段诊断面在读，但 text 是打码后的）', () => {
    const app = fakeApp();
    const st = app._r22StageClipboard('4111111111111111', 'prompt-editor');
    assert.equal(st.face, 'fresh');
    assert.equal(String(st.text).indexOf('4111111111111111') < 0, true);
    assert.equal(st.sensitive, true);
});
ok('G9 读不出时历史如实说读不出（不是装作空）', () => {
    const app = fakeApp({ rp22_clipboard: 'junk' });
    const h = app.r22ClipHistory();
    assert.equal(h.state, 'unreadable');
    assert.equal(app.r22ClipPasteGate('chat-input').face, 'unreadable');
});

/* ── H. 接线与同源：不许有第二份判据 / 第二个写点 ──────────────────────── */
ok('H1 全仓写 rp22_clipboard 的语句只有一处（就是 _r28ClipWrite）', () => {
    const src = read(APP_REL);
    const hits = src.split("storage?.set?.('rp22_clipboard'").length - 1;
    assert.equal(hits, 1, 'App 里出现 ' + String(hits) + ' 处写盘');
});
ok('H2 App 侧不自己判敏感（判据只有内核一份）', () => {
    const src = read(APP_REL);
    assert.equal(src.indexOf('isAllDigits') < 0, true);
    assert.equal(/kind:\s*'otp'/.test(src), false);
    assert.equal(src.indexOf('CLIP_SENSITIVE_KINDS') < 0, true);
});
ok('H3 App 真的调内核那六个函数（不是同名自实现）', () => {
    const src = read(APP_REL);
    for (const sym of ['_r28ClipPush(', '_r28ClipHistory(', '_r28ClipPin(', '_r28ClipClear(', '_r28ClipOne(', '_r28ClipGate(']) {
        assert.equal(src.indexOf(sym) >= 0, true, sym + ' 没被调用');
    }
});
ok('H4 视图有真调用点：粘贴按钮叫门控，门控不通过就一个字不塞', () => {
    /* [R29-WX1] 本段在 R29-WX1 被从 bindEvents 体内切进 apps/wechat/chat-input-bind.js
     *   —— 它带 3 个嵌套 return，是 R23-O2 探针会认成 READY 候选的形态，候选就得切薄层。
     *   判据口径不变（视图层必须真有调用点、真叫门控、真按 gate.ok 决定塞不塞），
     *   只是搜索面从「chat-view.js 单文件」改成「视图层 + 它切出的薄层」，并补一条
     *   「薄层确实被视图层调用」——否则调用点搬出去就变成没人调的孤儿，那比红更糟。 */
    const view = read(VIEW_REL);
    const slice = read('apps/wechat/chat-input-bind.js');
    const stages = [view, slice];
    const at = (needle) => stages.some((s) => s.indexOf(needle) >= 0);
    assert.equal(at('clip-paste-btn'), true);
    assert.equal(at('r22ClipPasteGate('), true);
    assert.equal(at('gate.ok !== true'), true);
    /* 门控不过就一个字都不塞：那段 return 必须在同一处、且出现在写 input.value 之前 */
    const src = stages.find((s) => s.indexOf('gate.ok !== true') >= 0);
    assert.equal(
        src.indexOf('gate.ok !== true') < src.indexOf("input.value = cur.slice(0, at)"),
        true,
        '门控没通过却先塞了字'
    );
    /* 薄层必须真挂在 bindEvents 里：搬出去不等于可以没人调 */
    assert.equal(view.indexOf('bindClipboardAndQuickReplyToggle.call(this, query)') >= 0, true);
});
ok('H5 视图不 import 门控内核（判必须留在 App/内核，不在视图里再判一次）', () => {
    const src = read(VIEW_REL);
    assert.equal(src.indexOf('pasteGateOf') < 0, true);
    assert.equal(src.indexOf('sensitiveOf') < 0, true);
});
ok('H6 提示词编辑页挂了历史薄面（历史/置顶/删除/清空四件在界面上有落点）', () => {
    const src = read(APP_REL);
    for (const s of ['r28clip-history', 'data-r28clip-pin', 'data-r28clip-del', 'r28clip-clear-unpinned', 'r28clip-clear-all']) {
        assert.equal(src.indexOf(s) >= 0, true, s + ' 没挂上');
    }
});
ok('H7 内核自检仍全绿（43 条，一条都没红）', () => {
    const r = C.clipboardSelfCheck();
    assert.equal(r.ok, true);
    assert.deepEqual(r.bad, []);
});
ok('H8 既有登记没被改坏：r22_product_wiring 与 index.js 仍认 clipboardSelfCheck', () => {
    assert.equal(read('tests/r22_product_wiring.test.mjs').indexOf("['cross-app-clipboard.js','clipboardSelfCheck']") >= 0, true);
    assert.equal(read('index.js').indexOf('clipboardSelfCheck]') >= 0, true);
});
ok('H9 旧五件仍在 exports 上（旧调用点不许因为这一包断掉）', () => {
    for (const k of ['CLIPBOARD_LIMITS', 'clipboardState', 'canPaste', 'clipboardNote', 'clipboardSelfCheck']) {
        assert.notEqual(C[k], undefined, k + ' 不见了');
    }
});
ok('H10 apps/ 与 config/ 里没有第二个文件写这把键', () => {
    const hits = [];
    const walk = (dir) => {
        for (const name of readdirSync(dir)) {
            const full = path.join(dir, name);
            const st = statSync(full);
            if (st.isDirectory()) { walk(full); continue; }
            if (!name.endsWith('.js')) continue;
            const src = readFileSync(full, 'utf8');
            if (src.indexOf("set?.('rp22_clipboard'") >= 0 || src.indexOf('set("rp22_clipboard"') >= 0) {
                hits.push(path.relative(ROOT, full));
            }
        }
    };
    walk(path.join(ROOT, 'apps'));
    walk(path.join(ROOT, 'config'));
    assert.deepEqual(hits, [APP_REL], '写这把键的文件不止一个：' + hits.join(', '));
});

if (fails.length) {
    console.log('FAIL ' + String(fails.length) + ' / PASS ' + String(pass));
    for (const f of fails) console.log('  - ' + f);
    process.exit(1);
}
console.log('PASS ' + String(pass) + ' / FAIL 0');
