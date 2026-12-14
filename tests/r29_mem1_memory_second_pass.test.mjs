/* ============================================================
 * tests/r29_mem1_memory_second_pass.test.mjs — R29-MEM1「记忆第二遍：契约自检待修清单」
 * ------------------------------------------------------------
 * 只证明「面 + 接线」在最小上下文里成对：
 *   · 三份契约自检的读数归一（缺席源点名，不与「没问题」塌成一格）
 *   · 问题一条不吞；筛 / 统 / 分页 / 导出 / 回执逐项可核
 *   · 接线真的存在：app 真调三个曾死着的方法，view 真调 app 的出口
 * 不证明运行时数据健康（那是体检页 pkg.audit 的事），也不替代真机。
 * ============================================================ */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  SP_SOURCES, SP_DEFAULTS, SP_LIMITS,
  collectOf, rowsOf, filterOf, groupOf, sliceOf, receiptOf, exportOf, selfCheck,
} from '../apps/memory/second-pass-face.js';

const APP_SRC = fs.readFileSync(new URL('../apps/memory/memory-app.js', import.meta.url), 'utf8');
const VIEW_SRC = fs.readFileSync(new URL('../apps/memory/memory-view.js', import.meta.url), 'utf8');
const FACE_SRC = fs.readFileSync(new URL('../apps/memory/second-pass-face.js', import.meta.url), 'utf8');

const CLEAN = {
  custody: { problems: [], states: 5, actions: 4 },
  settingRewrite: { problems: [], factKinds: 6, refKinds: 5 },
  loreImport: { problems: [], states: 4, outlets: 2, stages: 3 },
};
const BAD = {
  custody: { problems: ['甲问题', '乙问题'], states: 5 },
  settingRewrite: { problems: ['丙问题'] },
  loreImport: null,
};

test('R29-MEM1 A1：三源齐全且顺序固定（表是唯一真源）', () => {
  assert.equal(SP_SOURCES.length, 3);
  assert.deepEqual(SP_SOURCES.map((s) => s.id), ['custody', 'settingRewrite', 'loreImport']);
  const c = collectOf(CLEAN);
  assert.equal(c.presentCount, 3);
  assert.equal(c.problemCount, 0);
  assert.equal(c.total, 5 + 4 + 6 + 5 + 4 + 2 + 3);
});

test('R29-MEM1 A2：没读起来 ≠ 没有问题（三态不塌）', () => {
  const none = collectOf(null);
  assert.equal(none.presentCount, 0);
  assert.equal(none.missing.length, 3);
  const rNone = receiptOf(none);
  assert.equal(rNone.state, 'unreadable');
  assert.notEqual(rNone.line, receiptOf(collectOf(CLEAN)).line);
  /*　读数对象在场但 problems 不是数组：也必须是「缺席」，不许当空数组　*/
  const weird = collectOf({ custody: {}, settingRewrite: null, loreImport: { problems: 'nope' } });
  assert.equal(weird.presentCount, 0);
  assert.equal(weird.byId.custody.problemCount, null);
  assert.equal(receiptOf(weird).state, 'unreadable');
});

test('R29-MEM1 A3：问题一条不吞、缺席源点名', () => {
  const c = collectOf(BAD);
  assert.equal(c.problemCount, 3);
  assert.deepEqual(c.missing, ['loreImport']);
  assert.equal(c.byId.loreImport.present, false);
  assert.equal(c.byId.loreImport.problemCount, null);
  const rows = rowsOf(c);
  assert.deepEqual(rows.map((r) => r.text), ['甲问题', '乙问题', '丙问题']);
  assert.equal(receiptOf(c).state, 'problems');
  assert.ok(receiptOf(c).line.indexOf('3') >= 0);
});

test('R29-MEM1 A4：未知来源进 rejected，不当全选', () => {
  const rows = rowsOf(collectOf(BAD));
  const f = filterOf(rows, { source: 'bogus' });
  assert.equal(f.rejected.length, 1);
  assert.equal(f.rejected[0].field, 'source');
  assert.equal(f.rows.length, 3);
  const f2 = filterOf(rows, { source: 'custody' });
  assert.equal(f2.rows.length, 2);
  assert.ok(f2.rows.every((r) => r.source === 'custody'));
  const f3 = filterOf(rows, { keyword: '乙' });
  assert.equal(f3.rows.length, 1);
  const f4 = filterOf(rows, { keyword: 'x'.repeat(SP_LIMITS.keywordMax + 5) });
  assert.equal(f4.truncated, true);
});

