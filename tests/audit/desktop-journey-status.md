# Desktop journey verification

Inventory: the 106 IDs registered in `config/apps.js`. A row below certifies only the named journey. All 106 registered IDs now have a row. See `desktop-flow-baseline.json` separately for module suites: 100 matched entries, 84 unique suites, 1,133 passing test cases at the baseline revision. No screen-style readings are included in these counts.

| Desktop ID | Observed in SillyTavern | Limits |
| --- | --- | --- |
| pixiv | Generated text work opened; item image decoded | Text and image services simulated |
| bilibili | Generated text storyboard opened; native video playback time advanced | Text and video services simulated |
| xhs | First visit populated notes; manual refresh added a distinct note; liked it, opened it, posted a comment, then reloaded and recovered both without a model call | Text only; video tab is not implemented |
| tieba | First visit populated posts; generated a post in the selected bar, opened it, liked and replied; after reload the post, like and reply remained in that bar | Text only; selected-bar routing tested, not model topic quality |
| accounting | Created a 1,000.00 account, added an 88.50 expense, checked net worth 911.50, reloaded, deleted the expense and checked net worth returned to 1,000.00 | Local currency amounts; not an external payment |
| focus | Created stopwatch task, started it, waited for nonzero elapsed time, paused, resumed, finished, and verified exactly one session before and after reload | Stopwatch, not background countdown |
| bilifmt | Entered 2.5万 and read 25000; entered 03:07 and read 187 seconds; rejected abc; reloaded and recovered 03:07 and its result | Independent conversion tool; these checks cover count and duration |
| piggy | Opened a 520 pot, recorded a 27.65 expense, saw 492.35 before and after reload, and matched the -27.65 ledger row and its note | Conversation-local pot; no wallet transfer |
| cardtable | Created a 36-card deck, picked two distinct names, recovered both in order after reload, confirmed clear and saw zero cards | Lenormand deck |
| gacha | Spent 100 on one draw; checked balance 900 after reload, one matching inventory item and its named 100-cost history row | Simulated currency |
| tarot | Entered a question, revealed three distinct cards and matched their names and the question in history after reload | No AI interpretation requested |
| pokereval | Selected spades 3 through 7, read straight flush, cleared selection | Five-card evaluation |
| stickerdesk | Submitted one valid row, a duplicate URL and a malformed row; saw one addition and two rejections and recovered the exact name and URL on reload | URL catalog; no external media download |
| lexiscore | Imported two entries; after reload queried COBALT and granite, obtaining one hit and zero hits respectively | Local lexical scoring |
| iot | Applied the night scene (2400K, 35%), switched the lamp off, reloaded and saw lamp off and blinds 100% closed | Simulated devices |
| wallet | Refreshed account balance from 315 to 278 yuan; old amount disappeared | Simulated read-only bridge |
| profile | Refreshed duty detail from Tuesday to Friday; old detail disappeared | Simulated read-only bridge |
| chars | Refreshed tracked character from 值班员甲 to 值班员乙; old character disappeared | Simulated read-only bridge |
| plotline | Refreshed stage from 寻找车票 to 已经到站; old stage disappeared | Simulated read-only bridge |
| place | Refreshed location from 北岸 to 南站; old location disappeared | Simulated read-only bridge |
| annidate | Imported a named anniversary for today alongside one rejected row; a subsequent malformed envelope did not erase it; after reload the onDay reminder named the right anniversary | In-app reminder, not a system notification |
| periodmath | Imported two periods and one rejected row; a malformed envelope was rejected; after reload the means were 31 and 4 days with two records | Synthetic dates; local arithmetic only |
| traveldesk | At 4.75 CNY per 100 JPY, changing 2500 to 800 JPY changed the quote from 118.75 to 38 CNY | Local quote only, no transaction |
| kettle | Used the long partner name Audit partner and a custom shop to save a demo conversation, parsed a pasted reply, and recovered one receipt attributed to Audit partner after reload | Demo transcript, offline reply |
| freehome | Imported a two-page layout with one app; saw counts immediately, rejected a malformed envelope and recovered the previous counts on reload | Layout catalog, not applying a launcher skin |
| summdesk | Parsed a titled summary, reloaded and matched its title, range 3-7 and body in one memory row | Manual text intake |
| sullydesk | Audited a harmless export, then a fixture with a synthetic credential; after reload saw unexpected-secret and the field path without the full value | Dummy value only; not a comprehensive leak audit |
| health | Generated a nonempty given name with each supplied surname, 林 and 司马 | Family name generator only |
| wechat | Added Audit车站值班 and found the same contact ID in the address book after reload | Local contact, not messaging |
| weibotext | An unrecognized count returned null; 3.75万 became 37500; input and count survived reload | Local parser |
| honeytext | Cleaned two different markup strings, keeping the text and collapsing whitespace; recovered 北门 已开 and its source on reload | Inline cleaning only |
| phonetext | Rejected text without a sender, then recovered two SMS records with the corresponding senders and bodies and the original input after reload | Protocol parsing, no delivery |
| gamesprotocol | No votes for non-vote text; parsed 2→6 and 4→2 and recovered those votes and the source after reload | Pasted undercover vote protocol |
| diagnosereason | Translated legacy-null, preserved an unrecognized code verbatim and recovered its input and output after reload | Reason-code lookup, not live diagnostics |
| wwrules | Dealt eight roles, selected the seer step, marked both wolves out and recovered six survivors and a good-side win on reload | Local rules table |
| ucrules | Dealt a six-seat game with 车站 and 码头, marked the only undercover out, recovered the eliminated seat, both words and civilian victory after reload | Local rules table, no AI play |
| musiccore | Entered a two-line LRC and checked the highlighted lyric at 7 and 19 seconds; recovered the source and 19-second position after reload and recomputed the second line | Timeline calculator, not audio playback |
| keyboard | Added 南站交接, reloaded, matched prefix 南站 but not the interior 站交, deleted the phrase and saw no match | Local phrase suggestions |
| regexfilter | Saved 北[门站] → 南站, previewed a match and an unaffected 东门, reopened the named preset after reload and previewed 北站出发 → 南站出发 | Preview of pasted text, not chat rewriting |
| punchcard | Recorded an 08:30 task, checked it off and added 钥匙已交; recovered the checked task, remark and 1/1 daily count on reload | Local daily card |
| clock | Started the stopwatch, paused at a nonzero value, resumed, saw it advance and reset it; rejected a zero-second countdown, then reached 时间到 from one second | Foreground counters only; no wake alarm or disk persistence |
| ledger | Refreshed the world-only fact from 北线停运 to 南线增班, confirming the old fact disappeared | Simulated read-only world ledger snapshot |
| asset | Added a liquid holding, recovered the owner and category in the public view and checked its private stored label 找零金 and amount 382 after reload; public summary did not show 382 | Local ledger; no settlement, payment or private details on the public screen |
| memory | Looked up a borrowed key and a gifted postcard for the same holder; the return advice changed from 该还 to 不该还 | Simulated item-custody provider; no upstream write |
| mood | Confirmed dominant anxiety at 83%, opened dimensions and matched anxiety +0.83 and intimacy +0.27 | Synthetic chat mood input; no live engine recalculation |
| sourcebook | Rejected a bad opening date and requested a missing seal date; after supplying both, recovered the opening date and message on reload and built a request containing that message | Local capsule and request text; no delivery or model reply |
| pvdesk | After reloading a mixed LRC, found 站台 and 汽笛 as the two subtitle rows and the untimed line in the rejected rows | Text parsing, not video rendering |
| musicdesk | Imported two songs via the form tab; recovered 余灯 by 南站 and 初雪 by 北岸 as separate shelf entries after reload | Pasted metadata; no streaming or audio playback |
| socialguard | Imported two posts with different audiences; only the user-addressed post appeared, and its unread badge changed to seen and survived reload | Local feed and read marker, not upstream access control |
| cotdesk | Imported one enabled and one disabled text entry; recovered the corresponding switches and lengths (2 and 4) after reload | Entry inspection only; no prompt injection or model call |
| diagdesk | Replaced an archive with zero delta events with one containing two; the count changed from 0 to 2 and remained 2 on reload | Pasted synthetic archive, not diagnosis of a live chat |
| memtable | Previewed an XML update without changing the empty duty field, applied it, observed one history change, and recovered 值班员=林 after reload | Manual template and XML; history verified before reload only |

