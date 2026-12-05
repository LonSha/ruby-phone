/* P3-18「外壳整体回归」：把上述面收成一份**可复算**的外壳验收表。
 *
 * 为什么要这份表：P3 十八项各自有判据与测试，但「外壳现在整体达标没有」没有一处
 * 能一次回答 —— 得顺着十几份测试自己拼结论，且拼出来的东西下次不可复算。
 * 现在的口径是：八张脸各一条**固定输入的探针**，读数只有 `ok` / `bad:<原因>`；
 * `scripts/shell-acceptance.mjs --check` 每次现算并与 tests/audit/shell_acceptance.json 对账。
 *
 * 本测试钉四件事：脸齐且点名真测试文件 / 探针可复算（两次逐字相同）/
 * 读数集合是闭集（没有灰档）/ 台账与现算一致且脚本真进了 check 链。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { SHELL_FACES, shellAcceptanceTable, shellAcceptanceLine } from '../config/shell-acceptance.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('A1 八张脸齐全，且每张都点名了真存在的测试文件（表是索引，不是证据）', () => {
    assert.equal(SHELL_FACES.length, 8);
    const faces = SHELL_FACES.map((f) => f.face);
    assert.deepEqual(faces, ['badge', 'pager', 'theme', 'font', 'back', 'boot', 'floating', 'batteryPerf'],
        'P3 的落地面要一张不漏');
    for (const f of SHELL_FACES) {
        assert.equal(typeof f.title === 'string' && f.title.length > 4, true, f.face + ' 缺标题');
        assert.equal(typeof f.probe === 'function', true, f.face + ' 缺探针');
        assert.ok(fs.existsSync(path.join(ROOT, f.evidence)), f.face + ' 点的测试文件不存在：' + f.evidence);
    }
});

test('A2 可复算：同一份代码连跑两次，读数逐字相同', () => {
    const a = shellAcceptanceTable();
    const b = shellAcceptanceTable();
    assert.deepEqual(a.rows, b.rows);
    assert.equal(JSON.stringify(a), JSON.stringify(b));
});

test('A3 现状：八张脸全部达标，且一行读数说得出来', () => {
    const t = shellAcceptanceTable();
    assert.equal(t.ok, true, '不达标的脸：' + t.bad.join('、'));
    assert.deepEqual(t.bad, []);
    assert.equal(t.rows.length, SHELL_FACES.length);
    assert.ok(shellAcceptanceLine(t).includes('8 张脸'));
    for (const r of t.rows) assert.equal(r.reading, 'ok', r.face + ' 读数是 ' + r.reading);
});

test('A4 读数集合是闭集：只有 ok / bad:<原因>，没有「跳过」「部分通过」这类灰档', () => {
    const t = shellAcceptanceTable();
    for (const r of t.rows) {
        const okShape = r.reading === 'ok' || r.reading.startsWith('bad:');
        assert.equal(okShape, true, '读数越界：' + r.reading);
    }
    assert.equal(shellAcceptanceLine(null), '外壳验收：无读数', '没表时也要如实说没读数');
});

test('A5 台账与现算一致：committed JSON 逐项对上（漂移即失败）', () => {
    const ledger = JSON.parse(read('tests/audit/shell_acceptance.json'));
    assert.ok(Array.isArray(ledger.rows));
    const t = shellAcceptanceTable();
    assert.deepEqual(ledger.rows, t.rows.map((r) => ({ face: r.face, reading: r.reading })));
    /* 台账不许带时间戳/版本号：那会让「可复算」变成「每次都不一样」。 */
    const raw = read('tests/audit/shell_acceptance.json');
    assert.equal(/"(at|time|timestamp|writtenAt)"/.test(raw), false, '台账不许含时间戳');
});

test('A6 脚本接线：进了 npm check 链，且有 --write / 漂移判红两条路', () => {
    const pkg = JSON.parse(read('package.json'));
    assert.ok(pkg.scripts['shell-acceptance'], '缺少 shell-acceptance 脚本入口');
    assert.ok(pkg.scripts.check.includes('npm run shell-acceptance'), '必须进 check 链（否则这张表没人复核）');
    const script = read('scripts/shell-acceptance.mjs');
    assert.ok(script.includes('--write'), '要能 --write 重写台账');
    assert.ok(/process\.exit\(1\)/.test(script), '漂移/掉红必须判红');
    assert.ok(script.includes('shell_acceptance.json'), '台账路径要在场（单一真源）');
});