/* ========================================================
 * asset-view.js — [v2.61.0] 资产 App 视图
 * 词从 terms 来：标题/按钮/类目/空态一律 tw(T, key)，不硬编码现代腔。
 * 公开层正文来自引擎 renderAssetText，本层不另写量级词。
 * ======================================================== */
'use strict';
import { ASSET_REASONS, uiTermsOf, categoryWordsOf } from './asset-data.js';
/* [R27-O18] 引擎账目卡：`config/engine-ledger.js`（`tools/gen_engine_ledger.mjs` 生成）唯一消费点。 */
import { engineLedgerFace, engineLedgerTotals } from '../../config/engine-ledger-face.js';

function tw(T, key) {
    if (!T || typeof T !== 'object') return '';
    const v = T[key];
    return v == null ? '' : String(v);
}

export class AssetView {
    constructor(app) {
        this.app = app;
        this.container = null;
        this._pkg = null;
        /* [R28-BO16] 导出文本只在点了导出之后才有：不许默认摆一份看着像最新的摘要。 */
        this._pfExport = '';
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
        const face = (pkg && pkg.face) || { reason: ASSET_REASONS.off, state: 'off' };
        const era = (pkg && pkg.era) || 'modern';
        const T = uiTermsOf(era);
        const cats = categoryWordsOf(era);
        const html = [
            '<div class="as-root">',
            '  <header class="as-header">',
            '    <button aria-label="返回" class="as-nav" id="as-home"><i class="fa-solid fa-chevron-left"></i></button>',
            '    <h2>' + this._esc(tw(T, 'assetTab')) + '</h2>',
            '    <button aria-label="刷新" class="as-nav" id="as-refresh"><i class="fa-solid fa-rotate"></i></button>',
            '  </header>',
            '  <div class="as-body">',
            this._reasonCard(face, T, pkg),
            this._onboardCard(face, T, cats, pkg),
            this._actorsCard(face, T, pkg),
            this._entryCard(face, T, cats, pkg),
            this._settleCard(face, T, pkg),
            this._portfolioCard(face, T, pkg),
            this._settingsCard(T, pkg),
            this._engineCard(),
            '  </div>',
            '</div>'
        ].join('\n');
        try { this.container.innerHTML = html; } catch (_e) { /* 容器不可用 */ }
        this._bind();
    }

    _reasonCard(face, T, pkg) {
        const tone = face.reason === ASSET_REASONS.ready ? 'ok'
            : (face.reason === ASSET_REASONS.empty ? 'warn' : 'off');
        const today = pkg && pkg.today ? pkg.today : '';
        const head = face.reason === ASSET_REASONS.off ? tw(T, 'onboardTitle')
            : (face.reason === ASSET_REASONS.disabled ? tw(T, 'onboardTitle')
                : (face.reason === ASSET_REASONS.empty ? tw(T, 'emptyLedger') : tw(T, 'assetTab')));
        const hint = today ? (tw(T, 'today') + ' ' + today) : tw(T, 'settleNoToday');
        return [
            '<div class="as-card as-reason as-reason-' + tone + '">',
            '  <div class="as-reason-head">' + this._esc(head) + '</div>',
            '  <div class="as-reason-hint">' + this._esc(hint) + '</div>',
            '</div>'
        ].join('\n');
    }

    _onboardCard(face, T, cats, pkg) {
        if (face.reason !== ASSET_REASONS.off && face.reason !== ASSET_REASONS.disabled) return '';
        const ids = (pkg && Array.isArray(pkg.cats)) ? pkg.cats : Object.keys(cats || {});
        const chips = ids.map((id) => {
            const label = cats && cats[id] ? cats[id] : id;
            return '<label class="as-chip"><input type="checkbox" class="as-cat" data-cat="' +
                this._esc(id) + '" checked><span>' + this._esc(label) + '</span></label>';
        }).join('');
        return [
            '<div class="as-card">',
            '  <div class="as-card-title">' + this._esc(tw(T, 'onboardTitle')) + '</div>',
            '  <div class="as-chips">' + chips + '</div>',
            '  <button class="as-btn" id="as-start">' + this._esc(tw(T, 'onboardStart')) + '</button>',
            '</div>'
        ].join('\n');
    }

