/* ============================================================
 * tests/browser/scenarios/o1-app-enumeration.scen.js — O1 场景：全部入口逐个开屏
 * ------------------------------------------------------------
 * 本场景回答的问题：把 config/apps.js 的**全部**条目（真源 APPS.length，当前 89）真开一遍，
 *   每个入口的**首屏**在真排版引擎下是否有真盒、是否真可点、是否有可见内容。
 *
 * 为什么必须逐个开而不是抽查几个：
 *   「入口存在」与「入口可用」在静态检查下同形 —— 历史两次事故（返回按钮缺席 /
 *   设置页空白）都是「元素在 DOM 里、但用户点开是空的」。逐条枚举是唯一能证明
 *   「全部条目都真能打开」的形态。
 *
 * 四类「看起来没坏但显示不对」在本场景里的对应读数：
 *   ① 入口被遮挡 → icon-hit-test / open-hit-test（elementFromPoint 命中的是不是本体）
 *   ② 宽度为零   → icon-has-box / open-has-box（真盒模型宽高 > 0）
 *   ③ 按钮未绑定 → open-back-returns（点返回真回主屏，不只看按钮在不在）
 *   ④ 保存后丢失 → 归 o1-settings-save 场景（本场景不重复量）
 * ============================================================ */
import { installBrowserHost, waitFor } from '/tests/browser/host-stub.mjs';
import { v4PlanFor } from '/config/style-v4-delivery.js';
const selfStyled = new Set(['annidate', 'gacha', 'magazine', 'mood', 'periodmath', 'piggy', 'punchcard', 'shop', 'soundkit', 'taobao', 'traveldesk', 'weather']);
const mod = await import('/config/apps.js');
const APPS = mod.APPS;
const ids = APPS.map((a) => a.id);
/* ★ R13-O1 第 1 步：本行原写死 `ids.length === 83`，而真源早已是 89 条 ——
 *   即「这条判据只要真跑就必然红」，而它至今没红，唯一解释是**这门没跑过**
 *   （package.json 无 browser 键，见证据页 3.2）。这正是 O1 立要修的那一格。
 *
 *   修法不是把 83 改成 89（下次加 App 又红一次，且同样靠人记得改），而是：
 *     ① 判据值取自真源本身（APPS 的长度），随 App 数自动跟随；
 *     ② 另加 APPS_MIN 下限守卫 —— 否则「真源被误删成 3 条」时，
 *        `ids.length === APPS.length` 恒真，等于把判据删了（本仓明令禁止的假绿形态）。
 *   两条件同时成立才算通过：跟随真源 + 真源本身没塌。
 */
/* [R30 · 第 20~28 组] 60 → 10：下限量的是「真源本身没塌」，不是「App 有多少个」。
 *   入口收敛把注册数从 106 一路收到 16（90 只 App 并进宿主页签，模块本体一行未删），
 *   60 这个数就成了「必然红」的死值。取 10 仍守得住原来的两件事：
 *   被删空（0~3 条）/ 被截断（只剩几行）都会转红，而正常收敛后的 16 条不会被误判。 */
