/* P3-2「通知中心统一收件箱」：跨 App 聚合 + 已读/未读/过期三态分开。
 *
 * 修前实测：通知中心只有两条各自为政的读数 ——
 *   行上的「未读高亮」由视图看着 read 字段判；「已过期」只在离场回顾那个面被标过；
 *   没有任何一处能回答「这台手机现在共有几条通知、未读几条、已读几条、过期几条」。
 *   三样东西各说各话，就不是一个收件箱。
 *
 * 本档钉：
 *   A1 三态互斥：每条恰好一态；过期是终态（读过也会过期，所以过期优先于已读）；
 *   A2 分桶守恒：三态之和 = 去重后的条数；同 id 重复只算一次并点名；
 *   A3 跨 App 聚合：byApp 计数、appId 缺失归 __sys__（与视图的 APP_LABEL 一致）；
 *   A4 空与没接通分开：空数组是「确实没有」（ok），非数组是「判不了」（不 ok）；
 *   A5 读数诚实：read 缺失按未读但单列 assumedUnread；过期档为 0 时明说「是读数不是缺陷」；
 *   A6 接线：视图真 import 并真调，且传的是**过滤前**的全量行；判定顺序在源码里可验。
 *
 * 诚实边界：
 *   · 真源 config/system-notifications.js 目前不写过期字段，所以过期一档在真机读数是 0 ——
 *     判据认三种过期表达（expired / stale 标记、expiresAt 到期），字段一落账就能数到；
 *   · 本层纯判据，不改 read（标记已读仍走 NotificationLog）；
 *   · 渲染断言是字符串层（data- 属性），不是真 DOM。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { INBOX_STATES, INBOX_LABELS, inboxStateOf, noticeInboxFace } from '../config/notice-inbox.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const read = (name) => fs.readFileSync(path.join(ROOT, name), 'utf8');

const NOW = 1767225600000; /* 2026-01-01T00:00:00Z 固定时点，避免跑测试时钟漂移 */

test('P3-2 A1: 三态互斥 —— 过期是终态，优先于已读', () => {
    assert.deepEqual(INBOX_STATES, ['unread', 'read', 'expired']);
    assert.deepEqual(INBOX_LABELS, { unread: '未读', read: '已读', expired: '过期' });

    assert.equal(inboxStateOf({ read: false }), 'unread');
    assert.equal(inboxStateOf({ read: true }), 'read');
    assert.equal(inboxStateOf({}), 'unread', 'read 字段缺失按未读（真源 push 默认写 false）');
    assert.equal(inboxStateOf(null), 'unread', '非对象不许抛');

    assert.equal(inboxStateOf({ expired: true }), 'expired');
    assert.equal(inboxStateOf({ stale: true }), 'expired', '离场回顾那套 stale 标记同样算过期');
    assert.equal(inboxStateOf({ expiresAt: NOW - 1 }, { now: NOW }), 'expired');
    assert.equal(inboxStateOf({ expiresAt: NOW + 1 }, { now: NOW }), 'unread', '还没到期就不算过期');
    assert.equal(inboxStateOf({ expiresAt: 'x' }, { now: NOW }), 'unread', '坏值不当过期');

    /* 这一条是顺序判据：读过又过期的必须归过期，否则过期那一档永远漏数。 */
    assert.equal(inboxStateOf({ read: true, expired: true }), 'expired');
    assert.equal(inboxStateOf({ read: true, expiresAt: NOW - 5 }, { now: NOW }), 'expired');

    const src = read('config/notice-inbox.js');
    const fnAt = src.indexOf('export function inboxStateOf');
    const expiredAt = src.indexOf("return 'expired'", fnAt);
    const readAt = src.indexOf('if (n.read === true)', fnAt);
    assert.ok(fnAt > 0 && expiredAt > fnAt && readAt > expiredAt,
        '源码顺序必须是「先判过期、再判已读」（顺序反了这条判据就失效）');
});

test('P3-2 A2: 分桶守恒 —— 三态之和等于去重后的条数，重复 id 只算一次', () => {
    const rows = [
        { id: 'a', appId: 'wechat', read: false },
        { id: 'b', appId: 'wechat', read: true },
        { id: 'c', appId: 'diary', read: false, expired: true },
        { id: 'a', appId: 'wechat', read: false }
    ];
    const f = noticeInboxFace(rows, { now: NOW });
    assert.equal(f.ok, true);
    assert.equal(f.kind, 'notice-inbox-face');
    assert.equal(f.writesNothing, true);
    assert.equal(f.total, 4);
    assert.equal(f.unique, 3);
    assert.deepEqual(f.duplicateIds, ['a'], '同 id 重复要点名，不许悄悄翻倍');
    assert.deepEqual(f.counts, { unread: 1, read: 1, expired: 1 });
    assert.equal(f.counts.unread + f.counts.read + f.counts.expired, f.unique, '守恒');
    assert.match(f.note, /只算一次/);
});

