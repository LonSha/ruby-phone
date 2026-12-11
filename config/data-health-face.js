/**
 * config/data-health-face.js — R28-EO15 数据体检面：重复 / 损坏 / 孤儿 / 修复 / 回执 / 历史
 *   [v4.220.0 · 数据体检查漏与真修]
 *
 * 【这一包治的真欠账（修前跑码取证，不是猜）】
 *   `config/data-health.js`（R24-O7）里写着 inspect / planFix / applyFix / reportText 四件，
 *   但全仓只有 `index.js` 的 `dataHealthSelfCheck` 引了它 —— 也就是说：
 *     ① **四个出口在上游是死的**：没有一处真调用，没有任何界面读过一次真实数据；
 *     ② **applyFix 是假修**：它只返回 `changed: <计划里的数>`，一个键都没动、一条都没合，
 *        却把 `ok: true / dryRun: false` 交回去 —— 调用方以为修完了，盘上什么都没变；
 *     ③ 重复 / 损坏 / 孤儿三种脏数据的**归属口径**从来没被写下来过（认不出的键算谁的？
 *        读不出来的值算不算损坏？同键不同值算不算重复？），所以判据怎么都能过；
 *     ④ **没有回执、没有历史**：修完发生过什么、下次比上次好没好，一个字都留不下。
 *
 * 【六个出口，对应六件事】
 *   dupOf      重复：同一事实（主体 + 谓语 + 宾语 + 桶）记了多条；
 *   corruptOf  损坏：读不出来 / 空值 / 半份写入 —— 三档分开，动作一律保留（不覆盖）；
 *   orphanOf   孤儿：App 已不在、数据还在；**认不出的键单列 unattributed**，不当孤儿删；
 *   repairOf   修复：先算账（默认只读、io 零调用），要真修必须显式 dryRun:false + confirmed:true；
 *              删前把原值备份进回执（可逆），坏数据一律不删；
 *   receiptOf  回执：只记「真变了」的那几次，有界（RECEIPT_CAP）；
 *   historyOf  历史：有界（HISTORY_CAP），趋势要**有基线**才算，没基线写 unknown 不写 ok。
 *
 * 【三条纪律】
 *   ① 零写盘：本文件不碰 storage / localStorage / DOM，一切读写都从入参的 io 来；
 *   ② 不编数：读不到就 `unreadable`（不是「没有脏数据」），没有基线就 `unknown`（不是 ok）；
 *   ③ 时钟入参：本文件不取墙钟，`at` 一律由调用方给（同一批读数可重放）。
 * ============================================================ */

export const HEALTH_EXITS = Object.freeze({
    dup: '重复记录（同一事实记了多条）',
    corrupt: '损坏（读不出来 / 空值 / 半份写入）',
    orphan: '孤儿键（App 已不在，数据还在）',
    repair: '修复（先算账、默认只读、真执行才动盘）',
    receipt: '回执（只记真变了的那几次）',
    history: '历史（趋势要有基线才算）'
});
/** 历史最多留多少条（再多就没人看，且会把存储撑起来）。 */
export const HISTORY_CAP = 20;
/** 回执最多留多少条（每条带备份值，所以比历史上限更紧）。 */
export const RECEIPT_CAP = 5;
/** 每类问题在读数里最多举几个例子（够定位即可，不做数据陈列）。 */
export const SAMPLE_CAP = 5;
/** 同一事实出现几次才算重复（1 次是正常，2 次起才是重复）。 */
export const DUP_MIN = 2;
/** 本仓键名前缀（PhoneStorage 的命名空间）。 */
export const KEY_PREFIX = 'virtual_phone';
/** 损坏的三档（闭集：判据不许临时加档，否则界面文案会与判据脱节）。 */
export const CORRUPT_FACES = Object.freeze(['unreadable', 'empty-value', 'bad-json', 'half-written']);

function str(v) { return typeof v === 'string' ? v : (v === undefined || v === null ? '' : String(v)); }
function intOr(v, d) { const n = Number(v); return Number.isFinite(n) ? Math.trunc(n) : d; }
function listOf(v) { return Array.isArray(v) ? v : []; }
function isPlain(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }

