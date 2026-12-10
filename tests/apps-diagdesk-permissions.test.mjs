/**
 * tests/apps-diagdesk-permissions.test.mjs — [R28-EO10] 权限中心：汇总 / 可调 / 影响 / 生效 / 回执 / 审计
 *
 * 十组：A 面自检与同源、B 汇总三态、C 可调性、D 影响面、E 生效、F 回执、G 审计、
 *       H 落账层（真 app + 桩 storage + 桩咽喉）、I 接线层（真源唯一性 + 视图出口）。
 *
 * 判据口径：面是纯函数，测试直接 import；接线类断言读源码查串。
 * 本文件不测「真机」，只测 node 层读数。
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const FACE_REL = 'apps/diagdesk/permission-centre-face.js';
const APP_REL = 'apps/diagdesk/diagdesk-app.js';
const VIEW_REL = 'apps/diagdesk/diagdesk-view.js';
const ORCH_REL = 'config/subsystem-orchestrator.js';

const F = await import(pathToFileURL(join(ROOT, FACE_REL)).href);
const { DiagdeskApp, PC_DECLARATIONS, PC_CONSUMERS, DD_PERM_KEY, DD_PERM_RECEIPTS_KEY } =
    await import(pathToFileURL(join(ROOT, APP_REL)).href);
const { createPermissionRegistry } = await import(pathToFileURL(join(ROOT, 'config/app-permissions.js')).href);
const { createAppRegistry } = await import(pathToFileURL(join(ROOT, 'config/app-manifest.js')).href);

/* ---------------------------------------------------------------- 夹具 */

function makeStorage() {
    const store = new Map();
    return {
        store,
        get(k, d) {
            if (store.has(k)) return store.get(k);
            return d === undefined ? null : d;
        },
        set(k, v) { store.set(k, v); return true; }
    };
}
function makeStorageThatThrows() {
    return {
        get() { throw new Error('boom'); },
        set() { throw new Error('boom'); }
    };
}
function setKernel(perm, apps) {
    globalThis.window = { VirtualPhone: { subsystems: { permissions: perm, appRegistry: apps } } };
}
function clearKernel() {
    globalThis.window = { VirtualPhone: { subsystems: {} } };
}
function makeApp(storage) {
    return new DiagdeskApp({ getContentContainer: () => null }, storage);
}
function makeKernel() {
    return { perm: createPermissionRegistry({}), apps: createAppRegistry({}) };
}
/* 登记表是按 App 列的，格子是按资源铺的：两条 memory 合并成一条、带两类资源，所以格数要展开算。 */
const FLAT_CELLS = PC_DECLARATIONS.reduce((n, d) => n + d.resources.length, 0);

/* ---------------------------------------------------------------- A 面自检与同源 */

test('A1 面自检全绿（六出口的一致性判据在面里）', () => {
    const r = F.permissionCentreSelfCheck();
    assert.equal(r.ok, true, JSON.stringify(r.bad));
    assert.ok(r.sample.length > 0);
});

test('A2 资源清单与四态名取真源，不抄第二份', async () => {
    const k = await import(pathToFileURL(join(ROOT, 'config/app-permissions.js')).href);
    assert.deepEqual(Object.keys(F.PC_RESOURCES).sort(), Object.keys(k.PERMISSION_RESOURCES).sort());
    assert.deepEqual(Object.keys(F.PC_FACES).sort(), Object.keys(k.PERMISSION_FACES).sort());
    assert.equal(Object.keys(F.PC_RESOURCES).length, 6);
});

test('A3 面的六个出口都在（少一个就是半包）', () => {
    for (const name of ['summaryOf', 'adjustableOf', 'impactOf', 'effectOf', 'receiptOf', 'auditOf']) {
        assert.equal(typeof F[name], 'function', name);
    }
});

/* ---------------------------------------------------------------- B 汇总三态 */

function i0() {
    return [
        { id: 'wechat', name: '微信', permissions: ['contacts', 'messages'] },
        { id: 'notes', name: '便签', permissions: [] }
    ];
}
function d0() {
    return {
        appCount: 2,
        apps: [
            { appId: 'wechat', declared: ['contacts', 'messages'], granted: ['contacts', 'messages'] },
            { appId: 'notes', declared: [], granted: [] }
        ]
    };
}

test('B1 缺一份读数就是 unknown，不编 appCount 0', () => {
    const s = F.summaryOf({ installed: i0() });
    assert.equal(s.state, 'unknown');
    assert.equal(s.appCount, null);
    assert.deepEqual(s.missing, ['describe']);
});

