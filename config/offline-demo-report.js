/* ============================================================
 * config/offline-demo-report.js — 「这台机现在是不是在演示」的读数 [P4-17]
 * ------------------------------------------------------------
 * 【真洞（修前实测）】
 *   config/host-adapter.js（R24-X5 · 离线演示）把该做的都做了：三件套契约、
 *   内存宿主、固定演示种子（8 联系人 / 30 消息 / 20 图）、入口标记 parseBootFlags、
 *   离线会话 createOfflineSession，自检 hostAdapterSelfCheck 也全绿。
 *   但**产品端零接线**：全仓 grep parseBootFlags / createOfflineSession / createMemoryHost
 *   / buildDemoSeed，命中只有它自己的文件与 index.js 里那一行 hostAdapterSelfCheck 注册。
 *   ⇒ 打开 ?offline=1 什么都不会发生；屏幕上没有任何一处回答
 *     「我看到的这些是不是演示数据」「演示有没有碰我的存档」。
 *     文件头写着「?offline=1 时用它替换宿主」—— 一句没人执行的话，比没写更坏。
 *
 * 【本模块只回答三件事】
 *   ① 现在是不是演示模式（标记认了没有）；
 *   ② 演示会话到底建起来没有（**没建起来要明说没接管**，不许画成「演示成功」）；
 *   ③ 演示数据是不是标准那份（种子的三格对不对得上），以及真存档键面的增减读数。
 *
 * 【五态必须互不同形】
 *   `not-demo`（没有标记，这台机是正常模式）
 *   `demo-unbound`（标记在，但会话没建起来 —— 没接管，不是演示成功）
 *   `demo-drift`（会话在，但种子三格与标准那份不符 —— 演示数据被人改过 / 少灌了一格）
 *   `demo-unknown`（会话在，但**真存档键面读不到** ⇒ 不敢说「没碰你的存档」）
 *   `demo-live`（会话在、种子对、键面读得到 —— 真读数）
 *
 * 【为什么没有「泄漏」这一态】
 *   本版**没有替换整机存储层**（那是启动路径上的大改），演示数据活在内存宿主里，
 *   而真存档在此期间**照常可写**（剧情、设置、日志都还在往它上面写）。
 *   所以「真存档多了几个键」是正常现象，不是违例 —— 把它判成 leak 会天天误报。
 *   本模块如实给的是**读数**：进演示那一刻的键数、现在键数、增减了哪些键。
 *   这就是「不把估算当结论」的同一条纪律。
 *
 * 【纪律】不读时钟、不碰 DOM、不读写存储、不发网络；种子数量取 host-adapter 的 DEMO_SEED
 *   一份真源，不在本模块再抄一组 8 / 30 / 20。
 * ============================================================ */
import { numOrNull } from './num-gate.js';
import { DEMO_SEED } from './host-adapter.js';

/** 五态闭集。 */
export const DEMO_STATES = Object.freeze({
    NOT_DEMO: 'not-demo',
    UNBOUND: 'demo-unbound',
    DRIFT: 'demo-drift',
    UNKNOWN: 'demo-unknown',
    LIVE: 'demo-live',
});

/** 展示上限：增减键最多列这么多（再多也只影响显示）。 */
export const DEMO_LIMITS = Object.freeze({ keysListed: 4 });

function listOf(v) {
    return Array.isArray(v) ? v.map(function (k) { return String(k); }) : [];
}

function diffOf(before, now) {
    const b = listOf(before);
    const n = listOf(now);
    const added = [];
    for (let i = 0; i < n.length; i += 1) if (b.indexOf(n[i]) < 0) added.push(n[i]);
    const removed = [];
    for (let i = 0; i < b.length; i += 1) if (n.indexOf(b[i]) < 0) removed.push(b[i]);
    return { added: added, removed: removed };
}

/**
 * 出一份离线演示读数。
 * @param {{flags?:object, demo?:object, realKeys?:object}} input
 *   flags     parseBootFlags 的结果（{offline:boolean}）
 *   demo      index.js 挂在 VirtualPhone._offlineDemo 上的那一格（没有就传 null）
 *   realKeys  当前真存档键面（{readable, chat[], global[], why}）
 * @returns {{state:string, line:string, entry:string, seed:object, expect:object,
 *            memKeys:number|null, stats:object|null, real:object, delta:object, why:string}}
 */