test('R29-MEM1 A5：分页越界夹回、总数与这一页分开报', () => {
  const s = sliceOf([1, 2, 3, 4, 5], 99, 2);
  assert.equal(s.total, 5);
  assert.equal(s.pages, 3);
  assert.equal(s.page, 3);
  assert.equal(s.hasNext, false);
  assert.equal(s.hasPrev, true);
  assert.equal(s.items.length, 1);
  assert.equal(s.from, 5);
  assert.equal(s.to, 5);
  const empty = sliceOf([], 1, SP_DEFAULTS.size);
  assert.equal(empty.total, 0);
  assert.equal(empty.pages, 1);
  assert.equal(empty.from, 0);
  assert.equal(empty.hasPrev, false);
});

test('R29-MEM1 A6：统计恒出三行（0 也出一行）', () => {
  const g = groupOf([]);
  assert.equal(g.total, 0);
  assert.equal(g.bySource.length, 3);
  assert.ok(g.bySource.every((b) => b.count === 0));
  const g2 = groupOf(rowsOf(collectOf(BAD)));
  assert.deepEqual(g2.bySource.map((b) => b.count), [2, 1, 0]);
});

test('R29-MEM1 A7：导出含筛选条件与回执，没读数必须 ok=false', () => {
  const ex = exportOf(collectOf(BAD), { keyword: '甲' });
  assert.equal(ex.ok, true);
  assert.ok(ex.text.indexOf('关键词=甲') >= 0);
  assert.ok(ex.text.indexOf('甲问题') >= 0);
  assert.equal(ex.json.totals.problems, 3);
  assert.equal(ex.json.query.keyword, '甲');
  const bad = exportOf(null, {});
  assert.equal(bad.ok, false);
  assert.equal(bad.json, null);
  const ex2 = exportOf(collectOf(BAD), { source: 'bogus' });
  assert.ok(ex2.text.indexOf('被拒') >= 0);
});

test('R29-MEM1 B1：面自检全过（它自己没坏，门才敢信它的读数）', () => {
  const r = selfCheck();
  assert.deepEqual(r.problems, []);
  assert.ok(r.checks >= 15);
});

test('R29-MEM1 C1：接线 —— app 层真调三份契约自检（曾死着的方法）', () => {
  for (const n of ['itemCustodySelfCheck', 'settingRewriteSelfCheck', 'loreImportSelfCheck']) {
    const hits = (APP_SRC.match(new RegExp('\\b' + n + '\\b', 'g')) || []).length;
    assert.ok(hits >= 2, n + ' 必须在声明行之外真被调用，实际命中 ' + hits);
  }
  assert.ok(APP_SRC.includes("from './second-pass-face.js'"));
  assert.ok(APP_SRC.includes('secondPassReadings(raw)'));
  assert.ok(APP_SRC.includes('secondPassProbes()'));
  /*　四个上游在位读数也真的被取　*/
  for (const n of ['settingImpactHasUpstream', 'planLoreImportOutlet', 'loreClasses', 'loreLedger']) {
    const hits = (APP_SRC.match(new RegExp('\\b' + n + '\\(', 'g')) || []).length;
    assert.ok(hits >= 1, n + ' 必须在第二遍取数里真被取');
  }
});

test('R29-MEM1 C2：接线 —— 视图只排版，取数走 app 唯一出口', () => {
  assert.ok(VIEW_SRC.includes('this.app.secondPassReadings('));
  assert.ok(VIEW_SRC.includes('this.app.exportSecondPass('));
  assert.ok(VIEW_SRC.includes('this._secondPassHtml()'));
  assert.ok(VIEW_SRC.includes("this._secondPassAction(spBtn.id)"));
  /*　视图不许自己调 face（取数只能在 app 层）　*/
  assert.equal(VIEW_SRC.includes('second-pass-face'), false);
  /*　五个按钮 id 都在　*/
  for (const id of ['mem-sp-filter', 'mem-sp-clear', 'mem-sp-prev', 'mem-sp-next', 'mem-sp-export']) {
    assert.ok(VIEW_SRC.indexOf(id) > 0, id + ' 必须在视图里');
  }
});

test('R29-MEM1 C3：面文件是纯面（不摸 DOM / storage / 时间）', () => {
  assert.equal(/\bwindow\b|\bdocument\b|\blocalStorage\b/.test(FACE_SRC.replace(/\/\*[\s\S]*?\*\//g, '')), false);
  assert.equal(/Date\.now|new Date\(/.test(FACE_SRC.replace(/\/\*[\s\S]*?\*\//g, '')), false);
});
