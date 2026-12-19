/* ============================================================
 * tests/browser/scenarios/r30-focus-host.scen.js — R30 第 13 组：focus 四档宿主（打卡 / 洞察 / 牌桌案头并入）的真运行时读数
 * ------------------------------------------------------------
 * 本场景回答的问题（静态判据答不了的）：
 *   ① 番茄钟 App 的页签条在真排版引擎下**真有四档**（番茄钟 / 打卡 / 洞察 / 牌桌案头）；
 *   ② 首档「番茄钟」真挂上本体；
 *   ③ 点「打卡」「洞察」「牌桌案头」真换档并各自挂上根节点（className 以 -root 结尾）；
 *   ④ 点回「番茄钟」档，本体照旧；
 *   ⑤ 旧入口 punchcard / usage / cardtable 真能经 index.js 咽喉的别名重定向落到「focus + 那一档」；
 *   ⑥ 三个子实例真挂到 window.VirtualPhone.punchcardApp / usageApp / cardtableApp。
 * ============================================================ */
import { installBrowserHost, waitFor } from '/tests/browser/host-stub.mjs';
/* [R30 · 第 20 组] 页签体里多了一层 .host-sub-body 常驻子容器（hostSubBodies 的挂载点）：
 *   真正的内容根在它里面，故「根类」一律**向下找**，不再只看 firstElementChild。 */
const rootIn = (body) => {
  if (!body || typeof body.querySelector !== 'function') return null;
  const hit = body.querySelector('[class*="-root"]');
  return hit || body.firstElementChild;
};
report({ name: 'scenario-source', ok: true, detail: 'r30-focus-host' });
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
/* 一、打开 focus：页签条四档 */
openApp({ appId: 'focus' });
const barUp = await waitFor(() => {
  const v = cur();
  return !!(v && v.querySelector('[data-host-tab="punchcard"]') && v.querySelector('[data-host-tab="cardtable"]'));
}, { timeoutMs: 12000, stepMs: 60 });
report({ name: 'focus-host-bar', ok: !!barUp, detail: 'focus 首屏页签条含 [data-host-tab=punchcard|cardtable] = ' + !!barUp });
const tabs = (cur() && barUp) ? [...cur().querySelectorAll('.fc-hub [data-host-tab]')] : [];
const labels = tabs.map((t) => String(t.textContent || '').trim());
/* [R30 · 第 20 组] 页签数改成**活锚**：`1 + 别名表里落 focus 的子 App 数`。
 *   死值（本轮实测 4 / 5 / 6 / 11）每推进一组合并就红一次，而它守的语义是「并进来的都必须有档」，
 *   与具体条数无关 —— 判据值一律取自 config/app-merge-aliases.js 这张真源。 */
let kidIds = [];
try {
  const am = await import('/config/app-merge-aliases.js');
  kidIds = Object.keys(am.MERGED_APP_TABS).filter((k) => am.mergedHostOf(k) === 'focus');
} catch (_e) { kidIds = []; }
const seenTabIds = tabs.map((t) => t.getAttribute('data-host-tab'));
const absentKids = kidIds.filter((k) => !seenTabIds.includes(k));
report({
  name: 'focus-host-tab-count',
  ok: kidIds.length > 0 && tabs.length === kidIds.length + 1,
  detail: '页签数=' + tabs.length + ' 应为 本体1+别名表子App' + kidIds.length + ' [' + seenTabIds.join(',') + ']',
});
report({
  name: 'focus-host-tab-kids',
  ok: kidIds.length > 0 && absentKids.length === 0,
  detail: '别名表登记落 focus 的子 App ' + kidIds.length + ' 只，缺页签：[' + absentKids.join(',') + ']',
});

