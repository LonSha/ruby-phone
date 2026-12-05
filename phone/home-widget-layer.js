/* ========================================================
 *  RubyPhone — 主屏小组件层（P3-1）
 *  作者 (Author): LonSha
 *
 *  【为什么有这一层】
 *  主屏原先只有「情境流」一张卡：hudLine 取不到时兜底成「当前现场 · 离线感知」，
 *  看起来像真读数；音乐卡也没有「无曲目」态。玩家于是分不清
 *  「真的没有」与「根本没接通」—— 两种完全不同的处境，在界面上同形。
 *
 *  【这一层的口径（P3-1 验收）】
 *   1. 真取数：记忆读 memoryCore.longTerm，剧情读 lonshaBridge.getHudRead，
 *      心境读 VirtualPhone.drives / jiwen 的状态；给什么就判什么，不在这里编造。
 *   2. 取不到显 absent：源不在场 / 抛错 / 空串 / 非有限数，一律 state='absent'，
 *      且 value 必须是 null —— 「absent 却带着 0」是本层唯一要抓的红：
 *      那正是把「没接通」画成「真的是 0」。
 *   3. 源在场但确实为空（空数组 / 空对象）判 'empty'，与 absent 分开：
 *      一个是「没接通」，一个是「真没有」。
 *
 *  【诚实边界】
 *   · 取数只到「有没有、几条」这一层；条目内容怎么读归各 App，本层不复制语义；
 *   · 本层不写任何东西（读数都带 writesNothing），也不持久化；
 *   · 渲染只给 data- 机读属性加一行文字，样式仍由 phone.css 负责；
 *     样式没加载时功能仍在（读屏能读到「未接通」这三个字）。
 * ======================================================== */

/** 三源的固定顺序：取值顺序、判据顺序、渲染顺序都以此为准。 */
export const WIDGET_KINDS = ['memory', 'story', 'mood'];

/** 玩家看到的名字（不是数据键名）。 */
export const WIDGET_TITLES = { memory: '记忆', story: '剧情', mood: '心境' };

const NOTE_MAX = 40;

