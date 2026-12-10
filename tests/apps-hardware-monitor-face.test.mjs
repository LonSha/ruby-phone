/* tests/apps-hardware-monitor-face.test.mjs — R28-BO7 硬件监控可玩面
 * 覆盖六件事（读数/阈值/过线/历史/校准/退化）+ 六条纪律 + 热力学引擎与宿主真接线。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
    HARDWARE_MONITOR_VERSION,
    SENSOR_KINDS,
    LEVELS,
    SENSOR_UNITS,
    SENSOR_LABELS,
    SENSOR_DIRECTION,
    DEFAULT_THRESHOLDS,
    CALIBRATION_LIMIT,
    HISTORY_CAP,
    DEGRADE_MIN,
    createMonitorState,
    normalizeMonitorState,
    readingsOf,
    thresholdsOf,
    setThreshold,
    crossingsOf,
    recordReadings,
    historyOf,
    calibrate,
    resetCalibration,
    markBaseline,
    degradationOf,
    alertOf,
    monitorLine,
    monitorSelfCheck
} from '../apps/hardware/hardware-monitor-face.js';

const FACE = new URL('../apps/hardware/hardware-monitor-face.js', import.meta.url);
const THERMO = new URL('../apps/hardware/thermodynamics-battery-physics-sim.js', import.meta.url);
const MOUNT = new URL('../phone/domain-engines-mount.js', import.meta.url);

function fullState(spec) {
    return createMonitorState(Object.assign({
        readings: [
            { kind: 'battery', value: 62 },
            { kind: 'temperature', value: 33 },
            { kind: 'signal', value: 4 },
            { kind: 'storage', value: 48 }
        ]
    }, spec));
}
function sample(state, at, values) {
    return recordReadings(state, { at, values }).state;
}

test('BO7-1 自检没有遗留问题', () => {
    const report = monitorSelfCheck();
    assert.equal(report.ok, true, '自检问题：' + JSON.stringify(report.problems));
    assert.deepEqual(report.problems, []);
    assert.match(report.line, /^硬件：/);
});

test('BO7-2 常量闭集', () => {
    assert.equal(HARDWARE_MONITOR_VERSION, 1);
    assert.deepEqual([...SENSOR_KINDS], ['battery', 'temperature', 'signal', 'storage']);
    assert.deepEqual([...LEVELS], ['pass', 'warn', 'fail', 'unknown']);
    assert.deepEqual({ ...SENSOR_UNITS }, { battery: '%', temperature: 'C', signal: '格', storage: '%' });
    assert.deepEqual({ ...SENSOR_LABELS }, { battery: '电量', temperature: '温度', signal: '信号', storage: '存储' });
    assert.deepEqual({ ...SENSOR_DIRECTION }, { battery: 'below', temperature: 'above', signal: 'below', storage: 'below' });
    assert.deepEqual({ ...DEFAULT_THRESHOLDS.battery }, { warn: 20, fail: 10 });
    assert.equal(CALIBRATION_LIMIT, 10);
    assert.equal(HISTORY_CAP, 60);
    assert.deepEqual({ ...DEGRADE_MIN }, { battery: 5, temperature: 3, signal: 1, storage: 5 });
});

test('BO7-3 空状态：四路读数都明说读不到，不许当成 0', () => {
    const empty = createMonitorState();
    const read = readingsOf(empty);
    assert.equal(read.readable, 0);
    assert.equal(read.unknown, 4);
    assert.equal(read.rows.length, 4);
    for (const row of read.rows) {
        assert.equal(row.value, null);
        assert.equal(row.level, 'unknown');
        assert.match(row.text, /读不到/);
    }
    assert.match(read.line, /电量 读不到 · 温度 读不到/);
});

test('BO7-4 读数：四路各一行，带单位，读不到的单独点名', () => {
    const read = readingsOf(fullState());
    assert.equal(read.readable, 4);
    assert.equal(read.unknown, 0);
    assert.equal(read.rows[0].text, '电量 62%');
    assert.equal(read.rows[1].text, '温度 33C');
    assert.match(read.line, /^读数：电量 62% · 温度 33C · 信号 4格 · 存储 48%/);
    const partial = readingsOf(createMonitorState({ readings: [{ kind: 'battery', value: 10 }] }));
    assert.equal(partial.readable, 1);
    assert.equal(partial.unknown, 3);
    assert.match(partial.line, /信号 读不到/);
});

test('BO7-5 档位：电量与信号越低越差，温度越高越差', () => {
    const low = readingsOf(createMonitorState({
        readings: [{ kind: 'battery', value: 5 }, { kind: 'signal', value: 0 }, { kind: 'temperature', value: 50 }]
    }));
    assert.equal(low.rows.find((r) => r.kind === 'battery').level, 'fail');
    assert.equal(low.rows.find((r) => r.kind === 'signal').level, 'fail');
    assert.equal(low.rows.find((r) => r.kind === 'temperature').level, 'fail');
    const edge = readingsOf(createMonitorState({
        readings: [{ kind: 'battery', value: 20 }, { kind: 'temperature', value: 40 }, { kind: 'storage', value: 15 }]
    }));
    assert.equal(edge.rows.find((r) => r.kind === 'battery').level, 'warn', '正好等于 warn 就是 warn');
    assert.equal(edge.rows.find((r) => r.kind === 'temperature').level, 'warn');
    assert.equal(edge.rows.find((r) => r.kind === 'storage').level, 'warn');
    const good = readingsOf(fullState());
    assert.equal(good.rows.every((r) => r.level === 'pass'), true);
});

test('BO7-6 阈值：方向写死在传感器上，顺序不合理整条拒收', () => {
    const one = fullState();
    assert.equal(thresholdsOf(one).rows.length, 4);
    assert.match(thresholdsOf(one).rows[0].text, /注意 20% \/ 不通过 10%（越低越差）/);
    assert.match(thresholdsOf(one).rows[1].text, /（越高越差）/);
    assert.equal(setThreshold(one, 'battery', { warn: 30, fail: 15 }).ok, true);
    assert.equal(setThreshold(one, 'battery', { warn: 10, fail: 20 }).reason, 'threshold-order', 'below 方向 fail 不许高于 warn');
    assert.equal(setThreshold(one, 'temperature', { warn: 50, fail: 40 }).reason, 'threshold-order', 'above 方向 fail 不许低于 warn');
    assert.equal(setThreshold(one, 'temperature', { warn: 40, fail: 50 }).ok, true);
    assert.equal(setThreshold(one, 'ghost', { warn: 1, fail: 2 }).reason, 'bad-kind');
    assert.equal(setThreshold(one, 'battery', {}).reason, 'bad-threshold');
    assert.equal(setThreshold(one, 'battery', { warn: 'x', fail: 10 }).reason, 'bad-threshold');
});

test('BO7-7 过线：只报这次跨过去的那一条，方向标进入还是退出来', () => {
    let s = fullState();
    s = sample(s, 1, { battery: 25 });
    s = sample(s, 2, { battery: 18 });
    const up = crossingsOf(s);
    assert.equal(up.ok, true);
    assert.equal(up.events.length, 1);
    assert.equal(up.events[0].kind, 'battery');
    assert.equal(up.events[0].from, 'pass');
    assert.equal(up.events[0].to, 'warn');
    assert.equal(up.events[0].entered, true);
    assert.match(up.line, /过线：1 条 · 电量：pass 变 warn/);
    s = sample(s, 3, { battery: 8 });
    const deep = crossingsOf(s);
    assert.equal(deep.events[0].from, 'warn');
    assert.equal(deep.events[0].to, 'fail');
    assert.equal(deep.events[0].entered, true);
    s = sample(s, 4, { battery: 18 });
    const back = crossingsOf(s);
    assert.equal(back.events[0].from, 'fail');
    assert.equal(back.events[0].to, 'warn');
    assert.equal(back.events[0].entered, false, '退回一档也要报，但要标不是「进入」');
});

test('BO7-8 过线：同一档位不重复报，不足两笔历史就明说判不了', () => {
    let s = fullState();
    assert.equal(crossingsOf(s).reason, 'no-history');
    assert.match(crossingsOf(s).line, /判不了/);
    s = sample(s, 1, { battery: 18 });
    assert.equal(crossingsOf(s).reason, 'no-history');
    s = sample(s, 2, { battery: 17 });
    assert.equal(crossingsOf(s).ok, true);
    assert.equal(crossingsOf(s).events.length, 0, 'warn 到 warn 不算跨线');
    assert.match(crossingsOf(s).line, /没有跨过任何一档/);
});

test('BO7-9 历史：采样即当前读数，同一份真相不许两套账', () => {
    let s = createMonitorState();
    const first = recordReadings(s, { at: 10, values: { battery: 55, temperature: 30 } });
    assert.equal(first.ok, true);
    assert.equal(first.receipt.dropped, 0);
    assert.equal(first.state.history.length, 1);
    assert.equal(first.state.readings.battery.value, 55, '采样必须同时更新读数面');
    assert.equal(first.state.readings.temperature.value, 30);
    assert.equal(readingsOf(first.state).rows.find((r) => r.kind === 'battery').value, 55);
    assert.equal(recordReadings(s, { at: 11, values: {} }).reason, 'empty-sample');
    assert.equal(recordReadings(s, { at: 12, values: { battery: null } }).reason, 'empty-sample');
});

test('BO7-10 历史：到上限丢旧样本并明说，不是悄悄截断', () => {
    let s = createMonitorState();
    for (let i = 0; i < HISTORY_CAP + 3; i += 1) s = sample(s, i, { battery: 50 });
    const hist = historyOf(s);
    assert.equal(hist.count, HISTORY_CAP);
    assert.equal(hist.capped, true);
    assert.match(hist.line, /已到上限，旧样本被丢/);
    assert.equal(s.history[0].at, 3, '丢掉的是最早三笔');
});

test('BO7-11 历史：趋势只说 up / down / flat / unknown', () => {
    let s = fullState();
    assert.equal(historyOf(s).trend.find((t) => t.kind === 'battery').trend, 'unknown', '没有历史就是 unknown');
    s = sample(sample(s, 1, { battery: 60 }), 2, { battery: 61 });
    assert.equal(historyOf(s).trend.find((t) => t.kind === 'battery').trend, 'flat', '差 1 不够一档');
    s = sample(s, 3, { battery: 50 });
    const down = historyOf(s).trend.find((t) => t.kind === 'battery');
    assert.equal(down.trend, 'down');
    assert.equal(down.delta, -10);
    assert.equal(down.worse, true, '电量下降就是变差');
    s = sample(s, 4, { battery: 70 });
    assert.equal(historyOf(s).trend.find((t) => t.kind === 'battery').trend, 'up');
});

test('BO7-12 校准：有界偏移、没读数不许校准、能复位', () => {
    const one = fullState();
    assert.equal(calibrate(one, 'battery', 99).reason, 'offset-out-of-range');
    assert.equal(calibrate(one, 'battery', 'x').reason, 'bad-offset');
    assert.equal(calibrate(one, 'ghost', 1).reason, 'bad-kind');
    const empty = createMonitorState();
    assert.equal(calibrate(empty, 'battery', 2).reason, 'no-reading');
    const ok = calibrate(one, 'battery', 3);
    assert.equal(ok.ok, true);
    assert.equal(ok.receipt.raw, 62);
    assert.equal(ok.receipt.calibrated, 65);
    const row = readingsOf(ok.state).rows.find((r) => r.kind === 'battery');
    assert.equal(row.raw, 62, '校准只改读数，不动原始采样');
    assert.equal(row.value, 65);
    assert.equal(row.offset, 3);
    assert.equal(resetCalibration(ok.state, 'battery').ok, true);
    assert.equal(resetCalibration(ok.state, 'battery').state.calibration.battery, undefined);
    assert.equal(resetCalibration(one, 'battery').reason, 'not-calibrated');
    assert.equal(resetCalibration(one, 'ghost').reason, 'bad-kind');
    assert.equal(calibrate(one, 'temperature', -CALIBRATION_LIMIT).ok, true, '边界值要收');
});

test('BO7-13 基线：没有读数不许记基线，记了就能对着算退化', () => {
    assert.equal(markBaseline(createMonitorState()).reason, 'no-readings');
    const based = markBaseline(fullState(), 5);
    assert.equal(based.ok, true);
    assert.equal(based.receipt.sensors, 4);
    assert.equal(based.state.baseline.battery, 62);
    assert.equal(degradationOf(based.state).rows.every((r) => r.status === 'steady'), true);
});

test('BO7-14 退化：没基线 unknown，比基线差是 degraded，变好是 improved', () => {
    assert.equal(degradationOf(fullState()).known, 0);
    assert.match(degradationOf(fullState()).line, /没有基线/);
    const based = markBaseline(fullState(), 6).state;
    const worse = createMonitorState({
        readings: [{ kind: 'battery', value: 50 }, { kind: 'temperature', value: 33 }, { kind: 'signal', value: 4 }, { kind: 'storage', value: 48 }],
        baseline: based.baseline
    });
    const deg = degradationOf(worse);
    assert.equal(deg.degraded, 1);
    assert.equal(deg.rows.find((r) => r.kind === 'battery').status, 'degraded');
    assert.equal(deg.rows.find((r) => r.kind === 'battery').delta, -12);
    assert.match(deg.line, /1 项比基线差（电量）/);
    const better = createMonitorState({
        readings: [{ kind: 'temperature', value: 50 }],
        baseline: based.baseline
    });
    assert.equal(degradationOf(better).rows.find((r) => r.kind === 'temperature').status, 'degraded', '温度升高是变差');
    const improved = createMonitorState({
        readings: [{ kind: 'battery', value: 90 }],
        baseline: based.baseline
    });
    assert.equal(degradationOf(improved).rows.find((r) => r.kind === 'battery').status, 'improved');
});

test('BO7-15 告警：四档（unknown / fail / warn / pass）', () => {
    assert.equal(alertOf(createMonitorState()).level, 'unknown');
    assert.match(alertOf(createMonitorState()).line, /四路读数都读不到/);
    assert.equal(alertOf(fullState()).level, 'pass');
    assert.match(alertOf(fullState()).line, /四路都在阈值内/);
    const warn = alertOf(createMonitorState({ readings: [{ kind: 'battery', value: 15 }] }));
    assert.equal(warn.level, 'warn');
    assert.deepEqual(warn.sensors, ['电量']);
    const fail = alertOf(createMonitorState({ readings: [{ kind: 'battery', value: 5 }, { kind: 'temperature', value: 46 }] }));
    assert.equal(fail.level, 'fail');
    assert.deepEqual(fail.sensors, ['电量', '温度']);
    assert.match(fail.line, /不通过 电量、温度 已过线/);
});

test('BO7-16 一行总读数：读数 + 告警 + 历史三块都在', () => {
    const line = monitorLine(fullState());
    assert.match(line, /^硬件：电量 62% · 温度 33C · 信号 4格 · 存储 48% · 告警 无 · 历史 0 笔/);
    const lowLine = monitorLine(createMonitorState({ readings: [{ kind: 'battery', value: 5 }] }));
    assert.match(lowLine, /告警 fail/);
});

test('BO7-17 归一化：已建好的状态再归一化不许把读数整批丢掉', () => {
    const one = fullState({ calibration: { battery: 2 } });
    const again = normalizeMonitorState(one);
    assert.equal(readingsOf(again).readable, 4, '映射形状的读数必须被认回来');
    assert.equal(readingsOf(again).rows[0].value, 64, '校准也要跟着带过来');
    const dirty = normalizeMonitorState({
        readings: [{ kind: 'ghost', value: 1 }, { kind: 'battery', value: 'x' }, { kind: 'signal', value: 3 }],
        calibration: { battery: 99, signal: 2 },
        baseline: { battery: 70, ghost: 1 },
        history: [
            { at: 1, values: { battery: 60, ghost: 1 } },
            { at: 2, values: {} },
            null
        ]
    });
    assert.equal(dirty.readings.ghost, undefined, '认不出的传感器要丢');
    assert.equal(dirty.readings.battery.value, null, '读不到就是 null，不许变 0');
    assert.equal(dirty.readings.signal.value, 3);
    assert.equal(dirty.calibration.battery, undefined, '越界校准不认');
    assert.equal(dirty.calibration.signal, 2);
    assert.equal(dirty.baseline.ghost, undefined);
    assert.equal(dirty.history.length, 1, '空值样本要丢');
    assert.equal(dirty.history[0].values.ghost, undefined);
});

test('BO7-18 真接线：热力学引擎构造期跑自检，监控账挂在同一个引擎上', () => {
    const src = readFileSync(THERMO, 'utf8');
    assert.match(src, /from '\.\/hardware-monitor-face\.js'/);
    assert.match(src, /this\.monitorSurface = monitorSelfCheck\(\)/);
    assert.match(src, /this\.monitorState = createMonitorState\(\)/);
    assert.match(src, /monitorReport\(at = null\)/);
    assert.match(src, /monitorSample\(at = null\)/);
    assert.match(src, /attachMonitorState\(state\)/);
    assert.match(src, /calibrateSensor\(kind, offset\)/);
    assert.match(src, /resetSensorCalibration\(kind\)/);
    assert.match(src, /baselineMonitor\(at = null\)/);
    assert.match(src, /setSensorThreshold\(kind, spec\)/);
    const faceSrc = readFileSync(FACE, 'utf8');
    assert.equal(/export default/.test(faceSrc), false, '纯面不写 default 导出');
});

test('BO7-19 真接线：引擎把温度与电量两路真读数交出来，另两路保持 unknown', async () => {
    const { ThermodynamicsBatteryPhysicsSim } = await import(THERMO.href);
    const sim = new ThermodynamicsBatteryPhysicsSim();
    assert.equal(sim.monitorSurface.ok, true, '构造期自检必须过：' + JSON.stringify(sim.monitorSurface.problems));
    const report = sim.monitorReport(1);
    assert.equal(report.ok, true);
    assert.equal(report.surfaceOk, true);
    assert.equal(report.readings.readable, 2);
    assert.equal(report.readings.unknown, 2, '信号与存储不归热力学引擎管，必须是 unknown');
    assert.match(report.line, /温度 26C/);
    assert.equal(report.crossings.reason, 'no-history');
    /* 温度冲上去：stepPhysics 真的把读数推过 fail 线 */
    sim.stepPhysics({ cpuLoad: 1, ambientTempC: 45, isFastCharging: true });
    const hot = sim.monitorReport(2);
    assert.equal(hot.readings.rows.find((r) => r.kind === 'temperature').level === 'fail'
        || hot.readings.rows.find((r) => r.kind === 'temperature').level === 'warn', true);
});

