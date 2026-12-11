/* ============================================================================
 * cheat-1128.test.mjs — 金手指「1128 更新包」批次判据
 *
 * 【本批与前几批的差别，是这条判据存在的理由】
 *   1108 是增量包（37 包）、1120 是整包重写（新增 27 + 授权改写 126）。
 *   1128 是**纯增量更新包**：22 条按 `·` 归并后 13 包，与库内 230 包逐名比对
 *   **同名 0 包**（一个已存在的名字都没有）。于是落库只有一件事：追加 ch231–ch243。
 *   这类批次最危险的不是「加错」，而是**加的时候顺手动了旧包**：
 *   id 重排、正文被同源重写、索引与正文错位，任何一条都不会当场报错。
 *
 * 量什么：
 *   A 台账与库规模自洽（230 + 13 = 243，新增段 id 连续且紧接旧库末尾）
 *   B 新增 13 包逐包对台账（md5 + 六元数据）+ 家族归并形态 + 源形态判定忠实
 *   C ★ 旧 230 包**零漂移**：逐包 md5 必须等于「三本历史台账 + 授权改写链」的期望值
 *   D 索引同源 / 分片形状（每片 6 包，末片余数）
 *   E 负控制（假账必红 / 篡改一字必红）+ 脚本可复现锚点 + 验证边界声明
 *
 * 【验证边界（如实，不许含混）】
 *   本判据只证明**数据入库正确**：包数、id 次序、正文 md5、索引同源、分片形状。
 *   它**无真机**验证：没在手机上点过金手指 App、没跑过幸运转盘抽卡动画、
 *   没验证装配上限 1–5 的交互、也没验证注入后模型的实际表现 ——
 *   这些**不能保证**由此判据推得。真机与模型侧验收另立条目，不在本文件声称。
 * ========================================================================== */
'use strict';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const md5 = (s) => crypto.createHash('md5').update(String(s), 'utf8').digest('hex');
const imp = async (rel) => import(pathToFileURL(path.join(ROOT, rel)).href + '?t=' + Date.now());
const { cheatPacks, CHEAT_PART_COUNT } = await imp('data/cheats.js');
const { cheatIndex } = await imp('data/cheat-index.js');
const LEDGER = JSON.parse(read('tests/audit/cheat-packs-1128.json'));
const L1108 = JSON.parse(read('tests/audit/cheat-packs-1108.json'));
const L1120 = JSON.parse(read('tests/audit/cheat-packs-1120.json'));
const FROZEN = JSON.parse(read('tests/audit/cheat-packs-before-v3160.json'));
const AUTH = JSON.parse(read('tests/audit/cheat-rewrite-authorizations.json'));
const BY_ID = new Map(cheatPacks.map((p) => [p.id, p]));
const PACKS_PER_PART = 6;
/* 台账对拍抽成纯函数，供 E 组的负控制复用 */
function ledgerDrift(ledger, packs) {
  const m = new Map(packs.map((p) => [p.id, p]));
  const bad = [];
  for (const row of ledger.packs) {
    const p = m.get(row.id);
    if (!p) { bad.push(row.id + ':missing'); continue; }
    for (const k of ['name', 'quality', 'chars', 'sub', 'type', 'desc']) if (p[k] !== row[k]) bad.push(row.id + '.' + k);
    if (md5(p.content) !== row.contentMd5) bad.push(row.id + ':md5');
  }
  return bad;
}
/* 旧包期望表 = 三本历史台账 → 叠加授权改写。与 merge-cheats-1128.mjs 的
 *   buildExpectedMd5 同口径（脚本侧落库前先算一遍，这里在**落库后**再算一遍）。 */
