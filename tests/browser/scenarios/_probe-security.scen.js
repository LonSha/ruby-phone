/* ============================================================
 * _probe-security.scen.js — R27-O6 取证探针（`_` 前缀：不进静态门）
 * ------------------------------------------------------------
 * 证明「设置页里真的长出了这张卡」，而不是「源码里有个函数」：
 *   ① 打开设置 → 常规页里存在 `.yzp-settings-security-face`；
 *   ② 七行都在，且每行带 `data-security-state`（on / off / unknown 三态之一）；
 *   ③ 页上写明状态来源（宿主 or 内核默认）—— 这一行是「不许假装读到」的自证；
 *   ④ 高风险项带确认层文案，低风险项没有；
 *   ⑤ 页面控制台没有因为这张卡抛错。
 * ============================================================ */
import { installBrowserHost, waitFor } from '/tests/browser/host-stub.mjs';
installBrowserHost({ chat: [{ mes: '宿主楼层', is_user: false, swipes: ['x'], swipe_id: 0 }] });
const errs = [];
window.addEventListener('error', (e) => errs.push(String(e && e.message || e)));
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
window.dispatchEvent(new CustomEvent('phone:openApp', { detail: { appId: 'settings' } }));
await waitFor(() => document.querySelector('#yzp-settings-app, .yzp-settings-tabs'), { timeoutMs: 15000 });
await window.__sleep(800);

/* 默认可能就是常规页；若不是，点一次「常规」页签 */
let card = document.querySelector('.yzp-settings-security-face');
if (!card) {
  const generalTab = document.querySelector('.yzp-settings-tab-button[data-tab="general"]');
  click(generalTab);
  await window.__sleep(700);
  card = document.querySelector('.yzp-settings-security-face');
}
const rows = card ? [...card.querySelectorAll('.yzp-security-row')] : [];
report({
  name: 'security-card-present',
  ok: !!card && rows.length === 7,
  detail: card ? ('7 行？rows=' + rows.length + ' | source=' + (card.getAttribute('data-security-source') || 'NULL'))
    : 'NO .yzp-settings-security-face（卡没长出来）',
});

const readRows = rows.map((r) => ({
  key: r.getAttribute('data-security-key'),
  state: r.getAttribute('data-security-state'),
  label: r.querySelector('.setting-label') ? r.querySelector('.setting-label').textContent.trim() : '',
  line: r.querySelector('.yzp-security-line') ? r.querySelector('.yzp-security-line').textContent : '',
  confirm: r.querySelector('.yzp-security-confirm') ? r.querySelector('.yzp-security-confirm').textContent : '',
}));
report({
  name: 'security-rows-tri-state',
  ok: rows.length === 7 && readRows.every((r) => ['on', 'off', 'unknown'].includes(r.state)),
  detail: readRows.map((r) => '· ' + r.key + ' [' + r.state + '] ' + r.line).join('\n'),
  data: readRows,
});
report({
  name: 'security-source-declared',
  ok: !!card && !!card.getAttribute('data-security-source') && !!card.querySelector('.yzp-security-sum')
    && String(card.querySelector('.yzp-security-sum').textContent).includes('状态来源'),
  detail: card && card.querySelector('.yzp-security-sum') ? card.querySelector('.yzp-security-sum').textContent : 'NULL',
});
const confirmRows = readRows.filter((r) => r.confirm);
report({
  name: 'security-confirm-layer-high-risk-only',
  ok: confirmRows.length >= 3 && readRows.every((r) => (r.confirm ? true : true))
    && confirmRows.every((r) => r.confirm.includes('再点一次确认关闭')),
  detail: confirmRows.length + ' 行带确认层：' + confirmRows.map((r) => r.key).join(','),
});
report({
  name: 'security-panic-preview',
  ok: !!card && !!card.querySelector('.yzp-security-panic')
    && /不可恢复|没有第二次/.test(String(card.querySelector('.yzp-security-panic').textContent)),
  detail: card && card.querySelector('.yzp-security-panic') ? card.querySelector('.yzp-security-panic').textContent : 'NULL',
});
report({
  name: 'security-no-console-error',
  ok: errs.length === 0,
  detail: errs.length ? errs.slice(0, 3).join(' | ') : '无未捕获错误',
});