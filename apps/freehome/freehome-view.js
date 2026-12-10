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
    constructor(app) { this.app = app; this.root = null; this._exportText = ''; this._lockMsg = ''; }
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
    /* ---------- [R28-EO4] 锁屏卡：卡面 / 摘要 / 通知 / 隐私开关 / 解锁 / 降级 ---------- */
    /* 读数全部由 App 侧经面算好，本函数只排布与上色；没有一个数在这里算。 */
    _htmlLock(lock) {
        const L = lock || {};
        const card = L.card || { rows: [], missing: [], state: 'bad-input', line: '锁屏读不到' };
        const sum = L.summary || { state: 'absent', line: '' };
        const notifs = L.notifs || { rows: [], total: 0, mode: 'hide', state: 'unreadable', line: '通知读不到' };
        const priv = L.privacy || { mode: 'hide', ok: false, line: '' };
        const deg = L.degrade || { state: 'none', line: '' };
        let h = '<div class="fh-sec fh-lock" data-lock="1">';
        h += '<div class="fh-head"><span class="fh-face">锁屏卡</span>' +
            '<span class="sg-kv">' + esc(deg.state === 'none' ? '可用' : deg.state) + '</span></div>';
        h += '<div class="fh-lock-rows">';
        for (const r of card.rows) {
            const tone = r.state === 'ok' ? 'fh-lk-ok' : (r.state === 'stale' ? 'fh-lk-stale' : 'fh-lk-miss');
            h += '<div class="fh-lock-row ' + tone + '" data-row="' + esc(r.id) + '">' + esc(r.text || ('（' + r.id + ' 缺）')) + '</div>';
        }
        if (!card.rows.length) h += '<div class="fh-empty">' + esc(card.line || '锁屏读不到') + '</div>';
        h += '</div>';
        h += '<div class="fh-note">' + esc(sum.line || '') + '</div>';
        h += '<div class="fh-lock-sec"><h4>通知</h4><div class="fh-note">' + esc(notifs.line || '') + '</div>';
        for (const n of notifs.rows.slice(0, 6)) {
            h += '<div class="fh-lock-notif' + (n.hidden ? ' fh-lk-hidden' : '') + '">' + esc(n.title) + '：' + esc(n.text) + '</div>';
        }
        h += '</div>';
        h += '<div class="fh-lock-sec"><h4>隐私</h4><div class="fh-row">' +
            '<button class="fh-btn" data-act="lk-priv" data-key="hide">隐藏内容' + (priv.mode === 'hide' ? '（当前）' : '') + '</button>' +
            '<button class="fh-btn" data-act="lk-priv" data-key="show">显示内容' + (priv.mode === 'show' ? '（当前）' : '') + '</button></div>' +
            '<div class="fh-note">' + esc(priv.line) + '</div></div>';
        h += '<div class="fh-lock-sec"><h4>解锁</h4>' +
            '<button class="fh-btn" data-act="lk-unlock" data-key="swipe-up">上滑解锁</button>' +
            '<button class="fh-btn" data-act="lk-unlock" data-key="tap">点一下（不该解锁）</button>' +
            '<div class="fh-note">只有明确的上滑算解锁；隐私开关拦的是内容显示，不拦解锁。</div></div>';
        h += '<div class="fh-note">' + esc(deg.line) + '</div>';
        if (this._lockMsg) h += '<div class="fh-note fh-flash">' + esc(this._lockMsg) + '</div>';
        h += '</div>';
        return h;
    }
    _html(vm) {
        const r = vm.readings || {};
        let h = '<div class="fh-wrap">';
        const gf = gridFaceOf(vm.layout, null);
        h += '<div class="fh-head"><span class="fh-face">' + esc(vm.layout ? '已收布局' : '还没收过布局') + '</span>' +
            '<span class="sg-kv">页 ' + numeralText(r.pages) + ' / 余 ' + numeralText(r.pagesLeft) + ' · app ' + numeralText(r.apps) + ' · 夹 ' + numeralText(r.folders) + ' · 组件 ' + numeralText(r.widgets) + '</span></div>';
        h += '<div class="fh-gridsum">' + esc(gridSummaryOf(gf)) + '</div>';
        h += this._htmlLock(vm.lock);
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
        /* [R28-BO14] 单件编辑：加 / 挪 / 删 / 整理 / dock / 导出 / 撤销。
         *   编辑读数与失败原因全部来自 `layout-edit-face.js`，本层只排版。 */
        h += '<div class="fh-sec"><h3>编辑布局</h3>';
        if (!vm.layout) h += '<div class="fh-empty">先收一份布局再改 —— 现在没有布局可编辑。</div>';
        h += '<input class="fh-input" data-in="edit-id" placeholder="件 id（挪 / 删用）">';
        h += '<input class="fh-input" data-in="edit-app" placeholder="新增件的 appId（加件用）">';
        h += '<input class="fh-input" data-in="edit-page" placeholder="页 id（留空=第一页）">';
        h += '<button class="fh-btn" data-act="add-item">加一件</button>';
        h += '<button class="fh-btn" data-act="move-item">挪到该页空位</button>';
        h += '<button class="fh-btn" data-act="remove-item">删这件</button>';
        h += '<button class="fh-btn" data-act="compact-page">整理该页</button>';
        h += '<input class="fh-input" data-in="dock" placeholder="dock 件 id（空格分隔，最多 4）">';
        h += '<button class="fh-btn" data-act="set-dock">设 dock</button>';
        h += '<button class="fh-btn" data-act="export-layout">导出布局</button>';
        h += '<button class="fh-btn" data-act="undo-layout">撤销一步</button>';
        if (vm.edit) {
            h += '<div class="fh-row" data-edit="' + (vm.edit.ok ? (vm.edit.noop ? 'noop' : 'ok') : 'fail') + '">' +
                '<span>' + esc(vm.edit.action) + '</span><span>' + esc(vm.edit.line || '') + '</span></div>';
        }
        for (const ln of String(this._exportText || '').split('\n')) {
            if (ln) h += '<div class="fh-row"><span>' + esc(ln) + '</span></div>';
        }
        if (!vm.canUndo) h += '<div class="fh-note">撤销栈是空的：这个会话里还没有改过布局。</div>';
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
        /* [R28-BO14] 编辑卡有多个输入框：收敛成一个取值口，避免每处重复 querySelector。 */
        const val = (key) => {
            const node = el.querySelector('[data-in="' + key + '"]');
            return (node && typeof node.value === 'string') ? node.value.trim() : '';
        };
        el.querySelectorAll('[data-act]').forEach(function (b) {
            b.addEventListener('click', function () {
                const act = b.getAttribute('data-act');
                if (act === 'intake') {
                    const ta = el.querySelector('[data-in="layout"]');
                    self.app.intakeLayout(ta ? ta.value : '');
                    self.app.render();
                } else if (act === 'lk-priv') {
                    /* [R28-EO4] 隐私开关：动作先经面归一，认不出的值回落到 hide 并如实回报。 */
                    const r = self.app.setLockPrivacy(b.getAttribute('data-key'));
                    self._lockMsg = r.line;
                    self.app.render();
                } else if (act === 'lk-unlock') {
                    /* [R28-EO4] 解锁：只有上滑算解锁；本视图不自己判「算不算」。 */
                    const u = self.app.lockUnlock(b.getAttribute('data-key'));
                    self._lockMsg = u.line;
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
                /* [R28-BO14] 七个编辑动作：全部走 App 出口，编辑读数由面给。 */
                else if (act === 'add-item') {
                    const appId = val('edit-app');
                    const pageId = val('edit-page');
                    self.app.addItem({ id: appId, type: 'app', appId: appId, pageId: pageId });
                    self.app.render();
                }
                else if (act === 'move-item') {
                    self.app.moveItem(val('edit-id'), { pageId: val('edit-page') });
                    self.app.render();
                }
                else if (act === 'remove-item') {
                    self.app.removeItem(val('edit-id'));
                    self.app.render();
                }
                else if (act === 'compact-page') {
                    self.app.compactPage(val('edit-page'));
                    self.app.render();
                }
                else if (act === 'set-dock') {
                    self.app.dockSet(val('dock').split(/\s+/));
                    self.app.render();
                }
                else if (act === 'export-layout') {
                    const ex = self.app.exportLayout();
                    self._exportText = ex.ok ? [ex.text, ex.json].join('\n') : '';
                    self.app.render();
                }
                else if (act === 'undo-layout') {
                    self.app.undoLayout();
                    self.app.render();
                }
            });
        });
    }
}