export function offlineDemoReport(input) {
    const i = (input && typeof input === 'object') ? input : {};
    const flags = (i.flags && typeof i.flags === 'object') ? i.flags : {};
    const demo = (i.demo && typeof i.demo === 'object') ? i.demo : null;
    const keys = (i.realKeys && typeof i.realKeys === 'object') ? i.realKeys : null;
    const expect = { contacts: DEMO_SEED.contacts, messages: DEMO_SEED.messages, photos: DEMO_SEED.photos };
    const out = {
        state: DEMO_STATES.NOT_DEMO, line: '',
        entry: demo && demo.entry ? String(demo.entry) : '?offline=1',
        seed: { contacts: null, messages: null, photos: null },
        expect: expect,
        memKeys: null, stats: null,
        real: { readable: false, chat: 0, global: 0, total: 0, why: '' },
        delta: { added: [], removed: [], addedTotal: 0, removedTotal: 0 },
        why: '',
    };

    const realNow = {
        readable: !!(keys && keys.readable === true),
        chat: listOf(keys && keys.chat),
        global: listOf(keys && keys.global),
        why: String((keys && keys.why) || ''),
    };
    out.real = {
        readable: realNow.readable,
        chat: realNow.chat.length, global: realNow.global.length,
        total: realNow.chat.length + realNow.global.length,
        why: realNow.why,
    };

    if (flags.offline !== true) {
        out.state = DEMO_STATES.NOT_DEMO;
        out.why = 'no-flag';
        out.line = '正常模式：没有演示标记（地址后面加 ?offline=1 才会进离线演示）；'
            + (realNow.readable
                ? ('当前真存档 ' + String(out.real.total) + ' 键（会话面 ' + String(out.real.chat) + ' / 全局面 ' + String(out.real.global) + '）')
                : '当前真存档键面读不到（读不出 ≠ 没有数据）');
        return out;
    }

    if (!demo || demo.ok !== true) {
        out.state = DEMO_STATES.UNBOUND;
        out.why = demo && demo.why ? String(demo.why) : 'demo-session-absent';
        out.line = '标记在了但这台机**没有接管成演示**（' + out.why + '）—— 这是「没建起来」，不是「演示成功」；屏幕上看到的仍是正常模式的数据';
        return out;
    }

    const counts = (demo.counts && typeof demo.counts === 'object') ? demo.counts : {};
    /* 取值走全仓唯一的数值门：缺一格就如实是 null（不 Number(x) || 0 —— 那会把「没灌这一格」读成 0，
     *   而 0 是个有效读数，两者处置相反）。 */
    out.seed = {
        contacts: numOrNull(counts.contacts),
        messages: numOrNull(counts.messages),
        photos: numOrNull(counts.photos),
    };
    out.stats = (demo.stats && typeof demo.stats === 'object') ? demo.stats : null;
    out.memKeys = (out.stats && numOrNull(out.stats.keys) !== null) ? numOrNull(out.stats.keys) : null;

    const bad = [];
    const say = function (v) { return v === null ? '（没读到）' : String(v); };
    if (out.seed.contacts !== expect.contacts) bad.push('联系人 ' + say(out.seed.contacts) + ' ≠ 标准 ' + String(expect.contacts));
    if (out.seed.messages !== expect.messages) bad.push('消息 ' + say(out.seed.messages) + ' ≠ 标准 ' + String(expect.messages));
    if (out.seed.photos !== expect.photos) bad.push('照片 ' + say(out.seed.photos) + ' ≠ 标准 ' + String(expect.photos));
    if (bad.length) {
        out.state = DEMO_STATES.DRIFT;
        out.why = bad[0];
        out.line = '演示会话在，但演示数据不是标准那份（' + bad.join('；') + '）—— 看到的不是可复跑的那份种子';
        return out;
    }

    if (!realNow.readable) {
        out.state = DEMO_STATES.UNKNOWN;
        out.why = realNow.why || 'real-keys-unreadable';
        out.line = '演示会话在（种子 ' + String(expect.contacts) + ' / ' + String(expect.messages) + ' / ' + String(expect.photos) + ' 齐）；'
            + '但**真存档键面读不到**（' + out.why + '）⇒ 不敢说「没碰你的存档」';
        return out;
    }

    const before = (demo.realKeysBefore && typeof demo.realKeysBefore === 'object') ? demo.realKeysBefore : {};
    const dChat = diffOf(before.chat, realNow.chat);
    const dGlobal = diffOf(before.global, realNow.global);
    out.delta = {
        added: dChat.added.concat(dGlobal.added).slice(0, DEMO_LIMITS.keysListed),
        removed: dChat.removed.concat(dGlobal.removed).slice(0, DEMO_LIMITS.keysListed),
        addedTotal: dChat.added.length + dGlobal.added.length,
        removedTotal: dChat.removed.length + dGlobal.removed.length,
    };
    out.state = DEMO_STATES.LIVE;
    out.why = 'ok';
    out.line = '离线演示在跑（' + out.entry + '）：演示数据 ' + String(out.seed.contacts) + ' 联系人 / '
        + String(out.seed.messages) + ' 消息 / ' + String(out.seed.photos) + ' 照片，全部在内存宿主里（'
        + (out.memKeys === null ? '内存键数读不到' : (String(out.memKeys) + ' 键')) + '），不入存档；'
        + '真存档 ' + String(out.real.total) + ' 键（进入演示那一刻是 '
        + String(listOf(before.chat).length + listOf(before.global).length) + ' 键，之后增 '
        + String(out.delta.addedTotal) + ' / 减 ' + String(out.delta.removedTotal)
        + ' —— 本版没替换整机存储层，真存档照常可写，这是读数不是违例）';
    return out;
}

/** 一行总述（状态机不认识的一律如实点名，不静默吃掉）。 */
export function offlineDemoLine(r) {
    const o = (r && typeof r === 'object') ? r : {};
    const st = String(o.state || '');
    if (st === DEMO_STATES.NOT_DEMO) return String(o.line || '');
    if (st === DEMO_STATES.UNBOUND) return String(o.line || '');
    if (st === DEMO_STATES.DRIFT) return String(o.line || '');
    if (st === DEMO_STATES.UNKNOWN) return String(o.line || '');
    if (st === DEMO_STATES.LIVE) return String(o.line || '');
    return '离线演示读数出现了未登记的状态：' + (st || '(空)');
}