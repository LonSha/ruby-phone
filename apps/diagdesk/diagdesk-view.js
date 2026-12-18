/* ========================================================
 * diagdesk-view.js — [v3.47.0] 诊断案头 · 视图层
 * 照拄 archive / doujin / pvdesk / cotdesk 规格：_buildHTML() 拼串 →
 * innerHTML → _bindEvents()。只在 render / refresh 里读 App 现算值，
 * **不缓存投影**。
 *
 * 六条视图纪律（逐条对着源的静默失效）：
 *  ① **四态逐格分开画**：「还没收过存档」与「收下了但读不懂」与
 *     「没建过体检」不同形 —— 源把读不出来的那一份画成「就是空的」。
 *  ② **六态逐格计数**：认不出的另立一格，**不当还没发生**（源把认不出的
 *     状态当还没发生落下去）。
 *  ③ **缺栏位画格子不画 0**：「没这个栏位」与「这个栏位就是 0」不同形。
 *  ④ **迁移逐版画**：哪一步不用做 / 哪一步要做 / 哪一个动不了，逐格列 ——
 *     源一跳就是错。
 *  ⑤ **流水线逐格画**：十一步各列各的，认不出的步骤另立一格，
 *     **不硬塞进某一格**。
 *  ⑥ **矛盾要单独标**：状态为空却带着条数 —— 两个读数互相不成立，
 *     界面上一眼看得出（源在这里直接抛）。
 *
 * 本文件与数据层同守的纪律：不写正则字面量（本仓剥注释器是字符状态机，
 * 正则里的裸引号会让它卡住）；与号、双引号与单引号一律走**拼装形**。
 * ======================================================== */
