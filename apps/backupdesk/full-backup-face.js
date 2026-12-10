/* ============================================================
 * apps/backupdesk/full-backup-face.js — R28-EO1「整机备份：能带走、能验、能回滚」
 * ------------------------------------------------------------
 * 计划原文是 `Full backup`：export / import / checksum / rollback / incremental / manifest。
 *
 * 执行前勘误：本仓**已经**有一大批备份内核（`config/data-backup.js` 的导出范围与导入计划、
 *   `config/backup-handoff.js` 的包文本往返、`config/recovery-hub.js` 的拍点/差异/选择性还原、
 *   `config/portable-recovery-hub.js` 的包体检），`apps/backupdesk/` 也已经是受控面。
 *   所以这一包缺的不是「有没有备份」，而是「这份备份**可不可信**」—— 代码里有两处活缝：
 *   ① `apps/security/system-full-snapshot-backup-engine.js` 的 `checksum` 是拿**随机串**拼出来的
 *      （一个固定前缀加一段随机字符）：**它不是校验和**。
 *      于是「导出时算过校验」这句在界面上永远成立，而它一次都没验过内容；
 *      同一个文件的 `restoreFromBackup` 只查 schemaVersion 与 payload 在不在，
 *      校验和**根本没参与判定** —— 被改过的包与原件走同一条「还原成功」。
 *   ② 没有任何地方产出 manifest（每个键多少字节、各自 hash 是多少），也没有增量
 *      （`computeSnapshotDiff` 是「快照 vs 当前」，不是「上一份清单 vs 这一份」），
 *      更没有「回滚到点名那个点」的判据（`restoreSnapshot` 只返还原数据，不判该不该回）。
 *
 * 本面六件事（每个都对应计划里的一个子能力）：
 *   ① `manifestOf`     清单：逐键 scope / 字节数 / hash，外加合计与跳过项
 *   ② `exportOf`       导出：确定性包体（同数据两次导出逐字节相同）+ 双 hash
 *   ③ `importOf`       导入前判定：JSON / schema / 包体 hash / 文档 hash / 清单逐行核对
 *   ④ `incrementalOf`  增量：两份清单比出 added / changed / removed（只认 hash）
 *   ⑤ `rollbackOf`     回滚：必须点名一个恢复点，并说清会写回几键、几键与现在不同
 *   ⑥ `checksumOf`     校验：真内容摘要（FNV-1a 32 位，UTF-8 字节口径），可带期望值比对
 *
 * 六条纪律：
 *   1. **导出必须确定性**：同一份数据导出两次必须逐字节相同。带进包体的时间戳会让
 *      「同一份数据的两个包」hash 不同，于是「比 hash」立刻失去意义。
 *   2. **checksum 只能算真内容**：不许随机数冒充。本面没有任何随机调用。
 *   3. **导入先验后写**：任何一个 hash 不符就**整包拒收**，不做「尽力而为」的局部导入。
 *   4. **增量只认 hash 变化**：不看时间戳、不看键的顺序（顺序由清单排序定）。
 *   5. **回滚必须点名**：不许自动挑「最近那个」，也不许对空恢复点假装回滚成功。
 *   6. **空包不是备份**：0 键导出直接拒绝；「清单为空」与「没有清单」分开报。
 *
 * 对外出口只有七个（其余一律内部）：`manifestOf` / `exportOf` / `importOf` /
 *   `incrementalOf` / `rollbackOf` / `checksumOf` / `fullBackupSelfCheck`。
 *
 * 诚实边界：本面只算不写 —— 不读 storage、不取墙钟（`now` 由调用方传入）、不碰 DOM、
 *   不联网。它证明的是「这一包内容能不能被验、被比、被定位回滚」，**不证明**写盘成功
 *   （写盘与写后回读在 `backupdesk-app.js` 的 `restoreSnapshotKeys` 那一侧，那一侧会回读）。
 *   它也不做压缩与加密：这两件事本包不做，故不做任何「已加密」的暗示。
 * ============================================================ */
'use strict';
import { numOrNull } from '../../config/num-gate.js';
import { safeStr } from '../../config/str-face.js';

/** 包体 schema：改版本号等于换契约，导入侧会明说「不认这个版本」。 */
export const FULL_BACKUP_SCHEMA = 'phone-backup@1';

