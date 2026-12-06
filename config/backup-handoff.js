/* ============================================================
 * config/backup-handoff.js — 备份包的「可带走文本」与「贴回来」[P4-16]
 * ------------------------------------------------------------
 * 【真洞（修前实测）】
 *   apps/backupdesk 的包面只有四个动作（export / preview / commit / undo），
 *   而导出这一路**只把包留在内存里**：index.js#applyBackupAction 的 export 分支
 *   造好 pack 后写进 window.VirtualPhone._backup.pack，视图那边只读到一句读数
 *   （backupPackLine）。于是：
 *     · **拿不走**：包体一次都没被序列化过（全仓 grep 不到「把 pack 变成文本」的地方），
 *       刷新一次页面、切一段会话，这份「已经导出成功」的备份就没了；
 *     · **贴不进来**：preview / commit 只认 face.pack（自己刚导的那一份），
 *       换台机、换一天、换一次重装之后的包没有任何入口进来；
 *     · 而 config/data-backup.js#readBackupPack 的文件头明确写着
 *       「本模块不接受文本：解析容错是另一处的职责」—— 那一处**当时并不存在**。
 *
 * 【本模块的职责（只做这一件事）】
 *   包对象 → 可携带的文本（带指纹与条数）；文本 → 包对象（先判能不能用）。
 *   判定仍然全部交给 readBackupPack（魔标 / 版本 / 空 / 异类），本模块**不写第二份口径**，
 *   只补它够不到的那一层：**这段文本是不是完整的**。
 *
 * 【为什么要有指纹与条数】
 *   长备份最常见的死法不是「包坏了」，而是**贴过去时中间被吃了**：
 *   聊天窗、编辑器的长文本截断、复制漏行。这种文本有时仍是合法 JSON
 *   （截在字符串值里、括号恰好补齐），于是 JSON.parse 成功、readBackupPack 也说 ok，
 *   而 entries 少了一半 —— 用户会拿一份「看起来没问题」的包去做恢复。
 *   故交接文本里必须自带三样对拍物：包体字符数、条目数、内容指纹。
 *   三者只要有一项对不上，就判 truncated，并明确说别拿它恢复。
 *
 * 【三态纪律（本仓反复点名）】
 *   `empty`（没贴东西）/ `not-json`（不是 JSON）/ `not-object`（是 JSON 但不是对象）
 *   / `truncated`（是包，但这一段不完整）/ `unwrapped`（旧格式无交接指纹）
 *   / `ok`（认出来且完整）/ `refused`（有魔标但不是本类包）
 *   七者**必须互不同形**：把 truncated 并进 ok 是本模块最不能犯的错；
 *   把 unwrapped 并进 ok 会让「内容完整」这句话变成猜测。
 *
 * 【纪律】
 *   ① 不读时钟、不碰 DOM、不读写存储、不发网络 —— 纯函数，可被负控制直接破坏。
 *   ② 不解 JSON 之外的任何格式，不做「宽松修复」（补括号、去尾逗号一律不做）：
 *      一份需要修的包已经不可信了，修好它比拒绝它更危险。
 *   ③ 容器格式只此一份：导出侧写它、导入侧认它，两边不许各写一份字面量。
 * ============================================================ */
import { numOrNull } from './num-gate.js';
import { readBackupPack } from './data-backup.js';

/** 交接文本的容器版本。改结构必须升它（否则旧文本会被当新文本读）。 */
export const HANDOFF_CONTAINER_VERSION = 1;

/** 七态闭集。 */
export const HANDOFF_STATES = Object.freeze({
    NO_PACK: 'no-pack',
    READY: 'ready',
    EMPTY: 'empty',
    NOT_JSON: 'not-json',
    NOT_OBJECT: 'not-object',
    TRUNCATED: 'truncated',
    UNWRAPPED: 'unwrapped',
    OK: 'ok',
    REFUSED: 'refused',
});

/** 展示上限：贴回来的文本最多在屏上回显这么多字符（再多也不影响判定）。 */
export const HANDOFF_LIMITS = Object.freeze({ previewChars: 120 });

/**
 * 内容指纹（FNV-1a 32 位，8 位十六进制）。
 * 为什么不用 crypto：本仓主线程没有 crypto.subtle 的同步口，而交接是要同步判的；
 * 这里只防「贴丢了一段」，不防篡改，32 位足够。
 */
