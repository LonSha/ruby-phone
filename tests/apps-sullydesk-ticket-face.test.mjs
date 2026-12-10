/* tests/apps-sullydesk-ticket-face.test.mjs — R28-BO10 治理工单可玩面
 * 覆盖六件事（开单 / 回复 / 关闭 / 优先级 / 模板 / 统计）+ 六条纪律 + App 与视图真接线。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
    TICKET_VERSION,
    PRIORITIES,
    PRIORITY_LABELS,
    STATUSES,
    STATUS_LABELS,
    REPLY_MAX,
    TICKET_MAX,
    TICKET_HARD_MAX,
    TEMPLATES,
    createTicketState,
    normalizeTicketState,
    openTicket,
    replyTicket,
    closeTicket,
    setPriority,
    templatesOf,
    applyTemplate,
    statisticsOf,
    ticketLine,
    ticketSelfCheck
} from '../apps/sullydesk/ticket-desk-face.js';

const FACE = new URL('../apps/sullydesk/ticket-desk-face.js', import.meta.url);
const APP = new URL('../apps/sullydesk/sullydesk-app.js', import.meta.url);
const VIEW = new URL('../apps/sullydesk/sullydesk-view.js', import.meta.url);

/** 开一串单，返回 { state, ids }。 */
function seed(list) {
    let state = createTicketState();
    const ids = [];
    for (const spec of list) {
        const r = openTicket(state, spec);
        assert.equal(r.ok, true, '夹具开单失败：' + String(r.reason));
        state = r.state;
        ids.push(r.id);
    }
    return { state: state, ids: ids };
}

test('BO10-1 自检没有遗留问题，并给出一行读数', () => {
    const sc = ticketSelfCheck();
    assert.equal(sc.ok, true, '自检问题：' + sc.problems.join(','));
    assert.deepEqual(sc.problems, []);
    assert.match(sc.line, /^工单：待处理 2/);
});

test('BO10-2 常量是闭集（优先级四档 / 状态三态 / 模板四个 / 两个上限）', () => {
    assert.equal(TICKET_VERSION, 1);
    assert.deepEqual(PRIORITIES.slice(), ['low', 'normal', 'high', 'urgent']);
    assert.equal(PRIORITY_LABELS.urgent, '紧急');
    assert.deepEqual(STATUSES.slice(), ['open', 'replied', 'closed']);
    assert.equal(STATUS_LABELS.replied, '已回复');
    assert.deepEqual(TEMPLATES.map((t) => t.id), ['mask', 'revoke', 'train', 'none']);
    assert.equal(TEMPLATES.length, 4);
    assert.equal(REPLY_MAX, 40);
    assert.equal(TICKET_MAX, 120);
    assert.equal(TICKET_HARD_MAX, 400);
});

test('BO10-3 开单：空标题、缺时间、非法优先级、认不出的模板各自点名', () => {
    const base = createTicketState();
    assert.equal(openTicket(base, { title: '', at: 1 }).reason, 'title-required');
    assert.equal(openTicket(base, { title: '   ', at: 1 }).reason, 'title-required');
    assert.equal(openTicket(base, { title: '有标题' }).reason, 'at-required');
    assert.equal(openTicket(base, { title: '有标题', at: 1, priority: 'someday' }).reason, 'bad-priority');
    assert.equal(openTicket(base, { title: '有标题', at: 1, templateId: 'nope' }).reason, 'bad-template');
    assert.equal(base.tickets.length, 0, '拒收一律不改账');
    const ok = openTicket(base, { title: '  导出里有 secret ', at: 10 });
    assert.equal(ok.ok, true);
    assert.equal(ok.id, 'T1');
    assert.equal(ok.row.title, '导出里有 secret', '标题首尾空白要去掉');
    assert.equal(ok.row.priority, 'normal', '没给优先级按普通');
    assert.equal(ok.row.status, 'open');
});

