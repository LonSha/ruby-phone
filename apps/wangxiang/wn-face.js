/* ============================================================
 * apps/wangxiang/wn-face.js — R29-WN1「万象：积分账本 / 今日连击 / 成就 / 扣罚与兑换 / 直接领取」
 * ------------------------------------------------------------
 * 计划原文（R29 边界线）：points ledger / daily / achievements / penalty / accept。
 *
 * 【本包治的真缝】apps/wangxiang/ 下 6 条公开方法全仓零调用：
 *   PointsLedger.failTask / redeem / getLedger / getDaily / getAchievementDefs
 *   WangxiangApp.acceptTask（一个**故意抛错**的拒绝体：领取必须走发布方确认）。
 *   —— 「扣罚不超余额」「积分不足会拒兑」「成就定义表」这三条契约天天在跑，
 *   界面上却从来没被看一眼；而「直接领取必须被拒」这句真话，也从来没上过屏。
 *
 * 【探针只走临时账本】扣罚/兑换两条跑在**用完即弃的 PointsLedger**（stub storage）上，
 *   真积分账本一字不动；真写盘只在卡片按钮上（兑换 / 记一次未完成 / 直接领取）。
 * 全部纯函数：不算时间、不读 storage、不碰 DOM、不写盘。
 * ============================================================ */
import { makePassFace } from '../../phone/pass-face-kit.js';
const face = makePassFace({
  id: 'R29-WN1',
  title: '万象 · 积分 / 连击 / 成就 / 扣罚 / 领取',
  noun: '读数',
  sources: [
    { id: 'ledger', label: '积分账本', hint: 'getLedger' },
    { id: 'daily', label: '今日与连击', hint: 'getDaily' },
    { id: 'achieve', label: '成就定义表', hint: 'getAchievementDefs' },
    { id: 'penalty', label: '扣罚与兑换', hint: 'failTask / redeem' },
    { id: 'accept', label: '直接领取（应被拒）', hint: 'acceptTask' },
  ],
  defaults: { source: '', keyword: '', page: 1, size: 6 },
  limits: { keywordMax: 30, exportRows: 120 },
  extraCheck: (f) => {
    const problems = [];
    let checks = 0;
    const ok = (cond, msg) => { checks++; if (cond === false) problems.push(msg); };
    ok(f.SOURCES.length === 5, '本包来源表固定五条');
    ok(f.SOURCES.map((s) => s.id).join(',') === 'ledger,daily,achieve,penalty,accept', '来源顺序固定');
    const r = f.filterOf([{ source: 'daily', sourceLabel: '今日与连击', text: '连击没累上' }], { source: 'dailyX' });
    ok(r.rejected.length === 1 && r.rows.length === 1, '未知来源要报 rejected 且不当全选');
    const ex = f.exportOf(f.collectOf({ ledger: { problems: [], checked: 2 } }), {});
    ok(ex.ok === true && ex.json.totals.present === 1, '只有一源读起来时导出要如实说 1/5');
    return { checks, problems };
  },
});
export const WN_SOURCES = face.SOURCES;
export const WN_DEFAULTS = face.DEFAULTS;
export const WN_LIMITS = face.LIMITS;
export const collectOf = face.collectOf;
export const rowsOf = face.rowsOf;
export const filterOf = face.filterOf;
export const groupOf = face.groupOf;
export const sliceOf = face.sliceOf;
export const receiptOf = face.receiptOf;
export const exportOf = face.exportOf;
export function selfCheck() {
  const r = face.selfCheck();
  if (WN_SOURCES.length < 1) r.problems.push('来源表为空');
  if (WN_LIMITS.exportRows < 1) r.problems.push('导出上限不合法');
  return r;
}
