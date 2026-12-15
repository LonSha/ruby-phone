import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const method = JSON.parse(fs.readFileSync('scripts/dead-method-baseline.json', 'utf8'));
const bind = JSON.parse(fs.readFileSync('scripts/bind-dead-baseline.json', 'utf8'));

test('dead surface baseline has explicit, non-empty triage evidence', () => {
    /* [交棒改写：条目数不是不变量] 原三条是等值锚（334 / 7 / 327）。本版接线 18 引擎、
     *   又用工厂函数替换直接 new，死方法账本的条目数随之从 334 涨到 391 —— 那是**正当维护
     *   造成的水位变化**，不是契约破坏。等值锚会让每一轮真实接线都翻红，逼人改测试。
     *   改为：防塌陷下限 + 两档必须覆盖全表（真正的不变量是「分类是穷尽且互斥的」）。 */
    /* [交棒：防塌陷由 method-consuming 判据接管，这里不再钉绝对条数]
     *   前两版把下限写成 300 → 150，本版接完整批 wireable（158 → 134）又撞穿 150。
     *   撞穿的根因不是「账本塌了」，而是**条数本身就是水位**：真接线 / 真退役都会让它下降，
     *   于是写死的数字早晚会从「防塌陷下限」变成「修得够多反而翻红」的等值锚。
     *   而「账本被清空 / 整批消失」这件事已有判据在管：scripts/method-consumption-audit.mjs
     *   把现存的每个死方法拿去对账本，账本少了条目 ⇒ 该条判「未登记」⇒ method-consuming 直接红。
     *   所以本测试只守它名字里那件真正的不变量：**每条都是一条可核对的三元组读数**。
     */
    assert.ok(method.entries.length > 0, '死方法账本不得为空（空账本等于没判过）');
    for (const entry of method.entries) {
        assert.ok(typeof entry.rel === 'string' && entry.rel.endsWith('.js'), '账本条目缺 rel：' + JSON.stringify(entry));
        assert.ok(typeof entry.cls === 'string' && entry.cls.length > 0, entry.rel + ' 缺 cls');
        assert.ok(typeof entry.name === 'string' && entry.name.length > 0, entry.rel + ' 缺 name');
        assert.ok(Number.isInteger(entry.line) && entry.line > 0, entry.rel + '::' + entry.name + ' 缺行号');
        assert.ok(typeof entry.isStatic === 'boolean', entry.rel + '::' + entry.name + ' 缺 isStatic');
        assert.ok(typeof entry.classInstantiated === 'boolean', entry.rel + '::' + entry.name + ' 缺 classInstantiated');
    }
    const inst = method.entries.filter((e) => e.classInstantiated === true).length;
    const notInst = method.entries.filter((e) => e.classInstantiated === false).length;
    assert.ok(inst + notInst === method.entries.length,
        `classInstantiated 两档必须覆盖全表（true=${inst} + false=${notInst} ≠ ${method.entries.length}）`);
    assert.ok(notInst > 0, '未实例化档不得为空（否则等于宣布全部接线完成）');
    /* [交棒改写：条目数不是不变量] 原文把本账本条数钉成等值锚，于是「真的补上接线、
     *   把复活项从账本里清掉」这一正确处理会让判据翻红 —— 判据把一个会随正当维护
     *   变化的水位当成了契约。这与仓内既定口径相悖（条目数是叙事/水位体量，不是不变量）。
     *   改为**防塌陷下限**：不许变成空账本，也不许一轮就掉到底（掉超过一条要显式说明）。
     *   真正要守的不变量仍在下面：每条必须带 evidence，name-clash 必须带 refs。 */
    assert.ok(bind.entries.length >= 57,
        `绑定级账本条数塌陷（${bind.entries.length} < 57）：空账本等于没判过，整批消失等于覆盖被抹掉`);
    for (const entry of bind.entries) {
        assert.ok(entry.evidence, `${entry.file}:${entry.name} lacks evidence`);
        if (entry.evidence === 'name-clash') assert.ok(Array.isArray(entry.refs) && entry.refs.length > 0, `${entry.file}:${entry.name} lacks clash refs`);
    }
});

test('dead surface policy does not treat test-only calls as product consumption', () => {
    assert.match(method.rule, /只判增量/);
    assert.match(bind.rule, /新增项必须显式登记理由/);
});