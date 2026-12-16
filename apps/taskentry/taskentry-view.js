/* ========================================================
 * taskentry-view.js — [v3.65.0 · 拓展计划 X1 第一切片] 任务入口 · 视图
 * 挂载走 shell.getContentContainer；与号/尖括号走拼装形（不在模板串里出现裸尖括号）。
 * 【本视图刻意不做的事】
 *   · 不执行用户 JS、不 eval、不 srcdoc、不建 iframe —— 卡片是**受限声明式**的：
 *     每条靶心只是一行「标签 + 按钮（data-open-app / data-open-tab）」，动作白名单
 *     就两个（open / pin），其余一律不认。
 *   · 不改真实桌面布局：本 App 只做**导航**，桌面图标由 phone/home-screen.js 渲染
 *     （它的分页在 v3.56.0 已定）。「布局修改在真实桌面可见」这条在本切片的落法是
 *     **入口出现在真实桌面**（本 App 进 APPS 表 → renderIconLayout 会渲染它），
 *     而不是让本 App 去改桌面 —— 案头布局（apps/freehome）只管 fh_layout 键，
 *     与真实桌面是两套，混为一谈会做出一个「只在预览里生效」的假功能。
 * ======================================================== */
'use strict';
import { esc } from '../../config/esc-face.js';
const DASH = String.fromCharCode(45, 45);
/* [v4.109.0 · R13-O6] 空态四态（统一属性常量）。 */
import { FACE_ATTR } from '../../config/empty-face.js';
export class TaskentryView {
    constructor(app) { this.app = app; this.root = null; }
    _mount() {
        if (this.root) return this.root;
        const shell = this.app && this.app.shell;
        const container = shell && typeof shell.getContentContainer === 'function' ? shell.getContentContainer() : null;
        if (!container) return null;
        container.innerHTML = '';
        const root = document.createElement('div');
        root.className = 'te-root';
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
    _head(vm) {
        const r = vm.readings || {};
        let h = '<div class="te-head">';
        h += '<div class="te-readings">卡 ' + String(r.cards) + ' / 可用 ' + String(r.usableCards) +
            ' · 靶心 ' + String(r.targets) + '（带页签 ' + String(r.withTab) + ' · 只到 App ' + String(r.appOnly) + '）</div>';
        h += '<div class="te-state">收藏 ' + esc(vm.pinState) + (r.pins ? '（' + String(r.pins) + '）' : '') +
            ' · 最近使用 ' + esc(vm.recentState) + (r.recent ? '（' + String(r.recent) + '）' : '') + '</div>';
        h += '</div>';
        /* 页签真源覆盖 + 自检：把「这张表管到多少 App」和「表自身有没有问题」摆出来。
         *   自检有问题时不隐藏（本仓口径：不报错、只错结果是最贵的形态）。 */
        const ts = vm.tabSource || {};
        h += '<div class="te-source"><span class="te-source-note">' + esc(ts.note || '') + '</span>' +
            '<span class="te-source-read">页签真源 ' + String(ts.apps || 0) + ' 个 App / ' + String(ts.tabs || 0) + ' 个页签</span></div>';
        const sc = vm.selfCheck || {};
        const probs = sc.problems || [];
        h += '<div class="te-selfcheck' + (probs.length ? ' te-selfcheck-bad' : '') + '">' +
            (probs.length ? ('自检 ' + String(probs.length) + ' 项：' + esc(probs.slice(0, 3).join('；'))) : '自检通过') + '</div>';
        return h;
    }
    _filters(vm) {
        const caps = [['all', '全部'], ['usable', '能用'], ['withTab', '能定位页签'], ['appOnly', '只到 App']];
        let h = '<div class="te-caps">';
        for (const c of caps) {
            const on = vm.cap === c[0] ? ' te-cap-on' : '';
            h += '<button class="te-cap' + on + '" data-cap="' + esc(c[0]) + '">' + esc(c[1]) + '</button>';
        }
        return h + '</div>';
    }
    /**
     * [v4.00.0 · R3-O7] 跨 App 媒体任务段（生图/语音的中断续用）。
     *   五档计数 + 按态列表；**板读不到与板为空必须分得开**：
     *     ready=false ⇒ 降级说明（宿主早期/无壳环境）；ready=true 且 total=0 ⇒ 真的没有任务。
     *   取消入口不在本段：取消是各 App 自己的在飞任务（微信生图在气泡上），
     *   本段只做**跨 App 汇总可见性**，不抢 App 的动作权。
     */
    /**
     * [P4-12] 待办与任务段：两源（日程 / 打卡）按今天分四栏。
     *   为什么不把四栏合成一列表：逾期与「之后」在处置上相反（前者要补，后者等），
     *   合栏等于把「已经欠了」写成「还没到」。
     *   为什么每源各带归因：读不到的那一面必须与「读了确实没有」分得开
     *   （两者的处置相反：前者等挂缓存 / 等装表，后者什么都不用做）。
     *   本段不带动作：跳转是各 App 自己的入口职责，本 App 只做跨 App 可见性。
     */
    _todo(vm) {
        const b = vm.todo || {};
        const labels = b.labels || {};
        const bl = labels.buckets || {};
        let h = '<div class="te-todo" title="' + esc(b.line || '') + '">';
        h += '<h3>待办与任务</h3>';
        if (b.state === 'no-sources') {
            h += '<div class="te-empty">' + esc(b.line || '待办与任务：两源都没读到') + '</div>';
            return h + '</div>';
        }
        const wt = b.whyText || {};
        const gaps = [];
        if (wt.agenda) gaps.push('日程：' + wt.agenda);
        if (wt.punch) gaps.push('打卡：' + wt.punch);
        h += '<div class="te-todo-sum">' + esc(b.line || '') + '</div>';
        if (gaps.length) h += '<div class="te-todo-gap">' + esc(gaps.join(' · ')) + '</div>';
        const counts = b.counts || {};
        const groups = b.buckets || {};
        let any = false;
        for (const k of ['overdue', 'today', 'later', 'undated']) {
            const list = groups[k] || [];
            if (!list.length) continue;
            any = true;
            /* 栏头写**全量计数**，不写本栏渲染了几行 —— 截断只影响显示。 */
            const total = Number(counts[k] || 0) || list.length;
            h += '<div class="te-todo-col te-todo-' + esc(k) + '">' +
                '<div class="te-todo-head">' + esc(bl[k] || k) + '（' + String(total) + '）</div>';
            for (const row of list) {
                /* 没有日期的行写「—」而不是留空：留空与「日键是空串」在屏上分不开。 */
                h += '<div class="te-todo-row"><span class="te-todo-src">' + esc(row.sourceText || '') +
                    '</span><span class="te-todo-title">' + esc(row.title || '') +
                    '</span><span class="te-todo-day">' + esc(row.dayKey || '—') +
                    (row.whyText ? (' · ' + esc(row.whyText)) : '') + '</span></div>';
            }
            h += '</div>';
        }
        if (!any) h += '<div class="te-empty">已读到的面里没有待办。</div>';
        return h + '</div>';
    }
    _media(vm) {
        const m = vm.media || {};
        let h = '<div class="te-media"><h3>生成任务</h3>';
        if (!m.ready) {
            h += '<div class="te-empty">' + esc(m.reason || '任务面读取失败') + '</div>';
            return h + '</div>';
        }
        const c = m.counts || {};
        const flight = Number(c.waiting || 0) + Number(c.running || 0);
        h += '<div class="te-media-counts">' +
            '等待 ' + String(c.waiting || 0) + ' · 生成中 ' + String(c.running || 0) +
            ' · 可播放 ' + String(c.playable || 0) + ' · 失败 ' + String(c.failed || 0) +
            ' · 待核 ' + String(c.review || 0) + ' · 已取消 ' + String(c.cancelled || 0) +
            (flight ? ('　<span class="te-media-live">在飞 ' + String(flight) + '</span>') : '') +
            '</div>';
        if (!m.total) {
            h += '<div class="te-empty">没有进行中的生成。</div>';
            return h + '</div>';
        }
        const order = [['waiting', '排队等待'], ['running', '生成中'], ['playable', '可播放'],
            ['failed', '失败可重试'], ['review', '结果待核'], ['cancelled', '已取消']];
        const groups = m.groups || {};
        for (const pair of order) {
            const list = groups[pair[0]] || [];
            if (!list.length) continue;
            h += '<div class="te-media-group"><div class="te-media-head">' + esc(pair[1]) +
                '（' + String(list.length) + '）</div>';
            for (const t of list) {
                h += '<div class="te-media-row"><span class="te-media-title">' + esc(t.title || '') +
                    '</span><span class="te-media-app">' + esc(t.app || '') + ' · ' + esc(t.kind || '') +
                    '</span>' + (t.hasResult ? '<span class="te-media-has">已有成果</span>' : '') + '</div>';
            }
            h += '</div>';
        }
        return h + '</div>';
    }
    /** 一张卡：标题 + 每条靶心一行（页签状态如实标，不可用说清原因）。 */
    _card(row, vm) {
        const cap = esc(row.capability || 'app-only');
        let h = '<div class="te-card te-cap-' + cap + '">';
        h += '<div class="te-card-head"><span class="te-card-label">' + esc(row.label) + '</span>' +
            '<span class="te-card-why">' + (row.usable ? esc(row.hint) : esc(row.why || 'unusable')) + '</span>' +
            '<button class="te-pin" data-pin="' + esc(row.id) + '">' + (vm.pinIds && vm.pinIds.indexOf(row.id) >= 0 ? '已收藏' : '收藏') + '</button></div>';
        for (const t of (row.targets || [])) {
            const dis = t.usable ? '' : ' disabled';
            /* [R29-DM4 接线] 「只到 App」不解释等于把原因藏起来：页签真源在不在走
             *   `app.tabSourceOf(appId)`（内核对表，视图不自己判）。真源在却说不出页签 ⇒ 是
             *   这条靶心没定位到；真源不在 ⇒ 这个 App 根本还没登记页签。两种话说两句。 */
            let srcNote = '';
            if (!t.tab) {
                let ts = null;
                try { ts = this.app.tabSourceOf?.(t.appId) || null; } catch (_e) { ts = null; }
                if (ts && ts.known === false) srcNote = '（该 App 无页签真源）';
                else if (ts && ts.known === true) {
                    srcNote = '（该 App 有页签真源' + (Array.isArray(ts.tabs) && ts.tabs.length ? '：' + ts.tabs.join('/') : '') + '）';
                }
            }
            h += '<div class="te-target' + (t.usable ? '' : ' te-target-bad') + '">' +
                '<span class="te-target-name">' + esc(t.appId) + (t.tab ? ' · ' + esc(t.tab) : '') + '</span>' +
                '<span class="te-target-note">' + esc(t.note || DASH) + '</span>' +
                '<span class="te-target-tab">' + esc(t.tab ? ('页签 ' + t.tabState) : ('只到 App' + srcNote)) + '</span>' +
                '<button class="te-open" data-open-app="' + esc(t.appId) + '"' +
                (t.tab ? ' data-open-tab="' + esc(t.tab) + '"' : '') + dis + '>打开</button>' +
                '</div>';
        }
        return h + '</div>';
    }
    _html(vm) {
        let h = '<div class="te-wrap">';
        h += this._head(vm);
        h += this._filters(vm);
        /* [v4.00.0 · R3-O7] 生成任务段在收藏之上：用户点开入口首先要知道「有什么在跑」。 */
        /* [P4-12] 待办与任务在生成任务之上：用户点开入口第一件想知道的是「今天还剩什么」。 */
        h += this._todo(vm);
        h += this._media(vm);
        h += '<div class="te-pinned"><h3>收藏（按你摆的顺序）</h3>';
        if (!(vm.pinned || []).length) h += '<div class="te-empty" ' + FACE_ATTR + '="no-data" data-face="empty">还没有收藏。在下面任何一张卡上点「收藏」。</div>';
        for (const p of (vm.pinned || [])) {
            h += '<div class="te-target"><span class="te-target-name">' + esc(p.label) + '</span>' +
                '<span class="te-target-note">' + esc(p.tab || '整张卡') + '</span>' +
                '<button class="te-open" data-open-app="' + esc(p.appId) + '"' + (p.tab ? ' data-open-tab="' + esc(p.tab) + '"' : '') + '>打开</button>' +
                '<button class="te-unpin" data-pin="' + esc(p.appId) + '">取消</button></div>';
        }
        if ((vm.pinOrphans || []).length) h += '<div class="te-orphan">收藏里另 ' + String(vm.pinOrphans.length) + ' 条不在任何卡上（如实保留，不编卡）</div>';
        h += '</div>';
        h += '<div class="te-cards">';
        if (!(vm.rows || []).length) h += '<div class="te-empty">当前筛选下没有卡。</div>';
        /* [v3.99.0 · R3-O9] 首屏与工具区分列：分组读数来自 config/desk-focus.js 的 focusOf
         *   （本视图不自己归类）。隐藏开关是**显示意图**：不删任何数据（台账与收藏一字不动）。 */
        const fo = vm.focus || {};
        const rows = (vm.rows || []);
        const byId = {};
        for (const r of rows) byId[r.id] = r;
        /* [v3.99.1] 顺序跟随内核：按 fo.focus / fo.tools 的输出顺序投影行，
         *   而非按 vm.rows 原序做成员过滤（内核排序若不落到视图，排序等于没排）。 */
        const brief = (fo.focus || []).map(function (x) { return byId[x.id]; }).filter(Boolean);
        const desks = (fo.tools || []).map(function (x) { return byId[x.id]; }).filter(Boolean);
        /* [v3.99.1] 成功的分组读数即使两档都为空也尊重（全部隐藏时如实显示空分组 + 恢复入口），
         *   不再回落原始卡列表——那会重显已被用户隐藏的卡且丢失恢复按钮。 */
        if (fo.ok) {
            h += this._group('[首屏] 默认聚焦（' + String(brief.length) + '）', brief, vm, 'focus');
            h += this._group('[工具区] 案头（' + String(desks.length) + '）', desks, vm, 'tools');
            if ((fo.hidden || []).length) {
                h += '<div class="te-orphan">按需隐藏 ' + String(fo.hidden.length) + ' 张（只不显示，数据仍在）</div>';
                for (const hd of (fo.hidden || [])) {
                    h += '<div class="te-target"><span class="te-target-name">' + esc(hd.label) + '</span>' +
                        '<button class="te-open" data-unhide="' + esc(hd.id) + '">恢复显示</button></div>';
                }
            }
        } else {
            for (const row of rows) h += this._card(row, vm);
        }
        h += '</div>';
        h += '<div class="te-recent"><h3>最近使用</h3>';
        if (vm.recentState !== 'ok') {
            /* [R13-O6] 源把「读不出」与「还没有记录」压成同一句（本件注释里自己都写着两件事）。 */
            const notEmpty = vm.recentState !== 'empty';
            h += '<div class="te-empty" ' + FACE_ATTR + '="' + (notEmpty ? 'read-failed' : 'no-data')
                + '" data-face="' + (notEmpty ? 'absent' : 'empty') + '">'
                + (notEmpty ? '最近使用读不出来（这不等于你还没用过）' : '最近使用还没有记录。')
                + '（' + esc(vm.recentState) + '）。</div>';
        }
        for (const r of (vm.recent || [])) {
            h += '<div class="te-target"><span class="te-target-name">' + esc(r.appId) + '</span>' +
                '<span class="te-target-note">' + String(r.count) + ' 次</span>' +
                (r.routed ? '<button class="te-open" data-open-app="' + esc(r.appId) + '">打开</button>' : '<span class="te-stale">已下线</span>') +
                '</div>';
        }
        if ((vm.recentStale || []).length) h += '<div class="te-orphan">另有 ' + String(vm.recentStale.length) + ' 条已去不了（历史读数，不当最近使用摆出）</div>';
        h += '</div>';
        /* [R29-DM5] 隐藏名单（taskentry-app.hiddenCards）：显示意图的真源是 App 那一份，
         *   视图不再自己从 face 里数一遍。条数如实报，读不出来就说读不出来。 */
        let hidIds = null;
        try { hidIds = this.app.hiddenCards(); } catch (_e) { hidIds = null; }
        h += '<div class="te-orphan" data-te-hidden="' + (hidIds ? String(hidIds.length) : 'absent') + '">'
            + (hidIds ? ('隐藏名单 ' + String(hidIds.length) + ' 条（只不显示，数据仍在）') : '隐藏名单读不出来（不是零张）') + '</div>';
        h += '<div class="te-ledger"><h3>台账</h3>';
        if (!(vm.ledger || []).length) h += '<div class="te-empty" ' + FACE_ATTR + '="no-data" data-face="empty">台账还没有记录。</div>';
        for (const e of (vm.ledger || []).slice(0, 20)) h += '<div class="te-row"><span>' + esc(e.action) + '</span><span>' + esc(e.detail || DASH) + '</span></div>';
        if (vm.dropped > 0) h += '<div class="te-orphan">台账挤掉 ' + String(vm.dropped) + ' 条</div>';
        h += '</div></div>';
        return h;
    }
    /**
     * [v3.99.0 · R3-O9] 一档卡列表（标题 + 逐卡渲染）。
     *   两档共用同一张卡渲染（卡片模板只有一份），只有标题与隐藏按钮不同。
     */
    _group(title, rows, vm, kind) {
        let h = '<div class="te-group te-group-' + esc(kind) + '"><h3>' + esc(title) + '</h3>';
        if (!rows.length) h += '<div class="te-empty">这一档下没有卡。</div>';
        for (const row of rows) {
            h += this._card(row, vm);
            h += '<button class="te-hide" data-hide="' + esc(row.id) + '">隐藏这张卡</button>';
        }
        h += '</div>';
        return h;
    }
    _bind(el) {
        const self = this;
        /* 动作白名单**只有两个**：cap（筛选，纯视图态）/ open（派发）/ pin（收藏）。
         *   其余 data-* 一律不认 —— 受限声明式卡片的意思就是「认得出的动作是有限的」。 */
        el.querySelectorAll('[data-cap]').forEach(function (b) {
            b.addEventListener('click', function () { self.app.setCap(b.getAttribute('data-cap')); });
        });
        el.querySelectorAll('[data-open-app]').forEach(function (b) {
            b.addEventListener('click', function () {
                self.app.openTarget(b.getAttribute('data-open-app'), b.getAttribute('data-open-tab'));
            });
        });
        el.querySelectorAll('[data-pin]').forEach(function (b) {
            b.addEventListener('click', function () { self.app.toggleCard(b.getAttribute('data-pin')); });
        });
        /* [v3.99.0 · R3-O9] 按卡隐藏 / 恢复显示：动作白名单从三个变五个（仍然有限）。 */
        el.querySelectorAll('[data-hide]').forEach(function (b) {
            b.addEventListener('click', function () { self.app.hideCard(b.getAttribute('data-hide'), true); });
        });
        el.querySelectorAll('[data-unhide]').forEach(function (b) {
            b.addEventListener('click', function () { self.app.hideCard(b.getAttribute('data-unhide'), false); });
        });
    }
}