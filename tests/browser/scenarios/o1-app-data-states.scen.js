/* ============================================================
 * tests/browser/scenarios/o1-app-data-states.scen.js — R-O1 第 3 条：**空态与有数据两组**
 * ------------------------------------------------------------
 * R-O1 工作第 3 条原文：「App 首屏按**空态**与**有数据**两组各跑一遍，入口按
 *   `config/apps.js` 的 82 条 id 枚举。」
 * 同场景①（o1-app-enumeration）只跑了**空态**那一组。本场景补另一组。
 *
 * 本场景回答的问题（与空态组**不同**的一组问题）：
 *   一个 App 在「里面有数据」时，首屏是否仍然：① 有真盒；② 不被遮挡；
 *   ③ 有可见文本；④ 不把外壳撑破。
 *   空态能过、有数据态不能过，是本仓最典型的一类缺陷形态 ——
 *   静态检查与空态渲染都看不出，只有真排版引擎 + 真数据才现形：
 *     · 列表项宽度算错 ⇒ 长文本把容器撑出屏幕（有数据才有长文本）；
 *     · 空态分支画的是占位图、有数据分支画的是真内容，两者样式不同源；
 *     · 渲染路径对空数组有 early-return，对非空数组才走到会抛的那一段。
 *
 * 数据注入的**诚实边界**（必须写清，否则这份读数就是伪造的）：
 *   本场景注入的是**存储层**（PhoneStorage 的会话键），不是「用户的真实历史」。
 *   它能证明的是「渲染路径在拿到非空数据时不炸、不出零盒、不撑破外壳」；
 *   **不能**证明「真实用户的长文本排版好看」—— 那需要真素材，归 R-O3。
 *   故读数里逐条带 `fixture=data-injected` 标记，与真宿主读数分报。
 * ============================================================ */
import { installBrowserHost, waitFor } from '/tests/browser/host-stub.mjs';
/* [R30] 入口落点一律从**真源**反解，不再在夹具里手抄 host/tab ——
 *   手抄正是这次 8 条假红的根因：clock 第 11 组并入 focus，而 focus 自己又是 daily 的一档
 *   （两跳链 clock → focus → daily），手抄的 host:'focus' 连注册表 config/apps.js 都查不到。
 *   mergedChainOf 与 tests/_merged_entry.mjs 的 entryOf 同源（config/app-merge-aliases.js）。 */
import { mergedChainOf } from '/config/app-merge-aliases.js';

/* ---------- 数据夹具：按模块分组，每组都是**该 App 真会读到的那几个键** ----------
 * 键名取自产品源码（`apps/**` 里 `storage.get(...)` 的字面量），不是编的。
 * 值取「小但非空」：1~3 条记录 —— 本场景验的是**渲染路径**，不是容量。 */
const FIXTURE = {
  diary: {
    diary_entries: [
      { id: 'd1', date: '2026-10-01', title: '第一篇', content: '今天把手机壳换成了深色。', mood: 'quiet' },
      { id: 'd2', date: '2026-10-02', title: '第二篇', content: '把桌上的书按颜色重排了一遍。', mood: 'good' },
    ],
    diary_settings: { auto: false, limit: 20 },
  },
  music: {
    music_playlist: [
      { id: 'm1', title: '一段很长的曲名用来压测标题容器是否会撑破布局', artist: '佚名' },
      { id: 'm2', title: '短名', artist: '佚名' },
    ],
    music_playback_mode: 'order',
    music_auto_play: false,
  },
  clock: {
    clock_settings: { format24: true, showSeconds: false },
  },
  ledger: {
    ledger_settings: { currency: 'CNY', showCents: true },
  },
  gamehall: {
    games_poker_user_chips: 1200,
    games_poker_ai_prompt: '稳一点。',
  },
};
/* 逐组注入用的键清单（读数里要能看见"注了哪几个键"，否则「有数据组」无从复核） */
const injectedKeys = [];
function injectGroup(store, group) {
  let n = 0;
  for (const [k, v] of Object.entries(group)) {
    store[k] = v;
    injectedKeys.push(k);
    n += 1;
  }
  return n;
}

