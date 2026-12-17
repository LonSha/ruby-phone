/* ========================================================
 * recall-view.js — [v3.38.0] 记忆宫殿 · 召回治理台 视图层
 * 照抄 soundkit / pixiv / lofter 规格：`_buildHTML()` 拼串 → `innerHTML`
 * → `_bindEvents()`。只在 render / refresh 里读 App 现算值，**不缓存投影**。
 *
 * 四条视图纪律：
 *  ① **六态必须分开画**：可用 / 没配 / 已关 / 索引陈旧 / 降级中 / 上次失败
 *     六种处境的文案与配色各不相同。源把这六种塔成「不可用」一种观感 ——
 *     于是用户永远分不出该去配置、该去开开关、还是该去重建索引。
 *  ② **真源表不许手写键**：四路名、状态名、房间名、跳过因、上限
 *     全部来自 `app.catalogs()`（数据层真源），视图不写第二份。
 *  ③ **每路都要报贡献**：融合面板逐路列出「进来几条 / 并了几条 / 跳过了」。
 *     源融合后只给结果列表，没有任何一处能回答「这条路到底出没出力」。
 *  ④ **空与坏不同形**：台账里「一条都没召回到」与「四路全坏」是两种
 *     不同颜色与不同文案 —— 前者不用管，后者得去修。
 * ======================================================== */
'use strict';
import { RECALL_FACES, RECALL_CHANNELS, RECALL_CHANNEL_META, RECALL_ROOM_WEIGHTS }
    from './recall-data.js';
import { confirmDestroy } from '../../config/destructive-confirm.js';
/* [v4.111.0 · R13-X8] 复述页签的口径词表。**只取闭集与因由表**，不取停用词/限额
 *   （视图不该知道归并规则，那是内核的事；这里只负责把内核给的因由说成人话）。 */
import { RECALL_NARRATIVE_STATES, RECALL_NARRATIVE_GAPS } from '../../config/recall-narrative-terms.js';
/* [v4.111.0 · R13-X8] 跳回原位置走本仓**同一条**出处定位路：
 *   `normalizeSource` 归一靶心、`locateTarget` 投宿主 `locateChatFloor`。
 *   为什么不用 `phone:openApp` + ref：那是「开某个 App 的某一条」，
 *   而复述要的是「跳到主聊天的第 N 楼」—— 后者本仓早有唯一实现（v4.13.0 · R4-O1），
 *   自造第二条会让「点了没反应」有两个排查入口。 */
import { normalizeSource, locateTarget, sourceLocatorLine, locateResultLine } from '../../config/source-locator.js';
/** HTML 转义要 replace 掉的「双引号」—— 用**字符数组 + split/join**，不写成正则字面量。
 *  ★ 本仓判据共用的剥注释器（stripComments）是字符状态机、**不解析正则字面量**：
 *    正则字面量里一旦出现半个引号，剥器就把它当成字符串的起头，从那一行往后块注释再也剥不掉。
 *    v3.31.0 在 date-view、v3.35.0 在 pixiv、v3.37.0 在 soundkit 各踩过一次 —— 本件照抄安全写法。 */
const DQUOTE = String.fromCharCode(34);
/** `&` 的**拼装形**（不写实体字面量：落盘传输链会把实体字面量解码成真字符，
 *  于是 `_esc` 静默失效却不报错 —— v3.35.0 在数据层当场踩过）。 */
const AMP = String.fromCharCode(38);
/** 三态人话（「还没有记录」与「读不出来」**不许同形**）。
 *  ★ 键面**取数据层真源**（计算键），不在本文件手写一套标识符形 ——
 *    本仓 J7 形态：两份靠碰巧拼写一致对齐，任何一边改名都会让本表静默落兜底。 */
const FACE_META = {
    [RECALL_FACES.ok]: { icon: '\u{1f5c2}\ufe0f', label: '召回台已配置', tone: 'ok' },
    [RECALL_FACES.empty]: { icon: '\u{1f4c4}', label: '还没有任何配置与记录', tone: 'warn' },
    [RECALL_FACES.storage_absent]: { icon: '\u26a0\ufe0f', label: '存储不可用（读数拿不到）', tone: 'err' },
};
/** 严重度 → 色相（severity 由数据层给，视图只上色，不自己判态）。 */
const TONE_BY_SEVERITY = { ok: 'ok', mute: 'mute', warn: 'warn' };
const TABS = [
    { key: 'channels', label: '四路' },
    { key: 'fusion', label: '融合' },
    { key: 'ledger', label: '台账' },
    { key: 'policy', label: '策略' },
    /* [v4.111.0 · R13-X8] 复述：与「召回」同一个主题 —— 召回管取回的路，复述管取回之后怎么讲。 */
    { key: 'narrate', label: '复述' },
];
/* [v4.215.0 · 照现实] 底栏真源别名：RCL_FACES 与 TABS 同一引用。 */
export const RCL_FACES = TABS;
/** 复述因由的人话（键面**取内核真源**，不手写标识符形 —— 本仓 J7 形态）。 */
const NARRATE_GAP_LABEL = {
    [RECALL_NARRATIVE_GAPS.NO_CHAT]: '拿不到聊天（这不等于没聊过）',
    [RECALL_NARRATIVE_GAPS.NO_TOPIC]: '这句话里没有能当主题的词',
    [RECALL_NARRATIVE_GAPS.NO_MATCH]: '聊天里没有一句沾这个话题',
    [RECALL_NARRATIVE_GAPS.NO_MERGE]: '有命中但彼此隔得太远，各自独立成段',
    [RECALL_NARRATIVE_GAPS.BAD_ID]: '有条目拿不到真实 id，已丢弃（宁可不复述，不许点不回去）'
};
/** 房间人话：键面**取数据层真源**（计算键，与上面 FACE_META 同规格）——
 *  手写一套标识符形会与本仓已立判据（J7：归因文案表不得手写键）相撞，
 *  且真源一旦改名，本表会静默落兜底、多种处境显示成同一句话。 */
