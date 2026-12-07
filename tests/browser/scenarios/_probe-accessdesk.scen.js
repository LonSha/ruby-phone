/* ============================================================
 * _probe-accessdesk.scen.js — R27-O9 取证探针（`_` 前缀：不进静态门）
 * ------------------------------------------------------------
 * 在真 Chromium 里打开无障碍操作台，断言四件事都是「页面上读得出」的：
 *   ① 本会话读数是三态（present / partial / absent），并用 VirtualPhone.accessFace() 的
 *      真读数对拍四格数字 —— 不拿页面自己印的数字自证；
 *   ② 焦点环不许把 'unknown' 这个机器码端给用户；「没取到」与「没有焦点环」两句不许混；
 *   ③ 自检行报「共 N 项」，超过 3 项时必须说「另有 N 项没显示」；
 *   ④ 动作留痕：点前是空态（且文案不自证「什么都没发生」），点后出现 #1 与「成/未成 · level = …」，
 *      再点一条后最近的在最前。
 * ============================================================ */
import { installBrowserHost, waitFor } from '/tests/browser/host-stub.mjs';
installBrowserHost({ chat: [{ mes: '宿主楼层', is_user: false, swipes: ['x'], swipe_id: 0 }] });
const errs = [];
window.addEventListener('error', (e) => errs.push(String((e && e.message) || e)));
const click = (el) => { if (!el) return false; el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); return true; };
const txt = (sel) => String(document.querySelector(sel)?.textContent || '');
const attr = (sel, k) => { const el = document.querySelector(sel); return el ? String(el.getAttribute(k) || '') : null; };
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
window.dispatchEvent(new CustomEvent('phone:openApp', { detail: { appId: 'accessdesk' } }));
await waitFor(() => document.querySelector('.axd-wrap'), { timeoutMs: 15000 });
await window.__sleep(500);

/* ① 读数三态 + 对拍 */
const cState = attr('[data-axd-counts]', 'data-axd-counts');
const cText = String(document.querySelector('[data-axd-counts]')?.textContent || '');
report({
  name: 'axd-counts-tri-state',
  ok: ['present', 'partial', 'absent'].indexOf(cState) >= 0,
  detail: 'state=' + cState + ' | ' + cText.slice(0, 120),
});
let raw = null;
try { raw = window.VirtualPhone.accessFace(); } catch (_e) { raw = null; }
const rawCounts = raw && raw.counts ? raw.counts : null;
report({
  name: 'axd-counts-match-raw',
  ok: !!rawCounts ? (cState === 'present'
    && cText === ('成功 ' + String(rawCounts.ok) + ' / 失败 ' + String(rawCounts.fail)
      + ' / 未知 ' + String(rawCounts.unknown) + ' / 空 ' + String(rawCounts.empty)))
    : (cState === 'absent' && !/^成功/.test(cText)),
  detail: '页上=' + cText + ' ／ 咽喉=' + (rawCounts ? JSON.stringify(rawCounts) : '无读数（应显示「还没取到」）'),
});
report({
  name: 'axd-counts-no-fake-zero',
  ok: cState !== 'absent' || (!/^成功/.test(cText) && /还没取到/.test(cText)),
  detail: cText.slice(0, 120),
});

/* ② 焦点环 */
const ring = attr('[data-axd-ring]', 'data-axd-ring');
const ringText = String(document.querySelector('[data-axd-ring]')?.textContent || '');
report({
  name: 'axd-ring-humanized',
  ok: ring !== 'unknown' && ringText !== 'unknown' && !/^unknown$/.test(ringText) && ringText.length > 0,
  detail: 'code=' + ring + ' | ' + ringText,
});
report({
  name: 'axd-ring-not-confused-with-none',
  ok: ring !== 'unknown' ? true : (/不是「没有焦点环」/.test(ringText) && !/^没有焦点环$/.test(ringText)),
  detail: 'code=' + ring + ' | ' + ringText,
});

