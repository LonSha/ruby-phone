/* tests/achievement-codex.test.mjs — [P4-13] 成就与图鉴判据
 *
 * 现场：`achievement-view.js` 判的是 `a.hidden`，而 666 条数据里没有这个字段（隐藏成就靠
 * `cat === '隐藏'`，167 条）⇒ 遮蔽从来没生效过；全 App 只有一个总百分比，没有分类图鉴。
 * 本套测试盯四件事：
 *   ① 三态不同形：目录没读到 / 目录空 / 有目录；
 *   ② 遮蔽唯一实现：未解锁的隐藏类一律「？？？」，已解锁的照实显示；
 *   ③ 0/0 不是 0%：分母为零时 percent 给 null，屏上写「—」；
 *   ④ 对账不静默丢：孤儿解锁、时间不可判的解锁都单独计数。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
    achievementCodex, achievementCodexLine, achievementMask,
    CODEX_LIMITS, CODEX_MASK_TEXT
} from '../config/achievement-codex.js';

const REPO = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');

const row = (o) => Object.assign({ id: 'a1', cat: '功能', name: '初来乍到', intro: '第一次打开' }, o);

const catalog = () => ([
    row({ id: 'f1', cat: '功能', name: '功能一' }),
    row({ id: 'f2', cat: '功能', name: '功能二' }),
    row({ id: 'f3', cat: '功能', name: '功能三' }),
    row({ id: 's1', cat: '隐藏', name: '争风吃醋', intro: '触发吃醋' }),
    row({ id: 's2', cat: '隐藏', name: '暗中观察', intro: '偷看三次' }),
    row({ id: 't1', cat: '称号', name: '好学生' })
]);

/* ---------- A1：三态不同形 ---------- */

test('A1 目录没读到 / 目录空 / 有目录 三态不同形', () => {
    const none = achievementCodex({ catalog: null, unlocked: {} });
    assert.equal(none.state, 'no-catalog');
    assert.equal(none.stats.total, 0);
    assert.equal(none.stats.percent, null, '0/0 不许给 0');

    const empty = achievementCodex({ catalog: [], unlocked: {} });
    assert.equal(empty.state, 'empty');
    assert.equal(empty.stats.percent, null);

    const ready = achievementCodex({ catalog: catalog(), unlocked: {} });
    assert.equal(ready.state, 'ready');
    assert.equal(ready.stats.total, 6);

    assert.notEqual(none.line, empty.line);
    assert.notEqual(empty.line, ready.line);
});

/* ---------- A2：遮蔽只有一份实现 ---------- */

test('A2 隐藏类未解锁一律「？？？」；已解锁照实显示；非隐藏类不遮蔽', () => {
    const secret = row({ id: 's1', cat: '隐藏', name: '争风吃醋', intro: '触发吃醋', comment: '哼' });
    const locked = achievementMask(secret, false);
    assert.equal(locked.masked, true);
    assert.equal(locked.name, CODEX_MASK_TEXT.name);
    assert.equal(locked.intro, CODEX_MASK_TEXT.intro);
    assert.equal(locked.comment, '', '未解锁不许带台词');

    const open = achievementMask(secret, true);
    assert.equal(open.masked, false);
    assert.equal(open.name, '争风吃醋');
    assert.equal(open.comment, '哼');

    const normal = achievementMask(row({ id: 'f1' }), false);
    assert.equal(normal.masked, false, '非隐藏类未解锁也要显示名称与条件');
    assert.equal(normal.name, '初来乍到');

    /* 显式 hidden 字段也算（将来数据若加这个字段，不必再改判据）。 */
    const byField = achievementMask(row({ id: 'x', cat: '功能', hidden: true }), false);
    assert.equal(byField.masked, true);

    /* 空行/坏行不炸。 */
    assert.equal(achievementMask(null, false).masked, false);
});

/* ---------- A3：分类图鉴 ---------- */

test('A3 分类完成度按体量降序；隐藏类单列遮蔽面；每类 percent 各自算', () => {
    const b = achievementCodex({ catalog: catalog(), unlocked: { f1: 1000, s1: 2000 } });
    assert.equal(b.cats.length, 3);
    assert.equal(b.cats[0].cat, '功能');
    assert.equal(b.cats[0].total, 3);
    assert.equal(b.cats[0].unlocked, 1);
    assert.equal(b.cats[0].percent, 33);
    assert.equal(b.cats[1].cat, '隐藏');
    assert.equal(b.cats[1].secret, true);
    assert.equal(b.cats[1].unlocked, 1);
    assert.equal(b.cats[1].secretLocked, 1, '还剩几条谜');
    assert.equal(b.cats[2].cat, '称号');
    assert.equal(b.cats[2].unlocked, 0);
    assert.equal(b.cats[2].percent, 0, '有分母时 0 就是 0');
    assert.equal(b.stats.unlocked, 2);
    assert.equal(b.stats.percent, 33);
});

/* ---------- A4：对账（孤儿 / 时间不可判 / 最近解锁） ---------- */

test('A4 目录外的解锁与时间不可判的解锁都单独计数，不静默丢', () => {
    const b = achievementCodex({
        catalog: catalog(),
        unlocked: { f1: 5000, f2: 0, f3: null, s1: 3000, ghost: 9999 }
    });
    assert.equal(b.stats.unlocked, 4, '目录内已解锁 4 条');
    assert.equal(b.stats.orphanUnlocked, 1, 'ghost 不在目录里要计数');
    assert.equal(b.stats.undatedUnlocked, 2, '0 与 null 都判不了时间');

    assert.equal(b.recent.length, 2, '时间可判的才进最近解锁');
    assert.equal(b.recent[0].id, 'f1', '按时间降序');
    assert.equal(b.recent[1].id, 's1');
    assert.match(b.line, /不在目录里/);
    assert.match(b.line, /解锁时间不可判/);
});

