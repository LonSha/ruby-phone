/* ============================================================
 * physical-damage-touch-degradation-simulator.js
 * [v4.137.0 · V20 史诗级双计划 · R20-15]
 * 屏幕碎裂、触控失灵与硬件残损拟真机 (Physical Damage & Touch Degradation Simulator)
 *
 * 核心机制：
 * 1. 模拟手机现实物理受损状态（屏幕碎裂蜘蛛网纹、OLED漏液黑斑、局部触控断触失灵、扬声器杂音破音）；
 * 2. 局部触控屏蔽区（Dead Touch Zones）：如右上角 20% 区域触控无响应，导致发不出某些按键或无法下拉控制中心；
 * 3. 屏幕破损严重度（0..100%）：极高碎裂度导致输入错乱、打字自动出现错别字乱码；
 * 4. 向提示词管线注入手指划破被玻璃扎刺、费力辨认碎屏文字的逼真生理动作与环境质感。
 * ------------------------------------------------------------
 * 【内核化】档位、死区去重、跳字与提示词全在 hardware-core.js。
 *   修前两个真缺陷：① 每磕一次就往 deadTouchZones push 一条同名区，磕两次屏就变成
 *   「死区（右上角发送键区域、右上角发送键区域）」；② `i % 5 === 0` 对 i=0 也成立，
 *   第一个字就被吞成了「…[触控跳击]…」。
 *   另外壳仍可选传 rand（如 Math.random）来恢复随机跳字；不传则用内核的确定性抖动。
 * ============================================================ */
import {
  baseScreenDamageState,
  impactIn,
  degradedTypingIn,
  screenDamageDirectivesOf
} from './hardware-core.js';

export function createInitialDamageState() {
  return baseScreenDamageState();
}

/**
 * 遭受物理撞击与损伤。
 * ★ 保留旧的「就地改 + 返回 undefined」契约；参数既兼容对象 `{impactJoules}` 也兼容裸数。
 */
export function applyPhysicalImpact(state, params = {}) {
  if (!state) return;
  const joules = typeof params === 'number' ? params : params.impactJoules;
  Object.assign(state, impactIn(state, joules));
}

/** 受损屏幕下的字符输入（rand 可选：传 Math.random 就恢复随机跳字）。 */
export function simulateDegradedTyping(state, inputText, rand) {
  return degradedTypingIn(state, inputText, rand);
}

/** 屏幕残损提示词（三档三句话，修前三档共用一句）。 */
export function generatePhysicalDamageDirectives(state) {
  return screenDamageDirectivesOf(state);
}

const PhysicalDamageTouchDegradationSimulator = {
  createInitialDamageState,
  applyPhysicalImpact,
  simulateDegradedTyping,
  generatePhysicalDamageDirectives
};

export default PhysicalDamageTouchDegradationSimulator;
