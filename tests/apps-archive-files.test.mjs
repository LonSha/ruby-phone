/**
 * tests/apps-archive-files.test.mjs — [R28-EO9] 文件管理器：沙盒 / 配额 / 投递 / 搜索 / 预览 / 回收站
 *
 * 【这一包要证明什么】六件事在**两层**都成立：
 *   ① 判据层（`config/file-manager-face.js`）：六件的边界各自钉住 ——
 *      「没有这一份」与「有但不给」、「读得到」与「删得掉」、「将满」与「满了」、
 *      「搜索没命中」与「还没搜」、「读不出回收站」与「回收站是空的」都不许塌成同一句话。
 *   ② 落账层（`config/virtual-file-system.js`）：真能写、真能查、真能删进回收站、真能恢复。
 *      这一层是本包的**关键交付**：改前 `deleteFile` 是硬删（删完就没），`shareToApp` 不判权限也不留回执。
 *   ③ 界面层（`apps/archive`）：文件页七个动作都从 App 公开出口走，且视图**不自己判**。
 *
 * 【口径】VFS 的 storage 换成 Map 夹具；Archive 的 shell 用最小桩（左栏一栏都不碰）。
 */
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FACE_REL = 'config/file-manager-face.js';
const VFS_REL = 'config/virtual-file-system.js';
const APP_REL = 'apps/archive/archive-app.js';
const VIEW_REL = 'apps/archive/archive-view.js';

let pass = 0;
const fails = [];
function ok(name, fn) {
    try { fn(); pass += 1; } catch (e) { fails.push(name + ' :: ' + (e && e.message ? e.message : String(e))); }
}
function read(rel) { return readFileSync(path.join(ROOT, rel), 'utf8'); }

globalThis.window = globalThis.window || {};

const F = await import(pathToFileURL(path.join(ROOT, FACE_REL)).href);
const { VirtualFileSystem } = await import(pathToFileURL(path.join(ROOT, VFS_REL)).href);

/* ── A. 路径与文本工具 ─────────────────────────────────────────────── */
ok('A1 路径归一：补前导斜杠、去尾斜杠', () => {
    assert.equal(F.normalizePath('Documents/a.txt'), '/Documents/a.txt');
    assert.equal(F.normalizePath('/Documents/'), '/Documents');
});
ok('A2 取目录：根下的文件给 /', () => {
    assert.equal(F.dirOf('/Documents/a.txt'), '/Documents');
    assert.equal(F.dirOf('/a.txt'), '/');
});
ok('A3 字节说人话：B / KB / MB 三档', () => {
    assert.equal(F.bytesText(10), '10 B');
    assert.equal(F.bytesText(2048), '2 KB');
    assert.equal(F.bytesText(10 * 1024 * 1024), '10 MB');
});

/* ── B. 沙盒五态 ──────────────────────────────────────────────────── */
const own = { path: '/Documents/a.txt', name: 'a.txt', isDirectory: false, mimeType: 'text/plain', sizeBytes: 10, appOwner: 'wechat', content: 'hello', isLocked: false };
ok('B1 属主读 = own', () => {
    const r = F.sandboxOf(own, 'wechat', 'read');
    assert.equal(r.ok, true);
    assert.equal(r.face, 'own');
});
ok('B2 别人的私有文件 = denied，且说出是谁的', () => {
    const r = F.sandboxOf(own, 'diary', 'read');
    assert.equal(r.ok, false);
    assert.equal(r.face, 'denied');
    assert.equal(r.line.indexOf('wechat') >= 0, true);
});
ok('B3 盘上没有 = missing（不是 denied：一个是「没有」，一个是「有但不给」）', () => {
    assert.equal(F.sandboxOf(null, 'wechat', 'read').face, 'missing');
});
ok('B4 锁着的连属主也不删', () => {
    const locked = Object.assign({}, own, { isLocked: true });
    assert.equal(F.sandboxOf(locked, 'wechat', 'delete').face, 'locked');
});
ok('B5 共享区读得到（face 是 shared，不是 own）', () => {
    const shared = { path: '/Downloads/x.pdf', name: 'x.pdf', isDirectory: false, mimeType: 'application/pdf', sizeBytes: 5, appOwner: 'browser' };
    assert.equal(F.sandboxOf(shared, 'wechat', 'read').face, 'shared');
});
ok('B6 共享区里别人的东西删不掉（能看 != 能毁）', () => {
    const shared = { path: '/Downloads/x.pdf', name: 'x.pdf', isDirectory: false, mimeType: 'application/pdf', sizeBytes: 5, appOwner: 'browser' };
    assert.equal(F.sandboxOf(shared, 'wechat', 'delete').ok, false);
});
ok('B7 目录不是文件：读写删都得落到具体文件', () => {
    assert.equal(F.sandboxOf({ path: '/Documents', isDirectory: true }, 'wechat', 'read').ok, false);
});
ok('B8 不认识的动作一律不放行（move 这种没登记过）', () => {
    assert.equal(F.sandboxOf(own, 'wechat', 'move').ok, false);
});