test('BO7-20 真接线：采样两笔就能算出过线，采样即当前读数', async () => {
    const { ThermodynamicsBatteryPhysicsSim } = await import(THERMO.href);
    const sim = new ThermodynamicsBatteryPhysicsSim();
    const first = sim.monitorSample(1);
    assert.equal(first.ok, true);
    assert.equal(sim.monitorState.history.length, 1);
    sim.hydrateState({ currentTempC: 20, batteryLevel: 8 });
    assert.equal(sim.monitorSample(2).ok, true);
    const report = sim.monitorReport(2);
    assert.equal(report.history.count, 2);
    const ev = report.crossings.events.find((e) => e.kind === 'battery');
    assert.ok(ev, '电量从 65 掉到 8 必须报出过线');
    assert.equal(ev.entered, true);
    assert.equal(report.alert.level, 'fail');
});

test('BO7-21 真接线：校准 / 基线 / 阈值三个动作都真的改引擎的账', async () => {
    const { ThermodynamicsBatteryPhysicsSim } = await import(THERMO.href);
    const sim = new ThermodynamicsBatteryPhysicsSim();
    const cal = sim.calibrateSensor('battery', 4);
    assert.equal(cal.ok, true);
    assert.equal(sim.monitorReport(3).readings.rows.find((r) => r.kind === 'battery').value > 65, true);
    assert.equal(sim.resetSensorCalibration('battery').ok, true);
    assert.equal(sim.baselineMonitor(4).ok, true);
    assert.equal(sim.monitorState.baseline.battery != null, true);
    sim.hydrateState({ currentTempC: 20, batteryLevel: 30 });
    assert.equal(sim.monitorReport(5).degradation.degraded >= 1, true, '电量从基线掉下来必须算退化');
    assert.equal(sim.setSensorThreshold('battery', { warn: 30, fail: 20 }).ok, true);
    assert.equal(sim.setSensorThreshold('battery', { warn: 5, fail: 20 }).reason, 'threshold-order');
});

