/* ============================================================
 * _probe-score.scen.js — R27-O13 取证探针（`_` 前缀：不进静态门）
 * ------------------------------------------------------------
 * 真 Chromium 走一遍用户路径：打开词法案头 → 收词条 → 查询 → 看命中分数。
 * 断言：
 *   ① 未查询时 `data-score-state="unknown"`（或整块不渲染，二者都算如实）；
 *   ② 收 3 条词条 + 查「伞」→ `state="ok"`，命中行分数是 `0.xxx` 形式且降序；
 *   ③ 查一个不存在的词 → `state="empty"`，并写「0 条过线」；
 *   ④ 无未捕获错误。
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

/* 填值 + 点按钮的鲁棒版：词法案头每次操作后都会 render() 重建 innerHTML，
 *   刚取的节点可能已被替换（detached）—— 所以这里「设值 → 验一下还在 → 再点」，最多重试 3 次。
 *   这是探针功课，不是产品缺陷。 */
async function fillAndAct(inputSel, val, actSel) {
  for (let i = 0; i < 3; i += 1) {
    const ta = document.querySelector(inputSel);
    const btn = document.querySelector(actSel);
    if (!ta || !btn) { await window.__sleep(200); continue; }
    ta.value = val;
    await window.__sleep(120);
    const again = document.querySelector(inputSel);
    if (!again || again.value !== val) { await window.__sleep(200); continue; }
    again.dispatchEvent(new Event('input', { bubbles: true }));
    btn.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    return true;
  }
  return false;
}

/* 查询要走「设值 → 点 → 看切词数」的闭环：
 *   词法案头在 intake 后会重建 DOM，第一次点的瞬间偶发读到空值（tokens=0）。
 *   这是探针功课：读数不对就重试，最多 3 次；仍不对就如实报出来，不伪造。 */
async function runQuery(text) {
  for (let i = 0; i < 3; i += 1) {
    const ok = await fillAndAct('[data-in="query"]', text, '[data-act="query"]');
    if (!ok) { await window.__sleep(200); continue; }
    await window.__sleep(700);
    const blk = document.querySelector('[data-score-state]');
    const line = String(blk?.querySelector('.ls-hits-line')?.textContent || '');
    if (!/切词 0/.test(line)) return { ok: true, tries: i + 1, line };
    await window.__sleep(300);
  }
  const blk = document.querySelector('[data-score-state]');
  return { ok: false, tries: 3, line: String(blk?.querySelector('.ls-hits-line')?.textContent || '') };
}


window.dispatchEvent(new CustomEvent('phone:openApp', { detail: { appId: 'lexiscore' } }));
await waitFor(() => document.querySelector('.ls-root'), { timeoutMs: 15000 });
await window.__sleep(400);

/* ① 未查询 */
const before = document.querySelector('[data-score-state]');
report({
  name: 'score-before-query',
  ok: !before || before.getAttribute('data-score-state') === 'unknown',
  detail: before ? ('state=' + before.getAttribute('data-score-state')) : '未渲染（也是如实）',
});

/* ② 收词条 → 查询 */
const taE = document.querySelector('[data-in="entries"]');
report({ name: 'score-intake-ui', ok: !!taE, detail: taE ? 'textarea 在位' : 'NO TEXTAREA' });
/* 选词有讲究：内核 `LS_TOKEN_MIN = 2`，**单字查询会被切成 0 个词**（下面专门留一条读数证明它）。
 *   所以这里用两条共享「带伞」的词条 —— 才能验到「多条命中 + 分数降序」。 */
const ENTRIES = JSON.stringify([
  { text: '雨天要带伞', tags: ['天气'] },
  { text: '带伞出门' },
  { text: '今天没有下雨' },
]);
const intakeOk = await fillAndAct('[data-in="entries"]', ENTRIES, '[data-act="intake"]');
await window.__sleep(600);
report({ name: 'score-intake-fired', ok: intakeOk, detail: 'intake=' + String(intakeOk) });
const taQ = document.querySelector('[data-in="query"]');
report({ name: 'score-query-ui', ok: !!taQ, detail: taQ ? 'textarea 在位' : 'NO TEXTAREA' });
const single = await fillAndAct('[data-in="query"]', '伞', '[data-act="query"]');
await window.__sleep(700);
report({
  name: 'score-single-char-filtered',
  ok: single && /单字不进检索/.test(String(document.querySelector('.ls-hits-line')?.textContent || '')),
  detail: '内核 LS_TOKEN_MIN=2：单字被切成 0 个词 → "'
    + String(document.querySelector('.ls-hits-line')?.textContent || '') + '"',
});
const r1 = await runQuery('带伞');
report({ name: 'score-query-fired', ok: r1.ok, detail: 'tries=' + r1.tries + ' | ' + r1.line });

const hits = document.querySelector('[data-score-state]');
const rows = document.querySelectorAll('.ls-hit');
const scores = [...document.querySelectorAll('.ls-hit-score')].map((el) => el.textContent.trim());
report({
  name: 'score-ok-with-hits',
  ok: !!hits && hits.getAttribute('data-score-state') === 'ok' && rows.length >= 2,
  detail: hits ? ('state=' + hits.getAttribute('data-score-state') + ' rows=' + rows.length
    + ' | ' + String(hits.querySelector('.ls-hits-line')?.textContent || '')) : 'NO HITS BLOCK',
});
report({
  name: 'score-values-shown',
  ok: scores.length >= 2 && scores.every((s) => /^\d\.\d{3}$/.test(s)),
  detail: 'scores=' + scores.join(','),
});
report({
  name: 'score-descending',
  ok: scores.length >= 2 && scores.every((s, i) => i === 0 || Number(s) <= Number(scores[i - 1])),
  detail: 'scores=' + scores.join(','),
});
report({
  name: 'score-note-explains-lexical',
  ok: /词法命中率/.test(String(hits?.querySelector('.ls-hits-note')?.textContent || '')),
  detail: String(hits?.querySelector('.ls-hits-note')?.textContent || '').slice(0, 70),
});

/* ③ 查一个不存在的词 */
const r2 = await runQuery('宇宙飞船发动机');
report({ name: 'score-empty-query-fired', ok: r2.ok, detail: 'tries=' + r2.tries + ' | ' + r2.line });
const empty = document.querySelector('[data-score-state]');
report({
  name: 'score-empty-state',
  ok: !!empty && empty.getAttribute('data-score-state') === 'empty'
    && /0 条过线/.test(String(empty.querySelector('.ls-hits-line')?.textContent || '')),
  detail: empty ? ('state=' + empty.getAttribute('data-score-state') + ' | '
    + String(empty.querySelector('.ls-hits-line')?.textContent || '')) : 'NO BLOCK',
});
report({ name: 'score-no-console-error', ok: errs.length === 0, detail: errs.length ? errs.slice(0, 3).join(' | ') : '无未捕获错误' });