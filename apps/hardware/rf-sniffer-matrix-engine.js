/* ============================================================
 * rf-sniffer-matrix-engine.js — [v4.138.0 · V21-R11]
 * 无线电磁基站与黑客 Wi-Fi 嗅探机 (RF Sniffer Matrix Engine)
 * ------------------------------------------------------------
 * 1. 拟真电磁信道扫描与隐藏 SSID 探测 (RF Signal & SSID Probe)
 * 2. 密码握手包抓取与黑客解密 (Handshake Capture & Decryptor)
 * 3. 关联地理位置动态呈现无线网络 (Location-Bound Network Matrix)
 * ------------------------------------------------------------
 * 【内核化】AP 表与扫描结果已搬进 hardware-core.js；本文件只剩取钟。
 *   修前 `currentLocation.includes(...)` 在调用方（device-runtime 的 action('rfScan')）
 *   传的是 `rangeMeters`（数字 50）时会抛 TypeError —— 嗅探操作每次都是「失败」，
 *   而错误文字是「currentLocation.includes is not a function」，看不出参数错位。
 *   内核用 `String(location ?? 'street')` 收口。
 * ============================================================ */
import { wirelessScanOf } from './hardware-core.js';

export function scanWirelessEnvironment(currentLocation = 'street') {
    return wirelessScanOf(currentLocation, Date.now());
}
