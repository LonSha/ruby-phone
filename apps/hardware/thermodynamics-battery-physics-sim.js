/* ============================================================
 * thermodynamics-battery-physics-sim.js — [v4.139.0 · 第十八期全新拟真生态]
 * 硬件多阶热动力学与电池电压険降动力学 (Hardware Thermodynamics & Battery Physics)
 * ------------------------------------------------------------
 * 【核心机制与硬件物理学】
 * 解决手机电量常年作为一个呆板静态百分比的虚假感：
 *   建立真实手机物理动力学模型——
 *   - 功耗发热: 运行 3D 大作、长时间录制 4K 视频或环境高温导致机身发烫至 42℃，触发温控降频卡顿；
 *   - 极寒跳电: 模拟零下严寒环境中，锂电池内阻骤增导致端电压跌落，发生“电量从40%骤降至1%并黑屏关机”的险境。
 * ------------------------------------------------------------
 * 【内核化】温度滑行、跳电、断电复位、提示词全在 hardware-core.js 的 thermoStep / thermoPromptOf。
 *   修前三个真缺陷：① `Number(load.cpuLoad || 0.2)` 把**0 负载**也当 0.2（最省的场景反而最费）；
 *   ② `isPowerCutOff` 一旦为 true 就永不复位——回温后读数还在说「屏幕黑屏无法响应」；
 *   ③ 注释写「< -5℃ 内阻剧增」，代码用的是 `<= -10`，注释与代码两套口径。
 * ============================================================ */
import { THERMO_DEFAULTS, thermoStep, thermoPromptOf } from './hardware-core.js';
/* [R28-BO7] 硬件监控面：热力学引擎手里有温度与电量两份真读数，监控账吃它、读数回挂在这里。 */
import {
    createMonitorState, normalizeMonitorState, readingsOf, thresholdsOf, setThreshold,
    crossingsOf, recordReadings, historyOf, calibrate, resetCalibration,
    markBaseline, degradationOf, alertOf, monitorLine, monitorSelfCheck
} from './hardware-monitor-face.js';
export class ThermodynamicsBatteryPhysicsSim {
    constructor(options = {}) {
        this.options = Object.assign({}, THERMO_DEFAULTS, options);
        this.currentTempC = THERMO_DEFAULTS.startTempC;
        this.batteryLevel = Number(this.options.initialLevel);
        this.isThrottling = false;
        this.isPowerCutOff = false;
        /* [R28-BO7] 构造期先过自检；监控账另存，采样一笔增一笔。 */
        this.monitorSurface = monitorSelfCheck();
        this.monitorState = createMonitorState();
    }

    /**
     * 步进物理环境与负载变化
     * @param {Object} load { cpuLoad: 0..1, ambientTempC: number, isFastCharging: boolean }
     */
    stepPhysics(load = {}) {
        const r = thermoStep(
            {
                currentTempC: this.currentTempC,
                batteryLevel: this.batteryLevel,
                isThrottling: this.isThrottling,
                isPowerCutOff: this.isPowerCutOff,
            },
            load,
            this.options,
        );
        this.currentTempC = r.currentTempC;
        this.batteryLevel = r.batteryLevel;
        this.isThrottling = r.isThrottling;
        this.isPowerCutOff = r.isPowerCutOff;
        return r;
    }

    /* ── [R28-BO7] 监控面出口：本引擎的真读数（温度 / 电量）灌进监控账 ── */

    /** 当前两路真读数（信号与存储不归热力学引擎管，故不给，保持 unknown）。 */
    monitorReadingsNow(at = null) {
        return [
            { kind: 'battery', value: this.batteryLevel, at },
            { kind: 'temperature', value: this.currentTempC, at }
        ];
    }

    /** 只把本引擎管的两路覆写进账，别的传感器（外部 attach 进来的）原样留着。 */
    monitorSeededState(at = null) {
        const seeded = normalizeMonitorState(this.monitorState);
        for (const r of this.monitorReadingsNow(at)) seeded.readings[r.kind] = r;
        return seeded;
    }

    /** 扫一次读数：把当前真读数灌进账，四路各一行（没素材的两路照旧 unknown）。 */
    monitorReport(at = null) {
        const seeded = this.monitorSeededState(at);
        return {
            ok: true,
            line: monitorLine(seeded),
            readings: readingsOf(seeded),
            thresholds: thresholdsOf(seeded),
            crossings: crossingsOf(seeded),
            history: historyOf(seeded),
            degradation: degradationOf(seeded),
            alert: alertOf(seeded),
            surfaceOk: !!(this.monitorSurface && this.monitorSurface.ok)
        };
    }

    /** 采一笔样本：读数与历史同一份真相（采样即当前读数）。 */
    monitorSample(at = null) {
        const res = recordReadings(this.monitorState, {
            at,
            values: { battery: this.batteryLevel, temperature: this.currentTempC }
        });
        if (res.ok) this.monitorState = res.state;
        return res;
    }

    /** 接一份外部监控账（宿主 / 页面给的历史与阈值）。 */
    attachMonitorState(state) {
        this.monitorState = normalizeMonitorState(state);
        return { ok: true, readings: readingsOf(this.monitorState).line };
    }

    /** 校准一路传感器（有界偏移，改读数不改原始采样）。 */
    calibrateSensor(kind, offset) {
        const res = calibrate(this.monitorSeededState(null), kind, offset);
        if (res.ok) this.monitorState = res.state;
        return res;
    }

    /** 复位一路校准。 */
    resetSensorCalibration(kind) {
        const res = resetCalibration(this.monitorState, kind);
        if (res.ok) this.monitorState = res.state;
        return res;
    }

    /** 记一次基线（退化判定只对基线算）。 */
    baselineMonitor(at = null) {
        const res = markBaseline(this.monitorSeededState(at), at);
        if (res.ok) this.monitorState = res.state;
        return res;
    }

    /** 改一路阈值（方向定死，顺序不合理整条拒收）。 */
    setSensorThreshold(kind, spec) {
        const res = setThreshold(this.monitorState, kind, spec);
        if (res.ok) this.monitorState = res.state;
        return res;
    }

    formatHardwarePrompt() {
        return thermoPromptOf({
            currentTempC: this.currentTempC,
            batteryLevel: this.batteryLevel,
            isThrottling: this.isThrottling,
            isPowerCutOff: this.isPowerCutOff,
        });
    }

    exportState() {
        return {
            currentTempC: this.currentTempC,
            batteryLevel: this.batteryLevel,
            isThrottling: this.isThrottling,
            isPowerCutOff: this.isPowerCutOff,
        };
    }

    hydrateState(state) {
        if (!state) return;
        this.currentTempC = typeof state.currentTempC === 'number' ? state.currentTempC : THERMO_DEFAULTS.startTempC;
        this.batteryLevel = typeof state.batteryLevel === 'number' ? state.batteryLevel : THERMO_DEFAULTS.initialLevel;
        this.isThrottling = !!state.isThrottling;
        this.isPowerCutOff = !!state.isPowerCutOff;
    }
}

export default ThermodynamicsBatteryPhysicsSim;
