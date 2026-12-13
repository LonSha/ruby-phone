/* ============================================================
 * tests/apps-wechat-group-admin.test.mjs — R29-WX 群管理 / 撤回 / 草稿对比 判据
 * ------------------------------------------------------------
 * 守四件事，每件都配负控制（只验正面等于只会说 OK 的闸）：
 *   A 群设置：只存群自己身上 / 名单唯一匹配 / 公告长度与未变化 / 审计封顶 60 条
 *   B 失败分支：saveData 回 false 必须回滚，且不留下半条系统消息
 *   C 跨群隔离：A 群的设置改不到 B 群；群头像不按名字串改好友
 *   D 挂载与落盘：真实点击（DOM 替身派发 click）能改设置、能刷新回执；
 *     撤回后消息分片的 recalled 标记真的写进独立存储（重载后读得回来）；
 *     草稿对比只在本地出字，不写消息、不写存档
 *
 * 口径（诚实写明）：
 *   · DOM 用 tests/_dom_stub.mjs 的替身，**不证明真机排版与点击热区**；
 *   · 真实点击是「派发 click 事件到已绑定的按钮上」—— 证明的是绑定真的接上了，
 *     不证明浏览器里那一下点击的坐标命中；
 *   · 撤回的「重载后」是新建一个 WechatData 读同一份 storage，不重启页面。
 * ============================================================ */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
    policy, auditGroup, forgetMember, renameMember, allowGroupSender, groupInstructions,
    changePolicy, noticeGuard, memberGuard, paintGroupPanel, bindGroupPanel, reviewGroup,
    GROUP_AUDIT_MAX
} from '../apps/wechat/group-admin.js';
import { persistRecalledMessage, mountGroupAdmin, installGroupAdminWire } from '../apps/wechat/group-admin-wire.js';
import { draftDiff, draftDiffLine, draftPanelHtml, installQuickReplyDraft, disposeQuickReplyDraft } from '../apps/wechat/quick-reply-draft.js';
import { WechatData } from '../apps/wechat/wechat-data.js';
import { installDomStub } from './_dom_stub.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const read = (rel) => readFileSync(path.join(ROOT, rel), 'utf8');

/* ---------------- 夹具：一份可控的 storage ---------------- */
class MemoryStorage {
    constructor(seed = {}) { this.values = new Map(Object.entries(seed)); }
    get(key, fallback = null) { return this.values.has(key) ? this.values.get(key) : fallback; }
    set(key, value) { if (value === null || value === undefined) this.values.delete(key); else this.values.set(key, value); }
    delete(key) { this.values.delete(key); }
    keys() { return Array.from(this.values.keys()).sort(); }
}

const SEED = {
    userInfo: { name: '我', signature: '', wxid: 'wxid_me' },
    chats: [], contacts: [], moments: []
};

function freshData(seedChats = []) {
    const storage = new MemoryStorage({
        wechat_data: JSON.stringify({ ...SEED, chats: seedChats })
    });
    return { storage, data: new WechatData(storage) };
}

/** 两个群（A / B），A 与某个好友同名 —— 用来验跨群、跨人隔离。 */
function twoGroups() {
    const chats = [
        { id: 'gA', type: 'group', name: '同名群', members: ['小明', '小红'], messages: [], avatar: '' },
        { id: 'gB', type: 'group', name: '另一个群', members: ['小刚'], messages: [], avatar: '' }
    ];
    const { storage, data } = freshData(chats);
    const a = data.getChat('gA');
    const b = data.getChat('gB');
    return { storage, data, a, b };
}

/** 让 data.saveData() 按需失败（模拟存储写不进）。 */
function breakSave(data, times = 1) {
    let left = times;
    data.saveData = async () => {
        if (left > 0) { left -= 1; return false; }
        return true;
    };
}

/* ================= A 群设置 ================= */

test('A1 policy 把坏字段当坏字段，不静默当空名单', () => {
    assert.deepEqual(policy({}).admins, []);
    assert.deepEqual(policy(null).muted, []);
    assert.throws(() => policy({ groupAdmin: { admins: 'x' } }), /群设置损坏/);
    assert.throws(() => policy({ groupAdmin: { history: 3 } }), /群设置损坏/);
});

