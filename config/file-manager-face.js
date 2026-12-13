import { numOrNull } from './num-gate.js';
/**
 * config/file-manager-face.js — [R28-EO9] 文件管理器的六个判据面
 *   沙盒（谁能读 / 写 / 删这一份）· 配额（用了多少、还能装多少）· 投递（跨 App 分享与回执）·
 *   搜索（按名字 / 目录 / 类型）· 预览（先看一小段，不整份读进内存）· 回收站（删了先进回收站、能恢复、能按天数清）
 *
 * 【为什么要有这一份】`config/virtual-file-system.js` 里这六件事**一件都没有**：
 *   - 头注写着「跨应用沙箱读写权限控制 (APP_SCOPES)」，但全文件没有 APP_SCOPES 这个符号，
 *     `appOwner` 写进去了却**从不参与判定** —— 沙盒在注释里，不在判据里；
 *   - 没有配额（写到多大都行，也不知道还剩多少）；
 *   - `shareToApp` 只造一个 `share_<时刻>` 就返回，不判权限、不留回执、重复投递也照样发；
 *   - 没有搜索入口（`listFiles` 只能一目录一目录看）；
 *   - 没有预览（要看得把 content 整份取出来）；
 *   - `deleteFile` 是**硬删**：删完就没了，没有回收站、没有恢复。
 *   这六件都是「纯判据」，故一律放这里（不碰 storage、不碰时钟），VFS 只做「读账 / 写账」那两格。
 *
 * 【纪律】本文件不读 storage、不调 Date.now()：所有「现在」都由调用方给。
 *   于是同一份账 + 同一个时刻必然给出同一组读数 —— 界面与测试对的是同一件事。
 */

/* ---------- 常量 ---------- */
/** 三种动作。**删比读严**：读得到的，不一定删得掉（共享区可读不可删）。 */
export const FM_OPS = Object.freeze(['read', 'write', 'delete']);
/** 沙盒的五种结论。**共享区**与**自己那一份**必须不同形（否则「能读」会被读成「是我的」）。 */
export const FM_SANDBOX_FACES = Object.freeze({
    OWN: 'own',
    SHARED: 'shared',
    DENIED: 'denied',
    LOCKED: 'locked',
    MISSING: 'missing',
});
/** 配额三档：宽裕 / 将满 / 满了。将满不等于满（差 1 字节也是差）。 */
export const FM_QUOTA_LEVELS = Object.freeze({ OK: 'ok', WARN: 'warn', FULL: 'full' });
/** 预览的三种形态：文本（给头一段）/ 二进制（只报类型与大小）/ 太大（不预览）。 */
export const FM_PREVIEW_KINDS = Object.freeze({ TEXT: 'text', BINARY: 'binary', HUGE: 'huge' });
export const FM_LIMITS = Object.freeze({
    defaultMaxBytes: 8 * 1024 * 1024,
    warnRatio: 0.8,
    previewMaxBytes: 20000,
    previewMaxChars: 800,
    trashDays: 7,
    trashMax: 40,
});
/** 共享区：这些目录里的东西**所有 App 都读得到**，但只有属主删得掉。 */
export const FM_SHARED_DIRS = Object.freeze(['/Downloads', '/Pictures']);

/* ---------- 小工具 ---------- */
function numOf(v) {
    /* [R29 收口] 原写的是弱口径（Number(null)/Number('')/Number([]) 全是 0）；此处语义确实要 0 兑底（汇总字节数），
     *   但「没给」不能当成「给了 0」来参与加法。改成：先过唯一实现判「有没有用的数」，再落到 0。 */
    const n = numOrNull(v);
    return n === null ? 0 : n;
}
function strOf(v) {
    return String(v == null ? '' : v);
}
/** 统一路径写法：去空白、补前导斜杠、去尾部斜杠（`/Documents/` 与 `/Documents` 是同一个）。 */
export function normalizePath(p) {
    let s = strOf(p).trim();
    if (!s) return '';
    if (s.charAt(0) !== '/') s = '/' + s;
    while (s.length > 1 && s.charAt(s.length - 1) === '/') s = s.slice(0, -1);
    return s;
}
/** 取所在目录（根下的文件给 '/'）。 */
export function dirOf(p) {
    const s = normalizePath(p);
    const i = s.lastIndexOf('/');
    if (i <= 0) return '/';
    return s.slice(0, i);
}
function baseName(p) {
    const s = normalizePath(p);
    const i = s.lastIndexOf('/');
    return i < 0 ? s : s.slice(i + 1);
}
function isSharedDir(p) {
    const d = dirOf(p);
    for (const dir of FM_SHARED_DIRS) if (d === dir || d.indexOf(dir + '/') === 0) return true;
    return false;
}
/** 字节数说成人话（界面与回执共用一份，不在两处各写一套）。 */
export function bytesText(n) {
    const b = numOf(n);
    if (b < 1024) return String(Math.round(b)) + ' B';
    if (b < 1024 * 1024) return String(Math.round(b / 1024)) + ' KB';
    return (Math.round((b / (1024 * 1024)) * 10) / 10) + ' MB';
}