test('B2 两份都缺时点名两个', () => {
    const s = F.summaryOf({});
    assert.equal(s.state, 'unknown');
    assert.deepEqual(s.missing, ['describe', 'installed']);
});

test('B3 空清单是 empty，并且说清「不是读不到」', () => {
    const s = F.summaryOf({ installed: [], describe: { appCount: 0, apps: [] } });
    assert.equal(s.state, 'empty');
    assert.match(s.line, /不是读不到/);
});

test('B4 ok 态：每装一个 App 铺六格（没声明的也在）', () => {
    const s = F.summaryOf({ installed: i0(), describe: d0() });
    assert.equal(s.state, 'ok');
    assert.equal(s.cells.length, 12);
    assert.equal(s.declaringCount, 1);
});

test('B5 撤销过的那一格是 revoked，且按资源的账分开报', () => {
    const s = F.summaryOf({ installed: i0(), describe: d0(), revoked: [['wechat', 'contacts']] });
    const c = s.cells.find((x) => x.appId === 'wechat' && x.resource === 'contacts');
    assert.equal(c.face, 'revoked');
    assert.equal(s.byResource.contacts.declared, 1);
    assert.equal(s.byResource.contacts.effective, 0);
});

test('B6 两张表打架要算 drift（装也声明了，判据表侧却没有）', () => {
    const s = F.summaryOf({
        installed: [{ id: 'a', permissions: ['album'] }],
        describe: { appCount: 1, apps: [{ appId: 'a', declared: [], granted: [] }] }
    });
    assert.equal(s.driftCount, 1);
    assert.match(s.line, /对不上/);
});

test('B7 孤儿声明（App 已不在安装表）要点名', () => {
    const s = F.summaryOf({
        installed: [{ id: 'a', permissions: [] }],
        describe: { appCount: 2, apps: [{ appId: 'a', declared: [] }, { appId: 'gone', declared: ['wallet'] }] }
    });
    assert.equal(s.orphan.length, 1);
    assert.equal(s.orphan[0].appId, 'gone');
});

test('B8 认不出的撤销条目要逐条点名', () => {
    const s = F.summaryOf({ installed: i0(), describe: d0(), revoked: [['a', 'contacts'], 'oops'] });
    assert.equal(s.badRevoked.length, 1);
    assert.equal(s.badRevoked[0], 'bad-entry:1');
});

/* ---------------------------------------------------------------- C 可调性 */

function s0() {
    return F.summaryOf({ installed: i0(), describe: d0(), revoked: [['wechat', 'contacts']] });
}

test('C1 已授权的一格可以撤，并说清点了会变成什么', () => {
    const a = F.adjustableOf('wechat', 'messages', { summary: s0() });
    assert.equal(a.face, 'revoke');
    assert.equal(a.nextFace, 'revoked');
    assert.equal(a.clickable, true);
});

test('C2 被撤销过的一格可以恢复（因为它确实声明过）', () => {
    const a = F.adjustableOf('wechat', 'contacts', { summary: s0() });
    assert.equal(a.face, 'restore');
    assert.equal(a.nextFace, 'granted');
    assert.equal(a.clickable, true);
});

test('C3 没声明的格子不许点（恢复按钮不许绕过 fail-closed）', () => {
    const a = F.adjustableOf('notes', 'album', { summary: s0() });
    assert.equal(a.face, 'notDeclared');
    assert.equal(a.clickable, false);
    assert.match(a.line, /只能先让它声明/);
});

test('C4 资源名不存在是 invalid，不是 denied', () => {
    const a = F.adjustableOf('wechat', 'root', { summary: s0() });
    assert.equal(a.face, 'invalid');
});

test('C5 App 不在安装表里是 unknownApp，并说清「不是没有权限」', () => {
    const a = F.adjustableOf('ghost', 'album', { summary: s0() });
    assert.equal(a.face, 'unknownApp');
    assert.match(a.line, /不是「没有权限」/);
});

test('C6 读不到现状就不给点（不知道现状不许改）', () => {
    const a = F.adjustableOf('wechat', 'album', { summary: F.summaryOf({}) });
    assert.equal(a.face, 'unknown');
    assert.equal(a.clickable, false);
});

/* ---------------------------------------------------------------- D 影响面 */

