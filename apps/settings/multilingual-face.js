/**
 * apps/settings/multilingual-face.js — R28-EO2 多语言运行时（切 / 回退 / 缺键 / 覆盖 / 持久化 / 导出）
 *
 * 【这一包要治的缺陷（真读过的现状）】
 *   `config/i18n.js` 与 `config/i18n-coverage.js` 早就写好了：三态语言、`t()` 缺键返回
 *   显式标记、双向键差、按 App 精确到键的覆盖审计。但**全仓没有任何一处调用它们**：
 *   grep 只命中内核自己与它自己的自检。于是「支持中英双语」这句话在运行时是空的：
 *   用户既看不到语言这一项，也改不了，更没法给某一条文案改口（覆盖），
 *   重启后也不存在任何「我选过英文」的记忆。
 *
 * 【本面真做的六件事】
 *   ① 切：`switchOf` 只收闭集里的语言；未知语言**拒收**且**不改状态**（不许静默改成默认）。
 *      解析结果一律问内核：`resolveLocaleOf` 用 `createI18n().resolveLanguage()` 回答，
 *      本面不重写「auto 怎么认宿主」这条规则（重写第二份必漂）。
 *   ② 回退：`resolveOf` 四态分明 —— exact / auto / fallback（点名从哪退到哪）/
 *      no-pack（一个包都没有时**不许**说成「0 缺键」）。
 *   ③ 缺键：`missingOf` 精确到「哪个 App 的哪个键」，并把「由覆盖补齐的」单独计数，
 *      不与「包里本来就有」混成一团。
 *   ④ 覆盖：`overrideOf` / `dropOf`。覆盖值**优先于包**，`sourceOf(key)` 回答来源
 *      （override / pack / missing 三态），所以「这句是我改的」永远可追。
 *   ⑤ 持久化：`normalizeState` 只认登记过的字段，不认识的一律**点名丢掉**（不静默），
 *      空覆盖值、非对象覆盖表、未知语言逐条进 bad；版本号不符也进 bad。
 *   ⑥ 导出：`exportOf` 确定性文本（覆盖键排序、两次导出逐字节相同）；
 *      `importOf` **只判不写**，六态（empty / bad-json / not-a-state / unsupported-schema /
 *      bad-lang / ok），App 侧不提供「一键覆盖」。
 *
 * 【六条纪律】
 *   D1 语言闭集只有一个真源：`LANGUAGES`。本面不另立数组，`LANG_IDS` 由它派生。
 *   D2 解析规则只有一个真源：`createI18n().resolveLanguage()`。本面只调用，不复制判断。
 *   D3 缺键永远可定位（App 加键），只给总数等于把定位工作丢回给用户。
 *   D4 覆盖不等于包：覆盖只影响**当前解析出来的那门语言**，不改包、不写盘（写盘在 App）。
 *   D5 三态不许塌：有 / 没有 / 判不了（无包、坏 JSON、未知语言）必须三种不同形状。
 *   D6 本面只算不写：不读 storage、不取墙钟、不碰 DOM、不联网。
 *
 * 【诚实边界】
 *   · 本面不把整机文案翻成英文：仓里绝大多数界面文字是中文硬编码，本面只让**登记过的键**
 *     （`i18n/*.json` 里的那些）真的可切、可覆盖、可导出。切语言不会让没登记的文案变英文，
 *     这一点在卡片上直说，不做「已全量国际化」的暗示。
 *   · 覆盖项不做长度与内容审查（只拒空串）：它不是安全边界，是文案边界。
 *   · 持久化只保证「读回来与写出去同形」，不保证写到盘上成功（那是 App 的回读那一侧）。
 */
import {
    LANGUAGES,
    DEFAULT_LANGUAGE,
    FALLBACK_LOCALE,
    createI18n,
    keyDiff,
    missingMarker
} from '../../config/i18n.js';

/** 状态文档版本：改了字段含义就换这个串，旧档会被判 unsupported-schema 而不是被猜着读。 */
export const I18N_STATE_SCHEMA = 'phone-i18n@1';
/** 语言闭集（由内核派生，不手抄）。 */
export const LANG_IDS = Object.freeze(Object.keys(LANGUAGES));
/** 状态文档里认识的字段；其余一律点名丢掉。 */
export const STATE_FIELDS = Object.freeze(['schema', 'lang', 'host', 'overrides']);

