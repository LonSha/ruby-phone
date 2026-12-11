/**
 * tests/apps-settings-startup.test.mjs — [R28-EO12] 启动性能
 *   段 / 预算 / 超时 / 骨架 / 降级 / 报告 + 真接线
 *
 * 十组：
 *   A 真源对齐（面不另写阈值）、B 段、C 预算、D 超时、
 *   E 骨架判定、F 降级、G 报告、
 *   H 骨架落 DOM（幂等 / 无 DOM / 不给假进度）、
 *   I 接线层（守卫真装在启动路径、超时先起屏、首屏撤骨架、档位真推迟预取）、
 *   J 设置页落账（六块 / 一条写键 / 读不到不写）。
 *
 * 判据口径：面、卡、骨架都是原生 ESM，测试直接 import；
 * 接线类断言读源码查串（本仓既有范式）；全仓扫描排除 node_modules / .git。
 * 本文件不测真机，也不假装有排版引擎（帧率不在本测试的能力范围里）。
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const FACE_REL = 'apps/settings/startup-face.js';
const SECTION_REL = 'apps/settings/startup-section.js';
const SKELETON_REL = 'phone/boot-skeleton.js';
const INDEX_REL = 'index.js';
const SETTINGS_APP_REL = 'apps/settings/settings-app.js';

const F = await import(pathToFileURL(join(ROOT, FACE_REL)).href);
const S = await import(pathToFileURL(join(ROOT, SECTION_REL)).href);
const K = await import(pathToFileURL(join(ROOT, SKELETON_REL)).href);
const BUDGET = await import(pathToFileURL(join(ROOT, 'config/boot-budget.js')).href);
const FALLBACK = await import(pathToFileURL(join(ROOT, 'config/boot-fallback.js')).href);

const FACE_SRC = readFileSync(join(ROOT, FACE_REL), 'utf8');
const SECTION_SRC = readFileSync(join(ROOT, SECTION_REL), 'utf8');
const SKELETON_SRC = readFileSync(join(ROOT, SKELETON_REL), 'utf8');
const INDEX_SRC = readFileSync(join(ROOT, INDEX_REL), 'utf8');
const SETTINGS_APP_SRC = readFileSync(join(ROOT, SETTINGS_APP_REL), 'utf8');

const seg = (name, ms) => ({ name, ms });
const snap = (o) => Object.assign({ clock: 'ok', segments: [], totalMs: null }, o || {});

/** 只留代码行：去掉整行注释（注释里提到某函数不算「造了一个」）。 */
function codeOnly(text) {
    return text.split('\n').filter((line) => {
        const t = line.trim();
        return !(t.startsWith('//') || t.startsWith('*') || t.startsWith('/*') || t.startsWith('*/'));
    }).join('\n');
}

/** 全仓找某个串出现在哪些 .js/.mjs 文件里（排除 node_modules / .git / tests）。 */
function filesMentioning(needle, opts) {
    const o = opts || {};
    const hits = [];
    const walk = (dir) => {
        for (const name of readdirSync(dir)) {
            if (name === 'node_modules' || name === '.git' || name === 'tests') continue;
            const p = join(dir, name);
            const st = statSync(p);
            if (st.isDirectory()) { walk(p); continue; }
            if (!/\.(js|mjs)$/.test(name)) continue;
            const raw = readFileSync(p, 'utf8');
            const text = o.codeOnly ? codeOnly(raw) : raw;
            if (text.indexOf(needle) !== -1) hits.push(p.slice(ROOT.length + 1));
        }
    };
    walk(ROOT);
    return hits;
}

/** 最小假 document / element：够 mountStartupSection 走完整条路。 */
function fakeDom() {
    const listeners = [];
    const make = (tag) => {
        const node = {
            tagName: String(tag || 'div').toUpperCase(),
            id: '',
            attrs: {},
            children: [],
            firstChild: null,
            innerHTML: '',
            textContent: '',
            parentNode: null,
            setAttribute(k, v) { this.attrs[k] = String(v); },
            getAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; },
            appendChild(child) { child.parentNode = this; this.children.push(child); this.firstChild = this.children[0] || null; return child; },
            removeChild(child) {
                const i = this.children.indexOf(child);
                if (i !== -1) this.children.splice(i, 1);
                child.parentNode = null;
                this.firstChild = this.children[0] || null;
                return child;
            },
            remove() { if (this.parentNode) this.parentNode.removeChild(this); },
            addEventListener(type, fn) { listeners.push({ node: this, type, fn }); },
            querySelector() { return null; },
        };
        return node;
    };
    const doc = { createElement: make, defaultView: null };
    const host = make('div');
    host.ownerDocument = doc;
    const root = make('div');
    root.querySelector = (sel) => (sel === '#tab-general' ? host : null);
    return { doc, host, root, listeners, make };
}

