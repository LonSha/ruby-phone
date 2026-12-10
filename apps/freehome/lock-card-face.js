/**
 * apps/freehome/lock-card-face.js — R28-EO4 锁屏卡（卡面 / 摘要 / 通知 / 隐私开关 / 解锁 / 降级）
 *
 * 【这一包要治的缺陷】
 *   `config/lock-screen.js` 早就把「这台手机今天怎么样」五块读数算得清清楚楚
 *   （剧情钟 / 日期 / 天气 / 未读 / 今日摘要），也早写明「没有数据不许画成 0」；
 *   但它全仓只有一个消费者（上一包新写的桌面读数面），**没有任何一张界面把它当锁屏用**：
 *   没有卡面、没有今日摘要、锁着的时候通知全文照登、没有隐私开关、没有一处「上滑解锁」、
 *   锁屏关掉或读不到事实时也没有一句交代。于是「锁屏」只存在于注释里。
 *
 * 【本面真做的六件事】
 *   ① 卡面：五块读数全部来自 `buildLockFace`（唯真源），本面只决定「卡上有哪几行、
 *      哪几行缺、缺的那行怎么写」；不自己算钟、不算日期、不算天气。
 *   ② 摘要：今日三项分别取事实；**全 0 与全未知必须不同形**（前者「今天还没有什么」，
 *      后者「今天的数据还没准备好」），只到一项时如实标 partial。
 *   ③ 通知：条数与每条标题；读不到（不是数组）与「没有」是两件事。
 *   ④ 隐私开关：闭集只有 hide / show；认不出的值一律**回落到 hide**（宁可少显示，
 *      不能把不该露的露出去），并把认不出的原值点名。
 *   ⑤ 解锁：只有明确的上滑（`swipe-up`）才算解锁；没手势、手势不对、隐私开关拦住
 *      三种情形各自不同形；锁着时候不给去处。
 *   ⑥ 降级：锁屏关掉 / 入参非法 / 事实读不到 三条路都能退到桌面，且**每条都带原因**；
 *      降级不是静默消失。
 *
 * 【六条纪律】
 *   D1 读数不自己算：五块全来自 lock 面，本面只排布与判词。
 *   D2 三态不许塌：ok / stale / missing 三种形状不同形（含「缺」与「本来就没有」）。
 *   D3 隐私默认关：认不出的开关值回落到 hide，不是回落到 show。
 *   D4 锁着就是锁着：没有明确解锁动作就不给去处。
 *   D5 降级必须说原因：三条降级路径各一句，不许静默回桌面。
 *   D6 本面只算不写：不读 storage、不取墙钟（钟从事实来）、不碰 DOM、不联网。
 *
 * 【诚实边界】
 *   · 本面不拉任何数据：`facts` / `today` / `notifications` / `privacy` 全由 App 侧注入，
 *     读不到就传 null 或留空，面里会如实报「读不到」，不会编一个看起来正常的卡。
 *   · 「上滑」在这里只是一个字符串契约（`swipe-up`），真手势归宿主；本面只判「算不算解锁」。
 *   · 测试只证明模块在最小上下文成对通过，不等于真机里锁屏一定长这样。
 */
