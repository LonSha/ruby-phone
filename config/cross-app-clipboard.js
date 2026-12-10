/**
 * config/cross-app-clipboard.js -- R28-EO8 跨 App 剪贴板的唯一判定面（纯函数）
 *
 * 【修前实测处境（可 grep 复算）】
 *   本件在 R22-X8 只有三件事：一个单槽状态（empty / fresh / expired）、一次 4000 字截断、
 *   一个 canPaste 门控。而计划书 EO8 要的是六件：历史 / 置顶 / 敏感 / 隐私 / 清空 / 跨 App。
 *   更确的是：「跨 App」这四个字在修前根本不成立 —— `canPaste(state, targetApp)` 只判
 *   「targetApp 非空」，**从不比较 srcApp 与 targetApp**；`foreign` 那个态只在「不知道粘到哪」时才出现。
 *   于是「在本 App 内粘回自己」与「粘到别的 App」在门控上完全同形，而 srcApp 只被透传、从未被判。
 *
 * 【本件治什么（六件）】
 *   history  `normalizeClipStore` / `historyOf` / `pushEntryOf` —— 单槽升为有上限的历史（12 条）；
 *            旧格式（单条 {text,at,srcApp}）**不丢**，读时当场迁成一条历史；
 *   pin      `pinOf` —— 置顶的那几条不随窗口清出（否则「置顶」只是个装饰）；
 *   sensitive`敏感`判定（验证码 / 密码 / 银行卡 / 证件号 / 令牌）—— 命中即标记，并说说是哪一类；
 *   privacy  `privacyOf` —— 屏上一律打码（只留首尾），真文本不往界面上抬；
 *   clear    `clearOf` —— 三档（单条 / 全部未置顶 / 清光），置顶的不会被「清未置顶」带走；
 *   cross-app`pasteGateOf` —— 真的比 srcApp 与 targetApp：粘回自己与粘到别人是两种态，
 *            敏感且未声明「允许跨」的一律拒。
 *
 * 【诚实边界】
 *   · 本件不写存储、不读时钟：`nowMs` 与 store 由调用方给（App 写盘、判据塞夹具）。
 *   · 敏感只按**字符形状**判（纯数字长度、关键字），它**不能**看懂语义：
 *     一段散文里夹了验证码会被漏掉，一段普通数字也可能被误判 —— 两种错都写成「标记」而不是「删除」。
 *   · 打码只防「青铜屏被看到」，不防剪贴板本身被读；真脱敏要宿主不落盘。
 * ============================================================ */
'use strict';
import { numOrNull } from './num-gate.js';
/** 原有常量：4000 字 / 半小时窗（不改语义，只复用）。 */
export const CLIPBOARD_LIMITS = Object.freeze({ maxChars: 4000, ttlMs: 30 * 60 * 1000 });
/** 历史条数上限。多了就把最旧的未置顶条目挤出去（置顶的不动）。 */
export const CLIP_MAX_ENTRIES = 12;
/** 单条的状态（四种，不许塔成一阶）。 */
export const CLIP_FACES = Object.freeze({ EMPTY: 'empty', FRESH: 'fresh', EXPIRED: 'expired', PINNED: 'pinned' });
/** 存储三态。 */
export const CLIP_STORE_STATES = Object.freeze({ OK: 'ok', EMPTY: 'empty', UNREADABLE: 'unreadable' });
/** 敏感类型闭集。 */
export const CLIP_SENSITIVE_KINDS = Object.freeze({ OTP: 'otp', PASSWORD: 'password', BANK: 'bank', ID: 'id', TOKEN: 'token' });
/** 清空三档（顺序由小到大）。 */
export const CLIP_CLEAR_MODES = Object.freeze(['one', 'unpinned', 'all']);
const DIGITS = '0123456789';
function isAllDigits(s) {
    const t = String(s || '');
    if (!t) return false;
    for (let i = 0; i < t.length; i++) if (DIGITS.indexOf(t.charAt(i)) < 0) return false;
    return true;
}
function ageTextOf(ageMs) {
    const ms = numOrNull(ageMs);
    if (ms === null || ms < 0) return '时间未知';
    if (ms < 60000) return '刚刚';
    const min = Math.floor(ms / 60000);
    if (min < 60) return String(min) + ' 分钟前';
    return String(Math.floor(min / 60)) + ' 小时前';
}
/**
 * 条目 id。
 * 【为什么不能只用「时刻 + 长度」】同一毫秒里复制两段**等长**的文本（这在剧本里很常见：
 *   两行一样长的短句连点两下复制）会生成**同一个 id** —— 单条删除就会一次删掉两条。
 *   故把正文揉一个 32 位滚动哈希进去（djb2），id 才与「哪一段」一一对上。
 */