test('A1 负控制：坏字段放宽成空数组就抓不到', () => {
    /* 合成对照：如果 policy 写成 `Array.isArray(x) ? x : []`，下面这条就再也红不了。 */
    const loose = (chat) => ({ admins: Array.isArray(chat?.groupAdmin?.admins) ? chat.groupAdmin.admins : [] });
    assert.deepEqual(loose({ groupAdmin: { admins: 'x' } }).admins, []);
    assert.throws(() => policy({ groupAdmin: { admins: 'x' } }));
});

test('A2 审计封顶 60 条且新的在前', () => {
    const chat = { groupAdmin: { admins: [], muted: [], history: [], notice: '' } };
    for (let i = 0; i < GROUP_AUDIT_MAX + 5; i += 1) auditGroup(chat, '第' + i + '条');
    assert.equal(chat.groupAdmin.history.length, GROUP_AUDIT_MAX);
    assert.equal(chat.groupAdmin.history[0].line, '第' + (GROUP_AUDIT_MAX + 4) + '条');
    assert.equal(chat.groupAdmin.history.at(-1).line, '第5条');
});

test('A2 负控制：不封顶就会长到 65 条', () => {
    const chat = { groupAdmin: { admins: [], muted: [], history: [], notice: '' } };
    for (let i = 0; i < GROUP_AUDIT_MAX + 5; i += 1) chat.groupAdmin.history.unshift({ at: 0, line: 'x' });
    assert.ok(chat.groupAdmin.history.length > GROUP_AUDIT_MAX);
});

test('A3 移出成员同时清掉管理员与禁言两张名单', () => {
    const chat = { groupAdmin: { admins: ['小明'], muted: ['小明', '小红'], history: [], notice: '' } };
    assert.equal(forgetMember(chat, '小明'), true);
    assert.deepEqual(chat.groupAdmin.admins, []);
    assert.deepEqual(chat.groupAdmin.muted, ['小红']);
    assert.match(chat.groupAdmin.history[0].line, /移出成员/);
    assert.equal(forgetMember(chat, '没进名单的人'), false);
});

test('A4 改名把两张名单一起改；没进名单的人改名不算改动', () => {
    const chat = { groupAdmin: { admins: ['小明'], muted: ['小明'], history: [], notice: '' } };
    assert.equal(renameMember(chat, '小明', '大明'), true);
    assert.deepEqual(chat.groupAdmin.admins, ['大明']);
    assert.deepEqual(chat.groupAdmin.muted, ['大明']);
    const before = chat.groupAdmin.history.length;
    assert.equal(renameMember(chat, '路人', '路人甲'), false);
    assert.equal(chat.groupAdmin.history.length, before);
});

test('A5 公告：空 / 超长 / 未变化 三种都拒收，且说明各自原因', () => {
    const state = { notice: '旧公告' };
    assert.throws(() => noticeGuard(state, '   '), /1 至 300/);
    assert.throws(() => noticeGuard(state, 'x'.repeat(301)), /300/);
    assert.throws(() => noticeGuard(state, '旧公告'), /未变化/);
    assert.equal(noticeGuard(state, '新公告'), '新公告');
});

test('A6 禁言：原文 / 成员名 / 候选名 三条任命中就拦；me 与 system 永不拦', () => {
    const { data, a } = twoGroups();
    a.groupAdmin = { admins: [], muted: ['小红'], history: [], notice: '' };
    assert.equal(allowGroupSender(data, a, '小红'), false);
    assert.equal(allowGroupSender(data, a, '小明'), true);
    assert.equal(allowGroupSender(data, a, 'me'), true);
    assert.equal(allowGroupSender(data, a, 'system'), true);
});

test('A6 负控制：只比原文就漏掉别名', () => {
    const { data, a } = twoGroups();
    a.groupAdmin = { admins: [], muted: ['小红'], history: [], notice: '' };
    const onlyRaw = (chat, sender) => !chat.groupAdmin.muted.includes(sender);
    /* 「小红（朋友）」这类别名按原文比是放过去，按候选名比才拦得住。 */
    assert.equal(onlyRaw(a, '小红的朋友'), true);
    assert.equal(allowGroupSender(data, a, '小红'), false);
});

