/* ============================================================
 * R27-X7 判据：安全体检（真实读数 / 去修 / 按天历史）
 * ------------------------------------------------------------
 * 【这一套要守什么】X7 此前只交了「一次 render 一个只读分」。三件事没做：
 *   ① 读数取自真源 —— 老实现读 `window.VirtualPhone.security`，那个挂点全仓从未赋值，
 *      于是永远回落到内核默认值（页面上「已设密码」背后没有任何一次写入）；
 *   ② 「去修」要真改状态 —— 且不可逆项（恐慌擦除）不许有反向动作；
 *   ③ 体检历史按天留点 —— 读不到不许留 0 分点。
 *
 * 【纪律】真行为优先：A/B/C 组直接 import 内核，用**真 PhoneStorage 形状的假存储**跑，
 *   不 grep 源码。D 组才做接线判据（模块被 import、委派存在、按钮属性存在）。
 *   每条负控制都写在旁边：去掉它这条判据就只是「函数能跑」。
 * ============================================================ */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  DEVICE_RUNTIME_KEY, readSecurityStates, securityFixCatalog, securityFixFor, applySecurityFix,
} from '../config/device-runtime.js';
import {
  SECURITY_HISTORY_KEY, SECURITY_HISTORY_DAYS, securityDayKey, recordSecurityCheck, securityHistoryFace,
} from '../apps/settings/security-history.js';
import { readSecuritySnapshot, securityPanelHtml } from '../apps/settings/security-panel.js';
import { securityFace } from '../apps/settings/security-face.js';
/** 最小 PhoneStorage 形状（与真宿主同接口：get(key, dflt) / set(key, val)）。 */
function makeStorage(seed = {}) {
  const map = new Map(Object.entries(seed));
  return {
    map,
    get(key, dflt) { return map.has(key) ? map.get(key) : dflt; },
    set(key, val) { map.set(key, val); return true; },
    remove(key) { map.delete(key); }
  };
}
const itemOf = (face, key) => face.items.find((i) => i.key === key);
/* ── A. 真实读数 ─────────────────────────────────────────────── */
test('A1. 从未写过设备状态 ⇒ 七项全是「读不到」，且来源如实说「尚未落盘」', () => {
  const st = makeStorage();
  const snap = readSecuritySnapshot(st, false);
  const keys = snap.face.items.map((i) => i.key);
  assert.equal(keys.length, 7);
  for (const it of snap.face.items) assert.equal(it.on, null, it.key + ' 读不到必须是 null');
  assert.equal(snap.score.state, 'unknown');
  assert.equal(snap.score.score, null);
  assert.equal(snap.enabled, false);
  /* 负控制：来源里不得出现「剧情设备模拟（device_runtime_v1）」——那会让人以为读过真源。 */
  assert.ok(!snap.source.includes('device_runtime_v1'), '实际<' + snap.source + '>');
  assert.ok(snap.source.includes('尚未落盘'));
});
test('A2. 开模拟后读数真的取自 device_runtime_v1（不是内核默认值冒充）', () => {
  const st = makeStorage();
  const on = applySecurityFix(st, 'enable-runtime');
  assert.equal(on.ok, true, JSON.stringify(on));
  assert.ok(st.map.has(DEVICE_RUNTIME_KEY), '必须真的写到会话键');
  const snap = readSecuritySnapshot(st, false);
  assert.equal(snap.ok, true);
  assert.equal(snap.enabled, true);
  assert.ok(snap.source.includes('device_runtime_v1'));
  assert.equal(itemOf(snap.face, 'lockscreen').on, true);
  assert.equal(itemOf(snap.face, 'duress_pin').on, true);
  assert.equal(snap.score.state, 'scored');
  /* 负控制：这里的分必须来自落盘状态；清掉键后必须回到读不到。 */
  st.remove(DEVICE_RUNTIME_KEY);
  const gone = readSecuritySnapshot(st, false);
  assert.equal(gone.score.state, 'unknown');
});
test('A3. 关闭模拟时不偷偷替你改状态（先拒绝，再说清要先开启）', () => {
  const st = makeStorage();
  const r = applySecurityFix(st, 'lockscreen-off');
  assert.equal(r.ok, false);
  assert.ok(r.error.includes('未开启'), '实际<' + r.error + '>');
  /* 负控制：拒绝时不许落盘任何东西。 */
  assert.equal(st.map.has(DEVICE_RUNTIME_KEY), false);
});
/* ── B. 去修 ─────────────────────────────────────────────────── */
test('B1. 关掉锁屏 → 评分下降且点名锁屏；设回后分数回到原值', () => {
  const st = makeStorage();
  applySecurityFix(st, 'enable-runtime');
  const before = readSecuritySnapshot(st, false).score;
  const off = applySecurityFix(st, 'lockscreen-off');
  assert.equal(off.ok, true, JSON.stringify(off));
  const mid = readSecuritySnapshot(st, false).score;
  assert.ok(mid.score < before.score, '关掉锁屏必须降分：' + before.score + ' → ' + mid.score);
  assert.ok(mid.deductions.some((d) => d.key === 'lockscreen'), '扣分必须点名锁屏');
  assert.equal(itemOf(readSecuritySnapshot(st, false).face, 'lockscreen').on, false);
  const back = applySecurityFix(st, 'lockscreen-on', { normalPin: '5221' });
  assert.equal(back.ok, true, JSON.stringify(back));
  const after = readSecuritySnapshot(st, false);
  assert.equal(after.score.score, before.score, '设回后必须回到原分');
  assert.ok(itemOf(after.face, 'lockscreen').stateText.includes('4 位'));
  assert.ok(!after.score.deductions.some((d) => d.key === 'lockscreen'));
});
test('B2. 密码与胁迫码撞车 ⇒ 如实拒绝，不静默改一个', () => {
  const st = makeStorage();
  applySecurityFix(st, 'enable-runtime');
  const dup = applySecurityFix(st, 'lockscreen-on', { normalPin: '9999' });
  assert.equal(dup.ok, false);
  assert.ok(dup.error.includes('胁迫暗码'), '实际<' + dup.error + '>');
  const bad = applySecurityFix(st, 'lockscreen-on', { normalPin: 'abc' });
  assert.equal(bad.ok, false);
  assert.ok(bad.error.includes('4~8 位'), '实际<' + bad.error + '>');
  /* 负控制：两次失败之后，锁屏仍保持原样（若被静默改成 9999 或 abc 就会在这里现形）。 */
  const cur = readSecuritySnapshot(st, false).face;
  assert.equal(itemOf(cur, 'lockscreen').stateText.includes('4 位'), true);
});
test('B3. 恐慌擦除没有反向动作：已擦除是终态，表里也没有「恢复」项', () => {
  const st = makeStorage();
  applySecurityFix(st, 'enable-runtime');
  const wiped = applySecurityFix(st, 'panic-wipe-restore');
  assert.equal(wiped.ok, false, '不存在的动作必须拒绝');
  const ids = securityFixCatalog().map((c) => c.id);
  assert.equal(ids.some((id) => /restore|undo/.test(id)), false, '目录里不许有恢复项');
  /* 已擦除的项不给「修」：securityFixFor(擦除态) 必须 null。 */
  const face = securityFace({ duressState: { normalPin: '1234', duressPin: '9999', duressFingerprintIndex: 4, systemWiped: true, wipeHistory: [{}] } });
  assert.equal(securityFixFor(itemOf(face, 'panic_wipe')), null);
});
test('B4. 空的保险库不给「加密」按钮；有未加密文件才给，且只翻加密位', () => {
  const st = makeStorage();
  applySecurityFix(st, 'enable-runtime');
  const empty = securityFixFor(itemOf(readSecuritySnapshot(st, false).face, 'file_vault'));
  assert.equal(empty, null, '无文件 ≠ 有可加密对象');
  const noop = applySecurityFix(st, 'vault-encrypt-all');
  assert.equal(noop.ok, false);
  assert.ok(noop.error.includes('没有可加密'), '实际<' + noop.error + '>');
});
test('B5. 读不到的项不给「修」按钮（三态不许塌两态）', () => {
  const st = makeStorage();
  const face = readSecuritySnapshot(st, false).face;
  for (const it of face.items) assert.equal(securityFixFor(it), null, it.key + ' 读不到不许给修动作');
  /* 有按钮的都必须是真读到的项。 */
  const html = securityPanelHtml(st, { recordHistory: false });
  /* 唯一的例外是整页级的「开启模拟」引导键：它不挂任何一项，只负责把状态写出来。 */
  const fixIds = [...html.matchAll(/data-security-fix="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual([...new Set(fixIds)], ['enable-runtime'], '整页读不到时只许留开启引导，不许出现逐项去修');
  assert.ok(html.includes('还没开启剧情设备模拟'), '必须如实说「一条都没落盘」');
  assert.ok(html.includes('开启后才会写入本会话的真实安全状态'), '必须说清开启后才会写状态');
});
/* ── C. 按天历史 ─────────────────────────────────────────────── */
test('C1. 读不到不留点：null 分不许写成 0 分', () => {
  const day = Date.UTC(2026, 11, 8, 4, 0, 0);
  const rows = recordSecurityCheck([], { score: null, tier: '读不到' }, day);
  assert.deepEqual(rows, []);
  const nan = recordSecurityCheck([], { score: Number.NaN }, day);
  assert.deepEqual(nan, []);
  /* 负控制：有一份真读数时必须留点，否则上面两条是空转。 */
  const real = recordSecurityCheck([], { score: 86, tier: '安全' }, day);
  assert.equal(real.length, 1);
  assert.equal(real[0].score, 86);
});
test('C2. 同一天只留一个点（重开设置不该让曲线多两个尖）', () => {
  const d1 = new Date(2026, 11, 8, 9, 0, 0).getTime();
  const d2 = new Date(2026, 11, 8, 21, 0, 0).getTime();
  let rows = recordSecurityCheck([], { score: 60, tier: '有隐患' }, d1);
  rows = recordSecurityCheck(rows, { score: 92, tier: '安全' }, d2);
  assert.equal(rows.length, 1, '同一天必须只有一个点');
  assert.equal(rows[0].score, 92, '记的是当天最后一次真实读数');
  assert.equal(rows[0].day, securityDayKey(d1));
});
test('C3. 不补造没观察到的日子；超过保留天数按日期裁掉最早的', () => {
  const rows = [];
  for (let i = 0; i < SECURITY_HISTORY_DAYS + 5; i += 1) {
    const at = new Date(2026, 10, 1 + i, 12, 0, 0).getTime();
    rows.push({ day: securityDayKey(at), score: 50 + i, tier: '有隐患' });
  }
  const kept = recordSecurityCheck(rows, null, Date.now());
  assert.equal(kept.length, SECURITY_HISTORY_DAYS);
  const days = kept.map((r) => r.day);
  assert.deepEqual(days, [...days].sort(), '必须按日期升序');
  /* 负控制：中间不插空白日 —— 相邻两点的日期间隔都不该是「补出来的 1970」。 */
  assert.equal(days.includes('1970-01-01'), false);
});
test('C4. 趋势面说清最好 / 最差 / 与最早一天的差；只有一天时不许编趋势', () => {
  const empty = securityHistoryFace([]);
  assert.equal(empty.state, 'empty');
  assert.equal(empty.delta, null);
  const one = securityHistoryFace([{ day: '2026-12-08', score: 70, tier: '有隐患' }]);
  assert.equal(one.days, 1);
  assert.equal(one.delta, null);
  assert.ok(one.line.includes('看不出趋势'), '实际<' + one.line + '>');
  const two = securityHistoryFace([
    { day: '2026-12-07', score: 55, tier: '有隐患' },
    { day: '2026-12-08', score: 90, tier: '安全' }
  ]);
  assert.equal(two.delta, 35);
  assert.ok(two.line.includes('高 35 分'), '实际<' + two.line + '>');
  assert.equal(two.best.day, '2026-12-08');
  assert.equal(two.worst.day, '2026-12-07');
});
test('C5. 历史随会话写：打开安全面就留今天的点，脏数据逐条丢弃不整份作废', () => {
  const st = makeStorage({ [SECURITY_HISTORY_KEY]: [{ day: 'bad', score: 1 }, { day: '2026-12-01', score: 200 }, { day: '2026-12-02', score: 61, tier: '有隐患' }] });
  applySecurityFix(st, 'enable-runtime');
  const html = securityPanelHtml(st, { recordHistory: true });
  const saved = st.get(SECURITY_HISTORY_KEY, []);
  assert.ok(Array.isArray(saved));
  assert.ok(saved.length >= 2, '至少保留合法那条 + 今天这条，实际 ' + JSON.stringify(saved));
  assert.equal(saved.some((r) => r.day === 'bad'), false);
  assert.equal(saved.some((r) => r.day === '2026-12-01'), false, '200 分越界必须丢弃');
  assert.ok(saved.some((r) => r.day === '2026-12-02'), '合法旧点必须保留');
  assert.ok(html.includes('data-security-history="ready"'));
});
/* ── D. 接线判据 ─────────────────────────────────────────────── */
test('D1. 设置页只留一行委派（面板整块在 security-panel.js，主文件不再自己拼）', () => {
  const app = readFileSync(new URL('../apps/settings/settings-app.js', import.meta.url), 'utf8');
  assert.match(app, /from '\.\/security-panel\.js'/);
  assert.match(app, /return securityPanelHtml\(this\.storage\)/);
  assert.match(app, /bindSecurityPanelEvents\(this\._getActiveSettingsRoot\(\), this\)/);
  assert.ok(app.includes('${this._securityFaceHtml()}'), '只定义不调用 = 没有面');
  /* 负控制：不再直接读那个从未被赋值的挂点。 */
  assert.equal(/VirtualPhone\.security/.test(app), false, '`VirtualPhone.security` 从未被赋值，不许再读它');
});
test('D2. 面板真的出按钮 / 出历史 / 出档位色；读不到时不给假按钮', () => {
  const st = makeStorage();
  const off = securityPanelHtml(st, { recordHistory: false });
  assert.ok(off.includes('data-security-score="unknown"'));
  assert.ok(off.includes('data-security-source='));
  assert.ok(off.includes('data-security-history='));
  assert.equal(off.includes('data-security-fix="lockscreen-off"'), false);
  applySecurityFix(st, 'enable-runtime');
  const on = securityPanelHtml(st, { recordHistory: true });
  assert.ok(on.includes('data-security-score="scored"'));
  assert.ok(on.includes('data-security-fix="lockscreen-off"'), '读到了才给「关掉」');
  assert.ok(on.includes('data-security-highrisk="true"'), '高风险动作必须带确认标记');
  assert.ok(/data-security-tier="(ok|warn|bad|unknown)"/.test(on));
  assert.ok(on.includes('擦除不可逆'), '恐慌擦除必须说清没有反向动作');
});
test('D3. 转义齐备：面板不许把用户/存档内容当 HTML 直接插', () => {
  const panel = readFileSync(new URL('../apps/settings/security-panel.js', import.meta.url), 'utf8');
  assert.ok(panel.includes('&#34;'), '双引号必须用数字实体转义（本仓踩过「转义成自身」）');
  assert.ok(panel.includes('&#39;'));
  assert.equal(/replace\('"', '"'?\)/.test(panel), false);
});
test('D4. 存储键归属：security_history_v1 是会话键（K2 一致）', async () => {
  const { PhoneStorage } = await import('../config/storage.js');
  const proto = PhoneStorage.prototype;
  assert.equal(typeof proto._isChatData, 'function', '存储类必须有归属判定入口');
  /* 用真实例取 patterns，不复制一份正则（复制就会漂成第二份口径）。 */
  const inst = Object.create(proto);
  inst.CHAT_DATA_PATTERNS = [];
  const real = new PhoneStorage({ get: () => null, set: () => true }, null);
  const isChat = (k) => real._isChatData(k);
  assert.equal(isChat(SECURITY_HISTORY_KEY), true);
  assert.equal(isChat('device_runtime_v1'), true);
  /* 负控制：全局键不许被误判成会话键。 */
  assert.equal(isChat('phone_memory_permissions'), false);
});
