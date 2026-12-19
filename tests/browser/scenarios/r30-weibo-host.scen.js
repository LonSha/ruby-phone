/* ============================================================
 * tests/browser/scenarios/r30-weibo-host.scen.js — R30 第 3 组：weibo 九档宿主的真运行时读数
 * ------------------------------------------------------------
 * 本场景回答的问题（静态判据答不了的）：
 *   ① 合并后的 weibo 在真排版引擎下**真的有九档页签条**，且页签体真有内容（不是空壳）；
 *   ② 点页签能真换档并挂上对应子 App 的根节点（老福特 / Pixiv / 朋友圈 / 熟人案头…）；
 *   ③ 切回「微博」档时页签条**还在**（setContent 整层换 innerHTML 会冲掉它，靠 _mountHostBar 重贴）；
 *   ④ 旧入口（xhs …）真能经 index.js 咽喉的别名重定向落到「weibo + 那一档」。
 * 为什么必须真跑：这四件事都是「写对了但只在真 DOM 里才成立」的形态
 *   （页签条被 innerHTML 重写冲掉 / 子 view 取不到容器就退回自带图层 / 重定向只改 appId 不改 tab）。
 * ============================================================ */
import { installBrowserHost, waitFor } from '/tests/browser/host-stub.mjs';

report({ name: 'scenario-source', ok: true, detail: 'r30-weibo-host' });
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

/* 关実例弹窗（否则每一步的命中测试都会命中弹窗）。 */
const modalShown = await waitFor(() => !!document.getElementById('st-phone-update-modal'), { timeoutMs: 6000 });
if (modalShown) {
  const m = document.getElementById('st-phone-update-modal');
  const btn = m && m.querySelector('.st-phone-update-btn-primary');
  if (btn) btn.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  await waitFor(() => !document.getElementById('st-phone-update-modal'), { timeoutMs: 5000 });
}
const cur = () => document.querySelector('.view-stack-container .phone-view-current');
const openApp = (detail) => window.dispatchEvent(new CustomEvent('phone:openApp', { detail }));

/* 一、打开 weibo：首屏是微博本体（`.weibo-app`），页签条由 weibo-view.renderHome 末尾
 *   的 `_mountHostBar` 贴上来（九档按钮 `[data-host-tab]`）。 */
openApp({ appId: 'weibo' });
const hubUp = await waitFor(() => {
  const v = cur();
  return !!(v && v.querySelector('.weibo-app') && v.querySelector('.weibo-host-tabbar'));
}, { timeoutMs: 8000 });
report({ name: 'weibo-host-hub', ok: !!hubUp, detail: 'weibo 首屏 .weibo-app 与 .weibo-host-tabbar 同在 = ' + !!hubUp });
const tabs = hubUp ? [...cur().querySelectorAll('.weibo-host-tabbar [data-host-tab]')] : [];
const ids = tabs.map((t) => t.getAttribute('data-host-tab'));
/* [R30 · 第 20 组] 页签数改成**活锚**：`1 + 别名表里落 weibo 的子 App 数`。
 *   死值（本轮实测 4 / 5 / 6 / 11）每推进一组合并就红一次，而它守的语义是「并进来的都必须有档」，
 *   与具体条数无关 —— 判据值一律取自 config/app-merge-aliases.js 这张真源。 */
let kidIds = [];
try {
  const am = await import('/config/app-merge-aliases.js');
  kidIds = Object.keys(am.MERGED_APP_TABS).filter((k) => am.mergedHostOf(k) === 'weibo');
} catch (_e) { kidIds = []; }
const seenTabIds = tabs.map((t) => t.getAttribute('data-host-tab'));
const absentKids = kidIds.filter((k) => !seenTabIds.includes(k));
report({
  name: 'weibo-host-tab-count',
  ok: kidIds.length > 0 && tabs.length === kidIds.length + 1,
  detail: '页签数=' + tabs.length + ' 应为 本体1+别名表子App' + kidIds.length + ' [' + seenTabIds.join(',') + ']',
});
report({
  name: 'weibo-host-tab-kids',
  ok: kidIds.length > 0 && absentKids.length === 0,
  detail: '别名表登记落 weibo 的子 App ' + kidIds.length + ' 只，缺页签：[' + absentKids.join(',') + ']',
});

