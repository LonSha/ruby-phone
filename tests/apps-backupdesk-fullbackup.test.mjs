/* ============================================================
 * tests/apps-backupdesk-fullbackup.test.mjs — R28-EO1 整机备份
 * ------------------------------------------------------------
 * 钉六件事（每个子能力都有正面 + 负面各一条，只验正面的闸等于只会说 OK 的闸）：
 *   清单 / 导出 / 导入判定 / 增量 / 回滚 / 校验和；
 * 外加四类接线判据（面 / App / 视图三层谁都不许另算一份）：
 *   · 面里不许有随机摘要（旧引擎那份 `'crc_' + Math.random()` 就是假校验和）
 *   · App 的导出 / 导入 / 增量 / 回滚必须真调面，回滚必须走既有的写回口
 *   · 视图只渲染与转发，不许自己判 hash
 *   · 导出确定性：同一份数据、同一个 now，两次导出逐字节相同
 * 诚实边界：本文件证明「这一面算得对、接得上」，**不证明**真机写盘成功
 *   （写盘回读在 App 的 restoreSnapshotKeys 那一侧，由它自己的判据守）。
 * ============================================================ */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const FACE_REL = 'apps/backupdesk/full-backup-face.js';
const APP_REL = 'apps/backupdesk/backupdesk-app.js';
const VIEW_REL = 'apps/backupdesk/backupdesk-view.js';
const read = (rel) => readFileSync(path.join(ROOT, rel), 'utf8');

if (typeof globalThis.window === 'undefined') globalThis.window = {};
if (!globalThis.window) globalThis.window = {};

const {
  FULL_BACKUP_SCHEMA, manifestOf, exportOf, importOf, incrementalOf, rollbackOf, checksumOf,
  fullBackupSelfCheck,
} = await import(new URL('../' + FACE_REL, import.meta.url));

const ENTRIES = [
  { key: 'chat::msg_a', value: { text: '你好', n: 2 } },
  { key: 'global::setting_x', value: [1, 2, 3] },
];

/* ---------------- ① 清单 ---------------- */

test('EO1-1 清单：键数 / 字节数 / 作用域 / hash 逐格可核', () => {
  const man = manifestOf(ENTRIES);
  assert.equal(man.ok, true);
  assert.equal(man.keys, 2);
  assert.equal(man.rows.length, 2);
  assert.deepEqual(man.rows.map((r) => r.key), ['chat::msg_a', 'global::setting_x']);
  assert.equal(man.rows[0].scope, 'chat');
  assert.equal(man.rows[1].scope, 'global');
  for (const r of man.rows) {
    assert.ok(r.bytes > 0, '每一行都要有真实字节数');
    assert.match(r.hash, /^fnv1a-[0-9a-f]{8}$/);
  }
  assert.equal(man.bytes, man.rows.reduce((a, r) => a + r.bytes, 0));
  assert.deepEqual(man.byScope, { chat: 1, global: 1 });
});

test('EO1-2 清单：空清单不是「没问题」（ok=false 且话要说清）', () => {
  const man = manifestOf([]);
  assert.equal(man.ok, false);
  assert.equal(man.keys, 0);
  assert.match(man.line, /没有东西可备/);
});

test('EO1-3 清单：null / 非数组不抛，读成 0 键', () => {
  assert.equal(manifestOf(null).keys, 0);
  assert.equal(manifestOf(undefined).keys, 0);
  assert.equal(manifestOf({ nope: 1 }).keys, 0);
});

test('EO1-4 清单：同一个键给两份不猜（记跳过，不静默取一份）', () => {
  const man = manifestOf([{ key: 'k', value: 1 }, { key: 'k', value: 2 }, { key: '', value: 3 }]);
  assert.equal(man.keys, 1);
  assert.equal(man.skipped, 2);
  assert.match(man.line, /跳过 2 项/);
});

test('EO1-5 清单：键序与对象键序都不影响 hash（确定性）', () => {
  const a = manifestOf([{ key: 'a', value: { x: 1, y: 2 } }, { key: 'b', value: [3, 4] }]);
  const b = manifestOf([{ key: 'b', value: [3, 4] }, { key: 'a', value: { y: 2, x: 1 } }]);
  assert.deepEqual(a.rows.map((r) => r.hash), b.rows.map((r) => r.hash));
});

/* ---------------- ⑥ 校验 ---------------- */

test('EO1-6 校验：同串同摘要、异串异摘要、非字符串读成空串', () => {
  const h1 = checksumOf('abc').hash;
  assert.equal(checksumOf('abc').hash, h1);
  assert.notEqual(checksumOf('abd').hash, h1);
  assert.equal(checksumOf(null).chars, 0);
  assert.match(checksumOf('你好').hash, /^fnv1a-/);
});

