/* P3-13「悬浮入口可关」：玩家能关；关掉后不残留事件监听。
 *
 * 修前实测（真仓取证，不是推测）：
 *   · 「玩家能关」本来就是通的（设置页开关写 phone-floating-entry-enabled 后派发
 *     phone:floatingEntrySettingsChanged）；
 *   · 「关掉后不残留」不成立：
 *     ① 关掉走 sync() → unmountButtonOnly()，只摘按钮 + abort resize/可见性两个
 *        AbortController + 清轮询，宠物节点与 PetController 仍在；
 *     ② sync() 末尾无条件 ensurePet()，关掉之后宠物立刻被再造一次；
 *     ③ ensurePet() 里 document.addEventListener('visibilitychange', …) 是裸监听
 *        （无 signal、不进登记层），全仓没有任何回收路径。
 *
 * [R28-O6 · 拆除桌面宠物] 宠物整体拆除后，判据面从五项收到三项（按钮 / resize 监听 /
 *   自愈轮询）：`petPresent` 与 `docVisBound` 都只为宠物而存在，没有宠物之后它们
 *   永远是 false —— 留一条恒假判据比删掉更坏（看起来在检查、实际什么都不检查）。
 *
 * 本测试钉四件事：判据逐项具名 / 开着与关着不许同形 / 真仓关掉后读数确实干净 /
 * 三条接线（登记层摘监听、关掉不再造东西、两条卸载路径共用同一出口）。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
    FLOATING_RESIDUE_ITEMS, floatingEntryLifecycle, floatingLifecycleLine
} from '../config/floating-entry-lifecycle.js';
import { PhoneFloatingEntry, PHONE_FLOATING_ENTRY_ENABLED_KEY } from '../phone/floating-entry.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
/** 去掉整行注释，只数真代码（免得「注释里写了」被当成「接上了」）。 */
const codeOf = (s) => s.split('\n').filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join('\n');

test('A1 判据：关着且三项都不在 ⇒ 达标（这是「收干净了」，不是「没读数」）', () => {
    const r = floatingEntryLifecycle({
        enabled: false, buttonPresent: false,
        resizeBound: false, pollBound: false
    });
    assert.equal(r.ok, true);
    assert.deepEqual(r.residual, []);
    assert.equal(r.mounted, false);
    assert.ok(r.note.includes('已收干净'));
});

test('A2 判据：关着但东西还在 ⇒ 逐项具名（不许只说一句「有残留」）', () => {
    const r = floatingEntryLifecycle({
        enabled: false, buttonPresent: false,
        resizeBound: true, pollBound: false
    });
    assert.equal(r.ok, false);
    assert.deepEqual(r.residual.map((x) => x.key), ['resizeBound']);
    assert.deepEqual(r.residual.map((x) => x.label), ['窗口 resize / scroll 监听']);
    assert.ok(r.note.includes('窗口 resize / scroll 监听'), '一行文案要点名：' + r.note);

    /* 三项全在：一个都不许漏（漏一项就是漏一处回收路径）。 */
    const all = floatingEntryLifecycle({
        enabled: false, buttonPresent: true,
        resizeBound: true, pollBound: true
    });
    assert.equal(all.residual.length, FLOATING_RESIDUE_ITEMS.length);
});

test('A3 判据：开着 ≠ 关干净（按钮不在场是「没装上」，不是「关掉了」）', () => {
    const on = floatingEntryLifecycle({
        enabled: true, buttonPresent: true,
        resizeBound: true, pollBound: true
    });
    assert.equal(on.ok, true);
    assert.equal(on.mounted, true);
    assert.deepEqual(on.residual, [], '开着时不该有「残留」这一说');

    const onButAbsent = floatingEntryLifecycle({
        enabled: true, buttonPresent: false,
        resizeBound: false, pollBound: false
    });
    assert.equal(onButAbsent.mounted, false);
    assert.ok(onButAbsent.note.includes('这不是「关掉了」'), '两态必须分得开：' + onButAbsent.note);
});

test('A4 判据：没给的项进 missing，不得当成「已收干净」', () => {
    const r = floatingEntryLifecycle({ enabled: false, buttonPresent: false });
    assert.equal(r.ok, true, '已给的项都干净 ⇒ 仍然 ok');
    assert.ok(r.missing.includes('resizeBound'));
    assert.ok(r.missing.length >= 2, '未给的项必须列出来：' + r.missing.join(','));
    assert.ok(r.note.includes('没给读数'), '文案要提醒：' + r.note);
    assert.ok(floatingLifecycleLine(r).includes('悬浮入口'));
});

