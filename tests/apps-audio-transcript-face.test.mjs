/* ============================================================
 * tests/apps-audio-transcript-face.test.mjs — R27-X4 判据（录音转写·三态 + 三句摘要 + 重试不覆盖成功）
 * 判据取向：三失败态不同形 · 未转写≠失败 · 未知归 pending（不臆断成功）·
 *   重试不覆盖成功且纯函数 · 失败→成功更新 · 摘要截三句 · 录音器端到端 · 视图/数据模型真接线。
 * ============================================================ */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
    TRANSCRIPT_STATES, TRANSCRIPT_FAILURES, normalizeTranscript,
    transcriptFace, applyTranscription, transcriptSelfCheck
} from '../apps/audio/transcript-face.js';
import CovertAudioVoiceMemoRecorder from '../apps/audio/covert-audio-voice-memo-recorder.js';

test('自检无问题', () => {
    assert.deepEqual(transcriptSelfCheck().problems, []);
});

test('三种失败态互不相同形', () => {
    const labels = TRANSCRIPT_FAILURES.map((st) => transcriptFace({ transcript: { state: st } }).stateLabel);
    assert.equal(new Set(labels).size, 3);
});

test('尚未转写 ≠ 失败态（负控制）', () => {
    const pending = transcriptFace({ transcript: { state: 'pending' } });
    const timeout = transcriptFace({ transcript: { state: 'timeout' } });
    assert.equal(pending.state, 'pending');
    assert.notEqual(pending.stateLabel, timeout.stateLabel);
    assert.equal(pending.line, '尚未转写（待开始）');
    assert.equal(pending.retryable, true);
});

test('未知/空状态归 pending，不臆断为成功或某失败', () => {
    assert.equal(normalizeTranscript({ state: 'whatever' }).state, 'pending');
    assert.equal(normalizeTranscript(null).state, 'pending');
    assert.equal(normalizeTranscript('').state, 'pending');
});

test('legacy 字符串摘要：非空视为已转写，空视为尚未转写', () => {
    assert.equal(normalizeTranscript('旧的一句话摘要').state, 'ok');
    assert.equal(normalizeTranscript('【录音转文字完成】录下了现场关键对话录音物证。').state, 'pending');
    assert.equal(normalizeTranscript('').state, 'pending');
});

test('重试不覆盖已成功：成功态喂失败结果仍保住原文/摘要，且不改入参（纯函数）', () => {
    const okSession = { transcript: { state: 'ok', text: '原文', summary: ['一', '二', '三'] } };
    const after = applyTranscription(okSession, { state: 'undecodable', text: '坏' });
    assert.equal(after.transcript.state, 'ok');
    assert.equal(after.transcript.text, '原文');
    assert.equal(after.transcript.summary.length, 3);
    assert.equal(okSession.transcript.state, 'ok', '入参不能被改');
});

test('失败态重试成功能更新为 ok（可重试不等于永不更新）', () => {
    const s = { transcript: { state: 'timeout' } };
    const n = applyTranscription(s, { state: 'ok', text: '转好了', summary: ['甲', '乙'] });
    assert.equal(n.transcript.state, 'ok');
    assert.deepEqual(n.transcript.summary, ['甲', '乙']);
    /* 同时同步 legacy 字段供旧提示词出口。 */
    assert.equal(n.transcriptSummary, '转好了');
});

test('摘要最多三句', () => {
    const t = normalizeTranscript({ state: 'ok', text: 'x', summary: ['1', '2', '3', '4', '5'] });
    assert.equal(t.summary.length, 3);
});