function consumers() {
    return [
        { appId: 'wechat', resource: 'messages', where: '聊天页' },
        { appId: 'search', resource: 'messages', where: '全局搜索' },
        { appId: 'wechat', resource: 'contacts', where: '发起聊天' }
    ];
}

test('D1 读同一类资源的几处都列出来', () => {
    const imp = F.impactOf(F.adjustableOf('wechat', 'messages', { summary: s0() }), consumers());
    assert.equal(imp.known, true);
    assert.equal(imp.hit.length, 2);
});

test('D2 撤销要说清后果（下一次读就是被拒）', () => {
    const imp = F.impactOf(F.adjustableOf('wechat', 'messages', { summary: s0() }), consumers());
    assert.match(imp.line, /下一次读就是被拒/);
});

test('D3 只有自己读的格子要标出来', () => {
    const imp = F.impactOf(F.adjustableOf('wechat', 'contacts', { summary: s0() }), consumers());
    assert.equal(imp.hit.length, 1);
    assert.equal(imp.hit[0].isSelf, true);
    assert.match(imp.line, /只有它自己读/);
});

test('D4 没人读就是空列表（known 仍为 true）', () => {
    const imp = F.impactOf(F.adjustableOf('notes', 'wallet', { summary: s0() }), consumers());
    assert.equal(imp.known, true);
    assert.equal(imp.hit.length, 0);
});

test('D5 没给登记表时不许说成「没人读」', () => {
    const imp = F.impactOf(F.adjustableOf('wechat', 'messages', { summary: s0() }), null);
    assert.equal(imp.known, false);
    assert.match(imp.line, /不等于没人读/);
});

/* ---------------------------------------------------------------- E 生效 */

test('E1 可点的改动是当场生效，落盘了要说重开还在', () => {
    const adj = F.adjustableOf('wechat', 'messages', { summary: s0() });
    const e = F.effectOf({ adj, saved: true }, 1700000000000);
    assert.equal(e.face, 'immediate');
    assert.equal(e.persisted, true);
    assert.match(e.line, /重开还在/);
});

test('E2 没落盘要说清楚（重开回到原样）', () => {
    const adj = F.adjustableOf('wechat', 'messages', { summary: s0() });
    const e = F.effectOf({ adj, saved: false }, 1);
    assert.equal(e.persisted, false);
    assert.match(e.line, /重开就回到原样/);
});

test('E3 调用方没报落盘时是 null，不是 false（不许把不知道说成没落）', () => {
    const adj = F.adjustableOf('wechat', 'messages', { summary: s0() });
    assert.equal(F.effectOf({ adj }, 1).persisted, null);
});

test('E4 不可点的格子没有生效可言', () => {
    const adj = F.adjustableOf('notes', 'album', { summary: s0() });
    assert.equal(F.effectOf({ adj, saved: true }, 1).face, 'blocked');
});

/* ---------------------------------------------------------------- F 回执 */

test('F1 回执记下改前改后，并用四态名说人话', () => {
    const r = F.receiptOf('granted', 'revoked', { at: 100, appId: 'wechat', resource: 'messages', saved: true });
    assert.equal(r.ok, true);
    assert.equal(r.row.from, 'granted');
    assert.equal(r.row.to, 'revoked');
    assert.match(r.line, /用户已撤销/);
});

test('F2 点了但没变就不落账（不许假装改过）', () => {
    const r = F.receiptOf('revoked', 'revoked', { at: 1, appId: 'a', resource: 'album' });
    assert.equal(r.ok, false);
    assert.equal(r.row, null);
    assert.equal(r.face, 'noChange');
});

test('F3 缺一头是 invalid', () => {
    assert.equal(F.receiptOf('granted', '', {}).face, 'invalid');
});

test('F4 回执里的时间戳是整数（不塞 NaN）', () => {
    const r = F.receiptOf('granted', 'revoked', { at: 'abc', appId: 'a', resource: 'album' });
    assert.equal(r.row.at, 0);
});

/* ---------------------------------------------------------------- G 审计 */

test('G1 读不到记录是 unknown（不是「没改过」）', () => {
    const a = F.auditOf(null);
    assert.equal(a.state, 'unknown');
    assert.equal(a.total, null);
});

test('G2 一条没有是 never，并说清不是读不到', () => {
    const a = F.auditOf([]);
    assert.equal(a.state, 'never');
    assert.equal(a.total, 0);
    assert.match(a.line, /不是读不到/);
});

