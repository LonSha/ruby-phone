/* tests/apps-accessdesk-visitor-face.test.mjs — R28-BO9 访客登记可玩面
 * 覆盖六件事（登记 / 审批 / 历史 / 通知 / 拉黑名单 / 导出）+ 六条纪律 + App 与视图真接线。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
    VISITOR_VERSION,
    STATUSES,
    STATUS_LABELS,
    EVENT_KINDS,
    VISITOR_MAX,
    VISITOR_HARD_MAX,
    BLOCKLIST_MAX,
    HISTORY_DEFAULT,
    createVisitorState,
    normalizeVisitorState,
    blockedEntryOf,
    registerVisitor,
    decideVisitor,
    historyOf,
    notificationsOf,
    blocklistOf,
    blockVisitor,
    unblockVisitor,
    exportOf,
    visitorLine,
    visitorSelfCheck
} from '../apps/accessdesk/visitor-register-face.js';

const FACE = new URL('../apps/accessdesk/visitor-register-face.js', import.meta.url);
const APP = new URL('../apps/accessdesk/accessdesk-app.js', import.meta.url);
const VIEW = new URL('../apps/accessdesk/accessdesk-view.js', import.meta.url);

/** 登记一串访客，返回 { state, ids }。 */
function seed(list) {
    let state = createVisitorState();
    const ids = [];
    for (const spec of list) {
        const r = registerVisitor(state, spec);
        assert.equal(r.ok, true, '夹具登记失败：' + String(r.reason));
        state = r.state;
        ids.push(r.id);
    }
    return { state: state, ids: ids };
}

test('BO9-1 自检没有遗留问题，并给出一行读数', () => {
    const sc = visitorSelfCheck();
    assert.equal(sc.ok, true, '自检问题：' + sc.problems.join(','));
    assert.deepEqual(sc.problems, []);
    assert.match(sc.line, /^访客：待批 0 · 放行 1/);
});

test('BO9-2 常量是闭集（状态三态 / 事件五种 / 两个上限）', () => {
    assert.equal(VISITOR_VERSION, 1);
    assert.deepEqual(STATUSES.slice(), ['pending', 'approved', 'denied']);
    assert.equal(STATUS_LABELS.pending, '待批');
    assert.deepEqual(EVENT_KINDS.slice(), ['registered', 'approved', 'denied', 'blocked', 'unblocked']);
    assert.equal(VISITOR_MAX, 80);
    assert.equal(VISITOR_HARD_MAX, 400);
    assert.equal(BLOCKLIST_MAX, 40);
    assert.equal(HISTORY_DEFAULT, 8);
});

test('BO9-3 登记：空名与纯空格名都拒收，正常登记给 v1 且是待批', () => {
    const empty = createVisitorState();
    assert.equal(registerVisitor(empty, { name: '', at: 1 }).reason, 'name-required');
    assert.equal(registerVisitor(empty, { name: '   ', at: 1 }).reason, 'name-required');
    assert.equal(registerVisitor(empty, { name: '阿海' }).reason, 'at-required', '时间必须由调用方给');
    const r = registerVisitor(empty, { name: '  阿海 ', purpose: '送水', at: 10 });
    assert.equal(r.ok, true);
    assert.equal(r.id, 'v1');
    assert.equal(r.state.visitors.length, 1);
    assert.equal(r.state.visitors[0].name, '阿海', '名字首尾空白要去掉');
    assert.equal(r.state.visitors[0].status, 'pending');
    assert.equal(r.state.events.length, 1);
    assert.equal(r.state.events[0].kind, 'registered');
    assert.equal(empty.visitors.length, 0, '纯函数：旧状态不许被改');
});

