/* ========================================================
 * keyboard-view.js — [v4.188.0] 像素键盘 · 视图
 * 纪律：_boundRoot 去重 / data-act 委派 / CSS 自注入 / 无 input 监听。
 * 词表管理在界面里做（加/删），草稿长度超限如实报错，不静默截。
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

    render() {
        this._ensureCss();
        const container = (this.shell && this.shell.getContentContainer) ? this.shell.getContentContainer() : null;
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
        /* 对照表：真·「键位预览」的等价物 —— 表里每一条都在，命中/被截/未命中各说各的。 */
        const sh = this._tried ? shadowOf(this._q, app.profile) : null;
        let shadowBlock = '';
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
            + '<div class="kb-foot">'
            + '<button class="kb-reset" type="button" data-act="reset">恢复默认词表</button>'
            + '</div>'
        );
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
        if (act === 'reset') { this.app.reset(); this._q = ''; this._tried = false; this._flash = '已恢复默认'; this.refresh(); }
    }
}

export { KB_LIMITS };
export default KeyboardView;
