/* ============================================================
 * tests/apps-keyboard-predict-face.test.mjs — R27-O15 判据（13 条）
 *
 * 前提第 5 次被改写：计划原文写「键位预览」，实测这个 App 里**根本没有键位数据**
 *   （keyboard-data.js 全篇是口癖联想，没有 key layout / 按键坐标）。
 *   所以这一片改做三件真缝：
 *     ① `没联想上：empty_query` —— 机器码直接印给用户，且码名本身就是错的
 *        （它真意是「没有一条以这个前缀开头」，不是「查询为空」）；
 *     ② 存储读不出时界面标签是「空档（还没联想）」—— 坏被显示成「还没试」；
 *     ③ 词表只出一条候选时，用户看不到另外几条为什么不中 / 是不是被 4 条上限截了。
 *   顺带修内核两枚错码：「重复」被报成 not_array、「词表满」被报成 too_long。
 *
 * 判据取向：
 *   ① 候选一律取内核 predictCandidates 的结果，本面只解释不重算（用恒等式钉死）；
 *   ② 三态必须分清：storage_bad ≠ empty ≠ candidates；
 *   ③ 截断档单列（命中了但超出 4 条上限），不许当成「不命中」；
 *   ④ 认不出的码自曝。
 * ============================================================ */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
    PREDICT_STATE, rejectText, addRejectText, faceOf, headLineOf,
    shadowOf, shadowSummaryOf, rowText, KB_LIMITS
} from '../apps/keyboard/predict-face.js';
import { KB_REJECT, predictCandidates } from '../apps/keyboard/keyboard-data.js';
import { KeyboardApp } from '../apps/keyboard/keyboard-app.js';

const code = readFileSync(new URL('../apps/keyboard/predict-face.js', import.meta.url), 'utf8');
const prof = (list) => ({ slangs: list });

test('① 内核每一枚拒绝码都翻得出人话，且 empty_query 不照码名翻成「查询为空」', () => {
    for (const k of Object.keys(KB_REJECT)) {
        const r = rejectText(KB_REJECT[k]);
        assert.equal(r.ok, true, '内核码必须翻得出：' + KB_REJECT[k]);
        assert.ok(r.text.length > 0, '译文不许为空：' + KB_REJECT[k]);
    }
    const eq = rejectText('empty_query');
    assert.match(eq.text, /没有一条口癖以这个前缀开头/);
    assert.ok(!/查询为空|空的查询/.test(eq.text), 'empty_query 的真意不是「查询为空」');
});

test('② 认不出的码自曝', () => {
    const r = rejectText('brand_new_code');
    assert.equal(r.ok, false);
    assert.match(r.text, /未识别/);
    assert.equal(rejectText('').ok, true, '空码不算错（正常成功路径）');
});

test('③ 存储读不出 ≠ 还没联想（旧界面把这两件事显示成同一个标签）', () => {
    const bad = faceOf(false, []);
    const idle = faceOf(true, []);
    assert.equal(bad.state, PREDICT_STATE.STORAGE_BAD);
    assert.equal(idle.state, PREDICT_STATE.EMPTY);
    assert.notEqual(bad.label, idle.label);
    assert.match(bad.label, /存储读不出/);
    assert.match(bad.note, /不是「还没联想」/);
    assert.equal(faceOf(true, ['a']).state, PREDICT_STATE.CANDIDATES);
    /* 存储坏 + 有候选：仍然报存储坏（先说明底座，再说候选） */
    assert.equal(faceOf(false, ['a']).state, PREDICT_STATE.STORAGE_BAD);
    assert.match(headLineOf(false, [], prof(['x'])), /存储读不出/);
});

test('④ 候选恒等于内核返回值（本面绝不重算候选）', () => {
    const table = ['好呀', '好的', '好啦', '好惨', '好吃', '别的'];
    const sh = shadowOf('好', prof(table));
    const kernel = predictCandidates('好', prof(table));
    assert.deepEqual(sh.candidates, kernel.candidates, '候选必须逐字等于内核输出');
    assert.deepEqual(sh.rows.filter((r) => r.shown).map((r) => r.slang), kernel.candidates, 'shown 行必须与候选同序同数');
    assert.equal(sh.candidates.length, KB_LIMITS.maxCandidates);
});

test('⑤ 被 4 条上限截掉的那条要单列，不许记成「不命中」', () => {
    const sh = shadowOf('好', prof(['好呀', '好的', '好啦', '好惨', '好吃']));
    assert.equal(sh.tableSize, 5);
    assert.equal(sh.hits, 5);
    assert.equal(sh.candidates.length, 4);
    assert.equal(sh.cut, 1);
    assert.equal(sh.truncated, true);
    const cutRow = sh.rows.find((r) => r.cut);
    assert.equal(cutRow.hit, true);
    assert.equal(cutRow.shown, false);
    assert.match(rowText(cutRow), /超出 4 条上限/);
    assert.match(shadowSummaryOf(sh), /1 条被 4 条上限截掉/);
    /* 没越过上限时不许报截断 */
    assert.equal(shadowOf('', prof(['a', 'b'])).cut, 0);
});