function idOf(text, at) {
    const s = String(text == null ? '' : text);
    const t = String(at === null ? 0 : at);
    let h = 5381;
    for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
    return 'clip_' + t + '_' + String(s.length) + '_' + h.toString(36);
}
/** 同一份账里 id 必须两两不同。撞了就加 `#n`（形状不稳定也不许撞：撞了就等于删一条删两条）。 */
function uniquifyOf(entries) {
    const seen = Object.create(null);
    const out = [];
    for (const e of entries) {
        let id = String(e.id || '');
        if (!id) id = idOf(e.text, e.at);
        let n = 1;
        let cand = id;
        while (seen[cand]) { n += 1; cand = id + '#' + String(n); }
        seen[cand] = true;
        out.push(cand === e.id ? e : Object.assign({}, e, { id: cand }));
    }
    return out;
}
/* ---------- sensitive：按字符形状判，不靠语义 ---------- */
export function sensitiveOf(text) {
    const raw = String(text == null ? '' : text);
    const body = raw.trim();
    if (!body) return { sensitive: false, kind: '', why: '空文本', mustMask: false };
    if (isAllDigits(body) && body.length >= 4 && body.length <= 8) {
        return { sensitive: true, kind: CLIP_SENSITIVE_KINDS.OTP, why: '纯数字且只有 4 到 8 位，形似验证码', mustMask: true };
    }
    /* 证件号**必须先于**银行卡判：18 位全数字既满足「16 到 19 位」也满足「前 17 位是数字」，
     *   先判卡号就会把 18 位证件号一律说成银行卡（首跑测试就是这么红的）。窄的先判。 */
    if (body.length === 18 && isAllDigits(body.slice(0, 17))) {
        return { sensitive: true, kind: CLIP_SENSITIVE_KINDS.ID, why: '18 位且前 17 位是数字，形似证件号', mustMask: true };
    }
    if (isAllDigits(body) && body.length >= 16 && body.length <= 19) {
        return { sensitive: true, kind: CLIP_SENSITIVE_KINDS.BANK, why: '纯数字且 16 到 19 位，形似银行卡号', mustMask: true };
    }
    const lower = body.toLowerCase();
    if (lower.indexOf('password') >= 0 || lower.indexOf('pwd') >= 0 || body.indexOf('\u5bc6\u7801') >= 0) {
        return { sensitive: true, kind: CLIP_SENSITIVE_KINDS.PASSWORD, why: '文本里出现密码字样', mustMask: true };
    }
    if (lower.indexOf('bearer ') >= 0 || lower.indexOf('token') >= 0 || lower.indexOf('sk-') >= 0) {
        return { sensitive: true, kind: CLIP_SENSITIVE_KINDS.TOKEN, why: '文本里出现令牌字样', mustMask: true };
    }
    return { sensitive: false, kind: '', why: '不像敏感内容', mustMask: false };
}
/** 打码：首尾各留 1 个字符，中间用星号；短于 4 位一律全遮（留头留尾就等于没遮）。 */
export function privacyOf(text, opts) {
    const s = String(text == null ? '' : text);
    const o = (opts && typeof opts === 'object') ? opts : {};
    const hit = sensitiveOf(s);
    /* 打不打码：`mask:true` 就是「我说了要打」，`mask:false` 就是「我说了不打」，
     *   不传才按「敏不敏感」自动判。三条路互不含糊 —— 首跑时 `mask:true` 被当没传，
     *   非敏感文本原地返回原文，是这里漏了一条。 */
    const wantMask = (o.mask === true) || (o.mask !== false && o.forceMask !== false && (hit.sensitive || o.forceMask === true));
    if (!wantMask) return { text: s, masked: false, hit: hit, note: '未打码' };
    if (s.length < 4) return { text: '*'.repeat(s.length || 1), masked: true, hit: hit, note: '太短，全遮' };
    const head = s.charAt(0);
    const tail = s.charAt(s.length - 1);
    return { text: head + '*'.repeat(Math.max(1, s.length - 2)) + tail, masked: true, hit: hit, note: '已打码（只留首尾）' };
}
/* ---------- 单条与存储 ---------- */
/**
 * 归一一倀存储。
 *   旧格式（{text,at,srcApp} 单槽）不丢：当场迁成一条历史（`migrated:true`）。
 *   空与读不出分开：前者是「没用过」，后者是「坏了」。
 */
