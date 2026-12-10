/* ============================================================
 * tests/apps-investigation-board-face.test.mjs — R28-BO2 判据（侦探案板六件）
 * 判据取向：空正文不是线索 · 同 id 不覆盖 · 板外不夹 · 自连/重复各有名字 ·
 *   悬空线索结不了案 · 归档即只读 · 回执带摘要与计数。
 * ============================================================ */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    BOARD_VERSION, CLUE_SOURCES, BOARD_BOUNDS, emptyBoardState, normalizeClue, normalizeBoardState,
    addClue, moveClue, linkClues, danglingClues, closeCase, archiveCase, boardRows, investigationBoardSelfCheck
} from '../apps/investigation/investigation-board-face.js';
test('自检无问题', () => {
    const r = investigationBoardSelfCheck();
    assert.deepEqual(r.problems, []);
    assert.equal(r.ok, true);
    assert.match(r.line, /案板：2 条线索 · 1 条连线/);
});
test('常量：来源五档、板面有界', () => {
    assert.equal(BOARD_VERSION, 1);
    assert.deepEqual([...CLUE_SOURCES], ['wechat', 'album', 'wallet', 'memo', 'other']);
    assert.equal(Object.isFrozen(CLUE_SOURCES), true);
    assert.deepEqual({ ...BOARD_BOUNDS }, { minX: 0, minY: 0, maxX: 1000, maxY: 1000 });
    assert.equal(Object.isFrozen(BOARD_BOUNDS), true);
});
test('空白案板说不出线索数（不是零条结论）', () => {
    const empty = emptyBoardState();
    assert.deepEqual(empty.clues, []);
    assert.equal(empty.closed, null);
    assert.equal(empty.archived, null);
    assert.equal(boardRows(empty).line, '案板：还没有一条线索');
});
test('线索录入：id 自动递增、位置缺省为原点', () => {
    const a = addClue(emptyBoardState(), { text: '账单一笔', source: 'wallet', at: 10 });
    assert.equal(a.ok, true);
    assert.equal(a.clue.id, 'c1');
    assert.equal(a.clue.source, 'wallet');
    assert.equal(a.clue.at, 10);
    assert.equal(a.clue.x, 0);
    assert.equal(a.clue.y, 0);
    assert.equal(a.downgraded, false);
    const b = addClue(a.state, { text: '第二条', source: 'album' });
    assert.equal(b.clue.id, 'c2');
    assert.equal(b.state.clues.length, 2);
});
test('空正文不是线索，状态一个字节都不动', () => {
    const r = addClue(emptyBoardState(), { text: '   ', source: 'memo' });
    assert.equal(r.ok, false);
    assert.equal(r.reason, 'empty-text');
    assert.equal(r.clue, null);
    assert.equal(r.state.clues.length, 0);
});
test('认不出的来源记 other 并标 downgraded', () => {
    const r = addClue(emptyBoardState(), { text: '口头听来的', source: 'hearsay' });
    assert.equal(r.ok, true);
    assert.equal(r.clue.source, 'other');
    assert.equal(r.downgraded, true);
    assert.equal(r.reason, 'source-unknown');
});
test('同 id 再录一次是 duplicate-id，不覆盖旧线索', () => {
    const first = addClue(emptyBoardState(), { id: 'x1', text: '原始那条', source: 'memo' });
    const again = addClue(first.state, { id: 'x1', text: '后来的那条', source: 'memo' });
    assert.equal(again.ok, false);
    assert.equal(again.reason, 'duplicate-id');
    assert.equal(again.state.clues.length, 1);
    assert.equal(again.state.clues[0].text, '原始那条');
});
test('拖拽：板内落点被记住', () => {
    const state = addClue(emptyBoardState(), { id: 'c1', text: '线索', source: 'memo' }).state;
    const moved = moveClue(state, 'c1', 120, 80);
    assert.equal(moved.ok, true);
    assert.equal(moved.clue.x, 120);
    assert.equal(moved.clue.y, 80);
    assert.equal(moved.state.clues[0].x, 120);
});
test('拖到板外是 out-of-bounds，不静默夹到边界', () => {
    const state = addClue(emptyBoardState(), { id: 'c1', text: '线索', source: 'memo' }).state;
    const far = moveClue(state, 'c1', 5000, 80);
    assert.equal(far.ok, false);
    assert.equal(far.reason, 'out-of-bounds');
    assert.equal(far.state.clues[0].x, 0);
    const bad = moveClue(state, 'c1', '左边', 80);
    assert.equal(bad.reason, 'bad-coordinates');
    assert.equal(moveClue(state, 'nope', 1, 1).reason, 'not-found');
});
test('连线记住关系，四条边界各有名字', () => {
    let state = addClue(emptyBoardState(), { id: 'c1', text: '一', source: 'memo' }).state;
    state = addClue(state, { id: 'c2', text: '二', source: 'memo' }).state;
    const ok = linkClues(state, 'c1', 'c2', 'contradicts');
    assert.equal(ok.ok, true);
    assert.deepEqual(ok.link, { from: 'c1', to: 'c2', relation: 'contradicts' });
    assert.equal(linkClues(state, 'c1', 'c1').reason, 'self-link');
    assert.equal(linkClues(state, 'c1', 'c9').reason, 'not-found');
    assert.equal(linkClues(state, '', 'c2').reason, 'bad-endpoints');
    assert.equal(linkClues(ok.state, 'c1', 'c2', 'contradicts').reason, 'duplicate-link');
});
test('同两端换个关系是另一条线，不算重复', () => {
    let state = addClue(emptyBoardState(), { id: 'c1', text: '一', source: 'memo' }).state;
    state = addClue(state, { id: 'c2', text: '二', source: 'memo' }).state;
    state = linkClues(state, 'c1', 'c2', 'supports').state;
    const second = linkClues(state, 'c1', 'c2', 'contradicts');
    assert.equal(second.ok, true);
    assert.equal(second.state.links.length, 2);
});
test('悬空线索逐个点名', () => {
    let state = addClue(emptyBoardState(), { id: 'c1', text: '一', source: 'memo' }).state;
    state = addClue(state, { id: 'c2', text: '二', source: 'memo' }).state;
    state = addClue(state, { id: 'c3', text: '三', source: 'memo' }).state;
    assert.deepEqual(danglingClues(state), ['c1', 'c2', 'c3']);
    const linked = linkClues(state, 'c1', 'c2', 'related');
    assert.deepEqual(danglingClues(linked.state), ['c3']);
});
test('结案：结论必填、线索至少两条', () => {
    const state = addClue(emptyBoardState(), { id: 'c1', text: '孤证', source: 'memo' }).state;
    const noVerdict = closeCase(state, { verdict: '  ' });
    assert.equal(noVerdict.reason, 'no-verdict');
    const tooFew = closeCase(state, { verdict: '结论' });
    assert.equal(tooFew.reason, 'too-few-clues');
    assert.equal(tooFew.receipt, null);
});
test('悬空线索结不了案，缺的那几条点名', () => {
    let state = addClue(emptyBoardState(), { id: 'c1', text: '一', source: 'memo' }).state;
    state = addClue(state, { id: 'c2', text: '二', source: 'memo' }).state;
    state = addClue(state, { id: 'c3', text: '三', source: 'memo' }).state;
    state = linkClues(state, 'c1', 'c2', 'related').state;
    const r = closeCase(state, { verdict: '结论' });
    assert.equal(r.ok, false);
    assert.equal(r.reason, 'dangling-clues');
    assert.deepEqual(r.dangling, ['c3']);
    assert.equal(r.state.closed, null);
});
test('结案回执带条数、连线数与确定性摘要', () => {
    let state = addClue(emptyBoardState(), { id: 'c1', text: '账单', source: 'wallet' }).state;
    state = addClue(state, { id: 'c2', text: '聊天', source: 'wechat' }).state;
    state = linkClues(state, 'c1', 'c2', 'contradicts').state;
    const closed = closeCase(state, { verdict: '他当晚不在公司', at: 99 });
    assert.equal(closed.ok, true);
    assert.deepEqual(closed.receipt, {
        kind: 'close', at: 99, verdict: '他当晚不在公司',
        clueCount: 2, linkCount: 1, digest: closed.receipt.digest
    });
    assert.match(closed.receipt.digest, /^d-\d+-/);
    assert.equal(closed.state.closed.clueCount, 2);
    const again = closeCase(closed.state, { verdict: '再结一次' });
    assert.equal(again.reason, 'already-closed');
});
test('摘要只随线索与连线变，重复结不了也改不了它', () => {
    const build = () => {
        let s = addClue(emptyBoardState(), { id: 'c1', text: '账单', source: 'wallet' }).state;
        s = addClue(s, { id: 'c2', text: '聊天', source: 'wechat' }).state;
        return linkClues(s, 'c1', 'c2', 'contradicts').state;
    };
    const one = closeCase(build(), { verdict: '甲', at: 1 });
    const two = closeCase(build(), { verdict: '乙', at: 2 });
    assert.equal(one.receipt.digest, two.receipt.digest);
    let other = addClue(emptyBoardState(), { id: 'c1', text: '账单', source: 'wallet' }).state;
    other = addClue(other, { id: 'c2', text: '另一句', source: 'wechat' }).state;
    other = linkClues(other, 'c1', 'c2', 'contradicts').state;
    assert.notEqual(closeCase(other, { verdict: '丙' }).receipt.digest, one.receipt.digest);
});
test('没结案不能归档', () => {
    const state = addClue(emptyBoardState(), { id: 'c1', text: '一', source: 'memo' }).state;
    const r = archiveCase(state, 100);
    assert.equal(r.ok, false);
    assert.equal(r.reason, 'not-closed');
    assert.equal(r.state.archived, null);
});
test('归档带回执，且之后一切写操作都是 archived', () => {
    let state = addClue(emptyBoardState(), { id: 'c1', text: '一', source: 'memo' }).state;
    state = addClue(state, { id: 'c2', text: '二', source: 'memo' }).state;
    state = linkClues(state, 'c1', 'c2', 'related').state;
    state = closeCase(state, { verdict: '结案', at: 99 }).state;
    const archived = archiveCase(state, 100);
    assert.equal(archived.ok, true);
    assert.deepEqual(archived.receipt, {
        kind: 'archive', at: 100, digest: state.closed.digest, clueCount: 2
    });
    assert.equal(archived.state.archived.at, 100);
    assert.equal(addClue(archived.state, { text: '归档后加一条' }).reason, 'archived');
    assert.equal(moveClue(archived.state, 'c1', 10, 10).reason, 'archived');
    assert.equal(linkClues(archived.state, 'c1', 'c2', 'new').reason, 'archived');
    assert.equal(closeCase(archived.state, { verdict: 'x' }).reason, 'archived');
    assert.equal(archiveCase(archived.state, 101).reason, 'archived');
});
test('案板行数：位置、来源、连了几条、悬空标记', () => {
    let state = addClue(emptyBoardState(), { id: 'c1', text: '账单', source: 'wallet' }).state;
    state = addClue(state, { id: 'c2', text: '聊天', source: 'wechat' }).state;
    state = addClue(state, { id: 'c3', text: '孤证', source: 'memo' }).state;
    state = moveClue(state, 'c1', 40, 60).state;
    state = linkClues(state, 'c1', 'c2', 'contradicts').state;
    const board = boardRows(state);
    assert.equal(board.rows.length, 3);
    assert.deepEqual(board.rows[0], {
        id: 'c1', text: '账单', source: 'wallet', x: 40, y: 60, degree: 1, dangling: false
    });
    assert.equal(board.rows[2].dangling, true);
    assert.equal(board.links.length, 1);
    assert.equal(board.closed, '');
    assert.equal(board.archived, false);
    assert.equal(board.line, '案板：3 条线索 · 1 条连线 · 悬空 1 条');
});
test('结案与归档写进同一行读数', () => {
    let state = addClue(emptyBoardState(), { id: 'c1', text: '一', source: 'memo' }).state;
    state = addClue(state, { id: 'c2', text: '二', source: 'memo' }).state;
    state = linkClues(state, 'c1', 'c2', 'related').state;
    state = closeCase(state, { verdict: '是他', at: 9 }).state;
    assert.equal(boardRows(state).line, '案板：2 条线索 · 1 条连线 · 已结案（是他）');
    state = archiveCase(state, 10).state;
    assert.equal(boardRows(state).line, '案板：2 条线索 · 1 条连线 · 已结案（是他） · 已归档（只读）');
});
test('归一：脏线索与脏连线被丢弃，状态可重放', () => {
    assert.equal(normalizeClue(null), null);
    assert.equal(normalizeClue({ id: 'x' }), null);
    assert.equal(normalizeClue({ text: 'y' }), null);
    const state = normalizeBoardState({
        clues: [
            { id: 'a', text: '好的', source: 'WALLET', x: '10', y: '20' },
            { id: 'a', text: '同 id 第二条' },
            { id: 'b', text: '' },
            { id: '', text: '没 id' }
        ],
        links: [
            { from: 'a', to: 'a' },
            { from: 'a', to: 'b' },
            { from: 'a', to: 'b' }
        ],
        closed: { verdict: '' },
        archived: { at: '30' }
    });
    assert.equal(state.clues.length, 1);
    assert.equal(state.clues[0].source, 'wallet');
    assert.equal(state.clues[0].x, 10);
    assert.equal(state.links.length, 1);
    assert.equal(state.closed, null);
    assert.equal(state.archived.at, 30);
    assert.deepEqual(normalizeBoardState(state), state);
});