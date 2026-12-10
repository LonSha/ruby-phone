/**
 * tests/apps-widget-homewidget.test.mjs — R28-EO3 桌面读数（今日 / 未读 / 电量 / 尺寸 / 刷新 / 点一下去哪）
 *
 * 【这一档在验什么】六件子能力各有正负两向：
 *   今日（三项分别取事实 / 全 0 与全未知不同形 / 缺一项要标 stale）、
 *   未读（0 与 unknown 不同形 / 负数判坏值）、
 *   电量（三态：ok / no-source / bad-value，越界不许印成 0%）、
 *   尺寸（四档来自 WGT_SIZES，未知尺寸拒收而不是向上取整；槽位与字数预算对拍）、
 *   刷新（五态 first / fresh / due / clock-skew / bad-interval；失败保留旧值并标 stale）、
 *   点一下去哪（ok / no-target / target-missing / no-reading，都要说出名字）。
 *
 * 【为什么还要验接线】面写对了但没接进桌面 App，与没有这张能力在体验上是同一件事
 *   —— 这正是本包立项时的真实缺口（`apps/widget/` 只有设计稿那一半，桌面上一块真读数都没有）。
 *
 * 【诚实边界】这些断言只证明模块在最小上下文成对通过；不证明真机里有宿主把
 *   `VirtualPhone.deviceState` / `lockFacts` / `todayFacts` 填上（读不到时本件一律报
 *   「未接入读数」，不会编数）。字数预算是给块用的近似值，不是排版引擎的度量。
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const ROOT = process.cwd();
const FACE_REL = 'apps/widget/home-widget-face.js';
const APP_REL = 'apps/widget/widget-app.js';
const VIEW_REL = 'apps/widget/widget-view.js';
const DATA_REL = 'apps/widget/widget-data.js';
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
    HOME_READINGS, READING_TARGET, SIZE_BUDGET, REFRESH_INTERVALS, HOME_TEXT,
    readingsOf, sizeOf, tileOf, boardOf, refreshOf, afterRefresh, tapOf, homeWidgetSelfCheck
} = FACE;

/* ─────────── 夹具：三块读数都齐的一组事实 ─────────── */
const FACTS = {
    storyClock: { face: 'known', value: { hour: 9, minute: 5 } },
    storyDate: { face: 'known', value: { year: 2026, month: 12, day: 10 } },
    weather: { face: 'known', value: { temp: 3, desc: '晴' } },
    unread: { face: 'known', value: 3 }
};
const TODAY = { msgs: { face: 'known', value: 12 }, diary: { face: 'known', value: 0 }, schedule: { face: 'known', value: 2 } };
const rowOf = (rs, id) => rs.rows.find((r) => r.id === id);

/* ---- A. 今日 ---- */
const A = readingsOf({ facts: FACTS, today: TODAY, battery: 42 });
ok('A1 三块读数顺序是 未读 / 今日 / 电量', JSON.stringify(A.rows.map((r) => r.id)) === JSON.stringify(['unread', 'today', 'battery']), JSON.stringify(A.rows.map((r) => r.id)));
ok('A2 今日三项分别取事实', rowOf(A, 'today').text === '消息 12 · 日记 0 · 日程 2', rowOf(A, 'today').text);
ok('A3 今日齐全时不标 stale', rowOf(A, 'today').state === 'ok', rowOf(A, 'today').state);
const aZero = readingsOf({ facts: FACTS, today: { msgs: { face: 'known', value: 0 }, diary: { face: 'known', value: 0 }, schedule: { face: 'known', value: 0 } }, battery: 42 });
ok('A4 今日全 0 说「今天还没有什么」', rowOf(aZero, 'today').text === '今天还没有什么', rowOf(aZero, 'today').text);
const aUnknown = readingsOf({ facts: FACTS, today: {}, battery: 42 });
ok('A5 今日全未知与全 0 不同形', rowOf(aUnknown, 'today').text === '今天的数据还没准备好' && rowOf(aUnknown, 'today').text !== rowOf(aZero, 'today').text, rowOf(aUnknown, 'today').text);
ok('A6 今日全未知判 missing 并点名', rowOf(aUnknown, 'today').state === 'missing' && aUnknown.missing.includes('today'), JSON.stringify(aUnknown.missing));
const aPartial = readingsOf({ facts: FACTS, today: { msgs: { face: 'known', value: 4 }, diary: { face: 'unknown' }, schedule: { face: 'unknown' } }, battery: 42 });
ok('A7 今日缺两项要标 stale（不是 ok）', rowOf(aPartial, 'today').state === 'stale', rowOf(aPartial, 'today').state);

