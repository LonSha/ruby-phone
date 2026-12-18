/* ========================================================
 * keyboard-view.js — [v4.188.0] 像素键盘 · 视图
 * 纪律：_boundRoot 去重 / data-act 委派 / CSS 自注入 / 无 input 监听。
 * 词表管理在界面里做（加/删），草稿长度超限如实报错，不静默截。
 * [R28-BO15] 新增「设置与读数」卡：草稿输入框（存/清）、三格设置、命中统计、导出。
 *   旧版三个东西全在 App 里、人在界面上一个都碰不到：草稿存不进也看不见、
 *   候选条数与排序口径无从调整、哪条口癖常用也看不见。
 * ======================================================== */
'use strict';
import { KB_LIMITS } from './keyboard-data.js';
import {
    faceOf, headLineOf, shadowOf, shadowSummaryOf, rowText, rejectText, addRejectText
} from './predict-face.js';


import { viewText } from '../../config/view-text.js';
export class KeyboardView {
    constructor(app, shell) {
        this.app = app; this.shell = shell;
        this._root = null; this._boundRoot = null; this._flash = ''; this._q = '';
        /* [R30 · 第 12 组] 宿主页签体落点（有它就地渲染；无它时回落到 phoneShell.getContentContainer） */
        this._container = null;
        /* [R28-BO15] 导出文本只在点了导出之后才有：不许默认就显示一份看似最新的摘要。 */
        this._export = '';
        /* [R27-O15] 「没试过」与「试了没命中」必须分开：前者不显示对照表，后者显示。*/
        this._tried = false;
    }

    _ensureCss() {
        try {
            if (typeof document === 'undefined' || !document.head) return;
            if (document.getElementById('kb-ime-css')) return;
            const link = document.createElement('link');
            link.id = 'kb-ime-css'; link.rel = 'stylesheet';
            link.href = new URL('./keyboard.css?v=1.0.0', import.meta.url).href;
            document.head.appendChild(link);
        } catch (_e) { /* 无头如实不注入 */ }
    }

    render(target) {
        this._ensureCss();
        /* [R30 · 第 12 组] 收可选宿主容器：宿主把页签体节点传进来就地渲染（不传时与合并前逐字一致）。 */
        if (target) this._container = target;
        const container = this._container || ((this.shell && this.shell.getContentContainer) ? this.shell.getContentContainer() : null);
        if (!container) return;
        container.innerHTML = '';
        const root = document.createElement('div');
        root.className = 'kb-root';
        root.innerHTML = this._html();
        container.appendChild(root);
        this._root = root; this._bind(root);
    }

    refresh() {
        if (!this._root) { this.render(); return; }
        this._root.innerHTML = this._html();
        this._bind(this._root);
    }