    _actorsCard(face, T, pkg) {
        const ready = face.reason === ASSET_REASONS.ready || face.reason === ASSET_REASONS.empty;
        if (!ready) return '';
        const rows = (pkg && pkg.proj && Array.isArray(pkg.proj.rows)) ? pkg.proj.rows : [];
        let body;
        if (!rows.length) {
            body = '<div class="as-empty">' + this._esc(tw(T, 'emptyLedger')) + '</div>';
        } else {
            body = rows.map((r) => {
                const text = r.publicText ? this._esc(r.publicText).replace(/\n/g, '<br>') : '';
                return [
                    '<div class="as-actor">',
                    '  <div class="as-actor-name">' + this._esc(r.name || r.key) + '</div>',
                    (text ? '  <div class="as-actor-text">' + text + '</div>' : ''),
                    '</div>'
                ].filter(Boolean).join('\n');
            }).join('\n');
        }
        return [
            '<div class="as-card">',
            '  <div class="as-card-title">' + this._esc(tw(T, 'sideHead')) +
            '<span class="as-count">' + rows.length + '</span></div>',
            body,
            '</div>'
        ].join('\n');
    }

    _entryCard(face, T, cats, pkg) {
        if (face.reason === ASSET_REASONS.off) return '';
        const ids = (pkg && Array.isArray(pkg.cats)) ? pkg.cats : Object.keys(cats || {});
        const opts = ids.map((id) => {
            const label = cats && cats[id] ? cats[id] : id;
            return '<option value="' + this._esc(id) + '">' + this._esc(label) + '</option>';
        }).join('');
        const actor = pkg && pkg.actorKey ? pkg.actorKey : '';
        return [
            '<div class="as-card">',
            '  <div class="as-card-title">' + this._esc(tw(T, 'instListTitle')) + '</div>',
            '  <input class="as-input" id="as-actor" value="' + this._esc(actor) + '" placeholder="' + this._esc(tw(T, 'sideHead')) + '">',
            '  <input class="as-input" id="as-label" placeholder="' + this._esc(tw(T, 'name')) + '">',
            '  <select class="as-input" id="as-cat">' + opts + '</select>',
            '  <input class="as-input" id="as-amount" placeholder="' + this._esc(tw(T, 'entryAmount')) + '">',
            '  <button class="as-btn" id="as-add">' + this._esc(tw(T, 'confirm')) + '</button>',
            '</div>'
        ].join('\n');
    }

