/* ================================================================
 * apps/wechat/group-admin.js — 群管理内核（角色 / 禁言 / 邀请 / 公告 / 回执 / 审计）
 *
 * 为什么单独一个文件：chat-view.js 顶着 R23-O1 的行数天花板（只降不涨），
 *   chat-panel-core.js 的 73 个方法体又被 S1 的 body_sha256 逐字节锁着 ——
 *   两边都不许再塞逻辑。群管理这一族判定就落在本文件，界面那侧只做挂载。
 *
 * 口径（本文件定死的，不是设想）：
 *   · 群设置只存在群对象自己身上（chat.groupAdmin），不另开全局表 ——
 *     另开一张表就有了第二个出处，跨群串改正是那么来的；
 *   · 名单按微信里的名字存（与 chat.members 同一种键），存之前必须唯一匹配，
 *     匹配不上或多解一律拒收（宁可不动，也不猜一个人出来）；
 *   · 每次改动在同一处写一条审计（最多 60 条），不靠调用方补记；
 *   · 保存失败回滚到改动前的快照 —— 报「操作失败」时数据里不能留半个改动。
 * ================================================================ */
import { wallNow } from '../../config/time-source.js';
import { str } from '../../config/loose-str-face.js';

export const GROUP_AUDIT_MAX = 60;
export const GROUP_NOTICE_MAX = 300;
export const GROUP_REVIEW_TAIL = 20;

/** 群设置快照。字段坏了（名单不是数组）就明说坏掉，不静默当空名单用。 */
export function policy(chat) {
    const raw = (chat && chat.groupAdmin) || {};
    const state = { admins: [], muted: [], history: [], notice: '', ...raw };
    for (const key of ['admins', 'muted', 'history']) {
        if (!Array.isArray(state[key])) throw new Error('群设置损坏：' + key + ' 不是名单');
    }
    state.notice = str(state.notice);
    return state;
}

/** 写一条审计并返回它。新条目在前，只留最近 60 条。 */
export function auditGroup(chat, line) {
    const state = policy(chat);
    const entry = { at: wallNow(), line: str(line) };
    chat.groupAdmin = { ...state, history: [entry, ...state.history].slice(0, GROUP_AUDIT_MAX) };
    return entry;
}

/** 成员被移出群：管理员 / 禁言两张名单跟着清，否则名单里留着走掉的人。 */
export function forgetMember(chat, name) {
    const target = str(name);
    if (!target) return false;
    const state = policy(chat);
    let touched = false;
    for (const key of ['admins', 'muted']) {
        const next = state[key].filter(item => item !== target);
        if (next.length !== state[key].length) touched = true;
        state[key] = next;
    }
    if (!touched) return false;
    chat.groupAdmin = state;
    auditGroup(chat, '移出成员 ' + target);
    return true;
}

/** 成员改名：两张名单跟着改。没进名单的人改名不算改动，不写审计。 */
export function renameMember(chat, before, after) {
    const from = str(before);
    const to = str(after);
    if (!chat || !chat.groupAdmin || !from || !to || from === to) return false;
    const state = policy(chat);
    let touched = false;
    for (const key of ['admins', 'muted']) {
        const next = state[key].map(item => (item === from ? to : item));
        if (next.some((item, i) => item !== state[key][i])) touched = true;
        state[key] = next;
    }
    if (!touched) return false;
    chat.groupAdmin = state;
    auditGroup(chat, '成员改名 ' + from + ' 改成 ' + to);
    return true;
}

/**
 * 这个发送者能不能在群里发言。
 * 禁言名单按名字存，而消息里的 from 可能是别名 —— 三条都查：
 *   原文 / 唯一匹配到的成员名 / 全部候选名。任一条命中即禁言。
 * 用户自己（me）与系统消息永不拦（拦了就没人能解禁）。
 */
