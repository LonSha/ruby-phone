/* ============================================================
 * config/pp-face.js — R29-PP1「分身空间：建空间 / 切空间 / 紧急伪装 / 空间可见性」
 * ------------------------------------------------------------
 * 【本包治的真缝】config/parallel-persona-spaces.js 下 4 条公开方法全仓零调用：
 *   createPersonaSpace / unlockAndSwitchSpace / triggerCamouflagePanic / isAppVisibleInCurrentSpace。
 *   「输错 PIN 回 INVALID_PIN」「紧急伪装立刻退回主空间」这句子话从没上过屏。
 *
 * 【不新增 App】本包挂在已有的「设置 · 安全与隐私」面板（apps/settings/security-panel.js）上，
 *   与 R29-SE1 同一宿主，卡片接在安全体检卡与沙盒读数卡之后。
 *
 * 【探针只走用完即弃的临时实例】四源探针各 new 一个临时 ParallelPersonaSpaces，真实例一字不动。
 * ============================================================ */
import { makePassFace } from '../phone/pass-face-kit.js';
const face = makePassFace({
  id: 'R29-PP1',
  title: '分身空间 · 建空间 / 切空间 / 紧急伪装 / 空间可见性',
  noun: '读数',
  sources: [
    { id: 'space', label: '建分身空间', hint: 'createPersonaSpace' },
    { id: 'unlock', label: 'PIN 切空间', hint: 'unlockAndSwitchSpace' },
    { id: 'panic', label: '紧急伪装', hint: 'triggerCamouflagePanic' },
    { id: 'visible', label: '空间可见性', hint: 'isAppVisibleInCurrentSpace' },
  ],
  defaults: { source: '', keyword: '', page: 1, size: 6 },
  limits: { keywordMax: 30, exportRows: 120 },
  extraCheck: (f) => {
    const problems = [];
    let checks = 0;
    const ok = (cond, msg) => { checks++; if (cond === false) problems.push(msg); };
    ok(f.SOURCES.length === 4, '本包来源表固定四条');
    ok(f.SOURCES.map((s) => s.id).join(',') === 'space,unlock,panic,visible', '来源顺序固定');
    const r = f.filterOf([{ source: 'panic', sourceLabel: '紧急伪装', text: '紧急伪装没退回主空间' }], { source: 'panicX' });
    ok(r.rejected.length === 1 && r.rows.length === 1, '未知来源要报 rejected 且不当全选');
    const ex = f.exportOf(f.collectOf({ space: { problems: [], checked: 2 } }), {});
    ok(ex.ok === true && ex.json.totals.present === 1, '只有一源读起来时导出要如实说 1/4');
    return { checks, problems };
  },
});
export const PP_SOURCES = face.SOURCES;
export const PP_DEFAULTS = face.DEFAULTS;
export const PP_LIMITS = face.LIMITS;
export const collectOf = face.collectOf;
export const rowsOf = face.rowsOf;
export const filterOf = face.filterOf;
export const groupOf = face.groupOf;
export const sliceOf = face.sliceOf;
export const receiptOf = face.receiptOf;
export const exportOf = face.exportOf;
export function selfCheck() {
  const r = face.selfCheck();
  if (PP_SOURCES.length < 1) r.problems.push('来源表为空');
  if (PP_LIMITS.exportRows < 1) r.problems.push('导出上限不合法');
  return r;
}
