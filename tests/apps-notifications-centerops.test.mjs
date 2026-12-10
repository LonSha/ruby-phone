/**
 * tests/apps-notifications-centerops.test.mjs — R28-EO5 通知中心六个操作口径
 *
 * 【这一档在验什么】六件子能力各有正负两向：
 *   分组（同发送者收拢 / 同事件跨 App / 空与读不到不同形 / 非对象条目不丢）、
 *   清空（没 scope 不许清 / 认不出的范围 / 三种范围各清各 / 不匹配不动 / 三个读数）、
 *   直达（有锚才算落到那一句 / 只到 App 要指名 no-anchor / 连 App 都没有要指名 no-app）、
 *   免打扰（跨零点 / 窗外 / start==end 全天 / 没开 / 坏窗不静音）、
 *   历史（今天/昨天/更早 / 空 / 没当前时间 / 没时间戳要点名）、
 *   角标（按 App 计 / 静音不进角标但报 / 超 99 封顶并说明）。
 *
 * 【为什么还要验接线】本包立项时的真实缺口是：`config/dnd-schedule.js` 写得很干净，
 *   但唯一消费者是 `notify-tiers.js`，通知中心里**没有一处免打扰出口**。
 *   面写对了却没挂到界面上，与没有这张能力在体验上是同一件事。
 *
 * 【诚实边界】这些断言只证明模块在最小上下文成对通过；不证明真机里有宿主把
 *   rows / dnd 配置 / nowMs 填上（读不到时本件一律报「读不到」，不编数、不拿别的时点顶）。
 *   本面只算不写；真正「清掉通知」的动作在 App 侧，且只清落账层那张表。
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const ROOT = process.cwd();
const FACE_REL = 'apps/notifications/center-ops-face.js';
const APP_REL = 'apps/notifications/notifications-app.js';
const VIEW_REL = 'apps/notifications/notification-center-view.js';
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
let pass = 0;
let fail = 0;
function ok(label, cond, detail) {
    if (cond) { pass += 1; console.log('ok ' + label); }
    else { fail += 1; console.log('FAIL ' + label + (detail === undefined ? '' : ' -> ' + detail)); }
}
function near(src, a, b, label) {
    const ia = src.indexOf(a);
    const ib = src.indexOf(b);
    ok(label, ia >= 0 && ib >= 0 && ia < ib, 'a=' + ia + ' b=' + ib);
}
const FACE = await import(pathToFileURL(path.join(ROOT, FACE_REL)).href);
const {
    CLEAR_SCOPES, BADGE_CAP, HISTORY_BUCKETS, OPS_TEXT,
    groupsOf, clearOf, jumpOf, quietOf, historyOf, badgesOf, centerOpsSelfCheck
} = FACE;
const faceSrc = read(FACE_REL);
const appSrc = read(APP_REL);
const viewSrc = read(VIEW_REL);
const DAY = 86400000;
const ROWS = [
    { id: 'a1', appId: 'wechat', senderKey: 'u1', ts: 1000, read: false },
    { id: 'a2', appId: 'wechat', senderKey: 'u1', ts: 2000, read: true },
    { id: 'b1', appId: 'calendar', ts: 3000, read: false }
];

/* ---- A. 分组（口径在 notice-digest，本面只补「能不能点」）---- */
const gs = groupsOf({ rows: ROWS });
ok('A1 同发送者收成一组（3 条收成 2 组）', gs.ok === true && gs.groups.length === 2 && gs.groups[0].key === 'sender:u1');
ok('A2 组内条数与未读数', gs.groups[0].count === 2 && gs.groups[0].unread === 1 && gs.unread === 2);
ok('A3 代表条有 id 才标可点', gs.groups[0].leadId === 'a1' && gs.groups[0].jumpable === true);
const ge = groupsOf({ rows: [
    { id: 'e1', appId: 'wechat', meta: { eventKey: 'k1' }, read: false },
    { id: 'e2', appId: 'sms', meta: { eventKey: 'k1' }, read: true }
] });
ok('A4 同事件可跨 App 收成一组', ge.groups.length === 1 && ge.groups[0].key === 'event:k1' && ge.groups[0].count === 2);
ok('A5 空历史是 empty', groupsOf({ rows: [] }).state === 'empty');
ok('A6 读不到是 unreadable（不是 empty）', groupsOf({ rows: null }).state === 'unreadable');
const gbad = groupsOf({ rows: [null, 5] });
ok('A7 非对象条目计数不丢', gbad.total === 2 && gbad.groups.length >= 1);
ok('A8 line 带「收成 N 组」的读数', gs.line.indexOf('收成') >= 0 && gs.line.indexOf('2 组') >= 0);