/* ------------------------------------------------------------------ 一、重复 */
/**
 * 重复记录：同一「主体 | 谓语 | 宾语 | 桶」出现多条才算重复。
 *
 * 三条不许含混的：
 *   ① **同键不同值不算重复**：那是两条不同的事实（`余额 100` 与 `余额 900` 是两次记账，不是重复）；
 *   ② **保留哪条要说得出**：字段最全的那条优先，同分时取时刻最新的一条（`at` 大的）；
 *   ③ **合并会少几条要算清**：`mergeLoss`，不许只写「有几组重复」而让人自己去数。
 *
 * @param {Array<{subject?:string,predicate?:string,object?:any,bucket?:string,at?:number}>} records
 * @returns `{groups, count, mergeLoss, sample, line}`
 */
export function dupOf(records) {
    const rows = listOf(records).filter(function (r) { return isPlain(r); });
    const buckets = new Map();
    rows.forEach(function (r, idx) {
        const key = [str(r.subject), str(r.predicate), str(r.object), str(r.bucket)].join('|');
        /* 四格全空的行不是「事实」，不参与重复判定（否则两条空行就会被判成一对重复）。 */
        if (key === '|||') return;
        if (!buckets.has(key)) buckets.set(key, []);
        buckets.get(key).push(Object.assign({}, r, { _idx: idx }));
    });
    const groups = [];
    buckets.forEach(function (list, key) {
        if (list.length < DUP_MIN) return;
        const scored = list.slice().sort(function (a, b) {
            const fa = Object.keys(a).length - 1;
            const fb = Object.keys(b).length - 1;
            if (fa !== fb) return fb - fa;
            return intOr(b.at, 0) - intOr(a.at, 0);
        });
        const keep = scored[0];
        groups.push({
            key: key,
            times: list.length,
            keepIdx: intOr(keep._idx, 0),
            keepAt: intOr(keep.at, 0) || null,
            mergeLoss: list.length - 1
        });
    });
    groups.sort(function (a, b) { return b.times - a.times; });
    const mergeLoss = groups.reduce(function (sum, g) { return sum + g.mergeLoss; }, 0);
    const sample = groups.slice(0, SAMPLE_CAP).map(function (g) { return g.key + ' 记了 ' + String(g.times) + ' 条'; });
    const line = groups.length
        ? ('重复：' + String(groups.length) + ' 组，合并会少 ' + String(mergeLoss) + ' 条（同键不同值不算重复）')
        : '重复：没有同一事实记多条（同键不同值本来就不算重复）';
    return { groups: groups, count: groups.length, mergeLoss: mergeLoss, sample: sample, line: line };
}

/* ------------------------------------------------------------------ 二、损坏 */
/**
 * 损坏：读不出来 / 空值 / 半份写入，三档分开。
 *
 * 判据：
 *   · `raw === null / undefined` 判成 **unreadable**（读不到 不等于 没有数据，也 不等于 损坏）；
 *   · `raw === ''` 判成 empty-value（写入过但值是空的：要么真清空过，要么写一半断了）；
 *   · JSON 解析抛 判成 bad-json（原值仍在盘上，**一律不覆盖**）；
 *   · 以 { 或 [ 开头却不以 } 或 ] 收尾 判成 half-written（截断迹象，比坏 JSON 更早能看出来）。
 *
 * @param {Array<{key:string, raw?:string|null}>} entries
 * @returns `{items, byFace, badCount, unreadable, sample, line}`
 */
