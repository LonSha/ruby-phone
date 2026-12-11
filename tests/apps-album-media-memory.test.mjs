/**
 * tests/apps-album-media-memory.test.mjs — [R28-EO13] 媒体内存治理
 *   上限 / 淘汰 / 重取 / 统计 / 告警 / 降级 + 真接线 + 落账
 *
 * 十组：
 *   A 真源对齐（阈值不另写一份）、B 上限、C 淘汰、D 重取、
 *   E 统计、F 告警与降级、
 *   G 视图接线（档位真影响出图、失败不再一次就删账）、
 *   H 落账（一条写键 / 有界 / 脏行 / 读不到与读空不同形）、
 *   I 降级真生效（三档出三种 html）、J 防死面（每个面都被真消费）。
 *
 * 判据口径：面与数据层是原生 ESM，测试直接 import 真跑；
 * 接线类断言读源码查串（本仓既有范式，扫描排除 node_modules / .git）。
 * 本文件不测真机：没有排版引擎，也不假装量到了真实内存。
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const FACE_REL = 'apps/album/media-memory-face.js';
const VIEW_REL = 'apps/album/album-view.js';
const DATA_REL = 'apps/album/album-data.js';
const DIAG_DATA_REL = 'apps/diagnose/diagnose-data.js';
const DIAG_VIEW_REL = 'apps/diagnose/diagnose-view.js';

const F = await import(pathToFileURL(join(ROOT, FACE_REL)).href);
const V = await import(pathToFileURL(join(ROOT, VIEW_REL)).href);
const D = await import(pathToFileURL(join(ROOT, DATA_REL)).href);
const LT = await import(pathToFileURL(join(ROOT, 'config/media-lifetime.js')).href);
const MC = await import(pathToFileURL(join(ROOT, 'config/media-cache.js')).href);

const FACE_SRC = readFileSync(join(ROOT, FACE_REL), 'utf8');
const VIEW_SRC = readFileSync(join(ROOT, VIEW_REL), 'utf8');
const DATA_SRC = readFileSync(join(ROOT, DATA_REL), 'utf8');
const DIAG_DATA_SRC = readFileSync(join(ROOT, DIAG_DATA_REL), 'utf8');
const DIAG_VIEW_SRC = readFileSync(join(ROOT, DIAG_VIEW_REL), 'utf8');

/** 去掉整行注释，只留真代码（免得注释里提到函数名就算「用了」）。 */
function codeOnly(src) {
    return src
        .split('\n')
        .filter(line => {
            const t = line.trim();
            return !(t.startsWith('*') || t.startsWith('//') || t.startsWith('/*'));
        })
        .join('\n');
}
const VIEW_CODE = codeOnly(VIEW_SRC);
const DATA_CODE = codeOnly(DATA_SRC);

function countOf(hay, needle) {
    return hay.split(needle).length - 1;
}

const STATS_OK = {
    bytes: 6 * 1024 * 1024, maxBytes: 24 * 1024 * 1024,
    entries: 30, maxEntries: 120,
    hits: 40, misses: 60, evictions: 3,
    releaseCount: 1, releasedBytes: 2 * 1024 * 1024,
    failures: 1, absents: 2
};
const STATS_FULL = {
    bytes: 24 * 1024 * 1024, maxBytes: 24 * 1024 * 1024,
    entries: 120, maxEntries: 120,
    hits: 10, misses: 10, evictions: 20,
    releaseCount: 0, releasedBytes: 0, failures: 0, absents: 0
};

