/* ============================================================
 * apps/memory/second-pass-face.js — R29-MEM1「记忆第二遍：契约自检 · 待修清单」
 * ------------------------------------------------------------
 * 计划原文（R29 边界线第 1 包 `memory second pass`）：
 *   「the 34 dead methods in apps/memory/ grouped into browse, repair, export,
 *     statistics, filter and receipt paths.」
 *
 * 【本包治的真缝】`apps/memory/` 里有 34 个公开方法在全仓除声明行外**零出现**
 *   —— 写了、没崩、也从来没被谁调过一次。其中最贵的三条是**三份契约件的自检**：
 *     · `itemCustodySelfCheck()`   随身物品契约（借还卡五态 / 派发相 / 所有者与持有人分列）
 *     · `settingRewriteSelfCheck()` 设定改写契约（口径表穷尽性 / 确认闸 / 撤销三态）
 *     · `loreImportSelfCheck()`    设定资料导入契约（面状态 / 派发相 / 未判与没有）
 *   这三份自检是契约件的自证：它们每天都能跑、跑一次只花毫秒级、结果里
 *   `problems` 写清哪条不变式破了 —— 但界面上**没有任何地方看一眼**。
 *   于是「契约破了」这件事只有在写测试的人突然想起时才被发现。
 *
 * 【本面六件事（与计划原文逐项对齐）】
 *   ① `collectOf`   repair      —— 三份自检读数归一成待修清单（不认识的源如实标缺席）
 *   ② `filterOf`    filter      —— 按来源 / 关键词筛；认不出的来源**点名**，不当全选
 *   ③ `groupOf`     statistics  —— 每个来源的检查项数 / 问题数
 *   ④ `sliceOf`     browse      —— 一页的切片（总数与这一页分开报，页码越界夹回）
 *   ⑤ `exportOf`    export      —— 当前筛选结果的报告（人读文本 + 机读 JSON）
 *   ⑥ `receiptOf`   receipt     —— 一行回执：全过 / 有问题 / 根本没读起来（三态不塌）
 *
 * 【六条纪律】
 *   1. **「没读起来」不许说成「没有问题」**：某源缺席（读数不是数组）与
 *      「读了、problems 是空数组」必须不同形（`present` / `problemCount: null`）。
 *      塌成一格就是替一份没跑的自检发合格证。
 *   2. **问题条目一条都不许吞**：`collectOf` 不做去重、不做截断；截断只在显示层（`sliceOf`）。
 *   3. **数目自己算**：`checked` 从读数对象里的数值键累加，读不出就是 0，
 *      **不写死**「每源 8 项」这种会随契约件漂移的数。
 *   4. **未知来源进 `rejected`**：`source: 'bogus'` 不许悄悄当「全部」。
 *   5. **分页稳定且夹回**：`page` 越界夹到 [1, pages]，不返回空页假装没有数据。
 *   6. **导出如实说明筛选条件**：导出的报告里写着当时按什么筛的，
 *      否则两份不同条件下的导出看起来一样。
 *
 * 对外出口：`SP_SOURCES` / `SP_DEFAULTS` / `SP_LIMITS` / `collectOf` / `rowsOf` /
 *   `filterOf` / `groupOf` / `sliceOf` / `receiptOf` / `exportOf` / `selfCheck`。
 *   全部纯函数：不算时间、不读 storage、不碰 DOM、不写盘。
 *
 * 诚实边界：本面只读三份**契约件自检**的返回值，**不证明**运行时数据健康
 *   （那是「体检」页 `pkg.audit` 的事），也**不替代**任何一条测试。
 *   它证明的是「这三份自检真的会被跑、问题会被看见」。
 * ============================================================ */

/** 三份契约自检的来源表（顺序即界面顺序；label 是给玩家看的词，不是内部 id）。 */
import { numOrNull } from '../../config/num-gate.js';

/** 三份契约自检的来源表（顺序即界面顺序；label 是给玩家看的词，不是内部 id）。 */
export const SP_SOURCES = Object.freeze([
  Object.freeze({ id: 'custody', label: '随身物品契约', hint: '借还卡五态 / 派发相 / 所有者与持有人分列' }),
  Object.freeze({ id: 'settingRewrite', label: '设定改写契约', hint: '口径表穷尽性 / 确认闸 / 撤销三态' }),
  Object.freeze({ id: 'loreImport', label: '设定资料导入契约', hint: '面状态 / 派发相 / 未判与没有' }),
]);

