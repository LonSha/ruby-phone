/* ============================================================
 * apps/stickerdesk/sd-face.js — R29-SD1「表情包册：分类收/改名/解散/移动」
 * ------------------------------------------------------------
 * 【本包治的真缝】apps/stickerdesk/ 下 4 条公开方法全仓零调用：
 *   StickerdeskApp.intakeCategories / doRename / doDissolve / doMove。
 *   分类守门的三条真话（不在册不许改名、分类里还压着表情不许解散、目标分类不在册不许移）
 *   天天在数据层跑，却从未上过屏。
 *
 * 【探针只走用完即弃的临时案头】四源探针都 new 一个带 stub storage 的 StickerdeskApp，
 *   真册与真分类一字不动；真写盘全在卡片按钮上（收分类 / 改名 / 解散 / 移动）。
 * 全部纯函数：不算时间、不读 storage、不碰 DOM、不写盘。
 * ============================================================ */
import { makePassFace } from '../../phone/pass-face-kit.js';
const face = makePassFace({
  id: 'R29-SD1',
  title: '表情包册 · 分类收 / 改名 / 解散 / 移动',
  noun: '读数',
  sources: [
    { id: 'intake', label: '分类收文本', hint: 'intakeCategories' },
    { id: 'rename', label: '分类改名', hint: 'doRename' },
    { id: 'dissolve', label: '解散分类', hint: 'doDissolve' },
    { id: 'move', label: '移动表情', hint: 'doMove' },
  ],
  defaults: { source: '', keyword: '', page: 1, size: 6 },
  limits: { keywordMax: 30, exportRows: 120 },
  extraCheck: (f) => {
    const problems = [];
    let checks = 0;
    const ok = (cond, msg) => { checks++; if (cond === false) problems.push(msg); };
    ok(f.SOURCES.length === 4, '本包来源表固定四条');
    ok(f.SOURCES.map((s) => s.id).join(',') === 'intake,rename,dissolve,move', '来源顺序固定');
    const r = f.filterOf([{ source: 'rename', sourceLabel: '分类改名', text: '改名没落' }], { source: 'renameX' });
    ok(r.rejected.length === 1 && r.rows.length === 1, '未知来源要报 rejected 且不当全选');
    const ex = f.exportOf(f.collectOf({ rename: { problems: [], checked: 2 } }), {});
    ok(ex.ok === true && ex.json.totals.present === 1, '只有一源读起来时导出要如实说 1/4');
    return { checks, problems };
  },
});
export const SD_SOURCES = face.SOURCES;
export const SD_DEFAULTS = face.DEFAULTS;
export const SD_LIMITS = face.LIMITS;
export const collectOf = face.collectOf;
export const rowsOf = face.rowsOf;
export const filterOf = face.filterOf;
export const groupOf = face.groupOf;
export const sliceOf = face.sliceOf;
export const receiptOf = face.receiptOf;
export const exportOf = face.exportOf;
export function selfCheck() {
  const r = face.selfCheck();
  if (SD_SOURCES.length < 1) r.problems.push('来源表为空');
  if (SD_LIMITS.exportRows < 1) r.problems.push('导出上限不合法');
  return r;
}
