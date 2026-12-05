/* P3-6「多任务视图」：已开 App 真缩略；挂起 App 标灰并说明。
 *
 * 修前实测：主屏情境流里只有一行裸计数「后台任务: 3」——
 *   玩家看不到是哪三个、每个还有没有内容、挂起了多久；而这个 3 还把
 *   「挂了 3 个空层」与「挂了 3 个有内容的层」说成同一个数字。
 *   壳那边 getSuspendedAppList() 只给 viewId / suspendedAt / hasContent，没有任何内容读数。
 *
 * 本档钉：
 *   A1 三态不同形：清单取不到（absent）≠ 清单为空（empty）≠ 有卡（ok）；
 *   A2 逐层判：没有 viewId 的层丢弃并点名；hasContent=false 的层标灰且不画缩略图；
 *      没有 suspendedAt 就不显示「0 秒前」，写「挂了多久不知道」；
 *   A3 长挂起：超过 30 分钟给出「可能已被内存回收」的说明；
 *   A4 时长文本：刚刚挂起 / N 分钟前 / N 小时前；缺时间给空串；
 *   A5 渲染：三态文案各写各的；卡上有 data-mt-view / state / thumb / age / greyed 机读属性；
 *   A6 分区守恒：cards + dropped 正好覆盖输入，不多不少；
 *   A7 接线：home-screen 真 import 并真渲染；壳的挂起清单补了内容节点数（真读数）。
 *
 * 诚实边界：
 *   · 「缩略」= 真身份 + 真读数，不是 DOM 截图（本仓没有截图层，编一张假预览比不画更糟）；
 *   · 断言是字符串层（HTML 片段与 data- 属性），真 DOM 由 browser 门禁另管；
 *   · 时长以注入的 nowMs 复算，不睡真时钟。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
    LONG_SUSPEND_MS, MULTITASK_EMPTY_TEXT, MULTITASK_ABSENT_TEXT,
    suspendAgeText, suspendedFace, renderMultitaskCards
} from '../config/multitask-cards.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const read = (rel) => fs.readFileSync(path.join(HERE, '..', rel), 'utf8');
const NOW = 1700000000000;

test('A1 三态不同形：取不到 ≠ 空清单 ≠ 有卡', () => {
    const absent = suspendedFace(null, { nowMs: NOW });
    assert.equal(absent.absent, true);
    assert.equal(absent.ok, false);
    assert.equal(absent.reason, 'no-source');
    assert.ok(absent.note.includes(MULTITASK_ABSENT_TEXT));
    assert.ok(absent.note.includes('不是「没有挂起」'), '取不到时必须点明「不是没有挂起」');

    const empty = suspendedFace([], { nowMs: NOW });
    assert.equal(empty.absent, false);
    assert.equal(empty.empty, true);
    assert.equal(empty.note, MULTITASK_EMPTY_TEXT);
    assert.notEqual(MULTITASK_ABSENT_TEXT, MULTITASK_EMPTY_TEXT, '两句话不许混用');

    /* 不是数组（壳返回了别的东西）也算取不到，不许当成空。 */
    assert.equal(suspendedFace({ length: 0 }, { nowMs: NOW }).absent, true);
    assert.equal(suspendedFace('x', { nowMs: NOW }).absent, true);

    const ok = suspendedFace([{ viewId: 'view-calendar', suspendedAt: NOW - 5000, hasContent: true }], { nowMs: NOW });
    assert.equal(ok.absent, false);
    assert.equal(ok.empty, false);
    assert.equal(ok.cards.length, 1);
    assert.equal(ok.cards[0].state, 'ok');
    assert.equal(ok.cards[0].greyed, false);
    assert.equal(ok.cards[0].thumb, 'icon');
    assert.equal(ok.cards[0].ageMs, 5000);
    assert.equal(ok.writesNothing, true);
});

test('A2 逐层判：无 id 丢弃、无内容标灰、无时间不编 0 秒', () => {
    const face = suspendedFace([
        { viewId: '', hasContent: true, suspendedAt: NOW - 1000 },
        'not-an-object',
        { viewId: 'view-hollow', hasContent: false, suspendedAt: NOW - 2000 },
        { viewId: 'view-diary', hasContent: true, suspendedAt: 0 }
    ], { nowMs: NOW });

    assert.equal(face.cards.length, 2);
    assert.equal(face.dropped.length, 2, '没有 id 与形态不对的层必须丢弃并点名');
    assert.deepEqual(face.dropped.map((d) => d.reason).sort(), ['no-id', 'shape']);
    assert.ok(face.note.includes('丢弃 2 项'));

    const hollow = face.cards.find((c) => c.viewId === 'view-hollow');
    assert.equal(hollow.state, 'empty');
    assert.equal(hollow.greyed, true, '没内容的层要标灰');
    assert.equal(hollow.thumb, 'none', '没内容就不画缩略图');
    assert.ok(hollow.note.includes('缩略图不画'));

    const noTime = face.cards.find((c) => c.viewId === 'view-diary');
    assert.equal(noTime.ageMs, null, '没有挂起时间就不给时长（不给 0）');
    assert.equal(noTime.ageText, '');
    assert.ok(noTime.note.includes('挂了多久不知道'));
    assert.deepEqual(face.greyed, ['view-hollow']);
    assert.ok(face.note.includes('其中 1 个没有内容'));
});

