import assert from 'node:assert/strict';
import test from 'node:test';
import { XhsApp } from '../apps/xhs/xhs-app.js';
import { TiebaApp } from '../apps/tieba/tieba-app.js';

for (const App of [XhsApp, TiebaApp]) {
  test(`${App.name} drops stale discovery without clearing the next chat's pending feed`, async t => {
    const pending = [], writes = [];
    const oldWindow = globalThis.window;
    globalThis.window = {VirtualPhone:{apiManager:{callAI:()=>new Promise(resolve=>pending.push(resolve))}}};
    t.after(()=>{if (oldWindow === undefined) delete globalThis.window; else globalThis.window=oldWindow;});
    const storage = {currentChatId:'one',get:()=>null,set:(k,v)=>writes.push(structuredClone(v))};
    const app = new App({}, storage);
    const oldJob = app.loadDiscovery();
    storage.currentChatId = 'two';
    app.onChatChanged();
    const newJob = app.loadDiscovery();
    const reply = title => ({success:true,summary:JSON.stringify([{title,desc:'sample'}])});
    pending[0](reply('stale'));
    await oldJob;
    assert.equal(writes.length,0);
    assert.equal(app.discovery.jobs.size,1);
    pending[1](reply('current'));
    await newJob;
    assert.equal(writes.length,1);
    assert.equal(writes[0][0].title,'current');
    assert.ok(!writes[0].some(x=>x.title==='stale'));
  });
}
