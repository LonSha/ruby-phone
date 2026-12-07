/* ============================================================
 * _probe-freehome.scen.js — R27-O14 取证探针（`_` 前缀：不进静态门）
 * ------------------------------------------------------------
 * 在真 Chromium 里走用户路径：打开自由桌面布局案头 → 先看「还没收」态 →
 * 粘一份布局 JSON → 收下 → 看每页 4×4 网格 / 空位 / 自动落位 / 人话审计。
 *
 * 断言：
 *   ① 没收布局时不画空格子（`.fh-grid` 为 0），文案说「还没有格子可画」；
 *   ② 收下后两页两网格；
 *   ③ 第一页 4 件摆上、5 格空着，件占格数之和 = 16 - 5；
 *   ④ wide 组件真的跨 4 列 2 行（grid-row:2 / span 2 · grid-column:1 / span 4）；
 *   ⑤ 计算样式是 4 列网格（不是 3 列摊平 —— 这正是本片要修的那件事）；
 *   ⑥ 两件自动落位标 data-auto="1"（用户要知道位置是谁给的）；
 *   ⑦ 机器码翻成人话：`dock 里有不认识的件` / `只有 1 件`，原码仍可读；
 *   ⑧ 页头读数与 DOM 对得上；
 *   ⑨ 无未捕获错误。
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

window.dispatchEvent(new CustomEvent('phone:openApp', { detail: { appId: 'freehome' } }));
await waitFor(() => document.querySelector('.fh-root'), { timeoutMs: 15000 });
await window.__sleep(400);

/* ---------- ① 还没收布局 ---------- */
const emptyText = String(document.querySelector('.fh-root')?.textContent || '');
report({
  name: 'freehome-none-state',
  ok: document.querySelectorAll('.fh-grid').length === 0 && /没有格子可画/.test(emptyText),
  detail: 'grids=' + document.querySelectorAll('.fh-grid').length + ' | ' + String(document.querySelector('.fh-gridsum')?.textContent || 'NO SUM'),
});
report({
  name: 'freehome-none-not-zero-problems',
  ok: /先收一份/.test(emptyText),
  detail: '`还没收布局` 不许冒充 `零条问题`',
});

/* ---------- ② 粘布局并收下 ---------- */
const LAYOUT = {
  pages: [
    {
      id: 'p1',
      items: [
        { id: 'i1', type: 'app', appId: 'wechat' },
        { id: 'i2', type: 'app', appId: 'clock' },
        { id: 'i3', type: 'widget', widget: 'clock', size: 'wide', row: 1, col: 0 },
        { id: 'i4', type: 'folder', apps: ['a', 'b'], row: 0, col: 2 },
      ],
    },
    { id: 'p2', items: [{ id: 'f2', type: 'folder', apps: ['solo'] }] },
  ],
  dock: ['nobody'],
};
const ta = document.querySelector('[data-in="layout"]');
report({ name: 'freehome-textarea', ok: !!ta, detail: ta ? 'ok' : 'NO TEXTAREA' });
if (ta) {
  ta.value = JSON.stringify(LAYOUT);
  ta.dispatchEvent(new Event('input', { bubbles: true }));
}
click(document.querySelector('[data-act="intake"]'));
await waitFor(() => document.querySelectorAll('.fh-grid').length > 0, { timeoutMs: 8000 });
await window.__sleep(300);

const grids = document.querySelectorAll('.fh-grid');
report({ name: 'freehome-two-pages', ok: grids.length === 2, detail: 'grids=' + grids.length });

