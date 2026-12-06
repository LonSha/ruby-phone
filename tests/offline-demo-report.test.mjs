/* tests/offline-demo-report.test.mjs — [P4-17] 离线演示读数判据
 *
 * 现场（修前实测）：config/host-adapter.js（R24-X5）把三件套契约、内存宿主、固定演示种子、
 * 入口标记 parseBootFlags、离线会话 createOfflineSession 全写好了，自检也全绿；
 * 但**产品端零接线** —— 全仓没有一处读 ?offline=1，也没有一处告诉用户「你看到的是演示数据」。
 * 本套测试盯五件事：
 *   ① 五态互不同形（尤其 demo-unbound 不许画成「演示成功」）；
 *   ② 「没接管」与「键面读不到」不许塌成「干净」「成功」；
 *   ③ 种子三格取 DEMO_SEED 一份真源，缺一格不许读成 0；
 *   ④ 真存档的增减是**读数**不是违例（本版没替换整机存储层，真存档照常可写）；
 *   ⑤ 源码级：不读时钟不碰 DOM 不读写存储，且入口标记与面板角标真的接了。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { offlineDemoReport, offlineDemoLine, DEMO_STATES, DEMO_LIMITS } from '../config/offline-demo-report.js';
import { DEMO_SEED, parseBootFlags, createOfflineSession } from '../config/host-adapter.js';

const REPO = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const read = (rel) => fs.readFileSync(path.join(REPO, rel), 'utf8');

const KEYS = (chat, global) => ({ readable: true, chat: chat || [], global: global || [], why: '' });
const DEMO_OK = (over) => Object.assign({
    ok: true, entry: '?offline=1',
    counts: { contacts: DEMO_SEED.contacts, messages: DEMO_SEED.messages, photos: DEMO_SEED.photos },
    stats: { keys: 3, reads: 0, writes: 0, emits: 0, sent: 0, subscriptions: 0 },
    realKeysBefore: { readable: true, chat: ['a'], global: ['b'] },
}, over || {});

/* ---------- A1：五态不同形 ---------- */

test('A1 五态互不同形：正常模式 / 没接管 / 种子漂移 / 键面读不到 / 真读数', () => {
    const none = offlineDemoReport({ flags: { offline: false }, realKeys: KEYS(['a'], []) });
    assert.equal(none.state, DEMO_STATES.NOT_DEMO);
    assert.match(none.line, /正常模式/);
    assert.match(none.line, /真存档 1 键/);

    const unbound = offlineDemoReport({ flags: { offline: true }, demo: null, realKeys: KEYS(['a'], []) });
    assert.equal(unbound.state, DEMO_STATES.UNBOUND);
    assert.match(unbound.line, /没有接管成演示/);
    assert.match(unbound.line, /不是「演示成功」/);

    const drift = offlineDemoReport({ flags: { offline: true }, demo: DEMO_OK({ counts: { contacts: 7, messages: 30, photos: 20 } }), realKeys: KEYS([], []) });
    assert.equal(drift.state, DEMO_STATES.DRIFT);
    assert.match(drift.line, /不是标准那份/);

    const unknown = offlineDemoReport({ flags: { offline: true }, demo: DEMO_OK(), realKeys: { readable: false, chat: [], global: [], why: '宿主未就绪' } });
    assert.equal(unknown.state, DEMO_STATES.UNKNOWN);
    assert.match(unknown.line, /真存档键面读不到/);
    assert.match(unknown.line, /不敢说/);

    const live = offlineDemoReport({ flags: { offline: true }, demo: DEMO_OK(), realKeys: KEYS(['a', 'c'], ['b']) });
    assert.equal(live.state, DEMO_STATES.LIVE);
    assert.match(live.line, /离线演示在跑/);
    assert.match(live.line, /不入存档/);

    const lines = [none, unbound, drift, unknown, live].map((r) => offlineDemoLine(r));
    assert.equal(new Set(lines).size, 5, '五态总述不许重复：' + JSON.stringify(lines));
    assert.match(offlineDemoLine({ state: 'nope' }), /未登记的状态/);
});

