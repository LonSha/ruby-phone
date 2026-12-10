# Agent Note: R28 super update — 36 capability packages

Status: proposed

## Problem

The phone already carries 102 apps and roughly 424k lines, but the player-facing layer is thin where it matters. A directory count of interaction bindings in the 15 lowest apps found seven apps with zero handlers (`moments` 301 lines, `investigation` 316, `darknet` 392, `audio` 570, `network` 582, `security` 792, `hardware` 1207) and eight apps with one to eight handlers (`caphealth` 510, `accessdesk` 544, `sullydesk` 564, `ledger` 362, `tarot` 720, `lexiscore` 445, `freehome` 599, `keyboard` 557). `asset` is 9402 lines with seven handlers and `memory` is 9966 lines with thirty. Whole-device capabilities such as backup, multilingual runtime, widgets, lock screen, notification centre, and global search exist as kernels or apps but are not joined into a usable phone. The known scroll-anchor defect is still recorded as two live causes in code. Single-button items cannot fix this; the unit must be a closed loop.

## Proposal

Ship 36 packages in this repository, each with six mandatory sub-capabilities, paired with 36 packages in lonsha-memory-plugin for 72 packages and 432 verifiable points. A package counts as complete only when all six sub-capabilities work end to end; three to five is recorded as a half package with the missing items named; fewer than three is not recorded. Gates, ledgers, and audit scripts remain per-package defaults and never consume a package slot. No new app is added in this cycle.

## Package list

### Boundary line (18 packages): make existing app surfaces playable

1. **moments social** — publish, delete, like, comment, visibility, persistence.
2. **investigation board** — clue entry, drag layout, linking, case closing, receipt, archive.
3. **darknet trading** — browse, order, reputation, balance check, order state, risk block.
4. **audio playback** — list, progress, background play, cache, notification control, resume.
5. **network connectivity** — connection list, Wi-Fi toggle, speed test, offline degradation, diagnosis, history.
6. **security scan** — scan, permission list, logs, remediation, alert, receipt.
7. **hardware monitor** — sensor readings, thresholds, crossing alert, history, calibration, degradation.
8. **caphealth weekly** — weekly report, trend, goals, manual entry, achievement rate, export.
9. **accessdesk visitors** — registration, approval, history, notification, blocklist, export.
10. **sullydesk tickets** — ticket, reply, close, priority, templates, statistics.
11. **ledger budget** — category budget, detail, overspend, export, category management, reconciliation.
12. **tarot log** — draw, spread, log, review, share, persistence.
13. **lexiscore progress** — quiz, wrong answers, progress, review, statistics, export.
14. **freehome layout** — layout, furniture, visitors, save, reset, preview.
15. **keyboard setup** — theme, layout, quick phrases, preview, persistence, restore.
16. **asset portfolio** — holdings, trade, returns, curve, risk note, export.
17. **memory browser** — browse, search, delete, export, statistics, corruption repair.
18. **long-list stability** — virtual scroll, id plus offset anchor, restore, boundary rows, large data, regression readings.

### Expansion line (18 packages): new whole-device capability

1. **Full backup** — export, import, checksum, rollback, incremental, manifest.
2. **Multilingual runtime** — switch, fallback, missing keys, overrides, persistence, export.
3. **Home widget** — today, unread, battery, sizes, refresh, tap-through.
4. **Lock screen** — card, summary, notifications, privacy switch, unlock, degradation.
5. **Notification centre** — grouping, clear, tap-through, do-not-disturb, history, badges.
6. **Global search** — apps, contacts, messages, files, history, jump.
7. **Cross-app undo** — stack, scope, receipt, redo, expiry, conflict.
8. **Clipboard** — history, pin, sensitive, privacy, clear, cross-app.
9. **File manager** — sandbox, quota, share, search, preview, recycle bin.
10. **Permission centre** — summary, adjustable, impact, effect, receipt, audit.
11. **Offline queue** — enqueue, retry, order, dedupe, conflict, receipt.
12. **Startup performance** — phases, budget, timeout, skeleton, degradation, report.
13. **Media memory** — cap, eviction, refetch, statistics, alert, degradation.
14. **State bus** — subscribe, publish, replay, order, isolation, diagnostics.
15. **Data health check** — duplicates, corruption, orphans, repair, receipt, history.
16. **Theme system** — tokens, light and dark, high contrast, preview, persistence, migration.
17. **Accessibility** — keyboard, aria, 44px, contrast, screen-reader labels, narrow screens.
18. **Quick actions** — actions, chaining, save, trigger, receipt, edit.

## Alternatives considered

- **Keep adding one app per cycle** — The directory already holds 102 apps; the measured gap is zero or near-zero interaction inside existing apps, so another app would add surface without adding play.
- **Treat the zero-handler apps as done because their data models exist** — The measured handler count is the player's actual surface. A data model with no action is a static poster, not an app.
- **Put all 72 packages in one repository note** — The two repositories have separate baselines, gates, and release trains. Each repository records its own 36 packages so local readers and gates are not forced to filter the other project.

## Acceptance criteria

- All 36 packages are listed with six sub-capabilities each, and every package names a player-visible surface.
- A package is recorded complete only with all six sub-capabilities working; partial work is recorded as a half package with the missing items named.
- No package slot is spent on a pure gate, ledger, or audit script, and no new app directory is added.
- This note is moved to implemented only when all 36 packages are complete; until then the progress ledger records per-package state.

## Risks

- The sixfold volume spans several releases; one-commit delivery would make review and rollback unsafe.
- Several packages touch shared shells and stores; the first action of each package is a real-read check to separate "wire existing" from "build new".
- The plan can prove on-device rendering and persistence, not that every narrative branch feels correct to a player.