function hasOwn(obj, key) {
    return !!obj && Object.prototype.hasOwnProperty.call(obj, key);
}

function textOf(value) {
    if (typeof value !== 'string') return '';
    return value.trim();
}

function isPlainObject(value) {
    return !!value && typeof value === 'object' && !Array.isArray(value);
}

/** 默认状态：auto 加不覆盖。宿主给不出来就按内核的 FALLBACK_LOCALE。 */
export function freshState(host) {
    return {
        lang: DEFAULT_LANGUAGE,
        host: textOf(host) || FALLBACK_LOCALE,
        overrides: {}
    };
}

/**
 * 解析「现在到底用哪门语言」：问内核，不自己判断。
 * auto 认宿主的规则整仓只有 `config/i18n.js#createI18n` 里那一条。
 */
export function resolveLocaleOf(state) {
    const st = normalizeState(state).state;
    const probe = createI18n({ packs: {}, language: st.lang, hostLocale: st.host });
    return probe.resolveLanguage();
}

/**
 * 状态归一：把「盘上读回来的任意东西」收成一个确定形状。
 * 回来的一定是可用状态（哪怕输入是垃圾），但 ok:false 会如实说「这不是原样读到的」。
 */
export function normalizeState(raw) {
    if (!isPlainObject(raw)) {
        const state = freshState('');
        return {
            ok: false,
            state,
            bad: ['not-an-object'],
            dropped: [],
            line: '状态不是一个对象：按默认（auto、无覆盖）起，但这不是「原样读到了」'
        };
    }
    const bad = [];
    const dropped = [];
    for (const key of Object.keys(raw)) {
        if (STATE_FIELDS.indexOf(key) < 0) dropped.push(key);
    }
    if (raw.schema !== undefined && String(raw.schema) !== I18N_STATE_SCHEMA) {
        bad.push('schema:' + String(raw.schema));
    }
    let lang = DEFAULT_LANGUAGE;
    if (raw.lang !== undefined) {
        const want = textOf(raw.lang);
        if (LANGUAGES[want]) lang = want;
        else bad.push('unknown-language:' + (want || '(空)'));
    }
    const hostText = textOf(raw.host);
    const host = hostText || FALLBACK_LOCALE;
    if (raw.host !== undefined && !hostText) bad.push('host-empty');
    const overrides = {};
    let droppedOverrides = 0;
    if (raw.overrides !== undefined) {
        if (!isPlainObject(raw.overrides)) {
            bad.push('overrides-not-object');
        } else {
            for (const key of Object.keys(raw.overrides).sort()) {
                const k = textOf(key);
                const v = textOf(raw.overrides[key]);
                if (!k || !v) {
                    droppedOverrides += 1;
                    continue;
                }
                overrides[k] = v;
            }
        }
    }
    if (droppedOverrides) bad.push('overrides-dropped:' + droppedOverrides);
    const n = Object.keys(overrides).length;
    const parts = ['语言 ' + lang + '、宿主 ' + host + '、覆盖 ' + (n ? n + ' 项' : '无')];
    if (dropped.length) parts.push('丢掉了不认识的字段 ' + dropped.join('、'));
    if (bad.length) parts.push('需要处置的 ' + bad.length + ' 处');
    return {
        ok: bad.length === 0,
        state: { lang, host, overrides },
        bad,
        dropped,
        line: parts.join('；')
    };
}
/**
 * 切语言。未知语言拒收且不改状态。
 */
export function switchOf(state, lang) {
    const base = normalizeState(state);
    const st = base.state;
    const want = textOf(lang);
    if (!LANGUAGES[want]) {
        return {
            ok: false,
            changed: false,
            lang: st.lang,
            state: st,
            resolved: resolveLocaleOf(st),
            bad: ['unknown-language:' + (want || '(空)')],
            line: '语言只能是 ' + LANG_IDS.join(' / ') + '，不收「' + (want || '空') + '」'
        };
    }
    if (st.lang === want) {
        return {
            ok: true,
            changed: false,
            lang: want,
            state: st,
            resolved: resolveLocaleOf(st),
            bad: [],
            line: '已经是 ' + want + '，没有改动（解析为 ' + resolveLocaleOf(st) + '）'
        };
    }
    const next = { lang: want, host: st.host, overrides: st.overrides };
    const resolved = resolveLocaleOf(next);
    return {
        ok: true,
        changed: true,
        lang: want,
        state: next,
        resolved,
        bad: [],
        line: '已切到 ' + want + '（解析为 ' + resolved + '），覆盖项保留 ' + Object.keys(next.overrides).length + ' 项'
    };
}

