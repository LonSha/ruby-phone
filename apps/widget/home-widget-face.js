/**
 * apps/widget/home-widget-face.js — R28-EO3 桌面组件（今日 / 未读 / 电量 / 尺寸 / 刷新 / 点击直达）
 *
 * 【这一包要治的缺陷】
 *   `apps/widget/` 已有把自定义组件当「设计稿」管的一整套（模板、变量对账、导出、给 AI 的规格），
 *   也有四档尺寸（`WGT_SIZES`）；但它**不产出任何一块桌面读数**：
 *   「今天有什么事、有几条未读、电量多少」这三件在桌面上摸不到，尺寸也没跟内容多少绑定；
 *   更没有刷新节奇（读到的数是哪一刻的、过期没有）与点击直达（点一下该去哪里）。
 *   于是「桌面组件」在体验上只是一个编辑器，不是一个桌面。
 *
 * 【本面真做的六件事】
 *   ① 今日：不自己算日程 —— 复用 `config/lock-screen.js#buildLockFace` 的 today 分区
 *      （三项分别取事实、全未知不等于全 0）。少一条第二实现就少一处必漂。
 *   ② 未读：同上，取 lock 面的 unread 分区；`unknown` 与 `0` 必须不同形。
 *   ③ 电量：数值三态（ok / missing-no-source / missing-bad-value）；不把没读到印成 0%。
 *   ④ 尺寸：四档由 `WGT_SIZES` 派生（不另立第五档），每档有槽位与字数预算；未知尺寸**拒收**。
 *   ⑤ 刷新：间隔是闭集；给出 due / fresh / first / clock-skew；失败时**保留旧值但标 stale**，
 *      绝不当成刚取到（这是桌面最容易骗人的一处）。
 *   ⑥ 点击直达：每块读数对应一个 App，开点都先拿真 App 名单验证；目标不在名册里要判
 *      `target-missing` 并点名，不许静默无反应。
 *
 * 【六条纪律】
 *   D1 读数不自己算：今日与未读全部来自 lock 面，本面只做排布与判词。
 *   D2 三态不许塌：ok / stale / missing 三种形状不同形。
 *   D3 放不下的块要**点名**（`dropped`），不许默默少一块。
 *   D4 刷新失败不是刷新成功：旧值加 stale 标记，并带上失败原因。
 *   D5 直达先验名册：`target-missing` 是一个正常结果，不是一个异常。
 *   D6 本面只算不写：不读 storage、不取墙钟（时间由调用方传入）、不碰 DOM、不联网。
 *
 * 【诚实边界】
 *   · 本面不拉任何数据：`facts` / `today` / `battery` 全部由 App 侧注入（读不到就传 null，
 *     面里会如实报「未接入读数」，不会编一个看起来正常的数字）。
 *   · 字数预算是**给块用的近似值**（中文按一字一算），不是排版引擎的度量；
 *     真换行仍归宿主 CSS，本面只保证「放不下时说出来」。
 */
import { buildLockFace } from '../../config/lock-screen.js';
import { WGT_SIZES } from './widget-data.js';
import { numOrNull } from '../../config/num-gate.js';

/** 本面认的三块读数（顺序就是桌面上的顺序）。 */
export const HOME_READINGS = Object.freeze(['unread', 'today', 'battery']);
/** 每块读数点一下去哪（App id 必须先过真名册）。 */
export const READING_TARGET = Object.freeze({ unread: 'wechat', today: 'calendar', battery: 'settings' });
/** 读数回头（卡片上那一行的称呼）。 */
export const READING_LABEL = Object.freeze({ unread: '未读', today: '今日', battery: '电量' });
/** 尺寸预算：槽位与字数都由本面给，测试直接对拍。 */
export const SIZE_BUDGET = Object.freeze({
    '1x1': Object.freeze({ slots: 1, maxChars: 12, label: '一格' }),
    '2x2': Object.freeze({ slots: 3, maxChars: 18, label: '小方' }),
    '4x2': Object.freeze({ slots: 4, maxChars: 24, label: '宽条' }),
    '4x4': Object.freeze({ slots: 6, maxChars: 32, label: '大方' })
});
/** 刷新间隔闭集（毫秒）：1 分 / 5 分 / 15 分。 */
export const REFRESH_INTERVALS = Object.freeze([60000, 300000, 900000]);
/** 缺读数时的固定话术（不许返回空串 —— 空串会让一块地方静默变白）。 */
export const HOME_TEXT = Object.freeze({
    noSource: '未接入读数',
    badValue: '读数不可用',
    lockOff: '锁屏面已关闭',
    noLock: '锁屏面读不到',
    battery: '电量'
});

