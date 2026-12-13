/* ============================================================
 * tests/r29_wx1_vote_card_kind.test.mjs — 群投票卡的「类别徽标 + 三态图例」[R29-WX1]
 * ------------------------------------------------------------
 * 这一条**不是**为了给新 UI 撑门面，而是为了钉住一个已经真发生过的缺陷：
 *
 *   R29-WX1 在 `chat-render-core.js` 的 `_renderGroupVoteCard` 里加了类别徽标与图例，
 *   视图按仓内纪律去 `this.app.voteOptionKindIds()` / `voteVerdictLabel()` 读文案。
 *   但那四个方法**在全仓一个都不存在** —— 真源在 `GroupVote` 上叫
 *   `optionKindIds` / `verdictIds`（没有 `vote` 前缀），而 `WechatApp` 也**没转发**。
 *   于是视图里 `typeof this.app.voteOptionKindIds === 'function'` 恒为假 ⇒
 *   徽标永远是 ''、图例永远不出现，**一行都没执行过**，而当时的所有门禁全绿
 *   （因为它们只验「代码里有这段字符串」，没验「这段到底跑不跑」）。
 *
 * 所以本文件的判据是**行为判据**：
 *   ① 真的去渲染一张卡，断言输出 HTML 里**确实出现** `message-group-vote-kind`
 *      / `message-group-vote-legend-item`（不是源码里有，是产物里有）；
 *   ② 认不出的类别**不许**印出来（内核 label 出口对未知值会回落成原始字符串，
 *      直接摆就会把 `bogus` 当类别名印在卡上）；
 *   ③ 图例三项的**顺序与文案**必须与契约表逐字一致（视图不写第二份三态表）；
 *   ④ 负控制：把 app 层那四个转发**摘掉**，同一段渲染必须**退化成不摆** ——
 *      这条是「接线在不在」的探针，没有它，①只在恰好有人接对线时才通过，接错了也过。
 *
 * 口径边界（诚实写明）：
 *   · 用 `_chat_render_snapshot.mjs` 的 DOM 替身 + 视图壳（与 R22-O1 快照同源），
 *     不启真机、不启 App 全图；
 *   · 断言对象是**字符串产物**，等价于断言 DOM 结构；
 *   · 不覆盖样式（`message-group-vote-kind` 有没有 CSS 是另一件事，不在本判据里）。
 * ============================================================ */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { installSnapshotDom, makeSnapshotView } from './_chat_render_snapshot.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const at = (rel) => pathToFileURL(path.join(ROOT, rel)).href;

const { ChatView } = await import(at('apps/wechat/chat-view.js'));
const {
    GV_OPTION_KINDS, GV_KIND_LABEL, GV_VERDICTS, GV_VERDICT_LABEL,
} = await import(at('config/group-vote-contract.js'));

/** 一份「三行选项、其中一行类别是伪造值」的投票读数。 */
function fakePack() {
    return {
        read: {
            tally: [
                { optionId: 'o-time', label: '周六下午', kind: 'time', support: 3, oppose: 0, abstain: 0 },
                { optionId: 'o-place', label: '老地方', kind: 'place', support: 0, oppose: 0, abstain: 0 },
                { optionId: 'o-bogus', label: '随便', kind: 'bogus', support: 1, oppose: 0, abstain: 0 },
            ],
            tied: [],
            leader: 'o-time',
        },
        picked: 'o-time',
    };
}
const MSG = {
    id: 'vote-1',
    type: 'group_vote',
    groupVote: { question: '周末去爬山吗？', round: 1, options: [{ id: 'o-time', label: '周六下午' }] },
};

/** 渲染一张卡。`wire=false` 表示**不装** app 层那四个转发（负控制用）。 */
function renderCard({ wire }) {
    const restore = installSnapshotDom();
    try {
        const { view } = makeSnapshotView(ChatView, undefined);
        view.app.votePack = fakePack;
        if (wire) {
            /* 与 wechat-app.js 里那四条转发**同语义**：id 取内核表、标签回落成原值。
             * 这里不重新实现判定 —— 表本身从 config/group-vote-contract.js 真读。 */
            Object.assign(view.app, {
                voteOptionKindIds: () => GV_OPTION_KINDS.slice(),
                voteOptionKindLabel: (k) => GV_KIND_LABEL[k] || String(k == null ? '' : k),
                voteVerdictIds: () => GV_VERDICTS.slice(),
                voteVerdictLabel: (v) => GV_VERDICT_LABEL[v] || String(v == null ? '' : v),
            });
        }
        return view._renderGroupVoteCard(MSG);
    } finally {
        restore();
    }
}

test('R29-WX1 行为：接线在盘时，卡上真的出现类别徽标（产物里有，不是源码里有）', () => {
    const html = renderCard({ wire: true });
    const spans = html.match(/class="message-group-vote-kind"/g) || [];
    assert.equal(spans.length, 2, '三条选项里有两条是真类别（time / place），应摆两个徽标：\n' + html);
    assert.match(html, /data-kind="time"[^>]*>时间</, '类别 time 必须摆成「时间」');
    assert.match(html, /data-kind="place"[^>]*>地点</, '类别 place 必须摆成「地点」');
});

