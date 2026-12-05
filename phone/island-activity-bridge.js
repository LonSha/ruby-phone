/* ========================================================
 *  island-activity-bridge.js — 灵动岛三型的真源接线（P3-5）
 * --------------------------------------------------------
 *  【为什么单开一个桥】
 *  判据（config/island-activities.js）只回答「这一型该不该显示、显示什么」，
 *  它不该知道 storage 在哪、音乐数据挂在哪。而壳（phone-shell.js）已经 2000 行，
 *  再往里塞三个取数口只会让下一次改壳更难。所以取数与同步都放这里：
 *    · 取数：来电读 storage 的 call_scene_state_v1；进度读音乐 App 的收听快照；
 *      计时用**来电开始时间**正计时（这是仓里唯一有真开始时间戳的持续活动）。
 *    · 同步：syncIslandActivities(island, host) 是幂等的 —— 每调一次，
 *      该有的型开着、没了的型**真回收**（清定时器句柄），不重复开句柄。
 *
 *  【口径（P3-5 验收的「退出时真回收句柄」）】
 *   · 每个 payload 都带 read()：岛每秒 tick 一次重新取数；
 *     取不到（通话结束 / 音乐停了 / 源被清）就 stopActivity，句柄当轮清掉；
 *   · 源缺席时**不**启动该型 —— 不显示「0:00」「0%」这种看起来像读数的空壳；
 *   · 本模块不写任何东西（所有返回都带 writesNothing）。
 *
 *  【诚实边界】
 *   · 只认这三条真源；仓里没有落盘的秒表/定时器状态，故计时型的真源就是通话计时，
 *     不另造一个假计时器来「让功能看起来完整」；
 *   · 进度只认「有百分比」的情况（current/total 或 percent），只有文字时判 absent；
 *   · 读源抛错按缺席处理（不猜、不回落成 0）。
 * ======================================================== */

import { ISLAND_KINDS, islandActivitiesFace } from '../config/island-activities.js';

/** 来电 App 的落盘键（apps/call/call-app.js 的 STATE_KEY，同一支真源）。 */
export const CALL_STATE_KEY = 'call_scene_state_v1';

function isPlainObject(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** 来电：有 active 且带对象名才算有来电；名字为空当作没有（不画空来电）。 */
function callPayload(host) {
    const storage = host ? host.storage : null;
    if (!storage || typeof storage.get !== 'function') return null;
    const raw = storage.get(CALL_STATE_KEY);
    if (!isPlainObject(raw)) return null;
    const active = raw.active;
    if (!isPlainObject(active) || typeof active.callId !== 'string' || !active.callId) return null;
    const peer = String(active.callerName || active.callerId || '').trim();
    if (!peer) return null;
    const at = Number(active.at);
    return { callerName: peer, phase: 'active', sinceMs: Number.isFinite(at) ? at : 0 };
}

/** 通话计时：开始时间戳来自同一份来电状态；没有开始时间就不显示计时。 */
function timerPayload(host) {
    const call = callPayload(host);
    if (!call || !call.sinceMs) return null;
    return { startedAt: call.sinceMs, label: '通话' };
}

/** 进度：音乐收听快照。只有 duration 可信时才算得出百分比。 */
function progressPayload(host) {
    const app = host ? host.musicApp : null;
    const data = app ? app.musicData : null;
    if (!data || typeof data.getListeningSnapshot !== 'function') return null;
    const snap = data.getListeningSnapshot();
    if (!isPlainObject(snap) || snap.isPlaying !== true) return null;
    const label = String(snap.songName || '').trim();
    const current = Number(snap.currentTime);
    const total = Number(snap.duration);
    if (!Number.isFinite(total) || total <= 0) {
        /* 有歌在放但没有时长：只给文字，判据会按 no-percent 判 absent。 */
        return { label, current: 0, total: 0 };
    }
    return { label, current: Number.isFinite(current) ? current : 0, total };
}

/**
 * 取三型真源。任一源抛错按缺席处理，并把原因记进 notes（不静默吞掉）。
 * @param {Object} host window.VirtualPhone（或测试假宿主）
 */
export function readIslandSources(host) {
    const h = isPlainObject(host) ? host : null;
    const notes = [];
    const take = (name, fn) => {
        try {
            const payload = fn(h);
            return (payload && typeof payload === 'object') ? payload : null;
        } catch (e) {
            notes.push(name + ' 读取抛错：' + String(e && e.message ? e.message : e));
            return null;
        }
    };
    const call = take('来电', callPayload);
    const timer = take('计时', timerPayload);
    const progress = take('进度', progressPayload);
    /* 每个 payload 挂一个 read()：岛 tick 时用它重取，取不到就当源没了并回收句柄。 */
    const withRead = (payload, fn) => (payload ? Object.assign({}, payload, { read: () => fn(h) }) : null);
    return {
        call: withRead(call, callPayload),
        timer: withRead(timer, timerPayload),
        progress: withRead(progress, progressPayload),
        notes
    };
}

/**
 * 把三型真源同步到岛上（幂等）。
 * @param {Object} island DynamicIsland 实例（可缺，缺了就什么都不做）
 * @param {Object} host window.VirtualPhone
 */
export function syncIslandActivities(island, host) {
    const sources = readIslandSources(host);
    const can = island && typeof island.startActivity === 'function' && typeof island.stopActivity === 'function';
    const started = [];
    const kept = [];
    const stopped = [];
    const faces = {};
    for (const kind of ISLAND_KINDS) {
        const payload = sources[kind];
        const active = can && typeof island.activeKinds === 'function'
            ? island.activeKinds().includes(kind)
            : false;
        if (!payload) {
            /* 源没了：该型必须真回收（清句柄），不许留在岛上当残影。 */
            if (active) { island.stopActivity(kind, 'source-gone'); stopped.push(kind); }
            continue;
        }
        if (!can) continue;
        const face = island.startActivity(kind, payload);
        faces[kind] = face;
        if (face && face.ok) {
            if (active) kept.push(kind);
            else started.push(kind);
        } else if (active) {
            stopped.push(kind);
        }
    }
    const report = islandActivitiesFace(faces);
    return {
        started, kept, stopped, notes: sources.notes, face: report,
        note: report.note, writesNothing: true
    };
}