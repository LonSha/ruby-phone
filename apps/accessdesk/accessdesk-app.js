/* ========================================================
 * accessdesk-app.js — [v3.93.0 · 拓展计划 R-X9] 无障碍操作台 · 落盘与接线
 *
 * 【本件刻意不做的事】
 *   · 不自己判：三档怎么定、四态怎么分、窄屏怎么排、名字取哪个真源，
 *     全由内核 config/access-layers.js 判；本件只把意图交给咽喉（applyAccessAction）。
 *   · 不自己写 DOM 属性：dataset 与 CSS 变量由咽喉的 refreshAccess() 统一写
 *     （写两处必然漂移：一处改了另一处没改，界面就是「看起来生效了、其实没生效」）。
 *   · 不新开键：低动画复用 sys_motion_level、字体缩放复用 phone-font-scale，
 *     本 App 只写 sys_access_level / sys_access_compact / sys_access_theme 三键。
 * ========================================================= */
'use strict';
import { accessSelfCheck } from '../../config/access-layers.js';
/* [v4.217.0] 「读数 -> 界面字段」的映射搬进纯内核 accessdesk-core.js：
 * 那段是纯计算，长在类上就只能靠假 shell 读 innerHTML 验，字段错位抓不住。 */
import { buildAccessdeskVm, normalizePreviewLevel, flashOfNoEntry, flashOfPreview, flashOfAction } from './accessdesk-core.js';
/* [R27-O9] 动作留痕：本会话内点过什么、成了没成。**纯内存**，不落盘、不进 storage ——
 *   「留痕」在这里是给用户看这一屏发生过什么，不是审计日志。 */
import { journalAdd, journalEntryOf, JOURNAL_MAX } from './audit-face.js';
/* [R28-BO9] 访客登记面：access 的另一半（通行）。六件事全在纯面里，
 *   本件只持账并转手，不落存储（与无障碍那一半的「留痕不落盘」保持同一立场）。 */
import {
    createVisitorState, normalizeVisitorState, registerVisitor, decideVisitor,
    historyOf, notificationsOf, blocklistOf, blockVisitor, unblockVisitor,
    exportOf, visitorLine, visitorSelfCheck
} from './visitor-register-face.js';
import { AccessdeskView } from './accessdesk-view.js';

