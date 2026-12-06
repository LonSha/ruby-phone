/* _probe-diagnose.scen.js — 一次性取证：诊断页上「网络 / 硬件」两张卡到底出现了没有。
 * 不进正式门（`_` 前缀被 gate.mjs 跳过）。 */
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
await window.__sleep(400);
window.dispatchEvent(new CustomEvent('phone:openApp', { detail: { appId: 'diagnose' } }));
await window.__sleep(1800);

const h3 = Array.from(document.querySelectorAll('#phone-panel h3')).map((n) => n.textContent.trim());
const netCard = h3.findIndex((t) => t.indexOf('网络（') === 0);
const hwCard = h3.findIndex((t) => t.indexOf('硬件（') === 0);
const cards = Array.from(document.querySelectorAll('#phone-panel section.dg-card'));
const cardText = (i) => (i >= 0 && cards[i] ? cards[i].textContent : '');
report({ name: 'diagnose-cards', ok: netCard >= 0 && hwCard >= 0, detail: 'h3=' + JSON.stringify(h3.slice(-6)) });
report({
  name: 'network-card-body',
  ok: /网络制式/.test(cardText(netCard)) && /信号格数/.test(cardText(netCard)),
  detail: String(cardText(netCard)).replace(/\s+/g, ' ').slice(0, 220),
});
report({
  name: 'hardware-card-body',
  ok: /电量/.test(cardText(hwCard)) && /电源档位/.test(cardText(hwCard)),
  detail: String(cardText(hwCard)).replace(/\s+/g, ' ').slice(0, 220),
});
/* 「读不到」必须带原因：这一档在真实宿主里（navigator 不给电量）就是常态 */
report({
  name: 'unreadable-has-reason',
  ok: /读不到 · /.test(cardText(hwCard)) || /读不到 · /.test(cardText(netCard)),
  detail: '含「读不到 · 原因」的行数=' + (String(cardText(hwCard)) + String(cardText(netCard))).split('读不到 · ').length - 1,
});