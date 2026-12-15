/* ========================================================
 * search-view.js — 全局搜索面板 [v2.16.0]
 * --------------------------------------------------------
 * 一个输入框搜遍 29 个 App：微信会话/朋友圈/日记/短信/通话/织光机/
 *   音乐/世界脉搏/微博/记忆/阅读/成就/小红书/贴吧/通知/酒馆正文……
 * 结果按来源分区，命中片段高亮，点击跳转到来源 App。
 * ======================================================== */
'use strict';
/* [v3.66.0 · X2] 派发载荷走唯一一支笔（config/app-open-detail.js）。
 *   本件是**第一处**把靶心（ref）带进 `phone:openApp` 的派发点 ——
 *   不手写对象字面量，免得字段名与核心那支笔漂开。 */
import { snippetMatch } from './search-core.js';
import { buildOpenDetail } from '../../config/app-open-detail.js';
/* [v4.118.0 · R14-O9] 空态分形：搜索的「没搜到」与「来源读失败」分开标注。 */
import { FACE_ATTR } from '../../config/empty-face.js';
/* [v3.86.0 · 拓展计划 R-X2] 行面来源链读数：一行结果**从哪来、上游还在不在**。
 *   为什么接在这里：全局搜索能找到内容，但用户此前看不到这条命中的**来源关系**；
 *   查询与结论仍在内核（`pgRowFace` 四态互不同形），本件只拿回来排版 ——
 *   视图不自查图、不自己拼归因（本仓「视图纯渲染」纪律）。 */
function esc(s) {
    return String(s ?? '')
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/\u0022/g, '&quot;').replace(/'/g, '&#39;');
}

/** 把命中的片段切成前/中/后三段，中段加高亮（避免 innerHTML 注入，用转义 + 显式标记） */
function highlight(snippet, query) {
    const text = String(snippet || '');
    const q = String(query || '');
    const range = snippetMatch(text, q);
    if (!range) return esc(text);
    const [idx, end] = range;
    return esc(text.slice(0, idx))
        + '<mark class="gs-mark">' + esc(text.slice(idx, end)) + '</mark>'
        + esc(text.slice(end));
}

export class SearchView {
    /** @param {import('./search-app.js').SearchApp} app */
    constructor(app) {
        this.app = app;
        this._keyword = '';
        this._scope = '';       // '' = 全部来源
        this._result = null;
        /* [v4.110.0 · R13-X2] 模糊回忆折叠区：默认收起 —— 收起时一次都不算（算一次要扫既有索引）。 */
        this._vagueOpen = false;
        this._vague = null;
        this._vagueKw = '';
        /* [R28-EO6] 清历史之类的一句话回执，只在下一帧显示一次。 */
        this._bdMsg = '';
        /** [R29-DM1 接线] 恢复态读数：true = 查询词回来了但结果不在（要重跑一次）。 */
        this._needsRequery = false;
    }

    render() {
        const shell = this.app?.phoneShell;
        if (!shell?.setContent) return;
        /* [v4.15.0 · R4-O3] **先读快照再画**：快照里有上次离开时的
         *   页签(来源筛选)与查询词。画完再贴会先闪一下空面。
         *   ★ 同一会话内的重绘不重读(否则会把用户刚改的搜索词顶掉)。 */
        if (this._restored === null || this._restored === undefined) {
            let res = null;
            try { res = this.app.restoreState?.() || null; } catch (_e) { res = null; }
            this._restored = (res && res.ok === true) ? res : { ok: false, state: (res && res.state) || 'unreadable', snapshot: null };
            if (this._restored.ok === true) {
                const s = this._restored.snapshot;
                if (s.tab !== null) this._scope = s.tab;
                if (s.query !== null) this._keyword = s.query;
                /* 恢复的是**输入态**，结果不会跟着回来（本面无结果缓存）。判据在内核
                 *   needsRequery：只有「查询词还在、结果不在」才算需要重跑 ——
                 *   这一句就是「恢复了」与「被静默重置」的分辨点，不许省。 */
                try { this._needsRequery = this.app.restoredNeedsRequery(s); } catch (_e) { this._needsRequery = false; }
            }
        }
        // [v2.81.0] 面板重开 = 一次新检索：丢掉上一轮的结果快照。
        //   否则源头改了以后，重开面板仍按旧索引给旧结果（_paint 那条路保持不变，
        //   输入过程中照样复用同一份内存索引，不重扫全库）。
        this._result = null;
        /* [v3.17.0 R-O1] 面板重开 = 上一轮分片扫描的代际作废（`_scanning` 记账一并清）。 */
        this._scanning = null;
        const html = `
        <div class="gs-wrap">
            <div class="gs-topbar">
                <div class="gs-title">全局搜索</div>
                <div class="gs-sub">${esc(this.app.scopeSummary())}</div>
            </div>
            ${this._modeBtnHtml()}
            ${this._scanBarHtml()}
            <div class="gs-searchbar">
                <i class="fa-solid fa-magnifying-glass"></i>
                <input id="gs-input" class="gs-input" type="search" placeholder="搜索聊天、日记、短信、书信……"
                       value="${esc(this._keyword)}" autocomplete="off" />
                ${this._keyword ? '<button class="gs-clear" id="gs-clear" title="清空"><i class="fa-solid fa-xmark"></i></button>' : ''}
            </div>
            <div class="gs-scopes" id="gs-scopes">${this._scopeChips()}</div>
            ${this._needsRequery ? '<div class="gs-sub" id="gs-requery-hint">已恢复上次的查询词，但结果不会跟着回来 —— 按回车重跑一次。</div>' : ''}
            ${this._spotlightHtml()}
            ${this._scopeBoard()}
            <div class="gs-results" id="gs-results">${this._resultsHtml()}</div>
        </div>`;
        shell.setContent(this.app.css() + html, 'search-main');
        this._bind();
        if (this.app._fullMode === true && this._keyword && !this._scanning) {
            /* [v3.17.0 R-O1] 全历史档：面板一打开就自动起一轮扫描（快速档仍是「输入才查」，一字不改）。
             *   为什么要 try 住：下面这行会踢出分片扫描并注册 promise，它要是抛了，
             *   用户拿到的是「点了没反应」的面板 —— 比明确报错更难查。 */
            try { this._paint(); } catch (e) { this._paintError(e); }
        }
    }