| weibo | Read two hot topics in rank order and matched the second to its tag. | Local synthetic data in an isolated browser session; no external service or host disk-write certification |
| honey | Read a synthetic recommendation with its named host. | Local synthetic data in an isolated browser session; no external service or host disk-write certification |
| mofo | Selected a named generator in multi-export mode and checked the selected count. | Local synthetic data in an isolated browser session; no external service or host disk-write certification |
| wangxiang | Read the named task from the managed-task list. | Local synthetic data in an isolated browser session; no external service or host disk-write certification |
| phone | Read a synthetic missed call and its caller from local history. | Local synthetic data in an isolated browser session; no external service or host disk-write certification |
| diary | Opened the sole seeded diary page and read the envelope text. | Local synthetic data in an isolated browser session; no external service or host disk-write certification |
| music | Selected the cafe ambience and recovered the active selection. | Local synthetic data in an isolated browser session; no external service or host disk-write certification |
| album | Read the named image reference from a synthetic upload index. | Synthetic upload index; no media upload |
| calendar | Submitted a timed memo; on unconfirmed save the editor retained the title and time. | Unconfirmed local draft only; not a saved memo or system calendar |
| games | Calculated Sudoku candidates for unfilled cells. | Local synthetic data in an isolated browser session; no external service or host disk-write certification |
| settings | Filtered settings for voice and saw the concrete auto-broadcast result while image category stayed hidden. | Live settings search; no other setting was changed |
| playbook | Selected a catalog entry and recovered the same selected chip. | Local synthetic data in an isolated browser session; no external service or host disk-write certification |
| achievement | Separated a seeded unlocked achievement from a locked entry by name. | Local synthetic data in an isolated browser session; no external service or host disk-write certification |
| graph | Read a named diary from a synthetic graph bridge. | Local synthetic data in an isolated browser session; no external service or host disk-write certification |
| peek | Opened a diary trace and checked its inferred provenance and content. | Local synthetic data in an isolated browser session; no external service or host disk-write certification |
| theater | Saved a named station scene and recovered it after reload. | Local synthetic data in an isolated browser session; no external service or host disk-write certification |
| reading | Created a research dossier and recovered its question after reload. | Local synthetic data in an isolated browser session; no external service or host disk-write certification |
| timeweaver | Collected a seeded diary fragment into the narrative. | Local synthetic data in an isolated browser session; no external service or host disk-write certification |
| worldpulse | Excluded an urban event from finance and recovered it under All. | Local synthetic data in an isolated browser session; no external service or host disk-write certification |
| cheat | Searched the library for an absent term, cleared it and recovered the entries. | Local synthetic data in an isolated browser session; no external service or host disk-write certification |
| dirtytalk | Searched the library for an absent term, cleared it and recovered the entries. | Local synthetic data in an isolated browser session; no external service or host disk-write certification |
| search | Found a unique phrase in a synthetic diary through global search. | Local synthetic data in an isolated browser session; no external service or host disk-write certification |
| notifications | Filtered two synthetic notifications by title. | Synthetic notification log; no system notification delivery |
| usage | Changed the interaction profile and recovered the active profile. | Local interaction profile; no external telemetry |
| diagnose | Checked that missing bridge clocks produce an unverified date. | Local synthetic data in an isolated browser session; no external service or host disk-write certification |
| avatarframe | Registered a named preset frame and recovered it after reload. | Local synthetic data in an isolated browser session; no external service or host disk-write certification |
| shop | Registered a local product for 12.37 and recovered its price and name. | Simulated local product; no payment |
| block | Blocked the peer, recorded an application with a distinct reason and recovered it on reload. | Local synthetic data in an isolated browser session; no external service or host disk-write certification |
| weather | Recorded 南岸 at 17.5 degrees and recovered both on the current-weather screen. | Local synthetic data in an isolated browser session; no external service or host disk-write certification |
| taobao | Opened order management from My Account and selected unpaid orders. | Local synthetic data in an isolated browser session; no external service or host disk-write certification |
| loverspace | Registered a timed footprint and recovered the note on reload. | Local synthetic data in an isolated browser session; no external service or host disk-write certification |
| date | Saved a named outing with a cost of 37 and recovered the catalog entry. | Local synthetic data in an isolated browser session; no external service or host disk-write certification |
| lofter | Created a named collection with a synopsis and recovered the collection. | Local synthetic data in an isolated browser session; no external service or host disk-write certification |
| magazine | Registered a pasted article and found its title in the catalog after reload. | Local synthetic data in an isolated browser session; no external service or host disk-write certification |
| soundkit | Muted the first sound slot, recovered one muted slot, then unbound it and recovered zero. | Local synthetic data in an isolated browser session; no external service or host disk-write certification |
| recall | Configured one recall channel, observed one available, then disabled it and observed zero. | Local synthetic data in an isolated browser session; no external service or host disk-write certification |
| widget | Selected the note example and exported its component definition. | Local definition only; no host install |
| needsim | Built the offline needs request and checked its role and structured return format. | Local synthetic data in an isolated browser session; no external service or host disk-write certification |
| doujin | Imported a named catalog item and recovered its price and title. | Local synthetic data in an isolated browser session; no external service or host disk-write certification |
| archive | Inspected a pasted chunked-backup manifest, including its declared chats table. | Pasted manifest only; no restore |
| uterus | Read a synthetic record and matched the embryo identifier in the detail view. | Synthetic subject; canvas readout only, no host state writeback |
| taskentry | Pinned a task card and recovered the same card marked as pinned. | Local synthetic data in an isolated browser session; no external service or host disk-write certification |
| workflow | Built a one-step summary draft and checked the composability verdict without executing it. | Draft check only; not saved or executed |
| creationdesk | Requested a read-only preflight and observed the stale-session refusal without publishing. | Read-only preflight; no publish |
| backupdesk | Previewed an export package, then inspected the import plan without committing. | Preview only; no restore |
| caphealth | Generated the host capability report and checked the clipboard copy against the host identity. | Local report and clipboard only |
| accessdesk | Previewed the large-type profile, verified its unsaved state and reverted to standard. | Preview only; no accessibility preference persisted |
| affairs | Registered a named errand and recovered it after reload. | Local synthetic data in an isolated browser session; no external service or host disk-write certification |
| comms | Opened a local conversation for a named peer and recovered the thread. | Local synthetic data in an isolated browser session; no external service or host disk-write certification |
| share | Read a simulated nearby device, removed it from range and recovered the zero-device state. | Simulated nearby device; no real transfer |
| callscene | Selected the night train and reduced signal strength from 5/5 to 4/5. | Local synthetic data in an isolated browser session; no external service or host disk-write certification |
| social | Liked a seeded local post and recovered its like count. | Local synthetic data in an isolated browser session; no external service or host disk-write certification |
| daily | Ran the food rule on a pasted hotpot line and recovered a recorded match. | Pasted rule event; no background automation |
| line | Created a named local direct conversation and recovered it on reload. | Local synthetic data in an isolated browser session; no external service or host disk-write certification |

