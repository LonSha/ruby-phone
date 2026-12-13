/* ========================================================
 * chars-view.js — [v2.51.0] 群像视图
 *
 * 【这一面存在的理由】上游记忆插件把「角色状态表」外供到只读桥快照上，
 *   而手机端此前零消费——于是「当前世界有哪些被追踪的角色、各自什么状态」
 *   在手机上完全答不出。本视图把角色卡片列表摆出来（字段 / 待办 / 楼层），
 *   并把**读不到的原因**一并摆出来（五态归因），而不是显示一个
 *   和「世界是空的」同形的空列表。
 *
 * 只读：数据全部来自 this.app.projection()（内部只读桥，不写任何状态）。
 * 结构：_esc + _draw + _bind（与 wallet-view 同风格）。
 * ============================================================ */
'use strict';
/* [v4.108.0 · R13-O6] 空态四态：本页原有五态归因（ready/empty/no-chars-face/no-snapshot/bridge-absent），
 *   但渲染时只有「还没有」与「读不到」两句。并入统一词表后，非 ok 态一律带 data-face-why，
 *   且「真的空」与「读不到」的文案与属性都不同形。 */
import { FACE_ATTR } from '../../config/empty-face.js';
/* [P4-3] 档案卡：一行读数与四格的文案口径只在契约件里判一次，视图只排版。 */
import { dossierCardLine } from '../../config/dossier-card.js';
/* [v4.118.0 · R13-X9] 借看别人的手机：视图不导入映射桥、不直接读取中枢（与 X1 桥接件同款纪律），
 *   数据经 this.app.borrowOtherSidePhone（内部只读 wechatData，无写）。归因文案来自投影结果本身。
 *   otherSideSelfCheck 是内核自查（三态/四来源/恒缺席判据），借看入口用它做守卫——内核语义若被改坏，拒绝投影。 */