function fnv1a(text) {
    let h = 0x811c9dc5;
    for (let i = 0; i < text.length; i += 1) {
        h ^= text.charCodeAt(i);
        h = (h + (h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24)) >>> 0;
    }
    let hex = h.toString(16);
    while (hex.length < 8) hex = '0' + hex;
    return hex;
}

/** 一段文本的头尾各留一点给人看（不参与判定，只用于「我贴的是这段吗」）。 */
function previewOf(text) {
    const t = String(text || '');
    const n = HANDOFF_LIMITS.previewChars;
    const oneLine = t.replace(/\s+/g, ' ').trim();
    if (oneLine.length <= n) return oneLine;
    return oneLine.slice(0, n) + '…';
}

/**
 * 包对象 → 可携带文本。
 * @returns {{state:string, text:string, chars:number, entries:number, fingerprint:string,
 *            sensitive:number, schemaVersion:number|null, why:string, line:string}}
 */
export function packToText(pack) {
    const out = {
        state: HANDOFF_STATES.NO_PACK, text: '', chars: 0, entries: 0, fingerprint: '',
        sensitive: 0, schemaVersion: null,
        why: '还没有导出任何包（先按「导出包」导一次）', line: '',
    };
    out.line = '还没有导出任何包 —— 没有可带走的文本';
    if (!pack || typeof pack !== 'object' || Array.isArray(pack)) return out;
    if (!Array.isArray(pack.entries)) {
        out.why = '包体没有条目表（entries）：这不是一份能交出去的包';
        out.line = '包体没有条目表（entries）—— 交不出去';
        return out;
    }
    let body = '';
    try { body = JSON.stringify(pack); } catch (_e) { body = ''; }
    if (!body) {
        out.why = '包体序列化失败（可能有循环引用或不可序列化的值）';
        out.line = '包体序列化失败 —— 交不出去';
        return out;
    }
    const counts = (pack && pack.counts && typeof pack.counts === 'object') ? pack.counts : {};
    const env = {
        handoff: {
            v: HANDOFF_CONTAINER_VERSION,
            chars: body.length,
            entries: pack.entries.length,
            fingerprint: fnv1a(body),
            schemaVersion: numOrNull(pack.schemaVersion),
            /* 只装「有几键是敏感键」这一个数：不把键名抄进交接文本的头部。 */
            sensitive: numOrNull(counts.sensitive),
        },
        pack: pack,
    };
    let text = '';
    try { text = JSON.stringify(env); } catch (_e) { text = ''; }
    if (!text) {
        out.why = '交接文本拼装失败';
        out.line = '交接文本拼装失败 —— 交不出去';
        return out;
    }
    out.state = HANDOFF_STATES.READY;
    out.text = text;
    out.chars = text.length;
    out.entries = pack.entries.length;
    out.fingerprint = env.handoff.fingerprint;
    out.sensitive = numOrNull(counts.sensitive) === null ? 0 : numOrNull(counts.sensitive);
    out.schemaVersion = env.handoff.schemaVersion;
    out.why = 'ok';
    out.line = '可带走文本 ' + String(out.chars) + ' 字符 · 包体 ' + String(out.entries) + ' 键 · 指纹 '
        + out.fingerprint + (out.sensitive
            ? (' · 含敏感 ' + String(out.sensitive) + ' 键（备份按策略保留密钥：别贴到公开场合）')
            : ' · 未标出敏感键');
    return out;
}

/**
 * 文本 → 包对象（先判「这一段能不能用来恢复」）。
 * @param {*} raw 用户贴进来的文本（或别处存下来的整段）
 * @returns {{state:string, pack:object|null, why:string, line:string, chars:number,
 *            entries:number, fingerprint:string, head:string}}
 */
