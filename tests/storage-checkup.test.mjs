/* tests/storage-checkup.test.mjs — [P4-15] 数据体检判据
 *
 * 现场：`config/storage.js` 早有 enumerateKeys()（会话层 / 全局层键清单）与两条写入熔断
 * （ARRAY_CEILING / BASE64_IMAGE_CEILING），但没有任何一处回答「本机多少键、谁最大、
 * 熔断口在已存在的存档里有没有被违反」；diagdesk 只体检**外部贴进来的存档对象**。
 * 本套测试盯四件事：
 *   ① 三态不同形：键清单读不出 / 一个键都没有 / 有键；
 *   ② 不可判的大小不填 0（总量标「至少」）；
 *   ③ 熔断阈值只有一份（取 PhoneStorage.BASE64_IMAGE_CEILING），非图片的超大键不误报；
 *   ④ 排行与截断只影响显示。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { storageCheckup, storageCheckupLine, CHECKUP_STATES, CHECKUP_LIMITS } from '../config/storage-checkup.js';
import { PhoneStorage } from '../config/storage.js';

const REPO = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');

const CEIL = PhoneStorage.BASE64_IMAGE_CEILING;

const measureFrom = (map) => (key) => {
    if (!Object.prototype.hasOwnProperty.call(map, key)) return null;
    const v = map[key];
    if (v && typeof v === 'object') return v;
    return { chars: v, dataUrl: false };
};

/* ---------- A1：三态不同形 ---------- */

test('A1 键清单读不出 / 一个键都没有 / 有键 三态不同形', () => {
    const none = storageCheckup({ keys: null, why: '宿主未就绪' });
    assert.equal(none.state, CHECKUP_STATES.NOT_READABLE);
    assert.match(none.line, /不是「没有数据」/);
    assert.match(none.line, /宿主未就绪/);

    const notReadable = storageCheckup({ keys: { chat: ['a'], global: [] }, readable: false });
    assert.equal(notReadable.state, CHECKUP_STATES.NOT_READABLE, 'readable=false 优先');

    const empty = storageCheckup({ keys: { chat: [], global: [] } });
    assert.equal(empty.state, CHECKUP_STATES.EMPTY);
    assert.match(empty.line, /一个键都没有/);

    const ready = storageCheckup({ keys: { chat: ['a'], global: ['b'] }, measureOf: measureFrom({ a: 10, b: 20 }) });
    assert.equal(ready.state, CHECKUP_STATES.READY);
    assert.equal(ready.total.count, 2);

    const lines = [none.line, empty.line, ready.line];
    assert.equal(new Set(lines).size, 3);
});

/* ---------- A2：不可判的大小不填 0 ---------- */

test('A2 measureOf 抛错 / 返回 null 都记 unsized，总量标「至少」', () => {
    const b = storageCheckup({
        keys: { chat: ['a', 'b'], global: ['c'] },
        measureOf: (k) => {
            if (k === 'a') return { chars: 100, dataUrl: false };
            if (k === 'b') throw new Error('boom');
            return null;
        }
    });
    assert.equal(b.total.sized, 1);
    assert.equal(b.total.unsized, 2);
    assert.equal(b.total.chars, 100, '不可判的不计入总量（不填 0 冒充）');
    assert.equal(b.total.lowerBound, true);
    assert.match(b.line, /至少/);
    assert.match(b.line, /2 个键大小不可判/);

    /* 全可判时不许写「至少」。 */
    const full = storageCheckup({ keys: { chat: ['a'], global: [] }, measureOf: measureFrom({ a: 5 }) });
    assert.equal(full.total.lowerBound, false);
    assert.equal(/至少/.test(full.line), false);
});

/* ---------- A3：最大键排行 ---------- */

test('A3 排行按字符降序、同大小按 key 升序；只列前 top 条并报剩余', () => {
    const map = {};
    const keys = [];
    for (let i = 0; i < CHECKUP_LIMITS.top + 2; i += 1) {
        const k = 'k' + i;
        keys.push(k);
        map[k] = 1000 + i;
    }
    const b = storageCheckup({ keys: { chat: keys, global: [] }, measureOf: measureFrom(map) });
    assert.equal(b.biggest.length, CHECKUP_LIMITS.top);
    assert.equal(b.biggest[0].key, 'k' + (CHECKUP_LIMITS.top + 1), '最大的在最前');
    assert.equal(b.hidden.biggest, 2);

    const tie = storageCheckup({
        keys: { chat: ['zz', 'aa'], global: [] },
        measureOf: measureFrom({ zz: 10, aa: 10 })
    });
    assert.equal(tie.biggest[0].key, 'aa', '同大小按 key 升序');
});

/* ---------- A4：熔断违反只对图片判 ---------- */