test('BO7-22 真接线：宿主出口把监控读数交出去，读不到就交 null', async () => {
    const mount = await import(MOUNT.href);
    const src = readFileSync(MOUNT, 'utf8');
    assert.match(src, /handle\.onHardwareReport/);
    assert.match(src, /handle\.onHardwareSample/);
    assert.match(src, /handle\.onHardwareAttach/);
    assert.match(src, /handle\.onHardwareCalibrate/);
    assert.match(src, /handle\.onHardwareCalibrationReset/);
    assert.match(src, /handle\.onHardwareBaseline/);
    assert.match(src, /handle\.onHardwareThreshold/);
    assert.match(src, /markHosted\('thermo'\)/);
    const handle = mount.mountDomainEngines({});
    mount.bindDomainEngines(handle, {});
    assert.equal(handle.read.wired.thermo, true);
    const report = handle.onHardwareReport(6);
    assert.equal(report.ok, true);
    assert.match(report.line, /^硬件：/);
    assert.equal(report.readings.readable, 2);
    assert.equal(handle.onHardwareSample(7).ok, true);
    assert.equal(handle.onHardwareCalibrate('battery', 2).ok, true);
    assert.equal(handle.onHardwareCalibrationReset('battery').ok, true);
    assert.equal(handle.onHardwareBaseline(8).ok, true);
    assert.equal(handle.onHardwareThreshold('battery', { warn: 30, fail: 15 }).ok, true);
    const attached = handle.onHardwareAttach({ readings: [{ kind: 'storage', value: 40 }] });
    assert.equal(attached.ok, true);
    assert.match(handle.onHardwareReport(9).line, /存储 40%/);
    assert.equal(handle.read.hosted.thermo, true);
});