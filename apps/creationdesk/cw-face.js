/* ============================================================
 * apps/creationdesk/cw-face.js — R29-CW1「创作工作台：取稿 / 编辑缓冲 / 试写 / 取材板」
 * ------------------------------------------------------------
 * 计划原文（R29 边界线第 10 包 creationdesk drafts）：
 *   drafts / edit buffer / recovery / board / receipt / export。
 *
 * 【本包治的真缝】apps/creationdesk/ 下 11 条公开方法全仓零调用，最贵的是
 *   「半成品不丢」这条链上的三件：saveEditBuffer / decideRecovery 后的 applyRecovery /
 *   settleSave —— 「保存失败必须留着文字」的契约天天能跑，界面上却从未看一眼。
 *   另加：年度取稿素材（annualDraftMaterial）、试写去向表（hyDecisionIds）、
 *   取材板标签表（boardHeldBucketIds / boardPickHeldIds / boardStateHint / boardLimits /
 *   CreationdeskBoard.facetIds）。
 *
 * 【本面只读不写】三个只读探针：saveEditBuffer('') 走「空缓冲不写盘」的守卫，
 *   applyRecovery('keep-editing') 是默认不动，settleSave(null) 是「回执读不出 ⇒ 宁可留着文字」。
 *   真正写盘只在卡片按钮（setNote）上。
 * 全部纯函数：不算时间、不读 storage、不碰 DOM、不写盘。
 * ============================================================ */
import { makePassFace } from '../../phone/pass-face-kit.js';
const face = makePassFace({
  id: 'R29-CW1',
  title: '创作工作台 · 取稿 / 编辑缓冲 / 试写 / 取材板',
  noun: '读数',
  sources: [
    { id: 'annual', label: '年度取稿素材', hint: 'annualDraftMaterial' },
    { id: 'buffer', label: '编辑缓冲与恢复', hint: 'saveEditBuffer / applyRecovery / settleSave' },
    { id: 'hy', label: '试写去向表', hint: 'hyDecisionIds' },
    { id: 'board', label: '取材板标签表', hint: 'boardHeldBucketIds / boardPickHeldIds / boardStateHint / boardLimits / facetIds' },
  ],
  defaults: { source: '', keyword: '', page: 1, size: 6 },
  limits: { keywordMax: 30, exportRows: 120 },
  extraCheck: (f) => {
    const problems = [];
    let checks = 0;
    const ok = (cond, msg) => { checks++; if (cond === false) problems.push(msg); };
    ok(f.SOURCES.length === 4, '本包来源表固定四条');
    ok(f.SOURCES.map((s) => s.id).join(',') === 'annual,buffer,hy,board', '来源顺序固定');
    const r = f.filterOf([{ source: 'buffer', sourceLabel: '编辑缓冲与恢复', text: 'x' }], { source: 'bufferX' });
    ok(r.rejected.length === 1 && r.rows.length === 1, '未知来源要报 rejected 且不当全选');
    return { checks, problems };
  },
});
export const CW_SOURCES = face.SOURCES;
export const CW_DEFAULTS = face.DEFAULTS;
export const CW_LIMITS = face.LIMITS;
export const collectOf = face.collectOf;
export const rowsOf = face.rowsOf;
export const filterOf = face.filterOf;
export const groupOf = face.groupOf;
export const sliceOf = face.sliceOf;
export const receiptOf = face.receiptOf;
export const exportOf = face.exportOf;
export function selfCheck() {
  const r = face.selfCheck();
  if (CW_SOURCES.length < 1) r.problems.push('来源表为空');
  if (CW_LIMITS.exportRows < 1) r.problems.push('导出上限不合法');
  return r;
}