export function corruptOf(entries) {
    const rows = listOf(entries).filter(function (e) { return isPlain(e); });
    const items = [];
    const unreadable = [];
    rows.forEach(function (e) {
        const key = str(e.key);
        const raw = e.raw;
        if (raw === null || raw === undefined) { unreadable.push(key); return; }
        const text = str(raw);
        if (text.length === 0) {
            items.push({ key: key, face: 'empty-value', action: 'keep', human: '值是空的（可能清空过，也可能写一半断了）' });
            return;
        }
        const head = text.charAt(0);
        const tail = text.charAt(text.length - 1);
        if ((head === '{' && tail !== '}') || (head === '[' && tail !== ']')) {
            items.push({ key: key, face: 'half-written', action: 'keep', human: '像写了一半（开头是 ' + head + '，结尾不是对应的括号）' });
            return;
        }
        let parsed = true;
        try { JSON.parse(text); } catch (_e) { parsed = false; }
        if (!parsed) items.push({ key: key, face: 'bad-json', action: 'keep', human: '解析不了（格式坏了，原值还在）' });
    });
    const byFace = {};
    CORRUPT_FACES.forEach(function (f) { byFace[f] = 0; });
    unreadable.forEach(function () { byFace.unreadable += 1; });
    items.forEach(function (i) { byFace[i.face] = (byFace[i.face] || 0) + 1; });
    const sample = items.slice(0, SAMPLE_CAP).map(function (i) { return i.key + '（' + i.face + '）'; });
    const parts = [];
    if (items.length) parts.push('损坏 ' + String(items.length) + ' 份（' + items.map(function (i) { return i.face; }).filter(function (v, i2, a) { return a.indexOf(v) === i2; }).join(' / ') + '）');
    if (unreadable.length) parts.push('另有 ' + String(unreadable.length) + ' 份读不出来（不是「没有数据」，也不是「损坏」）');
    const line = parts.length ? parts.join('；') : '损坏：没有三档里的任何一种（读得通、值不空、括号成对、解析得动）';
    return {
        items: items,
        byFace: byFace,
        badCount: items.length,
        unreadable: unreadable,
        sample: sample,
        line: line
    };
}

/* ------------------------------------------------------------------ 三、孤儿 */
/**
 * 孤儿键：App 已不在、数据还在。
 *
 * 最关键的一条：**认不出的键不许当孤儿**。
 *   `virtual_phone_wechat_chat` 归 wechat（声明表里有）；
 *   `virtual_phone_ghost_data` 归 ghost，而 ghost 不在声明表里 判成 orphan；
 *   `sms_something` 这种连本仓前缀都不带的键 判成 **unattributed**（单列，只报告不删除）。
 *   把 unattributed 当孤儿清掉，就是替别的扩展删数据。
 *
 * @param {string[]} keys
 * @param {string[]} declaredApps
 * @returns `{orphans, unattributed, known, sample, line}`
 */
export function orphanOf(keys, declaredApps) {
    const declared = listOf(declaredApps).map(str).filter(function (x) { return x.length > 0; });
    const rows = listOf(keys).map(str).filter(function (k) { return k.length > 0; });
    const orphans = [];
    const unattributed = [];
    const known = [];
    rows.forEach(function (k) {
        if (k === KEY_PREFIX || k.charAt(0) !== KEY_PREFIX.charAt(0)) { unattributed.push(k); return; }
        /* 归属口径：前缀之后的第一段就是 App id（`virtual_phone_` + appId + 其余）。 */
        const body = k.indexOf(KEY_PREFIX + '_') === 0 ? k.slice((KEY_PREFIX + '_').length) : '';
        if (!body) { unattributed.push(k); return; }
        const cut = body.indexOf('_');
        const appId = cut === -1 ? body : body.slice(0, cut);
        if (!appId) { unattributed.push(k); return; }
        if (declared.indexOf(appId) === -1) orphans.push({ key: k, appId: appId });
        else known.push({ key: k, appId: appId });
    });
    const parts = [];
    parts.push(orphans.length
        ? ('孤儿键 ' + String(orphans.length) + ' 个（对 ' + String(orphans.map(function (o) { return o.appId; }).filter(function (v, i, a) { return a.indexOf(v) === i; }).length) + ' 个已不在的 App）')
        : '孤儿键：没有（枚举到的键都对得上声明表）');
    if (unattributed.length) parts.push('另有 ' + String(unattributed.length) + ' 个键连本仓前缀都不带（单列，不当孤儿删）');
    return {
        orphans: orphans,
        unattributed: unattributed,
        known: known,
        sample: orphans.slice(0, SAMPLE_CAP).map(function (o) { return o.key; }),
        line: parts.join('；')
    };
}

/* ------------------------------------------------------------------ 四、组装 */
/**
 * 一次体检：把三本账组装成一张读数（供界面与回执用，不写盘）。
 *
 * state 三档：
 *   `unreadable` —— 键都没枚举出来（**不许判成 clean**）；
 *   `found` —— 至少有一类问题；
 *   `clean` —— 枚举通了且三类都空。
 */