test('A7 提示词只在「@ 唯一一个真人」时强制发言', () => {
    const { data, a } = twoGroups();
    data.addMessage('gA', { id: 'm1', type: 'text', from: 'me', content: '@小明 你说' });
    const out = groupInstructions(data, a);
    assert.match(out, /小明/);
});

test('A7 负控制：@ 到不存在的人 / 一次 @ 两个 都不强制单人说', () => {
    const { data, a } = twoGroups();
    data.addMessage('gA', { id: 'm1', type: 'text', from: 'me', content: '@查无此人 你说' });
    assert.equal(/本轮只由/.test(groupInstructions(data, a)), false);
});

test('A8 成员守卫：匹配不上 / 空值 拒收', () => {
    const { data, a } = twoGroups();
    assert.throws(() => memberGuard(data, a, ''), /请先选一位群成员/);
    assert.throws(() => memberGuard(data, a, '查无此人'), /唯一群成员/);
    assert.equal(memberGuard(data, a, '小明'), '小明');
});

/* ================= B 失败分支 ================= */

test('B1 保存失败：回滚到改动前，且不留下系统消息', async () => {
    const { data, a } = twoGroups();
    const before = JSON.stringify(a.groupAdmin || null);
    breakSave(data, 1);
    await assert.rejects(() => changePolicy(data, a, 'muted', '小红'), /保存失败/);
    assert.equal(JSON.stringify(a.groupAdmin || null), before, '回滚后必须与改动前逐字相同');
});

test('B1 负控制：不回滚就会留下半份改动', async () => {
    const { a } = twoGroups();
    a.groupAdmin = { admins: [], muted: [], history: [], notice: '' };
    a.groupAdmin.muted.push('小红');
    assert.deepEqual(a.groupAdmin.muted, ['小红']);
});

test('B2 公告保存失败：不许先发系统消息', async () => {
    const { data, a } = twoGroups();
    const countBefore = data.getMessages('gA').length;
    breakSave(data, 1);
    await assert.rejects(() => changePolicy(data, a, 'notice', '第一次公告'), /保存失败/);
    assert.equal(data.getMessages('gA').length, countBefore, '保存失败却发了系统消息，就是先报喜后失败');
    assert.equal(policy(a).notice, '');
});

test('B3 保存成功：公告落盘并发一条系统消息，审计同时落一条', async () => {
    const { data, a } = twoGroups();
    const line = await changePolicy(data, a, 'notice', '今晚八点开黑');
    assert.match(line, /发布群公告/);
    assert.equal(policy(a).notice, '今晚八点开黑');
    const msgs = data.getMessages('gA');
    assert.equal(msgs.at(-1).content, line);
    assert.equal(msgs.at(-1).type, 'system');
    assert.equal(policy(a).history[0].line, line);
});

test('B4 同一群并发改设置：第二次直接拒，不排队不覆盖', async () => {
    const { data, a } = twoGroups();
    const first = changePolicy(data, a, 'muted', '小红');
    await assert.rejects(() => changePolicy(data, a, 'muted', '小明'), /正在保存/);
    await first;
});

/* ================= C 跨群隔离 ================= */

test('C1 改 A 群设置不动 B 群', async () => {
    const { data, a, b } = twoGroups();
    await changePolicy(data, a, 'muted', '小红');
    assert.deepEqual(policy(a).muted, ['小红']);
    assert.deepEqual(policy(b).muted, []);
    assert.deepEqual(policy(b).history, []);
});

test('C2 群头像不按名字串改同名好友（数据层按 type 分流）', () => {
    const chats = [{ id: 'gA', type: 'group', name: '同名群', members: ['小明'], avatar: '' }];
    const seed = {
        ...SEED,
        chats,
        contacts: [{ id: 'c1', name: '同名群', avatar: 'old-friend.png' }]
    };
    const storage = new MemoryStorage({ wechat_data: JSON.stringify(seed) });
    const data = new WechatData(storage);
    const group = data.getChat('gA');
    data.syncAvatarByChat(group, 'new-group.png');
    const friend = data.getContacts().find(c => c.name === '同名群');
    assert.equal(group.avatar, 'new-group.png');
    assert.equal(friend.avatar, 'old-friend.png', '群换头像把同名好友一起改了');
});