/* ---- B. 清空（没 scope 不许清；清完三个读数）---- */
ok('B1 没 scope 一律 no-scope', clearOf({ rows: ROWS }).state === 'no-scope');
ok('B2 认不出的范围报 bad-scope 并点名', clearOf({ rows: ROWS, scope: { kind: 'nope' } }).state === 'bad-scope' && clearOf({ rows: ROWS, scope: { kind: 'nope' } }).line.indexOf('nope') >= 0);
const cApp = clearOf({ rows: ROWS, scope: { kind: 'app', key: 'wechat' } });
ok('B3 按 App 清：清 2 剩 1', cApp.ok === true && cApp.state === 'cleared' && cApp.removed === 2 && cApp.remain === 1);
ok('B4 清完报未读剩几条', cApp.unreadAfter === 1);
ok('B5 group 没给 ids 不许清', clearOf({ rows: ROWS, scope: { kind: 'group' } }).state === 'no-scope');
const cGrp = clearOf({ rows: ROWS, scope: { kind: 'group' }, groupIds: ['b1'] });
ok('B6 group 给了 ids 才清', cGrp.state === 'cleared' && cGrp.removed === 1 && cGrp.remain === 2);
const cNone = clearOf({ rows: ROWS, scope: { kind: 'app', key: 'zzz' } });
ok('B7 不匹配不动且改报 nothing-matched', cNone.state === 'nothing-matched' && cNone.removed === 0 && cNone.remain === 3);
ok('B8 all 清完剩 0', clearOf({ rows: ROWS, scope: { kind: 'all' } }).remain === 0);
ok('B9 历史读不到时不冒充「已清」', clearOf({ rows: null, scope: { kind: 'all' } }).state === 'unreadable');
ok('B10 清空话术带「已清 N 条」与剩余', cApp.line.indexOf('已清 2 条') >= 0 && cApp.line.indexOf('剩 1 条') >= 0);

/* ---- C. 直达（有锚才算落到那一句）---- */
const j1 = jumpOf({ id: 'a1', appId: 'wechat', conversationId: 'c1', entryId: 'm9' });
ok('C1 有会话有锚算 resolved', j1.ok === true && j1.state === 'resolved' && j1.appId === 'wechat' && j1.conversationId === 'c1' && j1.entryId === 'm9');
const j2 = jumpOf({ id: 'b1', appId: 'calendar' });
ok('C2 只有 App 没锚 -> unresolved 且点名 no-anchor', j2.state === 'unresolved' && j2.line.indexOf('no-anchor') >= 0);
const j3 = jumpOf({ id: 'x' });
ok('C3 连 App 都没有 -> 点名 no-app', j3.state === 'unresolved' && j3.line.indexOf('no-app') >= 0);
ok('C4 null / 非对象不炸', jumpOf(null).state === 'unresolved');
ok('C5 未解析时锚位给 null（不编空串 id）', j2.conversationId === null && j2.entryId === null);
ok('C6 resolved 话术含 App 与锚', j1.line.indexOf('wechat') >= 0 && j1.line.indexOf('c1') >= 0);

/* ---- D. 免打扰（跨零点 / 窗外 / 全天 / 没开 / 坏窗）---- */
const qIn = quietOf({ enabled: true, hour: 23, window: { start: 22, end: 7 } });
ok('D1 跨零点时段内 quiet', qIn.state === 'inside' && qIn.quiet === true);
const qOut = quietOf({ enabled: true, hour: 12, window: { start: 22, end: 7 } });
ok('D2 同一窗在窗外不静音', qOut.state === 'outside' && qOut.quiet === false);
ok('D3 start==end 视为全天', quietOf({ enabled: true, hour: 5, window: { start: 0, end: 0 } }).quiet === true);
ok('D4 没开就是 disabled', quietOf({}).state === 'disabled' && quietOf({}).quiet === false);
const qBad = quietOf({ enabled: true, hour: 5, window: { start: 'x', end: 7 } });
ok('D5 坏窗标 invalid 且不静音', qBad.state === 'invalid' && qBad.quiet === false);
ok('D6 没给小时也标 invalid（不猜）', quietOf({ enabled: true, window: { start: 22, end: 7 } }).state === 'invalid');
const lines = [
    quietOf({ enabled: true, hour: 23, window: { start: 22, end: 7 } }).line,
    quietOf({ enabled: true, hour: 12, window: { start: 22, end: 7 } }).line,
    quietOf({}).line,
    qBad.line
];
ok('D7 四态话术互不相同（不压平）', new Set(lines).size === 4);
ok('D8 inside 用同一句话术', qIn.line === OPS_TEXT.quiet && qOut.line === OPS_TEXT.loud);

