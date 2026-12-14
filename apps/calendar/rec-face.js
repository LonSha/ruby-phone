/* ============================================================
 * apps/calendar/rec-face.js — R29-CD1「日历：周期 / 交接 / 空档 / 承诺」
 * ------------------------------------------------------------
 * 计划原文（R29 边界线第 5 包 calendar recurrence）：
 *   repeat rules / exceptions / reminder / conflict / receipt / export。
 *
 * 【本包治的真缝】apps/calendar/ 下 13 条公开方法全仓除声明行外零调用，其中最贵的是两份自检：
 *     recurrenceContractSelfCheck()   周期契约（每周/每月重复与单次例外）
 *     voteHandoffSelfCheck()          群投票→日历交接契约
 *   两份自检每天能跑、毫秒级、problems 里写清哪条不变式破了 —— 界面上却从未看一眼。
 *   另外 isWeeklyMonthly / commonSlots / commitmentSummary / voteHandoffStateIds 等读数也没入口。
 *
 * 【本面六件事】
 *   ① collectOf  repair      四条来源读数归一（自检问题一条不吞）
 *   ② filterOf   filter      按来源 / 关键词筛；认不出的来源进 rejected
 *   ③ groupOf    statistics  每源条数（0 也占一行）
 *   ④ sliceOf    browse      分页越界夹回
 *   ⑤ exportOf   export      人读文本 + 机读 JSON，写明筛选条件
 *   ⑥ receiptOf  receipt     三态：全过 / 有问题 / 没读起来
 *
 * 全部纯函数：不算时间、不读 storage、不碰 DOM、不写盘。
 * 诚实边界：本面只读四路签与读数，不替任何一条日程编内容。
 * ============================================================ */
import { makePassFace } from '../../phone/pass-face-kit.js';

const face = makePassFace({
  id: 'R29-CD1',
  title: '日历 · 周期 / 交接 / 空档 / 承诺',
  noun: '读数',
  sources: [
    { id: 'recurrence', label: '周期契约自检', hint: 'recurrenceContractSelfCheck（重复与例外）' },
    { id: 'handoff', label: '投票交接自检', hint: 'voteHandoffSelfCheck（四态与两键读写）' },
    { id: 'slots', label: '重复与空档', hint: 'isWeeklyMonthly / commonSlots（未知 ≠ 空闲）' },
    { id: 'commitments', label: '承诺流程', hint: 'commitmentSummary / commitmentPlaybook' },
  ],
  defaults: { source: '', keyword: '', page: 1, size: 6 },
  limits: { keywordMax: 30, exportRows: 120 },
  extraCheck: (f) => {
    const problems = [];
    let checks = 0;
    const ok = (cond, msg) => { checks++; if (cond === false) problems.push(msg); };
    ok(f.SOURCES.length === 4, '本包来源表固定四条');
    ok(f.SOURCES.map((s) => s.id).join(',') === 'recurrence,handoff,slots,commitments', '来源顺序固定');
    const r = f.filterOf([{ source: 'slots', sourceLabel: '重复与空档', text: 'x' }], { source: 'slotsX' });
    ok(r.rejected.length === 1 && r.rows.length === 1, '未知来源要报 rejected 且不当全选');
    return { checks, problems };
  },
});

export const CR_SOURCES = face.SOURCES;
export const CR_DEFAULTS = face.DEFAULTS;
export const CR_LIMITS = face.LIMITS;
export const collectOf = face.collectOf;
export const rowsOf = face.rowsOf;
export const filterOf = face.filterOf;
export const groupOf = face.groupOf;
export const sliceOf = face.sliceOf;
export const receiptOf = face.receiptOf;
export const exportOf = face.exportOf;
export function selfCheck() {
  const r = face.selfCheck();
  if (CR_SOURCES.length < 1) r.problems.push('来源表为空');
  if (CR_LIMITS.exportRows < 1) r.problems.push('导出上限不合法');
  return r;
}
