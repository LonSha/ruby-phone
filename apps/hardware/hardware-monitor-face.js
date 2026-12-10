/* ============================================================
 * apps/hardware/hardware-monitor-face.js — R28-BO7「硬件监控可玩面」纯状态面
 * ------------------------------------------------------------
 * 【治的欠债】hardware 目录 1207 行里有信号格、电池动力学、热力学、物理残损，
 *   但**没有一份可读的监控账**：现在读数是多少、有没有过线、什么时候过的线、
 *   最近一小时的走向、传感器偏了多少、比出厂基线退化了多少 —— 全空白。
 *
 * 【六件事】传感器读数 / 阈值 / 过线告警 / 历史 / 校准 / 退化。纯函数：
 *   吃旧状态回新状态 + 可读回执，不碰 DOM、不写 storage、不取墙钟（时间由调用方给）。
 *
 * 【六条纪律】
 *   1. 读不到就是 unknown，不许当成 0：缺读数的传感器一律「读不到」，不参与过线判定。
 *   2. 阈值分 warn / fail 两档，方向由传感器本身定死（电量跌破是 below、温度冲高是 above），
 *      调用方不能靠传参把方向翻过来；两档顺序不合理就整条拒收。
 *   3. 过线只报「这一次跨过去了」，用相邻两笔历史算，同一档位不重复报；
 *      从 fail 退回 warn 也要报出来，否则用户只看到红过一次、不知道已经缓下来。
 *   4. 历史有上限且明说被截断；趋势只说 up / down / flat / unknown，不拿两笔读数装结论。
 *   5. 校准是一个有界偏移（±10），没有读数时不许校准；偏移只改读数不改原始采样。
 *   6. 退化必须对着基线（或最早一笔历史）算，没基线就 unknown，绝不用「当前读数」冒充基线。
 * ============================================================ */
'use strict';
import { numOrNull } from '../../config/num-gate.js';

export const HARDWARE_MONITOR_VERSION = 1;
/** 传感器闭集：电量 / 温度 / 信号 / 存储。 */
export const SENSOR_KINDS = Object.freeze(['battery', 'temperature', 'signal', 'storage']);
/** 单项结论闭集。 */
export const LEVELS = Object.freeze(['pass', 'warn', 'fail', 'unknown']);
/** 单位（用户可见文案里必须带）。 */
export const SENSOR_UNITS = Object.freeze({ battery: '%', temperature: 'C', signal: '格', storage: '%' });
/** 中文名。 */
export const SENSOR_LABELS = Object.freeze({ battery: '电量', temperature: '温度', signal: '信号', storage: '存储' });
/** 方向：电量与存储跌破、信号掉格、温度冲高。调用方不许改。 */
export const SENSOR_DIRECTION = Object.freeze({
    battery: 'below',
    temperature: 'above',
    signal: 'below',
    storage: 'below'
});
/** 默认阈值（与 hardware-core 的 15% 低电、42 度降频同口径，另加更严的一档）。 */
export const DEFAULT_THRESHOLDS = Object.freeze({
    battery: Object.freeze({ warn: 20, fail: 10 }),
    temperature: Object.freeze({ warn: 40, fail: 45 }),
    signal: Object.freeze({ warn: 2, fail: 1 }),
    storage: Object.freeze({ warn: 15, fail: 5 })
});
/** 校准偏移上限：再大的偏移就不是校准，是不读数。 */
export const CALIBRATION_LIMIT = 10;
/** 历史容量：一小时一分钟一笔。 */
export const HISTORY_CAP = 60;
/** 退化判定的最小差距：小于这个数只能说「稳定」，不叫退化。 */
export const DEGRADE_MIN = Object.freeze({ battery: 5, temperature: 3, signal: 1, storage: 5 });
const LEVEL_SEVERITY = Object.freeze({ pass: 0, warn: 1, fail: 2, unknown: -1 });

function str(v) { return String(v == null ? '' : v).trim(); }
function isKind(v) { return SENSOR_KINDS.indexOf(str(v)) >= 0; }
function round1(v) { return Math.round(v * 10) / 10; }

