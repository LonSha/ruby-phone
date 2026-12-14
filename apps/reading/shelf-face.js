/* ============================================================
 * apps/reading/shelf-face.js — R29-RD1「阅读书架：年度两版 / 任务 / 专题夹 / 自检」
 * ------------------------------------------------------------
 * 计划原文（R29 边界线第 9 包 reading shelf）：
 *   annual / versions / tasks / dossier / receipt / export。
 *
 * 【本包治的真缝】apps/reading/reading-app.js 下 12 条公开方法全仓零调用，最贵的是
 *   两处「天天能跑、毫秒级、却没人看一眼」的契约自检：
 *     annualSelfCheck()        年度内核自检（两版 / 封面 / 目录 / 导出四出口）
 *     topicDossierSelfCheck()  专题夹内核自检（列 / 态 / 回源）
 *   另加：两版读数（annualTwoVersions / annualVersionsLine）、封面与目录与成稿
 *   （annualCover / annualToc / annualCompose）、任务与索引（currentFindTask /
 *   currentAnchorTask / indexBuildCount）、勾选守卫（dossierToggle）。
 *
 * 【本面六件事】同 phone/pass-face-kit.js：repair / filter / statistics / browse / export / receipt。
 * 诚实边界：插件不在场时如实进问题清单（不是「全过」）；本面不代写任何一章。
 * 全部纯函数：不算时间、不读 storage、不碰 DOM、不写盘。
 * ============================================================ */
import { makePassFace } from '../../phone/pass-face-kit.js';
const face = makePassFace({
  id: 'R29-RD1',
  title: '阅读 · 年度两版 / 任务 / 专题夹 / 自检',
  noun: '读数',
  sources: [
    { id: 'annual', label: '年度两版与四出口', hint: 'annualTwoVersions / annualVersionsLine / annualCover / annualToc / annualCompose' },
    { id: 'tasks', label: '查找与索引任务', hint: 'currentFindTask / currentAnchorTask / indexBuildCount' },
    { id: 'dossier', label: '专题夹勾选与自检', hint: 'dossierToggle / topicDossierSelfCheck' },
    { id: 'selfcheck', label: '年度内核自检', hint: 'annualSelfCheck' },
  ],
  defaults: { source: '', keyword: '', page: 1, size: 6 },
  limits: { keywordMax: 30, exportRows: 120 },
  extraCheck: (f) => {
    const problems = [];
    let checks = 0;
    const ok = (cond, msg) => { checks++; if (cond === false) problems.push(msg); };
    ok(f.SOURCES.length === 4, '本包来源表固定四条');
    ok(f.SOURCES.map((s) => s.id).join(',') === 'annual,tasks,dossier,selfcheck', '来源顺序固定');
    const r = f.filterOf([{ source: 'annual', sourceLabel: '年度两版与四出口', text: 'x' }], { source: 'annualX' });
    ok(r.rejected.length === 1 && r.rows.length === 1, '未知来源要报 rejected 且不当全选');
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
