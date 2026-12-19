/* ============================================================
 * tests/browser/scenarios/r30-memory-extra.scen.js — R30 第 15 组：memory 九档宿主的真运行时读数
 * ------------------------------------------------------------
 * 本组起改用「代理 shell」（config/app-merge-host.js 的 mergedAppShell）：被并 App 本体与视图一行未改，
 * 挂载点由宿主当场指定。这条场景就是那套机制的运行时证据：
 *   ① 页签条真有九档（记忆 / 时光胶囊 / 灵感工坊 / 召回治理台 / 词法评分案头 / 杂志 / 结构化记忆案头 / 思维链案头 / 对话水壶）；
 *   ② 点「结构化记忆案头」「思维链案头」「对话水壶」真换档并各自挂上根节点（.mt-root / .cd-root / .ktl-root）；
 *   ③ 点回「记忆」本体照旧；
 *   ④ 旧入口 memtable / cotdesk / kettle 真能经 index.js 咽喉的别名重定向落到 memory#那一档；
 *   ⑤ 三个子实例真挂到 window.VirtualPhone.memtableApp / cotdeskApp / kettleApp。
 * ============================================================ */
import { installBrowserHost, waitFor } from '/tests/browser/host-stub.mjs';
report({ name: 'scenario-source', ok: true, detail: 'r30-memory-extra' });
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
const clickEl = (sel) => {
  const el = cur() && cur().querySelector(sel);
  if (el) el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  return !!el;
};
const bodyOf = (tabId) => cur() && cur().querySelector('[data-host-body="' + tabId + '"]');
const rootOf = (tabId) => {
  const body = bodyOf(tabId);
  const first = body && body.firstElementChild;
  return first ? String(first.className || '') : '';
};
openApp({ appId: 'memory' });
const barUp = await waitFor(() => {
  const v = cur();
  return !!(v && v.querySelector('[data-host-tab="memtable"]') && v.querySelector('[data-host-tab="kettle"]'));
}, { timeoutMs: 12000, stepMs: 60 });
report({ name: 'memory-host-bar', ok: !!barUp, detail: 'memory 首屏页签条含 memtable / kettle = ' + !!barUp });
const tabs = (cur() && barUp) ? [...cur().querySelectorAll('[data-host-tab]')] : [];
const labels = tabs.map((t) => String(t.textContent || '').trim());
/* ★ [R30 · 后续组] 原写死 `tabs.length === 9`（第 15 组当时 memory 恰好九档）。
 *   第 20 组起 graph / search / plotline / chars / place / profile 也并进 memory，档数变成 15 ——
 *   死值必红。换成**活锚**：页签条必须恰好等于「记忆本体 + 别名表登记的落 memory 的子 App」
 *   那么多档（判据值取自 config/app-merge-aliases.js 这张真源，不再手抄数字），
 *   并逐档要求 [data-host-tab] 在位 —— 少一档就是「并了却没页签」。 */
let kidIds = [];
try {
  const am = await import('/config/app-merge-aliases.js');
  kidIds = Object.keys(am.MERGED_APP_TABS).filter((k) => am.mergedHostOf(k) === 'memory');
} catch (_e) { kidIds = []; }
const hostKids = kidIds.length;
report({
  name: 'memory-host-tab-count',
  ok: hostKids > 0 && tabs.length === hostKids + 1 && hostKids + 1 >= 9,
  detail: '页签数=' + tabs.length + ' 应为 记忆本体1+别名表子App' + hostKids + ' [' + labels.join('|') + ']',
});
const tabIds = tabs.map((t) => String(t.getAttribute('data-host-tab') || ''));
const absent = kidIds.filter((k) => !tabIds.includes(k));
report({
  name: 'memory-host-tab-kids-mounted',
  ok: kidIds.length > 0 && absent.length === 0,
  detail: '别名表登记落 memory 的子 App ' + kidIds.length + ' 只，缺页签：[' + absent.join('|') + ']',
});
report({
  name: 'memory-host-tab-labels',
  ok: ['记忆', '结构化记忆案头', '思维链案头', '对话水壶'].every((x) => labels.includes(x)),
  detail: labels.join('|'),
});
const mountOf = async (tabId, want) => {
  const clicked = clickEl('[data-host-tab="' + tabId + '"]');
  if (!clicked) return { clicked, ok: false, cls: '', nodes: 0 };
  const ok = await waitFor(() => rootOf(tabId).includes(want), { timeoutMs: 10000, stepMs: 60 });
  const body = bodyOf(tabId);
  return { clicked, ok: !!ok, cls: rootOf(tabId), nodes: body ? body.querySelectorAll('*').length : 0 };
};
const mt = await mountOf('memtable', 'mt-root');
report({ name: 'tab-mount-memtable', ok: mt.ok, detail: '点「结构化记忆案头」=' + mt.clicked + ' / 根节点=' + mt.cls + ' / 子节点=' + mt.nodes });
const cd = await mountOf('cotdesk', 'cd-root');
report({ name: 'tab-mount-cotdesk', ok: cd.ok, detail: '点「思维链案头」=' + cd.clicked + ' / 根节点=' + cd.cls + ' / 子节点=' + cd.nodes });
const kt = await mountOf('kettle', 'ktl-root');
report({ name: 'tab-mount-kettle', ok: kt.ok, detail: '点「对话水壶」=' + kt.clicked + ' / 根节点=' + kt.cls + ' / 子节点=' + kt.nodes });
const backClicked = clickEl('[data-host-tab="memory"]');
const backUp = backClicked ? await waitFor(() => {
  const v = cur();
  return !!(v && v.querySelector('[data-host-body="memory"]') && v.querySelector('[data-host-tab="memtable"]'));
}, { timeoutMs: 10000, stepMs: 60 }) : false;
report({ name: 'back-to-memory', ok: !!backUp, detail: '点回「记忆」档后页签体与页签条同在=' + !!backUp });
await new Promise((res) => setTimeout(res, 500));
const redirectOf = async (appId, tabId, want) => {
  openApp({ appId });
  const ok2 = await waitFor(() => rootOf(tabId).includes(want), { timeoutMs: 10000, stepMs: 60 });
  const hostTab = (window.VirtualPhone && window.VirtualPhone.memoryApp) ? String(window.VirtualPhone.memoryApp._hostTab) : 'n/a';
  return { ok: !!ok2, hostTab };
};
const rMt = await redirectOf('memtable', 'memtable', 'mt-root');
report({ name: 'legacy-entry-redirect-memtable', ok: rMt.ok, detail: 'appId=memtable → memory#memtable=' + rMt.ok + ' | hostTab=' + rMt.hostTab });
const rCd = await redirectOf('cotdesk', 'cotdesk', 'cd-root');
report({ name: 'legacy-entry-redirect-cotdesk', ok: rCd.ok, detail: 'appId=cotdesk → memory#cotdesk=' + rCd.ok + ' | hostTab=' + rCd.hostTab });
const rKt = await redirectOf('kettle', 'kettle', 'ktl-root');
report({ name: 'legacy-entry-redirect-kettle', ok: rKt.ok, detail: 'appId=kettle → memory#kettle=' + rKt.ok + ' | hostTab=' + rKt.hostTab });
const vp = window.VirtualPhone || {};
report({
  name: 'merged-instance-slot',
  ok: !!(vp.memtableApp && vp.cotdeskApp && vp.kettleApp),
  detail: 'memtableApp=' + !!vp.memtableApp + ' / cotdeskApp=' + !!vp.cotdeskApp + ' / kettleApp=' + !!vp.kettleApp,
});