const labels = tabs.map((t) => String(t.textContent || '').trim());
report({
  name: 'weibo-host-tab-labels',
  ok: labels.includes('微博') && labels.includes('老福特') && labels.includes('熟人案头'),
  detail: labels.join('|'),
});
const barBox = tabs.length ? tabs[0].getBoundingClientRect() : null;
report({
  name: 'weibo-host-tab-box',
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
  ['lofter', '.lof-root', '老福特'],
  ['pixiv', '.pxv-root', 'Pixiv'],
  ['social', '.social-root', '朋友圈'],
  ['socialguard', '.sg-root', '熟人案头'],
];
for (const [tab, sel, label] of SUB_ROOTS) {
  const clicked = clickTab(tab);
  const mounted = clicked ? await waitFor(() => {
    const body = cur() && cur().querySelector('.weibo-hub-body');
    if (!body) return false;
    if (body.getAttribute('data-host-body') !== tab) return false;
    return !!body.querySelector(sel);
  }, { timeoutMs: 6000, stepMs: 50 }) : false;
  report({
    name: 'tab-mount-' + tab,
    ok: !!mounted,
    detail: label + '：点页签=' + clicked + ' / 根 ' + sel + ' 挂上=' + !!mounted,
  });
}

/* 三、其余六档（小红书 / B站 / 贴吧 / 桃宝 / 微博文本 / B站换算）：页签体里真有 DOM（子渲染找不到根类时看子节点数） */
/* [R30 · 合并第 6 组] 末尾两档（weibotext / bilifmt）是第 6 组新挂进来的文本试算器。 */
for (const tab of ['xhs', 'bilibili', 'tieba', 'taobao', 'weibotext', 'bilifmt']) {
  const clicked = clickTab(tab);
  const filled = clicked ? await waitFor(() => {
    const body = cur() && cur().querySelector('.weibo-hub-body');
    if (!body || body.getAttribute('data-host-body') !== tab) return false;
    return body.querySelectorAll('*').length >= 8;
  }, { timeoutMs: 6000, stepMs: 50 }) : false;
  const body = cur() && cur().querySelector('.weibo-hub-body');
  report({
    name: 'tab-mount-' + tab,
    ok: !!filled,
    detail: tab + '：子节点=' + (body ? body.querySelectorAll('*').length : 0) + ' 文本=' + (body ? String(body.textContent || '').trim().length : 0),
  });
}

/* 四、切回微博档：setContent 整层换 innerHTML 后页签条必须被重新贴上 */
const backClicked = clickTab('weibo');
const barBack = backClicked ? await waitFor(() => {
  const v = cur();
  return !!(v && v.querySelector('.weibo-app') && v.querySelector('.weibo-host-tabbar'));
}, { timeoutMs: 6000, stepMs: 50 }) : false;
report({
  name: 'bar-restored-on-weibo',
  ok: !!barBack,
  detail: '切回微博档后 .weibo-app 与 .weibo-host-tabbar 同在=' + !!barBack,
});

/* 五、旧入口重定向：派发 xhs（已并入 weibo）必须落到 weibo 的那一档 */
await new Promise((res) => setTimeout(res, 500));
openApp({ appId: 'xhs' });
const redirected = await waitFor(() => {
  const body = cur() && cur().querySelector('.weibo-hub-body');
  if (!body) return false;
  if (body.getAttribute('data-host-body') !== 'xhs') return false;
  return body.querySelectorAll('*').length >= 8;
}, { timeoutMs: 8000, stepMs: 50 });
report({
  name: 'legacy-entry-redirect-xhs',
  ok: !!redirected,
  detail: 'appId=xhs 重定向到 weibo#xhs 并挂上页签体=' + !!redirected
    + ' | hostTab=' + (window.VirtualPhone && window.VirtualPhone.weiboApp ? window.VirtualPhone.weiboApp._hostTab : 'n/a')
    + ' | body=' + (cur() && cur().querySelector('.weibo-hub-body') ? cur().querySelector('.weibo-hub-body').getAttribute('data-host-body') : 'no-body')
    + ' | app=' + !!(cur() && cur().querySelector('.weibo-app'))
    + ' | hub=' + !!(cur() && cur().querySelector('.weibo-hub')),
});
const routed = window.VirtualPhone && window.VirtualPhone.xhsApp;
report({
  name: 'merged-instance-slot',
  ok: !!routed,
  detail: 'window.VirtualPhone.xhsApp 单例在=' + !!routed,
});