/* ---------- 宿主：先装桩，再把夹具塞进 chatMetadata 命名空间 ---------- */
const host = installBrowserHost({
  chat: Array.from({ length: 4 }, (_, i) => ({ mes: '楼层' + i, is_user: i % 2 === 0, swipes: ['x'], swipe_id: 0 })),
});
const NS = 'st_virtual_phone';
host.ctx.chatMetadata[NS] = host.ctx.chatMetadata[NS] || {};
let injectedTotal = 0;
for (const g of Object.values(FIXTURE)) injectedTotal += injectGroup(host.ctx.chatMetadata[NS], g);
report({
  name: 'fixture-injected',
  ok: injectedTotal === injectedKeys.length && injectedTotal > 0,
  detail: 'fixture=data-injected keys=' + injectedKeys.length + ' [' + injectedKeys.slice(0, 6).join(',') + '…]',
});

/* ---------- 起真入口（与其余场景同链路） ---------- */
try { await import('/index.js'); } catch (_e) { /* 由读数判定 */ }
const up = await waitFor(() => !!(window.VirtualPhone && window.VirtualPhone.version), { timeoutMs: 25000 });
report({ name: 'entry-version', ok: up, detail: up ? String(window.VirtualPhone.version) : '未挂上' });

const panelUp = await waitFor(() => document.getElementById('phone-panel'), { timeoutMs: 15000 });
if (panelUp) {
  const trig = document.getElementById('phoneDrawerToolEntry') || document.getElementById('phoneDrawerIcon');
  if (trig) trig.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
}
const homeUp = await waitFor(() => document.querySelector('.home-screen'), { timeoutMs: 15000 });
report({ name: 'shell-ready', ok: !!(panelUp && homeUp), detail: 'panel=' + !!panelUp + ' home=' + !!homeUp });
if (!homeUp) done();

/* 公告弹窗：不关掉它，后面每一次命中测试都会命中弹窗（其余场景均已登记此坑） */
function realClick(el) {
  if (!el) return false;
  el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  return true;
}
const modalShown = await waitFor(() => !!document.getElementById('st-phone-update-modal'), { timeoutMs: 6000 });
if (modalShown) {
  const m = document.getElementById('st-phone-update-modal');
  const btn = m && m.querySelector('.st-phone-update-btn-primary');
  if (btn) { try { btn.scrollIntoView({ block: 'center' }); } catch (_e) { /* 退回 DOM 直点 */ } }
  realClick(btn);
  await waitFor(() => !document.getElementById('st-phone-update-modal'), { timeoutMs: 5000 });
}

/* ---------- 真盒 / 真命中 / 可见文本三判据 ---------- */
function boxOf(el) {
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return { w: Math.round(r.width), h: Math.round(r.height), t: Math.round(r.top), l: Math.round(r.left) };
}
/** 真命中：元素中心点上最顶层的那个是不是它（或其后代）。
 *   ● **不要求中心点**：有数据的列表常常是「容器高、首项在顶部」，
 *     中心点可能落在留白上。这里取「元素内若干采样点里**至少一个**命中本体」，
 *     比中心点更贴近真实可达性，且不会因为布局留白产生假红。 */
function reachable(el) {
  if (!el) return { ok: false, why: 'no-element' };
  const r = el.getBoundingClientRect();
  if (r.width <= 0 || r.height <= 0) return { ok: false, why: 'zero-box ' + Math.round(r.width) + 'x' + Math.round(r.height) };
  const pts = [
    [r.left + r.width / 2, r.top + r.height / 2],
    [r.left + Math.min(8, r.width / 4), r.top + Math.min(8, r.height / 4)],
    [r.left + r.width - Math.min(8, r.width / 4), r.top + r.height - Math.min(8, r.height / 4)],
  ];
  for (const [x, y] of pts) {
    if (x < 0 || y < 0 || x > window.innerWidth || y > window.innerHeight) continue;
    const hit = document.elementFromPoint(x, y);
    if (hit && (hit === el || el.contains(hit) || (hit.contains && hit.contains(el)))) return { ok: true, why: '采样点命中本体' };
  }
  const c = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  return { ok: false, why: '中心命中 ' + (c ? (c.className || c.id || c.tagName) : 'null') };
}
/** 可见文本：图层内真的有非空白文本节点（不是「innerHTML 非空」——
 *  空 div 也算非空，那会假绿）。 */
