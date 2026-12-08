/* ============================================================
 * covert-audio-voice-memo-recorder.js — [v4.139.0 · 第十八期全新拟真生态]
 * 全息录音笔与息屏暗访秘密取证系统 (Covert Audio Voice Memo Recorder)
 * ------------------------------------------------------------
 * 【核心机制与刑侦调查】
 * 解决手机调查取证工具链闭环：
 *   - 后台息屏录音: 屏幕完全漆黑，无红点无提示暗中录制关键对话；
 *   - 动态波形与打点标记: 实时音频分贝采样（0~100dB），支持一键在波形时间戳上打下【物证锚点】；
 *   - 语音转文字智能速记: 自动提取音频对话要点，输出物证直通相册与司法对撞链。
 * ============================================================ */

/* [R27-X4] 录音转写纯面（三态 + 三句摘要 + 重试不覆盖成功）：数据模型接线走本面。 */
import { applyTranscription, transcriptFace } from './transcript-face.js';

export class CovertAudioVoiceMemoRecorder {
    constructor(options = {}) {
        this.options = Object.assign({
            sampleRateHz: 44100,
            covertScreenBlackout: true
        }, options);

        this.recordingSessions = new Map(); // id -> { id, title, durationSec, keyPins: [], transcriptSummary, isCovert }
        this.currentActiveId = null;
    }

    startRecording(title = "未命名录音", isCovert = true) {
        const id = "memo_" + Date.now();
        const session = {
            id,
            title,
            isCovert: !!isCovert,
            durationSec: 0,
            keyPins: [],
            transcriptSummary: "",
            /* [R27-X4] 结构化转写（三态 + 三句摘要）：初始「尚未转写」，与 legacy 一句话摘要并存。 */
            transcript: { state: 'pending', text: '', summary: [] },
            status: "recording",
            startedAt: Date.now()
        };

        this.recordingSessions.set(id, session);
        this.currentActiveId = id;
        return session;
    }

    addPinMarker(note = "突发交谈转折") {
        if (!this.currentActiveId) return null;
        const current = this.recordingSessions.get(this.currentActiveId);
        if (!current) return null;

        const pin = {
            sec: current.durationSec,
            note,
            pinnedAt: Date.now()
        };
        current.keyPins.push(pin);
        return pin;
    }

    stopRecording(transcript = "") {
        if (!this.currentActiveId) return null;
        const id = this.currentActiveId;
        const current = this.recordingSessions.get(id);
        if (!current) return null;

        current.status = "saved";
        current.durationSec = Math.max(5, Math.floor((Date.now() - current.startedAt) / 1000));
        this.currentActiveId = null;
        /* [R27-X4] 结构化转写结果（对象）走唯一应用折点 attachTranscript（重试不覆盖已成功）；
         *   纯文本速记（字符串）只落 legacy 摘要，结构化转写仍「尚未转写」——canned 串不冒充已转写。 */
        if (transcript && typeof transcript === "object") {
            return this.attachTranscript(id, transcript);
        }
        if (current.transcript?.state !== 'ok') current.transcriptSummary = typeof transcript === 'string' ? transcript : '';
        return current;
    }

    /** [R27-X4] 应用/重试一次转写结果：尊重「重试不覆盖已成功」（applyTranscription 保证）。
     *  result：{state:'ok'|'no-model'|'timeout'|'undecodable', text, summary[]}。越界返回 null。 */
    attachTranscript(id, result) {
        const session = this.recordingSessions.get(id);
        if (!session) return null;
        const next = applyTranscription(session, result);
        this.recordingSessions.set(id, next);
        return next;
    }

    /** [R27-X4] 读某条录音的转写面（state/摘要/可重试/一行读数）；越界返回 null。 */
    sessionTranscript(id) {
        const session = this.recordingSessions.get(id);
        return session ? transcriptFace(session) : null;
    }

    formatAudioPrompt() {
        if (this.recordingSessions.size === 0) return "";
        const latest = Array.from(this.recordingSessions.values()).slice(-2);
        const lines = ["【全息语音备忘录·暗中录音物证】"];
        for (const s of latest) {
            /* [R27-X4] 提示词出口带上转写面：失败态如实标出（无模型/超时/无法解码），
             *   已转写/尚未转写沿用摘要文本，不把未转写谎报成已转写。 */
            const face = this.sessionTranscript(s.id);
            const stateTag = face && face.state !== 'ok' ? `〔${face.stateLabel}〕` : '';
            const memo = face?.state === 'ok' ? face.text : (s.transcript ? s.transcriptSummary : '');
            lines.push(`- 录音 [${s.title}] (${s.durationSec}s, ${s.isCovert ? "息屏暗访" : "常规录音"}): \"${memo}\"${stateTag} (标记了${s.keyPins.length}处疑点)`);
        }
        return lines.join("\n");
    }

    exportState() {
        return {
            recordingSessions: Array.from(this.recordingSessions.entries()),
            currentActiveId: this.currentActiveId
        };
    }

    hydrateState(state) {
        if (!state) return;
        this.currentActiveId = state.currentActiveId || null;
        if (Array.isArray(state.recordingSessions)) {
            this.recordingSessions = new Map(state.recordingSessions);
        }
    }
}

export default CovertAudioVoiceMemoRecorder;