export function allowGroupSender(data, chat, sender) {
    const raw = str(sender);
    if (!chat || chat.type !== 'group' || !chat.groupAdmin) return true;
    if (!raw || raw === 'me' || raw === 'system') return true;
    const state = policy(chat);
    if (!state.muted.length) return true;
    if (state.muted.includes(raw)) return false;
    let detail = null;
    try { detail = data.resolveGroupSpeakerDetail(chat.id, raw); } catch (_e) { detail = null; }
    if (!detail) return true;
    const memberName = str(detail.member && detail.member.name);
    if (memberName && state.muted.includes(memberName)) return false;
    const candidates = Array.isArray(detail.candidates) ? detail.candidates : [];
    return !candidates.some(item => state.muted.includes(str(item && item.name)));
}

/**
 * 群管理怎么进提示词。
 * 只有「用户最新一条文本里明确 @ 了唯一一个人」才强制发言；
 * 匹配不上、多解、被禁言，一律不强制（猜一个人上来发言比不发言更糟）。
 */
export function groupInstructions(data, chat) {
    if (!chat || chat.type !== 'group') return '';
    const state = policy(chat);
    const lines = [];
    if (state.admins.length) lines.push('群管理员（主持讨论）' + state.admins.join('、'));
    if (state.notice) lines.push('群公告（群内留言）' + state.notice);
    if (state.muted.length) lines.push('以下成员已禁言，不得代其发言：' + state.muted.join('、'));

    const messages = data.getMessages(chat.id);
    const last = Array.isArray(messages) && messages.length ? messages[messages.length - 1] : null;
    if (last && last.from === 'me' && last.type === 'text' && !last.recalled) {
        const tags = Array.from(str(last.content).matchAll(/(?:^|\s)@([^\s，。！？、,:：!?]+)/gu), m => m[1]);
        const unique = Array.from(new Set(tags));
        const names = [];
        for (const name of unique) {
            let info = null;
            try { info = data.resolveGroupSpeakerIdentity(chat.id, name); } catch (_e) { info = null; }
            if (!info || info.ambiguous === true) continue;
            if (!info.member || str(info.member.name) !== name) continue;
            if (state.muted.includes(name)) continue;
            names.push(name);
        }
        if (names.length === 1 && unique.length === 1) {
            lines.push(data.buildGroupForceSpeakInstruction(names[0], {
                customPrompt: '本轮只由 {charName} 按原群聊格式发言。'
            }));
        } else if (names.length > 1) {
            lines.push('本轮优先回应 ' + names.join('、'));
        }
    }
    return lines.length ? '\n' + lines.join('\n') : '';
}

/* ---------------- 改设置（校验 / 保存 / 回滚 / 回执） ---------------- */

const pending = new WeakSet();

/** 公告校验：1 至 300 字，且必须真的换了内容。 */
export function noticeGuard(state, value) {
    const next = str(value);
    if (!next) throw new Error('请填写 1 至 300 字公告');
    if (next.length > GROUP_NOTICE_MAX) throw new Error('公告超过 ' + GROUP_NOTICE_MAX + ' 字');
    if (next === state.notice) throw new Error('公告内容未变化');
    return next;
}

/** 成员名必须唯一匹配群里某一个人（匹配不上 / 多解都拒收）。 */
export function memberGuard(data, chat, value) {
    const name = str(value);
    if (!name) throw new Error('请先选一位群成员');
    const detail = data.resolveGroupSpeakerDetail(chat.id, name);
    const peak = detail && detail.member;
    if (!peak || str(peak.name) !== name) throw new Error('请重新选择唯一群成员');
    return name;
}

/**
 * 改一项群设置，返回回执文案。
 * 顺序是刻意的：先算出完整新快照，再落盘，落盘失败整份回滚；
 * 公告的系统消息只在落盘成功之后才发 —— 发不出去就说「公告已保存、消息未发出」，
 * 不能先把「已发出」报出去。
 */