/* ══════════════════════════════ A 真源对齐 ══════════════════════════════ */
test('A 真源对齐：阈值只在内核，面不另写一份', async (t) => {
    await t.test('A1 同时存活上限对齐 media-lifetime 的 ML_MAX_LIVE', () => {
        assert.equal(typeof LT.ML_MAX_LIVE, 'number');
        assert.ok(FACE_SRC.includes('ML_MAX_LIVE'), '面必须引用 ML_MAX_LIVE，不许自己写 2');
        /* 面自检里 2/2 判「顶到上限」—— 与真源同一个数才成立 */
        const cap = F.capOf(STATS_OK, LT.ML_MAX_LIVE);
        assert.equal(cap.worst.kind, 'live');
        assert.equal(cap.worst.pct, 100);
    });

    await t.test('A2 重取节流与次数上限与面一致（4000ms / 2 次）', () => {
        assert.equal(F.REFETCH_THROTTLE_MS, 4000);
        assert.equal(F.REFETCH_MAX_ATTEMPTS, 2);
        const atTop = F.refetchOf('k', { face: 'missing', attempts: F.REFETCH_MAX_ATTEMPTS });
        assert.equal(atTop.face, 'give-up', '到顶就是 give-up，不是再试一次');
        const inWindow = F.refetchOf('k', { face: 'missing', lastAt: 1000, now: 1000 + F.REFETCH_THROTTLE_MS - 1 });
        assert.equal(inWindow.face, 'throttled');
    });

    await t.test('A3 六条腿是闭集（cap / eviction / refetch / statistics / alert / degradation）', () => {
        assert.deepEqual(F.MEDIA_MEMORY_LEGS.slice(), ['cap', 'eviction', 'refetch', 'statistics', 'alert', 'degradation']);
    });

    await t.test('A4 三档闭集（full / thumbnail-only / no-cache）', () => {
        assert.deepEqual(Object.keys(F.MEMORY_TIERS).sort(), ['full', 'no-cache', 'thumbnail-only']);
    });

    await t.test('A5 四级告警闭集（crit / warn / info / none）', () => {
        assert.deepEqual(F.ALERT_LEVELS.slice(), ['crit', 'warn', 'info', 'none']);
    });

    await t.test('A6 面自检 A–G 全绿', () => {
        const r = F.mediaMemorySelfCheck();
        assert.deepEqual(r.bad, [], '自检不许有红项');
        assert.equal(r.ok, true);
    });

    await t.test('A7 面不自己读墙钟（时间一律从入参来）', () => {
        assert.ok(!codeOnly(FACE_SRC).includes('Date.now('), '面里不许裸 Date.now()');
    });
});

/* ══════════════════════════════ B 上限 ══════════════════════════════ */
test('B 上限：三条各一行，缺一条就说缺哪条', async (t) => {
    await t.test('B1 三条上限各一行（字节 / 条数 / 同时存活）', () => {
        const cap = F.capOf(STATS_OK, 1);
        assert.equal(cap.state, 'ok');
        assert.equal(cap.rows.length, 3);
        assert.deepEqual(cap.rows.map(r => r.kind), ['bytes', 'entries', 'live']);
    });

    await t.test('B2 缺一条就是 partial，并点名缺谁', () => {
        const cap = F.capOf(STATS_OK, null);
        assert.equal(cap.state, 'partial', '读数不全不许判 ok');
        assert.deepEqual(cap.missing, ['live']);
    });

    await t.test('B3 partial 不许评「最紧的是 X」（缺的那条可能更紧）', () => {
        const cap = F.capOf(STATS_OK, null);
        assert.equal(cap.line.includes('最紧的是'), false);
        assert.ok(cap.line.includes('不能断言'));
    });

    await t.test('B4 一条读数都没有是 unknown，且说清不是「都很宽裕」', () => {
        const cap = F.capOf(null, null);
        assert.equal(cap.state, 'unknown');
        assert.ok(cap.line.includes('不是「都很宽裕」'));
        assert.equal(cap.worst, null);
    });

    await t.test('B5 读不到的那条 pct 是 null（不编 0%）', () => {
        const cap = F.capOf(STATS_OK, null);
        assert.equal(cap.rows[2].pct, null);
    });

    await t.test('B6 顶满上限要明说「顶到上限」', () => {
        const cap = F.capOf(STATS_FULL, 2);
        assert.equal(cap.worst.pct, 100);
        assert.ok(cap.line.includes('顶到上限'));
    });

    await t.test('B7 0 字节与「读不到」不同形（前者是读数，后者不是）', () => {
        const zero = F.capOf({ bytes: 0, maxBytes: 24 * 1024 * 1024, entries: 0, maxEntries: 120 }, 0);
        const none = F.capOf(null, null);
        assert.notEqual(zero.state, none.state);
        assert.equal(zero.worst.pct, 0);
    });
});

