// tests/r24_o9_cheat_data_split.test.mjs — R24-O9 判据：巨型数据文件治理
// （物理行数 / 同源逐条对拍 / 按需取用调用链 / 未打开时不在内存的真实读数）
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const NL = String.fromCharCode(10);
let pass = 0;
let fail = 0;
function ok(name, cond, extra) {
    if (cond) { pass += 1; } else { fail += 1; console.log('FAIL ' + name + (extra ? ' :: ' + extra : '')); }
}
function lines(text) { return String(text).split(NL).length; }

// —— 1) 物理行数：巨无霸降到千行以内 ——
const aggPath = path.join(ROOT, 'data', 'cheats.js');
const aggText = fs.readFileSync(aggPath, 'utf8');
const aggLines = lines(aggText);
ok('cheats.js 物理行数 < 1000', aggLines < 1000, '实得 ' + aggLines);

const shardDir = path.join(ROOT, 'data', 'cheats');
const shards = fs.existsSync(shardDir)
    ? fs.readdirSync(shardDir).filter((f) => /^part-\d+\.js$/.test(f)).sort()
    : [];
ok('数据搬进分片（不是删掉了）', shards.length > 0, '分片数 ' + shards.length);
ok('每个分片自己也在千行内', shards.every((f) => lines(fs.readFileSync(path.join(shardDir, f), 'utf8')) < 1000));

// —— 2) 同源逐条对拍：分离前后每包逐字一致（以 git HEAD 的旧文件为基准） ——
/* 【基准为什么不能钉在 HEAD（本轮修的既有红）】
 *   原判据是 `git show HEAD:data/cheats.js`。R24-O9 一提交，HEAD 上的 cheats.js 就变成了
 *   53 行的壳（内部 import './cheats/part-NN.js'），拿它当「分离前的基准」必然对拍失败；
 *   更糟的是把那份壳写到 /tmp 再 import，模块解析会去找 /tmp/cheats/part-01.js —— 报的错
 *   与「内容漂移」毫无关系，README 读者会照着错的线索查。
 *   正确基准是**拆分提交的父提交**（那一刻文件还是 27611 行）。它在历史里是固定的，
 *   不随 HEAD 前进而失效；找不到就如实红，不许静默跳过。 */
/* 定位基准：**不靠 commit message**（本仓的提交标题写的是「O1-O9」，按 R24-O9 匹配会落空，
 *  而空 baseRef 会让 `git show ':data/cheats.js'` 静默返回 index 里的壳 —— 一个看起来成功、
 *  实际拿错基准的坑）。
 *
 *  【v4.185.0 修正】原实现取「第一个变成壳的提交」再拼 ^，等于「壳的上一版」：历史里只有
 *  一版壳时它恰好是拆分前的完整版，但本仓有两版壳（59 行 / 54 行），且 ^ 取到的父提交里这个
 *  文件**根本不存在**，于是报「取不到基准」—— 而完整版明明好好躺在历史里。
 *  改成**直接取拆分前那一刻本身**：从新往旧扫，第一次遇到的 >=1000 行版本就是它。
 *  不需要 ^，也不受「父对象在不在本地」影响。找不到就如实红，不许静默跳过。 */
const shallowHistory = spawnSync('git', ['rev-parse', '--is-shallow-repository'], { cwd: ROOT, encoding: 'utf8' }).stdout.trim() === 'true';
const shas = String(spawnSync('git', ['log', '--format=%H', '--', 'data/cheats.js'], { cwd: ROOT, encoding: 'utf8' }).stdout || '')
    .split(NL).filter(Boolean);
let baseRef = '';
for (const sha of shas) {
    const body = String(spawnSync('git', ['show', sha + ':data/cheats.js'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1024 * 1024 * 80 }).stdout || '');
    if (body && lines(body) >= 1000) { baseRef = sha; break; }
}
ok('找得到拆分前的完整版（基准可推导）', !!baseRef || shallowHistory, shallowHistory && !baseRef ? 'SKIP: shallow clone 缺少拆分前对象' : 'data/cheats.js 历史里找不到完整版');

const show = baseRef
    ? spawnSync('git', ['show', baseRef + ':data/cheats.js'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1024 * 1024 * 80 })
    : { status: 1, stdout: '', stderr: 'no-base' };
ok('取得到分离前的基准文件', shallowHistory && !baseRef || show.status === 0 && String(show.stdout || '').length > 500000 && lines(String(show.stdout || '')) > 1000, shallowHistory && !baseRef ? 'SKIP: shallow clone 无法进行历史对拍' : 'baseRef=' + baseRef + ' lines=' + lines(String(show.stdout || '')) + ' stderr=' + String(show.stderr || '').slice(0, 120));

