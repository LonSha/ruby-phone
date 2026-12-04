/* ============================================================
 * tests/reach-map.test.mjs — 「门写了，但到不了」这一族的机械巡检
 * ------------------------------------------------------------
 * 【修的是什么】本仓一天里连撞三条同族缺陷：`check:design` 红了 10 天没人发现（不在任何例行任务里）、
 *   浏览器账本 `curVer === expires_at` 到不了（版本单调上升）、`upstream-face --upstream` 最强档没人跑过。
 *   三条的共同点不是判据写错，而是**没有任何例行任务会跑到它**。
 *   于是把「scripts/ 下 34 个脚本，仓库里谁提到它」做成可复算的总表（scripts/reach-map.mjs
 *   → tests/audit/script_reach_map.json），并要求每行都落到一格：被 npm script 跑到 / 被测试跑到 /
 *   被别的代码引用 / 只在文档里 / 显式豁免。落不到 = 孤儿，`--check` 退 1。
 *
 * 【本档钉什么】
 *   ① 表与现场一致：真跑 `node scripts/reach-map.mjs --check`（不是读 JSON 自证）。
 *   ② 每行形态可核：class 在五档之内、evidence 非空；ALLOWED 必须带 kind 与足够长的理由。
 *   ③ 豁免与表同源：ALLOW 的每一条都得真的出现在 rows 里且 class=ALLOWED（防「僵尸豁免」——
 *      脚本早删了、豁免还挂着，那张表就会越长越像倾倒场）。
 *   ④ 负控制·孤儿必红：喂一个没有任何证据的文件给 buildRows，必须落到 UNEXPLAINED。
 *   ⑤ 负控制·豁免生效：同一文件写进 ALLOW 后必须变成 ALLOWED（证明红不是因为「函数恒红」）。
 *   ⑥ 剥注释口径：注释里的文件名不算证据、字符串里的算（修前的病正是把备注读成「已覆盖」）。
 *   ⑦ 自指口径：脚本自己提到自己不算「被别人引用」（indexHits 的 selfDir 参数）。
 *   ⑧ 可达性：`npm run reach-map` 存在且带 --check，并串进 `npm run check` 链尾（静态门跑在浏览器门之前）。
 * ============================================================ */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { buildRows, summarize, stripComments, indexHits, CLASSES, ALLOW } from '../scripts/reach-map.mjs';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const rdJson = (rel) => JSON.parse(read(rel));
const MAP = 'tests/audit/script_reach_map.json';

test('RM1: 表与现场一致——真跑 --check 退出码 0', () => {
    const r = spawnSync(process.execPath, ['scripts/reach-map.mjs', '--check'], { cwd: ROOT, encoding: 'utf8' });
    assert.equal(r.status, 0, `--check 必须退出码 0，实际 ${r.status}\n${r.stdout}\n${r.stderr}`);
    assert.match(r.stdout, /\[OK\]/, '必须播报 [OK]（否则是空转/假绿）');
});

test('RM2: 每行形态可核——五档之内且有证据', () => {
    const map = rdJson(MAP);
    assert.equal(map.schema, 'script-reach-map@1', '表 schema 必须对');
    assert.equal(map.generated_by, 'scripts/reach-map.mjs', '表必须由生成器产出（不许手抄）');
    assert.ok(map.total >= 34, '表须覆盖 scripts/ 下全部脚本（实测 34 个）');
    const rows = map.rows;
    assert.equal(rows.length, map.total, 'total 必须等于 rows 条数');
    for (const r of rows) {
        assert.ok(CLASSES.includes(r.class), `${r.file} 的 class=${r.class} 不在五档内`);
        assert.notEqual(r.class, 'UNEXPLAINED', `${r.file} 是孤儿：要么接线，要么进 ALLOW 写清理由`);
        assert.ok(String(r.evidence).length > 0, `${r.file} 缺证据`);
        assert.match(r.file, /\.(mjs|js|cjs|py|sh)$/, `${r.file} 不像一个可执行脚本`);
    }
    const byClass = {};
    for (const r of rows) byClass[r.class] = (byClass[r.class] || 0) + 1;
    assert.deepEqual(byClass, map.by_class, 'by_class 必须与 rows 复算一致（手改统计会被这条发现）');
});

