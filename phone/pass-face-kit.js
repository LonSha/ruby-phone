/* ============================================================
 * phone/pass-face-kit.js — R29 边界线「第二遍」共用面（六出口 + 自检）
 * ------------------------------------------------------------
 * 边界线 18 包的共同形状（源自 2026-12-11 R29 note）：
 *   把「写了但界面上从来没人看一眼」的能力摆到玩家面前，六件事缺一不可：
 *     ① repair      待修读数归一（哪些源读得起来、哪些没跑起来）
 *     ② filter      按来源 / 关键词筛（认不出的来源点名，不当全选）
 *     ③ statistics  每源条数（0 也占一行）
 *     ④ browse      分页（页码越界夹回，总数与这一页分开报）
 *     ⑤ export      人读文本 + 机读 JSON，导出里写明当时筛选条件
 *     ⑥ receipt     三态回执：全过 / 有问题 / 根本没读起来，**三态不许塌**
 *
 * 本件只提供「形状」，不替任何包说它的内容 —— 每包自己的来源表、日志文案、
 *   判定规则仍写在自己的 `<slug>-face.js` 里，并可在 `spec.extraCheck` 追自己的负控制。
 *
 * 【四条纪律（所有继承本件的面都必须成立）】
 *   1. 「没读起来」绝不许说成「没有问题」：`present=false` / `problemCount:null`
 *      与真跑的 `problems:[]` 必须不同形；`receiptOf` 必须是 unreadable 而不是 clean。
 *   2. 问题条目一条都不许吞：`collectOf` 不做去重、不做截断（截断只在显示/导出层）。
 *   3. 数目从读数里的数值键累加，**不写死**每一项的检查数。
 *   4. 未知来源进 `rejected`，回落成「不筛」，不悄悄当全选。
 *
 * 全部纯函数：不算时间、不读 storage、不碰 DOM、不写盘。
 * ============================================================ */
import { numOrNull } from '../config/num-gate.js';

/**
 * 造一个「第二遍」面。
 *
 * @param {object} spec
 *   `id`        包号（只用于回执/导出抬头，不能为空）
 *   `title`     给玩家看的标题
 *   `sources`   `[{id,label,hint}]`，顺序即界面顺序
 *   `defaults`  `{source,keyword,page,size}`
 *   `limits`    `{keywordMax,exportRows}`
 *   `noun`      回执/导出里对这一组读数的人话叫法（默认「读数」）
 *   `extraCheck` `(face) => ({checks, problems})` 本包自己的负控制
 */
