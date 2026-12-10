/* ========================================================
 * accessdesk-view.js — [v3.93.0 · 拓展计划 R-X9] 无障碍操作台 · 视图（纯渲染）
 * 挂载走 shell.getContentContainer；与号/尖括号走拼装形（不在模板串里出现裸尖括号）。
 *
 * 【本视图刻意不做的事】
 *   · 动作白名单只有四个 data-ax-act 值：level / compact / theme / preview。
 *   · 不检测、不写 storage、不碰 documentElement —— 一切转 app.act() 交咽喉。
 *   · 不只靠颜色：每个开关都带**文字**（当前值写在标签旁），状态行带文字与符号。
 *   · 放大量与窄屏：类名与 data-ax-* 全部来自内核的 guard（视图不自己算断点）。
 * ========================================================= */
'use strict';
import { esc } from '../../config/esc-face.js';
/* [R27-O9] 读数「有没有」与「是多少」分开；焦点环的机器码翻人话；留痕文本一律来自纯面。 */
import { countsText, journalLineOf } from './audit-face.js';
/* [R28-BO9] 墙钟只走唯一出口（E2 门禁：白名单外不许出现裸 Date.now()）。 */
import { wallNow } from '../../config/time-source.js';
const LEVEL_TEXT = { standard: '标准', enhanced: '增强', large: '大字号' };
const THEME_TEXT = { auto: '跟随系统', light: '浅色', dark: '深色' };
const SOURCE_TEXT = { user: '你自己选的', policy: '跟随系统设置', default: '默认值' };
/* [R28-BO9] 访客返回包的机器码翻人话。认不出的码原样显示（不编一句好话遮住）。 */
const VISITOR_REASON_TEXT = {
    'name-required': '名字不能空（没有名字的访客不许登记）',
    'at-required': '时间没取到（不补墙钟）',
    'blocked': '这位在拉黑名单里，不予登记',
    'duplicate-pending': '同名访客已经在等批了',
    'bad-decision': '裁决只有放行 / 拒绝两种',
    'not-found': '账里没有这一条',
    'already-decided': '这条已经裁决过，不再改',
    'blocked-visitor': '这位在拉黑名单里，不许放行',
    'duplicate-block': '这个名字已经在名单里',
    'blocklist-full': '名单满了（先移出几个）'
};
/** 访客动作的返回包翻一句话（ok 与失败分开说）。 */
export function visitorResultText(act, r) {
    if (r && r.ok === true) {
        if (act === 'register') return '已登记 ' + String(r.id || '') + '（待批）';
        if (act === 'approve') return '已放行';
        if (act === 'deny') return '已拒绝';
        if (act === 'block') return String(r.note || '已加入名单');
        if (act === 'unblock') return '已移出名单';
        return '访客账已更新';
    }
    const code = String((r && r.reason) || '');
    return VISITOR_REASON_TEXT[code] || ('没成：' + (code || 'unknown'));
}

