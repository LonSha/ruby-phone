/* ============================================================
 * apps/games/gm-face.js — R29-GM1「游戏大厅第二遍面」
 * ------------------------------------------------------------
 * 治的真缝：apps/games/ 下 14 条公开方法全仓零调用，分属六个源：
 *   ① board       将棋棋子归属（ShogiEngine.isUserPiece）
 *   ② catbox      猫盒目录 / 背景目录 / 背包摘要 / 重读当前会话（getCats /
 *                 getBackgrounds / getInventorySummaryText / reloadForCurrentChat）
 *   ③ poker       扑克 AI 兜底动作与牌桌上下文（safeAiAction /
 *                 buildAiChatContextForPlayer）
 *   ④ scriptkill  剧本杀 AI 人数 / 未搜线索 / 分配模式（requiredAiCount /
 *                 uncollectedClues / setAssignMode）
 *   ⑤ sudoku      每日数独「同一天同一难度两次开局同盘面」（newDaily）
 *   ⑥ prompt      卧底发言提示词（setUndercoverPrompt / resetUndercoverPrompt）
 *
 * 【探针只走守卫】扑克两条都带「认不出玩家 ⇒原样返回」，猫盒/数独跑在
 *   **用完即弃的临时实例**上（stub storage），玩家真实进度一字不动。
 *   真写盘只发生在卡片按钮：保存/恢复默认提示词、改分配模式、打开扑克设置。
 * 全部纯函数：不算时间、不读 storage、不碰 DOM、不写盘。
 * ============================================================ */
import { makePassFace } from '../../phone/pass-face-kit.js';
const face = makePassFace({
  id: 'R29-GM1',
  title: '游戏大厅 · 对弈 / 猫盒 / 扑克 / 剧本杀 / 数独 / 提示词',
  noun: '读数',
  sources: [
    { id: 'board', label: '对弈 · 棋子归属', hint: 'ShogiEngine.isUserPiece' },
    { id: 'catbox', label: '猫盒 · 目录与背包', hint: 'getCats / getBackgrounds / getInventorySummaryText / reloadForCurrentChat' },
    { id: 'poker', label: '扑克 · AI 兜底与牌桌上下文', hint: 'safeAiAction / buildAiChatContextForPlayer' },
    { id: 'scriptkill', label: '剧本杀 · 人数与线索', hint: 'requiredAiCount / uncollectedClues / setAssignMode' },
    { id: 'sudoku', label: '数独 · 每日盘面', hint: 'newDaily' },
    { id: 'prompt', label: '卧底 · 发言提示词', hint: 'setUndercoverPrompt / resetUndercoverPrompt' },
  ],
  defaults: { source: '', keyword: '', page: 1, size: 6 },
  limits: { keywordMax: 30, exportRows: 120 },
  extraCheck: (f) => {
    const problems = [];
    let checks = 0;
    const ok = (cond, msg) => { checks++; if (cond === false) problems.push(msg); };
    ok(f.SOURCES.length === 6, '本包来源表固定六条');
    ok(f.SOURCES.map((s) => s.id).join(',') === 'board,catbox,poker,scriptkill,sudoku,prompt', '来源顺序固定');
    const r = f.filterOf([{ source: 'sudoku', sourceLabel: '数独 · 每日盘面', text: '盘面不同' }], { source: 'sudokuX' });
    ok(r.rejected.length === 1 && r.rows.length === 1, '未知来源要报 rejected 且不当全选');
    const ex = f.exportOf(f.collectOf({ board: { problems: [], checked: 2 } }), {});
    ok(ex.ok === true && ex.json.totals.present === 1, '只有一源读起来时导出要如实说 1/6');
    return { checks, problems };
  },
});
export const GM_SOURCES = face.SOURCES;
export const GM_DEFAULTS = face.DEFAULTS;
export const GM_LIMITS = face.LIMITS;
export const collectOf = face.collectOf;
export const rowsOf = face.rowsOf;
export const filterOf = face.filterOf;
export const groupOf = face.groupOf;
export const sliceOf = face.sliceOf;
export const receiptOf = face.receiptOf;
export const exportOf = face.exportOf;
export function selfCheck() {
  const r = face.selfCheck();
  if (GM_SOURCES.length < 1) r.problems.push('来源表为空');
  if (GM_LIMITS.exportRows < 1) r.problems.push('导出上限不合法');
  return r;
}
