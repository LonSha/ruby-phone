/* ========================================================
 * accounting-view.js — [v3.22.0] 记账 App 视图
 * 归因卡 + 净值卡 + 本月汇总 + 账本自检 + 账户列表 + 账户表单 + 记一笔 + 流水 + 设置
 * 归因文案表的键取 ACCOUNTING_REASONS 的**值**（连字符形），不另写一套下划线形。
 * ======================================================== */
import { ACCOUNTING_REASONS, formatMoney, EXPENSE_CATEGORIES } from './accounting-data.js';
import { LINK_STATUS } from '../../config/entity-link.js';
/* [R27-X11] 分类预算面（只读折算 + 超支判定）：视图只排版。 */
import { categoryBudgetFace, categoryBudgetSelfCheck } from './category-budget-face.js';
/* [R27-O11] 明细 × 顶部三数的对账面（只读）：`reconcile-face.js`。 */
import { reconcileFace } from './reconcile-face.js';

const FACE_META = {
    [ACCOUNTING_REASONS.ready]: { icon: '\ud83d\udcd2', label: '账本已就绪', tone: 'ok' },
    [ACCOUNTING_REASONS.no_accounts]: { icon: '\u2615', label: '还没有账户（先建一个）', tone: 'warn' },
    [ACCOUNTING_REASONS.storage_absent]: { icon: '\u26a0\ufe0f', label: '存储不可用（读数拿不到）', tone: 'err' },
};
export class AccountingView {
    constructor(app, shell, storage) {
        this.app = app;
        this.shell = shell;
        this.storage = storage;
        this._root = null;
        this._kind = 'expense';
        /* [R27-O11] 对账卡的分类筛选；`all` = 不做筛选（只有这一档才对账）。 */
        this._acFilter = 'all';
        /* [R27-X11] 分类预算纯面一次性自检（不通过只告警，不阻断渲染）。 */
        if (!AccountingView._x11Checked) {
            const p = categoryBudgetSelfCheck();
            if (p && p.problems && p.problems.length) console.warn('[R27-X11] category-budget face 自检不过：', p.problems);
            AccountingView._x11Checked = true;
        }
    }
    render() {
        const container = this.shell && this.shell.getContentContainer ? this.shell.getContentContainer() : null;
        if (!container) return;
        container.innerHTML = '';
        this._root = document.createElement('div');
        this._root.className = 'ac-root';
        this._root.innerHTML = this._buildHTML();
        container.appendChild(this._root);
        this._bindEvents();
    }
    /**
     * 重画。**只重画、不重算** —— 派生量（净值 / 本月收支）由 app.refresh() 现算。
     * 为什么要把两件事分开：本视图的 refresh() 若被当成「改完数据的刷新入口」，
     *   记一笔后界面会照旧画出**旧读数**（不报错、不崩溃、只错结果）。
     *   改数据 → app.refresh()（重算 + 重画）；纯视图态（收支切换）→ view.refresh()。
     */
    refresh() {
        if (!this._root) return;
        this._root.innerHTML = this._buildHTML();
        this._bindEvents();
    }
    _buildHTML() {
        const app = this.app;
        const face = app.faceReason();
        const meta = FACE_META[face] || { icon: '\u2753', label: '未识别的状态：' + String(face), tone: 'warn' };
        const stats = app.projection();
        const accounts = app.accountList();
        const parts = [];

        parts.push('<div class="ac-header"><h2>\ud83d\udcd2 记账</h2></div>');
        parts.push('<div class="ac-face ac-face-' + meta.tone + '">');
        parts.push('<span class="ac-face-icon">' + meta.icon + '</span>');
        parts.push('<span class="ac-face-label">' + this._esc(meta.label) + '</span>');
        parts.push('</div>');
        if (stats && stats.hasAccounts) {
            parts.push('<div class="ac-net">');
            parts.push('<div class="ac-net-label">净值</div>');
            parts.push('<div class="ac-net-value">' + this._esc(formatMoney(stats.netWorth)) + '</div>');
            parts.push('<div class="ac-net-meta">');
            parts.push('<span class="ac-chip">资产 ' + this._esc(formatMoney(stats.assets)) + '</span>');
            parts.push('<span class="ac-chip ac-chip-debt">负债 ' + this._esc(formatMoney(stats.liabilities)) + '</span>');
            parts.push('</div>');
            parts.push('</div>');
            parts.push('<div class="ac-month">');
            parts.push('<div class="ac-stat-row"><span>本月收入</span><span>' + this._esc(formatMoney(stats.monthIncome)) + '</span></div>');
            parts.push('<div class="ac-stat-row"><span>本月支出</span><span>' + this._esc(formatMoney(stats.monthExpense)) + '</span></div>');
            parts.push('<div class="ac-stat-row"><span>本月结余</span><span>' + this._esc(formatMoney(stats.monthBalance)) + '</span></div>');
            if (stats.topExpenseCategory) {
                parts.push('<div class="ac-stat-row"><span>最大支出</span><span>' + this._esc(stats.topExpenseCategory.category + ' ' + formatMoney(stats.topExpenseCategory.amount)) + '</span></div>');
            }
            parts.push('</div>');
        }

        // 账本自检卡（可核对读数：净值 = 资产 − 负债）
        parts.push(this._selfCheckHTML());
        // [R27-O11] 对账卡：明细逐条累加 vs 顶部本月三数
        parts.push(this._reconcileHTML(stats));
        // [R27-X11] 分类预算卡：本月分类支出 vs 分类月预算（只读折算 + 超支标红）
        parts.push(this._categoryBudgetHTML(stats));

        // 账户列表
        if (accounts.length > 0) {
            parts.push('<div class="ac-accounts">');
            for (const a of accounts) {
                parts.push('<div class="ac-account" data-id="' + this._esc(a.id) + '">');
                parts.push('<div class="ac-account-info">');
                parts.push('<div class="ac-account-name">' + this._esc(a.name) + '</div>');
                parts.push('<div class="ac-account-type">' + this._esc(a.group + ' · ' + a.type) + '</div>');
                parts.push('</div>');
                parts.push('<div class="ac-account-right">');
                parts.push('<span class="ac-account-balance' + (a.balance < 0 ? ' is-neg' : '') + '">' + this._esc(formatMoney(a.balance)) + '</span>');
                parts.push('<button class="ac-mini ac-acc-del">删除</button>');
                parts.push('</div>');
                parts.push('</div>');
            }
            parts.push('</div>');
        }
        // 账户表单
        const groups = app.groups();
        parts.push('<div class="ac-card">');
        parts.push('<h3>\u2795 新建账户</h3>');
        parts.push('<input class="ac-input" id="ac-acc-name" type="text" maxlength="20" placeholder="账户名（如：招行储蓄卡）">');
        parts.push('<div class="ac-row">');
        parts.push('<select class="ac-select" id="ac-acc-group">');
        for (const g of groups) parts.push('<option value="' + this._esc(g.name) + '">' + g.icon + ' ' + this._esc(g.name) + '</option>');
        parts.push('</select>');
        parts.push('<select class="ac-select" id="ac-acc-type"></select>');
        parts.push('</div>');
        parts.push('<input class="ac-input" id="ac-acc-balance" type="number" step="0.01" placeholder="初始余额（元，可留空）">');
        parts.push('<button class="ac-btn ac-btn-primary" id="ac-acc-add">创建账户</button>');
        parts.push('</div>');
        // 记一笔
        if (accounts.length > 0) {
            const cats = (this._kind === 'income') ? app.incomeCategories() : app.expenseCategories();
            parts.push('<div class="ac-card">');
            parts.push('<h3>\u270f\ufe0f 记一笔</h3>');
            parts.push('<div class="ac-kinds">');
            parts.push('<button class="ac-kind' + (this._kind === 'expense' ? ' is-active' : '') + '" data-kind="expense">支出</button>');
            parts.push('<button class="ac-kind' + (this._kind === 'income' ? ' is-active' : '') + '" data-kind="income">收入</button>');
            parts.push('</div>');
            parts.push('<input class="ac-input" id="ac-rec-amount" type="number" step="0.01" min="0" placeholder="金额（元）">');
            parts.push('<div class="ac-row">');
            parts.push('<select class="ac-select" id="ac-rec-cat">');
            for (const c of cats) parts.push('<option value="' + this._esc(c) + '">' + this._esc(c) + '</option>');
            parts.push('</select>');
            parts.push('<select class="ac-select" id="ac-rec-acc">');
            for (const a of accounts) parts.push('<option value="' + this._esc(a.id) + '">' + this._esc(a.name) + '</option>');
            parts.push('</select>');
            parts.push('</div>');
            parts.push('<input class="ac-input" id="ac-rec-note" type="text" maxlength="30" placeholder="备注（可留空）">');
            parts.push('<button class="ac-btn ac-btn-primary" id="ac-rec-add">记下</button>');
            parts.push('</div>');
        }
        // 流水
        /* [R27-O11] 上游给了非数组（宿主异常/签名变更）时不许整页崩：
         *   退化成「没有流水」，但**对账卡那边会把「读不到」如实说出来**（face 的 unknown 态）。 */
        const recList = app.recordList();
        const recs = (Array.isArray(recList) ? recList.slice() : []).reverse().slice(0, 30);
        if (recs.length > 0) {
            parts.push('<div class="ac-records">');
            parts.push('<h3>最近流水</h3>');
            for (const r of recs) {
                /* [R21-O8] 支出行旁的关联徽标：linked 显示对侧 id、ambiguous 列全部候选、
                 * unlinked 不显示。只读对账，点开看详情走 title 提示。 */
                const li = (typeof app.linkInfoOf === 'function') ? app.linkInfoOf(r.id) : null;
                let badge = '';
                if (li && li.status === LINK_STATUS.linked && Array.isArray(li.sources) && li.sources.length === 2) {
                    const other = li.sources.find((s) => s.app !== 'accounting');
                    badge = '<span class="ac-rec-link" title="本次关联：商城订单 ' + this._esc(other ? other.id : '') + '">&#128279; ' + this._esc(other ? other.id : '') + '</span>';
                } else if (li && li.status === LINK_STATUS.ambiguous && Array.isArray(li.candidates) && li.candidates.length > 1) {
                    const names = li.candidates.map((c) => c.id).join(' / ');
                    badge = '<span class="ac-rec-link is-ambig" title="有 ' + li.candidates.length + ' 条同额订单都对得上，不替你挑：' + this._esc(names) + '">&#8253; ' + li.candidates.length + ' 个候选</span>';
                }
                parts.push('<div class="ac-record" data-id="' + this._esc(r.id) + '">');
                parts.push('<span class="ac-rec-cat">' + this._esc(r.category) + '</span>');
                parts.push('<span class="ac-rec-note">' + this._esc(r.note || this._dateLabel(r.at)) + '</span>');
                parts.push(badge);
                parts.push('<span class="ac-rec-amt ' + (r.kind === 'income' ? 'is-in' : 'is-out') + '">' + (r.kind === 'income' ? '+' : '-') + this._esc(formatMoney(r.amount)) + '</span>');
                parts.push('<button class="ac-mini ac-rec-del">\u2715</button>');
                parts.push('</div>');
            }
            parts.push('</div>');
        }
        // 设置
        parts.push('<div class="ac-card ac-settings">');
        parts.push('<h3>\u2699\ufe0f 设置</h3>');
        parts.push('<label class="ac-toggle"><input type="checkbox" id="ac-inject" ' + (app.settings.injectToPrompt ? 'checked' : '') + '><span>月度收支注入 Prompt</span></label>');
        parts.push('<label class="ac-field"><span>月度预算（元，0=不设）</span><input type="number" id="ac-budget" min="0" step="1" value="' + Math.round(app.settings.monthlyBudget / 100) + '"></label>');
        /* [R27-X11] 分类月预算输入：逐类一个（0 或空 = 不设，不是 0 限额）。 */
        const cbMap = (app.settings.categoryBudgets && typeof app.settings.categoryBudgets === 'object') ? app.settings.categoryBudgets : {};
        parts.push('<div class="ac-catbudgets"><div class="ac-catbudgets-title">分类月预算（元，0 或空 = 不设）</div>');
        for (const c of EXPENSE_CATEGORIES) {
            const v = Number(cbMap[c]) > 0 ? Math.round(Number(cbMap[c]) / 100) : 0;
            parts.push('<label class="ac-field"><span>' + this._esc(c) + '</span>'
                + '<input type="number" class="ac-catbudget" data-cat="' + this._esc(c) + '" min="0" step="1" value="' + v + '"></label>');
        }
        parts.push('</div>');
        parts.push('<div class="ac-hint">只注入月度事实（收入/支出/结余/最大支出项），逐笔流水不注入。</div>');
        parts.push('</div>');
        return parts.join('\n');
    }