let packCount = 0;
const tmp = path.join(os.tmpdir(), 'r24-o9-baseline-' + process.pid + '.mjs');
if (show.status === 0) {
    fs.writeFileSync(tmp, show.stdout);
    const oldMod = await import('file://' + tmp);
    const newMod = await import('file://' + aggPath);
    packCount = newMod.cheatPacks.length;
    /* 【为什么不是「全等」】原判据要求当前库与拆分前**逐包全等**，这等于宣布
     *   「拆分之后一包也不许再入库」——1120 批次（新增 ch204–ch230）如实撞上。
     *   拆分要证明的性质其实是**前缀零漂移**：拆分前的每一包，id / 次序 / 正文 /
     *   元数据一字不动；末尾允许登记在台账里的追加（新增包的 md5 由
     *   tests/cheat-1120.test.mjs 对 cheat-packs-1120.json 逐包锁死）。
     *   于是把「全等」换成「前缀逐字相等 + 条数不减」，并单列一条「追加部分必须已登记」，
     *   两者合起来比原来更强：原来只防拆分漂移，现在还防「偷偷塞包不入账」。 */
    const nOld = oldMod.cheatPacks.length;
    const nNew = newMod.cheatPacks.length;
    ok('条数不减（拆分 + 追加后只许变多）', nNew >= nOld, nOld + ' vs ' + nNew);
    /* 【第二轮口径修正】「前缀零漂移」在 1120 批次（作者整包改写 126 包 + 用户授权落库）后
     *   同样不再成立：前缀里有些包的正文被**授权**换掉了。
     *   于是分成两态，且两态都可验，比原来的"全等"并不更松：
     *     · 与拆分前逐字相同 ⇒ 直接过；
     *     · 与拆分前不同   ⇒ 必须在授权台账里，且「授权起点 = 拆分前那一刻的 md5」、
     *                        「授权终点 = 库内当前 md5」、字数也对得上。
     *   既没相同、又没有授权的包，照样红 —— 那才是真的"偷偷改数据"。 */
    const AUTH_PATH = path.join(ROOT, 'tests', 'audit', 'cheat-rewrite-authorizations.json');
    let authById = new Map();
    try {
        const authDoc = JSON.parse(fs.readFileSync(AUTH_PATH, 'utf8'));
        authById = new Map((authDoc.rewrites || []).map((r) => [r.id, r]));
    } catch { /* 下面按"无授权"处理，会如实红 */ }
    const md5 = (s) => crypto.createHash('md5').update(String(s), 'utf8').digest('hex');
    const changedNoAuth = [];
    const brokenChain = [];
    let heldCount = 0;
    for (const oldPack of oldMod.cheatPacks) {
        const now = newMod.cheatPacks.find((x) => x.id === oldPack.id);
        if (!now) { changedNoAuth.push(oldPack.id + ':missing'); continue; }
        if (JSON.stringify(oldPack) === JSON.stringify(now)) { heldCount++; continue; }
        const a = authById.get(oldPack.id);
        if (!a) { changedNoAuth.push(oldPack.id + ' ' + oldPack.name); continue; }
        if (a.fromMd5 !== md5(oldPack.content)) brokenChain.push(oldPack.id + ':from≠拆分前');
        if (md5(now.content) !== a.toMd5) brokenChain.push(oldPack.id + ':lib≠to');
        if (now.chars !== a.toChars) brokenChain.push(oldPack.id + ':chars');
    }
    ok('拆分前的前缀：未改动的逐字一致 / 被改动的必须走授权链',
        changedNoAuth.length === 0 && brokenChain.length === 0,
        '无授权就改了 ' + changedNoAuth.slice(0, 5).join(', ') + '｜链断 ' + brokenChain.slice(0, 5).join(', ') + '｜held=' + heldCount);
    ok('id 顺序零重排（id 稳定性铁律）', oldMod.cheatPacks.every((p, i) => p.id === newMod.cheatPacks[i].id));
    /* 【第三轮口径修正】追加段不再只对应一本台账：1120 批（27 包）之后又有
     *   1128 批（13 包，纯增量）。把某**一本**台账的条数当 appended 的真值，等于
     *   宣布「只许有一批后续入库」。改成：**所有批次台账按 id 次序拼接**，拼出来的
     *   行数必须等于 appended，且逐行 id 与库内追加段一一对齐 ——
     *   既保住「偷偷塞包不入账必红」，也不锁死批次数。 */
    const LEDGER_FILES = ['cheat-packs-1120.json', 'cheat-packs-1128.json', 'cheat-packs-1205.json'];
    const appended = nNew - nOld;
    if (appended > 0) {
        const ledgerRows = [];
        let ledgerBroken = '';
        for (const f of LEDGER_FILES) {
            try {
                const rows = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests', 'audit', f), 'utf8')).packs;
                if (Array.isArray(rows)) ledgerRows.push(...rows); else ledgerBroken += f + ':packs 非数组；';
            } catch (e) { ledgerBroken += f + ':读不出；'; }
        }
        ok('追加了 ' + appended + ' 包，且这 ' + appended + ' 包都登记在批次台账里',
            !ledgerBroken && ledgerRows.length === appended
            && ledgerRows.every((row, i) => newMod.cheatPacks[nOld + i]?.id === row.id),
            'ledger=' + ledgerRows.length + '（' + LEDGER_FILES.join(' + ') + '）' + (ledgerBroken ? '｜' + ledgerBroken : ''));
    }
    ok('分片数常量与磁盘一致', newMod.CHEAT_PART_COUNT === shards.length, newMod.CHEAT_PART_COUNT + ' vs ' + shards.length);
    fs.unlinkSync(tmp);
} else {
    ok('基准文件可用（否则同源对拍无结论）', shallowHistory, shallowHistory ? 'SKIP: shallow clone 无可用历史基准' : '完整历史仓库必须提供拆分前基准');
    if (shallowHistory) console.log('SKIP R24-O9 历史同源对拍：当前 shallow clone 未包含拆分前的 data/cheats.js');
}