export async function changePolicy(data, chat, kind, value) {
    if (!chat || chat.type !== 'group') throw new Error('这不是群聊');
    if (pending.has(chat)) throw new Error('群设置正在保存');
    const prev = chat.groupAdmin;
    const state = policy(chat);
    let line;
    if (kind === 'notice') {
        const next = noticeGuard(state, value);
        state.notice = next;
        line = '发布群公告 ' + next;
    } else if (kind === 'role' || kind === 'muted') {
        const name = memberGuard(data, chat, value);
        const key = kind === 'role' ? 'admins' : 'muted';
        const off = state[key].includes(name);
        state[key] = off ? state[key].filter(item => item !== name) : [...state[key], name];
        const head = kind === 'role' ? (off ? '解除管理员 ' : '设为管理员 ') : (off ? '解除禁言 ' : '禁言 ');
        line = head + name;
    } else {
        throw new Error('未知的群设置项 ' + str(kind));
    }
    chat.groupAdmin = state;
    const receipt = auditGroup(chat, line);
    const applied = chat.groupAdmin;
    pending.add(chat);
    try {
        if (await data.saveData() === false) throw new Error('群设置保存失败');
    } catch (e) {
        if (chat.groupAdmin === applied) chat.groupAdmin = prev;
        throw e;
    } finally {
        pending.delete(chat);
    }
    if (kind === 'notice' && data.getChat(chat.id) === chat) {
        const sent = data.addMessage(chat.id, { type: 'system', from: 'system', content: line });
        if (sent === false) throw new Error('公告已保存，群消息未发出');
    }
    return receipt.line;
}

/* ---------------- AI 复盘 ---------------- */

/** 把最近 20 条文字消息交给 AI 复盘，只回可读的那几句评价。 */
export async function reviewGroup(data, chat) {
    const messages = data.getMessages(chat.id);
    if (!Array.isArray(messages)) throw new Error('群消息读不到');
    const rows = messages
        .filter(m => m && m.type === 'text' && !m.recalled && !m.revoked && !m.withdrawn && str(m.content))
        .slice(-GROUP_REVIEW_TAIL)
        .map(m => [m.from === 'me' ? 'User' : str(m.from), str(m.content).slice(0, 400)]);
    if (!rows.length) return '暂无可复盘的文字消息';
    const raw = await data.sendToAI([
        { role: 'system', content: data.buildGroupCritiquePrompt() },
        { role: 'user', content: JSON.stringify(rows) }
    ]);
    const report = data.parseGroupCritique(raw);
    const director = report && report.directorCritique;
    const lines = [director && director.pacing, director && director.spotlight];
    if (director && Array.isArray(director.suggestions)) lines.push(...director.suggestions);
    const members = data.getGroupMembers(chat.id);
    const critiques = (report && report.characterCritiques) || {};
    for (const [name, item] of Object.entries(critiques)) {
        if (!members.some(m => m.name === name)) continue;
        lines.push(name, item && item.consistency, item && item.interaction);
    }
    const text = lines.filter(line => typeof line === 'string' && line.trim()).join('\n');
    if (!text) throw new Error('复盘结果缺少节奏、焦点或角色评价');
    return text;
}

/* ---------------- 界面 ---------------- */

/* 移出 / 改名：名单上的管理员与禁言标记必须跟着人走 —— 否则走掉的人还留在禁言名单里，
 * 改了名的人从名单里「消失」、于是能说本该被禁言的话。这两件不是可选功能，是名单一致性的入口。 */