/* ---------- ③④ 第一页的格子 ---------- */
const g0 = grids[0];
const occ = g0 ? g0.querySelectorAll('.fh-occ') : [];
const holes = g0 ? g0.querySelectorAll('.fh-hole') : [];
let covered = 0;
for (const c of occ) covered += Number(c.getAttribute('data-w')) * Number(c.getAttribute('data-h'));
report({
  name: 'freehome-p1-occupancy',
  ok: occ.length === 4 && holes.length === 5 && covered === 16 - 5,
  detail: 'occ=' + occ.length + ' holes=' + holes.length + ' covered=' + covered,
});
const widgetCell = g0 ? g0.querySelector('.fh-occ[data-type="widget"]') : null;
const wStyle = widgetCell ? String(widgetCell.getAttribute('style') || '') : '';
report({
  name: 'freehome-wide-spans-4x2',
  ok: /grid-row:2 \/ span 2/.test(wStyle) && /grid-column:1 \/ span 4/.test(wStyle),
  detail: wStyle || 'NO WIDGET CELL',
});
const cols = g0 ? getComputedStyle(g0).gridTemplateColumns.split(' ').length : 0;
report({
  name: 'freehome-computed-4-columns',
  ok: cols === 4,
  detail: 'columns=' + cols + ' | ' + (g0 ? getComputedStyle(g0).gridTemplateColumns : 'NO GRID'),
});
report({
  name: 'freehome-auto-flags',
  ok: g0 ? g0.querySelectorAll('.fh-occ[data-auto="1"]').length === 2 : false,
  detail: 'auto=' + (g0 ? g0.querySelectorAll('.fh-occ[data-auto="1"]').length : 0) + '（i1/i2 没给坐标，自动落位）',
});

/* ---------- ⑤ 机器码翻人话 ---------- */
const txts = [...document.querySelectorAll('.fh-lv-error .fh-txt')].map((e) => String(e.textContent || ''));
const codes = [...document.querySelectorAll('.fh-code')].map((e) => String(e.textContent || ''));
report({
  name: 'freehome-humanized-dock',
  ok: txts.some((t) => /dock 里有不认识的件/.test(t)) && codes.indexOf('dock_unknown') >= 0,
  detail: txts.join(' / ') + ' || codes=' + codes.join(','),
});
report({
  name: 'freehome-humanized-folder',
  ok: txts.some((t) => /只有 1 件/.test(t)) && codes.some((c) => /^folder_too_small_/.test(c)),
  detail: txts.filter((t) => /只有 1 件/.test(t)).join(' / '),
});
report({
  name: 'freehome-no-raw-code-as-text',
  ok: txts.every((t) => !/^[a-z_0-9]+$/.test(t)),
  detail: '人话里不许出现裸机器码：' + txts.join(' / '),
});

/* ---------- ⑥ 页头读数与 DOM 对得上 ---------- */
const sum = String(document.querySelector('.fh-gridsum')?.textContent || '');
const head0 = String(document.querySelectorAll('.fh-pagehead')[0]?.textContent || '');
/* 合计是「各页空位相加」：p1 空 5 格 + p2 空 15 格 = 20。第一版探针按 16-11=5 写，
 * 那是单页口径 —— 探针错了，不是产品错了（这一片的合计本来就是跨页求和）。 */
report({
  name: 'freehome-summary',
  ok: /2 页/.test(sum) && /摆上 5 件/.test(sum) && /空 20 格/.test(sum),
  detail: sum || 'NO SUM',
});
report({
  name: 'freehome-pagehead',
  ok: /占 11\/16 格/.test(head0) && /空 5 格/.test(head0),
  detail: head0 || 'NO HEAD',
});

/* ---------- ⑦ 重新审计仍走同一口径 ---------- */
click(document.querySelector('[data-act="audit"]'));
await window.__sleep(300);
report({
  name: 'freehome-audit-idempotent',
  ok: document.querySelectorAll('.fh-lv-error').length === 2 && document.querySelectorAll('.fh-grid').length === 2,
  detail: 'errors=' + document.querySelectorAll('.fh-lv-error').length + ' grids=' + document.querySelectorAll('.fh-grid').length,
});

/* ---------- ⑧ 台账记了这次收布局 ---------- */
const rootText = String(document.querySelector('.fh-root')?.textContent || '');
report({
  name: 'freehome-ledger-row',
  ok: /intake_layout/.test(rootText) && /pages=2/.test(rootText),
  detail: 'ledger 里有 intake_layout 且带 pages=2',
});
report({
  name: 'no-uncaught-errors',
  ok: errs.length === 0,
  detail: errs.length ? errs.join(' | ').slice(0, 200) : 'clean',
});