    _scopeChips() {
        const sources = this.app.engine.listSources();
        const chip = (id, label, icon) => {
            const on = this._scope === id ? ' gs-chip-on' : '';
            return `<button class="gs-chip${on}" data-scope="${esc(id)}">${esc(icon)} ${esc(label)}</button>`;
        };
        return chip('', '全部', '🔎') + sources.map(s => chip(s.id, s.label, s.icon)).join('');
    }
    /**
     * [v4.99.5 · R11-X5] 全局检索面读数条（域覆盖 + 快捷意图）。
     * 【为什么这一块必须存在】Spotlight 内核的四域清单与意图语法此前**一次都没露过面**；
     *   用户看不到「哪几域接上了」，就只能把「这一域没数据」当成「搜不到」。
     * 【三态不许同形（计划原文点名）】
     *   · 内核没接上   → 整条变成一句「没接上」+ 明写「不是没有结果」；
     *   · 某域取不到   → 该域单列「数据源没取到（不是没有内容）」；
     *   · 某域取到但空 → 该域单列「暂无数据」。
     * 视图**只排版**：读数是 `app.spotlightFace(kw)` 算的（唯一入口），本件不自己数一遍。
     */
    /* ---------------- [R28-EO6] 六档命中范围 + 搜索历史 ----------------
     * 六档的**判定**全在 App 出口（scopeApps / scopeContacts / scopeMessages /
     *   scopeFiles / scopeHistory / scopeJump），视图只排版 —— 不在这里重数一遍命中。
     * 历史点一下 = 把那个词填回搜索框并重跑（不是只改显示）。
     */
    _scopeBoard() {
        const app = this.app;
        if (!app || typeof app.scopeApps !== 'function') return '';
        const kw = this._keyword || '';
        const a = app.scopeApps(kw);
        const c = app.scopeContacts(kw);
        const m = app.scopeMessages(kw);
        const f = (typeof app.scopeFiles === 'function') ? app.scopeFiles(kw) : null;
        const h = (typeof app.scopeHistory === 'function') ? app.scopeHistory() : null;
        const j = (typeof app.scopeJump === 'function') ? app.scopeJump(kw) : null;
        const line = (tag, label, x, extra) => `<div class="gs-bd-line" data-bd="${esc(tag)}">${esc(label)}：${esc(String((x && x.line) || '未接'))}${extra ? `<span class="gs-bd-sub">${esc(String(extra))}</span>` : ''}</div>`;
        const items = (h && Array.isArray(h.items)) ? h.items : [];
        const histHtml = items.length
            ? `<div class="gs-bd-hist">${items.map((q) => `<button class="gs-bd-hitem" data-hist="${esc(String(q))}">${esc(String(q))}</button>`).join('')}<button class="gs-bd-hclear" data-hist-clear="1">清空记录</button></div>`
            : '';
        const msg = this._bdMsg ? `<div class="gs-bd-msg">${esc(this._bdMsg)}</div>` : '';
        return `<div class="gs-board" data-board="1">
            <div class="gs-bd-head">命中范围（这轮结果分到哪几档）</div>
            ${line('apps', '应用', a)}
            ${line('contacts', '联系人', c)}
            ${line('messages', '消息', m, m && m.limitNote)}
            ${line('files', '文件', f)}
            ${line('history', '历史', h)}
            ${histHtml}
            ${line('jump', '跳转', j)}
            ${msg}
        </div>`;
    }
    _spotlightHtml() {
        let face = null;
        try { face = this.app.spotlightFace?.(this._keyword) || null; } catch (_e) { face = null; }
        if (!face) return '';
        if (face.ok !== true) {
            return `<div class="gs-spot gs-spot-off" id="gs-spot">
                <div class="gs-spot-line">${esc(String(face.line || '全局检索没接上'))}</div>
                <div class="gs-spot-sub">这一条不是「没有结果」，是检索面没接上。</div>
            </div>`;
        }
        const domains = Array.isArray(face.domains) ? face.domains : [];
        const chips = domains.map(d => {
            const cls = d.state === 'ready' ? 'gs-dom-on' : (d.state === 'missing' ? 'gs-dom-miss' : 'gs-dom-empty');
            const tag = d.state === 'ready' ? (String(d.count) + ' 条') : (d.state === 'missing' ? '没取到' : '暂无');
            return `<span class="gs-dom ${cls}" title="${esc(String(d.label))}">${esc(String(d.icon || ''))} ${esc(String(d.label))}<b class="gs-dom-n">${esc(tag)}</b></span>`;
        }).join('');
        const notes = (Array.isArray(face.notes) ? face.notes : []).map(n =>
            `<div class="gs-spot-note${n.kind === 'missing' ? ' gs-spot-miss' : ''}">${esc(String(n.line || ''))}</div>`).join('');
        const intent = face.intentAction
            ? `<div class="gs-intent" id="gs-intent" data-app="${esc(String(face.intentAction.appId || ''))}"${face.intentAction.tab ? ` data-tab="${esc(String(face.intentAction.tab))}"` : ''}>
                    <span class="gs-intent-k">快捷指令</span>
                    <span class="gs-intent-v">${esc(String(face.intentAction.type || ''))}${face.intentAction.target ? ' → ' + esc(String(face.intentAction.target)) : ''}${face.intentAction.amount !== null && face.intentAction.amount !== undefined ? ' · ' + esc(String(face.intentAction.amount)) : ''}</span>
                    <span class="gs-jump">去办 ›</span>
               </div>`
            : '';
        return `<div class="gs-spot" id="gs-spot">
            <div class="gs-spot-line">${esc(String(face.line || ''))}</div>
            <div class="gs-spot-doms">${chips}</div>
            ${notes}
            ${intent}
        </div>`;
    }