export function textToPack(raw) {
    const text = (typeof raw === 'string') ? raw : '';
    const out = {
        state: HANDOFF_STATES.EMPTY, pack: null, why: '空文本', line: '',
        chars: text.length, entries: 0, fingerprint: '', head: '',
    };
    const trimmed = text.trim();
    if (!trimmed) {
        out.line = '这段文本是空的 —— 还没贴任何东西';
        return out;
    }
    out.head = previewOf(trimmed);
    let parsed = null;
    try { parsed = JSON.parse(trimmed); }
    catch (_e) {
        out.state = HANDOFF_STATES.NOT_JSON;
        const tail = trimmed.charAt(trimmed.length - 1);
        out.why = (tail === '}' || tail === ']')
            ? 'JSON 解析失败（尾巴是配对的，多半是中间被吃了）'
            : 'JSON 解析失败（末尾不是右括号：多半是贴的时候被截断，或混进了别的话）';
        out.line = out.why + ' —— 不能用来恢复';
        return out;
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        out.state = HANDOFF_STATES.NOT_OBJECT;
        out.why = '这段 JSON 不是对象（数组或标量）：备份包必须是对象';
        out.line = '不是备份包：这段 JSON 是数组或标量';
        return out;
    }
    const hasEnv = (parsed.handoff && typeof parsed.handoff === 'object'
        && parsed.pack && typeof parsed.pack === 'object' && !Array.isArray(parsed.pack));
    if (!hasEnv) {
        /* 兼容面：旧版（或别的机器）直接贴一份裸包 —— 没有交接指纹，故只敢说「认出来了」。 */
        const rb = readBackupPack(parsed);
        if (!rb.accepted) {
            out.state = HANDOFF_STATES.REFUSED;
            out.why = rb.why;
            out.line = '不是本机的备份包：' + rb.why;
            return out;
        }
        out.state = HANDOFF_STATES.UNWRAPPED;
        out.pack = rb.pack;
        out.entries = Array.isArray(rb.pack.entries) ? rb.pack.entries.length : 0;
        out.why = '旧格式（没有交接指纹）';
        out.line = '认出来了：旧格式包体 ' + String(out.entries) + ' 键 —— 没有交接指纹，完整不完整说不准（先预览再决定）';
        return out;
    }
    const h = parsed.handoff;
    const inner = parsed.pack;
    let body = '';
    try { body = JSON.stringify(inner); } catch (_e) { body = ''; }
    if (!body) {
        out.state = HANDOFF_STATES.REFUSED;
        out.why = '包体不可序列化';
        out.line = '不是可用的备份包：包体不可序列化';
        return out;
    }
    const wantChars = numOrNull(h.chars);
    const wantEntries = numOrNull(h.entries);
    const wantFp = (typeof h.fingerprint === 'string') ? h.fingerprint : '';
    const gotFp = fnv1a(body);
    const gotEntries = Array.isArray(inner.entries) ? inner.entries.length : -1;
    const bad = [];
    if (wantChars !== null && body.length !== wantChars) bad.push('包体字符数 ' + String(body.length) + ' ≠ 交接记的 ' + String(wantChars));
    if (wantFp && gotFp !== wantFp) bad.push('指纹 ' + gotFp + ' ≠ 交接记的 ' + wantFp);
    if (wantEntries !== null && gotEntries >= 0 && gotEntries !== wantEntries) bad.push('条目数 ' + String(gotEntries) + ' ≠ 交接记的 ' + String(wantEntries));
    if (bad.length) {
        out.state = HANDOFF_STATES.TRUNCATED;
        out.why = bad[0];
        out.fingerprint = gotFp;
        out.line = '这段文本不完整（' + bad.join('；') + '）—— 别拿它恢复';
        return out;
    }
    const rb = readBackupPack(inner);
    if (!rb.accepted) {
        out.state = HANDOFF_STATES.REFUSED;
        out.why = rb.why;
        out.line = '不是本机的备份包：' + rb.why;
        return out;
    }
    out.state = HANDOFF_STATES.OK;
    out.pack = rb.pack;
    out.entries = gotEntries;
    out.fingerprint = gotFp;
    out.why = 'ok';
    out.line = '认出来了：包体 ' + String(gotEntries) + ' 键 · 指纹 ' + gotFp + ' · 字符数对得上';
    return out;
}

/** 一行读数（导出侧与导入侧共用；两侧的依据不同，故按 state 分句，不合并）。 */
export function handoffLine(result) {
    const r = (result && typeof result === 'object') ? result : {};
    const st = String(r.state || '');
    if (st === HANDOFF_STATES.READY || st === HANDOFF_STATES.NO_PACK) return String(r.line || '');
    if (st === HANDOFF_STATES.OK) return String(r.line || '');
    if (st === HANDOFF_STATES.UNWRAPPED) return String(r.line || '');
    if (st === HANDOFF_STATES.TRUNCATED) return String(r.line || '');
    if (st === HANDOFF_STATES.REFUSED) return String(r.line || '');
    if (st === HANDOFF_STATES.NOT_JSON) return String(r.line || '');
    if (st === HANDOFF_STATES.NOT_OBJECT) return String(r.line || '');
    if (st === HANDOFF_STATES.EMPTY) return String(r.line || '');
    return '交接判定出现了未登记的状态：' + (st || '(空)');
}
