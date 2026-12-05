/* P3-4「锁屏今天卡」：今日日程 / 心境 / 一条记忆 —— 空白态与未加载必须不同形。
 *
 * 修前实测：锁屏只有时间、日期、壁纸、电量、通知条与正在播放，**没有「今天」**。
 *   玩家解锁前最想知道的三件事一个都不在锁屏上。更要紧的是三个源各有各的「空」：
 *   日程没载入、日程载入了但今天真没安排、心境对象是空的、记忆数组是空的 ——
 *   若在界面上都画成一行空白，玩家分不清「今天真的没事」与「还没载入」。
 *
 * 本档钉：
 *   A1 默认：什么都不给 -> 三槽全 absent，blanks 空、missing 三个全在；
 *   A2 日程：只按 dateKey 相等匹配；跨日不得算进今天；空数组是 empty 不是 absent；
 *   A3 心境：drives / jiwen 任一在场即 ok，两个都不在才是 absent；
 *   A4 记忆：只取一条；多条也只显示第一条并标出总数；非数组判 absent；
 *   A5 文案：empty 与 absent 两族不许混用（「今天没有安排」 vs 「未加载」）；
 *   A6 三清单：blanks / missing / ready 分开出，且必须覆盖三槽（分区守恒）；
 *   A7 接线：lock-screen.js 真 import 且在 render() 的 innerHTML 里真调（不是建好了没人用）。
 *
 * 诚实边界：
 *   · 本层只判「哪一槽是什么态、该显示什么」，取数在 lock-screen.js（那里才知道 storage 在哪）；
 *   · 日程只按 dateKey 相等匹配（剧情日期口径），不做时区换算；
 *   · A7 是源码级接线判据（字符串层），真 DOM 由 browser 门禁另管。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
    TODAY_SLOTS, TODAY_LABELS, TODAY_EMPTY_TEXT, TODAY_ABSENT_TEXT,
    scheduleOfDay, moodSlotOf, memorySlotOf, todayCardFace
} from '../config/lock-today.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const LOCK_SCREEN_SRC = fs.readFileSync(path.join(HERE, '..', 'phone', 'lock-screen.js'), 'utf8');

test('A1 默认：什么都不给 -> 三槽全 absent，两清单分开出', () => {
    const face = todayCardFace({});
    assert.equal(face.kind, 'lock-today-card');
    assert.equal(face.ok, true);
    assert.equal(face.total, 3);
    assert.equal(face.writesNothing, true);
    assert.deepEqual(face.slots.map((s) => s.key), TODAY_SLOTS);
    assert.deepEqual(face.slots.map((s) => s.state), ['absent', 'absent', 'absent']);
    assert.deepEqual(face.blanks, []);
    assert.deepEqual(face.missing, ['schedule', 'mood', 'memory']);
    assert.deepEqual(face.ready, []);
    /* 三槽全缺时那句人话里必须出现「未加载」，不许出现「没有」（那会把没接通说成没内容）。 */
    assert.ok(face.note.includes(TODAY_ABSENT_TEXT), 'note 里要点明未加载');
    assert.ok(!face.note.includes('没有'), '三槽全缺时不许写成「没有」');
});