test('BO9-4 登记：同名还在待批时不重复登记，账一个字不改', () => {
    const { state } = seed([{ name: '阿海', at: 10 }]);
    const again = registerVisitor(state, { name: '阿海', at: 11, purpose: '又来了' });
    assert.equal(again.ok, false);
    assert.equal(again.reason, 'duplicate-pending');
    assert.equal(again.id, 'v1');
    assert.equal(again.state.visitors.length, 1);
    assert.equal(again.state.visitors[0].purpose, '', '第二次的来意不许覆盖第一次');
    /* 裁决之后同名可以再登记（不同一次拜访）。 */
    const dec = decideVisitor(state, 'v1', 'deny', 12);
    const third = registerVisitor(dec.state, { name: '阿海', at: 13 });
    assert.equal(third.ok, true);
    assert.equal(third.id, 'v2');
});

test('BO9-5 登记：名单里的人直接拒，并把在哪一天入册说出来', () => {
    const b = blockVisitor(createVisitorState(), { name: '小满', at: 100, reason: '骚扰' });
    const r = registerVisitor(b.state, { name: '小满', at: 101 });
    assert.equal(r.ok, false);
    assert.equal(r.reason, 'blocked');
    assert.match(r.note, /拉黑名单/);
    assert.match(r.note, /100/);
    assert.equal(r.state.visitors.length, 0);
});

test('BO9-6 审批：放行与拒绝都落 decidedAt，并各记一条事件', () => {
    const s1 = seed([{ name: '阿海', at: 10 }, { name: '小满', at: 11 }]);
    const a = decideVisitor(s1.state, s1.ids[0], 'approve', 20);
    assert.equal(a.ok, true);
    assert.equal(a.status, 'approved');
    assert.equal(a.state.visitors[0].status, 'approved');
    assert.equal(a.state.visitors[0].decidedAt, 20);
    assert.equal(a.state.events[a.state.events.length - 1].kind, 'approved');
    const d = decideVisitor(s1.state, s1.ids[1], 'deny', 21);
    assert.equal(d.ok, true);
    assert.equal(d.state.visitors[1].status, 'denied');
    assert.equal(d.state.visitors[1].decidedAt, 21);
});

test('BO9-7 审批：重复裁决 / 非法裁决 / 不存在的 id 各自点名', () => {
    const s1 = seed([{ name: '阿海', at: 10 }]);
    const one = decideVisitor(s1.state, 'v1', 'approve', 20);
    const twice = decideVisitor(one.state, 'v1', 'deny', 21);
    assert.equal(twice.ok, false);
    assert.equal(twice.reason, 'already-decided');
    assert.equal(twice.current, 'approved', '要说清现在是哪一态');
    assert.equal(twice.state.visitors[0].status, 'approved', '第二次裁决不许改账');
    assert.equal(decideVisitor(s1.state, 'v1', 'maybe', 20).reason, 'bad-decision');
    assert.equal(decideVisitor(s1.state, 'v9', 'approve', 20).reason, 'not-found');
    assert.equal(decideVisitor(s1.state, 'v1', 'approve').reason, 'at-required');
});

test('BO9-8 审批：名单里的人连放行也不许批', () => {
    const s1 = seed([{ name: '阿海', at: 10 }]);
    /* 先入名单（此时待批会被连坐作废），再拿一条新的待批来试放行拦截。 */
    const b = blockVisitor(s1.state, { name: '阿海', at: 20, reason: '翻脸' });
    assert.equal(b.voided.length, 1, '入册要把待批作废');
    const fresh = seed([{ name: '阿海', at: 30 }]);
    const blocked = blockVisitor(fresh.state, { name: '阿海', at: 31 });
    assert.equal(blocked.ok, true);
    /* 手工造一条「名单里有、条目还挂着待批」的脏账，验证放行被拦。 */
    const dirty = normalizeVisitorState({
        visitors: [{ id: 'v7', name: '阿海', at: 40, status: 'pending' }],
        blocklist: [{ name: '阿海', at: 41 }],
        seq: 7
    });
    const r = decideVisitor(dirty, 'v7', 'approve', 42);
    assert.equal(r.ok, false);
    assert.equal(r.reason, 'blocked-visitor');
    assert.equal(r.state.visitors[0].status, 'pending');
});