test('P3-2 A3: 跨 App 聚合 —— byApp 计数，缺 appId 归 __sys__', () => {
    const rows = [
        { id: '1', appId: 'wechat', read: false },
        { id: '2', appId: 'wechat', read: true },
        { id: '3', appId: 'diary', read: false },
        { id: '4', read: false },
        { id: '5', appId: '   ', read: false }
    ];
    const f = noticeInboxFace(rows, { now: NOW });
    assert.deepEqual(f.byApp, { __sys__: 2, diary: 1, wechat: 2 });
    assert.deepEqual(f.apps, ['__sys__', 'diary', 'wechat'], 'App 清单按名字排序，读数才可复算');
    assert.equal(f.appCount, 3);
    assert.match(f.note, /跨 3 个 App/);
    assert.equal(f.counts.unread, 4);
    assert.equal(f.counts.read, 1);
});

test('P3-2 A4: 空与没接通分开 —— 空数组是「确实没有」，非数组是「判不了」', () => {
    const empty = noticeInboxFace([], { now: NOW });
    assert.equal(empty.ok, true, '真源在场确实没有通知，不是缺陷');
    assert.equal(empty.state, 'empty');
    assert.equal(empty.reason, 'no-notices');
    assert.match(empty.note, /确实没有通知/);

    for (const bad of [null, undefined, 'x', {}, 3]) {
        const f = noticeInboxFace(bad, { now: NOW });
        assert.equal(f.ok, false, '拿不到数组一律判不了：' + JSON.stringify(bad));
        assert.equal(f.reason, 'not-an-array');
        assert.match(f.note, /不当成「没有通知」/);
    }

    const dirty = noticeInboxFace([null, 3, { id: 'x', read: false }], { now: NOW });
    assert.equal(dirty.unique, 1, '非对象行被筛掉，不许算成一条通知');
    assert.equal(dirty.ok, true);
});

test('P3-2 A5: 读数诚实 —— read 缺失单列，过期档为 0 要说明', () => {
    const assumed = noticeInboxFace([{ id: '1', appId: 'wechat' }, { id: '2', appId: 'wechat', read: false }], { now: NOW });
    assert.equal(assumed.counts.unread, 2);
    assert.equal(assumed.assumedUnread, 1, '只有真的没有 read 字段那条才算「按未读处理」');
    assert.match(assumed.note, /没有明确的已读标记/);

    const noExpire = noticeInboxFace([{ id: '1', appId: 'wechat', read: true }], { now: NOW });
    assert.equal(noExpire.counts.expired, 0);
    assert.equal(noExpire.expiredSource, 'absent');
    assert.match(noExpire.note, /真源当前不标过期/);

    const withExpire = noticeInboxFace([{ id: '1', appId: 'wechat', expired: true }], { now: NOW });
    assert.equal(withExpire.counts.expired, 1);
    assert.equal(withExpire.expiredSource, 'source');
    assert.equal(withExpire.ok, true);
});

test('P3-2 A6: 接线 —— 视图真调判据，且喂的是过滤前的全量行', () => {
    const VIEW = read('apps/notifications/notification-center-view.js');
    assert.ok(VIEW.includes("from '../../config/notice-inbox.js'"), '视图必须真 import 这一层');
    assert.ok(VIEW.includes('const inbox = noticeInboxFace(all);'),
        '喂进去的必须是 feed 的全量行 all —— 拿 rows（范式 + chip 过滤后）会让隐藏的未读凭空消失');
    assert.ok(VIEW.includes('data-nc="inbox"'));
    assert.ok(VIEW.includes('data-inbox-unread="'));
    assert.ok(VIEW.includes('data-inbox-read="'));
    assert.ok(VIEW.includes('data-inbox-expired="'));
    assert.ok(VIEW.includes('data-inbox-apps="'));
    assert.ok(VIEW.includes('${esc(inbox.note)}'), '人读的那句话要印出来');
    assert.equal(VIEW.includes('noticeInboxFace(rows)'), false, '不许拿过滤后的行算收件箱');
});