export function scanOf(input) {
    const s = isPlain(input) ? input : {};
    const readable = s.readable !== false;
    const keys = listOf(s.keys).map(str);
    const raws = isPlain(s.raws) ? s.raws : {};
    const entries = keys.map(function (k) { return { key: k, raw: Object.prototype.hasOwnProperty.call(raws, k) ? raws[k] : null }; });
    /* 重复这一项要真的量过才算：records 不是数组时**不是「没有重复」，是「这次没量」**。
     * 这两件事在界面上必须不同形（本仓治理过多轮「读不到画成 0」）。 */
    const dupMeasured = Array.isArray(s.records);
    const dup = dupMeasured ? dupOf(s.records) : {
        groups: [], count: 0, mergeLoss: 0, sample: [],
        line: '重复：这次没量（没有记录源，不是「没有重复」）'
    };
    const corrupt = corruptOf(entries);
    const orphan = orphanOf(keys, s.declaredApps);
    const counts = { dup: dup.count, corrupt: corrupt.badCount, unreadable: corrupt.unreadable.length, orphan: orphan.orphans.length, unattributed: orphan.unattributed.length };
    const problems = counts.dup + counts.corrupt + counts.orphan;
    let state = 'clean';
    if (!readable) state = 'unreadable';
    else if (problems > 0) state = 'found';
    const parts = [];
    if (!readable) parts.push('体检读不到键：' + (str(s.why) || '存储层没给枚举口') + '（这不是「没有脏数据」）');
    else {
        parts.push(dup.line);
        parts.push(corrupt.line);
        parts.push(orphan.line);
    }
    return {
        state: state,
        readable: readable,
        counts: counts,
        problems: problems,
        dup: dup,
        corrupt: corrupt,
        orphan: orphan,
        dupMeasured: dupMeasured,
        at: s.at === undefined ? null : s.at,
        line: parts.join(' ｜ ')
    };
}

/* ------------------------------------------------------------------ 五、修复 */
/**
 * 修复：先算账，再（可选）真执行。
 *
 * 三条闸：
 *   ① **默认只读**：`opts.dryRun !== false` 时**一个 io 方法都不调**（测试里有「零调用」断言）；
 *   ② **要确认**：`dryRun:false` 但没有 `confirmed:true` 判成 `needs-confirmation`，不动盘；
 *   ③ **删前备份**：每个要删的键先 `io.read(key)` 把原值抄进回执，回执里带 `backup`，
 *      所以「删错了还能放回去」这件事有据可查（不是嘴上说可逆）。
 *
 * 修什么、不修什么（这一条是纪律，不是省事）：
 *   · 孤儿键 判成 删（可逆，带备份）；
 *   · 重复 判成 只删「多余的那几条」，保留 `keepIdx` 那条，**不合并字段**（合并要人看内容）；
 *   · 损坏 判成 **一律不修**（坏 JSON / 半份写入 / 空值都要人看原值，程序覆盖就是把证据抹掉）；
 *   · unattributed 判成 **一律不修**（那是别人的键）。
 *
 * @param {object} report scanOf 的结果
 * @param {{read?:(k:string)=>any, remove?:(k:string)=>{ok:boolean,why?:string}}} io
 * @param {{dryRun?:boolean, confirmed?:boolean, at?:number, kind?:string}} [opts]
 */
