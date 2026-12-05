/* tests/wallet-report.test.mjs — [P4-8] 钱包玩家报表判据
 *
 * 现场：`projectWallet` 只给「账户余额 / 最近流水」，`summaryLine()` 只有
 * `账户 N 个 · 流水 M 笔` —— 用户想知道「赚了多少 / 花在哪 / 哪天花得最狠」
 * 一个数都答不出，而每条流水本来就带 delta 与 timestamp。
 * 测试盯四件事：
 *   ① 三态不同形：没这面 / 形状坏 / 有面但零笔，三句互不相同；
 *   ② 缺失不填 0：delta 判不了的笔不并进收支，账户金额判不了的记「未记」；
 *   ③ 不编时间：无 timestamp 的笔进 untimed，不进日统计，也不拿 floor 当日期；
 *   ④ 截断只影响显示：另报名目/天数，全量条数不因截断而变。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { walletReport, walletReportLine, WALLET_REPORT_LIMITS } from '../config/wallet-report.js';
import { dayKeyOf } from '../config/pure-time.js';

const REPO = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');

/** 造一笔流水（默认带可判金额） */
const tx = (o) => Object.assign({ name: '某事', desc: '', delta: 0, floor: 1 }, o);

/** 造一个已就绪的账面 */
const ledger = (log, money) => ({ money: money || { cash: { name: '现金', amount: 100 } }, moneyLog: log });

/* 固定时间戳（用 dayKeyOf 现算期望，避免时区假设） */
const T1 = Date.UTC(2044, 9, 1, 10, 0, 0);
const T2 = Date.UTC(2044, 9, 2, 10, 0, 0);
const T3 = Date.UTC(2044, 9, 3, 10, 0, 0);
const D1 = dayKeyOf(T1);
const D2 = dayKeyOf(T2);
const D3 = dayKeyOf(T3);

/* ---------- A1：三态不同形 ---------- */

test('A1 没这面 / 形状坏 / 有面零笔 三态不同形', () => {
    for (const bad of [null, undefined, 0, '', [], 'ledger', 7]) {
        const r = walletReport(bad);
        assert.equal(r.state, 'no-ledger', '非对象一律「没这面」');
        assert.equal(r.reason, 'no-ledger');
        assert.match(walletReportLine(bad), /没有金钱账面/);
    }
    /* moneyLog 给了字符串：读不动 ≠ 没有 */
    const broken = walletReport({ money: {}, moneyLog: 'oops' });
    assert.equal(broken.state, 'bad-ledger');
    assert.match(walletReportLine({ money: {}, moneyLog: 'oops' }), /形状不可读/);
    /* 两面都没有：这面在，但结构不可读 */
    assert.equal(walletReport({}).state, 'bad-ledger');

    const empty = walletReport({ money: {}, moneyLog: [] });
    assert.equal(empty.state, 'empty');
    assert.equal(empty.txCount, 0);
    assert.equal(empty.income, null, '空账的收入是「判不了」，不是 0 元');
    assert.equal(empty.net, null);
    assert.match(walletReportLine({ money: {}, moneyLog: [] }), /还没有记过账/);

    const s1 = walletReportLine(null);
    const s2 = walletReportLine({ money: {}, moneyLog: 'oops' });
    const s3 = walletReportLine({ money: {}, moneyLog: [] });
    assert.notEqual(s1, s2);
    assert.notEqual(s2, s3);
    assert.notEqual(s1, s3);
});

/* ---------- A2：收支合计与「不并入」 ---------- */