/* ③ 自检 */
const selfEl = document.querySelector('[data-axd-self-total]');
const total = selfEl ? Number(selfEl.getAttribute('data-axd-self-total')) : -1;
const selfText = String(selfEl?.textContent || '');
let rawProblems = -1;
try {
  const sc = window.VirtualPhone.accessSelfCheck ? window.VirtualPhone.accessSelfCheck() : null;
  rawProblems = sc && Array.isArray(sc.problems) ? sc.problems.length : -1;
} catch (_e) { rawProblems = -1; }
report({
  name: 'axd-self-total-matches',
  ok: total >= 0 && (rawProblems < 0 || total === rawProblems),
  detail: '页上 total=' + total + ' ／ 咽喉 problems=' + rawProblems + ' | ' + selfText.slice(0, 120),
});
report({
  name: 'axd-self-hidden-disclosed',
  ok: total <= 3 ? !/另有/.test(selfText) : /另有 [0-9]+ 项没显示/.test(selfText),
  detail: total <= 3 ? '不超 3 项，不该出现「另有」：' + selfText.slice(0, 80) : selfText.slice(0, 160),
});

/* ④ 留痕：点前空态 */
const jState0 = attr('[data-axd-journal]', 'data-axd-journal');
const jText0 = String(document.querySelector('[data-axd-journal]')?.textContent || '');
report({
  name: 'axd-journal-empty-before',
  ok: jState0 === 'empty' && /还没点过/.test(jText0) && !/什么都没发生/.test(jText0.replace(/不是「什么都没发生」/, '')),
  detail: 'state=' + jState0 + ' | ' + jText0.slice(0, 120),
});
/* 点「按当前档保存」→ 应出现 #1 */
const saveBtn = [...document.querySelectorAll('[data-ax-act="level"]')].filter((b) => /保存/.test(String(b.textContent)))[0];
report({ name: 'axd-save-button-found', ok: !!saveBtn, detail: saveBtn ? String(saveBtn.textContent).trim() : 'NOT FOUND' });
click(saveBtn);
await window.__sleep(500);
const jState1 = attr('[data-axd-journal]', 'data-axd-journal');
const rows1 = [...document.querySelectorAll('.axd-jrow')].map((e) => String(e.textContent));
report({
  name: 'axd-journal-after-save',
  ok: jState1 === 'ok' && rows1.length >= 1 && /#1/.test(rows1[0]) && /(成|未成) · level/.test(rows1[0]),
  detail: 'state=' + jState1 + ' | rows=' + rows1.join(' ／ ').slice(0, 200),
});
/* 保存必须**真落盘**：旧版这个钮点了只会 preview，永远不写（探针首跑就是这条 FAIL）。 */
report({
  name: 'axd-save-writes-not-previews',
  ok: rows1.length >= 1 && /· level/.test(rows1[0]) && !/· preview/.test(rows1[0]) && !document.querySelector('.axd-warn'),
  detail: 'row1=' + String(rows1[0] || 'NONE') + ' | 预览警示=' + !!document.querySelector('.axd-warn'),
});
/* 再点一个主题按钮 → 最近的在最前 */
const themeBtn = [...document.querySelectorAll('[data-ax-act="theme"]')].filter((b) => !b.getAttribute('aria-pressed')?.includes('true'))[0]
  || document.querySelectorAll('[data-ax-act="theme"]')[0];
click(themeBtn);
await window.__sleep(500);
const rows2 = [...document.querySelectorAll('.axd-jrow')].map((e) => String(e.textContent));
report({
  name: 'axd-journal-newest-first',
  ok: rows2.length >= 2 && /#2/.test(rows2[0]) && /#1/.test(rows2[1]) && /· theme = /.test(rows2[0]),
  detail: 'rows=' + rows2.join(' ／ ').slice(0, 220),
});
/* 空态/有记录两句话不许混用 */
report({
  name: 'axd-journal-text-switches',
  ok: jText0 !== String(document.querySelector('[data-axd-journal]')?.textContent || ''),
  detail: '点前=' + jText0.slice(0, 60) + ' ／ 点后=' + String(document.querySelector('[data-axd-journal]')?.textContent || '').slice(0, 60),
});

report({ name: 'no-uncaught-errors', ok: errs.length === 0, detail: errs.length ? errs.join(' | ').slice(0, 200) : 'clean' });