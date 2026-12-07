/* ============================================================
 * _probe-voice.scen.js — R27-O3 取证探针（`_` 前缀：不进静态门）
 * ------------------------------------------------------------
 * ① 相册 →「声音」入口进得去，页末有「音频取证」段；
 * ② 默认（宿主没挂声道）→ state=empty、verdict=unknown，写清「空 ≠ 没伪造」；
 * ③ 挂一段伪造音频 → 点「重开」重渲染 → verdict=forged，命中瑕疵 3 条 + 戳穿指令；
 * ④ 挂一段自然音频 → verdict=clean，且不出现伪造警报。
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
window.dispatchEvent(new CustomEvent('phone:openApp', { detail: { appId: 'album' } }));
await waitFor(() => document.getElementById('album-voice-entry'), { timeoutMs: 15000 });
/* 相册首屏会重建几次：早取到的入口节点可能已被替换（detached），点它什么也不会发生。
 * 所以等渲染稳定后再**重新取一次**节点 —— 这一步是探针自己的功课，不是产品缺陷。 */
await window.__sleep(1400);
const entryBtn = document.getElementById('album-voice-entry');
report({ name: 'voice-entry-attached', ok: !!entryBtn && entryBtn.offsetParent !== null, detail: entryBtn ? entryBtn.className : 'NULL' });
click(entryBtn);
await waitFor(() => document.querySelector('[data-forensic-state]'), { timeoutMs: 12000 });
await window.__sleep(400);

const read = () => {
  const box = document.querySelector('[data-forensic-state]');
  if (!box) return null;
  return {
    state: box.getAttribute('data-forensic-state'),
    verdict: box.getAttribute('data-forensic-verdict'),
    text: String(box.textContent || ''),
    rows: box.querySelectorAll('.av-fr').length,
    arts: box.querySelectorAll('.av-dirty-list li').length,
  };
};
const d0 = read();
report({
  name: 'voice-block-present',
  ok: !!d0 && d0.rows >= 1,
  detail: d0 ? ('state=' + d0.state + ' verdict=' + d0.verdict + ' rows=' + d0.rows) : 'NO [data-forensic-state]',
});
report({
  name: 'voice-default-empty',
  ok: !!d0 && d0.state === 'empty' && d0.verdict === 'unknown' && /空 ≠ 没伪造/.test(d0.text),
  detail: d0 ? d0.text.trim().slice(0, 110) : 'NULL',
});

/* ③ 伪造片段 */
window.VirtualPhone.audio = {
  detectorState: { verifiedVoicePrints: {}, audioAuditLogs: [], forgedDirectives: [] },
  clip: { clipId: 'probe_forged', callerName: '阿澈', durationSec: 12, frequencyJitter: 0.001, phaseDiscontinuity: 0.9, spectralArtifactNoise: 0.9 },
};
click(document.getElementById('av-restart'));
await window.__sleep(700);
const d1 = read();
report({
  name: 'voice-forged-detected',
  ok: !!d1 && d1.verdict === 'forged' && d1.arts === 3 && /伪造/.test(d1.text),
  detail: d1 ? ('verdict=' + d1.verdict + ' artefacts=' + d1.arts + ' | ' + d1.text.trim().slice(0, 100)) : 'NULL',
});

/* ④ 自然片段 */
window.VirtualPhone.audio = {
  detectorState: { verifiedVoicePrints: {}, audioAuditLogs: [], forgedDirectives: [] },
  clip: { clipId: 'probe_clean', callerName: '阿澈', durationSec: 9 },
};
click(document.getElementById('av-restart'));
await window.__sleep(700);
const d2 = read();
report({
  name: 'voice-clean-not-accused',
  ok: !!d2 && d2.verdict === 'clean' && d2.arts === 0 && !/【手机安全警报/.test(d2.text),
  detail: d2 ? ('verdict=' + d2.verdict + ' artefacts=' + d2.arts) : 'NULL',
});
report({ name: 'voice-no-console-error', ok: errs.length === 0, detail: errs.length ? errs.slice(0, 3).join(' | ') : '无未捕获错误' });