test('A2 日程：只按 dateKey 相等匹配；跨日不算今天；空数组是 empty 不是 absent', () => {
    const memos = [
        { id: 'm1', dateKey: '2026-12-05', title: '复诊' },
        { id: 'm2', dateKey: '2026-12-05', title: '买药' },
        { id: 'm3', dateKey: '2026-12-06', title: '出差' }
    ];
    const today = scheduleOfDay(memos, '2026-12-05');
    assert.equal(today.state, 'ok');
    assert.equal(today.count, 2);
    assert.deepEqual(today.items.map((m) => m.id), ['m1', 'm2']);
    /* 跨日：源在场、今天确实没有 -> empty（文案是「今天没有安排」），不是 absent。 */
    const other = scheduleOfDay(memos, '2026-12-07');
    assert.equal(other.state, 'empty');
    assert.equal(other.reason, 'none-today');
    assert.equal(other.note, TODAY_EMPTY_TEXT.schedule);
    assert.equal(other.count, 0);
    /* 也认 {memos:[...]} 这种壳。 */
    assert.equal(scheduleOfDay({ memos }, '2026-12-05').count, 2);
    /* 源在场但空数组：是「今天真没有」，不是「没接通」。 */
    assert.equal(scheduleOfDay([], '2026-12-05').state, 'empty');
    /* 源不在场 / 形态不对：absent，且不许带 count 之外的假读数。 */
    const absent = scheduleOfDay(null, '2026-12-05');
    assert.equal(absent.state, 'absent');
    assert.equal(absent.reason, 'no-source');
    const shape = scheduleOfDay({ foo: 1 }, '2026-12-05');
    assert.equal(shape.state, 'absent');
    assert.equal(shape.reason, 'shape');
});

test('A3 心境：drives / jiwen 任一在场即 ok，两个都不在才是 absent', () => {
    const onlyDrives = moodSlotOf({ desire: 1 }, null);
    assert.equal(onlyDrives.state, 'ok');
    assert.ok(onlyDrives.note.includes('驱动'));
    const onlyJiwen = moodSlotOf(null, { heat: 3, phase: 'warm' });
    assert.equal(onlyJiwen.state, 'ok');
    assert.ok(onlyJiwen.note.includes('积温'));
    const both = moodSlotOf({ a: 1 }, { b: 2 });
    assert.equal(both.state, 'ok');
    assert.equal(both.count, 2);
    /* 空对象 = 源在场但没内容，这里按「不在场」处理（空对象给不出心境）。 */
    assert.equal(moodSlotOf({}, {}).state, 'absent');
    assert.equal(moodSlotOf(null, undefined).state, 'absent');
    assert.equal(moodSlotOf(null, null).reason, 'no-source');
});

test('A4 记忆：只取一条；多条也只显示第一条并标出总数；非数组判 absent', () => {
    const three = memorySlotOf(['甲', '乙', '丙']);
    assert.equal(three.state, 'ok');
    assert.equal(three.count, 3, '总数要如实给出');
    assert.equal(three.text, '甲', '锁屏不是列表，只取第一条');
    assert.equal(memorySlotOf([{ text: '写了点什么' }]).text, '写了点什么');
    assert.equal(memorySlotOf([{ title: '只有标题' }]).text, '只有标题');
    assert.equal(memorySlotOf([{ text: '   ' }]).note, '这一条没有正文');
    assert.equal(memorySlotOf([]).state, 'empty');
    assert.equal(memorySlotOf([]).note, TODAY_EMPTY_TEXT.memory);
    assert.equal(memorySlotOf('不是数组').state, 'absent');
    assert.equal(memorySlotOf('不是数组').reason, 'shape');
    assert.equal(memorySlotOf(null).state, 'absent');
});

test('A5 文案：empty 与 absent 两族不许混用', () => {
    assert.equal(TODAY_ABSENT_TEXT, '未加载');
    for (const key of TODAY_SLOTS) {
        const empty = TODAY_EMPTY_TEXT[key];
        assert.ok(typeof empty === 'string' && empty.length > 0, key + ' 必须有空白态文案');
        assert.notEqual(empty, TODAY_ABSENT_TEXT, key + ' 的空白态文案不许与未加载同形');
        assert.ok(!empty.includes(TODAY_ABSENT_TEXT), key + ' 的空白态文案里不许出现「未加载」');
        assert.ok(TODAY_LABELS[key] && TODAY_LABELS[key] !== key, key + ' 要有玩家看得懂的名字');
    }
    /* 三槽的空白态文案彼此也不同（日程 / 心境 / 记忆是三种不同的「没有」）。 */
    const texts = TODAY_SLOTS.map((k) => TODAY_EMPTY_TEXT[k]);
    assert.equal(new Set(texts).size, texts.length);

    /* 同一份输入里，absent 槽写「未加载」、empty 槽写「今天没有安排」，不许互相顶替。 */
    const face = todayCardFace({
        schedule: [], drives: { a: 1 }, jiwen: null, longTerm: null, dateKey: '2026-12-05'
    });
    assert.deepEqual(face.blanks, ['schedule']);
    assert.deepEqual(face.missing, ['memory']);
    assert.deepEqual(face.ready, ['mood']);
    assert.ok(face.note.includes('日程 没有'), '空白态要写成「日程 没有」');
    assert.ok(face.note.includes(TODAY_ABSENT_TEXT), '缺失态要写成「未加载」');
});