/* ---------- 一、沙盒 ---------- */
/**
 * 谁能对某一份做什么。
 *   own     = 属主自己（三种动作都行，但 locked 一律不行）
 *   shared  = 共享区里别人放的东西（**读得到，删不掉**：删别人的东西不是「用」，是「毁」）
 *   denied  = 别人的私有文件（连读都不行，原因写清是哪个 App 的）
 *   locked  = 属主把它锁了（锁是**对外**的例外，属主自己也不放行删）
 *   missing = 盘上没有这一份（**与 denied 不同形**：一个是「没有」，一个是「有但不给」）
 */
export function sandboxOf(node, appId, op) {
    const action = strOf(op) || 'read';
    if (FM_OPS.indexOf(action) < 0) {
        return { ok: false, face: FM_SANDBOX_FACES.DENIED, why: '不认识的动作为「' + action + '」', line: '这个动作我不认识（读 / 写 / 删三种），不敢放行' };
    }
    if (!node || typeof node !== 'object') {
        return { ok: false, face: FM_SANDBOX_FACES.MISSING, why: '盘上没有这一份', line: '盘上没有这一份（不是「不给」，是没有）' };
    }
    if (node.isDirectory === true) {
        return { ok: false, face: FM_SANDBOX_FACES.DENIED, why: '这是目录不是文件', line: '这一条是目录，读写删都得落到具体文件上' };
    }
    const path = normalizePath(node.path);
    const owner = strOf(node.appOwner) || 'system';
    const who = strOf(appId) || 'system';
    const isOwn = (owner === who);
    if (node.isLocked === true) {
        return { ok: false, face: FM_SANDBOX_FACES.LOCKED, why: '属主把这一份锁了', line: '这一份被锁着（锁着的东西连属主也不删）', owner: owner };
    }
    if (isOwn) {
        return { ok: true, face: FM_SANDBOX_FACES.OWN, why: '', line: action === 'read' ? '可以看（这一份是你自己的）' : (action === 'write' ? '可以改（这一份是你自己的）' : '可以删（会先进回收站）'), owner: owner };
    }
    if (isSharedDir(path) && action === 'read') {
        return { ok: true, face: FM_SANDBOX_FACES.SHARED, why: '共享目录', line: '可以看（共享区，来自 ' + owner + '）', owner: owner };
    }
    if (isSharedDir(path) && action === 'write') {
        return { ok: true, face: FM_SANDBOX_FACES.SHARED, why: '共享目录', line: '可以写（共享区允许各自放自己的东西）', owner: owner };
    }
    const what = (action === 'read' ? '看' : (action === 'write' ? '改' : '删'));
    const whyShared = isSharedDir(path) ? '共享区里别人的东西可以看、可以放新的，但不许' + what : ('那是 ' + owner + ' 的私有文件');
    return { ok: false, face: FM_SANDBOX_FACES.DENIED, why: whyShared, line: '不许' + what + '：' + whyShared, owner: owner };
}

/* ---------- 二、配额 ---------- */
/**
 * 用量读数。**「没有这一档」与「是 0」不同形**：nodes 给 null（读不到账）时返回 `state:'unknown'`，
 *   而不是「用了 0 字节、还剩全部」—— 后者会让界面画出一条满格空闲条。
 */
