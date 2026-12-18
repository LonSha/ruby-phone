/* ============================================================
 * tests/browser/scenarios/r30-daily-host.scen.js — R30 第 11 组：daily 五档宿主（总结案头 / 纪念日 / 心境 / 成就簿并入）的真运行时读数
 * ------------------------------------------------------------
 * 本场景回答的问题（静态判据答不了的）：
 *   ① 生活织机 App 的页签条在真排版引擎下**真有五档**（生活织机 / 总结案头 / 纪念日 / 心境 / 成就簿）；
 *   ② 首档「生活织机」真挂上本体（`.daily-root`），不是被页签壳挡成空屏；
 *   ③ 点「总结案头」真换档并挂 `.sm-root`；点「纪念日」挂 `.ad-root`；点「心境」挂 `.mood-root`；点「成就簿」挂 `.ach-root`；
 *   ④ 点回「生活织机」档，本体照旧；
 *   ⑤ 旧入口 summdesk / annidate / mood / achievement 真能经 index.js 咽喉的别名重定向落到「daily + 那一档」；
 *   ⑥ 四个子实例真挂到 window.VirtualPhone.summdeskApp / annidateApp / moodApp / achievementApp。
 * ============================================================ */
import { installBrowserHost, waitFor } from '/tests/browser/host-stub.mjs';
report({ name: 'scenario-source', ok: true, detail: 'r30-daily-host' });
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
/* 一、打开 daily：页签条五档（生活织机 / 总结案头 / 纪念日 / 心境 / 成就簿） */
openApp({ appId: 'daily' });
const barUp = await waitFor(() => {
  const v = cur();
  return !!(v && v.querySelector('.daily-hub .host-tab-bar') && v.querySelector('[data-host-tab="summdesk"]'));
}, { timeoutMs: 12000, stepMs: 60 });
report({ name: 'daily-host-bar', ok: !!barUp, detail: 'daily 首屏页签条含 [data-host-tab=summdesk] = ' + !!barUp });
const tabs = barUp ? [...cur().querySelectorAll('.daily-hub [data-host-tab]')] : [];
const labels = tabs.map((t) => String(t.textContent || '').trim());
report({
  name: 'daily-host-tab-count',
  ok: tabs.length === 5,
  detail: '页签数=' + tabs.length + ' [' + labels.join('|') + ']',
});
report({
  name: 'daily-host-tab-labels',
  ok: ['生活织机', '总结案头', '纪念日', '心境', '成就簿'].every((x) => labels.includes(x)),
  detail: labels.join('|'),
});
/* 二、首档「生活织机」真挂上本体（.daily-root 那一屏） */
const selfUp = await waitFor(() => {
  const body = cur() && cur().querySelector('.daily-hub-body');
  return !!(body && body.querySelector('.daily-root'));
}, { timeoutMs: 10000, stepMs: 60 });
report({ name: 'tab-mount-daily', ok: !!selfUp, detail: '首档 .daily-root 挂上=' + !!selfUp });
/* 三、点四档被并的 App，各自的根节点真挂上 */
const clickEl = (sel) => {
  const el = cur() && cur().querySelector(sel);
  if (el) el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  return !!el;
};
const mountOf = async (tabId, cls) => {
  const clicked = clickEl('[data-host-tab="' + tabId + '"]');
  if (!clicked) return { clicked: false, mounted: false, nodes: 0 };
  const mounted = await waitFor(() => {
    const body = cur() && cur().querySelector('.daily-hub-body');
    return !!(body && body.querySelector(cls));
  }, { timeoutMs: 10000, stepMs: 60 });
  const body = cur() && cur().querySelector('.daily-hub-body');
  return { clicked, mounted: !!mounted, nodes: body ? body.querySelectorAll('*').length : 0 };
};
const sm = await mountOf('summdesk', '.sm-root');
report({ name: 'tab-mount-summdesk', ok: sm.mounted, detail: '点「总结案头」=' + sm.clicked + ' / .sm-root 挂上=' + sm.mounted + ' / 子节点=' + sm.nodes });
const ad = await mountOf('annidate', '.ad-root');
report({ name: 'tab-mount-annidate', ok: ad.mounted, detail: '点「纪念日」=' + ad.clicked + ' / .ad-root 挂上=' + ad.mounted + ' / 子节点=' + ad.nodes });
const mo = await mountOf('mood', '.mood-root');
report({ name: 'tab-mount-mood', ok: mo.mounted, detail: '点「心境」=' + mo.clicked + ' / .mood-root 挂上=' + mo.mounted + ' / 子节点=' + mo.nodes });
const ac = await mountOf('achievement', '.ach-root');
report({ name: 'tab-mount-achievement', ok: ac.mounted, detail: '点「成就簿」=' + ac.clicked + ' / .ach-root 挂上=' + ac.mounted + ' / 子节点=' + ac.nodes });
/* 四、点回「生活织机」档：本体照旧在，页签条仍在 */
const backClicked = clickEl('[data-host-tab="daily"]');
const backUp = backClicked ? await waitFor(() => {
  const v = cur();
  const body = v && v.querySelector('.daily-hub-body');
  return !!(body && body.querySelector('.daily-root') && v.querySelector('.daily-hub .host-tab-bar'));
}, { timeoutMs: 10000, stepMs: 60 }) : false;
report({ name: 'back-to-daily', ok: !!backUp, detail: '点回「生活织机」档后 .daily-root 与页签条同在=' + !!backUp });
/* 五、旧入口重定向：派发四只已并入 daily 的 appId，必须落到 daily 的对应档 */
await new Promise((res) => setTimeout(res, 500));
const redirectOf = async (appId, cls) => {
  openApp({ appId });
  const ok2 = await waitFor(() => {
    const body = cur() && cur().querySelector('.daily-hub-body');
    return !!(body && body.querySelector(cls));
  }, { timeoutMs: 10000, stepMs: 60 });
  const hostTab = (window.VirtualPhone && window.VirtualPhone.dailyApp) ? String(window.VirtualPhone.dailyApp._hostTab) : 'n/a';
  return { ok: !!ok2, hostTab };
};
const rSm = await redirectOf('summdesk', '.sm-root');
report({ name: 'legacy-entry-redirect-summdesk', ok: rSm.ok, detail: 'appId=summdesk 重定向到 daily#summdesk=' + rSm.ok + ' | hostTab=' + rSm.hostTab });
const rAd = await redirectOf('annidate', '.ad-root');
report({ name: 'legacy-entry-redirect-annidate', ok: rAd.ok, detail: 'appId=annidate 重定向到 daily#annidate=' + rAd.ok + ' | hostTab=' + rAd.hostTab });
const rMo = await redirectOf('mood', '.mood-root');
report({ name: 'legacy-entry-redirect-mood', ok: rMo.ok, detail: 'appId=mood 重定向到 daily#mood=' + rMo.ok + ' | hostTab=' + rMo.hostTab });
const rAc = await redirectOf('achievement', '.ach-root');
report({ name: 'legacy-entry-redirect-achievement', ok: rAc.ok, detail: 'appId=achievement 重定向到 daily#achievement=' + rAc.ok + ' | hostTab=' + rAc.hostTab });
/* 六、四个子实例真挂在 window.VirtualPhone 对应槽位（换会话重绑表按 key 找它们） */
const vp = window.VirtualPhone || {};
const slots = !!(vp.summdeskApp && vp.annidateApp && vp.moodApp && vp.achievementApp);
report({
  name: 'merged-instance-slot',
  ok: slots,
  detail: 'summdeskApp=' + !!vp.summdeskApp + ' / annidateApp=' + !!vp.annidateApp + ' / moodApp=' + !!vp.moodApp + ' / achievementApp=' + !!vp.achievementApp,
});