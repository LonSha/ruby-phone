# Agent Note: R29 super update - 36 capability packages (round 2)

Status: proposed

Baseline: ruby-phone `8fc6d30` (72/72 done, 432 points).

## Problem

Round 1 gave 36 packages to the thinnest player surfaces and closed them. The reading that decides
round 2 is the **dead-method ledger**: `scripts/dead-method-baseline.json` pins **372 methods whose
public name never appears outside its declaration line**, and they are not spread evenly:

| App | Dead methods |
|---|---|
| memory | 34 |
| wechat | 24 |
| games | 14 |
| reading | 12 |
| calendar / creationdesk | 11 each |
| diagdesk / health / security / settings | 7 each |
| archive / needsim / recall / wangxiang | 6 each |
| chars / date / diary | 5 each |
| audio / network / shop / sourcebook / stickerdesk / traveldesk | 4 each |

`scripts/bind-dead-baseline.json` adds 77 binding-level zero-consumption exports and
`scripts/dead-export-baseline.json` 38 frozen zero-consumption exports. The file-size ceiling covers
51 files at 449,234 lines. In other words: the phone has 103 app directories and roughly 424k lines, and
a large share of what was built in the last two rounds is still **written but unreachable**.

The second gap is whole-device: there is no clipboard, no recents or multitask surface, no lock screen,
no Bluetooth, no location, no storage manager, no battery saver, no parental control, no profile switch,
no runtime i18n, no camera pipeline, no share sheet, no gesture settings, no OTA check, no device
self-repair, no widget host, and no cross-app search index.

## Proposal

Ship 36 packages in this repository, each with six mandatory sub-capabilities, paired with 36 packages in
lonsha-memory-plugin for 72 packages and 432 verifiable points. A package counts as complete only when all
six sub-capabilities work end to end; three to five is a half package with the missing items named; fewer
than three is not recorded. Gates, ledgers, and audit scripts remain per-package defaults and never consume
a package slot. No new app directory is added: boundary packages land inside an existing app, expansion
packages land inside `phone/` or an existing app.

## Package list

### Boundary line (18 packages): make the built-but-unreachable method face playable

1. **memory second pass** - the 34 dead methods in `apps/memory/` grouped into browse, repair, export,
   statistics, filter and receipt paths.
2. **wechat group admin** - the 24 dead methods: member roles, mute, invite, notice, receipt, audit.
3. **games lobby** - session create / join / leave / score / replay / receipt.
4. **reading shelf** - shelf, progress, bookmark, resume, statistics, export.
5. **calendar recurrence** - repeat rules, exceptions, reminder, conflict, receipt, export.
6. **creationdesk drafts** - draft lifecycle, versions, diff, publish, discard, receipt.
7. **diagdesk ledger** - archive, delta, flow readings wired to the page, receipt, export, history.
8. **health trends** - metric series, thresholds, alerts, baseline, receipt, export.
9. **security review** - permission replay, risky app list, revoke plan, receipt, audit, export.
10. **settings search** - setting index, search, compare, reset, receipt, export.
11. **archive bin** - bin, restore, purge, size, receipt, export.
12. **needsim** - needs simulation read, adjust, freeze, receipt, trend, export.
13. **recall drill** - drill run, scoring, wrong-answer book, retry, receipt, export.
14. **wangxiang** - world state read, step, snapshot, diff, receipt, export.
15. **chars editor** - character card edit, validate, diff, save, receipt, export.
16. **date flow** - date plan, step execution, outcome, receipt, history, export.
17. **diary book** - entry, tag, search, mood, receipt, export.
18. **audio queue** - queue, reorder, repeat, history, receipt, export.

### Expansion line (18 packages): whole-device capability that does not exist yet

1. **Clipboard history** - capture, list, pin, clear, privacy redaction, persistence.
2. **Recents and multitask** - recent apps, per-app state, split layout, close all, receipt, persistence.
3. **Lock screen** - lock, unlock, failed attempts, timeout, receipt, persistence.
4. **Bluetooth peripherals** - scan, pair, forget, connected reading, receipt, persistence.
5. **Location and privacy** - permission gate, coarse reading, redaction, audit, receipt, export.
6. **Storage manager** - per-app size, big files, cleanup plan, execution receipt, undo, export.
7. **Battery saver** - tier switch, effect reading, schedule, receipt, restore, export.
8. **Parental controls** - usage limits, blocked apps, PIN gate, receipt, audit, export.
9. **Profiles** - create, switch, per-profile data, isolation check, receipt, export.
10. **Runtime i18n** - language switch, fallback chain, missing key marker, overrides, persistence, export.
11. **Camera pipeline** - capture, save, retake, permission, receipt, gallery handoff.
12. **Share sheet** - target list, payload preview, redaction, receipt, recent targets, persistence.
13. **Gesture navigation** - gesture table, sensitivity, conflict detection, preview, receipt, persistence.
14. **Notification centre** - grouped list, DND, clear, per-app channel, receipt, persistence.
15. **OTA check** - version check, changelog, staged install, rollback, receipt, persistence.
16. **Device self-repair** - five checks, safe fixes only, blocked fixes named, receipt, history, export.
17. **Widget host** - widget registry, add, configure, refresh, receipt, persistence.
18. **Cross-app search** - index build, query, per-app facets, zero-hit copy, receipt, export.

## Discipline (default per package, never a slot)

- A dead method is wired or deleted; baselining requires a written reason in the ledger file.
- Four states `{ok,empty,absent,error}` keep four distinct texts.
- Every package regenerates `file_size_ceiling.json` and any audit ledger it touches.
- No new app directory; no emoji; wall clock only from the host time source.

## Acceptance criteria
本计划的验收以条目交付后的机器读数为准：每项须有可复跑的判据（正反两面 + 负控制），台账与版本五源同源。本节标题按规范补记。

## Risks
本计划的主要风险：① 条目按印象立项而非按实测 —— 本仓已多次因「凭印象写的缺什么」而重复造或造错对象（见 R27-X 执行前勘误）；② 判据写成愿望 —— 只验「代码在」而验不了「在什么输入下成立」；③ 计划期读数随实施漂移，收口时不重算就会拿旧数当证据。缓解：每项交付时重算读数，判据须带负控制，不达标不记为完成。

## Alternatives considered

> **补记说明（2026-12-13）**：本节不是立项当时的原始讨论记录——原文未留下备选方案的比较。以下两条是该计划所走路线最自然的两个对手方案，以及当时材料中能支撑的否定理由；按笔记规范补记，供后人复核。

- **新开 App 目录装这些包**：会让 `apps/` 继续膨胀且新增无人可达的面。否掉，边界包落在已有 App 内，拓展包落在 `phone/` 或已有 App 内。
- **把这一期改成「先扩 App 数量」而非先补既有面的缺口**：App 数量是最容易看见的进度指标，但本仓已反复实证「零件造了没人摸」（多个 App 交互绑定数为 0）。否掉，改为按实测缺口立项。
- **把验收压成「代码在不在」的静态正则**：实现成本最低，但证不了「在什么输入下成立」，本仓已有「判据在、但永远不成立」的先例。否掉，要求每条判据带正反两面与负控制。
