# Agent Note: 「门写了，但到不了」——scripts/ 的可达性总表

Status: implemented

## Problem

一天里连撞三条同族缺陷，形态不同、病根相同：

1. **`npm run check:design` 红了 10 天没人发现** —— 它不在任何例行任务里（`npm run check` 没串它、`node --test` 也没跑它），所以「红」这件事没有任何人会被通知到。
2. **浏览器账本的到期判据到不了** —— `curVer === expires_at` 在版本号单调上升的前提下只在 4.110.0 那一版成立一次，于是「到期未清 ⇒ exit 1」这条纪律从写下那天起从未被执行过（见 `2026-12-04-browser-ledger-never-expiring.md`）。
3. **`upstream-face --upstream` 最强档没人跑过** —— 脚本在、参数在，调用点不在。

三条都不是「判据写错」，而是**没有任何例行任务会跑到它**。于是本次直接修这一族：把「`scripts/` 下每个脚本，仓库里谁提到它」做成可复算的一张表。

修前的实测：`scripts/` 下 33 个 `.mjs`，其中能被 `npm run check` 直接跑到的 22 个；另外 11 个里，3 个只在文档里出现过、2 个只在别的脚本里被 `execSync` 调用、剩下的一次性迁移器（`adopt-spacing-tokens` / `split-cheats-v24` / `merge-cheats-v41`）谁也没提。这 11 个里任何一道「门」如果变红，都不会有人知道。

## Decision

新建 `scripts/reach-map.mjs`（零依赖），把每行落到五档之一：

`ALLOWED`（显式豁免，须写清为什么天生不接例行任务） > `REACHABLE_BY_NPM`（被某个 npm script 跑到） > `REACHABLE_BY_TEST`（被测试文件跑到） > `ONLY_CODE_OTHER`（被别的代码 import/exec） > `ONLY_DOC`（只在文档里）。都落不到 ⇒ `UNEXPLAINED`，`--check` 退出码 1。

表落 `tests/audit/script_reach_map.json`，由生成器产出（`--write` / `--check`），判据 `tests/reach-map.test.mjs` 8 条。

**判据面上必须踩掉的三个自指陷阱**（都是实测踩出来的，不是设想）：

- **注释不算跑到**：测试里写一句 `// 由 scripts/x.mjs 生成` 会把生成器顶成「已覆盖」。⇒ 读证据文件前先剥注释（`stripComments`：只剥真注释，字符串/模板串里的内容保留 —— 因为字符串里的文件名才是真引用）。
- **台账不算跑到**：`tests/audit/*.json` 按定义会写出全部门禁名，用它取证等于让表自己证自己。⇒ 证据面限定 `tests/` 下的可执行文件，且整目录 `tests/audit/` 不取证。
- **自己不算别人**：脚本里的用法行（`node scripts/x.mjs <in>`）与自报名错误消息会让孤儿把自己顶成「有人引用」。⇒ 取证时跳过同名文件自身（`indexHits` 的 `selfDir`）。

接线按本仓既有的「五处」纪律做齐：脚本键 + `check` 链位次（插在 `doc-path-claim` 之后、`browser` 之前）+ `config/gate-tiers.json` 静态档同序 + `config/gate-budget.json` 键序逐门对齐（ms 887 实测 / limit 976 / total 318269→319156）+ `scripts/check-file.mjs` 主读数登记（脚本数、未解释数）。`CONTEXT.md` 的门数与门名顺序同步（二十二 → 二十三道）。

## Alternatives considered

- **只在测试里跑，不进 `npm run check` 链**：更省事（不用动 tiers/budget/CONTEXT 五处），但这正是本项目一天里犯三次的错——「被测试跑到」在链上要等 `test` 那一步，而 `test` 是全链最慢的一段；巡检表本身就是静态的、887ms，放前面更合理。
- **把孤儿直接判死（不给 ALLOW）**：三个一次性迁移器（spacing token 迁移、cheats 分片生成、V4.1 合并）没有判据语义、再跑会重复改写数据，硬接进链是错的。ALLOW 保留，但要求写清「为什么」与「谁来盯」，并加一条「僵尸豁免必红」（豁免了但脚本不存在 / 不是 ALLOWED ⇒ 红）。
- **复用 lonsha 仓的同名工具**：两仓的目录形状与证据面不同（那边是 `tools/`、这边是 `scripts/`，且这边有 `npm run check` 链与分档/预算账本），共用一份会让「判据面」这个最需要贴着仓库形状走的东西变成第二份配置。

## Consequences

- 现在**任何** `scripts/` 下的新脚本，只要没接线也没写豁免，`npm run reach-map`（以及 `npm run check`）就会点名它。目前 34 个脚本：23 走 npm、8 走测试、3 条显式豁免、未解释 0。
- 加新脚本的代价从「记得接线」变成「机器会问你」；豁免是显式的人签字动作。
- **不判**「门本身判得对不对」，只判「有没有人跑到它」——这两件事必须分开，否则这张表会变成第二套判据。
- 已知边界：证据是**文本匹配**（`includes`），同名子串会误判（例如 `a-b.mjs` 与 `b.mjs`）。名字按文件名整串匹配保持在拼写层，实测 34 个文件名无互相包含；若将来出现，判据会表现为「分类漂移」，届时改成词边界正则即可。
- 顺带修掉的连带读数：新增 2 个 `.mjs` 使语法门枚举面 1807→1809，`docs/runtime-verification-boundary.md` 由 `tools/refresh_doc_readings.py --write` 现场复校（不手抄）；`tests/audit/status-ledger.json` 重生成。

## Related notes

- `2026-12-04-browser-ledger-never-expiring.md`：同族的第二个实例（判定写得到、成立不了）。
- lonsha 仓的 `tools/gate-reach-map.mjs` 是同一思路的另一形状（那边没有 check 链与分档账本，所以接线成本不同）。
