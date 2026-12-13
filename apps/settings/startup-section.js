import { numOrNull } from '../../config/num-gate.js';
/**
 * apps/settings/startup-section.js — R28-EO12 启动性能卡（设置页真正能看到的六块）
 *
 * 分工（三层不许混）：
 *   · `apps/settings/startup-face.js` —— **判定**：段 / 预算 / 超时 / 骨架 / 降级 / 报告，纯函数；
 *   · `phone/boot-skeleton.js`        —— **落 DOM**：骨架挂与撤；
 *   · 本文件                          —— **落账与出口**：把 `window.VirtualPhone._bootStartup`
 *                                        这一轮真读数画成卡，并提供一条「存一份报告回执」的真写口。
 *
 * 三条纪律：
 *   ① 读数只有一个来源：`window.VirtualPhone._bootStartup`（index.js 在核心收段后写）。
 *      本文件**不重算**预算、不自己 judge —— 重算就会有两份真源，迟早对不上；
 *   ② 没有读数就说没有：`_bootStartup` 缺字段时该块显示「没拿到」，不许补 0、不许写「达标」；
 *   ③ 写只有一条键：`sys_boot_report_receipt`（最多留 5 条）。历史键 `sys_boot_budget_history`
 *      由 index.js 独占写，本文件只读不写（两个写者会让「最近三版趋势」变成脏数据）。
 *
 * 诚实边界（页面底部也写一遍，用户能看见）：
 *   · Node 里没有排版引擎，本卡算不出真帧率，只说「段耗时」；
 *   · 段表只覆盖 `index.js` 里 `begin('core-modules')` 与 `begin('ui-modules')` 两处，
 *     段表不等于全部启动耗时；
 *   · 降级只是「读出一个档」，真跳不跳要看接线：现在生效的动作是「把两条非首屏预取推迟到首屏后」；
 *   · 没装守卫时超时一腿报 `absent`，那是「没兜过底」，不等于零超时；
 *   · 以上读数都没有真机验证。
 */
import {
    STARTUP_LEGS,
    phasesOf,
    budgetOf,
    budgetStagesOf,
    timeoutOf,
    skeletonOf,
    degradationOf,
    reportOf,
} from './startup-face.js';
/* 回执的时刻是**墙钟**（审计用，不参与剧情日期渲染）：走 time-source 的唯一墙钟口，
 *   不在 apps/ 里裸调 `Date.now()`（system-v4106 的 E2 判据盯着这件事）。 */
import { wallNow } from '../../config/time-source.js';

/** 报告回执键（本文件唯一会写的键）。 */
export const STARTUP_RECEIPT_KEY = 'sys_boot_report_receipt';
/** 跨启动历史的键（index.js 独占写，本文件只读）。 */
export const STARTUP_HISTORY_KEY = 'sys_boot_budget_history';
/** 回执最多留几条（有界，防无限长）。 */
export const STARTUP_RECEIPT_CAP = 5;

function isPlain(v) {
    return !!v && typeof v === 'object' && !Array.isArray(v);
}
function listOf(v) {
    return Array.isArray(v) ? v : [];
}
function str(v) {
    return typeof v === 'string' ? v : (v === null || v === undefined ? '' : String(v));
}
function numOr(v) {
    /* [R29 收口] 纯转发到全仓唯一实现。原写法把 [] 读成 0、true 读成 1、'  ' 读成 0，
     *   而在读数面上「没给」与「给了 0」处置相反。 */
    return numOrNull(v);
}
function esc(v) {
    return String(v).replace(/[&<>"']/g, function (c) {
        return { '&': '&#38;', '<': '&#60;', '>': '&#62;', '"': '&#34;', "'": '&#39;' }[c];
    });
}
function msText(ms) {
    const n = numOr(ms);
    return n === null ? '没读数' : (String(Math.round(n)) + ' 毫秒');
}

