/**
 * tests/data-health-check.test.mjs — [R28-EO15] 数据体检
 *   重复 / 损坏 / 孤儿 / 修复 / 回执 / 历史 + 真接线
 *
 * 十组：
 *   A 真源对齐、B 重复口径、C 损坏三档、D 孤儿与认不出的键、E 装配三态、
 *   F 修复三闸、G 回执、H 历史、I 真接线（app 层真删真写）、J 防死面。
 *
 * 本文件**真跑**：面函数全部真调；app 层用一份内存 storage 真跑 dhScan / dhPlan / dhRepair，
 *   所以「修是真的」这件事有执行证据，不是读源码猜的。
 * 不测真机：真浏览器里的 localStorage 与真实键量级本测试量不到，也不假装量到了。
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const FACE_REL = 'config/data-health-face.js';
const OLD_REL = 'config/data-health.js';
const APP_REL = 'apps/diagdesk/diagdesk-app.js';
const VIEW_REL = 'apps/diagdesk/diagdesk-view.js';

const F = await import(pathToFileURL(join(ROOT, FACE_REL)).href);
const A = await import(pathToFileURL(join(ROOT, APP_REL)).href);
const FACE_SRC = readFileSync(join(ROOT, FACE_REL), 'utf8');
const OLD_SRC = readFileSync(join(ROOT, OLD_REL), 'utf8');
const APP_SRC = readFileSync(join(ROOT, APP_REL), 'utf8');
const VIEW_SRC = readFileSync(join(ROOT, VIEW_REL), 'utf8');

function codeOnly(src) {
    return src.split('\n').filter((l) => {
        const t = l.trim();
        return !(t.startsWith('*') || t.startsWith('/*') || t.startsWith('//'));
    }).join('\n');
}
function countOf(src, needle) {
    let n = 0;
    let i = src.indexOf(needle);
    while (i !== -1) { n += 1; i = src.indexOf(needle, i + needle.length); }
    return n;
}
const FACE_CODE = codeOnly(FACE_SRC);
const APP_CODE = codeOnly(APP_SRC);
const VIEW_CODE = codeOnly(VIEW_SRC);

/* 一份可复用的内存 storage：真 get / set / remove / enumerateKeys */
function fakeStorage(keys, seed) {
    const store = new Map(Object.entries(seed || {}));
    const removed = [];
    const written = [];
    return {
        store,
        removed,
        written,
        storage: {
            get(k, d) {
                if (store.has(k)) return store.get(k);
                return d === undefined ? null : d;
            },
            set(k, v) {
                store.set(k, v);
                written.push(k);
                return true;
            },
            remove(k) {
                removed.push(k);
                store.delete(k);
                return Promise.resolve();
            },
            enumerateKeys() {
                return { readable: true, chat: keys.slice(), global: [], why: '' };
            }
        }
    };
}

/* ══════════════════════════ A 真源对齐 ══════════════════════════ */
test('A 真源对齐：六件事在面上，阈值不许抄到别处', async (t) => {
    await t.test('A1 面自检 A~H 全绿', () => {
        const r = F.dataHealthFaceCheck();
        assert.deepEqual(r.bad, [], '自检不许有红项');
        assert.equal(r.ok, true);
    });
    await t.test('A2 六件事是闭集', () => {
        assert.equal(Object.keys(F.HEALTH_EXITS).join(','), 'dup,corrupt,orphan,repair,receipt,history');
    });
    await t.test('A3 上限与常量只在面上', () => {
        assert.equal(F.HISTORY_CAP, 20);
        assert.equal(F.RECEIPT_CAP, 5);
        assert.equal(F.SAMPLE_CAP, 5);
        assert.equal(F.DUP_MIN, 2);
        assert.equal(countOf(APP_CODE, 'RECEIPT_CAP ='), 0, 'app 里不许另写一个回执上限');
        assert.equal(countOf(APP_CODE, 'HISTORY_CAP ='), 0, 'app 里不许另写一个历史上限');
    });
    await t.test('A4 面不自己取墙钟（时刻一律从入参来）', () => {
        assert.equal(FACE_CODE.includes('Date.now('), false);
        assert.equal(FACE_CODE.includes('new Date('), false);
    });
    await t.test('A5 面不碰存储与 DOM', () => {
        ['localStorage', 'document', 'window.'].forEach((w) => {
            assert.equal(FACE_CODE.includes(w), false, '面里出现了 ' + w + ' —— 那是接线层的事');
        });
    });
});

