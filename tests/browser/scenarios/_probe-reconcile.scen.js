/* ============================================================
 * _probe-reconcile.scen.js — R27-O11 取证探针（`_` 前缀：不进静态门）
 * ------------------------------------------------------------
 * 用**真视图类**（`AccountingView`）在真 Chromium 里渲染，只把 `app` 打桩成
 *   「能吐出一组固定流水」的最小对象 —— 因为本探针要验的是「卡画得对、三态不同形、
 *   筛选真的改读数」，不是「存档读写」（那是 accounting-smoke 的活）。
 * 断言：
 *   ① 有账：`data-recon-state="ok"`、`data-recon-balanced="true"`、行数 3、两个日分组；
 *   ② 筛选「餐饮」：只 1 行、balanced 变 `n/a`、来由写「不对账」；
 *   ③ 空账：`state="empty"`、写「空 ≠ 账平」；
 *   ④ 读不到：`state="unknown"`、写「读不到 ≠ 没有账」；
 *   ⑤ 无未捕获错误。
 * ============================================================ */
import { installBrowserHost, waitFor } from '/tests/browser/host-stub.mjs';
installBrowserHost({ chat: [{ mes: '宿主楼层', is_user: false, swipes: ['x'], swipe_id: 0 }] });
const errs = [];
window.addEventListener('error', (e) => errs.push(String((e && e.message) || e)));
await import('/index.js');
await waitFor(() => !!(window.VirtualPhone && window.VirtualPhone.version), { timeoutMs: 25000 });
const { AccountingView } = await import('/apps/accounting/accounting-view.js');
const { projectAccounting, formatMoney } = await import('/apps/accounting/accounting-data.js');

const NOW = Date.now();
const at = (daysAgo, h) => { const d = new Date(NOW); d.setDate(d.getDate() - daysAgo); d.setHours(h || 10, 0, 0, 0); return d.getTime(); };
/* 全部落在本月内（同一天内取 3/2/1 天前会跨月 → 直接按「本月 1 号之后」构造） */
const mk = (daysAgo, h) => {
  const first = new Date(NOW); first.setDate(1); first.setHours(0, 0, 0, 0);
  const t = at(daysAgo, h);
  return t < first.getTime() ? first.getTime() + (h || 10) * 3600000 : t;
};
const RECS = [
  { id: 'r1', kind: 'expense', amount: 3500, category: '餐饮', note: '午饭', at: mk(1, 12), accountId: 'a1' },
  { id: 'r2', kind: 'income', amount: 800000, category: '工资', note: '月薪', at: mk(2, 9), accountId: 'a1' },
  { id: 'r3', kind: 'expense', amount: 12000, category: '购物', note: '鞋', at: mk(3, 20), accountId: 'a1' },
];
const STATS = projectAccounting([{ id: 'a1', name: '现金', group: '流动资产', type: '现金', balance: 100000 }], RECS, NOW);

function mount(recs, stats) {
  const host = document.createElement('div');
  host.id = 'probe-host-' + Math.random().toString(36).slice(2, 7);
  document.body.appendChild(host);
  /* Proxy 兜底：视图还会问 `typesOf()` 之类没在这里列的方法 —— 一律回空数组，
   *   本探针只关心对账卡，别让无关方法缺席把整页炸掉（炸了就测不出对账卡）。 */
  const base = {
    faceReason: () => 'ready',
    projection: () => stats,
    accountList: () => [],
    recordList: () => recs,
    groups: () => [],
    incomeCategories: () => ['工资'],
    expenseCategories: () => ['餐饮', '购物'],
    settings: {},
    saveSettings: () => {},
    refresh: () => {},
  };
  const app = new Proxy(base, { get(t, k) { return (k in t) ? t[k] : (() => []); } });
  const view = new AccountingView(app, { getContentContainer: () => host }, null);
  view.render();
  return host;
}
const boxOf = (host) => host.querySelector('.ac-recon');
const txt = (el) => (el ? String(el.textContent).replace(/\s+/g, ' ').trim() : '');

