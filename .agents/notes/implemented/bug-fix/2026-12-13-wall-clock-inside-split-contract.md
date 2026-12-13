# Agent Note: 拆分契约下的 `Date.now()` —— 改方法体是最稳妥的错误做法

Status: implemented

## Problem

R27-O16 把 `apps/wechat/chat-view.js` 拆出四个内核：`chat-render-core.js`、`chat-text-core.js`、`chat-media-core.js`（85 方法）、`chat-panel-core.js`（73 方法）。拆分契约由 `tests/r27_o16_chat_split.test.mjs` 看守：搬走的 **158 个方法逐个记 `body_sha256`**，必须与拆分前源文件原始行**逐字节相等**。

收口时我看到 `chat-panel-core.js`（9 处）与 `chat-media-core.js`（6 处）里有裸 `Date.now()`，于是「顺手规范一下」，全部改成 `wallNow()`。逻辑上完全正确——这些确实是墙钟用途。结果：

```
✖ S1 158 个方法 body_sha256 必须等于拆分前真值
  85 与 73 个方法不再相等
```

改 `Date.now()` → `wallNow()` 改的是**方法体文本**，而 `body_sha256` 正守的就是「方法体一字未变」。我为了一个「更好的写法」击穿了拆分的等价证明。

更要命的是这个错误的诱惑性：纯搬迁保证了逻辑等价，而 `wallNow()` 也确实更规范，两者看起来不矛盾——直到你想起 `body_sha256` 证的是「文本没变」，不是「逻辑等价」。

## Decision

在拆分方法体内部，**保留原始的裸 `Date.now()`**，改用白名单登记用途，不走代码替换。

`tests/fixtures/bare-now-whitelist.json` 的纪律原文是「**未登记即红**——不是零容忍，是必须逐条说出理由」。本次新增两条：

- `apps/wechat/chat-media-core.js`：6 处墙钟用于生成任务及卡片 ID、发送防抖、表情重试缓存参数。
- `apps/wechat/chat-panel-core.js`：9 处墙钟用于支付标记、交易及语音队列 ID、弹层防抖、文件修改时间。理由写明「剧情回拨不应改变真实交互间隔」。

只有 `apps/settings/security-panel.js`（不在拆分契约内）真正改用了 `wallNow()`。

**must**：动任何一个在 `body_sha256` 台账里的方法之前，先查它是否属于某次拆分的取证面。是则只登记、不改体。

**never**：不把「规范化」当成可以绕过拆分契约的理由。契约要改就得同时改 `tests/audit/wechat_chat_split.json` 的 158 条真值，那等于废除等价证明，必须单独提案。

## Alternatives considered

- **改方法体，然后重算 158 条 `body_sha256`**：技术上可行，但 `body_sha256` 的全部价值在于「与拆分前源文件真值比对」。一旦重算，它就从「等价证明」退化成「快照比对」——只能证明「没再改」，证不了「搬得对」。否掉。
- **把这两文件的 `Date.now()` 从白名单里去掉，靠 `eslint` 之类静态规则放行**：白名单的语义是「逐条说理由」，放行规则是「整类不提」。后者会把 15 处真实的墙钟用途变成隐形的。否掉。
- **把 `wallNow()` 与 `Date.now()` 做成运行时等价、字节也不变**：除非 `wallNow` 的调用形态恰好等于 `Date.now()`，否则字节必变。为了凑字节去改函数名是本末倒置。否掉。

## Consequences

代价：拆分内核里永久留着裸 `Date.now()`，与「全仓唯一取数口」的方向相反；两套口径共存，读代码的人需要知道这个例外。

收益：拆分等价证明保住了机器可验性。158 条 `body_sha256` 仍然指向拆分前的真实字节，任何人后续微调这两个内核都会被立刻告知「你动了取证面」。

## Testing

- `tests/r27_o16_chat_split.test.mjs` S1–S4 复测全绿（S1 逐字节 / S2 单份实现 / S3 运行时原型 / S4 blocklist + 行数）。
- `tests/system-v4106.test.mjs`（裸 `Date.now()` 白名单判据）复测全绿，登记 215 个文件。
- 全量 706 文件 29 批串行：9,506 项 pass、fail 0。

## Related notes

- [门写了，但到不了](./2026-12-04-gate-reach-map.md)：同属「判据存在但没人跑到」的反面；本篇是「判据被主动绕过」。
- [基线读数漂了，只准重绑读数](./2026-12-13-baseline-rebind-not-lower-threshold.md)：同一轮收口，另一种「为了让测试变绿而动判据」的边界的划定。
