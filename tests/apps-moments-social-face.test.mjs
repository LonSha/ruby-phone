/* ============================================================
 * tests/apps-moments-social-face.test.mjs — R28-BO1 判据（朋友圈六件）
 * 判据取向：认不出的可见度按私密（不悄悄公开）· 删除不存在的 id 不是静默成功 ·
 *   点赞是开关不累加 · 看不到的帖子不能赞/评 · 往返稳定且脏数据报数。
 * ============================================================ */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    SOCIAL_VERSION, VISIBILITY, parseVisibility, emptySocialState, normalizePost, normalizeSocialState,
    visibleTo, publishSocial, removePost, toggleLike, addComment, feedFor,
    serializeSocial, restoreSocial, socialStats, momentsSocialSelfCheck
} from '../apps/moments/moments-social-face.js';
test('自检无问题', () => {
    const r = momentsSocialSelfCheck();
    assert.deepEqual(r.problems, []);
    assert.equal(r.ok, true);
});
test('三档可见度冻结，认不出的回空串', () => {
    assert.equal(SOCIAL_VERSION, 1);
    assert.deepEqual([...VISIBILITY], ['public', 'friends', 'private']);
    assert.equal(Object.isFrozen(VISIBILITY), true);
    assert.equal(parseVisibility('public'), 'public');
    assert.equal(parseVisibility(' friends '), 'friends');
    assert.equal(parseVisibility('朋友圈'), '');
    assert.equal(parseVisibility(null), '');
});
test('发布一条动态：id 递增、作者缺省为我、时间保留', () => {
    let state = emptySocialState();
    const a = publishSocial(state, { text: '下雨了', at: 100, visibility: 'public' });
    assert.equal(a.ok, true);
    assert.equal(a.post.id, 'p1');
    assert.equal(a.post.author, '我');
    assert.equal(a.post.at, 100);
    assert.equal(a.post.visibility, 'public');
    assert.deepEqual(a.post.likes, []);
    assert.deepEqual(a.post.comments, []);
    state = a.state;
    const b = publishSocial(state, { text: '第二句', at: 110, author: '阿明', visibility: 'friends', friends: ['我'] });
    assert.equal(b.post.id, 'p2');
    assert.equal(b.post.author, '阿明');
    assert.deepEqual(b.post.friends, ['我']);
    assert.equal(b.state.posts.length, 2);
});
test('空正文拒收且状态一个字节都不动', () => {
    const state = emptySocialState();
    const r = publishSocial(state, { text: '   ', visibility: 'public' });
    assert.equal(r.ok, false);
    assert.equal(r.reason, 'empty-text');
    assert.equal(r.post, null);
    assert.equal(r.state.posts.length, 0);
});
test('认不出的可见度落私密并如实标 downgraded', () => {
    const r = publishSocial(emptySocialState(), { text: '给谁看呢', visibility: '朋友圈' });
    assert.equal(r.ok, true);
    assert.equal(r.post.visibility, 'private');
    assert.equal(r.downgraded, true);
    assert.equal(r.reason, 'visibility-downgraded');
    assert.equal(r.post.friends.length, 0);
});
test('同 id 再发一次是 duplicate-id，不静默覆盖', () => {
    const first = publishSocial(emptySocialState(), { text: '一', id: 'fixed', visibility: 'public' });
    const again = publishSocial(first.state, { text: '二', id: 'fixed', visibility: 'public' });
    assert.equal(again.ok, false);
    assert.equal(again.reason, 'duplicate-id');
    assert.equal(again.state.posts.length, 1);
    assert.equal(again.state.posts[0].text, '一');
});
test('删除带回执并留墓碑', () => {
    const a = publishSocial(emptySocialState(), { text: '要删的', at: 100, visibility: 'public' });
    const b = publishSocial(a.state, { text: '留下的', at: 110, visibility: 'public' });
    const gone = removePost(b.state, a.post.id, 130);
    assert.equal(gone.ok, true);
    assert.deepEqual(gone.receipt, { kind: 'delete', id: 'p1', at: 130, remaining: 1 });
    assert.equal(gone.state.posts.length, 1);
    assert.equal(gone.state.posts[0].id, 'p2');
    assert.deepEqual(gone.state.tombstones, ['p1']);
    const stats = socialStats(gone.state);
    assert.equal(stats.deleted, 1);
});
test('删除不存在的 id 是 not-found，不是静默成功', () => {
    const state = publishSocial(emptySocialState(), { text: '在的', visibility: 'public' }).state;
    const r = removePost(state, 'p404', 130);
    assert.equal(r.ok, false);
    assert.equal(r.reason, 'not-found');
    assert.equal(r.receipt, null);
    assert.equal(r.state.posts.length, 1);
    assert.deepEqual(r.state.tombstones, []);
});
test('点赞是开关：点两次回到零，不累加成二', () => {
    const post = publishSocial(emptySocialState(), { text: '赞我', visibility: 'public' }).state;
    const on = toggleLike(post, 'p1', '阿明');
    assert.equal(on.ok, true);
    assert.equal(on.liked, true);
    assert.equal(on.likeCount, 1);
    const off = toggleLike(on.state, 'p1', '阿明');
    assert.equal(off.ok, true);
    assert.equal(off.liked, false);
    assert.equal(off.likeCount, 0);
    assert.deepEqual(off.state.posts[0].likes, []);
});
test('看不到的帖子不能点赞，空 actor 不记名', () => {
    const post = publishSocial(emptySocialState(), { text: '只给自己看', visibility: 'private' }).state;
    const hidden = toggleLike(post, 'p1', '阿明');
    assert.equal(hidden.ok, false);
    assert.equal(hidden.reason, 'not-visible');
    assert.equal(hidden.likeCount, 0);
    const nobody = toggleLike(post, 'p1', '   ');
    assert.equal(nobody.ok, false);
    assert.equal(nobody.reason, 'no-actor');
    const mine = toggleLike(post, 'p1', '我');
    assert.equal(mine.ok, true);
    assert.equal(mine.likeCount, 1);
});
test('评论带作者、正文与时间', () => {
    const post = publishSocial(emptySocialState(), { text: '来聊', at: 100, visibility: 'public' }).state;
    const r = addComment(post, 'p1', '阿明', '我也想去', 120);
    assert.equal(r.ok, true);
    assert.deepEqual(r.comment, { author: '阿明', text: '我也想去', at: 120 });
    assert.equal(r.state.posts[0].comments.length, 1);
    assert.equal(r.state.posts[0].comments[0].author, '阿明');
});
test('评论空正文与无作者各有各的拒收理由', () => {
    const post = publishSocial(emptySocialState(), { text: '来聊', visibility: 'public' }).state;
    assert.equal(addComment(post, 'p1', '阿明', '  ', 1).reason, 'empty-text');
    assert.equal(addComment(post, 'p1', '', '有话说', 1).reason, 'no-actor');
    assert.equal(addComment(post, 'p404', '阿明', '有话说', 1).reason, 'not-found');
});
test('看不到的帖子不能评论', () => {
    const post = publishSocial(emptySocialState(), { text: '私密', visibility: 'private' }).state;
    const r = addComment(post, 'p1', '阿明', '我看到了', 120);
    assert.equal(r.ok, false);
    assert.equal(r.reason, 'not-visible');
    assert.equal(r.state.posts[0].comments.length, 0);
});
test('公开档：陌生人也能看见', () => {
    const state = publishSocial(emptySocialState(), { text: '公开的', visibility: 'public' }).state;
    assert.equal(visibleTo(state.posts[0], '路人'), true);
    const feed = feedFor(state, '路人');
    assert.equal(feed.rows.length, 1);
    assert.equal(feed.hidden, 0);
});
test('好友档：只有名单里的好友与作者能看见', () => {
    const state = publishSocial(emptySocialState(), {
        text: '只给好友', visibility: 'friends', author: '阿明', friends: ['小雨']
    }).state;
    const post = state.posts[0];
    assert.equal(visibleTo(post, '小雨'), true);
    assert.equal(visibleTo(post, '路人'), false);
    assert.equal(visibleTo(post, '阿明'), true);
    assert.equal(visibleTo(post, ''), false);
});
test('私密档：只有作者看见', () => {
    const state = publishSocial(emptySocialState(), { text: '只给自己', visibility: 'private', author: '阿明' }).state;
    assert.equal(visibleTo(state.posts[0], '阿明'), true);
    assert.equal(visibleTo(state.posts[0], '我'), false);
    const feed = feedFor(state, '我');
    assert.equal(feed.rows.length, 0);
    assert.equal(feed.hidden, 1);
});
test('信息流不泄漏看不见那几条的赞与评论', () => {
    let state = publishSocial(emptySocialState(), { text: '公开', visibility: 'public', author: '阿明' }).state;
    state = publishSocial(state, { text: '私密', visibility: 'private', author: '阿明' }).state;
    state = toggleLike(state, 'p1', '我').state;
    state = addComment(state, 'p1', '我', '说一句', 10).state;
    state = toggleLike(state, 'p2', '阿明').state;
    state = addComment(state, 'p2', '阿明', '自己回自己', 11).state;
    const feed = feedFor(state, '我');
    assert.equal(feed.rows.length, 1);
    assert.equal(feed.hidden, 1);
    assert.equal(feed.rows[0].id, 'p1');
    assert.equal(feed.rows[0].likeCount, 1);
    assert.equal(feed.rows[0].liked, true);
    assert.equal(feed.rows[0].commentCount, 1);
    assert.deepEqual(feed.rows.map((r) => r.id), ['p1']);
    assert.equal(feed.viewer, '我');
});
test('持久化往返稳定，脏数据丢弃并报数', () => {
    let state = publishSocial(emptySocialState(), { text: '存下来', at: 100, visibility: 'public' }).state;
    state = publishSocial(state, { text: '也存', at: 110, visibility: 'private' }).state;
    state = addComment(state, 'p1', '阿明', '留一句', 120).state;
    const raw = serializeSocial(state);
    const back = restoreSocial(raw);
    assert.equal(back.ok, true);
    assert.equal(back.dropped, 0);
    assert.deepEqual(back.state, normalizeSocialState(state));
    assert.equal(serializeSocial(back.state), raw);
    const dirty = JSON.stringify({
        version: 99, seq: 'abc', posts: [
            { id: 'x1', text: '好的', visibility: '谁都能看' },
            { id: '', text: '没 id' },
            { id: 'x2', text: '' },
            { id: 'x1', text: '同 id 第二条' }
        ], tombstones: ['x9', 'x9']
    });
    const back2 = restoreSocial(dirty);
    assert.equal(back2.ok, true);
    assert.equal(back2.state.posts.length, 1);
    assert.equal(back2.dropped, 3);
    assert.equal(back2.state.posts[0].visibility, 'private');
    assert.deepEqual(back2.state.tombstones, ['x9']);
    assert.equal(normalizePost({ id: 'x', text: 'y' }).author, '我');
});
test('坏 JSON 回空态并标 bad-json，不抛', () => {
    const bad = restoreSocial('{不是 JSON');
    assert.equal(bad.ok, false);
    assert.equal(bad.reason, 'bad-json');
    assert.deepEqual(bad.state, emptySocialState());
    const blank = restoreSocial('   ');
    assert.equal(blank.reason, 'empty');
    assert.equal(restoreSocial(null).reason, 'empty');
});
test('统计一行读数：分档计数与空态措辞', () => {
    const empty = socialStats(emptySocialState());
    assert.equal(empty.posts, 0);
    assert.equal(empty.line, '朋友圈：还没有一条动态');
    let state = publishSocial(emptySocialState(), { text: '公开', visibility: 'public' }).state;
    state = publishSocial(state, { text: '好友', visibility: 'friends', friends: ['阿明'] }).state;
    state = publishSocial(state, { text: '私密', visibility: 'private' }).state;
    state = toggleLike(state, 'p1', '我').state;
    state = addComment(state, 'p1', '阿明', '说一句', 5).state;
    const stats = socialStats(state);
    assert.equal(stats.posts, 3);
    assert.deepEqual(stats.byVisibility, { public: 1, friends: 1, private: 1 });
    assert.equal(stats.likes, 1);
    assert.equal(stats.comments, 1);
    assert.equal(stats.line, '朋友圈：3 条（公开 1 · 好友 1 · 私密 1）· 赞 1 · 评论 1');
});