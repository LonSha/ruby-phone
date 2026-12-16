/**
 * apps/diagdesk/subsystem-coord-face.js — 子系统协调台（纯数据 + 纯格式化，不碰 storage）
 *
 * 【这一包治的债】config/subsystem-orchestrator.js 有二十四个方法在产品端零调用，
 *   它们各自包着一件内核，而那些内核在全仓也没有 App 消费者 —— 于是
 *   「发一张授权 / 摆一件东西进房 / 存一份工作包」这些动作，界面上从来没有入口。
 *   本面把它们接成一张**能跑的台面**：每行给一份参数模板（用户可改），点「跑一次」
 *   就走真中枢、真内核，回执原样上屏。它治的是「接口在、路不通」，不是再造一套判据。
 *
 * 【三件不许混的事（本面的诚实边界）】
 *   1. 台面不替你造参数：参数框里的文本原样 JSON 解析成数组、按位置展开给内核；
 *      解析不了就明说 bad-json / bad-shape，不猜一个默认值顶上。
 *   2. 台面不替内核说 ok：内核回 ok=true 才算 ok，回 ok=false 照抄它的 why，抛错照抄 threw。
 *      没有 ok 字段的返回值一律写「ok 字段没给」，不许当成成功。
 *   3. 台面不假装留了状态：mode 写着 demo 的那几行，内核自身跑的是「建了就撤 / 排了就拒」
 *      这一整条链 —— 台面照抄它这一步在做什么，绝不写成「已生效」。
 */
