/* ============================================================
 * tests/apps-settings-fact-visibility-face.test.mjs — R27-X14 判据（角色能看到什么·只读汇总）
 * 判据取向：默认态 / 全关=隐藏 / 开一机制=可见且只列该机制 / 畸形入参不臆断为隐藏 /
 *   可见+隐藏=类别总数 / 三种 line 不同形 / 视图真接线（消费记忆权限真源，不另设开关）。
 * ============================================================ */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
    MEMORY_FACT_APPS, MEMORY_CHANNELS, resolveFactPerms,
    factVisibilityFace, factVisibilitySelfCheck
} from '../apps/settings/fact-visibility-face.js';
import { SettingsApp } from '../apps/settings/settings-app.js';

const defaultsFn = (id) => {
    if (id === 'wechat') return { allowSummary: true, allowVector: true };
    if (id === 'wangxiang') return { allowSummary: true, allowTable: true, allowVector: true };
    return { allowSummary: false, allowTable: false, allowVector: false };
};

test('自检无问题', () => {
    assert.deepEqual(factVisibilitySelfCheck().problems, []);
});

test('闭集：6 类 × 3 机制（与 settings 记忆权限面板同一组 id/键）', () => {
    assert.equal(MEMORY_FACT_APPS.length, 6);
    assert.deepEqual(MEMORY_FACT_APPS.map((a) => a.id), ['wechat', 'weibo', 'diary', 'wangxiang', 'honey', 'phone_online']);
    assert.deepEqual(MEMORY_CHANNELS.map((c) => c.key), ['allowSummary', 'allowTable', 'allowVector']);
});

test('默认态：微信默认（总结+向量）可见、蜜语默认全关隐藏', () => {
    const f = factVisibilityFace({}, defaultsFn);
    const wechat = f.rows.find((r) => r.id === 'wechat');
    const honey = f.rows.find((r) => r.id === 'honey');
    assert.equal(wechat.visible, true);
    assert.deepEqual(wechat.channels, ['总结', '向量']);
    assert.equal(honey.visible, false);
    assert.equal(honey.line, '已对角色隐藏');
});

test('负控制：全关某 App 覆盖默认 → 隐藏', () => {
    const f = factVisibilityFace({ wechat: { allowSummary: false, allowTable: false, allowVector: false } }, defaultsFn);
    const wechat = f.rows.find((r) => r.id === 'wechat');
    assert.equal(wechat.visible, false);
    assert.equal(wechat.channels.length, 0);
});

test('开一机制 → 可见且只列该机制', () => {
    const f = factVisibilityFace({ honey: { allowSummary: true } }, defaultsFn);
    const honey = f.rows.find((r) => r.id === 'honey');
    assert.equal(honey.visible, true);
    assert.deepEqual(honey.channels, ['总结']);
    assert.match(honey.line, /可见/);
});

test('畸形入参（null）按默认值，不臆断为「已隐藏」', () => {
    const f = factVisibilityFace(null, defaultsFn);
    assert.equal(f.rows.find((r) => r.id === 'wechat').visible, true);
});

test('resolveFactPerms：存档缺键回落默认，非布尔按 falsy', () => {
    const p = resolveFactPerms('wechat', { wechat: { allowTable: 'yes' } }, defaultsFn);
    assert.equal(p.allowSummary, true, '缺键回落默认 true');
    assert.equal(p.allowVector, true, '缺键回落默认 true');
    assert.equal(p.allowTable, true, '非空字符串按 truthy');
    const p2 = resolveFactPerms('wechat', { wechat: { allowSummary: 0 } }, defaultsFn);
    assert.equal(p2.allowSummary, false, '0 覆盖默认 true（falsy）');
});

test('汇总口径：可见 + 隐藏 = 类别总数；三种 line 不同形', () => {
    const allHidden = factVisibilityFace({
        wechat: { allowSummary: false, allowTable: false, allowVector: false },
        weibo: { allowSummary: false, allowTable: false, allowVector: false },
        diary: { allowSummary: false, allowTable: false, allowVector: false },
        wangxiang: { allowSummary: false, allowTable: false, allowVector: false },
        honey: { allowSummary: false, allowTable: false, allowVector: false },
        phone_online: { allowSummary: false, allowTable: false, allowVector: false }
    }, defaultsFn);
    assert.equal(allHidden.visibleCount + allHidden.hiddenCount, MEMORY_FACT_APPS.length);
    assert.equal(allHidden.visibleCount, 0);
    const allVisible = factVisibilityFace({
        weibo: { allowSummary: true }, diary: { allowSummary: true }, honey: { allowSummary: true }, phone_online: { allowSummary: true }
    }, defaultsFn);
    assert.equal(allVisible.hiddenCount, 0);
    assert.match(allVisible.line, /全部可见/);
    const partial = factVisibilityFace({}, defaultsFn);
    assert.match(partial.line, /能看到 .* 类/);
    assert.notEqual(allHidden.line, allVisible.line);
});

test('视图真接线：privacy.js 消费 face + 记忆权限真源，不另设第二套开关', () => {
    const privacy = readFileSync(new URL('../apps/settings/settings-views/privacy.js', import.meta.url), 'utf8');
    assert.match(privacy, /from '\.\.\/fact-visibility-face\.js'/);
    assert.match(privacy, /factVisibilityFace\(allPerms,/);
    assert.match(privacy, /_getMemoryPermissionDefaults/);
    assert.match(privacy, /data-fact-visibility=/);
    /* 负控制：不得新增独立权限存储键（否则就是第二套开关）。 */
    assert.doesNotMatch(privacy, /phone_fact_visibility|phone-visibility/);
});
test('勾选后从已保存权限刷新当前汇总，离开后的旧卡不重写', async () => {
    const app = Object.create(SettingsApp.prototype);
    let stored = '{}';
    const card = { isConnected: true, innerHTML: '' };
    let change;
    const input = { dataset: { appId: 'honey', permKey: 'allowTable' }, checked: true,
        addEventListener: (_, handler) => { change = handler; } };
    app.storage = { get: () => stored, set: (_, value) => { stored = value; } };
    app._createSettingsScopedDocument = () => ({
        querySelectorAll: s => s === '.phone-memory-perm' ? [input] : [],
        querySelector: s => s === '[data-fact-summary]' ? card : null, getElementById: () => null
    });
    app._getMemoryPermissionDefaults = () => ({});
    app.bindMemoryPermissionEvents();
    await change({ target: input });
    assert.match(card.innerHTML, /data-fact-visibility="honey" data-fact-visible="1"/);
    input.checked = false;
    await change({ target: input });
    assert.match(card.innerHTML, /data-fact-visibility="honey" data-fact-visible="0"/);
    card.isConnected = false;
    input.checked = true;
    await change({ target: input });
    assert.equal(JSON.parse(stored).honey.allowTable, true);
    const href = card.innerHTML.match(/href="data:application\/json;charset=utf-8,([^"]+)"/)[1];
    const exported = JSON.parse(decodeURIComponent(href));
    assert.equal(exported.schema, 'memory-permissions@1');
    assert.deepEqual(Object.keys(exported.permissions), MEMORY_FACT_APPS.map(a => a.id));
    assert.deepEqual(exported.permissions.honey, { allowSummary: false, allowTable: false, allowVector: false });
    assert.match(card.innerHTML, /data-fact-visibility="honey" data-fact-visible="0"/);
});
