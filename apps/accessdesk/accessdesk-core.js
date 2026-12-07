/* ========================================================
 * accessdesk-core.js — [v4.217.0] 无障碍操作台 · 视图模型内核（纯函数）
 * --------------------------------------------------------
 * 为什么搬出来：与 caphealth 同一个理由 —— `_vm()` 是纯计算，
 * 长在类上就只能靠「起假 shell 读 innerHTML」验，字段错位抓不住。
 * 本件把三件事抽成可深比较的纯函数：
 *   ① 预览档归一（认不出的档位一律回到「跟随设置」，不得默默记住一个脏值）；
 *   ② 预览计划合成（narrow / reason / level 三格只在一处合成，
 *      修前视图从 narrow 与 narrowReason 两个字段各还原一次口径）；
 *   ③ 三句提示（入口不在位 / 预览中 / 动作结果）。
 *
 * 边界：零时间、零随机、零宿主。宿主读数全部作为参数进来。
 * ======================================================== */
'use strict';

import { AX_LEVEL_LIST, AX_THEMES, markOf, overlapGuardOf } from '../../config/access-layers.js';
/* [R27-O9] 「有没有数」由纯面先判：counts 缺席不许兜成四格 0、'unknown' 不许原样上屏、
 *   自检问题要露出「另有几项」、动作留痕也要有读数。核心只转交，自己不另判。 */
import { countsOf, focusRingOf, problemsOf, journalOf } from './audit-face.js';

export const AXD_NO_ENTRY = '无障碍操作台入口不在位（咽喉未就绪）';
export const AXD_NOTE_PENDING = '读数还没取到（咽喉那一轮尚未跑）';
export const AXD_MOTION_UNREADABLE = '（读不出）';

/** 预览档归一：只认内核那份档位表，认不出就回到空串（= 跟随设置）。 */
export function normalizePreviewLevel(v) {
    const s = String(v === null || v === undefined ? '' : v);
    return AX_LEVEL_LIST.indexOf(s) >= 0 ? s : '';
}

/** 提示行：预览态（这是**视图态**，绝不落盘）。 */
export function flashOfPreview(previewLevel) {
    return { flash: '预览档：' + (previewLevel || '（跟随设置）'), flashBad: false, kind: 'preview' };
}

/** 提示行：动作入口不在位。 */
export function flashOfNoEntry() {
    return { flash: AXD_NO_ENTRY, flashBad: true };
}

/** 提示行：动作结果（咽喉说了什么就显示什么；ok 决定是不是红字）。 */
export function flashOfAction(r) {
    return { flash: String((r && r.note) || ''), flashBad: !(r && r.ok === true) };
}

/** 预览计划合成：预览只改「这一屏怎么排」，不改落盘的档位。
 *  入参 base 是咽喉给的 plan（narrow / reason），previewLevel 是纯视图态。 */
export function planWithPreview(base, previewLevel) {
    const b = (base && typeof base === 'object') ? base : { narrow: false, reason: '读数还没取到' };
    if (!previewLevel) return b;
    return { narrow: b.narrow === true, reason: b.reason || '', level: previewLevel };
}

/** 视图模型：唯一的「宿主读数 → 界面字段」映射。 */
export function buildAccessdeskVm(input) {
    const src = (input && typeof input === 'object') ? input : {};
    const host = (src.host && typeof src.host === 'object') ? src.host : null;
    const previewLevel = normalizePreviewLevel(src.previewLevel);
    const base = (host && host.plan) ? host.plan : { narrow: false, reason: '读数还没取到' };
    const previewPlan = planWithPreview(base, previewLevel);
    const guard = overlapGuardOf(previewPlan, host ? host.fontPercent : null);
    const mark = markOf(host && host.levelState, host && host.levelText);
    return {
        levels: AX_LEVEL_LIST,
        /* level = 这一屏**正在按哪一档排**；levelSaved = 真正落盘的那一档。
         * 两格分开摆，是因为预览态下它们本来就不该相同 —— 合成一格会让用户以为改已保存。 */
        level: previewLevel || (host && host.level) || 'standard',
        levelSaved: (host && host.level) || 'standard',
        previewing: !!previewLevel,
        themes: AX_THEMES,
        theme: (host && host.theme) || 'auto',
        themeSource: (host && host.themeSource) || 'default',
        compact: !!(host && host.compact),
        motionLevel: (host && host.motionLevel) || AXD_MOTION_UNREADABLE,
        fontPercent: host ? host.fontPercent : null,
        fontBand: guard.band,
        plan: previewPlan,
        narrow: previewPlan.narrow === true,
        narrowReason: previewPlan.reason || '',
        guard: guard,
        counts: (host && host.counts) || { ok: 0, fail: 0, unknown: 0, empty: 0 },
        /* 上面那一格保持原样（既有判据钉着「没量过 = unknown」），
         * 下面这四格是「给人看」的那份：先把「有没有数」答清楚，再谈数字。 */
        hostPresent: !!host,
        countsOut: countsOf(host, (host && host.counts) || null),
        focusRingOut: focusRingOf(host ? host.focusRing : ''),
        problems: problemsOf(src.selfCheck, 3),
        journal: journalOf(src.journal, 5, src.journalDropped),
        focusRing: (host && host.focusRing) || 'unknown',
        /* ★ host 为 null 时 `(host && host.namesMissing) !== undefined` 恒为 true，
         *   随后真去读 host.namesMissing 就抛 TypeError —— 咽喉那一轮还没跑（host=null）
         *   时整屏直接崩，而不是显示「读数还没取到」。故先判 host 再判键在场。
         *   判据 accessdesk-B6/B8 钉的就是这一格。 */
        namesMissing: (host && host.namesMissing !== undefined) ? host.namesMissing : null,
        selfCheck: src.selfCheck || null,
        stateMark: mark,
        flash: String(src.flash || ''),
        flashBad: !!src.flashBad,
        note: (host && host.note) || AXD_NOTE_PENDING,
        token: host ? host.token : undefined
    };
}