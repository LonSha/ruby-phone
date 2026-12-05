/* tests/album-timeline.test.mjs — [P4-9] 相册时间线索引判据
 *
 * 现场：照片已按剧情日分组（album-story-face），但图库只有一串没有纵深的日块：
 * 跨了哪些月 / 每月几张 / 哪天最多 / 时间不详共几张，全答不出。
 * 测试盯四件事：
 *   ① 三态不同形：清单读不到 / 一张也没有 / 可用；
 *   ② 不重算时间判定：日键与「时间不详」只问相册桥，本模块不碰 createdAt（墙钟）；
 *   ③ 不补空桶：没照片的月与日不生成 0 张条目；
 *   ④ 截断只影响显示：月数/日数超上限另报剩余，全量条数不因截断而变。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { albumTimeline, albumTimelineLine, ALBUM_TIMELINE_LIMITS } from '../config/album-timeline.js';
import { storyStampOfAlbumPhoto, UNDATED_DAY_KEY } from '../config/album-story-face.js';

const REPO = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');

const DAY = 86400000;
const T0 = Date.UTC(2044, 9, 1, 12, 0, 0);

/** 一张有剧情时刻的照片 */
const photo = (offsetDays, extra) => Object.assign({ path: 'p' + offsetDays, storyAt: T0 + offsetDays * DAY }, extra);
/** 一张时间不详的照片（没有 storyAt） */
const undatedPhoto = (i) => ({ path: 'u' + i });

/** 桥给这张照片算出的日键（测试的期望值取自同一契约，不是另抄一份算法） */
const dayKeyOfPhoto = (img) => storyStampOfAlbumPhoto(img).dateKey;

/* ---------- A1：三态 ---------- */

test('A1 清单读不到 / 一张也没有 / 可用 三态不同形', () => {
    for (const bad of [null, undefined, 0, '', {}, 'x', 7]) {
        const t = albumTimeline(bad);
        assert.equal(t.state, 'bad-input');
        assert.match(albumTimelineLine(bad), /照片清单读不到/);
    }
    const empty = albumTimeline([]);
    assert.equal(empty.state, 'empty');
    assert.equal(empty.total, 0);
    assert.equal(empty.span, null, '空册子的跨度是「判不了」，不是「跨 0 天」');
    assert.equal(empty.busiest, null);
    assert.match(albumTimelineLine([]), /还没有照片/);

    const s1 = albumTimelineLine(null);
    const s2 = albumTimelineLine([]);
    assert.notEqual(s1, s2, '读不到与一张也没有不许同一句');
});

/* ---------- A2：按月聚合 ---------- */

test('A2 按月卷聚合，只生成有照片的月，月卷降序', () => {
    const imgs = [photo(0), photo(1), photo(40), photo(400)];
    const t = albumTimeline(imgs, { months: 12 });
    assert.equal(t.state, 'ready');
    assert.equal(t.total, 4);
    assert.equal(t.dated, 4);
    assert.equal(t.undated, 0);

    const expectedMonths = Array.from(new Set(imgs.map((i) => dayKeyOfPhoto(i).slice(0, 7))))
        .sort().reverse();
    assert.deepEqual(t.months.map((m) => m.key), expectedMonths, '月集合 = 有照片的月（不补空月）');
    assert.equal(t.monthsAll, expectedMonths.length);
    assert.equal(t.hiddenMonths, 0);

    for (const m of t.months) {
        const inMonth = imgs.filter((i) => dayKeyOfPhoto(i).slice(0, 7) === m.key);
        assert.equal(m.count, inMonth.length, '月卷张数要等于该月实际张数');
        assert.match(m.label, /^\d{4}年\d{1,2}月$/, 'label 只写年月，不写「本月/最近」');
        assert.equal(/本月|最近|今天/.test(m.label), false);
    }

    /* 月内日条目：只列有照片的那几天，降序 */
    const last = t.months[0];
    assert.deepEqual(last.days.map((d) => d.dayKey), last.days.map((d) => d.dayKey).slice().sort().reverse());
});

/* ---------- A3：不补空桶 ---------- */

test('A3 没有照片的日不生成 0 张条目', () => {
    const imgs = [photo(0), photo(3)];   // 中间隔了两天
    const t = albumTimeline(imgs);
    const days = t.months.flatMap((m) => m.days.map((d) => d.dayKey));
    assert.equal(days.length, 2);
    const k0 = dayKeyOfPhoto(imgs[0]);
    const k3 = dayKeyOfPhoto(imgs[2 - 1]);
    assert.deepEqual(days.slice().sort(), [k0, k3].sort());
    /* span 只报「有照片的天数」，不推断中间缺了几天 */
    assert.equal(t.span.datedDays, 2);
});

