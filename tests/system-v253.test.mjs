// system-v253.test.mjs -- [v2.53.0] 世界账本 App
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { withRouteSurface, routeSurface, readRepoTable, LAZY_ROUTE_TABLE_REL } from './_lazy_routes.mjs';
const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, '..');
const _readRaw = (p) => readFileSync(resolve(root, p), 'utf-8');
const read = withRouteSurface(_readRaw, root);
const manifest = JSON.parse(read('manifest.json'));

test('A1 ledger-data exports', async () => {
  const mod = await import('../apps/ledger/ledger-data.js');
  assert.ok(mod.LEDGER_REASONS);
  assert.ok(mod.readLedgerFace);
  assert.ok(mod.projectLedger);
  assert.ok(mod.ledgerPromptBlock);
  assert.ok(mod.defaultLedgerSettings);
});
test('A2 ledger-app exports LedgerApp', () => {
  const src = read('apps/ledger/ledger-app.js');
  assert.match(src, /export class LedgerApp/);
});
test('A3 ledger-view exports LedgerView', () => {
  const src = read('apps/ledger/ledger-view.js');
  assert.match(src, /export class LedgerView/);
});
test('A4 ledger.css exists', () => {
  const src = read('apps/ledger/ledger.css');
  assert.match(src, /lg-root/);
});
test('A5 phone.css has .lg- segment', () => {
  const src = read('phone.css');
  assert.match(src, /\.lg-root/);
  assert.match(src, /\.lg-face-ok/);
});
test('A6 ledger 入口已并入 asset（宿主已注册 + 本体在盘 + 别名真源可查）', async () => {
  /* [R30 · 合并第 2 组] 入口收敛、模块本体一行不删：
   *   `id: 'ledger'` 不再出现在桌面注册表（入口数只许降），改由 asset 宿主挂页签。
   *   判据不删、只换规格：被并的 App 仍必须能「查得到宿主、宿主自己已注册、本体在盘」。 */
  const { mergedHostOf, mergedTabOf, mergedHomeDirOf } = await import('../config/app-merge-aliases.js');
  assert.equal(mergedHostOf('ledger'), 'asset', 'ledger 的宿主是 asset（单值，禁链式）');
  assert.equal(mergedTabOf('ledger'), 'ledger', '宿主上确实有这一档页签（投了必须到）');
  const appsSrc = read('config/apps.js');
  assert.match(appsSrc, /id: 'asset'/);
  assert.doesNotMatch(appsSrc, /id: 'ledger'/);
  const dir = mergedHomeDirOf('ledger');
  assert.equal(dir, 'apps/ledger');
  assert.ok(existsSync(resolve(root, dir, 'ledger-app.js')), '模块本体不得删（功能不少）');
  assert.ok(existsSync(resolve(root, dir, 'ledger-view.js')));
});
test('A7 storage has ledger pattern', () => {
  const src = read('config/storage.js');
  assert.match(src, /ledger_/);
});

test('B1 bridge_absent (no probe)', async () => {
  const { readLedgerFace, LEDGER_REASONS } = await import('../apps/ledger/ledger-data.js');
  assert.equal(readLedgerFace(null), LEDGER_REASONS.bridge_absent);
  assert.equal(readLedgerFace({ hasBridge: false }), LEDGER_REASONS.bridge_absent);
});
test('B2 no_snapshot', async () => {
  const { readLedgerFace, LEDGER_REASONS } = await import('../apps/ledger/ledger-data.js');
  assert.equal(readLedgerFace({ hasBridge: true, hasSnapshot: false }), LEDGER_REASONS.no_snapshot);
});
test('B3 no_ledger_face (undefined/null)', async () => {
  const { readLedgerFace, LEDGER_REASONS } = await import('../apps/ledger/ledger-data.js');
  assert.equal(readLedgerFace({ hasBridge: true, hasSnapshot: true, ledger: null }), LEDGER_REASONS.no_ledger_face);
  assert.equal(readLedgerFace({ hasBridge: true, hasSnapshot: true, ledger: undefined }), LEDGER_REASONS.no_ledger_face);
});
test('B4 no_worldaxis (reader-unavailable/not-mounted/disabled/refused)', async () => {
  const { readLedgerFace, LEDGER_REASONS } = await import('../apps/ledger/ledger-data.js');
  for (const r of ['reader-unavailable', 'not-mounted', 'disabled', 'refused']) {
    assert.equal(readLedgerFace({ hasBridge: true, hasSnapshot: true, ledger: { ok: false, reason: r } }), LEDGER_REASONS.no_worldaxis, r);
  }
});
test('B5 empty (ok:false other reason)', async () => {
  const { readLedgerFace, LEDGER_REASONS } = await import('../apps/ledger/ledger-data.js');
  assert.equal(readLedgerFace({ hasBridge: true, hasSnapshot: true, ledger: { ok: false, reason: 'no-ledger' } }), LEDGER_REASONS.empty);
});
test('B6 ready', async () => {
  const { readLedgerFace, LEDGER_REASONS } = await import('../apps/ledger/ledger-data.js');
  assert.equal(readLedgerFace({ hasBridge: true, hasSnapshot: true, ledger: { ok: true } }), LEDGER_REASONS.ready);
});
test('B7 projectLedger full', async () => {
  const { projectLedger } = await import('../apps/ledger/ledger-data.js');
  const p = projectLedger({ ok: true, reason: '', describe: '三方对读完成', counts: { currents: 12, facts: 30, people: 4, opinionCanon: 5, opinionForum: 3 }, gap: { verdict: 'gapped', notMarkedCount: 2 }, peopleDiff: { mismatched: [1, 2] }, at: 123 });
  assert.equal(p.ok, true);
  assert.equal(p.counts.currents, 12);
  assert.equal(p.counts.opinion, 8);
  assert.equal(p.gap.notMarkedCount, 2);
  assert.equal(p.peopleMismatch, 2);
});
test('B8 projectLedger null-safe', async () => {
  const { projectLedger } = await import('../apps/ledger/ledger-data.js');
  assert.equal(projectLedger(null).ok, false);
  assert.equal(projectLedger({}).counts, null);
});
test('B9 promptBlock empty when not ok', async () => {
  const { ledgerPromptBlock } = await import('../apps/ledger/ledger-data.js');
  assert.equal(ledgerPromptBlock(null), '');
  assert.equal(ledgerPromptBlock({}), '');
  assert.equal(ledgerPromptBlock({ ok: false, reason: 'x' }), '');
});
test('B10 promptBlock valid includes counts', async () => {
  const { ledgerPromptBlock } = await import('../apps/ledger/ledger-data.js');
  const blk = ledgerPromptBlock({ ok: true, describe: 'D', counts: { currents: 1, facts: 2, people: 3, opinionCanon: 4, opinionForum: 1 }, gap: { verdict: 'gapped', notMarkedCount: 5 } });
  assert.ok(blk.includes('世界账本'));
  assert.ok(blk.includes('暗流 1'));
  assert.ok(blk.includes('未外供缺口'));
});