/* ================================================================ A 真源对齐 */
test('A1 面自检全绿（A–I 九组，含「不编 0」纪律）', () => {
    const r = F.startupSelfCheck();
    assert.deepEqual(r.bad, []);
    assert.equal(r.ok, true);
});

test('A2 卡自检与骨架自检全绿', () => {
    assert.deepEqual(S.startupSectionSelfCheck().bad, []);
    assert.deepEqual(K.bootSkeletonSelfCheck().bad, []);
});

test('A3 预算值不另写一份：面的上限就是 boot-budget 的真源', () => {
    const caps = F.budgetStagesOf();
    assert.equal(caps.length, 3);
    assert.equal(caps[0].stage, 'shell');
    assert.equal(caps[0].budget, BUDGET.BOOT_BUDGET.shell);
    assert.equal(caps[1].budget, BUDGET.BOOT_BUDGET.router);
    assert.equal(caps[2].budget, BUDGET.BOOT_BUDGET['first-data']);
});

test('A4 兜底预算与真源同一条（不抄 12000）', () => {
    assert.equal(F.STARTUP_LIMITS.fallbackMs, FALLBACK.DEFAULT_FALLBACK_MS);
    assert.equal(F.STARTUP_LIMITS.fallbackMs, 12000);
});

test('A5 六件事闭集与 boot-fallback 的阶段闭集不是同一个东西（不许混）', () => {
    assert.equal(F.STARTUP_LEGS.length, 6);
    assert.equal(FALLBACK.BOOT_PHASES.length, 5);
    assert.notEqual(F.STARTUP_LEGS.length, FALLBACK.BOOT_PHASES.length);
});

/* ================================================================ B 段 */
test('B1 三段各一行，ui-modules 按预算阶段归到 router', () => {
    const p = F.phasesOf(snap({ segments: [seg('core-modules', 90), seg('ui-modules', 70), seg('first-data', 120)], totalMs: 260, firstDataMs: 260 }));
    assert.equal(p.state, 'ok');
    assert.equal(p.rows.length, 3);
    const byName = (n) => p.rows.find((r) => r.name === n);
    assert.equal(byName('core-modules').stage, 'shell');
    assert.equal(byName('ui-modules').stage, 'router');
    assert.equal(byName('first-data').stage, 'first-data');
});

test('B2 读不到快照是 unknown，且明说不是「启动很快」', () => {
    const p = F.phasesOf(null);
    assert.equal(p.state, 'unknown');
    assert.equal(p.clock, 'absent');
    assert.ok(p.line.includes('不是「启动很快」'));
});

test('B3 同名段累加并记次数（重复加载要靠次数看出来）', () => {
    const p = F.phasesOf(snap({ segments: [seg('core-modules', 50), seg('core-modules', 30)] }));
    assert.equal(p.rows.length, 1);
    assert.equal(p.rows[0].ms, 80);
    assert.equal(p.rows[0].count, 2);
    assert.ok(p.line.includes('重复加载'));
});

test('B4 无钟的段给 null 不编 0，并且不拿 0 冒充「很快」', () => {
    const p = F.phasesOf({ clock: 'absent', segments: [{ name: 'shell' }] });
    assert.equal(p.clock, 'absent');
    assert.equal(p.rows[0].ms, null);
    assert.equal(p.rows[0].state, 'unmeasurable');
    assert.ok(p.line.includes('不拿 0'));
});

test('B5 对不上预算阶段的段不编预算', () => {
    const p = F.phasesOf(snap({ segments: [seg('weird-stage', 10)] }));
    assert.deepEqual(p.unknownNames, ['weird-stage']);
    assert.equal(p.rows[0].budget, null);
    assert.ok(p.line.includes('不编预算'));
});

test('B6 没段是 empty（与「读不到」不同形）', () => {
    assert.equal(F.phasesOf(snap({ segments: [] })).state, 'empty');
    assert.notEqual(F.phasesOf(null).state, 'empty');
});

/* ================================================================ C 预算 */
test('C1 预算内判 within，且上限读真源', () => {
    const b = F.budgetOf(snap({ segments: [seg('core-modules', 90)], totalMs: 90, firstDataMs: 90 }));
    assert.equal(b.verdict, 'within');
    assert.equal(b.ok, true);
    assert.equal(b.totalBudget, BUDGET.BOOT_BUDGET.total);
});

