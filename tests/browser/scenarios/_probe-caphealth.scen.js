/* ============================================================
 * _probe-caphealth.scen.js — R27-O8 取证探针（`_` 前缀：不进静态门）
 * ------------------------------------------------------------
 * 在真 Chromium 里打开健康中心，断言：
 *   ① 三块指标都在，key 是 usable / act / untested；
 *   ② 三个数与咽喉真给的 summary.counts 逐一对得上（拿 VirtualPhone 现场取数对拍，
 *      不是拿页面上自己印的数字自证）；
 *   ③ 面态落在五档里且带人话标签；
 *   ④ 自检行报的是「共 N 项」，超过 3 项时明说另有几项没显示；
 *   ⑤ 六项都在册时不出到册缺口条；
 *   ⑥ 无未捕获错误。
 * ============================================================ */
import { installBrowserHost, waitFor } from '/tests/browser/host-stub.mjs';
installBrowserHost({ chat: [{ mes: '宿主楼层', is_user: false, swipes: ['x'], swipe_id: 0 }] });
const errs = [];
window.addEventListener('error', (e) => errs.push(String((e && e.message) || e)));
const click = (el) => { if (!el) return false; el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); return true; };
const txt = (sel) => String(document.querySelector(sel)?.textContent || '');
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

window.dispatchEvent(new CustomEvent('phone:openApp', { detail: { appId: 'caphealth' } }));
await waitFor(() => document.querySelector('.cph-root'), { timeoutMs: 15000 });
await window.__sleep(600);

/* 咽喉真给的读数（对拍基准） */
let counts = null;
try {
  const face = window.VirtualPhone.capHealthFace();
  counts = face && face.summary ? face.summary.counts : null;
} catch (_e) { counts = null; }
report({ name: 'cph-raw-counts', ok: !!counts, detail: counts ? JSON.stringify(counts) : 'NO COUNTS' });

/* ① */
const tiles = [...document.querySelectorAll('[data-ind]')].map((e) => e.getAttribute('data-ind'));
report({
  name: 'cph-three-tiles',
  ok: tiles.length === 3 && tiles.join(',') === 'usable,act,untested',
  detail: 'tiles=' + tiles.join(','),
});

/* ② 对拍 */
const usableText = txt('[data-ind="usable"] .cph-tile-n');
const actText = txt('[data-ind="act"] .cph-tile-n');
const untestedText = txt('[data-ind="untested"] .cph-tile-n');
const expectUsable = counts ? (String(counts.ok) + '/6') : '?';
const expectAct = counts ? (String(counts.partial + counts.unavailable) + ' 项（部分 ' + String(counts.partial) + ' + 不可用 ' + String(counts.unavailable) + '）') : '?';
const expectUntested = counts ? (String(counts.unverified) + ' 项（不等于坏）') : '?';
report({
  name: 'cph-tiles-match-raw',
  ok: !!counts && usableText === expectUsable && actText === expectAct && untestedText === expectUntested,
  detail: '页上=' + usableText + ' | ' + actText + ' | ' + untestedText + ' ／ 咽喉=' + expectUsable + ' | ' + expectAct + ' | ' + expectUntested,
});

/* ③ 面态 */
const faceEl = document.querySelector('[data-cph-face]');
const state = faceEl ? faceEl.getAttribute('data-cph-face') : 'NONE';
const STATES = ['face_missing', 'no_readings', 'degraded', 'partial', 'untested_only', 'ok'];
report({
  name: 'cph-face-state',
  ok: STATES.indexOf(state) >= 0 && String(faceEl?.textContent || '').length > 4,
  detail: 'state=' + state + ' | ' + String(faceEl?.textContent || ''),
});

/* ④ 自检行：共 N 项 + 另有 M 项没显示 */
const selfEl = document.querySelector('[data-self-total]');
const total = selfEl ? Number(selfEl.getAttribute('data-self-total')) : -1;
const selfText = String(selfEl?.textContent || '');
report({
  name: 'cph-self-total-shown',
  ok: total >= 0 && (total === 0 ? /自检通过|还没跑过/.test(selfText) : new RegExp('自检 ' + String(total) + ' 项').test(selfText)),
  detail: 'total=' + total + ' | ' + selfText.slice(0, 120),
});
report({
  name: 'cph-self-hidden-disclosed',
  ok: total <= 3 ? !/另有/.test(selfText) : /另有 [0-9]+ 项没显示/.test(selfText),
  detail: total <= 3 ? '不超 3 项，不该出现「另有」' : selfText.slice(0, 160),
});

/* ⑤ 六项在册时无缺口条 */
report({
  name: 'cph-no-missing-when-complete',
  ok: document.querySelectorAll('.cph-badge').length === 6 && !document.querySelector('[data-cph-missing]'),
  detail: 'badges=' + document.querySelectorAll('.cph-badge').length + ' missing=' + !!document.querySelector('[data-cph-missing]'),
});

/* ⑥ 汇总行与计数一致（页头那行不许自相矛盾） */
const reads = [...document.querySelectorAll('.cph-reads')].map((e) => String(e.textContent));
const hasLine = reads.some((t) => /六项：/.test(t) || /读数还没取到|两处计数不一致/.test(t));
report({
  name: 'cph-head-line',
  ok: hasLine && !reads.some((t) => /两处计数不一致/.test(t)),
  detail: reads.join(' ／ ').slice(0, 160),
});

report({
  name: 'no-uncaught-errors',
  ok: errs.length === 0,
  detail: errs.length ? errs.join(' | ').slice(0, 200) : 'clean',
});