import { otherSideSelfCheck } from '../../config/other-side-view.js';
const OS_TEXT = {
  READY_TITLE: '借看：他的手机（只读投影）',
  HINT_ORIGINS: '你能看到的只有「与你相关的那一屏」：你自己的微信身份（昵称/头像）、你与他的对话（气泡按他的视角摆向）、以及恒缺席的「他给你的备注」。他与别人的会话、他的未读/拉黑——没有真源，不造。',
  LEFT_IS_YOU: '左气泡 = 你（在他的手机上你是「对方」）',
  RIGHT_IS_THEM: '右气泡 = 他',
  REMARK_ABSENT: '他给你起的备注：—（无真源，任何数据源都没有记录；造了就是假的）',
  WITHHELD_TITLE: '明确不投影（方向不成立 / 无真源）',
  VIEW_CLOSE: '收起'
};
export class CharsView {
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
    /* [v4.99.2 · R11-X1] 首次渲染档案面前先读回存档一次（幂等：restore 用
     * 落盘数据覆盖内存实例，无存档时保持空态、不报错）。 */
    _archiveHydrated = false;
    _ensureArchiveHydrated() {
        if (this._archiveHydrated) return;
        try { this.app._archiveRestoreAll?.(); } catch (_e) { /* 读回失败保持空态 */ }
        this._archiveHydrated = true;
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
        const face = (pkg && pkg.face) || { reason: 'bridge-absent', text: '群像不可读', state: 'absent' };
        const proj = (pkg && pkg.proj) || { roles: [], count: 0 };
        const src = (pkg && pkg.src) || null;
        this._ensureArchiveHydrated();
        let archive = null;
        try { archive = this.app.archiveFace(); } catch (_e) { archive = null; }
        const html = [
            '<div class="cs-root">',
            '  <header class="cs-header">',
            '    <button aria-label="返回" class="cs-nav" id="cs-home"><i class="fa-solid fa-chevron-left"></i></button>',
            '    <h2>群像</h2>',
            '    <button aria-label="刷新" class="cs-nav" id="cs-refresh"><i class="fa-solid fa-rotate"></i></button>',
            '  </header>',
            '  <div class="cs-body">',
            this._reasonCard(face),
            this._sourceCard(src),
            this._rolesCard(face, proj),
            this._archiveCard(archive),
            this._perspectiveCard(),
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
            'ready': '角色状态由记忆插件的角色状态表提供（只读）；与「档案」互补——档案看主角，群像看被追踪的其他角色。',
            'empty': '这个会话还没有被追踪的角色——剧情里出现带状态的角色后会自动长出来。',
            'no-chars-face': '记忆插件在，但这一版快照没有角色状态表：需要插件较新版本。',
            'no-snapshot': '桥已装好，但还没有产出过快照：等一次生成（或先聊一楼）即可。',
            'bridge-absent': '未检测到 LonSha 记忆插件；装上后本页自动可用。'
        }[face.reason] || '未知归因（如实显示原值，不吞）';
        return [
            '<div class="cs-card cs-reason cs-reason-' + tone + '">',
            '  <div class="cs-reason-head">' + this._esc(face.text || face.reason) + '</div>',
            '  <div class="cs-reason-hint">' + this._esc(hint) + '</div>',
            '</div>'
        ].join('\n');
    }
    /** 来源卡（[v3.0.1]）：把「这份读数是哪一次的」贴出来（投影契约的归属面）。
     *  与归因卡分工：归因卡说「读不读得到」，本卡说「读到的那份是谁的」（可同时成立：
     *  例如「角色状态表读到了，但那份读数已过期 / 未绑定会话」）。 */
    _sourceCard(src) {
        if (!src) return '';
        const tone = src.usable === true ? (src.stale === true ? 'warn' : 'ok') : 'off';
        return [
            '<div class="cs-card cs-src cs-src-' + tone + '">',
            '  <div class="cs-card-title">数据来源</div>',
            '  <div class="cs-src-line">' + this._esc(src.line) + '</div>',
            '</div>'
        ].join('\n');
    }
    _rolesCard(face, proj) {
        const ready = face.reason === 'ready';
        let body;
        if (!ready) {
            /* [R13-O6] 读不到不是「还没有」：两者文案 + data-face-why 都不同形 */
            const why = face.reason === 'empty' ? 'no-data' : (face.reason === 'bridge-absent' ? 'not-mounted' : 'read-failed');
            const faceWhy = why === 'no-data' ? 'empty' : 'absent';
            const txt = face.reason === 'empty' ? '还没有被追踪的角色（角色状态会随剧情自动积累）' : '读不到角色状态（这不等于没有角色）';
            body = '<div class="cs-empty" ' + FACE_ATTR + '="' + why + '" data-face="' + faceWhy + '">' + this._esc(txt) + '</div>';
        } else if (!proj.roles.length) {
            body = '<div class="cs-empty" ' + FACE_ATTR + '="no-data" data-face="empty">还没有任何被追踪的角色</div>';
        } else {
            const rows = proj.roles.map((r) => {
                const fieldChips = r.fields.slice(0, 6).map((f) => [
                    '<span class="cs-chip">' + this._esc(f.key) + ': ' + this._esc(this._fmtVal(f.value)) + '</span>'
                ].join('')).join('');
                const todoItems = r.todos.slice(0, 3).map((t) => [
                    '<div class="cs-todo">' + this._esc(t.text) + (t.date ? ' <span class="cs-todo-date">' + this._esc(t.date) + '</span>' : '') + '</div>'
                ].join('')).join('');
                return [
                    '<div class="cs-role">',
                    '  <div class="cs-role-head">',
                    '    <span class="cs-role-name">' + this._esc(r.name) + '</span>',
                    '    <span class="cs-role-floor">' + (r.floor !== null ? '第' + r.floor + '楼' : '无楼层') + '</span>',
                    '  </div>',
                    (fieldChips ? '  <div class="cs-chips">' + fieldChips + '</div>' : ''),
                    (todoItems ? '  <div class="cs-todos">' + todoItems + '</div>' : ''),
                    (r.fields.length > 6 ? '  <div class="cs-more">仅显示前 6 个字段（共 ' + r.fields.length + '）</div>' : ''),
                    '</div>'
                ].filter(Boolean).join('\n');
            });
            body = rows.join('\n');
        }
        return [
            '<div class="cs-card">',
            '  <div class="cs-card-title">被追踪的角色<span class="cs-count">' + (ready ? proj.count + ' 个' : '—') + '</span></div>',
            '  ' + body,
            '</div>'
        ].join('\n');
    }
    /* ══════════ [v4.26.0 · R4-X5] 角色信息差与证词对照 ══════════
     * 【这一面存在的理由（修前实测）】上游视角卡面(v3.323.0)与证词面(v3.343.0)早已交付，
     *   而手机侧此前**零消费**（chars/ 下 grep 'perspective' 零命中）：写群像 / 悬疑时
     *   作者看不到「甲亲历、乙听说、丙误信」的**并排**对照，也看不出「同一事件的多种说法」
     *   为何暂不能下结论（未裁决三档被压成一个布尔）。
     * 【本面只摆读数，不做判定】文案全走 App 内核转发（视图不自拼归因、不自己数计数）。
     * 【作者 / 角色模式与身份视图都是**显式选择**】默认作者 + 未揭穿；切换只改呈现、不改账。 */
    _perspectiveCard() {
        /* 选项清单**从内核取**（不在这里再写一份 'author'/'character'/'surface' 字面量）：
         *   视图只负责把内核给的 id 配上人读标签 —— 判定与取值清单全在内核。 */
        const MODE_LABEL = { author: '作者（全知）', character: '角色（可知面）' };
        const FACE_LABEL = { surface: '未揭穿', revealed: '已揭穿', all: '全呈' };
        let modeIds = Object.keys(MODE_LABEL);
        let faceIds = Object.keys(FACE_LABEL);
        let curMode = { ok: true, mode: '', text: '' };
        let face = '';
        let cur = '';
        /* 版式兜底：**不写任何版式字面量** —— 版式判定只许内核一份实现（layoutOf）；
         *   视图读不到时只给空文案，由内核按「宽度读不出 ⇒ 窄屏」保守处置。 */
        let layout = { layout: '', text: '' };
        try {
            modeIds = this.app.perspectiveModeIds();
            faceIds = this.app.perspectiveFaceIds();
            curMode = this.app.perspectiveMode();
            face = this.app.perspectiveFace();
            cur = this.app.perspectiveCurrent();
            layout = this.app.perspectiveLayout(this._width());
        } catch (_e) { /* 读数失败：按上面兜底的空清单呈现（不抛、不猜） */ }
        const modeBtn = (id, label, active) =>
            '<button class="cs-seg ' + (active ? 'on' : '') + '" data-px-mode="' + id + '">' + this._esc(label) + '</button>';
        const faceBtn = (id, label, active) =>
            '<button class="cs-seg ' + (active ? 'on' : '') + '" data-px-face="' + id + '">' + this._esc(label) + '</button>';
        /* 模式非法：如实报错、**不猜一个默认**（那是把「用户选错了」显示成「用户选了作者」）。 */
        const invalid = curMode.ok ? '' :
            '<div class="cs-px-note cs-px-warn">' + this._esc(curMode.text || '模式取值非法') + '</div>';
        /* [R29-CO15] 读数块：**四个死出口的真消费点**。
         *   修前 perspectivePack / perspectiveContrastLine / perspectiveTestimonyLine /
         *   perspectiveRevoke / resetPerspectiveScene 五条写好了、零消费 —— 于是这一整张卡
         *   只有两个开关和一个输入框，用户看不到「甲独有 3 / 乙独有 1 / 共有 5」这样的读数，
         *   也按不出「撤回一条证据之后争议还是不是争议」。 */
        return [
            '<div class="cs-card cs-px">',
            '  <div class="cs-card-title">信息差与证词对照<span class="cs-count">' + this._esc(layout.text || '') + '</span></div>',
            invalid,
            '  <div class="cs-px-row"><span class="cs-label">视角模式</span>',
            '    <span class="cs-seg-group">' + modeIds.map((id) => modeBtn(id, MODE_LABEL[id] || id, curMode.mode === id)).join('') + '</span></div>',
            '  <div class="cs-px-row"><span class="cs-label">身份视图</span>',
            '    <span class="cs-seg-group">' + faceIds.map((id) => faceBtn(id, FACE_LABEL[id] || id, face === id)).join('') + '</span></div>',
            '  <div class="cs-px-row"><span class="cs-label">当前角色（角色模式的主体）</span>',
            '    <input class="cs-input" id="cs-px-cur" maxlength="40" value="' + this._esc(cur) + '" placeholder="未选（角色模式下必填）"></div>',
            this._perspectiveReadout(),
            '  <div class="cs-px-hint">' + this._esc('角色模式只写当前角色**可知**的内容：对方独有的事实一条都不进生成上下文（切换模式不改变任何账）。') + '</div>',
            '</div>'
        ].join('\n');
    }
    /**
     * [R29-CO15] 信息差 / 证词的**读数行**。
     *   ★ 一行一句，全部走 App 的转发口（视图不自己算差分、不自己数证词四态）。
     *   ★ 六态各自带话：插件不在 / 这一版没这一面 / 读不出 / 真跑过是空 / 就绪
     *     —— 「没有内容」与「读不出来」不许同形。
     */
    _perspectiveReadout() {
        const parts = [];
        let pack = null;
        try {
            /* 左右两侧都由用户自己填（本层不猜谁是谁）：
             *   左侧 = 当前角色（角色模式的「我」），右侧留空 ⇒ 内核按「没给要看的人」如实报。 */
            const a = String(this.app.perspectiveCurrent ? this.app.perspectiveCurrent() : '');
            pack = this.app.perspectivePack(a, '', { width: this._width() });
        } catch (_e) {
            pack = null;
        }
        if (!pack) {
            parts.push('<div class="cs-px-note cs-px-warn">信息差读数取不出来（不是「他们都没说法」）</div>');
            return parts.join('\n');
        }
        const line = (k, v) => '<div class="cs-px-row"><span class="cs-label">' + this._esc(k) + '</span>'
            + '<span class="cs-px-val">' + this._esc(v) + '</span></div>';
        /* 两行读数：一行信息差、一行证词（口径全在 App 的转发口里）。 */
        let contrastText = '';
        let testimonyText = '';
        try { contrastText = this.app.perspectiveContrastLine(pack.read); } catch (_e) { contrastText = ''; }
        try { testimonyText = this.app.perspectiveTestimonyLine(pack.tb); } catch (_e) { testimonyText = ''; }
        parts.push(line('信息差', contrastText || '（这一格读不出来）'));
        parts.push(line('证词', testimonyText || '（这一格读不出来）'));
        /* 模式闸：角色模式下藏了几条、为什么藏（作者模式恒 0 条）。 */
        const g = pack.gated || {};
        parts.push(line('模式闸', g.ok === false
            ? ('模式取值非法：' + String(g.hiddenWhy || ''))
            : ('藏起对方独有 ' + String(g.othersHidden || 0) + ' 条' + (g.hiddenWhy ? ('（' + String(g.hiddenWhy) + '）') : ''))));
        /* 撤回核对：拿「用户填的那一条」当被撤对象；本层不发撤回，只搬上游重算后的状态。 */
        parts.push('  <div class="cs-px-row"><span class="cs-label">核对撤回</span>'
            + '<input class="cs-input" id="cs-px-drop" maxlength="60" placeholder="被撤回的证据（原样）">'
            + '<button class="cs-seg" id="cs-px-revoke">核对撤回后状态</button></div>');
        parts.push('  <div class="cs-px-note" id="cs-px-revoke-note"></div>');
        /* 清现场：换会话时也走同一个出口（resetPerspectiveScene 的真消费点之一）。 */
        parts.push('  <div class="cs-px-row"><span class="cs-label">现场</span>'
            + '<button class="cs-seg" id="cs-px-reset">清掉当前角色与身份视图</button></div>');
        return parts.join('\n');
    }
    /** 可用宽度（读不出返回 null ⇒ 内核按**窄屏**保守处置，不按 0 猜）。 */
    _width() {
        try {
            const el = this.container;
            const w = el && typeof el.clientWidth === 'number' ? el.clientWidth : NaN;
            if (Number.isFinite(w) && w > 0) return w;
            const win = (typeof window !== 'undefined') ? window : null;
            const iw = win && win.innerWidth;
            return (Number.isFinite(iw) && iw > 0) ? iw : null;
        } catch (_e) { return null; }
    }
    /** 字段值可读化（与内核 fmtFieldVal 同口径，视图独立不引内核私有函数） */
    /* ══════════ [v4.99.2 · R11-X1] 人物档案面（背包 / 档案 / 卷宗） ══════════
     * 【三态不同形】readable（数组）= 正常 / 空数组 = 「还没有」（与读不到不同形）/
     *   null = 「读不到」（明写警示，不许静默显示为空）。
     * 【操作点】背包三键（录入 / 转赠 / 消耗或遗失）、档案两键（登记 / 标注偏移）——
     *   判定与数据全走 app 写口（本视图只搬不判）。 */
    _archiveCard(archive) {
        if (!archive) {
            return [
                '<div class="cs-card cs-archive cs-archive-off">',
                '  <div class="cs-card-title">档案（背包 · 人物 · 卷宗）</div>',
                '  <div class="cs-empty cs-arch-warn">档案面读不到 —— 这是「读不到」，不是「还没有」。</div>',
                '</div>'
            ].join('\n');
        }
        const notes = archive.notes || {};
        const counts = archive.counts || {};
        const f = archive.faces || { backpack: null, dossiers: null, volumes: null };
        const parts = [];
        parts.push(this._archiveBackpackBlock(f.backpack));
        parts.push(this._archiveDossierBlock(f.dossiers));
        parts.push(this._archiveVolumeBlock(f.volumes, counts.volumeStats));
        parts.push('<div class="cs-arch-block"><div class="cs-arch-head">借看别人的手机</div>'
            + '<div class="cs-arch-actions"><input class="cs-input" id="cs-os-name" maxlength="40" placeholder="角色名（须已登记档案）">'
            + '<button class="cs-seg" id="cs-os-open">借手机看看</button></div>'
            + '<div class="cs-arch-note" id="cs-os-note"></div>'
            + '<div id="cs-os-view"></div></div>');
        return [
            '<div class="cs-card cs-archive">',
            '  <div class="cs-card-title">档案（背包 · 人物 · 卷宗）' +
                (notes.mustShowWhy
                    ? '<span class="cs-count cs-arch-warn">部分读不到（' + this._esc(notes.why || '') + '）</span>'
                    : '') + '</div>',
            parts.filter(Boolean).join('\n'),
            '  <div class="cs-arch-actions">',
            '    <input class="cs-input cs-arch-item-name" id="cs-arch-item-name" maxlength="40" placeholder="物品名（录入背包）">',
            '    <button class="cs-seg" id="cs-arch-add">录入</button>',
            '    <input class="cs-input cs-arch-char-name" id="cs-arch-char-name" maxlength="40" placeholder="角色名（登记档案）">',
            '    <button class="cs-seg" id="cs-arch-dossier">登记档案</button>',
            '  </div>',
            '  <div class="cs-arch-note" id="cs-arch-note"></div>',
            '</div>'
        ].join('\n');
    }
    _otherSidePanel(p) {
        /* [v4.118.0 · R13-X9] 借看面板：只渲染投影结果，零操作按钮、零输入框。 */
        const esc = (s) => this._esc(s);
        if (!p) return '';
        if (p.state === 'ready') {
            const rows = (p.bubbles || []).map((b) => {
                if (b.unplaced) return '      <div class="cs-os-bubble cs-os-sys">…' + esc(b.text || '') + '…</div>';
                return '      <div class="cs-os-bubble ' + (b.side === 'left' ? 'cs-os-left' : 'cs-os-right') + '">'
                    + esc(b.text || '') + '</div>';
            }).join('\n');
            return [
                '  <div class="cs-os-panel">',
                '    <div class="cs-os-title">' + esc(OS_TEXT.READY_TITLE) + ' · ' + esc(p.contactName) + '</div>',
                '    <div class="cs-os-self">你自己（微信身份，真源）：' + esc(p.selfName || '我') + '</div>',
                '    <div class="cs-os-legend">' + esc(OS_TEXT.LEFT_IS_YOU) + ' ｜ ' + esc(OS_TEXT.RIGHT_IS_THEM) + '</div>',
                '    <div class="cs-os-chat">' + rows + '</div>',
                '    <div class="cs-os-absent">' + esc(OS_TEXT.REMARK_ABSENT) + '</div>',
                '    <div class="cs-os-withheld"><div class="cs-os-wh-title">' + esc(OS_TEXT.WITHHELD_TITLE) + '</div>'
                    + (p.withheld || []).map((w) => '      <div class="cs-os-wh-row">· ' + esc(w.note) + '</div>').join('\n') + '</div>',
                '    <div class="cs-os-hint">' + esc(OS_TEXT.HINT_ORIGINS) + '</div>',
                '  </div>'
            ].join('\n');
        }
        const why = { 'no-contact': '先登记档案（角色名），再借看。', 'no-source': p.reasonText || '微信数据源不可用。' };
        return '  <div class="cs-os-panel cs-os-empty">' + esc(why[p.state] || p.reasonText || '暂无可投影内容。') + '</div>';
    }
    _archiveBackpackBlock(rows) {
        if (rows === null) {
            return '<div class="cs-arch-block"><div class="cs-arch-head">背包</div><div class="cs-empty cs-arch-warn">读不到（这是「读不到」，不是「没有物品」）</div></div>';
        }
        if (!rows.length) {
            return '<div class="cs-arch-block"><div class="cs-arch-head">背包</div><div class="cs-empty">还没有录入物品（剧情道具 / 纪念品可手动录入）</div></div>';
        }
        const items = rows.slice(0, 12).map((r) => [
            '      <div class="cs-arch-item">',
            '        <span class="cs-role-name">' + this._esc(r.name) + '</span>',
            '        <span class="cs-chip">' + this._esc(r.status) + '</span>',
            '        <span class="cs-role-floor">' + this._esc(r.source) + '</span>',
            '        <button class="cs-seg cs-arch-xfer" data-xfer="' + this._esc(r.id) + '">转赠</button>',
            '        <button class="cs-seg cs-arch-consume" data-consume="' + this._esc(r.id) + '">消耗</button>',
            '      </div>'
        ].join('')).join('\n');
        return [
            '  <div class="cs-arch-block">',
            '    <div class="cs-arch-head">背包<span class="cs-count">' + rows.length + ' 件（持有 ' + rows.filter((r) => r.status === 'held').length + '）</span></div>',
            items,
            (rows.length > 12 ? '    <div class="cs-more">仅显示前 12 件（共 ' + rows.length + '）</div>' : ''),
            '  </div>'
        ].filter(Boolean).join('\n');
    }
    _archiveDossierBlock(rows) {
        if (rows === null) {
            return '<div class="cs-arch-block"><div class="cs-arch-head">人物档案</div><div class="cs-empty cs-arch-warn">读不到（这是「读不到」，不是「没有档案」）</div></div>';
        }
        if (!rows.length) {
            return '<div class="cs-arch-block"><div class="cs-arch-head">人物档案</div><div class="cs-empty">还没有登记的档案（录入角色名即可开档）</div></div>';
        }
        const items = rows.slice(0, 12).map((r) => [
            '      <div class="cs-arch-item">',
            '        <span class="cs-role-name">' + this._esc(r.name) + '</span>',
            '        <span class="cs-chip">' + this._esc(r.formattedAttitudeText) + '</span>',
            (r.hasShift ? '<span class="cs-chip">' + this._esc(r.shiftSummary) + '</span>' : ''),
            '        <button class="cs-seg cs-arch-shift" data-shift="' + this._esc(r.name) + '">标注偏移</button>',
            '        <button class="cs-seg cs-arch-detail" data-detail="' + this._esc(r.name) + '">详情</button>',
            '      </div>'
        ].filter(Boolean).join('')).join('\n');
        return [
            '  <div class="cs-arch-block">',
            '    <div class="cs-arch-head">人物档案<span class="cs-count">' + rows.length + ' 份</span></div>',
            items,
            '    <div class="cs-dossier-card" id="cs-arch-detail"></div>',
            (rows.length > 12 ? '    <div class="cs-more">仅显示前 12 份（共 ' + rows.length + '）</div>' : ''),
            '  </div>'
        ].filter(Boolean).join('\n');
    }
    /**
     * 档案卡渲染（[P4-3]）。**只排版**：四格、缺哪格、偏移三行是否齐全由
     * `config/dossier-card.js` 判；本方法不补内容、不判完整性。
     * 缺格显示「未登记」而不是「暂无」——「没人填」与「填了暂无」不同形。
     */
    _dossierCardHtml(card, name) {
        const esc = (x) => this._esc(x);
        if (!card || !card.ok) {
            return '<div class="cs-dossier-none">「' + esc(name || '') + '」还没有可看的档案卡（先在上面登记档案）</div>';
        }
        const rows = card.fields.map((f) => {
            const val = f.missing
                ? '<span class="cs-dossier-missing">未登记</span>'
                : esc(f.value);
            return '<div class="cs-dossier-row' + (f.missing ? ' cs-dossier-row-empty' : '') + '">' +
                '<span class="cs-dossier-k">' + esc(f.label) + '</span>' +
                '<span class="cs-dossier-v">' + val + '</span></div>';
        }).join('');
        let shift = '';
        if (card.shift) {
            const parts = card.shift.parts.map((q) => '<div class="cs-dossier-row">' +
                '<span class="cs-dossier-k">' + esc(q.label) + '</span>' +
                '<span class="cs-dossier-v">' + (q.value ? esc(q.value) : '<span class="cs-dossier-missing">未登记</span>') + '</span></div>').join('');
            shift = '<div class="cs-dossier-shift"><div class="cs-dossier-shift-head">性格偏移' +
                (card.shift.complete ? '' : '<span class="cs-count">不全</span>') + '</div>' + parts + '</div>';
        } else {
            shift = '<div class="cs-dossier-shift"><div class="cs-dossier-shift-head">性格偏移</div>' +
                '<div class="cs-dossier-row"><span class="cs-dossier-v">未标注（性格状态稳定）</span></div></div>';
        }
        const day = card.updatedDay
            ? '<div class="cs-dossier-foot">最后更新 ' + esc(card.updatedDay) + '（UTC）</div>'
            : '';
        return '<div class="cs-dossier-card-inner">' +
            '<div class="cs-dossier-title">' + esc(card.name) + '<span class="cs-count">' + esc(dossierCardLine(card)) + '</span></div>' +
            rows + shift + day +
            (card.note ? '<div class="cs-dossier-note">' + esc(card.note) + '</div>' : '') +
            '</div>';
    }