    _html() {
        const app = this.app;
        /* [R27-O15] 面态走 predict-face：存储读不出**不许**显示成「还没联想」。
         * 旧版这一格是 FACE_META[app.face]，而 app.face 在 storageOk=false 时也回 EMPTY。 */
        const f = faceOf(app.storageOk, app.lastCandidates);
        const flash = this._flash ? '<div class="kb-flash">' + viewText(this._flash) + '</div>' : '';
        const cands = app.lastCandidates.length
            ? app.lastCandidates.map((c) => '<span class="kb-cand">' + viewText(c) + '</span>').join('')
            : '<span class="kb-none">没联想上（不拿输入内容硬凑一条）</span>';
        const slangRow = app.profile.slangs.map((s) => (
            '<span class="kb-slang">' + viewText(s)
            + '<button class="kb-del" type="button" data-act="del" data-slang="' + viewText(s) + '">x</button></span>'
        )).join('');
        /* 对照表：真·「键位预览」的等价物 —— 表里每一条都在，命中/被截/未命中各说各的。
         * [R28-BO15] 开关真被消费：关掉时这里**不出这一块**（并且下方明说为什么没有）。 */
        const showShadow = !app.setup || app.setup.showShadow !== false;
        const sh = (this._tried && showShadow) ? shadowOf(this._q, app.profile) : null;
        let shadowBlock = '';
        if (this._tried && !showShadow) {
            shadowBlock = '<div class="kb-note">逐条对照表已关（设置里能打开）</div>';
        }
        if (sh) {
            let rows = '';
            for (const r of sh.rows) {
                const cls = r.shown ? 'hit' : (r.cut ? 'cut' : (r.hit ? 'odd' : 'miss'));
                rows += '<div class="kb-srow kb-srow-' + cls + '" data-state="' + cls + '">'
                    + '<span class="kb-sword">' + viewText(r.slang) + '</span>'
                    + '<span class="kb-sstate">' + viewText(rowText(r)) + '</span></div>';
            }
            if (!rows) rows = '<div class="kb-none">表是空的，没有可对照的条目</div>';
            shadowBlock = '<div class="kb-sec-t">词表逐条对照</div>'
                + '<div class="kb-shadow" data-shadow-summary="' + viewText(shadowSummaryOf(sh)) + '">'
                + rows + '</div>'
                + '<div class="kb-sum">' + viewText(shadowSummaryOf(sh)) + '</div>';
        }
        const note = f.note ? '<div class="kb-note">' + viewText(f.note) + '</div>' : '';
        return (
            '<div class="kb-head">'
            + '<button class="kb-back" type="button" data-act="back">‹</button>'
            + '<div class="kb-title">口癖联想</div>'
            + '<div class="kb-face kb-face-' + f.tone + '" data-face="' + f.state + '">' + viewText(f.label) + '</div>'
            + '</div>'
            + '<div class="kb-sub">' + viewText(headLineOf(app.storageOk, app.lastCandidates, app.profile)) + '</div>'
            + note
            + flash
            + '<div class="kb-sec-t">词表（' + app.profile.slangs.length + ' / ' + KB_LIMITS.maxProfile + '）</div>'
            + '<div class="kb-slangs">' + slangRow + '</div>'
            + '<div class="kb-addrow">'
            + '<input class="kb-in" type="text" data-in="slang" placeholder="新口癖（不许空，不重复）" />'
            + '<button class="kb-add" type="button" data-act="add">加一条</button>'
            + '</div>'
            + '<div class="kb-sec-t">联想结果</div>'
            + '<div class="kb-cands">' + cands + '</div>'
            + '<div class="kb-queryrow">'
            + '<input class="kb-in" type="text" data-in="q" placeholder="前缀（留空取前几条）" />'
            + '<button class="kb-query" type="button" data-act="query">试联想</button>'
            + '</div>'
            + shadowBlock
            + this._setupCardHTML()
            + '<div class="kb-foot">'
            + '<button class="kb-reset" type="button" data-act="reset">恢复默认词表</button>'
            + '</div>'
        );
    }
    /* [R28-BO15] 设置与读数卡。四块：草稿 / 三格设置 / 命中统计 / 导出。 */
    _setupCardHTML() {
        const app = this.app;
        const sr = app.setupReadings ? app.setupReadings() : null;
        if (!sr) return '';
        const dr = app.draftReadings ? app.draftReadings() : null;
        const ur = app.usageReadings ? app.usageReadings() : null;
        const orr = app.orderReadings ? app.orderReadings() : null;
        const s = sr.setup;
        let head = '<div class="kb-sec-t">设置与读数</div>'
            + '<div class="kb-setup-line" data-setup-line="1">' + viewText(sr.line) + '</div>';
        if (sr.rejected && sr.rejected.length) {
            head += '<div class="kb-note" data-setup-bad="1">盘上的设置有两格没读出来：'
                + viewText(sr.rejected.map(function (r) { return r.field + '（' + r.why + '）'; }).join(' / '))
                + ' —— 这几格现在用的是默认值</div>';
        }
        /* 草稿 */
        const draftBlock = dr
            ? ('<div class="kb-sec-t">草稿（' + String(dr.length) + ' / ' + String(dr.max) + '）</div>'
                + '<div class="kb-addrow">'
                + '<input class="kb-in" type="text" data-in="draft" value="' + viewText(dr.text) + '" placeholder="写一份草稿，下次换会话回来还在" />'
                + '<button class="kb-add" type="button" data-act="save-draft">存草稿</button>'
                + '<button class="kb-del" type="button" data-act="clear-draft">清草稿</button>'
                + '</div>'
                + '<div class="kb-sum" data-draft-state="' + dr.state + '">' + viewText(dr.line) + '</div>')
            : '';
        /* 三格设置 */
        const setupBlock = '<div class="kb-setup">'
            + '<div class="kb-row"><span class="kb-k">候选条数</span>'
            + '<input class="kb-in kb-in-num" type="text" data-in="mc" value="' + String(s.maxCandidates) + '" />'
            + '<button class="kb-add" type="button" data-act="set-opt" data-opt="maxCandidates">改</button></div>'
            + '<div class="kb-row"><span class="kb-k">排序口径</span>'
            + '<button class="kb-add" type="button" data-act="set-opt" data-opt="order" data-val="custom">按原表顺序</button>'
            + '<button class="kb-add" type="button" data-act="set-opt" data-opt="order" data-val="usage">按命中次数</button></div>'
            + '<div class="kb-row"><span class="kb-k">逐条对照表</span>'
            + '<button class="kb-add" type="button" data-act="set-opt" data-opt="showShadow" data-val="true">开</button>'
            + '<button class="kb-add" type="button" data-act="set-opt" data-opt="showShadow" data-val="false">关</button></div>'
            + '</div>';
        /* 命中统计 */
        let usageBlock = '';
        if (ur) {
            usageBlock = '<div class="kb-sec-t">命中统计</div>'
                + '<div class="kb-sum" data-usage-state="' + ur.state + '">' + viewText(ur.line) + '</div>';
            if (ur.deadCount) {
                usageBlock += '<div class="kb-note">没用上的：' + viewText(ur.dead.join(' / ')) + '</div>';
            }
            if (ur.stale && ur.stale.length) {
                usageBlock += '<div class="kb-note">陈旧记录（词表里已经没有这些词）：' + viewText(ur.stale.join(' / ')) + '</div>';
            }
            if (orr) usageBlock += '<div class="kb-sum">' + viewText(orr.line) + '</div>';
        }
        /* 导出 */
        const exportBlock = '<div class="kb-queryrow">'
            + '<button class="kb-query" type="button" data-act="export-setup">导出设置与读数</button>'
            + '</div>'
            + (this._export ? '<pre class="kb-export" data-export="1">' + viewText(this._export) + '</pre>' : '');
        return head + draftBlock + setupBlock + usageBlock + exportBlock;
    }
    _bind(root) {
        if (this._boundRoot === root) return;
        this._boundRoot = root;
        root.addEventListener('click', (ev) => this._onClick(ev));
    }