The 54 newer rows run in `remaining-host.mjs` (omit `IDS` for all 54). They use the real desktop router, views and event handlers with synthetic fixtures in isolated browser contexts. PASS means the named journey completed; the set was observed in one 54-entry batch plus a targeted rerun for the album entry after a transient host-navigation failure, not in one uninterrupted all-pass process.

Run these seven together with `IDS=sourcebook,pvdesk,musicdesk,socialguard,cotdesk,diagdesk,memtable` in `desktop-local-journeys.mjs`.

The six bridge refresh journeys run via `desktop-local-journeys.mjs` with `IDS=wallet,profile,chars,plotline,place,ledger`. Browser fixtures supply two snapshots; the real view reads both through the app's bridge adapter. No upstream plugin or persistence is certified by these six rows.

The xhs, tieba, accounting and focus journeys run in `social-discovery-host.mjs` with `tool-journeys.mjs`. The next nine run in `desktop-local-journeys.mjs` with optional comma-separated `IDS`. Their PASS results were observed across separate runs, not one uninterrupted batch. The harnesses use the actual desktop router, views and event handlers. The application storage keys under test use tab-scoped session storage. This tests serialization and fresh application construction, not SillyTavern's own disk write. `social-discovery-scope.test.mjs` separately verifies out-of-order completions across chat changes for both social apps.

Run against a local test host with the working tree installed as an extension:

```sh
ST_URL=http://127.0.0.1:8000/ PW_MODULE=/path/to/playwright-core/index.mjs CHROME=/path/to/chromium node tests/audit/social-discovery-host.mjs
node --test tests/{discovery-session,social-discovery-scope,apps-xhs-v4,apps-tieba-v4}.test.mjs
```
