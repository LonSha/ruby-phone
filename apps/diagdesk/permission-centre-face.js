import { numOrNull } from '../../config/num-gate.js';
/**
 * apps/diagdesk/permission-centre-face.js — R28-EO10 权限中心面（纯函数，不碰 storage）
 *
 * 【这一包治的债】`config/app-permissions.js` 与 `config/app-manifest.js` 各自都是完整的引擎
 *   （四态判据 / fail-closed / 环形读取台账 / 声明校验 / 同一条装载路径），但**全仓零构造点**：
 *   两个 `create*Registry` 除了自己的自检之外没有任何地方 new 过 —— 也就是说
 *   「App 之间读不读得到别人的表」这条纪律，在产品里从来没有一个活着的判据。
 *   本面不重造判据（那是第二个真源），它只做**读数到人话**这一层：
 *   把「声明表 / 生效表 / 被撤销的那几格 / 谁读它」拼成一张能点的表，并且每一格都说清
 *   「能不能点」「点了会变成什么」「点了会坏哪」「点了是不是当场生效」「点完留没留痕」。
 *
 * 【六件事】summary（汇总）/ adjustable（可调性）/ impact（影响面）/ effect（生效时机）/
 *   receipt（改动回执）/ audit（改动审计）。
 *
 * 【三态不塌】读不到（调用方没把读数递进来）不是「零权限」，
 *   空盘（装了 App 但一个权限都没声明）不是「读不到」，两者在本面必须是不同的形状。
 *
 * 【面的边界（诚实口径）】
 *   1. 本面不判「该不该给」——那只属于 `config/app-permissions.js` 的 fail-closed 四态；
 *      本面只复述它给的 face，不自己再算一遍（第二套判据是这一族的老病）。
 *   2. 「影响面」来自调用方递进来的消费者登记表；表里没有某格时本面明说
 *      「本表没登记消费者，不等于没人读」，不画一个 0 当结论。
 *   3. 「生效」只说内核口径（撤销不缓存、下一次读就是新值）；「落没落盘」是另一件事，
 *      分开报 —— 落了盘才谈得上重开还在。
 *   4. 本面不碰 storage、不 import 任何 App、不知道咽喉长什么样。
 */

/** 资源清单与四态名一律取真源（`config/app-permissions.js`），本面不抄第二份。 */
import { PERMISSION_RESOURCES, PERMISSION_FACES } from '../../config/app-permissions.js';

export const PC_RESOURCES = PERMISSION_RESOURCES;
export const PC_FACES = PERMISSION_FACES;

/** 可调性五态。名字本身就是判据，界面不许再翻译成别的说法。 */
export const PC_ADJUST = Object.freeze({
    revoke: '可以撤销（现在是已授权）',
    restore: '可以恢复（现在是用户撤销）',
    notDeclared: '不能恢复（这个 App 本来就没声明这一项）',
    invalid: '改不了（资源名不存在）',
    unknownApp: '改不了（这一格所属的 App 不在安装表里）'
});

/** 生效三态 + 一个独立的落盘态（两件事不许混成一个字段）。 */
export const PC_EFFECT = Object.freeze({
    immediate: '当场生效（撤销不缓存，下一次读就是新值）',
    noChange: '没有变化（点了但状态没动）',
    blocked: '改不了（这一格不可调）'
});

export const PC_AUDIT = Object.freeze({
    ok: '有记录',
    never: '从来没有改过',
    unknown: '读不到改动记录'
});

export const PC_LIMITS = Object.freeze({
    /** 同一格被改超过这么多次就算「来回抖」，审计要点名。 */
    flappingChanges: 3,
    /** 审计最多回看多少行改动回执。 */
    auditRows: 200
});

/* ---------------------------------------------------------------- 工具 */

function isPlain(v) {
    return !!v && typeof v === 'object' && !Array.isArray(v);
}
function str(v) {
    return typeof v === 'string' ? v : (v === null || v === undefined ? '' : String(v));
}
function dash() {
    return '\u2014';
}
function numOr(v) {
    /* [R29 收口] 纯转发到全仓唯一实现。原写法把 [] 读成 0、true 读成 1、'  ' 读成 0，
     *   而在读数面上「没给」与「给了 0」处置相反。 */
    return numOrNull(v);
}
function hasResource(r) {
    return Object.prototype.hasOwnProperty.call(PC_RESOURCES, str(r));
}
function cellKey(appId, resource) {
    return str(appId) + '|' + str(resource);
}