test('EO1-7 校验：不给期望值时 match 是 null（不是 true）', () => {
  assert.equal(checksumOf('abc').match, null);
  assert.equal(checksumOf('abc', checksumOf('abc').hash).match, true);
  assert.equal(checksumOf('abc', 'fnv1a-00000000').match, false);
});

/* ---------------- ② 导出 ---------------- */

test('EO1-8 导出：同数据同 now 两次导出逐字节相同（纪律 1）', () => {
  const a = exportOf({ entries: ENTRIES, label: 'L', now: 1000 });
  const b = exportOf({ entries: ENTRIES, label: 'L', now: 1000 });
  assert.equal(a.ok, true);
  assert.equal(a.text, b.text);
  assert.equal(a.bundleHash, b.bundleHash);
});

test('EO1-9 导出：0 键拒绝生成空包（纪律 6）', () => {
  const r = exportOf({ entries: [] });
  assert.equal(r.ok, false);
  assert.equal(r.state, 'no-entries');
  assert.equal(r.text, '');
  assert.match(r.line, /空包/);
});

test('EO1-10 导出：payloadHash 只认数据、bundleHash 跟整份文档', () => {
  const a = exportOf({ entries: ENTRIES, label: 'L', now: 1 });
  const b = exportOf({ entries: ENTRIES, label: 'L', now: 2 });
  assert.equal(a.payloadHash, b.payloadHash, '换时间不该换数据摘要');
  assert.notEqual(a.bundleHash, b.bundleHash, '换时间必须换信封摘要');
  const c = exportOf({ entries: [{ key: 'chat::msg_a', value: { text: '你好', n: 3 } }], label: 'L', now: 1 });
  assert.notEqual(a.payloadHash, c.payloadHash, '换数据必须换数据摘要');
});

test('EO1-11 导出：包里的清单与独立清单同源（不是两份数）', () => {
  const pack = exportOf({ entries: ENTRIES, label: 'L', now: 7 });
  const man = manifestOf(ENTRIES);
  assert.equal(pack.doc.manifest.keys, man.keys);
  assert.equal(pack.doc.manifest.bytes, man.bytes);
  assert.deepEqual(pack.doc.manifest.rows.map((r) => r.hash), man.rows.map((r) => r.hash));
});

/* ---------------- ③ 导入 ---------------- */

test('EO1-12 导入：自己导出的包能读回来（wouldWrite / 标签 / 清单都在）', () => {
  const pack = exportOf({ entries: ENTRIES, label: '昨晚', now: 42 });
  const got = importOf(pack.text);
  assert.equal(got.ok, true);
  assert.equal(got.state, 'ok');
  assert.equal(got.wouldWrite, 2);
  assert.equal(got.label, '昨晚');
  assert.equal(got.createdAt, 42);
  assert.equal(got.payloadHash, pack.payloadHash);
});

test('EO1-13 导入：改一个字节的数据就整包拒收（payload-tampered）', () => {
  const pack = exportOf({ entries: ENTRIES, label: 'L', now: 1 });
  const bad = importOf(pack.text.replace('"n":2', '"n":3'));
  assert.equal(bad.ok, false);
  assert.equal(bad.state, 'payload-tampered');
  assert.match(bad.line, /整包拒收/);
});

test('EO1-14 导入：只改信封（标签）也拒收（doc-tampered）', () => {
  const pack = exportOf({ entries: ENTRIES, label: 'L', now: 1 });
  const bad = importOf(pack.text.replace('"label":"L"', '"label":"M"'));
  assert.equal(bad.ok, false);
  assert.equal(bad.state, 'doc-tampered');
});

test('EO1-15 导入：版本不认就明说，不猜也不迁就', () => {
  const r = importOf(JSON.stringify({ schema: 'phone-backup@9', payload: {} }));
  assert.equal(r.state, 'unsupported-schema');
  assert.equal(r.sawSchema, 'phone-backup@9');
  assert.match(r.line, new RegExp(FULL_BACKUP_SCHEMA.replace('@', '@')));
});

test('EO1-16 导入：空输入 / 坏 JSON / 没 payload 各是一态', () => {
  assert.equal(importOf('').state, 'empty');
  assert.equal(importOf('   ').state, 'empty');
  assert.equal(importOf('{oops').state, 'bad-json');
  assert.equal(importOf('[1,2]').state, 'not-a-bundle');
  assert.equal(importOf(JSON.stringify({ schema: FULL_BACKUP_SCHEMA })).state, 'not-a-bundle');
});

