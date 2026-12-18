/* ============================================================
 * tests/browser/scenarios/r30-phone-host.scen.js — R30 第 8 组：phone 五档宿主（通话文本并入）的真运行时读数
 * ------------------------------------------------------------
 * 本场景回答的问题（静态判据答不了的）：
 *   ① 电话 App 的页签条在真排版引擎下**真有五档**（通话 / 短信 / 会话 / 声场 / 文本）；
 *   ② 点「文本」档能真换档，并把被并进来的 phonetext 根节点（.pt-root）挂进页签体（不是空壳）；
 *   ③ 点回「通话」档，通话本体（.phone-call-main）照旧；
 *   ④ 旧入口 phonetext 真能经 index.js 咽喉的别名重定向落到「phone + phonetext 那一档」；
 *   ⑤ 子实例真挂到 window.VirtualPhone.phoneTextApp（换会话重绑表按 key 找它）。
 * ============================================================ */
import { installBrowserHost, waitFor } from '/tests/browser/host-stub.mjs';
report({ name: 'scenario-source', ok: true, detail: 'r30-phone-host' });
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
/* 一、打开 phone：页签条五档（通话 / 短信 / 会话 / 声场 / 文本） */
openApp({ appId: 'phone' });
const barUp = await waitFor(() => {
  const v = cur();
  return !!(v && v.querySelector('.phone-call-mode-switch') && v.querySelector('#phone-call-mode-text'));
}, { timeoutMs: 12000, stepMs: 60 });
report({ name: 'phone-host-bar', ok: !!barUp, detail: 'phone 首屏页签条含 #phone-call-mode-text = ' + !!barUp });
const tabs = barUp ? [...cur().querySelectorAll('.phone-call-mode-switch [role="tab"]')] : [];
const labels = tabs.map((t) => String(t.textContent || '').trim());
report({
  name: 'phone-host-tab-count',
  ok: tabs.length === 5,
  detail: '页签数=' + tabs.length + ' [' + labels.join('|') + ']',
});
report({
  name: 'phone-host-tab-labels',
  ok: labels.includes('通话') && labels.includes('短信') && labels.includes('会话') && labels.includes('声场') && labels.includes('文本'),
  detail: labels.join('|'),
});
/* 二、点「文本」档：页签体真挂上 .pt-root */
const clickEl = (sel) => {
  const el = cur() && cur().querySelector(sel);
  if (el) el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  return !!el;
};
const clickedText = clickEl('#phone-call-mode-text');
const textMounted = clickedText ? await waitFor(() => {
  const body = cur() && cur().querySelector('.phone-text-host-body');
  if (!body) return false;
  return !!body.querySelector('.pt-root');
}, { timeoutMs: 10000, stepMs: 60 }) : false;
report({
  name: 'tab-mount-phonetext',
  ok: !!textMounted,
  detail: '点「文本」页签=' + clickedText + ' / .pt-root 挂上=' + !!textMounted
    + ' / 子节点=' + (cur() && cur().querySelector('.phone-text-host-body') ? cur().querySelector('.phone-text-host-body').querySelectorAll('*').length : 0),
});
/* 三、点回「通话」档：通话本体照旧在 */
const backClicked = clickEl('#phone-call-mode-call');
const backUp = backClicked ? await waitFor(() => {
  const v = cur();
  return !!(v && v.querySelector('.phone-call-main') && v.querySelector('.phone-call-mode-switch'));
}, { timeoutMs: 10000, stepMs: 60 }) : false;
report({
  name: 'back-to-call',
  ok: !!backUp,
  detail: '点回「通话」档后 .phone-call-main 与页签条同在=' + !!backUp,
});
/* 四、旧入口重定向：派发 phonetext（已并入 phone）必须落到 phone 的那一档 */
await new Promise((res) => setTimeout(res, 500));
openApp({ appId: 'phonetext' });
const redirected = await waitFor(() => {
  const body = cur() && cur().querySelector('.phone-text-host-body');
  if (!body) return false;
  return !!body.querySelector('.pt-root');
}, { timeoutMs: 10000, stepMs: 60 });
report({
  name: 'legacy-entry-redirect-phonetext',
  ok: !!redirected,
  detail: 'appId=phonetext 重定向到 phone#phonetext 并挂上页签体=' + !!redirected
    + ' | currentView=' + (window.VirtualPhone && window.VirtualPhone.phoneApp && window.VirtualPhone.phoneApp.phoneCallView
      ? window.VirtualPhone.phoneApp.phoneCallView.currentView : 'n/a'),
});
/* 五、子实例真挂在 window.VirtualPhone.phoneTextApp（换会话重绑表按 key 找它） */
const slot = !!(window.VirtualPhone && window.VirtualPhone.phoneTextApp);
report({
  name: 'merged-instance-slot',
  ok: slot,
  detail: 'VirtualPhone.phoneTextApp 在=' + slot,
});