'use strict';
import { DD_TEXT_MAX, DD_LEDGER_MAX, DD_ROWS_MAX, DD_ROLES_MAX, DD_DEPTH_MAX, DD_STATUS_TEXT, DD_DELTA_TEXT } from './diagdesk-data.js';
import { writeLanded } from '../../config/write-receipt.js';
/* [v4.109.0 · R13-O6] 空态四态（统一属性常量）。 */
import { FACE_ATTR } from '../../config/empty-face.js';
const AMP = String.fromCharCode(38);
const LT = String.fromCharCode(60);
const GT = String.fromCharCode(62);
const DQUOTE = String.fromCharCode(34);
const SQ = String.fromCharCode(39);
const NL = String.fromCharCode(10);
const DASH = '--';
const TABS = [
    { key: 'overview', label: '总判定' },
    { key: 'fields', label: '栏位体检' },
    { key: 'pipeline', label: '流水线' },
    { key: 'ledger', label: '台账' },
    /* [R28-EO10] 权限：谁能读什么（判据表是真的，界面只复述它的读数）。 */
    { key: 'perms', label: '权限' },
    /* [R28-EO11] 待发：离线攒下的操作与补发回执（队列是真的，补发也是真写）。 */
    { key: 'offline', label: '待发' },
    /* [R28-EO15] 数据体检：重复 / 损坏 / 孤儿 / 修复 / 回执 / 历史（修是真删，删前备份）。 */
    { key: 'health', label: '数据体检' },
    /* [R29-DM6] 协调台：中枢二十几个没人调的接口，在这里能真跑一次（参数可改，回执原样上屏）。 */
    { key: 'coord', label: '协调台' }
];
const FACE_TONE = Object.freeze({
    ok: 'ok',
    empty: 'warn',
    malformed: 'err',
    absent: 'off'
});
/** 视图层：四页签（总判定 / 栏位体检 / 流水线 / 台账）。 */
export class DiagdeskView {
    constructor(app, shell, storage) {
        this.app = app;
        this.shell = shell;
        this.storage = storage;
        this._root = null;
        /* [R30 · 合并第 7 组] 宿主页签体：记一次容器，无参重绘（refresh / app.render()）仍画回页签里。 */
        this._container = null;
        this._flash = '';
        this._archiveInput = '';
        this._extraInput = '';
    }
    render(target) {
        if (target) this._container = target;
        const container = this._container || (this.shell && this.shell.getContentContainer ? this.shell.getContentContainer() : null);
        if (!container) return;
        container.innerHTML = '';
        this._root = document.createElement('div');
        this._root.className = 'dd-root ' + this._tone(this.app.faceTone());
        this._root.innerHTML = this._buildHTML();
        container.appendChild(this._root);
        this._bindEvents();
    }
    refresh() {
        if (!this._root) return;
        this._root.className = 'dd-root ' + this._tone(this.app.faceTone());
        this._root.innerHTML = this._buildHTML();
        this._bindEvents();
    }
    _esc(s) {
        return String(s == null ? '' : s)
            .split(AMP).join(AMP + 'amp;')
            .split(LT).join(AMP + 'lt;')
            .split(GT).join(AMP + 'gt;')
            .split(DQUOTE).join(AMP + 'quot;')
            .split(SQ).join(AMP + '#39;');
    }
    _tone(t) { return t ? ('dd-tone-' + this._esc(t)) : 'dd-tone-none'; }
    _meter(v) { return (v === null || v === undefined) ? DASH : String(v); }
    _box(title, note, inner) {
        const parts = ['<div class="dd-sec">'];
        if (title) parts.push('<div class="dd-sec-title">' + this._esc(title) + '</div>');
        if (note) parts.push('<div class="dd-sec-note">' + this._esc(note) + '</div>');
        parts.push(inner || '');
        parts.push('</div>');
        return parts.join('');
    }
    _metricBlock(rows) {
        const parts = ['<div class="dd-metrics">'];
        for (let i = 0; i < rows.length; i++) {
            parts.push('<div class="dd-metric"><span class="dd-metric-k">' + this._esc(rows[i].k)
                + '</span><span class="dd-metric-v">' + this._esc(rows[i].v) + '</span></div>');
        }
        parts.push('</div>');
        return parts.join('');
    }
    _note(text, tone) {
        return '<div class="dd-note dd-note-' + this._esc(tone || 'ok') + '">' + this._esc(text) + '</div>';
    }
    /* [v4.109.0 · R13-O6] 空态四态：本件三个调用点里有两个是「还没贴存档」（真读数），
     *   一个是「贴了但还没有记录」（真读数）—— 全是 empty；只有传 why 时才可能是别的态。
     *   属性必须挂，否则用户看不出「本件真的没东西」与「本件读失败」的区别。 */
    _empty(text, why) {
        const code = why || 'no-data';
        const face = (code === 'no-data') ? 'empty' : (code === 'filtered-out' || code === 'locked' || code === 'no-permission' ? 'blocked' : 'absent');
        return '<div class="dd-empty" ' + FACE_ATTR + '="' + this._esc(code) + '" data-face="' + face + '">' + this._esc(text) + '</div>';
    }
    _tag(text, tone) {
        return '<span class="dd-tag dd-tag-' + this._esc(tone || 'ok') + '">' + this._esc(text) + '</span>';
    }
    /* ---------- 整页 ---------- */
    _buildHTML() {
        const parts = [];
        parts.push('<div class="dd-head">');
        parts.push('<div class="dd-title">诊断案头</div>');
        parts.push('<div class="dd-sub">' + this._esc(this.app.faceText()) + '</div>');
        const why = this.app.whyText();
        if (why) parts.push('<div class="dd-why">' + this._esc(why) + '</div>');
        parts.push('</div>');
        parts.push(this._tabsBlock());
        const tab = this.app.tab();
        if (tab === 'overview') parts.push(this._overviewPanel());
        else if (tab === 'fields') parts.push(this._fieldsPanel());
        else if (tab === 'pipeline') parts.push(this._pipelinePanel());
        else if (tab === 'perms') parts.push(this._permsPanel());
        else if (tab === 'offline') parts.push(this._offlinePanel());
        else if (tab === 'health') parts.push(this._dataHealthPanel());
        else if (tab === 'coord') parts.push(this._coordPanel());
        else parts.push(this._ledgerPanel());
        if (this._flash) parts.push('<div class="dd-flash">' + this._esc(this._flash) + '</div>');
        return parts.join('');
    }
    _tabsBlock() {
        const cur = this.app.tab();
        const parts = ['<div class="dd-tabs">'];
        for (let i = 0; i < TABS.length; i++) {
            const t = TABS[i];
            parts.push('<button class="dd-tab' + (t.key === cur ? ' on' : '') + '" data-act="tab" data-key="'
                + this._esc(t.key) + '">' + this._esc(t.label) + '</button>');
        }
        parts.push('</div>');
        return parts.join('');
    }
    /* ---------- 总判定页签 ---------- */
    _overviewPanel() {
        const app = this.app;
        const parts = [];
        let inner = '';
        inner += '<div class="dd-field">';
        inner += '<label class="dd-field-label">存档原文（贴一张对象，含结构版本 / 角色表 / 增量 / 回执）</label>';
        inner += '<textarea class="dd-area" data-in="archive" placeholder="'
            + this._esc('例：{ "version": 1, "角色表": { "阿岚": { … } }, "delta": { "status": "ready", "events": [] }, "pipeline": [] }')
            + '">' + this._esc(this._archiveInput) + '</textarea>';
        inner += '</div>';
        inner += '<div class="dd-btns">';
        inner += '<button class="dd-btn dd-btn-main" data-act="ingest_archive">收下这份存档并体检</button>';
        inner += '<button class="dd-btn dd-btn-quiet" data-act="clear_archive_input">清空输入</button>';
        inner += '<button class="dd-btn dd-btn-quiet" data-act="clear_archive">放下一份存档</button>';
        inner += '</div>';
        parts.push(this._box('贴回一份存档',
            '只读成一张体检单 —— 不挂错误对象、不改存档、不写宿主任何字段（附随的钥名一律按原文报）', inner));
        const sum = app.summaryOf();
        parts.push(this._box('总体判定（取不出来画横线，不画 0）', '', this._metricBlock([
            { k: '判定', v: app.verdictText() },
            { k: '结构版本', v: sum ? this._meter(sum.version.value) : DASH },
            { k: '增量状态', v: sum ? this._meter(sum.delta.statusLabel) : DASH },
            { k: '增量条数', v: (sum && sum.delta.countKnown) ? String(sum.delta.count) : DASH },
            { k: '缺栏位', v: sum ? String(sum.fields.missing) : DASH },
            { k: '收下时刻', v: app.archiveStamp() },
            /* [R29-CO7] 收下时刻的**原值**（毫秒）从 archiveAt 出：格式化后的
             *   「收下时刻」看不出 0 与「读不出」的区别 —— 0 是「这一份没有时刻」，
             *   读不出是「取不来」。原值摊在这里，两种情形一眼分得开。 */
            { k: '收下时刻原值', v: app.archiveAt() === 0 ? '0（这一份没有时刻）' : (app.archiveAt() > 0 ? String(app.archiveAt()) : DASH) }
        ])));
        parts.push(this._problemsBlock());
        parts.push(this._statusBlock());
        parts.push(this._deltaBlock());
        parts.push(this._textBlock());
        parts.push(this._sourceBlock());
        parts.push(this._storeBlock());
        parts.push(this._demoBlock());
        return parts.join('');
    }
    _problemsBlock() {
        const rows = this.app.problemsOf();
        let inner = '';
        if (!rows.length) inner = this._empty('没有要处置的。');
        else {
            inner += '<div class="dd-list">';
            for (let i = 0; i < rows.length; i++) {
                inner += '<div class="dd-list-row"><span class="dd-list-v">' + this._esc(rows[i]) + '</span></div>';
            }
            inner += '</div>';
        }
        return this._box('要处置的（逐条列，不合成一句「有点问题」）', '', inner);
    }
    _statusBlock() {
        const s = this.app.statusFaceOf();
        const cells = this.app.statusCells();
        let inner = '';
        if (!s) inner = this._empty('还没有可以清点的存档。');
        else {
            inner += this._metricBlock([
                { k: '总条数', v: String(s.total) },
                { k: '认不出的', v: String(s.unrecognized) },
                { k: '没写状态的', v: String(s.blank) }
            ]);
            inner += '<div class="dd-table">';
            for (let i = 0; i < cells.length; i += 1) {
                const c = cells[i];
                let n = 0;
                for (let j = 0; j < s.cells.length; j += 1) if (s.cells[j].key === c.key) n = s.cells[j].count;
                inner += '<div class="dd-tr">';
                inner += '<span class="dd-td-name">' + this._esc(c.label) + '</span>';
                inner += '<span class="dd-td-num' + (c.key === 'unknown' && n > 0 ? ' warn' : '') + '">' + this._esc(String(n)) + '</span>';
                inner += '</div>';
            }
            inner += '</div>';
            inner += this._note('认不出来的状态并入「说不清」，不当还没发生。', 'ok');
        }
        return this._box('状态六态逐格', '源把认不出的状态当还没发生落下去 —— 本件另立一格', inner);
    }
    _deltaBlock() {
        const d = this.app.deltaFaceOf();
        /* [R29-CO7] 增量四态的**真源清单**从 deltaCells 出：此前这张清单在视图里
         *   一个字都没画（deltaCells 写好了、零消费），于是「增量的状态有哪几种」
         *   只能靠读源码相信；现在把表摊在读数下面，当前那一种标出来。 */
        const cells = this.app.deltaCells();
        let inner = '';
        if (!d) inner = this._empty('没有增量这一栏。');
        else {
            inner += this._metricBlock([
                { k: '状态', v: d.statusLabel },
                { k: '条数', v: d.countKnown ? String(d.count) : DASH },
                { k: '互相成立', v: d.conflict ? '不成立' : '成立' }
            ]);
            inner += d.conflict
                ? this._note(d.why, 'err')
                : this._note(d.why, 'ok');
            /* 四态表：认得的那一种高亮，其余灰着 —— 逐格列全，不只列命中的那个。 */
            inner += '<div class="dd-list">';
            for (let i = 0; i < cells.length; i += 1) {
                const c = cells[i];
                const on = (d.status === c.key);
                inner += '<div class="dd-list-row"><span class="dd-list-k">' + this._esc(on ? '当前' : '') + '</span>'
                    + '<span class="dd-list-v">' + this._esc(c.label) + '</span></div>';
            }
            inner += '</div>';
        }
        return this._box('增量面（状态与条数要互相成立）', '', inner);
    }
    _textBlock() {
        const app = this.app;
        let inner = '';
        inner += '<div class="dd-field">';
        inner += '<label class="dd-field-label">追加要求（可空）</label>';
        inner += '<textarea class="dd-area dd-area-sm" data-in="extra" placeholder="'
            + this._esc('例：把「要处置的」逐条列成清单，别合成一句') + '">' + this._esc(this._extraInput) + '</textarea>';
        inner += '</div>';
        inner += '<div class="dd-btns">';
        inner += '<button class="dd-btn dd-btn-main" data-act="make_text">出一份体检单文本</button>';
        inner += '<button class="dd-btn dd-btn-quiet" data-act="save_draft">存草稿</button>';
        inner += '</div>';
        return this._box('摘要文本（本件唯一的产物）', '只产文本，不动存档、不改宿主', inner);
    }
    /**
     * [P4-15] 本机数据体检段：键清单 / 最大键排行 / 熔断违反。
     *   三态分开画：「键清单读不出」与「一个键都没有」与「有键」不同形。
     *   不可判的大小不填 0 —— 总量在总述里标「至少」，逐键排行只列可判的那些。
     */
    _storeBlock() {
        const b = this.app.storeCheckup();
        const parts = [];
        let inner = '';
        inner += '<div class="dd-store-head">' + this._esc(b.line || '') + '</div>';
        if (b.state === 'ready') {
            const big = Array.isArray(b.biggest) ? b.biggest : [];
            if (big.length) {
                inner += '<div class="dd-store-list">';
                for (let i = 0; i < big.length; i++) {
                    const r = big[i];
                    inner += '<div class="dd-store-row"><span class="dd-store-key">' + this._esc(r.key) + '</span>'
                        + '<span class="dd-store-meta">' + this._esc(r.scopeText + ' · ' + String(r.chars) + ' 字') + '</span></div>';
                }
                inner += '</div>';
                if (b.hidden && b.hidden.biggest) {
                    inner += '<div class="dd-store-more">另有 ' + String(b.hidden.biggest) + ' 个键未列出</div>';
                }
            }
            const over = Array.isArray(b.overCeiling) ? b.overCeiling : [];
            if (over.length) {
                inner += '<div class="dd-store-over">';
                for (let i = 0; i < over.length; i++) {
                    const r = over[i];
                    inner += '<div class="dd-store-row"><span class="dd-store-key">' + this._esc(r.key) + '</span>'
                        + '<span class="dd-store-meta">超限 ' + this._esc(String(r.chars) + ' > ' + String(r.ceiling) + ' 字') + '</span></div>';
                }
                inner += '</div>';
            }
        }
        parts.push(this._box('本机数据体检（键清单 + 体积 + 熔断违反）',
            '只读：不裁剪、不迁移、不写任何键', inner));
        return parts.join('');
    }