/**
 * 六块视图（**纯函数**：只吃 `_bootStartup` 与历史数组，不碰 DOM、不碰 storage）。
 *
 * @param {object|null} startup `window.VirtualPhone._bootStartup`
 * @param {Array|null} history `sys_boot_budget_history` 解出来的数组
 * @returns `{{state, blocks, history, line}}`
 *   `state`：`ok` / `partial`（只拿到一部分腿）/ `absent`（一条都没有）
 */
export function startupViewOf(startup, history) {
    const s = isPlain(startup) ? startup : null;
    const hist = listOf(history).filter(function (x) { return isPlain(x); });
    const blocks = [];

    /* ---- ① 段 ---- */
    const phases = s && isPlain(s.phases) ? s.phases : null;
    if (!phases) {
        blocks.push({
            key: 'phases',
            title: '段',
            rows: [],
            line: '这一轮没有段读数（不是「启动很快」：是没拿到）',
            state: 'absent'
        });
    } else {
        const rows = listOf(phases.rows).map(function (r) {
            const over = isPlain(r) && r.over === true;
            return {
                name: str(r && r.name),
                stage: str(r && r.stage) || '（对不上预算阶段）',
                ms: numOr(r && r.ms),
                count: numOr(r && r.count),
                line: str(r && r.name) + '：' + (str(r && r.stage) || '对不上阶段')
                    + ' / ' + msText(r && r.ms)
                    + (numOr(r && r.count) > 1 ? ('（记了 ' + String(r.count) + ' 次）') : '')
                    + (over ? ' / 超这一段自己的预算' : '')
            };
        });
        blocks.push({
            key: 'phases',
            title: '段',
            rows: rows,
            line: str(phases.line) || ('共 ' + String(rows.length) + ' 段'),
            state: str(phases.state) || 'ok'
        });
    }

    /* ---- ② 预算（外加上限清单） ---- */
    const budget = s && isPlain(s.budget) ? s.budget : null;
    const stageCaps = budgetStagesOf();
    if (!budget) {
        blocks.push({
            key: 'budget',
            title: '预算',
            rows: stageCaps.map(function (c) {
                return { name: c.stage, line: c.stage + '：上限 ' + msText(c.budget) + '（本轮没读数）' };
            }),
            line: '这一轮没有预算判定（不写「达标」）',
            state: 'absent'
        });
    } else {
        const rows = stageCaps.map(function (c) {
            const hit = listOf(budget.stages).filter(function (x) {
                return isPlain(x) && str(x.stage) === c.stage;
            })[0];
            const actual = hit ? numOr(hit.actual) : null;
            return {
                name: c.stage,
                line: c.stage + '：上限 ' + msText(c.budget)
                    + ' / 实际 ' + msText(actual)
                    + (actual !== null && c.budget !== null && actual > c.budget ? ' / 超' : '')
            };
        });
        blocks.push({
            key: 'budget',
            title: '预算',
            rows: rows,
            line: (str(budget.verdictText) || str(budget.verdict) || '判不了')
                + '（上限合计 ' + msText(budget.totalBudget) + '）',
            state: 'ok'
        });
    }

    /* ---- ③ 超时 ---- */
    const timeout = s && isPlain(s.timeout) ? s.timeout : null;
    if (!timeout) {
        blocks.push({
            key: 'timeout',
            title: '超时',
            rows: [],
            line: '这一轮没有守卫读数（不是「零超时」：是没装或没读到）',
            state: 'absent'
        });
    } else {
        const rows = [];
        rows.push({ name: 'state', line: '状态：' + str(timeout.state) + '（兜底预算 ' + msText(timeout.fallbackMs) + '）' });
        for (const t of listOf(timeout.timeouts)) {
            rows.push({ name: str(t && t.name), line: '超时：' + (str(t && t.name) || '(未具名)') + ' / ' + msText(t && t.ms) });
        }
        for (const f of listOf(timeout.failures)) {
            rows.push({ name: str(f && f.name), line: '失败：' + (str(f && f.name) || '(未具名)') + ' / ' + (str(f && f.why) || '没说原因') });
        }
        blocks.push({
            key: 'timeout',
            title: '超时',
            rows: rows,
            line: str(timeout.line) || '守卫没给一句话',
            state: str(timeout.state) || 'clean'
        });
    }

    /* ---- ④ 骨架 ---- */
    const skeleton = s && isPlain(s.skeleton) ? s.skeleton : null;
    const dismiss = s && isPlain(s.skeletonDismiss) ? s.skeletonDismiss : null;
    if (!skeleton) {
        blocks.push({
            key: 'skeleton',
            title: '骨架',
            rows: [],
            line: '这一轮没有骨架判定（不猜该不该出）',
            state: 'absent'
        });
    } else {
        const blocksWanted = listOf(skeleton.blocks).map(function (b) { return str(b); });
        const rows = [
            { name: 'show', line: '要不要出：' + (skeleton.show === true ? '出' : '不出') },
            { name: 'blocks', line: '出哪几块：' + (blocksWanted.length ? blocksWanted.join('、') : '一块都不出') },
            { name: 'dismissAt', line: '什么时候撤：' + (str(skeleton.dismissAt) || '没定') },
            { name: 'why', line: '依据：' + (str(skeleton.why) || '没给') }
        ];
        if (dismiss) {
            rows.push({
                name: 'dismiss',
                line: '撤销回执：' + (dismiss.removed === true ? '已撤' : ('没撤（' + str(dismiss.reason) + '）'))
                    + ' / 依据 ' + (str(dismiss.why) || '没给')
            });
        }
        blocks.push({
            key: 'skeleton',
            title: '骨架',
            rows: rows,
            line: str(skeleton.line) || '骨架面没给一句话',
            state: skeleton.show === true ? 'shown' : 'hidden'
        });
    }

    /* ---- ⑤ 降级 ---- */
    const degrade = s && isPlain(s.degradation) ? s.degradation : null;
    if (!degrade) {
        blocks.push({
            key: 'degradation',
            title: '降级',
            rows: [],
            line: '这一轮没有降级判定（不当成「正常档」）',
            state: 'absent'
        });
    } else {
        const skip = listOf(degrade.skip).map(function (x) { return str(x); });
        const rows = [
            { name: 'tier', line: '档位：' + (str(degrade.tier) || '没给') + '（' + (str(degrade.tierText) || '没说明') + '）' },
            { name: 'skip', line: '跳什么：' + (skip.length ? skip.join('、') : '什么都不跳') }
        ];
        const deferred = numOr(s && s.deferredPrefetches);
        if (deferred !== null) {
            rows.push({ name: 'deferred', line: '已推迟到首屏之后补的预取：' + String(deferred) + ' 项' });
        }
        for (const e of listOf(degrade.evidence)) {
            rows.push({ name: 'evidence', line: '依据：' + str(e) });
        }
        blocks.push({
            key: 'degradation',
            title: '降级',
            rows: rows,
            line: str(degrade.line) || '降级面没给一句话',
            state: str(degrade.tier) || 'normal'
        });
    }

    /* ---- ⑥ 报告 ---- */
    const report = s && isPlain(s.report) ? s.report : null;
    if (!report) {
        blocks.push({
            key: 'report',
            title: '报告',
            rows: [],
            line: '这一轮没有报告（不拼一份假的）',
            state: 'absent'
        });
    } else {
        blocks.push({
            key: 'report',
            title: '报告',
            rows: listOf(report.rows).map(function (r) {
                return { name: str(r && r.leg), line: str(r && r.leg) + '：' + str(r && r.v) };
            }),
            line: str(report.line) || '报告没给一句话',
            state: 'ok',
            text: str(report.text),
            schema: str(report.json && report.json.schema)
        });
    }

    /* ---- 跨启动历史（只读） ---- */
    const historyView = {
        count: hist.length,
        lastTotalMs: hist.length ? numOr(hist[hist.length - 1].totalMs) : null,
        lastClock: hist.length ? str(hist[hist.length - 1].clock) : '',
        lastVersion: hist.length ? str(hist[hist.length - 1].version) : '',
        line: hist.length
            ? ('最近 ' + String(hist.length) + ' 次启动：最后一次 ' + msText(hist[hist.length - 1].totalMs)
                + (str(hist[hist.length - 1].version) ? ('（版本 ' + str(hist[hist.length - 1].version) + '）') : '')
                + '。本卡只读这份历史，写它的是启动路径本身。')
            : '还读不到跨启动历史（不是「从来没有启动过」：是这份历史没拿到）'
    };

    const absentLegs = blocks.filter(function (b) { return b.state === 'absent'; }).length;
    const state = !s ? 'absent' : (absentLegs ? 'partial' : 'ok');
    return {
        state: state,
        blocks: blocks,
        history: historyView,
        line: state === 'absent'
            ? '这一轮启动读数一条都没有（不是「启动很快」）'
            : (state === 'partial'
                ? ('六块里 ' + String(absentLegs) + ' 块没拿到读数（其余是真读数）')
                : '六块都拿到了读数')
    };
}

