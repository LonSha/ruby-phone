/* ========================================================
 * lexiscore-view.js — [v3.50.0] 词法评分案头 · 视图
 * 挂载走 shell.getContentContainer；与号与尖括号走拼装形。
 * ======================================================== */
'use strict';
import { esc } from '../../config/esc-face.js';
import { confirmDestroy } from '../../config/destructive-confirm.js';
import { numeralText } from '../../config/num-face.js';
/* [R27-O13] 命中分数面（只做展示换算，不重算分数）：`score-face.js`。 */
import { scoreFace } from './score-face.js';
const DASH = String.fromCharCode(45, 45);

export class LexiscoreView {
    constructor(app) { this.app = app; this.root = null; this._container = null; this._reviewText = ''; this._exportText = ''; this._goalNote = ''; }
    /* [R30 · 合并第 5 组] _mount(target)：可选宿主容器（memory 的页签体）。同容器复用旧根、
     *   换容器重挂（旧根若属于别的容器就不能再当挂载点，否则页签体里会一片空白）。 */
    _mount(target) {
        const shell = this.app && this.app.shell;
        const container = target || (shell && typeof shell.getContentContainer === 'function' ? shell.getContentContainer() : null);
        if (!container) return null;
        if (this.root && this._container === container) return this.root;
        container.innerHTML = '';
        const root = document.createElement('div');
        root.className = 'ls-root';
        container.appendChild(root);
        this.root = root;
        this._container = container;
        return this.root;
    }
    render(vm, target) {
        const el = this._mount(target || null);
        if (!el) return;
        el.innerHTML = this._html(vm);
        this._bind(el);
    }
    _html(vm) {
        let h = '<div class="ls-wrap">';
        h += '<div class="ls-head">词条 ' + numeralText(vm.readings && vm.readings.entries) + ' · 台账 ' + numeralText(vm.readings && vm.readings.ledger) + '</div>';
        h += '<div class="ls-sec"><h3>收词条（JSON 数组）</h3>' +
            '<textarea class="ls-input" data-in="entries"></textarea>' +
            '<button class="ls-btn" data-act="intake">收下词条</button>' +
            '<button class="ls-btn" data-act="clear">清词条</button>' +
            '<button class="ls-btn" data-act="clear-ledger">清台账</button></div>';
        h += '<div class="ls-sec"><h3>查询（词法兜底）</h3>' +
            '<textarea class="ls-input ls-input-sm" data-in="query"></textarea>' +
            '<button class="ls-btn" data-act="query">查询</button></div>';
        const q = vm.lastQuery;
        if (q) {
            h += '<div class="ls-sec"><h3>上次查询</h3><div class="ls-row"><span>' + esc(q.text || DASH) + '</span><span>切词 ' + numeralText(q.tokens) + ' · 命中 ' + numeralText(q.hits) + '</span></div>';
            /* [R27-O13] 命中列表 + 每条分数：分数来自 `selectEntries` 原样输出，本层不重算。 */
            const sf = scoreFace({ rows: q.rows, tokens: q.tokens, text: q.text });
            h += '<div class="ls-hits" data-score-state="' + esc(sf.state) + '">';
            h += '<div class="ls-hits-line">' + esc(sf.line) + '</div>';
            for (const r of sf.rows) {
                h += '<div class="ls-hit" data-rank="' + String(r.rank) + '">';
                h += '<span class="ls-hit-rank">' + String(r.rank) + '</span>';
                h += '<span class="ls-hit-title">' + esc(r.title) + '</span>';
                h += '<span class="ls-hit-score">' + esc(r.scoreText) + '</span>';
                if (r.pinned) h += '<span class="ls-hit-pin">' + (r.byPinOnly ? '置顶·未过线' : '置顶') + '</span>';
                h += '</div>';
            }
            h += '<div class="ls-hits-note">' + esc(sf.summary) + '</div></div></div>';
        }
        /* [R28-BO13] 进度：体检 / 趋势 / 目标 / 回看 / 导出。读数全由面出，本层只排版。 */
        const ov = this.app.progressOverview();
        const tr = this.app.progressTrend();
        const gl = this.app.progressGoal();
        h += '<div class="ls-sec"><h3>进度</h3>';
        h += '<div class="ls-row" data-progress-state="' + esc(ov.state) + '"><span>' + esc(ov.line) + '</span></div>';
        if (ov.deadTitles && ov.deadTitles.length) {
            h += '<div class="ls-row"><span>没命中过</span><span>' + esc(ov.deadTitles.join(' / ')) + '</span></div>';
        }
        h += '<div class="ls-row" data-trend-state="' + esc(tr.state) + '"><span>' + esc(tr.line) + '</span></div>';
        h += '<div class="ls-row" data-goal-state="' + esc(gl.state) + '"><span>' + esc(gl.line) + '</span></div>';
        h += '<div class="ls-hits-note">' + esc(ov.summary) + '</div>';
        h += '<input class="ls-input ls-input-sm" data-in="goal" placeholder="目标条目数（正数）">';
        h += '<button class="ls-btn" data-act="set-goal">设目标</button>';
        h += '<button class="ls-btn" data-act="review">回看最近一次</button>';
        h += '<button class="ls-btn" data-act="export-progress">导出进度</button>';
        if (this._goalNote) h += '<div class="ls-empty">' + esc(this._goalNote) + '</div>';
        if (this._reviewText) h += '<div class="ls-row"><span>回看</span><span>' + esc(this._reviewText) + '</span></div>';
        for (const ln of String(this._exportText || '').split('\n')) {
            if (ln) h += '<div class="ls-row"><span>' + esc(ln) + '</span></div>';
        }
        if (vm.progressBad) h += '<div class="ls-empty">进度存档读不成形（坏档）：这里显示的是空进度，不是「你没查过」。</div>';
        if (ov.dropped > 0) h += '<div class="ls-empty">已裁掉 ' + numeralText(ov.dropped) + ' 条痕迹（上限：趋势 60 条 / 命中 300 条）。</div>';
        h += '</div>';
        h += '<div class="ls-sec"><h3>台账</h3>';
        if (!(vm.ledger || []).length) h += '<div class="ls-empty">台账还没有记录。</div>';
        for (const e of (vm.ledger || [])) h += '<div class="ls-row"><span>' + esc(e.action) + '</span><span>' + esc(e.detail || DASH) + '</span></div>';
        h += '</div></div>';
        return h;
    }
    _bind(el) {
        const self = this;
        el.querySelectorAll('[data-act]').forEach(function (b) {
            b.addEventListener('click', function () {
                const act = b.getAttribute('data-act');
                if (act === 'intake') {
                    const ta = el.querySelector('[data-in="entries"]');
                    self.app.intakeEntries(ta ? ta.value : '');
                    self.app.render();
                } else if (act === 'query') {
                    const ta = el.querySelector('[data-in="query"]');
                    self.app.query(ta ? ta.value : '');
                    self.app.render();
                } else if (act === 'clear') {
                    if (!confirmDestroy({
                        appId: 'lexiscore',
                        action: '清空评分条目',
                        what: '所有已录入的文本条目',
                    })) return;
                    self.app.clearEntries(); }
                else if (act === 'clear-ledger') {
                    if (!confirmDestroy({
                        appId: 'lexiscore',
                        action: '清空台账',
                        what: '评分动作台账',
                    })) return;
                    self.app.clearLedger(); }
                /* [R28-BO13] 进度三动作：设目标 / 回看 / 导出。回看与导出只留在视图本地，
                 *   不写存档（它们是读数，不是状态）。 */
                else if (act === 'set-goal') {
                    const ta = el.querySelector('[data-in="goal"]');
                    const r = self.app.progressSetGoal(ta ? ta.value : '');
                    self._goalNote = r.ok ? '' : r.line;
                    self.app.render();
                }
                else if (act === 'review') {
                    self._reviewText = self.app.progressReview(1).line;
                    self.app.render();
                }
                else if (act === 'export-progress') {
                    self._exportText = self.app.progressExport();
                    self.app.render();
                }
            });
        });
    }
}