function textOf(v) {
    return typeof v === 'string' ? v.trim() : '';
}

function isPlainObject(v) {
    return !!v && typeof v === 'object' && !Array.isArray(v);
}

/** 从 lock 面里取一节（按 id）；lock 面本身不可用时返回 null。 */
function sectionOf(face, id) {
    if (!face || !Array.isArray(face.sections)) return null;
    for (const s of face.sections) {
        if (s && s.id === id) return s;
    }
    return null;
}

/** 把 lock 面的一节收成读数三态。 */
function readingOfLockSection(id, section, fallbackReason) {
    const label = READING_LABEL[id];
    if (!section) {
        return { id, label, state: 'missing', reason: fallbackReason || 'no-section', text: HOME_TEXT.noSource, value: null };
    }
    if (section.face === 'known' || section.face === 'stale') {
        return {
            id,
            label,
            state: section.face === 'stale' ? 'stale' : 'ok',
            reason: section.reason || '',
            text: String(section.text == null ? '' : section.text) || HOME_TEXT.noSource,
            value: section.value === undefined ? null : section.value
        };
    }
    return {
        id,
        label,
        state: 'missing',
        reason: section.reason || fallbackReason || 'unknown',
        text: String(section.text == null ? '' : section.text) || HOME_TEXT.noSource,
        value: null
    };
}

/** 电量：数值三态（没读到不许印成 0%）。 */
function readingOfBattery(raw, charging) {
    const label = READING_LABEL.battery;
    const n = numOrNull(raw);
    if (n === null) {
        return { id: 'battery', label, state: 'missing', reason: 'no-source', text: HOME_TEXT.noSource, value: null };
    }
    if (!(n >= 0 && n <= 100)) {
        return { id: 'battery', label, state: 'missing', reason: 'bad-value', text: HOME_TEXT.badValue, value: null };
    }
    const pct = Math.round(n);
    const tail = charging === true ? '（充电中）' : '';
    return { id: 'battery', label, state: 'ok', reason: '', text: HOME_TEXT.battery + ' ' + pct + '%' + tail, value: pct };
}
/**
 * 取三块读数。`input` = `{facts, today, settings, battery, charging}`（全可缺）：
 *   facts / today 原样交给 lock 面（那是唯一真源）；battery 是原始数字，读不到就传 null。
 */
export function readingsOf(input) {
    const src = isPlainObject(input) ? input : {};
    const lock = buildLockFace({ facts: src.facts, today: src.today, settings: src.settings });
    const disabled = lock && lock.face === 'disabled';
    const malformed = !lock || lock.face === 'malformed';
    const fallback = disabled ? 'lock-disabled' : (malformed ? 'no-lock-face' : 'unknown');
    const rows = [];
    for (const id of HOME_READINGS) {
        if (id === 'battery') {
            rows.push(readingOfBattery(src.battery, src.charging));
            continue;
        }
        const section = disabled || malformed ? null : sectionOf(lock, id);
        const one = readingOfLockSection(id, section, fallback);
        if (disabled) {
            one.text = HOME_TEXT.lockOff;
            one.reason = 'lock-disabled';
        } else if (malformed) {
            one.text = HOME_TEXT.noLock;
            one.reason = 'no-lock-face';
        }
        rows.push(one);
    }
    const known = rows.filter(function (r) { return r.state === 'ok'; }).length;
    const stale = rows.filter(function (r) { return r.state === 'stale'; }).length;
    const missing = rows.filter(function (r) { return r.state === 'missing'; }).map(function (r) { return r.id; });
    const state = known + stale === 0 ? 'none' : (missing.length ? 'partial' : 'ok');
    const parts = rows.map(function (r) { return r.label + '：' + r.text; });
    if (missing.length) parts.push('缺 ' + missing.join('、'));
    return {
        ok: known + stale > 0,
        state,
        rows,
        known,
        stale,
        missing,
        lockFace: lock && lock.face ? lock.face : 'malformed',
        line: parts.join('；')
    };
}

