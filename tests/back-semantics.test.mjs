/* P3-11「手势返回一致」：所有 App 同一套返回语义；不同步即红。
 *
 * 修前实测：本仓有两条返回触发路径，各说各话 ——
 *   · 物理返回键 / 浏览器返回 → config/back-guard.js 的 popstate → 先关浮层（LIFO）；
 *   · 右滑手势（PHONE_EVENTS.SWIPE_BACK）→ 只退视图，浮层完全不参与。
 * 开着浮层时右滑会把整层带走，按键却只关浮层：同一个「返回」动作两种行为。
 *
 * 本测试钉死这四件事：
 *   A1 一个决策器：closer → view → app，closers 优先于 view（先关浮层再退层）；
 *   A2 读不出/越界不猜：非数/负数不算「有东西可关」；viewDepth 读不出就落到最后一档；
 *   A3 不同步即红：自己玩 history 的 App 判 unsynced，哪怕它也写了 handleSwipeBack；
 *   A4 真仓扫描：apps/ 下没有任何 App 自己实现返回（第二套语义），逐 App 核过全同步；
 *   A5 back-guard 的 closeTopmost 真按 LIFO 关（手势路径靠它先关浮层）；
 *   A6 接线：外壳的手势路径先问决策器，关掉浮层就不再退视图。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { BACK_STEPS, decideBack, backSemanticsAudit } from '../config/back-semantics.js';
import { registerBackCloser, closerCount, closeTopmost, backGuardReport } from '../config/back-guard.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, '..');
const read = (rel) => readFileSync(path.join(ROOT, rel), 'utf8');

function walk(dir, out = []) {
    for (const name of readdirSync(dir)) {
        const full = path.join(dir, name);
        if (statSync(full).isDirectory()) walk(full, out);
        else if (name.endsWith('.js')) out.push(full);
    }
    return out;
}

/* back-guard 要一个够用的假 window：history + addEventListener 就够它内部跑通。 */
function mkWin() {
    const listeners = {};
    return {
        history: { pushState() { }, back() { } },
        addEventListener(type, fn) { (listeners[type] = listeners[type] || []).push(fn); },
        removeEventListener() { },
        _listeners: listeners
    };
}

test('A1 一个决策器：closer → view → app，浮层优先于视图', () => {
    assert.deepEqual([...BACK_STEPS], ['closer', 'view', 'app']);

    const withClosers = decideBack({ closers: 2, viewDepth: 3 });
    assert.equal(withClosers.step, 'closer', '有浮层就先关浮层，哪怕下面还有视图');
    assert.equal(withClosers.reason, 'closers-open');
    assert.ok(/先关最上面那一层/.test(withClosers.note));

    const viewOnly = decideBack({ closers: 0, viewDepth: 1 });
    assert.equal(viewOnly.step, 'view');
    assert.equal(viewOnly.reason, 'view-depth');

    const home = decideBack({ closers: 0, viewDepth: 0 });
    assert.equal(home.step, 'app', '最后一档回桌面，不取消返回');
    assert.equal(home.reason, 'at-home');
    assert.equal(home.writesNothing, true);
});

test('A2 读不出/越界不猜：负数与非数不算「有东西可关」', () => {
    assert.equal(decideBack({ closers: '-1', viewDepth: 2 }).step, 'view', '负数不是「有浮层」');
    assert.equal(decideBack({ closers: 'abc', viewDepth: 0 }).step, 'app');
    assert.equal(decideBack({}).step, 'app');
    assert.equal(decideBack(null).step, 'app');
    assert.equal(decideBack({ closers: '2' }).step, 'closer', '数字字符串按数字读（宿主数据常是字符串）');
});

test('A3 不同步即红：自己玩 history 的 App 判 unsynced', () => {
    const audit = backSemanticsAudit([
        { appId: 'album', swipeBack: true, ownHistory: false },
        { appId: 'rogue', swipeBack: true, ownHistory: true },
        { appId: 'plain' }
    ]);
    assert.equal(audit.absent, false);
    assert.equal(audit.total, 3);
    assert.equal(audit.ok, false, '有 App 另搞一套返回 ⇒ 整体判红');
    assert.deepEqual(audit.synced, ['album']);
    assert.deepEqual(audit.unsynced.map((x) => x.appId), ['rogue']);
    assert.deepEqual(audit.noBack, ['plain'], '本来就没有返回语义的 App 不算红');
    assert.ok(/不同步/.test(audit.note));

    const absent = backSemanticsAudit(null);
    assert.equal(absent.absent, true);
    assert.equal(absent.ok, false);
});

