/* ============================================================
 * R27-O6 判据：安全面（`apps/security/` 引擎 → 已注册 `settings` 的一张卡）
 * ------------------------------------------------------------
 * 纪律：三态（开 / 关 / 读不到）必须给出**三条不同输出**；只测「不抛」的不算判据。
 *   每条负控制都写在旁边 —— 去掉它这条判据就只是「函数能跑」。
 * ============================================================ */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { securityFace, confirmTextOf, panicWipePreview } from '../apps/settings/security-face.js';
import {
  createInitialDuressVaultState, triggerPanicWipe,
} from '../apps/security/biometrics-duress-panic-wipe-vault.js';
import {
  createInitialFileSecurityState, registerSecureFile, recordUnauthorizedAccess,
} from '../apps/security/sandbox-file-encryption-leak-tracer.js';

const itemOf = (face, key) => face.items.find((i) => i.key === key);
const KEYS = ['lockscreen', 'duress_pin', 'duress_fingerprint', 'panic_wipe', 'file_vault', 'leak_trace', 'prompt_inject'];

test('security: 两份状态都没传 → 七行全是「读不到」，不是「关着」', () => {
  const face = securityFace({});
  assert.equal(face.items.length, 7);
  assert.deepEqual(face.items.map((i) => i.key), KEYS);
  for (const it of face.items) {
    assert.equal(it.on, null, it.key + ' 读不到必须是 null');
    assert.ok(it.why.length > 0, it.key + ' 读不到必须带原因');
    assert.ok(it.stateText.includes('读不到'), it.key + ' 实际<' + it.stateText + '>');
  }
  assert.ok(face.line.includes('7 条读不到'), '实际<' + face.line + '>');
  assert.ok(face.summary.includes('整页读不到'));
  /* 负控制：不许把「读不到」写成「一条防护都没开」 */
  assert.ok(!face.summary.includes('谁拿起谁能进'));
});

test('security: 内核默认状态逐项读得出（不是全 false）', () => {
  const face = securityFace({ duressState: createInitialDuressVaultState(), fileState: createInitialFileSecurityState() });
  assert.equal(itemOf(face, 'lockscreen').on, true);
  assert.ok(itemOf(face, 'lockscreen').stateText.includes('4 位'));
  assert.equal(itemOf(face, 'duress_pin').on, true);
  assert.equal(itemOf(face, 'duress_fingerprint').on, true);
  assert.equal(itemOf(face, 'duress_fingerprint').stateText, '第 4 指');
  assert.equal(itemOf(face, 'panic_wipe').on, true);
  assert.equal(itemOf(face, 'panic_wipe').state, 'armed');
  /* 空保险库：不是「已加密」也不是「关着」，是「还没登记」 */
  const vault = itemOf(face, 'file_vault');
  assert.equal(vault.on, null);
  assert.equal(vault.state, 'empty');
  assert.ok(vault.stateText.includes('无文件 ≠ 已加密'));
  assert.equal(face.counts.unknown, 1, '实际 unknown=' + String(face.counts.unknown));
});

test('security: 擦除是不可逆状态位 —— 擦过之后不许再显示「待命」', () => {
  const d = createInitialDuressVaultState();
  const before = securityFace({ duressState: d });
  assert.equal(itemOf(before, 'panic_wipe').state, 'armed');
  triggerPanicWipe(d, { reason: 'TEST' });
  const after = securityFace({ duressState: d });
  const w = itemOf(after, 'panic_wipe');
  assert.equal(w.on, false);
  assert.equal(w.state, 'wiped');
  assert.ok(w.stateText.includes('不可逆'), '实际<' + w.stateText + '>');
  assert.notEqual(w.stateText, itemOf(before, 'panic_wipe').stateText);
});

test('security: 一件未加密就整项转 partial，逐件计数不许凑整', () => {
  const files = createInitialFileSecurityState();
  registerSecureFile(files, { fileId: 'f1', name: 'A', classification: 'SECRET', isEncrypted: true });
  const one = securityFace({ duressState: createInitialDuressVaultState(), fileState: files });
  assert.equal(itemOf(one, 'file_vault').on, true);
  assert.ok(itemOf(one, 'file_vault').stateText.includes('1 / 1 件加密'));
  registerSecureFile(files, { fileId: 'f2', name: 'B', classification: 'TOP_SECRET', isEncrypted: false });
  const two = securityFace({ duressState: createInitialDuressVaultState(), fileState: files });
  const v = itemOf(two, 'file_vault');
  assert.equal(v.on, false);
  assert.equal(v.state, 'partial');
  assert.ok(v.stateText.includes('1 / 2 件加密'), '实际<' + v.stateText + '>');
});