/** 尺寸：只收 `WGT_SIZES` 里的档；其余拒收（不静默向上取整）。 */
export function sizeOf(size) {
    const key = textOf(size);
    if (!WGT_SIZES.includes(key)) {
        return { ok: false, state: 'unknown-size', size: null, known: WGT_SIZES.slice(), line: '尺寸只能是 ' + WGT_SIZES.join(' / ') + '，不收「' + (key || '空') + '」' };
    }
    const budget = SIZE_BUDGET[key];
    return {
        ok: true,
        state: 'ok',
        size: key,
        slots: budget.slots,
        maxChars: budget.maxChars,
        label: budget.label,
        line: key + '（' + budget.label + '，最多 ' + budget.slots + ' 块、每块 ' + budget.maxChars + ' 字）'
    };
}

/** 单块：按尺寸裁剪文本；超长只说「裁了」，不报错（桌面就是有边界的）。 */
export function tileOf(reading, size) {
    const r = isPlainObject(reading) ? reading : null;
    if (!r || !r.id) {
        return { ok: false, state: 'no-reading', id: null, text: '', truncated: false, line: '没有读数可排' };
    }
    const sz = sizeOf(size);
    if (!sz.ok) return { ok: false, state: sz.state, id: r.id, text: '', truncated: false, line: sz.line };
    const raw = String(r.text == null ? '' : r.text);
    const truncated = raw.length > sz.maxChars;
    const text = truncated ? raw.slice(0, sz.maxChars) + '...' : raw;
    return {
        ok: true,
        state: r.state === 'ok' ? 'ok' : (r.state === 'stale' ? 'stale' : 'missing'),
        id: r.id,
        label: r.label || r.id,
        text,
        full: raw,
        truncated,
        maxChars: sz.maxChars,
        value: r.value === undefined ? null : r.value,
        reason: r.reason || '',
        line: (r.label || r.id) + '：' + text + (truncated ? '（已按尺寸裁到 ' + sz.maxChars + ' 字）' : '')
    };
}

/** 整板：按读数顺序摆块；放不下的**点名**，不默默少一块。 */
export function boardOf(input, size) {
    const sz = sizeOf(size);
    const rs = isPlainObject(input) && Array.isArray(input.rows) ? input : readingsOf(input);
    if (!sz.ok) {
        return { ok: false, state: sz.state, size: null, tiles: [], dropped: [], line: sz.line };
    }
    const tiles = [];
    const dropped = [];
    for (const reading of rs.rows) {
        if (tiles.length >= sz.slots) {
            dropped.push(reading.id);
            continue;
        }
        tiles.push(tileOf(reading, sz.size));
    }
    const parts = ['尺寸 ' + sz.size + ' 摆 ' + tiles.length + ' 块'];
    if (dropped.length) parts.push('放不下并已点名 ' + dropped.join('、'));
    if (rs.missing && rs.missing.length) parts.push('缺读数 ' + rs.missing.join('、'));
    return {
        ok: tiles.length > 0,
        state: rs.state === 'none' ? 'none' : (dropped.length ? 'trimmed' : 'ok'),
        size: sz.size,
        slots: sz.slots,
        tiles,
        dropped,
        missing: rs.missing || [],
        line: parts.join('；')
    };
}

/**
 * 刷新判定：间隔是闭集；`prev.fetchedAt` 是上一次真取到的时间。
 * 未来时间（时钟回拨）一律当 due，不当 fresh（宁可多刷一次，不能拿旧值冒充新的）。
 */