    /**
     * [v4.110.0 · R13-X2] 模糊回忆折叠区：给「大概那阵子」这类问法一个入口。
     *
     * 【为什么是折叠区而不是第二套搜索】计划原文要求「只在既有搜索结果**之上追加**一栏，
     *   不改原搜索路径」—— 折叠着的时候一个字符都不多，展开才去算。
     * 【为什么每条都要摆出「为什么命中」】模糊检索天生容易「看上去像」，玩家只能靠原因
     *   判断这是不是他要找的那一天。内核已保证 `why` 非空（`auditRecall` 守着），
     *   本件只把它排版成人话，**不自己编一句理由**。
     * 【三态不许同形】内核没听懂 / 自检没过 / 算崩了 —— 三种都 `ok:false`，
     *   但说的不是同一句话：分别是「没抽出能找的条件」「没敢给结果」「算崩了」。
     */
    _vagueHtml() {
        const kw = this._keyword.trim();
        if (!kw) return '';
        const open = this._vagueOpen === true;
        const head = `<div class="gs-vague">
            <button class="gs-vague-toggle${open ? ' gs-vague-on' : ''}" id="gs-vague-toggle">
                🧠 模糊回忆（「上次那阵子」也能找）${open ? ' ▴' : ' ▾'}
            </button>`;
        if (!open) return head + '</div>';
        let res = this._vague;
        if (!res || this._vagueKw !== kw) {
            try { res = this.app.vagueRecall?.(kw) || null; } catch (e) {
                res = { ok: false, rows: [], total: 0, scanned: 0, gaps: [{ kind: 'threw', why: String((e && e.message) || e) }], line: '算崩了', readError: '' };
            }
            this._vague = res;
            this._vagueKw = kw;
        }
        if (!res) return head + '</div>';
        const gaps = Array.isArray(res.gaps) ? res.gaps : [];
        const gapHtml = gaps.length
            ? `<div class="gs-vague-gap">${gaps.map((g) => esc(String((g && g.why) || ''))).join('；')}</div>` : '';
        const errHtml = res.readError
            ? `<div class="gs-vague-gap">索引这轮读不出来（${esc(String(res.readError))}）—— 这不等于没有这段</div>` : '';
        if (res.ok !== true) {
            return head
                + `<div class="gs-vague-none">${esc(String(res.line || '没听懂这句'))}</div>`
                + errHtml + gapHtml + '</div>';
        }
        if (!res.total) {
            return head
                + `<div class="gs-vague-line">${esc(String(res.line || ''))}</div>`
                + `<div class="gs-vague-none">按这几个条件一条都对不上 —— 但这是「我说的条件不对」，不是「手机里没有」。</div>`
                + errHtml + gapHtml + '</div>';
        }
        const rows = res.rows.map((it) => {
            const row = (it && it.row) || {};
            const why = Array.isArray(it && it.why) ? it.why : [];
            const whyHtml = why.map((w) => `<span class="gs-vague-why">${esc(String((w && w.text) || ''))}</span>`).join('');
            const ref = (row && row.meta && row.meta.ref && row.meta.ref.id) ? row.meta.ref : null;
            const refAttr = ref ? ` data-vref="${esc(JSON.stringify({ appId: ref.appId, kind: ref.kind, id: ref.id }))}"` : '';
            return `<div class="gs-vague-row${row.appId ? ' gs-jumpable' : ''}" data-app="${esc(row.appId || '')}"${refAttr}>
                <div class="gs-vague-title">${esc(String(row.title || '（没有标题）'))}</div>
                <div class="gs-vague-meta">${esc(String(row.sourceLabel || row.sourceId || ''))}</div>
                <div class="gs-vague-whys">${whyHtml}</div>
            </div>`;
        }).join('');
        return head
            + `<div class="gs-vague-line">${esc(String(res.line || ''))}</div>`
            + (res.total > res.rows.length ? `<div class="gs-vague-gap">只摆前 ${res.rows.length} 条（共 ${res.total} 条）</div>` : '')
            + rows + errHtml + gapHtml + '</div>';
    }