const APPS_MIN = 10; // 下限：真源塌陷（被删空 / 被截断）时必须转红，而不是自动跟随到 3 条
report({
  name: 'enumeration-source',
  ok: ids.length === APPS.length && ids.length >= APPS_MIN,
  detail: 'config/apps.js 条目 = ' + ids.length + '（真源 APPS.length=' + APPS.length + '，下限 ' + APPS_MIN + '）',
});
installBrowserHost({
  chat: Array.from({ length: 3 }, (_, i) => ({ mes: '楼层' + i, is_user: i % 2 === 0, swipes: ['x'], swipe_id: 0 })),
});
try { await import('/index.js'); } catch (_e) { /* 由下面的读数判定 */ }
const up = await waitFor(() => !!(window.VirtualPhone && window.VirtualPhone.version), { timeoutMs: 25000 });
report({ name: 'entry-version', ok: up, detail: up ? String(window.VirtualPhone.version) : '未挂上' });
const panelUp = await waitFor(() => document.getElementById('phone-panel'), { timeoutMs: 15000 });
if (panelUp) {
  const trig = document.getElementById('phoneDrawerToolEntry') || document.getElementById('phoneDrawerIcon');
  if (trig) trig.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
}
const homeUp = await waitFor(() => document.querySelector('.home-screen'), { timeoutMs: 15000 });
report({ name: 'shell-ready', ok: !!(panelUp && homeUp), detail: 'panel=' + !!panelUp + ' home=' + !!homeUp });
/* ★ 本版自己抓到的第 7 处判据缺陷（首版漏步）：首版**没关実例弹窗**。
 *   実例弹窗（`#st-phone-update-modal`，由 update-checker 异步弹出）的内容块
 *   `st-phone-update-content` 覆盖整个视口 ⇒ App 首屏内每一个探测点都命中弹窗，
 *   而弹窗不属任何 [data-view-id] 图层 ⇒ `selfHit=0` ⇒ 全量误判「首屏不可命中」（假红）。
 *   本仓其余 7 个场景**全都**有这一步（o1-core-flow 的注释已明写：
 *   「不关掉它，后面每一步的坐标命中测试都会命中弹窗而不是手机面板」），
 *   首版漏了 ⇒ 重复踩坑。修法：补上关闭步，并**在全量逐开之后再确认一次它没回来**
 *   （守「关了但后续又被重新弹出」）。 */
function realClick(el) {
  if (!el) return false;
  el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  return true;
}
const modalShown = await waitFor(() => !!document.getElementById('st-phone-update-modal'), { timeoutMs: 8000 });
let modalClosed = true;
if (modalShown) {
  const m = document.getElementById('st-phone-update-modal');
  const btn = m && m.querySelector('.st-phone-update-btn-primary');
  if (btn) { try { btn.scrollIntoView({ block: 'center' }); } catch (_e) { /* 退回 DOM 直点 */ } }
  realClick(btn);
  modalClosed = await waitFor(() => !document.getElementById('st-phone-update-modal'), { timeoutMs: 5000 });
}
report({ name: 'update-modal-dismissed', ok: modalClosed, detail: modalShown ? (modalClosed ? '弹窗已真点关闭' : '点了关闭键弹窗仍在') : '本版本公告未弹，跳过' });
const homeView = document.querySelector('.view-stack-container [data-view-id="home"]');
report({ name: 'view-stack-present', ok: !!homeView, detail: 'home 图层 = ' + !!homeView });
/* ── 一、主屏图标：真盒 + 真命中（★ 只量当前页） ──
 * ★ 本版自己抓到的判据缺陷（首版写法错）：首版对**全部** 86 个图标元素做命中测试，
 *   得到大量「未命中」—— 逐条取证后发现它们全在非当前页（`aria-hidden=true`），
 *   盒模型 x 从 464 起、而视口宽 390 ⇒ 它们**本来就在视口外**，是分页的正确行为。
 *   判据与实现粒度不匹配，就会把「设计如此」判成「入口被遮挡」（假红）。
 *   修法：只对**当前页**（aria-hidden !== 'true'）的图标做命中测试，
 *   并另加一条「翻页后下一页也真可命中」，两向都守 —— 既不假红，也不放过真的遮挡。
 */
const pages = [...document.querySelectorAll('.home-screen .app-grid-page')];
const isCurrentPage = (el) => {
  const p = el.closest('.app-grid-page');
  return !p || p.getAttribute('aria-hidden') !== 'true';
};
const iconEls = [...document.querySelectorAll('.home-screen .app-icon, .home-screen .dock-app, .home-screen .home-widget-card')];
const currentIcons = iconEls.filter(isCurrentPage);
/* ★ 第 3 处判据缺陷（本版真跑抓到的）：矮视口（320x568）下当前页有 13 个 tile、
 *   一页容量是「列数 x 5 行」= 15 格，而可用高度只够 2 行 ⇒ pager 自己开了纵向滚动
 *   （rp-home-fix.css 的既定兜底，见该文件「几何契约」段）。
 *   旧写法把「滚出可见区的图标」也送进命中测试，`elementFromPoint` 当然命中 dock/父层 ⇒
 *   报「未命中 phone/diary/album」，而它们**既没被遮挡也不在任何错误位置**，只是需要滚动。
 *   这不是「入口被遮挡」—— 判据把「滚动出去」与「被压住」压成了一态。
 *   修法（收紧，不是放宽）：
 *     ① icon-hit-test 只测**可见区内**的图标（中心点落在 pager 的盒内）；
 *     ② 另加 icon-scroll-reach —— 把 pager 滚到底，那些刚才滚出去的图标必须
 *        既进到可见区、又真可命中；且滚动本身必须真发生（scrollTop 真变）。
 *   这样「真的被遮挡」仍红（在可见区里还是没命中），「只是要滚动」不再假红，
 *   而「滚动是假的 / 滚到底也点不到」照样红。 */