test('BO10-4 开单：模板只填正文，自己写的正文优先', () => {
    const base = createTicketState();
    const tpl = openTicket(base, { title: '套模板', at: 10, templateId: 'mask' });
    assert.equal(tpl.bodyFrom, 'template');
    assert.equal(tpl.row.body, TEMPLATES[0].body);
    assert.equal(tpl.row.templateId, 'mask');
    const mine = openTicket(base, { title: '自己写', at: 11, body: '我自己的处置', templateId: 'revoke' });
    assert.equal(mine.bodyFrom, 'input');
    assert.equal(mine.row.body, '我自己的处置');
    assert.equal(mine.row.templateId, 'revoke', '模板名仍记下来（只是没覆盖正文）');
    const plain = openTicket(base, { title: '都不给', at: 12 });
    assert.equal(plain.row.body, '');
    assert.equal(plain.row.templateId, '');
});

test('BO10-5 回复：一条之后变已回复，空文本与找不到各自点名', () => {
    const s1 = seed([{ title: 'A', at: 10 }]);
    const r = replyTicket(s1.state, 'T1', '  先别发 ', 20);
    assert.equal(r.ok, true);
    assert.equal(r.count, 1);
    assert.equal(r.reply.text, '先别发');
    assert.equal(r.row.status, 'replied');
    assert.equal(r.row.updatedAt, 20);
    assert.equal(replyTicket(s1.state, 'T1', '  ', 20).reason, 'text-required');
    assert.equal(replyTicket(s1.state, 'T9', 'x', 20).reason, 'not-found');
    assert.equal(replyTicket(s1.state, 'T1', 'x').reason, 'at-required');
    const two = replyTicket(r.state, 'T1', '第二条', 21);
    assert.equal(two.count, 2);
    assert.equal(two.row.replies[1].text, '第二条');
});

test('BO10-6 关闭：关不上没单、重复关闭只说已关、关闭后不许再回', () => {
    const s1 = seed([{ title: 'A', at: 10 }]);
    assert.equal(closeTicket(s1.state, 'T9', '', 20).reason, 'not-found');
    assert.equal(closeTicket(s1.state, 'T1', '', undefined).reason, 'at-required');
    const c = closeTicket(s1.state, 'T1', '已换成打码版', 20);
    assert.equal(c.ok, true);
    assert.equal(c.row.status, 'closed');
    assert.equal(c.row.closedAt, 20);
    assert.equal(c.row.closeReason, '已换成打码版');
    assert.equal(closeTicket(c.state, 'T1', '再关一次', 21).reason, 'already-closed');
    assert.equal(c.state.tickets[0].closeReason, '已换成打码版', '第二次关闭不许改原因');
    assert.equal(replyTicket(c.state, 'T1', '还想再说', 22).reason, 'already-closed');
    assert.equal(c.state.tickets[0].replies.length, 0);
});

test('BO10-7 优先级：四档可改、非法拒收、已关闭不许改、同值回 unchanged', () => {
    const s1 = seed([{ title: 'A', at: 10 }]);
    const up = setPriority(s1.state, 'T1', 'urgent', 20);
    assert.equal(up.ok, true);
    assert.equal(up.before, 'normal');
    assert.equal(up.row.priority, 'urgent');
    assert.equal(up.unchanged, false);
    const same = setPriority(up.state, 'T1', 'urgent', 21);
    assert.equal(same.ok, true);
    assert.equal(same.unchanged, true);
    assert.equal(setPriority(s1.state, 'T1', 'someday', 22).reason, 'bad-priority');
    assert.equal(setPriority(s1.state, 'T9', 'low', 22).reason, 'not-found');
    const closed = closeTicket(s1.state, 'T1', '', 30);
    assert.equal(setPriority(closed.state, 'T1', 'low', 31).reason, 'already-closed');
    assert.equal(closed.state.tickets[0].priority, 'normal');
});

