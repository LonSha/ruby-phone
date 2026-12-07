/* ============================================================
 * R27-O3 判据：音频取证面（`apps/audio/` 引擎 → 已注册 `album` 的音频页末段）
 * ------------------------------------------------------------
 * 这一片的价值在**三档**：forged / suspicious / clean。
 *   二档（伪造 or 干净）会把「有一项瑕疵但没到阈值」判成干净 —— 那是放走伪装。
 * ============================================================ */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { voiceForensicsFace } from '../apps/album/voice-forensics-face.js';
import {
  createInitialVoiceDetectorState,
} from '../apps/audio/ai-voice-deepfake-tamper-detector.js';

test('voice: 什么都没给 → unknown，不许说成「没问题」', () => {
  const f = voiceForensicsFace({});
  assert.equal(f.state, 'unknown');
  assert.equal(f.verdict, 'unknown');
  assert.ok(f.summary.includes('读不到 ≠ 没伪造'));
  assert.equal(f.rows.length, 0);
  /* 负控制：不许退化成「空 ≠ 没伪造」 */
  assert.ok(!f.summary.includes('空 ≠ 没伪造'));
});

test('voice: 给了空日志 → empty（与 unknown 不同形）', () => {
  const f = voiceForensicsFace({ detectorState: createInitialVoiceDetectorState() });
  assert.equal(f.state, 'empty');
  assert.ok(f.line.includes('0 条'));
  assert.ok(f.summary.includes('空 ≠ 没伪造'));
  assert.notEqual(f.line, voiceForensicsFace({}).line);
});

test('voice: 自然声 → clean，且一句「阈值归内核」的自证', () => {
  const f = voiceForensicsFace({ clip: { clipId: 'c1', callerName: '阿澈' } });
  assert.equal(f.state, 'ok');
  assert.equal(f.verdict, 'clean');
  assert.equal(f.artefacts.length, 0);
  assert.equal(f.directives, '', '干净时不许注入伪造警报');
  assert.ok(f.summary.includes('三项特征都在人类范围内'));
  assert.ok(f.rows.some((r) => r.k === '声称者' && r.v === '阿澈'));
});

test('voice: 三项全越线 → forged，且给戳穿指令', () => {
  const f = voiceForensicsFace({
    clip: { clipId: 'c2', callerName: '阿澈', frequencyJitter: 0.001, phaseDiscontinuity: 0.9, spectralArtifactNoise: 0.9 },
  });
  assert.equal(f.verdict, 'forged');
  assert.equal(f.artefacts.length, 3);
  assert.ok(f.verdictText.includes('置信度'), '实际<' + f.verdictText + '>');
  assert.ok(f.directives.includes('伪造'), '实际<' + f.directives.slice(0, 40) + '>');
});

test('voice: 只有一项瑕疵 → suspicious（可疑 ≠ 伪造，这一档不许塌）', () => {
  const f = voiceForensicsFace({
    clip: { clipId: 'c3', callerName: '阿澈', frequencyJitter: 0.001, phaseDiscontinuity: 0.05, spectralArtifactNoise: 0.05 },
  });
  assert.equal(f.verdict, 'suspicious');
  assert.equal(f.artefacts.length, 1);
  assert.ok(f.verdictText.includes('可疑 ≠ 伪造'), '实际<' + f.verdictText + '>');
  assert.equal(f.directives, '', '未达阈值时不许直接下伪造指令');
  /* 负控制：三个 verdict 必须两两不同形 */
  assert.notEqual(f.verdictText, voiceForensicsFace({ clip: { clipId: 'c4' } }).verdictText);
});

test('voice: 特征读不到写「读不到」，不印 0（0 是强伪造信号）', () => {
  const f = voiceForensicsFace({ clip: { clipId: 'c5', callerName: '阿澈', frequencyJitter: null, phaseDiscontinuity: null, spectralArtifactNoise: null } });
  const jit = f.rows.find((r) => r.k === '声带微抖动 Jitter');
  assert.ok(jit, '缺 jitter 行');
  assert.ok(jit.v.includes('读不到'), '实际<' + jit.v + '>');
  assert.ok(!/^0(\.0+)?$/.test(jit.v.replace('（低于人类自然抖动）', '').trim()));
});

test('voice: 审计日志计数逐条数（不四舍五入），且历史伪造句来自内核', () => {
  const st = createInitialVoiceDetectorState();
  st.audioAuditLogs.push({ audioId: 'a1', allegedSpeaker: '阿澈', deepfakeScore: 1, isForged: true, detectedArtefacts: ['x'] });
  st.audioAuditLogs.push({ audioId: 'a2', allegedSpeaker: '阿澈', deepfakeScore: 0.1, isForged: false, detectedArtefacts: [] });
  const f = voiceForensicsFace({ detectorState: st });
  assert.equal(f.state, 'ok');
  assert.equal(f.forgedCount, 1);
  const row = f.rows.find((r) => r.k === '审计日志');
  assert.ok(row && row.v.includes('2 条') && row.v.includes('判定伪造 1 条'), '实际<' + (row ? row.v : 'NULL') + '>');
  assert.ok(f.directives.includes('伪造'), '历史伪造必须有警报句');
});

test('接线判据：取证段真的在相册那个音频页里，不是新注册的 App', () => {
  const view = readFileSync(new URL('../apps/album/album-voice-view.js', import.meta.url), 'utf8');
  assert.ok(view.includes("from './voice-forensics-face.js'"));
  assert.ok(view.includes('_forensicsHtml() {'));
  assert.ok(view.includes('${this._forensicsHtml()}'), '只定义不调用 = 没有面');
  assert.ok(view.includes('data-forensic-state') && view.includes('data-forensic-verdict'));
  /* 负控制：audio 不许被注册成桌面 App */
  const apps = readFileSync(new URL('../config/apps.js', import.meta.url), 'utf8');
  assert.ok(!/'audio'\s*[,:]/m.test(apps));
});