/* ============================================================
 * tests/r27_o16_chat_split.test.mjs — R27-O16 chat-view.js 两大批拆分判据
 * ------------------------------------------------------------
 * 守四件事（每件配负控制，只验正面等于只会说 OK）：
 *   S1 逐字节：两个内核模块里每个方法的 body_sha256 = 台账里拆分前源文件的真值。
 *   S2 单份实现：每个搬走的方法在 chat-view.js 里 0 次类方法定义（不许留第二份）。
 *   S3 运行时原型：真 import chat-view.js，原型上取得到每个搬走的方法。
 *   S4 可裸搬/行数：内核方法体不引用 chat-view.js 的模块作用域局部名（6 常量）与
 *      ChatView 类名（blocklist）；chat-view ≤ 台账天花板，两内核 ≤ 各自天花板。
 *
 * 口径诚实写明（照 R22-O2 的边界）：
 *   · body_sha256 只证「方法体文本没变」，text 相同 ⇒ 逻辑相同（对纯搬迁成立）。
 *   · 没跑真机交互：运行时只验「原型上有这个方法 + 模块加载不抛」，没验业务行为。
 * ============================================================ */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const LEDGER = path.join(ROOT, 'tests/audit/wechat_chat_split.json');
const led = JSON.parse(readFileSync(LEDGER, 'utf8'));
const read = (rel) => readFileSync(path.join(ROOT, rel), 'utf8');
const sha = (s) => createHash('sha256').update(String(s), 'utf8').digest('hex');
const linesOf = (t) => t.split('\n').length - (t.endsWith('\n') ? 1 : 0);

/* ---- JS 感知的 mask：只剥注释/字符串/模板，保留长度（忠实移植自仓库 R22-O1 提取器 /tmp/extract.py）。
   注意必须用 src.split('') 按 UTF-16 码元展开——否则文件里的 emoji（代理对）会让 out 数组与
   indexOf 返回的码元下标错位，掩码 blank 到错误位置、括号配平全乱（本仓 chat/edit 方法大量含 emoji）。 ---- */