test('BO10-8 模板：清单四个；套用只填正文；关闭后不许套；名字认不出拒收', () => {
    const tl = templatesOf();
    assert.equal(tl.rows.length, 4);
    assert.match(tl.line, /处理模板：4 个/);
    const s1 = seed([{ title: '空正文', at: 10 }]);
    const ap = applyTemplate(s1.state, 'T1', 'revoke', 20);
    assert.equal(ap.ok, true);
    assert.equal(ap.applied, true);
    assert.equal(ap.row.body, TEMPLATES[1].body);
    assert.equal(ap.row.templateId, 'revoke');
    assert.equal(applyTemplate(s1.state, 'T1', 'nope', 21).reason, 'bad-template');
    const closed = closeTicket(s1.state, 'T1', '', 30);
    assert.equal(applyTemplate(closed.state, 'T1', 'mask', 31).reason, 'already-closed');
    const has = openTicket(s1.state, { title: '已有正文', at: 11, body: '我写的' });
    const keep = applyTemplate(has.state, 'T2', 'mask', 21);
    assert.equal(keep.ok, true);
    assert.equal(keep.applied, false);
    assert.match(keep.note, /不覆盖/);
    assert.equal(keep.state.tickets[1].body, '我写的');
});

test('BO10-9 统计：空账、按状态与优先级计数、最老未关闭与其年龄', () => {
    const empty = statisticsOf(createTicketState());
    assert.equal(empty.total, 0);
    assert.equal(empty.empty, true);
    assert.equal(empty.oldest, null);
    assert.match(empty.line, /一张单都还没有/);
    const s1 = seed([{ title: 'A', at: 100 }, { title: 'B', at: 200, priority: 'urgent' }]);
    const st = statisticsOf(s1.state, 3600100);
    assert.equal(st.total, 2);
    assert.equal(st.byStatus.open, 2);
    assert.equal(st.byStatus.closed, 0);
    assert.equal(st.byPriority.urgent, 1);
    assert.equal(st.byPriority.normal, 1);
    assert.deepEqual(Object.keys(st.byPriority).sort(), ['high', 'low', 'normal', 'urgent']);
    assert.equal(st.oldest.id, 'T1');
    assert.equal(st.oldest.ageHours, 1);
    assert.equal(st.replies, 0);
    const noNow = statisticsOf(s1.state);
    assert.equal(noNow.oldest.ageHours, null, '没给当前时刻就不编年龄');
});

test('BO10-10 统计：最老未关闭会随关闭换人；全关之后如实说没有', () => {
    const s1 = seed([{ title: 'A', at: 100 }, { title: 'B', at: 200 }]);
    const one = closeTicket(s1.state, 'T1', '', 300);
    assert.equal(statisticsOf(one.state, 400).oldest.id, 'T2');
    const all = closeTicket(one.state, 'T2', '', 301);
    const st = statisticsOf(all.state, 400);
    assert.equal(st.oldest, null);
    assert.equal(st.notClosed, 0);
    assert.equal(st.byStatus.closed, 2);
});

test('BO10-11 一行读数：空账与有账两口径，紧急只数未关闭的', () => {
    assert.match(ticketLine(createTicketState()), /还没有账/);
    const s1 = seed([{ title: 'A', at: 10, priority: 'urgent' }]);
    assert.match(ticketLine(s1.state), /紧急未关 1/);
    const closed = closeTicket(s1.state, 'T1', '', 20);
    assert.match(ticketLine(closed.state), /紧急未关 0/);
    assert.match(ticketLine(closed.state), /已关闭 1/);
});

test('BO10-12 归一化：无标题丢、状态与优先级按闭集收口、重复 id 只留第一条', () => {
    const dirty = normalizeTicketState({
        tickets: [
            { id: 'T1', title: 'A', createdAt: 10, status: 'replied', priority: 'high' },
            { id: 'T1', title: '重复', createdAt: 11 },
            { title: '', createdAt: 12 },
            { title: '没时间' },
            { id: 'T2', title: '怪状态', createdAt: 13, status: 'somehow', priority: 'someday', templateId: 'nope' },
            { id: 'T3', title: '空回复', createdAt: 14, replies: [{ text: '  ', at: 1 }, { text: '有内容', at: 2 }] }
        ],
        seq: 3
    });
    assert.equal(dirty.tickets.length, 3, 'T1 / T2 / T3');
    assert.equal(dirty.tickets[1].status, 'open', '认不出的状态按待处理');
    assert.equal(dirty.tickets[1].priority, 'normal', '认不出的优先级按普通');
    assert.equal(dirty.tickets[1].templateId, '');
    assert.equal(dirty.tickets[2].replies.length, 1, '空回复丢');
    assert.equal(normalizeTicketState(null).tickets.length, 0);
});