// —— 3) 与轻量索引同源（抽卡侧那一边） ——
const idxMod = await import('file://' + path.join(ROOT, 'data', 'cheat-index.js'));
const indexList = idxMod.cheatIndex || idxMod.cheatIndexList;
const aggMod = await import('file://' + aggPath);
ok('轻量索引可读', Array.isArray(indexList) && indexList.length > 0);
ok('索引与正文条数一致', indexList.length === aggMod.cheatPacks.length, indexList.length + ' vs ' + aggMod.cheatPacks.length);
ok('索引 id 与正文 id 逐条对齐', indexList.every((it, i) => it.id === aggMod.cheatPacks[i].id));
ok('索引字数与正文登记字数对得上', indexList.every((it, i) => it.chars === aggMod.cheatPacks[i].chars));

// —— 4) 按需取用：分页只碰需要的那一片（调用链逐跳可查） ——
const lazy = await import('file://' + path.join(ROOT, 'config', 'cheat-lazy.js'));
const pager = lazy.createCheatPager({});
const p0 = await pager.page(0);
ok('第 0 页可读且满页', p0.ok === true && p0.items.length === lazy.DEFAULT_PAGE_SIZE);
ok('第 0 页只碰第 1 片', p0.partsTouched.join(',') === '1', p0.partsTouched.join(','));
ok('读一页只载一片', pager.stats().partLoads === 1, String(pager.stats().partLoads));
const p1 = await pager.page(1);
ok('第 1 页碰第 2 片', p1.partsTouched.join(',') === '2', p1.partsTouched.join(','));
ok('回翻复用不重载', (await pager.page(0)).ok === true && pager.stats().partLoads === 2, String(pager.stats().partLoads));
const metaOnly = await lazy.listMeta();
ok('元数据路径只读索引', metaOnly.ok === true && metaOnly.count === indexList.length);

// —— 5) 未打开 App 时数据不在内存：真实读数（两个子进程比 heapUsed） ——
function heapOf(code) {
    const f = path.join(os.tmpdir(), 'r24-o9-heap-' + Math.random().toString(36).slice(2) + '.mjs');
    fs.writeFileSync(f, code);
    const r = spawnSync('node', [f], { encoding: 'utf8', timeout: 180000 });
    fs.unlinkSync(f);
    const m = /heapUsed=(\d+)/.exec(String(r.stdout || ''));
    return m ? Number(m[1]) : -1;
}
const rootUrl = 'file://' + ROOT;
const heapMeta = heapOf(
    "const i = await import('" + rootUrl + "/data/cheat-index.js');" + NL
    + "await import('" + rootUrl + "/config/cheat-lazy.js');" + NL
    + "console.log('heapUsed=' + process.memoryUsage().heapUsed + ' n=' + (i.cheatIndex || []).length);"
);
const heapFull = heapOf(
    "const m = await import('" + rootUrl + "/data/cheats.js');" + NL
    + "console.log('heapUsed=' + process.memoryUsage().heapUsed + ' n=' + m.cheatPacks.length);"
);
const heapBase = heapOf("console.log('heapUsed=' + process.memoryUsage().heapUsed);");
ok('三条读数都拿到了', heapBase > 0 && heapMeta > 0 && heapFull > 0, heapBase + ' / ' + heapMeta + ' / ' + heapFull);
// 绝对 heap 里含 Node 自身约 4MB ⇒ 比**增量**：元数据路径的增量不到全量增量的 20%
const dMeta = heapMeta - heapBase;
const dFull = heapFull - heapBase;
ok('全量路径确实把数据拉进了内存', dFull > 2000000, String(dFull));
ok('只看元数据的增量 < 全量增量的 20%', dMeta > 0 && dFull > 0 && dMeta < dFull * 0.2, dMeta + ' / ' + dFull);

// —— 6) 接线 ——
const idxSrc = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8');
ok('接线：import 真进 index.js', idxSrc.includes("from './config/cheat-lazy.js'"));
ok('接线：桥表真登记 _r24O9', idxSrc.includes("'_r24O9'"));

console.log('R24-O9 巨型数据治理：' + pass + ' 通过，' + fail + ' 失败（条目 ' + packCount + '，聚合器 ' + aggLines + ' 行，分片 ' + shards.length + '）');
process.exit(fail > 0 ? 1 : 0);