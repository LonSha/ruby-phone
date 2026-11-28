/* ========================================================
 * caphealth-core.js — [v4.217.0] 宿主与能力健康 · 视图模型内核（纯函数）
 * --------------------------------------------------------
 * 为什么把这段从 app 里搬出来：
 *   修前「读数 → 界面模型」这段映射写在 CaphealthApp._vm() 里。它是**纯计算**
 *   （只读参数、不碰 DOM、不写存储），却因为长在类上而只能靠「起一个假 shell
 *   再读 innerHTML」来验证。于是出现过一个真实缺陷并留了很久：
 *     _vm() 读 `host.hostVersionLine`，而咽喉写的是 `hostVersionText`
 *     ⇒ 宿主版本明明取到了，界面永远显示「宿主版本还没取到」。
 *     不报错、不抛异常、只是读数错 —— 这类缺陷只有把映射抽成纯函数、逐字段断言，
 *     才会在第一次就被抓住。
 *
 * 边界：
 *   本件零时间、零随机、零宿主符号。所有输入都是参数；所有输出都是可深比较的对象。
 * ======================================================== */
'use strict';

import { CAPABILITY_IDS, capSummaryLine } from '../../config/capability-health.js';

export const CAPH_HOST_MISSING_WHY = '能力面取数口不在位（咽喉未就绪）';
export const CAPH_HOST_VERSION_PENDING = '宿主版本还没取到';
export const CAPH_NOTICE_PENDING = '跨仓读数还没取到';
export const CAPH_ACT_NO_ENTRY = '能力体检入口不在位（咽喉未就绪）';

/** 提示行：动作入口不在位。 */
export function flashOfNoEntry() {
    return { flash: CAPH_ACT_NO_ENTRY, flashBad: true };
}

/** 提示行：动作失败（带咽喉给的原因）。 */
export function flashOfFailure(note) {
    const tail = String(note || '动作没有成功');
    return { flash: tail, flashBad: true };
}

/** 提示行：动作成功后的复制结果。两种文案必须分开 ——
 *  「已复制」与「剪贴板不可用，请手动复制」是两种处境，合并成一句就等于没提示。 */
export function flashOfCopied(copied, note) {
    const tail = String(note || '');
    if (copied) return { flash: '诊断报告已复制（' + tail + '）', flashBad: false };
    return { flash: '剪贴板不可用：报告已显示在下方，可手动选中复制（' + tail + '）', flashBad: false };
}

/** 视图模型：**唯一**的「宿主读数 → 界面字段」映射。
 *  逐字段都有来源，且字段名与咽喉缓存逐字对齐（见文件头的错位事故）。 */
export function buildCaphealthVm(input) {
    const src = (input && typeof input === 'object') ? input : {};
    const host = (src.host && typeof src.host === 'object') ? src.host : null;
    const selfCheck = src.selfCheck || null;
    const summary = (host && host.summary) ? host.summary : null;
    const notice = (host && host.notice) ? host.notice : null;
    return {
        ids: CAPABILITY_IDS,
        summary: summary,
        summaryLine: summary ? summary.line : capSummaryLine(null, 0),
        rows: summary ? summary.rows.slice() : [],
        faceReadable: !!(host && host.readable),
        faceWhy: host ? String(host.why || '') : CAPH_HOST_MISSING_WHY,
        hostVersion: host ? String(host.hostVersion || '') : '',
        /* ★ 这里是那次错位的落点：只有 hostVersionText 一个来源，没有再兜一次别的键名。 */
        hostVersionLine: (host && host.hostVersionText) ? String(host.hostVersionText) : CAPH_HOST_VERSION_PENDING,
        notice: notice,
        noticeLine: notice ? notice.line : CAPH_NOTICE_PENDING,
        report: String(src.report || ''),
        selfCheck: selfCheck,
        zeroWrite: (host && host.writes === 0) ? true : false,
        flash: String(src.flash || ''),
        flashBad: !!src.flashBad,
        /* 令牌：动作口要拿它去核对「你看的这屏」与「我判的这屏」是同一份。 */
        token: host ? host.token : undefined
    };
}

/** 跨仓联动的三段解释：读不出 / 偏低 / 都正常。
 *  值域是**三种**而不是两种 —— 「读不出」与「版本偏低」处置相反，不能合流。 */
export function noticeExplainOf(notice) {
    if (!notice) return { kind: 'missing', lines: [] };
    const missing = Array.isArray(notice.missing) ? notice.missing.slice() : [];
    const outdated = Array.isArray(notice.outdated) ? notice.outdated.slice() : [];
    if (notice.stale && missing.length === 0 && outdated.length === 0) return { kind: 'stale', lines: [] };
    if (missing.length === 0 && outdated.length === 0) return { kind: 'ok', lines: [] };
    const lines = [];
    if (missing.length) lines.push('读不出的上游：' + missing.join('、'));
    if (outdated.length) lines.push('版本偏低的上游：' + outdated.join('、'));
    return { kind: 'degraded', lines };
}