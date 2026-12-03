import test from 'node:test';
import assert from 'node:assert/strict';
import { DiscoverySession } from '../config/discovery-session.js';

function fixture(t, phone) {
    const previous = globalThis.window;
    globalThis.window = {VirtualPhone: phone};
    t.after(() => { if (previous === undefined) delete globalThis.window; else globalThis.window = previous; });
    return new DiscoverySession('pixiv', {currentChatId:'one'}, () => {});
}

test('text-only: one in-flight feed, usable text, no media request while disabled', async t => {
    let resolve, calls = 0, media = 0, rows;
    const session = fixture(t, {apiManager: {callAI: () => {calls++; return new Promise(r => {resolve=r;});}}, imageGenerationManager: {getConfig:()=>({enabled:false}), generate:()=>media++}});
    const pending = session.batch(x => {rows=x;});
    await session.batch(()=>assert.fail('duplicate'));
    resolve({success:true, summary:JSON.stringify([{title:'Rain',desc:'Rain on the glass',url:'https://example.com/not-media'}])});
    await pending;
    assert.equal(calls,1);
    assert.deepEqual(rows,[{title:'Rain',desc:'Rain on the glass',author:'',tags:[]}]);
    await session.generate('work',rows[0].desc);
    assert.equal(media,0);
});

test('late text after chat switch does not commit; invalid output allows explicit retry', async t => {
    let resolve, writes = 0;
    const phone = {apiManager:{callAI:()=>new Promise(r=>{resolve=r;})}};
    const session = fixture(t, phone);
    const pending = session.batch(()=>writes++);
    session.storage.currentChatId='two'; session.reset();
    resolve({success:true,summary:'[{"title":"old","desc":"old"}]'});
    await pending;
    assert.equal(writes,0);
    phone.apiManager.callAI=async()=>({success:true,summary:'not json'});
    await session.batch(()=>writes++);
    assert.equal(writes,0);
    assert.match(session.jobs.get('feed'),/失败/);
    phone.apiManager.callAI=async()=>({success:true,summary:'[{"title":"new","desc":"new"}]'});
    await session.batch(()=>writes++);
    assert.equal(writes,1);
    assert.equal(session.jobs.size,0);
});