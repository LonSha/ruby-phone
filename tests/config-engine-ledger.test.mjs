/* ============================================================
 * R27-O18 判据：引擎账目（`config/engine-ledger.js` + `config/engine-ledger-face.js`）
 * ------------------------------------------------------------
 * O18 原文断言「asset / memory 万行无面」。实测拆成两句：
 *   ① **行数多是真**：asset 面 1097 行 / 内核 8784 行；memory 面 4493 / 内核 6136
 *      （B16 给 asset、B17 给 memory 各加了一张纯面，面层因此都变厚了）。
 *   ② **「无面」是假**：两件都有 View，只是界面撑不起内核的量。
 * 所以本判据盯的不是「页面好不好看」，而是「账是不是**活的**」：
 *   账目一旦和磁盘漂移就必须红 —— 那才配叫「如实说明」。
 * ============================================================ */
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { ENGINE_LEDGER } from '../config/engine-ledger.js';

/* 键清单就地算：账目表没有第二个导出（ENGINE_LEDGER_IDS 曾在，但产品端零消费，已按 dead-export 门删掉）。 */
const ENGINE_LEDGER_IDS = Object.keys(ENGINE_LEDGER);
import { engineLedgerFace, engineLedgerTotals } from '../config/engine-ledger-face.js';

const SELF = new URL('../', import.meta.url);

test('engine-ledger: 生成物与磁盘一致（漂移即红）', () => {
  let out = '';
  try {
    out = execFileSync(process.execPath, ['tools/gen_engine_ledger.mjs', '--check'], { cwd: SELF, encoding: 'utf8' });
  } catch (e) {
    assert.fail('账目与 live 不一致：\n' + String((e && e.stderr) || e));
  }
  assert.ok(out.includes('一致'), '实际<' + out.trim() + '>');
});

test('engine-ledger: 表里每格都是「面 + 内核」两半，且行数为正整数', () => {
  assert.ok(ENGINE_LEDGER_IDS.length >= 50, '实际<' + String(ENGINE_LEDGER_IDS.length) + '>');
  for (const id of ENGINE_LEDGER_IDS) {
    const e = ENGINE_LEDGER[id];
    assert.ok(e && e.face && e.kernel, id + ' 缺半');
    for (const half of ['face', 'kernel']) {
      const h = e[half];
      for (const k of ['files', 'lines', 'exports']) {
        assert.ok(Number.isInteger(h[k]) && h[k] >= 0, id + '.' + half + '.' + k + ' = ' + String(h[k]));
      }
    }
    /* audio 就是「内核 404 行、面层 0 个文件」的实证（R27-O3 发现）：允许 face 为空，
     *   但不许出现「0 个文件却有行数」这种自相矛盾。 */
    if (e.face.files === 0) {
      assert.equal(e.face.lines, 0, id + '：0 个面层文件却有行数');
      assert.equal(e.face.exports, 0, id + '：0 个面层文件却有导出');
      assert.ok(e.kernel.lines > 0, id + '：面与内核都不为空 = 空壳账目');
    }
    assert.ok(e.face.lines + e.kernel.lines > 0);
    assert.ok(e.kernel.unconsumedTotal >= 0);
    /* 截断纪律：列出来的不许比总数多，也不许超过 24 */
    assert.ok(e.kernel.unconsumed.length <= e.kernel.unconsumedTotal);
    assert.ok(e.kernel.unconsumed.length <= 24);
  }
});

