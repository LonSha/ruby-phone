/* ========================================================
 *  lock-today.js — 锁屏「今天卡」判据（P3-4）
 * --------------------------------------------------------
 *  【为什么有这一层】
 *  锁屏此前只有时间、日期、壁纸、电量、通知条与正在播放：**没有「今天」** ——
 *  玩家解锁前最想知道的三件事（今天有什么安排 / 现在什么心境 / 有没有一条记忆值得看）
 *  一个都不在锁屏上。更要紧的是：这三个源各有各的「空」——
 *  日程源没载入、日程源载入了但今天确实没安排、心境对象是空的、记忆数组是空的，
 *  在界面上如果都画成一行空白或一个 0，玩家分不清「今天真的没事」与「还没载入」。
 *
 *  【这一层的口径（P3-4 验收）】
 *   1. 三槽：schedule（今日日程）/ mood（心境）/ memory（一条记忆）。
 *   2. 每槽只有两种「没内容」，且必须不同形：
 *        · empty  = 源在场，确实没有（文案「今天没有安排」）
 *        · absent = 源不在场 / 抛错 / 形态不对（文案「未加载」，不许写成「没有」）
 *   3. 两族分开出清单（blanks / missing），面板各印各的，不合并成一句「暂无数据」。
 *   4. 记忆槽只取**一条**（锁屏不是列表）：有就取第一条，多条也只显示一条并标出共几条。
 *
 *  【诚实边界】
 *   · 本层只判「哪一槽是什么态、该显示什么」，不取数（取数在 lock-screen.js，
 *     因为只有那里知道 storage 与 window.VirtualPhone 在哪）；
 *   · 日程只按 dateKey 相等匹配（剧情日期口径），不做时区换算；
 *   · 不写任何东西，也不持久化。
 * ======================================================== */

/** 三槽的固定顺序：判据、渲染、读数都以此为准。 */
export const TODAY_SLOTS = ['schedule', 'mood', 'memory'];

/** 玩家看到的名字。 */
export const TODAY_LABELS = { schedule: '今日日程', mood: '心境', memory: '一条记忆' };

/** 两种「没内容」的文案：一个字都不许混用。 */
export const TODAY_EMPTY_TEXT = { schedule: '今天没有安排', mood: '心境是空的', memory: '还没有记忆' };
export const TODAY_ABSENT_TEXT = '未加载';

function isPlainObject(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/**
 * 今日日程槽：只按 dateKey 相等匹配。
 * @param {Array|Object|null} raw storage 里的 calendar_memos（或 {memos:[...]}）
 * @param {string} dateKey YYYY-MM-DD
 */
export function scheduleOfDay(raw, dateKey) {
    const key = String(dateKey === null || dateKey === undefined ? '' : dateKey).trim();
    if (raw === null || raw === undefined) {
        return { key: 'schedule', state: 'absent', reason: 'no-source', items: [], count: 0, note: '日程源不在场' };
    }
    let list = null;
    if (Array.isArray(raw)) list = raw;
    else if (isPlainObject(raw) && Array.isArray(raw.memos)) list = raw.memos;
    if (list === null) {
        return { key: 'schedule', state: 'absent', reason: 'shape', items: [], count: 0, note: '日程源形态不对（不是数组）' };
    }
    const items = [];
    for (const memo of list) {
        if (!isPlainObject(memo)) continue;
        const memoKey = String(memo.dateKey === null || memo.dateKey === undefined ? '' : memo.dateKey).trim();
        if (key !== '' && memoKey === key) items.push(memo);
    }
    if (items.length === 0) {
        return { key: 'schedule', state: 'empty', reason: 'none-today', items, count: 0, note: TODAY_EMPTY_TEXT.schedule };
    }
    return { key: 'schedule', state: 'ok', reason: '', items, count: items.length, note: '' };
}

/**
 * 心境槽：drives / jiwen 的 state 对象（与主屏小组件同一支真源）。
 */
export function moodSlotOf(drivesState, jiwenState) {
    const hasDrives = isPlainObject(drivesState) && Object.keys(drivesState).length > 0;
    const hasJiwen = isPlainObject(jiwenState) && Object.keys(jiwenState).length > 0;
    if (!hasDrives && !hasJiwen) {
        return { key: 'mood', state: 'absent', reason: 'no-source', count: 0, note: '心境源不在场' };
    }
    const parts = [];
    if (hasDrives) parts.push('驱动 ' + String(Object.keys(drivesState).length) + ' 项');
    if (hasJiwen) parts.push('积温 ' + String(Object.keys(jiwenState).length) + ' 项');
    return { key: 'mood', state: 'ok', reason: '', count: parts.length, note: parts.join(' / ') };
}

/**
 * 记忆槽：只取一条（锁屏不是列表）。
 */
export function memorySlotOf(longTerm) {
    if (longTerm === null || longTerm === undefined) {
        return { key: 'memory', state: 'absent', reason: 'no-source', count: 0, text: '', note: '记忆源不在场' };
    }
    if (!Array.isArray(longTerm)) {
        return { key: 'memory', state: 'absent', reason: 'shape', count: 0, text: '', note: '记忆源形态不对（不是数组）' };
    }
    if (longTerm.length === 0) {
        return { key: 'memory', state: 'empty', reason: 'none', count: 0, text: '', note: TODAY_EMPTY_TEXT.memory };
    }
    const first = longTerm[0];
    const text = isPlainObject(first)
        ? String(first.text || first.content || first.title || '').trim()
        : String(first === null || first === undefined ? '' : first).trim();
    return {
        key: 'memory', state: 'ok', reason: '', count: longTerm.length, text,
        note: text === '' ? '这一条没有正文' : ''
    };
}

/**
 * 今天卡总判：三槽各判各的，空与未加载分开出清单。
 * @param {{schedule?:*, drives?:*, jiwen?:*, longTerm?:*, dateKey?:string, error?:Error}} input
 */
export function todayCardFace(input, opts) {
    const o = isPlainObject(opts) ? opts : {};
    const src = isPlainObject(input) ? input : {};
    const dateKey = (typeof src.dateKey === 'string') ? src.dateKey : String(o.dateKey || '');
    const slots = [
        scheduleOfDay(src.schedule === undefined ? null : src.schedule, dateKey),
        moodSlotOf(src.drives === undefined ? null : src.drives, src.jiwen === undefined ? null : src.jiwen),
        memorySlotOf(src.longTerm === undefined ? null : src.longTerm)
    ];
    const blanks = slots.filter((s) => s.state === 'empty').map((s) => s.key);
    const missing = slots.filter((s) => s.state === 'absent').map((s) => s.key);
    const ready = slots.filter((s) => s.state === 'ok').map((s) => s.key);
    const parts = [];
    parts.push(slots[0].state === 'ok' ? ('日程 ' + String(slots[0].count) + ' 条') : TODAY_LABELS.schedule + ' ' + (slots[0].state === 'empty' ? '没有' : '未加载'));
    parts.push(slots[1].state === 'ok' ? '心境 在' : '心境 ' + (slots[1].state === 'empty' ? '空' : '未加载'));
    parts.push(slots[2].state === 'ok' ? '记忆 1 条' : TODAY_LABELS.memory + ' ' + (slots[2].state === 'empty' ? '没有' : '未加载'));
    return {
        kind: 'lock-today-card', ok: slots.length === TODAY_SLOTS.length,
        total: TODAY_SLOTS.length, slots, blanks, missing, ready,
        dateKey, note: parts.join(' / '), writesNothing: true
    };
}