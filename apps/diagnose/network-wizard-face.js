/* ============================================================
 * apps/diagnose/network-wizard-face.js — R27-X6「网络排查向导」纯面（只读，不碰存储）
 * ------------------------------------------------------------
 * 计划 X6 原文：网络页只有读数，断了之后不知道下一步做什么。按现象（无信号 / 有信号无流量 /
 *   高延迟）给分步排查项，每步可自检并给结论。
 *
 * 【为什么是「只读向导」而非「可点、可续做」的交互向导】
 *   诊断中心（apps/diagnose）是**只读看板**：`DiagnoseView.render()` 纯拼字符串
 *   （`container.innerHTML = h.join('')`）、**零事件绑定、零 storage 键（其控制器顶部
 *   明写「本 App 不使用任何 storage 键（有意为之）」）**。把「点完成 / 存进度 / 跨重启续做」
 *   塞进这个页面，会与它「纯渲染、无状态、不持久化」的既定架构正面冲突。
 *   故本片只做两件与只读看板相称的事：
 *     ① 依当前网络读数**推荐**该走哪个现象（信号格读不到 ⇒ 判不了，绝不说成「无信号」）；
 *     ② 给出现象对应的**有序排查清单**（每步：查什么 / 看到什么算过 / 不过怎么办）。
 *   交互式「标记完成 + 进度持久化 + 跨重启续做」如实留作诚实边界（属另一层架构决策）。
 * ============================================================ */
'use strict';

/** 三现象（互斥）。 */
export const WIZARD_PHENOMENA = Object.freeze({
    NO_SIGNAL: 'no-signal',
    SIGNAL_NO_TRAFFIC: 'signal-no-traffic',
    HIGH_LATENCY: 'high-latency'
});

/** 现象中文名。 */
export const PHENOMENON_LABELS = Object.freeze({
    'no-signal': '无信号',
    'signal-no-traffic': '有信号但没流量',
    'high-latency': '信号正常但延迟高'
});

/* 三现象各一份有序排查清单：每步 查什么 / 怎样算过 / 不过怎么办。 */
const STEPS = Object.freeze({
    'no-signal': [
        { title: '确认飞行模式', check: '看飞行模式开关是否被打开', pass: '关掉后信号格回来', fail: '仍是 0 格 → 下一步' },
        { title: '确认 SIM / 制式', check: '看网络制式是否为空', pass: '制式显示 4G/5G/Wi-Fi 之一', fail: '制式为空 → 卡或射频问题' },
        { title: '换位置再读', check: '移动到开阔处重新读数', pass: '信号格回升', fail: '仍无 → 判定为覆盖盲区' }
    ],
    'signal-no-traffic': [
        { title: '查热点是否需认证', check: '看 Wi-Fi 热点是否带锁 / 需网页登录', pass: '已连且加密通过', fail: '需网页认证 → 先认证' },
        { title: '查套餐 / 欠费', check: '看流量是否用尽或欠费', pass: '余额与流量正常', fail: '欠费 → 充值后重试' },
        { title: '换一个目标站对比', check: '访问另一站点看是否也打不开', pass: '只有某站慢 → 是该站问题', fail: '别的站也打不开 → 出口/线路问题' }
    ],
    'high-latency': [
        { title: '区分本地还是远端', check: '访问本地路由管理页看快慢', pass: '本地页很快 → 远端问题', fail: '本地页也慢 → 本地链路' },
        { title: '看是否多设备抢带宽', check: '统计同时在下载的设备', pass: '无大流量占用', fail: '有 → 错峰再试' },
        { title: '切换制式对比', check: 'Wi-Fi 与蜂窝各试一次', pass: '某一制式明显更快', fail: '两者都慢 → 上游拥塞' }
    ]
});

/** 三现象列表（供视图遍历）。 */
export function phenomena() {
    return Object.values(WIZARD_PHENOMENA).map((key) => ({ key, label: PHENOMENON_LABELS[key] }));
}

/** 某现象的排查清单（未知现象返回空清单，不瞎编）。 */
export function wizardFor(key) {
    const k = (key && STEPS[key]) ? key : null;
    if (!k) return { ok: false, key: null, label: '', steps: [], line: '没有这个现象的排查清单（未知现象）' };
    const steps = STEPS[k].map((s, i) => ({ n: i + 1, title: s.title, check: s.check, pass: s.pass, fail: s.fail }));
    return { ok: true, key: k, label: PHENOMENON_LABELS[k], steps, line: '「' + PHENOMENON_LABELS[k] + '」共 ' + steps.length + ' 步排查' };
}