/**
 * 一条报告回执（**纯函数**）：只留判据、时间、版本与几条关键结论。
 * 为什么不存整份报告：回执是用来「事后追一次启动」的，不是日志倾倒。
 *
 * @param {object|null} report `reportOf(...)` 的返回
 * @param {number} at 毫秒时间戳
 * @returns `{at, version, verdict, totalMs, tier, timeoutState, skeletonBlocks, schema}`
 */
export function startupReceiptRow(report, at) {
    const r = isPlain(report) ? report : {};
    const j = isPlain(r.json) ? r.json : {};
    return {
        at: numOr(at),
        version: str(j.version),
        verdict: str(j.budgetVerdict) || 'unknown',
        totalMs: numOr(j.totalMs),
        tier: str(j.degradation) || 'unknown',
        timeoutState: str(j.timeoutState) || 'unknown',
        skeletonBlocks: listOf(j.skeleton && j.skeleton.blocks).map(function (b) { return str(b); }),
        schema: str(j.schema) || 'phone-startup-report@1'
    };
}

/**
 * 合并回执（**纯函数**）：新的在前，超过上限从尾部丢，且说清丢了几个。
 *
 * @param {Array} rows 已有回执
 * @param {object} row 新回执
 * @param {number} [cap]
 * @returns `{{rows, dropped}}`
 */