/* ---------- A4：时间不详单列 ---------- */

test('A4 时间不详单列计数，不并入任何月卷、不进跨度', () => {
    const imgs = [photo(0), undatedPhoto(1), undatedPhoto(2), photo(30)];
    const t = albumTimeline(imgs);
    assert.equal(t.total, 4);
    assert.equal(t.dated, 2);
    assert.equal(t.undated, 2);
    const sum = t.months.reduce((n, m) => n + m.count, 0);
    assert.equal(sum, t.dated, '月卷张数之和只能等于有日期的张数');
    assert.equal(t.undatedKey, UNDATED_DAY_KEY);
    assert.match(albumTimelineLine(imgs), /2 张时间不详/);
    assert.match(albumTimelineLine(imgs), /不按保存时间倒推/);

    /* 全是时间不详 ⇒ 跨度/最多一天都是 null（不写「跨 0 天」） */
    const allUndated = albumTimeline([undatedPhoto(1), undatedPhoto(2)]);
    assert.equal(allUndated.state, 'ready');
    assert.equal(allUndated.span, null);
    assert.equal(allUndated.busiest, null);
    assert.equal(allUndated.months.length, 0);
    assert.equal(allUndated.undated, 2);
    assert.match(albumTimelineLine([undatedPhoto(1)]), /没有一张带拍摄时刻/);
});

/* ---------- A5：跨度与最多一天 ---------- */

test('A5 跨度取最早/最晚剧情日，最多一天并列取较早', () => {
    const imgs = [photo(0), photo(5), photo(5), photo(50), photo(50)];
    const t = albumTimeline(imgs);
    const keys = imgs.map(dayKeyOfPhoto).sort();
    assert.equal(t.span.firstDay, keys[0]);
    assert.equal(t.span.lastDay, keys[keys.length - 1]);
    assert.equal(t.span.datedDays, new Set(keys).size);
    /* 5 与 50 各 2 张 ⇒ 并列取较早那天 */
    assert.equal(t.busiest.count, 2);
    assert.equal(t.busiest.dayKey, dayKeyOfPhoto(imgs[1]), '并列时取较早那天');

    const single = albumTimeline([photo(0), photo(1)]);
    assert.equal(single.busiest.count, 1);
    assert.equal(/最多的一天/.test(albumTimelineLine([photo(0), photo(1)])), false,
        '每张都只有 1 张时不必报「最多的一天」');
});

/* ---------- A6：上限语义 ---------- */

test('A6 上限：给 0 抬到 1、给非数回默认、截断报剩余', () => {
    assert.equal(ALBUM_TIMELINE_LIMITS.months, 6);
    assert.equal(ALBUM_TIMELINE_LIMITS.daysPerMonth, 8);
    const imgs = [];
    for (let i = 0; i < 10; i++) imgs.push(photo(i * 31));   // 跨 10 个月
    const t = albumTimeline(imgs, { months: 3 });
    assert.equal(t.monthsAll, 10);
    assert.equal(t.months.length, 3);
    assert.equal(t.hiddenMonths, 7);
    assert.deepEqual(t.months.map((m) => m.key), t.months.map((m) => m.key).slice().sort().reverse(),
        '截断后仍是降序（最近在前）');

    const zero = albumTimeline(imgs, { months: 0 });
    assert.equal(zero.months.length, 1, '给了 0 抬到 floor 1，不回退默认 6');
    assert.equal(zero.monthsAll, 10);

    const dft = albumTimeline(imgs, { months: 'x' });
    assert.equal(dft.months.length, ALBUM_TIMELINE_LIMITS.months);

    /* 同一个月里超过日上限：报 hiddenDays，daysAll 照实 */
    const manyDays = [];
    for (let i = 0; i < 12; i++) manyDays.push(photo(i));
    const dd = albumTimeline(manyDays, { daysPerMonth: 5 });
    const m = dd.months[0];
    assert.ok(m.daysAll >= 5);
    assert.equal(m.days.length, Math.min(5, m.daysAll));
    assert.equal(m.hiddenDays, Math.max(0, m.daysAll - 5));
});

/* ---------- A7：不碰墙钟 ---------- */