/**
 * 把「被撤销的那几格」归一成 Set。
 * 接受三种来源：Map / 数组（`[[appId, resource]]` 或 `[{appId, resource}]`）/ 空。
 * 认不出的条目**逐条点名**而不是静默丢掉（丢一条就等于悄悄恢复了一项权限）。
 */
export function revokedSetOf(input) {
    const set = new Set();
    const bad = [];
    if (input instanceof Map) {
        input.forEach(function (v, k) {
            if (v === true) set.add(str(k));
            else if (isPlain(v)) set.add(cellKey(v.appId, v.resource));
        });
        return { set, bad };
    }
    if (Array.isArray(input)) {
        for (let i = 0; i < input.length; i += 1) {
            const it = input[i];
            if (Array.isArray(it) && it.length >= 2) set.add(cellKey(it[0], it[1]));
            else if (isPlain(it)) {
                if (str(it.appId) && str(it.resource)) set.add(cellKey(it.appId, it.resource));
                else bad.push('bad-entry:' + String(i));
            } else bad.push('bad-entry:' + String(i));
        }
    }
    return { set, bad };
}

/* ---------------------------------------------------------------- 一、汇总 */

/**
 * 汇总：声明表 x 安装表 -> 一张能看的格子表。
 *
 * @param {object} input `{ installed, describe, revoked }`
 *   - `installed`：`[{ id, name, permissions }]`，来自装载表（manifest 侧）。
 *   - `describe`：`{ appCount, apps: [{ appId, declared, granted }] }`，来自权限表（registry 侧）。
 *   - `revoked`：被撤销的格子（Map / 数组 / 省略）。
 * @returns 三态读数：`state` 为 `unknown`（递进来的不是读数）/ `empty`（装着 App 但没人声明）/ `ok`。
 */