export const COORD_OPS = Object.freeze([
    {
        key: 'auth-grant',
        label: '发一张授权',
        method: 'manageAuthGrant',
        mode: 'write',
        modeText: '真写（内核记一条授权台账）',
        hint: '被授权方 / 资源名 / 有效毫秒',
        args: ['notes', 'read', 60000]
    },
    {
        key: 'auth-revoke',
        label: '撤销授权',
        method: 'revokeAuth',
        mode: 'write',
        modeText: '真写（同一个台账里划掉一条）',
        hint: '授权号（参数留空 = 用上一次发出去的那张）',
        args: ['']
    },
    {
        key: 'lease',
        label: '分配运行时租约',
        method: 'leaseAppResource',
        mode: 'write',
        modeText: '真写（配额按 App 记账）',
        hint: 'App / 配额',
        args: ['notes', 256]
    },
    {
        key: 'theme-rollback',
        label: '回滚主题',
        method: 'rollbackPhoneTheme',
        mode: 'write',
        modeText: '真写（主题包回上一套）',
        hint: '目标主题键',
        args: ['classic']
    },
    {
        key: 'dwell-item',
        label: '摆件进房',
        method: 'syncDwellingItem',
        mode: 'write',
        modeText: '真写（摆放 + 复核 + 迁移各一条记录）',
        hint: '房间号 / 摆件对象',
        args: ['room_living', { id: 'it_lamp', name: '台灯' }]
    },
    {
        key: 'cadence-thread',
        label: '开一条议题线',
        method: 'trackCadenceThread',
        mode: 'write',
        modeText: '真写（议题线与节奏各落一条）',
        hint: '角色 / 议题',
        args: ['char_lin', '晚饭']
    },
    {
        key: 'incident',
        label: '推进事情工作台',
        method: 'advanceIncident',
        mode: 'write',
        modeText: '真写（挂引用 + 推阶段 + 重编看板）',
        hint: '事情号 / 阶段 / 挂哪个 App',
        args: ['inc_1', 'doing', 'notes']
    },
    {
        key: 'work-package',
        label: '存一份工作包',
        method: 'manageWorkPackage',
        mode: 'write',
        modeText: '真写（存档 + 开实例 + 走第一步）',
        hint: '工作包定义（对象）',
        args: [{ title: '周报' }]
    },
    {
        key: 'offline-import',
        label: '离线包体检',
        method: 'planOfflineBundleImport',
        mode: 'pure',
        modeText: '纯函数（只算计划，不装）',
        hint: '离线包对象（只校验并出导入计划）',
        args: [{}]
    },
    {
        key: 'context-card',
        label: '上下文卡片合流',
        method: 'mergeContextCard',
        mode: 'pure',
        modeText: '纯函数（建卡 + 合一条 + 摘要）',
        hint: '卡片号 / 卡片标题 / 条目类型（todos 等）/ 条目（带 id）',
        args: ['card_1', '上下文', 'todos', { id: 't1', title: '买菜' }]
    },
    {
        key: 'rhythm',
        label: '日程编排',
        method: 'manageDailyRhythm',
        mode: 'demo',
        modeText: '演练（内核排完冲突就拒掉这一条，不留排期）',
        hint: '日程条目（对象）',
        args: [{ id: 'it_1' }]
    },
    {
        key: 'presence',
        label: '在场评估',
        method: 'coordinatePresence',
        mode: 'demo',
        modeText: '演练（评估完建一次邀约，当场撤销并结算待处理）',
        hint: '角色 / 上下文（对象）',
        args: ['char_lin', {}]
    },
    /* ---------- [R29-DM7] 后 12 条：中枢剩下那半批包装，台账一律由参数给 ---------- */
    {
        key: 'co-built-world',
        label: '双人共建世界提案',
        method: 'evolveCoBuiltWorld',
        mode: 'state',
        modeText: '台账由参数给（提案 → 裁决 accepted → 读纪要，跑完不回写）',
        hint: '共建世界台账 / 提案（proposer + summary）',
        args: [{}, { proposer: 'me', summary: '加一间书房' }]
    },
    {
        key: 'creator-bundle',
        label: '创作者生态包',
        method: 'manageCreatorBundle',
        mode: 'demo',
        modeText: '演练（装完当场卸，不留装态）',
        hint: '生态包台账 / 包定义（title）',
        args: [{}, { title: '周末包' }]
    },
    {
        key: 'relay-intent',
        label: '意图接力台',
        method: 'relayIntent',
        mode: 'write',
        modeText: '真写（写进意图台账；内核 upsertIntent 是 async，台面不等它）',
        hint: '意图定义（title + goal + steps）',
        args: [{ title: '买灯', goal: '把灯装上', steps: [{ id: 's1', title: '下单' }] }]
    },
    {
        key: 'media-project',
        label: '联合媒体制作',
        method: 'manageMediaProject',
        mode: 'state',
        modeText: '台账由参数给（建项目 → 交提案 → 批准 → 发布，一路传 state）',
        hint: '媒体台账 / 项目定义（title）/ 提案（content）',
        args: [{}, { title: '合拍短片' }, { content: '第一稿' }]
    },
    {
        key: 'mentorship',
        label: '师徒实践暂停',
        method: 'pauseMentorship',
        mode: 'pure',
        modeText: '纯函数（给一份实践项目，回一份冻结副本）',
        hint: '实践项目对象（skillName 等）',
        args: [{ skillName: '修灯' }]
    },
    {
        key: 'anchor-resume',
        label: '原位续办锚点',
        method: 'anchorWorkspaceResume',
        mode: 'state',
        modeText: '台账由参数给（建锚 → 排进列表 → 记台账 → 迁到 visited）',
        hint: '锚点台账 / 锚点（app + targetId）',
        args: [{}, { app: 'notes', targetId: 't1', anchorId: 'anc_1' }]
    },
    {
        key: 'scenario',
        label: '生活剧本推进',
        method: 'advanceScenario',
        mode: 'pure',
        modeText: '纯函数（剧本对象由参数给：节点 + 分支 + 目标节点）',
        hint: '剧本对象 / 当前节点号 / 选的分支号',
        args: [
            {
                id: 'sc_1',
                nodes: [
                    { id: 'n1', branches: [{ id: 'b1', targetNodeId: 'n2', label: '走' }] },
                    { id: 'n2', branches: [] }
                ]
            },
            'n1',
            'b1'
        ]
    },
    {
        key: 'response-cadence',
        label: '回应节奏与漏接包裹',
        method: 'checkResponseCadence',
        mode: 'state',
        modeText: '台账由参数给（评节奏 → 建漏接包裹 → 当场消费掉）',
        hint: '节奏台账 / 角色 / 角色元信息 / 上下文（topic）',
        args: [{}, 'char_lin', {}, { topic: '晚饭' }]
    },
    {
        key: 'proposal-verdict',
        label: '主动提案裁决',
        method: 'adjudicateProposal',
        mode: 'state',
        modeText: '裁决由参数给（approve / modify / reject），台账状态由内核回',
        hint: '提案（带 id）/ 裁决（verdict）',
        args: [{ id: 'prop_1', title: '提案' }, { verdict: 'approve' }]
    },
    {
        key: 'diff-desk',
        label: '差异编辑台',
        method: 'handleDiffEditing',
        mode: 'state',
        modeText: '台账由参数给（按决策合并段落 + 锁住第 0 段）',
        hint: '差异结果 / 决策 / 台账 / 文档号',
        args: [
            {
                diffs: [
                    { index: 0, type: 'modified', original: '第一段', modified: '第一段（改）', defaultDecision: 'accept', isLocked: false },
                    { index: 1, type: 'unchanged', original: '第二段', modified: '第二段', defaultDecision: 'keep', isLocked: false }
                ]
            },
            {},
            {},
            'doc_1'
        ]
    },
    {
        key: 'opportunities',
        label: '街区机会与节庆缺席',
        method: 'checkDistrictOpportunities',
        mode: 'pure',
        modeText: '纯函数（评估机会 + 记一条节庆缺席）',
        hint: '上下文（对象）',
        args: [{}]
    },
    {
        key: 'sharing',
        label: '共享草稿与撤销',
        method: 'controlSharing',
        mode: 'pure',
        modeText: '纯函数（建草稿 → 预览 → 标已读 → 当场撤销）',
        hint: '草稿（snippet + recipients）/ 接收人',
        args: [{ snippet: '一段', recipients: ['char_lin'] }, 'char_lin']
    }
]);
/**
 * 把一次内核返回压成一行人话。口径：ok 字段才是结论，别的字段只当证据。
 * 不返回 ok 字段的返回值（本中枢过半包装都这样）写「ok 字段没给」，不写成成功。
 */
export function coordLineOf(res) {
    if (res === undefined) return '内核没有返回值（undefined，不是 ok）';
    if (res === null) return '内核回了 null（不是 ok）';
    if (typeof res !== 'object') return '内核回了 ' + String(res);
    let brief = '';
    try {
        brief = JSON.stringify(res);
    } catch (_e) {
        brief = '[返回了对象，但序列化失败]';
    }
    if (typeof brief !== 'string' || !brief) brief = '[返回了对象，但序列化失败]';
    if (brief.length > 200) brief = brief.slice(0, 200) + ' ...';
    const face = (res.ok === true) ? 'ok=true' : ((res.ok === false) ? 'ok=false' : 'ok 字段没给');
    return face + ' · ' + brief;
}