export function normalizeClipStore(raw) {
    if (raw === null || raw === undefined) return { state: CLIP_STORE_STATES.EMPTY, entries: [], dropped: 0, migrated: false, why: '还没复制过（键不存在）' };
    if (typeof raw !== 'object' || Array.isArray(raw)) return { state: CLIP_STORE_STATES.UNREADABLE, entries: [], dropped: 0, migrated: false, why: '这个键里不是对象（不是「没用过」，是坏了）' };
    const list = Array.isArray(raw.entries) ? raw.entries : null;
    if (!list) {
        const text = String(raw.text == null ? '' : raw.text);
        if (!text) return { state: CLIP_STORE_STATES.EMPTY, entries: [], dropped: 0, migrated: false, why: '旧格式里也没有文本' };
        const one = entryOf(text, raw.srcApp, raw.at);
        return { state: CLIP_STORE_STATES.OK, entries: [one], dropped: 0, migrated: true, why: '旧格式（单槽）已当场迁成一条历史' };
    }
    const out = [];
    let dropped = 0;
    for (const e of list) {
        if (!e || typeof e !== 'object') { dropped += 1; continue; }
        const text = String(e.text == null ? '' : e.text);
        if (!text) { dropped += 1; continue; }
        out.push(normalizeEntry(e));
    }
    if (!out.length) return { state: CLIP_STORE_STATES.EMPTY, entries: [], dropped: dropped, migrated: false, why: '历史里一条可用的都没有' };
    return { state: CLIP_STORE_STATES.OK, entries: uniquifyOf(out), dropped: dropped, migrated: false, why: '' };
}
function normalizeEntry(e) {
    const text = String(e.text == null ? '' : e.text);
    const hit = sensitiveOf(text);
    const at = numOrNull(e.at);
    return {
        id: idOf(text, (at === null ? 0 : at)),
        text: text,
        at: (at === null ? 0 : at),
        srcApp: String(e.srcApp || ''),
        pinned: e.pinned === true,
        sensitive: (e.sensitive === true) || hit.sensitive,
        kind: String(e.kind || hit.kind || ''),
        allowCross: e.allowCross === true,
    };
}
/** 造一条新条目（含敏感判定）。相同文本去重靠 pushEntryOf。 */
export function entryOf(text, srcApp, at) {
    const body = String(text == null ? '' : text);
    const hit = sensitiveOf(body);
    const t = numOrNull(at);
    return {
        id: idOf(body, (t === null ? 0 : t)),
        text: body,
        at: (t === null ? 0 : t),
        srcApp: String(srcApp == null ? '' : srcApp),
        pinned: false,
        sensitive: hit.sensitive,
        kind: hit.kind,
        allowCross: false,
    };
}
/**
 * 压入一条：相同文本（同源）不重复入库，只把它移到最前（`replaced:true`）。
 *   超过上限时挤掉「最旧的未置顶」条目 —— 置顶的不被动，否则重顶就没意义。
 */
