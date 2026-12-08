import test from 'node:test';
import assert from 'node:assert/strict';
import { transcribeAlbumFile } from '../apps/album/audio-file-transcript.js';
import { AsrManager } from '../config/asr-manager.js';
const file = new File(['fixture'], 'test.wav', { type: 'audio/wav' });
const signal = new AbortController().signal;
function fixture() {
    const store = new Map();
    return { currentConversationId: 'A', get: key => store.get(key), set: (key, val) => store.set(key, structuredClone(val)) };
}

test('真实 ASR 适配器发送用户所选文件，成功结果随会话保存，不重复上传', async () => {
    const storage = fixture();
    storage.set('phone-asr-openai-key', 'test');
    const manager = new AsrManager(storage);
    let sent = 0;
    manager._getRawFetch = () => async (_, options) => {
        sent++; assert.equal(await options.body.get('file').text(), 'fixture');
        return Response.json({ text: '第一句。第二句！第三句。第四句。' });
    };
    const out = await transcribeAlbumFile(file, storage, manager, signal);
    assert.deepEqual(out.transcript.summary, ['第一句。', '第二句！', '第三句。']);
    assert.equal(out.transcript.text, '第一句。第二句！第三句。第四句。');
    assert.deepEqual(await transcribeAlbumFile(file, storage, manager, signal), out);
    assert.equal(sent, 1);
    assert.equal(storage.get('album_file_transcripts').length, 1);
});

test('文件模式不打开本地麦克风；超时、空文本和成功重试原位更新', async () => {
    const storage = fixture(); storage.set('phone-asr-provider', 'local');
    const run = async transcribe => (await transcribeAlbumFile(file, storage, { transcribe }, signal)).transcript.state;
    assert.equal(await run(() => assert.fail('不得打开麦克风')), 'no-model');
    storage.set('phone-asr-provider', 'openai');
    assert.equal(await run(() => { throw Error('timeout'); }), 'timeout');
    assert.equal(await run(() => ''), 'undecodable');
    assert.equal(await run(() => '重试成功。'), 'ok');
    assert.equal(storage.get('album_file_transcripts').length, 1);
});

test('识别期间切换会话或离开页面，不保存迟到的结果', async () => {
    for (const leave of ['chat', 'abort']) {
        const storage = fixture(); const c = new AbortController();
        const manager = { transcribe() { if (leave === 'chat') storage.currentConversationId = 'B'; else c.abort(); return '旧结果。'; } };
        assert.equal(await transcribeAlbumFile(file, storage, manager, c.signal), undefined);
        assert.equal(storage.get('album_file_transcripts'), undefined);
    }
});