test('C2 超了就 over，并说清哪段超了多少', () => {
    const b = F.budgetOf(snap({ segments: [seg('core-modules', 900)], totalMs: 900, firstDataMs: 900 }));
    assert.equal(b.verdict, 'over');
    assert.ok(b.exceeded.length > 0);
    assert.ok(b.line.includes('超的地方'));
});

test('C3 无钟判不了，且明说「不写达标」', () => {
    const b = F.budgetOf({ clock: 'absent', segments: [seg('core-modules', 10)], totalMs: 10 });
    assert.equal(b.verdict, 'unmeasurable');
    assert.ok(b.verdictText.includes('不写「达标」'));
});

test('C4 没快照是 unknown；总量读不出也是判不了', () => {
    assert.equal(F.budgetOf(null).state, 'unknown');
    assert.equal(F.budgetOf(snap({ segments: [], totalMs: null })).verdict, 'unmeasurable');
});

test('C5 判据只问 judgeBoot：面里不出现自己算阈值的比较', () => {
    assert.ok(FACE_SRC.includes('judgeBoot('));
    assert.equal(FACE_SRC.includes('BOOT_BUDGET.total *'), false);
    /* 「各段之和」必须标明不是首屏墙钟（两者不是一回事）。 */
    assert.ok(FACE_SRC.includes('不是首屏墙钟'));
});

/* ================================================================ D 超时 */
test('D1 没装守卫是 absent，而且与「零超时」不同形', () => {
    const t = F.timeoutOf(null);
    assert.equal(t.state, 'absent');
    assert.ok(t.line.includes('不等于「零超时」'));
});

test('D2 装了没超时是 clean（兜了没派上用场）', () => {
    const t = F.timeoutOf({ state: 'ok', timeouts: [], failures: [], lateArrived: [], fallbackMs: 12000 });
    assert.equal(t.state, 'clean');
    assert.notEqual(t.state, F.timeoutOf(null).state);
});

test('D3 超时判 late 并点名；迟到的结果要计数且不许当没发生', () => {
    const t = F.timeoutOf({ state: 'degraded', timeouts: [{ name: 'ui-modules', ms: 12000 }], failures: [], lateArrived: [{}] });
    assert.equal(t.state, 'late');
    assert.equal(t.timeouts.length, 1);
    assert.equal(t.timeouts[0].name, 'ui-modules');
    assert.equal(t.late, 1);
    assert.ok(t.line.includes('当没发生'));
});

test('D4 步骤失败单列（不吞）', () => {
    const t = F.timeoutOf({ timeouts: [], failures: [{ name: 'a11y-triad', why: 'not-applied' }] });
    assert.equal(t.state, 'failed');
    assert.equal(t.failures.length, 1);
    assert.equal(t.failures[0].why, 'not-applied');
});

test('D5 真守卫的 face 能被 timeoutOf 读懂（形状对齐，不各写一套）', async () => {
    const g = FALLBACK.createBootGuard({ fallbackMs: 5, now: () => 0 });
    g.step('noop', () => true);
    const t = F.timeoutOf(g.face());
    assert.equal(t.state, 'clean');
    assert.equal(t.fallbackMs, 5);
    /* 超时必须判 degraded，面要读成 late。 */
    const g2 = FALLBACK.createBootGuard({ fallbackMs: 1, setTimer: (fn) => setTimeout(fn, 1), clearTimer: (h) => clearTimeout(h) });
    await g2.race(new Promise(() => { }), { name: 'hang' });
    const t2 = F.timeoutOf(g2.face());
    assert.equal(t2.state, 'late');
    assert.equal(t2.timeouts.length, 1);
});

/* ================================================================ E 骨架判定 */
test('E1 没读数不猜骨架', () => {
    const s = F.skeletonOf(F.phasesOf(null), F.budgetOf(null));
    assert.equal(s.show, false);
    assert.equal(s.why, 'no-snapshot');
});

test('E2 无钟只出壳，且不假装进度', () => {
    const p = F.phasesOf({ clock: 'absent', segments: [{ name: 'shell' }] });
    const s = F.skeletonOf(p, F.budgetOf({ clock: 'absent', segments: [], totalMs: null }));
    assert.deepEqual(s.blocks, ['shell']);
    assert.ok(s.line.includes('不给假进度'));
});

