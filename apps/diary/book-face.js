/* ============================================================
 * apps/diary/book-face.js — R29-DT1「日记书：逐篇样式 / 离线隐藏 / 配图补齐」
 * ------------------------------------------------------------
 * 计划原文（R29 边界线第 17 包日记书的部分）：entry / tag / search / mood / receipt / export。
 *
 * 【本包治的真缝】apps/diary/diary-data.js 里五条逐篇能力全仓除声明行外零出现：
 *     getPageLineHeight / setPageLineHeight  逐篇行距（全局行距的已知可用，逐篇的没人用）
 *     getPageBg / setPageBg                  逐篇页底图（同上）
 *     setEntryOfflineHidden                  离线隐藏（写了、能写、没入口）
 *     generateEntryPhotos                    配图补齐（串行补齐未完成配图，没入口）
 *   也就是说：数据层已经能把「这一篇单独改行距 / 换底图 / 从离线包里藏起来 /
 *   补齐卡住的配图」都做出来，但界面上一个入口都没有。
 *
 * 【本面六件事】
 *   ① collectOf  repair     四条来源读数归一（读不出 / 写坏了 / 卡在生成中都点名）
 *   ② filterOf   filter     按来源 / 关键词筛；认不出的来源进 rejected
 *   ③ groupOf    statistics 每源条数（0 也占一行）
 *   ④ sliceOf    browse     分页越界夹回
 *   ⑤ exportOf   export     人读文本 + 机读 JSON，写明筛选条件
 *   ⑥ receiptOf  receipt    三态：全过 / 有问题 / 没读起来
 *
 * 全部纯函数：不算时间、不读 storage、不碰 DOM、不写盘。
 * 诚实边界：只读 DiaryData 的现存字段，不替任何一篇编内容、不替配图生成兜底。
 * ============================================================ */
import { makePassFace } from '../../phone/pass-face-kit.js';

const face = makePassFace({
  id: 'R29-DT1',
  title: '日记书 · 逐篇样式 / 离线隐藏 / 配图补齐',
  noun: '逐篇读数',
  sources: [
    { id: 'pageLine', label: '逐篇行距', hint: 'getPageLineHeight / setPageLineHeight（覆盖全局行距）' },
    { id: 'pageBg', label: '逐篇页底图', hint: 'getPageBg / setPageBg（无图回落全局底图）' },
    { id: 'offlineHide', label: '离线隐藏', hint: 'setEntryOfflineHidden（离线包里不出现）' },
    { id: 'entryPhotos', label: '配图补齐', hint: 'generateEntryPhotos（串行补齐未完成配图）' },
  ],
  defaults: { source: '', keyword: '', page: 1, size: 6 },
  limits: { keywordMax: 30, exportRows: 120 },
  extraCheck: (f) => {
    const problems = [];
    let checks = 0;
    const ok = (cond, msg) => { checks++; if (cond === false) problems.push(msg); };
    ok(f.SOURCES.length === 4, '本包来源表固定四条');
    ok(f.SOURCES.map((s) => s.id).join(',') === 'pageLine,pageBg,offlineHide,entryPhotos', '来源顺序固定');
    const r = f.filterOf([{ source: 'pageLine', sourceLabel: '逐篇行距', text: 'x' }], { source: 'pageLineX' });
    ok(r.rejected.length === 1 && r.rows.length === 1, '未知来源要报 rejected 且不当全选');
    return { checks, problems };
  },
});

export const DB_SOURCES = face.SOURCES;
export const DB_DEFAULTS = face.DEFAULTS;
export const DB_LIMITS = face.LIMITS;
export const collectOf = face.collectOf;
export const rowsOf = face.rowsOf;
export const filterOf = face.filterOf;
export const groupOf = face.groupOf;
export const sliceOf = face.sliceOf;
export const receiptOf = face.receiptOf;
export const exportOf = face.exportOf;
export function selfCheck() {
  const r = face.selfCheck();
  if (DB_SOURCES.length < 1) r.problems.push('来源表为空');
  if (DB_LIMITS.exportRows < 1) r.problems.push('导出上限不合法');
  return r;
}