test('RM3: 豁免与表同源——ALLOW 每条都真的落在 ALLOWED 上（防僵尸豁免）', () => {
    const map = rdJson(MAP);
    const allowed = map.rows.filter((r) => r.class === 'ALLOWED');
    assert.equal(allowed.length, (map.allow || []).length, 'ALLOWED 行数必须等于豁免条数');
    for (const a of map.allow) {
        assert.ok(typeof a.file === 'string' && a.file.length > 3, '豁免条目必须点名文件');
        assert.ok(typeof a.kind === 'string' && a.kind.length > 4, `豁免必须分类（${a.file}）`);
        assert.ok(typeof a.why === 'string' && a.why.length > 60, `豁免必须写清理由（${a.file}）`);
        const row = map.rows.find((r) => r.file === a.file);
        assert.ok(row, `豁免里的 ${a.file} 在表里不存在 —— 僵尸豁免，请删掉这一条`);
        assert.equal(row.class, 'ALLOWED', `${a.file} 豁免了却不是 ALLOWED（实际 ${row.class}）`);
    }
    /* 与源码同源：表里的 allow 是生成器导出的同一份，不许有人只改 JSON 不改源码 */
    assert.deepEqual(map.allow.map((a) => a.file), ALLOW.map((a) => a.file), '表里的 allow 顺序/内容必须等于 scripts/reach-map.mjs 导出的 ALLOW');
});

test('RM4: 负控制·孤儿必红——没有任何证据的脚本必须落到 UNEXPLAINED', () => {
    const rows = buildRows(['ghost-script.mjs'], {});
    assert.equal(rows[0].class, 'UNEXPLAINED', '没证据的文件必须是 UNEXPLAINED');
    assert.equal(summarize(rows).unexplained, 1, '统计里必须记 1 个未解释');
});

test('RM5: 负控制·豁免生效——同一文件写进 ALLOW 后必须变成 ALLOWED', () => {
    const rows = buildRows(['ghost-script.mjs'], {
        allow: [{ file: 'ghost-script.mjs', kind: 'one_off_test', why: '这是一条测试用的豁免，理由是它只在负控制里存在。' }],
    });
    assert.equal(rows[0].class, 'ALLOWED', '写了豁免就必须是 ALLOWED（否则 ALLOW 是空转）');
    assert.match(String(rows[0].evidence), /one_off_test/, 'evidence 必须带 kind');
    assert.equal(summarize(rows).unexplained, 0, '豁免之后未解释数必须归零');
});

test('RM6: 剥注释口径——注释里的文件名不算证据、字符串里的算', () => {
    const src = "// 这里的 reach-map.mjs 只是备注\nconst hint = 'reach-map.mjs';\n";
    const stripped = stripComments(src);
    assert.ok(!stripped.includes('只是备注'), '注释必须被剥掉');
    assert.ok(stripped.includes('reach-map.mjs'), '字符串里的文件名必须保留（那是真的引用）');
    /* 反向：整段都在注释里时，剥完就不该再命中 */
    const onlyComment = stripComments('/* 由 reach-map.mjs 生成 */\nconst x = 1;\n');
    assert.ok(!onlyComment.includes('reach-map.mjs'), '纯注释里的文件名必须不残留');
});

test('RM7: 自指口径——脚本自己提到自己不算「被别人引用」', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'reach-self-'));
    fs.mkdirSync(path.join(dir, 'scripts'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'scripts', 'self.mjs'), "console.log('node scripts/self.mjs <in>');\n", 'utf8');
    fs.writeFileSync(path.join(dir, 'scripts', 'other.mjs'), "import './self.mjs';\n", 'utf8');
    const hit = indexHits(dir, ['scripts/self.mjs'], ['self.mjs'], { selfDir: 'scripts' });
    assert.ok(!hit.has('self.mjs'), '同名文件自身命中必须被跳过（否则孤儿把自己顶成「有人引用」）');
    const hit2 = indexHits(dir, ['scripts/other.mjs'], ['self.mjs'], { selfDir: 'scripts' });
    assert.equal(hit2.get('self.mjs'), 'scripts/other.mjs', '别的文件真引用时必须命中');
});

test('RM8: 可达性——npm run reach-map 存在、带 --check、并串进 check 链', () => {
    const pkg = rdJson('package.json');
    const s = pkg.scripts['reach-map'];
    assert.ok(s, 'package.json 必须有 reach-map');
    assert.match(s, /scripts\/reach-map\.mjs/, 'reach-map 必须指向 scripts/reach-map.mjs');
    assert.match(s, /--check/, 'reach-map 必须带 --check（只打印不判红等于没接线）');
    assert.match(String(pkg.scripts['check']), /npm run reach-map/, 'npm run check 链里必须串上 reach-map');
    /* 静态门必须跑在浏览器门之前：浏览器门在本沙箱起不来 chromium，排它后面等于这道门永远轮不到 */
    const chain = String(pkg.scripts['check']);
    assert.ok(chain.indexOf('npm run reach-map') < chain.indexOf('npm run browser'), 'reach-map 必须排在 browser 之前');
});