/* ---- B. 未读 ---- */
ok('B1 未读来自 lock 面（值 3）', rowOf(A, 'unread').text === '3 条未读' && rowOf(A, 'unread').value === 3, rowOf(A, 'unread').text);
const bZero = readingsOf({ facts: Object.assign({}, FACTS, { unread: { face: 'known', value: 0 } }), today: TODAY, battery: 42 });
ok('B2 已知 0 条未读与「未知」不同形', rowOf(bZero, 'unread').text === '没有未读', rowOf(bZero, 'unread').text);
const bUnknown = readingsOf({ facts: Object.assign({}, FACTS, { unread: { face: 'unknown', reason: 'publisher-off' } }), today: TODAY, battery: 42 });
ok('B3 未上报判 missing 并带上原因', rowOf(bUnknown, 'unread').state === 'missing' && rowOf(bUnknown, 'unread').reason === 'publisher-off', rowOf(bUnknown, 'unread').reason);
ok('B4 未知未读不许印成 0 条', rowOf(bUnknown, 'unread').text !== '没有未读' && rowOf(bUnknown, 'unread').value === null, rowOf(bUnknown, 'unread').text);
const bBad = readingsOf({ facts: Object.assign({}, FACTS, { unread: { face: 'known', value: -2 } }), today: TODAY, battery: 42 });
ok('B5 负数未读判坏值', rowOf(bBad, 'unread').state === 'missing' && rowOf(bBad, 'unread').reason === 'bad-value', rowOf(bBad, 'unread').reason);

/* ---- C. 电量 ---- */
ok('C1 电量正常档', rowOf(A, 'battery').state === 'ok' && rowOf(A, 'battery').text === '电量 42%', rowOf(A, 'battery').text);
const cCharge = readingsOf({ facts: FACTS, today: TODAY, battery: 42, charging: true });
ok('C2 充电中要标出来', cCharge.rows[2].text === '电量 42%（充电中）', cCharge.rows[2].text);
const cNone = readingsOf({ facts: FACTS, today: TODAY, battery: null });
ok('C3 读不到电量说「未接入读数」而不是 0%', cNone.rows[2].state === 'missing' && cNone.rows[2].text === '未接入读数' && cNone.rows[2].reason === 'no-source', cNone.rows[2].text);
const cOver = readingsOf({ facts: FACTS, today: TODAY, battery: 120 });
ok('C4 越界电量判 bad-value', cOver.rows[2].state === 'missing' && cOver.rows[2].reason === 'bad-value' && cOver.rows[2].value === null, JSON.stringify(cOver.rows[2]));
ok('C5 越界电量不印成任何百分比', cOver.rows[2].text === HOME_TEXT.badValue && cOver.rows[2].text.indexOf('%') < 0, cOver.rows[2].text);
const cStr = readingsOf({ facts: FACTS, today: TODAY, battery: 'abc' });
ok('C6 非数字电量判 no-source', cStr.rows[2].reason === 'no-source', cStr.rows[2].reason);