export function refreshOf(prev, nowMs, intervalMs) {
    const interval = numOrNull(intervalMs);
    if (interval === null || !REFRESH_INTERVALS.includes(interval)) {
        return {
            ok: false,
            state: 'bad-interval',
            due: false,
            ageMs: null,
            intervalMs: null,
            line: '刷新间隔只能是 ' + REFRESH_INTERVALS.join(' / ') + ' 毫秒，不收 ' + String(intervalMs)
        };
    }
    const now = numOrNull(nowMs);
    const at = isPlainObject(prev) ? numOrNull(prev.fetchedAt) : null;
    if (now === null) {
        return { ok: false, state: 'bad-clock', due: false, ageMs: null, intervalMs: interval, line: '没有当前时间：判不了该不该刷' };
    }
    if (at === null) {
        return { ok: true, state: 'first', due: true, ageMs: null, intervalMs: interval, line: '还没取过数：现在就刷' };
    }
    const ageMs = now - at;
    if (ageMs < 0) {
        return { ok: true, state: 'clock-skew', due: true, ageMs, intervalMs: interval, line: '上次取数时间在本刻之后（时钟回拨）：当过期处理，不拿旧值冒充新的' };
    }
    if (ageMs >= interval) {
        return { ok: true, state: 'due', due: true, ageMs, intervalMs: interval, line: '距上次取数 ' + Math.round(ageMs / 1000) + ' 秒，已过刷新间隔' };
    }
    return { ok: true, state: 'fresh', due: false, ageMs, intervalMs: interval, line: '距上次取数 ' + Math.round(ageMs / 1000) + ' 秒，还没到刷新间隔' };
}

/**
 * 刷新之后：成功就记新的一刻；失败就**保留旧值但标 stale**，并带上失败原因。
 * `result` = `{ok:boolean, why?:string}`。
 */
export function afterRefresh(prev, result, nowMs) {
    const ok = !!(result && result.ok === true);
    const now = numOrNull(nowMs);
    const before = isPlainObject(prev) ? prev : {};
    if (ok) {
        if (now === null) {
            return { ok: false, state: 'bad-clock', fetchedAt: numOrNull(before.fetchedAt), stale: true, why: 'no-clock', rows: before.rows || null, line: '取到了数却没有当前时间：不能声称「刚更新」' };
        }
        return {
            ok: true,
            state: 'ok',
            fetchedAt: now,
            stale: false,
            why: '',
            rows: result.rows || before.rows || null,
            line: '已刷新（' + new Date(now).toISOString() + '）'
        };
    }
    const why = String(result && result.why ? result.why : 'unknown');
    return {
        ok: false,
        state: 'failed',
        fetchedAt: numOrNull(before.fetchedAt),
        stale: true,
        why,
        rows: before.rows || null,
        line: '刷新失败（' + why + '）：桌面保留上一次的读数，并标成「不是刚取到的」'
    };
}

/**
 * 点击直达：先看这块读数有没有目标 App，再拿真名册验一遍。
 * 目标不在名册里 = `target-missing`（正常结果，要说出名字）。
 */