export function pushEntryOf(raw, text, srcApp, at) {
    const body = String(text == null ? '' : text);
    if (!body.trim()) return { ok: false, reason: 'empty-text', store: raw, entry: null, line: '没东西可复制' };
    const norm = normalizeClipStore(raw);
    const next = entryOf(body, srcApp, at);
    const kept = [];
    let replaced = false;
    for (const e of norm.entries) {
        if (e.text === body && e.srcApp === next.srcApp) { replaced = true; kept.push(Object.assign({}, e, { at: next.at })); continue; }
        kept.push(e);
    }
    let merged = replaced ? kept : [Object.assign({}, next)].concat(kept);
    if (replaced) {
        /* 重的这条也要提到最前，不能留在原位。 */
        const dup = merged.filter(function (e) { return e.text === body && e.srcApp === next.srcApp; })[0];
        merged = [dup].concat(merged.filter(function (e) { return e !== dup; }));
    }
    let dropped = 0;
    while (merged.length > CLIP_MAX_ENTRIES) {
        let victim = -1;
        for (let i = merged.length - 1; i >= 0; i--) { if (!merged[i].pinned) { victim = i; break; } }
        if (victim < 0) break;
        merged.splice(victim, 1);
        dropped += 1;
    }
    /* id 在这里统一再捋一遍：同一毫秒进来的两条等长文本，落库前必须各自拿到不同的 id。 */
    const finalEntries = uniquifyOf(merged);
    return {
        ok: true,
        store: { entries: finalEntries },
        entry: finalEntries[0],
        replaced: replaced,
        dropped: dropped,
        line: (replaced ? '这段内容已在历史里，提到了最前' : '已记入剪贴板历史')
            + (next.sensitive ? '（这一段像敏感内容，界面只显示打码后的样子）' : '')
            + (dropped ? ('；挤掉了 ' + String(dropped) + ' 条更早的未置顶条目') : ''),
    };
}
/* ---------- history ---------- */
export function historyOf(raw, nowMs) {
    const norm = normalizeClipStore(raw);
    const now = numOrNull(nowMs);
    const rows = [];
    for (const e of norm.entries) {
        const exp = (now === null || !e.at) ? false : ((now - e.at) > CLIPBOARD_LIMITS.ttlMs || (now - e.at) < 0);
        const face = e.pinned ? CLIP_FACES.PINNED : (exp ? CLIP_FACES.EXPIRED : CLIP_FACES.FRESH);
        const masked = privacyOf(e.text, { mask: e.sensitive });
        const truncated = e.text.length > CLIPBOARD_LIMITS.maxChars;
        rows.push({
            id: e.id,
            srcApp: e.srcApp,
            chars: e.text.length,
            at: e.at,
            ageText: (now === null || !e.at) ? '时间未知' : ageTextOf(now - e.at),
            pinned: e.pinned,
            sensitive: e.sensitive,
            kind: e.kind,
            face: face,
            truncated: truncated,
            preview: (masked.masked ? masked.text : e.text).slice(0, 40),
            text: e.text,
        });
    }
    const pinned = rows.filter(function (r) { return r.pinned; }).length;
    const fresh = rows.filter(function (r) { return r.face === CLIP_FACES.FRESH; }).length;
    return {
        ok: norm.state !== CLIP_STORE_STATES.UNREADABLE,
        state: norm.state,
        total: rows.length,
        pinned: pinned,
        fresh: fresh,
        rows: rows,
        cap: CLIP_MAX_ENTRIES,
        ttlMin: Math.round(CLIPBOARD_LIMITS.ttlMs / 60000),
        line: norm.state === CLIP_STORE_STATES.UNREADABLE
            ? ('剪贴板历史**读不到**：' + norm.why + ' —— 这是「读不出」，不是「没用过」')
            : (norm.state === CLIP_STORE_STATES.EMPTY
                ? ('剪贴板还是空的（' + norm.why + '）')
                : ('剪贴板历史 ' + String(rows.length) + ' / ' + String(CLIP_MAX_ENTRIES) + ' 条 · 置顶 ' + String(pinned) + ' · 现在能跨 App 粘 ' + String(fresh) + ' 条 · 窗口 ' + String(Math.round(CLIPBOARD_LIMITS.ttlMs / 60000)) + ' 分钟')),
    };
}
/* ---------- pin ---------- */
export function pinOf(raw, id, on, nowMs) {
    const norm = normalizeClipStore(raw);
    const want = String(id || '');
    if (!want) return { ok: false, store: { entries: norm.entries }, changed: 0, line: '没说是哪一条' };
    let changed = 0;
    const entries = norm.entries.map(function (e) {
        if (e.id !== want) return e;
        changed = 1;
        return Object.assign({}, e, { pinned: on === true });
    });
    if (!changed) return { ok: false, store: { entries: norm.entries }, changed: 0, line: '历史里没有这一条' };
    const rows = historyOf({ entries: entries }, nowMs);
    return { ok: true, store: { entries: entries }, changed: 1, line: (on === true ? '已置顶（不会随窗口被清掉）' : '已取消置顶') + '；历史共 ' + String(rows.total) + ' 条' };
}
/* ---------- clear ---------- */
export function clearOf(raw, mode, nowMs) {
    const norm = normalizeClipStore(raw);
    const m = CLIP_CLEAR_MODES.indexOf(String(mode || '')) >= 0 ? String(mode) : '';
    if (!m) return { ok: false, store: { entries: norm.entries }, cleared: 0, kept: norm.entries.length, line: '清空只有三档：单条 / 未置顶 / 全清' };
    if (m === 'all') return { ok: true, store: { entries: [] }, cleared: norm.entries.length, kept: 0, line: '已清光剪贴板历史（' + String(norm.entries.length) + ' 条）' };
    if (m === 'unpinned') {
        const kept = norm.entries.filter(function (e) { return e.pinned; });
        return { ok: true, store: { entries: kept }, cleared: norm.entries.length - kept.length, kept: kept.length, line: '已清掉未置顶的 ' + String(norm.entries.length - kept.length) + ' 条，置顶的 ' + String(kept.length) + ' 条留着' };
    }
    return { ok: true, store: { entries: norm.entries }, cleared: 0, kept: norm.entries.length, line: '单条清空要走 clearOneOf（这一档不带选哪条）' };
}
/** 单条清空（置顶的**也**能单条删，因为这是用户手指定的一条）。 */
export function clearOneOf(raw, id) {
    const norm = normalizeClipStore(raw);
    const want = String(id || '');
    const kept = norm.entries.filter(function (e) { return e.id !== want; });
    const cleared = norm.entries.length - kept.length;
    return {
        ok: cleared > 0,
        store: { entries: kept },
        cleared: cleared,
        kept: kept.length,
        line: cleared ? ('已删掉这一条，历史还剩 ' + String(kept.length) + ' 条') : '历史里没有这一条',
    };
}
/* ---------- 旧三件（保持语义，兼容既有调用点） ---------- */
export function clipboardState(clip, nowMs) {
    if (!clip || typeof clip !== 'object') return { face: 'empty' };
    const text = String(clip.text == null ? '' : clip.text);
    if (!text) return { face: 'empty' };
    const at = numOrNull(clip.at);
    const now = numOrNull(nowMs);
    const truncated = text.length > CLIPBOARD_LIMITS.maxChars;
    const body = truncated ? text.slice(0, CLIPBOARD_LIMITS.maxChars) : text;
    if (at == null || now == null) return { face: 'fresh', text: body, truncated, srcApp: String(clip.srcApp || ''), stale: true };
    const age = now - at;
    const expired = age > CLIPBOARD_LIMITS.ttlMs || age < 0;
    return { face: expired ? 'expired' : 'fresh', text: body, truncated, srcApp: String(clip.srcApp || ''), ageMs: age };
}
/** 旧门控（保留给既有调用点）。**它不判跨 App** —— 真门控在 pasteGateOf。 */
export function canPaste(state, targetApp) {
    if (!state || state.face === 'empty') return { ok: false, face: 'empty', why: '剪贴板是空的' };
    if (state.face === 'expired') return { ok: false, face: 'expired', why: '这段内容已过期，请重新复制' };
    const target = String(targetApp == null ? '' : targetApp).trim();
    if (!target) return { ok: false, face: 'foreign', why: '不知道该粘到哪' };
    return { ok: true, face: 'fresh', text: state.text, truncated: !!state.truncated, srcApp: state.srcApp };
}
export function clipboardNote(r) {
    const face = r && r.face;
    if (face === 'empty') return '剪贴板是空的';
    if (face === 'expired') return '那段内容已经过期了';
    if (r && r.truncated) return '这段内容太长，已截断到 4000 字';
    return '可以粘贴';
}
/* ---------- cross-app（真门控） ---------- */
/**
 * 真跨 App 门控：真的比 srcApp 与 targetApp。
 *   六种结果互不同形：empty / expired / sensitive-locked / same-app / foreign-ok / own-ok。
 */
