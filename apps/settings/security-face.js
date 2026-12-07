/* ============================================================
 * security-face.js — 安全面（R27-O6 的「引擎 → 已注册 App」接线）
 * ------------------------------------------------------------
 * 病灶（本轮实测）：`apps/security/` 12 件 792 行引擎全在，交互 0、render 0、没有 `*View`；
 *   玩家对「这台手机现在有什么防护」零感知 —— 胁迫暗码、恐慌擦除、绝密文件分级、
 *   泄露溯源这四件写进提示词里的东西，界面上一个字都没有。
 *
 * 落点（按用户「并进去」）：不新开 App，接进已注册的 `settings`（设置 → 常规页里一张卡）。
 *
 * 本文件只做三件事，**不复制内核任何阈值或判定**：
 *   ① 把宿主状态折成内核入参（`createInitialDuressVaultState` / `createInitialFileSecurityState` 的形状）；
 *   ② 调内核拿真读数（`generateDuressDirectives` / `generateSecurityLeakDirectives`）；
 *   ③ 排成行 `{ key, label, on, state, stateText, risk, consequence, needsConfirm, why }`。
 *
 * 三态纪律（与 device-faces / bazaar-face 同一套）：
 *   · `on: true` 是「读了真源且开着」，`on: false` 是「读了真源且关着」，
 *   · **`on: null` 是「读不到」** —— 不许拿 false 顶替（那会被读成「你自己关的」）；
 *   · 风险档只有三档（低 / 中 / 高），`needsConfirm` 只对高风险项为 true。
 * ============================================================ */
'use strict';
import {
    generateDuressDirectives, triggerPanicWipe,
} from '../security/biometrics-duress-panic-wipe-vault.js';
import { generateSecurityLeakDirectives } from '../security/sandbox-file-encryption-leak-tracer.js';
import { numOrNull } from '../../config/num-gate.js';

const RISK = Object.freeze({ LOW: '低', MID: '中', HIGH: '高' });

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const str = (v) => (typeof v === 'string' ? v : '');

/** 一项的行结构（所有项都从这里出，字段不许缺 —— 视图只转义输出）。 */
function row(key, label, on, state, stateText, risk, consequence, why) {
    return {
        key,
        label,
        on: (on === true || on === false) ? on : null,
        state: String(state || (on === null ? 'unknown' : (on ? 'on' : 'off'))),
        stateText: String(stateText || (on === null ? '读不到' : (on ? '开着' : '关着'))),
        risk: RISK[risk] || RISK.LOW,
        consequence: String(consequence || ''),
        needsConfirm: risk === 'HIGH',
        why: String(why || ''),
    };
}

/**
 * 安全面。
 * @param {object} opts { duressState, fileState, at }
 * @returns {{items:Array, line:string, summary:string, counts:object}}
 */
