/* ============================================================
 * R27-O2 判据：案卷面（`apps/investigation/` 引擎 → 已注册 `archive` 的「案卷」页）
 * ------------------------------------------------------------
 * 纪律：三态（读不到 / 空案卷 / 有内容）必须三条不同输出；
 *   矛盾与异常**只认内核判定**，本页的判据不许自己再算一遍（否则两处口径）。
 * ============================================================ */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { caseFace } from '../apps/archive/case-face.js';
import {
  EVIDENCE_SOURCE, createInitialEvidenceMatrixState, registerEvidenceNode,
} from '../apps/investigation/cross-app-evidence-chain-matrix.js';
import {
  createInitialForensicState, recordForensicEvent,
} from '../apps/investigation/cross-device-forensic-timeline-reconstructor.js';

const T0 = 1765000000000;

test('case: 一份状态都没给 → unknown，且不许说成「没有案件」', () => {
  const f = caseFace({});
  assert.equal(f.state, 'unknown');
  assert.ok(f.line.includes('读不到'));
  assert.ok(f.summary.includes('读不到 ≠ 没有案件'));
  assert.equal(f.nodes.length, 0);
  assert.equal(f.contradictions.length, 0);
  /* 负控制：不许退化成「空案卷」那句 */
  assert.ok(!f.summary.includes('空 ≠ 没矛盾'));
});

test('case: 状态给了但一条都没有 → empty（与 unknown 不同形）', () => {
  const f = caseFace({ evidenceState: createInitialEvidenceMatrixState(), forensicState: createInitialForensicState() });
  assert.equal(f.state, 'empty');
  assert.ok(f.line.includes('0 条物证'));
  assert.ok(f.summary.includes('空 ≠ 没矛盾'));
  assert.notEqual(f.line, caseFace({}).line);
});

test('case: 矛盾由内核判 —— 同一人、1 小时内、地点不同才成对', () => {
  const st = createInitialEvidenceMatrixState();
  registerEvidenceNode(st, { id: 'a', source: EVIDENCE_SOURCE.WECHAT, actor: '阿澈', timestamp: T0, location: '公司', claimOrFact: '在加班', isAlibi: true });
  registerEvidenceNode(st, { id: 'b', source: EVIDENCE_SOURCE.WALLET, actor: '阿澈', timestamp: T0 + 30 * 60000, location: '奢侈品店', claimOrFact: '刷卡 2 万' });
  const f = caseFace({ evidenceState: st });
  assert.equal(f.state, 'ok');
  assert.equal(f.nodes.length, 2);
  assert.equal(f.contradictions.length, 1);
  const c = f.contradictions[0];
  assert.ok(c.reason.includes('公司') && c.reason.includes('奢侈品店'), '实际<' + c.reason + '>');
  assert.equal(c.actor, '阿澈');
  assert.equal(c.aId, 'a');
  assert.equal(c.bId, 'b');
  assert.ok(f.directives.length >= 1, '矛盾出现时必须给出对质线索');
  assert.ok(f.directives[0].includes('破绽'), '实际<' + String(f.directives[0]).slice(0, 40) + '>');
});

test('case: 同一地点不构成矛盾 —— 且结论要写清「不是查过了都没事」', () => {
  const st = createInitialEvidenceMatrixState();
  registerEvidenceNode(st, { id: 'a', source: EVIDENCE_SOURCE.WECHAT, actor: '阿澈', timestamp: T0, location: '公司', claimOrFact: '在加班' });
  registerEvidenceNode(st, { id: 'b', source: EVIDENCE_SOURCE.WALLET, actor: '阿澈', timestamp: T0 + 10 * 60000, location: '公司', claimOrFact: '楼下便利店' });
  const f = caseFace({ evidenceState: st });
  assert.equal(f.state, 'ok');
  assert.equal(f.contradictions.length, 0);
  assert.ok(f.summary.includes('没判出矛盾'), '实际<' + f.summary + '>');
  assert.ok(f.summary.includes('不是「查过了都没事」'));
  /* 负控制：跨过 1 小时窗口也不该成对 */
  const st2 = createInitialEvidenceMatrixState();
  registerEvidenceNode(st2, { id: 'a', source: EVIDENCE_SOURCE.WECHAT, actor: '阿澈', timestamp: T0, location: '公司', claimOrFact: 'x' });
  registerEvidenceNode(st2, { id: 'b', source: EVIDENCE_SOURCE.WALLET, actor: '阿澈', timestamp: T0 + 61 * 60000, location: '奢侈品店', claimOrFact: 'y' });
  assert.equal(caseFace({ evidenceState: st2 }).contradictions.length, 0);
});