/* ---------- A2：没接管 ≠ 演示成功 ---------- */

test('A2 有标记但会话没建起来：明说没接管，并把原因带出来', () => {
    const noSession = offlineDemoReport({ flags: { offline: true }, demo: undefined, realKeys: KEYS([], []) });
    assert.equal(noSession.state, DEMO_STATES.UNBOUND);
    assert.equal(noSession.why, 'demo-session-absent');

    const broke = offlineDemoReport({ flags: { offline: true }, demo: { ok: false, why: '内存宿主装不上' }, realKeys: KEYS([], []) });
    assert.equal(broke.state, DEMO_STATES.UNBOUND);
    assert.match(broke.line, /内存宿主装不上/);

    /* 只有 ok===true 才算接管：ok 是字符串 'true' 也不算（不做宽松判定）。 */
    const loose = offlineDemoReport({ flags: { offline: true }, demo: DEMO_OK({ ok: 'true' }), realKeys: KEYS([], []) });
    assert.equal(loose.state, DEMO_STATES.UNBOUND);
});

/* ---------- A3：种子取一份真源，缺格不许读成 0 ---------- */

test('A3 种子三格取 DEMO_SEED 一份真源；缺一格报「没读到」，不拿 0 顶', () => {
    const r = offlineDemoReport({ flags: { offline: true }, demo: DEMO_OK(), realKeys: KEYS([], []) });
    assert.deepEqual(r.expect, { contacts: DEMO_SEED.contacts, messages: DEMO_SEED.messages, photos: DEMO_SEED.photos });

    const missing = offlineDemoReport({
        flags: { offline: true },
        demo: DEMO_OK({ counts: { contacts: DEMO_SEED.contacts, messages: DEMO_SEED.messages } }),
        realKeys: KEYS([], []),
    });
    assert.equal(missing.state, DEMO_STATES.DRIFT);
    assert.equal(missing.seed.photos, null, '缺的格必须是 null，不是 0');
    assert.match(missing.why, /没读到/);

    /* 真会话跑一遍：createOfflineSession 的三格必须正好等于 DEMO_SEED（不是「大概齐」）。 */
    const real = createOfflineSession();
    const live = offlineDemoReport({
        flags: parseBootFlags('?offline=1'),
        demo: { ok: real.ok, entry: real.entry, counts: real.counts, stats: real.mem.stats(), realKeysBefore: { readable: true, chat: [], global: [] } },
        realKeys: KEYS([], []),
    });
    assert.equal(live.state, DEMO_STATES.LIVE, live.line);
    assert.equal(live.seed.contacts, DEMO_SEED.contacts);
    assert.equal(live.seed.messages, DEMO_SEED.messages);
    assert.equal(live.seed.photos, DEMO_SEED.photos);
});

/* ---------- A4：真存档增减是读数不是违例 ---------- */

test('A4 真存档的增减如实报（读数），不判成「演示写脏了存档」', () => {
    const r = offlineDemoReport({
        flags: { offline: true }, demo: DEMO_OK(),
        realKeys: KEYS(['a', 'x', 'y'], ['b', 'z']),
    });
    assert.equal(r.state, DEMO_STATES.LIVE);
    assert.equal(r.delta.addedTotal, 3);
    assert.equal(r.delta.removedTotal, 0);
    assert.deepEqual(r.delta.added.slice(0, 3), ['x', 'y', 'z']);
    assert.match(r.line, /这是读数不是违例/);
    assert.match(r.line, /没替换整机存储层/);

    const removed = offlineDemoReport({ flags: { offline: true }, demo: DEMO_OK(), realKeys: KEYS([], ['b']) });
    assert.equal(removed.delta.removedTotal, 1);
    assert.deepEqual(removed.delta.removed, ['a']);

    /* 增减列表只列 DEMO_LIMITS.keysListed 条，但总数照实。 */
    const many = [];
    for (let i = 0; i < 9; i += 1) many.push('k' + i);
    const big = offlineDemoReport({ flags: { offline: true }, demo: DEMO_OK({ realKeysBefore: { readable: true, chat: [], global: [] } }), realKeys: KEYS(many, []) });
    assert.equal(big.delta.added.length, DEMO_LIMITS.keysListed);
    assert.equal(big.delta.addedTotal, 9);
});