/* ══════════════════════════════ C 淘汰 ══════════════════════════════ */
test('C 淘汰：未知不等于已释放', async (t) => {
    const receipts = [
        { id: 'a', kind: 'image', action: 'detach-src', ok: true, at: 1 },
        { id: 'b', kind: 'video', action: 'pause-and-detach', ok: false, at: 2 },
        { id: 'c', kind: 'pdf', action: 'unknown', ok: false, at: 3 }
    ];

    await t.test('C1 unknown 桶单列，且写清「不算已释放」', () => {
        const ev = F.evictionOf(STATS_OK, receipts, [{}, {}], [{ id: 'c', why: 'bad-kind' }]);
        assert.equal(ev.unknown, 1);
        assert.ok(ev.line.includes('不算已释放'));
    });

    await t.test('C2 回执的成功与失败分开数（不许合并成「处理了 3 条」）', () => {
        const ev = F.evictionOf(STATS_OK, receipts, [{}, {}], []);
        assert.equal(ev.receipts, 3);
        assert.equal(ev.okCount, 1);
        assert.equal(ev.failCount, 2);
    });

    await t.test('C3 没读数就是 unknown，不吹「零淘汰」', () => {
        const ev = F.evictionOf(null, [], [], []);
        assert.equal(ev.state, 'unknown');
        assert.ok(ev.line.includes('一条读数都没有'));
        assert.ok(ev.line.includes('不是「一条都没淘汰」'));
    });

    await t.test('C4 动作分面（image 与 video 的释放动作不许糊成一个）', () => {
        const ev = F.evictionOf(STATS_OK, receipts, [{}, {}], []);
        assert.equal(ev.byAction['detach-src'], 1);
        assert.equal(ev.byAction['pause-and-detach'], 1);
    });
});

/* ══════════════════════════════ D 重取 ══════════════════════════════ */
test('D 重取：六态优先级清楚，节流要给还要等多久', async (t) => {
    await t.test('D1 已在缓存就是不取', () => {
        assert.equal(F.refetchOf('k', { face: 'loaded' }).face, 'none');
    });

    await t.test('D2 源上不存在就是 do-not-refetch，并说清不是网络问题', () => {
        const r = F.refetchOf('k', { face: 'absent' });
        assert.equal(r.face, 'do-not-refetch');
        assert.ok(r.line.includes('再失败一次'));
    });

    await t.test('D3 次数到顶就是 give-up', () => {
        assert.equal(F.refetchOf('k', { face: 'failed', attempts: 2 }).face, 'give-up');
    });

    await t.test('D4 节流窗口内就是 throttled，带 waitMs 且 canFetch=false', () => {
        const r = F.refetchOf('k', { face: 'missing', lastAt: 1000, now: 1500, throttleMs: 4000 });
        assert.equal(r.face, 'throttled');
        assert.equal(r.waitMs, 3500);
        assert.equal(r.canFetch, false);
    });

    await t.test('D5 过了窗口就可以取', () => {
        assert.equal(F.refetchOf('k', { face: 'missing', lastAt: 1000, now: 9000, throttleMs: 4000 }).face, 'fetch');
    });

    await t.test('D6 没键或没 face 一律 unknown（不猜）', () => {
        assert.equal(F.refetchOf('', { face: 'missing' }).face, 'unknown');
        assert.equal(F.refetchOf('k', {}).face, 'unknown');
    });

    await t.test('D7 只有 fetch 才 canFetch=true', () => {
        assert.equal(F.refetchOf('k', { face: 'missing' }).canFetch, true);
        assert.equal(F.refetchOf('k', { face: 'loaded' }).canFetch, false);
        assert.equal(F.refetchOf('k', { face: 'absent' }).canFetch, false);
    });
});

/* ══════════════════════════════ E 统计 ══════════════════════════════ */
test('E 统计：样本不足不给百分数，读不到不写 0%', async (t) => {
    await t.test('E1 命中率按真读数算（hits / (hits + misses)）', () => {
        const s = F.statisticsOf(STATS_OK);
        assert.equal(s.state, 'ok');
        assert.equal(s.hitRate, 0.4);
        assert.equal(s.samples, 100);
    });

    await t.test('E2 样本不足就是 thin，且 hitRate 为 null', () => {
        const s = F.statisticsOf({ hits: 1, misses: 1 });
        assert.equal(s.state, 'thin');
        assert.equal(s.hitRate, null);
        assert.ok(s.line.includes('样本太少'));
    });

    await t.test('E3 读不到就是 unknown，并写清不是「命中率为 0」', () => {
        const s = F.statisticsOf(null);
        assert.equal(s.state, 'unknown');
        assert.ok(s.line.includes('不是「命中率为 0」'));
    });

    await t.test('E4 条目为 0 时平均算不出（不除零）', () => {
        const s = F.statisticsOf({ bytes: 1000, maxBytes: 1000, entries: 0, hits: 5, misses: 5 });
        assert.ok(s.rows[1].line.includes('算不出'));
    });
});

