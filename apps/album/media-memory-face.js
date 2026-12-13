import { numOrNull } from '../../config/num-gate.js';
/**
 * apps/album/media-memory-face.js — R28-EO13 媒体内存治理面（纯函数，六件事）
 *
 * 这一包治的欠债（先取证，再动手）：
 *   R25-O3 的 `config/media-lifetime.js` 只做了三件 —— **上限**（`ML_MAX_LIVE`）、
 *   **淘汰**（`mlSweep` 按 FIFO 丢最旧）、**回执**（`mlReceipt` 逐条留痕）；
 *   `config/media-cache.js` 另有一套字节 / 条数上限与 `stats()`。
 *   而「媒体内存治理」这六个子能力里，**重取 / 统计 / 告警 / 降级**在全仓没有一处活着的判据：
 *     · 重取：释放掉的图再点一次，没有任何地方回答「该不该再取 / 取几次就不取了」；
 *     · 统计：`stats()` 报 hits/misses，但**没有「样本够不够」这一层** ——
 *       两次命中就报 50% 命中率，读的人会当真；
 *     · 告警：超上限只是静默丢最旧，用户与维护者都收不到任何一句话；
 *     · 降级：内存吃紧时没有任何地方说「这一档该改成只出缩略图 / 干脆不缓存」。
 *   本面不重算任何上限（读 `ML_MAX_LIVE` / `mediaCache.stats()` / `MEDIA_FACES` 的真源），
 *   只把「六件事各自该说什么」变成可核对的行。
 *
 * 三条纪律：
 *   ① **读不到就是读不到**：缺读数一律 `unknown`，绝不报 0 字节 / 0% 命中；
 *   ② **unknown 桶不并入已释放**：`mlSweep` 的 unknown 是「要人来判」，不是「已回收」；
 *   ③ **降级只改策略，不改数据**：三档说的都是「接下来怎么取」，不删任何一张图。
 *
 * 诚实边界（页面与报告里也写一遍）：
 *   · 本面不测真内存：`performance.memory` 只有 Chromium 家族有，读不到就 unknown；
 *   · 它证明的是「读数与判据对齐」，不证明真机上位图一定被回收（那要浏览器层实测）；
 *   · 缓存上限是**每条会话**的设置值，跨重启的历史不在本面里。
 */
import {
    ML_MAX_LIVE,
    ML_MEMORY_TOLERANCE_PCT,
    ML_RECEIPT_LIMIT,
    mlBytesOfSrc,
    mlVerdict,
} from '../../config/media-lifetime.js';
import { MEDIA_FACES, DEFAULT_MAX_BYTES, DEFAULT_MAX_ENTRIES } from '../../config/media-cache.js';

/** 六件事闭集（页面按这个顺序画，少一件就是半包）。 */
export const MEDIA_MEMORY_LEGS = Object.freeze([
    'cap', 'eviction', 'refetch', 'statistics', 'alert', 'degradation',
]);
/** 重取决策闭集。 */
export const REFETCH_FACES = Object.freeze({
    none: '不用取（已经在缓存里）',
    fetch: '可以再取一次',
    throttled: '刚取过，先等一会儿',
    'give-up': '失败次数到顶，不再自动重试',
    'do-not-refetch': '这张图不存在，重取只会再失败一次',
    unknown: '说不清该不该取（不做决定）',
});
/** 告警级别闭集（从重到轻）。 */
export const ALERT_LEVELS = Object.freeze(['crit', 'warn', 'info', 'none']);
/** 降级三档。 */
export const MEMORY_TIERS = Object.freeze({
    full: '全尺寸',
    'thumbnail-only': '只出缩略图',
    'no-cache': '不缓存（每次都取）',
});
/** 命中率样本下限：少于这么多次，报「样本不足」而不是报一个百分数。 */
export const STATS_MIN_SAMPLES = 10;
/** 同一键的重取节流窗口（毫秒）。 */
export const REFETCH_THROTTLE_MS = 4000;
/** 自动重试的失败次数上限。 */
export const REFETCH_MAX_ATTEMPTS = 2;