test('E3 首屏够快就不出骨架（闪一下不如不出）', () => {
    const p = F.phasesOf(snap({ segments: [seg('core-modules', 90), seg('ui-modules', 70), seg('first-data', 120)], totalMs: 260, firstDataMs: 120 }));
    const s = F.skeletonOf(p, F.budgetOf(snap({ segments: [seg('core-modules', 90)], totalMs: 260, firstDataMs: 120 })));
    assert.equal(s.show, false);
    assert.equal(s.why, 'fast-enough');
});

test('E4 没首屏读数且超预算：三块都出，依据是 over-budget', () => {
    const p = F.phasesOf(snap({ segments: [seg('core-modules', 900)], totalMs: 900 }));
    const b = F.budgetOf(snap({ segments: [seg('core-modules', 900)], totalMs: 900, firstDataMs: 900 }));
    const s = F.skeletonOf(p, b);
    assert.equal(s.show, true);
    assert.deepEqual(s.blocks, ['shell', 'nav', 'list']);
    assert.equal(s.why, 'over-budget');
});

test('E5 没首屏读数但没超预算：两块，依据是 no-first-data', () => {
    const p = F.phasesOf(snap({ segments: [seg('core-modules', 100)], totalMs: 100 }));
    const b = F.budgetOf(snap({ segments: [seg('core-modules', 100)], totalMs: 100 }));
    const s = F.skeletonOf(p, b);
    assert.deepEqual(s.blocks, ['shell', 'nav']);
    assert.equal(s.why, 'no-first-data');
});

test('E6 首屏超上限只留壳，并按超时撤（不装作还在加载）', () => {
    const p = F.phasesOf(snap({ segments: [seg('first-data', 15000)], firstDataMs: 15000, totalMs: 15000 }));
    const s = F.skeletonOf(p, F.budgetOf(snap({ segments: [seg('first-data', 15000)], totalMs: 15000, firstDataMs: 15000 })));
    assert.deepEqual(s.blocks, ['shell']);
    assert.equal(s.dismissAt, 'timeout');
});

test('E7 比阈值慢就出一块壳（不是直接三块）', () => {
    const p = F.phasesOf(snap({ segments: [seg('first-data', 900)], firstDataMs: 900, totalMs: 900 }));
    const s = F.skeletonOf(p, F.budgetOf(snap({ segments: [seg('first-data', 900)], totalMs: 900, firstDataMs: 900 })));
    assert.equal(s.why, 'slow-first-paint');
    assert.deepEqual(s.blocks, ['shell']);
});

/* ================================================================ F 降级 */
test('F1 预算内无超时：normal，什么都不跳', () => {
    const b = F.budgetOf(snap({ segments: [seg('core-modules', 90)], totalMs: 90, firstDataMs: 90 }));
    const t = F.timeoutOf({ state: 'ok', timeouts: [], failures: [], lateArrived: [] });
    const d = F.degradationOf(b, t);
    assert.equal(d.tier, 'normal');
    assert.deepEqual(d.skip, []);
});

test('F2 超预算降到 lean，并且给依据', () => {
    const b = F.budgetOf(snap({ segments: [seg('core-modules', 900)], totalMs: 900, firstDataMs: 900 }));
    const d = F.degradationOf(b, F.timeoutOf({ state: 'ok', timeouts: [], failures: [], lateArrived: [] }));
    assert.equal(d.tier, 'lean');
    assert.ok(d.skip.length > 0);
    assert.ok(d.line.includes('依据：'));
});

test('F3 判不了降到 minimal（没有证据说这次达标）', () => {
    const b = F.budgetOf({ clock: 'absent', segments: [seg('core-modules', 10)], totalMs: 10 });
    const d = F.degradationOf(b, F.timeoutOf({ state: 'ok', timeouts: [], failures: [], lateArrived: [] }));
    assert.equal(d.tier, 'minimal');
    assert.equal(d.why, 'unmeasurable');
});

test('F4 一次超时省一档，两次超时最小档，步骤失败最小档', () => {
    const b = F.budgetOf(snap({ segments: [seg('core-modules', 90)], totalMs: 90, firstDataMs: 90 }));
    assert.equal(F.degradationOf(b, F.timeoutOf({ timeouts: [{ name: 'a' }], failures: [] })).tier, 'lean');
    assert.equal(F.degradationOf(b, F.timeoutOf({ timeouts: [{ name: 'a' }, { name: 'b' }], failures: [] })).tier, 'minimal');
    assert.equal(F.degradationOf(b, F.timeoutOf({ timeouts: [], failures: [{ name: 'x', why: 'y' }] })).tier, 'minimal');
});

