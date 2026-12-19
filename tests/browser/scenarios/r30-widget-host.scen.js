/* ============================================================
 * tests/browser/scenarios/r30-widget-host.scen.js — R30 第 12 组：widget 四档宿主（头像框 / 口癖联想 / 表情包册并入）的真运行时读数
 * ------------------------------------------------------------
 * 本场景回答的问题（静态判据答不了的）：
 *   ① 自定义组件 App 的页签条在真排版引擎下**真有四档**（自定义组件 / 头像框 / 口癖联想 / 表情包册）；
 *   ② 首档「自定义组件」真挂上本体（`.wgt-root`），不是被页签壳挡成空屏；
 *   ③ 点「头像框」真换档并挂 `.avf-root`；点「口癖联想」挂 `.kb-root`；点「表情包册」挂 `.sd-root`；
 *   ④ 点回「自定义组件」档，本体照旧；
 *   ⑤ 旧入口 avatarframe / keyboard / stickerdesk 真能经 index.js 咽喉的别名重定向落到「widget + 那一档」；
 *   ⑥ 三个子实例真挂到 window.VirtualPhone.avatarFrameApp / keyboardApp / stickerdeskApp。
 * ============================================================ */
import { installBrowserHost, waitFor } from '/tests/browser/host-stub.mjs';
report({ name: 'scenario-source', ok: true, detail: 'r30-widget-host' });
installBrowserHost({
  chat: Array.from({ length: 3 }, (_, i) => ({ mes: '楼层' + i, is_user: i % 2 === 0, swipes: ['x'], swipe_id: 0 })),
});
try { await import('/index.js'); } catch (_e) { /* 由下面读数判定 */ }
const up = await waitFor(() => !!(window.VirtualPhone && window.VirtualPhone.version), { timeoutMs: 25000 });
report({ name: 'entry-version', ok: up, detail: up ? String(window.VirtualPhone.version) : '未挂上' });
const panelUp = await waitFor(() => document.getElementById('phone-panel'), { timeoutMs: 15000 });
if (panelUp) {
  const trig = document.getElementById('phoneDrawerToolEntry') || document.getElementById('phoneDrawerIcon');
  if (trig) trig.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
}
const homeUp = await waitFor(() => document.querySelector('.home-screen'), { timeoutMs: 15000 });
report({ name: 'shell-ready', ok: !!(panelUp && homeUp), detail: 'panel=' + !!panelUp + ' home=' + !!homeUp });
const modalShown = await waitFor(() => !!document.getElementById('st-phone-update-modal'), { timeoutMs: 6000 });
if (modalShown) {
  const m = document.getElementById('st-phone-update-modal');
  const btn = m && m.querySelector('.st-phone-update-btn-primary');
  if (btn) btn.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  await waitFor(() => !document.getElementById('st-phone-update-modal'), { timeoutMs: 5000 });
}
const cur = () => document.querySelector('.view-stack-container .phone-view-current');
const openApp = (detail) => window.dispatchEvent(new CustomEvent('phone:openApp', { detail }));
/* 一、打开 widget：页签条四档（自定义组件 / 头像框 / 口癖联想 / 表情包册） */
openApp({ appId: 'widget' });
const barUp = await waitFor(() => {
  const v = cur();
  return !!(v && v.querySelector('.wgt-hub .host-tab-bar') && v.querySelector('[data-host-tab="avatarframe"]'));
}, { timeoutMs: 12000, stepMs: 60 });
report({ name: 'widget-host-bar', ok: !!barUp, detail: 'widget 首屏页签条含 [data-host-tab=avatarframe] = ' + !!barUp });
const tabs = barUp ? [...cur().querySelectorAll('.wgt-hub [data-host-tab]')] : [];
/* [R30 · 第 20 组] 页签数改成**活锚**：`1 + 别名表里落 widget 的子 App 数`。
 *   死值（本轮实测 4 / 5 / 6 / 11）每推进一组合并就红一次，而它守的语义是「并进来的都必须有档」，
 *   与具体条数无关 —— 判据值一律取自 config/app-merge-aliases.js 这张真源。 */