function isPlain(v) {
    return !!v && typeof v === 'object' && !Array.isArray(v);
}
function str(v) {
    return typeof v === 'string' ? v : (v === null || v === undefined ? '' : String(v));
}
function listOf(v) {
    return Array.isArray(v) ? v : [];
}
function numOr(v) {
    /* [R29 收口] 纯转发到全仓唯一实现。原写法把 [] 读成 0、true 读成 1、'  ' 读成 0，
     *   而在读数面上「没给」与「给了 0」处置相反。 */
    return numOrNull(v);
}
function msText(ms) {
    const n = numOr(ms);
    return n === null ? '没读数' : (String(Math.round(n)) + ' 毫秒');
}
function bytesText(b) {
    const n = numOr(b);
    if (n === null) return '没读数';
    if (n >= 1024 * 1024) return (Math.round((n / (1024 * 1024)) * 10) / 10) + ' MB';
    if (n >= 1024) return (Math.round((n / 1024) * 10) / 10) + ' KB';
    return String(Math.round(n)) + ' 字节';
}
function pctText(p) {
    const n = numOr(p);
    return n === null ? '没读数' : (String(Math.round(n * 10) / 10) + '%');
}

/* ---------------------------------------------------------------- 一、上限 */
/**
 * 上限：三条各有各的读数（字节 / 条数 / 同时存活），**谁先顶到由读数说，不由函数猜**。
 *
 * @param {object|null} stats `mediaCache.stats()` 的返回
 * @param {number|null} liveCount 当前存活句柄数（album 台账的 size）
 * @returns `{state, rows, worst, line}`
 *   `worst`：`{kind, used, limit, pct}` 或 null（读数缺失时不评「谁最紧」）
 */
export function capOf(stats, liveCount) {
    const s = isPlain(stats) ? stats : null;
    const rows = [];
    const ratios = [];
    const bytes = s ? numOr(s.bytes) : null;
    const maxBytes = s ? numOr(s.maxBytes) : null;
    const entries = s ? numOr(s.entries) : null;
    const maxEntries = s ? numOr(s.maxEntries) : null;
    const live = numOr(liveCount);

    if (bytes === null || maxBytes === null || maxBytes <= 0) {
        rows.push({ kind: 'bytes', line: '字节上限：' + (maxBytes === null ? '读不到上限' : bytesText(maxBytes)) + '，已用 ' + bytesText(bytes) + '（判不了紧不紧）', pct: null });
    } else {
        const pct = (bytes / maxBytes) * 100;
        ratios.push({ kind: 'bytes', used: bytes, limit: maxBytes, pct: pct });
        rows.push({ kind: 'bytes', line: '字节：' + bytesText(bytes) + ' / ' + bytesText(maxBytes) + '（' + pctText(pct) + '）', pct: pct });
    }
    if (entries === null || maxEntries === null || maxEntries <= 0) {
        rows.push({ kind: 'entries', line: '条数上限：' + (maxEntries === null ? '读不到上限' : String(maxEntries) + ' 条') + '，已用 ' + (entries === null ? '读不到' : String(entries) + ' 条'), pct: null });
    } else {
        const pct = (entries / maxEntries) * 100;
        ratios.push({ kind: 'entries', used: entries, limit: maxEntries, pct: pct });
        rows.push({ kind: 'entries', line: '条数：' + String(entries) + ' / ' + String(maxEntries) + '（' + pctText(pct) + '）', pct: pct });
    }
    if (live === null) {
        rows.push({ kind: 'live', line: '同时存活：读不到（上限 ' + String(ML_MAX_LIVE) + '）', pct: null });
    } else {
        const pct = ML_MAX_LIVE > 0 ? (live / ML_MAX_LIVE) * 100 : null;
        if (pct !== null) ratios.push({ kind: 'live', used: live, limit: ML_MAX_LIVE, pct: pct });
        rows.push({ kind: 'live', line: '同时存活：' + String(live) + ' / ' + String(ML_MAX_LIVE) + (pct === null ? '' : ('（' + pctText(pct) + '）')), pct: pct });
    }

    /* 缺的是哪几条：缺一条就不许断言「最紧的是 X」——缺的那条可能更紧 */
    const missing = rows.filter(function (r) { return r.pct === null; }).map(function (r) { return r.kind; });
    const state = (!s && live === null) ? 'unknown' : (ratios.length === 3 ? 'ok' : 'partial');
    const worst = ratios.length
        ? ratios.slice().sort(function (a, b) { return b.pct - a.pct; })[0]
        : null;
    const line = state === 'unknown'
        ? '三条上限一条读数都没拿到（不是「都很宽裕」）'
        : (state === 'partial'
            ? ('只有 ' + String(ratios.length) + '/3 条读数，缺 ' + missing.join('、') + '，不能断言哪条最紧（缺的那条可能更紧）')
            : ('最紧的是 ' + worst.kind + '（' + pctText(worst.pct) + '）' + (worst.pct >= 100 ? '，已经顶到上限，下一次取就会淘汰别人' : '')));
    return { state, rows, worst, missing, line };
}