/**
 * 回退判定：请求的语言包在不在，不在就往 FALLBACK_LOCALE 退一步，并点名从哪退到哪。
 * 一个包都没有 = no-pack（不是「0 缺键」）。
 */
export function resolveOf(state, packs) {
    const st = normalizeState(state).state;
    const p = isPlainObject(packs) ? packs : {};
    const locales = Object.keys(p).filter(function (k) { return isPlainObject(p[k]); });
    const wanted = resolveLocaleOf(st);
    if (!locales.length) {
        return {
            ok: false,
            mode: 'no-pack',
            wanted,
            locale: null,
            fallbackFrom: null,
            locales: [],
            line: '没有任何语言包：这不是「0 缺键」，是根本没有可用的包'
        };
    }
    if (isPlainObject(p[wanted])) {
        return {
            ok: true,
            mode: st.lang === 'auto' ? 'auto' : 'exact',
            wanted,
            locale: wanted,
            fallbackFrom: null,
            locales,
            line: (st.lang === 'auto' ? '跟随宿主，解析为 ' : '直接使用 ') + wanted
        };
    }
    if (isPlainObject(p[FALLBACK_LOCALE])) {
        return {
            ok: true,
            mode: 'fallback',
            wanted,
            locale: FALLBACK_LOCALE,
            fallbackFrom: wanted,
            locales,
            line: '没有 ' + wanted + ' 的语言包，回退到 ' + FALLBACK_LOCALE + '（回退已被点名）'
        };
    }
    return {
        ok: false,
        mode: 'no-pack',
        wanted,
        locale: null,
        fallbackFrom: wanted,
        locales,
        line: '既没有 ' + wanted + ' 也没有 ' + FALLBACK_LOCALE + ' 的包，现有 ' + locales.join(' / ')
    };
}

/** 合并包与覆盖：覆盖优先。返回新对象，不改入参。 */
export function mergedPackOf(locale, pack, overrides) {
    const out = {};
    if (isPlainObject(pack)) {
        for (const key of Object.keys(pack)) out[key] = pack[key];
    }
    if (isPlainObject(overrides)) {
        for (const key of Object.keys(overrides)) out[key] = overrides[key];
    }
    return out;
}

/**
 * 造一个可用的取词器（真正的运行时口）。缺键仍然走内核的标记形，不返回空串。
 * sourceOf(key) 回答这句从哪来：override / pack / missing。
 */
export function runtimeOf(state, packs) {
    const st = normalizeState(state).state;
    const r = resolveOf(st, packs);
    if (!r.ok) {
        return {
            ok: false,
            state: r.mode,
            mode: r.mode,
            locale: null,
            wanted: r.wanted,
            fallbackFrom: r.fallbackFrom,
            t: function (key) { return missingMarker(key); },
            sourceOf: function () { return 'no-pack'; },
            line: r.line
        };
    }
    const pack = packs[r.locale];
    const merged = mergedPackOf(r.locale, pack, st.overrides);
    const single = {};
    single[r.locale] = merged;
    const rt = createI18n({ packs: single, language: r.locale, hostLocale: st.host });
    function sourceOf(key) {
        const k = String(key);
        if (hasOwn(st.overrides, k)) return 'override';
        if (hasOwn(pack, k)) return 'pack';
        return 'missing';
    }
    return {
        ok: true,
        state: 'ok',
        mode: r.mode,
        locale: r.locale,
        wanted: r.wanted,
        fallbackFrom: r.fallbackFrom,
        t: rt.t,
        sourceOf,
        line: r.line
    };
}
/** 一条覆盖记录：值、包里原文、是否多余（与原文相同）、是否补的是缺键。 */
export function overrideRowsOf(state, packs) {
    const st = normalizeState(state).state;
    const locale = resolveLocaleOf(st);
    const pack = isPlainObject(packs) && isPlainObject(packs[locale]) ? packs[locale] : {};
    return Object.keys(st.overrides).sort().map(function (key) {
        const value = st.overrides[key];
        const packValue = hasOwn(pack, key) ? String(pack[key]) : null;
        return {
            key,
            value,
            packValue,
            redundant: packValue !== null && packValue === value,
            replacesMissing: packValue === null
        };
    });
}