export function summaryOf(input) {
    const src = isPlain(input) ? input : {};
    const describe = isPlain(src.describe) ? src.describe : null;
    const installed = Array.isArray(src.installed) ? src.installed : null;
    const rev = revokedSetOf(src.revoked);

    /* 读不到：拿不到声明表或安装表，就说不知道 —— 不编一个 appCount 0 出来。 */
    if (!describe || !installed) {
        return {
            state: 'unknown',
            appCount: null,
            declaringCount: null,
            cells: [],
            byResource: {},
            orphan: [],
            missing: !describe && !installed ? ['describe', 'installed'] : (!describe ? ['describe'] : ['installed']),
            badRevoked: rev.bad.slice(),
            line: '读不到权限读数（' + (!describe ? '声明表' : '') + (!describe && !installed ? ' 与 ' : '')
                + (!installed ? '安装表' : '') + ' 没递进来）'
        };
    }

    const installedById = new Map();
    for (let i = 0; i < installed.length; i += 1) {
        const a = isPlain(installed[i]) ? installed[i] : {};
        if (str(a.id)) installedById.set(str(a.id), a);
    }
    const declaredBy = new Map();
    const apps = Array.isArray(describe.apps) ? describe.apps : [];
    for (let i = 0; i < apps.length; i += 1) {
        const a = isPlain(apps[i]) ? apps[i] : {};
        if (str(a.appId)) declaredBy.set(str(a.appId), Array.isArray(a.declared) ? a.declared.slice() : []);
    }

    const cells = [];
    const byResource = {};
    const names = Object.keys(PC_RESOURCES);
    for (let i = 0; i < names.length; i += 1) byResource[names[i]] = { declared: 0, effective: 0 };

    /* 以**安装表**为准铺格子：装着的 App 每一类资源一格（没声明的也要出现，
     * 否则「这个 App 不要通讯录」在界面上等于不存在，用户没法确认它是「没要」还是「要不到」）。 */
    installedById.forEach(function (a, appId) {
        const declaredList = declaredBy.get(appId) || [];
        /* 声明表说有、安装表说没有的，走 orphan；这里只认安装侧的真实声明，
         * 因为「装着但没有声明」才是用户能点的那一格。 */
        const own = Array.isArray(a.permissions) ? a.permissions : [];
        for (let i = 0; i < names.length; i += 1) {
            const r = names[i];
            const declared = own.indexOf(r) !== -1;
            const inRegistry = declaredList.indexOf(r) !== -1;
            const isRevoked = rev.set.has(cellKey(appId, r));
            let face;
            if (!hasResource(r)) face = 'invalid';
            else if (!declared) face = 'denied';
            else if (isRevoked) face = 'revoked';
            else face = 'granted';
            if (declared) byResource[r].declared += 1;
            if (face === 'granted') byResource[r].effective += 1;
            cells.push({
                appId,
                resource: r,
                declared,
                inRegistry,
                revoked: isRevoked,
                face,
                faceText: PC_FACES[face] || dash(),
                /* 两张表打架的真缝：装着也声明了，但 registry 侧没有这一条 —— 说明有人只更新了一边。 */
                drift: declared !== inRegistry
            });
        }
    });

    const orphan = [];
    declaredBy.forEach(function (list, appId) {
        if (!installedById.has(appId)) orphan.push({ appId, declared: list.slice() });
    });

    let declaringCount = 0;
    installedById.forEach(function (a) {
        const own = Array.isArray(a.permissions) ? a.permissions : [];
        if (own.length) declaringCount += 1;
    });

    const driftCount = cells.filter(function (c) { return c.drift; }).length;

    if (installedById.size === 0) {
        return {
            state: 'empty',
            appCount: 0,
            declaringCount: 0,
            cells: [],
            byResource,
            orphan,
            badRevoked: rev.bad.slice(),
            line: '装着 0 个 App（不是读不到，是这份清单本来就是空的）'
        };
    }

    const parts = [];
    parts.push('装着 ' + String(installedById.size) + ' 个 App，其中 ' + String(declaringCount) + ' 个要过权限');
    const effTotal = cells.filter(function (c) { return c.face === 'granted'; }).length;
    const declTotal = cells.filter(function (c) { return c.declared; }).length;
    parts.push('声明 ' + String(declTotal) + ' 格、现在生效 ' + String(effTotal) + ' 格');
    if (declTotal - effTotal > 0) parts.push('差的 ' + String(declTotal - effTotal) + ' 格是被用户撤掉的');
    if (driftCount) parts.push('两张表有 ' + String(driftCount) + ' 格对不上（只更新了一边）');
    if (orphan.length) parts.push(String(orphan.length) + ' 个 App 已经不在安装表里但声明还留着');

    return {
        state: 'ok',
        appCount: installedById.size,
        declaringCount,
        cells,
        byResource,
        orphan,
        driftCount,
        badRevoked: rev.bad.slice(),
        line: parts.join('；')
    };
}

/* ---------------------------------------------------------------- 二、可调性 */

/**
 * 这一格能不能点、点了变成什么。
 *
 * 内核纪律（不可绕过的那一条）：`grant()` 只对**已声明**的资源有效 ——
 *   所以「未声明」永远是 `notDeclared`，界面不许把它画成一个可以点亮的开关。
 *
 * @param {string} appId
 * @param {string} resource
 * @param {object} ctx `{ summary }`（用 `summaryOf` 的结果；不给就按 unknown 处理）
 */