/**
 * 依当前网络读数推荐现象。三态**不同形**：
 *   unknown      （读数不足 / 信号格读不到 → 判不了，绝不说成「无信号」）
 *   no-signal    （信号 0 格或无制式 → 按「无信号」排查）
 *   inconclusive （有信号，但流量/延迟无读数可判 → 让用户按现象自行选，不擅自判死）
 * @param {object|null} networkFace 诊断包的 networkFace（含 rows；信号格读数在「信号格数」行）
 */
export function recommendPhenomenon(networkFace) {
    if (!networkFace || !Array.isArray(networkFace.rows) || networkFace.rows.length === 0) {
        return { state: 'unknown', key: null, line: '网络面读不到 ⇒ 判不了现象（读不到 ≠ 无信号）' };
    }
    const barsRow = networkFace.rows.find((r) => r && typeof r.label === 'string' && r.label.indexOf('信号格') === 0);
    const typeRow = networkFace.rows.find((r) => r && typeof r.label === 'string' && r.label.indexOf('网络制式') === 0);
    const barsOk = !!(barsRow && barsRow.ok === true);
    const typeOk = !!(typeRow && typeRow.ok === true);
    if (!barsOk) {
        /* 信号格读不到（bars=null / 没有该行）⇒ 判不了，绝不印成「无信号」。 */
        return { state: 'unknown', key: null, line: '信号格读不到 ⇒ 判不了现象（读不到 ≠ 0 格，不是「无信号」）' };
    }
    /* 信号格数行的 value 形如 "3 / 4（弱）" / "0 / 4（弱）"，取首个整数即格数。 */
    const m = String(barsRow.value || '').match(/(\d+)/);
    const bars = m ? Number(m[1]) : null;
    if (bars === 0 || !typeOk) {
        return { state: 'no-signal', key: WIZARD_PHENOMENA.NO_SIGNAL, line: '信号 0 格 / 无制式 ⇒ 建议按「无信号」排查（见下方清单）' };
    }
    return { state: 'inconclusive', key: null, line: '信号有 ' + String(bars) + ' 格，但流量 / 延迟无读数可判 ⇒ 请按现象选下方对应清单（不替你判死）' };
}

/** 自检：三现象互斥且首步不同形；读不到 ≠ 无信号（未知态不冒充无信号）；不擅自判死。 */
export function recommendSelfCheck() {
    const problems = [];
    const keys = Object.values(WIZARD_PHENOMENA);
    if (new Set(keys).size !== 3) problems.push('三现象必须互不相同');
    const firsts = keys.map((k) => wizardFor(k).steps[0].title);
    if (new Set(firsts).size !== 3) problems.push('三现象的首步必须各不相同（不能共用一份清单）');
    keys.forEach((k) => { if (wizardFor(k).steps.length < 2) problems.push(k + ' 至少 2 步'); });
    /* 读不到 ≠ 无信号：null / 空行 / 信号格 ok=false 一律 unknown，不得落成 no-signal。 */
    if (recommendPhenomenon(null).state !== 'unknown') problems.push('无网络面必须 unknown');
    if (recommendPhenomenon({ rows: [] }).state !== 'unknown') problems.push('空行必须 unknown（读不到≠0格）');
    const nullBars = recommendPhenomenon({ rows: [{ label: '信号格数', ok: false, value: '' }, { label: '网络制式', ok: true, value: '5G' }] });
    if (nullBars.state !== 'unknown') problems.push('信号格 ok=false 必须 unknown，不得说成无信号');
    const zero = recommendPhenomenon({ rows: [{ label: '信号格数', ok: true, value: '0 / 4（弱）' }, { label: '网络制式', ok: true, value: '5G' }] });
    if (zero.state !== 'no-signal') problems.push('信号 0 格必须 no-signal');
    const good = recommendPhenomenon({ rows: [{ label: '信号格数', ok: true, value: '3 / 4' }, { label: '网络制式', ok: true, value: '5G' }] });
    if (good.state !== 'inconclusive') problems.push('有信号但无流量/延迟读数必须 inconclusive（不擅自判死）');
    return { problems };
}

export default {
    WIZARD_PHENOMENA, PHENOMENON_LABELS,
    phenomena, wizardFor, recommendPhenomenon, recommendSelfCheck
};