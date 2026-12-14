/* ============================================================
 * apps/security/se-face.js — R29-SE1「安全：沙盒权限 / 权限矩阵 / 死人开关密信 / 胁迫伪装」
 * ------------------------------------------------------------
 * 【本包治的真缝】apps/security 下 7 条公开方法全仓零调用：
 *   AppSandboxPermissionInterceptor.checkAccess / revokePermission、
 *   AppSandboxPermissionMatrix.setPermission、
 *   DeadManSwitchDigitalVault.depositSealedLetter / checkSwitchState / getTriggeredLetters、
 *   DuressPrivacyVaultDisguise.isDisguiseActive。
 *
 * 【不新增 App】本包挂在已有的「设置 · 安全与隐私」面板（apps/settings/security-panel.js）上：
 *   面板里已经有一张安全体检卡，第二遍读数卡就接在它下面，宿主仍是设置这一个 App。
 *
 * 【探针只走用完即弃的临时实例】四源探针各 new 一个临时类，真实例一字不动。
 * ============================================================ */
import { makePassFace } from '../../phone/pass-face-kit.js';
const face = makePassFace({
  id: 'R29-SE1',
  title: '安全 · 沙盒权限 / 权限矩阵 / 死人开关密信 / 胁迫伪装',
  noun: '读数',
  sources: [
    { id: 'sandbox', label: '沙盒权限拦截', hint: 'checkAccess/revokePermission' },
    { id: 'matrix', label: '权限矩阵', hint: 'setPermission' },
    { id: 'deadman', label: '死人开关密信', hint: 'depositSealedLetter/checkSwitchState/getTriggeredLetters' },
    { id: 'duress', label: '胁迫伪装库', hint: 'isDisguiseActive' },
  ],
  defaults: { source: '', keyword: '', page: 1, size: 6 },
  limits: { keywordMax: 30, exportRows: 120 },
  extraCheck: (f) => {
    const problems = [];
    let checks = 0;
    const ok = (cond, msg) => { checks++; if (cond === false) problems.push(msg); };
    ok(f.SOURCES.length === 4, '本包来源表固定四条');
    ok(f.SOURCES.map((s) => s.id).join(',') === 'sandbox,matrix,deadman,duress', '来源顺序固定');
    const r = f.filterOf([{ source: 'duress', sourceLabel: '胁迫伪装库', text: '胁迫密码未进入伪装空间' }], { source: 'duressX' });
    ok(r.rejected.length === 1 && r.rows.length === 1, '未知来源要报 rejected 且不当全选');
    const ex = f.exportOf(f.collectOf({ sandbox: { problems: [], checked: 2 } }), {});
    ok(ex.ok === true && ex.json.totals.present === 1, '只有一源读起来时导出要如实说 1/4');
    return { checks, problems };
  },
});
export const SE_SOURCES = face.SOURCES;
export const SE_DEFAULTS = face.DEFAULTS;
export const SE_LIMITS = face.LIMITS;
export const collectOf = face.collectOf;
export const rowsOf = face.rowsOf;
export const filterOf = face.filterOf;
export const groupOf = face.groupOf;
export const sliceOf = face.sliceOf;
export const receiptOf = face.receiptOf;
export const exportOf = face.exportOf;
export function selfCheck() {
  const r = face.selfCheck();
  if (SE_SOURCES.length < 1) r.problems.push('来源表为空');
  if (SE_LIMITS.exportRows < 1) r.problems.push('导出上限不合法');
  return r;
}