/** 一笔读数：kind 必须认识，value 可以读不到（null），但时间要留。 */
function normalizeReading(raw) {
    const o = (raw && typeof raw === 'object') ? raw : null;
    if (!o) return null;
    const kind = str(o.kind);
    if (!isKind(kind)) return null;
    return { kind, value: numOrNull(o.value), at: numOrNull(o.at) };
}

export function createMonitorState(spec) {
    const o = (spec && typeof spec === 'object') ? spec : {};
    const thresholds = {};
    for (const kind of SENSOR_KINDS) {
        const given = (o.thresholds && typeof o.thresholds === 'object') ? o.thresholds[kind] : null;
        const warn = numOrNull(given && given.warn);
        const fail = numOrNull(given && given.fail);
        thresholds[kind] = {
            warn: warn == null ? DEFAULT_THRESHOLDS[kind].warn : warn,
            fail: fail == null ? DEFAULT_THRESHOLDS[kind].fail : fail
        };
    }
    const readings = {};
    /* 两形状都认：构造时传数组（[{kind, value}]），归一化时传映射（{battery:{...}}）——
     *   只认数组会让「已经建好的状态再归一化」把读数整批丢掉，这是读数面最典型的静默错读。 */
    if (Array.isArray(o.readings)) {
        for (const raw of o.readings) {
            const r = normalizeReading(raw);
            if (r) readings[r.kind] = r;
        }
    } else if (o.readings && typeof o.readings === 'object') {
        for (const kind of SENSOR_KINDS) {
            const given = o.readings[kind];
            if (!given || typeof given !== 'object') continue;
            const r = normalizeReading(Object.assign({}, given, { kind }));
            if (r) readings[r.kind] = r;
        }
    }
    const baseline = {};
    const b = (o.baseline && typeof o.baseline === 'object') ? o.baseline : {};
    for (const kind of SENSOR_KINDS) {
        const v = numOrNull(b[kind]);
        if (v != null) baseline[kind] = v;
    }
    const calibration = {};
    const cal = (o.calibration && typeof o.calibration === 'object') ? o.calibration : {};
    for (const kind of SENSOR_KINDS) {
        const v = numOrNull(cal[kind]);
        if (v != null && Math.abs(v) <= CALIBRATION_LIMIT) calibration[kind] = v;
    }
    return {
        version: HARDWARE_MONITOR_VERSION,
        readings,
        thresholds,
        baseline,
        calibration,
        history: []
    };
}

export function normalizeMonitorState(raw) {
    const o = (raw && typeof raw === 'object') ? raw : {};
    const base = createMonitorState(o);
    base.history = (Array.isArray(o.history) ? o.history : []).map((h) => {
        const row = (h && typeof h === 'object') ? h : null;
        if (!row) return null;
        const vals = {};
        const src = (row.values && typeof row.values === 'object') ? row.values : {};
        for (const kind of SENSOR_KINDS) {
            const v = numOrNull(src[kind]);
            if (v != null) vals[kind] = v;
        }
        return { at: numOrNull(row.at), values: vals };
    }).filter((row) => row && Object.keys(row.values).length > 0)
        .slice(-HISTORY_CAP);
    return base;
}

/** 校准后的读数（原始值 + 有界偏移）。 */
function calibratedOf(state, kind) {
    const r = state.readings[kind];
    if (!r || r.value == null) return null;
    const off = numOrNull(state.calibration[kind]);
    const v = r.value + (off == null ? 0 : off);
    return round1(Math.max(-50, Math.min(150, v)));
}

/** 一档判定：方向定死，读不到是 unknown。 */
function levelOf(kind, value, thresholds) {
    if (value == null) return 'unknown';
    const th = thresholds[kind] || DEFAULT_THRESHOLDS[kind];
    const dir = SENSOR_DIRECTION[kind];
    if (dir === 'above') {
        if (value >= th.fail) return 'fail';
        if (value >= th.warn) return 'warn';
        return 'pass';
    }
    if (value <= th.fail) return 'fail';
    if (value <= th.warn) return 'warn';
    return 'pass';
}

