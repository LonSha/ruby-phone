// system-v252.test.mjs -- [v2.52.0] 时计 App
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { withRouteSurface, routeSurface, readRepoTable, LAZY_ROUTE_TABLE_REL } from './_lazy_routes.mjs';
import { entryOf, holderOf, hostHolds } from './_merged_entry.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, '..');
const _readRaw = (p) => readFileSync(resolve(root, p), 'utf-8');
const read = withRouteSurface(_readRaw, root);
const manifest = JSON.parse(read('manifest.json'));

test('A1 clock-data exports', async () => {
  const mod = await import('../apps/clock/clock-data.js');
  assert.ok(mod.CLOCK_REASONS);
  assert.ok(mod.readClockFace);
  assert.ok(mod.projectClock);
  assert.ok(mod.clockPromptBlock);
});

test('A2 clock-app exports ClockApp', () => {
  const src = read('apps/clock/clock-app.js');
  assert.match(src, /export class ClockApp/);
});

test('A3 clock-view exports ClockView', () => {
  const src = read('apps/clock/clock-view.js');
  assert.match(src, /export class ClockView/);
});

test('A4 clock.css exists', () => {
  const src = read('apps/clock/clock.css');
  assert.match(src, /cl-root/);
});

test('A5 clock 并进 daily（两跳不落空）', () => {
  /* [R30 · 第 26~28 组] 时计先并进 focus、focus 再并进 daily —— 本仓第一条**两跳**链。
   *   判据换规格（不放宽）：不再数 APPS 有多少条（入口在收敛，数它只会得到噪声），
   *   改判「落点必须是真的」：
   *     ① clock 不占桌面入口；② 整条链终止在已注册的 daily（不落空）；
   *     ③ 两级页签都对（外层 focus、内层 clock —— 二级投递口就是靠 innerTab 走的）；
   *     ④ 直接持有者 focus 真 import 了它、页签表里有 clock 档。 */
  const land = entryOf('clock');
  assert.equal(land.registered, false, 'A5a 不再占桌面入口');
  assert.equal(land.host, 'daily', 'A5b 链终止在已注册宿主 daily');
  assert.equal(land.tab, 'focus', 'A5c 最后一跳页签 focus');
  assert.equal(land.innerTab, 'clock', 'A5d 第一跳页签 clock');
  assert.equal(land.dangling, false, 'A5e 不落空');
  assert.equal(holderOf('clock'), 'focus', 'A5f 直接持有者是 focus');
  assert.ok(hostHolds('focus', 'clock'), 'A5g focus 真 import 并给了 clock 档');
  const count = (read('config/apps.js').match(/id: '/g) || []).length;
  assert.ok(count >= 12, '桌面入口数已收敛（got ' + count + '）');
});

test('A6 storage has clock pattern', () => {
  const src = read('config/storage.js');
  assert.match(src, /clock_/);
});

test('B1 bridge_absent', async () => {
  const { readClockFace, CLOCK_REASONS } = await import('../apps/clock/clock-data.js');
  assert.equal(readClockFace(null), CLOCK_REASONS.bridge_absent);
});

test('B2 no_snapshot', async () => {
  const { readClockFace, CLOCK_REASONS } = await import('../apps/clock/clock-data.js');
  assert.equal(readClockFace({ hasBridge: true, hasSnapshot: false }), CLOCK_REASONS.no_snapshot);
});

test('B3 no_clock_face', async () => {
  const { readClockFace, CLOCK_REASONS } = await import('../apps/clock/clock-data.js');
  assert.equal(readClockFace({ hasBridge: true, hasSnapshot: true, clock: null }), CLOCK_REASONS.no_clock_face);
});

test('B4 empty', async () => {
  const { readClockFace, CLOCK_REASONS } = await import('../apps/clock/clock-data.js');
  assert.equal(readClockFace({ hasBridge: true, hasSnapshot: true, clock: { date: '', label: '' } }), CLOCK_REASONS.empty);
});

test('B5 ready', async () => {
  const { readClockFace, CLOCK_REASONS } = await import('../apps/clock/clock-data.js');
  assert.equal(readClockFace({ hasBridge: true, hasSnapshot: true, clock: { date: '2026-09-13' } }), CLOCK_REASONS.ready);
});

test('B6 projectClock full', async () => {
  const { projectClock } = await import('../apps/clock/clock-data.js');
  const p = projectClock({ date: '2026-01-01', label: 'x', precision: 'day', turn: 5, lastFlashback: { date: '2025-12-25', label: '', floor: 3 }, timeTagStats: { total: 10, paired: 8, unparseable: 2, calibrated: 5 } });
  assert.equal(p.turn, 5);
  assert.equal(p.hasFlashback, true);
});

test('B7 projectClock null', async () => {
  const { projectClock } = await import('../apps/clock/clock-data.js');
  const p = projectClock(null);
  assert.equal(p.date, '');
});

test('B8 promptBlock empty', async () => {
  const { clockPromptBlock } = await import('../apps/clock/clock-data.js');
  assert.equal(clockPromptBlock(null), '');
  assert.equal(clockPromptBlock({}), '');
});

test('B9 promptBlock valid', async () => {
  const { clockPromptBlock } = await import('../apps/clock/clock-data.js');
  const blk = clockPromptBlock({ date: '2026-09-13', label: 'x', precision: 'day', turn: 3 });
  assert.ok(blk.includes('2026-09-13'));
});

test('C1 wechat has clockApp', () => {
  const src = read('apps/wechat/chat-view.js');
  assert.match(src, /clockApp/);
});

test('C2 index.js 3 onChatChanged', () => {
  const src = read('index.js');
  const tbl = (src.match(/ST_PHONE_REBIND_APP_KEYS = \[([\s\S]*?)\];/) || [])[1] || '';
  assert.ok(tbl.includes("'clockApp'"));
  assert.equal((src.match(/rebindLazyApps\(\);/g) || []).length, 3);
});

test('C3 clock 旧入口仍可达（咽喉整链改写 → 两级页签投递）', () => {
  /* 独立路由分支已撤；可达性由咽喉处那一次整链改写承担，含 innerTab 二级投递口。
   *   三段都是可证伪的实证：分支真没了 / 改写真在 / 二级投递口真在。 */
  const src = read('index.js');
  assert.equal(/appId === 'clock'/.test(src), false, 'C3a 独立路由分支已撤');
  assert.match(src, /mergedChainOf\(appId\)/, 'C3b 咽喉处按整条链改写');
  assert.match(src, /e\.detail\.innerTab = _chain\.innerTab/, 'C3c 二级页签投递口在');
});

test('D1 version sync (format only, latest pinned by newest suite)', () => {
  const v = String(manifest.version);
  assert.match(v, /^\d+\.\d+\.\d+$/, 'got ' + v);
});