export function quotaOf(nodes, opts) {
    const o = (opts && typeof opts === 'object') ? opts : {};
    const maxBytes = numOf(o.maxBytes) > 0 ? numOf(o.maxBytes) : FM_LIMITS.defaultMaxBytes;
    if (!Array.isArray(nodes)) {
        return {
            ok: false, state: 'unknown', usedBytes: 0, maxBytes: maxBytes, leftBytes: 0,
            ratio: 0, level: FM_QUOTA_LEVELS.OK, files: 0, byDir: [], line: '读不到文件账，用量未知（不当成 0）',
        };
    }
    let used = 0;
    let files = 0;
    const byDirMap = Object.create(null);
    for (const n of nodes) {
        if (!n || typeof n !== 'object' || n.isDirectory === true) continue;
        const b = numOf(n.sizeBytes);
        used += b;
        files += 1;
        const d = dirOf(n.path);
        byDirMap[d] = numOf(byDirMap[d]) + b;
    }
    const left = Math.max(0, maxBytes - used);
    const ratio = maxBytes > 0 ? (used / maxBytes) : 0;
    const level = used >= maxBytes ? FM_QUOTA_LEVELS.FULL
        : (ratio >= FM_LIMITS.warnRatio ? FM_QUOTA_LEVELS.WARN : FM_QUOTA_LEVELS.OK);
    const byDir = Object.keys(byDirMap).sort().map(function (d) {
        return { dir: d, bytes: byDirMap[d], text: bytesText(byDirMap[d]) };
    });
    const line = level === FM_QUOTA_LEVELS.FULL
        ? ('满了：' + bytesText(used) + ' / ' + bytesText(maxBytes) + '，要先删或清回收站')
        : (level === FM_QUOTA_LEVELS.WARN
            ? ('快满了：' + bytesText(used) + ' / ' + bytesText(maxBytes) + '（剩 ' + bytesText(left) + '）')
            : ('还宽裕：' + bytesText(used) + ' / ' + bytesText(maxBytes) + '（剩 ' + bytesText(left) + '）'));
    return {
        ok: true, state: 'ok', usedBytes: used, maxBytes: maxBytes, leftBytes: left,
        ratio: Math.round(ratio * 1000) / 1000, level: level, files: files, byDir: byDir,
        text: bytesText(used), maxText: bytesText(maxBytes), leftText: bytesText(left), line: line,
    };
}

/* ---------- 三、投递（跨 App 分享） ---------- */
/**
 * 投递前先判：能不能投 / 投没投过 / 投到哪。
 *   receipts 是**已投记录**（`{ path, targetApp }` 的数组）。同一份投同一个 App 算重复 ——
 *   重复投递不是错误，是要在回执里说「已经投过了」，别再造一条新记录把账撑大。
 */
export function sharePlanOf(node, fromApp, targetApp, receipts) {
    const target = strOf(targetApp).trim();
    if (!target) return { ok: false, face: 'no-target', why: '没说要投给谁', line: '没说要投给哪个 App' };
    const who = strOf(fromApp) || 'system';
    if (who === target) return { ok: false, face: 'same-app', why: '投给自己没有意义', line: '投给自己不算投递' };
    const gate = sandboxOf(node, who, 'read');
    if (gate.ok !== true) return { ok: false, face: gate.face, why: gate.why, line: '投不出去：' + gate.line };
    const path = normalizePath(node.path);
    const list = Array.isArray(receipts) ? receipts : [];
    for (const r of list) {
        if (!r || typeof r !== 'object') continue;
        if (normalizePath(r.path) === path && strOf(r.targetApp) === target) {
            return { ok: true, face: 'already-shared', why: '', line: '这一份已经投给过 ' + target + '，不用再投一次', path: path, targetApp: target };
        }
    }
    return { ok: true, face: 'fresh', why: '', line: '可以投给 ' + target + '（' + strOf(node.name) + '）', path: path, targetApp: target };
}
/** 投递回执：只记**真投出去的那一次**（plan 说 ok 才生成，重复投不生成）。 */
export function shareReceiptOf(plan, node, at) {
    if (!plan || plan.ok !== true || plan.face === 'already-shared') return null;
    const t = numOf(at);
    return {
        id: 'share_' + String(t) + '_' + String(strOf(node && node.name).length),
        path: normalizePath(plan.path),
        targetApp: strOf(plan.targetApp),
        fileName: strOf(node && node.name) || baseName(plan.path),
        mimeType: strOf(node && node.mimeType) || 'text/plain',
        sizeBytes: numOf(node && node.sizeBytes),
        at: t,
    };
}

/* ---------- 四、搜索 ---------- */
/**
 * 按名字 / 目录 / 类型搜。**不搜正文**（正文可能很大，且搜索不该悄悄把全文读进内存）——
 *   这是本面的诚实边界：要搜正文另开一档，不能混在「文件名搜索」里假装都搜了。
 */