    _archiveVolumeBlock(rows, stats) {
        if (rows === null) {
            return '<div class="cs-arch-block"><div class="cs-arch-head">卷宗</div><div class="cs-empty cs-arch-warn">读不到（这是「读不到」，不是「没有卷」）</div></div>';
        }
        if (!rows.length) {
            return '<div class="cs-arch-block"><div class="cs-arch-head">卷宗</div><div class="cs-empty">还没有封存的卷宗（长线剧情分卷后在此回顾）</div></div>';
        }
        const items = rows.slice(0, 8).map((r) => [
            '      <div class="cs-arch-item">',
            '        <span class="cs-chip">VOL.' + String(r.index).padStart(2, '0') + '</span>',
            '        <span class="cs-role-name">' + this._esc(r.title) + '</span>',
            '        <span class="cs-role-floor">' + this._esc(r.timeRange) + '</span>',
            '        <span class="cs-chip">' + r.entryCount + '条 · ' + r.majorEventCount + '转折</span>',
            '        <button class="cs-seg cs-arch-vol" data-vol="' + Number(r.index) + '">回顾</button>',
            '      </div>'
        ].join('')).join('\n');
        const statsLine = stats
            ? ' · 累计 ' + stats.totalEntriesArchived + ' 条 / ' + stats.totalMajorEvents + ' 次重大转折'
            : '';
        return [
            '  <div class="cs-arch-block">',
            '    <div class="cs-arch-head">卷宗<span class="cs-count">' + rows.length + ' 卷' + statsLine + '</span></div>',
            items,
            (rows.length > 8 ? '    <div class="cs-more">仅显示前 8 卷（共 ' + rows.length + '）</div>' : ''),
            '  </div>'
        ].filter(Boolean).join('\n');
    }
    /** 档案操作归因一行（操作成功 / 失败都如实写出来，不吞） */
    _archNote(el, text, warn) {
        if (!el) return;
        try {
            el.textContent = text;
            el.className = 'cs-arch-note' + (warn ? ' cs-arch-warn' : '');
        } catch (_e) { /* 宿主节点不可用：不抛 */ }
    }
    _fmtVal(v) {
        if (v === null || v === undefined) return '未记';
        if (typeof v === 'boolean') return v ? '开' : '关';
        if (typeof v === 'number') return String(v);
        const s = String(v).replace(/\s+/g, ' ').trim();
        return s.length > 32 ? s.slice(0, 32) + '…' : s;
    }
    _settingsCard() {
        let s = {};
        try { s = this.app.getSettings(); } catch (_e) { s = {}; }
        return [
            '<div class="cs-card">',
            '  <div class="cs-card-title">设置</div>',
            '  <div class="cs-row"><span class="cs-label">注入到生成（让正文角色状态与状态表一致）</span>',
            '    <button class="cs-switch ' + (s.injectToPrompt ? 'on' : '') + '" id="cs-inject">' + (s.injectToPrompt ? '开' : '关') + '</button></div>',
            '  <div class="cs-row"><span class="cs-label">最多注入 ' + this._esc(s.maxInject) + ' 个角色</span>',
            '    <input type="range" class="cs-range" id="cs-maxInject" min="1" max="15" value="' + this._esc(s.maxInject) + '"></div>',
            '</div>'
        ].join('\n');
    }
    _bind() {
        const el = this.container;
        if (!el || typeof el.querySelector !== 'function') return;
        const q = (sel) => { try { return el.querySelector(sel); } catch (_e) { return null; } };
        const win = (() => { try { return (typeof window !== 'undefined') ? window : globalThis; } catch (_e) { return globalThis; } })();
        q('#cs-home')?.addEventListener('click', () => {
            try { win.dispatchEvent(new win.CustomEvent('phone:goHome')); } catch (_e) { /* 宿主无此事件：忽略 */ }
        });
        q('#cs-refresh')?.addEventListener('click', () => this._draw());
        q('#cs-inject')?.addEventListener('click', () => {
            try { this.app.saveSettings({ injectToPrompt: !this.app.getSettings().injectToPrompt }); } catch (_e) {}
            this._draw();
        });
        q('#cs-maxInject')?.addEventListener('change', (e) => {
            const v = Math.max(1, Math.min(15, Number(e?.target?.value) || 5));
            try { this.app.saveSettings({ maxInject: v }); } catch (_e) {}
            this._draw();
        });
        /* [v4.26.0 · R4-X5] 视角模式 / 身份视图 / 当前角色（**显式选择**；切换只改呈现）。 */
        /* ★ 循环变量**不得**叫 el：与外层 `const el` 同名会让整个循环头落在 TDZ 里
         *   （首版就是这么写的，`Cannot access 'el' before initialization` ⇒
         *    三处绑定永远不生效：点了没反应、也不报错到界面上）。 */
        for (const btn of (el.querySelectorAll ? el.querySelectorAll('[data-px-mode]') : [])) {
            btn.addEventListener('click', () => {
                try { this.app.setPerspectiveMode(btn.getAttribute('data-px-mode')); } catch (_e) {}
                this._draw();
            });
        }
        for (const btn of (el.querySelectorAll ? el.querySelectorAll('[data-px-face]') : [])) {
            btn.addEventListener('click', () => {
                try { this.app.setPerspectiveFace(btn.getAttribute('data-px-face')); } catch (_e) {}
                this._draw();
            });
        }
q('#cs-px-cur')?.addEventListener('change', (e) => {
            try { this.app.setPerspectiveCurrent(e?.target?.value); } catch (_e) {}
            this._draw();
        });
        /* [R29-CO15] 撤回核对：把用户填的那一条送给内核，**只搬回上游重算后的状态**。
         *   ★ 手机端不发撤回（撤是上游控制面的动作）；本按钮做的是「核对撤回之后会怎样」。
         *   ★ 三种结局分开说：读不到 / 撤了但状态没变 / 撤了且状态变了。 */
        q('#cs-px-revoke')?.addEventListener('click', () => {
            const inp = q('#cs-px-drop');
            const note = q('#cs-px-revoke-note');
            const dropped = inp ? String(inp.value || '').trim() : '';
            let r = null;
            try { r = this.app.perspectiveRevoke(dropped); } catch (_e) { r = null; }
            let text = '';
            if (!r) text = '核对不了：撤回读数取不出来（不是「撤了没变化」）';
            else if (r.state !== 'ok') text = '核对不了：' + String(r.reason || r.state || '读不出原因');
            else if (!dropped) text = '没填被撤的证据 —— 空撤回不改任何账（状态未变）';
            else if (r.changed !== true) text = '撤回后争议状态没变（' + String(r.stateBefore || '?') + ' 仍是 ' + String(r.stateAfter || '?') + '）';
            else text = '撤回后争议状态变了：' + String(r.stateBefore || '?') + ' 变 ' + String(r.stateAfter || '?');
            if (note) note.textContent = text;
        });
        /* [R29-CO15] 清现场：resetPerspectiveScene 的**第二个**消费点（换会话另有 App 侧一处）。 */
        q('#cs-px-reset')?.addEventListener('click', () => {
            try { this.app.resetPerspectiveScene(); } catch (_e) {}
            this._draw();
        });
        /* ══════════ [v4.99.2 · R11-X1] 档案面操作点绑定 ══════════
         * 【骨架】录入 / 登记档案 / 转赠 / 消耗 / 标注偏移 / 卷宗回顾。
         * 【纪律】视图只搬参数不做判定：成功失败都从 app 写口转回来、
         *   归因写进 #cs-arch-note 一行（_archNote），不吞、不猜、不静默。 */
        const archNote = q('#cs-arch-note');
        const after = (fn) => {
            try { fn(); } catch (e) {
                this._archNote(archNote, '操作失败：' + (e && e.message ? e.message : '未知错误'), true);
                return;
            }
            this._draw();
        };
        q('#cs-arch-add')?.addEventListener('click', () => after(() => {
            const name = (q('#cs-arch-item-name')?.value || '').trim();
            if (!name) throw new Error('物品名不能为空');
            this.app.archiveRegisterItem({ name });
            this._archNote(archNote, '已录入「' + name + '」', false);
        }));
        q('#cs-arch-dossier')?.addEventListener('click', () => after(() => {
            const name = (q('#cs-arch-char-name')?.value || '').trim();
            if (!name) throw new Error('角色名不能为空');
            this.app.archiveUpsertDossier({ name, identity: '重要角色' });
            this._archNote(archNote, '已为「' + name + '」开档', false);
        }));
        for (const btn of (el.querySelectorAll ? el.querySelectorAll('[data-xfer]') : [])) {
            btn.addEventListener('click', () => after(() => {
                const id = btn.getAttribute('data-xfer');
                const to = win.prompt?.('转赠给谁？（持有者名）') || '';
                if (!to) throw new Error('未填转赠对象');
                this.app.archiveTransferItem(id, to, '转赠');
                this._archNote(archNote, '已转赠给「' + to + '」', false);
            }));
        }
        for (const btn of (el.querySelectorAll ? el.querySelectorAll('[data-consume]') : [])) {
            btn.addEventListener('click', () => after(() => {
                const id = btn.getAttribute('data-consume');
                const which = win.confirm?.('消耗（用掉）还是遗失？确定=消耗，取消=遗失');
                this.app.archiveChangeItemStatus(id, which ? 'consumed' : 'lost', '');
                this._archNote(archNote, which ? '已标记消耗' : '已标记遗失', false);
            }));
        }
        for (const btn of (el.querySelectorAll ? el.querySelectorAll('[data-detail]') : [])) {
            btn.addEventListener('click', () => {
                const name = btn.getAttribute('data-detail') || '';
                const box = el.querySelector('#cs-arch-detail');
                if (!box) return;
                let card = null;
                try { card = this.app.archiveDossierCard(name); } catch (_e) { card = null; }
                box.innerHTML = this._dossierCardHtml(card, name);
            });
        }
        for (const btn of (el.querySelectorAll ? el.querySelectorAll('[data-shift]') : [])) {
            btn.addEventListener('click', () => after(() => {
                const name = btn.getAttribute('data-shift');
                const behavior = win.prompt?.('偏移行为（如：开始回避目光）') || '';
                if (!behavior) throw new Error('偏移行为不能为空');
                const meaning = win.prompt?.('这个行为意味着什么？') || '';
                const avoid = win.prompt?.('不要误解为（如：讨厌对方）') || '';
                this.app.archiveRecordShift(name, { behavior, meaning, avoidReadingAs: avoid });
                this._archNote(archNote, '已为「' + name + '」标注偏移', false);
            }));
        }
        for (const btn of (el.querySelectorAll ? el.querySelectorAll('[data-detail]') : [])) {
            btn.addEventListener('click', () => {
                /* 档案行只带摘要面字段；完整档案（经历摘要 / 关系与态度 / 偏移理由）
                 * 按名直取 —— 这是 app.archiveGetDossier 的唯一消费点。 */
                const name = btn.getAttribute('data-detail');
                let d = null;
                try { d = this.app.archiveGetDossier(name); } catch (_e) { d = null; }
                if (!d) { this._archNote(archNote, '读不到「' + name + '」的完整档案', true); return; }
                this._archNote(archNote,
                    '「' + name + '」· ' + (d.identity || '') + ' · ' + (d.formattedAttitudeText || '')
                    + ' · 经历：' + (d.experienceBrief || '待补充')
                    + ' · 互动：' + (d.recentInteractions || '暂无')
                    + (d.personalityShift ? ' · 偏移：' + d.personalityShift.statement : ''),
                    false);
            });
        }
        for (const btn of (el.querySelectorAll ? el.querySelectorAll('[data-vol]') : [])) {
            btn.addEventListener('click', () => {
                /* 卷宗行摘要里没有 recap（概览正文）：按卷号直取完整卷宗再摆出来，
                 * 然后用同一条 phone:openApp 通路去日记 App 按时间线翻。
                 * 卷宗数据**没有**条目 id / 楼层锚 —— 不造 ref、不谎称「已定位到楼层」。 */
                const idx = Number(btn.getAttribute('data-vol'));
                let v = null;
                try { v = this.app.archiveGetVolume(idx); } catch (_e) { v = null; }
                const recap = v && v.recap ? v.recap : '（本卷无概览）';
                this._archNote(archNote,
                    '第' + idx + '卷 · ' + ((v && v.timeRange) || '') + ' · ' + recap,
                    false);
                try { win.dispatchEvent(new win.CustomEvent('phone:openApp', { detail: { appId: 'diary' } })); } catch (_e) {}
            });
        }
        /* [v4.118.0 · R13-X9] 借看别人的手机：显式确认（填名 + 须已登记档案）→ 只读投影 → 摆面板。
         *   零写面：这里没有任何 save/setItem/push —— 唯一的 DOM 写是把投影结果摆进 #cs-os-view。 */
        const osOpen = q('#cs-os-open');
        if (osOpen) {
            osOpen.addEventListener('click', () => {
                const note = q('#cs-os-note');
                const view = q('#cs-os-view');
                const name = String((q('#cs-os-name') || {}).value || '').trim();
                if (!name) { this._archNote(note, '先填角色名（须已登记档案）。', true); return; }
                let dossierOk = false;
                try { dossierOk = !!this.app.archiveGetDossier(name); } catch (_e) { dossierOk = false; }
                if (!dossierOk) { this._archNote(note, '「' + name + '」还没有登记档案——借看入口只对已登记角色开放。', true); return; }
                let src = null;
                try { src = (typeof win !== 'undefined' && win.VirtualPhone && win.VirtualPhone.cachedWechatData) || null; } catch (_e) { src = null; }
                let p = null;
                try { p = this.app.borrowOtherSidePhone(name, src); } catch (_e) { p = null; }
                const sc = (() => { try { return otherSideSelfCheck(); } catch (_e) { return { ok: false, issues: ['自查抛错'] }; } })();
                if (!sc || sc.ok !== true) { this._archNote(note, '内核自查未通过（' + ((sc && sc.issues) || []).join('；') + '），拒绝投影。', true); return; }
                if (!p) { this._archNote(note, '投影失败（读不到数据源，未写任何状态）。', true); return; }
                try { if (view) view.innerHTML = this._otherSidePanel(p); } catch (_e) { /* 宿主节点不可用：不抛 */ }
                this._archNote(note,
                    p.state === 'ready'
                        ? '已摆出「' + name + '」手机上与你相关的那一屏（只读，未写任何状态）。'
                        : (p.reasonText || '无可投影内容。'),
                    p.state !== 'ready');
            });
        }
    }
}