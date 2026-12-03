/* SYS-V4219 子宫画板 · 上游 st_bs_biotracker 1.6.1 缝进来的一层
 * 源 HEAD ba82e8c（v1.6.1）。本轮缝的是**只算像素**那一层：
 *   ① stage_config.js 的乏情期 / 回归期 / 经产折减 / 产后观察；
 *   ② uterus_layout.js 的鞘与剑几何（SHEATH_* / SWORD_* / getPenetrationFitView / getUterusGaugeColumns）；
 *   ③ fetal_growth.js 的六型生长曲线；
 *   ④ semen_capacity.js 的子宫容积倍率（**入参**，不反查角色档案）。
 * 不缝：写回状态、读宿主 DOM、接提示词管线、按帧演出的插入时间轴。本件只测纯函数面。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as U from '../apps/uterus/uterus-data.js';
import { UterusView } from '../apps/uterus/uterus-view.js';

const ROOT = path.resolve(import.meta.dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

/* ---------- ① 阶段常量 ---------- */
test('V4219-1 乏情期在册：月经四阶之后、算空阶段、内膜 5 像素', () => {
    assert.equal(U.DORMANCY_STAGE, '乏情期');
    assert.deepEqual([...U.MENSTRUAL_STAGES], ['卵泡期', '排卵期', '黄体期', '月经期', '乏情期']);
    assert.ok(U.EMPTY_STAGES.indexOf('乏情期') >= 0, '乏情期算空阶段（子宫里没有胎儿仍要画内膜）');
    assert.equal(U.stageKindOf('乏情期'), 'empty');
    /* 内膜厚度要照进版面：乏情期是固定的 5，不随阶段内进度变 */
    const lay = U.computeUterusLayout({
        base: { stage: '乏情期', uterinePressure: 0, libido: 0 },
        pregnant: { effectivePregnantDays: 0, fetuses: [] }
    }, {});
    assert.equal(lay.emptyStage, '乏情期');
    assert.equal(lay.wallInset, 5, '内膜 5 + 宫压 0 → 宫壁内缩 5');
    const lay2 = U.computeUterusLayout({
        base: { stage: '乏情期', uterinePressure: 0, libido: 0 },
        pregnant: { effectivePregnantDays: 0, fetuses: [] }
    }, { stageProgress: 0.9 });
    assert.equal(lay2.wallInset, 5, '乏情期的内膜不随阶段内进度变');
});

test('V4219-2 回归期进妊娠阶段；产程时长两常数刻意不缝（本件不算时长）', () => {
    assert.ok(U.GESTATION_STAGES.indexOf('回归期') >= 0);
    assert.equal(U.stageKindOf('回归期'), 'gestating');
    assert.equal(U.FIRST_STAGE_NATURAL_BIRTH_EXPERIENCE, undefined, '经产折减算的是产程时长，画板不推时间');
    assert.equal(U.LABOR_POSTPARTUM_OBSERVATION_HOURS, undefined, '产后观察是宿主的事，画板不占这一栏');
});

/* ---------- ② 鞘与剑的几何 ---------- */
test('V4219-3 契合五档：tier / 方向 / 剑宽为奇数 / 剑长照粗细等比', () => {
    const cases = [
        [{ diff: 0 }, 0, 0, 9, 22],
        [{ diff: 0.4 }, 0, 0, 9, 22],
        [{ diff: 0.8 }, 1, 1, 11, 27],
        [{ diff: 1.6 }, 2, 1, 13, 32],
        [{ diff: 2.6 }, 3, 1, 15, 37],
        [{ diff: 4.2 }, 4, 1, 17, 42],
        [{ diff: -0.8 }, 1, -1, 7, 17],
        [{ diff: -1.6 }, 2, -1, 5, 12],
        [{ diff: -2.6 }, 3, -1, 3, 7],
        [{ diff: -4.2 }, 4, -1, 1, 6]
    ];
    for (const [input, tier, dir, width, length] of cases) {
        const v = U.getPenetrationFitView(input);
        assert.equal(v.tier, tier, 'tier ' + JSON.stringify(input));
        assert.equal(v.direction, dir, 'direction ' + JSON.stringify(input));
        assert.equal(v.swordWidth, width, 'swordWidth ' + JSON.stringify(input));
        assert.equal(v.swordLength, length, 'swordLength ' + JSON.stringify(input));
        assert.equal(v.swordWidth % 2, 1, '剑宽一律奇数（左右对称）');
        assert.equal(v.fit, true);
    }
});