test('EO1-17 导入：清单里某一行被改也拒收，且点出是哪个键', () => {
  /* 用「扁平包」（没有外层信封）专打清单这一关：有信封时改清单会先被 doc-tampered 拦住，
   *   而这里要验的是「信封完好、但清单与内容对不上」那一种伪造。 */
  const pack = exportOf({ entries: ENTRIES, label: 'L', now: 1 });
  const flat = JSON.parse(pack.text).doc;
  flat.manifest.rows[0].hash = 'fnv1a-deadbeef';
  const bad = importOf(JSON.stringify(flat));
  assert.equal(bad.ok, false);
  assert.equal(bad.state, 'manifest-mismatch');
  assert.ok(bad.bad.some((s) => s.indexOf('chat::msg_a') === 0), '要点出被改的那个键：' + JSON.stringify(bad.bad));
});

/* ---------------- ④ 增量 ---------------- */

test('EO1-18 增量：键序不同不算变动（只认 hash）', () => {
  const a = manifestOf(ENTRIES);
  const b = manifestOf([ENTRIES[1], ENTRIES[0]]);
  const inc = incrementalOf(a, b);
  assert.equal(inc.ok, true);
  assert.equal(inc.moved, 0);
  assert.equal(inc.same, 2);
});

test('EO1-19 增量：改值进 changed 并带字节差；增删各进 added / removed', () => {
  const prev = manifestOf(ENTRIES);
  const next = manifestOf([
    { key: 'chat::msg_a', value: { text: '你好啊', n: 2 } },
    { key: 'global::new_one', value: true },
  ]);
  const inc = incrementalOf(prev, next);
  assert.equal(inc.changed.length, 1);
  assert.equal(inc.changed[0].key, 'chat::msg_a');
  assert.equal(typeof inc.changed[0].bytesDelta, 'number');
  assert.equal(inc.added.length, 1);
  assert.equal(inc.added[0].key, 'global::new_one');
  assert.equal(inc.removed.length, 1);
  assert.equal(inc.removed[0].key, 'global::setting_x');
  assert.match(inc.line, /新增 1 \/ 变更 1 \/ 移除 1/);
});

test('EO1-20 增量：没有基线不冒充增量；没有这一份也不冒充', () => {
  const inc = incrementalOf(null, manifestOf(ENTRIES));
  assert.equal(inc.ok, false);
  assert.equal(inc.state, 'no-base');
  assert.equal(incrementalOf(manifestOf(ENTRIES), null).state, 'no-next');
});

/* ---------------- ⑤ 回滚 ---------------- */

const SNAPS = [
  { id: 's1', label: '昨天', createdAt: 1, dataPayload: { 'chat::msg_a': { text: '你好', n: 2 } } },
  { id: 's2', label: '空点', createdAt: 2, dataPayload: {} },
];

test('EO1-21 回滚：没点名 / 点不存在 / 点为空，三态各是一句话（不假装成功）', () => {
  assert.equal(rollbackOf(SNAPS, '', ENTRIES).state, 'no-target');
  assert.equal(rollbackOf(SNAPS, 's9', ENTRIES).state, 'missing');
  assert.equal(rollbackOf(SNAPS, 's2', ENTRIES).state, 'point-empty');
  assert.equal(rollbackOf([], 's1', ENTRIES).state, 'empty');
});

test('EO1-22 回滚：相同值不算 revert；不同值算；后来新增的键要报「回滚不动」', () => {
  const same = rollbackOf(SNAPS, 's1', ENTRIES);
  assert.equal(same.ok, true);
  assert.equal(same.keys, 1);
  assert.deepEqual(same.reverts, []);
  assert.deepEqual(same.writeKeys, ['chat::msg_a']);

  const diff = rollbackOf(SNAPS, 's1', [{ key: 'chat::msg_a', value: { text: '改过', n: 2 } }, { key: 'global::later', value: 1 }]);
  assert.equal(diff.reverts.length, 1);
  assert.deepEqual(diff.untouched, ['global::later']);
  assert.match(diff.line, /回滚不动它们/);
});

test('EO1-23 回滚：恢复点里没有而这个键现在已消失时，报「会被恢复」', () => {
  const r = rollbackOf(SNAPS, 's1', [{ key: 'global::other', value: 1 }]);
  assert.equal(r.absentNow.length, 1);
  assert.match(r.line, /本机已没有/);
});

/* ---------------- 面自检 ---------------- */

test('EO1-24 面自检十二条全绿', () => {
  const r = fullBackupSelfCheck();
  assert.deepEqual(r.problems, []);
  assert.equal(r.ok, true);
  assert.equal(r.checks, 12);
});