/** 界面默认现场（只活在视图那一屏，不落盘）。 */
export const SP_DEFAULTS = Object.freeze({ source: '', keyword: '', page: 1, size: 8 });

/** 上限（导出条数截断只用来说明「显示截断」，不影响计数与统计）。 */
export const SP_LIMITS = Object.freeze({ size: 8, keywordMax: 40, exportRows: 200 });

const SRC_IDS = SP_SOURCES.map((s) => s.id);

/**
 * 从一份自检读数里累加「检查了几个东西」。
 *   读数对象各源键名不同（states/actions、factKinds/refKinds、states/outlets/stages），
 *   故按**数值键累加**，不写死键名 —— 契约件改键名时这里只会变成 0，不会静默读错一个别人的数。
 */
function numOf(obj) {
  let n = 0;
  if (obj && typeof obj === 'object') {
    for (const k of Object.keys(obj)) {
      if (k === 'problems') continue;
      if (typeof obj[k] === 'number' && Number.isFinite(obj[k])) n += obj[k];
    }
  }
  return n;
}

/**
 * 三份自检读数 → 待修清单。
 *
 * @param {object|null} probes 形如 { custody: {problems:[], ...}, settingRewrite: {...}, loreImport: {...} }
 * @returns {{sources:Array, byId:object, total:number, presentCount:number, problemCount:number, missing:string[]}}
 */
export function collectOf(probes) {
  const sources = [];
  const byId = {};
  let checkedTotal = 0;
  let problemTotal = 0;
  const missing = [];
  for (const s of SP_SOURCES) {
    const r = probes && typeof probes === 'object' ? probes[s.id] : null;
    const arr = r && Array.isArray(r.problems) ? r.problems : null;
    const present = Array.isArray(arr);
    if (!present) missing.push(s.id);
    const problems = present
      ? arr.map((t, i) => ({ source: s.id, sourceLabel: s.label, index: i + 1, text: String(t) }))
      : [];
    const row = {
      id: s.id, label: s.label, hint: s.hint,
      present,
      problems,
      problemCount: present ? problems.length : null,
      checked: present ? numOf(r) : 0,
    };
    sources.push(row);
    byId[s.id] = row;
    if (present) { checkedTotal += row.checked; problemTotal += problems.length; }
  }
  return {
    sources, byId,
    total: checkedTotal,
    presentCount: sources.filter((x) => x.present).length,
    problemCount: problemTotal,
    missing,
  };
}

/** 待修清单摊平成行（筛查 / 分页 / 导出共用一份形状）。 */
export function rowsOf(collected) {
  const out = [];
  if (!collected || !Array.isArray(collected.sources)) return out;
  for (const s of collected.sources) {
    if (!Array.isArray(s.problems)) continue;
    for (const p of s.problems) out.push(p);
  }
  return out;
}

/**
 * 筛选：来源 / 关键词。
 *   · 来源为空 = 不筛；认不出来的来源进 `rejected`，**不**当全选。
 *   · 关键词大小写不敏感、纯子串；超长截断并在 `truncated` 里说出来。
 */
export function filterOf(rows, query) {
  const q = query && typeof query === 'object' ? query : {};
  const rejected = [];
  let source = String(q.source == null ? '' : q.source);
  if (source && SRC_IDS.indexOf(source) < 0) {
    rejected.push({ field: 'source', value: source, why: '认不出这个契约来源' });
    source = '';
  }
  let keyword = String(q.keyword == null ? '' : q.keyword).trim();
  let truncated = false;
  if (keyword.length > SP_LIMITS.keywordMax) {
    keyword = keyword.slice(0, SP_LIMITS.keywordMax);
    truncated = true;
  }
  const kw = keyword.toLowerCase();
  const list = Array.isArray(rows) ? rows : [];
  const out = list.filter((r) => {
    if (source && r.source !== source) return false;
    if (kw) {
      const hay = (String(r.sourceLabel || '') + '\n' + String(r.text || '')).toLowerCase();
      if (hay.indexOf(kw) < 0) return false;
    }
    return true;
  });
  return { rows: out, rejected, truncated, query: { source, keyword } };
}