function visibleText(root) {
  if (!root) return 0;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(n) {
      if (!n.nodeValue || !n.nodeValue.trim()) return NodeFilter.FILTER_REJECT;
      const p = n.parentElement;
      if (!p) return NodeFilter.FILTER_REJECT;
      const st = getComputedStyle(p);
      if (st.display === 'none' || st.visibility === 'hidden' || Number(st.opacity) === 0) return NodeFilter.FILTER_REJECT;
      if (p.getBoundingClientRect().height <= 0) return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    },
  });
  let n = 0;
  while (walker.nextNode()) n += 1;
  return n;
}
function viewIdNow() {
  const cur = document.querySelector('.view-stack-container .phone-view-current');
  return cur ? String(cur.getAttribute('data-view-id') || '') : '';
}
function backToHome() {
  const back = document.getElementById('phone-back-button');
  if (back && getComputedStyle(back).display !== 'none') realClick(back);
}

/* ---------- 逐 App 开屏（只跑夹具覆盖到的那些 App，其余归空态组） ---------- */
const mod = await import('/config/apps.js');
const byId = new Map(mod.APPS.map((a) => [a.id, a]));
/** 夹具组 → 目标 App id（按产品源码的读取点归属；一组可能对应多入口）。
 *  【R30 · App 入口收敛】被并进宿主的 App（真源 config/app-merge-aliases.js）不再有桌面图标，
 *  但它**仍然是真入口**：旧 appId 经 index.js 咽喉改写成「宿主 + 页签」。故这里对这类
 *  App 改走同一条真路径：点宿主的图标 → 落到宿主页签壳 → 点被并 App 的那个页签。
 *  这不叫「放松判据」：断言（图层可见、可点、文本非空、外壳完整）一条没少，只是
 *  打开方式跟着产品形态走。否则就是拿一份**与产品已脱节**的夹具去报红。 */