/** 设一条覆盖。空值拒收（清覆盖要走 dropOf，两件事不许混成一个口）。 */
export function overrideOf(state, key, text) {
    const base = normalizeState(state);
    const st = base.state;
    const k = textOf(key);
    const v = textOf(text);
    if (!k) {
        return { ok: false, state: st, key: '', before: null, changed: false, bad: ['empty-key'], line: '键是空的：不知道要改哪一条' };
    }
    if (!v) {
        return {
            ok: false,
            state: st,
            key: k,
            before: null,
            changed: false,
            bad: ['empty-text'],
            line: '值是空的：要清掉覆盖请用「撤掉」，不要存一个空串（空串会让界面静默少一行）'
        };
    }
    const overrides = {};
    for (const old of Object.keys(st.overrides)) overrides[old] = st.overrides[old];
    const before = hasOwn(overrides, k) ? overrides[k] : null;
    overrides[k] = v;
    const next = { lang: st.lang, host: st.host, overrides };
    const locale = resolveLocaleOf(next);
    let line;
    if (before === null) line = '已为 ' + k + ' 加上覆盖（' + locale + '）';
    else if (before === v) line = k + ' 的覆盖没有变（仍是原来的值）';
    else line = '已改 ' + k + ' 的覆盖：' + before + ' 改为 ' + v;
    return { ok: true, state: next, key: k, value: v, before, changed: before !== v, locale, bad: [], line };
}

/** 撤掉一条覆盖：撤不掉（本来就没有）要如实说，不许当成功。 */
export function dropOf(state, key) {
    const st = normalizeState(state).state;
    const k = textOf(key);
    if (!k || !hasOwn(st.overrides, k)) {
        return { ok: false, state: st, key: k, removed: null, bad: ['not-overridden'], line: '「' + (k || '空') + '」没有覆盖项，撤不了' };
    }
    const overrides = {};
    for (const old of Object.keys(st.overrides)) {
        if (old !== k) overrides[old] = st.overrides[old];
    }
    const next = { lang: st.lang, host: st.host, overrides };
    return { ok: true, state: next, key: k, removed: st.overrides[k], bad: [], line: '已撤掉 ' + k + ' 的覆盖，回到包里的原文' };
}

/** 键拆两段：app.某App.后缀 走 App 定位；其余按第一个点分「域.名」。 */
export function keyPartsOf(key) {
    const k = String(key == null ? '' : key);
    const m = /^app\.(.+)\.([A-Za-z0-9_-]+)$/.exec(k);
    if (m) return { scope: 'app', appId: m[1], suffix: m[2] };
    const idx = k.indexOf('.');
    if (idx > 0) return { scope: 'core', appId: k.slice(0, idx), suffix: k.slice(idx + 1) };
    return { scope: 'core', appId: '(全局)', suffix: k };
}

/**
 * 缺键面：精确到 App 加键；由覆盖补齐的单独计数；两包对等性用内核 keyDiff 判。
 */