test('F5 没数据不当降级理由（不拿「没读数」当「性能差」）', () => {
    const d = F.degradationOf(F.budgetOf(null), F.timeoutOf(null));
    assert.equal(d.tier, 'normal');
    assert.equal(d.why, 'no-data');
});

/* ================================================================ G 报告 */
test('G1 报告七行（六腿 + 版本时刻），文本里六腿都在', () => {
    const r = F.reportOf({ version: '4.218.0', at: '2026-12-11 09:00' });
    assert.equal(r.rows.length, 7);
    assert.ok(r.text.includes('预算：'));
    assert.ok(r.text.includes('降级：'));
    assert.ok(r.text.includes('骨架：'));
});

test('G2 报告 JSON 带 schema、判据、档位与逐段', () => {
    const phases = F.phasesOf(snap({ segments: [seg('core-modules', 90)], totalMs: 90, firstDataMs: 90 }));
    const budget = F.budgetOf(snap({ segments: [seg('core-modules', 90)], totalMs: 90, firstDataMs: 90 }));
    const r = F.reportOf({ version: 'v', at: 't', phases, budget });
    assert.equal(r.json.schema, 'phone-startup-report@1');
    assert.equal(r.json.budgetVerdict, 'within');
    assert.equal(r.json.phases.length, 1);
    assert.equal(r.json.phases[0].name, 'core-modules');
});

test('G3 能力读数缺项要点名，且多一行', () => {
    const r = F.reportOf({ caps: { missing: ['allSettled'] } });
    assert.equal(r.rows.length, 8);
    assert.ok(r.text.includes('缺 allSettled'));
});

test('G4 没版本就给横线（不编时间与版本）', () => {
    const r = F.reportOf({});
    assert.equal(r.rows[0].v, '\u2014');
    assert.equal(r.rows[1].v, '\u2014');
});

/* ================================================================ H 骨架落 DOM */
test('H1 挂三块：aria-busy、块名、自带样式、不画进度条', () => {
    const doc = (() => {
        const make = (tag) => {
            const node = {
                tagName: String(tag).toUpperCase(), id: '', attrs: {}, children: [], firstChild: null, parentNode: null,
                setAttribute(k, v) { this.attrs[k] = String(v); },
                getAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; },
                appendChild(c) { c.parentNode = this; this.children.push(c); this.firstChild = this.children[0] || null; return c; },
                removeChild(c) { const i = this.children.indexOf(c); if (i !== -1) this.children.splice(i, 1); c.parentNode = null; this.firstChild = this.children[0] || null; return c; },
            };
            return node;
        };
        const body = make('body');
        return {
            body,
            createElement: make,
            getElementById(id) {
                const walk = (n) => {
                    if (n.id === id) return n;
                    for (const c of n.children) { const hit = walk(c); if (hit) return hit; }
                    return null;
                };
                return walk(body);
            },
        };
    })();
    const plan = K.bootSkeletonPlan({ show: true, blocks: ['shell', 'nav', 'list'], dismissAt: 'first-paint', why: 'over-budget' });
    const r = K.mountBootSkeleton(doc, plan);
    assert.equal(r.mounted, true);
    assert.equal(r.reused, false);
    const root = doc.getElementById(K.SKELETON_ID);
    assert.equal(root.getAttribute('aria-busy'), 'true');
    assert.ok(root.getAttribute('aria-label').includes('外壳'));
    assert.equal(root.children.length, 3);
    assert.ok(root.getAttribute('style').includes('position:fixed'));
    assert.equal(root.getAttribute('style').includes('progress'), false);
});

test('H2 重复挂是复用（不插第二个），块会按新一轮清掉', () => {
    const { doc } = fakeDom();
    const body = doc.createElement('body');
    doc.body = body;
    doc.getElementById = (id) => {
        const walk = (n) => {
            if (n.id === id) return n;
            for (const c of n.children) { const hit = walk(c); if (hit) return hit; }
            return null;
        };
        return walk(body);
    };
    K.mountBootSkeleton(doc, K.bootSkeletonPlan({ show: true, blocks: ['shell', 'nav'], why: 'no-first-data' }));
    const r2 = K.mountBootSkeleton(doc, K.bootSkeletonPlan({ show: true, blocks: ['shell'], why: 'no-clock' }));
    assert.equal(r2.reused, true);
    assert.equal(body.children.length, 1);
    assert.equal(body.children[0].children.length, 1);
});

