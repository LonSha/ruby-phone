/* ============================================================
 * config/battery-perf-panel.js — 电池与性能面板的唯一口径（P3-17）
 * ------------------------------------------------------------
 * 【治的欠债（先取证，再动手）】
 *   计划 P3-17「电池与性能面板（真读数；无读数说明不编造）」。
 *   修前实测：
 *     · 电量**有**真源：宿主 `VirtualPhone.deviceFace().battery` 走中枢实例
 *       （config/device-face-bridge.js 的 batteryFaceOf 已把「缺失 / 读失败 / 真 0%」
 *       三种情形分开，状态栏早就用它）；但**没有任何面板**把这份读数给玩家看 ——
 *       玩家能看到的只有状态栏那一个格子；
 *     · 性能**有**真源：config/perf-sampler.js 的 `readings()`（有界 60 条 longtask，
 *       `supported / probed / armed / count / maxMs` 都在），挂载点是
 *       `window.VirtualPhone.motion.perf()`；同样**没有面板**；
 *     · 于是「电池与性能」这一面在玩家侧是空的：想看一眼只能开控制台。
 *
 * 【本模块是什么 / 不是什么】
 *   ✅ 是**装配层**：把两个真源读数装配成面板行，并保证「没有数」的那一行
 *      一定带着**说得出名字的原因**（absent / unprobed / unsupported / count-missing）。
 *   ❌ 不自己量电量、不自己量性能：电量口径仍归 batteryFaceOf（这里直接调它，
 *      不重算一遍 —— 同一读数两份实现是本仓反复治过的形态）；性能读数仍归 perf-sampler。
 *
 * 【「不编造」在这里的具体含义（三条，都是可断言的）】
 *   ① 缺读数 ⇒ 该行 `ok:false` + `why`，**绝不**填一个看着合理的值（85% / 0 条）；
 *   ② `supported:false`（宿主没有 longtask 观察器）与 `count:0`（支持且订阅了、就是没出现）
 *      是两种读数，文案必须分开 —— 前者不是「很流畅」，后者才是真 0；
 *   ③ 某行既没有读数、又没给原因 ⇒ 进 `missing` 并让 `ok:false`：
 *      「什么都没说」比「说读不到」更糟，那正是编造的前兆。
 * ============================================================ */
import { batteryFaceOf } from './device-face-bridge.js';

/**
 * 装配面板行。
 * @param {{battery?:*, perf?:*}} [input]
 *   `battery` 是 deviceFace().battery 的**原始读数**（readOne 的产物）；
 *   `perf` 是 perf-sampler 的 `readings()`（或 null）。
 * @returns {Array<{key:string,label:string,ok:boolean,value:string,why:string,detail:object}>}
 */
export function batteryPerfRows(input) {
    const i = (input && typeof input === 'object') ? input : {};
    const rows = [];

    /* 电量：口径直接借 batteryFaceOf（唯一实现），这里只做「能不能给玩家看」的装配。 */
    const b = batteryFaceOf(i.battery);
    const bOk = b && b.state === 'ok';
    rows.push({
        key: 'battery',
        label: '电量',
        ok: bOk === true,
        value: bOk ? String(b.line || '') : '',
        why: bOk ? '' : String((b && (b.why || b.state)) || 'no-face'),
        detail: {
            level: bOk ? b.level : null,
            charging: bOk ? b.charging === true : null,
            throttling: bOk ? b.throttling === true : null,
            stale: bOk ? b.stale === true : null
        }
    });

    /* 性能：perf-sampler 的四态（没装 / 没探过 / 不支持 / 支持）。 */
    const p = (i.perf && typeof i.perf === 'object') ? i.perf : null;
    const perfRow = (why, value, detail) => rows.push({
        key: 'perf', label: '长任务采样', ok: why === '', value: value, why: why, detail: detail || {}
    });
    if (!p) {
        perfRow('perf-absent', '', {});
    } else if (p.probed !== true) {
        /* 还没探过：这不是「不支持」，也不是「0 条」。 */
        perfRow('perf-unprobed', '', { armed: p.armed === true });
    } else if (p.supported !== true) {
        perfRow('perf-unsupported', '', { reason: String(p.reason || '') });
    } else {
        const count = (typeof p.count === 'number' && Number.isFinite(p.count)) ? p.count : null;
        const limit = (typeof p.limit === 'number' && Number.isFinite(p.limit)) ? p.limit : null;
        const maxMs = (typeof p.maxMs === 'number' && Number.isFinite(p.maxMs)) ? p.maxMs : null;
        if (count === null) {
            perfRow('perf-count-missing', '', { armed: p.armed === true });
        } else if (count === 0) {
            /* 支持 + 订阅了 + 就是没出现长任务：这是**真 0**，可以直说。 */
            perfRow('', '长任务 0 条（已订阅，未出现 >50ms 的卡顿）',
                { count: 0, limit: limit, maxMs: null, armed: p.armed === true });
        } else {
            perfRow('', '长任务 ' + count + ' 条 / 最长 ' + (maxMs === null ? '测不出' : Math.round(maxMs) + 'ms')
                + (limit === null ? '' : '（样本上界 ' + limit + '）'),
                { count: count, limit: limit, maxMs: maxMs, armed: p.armed === true, dropped: p.dropped });
        }
    }
    return rows;
}

/**
 * 整块面板读数。
 * @param {{battery?:*, perf?:*}} [input]
 */
export function batteryPerfPanel(input) {
    const rows = batteryPerfRows(input);
    const missing = rows.filter((r) => r.ok !== true && !r.why).map((r) => r.key);
    const readable = rows.filter((r) => r.ok === true).length;
    const parts = ['电池与性能：' + readable + ' / ' + rows.length + ' 项有真读数'];
    const unread = rows.filter((r) => r.ok !== true && r.why);
    if (unread.length) parts.push(unread.map((r) => r.label + ' 读不到（' + r.why + '）').join('、'));
    if (missing.length) parts.push('★ ' + missing.join('、') + ' 既没读数也没说原因（编造的前兆）');
    return {
        kind: 'battery-perf-panel',
        ok: rows.length > 0 && missing.length === 0,
        rows: rows, readable: readable, missing: missing,
        note: parts.join(' · '),
        writesNothing: true
    };
}

/** 一行读数（卡片副标题 / 日志共用同一实现）。 */
export function batteryPerfLine(panel) {
    const p = (panel && typeof panel === 'object') ? panel : null;
    if (!p) return '电池与性能：无读数（宿主未装读数口）';
    return String(p.note || '电池与性能：无读数');
}