/* ============================================================
 * device-power-sleep-scheduler.js
 * [v4.137.0 · V20 史诗级双计划 · R20-11]
 * 手机电源管理、动态放电曲线与超低功耗深度休眠唤醒调度器 (Device Power & Deep Sleep Scheduler)
 *
 * 核心机制：
 * 1. 模拟现实手机真实锂电池非线性放电模型（0%..100%），高负载计算/视频通话快速掉电；
 * 2. 电量临界危机控制：低电量模式（<20%）、极限省电黑白屏（<5%）、电量耗尽强制关机（0%）；
 * 3. 硬件级 RTC（实时时钟）深睡唤醒中断：断网关机下支持定时闹钟与硬件看门狗自动开机唤醒；
 * 4. 向提示词管线注入低电量危机感（借充电宝、寻找插座、关机失联前的紧急通话）。
 * ------------------------------------------------------------
 * 【内核化】放电表、档位判定、三条电源提示词全在 hardware-core.js。
 *   修前 `updateBatteryDrain` 里三条分支全带 `!isCharging`，只有 `>30%` 的复位分支不判断充电——
 *   于是「插着电停在 10%」会一直停在黑白极限模式（提示词还在说濒临关机）。
 *   内核把「目标档位」与「是否需要改」拆成两件事：滞回区不表态就**回显现值**。
 * ============================================================ */
import { applyDrain, basePowerState, powerDirectivesOf, rtcEventIdOf } from './hardware-core.js';

export function createInitialPowerState() {
  return basePowerState();
}

/**
 * 消耗电量或接入充电。
 * ★ 保留旧的「就地改 + 返回 undefined」契约（device-runtime 的 action('power') 靠它）。
 */
export function updateBatteryDrain(state, { activityType = 'STANDBY', elapsedMinutes = 10, charging = false, chargerWatts = 0 } = {}) {
  if (!state) return;
  Object.assign(state, applyDrain(state, { activityType, elapsedMinutes, charging, chargerWatts }, Date.now()));
}

/**
 * 调度 RTC 硬件唤醒事件。
 * ★ eventId 的撐底值里的时间由壳传入（修前 `'rtc_' + Date.now()` 写死在函数体里，判据无法复现）。
 *   唤醒时间必须是正数：修前 `!wakeupTimestampMs` 把 0 和 NaN 一起静默丢掉，却默收了字符串。
 */
export function scheduleRtcWakeup(state, { eventId, wakeupTimestampMs, purpose } = {}) {
  if (!state) return;
  const at = Number(wakeupTimestampMs);
  if (!Number.isFinite(at) || at <= 0) return;
  if (!Array.isArray(state.scheduledRtcWakeups)) state.scheduledRtcWakeups = [];
  state.scheduledRtcWakeups.push({
    eventId: rtcEventIdOf(eventId, Date.now()),
    wakeupTimestampMs: at,
    purpose: purpose || '硬件定时唤醒'
  });
}

/** 低电量与断电危机提示词（措辞由内核一处决定）。 */
export function generatePowerDirectives(state) {
  return powerDirectivesOf(state);
}

const DevicePowerSleepScheduler = {
  createInitialPowerState,
  updateBatteryDrain,
  scheduleRtcWakeup,
  generatePowerDirectives
};

export default DevicePowerSleepScheduler;