/* ---------------- 内部：确定性序列化 / 摘要 / 字节数 ---------------- */

/** 确定性序列化：对象键按字典序，不留空白的 JSON 形态。同值必同串。 */
function stableValue(v) {
    if (v === null || v === undefined) return 'null';
    const t = typeof v;
    if (t === 'number') return Number.isFinite(v) ? String(v) : 'null';
    if (t === 'boolean') return v ? 'true' : 'false';
    if (t === 'string') return JSON.stringify(v);
    if (Array.isArray(v)) return '[' + v.map(stableValue).join(',') + ']';
    if (t === 'object') {
        const keys = Object.keys(v).sort();
        const parts = [];
        for (const k of keys) parts.push(JSON.stringify(String(k)) + ':' + stableValue(v[k]));
        return '{' + parts.join(',') + '}';
    }
    return 'null';
}

/** FNV-1a 32 位（UTF-16 码元按低/高字节两轮喂入，故非 ASCII 也全参与）。 */
function hashOf(text) {
    const s = String(text);
    let h = 0x811c9dc5;
    for (let i = 0; i < s.length; i += 1) {
        const code = s.charCodeAt(i);
        h = Math.imul(h ^ (code & 0xff), 0x01000193) >>> 0;
        h = Math.imul(h ^ ((code >>> 8) & 0xff), 0x01000193) >>> 0;
    }
    return 'fnv1a-' + h.toString(16).padStart(8, '0');
}

/** UTF-8 字节数（与「存到盘上是多少字节」同一口径；不引 Buffer，浏览器里也成立）。 */
function bytesOf(text) {
    const s = String(text);
    let n = 0;
    for (let i = 0; i < s.length; i += 1) {
        const c = s.charCodeAt(i);
        if (c < 0x80) n += 1;
        else if (c < 0x800) n += 2;
        else if (c >= 0xd800 && c <= 0xdbff) { n += 4; i += 1; }
        else n += 3;
    }
    return n;
}

/** 键的作用域：`chat::xxx` 归会话，其余归全局（与备份侧 scope::key 口径一致）。 */
function scopeOf(key) {
    const k = String(key);
    const cut = k.indexOf('::');
    return cut > 0 ? k.slice(0, cut) : 'global';
}

/** 把 [{key,value}] 收成「去重后的 payload + 排序后的清单行」，并数出被跳过的项。 */
function collectOf(entries) {
    const list = Array.isArray(entries) ? entries : [];
    const payload = {};
    const seen = new Set();
    let skipped = 0;
    for (const e of list) {
        const key = safeStr(e && e.key);
        if (!key || seen.has(key)) { skipped += 1; continue; }
        seen.add(key);
        payload[key] = (e && e.value === undefined) ? null : e.value;
    }
    const rows = Object.keys(payload).sort().map((k) => {
        const text = stableValue(payload[k]);
        return { key: k, scope: scopeOf(k), bytes: bytesOf(text), hash: hashOf(text) };
    });
    return { rows: rows, payload: payload, skipped: skipped };
}

/** 合计：键数 / 字节数 / 按作用域计数。 */
function totalsOf(rows) {
    let bytes = 0;
    const byScope = {};
    for (const r of rows) {
        bytes += r.bytes;
        byScope[r.scope] = (byScope[r.scope] || 0) + 1;
    }
    return { keys: rows.length, bytes: bytes, byScope: byScope };
}

/** 一句人话：scope 摘要（按名字排序，避免两次渲染不一致）。 */
function scopeLineOf(byScope) {
    const keys = Object.keys(byScope).sort();
    if (!keys.length) return '无作用域';
    const parts = [];
    for (const k of keys) parts.push(k + ' ' + String(byScope[k]));
    return parts.join(' / ');
}

/** 清单或行数组都收成行数组；认不出就是 null（「没有清单」与「空清单」分开）。 */
function rowsOfAny(v) {
    if (Array.isArray(v)) return v;
    if (v && typeof v === 'object' && Array.isArray(v.rows)) return v.rows;
    return null;
}

