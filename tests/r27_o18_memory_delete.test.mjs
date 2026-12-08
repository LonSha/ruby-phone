// [R27-O18] memory「删一条」真操作行为判据
//   计划原文第 3 条：「两项各挑一个最该给玩家的操作（asset 释放无用资源、memory 删一条）
//   做成真入口」，验收口径：「memory 删一条后总数 -1 且该条不再被检索到」。
//
//   本判据不测"点了一下有没有反应"，而测**账是否真的改了、且改对了**：
//     · 删后长期记忆总数 -1（真删，不是假删）
//     · 删后 `recall()` 不再命中该条（"不再被检索到"是验收原文）
//     · **池里的同正文副本也被摘**、感官索引已重建 —— 否则 `recall()` 的池触发
//       仍能把删掉的条目捞回来，「检索不到」就是空话（负控制专门证这一点）
//     · not-found / no-id 如实返回 ok:false，不假装删掉了
//     · 落盘同步（_save(true)），换进程/重载后也是 -1
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let pass = 0, fail = 0;
const ok = (name, cond, detail = '') => {
  if (cond) { pass++; console.log(`✓ ${name}`); }
  else { fail++; console.log(`✗ ${name} ${detail}`); }
};

// ============ 1. 静态检查：数据层方法 + view 真入口接线 ============
const memDataSrc = fs.readFileSync(path.join(root, 'apps/memory/memory-data.js'), 'utf8');
const memViewSrc = fs.readFileSync(path.join(root, 'apps/memory/memory-view.js'), 'utf8');