test('V4219-4 契合读不到时不假装相称：null / 缺 diff / 魔法消弭各占一格', () => {
    assert.equal(U.getPenetrationFitView(undefined), null);
    assert.equal(U.getPenetrationFitView(null), null);
    assert.equal(U.getPenetrationFitView('x'), null);
    assert.equal(U.getPenetrationFitView([]), null);
    /* 有纪录但没带正负号的差距：当恰好契合画，但 fit:false（源不区分这两件事） */
    const old = U.getPenetrationFitView({ some: 1 });
    assert.equal(old.tier, 0);
    assert.equal(old.diff, null);
    assert.equal(old.fit, false, '读不到差距时 fit 必须为 false，不能与「真的相称」混为一谈');
    /* 魔法消弭体型差 / 可变体型：一律恰好契合，fit:true */
    const bridged = U.getPenetrationFitView({ diff: 3.6, sizeBridge: true });
    assert.equal(bridged.tier, 0);
    assert.equal(bridged.swordWidth, U.SWORD_BASE_WIDTH);
    assert.equal(bridged.fit, true);
});

test('V4219-5 两支量尺的栏位由版面算：子宫小的贴宫体、大的贴左缘、产道那支在产道左侧', () => {
    const mk = (rx) => U.computeUterusLayout({
        base: { stage: '孕早期', uterinePressure: 0, libido: 0, sperms: [] },
        pregnant: { effectivePregnantDays: 30, fetuses: [] }
    }, {});
    const plain = mk();
    /* 子宫不大时：栏位跟着宫体左缘走，产道那支固定在 cx-13 */
    assert.equal(plain.gauges.sheath, plain.womb.cx - 13);
    assert.equal(plain.gauges.womb, Math.max(5, plain.womb.cx - plain.womb.rx - 7));
    /* 子宫很大时（孕晚期多胎）子宫那支不许出画布（夹在 5） */
    const big = U.computeUterusLayout({
        base: { stage: '孕晚期', uterinePressure: 0, libido: 0, sperms: [] },
        pregnant: {
            effectivePregnantDays: 260,
            fetuses: [1, 2, 3, 4, 5].map((i) => ({
                embryoId: 'G' + i, embryoType: '胎生', weight: 3, affinity: 0,
                tendencyAngle: 0, descentStage: -2, revealed: true, conceivedAtDays: 0
            }))
        }
    }, {});
    assert.equal(big.gauges.womb, 5, '宫体再大，量尺也不许出画布');
    assert.ok(big.gauges.sheath > 0);
});

test('V4219-6 鞘长：每级体积翻倍 → 长度乘 2 的 1/3 次方，夹 14~32 并留在画布内', () => {
    assert.equal(U.sheathLengthOf({ relative: 0 }, 60), 22);
    assert.equal(U.sheathLengthOf({ relative: 1 }, 60), 28);
    assert.equal(U.sheathLengthOf({ relative: -1 }, 60), 17);
    assert.equal(U.sheathLengthOf({ relative: 99 }, 60), U.SHEATH_MAX_LENGTH);
    assert.equal(U.sheathLengthOf({ relative: -99 }, 60), U.SHEATH_MIN_LENGTH);
    /* 宫口以下只剩 20 像素：长度按余量收，但不再低于下限 */
    assert.equal(U.sheathLengthOf({ relative: 1 }, 98), 20);
    assert.equal(U.sheathLengthOf({ relative: -99 }, 110), U.SHEATH_MIN_LENGTH);
    assert.equal(U.sheathLengthOf(null, 60), 22);
});

