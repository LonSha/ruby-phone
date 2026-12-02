/* scripts/css-brace-check.mjs — App 级 v4 样式表的括号平衡门
 *
 * 【为什么需要】2026-12 批量把 @layer rp.apps 外壳拆掉的脚本，在
 * 「@layer rp.apps 嵌在 @layer rp.skins 里」的写法上多删了一个 }：
 * clock.v4.css 的 .cl-root.cl-app { … } 从此吞掉后面全部规则，
 * 该 App 整份 v4 静默失效（字色在深底上停在 1.88:1，改什么规则都不动）。
 * 括号不平衡不会报错、不会 404，只会让 CSS 解析把后文当成声明吞进去 —— 只能靠门拦。
 * 规则：apps/<id>/<id>.v4.css 去掉注释后，花括号必须整体平衡，且不得出现提前闭合。
 */
import { readFileSync } from 'node:fs';
import { execSync } from 'node:child_process';

const files = execSync("git ls-files 'apps/*/*.v4.css'", { encoding: 'utf8' }).trim().split('\n').filter(Boolean);
const bad = [];
for (const f of files) {
  const css = readFileSync(f, 'utf8').split('/*').map((seg, i) => (i === 0 ? seg : seg.slice(seg.indexOf('*/') < 0 ? seg.length : seg.indexOf('*/') + 2))).join('');
  let depth = 0; let min = 0;
  for (const ch of css) {
    if (ch === '{') depth += 1;
    else if (ch === '}') { depth -= 1; if (depth < min) min = depth; }
  }
  if (depth !== 0 || min !== 0) bad.push(f + ' (depth=' + depth + ', min=' + min + ')');
}
if (bad.length) {
  console.error('[css-brace-check] ✗ 括号不平衡，这些文件的后半段会被静默吞掉：');
  for (const b of bad) console.error('  - ' + b);
  process.exit(1);
}
console.log('[css-brace-check] ✓ ' + files.length + ' 份 App v4 样式表括号平衡');