export function tapOf(tile, appIds) {
    const id = typeof tile === 'string' ? textOf(tile) : textOf(isPlainObject(tile) ? tile.id : '');
    if (!id) return { ok: false, state: 'no-reading', id: '', appId: null, line: '没有块可点' };
    const target = READING_TARGET[id] || '';
    if (!target) return { ok: false, state: 'no-target', id, appId: null, line: '「' + id + '」不指向任何 App' };
    const list = Array.isArray(appIds) ? appIds.map(String) : [];
    if (!list.includes(target)) {
        return { ok: false, state: 'target-missing', id, appId: target, line: '「' + (READING_LABEL[id] || id) + '」要去的 ' + target + ' 不在名册里（名册 ' + list.length + ' 个）' };
    }
    return { ok: true, state: 'ok', id, appId: target, line: '点「' + (READING_LABEL[id] || id) + '」去 ' + target };
}
/** 十三组自检（不联网、不读盘、不取墙钟、不碰 DOM）。 */
export function homeWidgetSelfCheck() {
    const bad = [];
    const knownInput = {
        facts: { unread: { face: 'known', value: 3 } },
        today: { msgs: { face: 'known', value: 2 }, diary: { face: 'known', value: 0 }, schedule: { face: 'known', value: 1 } },
        battery: 55
    };
    const r = readingsOf(knownInput);
    const row = (id) => r.rows.filter(function (x) { return x.id === id; })[0];
    if (r.rows.length !== 3) bad.push('1 读数应为三块（顺序即桌面顺序）');
    if (row('unread').text !== '3 条未读') bad.push('2 未读文字应由 lock 面给定');
    if (row('today').state !== 'ok') bad.push('2 今日三项都知道时应为 ok');
    if (row('battery').text !== '电量 55%') bad.push('3 电量文字不对');
    const charging = readingsOf({ battery: 55, charging: true });
    if (charging.rows.filter(function (x) { return x.id === 'battery'; })[0].text.indexOf('充电中') < 0) bad.push('3 充电中应标出来');
    const none = readingsOf(null);
    if (none.ok !== false || none.state !== 'none') bad.push('4 全缺时应为 none 且 ok:false');
    if (none.rows.filter(function (x) { return x.id === 'battery'; })[0].reason !== 'no-source') bad.push('4 没读到电量不许印成 0%');
    const zero = readingsOf({ facts: { unread: { face: 'known', value: 0 } } });
    if (zero.rows.filter(function (x) { return x.id === 'unread'; })[0].text !== '没有未读') bad.push('5 0 条未读与 unknown 必须不同形');
    const badBat = readingsOf({ battery: 120 });
    if (badBat.rows.filter(function (x) { return x.id === 'battery'; })[0].reason !== 'bad-value') bad.push('5 越界电量应判 bad-value');
    if (!sizeOf('2x2').ok || sizeOf('2x2').slots !== 3) bad.push('6 2x2 应有 3 个槽位');
    if (sizeOf('3x3').ok) bad.push('6 未知尺寸必须拒收');
    const long = tileOf({ id: 'today', label: '今日', state: 'ok', text: '消息 1 · 日记 1 · 日程 1 加一堆很长的字' }, '1x1');
    if (!long.truncated || long.text.length > long.maxChars + 3) bad.push('7 超长文本应按尺寸裁剪并标 truncated');
    const board = boardOf(knownInput, '1x1');
    if (board.tiles.length !== 1 || board.dropped.length !== 2 || board.state !== 'trimmed') bad.push('8 放不下的块要点名');
    if (refreshOf(null, 1000, 60000).state !== 'first') bad.push('9 首次应判 first');
    if (refreshOf({ fetchedAt: 1000 }, 2000, 60000).state !== 'fresh') bad.push('9 未到间隔应判 fresh');
    if (refreshOf({ fetchedAt: 1000 }, 70000, 60000).state !== 'due') bad.push('9 过了间隔应判 due');
    if (refreshOf({ fetchedAt: 90000 }, 70000, 60000).state !== 'clock-skew') bad.push('9 时钟回拨应判 clock-skew');
    if (refreshOf(null, 1, 1234).state !== 'bad-interval') bad.push('9 间隔必须在闭集内');
    const okAfter = afterRefresh({ fetchedAt: 1000, rows: r.rows }, { ok: true }, 5000);
    if (!okAfter.ok || okAfter.fetchedAt !== 5000 || okAfter.stale) bad.push('10 刷新成功应记新的一刻且不标 stale');
    const failAfter = afterRefresh({ fetchedAt: 1000, rows: r.rows }, { ok: false, why: 'net' }, 5000);
    if (failAfter.ok || failAfter.stale !== true || failAfter.fetchedAt !== 1000 || !failAfter.rows) bad.push('10 刷新失败应保留旧值并标 stale');
    if (tapOf('unread', ['wechat', 'calendar', 'settings']).appId !== 'wechat') bad.push('11 未读应指着 wechat');
    if (tapOf('today', ['wechat']).state !== 'target-missing') bad.push('11 名册里没这个 App 时要说出来');
    if (tapOf('nope', ['wechat']).state !== 'no-target') bad.push('11 无目标的块要判 no-target');
    const off = readingsOf({ settings: { lockScreen: false } });
    if (off.rows.filter(function (x) { return x.id === 'today'; })[0].text !== HOME_TEXT.lockOff) bad.push('12 锁屏面关闭时要说清');
    return { ok: bad.length === 0, bad, sample: 'rows=' + r.rows.length + ' known=' + r.known + ' board=' + board.state };
}

export default {
    HOME_READINGS,
    READING_TARGET,
    READING_LABEL,
    SIZE_BUDGET,
    REFRESH_INTERVALS,
    HOME_TEXT,
    readingsOf,
    sizeOf,
    tileOf,
    boardOf,
    refreshOf,
    afterRefresh,
    tapOf,
    homeWidgetSelfCheck
};