    /**
     * [P4-17] 离线演示段：这台机现在是不是在演示、演示数据在哪、真存档动没动。
     *   五态分开画：正常模式 / 标记在了但没接管 / 演示数据不是标准那份 / 键面读不到 / 真读数。
     *   「没接管」与「键面读不到」都不许画成「演示成功」「存档干净」。
     */
    _demoBlock() {
        const d = this.app.demoCheckup();
        let inner = '';
        inner += '<div class="dd-demo-head dd-demo-' + this._esc(String(d.state || '')) + '">' + this._esc(d.line || '') + '</div>';
        if (d.state === 'demo-live') {
            inner += '<div class="dd-demo-row"><span class="dd-demo-k">演示数据（内存宿主）</span><span class="dd-demo-v">'
                + this._esc(String(d.seed.contacts) + ' 联系人 / ' + String(d.seed.messages) + ' 消息 / ' + String(d.seed.photos) + ' 照片')
                + '</span></div>';
            inner += '<div class="dd-demo-row"><span class="dd-demo-k">内存宿主键数</span><span class="dd-demo-v">'
                + this._esc(d.memKeys === null ? '读不到' : String(d.memKeys)) + '</span></div>';
            inner += '<div class="dd-demo-row"><span class="dd-demo-k">真存档（照常可写）</span><span class="dd-demo-v">'
                + this._esc(String(d.real.total) + ' 键（会话面 ' + String(d.real.chat) + ' / 全局面 ' + String(d.real.global) + '）')
                + '</span></div>';
            const added = Array.isArray(d.delta && d.delta.added) ? d.delta.added : [];
            const removed = Array.isArray(d.delta && d.delta.removed) ? d.delta.removed : [];
            if (added.length) inner += '<div class="dd-demo-row"><span class="dd-demo-k">进入演示后新增</span><span class="dd-demo-v">' + this._esc(added.join('、')) + (d.delta.addedTotal > added.length ? this._esc(' 等 ' + String(d.delta.addedTotal) + ' 个') : '') + '</span></div>';
            if (removed.length) inner += '<div class="dd-demo-row"><span class="dd-demo-k">进入演示后移除</span><span class="dd-demo-v">' + this._esc(removed.join('、')) + (d.delta.removedTotal > removed.length ? this._esc(' 等 ' + String(d.delta.removedTotal) + ' 个') : '') + '</span></div>';
        } else if (d.state === 'demo-unbound') {
            inner += '<div class="dd-demo-row"><span class="dd-demo-k">为什么没接管</span><span class="dd-demo-v">' + this._esc(d.why || '') + '</span></div>';
        } else if (d.state === 'demo-drift') {
            inner += '<div class="dd-demo-row"><span class="dd-demo-k">与标准种子不符</span><span class="dd-demo-v">'
                + this._esc('标准是 ' + String(d.expect.contacts) + ' / ' + String(d.expect.messages) + ' / ' + String(d.expect.photos)) + '</span></div>';
        }
        return this._box('离线演示（?offline=1 这台机是不是在演示）',
            '只读：不建会话、不改标记、不写任何键', inner);
    }