/** 从 [{key,value}] 造一条「key -> hash」索引，用于回滚判「与现在不同」。 */
function hashMapOf(entries) {
    const map = new Map();
    const list = Array.isArray(entries) ? entries : [];
    for (const e of list) {
        const key = safeStr(e && e.key);
        if (!key) continue;
        map.set(key, hashOf(stableValue((e && e.value === undefined) ? null : e.value)));
    }
    return map;
}

/* ---------------- ① 清单 ---------------- */

/**
 * 清单：逐键 scope / 字节数 / hash，外加合计与跳过项。
 * ok 只表示「这份清单有内容」—— 空清单不是「没问题」，是「没东西可备」，调用方要分开说。
 */
export function manifestOf(entries) {
    const got = collectOf(entries);
    const totals = totalsOf(got.rows);
    const ok = totals.keys > 0;
    let line = ok
        ? ('清单 ' + String(totals.keys) + ' 键 / ' + String(totals.bytes) + ' 字节（' + scopeLineOf(totals.byScope) + '）')
        : '清单是空的：一个键都没取到 —— 这不叫「备份没问题」，叫「没有东西可备」';
    if (got.skipped > 0) line += '；跳过 ' + String(got.skipped) + ' 项（没有键名或同一个键给了两份，不猜哪份对）';
    return {
        ok: ok,
        rows: got.rows,
        keys: totals.keys,
        bytes: totals.bytes,
        byScope: totals.byScope,
        skipped: got.skipped,
        line: line,
    };
}

/* ---------------- ⑥ 校验 ---------------- */

/**
 * 摘要：真内容算出来的字符串（不是随机串）。
 * 传了 expected 就当场比对 —— match 为 null 表示「没给期望值」，不是「对不上」。
 */
export function checksumOf(text, expected) {
    const s = (typeof text === 'string') ? text : '';
    const hash = hashOf(s);
    const want = (typeof expected === 'string' && expected) ? expected : '';
    const match = want ? (hash === want) : null;
    let line = '摘要 ' + hash + '（' + String(bytesOf(s)) + ' 字节 / ' + String(s.length) + ' 字符）';
    if (want) line += match ? '；与期望值一致' : ('；与期望值**不一致**（期望 ' + want + '）');
    return { ok: Boolean(hash), hash: hash, expected: want, match: match, chars: s.length, bytes: bytesOf(s), line: line };
}

/* ---------------- ② 导出 ---------------- */

/**
 * 导出：确定性包体 + 双 hash（payloadHash 认数据，bundleHash 认整份文档）。
 * 同一份数据、同一个 now 导出两次，text 必须逐字节相同（纪律 1）。
 * 0 键直接拒绝 —— 空包与「没备份」在界面上分不清，是这类功能最坏的谎（纪律 6）。
 */
export function exportOf(spec) {
    const opts = (spec && typeof spec === 'object') ? spec : {};
    const got = collectOf(opts.entries);
    const totals = totalsOf(got.rows);
    if (!totals.keys) {
        return {
            ok: false, state: 'no-entries', text: '', payloadHash: '', bundleHash: '',
            manifest: manifestOf([]),
            line: '没有键可导出：不生成空包（空包看起来像「备份成功」，实际一个字节都没带走）',
        };
    }
    const payloadHash = hashOf(stableValue(got.payload));
    const at = numOrNull(opts.now);
    const doc = {
        schema: FULL_BACKUP_SCHEMA,
        label: safeStr(opts.label) || '整机备份',
        createdAt: at === null ? 0 : at,
        manifest: { keys: totals.keys, bytes: totals.bytes, rows: got.rows },
        payloadHash: payloadHash,
        payload: got.payload,
    };
    const bundleHash = hashOf(stableValue(doc));
    const text = stableValue({ bundleHash: bundleHash, doc: doc });
    return {
        ok: true,
        state: 'ok',
        text: text,
        doc: doc,
        payloadHash: payloadHash,
        bundleHash: bundleHash,
        manifest: {
            ok: true, rows: got.rows, keys: totals.keys, bytes: totals.bytes,
            byScope: totals.byScope, skipped: got.skipped,
            line: '清单 ' + String(totals.keys) + ' 键 / ' + String(totals.bytes) + ' 字节（' + scopeLineOf(totals.byScope) + '）',
        },
        line: '已生成 ' + String(totals.keys) + ' 键 / ' + String(totals.bytes) + ' 字节的包（' + String(bytesOf(text)) + ' 字节文本），摘要 ' + bundleHash,
    };
}