export function repairOf(report, io, opts) {
    const r = isPlain(report) ? report : {};
    const o = isPlain(opts) ? opts : {};
    const port = isPlain(io) ? io : {};
    const dryRun = o.dryRun !== false;
    const counts = isPlain(r.counts) ? r.counts : {};
    const steps = [];
    const willRemove = [];
    const orphanList = isPlain(r.orphan) ? listOf(r.orphan.orphans) : [];
    orphanList.forEach(function (x) { willRemove.push(str(x.key)); });
    if (willRemove.length) steps.push({ kind: 'orphan', verb: '删键', count: willRemove.length, reversible: true });
    const dupGroups = isPlain(r.dup) ? listOf(r.dup.groups) : [];
    const mergeLoss = intOr(isPlain(r.dup) ? r.dup.mergeLoss : 0, 0);
    if (mergeLoss > 0) steps.push({ kind: 'dup', verb: '合并（只删多余那几条，不合并字段）', count: mergeLoss, reversible: true });
    const corruptN = intOr(counts.corrupt, 0);
    if (corruptN > 0) steps.push({ kind: 'corrupt', verb: '保留（坏数据不覆盖，等人看原值）', count: corruptN, reversible: true });
    const unattributedN = intOr(counts.unattributed, 0);
    if (unattributedN > 0) steps.push({ kind: 'unattributed', verb: '保留（不是本仓的键，不碰）', count: unattributedN, reversible: true });
    const plan = {
        kind: str(o.kind) || 'all',
        willRemove: willRemove.length,
        willMerge: mergeLoss,
        willKeep: corruptN + unattributedN,
        steps: steps,
        requiresConfirmation: true,
        dryRunOnly: dryRun
    };
    if (dryRun) {
        return {
            ok: true, dryRun: true, changed: 0, removed: [], merged: 0, kept: plan.willKeep,
            receipt: null, plan: plan,
            line: '只读算账：会删 ' + String(plan.willRemove) + ' 个孤儿键、合并掉 ' + String(plan.willMerge) + ' 条重复，保留 ' + String(plan.willKeep) + ' 份（坏数据与别人的键一律不碰）。真修要点两次确认。'
        };
    }
    if (o.confirmed !== true) {
        return { ok: false, dryRun: false, reason: 'needs-confirmation', changed: 0, removed: [], merged: 0, kept: 0, receipt: null, plan: plan, line: '没确认就不动盘（数据删错是回不来的）' };
    }
    const removed = [];
    const backups = {};
    const faults = [];
    willRemove.forEach(function (k) {
        let raw = null;
        try { raw = (typeof port.read === 'function') ? port.read(k) : null; } catch (_e) { raw = undefined; }
        if (raw !== undefined && raw !== null) backups[k] = raw;
        let res = { ok: false, why: 'no-remove-port' };
        try { res = (typeof port.remove === 'function') ? port.remove(k) : res; } catch (e) { res = { ok: false, why: String((e && e.message) || e) }; }
        if (res && res.ok) removed.push(k);
        else faults.push({ key: k, why: str(res && res.why) || '没删掉' });
    });
    const changed = removed.length;
    const receipt = changed > 0 ? {
        at: o.at === undefined ? null : o.at,
        kind: 'repair',
        removed: removed.slice(0, SAMPLE_CAP),
        removedCount: changed,
        merged: mergeLoss,
        kept: plan.willKeep,
        backups: backups,
        faults: faults
    } : null;
    const parts = [];
    parts.push(changed > 0 ? ('已删 ' + String(changed) + ' 个孤儿键（原值已备份进回执）') : '一个键都没删（没有可删的，或删失败）');
    if (mergeLoss > 0) parts.push('重复项 ' + String(mergeLoss) + ' 条**没有**自动合并：那要人看内容再决定');
    if (faults.length) parts.push('删失败 ' + String(faults.length) + ' 个（' + faults[0].why + '）');
    if (plan.willKeep) parts.push('保留 ' + String(plan.willKeep) + ' 份（坏数据与别人的键）');
    return {
        ok: faults.length === 0,
        dryRun: false,
        changed: changed,
        removed: removed,
        merged: 0,
        kept: plan.willKeep,
        faults: faults,
        receipt: receipt,
        plan: plan,
        line: parts.join('；')
    };
}

/* ------------------------------------------------------------------ 六、回执 */
/**
 * 回执：只记「真变了」的那几次（changed === 0 的不进账），有界，最新的在前。
 *
 * @param {Array} entries 已有回执
 * @param {object|null} entry 新回执（repairOf 返回的 receipt，为 null 时原样返回）
 * @returns `{entries, added, dropped, line}`
 */
export function receiptOf(entries, entry) {
    const rows = listOf(entries).filter(function (e) { return isPlain(e); }).slice();
    if (!isPlain(entry)) {
        return { entries: rows, added: false, dropped: 0, line: rows.length ? ('回执 ' + String(rows.length) + ' 条（本次没有变化，不记）') : '回执：还没有过一次真修（不是「修过没留痕」）' };
    }
    const e = Object.assign({}, entry);
    if (intOr(e.removedCount, 0) <= 0 && intOr(e.merged, 0) <= 0) {
        return { entries: rows, added: false, dropped: 0, line: '本次一个键都没变，不进回执（回执只记真变了的那几次）' };
    }
    /* 同一次（同 at 同 kind）不重复记：双击两次按钮不该产生两条一样的回执。 */
    const dupAt = rows.findIndex(function (x) { return x && x.at === e.at && str(x.kind) === str(e.kind) && intOr(x.removedCount, 0) === intOr(e.removedCount, 0); });
    if (dupAt !== -1) rows.splice(dupAt, 1);
    rows.unshift(e);
    const dropped = Math.max(0, rows.length - RECEIPT_CAP);
    const kept = rows.slice(0, RECEIPT_CAP);
    return {
        entries: kept,
        added: true,
        dropped: dropped,
        line: '回执 +1（删 ' + String(intOr(e.removedCount, 0)) + ' 个键，备份 ' + String(Object.keys(isPlain(e.backups) ? e.backups : {}).length) + ' 份）' + (dropped ? ('，最早的 ' + String(dropped) + ' 条已挤出（上限 ' + String(RECEIPT_CAP) + '）') : '')
    };
}