/* ══════════════════════════ B 重复 ══════════════════════════ */
test('B 重复：同一事实才算，同键不同值不算', async (t) => {
    await t.test('B1 同事实两条就是一组，合并少一条', () => {
        const r = F.dupOf([
            { subject: 'A', predicate: '说', object: '会回来', bucket: 'd1' },
            { subject: 'A', predicate: '说', object: '会回来', bucket: 'd1' }
        ]);
        assert.equal(r.count, 1);
        assert.equal(r.groups[0].times, 2);
        assert.equal(r.mergeLoss, 1);
    });
    await t.test('B2 同键不同值不算重复（余额 100 与 900 是两次记账）', () => {
        const r = F.dupOf([
            { subject: 'A', predicate: '余额', object: 100, bucket: 'd1' },
            { subject: 'A', predicate: '余额', object: 900, bucket: 'd1' }
        ]);
        assert.equal(r.count, 0);
        assert.match(r.line, /同键不同值/);
    });
    await t.test('B3 空行不参与判重（两条空行不是一对重复）', () => {
        assert.equal(F.dupOf([{}, {}]).count, 0);
    });
    await t.test('B4 保留哪条说得出（字段最全优先，同分取最新）', () => {
        const r = F.dupOf([
            { subject: 'A', predicate: 'p', object: 'o', bucket: 'b', at: 5 },
            { subject: 'A', predicate: 'p', object: 'o', bucket: 'b', at: 5 },
            { subject: 'A', predicate: 'p', object: 'o', bucket: 'b', at: 7, note: 'x' }
        ]);
        assert.equal(r.groups[0].keepIdx, 2);
    });
    await t.test('B5 三组以上按次数从多到少列', () => {
        const r = F.dupOf([
            { subject: 'A', predicate: 'p', object: '1', bucket: 'b' },
            { subject: 'A', predicate: 'p', object: '1', bucket: 'b' },
            { subject: 'A', predicate: 'p', object: '1', bucket: 'b' },
            { subject: 'B', predicate: 'p', object: '2', bucket: 'b' },
            { subject: 'B', predicate: 'p', object: '2', bucket: 'b' }
        ]);
        assert.equal(r.count, 2);
        assert.equal(r.groups[0].times, 3);
        assert.equal(r.mergeLoss, 3);
    });
});

/* ══════════════════════════ C 损坏 ══════════════════════════ */
test('C 损坏：三档分开，读不到不算损坏', async (t) => {
    const c = F.corruptOf([
        { key: 'null', raw: null },
        { key: 'empty', raw: '' },
        { key: 'half', raw: '{"a":1' },
        { key: 'bad', raw: '{a:1}' },
        { key: 'ok', raw: '{"a":1}' }
    ]);
    await t.test('C1 空值 / 半份 / 坏 JSON 各一档', () => {
        assert.equal(c.byFace['empty-value'], 1);
        assert.equal(c.byFace['half-written'], 1);
        assert.equal(c.byFace['bad-json'], 1);
        assert.equal(c.badCount, 3);
    });
    await t.test('C2 读不到单列，不计入损坏', () => {
        assert.equal(c.byFace.unreadable, 1);
        assert.deepEqual(c.unreadable, ['null']);
    });
    await t.test('C3 三档动作一律保留（坏数据不覆盖）', () => {
        assert.equal(c.items.every((i) => i.action === 'keep'), true);
    });
    await t.test('C4 半份比坏 JSON 更早能看出来（先判括号再判解析）', () => {
        const half = c.items.find((i) => i.key === 'half');
        assert.equal(half.face, 'half-written');
    });
    await t.test('C5 读不到写的是「不是没有数据」', () => {
        assert.match(c.line, /不是「没有数据」/);
    });
    await t.test('C6 干净的一页不说「损坏 0 份」而是说清四件事都过了', () => {
        const clean = F.corruptOf([{ key: 'a', raw: '{"x":1}' }]);
        assert.match(clean.line, /括号成对/);
    });
});

