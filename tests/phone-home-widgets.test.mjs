/* P3-1「主屏小组件层」：三个源真取数，取不到显 absent 不显 0。
 *
 * 修前实测：主屏只有一张「情境流」卡，hudLine 取不到时兜底成
 *   「当前现场 · 离线感知」这种看起来像真读数的字样；音乐卡没有「无曲目」态。
 *   玩家分不清「真的没有」与「根本没接通」，而这两件事在代码里是两个完全不同的结论。
 *
 * 本档钉：
 *   A1 归一：数组 / 数字 / 字符串 / 对象 / 布尔各自的 ok 与 empty 分界；
 *   A2 不变量：state === 'absent' 时 value 必为 null（absent 带 0 是本层唯一要抓的红）；
 *   A3 真取数：假宿主上 memoryCore.longTerm / lonshaBridge.getHudRead / drives+jiwen 真被读到；
 *   A4 取不到：源缺席、取数抛错都要具名（reason 与 note 都不许空）；
 *   A5 总判：三源齐才算 ok；缺源点名；「absent 画成 0」单列 zeroed 翻红；
 *   A6 渲染：absent 的卡正文「未接通」、data-widget-value 是空串、face 标 partial；
 *   A7 接线：home-screen.js 真 import 并在 renderCardLayout 里真调（不是建好了没人用）。
 *
 * 诚实边界：
 *   · 本层只判「有没有、几条」，条目内容怎么读归各 App（这里不复制语义）；
 *   · 判据只在传入的宿主对象上成立：真机里传的是 window.VirtualPhone；
 *   · 渲染断言是字符串层（data- 属性与文案），不是真 DOM（真 DOM 由 browser 门禁另管）。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
    WIDGET_KINDS, WIDGET_TITLES, takeWidgetRead, readWidgetSources, widgetFace, renderWidgetCards
} from '../phone/home-widget-layer.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const read = (name) => fs.readFileSync(path.join(ROOT, name), 'utf8');

/** 三源齐的真宿主影子（字段与真机一致：memoryCore.longTerm / lonshaBridge.getHudRead / drives+jiwen）。 */
const FULL_HOST = () => ({
    memoryCore: { longTerm: [{ id: 'a' }, { id: 'b' }, { id: 'c' }] },
    lonshaBridge: { getHudRead: () => ({ tension: 'high', presence: 2 }) },
    drives: { state: { libido: 0.4 } },
    jiwen: { state: { level: 2 } }
});

test('P3-1 A1: 归一 —— 在场给真读数，确实为空判 empty，两者不同形', () => {
    assert.deepEqual(WIDGET_KINDS, ['memory', 'story', 'mood']);
    assert.equal(WIDGET_TITLES.memory, '记忆');

    const arr = takeWidgetRead('memory', [{}, {}, {}]);
    assert.equal(arr.state, 'ok');
    assert.equal(arr.value, 3);
    assert.equal(arr.unit, '条');

    const zeroItems = takeWidgetRead('memory', []);
    assert.equal(zeroItems.state, 'empty', '源在场但确实没有条目：这是「真没有」，不是「没接通」');
    assert.equal(zeroItems.value, null, 'empty 也不许编一个 0 出来冒充读数');
    assert.equal(zeroItems.reason, 'no-items');

    const num = takeWidgetRead('story', 7);
    assert.equal(num.state, 'ok');
    assert.equal(num.value, 7);

    const zeroNum = takeWidgetRead('story', 0);
    assert.equal(zeroNum.state, 'ok', '真读到的 0 是真读数（与 absent 的 0 完全不同）');
    assert.equal(zeroNum.value, 0);

    const str = takeWidgetRead('story', '  雨夜，站台  ');
    assert.equal(str.state, 'ok');
    assert.equal(str.value, '雨夜，站台');

    const obj = takeWidgetRead('mood', { drives: { a: 1 }, jiwen: { b: 2 } });
    assert.equal(obj.state, 'ok');
    assert.equal(obj.value, 2);

    const bool = takeWidgetRead('mood', true);
    assert.equal(bool.state, 'ok');
    assert.equal(bool.value, 1);
    assert.equal(takeWidgetRead('mood', false).value, 0);
    assert.equal(takeWidgetRead('memory', {})['state'], 'absent', '空对象没有读数，不许当 0 项');
    assert.equal(takeWidgetRead('memory', [])['state'], 'empty');
});