test('A2 收支合计只算可判笔，判不了的单列计数且不压成 0', () => {
    const r = walletReport(ledger([
        tx({ name: '打工', delta: 300, timestamp: T1, floor: 10 }),
        tx({ name: '买菜', delta: -80, timestamp: T1, floor: 11 }),
        tx({ name: '车费', delta: -20, timestamp: T2, floor: 12 }),
        tx({ name: '抹零', delta: '', timestamp: T2, floor: 13 })
    ]));
    assert.equal(r.state, 'ready');
    assert.equal(r.txCount, 4);
    assert.equal(r.counted, 3);
    assert.equal(r.unknownDelta, 1, '金额判不了的笔要单列');
    assert.equal(r.income, 300);
    assert.equal(r.expense, 100, '支出报正数（80 + 20）');
    assert.equal(r.net, 200);

    /* 收入一笔都没判出来 ⇒ income 是 null，不是 0；net 仍可算（支出侧可判） */
    const onlyOut = walletReport(ledger([tx({ name: '买菜', delta: -50, timestamp: T1 })]));
    assert.equal(onlyOut.income, null);
    assert.equal(onlyOut.expense, 50);
    assert.equal(onlyOut.net, -50);

    /* 一笔都判不了 ⇒ 三个数全 null（不是「花了 0 元」） */
    const blind = walletReport(ledger([
        tx({ name: '甲', delta: null }), tx({ name: '乙', delta: '  ' }), tx({ name: '丙', delta: undefined })
    ]));
    assert.equal(blind.state, 'ready');
    assert.equal(blind.counted, 0);
    assert.equal(blind.unknownDelta, 3);
    assert.equal(blind.income, null);
    assert.equal(blind.expense, null);
    assert.equal(blind.net, null);
    assert.match(walletReportLine(ledger([tx({ delta: null })])), /净 不可判/);

    /* 0 元转账算「可判」但不进收支 */
    const zero = walletReport(ledger([tx({ name: '转账', delta: 0, timestamp: T1 })]));
    assert.equal(zero.counted, 1);
    assert.equal(zero.income, null);
    assert.equal(zero.expense, null);
    assert.equal(zero.net, 0);
});

/* ---------- A3：账户金额缺失不写 0 ---------- */

test('A3 账户金额判不了的记「未记」并计数，绝不写成 0 元', () => {
    const r = walletReport(ledger([], {
        cash: { name: '现金', amount: 120 },
        card: { name: '银行卡' },
        ghost: { amount: '' }
    }));
    assert.equal(r.accounts, 3);
    assert.equal(r.accountsNoAmount, 2, '缺 amount 与空串都算「未记」');
    const line = walletReportLine(ledger([], { cash: { name: '现金', amount: 120 }, card: { name: '银行卡' } }));
    assert.match(line, /1 个账户金额未记/);

    /* 有账户但零流水：state 仍是 ready（有可展示的账），不是 empty */
    const acctOnly = walletReport(ledger([], { cash: { name: '现金', amount: 5 } }));
    assert.equal(acctOnly.state, 'ready');
    assert.equal(acctOnly.txCount, 0);
    assert.equal(acctOnly.byName.length, 0);
});

/* ---------- A4：按名目聚合与截断 ---------- */

test('A4 按名目聚合、按体量排序，截断只影响显示并报剩余', () => {
    const r = walletReport(ledger([
        tx({ name: '甲', delta: 100, timestamp: T1 }),
        tx({ name: '甲', delta: -30, timestamp: T1 }),
        tx({ name: '乙', delta: -400, timestamp: T2 }),
        tx({ name: '丙', delta: 5, timestamp: T3 }),
        tx({ name: '丁', delta: '', timestamp: T3 })
    ]), { rows: 3 });
    assert.equal(r.byNameAll, 4);
    assert.equal(r.byName.length, 3);
    assert.equal(r.hidden.byName, 1);
    assert.deepEqual(r.byName.map((b) => b.name), ['乙', '甲', '丙'], '按体量降序');

    const jia = r.byName.find((b) => b.name === '甲');
    assert.equal(jia.count, 2);
    assert.equal(jia.income, 100);
    assert.equal(jia.expense, 30);
    /* 丁 只有一笔不可判：它排最后（体量 0），但未被丢掉 —— 用全量上限再看一次 */
    const all = walletReport(ledger([
        tx({ name: '甲', delta: 100, timestamp: T1 }),
        tx({ name: '乙', delta: -400, timestamp: T2 }),
        tx({ name: '丙', delta: 5, timestamp: T3 }),
        tx({ name: '丁', delta: '', timestamp: T3 })
    ]), { rows: 8 });
    const dingB = all.byName.find((b) => b.name === '丁');
    assert.ok(dingB, '不可判的名目也要出现在清单里（不能因为算不出钱就消失）');
    assert.equal(dingB.unknown, 1);
    assert.equal(dingB.income, null);
    assert.equal(dingB.expense, null);

    /* 未具名：name / key 都没有时给明确占位，不写成空串 */
    const noname = walletReport(ledger([tx({ name: '', key: '', delta: 1, timestamp: T1 })]));
    assert.equal(noname.byName[0].name, '（未具名）');
});