const pagerEl0 = document.querySelector('.home-screen .app-grid-pager');
const pagerBox = pagerEl0 ? pagerEl0.getBoundingClientRect() : null;
const inViewBand = (r) => {
  if (!pagerBox) return true;
  const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  return cy >= pagerBox.top && cy <= pagerBox.bottom && cx >= pagerBox.left && cx <= pagerBox.right;
};
const hitOk = (el, r) => {
  const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  return !!(hit && (hit === el || el.contains(hit) || hit.contains(el)));
};
let iconZero = [];
let iconHitFail = [];
let iconOutOfView = [];
for (const el of currentIcons) {
  const r = el.getBoundingClientRect();
  if (r.width <= 0 || r.height <= 0) { iconZero.push(el.dataset.app || el.className.slice(0, 20)); continue; }
  /* 只有**在 pager 里**的图标才谈得上「滚出去」；dock 图标与桌面小组件不在 pager 里，
     它们恒在可见区（上一版把 dock 也算进滚出区，5 个 dock 图标被判成「滚到底仍不见」）*/
  if (el.closest('.app-grid-pager') && !inViewBand(r)) { iconOutOfView.push(el); continue; }
  if (!hitOk(el, r)) iconHitFail.push(el.dataset.app || el.className.slice(0, 20));
}
report({ name: 'icon-has-box', ok: iconZero.length === 0, detail: '当前页图标=' + currentIcons.length + ' / 全部=' + iconEls.length + ' 零盒=' + JSON.stringify(iconZero) });
report({ name: 'icon-hit-test', ok: iconHitFail.length === 0, detail: '未命中=' + JSON.stringify(iconHitFail) + '（可见区内 ' + (currentIcons.length - iconOutOfView.length) + ' 个；滚出可见区 ' + iconOutOfView.length + ' 个另判）' });
if (iconOutOfView.length) {
  const pager = pagerEl0;
  const before = pager ? pager.scrollTop : 0;
  if (pager) pager.scrollTop = pager.scrollHeight;
  await new Promise((r) => setTimeout(r, 160));
  const after = pager ? pager.scrollTop : 0;
  const stillOut = [];
  const unreachable = [];
  for (const el of iconOutOfView) {
    const r = el.getBoundingClientRect();
    const id = el.dataset.app || el.className.slice(0, 20);
    if (!inViewBand(r)) { stillOut.push(id); continue; }
    if (!hitOk(el, r)) unreachable.push(id);
  }
  report({
    name: 'icon-scroll-reach',
    ok: after > before && stillOut.length === 0 && unreachable.length === 0,
    detail: '滚动前=' + Math.round(before) + ' 后=' + Math.round(after) + ' · 滚到底仍不见=' + JSON.stringify(stillOut) + ' · 滚到底仍点不到=' + JSON.stringify(unreachable),
  });
  if (pager) pager.scrollTop = before;
  await new Promise((r) => setTimeout(r, 120));
} else {
  report({ name: 'icon-scroll-reach', ok: true, detail: '当前页全部图标都在可见区内（本视口无需滚动）' });
}
/* ★ [R30 · 换落点，不是放宽] 老判据的后半段 `[data-cluster].length === 7` 是死值
 *   （81 件时代的分类夹数）。R30 把注册入口收敛到 16 后只剩 6 个分类夹
 *   （system 类只剩 settings 一件，不成夹），16 个 tile 一页装得下 ⇒ 页数=1 是正确行为。
 *   守的语义一条没变：**分页器在位，且页数 / 圆点 / 当前页账目三者自洽**（单页零圆点，
 *   多页逐页一点，恰有 1 页为当前页），分类夹数取现读不再手抄。 */