    /**
     * [v3.17.0 R-O1] 结果区。
     *   快速档仍走同步 `query`（与旧行为一字不差）；全历史档交给 `app.search()` 起分片扫描，
     *   本方法先返回一份占位。
     * 为什么不让结果区自己 await：`innerHTML` 是同步赋值，`async` 要等下一个微任务 ——
     *   扫描回来前面板得先有字，不能空着。
     */
    _resultsHtml() {
        const kw = this._keyword.trim();
        if (!kw) return this._hint();
        /* [v4.110.0 · R13-X2] 模糊回忆折叠区**追加在结果之上**，不改原路径：
         *   折叠着时它只占一行按钮，展开才去算（算一次要扫既有索引）。 */
        const vague = this._vagueHtml();
        const full = this.app._fullMode === true;
        if (!this._result) {
            if (full) return vague + this._openScan(kw);
            const out = this.app.search(kw);
            this._result = (out && out.result) ? out.result : null;
        }
        const r = this._result;
        if (!r) return vague + this._scanPlaceholderHtml(kw);
        const scope = r.scope || {};
        const note = this._scopeNote(scope);
        if (!r.results || !r.results.length) {
            return vague + `<div class="gs-empty" ${FACE_ATTR}="no-data" data-face="empty"><div class="gs-empty-icon">🫥</div>
                <div class="gs-empty-title">没有找到「${esc(kw)}」</div>
                <div class="gs-empty-sub">已检索 ${esc(String(r.scanned))} 条记录（${this.app.engine.listSources().length} 个来源）${esc(note)}</div>
                ${this._scopeWarn(scope)}</div>`;
        }
        const head = `<div class="gs-count">共 ${r.total} 条结果${r.total > r.results.length ? `（显示前 ${r.results.length} 条）` : ''} · 已检索 ${r.scanned} 条记录${esc(note)}</div>`;
        const groups = r.groups.map(g => `
            <div class="gs-group">
                <div class="gs-group-head">${esc(g.icon)} ${esc(g.label)}<span class="gs-group-num">${g.items.length}</span></div>
                ${g.items.map(it => this._row(it, kw)).join('')}
            </div>`).join('');
        const errs = (r.errors && r.errors.length)
            ? `<div class="gs-err" ${FACE_ATTR}="read-failed" data-face="absent">${r.errors.length} 个来源读取失败：${esc(r.errors.map(e => e.sourceId).join('、'))}</div>`
            : '';
        return vague + head + this._facetNote(r.facets) + this._scopeWarn(scope) + groups + errs;
    }