function expectedOldMd5() {
  const exp = new Map();
  for (const row of FROZEN.packs) exp.set(row.id, row.contentMd5);
  for (const row of L1108.packs) exp.set(row.id, row.contentMd5);
  for (const row of L1120.packs) exp.set(row.id, row.contentMd5);
  for (const row of AUTH.rewrites) exp.set(row.id, row.toMd5);
  return exp;
}
/* ---------------- A 组：规模自洽 ---------------- */
test('A1 台账自洽：230 + 13 = 243，且与库内实数一致', () => {
  assert.equal(LEDGER.beforeCount, 230, '本批入库前 230 包');
  assert.equal(LEDGER.addedCount, 13, '本批新增 13 包');
  assert.equal(LEDGER.totalCount, 243, '入库后 243 包');
  assert.equal(cheatPacks.length, JSON.parse(read('tests/audit/cheat-packs-1205.json')).totalCount, '当前库规模');
  assert.equal(CHEAT_PART_COUNT, Math.ceil(243 / PACKS_PER_PART), '分片数 = ceil(243/6)');
});
test('A2 新增段 id 连续 ch231–ch243，紧接旧库末尾、不插队不撞号', () => {
  assert.equal(LEDGER.packs.length, 13);
  assert.equal(LEDGER.packs[0].id, 'ch231');
  assert.equal(LEDGER.packs.at(-1).id, 'ch243');
  LEDGER.packs.forEach((row, i) => {
    assert.equal(row.id, 'ch' + String(231 + i).padStart(3, '0'), '新增段 id 连续 @' + i);
    assert.equal(cheatPacks[230 + i].id, row.id, '新增段必须紧接旧库末尾 @' + i);
  });
  assert.equal(new Set(cheatPacks.map((p) => p.id)).size, cheatPacks.length, 'id 唯一');
});
/* ---------------- B 组：新增逐包对台账 + 形态 ---------------- */
test('B1 ★ 新增 13 包逐包对台账（md5 + 六元数据零漂移）', () => {
  assert.deepEqual(ledgerDrift(LEDGER, cheatPacks), [], '台账/正文漂移项');
});
test('B2 新增包元数据自证：chars 忠实、品阶按分档、desc 非空', () => {
  const BANDS = [[6000, '神话'], [4500, '传说'], [3500, '史诗'], [2600, '稀有'], [1800, '优秀'], [0, '普通']];
  const qualityOf = (n) => BANDS.find(([t]) => n >= t)[1];
  for (const row of LEDGER.packs) {
    const p = BY_ID.get(row.id);
    assert.equal(p.chars, String(p.content).length, p.id + ' chars 忠实');
    assert.equal(p.quality, qualityOf(p.chars), p.id + ' 品阶分档');
    assert.ok(p.sub >= 1, p.id + ' sub 下限');
    assert.ok(typeof p.content === 'string' && p.content.length > 0, p.id + ' 正文非空');
    assert.ok(p.desc.length > 0 && p.desc.length <= 61, p.id + ' desc 形态 ' + p.desc.length);
  }
});
test('B3 ★ 家族归并：9 组「主条 + ·详解」合 1 包（sub=2），不拆半套', () => {
  const families = ['巫祭', '神灵', '牧民', '调查员', '驾驶员', '侠盗', '超能力者', '恶灵', '科学家'];
  for (const name of families) {
    const hit = cheatPacks.filter((p) => p.name === name);
    assert.equal(hit.length, 1, name + ' 只许存在 1 包，实测 ' + hit.length);
    assert.equal(hit[0].sub, 2, name + ' 应为「主条 + 详解」合 1（sub=2）');
    assert.ok(String(hit[0].content).startsWith('<' + name + '>'), name + ' 正文须以主条标签开头');
    assert.ok(String(hit[0].content).includes(name + '·'), name + ' 正文须含详解子条，实测缺');
  }
  const singles = ['万界广告窗', '拾取万象', '善意对比', '说书人'];
  for (const name of singles) {
    const hit = cheatPacks.filter((p) => p.name === name);
    assert.equal(hit.length, 1, name + ' 只许存在 1 包');
    assert.equal(hit[0].sub, 1, name + ' 是单条包（sub=1）');
  }
  /* 22 条 = 9×2 + 4 单条：两条不等式一起锁住「既没漏归并、也没把单条拆开」 */
  assert.equal(LEDGER.source.entries, 22, '源条数');
  assert.equal(LEDGER.source.mergedPacks, 13, '归并后包数');
});
test('B4 源形态判定忠实：22/22 条 disable=true ⇒ 登记权能，不在数据层替玩家决定生效', () => {
  assert.equal(LEDGER.source.allDisabled, true, '源 22 条全部 disable=true');
  /* 形态判定的后果：这批包进库是「可抽可装的目录」，不是「默认生效的人设」。
   *   数据层不得因此改写正文（去掉标签、补默认值）——正文必须原样以 <名称> 开头。 */
  for (const row of LEDGER.packs) {
    const p = BY_ID.get(row.id);
    assert.ok(String(p.content).startsWith('<' + p.name + '>'), p.id + ' 正文须原样以 <名称> 开头');
  }
  /* 源文件指纹留痕：cleanOnExit 会清附件，真源对照只能靠仓内台账 */
  assert.equal(LEDGER.source.md5, '5c9f08e040681cefb0193b5f0725c363', '源包 md5');
  assert.equal(LEDGER.source.chars, 59171, '源归并后总字数');
});
/* ---------------- C 组：旧 230 包零漂移 ---------------- */
test('C1 ★ 旧 230 包逐包零漂移（md5＝历史三台账叠加授权改写链）', () => {
  const exp = expectedOldMd5();
  const bad = [];
  for (const [id, want] of exp) {
    const p = BY_ID.get(id);
    if (!p) { bad.push(id + ':missing'); continue; }
    if (md5(p.content) !== want) bad.push(id + ':md5');
  }
  assert.deepEqual(bad, [], '★ 旧包正文漂移：' + bad.slice(0, 6).join(', '));
  assert.ok(exp.size >= 230, '期望表须覆盖旧库全部 230 包，实测 ' + exp.size);
  /* 件数自证：三本台账 + 授权链的去重并集必须正好等于旧库规模 */
  assert.equal(exp.size, 230, '历史链覆盖的旧包数');
});
test('C2 本批不改写任何旧包（revisions 为空，授权台账条数不变）', () => {
  assert.equal(LEDGER.revisions.length, 0, '本批同名改写 0 条');
  assert.equal(LEDGER.revisedAppliedCount, 0);
  assert.equal(LEDGER.revisedHeldCount, 0);
  assert.equal(AUTH.count, 126, '授权改写台账仍是 1120 批那 126 条，本批一条没加');
});
/* ---------------- D 组：索引同源 / 分片形状 ---------------- */
test('D1 轻量索引与正文同源（逐字段全量）', () => {
  assert.equal(cheatIndex.length, cheatPacks.length);
  cheatIndex.forEach((r, i) => {
    const p = cheatPacks[i];
    assert.equal(r.id, p.id, '索引 id 次序 @' + i);
    for (const k of ['name', 'quality', 'chars', 'sub', 'type', 'desc']) assert.equal(r[k], p[k], r.id + '.' + k);
  });
});
test('D2 分片形状：每片 6 包，末片余数正确且收尾正好是库末包', () => {
  const dir = path.join(ROOT, 'data', 'cheats');
  const files = fs.readdirSync(dir).filter((f) => /^part-\d+\.js$/.test(f)).sort();
  assert.equal(files.length, CHEAT_PART_COUNT, '磁盘分片数');
  const rest = cheatPacks.length % PACKS_PER_PART || PACKS_PER_PART;
  const last = fs.readFileSync(path.join(dir, files.at(-1)), 'utf8');
  const packLines = last.split('\n').filter((l) => l.startsWith('{"id":'));
  assert.equal(packLines.length, rest, '末片包数');
  const firstOfLast = 'ch' + String(cheatPacks.length - rest + 1).padStart(3, '0');
  const lastId = 'ch' + String(cheatPacks.length).padStart(3, '0');
  assert.ok(packLines[0].startsWith('{"id":"' + firstOfLast), '末片起始 id 应为 ' + firstOfLast);
  assert.ok(packLines.at(-1).startsWith('{"id":"' + lastId), '末片收尾 id 应为 ' + lastId);
});
/* ---------------- E 组：负控制与可复现 ---------------- */
test('E1 ★ 负控制：台账任一 md5 改成假值，同一断言必红（内存态，不碰真源）', () => {
  const bad = { ...LEDGER, packs: LEDGER.packs.map((p, i) => (i === 0 ? { ...p, contentMd5: 'deadbeef' } : p)) };
  assert.notDeepEqual(ledgerDrift(bad, cheatPacks), [], '假账必须被抓');
  assert.deepEqual(ledgerDrift(LEDGER, cheatPacks), [], '原版对照必须全绿');
});
test('E2 ★ 负控制：把某新包正文改一个字，逐包对拍必红（证明判据真读正文）', () => {
  const id = LEDGER.packs[0].id;
  const tampered = cheatPacks.map((p) => (p.id === id ? { ...p, content: p.content + 'x' } : p));
  assert.notDeepEqual(ledgerDrift(LEDGER, tampered), [], '篡改正文必须被抓');
});
test('E3 合并脚本可复现锚点（历史链闸门 / 原子写 / 幂等 / 回读自证）', () => {
  const src = read('scripts/merge-cheats-1128.mjs');
  assert.ok(src.includes('merge-cheats-1128.mjs'), '脚本自述');
  assert.ok(/历史链自证通过/.test(src), '落库前先验「历史快照 + 授权链」');
  assert.ok(/buildExpectedMd5/.test(src), '链式期望必须函数化');
  assert.ok(/默认只登记不落库/.test(src), '增量批默认不动旧包（同名正文不同只登记）');
  assert.ok(/--apply-revisions/.test(src), '改写落库必须显式开关');
  assert.ok(/atomicWrite/.test(src), '产物原子写');
  assert.ok(/幂等/.test(src), '幂等纪律');
  assert.ok(/回读自证失败/.test(src), '写后有回读自证');
  assert.ok(/cheat-packs-1128\.json/.test(src), '产出台账');
});
test('E4 ★ 验证边界如实留痕（不承诺未做的验证）', () => {
  const self = read('tests/cheat-1128.test.mjs');
  for (const frag of ['纯增量更新包', '无真机', '不能保证']) assert.ok(self.includes(frag), '缺边界声明：' + frag);
  /* 【自指陷阱】禁词若整串写在文件里，read() 必然命中，判据会永远红且看起来像真抓到了。
   *   所以它只能在运行时拼接。 */
  const forbidden = '已' + '验证真机';
  assert.ok(!self.includes(forbidden), '不许声明未做的真机' + '验证');
});