/* ---------------- ③ 导入前判定 ---------------- */

/**
 * 导入前判定：五道关，任何一道不过就**整包拒收**（纪律 3）。
 * 本函数一个字节都不写：它只回答「这包能不能用、能用的话会写哪些键」。
 */
export function importOf(text) {
    const s = (typeof text === 'string') ? text : '';
    if (!s.trim()) {
        return { ok: false, state: 'empty', wouldWrite: 0, line: '没有文本可判（空输入不是「包没问题」）' };
    }
    let doc = null;
    try {
        doc = JSON.parse(s);
    } catch (e) {
        return { ok: false, state: 'bad-json', wouldWrite: 0, line: '这段不是 JSON（' + String((e && e.message) || 'parse error') + '），没有导入任何东西' };
    }
    if (!doc || typeof doc !== 'object' || Array.isArray(doc)) {
        return { ok: false, state: 'not-a-bundle', wouldWrite: 0, line: '这段 JSON 不是备份包（顶层不是对象）' };
    }
    const inner = (doc.doc && typeof doc.doc === 'object') ? doc.doc : doc;
    const sawSchema = safeStr(inner.schema);
    if (sawSchema !== FULL_BACKUP_SCHEMA) {
        return {
            ok: false, state: 'unsupported-schema', wouldWrite: 0, sawSchema: sawSchema,
            line: '版本不认：包上是「' + (sawSchema || '没有 schema') + '」，本机只认「' + FULL_BACKUP_SCHEMA + '」。不猜、不迁就',
        };
    }
    const payload = (inner.payload && typeof inner.payload === 'object' && !Array.isArray(inner.payload)) ? inner.payload : null;
    if (!payload) {
        return { ok: false, state: 'not-a-bundle', wouldWrite: 0, line: '包里有版本号却没有 payload —— 这不是一份完整备份' };
    }
    const payloadHash = hashOf(stableValue(payload));
    const wantPayload = safeStr(inner.payloadHash);
    if (!wantPayload || wantPayload !== payloadHash) {
        return {
            ok: false, state: 'payload-tampered', wouldWrite: 0,
            expected: wantPayload, actual: payloadHash,
            line: '数据被改过：包上写的摘要 ' + (wantPayload || '（空）') + '，按内容算出来是 ' + payloadHash + '。整包拒收',
        };
    }
    if (doc.doc && doc.bundleHash !== undefined) {
        const body = {};
        for (const k of Object.keys(doc.doc)) body[k] = doc.doc[k];
        const bodyHash = hashOf(stableValue(body));
        const wantBundle = safeStr(doc.bundleHash);
        if (!wantBundle || wantBundle !== bodyHash) {
            return {
                ok: false, state: 'doc-tampered', wouldWrite: 0,
                expected: wantBundle, actual: bodyHash,
                line: '包的信封被改过（不是数据，是清单/标签/时间那一层）：' + (wantBundle || '（空）') + ' 对不上 ' + bodyHash + '。整包拒收',
            };
        }
    }
    const keys = Object.keys(payload).sort();
    const recomputed = manifestOf(keys.map((k) => ({ key: k, value: payload[k] })));
    const statedRows = rowsOfAny(inner.manifest);
    if (statedRows) {
        const bad = [];
        const stated = new Map();
        for (const r of statedRows) {
            const key = safeStr(r && r.key);
            if (key) stated.set(key, r);
        }
        const seenInRows = new Set();
        for (const row of recomputed.rows) {
            const was = stated.get(row.key);
            if (!was) { bad.push(row.key + '(清单里没有)'); continue; }
            seenInRows.add(row.key);
            if (safeStr(was.hash) !== row.hash) { bad.push(row.key + '(hash 不符)'); continue; }
            const wasBytes = numOrNull(was.bytes);
            if (wasBytes !== null && wasBytes !== row.bytes) bad.push(row.key + '(字节数不符)');
        }
        for (const key of stated.keys()) {
            if (!seenInRows.has(key)) bad.push(key + '(包里没有这个键)');
        }
        if (bad.length) {
            return {
                ok: false, state: 'manifest-mismatch', wouldWrite: 0,
                bad: bad.slice(0, 20), badCount: bad.length,
                line: '清单与内容不符（' + String(bad.length) + ' 处）：' + bad.slice(0, 3).join('、') + '。整包拒收',
            };
        }
    }
    const statedKeys = numOrNull(inner.manifest && inner.manifest.keys);
    const statedBytes = numOrNull(inner.manifest && inner.manifest.bytes);
    if ((statedKeys !== null && statedKeys !== recomputed.keys) || (statedBytes !== null && statedBytes !== recomputed.bytes)) {
        return {
            ok: false, state: 'manifest-mismatch', wouldWrite: 0,
            line: '清单合计对不上：包上说 ' + String(statedKeys === null ? '?' : statedKeys) + ' 键 / ' + String(statedBytes === null ? '?' : statedBytes) + ' 字节，实测 ' + String(recomputed.keys) + ' 键 / ' + String(recomputed.bytes) + ' 字节',
        };
    }
    return {
        ok: true,
        state: 'ok',
        payload: payload,
        payloadHash: payloadHash,
        wouldWrite: recomputed.keys,
        manifest: recomputed,
        label: safeStr(inner.label) || '（没有标签）',
        createdAt: numOrNull(inner.createdAt),
        line: '这份包可以导：' + recomputed.line + '；标签「' + (safeStr(inner.label) || '（没有标签）') + '」。确认前一个字节都不写',
    };
}