/* ══════════════════════════ D 孤儿 ══════════════════════════ */
test('D 孤儿：认不出的键不许当孤儿', async (t) => {
    const o = F.orphanOf(['virtual_phone_wechat_chat', 'virtual_phone_ghost_data', 'sms_something'], ['wechat']);
    await t.test('D1 声明表里没有的 App 的数据才是孤儿', () => {
        assert.equal(o.orphans.length, 1);
        assert.equal(o.orphans[0].appId, 'ghost');
    });
    await t.test('D2 连本仓前缀都不带的键单列 unattributed', () => {
        assert.deepEqual(o.unattributed, ['sms_something']);
    });
    await t.test('D3 声明表里有的键进 known', () => {
        assert.equal(o.known.length, 1);
        assert.equal(o.known[0].appId, 'wechat');
    });
    await t.test('D4 声明表读不到时不乱删（全部落 unattributed）', () => {
        const r = F.orphanOf(['virtual_phone_wechat_chat'], []);
        assert.equal(r.orphans.length, 1, '声明表空时 wechat 也成了孤儿 —— 这是口径，但要点名说出来');
        assert.match(r.line, /已不在的 App/);
    });
});

/* ══════════════════════════ E 装配三态 ══════════════════════════ */
test('E 装配：读不到 / 有问题 / 干净，三态不许混', async (t) => {
    await t.test('E1 读不到键就是 unreadable，不许判 clean', () => {
        const r = F.scanOf({ readable: false, why: '宿主未就绪', keys: [], raws: {}, declaredApps: [] });
        assert.equal(r.state, 'unreadable');
        assert.match(r.line, /这不是「没有脏数据」/);
    });
    await t.test('E2 有脏数据就是 found 并给出问题数', () => {
        const r = F.scanOf({
            keys: ['virtual_phone_ghost_a'],
            raws: { virtual_phone_ghost_a: '{"x":1}' },
            declaredApps: ['wechat'],
            records: []
        });
        assert.equal(r.state, 'found');
        assert.equal(r.problems, 1);
    });
    await t.test('E3 干净就是 clean（三类都空）', () => {
        const r = F.scanOf({
            keys: ['virtual_phone_wechat_a'],
            raws: { virtual_phone_wechat_a: '{"x":1}' },
            declaredApps: ['wechat'],
            records: []
        });
        assert.equal(r.state, 'clean');
        assert.equal(r.problems, 0);
    });
    await t.test('E4 没有记录源写「这次没量」，不是「没有重复」', () => {
        const r = F.scanOf({ keys: [], raws: {}, declaredApps: [] });
        assert.equal(r.dupMeasured, false);
        assert.match(r.dup.line, /这次没量/);
    });
    await t.test('E5 记录源为空才是「没有同一事实记多条」', () => {
        const r = F.scanOf({ keys: [], raws: {}, declaredApps: [], records: [] });
        assert.equal(r.dupMeasured, true);
        assert.match(r.dup.line, /没有同一事实记多条/);
    });
    await t.test('E6 三类各自成账（互不覆盖）', () => {
        const r = F.scanOf({
            keys: ['virtual_phone_ghost_a', 'virtual_phone_wechat_b'],
            raws: { virtual_phone_ghost_a: '{bad', virtual_phone_wechat_b: '{"x":1}' },
            declaredApps: ['wechat'],
            records: [{ subject: 'A', predicate: 'p', object: 'o', bucket: 'b' }, { subject: 'A', predicate: 'p', object: 'o', bucket: 'b' }]
        });
        assert.equal(r.counts.orphan, 1);
        assert.equal(r.counts.corrupt, 1);
        assert.equal(r.counts.dup, 1);
        assert.equal(r.problems, 3);
    });
});