    /**
     * [v3.97.0 · R3-O4] 受控筛选读数行：让用户看见**引擎从问句里抽出了什么条件**、
     *   以及**筛掉了多少、为什么**（内核判定，本件只排版 —— 视图不自算条件是本仓纪律）。
     *
     * 【为什么必须显示】R3-O4 验收原文要求「与既有搜索比较找到目标所需操作数」——
     *   若条件抽取结果不可见，用户只能猜「为什么这几条被筛掉了」，等于换了个黑箱。
     * 【为什么 `gaps` 要分开说】「认不出人名 ⇒ 不按人名筛」与「按人名筛了」是两件事：
     *   前者必须明说，否则用户会以为「这人确实没谈过」。
     */
    _facetNote(facets) {
        const f = (facets && typeof facets === 'object') ? facets : null;
        if (!f) return '';
        const gaps = Array.isArray(f.gaps) ? f.gaps : [];
        const c = f.conditions;
        const gapHtml = gaps.length
            ? `<div class="gs-prov gs-prov-warn">${gaps.map(g => esc(String((g && g.why) || (g && g.kind) || ''))).join('；')}</div>`
            : '';
        if (!c) {
            /* 没抽出条件 = 没听懂 ⇒ 原样返回未筛结果，并如实说「这次没按条件筛」。 */
            return `<div class="gs-prov">条件：<b>没抽出可用条件</b>（按原关键词检索，**未做筛选**）</div>` + gapHtml;
        }
        const bits = [];
        if (c.keyword) bits.push('关键词「' + esc(c.keyword) + '」（词序容错）');
        if (c.person) bits.push('人物「' + esc(c.person) + '」');
        /* [v4.32.0 · R5-O5] 上界**闭开**时如实显示成「起 ~ 止（不含止）」：
         *   相对词（昨天/上周）给的是闭开区间，显示成闭区间会让用户以为今天也算在内 ——
         *   而本版正是为了修掉「昨天把今天算进来」这件事。显式 ISO 区间仍是闭区间。 */
        if (c.from || c.to) {
            const span = esc(String(c.from || '')) + ' ~ ' + esc(String(c.to || ''));
            bits.push(c.toExcl ? '时间 ' + span + '（不含 ' + esc(String(c.toExcl)) + '）' : '时间 ' + span);
        }
        if (Array.isArray(c.kinds) && c.kinds.length) bits.push('类型 ' + esc(c.kinds.join('/')));
        const n = Number(f.kept) || 0;
        const d = Number(f.dropped) || 0;
        const why = (f.byReason && Object.keys(f.byReason).length)
            ? '（其中 ' + Object.entries(f.byReason).map(([k, v]) => esc(k + ' 不符 ' + v + ' 条')).join('；') + '）'
            : '';
        return `<div class="gs-prov">条件：${bits.join(' · ')} · 保留 ${n} 条${d ? '，筛掉 ' + d + ' 条' + why : ''}</div>` + gapHtml;
    }
    /** 模式按钮：快速档报出真实上限（从内核读，不把 600 抄成第二份真相） */
    _modeBtnHtml() {
        const on = this.app._fullMode === true;
        const unsupported = typeof this.app?.engine?.searchAll !== 'function';
        const label = on ? '🌐 全历史' : `⚡ 快速（前 ${this._quickLimit()} 条/源）`;
        return `<div class="gs-modebar">
                <button class="gs-mode${on ? ' gs-mode-on' : ''}" id="gs-mode" title="切换检索范围">${esc(label)}</button>
                ${unsupported ? '<span class="gs-engine-unsupported">内核不支持全历史</span>' : ''}
            </div>`;
    }
    _scanBarHtml() {
        return `<div class="gs-scanbar" id="gs-scanbar">
                <div class="gs-scan-text" id="gs-scan-text">全历史扫描待命</div>
                <button class="gs-scan-cancel" id="gs-cancel" title="停止本轮扫描">取消</button>
            </div>`;
    }
    /** 快速档每源上限（读内核常量；读不到才退回 600） */
    _quickLimit() {
        const n = Number(this.app?.engine?.MAX_SCAN_PER_SOURCE);
        return Number.isFinite(n) && n > 0 ? n : 600;
    }
    /**
     * 覆盖度短注：让「已检索 N 条」后面跟上「什么范围、还有没有没扫到的」。
     * 这是「不能把没扫到显示成没命中」的**出口**。
     */
    _scopeNote(scope) {
        if (!scope || typeof scope !== 'object') return '';
        if (scope.mode === 'full') {
            if (scope.complete === false && Number(scope.pending) > 0) return ` · 全历史扫描中（还剩 ${scope.pending} 条未扫）`;
            return scope.complete === false ? ' · 全历史（未完成）' : ' · 全历史（已扫完）';
        }
        const t = Array.isArray(scope.truncatedSources) ? scope.truncatedSources.length : 0;
        return t ? ` · 快速档（${t} 个来源有更多未索引）` : ' · 快速档';
    }
    /** 覆盖度告警：截断 / 未完成 / 超长正文各说一句，不合并成一句含糊话 */
    _scopeWarn(scope) {
        if (!scope || typeof scope !== 'object') return '';
        const parts = [];
        if (Array.isArray(scope.truncatedSources) && scope.truncatedSources.length) {
            parts.push(scope.mode === 'full'
                ? `${scope.truncatedSources.length} 个来源仍超出全历史上限`
                : `${scope.truncatedSources.length} 个来源只索引了前 ${this._quickLimit()} 条，切「全历史」可继续`);
        }
        if (Array.isArray(scope.bodyTruncatedSources) && scope.bodyTruncatedSources.length) {
            parts.push(`${scope.bodyTruncatedSources.length} 个来源有超长正文（单条仅检索前 4000 字）`);
        }
        if (scope.mode === 'full' && scope.complete === false && Number(scope.pending) > 0) {
            parts.push(`扫描未完成（还剩 ${scope.pending} 条）`);
        }
        return parts.length ? `<div class="gs-group-rest">⚠️ ${parts.map(p => esc(p)).join('；')}</div>` : '';
    }
    _scanPlaceholderHtml(kw) {
        return `<div class="gs-empty" ${FACE_ATTR}="not-ready" data-face="absent"><div class="gs-empty-icon">⏳</div>
            <div class="gs-empty-title">正在检索「${esc(kw)}」</div>
            <div class="gs-empty-sub">全历史扫描中……</div></div>`;
    }
    /**
     * 全历史档起一轮分片扫描，并把落地口挂到 promise 上。
     * @returns {string} 本次的占位 HTML（真结果由 `renderResults` 换上）
     */
    _openScan(kw) {
        this._scanning = null;
        let out = null;
        try {
            out = this.app.search(kw, { onProgress: (p) => this._progress(p) });
        } catch (_e) {
            return this._fallbackHtml(kw);
        }
        if (!out || !out.promise) {
            if (out && out.result) { this._result = out.result; return this._resultsHtml(); }
            return this._fallbackHtml(kw);
        }
        const gen = out.gen;
        this._scanning = { gen: gen, kw: kw };
        out.promise.then(
            (r) => this.renderResults(gen, r, kw),
            (err) => this.renderResults(gen, {
                cancelled: false, results: [], groups: [], total: 0, scanned: 0,
                errors: [{ sourceId: 'engine', error: String((err && err.message) || err) }]
            }, kw)
        );
        return this._scanPlaceholderHtml(kw);
    }
    /**
     * 内核没有分片入口（`searchAll`）时的**诚实降级**：改用同步全历史 `query`。
     *   绝不退回「只搜前 600 条还不说」—— 那正是本版要消灭的形态。
     *   判据不问源码文本，只问行为（本仓测试用真源码破坏删掉 `searchAll` 来证这条分支活着）。
     */
    _fallbackHtml(kw) {
        try {
            const r = this.app.engine.query(kw, { full: true, sourceIds: this._scope ? [this._scope] : [] });
            this._result = r;
            return this._resultsHtml();
        } catch (e) {
            return `<div class="gs-err">检索失败：${esc(String((e && e.message) || e))}</div>`;
        }
    }
    /** 分片进度：只改进度条文字，不重绘结果区（重绘会打断用户正在看的列表） */

