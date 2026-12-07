/* ========================================================
 * sullydesk-view.js — [v3.53.0] SullyOS 治理案头 · 视图
 * 挂载走 shell.getContentContainer；与号与尖括号走拼装形。
 * ======================================================== */
'use strict';
import { esc } from '../../config/esc-face.js';
import { confirmDestroy } from '../../config/destructive-confirm.js';
/* [R27-O10] 审计三态 / 命中截断 / 机器码命中原因 / 读数有没有 —— 文案一律来自纯面。 */
import { levelOf, hitsOf, hitsNoteOf, whyTextOf, readStateOf, jsonErrorTextOf, ledgerNoteOf } from './verdict-face.js';
const DASH = String.fromCharCode(45, 45);

export class SullydeskView {
    constructor(app) { this.app = app; this.root = null; }
    _mount() {
        if (this.root) return this.root;
        const shell = this.app && this.app.shell;
        const container = shell && typeof shell.getContentContainer === 'function' ? shell.getContentContainer() : null;
        if (!container) return null;
        container.innerHTML = '';
        const root = document.createElement('div');
        root.className = 'sd2-root';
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
        let h = '<div class="sd2-wrap">';
        h += '<div class="sd2-sec"><h3>导出审计（贴回 JSON）</h3>' +
            /* 回填上一次贴的原文：出结果后不用重贴就能换一种口径重审。 */
            '<textarea class="sd2-input" data-in="export">' + esc(vm.rawText || '') + '</textarea>' +
            '<button class="sd2-btn" data-act="audit">审计</button>' +
            '<button class="sd2-btn" data-act="audit-expect">审计（预期含密钥）</button>' +
            '<button class="sd2-btn" data-act="clear-ledger">清台账</button></div>';
        /* [R27-O10] 先答「上一次的审计结果读没读到」：no_api / read_threw / absent / 脏值
         *   旧版全被压成 lastAudit=null，四种处境在页面上是同一种沉默。 */
        const rs = readStateOf(vm.auditRead, vm.freshAudit === true);
        h += '<div class="sd2-note" data-sd2-read="' + esc(rs.state) + '">' + esc(rs.text) + '</div>';
        /* 贴错 JSON 必须有话：旧版点了没反应，用户会以为按钮是坏的。 */
        if (vm.badJson) h += '<div class="sd2-row sd2-tone-warn" role="status" data-sd2-json="bad">' + esc(jsonErrorTextOf()) + '</div>';
        const la = vm.lastAudit;
        if (la) {
            const lv = levelOf(la.level);
            h += '<div class="sd2-sec"><h3>审计结果</h3><div class="sd2-row sd2-tone-' + esc(lv.tone) + '" data-sd2-level="' + esc(lv.code) + '">' +
                esc(lv.text) + '：' + esc(la.message) + '</div>';
            /* 两档含密钥的处置相反，必须写在页上，不能只给个英文键名。 */
            h += '<div class="sd2-note">' + esc(lv.advice) + '</div>';
            const hp = hitsOf(la, 10);
            for (const hit of hp.shown) {
                h += '<div class="sd2-row"><span>' + esc(hit.path) + '</span><span>' + esc(hit.masked) + ' · ' + esc(whyTextOf(hit.why)) + '</span></div>';
            }
            const hn = hitsNoteOf(hp);
            if (hn) h += '<div class="sd2-note" data-sd2-hit-hidden="' + String(hp.hidden) + '">' + esc(hn) + '</div>';
            h += '</div>';
        }
        h += '<div class="sd2-sec"><h3>分组档位</h3>' +
            ((vm.chips || []).map(function (chip) { return '<span class="sd2-chip">' + esc(chip.label) + ' ' + String(chip.count) + '</span>'; }).join('')) +
        '</div>';
        h += '<div class="sd2-sec"><h3>台账</h3>';
        if (!(vm.ledger || []).length) h += '<div class="sd2-empty">台账还没有记录。</div>';
        for (const e of (vm.ledger || []).slice(0, 20)) h += '<div class="sd2-row"><span>' + esc(e.action) + '</span><span>' + esc(e.detail || DASH) + '</span></div>';
        /* 台账只留最近 N 条：被挤掉的条数早就算在 vm.dropped 里，旧版一个字都没印。 */
        const ln = ledgerNoteOf(vm.dropped, vm.ledgerMax);
        if (ln) h += '<div class="sd2-note" data-sd2-dropped="' + String(vm.dropped) + '">' + esc(ln) + '</div>';
        h += '</div></div>';
        return h;
    }
    _bind(el) {
        const self = this;
        el.querySelectorAll('[data-act]').forEach(function (b) {
            b.addEventListener('click', function () {
                const act = b.getAttribute('data-act');
                if (act === 'audit' || act === 'audit-expect') {
                    const ta = el.querySelector('[data-in="export"]');
                    self.app.auditExportText(ta ? ta.value : '', act === 'audit-expect');
                    self.app.render();
                } else if (act === 'clear-ledger') {
                    if (!confirmDestroy({
                        appId: 'sullydesk',
                        action: '清空台账',
                        what: '导出审计台账',
                    })) return;
                    self.app.clearLedger(); }
            });
        });
    }
}