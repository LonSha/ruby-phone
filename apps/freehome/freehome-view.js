/* ========================================================
 * freehome-view.js — [v3.50.0] 自由桌面布局案头 · 视图
 * 挂载走 shell.getContentContainer；与号与尖括号走拼装形；键面不重列。
 * ======================================================== */
'use strict';
import { esc } from '../../config/esc-face.js';
import { confirmDestroy } from '../../config/destructive-confirm.js';
import { numeralText } from '../../config/num-face.js';
import { gridFaceOf, humanizeProblems, gridSummaryOf, spillText } from './grid-face.js';
const DASH = String.fromCharCode(45, 45);
function levelText(level) {
    if (level === 'error') return '错';
    if (level === 'warn') return '警';
    return '?';
}

export class FreehomeView {
    constructor(app) { this.app = app; this.root = null; }
    _mount() {
        if (this.root) return this.root;
        const shell = this.app && this.app.shell;
        const container = shell && typeof shell.getContentContainer === 'function' ? shell.getContentContainer() : null;
        if (!container) return null;
        container.innerHTML = '';
        const root = document.createElement('div');
        root.className = 'fh-root';
        container.appendChild(root);
        this.root = root;
        return this.root;
    }
    render(vm) {
        const el = this._mount();
        if (!el) return;
        el.innerHTML = this._html(vm);
        this._bind(el);
    }
    _html(vm) {
        const r = vm.readings || {};
        let h = '<div class="fh-wrap">';
        const gf = gridFaceOf(vm.layout, null);
        h += '<div class="fh-head"><span class="fh-face">' + esc(vm.layout ? '已收布局' : '还没收过布局') + '</span>' +
            '<span class="sg-kv">页 ' + numeralText(r.pages) + ' / 余 ' + numeralText(r.pagesLeft) + ' · app ' + numeralText(r.apps) + ' · 夹 ' + numeralText(r.folders) + ' · 组件 ' + numeralText(r.widgets) + '</span></div>';
        h += '<div class="fh-gridsum">' + esc(gridSummaryOf(gf)) + '</div>';
        h += '<div class="fh-sec"><h3>收布局（JSON）</h3>' +
            '<textarea class="fh-input" data-in="layout"></textarea>' +
            '<button class="fh-btn" data-act="intake">收下布局</button>' +
            '<button class="fh-btn" data-act="audit">重审计</button>' +
            '<button class="fh-btn" data-act="clear">清布局</button>' +
            '<button class="fh-btn" data-act="clear-ledger">清台账</button></div>';
        h += '<div class="fh-sec"><h3>审计读数（逐因）</h3>';
        /* 计划前提第 N 次被改写：内核 push 的是 `no_room_page_1` 这种码，视图原样印出去，
         * 等于把翻译工作丢给用户。这里逐条翻成人话，但原码留在 <code> 里 —— 用户要能拿它搜到那一件。 */
        const hp = humanizeProblems(vm.problems || []);
        if (!hp.total) h += '<div class="fh-empty">' + esc(vm.layout ? '布局合法，零条问题。' : '还没收布局 —— 谈不上合法，先收一份。') + '</div>';
        for (const row of hp.rows) {
            h += '<div class="fh-prob fh-lv-' + esc(row.level) + '" data-code="' + esc(row.code) + '">' +
                '<span class="fh-lv">' + esc(levelText(row.level)) + '</span>' +
                '<span class="fh-txt">' + esc(row.text) + '</span>' +
                '<code class="fh-code">' + esc(row.code) + '</code></div>';
        }
        if (hp.unknown > 0) h += '<div class="fh-note">其中 ' + String(hp.unknown) + ' 条本面认不出来 —— 原码留在上面，没有替你编解释。</div>';
        h += '</div>';
        /* 每页网格：内核有整套占位模型（sizeOf/areaFree/markArea/firstSpace），
         * 视图此前一次都没画过格子。画的时候几何一律取内核给的 row/col/w/h，本文件不重算。 */
        h += '<div class="fh-sec"><h3>每页网格</h3>';
        if (gf.state === 'none') h += '<div class="fh-empty">还没收过布局，没有格子可画。</div>';
        else if (gf.state === 'empty') h += '<div class="fh-empty">布局在，但一页都没有 —— 这不是「空桌面」，是坏的。</div>';
        else for (const pg of gf.pages) {
            h += '<div class="fh-page" data-page="' + esc(pg.pageId) + '">';
            h += '<div class="fh-pagehead"><span>' + esc(pg.pageId || '未命名页') + '</span>' +
                '<span class="sg-kv">占 ' + String(pg.used) + '/' + String(pg.cellsPerPage) + ' 格 · 空 ' + String(pg.free) + ' 格 · ' + String(pg.items) + ' 件</span></div>';
            h += '<div class="fh-grid">';
            for (const it of pg.placed) {
                h += '<div class="fh-cell fh-occ" data-type="' + esc(it.type) + '" data-auto="' + (it.auto ? '1' : '0') + '"' +
                    ' data-w="' + String(it.w) + '" data-h="' + String(it.h) + '"' +
                    ' style="grid-row:' + String(it.row + 1) + ' / span ' + String(it.h) + ';grid-column:' + String(it.col + 1) + ' / span ' + String(it.w) + '">' +
                    '<span class="fh-label">' + esc(it.label) + '</span></div>';
            }
            for (let k = 0; k < Math.max(0, pg.free); k++) h += '<div class="fh-cell fh-hole"></div>';
            h += '</div>';
            for (const sp of pg.spilled) {
                h += '<div class="fh-spill"><span>' + esc(sp.label) + '</span><span>' + esc(spillText(sp.why)) + '</span></div>';
            }
            if (pg.crowded) h += '<div class="fh-note">件数 ' + String(pg.items) + ' 还没到 16 件上限，但 16 格已经占满（组件吃多格）。</div>';
            h += '</div>';
        }
        h += '</div>';
        h += '<div class="fh-sec"><h3>台账</h3>';
        if (!(vm.ledger || []).length) h += '<div class="fh-empty">台账还没有记录。</div>';
        for (const e of (vm.ledger || [])) h += '<div class="fh-row"><span>' + esc(e.action) + '</span><span>' + esc(e.detail || DASH) + '</span></div>';
        if (vm.dropped > 0) h += '<div class="fh-dropped">台账挤掉 ' + String(vm.dropped) + ' 条</div>';
        h += '</div></div>';
        return h;
    }
    _bind(el) {
        const self = this;
        el.querySelectorAll('[data-act]').forEach(function (b) {
            b.addEventListener('click', function () {
                const act = b.getAttribute('data-act');
                if (act === 'intake') {
                    const ta = el.querySelector('[data-in="layout"]');
                    self.app.intakeLayout(ta ? ta.value : '');
                    self.app.render();
                } else if (act === 'audit') { self.app.audit(); self.app.render(); }
                else if (act === 'clear') {
                    if (!confirmDestroy({
                        appId: 'freehome',
                        action: '清空桌面布局',
                        what: '当前布局',
                    })) return;
                    self.app.clearLayout(); }
                else if (act === 'clear-ledger') {
                    if (!confirmDestroy({
                        appId: 'freehome',
                        action: '清空台账',
                        what: '布局动作台账',
                    })) return;
                    self.app.clearLedger(); }
            });
        });
    }
}