test('case: 取证异常由内核判（心率尖峰），中文档位来自本页映射', () => {
  const fs2 = createInitialForensicState();
  recordForensicEvent(fs2, { timestamp: T0, device: 'smartwatch', eventType: 'HEART_RATE', detail: '睡眠', biometricHeartRate: 152 });
  const f = caseFace({ forensicState: fs2 });
  assert.equal(f.state, 'ok');
  assert.equal(f.anomalies.length, 1);
  assert.equal(f.anomalies[0].type, 'STRESS_SPIKE');
  assert.equal(f.anomalies[0].typeLabel, '生理应激尖峰');
  assert.ok(f.directives.length >= 1, '取证异常必须同时给出取证指令');
  /* 负控制：心率 90 不算异常 */
  const fs3 = createInitialForensicState();
  recordForensicEvent(fs3, { timestamp: T0, device: 'smartwatch', eventType: 'HEART_RATE', detail: '睡眠', biometricHeartRate: 90 });
  assert.equal(caseFace({ forensicState: fs3 }).anomalies.length, 0);
});

test('case: 时间读不到就是「读不到」，不印 00:00', () => {
  /* 注意：内核 `registerEvidenceNode` 把畸形 timestamp 兜底成 Date.now()（`Number(x) || Date.now()`），
   *   所以「时间读不到」这一档只能直接喂节点（宿主自己写节点时会走到）。这条测试就是喂那个形状。 */
  const st = { evidenceNodes: new Map([['a', { id: 'a', source: EVIDENCE_SOURCE.MEMO, actor: '阿澈', timestamp: null, location: '家', claimOrFact: 'x' }]]) };
  const n = caseFace({ evidenceState: st }).nodes[0];
  assert.equal(n.timeText, '时间读不到');
  assert.ok(!n.timeText.includes('00:00'));
  /* 正常时间戳必须出 HH:MM（形），证明不是「永远读不到」 */
  const st2 = createInitialEvidenceMatrixState();
  registerEvidenceNode(st2, { id: 'b', source: EVIDENCE_SOURCE.MEMO, actor: '阿澈', timestamp: T0, location: '家', claimOrFact: 'x' });
  assert.match(caseFace({ evidenceState: st2 }).nodes[0].timeText, /^\d\d:\d\d$/);
});

test('case: 行结构齐全，未登记来源不冒充已知来源', () => {
  /* 同上：内核会把非法 source 归为 MEMO（`EVIDENCE_SOURCE` 白名单），所以未登记来源只能直接喂节点。 */
  const st = { evidenceNodes: new Map([['a', { id: 'a', source: 'telegram', actor: '', timestamp: T0, location: '', claimOrFact: '' }]]) };
  const n = caseFace({ evidenceState: st }).nodes[0];
  for (const k of ['id', 'source', 'sourceLabel', 'actor', 'timeText', 'location', 'claim', 'isAlibi']) {
    assert.ok(k in n, '缺字段 ' + k);
  }
  assert.ok(n.sourceLabel.includes('未登记来源'), '实际<' + n.sourceLabel + '>');
  assert.equal(n.actor, '未署名当事人');
  assert.equal(n.location, '（没记地点）');
  assert.equal(n.claim, '（没写内容）');
  assert.equal(n.isAlibi, false);
});

test('case: 数组容器也能读（宿主不一定给 Map）', () => {
  const f = caseFace({ evidenceState: { evidenceNodes: [{ id: 'x', source: 'wechat', actor: '甲', timestamp: T0, location: 'A', claimOrFact: 'y' }] } });
  assert.equal(f.nodes.length, 1);
  assert.equal(f.state, 'ok');
});

test('接线判据：案卷真的是档案的一页，不是新注册的 App', () => {
  const view = readFileSync(new URL('../apps/archive/archive-view.js', import.meta.url), 'utf8');
  const app = readFileSync(new URL('../apps/archive/archive-app.js', import.meta.url), 'utf8');
  assert.ok(view.includes("from './case-face.js'"));
  assert.ok(/\{ key: 'case', label: '案卷' \}/.test(view));
  assert.ok(view.includes("tab === 'case'") && view.includes('_casePanel()'));
  assert.ok(app.includes("'canon', 'case'"), 'setTab 白名单不认 case = 点了也进不去');
  /* 负控制：investigation 不许被注册成桌面 App */
  const apps = readFileSync(new URL('../config/apps.js', import.meta.url), 'utf8');
  assert.ok(!/'investigation'\s*[,:]/m.test(apps));
});