export function adjustableOf(appId, resource, ctx) {
    const id = str(appId);
    const r = str(resource);
    const c = isPlain(ctx) ? ctx : {};
    const sum = isPlain(c.summary) ? c.summary : null;
    const out = { appId: id, resource: r, face: '', nextFace: '', clickable: false, reason: '', line: '' };

    if (!hasResource(r)) {
        out.face = 'invalid';
        out.reason = 'unknown-resource';
        out.line = '资源名「' + r + '」不在登记表里，改不了';
        return out;
    }
    if (!sum || sum.state === 'unknown' || !Array.isArray(sum.cells)) {
        out.face = 'unknown';
        out.reason = 'no-readings';
        out.line = '读不到这一格现在的状态，不给点（不知道现状就不许改）';
        return out;
    }
    const cell = sum.cells.filter(function (x) { return x.appId === id && x.resource === r; })[0] || null;
    if (!cell) {
        out.face = 'unknownApp';
        out.reason = 'app-not-installed';
        out.line = 'App「' + id + '」不在安装表里，这一格不存在（不是「没有权限」）';
        return out;
    }
    if (!cell.declared) {
        out.face = 'notDeclared';
        out.reason = 'not-declared';
        out.nextFace = 'denied';
        out.line = '「' + id + '」从来没声明要「' + (PC_RESOURCES[r] || r) + '」，只能先让它声明（恢复按钮不许绕过这一条）';
        return out;
    }
    if (cell.face === 'granted') {
        out.face = 'revoke';
        out.nextFace = 'revoked';
        out.clickable = true;
        out.line = '撤掉之后「' + id + '」下一次读「' + (PC_RESOURCES[r] || r) + '」就是被拒（当场生效）';
        return out;
    }
    if (cell.face === 'revoked') {
        out.face = 'restore';
        out.nextFace = 'granted';
        out.clickable = true;
        out.line = '恢复之后「' + id + '」又能读到「' + (PC_RESOURCES[r] || r) + '」，因为它确实声明过';
        return out;
    }
    out.face = 'notDeclared';
    out.reason = 'not-declared';
    out.nextFace = 'denied';
    out.line = '这一格现在是被拒的「' + cell.face + '」，不是靠开关能改的那种';
    return out;
}

/* ---------------------------------------------------------------- 三、影响面 */

/**
 * 撤这一格会坏哪。
 *
 * @param {object} adj `adjustableOf` 的结果
 * @param {Array} consumers `[{ appId, resource, where }]`（消费者登记表，由调用方递进来）
 * @returns `{known, hit, line}`；`known:false` 时明说不等于没影响。
 */
export function impactOf(adj, consumers) {
    const a = isPlain(adj) ? adj : {};
    const list = Array.isArray(consumers) ? consumers : null;
    const appId = str(a.appId);
    const r = str(a.resource);
    const willBreak = a.nextFace === 'revoked';

    if (!list) {
        return {
            known: false,
            hit: [],
            line: '本表没登记消费者（不等于没人读这一项，只是这份登记表里没有它）'
        };
    }
    const hit = list.filter(function (c) {
        return isPlain(c) && str(c.resource) === r;
    }).map(function (c) {
        return { appId: str(c.appId), resource: r, where: str(c.where), isSelf: str(c.appId) === appId };
    });

    if (hit.length === 0) {
        return { known: true, hit: [], line: '登记表里没有别的 App 读「' + (PC_RESOURCES[r] || r) + '」' };
    }
    const others = hit.filter(function (h) { return !h.isSelf; });
    const names = hit.map(function (h) { return h.appId + (h.where ? '（' + h.where + '）' : ''); });
    let line = '读「' + (PC_RESOURCES[r] || r) + '」的还有：' + names.join('、');
    if (willBreak) line += '；撤掉之后它们下一次读就是被拒';
    else if (others.length === 0) line += '；只有它自己读';
    else line += '；恢复之后它们也一起回来';
    return { known: true, hit, line };
}

/* ---------------------------------------------------------------- 四、生效 */

/**
 * 生效时机与落盘分开报。
 *
 * @param {object} change `{ adj, saved }`
 *   - `adj`：`adjustableOf` 的结果（必须 `clickable` 才算一次改动）
 *   - `saved`：调用方落盘的结果（`true` / `false` / `null` 表示不知道）
 * @param {number} now
 */
export function effectOf(change, now) {
    const c = isPlain(change) ? change : {};
    const adj = isPlain(c.adj) ? c.adj : {};
    const at = numOr(now);
    const time = at === null ? 0 : Math.trunc(at);

    if (!adj.clickable) {
        return {
            face: 'blocked',
            persisted: false,
            at: time,
            line: PC_EFFECT.blocked
        };
    }
    if (adj.nextFace === adj.prevFace && adj.nextFace) {
        return { face: 'noChange', persisted: false, at: time, line: PC_EFFECT.noChange };
    }
    const saved = c.saved === true ? true : (c.saved === false ? false : null);
    let line = PC_EFFECT.immediate;
    if (saved === true) line += '；已落盘，重开还在';
    else if (saved === false) line += '；但没落盘，重开就回到原样';
    else line += '；落没落盘不知道（调用方没报）';
    return { face: 'immediate', persisted: saved, at: time, line };
}

