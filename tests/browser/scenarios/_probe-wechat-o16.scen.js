/* ============================================================
 * _probe-wechat-o16.scen.js — R27-O16 收官取证探针（`_` 前缀：不进静态门）
 * ------------------------------------------------------------
 * 两批 O16 交付都把「代码等同 + 行数达标 + 原型接通」证到了，唯独**没跑真机交互回归**
 * （见 PLAN 的「诚实边界：本批未跑真机交互回归」）。本探针就是在真 Chromium 上补这一刀：
 *   ① 微信 App 真的能打开（`.wechat-app` 渲染）；
 *   ② 四页（会话 / 通讯录 / 发现 / 我）底部 tab 齐、逐个切过去各自根节点真的出来；
 *   ③ 「设置」页（第一批新增的 settings-view.js）点得进去 —— `#back-from-settings` 在场、
 *      整页 HTML 真渲染（长度 > 5000，`renderWechatSettingsHtml` 在运行时真跑）；
 *   ④ 「朋友圈」页点得进去（`#moments-post-btn` 在场）；
 *   ⑤ 两个拆分内核 `chat-media-core.js` / `chat-panel-core.js` 在浏览器里**真能 import 且执行**
 *      （getTwemojiUrl 纯函数返回值逐字正确 / handleMoreAction 是函数），不是只在 node 里被原型查到；
 *   ⑥ 全程无未捕获错误。
 * ============================================================ */
import { installBrowserHost, waitFor } from '/tests/browser/host-stub.mjs';

installBrowserHost({ chat: [{ mes: '你好', is_user: false, swipes: ['x'], swipe_id: 0 }] });
const errs = [];
window.addEventListener('error', (e) => errs.push(String((e && e.message) || e)));
const click = (el) => { if (!el) return false; el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); return true; };
const txt = (el) => (el ? String(el.textContent || '').replace(/\s+/g, ' ').trim() : '');

/* ---------- 0. 起壳 + 关公告弹窗 ---------- */
await import('/index.js');
await waitFor(() => !!(window.VirtualPhone && window.VirtualPhone.version), { timeoutMs: 25000 });
let up = false;
for (let i = 0; i < 3 && !up; i++) {
  const t = document.getElementById('phoneDrawerToolEntry') || document.getElementById('phoneDrawerIcon');
  if (t) click(t);
  up = await waitFor(() => document.querySelector('.phone-in-panel'), { timeoutMs: 12000 });
}
await waitFor(() => document.querySelector('.home-screen'), { timeoutMs: 12000 });
const modal = document.getElementById('st-phone-update-modal');
if (modal) { const b = modal.querySelector('.st-phone-update-btn-primary'); if (b) click(b); }
await window.__sleep(500);

/* ---------- 1. 打开微信 App ---------- */
window.dispatchEvent(new CustomEvent('phone:openApp', { detail: { appId: 'wechat' } }));
const appUp = await waitFor(() => document.querySelector('.wechat-app'), { timeoutMs: 15000 });
await window.__sleep(500);
report({ name: 'wechat-app-open', ok: !!appUp && !!document.querySelector('.wechat-app'), detail: appUp ? 'wechat-app 已渲染' : 'NO .wechat-app' });

/* ---------- 2. 四页 tab 齐 ---------- */
const tabs = () => [...document.querySelectorAll('.wechat-tabbar .wechat-tab')];
await waitFor(() => tabs().length >= 4, { timeoutMs: 8000 });
const tabLabels = tabs().map((t) => txt(t));
report({ name: 'four-page-tabs', ok: tabs().length >= 4 && ['微信', '通讯录', '发现', '我'].every((n) => tabLabels.some((l) => l.includes(n))), detail: 'tabs=' + tabLabels.join('/') });

/* ---------- 3. 会话页（默认）渲染 ---------- */
const chatContent = document.querySelector('.wechat-content');
report({ name: 'page-chats-renders', ok: !!chatContent && chatContent.children.length > 0, detail: 'first=' + (chatContent && chatContent.firstElementChild ? chatContent.firstElementChild.className : 'EMPTY') });

/* ---------- 4. 通讯录页 ---------- */
click(tabs()[1]); await window.__sleep(350);
report({ name: 'page-contacts', ok: !!document.querySelector('.wechat-contacts'), detail: !!document.querySelector('.wechat-contacts') ? 'wechat-contacts 已渲染' : 'NO wechat-contacts' });

