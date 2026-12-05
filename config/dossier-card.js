/* ========================================================
 * config/dossier-card.js — [P4-3] 角色档案卡（纯判据）
 * --------------------------------------------------------
 * 【这一刀治的是什么（有真实现场）】
 *   角色 App 的「档案」块早就有「详情」按钮，`data-detail` 也带了角色名，
 *   但**全文件没有任何一处绑它**（grep `cs-arch-detail` 只有生成按钮那一行）：
 *   点下去毫无反应。而 `CharacterDossierManager.getDossier` 明明已能给出
 *   完整记录（身份 / 关系与态度 / 近期互动 / 性格偏移 / 经历简述 / 更新时间）——
 *   数据在，卡不在。
 *
 * 【本模块的三条纪律】
 *   ① **不补内容**：记录里没有的字段标 `missing`，由视图说「未登记」。
 *      补一句「暂无」看着无害，但它把「没人填」与「填了暂无」压成同形。
 *   ② 性格偏移按**三行原义**拆开（行为 = 含义｜不要理解为 X）：
 *      `statement` 是拼给人看的一句话，但「不要理解为什么」恰恰是最容易被
 *      二次转述丢掉的那半句，故单独成行。
 *   ③ 时间只报 UTC 日期（`updatedAt` 是毫秒戳）。本模块**不读时钟**：
 *      「多久以前」由调用方按需算，这里不做相对时间（那会依赖系统时区，
 *      同一份档案在东八区与 UTC 会显示两种时间段）。
 *
 * 【形态】纯函数、零依赖、不读 DOM、不写盘、不读时钟。
 * ======================================================== */

'use strict';

/**
 * 档案卡的固定字段（顺序即展示顺序）。
 *
 * 身份 / 关系与态度 / 近期互动 / 经历简述 —— 四格都来自 `upsertDossier` 的入参，
 * 与 `CharacterDossierManager` 的字段名一一对应（**不在这里改名字**：改一层
 * 就多一处映射，映射漏一个字段就是「档案少一格」且不报错）。
 */
export const DOSSIER_CARD_FIELDS = Object.freeze([
    Object.freeze({ key: 'identity', label: '身份' }),
    Object.freeze({ key: 'formattedAttitudeText', label: '关系与态度' }),
    Object.freeze({ key: 'recentInteractions', label: '近期互动' }),
    Object.freeze({ key: 'experienceBrief', label: '经历简述' })
]);

/** 性格偏移的三行原义（statement 只是把它们拼成一句，三行本身不能丢）。 */
export const DOSSIER_SHIFT_FIELDS = Object.freeze([
    Object.freeze({ key: 'behavior', label: '行为' }),
    Object.freeze({ key: 'meaning', label: '含义' }),
    Object.freeze({ key: 'avoidReadingAs', label: '不要理解为' })
]);

function isObj(v) {
    return !!v && typeof v === 'object' && !Array.isArray(v);
}

function str(v) {
    return (typeof v === 'string') ? v.trim() : '';
}

/**
 * 毫秒戳 → `YYYY-MM-DD`（UTC）。非数/非正 → 空串（不编一个日期）。
 * 刻意不用本地时区：同一份档案在两台设备上不该显示两个日期。
 */
function utcDate(ms) {
    if (typeof ms !== 'number' || !Number.isFinite(ms) || ms <= 0) return '';
    const d = new Date(ms);
    if (Number.isNaN(d.getTime())) return '';
    return d.toISOString().slice(0, 10);
}

/**
 * 角色档案卡投影。
 *
 * @param {object|null} record `CharacterDossierManager.getDossier()` 的返回
 * @returns {{
 *   ok:boolean, name:string, fields:Array<{key:string,label:string,value:string,missing:boolean}>,
 *   shift:null|{behavior:string,meaning:string,avoidReadingAs:string,statement:string,complete:boolean},
 *   updatedDay:string, note:string
 * }}
 */
export function dossierCard(record) {
    const empty = {
        ok: false, name: '', fields: [], shift: null,
        updatedDay: '', note: '没有这份档案'
    };
    if (!isObj(record)) return empty;
    const name = str(record.name);
    if (!name) return Object.assign({}, empty, { note: '档案缺角色名（记录不可用）' });

    const fields = DOSSIER_CARD_FIELDS.map((f) => {
        const value = str(record[f.key]);
        return Object.freeze({ key: f.key, label: f.label, value, missing: value === '' });
    });

    let shift = null;
    if (isObj(record.personalityShift)) {
        const ps = record.personalityShift;
        const parts = DOSSIER_SHIFT_FIELDS.map((f) => Object.freeze({ key: f.key, label: f.label, value: str(ps[f.key]) }));
        shift = Object.freeze({
            behavior: str(ps.behavior),
            meaning: str(ps.meaning),
            avoidReadingAs: str(ps.avoidReadingAs),
            statement: str(ps.statement),
            parts,
            /* 三行不全 ⇒ 说「不完整」：只标了「行为」没标「不要理解为什么」，
             *   那份偏移在二次转述里会被读成性格变了。 */
            complete: parts.every((p) => p.value !== '')
        });
    }

    const missingCount = fields.filter((f) => f.missing).length;
    let note;
    if (missingCount === 0 && (!shift || shift.complete)) note = '档案完整';
    else {
        const bits = [];
        if (missingCount > 0) {
            bits.push('缺 ' + missingCount + ' 格：' + fields.filter((f) => f.missing).map((f) => f.label).join('、'));
        }
        if (shift && !shift.complete) bits.push('性格偏移不全（三行原义要齐）');
        note = bits.join(' · ');
    }

    const day = utcDate(record.updatedAt);
    return {
        ok: true,
        name,
        fields: Object.freeze(fields),
        shift,
        updatedDay: day,
        note
    };
}

/**
 * 一行读数：档案名 + 缺几格 + 偏移状态。
 *   刻意把「没有这份档案」与「档案有了但没填」分开 —— 前者要先录入角色名，
 *   后者要去补内容。
 */
export function dossierCardLine(card) {
    const c = isObj(card) ? card : null;
    if (!c) return '角色档案卡：读数缺失';
    if (!c.ok) return '角色档案卡：' + c.note;
    const missing = c.fields.filter((f) => f.missing).length;
    const shiftBit = c.shift ? (c.shift.complete ? '偏移已标注' : '偏移不全') : '偏移未标注';
    return '角色档案卡：' + c.name + '（' + (missing === 0 ? '四格齐' : '缺 ' + missing + ' 格') + ' · ' + shiftBit + '）';
}
