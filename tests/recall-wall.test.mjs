/* P4-2「回忆墙时间轴」：长期记忆要能按先后铺开看。
 *
 * 修前实测（真仓取证）：
 *   · `core.longTerm` 的条目带 `storyTime` / `floor` / `createdAt` / `emotion`，
 *     但 apps/memory/* 里**没有任何按时间铺开的渲染**（memory-view.js 的文件头
 *     注释仍写着「+ 时间线常驻底部」，grep 渲染方法却一条不剩）；
 *   · 于是「我们是从哪一段开始的、中间隔了多久」只能靠人肉往下翻。
 *
 * 本测试钉四件事：三态时间锚（故事时间/楼层/不明）不同形 / 段与条的先后
 * 用写入序而不是猜故事时间 / 截断只影响显示不影响计数 / 三处接线真的在。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { recallWall, recallWallLine, recallAnchorOf, RECALL_WALL_LIMITS } from '../config/recall-wall.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const mem = (content, extra) => Object.assign({ id: 'm-' + content, content }, extra || {});

test('A1 时间锚三态：故事时间优先、其次楼层、都没有才是「时间不明」', () => {
    assert.deepEqual(recallAnchorOf(mem('a', { storyTime: '第一年·春', floor: 12 })), { kind: 'story', key: 'story:第一年·春', label: '第一年·春' });
    assert.deepEqual(recallAnchorOf(mem('a', { floor: 12 })), { kind: 'floor', key: 'floor:12', label: '第 12 楼' });
    assert.deepEqual(recallAnchorOf(mem('a')), { kind: 'undated', key: 'undated', label: '时间不明' });
    /* 空串故事时间 = 没给（不当成一段空标题）。 */
    assert.equal(recallAnchorOf(mem('a', { storyTime: '   ' })).kind, 'undated');
    /* 关键：**不回落 createdAt**。现实时间是「什么时候写进来的」，不是「戏里什么时候」，
     *   回落会把几十条回忆全挤进「今天」——假的密度，而且不报错。 */
    assert.equal(recallAnchorOf(mem('a', { createdAt: new Date().toISOString() })).kind, 'undated');
});

test('A2 分段：同一故事时间归一段，段内新→旧，段按写入序新→旧', () => {
    const list = [
        mem('最早', { storyTime: '第一年·春' }),
        mem('次早', { storyTime: '第一年·夏' }),
        mem('同段 A', { storyTime: '第一年·春' }),
        mem('最新', { storyTime: '第一年·夏' })
    ];
    const w = recallWall(list);
    assert.equal(w.total, 4);
    assert.equal(w.dated, 4);
    assert.equal(w.undated, 0);
    assert.equal(w.buckets.length, 2);
    /* 后出现的「第一年·夏」段在前（写入序更晚 = 更新）。 */
    assert.equal(w.buckets[0].label, '第一年·夏');
    assert.equal(w.buckets[1].label, '第一年·春');
    /* 段内也是后写在前。 */
    assert.deepEqual(w.buckets[0].items.map((i) => i.text), ['最新', '次早']);
    assert.deepEqual(w.buckets[1].items.map((i) => i.text), ['同段 A', '最早']);
});

test('A3 时间不明单独成段、永远排最后，且计数不混进有锚的段', () => {
    const list = [
        mem('有锚1', { storyTime: '第一年·春' }),
        mem('无锚1'),
        mem('无锚2'),
        mem('有锚2', { floor: 7 })
    ];
    const w = recallWall(list);
    assert.equal(w.undated, 2);
    assert.equal(w.dated, 2);
    const last = w.buckets[w.buckets.length - 1];
    assert.equal(last.kind, 'undated');
    assert.equal(last.count, 2);
    assert.deepEqual(last.items.map((i) => i.text), ['无锚2', '无锚1']);
    /* 有锚的段一条都不许混进无锚条目。 */
    for (const b of w.buckets.filter((x) => x.kind !== 'undated')) {
        assert.equal(b.items.every((i) => i.storyTime || i.floor !== null), true, b.label);
    }
    assert.ok(w.note.includes('时间不明'), w.note);
});

