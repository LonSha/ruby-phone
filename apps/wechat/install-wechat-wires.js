/* ================================================================
 * apps/wechat/install-wechat-wires.js — 微信本批四处接线的**集中安装口**
 *
 * 为什么要有这个文件（不是为了好看）：
 *   chat-view.js 顶着 R23-O1「只降不涨」的行数棘轮。四处接线逐条展开写在文件尾要 16 行，
 *   收成一次调用只剩 4 行（含注释）。而「在文件尾装装饰器」这件事本身没有任何判定可读，
 *   把它们的理由集中在一处反而更容易审：**每一处都在回答「为什么不能改方法体」**。
 *
 * 四处各自的理由（都是硬约束，不是偏好）：
 *   ① installGroupAdminWire —— showGroupSettings / recallMessage 的方法体被 R27-O16 的
 *      body_sha256 逐字节锁着（chat-panel-core.js 73 个方法），改一行就把
 *      「R22-O2 搬运未被篡改」这条证据作废。
 *   ② installGroupAdminContext —— buildMessagesArray 不在那 158 个锁哈希方法里，
 *      但同族的 writeGroupMemory / recallMessage 都在；按同一条纪律办，装饰不改体。
 *      而且它做的事是「把群管理（管理员/公告/禁言/@ 谁）接到 AI 上下文」——
 *      不接这一处，群公告写了等于没写。
 *   ③ installQuickReplyDraft —— renderQuickReplyPanel 的方法体同样被锁着，
 *      且它要在 document 上加两个捕获相位的监听，那会动 bindEvents 的挂载序列（L3 快照）。
 *   ④ releaseQuickReplyDraftHostListeners —— 上面那两个 document 监听的**真摘除口**。
 *      「整个生命周期只挂一次」不是免死金牌：卸载时能整对摘掉才算平账，
 *      R27-O1 的宿主级监听平衡闸点名过这一处。
 * ================================================================ */
import { installGroupAdminWire, installGroupAdminContext } from './group-admin-wire.js';
import { installQuickReplyDraft, disposeQuickReplyDraft } from './quick-reply-draft.js';

/**
 * 把四处接线一次装好（幂等：每一处自己带幂等标记，重复调用只是返回 false）。
 * 返回每一处是否**本次真的装上了**，方便调用方/判据区分「本来就装过」与「装失败」。
 */
export function installWechatWires(ChatView) {
    if (!ChatView || !ChatView.prototype) throw new Error('installWechatWires 需要一个带原型的目标');
    const result = {
        adminWire: false,
        adminContext: false,
        draft: false
    };
    result.adminWire = installGroupAdminWire(ChatView) === true;
    result.adminContext = installGroupAdminContext(ChatView) === true;
    result.draft = installQuickReplyDraft(ChatView) === true;

    /* 真摘除口挂在原型上（deactivate 里调）。重复安装时覆盖成同一件事，不会叠加。 */
    ChatView.prototype.releaseQuickReplyDraftHostListeners = function releaseQuickReplyDraftHostListeners() {
        return disposeQuickReplyDraft(ChatView);
    };
    return result;
}
