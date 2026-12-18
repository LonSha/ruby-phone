/* ========================================================
 * summdesk-view.js — [v3.52.0] 总结案头 · 视图
 * 挂载走 shell.getContentContainer；与号与尖括号走拼装形。
 * ======================================================== */
'use strict';
import { esc } from '../../config/esc-face.js';
import { confirmDestroy } from '../../config/destructive-confirm.js';
import { numeralText } from '../../config/num-face.js';
const DASH = String.fromCharCode(45, 45);

export class SummdeskView {
    constructor(app) { this.app = app; this.root = null; this._cursorNote = ''; this._container = null; this._rootContainer = null; }
    _mount(target) {
        const shell = this.app && this.app.shell;
        const container = target || (shell && typeof shell.getContentContainer === 'function' ? shell.getContentContainer() : null);
        if (!container) return null;
        /* [R30 · 第 11 组] 宿主页签体每次可能换节点：容器换了必须重建 root，
         *   否则缓存下来的 root 挂在已摘掉的旧节点上，切回页签看到空白。 */
        if (this.root && this._rootContainer === container) return this.root;
        container.innerHTML = '';
        const root = document.createElement('div');
        root.className = 'sm-root';
        container.appendChild(root);
        this.root = root;
        this._rootContainer = container;
        return this.root;
    }
    render(vm, target) {
        if (target) this._container = target;
        const el = this._mount(this._container);
        if (!el) return;
        el.innerHTML = this._html(vm);
        this._bind(el);
    }
    _html(vm) {
        const r = vm.readings || {};
        let h = '<div class="sm-wrap">';
        /* [v3.66.0 · X2] 跨 App 定位条（找不到即明说，不假装还在） */
        const f = vm.focus;
        if (f) {
            h += '<div class="sm-focus' + (f.gone ? ' is-gone' : '') + '">' +
                '<span class="sm-focus-lab">定位</span>' +
                '<span class="sm-focus-id">' + esc(f.id) + '</span>' +
                (f.gone
                    ? '<span class="sm-focus-why">这条记忆已不在册里（被清过，或换过会话）</span>'
                    : '<span class="sm-focus-why">第 ' + esc(String(f.index + 1)) + ' 条 · ' + esc(f.title) + (f.excerpt ? ' · ' + esc(f.excerpt) : '') + '</span>') +
                '<button class="sm-btn" data-act="unfocus">收起定位</button></div>';
        }
        h += '<div class="sm-head">记忆册 ' + numeralText(r.memories) + ' · 普通游标 ' + numeralText(r.cursorNormal) + ' · 向量游标 ' + numeralText(r.cursorTrue) + '</div>';
        /* [R29-DM4] 双通道游标口径：以前游标只「读出来」，页面上没处设。
         *   现在三个输入（普通每批条数 / 向量每批条数 / 历史总长）→ `app.setCursors(...)`，
         *   返回的批次数与 why 原样报；没排出来就写「0 批 + 原因」，不印成「已设好」。 */
        h += '<div class="sm-sec"><h3>双通道游标（按口径排批）</h3>' +
            '<input class="sm-range" data-in="nint" placeholder="普通通道每批条数（空=沿用现有）" />' +
            '<input class="sm-range" data-in="tint" placeholder="向量通道每批条数（空=沿用现有）" />' +
            '<input class="sm-range" data-in="hlen" placeholder="历史总长（条，空=0）" />' +
            '<button class="sm-btn" data-act="cursors">按这个口径排批</button>';
        if (this._cursorNote) h += '<div class="sm-row" role="status" data-sm-cursor-note="1">' + esc(this._cursorNote) + '</div>';
        h += '</div>';
        h += '<div class="sm-sec"><h3>收总结文本</h3>' +
            '<textarea class="sm-input" data-in="text"></textarea>' +
            '<input class="sm-range" data-in="range" placeholder="条数范围如 1-20（可空）" />' +
            '<button class="sm-btn" data-act="intake">解析收下</button>' +
            '<button class="sm-btn" data-act="clear">清记忆册</button></div>';
        const lp = vm.lastParse;
        if (lp) h += '<div class="sm-sec"><h3>上次解析</h3><div class="sm-row">' + esc(lp.title) + (lp.saved ? '' : '（未存盘）') + '</div></div>';
        h += '<div class="sm-sec"><h3>记忆册（前 20 条）</h3>';
        if (!(vm.memories || []).length) h += '<div class="sm-empty">册还是空的。</div>';
        for (const m of (vm.memories || []).slice(0, 20)) h += '<div class="sm-row"><span>' + esc(m.title) + '</span><span>' + esc((m.content || '').slice(0, 40)) + '</span></div>';
        h += '</div></div>';
        return h;
    }
    _bind(el) {
        const self = this;
        el.querySelectorAll('[data-act]').forEach(function (b) {
            b.addEventListener('click', function () {
                const act = b.getAttribute('data-act');
                if (act === 'intake') {
                    const ta = el.querySelector('[data-in="text"]');
                    const ra = el.querySelector('[data-in="range"]');
                    self.app.intakeSummary(ta ? ta.value : '', ra ? ra.value : '');
                    self.app.render();
                } else if (act === 'clear') {
                    if (!confirmDestroy({
                        appId: 'summdesk',
                        action: '清空全部总结',
                        what: '所有已产出的总结记忆',
                    })) return;
                    self.app.clearMemories(); self.app.render(); }
                else if (act === 'unfocus') { self.app.clearRef(); self.app.render(); }
                else if (act === 'cursors') {
                    /* [R29-DM4] 三个空口按「空=沿用/0」处理：不把空串当 0 塞进去改口径。 */
                    const numOf = function (node) {
                        const s = node ? String(node.value || '').trim() : '';
                        if (!s) return null;
                        const n = Number(s);
                        return isFinite(n) ? n : null;
                    };
                    const rr = self.app.setCursors(
                        numOf(el.querySelector('[data-in="nint"]')),
                        numOf(el.querySelector('[data-in="tint"]')),
                        numOf(el.querySelector('[data-in="hlen"]'))
                    );
                    self._cursorNote = (rr && rr.ok === true)
                        ? ('已按这个口径排批：' + String(rr.batches) + ' 批' +
                            (rr.saved === true ? '（已落盘）' : '（没落盘）') +
                            (rr.why ? ' · ' + String(rr.why) : ''))
                        : '没排成（返回包不是 ok）';
                    self.app.render();
                }
            });
        });
    }
}