let kidIds = [];
try {
  const am = await import('/config/app-merge-aliases.js');
  kidIds = Object.keys(am.MERGED_APP_TABS).filter((k) => am.mergedHostOf(k) === 'widget');
} catch (_e) { kidIds = []; }
const seenTabIds = tabs.map((t) => t.getAttribute('data-host-tab'));
const absentKids = kidIds.filter((k) => !seenTabIds.includes(k));
report({
  name: 'widget-host-tab-count',
  ok: kidIds.length > 0 && tabs.length === kidIds.length + 1,
  detail: '页签数=' + tabs.length + ' 应为 本体1+别名表子App' + kidIds.length + ' [' + seenTabIds.join(',') + ']',
});
report({
  name: 'widget-host-tab-kids',
  ok: kidIds.length > 0 && absentKids.length === 0,
  detail: '别名表登记落 widget 的子 App ' + kidIds.length + ' 只，缺页签：[' + absentKids.join(',') + ']',
});
const labels = tabs.map((t) => String(t.textContent || '').trim());
report({
  name: 'widget-host-tab-count',
  ok: kidIds.length > 0 && tabs.length === kidIds.length + 1,
  detail: '页签数=' + tabs.length + ' [' + labels.join('|') + ']',
});
report({
  name: 'widget-host-tab-labels',
  ok: ['自定义组件', '头像框', '口癖联想', '表情包册'].every((x) => labels.includes(x)),
  detail: labels.join('|'),
});
/* 二、首档「自定义组件」真挂上本体（.wgt-root 那一屏） */
const selfUp = await waitFor(() => {
  const body = cur() && cur().querySelector('.wgt-hub-body');
  return !!(body && body.querySelector('.wgt-root'));
}, { timeoutMs: 10000, stepMs: 60 });
report({ name: 'tab-mount-widget', ok: !!selfUp, detail: '首档 .wgt-root 挂上=' + !!selfUp });
/* 三、点三档被并的 App，各自的根节点真挂上 */
const clickEl = (sel) => {
  const el = cur() && cur().querySelector(sel);
  if (el) el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  return !!el;
};
const mountOf = async (tabId, cls) => {
  const clicked = clickEl('[data-host-tab="' + tabId + '"]');
  if (!clicked) return { clicked: false, mounted: false, nodes: 0 };
  const mounted = await waitFor(() => {
    const body = cur() && cur().querySelector('.wgt-hub-body');
    return !!(body && body.querySelector(cls));
  }, { timeoutMs: 10000, stepMs: 60 });
  const body = cur() && cur().querySelector('.wgt-hub-body');
  return { clicked, mounted: !!mounted, nodes: body ? body.querySelectorAll('*').length : 0 };
};
const avf = await mountOf('avatarframe', '.avf-root');
report({ name: 'tab-mount-avatarframe', ok: avf.mounted, detail: '点「头像框」=' + avf.clicked + ' / .avf-root 挂上=' + avf.mounted + ' / 子节点=' + avf.nodes });
const kb = await mountOf('keyboard', '.kb-root');
report({ name: 'tab-mount-keyboard', ok: kb.mounted, detail: '点「口癖联想」=' + kb.clicked + ' / .kb-root 挂上=' + kb.mounted + ' / 子节点=' + kb.nodes });
const sd = await mountOf('stickerdesk', '.sd-root');
report({ name: 'tab-mount-stickerdesk', ok: sd.mounted, detail: '点「表情包册」=' + sd.clicked + ' / .sd-root 挂上=' + sd.mounted + ' / 子节点=' + sd.nodes });
/* 四、点回「自定义组件」档：本体照旧在，页签条仍在 */
/* [R30 · 第 20 组] 限定在本宿主自己的页签条：widget 并进 settings 后，
 *   外层 settings 的页签条也有 id 叫 'widget' 且更靠前；不限定就点回外层档（实测它会把内层重挂回旧档）。 */
const backClicked = clickEl('.wgt-hub [data-host-tab="widget"]');
const backUp = backClicked ? await waitFor(() => {
  const v = cur();
  const body = v && v.querySelector('.wgt-hub-body');
  return !!(body && body.querySelector('.wgt-root') && v.querySelector('.wgt-hub .host-tab-bar'));
}, { timeoutMs: 10000, stepMs: 60 }) : false;
report({ name: 'back-to-widget', ok: !!backUp, detail: '点回「自定义组件」档后 .wgt-root 与页签条同在=' + !!backUp
  + ' | hub=' + !!(cur() && cur().querySelector('.wgt-hub'))
  + ' bar=' + !!(cur() && cur().querySelector('.host-tab-bar'))
  + ' body=' + (cur() && cur().querySelector('.wgt-hub-body') ? cur().querySelector('.wgt-hub-body').getAttribute('data-host-body') : 'no-body')
  + ' root=' + !!(cur() && cur().querySelector('.wgt-root'))
  + ' hostTab=' + (window.VirtualPhone && window.VirtualPhone.widgetApp ? window.VirtualPhone.widgetApp._hostTab : 'n/a') });
/* 五、旧入口重定向：派发三只已并入 widget 的 appId，必须落到 widget 的对应档 */
await new Promise((res) => setTimeout(res, 500));
const redirectOf = async (appId, cls) => {
  openApp({ appId });
  const ok2 = await waitFor(() => {
    const body = cur() && cur().querySelector('.wgt-hub-body');
    return !!(body && body.querySelector(cls));
  }, { timeoutMs: 10000, stepMs: 60 });
  const hostTab = (window.VirtualPhone && window.VirtualPhone.widgetApp) ? String(window.VirtualPhone.widgetApp._hostTab) : 'n/a';
  return { ok: !!ok2, hostTab };
};
const rAvf = await redirectOf('avatarframe', '.avf-root');
report({ name: 'legacy-entry-redirect-avatarframe', ok: rAvf.ok, detail: 'appId=avatarframe 重定向到 widget#avatarframe=' + rAvf.ok + ' | hostTab=' + rAvf.hostTab });
const rKb = await redirectOf('keyboard', '.kb-root');
report({ name: 'legacy-entry-redirect-keyboard', ok: rKb.ok, detail: 'appId=keyboard 重定向到 widget#keyboard=' + rKb.ok + ' | hostTab=' + rKb.hostTab });
const rSd = await redirectOf('stickerdesk', '.sd-root');
report({ name: 'legacy-entry-redirect-stickerdesk', ok: rSd.ok, detail: 'appId=stickerdesk 重定向到 widget#stickerdesk=' + rSd.ok + ' | hostTab=' + rSd.hostTab });
/* 六、三个子实例真挂在 window.VirtualPhone 对应槽位（换会话重绑表按 key 找它们） */
const vp = window.VirtualPhone || {};
const slots = !!(vp.avatarFrameApp && vp.keyboardApp && vp.stickerdeskApp);
report({
  name: 'merged-instance-slot',
  ok: slots,
  detail: 'avatarFrameApp=' + !!vp.avatarFrameApp + ' / keyboardApp=' + !!vp.keyboardApp + ' / stickerdeskApp=' + !!vp.stickerdeskApp,
});