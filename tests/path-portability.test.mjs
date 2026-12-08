/* ============================================================
 * tests/path-portability.test.mjs —— 路径可移植门判据（P0~P4）
 * ------------------------------------------------------------
 * 【为什么有这套判据】
 *   用户真机安装报错：
 *     Extension Git tree contains invalid path ',JSON.stringify({…}));})'
 *   git 树里有一个 0 字节、文件名是一段 JS 片段的垃圾文件（`446f5e1` 误入）。
 *   29 道门全绿、扩展在用户机器上装不上 —— 本地全绿 ≠ 用户能装上。
 *
 * 【判据正反两面】
 *   正的一面：真仓 2903 个被跟踪路径 0 问题；探针扫到的文件数不得低于下限。
 *   反的一面（负控制，逐条打坏）：禁用字符 / 尾随点 / 尾随空格 / 保留设备名 /
 *     大小写冲突 / 超长 —— 每一条都必须**翻红**；另加两条进程级：
 *     真仓 rc=0，以及「把坏路径塞进临时 git 仓」后 rc=1（证明它不是空转）。
 *   ⚠️ 负控制全部用**合成路径**，绝不往真仓 git 索引里塞坏名 —— 那正是本次事故。
 * ============================================================ */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
    ILLEGAL_CHARS, RESERVED_RE, MIN_FILES, MAX_SEGMENT,
    checkPaths, readTrackedPaths,
} from '../scripts/path-portability-check.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const NONE = (r) => assert.equal(r.state, undefined, '不该判红：' + JSON.stringify(r.problems));
const codes = (problems) => problems.map((p) => p.code);

test('P1. 禁用字符：Windows 全禁的 7 个字符任何一个出现都翻红', () => {
    for (const ch of ILLEGAL_CHARS) {
        const problems = checkPaths(['apps/x/a' + ch + 'b.js']);
        assert.ok(problems.length >= 1, '字符 ' + JSON.stringify(ch) + ' 必须被抓');
        assert.ok(codes(problems).includes('P1'), '必须是 P1：' + JSON.stringify(problems));
    }
    /* 负控制：正常路径不许误红（否则上面 7 条是空转）。 */
    assert.deepEqual(checkPaths(['apps/settings/security-panel.js', 'config/storage.js']), []);
    /* 目录段里的禁用字符同样要抓 —— 只看末段的实现会漏掉一半。 */
    assert.ok(codes(checkPaths(['bad:dir/file.js'])).includes('P1'));
});

test('P2. 尾随点 / 尾随空格：Windows 会静默吞掉，必须抓', () => {
    assert.ok(codes(checkPaths(['apps/x/file.js.'])).includes('P2'));
    assert.ok(codes(checkPaths(['apps/x/file.js '])).includes('P2'));
    assert.ok(codes(checkPaths(['dir. /file.js'])).includes('P2'), '目录段也要查');
    /* 负控制：中间的点不是尾随点。 */
    assert.deepEqual(checkPaths(['apps/x/file.min.js']), []);
});

test('P3. 保留设备名：CON/PRN/AUX/NUL/COM1-9/LPT1-9，含带扩展名形', () => {
    for (const n of ['CON', 'con', 'PRN', 'AUX', 'NUL', 'COM1', 'LPT9']) {
        assert.ok(codes(checkPaths(['apps/x/' + n])).includes('P3'), n + ' 必须被抓');
        assert.ok(codes(checkPaths(['apps/x/' + n + '.js'])).includes('P3'), n + '.js 也必须被抓');
    }
    /* 负控制：像但不是保留名的不许误红（console / contoso / com10）。 */
    assert.deepEqual(checkPaths(['apps/x/console.js', 'apps/x/contoso.js', 'apps/x/com10.js']), []);
    assert.equal(RESERVED_RE.test('com10.js'), false);
});