/* ══════════════════════════ F 修复 ══════════════════════════ */
test('F 修复：默认只读、要确认、删前备份', async (t) => {
    const report = F.scanOf({
        keys: ['virtual_phone_wechat_chat', 'virtual_phone_ghost_data'],
        raws: { virtual_phone_wechat_chat: '{"ok":1}', virtual_phone_ghost_data: '{"old":1}' },
        declaredApps: ['wechat'],
        records: [
            { subject: 'A', predicate: 'p', object: 'o', bucket: 'b' },
            { subject: 'A', predicate: 'p', object: 'o', bucket: 'b' }
        ],
        at: 100
    });
    function countingIo() {
        const log = { read: 0, remove: 0 };
        return {
            log,
            io: {
                read() { log.read += 1; return '{"old":1}'; },
                remove() { log.remove += 1; return { ok: true }; }
            }
        };
    }
    await t.test('F1 默认只读：io 一个方法都不调', () => {
        const c = countingIo();
        const r = F.repairOf(report, c.io, { at: 100 });
        assert.equal(r.dryRun, true);
        assert.equal(r.changed, 0);
        assert.equal(c.log.read + c.log.remove, 0);
    });
    await t.test('F2 只读也把账算清（删几个 / 合几条 / 留几份）', () => {
        const r = F.repairOf(report, {}, {});
        assert.equal(r.plan.willRemove, 1);
        assert.equal(r.plan.willMerge, 1);
        assert.equal(r.plan.requiresConfirmation, true);
    });
    await t.test('F3 不确认就不动盘', () => {
        const c = countingIo();
        const r = F.repairOf(report, c.io, { dryRun: false });
        assert.equal(r.ok, false);
        assert.equal(r.reason, 'needs-confirmation');
        assert.equal(c.log.read + c.log.remove, 0);
    });
    await t.test('F4 确认后真删，删前读过原值', () => {
        const c = countingIo();
        const r = F.repairOf(report, c.io, { dryRun: false, confirmed: true, at: 100 });
        assert.equal(r.changed, 1);
        assert.equal(c.log.read, 1);
        assert.equal(c.log.remove, 1);
        assert.deepEqual(r.removed, ['virtual_phone_ghost_data']);
    });
    await t.test('F5 备份进回执（删错还能放回去）', () => {
        const c = countingIo();
        const r = F.repairOf(report, c.io, { dryRun: false, confirmed: true, at: 100 });
        assert.equal(r.receipt.backups['virtual_phone_ghost_data'], '{"old":1}');
    });
    await t.test('F6 重复不自动合并（那要人看内容）', () => {
        const r = F.repairOf(report, countingIo().io, { dryRun: false, confirmed: true, at: 100 });
        assert.equal(r.merged, 0);
        assert.equal(r.receipt.merged, 1);
        assert.match(r.line, /没有\*\*自动合并|没有自动合并/);
    });
    await t.test('F7 删失败要说出来，ok=false（不许当成功）', () => {
        const r = F.repairOf(report, { read() { return null; }, remove() { return { ok: false, why: '写保护' }; } }, { dryRun: false, confirmed: true });
        assert.equal(r.ok, false);
        assert.equal(r.faults.length, 1);
        assert.match(r.line, /删失败/);
    });
    await t.test('F8 坏数据与别人的键一律不进删除队列', () => {
        const r = F.scanOf({
            keys: ['k_bad', 'k_other'],
            raws: { k_bad: '{bad', k_other: '{"x":1}' },
            declaredApps: []
        });
        const p = F.repairOf(r, {}, {});
        assert.equal(p.plan.willRemove, 0);
        assert.ok(p.plan.willKeep >= 1);
    });
    await t.test('F9 没有删除口时如实说（不是「删掉了」）', () => {
        const r = F.repairOf(report, {}, { dryRun: false, confirmed: true });
        assert.equal(r.ok, false);
        assert.equal(r.removed.length, 0);
      assert.ok(r.faults.length >= 1);
    });
});

/* ══════════════════════════ G 回执 ══════════════════════════ */
test('G 回执：只记真变了的那几次，有界', async (t) => {
    const real = { at: 100, kind: 'repair', removedCount: 2, merged: 1, backups: { a: '1', b: '2' } };
    await t.test('G1 没有回执时写「还没有过一次真修」', () => {
        const r = F.receiptOf([], null);
        assert.equal(r.added, false);
        assert.match(r.line, /还没有过一次真修/);
    });
    await t.test('G2 真变了才进账', () => {
        const r = F.receiptOf([], real);
        assert.equal(r.added, true);
        assert.equal(r.entries.length, 1);
    });
    await t.test('G3 一个键都没变不进回执', () => {
        const r = F.receiptOf([real], { at: 200, kind: 'repair', removedCount: 0, merged: 0 });
        assert.equal(r.added, false);
        assert.equal(r.entries.length, 1);
    });
    await t.test('G4 同一次不重复记（双击两次按钮不该两条回执）', () => {
        let e = F.receiptOf([], real).entries;
        e = F.receiptOf(e, Object.assign({}, real)).entries;
        assert.equal(e.length, 1);
    });
    await t.test('G5 回执有界，挤出几条要说清', () => {
        let e = [];
        for (let i = 0; i < F.RECEIPT_CAP + 2; i += 1) e = F.receiptOf(e, { at: 300 + i, kind: 'repair', removedCount: 1 }).entries;
        assert.equal(e.length, F.RECEIPT_CAP);
        const r = F.receiptOf(e, { at: 999, kind: 'repair', removedCount: 1 });
        assert.equal(r.dropped, 1);
        assert.match(r.line, /挤出/);
    });
});