/* ---- D. 尺寸 ---- */
const d2 = sizeOf('2x2');
ok('D1 2x2 三槽位 18 字', d2.ok && d2.slots === 3 && d2.maxChars === 18, JSON.stringify(d2));
ok('D2 四档全部收', ['1x1', '2x2', '4x2', '4x4'].every((s) => sizeOf(s).ok));
const WGT = (await import(pathToFileURL(path.join(ROOT, DATA_REL)).href)).WGT_SIZES;
ok('D3 尺寸闭集来自 WGT_SIZES（不另立第五档）', JSON.stringify(Object.keys(SIZE_BUDGET)) === JSON.stringify(WGT) && WGT.length === 4, JSON.stringify(Object.keys(SIZE_BUDGET)) + ' vs ' + JSON.stringify(WGT));
const dBad = sizeOf('3x3');
ok('D4 未知尺寸拒收（不向上取整）', dBad.ok === false && dBad.state === 'unknown-size' && dBad.size === null, JSON.stringify(dBad));
ok('D5 未知尺寸的判词点名要收哪些', dBad.line.indexOf('3x3') >= 0 && dBad.line.indexOf('2x2') >= 0, dBad.line);
ok('D6 空尺寸也拒收', sizeOf('').ok === false && sizeOf(null).ok === false);

/* ---- E. 排布与裁剪 ---- */
const longTile = tileOf({ id: 'today', label: '今日', state: 'ok', text: '消息 12 · 日记 0 · 日程 2 很长很长很长很长很长' }, '1x1');
ok('E1 超长裁到预算并标 truncated', longTile.truncated === true && longTile.text.length === 12 + 3 && longTile.text.slice(-3) === '...', longTile.text);
ok('E2 裁剪后仍留全文', longTile.full.indexOf('很长') > 0, longTile.full);
const e1 = boardOf({ facts: FACTS, today: TODAY, battery: 42 }, '1x1');
ok('E3 1x1 只摆一块', e1.tiles.length === 1 && e1.slots === 1, JSON.stringify(e1.tiles.length));
ok('E4 放不下的要逐个点名', JSON.stringify(e1.dropped) === JSON.stringify(['today', 'battery']) && e1.state === 'trimmed', JSON.stringify(e1.dropped));
const e4 = boardOf({ facts: FACTS, today: TODAY, battery: 42 }, '4x4');
ok('E5 4x4 三块全摆下且不点名', e4.tiles.length === 3 && e4.dropped.length === 0 && e4.state === 'ok', JSON.stringify(e4.dropped));
ok('E6 未知尺寸的整板为空但说明原因', boardOf({ facts: FACTS }, '5x5').ok === false && boardOf({ facts: FACTS }, '5x5').tiles.length === 0);

/* ---- F. 刷新 ---- */
const T0 = 1700000000000;
const fFirst = refreshOf(null, T0, 60000);
ok('F1 没取过数判 first 且要刷', fFirst.state === 'first' && fFirst.due === true, fFirst.state);
const fFresh = refreshOf({ fetchedAt: T0 - 1000 }, T0, 60000);
ok('F2 间隔内判 fresh 不刷', fFresh.state === 'fresh' && fFresh.due === false, fFresh.state);
const fDue = refreshOf({ fetchedAt: T0 - 90000 }, T0, 60000);
ok('F3 过了间隔判 due', fDue.state === 'due' && fDue.due === true, fDue.state);
const fSkew = refreshOf({ fetchedAt: T0 + 5000 }, T0, 60000);
ok('F4 时钟回拨当 due（不拿旧值冒充新的）', fSkew.state === 'clock-skew' && fSkew.due === true, fSkew.state);
const fBad = refreshOf({ fetchedAt: T0 }, T0, 12345);
ok('F5 间隔不在闭集要拒收', fBad.ok === false && fBad.state === 'bad-interval', fBad.state);
ok('F6 间隔闭集是三档', REFRESH_INTERVALS.length === 3 && REFRESH_INTERVALS.includes(60000), JSON.stringify(REFRESH_INTERVALS));
const fNoClock = refreshOf({ fetchedAt: T0 }, null, 60000);
ok('F7 没当前时间判 bad-clock 而不是 due', fNoClock.ok === false && fNoClock.state === 'bad-clock', fNoClock.state);
const sOk = afterRefresh({ fetchedAt: T0 - 90000, rows: A.rows }, { ok: true, rows: A.rows }, T0);
ok('F8 刷新成功记新的一刻且不 stale', sOk.fetchedAt === T0 && sOk.stale === false && sOk.state === 'ok', JSON.stringify(sOk));
const sBad = afterRefresh({ fetchedAt: T0 - 90000, rows: A.rows }, { ok: false, why: 'no-readings' }, T0);
ok('F9 刷新失败保留上次那一刻', sBad.fetchedAt === T0 - 90000, String(sBad.fetchedAt));
ok('F10 刷新失败必须标 stale 并带原因', sBad.stale === true && sBad.state === 'failed' && sBad.why === 'no-readings', JSON.stringify(sBad));
ok('F11 刷新失败不许丢旧读数', Array.isArray(sBad.rows) && sBad.rows.length === 3, String(sBad.rows && sBad.rows.length));
const sNoClock = afterRefresh({ fetchedAt: T0 }, { ok: true }, null);
ok('F12 取到了数却没时间不许声称刚更新', sNoClock.ok === false && sNoClock.state === 'bad-clock' && sNoClock.stale === true, JSON.stringify(sNoClock));

