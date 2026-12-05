/* ========================================================
 * wallet-view.js — [v2.49.0] 钱袋视图
 *
 * 【这一面存在的理由】上游记忆插件把「金钱账」外供到只读桥快照上，
 *   而手机端此前零消费——于是「主角钱包还剩多少」「最近一笔钱怎么花的」
 *   在手机上完全答不出。本视图把两块投影摆出来（账户余额 / 流水），
 *   并把**读不到的原因**一并摆出来（五态归因），而不是显示一个
 *   和「世界是空的」同形的 0。
 *
 * 只读：数据全部来自 this.app.projection()（内部只读桥，不写任何状态）。
 * 结构：_esc + _draw + _bind（与 place-view 同风格）。
 * ============================================================ */
'use strict';
import { FACE_ATTR } from '../../config/empty-face.js';
/* [P4-8] 报表判据（纯函数）：与上面两张卡读同一个 face.ledger，不再取一次桥。 */
import { walletReport } from '../../config/wallet-report.js';
export class WalletView {
    constructor(app) {
        this.app = app;
        this.container = null;
        /** 最近一次渲染用的读数包（供绑定回调判断是否可用） */
        this._pkg = null;
    }
    render(container) {
        if (!container) return;
        this.container = container;
        this._draw();
    }
    _esc(s) {
        return String(s === null || s === undefined ? '' : s)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '\x26quot;');
    }
    _draw() {
        let pkg = null;
        try { pkg = this.app.projection(); } catch (_e) { pkg = null; }
        this._pkg = pkg;
        const face = (pkg && pkg.face) || { reason: 'bridge-absent', text: '钱账不可读', state: 'absent' };
        const proj = (pkg && pkg.proj) || { accounts: [], tx: [], count: 0, txCount: 0 };
        const html = [
            '<div class="wl-root">',
            '  <header class="wl-header">',
            '    <button aria-label="返回" class="wl-nav" id="wl-home"><i class="fa-solid fa-chevron-left"></i></button>',
            '    <h2>钱袋</h2>',
            '    <button aria-label="刷新" class="wl-nav" id="wl-refresh"><i class="fa-solid fa-rotate"></i></button>',
            '  </header>',
            '  <div class="wl-body">',
            this._reasonCard(face),
            this._economyCard(),
            this._txStackCard(),
            this._assetCard(),
            this._reportCard(face),
            this._accountsCard(face, proj),
            this._txCard(face, proj),
            this._settingsCard(),
            '  </div>',
            '</div>'
        ].join('\n');
        try { this.container.innerHTML = html; } catch (_e) { /* 宿主容器不可用：不抛 */ }
        this._bind();
    }
    /** 归因卡：读不到时**先说读不到**（五态分开），不与「世界是空的」同形 */
    _reasonCard(face) {
        const tone = face.reason === 'ready' ? 'ok' : (face.reason === 'empty' ? 'warn' : 'off');
        const hint = {
            'ready': '钱账由记忆插件的金钱账面提供（只读）。',
            'empty': '这个会话还没记过任何账——剧情里出现金钱往来后会自动长出来。',
            'no-ledger-face': '记忆插件在，但这一版快照没有金钱账面：需要插件较新版本。',
            'no-snapshot': '桥已装好，但还没有产出过快照：等一次生成（或先聊一楼）即可。',
            'bridge-absent': '未检测到 LonSha 记忆插件；装上后本页自动可用。'
        }[face.reason] || '未知归因（如实显示原值，不吞）';
        return [
            '<div class="wl-card wl-reason wl-reason-' + tone + '">',
            '  <div class="wl-reason-head">' + this._esc(face.text || face.reason) + '</div>',
            '  <div class="wl-reason-hint">' + this._esc(hint) + '</div>',
            '</div>'
        ].join('\n');
    }
    /* [P4-8] 玩家报表卡：用户想知道「赚了多少 / 花在哪 / 哪天花得最狠 / 最大一笔」。
     * 【三态不同形】没这面 / 形状坏 / 有面但零笔，三句话互不相同；
     * 【缺失不填 0】收支判不了写「不可判」，并如实报「由 N 笔算出、另有 M 笔未计」；
     * 【不编时间】没有日期的笔只进「另有 N 笔没有日期」，不进日统计；
     * 【截断只影响显示】名目 / 日超上限时报「另有 N 个未列出」，总数照实给。 */
    _reportCard(face) {
        const r = walletReport(face && face.ledger, { rows: 6 });
        let body;
        if (r.state === 'no-ledger') {
            body = '<div class="wl-empty" ' + FACE_ATTR + '="read-failed" data-face="absent">'
                + this._esc('读不到报表（这版快照没有金钱账面，需插件较新版本）') + '</div>';
        } else if (r.state === 'bad-ledger') {
            body = '<div class="wl-empty" ' + FACE_ATTR + '="read-failed" data-face="absent">'
                + this._esc('读不到报表（账面形状不对 —— 这不等于账是空的）') + '</div>';
        } else if (r.state === 'empty') {
            body = '<div class="wl-empty" ' + FACE_ATTR + '="no-data" data-face="empty">'
                + this._esc('还没有记过账，算不出报表') + '</div>';
        } else {
            const signed = (v, sign) => (v === null ? '不可判' : (sign ? (v >= 0 ? '+' : '−') : '') + this._fmt(Math.abs(v)) + ' 元');
            const both = (b) => {
                const inc = b.income === null ? '' : '收 ' + this._fmt(b.income);
                const exp = b.expense === null ? '' : '支 ' + this._fmt(b.expense);
                return [inc, exp].filter(Boolean).join(' · ') || '无可判金额';
            };
            const lines = [
                '<div class="wl-tx"><div class="wl-tx-main"><span class="wl-tx-name">收入合计</span>'
                + '<span class="wl-tx-delta pos">' + signed(r.income, true) + '</span></div></div>',
                '<div class="wl-tx"><div class="wl-tx-main"><span class="wl-tx-name">支出合计</span>'
                + '<span class="wl-tx-delta neg">' + signed(r.expense, false) + '</span></div></div>',
                '<div class="wl-tx"><div class="wl-tx-main"><span class="wl-tx-name">净额</span>'
                + '<span class="wl-tx-delta ' + (r.net !== null && r.net < 0 ? 'neg' : 'pos') + '">'
                + (r.net === null ? '不可判' : (r.net >= 0 ? '+' : '−') + this._fmt(Math.abs(r.net)) + ' 元') + '</span></div>'
                + '<div class="wl-tx-time">由 ' + r.counted + ' 笔可判流水算出'
                + (r.unknownDelta ? '，另有 ' + r.unknownDelta + ' 笔金额不可判（未计入）' : '')
                + (r.accountsNoAmount ? '；' + r.accountsNoAmount + ' 个账户金额未记' : '') + '</div></div>'
            ];
            if (r.top) {
                lines.push('<div class="wl-tx"><div class="wl-tx-main"><span class="wl-tx-name">最大一笔 · '
                    + this._esc(r.top.name) + '</span><span class="wl-tx-delta ' + (r.top.delta < 0 ? 'neg' : 'pos') + '">'
                    + signed(r.top.delta, true) + '</span></div>'
                    + (r.top.time ? '<div class="wl-tx-time">' + this._esc(r.top.time) + '</div>' : '') + '</div>');
            }
            if (r.byName.length) {
                lines.push('<div class="wl-tx-desc">钱花在哪（按名目）</div>');
                for (const b of r.byName) {
                    lines.push('<div class="wl-tx"><div class="wl-tx-main"><span class="wl-tx-name">'
                        + this._esc(b.name) + '</span><span class="wl-tx-delta">' + this._esc(both(b)) + '</span></div>'
                        + '<div class="wl-tx-time">' + b.count + ' 笔'
                        + (b.unknown ? ' · ' + b.unknown + ' 笔未记金额' : '') + '</div></div>');
                }
                if (r.hidden.byName) {
                    lines.push('<div class="wl-empty wl-more">另有 ' + r.hidden.byName + ' 个名目未列出（共 '
                        + r.byNameAll + ' 个）</div>');
                }
            }
            if (r.byDay.length) {
                lines.push('<div class="wl-tx-desc">按日（只列有日期的流水）</div>');
                for (const d of r.byDay) {
                    lines.push('<div class="wl-tx"><div class="wl-tx-main"><span class="wl-tx-name">'
                        + this._esc(d.day) + '</span><span class="wl-tx-delta">' + this._esc(both(d)) + '</span></div>'
                        + '<div class="wl-tx-time">' + d.count + ' 笔</div></div>');
                }
                if (r.hidden.byDay) {
                    lines.push('<div class="wl-empty wl-more">另有 ' + r.hidden.byDay + ' 天未列出（共 '
                        + r.byDayAll + ' 天）</div>');
                }
            }
            if (r.untimed) {
                lines.push('<div class="wl-empty wl-more">另有 ' + r.untimed.count
                    + ' 笔没有日期（未计入日统计）</div>');
            }
            body = lines.join('\n');
        }
        return [
            '<div class="wl-card">',
            '  <div class="wl-card-title">玩家报表<span class="wl-count">'
            + (r.state === 'ready' ? r.txCount + ' 笔流水' : '—') + '</span></div>',
            '  ' + body,
            '</div>'
        ].join('\n');
    }
    _accountsCard(face, proj) {
        const ready = face.reason === 'ready';
        let body;
        if (!ready) {
            /* [R13-O6] 读不到不是「还没有」：文案与 data-face-why 都不同形 */
            const wWhy1 = face.reason === 'empty' ? 'no-data' : (face.reason === 'bridge-absent' ? 'not-mounted' : 'read-failed');
            const wFace1 = wWhy1 === 'no-data' ? 'empty' : 'absent';
            body = '<div class="wl-empty" ' + FACE_ATTR + '="' + wWhy1 + '" data-face="' + wFace1 + '">' + this._esc(face.reason === 'empty' ? '还没有记过账（钱数会随剧情自动入账）' : '读不到账户（这不等于没有账户）') + '</div>';
        } else if (!proj.accounts.length) {
            body = '<div class="wl-empty">还没有任何账户（只有流水记录）</div>';
        } else {
            const rows = proj.accounts.map((a) => [
                '<div class="wl-acct">',
                '  <div class="wl-acct-name">' + this._esc(a.name || a.key) + '</div>',
                '  <div class="wl-acct-amount ' + (a.amount !== null && a.amount < 0 ? 'neg' : '') + '">'
                + (a.amount === null ? '未记' : this._fmt(a.amount)) + (a.amount !== null ? ' 元' : '') + '</div>',
                '  <div class="wl-acct-meta">' + (a.floor !== null ? '第' + a.floor + '楼记账' : '无楼层记录') + '</div>',
                '</div>'
            ].join('\n'));
            body = rows.join('\n');
        }
        return [
            '<div class="wl-card">',
            '  <div class="wl-card-title">账户余额<span class="wl-count">' + (ready ? proj.count + ' 个' : '—') + '</span></div>',
            '  ' + body,
            '</div>'
        ].join('\n');
    }
    _fmt(v) {
        try { return Number(v).toLocaleString('zh-CN', { maximumFractionDigits: 2 }); } catch (_e) { return String(v); }
    }
    _txCard(face, proj) {
        const ready = face.reason === 'ready';
        let body;
        if (!ready) {
            const wWhy2 = face.reason === 'empty' ? 'no-data' : (face.reason === 'bridge-absent' ? 'not-mounted' : 'read-failed');
            const wFace2 = wWhy2 === 'no-data' ? 'empty' : 'absent';
            body = '<div class="wl-empty" ' + FACE_ATTR + '="' + wWhy2 + '" data-face="' + wFace2 + '">' + this._esc(face.reason === 'empty' ? '还没有流水' : '读不到流水（这不等于没有流水）') + '</div>';
        } else if (!proj.tx.length) {
            body = '<div class="wl-empty">还没有流水记录</div>';
        } else {
            const rows = proj.tx.map((t) => [
                '<div class="wl-tx">',
                '  <div class="wl-tx-main">',
                '    <span class="wl-tx-name">' + this._esc(t.name) + '</span>',
                '    <span class="wl-tx-delta ' + (t.delta !== null && t.delta < 0 ? 'neg' : (t.delta !== null ? 'pos' : '')) + '">'
                + (t.delta === null ? '' : (t.delta >= 0 ? '+' : '') + this._fmt(t.delta)) + (t.delta !== null ? ' 元' : '') + '</span>',
                '  </div>',
                (t.desc ? '  <div class="wl-tx-desc">' + this._esc(t.desc) + '</div>' : ''),
                (t.time ? '  <div class="wl-tx-time">' + this._esc(t.time) + '</div>' : ''),
                '</div>'
            ].filter(Boolean).join('\n'));
            body = rows.join('\n') + (proj.txCount > proj.tx.length ? '<div class="wl-empty wl-more">仅显示最近 ' + proj.tx.length + ' 笔（共 ' + proj.txCount + ' 笔）</div>' : '');
        }
        return [
            '<div class="wl-card">',
            '  <div class="wl-card-title">最近流水<span class="wl-count">' + (ready ? proj.txCount + ' 笔' : '—') + '</span></div>',
            '  ' + body,
            '</div>'
        ].join('\n');
    }
    /* ══════════ [v4.99.3 · R11-X2] 交易与资产三张卡 ══════════
     * 【三态不同形】读到有数据 → 列表带计数；读到 0 条 → 「还没有…」；
     *   读不到 → 「读不到（这不是「没有」，是读不到）」——三面各一句独立措辞。
     * 【回滚不留静默】撤销过的行**照样在列表里**，带「已撤销」标记与补偿条数。 */
    /** 余额与信任面（中枢真源） */
    _economyCard() {
        let pkg = null;
        try { pkg = this.app.economyFace(); } catch (_e) { pkg = null; }
        const faces = (pkg && pkg.faces) || {};
        const notes = (pkg && pkg.notes) || {};
        const b = faces.balances;
        let body;
        if (!b) {
            /* 读不到 == 不是「没有」 */
            body = '<div class="wl-empty wl-cannot">读不到余额（这是「读不到」，不是「没有钱」）'
                + (notes.mustShowWhy ? ' · 归因：' + this._esc(notes.why) : '') + '</div>';
        } else {
            body = [
                '<div class="wl-acct">',
                '  <div class="wl-acct-name">现钱</div>',
                '  <div class="wl-acct-amount">' + this._fmt(b.currency) + ' 元</div>',
                '  <div class="wl-acct-meta">信任 ' + this._esc(b.trust) + ' · 有往来的地点 ' + this._esc(b.locationCount) + ' 处</div>',
                '</div>'
            ].join('\n');
        }
        return [
            '<div class="wl-card" id="wl-eco">',
            '  <div class="wl-card-title">我的账（可发起交易）<span class="wl-count">' + (b ? '可读写' : '读不到') + '</span></div>',
            '  ' + body,
            '  <div class="wl-row wl-eco-ops">',
            '    <button class="wl-act" id="wl-newtransfer">转账</button>',
            '    <button class="wl-act" id="wl-newpurchase">购置</button>',
            '    <button class="wl-act" id="wl-newgift">转赠</button>',
            '  </div>',
            '  <div id="wl-eco-form"></div>',
            '</div>'
        ].join('\n');
    }
    /** 事务栈面：发起 → 提交 → 撤销，撤销后行仍在（带痕迹） */
    _txStackCard() {
        let pkg = null;
        try { pkg = this.app.economyFace(); } catch (_e) { pkg = null; }
        const faces = (pkg && pkg.faces) || {};
        const notes = (pkg && pkg.notes) || {};
        const txs = faces.transactions;
        let body;
        if (txs === null) {
            body = '<div class="wl-empty wl-cannot">读不到事务（这是「读不到」，不是「没有发生过交易」）'
                + (notes.mustShowWhy ? ' · 归因：' + this._esc(notes.why) : '') + '</div>';
        } else if (!txs.length) {
            body = '<div class="wl-empty">还没有发起过交易（点上面的转账/购置试试）</div>';
        } else {
            body = txs.map((t) => {
                const st = this._txStateText(t);
                const undoBtn = (t.status === 'committed')
                    ? '    <button class="wl-act wl-act-undo" data-undo="' + this._esc(t.id) + '">撤销</button>'
                    : (t.status === 'pending'
                        ? '    <button class="wl-act" data-commit="' + this._esc(t.id) + '">提交</button>'
                        : '');
                return [
                    '<div class="wl-tx-st ' + this._esc(t.undoState) + '">',
                    '  <div class="wl-tx-main">',
                    '    <span class="wl-tx-name">' + this._esc(t.label) + '</span>',
                    '    <span class="wl-tx-delta">' + (t.amount ? this._fmt(t.amount) + ' 元' : '—') + '</span>',
                    '  </div>',
                    '  <div class="wl-tx-desc">' + this._esc(t.from) + ' → ' + this._esc(t.to)
                        + (t.assetTitle ? ' · ' + this._esc(t.assetTitle) : '') + '</div>',
                    '  <div class="wl-tx-time">' + this._esc(st) + '</div>',
                    undoBtn,
                    '</div>'
                ].filter(Boolean).join('\n');
            }).join('\n');
        }
        return [
            '<div class="wl-card">',
            '  <div class="wl-card-title">交易与撤销<span class="wl-count">' + (txs === null ? '—' : txs.length + ' 笔') + '</span></div>',
            '  ' + body,
            '</div>'
        ].join('\n');
    }
    /** 事务状态一行话（**已撤销必须看得见**；部分完成不许说成成功） */
    _txStateText(t) {
        const when = t.createdAt ? new Date(t.createdAt).toLocaleString('zh-CN') : '';
        if (t.status === 'rolled_back') {
            return '已撤销' + (t.rolledBackAt ? '（' + new Date(t.rolledBackAt).toLocaleString('zh-CN') + '）' : '')
                + ' · 补偿 ' + (t.compensationCount || 0) + ' 条'
                + (t.irreversibleCount > 0 ? ' · 其中 ' + t.irreversibleCount + ' 步不可逆（只撤销了一部分）' : '');
        }
        if (t.status === 'pending') return '待提交' + (when ? ' · ' + when : '');
        if (t.status === 'committed') {
            const tail = t.irreversibleCount > 0
                ? ' · 含 ' + t.irreversibleCount + ' 步不可逆（撤销只能部分）'
                : ' · 可完整撤销';
            return '已提交' + (when ? ' · ' + when : '') + tail;
        }
        if (t.status === 'failed') return '失败' + (when ? ' · ' + when : '');
        return when;
    }
    /** 资产面（权属谱系；可转赠） */
    _assetCard() {
        let pkg = null;
        try { pkg = this.app.economyFace(); } catch (_e) { pkg = null; }
        const faces = (pkg && pkg.faces) || {};
        const notes = (pkg && pkg.notes) || {};
        const assets = faces.assets;
        let body;
        if (assets === null) {
            body = '<div class="wl-empty wl-cannot">读不到资产（这是「读不到」，不是「没有资产」）'
                + (notes.mustShowWhy ? ' · 归因：' + this._esc(notes.why) : '') + '</div>';
        } else if (!assets.length) {
            body = '<div class="wl-empty">还没有登记过任何资产（购置或转赠会长出来）</div>';
        } else {
            body = assets.map((a) => [
                '<div class="wl-asset">',
                '  <div class="wl-tx-main">',
                '    <span class="wl-tx-name">' + this._esc(a.title) + '</span>',
                '    <span class="wl-tx-delta">' + this._esc(a.currentOwner) + '</span>',
                '  </div>',
                '  <div class="wl-tx-desc">' + this._esc(a.kind) + ' · 谱系 ' + this._esc(a.provenanceLen) + ' 条'
                    + (a.lastEvent ? ' · 最近 ' + this._esc(a.lastEvent) : '') + '</div>',
                '  <button class="wl-act" data-asset="' + this._esc(a.id) + '">详情</button>',
                '  <button class="wl-act" data-gift="' + this._esc(a.id) + '">转赠</button>',
                '</div>'
            ].join('\n')).join('\n');
        }
        return [
            '<div class="wl-card">',
            '  <div class="wl-card-title">资产与归属<span class="wl-count">' + (assets === null ? '—' : assets.length + ' 件') + '</span></div>',
            '  ' + body,
            '  <div id="wl-asset-detail"></div>',
            '</div>'
        ].join('\n');
    }
    _settingsCard() {
        let s = {};
        try { s = this.app.getSettings(); } catch (_e) { s = {}; }
        return [
            '<div class="wl-card">',
            '  <div class="wl-card-title">设置</div>',
            '  <div class="wl-row"><span class="wl-label">注入到生成（让正文钱数与账本一致）</span>',
            '    <button class="wl-switch ' + (s.injectToPrompt ? 'on' : '') + '" id="wl-inject">' + (s.injectToPrompt ? '开' : '关') + '</button></div>',
            '  <div class="wl-row"><span class="wl-label">最多注入 ' + this._esc(s.maxInject) + ' 行</span>',
            '    <input type="range" class="wl-range" id="wl-maxInject" min="1" max="20" value="' + this._esc(s.maxInject) + '"></div>',
            '</div>'
        ].join('\n');
    }
    _bind() {
        const el = this.container;
        if (!el || typeof el.querySelector !== 'function') return;
        const q = (sel) => { try { return el.querySelector(sel); } catch (_e) { return null; } };
        const win = (() => { try { return (typeof window !== 'undefined') ? window : globalThis; } catch (_e) { return globalThis; } })();
        q('#wl-home')?.addEventListener('click', () => {
            try { win.dispatchEvent(new win.CustomEvent('phone:goHome')); } catch (_e) { /* 宿主无事件：忽略 */ }
        });
        q('#wl-refresh')?.addEventListener('click', () => this._draw());
        q('#wl-inject')?.addEventListener('click', () => {
            try { this.app.saveSettings({ injectToPrompt: !this.app.getSettings().injectToPrompt }); } catch (_e) {}
            this._draw();
        });
        q('#wl-maxInject')?.addEventListener('change', (e) => {
            const v = Math.max(1, Math.min(20, Number(e?.target?.value) || 6));
            try { this.app.saveSettings({ maxInject: v }); } catch (_e) {}
            this._draw();
        });
        /* ══════════ [v4.99.3 · R11-X2] 交易操作绑定（发起 → 提交 → 撤销） ══════════ */
        q('#wl-newtransfer')?.addEventListener('click', () => this._formTransfer());
        q('#wl-newpurchase')?.addEventListener('click', () => this._formPurchase());
        q('#wl-newgift')?.addEventListener('click', () => this._formGift());
        /* 提交 / 撤销：逐行按钮（事件委托，不逐行绑） */
        for (const btn of (el.querySelectorAll ? el.querySelectorAll('[data-commit]') : [])) {
            btn.addEventListener('click', () => {
                const id = btn.getAttribute('data-commit');
                try { this.app.economyCommit(id); } catch (_e) {}
                this._draw();
            });
        }
        for (const btn of (el.querySelectorAll ? el.querySelectorAll('[data-undo]') : [])) {
            btn.addEventListener('click', () => {
                const id = btn.getAttribute('data-undo');
                this._doUndo(id);
            });
        }
        for (const btn of (el.querySelectorAll ? el.querySelectorAll('[data-asset]') : [])) {
            btn.addEventListener('click', () => {
                const id = btn.getAttribute('data-asset');
                let a = null;
                try { a = this.app.economyGetAsset(id); } catch (_e) { a = null; }
                const box = q('#wl-asset-detail');
                if (!box) return;
                if (!a) { box.innerHTML = '<div class="wl-empty wl-cannot">这件资产的详情读不到（不是「没有」）</div>'; return; }
                const chain = Array.isArray(a.provenanceChain) ? a.provenanceChain : [];
                box.innerHTML = [
                    '<div class="wl-card wl-detail">',
                    '  <div class="wl-card-title">' + this._esc(a.title) + ' 的来历</div>',
                    '  <div class="wl-tx-desc">当前归属：' + this._esc(a.currentOwner) + ' · 类别 ' + this._esc(a.kind) + '</div>',
                    chain.length
                        ? chain.map((c) => '  <div class="wl-tx-time">' + this._esc(c.event) + ' · '
                            + this._esc(c.from === null || c.from === undefined ? '—' : c.from) + ' → ' + this._esc(c.to)
                            + (c.note ? ' · ' + this._esc(c.note) : '') + '</div>').join('\n')
                        : '  <div class="wl-empty">没有来历记录</div>',
                    '</div>'
                ].join('\n');
            });
        }
        for (const btn of (el.querySelectorAll ? el.querySelectorAll('[data-gift]') : [])) {
            btn.addEventListener('click', () => this._formGift(btn.getAttribute('data-gift')));
        }
    }
    /* ---------- 报酬/交易表单（内联，不弹窗：小屏一致） ---------- */
    _formBox(html) {
        const box = (() => { try { return this.container?.querySelector?.('#wl-eco-form'); } catch (_e) { return null; } })();
        if (box) box.innerHTML = html;
    }
    _formTransfer() {
        this._formBox([
            '<div class="wl-form">',
            '  <input class="wl-input" id="wl-f-amount" type="number" min="1" placeholder="金额">',
            '  <input class="wl-input" id="wl-f-to" placeholder="给谁">',
            '  <button class="wl-act" id="wl-f-go">确认转账</button>',
            '</div>'
        ].join('\n'));
        this._bindFormGo('wl-f-go', () => {
            const amount = Number(this.container?.querySelector?.('#wl-f-amount')?.value) || 0;
            const to = this.container?.querySelector?.('#wl-f-to')?.value || '';
            const r = (() => { try { return this.app.economyStartTransfer({ amount, to, from: 'user' }); } catch (e) { return { ok: false, reason: 'threw' }; } })();
            this._afterWrite(r);
        });
    }
    _formPurchase() {
        this._formBox([
            '<div class="wl-form">',
            '  <input class="wl-input" id="wl-f-price" type="number" min="0" placeholder="价格">',
            '  <input class="wl-input" id="wl-f-title" placeholder="买什么（会登记成资产）">',
            '  <button class="wl-act" id="wl-f-go">确认购置</button>',
            '</div>'
        ].join('\n'));
        this._bindFormGo('wl-f-go', () => {
            const price = Number(this.container?.querySelector?.('#wl-f-price')?.value) || 0;
            const assetTitle = this.container?.querySelector?.('#wl-f-title')?.value || '';
            const r = (() => { try { return this.app.economyStartPurchase({ price, assetTitle }); } catch (e) { return { ok: false, reason: 'threw' }; } })();
            this._afterWrite(r);
        });
    }
    _formGift(assetId) {
        let preset = '';
        if (assetId) { try { const a = this.app.economyGetAsset(assetId); preset = a ? a.title : ''; } catch (_e) { preset = ''; } }
        this._formBox([
            '<div class="wl-form">',
            (preset ? '  <div class="wl-tx-desc">要转赠：' + this._esc(preset) + '</div>' : ''),
            (assetId ? '' : '  <input class="wl-input" id="wl-f-asset" placeholder="资产 id 或名称">'),
            '  <input class="wl-input" id="wl-f-to" placeholder="转给谁">',
            '  <button class="wl-act" id="wl-f-go">确认转赠</button>',
            '</div>'
        ].filter(Boolean).join('\n'));
        this._bindFormGo('wl-f-go', () => {
            let id = assetId || '';
            if (!id) {
                const typed = this.container?.querySelector?.('#wl-f-asset')?.value || '';
                /* 允许输入名称：按名找 id（找不到就如实失败，不猜一个出来） */
                try {
                    const pkg = this.app.economyFace();
                    const hit = (pkg?.faces?.assets || []).find((a) => a.title === typed || a.id === typed);
                    id = hit ? hit.id : typed;
                } catch (_e) { id = typed; }
            }
            const to = this.container?.querySelector?.('#wl-f-to')?.value || '';
            const r = (() => { try { return this.app.economyStartGift({ assetId: id, to }); } catch (e) { return { ok: false, reason: 'threw' }; } })();
            this._afterWrite(r);
        });
    }
    _bindFormGo(btnId, fn) {
        const b = (() => { try { return this.container?.querySelector?.('#' + btnId); } catch (_e) { return null; } })();
        if (b) b.addEventListener('click', fn);
    }
    /** 写后统一处理：成功与失败都要**说清楚**（失败不许静默） */
    _afterWrite(r) {
        const ok = r && r.ok;
        const box = (() => { try { return this.container?.querySelector?.('#wl-eco-form'); } catch (_e) { return null; } })();
        if (box && !ok) {
            box.innerHTML = '<div class="wl-empty wl-cannot">没有成功：'
                + this._esc(this._failText(r && r.reason)) + '</div>';
            return;
        }
        this._draw();
    }
    /** 失败归因文案（把内核的 reason 翻成人话；未知原值照显，不吞） */
    _failText(reason) {
        const map = {
            'amount-must-be-positive': '金额必须大于 0',
            'insufficient-currency': '钱不够',
            'insufficient-trust': '信任度不够',
            'missing-asset-title': '没填买什么',
            'asset-not-found': '找不到这件资产',
            'owner-mismatch': '持有者对不上（可能已被转走）',
            'no_store': '交易真源不可用',
            'infeasible': '这笔交易当前不可行'
        };
        return map[reason] || ('未成功（原值：' + String(reason || '未知') + '）');
    }
    /** 撤销：先看预告再执行 —— 部分撤销必须在点击后就写明，不是执行完才说 */
    _doUndo(txId) {
        let pv = null;
        try { pv = this.app.economyPreviewUndo(txId); } catch (_e) { pv = null; }
        if (!pv || !pv.canUndo) {
            const box = (() => { try { return this.container?.querySelector?.('#wl-eco-form'); } catch (_e) { return null; } })();
            if (box) box.innerHTML = '<div class="wl-empty wl-cannot">这笔不能撤销：' + this._esc(String(pv && pv.reason)) + '</div>';
            return;
        }
        const r = (() => { try { return this.app.economyRollback(txId); } catch (e) { return { ok: false, reason: 'threw' }; } })();
        const box = (() => { try { return this.container?.querySelector?.('#wl-eco-form'); } catch (_e) { return null; } })();
        if (box && r && r.ok) {
            /* 已撤销的行**留在列表里**，这里给一句即时回执 */
            box.innerHTML = '<div class="wl-empty">已撤销'
                + (r.tx && r.tx.partialRollback ? '（**只撤销了一部分**：有不可逆步骤，钱退回来了，已铸的来历撤不掉）' : '（钱与归属已回到原值，痕迹留在列表里）')
                + '</div>';
        }
        this._draw();
    }
}
