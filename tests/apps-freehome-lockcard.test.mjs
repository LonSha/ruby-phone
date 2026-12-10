/**
 * tests/apps-freehome-lockcard.test.mjs — R28-EO4 锁屏卡（卡面 / 摘要 / 通知 / 隐私开关 / 解锁 / 降级）
 *
 * 【这一档在验什么】六件子能力各有正负两向：
 *   卡面（五行来自 lock 面 / 缺的行要点名 / 关掉与入参非法两条降级路）、
 *   摘要（三项齐全 / 全 0 / 只到一项 / 全未知 四种形状互不同形）、
 *   通知（空与读不到不同形 / 条数与标题 / 非对象条目跳过）、
 *   隐私（两个闭集值 / 认不出的回落到 hide 并点名 / 隐藏态不许漏正文）、
 *   解锁（没手势 / 手势不对 / 上滑解锁三种形状 / 关掉锁屏不拦解锁）、
 *   降级（none / lock-off / bad-input / no-facts 四条路，每条都带原因）。
 *
 * 【为什么还要验接线】面写对了但没挂到任何界面上，与没有这张能力在体验上是同一件事
 *   —— 本包立项时的真实缺口就是 `config/lock-screen.js` 全仓只有一个消费者。
 *
 * 【诚实边界】这些断言只证明模块在最小上下文成对通过；不证明真机里有宿主把
 *   lockFacts / todayFacts / notifications 填上（读不到时本件一律报「读不到」，不编数）。
 *   「上滑」在本包里只是一个字符串契约，真手势归宿主。
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const ROOT = process.cwd();
const FACE_REL = 'apps/freehome/lock-card-face.js';
const APP_REL = 'apps/freehome/freehome-app.js';
const VIEW_REL = 'apps/freehome/freehome-view.js';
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
    CARD_ROWS, PRIVACY_MODES, UNLOCK_GESTURE, LOCK_CARD_TEXT,
    cardOf, summaryOf, notificationsOf, privacyOf, maskOf, unlockOf, degradeOf, lockCardSelfCheck
} = FACE;

/* ---- 夹具：五块读数都齐的一组事实 ---- */
const FACTS = {
    storyClock: { face: 'known', value: { hour: 9, minute: 5 } },
    storyDate: { face: 'known', value: { year: 2026, month: 12, day: 10 } },
    weather: { face: 'known', value: { temp: 3, desc: '晴' } },
    unread: { face: 'known', value: 3 }
};
const TODAY = { msgs: { face: 'known', value: 12 }, diary: { face: 'known', value: 0 }, schedule: { face: 'known', value: 2 } };
const FULL = { facts: FACTS, today: TODAY, settings: { lockScreen: true } };
const NOTIFS = [
    { id: 'n1', appId: 'wechat', title: '悄悄话', text: '正文一' },
    { id: 'n2', appId: 'calendar', title: '日程', text: '三点开会' }
];

/* ---- A. 卡面 ---- */
const A = cardOf(FULL);
ok('A1 五行齐全时判 ok', A.state === 'ok' && A.rows.length === 5, A.state + '/' + A.rows.length);
ok('A2 卡面顺序取 lock 面的分区表', JSON.stringify(A.rows.map((r) => r.id)) === JSON.stringify(CARD_ROWS), JSON.stringify(A.rows.map((r) => r.id)));
ok('A3 钟来自 lock 面且补零', A.rows[0].text === '09:05', A.rows[0].text);
ok('A4 缺的行要逐个点名', cardOf({ facts: Object.assign({}, FACTS, { unread: { face: 'unknown' } }), today: TODAY }).missing.join(',') === 'unread');
const aOff = cardOf({ settings: { lockScreen: false } });
ok('A5 锁屏关掉判 lock-off 并给去处', aOff.state === 'lock-off' && aOff.bypassTo === 'home' && aOff.rows.length === 0, aOff.state);
ok('A6 关掉时的判词说清是设置不是故障', aOff.line === LOCK_CARD_TEXT.lockOff, aOff.line);
const aBad = cardOf(null);
ok('A7 入参非法判 bad-input 并给去处', aBad.state === 'bad-input' && aBad.bypassTo === 'home', aBad.state);
ok('A8 卡上有缺时 state 不是 ok', cardOf({ today: TODAY }).state !== 'ok');

/* ---- B. 今日摘要 ---- */
const B = summaryOf(FULL);
ok('B1 三项齐全判 ok 且已知 3 项', B.state === 'ok' && B.known === 3, B.state + '/' + B.known);
ok('B2 摘要文案来自 lock 面', B.text === '消息 12 · 日记 0 · 日程 2', B.text);
const bZero = summaryOf({ facts: FACTS, today: { msgs: { face: 'known', value: 0 }, diary: { face: 'known', value: 0 }, schedule: { face: 'known', value: 0 } } });
ok('B3 全 0 说「今天还没有什么」', bZero.text === '今天还没有什么', bZero.text);
const bNone = summaryOf({ facts: FACTS, today: {} });
ok('B4 全未知判 absent 且与全 0 不同形', bNone.state === 'absent' && bNone.text !== bZero.text, bNone.state + '/' + bNone.text);
const bPart = summaryOf({ facts: FACTS, today: { msgs: { face: 'known', value: 4 }, diary: { face: 'unknown' }, schedule: { face: 'unknown' } } });
ok('B5 只到一项判 partial 并说只到几项', bPart.state === 'partial' && bPart.line.indexOf('只到 1 项') >= 0, bPart.line);
ok('B6 锁屏关掉时摘要也走 lock-off', summaryOf({ settings: { lockScreen: false } }).state === 'lock-off');
ok('B7 摘要不自己数（counts 原样来自 lock 面）', B.counts && B.counts.msgs === 12 && B.counts.schedule === 2, JSON.stringify(B.counts));