test('A3 长挂起：超过阈值给「可能已被回收」的说明', () => {
    const face = suspendedFace([{ viewId: 'view-old', hasContent: true, suspendedAt: NOW - LONG_SUSPEND_MS - 1000 }], { nowMs: NOW });
    assert.ok(face.cards[0].note.includes('可能已被内存回收'));
    const fresh = suspendedFace([{ viewId: 'view-new', hasContent: true, suspendedAt: NOW - 1000 }], { nowMs: NOW });
    assert.equal(fresh.cards[0].note, '', '刚挂起的不该带警告');
});

test('A4 时长文本：刚刚 / N 分钟 / N 小时；缺时间给空串', () => {
    assert.equal(suspendAgeText(0), '刚刚挂起');
    assert.equal(suspendAgeText(59 * 1000), '刚刚挂起');
    assert.equal(suspendAgeText(5 * 60 * 1000), '5 分钟前');
    assert.equal(suspendAgeText(3 * 3600 * 1000), '3 小时前');
    assert.equal(suspendAgeText(null), '', '没有时长就不编一句');
    assert.equal(suspendAgeText(-1), '');
    assert.equal(suspendAgeText(NaN), '');
});

test('A5 渲染：三态各写各的话，卡带机读属性齐', () => {
    const absentHtml = renderMultitaskCards(suspendedFace(null, { nowMs: NOW }));
    assert.ok(absentHtml.includes('data-mt-face="absent"'));
    assert.ok(absentHtml.includes(MULTITASK_ABSENT_TEXT));
    assert.ok(!absentHtml.includes(MULTITASK_EMPTY_TEXT));

    const emptyHtml = renderMultitaskCards(suspendedFace([], { nowMs: NOW }));
    assert.ok(emptyHtml.includes('data-mt-face="empty"'));
    assert.ok(emptyHtml.includes(MULTITASK_EMPTY_TEXT));

    const face = suspendedFace([
        { viewId: 'view-hollow', name: '空层', hasContent: false, suspendedAt: NOW - 60000 },
        { viewId: 'view-ok', name: '有货', hasContent: true, suspendedAt: NOW - 120000 }
    ], { nowMs: NOW });
    const html = renderMultitaskCards(face, (t) => String(t));
    assert.ok(html.includes('data-mt-face="ok"'));
    assert.ok(html.includes('data-mt-count="2"'));
    assert.ok(html.includes('data-mt-greyed="view-hollow"'));
    assert.ok(html.includes('data-mt-view="view-hollow"'));
    assert.ok(html.includes('data-mt-thumb="none"'), '空层不给缩略图');
    assert.ok(html.includes('data-mt-thumb="icon"'));
    assert.ok(html.includes('data-mt-age="60000"'), '挂起时长要机读');
    assert.ok(html.includes('data-mt-greyed="1"'), '标灰要能被机检');
    assert.ok(html.includes('2 分钟前'));
    /* 没有挂起时间的卡：age 属性留空，正文写「时长未知」，不写 0。 */
    const unknown = renderMultitaskCards(suspendedFace([{ viewId: 'view-x' }], { nowMs: NOW }), (t) => String(t));
    assert.ok(unknown.includes('data-mt-age=""'));
    assert.ok(unknown.includes('时长未知'));
});

test('A6 分区守恒：cards + dropped 正好覆盖输入', () => {
    const inputs = [
        [],
        [{ viewId: 'view-a' }],
        [{ viewId: '' }, { viewId: 'view-b', hasContent: false }, null],
        [{ viewId: 'view-c', suspendedAt: NOW }, { viewId: 'view-d', suspendedAt: 0, hasContent: true }]
    ];
    for (const list of inputs) {
        const face = suspendedFace(list, { nowMs: NOW });
        assert.equal(face.cards.length + face.dropped.length, list.length, '不许凭空多也不许少');
        for (const c of face.cards) assert.ok(c.viewId, '留下的卡必须有 id');
        for (const d of face.dropped) assert.ok(d.reason, '丢弃的项必须有原因');
    }
});

test('A7 接线：home-screen 真渲染卡带；壳的挂起清单补了内容节点数', () => {
    const home = read('phone/home-screen.js');
    assert.ok(home.includes("from '../config/multitask-cards.js'"), 'home-screen 必须引用判据');
    assert.ok(home.includes('this.renderMultitaskStrip(mtFace)'), '卡带必须真渲染进情境流');
    assert.ok(home.includes('renderMultitaskCards(face'), '卡带渲染必须走判据模块（不是就地拼 HTML）');
    assert.ok(home.includes('suspendedFace(this._mapSuspended('), '清单必须过判据');
    assert.ok(!home.includes('const taskCount = suspendedList.length;'), '裸计数那行必须已被判据取代');
    assert.ok(home.includes('挂起层: ${mtFace.absent'), '标题读数要能说「未知」，不写假 0');

    const shell = read('phone/phone-shell.js');
    assert.ok(shell.includes('nodes: el.children.length'), '壳要给真内容节点数（真读数，不是猜）');
});