    /* ================= [v4.15.0 · R4-O3] 状态捕获 ================= */
    /**
     * 捕获一次四格。**节流 400ms**:输入过程里每敲一个字写一次盘
     *   会把本机存储当成高频落盘器用。节流丢的是**最后 400ms**的输入,
     *   而那一段会在下一次点击/关闭时补上 —— 代价是「滞后几百毫秒」,
     *   而不节流的代价是「每一个字都要等一次同步写」。
     *   ★ 不使用 setTimeout:view 不持定时器(reg lifecycle 会判定未登记的定时器)。
     *   改用「上次写的时刻」做时间闸门 —— 同样能控住频率,且无定时器。
     */
    _capture() {
        const now = Date.now();
        if (this._lastCaptureAt && now - this._lastCaptureAt < 400) return false;
        this._lastCaptureAt = now;
        let r = null;
        try {
            r = this.app.captureState?.({
                tab: this._scope, query: this._keyword, anchor: '', scroll: 0
            }) || null;
        } catch (_e) { r = null; }
        return !!(r && r.ok === true);
    }
    _progress(p) {
        const root = this.app.phoneShell?.screen;
        const bar = root?.querySelector('#gs-scanbar');
        const txt = root?.querySelector('#gs-scan-text');
        if (!bar || !txt) return;
        bar.classList.add('gs-scan-on');
        const total = Number(p && p.total) || 0;
        const done = Number(p && p.processed) || 0;
        const pct = total ? Math.round(done * 100 / total) : 0;
        txt.textContent = `全历史扫描 ${done}/${total}（${pct}%）`;
    }
    /**
     * 分片扫描的落地口。**代际不符即整份丢弃**：
     *   用户已改关键词 / 点了取消 / 切了来源 / 重开面板时，旧扫描一旦写回面板
     *   就是「不报错、只错结果」—— 本仓最贵的那类缺陷。
     */
    renderResults(gen, r, kw) {
        const s = this._scanning;
        if (!s || s.gen !== gen) return;
        if (this._keyword.trim() !== String(kw || '')) return;
        this._scanning = null;
        const root = this.app.phoneShell?.screen;
        const bar = root?.querySelector('#gs-scanbar');
        if (bar) bar.classList.remove('gs-scan-on');
        if (r && r.cancelled === true) {
            /* 半份结果比空结果更糟：取消后**不给任何结果**，并说清为什么。 */
            this._result = null;
            const box0 = root?.querySelector('#gs-results');
            if (box0) {
                box0.innerHTML = `<div class="gs-empty"><div class="gs-empty-icon">⏹️</div>
                    <div class="gs-empty-title">已取消「${esc(kw)}」的全历史扫描</div>
                    <div class="gs-empty-sub">这里不给任何结果 —— 半份结果比空结果更容易被当成「只有这些」。</div></div>`;
            }
            return;
        }
        this._result = r;
        const box = root?.querySelector('#gs-results');
        if (box) box.innerHTML = this._resultsHtml();
        this._bindItems();
    }
    /** 
     * 代际作废的安全包装：App 尚未装好 `newQueryToken` 时不得把输入打断。
     */
    _qtoken() {
        try { this.app.newQueryToken(); } catch (_e) { /* 忽略 */ }
    }
    /** 渲染/检索抛出时的兜底：把错摆到面板上，不吞 */
    _paintError(e) {
        const root = this.app.phoneShell?.screen;
        const box = root?.querySelector('#gs-results');
        if (box) box.innerHTML = `<div class="gs-err">搜索面板渲染失败：${esc(String((e && e.message) || e))}</div>`;
    }
    _row(it, kw) {
        const jumpable = !!it.appId;
        const time = this._timeText(it.ts);
        /* [v3.66.0 · X2] 靶心：引擎早在条目上写了 `meta`（含 `ref`），但此前视图
         *   **一个字都不读**，打开只发 `{ appId }` —— 用户点进去落在 App 首屏，
         *   还得自己再翻一遍。这里把 ref 挂到行上（`data-ref`，JSON 串），
         *   点子时随载荷一起派发；同时把「能定位到哪一条」在行上明写出来，
         *   免得用户以为「打开 ›」只是开 App。 */
        const ref = (it && it.meta && it.meta.ref && it.meta.ref.id) ? it.meta.ref : null;
        const refAttr = ref ? ` data-ref="${esc(JSON.stringify({ appId: ref.appId, kind: ref.kind, id: ref.id }))}"` : '';
        /* [v3.86.0 · X2] 来源链读数行：只在**图上有这一条**时才加一行，没图就不说话
         *   （图没跑 ≠ 没有来源 —— 那种情况下缀一句「暂无来源关系」就是造谣）。 */
        const prov = this._provRowHtml(ref);
        return `<div class="gs-item${jumpable ? ' gs-jumpable' : ''}" data-app="${esc(it.appId || '')}"${refAttr}>
            <div class="gs-item-icon">${esc(it.icon || '📄')}</div>
            <div class="gs-item-body">
                <div class="gs-item-title">${highlight(it.title, kw)}</div>
                ${it.snippet ? `<div class="gs-item-snippet">${highlight(it.snippet, kw)}</div>` : ''}
                <div class="gs-item-meta">${esc(it.sourceLabel)}${time ? ' · ' + esc(time) : ''}${jumpable ? ' · <span class="gs-jump">' + (ref ? '打开到这一条 ›' : '打开 ›') + '</span>' : ''}</div>
                ${prov}
            </div>
        </div>`;
    }

