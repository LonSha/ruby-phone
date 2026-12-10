/* ========================================================
 * backupdesk-view.js — [v3.91.0 · 拓展计划 R-X7] 本地备份与恢复 · 视图（纯渲染）
 * 挂载走 shell.getContentContainer；与号/尖括号走拼装形（不在模板串里出现裸尖括号）。
 *
 * 【本视图刻意不做的事】
 *   · **包面动作白名单只有四个**：export / preview / commit / undo（data-bk-act）。
 *   · **恢复快照面动作白名单只有四个**（v4.96.0 起）：capture / diff / restore / inspect
 *     （data-bk-snapact）—— 两族刻意不同名：包面动作走宿主咽喉，快照面动作走本 App 的内核读写口，
 *     混在一个 data-* 里会让人以为它们是同一层（它们的失败回执来源真的不同）。
 *   · **不写存储 / 不读文件 / 不发网络**：一切转 app 口，由咽喉或本 App 的读写口收口。
 *   · **不自己判**：分面 / 冲突 / 迁移 / 快照差异的名与文案全部来自内核。
 * ========================================================= */
'use strict';
import { esc } from '../../config/esc-face.js';
import { renderExperienceImport } from './experience-import-view.js';
import { renderExperiencePack } from './experience-pack-view.js';
const STATE_LABEL = {
    new: '新增', restore: '还原', conflict: '冲突', rejected: '拒收', identical: '逐字相同',
};
export class BackupdeskView {
    constructor(app) { this.app = app; this.root = null; }
    _mount() {
        if (this.root && this.root.isConnected) return this.root;
        const shell = this.app && this.app.shell;
        const container = shell && typeof shell.getContentContainer === 'function' ? shell.getContentContainer() : null;
        if (!container) return null;
        container.innerHTML = '';
        const root = document.createElement('div');
        root.className = 'bk-root';
        container.appendChild(root);
        this.root = root;
        return this.root;
    }
    render(vm) {
        const el = this._mount();
        if (!el) return;
        el.innerHTML = this._html(vm);
        this._bind(el);
        const slot = document.createElement('div'); el.appendChild(slot); renderExperiencePack(slot, this.app.storage);
        const receive = document.createElement('div'); el.appendChild(receive); renderExperienceImport(receive, this.app.storage);
    }
    _head(vm) {
        let h = '<div class="bk-head">';
        h += '<div class="bk-title">本地备份与恢复</div>';
        h += '<div class="bk-sub">导出范围 → 包体身份 → 迁移判定 → 导入计划 → 提交／撤销（导入前不改现有数据）</div>';
        h += '<div class="bk-reads">' + esc(vm.keysText) + '</div>';
        h += '<div class="bk-reads">' + esc(vm.ledgerText) + '</div>';
        h += '<div class="bk-reads">' + esc(vm.cloudLine) + '</div>';
        h += '<div class="bk-reads">' + (vm.scopeOk ? '会话身份齐备' : '会话身份缺项（缺项即判「不是同一段」，一律不开工）') + '</div>';
        const sc = vm.selfCheck || {};
        const probs = sc.problems || [];
        h += '<div class="bk-self' + (probs.length ? ' bk-self-bad' : '') + '">' +
            (probs.length ? ('自检 ' + String(probs.length) + ' 项：' + esc(probs.slice(0, 3).join('；'))) : ('自检通过（范围维度 ' + String(sc.dims) + ' / 分面 ' + String(sc.scopes) + ' / 迁移步 ' + String(sc.migrations) + ' / schema v' + String(sc.schema) + '）')) +
            '</div>';
        if (vm.flash) h += '<div class="bk-flash' + (vm.flashBad ? ' bk-flash-bad' : '') + '">' + esc(vm.flash) + '</div>';
        return h + '</div>';
    }
    _range(vm) {
        let h = '<div class="bk-box"><h3>导出范围（四维取交集；不选则不限制）</h3>';
        for (const dim of (vm.dims || [])) {
            const values = (vm.dimValues && vm.dimValues[dim]) || [];
            const picked = (vm.picked && vm.picked[dim]) || [];
            h += '<div class="bk-dim"><span class="bk-dim-k">' + esc(dim) + '</span>';
            if (!values.length) h += '<span class="bk-dim-empty">本机读不到这一维的可选值</span>';
            for (const v of values) {
                const on = picked.indexOf(v) >= 0;
                h += '<button class="bk-chip' + (on ? ' bk-chip-on' : '') + '" data-bk-dim="' + esc(dim) + '" data-bk-val="' + esc(v) + '">' + esc(v) + '</button>';
            }
            h += '</div>';
        }
        return h + '</div>';
    }
    _plan(vm) {
        let h = '<div class="bk-box"><h3>导入计划（导入前不改现有数据）</h3>';
        h += '<div class="bk-plan">' + esc(vm.planLine) + '</div>';
        h += '<div class="bk-note">冲突处置：';
        for (const mode of ['keep', 'overwrite', 'skip']) {
            const label = mode === 'keep' ? '保留本机' : (mode === 'overwrite' ? '用包覆盖' : '跳过冲突');
            h += '<button class="bk-chip' + (vm.onConflict === mode ? ' bk-chip-on' : '') + '" data-bk-conflict="' + esc(mode) + '">' + esc(label) + '</button>';
        }
        h += '（默认保留本机；逐字相同的条目一律不写）</div>';
        if (vm.identical) h += '<div class="bk-note">逐字相同 ' + String(vm.identical) + ' 条：重复导入不产生任何写入（幂等）</div>';
        for (const r of (vm.planRows || [])) {
            const cls = r.state === 'conflict' ? ' bk-row-conflict' : (r.state === 'rejected' ? ' bk-row-bad' : '');
            h += '<div class="bk-row' + cls + '"><span class="bk-row-k">' + esc(String(STATE_LABEL[r.state] || r.state)) + '</span>'
                + '<span class="bk-row-v">' + esc(r.key) + ' · ' + esc(String(r.scope)) + (r.app ? (' · ' + esc(r.app)) : '') + ' · ' + esc(String(r.why || '')) + '</span></div>';
        }
        if (vm.undo) {
            h += '<div class="bk-note">撤销清单 ' + String(vm.undo.count) + ' 项：' + esc(vm.undo.note) + '</div>';
        }
        h += '<div class="bk-acts">';
        h += '<button class="bk-btn" data-bk-act="export">导出包（预览读数）</button>';
        h += '<button class="bk-btn" data-bk-act="preview">预览导入（只读）</button>';
        h += '<button class="bk-btn bk-btn-go" data-bk-act="commit">确认导入</button>';
        h += '<button class="bk-btn" data-bk-act="undo">撤销本次导入</button>';
        h += '</div></div>';
        return h;
    }
    /**
     * [v4.99.8 · R11-X4] 分享与迁移审阅面：起草 / 收件人视角 / 撤回留痕。
     *   三件事都是**读得出与读不出分两句**（台账读不到就明说读不到，不画成「没分享过」）。
     *   五态授权（全文 / 遮蔽 / 无权 / 过期 / 撤回）的文案全部来自桥的 `label` ——
     *   本视图**不写任何一个授权态字面量**，写一个就是第二份口径。
     */
    _share(vm) {
        const s = vm.share || {};
        let h = '<div class="bk-box bk-share"><h3>分享与迁移审阅（先看收件人看到什么，再决定发不发）</h3>';
        h += '<div class="bk-note">' + esc(s.text || '') + '</div>';
        if (s.flash) h += '<div class="bk-flash' + (s.flashBad ? ' bk-flash-bad' : '') + '">' + esc(s.flash) + '</div>';
        if (s.empty) h += '<div class="bk-note">这个会话还没起草过分享。</div>';
        for (const r of (s.rows || [])) {
            h += '<div class="bk-row' + (r.pick ? ' bk-row-picked' : '') + (r.revoked ? ' bk-row-revoked' : '') + '">' +
                '<span class="bk-row-k">' + esc(r.id) + '</span>' +
                '<span class="bk-row-v">' + esc(r.snippet || '') + ' · ' + esc(r.line || '') + '</span>' +
                '<button class="bk-chip" data-bk-shareact="pick" data-bk-share="' + esc(r.id) + '">看这份</button>' +
                '<button class="bk-chip" data-bk-shareact="revoke" data-bk-share="' + esc(r.id) + '">撤回</button>' +
                '</div>';
        }
        /* 收件人选择：只列这份草案的受众 —— 名单之外的人本来就没授权，列出来会让人以为能给他看。 */
        const audience = s.audience || [];
        if (s.pick && audience.length) {
            h += '<div class="bk-note">按收件人看：';
            for (const who of audience) {
                h += '<button class="bk-chip" data-bk-shareact="viewer" data-bk-viewer="' + esc(who) + '">' + esc(who) + '</button>';
            }
            h += '</div>';
        }
        if (s.preview) {
            h += '<div class="bk-note">收件人视角 · ' + esc(s.preview.viewer || '（未选）') + '：' + esc(s.preview.label || '') + '</div>';
            /* 只有 readable 时才画内容：不可读却画一行空白，等于让用户以为「他什么都没看到」。 */
            if (s.preview.readable) {
                h += '<div class="bk-row bk-row-hear"><span class="bk-row-k">他会看到</span><span class="bk-row-v">' + esc(s.preview.content || '') + '</span></div>';
                /* [v4.99.8 · R11-X4] 「记他读过了」是真写盘的一步，与「看他会看到什么」分开：
                 *   没有这个入口，「撤回前已读 N 人」这句留痕在界面上永远是 0 人。
                 */
                h += '<button class="bk-chip" data-bk-shareact="read" data-bk-share="' + esc(s.pick || '') + '" data-bk-reader="' + esc(s.preview.viewer || '') + '">记他读过了</button>';
            }
            if (s.preview.masked) h += '<div class="bk-note">敏感处已遮蔽 —— 他看到的与你写的**不是同一份**</div>';
            if (s.preview.why) h += '<div class="bk-note">判据原话：' + esc(s.preview.why) + '</div>';
        }
        /* [v4.99.8 · R11-X4] 创作者包计划：审过才画。被安全阻断时**不画成警告色**，
         *   而是明确的「装不了」—— 与「缺依赖能装」是两句不同的话（同一处口径在桥里）。 */
        if (s.bundle) {
            h += '<div class="bk-row' + (s.bundle.blocked ? ' bk-row-revoked' : '') + '">' +
                '<span class="bk-row-k">创作者包</span>' +
                '<span class="bk-row-v">' + esc(s.bundle.label || '') + '</span></div>';
        }
        const sc = s.selfCheck || {};
        const probs = sc.problems || [];
        h += '<div class="bk-self' + (probs.length ? ' bk-self-bad' : '') + '">' +
            (probs.length ? ('授权自检 ' + String(probs.length) + ' 项：' + esc(probs.slice(0, 3).join('；'))) : '授权自检通过（三级范围 / 五态授权）') +
            '</div>';
        h += '<div class="bk-acts">';
        h += '<button class="bk-btn bk-btn-go" data-bk-shareact="draft">起草一份分享（示例草案）</button>';
        /* 创作者包审阅走同一族动作（失败回执来源相同：都是「本 App 调内核拿读数」）。
         *   与上面那份示例草案一样是示例包 —— 真包体由宿主给，本面不自己造包。 */
        h += '<button class="bk-btn" data-bk-shareact="bundle">审阅一个创作者包（示例包）</button>';
        h += '</div></div>';
        return h;
    }
    _html(vm) {
        let h = '<div class="bk-wrap">';
        h += this._head(vm);
        h += this._range(vm);
        h += this._plan(vm);
        h += this._undo(vm);
        h += this._handoff(vm);
        h += this._snap(vm);
        h += this._full(vm);
        h += this._machine(vm);
        h += this._growth(vm);
        h += this._share(vm);
        h += '</div>';
        return h;
    }
    /**
     * [P4-16] 包的交接面：这份包怎么带走、别人给的包怎么贴回来。
     *   两侧刻意分成两块而不是合成一个输入框：**导出的文本是只读的**（它是产物），
     *   贴回来的文本是可改的（它是输入）—— 混成一个框，用户会以为自己改的是「要导出的那份」。
     *   ★ 屏上那份导出文本是**截断预览**：真文本在 App 里（复制按钮取的是 App 里那一份），
     *     因为一份备份可能有几十万字，整个塞进 DOM 会把界面拖死。
     */
    _handoff(vm) {
        const h2 = vm.handoff || {};
        let h = '<div class="bk-box bk-handoff"><h3>带着走 / 贴回来（导出之后包能离开这台机）</h3>';
        h += '<div class="bk-note">' + esc(h2.exportLine || '') + '</div>';
        if (h2.ready) {
            h += '<pre class="bk-handoff-text" data-bk-handoff-text>' + esc(String(h2.text || '').slice(0, 300)) + '</pre>';
            h += '<div class="bk-note">上面只是开头一段（共 ' + String(h2.chars) + ' 字符 / ' + String(h2.entries) + ' 键）；复制按钮拿的是完整那段。</div>';
        } else {
            h += '<pre class="bk-handoff-text" data-bk-handoff-text></pre>';
        }
        h += '<div class="bk-acts">';
        h += '<button class="bk-btn bk-btn-go" data-bk-hact="copy">复制可带走的文本</button>';
        h += '</div>';
        h += '<div class="bk-note">把一段备份文本贴回这里（可以是本机导出的，也可以是别的机／别的日子导出的）：</div>';
        h += '<textarea class="bk-paste" data-bk-paste rows="4" spellcheck="false">' + esc(String(h2.pasteRaw || '')) + '</textarea>';
        h += '<div class="bk-note' + (h2.pasteBad ? ' bk-note-bad' : '') + '">' + esc(h2.pasteLine || '') + '</div>';
        if (h2.pasteHead) h += '<div class="bk-note">这段开头：' + esc(h2.pasteHead) + '</div>';
        h += '<div class="bk-acts">';
        h += '<button class="bk-btn" data-bk-hact="judge">判这段包</button>';
        h += '<button class="bk-btn" data-bk-hact="preview"' + (h2.pasteUsable ? '' : ' disabled') + '>按这段预览导入（只读）</button>';
        h += '<button class="bk-btn" data-bk-hact="commit"' + (h2.pasteUsable ? '' : ' disabled') + '>按这段确认导入</button>';
        h += '</div>';
        h += '<div class="bk-note">按这段导入走的是同一条咽喉链路（迁移 → 计划 → 冲突处置 → 撤销），不是第二条导入路。</div>';
        h += '</div>';
        return h;
    }
    /**
     * [v4.96.0 · R11-O3 第二批] 恢复快照面：拍点 / 差异 / 选择性还原（与包面同一屏的下半段）。
     *   四件事都是**读得出与读不出分两句**：台账读不出就明说读不出，不画成「没有恢复点」。
     */
    _snap(vm) {
        const s = vm.snap || {};
        let h = '<div class="bk-box bk-snap"><h3>恢复快照（拍点 → 差异 → 只还原选中的键）</h3>';
        h += '<div class="bk-note">' + esc(s.text || '') + '</div>';
        if (s.flash) h += '<div class="bk-flash' + (s.flashBad ? ' bk-flash-bad' : '') + '">' + esc(s.flash) + '</div>';
        if (s.empty) h += '<div class="bk-note">还没有拍过恢复点。</div>';
        for (const r of (s.rows || [])) {
            h += '<div class="bk-row' + (r.picked ? ' bk-row-picked' : '') + '">' +
                '<span class="bk-row-k">' + esc(r.label) + '</span>' +
                '<span class="bk-row-v">' + esc(r.id) + ' · ' + String(r.keyCount) + ' 键</span>' +
                '<button class="bk-chip" data-bk-snapact="diff" data-bk-snap="' + esc(r.id) + '">比差异</button>' +
                '<button class="bk-chip" data-bk-snapact="restore" data-bk-snap="' + esc(r.id) + '">还原变更键</button>' +
                '</div>';
        }
        if (s.diff) {
            /* [v4.156.0 · R21-X8] line 已含「「恢复点名」：」头（桥的唯一实现），这里不再重复；
             *   名单优先用桥翻好的人话 app 名（未登记键桥会如实给原键名）。 */
            h += '<div class="bk-note">' + esc(s.diff.line) + '</div>';
            const nm = s.diff.names || {};
            if ((s.diff.modified || []).length) h += '<div class="bk-row"><span class="bk-row-k">变更</span><span class="bk-row-v">' + esc(((nm.modified && nm.modified.length) ? nm.modified : s.diff.modified).join('、')) + '</span></div>';
            if ((s.diff.added || []).length) h += '<div class="bk-row"><span class="bk-row-k">新增</span><span class="bk-row-v">' + esc(((nm.added && nm.added.length) ? nm.added : s.diff.added).join('、')) + '</span></div>';
            if ((s.diff.removed || []).length) h += '<div class="bk-row"><span class="bk-row-k">移除</span><span class="bk-row-v">' + esc(((nm.removed && nm.removed.length) ? nm.removed : s.diff.removed).join('、')) + '</span></div>';
        }
        if (s.inspect) h += '<div class="bk-note">' + esc(s.inspect.text) + '</div>';
        h += '<div class="bk-acts">';
        h += '<button class="bk-btn bk-btn-go" data-bk-snapact="capture">拍一个恢复点</button>';
        h += '<button class="bk-btn" data-bk-snapact="inspect">体检最近一个包</button>';
        h += '</div></div>';
        return h;
    }
    /**
     * [R28-EO1] 整机备份面：清单 / 导出 / 判贴回来的包 / 比增量 / 点名回滚。
     * 【分工写死】判定全在 apps/backupdesk/full-backup-face.js，本卡只渲染读数与转发四个动作。
     * 【导出文本只显示开头一段】一份整机备份可能有几十万字，整份塞进 DOM 会把界面拖死；
     *   完整那份在 App 里（`_fullExport`），校验和与字符数是它的真实读数。
     */
    _full(vm) {
        const f = vm.full || {};
        let h = '<div class="bk-box bk-full"><h3>整机备份（清单 / 导出 / 验 / 增量 / 回滚）</h3>';
        h += '<div class="bk-note">' + esc(f.line || '') + '</div>';
        if (f.keys) {
            h += '<div class="bk-note">这份清单里 ' + String(f.keys) + ' 键 / ' + String(f.bytes) + ' 字节；同一份数据导出两次逐字节相同（hash 只认内容，不认时间）</div>';
        } else {
            h += '<div class="bk-note bk-note-bad">清单是空的：一个键都没取到（这不等于「备份没问题」）</div>';
        }
        for (const r of (f.rows || [])) {
            h += '<div class="bk-row"><span class="bk-row-k">' + esc(r.key) + '</span>' +
                '<span class="bk-row-v">' + String(r.bytes) + ' 字节 · ' + esc(r.hash) + '</span></div>';
        }
        if (f.exportReady) {
            h += '<pre class="bk-handoff-text">' + esc(f.exportHead || '') + '</pre>';
            h += '<div class="bk-note">完整包共 ' + String(f.exportChars) + ' 字符；信封摘要 ' + esc(f.exportHash) + '</div>';
        }
        if (f.importInfo) {
            h += '<div class="bk-note' + (f.importInfo.ok ? '' : ' bk-note-bad') + '">贴回来的包：' + esc(f.importInfo.line) + '</div>';
            if (f.importInfo.ok) h += '<div class="bk-note">验过了但没有写：本卡不提供「一键覆盖」（要写就回上面用恢复点还原）</div>';
        }
        if (f.inc) h += '<div class="bk-note">增量（对照 ' + esc(f.inc.label || '') + '）：' + esc(f.inc.line) + '</div>';
        if (f.flash) h += '<div class="bk-flash' + (f.flashBad ? ' bk-flash-bad' : '') + '">' + esc(f.flash) + '</div>';
        h += '<textarea class="bk-paste" data-bk-fullpaste rows="3" spellcheck="false">把一段整机备份贴回这里（会先验：版本 / 数据摘要 / 信封摘要 / 清单逐行）</textarea>';
        h += '<div class="bk-acts">';
        h += '<button class="bk-btn bk-btn-go" data-bk-fullact="export">导出整机备份</button>';
        h += '<button class="bk-btn" data-bk-fullact="judge">判贴回来的包</button>';
        h += '</div>';
        h += '<div class="bk-acts">';
        const snaps = (vm.snap && Array.isArray(vm.snap.rows)) ? vm.snap.rows.slice(0, 3) : [];
        for (const r of snaps) {
            h += '<button class="bk-chip" data-bk-fullact="inc" data-bk-fullsnap="' + esc(r.id) + '">比增量：' + esc(r.label) + '</button>';
            h += '<button class="bk-chip" data-bk-fullact="rollback" data-bk-fullsnap="' + esc(r.id) + '">回滚到：' + esc(r.label) + '</button>';
        }
        if (!snaps.length) h += '<div class="bk-note">还没有恢复点可以比增量 / 回滚（先在上面拍一个）。</div>';
        h += '</div>';
        h += '<div class="bk-note">回滚必须点名一个恢复点（不会自动挑「最近那个」）；写盘走的是「还原变更键」同一条路，写后回读。</div>';
        h += '</div>';
        return h;
    }
    /**
     * [R25-X2] 时光机卡片：选一个恢复点 → 看那一刻的手机长什么样。
     * ★ 只读：这一面没有任何写动作（没有 setItem / writeReceipt / 提交按钮），
     *   连「还原」都不在这里 —— 还原在上一张卡（那是会写盘的另一个动作，别有歧义）。
     */
    _machine(vm) {
        const m = vm.machine || {};
        let h = '<div class="bk-box bk-machine"><h3>时光机（回到某个恢复点，看当时的手机）</h3>';
        h += '<div class="bk-note">' + esc(m.badge || '') + '</div>';
        if (!m.readable) {
            h += '<div class="bk-note bk-self-bad">' + esc('恢复点台账读不到（' + String(m.why || '') + '）—— 这是「读不出」，不是「没历史」') + '</div>';
        } else if (!(m.moments || []).length) {
            h += '<div class="bk-note">还没有恢复点可回放（先在上面那张卡里拍一个）。</div>';
        } else {
            h += '<div class="bk-acts">';
            for (const p of m.moments) {
                h += '<button class="bk-chip" data-bk-tm="' + esc(String(p.at)) + '">' + esc(p.label) + ' · ' + esc(new Date(p.at).toISOString().slice(0, 16).replace('T', ' ')) + '</button>';
            }
            h += '</div>';
        }
        if (m.text) h += '<div class="bk-note">' + esc(m.text) + '</div>';
        for (const r of (m.rows || [])) {
            h += '<div class="bk-row"><span class="bk-row-k">' + esc(r.label) + '</span>' +
                '<span class="bk-row-v" data-bk-face="' + esc(r.key) + '">' + esc(r.text) + '</span>' +
                '<span class="bk-row-v">' + esc(r.state) + '</span></div>';
        }
        if (m.rows && m.rows.length) {
            h += '<div class="bk-note" data-bk-tm-verdict="1">' + esc(this._verdictLine(m.verdict)) + '</div>';
        }
        return h + '</div>';
    }
    /**
     * [R25-O6] 占用面：谁在占（按字节排序）、归属不明的单列、清理差异预览（只预览不执行）。
     *   四件事都**不塌**：读不到不画 0、归属不明不摊进 App、预览必写「会失去什么」、
     *   没有基线就说没有基线（不拿 0 当基线）。
     */
    _growth(vm) {
        const g = vm.growth || {};
        let h = '<div class="bk-box bk-growth"><h3>占用（谁在占盘 / 排序 / 清理差异预览）</h3>';
        h += '<div class="bk-acts"><button class="bk-chip" data-bk-grow="measure">测一次（只读）</button></div>';
        h += '<div class="bk-note">' + esc(g.text || "") + '</div>';
        if (g.basis) h += '<div class="bk-note">口径：' + esc(g.basis) + '</div>';
        if (g.state === "ok") {
            h += '<div class="bk-note">合计 <span data-bk-grow-total="1">' + esc(String(g.totalBytes)) + '</span> 字节 / ' + esc(String(g.totalKeys)) + ' 条键</div>';
            for (const r of (g.rows || [])) {
                h += '<div class="bk-row" data-bk-grow-row="1"><span class="bk-row-k">' + esc(r.label) + '</span>' +
                    '<span class="bk-row-v">' + esc(String(r.bytes)) + ' 字节 · ' + esc(String(r.count)) + ' 条</span></div>';
            }
            if (g.unmapped && g.unmapped.count) {
                h += '<div class="bk-note bk-self-bad">' + esc(g.unmapped.label + '：' + String(g.unmapped.count) + ' 条 / ' + String(g.unmapped.bytes) + ' 字节（单列，不摊进任何 App）') + '</div>';
            }
            if ((g.unreadable || []).length) {
                h += '<div class="bk-note bk-self-bad">' + esc('有 ' + String(g.unreadable.length) + ' 条键读失败（不是空值）：' + g.unreadable.join(', ')) + '</div>';
            }
        }
        const pv = g.preview;
        if (pv) {
            h += '<div class="bk-note">清理差异预览（applied=' + (pv.applied ? 'true' : 'false') + ' · 只预览不执行）：' + esc(pv.text || '') + '</div>';
            for (const it of (pv.items || [])) {
                h += '<div class="bk-row"><span class="bk-row-k">' + esc(it.label) + '</span>' +
                    '<span class="bk-row-v">' + esc(it.text) + '</span></div>';
                h += '<div class="bk-note">会失去：' + esc(it.loss || '') + '（' + esc(it.recoverable ? '可再生成' : '删了不会自己长回来') + '）</div>';
            }
        }
        h += '<div class="bk-note" data-bk-grow-verdict="1">' + esc(this._growVerdictLine(g.verdict)) + '</div>';
        return h + '</div>';
    }
    /** 占用面的读回结论：三态各自成句，unknown 不说成「一致」。 */
    _growVerdictLine(v) {
        if (!v) return '读回对拍：还没有测量过';
        if (v.state === 'same') return v.text;
        if (v.state === 'mismatch') return v.text;
        return '读回对拍：判不出（' + String(v.reason || '') + '）—— 这不等于一致';
    }
    /** 读回对拍的结论行：三态各自成句，unknown 不说成「一致」。 */
    _verdictLine(v) {
        if (!v) return '读回对拍：还没有回放面';
        if (v.verdict === 'same') return '读回对拍：屏上四行与内核投影逐字一致';
        if (v.verdict === 'mismatch') return '读回对拍：不一致 ' + String((v.diffs || []).length) + ' 处';
        return '读回对拍：判不出（' + String(((v.diffs || [])[0] || {}).why || '') + '）';
    }
    /**
     * [R28-EO7] 撤销栈面：六件都在屏上有一行。
     *   屏上不给「部分撤销」按钮：一档到底（整笔 / 单面 / 单键）是会改变「这一笔还算不算一整笔」
     *     的动作，它必须在回执里被说出来（undoApply 的返回值），而不是藏在一个小按钮背后。
     *   不能撤的笔**也画出来**并写明为什么（过期 / 被改过 / 没记旧值）——
     *     只画能撤的，用户会以为「那一笔根本没发生过」。
     */
    _undo(vm) {
        const u = vm.undo || {};
        let h = '<div class="bk-box" data-bk-undobox="1"><h3>撤销栈（跨 App · ' + esc(String(u.ttlMin || 30)) + ' 分钟窗）</h3>';
        h += '<div class="bk-reads" data-bk-unline="1">' + esc(String(u.line || '撤销栈读数还没取到')) + '</div>';
        if (u.flash) h += '<div class="bk-flash' + (u.flashBad ? ' bk-flash-bad' : '') + '" data-bk-unflash="1">' + esc(String(u.flash)) + '</div>';
        h += '<div class="bk-note">这一面读的是真的栈：每次「真写过键」的导入记成一笔。' +
            '能撤的先看窗口（' + esc(String(u.ttlMin || 30)) + ' 分钟），再看这一笔的键有没有被后来的人改过 —— 改过就不撤，撤了会吃掉别人的修改。</div>';
        const rows = u.rows || [];
        if (!rows.length) {
            h += '<div class="bk-note" data-bk-unempty="1">现在没有一笔可撤的写入。（若这一行是「读不到」，那与「没撤过」不是同一件事 —— 上一行的口径以它为准。）</div>';
            return h + '</div>';
        }
        for (const r of rows) {
            h += '<div class="bk-row" data-bk-unrow="' + esc(r.id) + '">';
            h += '<span class="bk-row-k">' + esc(r.label) + '</span>';
            h += '<span class="bk-row-v">' + esc(String(r.keys) + ' 键 · 会话 ' + String(r.chat) + ' / 全局 ' + String(r.global) + ' · ' + r.ageText) + '</span>';
            h += '<span class="bk-chip' + (r.canUndo ? '' : ' bk-chip-on') + '">' + esc(this._undoStateLabel(r.state)) + '</span>';
            if (r.canUndo) h += '<button class="bk-chip" data-bk-unact="undo" data-bk-unid="' + esc(r.id) + '">撤这一笔</button>';
            if (r.canRedo) h += '<button class="bk-chip" data-bk-unact="redo" data-bk-unid="' + esc(r.id) + '">重做</button>';
            h += '</div>';
            h += '<div class="bk-note">' + esc(r.expiryText)
                + (r.state === 'blocked' ? (' · ' + esc(r.conflictText)) : '')
                + (r.state === 'no-previous' ? ' · 这一笔里有覆盖写入却没记下旧值 —— 撤不回原样，不冒充能撤' : '')
                + '</div>';
        }
        return h + '</div>';
    }
    /** 六态各自成句（不许塌成「不能撤」一句）。 */
    _undoStateLabel(state) {
        if (state === 'undoable') return '现在能撤';
        if (state === 'undone') return '已撤（可重做）';
        if (state === 'expired') return '过期了';
        if (state === 'blocked') return '被改过 · 不给撤';
        if (state === 'no-previous') return '没记旧值';
        if (state === 'empty') return '这一笔没记写入';
        return '状态不明（' + String(state || '') + '）';
    }
    _bind(el) {
        const self = this;
        el.querySelectorAll('[data-bk-dim]').forEach(function (b) {
            b.addEventListener('click', function () { self.app.setDim(b.getAttribute('data-bk-dim'), b.getAttribute('data-bk-val')); });
        });
        el.querySelectorAll('[data-bk-conflict]').forEach(function (b) {
            b.addEventListener('click', function () { self.app.setConflict(b.getAttribute('data-bk-conflict')); });
        });
        el.querySelectorAll('[data-bk-act]').forEach(function (b) {
            b.addEventListener('click', function () { self.app.act(b.getAttribute('data-bk-act')); });
        });
        /* [R28-EO7] 撤销栈面：两个动作（撤这一笔 / 重做）。
         *   两者都走 App 的报价 + 咽喉，视图不自己判、不自己写。 */
        el.querySelectorAll('[data-bk-unact]').forEach(function (b) {
            b.addEventListener('click', function () {
                const act = b.getAttribute('data-bk-unact');
                const id = b.getAttribute('data-bk-unid');
                if (act === 'undo') self.app.undoApply(id, 'all', {});
                else if (act === 'redo') self.app.undoRedo(id);
            });
        });
        /* 快照面：四个动作一一对应 App 上的四个口，中间没有第二种转法。 */
        el.querySelectorAll('[data-bk-snapact]').forEach(function (b) {
            b.addEventListener('click', function () {
                const act = b.getAttribute('data-bk-snapact');
                const id = b.getAttribute('data-bk-snap');
                if (act === 'capture') self.app.captureSnapshot('手动恢复点');
                else if (act === 'diff') self.app.diffSnapshot(id);
                else if (act === 'restore') {
                    /* 「还原变更键」= 只还原差异里**变更**那一组：新增/移除键要么本机已没有、要么快照里没有，
                     *   一次性全量写回等于把用户后来新增的数据抹掉。要全量的人可先比差异再逐个键处理。 */
                    const d = self.app._snapDiff;
                    if (!d || d.id !== id) { self.app.diffSnapshot(id); return; }
                    const full = (d.diff.modified || []).map(function (k) { return k; });
                    self.app.restoreSnapshotKeys(id, full);
                } else if (act === 'inspect') {
                    const host = self.app.host();
                    const pack = host && host.pack ? host.pack : null;
                    self.app.inspectPayload(pack);
                }
            });
        });
        /* [R28-EO1] 整机备份面：四个动作一一对应 App 上的四个口，中间没有第二种转法。 */
        el.querySelectorAll('[data-bk-fullact]').forEach(function (b) {
            b.addEventListener('click', function () {
                const act = b.getAttribute('data-bk-fullact');
                const id = b.getAttribute('data-bk-fullsnap') || '';
                if (act === 'export') self.app.exportFullBackup();
                else if (act === 'judge') {
                    const box = el.querySelector('[data-bk-fullpaste]');
                    self.app.importFullBackup(box ? box.value : '');
                } else if (act === 'inc') self.app.incrementalFullBackup(id);
                else if (act === 'rollback') self.app.rollbackFullBackup(id);
            });
        });
        /* [R25-X2] 时光机：点一个恢复点就让 App 回放一次（只读，不写键）。
         *   点完立刻重渲染，四行换成本次回放的投影。 */
        el.querySelectorAll('[data-bk-tm]').forEach(function (b) {
            b.addEventListener('click', function () {
                self.app.replayMoment(Number(b.getAttribute('data-bk-tm')));
                self.app.render();
            });
        });
        /* 读回对拍：读的是**屏上真正显示的四个字符串**（不是再算一遍投影），
         * 算完直接改写结论行 —— 不进 render，避免渲染→读回→渲染的死循环。 */
        const faceEls = el.querySelectorAll('[data-bk-face]');
        if (faceEls.length) {
            const seen = {};
            faceEls.forEach(function (n) { seen[n.getAttribute('data-bk-face')] = n.textContent; });
            self.app.setMachineObserved(seen);
            const v = self.app.machineVerdict(seen);
            const badge = el.querySelector('[data-bk-tm-verdict]');
            if (badge) badge.textContent = self._verdictLine(v);
        }
        /* [R25-O6] 占用面：按一次「测一次」让 App 枚举全量键面（只读），然后重渲染。
         *   重渲染是必须的：数字与榜都是这次测量的结果，不重渲染就只能看到上次的。 */
        el.querySelectorAll('[data-bk-grow]').forEach(function (b) {
            b.addEventListener('click', function () {
                self.app.measureGrowth();
                self.app.render();
            });
        });
        /* 读回对拍：读**屏上真正显示的那个合计数字与行数**（不是再算一遍），
         *   算完直接改写结论行 —— 不进 render，避免渲染→读回→渲染的死循环。 */
        const growTotal = el.querySelector('[data-bk-grow-total]');
        if (growTotal) {
            const seen = {
                totalBytes: Number(String(growTotal.textContent || '').trim()),
                rows: el.querySelectorAll('[data-bk-grow-row]').length
            };
            self.app.setGrowthObserved(seen);
            const v = self.app.growthVerdict(seen);
            const line = el.querySelector('[data-bk-grow-verdict]');
            if (line) line.textContent = self._growVerdictLine(v);
        }
        /* [P4-16] 交接面：复制 / 判包 / 按这段预览 / 按这段导入。
         *   ★ 复制取的是 **App 里那一份完整文本**（屏上的是截断预览），且失败不冒充成功：
         *     没有 navigator.clipboard 就什么都不做，不弹「已复制」。 */
        const pasteEl = el.querySelector('[data-bk-paste]');
        el.querySelectorAll('[data-bk-hact]').forEach(function (b) {
            b.addEventListener('click', function () {
                const act = b.getAttribute('data-bk-hact');
                if (act === 'copy') {
                    const text = (self.app._handoff && self.app._handoff.text) ? self.app._handoff.text : '';
                    if (!text) { self.app.handoffExport(); return; }
                    try {
                        if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
                            navigator.clipboard.writeText(text).catch(function () { /* 复制失败不冒充成功 */ });
                        }
                    } catch (_e) { /* 同上：拿不到剪贴板就当没复制 */ }
                    return;
                }
                if (act === 'judge') {
                    self.app.handoffRead(pasteEl ? pasteEl.value : '');
                    return;
                }
                self.app.handoffApply(act);
            });
        });
        /* [v4.99.8 · R11-X4] 分享面：四个动作对应 App 上四个口（pick / viewer 是纯视图态，
         *   draft / revoke 走内核）。★ 「预览」不是动作 —— 选人之后就自动算，
         *   让它成一个按钮会让人以为「点了才算过一遍」。 */
        el.querySelectorAll('[data-bk-shareact]').forEach(function (b) {
            b.addEventListener('click', function () {
                const act = b.getAttribute('data-bk-shareact');
                const id = b.getAttribute('data-bk-share');
                if (act === 'pick') self.app.pickShare(id);
                else if (act === 'viewer') self.app.setShareViewer(b.getAttribute('data-bk-viewer'));
                else if (act === 'revoke') self.app.revokeShare(id, '');
                else if (act === 'read') {
                    /* 记一次已读：预览不替对方记账，这一步才记（会写盘）。 */
                    self.app.markShareRead(id, b.getAttribute('data-bk-reader'));
                }
                else if (act === 'draft') {
                    self.app.draftShare({
                        snippet: '（示例）这段内容是这段会话里的一段回忆，先看看对方会看到什么。',
                        scope: 'private_one_to_one',
                        recipients: ['对方'],
                        reshareable: false,
                    });
                } else if (act === 'bundle') {
                    /* 示例包：主题 + 规则都带、**故意不带 programs** —— 好让「缺依赖提示」
                     *   这一种形态在界面上真的出现过一次。从未出现过的话，用户第一次遇到
                     *   真包缺节目单时会以为是坏了。 */
                    self.app.planBundle({
                        name: '（示例）夜灯主题包',
                        theme: true,
                        rules: true,
                        assets: true,
                    }, { modules: ['theme', 'rules', 'programs'] });
                }
            });
        });
    }
}
