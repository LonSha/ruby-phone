/**
 * tools/capture-settings-sections.mjs — [R27-O17] 分区渲染基线快照（人签字动作）
 *
 * 用法：
 *   node tools/capture-settings-sections.mjs            # 只打印读数，不写盘
 *   node tools/capture-settings-sections.mjs --write    # 重写 tests/audit/settings_sections_baseline.json
 *
 * 为什么是「人签字动作」而不是自动重绑：这份台账是**改前**的字节证据。自动重绑等于
 *   「把改动后的输出写成基线」，那正是要防的事（基线成了随改随更的镜子）。
 *   只在**明确知道输出应当变化**（如产品文案改动）时才手工跑 --write，并在 reasons 里写清缘由。
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { renderSections, SECTIONS } from '../tests/_settings_sections_probe.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const LEDGER = path.join(ROOT, 'tests', 'audit', 'settings_sections_baseline.json');
const md5 = (s) => crypto.createHash('md5').update(s, 'utf8').digest('hex');

const html = await renderSections(ROOT);
const rows = {};
for (const [label] of SECTIONS) {
    const s = html[label];
    rows[label] = s === null
        ? { present: false, length: 0, md5: null }
        : { present: true, length: s.length, md5: md5(s) };
}

const out = {
    schema: 'r27-o17-settings-sections@1',
    note: '设置页分区渲染的字节基线：O17 把 render*Section 搬到 apps/settings/settings-views/ 前后必须逐字节相同。'
        + '夹具在 tests/_settings_sections_probe.mjs（真形态键值，非空 storage）；'
        + '共 52 个键，逐个按读取方源码里的 storage.get(键) 或配置模块导出的 _KEY 常量抄下，'
        + '且 12 个分区都已验证对夹具敏感（不敏感就红，见 tests/r27_o17_settings_view_boundary.test.mjs 的 C 组）。'
        + '本台账在 O17 拆分完成后采集，但已用同一夹具 + 同一冻钟（FIXED_NOW）+ 同一冻时区（TZ=UTC）'
        + '与 HEAD 原文（git show HEAD:apps/settings/settings-app.js）逐字节对拍 12/12 相同 —— '
        + '即「基线 = 改前字节」有独立证据，不是靠自动重绑把改后输出写成基线。',
    version: JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version,
    sections: rows
};

if (process.argv.includes('--write')) {
    fs.writeFileSync(LEDGER, JSON.stringify(out, null, 2) + '\n', 'utf8');
    console.log('[settings-sections] 已写入 ' + path.relative(ROOT, LEDGER));
} else {
    console.log('[settings-sections] 只读模式（加 --write 才落盘）');
}
for (const [k, v] of Object.entries(rows)) {
    console.log('  ' + k.padEnd(28) + (v.present ? String(v.length).padStart(7) + ' 字符  md5=' + v.md5 : '  [缺席]'));
}