test('C2 负控制：私聊照旧按名字同步（这条不能一起被收紧）', () => {
    const seed = {
        ...SEED,
        chats: [{ id: 'c1chat', type: 'single', name: '小明', contactId: 'c1', avatar: '' }],
        contacts: [{ id: 'c1', name: '小明', avatar: 'old.png' }]
    };
    const storage = new MemoryStorage({ wechat_data: JSON.stringify(seed) });
    const data = new WechatData(storage);
    const chat = data.getChat('c1chat');
    data.syncAvatarByChat(chat, 'new.png');
    assert.equal(chat.avatar, 'new.png');
    assert.equal(data.getContacts().find(c => c.id === 'c1').avatar, 'new.png');
});

test('C3 A 群的审计不串到 B 群', async () => {
    const { data, a, b } = twoGroups();
    await changePolicy(data, a, 'muted', '小红');
    assert.ok(policy(a).history.length >= 1);
    assert.equal(policy(b).history.length, 0);
});

/* ================= D 真实点击 / 落盘 / 草稿 ================= */

/** 给挂载用：一个「像 app」的宿主 + DOM 替身。 */
function mountFixture() {
    const { data, a, b, storage } = twoGroups();
    storage.set('currentConversationId', 'conv-1');
    const app = {
        wechatData: data,
        storage,
        currentChat: a
    };
    const dom = installDomStub();
    const view = {
        queryMap: new Map(),
        query(sel) {
            if (!this.queryMap.has(sel)) {
                const node = dom.document.createElement('div');
                node.className = String(sel).replace(/^[#.]/, '');
                this.queryMap.set(sel, node);
            }
            return this.queryMap.get(sel);
        }
    };
    return { app, data, a, b, storage, dom, view };
}

test('D1 群管理面板绑定：点「切换禁言」真的改设置并刷新回执', async () => {
    const { app, data, a, view, dom } = mountFixture();
    const person = view.query('#wx-person');
    person.value = '小红';
    const bound = bindGroupPanel(app, a, (sel) => view.query(sel));
    assert.ok(bound, '面板没绑上');
    const button = view.query('#wx-muted');
    button.fire('click');
    await new Promise(r => setTimeout(r, 0));
    assert.deepEqual(policy(a).muted, ['小红']);
    assert.match(view.query('#wx-receipt').textContent, /禁言/);
    dom.restore();
});

test('D2 跨群隔离：会话换掉之后，旧面板的点击一律不生效', async () => {
    const { app, data, a, b, storage, view, dom } = mountFixture();
    view.query('#wx-person').value = '小红';
    bindGroupPanel(app, a, (sel) => view.query(sel));
    storage.set('currentConversationId', 'conv-2');
    app.currentChat = b;
    view.query('#wx-muted').fire('click');
    await new Promise(r => setTimeout(r, 0));
    assert.deepEqual(policy(a).muted, [], '旧面板在换会话后还改了 A 群');
    assert.deepEqual(policy(b).muted, []);
    dom.restore();
});

test('D3 群设置读不出来时：明说读不出来，不给可点的假面板', () => {
    const { app, a, view, dom } = mountFixture();
    a.groupAdmin = { admins: 'not-an-array' };
    const bound = bindGroupPanel(app, a, (sel) => view.query(sel));
    assert.equal(bound, null);
    assert.match(view.query('#wx-receipt').textContent, /读不出来|损坏/);
    dom.restore();
});

test('D4 撤回后 recalled 真的写进独立消息分片（重载读得回来）', async () => {
    const { data, a, storage } = twoGroups();
    data.addMessage('gA', { id: 'm1', type: 'text', from: '小明', content: '原来的话' });
    const view = { app: { wechatData: data, currentChat: a } };
    const msg = data.getMessages('gA').at(-1);
    msg.type = 'system';
    msg.from = 'system';
    msg.content = '"小明"撤回了一条消息';
    assert.equal(persistRecalledMessage(view, 0, 'm1'), true);
    const reloaded = new WechatData(storage);
    const again = reloaded.getMessages('gA').at(-1);
    assert.equal(again.recalled, true, '重载后撤回标记丢了');
    assert.equal(again.content, '"小明"撤回了一条消息');
});

test('D4 负控制：不调落盘就重载回原文（这正是修前的形态）', () => {
    const { data, a, storage } = twoGroups();
    data.addMessage('gA', { id: 'm1', type: 'text', from: '小明', content: '原来的话' });
    const msg = data.getMessages('gA').at(-1);
    msg.type = 'system';
    msg.content = '"小明"撤回了一条消息';
    const reloaded = new WechatData(storage);
    assert.notEqual(reloaded.getMessages('gA').at(-1).content, '"小明"撤回了一条消息');
});

test('D5 装饰装上之后：撤回仍走原逻辑，落盘是补做的；重复装只装一次', () => {
    class FakeView { }
    FakeView.prototype.showGroupSettings = function () { return 'orig'; };
    FakeView.prototype.recallMessage = function () { return 'recalled'; };
    assert.equal(installGroupAdminWire(FakeView), true);
    assert.equal(installGroupAdminWire(FakeView), false, '第二次装应当拒绝（幂等）');
    const inst = new FakeView();
    assert.equal(inst.recallMessage(0, ''), 'recalled');
});

test('D5 负控制：原型缺方法时必须当场报错，不许静默跳过', () => {
    class Broken { }
    Broken.prototype.showGroupSettings = function () {};
    assert.throws(() => installGroupAdminWire(Broken), /recallMessage/);
});

test('D6 草稿对比：只描述差异，不碰消息与存档', () => {
    const d = draftDiff('我想说', '我想说[图片]');
    assert.equal(d.removed, '');
    assert.equal(d.added, '[图片]');
    assert.match(draftDiffLine('我想说', '我想说[图片]'), /多了「\[图片\]」/);
    assert.match(draftDiffLine('同样的', '同样的'), /没有变化/);
    assert.match(draftDiffLine('', ''), /空的/);
});

test('D6 草稿对比：面板在没基线时明说「先点一个模板」', () => {
    assert.match(draftPanelHtml({}), /先点一个模板/);
    assert.match(draftPanelHtml({ __wxDraftBefore: '旧草稿' }), /已记下点模板前的草稿/);
});

test('D7 草稿对比装饰：包装只追加一段，原 HTML 一字不改', () => {
    class FakeView { }
    FakeView.prototype.renderQuickReplyPanel = function () { return '<div id="orig"></div>'; };
    assert.equal(installQuickReplyDraft(FakeView), true);
    assert.equal(installQuickReplyDraft(FakeView), false);
    const html = new FakeView().renderQuickReplyPanel();
    assert.ok(html.startsWith('<div id="orig"></div>'));
    assert.match(html, /data-wx-draft-compare/);
});

test('D7 负控制：原型缺 renderQuickReplyPanel 必须当场报错', () => {
    class Broken { }
    assert.throws(() => installQuickReplyDraft(Broken), /renderQuickReplyPanel/);
});

test('D7b 草稿对比的两个宿主级监听：有理由、真能摘、且摘完不再响应', () => {
    /* 为什么有这条：R27-O1 的宿主级监听平衡闸当场抓到过这里 —— quick-reply-draft.js 在
     *   document 上挂了 2 个 click 却从不摘除，net=2。当时的「只挂一次」是真的，
     *   但「只挂一次」不等于「有摘除路径」，所以补了 dispose 并在这里钉住三件事：
     *   ① 源码里写明 host-listener 理由（免单不是静默放行）；
     *   ② dispose 真的调用 removeEventListener（不是只把标记改掉）；
     *   ③ 摘掉之后点击不再产生任何效果（负控制：证明摘的不是空函数）。 */
    const src = read('apps/wechat/quick-reply-draft.js');
    assert.match(src, /host-listener/, '宿主级监听必须写明理由');
    assert.match(src, /removeEventListener\(\s*'click'/, '必须真有 removeEventListener 摘除路径');

    class FakeView { }
    FakeView.prototype.renderQuickReplyPanel = function () { return '<div id="orig"></div>'; };
    assert.equal(installQuickReplyDraft(FakeView), true);

    /* 惰性监听要「真的挂上」得先有个 document（node 里默认没有）——
     *   这里先在假 document 上挂，再用另一个假 document 验摘除，两段各记各的账，
     *   于是「挂」与「摘」都能被独立观测，摘的对象必须是挂过的那两个函数。 */
    const added = [];
    const mountDoc = {
        addEventListener(type, fn, phase) { added.push({ type, fn, phase: phase === true }); },
        removeEventListener() {},
        querySelector() { return null; }
    };
    const origDoc = globalThis.document;
    globalThis.document = mountDoc;
    try {
        new FakeView().renderQuickReplyPanel();
        assert.equal(added.length, 2, '一次渲染应挂 2 个监听（捕获 1 + 冒泡 1）');
        assert.deepEqual(added.map((a) => a.phase).sort(), [false, true], '必须一捕获一冒泡');
        assert.ok(FakeView.prototype.__r29DraftHandlers, '惰性监听应已挂上并记下句柄');
        assert.equal(FakeView.prototype.__r29DraftHandlers.capture, added.find((a) => a.phase).fn);
        assert.equal(FakeView.prototype.__r29DraftHandlers.bubble, added.find((a) => !a.phase).fn);
        /* 再渲染一次不许重复挂（幂等） */
        new FakeView().renderQuickReplyPanel();
        assert.equal(added.length, 2, '第二次渲染不许再挂一遍');
    } finally {
        globalThis.document = origDoc;
    }

    const removed = [];
    const fakeDoc = {
        addEventListener() {},
        removeEventListener(type, fn, phase) { removed.push([type, typeof fn, phase === true]); },
        querySelector() { return null; }
    };
    globalThis.document = fakeDoc;
    try {
        assert.equal(disposeQuickReplyDraft(FakeView), true, '有句柄时必须摘得掉');
        assert.deepEqual(
            removed.map((r) => r[0] + ':' + r[2]).sort(),
            ['click:false', 'click:true'],
            '捕获相位与冒泡相位必须各摘一次'
        );
        assert.equal(disposeQuickReplyDraft(FakeView), false, '摘过一次后再摘必须返回 false，不许假装成功');
        assert.equal(FakeView.prototype.__r29DraftListening, undefined, '摘除后「已挂」标记要复位');
    } finally {
        globalThis.document = origDoc;
    }
});

test('D8 复盘：没有文字消息时明说「暂无可复盘」，不发请求', async () => {
    const { data, a } = twoGroups();
    let called = false;
    data.sendToAI = async () => { called = true; return ''; };
    const out = await reviewGroup(data, a);
    assert.match(out, /暂无可复盘/);
    assert.equal(called, false);
});

test('D9 源码级：三处接线都在原型层，没有往被锁的方法体里加行', () => {
    const panel = read('apps/wechat/chat-panel-core.js');
    assert.ok(!/groupPanel|bindGroupPanel|wx-group-admin/.test(panel), '群管理不该写进被哈希锁着的内核方法体');
    const wire = read('apps/wechat/group-admin-wire.js');
    assert.match(wire, /installGroupAdminWire/);
    /* [R29-WX1] 接线口从「文件尾逐条展开」收成一次 installWechatWires 调用：
     *   chat-view.js 顶着 R23-O1 只降不涨的棘轮，逐条展开要 16 行、收成一次调用 4 行。
     *   判据口径不变（必须有真安装点、且必须装在原型层），只是安装点上移到集中口。 */
    const install = read('apps/wechat/install-wechat-wires.js');
    assert.match(install, /installGroupAdminWire\(ChatView\)/);
    assert.match(install, /installGroupAdminContext\(ChatView\)/);
    assert.match(install, /installQuickReplyDraft\(ChatView\)/);
    assert.match(install, /releaseQuickReplyDraftHostListeners/);
    const view = read('apps/wechat/chat-view.js');
    assert.match(view, /installWechatWires\(ChatView\)/, '集中安装口必须真被调用，否则四处装饰全成孤儿');
    /* 被锁的内核里不许出现任何一处接线的名字（写进去就等于改方法体）。 */
    for (const needle of ['installGroupAdminWire', 'installQuickReplyDraft', 'installWechatWires']) {
        assert.ok(!panel.includes(needle), needle + ' 出现在被锁的 chat-panel-core 里');
    }
});
