/* tests/apps-network-connectivity-face.test.mjs — R28-BO5 网络连接可玩面
 * 覆盖六件事（连接列表/Wi-Fi 开关/测速/离线降级/诊断/历史）+ 六条纪律 + 弱信号仿真器真接线。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
    CONNECTIVITY_VERSION,
    CONN_TYPES,
    SPEED_TIERS,
    HISTORY_CAP,
    createNetState,
    normalizeNetState,
    cellularOf,
    listConnections,
    saveNetwork,
    forgetNetwork,
    setWifi,
    connectWifi,
    disconnectWifi,
    recordSpeedTest,
    speedSummaryOf,
    degradationOf,
    diagnose,
    historyOf,
    netLine,
    connectivitySelfCheck
} from '../apps/network/connectivity-face.js';

const FACE = new URL('../apps/network/connectivity-face.js', import.meta.url);
const SIM = new URL('../apps/network/radio-cellular-weak-signal-sim.js', import.meta.url);
const MOUNT = new URL('../phone/domain-engines-mount.js', import.meta.url);

function known() {
    return [
        { ssid: 'HOME', secured: true, password: 'pw' },
        { ssid: 'CAFE', secured: false }
    ];
}
function base(spec) {
    return createNetState(Object.assign({ wifiEnabled: true, known: known() }, spec));
}
const CELL_OK = { bars: 4, networkType: '5G', isOnline: true };
const CELL_NONE = { bars: 0, networkType: 'NoService', isOnline: false };

test('BO5-1 自检没有遗留问题', () => {
    const report = connectivitySelfCheck();
    assert.equal(report.ok, true, '自检问题：' + JSON.stringify(report.problems));
    assert.deepEqual(report.problems, []);
    assert.match(report.line, /网络：/);
});

test('BO5-2 常量闭集', () => {
    assert.equal(CONNECTIVITY_VERSION, 1);
    assert.deepEqual([...CONN_TYPES], ['wifi', 'cellular', 'none']);
    assert.deepEqual({ ...SPEED_TIERS }, { good: 30, fair: 5 });
    assert.equal(HISTORY_CAP, 20);
});

test('BO5-3 空状态：一个网都没存过，测速说没测过', () => {
    const empty = createNetState();
    assert.equal(empty.wifiEnabled, true);
    assert.deepEqual(empty.known, []);
    assert.equal(empty.connected, '');
    assert.equal(speedSummaryOf(empty).reason, 'no-tests');
    assert.match(speedSummaryOf(empty).line, /还没测过|不拿 0 Mbps 冒充/);
    assert.equal(historyOf(empty).line, '历史：还没有事件');
});

test('BO5-4 连接列表：存过的网逐条列出，蜂窝单独一条，当前连接标出来', () => {
    const view = listConnections(base({ connected: 'HOME' }), CELL_OK);
    assert.equal(view.wifiCount, 2);
    assert.equal(view.rows.length, 3);
    assert.equal(view.connected, 'HOME');
    assert.equal(view.rows.find((r) => r.id === 'HOME').connected, true);
    assert.equal(view.rows.find((r) => r.id === 'CAFE').connected, false);
    const cell = view.rows.find((r) => r.type === 'cellular');
    assert.equal(cell.connected, false, 'Wi-Fi 连着时蜂窝不算当前连接');
    assert.equal(cell.bars, 4);
    assert.match(view.line, /已连 HOME/);
});

test('BO5-5 连接列表：没连 Wi-Fi 时有蜂窝就走蜂窝，都没有就说未联网', () => {
    assert.match(listConnections(base(), CELL_OK).line, /走蜂窝/);
    assert.match(listConnections(base(), CELL_NONE).line, /未联网/);
    assert.equal(listConnections(base(), CELL_OK).rows.find((r) => r.type === 'cellular').connected, true);
});

test('BO5-6 存网：没名字、重名、加密没密码三种拒收分开', () => {
    assert.equal(saveNetwork(base(), {}).reason, 'ssid-required');
    assert.equal(saveNetwork(base(), { ssid: 'HOME', secured: true, password: 'x' }).reason, 'duplicate-ssid');
    assert.equal(saveNetwork(base(), { ssid: 'NEW', secured: true }).reason, 'password-required');
    const ok = saveNetwork(base(), { ssid: 'NEW', secured: true, password: 'k', at: 5 });
    assert.equal(ok.ok, true);
    assert.equal(ok.state.known.length, 3);
    assert.equal(ok.receipt.secured, true);
    assert.equal(ok.state.history[0].kind, 'save');
    assert.equal(ok.state.history[0].at, 5);
    const open = saveNetwork(base(), { ssid: 'OPEN', secured: false });
    assert.equal(open.ok, true, '开放网不需要密码');
});

test('BO5-7 忘网：不存在的明说；忘掉正连着的那个必须一并断连', () => {
    assert.equal(forgetNetwork(base(), 'NOPE').reason, 'not-found');
    const connected = connectWifi(base(), 'HOME').state;
    const out = forgetNetwork(connected, 'HOME', 8);
    assert.equal(out.ok, true);
    assert.equal(out.wasConnected, true);
    assert.equal(out.state.connected, '');
    assert.equal(out.state.known.length, 1);
    assert.equal(out.state.history.at(-1).kind, 'forget');
    assert.match(out.state.history.at(-1).detail, /一并断开/);
    const idle = forgetNetwork(base(), 'CAFE');
    assert.equal(idle.state.connected, '');
    assert.match(idle.state.history[0].detail, /未连接状态忘掉/);
});

test('BO5-8 Wi-Fi 开关：关掉一定断连并留事件，重复开关要点名', () => {
    assert.equal(setWifi(base(), true).reason, 'already-on');
    assert.equal(setWifi(base({ wifiEnabled: false }), false).reason, 'already-off');
    const connected = connectWifi(base(), 'HOME').state;
    const off = setWifi(connected, false, 7);
    assert.equal(off.ok, true);
    assert.equal(off.dropped, true);
    assert.equal(off.state.connected, '');
    assert.equal(off.receipt.droppedConnection, 'HOME');
    assert.equal(off.state.history.at(-1).kind, 'wifi-off');
    assert.match(off.state.history.at(-1).detail, /断开 HOME/);
    const on = setWifi(base({ wifiEnabled: false }), true, 9);
    assert.equal(on.ok, true);
    assert.equal(on.state.history[0].kind, 'wifi-on');
    assert.equal(on.state.known.length, 2, '开关不影响存过的网');
});

test('BO5-9 连网：四道闸依次判，任一不过都不改状态', () => {
    assert.equal(connectWifi(base({ wifiEnabled: false }), 'HOME').reason, 'radio-off');
    assert.equal(connectWifi(base(), 'GHOST').reason, 'not-found');
    const locked = createNetState({ known: [{ ssid: 'LOCK', secured: true }] });
    assert.equal(connectWifi(locked, 'LOCK').reason, 'password-missing');
    const ok = connectWifi(base(), 'HOME', 6);
    assert.equal(ok.ok, true);
    assert.equal(ok.state.connected, 'HOME');
    assert.equal(ok.state.history[0].kind, 'connect');
    assert.equal(connectWifi(ok.state, 'HOME').reason, 'already-connected');
});

test('BO5-10 断网：没连着就明说，连着的断开要报出从哪一个断的', () => {
    assert.equal(disconnectWifi(base()).reason, 'not-connected');
    const connected = connectWifi(base(), 'CAFE').state;
    const out = disconnectWifi(connected, 3);
    assert.equal(out.ok, true);
    assert.equal(out.from, 'CAFE');
    assert.equal(out.state.connected, '');
    assert.equal(out.state.history.at(-1).kind, 'disconnect');
});

test('BO5-11 测速：读数不合法就拒收，延迟读不到留未知', () => {
    assert.equal(recordSpeedTest(base(), {}).reason, 'bad-reading');
    assert.equal(recordSpeedTest(base(), { downMbps: 0, upMbps: 10 }).reason, 'bad-reading');
    assert.equal(recordSpeedTest(base(), { downMbps: 10, upMbps: -1 }).reason, 'bad-reading');
    const ok = recordSpeedTest(base(), { downMbps: 42, upMbps: 8, at: 9 });
    assert.equal(ok.ok, true);
    assert.equal(ok.tier, 'good');
    assert.equal(ok.receipt.downMbps, 42);
    assert.equal(ok.state.tests[0].latencyMs, null);
    assert.equal(ok.state.history[0].kind, 'speed-test');
    assert.match(speedSummaryOf(ok.state).line, /延迟未知/);
});

test('BO5-12 测速读数：最后一次 / 最好一次 / 次数 / 档位', () => {
    const first = recordSpeedTest(base(), { downMbps: 42, upMbps: 8, latencyMs: 20, at: 9 });
    const second = recordSpeedTest(first.state, { downMbps: 3, upMbps: 1, at: 10 });
    const summary = speedSummaryOf(second.state);
    assert.equal(summary.count, 2);
    assert.equal(summary.last.downMbps, 3);
    assert.equal(summary.best.downMbps, 42);
    assert.equal(summary.tier, 'poor');
    assert.match(summary.line, /共 2 次/);
    assert.equal(recordSpeedTest(base(), { downMbps: 30, upMbps: 5 }).tier, 'good');
    assert.equal(recordSpeedTest(base(), { downMbps: 5, upMbps: 1 }).tier, 'fair');
    assert.equal(recordSpeedTest(base(), { downMbps: 4.9, upMbps: 1 }).tier, 'poor');
});

test('BO5-13 降级：联网正常分「连 Wi-Fi」与「走蜂窝」两种因', () => {
    const wifi = degradationOf(connectWifi(base(), 'HOME').state, CELL_NONE);
    assert.equal(wifi.degraded, false);
    assert.equal(wifi.cause, 'wifi');
    assert.deepEqual(wifi.blocked, []);
    const cell = degradationOf(base(), CELL_OK);
    assert.equal(cell.degraded, false);
    assert.equal(cell.cause, 'cellular');
    assert.match(cell.line, /走 5G/);
});

test('BO5-14 降级：没开 Wi-Fi / 没信号 / 开着没连 三因分开，且点名能用什么', () => {
    const radio = degradationOf(setWifi(base(), false).state, CELL_NONE);
    assert.equal(radio.degraded, true);
    assert.equal(radio.cause, 'radio-off');
    const noSignal = degradationOf(base(), CELL_NONE);
    assert.equal(noSignal.cause, 'no-signal');
    const noNet = degradationOf(base(), { bars: null });
    assert.equal(noNet.cause, 'no-network');
    assert.ok(noSignal.blocked.includes('云端同步'));
    assert.ok(noSignal.allowed.includes('本地记账'));
    assert.match(noSignal.line, /已降级/);
});

test('BO5-15 诊断：五件事都在、读不到算 unknown、有问题算 broken', () => {
    const healthy = diagnose(normalizeNetState({
        known: [{ ssid: 'HOME', secured: true, password: 'pw' }],
        connected: 'HOME',
        tests: [{ downMbps: 50, upMbps: 10, latencyMs: 10 }]
    }), CELL_OK);
    assert.equal(healthy.overall, 'healthy', JSON.stringify(healthy.items));
    assert.equal(healthy.items.length, 5);
    assert.equal(healthy.problems, 0);
    assert.match(healthy.line, /无问题/);
    const unknown = diagnose(base(), { bars: null });
    assert.equal(unknown.overall, 'partial');
    assert.equal(unknown.items.find((i) => i.id === 'signal').state, 'unknown');
    assert.match(unknown.line, /判不了/);
    const broken = diagnose(createNetState({ wifiEnabled: false }), CELL_NONE);
    assert.equal(broken.overall, 'broken');
    assert.ok(broken.problems >= 2);
    assert.match(broken.line, /项有问题/);
});

test('BO5-16 诊断：缺密码的网被点名，不混进「无问题」', () => {
    const locked = createNetState({ known: [{ ssid: 'LOCK', secured: true }, { ssid: 'OK', secured: false }] });
    const view = diagnose(locked, CELL_OK);
    const cred = view.items.find((i) => i.id === 'credentials');
    assert.equal(cred.state, 'problem');
    assert.match(cred.why, /LOCK/);
    assert.equal(view.overall, 'broken');
});

test('BO5-17 历史：按类计数、有上限、超出明说只留最近 N 条', () => {
    const connected = connectWifi(base(), 'HOME', 1).state;
    const off = setWifi(connected, false, 2).state;
    const view = historyOf(off);
    assert.equal(view.count, 2);
    assert.equal(view.counts.connect, 1);
    assert.equal(view.counts['wifi-off'], 1);
    assert.equal(view.counts.save, 0);
    assert.equal(view.capped, false);
    const many = [];
    for (let i = 0; i < HISTORY_CAP + 5; i++) many.push({ kind: 'connect', target: 'X', at: i });
    const capped = historyOf(normalizeNetState({ history: many }));
    assert.equal(capped.count, HISTORY_CAP);
    assert.equal(capped.capped, true);
    assert.match(capped.line, /只留最近 20 条/);
    assert.equal(capped.rows[capped.rows.length - 1].at, HISTORY_CAP + 4, '留下的是最近的那批');
});

test('BO5-18 归一：幽灵连接、脏测速、脏事件都不许留在账上', () => {
    const ghost = normalizeNetState({
        wifiEnabled: false,
        known: [{ ssid: 'A', secured: false }],
        connected: 'A'
    });
    assert.equal(ghost.connected, '', 'Wi-Fi 关着不可能连着');
    const notSaved = normalizeNetState({ known: [], connected: 'A' });
    assert.equal(notSaved.connected, '', '连着一个没存过的网是脏状态');
    const dirty = normalizeNetState({
        known: [
            { ssid: 'A', secured: false },
            { ssid: 'A', secured: true, password: 'dup' },
            { secured: false }
        ],
        tests: [{ downMbps: 0, upMbps: 1 }, { downMbps: 10, upMbps: 2 }, { downMbps: 5 }],
        history: [{ kind: 'connect', at: 1 }, { kind: 'nonsense' }, {}]
    });
    assert.equal(dirty.known.length, 1);
    assert.equal(dirty.known[0].secured, false, '同 ssid 留第一条');
    assert.equal(dirty.tests.length, 1);
    assert.equal(dirty.history.length, 1);
});

test('BO5-19 蜂窝读数：读不到就说读不到，不默认 4 格', () => {
    const none = cellularOf(null);
    assert.equal(none.bars, null);
    assert.equal(none.online, false);
    assert.match(none.label, /读数不可用/);
    const off = cellularOf({ bars: 0, networkType: 'NoService' });
    assert.equal(off.online, false);
    assert.match(off.label, /无服务/);
    const on = cellularOf({ bars: 3, networkType: '4G' });
    assert.equal(on.online, true);
    assert.equal(on.label, '蜂窝：4G · 3 格');
});

test('BO5-20 一行读数：连 Wi-Fi / 走蜂窝 / 未联网三种形态都说得清', () => {
    const connected = connectWifi(base(), 'HOME').state;
    assert.match(netLine(connected, CELL_NONE), /网络：Wi-Fi HOME/);
    assert.match(netLine(base(), CELL_OK), /蜂窝 5G 4 格/);
    const offline = netLine(setWifi(base(), false).state, CELL_NONE);
    assert.match(offline, /未联网/);
    assert.match(offline, /Wi-Fi 关/);
    assert.match(offline, /未测速/);
    const tested = recordSpeedTest(base(), { downMbps: 42, upMbps: 8 }).state;
    assert.match(netLine(tested, CELL_OK), /测速 42 Mbps（好）/);
});

test('BO5-21 弱信号仿真器真接线：构造期自检、连接账走面、隧道里降级为无信号', async () => {
    const face = readFileSync(FACE, 'utf8');
    assert.match(face, /export function connectivitySelfCheck/, '面必须自带自检');
    assert.match(face, /export function degradationOf/, '面必须导出降级读数');
    const sim = readFileSync(SIM, 'utf8');
    assert.match(sim, /from '\.\/connectivity-face\.js'/, '仿真器必须真的 import 连接面');
    assert.match(sim, /this\.connectivityCheck = connectivitySelfCheck\(\)/, '构造期跑一次面自检');
    assert.match(sim, /connectivityReading\(\)/, '必须给宿主一个读数入口');
    assert.match(sim, /netLine\(this\.netState, cellular\)/, '一行读数必须走面，不在仿真器里重算');
    const mount = readFileSync(MOUNT, 'utf8');
    assert.match(mount, /handle\.onNetworkReport/, '宿主必须真的挂上网络读数入口');
    assert.match(mount, /attachNetState/, '宿主必须能换掉连接账');

    const mod = await import('../apps/network/radio-cellular-weak-signal-sim.js');
    const instance = new mod.RadioCellularWeakSignalSim();
    assert.equal(instance.connectivityCheck.ok, true);
    const outdoor = instance.connectivityReading();
    assert.equal(outdoor.surfaceOk, true);
    assert.equal(outdoor.degradation.degraded, false);
    assert.equal(outdoor.connections.wifiCount, 0);
    instance.setRadioEnvironment('tunnel');
    const tunnel = instance.connectivityReading();
    assert.equal(tunnel.degradation.degraded, true);
    assert.equal(tunnel.degradation.cause, 'no-signal');
    const attached = instance.attachNetState({ known: [{ ssid: 'HOME', secured: true, password: 'pw' }] });
    assert.equal(attached.connections.wifiCount, 1);
});