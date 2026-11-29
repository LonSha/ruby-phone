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

export class ThermodynamicsBatteryPhysicsSim {
    constructor(options = {}) {
        this.options = Object.assign({}, THERMO_DEFAULTS, options);
        this.currentTempC = THERMO_DEFAULTS.startTempC;
        this.batteryLevel = Number(this.options.initialLevel);
        this.isThrottling = false;
        this.isPowerCutOff = false;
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
