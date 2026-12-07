/* ============================================================
 * _probe-case.scen.js — R27-O2 取证探针（`_` 前缀：不进静态门）
 * ------------------------------------------------------------
 * 证明「档案里真的长出案卷页」，并且三种态在真 Chromium 里形态不同：
 *   ① 点得到「案卷」页签；
 *   ② 空案卷 → `data-case-state="empty"` 且写清「空 ≠ 没矛盾」；
 *   ③ 往宿主挂两条互相矛盾的物证 → 再渲染一次变 `ok`，矛盾行出现、理由带两个地点；
 *   ④ 摘掉宿主状态 → 退回「内核默认」，状态来源那句跟着变。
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
window.dispatchEvent(new CustomEvent('phone:openApp', { detail: { appId: 'archive' } }));
await waitFor(() => document.querySelector('.arc-root'), { timeoutMs: 15000 });
await window.__sleep(500);

/* ① 页签存在 */
const tab = [...document.querySelectorAll('.arc-tab')].find((b) => b.getAttribute('data-key') === 'case');
report({ name: 'case-tab-present', ok: !!tab && tab.textContent.trim() === '案卷', detail: tab ? tab.textContent.trim() : 'NO TAB' });

/* ② 点进去：空案卷 */
click(tab);
await window.__sleep(600);
let box = document.querySelector('.arc-case');
report({
  name: 'case-empty-state',
  ok: !!box && box.getAttribute('data-case-state') === 'empty'
    && /空 ≠ 没矛盾/.test(box.textContent || ''),
  detail: box ? ('state=' + box.getAttribute('data-case-state') + ' | source=' + box.getAttribute('data-case-source')
    + ' | 前 80 字=' + String(box.textContent).trim().slice(0, 80)) : 'NO .arc-case',
});

/* ③ 挂两条矛盾物证 → 再渲染 */
const T0 = Date.now() - 3600000;
window.VirtualPhone.investigation = {
  evidenceState: {
    evidenceNodes: new Map([
      ['ev_a', { id: 'ev_a', source: 'wechat', actor: '阿澈', timestamp: T0, location: '公司', claimOrFact: '在加班', isAlibi: true }],
      ['ev_b', { id: 'ev_b', source: 'wallet', actor: '阿澈', timestamp: T0 + 1800000, location: '奢侈品店', claimOrFact: '刷卡 2 万' }],
    ]),
    cluesLinks: [], contradictions: [], updatedAt: T0,
  },
  forensicState: { devices: ['smartphone'], timelineLogs: [], inferredAnomalies: [] },
};
/* 换页再回来 = 走 app.setTab + refresh，不调内部函数 */
click([...document.querySelectorAll('.arc-tab')].find((b) => b.getAttribute('data-key') === 'pack'));
await window.__sleep(400);
click([...document.querySelectorAll('.arc-tab')].find((b) => b.getAttribute('data-key') === 'case'));
await window.__sleep(700);
box = document.querySelector('.arc-case');
const nodes = document.querySelectorAll('[data-case-node]');
const contras = document.querySelectorAll('[data-case-contra]');
report({
  name: 'case-ok-state-with-evidence',
  ok: !!box && box.getAttribute('data-case-state') === 'ok' && nodes.length === 2 && contras.length === 1,
  detail: 'state=' + (box ? box.getAttribute('data-case-state') : 'NULL') + ' nodes=' + nodes.length
    + ' contra=' + contras.length + ' source=' + (box ? box.getAttribute('data-case-source') : 'NULL'),
});
report({
  name: 'case-contradiction-reason',
  ok: contras.length === 1 && /公司/.test(contras[0].textContent || '') && /奢侈品店/.test(contras[0].textContent || ''),
  detail: contras.length ? String(contras[0].textContent).trim().slice(0, 120) : 'NULL',
});
const note = box ? [...box.querySelectorAll('.arc-sec-note')].map((n) => n.textContent).join(' | ') : '';
report({
  name: 'case-source-declared-on-page',
  ok: /状态来源/.test(note) && /不替你造证据/.test(note),
  detail: note.slice(0, 140),
});
report({ name: 'case-no-console-error', ok: errs.length === 0, detail: errs.length ? errs.slice(0, 3).join(' | ') : '无未捕获错误' });