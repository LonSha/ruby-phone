/* ============================================================
 * _probe-bazaar.scen.js — R27-O4 取证探针（`_` 前缀：不进静态门，只跑一次留读数）
 * ------------------------------------------------------------
 * 要证明的不是「代码里有这段」，而是**真 Chromium 里点得到、打得出、判得对**：
 *   ① 商城底栏真的是五张脸，第五张叫「暗市」；
 *   ② 默认进不去，且文案把条件写出来了（暗号 + 时段）；
 *   ③ 在输入框里打暗号 → 只重绘一次 → 页面变成「货架」：banner + 三行 + 每行一句裁决；
 *   ④ 行上的裁决在这台宿主上的真实读数（余额读不到就写读不到）。
 * ============================================================ */
import { installBrowserHost, waitFor } from '/tests/browser/host-stub.mjs';
installBrowserHost({ chat: [{ mes: '宿主楼层', is_user: false, swipes: ['x'], swipe_id: 0 }] });
const click = (el) => { if (!el) return false; el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); return true; };
const type = (el, v) => {
  if (!el) return false;
  el.value = v;
  el.dispatchEvent(new Event('input', { bubbles: true }));
  return true;
};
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
window.dispatchEvent(new CustomEvent('phone:openApp', { detail: { appId: 'shop' } }));
await waitFor(() => document.querySelector('.shp-root, .shp-page, .shp-navbar'), { timeoutMs: 15000 });
await window.__sleep(400);

/* ---------- ① 五张脸 ---------- */
const navBtns = [...document.querySelectorAll('.shp-nav')];
report({
  name: 'shop-faces-count',
  ok: navBtns.length === 5,
  detail: navBtns.length + ' 张：' + navBtns.map((b) => b.getAttribute('data-tab')).join(','),
  data: { faces: navBtns.map((b) => b.getAttribute('data-shp-face')) },
});
const bazaarBtn = navBtns.find((b) => b.getAttribute('data-tab') === 'bazaar');
report({ name: 'bazaar-tab-labelled', ok: !!bazaarBtn && bazaarBtn.textContent.trim() === '暗市', detail: bazaarBtn ? bazaarBtn.textContent.trim() : 'NO TAB' });

/* ---------- ② 点进去：默认可达性 —— **按宿主当前小时分支判** ----------
 * 这台宿主跑 cron 时可能正在 1~4 点，而内核口径「深夜不用暗号也能进」，
 *   所以「默认不可达」不是必然；把当前小时读出来，走哪条断言哪条，不硬编码猜测。
 */
const hostHour = new Date().getHours();
const isNight = [1, 2, 3, 4].includes(hostHour);
click(bazaarBtn);
await window.__sleep(500);
const page0 = document.querySelector('.shp-bazaar');
const line0 = page0 && page0.querySelector('.shp-face-label');
const hint0 = page0 && page0.querySelector('.shp-hint');
const lineText = String(line0 ? line0.textContent : '');
if (isNight) {
  report({
    name: 'bazaar-unlocked-by-midnight',
    ok: !!page0 && lineText.includes('深夜时段') && document.querySelectorAll('.shp-bazaar-row').length === 3,
    detail: '宿主小时=' + hostHour + '（深夜档 1/2/3/4，内核口径：不用暗号也能进）| line=' + lineText,
  });
} else {
  report({
    name: 'bazaar-locked-outside-night',
    ok: !!page0 && lineText.includes('不可达') && !!hint0 && String(hint0.textContent).includes('*#0666#'),
    detail: '宿主小时=' + hostHour + '（非深夜档）| line=' + lineText + ' | hint=' + String(hint0 ? hint0.textContent : 'NULL').slice(0, 90),
  });
}
report({
  name: 'bazaar-either-way-explains-itself',
  ok: !!page0 && (lineText.includes('不可达') || lineText.includes('暗市开放')) && !!hint0,
  detail: page0 ? ('line=' + lineText + ' | hint 存在=' + !!hint0) : 'NO .shp-bazaar',
});

/* ---------- ③ 打暗号 → 只重绘一次 → 变货架 ---------- */
const dial = document.querySelector('.shp-input-dial');
const typed = type(dial, '*#0666#');
await window.__sleep(600);
const page1 = document.querySelector('.shp-bazaar');
const rows = [...document.querySelectorAll('.shp-bazaar-row')];
const banner = page1 && page1.querySelector('.shp-bazaar-banner');
const inputKept = document.querySelector('.shp-input-dial');
report({
  name: 'bazaar-unlock-by-dial',
  ok: typed && !!page1 && rows.length === 3 && !!banner,
  detail: 'rows=' + rows.length + ' banner=' + (banner ? String(banner.textContent).slice(0, 44) : 'NULL')
    + ' input值保留=' + (inputKept ? JSON.stringify(inputKept.value) : 'NULL'),
});

/* ---------- ④ 逐行读数（真宿主） ---------- */
const readRows = rows.map((r) => ({
  id: r.getAttribute('data-bz'),
  name: r.querySelector('.shp-bazaar-name') ? r.querySelector('.shp-bazaar-name').textContent : '',
  price: r.querySelector('.shp-bazaar-price') ? r.querySelector('.shp-bazaar-price').textContent : '',
  meta: r.querySelector('.shp-bazaar-meta') ? r.querySelector('.shp-bazaar-meta').textContent : '',
  verdict: r.querySelector('.shp-bazaar-verdict') ? r.querySelector('.shp-bazaar-verdict').textContent : '',
  ok: r.classList.contains('is-ok'),
}));
report({
  name: 'bazaar-rows-decided',
  ok: rows.length === 3 && readRows.every((r) => r.id && r.verdict.length > 0),
  detail: readRows.map((r) => '· ' + r.name + ' ' + r.price + ' | ' + r.meta + ' | ' + r.verdict).join('\n'),
  data: readRows,
});
const head = page1 && page1.querySelector('.shp-face-label');
report({
  name: 'bazaar-head-line',
  ok: !!head && String(head.textContent).includes('暗市开放') && String(head.textContent).includes('3 件在售'),
  detail: head ? head.textContent : 'NULL',
});