/* ---- G. 点一下去哪 ---- */
const APPS_LIST = ['wechat', 'calendar', 'settings', 'phone'];
const tOk = tapOf('unread', APPS_LIST);
ok('G1 点未读去 wechat', tOk.ok === true && tOk.appId === 'wechat' && tOk.state === 'ok', JSON.stringify(tOk));
const tMiss = tapOf('today', ['wechat', 'settings']);
ok('G2 目标不在名册要判 target-missing', tMiss.ok === false && tMiss.state === 'target-missing' && tMiss.appId === 'calendar', JSON.stringify(tMiss));
ok('G3 target-missing 要说出去哪个 App 不在', tMiss.line.indexOf('calendar') >= 0, tMiss.line);
const tNone = tapOf('nothing', APPS_LIST);
ok('G4 非读数 id 判 no-target', tNone.ok === false && tNone.state === 'no-target', tNone.state);
ok('G5 空块判 no-reading', tapOf('', APPS_LIST).state === 'no-reading' && tapOf(null, APPS_LIST).state === 'no-reading');
ok('G6 三块读数各指向一个 App', Object.keys(READING_TARGET).length === 3 && HOME_READINGS.every((id) => typeof READING_TARGET[id] === 'string' && READING_TARGET[id] !== ''), JSON.stringify(READING_TARGET));

/* ---- H. 面纪律（只算不写：无盘 / 无网 / 无墙钟 / 无 DOM） ---- */
const faceSrc = read(FACE_REL);
/** 自检之前的那一段本体（自检里出现字面量是应该的，不算「另抄一份判据」）。 */
const body = faceSrc.split('export function homeWidgetSelfCheck')[0];
ok('H1 面不碰 localStorage', faceSrc.indexOf('localStorage') < 0);
ok('H2 面不碰 sessionStorage', faceSrc.indexOf('sessionStorage') < 0);
ok('H3 面不联网', faceSrc.indexOf('fetch(') < 0);
ok('H4 面不碰 DOM', faceSrc.indexOf('document.') < 0);
ok('H5 面不取墙钟（时间一律由调用方传）', faceSrc.indexOf('Date.now(') < 0);
ok('H6 今日与未读来自 lock 面（唯真源）', faceSrc.indexOf("from '../../config/lock-screen.js'") >= 0 && faceSrc.indexOf('buildLockFace(') >= 0);
ok('H7 尺寸闭集来自 widget-data（不另写一份判据）', faceSrc.indexOf("from './widget-data.js'") >= 0 && body.indexOf('WGT_SIZES.includes(') >= 0, 'includes=' + faceSrc.indexOf('WGT_SIZES.includes('));
/* 文案断言只看**自检之前**的本体：自检里出现字面量是应该的（那是在对拍），本体里出现就是把 lock 面的分形抄了第二份。 */
ok('H8 面不自造未读文案（0 与未知的分形在 lock 面）', body.indexOf("'没有未读'") < 0 && body.indexOf("条未读'") < 0 && body.indexOf("'3x3'") < 0, 'body len=' + body.length);
const sc = homeWidgetSelfCheck();
ok('H9 面自检全绿', sc.ok === true && Array.isArray(sc.bad) && sc.bad.length === 0, JSON.stringify(sc.bad));
ok('H10 缺读数话术非空（不许静默变白）', ['noSource', 'badValue', 'lockOff', 'noLock'].every((k) => typeof HOME_TEXT[k] === 'string' && HOME_TEXT[k] !== ''), JSON.stringify(HOME_TEXT));

