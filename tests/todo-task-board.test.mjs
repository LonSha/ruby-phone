/* tests/todo-task-board.test.mjs — [P4-12] 待办与任务板判据
 *
 * 现场：`apps/taskentry` 只有入口卡表 / 收藏 / 生成任务段，全目录 grep「待办」零命中；
 * 而两源真源都在场（日程桥 advice 缓存 + punchcard_cards）。本套测试盯四件事：
 *   ① 三态不同形：两源都没读到 / 读到但零条 / 有行；
 *   ② 两源各自归因：日程读不到 ≠ 打卡读不到，且不互相牵连；
 *   ③ 不猜日基：timeBasis 缺失、或那一基的今日日键读不到 ⇒ 进「时间不详」并写明原因；
 *   ④ 截断只影响显示：栏头与总述的计数是全量，未列出的条数如实报。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { todoTaskBoard, todoTaskBoardLine, TASK_BOARD_LIMITS } from '../config/todo-task-board.js';

const REPO = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');

const STORY_DAY = '2044-10-01';
const REAL_DAY = '2026-12-06';

const aRow = (o) => Object.assign({
    idemKey: 'k1', source: 'calendar-memo', label: '日程', title: '去医院',
    dayKey: STORY_DAY, timeBasis: 'story', certainty: 'fact'
}, o);

const advice = (rows, o) => Object.assign({
    story: { dayKey: STORY_DAY }, real: { dayKey: REAL_DAY }, rows: rows
}, o);

const pCard = (date, items) => ({ id: 'c-' + date, date: date, items: items });

const pItem = (o) => Object.assign({ id: 'i1', title: '早起', done: false }, o);

const input = (o) => Object.assign({
    agenda: advice([aRow({})]),
    punch: [pCard(REAL_DAY, [pItem({})])],
    today: { storyDay: STORY_DAY, realDay: REAL_DAY }
}, o);

/* ---------- A1：三态不同形 ---------- */

test('A1 两源都没读到 / 读到但零条 / 有行 三态不同形', () => {
    const none = todoTaskBoard({ agenda: null, punch: null, today: {} });
    assert.equal(none.state, 'no-sources');
    assert.equal(none.counts.total, 0);

    const empty = todoTaskBoard({ agenda: advice([]), punch: [], today: input({}).today });
    assert.equal(empty.state, 'empty');
    assert.equal(empty.counts.total, 0);
    assert.notEqual(empty.state, none.state);

    const ready = todoTaskBoard(input({}));
    assert.equal(ready.state, 'ready');
    assert.equal(ready.counts.total, 2);
    /* 三态的总述必须三句不同的话（同一句话就是同一态）。 */
    assert.notEqual(none.line, empty.line);
    assert.notEqual(empty.line, ready.line);
});

/* ---------- A2：两源各自归因，缺一不牵连另一 ---------- */

test('A2 日程缺席不牵连打卡，反之亦然', () => {
    const noAgenda = todoTaskBoard(input({ agenda: null }));
    assert.equal(noAgenda.why.agenda, 'no-advice');
    assert.equal(noAgenda.why.punch, 'ok');
    assert.equal(noAgenda.state, 'ready', '打卡读到了就不是 no-sources');
    assert.equal(noAgenda.counts.total, 1);
    assert.match(noAgenda.line, /待办与任务/);

    const noPunch = todoTaskBoard(input({ punch: null }));
    assert.equal(noPunch.why.agenda, 'ok');
    assert.equal(noPunch.why.punch, 'no-punch');
    assert.equal(noPunch.counts.total, 1);

    /* 形状坏掉是第三种归因，不能与「没读到」混。 */
    const badPunch = todoTaskBoard(input({ punch: { broken: 'bad-json' } }));
    assert.equal(badPunch.why.punch, 'bad-punch');
    const badAgenda = todoTaskBoard(input({ agenda: { story: {}, real: {} } }));
    assert.equal(badAgenda.why.agenda, 'bad-advice');

    /* 缺口要出现在屏上：empty 态把没读到的面写进总述。 */
    const emptyWithGap = todoTaskBoard({ agenda: null, punch: [], today: input({}).today });
    assert.equal(emptyWithGap.state, 'empty');
    assert.match(emptyWithGap.line, /日程面没读到/);
});

/* ---------- A3：不猜日基 ---------- */

