/* tests/reminder-board.test.mjs — [P4-7] 通知与提醒统一判据
 *
 * 现场：四源提醒归一（config/schedule-bridge.js）早已存在，index 每轮跑并挂缓存，
 * 但只有诊断页读它 —— 用户在通知中心看不到「今天还有哪几件该提醒」。
 * 测试盯三件事：
 *   ① 三态不同形：没读到 / 形状不对 / 跑过了但今天确实没有；
 *   ② 既定与预测分开计（预测被当成事实是最坏的一格），时间基不混；
 *   ③ 撤回的行带原因原文，不静默消失、不翻译成「已失效」。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { reminderBoard, reminderBoardLine, REMINDER_BOARD_LIMITS } from '../config/reminder-board.js';

const REPO = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');

const row = (o) => Object.assign({
    idemKey: 'k1', source: 'calendar-memo', label: '日程', title: '开会',
    detail: '', dayKey: 'D1', timeBasis: 'story', certainty: 'fact',
    deliver: 'self', canOpen: false, openWhy: ''
}, o);

/* ---------- A1：三态 ---------- */

test('A1 没读到 / 形状不对 / 今天没有 三态不同形', () => {
    for (const bad of [null, undefined, 0, '', [], 7]) {
        const b = reminderBoard(bad, null);
        assert.equal(b.available, false);
        assert.equal(b.why, 'unreadable');
        assert.match(b.note, /没读到提醒清单/);
    }
    const broken = reminderBoard({ rows: 'x' }, null);
    assert.equal(broken.available, false);
    assert.equal(broken.why, 'bad-advice');
    assert.match(broken.note, /不是数组/);
    assert.notEqual(broken.note, reminderBoard(null, null).note);

    const empty = reminderBoard({ rows: [], gaps: [{ source: 'cycle' }] }, null);
    assert.equal(empty.available, true);
    assert.equal(empty.why, 'empty');
    assert.equal(empty.total, 0);
    assert.match(empty.note, /今天没有要提醒的事/);
    assert.match(empty.note, /1 个源这轮没读到/);

    const l1 = reminderBoardLine(reminderBoard(null, null));
    const l2 = reminderBoardLine(broken);
    const l3 = reminderBoardLine(empty);
    assert.notEqual(l1, l2);
    assert.notEqual(l2, l3);
    assert.match(l1, /还没读到/);
    assert.match(l2, /形状不对/);
    assert.match(l3, /今天没有/);
    assert.equal(reminderBoardLine(null), '提醒：读数缺失');
});

/* ---------- A2：既定/预测、剧情基/现实基分开 ---------- */

test('A2 既定与预测分栏计数，时间基不混，投递责任各自计', () => {
    const b = reminderBoard({
        rows: [
            row({ idemKey: 'a', source: 'calendar-memo', timeBasis: 'story', certainty: 'fact', deliver: 'self' }),
            row({ idemKey: 'b', source: 'commitment', timeBasis: 'story', certainty: 'fact', deliver: 'bridge' }),
            row({ idemKey: 'c', source: 'cycle', timeBasis: 'real', certainty: 'prediction', deliver: 'bridge' }),
            row({ idemKey: 'd', source: 'anniversary', timeBasis: 'real', certainty: 'fact', deliver: 'self' })
        ]
    }, null);
    assert.equal(b.total, 4);
    assert.equal(b.fact, 3);
    assert.equal(b.prediction, 1);
    assert.equal(b.story, 2);
    assert.equal(b.real, 2);
    assert.equal(b.selfDeliver, 2);
    assert.equal(b.bridgeDeliver, 2);
    // 预测不能被并进「既定」
    assert.notEqual(b.fact, b.total);
    const line = reminderBoardLine(b);
    assert.match(line, /既定 3/);
    assert.match(line, /预测 1/);
});

/* ---------- A3：账本对账（已提醒 / 已撤回带原因） ---------- */

test('A3 已提醒与已撤回分别标出；撤回原因原样带，不翻译', () => {
    const ledger = {
        entries: [
            { idemKey: 'a', state: 'delivered' },
            { idemKey: 'b', state: 'withdrawn', why: 'source-removed' },
            { idemKey: 'zzz', state: 'delivered' }   // 账里有、本轮没有的，不该出现在清单
        ]
    };
    const b = reminderBoard({
        rows: [
            row({ idemKey: 'a', title: '已提醒的事' }),
            row({ idemKey: 'b', title: '被撤回的事' }),
            row({ idemKey: 'c', title: '还没提醒的事' })
        ]
    }, ledger);
    assert.equal(b.delivered, 1);
    assert.equal(b.withdrawn, 1);
    const byId = new Map(b.rows.map((r) => [r.idemKey, r]));
    assert.equal(byId.get('a').delivered, true);
    assert.equal(byId.get('a').withdrawn, false);
    assert.equal(byId.get('b').withdrawn, true);
    assert.equal(byId.get('b').delivered, false);
    assert.equal(byId.get('b').why, 'source-removed', '撤回原因要原样带（不翻成「已失效」）');
    assert.equal(byId.get('c').delivered, false);
    assert.equal(byId.get('c').withdrawn, false);
    assert.match(b.note, /已提醒 1/);
    assert.match(b.note, /已撤回 1/);
    // 行序照抄 advice，不重排
    assert.deepEqual(b.rows.map((r) => r.idemKey), ['a', 'b', 'c']);
});