/* ---------- A5：无标记时也要分清「读得到」与「读不到」 ---------- */

test('A5 正常模式下真存档读不到时不许说成「0 键」', () => {
    const r = offlineDemoReport({ flags: { offline: false }, realKeys: { readable: false, chat: [], global: [], why: '宿主未就绪' } });
    assert.equal(r.state, DEMO_STATES.NOT_DEMO);
    assert.match(r.line, /读不到/);
    assert.doesNotMatch(r.line, /真存档 0 键/);
    assert.equal(r.real.readable, false);
});

/* ---------- A6：纯函数纪律 ---------- */

test('A6 纯函数纪律：不读时钟 / 不碰 DOM / 不读写存储 / 不发网络；种子不抄第二份', () => {
    const src = read('config/offline-demo-report.js');
    const code = src.split('\n').filter((l) => !/^\s*\*|^\s*\/\*|^\s*\/\//.test(l)).join('\n');
    for (const bad of ['Date.now', 'new Date', 'document.', 'window.', 'localStorage', 'setItem', 'fetch(', 'XMLHttpRequest']) {
        assert.equal(code.includes(bad), false, '判据模块不许出现 ' + bad);
    }
    assert.equal(/DEMO_SEED\s*=\s*\{/.test(code), false, '种子数量不许在本模块再写一份');
    assert.match(code, /DEMO_SEED\.contacts/, '必须从 host-adapter 的真源取');
});

/* ---------- A7：接线（启动那一轮 + 诊断台段 + 角标） ---------- */

test('A7 接线：启动认 ?offline=1 建会话、诊断台有段、面板有角标', () => {
    const host = read('index.js');
    assert.match(host, /parseBootFlags\(/, '启动必须认入口标记');
    assert.match(host, /createOfflineSession\(\)/, '启动必须真的建演示会话');
    assert.match(host, /_offlineDemo = \{/, '必须把读数挂到 VirtualPhone._offlineDemo');
    assert.match(host, /data-offline-demo/, '必须给面板挂演示角标');

    const app = read('apps/diagdesk/diagdesk-app.js');
    assert.match(app, /from '\.\.\/\.\.\/config\/offline-demo-report\.js'/, '诊断台必须 import 判据');
    assert.ok(app.includes('demoCheckup()'), '诊断台缺 demoCheckup()');

    const view = read('apps/diagdesk/diagdesk-view.js');
    assert.ok(view.includes('this._demoBlock()'), '段必须真插进总判定页');
    assert.match(view, /_demoBlock\(\) \{/, '段本体必须在');

    const css = read('phone.css');
    assert.ok(css.includes('#phone-panel[data-offline-demo="1"]::before'), '角标样式必须落在源 phone.css');
    assert.match(css, /pointer-events: none/, '角标是提示不是控件，不许挡点击');
    assert.ok(read('phone/design/legacy-phone.css').includes('.dd-demo-head'), '生成物必须跟新（legacy 层）');
});

/* ---------- A8：自检面仍绿（本项不破坏 R24-X5 的既有判据） ---------- */

test('A8 入口标记语义不变：?offline=1 / offline=true / #offline 都认，别的一律不算', () => {
    assert.equal(parseBootFlags('?offline=1').offline, true);
    assert.equal(parseBootFlags('?offline').offline, true);
    assert.equal(parseBootFlags('#offline').offline, true);
    assert.equal(parseBootFlags('?foo=1').offline, false);
    assert.equal(parseBootFlags('').offline, false);
    /* 演示会话的可复跑性：两次建出来的三格必须一致（否则「标准那份」这句话就不成立）。 */
    const a = createOfflineSession();
    const b = createOfflineSession();
    assert.deepEqual(a.counts, b.counts);
});