/* ── C. 配额 ─────────────────────────────────────────────────────── */
const files = [
    { path: '/Documents/a.txt', sizeBytes: 100, mimeType: 'text/plain' },
    { path: '/Documents/b.txt', sizeBytes: 200, mimeType: 'text/plain' },
    { path: '/Downloads/c.bin', sizeBytes: 300, mimeType: 'application/octet-stream' },
    { path: '/Documents', isDirectory: true, sizeBytes: 0 },
];
ok('C1 用量只算文件，不算目录', () => {
    const q = F.quotaOf(files, { maxBytes: 1000 });
    assert.equal(q.usedBytes, 600);
    assert.equal(q.files, 3);
    assert.equal(q.leftBytes, 400);
});
ok('C2 60% 是宽裕，不是将满', () => {
    assert.equal(F.quotaOf(files, { maxBytes: 1000 }).level, 'ok');
});
ok('C3 85% 才是将满（阈值 80% 不许当成 50%）', () => {
    assert.equal(F.quotaOf(files, { maxBytes: 700 }).level, 'warn');
});
ok('C4 到了上限 = full，剩余不许是负数', () => {
    const q = F.quotaOf(files, { maxBytes: 600 });
    assert.equal(q.level, 'full');
    assert.equal(q.leftBytes, 0);
});
ok('C5 读不到账 = unknown（不许画成「用了 0」）', () => {
    const q = F.quotaOf(null, { maxBytes: 1000 });
    assert.equal(q.state, 'unknown');
    assert.equal(q.ok, false);
    assert.equal(q.line.indexOf('未知') >= 0, true);
});
ok('C6 按目录分桶（两个桶，各自点得出来）', () => {
    const q = F.quotaOf(files, { maxBytes: 1000 });
    assert.equal(q.byDir.length, 2);
    assert.equal(q.byDir.some((d) => d.dir === '/Documents' && d.bytes === 300), true);
});

/* ── D. 投递 ─────────────────────────────────────────────────────── */
ok('D1 没说要投给谁 = no-target', () => {
    assert.equal(F.sharePlanOf(own, 'wechat', '', []).face, 'no-target');
});
ok('D2 投给自己不算投递', () => {
    assert.equal(F.sharePlanOf(own, 'wechat', 'wechat', []).face, 'same-app');
});
ok('D3 读不到的来源投不出去（先过沙盒）', () => {
    assert.equal(F.sharePlanOf(own, 'diary', 'wechat', []).ok, false);
});
ok('D4 同一份投同一个 App 算重复，且如实说出来', () => {
    const again = F.sharePlanOf(own, 'wechat', 'diary', [{ path: '/Documents/a.txt', targetApp: 'diary' }]);
    assert.equal(again.ok, true);
    assert.equal(again.face, 'already-shared');
});
ok('D5 重复投不生成第二条回执', () => {
    const again = F.sharePlanOf(own, 'wechat', 'diary', [{ path: '/Documents/a.txt', targetApp: 'diary' }]);
    assert.equal(F.shareReceiptOf(again, own, 1), null);
});
ok('D6 真投出去才落回执，且回执带路径 / 目标 / 时刻', () => {
    const plan = F.sharePlanOf(own, 'wechat', 'diary', []);
    const r = F.shareReceiptOf(plan, own, 1800000000000);
    assert.equal(r.path, '/Documents/a.txt');
    assert.equal(r.targetApp, 'diary');
    assert.equal(r.at, 1800000000000);
});