const clusterCount2 = document.querySelectorAll('[data-cluster]').length;
const dotsNow = [...document.querySelectorAll('.home-page-dot')].length;
const dotsConsistent2 = pages.length === 1 ? dotsNow === 0 : dotsNow === pages.length;
const currentPages = pages.filter((p) => p.getAttribute('aria-hidden') !== 'true').length;
report({
  name: 'home-paged',
  ok: pages.length >= 1 && dotsConsistent2 && currentPages === 1 && clusterCount2 > 0,
  detail: '页数=' + pages.length + ' 圆点=' + dotsNow + ' 当前页=' + currentPages + ' 分类夹=' + clusterCount2,
});
/* 翻页可用性：点第 2 页页码后，该页图标必须真可命中（守「分页不是把图标藏死」） */
/* ★ 本版自己抓到的第 2 处判据缺陷（首版写法错）：
 *   首版直接点页码后取第 2 页图标盒，得到 0/20 可命中，而 `aria-hidden` 已正确翻成 false
 *   —— 取证后发现行内 transform **已写对**（`translate3d(-100%, 0, 0)`），
 *   但 `--dump-dom` 是**单帧**模式：CSS transition 冻结在 t=0，computed transform 恒为恒等，
 *   页盒永远停在 t=0 位置（x=444，视口宽 390 ⇒ 全部在视口外）。
 *   这不是产品缺陷 —— 真机上 0.28s 过渡正常推进；禁 transition 等效于系统「减少动画」
 *   的用户形态，是**合法取证口径**。本仓 o1-search-cancel.scen.js 第 4 版修正已记录同一坑，
 *   本场景首版没沿用 ⇒ 重复踩坑。修法：翻页前先禁 transition，并另加一条
 *   「位移真发生」读数（守「禁了 transition 但 transform 根本没被写」这种假绿）。
 */
