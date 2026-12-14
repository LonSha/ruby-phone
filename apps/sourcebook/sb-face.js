/* ============================================================
 * apps/sourcebook/sb-face.js — R29-SB1「时光胶囊：跨度/口吻/分因人话 + 封存计数」
 * ------------------------------------------------------------
 * 【本包治的真缝】apps/sourcebook/ 下 4 条公开方法全仓零调用：
 *   SourcebookApp.spanLabelOf / toneLabelOf / guardLabelOf / capsuleCount。
 *   视图那条注释写着「键面人话（视图不手写键面）」，而这三条键面人话的公开口
 *   却从未上过屏；「架上有几封」也从来没一个直接读数。
 *
 * 【本包四源全是只读】跨度/口吻/分因三张表是人话表，封存计数是现状读数 ——
 *   本包不写入、不删信、不碰存储（写盘仍只在原有书架/策略面板上）。
 * ============================================================ */
import { makePassFace } from '../../phone/pass-face-kit.js';
const face = makePassFace({
  id: 'R29-SB1',
  title: '时光胶囊 · 跨度 / 口吻 / 分因 / 封存计数',
  noun: '读数',
  sources: [
    { id: 'span', label: '跨度人话', hint: 'spanLabelOf' },
    { id: 'tone', label: '口吻人话', hint: 'toneLabelOf' },
    { id: 'guard', label: '分因人话', hint: 'guardLabelOf' },
    { id: 'capsule', label: '封存计数', hint: 'capsuleCount' },
  ],
  defaults: { source: '', keyword: '', page: 1, size: 6 },
  limits: { keywordMax: 30, exportRows: 120 },
  extraCheck: (f) => {
    const problems = [];
    let checks = 0;
    const ok = (cond, msg) => { checks++; if (cond === false) problems.push(msg); };
    ok(f.SOURCES.length === 4, '本包来源表固定四条');
    ok(f.SOURCES.map((s) => s.id).join(',') === 'span,tone,guard,capsule', '来源顺序固定');
    const r = f.filterOf([{ source: 'guard', sourceLabel: '分因人话', text: '分因没出人话' }], { source: 'guardX' });
    ok(r.rejected.length === 1 && r.rows.length === 1, '未知来源要报 rejected 且不当全选');
    const ex = f.exportOf(f.collectOf({ span: { problems: [], checked: 2 } }), {});
    ok(ex.ok === true && ex.json.totals.present === 1, '只有一源读起来时导出要如实说 1/4');
    return { checks, problems };
  },
});
export const SB_SOURCES = face.SOURCES;
export const SB_DEFAULTS = face.DEFAULTS;
export const SB_LIMITS = face.LIMITS;
export const collectOf = face.collectOf;
export const rowsOf = face.rowsOf;
export const filterOf = face.filterOf;
export const groupOf = face.groupOf;
export const sliceOf = face.sliceOf;
export const receiptOf = face.receiptOf;
export const exportOf = face.exportOf;
export function selfCheck() {
  const r = face.selfCheck();
  if (SB_SOURCES.length < 1) r.problems.push('来源表为空');
  if (SB_LIMITS.exportRows < 1) r.problems.push('导出上限不合法');
  return r;
}