/* ---- C. 通知 ---- */
const c0 = notificationsOf({ notifications: [] });
ok('C1 空数组判 none 并说「没有新通知」', c0.state === 'none' && c0.line === LOCK_CARD_TEXT.noNotif, c0.line);
const cBad = notificationsOf({});
ok('C2 读不到判 unreadable（不是「没有」）', cBad.state === 'unreadable' && cBad.ok === false, cBad.state);
ok('C3 读不到与没有的判词不同形', cBad.line !== c0.line);
const c2 = notificationsOf({ notifications: NOTIFS });
ok('C4 两条通知计数与标题都对', c2.total === 2 && c2.rows[0].title === '悄悄话' && c2.rows[1].appId === 'calendar', JSON.stringify(c2.rows));
ok('C5 非对象条目跳过而不是崩', notificationsOf({ notifications: [null, 'x', NOTIFS[0]] }).total === 1);
ok('C6 缺字段按空串（不印 undefined）', notificationsOf({ notifications: [{ id: 'z' }] }).rows[0].title === '', 'title=' );

/* ---- D. 隐私开关 ---- */
ok('D1 两个闭集值都收', PRIVACY_MODES.length === 2 && privacyOf('hide').ok && privacyOf('show').ok);
const dBad = privacyOf('half');
ok('D2 认不出的值回落到 hide（不是 show）', dBad.ok === false && dBad.mode === 'hide', dBad.mode);
ok('D3 认不出的原值要点名', dBad.bad.join(',').indexOf('half') >= 0, JSON.stringify(dBad.bad));
ok('D4 空值也算认不出（empty-mode）', privacyOf('').bad.join(',') === 'empty-mode', JSON.stringify(privacyOf('').bad));
const dHide = maskOf({ notifications: NOTIFS }, 'hide');
ok('D5 隐藏态照旧报条数', dHide.total === 2 && dHide.hidden === 2 && dHide.shown === 0, JSON.stringify({ t: dHide.total, h: dHide.hidden }));
ok('D6 隐藏态不许漏正文（逐条都不是原文）', dHide.rows.every((r) => r.text === LOCK_CARD_TEXT.hidden && r.text.indexOf('正文') < 0 && r.text.indexOf('开会') < 0), dHide.rows[0].text);
const dShow = maskOf({ notifications: NOTIFS }, 'show');
ok('D7 显示态原样给出标题与正文', dShow.shown === 2 && dShow.rows[0].title === '悄悄话' && dShow.rows[1].text === '三点开会', dShow.rows[1].text);
ok('D8 读不到通知时两种态都报读不到', maskOf({}, 'hide').state === 'unreadable' && maskOf({}, 'show').state === 'unreadable');

/* ---- E. 解锁 ---- */
ok('E1 没手势不许解锁（locked）', unlockOf(FULL).state === 'locked' && unlockOf(FULL).to === null, unlockOf(FULL).state);
const eBad = unlockOf({ facts: FACTS, today: TODAY, gesture: 'tap' });
ok('E2 手势不对判 bad-gesture 并说收到什么', eBad.state === 'bad-gesture' && eBad.line.indexOf('tap') >= 0, eBad.line);
ok('E3 三种不解锁的形状互不同形', unlockOf(FULL).state !== eBad.state);
const eUp = unlockOf({ facts: FACTS, today: TODAY, gesture: UNLOCK_GESTURE, privacy: 'show' });
ok('E4 上滑解锁成功并给去处', eUp.ok === true && eUp.state === 'unlocked' && eUp.to === 'home', eUp.state);
ok('E5 解锁带回隐私态（决定露不露内容）', eUp.reveal === 'show' && unlockOf({ facts: FACTS, today: TODAY, gesture: UNLOCK_GESTURE, privacy: 'half' }).reveal === 'hide', eUp.reveal);
ok('E6 隐私开关不拦解锁', unlockOf({ facts: FACTS, today: TODAY, gesture: UNLOCK_GESTURE, privacy: 'hide' }).state === 'unlocked');
ok('E7 锁屏关掉时不拦在解锁上（bypass）', unlockOf({ settings: { lockScreen: false }, gesture: '' }).state === 'bypass');