/* ---------- A4：不补行 ---------- */

test('A4 不替 bridge 补行：缺剧情钟时 rows 里没有的那条不会被造出来', () => {
    // bridge 在缺剧情钟时**刻意不产**日历行，只记 gap。本模块只读 rows。
    const b = reminderBoard({
        rows: [row({ idemKey: 'anniversary-1', source: 'anniversary', timeBasis: 'real' })],
        gaps: [{ source: 'calendar-memo', reason: 'story-missing' }, { source: 'commitment', reason: 'story-missing' }],
        story: { missing: true, why: 'story-missing' }
    }, null);
    assert.equal(b.total, 1, '只有源真的产了的那一行');
    assert.equal(b.gaps, 2);
    assert.equal(b.rows.some((r) => r.source === 'calendar-memo'), false, '不许补出日历行');
    assert.match(b.note, /2 个源没读到/);
});

/* ---------- A5：截断 ---------- */

test('A5 行数上限只影响显示，计数照实并报未列出', () => {
    const rows = [];
    for (let i = 0; i < 9; i++) rows.push(row({ idemKey: 'k' + i, title: 'T' + i }));
    const b = reminderBoard({ rows }, null, { rows: 3 });
    assert.equal(b.total, 9);
    assert.equal(b.shown, 3);
    assert.equal(b.hidden, 6);
    assert.match(b.note, /另有 6 件未列出/);
    assert.equal(REMINDER_BOARD_LIMITS.rows, 6);
    const dflt = reminderBoard({ rows }, null);
    assert.equal(dflt.shown, 6);
    assert.equal(dflt.hidden, 3);
    // 给 0 抬到 1，不静默变空
    const zero = reminderBoard({ rows }, null, { rows: 0 });
    assert.equal(zero.limits.rows, 1);
    assert.equal(zero.shown, 1);
});

/* ---------- A6：坏行与未知档 ---------- */

test('A6 缺幂等键的行计 malformed 不进清单；认不出的档位单列不冒充既定', () => {
    const b = reminderBoard({
        rows: [
            row({ idemKey: 'ok' }),
            row({ idemKey: '' }),
            null,
            row({ idemKey: 'weird', certainty: 'maybe', timeBasis: 'dream', deliver: 'nobody' })
        ]
    }, null);
    assert.equal(b.malformed, 2);
    assert.equal(b.total, 2, '缺幂等键的两条不进清单');
    assert.equal(b.unknownCertainty, 1, '认不出的定性单列，不并进既定');
    assert.equal(b.unknownBasis, 1);
    assert.equal(b.fact, 1);
    assert.equal(b.prediction, 0);
    const weird = b.rows.find((r) => r.idemKey === 'weird');
    assert.equal(weird.certainty, 'unknown');
    assert.equal(weird.basis, 'unknown');
    assert.equal(weird.deliver, 'unknown');
});

/* ---------- A7：标题截断 ---------- */

test('A7 标题按上限截断（只影响显示），原 detail 也截断', () => {
    const long = '很长的提醒标题'.repeat(8);
    const b = reminderBoard({ rows: [row({ idemKey: 'x', title: long, detail: long })] }, null, { titleChars: 6 });
    assert.equal(b.rows[0].title.length, 7, '6 字 + 省略号');
    assert.match(b.rows[0].title, /…$/);
    assert.ok(b.rows[0].detail.length <= 13);
});

/* ---------- A8：两处接线 ---------- */

test('A8 App 经宿主缓存取数、通知中心渲染区块，视图不重排不翻译', () => {
    const app = fs.readFileSync(path.join(REPO, 'apps/notifications/notifications-app.js'), 'utf8');
    assert.match(app, /import \{ reminderBoard as reminderBoardOf \} from '\.\.\/\.\.\/config\/reminder-board\.js'/);
    assert.match(app, /reminderBoard\(opts\)\s*\{/);
    assert.match(app, /_scheduleAdviceCache/, '要读宿主那份缓存（不自己重算）');
    assert.match(app, /_scheduleLedgerCache/);

    const view = fs.readFileSync(path.join(REPO, 'apps/notifications/notification-center-view.js'), 'utf8');
    assert.match(view, /import \{ reminderBoardLine \} from '\.\.\/\.\.\/config\/reminder-board\.js'/);
    assert.match(view, /_reminderSection\(\)\s*\{/);
    assert.match(view, /\$\{this\._reminderSection\(\)\}/, '区块要真的插进页面');
    /* 定位**方法定义**（`() {`），不能只找 `_reminderSection()` —— 那会先命中
     * render 里的调用点，切出来的段会横跨半个文件（别的 .sort( 就被误判）。 */
    const at = view.indexOf('_reminderSection() {');
    assert.ok(at > 0, '要找到方法定义');
    const seg = view.slice(at, view.indexOf('_groupHtml(g)', at));
    assert.equal(/\.sort\(/.test(seg), false, '视图禁止重排');
    assert.match(seg, /reminderBoardLine\(b\)/, '读数走判据');
    assert.match(seg, /r\.why/, '撤回原因要带出来');
});