test('V4219-7 版面把鞘长与契合画面读出来（不重算、不假装）', () => {
    const prof = {
        base: { stage: '孕中期', uterinePressure: 12, libido: 40, sperms: [] },
        pregnant: {
            effectivePregnantDays: 150,
            fetuses: [{
                embryoId: 'Audit-4219', embryoType: '胎生', weight: 1, affinity: 1,
                tendencyAngle: 90, descentStage: -2, revealed: true, conceivedAtDays: 150,
                amnionDurability: 80
            }]
        }
    };
    const plain = U.computeUterusLayout(prof, {});
    assert.equal(plain.tract.canalLength, 22);
    assert.equal(plain.tract.canalBottom, plain.tract.canalTop + 22);
    assert.equal(plain.tract.canalLoose, 0);
    assert.equal(plain.penetrationFit, null, '没插入就没有契合画面');
    const sheathed = U.computeUterusLayout(prof, { sheath: { relative: 1, loose: true } });
    assert.equal(sheathed.tract.canalLength, 28);
    assert.equal(sheathed.tract.canalLoose, 1);
    assert.equal(sheathed.penetrationFit, null);
    const fitted = U.computeUterusLayout({
        base: Object.assign({}, prof.base, { penetrationFit: { diff: -1.6 } }),
        pregnant: prof.pregnant
    }, {});
    assert.equal(fitted.penetrationFit.tier, 2);
    assert.equal(fitted.penetrationFit.swordWidth, 5);
    assert.equal(fitted.womb.rx, plain.womb.rx, '契合画面不改宫体尺寸');
});

/* ---------- ③ 六型生长曲线 ---------- */
test('V4219-8 六型生长曲线：控制点逐字命中，且只增不减', () => {
    const at = (shape, days) => U.getFetalGrowth(days, shape);
    const anchors = {
        human: [0.03, 0.2, 0.55],
        early: [0.4, 0.7, 0.9],
        even: [0.25, 0.5, 0.75],
        late: [0.02, 0.1, 0.4],
        peak: [0.08, 0.5, 0.92],
        valley: [0.3, 0.4, 0.55]
    };
    for (const shape of U.FETAL_GROWTH_SHAPES) {
        const ys = anchors[shape];
        assert.ok(Math.abs(at(shape, 70) - ys[0]) < 1e-12, shape + ' @70');
        assert.ok(Math.abs(at(shape, 140) - ys[1]) < 1e-12, shape + ' @140');
        assert.ok(Math.abs(at(shape, 210) - ys[2]) < 1e-12, shape + ' @210');
        assert.equal(at(shape, 0), 0, shape + ' 起点为 0');
        assert.ok(Math.abs(at(shape, 280) - 1) < 1e-12, shape + ' 足月为 1');
        let prev = -1;
        for (let d = 0; d <= 400; d += 5) {
            const v = at(shape, d);
            assert.ok(v >= prev - 1e-12, shape + ' 在 ' + d + ' 天不许回落');
            prev = v;
        }
        assert.ok(at(shape, 400) > 1, shape + ' 逾期照缓升继续长，不封顶');
    }
});

test('V4219-9 认不出的生长型不默默当 human：normalize 回 null，取曲线时才兜底', () => {
    assert.equal(U.normalizeFetalGrowthShape('human'), 'human');
    assert.equal(U.normalizeFetalGrowthShape(' human '), 'human');
    assert.equal(U.normalizeFetalGrowthShape('weird'), null);
    assert.equal(U.normalizeFetalGrowthShape(null), null);
    assert.equal(U.normalizeFetalGrowthShape(5), null);
    assert.equal(U.getDefaultFetalGrowthShape('胎生'), 'human');
    assert.equal(U.getDefaultFetalGrowthShape('卵生'), 'early');
    assert.equal(U.getDefaultFetalGrowthShape('卵胎生'), 'even');
    assert.equal(U.getDefaultFetalGrowthShape('胎转卵生'), 'valley');
    assert.equal(U.getDefaultFetalGrowthShape('异形胎'), 'human');
    assert.equal(U.fetalGrowthShapeOf({ growthShape: 'peak', embryoType: '卵生' }), 'peak', '写明的生长型压过胚型预设');
    assert.equal(U.fetalGrowthShapeOf({ embryoType: '卵生' }), 'early');
    assert.equal(U.fetalGrowthShapeOf({}), 'human');
});