export function startupReceiptMerge(rows, row, cap) {
    const limit = numOr(cap) === null ? STARTUP_RECEIPT_CAP : Math.max(1, Math.floor(numOr(cap)));
    const list = listOf(rows).filter(function (x) { return isPlain(x); });
    const next = [row].concat(list);
    let dropped = 0;
    while (next.length > limit) {
        next.pop();
        dropped += 1;
    }
    return { rows: next, dropped: dropped };
}

/** 读回执（storage 读失败一律当「读不到」，不当成「没有回执」）。 */
export function startupReceiptRead(storage) {
    try {
        if (!storage || typeof storage.get !== 'function') {
            return { state: 'unreadable', rows: [], reason: 'no-storage' };
        }
        const raw = storage.get(STARTUP_RECEIPT_KEY);
        if (raw === null || raw === undefined || raw === '') return { state: 'empty', rows: [], reason: '' };
        const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
        const rows = listOf(parsed).filter(function (x) { return isPlain(x); });
        return { state: rows.length ? 'ok' : 'empty', rows: rows, reason: '' };
    } catch (error) {
        return { state: 'unreadable', rows: [], reason: 'threw:' + String((error && error.message) || error) };
    }
}

/**
 * 存一条回执（本文件**唯一**的真写口）。
 * @returns `{ok, state, saved, dropped, reason}`
 */
