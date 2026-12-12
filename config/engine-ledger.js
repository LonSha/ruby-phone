/* ============================================================
 * config/engine-ledger.js — 「引擎账目」（R27-O18 生成物，**不许手改**）
 * ------------------------------------------------------------
 * 生成：`node tools/gen_engine_ledger.mjs --write`
 * 校验：`node tools/gen_engine_ledger.mjs --check`
 * 口径：`face` = `<id>-app.js` + `*-view.js` + `*-face.js` + `*-views/*.js`（玩家看得见的那层）；
 *       `kernel` = 其余 .js（引擎 / 数据 / 桥）；`unconsumed` = 内核里**没被 face 层 import** 的模块。
 * 这份数据的用途只有一个：让「为什么这么多行代码却没有界面」变成可复核的数，而不是散文。
 * ============================================================ */
export const ENGINE_LEDGER = {
  "accessdesk": {
    "face": {
      "files": 4,
      "viewFiles": 3,
      "lines": 1080,
      "exports": 34
    },
    "kernel": {
      "files": 1,
      "lines": 102,
      "exports": 9,
      "unconsumed": [],
      "unconsumedTotal": 0
    }
  },
  "accounting": {
    "face": {
      "files": 5,
      "viewFiles": 4,
      "lines": 1628,
      "exports": 29
    },
    "kernel": {
      "files": 1,
      "lines": 298,
      "exports": 17,
      "unconsumed": [],
      "unconsumedTotal": 0
    }
  },
  "achievement": {
    "face": {
      "files": 2,
      "viewFiles": 1,
      "lines": 286,
      "exports": 2
    },
    "kernel": {
      "files": 1,
      "lines": 106,
      "exports": 1,
      "unconsumed": [],
      "unconsumedTotal": 0
    }
  },
  "affairs": {
    "face": {
      "files": 6,
      "viewFiles": 5,
      "lines": 633,
      "exports": 7
    },
    "kernel": {
      "files": 1,
      "lines": 141,
      "exports": 11,
      "unconsumed": [],
      "unconsumedTotal": 0
    }
  },
  "album": {
    "face": {
      "files": 6,
      "viewFiles": 5,
      "lines": 2914,
      "exports": 25
    },
    "kernel": {
      "files": 3,
      "lines": 1319,
      "exports": 4,
      "unconsumed": [
        "album-image-picker.js"
      ],
      "unconsumedTotal": 1
    }
  },
  "annidate": {
    "face": {
      "files": 2,
      "viewFiles": 1,
      "lines": 384,
      "exports": 6
    },
    "kernel": {
      "files": 1,
      "lines": 123,
      "exports": 12,
      "unconsumed": [],
      "unconsumedTotal": 0
    }
  },
  "archive": {
    "face": {
      "files": 3,
      "viewFiles": 2,
      "lines": 2091,
      "exports": 7
    },
    "kernel": {
      "files": 5,
      "lines": 1013,
      "exports": 53,
      "unconsumed": [
        "atomic-filesystem-snapshot-vault.js",
        "offline-airdrop-digital-legacy.js",
        "virtual-filesystem-cloud-vault.js"
      ],
      "unconsumedTotal": 3
    }
  },
  "asset": {
    "face": {
      "files": 3,
      "viewFiles": 2,
      "lines": 1097,
      "exports": 16
    },
    "kernel": {
      "files": 14,
      "lines": 8784,
      "exports": 25,
      "unconsumed": [
        "engine/asset-extract-spec.js",
        "engine/asset-holdings.js",
        "engine/asset-project.js",
        "engine/asset-terms.js",
        "engine/calendar-grid.js",
        "engine/extract-core.js"
      ],
      "unconsumedTotal": 6
    }
  },
  "audio": {
    "face": {
      "files": 2,
      "viewFiles": 1,
      "lines": 606,
      "exports": 37
    },
    "kernel": {
      "files": 7,
      "lines": 443,
      "exports": 18,
      "unconsumed": [
        "ai-voice-deepfake-tamper-detector.js",
        "audio-core.js",
        "contextual-voice-call-ambience-sim.js",
        "covert-audio-voice-memo-recorder.js",
        "haptic-retro-audio-feedback-engine.js",
        "haptic-spatial-audio-feedback-engine.js",
        "retro-haptic-acoustic-synthesizer.js"
      ],
      "unconsumedTotal": 7
    }
  },
  "avatarframe": {
    "face": {
      "files": 2,
      "viewFiles": 1,
      "lines": 621,
      "exports": 2
    },
    "kernel": {
      "files": 1,
      "lines": 264,
      "exports": 17,
      "unconsumed": [],
      "unconsumedTotal": 0
    }
  },
  "bilibili": {
    "face": {
      "files": 2,
      "viewFiles": 1,
      "lines": 1308,
      "exports": 4
    },
    "kernel": {
      "files": 4,
      "lines": 1678,
      "exports": 24,
      "unconsumed": [
        "bili-app.js",
        "bili-data.js",
        "bili-format-app.js"
      ],
      "unconsumedTotal": 3
    }
  },
  "block": {
    "face": {
      "files": 2,
      "viewFiles": 1,
      "lines": 682,
      "exports": 2
    },
    "kernel": {
      "files": 1,
      "lines": 492,
      "exports": 25,
      "unconsumed": [],
      "unconsumedTotal": 0
    }
  },
  "calendar": {
    "face": {
      "files": 2,
      "viewFiles": 1,
      "lines": 2647,
      "exports": 2
    },
    "kernel": {
      "files": 2,
      "lines": 1205,
      "exports": 9,
      "unconsumed": [],
      "unconsumedTotal": 0
    }
  },
  "call": {
    "face": {
      "files": 2,
      "viewFiles": 1,
      "lines": 240,
      "exports": 4
    },
    "kernel": {
      "files": 3,
      "lines": 254,
      "exports": 16,
      "unconsumed": [
        "contextual-cellular-call-acoustic-modulator.js",
        "dynamic-context-call-soundscape.js"
      ],
      "unconsumedTotal": 2
    }
  },
  "caphealth": {
    "face": {
      "files": 4,
      "viewFiles": 3,
      "lines": 986,
      "exports": 35
    },
    "kernel": {
      "files": 1,
      "lines": 86,
      "exports": 9,
      "unconsumed": [],
      "unconsumedTotal": 0
    }
  },
  "cardtable": {
    "face": {
      "files": 2,
      "viewFiles": 1,
      "lines": 222,
      "exports": 5
    },
    "kernel": {
      "files": 2,
      "lines": 263,
      "exports": 20,
      "unconsumed": [
        "cardtable-core.js"
      ],
      "unconsumedTotal": 1
    }
  },
  "chars": {
    "face": {
      "files": 2,
      "viewFiles": 1,
      "lines": 1051,
      "exports": 3
    },
    "kernel": {
      "files": 2,
      "lines": 329,
      "exports": 7,
      "unconsumed": [],
      "unconsumedTotal": 0
    }
  },
  "cheat": {
    "face": {
      "files": 2,
      "viewFiles": 1,
      "lines": 471,
      "exports": 4
    },
    "kernel": {
      "files": 1,
      "lines": 222,
      "exports": 17,
      "unconsumed": [],
      "unconsumedTotal": 0
    }
  },
  "clock": {
    "face": {
      "files": 2,
      "viewFiles": 1,
      "lines": 697,
      "exports": 2
    },
    "kernel": {
      "files": 2,
      "lines": 105,
      "exports": 6,
      "unconsumed": [],
      "unconsumedTotal": 0
    }
  },
  "cotdesk": {
    "face": {
      "files": 2,
      "viewFiles": 1,
      "lines": 1186,
      "exports": 6
    },
    "kernel": {
      "files": 1,
      "lines": 562,
      "exports": 49,
      "unconsumed": [],
      "unconsumedTotal": 0
    }
  },
  "creationdesk": {
    "face": {
      "files": 2,
      "viewFiles": 1,
      "lines": 1473,
      "exports": 3
    },
    "kernel": {
      "files": 2,
      "lines": 451,
      "exports": 10,
      "unconsumed": [
        "board-chat-store.js"
      ],
      "unconsumedTotal": 1
    }
  },
  "daily": {
    "face": {
      "files": 2,
      "viewFiles": 1,
      "lines": 189,
      "exports": 4
    },
    "kernel": {
      "files": 2,
      "lines": 222,
      "exports": 14,
      "unconsumed": [
        "cross-app-daily-life-fabric.js"
      ],
      "unconsumedTotal": 1
    }
  },
  "darknet": {
    "face": {
      "files": 1,
      "viewFiles": 0,
      "lines": 290,
      "exports": 17
    },
    "kernel": {
      "files": 4,
      "lines": 429,
      "exports": 37,
      "unconsumed": [
        "darknet-bizarre-bazaar-engine.js",
        "darknet-core.js",
        "darknet-dual-domain-vault.js",
        "dual-domain-space-darknet-market.js"
      ],
      "unconsumedTotal": 4
    }
  },
  "date": {
    "face": {
      "files": 2,
      "viewFiles": 1,
      "lines": 1288,
      "exports": 2
    },
    "kernel": {
      "files": 1,
      "lines": 765,
      "exports": 41,
      "unconsumed": [],
      "unconsumedTotal": 0
    }
  },
  "diagdesk": {
    "face": {
      "files": 4,
      "viewFiles": 3,
      "lines": 3736,
      "exports": 46
    },
    "kernel": {
      "files": 1,
      "lines": 776,
      "exports": 54,
      "unconsumed": [],
      "unconsumedTotal": 0
    }
  },
  "diagnose": {
    "face": {
      "files": 6,
      "viewFiles": 5,
      "lines": 3185,
      "exports": 27
    },
    "kernel": {
      "files": 4,
      "lines": 3554,
      "exports": 73,
      "unconsumed": [
        "device-faces.js",
        "diagnose-reason-app.js",
        "diagnose-reason-core.js"
      ],
      "unconsumedTotal": 3
    }
  },
  "diary": {
    "face": {
      "files": 2,
      "viewFiles": 1,
      "lines": 2238,
      "exports": 2
    },
    "kernel": {
      "files": 1,
      "lines": 2297,
      "exports": 1,
      "unconsumed": [],
      "unconsumedTotal": 0
    }
  },
  "dirtytalk": {
    "face": {
      "files": 2,
      "viewFiles": 1,
      "lines": 511,
      "exports": 4
    },
    "kernel": {
      "files": 1,
      "lines": 305,
      "exports": 22,
      "unconsumed": [],
      "unconsumedTotal": 0
    }
  },
  "doujin": {
    "face": {
      "files": 2,
      "viewFiles": 1,
      "lines": 1810,
      "exports": 7
    },
    "kernel": {
      "files": 1,
      "lines": 541,
      "exports": 46,
      "unconsumed": [],
      "unconsumedTotal": 0
    }
  },
  "focus": {
    "face": {
      "files": 2,
      "viewFiles": 1,
      "lines": 668,
      "exports": 2
    },
    "kernel": {
      "files": 1,
      "lines": 213,
      "exports": 14,
      "unconsumed": [],
      "unconsumedTotal": 0
    }
  },
  "freehome": {
    "face": {
      "files": 5,
      "viewFiles": 4,
      "lines": 1429,
      "exports": 40
    },
    "kernel": {
      "files": 1,
      "lines": 156,
      "exports": 17,
      "unconsumed": [],
      "unconsumedTotal": 0
    }
  },
  "gacha": {
    "face": {
      "files": 2,
      "viewFiles": 1,
      "lines": 391,
      "exports": 5
    },
    "kernel": {
      "files": 1,
      "lines": 176,
      "exports": 5,
      "unconsumed": [],
      "unconsumedTotal": 0
    }
  },
  "games": {
    "face": {
      "files": 17,
      "viewFiles": 16,
      "lines": 11255,
      "exports": 22
    },
    "kernel": {
      "files": 26,
      "lines": 11136,
      "exports": 143,
      "unconsumed": [
        "board/chess-engine.js",
        "board/gomoku-engine.js",
        "board/jungle-engine.js",
        "board/shogi-engine.js",
        "board/xiangqi-engine.js",
        "common/games-ai-context.js",
        "games-protocol-app.js",
        "poker/poker-eval-app.js",
        "undercover/undercover-rules-app.js",
        "werewolf/werewolf-rules-app.js"
      ],
      "unconsumedTotal": 10
    }
  },
  "hardware": {
    "face": {
      "files": 1,
      "viewFiles": 0,
      "lines": 482,
      "exports": 25
    },
    "kernel": {
      "files": 9,
      "lines": 1301,
      "exports": 80,
      "unconsumed": [
        "bluetooth-iot-peripheral-matrix.js",
        "device-power-sleep-scheduler.js",
        "dynamic-power-battery-physics.js",
        "hardware-core.js",
        "hardware-signal-sensor-simulator.js",
        "physical-damage-degradation-simulator.js",
        "physical-damage-touch-degradation-simulator.js",
        "rf-sniffer-matrix-engine.js",
        "thermodynamics-battery-physics-sim.js"
      ],
      "unconsumedTotal": 9
    }
  },
  "health": {
    "face": {
      "files": 2,
      "viewFiles": 1,
      "lines": 608,
      "exports": 4
    },
    "kernel": {
      "files": 21,
      "lines": 7597,
      "exports": 295,
      "unconsumed": [
        "bio-engine.js",
        "bio-races.js",
        "body-size.js",
        "descriptions-core.js",
        "family-core.js",
        "intimacy-core.js",
        "name-data.js",
        "physio-core.js",
        "race-names.js",
        "semen-capacity.js",
        "sires-core.js",
        "skill-core.js",
        "smart-wearable-biometric-interop-v2.js",
        "smart-wearable-biometric-interop.js",
        "surgery-library.js"
      ],
      "unconsumedTotal": 15
    }
  },
  "honey": {
    "face": {
      "files": 3,
      "viewFiles": 2,
      "lines": 9719,
      "exports": 5
    },
    "kernel": {
      "files": 3,
      "lines": 5497,
      "exports": 14,
      "unconsumed": [
        "honey-text-app.js",
        "honey-text-core.js"
      ],
      "unconsumedTotal": 2
    }
  },
  "investigation": {
    "face": {
      "files": 1,
      "viewFiles": 0,
      "lines": 276,
      "exports": 14
    },
    "kernel": {
      "files": 5,
      "lines": 334,
      "exports": 16,
      "unconsumed": [
        "cross-app-evidence-chain-matrix.js",
        "cross-device-forensic-timeline-reconstructor.js",
        "forensic-cross-app-clue-matrix.js",
        "forensic-timeline-clue-matrix.js",
        "investigation-core.js"
      ],
      "unconsumedTotal": 5
    }
  },
  "iot": {
    "face": {
      "files": 2,
      "viewFiles": 1,
      "lines": 339,
      "exports": 4
    },
    "kernel": {
      "files": 2,
      "lines": 245,
      "exports": 14,
      "unconsumed": [
        "smart-home-ambient-iot-hub.js"
      ],
      "unconsumedTotal": 1
    }
  },
  "kettle": {
    "face": {
      "files": 2,
      "viewFiles": 1,
      "lines": 1087,
      "exports": 3
    },
    "kernel": {
      "files": 1,
      "lines": 506,
      "exports": 38,
      "unconsumed": [],
      "unconsumedTotal": 0
    }
  },
  "keyboard": {
    "face": {
      "files": 4,
      "viewFiles": 3,
      "lines": 946,
      "exports": 24
    },
    "kernel": {
      "files": 2,
      "lines": 119,
      "exports": 12,
      "unconsumed": [
        "pixel-ime-character-slang-predictor.js"
      ],
      "unconsumedTotal": 1
    }
  },
  "ledger": {
    "face": {
      "files": 2,
      "viewFiles": 1,
      "lines": 213,
      "exports": 2
    },
    "kernel": {
      "files": 1,
      "lines": 152,
      "exports": 5,
      "unconsumed": [],
      "unconsumedTotal": 0
    }
  },
  "lexiscore": {
    "face": {
      "files": 4,
      "viewFiles": 3,
      "lines": 997,
      "exports": 24
    },
    "kernel": {
      "files": 1,
      "lines": 114,
      "exports": 13,
      "unconsumed": [],
      "unconsumedTotal": 0
    }
  },
  "line": {
    "face": {
      "files": 2,
      "viewFiles": 1,
      "lines": 592,
      "exports": 2
    },
    "kernel": {
      "files": 1,
      "lines": 367,
      "exports": 25,
      "unconsumed": [],
      "unconsumedTotal": 0
    }
  },
  "lofter": {
    "face": {
      "files": 2,
      "viewFiles": 1,
      "lines": 1507,
      "exports": 3
    },
    "kernel": {
      "files": 1,
      "lines": 851,
      "exports": 44,
      "unconsumed": [],
      "unconsumedTotal": 0
    }
  },
  "loverspace": {
    "face": {
      "files": 2,
      "viewFiles": 1,
      "lines": 1195,
      "exports": 2
    },
    "kernel": {
      "files": 1,
      "lines": 797,
      "exports": 43,
      "unconsumed": [],
      "unconsumedTotal": 0
    }
  },
  "magazine": {
    "face": {
      "files": 2,
      "viewFiles": 1,
      "lines": 1137,
      "exports": 3
    },
    "kernel": {
      "files": 1,
      "lines": 912,
      "exports": 51,
      "unconsumed": [],
      "unconsumedTotal": 0
    }
  },
  "memory": {
    "face": {
      "files": 4,
      "viewFiles": 3,
      "lines": 4493,
      "exports": 12
    },
    "kernel": {
      "files": 13,
      "lines": 6136,
      "exports": 55,
      "unconsumed": [
        "awakening-engine.js",
        "cross-repo-clock-alignment.js",
        "global-search-engine.js",
        "graph-app.js",
        "graph-bridge.js",
        "hud-bridge-parser.js",
        "keyword-overlap.js",
        "lonsha-bridge.js",
        "memory-data.js",
        "memory-engine.js",
        "memory-pool.js",
        "ruby-phone-lonsha-bidirectional-feedback-hub.js"
      ],
      "unconsumedTotal": 12
    }
  },
  "memtable": {
    "face": {
      "files": 2,
      "viewFiles": 1,
      "lines": 561,
      "exports": 6
    },
    "kernel": {
      "files": 1,
      "lines": 994,
      "exports": 50,
      "unconsumed": [],
      "unconsumedTotal": 0
    }
  },
  "mofo": {
    "face": {
      "files": 2,
      "viewFiles": 1,
      "lines": 504,
      "exports": 2
    },
    "kernel": {
      "files": 2,
      "lines": 2092,
      "exports": 6,
      "unconsumed": [
        "mofo-sync.js"
      ],
      "unconsumedTotal": 1
    }
  },
  "moments": {
    "face": {
      "files": 1,
      "viewFiles": 0,
      "lines": 249,
      "exports": 16
    },
    "kernel": {
      "files": 4,
      "lines": 316,
      "exports": 6,
      "unconsumed": [
        "moments-core.js",
        "moments-dynamic-interaction-network.js",
        "moments-living-social-ecosystem.js",
        "npc-social-graph-dynamic-moments.js"
      ],
      "unconsumedTotal": 4
    }
  },
  "mood": {
    "face": {
      "files": 2,
      "viewFiles": 1,
      "lines": 449,
      "exports": 4
    },
    "kernel": {
      "files": 1,
      "lines": 31,
      "exports": 1,
      "unconsumed": [],
      "unconsumedTotal": 0
    }
  },
  "music": {
    "face": {
      "files": 3,
      "viewFiles": 2,
      "lines": 2369,
      "exports": 4
    },
    "kernel": {
      "files": 4,
      "lines": 2224,
      "exports": 19,
      "unconsumed": [
        "music-core-app.js",
        "music-core.js"
      ],
      "unconsumedTotal": 2
    }
  },
  "musicdesk": {
    "face": {
      "files": 2,
      "viewFiles": 1,
      "lines": 1491,
      "exports": 3
    },
    "kernel": {
      "files": 1,
      "lines": 1046,
      "exports": 48,
      "unconsumed": [],
      "unconsumedTotal": 0
    }
  },
  "needsim": {
    "face": {
      "files": 2,
      "viewFiles": 1,
      "lines": 1397,
      "exports": 3
    },
    "kernel": {
      "files": 2,
      "lines": 1001,
      "exports": 63,
      "unconsumed": [],
      "unconsumedTotal": 0
    }
  },
  "network": {
    "face": {
      "files": 1,
      "viewFiles": 0,
      "lines": 441,
      "exports": 20
    },
    "kernel": {
      "files": 8,
      "lines": 630,
      "exports": 23,
      "unconsumed": [
        "cellular-radio-weak-signal-simulation.js",
        "cellular-rf-proximity-radar.js",
        "network-core.js",
        "offline-direct-airdrop-engine.js",
        "offline-direct-p2p-file-airdrop-transceiver.js",
        "offline-mesh-beacon-transceiver.js",
        "radio-cellular-weak-signal-sim.js",
        "sim-card-carrier-imsi-switcher.js"
      ],
      "unconsumedTotal": 8
    }
  },
  "notifications": {
    "face": {
      "files": 4,
      "viewFiles": 3,
      "lines": 1601,
      "exports": 19
    },
    "kernel": {
      "files": 3,
      "lines": 138,
      "exports": 6,
      "unconsumed": [
        "npc-autonomous-notification-synthesizer.js",
        "temporal-notification-timeline-pixel-led.js"
      ],
      "unconsumedTotal": 2
    }
  },
  "peek": {
    "face": {
      "files": 2,
      "viewFiles": 1,
      "lines": 344,
      "exports": 4
    },
    "kernel": {
      "files": 1,
      "lines": 729,
      "exports": 2,
      "unconsumed": [],
      "unconsumedTotal": 0
    }
  },
  "periodmath": {
    "face": {
      "files": 2,
      "viewFiles": 1,
      "lines": 332,
      "exports": 5
    },
    "kernel": {
      "files": 1,
      "lines": 156,
      "exports": 15,
      "unconsumed": [],
      "unconsumedTotal": 0
    }
  },
  "phone": {
    "face": {
      "files": 3,
      "viewFiles": 2,
      "lines": 4402,
      "exports": 4
    },
    "kernel": {
      "files": 7,
      "lines": 1840,
      "exports": 33,
      "unconsumed": [
        "first-chunk-barrier.js",
        "phone-text-app.js",
        "sms-popup.js",
        "status-tracker.js"
      ],
      "unconsumedTotal": 4
    }
  },
  "piggy": {
    "face": {
      "files": 2,
      "viewFiles": 1,
      "lines": 855,
      "exports": 4
    },
    "kernel": {
      "files": 1,
      "lines": 398,
      "exports": 16,
      "unconsumed": [],
      "unconsumedTotal": 0
    }
  },
  "pixiv": {
    "face": {
      "files": 2,
      "viewFiles": 1,
      "lines": 1956,
      "exports": 3
    },
    "kernel": {
      "files": 2,
      "lines": 1149,
      "exports": 59,
      "unconsumed": [],
      "unconsumedTotal": 0
    }
  },
  "place": {
    "face": {
      "files": 2,
      "viewFiles": 1,
      "lines": 1282,
      "exports": 6
    },
    "kernel": {
      "files": 1,
      "lines": 441,
      "exports": 10,
      "unconsumed": [],
      "unconsumedTotal": 0
    }
  },
  "playbook": {
    "face": {
      "files": 2,
      "viewFiles": 1,
      "lines": 252,
      "exports": 2
    },
    "kernel": {
      "files": 1,
      "lines": 133,
      "exports": 1,
      "unconsumed": [],
      "unconsumedTotal": 0
    }
  },
  "plotline": {
    "face": {
      "files": 2,
      "viewFiles": 1,
      "lines": 1012,
      "exports": 4
    },
    "kernel": {
      "files": 2,
      "lines": 646,
      "exports": 20,
      "unconsumed": [],
      "unconsumedTotal": 0
    }
  },
  "profile": {
    "face": {
      "files": 2,
      "viewFiles": 1,
      "lines": 329,
      "exports": 3
    },
    "kernel": {
      "files": 1,
      "lines": 252,
      "exports": 10,
      "unconsumed": [],
      "unconsumedTotal": 0
    }
  },
  "punchcard": {
    "face": {
      "files": 2,
      "viewFiles": 1,
      "lines": 800,
      "exports": 4
    },
    "kernel": {
      "files": 1,
      "lines": 322,
      "exports": 22,
      "unconsumed": [],
      "unconsumedTotal": 0
    }
  },
  "pvdesk": {
    "face": {
      "files": 2,
      "viewFiles": 1,
      "lines": 1730,
      "exports": 3
    },
    "kernel": {
      "files": 1,
      "lines": 858,
      "exports": 55,
      "unconsumed": [],
      "unconsumedTotal": 0
    }
  },
  "reading": {
    "face": {
      "files": 2,
      "viewFiles": 1,
      "lines": 2739,
      "exports": 4
    },
    "kernel": {
      "files": 3,
      "lines": 995,
      "exports": 24,
      "unconsumed": [],
      "unconsumedTotal": 0
    }
  },
  "recall": {
    "face": {
      "files": 2,
      "viewFiles": 1,
      "lines": 1380,
      "exports": 3
    },
    "kernel": {
      "files": 1,
      "lines": 455,
      "exports": 31,
      "unconsumed": [],
      "unconsumedTotal": 0
    }
  },
  "regexfilter": {
    "face": {
      "files": 2,
      "viewFiles": 1,
      "lines": 548,
      "exports": 2
    },
    "kernel": {
      "files": 1,
      "lines": 290,
      "exports": 19,
      "unconsumed": [],
      "unconsumedTotal": 0
    }
  },
  "search": {
    "face": {
      "files": 3,
      "viewFiles": 2,
      "lines": 1839,
      "exports": 17
    },
    "kernel": {
      "files": 2,
      "lines": 73,
      "exports": 2,
      "unconsumed": [
        "global-pinyin-search-deeplink-router.js"
      ],
      "unconsumedTotal": 1
    }
  },
  "security": {
    "face": {
      "files": 1,
      "viewFiles": 0,
      "lines": 419,
      "exports": 18
    },
    "kernel": {
      "files": 12,
      "lines": 885,
      "exports": 30,
      "unconsumed": [
        "app-sandbox-permission-interceptor.js",
        "app-sandbox-permission-matrix.js",
        "biometrics-duress-panic-wipe-vault.js",
        "crash-dump-telemetry-auto-reboot.js",
        "dead-man-switch-digital-vault.js",
        "duress-privacy-vault-disguise.js",
        "local-sandbox-reverse-shell-executor.js",
        "pixel-geek-terminal-sandbox.js",
        "sandbox-file-encryption-leak-tracer.js",
        "security-core.js",
        "system-full-snapshot-backup-engine.js",
        "virtual-shell-geek-sandbox-terminal.js"
      ],
      "unconsumedTotal": 12
    }
  },
  "settings": {
    "face": {
      "files": 14,
      "viewFiles": 13,
      "lines": 15170,
      "exports": 66
    },
    "kernel": {
      "files": 12,
      "lines": 3567,
      "exports": 36,
      "unconsumed": [
        "ambient-lockscreen-wallpaper-engine.js",
        "security-history.js",
        "session-isolation-full-phone-mirror.js",
        "virtual-device-contextual-orchestrator.js"
      ],
      "unconsumedTotal": 4
    }
  },
  "share": {
    "face": {
      "files": 2,
      "viewFiles": 1,
      "lines": 284,
      "exports": 4
    },
    "kernel": {
      "files": 3,
      "lines": 300,
      "exports": 19,
      "unconsumed": [
        "nfc-airdrop-proximity-exchange.js",
        "universal-sharesheet-intent-bus.js"
      ],
      "unconsumedTotal": 2
    }
  },
  "shop": {
    "face": {
      "files": 3,
      "viewFiles": 2,
      "lines": 1159,
      "exports": 8
    },
    "kernel": {
      "files": 2,
      "lines": 464,
      "exports": 28,
      "unconsumed": [
        "on-demand-delivery-takeout-ecosystem.js"
      ],
      "unconsumedTotal": 1
    }
  },
  "social": {
    "face": {
      "files": 2,
      "viewFiles": 1,
      "lines": 205,
      "exports": 4
    },
    "kernel": {
      "files": 2,
      "lines": 231,
      "exports": 14,
      "unconsumed": [
        "npc-autonomous-social-feed-engine.js"
      ],
      "unconsumedTotal": 1
    }
  },
  "socialguard": {
    "face": {
      "files": 2,
      "viewFiles": 1,
      "lines": 349,
      "exports": 6
    },
    "kernel": {
      "files": 1,
      "lines": 355,
      "exports": 29,
      "unconsumed": [],
      "unconsumedTotal": 0
    }
  },
  "soundkit": {
    "face": {
      "files": 2,
      "viewFiles": 1,
      "lines": 1143,
      "exports": 3
    },
    "kernel": {
      "files": 1,
      "lines": 649,
      "exports": 35,
      "unconsumed": [],
      "unconsumedTotal": 0
    }
  },
  "sourcebook": {
    "face": {
      "files": 2,
      "viewFiles": 1,
      "lines": 1079,
      "exports": 3
    },
    "kernel": {
      "files": 1,
      "lines": 636,
      "exports": 43,
      "unconsumed": [],
      "unconsumedTotal": 0
    }
  },
  "stickerdesk": {
    "face": {
      "files": 2,
      "viewFiles": 1,
      "lines": 219,
      "exports": 5
    },
    "kernel": {
      "files": 1,
      "lines": 172,
      "exports": 13,
      "unconsumed": [],
      "unconsumedTotal": 0
    }
  },
  "sullydesk": {
    "face": {
      "files": 4,
      "viewFiles": 3,
      "lines": 932,
      "exports": 34
    },
    "kernel": {
      "files": 1,
      "lines": 220,
      "exports": 19,
      "unconsumed": [],
      "unconsumedTotal": 0
    }
  },
  "summdesk": {
    "face": {
      "files": 2,
      "viewFiles": 1,
      "lines": 202,
      "exports": 4
    },
    "kernel": {
      "files": 1,
      "lines": 184,
      "exports": 13,
      "unconsumed": [],
      "unconsumedTotal": 0
    }
  },
  "taobao": {
    "face": {
      "files": 2,
      "viewFiles": 1,
      "lines": 1281,
      "exports": 3
    },
    "kernel": {
      "files": 1,
      "lines": 626,
      "exports": 35,
      "unconsumed": [],
      "unconsumedTotal": 0
    }
  },
  "tarot": {
    "face": {
      "files": 5,
      "viewFiles": 4,
      "lines": 1087,
      "exports": 26
    },
    "kernel": {
      "files": 1,
      "lines": 153,
      "exports": 6,
      "unconsumed": [],
      "unconsumedTotal": 0
    }
  },
  "theater": {
    "face": {
      "files": 2,
      "viewFiles": 1,
      "lines": 392,
      "exports": 5
    },
    "kernel": {
      "files": 1,
      "lines": 185,
      "exports": 11,
      "unconsumed": [],
      "unconsumedTotal": 0
    }
  },
  "tieba": {
    "face": {
      "files": 2,
      "viewFiles": 1,
      "lines": 761,
      "exports": 4
    },
    "kernel": {
      "files": 1,
      "lines": 304,
      "exports": 2,
      "unconsumed": [],
      "unconsumedTotal": 0
    }
  },
  "timeweaver": {
    "face": {
      "files": 3,
      "viewFiles": 2,
      "lines": 829,
      "exports": 5
    },
    "kernel": {
      "files": 3,
      "lines": 860,
      "exports": 21,
      "unconsumed": [
        "timeweaver-engine.js"
      ],
      "unconsumedTotal": 1
    }
  },
  "traveldesk": {
    "face": {
      "files": 2,
      "viewFiles": 1,
      "lines": 807,
      "exports": 7
    },
    "kernel": {
      "files": 5,
      "lines": 750,
      "exports": 43,
      "unconsumed": [
        "didi-mobility-ride-hailing-system.js"
      ],
      "unconsumedTotal": 1
    }
  },
  "usage": {
    "face": {
      "files": 2,
      "viewFiles": 1,
      "lines": 753,
      "exports": 3
    },
    "kernel": {
      "files": 1,
      "lines": 213,
      "exports": 10,
      "unconsumed": [],
      "unconsumedTotal": 0
    }
  },
  "uterus": {
    "face": {
      "files": 2,
      "viewFiles": 1,
      "lines": 1502,
      "exports": 4
    },
    "kernel": {
      "files": 1,
      "lines": 1403,
      "exports": 85,
      "unconsumed": [],
      "unconsumedTotal": 0
    }
  },
  "wallet": {
    "face": {
      "files": 2,
      "viewFiles": 1,
      "lines": 774,
      "exports": 3
    },
    "kernel": {
      "files": 2,
      "lines": 597,
      "exports": 9,
      "unconsumed": [],
      "unconsumedTotal": 0
    }
  },
  "wangxiang": {
    "face": {
      "files": 2,
      "viewFiles": 1,
      "lines": 4111,
      "exports": 6
    },
    "kernel": {
      "files": 2,
      "lines": 373,
      "exports": 5,
      "unconsumed": [],
      "unconsumedTotal": 0
    }
  },
  "weather": {
    "face": {
      "files": 2,
      "viewFiles": 1,
      "lines": 701,
      "exports": 4
    },
    "kernel": {
      "files": 1,
      "lines": 346,
      "exports": 23,
      "unconsumed": [],
      "unconsumedTotal": 0
    }
  },
  "wechat": {
    "face": {
      "files": 6,
      "viewFiles": 5,
      "lines": 25453,
      "exports": 12
    },
    "kernel": {
      "files": 29,
      "lines": 18784,
      "exports": 105,
      "unconsumed": [
        "chat-read-cursor.js",
        "group-admin.js",
        "group-scheduler.js",
        "keystroke-biometrics-typing-hesitation.js",
        "quick-reply-draft.js",
        "smart-reply-chips-engine.js",
        "smart-reply-predictive-chips.js",
        "typing-hesitation-recall-anxiety.js",
        "wechat-intuition-reply-chips.js"
      ],
      "unconsumedTotal": 9
    }
  },
  "weibo": {
    "face": {
      "files": 3,
      "viewFiles": 2,
      "lines": 5149,
      "exports": 5
    },
    "kernel": {
      "files": 3,
      "lines": 3027,
      "exports": 16,
      "unconsumed": [
        "weibo-text-app.js",
        "weibo-text-core.js"
      ],
      "unconsumedTotal": 2
    }
  },
  "widget": {
    "face": {
      "files": 3,
      "viewFiles": 2,
      "lines": 1307,
      "exports": 17
    },
    "kernel": {
      "files": 1,
      "lines": 510,
      "exports": 26,
      "unconsumed": [],
      "unconsumedTotal": 0
    }
  },
  "workflow": {
    "face": {
      "files": 2,
      "viewFiles": 1,
      "lines": 239,
      "exports": 2
    },
    "kernel": {
      "files": 2,
      "lines": 392,
      "exports": 7,
      "unconsumed": [
        "workflow-core.js"
      ],
      "unconsumedTotal": 1
    }
  },
  "worldpulse": {
    "face": {
      "files": 2,
      "viewFiles": 1,
      "lines": 803,
      "exports": 4
    },
    "kernel": {
      "files": 2,
      "lines": 365,
      "exports": 15,
      "unconsumed": [],
      "unconsumedTotal": 0
    }
  },
  "xhs": {
    "face": {
      "files": 2,
      "viewFiles": 1,
      "lines": 649,
      "exports": 2
    },
    "kernel": {
      "files": 1,
      "lines": 145,
      "exports": 1,
      "unconsumed": [],
      "unconsumedTotal": 0
    }
  }
};