/** 1) 传感器读数：四路各一行，读不到的明说读不到。 */
export function readingsOf(stateIn) {
    const state = normalizeMonitorState(stateIn);
    const rows = SENSOR_KINDS.map((kind) => {
        const raw = state.readings[kind] ? state.readings[kind].value : null;
        const value = calibratedOf(state, kind);
        const offset = numOrNull(state.calibration[kind]);
        const level = levelOf(kind, value, state.thresholds);
        return {
            kind,
            label: SENSOR_LABELS[kind],
            unit: SENSOR_UNITS[kind],
            raw,
            offset: offset == null ? 0 : offset,
            value,
            level,
            text: value == null
                ? (SENSOR_LABELS[kind] + ' 读不到')
                : (SENSOR_LABELS[kind] + ' ' + String(value) + SENSOR_UNITS[kind])
        };
    });
    const readable = rows.filter((r) => r.value != null).length;
    return {
        rows,
        readable,
        unknown: rows.length - readable,
        line: '读数：' + rows.map((r) => (r.value == null
            ? (r.label + ' 读不到')
            : (r.label + ' ' + String(r.value) + r.unit))).join(' · ')
    };
}

/** 2) 阈值：两档、方向定死、顺序不合理就拒收。 */
export function thresholdsOf(stateIn) {
    const state = normalizeMonitorState(stateIn);
    const rows = SENSOR_KINDS.map((kind) => ({
        kind,
        label: SENSOR_LABELS[kind],
        direction: SENSOR_DIRECTION[kind],
        warn: state.thresholds[kind].warn,
        fail: state.thresholds[kind].fail,
        text: SENSOR_LABELS[kind] + '：注意 ' + String(state.thresholds[kind].warn)
            + SENSOR_UNITS[kind] + ' / 不通过 ' + String(state.thresholds[kind].fail) + SENSOR_UNITS[kind]
            + (SENSOR_DIRECTION[kind] === 'above' ? '（越高越差）' : '（越低越差）')
    }));
    return { rows, line: '阈值：' + String(rows.length) + ' 项' };
}

export function setThreshold(stateIn, kindIn, spec) {
    const state = normalizeMonitorState(stateIn);
    const kind = str(kindIn);
    if (!isKind(kind)) return { ok: false, reason: 'bad-kind', state };
    const o = (spec && typeof spec === 'object') ? spec : {};
    const warn = numOrNull(o.warn);
    const fail = numOrNull(o.fail);
    if (warn == null || fail == null) return { ok: false, reason: 'bad-threshold', state };
    /* 顺序：below 方向 fail 必须比 warn 更低；above 方向 fail 必须比 warn 更高。 */
    if (SENSOR_DIRECTION[kind] === 'below' ? (fail >= warn) : (fail <= warn)) {
        return { ok: false, reason: 'threshold-order', state };
    }
    const next = normalizeMonitorState(state);
    next.thresholds[kind] = { warn, fail };
    return { ok: true, reason: 'ok', state: next, receipt: { kind: 'threshold', sensor: kind, warn, fail } };
}

/** 3) 过线告警：只报「这一次跨过去」，两笔相邻历史算。 */
export function crossingsOf(stateIn) {
    const state = normalizeMonitorState(stateIn);
    if (state.history.length < 2) {
        return { ok: false, reason: 'no-history', events: [], line: '过线：还没有两笔历史，判不了有没有跨过线' };
    }
    const prev = state.history[state.history.length - 2];
    const curr = state.history[state.history.length - 1];
    const events = [];
    for (const kind of SENSOR_KINDS) {
        const a = prev.values[kind] == null ? null : round1(prev.values[kind] + (numOrNull(state.calibration[kind]) || 0));
        const b = curr.values[kind] == null ? null : round1(curr.values[kind] + (numOrNull(state.calibration[kind]) || 0));
        const from = levelOf(kind, a, state.thresholds);
        const to = levelOf(kind, b, state.thresholds);
        if (from === to || to === 'unknown') continue;
        events.push({
            kind,
            label: SENSOR_LABELS[kind],
            from,
            to,
            at: curr.at,
            entered: LEVEL_SEVERITY[to] > LEVEL_SEVERITY[from],
            text: SENSOR_LABELS[kind] + '：' + from + ' 变 ' + to
        });
    }
    return {
        ok: true, reason: 'ok', events,
        line: events.length
            ? ('过线：' + String(events.length) + ' 条 · ' + events.map((e) => e.text).join(' / '))
            : '过线：最近两笔没有跨过任何一档'
    };
}

