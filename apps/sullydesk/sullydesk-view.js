/* ========================================================
 * sullydesk-view.js — [v3.53.0] SullyOS 治理案头 · 视图
 * 挂载走 shell.getContentContainer；与号与尖括号走拼装形。
 * ======================================================== */
'use strict';
import { esc } from '../../config/esc-face.js';
import { confirmDestroy } from '../../config/destructive-confirm.js';
/* [R27-O10] 审计三态 / 命中截断 / 机器码命中原因 / 读数有没有 —— 文案一律来自纯面。 */
import { levelOf, hitsOf, hitsNoteOf, whyTextOf, readStateOf, jsonErrorTextOf, ledgerNoteOf } from './verdict-face.js';
/* [R28-BO10] 工单段的墙钟只走唯一出口（E2 门禁：白名单外不许出现裸 Date.now()）。 */
import { wallNow } from '../../config/time-source.js';
/* [R28-BO10] 优先级与状态的中文名来自纯面的闭集表：页面不许把机器码（high / open）直接上屏。 */
import { PRIORITY_LABELS, STATUS_LABELS } from './ticket-desk-face.js';
const DASH = String.fromCharCode(45, 45);
/* [R28-BO10] 工单返回包的机器码翻人话；认不出的码原样显示。 */
const TICKET_REASON_TEXT = {
    'title-required': '标题不能空（没有标题的工单不许开）',
    'at-required': '时间没取到（不补墙钟）',
    'bad-priority': '优先级只有低 / 普通 / 高 / 紧急四档',
    'bad-template': '这个模板名认不出',
    'text-required': '回复内容不能空',
    'not-found': '账里没有这张单',
    'already-closed': '这张单已经关闭，只能看'
};
/** 工单动作的返回包翻一句话。 */
export function ticketResultText(act, r) {
    if (r && r.ok === true) {
        if (act === 'open') return '已开单 ' + String(r.id || '') + (r.bodyFrom === 'template' ? '（正文来自模板）' : '');
        if (act === 'reply') return '已回复（第 ' + String(r.count || 0) + ' 条）';
        if (act === 'close') return '已关闭';
        if (act === 'pri') return r.unchanged ? '优先级本来就是这一档' : ('优先级已改为 ' + String(r.row && r.row.priority || ''));
        if (act === 'tpl') return String(r.note || (r.applied ? '模板已套用' : '模板未覆盖已有正文'));
        return '工单已更新';
    }
    const code = String((r && r.reason) || '');
    return TICKET_REASON_TEXT[code] || ('没成：' + (code || 'unknown'));
}