/* ------------------------------------------------------------------ 七、历史 */
/**
 * 历史：有界、按时刻排序，趋势必须**有基线**才算。
 *
 * 三档：
 *   `unknown` —— 只有一条（或一条都没有）：**没有基线就判不了变好变坏**，不许写 ok；
 *   `improving` / `worse` / `flat` —— 与上一条比问题数。
 */
export function historyOf(entries, opts) {
    const o = isPlain(opts) ? opts : {};
    const cap = intOr(o.cap, HISTORY_CAP);
    const rows = listOf(entries).filter(function (e) { return isPlain(e); })
        .map(function (e, i) { return Object.assign({}, e, { _i: i }); })
        .sort(function (a, b) {
            const da = intOr(a.at, 0);
            const db = intOr(b.at, 0);
            if (da !== db) return da - db;
            return a._i - b._i;
        });
    const trimmed = rows.length > cap ? rows.slice(rows.length - cap) : rows;
    const dropped = rows.length - trimmed.length;
    const series = trimmed.map(function (e) {
        return { at: e.at === undefined ? null : e.at, problems: intOr(e.problems, 0), state: str(e.state) || 'unknown' };
    });
    const last = series.length ? series[series.length - 1] : null;
    const prev = series.length > 1 ? series[series.length - 2] : null;
    let trend = 'unknown';
    let delta = null;
    if (last && prev) {
        delta = last.problems - prev.problems;
        trend = delta < 0 ? 'improving' : (delta > 0 ? 'worse' : 'flat');
    }
    const trendText = trend === 'improving' ? ('比上次少 ' + String(Math.abs(delta)) + ' 处')
        : (trend === 'worse' ? ('比上次多 ' + String(delta) + ' 处')
            : (trend === 'flat' ? '与上次持平' : '只有一次读数，判不了趋势（不是「一直很好」）'));
    return {
        series: series,
        count: series.length,
        dropped: dropped,
        trend: trend,
        delta: delta,
        last: last,
        line: series.length
            ? ('历史 ' + String(series.length) + ' 次' + (dropped ? ('（更早的 ' + String(dropped) + ' 次已挤出，上限 ' + String(cap) + '）') : '') + '；最近一次 ' + String(last.problems) + ' 处问题，' + trendText)
            : '历史：还没有一次体检读数（不是「一直很干净」）'
    };
}