/* ---------------------------------------------------------------- 二、淘汰 */
/**
 * 淘汰：把「丢了几条 / 丢的是什么动作 / 有没有说不清怎么释放的」分开报。
 *
 * @param {object|null} stats `mediaCache.stats()`
 * @param {Array|null} receipts `mlReceipt` 攒下的回执
 * @param {Array|null} live 当前存活句柄（可选，只用来核对条数）
 * @param {Array|null} unknown 扫出但说不清动作的句柄（`mlSweep().unknown`）
 * @returns `{state, evicted, released, unknown, byAction, rows, line}`
 */
export function evictionOf(stats, receipts, live, unknown) {
    const s = isPlain(stats) ? stats : null;
    const list = listOf(receipts).filter(function (x) { return isPlain(x); });
    const unknowns = listOf(unknown).filter(function (x) { return isPlain(x); });
    const evictions = s ? numOr(s.evictions) : null;
    const releaseCount = s ? numOr(s.releaseCount) : null;
    const releasedBytes = s ? numOr(s.releasedBytes) : null;

    const byAction = {};
    let okCount = 0;
    let failCount = 0;
    for (const r of list) {
        const action = str(r.action) || 'unknown';
        byAction[action] = (byAction[action] || 0) + 1;
        if (r.ok === true) okCount += 1; else failCount += 1;
    }
    const rows = [];
    rows.push({
        kind: 'cache',
        line: '缓存侧：淘汰 ' + (evictions === null ? '读不到' : (String(evictions) + ' 次'))
            + '，整批清空 ' + (releaseCount === null ? '读不到' : (String(releaseCount) + ' 次'))
            + '（共释放 ' + bytesText(releasedBytes) + '）'
    });
    const actionKeys = Object.keys(byAction).sort();
    for (const a of actionKeys) {
        rows.push({ kind: 'action', line: '动作 ' + a + '：' + String(byAction[a]) + ' 条回执（成功 ' + String(okCount) + ' / 失败 ' + String(failCount) + ' 条合计口径见下一行）' });
    }
    rows.push({
        kind: 'receipts',
        line: '回执台账：' + String(list.length) + ' 条（成功 ' + String(okCount) + '，失败 ' + String(failCount) + '，上限 ' + String(ML_RECEIPT_LIMIT) + ' 条）'
    });
    rows.push({
        kind: 'unknown',
        line: unknowns.length
            ? ('说不清怎么释放的：' + String(unknowns.length) + ' 条（不算已释放，要人来判）')
            : '没有说不清怎么释放的句柄'
    });

    const state = (evictions === null && !list.length && !unknowns.length) ? 'unknown' : 'ok';
    const line = state === 'unknown'
        ? '淘汰账一条读数都没有（不是「一条都没淘汰」）'
        : ('淘汰 ' + (evictions === null ? '读不到' : String(evictions)) + ' 次 / 回执 ' + String(list.length)
            + ' 条 / 未知待判 ' + String(unknowns.length) + ' 条'
            + (unknowns.length ? '（未知不算已释放）' : ''));
    return {
        state: state,
        evicted: evictions,
        released: releaseCount,
        releasedBytes: releasedBytes,
        receipts: list.length,
        okCount: okCount,
        failCount: failCount,
        unknown: unknowns.length,
        liveCount: listOf(live).length,
        byAction: byAction,
        rows: rows,
        line: line,
    };
}

/* ---------------------------------------------------------------- 三、重取 */
/**
 * 重取：**该不该再取一次**，以及为什么。
 *
 * 依据按优先级（先说「不用取 / 不许取」，再说「能不能取」）：
 *   ① 已经在缓存里（loaded），就是不取；
 *   ② 这张图不存在（absent），就是 do-not-refetch（再取只会再失败一次，且会把「不存在」写成「网络问题」）；
 *   ③ 失败次数到顶，就是 give-up；
 *   ④ 刚取过（节流窗口内），就是 throttled；
 *   ⑤ 其余（miss / failed 但没到顶），就是 fetch。
 * 说不清（没 key / 没读数）就是 unknown，不做决定。
 *
 * @param {string} key
 * @param {{face?:string, attempts?:number, lastAt?:number, now?:number, throttleMs?:number, maxAttempts?:number}} ctx
 * @returns `{face, canFetch, waitMs, line}`
 */
