# Agent Note: 修复扩展无法安装 —— git 树里的非法路径与路径可移植门

Status: implemented

## Problem

用户在真机安装 RubyPhone 时失败，宿主报错：

```
Extension Git tree contains invalid path ',JSON.stringify({c:m.fontFitPlan(...).columns,...}));})'
Trailing spaces or dots, and the following characters anywhere, are forbidden in Windows paths: <>:\"|?*
```

这是一个**本地全绿、用户机器装不上**的问题。查证过程：

1. `git ls-files -z --cached` 扫全仓 2904 个被跟踪路径，定位到 **1 个**含 `< > : " | ? *` 的路径：
   `,JSON.stringify({c:m.fontFitPlan({width:w,height:h,percent:p}).columns,b:...note}));})`
2. `git ls-tree -l HEAD` 显示它是 **0 字节 blob**（`e69de29`），所以「按文件大小找垃圾」永远不会发现它。
3. `git log -- ',JSON.stringify*'` 追到 `446f5e1`（R27 双计划立项）——某次脚本把一段 JS 片段当成文件名写入了索引。
4. `git ls-files` 默认输出换行分隔，含引号的路径在不同终端下会被显示层截断；必须用 `-z`（NUL 分隔）保真。
5. 这份污染**进了 git 树**，因此不是本地残留：任何 clone 都会复现，必须提交删除才能让用户装上。

此前仓库的 25+ 道门禁全绿，但没有任何一道检查「被跟踪路径是否可以在常见文件系统落盘」。这正是本仓最贵的缺陷形态的升级版：不是「不报错、只错结果」，而是「本地全绿、用户端直接失败」。

## Decision

### 1. 从索引和工作树同时删除非法路径

用 `git rm --cached -- <bad>` + `os.remove()`（走 bytes 路径，不做 shell glob / 引号转义），避免终端把文件名里的引号、冒号截断。删除后对全仓 2903 个路径按 Windows 完整规则复核：

- 禁用字符 `< > : " | ? *`；
- 每段不得尾随 `.` 或空格；
- 保留设备名 `CON/PRN/AUX/NUL/COM1-9/LPT1-9`（含带扩展名形）；
- 段长 ≤255、全路径 ≤4096、无仅差大小写的冲突。

结果：**0 问题**。

### 2. 新建常驻门禁（`scripts/path-portability-check.mjs`）

- 判据只查**git 索引**（`git ls-files -z --cached`），不查工作树残留 —— 因为安装器看的是 git 树，工作树删掉不提交毫无意义。
- `-z` 是必须的：坏名里可能有引号、换行，文本分隔会把它切坏。
- P0 扫描面下限 2000 防止「探针空转 = 零命中全绿」；P1~P4 逐条检查上述 Windows 规则。
- 默认 root 取脚本所在仓，而不是调用者的 cwd；额外提供 `--root <dir>` 仅供判据/负控制隔离使用（否则临时仓负控制会查到真仓，变成空转）。
- `--json` 可机读；fail-closed：读不到 git 索引 rc=2，不把「读不到」当通过。

### 3. 接进 `package.json` 的 `check` 链

`check` 第二道就是 `npm run path-portability`（紧跟 syntax），保证以后引入任何类似文件名都会在本地提交前失败，而不是留给安装用户发现。同步更新 `tests/audit/script_reach_map.json`，让门自己也有 reach-map 归属。

### 4. 判据（9/9）对抗「恒绿」

`tests/path-portability.test.mjs` 每条都有负控制：

- P1 七个禁用字符逐个翻红；目录段里的禁用字符也抓。
- P2 尾随点 / 尾随空格翻红，中间点不误判。
- P3 CON/PRN/AUX/NUL/COM1/LPT9（含 `.js`）翻红，console/com10 不误判。
- P4 大小写冲突、段超长翻红，恰好 255 字符段不误判。
- 真仓读数 0 问题且文件数 ≥ 下限。
- 进程级真仓 rc=0。
- **进程级负控制**：临时 git 仓垫足 2000+ 合法文件后塞入 `BAD:NAME.js`，门必须 rc=1、点名禁用字符和具体路径（证明不是空转，也不是只靠 P0 拒判）。
- fail-closed：指向非 git 目录 rc=2。
- check 链自检：脚本与 `check` 字段都必须存在。

## Alternatives considered

**A. 只在本地工作树删掉那个文件，不改 git 历史。**
最强理由：最快，不需要提交。
否掉原因：安装器读的是 git 树；没提交就仍在每个 clone 里，用户报错不会消失。

**B. 只是口头写进 CONTEXT「以后不要写这种文件名」。**
最强理由：零代码改动。
否掉原因：这次正是「只有规矩没有门」造成的 —— 29 道门禁全绿但装不上。本仓的纪律是能机械检查的必须有脚本兜底。

**C. 复用 `hardlink-safety-check` 顺手查路径。**
最强理由：少一道门、少一个脚本。
否掉原因：两者是不同对象（硬链接看工作树改写，路径可移植看 git 索引），合并会让门的语义与失败信息都不清楚；而且 reach-map / 判据都不好独立对账。

**D. 扫工作树而不是 git 索引。**
最强理由：不需要调 git，速度快。
否掉原因：会漏掉「工作树删了但没提交」和「不同分支/包里存在」的情况；安装器按 git 树校验，判据输入面必须与结论面一致。

## Consequences

收益：

- 这类错误今后在本地 `check` 就失败，不会再由安装用户发现。
- 门本身有真负控制：坏路径在临时仓里确实会 rc=1，不是靠「空仓拒判」伪装成绿。
- 顺带把此前 HEAD 就存在的 `bridge-contract` J7 旧账修绿（4 张手写键文案表改为取真源常量）：`npm run check` 现在不会被这道旧门卡住。

代价与限制：

- 多一道门、一个脚本、一个测试；每次 `check` 多一次 `git ls-files`（约 0.1 秒）。
- 只判定路径能否在 Windows 落盘，不判定分支名、tag、commit message 等其它跨平台问题。
- 已经被污染过的历史提交仍然保留在 git 历史里；本修复是「从当前树删除」，不是改写历史。用户从新 HEAD 安装即可，旧 clone 需要 pull 到含本修复的提交。

## Verification

```
node scripts/path-portability-check.mjs
  [path-portability] ✓ 2903 个被跟踪路径全部可移植
node --test tests/path-portability.test.mjs       # 9/9
npm run reach-map                                  # 37 个脚本全部可解释
npm run bridge-contract                            # J7 手写键 0 张（此前 HEAD 上 4 张）
cd /tmp/rp-head && npm run -s bridge-contract       # 干净 HEAD 复核：同一旧账确实存在
```