/* ---- E. 历史（今天 / 昨天 / 更早；没有当前时间不拿别的时点顶）---- */
const hMain = historyOf({ rows: [
    { id: 'd0', ts: 3000, read: false },
    { id: 'd1', ts: 3000 - DAY, read: false },
    { id: 'd5', ts: 3000 - 5 * DAY, read: true }
], nowMs: 3000 });
ok('E1 三段各归各位', hMain.days[0].count === 1 && hMain.days[1].count === 1 && hMain.days[2].count === 1);
ok('E2 空历史是 empty 不是 ok', historyOf({ rows: [], nowMs: 1 }).state === 'empty');
ok('E3 没给当前时间是 bad-clock', historyOf({ rows: ROWS }).state === 'bad-clock');
ok('E4 没时间戳的条归入更早并计数', historyOf({ rows: [{ id: 'z' }], nowMs: 3000 }).noTs === 1);
ok('E5 没时间戳要在话术里点名', historyOf({ rows: [{ id: 'z' }], nowMs: 3000 }).line.indexOf('没有时间戳') >= 0);
ok('E6 非数组是 unreadable', historyOf({ rows: 'x' }).state === 'unreadable');
ok('E7 total 等于行数（非对象也计）', historyOf({ rows: [null, 5], nowMs: 3000 }).total === 2);
ok('E8 桶数与闭集一致', hMain.days.length === HISTORY_BUCKETS.length && hMain.days[2].id === 'earlier');

/* ---- F. 角标（按 App 计 / 静音不进角标 / 超 99 封顶）---- */
const bMain = badgesOf({ rows: ROWS });
ok('F1 按 App 计未读', bMain.byApp.wechat === 1 && bMain.byApp.calendar === 1 && bMain.total === 2);
ok('F2 label 是可印的数字', bMain.label === '2' && bMain.capped === false);
const bMute = badgesOf({ rows: ROWS, mutedApps: ['wechat'] });
ok('F3 静音 App 的未读不进角标', bMute.total === 1 && bMute.byApp.wechat === undefined);
ok('F4 静音那部分单独计数且说出来', bMute.muted === 1 && bMute.line.indexOf('静音') >= 0);
const big = badgesOf({ rows: Array.from({ length: 120 }, (_, i) => ({ id: 'x' + i, appId: 'wechat' })) });
ok('F5 超上限封顶 99+', big.capped === true && big.label === '99+');
ok('F6 封顶要说明（不是默默改成 99）', big.line.indexOf(OPS_TEXT.capped) >= 0);
ok('F7 读不到是 unreadable 不是 none', badgesOf({ rows: 7 }).state === 'unreadable');
ok('F8 全已读是 none', badgesOf({ rows: [{ id: 'a', appId: 'w', read: true }] }).state === 'none');

/* ---- G. 面纪律（只算不写 / 不写第二套判据）---- */
const self = centerOpsSelfCheck();
ok('G1 面自检通过', self.ok === true && self.bad.length === 0, JSON.stringify(self.bad));
const body = faceSrc.split('export function centerOpsSelfCheck')[0];
ok('G2 本面不自己判免打扰时段', body.indexOf('normalizeWindow') < 0 && body.indexOf('hour >=') < 0 && body.indexOf('hour <') < 0);
ok('G3 本面不碰存储 / DOM / 网络', body.indexOf('localStorage') < 0 && body.indexOf('document.') < 0 && body.indexOf('fetch(') < 0);
ok('G4 本面不取墙钟', body.indexOf('Date.now') < 0 && body.indexOf('new Date') < 0);
ok('G5 本面不自己分事件身份', body.indexOf("'event:'") < 0 && body.indexOf("'sender:'") < 0 && body.indexOf('solo:') < 0);
const bfn = faceSrc.slice(faceSrc.indexOf('export function badgesOf'), faceSrc.indexOf('export function centerOpsSelfCheck'));
ok('G6 角标上限只用 BADGE_CAP（不另写字面量 99）', bfn.indexOf('BADGE_CAP') >= 0 && bfn.indexOf('total > 99') < 0);
ok('G7 清空范围是闭集三值', CLEAR_SCOPES.length === 3 && CLEAR_SCOPES.indexOf('group') >= 0 && CLEAR_SCOPES.indexOf('app') >= 0 && CLEAR_SCOPES.indexOf('all') >= 0);
ok('G8 角标上限与历史桶数都是具名常量', BADGE_CAP === 99 && HISTORY_BUCKETS.length === 3);
ok('G9 本面导出六个入口 + 自检 + default', ['groupsOf', 'clearOf', 'jumpOf', 'quietOf', 'historyOf', 'badgesOf', 'centerOpsSelfCheck'].every((n) => typeof FACE[n] === 'function') && !!FACE.default);

