/* ============================================================
 * apps/moments/moments-social-face.js — R28-BO1「朋友圈可玩面」纯状态面
 * ------------------------------------------------------------
 * 【治的欠债】实测：moments 目录 329 行里**零个交互处理器**。三条引擎只算「NPC 会怎么反应」，
 *   玩家既发不了、也删不了、也点不了赞、也评不了论，更没有可见度 —— 一个只有海报的 App。
 *
 * 【六件事】发布 / 删除 / 点赞 / 评论 / 可见度 / 持久化。全部是纯函数：
 *   吃旧状态、回新状态 + 一条可读回执，不碰 DOM、不写 storage（落盘由调用方做）。
 *
 * 【五条纪律（每条都对着一个真会出错的读数）】
 *   1. 认不出的可见度一律按**私密**处理（fail-closed）：宁可不给看，也不能悄悄公开。
 *   2. 删除不存在的 id 是 not-found，**不是**静默成功 —— 否则「删了没删掉」永远查不出来。
 *   3. 点赞是开关：同一个人点两次回到 0，不累加成 2。
 *   4. 看不到的帖子不能点赞、不能评论（not-visible）—— 否则私密面就漏了。
 *   5. 持久化往返必须稳定：坏 JSON 回空态并标 bad-json，不抛；非法帖子丢弃并报 dropped 数。
 * ============================================================ */