test('G3 按格归并、改得多的排前面', () => {
    const a = F.auditOf([
        { at: 1, appId: 'wechat', resource: 'messages', from: 'granted', to: 'revoked' },
        { at: 2, appId: 'wechat', resource: 'messages', from: 'revoked', to: 'granted' },
        { at: 3, appId: 'mall', resource: 'wallet', from: 'granted', to: 'revoked' }
    ]);
    assert.equal(a.byCell.length, 2);
    assert.equal(a.byCell[0].appId, 'wechat');
    assert.equal(a.byCell[0].changes, 2);
});

test('G4 来回抖（三次以上且状态来回）要点名', () => {
    const a = F.auditOf([
        { at: 1, appId: 'w', resource: 'messages', from: 'granted', to: 'revoked' },
        { at: 2, appId: 'w', resource: 'messages', from: 'revoked', to: 'granted' },
        { at: 3, appId: 'w', resource: 'messages', from: 'granted', to: 'revoked' }
    ]);
    assert.equal(a.flapping.length, 1);
    assert.match(a.line, /来回改过/);
});

test('G5 改三次但方向一致不算抖（一次决定也是三次也可能）', () => {
    const a = F.auditOf([
        { at: 1, appId: 'w', resource: 'messages', from: 'granted', to: 'revoked' },
        { at: 2, appId: 'w', resource: 'messages', from: 'granted', to: 'revoked' },
        { at: 3, appId: 'w', resource: 'messages', from: 'granted', to: 'revoked' }
    ]);
    assert.equal(a.flapping.length, 0);
});

test('G6 读不出是谁改的那条要计数，并说清没编名字', () => {
    const a = F.auditOf([{ at: 1 }, { appId: 'a', resource: 'album', at: 2, from: 'granted', to: 'revoked' }]);
    assert.equal(a.badRows, 1);
    assert.match(a.line, /没编名字/);
});

test('G7 回看上限生效（只算最后几条）', () => {
    const rows = [];
    for (let i = 0; i < 300; i += 1) rows.push({ at: i, appId: 'a', resource: 'album', from: 'granted', to: 'revoked' });
    assert.equal(F.auditOf(rows, { cap: 5 }).total, 5);
});

/* ---------------------------------------------------------------- H 落账层 */

test('H1 挂上咽喉时读得到：登记表里的声明都灌进判据表', () => {
    const { perm, apps } = makeKernel();
    setKernel(perm, apps);
    const app = makeApp(makeStorage());
    app.tick(1700000000000);
    const vm = app.permissionVm();
    assert.equal(vm.attached, true);
    assert.equal(vm.rows.length, FLAT_CELLS);
    assert.equal(vm.rows.filter((r) => r.face === 'granted').length, FLAT_CELLS);
    clearKernel();
});

test('H2 每一条登记都带源文件与行号（可复核，不是编的）', () => {
    for (const d of PC_DECLARATIONS) {
        assert.ok(d.at.includes('.js:'), d.at);
        assert.ok(readFileSync(join(ROOT, d.at.split(':')[0]), 'utf8').length > 0, d.at);
        assert.ok(d.cause.length > 0);
    }
});

test('H3 撤销一格：判据表当场说 revoked，且落盘成功', () => {
    const { perm, apps } = makeKernel();
    setKernel(perm, apps);
    const app = makeApp(makeStorage());
    app.tick(1700000000000);
    const r = app.permToggle('search', 'contacts');
    assert.equal(r.ok, true);
    assert.equal(r.from, 'granted');
    assert.equal(r.to, 'revoked');
    assert.equal(r.saved, true);
    assert.equal(perm.face('search', 'contacts').face, 'revoked');
    clearKernel();
});

test('H4 「试一下」走的是判据真出口：撤完立刻读就是被拦', () => {
    const { perm, apps } = makeKernel();
    setKernel(perm, apps);
    const app = makeApp(makeStorage());
    app.tick(1700000000000);
    app.permToggle('search', 'contacts');
    const p = app.permProbeNow('search', 'contacts');
    assert.equal(p.face, 'revoked');
    assert.equal(p.data, false);
    assert.match(p.line, /被拦下/);
    clearKernel();
});

test('H5 两条键各落一条，且不塞进 diagdesk_ledger', () => {
    const st = makeStorage();
    const { perm, apps } = makeKernel();
    setKernel(perm, apps);
    const app = makeApp(st);
    app.tick(1700000000000);
    app.permToggle('search', 'contacts');
    assert.ok(st.store.has(DD_PERM_KEY), '撤销集合那条键要落');
    assert.ok(st.store.has(DD_PERM_RECEIPTS_KEY), '回执那条键要落');
    assert.ok(!st.store.has('diagdesk_ledger'), '不许混进动作台账');
    clearKernel();
});