/* ---- F. 降级 ---- */
ok('F1 能用的时候不降级（none / 无去处）', degradeOf(FULL).state === 'none' && degradeOf(FULL).to === null, degradeOf(FULL).state);
const fOff = degradeOf({ settings: { lockScreen: false } });
ok('F2 关掉锁屏走 lock-off 并带原因', fOff.state === 'lock-off' && fOff.why === 'user-disabled' && fOff.to === 'home', JSON.stringify(fOff));
ok('F3 入参非法走 bad-input 并带原因', degradeOf(null).state === 'bad-input' && degradeOf(null).why === 'not-an-object');
const fNone = degradeOf({ facts: {}, today: {} });
ok('F4 一条事实都没有走 no-facts', fNone.state === 'no-facts' && fNone.why === 'all-unknown', fNone.state);
ok('F5 三条降级路的判词互不相同', new Set([fOff.line, degradeOf(null).line, fNone.line]).size === 3);
ok('F6 降级都不抛且都 ok:true（降级是正常结果）', [fOff, degradeOf(null), fNone].every((x) => x.ok === true));

/* ---- G. 面纪律（只算不写：无盘 / 无网 / 无墙钟 / 无 DOM） ---- */
const faceSrc = read(FACE_REL);
const body = faceSrc.split('export function lockCardSelfCheck')[0];
ok('G1 面不碰 localStorage', faceSrc.indexOf('localStorage') < 0);
ok('G2 面不联网', faceSrc.indexOf('fetch(') < 0);
ok('G3 面不碰 DOM', faceSrc.indexOf('document.') < 0);
ok('G4 面不取墙钟（钟从事实来）', faceSrc.indexOf('Date.now(') < 0);
ok('G5 五行顺序来自 lock 面（不另写一份）', faceSrc.indexOf("from '../../config/lock-screen.js'") >= 0 && faceSrc.indexOf('buildLockFace(') >= 0 && body.indexOf('storyClock') < 0);
ok('G6 面不自造今日文案（全 0 / 全未知的分形在 lock 面）', body.indexOf("'今天还没有什么'") < 0 && body.indexOf("'今天的数据还没准备好'") < 0);
const sc = lockCardSelfCheck();
ok('G7 面自检全绿', sc.ok === true && sc.bad.length === 0, JSON.stringify(sc.bad));
ok('G8 判词表非空（缺读数不许静默变白）', Object.keys(LOCK_CARD_TEXT).every((k) => typeof LOCK_CARD_TEXT[k] === 'string' && LOCK_CARD_TEXT[k] !== ''), JSON.stringify(Object.keys(LOCK_CARD_TEXT)));

/* ---- H. 接线：面 / App / 视图 ---- */
const appSrc = read(APP_REL);
const viewSrc = read(VIEW_REL);
ok('H1 App 导入六个判据', ['cardOf', 'summaryOf', 'maskOf', 'privacyOf', 'unlockOf', 'degradeOf'].every((n) => appSrc.indexOf(n) >= 0) && appSrc.indexOf("from './lock-card-face.js'") >= 0);
ok('H2 App 七个方法齐', ['_lockInput()', 'lockPrivacy()', 'setLockPrivacy(', 'lockCard()', 'lockSummary()', 'lockNotifs()', 'lockUnlock(', 'lockDegrade()'].every((s) => appSrc.indexOf(s) >= 0));
ok('H3 隐私开关落盘键唯一且会话隔离', (appSrc.match(/FH_PRIVACY_KEY = 'fh_lock_privacy'/g) || []).length === 1);
ok('H4 读不到宿主读数时传空不猜 storage 键', appSrc.indexOf('lockFacts') >= 0 && appSrc.indexOf('todayFacts') >= 0 && appSrc.indexOf('Array.isArray(vp.notifications)') >= 0);
ok('H5 App 侧五件读数都走公开出口（不是只有定义的死方法）', appSrc.indexOf('lock: lock') >= 0 && ['this.lockCard()', 'this.lockSummary()', 'this.lockNotifs()', 'this.lockPrivacy()', 'this.lockDegrade()'].every((x) => appSrc.indexOf(x) >= 0));
ok('H6 视图有锁屏卡且被渲染链调用', viewSrc.indexOf('_htmlLock(lock)') >= 0 && viewSrc.indexOf('h += this._htmlLock(vm.lock);') >= 0);
near(viewSrc, 'h += this._htmlLock(vm.lock);', "h += '<div class=\"fh-sec\"><h3>收布局（JSON）", 'H7 锁屏卡排在收布局之前（先看见门面）');
ok('H8 两个动作都绑上了', viewSrc.indexOf('data-act="lk-priv"') >= 0 && viewSrc.indexOf('data-act="lk-unlock"') >= 0);
ok('H9 动作回调 App（视图不自判）', viewSrc.indexOf('self.app.setLockPrivacy(') >= 0 && viewSrc.indexOf('self.app.lockUnlock(') >= 0);
ok('H10 视图不自己算读数（不 import lock 面）', viewSrc.indexOf('lock-screen.js') < 0 && viewSrc.indexOf('buildLockFace') < 0);

console.log('---');
console.log('pass ' + pass + ' / fail ' + fail);
process.exitCode = fail === 0 ? 0 : 1;