test('⑥ 一条都不中：说「没有一条以它开头」，并把不中的条数报出来', () => {
    const sh = shadowOf('zzz', prof(['笨蛋', '才没有', '听好了']));
    assert.equal(sh.hits, 0);
    assert.deepEqual(sh.candidates, []);
    assert.equal(sh.reject.code, 'empty_query');
    const sum = shadowSummaryOf(sh);
    assert.match(sum, /命中 0 条/);
    assert.match(sum, /3 条都不以它开头/);
    /* 「一条都没中」这件事，人话版由 reject 码那一句承担（flash 上就是这个），
     * 汇总句负责报数 —— 两句都不许退化成「没找到」。 */
    assert.match(sh.reject.text, /没有一条口癖以这个前缀开头/);
    assert.ok(!/没找到/.test(sum + sh.reject.text));
});

test('⑦ 空表 / 表坏 / 前缀太长各有各的说法，不许统一成「没找到」', () => {
    const empty = shadowOf('x', prof([]));
    assert.equal(empty.tableOk, true);
    assert.equal(empty.tableSize, 0);
    assert.match(shadowSummaryOf(empty), /口癖表是空的/);

    const broken = shadowOf('x', { slangs: '笨蛋' });
    assert.equal(broken.tableOk, false);
    assert.match(shadowSummaryOf(broken), /口癖表读不出/);

    const long = shadowOf('x'.repeat(KB_LIMITS.maxDraftLen + 1), prof(['xx']));
    assert.equal(long.reject.code, 'too_long');
    assert.match(long.reject.text, /2000|太长/);

    const sums = [shadowSummaryOf(empty), shadowSummaryOf(broken), shadowSummaryOf(long)];
    assert.equal(new Set(sums).size, 3, '三种情形必须三句话');
});

test('⑧ 大小写按内核口径归一（startsWith + toLowerCase），不另立一套', () => {
    const sh = shadowOf('HE', prof(['Hello', 'hello!', 'world']));
    assert.deepEqual(sh.candidates, predictCandidates('HE', prof(['Hello', 'hello!', 'world'])).candidates);
    assert.equal(sh.hits, 2);
    const spaced = shadowOf('  笨  ', prof(['笨蛋']));
    assert.equal(spaced.normalized, '笨', '前缀要 trim');
    assert.equal(spaced.hits, 1);
});

test('⑨ 加不进词表：重复 / 满表 / 空 各说各的，且核对内核码是否同意', () => {
    const list = ['笨蛋', '才没有'];
    const dup = addRejectText(KB_REJECT.duplicate, '笨蛋', list);
    assert.equal(dup.code, 'duplicate');
    assert.match(dup.text, /已经在词表里/);
    assert.equal(dup.agrees, true, '内核现在真会报 duplicate');

    const blank = addRejectText(KB_REJECT.notString, '   ', list);
    assert.equal(blank.code, 'not_string');
    assert.match(blank.text, /不能是空的/);

    const full = addRejectText(KB_REJECT.tableFull, '新的', new Array(KB_LIMITS.maxProfile).fill('x'));
    assert.equal(full.code, 'table_full');
    assert.match(full.text, /词表满了/);
    assert.equal(full.agrees, true);
});

test('⑩ 内核两枚错码已修：重复报 duplicate、满表报 table_full（不再蹭 not_array / too_long）', () => {
    const app = new KeyboardApp({}, { get: () => null, set: () => true });
    const first = app.addSlang('笨蛋');
    assert.equal(first.ok, false, '默认词表里已有「笨蛋」');
    assert.equal(first.reason, KB_REJECT.duplicate, '重复必须是 duplicate，不是 not_array');
    const added = app.addSlang('新词');
    assert.equal(added.ok, true);
    for (let i = 0; i < KB_LIMITS.maxProfile; i++) app.addSlang('填' + i);
    assert.equal(app.profile.slangs.length, KB_LIMITS.maxProfile);
    const full = app.addSlang('再来一条');
    assert.equal(full.ok, false);
    assert.equal(full.reason, KB_REJECT.tableFull, '满表必须是 table_full，不是 too_long');
    /* too_long 仍然只用于草稿超长 */
    assert.equal(app.saveDraft('x'.repeat(KB_LIMITS.maxDraftLen + 1)).reason, KB_REJECT.tooLong);
});

test('⑪ 行级说明三态互不相同，且异常档单独存在', () => {
    const texts = [rowText({ shown: true }), rowText({ cut: true }), rowText({}), rowText({ hit: true })];
    assert.equal(new Set(texts).size, 4, '进候选 / 被截 / 不命中 / 命中却没进候选，四句话');
    assert.match(texts[0], /进了候选/);
    assert.match(texts[1], /上限/);
    assert.match(texts[2], /不以前缀开头/);
    assert.match(texts[3], /异常/);
});

test('⑫ 只读：本面不碰 storage / 不写回执 / 不改传进来的表', () => {
    assert.ok(!/storage\s*\./.test(code), '不许读 storage');
    assert.ok(!/writeReceipt|localStorage/.test(code), '不许写回执');
    assert.ok(!/\.splice\(|\.sort\(|\.reverse\(/.test(code), '不许就地改数组');
    assert.ok(!/window\.|document\./.test(code), '纯函数面不碰 DOM');
    const table = ['笨蛋'];
    shadowOf('笨', prof(table));
    assert.deepEqual(table, ['笨蛋']);
});

test('⑬ 上限常量取自内核，不另立一套', () => {
    assert.equal(KB_LIMITS.maxCandidates, 4);
    assert.equal(KB_LIMITS.maxProfile, 64);
    assert.equal(shadowOf('', prof(['a'])).limit, KB_LIMITS.maxCandidates);
});