/* ---------- A5：截断只影响显示 ---------- */

test('A5 分类与最近解锁都截断；未列出的照报，stats 不受影响', () => {
    const many = [];
    for (let i = 0; i < CODEX_LIMITS.cats + 2; i += 1) {
        many.push(row({ id: 'c' + i, cat: '类' + String(i).padStart(2, '0'), name: '名' + i }));
    }
    const unlocked = {};
    for (let i = 0; i < CODEX_LIMITS.recent + 3; i += 1) unlocked['c' + i] = 1000 + i;
    const b = achievementCodex({ catalog: many, unlocked: unlocked });
    assert.equal(b.stats.total, CODEX_LIMITS.cats + 2);
    assert.equal(b.stats.unlocked, CODEX_LIMITS.recent + 3);
    assert.equal(b.cats.length, CODEX_LIMITS.cats);
    assert.equal(b.hidden.cats, 2);
    assert.equal(b.recent.length, CODEX_LIMITS.recent);
    assert.equal(b.hidden.recent, 3);
    assert.match(b.line, /类未列出/);

    /* 没截断时不许写「另 0 类未列出」。 */
    const small = achievementCodex({ catalog: catalog(), unlocked: {} });
    assert.equal(small.hidden.cats, 0);
    assert.equal(/未列出/.test(small.line), false);
});

/* ---------- A6：解锁记录四种形态都能读 ---------- */

test('A6 解锁记录 Map / 数组 id / 数组对象 / 普通对象 四形态一致', () => {
    const c = catalog();
    const asMap = achievementCodex({ catalog: c, unlocked: new Map([['f1', 7000]]) });
    const asIds = achievementCodex({ catalog: c, unlocked: ['f1'] });
    const asObjs = achievementCodex({ catalog: c, unlocked: [{ id: 'f1', at: 7000 }] });
    const asObj = achievementCodex({ catalog: c, unlocked: { f1: 7000 } });
    for (const b of [asMap, asIds, asObjs, asObj]) {
        assert.equal(b.stats.unlocked, 1);
        assert.equal(b.cats[0].unlocked, 1);
    }
    assert.equal(asIds.stats.undatedUnlocked, 1, '只给 id 不给时间 ⇒ 时间不可判');
});

/* ---------- A7：文案纪律 ---------- */

test('A7 没读到不许写成「一条都没有」；0/0 写「—」不写「0%」', () => {
    const none = achievementCodex({ catalog: null });
    assert.match(none.line, /还没读到/);
    assert.match(none.line, /不是「一条成就都没有」/);

    const empty = achievementCodex({ catalog: [] });
    assert.match(empty.line, /一条成就都没有/);
    assert.equal(/0%/.test(empty.line), false);

    const ready = achievementCodex({ catalog: catalog(), unlocked: { f1: 1000 } });
    assert.match(ready.line, /已解锁 1 \/ 6/);
    assert.match(ready.line, /隐藏已揭 0 \/ 2/);
    assert.equal(achievementCodexLine(null), '图鉴：读不出（没给图鉴）');
});

/* ---------- A8：判据纯函数 + 接线 + 活 CSS ---------- */

test('A8 判据不读时钟/不碰 DOM；数据层出图鉴；视图走遮蔽出口；样式在活 CSS', () => {
    const judge = fs.readFileSync(path.join(REPO, 'config/achievement-codex.js'), 'utf8');
    assert.equal(/Date\.now/.test(judge), false);
    assert.equal(/new Date/.test(judge), false);
    assert.equal(/document\./.test(judge), false);
    assert.equal(/localStorage|sessionStorage/.test(judge), false);

    const data = fs.readFileSync(path.join(REPO, 'apps/achievement/achievement-data.js'), 'utf8');
    assert.equal(/codex\(\) \{/.test(data), true, '数据层要出图鉴读数');
    assert.equal(/achievementCodex\(\{ catalog: this\.achievementsCatalog/.test(data), true);
    assert.equal(/onCatalogReady/.test(data), true, '目录 async 到货要能通知重渲染');

    const app = fs.readFileSync(path.join(REPO, 'apps/achievement/achievement-app.js'), 'utf8');
    assert.equal(/_mounted/.test(app), true);

    const view = fs.readFileSync(path.join(REPO, 'apps/achievement/achievement-view.js'), 'utf8');
    assert.equal(/const isHidden = a\.hidden/.test(view), false, '旧的死判据必须删掉');
    assert.equal(/achievementMask\(a, isUnlocked\)/.test(view), true, '遮蔽要走判据出口');
    assert.equal(/_renderCodex\(codex\)/.test(view), true, '图鉴段要真渲染');
    assert.equal(/id="ach-codex"/.test(view), true, '图鉴段要有挂点');
    assert.equal(/目录未就绪/.test(view), true, '目录未到不许显示 0 / 0 项');

    /* 样式必须落在活 CSS 的**源**上：achievement.css 全仓无人引用；成就簿吃的是根 phone.css
     *   （scripts/gen-legacy-layer.mjs 生成 phone/design/legacy-phone.css，手改生成物会被一致门抓）。 */
    const src = fs.readFileSync(path.join(REPO, 'phone.css'), 'utf8');
    assert.equal(/\.ach-codex \{/.test(src), true, '样式要落在源 phone.css');
    assert.equal(/\.ach-codex-secret/.test(src), true, '隐藏类要与其它类区分');
    const css = fs.readFileSync(path.join(REPO, 'phone/design/legacy-phone.css'), 'utf8');
    assert.equal(/\.ach-codex \{/.test(css), true, '生成物要跟着更新（重跑 gen-legacy-layer）');
});