export const groupPanel =
    '<details id="wx-group-admin" style="background:#fff;margin-bottom:10px;padding:14px 16px;">' +
    '<summary style="font-size:14px;color:#111;">群管理与复盘</summary>' +
    '<p id="wx-notice" style="font-size:12px;color:#576b95;white-space:pre-wrap;"></p>' +
    '<p style="display:flex;gap:8px;align-items:center;margin:8px 0;">' +
    '<select id="wx-person" aria-label="群成员" style="flex:1;min-width:0;padding:6px;"></select>' +
    '<button type="button" id="wx-role">切换管理员</button>' +
    '<button type="button" id="wx-muted">切换禁言</button></p>' +
    '<p style="display:flex;gap:8px;margin:8px 0;">' +
    '<input id="wx-notice-text" maxlength="300" placeholder="群公告" style="flex:1;min-width:0;padding:6px;">' +
    '<button type="button" id="wx-publish">发布公告</button></p>' +
    '<p style="display:flex;gap:8px;margin:8px 0;">' +
    '<input id="wx-invite" maxlength="40" placeholder="邀请好友名字" style="flex:1;min-width:0;padding:6px;">' +
    '<button type="button" id="wx-invite-btn">邀请进群</button></p>' +
    '<p style="display:flex;gap:8px;margin:8px 0;">' +
    '<button type="button" id="wx-kick">移出选中成员</button>' +
    '<input id="wx-rename" maxlength="40" placeholder="改成新名字" style="flex:1;min-width:0;padding:6px;">' +
    '<button type="button" id="wx-rename-btn">改名</button></p>' +
    '<p style="display:flex;gap:8px;margin:8px 0;">' +
    '<input id="wx-task" maxlength="300" placeholder="任务标题、子项一、子项二" style="flex:1;min-width:0;padding:6px;">' +
    '<button type="button" id="wx-create">发布任务</button></p>' +
    '<div id="wx-tasks" style="font-size:12px;color:#666;white-space:pre-wrap;"></div>' +
    '<p><button type="button" id="wx-review">发送最近 20 条群文本给 AI 复盘</button></p>' +
    '<div role="status" id="wx-receipt" style="font-size:12px;color:#888;white-space:pre-wrap;overflow-wrap:anywhere;"></div>' +
    '<details style="margin-top:10px;"><summary style="font-size:12px;color:#888;">操作记录（最近 60 条）</summary>' +
    '<div id="wx-audit" style="font-size:11px;color:#999;white-space:pre-wrap;overflow-wrap:anywhere;"></div></details>' +
    '</details>';

/** 把面板画一遍（纯读，不写任何东西）。 */
export function paintGroupPanel(data, chat, query) {
    const el = id => query('#wx-' + id);
    const state = policy(chat);
    const select = el('person');
    if (select) {
        const previous = str(select.value);
        const members = data.getGroupMembers(chat.id);
        const options = members.map(({ name }) => {
            const marks = [];
            if (state.admins.includes(name)) marks.push('管理员');
            if (state.muted.includes(name)) marks.push('禁言中');
            marks.push('成员');
            return { value: name, text: name + ' · ' + marks.join(' · ') };
        });
        const doc = select.ownerDocument
            || (typeof document !== 'undefined' ? document : null);
        if (doc && typeof doc.createElement === 'function') {
            select.replaceChildren(...options.map(({ value, text }) => {
                const option = doc.createElement('option');
                option.value = value;
                option.textContent = text;
                return option;
            }));
        }
        if (options.some(item => item.value === previous)) select.value = previous;
    }
    const notice = el('notice');
    if (notice) notice.textContent = state.notice || '尚未发布群公告';
    const audit = el('audit');
    if (audit) {
        audit.textContent = state.history
            .map(row => new Date(row.at).toLocaleString() + ' ' + row.line)
            .join('\n') || '暂无操作记录';
    }
    const tasks = el('tasks');
    if (tasks) {
        const list = Array.isArray(chat.collaborationTasks) ? chat.collaborationTasks : [];
        tasks.textContent = list
            .map(task => task.title + ' · ' + (task.items || []).map(item => item.title).join('、'))
            .join(' / ') || '暂无协同任务';
    }
    return state;
}

/**
 * 面板事件绑定。
 * 每一下点击都先过 `current()`：会话换了、群换了、群对象不是当前那一个，就什么都不做 ——
 * 面板画的可能是旧画面，不能拿旧画面去改新的那一群。
 */
