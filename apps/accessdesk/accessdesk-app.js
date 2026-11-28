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
import { AccessdeskView } from './accessdesk-view.js';

export class AccessdeskApp {
    constructor(shell, storage) {
        this.shell = shell || null;
        this.storage = storage || null;
        this._view = null;
        this._flash = '';
        this._flashBad = false;
        this._previewLevel = '';    /* 只读预览用的档位（不落盘） */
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
            this.render();
            const fp = flashOfPreview(this._previewLevel);
            return { ok: true, note: fp.flash, kind: 'preview' };
        }
        const face = this._displayedFace;
        const token = face ? face.token : undefined;
        let r;
        try { r = await vp.applyAccessAction({ action: name, value: value, token: token }); }
        catch (e) { r = { ok: false, note: '执行失败：' + String(e.message || e) }; }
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
            flashBad: this._flashBad
        });
    }
    selfCheck() { return accessSelfCheck(); }
    onChatChanged() {
        /* 换会话必须丢实例态：提示行与预览档（上一个会话的预览不能留着）。 */
        this._flash = '';
        this._flashBad = false;
        this._previewLevel = '';
        this.render();
    }
    destroy() { this._view = null; }
}