/* ============================================================
 * _probe-keyboard.scen.js — R27-O15 取证探针（`_` 前缀：不进静态门）
 * ------------------------------------------------------------
 * 在真 Chromium 里走用户路径：打开口癖联想 → 试一个前缀 → 看逐条对照 →
 * 试一个一条都不中的前缀（读人话，不是读 empty_query）→ 加词 → 加重复词 →
 * 把「好」系词堆到 5 条再查，看第 5 条是否被标成「超出 4 条上限」。
 *
 * 断言：
 *   ① 初始面态是「空档（还没联想）」且对照表不显示（没试过 ≠ 试了没中）；
 *   ② 输入框是真的在页面上（不再依赖 window.prompt）；
 *   ③ 查「笨」→ 1 条候选，对照表 3 行（1 进候选 / 2 不以前缀开头）；
 *   ④ 查「zzz」→ 0 条候选，flash 是人话（不含 empty_query 字样）；
 *   ⑤ 加词走输入框，词表 3 → 4；
 *   ⑥ 加重复词 → 说「这条已经在词表里了」，不是 not_array；
 *   ⑦ 「好」系 5 条时查「好」→ 恰好 1 行 data-state="cut"，候选仍 4 条；
 *   ⑧ 无未捕获错误。
 * ============================================================ */
import { installBrowserHost, waitFor } from '/tests/browser/host-stub.mjs';
installBrowserHost({ chat: [{ mes: '宿主楼层', is_user: false, swipes: ['x'], swipe_id: 0 }] });
const errs = [];
window.addEventListener('error', (e) => errs.push(String((e && e.message) || e)));
const click = (el) => { if (!el) return false; el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); return true; };
const txt = (sel) => String(document.querySelector(sel)?.textContent || '');
/* 每次操作都重建 innerHTML，输入框会跟着重建：每步重填一次，别指望残留值。 */
function fillInput(sel, val) {
  const el = document.querySelector(sel);
  if (!el) return false;
  el.value = val;
  el.dispatchEvent(new Event('input', { bubbles: true }));
  return true;
}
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

window.dispatchEvent(new CustomEvent('phone:openApp', { detail: { appId: 'keyboard' } }));
await waitFor(() => document.querySelector('.kb-root'), { timeoutMs: 15000 });
await window.__sleep(400);

/* ① */
report({
  name: 'kb-initial-face',
  ok: document.querySelector('[data-face="empty"]') !== null && document.querySelectorAll('.kb-srow').length === 0,
  detail: 'face=' + (document.querySelector('[data-face]')?.getAttribute('data-face') || 'NONE') + ' rows=' + document.querySelectorAll('.kb-srow').length,
});
/* ② */
report({
  name: 'kb-real-inputs',
  ok: !!document.querySelector('[data-in="slang"]') && !!document.querySelector('[data-in="q"]'),
  detail: 'slang输入=' + !!document.querySelector('[data-in="slang"]') + ' 前缀输入=' + !!document.querySelector('[data-in="q"]'),
});

/* ③ 查「笨」 */
fillInput('[data-in="q"]', '笨');
click(document.querySelector('[data-act="query"]'));
await window.__sleep(300);
const cands1 = [...document.querySelectorAll('.kb-cand')].map((e) => String(e.textContent));
const rows1 = [...document.querySelectorAll('.kb-srow')].map((e) => e.getAttribute('data-state'));
report({
  name: 'kb-query-one-hit',
  ok: cands1.length === 1 && cands1[0] === '笨蛋' && rows1.length === 3,
  detail: 'cands=' + JSON.stringify(cands1) + ' rows=' + rows1.join(','),
});
report({
  name: 'kb-shadow-states',
  ok: rows1.filter((s) => s === 'hit').length === 1 && rows1.filter((s) => s === 'miss').length === 2,
  detail: 'hit=' + rows1.filter((s) => s === 'hit').length + ' miss=' + rows1.filter((s) => s === 'miss').length,
});
report({
  name: 'kb-summary-counts',
  ok: /表内 3 条：命中 1 条/.test(txt('.kb-sum')),
  detail: txt('.kb-sum') || 'NO SUM',
});

/* ④ 查「zzz」：一条都不中 */
fillInput('[data-in="q"]', 'zzz');
click(document.querySelector('[data-act="query"]'));
await window.__sleep(300);
const flashMiss = txt('.kb-flash');
report({
  name: 'kb-no-match-human',
  ok: /没有一条口癖以这个前缀开头/.test(flashMiss) && !/empty_query|not_array/.test(flashMiss),
  detail: flashMiss || 'NO FLASH',
});
report({
  name: 'kb-no-match-summary',
  ok: /命中 0 条/.test(txt('.kb-sum')) && /3 条都不以它开头/.test(txt('.kb-sum')),
  detail: txt('.kb-sum') || 'NO SUM',
});
report({
  name: 'kb-no-match-no-candidates',
  ok: document.querySelectorAll('.kb-cand').length === 0,
  detail: 'cands=' + document.querySelectorAll('.kb-cand').length,
});

/* ⑤ 加词 */
fillInput('[data-in="slang"]', '好呀');
click(document.querySelector('[data-act="add"]'));
await window.__sleep(300);
const slangs = [...document.querySelectorAll('.kb-slang')].map((e) => String(e.textContent).replace(/x$/, ''));
report({
  name: 'kb-add-via-input',
  ok: slangs.length === 4 && slangs.indexOf('好呀') >= 0,
  detail: JSON.stringify(slangs),
});

/* ⑥ 加重复词 */
fillInput('[data-in="slang"]', '好呀');
click(document.querySelector('[data-act="add"]'));
await window.__sleep(300);
const flashDup = txt('.kb-flash');
report({
  name: 'kb-duplicate-human',
  ok: /这条已经在词表里了/.test(flashDup) && !/not_array/.test(flashDup),
  detail: flashDup || 'NO FLASH',
});

/* ⑦ 把「好」系堆到 5 条，查「好」看截断档 */
for (const s of ['好多', '好看', '好吃', '好惨']) {
  fillInput('[data-in="slang"]', s);
  click(document.querySelector('[data-act="add"]'));
  await window.__sleep(120);
}
fillInput('[data-in="q"]', '好');
click(document.querySelector('[data-act="query"]'));
await window.__sleep(400);
const cutRows = document.querySelectorAll('.kb-srow[data-state="cut"]');
const candsHao = document.querySelectorAll('.kb-cand').length;
report({
  name: 'kb-truncated-row',
  ok: cutRows.length === 1 && candsHao === 4,
  detail: 'cut=' + cutRows.length + ' cands=' + candsHao + ' | ' + txt('.kb-sum'),
});
report({
  name: 'kb-truncated-text',
  ok: /超出 4 条上限/.test(String(cutRows[0]?.textContent || '')),
  detail: String(cutRows[0]?.textContent || 'NO CUT ROW'),
});
report({
  name: 'no-uncaught-errors',
  ok: errs.length === 0,
  detail: errs.length ? errs.join(' | ').slice(0, 200) : 'clean',
});