/* ── E. 搜索 ─────────────────────────────────────────────────────── */
ok('E1 按名字搜得到', () => {
    assert.equal(F.searchOf(files, 'a.txt').total, 1);
});
ok('E2 空查询不是「全都要」', () => {
    const r = F.searchOf(files, '   ');
    assert.equal(r.ok, false);
    assert.equal(r.total, 0);
});
ok('E3 按类型搜得到（octet-stream）', () => {
    assert.equal(F.searchOf(files, 'octet-stream').total, 1);
});
ok('E4 不搜正文（这是本面的诚实边界，不是漏做）', () => {
    const one = [{ path: '/Documents/x.txt', name: 'x.txt', mimeType: 'text/plain', sizeBytes: 3, content: 'needle' }];
    assert.equal(F.searchOf(one, 'needle').total, 0);
});
ok('E5 限定目录时别处的不算', () => {
    assert.equal(F.searchOf(files, 'txt', { dir: '/Downloads' }).total, 0);
});

/* ── F. 预览 ─────────────────────────────────────────────────────── */
ok('F1 文本给头一段', () => {
    const p = F.previewOf(own);
    assert.equal(p.kind, 'text');
    assert.equal(p.head, 'hello');
});
ok('F2 二进制只报类型与大小，不假装能看', () => {
    const p = F.previewOf({ path: '/Pictures/p.png', name: 'p.png', mimeType: 'image/png', sizeBytes: 99 });
    assert.equal(p.kind, 'binary');
    assert.equal(p.head, '');
});
ok('F3 超过上限连读都不读（不把几十 MB 拽进内存）', () => {
    const p = F.previewOf({ path: '/Documents/big.txt', name: 'big.txt', mimeType: 'text/plain', sizeBytes: F.FM_LIMITS.previewMaxBytes + 1, content: 'x' });
    assert.equal(p.kind, 'huge');
    assert.equal(p.head, '');
});
ok('F4 没有这一份 = ok:false', () => {
    assert.equal(F.previewOf(null).ok, false);
});

/* ── G. 回收站 ───────────────────────────────────────────────────── */
const T = 1800000000000;
const tr = F.trashOf(own, T);
ok('G1 删进回收站：带原路径与删除时刻（所以能恢复）', () => {
    assert.equal(tr.ok, true);
    assert.equal(tr.entry.path, '/Documents/a.txt');
    assert.equal(tr.entry.deletedAt, T);
});
ok('G2 原位置空着 = restored', () => {
    assert.equal(F.restoreOf([tr.entry], tr.entry.id, []).face, 'restored');
});
ok('G3 原位置被占 = conflict（不覆盖：覆盖等于用旧内容毁掉新内容）', () => {
    const r = F.restoreOf([tr.entry], tr.entry.id, ['/Documents/a.txt']);
    assert.equal(r.ok, false);
    assert.equal(r.face, 'conflict');
});
ok('G4 回收站里没有这一条 = missing', () => {
    assert.equal(F.restoreOf([tr.entry], 'nope', []).face, 'missing');
});
ok('G5 按天数清：7 天内的留、超的清', () => {
    const old = Object.assign({}, tr.entry, { id: 'old', deletedAt: T - 8 * 24 * 60 * 60 * 1000 });
    const r = F.purgeOf([tr.entry, old], { now: T, days: 7 });
    assert.equal(r.removed.length, 1);
    assert.equal(r.kept.length, 1);
});
ok('G6 全清：一件不留', () => {
    const r = F.purgeOf([tr.entry], { now: T, all: true });
    assert.equal(r.removed.length, 1);
    assert.equal(r.kept.length, 0);
});
ok('G7 空回收站全清要说「本来就是空的」', () => {
    assert.equal(F.purgeOf([], { now: T, all: true }).line.indexOf('空的') >= 0, true);
});
ok('G8 回收站读数：件数 / 字节 / 最老天数', () => {
    const v = F.trashViewOf([tr.entry], T);
    assert.equal(v.count, 1);
    assert.equal(v.bytes, 10);
    assert.equal(v.ageDays, 0);
});