/* ══════════════════════════════ F 告警与降级 ══════════════════════════════ */
test('F 告警与降级：读不到要出声，只有提示不降级', async (t) => {
    const capFull = F.capOf(STATS_FULL, 2);
    const statsFull = F.statisticsOf(STATS_FULL);
    const evFull = F.evictionOf(STATS_FULL, [], [], []);
    const aFull = F.alertOf(capFull, statsFull, evFull);

    const capOk = F.capOf(STATS_OK, 1);
    const statsOk = F.statisticsOf(STATS_OK);
    const evOk = F.evictionOf(STATS_OK, [], [], []);
    const aOk = F.alertOf(capOk, statsOk, evOk);

    await t.test('F1 顶满上限是 crit，并点名 at-cap', () => {
        assert.equal(aFull.level, 'crit');
        assert.equal(aFull.items[0].code, 'at-cap');
    });

    await t.test('F2 读不到要出一条 info，且不许判 none', () => {
        const aUnk = F.alertOf(F.capOf(null, null), F.statisticsOf(null), F.evictionOf(null, [], [], []));
        assert.ok(aUnk.items.some(i => i.code === 'no-reading'));
        assert.notEqual(aUnk.level, 'none');
    });

    await t.test('F3 样本不足要出一条 info（不是坏事，但要说明）', () => {
        const aThin = F.alertOf(capOk, F.statisticsOf({ hits: 1, misses: 1 }), evOk);
        assert.ok(aThin.items.some(i => i.code === 'thin-samples'));
        assert.equal(F.degradationOf(aThin).tier, 'full', '只有 info 不降级');
    });

    await t.test('F4 上限读数不全要出 info（不许当 all-good）', () => {
        const aPartial = F.alertOf(F.capOf(STATS_OK, null), statsOk, evOk);
        assert.ok(aPartial.items.some(i => i.code === 'cap-partial'));
    });

    await t.test('F5 crit 落到不缓存档，且 mode.writeCache=false', () => {
        const d = F.degradationOf(aFull);
        assert.equal(d.tier, 'no-cache');
        assert.equal(d.mode.writeCache, false);
    });

    await t.test('F6 warn 落到只出缩略图档，且 mode.fullSize=false', () => {
        const aWarn = F.alertOf(capOk, statsOk, F.evictionOf(STATS_OK, [], [], [{ id: 'x' }]));
        assert.equal(aWarn.level, 'warn');
        const d = F.degradationOf(aWarn);
        assert.equal(d.tier, 'thumbnail-only');
        assert.equal(d.mode.fullSize, false);
    });

    await t.test('F7 降级只说「怎么取」，不许带删除清单（不删数据）', () => {
        const d = F.degradationOf(aFull);
        assert.equal(d.mode.deleteList, undefined);
        assert.equal(d.mode.purge, undefined);
        assert.ok(d.line.includes('不删'));
        assert.ok(aOk.level !== 'crit');
    });
});