ok('MemoryCore 定义 deleteEntry 方法', /deleteEntry\s*\(\s*memoryId\s*\)\s*\{/.test(memDataSrc));
ok('deleteEntry 同时过滤 longTerm 与 shortTerm',
  /this\.longTerm\s*=\s*this\.longTerm\.filter\(m\s*=>\s*!\(m\s*&&\s*m\.id\s*===\s*id\)\)/.test(memDataSrc)
  && /this\.shortTerm\s*=\s*this\.shortTerm\.filter\(m\s*=>\s*!\(m\s*&&\s*m\.id\s*===\s*id\)\)/.test(memDataSrc));
ok('deleteEntry 一并摘记忆池三层的同正文副本',
  /for\s*\(const key of \[\s*'perception',\s*'spatial',\s*'temporal'\s*\]\)/.test(memDataSrc));
ok('deleteEntry 删除后重建感官索引', /_buildSensoryIndex/.test(memDataSrc));
ok('deleteEntry 删除后立即落盘 _save(true)', /deleteEntry[\s\S]*?_save\(true\)/.test(memDataSrc));

ok('view 每行渲染「删」按钮 .mem-del-btn（带 data-del-mid）',
  memViewSrc.includes('mem-del-btn') && memViewSrc.includes('data-del-mid'));
ok('view 只在有条目 id 时才给删按钮（防误删无 id 的临时行）',
  /\(m\.id \? '[^']*mem-del-btn/.test(memViewSrc));
ok('view 容器委托里处理 .mem-del-btn 并调 deleteEntry',
  /closest\('\.mem-del-btn'\)/.test(memViewSrc) && memViewSrc.includes('deleteEntry'));

// ============ 2. 运行时行为：真 import MemoryCore + MockStorage ============
class MockStorage {
  constructor(initData = null) {
    this.data = initData ? { memory_core_v1: JSON.stringify(initData) } : {};
  }
  get(k) { return this.data[k] || null; }
  set(k, v) { this.data[k] = v; }
  remove(k) { delete this.data[k]; }
}

const { MemoryCore } = await import('../apps/memory/memory-data.js');

// 一条要被删的正文：故意含嗅觉词「香」，让「删前能检索到」是可稳定复现的
// （池 trigger 走感官层、longTerm 走关键词层，两条检索路径都能命中）。
const DEL_CONTENT = '城南老槐树下她身上的茉莉花香，是那个雨夜留下的唯一气味';
const KEEP_CONTENT = '账本上记着这个月还剩三百二十块，得省着花';

// 初始档：longTerm 两条；记忆池里放一条与 DEL_CONTENT **逐字相同**的感知副本
//（sleep() 巩固时正是这样把 longTerm 正文复制进池的，故这是真实形态）。
const initData = {
  longTerm: [
    { id: 'keep-1', content: KEEP_CONTENT, role: 'ai', createdAt: new Date().toISOString(), floor: 1 },
    { id: 'del-1', content: DEL_CONTENT, role: 'ai', createdAt: new Date().toISOString(), floor: 2 }
  ],
  shortTerm: [],
  pool: {
    premise: null,
    perception: [
      { id: 'perc-1', content: DEL_CONTENT, senses: { smell: 0.6 }, weights: { smell: 0.6 }, metadata: {}, createdAt: new Date().toISOString() }
    ],
    spatial: [],
    temporal: []
  }
};

const storage = new MockStorage(initData);
const core = new MemoryCore(storage);
const hasContent = (arr, needle) => arr.some(x => String(x && x.content || '').includes(needle));

// --- 删前基线 ---
ok('初始载入：长期记忆 2 条', core.getStats().longTerm === 2, `实际 ${core.getStats().longTerm}`);
ok('初始载入：记忆池感知层 1 条', core.getStats().pool.perception === 1, `实际 ${core.getStats().pool.perception}`);
ok('删前 recall() 能检索到该条（池+长记两条路径）',
  hasContent(core.recall('茉莉花香'), '茉莉花香'));
ok('删前 pool.trigger() 感官层能命中该条',
  core.pool.trigger('茉莉花香').matched.some(m => String(m.content || '').includes('茉莉花香')));

// --- 执行删除（真操作）---
const res = core.deleteEntry('del-1');
ok('deleteEntry 返回 ok:true', res && res.ok === true, JSON.stringify(res));
ok('deleteEntry removed 如实=2（长记 1 + 池副本 1）', res && res.removed === 2, JSON.stringify(res));
ok('deleteEntry 回带被删 id 与正文', res && res.id === 'del-1' && String(res.content).includes('茉莉花香'));

// --- 删后账目 ---
ok('删后长期记忆总数 -1（2→1）', core.getStats().longTerm === 1, `实际 ${core.getStats().longTerm}`);
ok('另一条记忆 keep-1 未被误删', core.longTerm.some(m => m.id === 'keep-1'));
ok('被删 id del-1 已不在 longTerm', !core.longTerm.some(m => m.id === 'del-1'));
ok('记忆池感知层同正文副本已摘（1→0）', core.getStats().pool.perception === 0, `实际 ${core.getStats().pool.perception}`);

// --- 核心验收：删后不再被检索到 ---
ok('★删后 recall() 不再检索到该条（验收原文）', !hasContent(core.recall('茉莉花香'), '茉莉花香'));
ok('★删后 pool.trigger() 感官层不再命中该条', !core.pool.trigger('茉莉花香').matched.some(m => String(m.content || '').includes('茉莉花香')));
ok('删后仍能检索到另一条（保留条未被池/索引重建波及）',
  hasContent(core.recall('账本省钱'), '账本'));

// --- 落盘同步（_save(true) 后换新实例重载仍是删掉的状态）---
{
  const saved = JSON.parse(storage.get('memory_core_v1'));
  ok('落盘：档案里 longTerm 剩 1 条', Array.isArray(saved.longTerm) && saved.longTerm.length === 1);
  ok('落盘：档案里池 perception 已清 0', Array.isArray(saved.pool.perception) && saved.pool.perception.length === 0);
  const reloaded = new MemoryCore(storage);
  ok('换新实例重载：长期记忆仍 1 条（真落盘，非仅内存）', reloaded.getStats().longTerm === 1);
  ok('换新实例重载：重载后 recall 仍检索不到被删条', !hasContent(reloaded.recall('茉莉花香'), '茉莉花香'));
}

// --- not-found / no-id 如实返回 ---
{
  const miss = core.deleteEntry('不存在的id');
  ok('删不存在的 id：ok:false 且 reason=not-found（不假装删掉）',
    miss && miss.ok === false && miss.reason === 'not-found' && miss.removed === 0, JSON.stringify(miss));
  const noId = core.deleteEntry('   ');
  ok('空 id：ok:false 且 reason=no-id',
    noId && noId.ok === false && noId.reason === 'no-id', JSON.stringify(noId));
  ok('not-found 后总账未被改动（仍 1 条）', core.getStats().longTerm === 1);
}

// ============ 3. 负控制：只删 longTerm 不摘池副本 ⇒ recall 仍命中 ============
// 证明「摘池副本」这一步才是「不再被检索到」的关键；若 deleteEntry 偷懒只过滤 longTerm，
// 上面那条 ★ 核心验收就会红。这里手工复现"偷懒版"看它确实会漏。
{
  const st2 = new MockStorage(initData);
  const core2 = new MemoryCore(st2);
  // 偷懒：只从 longTerm 摘，池副本原样留着
  core2.longTerm = core2.longTerm.filter(m => m.id !== 'del-1');
  ok('负控制：只删长记不摘池副本时，longTerm 计数确实 -1', core2.getStats().longTerm === 1);
  ok('负控制：此时 recall() 仍能经池触发检索到该条（故必须摘池副本）',
    hasContent(core2.recall('茉莉花香'), '茉莉花香'));
}

console.log(`\n[r27-o18-memory-delete] ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