/* ── H. 落账层：VFS 真的进回收站、真的能恢复 ─────────────────────── */
function makeVfs() {
    const store = new Map();
    const writes = [];
    const storage = {
        get(k, d) { return store.has(k) ? store.get(k) : d; },
        set(k, v) { store.set(k, v); writes.push(k); },
    };
    const vfs = new VirtualFileSystem({ storage });
    vfs._writes = writes;
    return vfs;
}
ok('H1 写进去读得出来（大小与内容都对得上）', () => {
    const vfs = makeVfs();
    const node = vfs.writeFile('/Documents/a.txt', 'hello', { appOwner: 'wechat' });
    assert.equal(node.sizeBytes, 5);
    assert.equal(vfs.readFile('/Documents/a.txt').content, 'hello');
});
ok('H2 配额读数按真账算', () => {
    const vfs = makeVfs();
    vfs.writeFile('/Documents/a.txt', 'hello', { appOwner: 'wechat' });
    const q = vfs.quotaReport({ maxBytes: 100 });
    assert.equal(q.usedBytes, 5);
    assert.equal(q.files, 1);
});
ok('H3 搜索入口接上了', () => {
    const vfs = makeVfs();
    vfs.writeFile('/Documents/report.txt', 'x');
    assert.equal(vfs.searchFiles('report').total, 1);
});
ok('H4 预览入口接上了', () => {
    const vfs = makeVfs();
    vfs.writeFile('/Documents/a.txt', 'hello');
    assert.equal(vfs.previewFile('/Documents/a.txt').head, 'hello');
});
ok('H5 沙盒探针接上了（别的 App 读不到）', () => {
    const vfs = makeVfs();
    vfs.writeFile('/Documents/a.txt', 'hello', { appOwner: 'wechat' });
    assert.equal(vfs.sandboxCheck('diary', '/Documents/a.txt', 'read').face, 'denied');
    assert.equal(vfs.sandboxCheck('wechat', '/Documents/a.txt', 'read').face, 'own');
});
ok('H6 投递：第一次落回执，第二次说「已经投过」且不新增', () => {
    const vfs = makeVfs();
    vfs.writeFile('/Documents/a.txt', 'hello', { appOwner: 'wechat' });
    const r1 = vfs.shareToApp('/Documents/a.txt', 'diary', { fromApp: 'wechat' });
    assert.equal(r1.ok, true);
    assert.equal(r1.face, 'fresh');
    assert.equal(vfs.shareReceiptList().total, 1);
    const r2 = vfs.shareToApp('/Documents/a.txt', 'diary', { fromApp: 'wechat' });
    assert.equal(r2.face, 'already-shared');
    assert.equal(vfs.shareReceiptList().total, 1);
});
ok('H7 **删是进回收站，不是硬删**（改前删除即消失，这一格是本包的关键交付）', () => {
    const vfs = makeVfs();
    vfs.writeFile('/Documents/a.txt', 'hello', { appOwner: 'wechat' });
    assert.equal(vfs.deleteFile('/Documents/a.txt', { appId: 'wechat' }), true);
    assert.equal(vfs.readFile('/Documents/a.txt'), null);
    const t = vfs.trashReport();
    assert.equal(t.count, 1);
    assert.equal(t.items[0].path, '/Documents/a.txt');
});
ok('H8 从回收站恢复：文件回到原位置，回收站清空这一条', () => {
    const vfs = makeVfs();
    vfs.writeFile('/Documents/a.txt', 'hello', { appOwner: 'wechat' });
    vfs.deleteFile('/Documents/a.txt', { appId: 'wechat' });
    const id = vfs.trashReport().items[0].id;
    const r = vfs.restoreFromTrash(id, 'wechat');
    assert.equal(r.ok, true);
    assert.equal(r.face, 'restored');
    assert.equal(vfs.readFile('/Documents/a.txt').content, 'hello');
    assert.equal(vfs.trashReport().count, 0);
});
ok('H9 显式 purge 才是硬删（这条通道留着，但不给界面用）', () => {
    const vfs = makeVfs();
    vfs.writeFile('/Documents/a.txt', 'hello', { appOwner: 'wechat' });
    assert.equal(vfs.deleteFile('/Documents/a.txt', { appId: 'wechat', purge: true }), true);
    assert.equal(vfs.trashReport().count, 0);
});
ok('H10 三本账都落盘（files / trash / receipts 各一把键）', () => {
    const vfs = makeVfs();
    vfs.writeFile('/Documents/a.txt', 'hello', { appOwner: 'wechat' });
    vfs.shareToApp('/Documents/a.txt', 'diary', { fromApp: 'wechat' });
    vfs.deleteFile('/Documents/a.txt', { appId: 'wechat' });
    const keys = vfs._writes.filter((k, i, a) => a.indexOf(k) === i).sort();
    assert.deepEqual(keys, ['vfs_files_registry', 'vfs_share_receipts', 'vfs_trash_registry']);
});