export function missingOf(state, packs, expected) {
    const st = normalizeState(state).state;
    const r = resolveOf(st, packs);
    if (!r.ok) {
        return {
            ok: false,
            state: 'no-pack',
            locale: null,
            rows: [],
            count: 0,
            byApp: {},
            filledByOverride: 0,
            parity: null,
            derived: false,
            line: r.line
        };
    }
    const pack = isPlainObject(packs[r.locale]) ? packs[r.locale] : {};
    const derived = !Array.isArray(expected);
    let list;
    if (derived) {
        const union = {};
        for (const locale of r.locales) {
            const one = isPlainObject(packs[locale]) ? packs[locale] : {};
            for (const key of Object.keys(one)) union[key] = true;
        }
        list = Object.keys(union).sort();
    } else {
        list = expected.map(String);
    }
    const rows = [];
    const byApp = {};
    let filledByOverride = 0;
    for (const key of list) {
        if (hasOwn(st.overrides, key)) {
            if (!hasOwn(pack, key)) filledByOverride += 1;
            continue;
        }
        if (hasOwn(pack, key)) continue;
        const parts = keyPartsOf(key);
        rows.push({ locale: r.locale, key, scope: parts.scope, appId: parts.appId, suffix: parts.suffix });
        byApp[parts.appId] = (byApp[parts.appId] || 0) + 1;
    }
    let parity = null;
    const pair = r.locales.slice(0, 2);
    if (pair.length === 2) {
        const d = keyDiff(packs[pair[0]] || {}, packs[pair[1]] || {});
        parity = { a: pair[0], b: pair[1], missingInA: d.missingInA, missingInB: d.missingInB, same: d.same };
    }
    const head = rows.slice(0, 3).map(function (row) { return row.appId + '.' + row.suffix; }).join('、');
    const more = rows.length > 3 ? ' 等 ' + rows.length + ' 处' : '';
    const parts = [];
    parts.push('缺 ' + rows.length + ' 键（' + r.locale + (derived ? '、期望键由包并集派生' : '') + '）');
    if (filledByOverride) parts.push('另有 ' + filledByOverride + ' 键由覆盖补齐');
    if (head) parts.push('首几处 ' + head + more);
    if (parity && !parity.same) parts.push('两包键集合不等');
    return {
        ok: true,
        state: 'ok',
        locale: r.locale,
        rows,
        count: rows.length,
        byApp,
        filledByOverride,
        parity,
        derived,
        line: parts.join('；')
    };
}
/** 导出：确定性文本（覆盖键排序），只含语言设置，不含任何聊天内容。 */
export function exportOf(state) {
    const st = normalizeState(state).state;
    const overrides = {};
    for (const key of Object.keys(st.overrides).sort()) overrides[key] = st.overrides[key];
    const doc = { schema: I18N_STATE_SCHEMA, lang: st.lang, host: st.host, overrides };
    const text = JSON.stringify(doc, null, 2) + '\n';
    const n = Object.keys(overrides).length;
    return {
        ok: true,
        text,
        doc,
        lang: st.lang,
        host: st.host,
        overrideCount: n,
        bytes: text.length,
        line: '导出一份语言设置：语言 ' + st.lang + '、覆盖 ' + (n ? n + ' 项' : '无') + '（这份文件不含聊天内容）'
    };
}

/**
 * 导入**只判不写**：六态闭集。
 * App 侧不提供「一键覆盖」，因为「贴回来一份设置」与「我现在真的要换成它」是两件事。
 */
export function importOf(text) {
    const raw = typeof text === 'string' ? text : '';
    if (!raw.trim()) {
        return { ok: false, state: 'empty', value: null, bad: [], line: '粘贴框是空的：没有可判定的内容' };
    }
    let parsed;
    try {
        parsed = JSON.parse(raw);
    } catch (e) {
        return {
            ok: false,
            state: 'bad-json',
            value: null,
            bad: ['parse'],
            line: '不是合法 JSON：' + String(e && e.message ? e.message : e)
        };
    }
    if (!isPlainObject(parsed) || parsed.schema === undefined) {
        return { ok: false, state: 'not-a-state', value: null, bad: ['not-a-state'], line: '这段 JSON 不是语言设置（没有版本标记）' };
    }
    if (String(parsed.schema) !== I18N_STATE_SCHEMA) {
        return {
            ok: false,
            state: 'unsupported-schema',
            value: null,
            bad: ['schema:' + String(parsed.schema)],
            line: '版本不认识：' + String(parsed.schema) + '，本机只认 ' + I18N_STATE_SCHEMA
        };
    }
    const norm = normalizeState(parsed);
    const langBad = norm.bad.filter(function (b) { return b.indexOf('unknown-language:') === 0; });
    if (langBad.length) {
        return {
            ok: false,
            state: 'bad-lang',
            value: null,
            bad: norm.bad,
            line: '里面的语言不在闭集里（' + langBad[0].slice('unknown-language:'.length) + '）：不猜，也不改成默认'
        };
    }
    const n = Object.keys(norm.state.overrides).length;
    return {
        ok: true,
        state: 'ok',
        value: norm.state,
        bad: norm.bad,
        dropped: norm.dropped,
        line: '这份设置可用：语言 ' + norm.state.lang + '、覆盖 ' + (n ? n + ' 项' : '无')
            + (norm.bad.length ? '（有 ' + norm.bad.length + ' 处已按规则收敛）' : '')
    };
}