test('P4. 大小写冲突 / 段长 / 全路径长', () => {
    const dup = checkPaths(['apps/X/File.js', 'apps/x/file.js']);
    assert.ok(codes(dup).includes('P4'), '只差大小写必须翻红');
    assert.ok(dup[0].msg.includes('只差大小写'));
    /* 负控制：同一路径重复出现（不是冲突）。 */
    assert.deepEqual(checkPaths(['apps/x/file.js', 'apps/x/file.js']), []);
    const longSeg = 'a'.repeat(MAX_SEGMENT) + '.js'; /* 段本身 258 字符 ⇒ 超长 */
    assert.ok(codes(checkPaths(['apps/x/' + longSeg])).includes('P4'));
    const edge = 'a'.repeat(MAX_SEGMENT - 3) + '.js'; /* 恰好 255 字符 */
    assert.equal(edge.length, MAX_SEGMENT);
    assert.deepEqual(checkPaths(['apps/x/' + edge]), [], '正好 255 不许红');
});

test('真仓读数：被跟踪路径 0 问题，且扫描面不低于下限（防空转）', () => {
    const read = readTrackedPaths(ROOT);
    assert.equal(read.ok, true, read.error);
    assert.ok(read.paths.length >= MIN_FILES, '只读到 ' + String(read.paths.length) + ' 个文件，探针可能失效');
    const problems = checkPaths(read.paths);
    assert.deepEqual(problems, [], '真仓存在不可移植路径：' + JSON.stringify(problems.slice(0, 5)));
});

test('进程级：真仓 rc=0（这条是「扩展能装上」的唯一机器读数）', () => {
    const r = spawnSync(process.execPath, ['scripts/path-portability-check.mjs'], { cwd: ROOT, encoding: 'utf8' });
    assert.equal(r.status, 0, 'rc=' + String(r.status) + ' ' + String(r.stdout) + String(r.stderr));
    assert.match(r.stdout, /全部可移植/);
});

test('进程级负控制：把坏路径真塞进临时 git 仓，门必须 rc=1（证明不是空转）', () => {
    /* 把坏路径真塞进临时 git 仓：先垫足合法文件让 P0 放行，才能证明 P1 真的会抓。
     *   （小仓会先被 P0 拒判 rc=2 —— 那样这条负控制就只证明了「空仓拒判」，等于空转。） */
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rp-path-'));
    try {
        const git = (args) => spawnSync('git', args, { cwd: dir, encoding: 'utf8' });
        assert.equal(git(['init', '-q']).status, 0, '临时仓初始化失败');
        git(['config', 'user.email', 't@t']);
        git(['config', 'user.name', 't']);
        git(['config', 'core.quotePath', 'false']);
        const sub = path.join(dir, 'd');
        fs.mkdirSync(sub);
        for (let i = 0; i < MIN_FILES + 20; i++) fs.writeFileSync(path.join(sub, 'f' + String(i) + '.js'), '');
        fs.writeFileSync(path.join(dir, 'BAD:NAME.js'), 'x');
        assert.equal(git(['add', '-A']).status, 0, '垫文件失败');
        const script = path.join(ROOT, 'scripts/path-portability-check.mjs');
        const r = spawnSync(process.execPath, [script, '--root', dir], { cwd: ROOT, encoding: 'utf8' });
        assert.equal(r.status, 1, '必须因坏路径翻红（rc=' + String(r.status) + '）：' + String(r.stderr).slice(0, 300));
        assert.match(r.stderr, /禁用字符/, '必须点名是禁用字符：' + String(r.stderr).slice(0, 300));
        assert.match(r.stderr, /BAD:NAME\.js/, '必须点名那条坏路径');
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
});
/* fail-closed：读不到 git 索引时 rc=2，不许把「读不到」当通过。
 *   用 `--root` 指向一个**不是** git 仓的目录（mkdtemp 出来就是），不靠 cwd。 */
test('fail-closed：读不到 git 索引时 rc=2，不许把「读不到」当通过', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rp-nogit-'));
    try {
        const script = path.join(ROOT, 'scripts/path-portability-check.mjs');
        const r = spawnSync(process.execPath, [script, '--root', dir], { cwd: ROOT, encoding: 'utf8' });
        assert.equal(r.status, 2, 'rc=' + String(r.status) + ' ' + String(r.stderr).slice(0, 200));
        assert.match(r.stderr, /fail-closed|下限/);
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

test('本门已被接进 check 链（门自己也要有人管）', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
    assert.ok(pkg.scripts['path-portability'], '缺 npm script');
    assert.ok(pkg.scripts.check.includes('npm run path-portability'), 'check 链里必须包含本门');
    /* 负控制：check 链里确实还有别的门（不是把整条链换成一句）。 */
    assert.ok(pkg.scripts.check.includes('npm run syntax'));
});