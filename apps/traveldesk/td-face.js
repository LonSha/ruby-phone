/* ============================================================
 * apps/traveldesk/td-face.js — R29-TD1「旅行：网约车行程（创建/推进/偏航告警/行程提示词）」
 * ------------------------------------------------------------
 * 【本包治的真缝】apps/traveldesk/didi-mobility-ride-hailing-system.js 下 4 条公开方法
 *   全仓零调用：createTrip / advanceTripStep / triggerDeviationAlert / formatTripPrompt。
 *   「接驾 1200m / 上车后 5400m / 快到了 800m / 完成」四态与「偏航就开安全录音」
 *   这句子话天天写在代码里，却从没上过屏。
 *
 * 【探针只走用完即弃的临时行程】四源探针都 new 一个临时 DiDiMobilityRideHailingSystem，
 *   真行程一字不动；真写口只改本轮内存里的那一条。
 * ============================================================ */
import { makePassFace } from '../../phone/pass-face-kit.js';
const face = makePassFace({
  id: 'R29-TD1',
  title: '旅行 · 网约车行程（创建 / 推进 / 偏航 / 提示词）',
  noun: '读数',
  sources: [
    { id: 'create', label: '创建行程', hint: 'createTrip' },
    { id: 'advance', label: '推进一步', hint: 'advanceTripStep' },
    { id: 'deviate', label: '偏航告警', hint: 'triggerDeviationAlert' },
    { id: 'prompt', label: '行程提示词', hint: 'formatTripPrompt' },
  ],
  defaults: { source: '', keyword: '', page: 1, size: 6 },
  limits: { keywordMax: 30, exportRows: 120 },
  extraCheck: (f) => {
    const problems = [];
    let checks = 0;
    const ok = (cond, msg) => { checks++; if (cond === false) problems.push(msg); };
    ok(f.SOURCES.length === 4, '本包来源表固定四条');
    ok(f.SOURCES.map((s) => s.id).join(',') === 'create,advance,deviate,prompt', '来源顺序固定');
    const r = f.filterOf([{ source: 'deviate', sourceLabel: '偏航告警', text: '偏航没告警' }], { source: 'deviateX' });
    ok(r.rejected.length === 1 && r.rows.length === 1, '未知来源要报 rejected 且不当全选');
    const ex = f.exportOf(f.collectOf({ create: { problems: [], checked: 2 } }), {});
    ok(ex.ok === true && ex.json.totals.present === 1, '只有一源读起来时导出要如实说 1/4');
    return { checks, problems };
  },
});
export const TD_SOURCES = face.SOURCES;
export const TD_DEFAULTS = face.DEFAULTS;
export const TD_LIMITS = face.LIMITS;
export const collectOf = face.collectOf;
export const rowsOf = face.rowsOf;
export const filterOf = face.filterOf;
export const groupOf = face.groupOf;
export const sliceOf = face.sliceOf;
export const receiptOf = face.receiptOf;
export const exportOf = face.exportOf;
export function selfCheck() {
  const r = face.selfCheck();
  if (TD_SOURCES.length < 1) r.problems.push('来源表为空');
  if (TD_LIMITS.exportRows < 1) r.problems.push('导出上限不合法');
  return r;
}
