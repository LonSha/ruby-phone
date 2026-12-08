import { captureSessionToken, guardSessionWrite } from '../../config/session-gate.js';
import { applyTranscription, transcriptFace } from '../audio/transcript-face.js';

const KEY = 'album_file_transcripts';
function load(storage) {
    let raw = storage.get(KEY);
    if (typeof raw === 'string') raw = JSON.parse(raw);
    if (raw == null) return [];
    if (!Array.isArray(raw)) throw new Error('转写存档无法读取');
    return raw;
}

// The digest identifies the bytes, not the file name. Store text only, never the recording.
export async function transcribeAlbumFile(file, storage, manager, signal) {
    const token = captureSessionToken(storage);
    const current = () => guardSessionWrite(storage, token, 'album-file-transcript');
    if (!current()) throw new Error('当前会话不可用');
    if (!file?.size || file.size > 25 * 1024 * 1024) throw new Error('请选择不超过 25 MB 的非空音频');
    const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
    const id = Array.from(new Uint8Array(digest), n => n.toString(16).padStart(2, '0')).join('');
    if (!current() || signal.aborted) return;
    const prev = load(storage).find(row => row.id === id);
    if (prev && transcriptFace(prev).state === 'ok') return prev;
    const provider = storage.get('phone-asr-provider') || 'openai';
    let result;
    if (!manager?.transcribe || provider === 'local') result = { state: 'no-model' };
    else {
        const timer = AbortSignal.timeout(60000);
        try {
            const text = (await manager.transcribe(file, { provider, signal: AbortSignal.any([signal, timer]) })).trim();
            result = text ? { state: 'ok', text, summary: (text.match(/[^。！？.!?\n]+[。！？.!?]*/gu) || []).map(s => s.trim()).filter(Boolean).slice(0, 3) }
                : { state: 'undecodable' };
        } catch (err) {
            if (signal.aborted || !current()) return;
            const msg = String(err?.message || '');
            if (timer.aborted || /超时|timeout/i.test(msg)) result = { state: 'timeout' };
            else if (/缺少 ASR|未配置|HTTP (401|403|404)/i.test(msg)) result = { state: 'no-model' };
            else if (/空文本|解码|decode|HTTP 415/i.test(msg)) result = { state: 'undecodable' };
            else throw new Error('识别服务请求失败，请检查网络及服务配置后重试');
        }
    }
    if (!current() || signal.aborted) return;
    const rows = load(storage);
    const latest = rows.find(row => row.id === id);
    const entry = applyTranscription(latest || { id, title: file.name }, result);
    await storage.set(KEY, [...rows.filter(row => row.id !== id), entry], true);
    if (!current() || signal.aborted) return;
    const saved = load(storage).find(row => row.id === id);
    if (!saved || JSON.stringify(saved.transcript) !== JSON.stringify(entry.transcript)) throw new Error('转写结果未保存');
    return saved;
}

export function bindAlbumTranscripts(root, storage, manager) {
    const controller = new AbortController();
    const input = root.querySelector('input');
    const action = root.querySelector('button');
    const status = root.querySelector('[role=status]');
    const list = root.querySelector('ul');
    const token = captureSessionToken(storage);
    function paint() {
        list.replaceChildren();
        if (!token.id || !guardSessionWrite(storage, token, 'album-file-list')) return;
        for (const entry of load(storage).slice().reverse()) {
            const face = transcriptFace(entry);
            const li = document.createElement('li');
            const detail = document.createElement('details');
            const summary = document.createElement('summary');
            summary.textContent = `${entry.title} · ${face.stateLabel}`;
            detail.append(summary);
            for (const text of [...face.summary, face.text].filter(Boolean)) {
                const p = document.createElement('p'); p.textContent = text; detail.append(p);
            }
            li.append(detail); list.append(li);
        }
    }
    try { paint(); } catch { status.textContent = '转写存档无法读取'; }
    input.onchange = () => { action.disabled = !input.files?.length; action.textContent = '发送并转写'; };
    action.onclick = async () => {
        if (!input.files?.[0] || !guardSessionWrite(storage, token, 'album-file-start')) return;
        action.disabled = input.disabled = true;
        status.textContent = '正在转写…';
        try {
            const entry = await transcribeAlbumFile(input.files[0], storage, manager, controller.signal);
            if (!entry || !root.isConnected || !guardSessionWrite(storage, token, 'album-file-result')) return;
            const face = transcriptFace(entry); paint(); status.textContent = face.stateLabel;
            action.textContent = face.retryable ? '重试转写' : '已转写'; action.disabled = !face.retryable;
        } catch (err) {
            if (root.isConnected) { status.textContent = err.message; action.textContent = '重试转写'; action.disabled = false; }
        } finally { input.disabled = false; }
    };
    return () => controller.abort();
}