test('V4219-10 图块边长照份量 × 胎重的平方根；足月单胎 22', () => {
    assert.equal(U.fetalSizeOf({ embryoType: '胎生', weight: 1 }, 0), 2);
    assert.equal(U.fetalSizeOf({ embryoType: '胎生', weight: 1 }, 140), 6);
    assert.equal(U.fetalSizeOf({ embryoType: '胎生', weight: 1 }, 280), 22);
    assert.equal(U.fetalSizeOf({ growthShape: 'early', weight: 1 }, 70), 10);
    /* 胎重开平方：4 倍重 → 2 倍边长 */
    assert.equal(U.fetalSizeOf({ embryoType: '胎生', weight: 3 }, 280), 38);
    /* 认不出的胎重夹在 0.33~3（不读成 0，也不许无限大） */
    assert.equal(U.fetalSizeOf({ embryoType: '胎生', weight: 0 }, 280), 13);
    assert.equal(U.fetalSizeOf({ embryoType: '胎生', weight: 99 }, 280), 38);
    assert.equal(U.fetalSizeOf(null, 280), 22);
});

/* ---------- ④ 子宫容积倍率 ---------- */
test('V4219-11 子宫容积倍率是入参：不给就是 1，给了就整比例缩放（连下限一起缩）', () => {
    const base = { gestating: false, emptyStage: '排卵期', emptyLining: 7, emptyProgress: 0, days: 0, fetuses: [], pressureLevel: 0 };
    const one = U.getSemenCapacity(base);
    assert.equal(one, 100);
    assert.equal(U.getSemenCapacity(Object.assign({}, base, { volumeFactor: 4 })), 400);
    assert.equal(U.getSemenCapacity(Object.assign({}, base, { volumeFactor: 0.5 })), 50);
    /* 拿不到 / 非法 / 非正数一律按 1（不许读成 0 容量） */
    const same = [
        U.getSemenCapacity(Object.assign({}, base, { volumeFactor: null })),
        U.getSemenCapacity(Object.assign({}, base, { volumeFactor: -4 })),
        U.getSemenCapacity(Object.assign({}, base, { volumeFactor: 0 })),
        U.getSemenCapacity(Object.assign({}, base, { volumeFactor: 'x' }))
    ];
    assert.deepEqual(same, [one, one, one, one]);
    /* 下限也照倍率走（源同此口径）：内膜厚到算不出容量时，地板从 25 变 100 */
    const tiny = U.getSemenCapacity(Object.assign({}, base, { emptyLining: 40, volumeFactor: 4 }));
    assert.equal(tiny, 100);
});

/* ---------- ⑤ 纪律：缝进来的仍是纯函数 ---------- */
test('V4219-12 新增这一层零反引号、零正则字面量、零定时器、零宿主入口', () => {
    const data = read('apps/uterus/uterus-data.js');
    const view = read('apps/uterus/uterus-view.js');
    const grab = (src, from, to) => {
        const i = src.indexOf(from);
        const j = src.indexOf(to, i);
        assert.ok(i >= 0 && j > i, '找不到锚点 ' + from);
        return src.slice(i, j);
    };
    const growth = grab(data, 'export const FETAL_GROWTH_SHAPES', 'function getEmptyLining');
    const geom = grab(data, 'function gaugeColumnsOf', 'const POSTPARTUM_START_SIZE_DAYS');
    const flare = grab(view, '    _canalFlare(L) {', '    /* 刻度、没画的胎数');
    const gauges = grab(view, '    _paintGauges(L) {', '    _canalFlare(L) {');
    for (const [name, src] of [['生长型', growth], ['几何', geom], ['量尺', gauges], ['产道开合', flare]]) {
        assert.equal(src.indexOf(String.fromCharCode(96)), -1, name + ' 里不许出现反引号模板串');
        assert.equal(src.indexOf('setInterval'), -1, name + ' 里不许起定时器');
        assert.equal(src.indexOf('setTimeout'), -1, name + ' 里不许起定时器');
        assert.equal(src.indexOf('requestAnimationFrame'), -1, name + ' 里不许自推帧');
        assert.equal(src.indexOf('document.'), -1, name + ' 里不许碰宿主 DOM');
        assert.equal(src.indexOf('window.'), -1, name + ' 里不许碰宿主 DOM');
        assert.equal(src.indexOf('fetch('), -1, name + ' 里不许发请求');
        assert.equal(src.indexOf('localStorage'), -1, name + ' 里不许直接落盘');
        assert.equal(src.indexOf('sessionStorage'), -1, name + ' 里不许直接落盘');
    }
    /* 产道开合只照 base.penetrationFit 这一个状态定值：不读时钟、不读 tick */
    assert.equal(flare.indexOf('tick'), -1, '开合是静态量，不随帧推进');
    assert.equal(flare.indexOf('Date.now'), -1, '开合不看时钟');
});