/* ── I. 界面层：七个动作都从 App 出口走，视图不自己判 ─────────────── */
const { ArchiveApp } = await import(pathToFileURL(path.join(ROOT, APP_REL)).href);
function makeApp(vfs) {
    const store = new Map();
    const app = new ArchiveApp({ getContentContainer: () => null }, { get: (k, d) => (store.has(k) ? store.get(k) : d), set: (k, v) => store.set(k, v) });
    globalThis.window.VirtualPhone = { subsystems: { vfs: vfs || null } };
    app._view = { refresh() {}, render() {} };
    return app;
}
ok('I1 六个出口都在 App 上（沙盒 / 配额 / 投递 / 搜索 / 预览 / 回收站）', () => {
    const app = makeApp(makeVfs());
    for (const m of ['fileManagerVm', 'fmSearch', 'fmPreview', 'fmProbe', 'fmShare', 'fmTrash', 'fmRestore', 'fmPurge']) {
        assert.equal(typeof app[m], 'function', m + ' 缺失');
    }
});
ok('I2 文件系统没挂上时说实话（不是「盘是空的」）', () => {
    const app = makeApp(null);
    const vm = app.fileManagerVm();
    assert.equal(vm.attached, false);
    assert.equal(vm.line.indexOf('没挂上') >= 0, true);
});
ok('I3 vm 里六件读数齐全（配额 / 回收站 / 回执 / 列表）', () => {
    const vfs = makeVfs();
    vfs.writeFile('/Documents/a.txt', 'hello', { appOwner: 'wechat' });
    const app = makeApp(vfs);
    const vm = app.fileManagerVm();
    assert.equal(vm.attached, true);
    assert.equal(vm.list.length, 1);
    assert.equal(vm.quota.files, 1);
    assert.equal(vm.trash.count, 0);
    assert.equal(vm.receipts.total, 0);
});
ok('I4 搜与预览 走公开出口，读数与内核一致', () => {
    const vfs = makeVfs();
    vfs.writeFile('/Documents/a.txt', 'hello', { appOwner: 'wechat' });
    const app = makeApp(vfs);
    assert.equal(app.fmSearch('a.txt').total, 1);
    assert.equal(app.fileManagerVm().search.total, 1);
    const p = app.fmPreview('/Documents/a.txt');
    assert.equal(p.ok, true);
    assert.equal(app.fileManagerVm().preview.head, 'hello');
});
ok('I5 删走 App 出口也会先过沙盒（别人的私有文件删不动）', () => {
    const vfs = makeVfs();
    vfs.writeFile('/Documents/a.txt', 'hello', { appOwner: 'wechat' });
    const app = makeApp(vfs);
    const bad = app.fmTrash('/Documents/a.txt', 'diary');
    assert.equal(bad.ok, false);
    assert.equal(vfs.readFile('/Documents/a.txt') !== null, true);
    const good = app.fmTrash('/Documents/a.txt', 'wechat');
    assert.equal(good.ok, true);
    assert.equal(app.fileManagerVm().trash.count, 1);
});
ok('I6 恢复与清空都落到盘上', () => {
    const vfs = makeVfs();
    vfs.writeFile('/Documents/a.txt', 'hello', { appOwner: 'wechat' });
    const app = makeApp(vfs);
    app.fmTrash('/Documents/a.txt', 'wechat');
    const id = app.fileManagerVm().trash.items[0].id;
    assert.equal(app.fmRestore(id, 'wechat').ok, true);
    assert.equal(vfs.readFile('/Documents/a.txt') !== null, true);
    app.fmTrash('/Documents/a.txt', 'wechat');
    assert.equal(app.fmPurge(true).ok, true);
    assert.equal(app.fileManagerVm().trash.count, 0);
});
ok('I7 视图有真落点：文件页签 + 七个动作 + 四块读数', () => {
    const src = read(VIEW_REL);
    for (const s of ["{ key: 'files'", '_filesPanel', "data-act=\"fm_search\"", "data-act=\"fm_preview\"", "data-act=\"fm_probe\"",
        "data-act=\"fm_share\"", "data-act=\"fm_trash\"", "data-act=\"fm_restore\"", "data-act=\"fm_purge\""]) {
        assert.equal(src.indexOf(s) >= 0, true, s + ' 没挂上');
    }
});
ok('I8 视图不自己判六件事（不 import 判据面，也不另建一个 VFS）', () => {
    const view = read(VIEW_REL);
    const app = read(APP_REL);
    assert.equal(view.indexOf('file-manager-face') < 0, true);
    assert.equal(view.indexOf('sandboxOf') < 0, true);
    assert.equal(app.indexOf('new VirtualFileSystem') < 0, true, 'App 里不许另建第二个盘');
});
ok('I9 判据面自检全绿（50 条，一条都没红）', () => {
    const r = F.fileManagerSelfCheck();
    assert.equal(r.ok, true);
    assert.deepEqual(r.bad, []);
});
ok('I10 全仓只有一个文件建 VFS（咽喉那一处，App 层一个都不许有）', () => {
    const hits = [];
    const walk = (dir) => {
        for (const name of readdirSync(dir)) {
            const full = path.join(dir, name);
            const st = statSync(full);
            if (st.isDirectory()) { walk(full); continue; }
            if (!name.endsWith('.js')) continue;
            const src = readFileSync(full, 'utf8');
            if (src.indexOf('new VirtualFileSystem(') >= 0) hits.push(path.relative(ROOT, full));
        }
    };
    walk(path.join(ROOT, 'apps'));
    walk(path.join(ROOT, 'config'));
    assert.deepEqual(hits, ['config/subsystem-orchestrator.js'], '建 VFS 的地方不止咽喉：' + hits.join(', '));
});

if (fails.length) {
    console.log('FAIL ' + String(fails.length) + ' / PASS ' + String(pass));
    for (const f of fails) console.log('  - ' + f);
    process.exit(1);
}
console.log('PASS ' + String(pass) + ' / FAIL 0');