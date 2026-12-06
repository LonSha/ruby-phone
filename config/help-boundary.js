/* ============================================================
 * config/help-boundary.js — 「这台机能做什么 / 不能做什么」[P4-18]
 * ------------------------------------------------------------
 * 【真洞（修前实测）】
 *   全仓 grep 「帮助 / 使用说明 / 新手指引 / 关于本机」：只有 settings-app 里一处
 *   「使用说明：」的局部小字，**没有任何一处成体系的帮助面**。于是本项目最容易被误读的
 *   几件事只能靠用户自己猜：
 *     · 导出的备份到底带没带走（其实要自己复制那段文本）；
 *     · 「隐藏成就」为什么是「？？？」（其实是分类遮蔽，不是没数据）；
 *     · 「都是默认值」能不能读成「我什么都没改过」（其实只对账登记过的项）；
 *     · 演示模式会不会碰我的存档（其实没替换整机存储层）；
 *     · 数据会不会上传（其实没有云端通道）。
 *   更糟的是：这类说明**最会随实现漂移**。写在帮助里的人话，改完代码没人回来改，
 *   三个月后它就变成一句「与实现相反」的话 —— 那比没有帮助更坏。
 *
 * 【本模块的硬约束（也就是它的判据）】
 *   每一条帮助都必须**指回真源**（`source: 'config/xxx.js#导出名'`）。audit 会逐条核对
 *   「那个模块今天还导出这个名字吗」：指不回去的条目一律被点名（source-missing），
 *   不许以「文案过时」的形态留在界面上。
 *   ★ 这就是本项的边界纪律：帮助可以短，但不许无法核对。
 *
 * 【四态互不同形】
 *   `no-entries`（一条帮助都没有 —— 空表，不是「全都对得上」）
 *   `unverifiable`（没给核对口 ⇒ 不敢说「每条都指得回真源」）
 *   `source-missing`（有条目指不回真源 ⇒ 逐条点名，界面必须显示这几条不可信）
 *   `ok`（每条都指得回真源）
 *
 * 【纪律】不读时钟、不碰 DOM、不读文件、不读写存储、不发网络：
 *   核对口由调用方注入（`check(source)` 返回 boolean），本模块只负责判定与分组。
 * ============================================================ */

/** 四态闭集。 */
export const HELP_STATES = Object.freeze({
    NO_ENTRIES: 'no-entries',
    UNVERIFIABLE: 'unverifiable',
    SOURCE_MISSING: 'source-missing',
    OK: 'ok',
});

/** 帮助分组的显示顺序（闭集：新组必须先登记，否则界面按「其他」排最后）。 */
export const HELP_GROUPS = Object.freeze(['数据与备份', '数据与档案', '设置', '日程', '养成']);

/**
 * 帮助条目：**每一条的 boundary 都是这个功能的真实限度**，每一条的 source 都是它的真源。
 * 写新条目的两个硬要求：① boundary 里必须有一句「做不到 / 别误读」；② source 必须能核对。
 */
export const HELP_ENTRIES = Object.freeze([
    Object.freeze({
        id: 'backup-handoff',
        group: '数据与备份',
        title: '备份要自己带走（复制那段文本）',
        what: '导出后点「复制可带走的文本」，把整段存到别处；贴回来时先判这一段完不完整，再预览 → 导入 → 可撤销。',
        boundary: '「导出成功」不等于「已经存下来了」：包体不会自己落到文件里，刷新一次页面这份包就没了。',
        source: 'config/backup-handoff.js#HANDOFF_STATES',
    }),
    Object.freeze({
        id: 'backup-truncated',
        group: '数据与备份',
        title: '贴回来的一段可能不完整',
        what: '交接文本自带包体字符数、条目数、内容指纹三样对拍物；对不上就判「不完整」。',
        boundary: '判「不完整」时不会修它、也不会给出可恢复的包 —— 一份需要修的包已经不可信了。',
        source: 'config/backup-handoff.js#HANDOFF_STATES',
    }),
    Object.freeze({
        id: 'backup-secret',
        group: '数据与备份',
        title: '备份与分享是两种策略',
        what: '备份要能恢复，密钥保留；分享 / 移交要脱敏（走同一套脱敏器）。',
        boundary: '备份包里会带敏感键（界面会明说几键）—— 别贴到公开场合。',
        source: 'config/export-redact.js#EXPORT_POLICIES',
    }),
    Object.freeze({
        id: 'no-cloud',
        group: '数据与备份',
        title: '默认不上传云端',
        what: '备份面零网络调用；「备份」= 你自己带走的那段文本。',
        boundary: '本仓没有云端备份通道：换机只能靠这段文本，别指望「登录一下就回来」。',
        source: 'config/data-backup.js#BACKUP_MARK',
    }),
    Object.freeze({
        id: 'offline-demo',
        group: '数据与备份',
        title: '离线演示（地址加 ?offline=1）',
        what: '用内存宿主跑一份固定演示数据（8 联系人 / 30 消息 / 20 图），屏幕顶部有「演示模式」角标。',
        boundary: '演示数据只在内存，但**本版没有替换整机存储层** —— 真存档在这期间照常可写，别把它当隔离沙箱。',
        source: 'config/offline-demo-report.js#DEMO_STATES',
    }),
    Object.freeze({
        id: 'storage-checkup',
        group: '数据与档案',
        title: '本机数据体检只报不改',
        what: '诊断台列键清单、体积排行、熔断违反（图片超限），总量拿不准时写「至少」。',
        boundary: '它不替你删、不迁移、不做清理：告诉你是谁最大，删不删是你的事。',
        source: 'config/storage-checkup.js#CHECKUP_STATES',
    }),
    Object.freeze({
        id: 'settings-drift',
        group: '设置',
        title: '「我改过哪几项」的覆盖面',
        what: '一进设置就摆出已登记项里改过的那些，并写明覆盖面（登记了几项 / 设置页共几项）。',
        boundary: '只能对账**登记过**的项（有默认值可比的）；没登记 ≠ 没改过 —— 面板会写「另有 N 项未登记」。',
        source: 'config/settings-drift.js#DRIFT_STATES',
    }),
    Object.freeze({
        id: 'todo-board',
        group: '日程',
        title: '「今天还剩什么」怎么算',
        what: '待办板把日程与打卡两源合成四栏：逾期 / 今天 / 之后 / 无日期，每行标清来自哪一源。',
        boundary: '不猜今天、不猜日基：日期判不出的项单列成「无日期」，不并进今天。',
        source: 'config/todo-task-board.js#TASK_BOARD_STATES',
    }),
    Object.freeze({
        id: 'achievement-mask',
        group: '养成',
        title: '隐藏成就为什么是「？？？」',
        what: '隐藏类成就在解锁前遮蔽成「？？？」，解锁后显示真名。',
        boundary: '遮蔽只看分类与显式 hidden 标记，不猜「这个用户该不该看到」；被遮蔽不等于目录里没有这条。',
        source: 'config/achievement-codex.js#CODEX_MASK_TEXT',
    }),
]);