/* ---------------- ④ 增量 ---------------- */

/**
 * 增量：两份清单比出 added / changed / removed（只认 hash，不看时间、不看顺序）。
 * 没有上一份清单就明说「没有基线」，不把「全量」冒充成「增量」。
 */
export function incrementalOf(prev, next) {
    const from = rowsOfAny(prev);
    const to = rowsOfAny(next);
    if (!from) {
        return { ok: false, state: 'no-base', added: [], changed: [], removed: [], same: 0, line: '没有上一份清单 —— 增量要从两份清单比出来，不猜（也不造一个假基线）' };
    }
    if (!to) {
        return { ok: false, state: 'no-next', added: [], changed: [], removed: [], same: 0, line: '没有这一次的清单 —— 比不了' };
    }
    const fromMap = new Map();
    for (const r of from) {
        const key = safeStr(r && r.key);
        if (key) fromMap.set(key, r);
    }
    const toMap = new Map();
    for (const r of to) {
        const key = safeStr(r && r.key);
        if (key) toMap.set(key, r);
    }
    const added = [];
    const changed = [];
    let same = 0;
    for (const r of toMap.values()) {
        const was = fromMap.get(r.key);
        if (!was) { added.push({ key: r.key, bytes: r.bytes, hash: r.hash, scope: r.scope }); continue; }
        if (safeStr(was.hash) !== safeStr(r.hash)) {
            const wasBytes = numOrNull(was.bytes);
            changed.push({
                key: r.key, scope: r.scope,
                from: safeStr(was.hash), to: safeStr(r.hash),
                bytesDelta: wasBytes === null ? null : r.bytes - wasBytes,
            });
            continue;
        }
        same += 1;
    }
    const removed = [];
    for (const r of fromMap.values()) {
        if (!toMap.has(r.key)) removed.push({ key: r.key, bytes: r.bytes, hash: r.hash, scope: r.scope });
    }
    let fromBytes = 0;
    for (const r of fromMap.values()) {
        const b = numOrNull(r && r.bytes);
        fromBytes += (b === null ? 0 : b);
    }
    let toBytes = 0;
    for (const r of toMap.values()) {
        const b = numOrNull(r && r.bytes);
        toBytes += (b === null ? 0 : b);
    }
    let changedBytes = 0;
    for (const r of added) changedBytes += r.bytes;
    for (const r of changed) changedBytes += (r.bytesDelta === null ? 0 : r.bytesDelta);
    for (const r of removed) changedBytes -= r.bytes;
    const moved = added.length + changed.length + removed.length;
    return {
        ok: true,
        state: 'ok',
        added: added,
        changed: changed,
        removed: removed,
        same: same,
        fromKeys: fromMap.size,
        toKeys: toMap.size,
        deltaBytes: toBytes - fromBytes,
        moved: moved,
        line: moved
            ? ('增量：新增 ' + String(added.length) + ' / 变更 ' + String(changed.length) + ' / 移除 ' + String(removed.length) + '，未动 ' + String(same) + '；字节 ' + (changedBytes >= 0 ? '+' : '') + String(changedBytes))
            : ('两份清单一样（' + String(same) + ' 键 hash 全等）—— 没有要搬的东西'),
    };
}

