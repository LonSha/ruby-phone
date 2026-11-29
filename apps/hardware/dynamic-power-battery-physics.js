/* ============================================================
 * dynamic-power-battery-physics.js — 拟真动态电池放电与超级低功耗模式模拟器
 * [v4.140.0 · 物理耗电衰减模型、电量红线与超级省电态]
 * ------------------------------------------------------------
 * 【内核化】耗电公式、阀值、低电提示句已全部搬进 hardware-core.js 的 dynamicDrainStep / plugInOf。
 *   修前两处真缺陷：① `Number(metrics.screenBrightness) || 0.6` 把**亮度 0（最暗）**也
 *   当成「没填」而回退到 0.6——想省电的人反而更耗电；② 低电提示句里 `<= 20` 是硬编码，
 *   与 options.lowPowerThreshold 不是一份，改了配置提示词不变。
 *   本 class 只保留旧的外部形状（构造函数 / stepDrain / plugInCharger / exportState / hydrateState）。
 * ============================================================ */
import { DYNAMIC_POWER_DEFAULTS, dynamicDrainStep, plugInOf } from './hardware-core.js';

export class DynamicPowerBatteryPhysics {
    constructor(options = {}) {
        this.options = Object.assign({}, DYNAMIC_POWER_DEFAULTS, options);
        const init = Number(this.options.initialPercent);
        this.batteryLevel = Number.isFinite(init)
            ? Math.max(0, Math.min(100, init))
            : DYNAMIC_POWER_DEFAULTS.initialPercent;
        this.isLowPowerModeActive = false;
        this.isCharging = false;
        this.temperatureCelsius = 31.5;
        this.drainHistory = [];
    }

    /** 推进一步耗电（充电中不推进电量，但明确回报 charging，而不是交一份空读数）。 */
    stepDrain(activityMetrics = {}) {
        const r = dynamicDrainStep(
            {
                batteryLevel: this.batteryLevel,
                temperatureCelsius: this.temperatureCelsius,
                isLowPowerModeActive: this.isLowPowerModeActive,
                isCharging: this.isCharging,
            },
            activityMetrics,
            this.options,
        );
        if (r.batteryLevel !== null) this.batteryLevel = r.batteryLevel;
        if (r.temperatureC !== null) this.temperatureCelsius = r.temperatureC;
        this.isLowPowerModeActive = r.isLowPowerMode;
        if (r.charging) return { batteryLevel: this.batteryLevel, isCharging: true };
        const statusRecord = {
            batteryLevel: this.batteryLevel,
            temperatureC: this.temperatureCelsius,
            isLowPowerMode: this.isLowPowerModeActive,
            isCritical: r.isCritical,
            promptDirective: r.promptDirective,
        };
        this.drainHistory.push(statusRecord);
        if (this.drainHistory.length > 30) this.drainHistory.shift();
        return statusRecord;
    }

    plugInCharger(fastCharge = false) {
        const r = plugInOf(
            {
                batteryLevel: this.batteryLevel,
                isLowPowerModeActive: this.isLowPowerModeActive,
                temperatureCelsius: this.temperatureCelsius,
            },
            fastCharge,
        );
        this.isCharging = true;
        if (r.batteryLevel !== null) this.batteryLevel = r.batteryLevel;
        this.isLowPowerModeActive = r.isLowPowerModeActive;
        return { batteryLevel: this.batteryLevel, isCharging: true };
    }

    exportState() {
        return {
            batteryLevel: this.batteryLevel,
            isLowPowerModeActive: this.isLowPowerModeActive,
            temperatureCelsius: this.temperatureCelsius,
        };
    }

    hydrateState(state) {
        if (!state) return;
        if (typeof state.batteryLevel === 'number') this.batteryLevel = state.batteryLevel;
        if (typeof state.isLowPowerModeActive === 'boolean') this.isLowPowerModeActive = state.isLowPowerModeActive;
        if (typeof state.temperatureCelsius === 'number') this.temperatureCelsius = state.temperatureCelsius;
    }
}

export default DynamicPowerBatteryPhysics;