export function makePassFace(spec) {
  const cfg = spec && typeof spec === 'object' ? spec : {};
  const PKG_ID = String(cfg.id == null ? '' : cfg.id);
  const TITLE = String(cfg.title == null ? '第二遍' : cfg.title);
  const NOUN = String(cfg.noun == null ? '读数' : cfg.noun);
  const SOURCES = Object.freeze((Array.isArray(cfg.sources) ? cfg.sources : []).map((s) => Object.freeze({
    id: String(s && s.id != null ? s.id : ''),
    label: String(s && s.label != null ? s.label : (s && s.id) || ''),
    hint: String(s && s.hint != null ? s.hint : ''),
  })));
  const SRC_IDS = SOURCES.map((s) => s.id);
  const DEFAULTS = Object.freeze(Object.assign({ source: '', keyword: '', page: 1, size: 8 }, cfg.defaults || {}));
  const LIMITS = Object.freeze(Object.assign({ keywordMax: 40, exportRows: 200 }, cfg.limits || {}));
  const SELF_ID = PKG_ID;

  /** 从一份读数里累加「检查了几个东西」（按数值键累加，不写死键名）。 */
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

  /** 读数 → 待修清单。 */
  function collectOf(probes) {
    const sources = [];
    const byId = {};
    let checkedTotal = 0;
    let problemTotal = 0;
    const missing = [];
    for (const s of SOURCES) {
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
      pkg: SELF_ID,
      sources, byId,
      total: checkedTotal,
      presentCount: sources.filter((x) => x.present).length,
      problemCount: problemTotal,
      missing,
    };
  }

  /** 待修清单摊平成行（筛查 / 分页 / 导出共用一份形状）。 */
  function rowsOf(collected) {
    const out = [];
    if (!collected || !Array.isArray(collected.sources)) return out;
    for (const s of collected.sources) {
      if (!Array.isArray(s.problems)) continue;
      for (const p of s.problems) out.push(p);
    }
    return out;
  }

  /** 筛选：来源 / 关键词；未知来源进 rejected，不当全选。 */
  function filterOf(rows, query) {
    const q = query && typeof query === 'object' ? query : {};
    const rejected = [];
    let source = String(q.source == null ? '' : q.source);
    if (source && SRC_IDS.indexOf(source) < 0) {
      rejected.push({ field: 'source', value: source, why: '认不出这个来源' });
      source = '';
    }
    let keyword = String(q.keyword == null ? '' : q.keyword).trim();
    let truncated = false;
    if (keyword.length > LIMITS.keywordMax) {
      keyword = keyword.slice(0, LIMITS.keywordMax);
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

  /** 统计：每源条数（顺序固定，0 也出一行）。 */
  function groupOf(rows) {
    const list = Array.isArray(rows) ? rows : [];
    const count = {};
    for (const r of list) count[r.source] = (count[r.source] || 0) + 1;
    return {
      total: list.length,
      bySource: SOURCES.map((s) => ({ source: s.id, label: s.label, count: count[s.id] || 0 })),
    };
  }

  /** 分页：页码越界夹回 [1, pages]；总数与这一页分开给。 */
  function sliceOf(rows, page, size) {
    const list = Array.isArray(rows) ? rows : [];
    const total = list.length;
    const szN = numOrNull(size);
    const sz = (szN === null || szN <= 0) ? DEFAULTS.size : Math.max(1, Math.floor(szN));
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

  /** 回执：一行话 + 三态（unreadable / problems / clean），三态句子必须长得不一样。 */
  function receiptOf(collected) {
    const c = collected;
    if (!c || !Array.isArray(c.sources) || !c.presentCount) {
      return { state: 'unreadable', problems: null, checked: 0, line: TITLE + '：一份' + NOUN + '都没取到（不是「没有问题」，是没读起来）' };
    }
    if (c.problemCount > 0) {
      return {
        state: 'problems', problems: c.problemCount, checked: c.total,
        line: TITLE + '：发现问题 ' + c.problemCount + ' 条（检查项 ' + c.total + '，来源 ' + c.presentCount + '/' + c.sources.length + '）',
      };
    }
    return {
      state: 'clean', problems: 0, checked: c.total,
      line: TITLE + '：全部通过（检查项 ' + c.total + '，来源 ' + c.presentCount + '/' + c.sources.length + '）',
    };
  }

  /** 导出：当前筛选结果 + 每源统计 + 回执（人读文本 + 机读对象）。 */
  function exportOf(collected, query) {
    const c = collected;
    if (!c || !Array.isArray(c.sources)) {
      return { ok: false, text: '导出失败：没有' + NOUN + '（不是「没有问题」，是没读起来）。', json: null };
    }
    const q = query && typeof query === 'object' ? query : {};
    const filtered = filterOf(rowsOf(c), q);
    const rec = receiptOf(c);
    const g = groupOf(filtered.rows);
    const lines = [];
    lines.push(TITLE + '报告' + (SELF_ID ? '（' + SELF_ID + '）' : ''));
    lines.push('回执：' + rec.line);
    lines.push('筛选：来源=' + (filtered.query.source ? filtered.query.source : '全部') +
      ' · 关键词=' + (filtered.query.keyword ? filtered.query.keyword : '（无）') +
      (filtered.truncated ? '（关键词超长，已截断）' : ''));
    lines.push('');
    lines.push('一、各来源' + NOUN);
    for (const s of c.sources) {
      lines.push('  · ' + s.label + '：' + (s.present
        ? '检查项 ' + s.checked + ' · 问题 ' + s.problemCount
        : '没取到' + NOUN + '（这一路没跑起来）'));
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
      const cap = Math.min(filtered.rows.length, LIMITS.exportRows);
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
        pkg: SELF_ID,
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
   * 面自检：通用六条 + 本包 extraCheck。返回 `{ problems: string[], checks: number }`。
   */
  function selfCheck() {
    const problems = [];
    let checks = 0;
    const ok = (cond, msg) => { checks++; if (cond === false) problems.push(msg); };
    ok(SOURCES.length >= 1, '来源表至少一条');
    ok(SRC_IDS.every((id) => !!id), '来源 id 不能为空');
    /* 一 没读过 ≠ 没问题 */
    const c0 = collectOf(null);
    ok(c0.presentCount === 0 && c0.missing.length === SOURCES.length, '没有任何读数时必须全部报缺席');
    ok(receiptOf(c0).state === 'unreadable', '没读起来必须与「没有问题」不同形');
    const cleanProbes = {};
    for (const s of SOURCES) cleanProbes[s.id] = { problems: [], checked: 1 };
    const cClean = collectOf(cleanProbes);
    ok(cClean.presentCount === SOURCES.length && cClean.problemCount === 0, '全部跑通且无问题应为 presentCount=来源数 / problemCount=0');
    ok(receiptOf(cClean).state === 'clean', '全过必须是 clean 态');
    ok(cClean.total === SOURCES.length, '检查项数必须从读数里的数值键累加');
    /* 二 有问题就报，且一条都不吞 */
    const first = SOURCES[0].id;
    const last = SOURCES[SOURCES.length - 1].id;
    const badProbes = {};
    for (const s of SOURCES) badProbes[s.id] = { problems: [], checked: 1 };
    badProbes[first] = { problems: ['针问题甲', '乙'], checked: 2 };
    if (SOURCES.length > 1) badProbes[last] = null;
    const cBad = collectOf(badProbes);
    ok(cBad.problemCount === 2, '有问题必须逐条计；不许去重或吞');
    if (SOURCES.length > 1) ok(cBad.missing.indexOf(last) >= 0, '缺席源必须点名');
    ok(receiptOf(cBad).state === 'problems', '有问题必须是 problems 态');
    ok(rowsOf(cBad).length === 2 && rowsOf(cBad)[1].text === '乙', '摊平后条目顺序必须稳定');
    /* 三 未知来源进 rejected */
    const f1 = filterOf(rowsOf(cBad), { source: 'bogus' });
    ok(f1.rejected.length === 1 && f1.rows.length === 2, '未知来源要入 rejected 并回落成不筛');
    const f2 = filterOf(rowsOf(cBad), { keyword: '针问题甲' });
    ok(f2.rows.length === 1 && f2.rows[0].text === '针问题甲', '关键词筛选必须真筛');
    /* 四 分页夹回 */
    const s1 = sliceOf([1, 2, 3, 4], 99, 2);
    ok(s1.page === 2 && s1.pages === 2 && s1.hasNext === false && s1.items.length === 2, '页码越界必须夹回');
    const s2 = sliceOf([], 1, 8);
    ok(s2.total === 0 && s2.pages === 1 && s2.from === 0, '空集给 0 总数，不许编一页');
    /* 五 导出 */
    const ex = exportOf(cBad, { keyword: '针问题甲' });
    ok(ex.ok === true && ex.text.indexOf('问题') >= 0, '导出要有人读文本');
    ok(ex.text.indexOf('关键词=针问题甲') >= 0, '导出必须写明筛选条件');
    ok(exportOf(null, {}).ok === false, '没读数时导出必须 ok=false');
    /* 六 本包自己的负控制 */
    if (typeof cfg.extraCheck === 'function') {
      try {
        const extra = cfg.extraCheck(face) || {};
        const list = Array.isArray(extra.problems) ? extra.problems : [];
        checks += numOrNull(extra.checks) === null ? 0 : Math.max(0, Math.floor(numOrNull(extra.checks)));
        for (const p of list) problems.push(String(p));
      } catch (_e) { problems.push('extraCheck 抛了'); }
    }
    return { problems, checks };
  }

  const face = {
    PKG_ID, TITLE, NOUN, SOURCES, DEFAULTS, LIMITS,
    collectOf, rowsOf, filterOf, groupOf, sliceOf, receiptOf, exportOf, selfCheck,
  };
  return face;
}