let page2Ok = null;
if (pages.length > 1) {
  const dot = document.querySelector('.home-page-dot[data-page-index="1"]');
  if (dot) {
    const pagerEl = document.querySelector('.home-screen .app-grid-pager');
    if (pagerEl) pagerEl.style.transition = 'none';
    dot.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    await waitFor(() => (pages[1].getAttribute('aria-hidden') !== 'true' ? true : null), { timeoutMs: 3000, stepMs: 40 });
    await new Promise((r) => setTimeout(r, 250));
    /* 位移真发生：pager 的 computed transform 必须不是恒等（否则翻页只是改了 aria，页没动） */
    const pagerNow = document.querySelector('.home-screen .app-grid-pager');
    const tf = pagerNow ? getComputedStyle(pagerNow).transform : 'none';
    const p2Left = Math.round(pages[1].getBoundingClientRect().left);
    report({ name: 'page2-transform-applied', ok: tf !== 'none' && tf !== '', detail: 'pager transform=' + tf + ' · 第 2 页 left=' + p2Left });
    const p2 = iconEls.filter((el) => el.closest('.app-grid-page') === pages[1]);
    let ok2 = 0;
    for (const el of p2) {
      const r = el.getBoundingClientRect();
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      if (hit && (hit === el || el.contains(hit) || hit.contains(el))) ok2 += 1;
    }
    page2Ok = ok2 === p2.length && p2.length > 0;
    report({ name: 'page2-hit-test', ok: !!page2Ok, detail: '第 2 页图标 ' + ok2 + '/' + p2.length + ' 可命中' });
    /* 翻回第 1 页（后续逐开要在主屏页 0 上操作） */
    const dot0 = document.querySelector('.home-page-dot[data-page-index="0"]');
    if (dot0) dot0.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    await waitFor(() => (pages[0].getAttribute('aria-hidden') !== 'true' ? true : null), { timeoutMs: 3000, stepMs: 40 });
  } else {
    report({ name: 'page2-hit-test', ok: false, detail: '找不到第 2 页页码（分页控件缺失）' });
  }
} else {
  report({ name: 'page2-hit-test', ok: true, detail: '单页布局，无翻页面' });
}
const reachable = new Set(iconEls.map(el=>el.dataset.app).filter(Boolean));
const folders=[...document.querySelectorAll('[data-cluster]')];
for(const folder of folders){
 realClick(folder);
 await waitFor(()=>document.querySelector('.cluster-modal'),{timeoutMs:3000});
 for(const item of document.querySelectorAll('.cluster-modal [data-app]')) reachable.add(item.dataset.app);
 realClick(document.getElementById('phone-back-button'));
 await waitFor(()=>document.querySelector('.home-screen'),{timeoutMs:3000});
}
const notOnHome=ids.filter(id=>!reachable.has(id));
report({name:'home-reachable-ids',ok:notOnHome.length===0,detail:'desktop and actual category members '+reachable.size+'/'+ids.length+' missing='+JSON.stringify(notOnHome)});
/* ── 二、逐个开屏：真派发 phone:openApp（走入口自己的监听器，不调内部函数） ──
 * ★ 本版自己抓到的第 3 处判据缺陷（首版写法错）：首版按 `view-{appId}` 找图层，得到 82/82「无图层」
 *   —— 取证后发现**图层名是各 App 自定的**：
 *     `setContent(html, viewId)` 的 viewId 由**调用方传名**（`wechat-main` / `album-main` /
 *     `games-2048` / `sts-setup` / `diary-<view>`…），index.js 的路由**不**按 appId 命名。
 *   即「名字假设」既无契约也无惯例，纯属凭空发明 ⇒ 必然全红。
 *   修法：不猜名字，改用渲染机制**自己的账目** `.phone-view-current`
 *   （phone-shell.js 的 Z-Index 管理层唯一出口），并加两向约束防假绿：
 *     ① 该图层的 `data-view-id` 必须**与打开前不同**（否则「A 没打开但 B 的图层还在」会被判成成功）；
 *     ② 当前图层不得是主屏 `home`（否则「根本没离开主屏」会被判成成功）。
 *
 * ★ 本版自己抓到的第 4 处判据缺陷（首版写法错）：首版每开一个 App 就点一次真返回键，
 *   下一条读数**全部**是「无图层」—— 真因是 phone-shell.goHome() 会写
 *   `window.VirtualPhone._homeReturnGuardUntil = Date.now() + 500`，
 *   而 index.js 的 phone:openApp 处理器**开头就**按它 return。
 *   即首版把「用户 500ms 内连点两次」这个**被刻意屏蔽**的形态当成了正常路径
 *   （本仓 o1-core-flow 早已记录同一坑并等 560ms 过去，首版没沿用 ⇒ 重复踩坑）。
 *   修法：回主屏后等过屏蔽窗口再开下一个；并**把这个契约本身**单独量一条
 *   （回主屏后立刻派发必须被屏蔽 —— 屏蔽是设计，不是缺陷，不能只在别处顺带依赖）。
 */
const viewIdNow = () => {
  const v = document.querySelector('.view-stack-container .phone-view-current');
  return v ? v.getAttribute('data-view-id') : null;
};
/* ★ 本版自己抓到的第 11 处判据缺陷（首版假红）：首版把「回主屏」写成
 *   「home 图层可见」—— 而 home 图层在进 App 后是**上一层（垫在下面供滑回用），一直可见**，
 *   于是这个判据在任何时候都为真 ⇒ 循环不等就往下跑。真源只有一个：
 *   **当前层的 data-view-id 是不是 'home'**（phone-shell 的 Z-index 管理层唯一出口）。
 *   与 viewIdNow 同源，不再另取一份「什么算回主屏」的口径。 */