test('BO10-13 上限：未关闭一张都不挤；挤只挤最老的已关闭', () => {
    let state = createTicketState();
    for (let i = 0; i < TICKET_MAX; i++) {
        const r = openTicket(state, { title: 'T' + String(i), at: i });
        assert.equal(r.ok, true);
        state = r.state;
    }
    const over = openTicket(state, { title: '第121', at: 1000 });
    assert.equal(over.ok, true);
    assert.equal(over.dropped, 0, '全是未关闭时宁可超上限');
    assert.equal(over.state.tickets.length, TICKET_MAX + 1);
    const closed = closeTicket(over.state, 'T1', '', 1001).state;
    const next = openTicket(closed, { title: '第122', at: 1002 });
    assert.equal(next.dropped, 1);
    assert.equal(next.state.tickets.some((t) => t.id === 'T1'), false);
    assert.equal(next.state.tickets.length, TICKET_MAX + 1);
});

test('BO10-14 回复上限：超出挤最早的一条并计数', () => {
    let state = openTicket(createTicketState(), { title: '吵', at: 0 }).state;
    for (let i = 0; i < REPLY_MAX; i++) {
        const r = replyTicket(state, 'T1', '第' + String(i) + '条', i + 1);
        assert.equal(r.ok, true);
        assert.equal(r.dropped, 0);
        state = r.state;
    }
    const over = replyTicket(state, 'T1', '多出来的一条', 100);
    assert.equal(over.ok, true);
    assert.equal(over.dropped, 1);
    assert.equal(over.count, REPLY_MAX);
    assert.equal(over.state.tickets[0].replies[0].text, '第1条', '最早那条被挤掉');
    assert.equal(over.state.tickets[0].replies.slice(-1)[0].text, '多出来的一条');
});

test('BO10-15 纯函数：每一步都回新状态，旧状态一个字段都不动', () => {
    const s0 = createTicketState();
    const o = openTicket(s0, { title: 'A', at: 10 });
    const r = replyTicket(o.state, 'T1', 'x', 20);
    const c = closeTicket(r.state, 'T1', 'done', 30);
    const p = setPriority(o.state, 'T1', 'urgent', 21);
    const t = applyTemplate(o.state, 'T1', 'mask', 22);
    assert.equal(s0.tickets.length, 0);
    assert.equal(o.state.tickets[0].status, 'open');
    assert.equal(o.state.tickets[0].replies.length, 0);
    assert.equal(r.state.tickets[0].status, 'replied');
    assert.equal(r.state.tickets[0].closedAt, null);
    assert.equal(c.state.tickets[0].status, 'closed');
    assert.equal(p.state.tickets[0].priority, 'urgent');
    assert.equal(t.state.tickets[0].body, TEMPLATES[0].body);
    assert.notEqual(c.state, r.state);
});

test('BO10-16 统计是确定性的：同一份账两次结果逐字相同', () => {
    const s1 = seed([{ title: 'B', at: 200 }, { title: 'A', at: 100 }, { title: 'C', at: 150, priority: 'high' }]);
    const a = statisticsOf(s1.state, 3600000);
    const b = statisticsOf(s1.state, 3600000);
    assert.deepEqual(a, b);
    assert.equal(a.oldest.id, 'T2', '按登记时间不是按数组顺序');
});