/** 统计：每源问题数 + 问题总条数（顺序固定，恒出三行，0 也出一行）。 */
export function groupOf(rows) {
  const list = Array.isArray(rows) ? rows : [];
  const count = {};
  for (const r of list) count[r.source] = (count[r.source] || 0) + 1;
  return {
    total: list.length,
    bySource: SP_SOURCES.map((s) => ({ source: s.id, label: s.label, count: count[s.id] || 0 })),
  };
}

/** 分页：页码越界夹回 [1, pages]；总数与这一页分开给。 */
export function sliceOf(rows, page, size) {
  const list = Array.isArray(rows) ? rows : [];
  const total = list.length;
  const szN = numOrNull(size);
  const sz = (szN === null || szN <= 0) ? SP_DEFAULTS.size : Math.max(1, Math.floor(szN));
  const pages = Math.max(1, Math.ceil(total / sz));
  const pN = numOrNull(page);
  let p = pN === null ? 1 : Math.floor(pN);
  if (p < 1) p = 1;
  if (p > pages) p = pages;
  const start = (p - 1) * sz;
  const items = list.slice(start, start + sz);
  return {
    page: p, pages, size: sz, total,
    items,
    hasPrev: p > 1,
    hasNext: p < pages,
    from: total ? start + 1 : 0,
    to: total ? start + items.length : 0,
  };
}

/**
 * 回执：一行话 + 三态。
 *   `unreadable`（没读起来）/ `problems`（有问题）/ `clean`（全过）。
 *   前三者的句子必须长得不一样 —— 把「没读起来」说成「没问题」是本面最想消灭的谎。
 */
export function receiptOf(collected) {
  const c = collected;
  if (!c || !c.sources || !c.presentCount) {
    return { state: 'unreadable', problems: null, checked: 0, line: '三份契约自检都没取到读数（不是「没有问题」，是没跑起来）' };
  }
  if (c.problemCount > 0) {
    return {
      state: 'problems', problems: c.problemCount, checked: c.total,
      line: '契约自检：发现问题 ' + c.problemCount + ' 条（检查项 ' + c.total + '，来源 ' + c.presentCount + '/' + c.sources.length + '）',
    };
  }
  return {
    state: 'clean', problems: 0, checked: c.total,
    line: '契约自检：三份契约全过（检查项 ' + c.total + '，来源 ' + c.presentCount + '/' + c.sources.length + '）',
  };
}

/** 导出：把「当前筛选结果 + 三源统计 + 回执」写成一份人读文本 + 机读对象。 */
export function exportOf(collected, query) {
  const c = collected;
  if (!c || !Array.isArray(c.sources)) {
    return { ok: false, text: '导出失败：没有自检读数（不是「没有问题」，是没读起来）。', json: null };
  }
  const q = query && typeof query === 'object' ? query : {};
  const filtered = filterOf(rowsOf(c), q);
  const rec = receiptOf(c);
  const g = groupOf(filtered.rows);
  const lines = [];
  lines.push('记忆第二遍 · 契约自检报告');
  lines.push('回执：' + rec.line);
  lines.push('筛选：来源=' + (filtered.query.source ? filtered.query.source : '全部') +
    ' · 关键词=' + (filtered.query.keyword ? filtered.query.keyword : '（无）') +
    (filtered.truncated ? '（关键词超长，已截断）' : ''));
  lines.push('');
  lines.push('一、三份契约读数');
  for (const s of c.sources) {
    lines.push('  · ' + s.label + '：' + (s.present
      ? '检查项 ' + s.checked + ' · 问题 ' + s.problemCount
      : '没取到读数（这份自检没跑起来）'));
  }
  lines.push('  合计：检查项 ' + c.total + ' · 问题 ' + c.problemCount);
  lines.push('');
  lines.push('二、筛选后分布（共 ' + g.total + ' 条）');
  for (const b of g.bySource) lines.push('  · ' + b.label + '：' + b.count + ' 条');
  lines.push('');
  lines.push('三、问题清单');
  if (!filtered.rows.length) {
    lines.push('  （筛选后 0 条' + (c.problemCount > 0 ? ' —— 有 ' + c.problemCount + ' 条问题，但被条件筛掉了' : '') + '）');
  } else {
    const cap = Math.min(filtered.rows.length, SP_LIMITS.exportRows);
    for (let i = 0; i < cap; i++) {
      const r = filtered.rows[i];
      lines.push('  ' + (i + 1) + '. [' + r.sourceLabel + ' #' + r.index + '] ' + r.text);
    }
    if (filtered.rows.length > cap) {
      lines.push('  ……共 ' + filtered.rows.length + ' 条，此处导出前 ' + cap + ' 条');
    }
  }
  if (filtered.rejected.length) {
    lines.push('');
    lines.push('四、被拒的筛选条件（没有当成全选）');
    for (const r of filtered.rejected) lines.push('  · ' + r.field + '=' + r.value + '：' + r.why);
  }
  return {
    ok: true,
    text: lines.join('\n'),
    json: {
      receipt: rec,
      totals: { checked: c.total, problems: c.problemCount, present: c.presentCount },
      sources: c.sources.map((s) => ({ id: s.id, label: s.label, present: s.present, checked: s.checked, problems: s.problemCount })),
      query: filtered.query,
      groups: g.bySource,
      rows: filtered.rows,
      rejected: filtered.rejected,
    },
  };
}

