/* tests/secret-hint.test.mjs — [P4-5] 秘密提示判据
 *
 * 这一条的现场：插件有秘密账本并且自己会渲染注入块，手机侧 grep 不到任何消费点。
 * 测试盯三件事：
 *   ① **正文一个字都不许出模块** —— 判据返回的对象里连 `secret` 字段都不能有；
 *   ② 三态不同形：没收到账本 / 账本形状不对 / 账本是空的；
 *   ③ 进度判不了要单列（不压成 0），进度到顶但没标揭露要单列（stale）。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { secretHint, secretHintLine, SECRET_HINT_LIMITS } from '../config/secret-hint.js';

const REPO = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');

/* ---------- A1：三态不同形 ---------- */

test('A1 没账本 no-ledger / 坏账本 bad-ledger / 空账本 三态不同形', () => {
    for (const bad of [null, undefined, 0, '', 'state', [], 7]) {
        const h = secretHint(bad);
        assert.equal(h.available, false);
        assert.equal(h.why, 'no-ledger');
        assert.equal(h.total, 0);
        assert.match(h.note, /没收到秘密账本/);
    }

    const broken = secretHint({ items: { a: 1 } });
    assert.equal(broken.available, false);
    assert.equal(broken.why, 'bad-ledger');
    assert.match(broken.note, /items 不是数组/);
    assert.notEqual(broken.note, secretHint(null).note, '坏账本与没账本不能同一句话');

    const emptyLedger = secretHint({ items: [] });
    assert.equal(emptyLedger.available, true, '空账本是「可用但零条」，不是「没收到」');
    assert.equal(emptyLedger.total, 0);
    assert.match(emptyLedger.note, /账本是空的/);

    // 一行读数三态可分辨
    const l1 = secretHintLine(secretHint(null));
    const l2 = secretHintLine(broken);
    const l3 = secretHintLine(emptyLedger);
    assert.notEqual(l1, l2);
    assert.notEqual(l2, l3);
    assert.match(l1, /还没收到/);
    assert.match(l2, /形状不对/);
    assert.match(l3, /空的/);
});

/* ---------- A2：四态计数 ---------- */

test('A2 计数：sealed/advancing 计 open，revealed/dropped 各自计且不进提示', () => {
    const h = secretHint({
        items: [
            { id: 's1', secret: 'X', status: 'sealed', progress: 0 },
            { id: 's2', secret: 'Y', status: 'advancing', progress: 40 },
            { id: 's3', secret: 'Z', status: 'revealed', progress: 100, revealedFloor: 12 },
            { id: 's4', secret: 'W', status: 'dropped', progress: 20 },
            { id: 's5', secret: 'V', progress: 10 }            // 没给 status → 按 sealed
        ]
    });
    assert.equal(h.total, 5);
    assert.equal(h.open, 3, 'sealed 2 + advancing 1');
    assert.equal(h.sealed, 2);
    assert.equal(h.advancing, 1);
    assert.equal(h.revealed, 1);
    assert.equal(h.dropped, 1);
    // 已揭露 / 已作废的不进提示列表（提示只提示「还在酝酿」的）
    const ids = h.items.map((x) => x.id);
    assert.deepEqual(ids.sort(), ['s1', 's2', 's5']);
    assert.match(h.note, /3 条未揭露/);
    assert.match(h.note, /1 条已揭露待清理/);
    assert.match(h.note, /1 条已作废/);
});

/* ---------- A3：正文不出模块（本项最关键的一条） ---------- */

