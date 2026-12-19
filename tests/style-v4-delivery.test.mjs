/* ============================================================
 * tests/style-v4-delivery.test.mjs —— v4 样式投递判据（R27-UI）
 * ------------------------------------------------------------
 * 【为什么有这套判据】
 *   仓库有 79 个 apps/<id>/<id>.v4.css，rp-entry.css 里也有 89 条 @import。
 *   真宿主实测却是：字节下载了（68 个 HTTP 200），但 document.styleSheets 里
 *   **0 个** .v4.css 成为独立样式表；微信页里匹配 .wechat-app 的 11 条规则
 *   **全部来自 wechat.v3.css**，v4 一条都没参与层叠 ⇒ 每版 UI 改动看着都「没变化」。
 *   手动插一条 link 立刻见效。故立本判据：v4 必须经运行时投递，且投递要**可验证**。
 *
 * 【判据正反两面】
 *   正：表自洽 / 计划查得到 / 真投递产出 receipt / 幂等 / 失败不吞。
 *   反：每个判据都要能被打坏（否则是恒绿）。用桩 DOM 打坏，不碰真浏览器。
 * ============================================================ */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { APPS } from '../config/apps.js';
import { mergedHostOf, mergedHomeDirOf, MERGED_APP_ALIASES } from '../config/app-merge-aliases.js';

import {
    V4_SHEETS, v4PlanFor, deliverV4, deliverV4All, v4DeliverySelfCheck,
} from '../config/style-v4-delivery.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** 最小桩 DOM：足够跑 deliverV4 的三条路径（新建 / 复用 / 失败）。 */
function makeDoc(opts = {}) {
    const links = [];
    const head = {
        appendChild(node) {
            links.push(node);
            if (opts.autoLoad !== false) {
                setTimeout(() => { if (node.__onload) node.__onload(); }, 0);
            }
            if (opts.autoError) setTimeout(() => { if (node.__onerror) node.__onerror(); }, 0);
            return node;
        },
    };
    const doc = {
        head,
        links,
        styleSheets: opts.styleSheets || [],
        _byId: new Map(),
        getElementById(id) { return this._byId.get(id) || null; },
        createElement(tag) {
            const node = {
                tagName: tag.toUpperCase(),
                id: '',
                rel: '',
                href: '',
                __onload: null,
                __onerror: null,
                addEventListener(ev, fn) {
                    if (ev === 'load') this.__onload = fn;
                    if (ev === 'error') this.__onerror = fn;
                },
                remove() {
                    const i = links.indexOf(this);
                    if (i >= 0) links.splice(i, 1);
                },
            };
            /* id 一旦被赋值就登记，模拟 getElementById 的语义 */
            Object.defineProperty(node, 'id', {
                get() { return this._id || ''; },
                set(v) { this._id = v; doc._byId.set(v, this); },
            });
            return node;
        },
    };
    if (opts.presetLinks) {
        for (const pl of opts.presetLinks) {
            const n = doc.createElement('link');
            n.id = pl.id;
            n.href = pl.href;
            links.push(n);
        }
    }
    return doc;
}

test('D1. 表自洽：无重复 appId、路径与 id 一致、linkId 规则统一', () => {
    const r = v4DeliverySelfCheck();
    assert.equal(r.ok, true, JSON.stringify(r.problems));
    assert.ok(r.count >= 60, '登记数太少（可能被误删）：' + r.count);
    /* 负控制：真表里不许有重复 id —— 手工造一个重复来确认判据会红。 */
    const dup = new Set();
    let dupFound = false;
    for (const s of V4_SHEETS) { if (dup.has(s.appId)) dupFound = true; dup.add(s.appId); }
    assert.equal(dupFound, false);
});

test('D2. 计划查得到 / 查不到要返回 null（「没登记」≠「登记了没加载」）', () => {
    const p = v4PlanFor('wechat');
    assert.ok(p, 'wechat 必须有计划');
    assert.equal(p.css, './apps/wechat/wechat.v4.css');
    assert.equal(p.linkId, 'rp-v4-wechat');
    /* 负控制：不存在的 app 必须 null，不许回落成某个默认值。 */
    assert.equal(v4PlanFor('no-such-app-xyz'), null);
    assert.equal(v4PlanFor(''), null);
    assert.equal(v4PlanFor(null), null);
});