/* ---- H. App 接线（取数 / 落写 / 不冒充）---- */
ok('H1 App import 了面的六个入口', appSrc.indexOf("from './center-ops-face.js'") >= 0 && ['groupsOf', 'clearOf', 'jumpOf', 'quietOf', 'historyOf', 'badgesOf'].every((n) => appSrc.indexOf(n) >= 0));
ok('H2 免打扰读盘走唯一读口', appSrc.indexOf('readDndSchedule') >= 0 && appSrc.indexOf("from '../../config/notify-tiers.js'") >= 0);
ok('H3 静音规则过 normalizeMuteRule（不另写一份）', appSrc.indexOf('normalizeMuteRule') >= 0 && appSrc.indexOf("from '../../config/notice-digest.js'") >= 0);
ok('H4 读不到行就传 null（不是空数组）', appSrc.indexOf('(f && Array.isArray(f.rows)) ? f.rows : null') >= 0);
ok('H5 六个出口都有定义', ['_opsRows()', '_opsSchedule()', 'opsGroups()', 'opsClear(scope, groupIds)', 'opsJump(id)', 'opsQuiet(hour)', 'opsHistory(nowMs)', 'opsBadges(rules)'].every((x) => appSrc.indexOf(x) >= 0));
ok('H6 清空真的落到落账层（不是只给计划）', appSrc.indexOf("this.log.clear('')") >= 0 && appSrc.indexOf('this.log.clear(plan.key)') >= 0 && appSrc.indexOf('this.log.remove(id)') >= 0);
ok('H7 免打扰读不到时不冒充「没开」', appSrc.indexOf("state: 'unreadable'") >= 0 && appSrc.indexOf('不等于「没开」') >= 0);
ok('H8 清空返回 applied（做了多少与说多少分开）', appSrc.indexOf('applied: applied') >= 0);

/* ---- I. View 接线（一段读数 + 两个动作，判定全问 App）---- */
ok('I1 视图有操作口径段', viewSrc.indexOf('_opsSection(all)') >= 0);
ok('I2 渲染链真的调它', viewSrc.indexOf('${this._opsSection(all)}') >= 0);
near(viewSrc, '${this._opsSection(all)}', '${this._hiddenSection(split)}', 'I3 排在隐藏区之前（先看见口径再看正文）');
ok('I4 两个动作都在 DOM 里', viewSrc.indexOf('data-ops-clear') >= 0 && viewSrc.indexOf('data-ops-jump') >= 0);
ok('I5 动作回调 App 出口（视图不自算）', viewSrc.indexOf('this.app.opsClear(') >= 0 && viewSrc.indexOf('this.app.opsJump(') >= 0);
const opsFn = viewSrc.slice(viewSrc.indexOf('_opsSection(all) {'), viewSrc.indexOf('    _actionSection() {'));
ok('I6 新加这一段不自己算（不调 digestOf / 不判窗）', opsFn.length > 0 && opsFn.indexOf('digestOf(') < 0 && opsFn.indexOf('normalizeWindow') < 0 && opsFn.indexOf('dndFace') < 0);
ok('I8 视图整个文件都不 import 本包的面', viewSrc.indexOf('center-ops-face') < 0);
ok('I7 数据都从 App 出口取', viewSrc.indexOf('app.opsGroups()') >= 0 && viewSrc.indexOf('app.opsBadges(') >= 0 && viewSrc.indexOf('app.opsQuiet(') >= 0 && viewSrc.indexOf('app.opsHistory(') >= 0);

console.log('---');
console.log('pass ' + pass + ' / fail ' + fail);
process.exitCode = fail === 0 ? 0 : 1;
