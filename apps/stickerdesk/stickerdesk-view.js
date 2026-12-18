/* ========================================================
 * stickerdesk-view.js — [v3.50.0] 表情包册案头 · 视图
 * 挂载走 shell.getContentContainer；与号与尖括号走拼装形；零外链加载（不出图）。
 * ======================================================== */
'use strict';
import { esc } from '../../config/esc-face.js';
import { confirmDestroy } from '../../config/destructive-confirm.js';
import { numeralText } from '../../config/num-face.js';
const DASH = String.fromCharCode(45, 45);

export class StickerdeskView {
    constructor(app) { this.app = app; this.root = null; this._container = null; }
    _mount(target) {
        /* [R30 · 第 12 组] 收可选宿主容器：宿主把页签体节点传进来就地渲染；
         *   换容器时重挂 root（旧写法缓存 this.root 且只认 shell 容器 —— 宿主换屏会画到整机上）。 */
        const shell = this.app && this.app.shell;
        const container = target || (shell && typeof shell.getContentContainer === 'function' ? shell.getContentContainer() : null);
        if (!container) return null;
        if (this.root && this._container === container) return this.root;
        container.innerHTML = '';
        const root = document.createElement('div');
        root.className = 'sd-root';
        container.appendChild(root);
        this.root = root;
        this._container = container;
        return this.root;
    }
    render(vm, target) {
        const el = this._mount(target);
        if (!el) return;
        el.innerHTML = this._html(vm);
        this._bind(el);
    }
    _html(vm) {
        const r = vm.readings || {};
        let h = '<div class="sd-wrap">';
        h += '<div class="sd-head">册 ' + numeralText(r.stickers) + ' / 余 ' + numeralText(r.stickersLeft) + ' · 分类 ' + numeralText(r.categories) + ' · 未分类 ' + numeralText(r.uncategorized) + '</div>';
        h += '<div class="sd-sec"><h3>收文本（每行一条：名称 URL）</h3>' +
            '<textarea class="sd-input" data-in="text"></textarea>' +
            '<button class="sd-btn" data-act="intake">解析收下</button>' +
            '<button class="sd-btn" data-act="clear">清空册</button>' +
            '<button class="sd-btn" data-act="clear-ledger">清台账</button>';
        const li = vm.lastIntake;
        if (li) h += '<div class="sd-intake">新增 ' + numeralText(li.added) + ' · 拒收 ' + numeralText(li.rejected ? li.rejected.length : 0) + '</div>';
        h += '</div>';
        h += '<div class="sd-sec"><h3>册（前 50 条）</h3>';
        const rows = (vm.stickers || []).slice(0, 50);
        if (!rows.length) h += '<div class="sd-empty">册还是空的。</div>';
        for (const s of rows) h += '<div class="sd-row"><span>' + esc(s.name) + '</span><span class="sd-url">' + esc((s.url || '').slice(0, 42)) + '</span><span>' + esc(s.categoryId || '未分类') + '</span></div>';
        h += '</div>';
        h += '<div class="sd-sec"><h3>台账</h3>';
        if (!(vm.ledger || []).length) h += '<div class="sd-empty">台账还没有记录。</div>';
        for (const e of (vm.ledger || [])) h += '<div class="sd-row"><span>' + esc(e.action) + '</span><span>' + esc(e.detail || DASH) + '</span></div>';
        if (vm.dropped > 0) h += '<div class="sd-dropped">台账挤掉 ' + String(vm.dropped) + ' 条</div>';
        h += this._sdPassHtml();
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
                    self.app.intakeText(ta ? ta.value : '');
                    self.app.render();
                } else if (act === 'clear') {
                    if (!confirmDestroy({
                        appId: 'stickerdesk',
                        action: '清空全部表情',
                        what: '所有已贴进来的表情',
                    })) return;
                    self.app.clearAll(); }
                else if (act === 'clear-ledger') {
                    if (!confirmDestroy({
                        appId: 'stickerdesk',
                        action: '清空台账',
                        what: '表情册动作台账',
                    })) return;
                    self.app.clearLedger(); }
            });
        });
        this._bindSdPassEvents(el);
    }
    /* ========== [R29-SD1] 表情包册 · 第二遍面（分类收/改名/解散/移动） ========== */
    _sdPassState() {
        if (!this._sdPassObj || typeof this._sdPassObj !== 'object') {
            this._sdPassObj = { source: '', keyword: '', page: 1, size: 6, note: '', exported: null };
        }
        return this._sdPassObj;
    }
    _sdPassHtml() {
        const st = this._sdPassState();
        let r = null;
        try { r = this.app.sdPassReadings(st); } catch (_e) { return ''; }
        if (!r) return '';
        let h = '<div class="sd-pass-sec"><h3>第二遍读数（四个源）</h3>';
        h += '<div class="sd-pass-receipt is-' + esc(r.receipt.state) + '">' + esc(r.receipt.line) + '</div>';
        h += '<div class="sd-pass-sources">';
        for (const s of r.collected.sources) {
            const line = s.present ? ('检查 ' + String(s.checked) + ' · 问题 ' + String(s.problemCount)) : '没取到读数';
            h += '<div class="sd-pass-src' + (s.present ? '' : ' is-miss') + '"><b>' + esc(s.label) + '</b><span>' + esc(line) + '</span></div>';
        }
        h += '</div>';
        h += '<div class="sd-pass-row">';
        h += '<input class="sd-pass-input" id="sd-pass-kw" placeholder="按关键词筛问题" value="' + esc(st.keyword) + '" />';
        h += '<select class="sd-pass-input" id="sd-pass-source"><option value="">全部来源</option>';
        for (const s of r.collected.sources) {
            h += '<option value="' + esc(s.id) + '"' + (st.source === s.id ? ' selected' : '') + '>' + esc(s.label) + '</option>';
        }
        h += '</select>';
        h += '<button class="sd-btn" id="sd-pass-apply">筛</button>';
        h += '<button class="sd-btn" id="sd-pass-clear">清条件</button>';
        h += '<button class="sd-btn" id="sd-pass-export">导出</button>';
        h += '</div>';
        if (r.page.total > 0) {
            h += '<div class="sd-pass-list">';
            for (const it of r.page.items) {
                h += '<div class="sd-pass-item"><span>' + esc(it.sourceLabel) + ' #' + esc(it.index) + '</span>' + esc(it.text) + '</div>';
            }
            h += '</div>';
        } else {
            h += '<div class="sd-pass-note">这一页没有待修条目（共 ' + esc(r.page.total) + ' 条）。</div>';
        }
        h += '<div class="sd-pass-row">';
        h += '<button class="sd-btn" id="sd-pass-prev">上一页</button>';
        h += '<span class="sd-pass-note">第 ' + esc(r.page.page) + '/' + esc(r.page.pages) + ' 页 · 共 ' + esc(r.page.total) + ' 条</span>';
        h += '<button class="sd-btn" id="sd-pass-next">下一页</button>';
        h += '</div>';
        h += '<div class="sd-pass-row">';
        for (const g of r.groups.bySource) {
            h += '<span class="sd-pass-chip">' + esc(g.label) + ' ' + esc(g.count) + '</span>';
        }
        h += '</div>';
        h += '<div class="sd-pass-note">册 ' + esc(r.readings.stickers) + ' 条 · 分类 ' + esc(r.readings.categories) + ' 个 · 未分类 ' + esc(r.readings.uncategorized) + '</div>';
        if (r.recent.length) {
            h += '<div class="sd-pass-list">';
            for (const e of r.recent) {
                h += '<div class="sd-pass-item"><span>' + esc(e.action) + '</span>' + esc(e.detail) + '</div>';
            }
            h += '</div>';
        }
        h += '<div class="sd-pass-row">';
        h += '<input class="sd-pass-input" id="sd-pass-cat-json" placeholder="分类 JSON 数组" value="" />';
        h += '<button class="sd-btn" id="sd-pass-intake-go">收分类</button>';
        h += '</div>';
        h += '<div class="sd-pass-row">';
        h += '<input class="sd-pass-input" id="sd-pass-cat-id" placeholder="分类 id" value="" />';
        h += '<input class="sd-pass-input" id="sd-pass-cat-name" placeholder="新名字" value="" />';
        h += '<button class="sd-btn" id="sd-pass-rename-go">改名</button>';
        h += '<button class="sd-btn" id="sd-pass-dissolve-go">解散</button>';
        h += '</div>';
        h += '<div class="sd-pass-row">';
        h += '<input class="sd-pass-input" id="sd-pass-ids" placeholder="表情 id（逗号分隔）" value="" />';
        h += '<input class="sd-pass-input" id="sd-pass-target" placeholder="目标分类 id" value="" />';
        h += '<button class="sd-btn" id="sd-pass-move-go">移动</button>';
        h += '</div>';
        if (st.note) h += '<div class="sd-pass-note">' + esc(st.note) + '</div>';
        if (st.exported && st.exported.ok) h += '<pre class="sd-pass-export">' + esc(st.exported.text) + '</pre>';
        try {
            const stg = this.app.sdPassStanding();
            h += '<div class="sd-pass-note">面自检：' + (stg.ok ? ('通过（' + esc(stg.checks) + ' 条）') : ('未通过（' + esc((stg.problems || []).join('；')) + '）')) + '</div>';
        } catch (_e2) { }
        h += '</div>';
        return h;
    }
    _bindSdPassEvents(el) {
        const st = this._sdPassState();
        const self = this;
        const on = function (id, fn) {
            const node = el.querySelector('#' + id);
            if (node) node.addEventListener('click', fn);
        };
        const val = function (id) {
            const node = el.querySelector('#' + id);
            return node ? String(node.value || '') : '';
        };
        on('sd-pass-apply', function () {
            st.keyword = val('sd-pass-kw');
            st.source = val('sd-pass-source');
            st.page = 1;
            st.note = '';
            st.exported = null;
            self.app.render();
        });
        on('sd-pass-clear', function () {
            st.keyword = '';
            st.source = '';
            st.page = 1;
            st.note = '';
            st.exported = null;
            self.app.render();
        });
        on('sd-pass-export', function () {
            st.exported = self.app.exportSdPass(st);
            self.app.render();
        });
        on('sd-pass-prev', function () {
            st.page = Math.max(1, Number(st.page) - 1);
            self.app.render();
        });
        on('sd-pass-next', function () {
            st.page = Number(st.page) + 1;
            self.app.render();
        });
        on('sd-pass-intake-go', function () {
            const res = self.app.sdPassIntakeCategories(val('sd-pass-cat-json'));
            st.note = res && res.ok ? ('已收下 ' + String(res.categories) + ' 个分类') : ('没收成' + (res && res.why ? ('（' + String(res.why) + '）') : ''));
            self.app.render();
        });
        on('sd-pass-rename-go', function () {
            const res = self.app.sdPassRename(val('sd-pass-cat-id'), val('sd-pass-cat-name'));
            st.note = res && res.ok ? '分类已改名' : ('没改上' + (res && res.why ? ('（' + String(res.why) + '）') : ''));
            self.app.render();
        });
        on('sd-pass-dissolve-go', function () {
            const res = self.app.sdPassDissolve(val('sd-pass-cat-id'));
            st.note = res && res.ok ? '分类已解散' : ('没散掉' + (res && res.why ? ('（' + String(res.why) + '）') : ''));
            self.app.render();
        });
        on('sd-pass-move-go', function () {
            const res = self.app.sdPassMove(val('sd-pass-ids'), val('sd-pass-target'));
            st.note = res && res.ok ? ('已移动 ' + String(res.moved) + ' 条表情') : ('没挪成' + (res && res.why ? ('（' + String(res.why) + '）') : ''));
            self.app.render();
        });
    }
}