/**
 * 面自检（判据与负控制都用它；「面自己没有坏」才敢让门去信它的读数）。
 * 返回 `{ problems: string[], checks: number }`。
 */
export function selfCheck() {
  const problems = [];
  let checks = 0;
  const ok = (cond, msg) => { checks++; if (cond === false) problems.push(msg); };

  /* 一 三源齐全且顺序固定 */
  ok(SP_SOURCES.length === 3, '来源表必须恰好三份');
  const c0 = collectOf(null);
  ok(c0.presentCount === 0 && c0.missing.length === 3, '没有任何读数时必须三源全报缺席');
  ok(receiptOf(c0).state === 'unreadable', '没读起来必须与「没有问题」不同形');

  /* 二 空 problems（真跑了、真没找到问题）与缺席不同形 */
  const cleanProbes = {
    custody: { problems: [], states: 5, actions: 4 },
    settingRewrite: { problems: [] },
    loreImport: { problems: [], states: 4, outlets: 2, stages: 3 },
  };
  const cClean = collectOf(cleanProbes);
  ok(cClean.presentCount === 3 && cClean.problemCount === 0, '三源都跑且没问题应为 presentCount=3 / problemCount=0');
  ok(receiptOf(cClean).state === 'clean', '全过必须是 clean 态');
  ok(cClean.byId.loreImport.checked === 9, '检查项数必须从读数里的数值键累加');

  /* 三 有问题就报，且一条都不吞 */
  const badProbes = {
    custody: { problems: ['甲', '乙'], states: 5 },
    settingRewrite: { problems: [] },
    loreImport: null,
  };
  const cBad = collectOf(badProbes);
  ok(cBad.problemCount === 2, '有问题必须逐条计；不许去重或吞');
  ok(cBad.missing.indexOf('loreImport') >= 0, '缺席源必须点名');
  ok(receiptOf(cBad).state === 'problems', '有问题必须是 problems 态');
  ok(rowsOf(cBad).length === 2 && rowsOf(cBad)[1].text === '乙', '摊平后条目顺序必须稳定');

  /* 四 未知来源进 rejected（不许当全选） */
  const f1 = filterOf(rowsOf(cBad), { source: 'bogus' });
  ok(f1.rejected.length === 1 && f1.rows.length === 2, '未知来源要入 rejected 并回落成不筛');
  const f2 = filterOf(rowsOf(cBad), { keyword: '甲' });
  ok(f2.rows.length === 1 && f2.rows[0].text === '甲', '关键词筛选必须真筛');

  /* 五 分页夹回 */
  const s1 = sliceOf([1, 2, 3, 4], 99, 2);
  ok(s1.page === 2 && s1.pages === 2 && s1.hasNext === false && s1.items.length === 2, '页码越界必须夹回');
  const s2 = sliceOf([], 1, 8);
  ok(s2.total === 0 && s2.pages === 1 && s2.from === 0, '空集给 0 总数，不许编一页');

  /* 六 导出 */
  const ex = exportOf(cBad, { keyword: '甲' });
  ok(ex.ok === true && ex.text.indexOf('问题') >= 0, '导出要有人读文本');
  ok(ex.text.indexOf('关键词=甲') >= 0, '导出必须写明筛选条件');
  ok(exportOf(null, {}).ok === false, '没读数时导出必须 ok=false');

  return { problems, checks };
}