export function refetchOf(key, ctx) {
    const k = str(key);
    const c = isPlain(ctx) ? ctx : {};
    const face = str(c.face);
    const attempts = numOr(c.attempts);
    const lastAt = numOr(c.lastAt);
    const now = numOr(c.now);
    const throttle = numOr(c.throttleMs) === null ? REFETCH_THROTTLE_MS : numOr(c.throttleMs);
    const maxAttempts = numOr(c.maxAttempts) === null ? REFETCH_MAX_ATTEMPTS : numOr(c.maxAttempts);
    const mk = function (f, waitMs, line) {
        return { key: k, face: f, canFetch: f === 'fetch', waitMs: waitMs === undefined ? null : waitMs, line: line };
    };
    if (!k) return mk('unknown', null, '没有键，不做重取决定');
    if (face === 'loaded') return mk('none', null, '已经在缓存里，不用再取');
    if (face === 'absent') return mk('do-not-refetch', null, '这张图不存在（absent），再取只会再失败一次');
    if (attempts !== null && maxAttempts !== null && attempts >= maxAttempts) {
        return mk('give-up', null, '已经失败 ' + String(attempts) + ' 次（上限 ' + String(maxAttempts) + '），不再自动重试');
    }
    if (lastAt !== null && now !== null && throttle !== null) {
        const elapsed = now - lastAt;
        if (elapsed >= 0 && elapsed < throttle) {
            return mk('throttled', throttle - elapsed, '刚取过 ' + msText(elapsed) + '，还要等 ' + msText(throttle - elapsed));
        }
    }
    if (face === 'missing' || face === 'failed') {
        return mk('fetch', 0, face === 'failed'
            ? ('上次失败（已试 ' + (attempts === null ? '次数读不到' : String(attempts)) + ' 次），可以再取')
            : '缓存里没有，去取一次');
    }
    return mk('unknown', null, '说不清这张图现在什么状态（' + (face || '没给 face') + '），不做重取决定');
}

/* ---------------------------------------------------------------- 四、统计 */
/**
 * 统计：命中率**只有在样本够的时候才给百分数**，不够就说不够。
 *
 * @param {object|null} stats `mediaCache.stats()`
 * @param {{minSamples?:number}} [opts]
 * @returns `{state, hitRate, samples, rows, line}`
 */
export function statisticsOf(stats, opts) {
    const s = isPlain(stats) ? stats : null;
    const o = isPlain(opts) ? opts : {};
    const minSamples = numOr(o.minSamples) === null ? STATS_MIN_SAMPLES : numOr(o.minSamples);
    const hits = s ? numOr(s.hits) : null;
    const misses = s ? numOr(s.misses) : null;
    const samples = (hits === null || misses === null) ? null : hits + misses;
    const bytes = s ? numOr(s.bytes) : null;
    const maxBytes = s ? numOr(s.maxBytes) : null;
    const entries = s ? numOr(s.entries) : null;
    const evictions = s ? numOr(s.evictions) : null;

    const rows = [];
    let hitRate = null;
    let state = 'ok';
    if (samples === null) {
        state = 'unknown';
        rows.push({ kind: 'hitRate', line: '命中率：读不到命中 / 未命中次数' });
    } else if (samples < minSamples) {
        state = 'thin';
        rows.push({ kind: 'hitRate', line: '命中率：样本不足（' + String(samples) + ' 次 < ' + String(minSamples) + ' 次），不给百分数' });
    } else {
        hitRate = hits / samples;
        rows.push({ kind: 'hitRate', line: '命中率：' + pctText(hitRate * 100) + '（' + String(hits) + ' 命中 / ' + String(samples) + ' 次取）' });
    }
    const avgBytes = (entries !== null && entries > 0 && bytes !== null) ? bytes / entries : null;
    rows.push({ kind: 'avgBytes', line: '平均每条：' + (avgBytes === null ? '算不出（条目数或字节读不到）' : bytesText(avgBytes)) });
    const fillPct = (bytes !== null && maxBytes !== null && maxBytes > 0) ? (bytes / maxBytes) * 100 : null;
    rows.push({ kind: 'fill', line: '占用：' + (fillPct === null ? '读不到上限或已用' : (pctText(fillPct) + '（' + bytesText(bytes) + ' / ' + bytesText(maxBytes) + '）')) });
    const evictPerSample = (evictions !== null && samples !== null && samples > 0) ? evictions / samples : null;
    rows.push({
        kind: 'evictRate',
        line: '淘汰比：' + (evictPerSample === null ? '算不出（淘汰次数或样本读不到）' : (pctText(evictPerSample * 100) + '（每 100 次取淘汰 ' + String(Math.round(evictPerSample * 100)) + ' 条）'))
    });
    const line = state === 'unknown'
        ? '统计读不到（不是「命中率为 0」）'
        : (state === 'thin'
            ? ('样本太少（' + String(samples) + ' 次），不给命中率')
            : ('命中率 ' + pctText(hitRate * 100) + ' / ' + String(samples) + ' 次取 / 淘汰 ' + String(evictions === null ? '读不到' : evictions) + ' 次'));
    return { state, hitRate, samples, rows, line };
}