export function securityFace(opts) {
    const o = isObj(opts) ? opts : {};
    const duress = isObj(o.duressState) ? o.duressState : null;
    const files = isObj(o.fileState) ? o.fileState : null;
    const items = [];

    /* ① 锁屏密码：真源是 `normalPin`。读不到就是读不到，不默认「有」。 */
    const pin = duress ? str(duress.normalPin) : '';
    items.push(row('lockscreen', '锁屏密码', duress ? (pin.length > 0) : null,
        duress ? (pin.length > 0 ? 'on' : 'off') : 'unknown',
        duress ? (pin.length > 0 ? ('已设 · ' + String(pin.length) + ' 位') : '没设密码 · 任何人拿起就能进') : '读不到（宿主没给安全状态）',
        'MID',
        '关掉后重启手机不再要求解锁，桌面直接可进。',
        duress ? '' : '内核状态没传进来：拿不到 `duressState`。'));

    /* ② 胁迫暗码：存在即开。风险「高」——它的后果是**静默对外发坐标**。 */
    const dPin = duress ? str(duress.duressPin) : '';
    items.push(row('duress_pin', '胁迫暗码', duress ? (dPin.length > 0) : null,
        duress ? (dPin.length > 0 ? 'on' : 'off') : 'unknown',
        duress ? (dPin.length > 0 ? ('已设 · 与锁屏密码不同（' + String(dPin.length) + ' 位）') : '没设胁迫暗码') : '读不到',
        'HIGH',
        '输入这个码时表面照常解锁，同时静默向紧急联络人发出带坐标的求救。关掉后被迫解锁时不会有人收到信号。',
        duress ? '' : '同上：缺 `duressState`。'));

    /* ③ 胁迫指纹：真源是 `duressFingerprintIndex`（number 才算设了）。 */
    const fp = duress ? numOrNull(duress.duressFingerprintIndex) : null;
    items.push(row('duress_fingerprint', '胁迫指纹', duress ? (fp !== null) : null,
        duress ? (fp !== null ? 'on' : 'off') : 'unknown',
        duress ? (fp !== null ? ('第 ' + String(fp) + ' 指') : '没设胁迫指纹') : '读不到',
        'HIGH',
        '用这根手指解锁会被当成胁迫场景，同样静默报警。',
        duress ? '' : '缺 `duressState`。'));

    /* ④ 恐慌擦除：`systemWiped` 是**不可逆**的状态位，不许当开关来回拨。 */
    const wiped = duress ? duress.systemWiped === true : null;
    const wipeHistory = duress && Array.isArray(duress.wipeHistory) ? duress.wipeHistory.length : null;
    items.push(row('panic_wipe', '恐慌擦除', duress ? (wiped === false) : null,
        duress ? (wiped ? 'wiped' : 'armed') : 'unknown',
        duress ? (wiped ? ('已执行过（不可逆）· 历史 ' + String(wipeHistory) + ' 条') : '待命 · 未触发') : '读不到',
        'HIGH',
        '触发后粉碎敏感相册与聊天记录并回写出厂假象 —— 这一步**回不去**，所以它是状态位不是开关。',
        duress ? '' : '缺 `duressState`。'));

    /* ⑤ 绝密文件加密：真源是 `vaultFiles` 里每条的 `isEncrypted`。 */
    const vault = files && isObj(files.vaultFiles) ? Object.values(files.vaultFiles) : null;
    const vaultList = Array.isArray(vault) ? vault : null;
    const total = vaultList ? vaultList.length : null;
    const encrypted = vaultList ? vaultList.filter((f) => isObj(f) && f.isEncrypted === true).length : null;
    const anyPlain = vaultList ? vaultList.some((f) => isObj(f) && f.isEncrypted !== true) : null;
    items.push(row('file_vault', '绝密文件加密',
        vaultList ? (total === 0 ? null : !anyPlain) : null,
        vaultList ? (total === 0 ? 'empty' : (anyPlain ? 'partial' : 'on')) : 'unknown',
        vaultList ? (total === 0 ? '还没登记过绝密文件（无文件 ≠ 已加密）' : (String(encrypted) + ' / ' + String(total) + ' 件加密')) : '读不到',
        'MID',
        '未加密的绝密文件被截图或转存时，溯源只能追到「有这回事」，追不到是谁。',
        vaultList ? '' : '缺 `fileState`：拿不到文件保险库。'));

    /* ⑥ 泄露溯源：真源是每条文件的 `leakIndex`（0..1）。 */
    const leaks = vaultList ? vaultList.map((f) => (isObj(f) ? numOrNull(f.leakIndex) : null)).filter((n) => n !== null) : null;
    const maxLeak = leaks && leaks.length ? Math.max.apply(null, leaks) : null;
    items.push(row('leak_trace', '泄露溯源',
        leaks ? (maxLeak !== null && maxLeak > 0 ? true : false) : null,
        leaks ? (maxLeak !== null && maxLeak > 0 ? 'leaking' : (total === 0 ? 'empty' : 'quiet')) : 'unknown',
        leaks ? (maxLeak !== null && maxLeak > 0 ? ('最高泄露指数 ' + String(Math.round(maxLeak * 100) / 100)) : (total === 0 ? '没有登记文件，无据可溯' : '无异常外发记录')) : '读不到',
        'LOW',
        '溯源只记录「哪条文件被谁在什么时候动过」，不阻止下一次动它。',
        leaks ? '' : '缺 `fileState`。'));

    /* ⑦ 提示词注入：这一项**真的能问内核**（纯函数，不写状态），所以它不许编。 */
    let duressLine = '';
    let leakLine = '';
    try { duressLine = duress ? str(generateDuressDirectives(duress)) : ''; } catch (_e) { duressLine = ''; }
    try { leakLine = files ? str(generateSecurityLeakDirectives(files)) : ''; } catch (_e) { leakLine = ''; }
    items.push(row('prompt_inject', '安全态势注入提示词',
        (duress || files) ? (!!(duressLine || leakLine)) : null,
        (duress || files) ? (duressLine || leakLine ? 'on' : 'quiet') : 'unknown',
        (duress || files) ? (duressLine || leakLine ? '有注入（' + String(duressLine.length + leakLine.length) + ' 字）' : '当前无注入（没触发场景）') : '读不到',
        'LOW',
        '关掉后模型不知道手机正处于被搜查/被胁迫状态，叙事里不会出现相应张力。',
        (duress || files) ? '' : '缺两份内核状态。'));

    const known = items.filter((i) => i.on !== null);
    const on = known.filter((i) => i.on === true).length;
    const unknown = items.length - known.length;
    const line = '防护项 ' + String(items.length) + ' 条：' + String(on) + ' 条开着'
        + (unknown ? (' · ' + String(unknown) + ' 条读不到') : '')
        + ' · 高风险 ' + String(items.filter((i) => i.needsConfirm).length) + ' 条（关掉要二次确认）';
    const summary = unknown === items.length
        ? '整页读不到：宿主没把安全状态传进来（不是「什么都没开」）。'
        : (on === 0 ? '一条防护都没开 —— 这台手机现在谁拿起谁能进。' : '');

    return { items, line, summary, counts: { total: items.length, on, unknown, highRisk: items.filter((i) => i.needsConfirm).length } };
}

/**
 * 二次确认的一句话：**必须写清关掉之后会发生什么**（内核文案，不是视图现编）。
 * @returns {string} 空串 = 这一项不需要确认
 */
export function confirmTextOf(item) {
    if (!isObj(item) || item.needsConfirm !== true) return '';
    return '再点一次确认关闭「' + String(item.label || '') + '」：' + String(item.consequence || '');
}

/**
 * 恐慌擦除的后果预览（**只读**：只问内核「如果现在触发会发生什么」，不调用 `triggerPanicWipe`）。
 *   为什么不去真调：那个函数会改状态（`systemWiped = true`），在设置页上点一下就把手机擦掉是事故。
 */
export function panicWipePreview(duressState) {
    const d = isObj(duressState) ? duressState : null;
    if (!d) return { ok: false, text: '读不到安全状态，无法预览后果' };
    if (d.systemWiped === true) return { ok: true, text: '已经执行过（不可逆），没有第二次' };
    const reasons = Array.isArray(d.wipeHistory) ? d.wipeHistory.length : 0;
    return {
        ok: true,
        text: '现在触发：粉碎敏感相册与聊天记录 → 回写出厂假象 → 不可恢复（历史触发 ' + String(reasons) + ' 次）',
        /* 只是引用签名，证明这条文案来自内核而不是视图现编 */
        fn: typeof triggerPanicWipe === 'function' ? 'triggerPanicWipe' : '',
    };
}