test('A6 三清单分开出，且必须覆盖三槽（分区守恒）', () => {
    const cases = [
        {},
        { schedule: [], drives: null, jiwen: null, longTerm: [] },
        { schedule: [{ dateKey: '2026-12-05', title: 'x' }], drives: { a: 1 }, longTerm: ['y'] },
        { schedule: null, drives: {}, jiwen: { b: 1 }, longTerm: null }
    ];
    for (const input of cases) {
        const face = todayCardFace({ ...input, dateKey: '2026-12-05' });
        const union = [...face.blanks, ...face.missing, ...face.ready].sort();
        assert.deepEqual(union, [...TODAY_SLOTS].sort(), '三清单必须正好覆盖三槽，不多不少');
        for (const key of face.blanks) {
            assert.equal(face.slots.find((s) => s.key === key).state, 'empty');
        }
        for (const key of face.missing) {
            assert.equal(face.slots.find((s) => s.key === key).state, 'absent');
        }
        for (const key of face.ready) {
            assert.equal(face.slots.find((s) => s.key === key).state, 'ok');
        }
    }
});

test('A7 接线：lock-screen.js 真 import 且在 render() 的 innerHTML 里真调', () => {
    assert.ok(
        LOCK_SCREEN_SRC.includes("from '../config/lock-today.js'"),
        'lock-screen.js 必须从 config/lock-today.js 取判据'
    );
    for (const name of ['todayCardFace', 'TODAY_LABELS', 'TODAY_EMPTY_TEXT', 'TODAY_ABSENT_TEXT']) {
        assert.ok(LOCK_SCREEN_SRC.includes(name), 'import 里缺 ' + name);
    }
    /* 定义与调用都要在，且调用必须在定义之后（不许只定义不调用）。 */
    const defAt = LOCK_SCREEN_SRC.indexOf('_todayCardHtml() {');
    assert.ok(defAt > 0, '_todayCardHtml 必须被定义');
    /* innerHTML 拼接段里必须真的插了这张卡：取 root.innerHTML 到 appendChild 之间的片段。 */
    const start = LOCK_SCREEN_SRC.indexOf('root.innerHTML =');
    const end = LOCK_SCREEN_SRC.indexOf('host.appendChild(root)');
    assert.ok(start > 0 && end > start, 'render() 的 innerHTML 段落必须存在');
    const seg = LOCK_SCREEN_SRC.slice(start, end);
    assert.ok(seg.includes('this._todayCardHtml()'), 'innerHTML 里必须真插入今天卡');
    /* 三个机读属性：空白态、缺失态、每槽状态都要能被机检。 */
    for (const attr of ['data-ls-blank', 'data-ls-missing', 'data-slot-state', 'data-ls-today']) {
        assert.ok(LOCK_SCREEN_SRC.includes(attr), '缺机读属性 ' + attr);
    }
    /* 日期键按本机今天取（YYYY-MM-DD），不许写死。 */
    assert.ok(LOCK_SCREEN_SRC.includes('_todayKey()'), '_todayKey 必须存在');
    assert.ok(LOCK_SCREEN_SRC.includes('padStart(2'), '日期键要补零成 YYYY-MM-DD');
});
