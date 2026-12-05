/* P3-13「悬浮入口可关」：玩家能关；关掉后不残留事件监听。
 *
 * 修前实测（真仓取证，不是推测）：
 *   · 「玩家能关」本来就是通的（设置页开关写 phone-floating-entry-enabled 后派发
 *     phone:floatingEntrySettingsChanged）；
 *   · 「关掉后不残留」不成立：
 *     ① 关掉走 sync() → unmountButtonOnly()，只摘按钮 + abort resize/可见性两个
 *        AbortController + 清轮询，**宠物节点与 PetController（拖拽/点击监听、video）仍在**；
 *     ② sync() 末尾无条件 ensurePet()，关掉之后宠物立刻被再造一次；
 *     ③ ensurePet() 里 document.addEventListener('visibilitychange', …) 是**裸监听**
 *        （无 signal、不进登记层），全仓没有任何回收路径。
 *
 * 本测试钉四件事：判据逐项具名 / 开着与关着不许同形 / 真仓关掉后读数确实干净 /
 * 三条接线（登记层摘监听、关掉不再造宠物、两条卸载路径共用同一出口）。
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

test('A1 判据：关着且五项都不在 ⇒ 达标（这是「收干净了」，不是「没读数」）', () => {
    const r = floatingEntryLifecycle({
        enabled: false, buttonPresent: false, petPresent: false,
        resizeBound: false, docVisBound: false, pollBound: false
    });
    assert.equal(r.ok, true);
    assert.deepEqual(r.residual, []);
    assert.equal(r.mounted, false);
    assert.ok(r.note.includes('已收干净'));
});

test('A2 判据：关着但东西还在 ⇒ 逐项具名（不许只说一句「有残留」）', () => {
    const r = floatingEntryLifecycle({
        enabled: false, buttonPresent: false, petPresent: true,
        resizeBound: false, docVisBound: true, pollBound: false
    });
    assert.equal(r.ok, false);
    assert.deepEqual(r.residual.map((x) => x.key), ['petPresent', 'docVisBound']);
    assert.deepEqual(r.residual.map((x) => x.label), ['桌面宠物节点', '页面可见性监听']);
    assert.ok(r.note.includes('桌面宠物节点'), '一行文案要点名：' + r.note);

    /* 五项全在：一个都不许漏（漏一项就是漏一处回收路径）。 */
    const all = floatingEntryLifecycle({
        enabled: false, buttonPresent: true, petPresent: true,
        resizeBound: true, docVisBound: true, pollBound: true
    });
    assert.equal(all.residual.length, FLOATING_RESIDUE_ITEMS.length);
});

test('A3 判据：开着 ≠ 关干净（按钮不在场是「没装上」，不是「关掉了」）', () => {
    const on = floatingEntryLifecycle({
        enabled: true, buttonPresent: true, petPresent: true,
        resizeBound: true, docVisBound: true, pollBound: true
    });
    assert.equal(on.ok, true);
    assert.equal(on.mounted, true);
    assert.deepEqual(on.residual, [], '开着时不该有「残留」这一说');

    const onButAbsent = floatingEntryLifecycle({
        enabled: true, buttonPresent: false, petPresent: false,
        resizeBound: false, docVisBound: false, pollBound: false
    });
    assert.equal(onButAbsent.mounted, false);
    assert.ok(onButAbsent.note.includes('这不是「关掉了」'), '两态必须分得开：' + onButAbsent.note);
});

