/* tests/weather-agenda-card.test.mjs — [P4-11] 天气与日程卡判据
 *
 * 现场：天气页此前完全没有日程（grep 日程/schedule/agenda 只有一条无关命中），
 * 而日程真源（schedule-bridge → _scheduleAdviceCache）早就在。
 * 测试盯四件事：
 *   ① 归因分开：天气读不到 ≠ 没读数；日程没读到 ≠ 今天没有安排；
 *   ② 不猜日期基：timeBasis 缺失或那一基日键读不到 ⇒ 进「判不了」栏，不丢不塞；
 *   ③ 既定与预测分栏（预测被当事实是最坏的一格）；
 *   ④ 不编天气：判不了下不下雨就不写，过期读数要标出来。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { weatherAgendaCard, weatherAgendaCardLine, WEATHER_AGENDA_LIMITS } from '../config/weather-agenda-card.js';

const REPO = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');

const STORY_DAY = '2044-10-01';
const REAL_DAY = '2026-12-06';

const wRow = (o) => Object.assign({
    slot: 'char', has: true, city: '成都', desc: '小雨', tempText: '12℃',
    isRain: true, isStale: false, ageText: ''
}, o);

const aRow = (o) => Object.assign({
    idemKey: 'k1', source: 'calendar-memo', label: '日程', title: '去医院',
    dayKey: STORY_DAY, timeBasis: 'story', certainty: 'fact'
}, o);

const input = (o) => Object.assign({
    weather: { hasAny: true, rows: [wRow({})] },
    advice: { story: { dayKey: STORY_DAY }, real: { dayKey: REAL_DAY }, rows: [aRow({})] },
    currentDays: { storyDay: STORY_DAY, realDay: REAL_DAY }
}, o);

/* ---------- A1：三态 ---------- */

test('A1 今天说不准 / 今天零条 / 有安排 三态不同形', () => {
    const noToday = weatherAgendaCard(input({ currentDays: {} }));
    assert.equal(noToday.state, 'no-today');
    assert.equal(noToday.today.total, 0);
    assert.match(noToday.agendaLine, /今天说不准/);
    assert.equal(/没有安排/.test(noToday.agendaLine), false, '说不准 ≠ 没有安排');

    const empty = weatherAgendaCard(input({ advice: { story: { dayKey: STORY_DAY }, real: null, rows: [] } }));
    assert.equal(empty.state, 'empty');
    assert.match(empty.agendaLine, /今天没有安排/);
    assert.match(empty.agendaLine, /确实零条/);

    const ready = weatherAgendaCard(input());
    assert.equal(ready.state, 'ready');
    assert.equal(ready.today.total, 1);
    assert.match(ready.agendaLine, /今天 1 件/);

    const texts = [noToday.agendaLine, empty.agendaLine, ready.agendaLine];
    assert.equal(new Set(texts).size, 3, '三态三句必须互不相同');
});

/* ---------- A2：归因分开 ---------- */

test('A2 天气与日程各自归因，缺一不牵连另一', () => {
    /* 天气读不到（weather 非对象）+ 日程正常 */
    const noW = weatherAgendaCard(input({ weather: null }));
    assert.equal(noW.weatherWhy, 'unreadable');
    assert.match(noW.weatherLine, /天气读不到/);
    assert.equal(noW.agendaWhy, 'ok');
    assert.equal(noW.state, 'ready');

    /* 有天气对象但零读数 */
    const noReading = weatherAgendaCard(input({ weather: { hasAny: false, rows: [wRow({ has: false })] } }));
    assert.equal(noReading.weatherWhy, 'none');
    assert.match(noReading.weatherLine, /还没有天气读数/);
    assert.notEqual(noReading.weatherLine, noW.weatherLine);

    /* 日程中枢没跑过 */
    const noAdv = weatherAgendaCard(input({ advice: null }));
    assert.equal(noAdv.agendaWhy, 'no-advice');
    assert.match(noAdv.agendaLine, /中枢还没跑过这一轮/);
    assert.match(noAdv.agendaLine, /不是今天没有安排/, '没读到要明说「不是没有安排」（防误读）');
    assert.equal(noAdv.state, 'no-today', '没读到不落到 empty');

    /* 清单形状坏 */
    const bad = weatherAgendaCard(input({ advice: { story: { dayKey: STORY_DAY }, rows: 'x' } }));
    assert.equal(bad.agendaWhy, 'bad-advice');
    assert.match(bad.agendaLine, /形状不对/);
    assert.notEqual(bad.agendaLine, noAdv.agendaLine);
});