/* ---------------- ⑤ 回滚 ---------------- */

/**
 * 回滚：必须点名一个恢复点（纪律 5），并说清会写回几键、其中几键与现在不同、
 * 以及「现在有而那个点里没有」的键有多少（那些键回滚不动，必须让用户知道）。
 */
export function rollbackOf(snapshots, targetId, currentEntries) {
    const list = Array.isArray(snapshots) ? snapshots : Object.values(snapshots || {});
    if (!list.length) {
        return { ok: false, state: 'empty', line: '还没有任何恢复点可回滚（空不等于坏了：先拍一个点）' };
    }
    const id = safeStr(targetId);
    if (!id) {
        return { ok: false, state: 'no-target', line: '没有点名回滚到哪一个点 —— 不自动挑「最近那个」（挑错就是数据事故，且没人会察觉）' };
    }
    let target = null;
    for (const s of list) {
        if (safeStr(s && s.id) === id) { target = s; break; }
    }
    if (!target) {
        return { ok: false, state: 'missing', line: '没有这个恢复点：' + id + '（可能是被上限挤掉了）' };
    }
    const dataPayload = (target.dataPayload && typeof target.dataPayload === 'object') ? target.dataPayload : {};
    const keys = Object.keys(dataPayload);
    if (!keys.length) {
        return { ok: false, state: 'point-empty', line: '这个恢复点是空的（拍的时候就没取到键）—— 回滚它等于什么都不做，不假装成功' };
    }
    const nowHashes = hashMapOf(currentEntries);
    const reverts = [];
    const absentNow = [];
    for (const k of keys) {
        const want = hashOf(stableValue(dataPayload[k] === undefined ? null : dataPayload[k]));
        if (!nowHashes.has(k)) { absentNow.push(k); continue; }
        if (nowHashes.get(k) !== want) reverts.push(k);
    }
    const untouched = [];
    if (Array.isArray(currentEntries)) {
        for (const e of currentEntries) {
            const key = safeStr(e && e.key);
            if (key && !(key in dataPayload)) untouched.push(key);
        }
    }
    const at = numOrNull(target.createdAt);
    const line = '回滚到「' + (safeStr(target.label) || '未命名') + '」（' + id + '）：会写回 ' + String(keys.length) + ' 键，其中 ' + String(reverts.length) + ' 键与现在不同'
        + (absentNow.length ? ('、' + String(absentNow.length) + ' 键本机已没有（会被恢复）') : '')
        + (untouched.length ? ('；另有 ' + String(untouched.length) + ' 个后来新增的键不在这个点里，回滚不动它们') : '');
    return {
        ok: true,
        state: 'ok',
        target: { id: id, label: safeStr(target.label) || '未命名', createdAt: at },
        keys: keys.length,
        reverts: reverts,
        absentNow: absentNow,
        untouched: untouched,
        writeKeys: keys.slice(),
        line: line,
    };
}

/* ---------------- 自检 ---------------- */

/**
 * 面自检：十二条，逐条钉住上面六条纪律里最容易被下一个人写回去的那几处。
 * 全绿才算「这一面自己没坏」；红一条就说明纪律被改回去了。
 */