test('A4 真仓扫描：apps/ 下没有第二套返回语义', () => {
    const files = walk(path.join(ROOT, 'apps'));
    assert.ok(files.length > 50, '扫描面太小说明没扫到 App 目录');

    const ownHistoryOf = (src) => /history\.(back|pushState|go)\s*\(/.test(src)
        || /addEventListener\(\s*['"]popstate['"]/.test(src)
        || /onpopstate\s*=/.test(src);

    const offenders = [];
    const rows = [];
    for (const file of files) {
        const src = readFileSync(file, 'utf8');
        const rel = path.relative(ROOT, file);
        const ownHistory = ownHistoryOf(src);
        const swipeBack = /handleSwipeBack/.test(src);
        if (ownHistory) offenders.push(rel);
        rows.push({ appId: path.relative(path.join(ROOT, 'apps'), file), swipeBack, ownHistory });
    }

    assert.deepEqual(offenders, [], 'App 不许自己实现返回（那会是第二套语义）：' + offenders.join(', '));

    const audit = backSemanticsAudit(rows);
    assert.equal(audit.ok, true, '逐 App 核过必须全同步：' + audit.note);
    const withSwipeBack = rows.filter((r) => r.swipeBack).length;
    assert.ok(withSwipeBack >= 10, '声明了 handleSwipeBack 的 App 不该只剩几个（扫描口径要真扫到）');
    assert.equal(audit.synced.length, withSwipeBack, '有返回语义的 App 全部落在「同一套语义」这一档');
    assert.equal(audit.synced.length + audit.unsynced.length + audit.noBack.length, audit.total, '分区守恒');
});

test('A5 back-guard 的 closeTopmost 真按 LIFO 关', () => {
    const w = mkWin();
    const closed = [];
    const relA = registerBackCloser(() => { closed.push('a'); relA(); return true; }, { tag: 'a', win: w });
    const relB = registerBackCloser(() => { closed.push('b'); relB(); return true; }, { tag: 'b', win: w });

    assert.equal(closerCount(w), 2);
    assert.equal(closeTopmost(w), true);
    assert.deepEqual(closed, ['b'], '后开的先关');
    assert.equal(backGuardReport(w).lastClose, 'b');
    assert.equal(closerCount(w), 1);

    assert.equal(closeTopmost(w), true);
    assert.deepEqual(closed, ['b', 'a']);
    assert.equal(closerCount(w), 0);
    assert.equal(closeTopmost(w), false, '没有东西可关时必须如实返回 false（不许假装关了）');
});

test('A6 接线：外壳手势路径先问决策器，关掉浮层就不再退视图', () => {
    const shell = read('phone/phone-shell.js');
    assert.ok(/import \{ decideBack \} from '\.\.\/config\/back-semantics\.js'/.test(shell), '外壳必须 import 决策器');
    assert.ok(/import \{ installBackGuard, registerBackCloser, closerCount, closeTopmost \}/.test(shell),
        '外壳必须从 back-guard 取 closerCount / closeTopmost');

    const at = shell.indexOf('_dispatchSwipeBackWithFallback(target) {');
    assert.ok(at > 0, '手势返回入口方法未找到');
    const body = shell.slice(at, at + 1200);
    assert.ok(/decideBack\(\{/.test(body), '手势路径必须问决策器');
    assert.ok(/closers: closerCount\(\)/.test(body), '必须把真实浮层数喂给决策器');
    assert.ok(/viewDepth: Array\.isArray\(this\.viewHistory\)/.test(body), '必须把真实视图层数喂给决策器');
    assert.ok(/decision\.step === 'closer' && closeTopmost\(\)\) return;/.test(body),
        'closer 档必须先关浮层并就地返回（一次返回只做一件事）');
    assert.ok(!/右滑手势（SWIPE_BACK，即 'phone:swipeBack'）只退视图、不关浮层/.test(shell),
        '过时的「只退视图」说法必须删掉（注释与行为不许两份口径）');
});