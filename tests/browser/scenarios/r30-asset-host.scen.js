/* ============================================================
 * tests/browser/scenarios/r30-asset-host.scen.js — R30 第 9 组：asset 六档宿主（商城 / 存钱罐并入）的真运行时读数
 * ------------------------------------------------------------
 * 本场景回答的问题（静态判据答不了的）：
 *   ① 资产 App 的页签条在真排版引擎下**真有六档**（资产 / 钱袋 / 账本 / 记账 / 商城 / 存钱罐）；
 *   ② 首档「资产」真挂上本体（.as-root），不是被页签壳挡成空屏；
 *   ③ 点「商城」档能真换档，把被并进来的 shop 根节点（.shp-root）挂进页签体；
 *   ④ 点「存钱罐」档同理挂上 .pg-root；
 *   ⑤ 点回「资产」档，本体照旧；
 *   ⑥ 旧入口 shop / piggy 真能经 index.js 咽喉的别名重定向落到「asset + 那一档」；
 *   ⑦ 两个子实例真挂到 window.VirtualPhone.shopApp / piggyApp（换会话重绑表按 key 找它们）。
 * ============================================================ */
import { installBrowserHost, waitFor } from '/tests/browser/host-stub.mjs';
report({ name: 'scenario-source', ok: true, detail: 'r30-asset-host' });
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
/* 一、打开 asset：页签条六档（资产 / 钱袋 / 账本 / 记账 / 商城 / 存钱罐） */
openApp({ appId: 'asset' });
const barUp = await waitFor(() => {
  const v = cur();
  return !!(v && v.querySelector('.asset-hub .host-tab-bar') && v.querySelector('[data-host-tab="shop"]'));
}, { timeoutMs: 12000, stepMs: 60 });
report({ name: 'asset-host-bar', ok: !!barUp, detail: 'asset 首屏页签条含 [data-host-tab=shop] = ' + !!barUp });
const tabs = barUp ? [...cur().querySelectorAll('.asset-hub [data-host-tab]')] : [];
/* [R30 · 第 20 组] 页签数改成**活锚**：`1 + 别名表里落 asset 的子 App 数`。
 *   死值（本轮实测 4 / 5 / 6 / 11）每推进一组合并就红一次，而它守的语义是「并进来的都必须有档」，
 *   与具体条数无关 —— 判据值一律取自 config/app-merge-aliases.js 这张真源。 */
