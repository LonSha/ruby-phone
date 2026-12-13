# Agent Note: 依赖清单不许手写 —— 闭包改成从源码算

Status: implemented

## Problem

一批套件需要回答「这个模块把谁拉进来了」。写法一直是在测试文件顶部手写一个 `CLOSURE` 常量，列出一串文件路径，再用它跟实际 import 比对。

`tests/system-v3170.test.mjs` 与 `tests/system-v3600.test.mjs` 就是这种形态。它的问题不是「不准」，而是**静默失效**：

- 模块新增一个依赖（比如 R29 这批给 story-clock 补了 `data/cheats.js`、`data/dirtytalk.js`），手写清单不会跟着变。
- 测试于是比对「手写清单 vs 手写清单」，永远相等，永远绿。
- 它看上去在验证依赖完整性，实际只验证了「常量没被改」。

这是本轮修掉的最后一个同族缺陷：前面几套是把检查指错文件，这一套是**检查对象本身是手抄的**。

## Decision

新建 `tests/_import_closure.mjs`，导出 `collectImportClosure(root, entries)`：从给定入口出发，按相对 `import` / `export … from` / 动态 `import()` 递归求闭包。v3170 与 v3600 的 `CLOSURE` 改为调用它动态计算。

解析必须踩掉三个坑，三个都是真踩出来的（`tests/import-closure.test.mjs` T1–T7 分别钉住）：

- **注释里的路径不是依赖**（T1）：`// 见 apps/x/y.js` 会把闭包撑大。⇒ 先做 token 化，只认语法位置的字符串字面量。
- **字符串里的同形字样不是依赖**（T2）：文案里出现 `import … from "./x.js"` 也不能算。⇒ 同上，靠 token 位置而非正则扫全文。
- **`?v=` 缓存后缀要去掉且不得当缺件**（T4）：否则每个带版本号的 import 都进 `missing`。

`missing` 必须真实记录（T5）：读不到的文件进 `missing`，**不许静默跳过**——静默跳过等于让「依赖不存在」也变成绿。越过仓库根的路径不进闭包（T6）。

T7 是真仓库自证：v281 三个入口的闭包是 21 个文件、零 `missing`。

**must**：新增需要「这个模块拉了谁」的判据时，用 `collectImportClosure`，不再写常量清单。

**never**：不把 `missing` 当警告。它非空就是真缺陷。

## Alternatives considered

- **继续手写，但每次改依赖时提醒自己补一行**：这正是已经失效两次的做法。提醒不是机制。否掉。
- **用现成的依赖分析包（如 `madge` / `dependency-cruiser`）**：能力足够，但本仓所有门禁脚本是零依赖手写的，引入一个带自身依赖树的工具，会让「装不上依赖就跑不了门」这个旧问题复发。且只需相对路径递归这一种形态，不值得。否掉。
- **在测试里 `import()` 真实模块再反射取 `require.cache`**：ESM 没有等价的可靠缓存反射，且会真的执行被测模块的副作用。否掉。

## Consequences

代价：多一个需要自己维护的解析器（约 180 行），它本身得有测试——所以多出 `tests/import-closure.test.mjs` 7 条。词法层漏掉一种新语法（比如将来用 `import.meta.resolve` 动态拼路径）时，闭包会算少，需要有人记得补。

收益：「新增依赖忘了补清单」这类缺陷在结构上不再可能。v3170/v3600 现在验的是真实源码关系，而不是一份可能过期的副本。

## Testing

- `tests/import-closure.test.mjs` 7/7 通过（T1–T7）。
- `tests/system-v3170.test.mjs`、`tests/system-v3600.test.mjs` 改用后复测全绿。
- 全量 706 文件 29 批串行：9,506 项 pass、fail 0。

## Related notes

- [负控制在真源码副本中运行](./2026-11-03-isolated-audit-mutants.md)：同为测试基建层，那篇解决「探针污染真实树」，本篇解决「取证对象是手抄件」。
- [基线读数漂了，只准重绑读数](../bug-fix/2026-12-13-baseline-rebind-not-lower-threshold.md)：同轮收口，同样是「把人的记得换成机器算」。
