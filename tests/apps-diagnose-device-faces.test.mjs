/* ============================================================
 * tests/apps-diagnose-device-faces.test.mjs — R27-O5 / R27-O7
 * 「引擎有了、面没有」第一次被接上：硬件面 / 网络面
 * ------------------------------------------------------------
 * 病灶（本轮实测）：`apps/hardware/` 9 件 1216 行、`apps/network/` 8 件 590 行，
 *   交互 0 / render 0 / 零个 `*View` —— 引擎全在，玩家面一个都没有。
 * 本件钉住三件事：
 *   ① 制式只走内核那一条梯子（信号 0/1/2/3 格 × 声明制式，逐档对）；
 *   ② 「读不到」绝不印成 0（电量 null ≠ 0%，信号 null ≠ 0 格）—— 这是本仓反复治的假读数；
 *   ③ 面真的接在诊断页上（源码判据 + 负控制），不是躺在模块里没人调。
 * ============================================================ */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { NETWORK_TYPE, HW_MOTION } from '../apps/hardware/hardware-core.js';
import { networkFace, hardwareFace, collectDeviceFaces } from '../apps/diagnose/device-faces.js';

const ROOT = path.resolve(import.meta.dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const row = (face, label) => face.rows.find((r) => r.label === label);

test('R27-O5-1 制式走内核梯子：0 格=无服务 / 1~2 格=2G / 3 格以上用声明制式', () => {
    const at = (bars, type) => networkFace({ signalBars: bars, networkType: type }, 1700000000000);
    assert.equal(at(0, NETWORK_TYPE.CELL_5G).state.networkType, NETWORK_TYPE.NO_SERVICE, '0 格必须落到无服务');
    assert.equal(at(1, NETWORK_TYPE.CELL_5G).state.networkType, NETWORK_TYPE.CELL_2G, '1 格物理上只能 2G');
    assert.equal(at(2, NETWORK_TYPE.CELL_5G).state.networkType, NETWORK_TYPE.CELL_2G, '2 格仍是 2G');
    assert.equal(at(4, NETWORK_TYPE.CELL_5G).state.networkType, NETWORK_TYPE.CELL_5G, '4 格用声明制式');
    /* 声明的制式是「无服务」这种陈旧值、信号已恢复 → 回默认 4G（内核这条支不许再错） */
    assert.equal(at(4, NETWORK_TYPE.NO_SERVICE).state.networkType, NETWORK_TYPE.CELL_4G);
    /* Wi-Fi 与蜂窝格无关：0 格也能是 Wi-Fi */
    assert.equal(at(0, NETWORK_TYPE.WIFI).state.networkType, NETWORK_TYPE.WIFI, 'Wi-Fi 不许被蜂窝格打成无服务');
});

test('R27-O5-2 信号格读不到 ≠ 0 格：不动制式，行上如实写原因', () => {
    const f = networkFace({ networkType: NETWORK_TYPE.CELL_5G }, null);
    const r = row(f, '信号格数');
    assert.equal(r.ok, false, '读不到必须 ok=false');
    assert.equal(r.value, '', '读不到不许给值');
    assert.ok(String(r.why).length > 0, '读不到必须写原因');
    assert.equal(f.state.networkType, NETWORK_TYPE.CELL_5G, '格数读不到不许把制式打回无服务');
    assert.equal(f.state.signalBars, null, '状态里就是 null，不许补 0');
});

test('R27-O7-1 电量读不到 ≠ 0%：行上给原因，且不出现「0%」字样', () => {
    const f = hardwareFace({}, null);
    const r = row(f, '电量');
    assert.equal(r.ok, false);
    assert.equal(r.value, '');
    assert.ok(String(r.why).includes('电量'), '原因要指名是哪一项读不到');
    assert.ok(!String(f.line).includes('0%'), '总述里不许冒出 0%');
});

test('R27-O7-2 电源档位照内核三档 + 滞回：低电不充电进超省电，插着电只留省电', () => {
    assert.equal(row(hardwareFace({ batteryLevel: 4, charging: false }, null), '电源档位').value, '超省电');
    assert.equal(row(hardwareFace({ batteryLevel: 4, charging: true }, null), '电源档位').value, '省电',
        '插着电还说「濒临关机」是假故障，只留省电');
    assert.equal(row(hardwareFace({ batteryLevel: 12, charging: false }, null), '电源档位').value, '省电');
    assert.equal(row(hardwareFace({ batteryLevel: 80, charging: false }, null), '电源档位').value, '正常');
});

test('R27-O7-3 运动状态：冲击优先于一般移动，都没声明就是静止', () => {
    assert.equal(hardwareFace({ impactDetected: true, isMoving: true }, null).state.motionState, HW_MOTION.VIOLENT_IMPACT);
    assert.equal(hardwareFace({ isMoving: true }, null).state.motionState, HW_MOTION.WALKING);
    assert.equal(hardwareFace({}, null).state.motionState, HW_MOTION.STATIONARY);
});

test('R27-O5-3 热点扫描是纯函数：同地点两次逐字相同，cafe 多一台且带「可破」那一台', () => {
    const a = networkFace({ location: 'street' }, 1);
    const b = networkFace({ location: 'street' }, 1);
    assert.deepEqual(a.rows.map((r) => r.label + '|' + r.value), b.rows.map((r) => r.label + '|' + r.value),
        '同一地点两次扫描必须逐字相同（AP 表是常量，不是随机）');
    const street = a.rows.filter((r) => r.label.startsWith('· ')).length;
    const cafe = networkFace({ location: 'cafe' }, 1).rows.filter((r) => r.label.startsWith('· ')).length;
    assert.equal(street, 2);
    assert.equal(cafe, 3, 'cafe/office 多一台 Staff_Private_CamLink');
});

test('R27-O5/O7-4 行结构纪律：ok=true 必有值、ok=false 必有原因（两面逐行都成立）', () => {
    for (const faces of [collectDeviceFaces({}, null), collectDeviceFaces({ batteryLevel: 55, signalBars: 3, location: 'office' }, 7)]) {
        for (const key of ['network', 'hardware']) {
            const face = faces[key];
            assert.ok(typeof face.line === 'string' && face.line.length > 0, key + ' 必须有一行总述');
            assert.ok(Array.isArray(face.rows) && face.rows.length >= 4, key + ' 至少四行读数');
            for (const r of face.rows) {
                assert.ok(String(r.label || '').length > 0, key + ' 行必须有 label');
                if (r.ok === true) assert.ok(String(r.value || '').length > 0, key + ' 的「' + r.label + '」ok=true 却没有值');
                else assert.ok(String(r.why || '').length > 0, key + ' 的「' + r.label + '」读不到却没写原因');
            }
        }
    }
});

test('R27-O5/O7-5 面真的接在诊断页上（源码判据 + 负控制：拆掉接线就红）', () => {
    const view = read('apps/diagnose/diagnose-view.js');
    const data = read('apps/diagnose/diagnose-data.js');
    assert.match(view, /_networkFaceHtml\(pkg\)\s*\{/, '视图缺网络面方法');
    assert.match(view, /_hardwareFaceHtml\(pkg\)\s*\{/, '视图缺硬件面方法');
    const WIRE = /this\._networkFaceHtml\(pkg\)[\s\S]{0,200}?this\._hardwareFaceHtml\(pkg\)/;
    assert.match(view, WIRE, '两张卡必须都被 push 进渲染');
    assert.match(data, /networkFace: deviceNetSc, hardwareFace: deviceHwSc/, '诊断包必须带这两面');
    /* 负控制：拆掉卡片接线，判据必须转红 */
    assert.doesNotMatch(view.replace("this._networkFaceHtml(pkg) + '</section>');", "'');"), WIRE,
        '拆掉网络卡判据仍绿 = 判据在假绿');
});