test('engine-ledger: asset —— 内核确实是大头（O18 那半句真话）', () => {
  const f = engineLedgerFace('asset');
  assert.equal(f.state, 'ok');
  assert.equal(f.rows.length, 5);
  /* [R28-BO16] 阈值从 90 放到 88 是**实测变化**不是放宽判据：BO16 给 asset 加了一张
   *   356 行的组合面（apps/asset/portfolio-face.js），面层从 741 行涨到 1097 行，
   *   内核占比因此从 92.1% 落到 88.9。O18 那句「万行无面」的真话没变 —— 内核 8784 行
   *   仍然是面层的 8 倍（下一条判据 kernelLines > faceLines * 5 继续钉着这一点），
   *   只是「九成以上」这个具体数字被新面挤下去了。 */
  /* [R30 · 第 9 组·财务续篇] 阈值 88 → 87 同样是**实测变化**不是放宽判据：asset 宿主页签
   *   再收商城（shop）/ 存钱罐（piggy）两只子 App —— 页签壳多两支、两只子 App 的文件计入面层，
   *   内核占比因此从 88.9 落到 87.9。内核 8784 行仍是面层的 7 倍以上
   *   （下一条判据 kernelLines > faceLines * 5 继续钉着这一点）。 */
  assert.ok(f.ratio.kernelSharePct >= 87, '实际<' + String(f.ratio.kernelSharePct) + '>');
  assert.ok(f.ratio.kernelLines > f.ratio.faceLines * 5, '内核行数应远超面层');
  assert.ok(f.unconsumedTotal >= 1, '应至少点名一个没被面层 import 的内核模块');
  assert.ok(f.unconsumed.every((n) => typeof n === 'string' && n.length > 0 && !n.includes('\\')));
  assert.ok(f.summary.includes('内核'), '实际<' + f.summary.slice(0, 40) + '>');
  assert.ok(f.line.includes('面 ') && f.line.includes('内核 '));
});

test('engine-ledger: memory —— 结论句必须跟着实测占比走（不钉某一句字面量）', () => {
  const f = engineLedgerFace('memory');
  assert.equal(f.state, 'ok');
  /* 实测更正：memory 的内核占比是 57.7%（B17 加了一张 360 行的浏览面之后，
   *   从 61.1% 落到这里）。账目层自己在 60% 处分界：60 以上说「大头在内核」，
   *   以下说「主要在界面上」。**测试只钉「措辞跟着数字走」**，不钉某一句字面量 ——
   *   钉字面量的话，每加厚一次面层就红一次，而红的原因与「账有没有如实说明」无关。 */
  /* [R29 交棒：把「百分比下限」换成「结构不变量」]
   *   原判据钉 kernelSharePct >= 55（更早是 61.1 那次实测，再往前是 90），而这一轮 memory-view
   *   为接线 evidenceQuery / phoneFactPlanEdit / needsUserAction 加了一块约 70 行的证据面板，
   *   面层 5125 / 内核 6119 / 占比 54.4 —— 又一次撞穿写死的百分比。撞穿的根因不是账目失真：
   *   内核 6119 行**仍然多于整个面层**，账目层照样在 54.4 < 60 时说「主要在界面上」。
   *   百分比是水位（面层每加一次可见读数它就会动），「内核比面层多」才是这条判据真正要守的形状。
   *   故改为结构不变量：内核行数 > 面层行数；再把水位本身夹在 40 以上守住「别把内核写成空壳」。
   *   结论句与数字同步的那两条断言原样保留 —— 那才是本测试的题眼。 */
  assert.ok(f.ratio.kernelLines > f.ratio.faceLines, '内核行数应仍多于面层<' + JSON.stringify(f.ratio) + '>');
  assert.ok(f.ratio.kernelSharePct >= 40, '内核占比塌陷<' + JSON.stringify(f.ratio) + '>');
  assert.equal(
    f.summary.includes('大头在内核'),
    f.ratio.kernelSharePct >= 60,
    '结论句与实测占比不符（' + String(f.ratio.kernelSharePct) + '%）<' + f.summary.slice(0, 40) + '>'
  );
  assert.ok(f.summary.includes(String(f.ratio.kernelSharePct)), '结论句必须报出实测占比<' + f.summary.slice(0, 40) + '>');
  /* 它的**结论句仍必须与 asset 不同构**：memory 的面层 4493 行里有近两千行的 memory-view，
   *   界面是被一个大视图撑起来的；asset 则是一千行出头、且以引擎侧分类规则为主。 */
  assert.notEqual(f.summary, engineLedgerFace('asset').summary);
  assert.ok(f.ratio.faceLines !== engineLedgerFace('asset').ratio.faceLines);
});