    _sourceBlock() {
        const files = this.app.sourceFiles();
        let inner = '';
        inner += this._note(this.app.sourceNote(), 'ok');
        inner += '<div class="dd-list">';
        for (let i = 0; i < files.length; i += 1) {
            const f = files[i];
            inner += '<div class="dd-list-row"><span class="dd-list-k">' + this._esc(f.file) + '</span>'
                + '<span class="dd-list-v">' + this._esc(f.role) + '</span></div>';
        }
        inner += '</div>';
        return this._box('源清单（三片同族）', '', inner);
    }
    /* ---------- 栏位体检页签 ---------- */
    _fieldsPanel() {
        const app = this.app;
        const f = app.fieldFaceOf();
        const plan = app.planFaceOf();
        const parts = [];
        let inner = '';
        if (!f) inner = this._empty('还没有可以体检的存档 —— 先贴回一份。');
        else {
            inner += this._metricBlock([
                { k: '按第几版体检', v: this._meter(f.version) },
                { k: '缺栏位', v: String(f.missing) },
                { k: '类型认不出', v: String(f.unknownTypes) }
            ]);
            inner += '<div class="dd-table">';
            inner += '<div class="dd-tr dd-th"><span class="dd-td-name">栏位</span><span class="dd-td-place">状态</span><span class="dd-td-num">从哪版起</span></div>';
            for (let i = 0; i < f.rows.length; i += 1) {
                const r = f.rows[i];
                let stateText;
                let tone;
                if (r.state === 'present') { stateText = '在场（' + r.shapeText + '）'; tone = 'ok'; }
                else if (r.state === 'missing') { stateText = '缺栏位（不许读成 ' + r.fill + '）'; tone = 'err'; }
                else { stateText = '这一版还没有这一栏（对）'; tone = 'off'; }
                if (r.typeKnown === false) { tone = 'warn'; stateText += '（声明的类型不在类型册）'; }
                inner += '<div class="dd-tr' + (tone === 'err' ? ' dd-bad' : '') + '">';
                inner += '<span class="dd-td-name">' + this._esc(r.label) + '</span>';
                inner += '<span class="dd-td-place">' + this._esc(stateText) + '</span>';
                inner += '<span class="dd-td-num">' + this._esc(String(r.since)) + '</span>';
                inner += '</div>';
            }
            inner += '</div>';
            inner += this._note('缺栏位与真值 0 不同形 —— 本件逐格列出，不替它补。', 'ok');
        }
        parts.push(this._box('栏位体检（缺栏位逐格列，不塌成 0）', '', inner));
        parts.push(this._sourceTablesBlock());
        parts.push(this._planBlock(plan));
        return parts.join('');
    }
    /**
     * [R29-CO7] 真源表清点：把数据层的四张真源表（栏位 / 版本 / 迁移 / 类型）**原样摊开**。
     *   修前这四张表写好了、出口也备好了（fieldCells / versionCells / stepCells /
     *   typeUnknownCount），但**一个都不被调用** —— 于是「本件照哪一版体检」这句话
     *   只能靠读源码相信，界面上看不到表本身长什么样。
     *   ★ 这一块不判存档、只报表：存档在不在都画得出来（空之于表不是「没有栏位」）。
     */
    _sourceTablesBlock() {
        const app = this.app;
        let inner = '';
        /* ① 类型册自证：表里有几个类型是册子里没有的。 */
        const unknown = app.typeUnknownCount();
        inner += this._metricBlock([
            { k: '栏位表', v: String(app.fieldCells().length) + ' 格' },
            { k: '结构版本表', v: String(app.versionCells().length) + ' 版' },
            { k: '迁移表', v: String(app.stepCells().length) + ' 步' },
            { k: '类型认不出', v: unknown === 0 ? '0（册子齐）' : (String(unknown) + ' 格') }
        ]);
        if (unknown !== 0) {
            inner += this._note('栏位表里有 ' + String(unknown) + ' 个类型不在类型册里 —— 声明写错了，不是存档坏了。', 'err');
        }
        /* ② 栏位表逐格（含「从哪版起」与类型认不认得）。 */
        const fields = app.fieldCells();
        inner += '<div class="dd-table">';
        inner += '<div class="dd-tr dd-th"><span class="dd-td-name">栏位</span><span class="dd-td-place">类型</span><span class="dd-td-num">从哪版</span></div>';
        for (let i = 0; i < fields.length; i += 1) {
            const f = fields[i];
            inner += '<div class="dd-tr' + (f.known ? '' : ' dd-bad') + '">';
            inner += '<span class="dd-td-name">' + this._esc(f.label) + '</span>';
            inner += '<span class="dd-td-place">' + this._esc(f.typeText + (f.known ? '' : '（册子里没有）')) + '</span>';
            inner += '<span class="dd-td-num">' + this._esc(String(f.since)) + '</span>';
            inner += '</div>';
        }
        inner += '</div>';
        /* ③ 迁移表逐版（与「计划」不同：这张是**表本身**，与存档无关）。 */
        const steps = app.stepCells();
        inner += '<div class="dd-sub-title">迁移表（表本身，与手上这份存档无关）</div>';
        for (let i = 0; i < steps.length; i += 1) {
            const st = steps[i];
            inner += '<div class="dd-step"><div class="dd-step-head">'
                + this._esc('第 ' + String(st.from) + ' 版到第 ' + String(st.to) + ' 版') + '</div>';
            inner += '<div class="dd-step-note">' + this._esc(st.note) + '</div></div>';
        }
        /* ④ 版本表逐版。 */
        const vers = app.versionCells();
        inner += '<div class="dd-sub-title">结构版本表</div><div class="dd-list">';
        for (let i = 0; i < vers.length; i += 1) {
            inner += '<div class="dd-list-row"><span class="dd-list-k">' + this._esc(String(vers[i])) + '</span></div>';
        }
        inner += '</div>';
        return this._box('真源表清点（四张表原样摊开，不判存档）',
            '只读：这四张表是数据层的真源，本块不改也不缓存', inner);
    }
    _planBlock(plan) {
        let inner = '';
        if (!plan) inner = this._empty('没有可排的迁移计划。');
        else if (plan.halted) inner = this._note(plan.why, 'err');
        else {
            inner += this._metricBlock([
                { k: '当前版本', v: this._meter(plan.version) },
                { k: '步骤数', v: String(plan.steps.length) }
            ]);
            for (let i = 0; i < plan.steps.length; i += 1) {
                const st = plan.steps[i];
                inner += '<div class="dd-step">';
                inner += '<div class="dd-step-head">' + this._esc('第 ' + String(st.from) + ' 版到第 ' + String(st.to) + ' 版')
                    + this._tag(st.needed ? '要做' : '不用做', st.needed ? 'warn' : 'off') + '</div>';
                inner += '<div class="dd-step-note">' + this._esc(st.note) + '</div>';
                for (let j = 0; j < st.actions.length; j += 1) {
                    const a = st.actions[j];
                    let tone = 'ok';
                    if (a.action === 'cant') tone = 'err';
                    else if (a.action === 'fill' || a.action === 'now') tone = 'warn';
                    inner += '<div class="dd-list-row">';
                    inner += '<span class="dd-list-k">' + this._esc(a.label) + '</span>';
                    inner += '<span class="dd-list-v">' + this._esc(this.app.actionTextOf(a.action) + '：' + a.why) + '</span>';
                    inner += '</div>';
                }
                inner += '</div>';
            }
            inner += this._note('逐版排开，一跳就是错；自订过的值一律列成「不动」。', 'ok');
        }
        return this._box('迁移计划（逐版列，断链即停）', '', inner);
    }
    /* ---------- 流水线页签 ---------- */
    _pipelinePanel() {
        const app = this.app;
        const p = app.pipelineFaceOf();
        /* [R29-CO7] 十一步的**真源顺序表**从 flowCells 出：此前视图只画命中的那些格，
         *   而「本该有几步」这件事没有出处 —— 回执只到第 5 步时，界面看起来
         *   就像流水线只有 5 步。这里把真源表先摊开，再逐格对回执。 */
        const flow = app.flowCells();
        const parts = [];
        let inner = '';
        inner += this._metricBlock([
            { k: '流水线真源', v: String(flow.length) + ' 步' },
            { k: '回执覆盖', v: p ? (String(p.cells.length) + ' 步') : DASH }
        ]);
        if (!p) inner += this._empty('还没有回执可以清点 —— 先贴回一份存档。');
        else {
            inner += this._metricBlock([
                { k: '回执条数', v: String(p.total) },
                { k: '认不出的步骤', v: String(p.unnamed) }
            ]);
            inner += '<div class="dd-table">';
            inner += '<div class="dd-tr dd-th"><span class="dd-td-name">步骤</span><span class="dd-td-place">回执</span><span class="dd-td-num">序</span></div>';
            for (let i = 0; i < p.cells.length; i += 1) {
                const c = p.cells[i];
                inner += '<div class="dd-tr' + (c.failed > 0 ? ' dd-bad' : '') + '">';
                inner += '<span class="dd-td-name">' + this._esc(c.label) + '</span>';
                inner += '<span class="dd-td-place">' + this._esc(c.text) + '</span>';
                inner += '<span class="dd-td-num">' + this._esc(String(c.order)) + '</span>';
                inner += '</div>';
            }
            inner += '</div>';
            inner += this._note('十一步各列各的；认不出的步骤另立一格，不硬塞进某一格。', 'ok');
            inner += this._pipelineDetail(p);
            inner += this._flowCoverage(flow, p);
        }
        parts.push(this._box('流水线逐格（十一步，一步不省）', '', inner));
        return parts.join('');
    }
    /**
     * [R29-CO7] 真源十一步 × 回执覆盖：**没回执的那几步也要占一行**。
     *   修前只画有回执的格，于是「第 6 步之后一步都没跑」与「流水线只有 5 步」同形。
     *   这里按真源顺序逐步行，跑到的标序、没跑到的写「没有回执」。
     */
    _flowCoverage(flow, p) {
        if (!flow.length) return '';
        const hit = new Map();
        for (let i = 0; i < p.cells.length; i += 1) {
            const c = p.cells[i];
            if (c && c.key) hit.set(c.key, c);
        }
        let inner = '<div class="dd-sub-title">真源十一步逐格（没有回执的那几步也占一行）</div>';
        inner += '<div class="dd-table">';
        inner += '<div class="dd-tr dd-th"><span class="dd-td-name">步骤</span><span class="dd-td-place">回执</span><span class="dd-td-num">序</span></div>';
        for (let i = 0; i < flow.length; i += 1) {
            const f = flow[i];
            const c = hit.get(f.key);
            const text = c ? c.text : '没有回执（这一步没跑到）';
            inner += '<div class="dd-tr' + (c ? (c.failed > 0 ? ' dd-bad' : '') : ' dd-miss') + '">';
            inner += '<span class="dd-td-name">' + this._esc(f.label) + '</span>';
            inner += '<span class="dd-td-place">' + this._esc(text) + '</span>';
            inner += '<span class="dd-td-num">' + this._esc(String(f.order)) + '</span>';
            inner += '</div>';
        }
        inner += '</div>';
        return inner;
    }
    _pipelineDetail(p) {
        const rows = p.shown.rows;
        let inner = '<div class="dd-sub-title">逐条回执（最多列 ' + String(DD_ROWS_MAX) + ' 条，超出的报数不截内容）</div>';
        if (p.shown.over) inner += this._note('回执超出上限，已挤掉 ' + String(p.shown.dropped) + ' 条（只报）', 'warn');
        if (!rows.length) inner += this._empty('没有回执。');
        else {
            inner += '<div class="dd-list">';
            for (let i = 0; i < rows.length; i += 1) {
                const r = rows[i];
                let line = r.known ? r.stepLabel : r.stepLabel;
                if (r.name) line += ' / 名：' + r.name;
                if (r.code !== null && typeof r.code !== 'undefined') line += ' / 码：' + String(r.code);
                if (r.detail) line += ' / 细：' + r.detail;
                if (r.location) line += ' / 位：' + r.location;
                inner += '<div class="dd-list-row' + (r.failed ? ' dd-list-bad' : '') + '"><span class="dd-list-k">'
                    + this._esc(r.known ? String(r.order) : '?') + '</span><span class="dd-list-v">' + this._esc(line) + '</span></div>';
            }
            inner += '</div>';
        }
        return inner;
    }
    /* ---------- 台账页签 ---------- */
    _ledgerPanel() {
        const app = this.app;
        const rows = app.ledgerRows();
        const dropped = app.droppedCount();
        let inner = '';
        inner += this._metricBlock([
            { k: '当前条数', v: String(rows.length) },
            { k: '已挤掉', v: String(dropped) },
            { k: '上限', v: String(DD_LEDGER_MAX) }
        ]);
        if (!rows.length) inner += this._empty('还没有动作。');
        else {
            inner += '<div class="dd-table">';
            inner += '<div class="dd-tr dd-th"><span class="dd-td-name">动作</span><span class="dd-td-place">结果</span><span class="dd-td-num">量</span></div>';
            for (let i = 0; i < rows.length; i += 1) {
                const r = rows[i];
                const res = r.ok ? '成' : ('不成' + (r.why ? ('（' + app.intakeWhyText(r.why) + '）') : ''));
                inner += '<div class="dd-tr">';
                inner += '<span class="dd-td-name">' + this._esc(r.action) + '</span>';
                inner += '<span class="dd-td-place">' + this._esc(res) + '</span>';
                inner += '<span class="dd-td-num">' + this._esc(String(r.n)) + '</span>';
                inner += '</div>';
            }
            inner += '</div>';
        }
        inner += '<div class="dd-btns">';
        inner += '<button class="dd-btn dd-btn-quiet" data-act="clear_ledger">清台账（不动存档与草稿）</button>';
        inner += '</div>';
        inner += this._note('台账挤掉旧记录会报数，不静默；清台账只清本件自己那条键。', 'ok');
        const parts = [];
        parts.push(this._box('动作台账（上限 ' + String(DD_LEDGER_MAX) + ' 条）', '', inner));
        parts.push(this._box('原文规模（只报，不截）', '', this._metricBlock([
            { k: '存档原文', v: String(app.rawLen()) + ' 字符' },
            { k: '上限', v: String(DD_TEXT_MAX) + ' 字符' }
            , { k: '栏位上限', v: String(DD_ROLES_MAX) + ' 个' }
            , { k: '嵌套上限', v: String(DD_DEPTH_MAX) + ' 层' }
        ])));
        return parts.join('');
    }
    /* ---------- [R28-EO10] 权限页签 ----------
     *  五块读数：判据表挂没挂上 / 声明登记表 / 每一格能不能点 / 试一下的结果 / 改动审计。
     *  视图只读 app 的出口，不 import 判据面，也不自己算一遍（第二套判据是这一族的老病）。
     *  每块都先说「读不到」和「一条都没有」的区别，再说话。
     */
    _permsPanel() {
        const app = this.app;
        const vm = app.permissionVm();
        const parts = [];
        /* 一、判据表 */
        let head = '';
        if (!vm.attached) {
            head += this._empty(vm.line + '。判据没起来时，这一页只报这一句，不画一个空表冒充「没有权限」。', 'not-attached');
        } else {
            head += '<div class="dd-note">' + this._esc(vm.line) + '</div>';
            head += this._metric([
                { k: '登记声明', v: String(vm.summary.declaringCount === null ? DASH : vm.summary.declaringCount) + ' 个 App' },
                { k: '生效格', v: String(vm.rows.filter(function (r) { return r.face === 'granted'; }).length) },
                { k: '可撤/可恢复', v: String(vm.rows.filter(function (r) { return r.clickable; }).length) },
                { k: '注册资源', v: String(vm.registryDefs) + ' 类' },
                { k: '改动回执', v: String(vm.audit.total === null ? DASH : vm.audit.total) + ' 条' }
            ]);
            if (vm.faults.length) {
                head += this._note('有 ' + String(vm.faults.length) + ' 条键读不出来（' + vm.faults.join('、')
                    + '）—— 这不是「没改过」，是读失败。', 'err');
            }
        }
        parts.push(this._box('判据表', head));

        /* 二、声明登记表：本仓没有任何 App 声明过权限，这张表是按源码逐条核出来的 */
        let decl = '';
        const decls = app.permDeclarations();
        decl += this._note('这张表是**按源码核过**的跨 App 读取点，不是 App 自己声明的：'
            + '全仓没有一个 App 写过 permissions，所以这里登记的是「已经存在的读取」，不是替谁补声明。', 'warn');
        for (let i = 0; i < decls.length; i++) {
            const d = decls[i];
            decl += '<div class="dd-row"><span>' + this._esc(d.name + '（' + d.appId + '）')
                + '</span><span>' + this._esc(d.resources.join(' / ')) + '</span></div>';
            decl += '<div class="dd-sub">' + this._esc(d.cause + '，' + d.at) + '</div>';
        }
        if (!decls.length) decl += this._empty('登记表是空的（不是读不到：本件没有一条核得出的读取点）');
        parts.push(this._box('声明登记', decl));

        /* 三、格子：每一格说清能不能点、点了会坏哪 */
        let grid = '';
        if (!vm.attached) {
            grid += this._empty('判据表没挂上，没有格子可看。', 'not-attached');
        } else if (!vm.rows.length) {
            grid += this._empty('登记表里没有任何一格（不是读不到：登记表本身就是空的）');
        } else {
            for (let i = 0; i < vm.rows.length; i++) {
                const r = vm.rows[i];
                const on = (vm.selected === r.key);
                grid += '<div class="dd-row" style="align-items:flex-start;">';
                grid += '<span>' + this._esc(r.appId + ' 读 ' + r.resourceText)
                    + ' ' + this._tag(r.faceText, r.face === 'granted' ? 'ok' : (r.face === 'revoked' ? 'warn' : 'off')) + '</span>';
                grid += '<span>';
                grid += '<button class="dd-btn dd-btn-quiet" data-act="perms_select" data-key="' + this._esc(r.key) + '">'
                    + (on ? '收起' : '看影响') + '</button> ';
                if (r.clickable) {
                    grid += '<button class="dd-btn ' + (r.adjFace === 'revoke' ? 'dd-btn-main' : 'dd-btn-quiet')
                        + '" data-act="perms_toggle" data-key="' + this._esc(r.key) + '">'
                        + (r.adjFace === 'revoke' ? '撤销' : '恢复') + '</button> ';
                } else {
                    grid += '<span class="dd-sub">' + this._esc(r.adjLine) + '</span> ';
                }
                grid += '<button class="dd-btn dd-btn-quiet" data-act="perms_probe" data-key="' + this._esc(r.key) + '">试一下</button>';
                grid += '</span></div>';
                if (on) {
                    grid += '<div class="dd-sub">' + this._esc(r.adjLine) + '</div>';
                    grid += '<div class="dd-sub">' + this._esc(r.impactLine) + '</div>';
                    if (r.drift) grid += this._note('这一格两张表对不上（装着也声明了，判据表侧却没有）—— 有人只更新了一边。', 'warn');
                }
            }
        }
        parts.push(this._box('每一格', grid));

        /* 四、试一下：真的走一遍判据 */
        let probe = '';
        const pv = vm.probe;
        if (pv) {
            probe += '<div class="dd-note">' + this._esc(pv.line) + '</div>';
            probe += '<div class="dd-sub">' + this._esc('格：' + String(pv.appId || '') + ' 读 ' + String(pv.resource || '')
                + '；判据给的是「' + String(pv.face || '') + '」，原因「' + String(pv.reason || '') + '」') + '</div>';
        } else {
            probe += this._empty('还没试过任何一格（不是读不到：本页还没点过「试一下」）');
        }
        probe += this._note('「试一下」走的是判据表的真出口（read），不是界面自己算的；'
            + '但它证明的是判据怎么判，不证明 search / memory 那些读点已经改口走判据 —— 它们还在直接读键。', 'warn');
        parts.push(this._box('试一下', probe));

        /* 五、审计 */
        let audit = '';
        audit += '<div class="dd-note">' + this._esc(vm.audit.line) + '</div>';
        const cells = Array.isArray(vm.audit.byCell) ? vm.audit.byCell : [];
        for (let i = 0; i < cells.length && i < 8; i++) {
            const c = cells[i];
            audit += '<div class="dd-row"><span>' + this._esc(c.appId + ' 读 ' + c.resource)
                + '</span><span>' + this._esc('改了 ' + String(c.changes) + ' 次，最后一次是「' + String(c.lastFace) + '」') + '</span></div>';
        }
        if (vm.audit.flapping && vm.audit.flapping.length) {
            audit += this._note('有 ' + String(vm.audit.flapping.length) + ' 格被来回改（不是一次决定）。', 'warn');
        }
        parts.push(this._box('改动审计', audit));
        return parts.join('');
    }
    /* ---------- [R28-EO11] 待发页签 ----------
     *  六块读数：演练开关与总量 / 待发逐条 / 顺序与去重 / 补发 / 回执台账 / 读不出来记在案。
     *  视图只读 app 的出口（offlineVm），不 import 判据面，也不自己算一遍。
     *  每块都先说「读不到」与「一条都没有」的区别，再说人话。
     */
    _offlinePanel() {
        const app = this.app;
        const vm = app.offlineVm();
        const parts = [];
        /* 一、演练开关与总量 */
        let head = '';
        head += this._note('本机是模拟手机，**没有真的联网状态**：下面这个开关就是「在线 / 离线」的演练档。'
            + '说离线时一条都不补发，待发表原样留着 —— 这不是假装联网失败，是把选择权交给你。', 'warn');
        head += '<div class="dd-note">' + this._esc(vm.summary.line) + '</div>';
        head += this._metric([
            { k: '演练档', v: vm.online ? '在线' : '离线' },
            { k: '待发', v: String(vm.summary.state === 'unknown' ? DASH : vm.summary.counts.queued) },
            { k: '失败待重试', v: String(vm.summary.state === 'unknown' ? DASH : vm.summary.counts.failed) },
            { k: '满队被丢', v: String(vm.summary.state === 'unknown' ? DASH : vm.summary.counts.dropped) },
            { k: '被同键取代', v: String(vm.summary.state === 'unknown' ? DASH : vm.summary.counts.superseded) },
            { k: '队列上限', v: String(vm.limits.maxItems) + ' 条' }
        ]);
        head += '<button class="dd-btn dd-btn-quiet" data-act="oq_toggle">';
        head += this._esc(vm.online ? '切成「离线」（停止补发）' : '切成「在线」（恢复补发）');
        head += '</button> ';
        head += '<button class="dd-btn dd-btn-quiet" data-act="oq_enqueue">把当前草稿排进待发</button> ';
        head += '<button class="dd-btn dd-btn-main" data-act="oq_flush">补发一轮（' + String(vm.order.sendable.length) + ' 条）</button>';
        parts.push(this._box('演练开关与总量', head));
        /* 二、待发逐条 */
        let grid = '';
        if (!vm.rows.length) {
            grid += this._empty('待发表是空的（不是读不到：这份读数就是 0 条）。', 'empty');
        } else {
            for (let i = 0; i < vm.rows.length; i += 1) {
                const r = vm.rows[i];
                const on = (vm.selected === r.key);
                grid += '<div class="dd-row" style="align-items:flex-start;">';
                grid += '<span>' + this._esc(r.appId + ' 的 ' + r.op + ' 对 ' + r.target)
                    + ' ' + this._tag(r.stateText, r.live ? (r.state === 'failed' ? 'err' : 'ok') : 'off') + '</span>';
                grid += '<span>';
                grid += '<button class="dd-btn dd-btn-quiet" data-act="oq_select" data-key="' + this._esc(r.key) + '">'
                    + (on ? '收起' : '看这一条') + '</button> ';
                if (r.live) {
                    grid += '<button class="dd-btn dd-btn-quiet" data-act="oq_retry" data-key="' + this._esc(r.key) + '">补发这一条</button> ';
                    grid += '<button class="dd-btn dd-btn-quiet" data-act="oq_abandon" data-key="' + this._esc(r.key) + '">放弃</button>';
                } else {
                    grid += '<span class="dd-sub">' + this._esc('已结束：' + r.stateText) + '</span>';
                }
                grid += '</span></div>';
                if (on) {
                    grid += '<div class="dd-sub">' + this._esc('入队时刻 ' + String(r.at) + '，已试 ' + String(r.attempts) + ' 次；'
                        + (r.hasValue ? '带着要写回的值' : '没带值（补发只会写空）')) + '</div>';
                    if (r.live) {
                        grid += '<div class="dd-sub">' + this._esc('目标：' + r.conflict.line) + '</div>';
                        grid += '<div class="dd-sub">' + this._esc('重试门：' + r.gate.line) + '</div>';
                        if (r.conflict.face === 'conflict' || r.conflict.face === 'gone') {
                            grid += this._note('这一条补发会盖掉别人的新值（或目标已经没了），所以补发时会跳过它、留一条回执，不改目标。', 'err');
                        }
                    }
                }
            }
        }
        parts.push(this._box('待发逐条（上限 ' + String(vm.limits.maxItems) + ' 条，满了丢最旧的并点名）', grid));
        /* 三、顺序与去重 */
        let ord = '';
        ord += '<div class="dd-note">' + this._esc(vm.order.line) + '</div>';
        ord += '<div class="dd-sub">' + this._esc(vm.dedupe.line) + '</div>';
        if (vm.order.inversions) {
            ord += this._note('有 ' + String(vm.order.inversions) + ' 对入队时刻倒挂 —— 要么有人插队，要么时钟退了。补发仍按时刻升序走。', 'warn');
        }
        parts.push(this._box('顺序与去重', ord));
        /* 四、补发 */
        let flush = '';
        const pv = vm.probe;
        if (pv) {
            flush += '<div class="dd-note">' + this._esc(pv.line) + '</div>';
            const lines = Array.isArray(pv.lines) ? pv.lines : [];
            for (let i = 0; i < lines.length && i < 8; i += 1) {
                flush += '<div class="dd-sub">' + this._esc(lines[i]) + '</div>';
            }
        } else {
            flush += this._empty('还没补发过（不是读不到：本页还没点过「补发一轮」）');
        }
        flush += this._note('补发是真的写：每条依次过「退避门 -> 目标比对 -> 写回」，'
            + '写的就是条目里带着的那个值；写成功才记 done，写不进去记一次尝试。', 'warn');
        parts.push(this._box('补发', flush));
        /* 五、回执台账 */
        let rec = '';
        rec += '<div class="dd-note">' + this._esc(vm.receipts.line) + '</div>';
        const rows = app.oqReceipts();
        for (let i = rows.length - 1; i >= 0 && i >= rows.length - 8; i -= 1) {
            const r = rows[i];
            rec += '<div class="dd-row"><span>' + this._esc(String(r.appId || '') + ' 的 ' + String(r.op || '') + ' 对 ' + String(r.target || ''))
                + '</span><span>' + this._esc(String(r.outcome || '') + (r.why ? ('（' + r.why + '）') : '')) + '</span></div>';
        }
        if (!rows.length) rec += this._empty('还没有回执（不是读不到：补发过才会有）');
        parts.push(this._box('回执台账', rec));
        /* 六、读不出来记在案 */
        let faults = '';
        if (vm.faults.length) {
            faults += this._note('有 ' + String(vm.faults.length) + ' 处读不出来（' + vm.faults.join('、')
                + '）—— 这不是「没有待发」，是读失败，所以上面的计数不拿它当 0。', 'err');
        } else {
            faults += '<div class="dd-sub">' + this._esc('两条键都读通了（没有读失败记录）。') + '</div>';
        }
        parts.push(this._box('读不出来记在案', faults));
        return parts.join('');
    }
    /* ---------- [R28-EO15] 数据体检页签 ---------- */
    _dataHealthPanel() {
        const app = this.app;
        const parts = [];
        const rep = app._dhReport;
        let inner = '';
        inner += '<div class="dd-sub">' + this._esc('六件事：重复 / 损坏 / 孤儿 / 修复 / 回执 / 历史。体检只读；修要点两次 —— 第一次只算账，第二次才真删（删前备份进回执）。') + '</div>';
        if (!rep) {
            inner += this._note('还没体检过：点「只读体检」现取一次（这不是「数据没问题」）。', 'warn');
        } else {
            inner += this._metricBlock([
                { k: '结论', v: rep.state },
                { k: '问题', v: String(rep.problems) },
                { k: '重复', v: rep.dupMeasured ? String(rep.counts.dup) : '没量' },
                { k: '损坏', v: String(rep.counts.corrupt) },
                { k: '孤儿', v: String(rep.counts.orphan) },
                { k: '认不出的键', v: String(rep.counts.unattributed) }
            ]);
            const tone = (rep.state === 'found') ? 'err' : ((rep.state === 'unreadable') ? 'warn' : 'ok');
            inner += this._note(rep.line, tone);
        }
        inner += '<div class="dd-btns">';
        inner += '<button class="dd-btn dd-btn-main" data-act="dh_scan">只读体检</button>';
        inner += '<button class="dd-btn dd-btn-quiet" data-act="dh_repair">修（先算账）</button>';
        inner += '<button class="dd-btn dd-btn-quiet" data-act="dh_confirm">确认修</button>';
        inner += '<button class="dd-btn dd-btn-quiet" data-act="dh_cancel">算了</button>';
        inner += '</div>';
        if (app._dhPending) inner += this._note('「修」已经算过账，还差一次确认。确认之后才真删键（删前会读原值备份进回执）。', 'warn');
        parts.push(this._box('体检（只读）', '枚举键 + 逐键取原值 + 三类判据；修必须两次点击', inner));

        const rcv = app.dhReceiptsView();
        let ri = '';
        if (!rcv.entries.length) {
            ri += this._note('还没有过一次真修（不是「修过没留痕」）。', '');
        } else {
            for (let i = 0; i < rcv.entries.length; i += 1) {
                const e = rcv.entries[i];
                const bk = e && e.backups && typeof e.backups === 'object' ? Object.keys(e.backups) : [];
                ri += '<div class="dd-sub">' + this._esc('删 ' + String(e.removedCount || 0) + ' 个键 · 合并待定 ' + String(e.merged || 0) + ' 条 · 备份 ' + String(bk.length) + ' 份 · ' + String(e.at === null || e.at === undefined ? '时刻读不到' : e.at)) + '</div>';
            }
        }
        parts.push(this._box('回执（只有真变了才记，上限 ' + String(rcv.cap) + '）', '删错了还能照备份放回去', ri));

        const h = app.dhHistoryView();
        let hi = '<div class="dd-sub">' + this._esc(h.line) + '</div>';
        if (h.series.length) {
            const tail = h.series.slice(h.series.length - 6);
            hi += '<div class="dd-sub">' + this._esc(tail.map(function (x) { return String(x.problems); }).join(' 到 ') + ' 处') + '</div>';
        }
        parts.push(this._box('历史（趋势要有基线才算）', '没有基线就写「判不了」，不写「一直很好」', hi));

        if (app._dhFlash) parts.push('<div class="dd-flash">' + this._esc(app._dhFlash) + '</div>');
        const faults = Array.isArray(app._dhFaults) ? app._dhFaults : [];
        if (faults.length) parts.push(this._note('读不出来的地方 ' + String(faults.length) + ' 处：' + faults.join('、'), 'warn'));
        return parts.join('');
    }
    /* ---------- [R29-DM6] 协调台页签 ----------
     *  二十几个中枢方法在产品端零调用，这一页把其中十二个接成能跑的台面。
     *  三条口径（与待发页签同族）：读数只从 app 的出口（coordVm）来；参数是用户填的、
     *  台面不替他改；结论只信内核的 ok 与抛错 —— 没跑过就明说「还没跑过」。
     */
    _coordPanel() {
        const app = this.app;
        const vm = app.coordVm();
        const parts = [];
        let head = '';
        if (!vm.attached) {
            head += this._empty(vm.line, 'not-attached');
        } else {
            head += this._note(vm.line, 'ok');
        }
        head += this._note('每行的参数框是一份可改的 JSON 数组：按位置展开交给内核。'
            + '改了参数点「跑一次」，回执原样写在行下 —— 内核没给 ok 字段的，本页也只写「ok 字段没给」。', 'warn');
        parts.push(this._box('协调台', '', head));
        let grid = '';
        const rows = vm.rows;
        for (let i = 0; i < rows.length; i++) {
            const r = rows[i];
            grid += '<div class="dd-sub-title">' + this._esc(r.label + ' · ' + r.method)
                + ' ' + this._tag(r.modeText, r.lastTone === 'off' ? 'off' : r.lastTone) + '</div>';
            grid += '<div class="dd-sub">' + this._esc(r.hint) + '</div>';
            grid += '<textarea class="dd-area dd-area-sm" data-in="coord:' + this._esc(r.key) + '">'
                + this._esc(r.argsText) + '</textarea>';
            grid += '<button class="dd-btn dd-btn-quiet" data-act="coord_run" data-key="' + this._esc(r.key)
                + '">跑一次</button>';
            if (r.lastLine) {
                grid += '<div class="dd-sub">' + this._esc('上一次：' + r.lastLine) + '</div>';
            } else {
                grid += this._empty('这一行还没跑过（不是跑空了：本页还没点过「跑一次」）', 'no-data');
            }
        }
        if (!rows.length) grid += this._empty('台面上没有一行（不是读不到：清单本身是空的）', 'no-data');
        parts.push(this._box('每一行', '', grid));
        return parts.join('');
    }
    /* ---------- 事件 ---------- */
    _bindEvents() {
        const root = this._root;
        if (!root) return;
        const self = this;
        const acts = root.querySelectorAll('[data-act]');
        for (let i = 0; i < acts.length; i++) {
            const el = acts[i];
            el.addEventListener('click', function (ev) {
                const act = el.getAttribute('data-act');
                if (act === 'tab') self._onTab(el, ev);
                else self._onAction(act, el, ev);
            });
        }
        const areas = root.querySelectorAll('[data-in]');
        for (let i = 0; i < areas.length; i++) {
            const el = areas[i];
            el.addEventListener('input', function () {
                self._onInput(el.getAttribute('data-in'), el.value);
            });
        }
    }
    _onInput(kind, value) {
        const v = (typeof value === 'string') ? value : '';
        const k = String(kind || '');
        /* [R29-DM6] 协调台的参数框按行记（coord:行键），不进存档输入那两格。 */
        if (k.indexOf('coord:') === 0) {
            this.app.coordSetArgs(k.slice(6), v);
            return;
        }
        if (kind === 'archive') this._archiveInput = v;
        else if (kind === 'extra') this._extraInput = v;
        this.app.setInput(v);
    }
    _onTab(el, ev) {
        if (ev && ev.preventDefault) ev.preventDefault();
        const app = this.app;
        app.setTab(el.getAttribute('data-key'));
        app.render();
    }
    _onAction(act, el, ev) {
        if (ev && ev.preventDefault) ev.preventDefault();
        const app = this.app;
        const a = (typeof act === 'string') ? act : '';
        if (a === 'ingest_archive') {
            const r = app.ingestArchive(this._archiveInput);
            this._flash = writeLanded(r) ? '' : ('没收下（' + (r.why ? app.intakeWhyText(r.why) : '没落下去') + '）');
            if (r.ok) { app.setTab('overview'); this._archiveInput = ''; }
        } else if (a === 'clear_archive_input') {
            this._archiveInput = '';
            this._flash = '';
        } else if (a === 'clear_archive') {
            app.clearArchive();
            this._archiveInput = '';
            this._flash = '已放下 —— 只动本件的三条键，宿主一个字段都没碰。';
        } else if (a === 'make_text') {
            const r = app.requestNow(this._extraInput);
            this._flash = writeLanded(r) ? r.text : ('出不了（' + (r.why ? app.intakeWhyText(r.why) : '没落下去') + '）');
        } else if (a === 'save_draft') {
            app.setDraft('', this._extraInput);
            this._flash = '草稿已存。';
        } else if (a === 'clear_ledger') {
            const r = app.clearLedger();
            this._flash = '清掉 ' + String(r.cleared) + ' 条（本件自己的台账，存档没动）。';
        } else if (a === 'perms_select') {
            const key = el.getAttribute('data-key') || '';
            const cur = app.permSelected();
            app.permSelect(cur === key ? '' : key);
            this._flash = '';
        } else if (a === 'perms_toggle') {
            const key = el.getAttribute('data-key') || '';
            const cut = key.split('|');
            const r = app.permToggle(cut[0], cut[1]);
            this._flash = r.line;
        } else if (a === 'perms_probe') {
            const key = el.getAttribute('data-key') || '';
            const cut = key.split('|');
            const r = app.permProbeNow(cut[0], cut[1]);
            this._flash = r.line;
        } else if (a === 'oq_toggle') {
            const now = app.oqSetOnline(!app.oqOnline());
            this._flash = now ? '切成「在线」：补发按钮现在真的会写。' : '切成「离线」：补发按钮只会说「一条都没补发」。';
        } else if (a === 'oq_enqueue') {
            const r = app.oqEnqueueDraft(app.now());
            this._flash = r.line;
        } else if (a === 'oq_select') {
            const key = el.getAttribute('data-key') || '';
            const cur = app.oqSelected();
            app.oqSelect(cur === key ? '' : key);
            this._flash = '';
        } else if (a === 'oq_flush') {
            const r = app.oqFlush(app.now());
            const det = (r.lines && r.lines.length) ? (' -- ' + r.lines.join(' / ')) : '';
            this._flash = r.line + det;
        } else if (a === 'oq_retry') {
            const key = el.getAttribute('data-key') || '';
            const r = app.oqRetry(key, app.now());
            this._flash = r.line;
        } else if (a === 'dh_scan') {
            const r = app.dhScan();
            this._flash = r.line;
        } else if (a === 'dh_repair') {
            const p = app.dhPlan();
            this._flash = p.line;
        } else if (a === 'dh_confirm') {
            const r = app.dhRepair(true);
            this._flash = app._dhFlash || r.line;
        } else if (a === 'dh_cancel') {
            app._dhPending = false;
            this._flash = '算了：一个键都没动。';
        } else if (a === 'oq_abandon') {
            const key = el.getAttribute('data-key') || '';
            const r = app.oqAbandon(key, '用户在待发页手动放弃');
            this._flash = r.line;
        } else if (a === 'coord_run') {
            /* [R29-DM6] 协调台：跑一次走真中枢，播报用内核自己的回执（不写「应该成功了」）。 */
            const key = el.getAttribute('data-key') || '';
            const r = app.coordRun(key);
            this._flash = r.line;
        }
        app.render();
    }
}