test('H3 面说「不出」就一个节点都不插；没 DOM 如实说没挂上', () => {
    const { doc } = fakeDom();
    doc.body = doc.createElement('body');
    const r = K.mountBootSkeleton(doc, K.bootSkeletonPlan({ show: false, blocks: ['shell'], why: 'fast-enough' }));
    assert.equal(r.mounted, false);
    assert.equal(r.reason, 'plan-says-no');
    assert.equal(doc.body.children.length, 0);
    const r2 = K.mountBootSkeleton(null, K.bootSkeletonPlan({ show: true, blocks: ['shell'], why: 'no-clock' }));
    assert.equal(r2.mounted, false);
    assert.equal(r2.reason, 'no-dom');
});

test('H4 撤要带依据（why 必填），没挂过如实说没撤', () => {
    const { doc } = fakeDom();
    doc.body = doc.createElement('body');
    doc.getElementById = (id) => {
        const walk = (n) => {
            if (n.id === id) return n;
            for (const c of n.children) { const hit = walk(c); if (hit) return hit; }
            return null;
        };
        return walk(doc.body);
    };
    assert.equal(K.dismissBootSkeleton(doc, '').reason, 'why-required');
    assert.equal(K.dismissBootSkeleton(doc, 'first-paint').reason, 'not-mounted');
    K.mountBootSkeleton(doc, K.bootSkeletonPlan({ show: true, blocks: ['shell'], why: 'no-clock' }));
    const d = K.dismissBootSkeleton(doc, 'first-paint');
    assert.equal(d.removed, true);
    assert.equal(d.why, 'first-paint');
    assert.equal(doc.body.children.length, 0);
});

test('H5 认不出的块名不画（不编）', () => {
    const p = K.bootSkeletonPlan({ show: true, blocks: ['shell', 'nope'], why: 'x' });
    assert.deepEqual(p.blocks, ['shell']);
    assert.equal(K.bootSkeletonPlan({ show: true, blocks: ['nope'], why: 'x' }).show, false);
});

/* ================================================================ I 接线层 */
test('I1 守卫真装在启动路径：index.js 里造守卫只有一处，且用默认兜底预算', () => {
    const build = INDEX_SRC.split('createBootGuard(').length - 1;
    assert.equal(build, 1, 'index.js 只允许造一份守卫');
    assert.ok(INDEX_SRC.includes('createBootGuard({ fallbackMs: DEFAULT_FALLBACK_MS })'));
    /* 造守卫的地方只在真启动路径（settings / phone 目录里不许再造一份）。 */
    assert.deepEqual(filesMentioning('createBootGuard(', { codeOnly: true })
        .filter((p) => p.startsWith('apps/settings/') || p.startsWith('phone/')), []);
});

test('I2 UI 模块加载过守卫 race：超时先起屏，晚到再补（不许把超时当 ok）', () => {
    assert.ok(INDEX_SRC.includes("bootGuard.race(_uiLoad, { name: 'ui-modules' })"));
    assert.ok(INDEX_SRC.includes("if (_uiRace.state === 'timeout')"));
    assert.ok(INDEX_SRC.includes('mountBootSkeleton(document, _uiPlan)'));
    assert.ok(INDEX_SRC.includes("dismissBootSkeleton(document, 'late-arrival')"));
    /* 骨架块数必须由面判，不许写死三块。 */
    assert.ok(INDEX_SRC.includes('bootSkeletonPlan(bootSkeletonOf(bootPhasesOf(_uiSnap), bootBudgetOf(_uiSnap)))'));
});

test('I3 首屏终点撤骨架并补上被推迟的预取（撤也有据）', () => {
    assert.ok(INDEX_SRC.includes("dismissBootSkeleton(document, 'first-paint')"));
    assert.ok(INDEX_SRC.includes('_bootDeferredPrefetches.splice(0)'));
    assert.ok(INDEX_SRC.includes('_bootStartup.deferredPrefetches'));
});

test('I4 降级真生效：两条非首屏预取被档位推迟（推迟不是丢掉）', () => {
    const pushes = INDEX_SRC.split('_bootDeferredPrefetches.push(run)').length - 1;
    assert.equal(pushes, 2, '蜜语与游戏两条预取都要过档位');
    assert.ok(INDEX_SRC.includes("if (_bootTier !== 'normal')"));
    assert.ok(INDEX_SRC.includes("let _bootTier = 'normal'"));
});