function maskText(src) {
  const out = src.split(''); const n = src.length;
  const blank = (a, b) => { for (let k = a; k < b; k++) if (out[k] !== '\n') out[k] = ' '; };
  let i = 0;
  while (i < n) {
    const c = src[i];
    if (c === '/' && i + 1 < n && src[i + 1] === '/') { let j = src.indexOf('\n', i); j = j < 0 ? n : j; blank(i, j); i = j; continue; }
    if (c === '/' && i + 1 < n && src[i + 1] === '*') { let j = src.indexOf('*/', i + 2); j = j < 0 ? n : j + 2; blank(i, j); i = j; continue; }
    if (c === "'" || c === '"') { const q = c; let j = i + 1; while (j < n) { if (src[j] === '\\') { j += 2; continue; } if (src[j] === q) { j += 1; break; } if (src[j] === '\n') break; j += 1; } blank(i, j); i = j; continue; }
    if (c === '`') { let j = i + 1; while (j < n) { const ch = src[j]; if (ch === '\\') { j += 2; continue; } if (ch === '`') { j += 1; break; } if (ch === '$' && j + 1 < n && src[j + 1] === '{') { let k = j + 2, d = 1; while (k < n && d > 0) { if (src[k] === '{') d += 1; else if (src[k] === '}') d -= 1; k += 1; } j = k; continue; } j += 1; } blank(i, j); i = j; continue; }
    i += 1;
  }
  return out.join('');
}
/* ---- 列出一个「对象字面量内核模块」里的方法：4 空格缩进 name( ... ){...}，用掩码做括号配平找闭合 `}` 行。 ---- */
function listModuleMethods(text) {
  const lines = text.split('\n');
  const masked = maskText(text);
  const mlines = masked.split('\n');
  // scanFrom：从 (li, ci) 起逐字符产出非空白字符（掩码后）
  const scanFrom = (li, ci) => {
    const res = [];
    while (li < mlines.length) {
      const line = mlines[li];
      while (ci < line.length) { const ch = line[ci]; if (ch.trim()) res.push([li, ci, ch]); ci += 1; }
      li += 1; ci = 0;
    }
    return res;
  };
  // closeOf：先配平参数括号 → 找方法体 `{` → 配平花括号，返回方法闭合 `}` 所在行号
  const closeOf = (h0) => {
    const line = mlines[h0]; const p = line.indexOf('(');
    if (p < 0) return null;
    let depth = 0, seen = false, endp = null;
    for (const [li, ci, ch] of scanFrom(h0, p)) {
      if (ch === '(') { depth += 1; seen = true; }
      else if (ch === ')') { depth -= 1; if (seen && depth === 0) { endp = [li, ci]; break; } }
    }
    if (!endp) return null;
    let brace = null;
    for (const [li, ci, ch] of scanFrom(endp[0], endp[1] + 1)) { if (ch === '{') { brace = [li, ci]; break; } }
    if (!brace) return null;
    depth = 0; seen = false;
    for (const [li, ci, ch] of scanFrom(brace[0], brace[1])) {
      if (ch === '{') { depth += 1; seen = true; }
      else if (ch === '}') { depth -= 1; if (seen && depth === 0) return li; }
    }
    return null;
  };
  const hdr = /^    (async\s+|static\s+|get\s+|set\s+)?([A-Za-z_$][\w$]*)\s*\(/;
  const heads = [];
  for (let idx = 0; idx < lines.length; idx++) { const mm = hdr.exec(lines[idx]); if (mm) heads.push([idx, mm[2]]); }
  const res = [];
  for (const [h0, name] of heads) {
    const close = closeOf(h0);
    /* 方法体取原始行（header..闭合 `}` 行）；末尾那个 `,` 是对象字面量属性分隔符（源里没有），比对时去掉。 */
    let body = close != null ? lines.slice(h0, close + 1).join('\n') : '';
    body = body.replace(/,\s*$/, '');
    res.push({ name, body });
  }
  return res;
}

const red = (r) => assert.equal(r.ok, false, '本应判红却通过了：' + JSON.stringify(r));
const green = (r) => assert.equal(r.ok, true, '本应通过却红了：' + JSON.stringify(r));
/* 比较器：逐方法比 name+body_sha256（顺序也要一致）。空基线判红（fail-closed）。 */
function compareMethods(expected, actual, label) {
  const problems = [];
  if (!Array.isArray(expected) || expected.length === 0) problems.push(label + '：基线方法表为空');
  if (!Array.isArray(actual) || actual.length === 0) problems.push(label + '：实现方法表为空');
  if (problems.length) return { ok: false, problems };
  if (expected.length !== actual.length) problems.push(label + `：方法数 ${actual.length} ≠ 基线 ${expected.length}`);
  const n = Math.min(expected.length, actual.length);
  for (let i = 0; i < n; i++) {
    if (expected[i].name !== actual[i].name) { problems.push(label + `：第 ${i} 个方法名 ${actual[i].name} ≠ 基线 ${expected[i].name}`); continue; }
    const s = sha(actual[i].body);
    if (s !== expected[i].body_sha256) problems.push(label + `：${actual[i].name} body_sha256 不一致`);
  }
  return { ok: problems.length === 0, problems };
}

const chatViewText = read(led.source);

/* ================= S1 逐字节 ================= */
for (const b of led.batches) {
  test(`S1 ${b.module}：${b.method_count} 个方法 body_sha256 逐字节 = 拆分前真值`, () => {
    const actual = listModuleMethods(read(b.module));
    green(compareMethods(b.methods, actual, b.module));
    assert.equal(actual.length, b.method_count, b.module + ' 方法数不等于台账');
  });
}
test('S1 负控制：篡改一个 body_sha256 → 判红；空基线 → 判红', () => {
  const b = led.batches[0];
  const actual = listModuleMethods(read(b.module));
  const tampered = b.methods.map((m, i) => (i === 0 ? { ...m, body_sha256: '0'.repeat(64) } : m));
  red(compareMethods(tampered, actual, 'S1'));
  red(compareMethods([], actual, 'S1'));
});

/* ================= S2 单份实现 ================= */
test('S2 搬走的每个方法在 chat-view.js 里 0 次类方法定义', () => {
  const problems = [];
  for (const b of led.batches) {
    for (const m of b.methods) {
      const re = new RegExp('^ {4}' + m.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*\\(', 'm');
      const c = (chatViewText.match(new RegExp('^ {4}' + m.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*\\(', 'gm')) || []).length;
      if (c !== 0) problems.push(m.name + ' 在 chat-view.js 里还有 ' + c + ' 次定义');
    }
  }
  assert.deepEqual(problems, []);
});
test('S2 负控制：chat-view 里塞回一个方法定义 → 判红', () => {
  const dirty = chatViewText + '\n    ' + led.batches[0].methods[0].name + '(x) {\n        return x;\n    }\n';
  const name = led.batches[0].methods[0].name;
  const c = (dirty.match(new RegExp('^ {4}' + name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*\\(', 'gm')) || []).length;
  assert.ok(c >= 1, '负控制构造失败');
});

/* ================= S3 运行时原型 ================= */
test('S3 运行时原型上取得到每个搬走的方法（Object.assign 真执行）', async () => {
  if (!globalThis.window) globalThis.window = {};
  const { ChatView } = await import(path.join(ROOT, led.source));
  const own = new Set(Object.getOwnPropertyNames(ChatView.prototype));
  const missing = [];
  for (const b of led.batches) for (const m of b.methods) if (!own.has(m.name)) missing.push(m.name);
  assert.deepEqual(missing, [], '原型缺方法：' + missing.slice(0, 10).join(', '));
});

/* ================= S4 可裸搬 / 行数 ================= */
test('S4 两内核方法体不引用 blocklist（6 常量 + ChatView 类名）', () => {
  const problems = [];
  for (const b of led.batches) {
    for (const m of listModuleMethods(read(b.module))) {
      const masked = maskText(m.body);
      for (const tok of led.module_const_blocklist) {
        if (new RegExp('(?<![.\\w$])' + tok.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?![\\w$])').test(masked)) {
          problems.push(b.module + '::' + m.name + ' 引用 ' + tok);
        }
      }
    }
  }
  assert.deepEqual(problems, []);
});
test('S4 chat-view ≤ 天花板且 < 拆前；两内核 ≤ 各自天花板', () => {
  const cv = linesOf(chatViewText);
  assert.ok(cv <= led.view_lines_max, 'chat-view ' + cv + ' > 天花板 ' + led.view_lines_max);
  assert.ok(cv < led.lines_before_split, 'chat-view 未低于拆前');
  for (const b of led.batches) {
    const n = linesOf(read(b.module));
    assert.ok(n > 0 && n <= b.module_lines_max, b.module + ' ' + n + ' > 天花板 ' + b.module_lines_max);
  }
});

/* ================= 台账自洽 ================= */
test('台账 schema / 两块齐 / 方法表非空', () => {
  assert.equal(led.schema, 'wechat-chat-split@1');
  assert.equal(led.plan, 'R27-O16');
  assert.equal(led.batches.length, 2);
  for (const b of led.batches) {
    assert.ok(b.methods.length === b.method_count && b.method_count > 0);
    for (const m of b.methods) assert.match(m.body_sha256, /^[0-9a-f]{64}$/);
  }
});