const ROOM_LABEL = {
    [RECALL_ROOM_WEIGHTS.living_room]: '客厅',
    [RECALL_ROOM_WEIGHTS.bedroom]: '卧室',
    [RECALL_ROOM_WEIGHTS.study]: '书房',
    [RECALL_ROOM_WEIGHTS.balcony]: '阳台',
    [RECALL_ROOM_WEIGHTS.kitchen]: '厨房'
};

export class RecallView {
    constructor(app, shell, storage) {
        this.app = app;
        this.shell = shell;
        this.storage = storage;
        this._root = null;
        this._boundRoot = null;
        this._flash = '';
        this._draft = { snapshot: '', extra: '' };
        /* [v4.111.0 · R13-X8] 复述的输入与上次结果（页内态，不落盘 —— 纯读面）。 */
        this._narrateTopic = '';
        this._narrate = null;
    }
    /* [R30 · 合并第 5 组] render(target) 可选宿主容器（memory 的页签体）；不传参时与合并前逐字一致。 */
    render(target) {
        const container = target || (this.shell && this.shell.getContentContainer ? this.shell.getContentContainer() : null);
        if (!container) return;
        container.innerHTML = '';
        this._root = document.createElement('div');
        this._root.className = 'rcl-root';
        this._root.innerHTML = this._buildHTML();
        container.appendChild(this._root);
        this._bindEvents();
    }
    refresh() {
        if (!this._root) return;
        this._root.innerHTML = this._buildHTML();
        this._bindEvents();
    }
    q(sel) { return this._root ? this._root.querySelector(sel) : null; }
    _qa(sel) { return this._root ? this._root.querySelectorAll(sel) : []; }
    /** 转义（`&` 与双引号走拼装形 —— 见文件头纪律）。 */
    _esc(s) {
        return String(s == null ? '' : s)
            .split(AMP).join(AMP + 'amp;')
            .split('<').join(AMP + 'lt;')
            .split('>').join(AMP + 'gt;')
            .split(DQUOTE).join(AMP + 'quot;')
            .split(String.fromCharCode(39)).join(AMP + '#39;');
    }
    _buildHTML() {
        const app = this.app;
        const face = app.faceOf();
        const meta = FACE_META[face] || { icon: '\u2753', label: '未识别的状态：' + String(face), tone: 'warn' };
        const parts = [];
        parts.push('<div class="rcl-header"><h2>\u{1f3db}\ufe0f 召回治理台</h2>'
            + '<span class="rcl-header-sub">管理取回的路，不自己取回</span></div>');
        parts.push('<div class="rcl-face rcl-face-' + meta.tone + '">');
        parts.push('<span class="rcl-face-icon">' + meta.icon + '</span>');
        parts.push('<span class="rcl-face-label">' + this._esc(meta.label) + '</span>');
        parts.push('<span class="rcl-face-sub">' + this._esc(app.summaryLine()) + '</span>');
        parts.push('</div>');
        if (this._flash) parts.push('<div class="rcl-flash">' + this._esc(this._flash) + '</div>');
        const cur = app.tab();
        if (cur === 'channels') parts.push(this._channelsPanel());
        else if (cur === 'fusion') parts.push(this._fusionPanel());
        else if (cur === 'ledger') parts.push(this._ledgerPanel());
        else if (cur === 'narrate') parts.push(this._narratePanel());
        else parts.push(this._policyPanel());
        parts.push(this._tabsHTML());
        return parts.join('');
    }
    /** 页签条：**放在内容之下** —— 先把这一页给你，再让你换页。
     *  类名与 data-tab 一字未改（样式与 click 分派都按旧键面找得到）。 */
    _tabsHTML() {
        const cur = this.app.tab();
        const parts = ['<div class="rcl-tabs" role="navigation" aria-label="主导航">'];
        for (const t of RCL_FACES) {
            parts.push('<button type="button" class="rcl-tab' + (cur === t.key ? ' is-on' : '')
                + '" data-tab="' + t.key + '" data-rcl-face="' + t.key + '"' + (cur === t.key ? ' aria-current="page"' : '') + '>' + this._esc(t.label) + '</button>');
        }
        parts.push('</div>');
        return parts.join('');
    }
    /* ---------- 面板 ①：四路 ---------- */
    _channelsPanel() {
        const app = this.app;
        const parts = [];
        parts.push('<div class="rcl-panel">');
        parts.push('<p class="rcl-hint">六态各自画：没配（该去配）、已关（该去开）、'
            + '陈旧（该重建索引）、降级（还能出但慢）、上次失败（本轮不可信）、可用。</p>');
        /* 徽章色相按**六态键**取（不是按三档 severity）—— 否则「没配」与「已关」
         * 会拿到同一个色相，用户再次看不出「该去配」与「该去开」的区别。
         * 键面仍来自数据层（channelState 的产物 + catalogs().stateKeys 白名单），
         * 视图不自己判态、也不手写第二份键面。 */
        const stateKeys = app.catalogs().stateKeys || [];
        for (const row of app.channelRows()) {
            const fam = TONE_BY_SEVERITY[row.severity] || 'warn';
            const st = (stateKeys.indexOf(row.state) >= 0) ? row.state : 'absent';
            parts.push('<div class="rcl-ch rcl-ch-' + fam + '">');
            parts.push('<div class="rcl-ch-top">');
            parts.push('<span class="rcl-ch-name">' + this._esc(row.label) + '</span>');
            parts.push('<span class="rcl-ch-state rcl-st-' + st + '">' + this._esc(row.stateLabel) + '</span>');
            parts.push('<span class="rcl-ch-count">候选 ' + row.candidates + ' 条</span>');
            parts.push('</div>');
            parts.push('<div class="rcl-ch-why">' + this._esc(row.why) + '</div>');
            if (row.lastError) {
                parts.push('<div class="rcl-ch-err">上次的错：' + this._esc(row.lastError) + '</div>');
            }
            parts.push('<div class="rcl-ch-btns">');
            parts.push('<button type="button" data-act="cfg-on" data-ch="' + row.channel + '">配置</button>');
            parts.push('<button type="button" data-act="cfg-off" data-ch="' + row.channel + '">关掉</button>');
            parts.push('<button type="button" data-act="cfg-unset" data-ch="' + row.channel + '">取消配置</button>');
            parts.push('<button type="button" data-act="mark-stale" data-ch="' + row.channel + '">标为陈旧</button>');
            parts.push('<button type="button" data-act="mark-degraded" data-ch="' + row.channel + '">标为降级</button>');
            parts.push('<button type="button" data-act="mark-failed" data-ch="' + row.channel + '">记一次错</button>');
            parts.push('<button type="button" data-act="mark-ok" data-ch="' + row.channel + '">清掉标记</button>');
            parts.push('</div>');
            parts.push('</div>');
        }
        parts.push('</div>');
        return parts.join('');
    }
    /* ---------- 面板 ②：融合 ---------- */
    _fusionPanel() {
        const app = this.app;
        const catalogs = app.catalogs();
        const parts = [];
        parts.push('<div class="rcl-panel">');
        parts.push('<p class="rcl-hint">每路自己填候选（一行一个 id），融合时逐路报「进来 / 并入 / 跳过」——'
            + '空候选池与这一路没配**不同形**。</p>');
        parts.push('<div class="rcl-snaps">');
        for (const ch of catalogs.channels) {
            const meta = catalogs.channelMeta[ch] || {};
            const cur = app.snapshotOf(ch);
            parts.push('<div class="rcl-snap">');
            parts.push('<label>' + this._esc(meta.label) + '</label>');
            parts.push('<textarea data-k="snap" data-ch="' + ch + '" rows="3"'
                + ' placeholder="一行一个 id">' + this._esc(cur.join('\n')) + '</textarea>');
            parts.push('<button type="button" data-act="save-snap" data-ch="' + ch + '">存下这一路</button>');
            parts.push('</div>');
        }
        parts.push('</div>');
        parts.push('<div class="rcl-fuse-btns">');
        parts.push('<button type="button" data-act="run-fusion">跑一次融合</button>');
        /* [R29-CO13] 重排：候选池要先有（没候选就如实报「没跑」，不许当成「重排后为空」）。
         *   修前 runRerank 写好了零消费 —— 于是「融合之后还能再排一次」这件事
         *   在界面上根本不存在。 */
        parts.push('<button type="button" data-act="run-rerank">再排一次（重排）</button>');
        parts.push('<button type="button" data-act="run-decide">出注入裁决</button>');
        parts.push('<button type="button" data-act="clear-snaps">清空全部候选</button>');
        parts.push('</div>');
        const fused = app.fusedOf();
        if (fused) {
            parts.push('<div class="rcl-fuse">');
            parts.push('<div class="rcl-fuse-head">合出 ' + fused.total + ' 条候选，取前 '
                + fused.hits.length + ' 条，落选 ' + fused.dropped + ' 条</div>');
            parts.push('<div class="rcl-fuse-per">');
            for (const ch of catalogs.channels) {
                const p = fused.per[ch] || {};
                const meta = catalogs.channelMeta[ch] || {};
                const skipped = p.skipped === true;
                parts.push('<span class="rcl-per' + (skipped ? ' is-skip' : '') + '">'
                    + this._esc(meta.label) + '：进来 ' + (p.in || 0)
                    + ' / 并入 ' + (p.merged || 0)
                    + (p.dupInChannel ? ' / 重复 ' + p.dupInChannel : '')
                    + (skipped ? '（跳过）' : '') + '</span>');
            }
            parts.push('</div>');
            parts.push('<div class="rcl-fuse-hits">');
            for (const h of fused.hits) {
                parts.push('<div class="rcl-hit"><span class="rcl-hit-rank">' + h.rank + '</span>'
                    + '<span class="rcl-hit-id">' + this._esc(h.id) + '</span>'
                    + '<span class="rcl-hit-score">' + h.score + '</span></div>');
            }
            if (!fused.hits.length) parts.push('<div class="rcl-hit-none">合出来是空的</div>');
            parts.push('</div>');
            parts.push('</div>');
        }
        const v = app.verdictOf();
        if (v) {
            const tone = v.inject ? 'ok' : (v.reason === 'all_broken' ? 'err' : 'warn');
            parts.push('<div class="rcl-verdict rcl-vd-' + tone + '">');
            parts.push('<span class="rcl-vd-main">' + (v.inject ? '\u2705 可以注入 ' + v.count + ' 条' : '\u23f8\ufe0f 这一次不注入') + '</span>');
            parts.push('<span class="rcl-vd-why">' + this._esc(app.skipLabelOf(v.reason)) + '</span>');
            parts.push('</div>');
        }
        parts.push('</div>');
        return parts.join('');
    }
    /* ---------- 面板 ③：台账 ---------- */
    _ledgerPanel() {
        const app = this.app;
        const rows = app.receiptRows();
        const parts = [];
        parts.push('<div class="rcl-panel">');
        parts.push('<p class="rcl-hint">每回一次召回留一张回执：「真的没有」（不用管）与「四路全坏」'
            + '（得去修）是两种颜色、两种文案。</p>');
        parts.push('<div class="rcl-led-btns">');
        parts.push('<button type="button" data-act="add-receipt">按当前状态记一张</button>');
        parts.push('<button type="button" data-act="clear-receipts">清空台账</button>');
        parts.push('</div>');
        parts.push('<div class="rcl-led">');
        for (let i = 0; i < rows.length; i += 1) {
            const r = rows[i];
            const tone = r.inject ? 'ok' : (r.reason === 'all_broken' ? 'err' : 'warn');
            const flags = [];
            if (r.degraded && r.degraded.length) flags.push('降级 ' + r.degraded.length + ' 路');
            if (r.failed && r.failed.length) flags.push('出错 ' + r.failed.length + ' 路');
            if (r.timedOut) flags.push('超时');
            parts.push('<div class="rcl-rec rcl-rc-' + tone + '">');
            parts.push('<div class="rcl-rec-top">');
            parts.push('<span class="rcl-rec-at">' + this._esc(r.at || '（未记时刻）') + '</span>');
            parts.push('<span class="rcl-rec-entry">' + this._esc(r.entry || '（未记入口）') + '</span>');
            parts.push('<span class="rcl-rec-face">' + this._esc(r.face) + '</span>');
            parts.push('</div>');
            parts.push('<div class="rcl-rec-body">召回到 ' + r.hits + ' 条'
                + (r.contributed === null ? '' : '，出力 ' + r.contributed + ' 路')
                + '；' + (r.inject ? '已注入' : '没注入（' + this._esc(r.reasonLabel) + '）')
                + (r.ms === null ? '' : '；耗时 ' + r.ms + 'ms') + '</div>');
            if (flags.length) parts.push('<div class="rcl-rec-flags">' + this._esc(flags.join(' · ')) + '</div>');
            parts.push('<button type="button" data-act="open-rec" data-i="' + i + '">看详情</button>');
            parts.push('</div>');
        }
        if (!rows.length) parts.push('<div class="rcl-led-none">还没有任何回执</div>');
        parts.push('</div>');
        /* [R29-CO13] 「收起详情」的**唯一入口**：修前 open-receipt 只有开没有关
         *   （`closeReceipt` 写了零消费），于是点开一张回执之后当前条永远留着，
         *   用户没有别的办法取消 —— 换页签回来还停在那一条上。 */
        if (app.currentKey() !== '') {
            parts.push('<div class="rcl-led-btns">');
            parts.push('<button type="button" data-act="close-rec">收起这张回执</button>');
            parts.push('</div>');
        }
    }
    /* ---------- 面板 ④：策略 ---------- */
    _policyPanel() {
        const app = this.app;
        const p = app.policyRow();
        const catalogs = app.catalogs();
        const parts = [];
        parts.push('<div class="rcl-panel">');
        parts.push('<div class="rcl-row"><span class="rcl-row-k">当前房间</span>');
        parts.push('<span class="rcl-row-v">' + this._esc(ROOM_LABEL[p.room] || p.room) + '</span>');
        if (!p.roomKnown) {
            parts.push('<span class="rcl-row-warn">存放的房间名「' + this._esc(p.roomSaw) + '」没认出来，按 '
                + this._esc(ROOM_LABEL[p.room] || p.room) + ' 的配比在算</span>');
        }
        parts.push('</div>');
        parts.push('<div class="rcl-row"><span class="rcl-row-k">三轴配比</span>');
        parts.push('<span class="rcl-row-v">相似 ' + p.weights.similarity
            + ' · 新近 ' + p.weights.recency + ' · 重要 ' + p.weights.importance + '</span></div>');
        parts.push('<div class="rcl-rooms">');
        for (const rk of Object.keys(catalogs.rooms)) {
            parts.push('<button type="button" data-act="set-room" data-room="' + rk + '"'
                + (rk === p.room ? ' class="is-on"' : '') + '>' + this._esc(ROOM_LABEL[rk] || rk) + '</button>');
        }
        parts.push('</div>');
        parts.push('<div class="rcl-row"><span class="rcl-row-k">注入</span>');
        parts.push('<label><input type="checkbox" data-k="inject"' + (p.injectEnabled ? ' checked' : '') + ' /> 允许注入</label>');
        parts.push('</div>');
        parts.push('<div class="rcl-row"><span class="rcl-row-k">最低分</span>');
        parts.push('<input type="number" step="0.01" min="0" max="1" data-k="floor" value="' + p.floor + '" />');
        parts.push('<span class="rcl-row-sub">低于这个分的不注入</span></div>');
        parts.push('<div class="rcl-row"><span class="rcl-row-k">取前几条</span>');
        parts.push('<input type="number" step="1" min="1" max="' + catalogs.limits.maxCandidates
            + '" data-k="topn" value="' + p.topN + '" />');
        parts.push('<span class="rcl-row-sub">上限 ' + catalogs.limits.maxCandidates + '</span></div>');
        parts.push('<div class="rcl-row"><span class="rcl-row-k">高水位线</span>');
        parts.push('<span class="rcl-row-v">' + (p.watermark === null ? '还没推过' : p.watermark) + '</span>');
        parts.push('<button type="button" data-act="advance-ok">推一批（成功）</button>');
        parts.push('<button type="button" data-act="advance-fail">推一批（有失败）</button>');
        parts.push('</div>');
        parts.push('<div class="rcl-row"><span class="rcl-row-k">BM25 档位</span>');
        parts.push('<input type="text" data-k="bm25" value="' + this._esc(app.bm25RawOf()) + '" placeholder="naive / indexed / dual" />');
        parts.push('<span class="rcl-row-sub">当前按 ' + p.bm25 + ' 在算</span>');
        if (!p.bm25Recognized) {
            parts.push('<span class="rcl-row-warn">存的值「' + this._esc(p.bm25Saw) + '」不是这三档之一，已落 '
                + this._esc(catalogs.bm25Fallback) + '</span>');
        }
        parts.push('</div>');
        parts.push('<div class="rcl-cats"><span class="rcl-cats-k">融合参数</span>'
            + '<span class="rcl-cats-v">RRF k=' + catalogs.limits.rrfK
            + ' · 默认取前 ' + catalogs.limits.defaultTopN
            + ' · 最低分兜底 ' + catalogs.limits.minScore + '</span></div>');
        parts.push('</div>');
        return parts.join('');
    }
    /* ---------- 事件 ---------- */
    _act(act, el) {
        const app = this.app;
        const ch = el ? (el.getAttribute('data-ch') || '') : '';
        if (act === 'cfg-on') {
            const r = app.configure(ch, { enabled: true });
            this._flash = r.ok ? (app.channelLabelOf(ch) + ' 已配置并开着') : '认不出这一路：' + r.reason;
        } else if (act === 'cfg-off') {
            const r = app.configure(ch, { enabled: false });
            this._flash = r.ok ? (app.channelLabelOf(ch) + ' 关掉了（不是没配）') : '认不出这一路：' + r.reason;
        } else if (act === 'cfg-unset') {
            const r = app.unconfigure(ch);
            this._flash = r.ok ? (app.channelLabelOf(ch) + ' 回到没配（候选也清空）') : '认不出这一路：' + r.reason;
        } else if (act === 'mark-stale') {
            app.configure(ch, { modelChanged: true });
            this._flash = app.channelLabelOf(ch) + ' 标为索引陈旧（向量模型换了）';
        } else if (act === 'mark-degraded') {
            app.configure(ch, { degraded: true });
            this._flash = app.channelLabelOf(ch) + ' 标为降级中（还能出，但慢）';
        } else if (act === 'mark-failed') {
            app.configure(ch, { lastError: '上一次这一路抛了错' });
            this._flash = app.channelLabelOf(ch) + ' 记了一次错（本轮结果不可信）';
        } else if (act === 'mark-ok') {
            app.configure(ch, { modelChanged: false, degraded: false, lastError: '' });
            this._flash = app.channelLabelOf(ch) + ' 的标记清掉了';
        } else if (act === 'save-snap') {
            const ta = this._root ? this._root.querySelector('textarea[data-ch="' + ch + '"]') : null;
            const text = ta ? ta.value : '';
            const ids = text.split(String.fromCharCode(10)).map((x) => x.trim()).filter((x) => !!x);
            const r = app.setSnapshot(ch, ids);
            this._flash = r.ok ? (app.channelLabelOf(ch) + ' 存下 ' + r.kept + ' 条候选（填了 ' + r.saw + ' 条）')
                : '存不下：' + r.reason;
        } else if (act === 'run-fusion') {
            const f = app.runFusion({});
            const v = app.decide(f, {});
            this._flash = '融合：合出 ' + f.total + ' 条，出力路数 ' + f.contributedChannels
                + '，跳过 ' + f.skippedChannels + ' 路；裁决：' + app.skipLabelOf(v.reason);
        } else if (act === 'run-decide') {
            const v = app.decide(null, {});
            this._flash = v.inject ? ('可以注入 ' + v.count + ' 条') : ('不注入：' + app.skipLabelOf(v.reason));
        } else if (act === 'run-rerank') {
            /* [R29-CO13] 重排的真消费点。三种结局分开说：
             *   ① 补进来的那批是空的 ⇒ 报「没跑」，**不许**报成「重排后为空」；
             *   ② 跑了但一条新都没补进来 ⇒ 报跑了、added 0；
             *   ③ 跑了并补进若干 ⇒ 报补进几条与序长。缺 renrk 的产出口径不在这里抄第二份。 */
            const r = app.runRerank(null, {});
            const order = (r && Array.isArray(r.order)) ? r.order : [];
            if (!r || r.ran !== true) {
                this._flash = '重排没跑：' + (r && r.reason === 'empty_pool'
                    ? '补进来的那一批是空的（先去四路填候选）'
                    : String((r && r.reason) || '读不出原因'));
            } else if (r.added === 0) {
                this._flash = '重排跑完了，但一条新的都没补进来（不是没跑）';
            } else {
                this._flash = '重排补进 ' + r.added + ' 条，序里现有 ' + order.length + ' 条';
            }
        } else if (act === 'nar-run') {
            /* [v4.111.0 · R13-X8] 问一句：先取输入框现值（用户可能打完直接点、没触发 change），
             * 再交给内核。**纯读**：本 App 不为它写任何键。 */
            const inp = this._root ? this._root.querySelector('input[data-k="nar-topic"]') : null;
            if (inp) this._narrateTopic = String(inp.value || '');
            const topic = String(this._narrateTopic || '').trim();
            if (!topic) {
                this._narrate = null;
                this._flash = '先写一句要问的话';
            } else {
                this._narrate = app.narrate(topic);
                this._flash = '';
            }
        } else if (act === 'nar-jump') {
            /* [v4.111.0 · R13-X8] 点一条原话回原位置。
             * 走本仓**同一条**出处定位路（config/source-locator.js）：不另开一条，
             * 否则「点了没反应」这类缺陷会有两个排查入口。楼层未知时**不给楼层**，不编。 */
            const id = el ? (el.getAttribute('data-nar-id') || '') : '';
            const flRaw = el ? (el.getAttribute('data-nar-floor') || '') : '';
            /* 楼层**未知就不给楼层**（不拿 0 顶替 —— 0 是合法楼层，第 1 楼）。 */
            const floor = (flRaw === '') ? null : Number(flRaw);
            const target = normalizeSource({ ref: id, floor: floor });
            const win = (typeof window !== 'undefined') ? window : globalThis;
            const res = locateTarget(target, win);
            if (res.ok) {
                this._flash = locateResultLine(res);
            } else {
                /* 失败**要说出是哪一种**：宿主没有定位口 / 那一楼没了 / 宿主没回报，
                 * 三者处置相反（等升级 / 去查历史楼 / 报缺陷）。 */
                this._flash = sourceLocatorLine(target) + '；' + locateResultLine(res);
            }
        } else if (act === 'clear-snaps') {
            if (!confirmDestroy({
                appId: 'recall',
                action: '清空全部候选',
                what: '所有召回候选快照',
            })) return;
            app.clearSnapshots();
            this._flash = '全部候选清空了';
        } else if (act === 'add-receipt') {
            const v = app.decide(null, {});
            const card = app.recordReceipt({
                at: new Date().toISOString().slice(0, 19).replace('T', ' '),
                entry: '手动',
                verdict: v,
                ms: null
            });
            this._flash = '记了一张：召回到 ' + card.hits + ' 条，' + (card.inject ? '注入' : '不注入（' + app.skipLabelOf(card.reason) + '）');
        } else if (act === 'clear-receipts') {
            if (!confirmDestroy({
                appId: 'recall',
                action: '清空台账',
                what: '召回回执记录',
            })) return;
            app.clearReceipts();
            this._flash = '台账清空了';
        } else if (act === 'open-rec') {
            const i = el ? Number(el.getAttribute('data-i')) : -1;
            const r = app.openReceipt(i);
            if (r.ok) {
                const one = r.receipt;
                this._flash = '这张回执：' + one.hits + ' 条 / ' + one.reasonLabel
                    + (one.degraded.length ? ' / 降级 ' + one.degraded.join('、') : '')
                    + (one.failed.length ? ' / 出错 ' + one.failed.join('、') : '');
            } else {
                this._flash = '这张回执找不到了';
            }
        } else if (act === 'close-rec') {
            /* [R29-CO13] 收起当前回执（closeReceipt 的真消费点）。 */
            app.closeReceipt();
            this._flash = '收起回执了（页签回到四路）';
        } else if (act === 'set-room') {
            const room = el ? (el.getAttribute('data-room') || '') : '';
            const r = app.setRoom(room);
            this._flash = r.ok ? ('房间换成 ' + room) : ('认不出这个房间：' + r.sawRoom);
        } else if (act === 'advance-ok') {
            const cur = app.watermarkOf();
            const from = (cur === null ? 1 : cur + 1);
            const r = app.advanceLine({ from: from, to: from + 9 });
            this._flash = r.advanced ? ('水位线推到 ' + r.value) : ('没推进：' + r.reason);
        } else if (act === 'advance-fail') {
            const cur = app.watermarkOf();
            const from = (cur === null ? 1 : cur + 1);
            const r = app.advanceLine({ from: from, to: from + 9, ok: false, failedCount: 2 });
            this._flash = r.advanced ? ('水位线推到 ' + r.value)
                : ('没推进（' + r.reason + '，' + (r.failedCount || 0) + ' 条失败，原文留着下次重试）');
        }
        this.refresh();
    }
    /* ---------- 面板 ⑤：复述 ---------- */
    /**
     * 「我们之前聊过搬家的事吗」——问一句，答一段带出处的复述。
     *
     * 三态**必须分开画**（本仓最贵的那类形态：看着没错、结果是错的）：
     *   · 读不出来  —— 红，文案明写「这不等于没有聊过」
     *   · 没找到    —— 中性，写「翻过 N 条，没找到」
     *   · 找到了    —— 逐段列出，每段有自己的「哪一天 / 哪几条 / 当时说到哪」
     * 降级（归并失败）时按时间列原始消息，并写「没能归并，以下是原消息」。
     */
    _narratePanel() {
        const app = this.app;
        const res = this._narrate || null;
        const parts = [];
        parts.push('<div class="rcl-panel rcl-nar">');
        parts.push('<p class="rcl-hint">问一句「我们之前聊过…吗」。每条都是原话，点一下就回去；'
            + '归并得笨是允许的，编一条不存在的才是错。</p>');
        parts.push('<div class="rcl-nar-bar">');
        parts.push('<input type="text" data-k="nar-topic" placeholder="比如：我们之前聊过搬家的事吗" value="'
            + this._esc(this._narrateTopic || '') + '" />');
        parts.push('<button type="button" data-act="nar-run">问一句</button>');
        parts.push('</div>');
        if (!res) {
            parts.push('<div class="rcl-nar-idle">还没问。上面那句是你输入的原话，本页不改写它。</div>');
            parts.push('</div>');
            return parts.join('');
        }
        /* 处境行：三种处境三种颜色，且都写清「这是哪一种」。 */
        if (res.readError) {
            parts.push('<div class="rcl-nar-face rcl-nar-err">' + this._esc(res.readError) + '</div>');
        } else if (res.state === RECALL_NARRATIVE_STATES.empty) {
            parts.push('<div class="rcl-nar-face rcl-nar-empty">' + this._esc(res.line || '没找到') + '</div>');
        } else {
            parts.push('<div class="rcl-nar-face rcl-nar-ok">' + this._esc(res.line) + '</div>');
        }
        /* 因由（说清「为什么是这个结果」）。 */
        if (Array.isArray(res.gaps) && res.gaps.length) {
            parts.push('<div class="rcl-nar-gaps">');
            const seen = new Set();
            for (const g of res.gaps) {
                if (seen.has(g)) continue;
                seen.add(g);
                parts.push('<span class="rcl-nar-gap">' + this._esc(NARRATE_GAP_LABEL[g] || ('未识别的因由：' + g)) + '</span>');
            }
            parts.push('</div>');
        }
        /* 段列表。 */
        const eps = Array.isArray(res.episodes) ? res.episodes : [];
        if (eps.length) {
            parts.push('<div class="rcl-nar-list">');
            eps.forEach((ep, i) => {
                parts.push('<div class="rcl-nar-ep">');
                parts.push('<div class="rcl-nar-ep-head">');
                parts.push('<span class="rcl-nar-ep-at">' + this._esc(this._dayLabel(ep.at)) + '</span>');
                parts.push('<span class="rcl-nar-ep-n">' + ((ep.msgs || []).length) + ' 条</span>');
                parts.push('</div>');
                const msgs = Array.isArray(ep.msgs) ? ep.msgs : [];
                const floors = Array.isArray(ep.floors) ? ep.floors : [];
                parts.push('<div class="rcl-nar-msgs">');
                msgs.forEach((id, k) => {
                    /* 每条都挂靶心（data-nar-id + data-nar-floor）：点一下就回原位置。
                     * 没有 floor 的（宿主没给楼层）仍可点 —— 派发时只说 id，不编楼层。 */
                    const fl = (k < floors.length) ? String(floors[k]) : '';
                    parts.push('<button type="button" class="rcl-nar-msg" data-act="nar-jump"'
                        + ' data-nar-id="' + this._esc(id) + '" data-nar-floor="' + this._esc(fl) + '">'
                        + this._esc('第 ' + (fl === '' ? '?' : (Number(fl) + 1)) + ' 条') + '</button>');
                });
                parts.push('</div>');
                if (ep.conclusion) {
                    parts.push('<div class="rcl-nar-concl">当时说到：' + this._esc(ep.conclusion) + '</div>');
                } else {
                    parts.push('<div class="rcl-nar-concl rcl-nar-concl-empty">当时说到哪儿，读不出来（不替你总结）</div>');
                }
                parts.push('</div>');
            });
            parts.push('</div>');
        }
        parts.push('</div>');
        return parts.join('');
    }
    /** 时间人话：**不可知时说明不可知**，不编日期。 */
    _dayLabel(ms) {
        const n = Number(ms);
        if (!Number.isFinite(n) || n <= 0) return '时间不可知';
        try {
            const d = new Date(n);
            const p2 = (x) => String(x).padStart(2, '0');
            return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate())
                + ' ' + p2(d.getHours()) + ':' + p2(d.getMinutes());
        } catch (_e) { return '时间不可知'; }
    }
    _bindEvents() {
        const root = this._root;
        if (!root) return;
        /* 两个监听只在根容器挂一次：根在 refresh 之间是同一个元素，旧写法每次重挂
         *   就会在同一根上叠一份（换过几次页签后点一下触发好几次）。 */
        if (this._boundRoot === root) return;
        this._boundRoot = root;
        root.addEventListener('click', (e) => {
            const t = e.target;
            if (!t || !t.getAttribute) return;
            const tab = t.getAttribute('data-tab');
            if (tab) {
                this.app.setTab(tab);
                this._flash = '';
                this.refresh();
                return;
            }
            const act = t.getAttribute('data-act');
            if (!act) return;
            this._act(act, t);
        });
        root.addEventListener('change', (e) => {
            const t = e.target;
            if (!t || !t.getAttribute) return;
            const k = t.getAttribute('data-k');
            if (k === 'nar-topic') {
                this._narrateTopic = String(t.value || '');
                /* 只记输入、**不跑**：跑一次会读整段聊天，输入过程中每键都跑等于每键扫一遍。 */
            } else if (k === 'inject') {
                const r = this.app.setInjectEnabled(t.checked === true);
                this._flash = r.injectEnabled ? '允许注入' : '关了注入（用户明确关的，不是没召回到）';
                this.refresh();
            } else if (k === 'floor') {
                const r = this.app.setFloor(t.value);
                this._flash = r.ok ? ('最低分改成 ' + r.floor) : ('这个最低分不收：' + r.saw);
                this.refresh();
            } else if (k === 'topn') {
                const r = this.app.setTopN(t.value);
                this._flash = r.ok ? ('改取前 ' + r.topN + ' 条') : ('这个条数不收（最多 ' + r.max + '）');
                this.refresh();
            } else if (k === 'bm25') {
                const r = this.app.setBm25(t.value);
                this._flash = r.recognized ? ('BM25 档位按 ' + r.mode + ' 算')
                    : ('「' + r.sawRaw + '」不是这三档，已落 ' + r.mode);
                this.refresh();
            }
        });
    }
}
