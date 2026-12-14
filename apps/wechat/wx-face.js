/* ============================================================
 * apps/wechat/wx-face.js — R29-WX1「微信：输入法行为学 / 群投票 / 成员识别 / 数据」
 * ------------------------------------------------------------
 * 计划原文（R29 边界线第 3 包 wechat group admin）：
 *   group admin / speakers / vote / typing / receipt / export。
 *
 * 【本包治的真缝】apps/wechat/ 下 11 条公开方法全仓零调用：
 *   KeystrokeBiometricsTypingHesitation 三件（simulateTypingSession /
 *   simulateMiskeyAndRecall / formatUnsentDraftsForPrompt）——「输入法行为学」引擎整类没人 new；
 *   GroupVote.messageKinds（投票消息类别表）；
 *   WechatData 六件（getHoneyHistoryInjectionChats / resolveGroupSpeaker /
 *   planGroupSpeakers / relationAlbumOf / isPossibleName / guessAvatar）；
 *   以及钱包流水写口 recordWalletTransaction（界面按钮才调用）。
 *
 * 【诚实边界】输入法行为学的三个探针跑在一个**用完即清**的探针实例上（不污染真档）；
 *   群成员相关读数在没有群（chatId 空）时如实报「没有成员」，不编一个。
 * 全部纯函数：不算时间、不读 storage、不碰 DOM、不写盘。
 * ============================================================ */
import { makePassFace } from '../../phone/pass-face-kit.js';
const face = makePassFace({
  id: 'R29-WX1',
  title: '微信 · 输入法行为学 / 群投票 / 成员识别 / 数据',
  noun: '读数',
  sources: [
    { id: 'typing', label: '输入法行为学', hint: 'simulateTypingSession / simulateMiskeyAndRecall / formatUnsentDraftsForPrompt' },
    { id: 'vote', label: '群投票类别表', hint: 'GroupVote.messageKinds' },
    { id: 'members', label: '群成员识别与关系册', hint: 'resolveGroupSpeaker / planGroupSpeakers / relationAlbumOf / isPossibleName / guessAvatar' },
    { id: 'data', label: '蜂蜜历史注入会话', hint: 'getHoneyHistoryInjectionChats' },
  ],
  defaults: { source: '', keyword: '', page: 1, size: 6 },
  limits: { keywordMax: 30, exportRows: 120 },
  extraCheck: (f) => {
    const problems = [];
    let checks = 0;
    const ok = (cond, msg) => { checks++; if (cond === false) problems.push(msg); };
    ok(f.SOURCES.length === 4, '本包来源表固定四条');
    ok(f.SOURCES.map((s) => s.id).join(',') === 'typing,vote,members,data', '来源顺序固定');
    const r = f.filterOf([{ source: 'typing', sourceLabel: '输入法行为学', text: 'x' }], { source: 'typingX' });
    ok(r.rejected.length === 1 && r.rows.length === 1, '未知来源要报 rejected 且不当全选');
    return { checks, problems };
  },
});
export const WX_SOURCES = face.SOURCES;
export const WX_DEFAULTS = face.DEFAULTS;
export const WX_LIMITS = face.LIMITS;
export const collectOf = face.collectOf;
export const rowsOf = face.rowsOf;
export const filterOf = face.filterOf;
export const groupOf = face.groupOf;
export const sliceOf = face.sliceOf;
export const receiptOf = face.receiptOf;
export const exportOf = face.exportOf;
export function selfCheck() {
  const r = face.selfCheck();
  if (WX_SOURCES.length < 1) r.problems.push('来源表为空');
  if (WX_LIMITS.exportRows < 1) r.problems.push('导出上限不合法');
  return r;
}