/* ---------------------------------------------------------------- 五、回执 */

/**
 * 一次改动的回执：从什么变成什么、什么时候、落没落盘。
 *
 * `from === to` 时给 `noChange` 并且**不产出行**（点了但没变不许假装改过）。
 */
export function receiptOf(before, after, meta) {
    const b = str(before);
    const a = str(after);
    const m = isPlain(meta) ? meta : {};
    const at = numOr(m.at);
    if (!b || !a) {
        return { ok: false, face: 'invalid', row: null, line: '回执缺一头（改前或改后是空的），不落账' };
    }
    if (b === a) {
        return { ok: false, face: 'noChange', row: null, line: '改前改后一样（' + b + '），不落账' };
    }
    const row = {
        at: at === null ? 0 : Math.trunc(at),
        appId: str(m.appId),
        resource: str(m.resource),
        from: b,
        to: a,
        saved: m.saved === true
    };
    const parts = [];
    parts.push('「' + row.appId + '」的「' + (PC_RESOURCES[row.resource] || row.resource) + '」');
    parts.push('从「' + (PC_FACES[b] || b) + '」变成「' + (PC_FACES[a] || a) + '」');
    parts.push(row.saved ? '已落盘' : '没落盘（重开会回到原样）');
    return { ok: true, face: 'changed', row, line: parts.join('，') };
}

/* ---------------------------------------------------------------- 六、审计 */

/**
 * 改动审计：哪一格被改过几次、最后是什么、有没有来回抖。
 *
 * 三态：`unknown`（行不是数组）/ `never`（数组是空的）/ `ok`。
 * 「从来没改过」与「读不到记录」必须不同形 —— 前者是好事，后者是故障。
 */
export function auditOf(rows, opts) {
    const o = isPlain(opts) ? opts : {};
    const cap = numOr(o.cap);
    const max = cap !== null && cap > 0 ? Math.floor(cap) : PC_LIMITS.auditRows;

    if (!Array.isArray(rows)) {
        return {
            state: 'unknown',
            total: null,
            byCell: [],
            flapping: [],
            line: PC_AUDIT.unknown + '（改动记录不是一份列表）'
        };
    }
    const kept = rows.length > max ? rows.slice(rows.length - max) : rows.slice();
    if (kept.length === 0) {
        return {
            state: 'never',
            total: 0,
            byCell: [],
            flapping: [],
            line: PC_AUDIT.never + '（一条记录都没有：没人动过权限，不是读不到）'
        };
    }
    const map = new Map();
    let badRows = 0;
    for (let i = 0; i < kept.length; i += 1) {
        const r = isPlain(kept[i]) ? kept[i] : null;
        if (!r || !str(r.appId) || !str(r.resource)) { badRows += 1; continue; }
        const k = cellKey(r.appId, r.resource);
        if (!map.has(k)) {
            map.set(k, {
                appId: str(r.appId),
                resource: str(r.resource),
                changes: 0,
                firstAt: null,
                lastAt: null,
                lastFace: '',
                faces: []
            });
        }
        const e = map.get(k);
        e.changes += 1;
        const at = numOr(r.at);
        if (at !== null) {
            const t = Math.trunc(at);
            if (e.firstAt === null || t < e.firstAt) e.firstAt = t;
            if (e.lastAt === null || t > e.lastAt) e.lastAt = t;
        }
        e.lastFace = str(r.to);
        if (e.faces.indexOf(str(r.to)) === -1) e.faces.push(str(r.to));
    }
    const byCell = Array.from(map.values()).sort(function (x, y) {
        if (y.changes !== x.changes) return y.changes - x.changes;
        return cellKey(x.appId, x.resource) < cellKey(y.appId, y.resource) ? -1 : 1;
    });
    const flapping = byCell.filter(function (e) {
        return e.changes >= PC_LIMITS.flappingChanges && e.faces.length > 1;
    });
    const parts = [];
    parts.push('共 ' + String(kept.length) + ' 条改动，落在 ' + String(byCell.length) + ' 格上');
    if (flapping.length) {
        parts.push(String(flapping.length) + ' 格被来回改过（'
            + flapping.map(function (e) { return e.appId + ' 的 ' + (PC_RESOURCES[e.resource] || e.resource); }).join('、')
            + '），不是一次决定');
    }
    if (badRows) parts.push('其中 ' + String(badRows) + ' 条读不出是谁改的（已跳过，没编名字）');
    return {
        state: 'ok',
        total: kept.length,
        byCell,
        flapping,
        badRows,
        line: parts.join('；')
    };
}