/* ---------- A3：不猜日期基 ---------- */

test('A3 不猜日期基：缺 timeBasis 进判不了栏；不是今天的行不列', () => {
    const r = weatherAgendaCard(input({
        advice: {
            story: { dayKey: STORY_DAY }, real: { dayKey: REAL_DAY },
            rows: [
                aRow({ idemKey: 'a', title: '今天的事' }),
                aRow({ idemKey: 'b', title: '没标日期基', timeBasis: '' }),
                aRow({ idemKey: 'c', title: '昨天的事', dayKey: '2044-09-30' })
            ]
        }
    }));
    assert.equal(r.today.fact.length, 1);
    assert.equal(r.today.fact[0].title, '今天的事');
    const unknown = r.today.unknown.find((u) => u.title === '没标日期基');
    assert.ok(unknown, '没标日期基要进判不了栏（不许丢）');
    assert.match(unknown.why, /没标日期基/);
    assert.equal(r.today.total, 2, '昨天那条不进今天卡');
    assert.equal(r.today.fact.some((i) => i.title === '昨天的事'), false);
});

/* ---------- A4：既定/预测/判不了 ---------- */

test('A4 既定与预测分栏，未标的一律进判不了栏', () => {
    const r = weatherAgendaCard(input({
        advice: {
            story: { dayKey: STORY_DAY }, real: { dayKey: REAL_DAY },
            rows: [
                aRow({ idemKey: 'a', title: '既定事', certainty: 'fact' }),
                aRow({ idemKey: 'b', title: '预测事', certainty: 'predict' }),
                aRow({ idemKey: 'c', title: '没标事', certainty: '' })
            ]
        }
    }));
    assert.deepEqual(r.today.fact.map((i) => i.title), ['既定事']);
    assert.deepEqual(r.today.predict.map((i) => i.title), ['预测事']);
    assert.equal(r.today.unknown.length, 1);
    assert.equal(r.today.unknown[0].title, '没标事');
    assert.match(r.today.unknown[0].why, /没标既定还是预测/);
    assert.match(r.agendaLine, /既定 1/);
    assert.match(r.agendaLine, /预测 1/);
    assert.match(r.agendaLine, /判不了 1/);
});

/* ---------- A5：日键读不到不丢行 ---------- */

test('A5 那一基的日键读不到，行进判不了栏并写明原因', () => {
    const r = weatherAgendaCard(input({
        advice: {
            story: { dayKey: STORY_DAY }, real: null,
            rows: [aRow({ idemKey: 'a', title: '现实基的事', timeBasis: 'real', dayKey: REAL_DAY })]
        },
        currentDays: { storyDay: STORY_DAY, realDay: '' }
    }));
    assert.equal(r.today.fact.length, 0);
    assert.equal(r.today.unknown.length, 1, '行不许丢，也不许塞进今天');
    assert.match(r.today.unknown[0].why, /墙钟日读不到/);

    /* 只有 realDay 时，story 基的行同样进判不了栏 */
    const r2 = weatherAgendaCard(input({
        advice: { story: null, real: { dayKey: REAL_DAY }, rows: [aRow({ idemKey: 'a' })] },
        currentDays: { storyDay: '', realDay: REAL_DAY }
    }));
    assert.equal(r2.today.unknown.length, 1);
    assert.match(r2.today.unknown[0].why, /剧情日读不到/);
});

/* ---------- A6：上限 ---------- */

test('A6 上限：给 0 抬到 1、给非数回默认、截断报剩余', () => {
    assert.equal(WEATHER_AGENDA_LIMITS.rows, 5);
    const rows = [];
    for (let i = 0; i < 8; i++) rows.push(aRow({ idemKey: 'k' + i, title: '事' + i }));
    const adv = { story: { dayKey: STORY_DAY }, real: { dayKey: REAL_DAY }, rows };

    const cut = weatherAgendaCard(input({ advice: adv }), { rows: 3 });
    assert.equal(cut.today.fact.length, 3);
    assert.equal(cut.hidden, 5);
    assert.equal(cut.today.total, 8, '总和不受截断影响');

    const zero = weatherAgendaCard(input({ advice: adv }), { rows: 0 });
    assert.equal(zero.today.fact.length, 1, '给了 0 抬到 floor 1');

    const dft = weatherAgendaCard(input({ advice: adv }), { rows: 'x' });
    assert.equal(dft.today.fact.length, WEATHER_AGENDA_LIMITS.rows);

    /* 标题超宽截断，不影响计数 */
    const long = weatherAgendaCard(input({
        advice: { story: { dayKey: STORY_DAY }, real: { dayKey: REAL_DAY },
            rows: [aRow({ title: '一个非常非常非常长的事项名称超上限' })] }
    }), { titleChars: 4 });
    assert.equal(long.today.fact[0].title.length, 5);
});

