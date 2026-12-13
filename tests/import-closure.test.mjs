// tests/import-closure.test.mjs
// 【R29 根治】共享闭包推导器的自带判据。
//
//   为什么这个文件必须存在：tests/_import_closure.mjs 被 v281 / v300 / v3470 等负控制族共用。
//   它一坏，那些负控制不会变红 —— 会**变成假绿**（副本装下了不该装的东西，或者闭包塌成只剩入口）；
//   而假绿比红危险：红会有人看，假绿永远没人看。所以它自己必须有判据。
//
//   本文件里每一条都对应一个「真实错过一次」的形态：
//     T1 注释里的示例路径不得当成依赖（config/boot-timing.js 真有那么一段文档）
//     T2 字符串里的同形字样不得当成依赖（拼脚手架代码的模板串）
//     T3 真依赖必须**全部**收进来（掩码式写法会把路径一起掩掉，闭包塌成入口）
//     T4 ?v= 缓存后缀要去掉（本仓大量 import 带版本串）
//     T5 读不到的文件必须进 missing，不许静默跳过
//     T6 越过仓库根的路径不进闭包
//     T7 真仓库自证：v281 三根的闭包必须是 21 个文件且零 missing（数量钉死，防悄悄塌缩）
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { collectImportClosure } from './_import_closure.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** 造一棵临时小仓库，files 是「相对路径 -> 内容」。 */
function mkTree(files) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'clo-test-'));
    for (const [rel, body] of Object.entries(files)) {
        const abs = path.join(dir, rel);
        fs.mkdirSync(path.dirname(abs), { recursive: true });
        fs.writeFileSync(abs, body);
    }
    return dir;
}

test('T1 注释里的示例路径不得当成依赖', () => {
    const dir = mkTree({
        'a/entry.js': ["/* docs: import('./apps/x/y.js') */", "// import { z } from './line-comment.js';", 'export const a = 1;'].join(String.fromCharCode(10))
    });
    const c = collectImportClosure(dir, ['a/entry.js']);
    assert.deepEqual(c.files, ['a/entry.js'], '注释不是代码：闭包里只该有入口');
    assert.deepEqual(c.missing, [], '注释里的路径不该进 missing');
});

test('T2 字符串里的同形字样不得当成依赖', () => {
    const dir = mkTree({
        'a/entry.js': "const scaffold = 'import(\"./nope.js\")';\nexport const a = 1;\n"
    });
    const c = collectImportClosure(dir, ['a/entry.js']);
    assert.deepEqual(c.files, ['a/entry.js'], '字符串内容不是 import');
    assert.deepEqual(c.missing, [], '字符串里的路径不该进 missing');
});

test('T3 真依赖必须全部收进来（四种写法都要认）', () => {
    const dir = mkTree({
        'a/entry.js': [
            "import { r } from './from.js';",
            "export * from './export-from.js';",
            "import './side.js';",
            "const late = () => import('./dyn.js');"
        ].join('\n'),
        'a/from.js': 'export const r = 1;',
        'a/export-from.js': 'export const e = 1;',
        'a/side.js': 'export const s = 1;',
        'a/dyn.js': 'export const d = 1;'
    });
    const c = collectImportClosure(dir, ['a/entry.js']);
    assert.deepEqual(c.files, ['a/dyn.js', 'a/entry.js', 'a/export-from.js', 'a/from.js', 'a/side.js']);
    assert.deepEqual(c.missing, []);
});

test('T4 ?v= 缓存后缀要去掉，且不得当成缺件', () => {
    const dir = mkTree({
        'a/entry.js': "import { r } from './real.js?v=4.20.0';\n",
        'a/real.js': 'export const r = 1;'
    });
    const c = collectImportClosure(dir, ['a/entry.js']);
    assert.ok(c.files.includes('a/real.js'), '带 ?v= 的 import 必须解析到真文件：' + JSON.stringify(c.files));
    assert.deepEqual(c.missing, []);
});

test('T5 读不到的文件必须进 missing，不许静默跳过', () => {
    const dir = mkTree({
        'a/entry.js': "import { g } from './gone.js';\n"
    });
    const c = collectImportClosure(dir, ['a/entry.js']);
    assert.deepEqual(c.missing, ['a/gone.js'], '缺件必须显式暴露：静默跳过就会把「闭包算漏」伪装成「因缺文件而红」');
});

test('T6 越过仓库根的路径不进闭包', () => {
    const dir = mkTree({
        'a/entry.js': "import { o } from '../../outside.js';\n"
    });
    const c = collectImportClosure(dir, ['a/entry.js']);
    assert.deepEqual(c.files, ['a/entry.js'], '仓外文件不进闭包（装了也没用）');
    assert.deepEqual(c.missing, [], '仓外路径不该当成缺件');
});

test('T7 真仓库自证：v281 三根的闭包是 21 个文件、零 missing', () => {
    const c = collectImportClosure(ROOT, [
        'apps/memory/global-search-engine.js',
        'apps/search/search-app.js',
        'apps/search/search-view.js'
    ]);
    assert.deepEqual(c.missing, []);
    assert.equal(c.files.length, 21, 'v281 闭包应恰为 21 个文件（实测）；变了就得先看是新增依赖还是遍历器坏了');
    assert.ok(c.files.includes('apps/search/search-scope-face.js'), '第 6 次漏的那个文件必须永远在场');
    assert.ok(c.byTop.apps >= 5 && c.byTop.config >= 14, '按目录分组也要看得见：' + JSON.stringify(c.byTop));
});