export class AccessdeskView {
    constructor(app) { this.app = app; this.root = null; this._exportText = ''; }
    _mount() {
        if (this.root && this.root.isConnected) return this.root;
        const shell = this.app && this.app.shell;
        const container = shell && typeof shell.getContentContainer === 'function' ? shell.getContentContainer() : null;
        if (!container) return null;
        container.innerHTML = '';
        const root = document.createElement('div');
        root.className = 'axd-root';
        container.appendChild(root);
        this.root = root;
        return this.root;
    }
    render(vm) {
        const el = this._mount();
        if (!el) return;
        /* 放大量与窄屏落到**本 App 自己的根**（不写 documentElement —— 那是咽喉的事）。
         *   两个 dataset 与内核的两格一一对应：band（字号档）/ narrow（窄屏）。 */
        el.setAttribute('data-ax-band', String(vm.guard && vm.guard.band || 'normal'));
        el.setAttribute('data-ax-narrow', vm.narrow ? '1' : '0');
        el.setAttribute('data-ax-guard', vm.guard && vm.guard.wrapActions ? 'wrap' : 'tight');
        el.innerHTML = this._html(vm);
        this._bind(el);
    }
    _rows(vm) {
        const g = vm.guard || {};
        /* 排版口径只认 vm.plan 一格（与咽喉的同名格对齐）；取不到才如实标「读不出」。 */
        const plan = vm.plan || null;
        const planNarrow = plan && plan.narrow === true;
        const planReason = plan ? String(plan.reason || '') : '读数还没取到';
        let h = '<div class="axd-box"><h3>这一屏会怎么排</h3>';
        h += '<div class="axd-row"><span class="axd-k">视口判定</span><span class="axd-v">' +
            (planNarrow ? '窄屏专门布局' : '标准布局') + '</span></div>';
        h += '<div class="axd-row"><span class="axd-k">依据</span><span class="axd-v axd-dim">' + esc(planReason) + '</span></div>';
        h += '<div class="axd-row"><span class="axd-k">字号档</span><span class="axd-v">' +
            esc(g.band === 'large' ? '大字号' : '标准字号') + '（' + esc(vm.fontPercent === null || vm.fontPercent === undefined ? '读不出' : String(vm.fontPercent) + '%') + '）</span></div>';
        h += '<div class="axd-row"><span class="axd-k">按钮行</span><span class="axd-v">' +
            (g.wrapActions ? '允许换行（放大后不压住旁边的按钮）' : '一行放得下') + '</span></div>';
        h += '<div class="axd-row"><span class="axd-k">状态行</span><span class="axd-v">' +
            (g.growRows ? '高度自适应（文字顶高不压下一行）' : '定高够用') + '</span></div>';
        h += '<div class="axd-row"><span class="axd-k">文字标签</span><span class="axd-v">' +
            (g.keepLabels ? '保留（不用图标替掉文字）' : '——') + '</span></div>';
        h += '<div class="axd-note">' + esc(g.note || '') + '</div>';
        return h + '</div>';
    }
    _levels(vm) {
        let h = '<div class="axd-box"><h3>操作层档位</h3>';
        h += '<div class="axd-caps">';
        for (const lv of vm.levels) {
            const on = vm.level === lv ? ' axd-cap-on' : '';
            h += '<button class="axd-cap' + on + '" data-ax-act="level" data-ax-value="' + esc(lv) + '" aria-pressed="' +
                (vm.level === lv ? 'true' : 'false') + '">' + esc(LEVEL_TEXT[lv] || lv) + '</button>';
        }
        h += '</div>';
        h += '<div class="axd-row"><span class="axd-k">已保存</span><span class="axd-v">' +
            esc(LEVEL_TEXT[vm.levelSaved] || vm.levelSaved) + '</span></div>';
        if (vm.previewing) {
            h += '<div class="axd-warn">正在预览「' + esc(LEVEL_TEXT[vm.level] || vm.level) + '」—— 还没有保存（预览不写任何东西）</div>';
        }
        h += '<div class="axd-acts">';
        /* [R27-O9] 这个按钮必须真落盘：旧版它与档位选择钮同形（data-ax-act="level"），
         *   绑定里一律走 preview，于是「按当前档保存」点了等于取消预览 —— 永远不写。
         *   加 data-ax-save 把这一个钮单独拎出来，它才真走 setLevel。 */
        h += '<button class="axd-btn" data-ax-act="level" data-ax-save="1" data-ax-value="' + esc(vm.level) + '">按当前档保存</button>';
        h += '<button class="axd-btn axd-btn-dim" data-ax-act="preview" data-ax-value="">退出预览</button>';
        h += '</div>';
        return h + '</div>';
    }
    _prefs(vm) {
        let h = '<div class="axd-box"><h3>个性化</h3>';
        h += '<div class="axd-caps">';
        for (const t of vm.themes) {
            const on = vm.theme === t ? ' axd-cap-on' : '';
            h += '<button class="axd-cap' + on + '" data-ax-act="theme" data-ax-value="' + esc(t) + '" aria-pressed="' +
                (vm.theme === t ? 'true' : 'false') + '">' + esc(THEME_TEXT[t] || t) + '</button>';
        }
        h += '</div>';
        h += '<div class="axd-row"><span class="axd-k">主题来源</span><span class="axd-v">' +
            esc(SOURCE_TEXT[vm.themeSource] || vm.themeSource) + '</span></div>';
        h += '<div class="axd-row"><span class="axd-k">紧凑列表</span><span class="axd-v">' +
            (vm.compact ? '开' : '关') + '</span>' +
            '<button class="axd-btn" data-ax-act="compact" data-ax-value="' + (vm.compact ? 'off' : 'on') + '">' +
            (vm.compact ? '关掉' : '打开') + '</button></div>';
        /* 低动画与字体缩放**指向既有真源**：本 App 只读不写，避免同一件事两个存储位。 */
        h += '<div class="axd-row"><span class="axd-k">低动画</span><span class="axd-v axd-dim">' +
            '当前 ' + esc(vm.motionLevel) + '（用设置页的「动效档位」，本页不重复一个开关）</span></div>';
        h += '<div class="axd-row"><span class="axd-k">字体缩放</span><span class="axd-v axd-dim">' +
            '用设置页的「字体大小」，本页只按它决定排版</span></div>';
        return h + '</div>';
    }
    _states(vm) {
        const m = vm.stateMark || {};
        let h = '<div class="axd-box"><h3>状态怎么读</h3>';
        h += '<div class="axd-row"><span class="axd-k">本页</span><span class="axd-v axd-mark axd-tone-' + esc(m.tone || 'muted') + '">' +
            esc(m.textFirst || '') + '</span><span class="axd-dim">' + esc(m.detail || '') + '</span></div>';
        h += '<div class="axd-legend">';
        h += '<span class="axd-legend-i axd-tone-good">成功 ✓</span>';
        h += '<span class="axd-legend-i axd-tone-bad">失败 ×</span>';
        h += '<span class="axd-legend-i axd-tone-muted">未知 ？</span>';
        h += '<span class="axd-legend-i axd-tone-muted">空 ○</span>';
        h += '</div>';
        /* [R27-O9] 旧版这里印的是 vm.counts 的四格 —— 而 host 缺席时那四格是**兜底的 0**，
         *   于是「读数还没取到」被写成了「成功 0 / 失败 0」。现在先答「有没有数」。 */
        h += '<div class="axd-row"><span class="axd-k">本会话读数</span><span class="axd-v" data-axd-counts="' + esc(vm.countsOut && vm.countsOut.state || 'absent') + '">' +
            esc(countsText(vm.countsOut)) + '</span></div>';
        h += '<div class="axd-note">颜色只是附加：上面每一行都带文字，去掉颜色也读得出差别。</div>';
        return h + '</div>';
    }
    _audit(vm) {
        const sc = vm.selfCheck || {};
        let h = '<div class="axd-box"><h3>可达性自检</h3>';
        h += '<div class="axd-row"><span class="axd-k">桌面图标可读名</span><span class="axd-v">' +
            (vm.namesMissing === null ? '（未取数）' : (vm.namesMissing === 0 ? '全部有名字' : ('缺 ' + String(vm.namesMissing) + ' 个'))) + '</span></div>';
        /* [R27-O9] 'unknown' 是机器码，旧版 esc 一下就上屏了。人话由 focusRingOf 给，
         *   并且它明确区分「没取到」与「没有焦点环」——这两件事处置相反。 */
        h += '<div class="axd-row"><span class="axd-k">焦点环</span><span class="axd-v axd-tone-' + esc(vm.focusRingOut && vm.focusRingOut.tone || 'muted') + '" data-axd-ring="' + esc(vm.focusRingOut && vm.focusRingOut.code || '') + '">' +
            esc(vm.focusRingOut ? vm.focusRingOut.text : '焦点环读数还没取到') + '</span></div>';
        const pr = vm.problems || { total: 0, shown: [], hidden: 0, bad: false, ran: false };
        h += '<div class="axd-self' + (pr.bad ? ' axd-self-bad' : '') + '" data-axd-self-total="' + String(pr.total) + '">' +
            (pr.bad ? ('自检 ' + String(pr.total) + ' 项：' + esc(pr.shown.join('；'))
                + (pr.hidden > 0 ? ('（此处只列 3 项，另有 ' + String(pr.hidden) + ' 项没显示）') : ''))
                : (pr.ran ? ('自检通过（' + String(sc.states || 0) + ' 态 / ' + String(sc.levels || 0) + ' 档 / ' + String(sc.bands || 0) + ' 字号档）')
                    : '自检还没跑过（不是「通过」）')) + '</div>';
        return h + '</div>';
    }
    /* [R28-BO9] 访客登记（通行台）：access 的另一半。
     *   与无障碍那一半并列摆，但账是独立的一本 —— 这一段的每一行都来自 app.visitorOverview()，
     *   视图不自己判「谁该放行」、也不缓存读数。 */
    _visitors(vm) {
        const app = this.app;
        const ov = (app && typeof app.visitorOverview === 'function') ? app.visitorOverview() : null;
        let h = '<div class="axd-box"><h3>访客登记（通行台）</h3>';
        if (!ov) {
            /* 降级要说清「账不在位」，而不是让主人以为今天没人来。 */
            h += '<div class="axd-note">访客账不在位（不是「今天没人来」）</div>';
            return h + '</div>';
        }
        const hist = ov.history || { rows: [], total: 0, empty: true, dropped: 0, counts: { pending: 0, approved: 0, denied: 0 } };
        h += '<div class="axd-row"><span class="axd-k">总账</span><span class="axd-v" data-axd-v-line="' + (hist.empty ? 'empty' : 'ok') + '">' + esc(ov.line) + '</span></div>';
        const nf = ov.notify || { state: 'no-entry', pending: [], line: '' };
        h += '<div class="axd-row"><span class="axd-k">通知</span><span class="axd-v" data-axd-v-notify="' + esc(nf.state) + '">' + esc(nf.line) + '</span></div>';
        h += '<div class="axd-acts">' +
            '<input class="axd-input" data-axd-v-name type="text" placeholder="访客名字" />' +
            '<input class="axd-input" data-axd-v-purpose type="text" placeholder="来意（可空）" />' +
            '<button class="axd-btn" data-axd-v="register">登记</button></div>';
        if (nf.pending && nf.pending.length > 0) {
            h += '<div class="axd-note">待批 ' + String(nf.pending.length) + ' 位</div>';
            for (const v of nf.pending) {
                h += '<div class="axd-row" data-axd-v-row="' + esc(v.id) + '">' +
                    '<span class="axd-k">' + esc(v.id) + '</span>' +
                    '<span class="axd-v">' + esc(v.name) + (v.purpose ? '（' + esc(v.purpose) + '）' : '') + '</span>' +
                    '<button class="axd-btn" data-axd-v="approve" data-axd-v-id="' + esc(v.id) + '">放行</button>' +
                    '<button class="axd-btn axd-btn-dim" data-axd-v="deny" data-axd-v-id="' + esc(v.id) + '">拒绝</button></div>';
            }
        }
        if (!hist.empty) {
            h += '<div class="axd-note">最近 ' + String(hist.shown) + ' 笔（共 ' + String(hist.total) + ' 笔' +
                (hist.dropped > 0 ? '，更早有 ' + String(hist.dropped) + ' 笔没显示' : '') + '）</div>';
            for (const v of hist.rows) {
                h += '<div class="axd-row"><span class="axd-k">' + esc(v.id) + '</span><span class="axd-v">' +
                    esc(v.name) + ' · ' + esc(v.status === 'approved' ? '已放行' : (v.status === 'denied' ? '已拒绝' : '待批')) +
                    ' · ' + esc(String(v.at)) + (v.purpose ? ' · ' + esc(v.purpose) : '') + '</span></div>';
            }
        }
        const bl = ov.blocklist || { rows: [], empty: true, line: '' };
        h += '<div class="axd-row"><span class="axd-k">名单</span><span class="axd-v" data-axd-v-block="' + (bl.empty ? 'empty' : 'ok') + '">' + esc(bl.line) + '</span></div>';
        h += '<div class="axd-acts">' +
            '<input class="axd-input" data-axd-v-blockname type="text" placeholder="要拉黑的名字" />' +
            '<button class="axd-btn" data-axd-v="block">加入名单</button>' +
            '<button class="axd-btn" data-axd-v="unblock">移出名单</button>' +
            '<button class="axd-btn axd-btn-dim" data-axd-v="export">导出</button></div>';
        if (this._exportText) {
            h += '<div class="axd-note">上次导出：</div><pre class="axd-pre" data-axd-v-export="1">' + esc(this._exportText) + '</pre>';
        }
        h += '<div class="axd-note">这一段是无障碍操作台目录里的「通行」那一半：账只在本次会话内存里，不写存储、换会话即清空。</div>';
        return h + '</div>';
    }
    /* 动作留痕：本会话点过什么、成了没成。空与「有记录」分开说。 */
    _journal(vm) {
        const j = vm.journal || { rows: [], text: '', empty: true, dropped: 0 };
        let h = '<div class="axd-box"><h3>本页动作留痕</h3>';
        h += '<div class="axd-note" data-axd-journal="' + (j.empty ? 'empty' : 'ok') + '">' + esc(j.text) + '</div>';
        for (const e of j.rows) {
            h += '<div class="axd-row axd-jrow' + (e.ok ? ' axd-jrow-ok' : ' axd-jrow-bad') + '"><span class="axd-k">#' + String(e.seq) + '</span>' +
                '<span class="axd-v">' + esc(journalLineOf(e)) + '</span></div>';
        }
        if (j.dropped > 0) h += '<div class="axd-note">留痕只留最近 20 条，更早有 ' + String(j.dropped) + ' 条被挤掉</div>';
        h += '<div class="axd-note">留痕只在本次会话里，不写存储、换会话即清空。</div>';
        return h + '</div>';
    }
    _html(vm) {
        let h = '<div class="axd-wrap">';
        h += '<div class="axd-head"><div class="axd-title">无障碍操作台</div>' +
            '<div class="axd-sub">键盘 / 触摸可达 · 放大不遮挡 · 状态不只靠颜色 · 窄屏专门布局</div>' +
            '<div class="axd-note">' + esc(vm.note) + '</div></div>';
        h += this._levels(vm);
        h += this._rows(vm);
        h += this._prefs(vm);
        h += this._states(vm);
        h += this._audit(vm);
        h += this._visitors(vm);
        h += this._journal(vm);
        if (vm.flash) h += '<div class="axd-flash' + (vm.flashBad ? ' axd-flash-bad' : '') + '" role="status">' + esc(vm.flash) + '</div>';
        return h + '</div>';
    }
    _bind(el) {
        const self = this;
        /* 动作白名单：四个 data-ax-act 值。preview 是纯视图态（不进 storage）。 */
        el.querySelectorAll('[data-ax-act]').forEach(function (b) {
            b.addEventListener('click', function () {
                const act = String(b.getAttribute('data-ax-act') || '');
                const val = String(b.getAttribute('data-ax-value') || '');
                if (act === 'preview') return self.app.preview(val);
                /* 档位按钮是**预览**不是立即落盘：换了档先让用户看见这一屏会怎么排，
                 *   确认（「按当前档保存」）之后才写 storage —— 见 box 里那一行提示。 */
                if (act === 'level') {
                    /* 保存钮：真写 storage（只有它带 data-ax-save）。 */
                    if (b.getAttribute('data-ax-save') === '1') return self.app.setLevel(val);
                    const saved = (self.app._displayedFace && self.app._displayedFace.level) || 'standard';
                    return self.app.preview(val === saved ? '' : val);
                }
                if (act === 'theme') return self.app.setTheme(val);
                if (act === 'compact') return self.app.setCompact(val === 'on');
                return null;
            });
        });
        /* [R28-BO9] 访客登记动作：register / approve / deny / block / unblock / export。
         *   视图不判「该不该放行」—— 六个动作一律交给 App（判定全在纯面），
         *   这里只负责把返回包翻成一句人话。 */
        el.querySelectorAll('[data-axd-v]').forEach(function (b) {
            b.addEventListener('click', function () {
                const act = String(b.getAttribute('data-axd-v') || '');
                const nameEl = el.querySelector('[data-axd-v-name]');
                const purposeEl = el.querySelector('[data-axd-v-purpose]');
                const blockEl = el.querySelector('[data-axd-v-blockname]');
                const name = nameEl ? String(nameEl.value || '') : '';
                const purpose = purposeEl ? String(purposeEl.value || '') : '';
                const blockedName = blockEl ? String(blockEl.value || '') : '';
                const at = wallNow();
                if (act === 'export') {
                    const text = self.app.visitorExportText();
                    self._exportText = text;
                    const tail = String(text.split('\n').slice(-1)[0] || '');
                    self._flashNote('访客账已导出：' + String(text.split('\n').length) + ' 行，校验 ' + tail, false);
                    return;
                }
                let r = null;
                if (act === 'register') r = self.app.registerVisitor({ name: name, purpose: purpose, at: at });
                else if (act === 'approve' || act === 'deny') {
                    r = self.app.decideVisitor(String(b.getAttribute('data-axd-v-id') || ''), act, at);
                } else if (act === 'block') {
                    r = self.app.blockVisitor({ name: blockedName, at: at, reason: '前台拉黑' });
                } else if (act === 'unblock') {
                    r = self.app.unblockVisitor(blockedName, at);
                }
                if (!r) return;
                self._flashNote(visitorResultText(act, r), r.ok !== true);
            });
        });
    }
    /** 把一句结果摆到 App 的提示位（复用既有 flash，不另开一段界面态）。 */
    _flashNote(text, bad) {
        const app = this.app;
        if (!app) return;
        app._flash = String(text || '');
        app._flashBad = !!bad;
        if (typeof app.render === 'function') app.render();
    }
}