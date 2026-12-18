/* ============================================================
 * tests/browser/scenarios/r30-music-host.scen.js — R30 第 10 组：music 四档宿主（曲库案头 / 音效盒 / 歌词与模式并入）的真运行时读数
 * ------------------------------------------------------------
 * 本场景回答的问题（静态判据答不了的）：
 *   ① 音乐 App 的页签条在真排版引擎下**真有四档**（音乐 / 曲库案头 / 音效盒 / 歌词与模式）；
 *   ② 首档「音乐」真挂上本体（`.music-app[data-view="music-settings"]`），不是被页签壳挡成空屏；
 *   ③ 点「曲库案头」真换档并挂 `.msd-root`；点「音效盒」挂 `.snd-root`；点「歌词与模式」挂 `.mc-root`；
 *   ④ 点回「音乐」档，本体照旧；
 *   ⑤ 旧入口 musicdesk / soundkit / musiccore 真能经 index.js 咽喉的别名重定向落到「music + 那一档」；
 *   ⑥ 三个子实例真挂到 window.VirtualPhone.musicdeskApp / soundkitApp / musicCoreApp。
 * ============================================================ */
import { installBrowserHost, waitFor } from '/tests/browser/host-stub.mjs';
report({ name: 'scenario-source', ok: true, detail: 'r30-music-host' });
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
/* 一、打开 music：页签条四档（音乐 / 曲库案头 / 音效盒 / 歌词与模式） */
openApp({ appId: 'music' });
const barUp = await waitFor(() => {
  const v = cur();
  return !!(v && v.querySelector('.music-hub .host-tab-bar') && v.querySelector('[data-host-tab="musicdesk"]'));
}, { timeoutMs: 12000, stepMs: 60 });
report({ name: 'music-host-bar', ok: !!barUp, detail: 'music 首屏页签条含 [data-host-tab=musicdesk] = ' + !!barUp });
const tabs = barUp ? [...cur().querySelectorAll('.music-hub [data-host-tab]')] : [];
const labels = tabs.map((t) => String(t.textContent || '').trim());
report({
  name: 'music-host-tab-count',
  ok: tabs.length === 4,
  detail: '页签数=' + tabs.length + ' [' + labels.join('|') + ']',
});
report({
  name: 'music-host-tab-labels',
  ok: ['音乐', '曲库案头', '音效盒', '歌词与模式'].every((x) => labels.includes(x)),
  detail: labels.join('|'),
});
/* 二、首档「音乐」真挂上本体（music-settings 那一屏） */
const selfUp = await waitFor(() => {
  const body = cur() && cur().querySelector('.music-hub-body');
  return !!(body && body.querySelector('.music-app'));
}, { timeoutMs: 10000, stepMs: 60 });
report({ name: 'tab-mount-music', ok: !!selfUp, detail: '首档 .music-app 挂上=' + !!selfUp });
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
    const body = cur() && cur().querySelector('.music-hub-body');
    return !!(body && body.querySelector(cls));
  }, { timeoutMs: 10000, stepMs: 60 });
  const body = cur() && cur().querySelector('.music-hub-body');
  return { clicked, mounted: !!mounted, nodes: body ? body.querySelectorAll('*').length : 0 };
};
const desk = await mountOf('musicdesk', '.msd-root');
report({ name: 'tab-mount-musicdesk', ok: desk.mounted, detail: '点「曲库案头」=' + desk.clicked + ' / .msd-root 挂上=' + desk.mounted + ' / 子节点=' + desk.nodes });
const kit = await mountOf('soundkit', '.snd-root');
report({ name: 'tab-mount-soundkit', ok: kit.mounted, detail: '点「音效盒」=' + kit.clicked + ' / .snd-root 挂上=' + kit.mounted + ' / 子节点=' + kit.nodes });
const core = await mountOf('musiccore', '.mc-root');
report({ name: 'tab-mount-musiccore', ok: core.mounted, detail: '点「歌词与模式」=' + core.clicked + ' / .mc-root 挂上=' + core.mounted + ' / 子节点=' + core.nodes });
/* 四、点回「音乐」档：本体照旧在，页签条仍在 */
const backClicked = clickEl('[data-host-tab="music"]');
const backUp = backClicked ? await waitFor(() => {
  const v = cur();
  const body = v && v.querySelector('.music-hub-body');
  return !!(body && body.querySelector('.music-app') && v.querySelector('.music-hub .host-tab-bar'));
}, { timeoutMs: 10000, stepMs: 60 }) : false;
report({ name: 'back-to-music', ok: !!backUp, detail: '点回「音乐」档后 .music-app 与页签条同在=' + !!backUp });
/* 五、旧入口重定向：派发三只已并入 music 的 appId，必须落到 music 的对应档 */
await new Promise((res) => setTimeout(res, 500));
const redirectOf = async (appId, cls) => {
  openApp({ appId });
  const ok2 = await waitFor(() => {
    const body = cur() && cur().querySelector('.music-hub-body');
    return !!(body && body.querySelector(cls));
  }, { timeoutMs: 10000, stepMs: 60 });
  const hostTab = (window.VirtualPhone && window.VirtualPhone.musicApp) ? String(window.VirtualPhone.musicApp._hostTab) : 'n/a';
  return { ok: !!ok2, hostTab };
};
const rDesk = await redirectOf('musicdesk', '.msd-root');
report({ name: 'legacy-entry-redirect-musicdesk', ok: rDesk.ok, detail: 'appId=musicdesk 重定向到 music#musicdesk=' + rDesk.ok + ' | hostTab=' + rDesk.hostTab });
const rKit = await redirectOf('soundkit', '.snd-root');
report({ name: 'legacy-entry-redirect-soundkit', ok: rKit.ok, detail: 'appId=soundkit 重定向到 music#soundkit=' + rKit.ok + ' | hostTab=' + rKit.hostTab });
const rCore = await redirectOf('musiccore', '.mc-root');
report({ name: 'legacy-entry-redirect-musiccore', ok: rCore.ok, detail: 'appId=musiccore 重定向到 music#musiccore=' + rCore.ok + ' | hostTab=' + rCore.hostTab });
/* 六、三个子实例真挂在 window.VirtualPhone 对应槽位（换会话重绑表按 key 找它们） */
const vp = window.VirtualPhone || {};
const slots = !!(vp.musicdeskApp && vp.soundkitApp && vp.musicCoreApp);
report({
  name: 'merged-instance-slot',
  ok: slots,
  detail: 'musicdeskApp=' + !!vp.musicdeskApp + ' / soundkitApp=' + !!vp.soundkitApp + ' / musicCoreApp=' + !!vp.musicCoreApp,
});