export function searchOf(nodes, query, opts) {
    const q = strOf(query).trim();
    if (!q) return { ok: false, hits: [], total: 0, line: '没输入要搜什么（空查询不是「全都要」）' };
    if (!Array.isArray(nodes)) return { ok: false, hits: [], total: 0, line: '读不到文件账，搜不了' };
    const o = (opts && typeof opts === 'object') ? opts : {};
    const dir = o.dir ? dirOf(o.dir === '/' ? '/' : o.dir + '/x') : '';
    const needle = q.toLowerCase();
    const hits = [];
    for (const n of nodes) {
        if (!n || typeof n !== 'object' || n.isDirectory === true) continue;
        const path = normalizePath(n.path);
        if (dir && dirOf(path) !== normalizePath(dir)) continue;
        const name = strOf(n.name).toLowerCase();
        const mime = strOf(n.mimeType).toLowerCase();
        const where = path.toLowerCase();
        let why = '';
        if (name.indexOf(needle) >= 0) why = 'name';
        else if (where.indexOf(needle) >= 0) why = 'path';
        else if (mime.indexOf(needle) >= 0) why = 'mime';
        if (!why) continue;
        hits.push({
            path: path, name: strOf(n.name), dir: dirOf(path), mimeType: strOf(n.mimeType),
            sizeBytes: numOf(n.sizeBytes), sizeText: bytesText(n.sizeBytes), why: why,
        });
    }
    hits.sort(function (a, b) { return a.path < b.path ? -1 : (a.path > b.path ? 1 : 0); });
    return {
        ok: true, hits: hits, total: hits.length,
        line: hits.length ? ('搜到 ' + String(hits.length) + ' 份（按名字 / 路径 / 类型，不含正文）') : ('没有叫「' + q + '」的（按名字 / 路径 / 类型找过）'),
    };
}

/* ---------- 五、预览 ---------- */
/**
 * 预览：先看一小段。
 *   三种形态分开：文本给头一段（超长明写截断了多少）、二进制只报类型与大小（不假装能看）、
 *   太大（超过 previewMaxBytes）连读都不读 —— 免得「点一下预览」把几十 MB 读进内存。
 */
export function previewOf(node) {
    if (!node || typeof node !== 'object') return { ok: false, kind: '', head: '', line: '盘上没有这一份' };
    const mime = strOf(node.mimeType) || 'text/plain';
    const size = numOf(node.sizeBytes);
    const isText = mime.indexOf('text/') === 0 || mime.indexOf('json') >= 0 || mime.indexOf('javascript') >= 0;
    if (!isText) {
        return { ok: true, kind: FM_PREVIEW_KINDS.BINARY, head: '', mimeType: mime, sizeBytes: size, truncated: false, line: '这一份是 ' + mime + '（' + bytesText(size) + '），不能当文本看' };
    }
    if (size > FM_LIMITS.previewMaxBytes) {
        return { ok: true, kind: FM_PREVIEW_KINDS.HUGE, head: '', mimeType: mime, sizeBytes: size, truncated: true, line: '这一份 ' + bytesText(size) + '，超过预览上限 ' + bytesText(FM_LIMITS.previewMaxBytes) + '，不整份读' };
    }
    const raw = strOf(node.content);
    const head = raw.slice(0, FM_LIMITS.previewMaxChars);
    const truncated = raw.length > head.length;
    return {
        ok: true, kind: FM_PREVIEW_KINDS.TEXT, head: head, mimeType: mime, sizeBytes: size, truncated: truncated,
        line: truncated ? ('看了头 ' + String(head.length) + ' 字（后面还有 ' + String(raw.length - head.length) + ' 字没读）') : ('全文 ' + String(raw.length) + ' 字'),
    };
}

/* ---------- 六、回收站 ---------- */
/** 删进回收站：形状与「真删」不同 —— 它带 `deletedAt` 与原路径，所以能恢复。 */
export function trashOf(node, at) {
    if (!node || typeof node !== 'object' || node.isDirectory === true) {
        return { ok: false, entry: null, line: '盘上没有这一份（或者它是个目录）' };
    }
    const path = normalizePath(node.path);
    if (!path) return { ok: false, entry: null, line: '路径是空的，不敢删' };
    const t = numOf(at);
    return {
        ok: true,
        entry: {
            id: 'trash_' + String(t) + '_' + String(path.length),
            path: path,
            name: strOf(node.name) || baseName(path),
            mimeType: strOf(node.mimeType) || 'text/plain',
            sizeBytes: numOf(node.sizeBytes),
            appOwner: strOf(node.appOwner) || 'system',
            content: strOf(node.content),
            deletedAt: t,
        },
        line: '已放进回收站（还能恢复）：' + path,
    };
}
/**
 * 恢复。
 *   原路径被占（后来又写了同名文件）时**不覆盖**，给 `conflict` —— 覆盖等于用旧内容毁掉新内容。
 */
