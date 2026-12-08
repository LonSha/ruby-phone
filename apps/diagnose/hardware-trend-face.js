/* ============================================================
 * apps/diagnose/hardware-trend-face.js — R27-X8「硬件仪表盘 · 越线告警」纯面（只读）
 * ------------------------------------------------------------
 * 计划 X8：硬件八项是八张静态卡，看不出「哪一项在变坏」。本片对可量化的两项（电量 / 电池温度）
 *   按阈值判「越线 / 告警」，并给成因（低电量 / 高温）；其余项如实标「本就不量化」。
 *
 * 【为什么只做「越线告警」而没做「八条迷你曲线」】
 *   诊断中心是只读快照（`collectDeviceFaces` 只吐 line+rows，不带时间序列、不带 storage），
 *   一次 render 只有一个当前点，画不出「曲线」，也没有「时序按分钟留点」的写口。
 *   故本片只交付与单点快照相称的「阈值 + 成因 + 告警」，时序留点/曲线如实留白（诚实边界）。
 *
 * 纪律：读不到 ≠ 正常。电量/温度 ok=false 或解析不出数 ⇒ unknown，绝不说成「无告警」。
 * ============================================================ */
'use strict';

/* 每项：如何从读数行解析数值 + 越线阈值 + 成因文案。higherIsWorse 区分方向。 */
export const HARDWARE_THRESHOLDS = Object.freeze({
    '电量': { kind: 'percent', higherIsWorse: false, warn: (v) => v <= 20, bad: (v) => v <= 10, causeWarn: '电量偏低', causeBad: '低电量' },
    '电池温度': { kind: 'celsius', higherIsWorse: true, warn: (v) => v >= 38, bad: (v) => v >= 42, causeWarn: '温度偏高', causeBad: '高温' }
});

function parseValue(kind, text) {
    const s = String(text == null ? '' : text);
    if (kind === 'percent') {
        const m = s.match(/(\d+(?:\.\d+)?)\s*%/);
        return m ? Number(m[1]) : null;
    }
    if (kind === 'celsius') {
        const m = s.match(/(-?\d+(?:\.\d+)?)\s*°C/);
        return m ? Number(m[1]) : null;
    }
    return null;
}

/**
 * 由 hardwareFace().rows 折出越线告警（纯函数，只读）。
 * @param {Array} rows device-faces hardwareFace 的行数组（含 {label, ok, value}）
 * @returns {{metrics:Array, alerts:Array, state:string, line:string}}
 */
export function hardwareTrendFace(rows) {
    const list = Array.isArray(rows) ? rows : [];
    const metrics = [];
    let knownCount = 0;
    list.forEach((r) => {
        const spec = r && HARDWARE_THRESHOLDS[r.label];
        if (!spec) return; // 非量化项（电源档/环境光/运动/损伤）不在此判
        let level = 'unknown';
        let cause = '';
        let value = null;
        if (r.ok === true) {
            value = parseValue(spec.kind, r.value);
            if (value !== null) {
                knownCount += 1;
                if (spec.bad(value)) { level = 'bad'; cause = spec.causeBad; }
                else if (spec.warn(value)) { level = 'warn'; cause = spec.causeWarn; }
                else { level = 'ok'; }
            }
        }
        metrics.push({ label: r.label, value, level, cause });
    });
    const alerts = metrics.filter((m) => m.level === 'bad' || m.level === 'warn');
    let state;
    let line;
    if (knownCount === 0) {
        state = 'unknown';
        line = '硬件告警：读不到（电量与温度都没有可判读数 —— 读不到 ≠ 无告警）';
    } else if (alerts.length) {
        state = 'alert';
        line = '硬件告警 ' + String(alerts.length) + ' 条：'
            + alerts.map((a) => a.label + '（' + a.cause + '）').join('、');
    } else {
        state = 'ok';
        line = '硬件告警：0 条（电量与温度均在阈值内）';
    }
    return { metrics, alerts, state, line };
}

/** 自检：越线判档 + 读不到≠无告警 + 阈值方向。 */
export function hardwareTrendSelfCheck() {
    const problems = [];
    const mk = (label, ok, value) => ({ label, ok, value });
    const lowBat = hardwareTrendFace([mk('电量', true, '5%（低电）')]);
    if (lowBat.state !== 'alert' || !lowBat.alerts.some((a) => a.label === '电量' && a.cause === '低电量')) problems.push('电量 5% 必须判告警·低电量');
    const okBat = hardwareTrendFace([mk('电量', true, '80%')]);
    if (okBat.state !== 'ok') problems.push('电量 80% 必须不告警');
    const hot = hardwareTrendFace([mk('电池温度', true, '45.0 °C')]);
    if (hot.state !== 'alert' || !hot.alerts.some((a) => a.label === '电池温度' && a.cause === '高温')) problems.push('温度 45 必须判高温告警');
    const cool = hardwareTrendFace([mk('电池温度', true, '30.0 °C')]);
    if (cool.state !== 'ok') problems.push('温度 30 必须不告警');
    const unknown = hardwareTrendFace([mk('电量', false, ''), mk('电池温度', false, '')]);
    if (unknown.state !== 'unknown') problems.push('两项都读不到必须 unknown');
    if (/0 条/.test(unknown.line)) problems.push('读不到不得渲染成「0 条告警」');
    return { problems };
}

export default { HARDWARE_THRESHOLDS, hardwareTrendFace, hardwareTrendSelfCheck };