/** 4) 历史：有上限、明说截断、趋势不装结论。 */
export function recordReadings(stateIn, spec) {
    const state = normalizeMonitorState(stateIn);
    const o = (spec && typeof spec === 'object') ? spec : {};
    const at = numOrNull(o.at);
    const values = {};
    const src = (o.values && typeof o.values === 'object') ? o.values : {};
    for (const kind of SENSOR_KINDS) {
        const v = numOrNull(src[kind]);
        if (v != null) values[kind] = v;
    }
    if (!Object.keys(values).length) return { ok: false, reason: 'empty-sample', state };
    const next = normalizeMonitorState(state);
    next.history = next.history.concat([{ at, values }]);
    const overflow = Math.max(0, next.history.length - HISTORY_CAP);
    if (overflow) next.history = next.history.slice(-HISTORY_CAP);
    /* 读数面跟着采样走：写进来的样本就是当前读数（同一份真相，不两套账）。 */
    for (const kind of SENSOR_KINDS) {
        if (values[kind] != null) next.readings[kind] = { kind, value: values[kind], at };
    }
    return {
        ok: true, reason: 'ok', state: next,
        receipt: { kind: 'sample', at, values, dropped: overflow }
    };
}

export function historyOf(stateIn) {
    const state = normalizeMonitorState(stateIn);
    const counts = SENSOR_KINDS.map((kind) => ({
        kind,
        label: SENSOR_LABELS[kind],
        samples: state.history.filter((h) => h.values[kind] != null).length
    }));
    const trend = SENSOR_KINDS.map((kind) => {
        const pts = state.history.filter((h) => h.values[kind] != null);
        if (pts.length < 2) return { kind, label: SENSOR_LABELS[kind], trend: 'unknown', delta: null };
        const first = pts[0].values[kind];
        const last = pts[pts.length - 1].values[kind];
        const delta = round1(last - first);
        const min = DEGRADE_MIN[kind];
        const dir = SENSOR_DIRECTION[kind];
        let t = 'flat';
        if (delta >= min) t = 'up';
        if (delta <= -min) t = 'down';
        return { kind, label: SENSOR_LABELS[kind], trend: t, delta, worse: dir === 'below' ? t === 'down' : t === 'up' };
    });
    return {
        rows: state.history,
        counts,
        trend,
        count: state.history.length,
        capped: state.history.length >= HISTORY_CAP,
        line: state.history.length
            ? ('历史：' + String(state.history.length) + ' 笔' + (state.history.length >= HISTORY_CAP ? '（已到上限，旧样本被丢）' : ''))
            : '历史：一笔都还没有'
    };
}

/** 5) 校准：有界偏移，没有读数不许校准。 */
export function calibrate(stateIn, kindIn, offsetIn) {
    const state = normalizeMonitorState(stateIn);
    const kind = str(kindIn);
    if (!isKind(kind)) return { ok: false, reason: 'bad-kind', state };
    const offset = numOrNull(offsetIn);
    if (offset == null) return { ok: false, reason: 'bad-offset', state };
    if (Math.abs(offset) > CALIBRATION_LIMIT) return { ok: false, reason: 'offset-out-of-range', state };
    const r = state.readings[kind];
    if (!r || r.value == null) return { ok: false, reason: 'no-reading', state };
    const next = normalizeMonitorState(state);
    next.calibration[kind] = offset;
    return {
        ok: true, reason: 'ok', state: next,
        receipt: {
            kind: 'calibration', sensor: kind, offset,
            raw: r.value, calibrated: calibratedOf(next, kind)
        }
    };
}

export function resetCalibration(stateIn, kindIn) {
    const state = normalizeMonitorState(stateIn);
    const kind = str(kindIn);
    if (!isKind(kind)) return { ok: false, reason: 'bad-kind', state };
    if (state.calibration[kind] == null) return { ok: false, reason: 'not-calibrated', state };
    const next = normalizeMonitorState(state);
    delete next.calibration[kind];
    return { ok: true, reason: 'ok', state: next, receipt: { kind: 'calibration-reset', sensor: kind } };
}