const atHome = () => viewIdNow() === 'home';
async function probeOne(id) {
  const before = viewIdNow();
  window.dispatchEvent(new CustomEvent('phone:openApp', { detail: { appId: id } }));
  /* ★ 本版自己抓到的第 5 处判据缺陷（首版写法错）：`host-stub.waitFor` 返回的是 **boolean**，
   *   不是元素（只回 `true`/`false`，见 host-stub.mjs:166）。首版把它当元素用，
   *   于是得到布尔值后去调 `.getBoundingClientRect()` ⇒ 直接抛错，
   *   连带整个场景以 `scenario-threw` 收场。修法：等到真后重新取一次元素，
   *   并在取后再校一次图层名（防“等到后又被别人换掉”的竞态）。 */
  const found = await waitFor(() => {
    const v = document.querySelector('.view-stack-container .phone-view-current');
    if (!v) return false;
    const vid = v.getAttribute('data-view-id');
    if (!vid || vid === before) return false;   /* ① 图层必须真的换了 */
    if (vid === 'home') return false;           /* ② 不能还停在主屏 */
    const r = v.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  }, { timeoutMs: 4000, stepMs: 40 });
  const view = found ? document.querySelector('.view-stack-container .phone-view-current') : null;
  if (!view) return { id: id, stage: 'no-view', from: before, to: viewIdNow() };
  const r = view.getBoundingClientRect();
  const textLen = String(view.textContent || '').replace(/\s+/g, '').length;
  const nodes = view.querySelectorAll('*').length;
  /* 真命中（★ 本版自己抓到的第 6 处判据缺陷）：首版取图层自身的中心点做命中测试，
   *   得到 6/6 「中心点未命中」。真因：图层自身是 `background: transparent`，
   *   中心点若是空白，`elementFromPoint` 会**穿透**到下层（这是浏览器正确行为，不是缺陷）。
   *   即「图层中心点必有元素」是一个不成立的假设（假红）。
   *   修法：不看图层自身，而看**图层内可见元素**：
   *     ① 至少 1 个图层内可见元素的中心点命中**属于本图层**（守「整层被盖住 / 宽度为零」）；
   *     ② 命中**另一个 [data-view-id] 图层**的次数必须为 0（守「被另一个 App 图层盖住」）。
   *     命中「非图层常驻元素」（返回键、小白条——它们在 .phone-screen 下、不在 stack 内）
   *     视为可接受：它们本就是设计上要盖在内容上的（返回键 z-index:40）。
   *   性能：每 App 最多测 30 个可见元素，避免 82 App × 数百元素的布局抖动。 */
  let selfHit = 0;
  let otherLayerHits = [];
  let probed = 0;
  for (const el of view.querySelectorAll('*')) {
    if (probed >= 30) break;
    const er = el.getBoundingClientRect();
    if (er.width <= 0 || er.height <= 0) continue;
    const cx = er.left + er.width / 2;
    const cy = er.top + er.height / 2;
    if (cx < 0 || cy < 0 || cx > innerWidth || cy > innerHeight) continue;
    probed += 1;
    const hit = document.elementFromPoint(cx, cy);
    if (!hit) continue;
    const owner = hit.closest('[data-view-id]');
    if (owner === view) selfHit += 1;
    else if (owner) otherLayerHits.push(owner.getAttribute('data-view-id'));
  }
  const hitOk = selfHit > 0 && otherLayerHits.length === 0;
  return { id: id, stage: 'ok', layer: view.getAttribute('data-view-id'), w: Math.round(r.width), h: Math.round(r.height), textLen: textLen, nodes: nodes, probed: probed, selfHit: selfHit, otherLayer: otherLayerHits.slice(0, 3), hitOk: hitOk };
}
/* 屏蔽窗口契约（循环前单独量一次）：开一个 App → 真正返回 desktop 根层 → 立即再派发必须被拦下 */
{
  await probeOne(ids[0]);
  const realDateNow = Date.now;
  const guardCheckTime = realDateNow.call(Date);
  Date.now = () => guardCheckTime; // dump-dom 快进虚拟时钟；让真返回与立即重入共享同一时刻
  let blocked = false;
  try {
    const back = document.getElementById('phone-back-button');
    if (back) back.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    const hs = window.VirtualPhone?.home;
    await waitFor(() => hs?._viewStack?.top?.()?.level === 'desktop', { timeoutMs: 3000, stepMs: 40 });
    const beforeGuard = viewIdNow();
    window.dispatchEvent(new CustomEvent('phone:openApp', { detail: { appId: 'settings' } }));
    blocked = viewIdNow() === beforeGuard;
  } finally { Date.now = realDateNow; }
  report({ name: 'home-return-guard', ok: blocked, detail: blocked ? '返回后 500ms 栅栏内派发被拦截' : '返回重入栅栏未拦截' });
  await new Promise((res) => setTimeout(res, 560));
}
const results = [];
const workbenches = {weibotext:'wt', phonetext:'pt', honeytext:'ht', gamesprotocol:'gp', diagnosereason:'dr', bilifmt:'bf', musiccore:'mc', pokereval:'pe', wwrules:'ww', ucrules:'uc'};
const v4Results = [];
const shellDestroyed = [];
const backFailed = [];
let backWorked = 0;
for (const id of ids) {
  const r = await probeOne(id);
  results.push(r);
  const expected = v4PlanFor(id)?.css || (selfStyled.has(id) ? `./apps/${id}/${id}.v4.css` : null);
  if (expected) {
    const href = new URL(expected.slice(1), location.origin).href;
    const ready = await waitFor(() => {
      const sheets = [...document.styleSheets].filter(sheet => sheet.href === href);
      return sheets.length === 1 && !sheets[0].disabled && sheets[0].cssRules.length > 0;
    }, { timeoutMs: 1800, stepMs: 50 });
    v4Results.push({ id, ok: ready && r.stage === 'ok' });
    if (!ready) report({name:`sheet-${id}`,ok:false,detail:href});
  }
  const prefix = workbenches[id];
  if (prefix) {
    const root = document.querySelector(`.phone-view-current .${prefix}-root`);
    const title = root?.querySelector(`.${prefix}-title`);
    const btn = root?.querySelector(`.${prefix}-grid > button`);
    const font = title && getComputedStyle(title).fontSize;
    const height = btn && parseFloat(getComputedStyle(btn).height);
    const hasCommandGrid = !['pe', 'ww', 'uc'].includes(prefix);
    report({name:`tool-layout-${id}`,ok:!!title?.getClientRects().length && font === '18px' && (!hasCommandGrid || height >= 44),detail:`title=${font} button=${height}`});
  }
  if (id === 'bilibili' || id === 'callscene') {
    const cases = id === 'bilibili' ? [
      ['.bl-top', {height:'44px'}], ['.bl-tabbar', {height:'50px'}],
      ['.bl-pub', {width:'44px', height:'44px', borderRadius:'50%'}],
    ] : [['.call-scene', {minHeight:'44px',borderRadius:'10px'}]];
    for (const [selector, props] of cases) {
      const el = document.querySelector('.phone-view-current ' + selector);
      const got = el ? Object.fromEntries(Object.keys(props).map(k => [k, getComputedStyle(el)[k]])) : {};
      report({name:id + selector, ok: !!el?.getClientRects().length && Object.keys(props).every(k => got[k] === props[k]), detail:JSON.stringify(got)});
    }
  }
  /* 回主屏：点真返回键（不调内部函数）—— 「按钮在 DOM 里」不等于「接线了」 */
  const back = document.getElementById('phone-back-button');
  if (back) back.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  let backHome = await waitFor(() => (atHome() ? true : null), { timeoutMs: 2000, stepMs: 40 });
  /* ★ 本版自己抓到的第 8 处判据缺陷（首版假绿）：首版只记「点返回键有没有回主屏」，
   *   而有 App 会把 `.phone-screen` 的子节点**整体换掉**（连 `.view-stack-container` 、
   *   返回键、小白条一并消失）—— 此时「回主屏」这个读数本身就没了意义，
   *   而循环只会把它记成「返回键失灵」（归因错位）。
   *   修法：返回失败时先诊断外壳是否还在；不在则走**官方重建路径**
   *   （`window.VirtualPhone.home.render()`，即 setContent 的第 3 步逐件补齐）恢复，并把「外壳被毁」单独计数 ——
   *   否则这个高危缺陷会被后续 60 条「返回键失灵」淹没，只看得到一个总数。 */
  if (!backHome && !document.querySelector('.view-stack-container')) {
    shellDestroyed.push(id);
    try { window.VirtualPhone?.home?.render?.(); } catch (_e) { /* 恢复失败留给下一条读数 */ }
    backHome = await waitFor(() => (atHome() ? true : null), { timeoutMs: 3000, stepMs: 40 });
  }
  if (backHome) backWorked += 1;
  else backFailed.push(id);
  /* 等过 _homeReturnGuardUntil（500ms）再开下一个 —— 否则会被自己的返回键屏蔽掉 */
  await new Promise((res) => setTimeout(res, 560));
}
const missingV4 = v4Results.filter(row => !row.ok).map(row => row.id);
report({name:'app-v4-styles',ok:v4Results.length > 0 && !missingV4.length,detail:`${v4Results.length - missingV4.length}/${v4Results.length} failed=${missingV4.join(',')}`});
const noView = results.filter((r) => r.stage === 'no-view').map((r) => r.id);
const emptyScreen = results.filter((r) => r.stage === 'ok' && r.textLen < 5).map((r) => r.id);
const noNodes = results.filter((r) => r.stage === 'ok' && r.nodes < 3).map((r) => r.id);
const hitFail = results.filter((r) => r.stage === 'ok' && !r.hitOk).map((r) => r.id);
const okCount = results.filter((r) => r.stage === 'ok').length;
report({ name: 'open-all-82', ok: noView.length === 0, detail: '已开=' + okCount + '/' + ids.length + ' · 无图层=' + JSON.stringify(noView) });
report({ name: 'open-visible-text', ok: emptyScreen.length === 0, detail: '首屏文本过短=' + JSON.stringify(emptyScreen) });
report({ name: 'open-has-nodes', ok: noNodes.length === 0, detail: '首屏节点过少=' + JSON.stringify(noNodes) });
report({ name: 'open-hit-test', ok: hitFail.length === 0, detail: '图层内无可命中元素 / 被别图层盖住=' + JSON.stringify(hitFail) });
/* 模态弹窗归零：逐开 82 个应用过程中不得再次被任何应用弹出并持续盖住首屏 */
await new Promise((res) => setTimeout(res, 600));
const modalBack = !!document.getElementById('st-phone-update-modal');
report({ name: 'no-modal-after-sweep', ok: !modalBack, detail: modalBack ? '逐开后弹窗又出现（会盖住首屏）' : '逐开后无弹窗遮挡' });
/* 外壳完整性：逐开过程中不得有 App 把 `.phone-screen` 的子节点整体换掉 */
report({ name: 'shell-never-destroyed', ok: shellDestroyed.length === 0, detail: shellDestroyed.length ? '毁掉外壳的入口=' + JSON.stringify(shellDestroyed) : '外壳全程完整' });
/* ★ 本版自己抓到的第 9 处判据缺陷（首版无效读数）：首版把全量逐条详情 JSON 当一条读数打，
 *   而 runner 对单条 detail 有长度上限 ⇒ 82 条详情被**截断在第 2 条**，
 *   即「取证工具自己把证据吞了」。修法：只打**异常项**与计数（正常项对归因无用），
 *   并把正常项压成一行「id:图层」对照（该对照本身就是「哪些 App 真走了图层」的证据）。 */
const okRows = results.filter((r) => r.stage === 'ok').map((r) => r.id + ':' + r.layer).join(' ');
report({ name: 'readings-ok-rows', ok: true, detail: okRows });
/* ★ 本版自己抓到的第 10 处判据缺陷（首版被截断）：详情超过 runner 单条上限后被截，
 *   ⇒ 改为「每一类异常单独一条、只打 id 列表」，每条都短。 */
report({ name: 'bad-no-view', ok: noView.length === 0, detail: noView.join(' ') || '(无)' });
report({ name: 'bad-back-failed', ok: backWorked === ids.length, detail: backFailed.join(' ') || '(无)' });
done();
