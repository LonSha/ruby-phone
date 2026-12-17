/* ========================================================
 * caphealth-app.js — [v3.92.0 · 拓展计划 R-X8]
 *   宿主与能力健康中心 · 落盘与接线
 *
 * 【本件刻意不做的事（计划验收③的落点）】
 *   · **不自己检测**：本件不 fetch、不调模型、不写存储、不碰浏览器能力探针 ——
 *     观测一律由咽喉的取数口注入（判定内核零 import 零 IO）。
 *   · **不自己判**：四态怎么分、替代操作给什么，全由内核判；
 *     本件只把意图交给咽喉（applyCaphealthAction）—— 重判就是同一口径两份实现。
 *   · **不自己拼报告**：诊断报告文本的唯一实现在内核 capHealthReport，由咽喉调；
 *     本件只负责把它复制出去（剪贴板动作是用户显式点的，不是检测）。
 *   · **不缓存读数**：读数现取现画（缓存即第二个真源）。
 * ========================================================= */
'use strict';
import { capHealthSelfCheck } from '../../config/capability-health.js';
/* [v4.217.0] 「读数 -> 界面模型」的映射搬进纯内核：那段是纯计算，长在类上就只能靠假 shell 读 innerHTML 验，
 * 于是 hostVersionText / hostVersionLine 的键名错位一直没被发现（界面永远显示「还没取到」，不报错）。 */
import { buildCaphealthVm, flashOfNoEntry, flashOfFailure, flashOfCopied } from './caphealth-core.js';
import { CaphealthView } from './caphealth-view.js';
/* [R28-BO8] 周报面：六件事（周报/趋势/目标/手工补录/达成率/导出）全在纯面里，
 *   本件只持账并转手 —— 不落存储（本 App 的既有契约是「只读体检、不写存储」）。 */
import {
    createWeeklyState, normalizeWeeklyState, reportOf, trendOf, goalsOf, setGoal,
    addEntry, removeEntry, achievementOf, exportOf, weeklyLine, weeklySelfCheck
} from './caphealth-weekly-face.js';

export class CaphealthApp {
    constructor(shell, storage) {
        this.shell = shell || null;
        this.storage = storage || null;
        this._view = null;
        this._flash = '';
        this._flashBad = false;
        this._report = '';
        /* [R28-BO8] 周报账：构造期先跑自检；账在实例内存里，宿主可用 weeklyAttach 灌入。 */
        this._weeklySurface = weeklySelfCheck();
        this._weekly = createWeeklyState();
    }
    /* ---------- 读数：只取，不判 ---------- */
    host() {
        try {
            const vp = (typeof window !== 'undefined') ? window.VirtualPhone : null;
            return (vp && typeof vp.capHealthFace === 'function') ? vp.capHealthFace() : null;
        } catch (_e) { return null; }
    }
    /**
     * 唯一的动作入口（白名单只有一个：report）。
     * 「复制诊断报告」= 求文本 + 复制；文本由咽喉按**已判定**的读数拼，
     *   本件不现取任何观测（检测绝不因为「点了复制」而发生）。
     */
    async act(action) {
        const name = String(action || '');
        const vp = (typeof window !== 'undefined') ? window.VirtualPhone : null;
        if (!vp || typeof vp.applyCaphealthAction !== 'function') {
            const f0 = flashOfNoEntry();
            this._flash = f0.flash;
            this._flashBad = f0.flashBad;
            this.render();
            return { ok: false, note: this._flash };
        }
        const face = this._displayedFace;
        const token = face ? face.token : undefined;
        let r;
        try { r = await vp.applyCaphealthAction({ action: name, token: token }); }
        catch (e) { r = { ok: false, note: '执行失败：' + String(e.message || e) }; }
        if (!r || r.ok !== true) {
            const f1 = flashOfFailure(r && r.note);
            this._flash = f1.flash;
            this._flashBad = f1.flashBad;
            this.render();
            return r;
        }
        this._report = String(r.report || '');
        let copied = false;
        try {
            if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
                await navigator.clipboard.writeText(this._report);
                copied = true;
            }
        } catch (_e) { copied = false; }
        const f2 = flashOfCopied(copied, r.note);
        this._flash = f2.flash;
        this._flashBad = f2.flashBad;
        this.render();
        return Object.assign({}, r, { copied: copied });
    }
    render() {
        if (!this._view) this._view = new CaphealthView(this);
        this._view.render(this._vm(), this._hostContainer || null);
    }
    /* [R30 · 合并第 4 组] 宿主页签体挂载入口：先记下容器再走原 render()；
     *   不传容器时与合并前逐字一致（旧入口、旧测试照旧）。 */
    renderInto(container) {
        this._hostContainer = container || null;
        this.render();
    }
    _vm() {
        const host = this.host();
        this._displayedFace = host;
        return buildCaphealthVm({
            host: host,
            selfCheck: capHealthSelfCheck(),
            flash: this._flash,
            flashBad: this._flashBad,
            report: this._report
        });
    }
    selfCheck() { return capHealthSelfCheck(); }
    /* ---------- [R28-BO8] 周报账：只转手，判定全在纯面 ---------- */
    /** 一份完整周报读数（页面 / 导出共用）。 */
    weeklyOverview() {
        const state = normalizeWeeklyState(this._weekly);
        return {
            ok: true,
            line: weeklyLine(state),
            report: reportOf(state),
            trend: trendOf(state),
            goals: goalsOf(state),
            achievement: achievementOf(state),
            exportText: exportOf(state),
            surfaceOk: !!(this._weeklySurface && this._weeklySurface.ok)
        };
    }
    /** 手工补录一天（一天一笔，重复由面回 duplicate-day）。 */
    addWeeklyEntry(spec) {
        const res = addEntry(this._weekly, spec);
        if (res.ok) this._weekly = res.state;
        return res;
    }
    /** 撤掉一天的补录。 */
    removeWeeklyEntry(day) {
        const res = removeEntry(this._weekly, day);
        if (res.ok) this._weekly = res.state;
        return res;
    }
    /** 改一项能力的目标分。 */
    setWeeklyGoal(kind, target) {
        const res = setGoal(this._weekly, kind, target);
        if (res.ok) this._weekly = res.state;
        return res;
    }
    /** 导出文本（确定性 + 校验）。 */
    weeklyExportText() {
        return exportOf(this._weekly);
    }
    /** 接一份外部周报账（宿主 / 上次会话落盘的账）。 */
    weeklyAttach(state) {
        this._weekly = normalizeWeeklyState(state);
        return { ok: true, line: weeklyLine(this._weekly) };
    }
    onChatChanged() {
        /* 换会话必须丢**实例态**：提示行与已生成的报告（上一段会话的报告不能留着）。 */
        this._flash = '';
        this._flashBad = false;
        this._report = '';
        this.render();
    }
    destroy() { this._view = null; }
}