test('BO9-9 历史：倒序、按状态计数、空账与截断各说各的', () => {
    const s1 = seed([{ name: 'A', at: 10 }, { name: 'B', at: 20 }, { name: 'C', at: 30 }]);
    const one = decideVisitor(s1.state, 'v1', 'approve', 40);
    const two = decideVisitor(one.state, 'v2', 'deny', 41);
    const h = historyOf(two.state, 2);
    assert.equal(h.total, 3);
    assert.equal(h.shown, 2);
    assert.equal(h.dropped, 1);
    assert.deepEqual(h.rows.map((v) => v.name), ['C', 'B'], '最近登记的在最前');
    assert.deepEqual(h.counts, { pending: 1, approved: 1, denied: 1 });
    assert.match(h.line, /1 待批 \/ 1 已放行 \/ 1 已拒绝/);
    const empty = historyOf(createVisitorState());
    assert.equal(empty.empty, true);
    assert.equal(empty.total, 0);
    assert.match(empty.line, /还没有登记过任何访客/);
});

test('BO9-10 通知：没登记过 / 都处理完了 / 有待批，三态严格分开', () => {
    const none = notificationsOf(createVisitorState());
    assert.equal(none.state, 'no-entry');
    assert.match(none.line, /还没有访客登记/);
    const s1 = seed([{ name: 'A', at: 10 }, { name: 'B', at: 11 }]);
    const done = decideVisitor(decideVisitor(s1.state, 'v1', 'approve', 20).state, 'v2', 'deny', 21);
    const clear = notificationsOf(done.state);
    assert.equal(clear.state, 'clear');
    assert.equal(clear.unread, 0);
    assert.match(clear.line, /没有待批/);
    assert.doesNotMatch(clear.line, /全部通过/, '清空不许写成全部通过');
    const pending = notificationsOf(s1.state);
    assert.equal(pending.state, 'pending');
    assert.equal(pending.unread, 2);
    assert.deepEqual(pending.pending.map((v) => v.name), ['A', 'B']);
    assert.match(pending.line, /2 位访客在等主人裁决/);
});

test('BO9-11 拉黑：入册连坐作废同名待批，并给作废回执', () => {
    const s1 = seed([{ name: '小满', at: 10 }, { name: '阿海', at: 11 }]);
    const b = blockVisitor(s1.state, { name: '小满', at: 20, reason: '骚扰' });
    assert.equal(b.ok, true);
    assert.deepEqual(b.voided, ['v1']);
    assert.match(b.note, /作废 1 条待批/);
    const voided = b.state.visitors.filter((v) => v.id === 'v1')[0];
    assert.equal(voided.status, 'denied');
    assert.equal(voided.decidedAt, 20);
    assert.equal(b.state.visitors.filter((v) => v.id === 'v2')[0].status, 'pending', '别人不受牵连');
    assert.equal(blockVisitor(b.state, { name: '小满', at: 21 }).reason, 'duplicate-block');
    assert.equal(blockVisitor(b.state, { name: '' , at: 22 }).reason, 'name-required');
    assert.equal(blockVisitor(b.state, { name: '新面孔' }).reason, 'at-required');
});

test('BO9-12 名单：移出之后能再登记，移出不存在的名字如实说', () => {
    const b = blockVisitor(createVisitorState(), { name: '小满', at: 10, reason: '骚扰' });
    assert.equal(blocklistOf(b.state).rows.length, 1);
    assert.match(blocklistOf(b.state).line, /小满/);
    const u = unblockVisitor(b.state, '小满', 20);
    assert.equal(u.ok, true);
    assert.equal(blockedEntryOf(u.state, '小满'), null);
    assert.equal(unblockVisitor(b.state, '路人', 21).reason, 'not-found');
    assert.equal(unblockVisitor(b.state, '', 21).reason, 'name-required');
    assert.equal(registerVisitor(u.state, { name: '小满', at: 22 }).ok, true);
    assert.match(blocklistOf(createVisitorState()).line, /空/);
});