export function startupReceiptSave(storage, report, at) {
    const row = startupReceiptRow(report, at);
    if (!row.at) return { ok: false, state: 'no-time', saved: 0, dropped: 0, reason: 'at-required' };
    let prev = { state: 'empty', rows: [] };
    try {
        prev = startupReceiptRead(storage);
    } catch (_e) {
        prev = { state: 'unreadable', rows: [] };
    }
    /* 读不到就不写：读失败时覆盖写会把旧回执整批抹掉（等于替读失败签字）。 */
    if (prev.state === 'unreadable') {
        return { ok: false, state: 'unreadable', saved: 0, dropped: 0, reason: prev.reason || 'read-failed' };
    }
    if (!storage || typeof storage.set !== 'function') {
        return { ok: false, state: 'no-storage', saved: 0, dropped: 0, reason: 'no-storage' };
    }
    const merged = startupReceiptMerge(prev.rows, row);
    try {
        const w = storage.set(STARTUP_RECEIPT_KEY, JSON.stringify(merged.rows));
        if (w && typeof w.catch === 'function') w.catch(function () { /* 落盘失败在下次读时自然显形 */ });
    } catch (error) {
        return { ok: false, state: 'write-failed', saved: 0, dropped: merged.dropped, reason: 'threw:' + String((error && error.message) || error) };
    }
    return { ok: true, state: 'saved', saved: merged.rows.length, dropped: merged.dropped, reason: '' };
}

/* ---------------------------------------------------------------- 挂载 */
/**
 * 把启动卡挂进设置页（`#tab-general`）。幂等：重复挂只更新不叠加。
 *
 * @param {Element} root 设置页根
 * @param {object} storage 存储（只用来读历史、写回执）
 * @param {{win?:object, startup?:object}} [opts]
 */
