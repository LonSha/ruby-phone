/* ============================================================
 * tests/browser/scenarios/r30-diagnose-host.scen.js — R30 第 7 组：diagnose 三档宿主的真运行时读数
 * ------------------------------------------------------------
 * 本场景回答的问题（静态判据答不了的）：
 *   ① 合并后的 diagnose 在真排版引擎下**真有三档页签条**（诊断 / 诊断归因 / 诊断案头），
 *      且页签体真有内容（不是空壳）；
 *   ② 点页签能真换档并挂上对应子 App 的根节点（.dr-root / .dd-root）；
 *   ③ 切回「诊断」档时页签条**还在**（整层换 innerHTML 会冲掉它，靠 _renderHostShell 重画）；
 *   ④ 旧入口（diagnosereason / diagdesk）真能经 index.js 咽喉的别名重定向落到「diagnose + 那一档」；
 *   ⑤ 两个子实例真挂到 window.VirtualPhone.<id>App（换会话重绑表按 key 找它们）。
 * 为什么必须真跑：这五件事都是「写对了但只在真 DOM 里才成立」的形态
 *   （页签条被 innerHTML 重写冲掉 / 子 view 取不到容器就退回自带图层 / 重定向只改 appId 不改 tab）。
 * ============================================================ */
import { installBrowserHost, waitFor } from '/tests/browser/host-stub.mjs';
report({ name: 'scenario-source', ok: true, detail: 'r30-diagnose-host' });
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
/* 关实例弹窗（否则每一步的命中测试都会命中弹窗）。 */
const modalShown = await waitFor(() => !!document.getElementById('st-phone-update-modal'), { timeoutMs: 6000 });
if (modalShown) {
  const m = document.getElementById('st-phone-update-modal');
  const btn = m && m.querySelector('.st-phone-update-btn-primary');
  if (btn) btn.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  await waitFor(() => !document.getElementById('st-phone-update-modal'), { timeoutMs: 5000 });
}
const cur = () => document.querySelector('.view-stack-container .phone-view-current');
const openApp = (detail) => window.dispatchEvent(new CustomEvent('phone:openApp', { detail }));
/* 一、打开 diagnose：首屏是诊断本体（`.dg-root`），页签条 `.diagnose-hub` + `[data-host-tab]` 三档。 */
openApp({ appId: 'diagnose' });
const hubUp = await waitFor(() => {
  const v = cur();
  return !!(v && v.querySelector('.diagnose-hub') && v.querySelector('.diagnose-hub-body') && v.querySelector('.host-tab-bar'));
}, { timeoutMs: 10000 });
report({ name: 'diagnose-host-hub', ok: !!hubUp, detail: 'diagnose 首屏 .diagnose-hub / .diagnose-hub-body / .host-tab-bar 同在 = ' + !!hubUp });
const tabs = hubUp ? [...cur().querySelectorAll('.diagnose-hub [data-host-tab]')] : [];
const ids = tabs.map((t) => t.getAttribute('data-host-tab'));
/* [R30 · 第 20 组] 页签数改成**活锚**：`1 + 别名表里落 diagnose 的子 App 数`。
 *   死值（本轮实测 4 / 5 / 6 / 11）每推进一组合并就红一次，而它守的语义是「并进来的都必须有档」，
 *   与具体条数无关 —— 判据值一律取自 config/app-merge-aliases.js 这张真源。 */
let kidIds = [];
try {
  const am = await import('/config/app-merge-aliases.js');
  kidIds = Object.keys(am.MERGED_APP_TABS).filter((k) => am.mergedHostOf(k) === 'diagnose');
} catch (_e) { kidIds = []; }
const seenTabIds = tabs.map((t) => t.getAttribute('data-host-tab'));
const absentKids = kidIds.filter((k) => !seenTabIds.includes(k));
report({
  name: 'diagnose-host-tab-count',
  ok: kidIds.length > 0 && tabs.length === kidIds.length + 1,
  detail: '页签数=' + tabs.length + ' 应为 本体1+别名表子App' + kidIds.length + ' [' + seenTabIds.join(',') + ']',
});
report({
  name: 'diagnose-host-tab-kids',
  ok: kidIds.length > 0 && absentKids.length === 0,
  detail: '别名表登记落 diagnose 的子 App ' + kidIds.length + ' 只，缺页签：[' + absentKids.join(',') + ']',
});

const labels = tabs.map((t) => String(t.textContent || '').trim());
report({
  name: 'diagnose-host-tab-labels',
  ok: labels.includes('诊断') && labels.includes('诊断归因') && labels.includes('诊断案头'),
  detail: labels.join('|'),
});
const barBox = tabs.length ? tabs[0].getBoundingClientRect() : null;
report({
  name: 'diagnose-host-tab-box',
  ok: !!(barBox && barBox.width > 20 && barBox.height > 10),
  detail: barBox ? ('首格 ' + Math.round(barBox.width) + 'x' + Math.round(barBox.height)) : '无页签',
});
/* 一之二、第一档本体真画出来（.dg-root 在页签体里，不是空壳）。 */
const selfUp = await waitFor(() => {
  const body = cur() && cur().querySelector('.diagnose-hub-body');
  if (!body) return false;
  if (body.getAttribute('data-host-body') !== 'diagnose') return false;
  return !!body.querySelector('.dg-root');
}, { timeoutMs: 10000, stepMs: 50 });
report({
  name: 'self-mount-diagnose',
  ok: !!selfUp,
  detail: '诊断档 .dg-root 挂上=' + !!selfUp
    + ' / 子节点=' + (cur() && cur().querySelector('.diagnose-hub-body') ? cur().querySelector('.diagnose-hub-body').querySelectorAll('*').length : 0),
});
/* 二、点页签真换档 + 子 App 根节点真挂上（每档一个可辨认根类） */
/* [R30 · 第 20 组] **点击必须限定在本宿主自己的页签条里**：diagnose 已并进 settings，
 *   外层 settings 的页签条也有一个 id 叫 'diagnose'，而它在文档顺序上更靠前
 *   ⇒ 不限定就点到 settings 那一档（实测：diagnose 自己的 _hostTab 一直停在 diagdesk）。 */
