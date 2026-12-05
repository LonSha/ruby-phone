/* tests/mood-trend.test.mjs — [P4-6] 日记与心情趋势判据
 *
 * 现场：心境 App 只有「此刻」（drives 的瞬时读数），日记有日期却一个情绪字段都不存。
 * 测试盯三件事：
 *   ① 缺 date 的条目落「日期不明」桶排最后，**不按 createdAt（墙钟）猜日期**；
 *   ② 没有快照就报「没记心情」，**不填中性值、不拿今天的情绪回填**；
 *   ③ 桶序用写入序（date 是自由文本，不引历法口径排序）。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { moodTrend, moodTrendLine, moodSnapshotOf, MOOD_TREND_LIMITS, MOOD_TREND_LABELS } from '../config/mood-trend.js';

const REPO = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');

/* ---------- A1：坏形状 / 空 / 有数据 三态 ---------- */

test('A1 非数组报 bad-entries；空数组是「还没日记」；两者不同形', () => {
    for (const bad of [null, undefined, 0, '', 'entries', {}, 5]) {
        const t = moodTrend(bad);
        assert.equal(t.available, false);
        assert.equal(t.why, 'bad-entries');
        assert.equal(t.bucketCount, 0);
        assert.match(t.note, /不是数组/);
    }
    const empty = moodTrend([]);
    assert.equal(empty.available, true);
    assert.equal(empty.why, 'no-entries');
    assert.equal(empty.bucketCount, 0);
    assert.match(empty.note, /还没有日记/);
    assert.notEqual(empty.note, moodTrend(null).note);

    assert.match(moodTrendLine(moodTrend(null)), /形状不对/);
    assert.match(moodTrendLine(empty), /还没有日记/);
    assert.match(moodTrendLine(null), /读数缺失/);
});

/* ---------- A2：分桶 ---------- */

test('A2 同日多篇归一桶；桶序是写入序；缺 date 落「日期不明」并排最后', () => {
    const t = moodTrend([
        { id: 'a', date: '2044年10月28日', mood: { label: '亲密', value: 0.7, pos: true } },
        { id: 'b', date: '2044年10月28日', mood: { label: '亲密', value: 0.6, pos: true } },
        { id: 'c', date: '2044年9月1日', mood: { label: '不安', value: 0.4, pos: false } },
        { id: 'd', mood: { label: '雀跃', value: 0.8, pos: true } }
    ]);
    assert.equal(t.available, true);
    assert.equal(t.bucketCount, 3);
    assert.equal(t.datedBuckets, 2);
    assert.equal(t.undatedBuckets, 1);
    // 顺序 = 首次出现顺序（不按日期大小排：「10月28日」在「9月1日」前，因为先写）
    assert.deepEqual(t.rows.map((r) => r.dayLabel), ['2044年10月28日', '2044年9月1日', '日期不明']);
    assert.equal(t.rows[0].diaryCount, 2);
    assert.equal(t.rows[0].mainMood.label, '亲密');
    assert.equal(t.rows[0].mainMood.count, 2);
    assert.equal(t.rows[2].dated, false);
    // 日期不明桶的条目也要算进「有心情」
    assert.equal(t.entriesWithMood, 4);
});

/* ---------- A3：没记心情不编值 ---------- */

test('A3 没快照 = 「没记心情」，不填中性值；主调同频取先出现者', () => {
    const t = moodTrend([
        { id: 'a', date: 'D1' },                                        // 完全没 mood
        { id: 'b', date: 'D1', mood: { label: '  ' } },                  // 空 label 也算没记
        { id: 'c', date: 'D1', mood: null },
        { id: 'd', date: 'D2', mood: { label: '低落', value: 0.3, pos: false } },
        { id: 'e', date: 'D2', mood: { label: '雀跃', value: 0.5, pos: true } }
    ]);
    assert.equal(t.entriesWithoutMood, 3);
    assert.equal(t.entriesWithMood, 2);
    const d1 = t.rows.find((r) => r.dayLabel === 'D1');
    assert.equal(d1.mainMood, null, '一篇都没记心情的桶不给主调');
    const d2 = t.rows.find((r) => r.dayLabel === 'D2');
    assert.equal(d2.mainMood.label, '低落', '同频取先出现的那个（不按值大小、不按键序）');
    assert.equal(d2.mainMood.count, 1);
    // 读数不许把「没记」说成「平稳」
    const line = moodTrendLine(t);
    assert.equal(/平稳/.test(line), false);
    assert.match(line, /3 篇没记/);
});

/* ---------- A4：不回落墙钟 ---------- */

test('A4 只有 createdAt 没有 date 的条目进「日期不明」，不按墙钟猜日期', () => {
    const t = moodTrend([
        { id: 'a', createdAt: 1793000000000, content: '今天下了雨' },
        { id: 'b', date: '', createdAt: 1793000000000 }
    ]);
    assert.equal(t.datedBuckets, 0, '墙钟不许被当成剧情日期');
    assert.equal(t.undatedBuckets, 1);
    assert.equal(t.rows.length, 1);
    assert.equal(t.rows[0].dayLabel, '日期不明');
    assert.equal(t.rows[0].diaryCount, 2);
    // 桶键里不能出现任何由时间戳编出来的日期
    assert.equal(/20\d\d/.test(t.rows[0].key), false);
});

/* ---------- A5：截断只影响显示 ---------- */

