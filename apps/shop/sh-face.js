/* ============================================================
 * apps/shop/sh-face.js — R29-SH1「商城：外卖履约（建单 / 推进 / 配送提示词 / 预设分类）」
 * ------------------------------------------------------------
 * 【本包治的真缝】apps/shop/on-demand-delivery-takeout-ecosystem.js 下 3 条公开方法全仓零调用：
 *   createOrder / advanceDeliveryStep / formatDeliveryPrompt；
 *   另加 ShopApp.presetCategories（预设分类一直只有数据层常量，从未上屏）。
 *   「商家备餐 28 分 → 骑手接单 20 分 → 路上 8 分 → 已送达 0」这句四态没人看过。
 *
 * 【探针只走用完即弃的临时履约器】四源探针各 new 一个临时 OnDemandDeliveryTakeoutEcosystem，
 *   真履约器一字不动；真写口只改本轮内存里的那几单（不落盘）。
 * ============================================================ */
import { makePassFace } from '../../phone/pass-face-kit.js';
const face = makePassFace({
  id: 'R29-SH1',
  title: '商城 · 外卖履约（建单 / 推进 / 配送提示词 / 预设分类）',
  noun: '读数',
  sources: [
    { id: 'order', label: '建单', hint: 'createOrder' },
    { id: 'advance', label: '推进一步', hint: 'advanceDeliveryStep' },
    { id: 'prompt', label: '配送提示词', hint: 'formatDeliveryPrompt' },
    { id: 'preset', label: '预设分类', hint: 'presetCategories' },
  ],
  defaults: { source: '', keyword: '', page: 1, size: 6 },
  limits: { keywordMax: 30, exportRows: 120 },
  extraCheck: (f) => {
    const problems = [];
    let checks = 0;
    const ok = (cond, msg) => { checks++; if (cond === false) problems.push(msg); };
    ok(f.SOURCES.length === 4, '本包来源表固定四条');
    ok(f.SOURCES.map((s) => s.id).join(',') === 'order,advance,prompt,preset', '来源顺序固定');
    const r = f.filterOf([{ source: 'preset', sourceLabel: '预设分类', text: '预设分类是空的' }], { source: 'presetX' });
    ok(r.rejected.length === 1 && r.rows.length === 1, '未知来源要报 rejected 且不当全选');
    const ex = f.exportOf(f.collectOf({ order: { problems: [], checked: 2 } }), {});
    ok(ex.ok === true && ex.json.totals.present === 1, '只有一源读起来时导出要如实说 1/4');
    return { checks, problems };
  },
});
export const SH_SOURCES = face.SOURCES;
export const SH_DEFAULTS = face.DEFAULTS;
export const SH_LIMITS = face.LIMITS;
export const collectOf = face.collectOf;
export const rowsOf = face.rowsOf;
export const filterOf = face.filterOf;
export const groupOf = face.groupOf;
export const sliceOf = face.sliceOf;
export const receiptOf = face.receiptOf;
export const exportOf = face.exportOf;
export function selfCheck() {
  const r = face.selfCheck();
  if (SH_SOURCES.length < 1) r.problems.push('来源表为空');
  if (SH_LIMITS.exportRows < 1) r.problems.push('导出上限不合法');
  return r;
}
