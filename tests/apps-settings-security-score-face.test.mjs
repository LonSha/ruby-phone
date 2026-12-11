/* ============================================================
 * tests/apps-settings-security-score-face.test.mjs — R27-X7 判据（安全整体评分）
 * 判据取向：读不到≠0分 · 全开 100 安全 · 关高风险降分且点名 · 三档各自可出现 · 视图真接线。
 * ============================================================ */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { securityScoreFace, securityScoreSelfCheck } from '../apps/settings/security-score-face.js';

test('自检无问题', () => {
    assert.deepEqual(securityScoreSelfCheck().problems, []);
});

test('全读不到 → unknown / score=null，不渲染成 0/100', () => {
    const r = securityScoreFace([{ key: 'a', label: 'A', risk: '高', on: null }]);
    assert.equal(r.state, 'unknown');
    assert.equal(r.score, null);
    assert.equal(r.tier, '读不到');
    assert.doesNotMatch(r.line, /0 \/ 100/);
    assert.match(r.line, /读不到/);
});

test('全开 → 100 分 / 安全', () => {
    const r = securityScoreFace([{ key: 'a', label: 'A', risk: '高', on: true }, { key: 'b', label: 'B', risk: '中', on: true }]);
    assert.equal(r.score, 100);
    assert.equal(r.tier, '安全');
});

test('关掉高风险 → 降分且扣分项点名（负控制：开着不扣）', () => {
    const off = securityScoreFace([{ key: 'lockscreen', label: '锁屏密码', risk: '高', on: false }, { key: 'b', label: 'B', risk: '中', on: true }]);
    assert.ok(off.score < 100);
    assert.equal(off.tier, '有隐患');
    assert.ok(off.deductions.some((d) => d.label === '锁屏密码'));
    const on = securityScoreFace([{ key: 'lockscreen', label: '锁屏密码', risk: '高', on: true }, { key: 'b', label: 'B', risk: '中', on: true }]);
    assert.equal(on.deductions.length, 0, '开着不扣分');
});

test('三档（安全/有隐患/危险）各自可出现', () => {
    const ok = securityScoreFace([{ key: 'a', label: 'A', risk: '低', on: true }]).tier;
    const warn = securityScoreFace([{ key: 'a', label: 'A', risk: '高', on: false }]).tier;
    const bad = securityScoreFace([{ key: 'a', label: 'A', risk: '高', on: false }, { key: 'b', label: 'B', risk: '高', on: false }]).tier;
    assert.deepEqual([ok, warn, bad], ['安全', '有隐患', '危险']);
    assert.equal(new Set([ok, warn, bad]).size, 3);
});

test('读不到项不计入评分，但报「N 项读不到」', () => {
    const r = securityScoreFace([{ key: 'a', label: 'A', risk: '高', on: true }, { key: 'b', label: 'B', risk: '高', on: null }]);
    assert.equal(r.score, 100, '读不到的项不扣分');
    assert.match(r.line, /1 项读不到/);
});

test('视图真接线：评分环 + 消费 face', () => {
    const app = readFileSync(new URL('../apps/settings/settings-app.js', import.meta.url), 'utf8');
    assert.ok(app.includes('return securityPanelHtml(this.storage)'));
    const panel = readFileSync(new URL('../apps/settings/security-panel.js', import.meta.url), 'utf8');
    assert.match(panel, /from '\.\/security-score-face\.js'/);
    assert.match(panel, /securityScoreFace\(face\.items\)/);
    assert.match(panel, /data-security-score=/);
    assert.match(panel, /securityScoreSelfCheck\(\)/);
});
