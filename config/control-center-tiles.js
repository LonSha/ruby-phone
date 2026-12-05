/* ========================================================
 *  control-center-tiles.js — 控制中心「可配置开关」判据（P3-3）
 * --------------------------------------------------------
 *  【为什么有这一层】
 *  控制中心原先四个开关是**写死在渲染函数里**的四行模板串：玩家不能增删，
 *  而「这个开关背后到底有没有面」也没人判 —— 防偷窥要靠插件桥的
 *  `setManualAntiPeek`，插件没装时那一格照样画出来、照样能点，
 *  点了什么也不发生。这就是「假开关」：界面上有，背后没有。
 *
 *  【这一层的口径（P3-3 验收）】
 *   1. 玩家可增删：已启用的开关清单存 `sys_cc_tiles`（随会话隔离，`sys_` 前缀已在
 *      config/storage.js 登记），默认全开；空数组是**合法**状态（玩家全关了）。
 *   2. 配不到的面不得假开关：每个开关都声明自己背后的能力名（capability）。
 *      能力在运行期不是函数 ⇒ 该开关进 dropped，**不许进 shown**（不渲染）。
 *      dropped 要在界面上点名，不能悄悄消失。
 *   3. 配置读不出来（不是数组 / 不是 JSON）⇒ 按**默认全开**，不按空处理：
 *      「配置坏了」与「玩家全关了」是两件事，混在一起会让玩家的开关凭空消失。
 *
 *  【诚实边界】
 *   · 本层只决定「画哪几个开关、能不能画」，不执行开关动作（执行仍在 control-center.js，
 *     走 config/system-controls.js 那支笔）；
 *   · 能力存在性只看「是不是函数」，不看它内部是否真的生效（那要靠各自的判据）；
 *   · 不认识的开关名一律忽略并点名，不静默扩面。
 * ======================================================== */

/** 已启用开关清单的存储键（sys_ 前缀随会话隔离）。 */
export const CC_TILES_KEY = 'sys_cc_tiles';

/** 开关 id 的固定顺序：渲染顺序、配置面板顺序都以此为准。 */
export const CC_TILE_IDS = ['dnd', 'wifi', 'torch', 'anti-peek'];

/**
 * 开关定义表。capability 是**背后那个面**的名字（运行期在 apis 里查函数）。
 * domId 与既有 id 保持一致：改了会让老的事件绑定与样式选择器一起失效。
 */
export const CC_TILE_DEFS = Object.freeze([
    Object.freeze({ id: 'dnd', domId: 'sys-cc-dnd', label: '免打扰', icon: 'fa-solid fa-moon', tone: '#6c5ce7', capability: 'setDnd' }),
    Object.freeze({ id: 'wifi', domId: 'sys-cc-wifi', label: 'Wi-Fi', icon: 'fa-solid fa-wifi', tone: '#0984e3', capability: 'setWifi' }),
    Object.freeze({ id: 'torch', domId: 'sys-cc-torch', label: '手电筒', icon: 'fa-solid fa-lightbulb', tone: '#fdcb6e', capability: 'setTorch' }),
    Object.freeze({ id: 'anti-peek', domId: 'sys-cc-anti-peek', label: '防偷窥', icon: 'fa-solid fa-user-shield', tone: '#00b894', capability: 'setAntiPeek' })
]);

function isPlainObject(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/**
 * 归一已启用清单。接受数组或 JSON 串（storage 里存的是串）。
 * 读不出来时返回默认全开，并把原因写在 note 里（不静默当空）。
 */
export function normalizeTileIds(raw) {
    /* 「没配过」与「配过但坏了」是两件事：前者按默认全开且**不算坏**，
     *   后者也要按默认全开但必须如实标 configReadable=false。 */
    if (raw === null || raw === undefined || (typeof raw === 'string' && raw.trim() === '')) {
        return { ok: true, ids: CC_TILE_IDS.slice(), unknown: [], reason: 'default-all', note: '' };
    }
    let list = null;
    if (Array.isArray(raw)) list = raw;
    else if (typeof raw === 'string' && raw.trim() !== '') {
        try {
            const parsed = JSON.parse(raw);
            list = Array.isArray(parsed) ? parsed : null;
        } catch (_e) { list = null; }
    }
    if (list === null) {
        return {
            ok: false, ids: CC_TILE_IDS.slice(), unknown: [], reason: 'unreadable',
            note: '开关配置读不出来（不是数组 / 不是 JSON）：按默认全开，不按空处理'
        };
    }
    const unknown = [];
    const seen = new Set();
    const ids = [];
    for (const value of list) {
        const id = (typeof value === 'string') ? value.trim() : '';
        if (id === '' || seen.has(id)) continue;
        if (CC_TILE_IDS.indexOf(id) < 0) {
            unknown.push(id);
            continue;
        }
        seen.add(id);
        ids.push(id);
    }
    return { ok: true, ids, unknown, reason: '', note: '' };
}

/**
 * 渲染计划：哪些开关能画、哪些配了却没面（dropped，绝不进 shown）。
 * @param {string|Array<string>} enabledIds 存储里的原值
 * @param {Object} apis 能力表：{ setDnd, setWifi, setTorch, setAntiPeek }
 */
export function ccTilePlan(enabledIds, apis) {
    const norm = normalizeTileIds(enabledIds);
    const table = isPlainObject(apis) ? apis : {};
    const shown = [];
    const dropped = [];
    for (const id of norm.ids) {
        let def = null;
        for (const d of CC_TILE_DEFS) if (d.id === id) def = d;
        if (!def) continue;
        if (typeof table[def.capability] === 'function') {
            shown.push({ id: def.id, def, capability: def.capability });
        } else {
            dropped.push({ id: def.id, def, capability: def.capability, why: 'capability-absent' });
        }
    }
    const noFaceAtAll = [];
    for (const d of CC_TILE_DEFS) {
        if (typeof table[d.capability] !== 'function') noFaceAtAll.push(d.id);
    }
    const out = {
        kind: 'control-center-tile-plan', ok: true,
        enabled: norm.ids, shown, dropped,
        shownIds: shown.map((x) => x.id),
        droppedIds: dropped.map((x) => x.id),
        unknownIds: norm.unknown, noFaceAtAll,
        configReadable: norm.ok, note: '', writesNothing: true
    };
    let note = '开关 ' + String(shown.length) + ' 个';
    if (dropped.length > 0) {
        note += '；' + String(dropped.length) + ' 个配了但面没接上，已隐藏（不放假开关）：'
            + dropped.map((x) => x.def.label).join('、');
    }
    if (norm.unknown.length > 0) {
        note += '；不认识的开关名已忽略：' + norm.unknown.join('、');
    }
    if (!norm.ok) note += '；' + norm.note;
    out.note = note;
    return out;
}

/** 把勾选结果写成要落盘的串（保持顺序与去重，未知名不写）。 */
export function serializeTileIds(ids) {
    const out = [];
    for (const id of (Array.isArray(ids) ? ids : [])) {
        const v = (typeof id === 'string') ? id.trim() : '';
        if (v === '' || CC_TILE_IDS.indexOf(v) < 0 || out.indexOf(v) >= 0) continue;
        out.push(v);
    }
    return JSON.stringify(out);
}