test('A4 内联图片超限才报；非图片的超大键不误报', () => {
    const b = storageCheckup({
        keys: { chat: ['img'], global: ['bigText'] },
        measureOf: (k) => (k === 'img'
            ? { chars: CEIL + 1, dataUrl: true }
            : { chars: CEIL * 5, dataUrl: false })
    });
    assert.equal(b.overCeiling.length, 1);
    assert.equal(b.overCeiling[0].key, 'img');
    assert.equal(b.overCeiling[0].ceiling, CEIL);
    assert.match(b.line, /内联图片超限 1 个/);

    const justUnder = storageCheckup({ keys: { chat: ['img'], global: [] }, measureOf: () => ({ chars: CEIL, dataUrl: true }) });
    assert.equal(justUnder.overCeiling.length, 0, '等于上限不算超（与写入熔断同口径 > ）');
    assert.equal(/超限/.test(justUnder.line), false);
});

/* ---------- A5：阈值只有一份 ---------- */

test('A5 熔断阈值取 PhoneStorage.BASE64_IMAGE_CEILING，不写第二份数字', () => {
    const b = storageCheckup({ keys: { chat: ['a'], global: [] }, measureOf: measureFrom({ a: 1 }) });
    assert.equal(b.ceilings.base64, CEIL);
    const judge = fs.readFileSync(path.join(REPO, 'config/storage-checkup.js'), 'utf8');
    /* 只看**代码行**：文件头注释会点名熔断阈值来解释纪律，直接全串搜会误命中注释。 */
    const code = judge.split('\n').filter((l) => !/^\s*\*|^\s*\/\//.test(l)).join('\n');
    assert.equal(/102400/.test(code), false, '不许把阈值抄成字面量（改阈值时会漂）');
    assert.equal(/PhoneStorage\.BASE64_IMAGE_CEILING/.test(judge), true);
});

/* ---------- A6：分层计数 ---------- */

test('A6 会话层与全局层各自计数、各自小计', () => {
    const b = storageCheckup({
        keys: { chat: ['c1', 'c2'], global: ['g1'] },
        measureOf: measureFrom({ c1: 10, c2: 20, g1: 30 })
    });
    assert.equal(b.scope.chat.count, 2);
    assert.equal(b.scope.chat.chars, 30);
    assert.equal(b.scope.global.count, 1);
    assert.equal(b.scope.global.chars, 30);
    assert.equal(b.total.chars, 60);
    assert.match(b.line, /会话 2 · 全局 1/);
});

/* ---------- A7：文案与坏输入 ---------- */

test('A7 总述逐态可读；空键名/坏行不炸', () => {
    assert.match(storageCheckupLine(null), /读不出/);
    const b = storageCheckup({ keys: { chat: ['', null, 'a'], global: 'not-an-array' }, measureOf: measureFrom({ a: 3 }) });
    assert.equal(b.total.count, 1, '空键名与非数组输入都应被滤掉');

    const big = storageCheckup({ keys: { chat: ['a'], global: [] }, measureOf: measureFrom({ a: 250000 }) });
    assert.match(big.line, /K 字|M 字/);
});

/* ---------- A8：判据纯函数 + 接线 + 活 CSS ---------- */

test('A8 判据不读存储/时钟/DOM；App 走 enumerateKeys；视图段真插入；样式在活 CSS', () => {
    const judge = fs.readFileSync(path.join(REPO, 'config/storage-checkup.js'), 'utf8');
    assert.equal(/Date\.now/.test(judge), false);
    assert.equal(/new Date/.test(judge), false);
    assert.equal(/document\./.test(judge), false);
    assert.equal(/localStorage|sessionStorage/.test(judge), false);
    assert.equal(/enumerateKeys\(\)\./.test(judge), false, '判据不自己枚举键');

    const app = fs.readFileSync(path.join(REPO, 'apps/diagdesk/diagdesk-app.js'), 'utf8');
    assert.equal(/storeCheckup\(\) \{/.test(app), true);
    assert.equal(/enumerateKeys/.test(app), true, '键清单取真源');
    assert.equal(/measureOf/.test(app), true);

    const view = fs.readFileSync(path.join(REPO, 'apps/diagdesk/diagdesk-view.js'), 'utf8');
    assert.equal(/_storeBlock\(\) \{/.test(view), true);
    assert.equal(/parts\.push\(this\._storeBlock\(\)\);/.test(view), true, '段要真插进总判定页');

    /* 样式落在活 CSS 的源（phone.css），生成物跟着更新。 */
    const src = fs.readFileSync(path.join(REPO, 'phone.css'), 'utf8');
    assert.equal(/\.dd-root \.dd-store-head/.test(src), true);
    const css = fs.readFileSync(path.join(REPO, 'phone/design/legacy-phone.css'), 'utf8');
    assert.equal(/\.dd-root \.dd-store-head/.test(css), true, '生成物要跟着更新');
});