export function restoreOf(trashList, id, occupiedPaths) {
    const list = Array.isArray(trashList) ? trashList : [];
    const want = strOf(id);
    if (!want) return { ok: false, face: 'missing', entry: null, line: '没说是哪一条' };
    let hit = null;
    for (const e of list) if (e && strOf(e.id) === want) { hit = e; break; }
    if (!hit) return { ok: false, face: 'missing', entry: null, line: '回收站里没有这一条' };
    const occupied = Array.isArray(occupiedPaths) ? occupiedPaths.map(normalizePath) : [];
    const path = normalizePath(hit.path);
    if (occupied.indexOf(path) >= 0) {
        return { ok: false, face: 'conflict', entry: hit, path: path, line: '原位置已经有同名文件了，不覆盖（先改名或先删那一份）' };
    }
    return { ok: true, face: 'restored', entry: hit, path: path, line: '已恢复到原位置：' + path };
}
/**
 * 清回收站：按天数（`days`）或全清（`all:true`）。
 *   返 **留下什么 / 清掉什么**两本账 —— 只回一个数字的话，界面没法说「清掉的是哪几条」。
 */
export function purgeOf(trashList, opts) {
    const list = Array.isArray(trashList) ? trashList : [];
    const o = (opts && typeof opts === 'object') ? opts : {};
    const now = numOf(o.now);
    const all = o.all === true;
    const days = numOf(o.days) > 0 ? numOf(o.days) : FM_LIMITS.trashDays;
    const span = days * 24 * 60 * 60 * 1000;
    const kept = [];
    const removed = [];
    for (const e of list) {
        if (!e || typeof e !== 'object') continue;
        const at = numOf(e.deletedAt);
        const expired = now > 0 && at > 0 && (now - at) >= span;
        if (all || expired) removed.push(e);
        else kept.push(e);
    }
    return {
        ok: true,
        kept: kept,
        removed: removed,
        line: removed.length
            ? (all ? ('已清空回收站（' + String(removed.length) + ' 条）') : ('清掉了 ' + String(removed.length) + ' 条超过 ' + String(days) + ' 天的'))
            : (all ? '回收站本来就是空的' : ('没有超过 ' + String(days) + ' 天的，一条都没清')),
    };
}
/** 回收站顶上那条读数（几件、共多大、最老多久）。 */
export function trashViewOf(trashList, nowMs) {
    const list = Array.isArray(trashList) ? trashList : [];
    let bytes = 0;
    for (const e of list) bytes += numOf(e && e.sizeBytes);
    const now = numOf(nowMs);
    let oldest = null;
    for (const e of list) {
        const at = numOf(e && e.deletedAt);
        if (at > 0 && (oldest === null || at < oldest)) oldest = at;
    }
    const ageDays = (oldest !== null && now > 0) ? Math.floor((now - oldest) / (24 * 60 * 60 * 1000)) : null;
    return {
        count: list.length,
        bytes: bytes,
        text: bytesText(bytes),
        ageDays: ageDays,
        cap: FM_LIMITS.trashMax,
        line: list.length
            ? ('回收站 ' + String(list.length) + ' 件 · ' + bytesText(bytes) + (ageDays === null ? '' : (' · 最老 ' + String(ageDays) + ' 天')) + '（' + String(FM_LIMITS.trashDays) + ' 天后可清）')
            : '回收站是空的',
    };
}

