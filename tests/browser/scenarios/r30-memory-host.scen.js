/* ============================================================
 * tests/browser/scenarios/r30-memory-host.scen.js — R30 第 5 组：memory 六档宿主的真运行时读数
 * ------------------------------------------------------------
 * 本场景回答的问题（静态判据答不了的）：
 *   ① 合并后的 memory 在真排版引擎下**真的有六档页签条**，且页签体真有内容（不是空壳）；
 *   ② 点页签能真换档并挂上对应子 App 的根节点（时光胶囊 / 灵感工坊 / 召回治理台 /
 *      词法评分案头 / 杂志）；
 *   ③ 切回「记忆」档时页签条**还在**（整层换 innerHTML 会冲掉它，靠 _renderHostShell 重画）；
 *   ④ 旧入口（sourcebook / magazine …）真能经 index.js 咽喉的别名重定向落到「memory + 那一档」；
 *   ⑤ 五个子实例真挂到 window.VirtualPhone.<id>App（换会话重绑表按 key 找它们）。
 * 为什么必须真跑：这五件事都是「写对了但只在真 DOM 里才成立」的形态
 *   （页签条被 innerHTML 重写冲掉 / 子 view 取不到容器就退回自带图层 / 重定向只改 appId 不改 tab）。
 * ============================================================ */
import { installBrowserHost, waitFor } from '/tests/browser/host-stub.mjs';
report({ name: 'scenario-source', ok: true, detail: 'r30-memory-host' });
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
/* 一、打开 memory：首屏是记忆本体（`.mem-root`），页签条 `.memory-hub` + `[data-host-tab]` 六档。 */
openApp({ appId: 'memory' });
const hubUp = await waitFor(() => {
  const v = cur();
  return !!(v && v.querySelector('.memory-hub') && v.querySelector('.memory-hub-body') && v.querySelector('.host-tab-bar'));
}, { timeoutMs: 10000 });
report({ name: 'memory-host-hub', ok: !!hubUp, detail: 'memory 首屏 .memory-hub / .memory-hub-body / .host-tab-bar 同在 = ' + !!hubUp });
const tabs = hubUp ? [...cur().querySelectorAll('.memory-hub [data-host-tab]')] : [];
const ids = tabs.map((t) => t.getAttribute('data-host-tab'));
/* [R30 · 第 20 组] 页签数改成**活锚**：`1 + 别名表里落 memory 的子 App 数`。
 *   死值（本轮实测 4 / 5 / 6 / 11）每推进一组合并就红一次，而它守的语义是「并进来的都必须有档」，
 *   与具体条数无关 —— 判据值一律取自 config/app-merge-aliases.js 这张真源。 */
let kidIds = [];
try {
  const am = await import('/config/app-merge-aliases.js');
  kidIds = Object.keys(am.MERGED_APP_TABS).filter((k) => am.mergedHostOf(k) === 'memory');
} catch (_e) { kidIds = []; }
const seenTabIds = tabs.map((t) => t.getAttribute('data-host-tab'));
const absentKids = kidIds.filter((k) => !seenTabIds.includes(k));
report({
  name: 'memory-host-tab-count',
  ok: kidIds.length > 0 && tabs.length === kidIds.length + 1,
  detail: '页签数=' + tabs.length + ' 应为 本体1+别名表子App' + kidIds.length + ' [' + seenTabIds.join(',') + ']',
});
report({
  name: 'memory-host-tab-kids',
  ok: kidIds.length > 0 && absentKids.length === 0,
  detail: '别名表登记落 memory 的子 App ' + kidIds.length + ' 只，缺页签：[' + absentKids.join(',') + ']',
});