export function bindGroupPanel(app, chat, query) {
    const el = id => query('#wx-' + id);
    const out = el('receipt');
    if (!out) return null;
    const data = app.wechatData;
    if (!data || typeof data.getGroupMembers !== 'function') {
        out.textContent = '群成员接口未加载';
        return null;
    }
    const session = app.storage && app.storage.currentConversationId;
    const current = () => {
        const live = app.storage && app.storage.currentConversationId;
        const now = app.currentChat && app.currentChat.id;
        return live === session && now === chat.id && data.getChat(chat.id) === chat;
    };
    try {
        paintGroupPanel(data, chat, query);
    } catch (e) {
        out.textContent = '读取群设置失败 ' + e.message;
        return null;
    }
    let busy = false;
    const run = (id, fn) => {
        const button = el(id);
        if (!button || typeof button.addEventListener !== 'function') return;
        button.addEventListener('click', async () => {
            if (busy || !current()) return;
            busy = true;
            out.textContent = '处理中…';
            try {
                const message = await fn();
                if (current()) {
                    paintGroupPanel(data, chat, query);
                    out.textContent = message;
                }
            } catch (e) {
                if (current()) out.textContent = '操作失败 ' + e.message;
            } finally {
                busy = false;
            }
        });
    };
    for (const kind of ['role', 'muted']) {
        run(kind, () => changePolicy(data, chat, kind, el('person') && el('person').value));
    }
    run('publish', () => changePolicy(data, chat, 'notice', str(el('notice-text') && el('notice-text').value)));
    run('review', () => reviewGroup(data, chat));
    run('invite-btn', () => {
        const name = str(el('invite') && el('invite').value);
        if (!name) throw new Error('请填写要邀请的人');
        const added = data.addGroupMember(chat.id, name);
        if (added === false) throw new Error('这个人已经在群里');
        if (added !== true) throw new Error('这个会话不是群聊，加不了成员');
        if (el('invite')) el('invite').value = '';
        return '已邀请 ' + name + ' 进群';
    });
    run('create', () => {
        const parts = str(el('task') && el('task').value).split(/[、,，]/).map(str).filter(Boolean);
        const [title, ...items] = parts;
        if (!title || !items.length) throw new Error('请填标题和至少一个子项');
        const info = data.getUserInfo ? data.getUserInfo() : null;
        const result = data.postGroupCollaborationTask(chat.id, {
            title,
            items,
            initiator: (info && info.name) || '我'
        });
        if (!result || result.ok !== true) throw new Error((result && result.reason) || '协同任务未发布');
        if (el('task')) el('task').value = '';
        return '已发布 ' + result.task.title;
    });
    /* 移出：先从成员名单里真删，删成功才清管理员/禁言两张名单。
     * 反过来（先清名单再删人）会出现「人被删掉了、名单也清了、但删人其实失败了」的半截状态：
     * 那时人会回到群里，却已经不在任何一张名单上 —— 比不删更糟。 */
    run('kick', () => {
        const name = str(el('person') && el('person').value);
        if (!name) throw new Error('先在列表里选中一个成员');
        const removed = data.removeGroupMember
            ? data.removeGroupMember(chat.id, name)
            : false;
        if (removed !== true) throw new Error(removed === false ? '这个人不在群里了' : '这个会话不是群聊');
        const cleaned = forgetMember(chat, name);
        return cleaned ? '已移出 ' + name + '，并从管理员/禁言名单里清掉' : '已移出 ' + name + '（名单里本来就没有他）';
    });
    /* 改名：真名与名单一起改。数据层已有 updateGroupMemberProfile（它会同时改成员名单、
 * 历史消息里的 from/sender/senderName 与引用、以及性别/头像映射），所以不另造一个
 * 「只改名字字符串」的接口 —— 那样历史消息里会留下旧名字，出现「同一个人两个称呼」。
 * 顺序是「先改真名 → 再改名单」：改名没成就不动名单，否则名单会指向一个不存在的人。 */
    run('rename-btn', async () => {
        const before = str(el('person') && el('person').value);
        const after = str(el('rename') && el('rename').value);
        if (!before) throw new Error('先在列表里选中一个成员');
        if (!after) throw new Error('请填新名字');
        if (after === before) throw new Error('新名字和原名一样');
        if (typeof data.updateGroupMemberProfile !== 'function') throw new Error('群成员改名接口未加载');
        const renamed = await data.updateGroupMemberProfile(chat.id, before, { name: after });
        if (renamed !== true) {
            throw new Error('改不了名（重名，或这个人不在群里、或不是群聊）——名单没有改动');
        }
        const moved = renameMember(chat, before, after);
        if (el('rename')) el('rename').value = '';
        return moved ? '已把 ' + before + ' 改名为 ' + after + '，名单跟着改了' : '已改名为 ' + after + '（名单里本来就没有他）';
    });
    return { current, paint: () => paintGroupPanel(data, chat, query) };
}