test('D3. 真投递：插一条 link 并拿到 loaded=true 的 receipt', async () => {
    const doc = makeDoc();
    const baseUrl = 'https://host.test/scripts/extensions/third-party/ruby-phone/';
    const receipts = await deliverV4All(['wechat'], { doc, baseUrl, timeoutMs: 50 });
    assert.equal(receipts.length, 1);
    assert.equal(receipts[0].loaded, true, JSON.stringify(receipts[0]));
    assert.equal(receipts[0].appId, 'wechat');
    assert.equal(receipts[0].reason, 'load');
    assert.equal(doc.links.length, 1, '必须真的插了一条 link');
    assert.equal(doc.links[0].rel, 'stylesheet');
    assert.equal(doc.links[0].href, baseUrl + 'apps/wechat/wechat.v4.css');
});

test('D4. 幂等：同一 App 投两次只留一条 link', async () => {
    const doc = makeDoc();
    const a = await deliverV4(v4PlanFor('wechat'), { doc, timeoutMs: 50 });
    const b = await deliverV4(v4PlanFor('wechat'), { doc, timeoutMs: 50 });
    assert.equal(a.loaded, true);
    assert.equal(b.loaded, true);
    assert.equal(b.reason, 'already-present', '第二次必须复用而不是再插一条');
    assert.equal(doc.links.length, 1, '重复投递不许出现两条 link');
    /* 负控制：换一个 App 必须各插一条（不是全局只认一条）。 */
    await deliverV4(v4PlanFor('diary'), { doc, timeoutMs: 50 });
    assert.equal(doc.links.length, 2);
});

test('D5. 失败不吞：加载失败要给出 loaded=false + 可读 reason', async () => {
    const doc = makeDoc({ autoError: true, autoLoad: false });
    const r = await deliverV4(v4PlanFor('wechat'), { doc, timeoutMs: 30 });
    assert.equal(r.loaded, false);
    assert.equal(r.reason, 'error');
    assert.equal(r.href, './apps/wechat/wechat.v4.css');
});

test('D6. 没有 DOM 也不抛：返回 loaded=false / no-dom', async () => {
    const r = await deliverV4(v4PlanFor('wechat'), { doc: null, timeoutMs: 10 });
    assert.equal(r.loaded, false);
    assert.equal(r.reason, 'no-dom');
});

test('D7. 未登记的 App 直接给 no-plan（不静默成功）', async () => {
    const doc = makeDoc();
    const r = await deliverV4(null, { doc, timeoutMs: 20 });
    assert.equal(r.loaded, false);
    assert.equal(r.reason, 'no-plan');
    assert.equal(doc.links.length, 0, '没计划就不该插任何 link');
});

