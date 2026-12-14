/* ============================================================
 * scripts/browser-ledger.mjs — 浏览器层存量债账本的**纯函数**部分
 * ------------------------------------------------------------
 * 为什么把这几行从 `browser-gate-run.mjs` 里抽出来：
 *   `browser-gate-run.mjs` 是 CLI（顶层就 spawn/exit），`import` 它等于跑一次门，
 *   所以它的判据**只能靠文本正则去证**——`tests/system-v4100.test.mjs` 现在正是这么做的
 *   （`/expired/.test(code)`）。文本正则只能证明「有这行代码」，证不了
 *   「这行代码在什么输入下成立」。本文件抽出来的直接原因就是这个：
 *
 * 【抽出来之后立刻照出的真缺陷】原来的到期判定是
 *     expired = curVer === KB.expires_at && fails.length > 0
 *   而 `expires_at` 语义是「到了这个版本必须清账」。版本号**单调上升**，
 *   所以 `curVer === 4.110.0` 只在 4.110.0 那一版成立一次；
 *   到了 4.218.0（本次真跑），该表达式恒为 false ⇒ **到期机制永远不触发**。
 *   实测现场：账本 140 条全 open、到期版本写着 4.110.0、当前 4.218.0，
 *   而门照样打印「账本到期版本 4.110.0」并以 exit 0 收场 ——
 *   一条「写了但到不了」的判据，等于没有判据，比没有更坏（它让「挂着不修」看起来合规）。
 *
 * 口径（三档，与门里的三档退出码对齐）：
 *   · 未设期限（expires_at 缺失/空） → 不是到期。账本可以没期限，但门会在摘要里点名「(未设)」；
 *   · 当前版本 **早于** 到期版本 → 还没到期，正常；
 *   · 当前版本 **>=** 到期版本且本期仍有红点 → 到期，必须处置或显式续期；
 *   · 当前版本 >= 到期版本但本期**零红** → 不拦（存量已经自己清零了），只提示「账本可清空」。
 *     ← 这一档是「到期」与「清零」的区别：债还完了就不该再罚，但账本本身该重写，故只提示不阻断。
 * ============================================================ */

/** 版本号比较（只吃数字段，缺的按 0；非数字段按 0 —— 与 `4.218.0-rc1` 这类后缀兼容）。 */
export function verCmp(a, b) {
  const seg = (v) => String(v == null ? '' : v).split('.').map((x) => {
    const n = parseInt(x, 10);
    return Number.isFinite(n) ? n : 0;
  });
  const pa = seg(a);
  const pb = seg(b);
  const n = Math.max(pa.length, pb.length);
  for (let i = 0; i < n; i += 1) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d !== 0) return d > 0 ? 1 : -1;
  }
  return 0;
}

/**
 * 清账/续期时应写入的到期版本：下一个 minor（4.218.0 → 4.219.0）。
 * 为什么不再写死：旧生成器把 `expires_at` 固定成 `4.110.0`，而版本号单调上升，
 * 写死的期限一出生就已经过期（同一类「写了但到不了」的判据，和本模块开头治的那个缺陷同源）。
 * @param {string} curVer 当前版本串
 * @returns {string} 形如 `4.219.0`；输入不可解析时返回空串（不凭空造期限）
 */
export function nextExpiry(curVer) {
  const raw = String(curVer == null ? '' : curVer).trim();
  if (!/^\d+\.\d+/.test(raw)) return '';
  const maj = parseInt(raw.split('.')[0], 10) || 0;
  const min = parseInt(raw.split('.')[1], 10) || 0;
  return `${maj}.${min + 1}.0`;
}

/**
 * 账本是否「到期仍未清零」。
 * @param {{curVer?: string, expiresAt?: string, failCount?: number}} p
 * @returns {boolean} true ⇒ 门必须 exit 1 并点名
 */
export function ledgerExpired(p) {
  const { curVer, expiresAt, failCount } = p || {};
  const exp = String(expiresAt == null ? '' : expiresAt).trim();
  const cur = String(curVer == null ? '' : curVer).trim();
  const fails = Number(failCount) || 0;
  if (!exp || !cur) return false;       // 未设期限 / 版本未知 ⇒ 不能凭空判到期
  if (fails <= 0) return false;         // 本期零红 ⇒ 存量自行清零，不罚（只提示重写账本）
  return verCmp(cur, exp) >= 0;
}

/**
 * 「账本挂着但本期一条都没命中」——不是错误，但账本已经失去基线意义，
 * 摘要里必须说出来，否则「带着 140 条债在跑」会一直读成有债、实际零命中。
 * @param {{knownTotal?: number, knownHitCount?: number}} p
 */
export function ledgerZeroHit(p) {
  const { knownTotal, knownHitCount } = p || {};
  const total = Number(knownTotal) || 0;
  const hit = Number(knownHitCount) || 0;
  return total > 0 && hit === 0;
}