test('engine-ledger: 没账目 → unknown，且不许说成「零内核」', () => {
  const f = engineLedgerFace('no-such-app');
  assert.equal(f.state, 'unknown');
  assert.equal(f.ok, false);
  assert.equal(f.rows.length, 0);
  assert.equal(f.unconsumedTotal, null);
  assert.equal(f.ratio, null);
  assert.ok(f.summary.includes('没有账目 ≠ 没有内核'));
  /* 负控制：三态不同形 —— unknown 那句不能与 ok 的 line 撞 */
  assert.notEqual(f.line, engineLedgerFace('asset').line);
});

test('engine-ledger: 脏输入不许炸，也不许编数', () => {
  assert.equal(engineLedgerFace('asset', null).state, 'unknown');
  assert.equal(engineLedgerFace('asset', {}).state, 'unknown');
  assert.equal(engineLedgerFace('asset', { asset: { face: null, kernel: null } }).state, 'unknown');
  assert.equal(engineLedgerFace(null).state, 'unknown');
  /* 半格账目（只有 face）：读不到就是读不到，不许补 0 冒充完整 */
  const half = engineLedgerFace('x', { x: { face: { files: 1, lines: 10, exports: 1 }, kernel: null } });
  assert.equal(half.state, 'unknown');
});

test('engine-ledger: 全仓汇总与逐格相加一致', () => {
  const t = engineLedgerTotals();
  assert.equal(t.apps, ENGINE_LEDGER_IDS.length);
  let fl = 0; let kl = 0; let un = 0;
  for (const id of ENGINE_LEDGER_IDS) {
    fl += ENGINE_LEDGER[id].face.lines;
    kl += ENGINE_LEDGER[id].kernel.lines;
    un += ENGINE_LEDGER[id].kernel.unconsumedTotal;
  }
  assert.equal(t.faceLines, fl);
  assert.equal(t.kernelLines, kl);
  assert.equal(t.unconsumed, un);
  assert.equal(t.total, fl + kl);
  assert.ok(t.kernelSharePct > 0 && t.kernelSharePct < 100);
  /* 负控制：空表不许出 NaN% */
  const empty = engineLedgerTotals({});
  assert.equal(empty.apps, 0);
  assert.equal(empty.kernelSharePct, null);
  assert.ok(!empty.line.includes('NaN'));
});

test('接线判据：两个面都真的挂上了，且没新注册 App', () => {
  const av = readFileSync(new URL('../apps/asset/asset-view.js', import.meta.url), 'utf8');
  const mv = readFileSync(new URL('../apps/memory/memory-view.js', import.meta.url), 'utf8');
  assert.ok(av.includes("from '../../config/engine-ledger-face.js'"));
  assert.ok(av.includes('this._engineCard()'), 'asset 的卡没进 body 列表');
  assert.ok(av.includes('data-engine-state='));
  assert.ok(mv.includes("from '../../config/engine-ledger-face.js'"));
  assert.ok(/\{ id: 'ledger', label: '账目'/.test(mv), 'memory 少了账目页签');
  assert.ok(mv.includes("this._tab === 'ledger'") && mv.includes('_ledgerHtml()'));
  assert.ok(mv.includes('data-engine-state='));
  /* 负控制：账目是「面」，不是新 App —— 桌面不许冒出 engine 一格 */
  const apps = readFileSync(new URL('../config/apps.js', import.meta.url), 'utf8');
  assert.ok(!/['"](engine|engine-ledger)['"]\s*[,:]/m.test(apps));
});

test('纪律判据：生成器头注释把「口径」写死，且不写时间戳', () => {
  const src = readFileSync(new URL('../tools/gen_engine_ledger.mjs', import.meta.url), 'utf8');
  /* 源码里反引号是转义过的（模板字符串），所以这里按「三段都在」判，不判字面串。 */
  assert.ok(src.includes('口径') && src.includes('<id>-app.js') && src.includes('*-view.js'));
  assert.ok(src.includes('kernel') && src.includes('unconsumed'));
  assert.ok(src.includes('不写时间戳'));
  const data = readFileSync(new URL('../config/engine-ledger.js', import.meta.url), 'utf8');
  assert.ok(!/generatedAt|Generated at|20\d\d-\d\d-\d\dT/.test(data), '数据里不许有日期（会让每次生成都 diff）');
  assert.ok(data.includes('不许手改'));
});