/** 6) 退化：对着基线算，没基线就 unknown。 */
export function markBaseline(stateIn, at) {
    const state = normalizeMonitorState(stateIn);
    const baseline = {};
    let n = 0;
    for (const kind of SENSOR_KINDS) {
        const v = calibratedOf(state, kind);
        if (v != null) { baseline[kind] = v; n += 1; }
    }
    const next = normalizeMonitorState(state);
    next.baseline = baseline;
    return { ok: n > 0, reason: n > 0 ? 'ok' : 'no-readings', state: next, receipt: { kind: 'baseline', at: numOrNull(at), baseline, sensors: n } };
}

export function degradationOf(stateIn) {
    const state = normalizeMonitorState(stateIn);
    const rows = SENSOR_KINDS.map((kind) => {
        const now = calibratedOf(state, kind);
        const base = numOrNull(state.baseline[kind]);
        if (now == null || base == null) {
            return { kind, label: SENSOR_LABELS[kind], now, baseline: base, delta: null, status: 'unknown', text: SENSOR_LABELS[kind] + '：没有基线，判不了' };
        }
        const delta = round1(now - base);
        const min = DEGRADE_MIN[kind];
        const worseDir = SENSOR_DIRECTION[kind] === 'below' ? -1 : 1;
        let status = 'steady';
        if (delta * worseDir >= min) status = 'degraded';
        else if (delta * worseDir <= -min) status = 'improved';
        return {
            kind, label: SENSOR_LABELS[kind], now, baseline: base, delta, status,
            text: SENSOR_LABELS[kind] + '：' + String(now) + ' 对基线 ' + String(base) + '（' + String(delta > 0 ? '+' : '') + String(delta) + '）'
        };
    });
    const degraded = rows.filter((r) => r.status === 'degraded');
    const known = rows.filter((r) => r.status !== 'unknown').length;
    return {
        rows,
        degraded: degraded.length,
        known,
        line: known
            ? ('退化：' + (degraded.length ? (String(degraded.length) + ' 项比基线差（' + degraded.map((r) => r.label).join('、') + '）') : '没有一项比基线差'))
            : '退化：没有基线，判不了（先记一次基线）'
    };
}

/** 告警：最差的一档 + 过线点名。 */
export function alertOf(stateIn) {
    const state = normalizeMonitorState(stateIn);
    const read = readingsOf(state);
    const crossed = crossingsOf(state);
    if (!read.readable) {
        return { level: 'unknown', line: '告警：四路读数都读不到，判不了', sensors: [], events: [] };
    }
    const worst = read.rows
        .filter((r) => r.level !== 'unknown')
        .reduce((a, r) => (LEVEL_SEVERITY[r.level] > LEVEL_SEVERITY[a] ? r.level : a), 'pass');
    const entered = crossed.ok ? crossed.events.filter((e) => e.entered) : [];
    const level = worst === 'fail' ? 'fail' : (worst === 'warn' ? 'warn' : (entered.length ? 'warn' : 'pass'));
    const names = read.rows.filter((r) => r.level === 'fail' || r.level === 'warn').map((r) => r.label);
    return {
        level,
        sensors: names,
        events: crossed.ok ? crossed.events : [],
        line: level === 'fail'
            ? ('告警：不通过 ' + names.join('、') + ' 已过线')
            : (level === 'warn'
                ? ('告警：注意 ' + (names.length ? names.join('、') : '刚跨过一档') + ' 需要处置')
                : '告警：四路都在阈值内')
    };
}

/** 一行总读数（硬件监控页眉 / 导出共用）。 */
export function monitorLine(stateIn) {
    const state = normalizeMonitorState(stateIn);
    const read = readingsOf(state);
    const alert = alertOf(state);
    const hist = historyOf(state);
    return '硬件：' + read.line.replace('读数：', '') + ' · 告警 '
        + (alert.level === 'pass' ? '无' : alert.level) + ' · 历史 ' + String(hist.count) + ' 笔';
}