test('A4 截断只影响显示：条数与段数照实，另有 N 条 / 另有 N 段', () => {
    const list = [];
    for (let i = 0; i < 6; i++) list.push(mem('S' + i, { storyTime: '旧段' }));
    for (let i = 0; i < 3; i++) list.push(mem('T' + i, { storyTime: '新段' }));
    const w = recallWall(list, { itemsPerBucket: 2 });
    assert.equal(w.total, 9);
    assert.equal(w.buckets.length, 2);
    assert.equal(w.droppedBuckets, 0);
    /* 段内总数照实（新段 3 / 旧段 6），显示只给 2 条，其余报「另有 N 条」。 */
    assert.equal(w.buckets[0].label, '新段');
    assert.equal(w.buckets[0].count, 3);
    assert.equal(w.buckets[0].items.length, 2);
    assert.equal(w.buckets[0].more, 1);
    assert.equal(w.buckets[1].count, 6);
    assert.equal(w.buckets[1].more, 4);
    assert.equal(w.shown, 4);

    /* 段上限同样只截显示。 */
    const narrow = recallWall(list, { buckets: 1 });
    assert.equal(narrow.buckets.length, 1);
    assert.equal(narrow.droppedBuckets, 1);
    assert.equal(narrow.total, 9, '被截掉的段里的条目仍计入总数');
    assert.ok(narrow.note.includes('另有 1 段未显示'), narrow.note);
});

test('A5 空正文不算一条；完全没有记忆与「有记忆但无锚」不同形', () => {
    const w0 = recallWall([]);
    assert.equal(w0.total, 0);
    assert.deepEqual(w0.buckets, []);
    assert.ok(w0.note.includes('还没有长期记忆'), w0.note);

    const w1 = recallWall([mem('   '), mem(''), null, 42]);
    assert.equal(w1.total, 0, '空正文不是一条空回忆');

    const w2 = recallWall([mem('无锚一'), mem('无锚二')]);
    assert.equal(w2.total, 2);
    assert.equal(w2.buckets.length, 1);
    assert.equal(w2.buckets[0].kind, 'undated');
    assert.ok(w2.note.includes('时间不明'), w2.note);
});

test('A6 一行读数：段数 / 有锚数 / 时间不明数，三态可分辨', () => {
    assert.equal(recallWallLine(null), '回忆墙：读数缺失');
    assert.equal(recallWallLine(recallWall([])), '回忆墙：还没有记忆');
    const mixed = recallWallLine(recallWall([mem('a', { storyTime: '春' }), mem('b')]));
    assert.ok(mixed.includes('2 段'), mixed);
    assert.ok(mixed.includes('1 条有锚'), mixed);
    assert.ok(mixed.includes('1 条时间不明'), mixed);
    const clean = recallWallLine(recallWall([mem('a', { storyTime: '春' })]));
    assert.equal(clean.includes('时间不明'), false, clean);
});

test('A7 上限可调且默认值来自常量（不在视图里另写一份数字）', () => {
    const w = recallWall([mem('a', { storyTime: '春' })]);
    assert.deepEqual(w.limits, RECALL_WALL_LIMITS);
    const wide = recallWall([mem('甲'.repeat(300), { storyTime: '春' })], { textChars: 8 });
    assert.equal(wide.limits.textChars, 8);
    assert.equal(wide.buckets[0].items[0].text.length, 9, '自定义上限生效（8 + 省略号）');
    /* 超长正文截断加省略号。 */
    const long = recallWall([mem('甲'.repeat(300), { storyTime: '春' })]);
    assert.equal(long.buckets[0].items[0].text.length, RECALL_WALL_LIMITS.textChars + 1);
    assert.ok(long.buckets[0].items[0].text.endsWith('…'));
});

test('A8 三处接线：控制器取数 → 分页 → 渲染（视图不自己排序）', () => {
    const app = read('apps/memory/memory-app.js');
    assert.ok(app.includes("import { recallWall } from '../../config/recall-wall.js';"), '控制器要消费投影');
    assert.ok(/recallWall\(opts\)\s*\{/.test(app), '控制器要有 recallWall()');
    assert.ok(app.includes('this.data?.longTerm'), '取数要来自长期记忆');

    const view = read('apps/memory/memory-view.js');
    assert.ok(view.includes("import { recallWallLine } from '../../config/recall-wall.js';"), '文案出自契约件');
    assert.ok(view.includes("{ id: 'wall', label: '回忆墙'"), '分页条要有「回忆墙」页');
    assert.ok(/else if \(this\._tab === 'wall'\) body = this\._wallHtml\(pkg\);/.test(view), '分页要接上渲染');
    assert.ok(/_wallHtml\(pkg\)\s*\{/.test(view), '渲染方法要在');
    assert.ok(view.includes('pkg.wall = this.app.recallWall()'), '读数要现取');
    /* 视图不许自己 sort：排一次就会与计数不一致（计数在契约件里）。 */
    assert.equal(/\.sort\(/.test(view.slice(view.indexOf('_wallHtml(pkg)'), view.indexOf('_dossierHtml(pkg)'))), false,
        '回忆墙渲染里不许再排一次');
});