    /**
     * 账本自检卡。
     * ★ 为什么要有这张卡：账本算法坏掉时，界面不报错、不崩溃，只是**算出一个错的数**
     *   —— “算错了”与“本来就是这个数”在界面上**同形**，用户自己无法分辨。
     *   自检把“算式链没坏”变成一个可核对的读数（净值是否真的等于 资产 − 负债）。
     */

    /* [R27-O11] 对账卡：明细按日分组 + 与顶部三数对账 + 分类筛选。
     *   只读：不写 records、不重算 stats。筛选后**不假装还对得上账**（balanced 为 null）。
     */
    _reconcileHTML(stats) {
        const records = this.app.recordList();
        const f = reconcileFace({ records, stats, category: this._acFilter });
        const parts = [];
        const tone = f.state === 'ok' ? (f.balanced === true ? 'ok' : (f.balanced === false ? 'err' : 'dim'))
            : (f.state === 'empty' ? 'warn' : 'err');
        parts.push('<div class="ac-card ac-recon" data-recon-state="' + this._esc(f.state)
            + '" data-recon-balanced="' + this._esc(f.balanced === null ? 'n/a' : String(f.balanced))
            + '" data-recon-tone="' + tone + '">');
        parts.push('<div class="ac-card-title">对账</div>');
        parts.push('<div class="ac-recon-line">' + this._esc(f.line) + '</div>');
        if (f.categories && f.categories.length) {
            const opts = ['<option value="all"' + (f.filter === 'all' ? ' selected' : '') + '>全部</option>']
                .concat(f.categories.map((c) => '<option value="' + this._esc(c.key) + '"'
                    + (f.filter === c.key ? ' selected' : '') + '>' + this._esc(c.kindLabel === undefined
                        ? (c.kind === 'income' ? '收入' : '支出') + ' · ' + c.category
                        : (c.kind === 'income' ? '收入' : '支出') + ' · ' + c.category) + '</option>'));
            parts.push('<label class="ac-recon-filter"><span>分类</span>'
                + '<select id="ac-recon-filter">' + opts.join('') + '</select></label>');
        }
        if (f.groups && f.groups.length) {
            parts.push('<div class="ac-recon-days">');
            for (const g of f.groups) {
                parts.push('<div class="ac-recon-day"><div class="ac-recon-dayhead"><span>' + this._esc(g.day) + '</span>'
                    + '<span class="ac-recon-daysum">' + (g.income ? '+' + this._esc(g.incomeText) : '')
                    + (g.income && g.expense ? ' · ' : '') + (g.expense ? '-' + this._esc(g.expenseText) : '') + '</span></div>');
                for (const r of g.rows) {
                    parts.push('<div class="ac-recon-row" data-recon-row="' + this._esc(r.id) + '">'
                        + '<span class="ac-recon-time">' + this._esc(r.timeText) + '</span>'
                        + '<span class="ac-recon-note">' + this._esc(r.note || r.category) + '</span>'
                        + '<span class="ac-recon-amt ' + (r.kind === 'income' ? 'is-in' : 'is-out') + '">'
                        + (r.kind === 'income' ? '+' : '-') + this._esc(r.amountText) + '</span></div>');
                }
                parts.push('</div>');
            }
            parts.push('</div>');
        }
        if (f.state === 'ok' && f.diff && f.balanced === false) {
            parts.push('<div class="ac-recon-diff">差 收 ' + this._esc(formatMoney(f.diff.income))
                + ' · 支 ' + this._esc(formatMoney(f.diff.expense))
                + ' · 结 ' + this._esc(formatMoney(f.diff.balance)) + '</div>');
        }
        if (f.summary) parts.push('<div class="ac-recon-note">' + this._esc(f.summary) + '</div>');
        parts.push('</div>');
        return parts.join('\n');
    }
    /* [R27-X11] 分类预算卡：本月分类支出 vs 分类月预算。
     *   只读折算：不写流水、不重算 stats。纪律见 `category-budget-face.js`：
     *   不设预算 = unset（不限额，不是 0 限额、更不是超支）；超支只在 spent>budget 成立。
     */
    _categoryBudgetHTML(stats) {
        const byCat = (stats && Array.isArray(stats.expenseByCat)) ? stats.expenseByCat : [];
        const budgets = (this.app.settings && this.app.settings.categoryBudgets) ? this.app.settings.categoryBudgets : {};
        const f = categoryBudgetFace(byCat, budgets);
        const details = new Map();
        const ledger = reconcileFace({ records: this.app.recordList(), stats });
        for (const day of ledger.groups) for (const row of day.rows) {
            if (row.kind !== 'expense') continue;
            if (!details.has(row.category)) details.set(row.category, []);
            details.get(row.category).push('<li>' + this._esc(day.day + ' ' + row.timeText + ' · '
                + (row.note || row.category) + ' · ' + row.amountText) + '</li>');
        }
        const parts = [];
        parts.push('<div class="ac-card ac-catbud' + (f.overCount > 0 ? ' has-over' : '') + '" data-catbud-over="' + f.overCount + '">');
        parts.push('<div class="ac-card-title">分类预算</div>');
        parts.push('<div class="ac-catbud-line">' + this._esc(f.line) + '</div>');
        if (f.rows && f.rows.length) {
            parts.push('<div class="ac-catbud-rows">');
            for (const r of f.rows) {
                const pct = r.usedPct === null ? 0 : Math.max(0, Math.min(999, r.usedPct));
                let tail;
                if (r.state === 'unset') {
                    tail = '<span class="ac-catbud-unset">未设（不限额）</span>';
                } else if (r.state === 'over') {
                    tail = '<span class="ac-catbud-over">超 ' + this._esc(formatMoney(r.overAmount)) + '</span>';
                } else {
                    tail = '<span class="ac-catbud-remain">剩 ' + this._esc(formatMoney(r.remaining)) + '</span>';
                }
                const spentText = this._esc(formatMoney(r.spent)) + (r.budget > 0 ? ' / ' + this._esc(formatMoney(r.budget)) : '');
                const bar = r.state === 'unset'
                    ? ''
                    : '<div class="ac-catbud-bar"><i style="width:' + Math.min(100, pct) + '%"></i></div>';
                parts.push('<details data-catbud-state="' + this._esc(r.state) + '"><summary class="ac-catbud-row">'
                    + '<span class="ac-catbud-cat">' + this._esc(r.category) + '</span>'
                    + '<span class="ac-catbud-spent">' + spentText + '</span>'
                    + tail + bar + '</summary><ul>' + (details.get(r.category) || ['<li>本月无支出明细</li>']).join('')
                    + '</ul></details>');
            }
            parts.push('</div>');
        }
        const history = (this.app.settings.budgetMonths || []).filter((m) => m.month < stats?.monthKey);
        if (history.length) parts.push('<details><summary>往月预算结论</summary><ul>'
            + history.slice().reverse().map((m) => '<li>' + this._esc(m.month) + ' · 已设 ' + m.set
                + ' 项 · 超支 ' + m.over + ' 项</li>').join('') + '</ul></details>');
        parts.push('</div>');
        return parts.join('\n');
    }
    _selfCheckHTML() {
        const sc = this.app.selfCheck ? this.app.selfCheck() : null;
        if (!sc) {
            return '<div class="ac-card ac-warn">账本自检读不出来（取数失败）。</div>';
        }
        const stats = this.app.projection();
        const parts = [];
        parts.push('<div class="ac-card ac-selfcheck">');
        parts.push('<h3>\ud83e\uddea 账本自检</h3>');
        parts.push('<div class="ac-stat-row"><span>算式检查</span><span>'
            + sc.pass + ' 项通过' + (sc.fail > 0 ? ' · <b>' + sc.fail + ' 项不过</b>' : ' · 全部通过')
            + '</span></div>');
        if (stats && stats.hasAccounts) {
            parts.push('<div class="ac-stat-row"><span>可核对（净值 = 资产 − 负债）</span><span>'
                + this._esc(formatMoney(stats.assets) + ' − ' + formatMoney(stats.liabilities) + ' = ' + formatMoney(stats.netWorth))
                + '</span></div>');
        }
        parts.push('<div class="ac-hint">若这里出现不过的项，说明账本算法本身坏了（'
            + (sc.notes && sc.notes.length ? '失败：' + this._esc(sc.notes.slice(0, 3).join('、')) : '当前无')
            + '）—— 而界面看上去一切正常。</div>');
        parts.push('</div>');
        return parts.join('\n');
    }