/** 按分组装一份目录（组内保持声明顺序；未登记进 HELP_GROUPS 的组排最后，不丢弃）。 */
export function helpBoundaryIndex(entries) {
    const list = Array.isArray(entries) ? entries : HELP_ENTRIES;
    const order = HELP_GROUPS.slice();
    const groups = {};
    const seen = [];
    for (let i = 0; i < list.length; i += 1) {
        const e = list[i];
        if (!e || typeof e !== 'object') continue;
        const g = String(e.group || '其他');
        if (!groups[g]) { groups[g] = []; seen.push(g); }
        groups[g].push(e);
    }
    const rank = function (g) {
        const at = order.indexOf(g);
        return at < 0 ? order.length + 1 : at;
    };
    const ordered = seen.slice().sort(function (a, b) { return rank(a) - rank(b); });
    return {
        total: list.filter(function (e) { return e && typeof e === 'object'; }).length,
        groups: ordered.map(function (g) {
            return { name: g, count: groups[g].length, items: groups[g] };
        }),
        groupCount: ordered.length,
        knownGroups: order.length,
    };
}

/**
 * 核对：每一条帮助的 source 是否还指得回真源。
 * @param {{entries?:Array, check?:function(string):boolean}} input
 *   check(source) 由调用方注入：真源今天在不在（不许本模块自己去读文件）。
 */
export function helpBoundaryAudit(input) {
    const i = (input && typeof input === 'object') ? input : {};
    const list = Array.isArray(i.entries) ? i.entries : HELP_ENTRIES;
    const usable = list.filter(function (e) { return e && typeof e === 'object'; });
    const out = {
        state: HELP_STATES.NO_ENTRIES,
        total: usable.length,
        checked: 0,
        missing: [],
        unverifiable: [],
        line: '',
    };
    if (!usable.length) {
        out.state = HELP_STATES.NO_ENTRIES;
        out.line = '一条帮助都没有（这是空表，不是「条目都对得上」）';
        return out;
    }
    if (typeof i.check !== 'function') {
        out.state = HELP_STATES.UNVERIFIABLE;
        out.line = '没有核对口：' + String(usable.length) + ' 条帮助的出处一处都没核对过 —— 不敢说它们还跟实现一致';
        return out;
    }
    for (let k = 0; k < usable.length; k += 1) {
        const e = usable[k];
        const src = String(e.source || '').trim();
        const id = String(e.id || ('#' + String(k)));
        if (!src) { out.unverifiable.push(id); continue; }
        out.checked += 1;
        let ok = false;
        try { ok = i.check(src) === true; } catch (_e) { ok = false; }
        if (!ok) out.missing.push({ id: id, source: src });
    }
    if (out.missing.length || out.unverifiable.length) {
        out.state = HELP_STATES.SOURCE_MISSING;
        const parts = [];
        if (out.missing.length) {
            parts.push('指不回真源 ' + String(out.missing.length) + ' 条（'
                + out.missing.slice(0, 3).map(function (m) { return m.id + ' → ' + m.source; }).join('；')
                + (out.missing.length > 3 ? ' 等' : '') + '）');
        }
        if (out.unverifiable.length) parts.push('没写出处 ' + String(out.unverifiable.length) + ' 条（' + out.unverifiable.join('、') + '）');
        out.line = '帮助里有条目的出处对不上：' + parts.join('；') + ' —— 这几条的话不可信，别照着做';
        return out;
    }
    out.state = HELP_STATES.OK;
    out.line = String(out.total) + ' 条帮助，出处全部核对过（' + String(out.checked) + ' 处真源仍在导出）';
    return out;
}

/** 一行总述（未登记状态如实点名，不静默吃掉）。 */
export function helpBoundaryLine(r) {
    const o = (r && typeof r === 'object') ? r : {};
    const st = String(o.state || '');
    if (st === HELP_STATES.OK) return String(o.line || '');
    if (st === HELP_STATES.NO_ENTRIES) return String(o.line || '');
    if (st === HELP_STATES.UNVERIFIABLE) return String(o.line || '');
    if (st === HELP_STATES.SOURCE_MISSING) return String(o.line || '');
    return '帮助面出现了未登记的状态：' + (st || '(空)');
}