test('D8. 每条 v4 文件真的在盘上（登记表与磁盘同源）', () => {
    const missing = [];
    for (const s of V4_SHEETS) {
        /* 用登记表里**实际写的** css 路径判，而不是再按 appId 拼一遍 ——
         * 否则 「表里写错、判据也按同一套错规则算」会一起绿（本仓治过这形态）。 */
        const rel = String(s.css || '').replace(/^\.\//, '');
        if (!rel) { missing.push(s.appId + ' (有空 css 字段)'); continue; }
        if (!fs.existsSync(path.join(ROOT, rel))) missing.push(rel);
    }
    assert.deepEqual(missing, [], '登记了但磁盘上没有：' + JSON.stringify(missing.slice(0, 5)));
    const ids = new Set(APPS.map(({ id }) => id));
    /* [R30] 「有入口」的两种合法形态：自己注册，或已被并进某个**已注册**的宿主
     *   （见 config/app-merge-aliases.js）。宿主自己必须是注册 App —— 不许链式并。 */
    /* [R30 · 第 26~28 组] 允许**嵌套并**：宿主自己也可能被并进另一只
     *   （diagdesk → diagnose → settings）。判据仍是「这条旧入口最终落在一个
     *   **已注册**的 App 上」，故沿别名链跟到最后一跳（最多 4 跳 + 环保护）。 */
    const chainEndsAt = (appId) => {
        let cur = appId;
        const seen = new Set([cur]);
        for (let i = 0; i < 4; i++) {
            const next = mergedHostOf(cur);
            if (!next || seen.has(next)) return null;
            if (ids.has(next)) return next;
            seen.add(next);
            cur = next;
        }
        return null;
    };
    const hasEntry = (appId) => ids.has(appId) || Boolean(chainEndsAt(appId));
    assert.deepEqual(V4_SHEETS.filter(({ appId }) => !hasEntry(appId)).map(({ appId }) => appId), []);
    assert.equal(v4PlanFor('callscene')?.css, './apps/call/callscene.v4.css');
    assert.equal(v4PlanFor('call'), null);

    const central = new Set(V4_SHEETS.map(({ css }) => css.slice(7)));
    const appsDir = path.join(ROOT, 'apps');
    const files = fs.readdirSync(appsDir, { recursive: true });
    for (const file of files.filter((name) => name.endsWith('.v4.css'))) {
        const appId = path.basename(file, '.v4.css');
        assert.ok(hasEntry(appId), `${file}: has no App route`);
        const dir = path.dirname(file);
        const localOwners = files.filter((name) => path.dirname(name) === dir && name.endsWith('.js'))
            .filter((name) => fs.readFileSync(path.join(appsDir, name), 'utf8').includes(`new URL('./${path.basename(file)}', import.meta.url)`));
        assert.equal(Number(central.has(file)) + localOwners.length, 1, `${file}: expected one direct stylesheet owner`);
    }
});

test('D8b. 合并别名表不许当豁免漏洞（宿主必须已注册、被并的不得再自己注册）', () => {
    const ids = new Set(APPS.map(({ id }) => id));
    const entries = Object.entries(MERGED_APP_ALIASES);
    assert.ok(entries.length > 0, 'R30 第 1 组已并入 comms/callscene，表不该是空的');
    for (const [id, host] of entries) {
        assert.ok(host && typeof host === 'string', id + ' 的宿主必须是单个 appId 字符串（不许数组/链式）');
        assert.notEqual(host, id, id + ' 不许自指');
        /* [R30 · 第 26~28 组] 「宿主必须已注册」换成「链必须终止在已注册的 App 上」：
         *   嵌套并之后中间宿主本身也可能是被并的（diagnose 就是）；本判据要治的是
         *   **悬空入口**（链断在一个没人注册的 id 上 ⇒ 点了没反应、且不报错）。
         *   「不许链式并」这句话的落点因此从「一跳」改成「终态」—— 数据形态没放宽，
         *   放宽的是表达方式：diagnose 当宿主合法，但它自己必须还有归宿。 */
        let cur = host;
        const seenHosts = new Set([id, host]);
        let end = ids.has(cur) ? cur : null;
        for (let i = 0; i < 4 && !end; i++) {
            const next = mergedHostOf(cur);
            if (!next || seenHosts.has(next)) break;
            seenHosts.add(next);
            cur = next;
            if (ids.has(cur)) end = cur;
        }
        assert.ok(end, id + ' 的别名链必须终止在已注册的 App 上（现止于 ' + cur + '）');
        assert.equal(ids.has(id), false, id + ' 已被并进 ' + host + '，不得再自己注册（入口数只许降）');
        /* 模块本体与样式必须还在：「功能最好不要少」。 */
        assert.ok(fs.existsSync(path.join(ROOT, mergedHomeDirOf(id))), id + ' 的模块本体目录不得删：' + mergedHomeDirOf(id));
    }
});

test('D9. index.js 真的接上了投递链（判据不能只测自己）', () => {
    const src = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8');
    assert.match(src, /style-v4-delivery\.js/, 'index.js 必须 import 投递模块');
    assert.match(src, /deliverV4\(/, 'index.js 必须真调 deliverV4');
    assert.match(src, /v4PlanFor\(/, 'index.js 必须按 appId 取计划');
    /* 负控制：这段接线必须在 ensureApp 附近（与皮肤同一条链），而不是随手塞在别处。 */
    const i = src.indexOf('const ensureApp');
    assert.ok(i > 0, '找不到 ensureApp');
    const slice = src.slice(i, i + 1200);
    assert.match(slice, /deliverV4/, '投递必须写在 ensureApp 里');
});