/* ---------- A7：不编天气 ---------- */

test('A7 天气文案：判不了的不写、过期要标、缺失字段不留空位', () => {
    const rainUnknown = weatherAgendaCard(input({ weather: { hasAny: true, rows: [wRow({ isRain: null })] } }));
    assert.equal(/在下雨/.test(rainUnknown.weatherLine), false, 'isRain 判不了不许写「在下雨」');

    const noTemp = weatherAgendaCard(input({ weather: { hasAny: true, rows: [wRow({ tempText: '', tempC: null })] } }));
    assert.equal(/℃/.test(noTemp.weatherLine), false);

    const stale = weatherAgendaCard(input({ weather: { hasAny: true, rows: [wRow({ isStale: true, ageText: '3 小时' })] } }));
    assert.match(stale.weatherLine, /未必是当下/);

    /* 只有地点 */
    const cityOnly = weatherAgendaCard(input({ weather: { hasAny: true, rows: [wRow({ desc: '', tempText: '', isRain: null })] } }));
    assert.match(cityOnly.weatherLine, /成都/);
    assert.match(cityOnly.weatherLine, /角色所在地/);

    /* 两处都有时用「｜」并排，不顺带编第三个地方 */
    const two = weatherAgendaCard(input({
        weather: { hasAny: true, rows: [wRow({}), wRow({ slot: 'user', city: '上海', desc: '晴', tempText: '20℃', isRain: false })] }
    }));
    assert.match(two.weatherLine, /角色所在地/);
    assert.match(two.weatherLine, /你所在地/);
    assert.equal((two.weatherLine.match(/｜/g) || []).length, 1);
});

/* ---------- A8：接线与纪律 ---------- */

test('A8 判据纯函数 + App 读宿主缓存 + 视图真插入 + 样式在活 CSS', () => {
    const src = fs.readFileSync(path.join(REPO, 'config/weather-agenda-card.js'), 'utf8');
    for (const bad of ['Date.now(', 'new Date(', 'localStorage', 'document.', 'window.', 'performance.now(']) {
        assert.equal(src.includes(bad), false, '纯判据不得出现 ' + bad);
    }
    assert.match(src, /import \{ numOrNull \} from '\.\/num-gate\.js'/);

    const app = fs.readFileSync(path.join(REPO, 'apps/weather/weather-app.js'), 'utf8');
    assert.match(app, /import \{ weatherAgendaCard, weatherAgendaCardLine \} from '\.\.\/\.\.\/config\/weather-agenda-card\.js'/);
    assert.match(app, /_agendaAdvice\(\)\s*\{/);
    assert.match(app, /_scheduleAdviceCache/, '读宿主那份缓存（与通知中心同源）');
    assert.match(app, /_agendaInput\(\)\s*\{/);
    assert.match(app, /agendaCard\(opts\)\s*\{/);
    assert.match(app, /agendaCardLine\(opts\)\s*\{/);
    /* 今天不读时钟：日键取自 advice */
    const inAt = app.indexOf('_agendaInput() {');
    const inSeg = app.slice(inAt, app.indexOf('\n    }', inAt));
    assert.match(inSeg, /adv\.story\.dayKey/);
    assert.match(inSeg, /adv\.real\.dayKey/);

    const view = fs.readFileSync(path.join(REPO, 'apps/weather/weather-view.js'), 'utf8');
    assert.match(view, /_agendaCardHTML\(\)\s*\{/);
    assert.match(view, /parts\.push\(this\._agendaCardHTML\(\)\)/, '卡要真的插进「现在」页');
    assert.match(view, /this\.app\.agendaCard\(\)/);
    assert.match(view, /weatherLine/, '文案走判据出口');
    assert.match(view, /this\.app\.agendaCardLine\(\)/, '一行总述要真被消费（挂 title）');
    assert.equal(/c\.today\.fact/.test(view), true);
    assert.match(view, /判不了/);

    /* weather 的活 CSS 是 weather.v4.css（view 里 _loadV4CSS 注入），样式必须在那里 */
    assert.match(view, /new URL\('\.\/weather\.v4\.css', import\.meta\.url\)\.href/);
    const css = fs.readFileSync(path.join(REPO, 'apps/weather/weather.v4.css'), 'utf8');
    assert.match(css, /\.wth-agenda\s*\{/);
    assert.match(css, /\.wth-agenda-item\s*\{/);
});