/* ---------- A5：按日与 untimed ---------- */

test('A5 日统计只认 timestamp，无时间的单列 untimed，不补空桶', () => {
    const r = walletReport(ledger([
        tx({ name: '甲', delta: 10, timestamp: T1 }),
        tx({ name: '乙', delta: -30, timestamp: T3 }),
        tx({ name: '丙', delta: 7, floor: 20 })   // 只有楼层，没有时间
    ]));
    assert.equal(r.byDayAll, 2, '只有两天有日期');
    assert.deepEqual(r.byDay.map((d) => d.day), [D1, D3], '按日键升序，中间那天不补 0 元桶');
    assert.equal(r.byDay.some((d) => d.day === D2), false);
    assert.equal(r.byDay[0].income, 10);
    assert.equal(r.byDay[1].expense, 30);

    assert.ok(r.untimed, '无时间的笔要有专门的桶');
    assert.equal(r.untimed.count, 1);
    assert.equal(r.untimed.income, 7);
    assert.equal(r.byDay.some((d) => d.day === ''), false, '楼层不许冒充日期');

    /* timestamp 非法（NaN / 字符串非数）也不编：仍进 untimed */
    const bad = walletReport(ledger([
        tx({ name: '甲', delta: 1, timestamp: 'yesterday' }),
        tx({ name: '乙', delta: 2, timestamp: NaN })
    ]));
    assert.equal(bad.byDayAll, 0);
    assert.equal(bad.untimed.count, 2);
    assert.equal(bad.untimed.income, 3);

    /* 一个 untimed 也没有 ⇒ 该字段保持 null（不造一个空桶出去） */
    assert.equal(walletReport(ledger([tx({ delta: 1, timestamp: T1 })])).untimed, null);
});

/* ---------- A6：最大单笔 ---------- */

test('A6 最大单笔按 |delta| 取，时间只报有的（无时间不编日期）', () => {
    const r = walletReport(ledger([
        tx({ name: '甲', delta: 300, timestamp: T1, floor: 5 }),
        tx({ name: '乙', delta: -500, timestamp: T2, floor: 9 }),
        tx({ name: '丙', delta: 100, timestamp: T3, floor: 12 })
    ]));
    assert.ok(r.top);
    assert.equal(r.top.name, '乙');
    assert.equal(r.top.delta, -500);
    assert.match(r.top.time, new RegExp(D2));
    assert.match(r.top.time, /第9楼/);

    /* 最大那笔没有 timestamp ⇒ 只报楼层，不补日期 */
    const noTs = walletReport(ledger([tx({ name: '丁', delta: -900, floor: 30 })]));
    assert.equal(noTs.top.time, '第30楼');
    /* 连楼层都没有 ⇒ 空串（不写「未知时间」这种假信息） */
    assert.equal(walletReport(ledger([tx({ name: '戊', delta: -900, floor: undefined })])).top.time, '');
});

/* ---------- A7：上限语义 ---------- */