function isPlainObject(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function defaultEscape(value) {
    return String(value === null || value === undefined ? '' : value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&' + 'quot;')
        .replace(/'/g, '&#39;');
}

/**
 * 把一个源交上来的原始读数归一成「可显示 / 不可显示」两族。
 * 关键不变量：state === 'absent' 时 value 必为 null（不许带 0）。
 */
export function takeWidgetRead(kind, raw, opts = {}) {
    const id = (kind === null || kind === undefined) ? '' : String(kind);
    const o = isPlainObject(opts) ? opts : {};
    const out = { kind: id, state: 'absent', value: null, unit: '', reason: '', note: '', writesNothing: true };
    if (o.error) {
        out.reason = 'threw';
        out.note = '取数抛错，不显示数字：' + String(o.error && o.error.message ? o.error.message : o.error);
        return out;
    }
    if (raw === null || raw === undefined) {
        out.reason = 'no-source';
        out.note = '源不在场（插件未载入或未接桥），不显示数字';
        return out;
    }
    if (Array.isArray(raw)) {
        if (raw.length === 0) {
            out.state = 'empty';
            out.reason = 'no-items';
            out.note = '源在场，确实没有条目';
            return out;
        }
        out.state = 'ok';
        out.value = raw.length;
        out.unit = '条';
        out.note = '共 ' + String(raw.length) + ' 条';
        return out;
    }
    if (typeof raw === 'number') {
        if (!Number.isFinite(raw)) {
            out.reason = 'not-a-number';
            out.note = '拿到的不是有限数，不显示数字';
            return out;
        }
        out.state = 'ok';
        out.value = raw;
        out.note = '读数 ' + String(raw);
        return out;
    }
    if (typeof raw === 'string') {
        const s = raw.trim();
        if (s === '') {
            out.reason = 'empty-string';
            out.note = '源在场但给的是空串，不显示数字';
            return out;
        }
        out.state = 'ok';
        out.value = s;
        out.note = s.length > NOTE_MAX ? (s.slice(0, NOTE_MAX) + '...') : s;
        return out;
    }
    if (typeof raw === 'object') {
        const keys = Object.keys(raw);
        if (keys.length === 0) {
            out.reason = 'empty-object';
            out.note = '源在场但对象为空，不显示数字';
            return out;
        }
        out.state = 'ok';
        out.value = keys.length;
        out.unit = '项';
        out.note = '有 ' + String(keys.length) + ' 项读数';
        return out;
    }
    if (typeof raw === 'boolean') {
        out.state = 'ok';
        out.value = raw ? 1 : 0;
        out.note = raw ? '开' : '关';
        return out;
    }
    out.reason = 'unreadable';
    out.note = '这个源给不出可读读数，不显示数字';
    return out;
}

/**
 * 从宿主对象（浏览器里是 window.VirtualPhone）取三源读数。
 * 传值而非取全局，是为了能在 Node 里用假宿主真跑判据。
 */
export function readWidgetSources(vp) {
    const host = isPlainObject(vp) ? vp : null;
    const take = (kind, fn) => {
        try {
            return takeWidgetRead(kind, fn());
        } catch (e) {
            return takeWidgetRead(kind, null, { error: e });
        }
    };
    return {
        memory: take('memory', () => {
            const core = host ? host.memoryCore : null;
            if (!core) return null;
            return Array.isArray(core.longTerm) ? core.longTerm : null;
        }),
        story: take('story', () => {
            const bridge = host ? host.lonshaBridge : null;
            if (!bridge) return null;
            if (typeof bridge.getHudRead === 'function') return bridge.getHudRead();
            if (typeof bridge.getSceneHudLine === 'function') return bridge.getSceneHudLine();
            return null;
        }),
        mood: take('mood', () => {
            const drives = host ? host.drives : null;
            const jiwen = host ? host.jiwen : null;
            const drivesState = (drives && drives.state) ? drives.state : null;
            const jiwenState = (jiwen && jiwen.state) ? jiwen.state : null;
            if (!drivesState && !jiwenState) return null;
            return { drives: drivesState, jiwen: jiwenState };
        })
    };
}

/** 三源总判：齐不齐、缺谁、有没有「absent 画成 0」。 */
export function widgetFace(reads) {
    const map = isPlainObject(reads) ? reads : {};
    const list = WIDGET_KINDS.map((kind) => {
        const r = map[kind];
        return (isPlainObject(r) && typeof r.state === 'string') ? r : takeWidgetRead(kind, null);
    });
    const absent = list.filter((r) => r.state === 'absent').map((r) => r.kind);
    const empty = list.filter((r) => r.state === 'empty').map((r) => r.kind);
    const zeroed = list.filter((r) => r.state === 'absent' && (r.value === 0 || r.value === '0')).map((r) => r.kind);
    const ok = (absent.length === 0) && (zeroed.length === 0);
    let note;
    if (zeroed.length > 0) note = '把没接通的源画成了 0：' + zeroed.join('、') + '（这是要抓的红）';
    else if (absent.length > 0) note = '未接通：' + absent.join('、') + '（显示「未接通」，不显示 0）';
    else if (empty.length > 0) note = '三源都接通，其中确实为空：' + empty.join('、');
    else note = '三源都接着真读数';
    return {
        kind: 'home-widget-face', ok, absent, empty, zeroed,
        total: list.length, note, reads: list, writesNothing: true
    };
}

/**
 * 渲染三张小组件卡。absent 的卡正文写「未接通」、data-widget-value 为空串，
 * 这样即使样式没加载，也不会有人在界面上看到「0」而以为真是 0。
 */
export function renderWidgetCards(reads, esc, face) {
    const escape = (typeof esc === 'function') ? esc : defaultEscape;
    const map = isPlainObject(reads) ? reads : {};
    const f = isPlainObject(face) ? face : widgetFace(map);
    const cards = WIDGET_KINDS.map((kind) => {
        const r = isPlainObject(map[kind]) ? map[kind] : takeWidgetRead(kind, null);
        const absent = (r.state === 'absent');
        let shown;
        if (absent) shown = '未接通';
        else if (r.state === 'empty') shown = '还没有';
        else shown = String(r.value) + String(r.unit ? r.unit : '');
        const detail = absent ? (r.note ? r.note : '取不到，不显示 0') : (r.note ? r.note : '');
        /* 机读属性也要转义：源给的值同样可能带尖括号。 */
        const valueAttr = (r.value === null || r.value === undefined) ? '' : escape(String(r.value));
        return '<section class="home-widget-card yzp-home-widget-card" data-widget="' + kind + '"'
            + ' data-widget-state="' + r.state + '"'
            + ' data-widget-value="' + valueAttr + '">'
            + '<div class="home-widget-title">' + escape(WIDGET_TITLES[kind] ? WIDGET_TITLES[kind] : kind) + '</div>'
            + '<div class="home-widget-shown">' + escape(shown) + '</div>'
            + '<div class="home-widget-note">' + escape(detail) + '</div>'
            + '</section>';
    }).join('');
    return '<div class="home-widget-layer yzp-home-widget-layer"'
        + ' data-widget-face="' + (f.ok ? 'ok' : 'partial') + '"'
        + ' data-widget-absent="' + f.absent.join(',') + '">'
        + cards
        + '<div class="home-widget-foot">' + escape(f.note) + '</div>'
        + '</div>';
}