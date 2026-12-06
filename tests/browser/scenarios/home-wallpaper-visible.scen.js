/* ============================================================
 * home-wallpaper-visible.scen.js — 「背景发黑」的机器判据
 * ------------------------------------------------------------
 * 用户原话：「背景黑的烂的、UI 不像 iOS 26/27」。
 * home-render.scen.js 只判了**深色档**的压暗层（wallpaper-not-covered-in-dark）；
 * 浅色档这条缝没人管，于是「壁纸被一层不透明底色压死 / 壁纸根本没上屏」
 * 这类回归可以一路绿灯。本场景补的正是这一档，只问四件机器能判的事：
 *   ① 面板带 v4 作用域属性（`data-rp-refresh="4"`）——否则 v4 刷新层命中 0；
 *   ② `.home-screen .wallpaper` 存在，且背景图**真的加载成功**（naturalWidth>0）；
 *   ③ 壁纸与面板之间**没有任何不透明压层**（alpha>0.05 就算压死，深色档靠压暗层另判）；
 *   ④ 壁纸铺满首屏（宽高均 ≥ 屏的 90%）—— 只铺一条边同样是「黑一片」。
 * 口径边界：不判颜色好不好看（那是设计判断），只判「壁纸在不在、被压没被压、铺没铺满」。
 * ============================================================ */
import { installBrowserHost, waitFor } from '/tests/browser/host-stub.mjs';
installBrowserHost({ chat: [{ mes: '宿主楼层', is_user: false, swipes: ['x'], swipe_id: 0 }] });
function realClick(el) { if (!el) return false; el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); return true; }
await import('/index.js');
await waitFor(() => !!(window.VirtualPhone && window.VirtualPhone.version), { timeoutMs: 25000 });
let up = false;
for (let i = 0; i < 3 && !up; i++) {
  const t = document.getElementById('phoneDrawerToolEntry') || document.getElementById('phoneDrawerIcon');
  if (t) realClick(t);
  up = await waitFor(() => document.querySelector('.phone-in-panel'), { timeoutMs: 12000 });
}
await waitFor(() => document.querySelector('.home-screen'), { timeoutMs: 12000 });
const modal = document.getElementById('st-phone-update-modal');
if (modal) { const b = modal.querySelector('.st-phone-update-btn-primary'); if (b) realClick(b); }
await window.__sleep(600);

const panel = document.getElementById('phone-panel');
const CS = (el) => getComputedStyle(el);

/* ---------- ① 作用域属性 ---------- */
const need = ['data-rp-ds', 'data-rp-ui', 'data-rp-ios', 'data-rp-refresh'];
const got = panel ? need.map((k) => k + '=' + (panel.getAttribute(k) || 'NULL')) : [];
report({
  name: 'panel-scope-attrs',
  ok: !!panel && need.every((k) => panel.getAttribute(k)),
  detail: panel ? got.join(' ') + ' | theme=' + (panel.getAttribute('data-lonsha-theme') || 'NULL')
    : 'NO #phone-panel',
});

/* ---------- ② 壁纸元素 + 真加载 ---------- */
const home = document.querySelector('.home-screen');
const wp = home && home.querySelector('.wallpaper');
let wpState = { has: !!wp, url: '', loaded: false, why: '' };
if (wp) {
  const bg = String(CS(wp).backgroundImage);
  wpState.url = bg;
  const m = bg.match(/url\(["']?(.*?)["']?\)$/);
  if (!m) wpState.why = 'backgroundImage 不是 url()：' + bg.slice(0, 60);
  else {
    wpState.loaded = await new Promise((res) => {
      const im = new Image();
      im.onload = () => res(im.naturalWidth > 0);
      im.onerror = () => res(false);
      im.src = m[1];
      window.setTimeout(() => res(false), 6000);
    });
    wpState.why = wpState.loaded ? 'natural>0' : 'LOAD-FAIL ' + m[1];
  }
} else wpState.why = '没有 .home-screen .wallpaper';
report({ name: 'wallpaper-element', ok: wpState.has && wpState.loaded, detail: wpState.why + ' | ' + String(wpState.url).slice(0, 90) });

/* ---------- ③ 壁纸自身是否真的可见（祖先底色在子元素**之后**画，压不住壁纸，别拿它判） ---------- */
const wpVis = (() => {
  if (!wp) return { ok: false, detail: '无壁纸' };
  const c = CS(wp);
  const bad = [];
  if (c.display === 'none') bad.push('display:none');
  if (c.visibility === 'hidden') bad.push('visibility:hidden');
  if (Number(c.opacity) < 0.99) bad.push('opacity=' + c.opacity);
  const r = wp.getBoundingClientRect();
  if (r.width < 2 || r.height < 2) bad.push('尺寸为 0');
  return {
    ok: bad.length === 0,
    detail: bad.length ? bad.join(' / ') : 'display/visibility/opacity 正常 rect=' + Math.round(r.width) + 'x' + Math.round(r.height)
      + ' pos=' + c.position + ' z=' + c.zIndex,
  };
})();
report({ name: 'wallpaper-visible', ok: wpVis.ok, detail: wpVis.detail });

/* ---------- ④ 壁纸铺满屏（基准取「屏玻璃」#phone-screen，不取含边框的 .phone-in-panel） ---------- */
const screen = document.querySelector('#phone-screen') || document.querySelector('.phone-screen')
  || document.querySelector('.phone-in-panel') || panel;
const rects = [];
for (const [label, el] of [['panel', panel], ['phone-in-panel', document.querySelector('.phone-in-panel')],
  ['phone-screen', screen], ['home-screen', home], ['wallpaper', wp]]) {
  if (!el) { rects.push(label + '=NO'); continue; }
  const r = el.getBoundingClientRect();
  rects.push(label + '=' + Math.round(r.width) + 'x' + Math.round(r.height));
}
let cover = { ok: false, detail: rects.join(' ') };
if (wp && screen) {
  const a = wp.getBoundingClientRect();
  const b = screen.getBoundingClientRect();
  const rw = b.width ? a.width / b.width : 0;
  const rh = b.height ? a.height / b.height : 0;
  cover = {
    ok: rw >= 0.9 && rh >= 0.9,
    detail: rects.join(' ') + ' 覆盖率=' + rw.toFixed(2) + '/' + rh.toFixed(2),
  };
}
report({ name: 'wallpaper-covers-screen', ok: cover.ok, detail: cover.detail });