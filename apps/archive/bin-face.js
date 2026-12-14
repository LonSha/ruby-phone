/* ============================================================
 * apps/archive/bin-face.js — R29-AR1「归档台：快照 / 隔空快传 / 数字遗物 / 云保险箱提示」
 * ------------------------------------------------------------
 * 计划原文（R29 边界线第 11 包 archive bin）：bin / restore / purge / size / receipt / export。
 *
 * 【本包治的真缝】apps/archive/ 下三条子系统全仓除声明行外零调用：
 *     AtomicFilesystemSnapshotVault.exportFullSystemDump / importFullSystemDump（整机快照）
 *     OfflineAirdropDigitalLegacy.dispatchAirdropFile / armDigitalLegacy（隔空快传 / 数字遗物）
 *     VirtualFilesystemCloudVault.formatFilesystemPrompt（文件提示行）
 *   三份子系统都写了、都有测试、都能回内存态，但归档台界面上一个入口都没有。
 *
 * 【本面六件事】
 *   ① collectOf  repair      四条来源读数归一（形状不对 / 提示行漏私密名都点名）
 *   ② filterOf   filter      按来源 / 关键词筛；认不出的来源进 rejected
 *   ③ groupOf    statistics  每源条数（0 也占一行）
 *   ④ sliceOf    browse      分页越界夹回
 *   ⑤ exportOf   export      人读文本 + 机读 JSON，写明筛选条件
 *   ⑥ receiptOf  receipt     三态：全过 / 有问题 / 没读起来
 *
 * 全部纯函数：不算时间、不读 storage、不碰 DOM、不写盘。
 * 诚实边界：三个子系统都是**内存态**（不跨会话持久化）；本面只读当下内存，不假装落盘。
 * ============================================================ */
import { makePassFace } from '../../phone/pass-face-kit.js';

const face = makePassFace({
  id: 'R29-AR1',
  title: '归档台 · 整机快照 / 隔空快传 / 数字遗物',
  noun: '读数',
  sources: [
    { id: 'snapshot', label: '整机快照', hint: 'exportFullSystemDump / importFullSystemDump' },
    { id: 'airdrop', label: '隔空快传', hint: 'dispatchAirdropFile（近场秒传记录）' },
    { id: 'legacy', label: '数字遗物', hint: 'armDigitalLegacy（静默定向封缄）' },
    { id: 'cloudPrompt', label: '云保险箱提示行', hint: 'formatFilesystemPrompt（锁定时不漏私密文件名）' },
  ],
  defaults: { source: '', keyword: '', page: 1, size: 6 },
  limits: { keywordMax: 30, exportRows: 120 },
  extraCheck: (f) => {
    const problems = [];
    let checks = 0;
    const ok = (cond, msg) => { checks++; if (cond === false) problems.push(msg); };
    ok(f.SOURCES.length === 4, '本包来源表固定四条');
    ok(f.SOURCES.map((s) => s.id).join(',') === 'snapshot,airdrop,legacy,cloudPrompt', '来源顺序固定');
    const r = f.filterOf([{ source: 'snapshot', sourceLabel: '整机快照', text: 'x' }], { source: 'snapshotX' });
    ok(r.rejected.length === 1 && r.rows.length === 1, '未知来源要报 rejected 且不当全选');
    return { checks, problems };
  },
});

export const AB_SOURCES = face.SOURCES;
export const AB_DEFAULTS = face.DEFAULTS;
export const AB_LIMITS = face.LIMITS;
export const collectOf = face.collectOf;
export const rowsOf = face.rowsOf;
export const filterOf = face.filterOf;
export const groupOf = face.groupOf;
export const sliceOf = face.sliceOf;
export const receiptOf = face.receiptOf;
export const exportOf = face.exportOf;
export function selfCheck() {
  const r = face.selfCheck();
  if (AB_SOURCES.length < 1) r.problems.push('来源表为空');
  if (AB_LIMITS.exportRows < 1) r.problems.push('导出上限不合法');
  return r;
}