test('H6 重开还在：新实例读回撤销集合与回执', () => {
    const st = makeStorage();
    const a1 = makeKernel();
    setKernel(a1.perm, a1.apps);
    const app1 = makeApp(st);
    app1.tick(1700000000000);
    app1.permToggle('memory', 'album');
    const a2 = makeKernel();
    setKernel(a2.perm, a2.apps);
    const app2 = makeApp(st);
    app2.tick(1700000001000);
    const vm = app2.permissionVm();
    assert.equal(vm.audit.total, 1);
    const row = vm.rows.find((r) => r.key === 'memory|album');
    assert.equal(row.face, 'revoked', '重开后页面还要画出「谁被撤过」');
    clearKernel();
});

test('H7 没声明的格子点了不动，也不落账', () => {
    const st = makeStorage();
    const { perm, apps } = makeKernel();
    setKernel(perm, apps);
    const app = makeApp(st);
    app.tick(1700000000000);
    const r = app.permToggle('memory', 'contacts');
    assert.equal(r.ok, false);
    assert.equal(r.why, 'notDeclared');
    assert.ok(!st.store.has(DD_PERM_RECEIPTS_KEY), '没改成就别落回执');
    clearKernel();
});

test('H8 不在安装表里的 App 是 unknownApp（不是「没有权限」）', () => {
    const { perm, apps } = makeKernel();
    setKernel(perm, apps);
    const app = makeApp(makeStorage());
    app.tick(1700000000000);
    const r = app.permToggle('wechat', 'contacts');
    assert.equal(r.ok, false);
    assert.equal(r.why, 'unknownApp');
    clearKernel();
});

test('H9 键读不出来时记故障，不编一个空（也不假装脖子没挂）', () => {
    const { perm, apps } = makeKernel();
    setKernel(perm, apps);
    const app = makeApp(makeStorageThatThrows());
    app.tick(1700000000000);
    const vm = app.permissionVm();
    assert.equal(vm.attached, true, '咽喉挂上了就还是 attached');
    assert.ok(vm.faults.length >= 1, '读失败要记在案');
    assert.equal(app.permReceipts().length, 0, '读不出来就是没有回执，但不许编内容');
    clearKernel();
});

test('H10 没挂咽喉时说真话：attached false 而不是画空表', () => {
    clearKernel();
    const app = makeApp(makeStorage());
    app.tick(1700000000000);
    const vm = app.permissionVm();
    assert.equal(vm.attached, false);
    assert.match(vm.line, /没挂上/);
    assert.equal(app.permToggle('search', 'contacts').ok, false);
    assert.equal(app.permToggle('search', 'contacts').why, 'not-attached');
});

test('H11 撤了再恢复：撤销集合两头都对得上（不残留）', () => {
    const { perm, apps } = makeKernel();
    setKernel(perm, apps);
    const app = makeApp(makeStorage());
    app.tick(1700000000000);
    app.permToggle('timeweaver', 'calendar');
    assert.equal(app.permissionVm().rows.find((r) => r.key === 'timeweaver|calendar').face, 'revoked');
    app.permToggle('timeweaver', 'calendar');
    assert.equal(app.permissionVm().rows.find((r) => r.key === 'timeweaver|calendar').face, 'granted');
    assert.equal(perm.face('timeweaver', 'calendar').face, 'granted');
    clearKernel();
});

test('H12 声明登记是幂等的：连读三次不会把声明翻倍', () => {
    const { perm, apps } = makeKernel();
    setKernel(perm, apps);
    const app = makeApp(makeStorage());
    app.tick(1700000000000);
    app.permissionVm();
    app.permissionVm();
    const vm = app.permissionVm();
    assert.equal(vm.rows.length, FLAT_CELLS);
    assert.equal(perm.describe().appCount, PC_DECLARATIONS.length);
    clearKernel();
});

/* ---------------------------------------------------------------- I 接线层 */

function readSrc(rel) {
    return readFileSync(join(ROOT, rel), 'utf8');
}

test('I1 面文件不碰 storage、不 import 任何 App', () => {
    const src = readSrc(FACE_REL);
    assert.ok(!src.includes('storage.get('), '面不许读 storage');
    assert.ok(!src.includes('storage.set('), '面不许写 storage');
    assert.ok(!src.includes('globalThis.window'), '面不许摸宿主');
    assert.ok(!src.includes("from '../../apps/"), '面不许 import App');
    assert.ok(src.includes("from '../../config/app-permissions.js'"), '资源清单要取真源');
});