const TARGETS = [
  { id: 'diary', group: 'diary' },
  { id: 'music', group: 'music' },
  { id: 'clock', group: 'clock' },      /* 第 11 组 → focus；focus 又是 daily 一档（两跳） */
  { id: 'ledger', group: 'ledger' },    /* 第 2 组  → asset#ledger */
  { id: 'games', group: 'gamehall' },
];
let opened = 0;
let failures = 0;
for (const t of TARGETS) {
  /* 被并 App 没有自己的图标：要点的那个入口是**最外层宿主**的。
   *   ★ [R30] 由 mergedChainOf 现读反解（hops=0 ⇒ 自己有图标；hops≥1 ⇒ 点 chain.host），
   *   两跳链也不会漏：chain.tab 是**中间宿主那一档**，chain.innerTab 是本件自己的页签名。 */
  const chain = mergedChainOf(t.id);
  const wantId = chain.hops > 0 ? chain.host : t.id;
  if (!byId.has(wantId)) {
    report({ name: 'data-open:' + t.id, ok: false, detail: '入口链反解后落到的宿主不在注册表（夹具与入口表脱节）：' + wantId + ' hops=' + chain.hops });
    failures += 1;
    continue;
  }
  backToHome();
  await window.__sleep(560); // 返回键有 500ms 重入屏蔽（场景① 同款处置）
  /* 走真实入口：桌面图标 → 点击。图标用 `data-app` 标 id（不是 data-app-id，
   *   也不是 aria-label 文案 —— 文案会被 i18n 与自定义名改掉）。
   *   ★ 图标可能落在**非当前页**或**聚合文件夹/应用库**中：
   *   1. 核心 App 平铺在桌面；
   *   2. 非核心 App 聚合在像素文件夹（.app-cluster-tile）或应用库（入口 = 主屏搜索胶囊 #rp-home-search）。
   *   故先在本页找；找不到翻页；仍找不到则打开对应的聚合文件夹或应用库取入口。 */
  const findTile = () => {
    const all = [...document.querySelectorAll('.home-screen [data-app="' + wantId + '"]')];
    return all.find((el) => {
      const p = el.closest('.app-grid-page');
      return !p || p.getAttribute('aria-hidden') !== 'true';
    }) || null;
  };
  let tile = findTile();
  let flipped = 0;
  if (!tile) {
    const pager = document.querySelector('.home-screen .app-grid-pager');
    const dots = [...document.querySelectorAll('.home-page-dot')];
    if (pager) pager.style.transition = 'none';
    for (const dot of dots) {
      const idx = Number(dot.getAttribute('data-page-index'));
      if (!Number.isFinite(idx)) continue;
      dot.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
      await window.__sleep(160);
      flipped += 1;
      tile = findTile();
      if (tile) break;
    }
  }
  // [R14-O1] 聚合文件夹与应用库入口级联查找：未平铺在桌面的非核心 App 沿真实用户入口打开
  if (!tile) {
    const appData = byId.get(wantId);
    const cat = appData?.libraryCategory || 'system';
    const clusterTile = document.querySelector(`.home-screen [data-cluster="${cat}"]`);
    if (clusterTile) {
      realClick(clusterTile);
      await window.__sleep(200);
      tile = document.querySelector(`.cluster-overlay [data-app="${wantId}"], .cluster-sheet [data-app="${wantId}"], [data-app="${wantId}"]`);
    }
  }
  if (!tile) {
    /* [R28-O4] 库的入口已收敛成主屏搜索胶囊（dock 第 5 格撤掉了：iOS 的 dock 只有 App 图标）。
     *   这条兜底也因此改走**同一个真用户入口** —— 否则「入口可达」测的会是一个已经不存在的入口。 */
    const libEntry = document.querySelector('#rp-home-search');
    if (libEntry) {
      realClick(libEntry);
      await window.__sleep(200);
      tile = document.querySelector(`.app-library-app-item[data-app="${wantId}"]`);
    }
  }
  if (!tile) {
    report({ name: 'data-open:' + t.id, ok: false, detail: '翻了 ' + flipped + ' 页并排查聚合壳与应用库仍找不到该图标（入口不可达）' });
    failures += 1;
    continue;
  }
  realClick(tile);
  const arrived = await waitFor(() => viewIdNow() && viewIdNow() !== 'home', { timeoutMs: 8000 });
  await window.__sleep(220);
  /* 被并 App：落到宿主页签壳后点开属于它的那一档（宿主页签条是宿主画的真按钮，
   *   data-host-tab=页签 id —— 与 config/app-merge-aliases.js 的 MERGED_APP_TABS 同源）。
   *   按钮不在场 = 旧入口投不进页签（「投了但没到」），照样算红。 */
  /* 被并 App：落到宿主页签壳后逐跳点开属于它的那些档。
   *   ★ [R30] 不再假设「一跳就到位」：hops 可能 >1（clock → focus → daily），
   *   故按 mergedChainOf 的逆序逐跳点：先点中间宿主那一档（chain.tab），
   *   再点本件自己那一档（chain.innerTab）。每一步都要求页签真在场 ——
   *   「投了但没到」照样算红，判据没少一条。 */
  let tabNote = '';
  const hopTabs = [];
  if (chain.hops > 0 && chain.tab) hopTabs.push(chain.tab);
  if (chain.hops > 1 && chain.innerTab) hopTabs.push(chain.innerTab);
  let tabMiss = null;
  for (const tabId of hopTabs) {
    const sel = '.view-stack-container .phone-view-current [data-host-tab="' + tabId + '"]';
    await waitFor(() => !!document.querySelector(sel), { timeoutMs: 8000 });
    /* 多层宿主会同时存在多条页签条：取**文档序最后一个**（最深一层的宿主条）。 */
    const all = [...document.querySelectorAll(sel)];
    const btn = all.length ? all[all.length - 1] : null;
    if (!btn) { tabMiss = tabId; break; }
    realClick(btn);
    await window.__sleep(320);
    tabNote += ' hop=' + tabId + '(clicked)';
  }
  if (tabMiss) {
    report({ name: 'data-open:' + t.id, ok: false, detail: '入口链 ' + t.id + ' → ' + chain.host + ' 的页签条里没有 ' + tabMiss + ' 这一档（旧入口投不进页签） hops=' + chain.hops });
    failures += 1;
    continue;
  }
  if (hopTabs.length) tabNote = ' host=' + chain.host + tabNote;
  const vid = viewIdNow();
  const layer = vid ? document.querySelector('.view-stack-container [data-view-id="' + vid + '"]') : null;
  const box = boxOf(layer);
  const hit = reachable(layer);
  const texts = visibleText(layer);
  const shellIntact = !!document.querySelector('.phone-screen .view-stack-container')
    && document.querySelector('.phone-screen')?.classList.contains('screen-off') === false;
  /* ★ [R30] 被并 App 的「首屏真渲染出夹具数据」不能拿宿主图层的 textNodes 冒充：
   *   宿主图层里本来就装着页签条与其他档的 body，texts>0 恒真 —— 那是假绿，
   *   正好和本仓「读声明不读行为」的禁忌同形。这里对被并目标另加一条**自己的靶心**：
   *   宿主页签体 [data-host-body=<该档>] 必须真在场且自己有内容。合起来仍要求
   *   图层可见可点 + 自己的 body 有字。 */
  const selfTab = chain.hops > 0 ? (chain.innerTab || chain.tab) : null;
  const tabBody = selfTab ? document.querySelector('.view-stack-container .phone-view-current [data-host-body="' + selfTab + '"]') : null;
  const tabBodyTexts = tabBody ? visibleText(tabBody) : 0;
  const tabBodyOk = !selfTab || (!!tabBody && tabBodyTexts > 0);
  const ok = !!arrived && !!box && box.w > 0 && box.h > 0 && hit.ok && texts > 0 && shellIntact && tabBodyOk;
  if (!ok) failures += 1;
  report({
    name: 'data-open:' + t.id,
    ok,
    detail: 'fixture=data-injected group=' + t.group + tabNote
      + ' vid=' + (vid || '(none)')
      + ' box=' + (box ? box.w + 'x' + box.h : 'none')
      + ' hit=' + hit.why
      + ' textNodes=' + texts
      + (selfTab ? (' hostBody[' + selfTab + ']=' + (tabBody ? 'in-place' : 'missing') + ' hostBodyText=' + tabBodyTexts) : '')
      + ' shellIntact=' + shellIntact,
  });
  opened += 1;
}
report({
  name: 'data-group-summary',
  ok: opened === TARGETS.length && failures === 0,
  detail: 'fixture=data-injected opened=' + opened + '/' + TARGETS.length + ' failures=' + failures,
});

/* ---------- 外壳完整性（有数据态最容易把外壳撑破） ---------- */
backToHome();
await window.__sleep(560);
const shellViews = document.querySelectorAll('.phone-screen .view-stack-container').length;
const screenChildren = document.querySelector('.phone-screen')
  ? Array.from(document.querySelector('.phone-screen').children).map((c) => c.className || c.tagName).join('|')
  : 'none';
report({
  name: 'shell-intact-after-data-run',
  ok: shellViews === 1,
  detail: 'view-stack-container=' + shellViews + ' screen.children=[' + screenChildren.slice(0, 120) + ']',
});
report({ name: 'host-stub-ledger', ok: true, detail: 'blocked=' + host.log.fetchBlocked.length + ' saveChat=' + host.log.saveChatCalls });
done();