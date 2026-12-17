# RubyPhone Project Instructions

## 起点动作（强制）

- 每个新任务 / 新对话开始时，在分析、规划、执行命令或改动文件**之前**，
  完整读一遍本仓的 `CONTEXT.md`（UTF-8）。
- 它是本项目的**权威真源**：项目结构、开发规则、存储约束、跨 App 行为、标签格式
  以它为准。**若与代码冲突，以代码为准，并把 `CONTEXT.md` 改过来** ——
  本仓的既定口径是「给人读的那一处不得与真源脱节」。
- 每个新任务都要重读，不要因为「上次看过」就跳过（文档会随版本变化）。
- 读不到 `CONTEXT.md` 时，**先告诉用户**再动项目文件。

## 本仓另外两处权威真源

- `package.json` 的 `scripts.check` —— **门禁道数与顺序**的唯一真源
  （`CONTEXT.md` 相关段落只是它的转写）。
- `update-log.json` + `index.js` 的 `ST_PHONE_CURRENT_UPDATE` —— 版本条目真源，
  两份由判据强制**逐字同源**。

## 实施期铁律（强制，优先级高于「提交前」）
- **在计划全部做完之前，禁止全量回归。** 计划期内一律只跑**定向验证**：
  · 本次改动涉及的套件（`node --test tests/system-vNNNN.test.mjs`）；
  · 与改动面有关的静态门禁（如 `npm run keys` / `npm run bridge-contract`）。
- 全量回归（`npm run check` 里的 `test` 段及其后各门）**只在计划收口或用户明确要求时**跑一次。
  期间凡是改动导致需要复核的，一律按「定向套件 + 相关静态门」逐项确认，
  不得以「跑个全量看看」代替定向复核。
- 违反本条的代价（实测）：全量套件耗时数分钟、反复打断实施节奏；
  且多套件并发会让与改动无关的既有红互相串味，制造假红与误判。
## App 入口数上限（R30 · 只许降不许升）
- 当前读数：`config/apps.js` 注册项 **104 条**（2026-12-17 第 1 组落地后；原始读数 106 条、App 目录 102 个）。
- **目标：14～16 个入口**。合并/精简计划与分组表见 `docs/app-merge-plan.md`。
- 这道规则有门：`npm run app-entry-ratchet`（基线 `tests/audit/app-entry-ratchet.json`，
  已串进 `npm run check`）。上调基线 = 改 `docs/app-merge-plan.md` 写明理由的产品决定。
- **合并形态是「入口收敛、模块本体一行不删」**（用户硬约「功能最好不要少」）：
  被并的 App 记在 `config/app-merge-aliases.js`，它的 `apps/<id>/`、CSS、键前缀、专属测试全部留在盘上。
  被并后不再走 `index.js` 的 `phone:openApp` 通路 ⇒ 宿主必须自己补投它的皮肤与 v4 样式表
  （先例：`apps/phone/phone-view.js` 的 `_ensureSubAppAssets`）。
- 合并期每完成一组，注册数上限下调一次；**任何一次提交都不许把注册数往上加**。
- 第 A 步（合并）做完前**不许新增 App**；确需新能力，先答「能不能挂进已保留 App 的页签」。
- 删一个 App 必须同步清六张注册表（`config/apps.js` / `config/app-lazy-routes.js` /
  `config/app-consumption-matrix.js` / `config/app-library.js` / `config/app-surfaces.js` /
  `index.js` 懒加载表）＋ `phone.css` 皮肤段 ＋ 它自己的 tests，缺一处注册一致性门就红。
## 提交前
```bash
npm run check    # 一次跑完全部门（语法 / 导入 / 测试 / 死导出 / 生命周期 / …）
```
门禁必须 rc 0 才能提交。全绿不是「没坏」，只是「这十一条一致性守住了」。

## 历史说明

本文件旧版标题为 "Yuzuki Phone Project Instructions"，并要求读
`C:\Users\Tienchi\Code\手机文件代码结构.txt`。
【[v3.94.0 · 出处修正]】该标题与路径**不是本项目的上游**：实测全盘检索无任何
yuzuki-phone 本地留存，本仓亦不含其代码。二者是早期模板误植（连同 50 个文件头里
那份含「禁止二改发布」的 yuzuki 版权声明），已于 v3.94.0 一并清除。
本仓为**独立实现**：项目名是 RubyPhone，权威文档是仓内 `CONTEXT.md`。