/** 一行现况，给卡片抬头用。 */
export function stateLineOf(state) {
    const st = normalizeState(state).state;
    const n = Object.keys(st.overrides).length;
    const lang = st.lang === 'auto' ? 'auto（跟随宿主 ' + st.host + '）' : st.lang;
    return '当前语言 ' + lang + '；覆盖 ' + (n ? n + ' 项' : '无');
}

/** 十三组自检：只验本面自己的纪律（不联网、不读盘、不碰 DOM）。 */
export function multilingualSelfCheck() {
    const bad = [];
    const zh = {
        'common.ok': '好',
        'app.wechat.name': '微信',
        'app.wechat.empty': '还没有对话'
    };
    const en = {
        'common.ok': 'OK',
        'app.wechat.name': 'WeChat',
        'app.wechat.empty': 'No conversations yet'
    };
    const packs = { 'zh-CN': zh, 'en-US': en };

    /* 1 垃圾输入也要给出可用状态，但必须承认「不是原样读到的」 */
    const garbage = normalizeState(null);
    if (garbage.ok !== false || garbage.bad.indexOf('not-an-object') < 0) bad.push('1 垃圾输入应判 ok:false 并点名 not-an-object');
    if (garbage.state.lang !== DEFAULT_LANGUAGE) bad.push('1 垃圾输入的兑底语言应为默认');

    /* 2 未知语言：拒收且不改状态 */
    const sw = switchOf(freshState('zh-CN'), 'xx');
    if (sw.ok || sw.state.lang !== DEFAULT_LANGUAGE) bad.push('2 未知语言必须拒收且不改状态');

    /* 3 同语言切换：不算改动 */
    const same = switchOf({ lang: 'en-US', host: 'zh-CN', overrides: {} }, 'en-US');
    if (!same.ok || same.changed) bad.push('3 切成同一个语言应 ok 且 changed:false');

    /* 4 解析规则来自内核：auto 加 en-GB 必须落 en-US */
    if (resolveLocaleOf({ lang: 'auto', host: 'en-GB', overrides: {} }) !== 'en-US') bad.push('4 auto 应跟随宿主（en-GB 到 en-US）');
    if (resolveLocaleOf({ lang: 'auto', host: 'ja-JP', overrides: {} }) !== FALLBACK_LOCALE) bad.push('4 非英语宿主应回落 zh-CN');

    /* 5 回退：请求的包不在，退到 zh-CN 并点名 */
    const fb = resolveOf({ lang: 'en-US', host: 'zh-CN', overrides: {} }, { 'zh-CN': zh });
    if (!fb.ok || fb.mode !== 'fallback' || fb.locale !== FALLBACK_LOCALE || fb.fallbackFrom !== 'en-US') {
        bad.push('5 缺包应回退 zh-CN 并点名 fallbackFrom');
    }

    /* 6 无包不是「0 缺键」 */
    const none = resolveOf(freshState('zh-CN'), {});
    if (none.ok || none.mode !== 'no-pack' || none.line.indexOf('没有任何语言包') < 0) bad.push('6 没有语言包时应判 no-pack 且文案说清');

    /* 7 缺键精确到 App 加键；由覆盖补齐的单独计数 */
    const miss = missingOf(freshState('zh-CN'), packs, ['common.ok', 'app.wechat.name', 'app.wechat.empty', 'app.wechat.nothere']);
    if (miss.count !== 1 || miss.rows[0].appId !== 'wechat' || miss.rows[0].suffix !== 'nothere') bad.push('7 缺键应精确到 App 加键');
    const filled = missingOf({ lang: 'zh-CN', host: 'zh-CN', overrides: { 'app.wechat.nothere': '补上的' } }, packs, ['app.wechat.nothere']);
    if (filled.count !== 0 || filled.filledByOverride !== 1) bad.push('7 覆盖补齐的键应单独计数');

    /* 8 覆盖优先于包，且来源可追 */
    const ov = overrideOf(freshState('zh-CN'), 'app.wechat.empty', '一条都没有');
    if (!ov.ok) bad.push('8 设覆盖应成功');
    const rt = runtimeOf(ov.state, packs);
    if (rt.t('app.wechat.empty') !== '一条都没有') bad.push('8 覆盖值应优先于包');
    if (rt.sourceOf('app.wechat.empty') !== 'override') bad.push('8 sourceOf 应报 override');
    if (rt.sourceOf('common.ok') !== 'pack') bad.push('8 sourceOf 应报 pack');
    if (rt.sourceOf('nope.key') !== 'missing') bad.push('8 sourceOf 应报 missing');

    /* 9 撤掉覆盖回到包里原文；撤不掉的要如实说 */
    const back = dropOf(ov.state, 'app.wechat.empty');
    if (!back.ok || runtimeOf(back.state, packs).t('app.wechat.empty') !== '还没有对话') bad.push('9 撤覆盖应回到包里原文');
    if (dropOf(freshState('zh-CN'), 'nope.key').ok) bad.push('9 撤不存在的覆盖应判失败');

    /* 10 空值不许当覆盖（清覆盖走 dropOf） */
    if (overrideOf(freshState('zh-CN'), 'app.wechat.name', '').ok) bad.push('10 空覆盖值应拒收');

    /* 11 导出确定加往返同形 */
    const a = exportOf(ov.state);
    const b = exportOf(ov.state);
    if (a.text !== b.text) bad.push('11 两次导出必须逐字节相同');
    if (a.text.indexOf(I18N_STATE_SCHEMA) < 0) bad.push('11 导出必须带版本标记');
    const round = importOf(a.text);
    if (!round.ok || JSON.stringify(round.value) !== JSON.stringify(normalizeState(ov.state).state)) bad.push('11 导出再导入应回到同形状态');

    /* 12 导入六态 */
    if (importOf('').state !== 'empty') bad.push('12 空串应判 empty');
    if (importOf('{oops').state !== 'bad-json') bad.push('12 坏 JSON 应判 bad-json');
    if (importOf('{"a":1}').state !== 'not-a-state') bad.push('12 没有版本标记应判 not-a-state');
    if (importOf('{"schema":"phone-i18n@9","lang":"en-US"}').state !== 'unsupported-schema') bad.push('12 版本不认识应判 unsupported-schema');
    if (importOf('{"schema":"' + I18N_STATE_SCHEMA + '","lang":"xx"}').state !== 'bad-lang') bad.push('12 语言不在闭集应判 bad-lang');
    if (importOf('{"schema":"' + I18N_STATE_SCHEMA + '","lang":"en-US","overrides":{}}').state !== 'ok') bad.push('12 正常设置应判 ok');

    /* 13 归一不许静默：未知字段点名丢掉，空覆盖值点名丢掉 */
    const dirty = normalizeState({ schema: I18N_STATE_SCHEMA, lang: 'zh-CN', host: 'zh-CN', overrides: { 'a.b': '  ' }, weird: 1 });
    if (dirty.dropped.indexOf('weird') < 0) bad.push('13 未知字段应点名丢掉');
    if (dirty.bad.indexOf('overrides-dropped:1') < 0) bad.push('13 空覆盖值应被记录');

    return {
        ok: bad.length === 0,
        bad,
        sample: 'langs=' + LANG_IDS.length + ' miss=' + miss.count + ' overrides=' + Object.keys(ov.state.overrides).length + ' bytes=' + a.bytes
    };
}

export default {
    I18N_STATE_SCHEMA,
    LANG_IDS,
    STATE_FIELDS,
    freshState,
    resolveLocaleOf,
    normalizeState,
    switchOf,
    resolveOf,
    mergedPackOf,
    runtimeOf,
    overrideRowsOf,
    overrideOf,
    dropOf,
    keyPartsOf,
    missingOf,
    exportOf,
    importOf,
    stateLineOf,
    multilingualSelfCheck
};