test('A3 提示读数里不含秘密正文，也不含 secret 字段', () => {
    const TELL = '阿绣其实是被拐来的这件事只有她自己知道';
    const h = secretHint({
        items: [
            { id: 'sec_1', secret: TELL, status: 'advancing', progress: 66, about: ['阿绣'] },
            { id: 'sec_2', secret: TELL + '（第二条）', status: 'sealed', progress: 0 }
        ]
    });
    assert.equal(h.available, true);
    assert.equal(h.open, 2);
    // ① 整个读数序列化后不含正文字面量
    const dump = JSON.stringify(h);
    assert.equal(dump.includes(TELL), false, '正文传出了模块');
    assert.equal(dump.includes('被拐'), false, '正文片段传出了模块');
    // ② 连字段名都不出现（视图想漏也拿不到）
    assert.equal(Object.prototype.hasOwnProperty.call(h.items[0], 'secret'), false);
    assert.equal(dump.includes('"secret"'), false);
    // ③ 涉及者与进度是可以给的（不含内容）
    assert.deepEqual(h.items.map((x) => x.id), ['sec_1', 'sec_2'], '进度高的排前');
    assert.deepEqual(h.items[0].about, ['阿绣']);
    assert.equal(h.items[0].progress, 66);
    assert.equal(h.items[0].band, 'warm');
    assert.equal(h.items[0].bandText, '有进展');
    // ④ keeper / knowers 不进提示（「谁知道」本身就是剧情信息）
    const withLists = secretHint({
        items: [{ id: 'k1', secret: 'S', keeper: ['甲', '乙'], knowers: ['甲'], status: 'sealed', progress: 0 }]
    });
    assert.equal(JSON.stringify(withLists).includes('keeper'), false);
    assert.equal(JSON.stringify(withLists).includes('"knowers"'), false);
});

/* ---------- A4：进度三态（判不了不压成 0） ---------- */

test('A4 进度越界/非数算判不了并单列，0 与判不了不同形', () => {
    const h = secretHint({
        items: [
            { id: 'p0', status: 'sealed', progress: 0 },
            { id: 'p50', status: 'sealed', progress: 50 },
            { id: 'p100', status: 'sealed', progress: 100 },
            { id: 'pneg', status: 'sealed', progress: -5 },
            { id: 'pOver', status: 'sealed', progress: 150 },
            { id: 'pStr', status: 'sealed', progress: 'abc' },
            { id: 'pNone', status: 'sealed' }
        ]
    }, { items: 7 });
    assert.equal(h.shown, 7, '七条都要看到（默认上限 5 会截掉两条）');
    const byId = new Map(h.items.map((x) => [x.id, x]));
    assert.equal(byId.get('p0').progress, 0);
    assert.equal(byId.get('p0').band, 'cold');
    assert.equal(byId.get('p50').band, 'warm');
    assert.equal(byId.get('p100').band, 'top');
    for (const id of ['pneg', 'pOver', 'pStr', 'pNone']) {
        assert.equal(byId.get(id).progress, null, id + ' 该判不了');
        assert.equal(byId.get(id).band, 'unknown');
        assert.equal(byId.get(id).bandText, '进度判不了');
    }
    assert.equal(h.badProgress, 4, '四条判不了要单列，不能并进 0');
    assert.match(h.note, /4 条进度判不了/);
    // 判不了进度的排在最后（提示「哪条快揭晓」时它们不该抢位）
    assert.equal(h.items[0].id, 'p100', '进度到顶排最前');
    assert.equal(h.items[h.items.length - 1].progress, null);
});

/* ---------- A5：进度到顶但没标揭露 ---------- */

test('A5 进度 100 但仍是未揭露状态计入 stale', () => {
    const h = secretHint({
        items: [
            { id: 'a', status: 'advancing', progress: 100 },
            { id: 'b', status: 'sealed', progress: 100 },
            { id: 'c', status: 'revealed', progress: 100 },   // 已标揭露，不算 stale
            { id: 'd', status: 'advancing', progress: 99 }
        ]
    });
    assert.equal(h.stale, 2);
    assert.match(h.note, /2 条进度已到顶但没标揭露/);
    assert.match(secretHintLine(h), /2 条待确认揭晓/);
    // stale 不改变「未揭露」计数（它仍是未揭露，只是数据该收尾）
    assert.equal(h.open, 3);
});

/* ---------- A6：缺 id 计不进 + 截断只影响显示 ---------- */