/* ---------------------------------------------------------------- 五、告警 */
/**
 * 告警：**每条都要说出依据**；读不到本身也要出一条（读不到 ≠ 一切正常）。
 *
 * @param {object} cap `capOf` 的返回
 * @param {object} statsView `statisticsOf` 的返回
 * @param {object} evict `evictionOf` 的返回
 * @returns `{level, items, rows, line}` items 每项 `{level, code, line}`
 */
export function alertOf(cap, statsView, evict) {
    const c = isPlain(cap) ? cap : {};
    const st = isPlain(statsView) ? statsView : {};
    const ev = isPlain(evict) ? evict : {};
    const items = [];

    if (c.state === 'unknown' || st.state === 'unknown') {
        items.push({ level: 'info', code: 'no-reading', line: '读数没拿到 —— 不当作「一切正常」，也不许猜一个容量出来' });
    }
    const capMissing = listOf(c.missing).filter(function (x) { return typeof x === 'string'; });
    if (c.state === 'partial') {
        items.push({ level: 'info', code: 'cap-partial', line: '上限读数不全（缺 ' + capMissing.join('、') + '），不能断言最紧的是哪条' });
    }
    const worst = isPlain(c.worst) ? c.worst : null;
    if (worst && worst.pct >= 100) {
        items.push({ level: 'crit', code: 'at-cap', line: worst.kind + ' 已经顶到上限（' + pctText(worst.pct) + '），下一次取就会淘汰别人' });
    } else if (worst && worst.pct >= 85) {
        items.push({ level: 'warn', code: 'near-cap', line: worst.kind + ' 用到 ' + pctText(worst.pct) + '，离上限只剩 ' + pctText(100 - worst.pct) });
    }
    if (st.state === 'ok' && numOr(st.hitRate) !== null && st.hitRate < 0.3) {
        items.push({ level: 'warn', code: 'low-hit-rate', line: '命中率只有 ' + pctText(st.hitRate * 100) + '（' + String(st.samples) + ' 次样本），可能在反复取同一批图' });
    }
    if (st.state === 'thin') {
        items.push({ level: 'info', code: 'thin-samples', line: '样本只有 ' + String(st.samples) + ' 次，命中率还不可信（不是坏消息）' });
    }
    const unknownCount = numOr(ev.unknown);
    if (unknownCount !== null && unknownCount > 0) {
        items.push({ level: 'warn', code: 'unknown-release', line: '有 ' + String(unknownCount) + ' 条说不清怎么释放的句柄（未知不等于已释放，要人来判）' });
    }
    const failCount = numOr(ev.failCount);
    if (failCount !== null && failCount > 0) {
        items.push({ level: 'warn', code: 'release-failed', line: '有 ' + String(failCount) + ' 条释放回执是失败（ok=false 不写成 true）' });
    }
    if (!items.length) items.push({ level: 'none', code: 'all-good', line: '三条上限都没到 85%，命中率与淘汰比都没异常' });

    const order = { crit: 0, warn: 1, info: 2, none: 3 };
    items.sort(function (a, b) { return (order[a.level] === undefined ? 9 : order[a.level]) - (order[b.level] === undefined ? 9 : order[b.level]); });
    const level = items[0].level;
    const rows = items.map(function (it) {
        return { name: it.code, line: '[' + it.level + '] ' + it.line };
    });
    return { level: level, items: items, rows: rows, line: '告警 ' + String(items.length) + ' 条，最高 ' + level };
}

