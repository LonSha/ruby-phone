/* P4-3「角色档案卡」：档案记录要变成一张看得懂的卡。
 *
 * 修前实测（真仓取证）：
 *   · 角色 App 的「档案」块里有「详情」按钮（`data-detail` 带角色名），
 *     但 chars-view.js 全文件**没有任何一处绑 `[data-detail]`**（grep 只有生成那一行）；
 *   · `CharacterDossierManager.getDossier` 已能给出完整记录
 *     （identity / formattedAttitudeText / recentInteractions / personalityShift / experienceBrief / updatedAt）；
 *   · 于是「数据在、卡不在」：点了详情毫无反应。
 *
 * 本测试钉四件事：四格缺失不补内容 / 偏移三行原义要齐 / 没有档案与没填不同形 /
 * 详情按钮真的接上了（视图有容器、有绑定、有渲染方法）。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { dossierCard, dossierCardLine, DOSSIER_CARD_FIELDS, DOSSIER_SHIFT_FIELDS } from '../config/dossier-card.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const full = () => ({
    name: '阿绣',
    identity: '绣坊女工',
    relationship: '青梅',
    attitude: '依赖',
    formattedAttitudeText: '关系：青梅；态度：依赖',
    recentInteractions: '昨夜在灯下补衣',
    personalityShift: { behavior: '沉默变多', meaning: '在藏事', avoidReadingAs: '冷漠', statement: '沉默变多 = 在藏事 | 不要理解为冷漠' },
    experienceBrief: '母亲失踪后独自支撑绣坊',
    updatedAt: 1764970000000
});

test('A1 完整档案：四格齐、偏移齐全、一行读数说清', () => {
    const c = dossierCard(full());
    assert.equal(c.ok, true);
    assert.equal(c.name, '阿绣');
    assert.equal(c.fields.length, DOSSIER_CARD_FIELDS.length);
    assert.equal(c.fields.every((f) => !f.missing), true);
    assert.equal(c.note, '档案完整');
    assert.equal(c.shift.complete, true);
    const line = dossierCardLine(c);
    assert.ok(line.includes('阿绣'), line);
    assert.ok(line.includes('四格齐'), line);
    assert.ok(line.includes('偏移已标注'), line);
});

test('A2 缺字段：标 missing 且具名说缺哪几格，不补「暂无」冒充内容', () => {
    const rec = full();
    delete rec.recentInteractions;
    delete rec.experienceBrief;
    const c = dossierCard(rec);
    assert.equal(c.ok, true);
    const miss = c.fields.filter((f) => f.missing).map((f) => f.label);
    assert.deepEqual(miss, ['近期互动', '经历简述']);
    /* 缺失格的 value 是空串，不是「暂无」——视图据此显示「未登记」。 */
    assert.equal(c.fields.find((f) => f.key === 'recentInteractions').value, '');
    assert.ok(c.note.includes('缺 2 格'), c.note);
    assert.ok(c.note.includes('近期互动'), c.note);
    assert.ok(dossierCardLine(c).includes('缺 2 格'), dossierCardLine(c));
});

test('A3 性格偏移：三行原义拆开，缺一行就报「不全」（不许只剩一句 statement）', () => {
    const c = dossierCard(full());
    assert.deepEqual(c.shift.parts.map((p) => p.label), DOSSIER_SHIFT_FIELDS.map((f) => f.label));
    assert.equal(c.shift.behavior, '沉默变多');
    assert.equal(c.shift.avoidReadingAs, '冷漠');
    assert.equal(c.shift.statement.includes('不要理解为冷漠'), true);

    const rec = full();
    delete rec.personalityShift.avoidReadingAs;
    const partial = dossierCard(rec);
    assert.equal(partial.shift.complete, false);
    assert.ok(partial.note.includes('性格偏移不全'), partial.note);
    assert.ok(dossierCardLine(partial).includes('偏移不全'), dossierCardLine(partial));
});

test('A4 没有这份档案与「有档案但没填」不同形', () => {
    const none = dossierCard(null);
    assert.equal(none.ok, false);
    assert.equal(none.note, '没有这份档案');
    assert.equal(none.fields.length, 0);
    assert.ok(dossierCardLine(none).includes('没有这份档案'), dossierCardLine(none));

    const blank = dossierCard({ name: '无名氏', identity: '', formattedAttitudeText: '', recentInteractions: '', experienceBrief: '' });
    assert.equal(blank.ok, true, '有记录就是有档案（哪怕四格全空）');
    assert.equal(blank.fields.every((f) => f.missing), true);
    assert.ok(blank.note.includes('缺 4 格'), blank.note);
});

test('A5 缺角色名的记录不可用，且与「没有这份档案」分开说', () => {
    const c = dossierCard({ identity: '某人' });
    assert.equal(c.ok, false);
    assert.ok(c.note.includes('缺角色名'), c.note);
    assert.notEqual(dossierCardLine(c), dossierCardLine(dossierCard(null)));
});

test('A6 更新时间：只报 UTC 日期；非数/缺省不编日期', () => {
    const c = dossierCard(full());
    assert.equal(/^\d{4}-\d{2}-\d{2}$/.test(c.updatedDay), true, c.updatedDay);
    assert.equal(dossierCard({ name: 'x', updatedAt: 'not-a-number' }).updatedDay, '');
    assert.equal(dossierCard({ name: 'x' }).updatedDay, '');
    assert.equal(dossierCard({ name: 'x', updatedAt: -1 }).updatedDay, '');
});

test('A7 详情按钮真的接上了：容器 + 绑定 + 渲染方法 + 控制器投影', () => {
    const app = read('apps/chars/chars-app.js');
    assert.ok(app.includes("import { dossierCard } from '../../config/dossier-card.js';"), '控制器要消费投影');
    assert.ok(/archiveDossierCard\(name\)\s*\{/.test(app), '控制器要有 archiveDossierCard()');
    assert.ok(app.includes('this.archiveGetDossier(name)'), '取记录要经既有读口，不自己摸管理器');

    const view = read('apps/chars/chars-view.js');
    assert.ok(view.includes("import { dossierCardLine } from '../../config/dossier-card.js';"), '一行读数出自契约件');
    assert.ok(view.includes('id="cs-arch-detail"'), '档案块要有卡容器');
    assert.ok(view.includes("querySelectorAll('[data-detail]')"), '详情按钮要真绑上（修前这里一条都没有）');
    assert.ok(view.includes('this.app.archiveDossierCard(name)'), '点击要经控制器取卡');
    assert.ok(/_dossierCardHtml\(card, name\)\s*\{/.test(view), '渲染方法要在');
    /* 视图不判完整性：不许自己算「四格齐 / 缺几格」。 */
    assert.equal(view.includes('缺 ' + '格'), false, '视图不自己拼缺失文案');
    assert.ok(view.includes('未登记'), '缺格文案要在');
});