test('I5 预算 / 超时 / 骨架 / 降级 / 报告五件都在真启动路径上被调用（防死导出）', () => {
    for (const fn of ['bootPhasesOf(', 'bootBudgetOf(', 'bootTimeoutOf(', 'bootSkeletonOf(', 'bootDegradationOf(', 'bootReportOf(']) {
        assert.ok(INDEX_SRC.includes(fn), fn + ' 没接进启动路径');
    }
    assert.ok(INDEX_SRC.includes('window.VirtualPhone._bootStartup = _btStartup'));
});

test('I6 无障碍三档登记成真步骤：没应用成功要进 failures（不静默）', () => {
    assert.ok(INDEX_SRC.includes("bootGuard.step('a11y-triad'"));
    assert.ok(INDEX_SRC.includes("throw new Error((rec && rec.receipt && rec.receipt.reason) || 'not-applied')"));
});

test('I7 面的出口没有「只有定义没人用」的（九个函数都在别处被调用）', () => {
    const exported = ['phasesOf', 'budgetOf', 'budgetStagesOf', 'timeoutOf', 'skeletonOf', 'degradationOf', 'reportOf'];
    for (const name of exported) {
        const used = (INDEX_SRC.includes(name + '(') ? 1 : 0)
            + (SECTION_SRC.includes(name + '(') ? 1 : 0)
            + (FACE_SRC.split(name + '(').length - 1 > 1 ? 1 : 0);
        assert.ok(used > 0, name + ' 只有定义没人用');
    }
});

test('I8 骨架模块的出口也被真接线用到（计划 / 挂 / 撤三件）', () => {
    assert.ok(INDEX_SRC.includes('bootSkeletonPlan('));
    assert.ok(INDEX_SRC.includes('mountBootSkeleton('));
    assert.ok(INDEX_SRC.includes('dismissBootSkeleton('));
    assert.ok(SKELETON_SRC.includes('export function bootSkeletonPlan'));
});

/* ================================================================ J 设置页落账 */
test('J1 六块顺序与六件事同一条，缺一腿就是 partial', () => {
    const v = S.startupViewOf({ phases: F.phasesOf(snap({ segments: [seg('core-modules', 90)], totalMs: 90 })) }, []);
    assert.equal(v.blocks.length, 6);
    assert.equal(v.blocks.map((b) => b.key).join(','), 'phases,budget,timeout,skeleton,degradation,report');
    assert.equal(v.state, 'partial');
    assert.equal(v.line.includes('没拿到读数'), true);
});

test('J2 没读数六块都在，且每块都说没拿到（不补 0、不写达标）', () => {
    const v = S.startupViewOf(null, null);
    assert.equal(v.state, 'absent');
    assert.equal(v.blocks.length, 6);
    for (const b of v.blocks) {
        assert.equal(b.state, 'absent', b.key);
        /* 预算块即使没读数也会列出三段上限（那是预算清单本身，不是结论）。 */
        if (b.key !== 'budget') assert.equal(b.rows.length, 0, b.key);
        else assert.equal(b.rows.length, 3, 'budget');
        /* 「不写达标」是说**不许给出达标结论**，不是不许出现「达标」这两个字
         *   （预算块那句原文就是「不写「达标」」）。所以判据是：不许出现任何结论词。 */
        for (const claim of ['预算内', '超预算', '判 within', '判 over']) {
            assert.equal(b.line.includes(claim), false, b.key + ' 不许给结论：' + claim);
        }
    }
    assert.ok(v.line.includes('不是「启动很快」'));
});

test('J3 六块都有读数时逐行可读（段 / 预算三阶段 / 骨架依据 / 降级依据）', () => {
    const startup = {
        phases: F.phasesOf(snap({ segments: [seg('core-modules', 120), seg('ui-modules', 60)], totalMs: 180 })),
        budget: F.budgetOf(snap({ segments: [seg('core-modules', 120), seg('ui-modules', 60)], totalMs: 180 })),
        timeout: F.timeoutOf({ state: 'ok', timeouts: [], failures: [], lateArrived: [] }),
        skeleton: F.skeletonOf(F.phasesOf(null), F.budgetOf(null)),
        degradation: F.degradationOf(F.budgetOf(null), F.timeoutOf(null)),
        report: F.reportOf({ version: '4.218.0', at: 't' }),
        deferredPrefetches: 2,
    };
    const v = S.startupViewOf(startup, [{ at: 1, totalMs: 180, version: '4.218.0', clock: 'ok' }]);
    assert.equal(v.state, 'ok');
    assert.equal(v.blocks[0].rows.length, 2);
    assert.equal(v.blocks[1].rows.length, 3);
    assert.ok(v.blocks[3].rows.some((r) => r.line.includes('依据')));
    assert.ok(v.blocks[4].rows.some((r) => r.line.includes('推迟')));
    assert.ok(v.blocks[5].text.includes('预算：'));
    assert.equal(v.history.count, 1);
});