test('BO9-13 名单上限：满册拒收，不悄悄挤掉别人', () => {
    let state = createVisitorState();
    for (let i = 0; i < BLOCKLIST_MAX; i++) {
        const r = blockVisitor(state, { name: 'X' + String(i), at: i });
        assert.equal(r.ok, true);
        state = r.state;
    }
    const full = blockVisitor(state, { name: '再来一个', at: 99 });
    assert.equal(full.ok, false);
    assert.equal(full.reason, 'blocklist-full');
    assert.equal(full.state.blocklist.length, BLOCKLIST_MAX);
});

test('BO9-14 导出：两次逐字相同、改一笔必变、带 8 位校验、名单独立成行', () => {
    const s1 = seed([{ name: '阿海', at: 10, purpose: '送水' }]);
    const one = decideVisitor(s1.state, 'v1', 'approve', 20);
    const e1 = exportOf(one.state);
    assert.equal(e1, exportOf(one.state), '同一份账两次导出必须逐字相同');
    const tail = e1.split('\n').slice(-1)[0];
    assert.match(tail, /^#[0-9a-f]{8}$/);
    const changed = decideVisitor(s1.state, 'v1', 'deny', 20);
    assert.notEqual(exportOf(changed.state), e1, '换一个裁决结果必须改导出');
    const b = blockVisitor(one.state, { name: '小满', at: 30, reason: '骚扰' });
    const e2 = exportOf(b.state);
    assert.match(e2, /^block \| 小满 \| 30 \| 骚扰$/m);
    assert.match(e2, /阿海 \| 已放行 \| 10 \| 送水/);
});

test('BO9-15 一行读数：空账与有账两种口径', () => {
    assert.match(visitorLine(createVisitorState()), /还没有账/);
    const s1 = seed([{ name: 'A', at: 10 }, { name: 'B', at: 11 }]);
    const one = decideVisitor(s1.state, 'v1', 'approve', 20);
    const line = visitorLine(one.state);
    assert.match(line, /待批 1/);
    assert.match(line, /放行 1/);
    assert.match(line, /名单 0/);
    assert.match(line, /历史 2 笔/);
});

test('BO9-16 归一化：无名丢、认不出的状态落 denied、重复 id 与重名名单只留第一条', () => {
    const dirty = normalizeVisitorState({
        visitors: [
            { id: 'v1', name: '阿海', at: 10, status: 'approved' },
            { id: 'v1', name: '重复 ID', at: 11, status: 'pending' },
            { name: '', at: 12 },
            { name: '   ', at: 12 },
            { name: '怪客', at: 13, status: 'maybe' },
            { name: '没时间', status: 'pending' }
        ],
        blocklist: [{ name: '小满', at: 1 }, { name: '小满', at: 2 }, { name: '' }],
        events: [{ kind: 'registered', name: '阿海', at: 10 }, { kind: '乱来', name: 'x', at: 1 }],
        seq: 6
    });
    assert.equal(dirty.visitors.length, 2, '只留 v1 与怪客');
    assert.equal(dirty.visitors[1].name, '怪客');
    assert.equal(dirty.visitors[1].status, 'denied', '认不出的状态一律按未放行');
    assert.equal(dirty.blocklist.length, 1);
    assert.equal(dirty.events.length, 1, '认不出的种类丢');
    assert.equal(dirty.seq, 6);
    assert.equal(normalizeVisitorState(null).visitors.length, 0);
});

test('BO9-17 上限：待批一条都不挤；挤只挤最老的已裁决', () => {
    let state = createVisitorState();
    for (let i = 0; i < VISITOR_MAX; i++) {
        const r = registerVisitor(state, { name: 'V' + String(i), at: i });
        assert.equal(r.ok, true);
        state = r.state;
    }
    const over = registerVisitor(state, { name: '第81', at: 100 });
    assert.equal(over.ok, true);
    assert.equal(over.dropped, 0, '全是待批时宁可超上限，也不偷偷撤主人的待办');
    assert.equal(over.state.visitors.length, VISITOR_MAX + 1);
    const decided = decideVisitor(over.state, 'v1', 'approve', 200).state;
    const next = registerVisitor(decided, { name: '第82', at: 201 });
    assert.equal(next.dropped, 1);
    assert.equal(next.state.visitors.some((v) => v.id === 'v1'), false, '被挤掉的是最老的已裁决那条');
    assert.equal(next.state.visitors.length, VISITOR_MAX + 1);
});

test('BO9-18 纯函数：每一步都回新状态，旧状态一个字段都不动', () => {
    const s0 = createVisitorState();
    const r1 = registerVisitor(s0, { name: '阿海', at: 10 });
    const r2 = decideVisitor(r1.state, 'v1', 'approve', 20);
    const r3 = blockVisitor(r2.state, { name: '小满', at: 30 });
    const r4 = unblockVisitor(r3.state, '小满', 40);
    assert.equal(s0.visitors.length, 0);
    assert.equal(s0.events.length, 0);
    assert.equal(r1.state.visitors[0].status, 'pending');
    assert.equal(r2.state.visitors[0].status, 'approved');
    assert.equal(r3.state.blocklist.length, 1);
    assert.equal(r4.state.blocklist.length, 0);
    assert.notEqual(r4.state, r3.state);
});

test('BO9-19 真接线：App 构造期跑自检，六个出口都在', async () => {
    const { AccessdeskApp } = await import(APP.href);
    const src = readFileSync(APP, 'utf8');
    assert.match(src, /visitorSelfCheck\(\)/);
    assert.match(src, /createVisitorState\(\)/);
    for (const name of ['visitorOverview', 'registerVisitor', 'decideVisitor', 'blockVisitor', 'unblockVisitor', 'visitorExportText', 'visitorAttach']) {
        assert.match(src, new RegExp(name + '\\('), '缺少出口 ' + name);
    }
    const app = new AccessdeskApp(null, null);
    assert.equal(app._visitorSurface.ok, true);
    assert.equal(app._visitors.visitors.length, 0);
    const ov = app.visitorOverview();
    assert.equal(ov.ok, true);
    assert.equal(ov.surfaceOk, true);
    assert.match(ov.line, /还没有账/);
    assert.equal(ov.notify.state, 'no-entry');
    assert.equal(ov.history.empty, true);
    assert.equal(ov.blocklist.empty, true);
    assert.match(ov.exportText, /^访客账 v1/);
});

test('BO9-20 真接线：登记到导出走一遍完整回路', async () => {
    const { AccessdeskApp } = await import(APP.href);
    const app = new AccessdeskApp(null, null);
    const reg = app.registerVisitor({ name: '阿海', purpose: '送水', at: 100 });
    assert.equal(reg.ok, true);
    assert.equal(app._visitors.visitors.length, 1);
    assert.equal(app.visitorOverview().notify.state, 'pending');
    const dec = app.decideVisitor('v1', 'approve', 101);
    assert.equal(dec.ok, true);
    assert.match(app.visitorOverview().line, /放行 1/);
    assert.equal(app.visitorOverview().notify.state, 'clear');
    const blk = app.blockVisitor({ name: '小满', at: 102, reason: '骚扰' });
    assert.equal(blk.ok, true);
    assert.match(app.visitorOverview().blocklist.line, /小满/);
    assert.match(app.visitorExportText(), /阿海 \| 已放行 \| 100 \| 送水/);
    assert.equal(app.registerVisitor({ name: '小满', at: 103 }).reason, 'blocked');
    assert.equal(app.unblockVisitor('小满', 104).ok, true);
    assert.equal(app.registerVisitor({ name: '小满', at: 105 }).ok, true);
});

test('BO9-21 真接线：宿主可以把上一份账灌回来（visitorAttach）', async () => {
    const { AccessdeskApp } = await import(APP.href);
    const app = new AccessdeskApp(null, null);
    const back = app.visitorAttach({
        visitors: [
            { id: 'v1', name: '老周', at: 5, status: 'approved', purpose: '修水管' },
            { id: 'v2', name: '陌生', at: 6, status: 'pending' }
        ],
        blocklist: [{ name: '骗子', at: 4, reason: '冒充' }],
        seq: 2
    });
    assert.equal(back.ok, true);
    assert.match(back.line, /待批 1/);
    const ov = app.visitorOverview();
    assert.equal(ov.history.total, 2);
    assert.equal(ov.notify.state, 'pending');
    assert.equal(ov.blocklist.rows.length, 1);
    /* 灌回来的账要能继续往下走：裁决新账里的那条。 */
    assert.equal(app.decideVisitor('v2', 'deny', 7).ok, true);
    assert.match(app.visitorOverview().line, /拒绝 1/);
    /* 脏账照样收口：认不出的状态按未放行，无名条目丢。 */
    const dirty = app.visitorAttach({ visitors: [{ id: 'v8', name: '怪', at: 9, status: 'whatever' }, { name: '' }] });
    assert.equal(dirty.state.visitors.length, 1);
    assert.equal(dirty.state.visitors[0].status, 'denied');
});

test('BO9-22 真接线：视图把访客段摆出来（登记 / 待批 / 名单 / 导出都在）', async () => {
    const { AccessdeskView } = await import(VIEW.href);
    const { AccessdeskApp } = await import(APP.href);
    const app = new AccessdeskApp(null, null);
    const view = new AccessdeskView(app);
    const vm = { guard: {}, plan: null, levels: [], themes: [], stateMark: {}, countsOut: {}, focusRingOut: {}, problems: {}, selfCheck: null, note: '', flash: '', journal: { rows: [], text: '', empty: true, dropped: 0 } };
    const empty = view._html(vm);
    assert.match(empty, /访客登记（通行台）/);
    assert.match(empty, /data-axd-v=\"register\"/);
    assert.match(empty, /data-axd-v=\"block\"/);
    assert.match(empty, /data-axd-v=\"unblock\"/);
    assert.match(empty, /data-axd-v=\"export\"/);
    assert.match(empty, /data-axd-v-notify=\"no-entry\"/);
    assert.match(empty, /还没有账/);
    /* 有账之后：待批行出现放行 / 拒绝两个按钮，历史与名单都上屏 */
    app.registerVisitor({ name: '阿海', purpose: '送水', at: 100 });
    app.blockVisitor({ name: '小满', at: 101, reason: '骚扰' });
    const html = view._html(vm);
    assert.match(html, /data-axd-v=\"approve\" data-axd-v-id=\"v1\"/);
    assert.match(html, /data-axd-v=\"deny\" data-axd-v-id=\"v1\"/);
    assert.match(html, /data-axd-v-notify=\"pending\"/);
    assert.match(html, /小满/);
    assert.match(html, /阿海/);
    /* 导出一次：文本落进页面的导出区 */
    view._exportText = app.visitorExportText();
    assert.match(view._html(vm), /data-axd-v-export=\"1\"/);
    /* 返回包翻人话：成功与失败分开说 */
    const { visitorResultText } = await import(VIEW.href);
    assert.match(visitorResultText('register', { ok: true, id: 'v3' }), /已登记 v3/);
    assert.match(visitorResultText('register', { ok: false, reason: 'name-required' }), /名字不能空/);
    assert.match(visitorResultText('decide', { ok: false, reason: 'already-decided' }), /已经裁决过/);
    assert.match(visitorResultText('x', { ok: false, reason: 'weird-code' }), /没成：weird-code/);
    const src = readFileSync(VIEW, 'utf8');
    assert.match(src, /_visitors\(vm\)/);
    assert.match(src, /data-axd-v/);
    assert.match(src, /_flashNote/);
    assert.match(src, /wallNow/);
});