test('A5 天数上限只截有日期的桶，日期不明不占额度', () => {
    const mk = (i) => ({ id: 'e' + i, date: 'D' + i, mood: { label: '亲密', value: 0.5, pos: true } });
    const many = [];
    for (let i = 0; i < 16; i++) many.push(mk(i));
    many.push({ id: 'u', mood: { label: '不安', value: 0.4, pos: false } });

    const t = moodTrend(many, { days: 5 });
    assert.equal(t.datedBuckets, 16, '总数照实');
    assert.equal(t.shown, 6, '5 个有日期 + 1 个日期不明');
    assert.equal(t.hidden, 11);
    assert.match(t.note, /另有 11 天未列出/);
    assert.equal(t.rows[t.rows.length - 1].dayLabel, '日期不明');
    assert.equal(MOOD_TREND_LIMITS.days, 14);

    // 默认上限：16 天 → 显示 14 天 + 1 个日期不明
    const dflt = moodTrend(many);
    assert.equal(dflt.shown, 15);
    assert.equal(dflt.hidden, 2);

    // 给 0 抬到 1，不静默变空趋势
    const zero = moodTrend(many, { days: 0 });
    assert.equal(zero.limits.days, 1);
    assert.equal(zero.rows[0].dayLabel, 'D0');
});

/* ---------- A6：心情快照取数 ---------- */

test('A6 moodSnapshotOf 取 15 维最强项；取不到引擎返回 null（不返回「平静」）', () => {
    assert.equal(moodSnapshotOf(null), null);
    assert.equal(moodSnapshotOf({}), null);
    assert.equal(moodSnapshotOf({ mood: null }), null);
    assert.equal(moodSnapshotOf({ mood: {} }), null, '一个数都没有 → null');
    assert.equal(moodSnapshotOf({ mood: { vitality: 'x', longing: null } }), null);

    const snap = moodSnapshotOf({ mood: { vitality: 0.2, intimacy: 0.83, anxiety: 0.5 } });
    assert.equal(snap.key, 'intimacy');
    assert.equal(snap.label, '亲密');
    assert.equal(snap.value, 0.83);
    assert.equal(snap.pos, true);

    const neg = moodSnapshotOf({ mood: { vitality: 0.1, dejection: 0.77 } });
    assert.equal(neg.label, '低落');
    assert.equal(neg.pos, false, '负向维度不标 pos');

    // 标签表与引擎键同口径（15 维）
    assert.equal(Object.keys(MOOD_TREND_LABELS).length, 15);
    assert.equal(MOOD_TREND_LABELS.fear, '恐惧');
});

/* ---------- A7：一行读数 ---------- */

test('A7 一行读数：有快照 / 全没记 / 还没日记 三态可分辨', () => {
    const withMood = moodTrend([
        { id: 'a', date: 'D1', mood: { label: '亲密', value: 0.7, pos: true } },
        { id: 'b', date: 'D2' }
    ]);
    const l1 = moodTrendLine(withMood);
    assert.match(l1, /2 天有日记/);
    assert.match(l1, /1 篇有心情快照/);
    assert.match(l1, /1 篇没记/);

    const noMood = moodTrend([{ id: 'a', date: 'D1' }, { id: 'b', date: 'D2' }]);
    const l2 = moodTrendLine(noMood);
    assert.match(l2, /一篇都没记心情/);
    assert.match(l2, /不回填/);

    const empty = moodTrend([]);
    const l3 = moodTrendLine(empty);
    assert.notEqual(l1, l2);
    assert.notEqual(l2, l3);
    assert.match(l3, /还没有日记/);
});

/* ---------- A8：两处接线 ---------- */

test('A8 写日记落快照、目录页渲染趋势，视图不自己分桶/排序', () => {
    const data = fs.readFileSync(path.join(REPO, 'apps/diary/diary-data.js'), 'utf8');
    assert.match(data, /import \{ moodSnapshotOf \} from '\.\.\/\.\.\/config\/mood-trend\.js'/, 'data 要 import 快照口');
    assert.match(data, /_currentMoodSnapshot\(\)\s*\{/, 'data 要有唯一取数口');
    assert.match(data, /entry\.mood = this\._currentMoodSnapshot\(\)/, 'addEntry 要落快照');
    assert.match(data, /st_virtual_phone_drives/, '快照要真从 drives 引擎取');
    // 取不到就不写（不是写一个假值）
    assert.match(data, /if \(!entry\.mood\) entry\.mood = this\._currentMoodSnapshot\(\);/, '已有快照不覆盖');

    const view = fs.readFileSync(path.join(REPO, 'apps/diary/diary-view.js'), 'utf8');
    assert.match(view, /import \{ moodTrend, moodTrendLine \} from '\.\.\/\.\.\/config\/mood-trend\.js'/, 'view 要 import 判据');
    assert.match(view, /_moodTrendHtml\(entries\)\s*\{/, 'view 要有趋势条');
    assert.match(view, /\$\{moodTrendHtml\}/, '趋势条要真的插进目录页');
    const at = view.indexOf('_moodTrendHtml(entries)');
    const seg = view.slice(at, view.indexOf('renderTOC()', at));
    assert.equal(/\.sort\(/.test(seg), false, '视图禁止自己排序');
    assert.equal(/moodTrendLine\(/.test(seg), true, '读数走判据');
});