test('A7 只认剧情轨：createdAt 差异不改变分组，storyAt 缺失即时间不详', () => {
    /* 同一天拍的两张，createdAt 相差一年 —— 分组必须只看 storyAt */
    const a = { path: 'a', storyAt: T0, createdAt: 1000 };
    const b = { path: 'b', storyAt: T0, createdAt: T0 + 365 * DAY };
    const t = albumTimeline([a, b]);
    assert.equal(t.months.length, 1);
    assert.equal(t.months[0].count, 2);
    assert.equal(t.span.datedDays, 1);

    /* createdAt 有、storyAt 没有 ⇒ 时间不详（绝不拿保存时间倒推） */
    const onlyCreated = albumTimeline([{ path: 'c', createdAt: T0 }]);
    assert.equal(onlyCreated.undated, 1);
    assert.equal(onlyCreated.dated, 0);
    assert.equal(onlyCreated.span, null);

    /* storyAt 为 0 / 负数 / 非数 ⇒ 时间不详（纪元零点不是拍摄时刻） */
    const zeros = albumTimeline([
        { path: 'd', storyAt: 0 }, { path: 'e', storyAt: -5 }, { path: 'f', storyAt: 'later' }
    ]);
    assert.equal(zeros.undated, 3);
    assert.equal(zeros.dated, 0);
});

/* ---------- A8：接线与纪律 ---------- */

test('A8 判据纯函数 + 复用相册桥判定 + 视图真插入', () => {
    const src = fs.readFileSync(path.join(REPO, 'config/album-timeline.js'), 'utf8');
    for (const bad of ['Date.now(', 'new Date(', 'localStorage', 'document.', 'window.', 'performance.now(']) {
        assert.equal(src.includes(bad), false, '纯判据不得出现 ' + bad);
    }
    /* 头注释里要点名「不碰 createdAt」（解释为什么），所以只能禁**字段用法** */
    assert.equal(src.includes('.createdAt'), false, '纯判据不得读墙钟字段');
    assert.match(src, /import \{ storyStampOfAlbumPhoto, UNDATED_DAY_KEY \} from '\.\/album-story-face\.js'/,
        '时间判定只问相册桥，不另立口径');
    assert.match(src, /export function albumTimeline\(/);
    assert.match(src, /export function albumTimelineLine\(/);

    const data = fs.readFileSync(path.join(REPO, 'apps/album/album-data.js'), 'utf8');
    assert.match(data, /import \{ albumTimeline, albumTimelineLine \} from '\.\.\/\.\.\/config\/album-timeline\.js'/);
    assert.match(data, /timeline\(images, opts\)\s*\{/);
    assert.match(data, /return albumTimeline\(images, opts\)/, '数据层只透传，不重算');

    const view = fs.readFileSync(path.join(REPO, 'apps/album/album-view.js'), 'utf8');
    assert.match(view, /_timelineStrip\(images = \[\]\)\s*\{/);
    assert.match(view, /\$\{summaryNote\}\$\{this\._timelineStrip\(images\)\}/, '索引条要真的插进图库页');
    assert.match(view, /albumData\.timeline\(images, \{ months: 6, daysPerMonth: 8 \}\)/, '读数走数据层出口');
    assert.match(view, /albumData\.timelineLine\(images, \{ months: 6, daysPerMonth: 8 \}\)/,
        '跨度文案走判据出口（视图不另拼一句，免得措辞漂移）');

    const at = view.indexOf('_timelineStrip(images = []) {');
    assert.ok(at > 0, '要找到方法定义');
    const seg = view.slice(at, view.indexOf('renderEmpty() {', at));
    assert.equal(/\.sort\(/.test(seg), false, '视图不得重排判据给的顺序');
    assert.equal(/createdAt/.test(seg), false, '视图不许碰墙钟');
    assert.match(seg, /时间不详/, '时间不详要明说');

    /* 样式必须落在**被注入的活 CSS**（ALBUM_CSS_URL → album.css）上：
     *   album.v4.css 在仓里无人引用，写在那里等于没写（本项首版就踩了这个坑）。 */
    const view2 = fs.readFileSync(path.join(REPO, 'apps/album/album-view.js'), 'utf8');
    assert.match(view2, /ALBUM_CSS_URL = new URL\('\.\/album\.css/, '活 CSS 是 album.css');
    const css = fs.readFileSync(path.join(REPO, 'apps/album/album.css'), 'utf8');
    assert.match(css, /\.album-timeline-strip\s*\{/);
});