/** 自检：六件事的最小闭环 + 六条纪律。 */
export function monitorSelfCheck() {
    const problems = [];
    if (SENSOR_KINDS.length !== 4) problems.push('sensors');
    if (LEVELS.length !== 4) problems.push('levels');
    const empty = createMonitorState();
    if (readingsOf(empty).readable !== 0) problems.push('readings-empty');
    if (readingsOf(empty).rows.some((r) => r.level !== 'unknown')) problems.push('readings-empty-level');
    if (alertOf(empty).level !== 'unknown') problems.push('alert-empty');
    if (crossingsOf(empty).reason !== 'no-history') problems.push('crossings-empty');
    if (historyOf(empty).count !== 0) problems.push('history-empty');
    if (degradationOf(empty).known !== 0) problems.push('degrade-empty');
    if (markBaseline(empty).reason !== 'no-readings') problems.push('baseline-empty');
    /* 读数 + 档位 */
    const one = createMonitorState({ readings: [{ kind: 'battery', value: 8 }, { kind: 'temperature', value: 46 }] });
    const read = readingsOf(one);
    if (read.rows.find((r) => r.kind === 'battery').level !== 'fail') problems.push('level-fail-below');
    if (read.rows.find((r) => r.kind === 'temperature').level !== 'fail') problems.push('level-fail-above');
    if (read.rows.find((r) => r.kind === 'signal').level !== 'unknown') problems.push('level-unknown');
    if (read.readable !== 2 || read.unknown !== 2) problems.push('readings-count');
    /* 阈值：顺序拒收 + 方向不许被调用方翻转 */
    if (setThreshold(one, 'battery', { warn: 10, fail: 20 }).reason !== 'threshold-order') problems.push('threshold-order');
    if (setThreshold(one, 'battery', { warn: 30, fail: 15 }).ok !== true) problems.push('threshold-ok');
    if (setThreshold(one, 'ghost', { warn: 1, fail: 2 }).reason !== 'bad-kind') problems.push('threshold-kind');
    if (setThreshold(one, 'battery', {}).reason !== 'bad-threshold') problems.push('threshold-missing');
    /* 校准：有界、没读数拒收、能复位 */
    if (calibrate(one, 'battery', 99).reason !== 'offset-out-of-range') problems.push('calibrate-range');
    if (calibrate(one, 'signal', 2).reason !== 'no-reading') problems.push('calibrate-no-reading');
    const calibrated = calibrate(one, 'battery', 3);
    if (!calibrated.ok || calibrated.receipt.calibrated !== 11) problems.push('calibrate-value');
    if (resetCalibration(calibrated.state, 'battery').ok !== true) problems.push('calibrate-reset');
    if (resetCalibration(one, 'battery').reason !== 'not-calibrated') problems.push('calibrate-reset-missing');
    /* 历史 + 过线 */
    const sampled = recordReadings(recordReadings(createMonitorState({
        readings: [{ kind: 'battery', value: 25 }]
    }), { at: 1, values: { battery: 25 } }).state, { at: 2, values: { battery: 18 } });
    if (!sampled.ok || sampled.state.history.length !== 2) problems.push('history-record');
    if (recordReadings(one, { at: 3, values: {} }).reason !== 'empty-sample') problems.push('history-empty-sample');
    const cross = crossingsOf(sampled.state);
    const ev = cross.events.find((e) => e.kind === 'battery');
    if (!ev || ev.from !== 'pass' || ev.to !== 'warn' || !ev.entered) problems.push('crossing-enter');
    if (crossingsOf(sampled.state).events.length !== 1) problems.push('crossing-count');
    /* 退化：没基线 unknown，有基线能算 */
    if (degradationOf(sampled.state).rows[0].status !== 'unknown') problems.push('degrade-no-baseline');
    const based = markBaseline(createMonitorState({ readings: [{ kind: 'battery', value: 90 }] }), 4);
    const dropped = createMonitorState({
        readings: [{ kind: 'battery', value: 70 }],
        baseline: based.state.baseline
    });
    if (degradationOf(dropped).rows[0].status !== 'degraded') problems.push('degrade-worse');
    if (degradationOf(dropped).degraded !== 1) problems.push('degrade-count');
    if (!/^硬件：/.test(monitorLine(dropped))) problems.push('line');
    return { ok: problems.length === 0, problems, line: monitorLine(dropped) };
}
