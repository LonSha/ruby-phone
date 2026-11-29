/* ============================================================
 * hardware-signal-sensor-simulator.js — [R20-5 · 第二十期史诗级双项目双计划]
 * 拟真硬件底层环境与无线信号传感器仿真引擎 (Hardware Signal & Sensor Simulator)
 * ------------------------------------------------------------
 * 【核心设计】
 *   赋予虚拟手机真实的物理感知能力，告别“永远满信号、永远不断网”的虚假体验：
 *   1. 物理环境与无线基站仿真（RF Signal Simulation）：
 *      模拟深山、地底密室、地铁隧道等环境带来的信号衰减（0..5格）、网络降级（5G -> 4G -> 2G/E -> 无服务）；
 *   2. 传感器动态反馈（Sensor Telemetry Simulation）：
 *      包含电池电量健康度与过热降频、微弱环境光感知、加速度与剧烈震动/跌落事件检测；
 *   3. 极端物理事件对叙事触发器的上报（Hardware Telemetry Directives）：
 *      断网时阻止即时通讯发送并转入离线队列；手机摔落时触发自动紧急求助或语音呼叫中断。
 * ------------------------------------------------------------
 * 【内核化】判定与提示词已全部搬进 hardware-core.js（信号→制式梯子、环境推进、四条提示词）。
 *   本文件只剩「取钟 + 写回」：壳负责维持旧的「就地改入参」契约（device-runtime 的
 *   action('environment') 靠这个契约），内核负责判定。
 * ============================================================ */
import {
    NETWORK_TYPE,
    HW_MOTION,
    applyEnvironment,
    initialHardwareStateAt,
    promptDirectivesOf,
} from './hardware-core.js';

export { NETWORK_TYPE, HW_MOTION };

/** 初始硬件状态：时间由壳来取（内核不碰墙钟，同一份快照在判据里可复现）。 */
export function createInitialHardwareState() {
    return initialHardwareStateAt(Date.now());
}

/**
 * 应用环境条件。
 * ★ 保留旧的「就地改入参 + 返回 undefined」契约：调用方（device-runtime）靠这个契约。
 *   判定在内核（返新对象），写回在壳里。
 */
export function applyEnvironmentConditions(state, env = {}) {
    if (!state) return;
    Object.assign(state, applyEnvironment(state, env, Date.now()));
}

/** 硬件环境提示词（四条各说各的事，措辞与分档由内核一处决定）。 */
export function resolveHardwarePromptDirectives(state) {
    return promptDirectivesOf(state);
}

const HardwareSim = {
    NETWORK_TYPE,
    createInitialHardwareState,
    applyEnvironmentConditions,
    resolveHardwarePromptDirectives
};

export default HardwareSim;