test('A3 缺 timeBasis 进时间不详；那一基今日日键读不到也不猜', () => {
    const noBasis = todoTaskBoard(input({
        agenda: advice([aRow({ timeBasis: '', dayKey: '2044-10-05' })]),
        punch: []
    }));
    assert.equal(noBasis.counts.undated, 1);
    assert.equal(noBasis.counts.today, 0);
    assert.equal(noBasis.buckets.undated[0].why, 'no-basis');
    assert.equal(noBasis.buckets.undated[0].whyText, '时间基不明');

    /* 剧情基的行在「剧情今日」读不到时，不许拿现实日去套。 */
    const noStoryToday = todoTaskBoard(input({
        agenda: advice([aRow({})]),
        punch: [],
        today: { storyDay: '', realDay: REAL_DAY }
    }));
    assert.equal(noStoryToday.counts.undated, 1);
    assert.equal(noStoryToday.buckets.undated[0].why, 'no-today');
    assert.equal(noStoryToday.buckets.undated[0].whyText, '今天的日键读不到');
    assert.equal(noStoryToday.counts.today, 0, '日键读不到时不许塞进今天');

    /* 没有日期的行：同样不猜，原因要单独说清。 */
    const noDay = todoTaskBoard(input({ agenda: advice([aRow({ dayKey: '' })]), punch: [] }));
    assert.equal(noDay.buckets.undated[0].why, 'no-day');
});

/* ---------- A4：四栏不合并 ---------- */

test('A4 逾期 / 今天 / 之后 分栏，逾期不并在今天里', () => {
    const b = todoTaskBoard(input({
        agenda: advice([
            aRow({ idemKey: 'past', title: '旧约', dayKey: '2044-09-30' }),
            aRow({ idemKey: 'now', title: '今天的事', dayKey: STORY_DAY }),
            aRow({ idemKey: 'next', title: '以后的事', dayKey: '2044-10-09' })
        ]),
        punch: []
    }));
    assert.equal(b.counts.overdue, 1);
    assert.equal(b.counts.today, 1);
    assert.equal(b.counts.later, 1);
    assert.equal(b.counts.total, 3);
    assert.equal(b.buckets.overdue[0].id, 'past');
    assert.equal(b.buckets.today[0].id, 'now');
    assert.equal(b.buckets.later[0].id, 'next');

    /* 栏内按日键升序（同日保持原序）。 */
    const sorted = todoTaskBoard(input({
        agenda: advice([
            aRow({ idemKey: 'b', title: '后', dayKey: '2044-10-03' }),
            aRow({ idemKey: 'a', title: '前', dayKey: '2044-10-02' })
        ]),
        punch: []
    }));
    assert.equal(sorted.buckets.later[0].id, 'a');
    assert.equal(sorted.buckets.later[1].id, 'b');
});

/* ---------- A5：打卡源只看未完成，按现实基分栏 ---------- */

test('A5 打卡已完成的不算待办；卡日期决定栏位', () => {
    const b = todoTaskBoard(input({
        agenda: advice([]),
        punch: [pCard(REAL_DAY, [pItem({ id: 'done', done: true }), pItem({ id: 'todo', title: '跑步' })])]
    }));
    assert.equal(b.counts.total, 1, 'done === true 的不是待办');
    assert.equal(b.buckets.today[0].id, 'todo');
    assert.equal(b.buckets.today[0].source, 'punch');
    assert.equal(b.buckets.today[0].sourceText, '打卡');

    const tomorrow = todoTaskBoard(input({
        agenda: advice([]),
        punch: [pCard('2026-12-07', [pItem({ id: 'x', title: '明天的' })])]
    }));
    assert.equal(tomorrow.counts.later, 1);

    /* 打卡走现实基：现实今日读不到时同样不猜。 */
    const noReal = todoTaskBoard(input({
        agenda: advice([]),
        punch: [pCard(REAL_DAY, [pItem({ id: 'y' })])],
        today: { storyDay: STORY_DAY, realDay: '' }
    }));
    assert.equal(noReal.counts.undated, 1);
    assert.equal(noReal.buckets.undated[0].why, 'no-today');
});

/* ---------- A6：截断只影响显示 ---------- */