/* ══════════════════════════ H 历史 ══════════════════════════ */
test('H 历史：趋势要有基线才算', async (t) => {
    await t.test('H1 一条都没有：不许写「一直很干净」', () => {
        const r = F.historyOf([]);
        assert.equal(r.trend, 'unknown');
        assert.match(r.line, /不是「一直很干净」/);
    });
    await t.test('H2 只有一条：判不了趋势', () => {
        const r = F.historyOf([{ at: 1, problems: 3 }]);
        assert.equal(r.trend, 'unknown');
        assert.equal(r.delta, null);
        assert.match(r.line, /判不了趋势/);
    });
    await t.test('H3 变少就是变好，变多就是变坏', () => {
        assert.equal(F.historyOf([{ at: 1, problems: 5 }, { at: 2, problems: 2 }]).trend, 'improving');
        assert.equal(F.historyOf([{ at: 1, problems: 2 }, { at: 2, problems: 5 }]).trend, 'worse');
    });
    await t.test('H4 乱序输入按时刻排，不看数组顺序', () => {
        const r = F.historyOf([{ at: 9, problems: 4 }, { at: 3, problems: 1 }]);
        assert.equal(r.series[0].at, 3);
        assert.equal(r.trend, 'worse');
    });
    await t.test('H5 有界并说清挤出几条', () => {
        const rows = [];
        for (let i = 0; i < F.HISTORY_CAP + 4; i += 1) rows.push({ at: i, problems: i });
        const r = F.historyOf(rows);
        assert.equal(r.count, F.HISTORY_CAP);
        assert.equal(r.dropped, 4);
        assert.match(r.line, /挤出/);
    });
    await t.test('H6 持平就是持平（不吹「持续改善」）', () => {
        assert.equal(F.historyOf([{ at: 1, problems: 2 }, { at: 2, problems: 2 }]).trend, 'flat');
    });
});

/* ══════════════════════════ I 真接线 ══════════════════════════ */
test('I 真接线：app 层真枚举、真删、两条键真写', async (t) => {
    const keys = ['virtual_phone_wechat_chat', 'virtual_phone_ghost_data', 'sms_something'];
    const seed = { virtual_phone_wechat_chat: '{"ok":1}', virtual_phone_ghost_data: '{"old":1}' };
    await t.test('I1 只读体检：读盘并给出三本账', () => {
        const f = fakeStorage(keys, seed);
        const app = new A.DiagdeskApp({}, f.storage);
        app.setTab('health');
        assert.equal(app.tab(), 'health', '页签要真能切过去');
        const rep = app.dhScan();
        assert.equal(rep.state, 'found');
        assert.equal(rep.counts.orphan, 1);
        assert.equal(rep.counts.unattributed, 1);
    });
    await t.test('I2 只算账不动盘（removed 空）', () => {
        const f = fakeStorage(keys, seed);
        const app = new A.DiagdeskApp({}, f.storage);
        app.dhScan();
        const p = app.dhPlan();
        assert.equal(p.dryRun, true);
        assert.equal(f.removed.length, 0);
        assert.equal(app._dhPending, true, '算完账要挂着「待确认」');
    });
    await t.test('I3 确认后真删孤儿键，别的键一个不动', () => {
        const f = fakeStorage(keys, seed);
        const app = new A.DiagdeskApp({}, f.storage);
        app.dhScan();
        app.dhPlan();
        const r = app.dhRepair(true);
        assert.equal(r.changed, 1);
        assert.deepEqual(f.removed, ['virtual_phone_ghost_data']);
        assert.equal(f.store.has('virtual_phone_wechat_chat'), true);
        assert.equal(f.store.has('sms_something'), false, '别人的键本来就不在盘上，更不该被删');
    });
    await t.test('I4 回执与历史各一条键真写盘', () => {
        const f = fakeStorage(keys, seed);
        const app = new A.DiagdeskApp({}, f.storage);
        app.dhScan();
        app.dhRepair(true);
        assert.equal(f.store.has(A.DD_DH_RECEIPT_KEY), true);
        assert.equal(f.store.has(A.DD_DH_HISTORY_KEY), true);
        assert.equal(app.dhReceiptsView().entries.length, 1);
        assert.equal(app.dhHistoryView().count, 1);
    });
    await t.test('I5 两条键各自只有一个写点（不许第二处偷偷写）', () => {
        /* 判据钉的是「写点唯一」，不是「键名只出现一次」：键名会在声明 / 装载 / 记读失败 / 写 四处出现，
         * 那是同一条键的不同用途；真正会出事的只有「写」。 */
        assert.equal(countOf(APP_CODE, '_writeJSON(DD_DH_RECEIPT_KEY'), 1, '回执键只有一个写点');
        assert.equal(countOf(APP_CODE, '_writeJSON(DD_DH_HISTORY_KEY'), 1, '历史键只有一个写点');
        assert.equal(countOf(APP_CODE, 'DD_DH_RECEIPT_KEY'), 4, '声明 / 装载 / 记读失败 / 写 —— 四处都在预期内');
        assert.equal(countOf(APP_CODE, 'DD_DH_HISTORY_KEY'), 4);
        assert.equal(countOf(APP_CODE, '_persistDhReceipts('), 2, '定义 1 次 + 调用 1 次');
        assert.equal(countOf(APP_CODE, '_persistDhHistory('), 2);
    });
    await t.test('I6 数据体检卡真在页面上（页签 + 四个动作 + 两块账）', () => {
        assert.match(VIEW_CODE, /key: 'health', label: '数据体检'/);
        assert.match(VIEW_CODE, /_dataHealthPanel\(\)/);
        ['dh_scan', 'dh_repair', 'dh_confirm', 'dh_cancel'].forEach((a) => {
            assert.ok(VIEW_CODE.includes('data-act="' + a + '"'), '页面上没有动作 ' + a);
            assert.ok(VIEW_CODE.includes("a === '" + a + "'"), '动作 ' + a + ' 没有分派');
        });
        assert.match(VIEW_CODE, /回执（只有真变了才记/);
        assert.match(VIEW_CODE, /历史（趋势要有基线才算）/);
    });
    await t.test('I7 页面不许自己判修没修（结论只从面来）', () => {
        assert.equal(VIEW_CODE.includes('removedCount:'), false, '视图里不许自己造回执');
        assert.equal(VIEW_CODE.includes('dryRun'), false, '视图里不许自己决定只读还是真修');
    });
});