/* ---- I. 接线：面 / App / 视图 ---- */
const appSrc = read(APP_REL);
const viewSrc = read(VIEW_REL);
ok('I1 App 面导入六个判据', ['readingsOf', 'boardOf', 'refreshOf', 'afterRefresh', 'tapOf', 'REFRESH_INTERVALS'].every((n) => appSrc.indexOf(n) >= 0) && appSrc.indexOf("from './home-widget-face.js'") >= 0);
ok('I2 App 用真名册校验直达', appSrc.indexOf("from '../../config/apps.js'") >= 0 && appSrc.indexOf('APPS.map') >= 0);
ok('I3 App 五个方法齐', ['_homeInput()', 'homeReadings()', 'homeBoard(', 'homeRefresh(', 'homeTap('].every((s) => appSrc.indexOf(s) >= 0));
ok('I4 App 侧取墙钟（面里不取）', appSrc.indexOf('Date.now()') > 0 && appSrc.indexOf('_homeSnap') > 0);
ok('I5 读不到宿主读数时传 null 不猜 storage 键', appSrc.indexOf('lockFacts') >= 0 && appSrc.indexOf('todayFacts') >= 0 && appSrc.indexOf('batteryLevel') >= 0);
ok('I6 视图有桌面板', viewSrc.indexOf('_htmlHome()') >= 0 && viewSrc.indexOf('this._hwSize') >= 0);
ok('I7 三个动作都绑上了', ['data-act="hw-size"', 'data-act="hw-tap"', 'data-act="hw-refresh"'].every((s) => viewSrc.indexOf(s) >= 0));
ok('I8 桌面板在渲染链里被调用', viewSrc.indexOf('parts.push(this._htmlHome());') >= 0);
near(viewSrc, 'parts.push(this._htmlHome());', 'parts.push(this._htmlEditor(limits));', 'I9 桌面板排在编辑器之前（打开 App 先看见读数）');
near(viewSrc, 'if (act === \'hw-size\')', 'if (act === \'new-blank\')', 'I10 三动作在 _onClick 的最前面处理');
ok('I11 视图三动作都回调 App（视图不自算）', viewSrc.indexOf('this.app.homeBoard(') >= 0 && viewSrc.indexOf('this.app.homeRefresh(') >= 0 && viewSrc.indexOf('this.app.homeTap(') >= 0);
ok('I12 换尺寸先验闭集再记', viewSrc.indexOf("this.app.sizes().indexOf(sz) >= 0") >= 0);
ok('I13 刷新失败在视图上也说「保留上一次的读数」', viewSrc.indexOf('保留上一次的读数') >= 0);
ok('I14 视图不自己算读数（不 import lock 面）', viewSrc.indexOf("from '../../config/lock-screen.js'") < 0 && viewSrc.indexOf('buildLockFace') < 0);

console.log('---');
console.log('pass ' + pass + ' / fail ' + fail);
process.exitCode = fail === 0 ? 0 : 1;
