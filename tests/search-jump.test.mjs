/* P3-7「全局搜索」：跨 App 实体搜索；结果可跳转定位。
 *
 * 修前实测：mapSpotlightRows 里 `build(appId, tab, null)` —— 靶心（ref）恒为 null。
 *   于是每条结果拆开看都写着「打开那个 App」，点下去落在首页：
 *   「搜到了」与「能不能落到那一条」是两件事，而界面只承诺了前者。
 *
 * 本档钉：
 *   A1 真记录 id + 已登记 kind ⇒ 载荷带真靶心（kind/id 都对得上）；
 *   A2 没有记录 id ⇒ 不许挂 ref（不凭 domain 编一个）；
 *   A3 未登记 kind 的域（微信/设置）⇒ 只能到 App，如实算 appOnly；
 *   A4 跳转读数：locatable / appOnly / dead 三桶分开出，且必须覆盖全部结果（分区守恒）；
 *   A5 空结果与取不到不同形；
 *   A6 接线：search-app 真把 jump 放进 spotlightFace 返回值并写进 notes。
 *
 * 诚实边界：
 *   · 靶心合法性由 config/open-ref.js 的登记表说话（本档不另判一遍形态）；
 *   · 断言是纯函数层（载荷字段与读数分桶），真点按与定位由 browser 门禁另管。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { mapSpotlightRows, spotlightJumpFace, SEARCH_REF_KINDS } from '../config/spotlight-face-bridge.js';
import { buildOpenDetail } from '../config/app-open-detail.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const read = (rel) => fs.readFileSync(path.join(HERE, '..', rel), 'utf8');

const row = (over) => Object.assign({
    id: 'DIARY:d1', rawId: 'd1', domain: 'DIARY', title: '十月三十', content: '在图书馆', relevanceScore: 5
}, over);

test('A1 真记录 id + 已登记 kind ⇒ 载荷带真靶心', () => {
    assert.equal(SEARCH_REF_KINDS.diary, 'diary');
    const feed = mapSpotlightRows({ query: '图书馆', results: [row()], intentAction: null }, { buildOpenDetail });
    const r = feed.rows[0];
    assert.equal(r.openDetail.appId, 'diary');
    assert.equal(r.openDetail.ref.kind, 'diary');
    assert.equal(r.openDetail.ref.id, 'd1');
    assert.equal(r.openDetail.ref.appId, 'diary');
    /* 靶心与「同一支笔」拼出来的一致（桥接层不自己拼对象）。 */
    assert.deepEqual(r.openDetail, buildOpenDetail('diary', null, { appId: 'diary', kind: 'diary', id: 'd1' }));
});

test('A2 没有记录 id ⇒ 不许挂 ref（不凭 domain 编一个）', () => {
    const feed = mapSpotlightRows({
        query: 'x',
        results: [row({ id: 'DIARY:none', rawId: undefined })],
        intentAction: null
    }, { buildOpenDetail });
    assert.ok(!('ref' in feed.rows[0].openDetail), '没有 id 就是没有靶心');
});

test('A3 未登记 kind 的域只能到 App，如实算 appOnly', () => {
    const feed = mapSpotlightRows({
        query: 'x',
        results: [
            row({ id: 'WECHAT:w1', rawId: 'w1', domain: 'WECHAT', title: '微信消息' }),
            row({ id: 'SETTINGS:s1', rawId: 's1', domain: 'SETTINGS', title: '设置项' })
        ],
        intentAction: null
    }, { buildOpenDetail });
    for (const r of feed.rows) assert.ok(!('ref' in r.openDetail), r.domain + ' 域未登记 kind，不许声称能定位');
    const face = spotlightJumpFace(feed.rows);
    assert.equal(face.locatable.length, 0);
    assert.equal(face.appOnly.length, 2);
    assert.ok(face.note.includes('只能打开 App 2 条'));
});

test('A4 跳转读数：三桶分开出且覆盖全部结果', () => {
    const feed = mapSpotlightRows({
        query: 'x',
        results: [
            row(),
            row({ id: 'WECHAT:w1', rawId: 'w1', domain: 'WECHAT', title: '微信消息' })
        ],
        intentAction: null
    }, { buildOpenDetail });
    const face = spotlightJumpFace(feed.rows);
    assert.equal(face.total, 2);
    assert.equal(face.locatable.length, 1);
    assert.equal(face.appOnly.length, 1);
    assert.equal(face.dead.length, 0);
    assert.equal(face.ok, true);
    assert.equal(face.writesNothing, true);
    assert.equal(face.locatable.length + face.appOnly.length + face.dead.length, feed.rows.length, '分区必须守恒');
    assert.ok(face.note.includes('能落到那一条 1 条'));

    /* 缺 appId 的行进 dead（不是 appOnly），且 ok 翻红。 */
    const dead = spotlightJumpFace([{ title: '没 App', openDetail: {} }]);
    assert.equal(dead.dead.length, 1);
    assert.equal(dead.ok, false);
    assert.ok(dead.note.includes('缺 appId'));
});

test('A5 空结果与取不到不同形', () => {
    const empty = spotlightJumpFace([]);
    assert.equal(empty.absent, false);
    assert.equal(empty.total, 0);
    assert.ok(empty.note.includes('结果 0 条'));
    const absent = spotlightJumpFace(null);
    assert.equal(absent.absent, true);
    assert.equal(absent.ok, false);
    assert.ok(absent.note.includes('无从判断'));
});

test('A6 接线：search-app 真把 jump 放进读数并写进 notes', () => {
    const src = read('apps/search/search-app.js');
    assert.ok(src.includes('spotlightJumpFace'), 'search-app 必须引用跳转判据');
    assert.ok(src.includes('const jump = spotlightJumpFace(mapped.rows);'), '必须对真结果行判一次');
    assert.ok(src.includes('jump, notes: domainNotes(domains).concat(jump.note'), '读数要进 notes（玩家能读到）');
    assert.ok(src.includes('jump: spotlightJumpFace([])'), '空/取不到的分支也要给 jump，不留 undefined');
});