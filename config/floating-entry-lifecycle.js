/* ============================================================
 * config/floating-entry-lifecycle.js — 「关掉之后有没有残留」的唯一判据（P3-13）
 * ------------------------------------------------------------
 * 【治的欠债（先取证，再动手）】
 *   计划 P3-13「悬浮入口可关（玩家能关；关掉后不残留事件监听）」。
 *   修前实测（真仓取证）：
 *     · 「玩家能关」这一半本来就是通的：设置页有开关（写 phone-floating-entry-enabled
 *       后派发 phone:floatingEntrySettingsChanged）；
 *     · 「关掉后不残留」这一半不成立 ——
 *       ① 关掉走 PhoneFloatingEntry.sync() → unmountButtonOnly()：只摘按钮、abort 掉
 *          resize/可见性两个 AbortController、清掉自愈轮询，**但宠物节点
 *          phone-pet-root 与 PetController（含拖拽/点击监听、video）仍在**；
 *       ② sync() 末尾无条件 ensurePet()：关掉之后宠物会立刻被再造一次，
 *          于是「关掉」反而等于「把按钮摘了、把宠物留下」；
 *       ③ 更硬的一处：ensurePet() 里那句 document.addEventListener('visibilitychange', …)
 *          是**裸监听**（无 signal、也不进登记层），全仓没有任何回收路径 ——
 *          关掉后每次页面可见性变化仍会回调一次降频闸。
 *   结论：「关掉」当时只关了一半，玩家看不见按钮，进程里还在跑东西。
 *
 * 【这一层是什么 / 不是什么】
 *   ✅ 是**判据**：输入一份现场读数（都是布尔），输出「残留了哪几项、各叫什么名字」。
 *   ❌ 不是关闭动作：真正的关闭出口仍是 PhoneFloatingEntry.unmount()。
 *   为什么要把判据单独拆出来：修前「关干净了吗」只能人肉看 DOM 才回答得出，
 *   而本仓纪律是「测不到的边界等于没写」。有了这份判据，实例的 lifecycleReport()
 *   就能把「关掉后还剩几项」变成一个可断言、可复算的读数。
 *
 * 【两条状态不许同形（本仓最贵的一类错读数）】
 *   · `enabled:true, mounted:false` —— 开着却没装上（缺件 / 挂载前）；
 *   · `enabled:false, ok:true`      —— 关着且收干净了（这是**达标**，不是「没读数」）。
 *   两者都用「没有残留」表达会混读，故前者给 `mounted:false` 并单独一句话。
 * ============================================================ */

/** 关掉后可能残留的五处（顺序即检查顺序，与 unmount 的回收顺序一致）。 */
export const FLOATING_RESIDUE_ITEMS = Object.freeze([
    Object.freeze({ key: 'buttonPresent', label: '悬浮按钮节点' }),
    Object.freeze({ key: 'petPresent', label: '桌面宠物节点' }),
    Object.freeze({ key: 'resizeBound', label: '窗口 resize / scroll 监听' }),
    Object.freeze({ key: 'docVisBound', label: '页面可见性监听' }),
    Object.freeze({ key: 'pollBound', label: '自愈轮询定时器' })
]);

/**
 * 判「关掉之后收干净了没有」。
 *
 * @param {{enabled?:boolean, buttonPresent?:boolean, petPresent?:boolean,
 *          resizeBound?:boolean, docVisBound?:boolean, pollBound?:boolean}} [input]
 *   现场读数。**读不到的项按「没有」处理**（缺席不是残留），但 missing 里会如实列出
 *   哪些项没给 —— 免得「没量」被当成「干净」。
 */
export function floatingEntryLifecycle(input) {
    const i = (input && typeof input === 'object') ? input : {};
    const enabled = i.enabled === true;
    const present = {};
    const missing = [];
    for (const item of FLOATING_RESIDUE_ITEMS) {
        const v = i[item.key];
        if (v === undefined) missing.push(item.key);
        present[item.key] = v === true;
    }

    if (enabled) {
        /* 开着：残留谈不上（东西本来就该在）；真正要分辨的是「装上了没有」。 */
        const mounted = present.buttonPresent === true;
        return {
            kind: 'floating-lifecycle', enabled: true, ok: true, mounted: mounted,
            residual: [], missing: missing,
            note: mounted
                ? '悬浮入口开着且已挂上（按钮在场）'
                : '悬浮入口开着，但按钮不在场（挂载前或缺件）—— 这不是「关掉了」',
            writesNothing: true
        };
    }

    const residual = FLOATING_RESIDUE_ITEMS
        .filter((item) => present[item.key])
        .map((item) => ({ key: item.key, label: item.label }));
    const ok = residual.length === 0;
    const parts = ['悬浮入口关着'];
    if (ok) parts.push('已收干净（按钮 / 宠物 / 监听 / 轮询 都不在）');
    else parts.push('仍有 ' + residual.length + ' 项残留：' + residual.map((r) => r.label).join('、'));
    if (missing.length) parts.push('★ 另有 ' + missing.length + ' 项没给读数（' + missing.join('、') + '），不得当成「已收干净」');
    return {
        kind: 'floating-lifecycle', enabled: false, ok: ok, mounted: false,
        residual: residual, missing: missing,
        note: parts.join(' · '), writesNothing: true
    };
}

/** 一行读数（日志 / 设置页 / 诊断共用同一实现）。 */
export function floatingLifecycleLine(report) {
    const r = (report && typeof report === 'object') ? report : null;
    if (!r) return '悬浮入口：无读数';
    if (typeof r.note === 'string' && r.note) return '悬浮入口：' + r.note;
    return '悬浮入口：' + (r.ok ? '关着且无残留' : '有残留');
}