test('A6 每栏最多 rowsPerBucket 行；计数是全量，未列出的如实报', () => {
    const cap = TASK_BOARD_LIMITS.rowsPerBucket;
    const many = [];
    for (let i = 0; i < cap + 3; i += 1) {
        many.push(aRow({ idemKey: 'k' + i, title: '事项' + i, dayKey: STORY_DAY }));
    }
    const b = todoTaskBoard(input({ agenda: advice(many), punch: [] }));
    assert.equal(b.counts.today, cap + 3, '计数不因截断而变');
    assert.equal(b.buckets.today.length, cap, '每栏最多 rowsPerBucket 行');
    assert.equal(b.hidden, 3);
    assert.match(b.line, /另有 3 项未列出/);

    /* 没截断时不许写「另有 0 项」。 */
    const small = todoTaskBoard(input({}));
    assert.equal(small.hidden, 0);
    assert.equal(/另有/.test(small.line), false);
});

/* ---------- A7：文案纪律 ---------- */

test('A7 没读到不许写成「今天没有待办」；有行时总述给分栏明细', () => {
    const none = todoTaskBoard({ agenda: null, punch: null, today: {} });
    assert.match(none.line, /不是「今天没有待办」/);
    assert.equal(/今天没有待办/.test(none.line.replace(/不是「今天没有待办」/, '')), false);

    const ready = todoTaskBoard(input({
        agenda: advice([
            aRow({ idemKey: 'p', dayKey: '2044-09-30' }),
            aRow({ idemKey: 't', dayKey: STORY_DAY })
        ]),
        punch: []
    }));
    assert.match(ready.line, /共 2 项/);
    assert.match(ready.line, /已逾期 1/);
    assert.match(ready.line, /今天 1/);
    /* 零条的栏不进总述（写「之后 0」等于报了一个不存在的读数）。 */
    assert.equal(/之后 0/.test(ready.line), false);

    assert.equal(todoTaskBoardLine(null), '待办与任务：读不出（没给板）');
});

/* ---------- A8：判据纯函数 + App 读宿主缓存 + 视图真插入 + 样式在活 CSS ---------- */

test('A8 判据不读时钟/不碰 DOM；App 读两源真源；视图真插入；样式在活 CSS', () => {
    const judge = fs.readFileSync(path.join(REPO, 'config/todo-task-board.js'), 'utf8');
    assert.equal(/Date\.now/.test(judge), false, '判据不许读时钟');
    assert.equal(/new Date/.test(judge), false, '判据不许建日期对象（时区会进读数）');
    assert.equal(/document\./.test(judge), false, '判据不许碰 DOM');
    assert.equal(/localStorage|sessionStorage/.test(judge), false, '判据不许读存储');

    const app = fs.readFileSync(path.join(REPO, 'apps/taskentry/taskentry-app.js'), 'utf8');
    assert.equal(/_scheduleAdviceCache/.test(app), true, '日程源要走宿主缓存');
    assert.equal(/PUNCH_CARDS_KEY/.test(app), true, '打卡键要取真源，不抄字符串');
    assert.equal(/'punchcard_cards'/.test(app), false, 'App 里不许再写死打卡键');
    assert.equal(/todo: this\._todoBoard\(\)/.test(app), true, '板要进 _vm');

    const data = fs.readFileSync(path.join(REPO, 'apps/punchcard/punchcard-data.js'), 'utf8');
    assert.equal(/export const PUNCH_CARDS_KEY = 'punchcard_cards'/.test(data), true, '键名真源在数据内核');

    const view = fs.readFileSync(path.join(REPO, 'apps/taskentry/taskentry-view.js'), 'utf8');
    assert.equal(/_todo\(vm\) \{/.test(view), true, '视图要有 _todo 段');
    assert.equal(/h \+= this\._todo\(vm\);/.test(view), true, '段要真插进 _html');
    assert.equal(/vm\.todo/.test(view), true, '段要消费 vm.todo');

    /* 样式必须落在被注入的活 CSS 上：taskentry 走 rp-entry.css 的 @import。 */
    const entry = fs.readFileSync(path.join(REPO, 'phone/design/rp-entry.css'), 'utf8');
    assert.equal(/taskentry\.v4\.css/.test(entry), true, 'v4 样式要真被注入');
    const css = fs.readFileSync(path.join(REPO, 'apps/taskentry/taskentry.v4.css'), 'utf8');
    assert.equal(/\.te-todo \{/.test(css), true, '样式要落在活 CSS');
    assert.equal(/\.te-todo-overdue \.te-todo-head/.test(css), true, '逾期栏要与其它栏区分');
    /* 样式不许写死浅色（深色常驻下会白底白字）。 */
    assert.equal(/#fff|#ffffff/i.test(css.slice(css.indexOf('.te-todo {'))), false);
});