test('P3-1 A2: 不变量 —— absent 一律不带数字（value 必为 null）', () => {
    const cases = [
        takeWidgetRead('memory', null),
        takeWidgetRead('memory', undefined),
        takeWidgetRead('memory', ''),
        takeWidgetRead('memory', '   '),
        takeWidgetRead('memory', Number.NaN),
        takeWidgetRead('memory', Infinity),
        takeWidgetRead('memory', {}),
        takeWidgetRead('memory', null, { error: new Error('坏了') })
    ];
    for (const r of cases) {
        assert.equal(r.state, 'absent', '这些都不该被当成读数：' + String(r.reason));
        assert.equal(r.value, null, 'absent 的 value 必须是 null（' + String(r.reason) + '）');
        assert.equal(r.writesNothing, true);
    }
    const reasons = cases.map((r) => r.reason);
    assert.deepEqual(reasons, ['no-source', 'no-source', 'empty-string', 'empty-string',
        'not-a-number', 'not-a-number', 'empty-object', 'threw']);
});

test('P3-1 A3: 真取数 —— 三源在假宿主上真的被读到（字段名与真机一致）', () => {
    const reads = readWidgetSources(FULL_HOST());
    assert.equal(reads.memory.state, 'ok');
    assert.equal(reads.memory.value, 3);
    assert.equal(reads.story.state, 'ok');
    assert.equal(reads.story.value, 2, 'getHudRead 返回对象：按键数算读数');
    assert.equal(reads.mood.state, 'ok');
    assert.equal(reads.mood.value, 2, 'drives 与 jiwen 两处状态都在');

    /* 只接了 getSceneHudLine 的老桥也要能用（不许因为没 getHudRead 就整源失踪）。 */
    const oldBridge = readWidgetSources({ lonshaBridge: { getSceneHudLine: () => '雨夜 · 站台' } });
    assert.equal(oldBridge.story.state, 'ok');
    assert.equal(oldBridge.story.value, '雨夜 · 站台');

    /* memoryCore 在但没有 longTerm 字段：判不了，不许当 0 条。 */
    const noLongTerm = readWidgetSources({ memoryCore: { stats: { consolidated: 1 } } });
    assert.equal(noLongTerm.memory.state, 'absent');
    assert.equal(noLongTerm.memory.value, null);
});

test('P3-1 A4: 取不到 —— 源缺席与取数抛错都要具名，不许静默', () => {
    const empty = readWidgetSources(null);
    for (const kind of WIDGET_KINDS) {
        assert.equal(empty[kind].state, 'absent');
        assert.equal(empty[kind].reason, 'no-source');
        assert.match(empty[kind].note, /不显示数字/);
    }

    const broken = readWidgetSources({
        lonshaBridge: { getHudRead() { throw new Error('桥断了'); } },
        memoryCore: { get longTerm() { throw new Error('核心炸了'); } }
    });
    assert.equal(broken.story.state, 'absent');
    assert.equal(broken.story.reason, 'threw');
    assert.match(broken.story.note, /桥断了/, '抛错要把原因带出来，不能只说「失败」');
    assert.equal(broken.memory.state, 'absent');
    assert.match(broken.memory.note, /核心炸了/);
    assert.equal(broken.mood.state, 'absent', 'drives / jiwen 都不在也判 absent');
});