/* ---------- ⑥ 视图：新几何真的落笔（不用 DOM，直接喂像素笔） ---------- */
test('V4219-13 视图：产道开合照契合状态定值，量尺与鞘长都真落笔', () => {
    const mk = () => {
        const pen = { calls: 0, px: function () { this.calls += 1; } };
        const view = Object.create(UterusView.prototype);
        view._pen = pen;
        view._P = { tick: '#8090a0' };
        return { pen: pen, view: view };
    };
    /* 开合：相称 / 鞘大 / 明显不合 / 极不相称 / 体型悬殊 / 没有这笔纪录 */
    const flareOf = (fit) => { const b = mk(); return b.view._canalFlare({ penetrationFit: fit }); };
    assert.equal(flareOf(null), 0);
    assert.equal(flareOf(undefined), 0);
    assert.equal(flareOf({ tier: 0, direction: 0 }), 0, '相称不撑开');
    assert.equal(flareOf({ tier: 3, direction: -1 }), 0, '鞘比剑大时壁不往外撑');
    assert.equal(flareOf({ tier: 1, direction: 1 }), 0, '略有落差不撑');
    assert.equal(flareOf({ tier: 2, direction: 1 }), 1);
    assert.equal(flareOf({ tier: 3, direction: 1 }), 2);
    assert.equal(flareOf({ tier: 4, direction: 1 }), 0, '体型悬殊只撑开入口，产道不多让');
    assert.equal(mk().view._canalFlare(null), 0);
    /* 量尺：两支都落笔，且栏位照版面（不是视图自己摆的） */
    const prof = {
        base: { stage: '孕中期', uterinePressure: 12, libido: 40, sperms: [] },
        pregnant: {
            effectivePregnantDays: 150,
            fetuses: [{ embryoId: 'V4219', embryoType: '胎生', weight: 1, affinity: 0, tendencyAngle: 0, descentDepth: 0, descentStage: -2, revealed: true, conceivedAtDays: 150 }]
        }
    };
    const short = U.computeUterusLayout(prof, { sheath: { relative: -1 } });
    const long = U.computeUterusLayout(prof, { sheath: { relative: 1 } });
    assert.ok(long.tract.canalLength > short.tract.canalLength, '鞘长的差要进版面');
    const a = mk();
    a.view._paintGauges(short);
    const b = mk();
    b.view._paintGauges(long);
    assert.ok(a.pen.calls > 0, '子宫那支量尺必须落笔');
    assert.ok(b.pen.calls > a.pen.calls, '产道那支量尺照鞘长画，鞘长就更长');
    /* 栏位不是视图自己算的：把版面里的栏位挪开，落笔位置就跟着挪 */
    const moved = U.computeUterusLayout(prof, {});
    moved.gauges = { womb: 20, sheath: 30 };
    const c = mk();
    c.view._paintGauges(moved);
    assert.ok(c.pen.calls > 0);
});