test('I2 视图有权限页签，并且不自己算判据', () => {
    const src = readSrc(VIEW_REL);
    assert.ok(src.includes("{ key: 'perms', label: '权限' }"));
    assert.ok(src.includes('this._permsPanel()'));
    assert.ok(!src.includes('permission-centre-face'), '视图不许 import 判据面');
    const permLines = src.split('\n').filter((l) => l.includes('perm') || l.includes('_permsPanel'));
    for (const l of permLines) {
        assert.ok(!l.includes('summaryOf('), '权限段不许自己算汇总：' + l.trim());
        assert.ok(!l.includes('adjustableOf('), '权限段不许自己算可调性');
    }
});

test('I3 App 侧 import 了六个面出口（少一个就有一块画不出来）', () => {
    const src = readSrc(APP_REL);
    for (const n of ['summaryOf', 'adjustableOf', 'impactOf', 'effectOf', 'receiptOf', 'auditOf']) {
        assert.ok(src.includes(n), n);
    }
    assert.ok(src.includes("from './permission-centre-face.js'"));
});

test('I4 全仓造判据表的只有咽喉（第二个真源就是没治好）', () => {
    const hits = [];
    const walk = (dir) => {
        for (const name of readdirSync(dir)) {
            if (name === 'node_modules' || name === '.git') continue;
            const full = join(dir, name);
            const st = statSync(full);
            if (st.isDirectory()) { walk(full); continue; }
            if (!name.endsWith('.js')) continue;
            const rel = full.slice(ROOT.length + 1);
            if (rel === 'config/app-permissions.js') continue;
            const src = readFileSync(full, 'utf8');
            if (src.includes('createPermissionRegistry(')) hits.push(rel);
        }
    };
    walk(ROOT);
    assert.deepEqual(hits, [ORCH_REL], '只许咽喉一家，实际：' + hits.join(','));
});

test('I5 咽喉里挂的是 app-registry 与 permission-registry 两份，且只挂一次', () => {
    const src = readSrc(ORCH_REL);
    assert.equal(src.split('createPermissionRegistry(').length - 1, 1);
    assert.equal(src.split('createAppRegistry(').length - 1, 1);
    assert.ok(src.includes('this.permissions = createPermissionRegistry('));
    assert.ok(src.includes('this.appRegistry = createAppRegistry('));
});

test('I6 setTab 白名单里真有 perms（不然点了跳不进去）', () => {
    const src = readSrc(APP_REL);
    assert.ok(src.includes("|| s === 'perms'"), '白名单要加 perms');
});

test('I7 面板五块标题都在（判据表 / 声明登记 / 每一格 / 试一下 / 改动审计）', () => {
    const src = readSrc(VIEW_REL);
    for (const t of ["this._box('判据表'", "this._box('声明登记'", "this._box('每一格'",
        "this._box('试一下'", "this._box('改动审计'"]) {
        assert.ok(src.includes(t), t);
    }
});

test('I8 三个按钮都有真落点（不是画个按钮骗手）', () => {
    const src = readSrc(VIEW_REL);
    for (const a of ['perms_select', 'perms_toggle', 'perms_probe']) {
        assert.ok(src.includes('data-act="' + a + '"'), '按钮 ' + a);
        assert.ok(src.includes("a === '" + a + "'"), '分支 ' + a);
    }
    const appSrc = readSrc(APP_REL);
    for (const fn of ['permSelect(', 'permToggle(', 'permProbeNow(']) {
        assert.ok(appSrc.includes(fn), fn);
    }
});

test('I9 权限那两条键只有一个写点（App 内）', () => {
    const src = readSrc(APP_REL);
    assert.equal(src.split('DD_PERM_KEY = ').length - 1, 1, '键名只许定义一次');
    assert.equal(src.split('DD_PERM_RECEIPTS_KEY = ').length - 1, 1);
    assert.ok(src.includes('permPersist()'), '落盘要走唯一出口');
});

test('I10 本包没有新开 App，也没有第二个「权限中心」目录', () => {
    const dirs = readdirSync(join(ROOT, 'apps')).filter((n) => n.toLowerCase().includes('perm'));
    assert.deepEqual(dirs, [], '不许新开 App 目录，实际：' + dirs.join(','));
});
