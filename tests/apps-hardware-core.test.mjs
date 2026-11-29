/* ========================================================
 * tests/apps-hardware-core.test.mjs — 硬件仿真内核判据
 * --------------------------------------------------------
 * 这组钉的是**「不表态」不许被读成「不正常」**与**状态不许只进不出**：
 *   ① 信号格读不到（null）不是 0 格：0 是「真没信号」，null 是「没量过」，
 *      两者一起当 0 就会把「没量过」说成「信号微弱」；
 *   ② WiFi 与蜂窝格无关：没蜂窝信号时 WiFi 照常上网，不许一起打成 No_Service；
 *   ③ 格数恢复后制式必须重算：修前会停在 No_Service，提示词还在说「无信号无法发送」；
 *   ④ 电源滞回区不表态时要**回显现值**：回显 false 就是让调用方误把省电关掉；
 *   ⑤ 告警不许只进不出：场强恢复后还在说「正脱离感应范围」。
 * ======================================================== */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CORE_PATH = path.join(ROOT, 'apps/hardware/hardware-core.js');
const read = (p) => fs.readFileSync(p, 'utf8');
const BANS = ['Date.now', 'new Date', 'Math.random', 'document', 'window', 'localStorage', 'sessionStorage', 'setTimeout', 'setInterval', 'fetch'];
const stripForPurity = (src) => src
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/(^|[^:\\])\/\/[^\n]*/g, '$1 ')
    .replace(/'(?:\\.|[^'\\\n])*'/g, "''")
    .replace(/"(?:\\.|[^"\\\n])*"/g, '""')
    .replace(/`(?:\\.|[^`\\])*`/g, '``');
let C;
test('hardware-P0. 载入内核与关键判定面', async () => {
    C = await import('../apps/hardware/hardware-core.js');
    for (const k of ['networkTypeFor', 'applyEnvironment', 'promptDirectivesOf', 'powerModeOf', 'applyDrain', 'damageProfileOf', 'impactIn', 'rssiUpdateIn', 'thermoStep', 'dynamicDrainStep']) {
        assert.equal(typeof C[k], 'function', '缺导出：' + k);
    }
});
test('hardware-P1. 内核零时间零随机零宿主', () => {
    const pure = stripForPurity(read(CORE_PATH));
    const hits = BANS.filter((b) => pure.includes(b));
    assert.deepEqual(hits, [], '内核里出现被禁符号：' + hits.join(', '));
});
test('hardware-P2. 内核只 import config 共享纯函数（不引宿主、不引兄弟模块）', () => {
    const imports = [...read(CORE_PATH).matchAll(/from\s+'([^']+)'/g)].map((m) => m[1]);
    assert.ok(imports.length > 0, '至少引一份共享取值门（config/num-gate.js）');
    for (const p of imports) assert.match(p, /^\.\.\/\.\.\/config\//, '越界 import：' + p);
    assert.ok(imports.includes('../../config/num-gate.js'), '★ 数值取值门必须引共享那一份，不在内核里重写');
});
/* ═══════════ B 组 · 行为 ═══════════ */
test('hardware-B1. 信号 → 制式的四条规则（WiFi 无关 / null 不表态 / 0 格无服务 / 陈旧回默认）', () => {
    assert.equal(C.networkTypeFor(4, 'WiFi_6E'), 'WiFi_6E');
    assert.equal(C.networkTypeFor(0, 'WiFi_6E'), 'WiFi_6E', '★ 蜂窝 0 格不影响 WiFi（修前一起被打成 No_Service）');
    assert.equal(C.networkTypeFor(null, '5G_NR'), '5G_NR', '★ 没量过不动制式');
    assert.equal(C.networkTypeFor(0, '5G_NR'), 'No_Service');
    assert.equal(C.networkTypeFor(2, '5G_NR'), '2G_EDGE');
    assert.equal(C.networkTypeFor(3, '5G_NR'), '5G_NR');
    assert.equal(C.networkTypeFor(4, 'No_Service'), '4G_LTE', '★ 陈旧 No_Service 回默认 4G（修前停在 No_Service）');
    assert.equal(C.networkTypeFor(4, 'bogus'), '4G_LTE', '脏制式不许当制式用');
    assert.equal(C.networkTypeFor(5, undefined), '4G_LTE', '不凭空宣称 5G');
});
test('hardware-B2. 信号格归一：读不到返 null，不是 0', () => {
    assert.equal(C.clampCellBars(undefined), null);
    assert.equal(C.clampCellBars(null), null);
    assert.equal(C.clampCellBars(''), null);
    assert.equal(C.clampCellBars('x'), null);
    assert.equal(C.clampCellBars(0), 0, '★ 0 是「真没信号」，不得变成 null');
    assert.equal(C.clampCellBars(2.7), 2);
    assert.equal(C.clampCellBars(9), 5);
    assert.equal(C.clampCellBars(-3), 0);
    assert.equal(C.clampCellBars(' '), null, '★ 空格不是 0 格（弱口径会把空格读成 0，误报「真没信号」）');
    assert.equal(C.clampCellBars('5'), 5, '数字字符串必须如实出数（门不得关成谁都取不到）');
});
test('hardware-B3. 「没量过」不许说成「信号微弱」', () => {
    assert.equal(C.promptDirectivesOf({ networkType: '4G_LTE', signalBars: null }), '', '★ 格数读不到就闭嘴');
    assert.ok(C.promptDirectivesOf({ networkType: 'No_Service', signalBars: null }).includes('无信号'));
    assert.ok(C.promptDirectivesOf({ networkType: '4G_LTE', signalBars: 1 }).includes('信号微弱'));
    assert.equal(C.promptDirectivesOf({ networkType: '4G_LTE', signalBars: 4, batteryLevel: null }), '', '★ 电量读不到不许报低电');
    assert.ok(C.promptDirectivesOf({ networkType: '4G_LTE', signalBars: 4, batteryLevel: 8 }).includes('极度低电量'));
    assert.ok(C.promptDirectivesOf({ networkType: '4G_LTE', signalBars: 4, motionState: 'violent_impact' }).includes('剧烈震落'));
});
test('hardware-B4. 环境推进返新状态，且格数恢复后制式重算', () => {
    const prev = { signalBars: 0, networkType: 'No_Service', batteryLevel: 50, motionState: 'stationary' };
    const snap = JSON.stringify(prev);
    const next = C.applyEnvironment(prev, { signalBars: 4 }, 1000);
    assert.equal(JSON.stringify(prev), snap, '不许改入参（会污染同一构造里的共享对象）');
    assert.notEqual(next, prev);
    assert.equal(next.networkType, '4G_LTE', '★ 修复了「格数回来、读数还说无服务」');
    assert.equal(next.updatedAt, 1000, '时间由参数给');
    assert.equal(C.applyEnvironment(prev, {}, null).updatedAt, null, '读不到钟就是 null，不拿墙钟顶替');
});
test('hardware-B5. 电源档位：滞回区不表态就回显现值，插电不进超省电', () => {
    const cur = { powerSaveMode: true, ultraPowerSaveMode: true };
    assert.equal(C.powerTargetOf(25, false), null, '21..30% 是滞回区，不表态');
    const hold = C.powerModeOf(25, false, cur);
    assert.equal(hold.changed, false);
    assert.equal(hold.powerSaveMode, true, '★ 回显现值：忽略 changed 也不会误关省电');
    assert.equal(hold.ultraPowerSaveMode, true, '★ 同上（修前回显 false，调用方一写就把模式关了）');
    const dead = C.powerModeOf(null, false, cur);
    assert.equal(dead.powerSaveMode, true, '电量读不到也不擅自改档');
    const plug = C.powerModeOf(10, true, {});
    assert.equal(plug.powerSaveMode, true);
    assert.equal(plug.ultraPowerSaveMode, false, '★ 插着电不进超省电（修前停在黑白极限模式）');
    const full = C.powerModeOf(60, false, cur);
    assert.equal(full.changed, true);
    assert.equal(full.powerSaveMode, false);
    assert.equal(full.ultraPowerSaveMode, false);
});
test('hardware-B6. 放电推进不改入参，且充电时温度照算', () => {
    const s = { batteryLevel: 50, temperatureCelsius: 30, powerSaveMode: false, ultraPowerSaveMode: false, isCharging: false };
    const snap = JSON.stringify(s);
    const c = C.applyDrain(s, { charging: true, chargerWatts: 60, elapsedMinutes: 30 }, 5000);
    assert.equal(JSON.stringify(s), snap, '不许改入参');
    assert.ok(c.batteryLevel > 50);
    assert.ok(c.temperatureCelsius > 30, '★ 充电时温度也推进（修前 class 直接 return，读数全停摆）');
    assert.equal(c.updatedAt, 5000);
    const low = C.applyDrain({ batteryLevel: 4, temperatureCelsius: 30 }, { elapsedMinutes: 60, activityType: 'STANDBY' }, 1);
    assert.equal(low.ultraPowerSaveMode, true);
    assert.equal(low.powerSaveMode, true);
    const nan = C.applyDrain({ batteryLevel: null }, { elapsedMinutes: 60 }, 2);
    assert.equal(nan.batteryLevel, null, '★ 电量读不到就不推进，不拿 0 顶替');
});
test('hardware-B7. 残损档位：认不出的一律按 mild，且记的是归一后的档位', () => {
    for (const bad of ['huge', 'MILD', 7, {}, [], null, undefined]) {
        const p = C.damageProfileOf(bad);
        assert.equal(p.healthStatus, 'mild', '★ 修前原样记下脏字符串，行为却按 mild —— 两份口径');
        assert.equal(p.cracksCount, 2);
        assert.equal(p.hasDeadZone, false);
    }
    const crit = C.damageProfileOf('critical');
    assert.equal(crit.cracksCount, 15);
    assert.equal(crit.hasDeadZone, true);
    assert.equal(crit.batteryDrainFactor, 5);
    assert.equal(crit.speakerStatic, true);
    assert.equal(C.damageProfileOf('mild').speakerStatic, false, '★ 修前是 undefined（序列化后字段直接消失）');
});
test('hardware-B8. 磕两次只一块死区，且句首不许插「触控跳击」', () => {
    let s = C.baseScreenDamageState();
    s = C.impactIn(s, 25);
    s = C.impactIn(s, 25);
    assert.equal(s.deadTouchZones.length, 1, '★ 修前每磕一次 push 一条同名区');
    assert.equal(s.crackSeverity, 100);
    assert.equal(C.impactIn(C.baseScreenDamageState(), 5).screenCracked, false, '轻碰不留痕');
    assert.equal(C.impactIn(C.baseScreenDamageState(), 12).crackSeverity, 25);
    const typed = C.degradedTypingIn({ screenCracked: true, crackSeverity: 80 }, 'ABCDEFGHIJ', () => 0);
    assert.ok(typed.startsWith('A'), '★ 第一个字不得被吞成误触标记：' + typed);
    assert.ok(typed.includes('[触控跳击]'));
    assert.equal(C.degradedTypingIn({ screenCracked: true, crackSeverity: 30 }, 'ABCDEF'), 'ABCDEF', '裂纹不重不跳字');
    assert.equal(C.degradedTypingIn({ screenCracked: true, crackSeverity: 80 }, 'ABCDEFGHIJ'), C.degradedTypingIn({ screenCracked: true, crackSeverity: 80 }, 'ABCDEFGHIJ'), '★ 默认确定性：两次结果逐字相同');
});
test('hardware-B9. 外设告警：同一设备不刷屏，场强恢复就清告警', () => {
    let b = C.baseBleMatrixState();
    b = C.registerDeviceIn(b, { deviceId: 'e1', name: '剧情耳机', deviceType: 'EARPHONE', rssi: -55, battery: 80 });
    b = C.rssiUpdateIn(b, 'e1', -90);
    assert.equal(b.proximityAlerts.length, 1);
    b = C.rssiUpdateIn(b, 'e1', -88);
    assert.equal(b.proximityAlerts.length, 1, '★ 同一设备只一条（修前每跌一次 push 一条）');
    b = C.rssiUpdateIn(b, 'e1', -55);
    assert.equal(b.proximityAlerts.length, 0, '★ 场强恢复就清告警（修前只进不出，提示词永远说在脱离）');
    assert.ok(!C.bleDirectivesOf(b).includes('正脱离'));
    const weak = C.rssiUpdateIn(b, 'e1', -92);
    assert.ok(C.bleDirectivesOf(weak).includes('正脱离'));
    let noBt = C.baseBleMatrixState();
    noBt.isBluetoothEnabled = false;
    assert.equal(C.bleDirectivesOf(noBt), '', '蓝牙关了就不说外设');
});
test('hardware-B10. 无线扫描：location 给数字也不抛（修前 .includes 直接炸）', () => {
    const scan = C.wirelessScanOf(50, 1000);
    assert.equal(scan.location, '50');
    assert.equal(scan.apCount, 2);
    assert.equal(scan.scannedAt, 1000);
    assert.equal(C.wirelessAccessPointsOf('cafe').length, 3);
    assert.equal(C.wirelessAccessPointsOf('office').length, 3);
    assert.equal(C.wirelessAccessPointsOf(null).length, 2);
    assert.deepEqual(C.wirelessScanOf('street', 1).accessPoints, C.wirelessScanOf('street', 2).accessPoints, '同一地点两份 AP 表逐字相同');
});
test('hardware-B11. 热力学：0 负载不当 0.2，断电标记可复位', () => {
    const t0 = C.baseThermoState();
    const idle = C.thermoStep(t0, { cpuLoad: 0, ambientTempC: 22 });
    const busy = C.thermoStep(t0, { cpuLoad: 0.2, ambientTempC: 22 });
    assert.ok(idle.currentTempC < busy.currentTempC, '★ 0 负载更凉（修前 `|| 0.2` 把两者算成一样）');
    const frozen = C.thermoStep({ currentTempC: 20, batteryLevel: 40, isPowerCutOff: false }, { cpuLoad: 0, ambientTempC: -10 });
    assert.equal(frozen.batteryLevel, 1);
    assert.equal(frozen.isPowerCutOff, true);
    const warm = C.thermoStep({ currentTempC: 20, batteryLevel: 40, isPowerCutOff: true }, { cpuLoad: 0, ambientTempC: 20 });
    assert.equal(warm.isPowerCutOff, false, '★ 回温必须复位（修前一旦 true 就永真）');
    const hot = C.thermoStep({ currentTempC: 41, batteryLevel: 40, isPowerCutOff: false }, { cpuLoad: 1, ambientTempC: 35 });
    assert.equal(hot.isThrottling, true);
});
test('hardware-B12. 动态耗电：亮度 0 是最暗，不是「没填」', () => {
    const base = { batteryLevel: 80, isLowPowerModeActive: false };
    const dark = C.dynamicDrainStep(base, { elapsedMinutes: 60, screenBrightness: 0, activeAppCount: 1 });
    const bright = C.dynamicDrainStep(base, { elapsedMinutes: 60, screenBrightness: 0.6, activeAppCount: 1 });
    assert.ok(dark.batteryLevel > bright.batteryLevel, '★ 亮度 0 必须更省电（修前 `|| 0.6` 把两者算成一样）');
    const many = C.dynamicDrainStep(base, { elapsedMinutes: 60, screenBrightness: 0.5, activeAppCount: 10 });
    assert.ok(many.batteryLevel < bright.batteryLevel);
    const plug = C.plugInOf({ batteryLevel: 10, isLowPowerModeActive: true }, true);
    assert.equal(plug.batteryLevel, 35);
    assert.equal(plug.isLowPowerModeActive, false, '快充到 35% 要退出低功耗');
});
/* ═══════════ N 组 · 破坏副本（落 tests/.neg-*，不污染 apps/ 扫描面） ═══════════ */
const NEG_DIRS = [];
function negCopy(name, pairs) {
    let src = read(CORE_PATH);
    for (const [from, to] of pairs) {
        const n = src.split(from).length - 1;
        assert.equal(n, 1, '破坏锚必须恰中一次：' + from.slice(0, 40));
        src = src.replace(from, to);
    }
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rp-neg-hardware-'));
    NEG_DIRS.push(dir);
    fs.mkdirSync(path.join(dir, 'apps', 'hardware'), { recursive: true });
    fs.symlinkSync(path.join(ROOT, 'config'), path.join(dir, 'config'), 'dir');
    const abs = path.join(dir, 'apps', 'hardware', name);
    fs.writeFileSync(abs, src, 'utf8');
    return pathToFileURL(abs).href + '?v=1';
}
process.on('exit', () => {
    for (const dir of NEG_DIRS) {
        try { fs.unlinkSync(path.join(dir, 'config')); } catch (_e) { /* 已清 */ }
        try { fs.rmSync(dir, { recursive: true, force: true }); } catch (_e) { /* 已清 */ }
    }
});
test('hardware-N1. 破坏副本：陈旧 No_Service 不重算 → B1 必转红', async () => {
    const href = negCopy('hardware-core.__neg1__.js', [[
        '    if (pref && pref !== NETWORK_TYPE.NO_SERVICE) return pref;',
        '    if (pref) return pref;'
    ]]);
    const N = await import(href);
    assert.equal(C.networkTypeFor(4, 'No_Service'), '4G_LTE');
    assert.equal(N.networkTypeFor(4, 'No_Service'), 'No_Service', '★ 破坏后格数回来了读数还在说无服务');
});
test('hardware-N2. 破坏副本：滞回区回显 false → B5 必转红', async () => {
    const href = negCopy('hardware-core.__neg2__.js', [[
        '    if (!target) return { changed: false, powerSaveMode: curSave, ultraPowerSaveMode: curUltra };',
        '    if (!target) return { changed: false, powerSaveMode: false, ultraPowerSaveMode: false };'
    ]]);
    const N = await import(href);
    const cur = { powerSaveMode: true, ultraPowerSaveMode: true };
    assert.equal(C.powerModeOf(25, false, cur).powerSaveMode, true);
    assert.equal(N.powerModeOf(25, false, cur).powerSaveMode, false, '★ 破坏后调用方一写就把省电关了');
});
test('hardware-N3. 破坏副本：死区不去重 → B8 必转红', async () => {
    const href = negCopy('hardware-core.__neg3__.js', [[
        '        if (!out.deadTouchZones.some((z) => plain(z) && z.zoneName === DEAD_ZONE_SEND.zoneName)) {',
        '        if (true) {'
    ]]);
    const N = await import(href);
    let a = N.baseScreenDamageState();
    a = N.impactIn(a, 25);
    a = N.impactIn(a, 25);
    assert.equal(a.deadTouchZones.length, 2, '★ 破坏后磕两次记两个同名区');
});
test('hardware-N4. 破坏副本：往核心里写回 Date.now → P1 必转红', () => {
    const hits = BANS.filter((b) => stripForPurity(read(CORE_PATH) + '\nexport const bad = () => Date.now();\n').includes(b));
    assert.ok(hits.includes('Date.now'));
});