'use strict';
/* 数字归一走仓内唯一入口：就地再写一份会被 weak-coercion 门抓（它把 null/[]/false 读成有效值）。 */
import { numOrNull } from '../../config/num-gate.js';
export const SOCIAL_VERSION = 1;
/** 三档可见度：公开 / 仅好友 / 仅自己。 */
export const VISIBILITY = Object.freeze(['public', 'friends', 'private']);
function str(v) { return String(v == null ? '' : v).trim(); }
function strList(v, cap) {
    const out = [];
    if (!Array.isArray(v)) return out;
    for (const item of v) {
        const s = str(item);
        if (s && out.indexOf(s) < 0) out.push(s);
        if (out.length >= (cap || 200)) break;
    }
    return out;
}
/** 可见度归一：认不出回空串（由调用方按私密处理，绝不默认公开）。 */
export function parseVisibility(v) {
    const s = str(v);
    return VISIBILITY.indexOf(s) >= 0 ? s : '';
}
export function emptySocialState() {
    return { version: SOCIAL_VERSION, seq: 0, posts: [], tombstones: [] };
}
/** 一条帖子归一：没 id 或没正文的不算帖子（回 null，由上层丢弃并计数）。 */
export function normalizePost(raw) {
    const o = (raw && typeof raw === 'object') ? raw : null;
    if (!o) return null;
    const id = str(o.id);
    const text = str(o.text);
    if (!id || !text) return null;
    const comments = [];
    for (const c of (Array.isArray(o.comments) ? o.comments : [])) {
        const co = (c && typeof c === 'object') ? c : null;
        if (!co) continue;
        const body = str(co.text);
        if (!body) continue;
        comments.push({ author: str(co.author) || '我', text: body, at: numOrNull(co.at) });
    }
    return {
        id, text,
        author: str(o.author) || '我',
        at: numOrNull(o.at),
        /* ★ fail-closed：认不出的可见度落 private。 */
        visibility: parseVisibility(o.visibility) || 'private',
        friends: strList(o.friends, 100),
        likes: strList(o.likes, 500),
        comments
    };
}
/** 整个账本归一：丢非法帖子、同 id 只留第一条、墓碑去重。 */
export function normalizeSocialState(raw) {
    const o = (raw && typeof raw === 'object') ? raw : {};
    const posts = [];
    const seen = new Set();
    for (const item of (Array.isArray(o.posts) ? o.posts : [])) {
        const p = normalizePost(item);
        if (!p || seen.has(p.id)) continue;
        seen.add(p.id);
        posts.push(p);
    }
    const tombstones = strList(o.tombstones, 500);
    const seqRaw = Number(o.seq);
    const seq = Number.isSafeInteger(seqRaw) && seqRaw >= 0 ? Math.max(seqRaw, posts.length) : posts.length;
    return { version: SOCIAL_VERSION, seq, posts, tombstones };
}
/** 这个人能不能看见这条：公开谁都能看；作者永远能看；好友档只给名单里的人看。 */
export function visibleTo(post, viewer) {
    const p = normalizePost(post);
    if (!p) return false;
    const who = str(viewer);
    if (p.visibility === 'public') return true;
    if (who && who === p.author) return true;
    if (p.visibility === 'friends') return !!(who && p.friends.indexOf(who) >= 0);
    return false;
}
/** 发布一条动态。空正文拒收；可见度认不出就落私密并如实标 downgraded。 */
export function publishSocial(stateIn, input) {
    const state = normalizeSocialState(stateIn);
    const o = (input && typeof input === 'object') ? input : {};
    const text = str(o.text);
    if (!text) return { ok: false, reason: 'empty-text', downgraded: false, state, post: null };
    const askedId = str(o.id);
    if (askedId && state.posts.some((p) => p.id === askedId)) {
        return { ok: false, reason: 'duplicate-id', downgraded: false, state, post: null };
    }
    const askedVis = str(o.visibility);
    const vis = parseVisibility(askedVis);
    const seq = state.seq + 1;
    const post = normalizePost({
        id: askedId || ('p' + String(seq)),
        text,
        author: o.author,
        at: o.at,
        visibility: vis || 'private',
        friends: o.friends,
        likes: [],
        comments: []
    });
    const next = { version: SOCIAL_VERSION, seq, posts: state.posts.concat([post]), tombstones: state.tombstones };
    return { ok: true, reason: vis ? 'ok' : 'visibility-downgraded', downgraded: !vis, state: next, post };
}
/** 删除一条动态：留下墓碑（id + 时间），回执写清删的是哪条、还剩几条。 */
export function removePost(stateIn, postId, at) {
    const state = normalizeSocialState(stateIn);
    const id = str(postId);
    const idx = id ? state.posts.findIndex((p) => p.id === id) : -1;
    if (idx < 0) return { ok: false, reason: 'not-found', state, receipt: null };
    const posts = state.posts.slice();
    posts.splice(idx, 1);
    const next = {
        version: SOCIAL_VERSION, seq: state.seq, posts,
        tombstones: state.tombstones.indexOf(id) >= 0 ? state.tombstones : state.tombstones.concat([id])
    };
    return {
        ok: true, reason: 'ok', state: next,
        receipt: { kind: 'delete', id, at: numOrNull(at), remaining: posts.length }
    };
}
/** 点赞开关：点一次加、再点一次撤；看不到的帖子不能点。 */
export function toggleLike(stateIn, postId, actor) {
    const state = normalizeSocialState(stateIn);
    const who = str(actor);
    const post = state.posts.find((p) => p.id === str(postId)) || null;
    if (!post) return { ok: false, reason: 'not-found', state, liked: false, likeCount: 0 };
    if (!who) return { ok: false, reason: 'no-actor', state, liked: false, likeCount: post.likes.length };
    if (!visibleTo(post, who)) return { ok: false, reason: 'not-visible', state, liked: false, likeCount: 0 };
    const had = post.likes.indexOf(who) >= 0;
    const likes = had ? post.likes.filter((x) => x !== who) : post.likes.concat([who]);
    const posts = state.posts.map((p) => (p.id === post.id ? Object.assign({}, p, { likes }) : p));
    return {
        ok: true, reason: 'ok', liked: !had, likeCount: likes.length,
        state: Object.assign({}, state, { posts })
    };
}
/** 评论：空正文、没作者、看不到、找不到帖子四种拒收各有名字。 */
export function addComment(stateIn, postId, actor, text, at) {
    const state = normalizeSocialState(stateIn);
    const who = str(actor);
    const body = str(text);
    const post = state.posts.find((p) => p.id === str(postId)) || null;
    if (!post) return { ok: false, reason: 'not-found', state, comment: null };
    if (!who) return { ok: false, reason: 'no-actor', state, comment: null };
    if (!body) return { ok: false, reason: 'empty-text', state, comment: null };
    if (!visibleTo(post, who)) return { ok: false, reason: 'not-visible', state, comment: null };
    const comment = { author: who, text: body, at: numOrNull(at) };
    const posts = state.posts.map((p) => (
        p.id === post.id ? Object.assign({}, p, { comments: p.comments.concat([comment]) }) : p
    ));
    return { ok: true, reason: 'ok', comment, state: Object.assign({}, state, { posts }) };
}
/** 某人视角的信息流：看不到的帖子整条不出现，也不泄漏它的赞与评论。 */
export function feedFor(stateIn, viewer) {
    const state = normalizeSocialState(stateIn);
    const who = str(viewer);
    const rows = state.posts.filter((p) => visibleTo(p, who)).map((p) => ({
        id: p.id, author: p.author, at: p.at, visibility: p.visibility, text: p.text,
        likeCount: p.likes.length, commentCount: p.comments.length,
        liked: !!(who && p.likes.indexOf(who) >= 0),
        comments: p.comments.map((c) => ({ author: c.author, text: c.text, at: c.at }))
    }));
    return { viewer: who, rows, hidden: state.posts.length - rows.length };
}
/** 持久化：只写归一后的字段（脏数据不落盘）。 */
export function serializeSocial(stateIn) {
    return JSON.stringify(normalizeSocialState(stateIn));
}
/** 反序列化：坏 JSON 回空态并标 bad-json（不抛）；非法帖子丢弃并报 dropped。 */
export function restoreSocial(raw) {
    if (typeof raw !== 'string' || !raw.trim()) {
        return { ok: false, reason: 'empty', state: emptySocialState(), dropped: 0 };
    }
    let parsed = null;
    try { parsed = JSON.parse(raw); } catch (e) {
        return { ok: false, reason: 'bad-json', state: emptySocialState(), dropped: 0 };
    }
    const asked = parsed && Array.isArray(parsed.posts) ? parsed.posts.length : 0;
    const state = normalizeSocialState(parsed);
    return { ok: true, reason: 'ok', state, dropped: Math.max(0, asked - state.posts.length) };
}
/** 一行读数（诊断面与导出共用）。 */
export function socialStats(stateIn) {
    const state = normalizeSocialState(stateIn);
    const by = { public: 0, friends: 0, private: 0 };
    let likes = 0;
    let comments = 0;
    state.posts.forEach((p) => {
        by[p.visibility] += 1;
        likes += p.likes.length;
        comments += p.comments.length;
    });
    const line = state.posts.length
        ? ('朋友圈：' + String(state.posts.length) + ' 条（公开 ' + String(by.public) + ' · 好友 ' + String(by.friends)
            + ' · 私密 ' + String(by.private) + '）· 赞 ' + String(likes) + ' · 评论 ' + String(comments))
        : '朋友圈：还没有一条动态';
    return { posts: state.posts.length, byVisibility: by, likes, comments, deleted: state.tombstones.length, line };
}
/** 自检：六件事的最小闭环 + 五条纪律。 */
export function momentsSocialSelfCheck() {
    const problems = [];
    if (VISIBILITY.length !== 3) problems.push('visible-tiers');
    let state = emptySocialState();
    const pub = publishSocial(state, { text: '下雨了', at: 100, visibility: 'public', author: '我' });
    if (!pub.ok || !pub.post || pub.post.visibility !== 'public') problems.push('publish-public');
    state = pub.state;
    const priv = publishSocial(state, { text: '只给自己看', at: 110, visibility: 'private', author: '我' });
    state = priv.state;
    const asked = publishSocial(state, { text: '认不出的档', visibility: '朋友圈' });
    if (!asked.ok || asked.post.visibility !== 'private' || !asked.downgraded) problems.push('visibility-fail-closed');
    state = asked.state;
    const liked = toggleLike(state, pub.post.id, '阿明');
    if (!liked.ok || !liked.liked || liked.likeCount !== 1) problems.push('like-on');
    const unliked = toggleLike(liked.state, pub.post.id, '阿明');
    if (!unliked.ok || unliked.liked || unliked.likeCount !== 0) problems.push('like-toggle-off');
    const hiddenLike = toggleLike(state, priv.post.id, '阿明');
    if (hiddenLike.ok || hiddenLike.reason !== 'not-visible') problems.push('like-hidden');
    const said = addComment(state, pub.post.id, '阿明', '我也想去', 120);
    if (!said.ok || !said.comment || said.comment.author !== '阿明') problems.push('comment');
    const emptyText = addComment(state, pub.post.id, '阿明', '   ', 120);
    if (emptyText.ok || emptyText.reason !== 'empty-text') problems.push('comment-empty');
    const feedOutsider = feedFor(state, '阿明');
    if (feedOutsider.rows.length !== 1 || feedOutsider.hidden !== 2) problems.push('feed-visibility');
    const gone = removePost(state, pub.post.id, 130);
    if (!gone.ok || !gone.receipt || gone.receipt.remaining !== 2) problems.push('delete');
    const missing = removePost(state, 'nope', 130);
    if (missing.ok || missing.reason !== 'not-found') problems.push('delete-not-found');
    const round = restoreSocial(serializeSocial(state));
    if (!round.ok || JSON.stringify(round.state) !== JSON.stringify(normalizeSocialState(state))) problems.push('persistence-roundtrip');
    if (restoreSocial('{不是 JSON').reason !== 'bad-json') problems.push('persistence-bad-json');
    return { ok: problems.length === 0, problems, line: socialStats(state).line };
}
