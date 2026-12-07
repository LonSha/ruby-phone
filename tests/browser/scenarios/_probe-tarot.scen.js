/* ============================================================
 * _probe-tarot.scen.js — R27-O12 取证探针（`_` 前缀：不进静态门）
 * ------------------------------------------------------------
 * 在真 Chromium 里走用户路径：打开塔罗 → 选「凯尔特十字」→ 洗牌抽牌 → 看摆位
 *   → 点历史第一条 → 看回看。
 * 断言：
 *   ① 牌阵容器 `data-spread-mode="coords"`（真的用了坐标，不是 3 列网格）；
 *   ② 10 张牌，且**恰好 1 张** `data-stack="1"`（现状/阻碍同位）；
 *   ③ 牌有 `left:` 内联定位，且第一张就在 50%；
 *   ④ 点历史后 `data-review-state="ok"`，牌数与该条存档一致；
 *   ⑤ 无未捕获错误。
 * ============================================================ */
import { installBrowserHost, waitFor } from '/tests/browser/host-stub.mjs';
installBrowserHost({ chat: [{ mes: '宿主楼层', is_user: false, swipes: ['x'], swipe_id: 0 }] });
const errs = [];
window.addEventListener('error', (e) => errs.push(String((e && e.message) || e)));
const click = (el) => { if (!el) return false; el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); return true; };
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
await window.__sleep(600);

window.dispatchEvent(new CustomEvent('phone:openApp', { detail: { appId: 'tarot' } }));
await waitFor(() => document.querySelector('.tarot-root'), { timeoutMs: 15000 });
await window.__sleep(400);

/* 选凯尔特十字 → 抽牌 */
const crossBtn = document.querySelector('[data-spread="cross"]');
report({ name: 'tarot-spread-btn', ok: !!crossBtn && crossBtn.textContent.includes('凯尔特'), detail: crossBtn ? crossBtn.textContent.trim() : 'NO BTN' });
click(crossBtn);
await window.__sleep(150);
click(document.getElementById('tarot-draw'));
await waitFor(() => document.querySelector('[data-spread-mode]'), { timeoutMs: 8000 });
await window.__sleep(300);

const board = document.querySelector('[data-spread-mode]');
report({
  name: 'tarot-board-coords',
  ok: !!board && board.getAttribute('data-spread-mode') === 'coords',
  detail: board ? ('mode=' + board.getAttribute('data-spread-mode') + ' | ' + board.getAttribute('data-spread-line')) : 'NO BOARD',
});
const cards = document.querySelectorAll('.tarot-card');
const stacked = document.querySelectorAll('.tarot-card[data-stack="1"]');
report({
  name: 'tarot-ten-cards-one-stack',
  ok: cards.length === 10 && stacked.length === 1,
  detail: 'cards=' + cards.length + ' stacked=' + stacked.length,
});
const firstLeft = cards.length ? cards[0].getAttribute('style') : '';
report({
  name: 'tarot-card-positioned',
  ok: /left:50%/.test(firstLeft) && /top:50%/.test(firstLeft),
  detail: firstLeft || 'NO STYLE',
});
report({
  name: 'tarot-spread-note',
  ok: /叠在同一处/.test(String(document.querySelector('.tarot-spread-note')?.textContent || '')),
  detail: String(document.querySelector('.tarot-spread-note')?.textContent || '').slice(0, 80),
});

/* 翻一张：证明点击仍然可用（内联定位不挡点击） */
click(cards[0]);
await window.__sleep(200);
report({
  name: 'tarot-flip-still-works',
  ok: /正位|逆位/.test(String(document.querySelector('.tarot-card .tarot-card-up')?.textContent || '')),
  detail: String(document.querySelector('.tarot-card .tarot-card-up')?.textContent || 'NO FLIP').slice(0, 40),
});

/* 历史回看 */
const histItem = document.querySelector('[data-hist="0"]');
report({ name: 'tarot-history-item', ok: !!histItem, detail: histItem ? String(histItem.textContent).trim().slice(0, 60) : 'NO ITEM' });
click(histItem);
await window.__sleep(400);
const review = document.querySelector('[data-review-state]');
const reviewCards = document.querySelectorAll('[data-review-card]');
report({
  name: 'tarot-history-review',
  ok: !!review && review.getAttribute('data-review-state') === 'ok' && reviewCards.length === 10,
  detail: review ? ('state=' + review.getAttribute('data-review-state') + ' cards=' + reviewCards.length
    + ' | ' + review.getAttribute('data-review-line')) : 'NO REVIEW',
});
report({
  name: 'tarot-review-honest-about-coords',
  ok: /不冒充原牌阵的空间关系/.test(String(document.querySelector('.tarot-spread-note')?.textContent || '')),
  detail: String(document.querySelector('.tarot-spread-note')?.textContent || '').slice(0, 90),
});
/* 回到本次占卜 */
click(document.getElementById('tarot-review-close'));
await window.__sleep(300);
report({
  name: 'tarot-review-close',
  ok: !!document.querySelector('[data-spread-mode="coords"]'),
  detail: document.querySelector('[data-spread-mode]') ? 'back to draw' : 'NOT BACK',
});
report({ name: 'tarot-no-console-error', ok: errs.length === 0, detail: errs.length ? errs.slice(0, 3).join(' | ') : '无未捕获错误' });