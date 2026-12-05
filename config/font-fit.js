/* ========================================================
 *  font-fit.js — 字号缩放 × 视口 → 桌面列数（P3-9）
 * --------------------------------------------------------
 *  【为什么有这一层】
 *  修前实测：全局字号缩放（phone/font-scale.js，70%~130%）与布局断点是**两条互不相识的线**：
 *    · `narrowPlan({ width, level })` 只看视口宽与无障碍档，完全不看字号 ——
 *      玩家把字号拉到 130%，桌面仍按 4 列摆，图标名被挤成两行、压到下一格；
 *    · 字号归一（parseFloat + 夹到 70~130）写在 phone/font-scale.js 里，
 *      任何「想按字号判布局」的模块都只能再抄一份夹取 —— 两份口径迟早漂移；
 *    · 于是「小屏」与「大字」各自都能成立，**同时成立时**没人回答。
 *
 *  【这一层的口径（P3-9 验收）】
 *   1. 归一只有一份：`normalizeFontPercent`（70~130，非数归 100）。
 *      phone/font-scale.js 改为复用它，不再自带夹取。
 *   2. 大字档（≥115%，沿用 config/access-layers.js 的 AX_FONT_LARGE_AT）在基础列数上**少一列**，
 *      下限 2 列 —— 列数就是写进 `--rp-page-cols` 的那个数（phone/design/rp-desktop-v2.css
 *      用 `repeat(var(--rp-page-cols, 4), ...)`），所以容量与摆位天然同口径。
 *   3. 视口/字号读不出时如实说「读不出 ⇒ 不猜」，不回落成某一档。
 *
 *  【诚实边界】
 *   · 不碰 DOM、不读存储、不写东西；宽度/高度/字号/档位全部由调用方注入；
 *   · 「少一列」是**布局策略**，不是尺寸推导：本模块不假装知道某个字号的真实像素行高。
 * ======================================================== */
import { numOrNull } from './num-gate.js';
import { narrowPlan, fontBandOf, AX_FONT_BANDS, AX_FONT_LARGE_AT } from './access-layers.js';
import { layoutFace, FACE_STATES } from './layout-breaks.js';

/** 字号缩放的合法区间（**唯一真源**：phone/font-scale.js 显式 import 这三个常量）。 */
export const FONT_FIT_MIN = 70;
export const FONT_FIT_MAX = 130;
export const FONT_FIT_DEFAULT = 100;

/** 列数下限：再大的字号也不把桌面挤成一列（一列桌面等于换了个产品）。 */
export const FONT_FIT_MIN_COLUMNS = 2;

/**
 * 归一字体百分比。非数/空 ⇒ 100（默认档）并标 known=false，不冒充「用户设过 100%」。
 * @param {*} raw
 * @returns {{percent:number, known:boolean, clamped:boolean, requested:number|null}}
 */
export function normalizeFontPercent(raw) {
    const n = numOrNull(raw);
    if (n === null) {
        return { percent: FONT_FIT_DEFAULT, known: false, clamped: false, requested: null };
    }
    const requested = Math.round(n);
    const percent = Math.max(FONT_FIT_MIN, Math.min(FONT_FIT_MAX, requested));
    return { percent, known: true, clamped: percent !== requested, requested };
}

/**
 * 字号 × 视口 → 桌面列数（同时回答「小屏」与「大字」）。
 * @param {{width?:*, height?:*, percent?:*, level?:string}} input
 */
export function fontFitPlan(input) {
    const i = (input && typeof input === 'object') ? input : {};
    const width = numOrNull(i.width);
    const height = numOrNull(i.height);
    const font = normalizeFontPercent(i.percent);
    const base = narrowPlan({ width: width === null ? NaN : width, level: i.level });
    const band = fontBandOf(font.percent);
    const large = band.band === AX_FONT_BANDS.large;
    const columns = large ? Math.max(FONT_FIT_MIN_COLUMNS, base.cols - 1) : base.cols;
    const layout = layoutFace({ width: width, height: height });
    const measured = layout.state === FACE_STATES.measured;

    const parts = [];
    parts.push('字号 ' + String(font.percent) + '%'
        + (font.clamped
            ? ('（请求 ' + String(font.requested) + '%，已夹到 ' + String(FONT_FIT_MIN) + '~' + String(FONT_FIT_MAX) + '% 区间）')
            : '')
        + (font.known ? '' : '（读不出 ⇒ 按默认档）'));
    parts.push(large ? ('大字号档（≥' + String(AX_FONT_LARGE_AT) + '%）') : '标准字号档');
    parts.push('桌面 ' + String(columns) + ' 列'
        + (columns !== base.cols ? '（大字号少一列，标签才不被挤断）' : ''));
    if (!measured) parts.push('视口量不出 ⇒ ' + String(layout.reason || '不猜档位'));

    return {
        kind: 'font-fit',
        ok: true,
        absent: false,
        percent: font.percent,
        requested: font.requested,
        fontKnown: font.known,
        clamped: font.clamped,
        band: band.band,
        large,
        tier: measured ? layout.tier : null,
        tierState: layout.state,
        orientation: measured ? layout.orientation : null,
        narrowViewport: base.narrow === true,
        baseColumns: base.cols,
        columns,
        reducedByFont: columns !== base.cols,
        note: parts.join(' / '),
        writesNothing: true
    };
}