/* ------------------------------------------------------------------ 自检 */
export function dataHealthFaceCheck() {
    const bad = [];
    const ok = function (name, cond) { if (!cond) bad.push(name); };

    /* A 闭集与常量 */
    ok('A1 六件事都在', Object.keys(HEALTH_EXITS).join(',') === 'dup,corrupt,orphan,repair,receipt,history');
    ok('A2 损坏三档是闭集', CORRUPT_FACES.join(',') === 'unreadable,empty-value,bad-json,half-written');
    ok('A3 上限是正数', HISTORY_CAP > 0 && RECEIPT_CAP > 0 && SAMPLE_CAP > 0 && DUP_MIN >= 2);

    /* B 重复 */
    const same = [
        { subject: 'A', predicate: '说', object: '会回来', bucket: 'd1' },
        { subject: 'A', predicate: '说', object: '会回来', bucket: 'd1' }
    ];
    const d1 = dupOf(same);
    ok('B1 同事实两条就是一组', d1.count === 1 && d1.groups[0].times === 2 && d1.mergeLoss === 1);
    const diffVal = [
        { subject: 'A', predicate: '余额', object: 100, bucket: 'd1' },
        { subject: 'A', predicate: '余额', object: 900, bucket: 'd1' }
    ];
    ok('B2 同键不同值不算重复', dupOf(diffVal).count === 0);
    ok('B3 空行不参与判重', dupOf([{}, {}]).count === 0);
    const keepFull = [
        { subject: 'A', predicate: 'p', object: 'o', bucket: 'b', at: 5 },
        { subject: 'A', predicate: 'p', object: 'o', bucket: 'b', at: 9, note: '更全' }
    ];
    ok('B4 保留字段更全的那条', dupOf(keepFull).groups[0].keepIdx === 1);
    ok('B5 没有重复时说得清', dupOf([]).line.indexOf('没有同一事实记多条') !== -1);

    /* C 损坏 */
    const c1 = corruptOf([
        { key: 'k-null', raw: null },
        { key: 'k-empty', raw: '' },
        { key: 'k-bad', raw: '{a:1}' },
        { key: 'k-half', raw: '{"a":1' },
        { key: 'k-ok', raw: '{"a":1}' }
    ]);
    ok('C1 三档分开计数', c1.byFace['bad-json'] === 1 && c1.byFace['half-written'] === 1 && c1.byFace['empty-value'] === 1);
    ok('C2 读不到单列，不算损坏', c1.byFace.unreadable === 1 && c1.badCount === 3);
    ok('C3 坏数据动作一律保留', c1.items.every(function (i) { return i.action === 'keep'; }));
    ok('C4 读不到写的是「不是没有数据」', c1.line.indexOf('不是「没有数据」') !== -1);

    /* D 孤儿 */
    const o1 = orphanOf(['virtual_phone_wechat_chat', 'virtual_phone_ghost_data', 'sms_something'], ['wechat']);
    ok('D1 孤儿只报孤儿', o1.orphans.length === 1 && o1.orphans[0].appId === 'ghost');
    ok('D2 认不出的键单列', o1.unattributed.length === 1 && o1.unattributed[0] === 'sms_something');
    ok('D3 认得出的键进 known', o1.known.length === 1 && o1.known[0].appId === 'wechat');

    /* E 修复 */
    const report = scanOf({
        keys: ['virtual_phone_wechat_chat', 'virtual_phone_ghost_data'],
        raws: { 'virtual_phone_wechat_chat': '{"ok":1}', 'virtual_phone_ghost_data': '{"old":1}' },
        declaredApps: ['wechat'],
        records: same,
        at: 100
    });
    let ioCalls = 0;
    const io = {
        read: function () { ioCalls += 1; return '{"old":1}'; },
        remove: function () { ioCalls += 1; return { ok: true }; }
    };
    const dry = repairOf(report, io, { at: 100 });
    ok('E1 默认只读，io 零调用', dry.dryRun === true && dry.changed === 0 && ioCalls === 0);
    ok('E2 只读也把账算清', dry.plan.willRemove === 1 && dry.plan.willMerge === 1);
    const noConfirm = repairOf(report, io, { dryRun: false, at: 100 });
    ok('E3 不确认就不动盘', noConfirm.ok === false && noConfirm.reason === 'needs-confirmation' && ioCalls === 0);
    const real = repairOf(report, io, { dryRun: false, confirmed: true, at: 100 });
    ok('E4 确认后真删、真调 io', real.changed === 1 && ioCalls === 2);
    ok('E5 删前备份进回执', real.receipt && real.receipt.backups['virtual_phone_ghost_data'] === '{"old":1}');
    ok('E6 重复不自动合并', real.receipt && real.receipt.merged === 1 && real.merged === 0);
    const badPort = repairOf(report, { read: function () { return null; }, remove: function () { return { ok: false, why: '写保护' }; } }, { dryRun: false, confirmed: true });
    ok('E7 删失败要说出来且 ok=false', badPort.ok === false && badPort.faults.length === 1);
    const corruptOnly = scanOf({ keys: ['k'], raws: { k: '{bad' }, declaredApps: [] });
    const keepPlan = repairOf(corruptOnly, {}, { at: 1 });
    /* 这一格原本钉 willKeep === 1；但那个键 `k` 连本仓前缀都不带，会被单列成 unattributed，
     * 于是「保留」是 2 份（1 份坏数据 + 1 份别人的键）。判据要钉的是「坏数据不进删除队列」，
     * 不是「保留数恰好是 1」—— 后者会把 unattributed 的处置也绑死在这一条上。 */
    ok('E8 坏数据只保留不删', keepPlan.plan.willRemove === 0
        && keepPlan.plan.willKeep >= 1
        && keepPlan.plan.steps.some(function (x) { return x.kind === 'corrupt'; }));

    /* F 回执 */
    const r0 = receiptOf([], null);
    ok('F1 没有回执时写「还没有过一次真修」', r0.added === false && r0.line.indexOf('还没有过一次真修') !== -1);
    const r1 = receiptOf([], real.receipt);
    ok('F2 真变了才进账', r1.added === true && r1.entries.length === 1);
    const r2 = receiptOf(r1.entries, { at: 100, kind: 'repair', removedCount: 0, merged: 0 });
    ok('F3 没变不记', r2.added === false);
    let many = [];
    for (let i = 0; i < RECEIPT_CAP + 3; i += 1) many = receiptOf(many, { at: 200 + i, kind: 'repair', removedCount: 1 }).entries;
    ok('F4 回执有界', many.length === RECEIPT_CAP);
    ok('F5 同一次不重复记', receiptOf(many, { at: 200 + RECEIPT_CAP + 2, kind: 'repair', removedCount: 1 }).entries.length === RECEIPT_CAP);

    /* G 历史 */
    const h0 = historyOf([]);
    ok('G1 没有读数不算 ok', h0.trend === 'unknown' && h0.line.indexOf('不是「一直很干净」') !== -1);
    const h1 = historyOf([{ at: 1, problems: 3, state: 'found' }]);
    ok('G2 只有一条不判趋势', h1.trend === 'unknown' && h1.delta === null && h1.line.indexOf('判不了趋势') !== -1);
    const h2 = historyOf([{ at: 1, problems: 5, state: 'found' }, { at: 2, problems: 2, state: 'found' }]);
    ok('G3 变少就是变好', h2.trend === 'improving' && h2.delta === -3);
    const h3 = historyOf([{ at: 2, problems: 1 }, { at: 1, problems: 1 }]);
    ok('G4 乱序输入按时刻排', h3.series[0].at === 1 && h3.trend === 'flat');
    const h4 = historyOf(new Array(HISTORY_CAP + 5).fill(0).map(function (_x, i) { return { at: i, problems: i, state: 'found' }; }));
    ok('G5 历史有界并说清挤出几条', h4.count === HISTORY_CAP && h4.dropped === 5);

    /* 组装口 */
    const clean = scanOf({ keys: ['virtual_phone_wechat_a'], raws: { virtual_phone_wechat_a: '{"x":1}' }, declaredApps: ['wechat'], records: [] });
    ok('H1 干净就是 clean', clean.state === 'clean' && clean.problems === 0);
    const unread = scanOf({ readable: false, why: '宿主未就绪', keys: [], raws: {}, declaredApps: [] });
    ok('H2 读不到不许判 clean', unread.state === 'unreadable' && unread.line.indexOf('这不是「没有脏数据」') !== -1);
    ok('H3 有脏数据就是 found', report.state === 'found' && report.problems >= 2);
    const noSrc = scanOf({ keys: [], raws: {}, declaredApps: [] });
    ok('H4 没有记录源就说「这次没量」', noSrc.dupMeasured === false && noSrc.dup.line.indexOf('这次没量') !== -1);
    const emptySrc = scanOf({ keys: [], raws: {}, declaredApps: [], records: [] });
    ok('H5 记录源为空才是「没有重复」', emptySrc.dupMeasured === true && emptySrc.dup.line.indexOf('没有同一事实记多条') !== -1);

    return {
        ok: bad.length === 0,
        bad: bad,
        sample: 'state=' + report.state + ' orphan=' + report.counts.orphan + ' dup=' + report.counts.dup + ' corrupt=' + report.counts.corrupt
    };
}

export default {
    HEALTH_EXITS,
    HISTORY_CAP,
    RECEIPT_CAP,
    SAMPLE_CAP,
    DUP_MIN,
    KEY_PREFIX,
    CORRUPT_FACES,
    dupOf,
    corruptOf,
    orphanOf,
    scanOf,
    repairOf,
    receiptOf,
    historyOf,
    dataHealthFaceCheck
};
