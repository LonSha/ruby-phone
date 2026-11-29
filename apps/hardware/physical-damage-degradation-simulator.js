/* ============================================================
 * physical-damage-degradation-simulator.js — [v4.138.0 · V21-R16]
 * 手机物理残损、触控失灵与硬件退化拟真机 (Physical Damage Degradation Simulator)
 * ------------------------------------------------------------
 * 1. 剧情遭遇战斗或跌落后的屏幕像素裂纹拟真 (Pixel Screen Cracks Overlay)
 * 2. 局部触控死区与幽灵误触 (Touch Blind Spots & Ghost Touches)
 * 3. 扬声器杂音杂波与电池异常放电 (Hardware Degradation Artifacts)
 * ------------------------------------------------------------
 * 【内核化】档位表与叙述句已搬进 hardware-core.js 的 damageProfileOf。
 *   修前 `healthStatus: damageLevel` 原样记下调用方传的脏字符串，而档位却按 mild 走——
 *   「记的状态」与「实际行为」两份口径；内核改为一律按归一后的档位记。
 * ============================================================ */
import { damageProfileOf } from './hardware-core.js';

export function applyPhysicalDamage(currentState = {}, damageLevel = 'mild') {
    return damageProfileOf(damageLevel);
}

export const simulatePhysicalDegradation = applyPhysicalDamage;
