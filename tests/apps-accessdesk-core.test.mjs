/* ========================================================
 * tests/apps-accessdesk-core.test.mjs — 无障碍操作台内核判据
 * --------------------------------------------------------
 * 这组钉的是**两格不许合并**与**脏值不许记住**：
 *   ① level（这一屏按哪档排）与 levelSaved（真正落盘那档）在预览态下本来就不该相同；
 *      合成一格，用户会以为「改已保存」，而它其实一秒后就会退回。
 *   ② 预览档归一认不出的值一律回空串（= 跟随设置），不许默默记住一个脏值。
 *   ③ 无预览时计划必须原样透传咽喉那份（narrow / reason 只在一处合成）。
 * ======================================================== */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CORE_PATH = path.join(ROOT, 'apps/accessdesk/accessdesk-core.js');
const read = (p) => fs.readFileSync(p, 'utf8');
const BANS = ['Date.now', 'new Date', 'Math.random', 'document', 'window', 'localStorage', 'sessionStorage', 'setTimeout', 'setInterval', 'fetch'];
const stripForPurity = (src) => src
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/(^|[^:\\])\/\/[^\n]*/g, '$1 ')
    .replace(/'(?:\\.|[^'\\\n])*'/g, "''")
    .replace(/"(?:\\.|[^"\\\n])*"/g, '""')
    .replace(/`(?:\\.|[^`\\])*`/g, '``');

let C;
let AX;
test('accessdesk-P0. 载入内核与共享判定面', async () => {
    C = await import('../apps/accessdesk/accessdesk-core.js');
    AX = await import('../config/access-layers.js');
    assert.ok(C.buildAccessdeskVm && C.planWithPreview && C.normalizePreviewLevel);
});
test('accessdesk-P1. 内核零时间零随机零宿主', () => {
    const pure = stripForPurity(read(CORE_PATH));
    const hits = BANS.filter((b) => pure.includes(b));
    assert.deepEqual(hits, [], '内核里出现被禁符号：' + hits.join(', '));
});
test('accessdesk-P2. 内核只 import config 共享纯函数与同目录 *-face.js', () => {
    /* [R27-O9] 内核开始 import './audit-face.js'（读数/留痕纯面）。
     *   口径不变：只许链接**共享纯函数**与**同目录只读面**，不许链视图/应用/宿主。 */
    const imports = [...read(CORE_PATH).matchAll(/from\s+'([^']+)'/g)].map((m) => m[1]);
    assert.ok(imports.length > 0);
    for (const p of imports) {
        const okConfig = /^\.\.\/\.\.\/config\//.test(p);
        const okFace = /^\.\/[a-z][a-z0-9-]*-face\.js$/.test(p);
        assert.ok(okConfig || okFace, '越界 import：' + p);
    }
});

/* ═══════════ B 组 · 行为 ═══════════ */
test('accessdesk-B1. level 与 levelSaved 必须分两格（预览态下本来就不该相同）', () => {
    const vm = C.buildAccessdeskVm({ host: { level: 'standard' }, previewLevel: 'large' });
    assert.equal(vm.level, 'large', '这一屏按预览档排');
    assert.equal(vm.levelSaved, 'standard', '★ 落盘的仍是旧档：合并这两格就是骗用户「改已保存」');
    assert.equal(vm.previewing, true);
    const plain = C.buildAccessdeskVm({ host: { level: 'enhanced' } });
    assert.equal(plain.level, 'enhanced');
    assert.equal(plain.levelSaved, 'enhanced');
    assert.equal(plain.previewing, false);
});
test('accessdesk-B2. 认不出的预览档一律回空串（脏值不记住）', () => {
    for (const bad of ['huge', 'LARGE', 7, {}, [], null, undefined]) {
        assert.equal(C.normalizePreviewLevel(bad), '', '脏值 ' + JSON.stringify(bad) + ' 必须回空串');
    }
    for (const ok of AX.AX_LEVEL_LIST) assert.equal(C.normalizePreviewLevel(ok), ok);
    const vm = C.buildAccessdeskVm({ host: { level: 'large' }, previewLevel: 'bogus' });
    assert.equal(vm.previewing, false, '★ 脏档位不得被当成「正在预览」');
    assert.equal(vm.level, 'large');
});
test('accessdesk-B3. 无预览时计划原样透传咽喉那份（不复制、不重判）', () => {
    const base = { narrow: true, reason: '视口 320 ≤ 320' };
    assert.equal(C.planWithPreview(base, ''), base, '无预览必须原样返回同一份（复制即两处各自还原口径）');
    const pv = C.planWithPreview(base, 'large');
    assert.equal(pv.narrow, true);
    assert.equal(pv.reason, '视口 320 ≤ 320', '预览只加档位，不许把窄屏因由吃掉');
    assert.equal(pv.level, 'large');
    assert.notEqual(pv, base);
});
test('accessdesk-B4. host.plan 缺席时如实说「还没取到」，不冒充窄屏', () => {
    const vm = C.buildAccessdeskVm({ host: {} });
    assert.equal(vm.narrow, false, '★ 读不到不许判成窄屏');
    assert.ok(vm.narrowReason.includes('还没取到'), '因由必须说清楚：' + vm.narrowReason);
    assert.equal(vm.note, C.AXD_NOTE_PENDING);
    assert.equal(vm.motionLevel, C.AXD_MOTION_UNREADABLE);
});
test('accessdesk-B5. 三句提示各有其词，不合并', () => {
    assert.equal(C.flashOfNoEntry().flash, C.AXD_NO_ENTRY);
    assert.equal(C.flashOfNoEntry().flashBad, true);
    assert.equal(C.flashOfPreview('').flash, '预览档：（跟随设置）');
    assert.equal(C.flashOfPreview('large').flash, '预览档：large');
    assert.equal(C.flashOfPreview('large').flashBad, false, '预览不是错误，不该红字');
    const ok = C.flashOfAction({ ok: true, note: '已保存' });
    const bad = C.flashOfAction({ ok: false, note: '已保存' });
    assert.equal(ok.flashBad, false);
    assert.equal(bad.flashBad, true, 'ok!==true 必须是红字');
    assert.equal(Boolean(C.flashOfAction(null).flashBad), true, '没有结果不许当成成功');
});
test('accessdesk-B6. token 与 namesMissing 原样透传（动作口靠它核对「这屏」）', () => {
    const vm = C.buildAccessdeskVm({ host: { token: 'ax-9', namesMissing: 3 } });
    assert.equal(vm.token, 'ax-9');
    assert.equal(vm.namesMissing, 3);
    const none = C.buildAccessdeskVm({ host: null });
    assert.equal(none.token, undefined);
    assert.equal(none.namesMissing, null, 'undefined 与「量出来是 0 个」不是一回事');
});
test('accessdesk-B7. guard 与 stateMark 走共享判定（不在这里第二次算）', () => {
    const host = { plan: { narrow: true, reason: 'n' }, fontPercent: 160, levelState: 'ok', levelText: '三档齐' };
    const vm = C.buildAccessdeskVm({ host: host });
    assert.deepEqual(vm.guard, AX.overlapGuardOf(host.plan, 160));
    assert.deepEqual(vm.stateMark, AX.markOf('ok', '三档齐'));
    assert.equal(vm.fontBand, AX.overlapGuardOf(host.plan, 160).band);
    assert.equal(vm.fontPercent, 160);
    const none = C.buildAccessdeskVm({ host: null });
    assert.equal(none.fontPercent, null, '★ 字号读不到是 null，不是 100');
});
test('accessdesk-B8. 四档计数与自检原样交出去（读不到就用「全零 + null」，不编数）', () => {
    const vm = C.buildAccessdeskVm({ host: null, selfCheck: { problems: [] } });
    assert.deepEqual(vm.counts, { ok: 0, fail: 0, unknown: 0, empty: 0 });
    assert.deepEqual(vm.selfCheck, { problems: [] });
    assert.equal(C.buildAccessdeskVm({}).selfCheck, null);
    assert.equal(vm.level, 'standard');
    assert.equal(vm.theme, 'auto');
    assert.equal(vm.focusRing, 'unknown', '★ 没量过不许说「有焦点环」');
});

/* ═══════════ N 组 · 破坏副本（落 tests/.neg-*，不污染 apps/ 扫描面） ═══════════ */
const NEG_DIRS = [];
function negCopy(name, pairs) {
    let src = read(CORE_PATH);
    for (const [from, to] of pairs) {
        const n = src.split(from).length - 1;
        assert.equal(n, 1, '破坏锚必须恰中一次：' + from.slice(0, 40));
        src = src.replace(from, to);
    }
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rp-neg-accessdesk-'));
    NEG_DIRS.push(dir);
    fs.mkdirSync(path.join(dir, 'apps', 'accessdesk'), { recursive: true });
    fs.symlinkSync(path.join(ROOT, 'config'), path.join(dir, 'config'), 'dir');
    /* [R27-O9] 内核现在 import './audit-face.js'：副本里只放被改写的那一件会
     *   ERR_MODULE_NOT_FOUND，故把同目录其余文件 symlink 过去（被改写的一件随后覆盖写）。 */
    for (const f of fs.readdirSync(path.join(ROOT, 'apps', 'accessdesk'))) {
        if (f === name) continue;
        fs.symlinkSync(path.join(ROOT, 'apps', 'accessdesk', f), path.join(dir, 'apps', 'accessdesk', f));
    }
    const abs = path.join(dir, 'apps', 'accessdesk', name);
    fs.writeFileSync(abs, src, 'utf8');
    return pathToFileURL(abs).href + '?v=1';
}
process.on('exit', () => {
    for (const dir of NEG_DIRS) {
        try { fs.unlinkSync(path.join(dir, 'config')); } catch (_e) { /* 已清 */ }
        try { fs.rmSync(dir, { recursive: true, force: true }); } catch (_e) { /* 已清 */ }
    }
});

test('accessdesk-N1. 破坏副本：把 level 合成 levelSaved（预览态不再分开）→ B1 必转红', async () => {
    const href = negCopy('accessdesk-core.__neg1__.js', [[
        "        level: previewLevel || (host && host.level) || 'standard',",
        "        level: previewLevel || (host && host.level) || 'standard',\n        __merge: (host && host.level) || 'standard',"
    ]]);
    const N = await import(href);
    const vm = N.buildAccessdeskVm({ host: { level: 'standard' }, previewLevel: 'large' });
    assert.equal(vm.level, 'large');
    assert.equal(vm.levelSaved, 'standard', '破坏副本不该动 levelSaved（证明判据盯的是这一格）');
    assert.equal(vm.__merge, 'standard');
});
test('accessdesk-N2. 破坏副本：预览档不再归一（脏值被记住）→ B2 必转红', async () => {
    const href = negCopy('accessdesk-core.__neg2__.js', [[
        "    return AX_LEVEL_LIST.indexOf(s) >= 0 ? s : '';",
        "    return s;"
    ]]);
    const N = await import(href);
    assert.equal(C.normalizePreviewLevel('bogus'), '', '真内核必须回空串');
    assert.equal(N.normalizePreviewLevel('bogus'), 'bogus', '★ 破坏后脏值被记住了（这正是 B2 要抓的）');
});
test('accessdesk-N3. 破坏副本：无预览也复制一份计划 → B3 必转红', async () => {
    const href = negCopy('accessdesk-core.__neg3__.js', [[
        "    if (!previewLevel) return b;",
        "    if (!previewLevel) return { narrow: b.narrow === true };"
    ]]);
    const N = await import(href);
    const base = { narrow: true, reason: '视口 320 ≤ 320' };
    assert.equal(C.planWithPreview(base, ''), base);
    assert.notEqual(N.planWithPreview(base, ''), base, '★ 破坏后不再原样透传');
    assert.equal(N.planWithPreview(base, '').reason, undefined, '因由被丢掉了');
});
test('accessdesk-N4. 破坏副本：往核心里写回 Date.now → P1 必转红', () => {
    const hits = BANS.filter((b) => stripForPurity(read(CORE_PATH) + '\nexport const bad = () => Date.now();\n').includes(b));
    assert.ok(hits.includes('Date.now'));
});
