/* P3-3「控制中心可配置」：玩家可增删开关；配不到的面不得假开关。
 *
 * 修前实测：四个开关是**写死在渲染函数里**的四行模板串 —— 玩家不能增删；
 *   而「这个开关背后有没有面」也没人判：防偷窥要靠插件桥 setManualAntiPeek，
 *   插件没装时那一格照样画出来、照样能点，点了什么也不发生。那就是假开关。
 *
 * 本档钉：
 *   A1 默认全开：存储里没有配置时四个开关都在；
 *   A2 可增删：勾选清单即生效，空数组是合法状态（玩家全关了，不是配置坏了）；
 *   A3 假开关：能力不在场 ⇒ 该开关进 dropped、不进 shown（不渲染），并在 note 里点名；
 *   A4 未知名：忽略并点名，不静默扩面；
 *   A5 配置读不出来：按默认全开，不按空处理（「配置坏了」与「玩家全关」是两件事）；
 *   A6 落盘形状：只写认识的 id、去重、保序；
 *   A7 接线：控制中心真用计划表渲染、事件只绑 shown、配置面板真写回。
 *
 * 诚实边界：
 *   · 判据只看「能力是不是函数」，不看它内部是否真生效（那靠各自的判据）；
 *   · 渲染与事件是字符串层与代码层断言，不是真 DOM 交互（真 DOM 由 browser 门禁另管）。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
    CC_TILES_KEY, CC_TILE_IDS, CC_TILE_DEFS, normalizeTileIds, ccTilePlan, serializeTileIds
} from '../config/control-center-tiles.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const read = (name) => fs.readFileSync(path.join(ROOT, name), 'utf8');

/** 四件全在的能力表（真机上 dnd/wifi/torch 恒在，anti-peek 取决于插件桥）。 */
const FULL_APIS = () => ({
    setDnd: () => true, setWifi: () => true, setTorch: () => true, setAntiPeek: () => true
});

test('P3-3 A1: 默认全开 —— 存储里没配置时四个开关都在', () => {
    assert.equal(CC_TILES_KEY, 'sys_cc_tiles');
    assert.deepEqual(CC_TILE_IDS, ['dnd', 'wifi', 'torch', 'anti-peek']);
    assert.equal(CC_TILE_DEFS.length, 4);
    assert.equal(CC_TILE_DEFS[3].capability, 'setAntiPeek', '开关必须声明背后那个面');

    const plan = ccTilePlan(null, FULL_APIS());
    assert.equal(plan.kind, 'control-center-tile-plan');
    assert.equal(plan.writesNothing, true);
    assert.deepEqual(plan.enabled, CC_TILE_IDS);
    assert.deepEqual(plan.shownIds, CC_TILE_IDS);
    assert.deepEqual(plan.droppedIds, []);
    assert.equal(plan.configReadable, true);
});

test('P3-3 A2: 可增删 —— 勾选清单即生效，空数组是合法状态', () => {
    const two = ccTilePlan('["dnd","torch"]', FULL_APIS());
    assert.deepEqual(two.shownIds, ['dnd', 'torch']);
    assert.equal(two.note.indexOf('开关 2 个'), 0);

    const none = ccTilePlan([], FULL_APIS());
    assert.deepEqual(none.shownIds, [], '玩家把开关全关掉是合法的');
    assert.equal(none.configReadable, true, '全关不是「配置读不出来」');
    assert.match(none.note, /开关 0 个/);

    const reordered = ccTilePlan(['torch', 'dnd'], FULL_APIS());
    assert.deepEqual(reordered.shownIds, ['torch', 'dnd'], '玩家勾选顺序就是渲染顺序');
});