let kidIds = [];
try {
  const am = await import('/config/app-merge-aliases.js');
  kidIds = Object.keys(am.MERGED_APP_TABS).filter((k) => am.mergedHostOf(k) === 'asset');
} catch (_e) { kidIds = []; }
const seenTabIds = tabs.map((t) => t.getAttribute('data-host-tab'));
const absentKids = kidIds.filter((k) => !seenTabIds.includes(k));
report({
  name: 'asset-host-tab-count',
  ok: kidIds.length > 0 && tabs.length === kidIds.length + 1,
  detail: '页签数=' + tabs.length + ' 应为 本体1+别名表子App' + kidIds.length + ' [' + seenTabIds.join(',') + ']',
});
report({
  name: 'asset-host-tab-kids',
  ok: kidIds.length > 0 && absentKids.length === 0,
  detail: '别名表登记落 asset 的子 App ' + kidIds.length + ' 只，缺页签：[' + absentKids.join(',') + ']',
});
const labels = tabs.map((t) => String(t.textContent || '').trim());
report({
  name: 'asset-host-tab-count',
  ok: kidIds.length > 0 && tabs.length === kidIds.length + 1,
  detail: '页签数=' + tabs.length + ' [' + labels.join('|') + ']',
});
report({
  name: 'asset-host-tab-labels',
  ok: ['资产', '钱袋', '账本', '记账', '商城', '存钱罐'].every((x) => labels.includes(x)),
  detail: labels.join('|'),
});
/* 二、首档「资产」真挂上本体（.as-root） */
const selfUp = await waitFor(() => {
  const body = cur() && cur().querySelector('.asset-hub-body');
  return !!(body && body.querySelector('.as-root'));
}, { timeoutMs: 10000, stepMs: 60 });
report({ name: 'tab-mount-asset', ok: !!selfUp, detail: '首档 .as-root 挂上=' + !!selfUp });
/* 三、点「商城」档：页签体真挂上 .shp-root */
const clickEl = (sel) => {
  const el = cur() && cur().querySelector(sel);
  if (el) el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  return !!el;
};
const clickedShop = clickEl('[data-host-tab="shop"]');
const shopMounted = clickedShop ? await waitFor(() => {
  const body = cur() && cur().querySelector('.asset-hub-body');
  return !!(body && body.querySelector('.shp-root'));
}, { timeoutMs: 10000, stepMs: 60 }) : false;
report({
  name: 'tab-mount-shop',
  ok: !!shopMounted,
  detail: '点「商城」页签=' + clickedShop + ' / .shp-root 挂上=' + !!shopMounted
    + ' / 子节点=' + (cur() && cur().querySelector('.asset-hub-body') ? cur().querySelector('.asset-hub-body').querySelectorAll('*').length : 0),
});
/* 四、点「存钱罐」档：页签体真挂上 .pg-root */
const clickedPiggy = clickEl('[data-host-tab="piggy"]');
const piggyMounted = clickedPiggy ? await waitFor(() => {
  const body = cur() && cur().querySelector('.asset-hub-body');
  return !!(body && body.querySelector('.pg-root'));
}, { timeoutMs: 10000, stepMs: 60 }) : false;
report({
  name: 'tab-mount-piggy',
  ok: !!piggyMounted,
  detail: '点「存钱罐」页签=' + clickedPiggy + ' / .pg-root 挂上=' + !!piggyMounted
    + ' / 子节点=' + (cur() && cur().querySelector('.asset-hub-body') ? cur().querySelector('.asset-hub-body').querySelectorAll('*').length : 0),
});
/* 五、点回「资产」档：本体照旧在，页签条仍在 */
const backClicked = clickEl('[data-host-tab="asset"]');
const backUp = backClicked ? await waitFor(() => {
  const v = cur();
  const body = v && v.querySelector('.asset-hub-body');
  return !!(body && body.querySelector('.as-root') && v.querySelector('.asset-hub .host-tab-bar'));
}, { timeoutMs: 10000, stepMs: 60 }) : false;
report({
  name: 'back-to-asset',
  ok: !!backUp,
  detail: '点回「资产」档后 .as-root 与页签条同在=' + !!backUp,
});
/* 六、旧入口重定向：派发 shop / piggy（均已并入 asset）必须落到 asset 的那一档 */
await new Promise((res) => setTimeout(res, 500));
openApp({ appId: 'shop' });
const redirectedShop = await waitFor(() => {
  const body = cur() && cur().querySelector('.asset-hub-body');
  return !!(body && body.querySelector('.shp-root'));
}, { timeoutMs: 10000, stepMs: 60 });
report({
  name: 'legacy-entry-redirect-shop',
  ok: !!redirectedShop,
  detail: 'appId=shop 重定向到 asset#shop 并挂上页签体=' + !!redirectedShop
    + ' | hostTab=' + (window.VirtualPhone && window.VirtualPhone.assetApp ? String(window.VirtualPhone.assetApp._hostTab) : 'n/a'),
});
openApp({ appId: 'piggy' });
const redirectedPiggy = await waitFor(() => {
  const body = cur() && cur().querySelector('.asset-hub-body');
  return !!(body && body.querySelector('.pg-root'));
}, { timeoutMs: 10000, stepMs: 60 });
report({
  name: 'legacy-entry-redirect-piggy',
  ok: !!redirectedPiggy,
  detail: 'appId=piggy 重定向到 asset#piggy 并挂上页签体=' + !!redirectedPiggy
    + ' | hostTab=' + (window.VirtualPhone && window.VirtualPhone.assetApp ? String(window.VirtualPhone.assetApp._hostTab) : 'n/a'),
});
/* 七、子实例真挂在 window.VirtualPhone.shopApp / piggyApp（换会话重绑表按 key 找它们） */
const slotShop = !!(window.VirtualPhone && window.VirtualPhone.shopApp);
const slotPiggy = !!(window.VirtualPhone && window.VirtualPhone.piggyApp);
report({
  name: 'merged-instance-slot',
  ok: slotShop && slotPiggy,
  detail: 'VirtualPhone.shopApp 在=' + slotShop + ' / VirtualPhone.piggyApp 在=' + slotPiggy,
});