/* ---------- 自检 ---------- */
export function fileManagerSelfCheck() {
    const bad = [];
    const ok = (name, cond) => { if (!cond) bad.push(name); };
    const T = 1800000000000;
    const own = { path: '/Documents/a.txt', name: 'a.txt', isDirectory: false, mimeType: 'text/plain', sizeBytes: 10, appOwner: 'wechat', content: 'hello', isLocked: false };

    /* A 路径与工具 */
    ok('A1-normalize-leading', normalizePath('Documents/a.txt') === '/Documents/a.txt');
    ok('A2-normalize-trailing', normalizePath('/Documents/') === '/Documents');
    ok('A3-dir-of', dirOf('/Documents/a.txt') === '/Documents');
    ok('A4-dir-of-root', dirOf('/a.txt') === '/');
    ok('A5-bytes-text', bytesText(2048) === '2 KB' && bytesText(10 * 1024 * 1024) === '10 MB');

    /* B 沙盒五态 */
    const sOwn = sandboxOf(own, 'wechat', 'read');
    ok('B1-own-read', sOwn.ok === true && sOwn.face === FM_SANDBOX_FACES.OWN);
    const sOwnDel = sandboxOf(own, 'wechat', 'delete');
    ok('B2-own-delete', sOwnDel.ok === true);
    const sOther = sandboxOf(own, 'diary', 'read');
    ok('B3-other-denied', sOther.ok === false && sOther.face === FM_SANDBOX_FACES.DENIED);
    ok('B4-denied-names-owner', sOther.line.indexOf('wechat') >= 0);
    const locked = Object.assign({}, own, { isLocked: true });
    ok('B5-locked', sandboxOf(locked, 'wechat', 'delete').face === FM_SANDBOX_FACES.LOCKED);
    ok('B6-missing-not-denied', sandboxOf(null, 'wechat', 'read').face === FM_SANDBOX_FACES.MISSING);
    const shared = { path: '/Downloads/other.pdf', name: 'other.pdf', isDirectory: false, mimeType: 'application/pdf', sizeBytes: 5, appOwner: 'browser' };
    ok('B7-shared-read', sandboxOf(shared, 'wechat', 'read').face === FM_SANDBOX_FACES.SHARED);
    ok('B8-shared-delete-denied', sandboxOf(shared, 'wechat', 'delete').ok === false);
    ok('B9-dir-not-file', sandboxOf({ path: '/Documents', isDirectory: true }, 'wechat', 'read').ok === false);
    ok('B10-unknown-op', sandboxOf(own, 'wechat', 'move').ok === false);

    /* C 配额 */
    const files = [
        { path: '/Documents/a.txt', sizeBytes: 100, mimeType: 'text/plain' },
        { path: '/Documents/b.txt', sizeBytes: 200, mimeType: 'text/plain' },
        { path: '/Downloads/c.bin', sizeBytes: 300, mimeType: 'application/octet-stream' },
        { path: '/Documents', isDirectory: true, sizeBytes: 0 },
    ];
    const q = quotaOf(files, { maxBytes: 1000 });
    ok('C1-used', q.usedBytes === 600);
    ok('C2-files', q.files === 3);
    ok('C3-left', q.leftBytes === 400);
    /* 600 / 1000 只有 60%，够不到 80% 的「将满」线 —— 首跑这条就是把「将满」当成「过半」写错了。
     *   改成用 700 的上限来验（600 / 700 = 85.7%），阈值本身不动。 */
    ok('C4-warn', quotaOf(files, { maxBytes: 700 }).level === FM_QUOTA_LEVELS.WARN);
    ok('C4b-not-warn-at-60', q.level === FM_QUOTA_LEVELS.OK);
    ok('C5-dir-bucket', q.byDir.length === 2);
    const qFull = quotaOf(files, { maxBytes: 600 });
    ok('C6-full', qFull.level === FM_QUOTA_LEVELS.FULL && qFull.leftBytes === 0);
    const qUnknown = quotaOf(null, { maxBytes: 1000 });
    ok('C7-unknown-not-zero', qUnknown.state === 'unknown' && qUnknown.ok === false);
    ok('C8-unknown-line-says-so', qUnknown.line.indexOf('未知') >= 0);

    /* D 投递 */
    const plan = sharePlanOf(own, 'wechat', 'diary', []);
    ok('D1-plan-fresh', plan.ok === true && plan.face === 'fresh');
    ok('D2-plan-no-target', sharePlanOf(own, 'wechat', '', []).face === 'no-target');
    ok('D3-plan-same-app', sharePlanOf(own, 'wechat', 'wechat', []).face === 'same-app');
    ok('D4-plan-denied-source', sharePlanOf(own, 'diary', 'wechat', []).ok === false);
    const again = sharePlanOf(own, 'wechat', 'diary', [{ path: '/Documents/a.txt', targetApp: 'diary' }]);
    ok('D5-already-shared', again.ok === true && again.face === 'already-shared');
    ok('D6-receipt-only-once', shareReceiptOf(again, own, T) === null);
    const rcp = shareReceiptOf(plan, own, T);
    ok('D7-receipt-shape', rcp && rcp.path === '/Documents/a.txt' && rcp.targetApp === 'diary' && rcp.at === T);

    /* E 搜索 */
    const s1 = searchOf(files, 'a.txt');
    ok('E1-search-name', s1.ok === true && s1.total === 1);
    ok('E2-search-empty-query', searchOf(files, '   ').ok === false);
    ok('E3-search-no-hit', searchOf(files, 'zzz').total === 0);
    ok('E4-search-by-mime', searchOf(files, 'octet-stream').total === 1);
    ok('E5-search-not-content', searchOf([{ path: '/Documents/x.txt', name: 'x.txt', mimeType: 'text/plain', sizeBytes: 3, content: 'needle' }], 'needle').total === 0);
    ok('E6-search-dir-scope', searchOf(files, 'txt', { dir: '/Downloads' }).total === 0);

    /* F 预览 */
    const pv = previewOf(own);
    ok('F1-preview-text', pv.kind === FM_PREVIEW_KINDS.TEXT && pv.head === 'hello');
    const pvBig = previewOf({ path: '/Documents/big.txt', name: 'big.txt', mimeType: 'text/plain', sizeBytes: FM_LIMITS.previewMaxBytes + 1, content: 'x' });
    ok('F2-preview-huge', pvBig.kind === FM_PREVIEW_KINDS.HUGE && pvBig.head === '');
    const pvBin = previewOf({ path: '/Pictures/p.png', name: 'p.png', mimeType: 'image/png', sizeBytes: 99 });
    ok('F3-preview-binary', pvBin.kind === FM_PREVIEW_KINDS.BINARY);
    ok('F4-preview-missing', previewOf(null).ok === false);

    /* G 回收站 */
    const tr = trashOf(own, T);
    ok('G1-trash-ok', tr.ok === true && tr.entry.deletedAt === T);
    ok('G2-trash-keeps-path', tr.entry.path === '/Documents/a.txt');
    const trList = [tr.entry];
    ok('G3-restore-ok', restoreOf(trList, tr.entry.id, []).face === 'restored');
    ok('G4-restore-conflict', restoreOf(trList, tr.entry.id, ['/Documents/a.txt']).face === 'conflict');
    ok('G5-restore-missing', restoreOf(trList, 'nope', []).face === 'missing');
    const old = Object.assign({}, tr.entry, { id: 'old', deletedAt: T - (8 * 24 * 60 * 60 * 1000) });
    const purge = purgeOf([tr.entry, old], { now: T, days: 7 });
    ok('G6-purge-by-age', purge.removed.length === 1 && purge.kept.length === 1);
    const purgeAll = purgeOf([tr.entry, old], { now: T, all: true });
    ok('G7-purge-all', purgeAll.removed.length === 2 && purgeAll.kept.length === 0);
    ok('G8-purge-empty', purgeOf([], { now: T, all: true }).line.indexOf('空的') >= 0);
    const tv = trashViewOf([tr.entry], T);
    ok('G9-trash-view', tv.count === 1 && tv.bytes === 10 && tv.ageDays === 0);

    return {
        ok: bad.length === 0,
        bad: bad,
        sample: 'sandbox=' + sOwn.face + '/' + sOther.face + '/' + sSharedReadFace(shared) + ' quota=' + q.level + ' share=' + plan.face + ' search=' + String(s1.total) + ' preview=' + pv.kind + ' trash=' + String(tv.count),
    };
}
/** 自检里用一次共享读（拆出来只为让 sample 那行读得懂，不参与任何外部判据）。 */
function sSharedReadFace(node) {
    return sandboxOf(node, 'wechat', 'read').face;
}
export default {
    FM_OPS,
    FM_SANDBOX_FACES,
    FM_QUOTA_LEVELS,
    FM_PREVIEW_KINDS,
    FM_LIMITS,
    FM_SHARED_DIRS,
    normalizePath,
    dirOf,
    bytesText,
    sandboxOf,
    quotaOf,
    sharePlanOf,
    shareReceiptOf,
    searchOf,
    previewOf,
    trashOf,
    restoreOf,
    purgeOf,
    trashViewOf,
    fileManagerSelfCheck,
};