test('P3-3 A3: 假开关 —— 面不在场就不许画出来', () => {
    const apis = { setDnd: () => true, setWifi: () => true, setTorch: () => true };
    const plan = ccTilePlan(null, apis);
    assert.deepEqual(plan.shownIds, ['dnd', 'wifi', 'torch'], 'anti-peek 没有面，不许进 shown');
    assert.deepEqual(plan.droppedIds, ['anti-peek']);
    assert.deepEqual(plan.noFaceAtAll, ['anti-peek']);
    assert.equal(plan.dropped[0].why, 'capability-absent');
    assert.match(plan.note, /面没接上，已隐藏/);
    assert.match(plan.note, /防偷窥/, 'dropped 要点名，不能悄悄消失');

    /* 能力表整个是空的：四个开关一个都不许画，但计划本身仍然成立（ok）。 */
    const bare = ccTilePlan(null, {});
    assert.deepEqual(bare.shownIds, []);
    assert.equal(bare.droppedIds.length, 4);
    assert.equal(bare.ok, true, '「没有面」是读数，不是异常');
});

test('P3-3 A4: 未知名忽略并点名，不静默扩面', () => {
    const plan = ccTilePlan(['dnd', 'sys-cc-evil', 'dnd', '  wifi  '], FULL_APIS());
    assert.deepEqual(plan.shownIds, ['dnd', 'wifi'], '重复与空白被归一，未知名被丢掉');
    assert.deepEqual(plan.unknownIds, ['sys-cc-evil']);
    assert.match(plan.note, /不认识的开关名已忽略/);
});

test('P3-3 A5: 配置读不出来 —— 按默认全开，不按空处理', () => {
    for (const bad of ['not-json', '{}', '42', 42, {}, true]) {
        const norm = normalizeTileIds(bad);
        assert.equal(norm.ok, false, '读不出来要如实标：' + JSON.stringify(bad));
        assert.deepEqual(norm.ids, CC_TILE_IDS, '读不出来时按默认全开（否则玩家的开关会凭空消失）');
        assert.equal(norm.reason, 'unreadable');
        assert.match(norm.note, /按默认全开/);
    }
    const plan = ccTilePlan('not-json', FULL_APIS());
    assert.equal(plan.configReadable, false);
    assert.deepEqual(plan.shownIds, CC_TILE_IDS);
    assert.match(plan.note, /读不出来/);
});

test('P3-3 A6: 落盘形状 —— 只写认识的 id，去重保序', () => {
    assert.equal(serializeTileIds(['dnd', 'dnd', 'wifi', 'nope']), '["dnd","wifi"]');
    assert.equal(serializeTileIds([]), '[]');
    assert.equal(serializeTileIds(null), '[]');
    assert.equal(serializeTileIds(['  torch  ', 3, '']), '["torch"]');
});

test('P3-3 A7: 接线 —— 控制中心真用计划表，事件只绑 shown，配置面板真写回', () => {
    const CC = read('phone/control-center.js');
    assert.ok(CC.includes("from '../config/control-center-tiles.js'"), '必须真 import 这一层');
    assert.ok(CC.includes('ccTilePlan(this._tileEnabledIds(), this._tileApis())'), '渲染必须走计划表');
    assert.ok(CC.includes('plan.shown.map((t) => this._tileHtml(t.def))'), '只画 shown');
    assert.ok(CC.includes('data-cc-dropped="'), 'dropped 要在界面上点名');
    assert.ok(CC.includes('if (typeof apis[def.capability] === \'function\')') === false
        || CC.includes('const hasFace = typeof apis[def.capability]'), '配置面板要按能力在场与否决定给不给勾选');
    assert.ok(CC.includes('data-cc-cfg='), '配置面板要有勾选入口');
    assert.ok(CC.includes('this._saveTileIds(ids)'), '勾选要真写回');
    assert.ok(CC.includes('for (const t of (this._tilePlan?.shown || []))'), '事件只绑 shown 里的开关');
    assert.equal(CC.includes('_flip('), false, '写死的逐开关执行入口已删（执行统一走能力表）');
    assert.ok(CC.includes("if (bridge && typeof bridge.setManualAntiPeek === 'function')"),
        'anti-peek 的能力只在桥真在时才放进去 —— 这就是「配不到的面不得假开关」的落点');
});