test('A7 行数上限：给 0 抬到 1、给非数回默认、日桶截断取最近', () => {
    assert.equal(WALLET_REPORT_LIMITS.rows, 8);
    const log = [];
    for (let i = 0; i < 12; i++) log.push(tx({ name: 'N' + i, delta: -(i + 1), timestamp: T1 + i * 1000 }));
    const once = ledger(log);

    const zero = walletReport(once, { rows: 0 });
    assert.equal(zero.byName.length, 1, '给了 0 抬到 floor 1，不回退默认 8');
    assert.equal(zero.byNameAll, 12);
    assert.equal(zero.hidden.byName, 11);

    const dft = walletReport(once, { rows: 'x' });
    assert.equal(dft.byName.length, WALLET_REPORT_LIMITS.rows);

    /* 日桶超上限：留最近的 N 个，被截的报计数 */
    const manyDays = [];
    for (let i = 0; i < 10; i++) manyDays.push(tx({ name: 'D' + i, delta: 1, timestamp: T1 + i * 86400000 }));
    const dd = walletReport(ledger(manyDays), { rows: 4 });
    assert.equal(dd.byDayAll, 10);
    assert.equal(dd.byDay.length, 4);
    assert.equal(dd.hidden.byDay, 6);
    const keys = dd.byDay.map((d) => d.day);
    assert.deepEqual(keys, keys.slice().sort(), '截断后仍按日键升序');
    assert.equal(keys[3], dayKeyOf(T1 + 9 * 86400000), '留的是最近那几天');

    /* nameChars 只截显示，不影响聚合键的计数 */
    const clipped = walletReport(ledger([tx({ name: '一个非常非常长的名目名称', delta: 1, timestamp: T1 })]), { nameChars: 4 });
    assert.equal(clipped.byName[0].name.length, 5, '4 字 + 省略号');
    assert.equal(clipped.byNameAll, 1);
});

/* ---------- A8：接线与纪律 ---------- */

test('A8 判据纯函数：不读时钟/不碰 DOM/不写盘，App 与视图真接上', () => {
    const src = fs.readFileSync(path.join(REPO, 'config/wallet-report.js'), 'utf8');
    for (const bad of ['Date.now(', 'new Date(', 'localStorage', 'sessionStorage', 'document.', 'window.', 'performance.now(']) {
        assert.equal(src.includes(bad), false, '纯判据不得出现 ' + bad);
    }
    assert.match(src, /export function walletReport\(/);
    assert.match(src, /export function walletReportLine\(/);
    assert.match(src, /import \{ numOrNull \} from '\.\/num-gate\.js'/, '取数走统一数值门');
    assert.match(src, /import \{ dayKeyOf \} from '\.\/pure-time\.js'/, '日期走统一日键');
    assert.equal(/\.sort\(/.test(src.split('export function walletReportLine')[0]), true, '排序只在报表侧做');

    const app = fs.readFileSync(path.join(REPO, 'apps/wallet/wallet-app.js'), 'utf8');
    assert.match(app, /import \{ walletReport, walletReportLine \} from '\.\.\/\.\.\/config\/wallet-report\.js'/);
    assert.match(app, /report\(opts = \{\}\)\s*\{/);
    assert.match(app, /reportLine\(opts = \{\}\)\s*\{/);
    assert.match(app, /walletReport\(this\.walletFace\(\)\.ledger, opts\)/, '报表与明细读同一次账面');

    const view = fs.readFileSync(path.join(REPO, 'apps/wallet/wallet-view.js'), 'utf8');
    assert.match(view, /import \{ walletReport \} from '\.\.\/\.\.\/config\/wallet-report\.js'/);
    assert.match(view, /_reportCard\(face\)\s*\{/, '要有报表卡');
    assert.match(view, /this\._reportCard\(face\),/, '卡要真的插进页面');
    /* 报表卡要排在明细之前：先总览后流水 */
    assert.ok(view.indexOf('this._reportCard(face),') < view.indexOf('this._accountsCard(face, proj),'),
        '报表卡必须在账户/流水卡之前');

    /* 定位方法**定义**，不能只找调用点（否则段会横跨半个文件，别的 .sort( 被误判） */
    const at = view.indexOf('_reportCard(face) {');
    assert.ok(at > 0, '要找到方法定义');
    const seg = view.slice(at, view.indexOf('_accountsCard(face, proj) {', at));
    assert.equal(/\.sort\(/.test(seg), false, '视图不得重排判据给的顺序');
    assert.match(seg, /walletReport\(face && face\.ledger/, '读数走判据，视图不自算');
    assert.match(seg, /不可判/, '判不了要明说');
    assert.match(seg, /this\.app\.reportLine\(\)/, '三态文案走判据出口（视图不各写一句）');
    assert.match(seg, /另有 ' \+ r\.untimed\.count[\s\S]{0,40}?笔没有日期/, '无时间的笔要如实报');
});