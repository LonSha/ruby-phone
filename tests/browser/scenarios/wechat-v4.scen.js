import { desktopIcon } from '/tests/browser/desktop-navigation.mjs';
import { installBrowserHost, waitFor } from '/tests/browser/host-stub.mjs';

const host = installBrowserHost({ chat: [{ mes: 'x', is_user: false, swipes: ['x'], swipe_id: 0 }] });
const meta = host.ctx.chatMetadata.st_virtual_phone ||= {};
const stamp = Date.now();
meta.wechat_data = JSON.stringify({ chats: [{ id: 'c1', type: 'single', name: 'Lin', lastMessage: 'Hello', timestamp: stamp }], contacts: [], settings: {}, messages: {} });
meta.wechat_msg_c1 = JSON.stringify([false, true].map((isMe, i) => ({ id: 'm' + i, timestamp: stamp + i, type: 'text', content: 'Hello ' + i, from: isMe ? 'me' : 'Lin' })));
const q = (s) => document.querySelector(s);
const ready = (s) => waitFor(() => q(s), { timeoutMs: 10000 });
function measure(name, selector, expected) {
    const el = q(selector);
    const actual = el ? Object.fromEntries(Object.keys(expected).map(k => [k, getComputedStyle(el)[k]])) : {};
    report({ name, ok: !!el?.getClientRects().length && Object.keys(expected).every(k => actual[k] === expected[k]), detail: JSON.stringify(actual) });
}
await import('/index.js');
await waitFor(() => window.VirtualPhone?.version, { timeoutMs: 25000 });
await ready('#phoneDrawerToolEntry, #phoneDrawerIcon');
q('#phoneDrawerToolEntry, #phoneDrawerIcon')?.click();
await ready('.home-screen');
q('#st-phone-update-modal .st-phone-update-btn-primary')?.click();
(await desktopIcon('wechat'))?.click();
await ready('.wechat-app .chat-item[data-chat-id="c1"]');
const sheetReady = await waitFor(() => document.getElementById('rp-v4-wechat')?.sheet?.cssRules.length, { timeoutMs: 6000 });
const refresh = q('#phone-panel')?.getAttribute('data-rp-refresh');
report({ name:'v4-active', ok: !!sheetReady && refresh === '4', detail: `refresh=${refresh} sheet=${!!sheetReady} href=${q('#rp-v4-wechat')?.href}` });
measure('list-header', '.wechat-app .wechat-header', {height:'44px'});
measure('list-row', '.wechat-chat-list .chat-item', {height:'64px'});
measure('list-avatar', '.wechat-chat-list .chat-avatar', {width:'44px',height:'44px',borderRadius:'6px'});
measure('list-tabs', '.wechat-app .wechat-tabbar', {height:'50px',borderRadius:'0px',marginLeft:'0px',marginRight:'0px'});
/* Navigate through the same row that was measured above. */
q('.chat-item[data-chat-id="c1"]')?.click();
await ready('#chat-messages .message-right .message-text');
for (const [side, color] of [['left','rgb(255, 255, 255)'],['right','rgb(149, 236, 105)']]) {
    measure('bubble-' + side, `#chat-messages .message-${side} .message-text`, {backgroundColor:color,borderRadius:'6px',fontSize:'15px'});
}
measure('composer', '.chat-room .chat-input', {height:'36px',borderRadius:'4px'});
done();
