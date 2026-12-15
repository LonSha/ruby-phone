/**
 * tools/dead-method-residue.mjs — 冻结账本「残量表」：把剩下的死方法按**能不能动手**分四类
 *
 * 【为什么需要它】R29 清债把账本从 334 清到 164 之后，继续删的代价不再是零：
 *   · 有的名字被判据（tests/）点名 —— 删它等于改契约，先要问「契约还算不算数」；
 *   · 有的是 subsystem-orchestrator 的包装 —— 删掉会让它底下那族内核变成「零消费者」，
 *     连带把 dead-module-baseline 的弱档条数推高（实测踩过，必须整批回滚）；
 *   · 有的删掉会剪掉最后一条 import，把兄弟 helper 推成新死面（也实测踩过）；
 *   · 剩下的才是真能接线的：内核有 owner View，缺的只是最后一段调用。
 * 三类不可删 + 一类待接线，混在一起看会把「清了 49 条」误读成「还剩 164 条可清」。
 *
 * 【口径】四类的判定是纯静态、可复跑、无网络的：
 *   ① orchestrator：rel 落在 config/subsystem-orchestrator.js；
 *   ② contract    ：方法名在 tests/*.mjs 里出现过（判据/契约面点名）；
 *   ③ wireable    ：有同名 owner View（-app.js → -view.js、-data.js → -view.js 存在）；
 *   ④ kernelOnly  ：其余（config/ 或 phone/ 里的内核口，没有 View 可挂）。
 *   判定顺序 ①→②→③→④，互斥不重复计数。
 *
 * 【输出】默认人读；`--json` 机读；`--list <类>` 只列某一类（orchestrator|contract|wireable|kernelOnly）。
 *   本工具**只读**：不写账本、不改源码、不联网。
 */
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const ledgerPath = path.join(root, 'scripts/dead-method-baseline.json');
const ledger = JSON.parse(fs.readFileSync(ledgerPath, 'utf8'));
const entries = Array.isArray(ledger.entries) ? ledger.entries : [];

function testBlobOf() {
  const dir = path.join(root, 'tests');
  if (!fs.existsSync(dir)) return '';
  const parts = [];
  for (const name of fs.readdirSync(dir)) {
    if (!name.endsWith('.mjs')) continue;
    parts.push(fs.readFileSync(path.join(dir, name), 'utf8'));
  }
  return parts.join('\n');
}

function ownerViewOf(rel) {
  const candidates = [];
  if (/-app\.js$/.test(rel)) candidates.push(rel.replace(/-app\.js$/, '-view.js'));
  if (/-data\.js$/.test(rel)) candidates.push(rel.replace(/-data\.js$/, '-view.js'));
  if (/-engine\.js$/.test(rel)) candidates.push(rel.replace(/-engine\.js$/, '-view.js'));
  for (const c of candidates) {
    if (fs.existsSync(path.join(root, c))) return c;
  }
  return null;
}

const blob = testBlobOf();
const rows = entries.map((e) => {
  const name = String(e.name || '');
  const rel = String(e.rel || '');
  const escaped = name.replace(/[$]/g, '\\$');
  const namedInTests = name ? new RegExp('\\b' + escaped + '\\b').test(blob) : false;
  const view = ownerViewOf(rel);
  let kind = 'kernelOnly';
  if (rel === 'config/subsystem-orchestrator.js') kind = 'orchestrator';
  else if (namedInTests) kind = 'contract';
  else if (view) kind = 'wireable';
  return { rel, line: e.line, name, kind, view, classInstantiated: e.classInstantiated };
});

const KINDS = ['orchestrator', 'contract', 'wireable', 'kernelOnly'];
const byKind = Object.fromEntries(KINDS.map((k) => [k, rows.filter((r) => r.kind === k)]));

const argv = process.argv.slice(2);
const asJson = argv.includes('--json');
const listIdx = argv.indexOf('--list');
const only = listIdx >= 0 ? String(argv[listIdx + 1] || '') : '';

if (asJson) {
  console.log(JSON.stringify({
    total: rows.length,
    counts: Object.fromEntries(KINDS.map((k) => [k, byKind[k].length])),
    kinds: byKind
  }, null, 2));
} else if (only) {
  if (!KINDS.includes(only)) {
    console.error('[residue] 未知分类：' + only + '（可选：' + KINDS.join(' | ') + '）');
    process.exit(2);
  }
  for (const r of byKind[only]) console.log('  ' + r.rel + ':' + r.line + '  ' + r.name + (r.view ? '  → ' + r.view : ''));
} else {
  console.log('[residue] 冻结账本 ' + rows.length + ' 条，按「能不能动手」分四类：');
  console.log('  ① orchestrator 包装（删 ⇒ 内核零消费者、弱档新增）  ' + byKind.orchestrator.length);
  console.log('  ② contract 判据点名（删 ⇒ 等于改契约，先定契约算不算数）  ' + byKind.contract.length);
  console.log('  ③ wireable 有 owner View（缺的只是最后一段调用）  ' + byKind.wireable.length);
  console.log('  ④ kernelOnly 无 View 可挂  ' + byKind.kernelOnly.length);
  const top = Object.entries(byKind.wireable.reduce((m, r) => {
    const app = String(r.rel).split('/').slice(0, 2).join('/');
    m[app] = (m[app] || 0) + 1;
    return m;
  }, {})).sort((a, b) => b[1] - a[1]);
  if (top.length) {
    console.log('  ③ 的落点（按 App）：' + top.map(([a, n]) => a + ' ' + n).join(' · '));
  }
  console.log('  用法：--json 机读 · --list wireable 列待接线名单');
  if (!rows.every((r) => KINDS.includes(r.kind))) process.exit(2);
}