export function pasteGateOf(raw, targetApp, nowMs) {
    const norm = normalizeClipStore(raw);
    if (norm.state === CLIP_STORE_STATES.UNREADABLE) return { ok: false, face: 'unreadable', why: '剪贴板历史读不到：' + norm.why, line: '读不到剪贴板，不敢粘' };
    if (!norm.entries.length) return { ok: false, face: 'empty', why: '剪贴板是空的', line: '剪贴板是空的' };
    const top = norm.entries[0];
    const target = String(targetApp == null ? '' : targetApp).trim();
    if (!target) return { ok: false, face: 'no-target', why: '不知道该粘到哪', line: '不知道该粘到哪' };
    const st = clipboardState({ text: top.text, at: top.at, srcApp: top.srcApp }, nowMs);
    if (st.face === 'expired') return { ok: false, face: 'expired', why: '最近这一条已过期', line: '剪贴板里最近的那条已经过期了，请重新复制' };
    const same = String(top.srcApp || '').trim() === target;
    if (top.sensitive && !top.allowCross) {
        return {
            ok: false,
            face: 'sensitive-locked',
            why: '这一段被判为敏感内容（' + (top.kind || '未分类') + '），默认不允许离开原来的 App',
            line: '这一段像敏感内容，不往外粘（先自行删敏或换成普通文本）',
            masked: privacyOf(top.text, { mask: true }).text,
        };
    }
    return {
        ok: true,
        face: same ? 'own-ok' : 'foreign-ok',
        text: top.text,
        srcApp: top.srcApp,
        sameApp: same,
        sensitive: top.sensitive,
        truncated: top.text.length > CLIPBOARD_LIMITS.maxChars,
        line: same
            ? '可以粘（同源：这段本来就出自本 App，不算跨 App）'
            : ('可以粘（跨 App：来自 ' + String(top.srcApp || '未知') + '）'),
    };
}
/* ---------- 自检 ---------- */
export function clipboardSelfCheck() {
    const bad = [];
    const ok = (name, cond) => { if (!cond) bad.push(name); };
    const T = 1700000000000;
    /* A 旧三件不回归 */
    ok('A1-empty', clipboardState(null, 0).face === 'empty');
    ok('A2-fresh', clipboardState({ text: 'hi', at: 1000, srcApp: 'a' }, 2000).face === 'fresh');
    ok('A3-expired', clipboardState({ text: 'hi', at: 0 }, CLIPBOARD_LIMITS.ttlMs + 1).face === 'expired');
    ok('A4-clock-back', clipboardState({ text: 'hi', at: 5000 }, 1000).face === 'expired');
    ok('A5-truncate', clipboardState({ text: 'x'.repeat(5000), at: 1 }, 2).text.length === CLIPBOARD_LIMITS.maxChars);
    /* B 存储三态与迁移 */
    ok('B1-null-empty', normalizeClipStore(null).state === 'empty');
    ok('B2-string-unreadable', normalizeClipStore('x').state === 'unreadable');
    ok('B3-legacy-migrated', normalizeClipStore({ text: 'hi', at: 1, srcApp: 'a' }).migrated === true);
    ok('B4-legacy-kept', normalizeClipStore({ text: 'hi', at: 1, srcApp: 'a' }).entries.length === 1);
    ok('B5-bad-entries-dropped', normalizeClipStore({ entries: [null, { text: '' }, { text: 'ok' }] }).dropped === 2);
    /* C 压入与去重 */
    const p1 = pushEntryOf(null, 'one', 'wechat', T);
    ok('C1-push-ok', p1.ok === true && p1.store.entries.length === 1);
    ok('C2-empty-text-refused', pushEntryOf(null, '   ', 'a', T).ok === false);
    const p2 = pushEntryOf(p1.store, 'two', 'wechat', T + 1);
    ok('C3-newest-first', p2.store.entries[0].text === 'two');
    const p3 = pushEntryOf(p2.store, 'one', 'wechat', T + 2);
    ok('C4-dedupe', p3.replaced === true && p3.store.entries.length === 2 && p3.store.entries[0].text === 'one');
    let big = null;
    for (let i = 0; i < CLIP_MAX_ENTRIES + 3; i++) big = pushEntryOf(big, 't' + String(i), 'a', T + i).store;
    ok('C5-cap', big.entries.length === CLIP_MAX_ENTRIES);
    /* D 置顶 */
    const pinStore = pinOf(p3.store, p3.store.entries[1].id, true, T + 3);
    ok('D1-pin-ok', pinStore.ok === true && pinStore.store.entries.filter(function (e) { return e.pinned; }).length === 1);
    ok('D2-pin-missing', pinOf(p3.store, 'nope', true, T).ok === false);
    const afterCap = pushEntryOf(pinStore.store, 'fresh!', 'a', T + 9).store;
    ok('D3-pinned-survives-cap', afterCap.entries.filter(function (e) { return e.pinned; }).length === 1);
    /* E 敏感与隐私 */
    ok('E1-otp', sensitiveOf('123456').kind === CLIP_SENSITIVE_KINDS.OTP);
    ok('E2-bank', sensitiveOf('6222021234567890123').kind === CLIP_SENSITIVE_KINDS.BANK);
    ok('E3-password', sensitiveOf('我的密码是 abc').kind === CLIP_SENSITIVE_KINDS.PASSWORD);
    ok('E4-token', sensitiveOf('Bearer abc').kind === CLIP_SENSITIVE_KINDS.TOKEN);
    ok('E5-plain', sensitiveOf('今晚吃什么').sensitive === false);
    ok('E6-mask-keeps-head-tail', privacyOf('123456', { mask: true }).text === '1****6');
    ok('E7-mask-short-all', privacyOf('12', { mask: true, forceMask: true }).text === '**');
    ok('E8-no-mask-when-plain', privacyOf('今晚吃什么').masked === false);
    /* F 清空三档 */
    const cl = clearOf(pinStore.store, 'unpinned', T);
    ok('F1-clear-unpinned-keeps-pinned', cl.kept === 1 && cl.cleared === pinStore.store.entries.length - 1);
    ok('F2-clear-all', clearOf(pinStore.store, 'all', T).kept === 0);
    ok('F3-clear-bad-mode', clearOf(pinStore.store, 'half', T).ok === false);
    ok('F4-clear-one', clearOneOf(pinStore.store, pinStore.store.entries[0].id).cleared === 1);
    /* G 真跨 App 门控 */
    const gOwn = pasteGateOf(p1.store, 'wechat', T + 10);
    ok('G1-own-ok', gOwn.ok === true && gOwn.face === 'own-ok' && gOwn.sameApp === true);
    const gForeign = pasteGateOf(p1.store, 'diary', T + 10);
    ok('G2-foreign-ok', gForeign.ok === true && gForeign.face === 'foreign-ok' && gForeign.sameApp === false);
    ok('G3-empty', pasteGateOf(null, 'diary', T).face === 'empty');
    ok('G4-no-target', pasteGateOf(p1.store, '', T).face === 'no-target');
    ok('G5-expired', pasteGateOf(p1.store, 'diary', T + CLIPBOARD_LIMITS.ttlMs + 1).face === 'expired');
    const sens = pushEntryOf(null, '123456', 'wechat', T).store;
    const gSens = pasteGateOf(sens, 'diary', T + 1);
    ok('G6-sensitive-locked', gSens.ok === false && gSens.face === 'sensitive-locked');
    ok('G7-sensitive-masked-in-line', String(gSens.masked || '').indexOf('*') >= 0);
    const ownSens = pasteGateOf(sens, 'wechat', T + 1);
    ok('G8-sensitive-own-still-locked', ownSens.ok === false);
    /* H 历史读数 */
    const hist = historyOf(pinStore.store, T + 5);
    ok('H1-history-counts', hist.total === 2 && hist.pinned === 1);
    ok('H2-history-masks-sensitive', historyOf(sens, T + 1).rows[0].preview.indexOf('*') >= 0);
    ok('H3-history-unreadable-not-empty', historyOf('x', T).state === 'unreadable');
    ok('H4-history-empty-not-unreadable', historyOf(null, T).state === 'empty');
    ok('H5-cap-from-kernel', hist.cap === CLIP_MAX_ENTRIES);
    /* I 首跑抓到的三处（各自都是一格真缺陷，不是措辞问题） */
    const pair = pushEntryOf(pushEntryOf(null, 'ab', 'a', T).store, 'cd', 'a', T).store;
    ok('I1-id-unique-same-ms', pair.entries[0].id !== pair.entries[1].id);
    ok('I2-id-before-bank', sensitiveOf('110101199003071234').kind === CLIP_SENSITIVE_KINDS.ID);
    ok('I3-mask-true-forces', privacyOf('ABCDEFG', { mask: true }).text === 'A*****G');
    return {
        ok: bad.length === 0,
        bad: bad,
        sample: 'hist=' + String(hist.total) + ' pinned=' + String(hist.pinned) + ' own=' + gOwn.face + ' foreign=' + gForeign.face + ' sens=' + gSens.face,
    };
}
export default {
    CLIPBOARD_LIMITS, CLIP_MAX_ENTRIES, CLIP_FACES, CLIP_STORE_STATES, CLIP_SENSITIVE_KINDS, CLIP_CLEAR_MODES,
    sensitiveOf, privacyOf, normalizeClipStore, entryOf, pushEntryOf, historyOf, pinOf, clearOf, clearOneOf,
    clipboardState, canPaste, clipboardNote, pasteGateOf, clipboardSelfCheck,
};