test('R29-WX1 行为：认不出的类别不许印出来（不许把伪造值当类别名）', () => {
    const html = renderCard({ wire: true });
    assert.equal(/data-kind="bogus"/.test(html), false, '认不出的类别被印在卡上：\n' + html);
    /* 它的选项行本身**照样要摆**：认不出类别 ≠ 这个选项不存在。 */
    assert.match(html, /随便/, '选项行不许因为类别认不出就消失');
});

test('R29-WX1 行为：三态图例三项齐、顺序与文案逐字同源（视图不写第二份表）', () => {
    const html = renderCard({ wire: true });
    const items = [...html.matchAll(/class="message-group-vote-legend-item" data-verdict="([^"]*)">([^<]*)</g)];
    assert.equal(items.length, 3, '图例应为三态三项：\n' + html);
    assert.deepEqual(items.map((m) => m[1]), GV_VERDICTS.slice(), '图例 id 与契约表不同源/不同序');
    assert.deepEqual(items.map((m) => m[2]), GV_VERDICTS.map((v) => GV_VERDICT_LABEL[v]), '图例文案与契约表不同源');
});

test('R29-WX1 负控制：摘掉 app 层四个转发 ⇒ 徽标与图例必须一起退化（不摆），不许假装渲染成功', () => {
    const html = renderCard({ wire: false });
    assert.equal(/message-group-vote-kind/.test(html), false, '没接线却仍摆出徽标：这条判据没接在接线上');
    assert.equal(/message-group-vote-legend/.test(html), false, '没接线却仍摆出图例');
    /* 但卡的主体必须还在：退化只退化这两块，不许把整张卡吞掉。 */
    assert.match(html, /message-group-vote-question/, '摘掉转发后连问题行都没了：退化成「整卡消失」是不可接受的');
    assert.match(html, /周六下午/, '选项行不许跟着一起消失');
});

test('R29-WX1 接线在盘：WechatApp 真的转发这四个出口（防「视图调了、app 没给」）', () => {
    const app = readFileSync(path.join(ROOT, 'apps/wechat/wechat-app.js'), 'utf8');
    /* 四个 app 层出口 → 各自必须转发到的内核方法。表写死在这里是**故意的**：
     * 这就是「视图要的名字」与「内核真名的对应关系」，是本条判据的判据。 */
    const WARES = [
        ['voteOptionKindIds', 'optionKindIds'],
        ['voteOptionKindLabel', 'optionKindLabel'],
        ['voteVerdictIds', 'verdictIds'],
        ['voteVerdictLabel', 'verdictLabel'],
    ];
    for (const [appName, kernelName] of WARES) {
        // ① 出口方法真的定义在 WechatApp 上（允许带参数：Label 那两条收一个 id）
        assert.match(app, new RegExp('^\\s{4}' + appName + '\\s*\\([^)]*\\)\\s*\\{', 'm'),
            'wechat-app.js 缺出口 ' + appName + '()');
        // ② 且方法体里真的调到了 this.groupVote.<内核名>(
        assert.ok(new RegExp('this\\.groupVote\\.' + kernelName + '\\(').test(app),
            appName + ' 必须真转发到 this.groupVote.' + kernelName + '()（只写方法壳不转发的等于空出口）');
    }
    // ③ 内核侧这四个方法真的存在（否则 above 只是转发到一个不存在的方法）
    const kernel = readFileSync(path.join(ROOT, 'apps/wechat/group-vote.js'), 'utf8');
    for (const [, kernelName] of WARES) {
        assert.match(kernel, new RegExp('^\\s{4}' + kernelName + '\\s*\\(', 'm'),
            'group-vote.js 内核缺 ' + kernelName + '()，app 层转发会落到 undefined');
    }
});

test('R29-WX1 负控制：视图里那四个名字必须带 vote 前缀（否则就是本条要抓的「名字写错、分支永假」）', () => {
    const core = readFileSync(path.join(ROOT, 'apps/wechat/chat-render-core.js'), 'utf8');
    /* 视图侧一定写 `this.app.vote*`：app 层出口都是 vote 前缀（与本文件其它七个 vote* 一致）。
     * 若哪天有人把视图改成 `this.app.optionKindIds()`，它就会**恰好**命中 GroupVote 的
     * 私有命名而被误判成「能用」—— 实际 app 层并没有这个名字。本条把这个形态钉住。 */
    for (const m of ['voteOptionKindIds', 'voteOptionKindLabel', 'voteVerdictIds', 'voteVerdictLabel']) {
        assert.ok(core.includes('this.app.' + m), '视图应经 app 层出口 this.app.' + m + ' 读文案');
        assert.equal(core.includes('this.app.' + m.replace(/^vote/, '').replace(/^./, (c) => c.toLowerCase()) + '('),
            false, '视图不许绕过 app 层直接按内核私有名叫 ' + m.replace(/^vote/, ''));
    }
});