export function mountStartupSection(root, storage, opts) {
    const host = root && typeof root.querySelector === 'function' ? root.querySelector('#tab-general') : null;
    if (!host) return null;
    const doc = host.ownerDocument;
    if (!doc || typeof doc.createElement !== 'function') return null;
    const o = isPlain(opts) ? opts : {};
    const win = o.win || doc.defaultView || null;
    const existing = typeof host.querySelector === 'function' ? host.querySelector('[data-startup-section]') : null;
    if (existing && typeof existing.remove === 'function') existing.remove();

    const readStartup = function () {
        if (isPlain(o.startup)) return o.startup;
        const vp = win && win.VirtualPhone ? win.VirtualPhone : null;
        return vp && isPlain(vp._bootStartup) ? vp._bootStartup : null;
    };
    const readHistory = function () {
        try {
            if (!storage || typeof storage.get !== 'function') return [];
            const raw = storage.get(STARTUP_HISTORY_KEY);
            const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
            return listOf(parsed).filter(function (x) { return isPlain(x); });
        } catch (_e) {
            return [];
        }
    };

    const section = doc.createElement('section');
    section.className = 'setting-section';
    section.setAttribute('data-startup-section', 'true');
    host.appendChild(section);

    const render = function (note) {
        const startup = readStartup();
        const view = startupViewOf(startup, readHistory());
        const receipts = startupReceiptRead(storage);
        const blockHtml = view.blocks.map(function (b) {
            const head = '<h4 style="margin:10px 0 4px;font-size:13px;">' + esc(b.title) + ' · ' + esc(b.state) + '</h4>';
            const rows = b.rows.length
                ? ('<ul style="margin:0;padding-left:18px;font-size:12px;line-height:1.6;">'
                    + b.rows.map(function (r) { return '<li>' + esc(r.line) + '</li>'; }).join('')
                    + '</ul>')
                : '<p class="setting-desc" style="margin:0;">（这一块没有逐行读数）</p>';
            const line = '<p class="setting-desc" style="margin:4px 0 0;">' + esc(b.line) + '</p>';
            const pre = b.text
                ? ('<pre data-startup-report-text style="white-space:pre-wrap;font-size:11px;line-height:1.5;background:#11141a;color:#cfd6e4;padding:8px;border-radius:8px;margin:6px 0 0;">' + esc(b.text) + '</pre>')
                : '';
            return '<div data-startup-block="' + esc(b.key) + '">' + head + rows + line + pre + '</div>';
        }).join('');

        const receiptLine = receipts.state === 'ok'
            ? ('已存 ' + String(receipts.rows.length) + ' 条回执，最近一条：'
                + esc(String(receipts.rows[0].version || '（没版本）')) + ' / '
                + esc(String(receipts.rows[0].verdict || 'unknown')) + ' / '
                + esc(String(receipts.rows[0].tier || 'unknown')))
            : (receipts.state === 'unreadable'
                ? ('回执读不到（' + esc(receipts.reason) + '）—— 不当成「没有回执」')
                : '还没有存过回执');

        section.innerHTML = '<h3>启动性能 · R28-EO12</h3>'
            + '<p class="setting-desc">六块：段 / 预算 / 超时 / 骨架 / 降级 / 报告。读数来自这一轮真启动（'
            + esc(view.state) + '）。</p>'
            + '<p class="setting-desc" style="margin:0 0 6px;">' + esc(view.line) + '</p>'
            + blockHtml
            + '<div data-startup-block="history"><h4 style="margin:10px 0 4px;font-size:13px;">跨启动历史 · 只读</h4>'
            + '<p class="setting-desc" style="margin:0;">' + esc(view.history.line) + '</p></div>'
            + '<div style="display:flex;gap:8px;flex-wrap:wrap;margin:10px 0 0;">'
            + '<button type="button" data-startup-copy>复制报告文本</button>'
            + '<button type="button" data-startup-save>存一份报告回执</button>'
            + '</div>'
            + '<p role="status" aria-live="polite" data-startup-status style="font-size:12px;margin:6px 0 0;">'
            + esc(note || receiptLine) + '</p>'
            + '<p class="setting-desc" style="margin:8px 0 0;">诚实边界：Node 里没有排版引擎，本卡算不出真帧率，只说段耗时；'
            + '段表只覆盖 core-modules 与 ui-modules 两处 begin，段表不等于全部启动耗时；'
            + '降级只是读出一个档，真生效的动作目前是「把两条非首屏预取推迟到首屏之后」；'
            + '没装守卫时超时一腿报 absent，那是没兜过底，不等于零超时；以上读数都没有真机验证。</p>';

        const statusEl = section.querySelector('[data-startup-status]');
        const say = function (text) { if (statusEl) statusEl.textContent = text; };

        const copyBtn = section.querySelector('[data-startup-copy]');
        if (copyBtn) {
            copyBtn.addEventListener('click', function () {
                const startup2 = readStartup();
                const rep = startup2 && isPlain(startup2.report) ? startup2.report : null;
                const text = rep && rep.text ? String(rep.text) : '';
                if (!text) { say('这一轮没有报告文本，复制不了（不拼一份假的）'); return; }
                try {
                    const nav = win && win.navigator ? win.navigator : null;
                    if (nav && nav.clipboard && typeof nav.clipboard.writeText === 'function') {
                        nav.clipboard.writeText(text).then(function () { say('报告文本已复制'); }, function () { say('复制被拒（浏览器没给剪贴板权限）'); });
                    } else {
                        say('这个环境没有剪贴板接口，报告文本在「报告」块里可以直接选中');
                    }
                } catch (e) {
                    say('复制失败：' + String((e && e.message) || e));
                }
            });
        }

        const saveBtn = section.querySelector('[data-startup-save]');
        if (saveBtn) {
            saveBtn.addEventListener('click', function () {
                const startup2 = readStartup();
                const rep = startup2 && isPlain(startup2.report) ? startup2.report : null;
                if (!rep) { say('这一轮没有报告，存不了回执'); return; }
                const r = startupReceiptSave(storage, rep, wallNow());
                if (r.ok) {
                    say('回执已存（共 ' + String(r.saved) + ' 条' + (r.dropped ? ('，丢掉最旧 ' + String(r.dropped) + ' 条') : '') + '）');
                    render('回执已存（共 ' + String(r.saved) + ' 条）');
                } else {
                    say('回执没存成：' + (r.reason || r.state));
                }
            });
        }
    };

    render('');
    return {
        section: section,
        render: render,
        receiptKey: STARTUP_RECEIPT_KEY,
        historyKey: STARTUP_HISTORY_KEY
    };
}