export function fullBackupSelfCheck() {
    const problems = [];
    const push = (cond, why) => { if (!cond) problems.push(why); };

    const entries = [
        { key: 'chat::msg_a', value: { text: '你好', n: 2 } },
        { key: 'global::setting_x', value: [1, 2, 3] },
    ];
    const man = manifestOf(entries);

    /* 1 只有真内容参与（无随机摘要） */
    push(!/Math\.random/.test(String(exportOf)), '导出不许用随机数冒充摘要');
    /* 2 确定性：同数据同 now 两次导出逐字节相同 */
    const a = exportOf({ entries: entries, label: 'L', now: 123 });
    const b = exportOf({ entries: entries, label: 'L', now: 123 });
    push(a.ok && a.text === b.text, '同一份数据两次导出必须逐字节相同');
    /* 3 时间戳进包体，但 payloadHash 只认数据 */
    const c = exportOf({ entries: entries, label: 'L', now: 999 });
    push(a.payloadHash === c.payloadHash, 'payloadHash 只能跟数据走，不能跟时间走');
    push(a.bundleHash !== c.bundleHash, 'bundleHash 必须跟整份文档走（换时间就该换信封摘要）');
    /* 4 0 键拒绝 */
    push(exportOf({ entries: [] }).ok === false, '0 键必须拒绝导出');
    /* 5 空清单与没有清单分开 */
    push(manifestOf([]).ok === false, '空清单不是「没问题」');
    push(manifestOf(null).keys === 0, '没有清单要能读成 0 键而不是抛错');
    /* 6 同键两份不猜 */
    push(manifestOf([{ key: 'k', value: 1 }, { key: 'k', value: 2 }]).skipped === 1, '同一个键给两份必须记跳过');
    /* 7 清单排序稳定（键序不影响摘要） */
    const flipped = manifestOf([{ key: 'global::setting_x', value: [1, 2, 3] }, { key: 'chat::msg_a', value: { n: 2, text: '你好' } }]);
    push(flipped.rows.map((r) => r.hash).join(',') === man.rows.map((r) => r.hash).join(','), '键序不同、内容相同，清单 hash 必须一致');
    /* 8 导入：原件能过、改一个字节就整包拒收 */
    const good = importOf(a.text);
    push(good.ok === true && good.wouldWrite === 2, '自己导出的包必须能读回来');
    const tampered = a.text.replace('你好', '你好啊');
    const badPack = importOf(tampered);
    push(badPack.ok === false && (badPack.state === 'payload-tampered' || badPack.state === 'manifest-mismatch' || badPack.state === 'doc-tampered'), '被改过的包必须整包拒收');
    /* 9 导入：schema 不认就明说，不猜；空输入与坏 JSON 各是一态 */
    push(importOf(JSON.stringify({ schema: 'other@9', payload: {} })).state === 'unsupported-schema', '版本不认必须明说');
    push(importOf('').state === 'empty', '空输入必须报 empty');
    push(importOf('{oops').state === 'bad-json', '坏 JSON 必须报 bad-json');
    /* 10 增量只认 hash：键序变化不算变动，内容变化算 */
    const inc0 = incrementalOf(man, flipped);
    push(inc0.ok && inc0.moved === 0 && inc0.same === 2, '键序变化不算增量');
    const inc1 = incrementalOf(man, manifestOf([{ key: 'chat::msg_a', value: { text: '你好', n: 3 } }, { key: 'global::setting_x', value: [1, 2, 3] }]));
    push(inc1.changed.length === 1 && inc1.added.length === 0, '内容变化必须落在 changed');
    push(incrementalOf(null, man).state === 'no-base', '没有基线不许冒充增量');
    /* 11 回滚必须点名、空点不假装成功 */
    const snaps = [{ id: 's1', label: '昨天', createdAt: 1, dataPayload: { 'chat::msg_a': { text: '你好', n: 2 } } }];
    push(rollbackOf(snaps, '', entries).state === 'no-target', '没点名回滚必须拒绝');
    push(rollbackOf(snaps, 's9', entries).state === 'missing', '没有那个点必须说 missing');
    push(rollbackOf([{ id: 'e', label: '空', dataPayload: {} }], 'e', entries).state === 'point-empty', '空恢复点不许假装回滚成功');
    const rb = rollbackOf(snaps, 's1', entries);
    push(rb.ok === true && rb.keys === 1 && rb.reverts.length === 0, '与现在相同的键不算 revert');
    const rb2 = rollbackOf(snaps, 's1', [{ key: 'chat::msg_a', value: { text: '改过', n: 2 } }]);
    push(rb2.reverts.length === 1, '与现在不同的键必须进 reverts');
    /* 12 摘要可带期望值比对；不给期望值时 match 必须是 null（不是 true） */
    push(checksumOf('abc').match === null, '没给期望值不许说「一致」');
    push(checksumOf('abc', checksumOf('abc').hash).match === true, '同一内容摘要必须自洽');
    push(checksumOf('abc', 'fnv1a-00000000').match === false, '不同摘要必须判不一致');

    return { ok: problems.length === 0, problems: problems, checks: 12 };
}