/* ① 有账 */
const h1 = mount(RECS, STATS);
let box = boxOf(h1);
report({
  name: 'recon-ok-balanced',
  ok: !!box && box.getAttribute('data-recon-state') === 'ok' && box.getAttribute('data-recon-balanced') === 'true',
  detail: box ? ('state=' + box.getAttribute('data-recon-state') + ' balanced=' + box.getAttribute('data-recon-balanced')
    + ' | ' + txt(box.querySelector('.ac-recon-line'))) : 'NO .ac-recon',
});
const rows1 = h1.querySelectorAll('.ac-recon-row').length;
const days1 = h1.querySelectorAll('.ac-recon-day').length;
report({
  name: 'recon-rows-and-days',
  ok: rows1 === 3 && days1 >= 1 && days1 <= 3,
  detail: 'rows=' + rows1 + ' days=' + days1,
});
report({
  name: 'recon-sums-match-top',
  ok: /收 ¥8000\.00 \/ 支 ¥155\.00 \/ 结 ¥7845\.00/.test(txt(box)),
  detail: (txt(box).match(/本月 \d+ 笔[^·]*·[^·]*·[^·]*/) || ['NO MATCH'])[0],
});

/* ② 筛选 */
const sel = h1.querySelector('#ac-recon-filter');
report({ name: 'recon-filter-present', ok: !!sel && sel.options.length >= 3, detail: sel ? ('options=' + sel.options.length + ' → ' + [...sel.options].map((o) => o.value).join(',')) : 'NO SELECT' });
if (sel) {
  sel.value = 'expense/餐饮';
  sel.dispatchEvent(new Event('change', { bubbles: true }));
  await window.__sleep(300);
  const box2 = boxOf(h1);
  const rows2 = h1.querySelectorAll('.ac-recon-row').length;
  report({
    name: 'recon-filter-narrows',
    ok: rows2 === 1 && box2.getAttribute('data-recon-balanced') === 'n/a',
    detail: 'rows=' + rows2 + ' balanced=' + (box2 ? box2.getAttribute('data-recon-balanced') : 'NULL'),
  });
  report({
    name: 'recon-filter-says-no-reconcile',
    ok: /不对账/.test(txt(box2)),
    detail: txt(box2.querySelector('.ac-recon-note')).slice(0, 80),
  });
}

/* ③ 空账 */
const h3 = mount([], projectAccounting([], [], NOW));
const box3 = boxOf(h3);
report({
  name: 'recon-empty-state',
  ok: !!box3 && box3.getAttribute('data-recon-state') === 'empty' && /空 ≠ 账平/.test(txt(box3)),
  detail: box3 ? ('state=' + box3.getAttribute('data-recon-state') + ' | ' + txt(box3).slice(0, 80)) : 'NO .ac-recon',
});

/* ④ 读不到 */
try {
const h4 = mount(undefined, STATS);
const box4 = boxOf(h4);
report({
  name: 'recon-unknown-state',
  ok: !!box4 && box4.getAttribute('data-recon-state') === 'unknown' && /读不到 ≠ 没有账/.test(txt(box4)),
  detail: box4 ? ('state=' + box4.getAttribute('data-recon-state') + ' | ' + txt(box4).slice(0, 80)) : 'NO .ac-recon',
});

/* ⑤ 三态互不同形 */
report({
  name: 'recon-three-states-differ',
  ok: txt(box).slice(0, 24) !== txt(box3).slice(0, 24) && txt(box3).slice(0, 24) !== txt(box4).slice(0, 24),
  detail: [txt(box).slice(0, 20), txt(box3).slice(0, 20), txt(box4).slice(0, 20)].join(' ‖ '),
});
} catch (e) {
  report({ name: 'probe-internal-throw', ok: false, detail: String((e && e.stack) || e).slice(0, 300) });
}
report({ name: 'recon-no-console-error', ok: errs.length === 0, detail: errs.length ? errs.slice(0, 3).join(' | ') : '无未捕获错误' });