test('A6 缺 id 条目计 malformed 不进总数；条目上限只影响显示并报未列出', () => {
    const mk = (id, progress) => ({ id, secret: 'S' + id, status: 'sealed', progress });
    const six = {
        items: [mk('i1', 10), mk('i2', 90), mk('i3', 50), mk('i4', 70), mk('i5', 30), mk('i6', 0)]
    };
    const full = secretHint(six, { items: 6 });
    assert.equal(full.shown, 6);
    assert.equal(full.hidden, 0);
    // 默认上限 5：六条时显示五条、报一条未列出
    const dflt = secretHint(six);
    assert.equal(dflt.shown, SECRET_HINT_LIMITS.items);
    assert.equal(dflt.hidden, 1);

    const cut = secretHint(six, { items: 2 });
    assert.equal(cut.open, 6, '总数照实');
    assert.equal(cut.shown, 2);
    assert.equal(cut.hidden, 4);
    assert.match(cut.note, /另有 4 条未列出/);
    assert.deepEqual(cut.items.map((x) => x.id), ['i2', 'i4'], '进度降序取前二');
    assert.equal(SECRET_HINT_LIMITS.items, 5, '上限来自常量');

    const withBad = secretHint({
        items: [mk('ok', 10), null, { secret: '没有 id' }, { id: '', secret: '空 id' }]
    });
    assert.equal(withBad.malformed, 3);
    assert.equal(withBad.total, 1, '缺 id 的计不进总数');
    assert.match(withBad.note, /3 条缺 id 计不进/);

    // 给 0 抬到 1，不静默变空提示
    const zero = secretHint(six, { items: 0 });
    assert.equal(zero.limits.items, 1);
    assert.equal(zero.shown, 1);
});

/* ---------- A7：一行读数 ---------- */

test('A7 一行读数说明未揭露条数与涉及者，且不出现正文', () => {
    const TELL = '其实是双胞胎';
    const h = secretHint({
        items: [
            { id: 'a', secret: TELL, status: 'advancing', progress: 80, about: ['阿绣', '沈砚'] },
            { id: 'b', secret: TELL, status: 'sealed', progress: 0 }
        ]
    });
    const line = secretHintLine(h);
    assert.match(line, /2 条未揭露/);
    assert.match(line, /1 条有进展/);
    assert.match(line, /涉及 阿绣、沈砚/);
    assert.equal(line.includes(TELL), false, '读数不能泄正文');

    // 全部揭晓时是另一句话（不写成「0 条未揭露」）
    const allRevealed = secretHint({ items: [{ id: 'x', secret: 'S', status: 'revealed', progress: 100 }] });
    const l = secretHintLine(allRevealed);
    assert.match(l, /全部已揭晓或作废/);
    assert.equal(/0 条未揭露/.test(l), false);

    assert.equal(secretHintLine(null), '秘密：读数缺失');
});

/* ---------- A8：三处接线，视图不碰正文 ---------- */

test('A8 桥/控制器/视图三处接线，视图只吃一行读数', () => {
    const bridge = fs.readFileSync(path.join(REPO, 'apps/memory/lonsha-bridge.js'), 'utf8');
    assert.match(bridge, /ingestSecrets\(payload\)\s*\{/, '桥要有收账本的口');
    assert.match(bridge, /getSecretHint\(\)\s*\{/, '桥要有取读数的口');
    assert.match(bridge, /const LONSHA_SECRETS_KEY = 'lonsha_secrets_v1'/, '账本原文要落盘');
    assert.match(bridge, /from '\.\.\/\.\.\/config\/secret-hint\.js'/, '桥要 import 判据模块');

    const app = fs.readFileSync(path.join(REPO, 'apps/memory/memory-app.js'), 'utf8');
    assert.match(app, /secretHint\(\)\s*\{/, '控制器要有 secretHint() 门');
    assert.match(app, /getSecretHint/, '控制器要经桥取');

    const view = fs.readFileSync(path.join(REPO, 'apps/memory/memory-view.js'), 'utf8');
    assert.match(view, /_secretHintBar\(pkg\)\s*\{/, '视图要有提示条');
    assert.match(view, /secretHintLine\(h\)/, '提示条走判据的一行读数');
    const at = view.indexOf('_secretHintBar(pkg)');
    const seg = view.slice(at, view.indexOf('_overviewHtml(pkg)', at));
    // `pkg.secret` 是「读数句柄」本身；把它剔掉后，段内不该再出现任何 `.secret`（正文）
    const segNoHandle = seg.split('pkg.secret').join('pkg.<hint>');
    assert.equal(/\.secret\b/.test(segNoHandle), false, '视图禁止直接读正文');
    assert.equal(/items\.map/.test(seg), false, '视图不自己铺条目');
    // 提示条要真的挂在概览页上（不是死方法）
    assert.match(view, /this\._secretHintBar\(pkg\)/, '概览页要调用提示条');
    // 触发取数
    assert.match(view, /pkg\.secret = this\.app\.secretHint\(\)/, '视图要现取');
});
