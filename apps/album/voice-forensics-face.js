/* ============================================================
 * voice-forensics-face.js — 音频取证面（R27-O3 的「引擎 → 已注册 App」接线）
 * ------------------------------------------------------------
 * 先纠一个前提（本轮实测）：`apps/album/` **早就有**一个音频页 ——
 *   `album-voice-view.js`（269 行，R13-O3 交付的「声音叙事」）。
 * 所以 O3 原写的「音频交互 0、玩家不知道有」不成立；真缝是另一件事：
 *   `apps/audio/` 7 件 404 行（伪造语音检测 / 隐蔽录音 / 空间音频 / 复古合成器）
 *   这一整组**没有任何面**。其中唯一有产品价值的判定是「收进来的这段声音是不是 AI 克隆的」。
 *
 * 落点（用户口径「并进去」）：接进相册那个音频页（`AlbumVoiceView`）的末尾一段。
 *
 * 本文件只做折参 + 排行；**判定全交内核**：
 *   `analyzeAudioClip`（纯函数，不写状态）/ `generateTamperDetectionDirectives` /
 *   `generateVoiceTamperDirectives`（读日志出一句）。
 *   `auditIncomingAudio` **不调**：它会往 `audioAuditLogs` 里 push，本页是只读面，调一次就多一条假审计。
 *
 * 三档（比二档多一档是本页的价值）：
 *   `forged`（达阈值）/ `suspicious`（有瑕疵但没到阈值）/ `clean`（一处瑕疵都没有）。
 *   「可疑 ≠ 伪造」：把可疑写成伪造，等于凭空指控；把可疑写成干净，等于放走伪装。
 * ============================================================ */
'use strict';
import {
    analyzeAudioClip, generateTamperDetectionDirectives, generateVoiceTamperDirectives,
} from '../audio/ai-voice-deepfake-tamper-detector.js';
import { numOrNull } from '../../config/num-gate.js';

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const str = (v) => (typeof v === 'string' ? v : '');

/** 特征读数：拿不到就 null（不印 0 —— 0 在这里是「一点抖动都没有」，是强伪造信号）。 */
function featureOf(v) {
    const n = numOrNull(v);
    return { value: n, text: n === null ? '读不到' : String(n) };
}

/**
 * 音频取证面。
 * @param {object} opts { detectorState, clip }
 * @returns {{state:string, line:string, summary:string, verdict:string, verdictText:string,
 *            rows:Array, artefacts:Array, directives:string, forgedCount:number|null}}
 */
export function voiceForensicsFace(opts) {
    const o = isObj(opts) ? opts : {};
    const detectorState = isObj(o.detectorState) ? o.detectorState : null;
    const clipSource = isObj(o.clip) ? o.clip : null;

    const logs = detectorState && Array.isArray(detectorState.audioAuditLogs) ? detectorState.audioAuditLogs : null;
    const forgedCount = logs ? logs.filter((l) => isObj(l) && l.isForged === true).length : null;

    let analysis = null;
    let analysisWhy = '';
    if (clipSource) {
        try {
            analysis = analyzeAudioClip(clipSource);
        } catch (_e) {
            analysis = null;
            analysisWhy = '内核分析抛错（不是「没有伪造」）';
        }
    }

    const rows = [];
    if (analysis) {
        const f1 = featureOf(analysis.frequencyJitter);
        const f2 = featureOf(analysis.phaseDiscontinuity);
        const f3 = featureOf(analysis.spectralArtifactNoise);
        const prob = featureOf(analysis.deepfakeProbability);
        rows.push({ k: '声称者', v: str(analysis.callerName) || '未知来源' });
        rows.push({ k: '片段号', v: str(analysis.clipId) || '（没有号）' });
        rows.push({ k: '时长', v: String(numOrNull(analysis.durationSec) === null ? '读不到' : analysis.durationSec) + ' 秒' });
        rows.push({ k: '声带微抖动 Jitter', v: f1.text + (f1.value === null ? '' : (f1.value < 0.01 ? '（低于人类自然抖动）' : '')) });
        rows.push({ k: '相位突变', v: f2.text + (f2.value === null ? '' : (f2.value > 0.5 ? '（超过拼接阈值 0.5）' : '')) });
        rows.push({ k: '频谱截断噪声', v: f3.text + (f3.value === null ? '' : (f3.value > 0.7 ? '（超过水印阈值 0.7）' : '')) });
        rows.push({ k: '伪造概率', v: prob.text });
    }
    if (logs) {
        rows.push({ k: '审计日志', v: String(logs.length) + ' 条 · 判定伪造 ' + String(forgedCount) + ' 条' });
    }

    const artefacts = analysis && Array.isArray(analysis.artefacts) ? analysis.artefacts.slice() : [];
    let verdict = 'clean';
    let verdictText = '未检出合成痕迹（这是内核结论：三项特征都没越线）';
    if (!analysis) {
        verdict = 'unknown';
        verdictText = clipSource ? (analysisWhy || '分析失败') : '这段音频没给元数据，判不了（不是「没问题」）';
    } else if (analysis.isSyntheticDeepfake === true) {
        verdict = 'forged';
        verdictText = '判定为合成伪造 · 置信度 ' + String(Math.round(Number(analysis.deepfakeProbability || 0) * 100)) + '%';
    } else if (artefacts.length > 0) {
        verdict = 'suspicious';
        verdictText = '可疑但**未达伪造阈值**（命中 ' + String(artefacts.length) + ' 项瑕疵）—— 可疑 ≠ 伪造';
    }

    let directives = '';
    try {
        directives = clipSource
            ? str(generateTamperDetectionDirectives(analysis))
            : str(generateVoiceTamperDirectives(detectorState));
    } catch (_e) { directives = ''; }

    let state = 'ok';
    let line = '';
    let summary = '';
    if (!detectorState && !clipSource) {
        state = 'unknown';
        line = '声道读不到（宿主既没给音频片段，也没给审计日志）';
        summary = '读不到 ≠ 没伪造：这一页现在既不知道有没有伪造，也不知道有没有审计过。';
    } else if (!analysis && logs && logs.length === 0) {
        state = 'empty';
        line = '审计日志是空的：0 条 · 也没有待判片段';
        summary = '空 ≠ 没伪造：一条都没审过的时候，检出一栏空白是必然的，不是「干净」。';
    } else {
        line = '判定：' + verdictText + (logs ? (' · 历史伪造 ' + String(forgedCount) + ' 条') : '');
        if (analysis && analysis.isSyntheticDeepfake !== true && artefacts.length === 0) {
            summary = '三项特征都在人类范围内 —— 这是内核阈值（抖动<0.01 / 相位>0.5 / 噪声>0.7）判出来的，不是本页猜的。';
        }
    }
    return { state, line, summary, verdict, verdictText, rows, artefacts, directives, forgedCount };
}