/* ============================================================
 * apps/health/hp-face.js — R29-HP1「健康：亲密记录 / 父源登记 / 手环体征 / 亲密提示词」
 * ------------------------------------------------------------
 * 计划原文（R29 边界线第 6 包 health）：intimacy / sires / wearable / receipt。
 *
 * 【本包治的真缝】apps/health/ 下 7 条公开方法全仓零调用：
 *   HealthData.recordIntimacy / upsertSire / deleteSire / getIntimacyPrompt
 *   SmartWearableBiometricInterop.updateHeartRate / recordSleepSession / formatWearablePrompt
 *   —— 「亲密等级会衰减」「父源品质会进受孕公式」「手环心率超 130 会报警」这三条
 *   契约天天在跑代码，界面上却从来没被看一眼。
 *
 * 【探针只走临时实例】亲密/父源两条跑在**用完即弃的 HealthData**（stub storage）上，
 *   手环三条跑在**用完即弃的手环实例**上 —— 玩家真实生理状态、真手环告警队列一字不动。
 *   真写盘只在卡片按钮上（记一次亲密 / 登记父源 / 删父源 / 手环心率演练）。
 * 全部纯函数：不算时间、不读 storage、不碰 DOM、不写盘。
 * ============================================================ */
import { makePassFace } from '../../phone/pass-face-kit.js';
const face = makePassFace({
  id: 'R29-HP1',
  title: '健康 · 亲密 / 父源 / 手环 / 提示词',
  noun: '读数',
  sources: [
    { id: 'intimacy', label: '亲密记录', hint: 'recordIntimacy' },
    { id: 'sires', label: '父源登记', hint: 'upsertSire / deleteSire' },
    { id: 'wearable', label: '手环体征', hint: 'updateHeartRate / recordSleepSession / formatWearablePrompt' },
    { id: 'prompt', label: '亲密提示词', hint: 'getIntimacyPrompt' },
  ],
  defaults: { source: '', keyword: '', page: 1, size: 6 },
  limits: { keywordMax: 30, exportRows: 120 },
  extraCheck: (f) => {
    const problems = [];
    let checks = 0;
    const ok = (cond, msg) => { checks++; if (cond === false) problems.push(msg); };
    ok(f.SOURCES.length === 4, '本包来源表固定四条');
    ok(f.SOURCES.map((s) => s.id).join(',') === 'intimacy,sires,wearable,prompt', '来源顺序固定');
    const r = f.filterOf([{ source: 'sires', sourceLabel: '父源登记', text: '父源没登记上' }], { source: 'siresX' });
    ok(r.rejected.length === 1 && r.rows.length === 1, '未知来源要报 rejected 且不当全选');
    const ex = f.exportOf(f.collectOf({ wearable: { problems: [], checked: 3 } }), {});
    ok(ex.ok === true && ex.json.totals.present === 1, '只有一源读起来时导出要如实说 1/4');
    return { checks, problems };
  },
});
export const HP_SOURCES = face.SOURCES;
export const HP_DEFAULTS = face.DEFAULTS;
export const HP_LIMITS = face.LIMITS;
export const collectOf = face.collectOf;
export const rowsOf = face.rowsOf;
export const filterOf = face.filterOf;
export const groupOf = face.groupOf;
export const sliceOf = face.sliceOf;
export const receiptOf = face.receiptOf;
export const exportOf = face.exportOf;
export function selfCheck() {
  const r = face.selfCheck();
  if (HP_SOURCES.length < 1) r.problems.push('来源表为空');
  if (HP_LIMITS.exportRows < 1) r.problems.push('导出上限不合法');
  return r;
}