    _onClick(ev) {
        const el = ev.target && ev.target.closest ? ev.target.closest('[data-act]') : null;
        if (!el) return;
        const act = el.getAttribute('data-act');
        if (act === 'back') { if (this.shell && this.shell.goHome) this.shell.goHome(); return; }
        if (act === 'del') {
            const r = this.app.removeSlang(el.getAttribute('data-slang'));
            this._flash = r.saved === false ? '删了，但没写进存储' : '';
            this.refresh(); return;
        }
        if (act === 'add') {
            /* [R27-O15] 输入走页面上的真输入框。旧版靠 window.prompt：宿主没有这个函数
             * （或自动关掉弹窗）时拿到空串，界面就报「口癖不能空」——真相是「这里没输入框」。 */
            const input = this._root ? this._root.querySelector('[data-in="slang"]') : null;
            const s = input ? String(input.value || '').trim() : '';
            if (!s) { this._flash = '先在输入框里写一条口癖'; this.refresh(); return; }
            const r = this.app.addSlang(s);
            if (r.ok) this._flash = (r.saved === false ? '加了，但没写进存储' : '');
            else { const why = addRejectText(r.reason, s, this.app.profile.slangs); this._flash = '没加成：' + why.text; }
            this.refresh(); return;
        }
        if (act === 'query') {
            const input = this._root ? this._root.querySelector('[data-in="q"]') : null;
            this._q = input ? String(input.value || '') : '';
            this._tried = true;
            const r = this.app.predict(this._q);
            /* 原因翻人话：内核那枚 `empty_query` 的真实含义是「没有一条以这个前缀开头」，
             * 照码名翻译成「查询为空」就是骗人。 */
            this._flash = r.ok ? '' : ('没联想上：' + rejectText(r.reason).text);
            this.refresh(); return;
        }
        if (act === 'reset') {
            this.app.reset(); this._q = ''; this._tried = false; this._export = '';
            this._flash = '已恢复默认词表（命中次数一起清了，设置没动）'; this.refresh(); return;
        }
        /* [R28-BO15] 草稿：超长内核整份拒收，这里要说「一整个都没存进去」。 */
        if (act === 'save-draft') {
            const input = this._root ? this._root.querySelector('[data-in="draft"]') : null;
            const t = input ? String(input.value || '') : '';
            const r = this.app.saveDraft(t);
            if (!r.ok) this._flash = '没存在：' + this.app.draftReadings().line;
            else this._flash = (r.saved === false ? '存了，但没写进存储' : ('草稿存好了：' + this.app.draftReadings().line));
            this.refresh(); return;
        }
        if (act === 'clear-draft') {
            const r = this.app.clearDraft();
            this._flash = r.saved === false ? '清了，但没写进存储' : '草稿清空了（空不等于存失败）';
            this.refresh(); return;
        }
        /* 改设置：非法值由面逐字段点名，这里照它的话说，不自己编。 */
        if (act === 'set-opt') {
            const opt = el.getAttribute('data-opt');
            let patch = {};
            if (opt === 'maxCandidates') {
                const input = this._root ? this._root.querySelector('[data-in="mc"]') : null;
                const raw = input ? String(input.value || '').trim() : '';
                patch = { maxCandidates: Number(raw) };
            } else if (opt === 'showShadow') {
                patch = { showShadow: el.getAttribute('data-val') === 'true' };
            } else if (opt === 'order') {
                patch = { order: el.getAttribute('data-val') };
            }
            const r = this.app.setSetup(patch);
            if (!r.ok) this._flash = r.line || '没改成';
            else if (r.noop) this._flash = '设置没变（本来就是这一档）';
            else this._flash = (r.saved === false ? '改了，但没写进存储' : ('设置改成：' + this.app.setupReadings().line));
            this.refresh(); return;
        }
        if (act === 'export-setup') {
            const ex = this.app.exportSetup();
            this._export = ex.ok ? ex.text + '\n\n' + ex.json : '';
            this._flash = ex.ok ? '' : ('导不出：词表读不出来（不是「你没有口癖」）');
            this.refresh(); return;
        }
    }
}

export { KB_LIMITS };
export default KeyboardView;