export class AccessdeskApp {
    constructor(shell, storage) {
        this.shell = shell || null;
        this.storage = storage || null;
        this._view = null;
        this._flash = '';
        this._flashBad = false;
        this._previewLevel = '';    /* 只读预览用的档位（不落盘） */
        this._journal = [];         /* 本会话动作留痕（内存） */
        this._journalDropped = 0;
        this._journalSeq = 0;
        /* [R28-BO9] 访客账：构造期先跑自检；账在实例内存里，宿主可用 visitorAttach 灌入。 */
        this._visitorSurface = visitorSelfCheck();
        this._visitors = createVisitorState();
    }
    /** 记一条痕（内存）。结果对象原样带上咽喉的话，不留自己编的评语。 */
    _record(action, value, result) {
        this._journalSeq += 1;
        const e = journalEntryOf(action, value, result, this._journalSeq);
        const r = journalAdd(this._journal, e, JOURNAL_MAX);
        this._journal = r.rows;
        this._journalDropped += r.dropped;
        return e;
    }
    host() {
        try {
            const vp = (typeof window !== 'undefined') ? window.VirtualPhone : null;
            return (vp && typeof vp.accessFace === 'function') ? vp.accessFace() : null;
        } catch (_e) { return null; }
    }
    /**
     * 唯一动作入口。动作白名单（内核与咽喉各有一份，此处只转发）：
     *   level / compact / theme —— 三件落盘设置；preview —— 纯视图态（不落盘）。
     */
    async act(action, value) {
        const vp = (typeof window !== 'undefined') ? window.VirtualPhone : null;
        if (!vp || typeof vp.applyAccessAction !== 'function') {
            const f0 = flashOfNoEntry();
            this._flash = f0.flash;
            this._flashBad = f0.flashBad;
            this.render();
            return { ok: false, note: this._flash };
        }
        const name = String(action || '');
        if (name === 'preview') {
            /* 预览是纯视图态：改的是「这一屏怎么排」，不落盘、不进 storage，
             *   故它不进白名单、也不经过咽喉 —— 它根本不写任何东西。 */
            this._previewLevel = normalizePreviewLevel(value);
            const fp = flashOfPreview(this._previewLevel);
            this._record('preview', this._previewLevel, { ok: true, note: fp.flash });
            this.render();
            return { ok: true, note: fp.flash, kind: 'preview' };
        }
        const face = this._displayedFace;
        const token = face ? face.token : undefined;
        let r;
        try { r = await vp.applyAccessAction({ action: name, value: value, token: token }); }
        catch (e) { r = { ok: false, note: '执行失败：' + String(e.message || e) }; }
        /* 先留痕再判世代：世代变了也要留（用户点了却没生效，正是最该留下的一条）。 */
        this._record(name, value, r);
        /* 落盘成功就别再挂着「正在预览」：否则页面继续喊「还没有保存」，
         *   与刚写进去的事实自相矛盾（探针 axd-journal-after-save 钉这一条）。 */
        if (name === 'level' && r && r.ok === true) this._previewLevel = '';
        const now = this.host();
        if (now && token !== undefined && now.token !== token) return r;
        const f2 = flashOfAction(r);
        this._flash = f2.flash;
        this._flashBad = f2.flashBad;
        this.render();
        return r;
    }
    setLevel(v) { return this.act('level', v); }
    setCompact(v) { return this.act('compact', v); }
    setTheme(v) { return this.act('theme', v); }
    preview(v) { return this.act('preview', v); }
    render() {
        if (!this._view) this._view = new AccessdeskView(this);
        this._view.render(this._vm());
    }
    _vm() {
        const host = this.host();
        this._displayedFace = host;
        return buildAccessdeskVm({
            host: host,
            selfCheck: accessSelfCheck(),
            previewLevel: this._previewLevel,
            flash: this._flash,
            flashBad: this._flashBad,
            journal: this._journal,
            journalDropped: this._journalDropped
        });
    }
    selfCheck() { return accessSelfCheck(); }
    /* ---------- [R28-BO9] 访客登记：只转手，判定全在纯面 ---------- */
    /** 访客总账（页面顶栏 / 宿主共用）。 */
    visitorOverview() {
        const state = normalizeVisitorState(this._visitors);
        return {
            ok: true,
            line: visitorLine(state),
            history: historyOf(state),
            notify: notificationsOf(state),
            blocklist: blocklistOf(state),
            exportText: exportOf(state),
            surfaceOk: !!(this._visitorSurface && this._visitorSurface.ok)
        };
    }
    /** 登记一位访客。 */
    registerVisitor(spec) {
        const res = registerVisitor(this._visitors, spec);
        if (res.ok) this._visitors = res.state;
        return res;
    }
    /** 裁决（approve / deny）。 */
    decideVisitor(id, decision, at) {
        const res = decideVisitor(this._visitors, id, decision, at);
        if (res.ok) this._visitors = res.state;
        return res;
    }
    /** 拉黑（连同名待批一起作废）。 */
    blockVisitor(spec) {
        const res = blockVisitor(this._visitors, spec);
        if (res.ok) this._visitors = res.state;
        return res;
    }
    /** 移出名单。 */
    unblockVisitor(name, at) {
        const res = unblockVisitor(this._visitors, name, at);
        if (res.ok) this._visitors = res.state;
        return res;
    }
    /** 导出文本。 */
    visitorExportText() { return exportOf(normalizeVisitorState(this._visitors)); }
    /** 宿主灌回一份账（读档 / 换设备）。 */
    visitorAttach(raw) {
        const next = normalizeVisitorState(raw);
        this._visitors = next;
        return { ok: true, state: next, line: visitorLine(next) };
    }
    onChatChanged() {
        /* 换会话必须丢实例态：提示行与预览档（上一个会话的预览不能留着）。 */
        this._flash = '';
        this._flashBad = false;
        this._previewLevel = '';
        /* 留痕也是实例态：上一个会话点过什么，不能出现在这一段。 */
        this._journal = [];
        this._journalDropped = 0;
        this._journalSeq = 0;
        this.render();
    }
    destroy() { this._view = null; }
}