# Agent Note: 浏览器层存量债的「到期」判据到不了

Status: implemented

## Problem

`scripts/browser-gate-run.mjs` 的到期判定原文是：

```js
const expired = !!KB.expires_at && !!curVer && curVer === KB.expires_at && fails.length > 0;
```

`expires_at` 的语义是「到这个版本必须清账」，而版本号**单调上升** —— `curVer === '4.110.0'` 只在 4.110.0 那一版成立一次，之后恒为 false。

现场实测（2026-12-04，v4.218.0）：账本 140 条全 `open`、`expires_at='4.110.0'`、当前 4.218.0、本期 0 红。门照样打印「账本到期版本 4.110.0」并以 exit 0 收场。也就是说「到期未清 ⇒ exit 1」这条纪律**从写下那天起从未被执行过**，存量债可以无限期挂着，而报告读起来完全合规。

它为什么长期没被发现：`tests/system-v4100.test.mjs` 的 D 组只能靠文本正则证 `/expired/`（「那行代码在」），证不了「它在什么输入下成立」；而 `browser-gate-run.mjs` 是 CLI，顶层就 spawn 与 exit，`import` 它等于真跑一次门，所以判据写不进去。

## Decision

把账本的判定抽成纯函数模块 `scripts/browser-ledger.mjs`（无 import、不碰 fs / process）：

- `verCmp(a, b)`：按数字段比较（`4.9.0 < 4.10.0`，字符串比较会错）。
- `ledgerExpired({curVer, expiresAt, failCount})`：`verCmp(cur, exp) >= 0` 且有红。四档口径：
  未设期限 ⇒ 不罚；早于到期 ⇒ 不罚；到期且有红 ⇒ 罚；到期但零红 ⇒ 不罚（债还完了不该再罚，只提示重写账本）。
- `ledgerZeroHit({knownTotal, knownHitCount})`：账本挂着但本期一条没命中 ⇒ 摘要里必须说出来（基线已过期），
  但**不自动清账** —— 清账要人签字（`--update-known` 是显式动作）。

门改为调这两个函数，并打印零命中提示。判据 `tests/browser-ledger.test.mjs` 15 条，其中 B1 **逐字复刻修前表达式**并断言它在本现场为 `false`、新函数为 `true` —— 负控制钉的是缺陷本身，不是「函数存在」。

## Alternatives considered

- **只把 `===` 改成 `>=` 留在原文件里**：最小改动，但判据仍只能用文本正则证，下一次同样的「写了但到不了」还会发生。抽成纯函数是为了让判据能真调。
- **到期就自动清账**：会让「偶发 flaky（`o1-shell-smoke.icons-paged` / `o6-motion-throttle.o6m-background-throttle`）重新出现」变成永久噪声，且没人对清账负责。清账保留为显式动作。
- **把判据直接写在 `browser-gate-run.mjs` 里并加 `--self-test` 开关**：等于在门里塞一个测试运行器，门的职责会糊掉。

## Consequences

到期纪律现在真的会触发：只要有红且版本过了到期版本，门 exit 1 并点名。零红时不再假红，但会提示账本已可重写（当前 140 条一条都不命中，账本已失去基线意义）。

本版顺带跑出的两件事实：o8 场景的 4 条新增红是**判据漏跟产品变更**（`af8a2e69` 把秒表/计时器接成真页签后 `.cl-absent` 收窄），改判据后全矩阵 **34 场景 × 4 视口 = 1696 读数 · fail=0**。

**没做到的**：`npm run check` 的静态门只跑了定向那 19 道（全绿），`upstream-face` 未跑；账本 140 条未清账（要人签字）；o6m/o2 那两条 flaky 的成因仍未修，只是本期没复现。

## Related notes

与[浏览器冻结证据与本次观测分别对账](../testing/2026-11-03-browser-evidence-identity.md)互补：彼篇讲「冻结事实的时间身份」，本篇讲「冻结期限到了却没被执行」——两者都属「账本口径与门口径脱钩」。