test('P3-1 A5: 总判 —— 齐才 ok；缺源点名；「absent 画成 0」单列翻红', () => {
    const good = widgetFace(readWidgetSources(FULL_HOST()));
    assert.equal(good.ok, true);
    assert.deepEqual(good.absent, []);
    assert.deepEqual(good.zeroed, []);
    assert.equal(good.total, 3);
    assert.match(good.note, /三源都接着真读数/);

    const missing = widgetFace(readWidgetSources({ memoryCore: { longTerm: [{}] }, drives: { state: { a: 1 } } }));
    assert.equal(missing.ok, false);
    assert.deepEqual(missing.absent, ['story']);
    assert.match(missing.note, /未接通：story/);
    assert.match(missing.note, /不显示 0/);

    const asZero = widgetFace({
        memory: { kind: 'memory', state: 'absent', value: 0 },
        story: { kind: 'story', state: 'ok', value: 2 },
        mood: { kind: 'mood', state: 'ok', value: 1 }
    });
    assert.equal(asZero.ok, false);
    assert.deepEqual(asZero.zeroed, ['memory'], '没接通却带着 0：这就是要抓的红');
    assert.match(asZero.note, /画成了 0/);

    const emptyFace = widgetFace(readWidgetSources({
        memoryCore: { longTerm: [] }, lonshaBridge: { getHudRead: () => ({ a: 1 }) }, drives: { state: { b: 1 } }
    }));
    assert.equal(emptyFace.ok, true, '源在场确实为空不算红（那是真读数）');
    assert.deepEqual(emptyFace.empty, ['memory']);
    assert.match(emptyFace.note, /确实为空/);
});

test('P3-1 A6: 渲染 —— absent 的卡写「未接通」，机读值留空，绝不出现像真读数的 0', () => {
    const absentHtml = renderWidgetCards(readWidgetSources({}), (s) => String(s));
    assert.equal(absentHtml.includes('data-widget-face="partial"'), true);
    assert.equal(/data-widget-value="0"/.test(absentHtml), false, '没接通的卡不许带 0');
    assert.equal((absentHtml.match(/data-widget-value=""/g) || []).length, 3, '三张卡机读值都留空');
    /* 「未接通」至少三处（每张卡一处），总判那一行还会再写一遍缺源清单，所以用 >=。 */
    assert.ok((absentHtml.match(/未接通/g) || []).length >= 3, '玩家看到的是「未接通」这三个字');
    assert.equal((absentHtml.match(/data-widget-state="absent"/g) || []).length, 3, '三张卡都是 absent 态');
    assert.equal(absentHtml.includes('data-widget-state="absent"'), true);

    const okHtml = renderWidgetCards(readWidgetSources(FULL_HOST()), (s) => String(s));
    assert.equal(okHtml.includes('data-widget-face="ok"'), true);
    assert.equal(okHtml.includes('data-widget-value="3"'), true);
    assert.equal(okHtml.includes('记忆'), true);
    assert.equal(okHtml.includes('%'), false, '没有百分比符号混进来');

    /* 转义：源给的内容不许直接进 HTML。 */
    const xss = renderWidgetCards(
        { memory: takeWidgetRead('memory', '<b>坏</b>') }, null, null);
    assert.equal(xss.includes('<b>坏</b>'), false);
    assert.equal(xss.includes('&lt;b&gt;'), true);
});

test('P3-1 A7: 接线 —— 主屏真 import 并在 renderCardLayout 里真调（不是建好了没人用）', () => {
    const HS = read('phone/home-screen.js');
    assert.ok(HS.includes("from './home-widget-layer.js'"), '主屏必须真 import 这一层');
    assert.ok(HS.includes('readWidgetSources, widgetFace, renderWidgetCards'), '三个入口都要接');
    assert.ok(HS.includes('renderWidgetLayer() {'));
    assert.ok(HS.includes('${this.renderWidgetLayer()}'), 'renderCardLayout 必须真调它');
    assert.ok(HS.indexOf('readWidgetSources(host)') >= 0, '传的是宿主对象，不是凭空取全局');
    assert.ok(HS.includes('window.VirtualPhone'), '真机上宿主就是 window.VirtualPhone');
});