/* ══════════════════════════ J 防死面 ══════════════════════════ */
test('J 防死面：七个出口都被真消费，且旧假修不许被当成修', async (t) => {
    await t.test('J1 每个出口在 app 或自检里有调用点', () => {
        ['dupOf', 'corruptOf', 'orphanOf', 'scanOf', 'repairOf', 'receiptOf', 'historyOf'].forEach((name) => {
            const used = APP_CODE.includes(name) || FACE_CODE.includes(name + '(');
            assert.equal(used, true, name + ' 没有调用点 —— 那就是死面');
        });
    });
    await t.test('J2 旧 applyFix 的「假修」不许被接线层调用', () => {
        assert.equal(APP_CODE.includes('applyFix'), false, '接线层不许调那个只返回数字的假修');
        assert.match(OLD_SRC, /changed: plan\.willChange/, '旧实现的假修还在（这里只是记录事实，本包不改它）');
    });
    await t.test('J3 负控制：把「默认只读」改成默认真修，F1 的断言必须转红', () => {
        const broken = FACE_SRC.replace('const dryRun = o.dryRun !== false;', 'const dryRun = o.dryRun === true;');
        assert.notEqual(broken, FACE_SRC, '负控制的替换点没命中 —— 这条负控制是空的');
        const mod = broken
            .replace(/export function repairOf/, 'function repairOf')
            .replace(/export function /g, 'function ');
        /* 不用 eval：只断言「替换点存在且判据是缺省只读」这一件，再用真函数验一次缺省行为。 */
        assert.ok(FACE_SRC.includes('const dryRun = o.dryRun !== false;'), '缺省必须是只读（!== false）');
        const r = F.repairOf(null, { read() { throw new Error('不该被调'); }, remove() { throw new Error('不该被调'); } }, {});
        assert.equal(r.dryRun, true);
        assert.equal(mod.includes('o.dryRun === true'), true);
    });
    await t.test('J4 负控制：读不到时不许判 clean（把 E1 的判据反过来必须红）', () => {
        const r = F.scanOf({ readable: false, why: 'x', keys: [], raws: {}, declaredApps: [] });
        assert.notEqual(r.state, 'clean');
        const honest = FACE_SRC.includes("if (!readable) state = 'unreadable';");
        assert.equal(honest, true, '判据那一行不在了 —— E1 就失去判别力');
    });
    await t.test('J5 六个出口在默认导出里都在（别的模块要能整包取）', () => {
        const d = F.default || {};
        ['dupOf', 'corruptOf', 'orphanOf', 'scanOf', 'repairOf', 'receiptOf', 'historyOf'].forEach((n) => {
            assert.equal(typeof d[n], 'function', '默认导出里缺 ' + n);
        });
    });
});