    /* [R28-BO16] 组合卡（只读 + 导出）。
     *   引擎早就算好「按类净值」与「未定价条数」，但面板只渲染散文；这一张把汇总摊开：
     *   每类一行、占比一行、未定价**点名**、每角色流水一行。不自己求和，只读 App 的出口。 */
    _portfolioCard(face, T, pkg) {
        const ready = face.reason === ASSET_REASONS.ready || face.reason === ASSET_REASONS.empty;
        if (!ready) return '';
        let p = null;
        try { p = this.app.portfolioReadings ? this.app.portfolioReadings() : null; } catch (_e) { p = null; }
        if (!p) return '';
        const total = (p.total && p.total.total) ? p.total.total : { assets: 0, liabilities: 0, net: 0, unpricedCount: 0 };
        const rows = (p.total && Array.isArray(p.total.rows)) ? p.total.rows : [];
        const body = rows.length
            ? rows.map((r) => [
                '    <div class="as-row as-pf-row" data-pf-cat="' + this._esc(r.cat) + '">',
                '      <span class="as-k">' + this._esc(r.label) + '</span>',
                '      <span class="as-v">' + this._esc(String(r.assets) + ' / ' + String(r.liabilities)
                    + ' / ' + String(r.net)) + '</span>',
                '      <span class="as-note">' + this._esc(String(r.count) + ' 条'
                    + (r.unpricedCount ? (' · 未定价 ' + String(r.unpricedCount)) : '')) + '</span>',
                '    </div>',
            ].join('\n')).join('\n')
            : '    <div class="as-empty">还没有条目：这一格空着不是「全都归零」。</div>';
        const unpriced = (p.totalUnpriced && p.totalUnpriced.count)
            ? '    <div class="as-note as-pf-unpriced" data-pf-unpriced="' + this._esc(String(p.totalUnpriced.count)) + '">'
                + this._esc(p.totalUnpriced.line) + '</div>'
            : '    <div class="as-note">每条都已计价：净值这一格是完整的。</div>';
        const flowLines = (Array.isArray(p.actors) ? p.actors : [])
            .filter((a) => a && a.flows && a.flows.count)
            .map((a) => '    <div class="as-note as-pf-flow" data-pf-actor="' + this._esc(a.key) + '">'
                + this._esc(String(a.name) + '：' + String(a.flows.line)) + '</div>')
            .join('\n');
       const surfaceBad = (p.surface && p.surface.ok === false)
            ? '    <div class="as-note">组合面自检没过：' + this._esc(String((p.surface.problems || []).join(' / '))) + '</div>'
            : '';
        return [
            '  <section class="as-card as-pf" data-pf-state="' + this._esc(p.state || 'empty') + '">',
            '    <div class="as-card-title">资产组合<span class="as-count">' + String(p.entryCount || 0) + '</span></div>',
            '    <div class="as-reason">资产 ' + this._esc(String(total.assets)) + ' · 负债 '
                + this._esc(String(total.liabilities)) + ' · 净值 ' + this._esc(String(total.net))
                + (total.unpricedCount ? ('（另有 ' + String(total.unpricedCount) + ' 条没算进去）') : '') + '</div>',
            '    <div class="as-note">占比：' + this._esc(p.totalShare ? p.totalShare.line : '') + '</div>',
            body,
            unpriced,
            flowLines,
            surfaceBad,
            '    <button class="as-btn" id="as-pf-export">导出组合</button>',
            this._pfExport ? ('    <pre class="as-export" data-pf-export="1">' + this._esc(this._pfExport) + '</pre>') : '',
            '  </section>',
        ].filter(Boolean).join('\n');
    }

    _settleCard(face, T, pkg) {
        if (face.reason === ASSET_REASONS.off) return '';
        const today = pkg && pkg.today ? pkg.today : '';
        const note = today ? (tw(T, 'today') + ' ' + today) : tw(T, 'settleNoToday');
        return [
            '<div class="as-card">',
            '  <div class="as-card-title">' + this._esc(tw(T, 'ovThisPeriod')) + '</div>',
            '  <div class="as-empty">' + this._esc(note) + '</div>',
            '  <button class="as-btn" id="as-settle">' + this._esc(tw(T, 'confirm')) + '</button>',
            '</div>'
        ].join('\n');
    }