    _dateLabel(ts) {
        try {
            const d = new Date(ts);
            if (!Number.isFinite(d.getTime())) return '';
            return (d.getMonth() + 1) + '月' + d.getDate() + '日';
        } catch (_e) { return ''; }
    }
    _bindEvents() {
        const reconSel = this._root.querySelector('#ac-recon-filter');
        if (reconSel) reconSel.addEventListener('change', (e) => {
            this._acFilter = e.target.value || 'all';
            this.refresh();
        });
        if (!this._root) return;
        const app = this.app;
        const q = (sel) => this._root.querySelector(sel);
        const groupSel = q('#ac-acc-group');
        const typeSel = q('#ac-acc-type');
        const fillTypes = () => {
            if (!groupSel || !typeSel) return;
            const types = app.typesOf(groupSel.value);
            typeSel.innerHTML = '';
            for (const t of types) {
                const opt = document.createElement('option');
                opt.value = t;
                opt.textContent = t;
                typeSel.appendChild(opt);
            }
        };
        if (groupSel) { fillTypes(); groupSel.addEventListener('change', fillTypes); }
        const accAdd = q('#ac-acc-add');
        if (accAdd) accAdd.addEventListener('click', () => {
            const nameEl = q('#ac-acc-name');
            const balEl = q('#ac-acc-balance');
            const acc = app.addAccount(nameEl ? nameEl.value : '', groupSel ? groupSel.value : '普通账户', typeSel ? typeSel.value : '其他', balEl ? balEl.value : '');
            if (!acc) { if (nameEl) nameEl.classList.add('is-error'); return; }
            /* 这里不再自己重画：改数据的方法自己会叫 app.refresh()（重算派生量 + 重画）。 */
        });
        for (const row of this._root.querySelectorAll('.ac-account')) {
            const delBtn = row.querySelector('.ac-acc-del');
            if (delBtn) delBtn.addEventListener('click', () => { app.removeAccount(row.dataset.id); });
        }
        for (const k of this._root.querySelectorAll('.ac-kind')) {
            k.addEventListener('click', () => { this._kind = k.dataset.kind; this.refresh(); });
        }
        const recAdd = q('#ac-rec-add');
        if (recAdd) recAdd.addEventListener('click', () => {
            const amtEl = q('#ac-rec-amount');
            const catEl = q('#ac-rec-cat');
            const accEl = q('#ac-rec-acc');
            const noteEl = q('#ac-rec-note');
            const rec = app.addRecord(this._kind, amtEl ? amtEl.value : '', catEl ? catEl.value : '其他', accEl ? accEl.value : '', noteEl ? noteEl.value : '');
            if (!rec) { if (amtEl) amtEl.classList.add('is-error'); return; }
            /* 同上：重画由改数据的方法（app.addRecord → app.refresh）承担。 */
        });
        for (const row of this._root.querySelectorAll('.ac-record')) {
            const delBtn = row.querySelector('.ac-rec-del');
            if (delBtn) delBtn.addEventListener('click', () => { app.removeRecord(row.dataset.id); });
        }
        const inject = q('#ac-inject');
        if (inject) inject.addEventListener('change', (e) => {
            app.settings = { ...app.settings, injectToPrompt: e.target.checked };
            app.saveSettings();
        });
        const budget = q('#ac-budget');
        if (budget) budget.addEventListener('change', (e) => {
            const yuan = parseInt(e.target.value, 10);
            app.settings = { ...app.settings, monthlyBudget: Number.isFinite(yuan) && yuan > 0 ? yuan * 100 : 0 };
            app.saveSettings();
        });
        /* [R27-X11] 分类预算输入：0/空 → 删掉该分类（不设，非 0 限额）；>0 → 以分存。改完重画以刷新进度卡。 */
        for (const inp of this._root.querySelectorAll('.ac-catbudget')) {
            inp.addEventListener('change', (e) => {
                const cat = inp.dataset.cat;
                if (!cat) return;
                const yuan = parseInt(e.target.value, 10);
                const next = { ...(app.settings.categoryBudgets || {}) };
                if (Number.isFinite(yuan) && yuan > 0) next[cat] = yuan * 100; else delete next[cat];
                app.settings = { ...app.settings, categoryBudgets: next };
                app.saveSettings();
                app.refresh();
            });
        }
    }
    _esc(s) {
        return String(s === null || s === undefined ? '' : s)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;');
    }
}