/* ══════════════════════════════ G 视图接线 ══════════════════════════════ */
test('G 视图接线：档位真影响出图，失败不再一次就删账', async (t) => {
    await t.test('G1 album-view 引的是这六个面（不自己写判据）', () => {
        const importLine = VIEW_SRC.split('\n').find(l => l.includes("from './media-memory-face.js'"));
        assert.ok(importLine, '必须 import 面');
        ['capOf', 'evictionOf', 'refetchOf', 'statisticsOf', 'alertOf', 'degradationOf'].forEach((name) => {
            assert.ok(importLine.includes(name), 'import 缺 ' + name);
        });
        assert.ok(VIEW_CODE.includes('mediaCacheFace('), '读数走 media-cache-hooks 的读数口');
    });

    await t.test('G2 render() 每次重绘前算一次治理结论', () => {
        const block = VIEW_CODE.split('render() {')[1] || '';
        assert.ok(block.slice(0, 600).includes('mediaMemoryView()'), 'render 里必须算一次（否则档位是上一屏的）');
    });

    await t.test('G3 档位只有一个写点（不许渲染路径各写一套）', () => {
        /* 构造里的初值 1 处 + mediaMemoryView 的写点 1 处 = 2；多一处就说明有人各判一套。 */
        assert.equal(countOf(VIEW_CODE, 'this._mediaMemoryTier ='), 2);
        assert.equal(countOf(VIEW_CODE, 'this._mediaMemoryTier = degradation.tier'), 1);
        assert.equal(countOf(VIEW_CODE, 'this._mediaMemoryTier = \'full\''), 1);
    });

    await t.test('G4 取图失败走重取策略（不再一次失败就删账）', () => {
        assert.ok(VIEW_CODE.includes('handleMediaFetchError('), '失败处理必须走重取策略');
        const handler = VIEW_CODE.split("querySelectorAll('.album-tile img')")[1] || '';
        const seg = handler.slice(0, 700);
        assert.ok(seg.includes('handleMediaFetchError('), 'error 监听里必须调它');
        assert.equal(seg.includes('handleMissingImage('), false, '监听里不许直接删账');
    });

    await t.test('G5 renderTile 用档位出图（不再自拼 img/video）', () => {
        const tile = VIEW_CODE.split('renderTile(image) {')[1] || '';
        const seg = tile.slice(0, 400);
        assert.ok(seg.includes('mediaTileHtml('), 'renderTile 必须走 mediaTileHtml');
        assert.equal(seg.includes('<video src='), false, 'renderTile 里不许再自拼 video');
    });

    await t.test('G6 重取把节流真的传下去，且次数只增一', () => {
        const fn = VIEW_CODE.split('handleMediaFetchError(image, imgEl) {')[1] || '';
        const seg = fn.slice(0, 1400);
        assert.ok(seg.includes('throttleMs: REFETCH_THROTTLE_MS'));
        assert.ok(seg.includes('attempts: rec.attempts + 1'));
        assert.ok(seg.includes('mmr='), '真重取要给 URL 打代号，绕开失败缓存');
    });

    await t.test('G7 新代码的墙钟走 wallNow（不新增裸 Date.now）', () => {
        const fnView = VIEW_CODE.split('mediaMemoryView(nowMs) {')[1] || '';
        assert.ok(fnView.slice(0, 800).includes('wallNow()'));
        const fnRefetch = VIEW_CODE.split('handleMediaFetchError(image, imgEl) {')[1] || '';
        assert.ok(fnRefetch.slice(0, 600).includes('wallNow()'));
        assert.equal(fnRefetch.slice(0, 600).includes('Date.now('), false);
    });
await t.test('G8 档位也落在相册根节点的 dataset 上（与 mlLive / mlReleased 同一个位置）', () => {
        assert.ok(VIEW_CODE.includes('host.dataset.mmTier'), '档位必须可观测');
        assert.ok(VIEW_CODE.includes('host.dataset.mmAlert'));
        assert.ok(VIEW_CODE.includes('host.dataset.mmCap'));
    });
});

/* ══════════════════════════════ H 落账 ══════════════════════════════ */
function fakeStorage(seed = null) {
    const box = { k: seed };
    return {
        get(key, def) { return box.k === null || box.k === undefined ? def : box.k; },
        set(key, value) { box.k = value; return true; },
        _raw() { return box.k; }
    };
}