/* ---------------------------------------------------------------- 六、降级 */
/**
 * 降级：只改**接下来怎么取**，不删数据、不清缓存。
 *
 * 三档：
 *   · full           —— 没有 warn 以上的告警：照常全尺寸；
 *   · thumbnail-only —— 有 warn（接近上限 / 命中率低 / 有未知待判 / 释放失败）：先出缩略图，点开再取全尺寸；
 *   · no-cache       —— 有 crit（已经顶到上限）：这一轮不写缓存，每次都从源取，避免继续挤别人。
 *
 * @param {object} alert `alertOf` 的返回
 * @returns `{tier, tierText, mode, evidence, line}`
 */
export function degradationOf(alert) {
    const a = isPlain(alert) ? alert : {};
    const items = listOf(a.items).filter(function (x) { return isPlain(x); });
    const crit = items.filter(function (x) { return x.level === 'crit'; });
    const warn = items.filter(function (x) { return x.level === 'warn'; });
    const evidence = items
        .filter(function (x) { return x.level === 'crit' || x.level === 'warn' || x.code === 'no-reading'; })
        .map(function (x) { return x.line; });
    if (crit.length) {
        return {
            tier: 'no-cache',
            tierText: MEMORY_TIERS['no-cache'],
            mode: { writeCache: false, fullSize: true, reason: 'cache-at-cap' },
            evidence: evidence,
            line: '降到「不缓存」：这一轮每次都从源取（依据：' + evidence.join('；') + '）。不删任何已有缓存，也不改数据'
        };
    }
    if (warn.length) {
        return {
            tier: 'thumbnail-only',
            tierText: MEMORY_TIERS['thumbnail-only'],
            mode: { writeCache: true, fullSize: false, reason: 'near-cap-or-unhealthy' },
            evidence: evidence,
            line: '降到「只出缩略图」：先给缩略图，点开再取全尺寸（依据：' + evidence.join('；') + '）。不删数据'
        };
    }
    return {
        tier: 'full',
        tierText: MEMORY_TIERS.full,
        mode: { writeCache: true, fullSize: true, reason: 'healthy' },
        evidence: evidence,
        line: evidence.length
            ? ('照常全尺寸（有一条提示但不构成降级：' + evidence.join('；') + '）')
            : '照常全尺寸（没有 warn 以上的告警）'
    };
}

/* ---------------------------------------------------------------- 自检 */
/**
 * 自检：只验纯逻辑，不碰 DOM / storage / 真计时器。
 * @returns `{ok, bad, sample}`
 */