test('BO10-17 真接线：App 构造期跑自检，六个出口都在', async () => {
    const { SullydeskApp } = await import(APP.href);
    const src = readFileSync(APP, 'utf8');
    assert.match(src, /ticketSelfCheck\(\)/);
    assert.match(src, /createTicketState\(\)/);
    for (const name of ['ticketOverview', 'openTicket', 'replyTicket', 'closeTicket', 'setTicketPriority', 'applyTicketTemplate', 'selectTicket', 'ticketAttach']) {
        assert.match(src, new RegExp(name + '\\('), '缺少出口 ' + name);
    }
    const app = new SullydeskApp(null, null);
    assert.equal(app._ticketSurface.ok, true);
    const ov = app.ticketOverview();
    assert.equal(ov.ok, true);
    assert.equal(ov.surfaceOk, true);
    assert.match(ov.line, /还没有账/);
    assert.equal(ov.stats.empty, true);
    assert.equal(ov.tickets.length, 0);
    assert.equal(ov.templates.rows.length, 4);
    assert.equal(ov.selected, '');
});

test('BO10-18 真接线：从开单到关闭走一遍完整回路', async () => {
    const { SullydeskApp } = await import(APP.href);
    const app = new SullydeskApp(null, null);
    const o = app.openTicket({ title: '导出里有 secret', at: 100, priority: 'high', templateId: 'mask' });
    assert.equal(o.ok, true);
    assert.equal(app._ticketSelected, 'T1', '开完自动选中');
    assert.equal(app.ticketOverview().stats.total, 1);
    const r = app.replyTicket('T1', '先别发给对方', 101);
    assert.equal(r.ok, true);
    assert.match(app.ticketOverview().line, /已回复 1/);
    const p = app.setTicketPriority('T1', 'urgent', 102);
    assert.equal(p.ok, true);
    assert.match(app.ticketOverview().line, /紧急未关 1/);
    const t = app.applyTicketTemplate('T1', 'none', 103);
    assert.equal(t.applied, false, '已有模板正文就不覆盖');
    const c = app.closeTicket('T1', '已换打码版', 104);
    assert.equal(c.ok, true);
    assert.equal(app.ticketOverview().stats.oldest, null);
    assert.match(app.ticketOverview().line, /已关闭 1/);
    assert.equal(app.replyTicket('T1', '再说一句', 105).reason, 'already-closed');
});

test('BO10-19 真接线：宿主可以把上一份账灌回来（ticketAttach）', async () => {
    const { SullydeskApp } = await import(APP.href);
    const app = new SullydeskApp(null, null);
    const back = app.ticketAttach({
        tickets: [
            { id: 'T1', title: '老单', createdAt: 5, status: 'replied', priority: 'low', replies: [{ text: '回过', at: 6 }] },
            { id: 'T2', title: '新单', createdAt: 7 }
        ],
        seq: 2
    });
    assert.equal(back.ok, true);
    assert.match(back.line, /共 2 张/);
    const ov = app.ticketOverview();
    assert.equal(ov.stats.total, 2);
    assert.equal(ov.stats.byStatus.replied, 1);
    assert.equal(ov.stats.replies, 1);
    assert.equal(app.selectTicket('T2'), 'T2');
    assert.equal(app.ticketOverview().selected, 'T2');
    /* 灌回来的账能继续往下走；脏账照样收口。 */
    assert.equal(app.closeTicket('T2', '', 8).ok, true);
    assert.equal(app.ticketOverview().stats.notClosed, 1, '已回复的那张算未关闭');
    const dirty = app.ticketAttach({ tickets: [{ id: 'T9', title: '怪', createdAt: 9, status: 'zzz' }, { title: '' }] });
    assert.equal(dirty.state.tickets.length, 1);
    assert.equal(dirty.state.tickets[0].status, 'open');
});

test('BO10-20 真接线：模板总是套在当前选中的那张单上', async () => {
    const { SullydeskApp } = await import(APP.href);
    const app = new SullydeskApp(null, null);
    app.openTicket({ title: '第一张', at: 10 });
    app.openTicket({ title: '第二张', at: 11 });
    assert.equal(app.ticketOverview().selected, 'T2');
    app.selectTicket('T1');
    const t = app.applyTicketTemplate(app.ticketOverview().selected, 'train', 20);
    assert.equal(t.ok, true);
    assert.equal(t.applied, true);
    assert.equal(app.ticketOverview().tickets[0].body, TEMPLATES[2].body);
    assert.equal(app.ticketOverview().tickets[1].body, '', '没选中的那张一个字都不动');
    /* 模板名认不出时如实说，不许拿别的模板顶替。 */
    assert.equal(app.applyTicketTemplate('T1', 'bogus', 21).reason, 'bad-template');
});