report({
  name: 'focus-host-tab-labels',
  ok: ['番茄钟', '打卡', '洞察', '牌桌案头'].every((x) => labels.includes(x)),
  detail: labels.join('|'),
});
/* 二、首档真挂本体（-root 结尾的根节点） */
const selfUp = await waitFor(() => {
  const body = cur() && cur().querySelector('[data-host-body="focus"]');
  const first = body && rootIn(body);
  return !!(first && String(first.className || '').includes('-root'));
}, { timeoutMs: 10000, stepMs: 60 });
report({ name: 'tab-mount-focus', ok: !!selfUp, detail: '首档本体根节点挂上=' + !!selfUp });
/* 三、点三档被并的 App，各自的根节点真挂上 */
const clickEl = (sel) => {
  const el = cur() && cur().querySelector(sel);
  if (el) el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  return !!el;
};
const bodyOf = (tabId) => cur() && cur().querySelector('[data-host-body="' + tabId + '"]');
const mountOf = async (tabId) => {
  const clicked = clickEl('[data-host-tab="' + tabId + '"]');
  if (!clicked) return { clicked: false, mounted: false, nodes: 0, cls: '' };
  const mounted = await waitFor(() => {
    const body = bodyOf(tabId);
    const first = body && rootIn(body);
    return !!(first && String(first.className || '').includes('-root'));
  }, { timeoutMs: 10000, stepMs: 60 });
  const body = bodyOf(tabId);
  const first = body && rootIn(body);
  return {
    clicked, mounted: !!mounted,
    nodes: body ? body.querySelectorAll('*').length : 0,
    cls: first ? String(first.className || '') : '',
  };
};
const pch = await mountOf('punchcard');
report({ name: 'tab-mount-punchcard', ok: pch.mounted, detail: '点「打卡」=' + pch.clicked + ' / 根节点=' + pch.cls + ' / 子节点=' + pch.nodes });
const uq = await mountOf('usage');
report({ name: 'tab-mount-usage', ok: uq.mounted, detail: '点「洞察」=' + uq.clicked + ' / 根节点=' + uq.cls + ' / 子节点=' + uq.nodes });
const ct = await mountOf('cardtable');
report({ name: 'tab-mount-cardtable', ok: ct.mounted, detail: '点「牌桌案头」=' + ct.clicked + ' / 根节点=' + ct.cls + ' / 子节点=' + ct.nodes });
/* 四、点回「番茄钟」档：本体照旧在，页签条仍在 */
const backClicked = clickEl('[data-host-tab="focus"]');
const backUp = backClicked ? await waitFor(() => {
  const v = cur();
  const body = v && v.querySelector('[data-host-body="focus"]');
  const first = body && rootIn(body);
  return !!(first && String(first.className || '').includes('-root') && v.querySelector('[data-host-tab="punchcard"]'));
}, { timeoutMs: 10000, stepMs: 60 }) : false;
report({ name: 'back-to-focus', ok: !!backUp, detail: '点回「番茄钟」档后本体与页签条同在=' + !!backUp });
/* 五、旧入口重定向 */
await new Promise((res) => setTimeout(res, 500));
const redirectOf = async (appId, tabId) => {
  openApp({ appId });
  const ok2 = await waitFor(() => {
    const body = bodyOf(tabId);
    const first = body && rootIn(body);
    return !!(first && String(first.className || '').includes('-root'));
  }, { timeoutMs: 10000, stepMs: 60 });
  const hostTab = (window.VirtualPhone && window.VirtualPhone.focusApp) ? String(window.VirtualPhone.focusApp._hostTab) : 'n/a';
  return { ok: !!ok2, hostTab };
};
const rPch = await redirectOf('punchcard', 'punchcard');
report({ name: 'legacy-entry-redirect-punchcard', ok: rPch.ok, detail: 'appId=punchcard 重定向到 focus#punchcard=' + rPch.ok + ' | hostTab=' + rPch.hostTab });
const rUq = await redirectOf('usage', 'usage');
report({ name: 'legacy-entry-redirect-usage', ok: rUq.ok, detail: 'appId=usage 重定向到 focus#usage=' + rUq.ok + ' | hostTab=' + rUq.hostTab });
const rCt = await redirectOf('cardtable', 'cardtable');
report({ name: 'legacy-entry-redirect-cardtable', ok: rCt.ok, detail: 'appId=cardtable 重定向到 focus#cardtable=' + rCt.ok + ' | hostTab=' + rCt.hostTab });
/* 六、三个子实例真挂在 window.VirtualPhone 对应槽位 */
const vp = window.VirtualPhone || {};
report({
  name: 'merged-instance-slot',
  ok: !!(vp.punchcardApp && vp.usageApp && vp.cardtableApp),
  detail: 'punchcardApp=' + !!vp.punchcardApp + ' / usageApp=' + !!vp.usageApp + ' / cardtableApp=' + !!vp.cardtableApp,
});