test('录音器端到端：pending → timeout → ok(3 句) → 再喂失败仍 ok；越界 null；prompt 不回归', () => {
    const rec = new CovertAudioVoiceMemoRecorder();
    const s = rec.startRecording('地下车库对话', true);
    assert.equal(rec.sessionTranscript(s.id).state, TRANSCRIPT_STATES.PENDING);
    rec.addPinMarker('洗钱账号');
    rec.stopRecording('录到了交接。');
    assert.equal(rec.sessionTranscript(s.id).state, 'pending', '停止录音后仍未转写（canned 串不冒充已转写）');
    rec.attachTranscript(s.id, { state: 'timeout' });
    assert.equal(rec.sessionTranscript(s.id).state, 'timeout');
    assert.equal(rec.sessionTranscript(s.id).retryable, true);
    rec.attachTranscript(s.id, { state: 'ok', text: '完整转写', summary: ['一', '二', '三'] });
    const t = rec.sessionTranscript(s.id);
    assert.equal(t.state, 'ok');
    assert.equal(t.summary.length, 3);
    rec.attachTranscript(s.id, { state: 'undecodable' });
    assert.equal(rec.sessionTranscript(s.id).state, 'ok', '重试不许覆盖已成功');
    assert.equal(rec.sessionTranscript('nope'), null, '越界返回 null');
    /* 不得破坏既有提示词出口（R18-X8）。 */
    assert.ok(rec.formatAudioPrompt().includes('地下车库对话'));
});

test('stopRecording 传结构化结果时经 attachTranscript 应用（同一折点，且同步 legacy 摘要）', () => {
    const rec = new CovertAudioVoiceMemoRecorder();
    rec.startRecording('车库密谈');
    const saved = rec.stopRecording({ state: 'ok', text: '转写好了', summary: ['甲', '乙', '丙'] });
    assert.equal(saved.transcript.state, 'ok');
    assert.equal(saved.transcript.summary.length, 3);
    assert.equal(saved.transcriptSummary, '转写好了');
    const restored = new CovertAudioVoiceMemoRecorder();
    restored.hydrateState(JSON.parse(JSON.stringify(rec.exportState())));
    assert.deepEqual(restored.sessionTranscript(saved.id), rec.sessionTranscript(saved.id));
    restored.attachTranscript(saved.id, { state: 'timeout' });
    assert.deepEqual(restored.sessionTranscript(saved.id), rec.sessionTranscript(saved.id));
});

test('formatAudioPrompt 如实标出失败态（不把超时写成已转写）', () => {
    const rec = new CovertAudioVoiceMemoRecorder();
    const s = rec.startRecording('楼道对话');
    rec.stopRecording('一段简记。');
    rec.attachTranscript(s.id, { state: 'timeout' });
    const prompt = rec.formatAudioPrompt();
    assert.ok(prompt.includes('楼道对话'));
    assert.ok(prompt.includes('转写超时'), '失败态必须在提示词出口如实出现');
});

test('数据模型真接线：录音器 import 本面，attach/session 且在 stopRecording/formatAudioPrompt 内真调用', () => {
    const src = readFileSync(new URL('../apps/audio/covert-audio-voice-memo-recorder.js', import.meta.url), 'utf8');
    assert.match(src, /from '\.\/transcript-face\.js'/);
    assert.match(src, /attachTranscript\(/);
    assert.match(src, /sessionTranscript\(/);
    assert.match(src, /applyTranscription\(session, result\)/);
    /* stopRecording 收结构化结果 → 走 attachTranscript；formatAudioPrompt → 走 sessionTranscript。 */
    assert.match(src, /return this\.attachTranscript\(id, transcript\)/);
    assert.match(src, /this\.sessionTranscript\(s\.id\)/);
    /* 冗余的 retryTranscript 别名必须已删（一个事实一个主人：重试语义归 applyTranscription）。 */
    assert.doesNotMatch(src, /retryTranscript/);
});

test('音频面真接线：转写内核接进 album 的音频页（O3 同款），不是新注册 App', () => {
    const view = readFileSync(new URL('../apps/album/album-voice-view.js', import.meta.url), 'utf8');
    assert.ok(view.includes("from '../audio/transcript-face.js'"), '音频面须 import 转写内核');
    assert.match(view, /transcriptFace\b/);
    assert.ok(view.includes('_transcriptHtml() {'), '只定义不调用 = 没有面');
    assert.ok(view.includes('${this._transcriptHtml()}'), '转写段必须在 render 里真调用');
    assert.ok(view.includes('data-transcript-state'), '转写态须可作为读数验');
    /* 负控制：audio 不许被注册成桌面 App（与 O3 一致）。 */
    const apps = readFileSync(new URL('../config/apps.js', import.meta.url), 'utf8');
    assert.ok(!/'audio'\s*[,:]/m.test(apps), 'audio 不许被注册成桌面 App');
});