    /**
     * [v3.86.0 · 拓展计划 R-X2] 一行的**来源链读数**（内核判定，本件只排版）。
     *   四态各有各的形，绝不塌成一格：
     *     · `no-graph` —— 这一轮还没取到图：**不说话**（既不夸「有来源」，也不冤「没来源」）；
     *     · `no-key` / `not-in-graph` —— 这条没被图覆盖：套一句「未纳入本次来源图」；
     *     · `blocked` —— 被隔离（跨段 / 不可见）：只报原因，**内容一个字不带**；
     *     · 命中 —— 报状态 / 能否长期定位 / 上游链；上游断了还要把**替代定位**摆出来。
     */
    _provRowHtml(ref) {
        let face = null;
        try {
            /* 宿主挂载点与全仓其余读数点同源（`window.VirtualPhone`）—— 视图不自建实例，
             *   新建的那个会看见另一份图（本仓「读数必须来自真源」同族纪律）。 */
            const vp = (typeof window !== 'undefined') ? window.VirtualPhone : null;
            face = vp?.provenanceRowFace?.(ref);
        } catch (_e) { return ''; }
        if (!face || face.why === 'no-graph') return '';
        if (face.found !== true) {
            const note = face.why === 'blocked' ? ('被隔离（' + String(face.blockReason || '') + '），不给来源读数')
                : '未纳入本次来源图';
            return '<div class="gs-prov gs-prov-warn">来源链：' + esc(note) + '</div>';
        }
        let text = '来源链：' + String(face.line || '');
        const chain = face.chain;
        if (chain && chain.ok === true && Array.isArray(chain.rows) && chain.rows.length) {
            text += ' · 上游 ' + String(chain.rows.length) + ' 跳';
        }
        const jump = face.jump || {};
        const alt = (jump.ok !== true && jump.alt) ? ('｜替代定位：' + String(jump.alt)) : '';
        return '<div class="gs-prov">' + esc(text + alt) + '</div>';
    }

    _hint() {
        const sources = this.app.engine.listSources();
        return `<div class="gs-hint">
            <div class="gs-hint-title">搜遍整台小手机</div>
            <div class="gs-hint-sub">${sources.length} 个来源已接入：</div>
            <div class="gs-hint-chips">${sources.map(s => `<span class="gs-hint-chip">${esc(s.icon)} ${esc(s.label)}</span>`).join('')}</div>
            <div class="gs-hint-tip">输入关键词即可跨 App 检索，命中片段会高亮，点结果直接跳回原 App。</div>
        </div>`;
    }