export class SullydeskView {
    constructor(app) { this.app = app; this.root = null; this._note = ''; this._noteBad = false; this._vmLast = null; this._rosterNote = ''; }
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
        this._vmLast = vm;
        el.innerHTML = this._html(vm);
        this._bind(el);
    }
    /* [R28-BO10] 治理工单段：账全部来自 app.ticketOverview()，视图不判谁该关、也不缓存读数。 */
    _tickets(vm) {
        const app = this.app;
        const ov = (app && typeof app.ticketOverview === 'function') ? app.ticketOverview() : null;
        let h = '<div class="sd2-sec"><h3>治理工单（发现之后怎么办）</h3>';
        if (!ov) {
            h += '<div class="sd2-empty">工单账不在位（不是「没有待办」）</div>';
            return h + '</div>';
        }
        const list = ov.tickets || [];
        h += '<div class="sd2-row" data-sd2-t-line="' + (list.length ? 'ok' : 'empty') + '">' + esc(ov.line) + '</div>';
        const st = ov.stats || { line: '', oldest: null };
        h += '<div class="sd2-note" data-sd2-t-stats="' + (st.total === 0 ? 'empty' : 'ok') + '">' + esc(st.line) + '</div>';
        if (st.oldest) {
            h += '<div class="sd2-row"><span>最老未关闭</span><span>' + esc(st.oldest.id) + ' ' + esc(st.oldest.title) +
                (st.oldest.ageHours === null ? '' : '（' + String(st.oldest.ageHours) + ' 小时）') + '</span></div>';
        }
        h += '<div class="sd2-row"><span>开单</span>' +
            '<input class="sd2-input" data-sd2-t-title type="text" placeholder="标题（必填）" />' +
            '<button class="sd2-btn" data-sd2-t="open" data-sd2-t-pri="normal">开单</button>' +
            '<button class="sd2-btn" data-sd2-t="open" data-sd2-t-pri="urgent">紧急开单</button></div>';
        h += '<div class="sd2-row"><span>回复</span>' +
            '<input class="sd2-input" data-sd2-t-reply type="text" placeholder="回复内容（对选中的那张单）" /></div>';
        if (!list.length) h += '<div class="sd2-empty">一张单都还没开。</div>';
        for (const t of list) {
            const on = ov.selected === t.id ? ' sd2-tone-ok' : '';
            h += '<div class="sd2-row' + on + '" data-sd2-t-row="' + esc(t.id) + '">' +
                '<span>' + esc(t.id) + '</span>' +
                '<span>' + esc(t.title) + '</span>' +
                '<span>' + esc(PRIORITY_LABELS[t.priority] || t.priority) + ' · ' + esc(STATUS_LABELS[t.status] || t.status) + ' · 回复 ' + String(t.replies) + '</span>' +
                '<button class="sd2-btn" data-sd2-t="select" data-sd2-t-id="' + esc(t.id) + '">选中</button>' +
                '<button class="sd2-btn" data-sd2-t="reply" data-sd2-t-id="' + esc(t.id) + '">回复</button>' +
                '<button class="sd2-btn" data-sd2-t="pri" data-sd2-t-pri="urgent" data-sd2-t-id="' + esc(t.id) + '">提紧急</button>' +
                '<button class="sd2-btn" data-sd2-t="close" data-sd2-t-id="' + esc(t.id) + '">关闭</button></div>';
        }
        const tl = ov.templates || { rows: [], line: '' };
        h += '<div class="sd2-row"><span>模板</span>' +
            (tl.rows || []).map(function (tp) {
                return '<button class="sd2-btn" data-sd2-t="tpl" data-sd2-t-tpl="' + esc(tp.id) + '">' + esc(tp.title) + '</button>';
            }).join('') + '</div>';
        h += '<div class="sd2-note">模板只填正文：这张单已经有正文就不覆盖。套用对象是当前选中的那张单。</div>';
        if (this._note) {
            h += '<div class="sd2-row' + (this._noteBad ? ' sd2-tone-warn' : ' sd2-tone-ok') + '" role="status" data-sd2-t-note="1">' + esc(this._note) + '</div>';
        }
        return h + '</div>';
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
        /* [R29-DM4] 分组档位：档位不再只是死数字。
         *   ① 收花名册（items / groups）→ `app.setRoster`，档位计数由纯面现算；
         *   ② 每个档位改成可点键 → `app.filterBy(id)`，下面的行表只显示这一档的条目；
         *   ③ 「当前档位 N 条 / 全册 M 条」是给用户的读数：过滤掉了多少，一眼能看出来。 */
        h += '<div class="sd2-sec"><h3>分组档位</h3>';
        h += '<textarea class="sd2-input" data-sd2-roster placeholder=\'{"items":[{"id":"a1","name":"甲","groupId":"g1"}],"groups":[{"id":"g1","name":"第一组"}]}\'></textarea>';
        h += '<button class="sd2-btn" data-sd2-r="intake">收花名册</button>';
        if (this._rosterNote) h += '<div class="sd2-note" role="status" data-sd2-roster-note="1">' + esc(this._rosterNote) + '</div>';
        const fid = vm.filterId || 'all';
        h += ((vm.chips || []).map(function (chip) {
            const on = chip.id === fid ? ' sd2-tone-ok' : '';
            return '<button class="sd2-btn sd2-chip' + on + '" data-sd2-f="' + esc(chip.id) + '">' + esc(chip.label) + ' ' + String(chip.count) + '</button>';
        }).join(''));
        const sel = this.app.filterBy(fid);
        h += '<div class="sd2-note" data-sd2-f-id="' + esc(fid) + '">当前档位 ' + String(sel.length) + ' 条 · 全册 ' + String((vm.items || []).length) + ' 条</div>';
        if (!sel.length) h += '<div class="sd2-empty">这一档没有条目（不是「没收花名册」）。</div>';
        for (const it of sel) {
            h += '<div class="sd2-row"><span>' + esc(String((it && it.id) || '')) + '</span><span>' + esc(String((it && it.name) || '')) + '</span></div>';
        }
        h += '</div>';
        h += '<div class="sd2-sec"><h3>台账</h3>';
        if (!(vm.ledger || []).length) h += '<div class="sd2-empty">台账还没有记录。</div>';
        for (const e of (vm.ledger || []).slice(0, 20)) h += '<div class="sd2-row"><span>' + esc(e.action) + '</span><span>' + esc(e.detail || DASH) + '</span></div>';
        /* 台账只留最近 N 条：被挤掉的条数早就算在 vm.dropped 里，旧版一个字都没印。 */
        const ln = ledgerNoteOf(vm.dropped, vm.ledgerMax);
        if (ln) h += '<div class="sd2-note" data-sd2-dropped="' + String(vm.dropped) + '">' + esc(ln) + '</div>';
        h += '</div>';
        h += this._tickets(vm);
        h += '</div>';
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
        /* [R29-DM4] 分组档位的两个动作：收花名册 / 切档位（都只转手给 App）。 */
        el.querySelectorAll('[data-sd2-r]').forEach(function (b) {
            b.addEventListener('click', function () {
                const ta = el.querySelector('[data-sd2-roster]');
                const raw = ta ? String(ta.value || '') : '';
                let o = null;
                try { o = raw.trim() ? JSON.parse(raw) : null; } catch (_e) { o = null; }
                if (!o || typeof o !== 'object') {
                    self._rosterNote = '这份花名册不是 JSON（没收，档位照旧）';
                    self.app.render();
                    return;
                }
                self.app.setRoster(o.items, o.groups);
                self._rosterNote = '已收下 ' + String((o.items || []).length) + ' 个条目 · ' + String((o.groups || []).length) + ' 个分组';
                self.app.render();
            });
        });
        el.querySelectorAll('[data-sd2-f]').forEach(function (b) {
            b.addEventListener('click', function () {
                self.app.filterBy(String(b.getAttribute('data-sd2-f') || 'all'));
                self.app.render();
            });
        });
        /* [R28-BO10] 工单动作：select / open / reply / close / pri / tpl。
         *   视图不判「这张单该不该关」—— 六个动作一律交给 App，这里只翻人话。 */
        el.querySelectorAll('[data-sd2-t]').forEach(function (b) {
            b.addEventListener('click', function () {
                const act = String(b.getAttribute('data-sd2-t') || '');
                const id = String(b.getAttribute('data-sd2-t-id') || '');
                const pri = String(b.getAttribute('data-sd2-t-pri') || '');
                const tpl = String(b.getAttribute('data-sd2-t-tpl') || '');
                const titleEl = el.querySelector('[data-sd2-t-title]');
                const replyEl = el.querySelector('[data-sd2-t-reply]');
                const at = wallNow();
                if (act === 'select') {
                    self.app.selectTicket(id);
                    self._note = '已选中 ' + id + '（模板与回复都对它）';
                    self._noteBad = false;
                    self.app.render();
                    return;
                }
                let r = null;
                if (act === 'open') {
                    r = self.app.openTicket({ title: titleEl ? String(titleEl.value || '') : '', priority: pri, at: at });
                } else if (act === 'reply') {
                    r = self.app.replyTicket(id, replyEl ? String(replyEl.value || '') : '', at);
                } else if (act === 'close') {
                    r = self.app.closeTicket(id, '前台关闭', at);
                } else if (act === 'pri') {
                    r = self.app.setTicketPriority(id, pri, at);
                } else if (act === 'tpl') {
                    const target = id || self.app._ticketSelected || '';
                    r = self.app.applyTicketTemplate(target, tpl, at);
                }
                if (!r) return;
                self._note = ticketResultText(act, r);
                self._noteBad = r.ok !== true;
                self.app.render();
            });
        });
    }
}