/* ---------------------------------------------------------------- 自检 */
/**
 * 自检：只验纯逻辑（视图 / 回执 / 合并 / 读），不碰真 storage、不碰真 DOM。
 * @returns `{ok, bad, sample}`
 */
export function startupSectionSelfCheck() {
    const bad = [];
    const ok = function (cond, msg) { if (!cond) bad.push(msg); };

    /* A 六块齐全，且顺序与六件事同一条 */
    const fakeStartup = {
        phases: phasesOf({ clock: 'ok', segments: [{ name: 'core-modules', ms: 120 }, { name: 'ui-modules', ms: 60 }], totalMs: 180 }),
        budget: budgetOf({ clock: 'ok', segments: [{ name: 'core-modules', ms: 120 }, { name: 'ui-modules', ms: 60 }], totalMs: 180 }),
        timeout: timeoutOf({ state: 'ok', timeouts: [], failures: [], lateArrived: [], fallbackMs: 12000 }),
        skeleton: skeletonOf(phasesOf({ clock: 'ok', segments: [{ name: 'core-modules', ms: 120 }], totalMs: 120 }), budgetOf({ clock: 'ok', segments: [{ name: 'core-modules', ms: 120 }], totalMs: 120 })),
        degradation: degradationOf(budgetOf({ clock: 'ok', segments: [{ name: 'core-modules', ms: 120 }], totalMs: 120 }), timeoutOf({ state: 'ok', timeouts: [], failures: [], lateArrived: [] })),
        report: reportOf({ version: '4.218.0', at: '2026-12-11 09:00' }),
        skeletonDismiss: { removed: true, why: 'first-paint', reason: '' },
        deferredPrefetches: 2
    };
    const v = startupViewOf(fakeStartup, [{ at: 1, version: '4.218.0', totalMs: 180, clock: 'ok' }]);
    ok(v.blocks.length === 6, 'A1 六块');
    ok(v.blocks.map(function (b) { return b.key; }).join(',') === 'phases,budget,timeout,skeleton,degradation,report', 'A2 六块顺序与六件事一致');
    ok(v.state === 'ok', 'A3 六块都有读数就是 ok');
    ok(v.blocks[0].rows.length === 2, 'A4 段块逐行');
    ok(v.blocks[1].rows.length === 3, 'A5 预算块三阶段各一行');
    ok(v.blocks[5].text.indexOf('预算：') !== -1, 'A6 报告块带可复制文本');
    ok(v.history.count === 1 && v.history.lastTotalMs === 180, 'A7 历史只读并读出最近一次');

    /* B 没有读数就说没有（不补 0、不写达标） */
    const empty = startupViewOf(null, null);
    ok(empty.state === 'absent', 'B1 没读数是 absent');
    ok(empty.blocks.length === 6, 'B2 没读数六块也在（各自说没拿到）');
    ok(empty.blocks.every(function (b) { return b.state === 'absent'; }), 'B3 六块都标 absent');
    ok(empty.line.indexOf('不是「启动很快」') !== -1, 'B4 说清不是很快');
    const partial = startupViewOf({ phases: fakeStartup.phases }, []);
    ok(partial.state === 'partial', 'B5 只拿到一腿就是 partial');
    ok(partial.line.indexOf('没拿到读数') !== -1, 'B6 partial 要说清哪几块没拿到');

    /* C 回执：字段齐、时间必填 */
    const row = startupReceiptRow(fakeStartup.report, 1700000000000);
    ok(row.at === 1700000000000 && row.version === '4.218.0', 'C1 回执带时间与版本');
    ok(row.schema === 'phone-startup-report@1', 'C2 回执带 schema');
    ok(row.verdict && row.tier && row.timeoutState, 'C3 回执带判据 / 档位 / 超时态');
    ok(startupReceiptRow(null, 1).verdict === 'unknown', 'C4 没报告时判据写 unknown 不编');
    ok(startupReceiptRow(fakeStartup.report, null).at === null, 'C5 没时间就是没时间');

    /* D 合并：新的在前、有界、丢几个要说 */
    const m1 = startupReceiptMerge([], { at: 3 }, 3);
    ok(m1.rows.length === 1 && m1.dropped === 0, 'D1 首次合并一条');
    const m2 = startupReceiptMerge([{ at: 2 }, { at: 1 }], { at: 3 }, 3);
    ok(m2.rows[0].at === 3 && m2.rows.length === 3, 'D2 新的在前');
    const m3 = startupReceiptMerge([{ at: 3 }, { at: 2 }, { at: 1 }], { at: 4 }, 3);
    ok(m3.rows.length === 3 && m3.rows[0].at === 4 && m3.dropped === 1, 'D3 超上限从尾部丢并报数');
    ok(m3.rows[2].at === 2, 'D4 丢的是最旧那条');
    const m4 = startupReceiptMerge([{ bad: true }, null, { at: 1 }], { at: 2 }, 2);
    ok(m4.rows.length === 2, 'D4b 脏行被过滤');

    /* E 读：读不到与没有回执不同形 */
    const noStore = startupReceiptRead(null);
    ok(noStore.state === 'unreadable', 'E1 没 storage 是读不到');
    const badJson = startupReceiptRead({ get: function () { return '{oops'; } });
    ok(badJson.state === 'unreadable', 'E2 坏 JSON 是读不到（不当成没有回执）');
    const emptyRead = startupReceiptRead({ get: function () { return null; } });
    ok(emptyRead.state === 'empty', 'E3 真的没有回执才是 empty');
    const goodRead = startupReceiptRead({ get: function () { return JSON.stringify([{ at: 1 }]); } });
    ok(goodRead.state === 'ok' && goodRead.rows.length === 1, 'E4 读得出来是 ok');

    /* F 写：读不到就不写（不许替读失败签字） */
    const refused = startupReceiptSave({ get: function () { return '{oops'; }, set: function () { throw new Error('should-not-write'); } }, fakeStartup.report, 5);
    ok(refused.ok === false && refused.state === 'unreadable', 'F1 读不到就不写');
    let wrote = null;
    const saved = startupReceiptSave({
        get: function () { return null; },
        set: function (k, v) { wrote = { key: k, value: v }; return null; }
    }, fakeStartup.report, 7);
    ok(saved.ok === true && saved.saved === 1, 'F2 写得成');
    ok(wrote && wrote.key === STARTUP_RECEIPT_KEY, 'F3 只写回执这一个键');
    ok(JSON.parse(wrote.value)[0].at === 7, 'F4 落盘的是真回执');
    const noAt = startupReceiptSave({ get: function () { return null; }, set: function () { wrote = 'no'; } }, fakeStartup.report, null);
    ok(noAt.ok === false && noAt.reason === 'at-required', 'F5 没时间不写');

    /* G 键名与上限是常量，不散落 */
    ok(STARTUP_RECEIPT_CAP === 5, 'G1 回执上限 5 条');
    ok(STARTUP_HISTORY_KEY === 'sys_boot_budget_history', 'G2 历史键与启动路径同一个');
    ok(STARTUP_LEGS.length === 6, 'G3 六件事与面同源');

    return {
        ok: bad.length === 0,
        bad: bad,
        sample: 'blocks=' + String(v.blocks.length) + ' state=' + v.state + ' receipts=' + String(m3.rows.length) + ' dropped=' + String(m3.dropped)
    };
}

export default {
    STARTUP_RECEIPT_KEY,
    STARTUP_HISTORY_KEY,
    STARTUP_RECEIPT_CAP,
    startupViewOf,
    startupReceiptRow,
    startupReceiptMerge,
    startupReceiptRead,
    startupReceiptSave,
    mountStartupSection,
    startupSectionSelfCheck,
};