    _timeText(ts) {
        const t = Number(ts) || 0;
        if (!t) return '';
        const d = new Date(t), now = new Date();
        const pad = (n) => String(n).padStart(2, '0');
        const same = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
        const hm = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
        if (same(d, now)) return hm;
        const y = new Date(now.getTime() - 86400000);
        if (same(d, y)) return '昨天';
        return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`;
    }

    // ---------------- 交互 ----------------

    _bind() {
        const root = this.app.phoneShell?.screen;
        if (!root) return;
        const input = root.querySelector('#gs-input');
        input?.addEventListener('input', (e) => {
            this._keyword = String(e.target?.value || '');
            this._result = null;
            /* [v3.17.0 R-O1] 键入即作废上一轮全历史扫描的代际：上一轮可能还在分片跑，
             *   不作废它就会把**旧词**的命中写回面板（不报错、只错结果）。 */
            this._qtoken();
            /* [v18 · 业务引擎接入] 拼音直达路由：用户敲的是拼音（如 "wx"、"an'an"）时，
             *   global-pinyin-search-deeplink-router 能直接给出「该跳到哪个 App」，
             *   不必等中文命中。此前该引擎全仓零消费。
             *   它只做**补充提示**：路由命中不覆盖普通搜索结果，输错也绝不阻断搜索。 */
            try {
                const dh = window.VirtualPhone?._domainHandle;
                if (dh && typeof dh.onGlobalSearch === 'function') {
                    const route = dh.onGlobalSearch(this._keyword, this._deeplinkIndex?.() || []);
                    this._pinyinRoute = route || null;
                }
            } catch (_e2) { this._pinyinRoute = null; }
            this._paint();
            /* [v4.15.0 · R4-O3] 输入后捕获一次(节流:不能每敲一个字写一次盘)。 */
            this._capture();
            // 清空按钮随输入显现/消失
            const bar = root.querySelector('.gs-searchbar');
            const has = !!this._keyword;
            const clearBtn = root.querySelector('#gs-clear');
            if (has && !clearBtn && bar) {
                const b = document.createElement('button');
                b.className = 'gs-clear';
                b.id = 'gs-clear';
                b.title = '清空';
                b.innerHTML = '<i class="fa-solid fa-xmark"></i>';
                b.addEventListener('click', () => { this._qtoken(); this._keyword = ''; this._result = null; this.render(); });
                bar.appendChild(b);
            } else if (!has && clearBtn) {
                clearBtn.remove();
            }
        });
        root.querySelector('#gs-clear')?.addEventListener('click', () => {
            this._qtoken();
            this._keyword = '';
            this._result = null;
            this.render();
        });
        /* [R28-EO6] 历史 chips 点一下 = 填回搜索框并重跑；清空走 App 出口。 */
        root.querySelectorAll('[data-hist]').forEach((b) => {
            b.addEventListener('click', (e) => {
                e.stopPropagation();
                const q = String(b.getAttribute('data-hist') || '');
                if (!q) return;
                this._keyword = q;
                this._bdMsg = '';
                this.render();
                try { this._paint(); } catch (_err) { this._paintError(_err); }
            });
        });
        root.querySelectorAll('[data-hist-clear]').forEach((b) => {
            b.addEventListener('click', (e) => {
                e.stopPropagation();
                let line = '';
                try {
                    const r = this.app.clearScopeHistory();
                    line = String((r && r.line) || '');
                } catch (_err) { line = '清历史没走通（按未清显示）'; }
                this._bdMsg = line;
                this.render();
            });
        });
        root.querySelectorAll('.gs-chip').forEach(btn => {
            btn.addEventListener('click', () => {
                this._qtoken();
                this._scope = String(btn.dataset.scope || '');
                this._result = null;
                this._capture();
                this.render();
            });
        });
        /* [v3.17.0 R-O1] 快速 / 全历史切换：切换即作废旧索引与旧扫描（走 App 的 invalidateAll）。 */
        root.querySelector('#gs-mode')?.addEventListener('click', () => {
            try { this.app.toggleFullMode(); } catch (_e) { /* 忽略 */ }
            this._result = null;
            this._scanning = null;
            this.render();
        });
        /* 取消 = 换代际（正在跑的那一片会自己停）+ **不给任何结果**。
         *   为什么还要在视图这侧清一遍：promise 已挂上，视图若不先清，
         *   `renderResults` 会按旧代际把 `_result` 写回来。 */
        root.querySelector('#gs-cancel')?.addEventListener('click', () => {
            const kw = this._keyword.trim();
            this._qtoken();
            this._scanning = null;
            this._result = null;
            const bar = root.querySelector('#gs-scanbar');
            if (bar) bar.classList.remove('gs-scan-on');
            const box = root.querySelector('#gs-results');
            if (box) {
                box.innerHTML = kw
                    ? `<div class="gs-empty"><div class="gs-empty-icon">⏹️</div><div class="gs-empty-title">已取消「${esc(kw)}」的全历史扫描</div><div class="gs-empty-sub">改关键词或切回快速档可重新开始。</div></div>`
                    : this._hint();
            }
        });
        this._bindItems();
        // 自动聚焦（移动端避免键盘弹出打断，仅在已输入时恢复焦点）
        if (this._keyword) {
            try { input?.focus?.(); } catch (_e) { /* 忽略 */ }
        }
    }

    /** 仅重绘结果区（保持输入框焦点与光标） */
    _paint() {
        const root = this.app.phoneShell?.screen;
        let html = '';
        try {
            html = this._resultsHtml();
        } catch (e) {
            this._paintError(e);
            return;
        }
        const box = root?.querySelector('#gs-results');
        if (box) box.innerHTML = html;
        const scopes = root?.querySelector('#gs-scopes');
        if (scopes) scopes.innerHTML = this._scopeChips();
        this._bindItems();
    }
    _bindItems() {
        const root = this.app.phoneShell?.screen;
        if (!root) return;
        root.querySelectorAll('.gs-item.gs-jumpable').forEach(item => {
            item.addEventListener('click', () => {
                const appId = String(item.dataset.app || '');
                if (!appId) return;
                /* [v3.66.0 · X2] 派发带靶心：`data-ref` 有就把归一后的 ref 一并投出去。
                 *   解析失败**不静默吞** —— 退化成只开 App，并把原因写到 console
                 *   （坏了要有人知道；此处不弹 UI，免得搜一下就一串红）。 */
                let ref = null;
                const rawRef = item.dataset.ref;
                if (rawRef) {
                    try { ref = JSON.parse(rawRef); }
                    catch (_e) { console.warn('⚠️ 搜索结果的靶心解析失败，退化为只打开 App：', rawRef); }
                }
                try {
                    window.dispatchEvent(new CustomEvent('phone:openApp', { detail: buildOpenDetail(appId, null, ref) }));
                } catch (_e) { /* 忽略 */ }
            });
        });
        /* [v4.99.5 · R11-X5] 快捷指令行：点它把用户送到那条意图指向的 App（带页签）。
         *   ★ 只派发**打开**，不替用户执行意图里那笔转账 / 那条消息 ——
         *     「解析出意图」与「代用户完成」是两件事，后者要用户自己点确认
         *     （X2 的撤销面与 X5 的意图面都不许替用户拍板）。 */
        root.querySelector('#gs-intent')?.addEventListener('click', (ev) => {
            const el = ev.currentTarget;
            const appId = String(el?.dataset?.app || '');
            if (!appId) return;
            const tab = String(el?.dataset?.tab || '');
            try {
                window.dispatchEvent(new CustomEvent('phone:openApp', { detail: buildOpenDetail(appId, tab || null, null) }));
            } catch (_e) { /* 忽略 */ }
        });
        /* [v4.110.0 · R13-X2] 模糊回忆折叠区的两处交互：
         *   ① 展开/收起 —— 展开即去算一次（算力只在用户主动要时才花）；
         *   ② 点一条结果 —— 与主结果行**同一条派发路**（`phone:openApp` + 靶心），
         *      不另开一条「模糊结果专用」的打开方式（那会变成第二份派发口径）。 */
        root.querySelector('#gs-vague-toggle')?.addEventListener('click', () => {
            this._vagueOpen = this._vagueOpen !== true;
            this._vague = null;
            this._vagueKw = '';
            this._paint();
        });
        root.querySelectorAll('.gs-vague-row.gs-jumpable').forEach(item => {
            item.addEventListener('click', () => {
                const appId = String(item.dataset.app || '');
                if (!appId) return;
                let ref = null;
                const rawRef = item.dataset.vref;
                if (rawRef) {
                    try { ref = JSON.parse(rawRef); }
                    catch (_e) { console.warn('⚠️ 模糊回忆的靶心解析失败，退化为只打开 App：', rawRef); }
                }
                try {
                    window.dispatchEvent(new CustomEvent('phone:openApp', { detail: buildOpenDetail(appId, null, ref) }));
                } catch (_e) { /* 忽略 */ }
            });
        });
    }
}

export default SearchView;
