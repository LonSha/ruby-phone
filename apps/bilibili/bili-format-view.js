/* ========================================================
 * bili-format-view.js — [v4.190.0] B站 换算 · 视图
 * 纪律：_boundRoot === root 去重 / data-act 委派 / CSS 自注入 / 无 input 监听。
 * 界面是四个换算格子：计数 / 时长 / 时间 / 标识 + 一段 LRC 试算。
 * ======================================================== */
'use strict';

import { viewText } from '../../config/view-text.js';
export class BiliFormatView {
    constructor(app, shell) {
        this.app = app;
        this.shell = shell;
        this._root = null;
        this._boundRoot = null;
        this._flash = '';
        this._input = app.lastInput?.value ?? '';
        /* [R30 · 合并第 6 组] 宿主页签体容器（宿主 weibo 传进来时记下，refresh 重绘仍画在那儿）。 */
        this._container = null;
    }

    _ensureCss() {
        try {
            if (typeof document === 'undefined' || !document.head) return;
            if (document.getElementById('bili-format-css')) return;
            const link = document.createElement('link');
            link.id = 'bili-format-css';
            link.rel = 'stylesheet';
            link.href = new URL('./bili-format.css?v=1.0.0', import.meta.url).href;
            document.head.appendChild(link);
        } catch (_e) { /* 无头如实不注入 */ }
    }

    render(target) {
        this._ensureCss();
        /* [R30 · 合并第 6 组] 可选宿主容器（口径同第 3 组的 xhs-view）：宿主 weibo 把页签体传进来就画在那，
         *   没传就退回 shell 的内容容器 —— 独立打开时仍是原来那条路。 */
        if (target) this._container = target;
        const container = this._container
            || ((this.shell && this.shell.getContentContainer) ? this.shell.getContentContainer() : null);
        if (!container) return;
        container.innerHTML = '';
        const root = document.createElement('div');
        root.className = 'bf-root';
        root.innerHTML = this._html();
        container.appendChild(root);
        this._root = root;
        this._bind(root);
    }

    refresh() {
        if (!this._root) { this.render(); return; }
        this._root.innerHTML = this._html();
    }

    _flashText(msg) { this._flash = msg || ''; this.refresh(); }

    _row(label, value) {
        return '<div class="bf-row"><span class="bf-k">' + label + '</span><span class="bf-v">' + value + '</span></div>';
    }

    _html() {
        const o = this.app.lastOut;
        const out = o ? viewText(JSON.stringify(o)) : '还没试算过';
        return '<div class="bf-head">'
            + '<div class="bf-title">B站 换算试算台</div>'
            + '<div class="bf-sub">相对时间基准：1763808000000 毫秒</div>'
            + '</div>'
            + '<label>换算值 <input data-bf-value maxlength="160" placeholder="如 2.5万 或 03:07" value="' + viewText(this._input || '') + '"></label>'
            + '<div class="bf-grid">'
            + '<button type="button" data-act="count">计数</button>'
            + '<button type="button" data-act="dur">时长</button>'
            + '<button type="button" data-act="ago">相对时间（毫秒）</button>'
            + '<button type="button" data-act="id">BV 号</button>'
            + '</div>'
            + (this._flash ? '<div class="bf-flash">' + viewText(this._flash) + '</div>' : '')
            + '<div class="bf-out">' + out + '</div>';
    }

    _bind(root) {
        if (this._boundRoot === root) return;
        this._boundRoot = root;
        root.addEventListener('click', (ev) => {
            const btn = ev.target && ev.target.closest ? ev.target.closest('[data-act]') : null;
            if (!btn) return;
            const act = btn.getAttribute('data-act');
            const value = root.querySelector('[data-bf-value]').value.trim();
            this._input = value;
            if (!value) return this._flashText('请输入换算值');
            if (act === 'count') {
                if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?[万亿wW]?$/.test(value)) return this._flashText('请输入非负计数，如 2.5万');
                const r = this.app.count(value);
                this._flashText('解析 ' + r.out.parsed + ' → 显示 ' + r.out.shown);
            } else if (act === 'dur') {
                if (!/^\d+(?::[0-5]?\d){0,2}$/.test(value)) return this._flashText('请输入秒数或 分:秒');
                const r = this.app.dur(value);
                this._flashText('解析 ' + r.out.seconds + ' 秒 → 显示 ' + r.out.shown);
            } else if (act === 'ago') {
                if (!/^-?\d+$/.test(value) || !Number.isFinite(new Date(Number(value)).getTime())) return this._flashText('请输入毫秒时间戳');
                const r = this.app.ago(Number(value));
                this._flashText(r.out.text + '（' + r.out.stamp + '）');
            } else if (act === 'id') {
                const r = this.app.id(value);
                this._flashText(r.out.bvid + ' / UID ' + r.out.mid);
            }
        });
    }
}

export default BiliFormatView;