    /* [R27-O18] 引擎账目卡（只读）。
     *   O18 原文说这件 App「9402 行只有 7 处交互 = 万行无面」；实测更像「面 618 行 / 内核 8784 行」。
     *   这张卡就把这个比例摆出来，并点名**没被面层 import 的内核模块**——
     *   于是「为什么代码这么多却没有界面」有了可复核的答案，不用靠人写散文。
     */
    _engineCard() {
        const face = engineLedgerFace('asset');
        const all = engineLedgerTotals();
        const rows = face.rows.map((r) => '    <div class="as-row"><span class="as-k">' + this._esc(r.label)
            + '</span><span class="as-v">' + this._esc(r.value) + '</span></div>').join('\n');
        const list = face.unconsumed.length
            ? '    <ul class="as-engine-list">' + face.unconsumed.map((n) => '<li>' + this._esc(n) + '</li>').join('') + '</ul>'
            : '';
        return [
            '  <section class="as-card as-engine" data-engine-state="' + this._esc(face.state) + '" data-engine-app="asset">',
            '    <div class="as-card-title">引擎账目</div>',
            '    <div class="as-reason">' + this._esc(face.line) + '</div>',
            rows,
            list,
            face.summary ? ('    <div class="as-note">' + this._esc(face.summary) + '</div>') : '',
            '    <div class="as-note">全仓（' + this._esc(all.line) + '）。这些数是 `tools/gen_engine_ledger.mjs` 算的，'
            + '`--check` 会在代码改动后漂移时变红 —— 所以它不是一段会过期的说明文。</div>',
            '  </section>',
        ].join('\n');
    }
    _settingsCard(T, pkg) {
        const s = (pkg && pkg.settings) || {};
        const era = (pkg && pkg.era) || 'modern';
        return [
            '<div class="as-card">',
            '  <div class="as-card-title">' + this._esc(tw(T, 'assetTab')) + '</div>',
            '  <div class="as-row"><span class="as-label">' + this._esc(tw(T, 'assetTab')) + '</span>',
            '    <button class="as-switch ' + (s.injectToPrompt ? 'on' : '') + '" id="as-inject">' +
            this._esc(s.injectToPrompt ? tw(T, 'open') : tw(T, 'close')) + '</button></div>',
            '  <div class="as-row"><span class="as-label">' + this._esc(tw(T, 'sideNote')) + '</span>',
            '    <select class="as-input as-era" id="as-era">',
            '      <option value="modern"' + (era === 'modern' ? ' selected' : '') + '>modern</option>',
            '      <option value="ancient"' + (era === 'ancient' ? ' selected' : '') + '>ancient</option>',
            '      <option value="xianxia"' + (era === 'xianxia' ? ' selected' : '') + '>xianxia</option>',
            '    </select></div>',
            '</div>'
        ].join('\n');
    }

    _bind() {
        const el = this.container;
        if (!el || typeof el.querySelector !== 'function') return;
        const q = (sel) => { try { return el.querySelector(sel); } catch (_e) { return null; } };
        const win = (() => { try { return (typeof window !== 'undefined') ? window : globalThis; } catch (_e) { return globalThis; } })();
        const home = q('#as-home');
        if (home) home.addEventListener('click', () => {
            try { win.dispatchEvent(new win.CustomEvent('phone:goHome')); } catch (_e) {}
        });
        const refresh = q('#as-refresh');
        if (refresh) refresh.addEventListener('click', () => this._draw());
        const start = q('#as-start');
        if (start) start.addEventListener('click', () => {
            const picked = [];
            try {
                el.querySelectorAll('.as-cat:checked').forEach((n) => {
                    const id = n && n.getAttribute ? n.getAttribute('data-cat') : '';
                    if (id) picked.push(id);
                });
            } catch (_e) {}
            try { this.app.onboard(picked); } catch (_e) {}
            this._draw();
        });
        const add = q('#as-add');
        if (add) add.addEventListener('click', () => {
            const actor = q('#as-actor') && q('#as-actor').value;
            const label = q('#as-label') && q('#as-label').value;
            const cat = q('#as-cat') && q('#as-cat').value;
            const amount = q('#as-amount') && q('#as-amount').value;
            try { this.app.addEntry({ actorKey: actor, label: label, cat: cat, amount: amount }); } catch (_e) {}
            this._draw();
        });
        const settle = q('#as-settle');
        if (settle) settle.addEventListener('click', () => {
            try { this.app.settleNow(); } catch (_e) {}
            this._draw();
        });
        const pfExport = q('#as-pf-export');
        if (pfExport) pfExport.addEventListener('click', () => {
            let r = null;
            try { r = this.app.exportPortfolio ? this.app.exportPortfolio() : null; } catch (_e) { r = null; }
            this._pfExport = (r && r.ok) ? (r.text + '\n\n' + r.json) : '';
            this._draw();
        });
        const inject = q('#as-inject');
        if (inject) inject.addEventListener('click', () => {
            try { this.app.saveSettings({ injectToPrompt: !this.app.getSettings().injectToPrompt }); } catch (_e) {}
            this._draw();
        });
        const eraSel = q('#as-era');
        if (eraSel) eraSel.addEventListener('change', (e) => {
            try { this.app.saveSettings({ era: e && e.target ? e.target.value : 'modern' }); } catch (_e) {}
            this._draw();
        });
    }
}
