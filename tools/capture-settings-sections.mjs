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
    note: '12 个设置分区采用固定 storage、时钟、时区及本地图标资源根。O17 最初的搬迁对拍证据保留在 2c44d05；以下是有意变更后的回归基线。',
    reasons: [
        '时间格式、无障碍、通知分级、快捷键、记忆权限、回收站和图像生成：10/11px 的辅助文字改为 12/13px。',
        'Dock 和图标页：会作为正文显示的模板注释改为 HTML 注释；探针仅固定本地 CSS 图标 URL 的目录前缀。'
    ],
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