test('C1 wechat has ledgerApp', () => {
  const src = read('apps/wechat/chat-view.js');
  assert.match(src, /ledgerApp/);
  assert.match(src, /SYSTEM \(世界账本\)/);
});
test('C2 index.js 3 onChatChanged', () => {
  const src = read('index.js');
  const tbl = (src.match(/ST_PHONE_REBIND_APP_KEYS = \[([\s\S]*?)\];/) || [])[1] || '';
  assert.ok(tbl.includes("'ledgerApp'"));
  assert.equal((src.match(/rebindLazyApps\(\);/g) || []).length, 3);
});
test('C3 ledger 旧入口仍可达（index.js 别名重定向 → asset 宿主真挂载）', () => {
  /* [R30 · 合并第 2 组] 原判据查 `index.js` 有 `appId === 'ledger'` 的懒加载分支。
   *   合并后它不再有独立路由，改在咽喉处被改写成 `{ appId: 'asset', tab: 'ledger' }`；
   *   规格换成两段实证：① index.js 真做了改写（不是注释自述）；② asset 宿主真 import
   *   并挂 LedgerApp、页签表里真有 ledger 档 —— 「投了必须到」，不靠声明。 */
  const idx = read('index.js');
  assert.match(idx, /mergedHostOf\(appId\)/);
  /* [R30 · 第 26~28 组] 咽喉处的写法从「单跳落点」升级为「整条链落点」
   *   （宿主可以套宿主：diagdesk → diagnose → settings）。断言同步换成新表达式本身，
   *   仍要求「真做了改写」，不放宽成「有注释提到就算」。 */
  assert.match(idx, /e\.detail\.appId = _chain\.host \|\| _mergedHost/);
  const assetSrc = read('apps/asset/asset-app.js');
  assert.match(assetSrc, /import \{ LedgerApp \} from '\.\.\/ledger\/ledger-app\.js'/);
  assert.match(assetSrc, /\{ id: 'ledger', label:/);
  assert.match(assetSrc, /sub\.render\(body\)/);
});

test('D1 version format (latest pinned by newest suite)', () => {
  const v = String(manifest.version);
  assert.match(v, /^\d+\.\d+\.\d+$/, 'got ' + v);
});
test('D2 ST_PHONE_VERSION matches manifest', () => {
  const src = read('index.js');
  const m = src.match(/const ST_PHONE_VERSION = '([^']+)'/);
  assert.ok(m, 'ST_PHONE_VERSION not found');
  assert.equal(m[1], String(manifest.version));
});
test('D3 update-log head = current version', () => {
  const log = JSON.parse(read('update-log.json'));
  assert.equal(String(log.latest), String(manifest.version));
  assert.equal(String(Object.keys(log.versions)[0]), String(manifest.version));
});
test('D4 current-update items match log', () => {
  const src = read('index.js');
  const log = JSON.parse(read('update-log.json'));
  const logItems = log.versions[String(manifest.version)].items;
  const m = src.match(/const ST_PHONE_CURRENT_UPDATE = \{([\s\S]*?)\n\};/);
  assert.ok(m, 'current-update block not found');
  // [v2.69.0 修复] 原用 /"([^"]+)"/g 全局取引号内容：条目内自带引号（如 ".get(\"active\")"）
  //   会把一条 item 劈成多段 ⇒ strs 错位 ⇒ 假红灯。改为逐行 JSON.parse 真解析字符串字面量。
  const strs = m[1].split('\n').map((l) => l.trim())
    .filter((l) => l.startsWith('"'))
    .map((l) => JSON.parse(l.replace(/,\s*$/, '')))
    .filter((s) => s !== log.versions[String(manifest.version)].date);
  // [v3.54.0] 公告块为累积式（历版本 items 新在前），当版 items 是公告块头部前缀：
  //   原判据 strs.length === logItems.length 假设公告块只含当版（全量相等），累积后必红。
  //   改包含式：当版 items 必须逐字出现在公告块内。
  assert.ok(strs.length >= logItems.length, '公告块条目数不得少于当版');
  for (let i = 0; i < logItems.length; i++) assert.ok(strs.includes(logItems[i]), '当版 item 未逐字出现在公告块: ' + logItems[i].slice(0, 30));
});