test('security: 泄露指数从内核来（0 与 >0 两种说法不同形）', () => {
  const files = createInitialFileSecurityState();
  registerSecureFile(files, { fileId: 'f1', name: 'A', classification: 'TOP_SECRET', isEncrypted: true });
  const quiet = securityFace({ duressState: createInitialDuressVaultState(), fileState: files });
  assert.equal(itemOf(quiet, 'leak_trace').on, false);
  assert.equal(itemOf(quiet, 'leak_trace').state, 'quiet');
  recordUnauthorizedAccess(files, 'f1', { actor: 'roommate', action: 'SCREENSHOT_OR_TRANSFER' });
  const leak = securityFace({ duressState: createInitialDuressVaultState(), fileState: files });
  const t = itemOf(leak, 'leak_trace');
  assert.equal(t.on, true);
  assert.equal(t.state, 'leaking');
  assert.ok(/最高泄露指数 \d/.test(t.stateText), '实际<' + t.stateText + '>');
});

test('security: 风险只有三档，且只有高风险项需要二次确认', () => {
  const face = securityFace({ duressState: createInitialDuressVaultState(), fileState: createInitialFileSecurityState() });
  const ranks = new Set(face.items.map((i) => i.risk));
  for (const r of ranks) assert.ok(['低', '中', '高'].includes(r), '越界风险档：' + r);
  assert.equal(ranks.size, 3, '三档必须都出现过一次以上（否则这一栏是摆设）');
  for (const it of face.items) assert.equal(it.needsConfirm, it.risk === '高', it.key);
  assert.ok(face.counts.highRisk >= 3, '实际 highRisk=' + String(face.counts.highRisk));
});

test('security: 二次确认文案必须写清后果；低风险项不许有确认层', () => {
  const face = securityFace({ duressState: createInitialDuressVaultState(), fileState: createInitialFileSecurityState() });
  const high = itemOf(face, 'duress_pin');
  const text = confirmTextOf(high);
  assert.ok(text.includes('再点一次确认关闭'));
  assert.ok(text.includes(high.label));
  assert.ok(text.includes(high.consequence), '确认层必须带内核写的后果，不许只写「确定吗」');
  assert.equal(confirmTextOf(itemOf(face, 'leak_trace')), '');
  assert.equal(confirmTextOf(null), '');
  assert.equal(confirmTextOf({ needsConfirm: false }), '');
});

test('security: 擦除预览只读不写（点开预览不许把手机擦掉）', () => {
  const d = createInitialDuressVaultState();
  const p = panicWipePreview(d);
  assert.equal(p.ok, true);
  assert.ok(p.text.includes('不可恢复'));
  assert.equal(p.fn, 'triggerPanicWipe');
  assert.equal(d.systemWiped, false, '预览之后状态必须原样');
  assert.equal(d.wipeHistory.length, 0);
  const wiped = panicWipePreview(Object.assign(createInitialDuressVaultState(), { systemWiped: true }));
  assert.ok(wiped.text.includes('没有第二次'));
  assert.equal(panicWipePreview(null).ok, false);
});

test('接线判据：安全卡真的是设置页的一块，不是新注册的 App', () => {
  const app = readFileSync(new URL('../apps/settings/settings-app.js', import.meta.url), 'utf8');
  const panel = readFileSync(new URL('../apps/settings/security-panel.js', import.meta.url), 'utf8');
  assert.ok(app.includes("from './security-panel.js'"));
  assert.ok(app.includes('return securityPanelHtml(this.storage)'));
  assert.ok(panel.includes("from './security-face.js'"));
  assert.ok(app.includes('_securityFaceHtml() {'));
  assert.ok(app.includes('${this._securityFaceHtml()}'), '只定义不调用 = 没有面');
  assert.ok(panel.includes("data-security-source"));
  /* 负控制：`apps/` 不许凭空多出一个 security App（用户口径：并进去） */
  const apps = readFileSync(new URL('../config/apps.js', import.meta.url), 'utf8');
  assert.ok(!/'(security|darknet|hardware|network|audio|investigation|moments)'\s*[,:]/m.test(apps),
    '这些引擎目录不许被注册成桌面 App');
});