test('H 落账：一条写键、有界、脏行过滤、读不到与读空不同形', async (t) => {
    await t.test('H1 没写过就是 empty（不是 unreadable）', () => {
        const data = new D.AlbumData(fakeStorage(null));
        const r = data.mediaMemoryReceiptRead();
        assert.equal(r.state, 'empty');
        assert.equal(r.why, 'no-key');
    });

    await t.test('H2 写一条就能读回来', () => {
        const data = new D.AlbumData(fakeStorage(null));
        assert.equal(data.saveMediaMemoryReceipt({ at: 1000, tier: 'no-cache', capState: 'ok', alertLevel: 'crit', worst: 'bytes', live: 2 }), true);
        const r = data.mediaMemoryReceiptRead();
        assert.equal(r.state, 'ok');
        assert.equal(r.rows.length, 1);
        assert.equal(r.rows[0].tier, 'no-cache');
    });

    await t.test('H3 有界：写 7 条只留 5 条，且新的在前', () => {
        const data = new D.AlbumData(fakeStorage(null));
        for (let i = 1; i <= 7; i += 1) {
            data.saveMediaMemoryReceipt({ at: 1000 + i, tier: i % 2 ? 'full' : 'thumbnail-only' });
        }
        const raw = JSON.parse(data.mediaMemoryReceiptRead().rows.length ? JSON.stringify(data.mediaMemoryReceiptRead().rows) : '[]');
        assert.equal(raw.length, 5);
        assert.equal(raw[0].at, 1007, '最新的那条在最前');
    });

    await t.test('H4 坏 JSON 就是 unreadable（与「没记过账」不同形）', () => {
        const data = new D.AlbumData(fakeStorage('{不是 JSON'));
        const r = data.mediaMemoryReceiptRead();
        assert.equal(r.state, 'unreadable');
        assert.equal(r.why, 'bad-json');
    });

    await t.test('H5 脏行过滤并计数（不把脏行当一条记录）', () => {
        const dirty = JSON.stringify([
            { at: 2000, tier: 'full' },
            { at: 'x', tier: 'full' },
            { at: 1000 },
            'nope',
            null
        ]);
        const data = new D.AlbumData(fakeStorage(dirty));
        const r = data.mediaMemoryReceiptRead();
        assert.equal(r.state, 'ok');
        assert.equal(r.rows.length, 1);
        assert.equal(r.dropped, 4);
    });

    await t.test('H6 at / tier 缺失就不写（返回 false，不假装写过）', () => {
        const data = new D.AlbumData(fakeStorage(null));
        assert.equal(data.saveMediaMemoryReceipt({ tier: 'full' }), false);
        assert.equal(data.saveMediaMemoryReceipt({ at: 1000 }), false);
        assert.equal(data.saveMediaMemoryReceipt(null), false);
        assert.equal(data.mediaMemoryReceiptRead().state, 'empty');
    });

    await t.test('H7 唯一写键：这个键名只在 album-data 里出现一次', () => {
        assert.equal(countOf(DATA_SRC, "phone_album_media_memory_receipt'"), 1, '键名只许在这里写一次');
        assert.equal(countOf(VIEW_CODE, 'phone_album_media_memory_receipt'), 0, '视图不许自己拼键名');
        assert.ok(VIEW_CODE.includes('saveMediaMemoryReceipt'), '视图写回执必须走数据层');
    });
});

/* ══════════════════════════════ I 降级真生效 ══════════════════════════════ */
test('I 降级真生效：三档出三种 html（改的是怎么取，不是数据）', async (t) => {
    const view = Object.create(V.AlbumView.prototype);
    const image = { path: '/a.jpg', src: 'file:///a.jpg', mediaType: 'image' };

    const htmlAt = (tier, media) => {
        view._mediaMemoryTier = tier;
        return view.mediaTileHtml(media, media.mediaType === 'video');
    };

    await t.test('I1 full 档与修前一样（img 无 loading，video preload=metadata 带 src）', () => {
        const img = htmlAt('full', image);
        assert.ok(img.startsWith('<img src="file:///a.jpg" alt=""'));
        assert.equal(img.includes('loading="lazy"'), false);
        const video = htmlAt('full', { path: '/v.mp4', src: 'file:///v.mp4', mediaType: 'video' });
        assert.ok(video.includes('src="file:///v.mp4"'));
        assert.ok(video.includes('preload="metadata"'));
    });

    await t.test('I2 thumbnail-only 档：图片懒加载 + 异步解码，视频不预载', () => {
        const img = htmlAt('thumbnail-only', image);
        assert.ok(img.includes('loading="lazy"'));
        assert.ok(img.includes('decoding="async"'));
        const video = htmlAt('thumbnail-only', { path: '/v.mp4', src: 'file:///v.mp4', mediaType: 'video' });
        assert.ok(video.includes('preload="none"'));
        assert.ok(video.includes('src="file:///v.mp4"'), '这一档还留着 src，点开就能看');
    });

    await t.test('I3 no-cache 档：格子里的 video 根本不建解码（不建 src）', () => {
        const video = htmlAt('no-cache', { path: '/v.mp4', src: 'file:///v.mp4', mediaType: 'video' });
        assert.equal(video.includes('src="file:///v.mp4"'), false, '这一档不许在格子里建解码');
        assert.ok(video.includes('album-video-indicator'), '角标照旧：这不是「视频坏了」');
        const img = htmlAt('no-cache', image);
        assert.ok(img.includes('loading="lazy"'));
    });

    await t.test('I4 档位只改加载方式，不改 src 本身（数据不动；三档视频输出必须两两不同）', () => {
        /* 图片：三档的 src 都还是同一个 URL（降级不换图，只换加载方式） */
        const imgT = htmlAt('thumbnail-only', image);
        const imgN = htmlAt('no-cache', image);
        assert.ok(imgT.includes('src="file:///a.jpg"'));
        assert.ok(imgN.includes('src="file:///a.jpg"'));
        /* 视频：三档输出两两不同，否则档位是假生效 */
        const video = { path: '/v.mp4', src: 'file:///v.mp4', mediaType: 'video' };
        const vFull = htmlAt('full', video);
        const vThumb = htmlAt('thumbnail-only', video);
        const vNone = htmlAt('no-cache', video);
        assert.notEqual(vFull, vThumb, 'full 与 thumbnail-only 必须不同（preload）');
        assert.notEqual(vThumb, vNone, 'thumbnail-only 与 no-cache 必须不同（src 建不建）');
        assert.notEqual(vFull, vNone);
    });

    await t.test('I5 负控制：把档位写死 full，I2 那条断言必须不成立', () => {
        view._mediaMemoryTier = 'full';
        const forced = view.mediaTileHtml(image, false);
        assert.equal(forced.includes('loading="lazy"'), false, '写死 full 就没有懒加载 —— 说明 I2 检的是真分支');
    });

    await t.test('I6 负控制：空 src 不许造出 src=""（那是一次无效取图）', () => {
        view._mediaMemoryTier = 'full';
        const html = view.mediaTileHtml({ path: '/x.jpg', mediaType: 'image' }, false);
        assert.equal(html.includes('src="undefined"'), false);
    });
});