import { LOCK_SECTIONS, buildLockFace } from '../../config/lock-screen.js';
/** 卡面行顺序（直接取 lock 面的分区顺序，不另写一份）。 */
export const CARD_ROWS = LOCK_SECTIONS;
/** 隐私开关闭集：只有两个值，没有「半遮」。 */
export const PRIVACY_MODES = Object.freeze(['hide', 'show']);
/** 隐私开关的读数文案。 */
export const PRIVACY_LABEL = Object.freeze({ hide: '隐藏内容', show: '显示内容' });
/** 解锁手势闭集：本面只认这一个（其余一律不算解锁）。 */
export const UNLOCK_GESTURE = 'swipe-up';
export const LOCK_CARD_TEXT = Object.freeze({
    hidden: '内容已隐藏',
    noNotif: '没有新通知',
    notifUnknown: '通知读不到',
    lockOff: '锁屏已关掉，直接进桌面',
    badInput: '锁屏读数入参非法，降级到桌面',
    noFacts: '事实读不到，降级到桌面（不编一个看起来正常的卡）',
    locked: '还锁着：要明确上滑',
    unlocked: '已解锁',
    badGesture: '只认一种手势：从下往上滑'
});
function textOf(v) { return typeof v === 'string' ? v.trim() : ''; }
function isPlainObject(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
/** 一节加上锁屏口径的降级：lock 面给什么就是什么，本面只补「缺」的那句话。 */
function rowOf(section) {
    if (!section || typeof section !== 'object') {
        return { id: '', face: 'unknown', text: '', reason: 'no-section', state: 'missing' };
    }
    const face = section.face === 'known' || section.face === 'stale' ? section.face : 'unknown';
    return {
        id: textOf(section.id),
        face,
        state: face === 'known' ? 'ok' : (face === 'stale' ? 'stale' : 'missing'),
        text: String(section.text == null ? '' : section.text),
        reason: textOf(section.reason),
        value: section.value === undefined ? null : section.value,
        counts: section.counts === undefined ? null : section.counts
    };
}
/**
 * 卡面：`input` = `{facts, today, settings, notifications}`（均可缺）。
 * 五块读数全交给 lock 面；本面只决定「哪几行缺、缺的那行怎么说」。
 */
export function cardOf(input) {
    const src = isPlainObject(input) ? input : null;
    const lock = buildLockFace(src ? { facts: src.facts, today: src.today, settings: src.settings } : null);
    const face = lock && lock.face ? lock.face : 'malformed';
    if (face === 'disabled') {
        return { ok: false, face, state: 'lock-off', rows: [], missing: CARD_ROWS.slice(), bypassTo: 'home', line: LOCK_CARD_TEXT.lockOff };
    }
    if (face === 'malformed') {
        return { ok: false, face, state: 'bad-input', rows: [], missing: CARD_ROWS.slice(), bypassTo: 'home', line: LOCK_CARD_TEXT.badInput };
    }
    const rows = (lock.sections || []).map(rowOf);
    const missing = rows.filter(function (r) { return r.state === 'missing'; }).map(function (r) { return r.id; });
    const known = rows.filter(function (r) { return r.state === 'ok'; }).length;
    const stale = rows.filter(function (r) { return r.state === 'stale'; }).length;
    const parts = rows.map(function (r) { return r.text || '（' + r.id + ' 缺）'; });
    if (missing.length) parts.push('缺 ' + missing.join('、'));
    return {
        ok: known > 0,
        face,
        state: missing.length === 0 ? 'ok' : (known + stale > 0 ? 'partial' : 'none'),
        rows,
        known,
        stale,
        missing,
        bypassTo: null,
        line: parts.join(' · ')
    };
}
/**
 * 今日摘要：三项分别取事实。全 0 / 只到一部分 / 全未知 三种形状不同形。
 * 不自己数：counts 原样取自 lock 面的 today 分区。
 */
export function summaryOf(input) {
    const card = cardOf(input);
    if (!card.ok && card.state === 'lock-off') {
        return { ok: false, state: 'lock-off', counts: null, known: 0, text: LOCK_CARD_TEXT.lockOff, line: LOCK_CARD_TEXT.lockOff };
    }
    if (!card.ok && card.state === 'bad-input') {
        return { ok: false, state: 'bad-input', counts: null, known: 0, text: LOCK_CARD_TEXT.badInput, line: LOCK_CARD_TEXT.badInput };
    }
    const row = card.rows.filter(function (r) { return r.id === 'today'; })[0] || null;
    if (!row) return { ok: false, state: 'absent', counts: null, known: 0, text: '', line: '卡上没有今日这一行' };
    const counts = row.counts && typeof row.counts === 'object' ? row.counts : null;
    const known = counts ? ['msgs', 'diary', 'schedule'].filter(function (k) { return counts[k] !== null && counts[k] !== undefined; }).length : 0;
    const state = row.state === 'ok' ? 'ok' : (row.state === 'stale' ? 'partial' : 'absent');
    return {
        ok: state !== 'absent',
        state,
        counts: counts,
        known,
        text: row.text,
        reason: row.reason || '',
        line: '今日：' + row.text + (state === 'partial' ? '（只到 ' + known + ' 项）' : '')
    };
}
/**
 * 通知：`input` = `{notifications}`。不是数组 = 读不到（不是「没有」），两者不同形。
 */
export function notificationsOf(input) {
    const src = isPlainObject(input) ? input : {};
    const raw = src.notifications;
    if (!Array.isArray(raw)) {
        return { ok: false, state: 'unreadable', total: 0, rows: [], line: LOCK_CARD_TEXT.notifUnknown };
    }
    const rows = [];
    for (const n of raw) {
        if (!isPlainObject(n)) continue;
        rows.push({
            id: textOf(n.id),
            appId: textOf(n.appId),
            title: String(n.title == null ? '' : n.title),
            text: String(n.text == null ? '' : n.text)
        });
    }
    const total = rows.length;
    return {
        ok: true,
        state: total === 0 ? 'none' : 'ok',
        total,
        rows,
        line: total === 0 ? LOCK_CARD_TEXT.noNotif : ('锁着也有 ' + total + ' 条通知')
    };
}
/**
 * 隐私开关：只收 hide / show；认不出的值**回落到 hide**（不是 show），并把原值点名。
 */
export function privacyOf(raw) {
    const mode = textOf(raw);
    if (PRIVACY_MODES.indexOf(mode) >= 0) {
        return { ok: true, mode, bad: [], line: '隐私开关：' + PRIVACY_LABEL[mode] };
    }
    const bad = [mode === '' ? 'empty-mode' : 'unknown-mode:' + mode];
    return { ok: false, mode: 'hide', bad, line: '隐私开关读到「' + (mode || '空') + '」，认不出这个值，按隐藏处理' };
}
/**
 * 隐私渲染：hide 时标题换成 App 名、正文一律「内容已隐藏」；show 时原样。
 * 两种态都**照旧报条数**（条数本身不是内容，锁屏上它才是有用的）。
 */
export function maskOf(input, rawMode) {
    const list = notificationsOf(input);
    const p = privacyOf(rawMode);
    if (!list.ok) {
        return { ok: false, state: list.state, mode: p.mode, total: 0, shown: 0, hidden: 0, rows: [], line: list.line };
    }
    const rows = list.rows.map(function (n) {
        if (p.mode === 'show') {
            return { id: n.id, appId: n.appId, title: n.title, text: n.text, hidden: false };
        }
        return { id: n.id, appId: n.appId, title: n.appId || '一条通知', text: LOCK_CARD_TEXT.hidden, hidden: true };
    });
    const hidden = rows.filter(function (r) { return r.hidden; }).length;
    return {
        ok: true,
        state: list.state,
        mode: p.mode,
        total: list.total,
        shown: rows.length - hidden,
        hidden,
        rows,
        line: p.mode === 'show'
            ? ('显示内容：' + list.total + ' 条')
            : ('隐藏内容：' + list.total + ' 条（只说几条，不登内容）')
    };
}
/**
 * 解锁：`input` = `{gesture, privacy, card}`（card 可传 cardOf 的结果，不传就现算）。
 * 只有明确的上滑算解锁；没手势 / 手势不对 两种不解锁的形状不同形。
 * 隐私开关**不拦解锁**（拦的是通知内容显示），否则用户会被锁在自己手机外面。
 */
export function unlockOf(input) {
    const src = isPlainObject(input) ? input : {};
    const card = src.card && typeof src.card === 'object' && src.card.state ? src.card : cardOf(src);
    const p = privacyOf(src.privacy);
    if (card.state === 'lock-off') {
        return { ok: true, state: 'bypass', to: 'home', gesture: '', reveal: p.mode, line: LOCK_CARD_TEXT.lockOff };
    }
    if (card.state === 'bad-input') {
        return { ok: false, state: 'bad-input', to: null, gesture: '', reveal: p.mode, line: LOCK_CARD_TEXT.badInput };
    }
    const gesture = textOf(src.gesture);
    if (gesture === '') {
        return { ok: false, state: 'locked', to: null, gesture: '', reveal: p.mode, line: LOCK_CARD_TEXT.locked };
    }
    if (gesture !== UNLOCK_GESTURE) {
        return { ok: false, state: 'bad-gesture', to: null, gesture, reveal: p.mode, line: LOCK_CARD_TEXT.badGesture + '（收到的是「' + gesture + '」）' };
    }
    return { ok: true, state: 'unlocked', to: 'home', gesture, reveal: p.mode, line: LOCK_CARD_TEXT.unlocked };
}
/**
 * 降级：锁屏关掉 / 入参非法 / 一条事实都读不到 三条路都退到桌面，**每条都带原因**。
 * 四条态：none（不用降级）/ lock-off / bad-input / no-facts。
 */
export function degradeOf(input) {
    const src = isPlainObject(input) ? input : null;
    if (!src) {
        return { ok: true, state: 'bad-input', to: 'home', why: 'not-an-object', line: LOCK_CARD_TEXT.badInput };
    }
    const card = cardOf(src);
    if (card.state === 'lock-off') {
        return { ok: true, state: 'lock-off', to: 'home', why: 'user-disabled', line: LOCK_CARD_TEXT.lockOff };
    }
    if (card.state === 'bad-input') {
        return { ok: true, state: 'bad-input', to: 'home', why: 'malformed-lock-face', line: LOCK_CARD_TEXT.badInput };
    }
    if (card.known === 0) {
        return { ok: true, state: 'no-facts', to: 'home', why: 'all-unknown', line: LOCK_CARD_TEXT.noFacts };
    }
    return { ok: true, state: 'none', to: null, why: '', line: '锁屏可用（' + card.known + ' 块有读数）' };
}
/** 十三组自检（不联网、不读盘、不取墙钟、不碰 DOM）。 */
export function lockCardSelfCheck() {
    const bad = [];
    const facts = {
        storyClock: { face: 'known', value: { hour: 9, minute: 5 } },
        storyDate: { face: 'known', value: { year: 2026, month: 12, day: 10 } },
        weather: { face: 'known', value: { temp: 3, desc: '晴' } },
        unread: { face: 'known', value: 3 }
    };
    const today = { msgs: { face: 'known', value: 12 }, diary: { face: 'known', value: 0 }, schedule: { face: 'known', value: 2 } };
    const full = { facts, today, settings: { lockScreen: true } };
    const card = cardOf(full);
    if (card.state !== 'ok') bad.push('1 齐全时卡面应为 ok');
    if (card.rows.length !== 5) bad.push('2 卡面应有五行');
    if (card.rows[0].text !== '09:05') bad.push('3 卡面钟应来自 lock 面（09:05）');
    const sum = summaryOf(full);
    if (sum.state !== 'ok' || sum.known !== 3) bad.push('4 今日三项齐全应 ok/3');
    const zeroSum = summaryOf({ facts, today: { msgs: { face: 'known', value: 0 }, diary: { face: 'known', value: 0 }, schedule: { face: 'known', value: 0 } } });
    if (zeroSum.text !== '今天还没有什么') bad.push('5 全 0 应说「今天还没有什么」');
    const unknownSum = summaryOf({ facts, today: {} });
    if (unknownSum.state !== 'absent' || unknownSum.text === zeroSum.text) bad.push('6 全未知与全 0 必须不同形');
    const partialSum = summaryOf({ facts, today: { msgs: { face: 'known', value: 4 }, diary: { face: 'unknown' }, schedule: { face: 'unknown' } } });
    if (partialSum.state !== 'partial') bad.push('7 只到一项应标 partial');
    const noNotif = notificationsOf({ notifications: [] });
    const unknownNotif = notificationsOf({});
    if (noNotif.state !== 'none') bad.push('8 空数组应是 none');
    if (unknownNotif.state !== 'unreadable' || unknownNotif.line === noNotif.line) bad.push('9 读不到与没有必须不同形');
    const two = [{ id: 'n1', appId: 'wechat', title: '悄悄话', text: '正文' }, { id: 'n2', appId: 'calendar', title: '日程', text: '三点' }];
    const hidden = maskOf({ notifications: two }, 'hide');
    if (hidden.hidden !== 2 || hidden.total !== 2) bad.push('10 隐藏态要照旧报条数且全遮');
    if (hidden.rows[0].text.indexOf('正文') >= 0) bad.push('11 隐藏态不许漏正文');
    const shown = maskOf({ notifications: two }, 'show');
    if (shown.shown !== 2 || shown.rows[0].title !== '悄悄话') bad.push('12 显示态应原样');
    const garbage = privacyOf('half');
    if (garbage.ok !== false || garbage.mode !== 'hide' || garbage.bad.length === 0) bad.push('13 认不出的开关值应回落到隐藏并点名');
    const off = cardOf({ settings: { lockScreen: false } });
    if (off.state !== 'lock-off') bad.push('14 锁屏关掉应判 lock-off');
    const offUnlock = unlockOf({ settings: { lockScreen: false }, gesture: '' });
    if (offUnlock.state !== 'bypass') bad.push('15 锁屏关掉时不该拦在解锁上');
    if (unlockOf(full).state !== 'locked') bad.push('16 没手势不许解锁');
    if (unlockOf({ facts, today, gesture: 'tap' }).state !== 'bad-gesture') bad.push('17 手势不对不许解锁');
    const up = unlockOf({ facts, today, gesture: 'swipe-up', privacy: 'show' });
    if (up.state !== 'unlocked' || up.reveal !== 'show') bad.push('18 上滑解锁应成功并带回隐私态');
    if (degradeOf({ settings: { lockScreen: false } }).state !== 'lock-off') bad.push('19 降级：关掉锁屏要走 lock-off');
    if (degradeOf({}).state !== 'no-facts') bad.push('20 降级：一条事实没有要走 no-facts');
    const nil = degradeOf({ facts, today });
    if (nil.state !== 'none' || nil.to !== null) bad.push('21 能用的时候不该降级');
    return { ok: bad.length === 0, bad, sample: 'rows=' + card.rows.length + ' locked=' + unlockOf(full).state + ' degrade=' + degradeOf({}).state };
}
export default {
    CARD_ROWS, PRIVACY_MODES, PRIVACY_LABEL, UNLOCK_GESTURE, LOCK_CARD_TEXT,
    cardOf, summaryOf, notificationsOf, privacyOf, maskOf, unlockOf, degradeOf, lockCardSelfCheck
};