test('A5 真机行为（假 DOM）：关掉后 sync() 的读数就是「收干净」', () => {
    /* 极简假 DOM：只需要 getElementById / remove / hidden 这几样，够走完关闭路径。 */
    const nodes = new Map();
    const mkNode = (id) => {
        const node = {
            id, childElementCount: 0, hidden: false,
            setAttribute() {},
            remove() { nodes.delete(id); }
        };
        nodes.set(id, node);
        return node;
    };
    const prevDoc = globalThis.document;
    globalThis.document = {
        hidden: false,
        getElementById: (id) => (nodes.has(id) ? nodes.get(id) : null),
        addEventListener() {},
        createElement: () => mkNode('created')
    };
    try {
        /* 现场：按钮还在（模拟「关掉前」）。宠物系统已拆除，不再造 phone-pet-root。 */
        mkNode('phone-floating-entry-button');

        const storage = {
            get(key, dflt) { return key === PHONE_FLOATING_ENTRY_ENABLED_KEY ? false : dflt; }
        };
        const entry = new PhoneFloatingEntry({ storage });
        const report = entry.sync();
        assert.equal(report.enabled, false);
        assert.equal(report.ok, true, '关掉之后必须收干净：' + JSON.stringify(report.residual));
        assert.equal(report.residual.length, 0);
        assert.equal(nodes.has('phone-floating-entry-button'), false, '按钮节点必须被摘掉');
        assert.ok(report.line.includes('悬浮入口'));
    } finally {
        if (prevDoc === undefined) delete globalThis.document;
        else globalThis.document = prevDoc;
    }
});

test('A6 接线：可见性监听走登记层（关得掉），宠物系统已彻底移除', () => {
    const s = read('phone/floating-entry.js');
    /* 「裸监听」= 既不进登记层、也没有 signal 的那种 —— 一旦挂上就谁也摘不掉。
     *   mount() 里那条 document.addEventListener('visibilitychange', …, { signal })
     *   是合规的（resizeController.abort() 就收得掉），所以判据只钉「有没有不带 signal 的」，
     *   不是「文件里出现过这个字符串」。 */
    const code = codeOf(s);
    const bare = [...code.matchAll(/document\.addEventListener\(\s*'visibilitychange'[^;]*;/g)]
        .map((m) => m[0])
        .filter((call) => !/signal/.test(call));
    assert.deepEqual(bare, [], '不许有不带 signal 的裸可见性监听（关掉后仍会回调）：' + bare.join(' | '));
    /* [R28-O6 · 拆除桌面宠物] 宠物整体拆除后，本文件不许再出现任何宠物标识 ——
     *   留着 ensurePet / PetController 说明「删了一半」，比不删更危险（半死的构造路径）。 */
    for (const token of ['PetController', 'ensurePet', 'pet-controller',
        'PHONE_PET_POSITION_KEY', 'phone-pet-root', '_docVisBound']) {
        assert.equal(code.includes(token), false, '宠物系统已拆除，代码面不许再有 ' + token);
    }
});

test('A7 接线：关掉分支就地收干净并返回读数；两条卸载路径共用同一出口', () => {
    const s = read('phone/floating-entry.js');
    const at = s.indexOf('sync() {');
    assert.ok(at > 0, 'sync() 未找到');
    const body = s.slice(at, at + 400);
    assert.ok(/unmountButtonOnly\(\);/.test(body), '关掉必须走收干净的那个出口');
    assert.equal(/else this\.unmountButtonOnly\(\)/.test(body), false, '关掉分支必须就地 return（别再往下走）');
    /* 关掉分支必须**就地返回读数**：修前这里是「收一半 → 继续往下 → 再造一次」，
     *   宠物系统拆除后「往下」不再造假东西，但纪律不变 —— 关掉不许继续执行挂载路径。 */
    assert.ok(/return this\.lifecycleReport\(\);/.test(body), '关掉分支必须就地返回读数');

    const unmountAt = s.indexOf('unmount() {');
    const unmountBody = s.slice(unmountAt, unmountAt + 500);
    assert.ok(/this\.unmountButtonOnly\(\);/.test(unmountBody), 'unmount 必须委托同一出口（两份回收清单会漂）');
    assert.ok(/this\._rt\.dispose\(\);/.test(unmountBody), 'unmount 仍要注销域（实例销毁路径）');
    /* 域注销只许出现在 unmount：关掉时注销会被记成「上一次过早回收」。 */
    const code = codeOf(s);
    assert.equal((code.match(/this\._rt\.dispose\(\);/g) || []).length, 1, 'dispose 只许一处（unmount）');
});