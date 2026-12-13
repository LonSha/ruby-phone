# Agent Note: 基线读数漂了，只准重绑读数、不准动阈值

Status: implemented

## Problem

R29 收口时 39 套复测里有三套红在同一个位置：探针基线的**实测读数**与当前磁盘不再相等。

| 基线 | 漂移的读数 | 漂移前 → 漂移后 |
|---|---|---|
| `tests/audit/schedule_conflict_baseline.json` | `files_scanned` | 930 → 1046 |
| `tests/audit/branch_play_baseline.json` | `files_scanned` / `chat_data_patterns` | 930 → 1046 / 447 → 450 |
| `tests/audit/long_chat_baseline.json` | `scan.files` / `scan.length_read` | 931 → 1047 / 56 → 58 |

漂移的成因不是判据失效，而是**扫描面长大了**：R29 这批落地件（微信群管理四件、needsim 二遍、diagdesk 快照）往 `apps/` 与 `config/` 里加了一批文件，`files_scanned` 这类「分母」自然变大；`length_read` 多出的两处也是新代码里真实的 `.length` 读。

这类红的危险在于它长得像「小问题」：把基线里的数字改大，测试立刻变绿，没人会追问改的是什么。而**改分母**和**改阈值**在 diff 里长得几乎一样——这正是本篇要钉住的边界。

## Decision

基线文件里只允许动**实测读数**，判定阈值与 `verdict` 一律不动。

三个基线的判据读的是 `tests/audit/long_chat_probe.cjs` 这类探针脚本里的比较式，不是 JSON 里的数字：

```js
// long_chat_probe.cjs L5 —— 阈值写在探针里，JSON 只存读数与文本
crit.push(gate('L5', '静态扫描器未失效：四类站点计数都 > 0 且枚举面 > 150',
  scan.full_materialize > 0 && scan.bounded_slice > 0 && scan.indexed_loop > 0 &&
  scan.length_read > 10 && scan.files > 150,
  'files=' + scan.files + '，全表物化=' + scan.full_materialize + …));
```

所以「重绑读数」与「降低门槛」是两件可区分的事：

- `files_scanned: 930 → 1046`、`chat_data_patterns: 447 → 450`、`files: 931 → 1047`、`length_read: 56 → 58` —— 只改被观测到的量，`> 150`、`> 0`、`> 10` 一个字没碰。
- `got_text` 里的叙述同步改成实测值（`files=1047，全表物化=9，slice(-n)=5，下标直取=15，长度读=58`），因为它是给人读的现场记录，留着旧数就是留着一句假话。

**must**：改基线前先跑一次探针，确认漂移是「扫描面变大」而不是「判据该红了」。两者在日志里都能看到红，区别在于前者四类站点计数仍全部 `> 0` 且枚举面 `> 150`。

**never**：不因为「数字对不上」去放宽探针里的比较式。真要让探针失效，得单独写一篇笔记说明为什么旧的观测口径不再成立。

## Alternatives considered

- **直接改探针里的阈值（比如把 `files > 150` 抬到 `> 1000`）**：改完也是绿的，而且以后再漂就不会红了——这正是最糟的结果。抬阈值等于把「扫描器还活着」这条纪律换成「扫描器还活着且规模没缩」，后者会在一次正常的代码裁剪后假红，逼人继续抬阈值，形成棘轮。否掉。
- **把 `files_scanned` 这类读数从基线里删掉，只留阈值**：读数本身是「这次真扫了多少」的唯一证据，删了就只剩一句 `pass: true`，无法复查。否掉。
- **不重绑，让探针按当前磁盘重算并自证**：那基线就退化成「每次都重新定义什么叫正常」，失去跨版本对比能力。否掉。

## Consequences

代价：每次扫描面变化（新增文件、拆文件）都要重跑探针并手动同步读数，这是笔持续的小维护成本；而且「只改读数」这件事在 review 里需要人看一眼比较式才能确认——脚本挡不住「顺手把阈值也改了」。

收益：跨版本的读数序列保住了可比性。`files_scanned` 从 930 到 1046 本身就是一条「这段时间代码库长了多少」的可用曲线，而阈值侧始终是同一把尺。

## Testing

- 三套基线对应测试复测全绿：`tests/system-v325.test.mjs` / `v326` / `v327`。
- 全量 706 文件切 29 批串行复跑，29/29 退出码 0，9,506 项断言 pass、fail 0。
- `git diff --check` 通过。

## Related notes

- [门写了，但到不了 —— scripts/ 的可达性总表](./2026-12-04-gate-reach-map.md)：同属「判据在、但从不成立」这一族；本篇处理的是判据成立、但观测面变了。
- [浏览器层存量债的「到期」判据到不了](./2026-12-04-browser-ledger-never-expiring.md)：同样是「绿得没有意义」的反面教材。