/* ---------------------------------------------------------------- 自检 */

export function permissionCentreSelfCheck() {
    const bad = [];
    const ok = function (cond, msg) { if (!cond) bad.push(msg); };

    /* ---- A 工具 ---- */
    ok(hasResource('contacts') && !hasResource('root'), 'A1 资源名认表里有的，不认表外的');
    const rs = revokedSetOf([['a', 'contacts'], { appId: 'b', resource: 'album' }, 'oops']);
    ok(rs.set.size === 2 && rs.set.has('a|contacts') && rs.set.has('b|album'), 'A2 两种形状的撤销条目都能归一');
    ok(rs.bad.length === 1 && rs.bad[0] === 'bad-entry:2', 'A3 认不出的条目要逐条点名，不许静默丢');
    const m = new Map();
    m.set('x|wallet', true);
    ok(revokedSetOf(m).set.has('x|wallet'), 'A4 Map 形状也认');
    ok(revokedSetOf(null).set.size === 0, 'A5 没给撤销表就是空集（不是 undefined）');

    /* ---- B 汇总 ---- */
    const installed = [
        { id: 'wechat', name: '微信', permissions: ['contacts', 'messages'] },
        { id: 'mall', name: '商城', permissions: ['wallet'] },
        { id: 'notes', name: '便签', permissions: [] }
    ];
    const describe = {
        appCount: 3,
        apps: [
            { appId: 'wechat', declared: ['contacts', 'messages'], granted: ['contacts', 'messages'] },
            { appId: 'mall', declared: ['wallet'], granted: ['wallet'] },
            { appId: 'notes', declared: [], granted: [] }
        ]
    };
    const s0 = summaryOf({ installed, describe, revoked: [['wechat', 'contacts']] });
    ok(s0.state === 'ok', 'B1 三样都给齐应是 ok');
    ok(s0.appCount === 3, 'B2 装着三个 App 就报三个');
    ok(s0.declaringCount === 2, 'B3 只有一个不声明权限的 App，所以是 2 个要过权限');
    ok(s0.cells.length === 3 * 6, 'B4 每装一个 App 就铺六格（没声明的也在）');
    const cellContacts = s0.cells.filter(function (c) { return c.appId === 'wechat' && c.resource === 'contacts'; })[0];
    ok(cellContacts.face === 'revoked', 'B5 撤销过的那一格是 revoked');
    const cellNotes = s0.cells.filter(function (c) { return c.appId === 'notes' && c.resource === 'album'; })[0];
    ok(cellNotes.face === 'denied' && cellNotes.declared === false, 'B6 没声明的格子是 denied 且 declared 为 false');
    ok(s0.byResource.contacts.declared === 1 && s0.byResource.contacts.effective === 0, 'B7 按资源的账：声明 1 格、生效 0 格');
    ok(s0.byResource.album.declared === 0, 'B8 没人要的相册是 0 而不是缺席');
    ok(s0.line.indexOf('装着 3 个 App') === 0, 'B9 人读那行以件数开口');
    ok(s0.line.indexOf('差的 1 格是') !== -1, 'B10 撤销掉的格子要在人读那行点出来');

    const sUnknown = summaryOf({ installed: null, describe });
    ok(sUnknown.state === 'unknown', 'B11 少了安装表就是 unknown');
    ok(sUnknown.appCount === null, 'B12 unknown 时 appCount 是 null 而不是 0');
    ok(sUnknown.missing.indexOf('installed') !== -1, 'B13 unknown 要点名缺哪一份读数');
    ok(summaryOf(null).state === 'unknown', 'B14 什么都不给也不是 ok');
    const sEmpty = summaryOf({ installed: [], describe: { appCount: 0, apps: [] } });
    ok(sEmpty.state === 'empty', 'B15 空清单是 empty 不是 unknown');
    ok(sEmpty.line.indexOf('不是读不到') !== -1, 'B16 empty 必须说清「不是读不到」');

    const drift = summaryOf({
        installed: [{ id: 'a', permissions: ['album'] }],
        describe: { appCount: 1, apps: [{ appId: 'a', declared: [], granted: [] }] }
    });
    ok(drift.driftCount === 1, 'B17 安装表说有、声明表说没有，要算一处对不上');
    const orphan = summaryOf({
        installed: [{ id: 'a', permissions: [] }],
        describe: { appCount: 2, apps: [{ appId: 'a', declared: [] }, { appId: 'gone', declared: ['wallet'] }] }
    });
    ok(orphan.orphan.length === 1 && orphan.orphan[0].appId === 'gone', 'B18 装了又删掉的 App 声明还留着要点名');
    ok(orphan.line.indexOf('不在安装表里') !== -1, 'B19 孤儿 App 要在人读那行出现');

    /* ---- C 可调性 ---- */
    const adjG = adjustableOf('wechat', 'messages', { summary: s0 });
    ok(adjG.face === 'revoke' && adjG.nextFace === 'revoked' && adjG.clickable, 'C1 已授权的一格可以撤');
    const adjR = adjustableOf('wechat', 'contacts', { summary: s0 });
    ok(adjR.face === 'restore' && adjR.nextFace === 'granted' && adjR.clickable, 'C2 撤销过的一格可以恢复');
    const adjN = adjustableOf('notes', 'album', { summary: s0 });
    ok(adjN.face === 'notDeclared' && adjN.clickable === false, 'C3 没声明的格子不许点');
    ok(adjN.line.indexOf('只能先让它声明') !== -1, 'C4 没声明的格子要说清该做什么');
    const adjI = adjustableOf('wechat', 'root', { summary: s0 });
    ok(adjI.face === 'invalid', 'C5 资源名不存在是 invalid');
    const adjU = adjustableOf('ghost', 'album', { summary: s0 });
    ok(adjU.face === 'unknownApp', 'C6 App 不在安装表里是 unknownApp');
    ok(adjU.line.indexOf('不是「没有权限」') !== -1, 'C7 不存在的 App 要说清不是没有权限');
    const adjNo = adjustableOf('wechat', 'album', { summary: summaryOf(null) });
    ok(adjNo.face === 'unknown' && adjNo.clickable === false, 'C8 读不到现状就不给点');

    /* ---- D 影响面 ---- */
    const consumers = [
        { appId: 'wechat', resource: 'messages', where: '聊天页的好友列表' },
        { appId: 'search', resource: 'messages', where: '全局搜索' },
        { appId: 'wechat', resource: 'contacts', where: '发起聊天' }
    ];
    const imp = impactOf(adjustableOf('wechat', 'messages', { summary: s0 }), consumers);
    ok(imp.known === true && imp.hit.length === 2, 'D1 读消息的两个地方都列出来');
    ok(imp.line.indexOf('下一次读就是被拒') !== -1, 'D2 撤销要说清后果');
    const impSelf = impactOf(adjustableOf('wechat', 'contacts', { summary: s0 }), consumers);
    ok(impSelf.hit.length === 1 && impSelf.hit[0].isSelf === true, 'D3 只有自己读的格子要标出来');
    ok(impSelf.line.indexOf('只有它自己读') !== -1, 'D4 只有自己读时要说清');
    const impNone = impactOf(adjustableOf('mall', 'wallet', { summary: s0 }), consumers);
    ok(impNone.known === true && impNone.hit.length === 0, 'D5 没人读就是空列表');
    const impUnknown = impactOf(adjustableOf('mall', 'wallet', { summary: s0 }), null);
    ok(impUnknown.known === false, 'D6 没给登记表就是 known:false');
    ok(impUnknown.line.indexOf('不等于没人读') !== -1, 'D7 没给登记表不许说成没人读');

    /* ---- E 生效 ---- */
    const eff = effectOf({ adj: adjG, saved: true }, 1700000000000);
    ok(eff.face === 'immediate' && eff.persisted === true, 'E1 可点的改动是当场生效且已落盘');
    ok(eff.line.indexOf('重开还在') !== -1, 'E2 落盘了要说重开还在');
    const effNo = effectOf({ adj: adjG, saved: false }, 1);
    ok(effNo.persisted === false && effNo.line.indexOf('重开就回到原样') !== -1, 'E3 没落盘要说清楚');
    const effDunno = effectOf({ adj: adjG }, 1);
    ok(effDunno.persisted === null, 'E4 调用方没报落盘就是 null 而不是 false');
    const effBlocked = effectOf({ adj: adjN, saved: true }, 1);
    ok(effBlocked.face === 'blocked', 'E5 不可点的格子没有生效可言');

    /* ---- F 回执 ---- */
    const rc = receiptOf('granted', 'revoked', { at: 100, appId: 'wechat', resource: 'messages', saved: true });
    ok(rc.ok === true && rc.face === 'changed' && rc.row.from === 'granted' && rc.row.to === 'revoked', 'F1 回执记下改前改后');
    ok(rc.line.indexOf('从「已授权」变成「用户已撤销」') !== -1, 'F2 回执用人话说变化');
    const rcSame = receiptOf('revoked', 'revoked', { at: 1, appId: 'a', resource: 'album' });
    ok(rcSame.ok === false && rcSame.row === null && rcSame.face === 'noChange', 'F3 没变就不落账');
    ok(receiptOf('granted', '', {}).face === 'invalid', 'F4 缺一头是 invalid');

    /* ---- G 审计 ---- */
    const auditUnknown = auditOf(null);
    ok(auditUnknown.state === 'unknown' && auditUnknown.total === null, 'G1 读不到记录是 unknown');
    const auditNever = auditOf([]);
    ok(auditNever.state === 'never' && auditNever.total === 0, 'G2 一条没有是 never 不是 unknown');
    ok(auditNever.line.indexOf('不是读不到') !== -1, 'G3 never 要说清不是读不到');
    const auditOk = auditOf([
        { at: 1, appId: 'wechat', resource: 'messages', from: 'granted', to: 'revoked', saved: true },
        { at: 2, appId: 'wechat', resource: 'messages', from: 'revoked', to: 'granted', saved: true },
        { at: 3, appId: 'wechat', resource: 'messages', from: 'granted', to: 'revoked', saved: true },
        { at: 4, appId: 'mall', resource: 'wallet', from: 'granted', to: 'revoked', saved: false }
    ]);
    ok(auditOk.state === 'ok' && auditOk.total === 4, 'G4 四条记录都算进去');
    ok(auditOk.byCell.length === 2, 'G5 落在两格上');
    ok(auditOk.byCell[0].appId === 'wechat' && auditOk.byCell[0].changes === 3, 'G6 改得多的排前面');
    ok(auditOk.flapping.length === 1, 'G7 同一格改三次且来回抖要点名');
    ok(auditOk.line.indexOf('来回改过') !== -1, 'G8 抖动的格子要在人读那行出现');
    const auditBad = auditOf([{ at: 1 }, { appId: 'a', resource: 'album', at: 2, from: 'granted', to: 'revoked' }]);
    ok(auditBad.badRows === 1, 'G9 读不出是谁改的那条要计数');
    ok(auditBad.line.indexOf('没编名字') !== -1, 'G10 跳过坏行要说清没编名字');
    const auditCap = auditOf(new Array(300).fill(0).map(function (_, i) {
        return { at: i, appId: 'a', resource: 'album', from: 'granted', to: 'revoked' };
    }), { cap: 5 });
    ok(auditCap.total === 5, 'G11 回看上限生效（只算最后五条）');

    return {
        ok: bad.length === 0,
        bad,
        sample: 'apps=' + String(s0.appCount) + ' cells=' + String(s0.cells.length)
            + ' drift=' + String(drift.driftCount) + ' flapping=' + String(auditOk.flapping.length)
    };
}

export default {
    PC_RESOURCES,
    PC_FACES,
    PC_ADJUST,
    PC_EFFECT,
    PC_AUDIT,
    PC_LIMITS,
    revokedSetOf,
    summaryOf,
    adjustableOf,
    impactOf,
    effectOf,
    receiptOf,
    auditOf,
    permissionCentreSelfCheck
};
