/* ========================================================
 * socialguard-view.js — [v3.50.0] 熟人可见性案头 · 视图
 * 与号与尖括号走 String.fromCharCode 拼装形；挂载走 shell.getContentContainer
 * （v3430~v3480 案头先例），不碰 document.getElementById / document.body。
 * 键面话术本文件不重列，读数取不出来画横线。
 * ======================================================== */
'use strict';
import { esc } from '../../config/esc-face.js';
import { visibleTo, isStoryAlive, seenAtOf } from './socialguard-data.js';
import { confirmDestroy } from '../../config/destructive-confirm.js';
import { numeralText } from '../../config/num-face.js';

const DASH = String.fromCharCode(45, 45);
/* [R29-DM4] 删帖拒绝因（`deleteGuard` 的三档）翻人话：认不出的码原样上屏，不猜。 */
const DELETE_WHY_TEXT = {
    'already_gone': '没删成：这条帖已经不在了',
    'not_visible': '没删成：这条帖你看不到',
    'not_author': '没删成：不是你发的帖（删别人的帖不归这一层管）',
};


export class SocialguardView {
    /* [R29-DM4] _note：本层动作（删帖 / 清通知）的返回包只在这里报一句话，
     *   不用台账冒充用户可见反馈（台账是给复盘看的，不是给操作的）。 */
    constructor(app) { this.app = app; this.root = null; this._note = ''; }
    _mount(target) {
        const shell = this.app && this.app.shell;
        const container = target || (shell && typeof shell.getContentContainer === 'function' ? shell.getContentContainer() : null);
        if (!container) return null;
        /* [R30 · 合并第 3 组] 容器可能换成宿主页签体（每次宿主 render 都重建）：
         *   同一容器就复用旧根（原行为），换了容器就重挂 —— 否则会返回一个已经脱落的旧节点。 */
        if (this.root && this.root.parentNode === container) return this.root;
        container.innerHTML = '';
        const root = document.createElement('div');
        root.className = 'sg-root';
        container.appendChild(root);
        this.root = root;
        return this.root;
    }
    render(vm, target) {
        const el = this._mount(target);
        if (!el) return;
        el.innerHTML = this._html(vm);
        this._bind(el, vm);
    }
    _html(vm) {
        const parts = [];
        parts.push('<div class="sg-wrap">');
        parts.push(this._head(vm));
        parts.push(this._tabs(vm));
        if (vm.tab === 'board') parts.push(this._board(vm));
        else if (vm.tab === 'feed') parts.push(this._feed(vm));
        else if (vm.tab === 'contacts') parts.push(this._contacts(vm));
        else if (vm.tab === 'check') parts.push(this._check(vm));
        else parts.push(this._ledger(vm));
        parts.push('</div>');
        return parts.join('');
    }
    _head(vm) {
        const r = vm.readings || {};
        return '<div class="sg-head"><div class="sg-face">' + esc(vm.face) + '</div>' +
            '<div class="sg-readings">' +
            this._kv('帖子', numeralText(r.posts)) + this._kv('故事', numeralText(r.stories)) +
            this._kv('人脉', numeralText(r.contacts)) + this._kv('看过', numeralText(r.seenCount)) +
            this._kv('赞', numeralText(r.likeCount)) + this._kv('评论', numeralText(r.commentCount)) +
            '</div></div>';
    }
    _kv(k, v) { return '<div class="sg-kv"><span>' + esc(k) + '</span><span>' + esc(v) + '</span></div>'; }
    _tabs(vm) {
        const tabs = [['board', '看板'], ['feed', '动态'], ['contacts', '人脉'], ['check', '判定'], ['ledger', '台账']];
        let h = '<div class="sg-tabs">';
        for (const t of tabs) {
            const on = vm.tab === t[0] ? ' sg-tab-on' : '';
            h += '<button class="sg-tab' + on + '" data-tab="' + esc(t[0]) + '">' + esc(t[1]) + '</button>';
        }
        return h + '</div>';
    }    _board(vm) {
        let h = '<div class="sg-board">';
        h += '<div class="sg-sec"><h3>可见性判定（选一帖一看者）</h3>' +
            '<div class="sg-kv">' + this._kv('说明', '在动态页签点「验」逐帖判定') + '</div></div>';
        h += '<div class="sg-sec"><h3>收帖库（JSON）</h3>' +
            '<textarea class="sg-input" data-in="posts"></textarea>' +
            '<button class="sg-btn" data-act="intake-posts">收下帖子库</button>' +
            '<button class="sg-btn" data-act="clear-posts">清帖子库</button></div>';
        return h + '</div>';
    }
    _feed(vm) {
        let h = '<div class="sg-feed">';
        const rows = (vm.posts || []).concat(vm.stories || []);
        if (!rows.length) h += '<div class="sg-empty">还没有帖子。回看板收下帖子库。</div>';
        for (const p of rows) {
            const alive = p.kind === 'story' ? isStoryAlive(p, Date.now()) : true;
            const vis = visibleTo(p, 'user');
            const seen = seenAtOf(p.seenBy && p.seenBy['user']) !== null;
            const tone = (!alive || !vis) ? 'sg-row-off' : 'sg-row-ok';
            h += '<div class="sg-row ' + tone + '"><span class="sg-row-kind">' + esc(p.kind) + '</span>' +
                '<span class="sg-row-author">' + esc(p.authorId) + '</span>' +
                '<span class="sg-row-text">' + esc((p.text || '').slice(0, 60)) + '</span>' +
                '<span class="sg-row-badges">' + (vis ? '可见' : '不可见') + (seen ? '·已看' : '·未看') + (!alive ? '·已过期' : '') + '</span>' +
                '<button class="sg-btn" data-act="check" data-id="' + esc(p.id) + '">验</button>' +
                '<button class="sg-btn" data-act="seen" data-id="' + esc(p.id) + '">记已看</button>' +
                /* [R29-DM4] 删帖入口：只对「我发的」放开（删得动删不动由 app.deletePost 的
                 *   deleteGuard 判：already_gone / not_visible / not_author 逐因回话）。 */
                (p.authorId === 'user' ? '<button class="sg-btn" data-act="del" data-id="' + esc(p.id) + '">删</button>' : '') +
                '</div>';
        }
        return h + '</div>';
    }    _contacts(vm) {
        let h = '<div class="sg-contacts">';
        h += '<div class="sg-sec"><h3>收人脉册（JSON）</h3>' +
            '<textarea class="sg-input" data-in="contacts"></textarea>' +
            '<button class="sg-btn" data-act="intake-contacts">收下人脉册</button>' +
            '<button class="sg-btn" data-act="clear-contacts">清人脉册</button></div>';
        const rows = vm.contacts || [];
        if (!rows.length) h += '<div class="sg-empty">还没有人脉。</div>';
        for (const c of rows) {
            h += '<div class="sg-row"><span class="sg-row-author">' + esc(c.ownerCharId || '?') + ' → ' + esc(c.actorId || '?') + '</span>' +
                '<span class="sg-row-badges">' + esc(c.relationship || '无备注') + (c.mayInteract ? '·可互动' : '') + (c.mayPost ? '·可发帖' : '') + (c.mayStory ? '·可发故事' : '') + '</span></div>';
        }
        return h + '</div>';
    }
    _check(vm) {
        let h = '<div class="sg-check"><div class="sg-empty">回动态页签点「验」看逐帖判定结果。</div>';
        /* [R29-DM4] 历史摘要：逐帖「验」是单条的，这里补一条「这个人我这边看得到哪些帖」。
         *   口径不在这里筛——`app.summaryFor(actorId)` 已按可见性 + 已看记账过滤并排序。 */
        const rows = this.app.summaryFor('user');
        h += '<div class="sg-sec"><h3>「user」可见的历史（最多 ' + String(rows.length) + ' 条）</h3>';
        if (!rows.length) h += '<div class="sg-empty">这条身份名下还没有可见的历史帖。</div>';
        for (const r of rows) {
            h += '<div class="sg-row"><span>' + esc(r.authorId) + '</span>' +
                '<span class="sg-row-text">' + esc((r.text || '').slice(0, 60)) + '</span></div>';
        }
        return h + '</div></div>';
    }
    _ledger(vm) {
        let h = '<div class="sg-ledger">';
        h += '<div class="sg-actions"><button class="sg-btn" data-act="clean-notif">清通知（记一次）</button>' +
            '<button class="sg-btn" data-act="clear-ledger">清台账</button></div>';
        /* [R29-DM4] 上一次动作的返回包只在这里报；没动作就是空串，不印空行。 */
        if (this._note) h += '<div class="sg-row" role="status" data-sg-note="1">' + esc(this._note) + '</div>';
        const rows = vm.ledger || [];
        if (!rows.length) h += '<div class="sg-empty">台账还没有记录。</div>';
        for (const e of rows) {
            h += '<div class="sg-row"><span>' + esc(e.action) + '</span><span>' + esc(e.detail || DASH) + '</span></div>';
        }
        if (vm.dropped > 0) h += '<div class="sg-dropped">台账挤掉 ' + String(vm.dropped) + ' 条</div>';
        return h + '</div>';
    }
    _bind(el) {
        const self = this;
        el.querySelectorAll('[data-tab]').forEach(function (b) {
            b.addEventListener('click', function () { self.app.setTab(b.getAttribute('data-tab')); });
        });
        el.querySelectorAll('[data-act]').forEach(function (b) {
            b.addEventListener('click', function () {
                const act = b.getAttribute('data-act');
                const id = b.getAttribute('data-id');
                if (act === 'intake-posts') {
                    const ta = el.querySelector('[data-in="posts"]');
                    self.app.intakePosts(ta ? ta.value : '');
                } else if (act === 'intake-contacts') {
                    const ta = el.querySelector('[data-in="contacts"]');
                    self.app.intakeContacts(ta ? ta.value : '');
                } else if (act === 'seen') {
                    self.app.applySeen(id, 'user');
                } else if (act === 'check') {
                    self.app.checkPost(id, 'user', 'user');
                } else if (act === 'del') {
                    /* [R29-DM4] 删帖：返回包逐因翻话，删失败也要有字（旧版点了没反应像坏按钮）。 */
                    if (!confirmDestroy({
                        appId: 'socialguard',
                        action: '删掉这条帖',
                        what: '帖 ' + id + '（自己发的才删得动）',
                    })) return;
                    const dr = self.app.deletePost(id, 'user');
                    const whyText = DELETE_WHY_TEXT[String(dr.why || '')] || ('没删成：' + String(dr.why || 'unknown') + '（认不出的码原样显示）');
                    self._note = dr.ok ? ('已删 ' + id + (dr.saved === true ? '（已落盘）' : '（没落盘，重开就回来）')) : whyText;
                    self.app.render();
                } else if (act === 'clean-notif') {
                    /* [R29-DM4] 通知清理：本层只记「扫过一次」并把 dropped 交给源（源直接改库，
                     *   这一层不删任何通知）——所以按钮话术是「记一次」，不冒充真的清了。 */
                    const cr = self.app.cleanNotifications();
                    self._note = (cr && cr.ok === true)
                        ? '通知清理已受理：源通知由上游直接改库，这一层只记一次扫描'
                        : '通知清理没受理（返回包不是 ok）';
                    self.app.render();
                } else if (act === 'clear-posts') {
                    if (!confirmDestroy({
                        appId: 'socialguard',
                        action: '清空帖子快照',
                        what: '可见性判定用的帖子快照',
                    })) return;
                    self.app.clearPosts();
                } else if (act === 'clear-contacts') {
                    if (!confirmDestroy({
                        appId: 'socialguard',
                        action: '清空联系人快照',
                        what: '可见性判定用的联系人快照',
                    })) return;
                    self.app.clearContacts();
                } else if (act === 'clear-ledger') {
                    if (!confirmDestroy({
                        appId: 'socialguard',
                        action: '清空台账',
                        what: '治理动作台账',
                    })) return;
                    self.app.clearLedger();
                }
            });
        });
    }
}