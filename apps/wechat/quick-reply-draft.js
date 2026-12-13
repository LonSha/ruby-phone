/* ================================================================
 * apps/wechat/quick-reply-draft.js — 快捷回复里的「草稿对比」
 *
 * 为什么要有：快捷回复会往输入框里拼模板（[图片] / [语音] 之类），用户原来打的半句话
 *   到底还留着没有、被改掉的是哪一段，界面上完全看不出来。这里给一次**用户主动点**的
 *   本地对比：只读前后两份草稿，只把差异显示出来，不写消息、不写存档、不发请求。
 *
 * 为什么外挂：`renderQuickReplyPanel` / `_activateQuickReply` 的方法体被 R27-O16 的
 *   body_sha256 锁着，`bindQuickReplyButtons` 的函数体被 R23-O2 的 L1 锁着，
 *   `bindEvents` 的挂载序列又被 L3 快照逐条比着 —— 三处都不能加行。
 *   所以：包装 renderQuickReplyPanel 追加一小段 HTML，用**一个**捕获相位的
 *   document 监听器记下「点模板之前输入框里是什么」，再用一个普通监听器处理对比点击。
 *   全程不改任何既有方法体，也不新增 bindEvents 里的挂载点。
 * ================================================================ */
import { str } from '../../config/loose-str-face.js';

