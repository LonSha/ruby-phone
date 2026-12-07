/* ============================================================
 * _probe-sullydesk.scen.js — R27-O10 取证探针（`_` 前缀：不进静态门）
 * ------------------------------------------------------------
 * 在真 Chromium 里打开治理案头，断言四件事是「页面上读得出」的：
 *   ① 上一次审计的读数处境有话说（读回 / 没审计过 / 读不出，三种不同的话）；
 *   ② 贴错 JSON 时页面必须有话，且不许留下旧结果让人误读；
 *   ③ 真审计一份含 13 处密钥的导出 → 三档人话（不含英文键名）、
 *      命中原因中文（不含 cred_name / sk_prefix 等机器码）、「另有 3 处没显示」；
 *   ④ 「预期含密钥」重审 → 落在 contains-secret，处置说「预期内」，与上一档文案不同。
 * ============================================================ */
import { installBrowserHost, waitFor } from '/tests/browser/host-stub.mjs';
installBrowserHost({ chat: [{ mes: '宿主楼层', is_user: false, swipes: ['x'], swipe_id: 0 }] });
const errs = [];
window.addEventListener('error', (e) => errs.push(String((e && e.message) || e)));
const click = (el) => { if (!el) return false; el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); return true; };
const attr = (sel, k) => { const el = document.querySelector(sel); return el ? String(el.getAttribute(k) || '') : null; };
const text = (sel) => String(document.querySelector(sel)?.textContent || '');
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
window.dispatchEvent(new CustomEvent('phone:openApp', { detail: { appId: 'sullydesk' } }));
await waitFor(() => document.querySelector('.sd2-wrap'), { timeoutMs: 15000 });
await window.__sleep(500);

/* ① 读数处境 */
const readState = attr('[data-sd2-read]', 'data-sd2-read');
const readText = text('[data-sd2-read]');
const READ_OK = { present: /已从存储读回/, absent: /还没有审计过/, session: /这一次刚审完/, unreadable: /不是「没审计过」/, unknown: /这不是「没审计过」/ };
report({
  name: 'sd2-read-state',
  ok: !!READ_OK[readState] && READ_OK[readState].test(readText),
  detail: 'state=' + readState + ' | ' + readText.slice(0, 120),
});

/* ② 贴错 JSON */
/* render 会重写 innerHTML：每次都要重新取节点，拿旧引用设值是无效的。 */
const setTa = (v) => {
  const ta = document.querySelector('[data-in="export"]');
  if (!ta) return false;
  ta.value = v;
  ta.dispatchEvent(new Event('input', { bubbles: true }));
  return true;
};
report({ name: 'sd2-textarea-found', ok: !!document.querySelector('[data-in="export"]'), detail: 'textarea 必须存在' });
setTa('这不是 JSON');
click(document.querySelector('[data-act="audit"]'));
await window.__sleep(400);
report({
  name: 'sd2-bad-json-has-words',
  ok: attr('[data-sd2-json]', 'data-sd2-json') === 'bad'
    && /不是合法 JSON/.test(text('[data-sd2-json]'))
    && !document.querySelector('[data-sd2-level]'),
  detail: text('[data-sd2-json]').slice(0, 120) + ' | 旧结果块=' + !!document.querySelector('[data-sd2-level]'),
});

/* ③ 真审计：13 处密钥 */
const payload = {};
for (let i = 0; i < 13; i++) payload['k' + String(i)] = { api_key: 'value-number-' + String(i) };
setTa(JSON.stringify(payload));
click(document.querySelector('[data-act="audit"]'));
await window.__sleep(600);
const lvl = attr('[data-sd2-level]', 'data-sd2-level');
const lvlRow = text('[data-sd2-level]');
report({
  name: 'sd2-level-unexpected',
  ok: lvl === 'unexpected-secret',
  detail: 'level=' + lvl + ' | ' + lvlRow.slice(0, 120),
});
report({
  name: 'sd2-level-humanized',
  ok: lvl === 'unexpected-secret'
    && /含不该出现的明文密钥/.test(lvlRow)
    && lvlRow.indexOf('unexpected-secret') < 0,
  detail: lvlRow.slice(0, 140),
});
const hitRows = [...document.querySelectorAll('.sd2-sec')].map((s) => String(s.textContent)).join(' ');
report({
  name: 'sd2-hit-why-humanized',
  ok: /字段名像凭据/.test(hitRows)
    && !/cred_name|sk_prefix|bearer|long_opaque/.test(hitRows),
  detail: hitRows.slice(0, 200),
});
report({
  name: 'sd2-hit-hidden-disclosed',
  ok: attr('[data-sd2-hit-hidden]', 'data-sd2-hit-hidden') === '3'
    && /另有 3 处没显示/.test(text('[data-sd2-hit-hidden]')),
  detail: 'hidden=' + attr('[data-sd2-hit-hidden]', 'data-sd2-hit-hidden') + ' | ' + text('[data-sd2-hit-hidden]').slice(0, 120),
});

/* ④ 预期含密钥重审 */
/* 重审不用重贴：文本应已回填，这里先断一下再点。 */
report({
  name: 'sd2-rawtext-kept',
  ok: String(document.querySelector('[data-in="export"]')?.value || '').indexOf('api_key') >= 0,
  detail: 'textarea 回填长度=' + String(document.querySelector('[data-in="export"]')?.value || '').length,
});
click(document.querySelector('[data-act="audit-expect"]'));
await window.__sleep(600);
const lvl2 = attr('[data-sd2-level]', 'data-sd2-level');
const lvl2Row = text('[data-sd2-level]');
const advice2 = [...document.querySelectorAll('.sd2-note')].map((n) => String(n.textContent)).join(' ');
report({
  name: 'sd2-level-expect-secrets',
  ok: lvl2 === 'contains-secret' && /本该带/.test(lvl2Row) && lvl2Row.indexOf('contains-secret') < 0,
  detail: 'level=' + lvl2 + ' | ' + lvl2Row.slice(0, 120),
});
report({
  name: 'sd2-advice-differs',
  ok: /预期内/.test(advice2) && !/预期外/.test(advice2),
  detail: advice2.slice(0, 200),
});
report({
  name: 'sd2-bad-json-cleared',
  ok: !document.querySelector('[data-sd2-json]'),
  detail: '贴对一次之后，上一条「不是 JSON」必须消失：' + !!document.querySelector('[data-sd2-json]'),
});
report({ name: 'no-uncaught-errors', ok: errs.length === 0, detail: errs.length ? errs.join(' | ').slice(0, 200) : 'clean' });