const labels = tabs.map((t) => String(t.textContent || '').trim());
report({
  name: 'memory-host-tab-labels',
  ok: labels.includes('记忆') && labels.includes('时光胶囊') && labels.includes('灵感工坊')
    && labels.includes('召回治理台') && labels.includes('词法评分案头') && labels.includes('杂志'),
  detail: labels.join('|'),
});
const barBox = tabs.length ? tabs[0].getBoundingClientRect() : null;
report({
  name: 'memory-host-tab-box',
  ok: !!(barBox && barBox.width > 20 && barBox.height > 10),
  detail: barBox ? ('首格 ' + Math.round(barBox.width) + 'x' + Math.round(barBox.height)) : '无页签',
});
/* 二、点页签真换档 + 子 App 根节点真挂上（每档一个可辨认根类） */
const clickTab = (id) => {
  const b = cur() && cur().querySelector('[data-host-tab="' + id + '"]');
  if (b) b.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  return !!b;
};
const SUB_ROOTS = [
  ['sourcebook', '.sbr-root', '时光胶囊'],
  ['playbook', '.playbook-root', '灵感工坊'],
  ['recall', '.rcl-root', '召回治理台'],
  ['lexiscore', '.ls-root', '词法评分案头'],
  ['magazine', '.mgz-root', '杂志'],
];
for (const [tab, sel, label] of SUB_ROOTS) {
  const clicked = clickTab(tab);
  const mounted = clicked ? await waitFor(() => {
/* [R30 · 第 20 组] memory 的页签体从「每次重建一个」改成「每档一个常驻 div」（ensureHostBodies），
 *   于是 `.memory-hub-body` 不再唯一：quereySelector 拿到的是第一个（永远是「记忆」那一档），
 *   判据以为「点了没切档」而恒红。改成**按属性选**（选中目标档自己那个），语义一条未变。 */
    const body = cur() && cur().querySelector('.memory-hub-body[data-host-body="' + tab + '"]');
    if (!body) return false;
    return !!body.querySelector(sel);
  }, { timeoutMs: 8000, stepMs: 50 }) : false;
  report({
    name: 'tab-mount-' + tab,
    ok: !!mounted,
    detail: label + '：点页签=' + clicked + ' / 根 ' + sel + ' 挂上=' + !!mounted
      + ' / 子节点=' + (cur() && cur().querySelector('.memory-hub-body[data-host-body="' + tab + '"]') ? cur().querySelector('.memory-hub-body[data-host-body="' + tab + '"]').querySelectorAll('*').length : 0),
  });
}
/* 三、切回记忆档：整层换 innerHTML 后页签条必须还在，记忆本体重新画出来 */
const backClicked = clickTab('memory');
const barBack = backClicked ? await waitFor(() => {
  const v = cur();
  return !!(v && v.querySelector('.memory-hub') && v.querySelector('.memory-hub-body')
    && v.querySelector('.memory-hub-body').getAttribute('data-host-body') === 'memory'
    && v.querySelector('.mem-root') && v.querySelector('.host-tab-bar'));
}, { timeoutMs: 10000, stepMs: 50 }) : false;
report({
  name: 'bar-restored-on-memory',
  ok: !!barBack,
  detail: '切回记忆档后 .memory-hub / .host-tab-bar / .mem-root 同在=' + !!barBack,
});
/* 四、旧入口重定向：派发 sourcebook（已并入 memory）必须落到 memory 的那一档 */
await new Promise((res) => setTimeout(res, 500));
openApp({ appId: 'sourcebook' });
const redirected = await waitFor(() => {
  const body = cur() && cur().querySelector('.memory-hub-body[data-host-body="sourcebook"]');
  if (!body) return false;
  return !!body.querySelector('.sbr-root');
}, { timeoutMs: 10000, stepMs: 50 });
report({
  name: 'legacy-entry-redirect-sourcebook',
  ok: !!redirected,
  detail: 'appId=sourcebook 重定向到 memory#sourcebook 并挂上页签体=' + !!redirected
    + ' | hostTab=' + (window.VirtualPhone && window.VirtualPhone.memoryApp ? window.VirtualPhone.memoryApp._hostTab : 'n/a')
    + ' | body=' + (cur() && cur().querySelector('.memory-hub-body') ? cur().querySelector('.memory-hub-body').getAttribute('data-host-body') : 'no-body')
    + ' | app=' + !!(cur() && cur().querySelector('.mem-root'))
    + ' | hub=' + !!(cur() && cur().querySelector('.memory-hub')),
});
/* 五、五个子实例真挂在 window.VirtualPhone.<id>App（换会话重绑表按 key 找它们） */
const slots = ['sourcebookApp', 'playbookApp', 'recallApp', 'lexiscoreApp', 'magazineApp'];
const missing = slots.filter((k) => !(window.VirtualPhone && window.VirtualPhone[k]));
report({
  name: 'merged-instance-slots',
  ok: missing.length === 0,
  detail: 'VirtualPhone 槽位齐=' + (missing.length === 0) + ' 缺：' + (missing.join(',') || '无'),
});
/* 六、旧入口 magazine 也走同一条咽喉（再验一条，防「只对一条别名生效」） */
await new Promise((res) => setTimeout(res, 500));
openApp({ appId: 'magazine' });
const redirected2 = await waitFor(() => {
  const body = cur() && cur().querySelector('.memory-hub-body[data-host-body="magazine"]');
  if (!body) return false;
  return !!body.querySelector('.mgz-root');
}, { timeoutMs: 10000, stepMs: 50 });
report({
  name: 'legacy-entry-redirect-magazine',
  ok: !!redirected2,
  detail: 'appId=magazine 重定向到 memory#magazine 并挂上页签体=' + !!redirected2,
});