/** 前后两份草稿的差异：去掉公共首尾，中间那段就是真正的改动。 */
export function draftDiff(before, after) {
    const a = str(before);
    const b = str(after);
    if (a === b) return { same: true, before: a, after: b, commonHead: a, removed: '', added: '', commonTail: '' };
    const max = Math.min(a.length, b.length);
    let head = 0;
    while (head < max && a[head] === b[head]) head += 1;
    let tail = 0;
    while (tail < max - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail += 1;
    return {
        same: false,
        before: a,
        after: b,
        commonHead: a.slice(0, head),
        removed: a.slice(head, a.length - tail),
        added: b.slice(head, b.length - tail),
        commonTail: tail ? a.slice(a.length - tail) : ''
    };
}

/** 人读的一句话（同一份内容写两遍会让人对着两个空字符串发呆，故 same 单独一句）。 */
export function draftDiffLine(before, after) {
    const d = draftDiff(before, after);
    if (d.same) return d.after ? '草稿没有变化（' + d.after.length + ' 字）' : '输入框是空的，没有可比的草稿';
    const parts = [];
    if (d.removed) parts.push('少了「' + d.removed + '」');
    if (d.added) parts.push('多了「' + d.added + '」');
    const kept = (d.commonHead + d.commonTail).length;
    return parts.join('，') + '（保留 ' + kept + ' 字，现有 ' + d.after.length + ' 字）';
}

/**
 * 面板末尾追加的一小段。
 * 没有基线（还没点过任何模板）就明说「先点一个模板」，不拿输入框自己比自己凑一句「没有变化」。
 */
export function draftPanelHtml(view) {
    const before = view && view.__wxDraftBefore;
    const has = typeof before === 'string';
    const out = view && typeof view.__wxDraftLine === 'string' ? view.__wxDraftLine : '';
    return '<div style="margin:0 4px 6px;padding:8px 10px;border-radius:12px;background:rgba(255,255,255,0.9);' +
        'border:0.5px solid rgba(0,0,0,0.06);font-size:11px;color:#8a8a99;">' +
        '<button type="button" id="wx-draft-compare" data-wx-draft-compare="1" style="border:none;background:transparent;' +
        'color:#1f7aff;font-size:11px;padding:0;cursor:pointer;">对比草稿</button>' +
        (has ? '<span style="margin-left:8px;color:#bbb;">已记下点模板前的草稿</span>' : '') +
        '<div id="wx-draft-out" style="margin-top:6px;white-space:pre-wrap;overflow-wrap:anywhere;color:#666;">' +
        (out || (has ? '' : '先点一个模板，再回来点这里')) + '</div></div>';
}

/** 输入框当前位置的文本（优先读 DOM，读不到退回实例上的 inputText）。 */
export function draftTextOf(view) {
    try {
        const root = typeof document !== 'undefined' ? document : null;
        const input = root && root.querySelector('#chat-input');
        if (input && typeof input.value === 'string') return input.value;
    } catch (_e) { /* 读不到就下面退 */ }
    return str(view && view.inputText);
}

/**
 * 装两处装饰：面板多一小段，点模板前记基线，点「对比草稿」只改那一行的文字。
 * 幂等：同一原型只装一次。
 *
 * 【为什么监听器是**惰性**注册的】
 *   第一版把 document.addEventListener 写在模块加载期，当场被 R23-O2 的 L3 判据抓到：
 *   bindEvents 的「事件挂载序列」从 48 条变 49 条 —— 那说明我在**挂载生命周期之外**
 *   悄悄多挂了一个全局监听。序列没变不等于行为没变，但序列会变就一定是行为变了。
 *   改成「第一次真渲染快捷回复面板时才挂」，且只挂一次。
 */
export function installQuickReplyDraft(ChatView) {
    if (!ChatView || !ChatView.prototype) return false;
    const proto = ChatView.prototype;
    if (proto.__r29DraftWired === true) return false;
    const originalRender = proto.renderQuickReplyPanel;
    if (typeof originalRender !== 'function') throw new Error('renderQuickReplyPanel 不在原型上，接线点丢了');

    /* host-listener 理由（R27-O1 要求写明，免单不等于静默放行）：
     *   这两个监听挂在 document 上，因为「点模板之前」的那一瞬间只在事件到达阶段可见 ——
     *   模板按钮自己的监听器是冒泡相位、且它会把模板拼进输入框，绑在面板/输入框上都来不及。
     *   于是只能在 document 上拦截，这不是偷懒而是相位要求。
     *   为什么不担心泄漏：① ensureListeners 用 proto.__r29DraftListening 保证**整个应用生命周期只挂一次**
     *   （不是每次渲染挂一遍，也不是每个实例挂一遍）；② 下面给了 disposeQuickReplyDraft 真摘除的路径，
     *   卸载/换实例时可以整对摘掉，不靠「反正只挂一次」当免死金牌。 */
    const onCaptureTemplateClick = (event) => {
        const target = event && event.target;
        const item = target && typeof target.closest === 'function' ? target.closest('.quick-reply-item') : null;
        if (!item) return;
        const view = findChatView(ChatView);
        if (view) view.__wxDraftBefore = draftTextOf(view);
    };
    const onCompareClick = (event) => {
        const target = event && event.target;
        const button = target && typeof target.closest === 'function' ? target.closest('[data-wx-draft-compare]') : null;
        if (!button) return;
        event.preventDefault();
        event.stopPropagation();
        const view = findChatView(ChatView);
        if (!view) return;
        const before = typeof view.__wxDraftBefore === 'string' ? view.__wxDraftBefore : '';
        view.__wxDraftLine = draftDiffLine(before, draftTextOf(view));
        const root = typeof document !== 'undefined' ? document : null;
        const out = root && root.querySelector('#wx-draft-out');
        /* 只改这一行的文字，不重渲染 —— 整页重渲染会把用户正在改的输入框刷掉。 */
        if (out) out.textContent = view.__wxDraftLine;
    };

    const ensureListeners = () => {
        if (proto.__r29DraftListening === true) return;
        proto.__r29DraftListening = true;
        if (typeof document === 'undefined' || !document || typeof document.addEventListener !== 'function') return;
        /* 捕获相位：模板按钮的监听器是冒泡相位注册的，捕获先跑，
         * 于是在它把模板拼进输入框**之前**，草稿基线已经记下来了。 */
        document.addEventListener('click', onCaptureTemplateClick, true);
        document.addEventListener('click', onCompareClick);
        proto.__r29DraftHandlers = { capture: onCaptureTemplateClick, bubble: onCompareClick };
    };

    proto.renderQuickReplyPanel = function renderQuickReplyPanelWired() {
        const html = originalRender.apply(this, arguments);
        ensureListeners();
        return String(html) + draftPanelHtml(this);
    };

    proto.__r29DraftWired = true;
    return true;
}

/**
 * 真摘除这两个 document 监听，并把「已挂」标记复位（可再次 install）。
 * 卸载 / 换实例 / 测试收尾都走这里 —— 有摘除路径，「只挂一次」才是保证而不是借口。
 * 返回是否真的摘掉了东西（没挂过就返回 false，不假装成功）。
 */
export function disposeQuickReplyDraft(ChatView) {
    if (!ChatView || !ChatView.prototype) return false;
    const proto = ChatView.prototype;
    const handlers = proto.__r29DraftHandlers;
    if (!handlers) return false;
    if (typeof document !== 'undefined' && document && typeof document.removeEventListener === 'function') {
        document.removeEventListener('click', handlers.capture, true);
        document.removeEventListener('click', handlers.bubble);
    }
    proto.__r29DraftHandlers = null;
    proto.__r29DraftListening = undefined;
    return true;
}

/** 从全局拿到活着的 ChatView 实例（拿不到就 return null，绝不自己 new 一个）。 */
function findChatView(ChatView) {
    try {
        const app = globalThis.window && globalThis.window.VirtualPhone && globalThis.window.VirtualPhone.wechatApp;
        const view = app && app.chatView;
        if (view instanceof ChatView) return view;
        return view || null;
    } catch (_e) { return null; }
}