/* ---------- 5. 发现页 ---------- */
click(tabs()[2]); await window.__sleep(350);
report({ name: 'page-discover', ok: !!document.querySelector('.wechat-discover'), detail: !!document.querySelector('.wechat-discover') ? 'wechat-discover 已渲染' : 'NO wechat-discover' });

/* ---------- 6. 我页 ---------- */
click(tabs()[3]); await window.__sleep(350);
report({ name: 'page-profile', ok: !!document.querySelector('.wechat-profile'), detail: !!document.querySelector('.wechat-profile') ? 'wechat-profile 已渲染' : 'NO wechat-profile' });

/* ---------- 7. 设置页（第一批 settings-view.js）真渲染 ---------- */
const settingsBtn = document.getElementById('wechat-settings-btn');
click(settingsBtn);
const settingsUp = await waitFor(() => document.getElementById('back-from-settings'), { timeoutMs: 8000 });
await window.__sleep(300);
/* 设置页判据：`#back-from-settings` 只在 renderWechatSettingsHtml 输出里；再加一个设置专有锚点
 *   （朋友圈背景按钮）双证，避免"残留旧 profile 内容"被误当设置页。htmlLen 只作读数参考。 */
const settingsAnchor = document.getElementById('wechat-settings-change-moments-bg');
const settingsLen = (document.querySelector('.phone-view-current') || document.querySelector('.wechat-content') || {}).innerHTML?.length || 0;
report({ name: 'page-settings-renders', ok: !!settingsUp && !!settingsAnchor, detail: 'back-from-settings=' + !!settingsUp + ' moments-bg-btn=' + !!settingsAnchor + ' htmlLen=' + settingsLen });

/* ---------- 8. 设置页返回 ---------- */
click(document.getElementById('back-from-settings'));
await waitFor(() => !!document.querySelector('.wechat-profile') || !!document.querySelector('.wechat-tabbar'), { timeoutMs: 6000 });
report({ name: 'settings-back-ok', ok: !!document.querySelector('.wechat-tabbar') || !!document.querySelector('.wechat-profile'), detail: '返回后主界面回来了' });

/* ---------- 9. 朋友圈页（moments-view）点得进去 ---------- */
// 返回主界面后 tab 回到会话页，重新点「发现」→ 朋友圈入口
await waitFor(() => tabs().length >= 4, { timeoutMs: 6000 });
click(tabs()[2]); await window.__sleep(300);
const momentsEntry = document.querySelector('[data-discover="moments"]');
click(momentsEntry);
const momentsUp = await waitFor(() => document.getElementById('moments-post-btn'), { timeoutMs: 8000 });
report({ name: 'page-moments-renders', ok: !!momentsUp, detail: 'entry=' + !!momentsEntry + ' moments-post-btn=' + !!momentsUp });

/* ---------- 10. 拆分内核在浏览器里真能加载 + 执行 ---------- */
try {
  const m = await import('/apps/wechat/chat-media-core.js');
  const url = m.chatMediaCore && typeof m.chatMediaCore.getTwemojiUrl === 'function' ? m.chatMediaCore.getTwemojiUrl('😀') : '';
  report({ name: 'core-media-loads-executes', ok: typeof (m.chatMediaCore || {}).getTwemojiUrl === 'function' && url === 'https://cdn.jsdelivr.net/gh/twitter/twemoji@14.0.2/assets/svg/1f600.svg', detail: 'twemoji=😀 -> ' + url });
} catch (e) { report({ name: 'core-media-loads-executes', ok: false, detail: 'import 失败：' + String((e && e.message) || e) }); }
try {
  const p = await import('/apps/wechat/chat-panel-core.js');
  const keys = p.chatPanelCore ? Object.keys(p.chatPanelCore) : [];
  report({ name: 'core-panel-loads-executes', ok: typeof (p.chatPanelCore || {}).handleMoreAction === 'function' && keys.length >= 60, detail: 'handleMoreAction=' + typeof (p.chatPanelCore || {}).handleMoreAction + ' 方法数=' + keys.length });
} catch (e) { report({ name: 'core-panel-loads-executes', ok: false, detail: 'import 失败：' + String((e && e.message) || e) }); }

/* ---------- 11. 无未捕获错误 ---------- */
report({ name: 'no-console-error', ok: errs.length === 0, detail: errs.length ? errs.slice(0, 3).join(' | ') : '无未捕获错误' });

done();