test('A4 判据：没给的项进 missing，不得当成「已收干净」', () => {
    const r = floatingEntryLifecycle({ enabled: false, buttonPresent: false });
    assert.equal(r.ok, true, '已给的项都干净 ⇒ 仍然 ok');
    assert.ok(r.missing.includes('petPresent'));
    assert.ok(r.missing.length >= 4, '未给的项必须列出来：' + r.missing.join(','));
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
        /* 现场：宠物节点与按钮都还在（模拟「关掉前」）。 */
        mkNode('phone-pet-root');
        mkNode('phone-floating-entry-button');

        const storage = {
            get(key, dflt) { return key === PHONE_FLOATING_ENTRY_ENABLED_KEY ? false : dflt; }
        };
        const entry = new PhoneFloatingEntry({ storage });
        const report = entry.sync();
        assert.equal(report.enabled, false);
        assert.equal(report.ok, true, '关掉之后必须收干净：' + JSON.stringify(report.residual));
        assert.equal(report.residual.length, 0);
        assert.equal(nodes.has('phone-pet-root'), false, '宠物节点必须被摘掉（修前留着）');
        assert.equal(nodes.has('phone-floating-entry-button'), false, '按钮节点必须被摘掉');
        assert.ok(report.line.includes('悬浮入口'));
    } finally {
        if (prevDoc === undefined) delete globalThis.document;
        else globalThis.document = prevDoc;
    }
});

test('A6 接线：可见性监听走登记层（关得掉），文件里不再有裸 visibilitychange 监听', () => {
    const s = read('phone/floating-entry.js');
    assert.ok(/this\._rt\.addListener\(document, 'visibilitychange', this\._onDocVisibility, false, 'entry:docvis'\)/.test(s),
        'ensurePet 的可见性监听必须挂到 entry:docvis（否则无人能摘）');
    /* 「裸监听」= 既不进登记层、也没有 signal 的那种 —— 一旦挂上就谁也摘不掉。
     *   mount() 里那条 document.addEventListener('visibilitychange', …, { signal })
     *   是合规的（resizeController.abort() 就收得掉），所以判据只钉「有没有不带 signal 的」，
     *   不是「文件里出现过这个字符串」。 */
    const code = codeOf(s);
    const bare = [...code.matchAll(/document\.addEventListener\(\s*'visibilitychange'[^;]*;/g)]
        .map((m) => m[0])
        .filter((call) => !/signal/.test(call));
    assert.deepEqual(bare, [], '不许有不带 signal 的裸可见性监听（关掉后仍会回调）：' + bare.join(' | '));
    /* ensurePet 是**创建宠物**的地方，它那条必须走登记层（宠物可能在 mount 之外被造出来，
     *   那时 resizeController 还没建，signal 那条路压根不存在）。 */
    const petAt = s.indexOf('ensurePet() {');
    const petBody = s.slice(petAt, petAt + 2600);
    assert.equal(/document\.addEventListener\(\s*'visibilitychange'/.test(petBody), false,
        'ensurePet 里不许裸加可见性监听（修前正是这里留下的残留）');
    assert.ok(/this\._docVisBound = false;/.test(code), '卸载出口必须复位绑定标志（否则下次不再绑）');
});

test('A7 接线：关掉不再造宠物；两条卸载路径共用同一出口', () => {
    const s = read('phone/floating-entry.js');
    const at = s.indexOf('sync() {');
    assert.ok(at > 0, 'sync() 未找到');
    const body = s.slice(at, at + 400);
    assert.ok(/unmountButtonOnly\(\);/.test(body), '关掉必须走收干净的那个出口');
    assert.equal(/else this\.unmountButtonOnly\(\)/.test(body), false, '关掉分支必须就地 return（别再往下走）');
    assert.equal(/^\s*this\.ensurePet\(\);/m.test(body.split('return this.lifecycleReport();')[1] || ''),
        false, '关掉分支之后不许再 ensurePet()（修前正是这里把宠物造回去的）');

    const unmountAt = s.indexOf('unmount() {');
    const unmountBody = s.slice(unmountAt, unmountAt + 500);
    assert.ok(/this\.unmountButtonOnly\(\);/.test(unmountBody), 'unmount 必须委托同一出口（两份回收清单会漂）');
    assert.ok(/this\._rt\.dispose\(\);/.test(unmountBody), 'unmount 仍要注销域（实例销毁路径）');
    /* 域注销只许出现在 unmount：关掉时注销会被记成「上一次过早回收」。 */
    const code = codeOf(s);
    assert.equal((code.match(/this\._rt\.dispose\(\);/g) || []).length, 1, 'dispose 只许一处（unmount）');
});