test('BO10-21 真接线：视图把工单段摆出来（开单 / 行内四钮 / 模板都在）', async () => {
    const { SullydeskView } = await import(VIEW.href);
    const { SullydeskApp } = await import(APP.href);
    const app = new SullydeskApp(null, null);
    const view = new SullydeskView(app);
    const vm = { tab: 'guard', lastAudit: null, freshAudit: false, rawText: '', items: [], groups: [], filterId: 'all', chips: [], ledger: [], dropped: 0, auditRead: null, badJson: false, ledgerMax: 120 };
    const empty = view._html(vm);
    assert.match(empty, /治理工单（发现之后怎么办）/);
    assert.match(empty, /data-sd2-t-line="empty"/);
    assert.match(empty, /data-sd2-t-stats="empty"/);
    assert.match(empty, /一张单都还没开/);
    assert.match(empty, /data-sd2-t="open" data-sd2-t-pri="normal"/);
    assert.match(empty, /data-sd2-t="open" data-sd2-t-pri="urgent"/);
    assert.equal((empty.match(/data-sd2-t="tpl"/g) || []).length, 4, '四个模板各一个按钮');
    app.openTicket({ title: '导出里有 secret', at: 100, priority: 'high' });
    const html = view._html(vm);
    assert.match(html, /data-sd2-t-row="T1"/);
    assert.match(html, /data-sd2-t="select" data-sd2-t-id="T1"/);
    assert.match(html, /data-sd2-t="reply" data-sd2-t-id="T1"/);
    assert.match(html, /data-sd2-t="pri" data-sd2-t-pri="urgent" data-sd2-t-id="T1"/);
    assert.match(html, /data-sd2-t="close" data-sd2-t-id="T1"/);
    assert.match(html, /data-sd2-t-line="ok"/);
    assert.match(html, /最老未关闭/);
    /* 提示位：给一句话就上屏，红字与正常分开 */
    view._note = '已开单 T1';
    assert.match(view._html(vm), /data-sd2-t-note="1"/);
    view._noteBad = true;
    assert.match(view._html(vm), /sd2-tone-warn/);
    const src = readFileSync(VIEW, 'utf8');
    assert.match(src, /_tickets\(vm\)/);
    assert.match(src, /data-sd2-t/);
    assert.match(src, /wallNow/);
});

test('BO10-22 真接线：视图把返回包翻成人话（成功与失败分开）', async () => {
    const { ticketResultText } = await import(VIEW.href);
    assert.match(ticketResultText('open', { ok: true, id: 'T3' }), /已开单 T3/);
    assert.match(ticketResultText('open', { ok: true, id: 'T3', bodyFrom: 'template' }), /正文来自模板/);
    assert.match(ticketResultText('reply', { ok: true, count: 2 }), /第 2 条/);
    assert.match(ticketResultText('pri', { ok: true, unchanged: true, row: { priority: 'high' } }), /本来就是这一档/);
    assert.match(ticketResultText('tpl', { ok: true, applied: false, note: '这张单已经有正文，模板不覆盖' }), /不覆盖/);
    assert.match(ticketResultText('close', { ok: false, reason: 'already-closed' }), /已经关闭，只能看/);
    assert.match(ticketResultText('open', { ok: false, reason: 'title-required' }), /标题不能空/);
    assert.match(ticketResultText('x', { ok: false, reason: 'weird' }), /没成：weird/);
    /* 源码里六个动作都真的接了 App 出口 */
    const src = readFileSync(VIEW, 'utf8');
    for (const call of ['openTicket(', 'replyTicket(', 'closeTicket(', 'setTicketPriority(', 'applyTicketTemplate(', 'selectTicket(']) {
        assert.match(src, new RegExp(call.replace('(', '\\(')), '视图没接 ' + call);
    }
});