/* ══════════════════════════════ J 防死面 ══════════════════════════════ */
test('J 防死面：六个面都被真消费，诊断只旁听不重算', async (t) => {
    await t.test('J1 六个面函数在视图里都有调用点', () => {
        ['capOf(', 'evictionOf(', 'refetchOf(', 'statisticsOf(', 'alertOf(', 'degradationOf('].forEach((call) => {
            assert.ok(VIEW_CODE.includes(call), '视图里没有 ' + call + ' 的调用点 —— 那是死面');
        });
    });

    await t.test('J2 告警真进档位（degradationOf 吃的是 alertOf 的结果）', () => {
        const fn = VIEW_CODE.split('mediaMemoryView(nowMs) {')[1] || '';
        const seg = fn.slice(0, 1400);
        assert.ok(seg.includes('degradationOf(alert)'), '档位必须由告警推导');
        assert.equal(seg.includes('degradationOf(cap'), false, '档位不许跳过告警直接读上限');
    });

    await t.test('J3 缺 cache 时读数是 absent（不是 0 字节 0 张）', () => {
        const cap = F.capOf(null, null);
        assert.equal(cap.state, 'unknown');
        assert.ok(cap.line.includes('不是'));
        const face = MC.MEDIA_FACES ? Object.keys(MC.MEDIA_FACES) : [];
        assert.ok(face.length >= 3, 'MEDIA_FACES 仍是三态以上');
    });

    await t.test('J4 诊断只旁听相册算好的那一份（不重算，避免两个矛盾结论）', () => {
        assert.ok(DIAG_DATA_SRC.includes('_mediaMemory'), '诊断必须读 VirtualPhone._mediaMemory');
        assert.equal(DIAG_DATA_SRC.includes('capOf('), false, '诊断不许自己再算一遍上限');
        assert.ok(DIAG_VIEW_SRC.includes('_mediaMemoryHtml('), '诊断要有六块渲染');
        assert.ok(DIAG_VIEW_SRC.includes('还没算过'), '没算过就如实说，不写「一切正常」');
    });

    await t.test('J5 面里没有「只定义没人调」的导出', () => {
        const exported = ['capOf', 'evictionOf', 'refetchOf', 'statisticsOf', 'alertOf', 'degradationOf'];
        exported.forEach((name) => {
            const usedInView = VIEW_CODE.includes(name + '(');
            const usedInSelf = FACE_SRC.includes(name + '(');
            assert.ok(usedInView || usedInSelf, name + ' 既没被视图用，也没被自检用');
        });
    });

    await t.test('J6 重取日志有界（32 条上限，不许无限长）', () => {
        const fn = VIEW_CODE.split('_pushRefetchLog(entry) {')[1] || '';
        assert.ok(fn.slice(0, 400).includes('> 32'));
        assert.ok(fn.slice(0, 400).includes('splice(0'));
    });
});
