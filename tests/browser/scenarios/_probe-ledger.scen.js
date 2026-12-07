/* ============================================================
 * _probe-ledger.scen.js — R27-O18 取证探针（`_` 前缀：不进静态门）
 * ------------------------------------------------------------
 * 要证的是「账目是活的、摆在用户能看见的地方」，不是「函数返回了对象」：
 *   ① asset 卡真的渲染出来，`data-engine-state="ok"`，读数里有「面 N 行 / 内核 N 行」；
 *   ② memory 的「账目」页签点得进去，读数与数一致（同为内核占大头）；
 *   ③ 两页的读数**不是同一段文案**（asset 面层 600 多行 vs memory 面层 3800 多行）；
 *   ④ 没有未捕获错误。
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

/* ---------- ① asset ---------- */
window.dispatchEvent(new CustomEvent('phone:openApp', { detail: { appId: 'asset' } }));
let box = await waitFor(() => document.querySelector('.as-engine'), { timeoutMs: 15000 });
await window.__sleep(400);
box = document.querySelector('.as-engine');
const assetText = box ? String(box.textContent).replace(/\s+/g, ' ').trim() : '';
report({
  name: 'ledger-asset-card-present',
  ok: !!box && box.getAttribute('data-engine-state') === 'ok' && box.getAttribute('data-engine-app') === 'asset',
  detail: box ? ('state=' + box.getAttribute('data-engine-state') + ' | ' + assetText.slice(0, 110)) : 'NO .as-engine',
});
report({
  name: 'ledger-asset-line-readout',
  ok: /面 \d+ 行 \/ 内核 \d+ 行/.test(assetText) && /内核占 \d+(\.\d+)?%/.test(assetText),
  detail: (assetText.match(/面 \d+ 行 \/ 内核 \d+ 行[^·]*/) || ['NO MATCH'])[0],
});
report({
  name: 'ledger-asset-names-unwired',
  ok: /没被面层 import 的内核模块/.test(assetText) && /engine\//.test(assetText),
  detail: (assetText.match(/没被面层 import 的内核模块[^·]{0,40}/) || ['NO MATCH'])[0],
});
const assetRows = document.querySelectorAll('.as-engine .as-row').length;
report({
  name: 'ledger-asset-five-rows',
  ok: assetRows === 5,
  detail: 'rows=' + assetRows,
});

/* ---------- ② memory ---------- */
window.dispatchEvent(new CustomEvent('phone:openApp', { detail: { appId: 'memory' } }));
await waitFor(() => document.querySelector('.mem-root'), { timeoutMs: 15000 });
await window.__sleep(600);
const tab = [...document.querySelectorAll('.mem-tab')].find((b) => b.getAttribute('data-tab') === 'ledger');
report({
  name: 'ledger-memory-tab-present',
  ok: !!tab && String(tab.textContent).trim() === '账目',
  detail: tab ? String(tab.textContent).trim() : 'NO TAB (tabs=' + document.querySelectorAll('.mem-tab').length + ')',
});
click(tab);
await window.__sleep(800);
const mbox = document.querySelector('.mem-ledger');
const memText = mbox ? String(mbox.textContent).replace(/\s+/g, ' ').trim() : '';
report({
  name: 'ledger-memory-page-ok',
  ok: !!mbox && mbox.getAttribute('data-engine-state') === 'ok' && mbox.getAttribute('data-engine-app') === 'memory',
  detail: mbox ? ('state=' + mbox.getAttribute('data-engine-state') + ' | ' + memText.slice(0, 110)) : 'NO .mem-ledger',
});
report({
  name: 'ledger-memory-differs-from-asset',
  ok: !!mbox && /面 3\d{3} 行 \/ 内核 \d{4} 行/.test(memText),
  detail: (memText.match(/面 \d+ 行 \/ 内核 \d+ 行/) || ['NO MATCH'])[0],
});
const mrows = document.querySelectorAll('.mem-ledger .mem-ledger-row').length;
report({
  name: 'ledger-memory-five-rows',
  ok: mrows === 5,
  detail: 'rows=' + mrows,
});
report({ name: 'ledger-no-console-error', ok: errs.length === 0, detail: errs.length ? errs.slice(0, 3).join(' | ') : '无未捕获错误' });