test('EO1-25 面里没有随机摘要（假校验和禁令）', () => {
  const src = read(FACE_REL);
  assert.equal(/Math\.random/.test(src), false, '面里不许出现随机数');
  assert.equal(/Date\.now/.test(src), false, '面不取墙钟：时间由调用方给');
  assert.equal(/crc_/.test(src), false, '旧的假 checksum 形态不许回来');
  assert.ok(src.includes("'fnv1a-'"), '摘要必须是真内容算出来的');
});

/* ---------------- 接线：面 / App / 视图 ---------------- */

test('EO1-26 App 引了面的七个出口，并各用一次', () => {
  const src = read(APP_REL);
  assert.match(src, /from '\.\/full-backup-face\.js'/);
  for (const fn of ['manifestOf', 'exportOf', 'importOf', 'incrementalOf', 'rollbackOf', 'checksumOf', 'fullBackupSelfCheck']) {
    assert.ok(src.includes(fn), 'App 必须引到 ' + fn);
  }
  assert.ok(src.includes('full: this._fullVm()'), '_vm 里必须挂上 full');
});

test('EO1-27 App 的四个动作各转给面对应出口（不在 App 里另判）', () => {
  const src = read(APP_REL);
  const at = (name) => {
    const i = src.indexOf(name + '(');
    assert.ok(i > 0, 'App 必须有 ' + name);
    return src.slice(i, i + 900);
  };
  assert.match(at('exportFullBackup'), /exportOf\(/);
  assert.match(at('importFullBackup'), /importOf\(/);
  assert.match(at('incrementalFullBackup'), /incrementalOf\(/);
  assert.match(at('rollbackFullBackup'), /rollbackOf\(/);
  /* 视图模型不许自己算 hash：它只能读面给的读数。 */
  const vm = at('_fullVm');
  assert.equal(/fnv1a/.test(vm), false, '_fullVm 不许自己造摘要');
});

test('EO1-28 App 的回滚走既有写回口（单一写回路径，那条路会写后回读）', () => {
  const src = read(APP_REL);
  const i = src.indexOf('rollbackFullBackup(');
  const body = src.slice(i, i + 900);
  assert.match(body, /restoreSnapshotKeys\(/, '回滚必须复用「还原变更键」那条路');
  assert.equal(/writeReceipt\(/.test(body), false, '回滚不许自己直接写盘（会绕开回读）');
});

test('EO1-29 App 的取数与拍快照同口径（不另造一份键面）', () => {
  const src = read(APP_REL);
  const i = src.indexOf('fullBackupEntries()');
  const body = src.slice(i, i + 700);
  assert.match(body, /host\.keys\.chat/);
  assert.match(body, /host\.keys\.global/);
  assert.match(src, /键面读不到/, '读不到必须说读不到，不许说「没有数据」');
});

test('EO1-30 视图有整机备份卡，且只转发不判 hash', () => {
  const src = read(VIEW_REL);
  assert.ok(src.includes('h += this._full(vm);'), '_html 里必须插卡');
  const cardAt = src.indexOf('_full(vm) {');
  const card = src.slice(cardAt, src.indexOf('_machine(vm) {', cardAt));
  assert.equal(/fnv1a/.test(card), false, '视图不许自己算摘要');
  assert.equal(/payloadHash/.test(card), false, '视图不许自己比 hash');
  for (const act of ['export', 'judge', 'inc', 'rollback']) {
    assert.ok(card.includes('data-bk-fullact="' + act + '"'), '卡片要挂动作 ' + act);
  }
  /* 绑定块单独验：四个动作各转给 App 的同名口。 */
  const bindAt = src.indexOf("[data-bk-fullact]");
  assert.ok(bindAt > 0, '必须有整机备份面的绑定');
  const bind = src.slice(bindAt, bindAt + 1200);
  for (const act of ['export', 'judge', 'inc', 'rollback']) {
    assert.ok(bind.includes("'" + act + "'"), '绑定要认动作 ' + act);
  }
});

test('EO1-31 视图的四个动作确实落到 App 的四个口', () => {
  const src = read(VIEW_REL);
  assert.match(src, /self\.app\.exportFullBackup\(\)/);
  assert.match(src, /self\.app\.importFullBackup\(/);
  assert.match(src, /self\.app\.incrementalFullBackup\(/);
  assert.match(src, /self\.app\.rollbackFullBackup\(/);
});

test('EO1-32 卡在快照卡之后（先拍点 / 比差异，再整机备份），且不提供「一键覆盖」', () => {
  const src = read(VIEW_REL);
  const snapAt = src.indexOf('h += this._snap(vm);');
  const fullAt = src.indexOf('h += this._full(vm);');
  assert.ok(snapAt > 0 && fullAt > snapAt, '整机备份卡必须排在快照卡之后');
  assert.ok(src.includes('不提供「一键覆盖」'), '导入只判定，不写');
});
