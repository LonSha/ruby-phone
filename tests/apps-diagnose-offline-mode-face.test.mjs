/* ============================================================
 * tests/apps-diagnose-offline-mode-face.test.mjs — R27-X16 判据（离线模式·只读分级 + 待发队列）
 * 判据取向：三档并集=总数 · 离线具名不可用 · 在线无阻塞 · 读不到≠断网（负控制）·
 *   待发队列 FIFO 且纯函数 · 视图真接线。
 * ============================================================ */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
    NETWORK_FEATURES, OFFLINE_TIERS, normalizeConnectivity,
    offlineModeFace, enqueueOfflineOp, drainOfflineQueue, offlineModeSelfCheck
} from '../apps/diagnose/offline-mode-face.js';

test('自检无问题', () => {
    assert.deepEqual(offlineModeSelfCheck().problems, []);
});

test('离线：三档并集 = 功能总数，且各档都非空', () => {
    const f = offlineModeFace('offline');
    assert.equal(f.state, 'offline');
    assert.equal(f.canDo.length + f.degraded.length + f.cannotDo.length, NETWORK_FEATURES.length);
    assert.ok(f.canDo.length > 0 && f.degraded.length > 0 && f.cannotDo.length > 0);
});

test('离线：必须联网功能被具名（不是一句「坏了」）', () => {
    const f = offlineModeFace('offline');
    assert.ok(f.cannotDo.includes('微信收发消息'));
    assert.ok(f.cannotDo.includes('云端备份'));
    assert.ok(f.canDo.includes('日记'));
    assert.ok(f.degraded.includes('地图导航'));
});

test('在线：无不可用 / 无降级（负控制）', () => {
    const f = offlineModeFace('online');
    assert.equal(f.state, 'online');
    assert.equal(f.cannotDo.length, 0);
    assert.equal(f.degraded.length, 0);
    assert.equal(f.canDo.length, NETWORK_FEATURES.length);
});

test('读不到联网状态 → unknown，且不臆断为断网', () => {
    const f = offlineModeFace(null);
    assert.equal(f.state, 'unknown');
    assert.match(f.line, /读不到|不臆断/);
    assert.doesNotMatch(f.line, /^离线/);
    /* 非 online/offline 的脏值也归 unknown。 */
    assert.equal(offlineModeFace('wifi?').state, 'unknown');
    assert.equal(normalizeConnectivity('OFFLINE'), 'offline');
    assert.equal(normalizeConnectivity(''), 'unknown');
});

test('待发队列：按入队顺序补发（FIFO），且 enqueue 不改入参（纯函数）', () => {
    const base = [];
    const q1 = enqueueOfflineOp(base, { id: 'a', label: 'A' });
    const q2 = enqueueOfflineOp(q1, { id: 'b', label: 'B' });
    assert.equal(base.length, 0, 'enqueue 不能改原数组');
    assert.equal(q1.length, 1);
    assert.equal(q2.length, 2);
    const d = drainOfflineQueue(q2);
    assert.deepEqual(d.order, ['A', 'B']);
    assert.equal(d.count, 2);
    assert.equal(d.remaining.length, 0);
    /* 非法 op 不入队。 */
    assert.equal(enqueueOfflineOp(q2, null).length, 2);
    assert.equal(enqueueOfflineOp(q2, { label: '无 id' }).length, 2);
});

test('档位闭集：每个登记功能 tier 都属于三档', () => {
    const allowed = Object.values(OFFLINE_TIERS);
    for (const f of NETWORK_FEATURES) {
        assert.ok(allowed.includes(f.tier), f.id + ' 的 tier 非法：' + f.tier);
    }
});

test('视图真接线：离线卡 + 消费 face + 自检 + data-offline-state', () => {
    const view = readFileSync(new URL('../apps/diagnose/diagnose-view.js', import.meta.url), 'utf8');
    assert.match(view, /from '\.\/offline-mode-face\.js'/);
    assert.match(view, /offlineModeFace\(conn\)/);
    assert.match(view, /data-offline-state=/);
    assert.match(view, /_offlineModeHtml/);
    assert.match(view, /offlineModeSelfCheck\(\)/);
});