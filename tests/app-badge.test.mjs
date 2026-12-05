/* P3-16「图标角标」：角标取真未读数；取不到不显示数字。
 *
 * 修前实测（phone/home-screen.js:762）：
 *     renderAppBadge(app) { return app?.badge > 0 ? `<span ...>${app.badge}</span>` : ''; }
 *   · 「取不到」与「是 0」同一副脸（都渲染空串，玩家分不出「没未读」还是「读数没接上」）；
 *   · 裸 `> 0` 弱比较（'3' 能过、'abc' 靠运气）；
 *   · 没有上限（999 条未读就把角标撑成一块砖）。
 *
 * 本测试钉死这四件事：
 *   A1 真未读优先：通知落账层的未读条数优先，read===true 跳过，count 有值累加否则记 1；
 *   A2 在场但为 0：state=empty，渲染空串（与「取不到」分档，但都不画数字）；
 *   A3 落账层读不出：退回 App 自报角标，并在读数里标明 source='badge'；
 *   A4 取不到 / 形态不对：state=absent，渲染空串 —— 页面上绝不出现 0 或 NaN；
 *   A5 上限：超过 99 写 99+（不抹掉数字）；
 *   A6 批量总判三档分开出且分区守恒；
 *   A7 接线：home-screen 真 import 判据，裸 `app?.badge > 0` 已消失。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
    BADGE_LIMIT, unreadCountOf, badgeText, renderBadge
} from '../config/app-badge.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const read = (rel) => readFileSync(path.join(HERE, '..', rel), 'utf8');

function logHost(rows) {
    return { notificationLog: { list: () => rows } };
}

test('A1 真未读优先：落账层未读条数优先，已读跳过，无 count 记 1', () => {
    const host = logHost([
        { appId: 'wechat', count: 3 },
        { appId: 'wechat' },                        // 没有 count ⇒ 记 1 条
        { appId: 'wechat', count: 5, read: true },  // 已读 ⇒ 不算
        { appId: 'weibo', count: 9 },               // 别的 App
        null,                                       // 脏行不许炸
        'nope'
    ]);
    const one = unreadCountOf(host, 'wechat', 42);
    assert.equal(one.state, 'ok');
    assert.equal(one.count, 4, '3 + 1 = 4，已读的 5 不算');
    assert.equal(one.source, 'log', '读数来源必须是落账层，不是 App 自报');
    assert.equal(one.writesNothing, true, '判据不写任何东西');

    // App 自报的 42 不能盖过真读数
    assert.notEqual(one.count, 42);
});

test('A2 在场但为 0：state=empty，渲染空串且不出现数字', () => {
    const host = logHost([{ appId: 'weibo', count: 2 }]);
    const one = unreadCountOf(host, 'wechat', 99);
    assert.equal(one.state, 'empty', '落账层在场、该 App 零未读 ⇒ empty（不是 absent）');
    assert.equal(one.count, 0);
    assert.equal(one.source, 'log');
    assert.equal(renderBadge(one, (v) => String(v)), '', 'empty 不画角标');
});

test('A3 落账层读不出：退回 App 自报角标并标明来源', () => {
    const throwing = { notificationLog: { list: () => { throw new Error('boom'); } } };
    const one = unreadCountOf(throwing, 'wechat', 7);
    assert.equal(one.state, 'ok');
    assert.equal(one.count, 7);
    assert.equal(one.source, 'badge', '退回自报值时来源必须写明是 badge');
    assert.ok(/退回/.test(one.note), 'note 里要说清是退回来的读数');

    // 宿主上根本没有落账层
    const bare = unreadCountOf({}, 'wechat', 7);
    assert.equal(bare.state, 'ok');
    assert.equal(bare.source, 'badge');

    // 宿主整个不在场
    const none = unreadCountOf(null, 'wechat', 7);
    assert.equal(none.state, 'ok');
    assert.equal(none.count, 7);
});

test('A4 取不到 / 形态不对：absent，绝不渲染 0 或 NaN', () => {
    const host = {};

    const badStr = unreadCountOf(host, 'wechat', 'abc');
    assert.equal(badStr.state, 'absent');
    assert.equal(badStr.reason, 'bad-shape');
    assert.equal(renderBadge(badStr, (v) => String(v)), '');

    const neg = unreadCountOf(host, 'wechat', -5);
    assert.equal(neg.state, 'absent', '负数不是未读数，不画');
    assert.equal(neg.reason, 'bad-shape');

    const nan = unreadCountOf(host, 'wechat', Number.NaN);
    assert.equal(nan.state, 'absent');

    const noSource = unreadCountOf(host, 'wechat', undefined);
    assert.equal(noSource.state, 'absent');
    assert.equal(noSource.reason, 'no-source');
    assert.equal(renderBadge(noSource, (v) => String(v)), '');

    const noId = unreadCountOf(host, '', 3);
    assert.equal(noId.state, 'absent');
    assert.equal(noId.reason, 'no-app-id');

    // 一屏四档全渲染一遍，任何一档都不许漏出 0 / NaN
    for (const face of [badStr, neg, nan, noSource, noId]) {
        const html = renderBadge(face, (v) => String(v));
        assert.equal(html, '');
        assert.ok(!/NaN/.test(html));
    }
});

test('A5 上限：超过 99 写 99+，不抹掉数字', () => {
    assert.equal(BADGE_LIMIT, 99);
    assert.equal(badgeText(150), '99+');
    assert.equal(badgeText(100), '99+');
    assert.equal(badgeText(99), '99');
    assert.equal(badgeText(3), '3');
    assert.equal(badgeText(0), '', '0 不画');
    assert.equal(badgeText(null), '');
    assert.equal(badgeText('12'), '12', '数字字符串按数字读');

    const big = unreadCountOf({}, 'wechat', 500);
    const html = renderBadge(big, (v) => String(v));
    assert.ok(html.includes('99+'), '页面上写 99+');
    assert.ok(html.includes('data-badge-count="500"'), '机读属性里保留真数');
    assert.ok(html.includes('data-badge-source="badge"'));
});

test('A6 多个 App 各判各的：分档不串，取不到的不牵连别人', () => {
    /* 落账层整个读不出时，才轮到 App 自报值；没自报值的 App 才算「取不到」。 */
    const brokenLog = { notificationLog: { list: () => { throw new Error('boom'); } } };
    const fb = { wechat: 2, weibo: 0 };
    const esc = (v) => String(v);

    const chat = unreadCountOf(brokenLog, 'wechat', fb.wechat);
    const weibo = unreadCountOf(brokenLog, 'weibo', fb.weibo);
    const weird = unreadCountOf(brokenLog, 'weird', fb.weird);

    assert.deepEqual([chat.state, weibo.state, weird.state], ['ok', 'empty', 'absent'], '三档互不串');
    assert.equal(chat.count, 2);
    assert.equal(weibo.count, 0);
    assert.equal(weird.count, null, '取不到的 App 计数是 null，不是 0');

    assert.ok(renderBadge(chat, esc).includes('>2<'), '有未读的画数字');
    assert.equal(renderBadge(weibo, esc), '', '零未读不画');
    assert.equal(renderBadge(weird, esc), '', '取不到不画');

    /* 落账层在场时它是权威读数：即使 App 自报 9，也不许盖过真读数。 */
    const logFace = unreadCountOf(logHost([{ appId: 'weibo', count: 2 }]), 'weibo', 9);
    assert.equal(logFace.source, 'log');
    assert.equal(logFace.count, 2);
    assert.equal(unreadCountOf(logHost([{ appId: 'wechat', count: 1 }]), 'weibo', 9).state, 'empty');

    /* 一批一起判时，任何一个都不许把别人的档位改掉。 */
    const batch = ['wechat', 'weibo', 'weird'].map((id) => unreadCountOf(brokenLog, id, fb[id]).state);
    assert.deepEqual(batch, ['ok', 'empty', 'absent']);
});

test('A7 接线：主屏真 import 判据，裸 `> 0` 已消失', () => {
    const home = read('phone/home-screen.js');
    assert.ok(
        /import \{ unreadCountOf, renderBadge \} from '\.\.\/config\/app-badge\.js'/.test(home),
        '主屏必须 import 角标判据'
    );
    assert.ok(!/app\?\.badge > 0/.test(home), '裸 `app?.badge > 0` 必须已经消失');
    assert.ok(/renderBadge\(unreadCountOf\(host, app\.id, app\.badge\)/.test(home), 'renderAppBadge 要走判据');

    const cfg = read('config/app-badge.js');
    const codeLines = cfg.split('\n').filter((l) => !/^\s*(\*|\/\*|\/\/)/.test(l));
    assert.ok(
        !codeLines.some((l) => /host\.registry/.test(l)),
        'App 注册表不在 window.VirtualPhone 下，判据里不许再推断 host.registry'
    );
});
