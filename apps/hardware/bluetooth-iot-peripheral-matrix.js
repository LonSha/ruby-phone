/* ============================================================
 * bluetooth-iot-peripheral-matrix.js
 * [v4.137.0 · V20 史诗级双计划 · R20-13]
 * 蓝牙外设物联网拓扑感知机 (Bluetooth BLE Peripheral IoT Matrix)
 *
 * 核心机制：
 * 1. 扫描与配对现实物理近场智能穿戴与物联网硬件（Smartwatch、耳机、车载HUD、智能门锁）；
 * 2. 实时追踪外设连接/断开状态、信号场强（RSSI -30dBm ~ -95dBm）与设备脱手距离预警；
 * 3. 蓝牙耳机私密窃听模式、智能门锁近场近距离感应解锁；
 * 4. 向提示词管线注入耳机私密耳语、门锁感应开启、智能手表脱离手腕的心虚动作。
 * ------------------------------------------------------------
 * 【内核化】场强归一、告警去重/复位、提示词全在 hardware-core.js。
 *   修前两个真缺陷：① `proximityAlerts` 只进不出——场强回到 -60 之后提示词还在说
 *   「正脱离安全感应范围」；② 每次跌到 -85 以下都 push 一条，数组无界、同一设备刷屏。
 * ============================================================ */
import {
  baseBleMatrixState,
  bleDirectivesOf,
  registerDeviceIn,
  rssiUpdateIn
} from './hardware-core.js';

export function createInitialBleMatrixState() {
  return baseBleMatrixState();
}

/** 注册或连接一个蓝牙外设（保留就地改契约）。 */
export function registerPeripheralDevice(state, spec = {}) {
  if (!state || !spec.deviceId) return;
  Object.assign(state, registerDeviceIn(state, spec));
}

/** 更新外设信号距离（保留就地改契约；场强恢复会把旧告警清掉）。 */
export function updatePeripheralRssi(state, deviceId, newRssi) {
  if (!state) return;
  Object.assign(state, rssiUpdateIn(state, deviceId, newRssi));
}

/** 蓝牙外设交互提示词（弱场报警按当前场强算，不按历史告警行）。 */
export function generateBleMatrixDirectives(state) {
  return bleDirectivesOf(state);
}

const BluetoothIotPeripheralMatrix = {
  createInitialBleMatrixState,
  registerPeripheralDevice,
  updatePeripheralRssi,
  generateBleMatrixDirectives
};

export default BluetoothIotPeripheralMatrix;