const clickTab = (id) => {
  const b = cur() && cur().querySelector('.diagnose-hub [data-host-tab="' + id + '"]');
  if (b) b.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  return !!b;
};
const SUB_ROOTS = [
  ['diagnosereason', '.dr-root', '诊断归因'],
  ['diagdesk', '.dd-root', '诊断案头'],
];
for (const [tab, sel, label] of SUB_ROOTS) {
  const clicked = clickTab(tab);
  const mounted = clicked ? await waitFor(() => {
    const body = cur() && cur().querySelector('.diagnose-hub-body');
    if (!body) return false;
    if (body.getAttribute('data-host-body') !== tab) return false;
    return !!body.querySelector(sel);
  }, { timeoutMs: 8000, stepMs: 50 }) : false;
  report({
    name: 'tab-mount-' + tab,
    ok: !!mounted,
    detail: label + '：点页签=' + clicked + ' / 根 ' + sel + ' 挂上=' + !!mounted
      + ' / 子节点=' + (cur() && cur().querySelector('.diagnose-hub-body') ? cur().querySelector('.diagnose-hub-body').querySelectorAll('*').length : 0),
  });
}
/* 三、切回诊断档：整层换 innerHTML 后页签条必须还在，诊断本体重新画出来 */
const backClicked = clickTab('diagnose');
const barBack = backClicked ? await waitFor(() => {
  const v = cur();
  return !!(v && v.querySelector('.diagnose-hub') && v.querySelector('.diagnose-hub-body')
    && v.querySelector('.diagnose-hub-body').getAttribute('data-host-body') === 'diagnose'
    && v.querySelector('.dg-root') && v.querySelector('.host-tab-bar'));
}, { timeoutMs: 10000, stepMs: 50 }) : false;
report({
  name: 'bar-restored-on-diagnose',
  ok: !!barBack,
  detail: '切回诊断档后 .diagnose-hub / .host-tab-bar / .dg-root 同在=' + !!barBack
    + ' | hub=' + !!(cur() && cur().querySelector('.diagnose-hub'))
    + ' bar=' + !!(cur() && cur().querySelector('.host-tab-bar'))
    + ' body=' + (cur() && cur().querySelector('.diagnose-hub-body') ? cur().querySelector('.diagnose-hub-body').getAttribute('data-host-body') : 'no-body')
    + ' root=' + !!(cur() && cur().querySelector('.dg-root'))
    + ' hostTab=' + (window.VirtualPhone && window.VirtualPhone.diagnoseApp ? window.VirtualPhone.diagnoseApp._hostTab : 'n/a'),
});
/* 四、旧入口重定向：派发 diagnosereason（已并入 diagnose）必须落到 diagnose 的那一档 */
await new Promise((res) => setTimeout(res, 500));
openApp({ appId: 'diagnosereason' });
const redirected = await waitFor(() => {
  const body = cur() && cur().querySelector('.diagnose-hub-body');
  if (!body) return false;
  if (body.getAttribute('data-host-body') !== 'diagnosereason') return false;
  return !!body.querySelector('.dr-root');
}, { timeoutMs: 10000, stepMs: 50 });
report({
  name: 'legacy-entry-redirect-diagnosereason',
  ok: !!redirected,
  detail: 'appId=diagnosereason 重定向到 diagnose#diagnosereason 并挂上页签体=' + !!redirected
    + ' | hostTab=' + (window.VirtualPhone && window.VirtualPhone.diagnoseApp ? window.VirtualPhone.diagnoseApp._hostTab : 'n/a')
    + ' | body=' + (cur() && cur().querySelector('.diagnose-hub-body') ? cur().querySelector('.diagnose-hub-body').getAttribute('data-host-body') : 'no-body')
    + ' | app=' + !!(cur() && cur().querySelector('.dg-root'))
    + ' | hub=' + !!(cur() && cur().querySelector('.diagnose-hub')),
});
/* 五、两个子实例真挂在 window.VirtualPhone.<id>App（换会话重绑表按 key 找它们） */
const slots = ['diagnoseReasonApp', 'diagdeskApp'];
const missing = slots.filter((k) => !(window.VirtualPhone && window.VirtualPhone[k]));
report({
  name: 'merged-instance-slots',
  ok: missing.length === 0,
  detail: 'VirtualPhone 槽位齐=' + (missing.length === 0) + ' 缺：' + (missing.join(',') || '无'),
});
/* 六、旧入口 diagdesk 也走同一条咽喉（再验一条，防「只对一条别名生效」） */
await new Promise((res) => setTimeout(res, 500));
openApp({ appId: 'diagdesk' });
const redirected2 = await waitFor(() => {
  const body = cur() && cur().querySelector('.diagnose-hub-body');
  if (!body) return false;
  if (body.getAttribute('data-host-body') !== 'diagdesk') return false;
  return !!body.querySelector('.dd-root');
}, { timeoutMs: 10000, stepMs: 50 });
report({
  name: 'legacy-entry-redirect-diagdesk',
  ok: !!redirected2,
  detail: 'appId=diagdesk 重定向到 diagnose#diagdesk 并挂上页签体=' + !!redirected2,
});