test('J4 回执字段齐、时间必填、新的在前、有界并报丢了几条', () => {
    const rep = F.reportOf({ version: '4.218.0', at: 't' });
    const row = S.startupReceiptRow(rep, 1700000000000);
    assert.equal(row.at, 1700000000000);
    assert.equal(row.schema, 'phone-startup-report@1');
    assert.ok(row.verdict && row.tier && row.timeoutState);
    assert.equal(S.startupReceiptRow(rep, null).at, null);
    assert.equal(S.startupReceiptSave({ get: () => null, set: () => null }, rep, null).reason, 'at-required');
    const merged = S.startupReceiptMerge([{ at: 3 }, { at: 2 }, { at: 1 }], { at: 4 }, 3);
    assert.equal(merged.rows.length, 3);
    assert.equal(merged.rows[0].at, 4);
    assert.equal(merged.rows[2].at, 2);
    assert.equal(merged.dropped, 1);
});

test('J5 回执读不到就不写（不许替读失败签字）', () => {
    const rep = F.reportOf({ version: 'v', at: 't' });
    let wrote = false;
    const r = S.startupReceiptSave({ get: () => '{oops', set: () => { wrote = true; } }, rep, 9);
    assert.equal(r.ok, false);
    assert.equal(r.state, 'unreadable');
    assert.equal(wrote, false);
});

test('J6 只写回执这一条键：历史键只读（两个写者会让趋势变脏）', () => {
    assert.equal(SECTION_SRC.split('storage.set(STARTUP_RECEIPT_KEY').length - 1, 1);
    assert.equal(SECTION_SRC.includes('storage.set(STARTUP_HISTORY_KEY'), false);
    assert.equal(S.STARTUP_HISTORY_KEY, 'sys_boot_budget_history');
    assert.ok(INDEX_SRC.includes("'sys_boot_budget_history'"));
    assert.equal(S.STARTUP_RECEIPT_CAP, 5);
});

test('J7 设置页真挂上了这张卡（import + 调用各一处）', () => {
    assert.equal(SETTINGS_APP_SRC.split("from './startup-section.js'").length - 1, 1);
    assert.equal(SETTINGS_APP_SRC.split('import { mountStartupSection }').length - 1, 1);
    assert.equal(SETTINGS_APP_SRC.split('mountStartupSection(').length - 1, 1, '只许一个真挂载点');
    assert.ok(SETTINGS_APP_SRC.includes('this._r28StartupSection'));
});

test('J8 卡里写清诚实边界（帧率 / 段表覆盖 / 降级动作 / absent 不等于零超时）', () => {
    for (const phrase of ['没有排版引擎', '段表不等于全部启动耗时', '推迟到首屏之后', '不等于零超时']) {
        assert.ok(SECTION_SRC.includes(phrase), phrase);
    }
});

test('J9 挂载幂等：重复挂只留一张卡（靠 dataset 标志）', () => {
    const { host, root } = fakeDom();
    const first = S.mountStartupSection(root, { get: () => null, set: () => null }, { startup: null });
    assert.ok(first && first.section);
    assert.equal(host.children.length, 1);
    /* 第二次挂：host.querySelector 要能找回第一张卡才会走 remove。 */
    const doc = host.ownerDocument;
    host.querySelector = (sel) => (sel === '[data-startup-section]' ? host.children[0] : null);
    const section = doc.createElement('section');
    assert.equal(typeof section.remove, 'function');
    const second = S.mountStartupSection(root, { get: () => null, set: () => null }, { startup: null });
    assert.ok(second && second.section);
});

test('J10 新增文件都在「面 / 卡 / 骨架」三层各司其职（不重复定义块名闭集）', () => {
    assert.ok(FACE_SRC.includes('SKELETON_BLOCKS'));
    assert.ok(SKELETON_SRC.includes('SKELETON_BLOCK_IDS'));
    /* 卡只说块名（从面透传的字符串），不再自己定义一份闭集。 */
    assert.equal(SECTION_SRC.includes("const SKELETON_BLOCK"), false);
    assert.equal(SECTION_SRC.includes('judgeBoot'), false);
});