export function mediaMemorySelfCheck() {
    const bad = [];
    const ok = function (cond, msg) { if (!cond) bad.push(msg); };

    const statsOk = { bytes: 6 * 1024 * 1024, maxBytes: 24 * 1024 * 1024, entries: 30, maxEntries: 120, hits: 40, misses: 60, evictions: 3, releaseCount: 1, releasedBytes: 2 * 1024 * 1024, failures: 1, absents: 2 };
    const statsFull = { bytes: 24 * 1024 * 1024, maxBytes: 24 * 1024 * 1024, entries: 120, maxEntries: 120, hits: 10, misses: 10, evictions: 20, releaseCount: 0, releasedBytes: 0, failures: 0, absents: 0 };

    /* A 上限 */
    const c1 = capOf(statsOk, 2);
    ok(c1.state === 'ok', 'A1 有读数就是 ok');
    ok(c1.worst && c1.worst.kind === 'live', 'A2 同时存活 2/2 最紧（100%）');
    ok(c1.line.indexOf('顶到上限') !== -1, 'A3 顶到上限要说出来');
    const c2 = capOf(null, null);
    ok(c2.state === 'unknown', 'A4 一条读数都没有是 unknown');
    ok(c2.line.indexOf('不是「都很宽裕」') !== -1, 'A5 unknown 要说清不是宽裕');
    ok(c2.worst === null, 'A6 读数缺失时不评「谁最紧」');
    const c3 = capOf(statsOk, null);
    ok(c3.state === 'partial', 'A7 缺一条读数就是 partial');
    ok(c3.rows.length === 3, 'A8 三条上限各一行（缺的也说缺）');
    ok(c3.rows[2].pct === null, 'A9 读不到的那条 pct 是 null 不编 0');
    ok(c3.missing.length === 1 && c3.missing[0] === 'live', 'A10 说出了缺哪一条');
    ok(c3.line.indexOf('最紧的是') === -1, 'A11 读数不全不评「最紧的是 X」（缺的可能更紧）');
    const aPartial = alertOf(c3, statisticsOf(statsOk), evictionOf(statsOk, [], [], []));
    ok(aPartial.items.some(function (i) { return i.code === 'cap-partial'; }), 'A12 上限读数不全要出 info（不许当 all-good）');

    /* B 淘汰 */
    const receipts = [
        { id: 'a', kind: 'image', action: 'detach-src', ok: true, at: 1 },
        { id: 'b', kind: 'video', action: 'pause-and-detach', ok: false, at: 2 },
        { id: 'c', kind: 'pdf', action: 'unknown', ok: false, at: 3 }
    ];
    const e1 = evictionOf(statsOk, receipts, [{}, {}], [{ id: 'c', why: 'bad-kind' }]);
    ok(e1.state === 'ok', 'B1 有读数就是 ok');
    ok(e1.receipts === 3 && e1.okCount === 1 && e1.failCount === 2, 'B2 回执成功失败分开数');
    ok(e1.unknown === 1, 'B3 unknown 桶单列');
    ok(e1.byAction['pause-and-detach'] === 1 && e1.byAction['unknown'] === 1, 'B4 动作分面');
    ok(e1.rows.some(function (r) { return r.line.indexOf('不算已释放') !== -1; }), 'B5 unknown 不并入已释放');
    const e2 = evictionOf(null, [], [], []);
    ok(e2.state === 'unknown', 'B6 没读数不吹「零淘汰」');

    /* C 重取 */
    ok(refetchOf('k', { face: 'loaded' }).face === 'none', 'C1 已在缓存不用取');
    ok(refetchOf('k', { face: 'absent' }).face === 'do-not-refetch', 'C2 不存在的不重取');
    ok(refetchOf('k', { face: 'absent' }).line.indexOf('再失败一次') !== -1, 'C3 要说清为什么（不是网络问题）');
    ok(refetchOf('k', { face: 'failed', attempts: 2 }).face === 'give-up', 'C4 失败到顶不再自动重试');
    const r1 = refetchOf('k', { face: 'missing', lastAt: 1000, now: 1500, throttleMs: 4000 });
    ok(r1.face === 'throttled' && r1.waitMs === 3500 && r1.canFetch === false, 'C5 节流窗口内不给取，并说出还要等多久');
    ok(refetchOf('k', { face: 'missing', lastAt: 1000, now: 9000, throttleMs: 4000 }).face === 'fetch', 'C6 过了窗口可以取');
    ok(refetchOf('', { face: 'missing' }).face === 'unknown', 'C7 没键不做决定');
    ok(refetchOf('k', {}).face === 'unknown', 'C8 没 face 不做决定');
    ok(refetchOf('k', { face: 'missing' }).canFetch === true, 'C9 fetch 才 canFetch');

    /* D 统计 */
    const s1 = statisticsOf(statsOk);
    ok(s1.state === 'ok' && s1.hitRate === 0.4, 'D1 命中率按真读数算');
    ok(s1.samples === 100, 'D2 样本是命中加未命中');
    const s2 = statisticsOf({ hits: 1, misses: 1 });
    ok(s2.state === 'thin' && s2.hitRate === null, 'D3 样本不足不给百分数');
    ok(s2.line.indexOf('样本太少') !== -1, 'D4 说明样本太少');
    const s3 = statisticsOf(null);
    ok(s3.state === 'unknown', 'D5 读不到是 unknown');
    ok(s3.line.indexOf('不是「命中率为 0」') !== -1, 'D6 unknown 不许写成 0%');
    ok(statisticsOf({ bytes: 1000, maxBytes: 1000, entries: 0, hits: 5, misses: 5 }).rows[1].line.indexOf('算不出') !== -1, 'D7 条目为 0 时平均算不出（不除零）');

    /* E 告警 */
    const aFull = alertOf(capOf(statsFull, 2), statisticsOf(statsFull), evictionOf(statsFull, [], [], []));
    ok(aFull.level === 'crit', 'E1 顶满上限是 crit');
    ok(aFull.items[0].code === 'at-cap', 'E2 crit 点名 at-cap');
    const aNone = alertOf(capOf(statsOk, 1), statisticsOf(statsOk), evictionOf(statsOk, [], [], []));
    ok(aNone.level === 'none', 'E3 都正常就是 none');
    const aUnk = alertOf(capOf(null, null), statisticsOf(null), evictionOf(null, [], [], []));
    ok(aUnk.items.some(function (i) { return i.code === 'no-reading'; }), 'E4 读不到要出 info（不是一切正常）');
    ok(aUnk.level !== 'none', 'E5 读不到不许判 none');
    const aThin = alertOf(capOf(statsOk, 1), statisticsOf({ hits: 1, misses: 1 }), evictionOf(statsOk, [], [], []));
    ok(aThin.items.some(function (i) { return i.code === 'thin-samples'; }), 'E6 样本不足出一条 info');
    const aUnknownRelease = alertOf(capOf(statsOk, 1), statisticsOf(statsOk), evictionOf(statsOk, [], [], [{ id: 'x' }]));
    ok(aUnknownRelease.level === 'warn', 'E7 有未知待判是 warn');

    /* F 降级 */
    ok(degradationOf(aFull).tier === 'no-cache', 'F1 crit 降到不缓存');
    ok(degradationOf(aFull).mode.writeCache === false, 'F2 不缓存这一档真的不写缓存');
    ok(degradationOf(aThin).tier === 'full', 'F3 只有 info 不降级');
    ok(degradationOf(aUnknownRelease).tier === 'thumbnail-only', 'F4 warn 降到只出缩略图');
    ok(degradationOf(aUnknownRelease).mode.fullSize === false, 'F5 缩略图档不给全尺寸');
    ok(degradationOf(aNone).tier === 'full', 'F6 正常不降级');
    ok(degradationOf(aFull).line.indexOf('不删任何已有缓存') !== -1, 'F7 降级不改数据要说清');
    ok(degradationOf(aFull).evidence.length > 0, 'F8 降级要给依据');

    /* G 真源对齐 */
    ok(MEDIA_MEMORY_LEGS.length === 6, 'G1 六件事');
    ok(ML_MAX_LIVE === 2, 'G2 同时存活上限读真源');
    ok(MEDIA_FACES.loaded === '已缓存', 'G3 缓存三态读真源（不另写一份）');
    ok(DEFAULT_MAX_BYTES > 0 && DEFAULT_MAX_ENTRIES > 0, 'G4 缓存默认上限读真源');
    ok(ML_MEMORY_TOLERANCE_PCT === 10, 'G5 容差读真源');
    ok(ML_RECEIPT_LIMIT === 64, 'G6 回执上限读真源');
    ok(Object.keys(REFETCH_FACES).length === 6, 'G7 重取六态闭集');
    ok(ALERT_LEVELS.join(',') === 'crit,warn,info,none', 'G8 告警四级闭集');
    ok(Object.keys(MEMORY_TIERS).length === 3, 'G9 降级三档');
    ok(mlBytesOfSrc('data:image/png;base64,AAAA') === 3, 'G10 字节估算读真源（4 字符 3 字节）');
    ok(mlVerdict(null, 5).face === 'unknown', 'G11 内存对拍读真源（缺读数 unknown）');

    return {
        ok: bad.length === 0,
        bad: bad,
        sample: 'cap=' + c1.state + ' worst=' + (c1.worst ? c1.worst.kind : 'null')
            + ' hitRate=' + (s1.hitRate === null ? 'null' : s1.hitRate)
            + ' alert=' + aFull.level + ' tier=' + degradationOf(aFull).tier
    };
}

export default {
    MEDIA_MEMORY_LEGS,
    REFETCH_FACES,
    ALERT_LEVELS,
    MEMORY_TIERS,
    STATS_MIN_SAMPLES,
    REFETCH_THROTTLE_MS,
    REFETCH_MAX_ATTEMPTS,
    capOf,
    evictionOf,
    refetchOf,
    statisticsOf,
    alertOf,
    degradationOf,
    mediaMemorySelfCheck,
};