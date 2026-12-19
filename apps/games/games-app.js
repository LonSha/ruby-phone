/* ========================================================
 *  柚月小手机 (Yuzuki's Little Phone)
 *  游戏大厅入口
 * ======================================================== */

import { PokerApp } from './poker/poker-app.js';
import { storyNowWallFallback } from '../../config/time-source.js';
// [v2.82.0] 构造期全局监听器收口所需：单次 guard 与宿主级登记层（可回收）。
import { onceFlag, globalRuntime } from '../../config/runtime-lifecycle.js';
import { PHONE_EVENTS } from '../../config/phone-events.js';
import { numOrNull } from '../../config/num-gate.js';
import { Game2048Data } from './game2048/game2048-data.js';
import { Game2048View } from './game2048/game2048-view.js';
import { SudokuData } from './sudoku/sudoku-data.js';
import { SudokuView } from './sudoku/sudoku-view.js';
import { CatboxData } from './catbox/catbox-data.js';
import { CatboxView } from './catbox/catbox-view.js';
import { WerewolfData } from './werewolf/werewolf-data.js';
import { WerewolfView } from './werewolf/werewolf-view.js';
import { UndercoverData } from './undercover/undercover-data.js';
import { UndercoverView } from './undercover/undercover-view.js';
import { BoardData } from './board/board-data.js';
import { BoardView } from './board/board-view.js';
import { SeaTurtleData } from './seaturtle/seaturtle-data.js';
import { SeaTurtleView } from './seaturtle/seaturtle-view.js';
import { GuessWhatData, isGuessHit, GUESS_MAX_ROUNDS } from './guesswhat/guesswhat-data.js';
import { GuessWhatView } from './guesswhat/guesswhat-view.js';
import { ScriptKillData, ownerDisplayOf } from './scriptkill/scriptkill-data.js';
import { SK_ASSIGN_MODES } from './scriptkill/scriptkill-data.js';
import { ShogiEngine } from './board/shogi-engine.js';
/* [R29-GM1] 游戏大厅第二遍面（纯面）：六源读数归一 + 三态回执。 */
import {
    GM_DEFAULTS, collectOf, rowsOf, filterOf, groupOf, sliceOf, receiptOf,
    exportOf as exportGmPassOf, selfCheck as gmPassSurfaceCheck
} from './gm-face.js';
import { ScriptKillView } from './scriptkill/scriptkill-view.js';
import { LudoData, rollLudoDice, isLudoEventCell, LUDO_AI_EVENTS, LUDO_QUESTION_TYPES, ludoModeLabel } from './ludo/ludo-data.js';
import { LudoView } from './ludo/ludo-view.js';
// [v4.102.0 · R13-O3] 推理谜题：mystery-engine 的第一个产品端界面。
import { MysteryView } from './mystery/mystery-view.js';
/* [v4.192.0] 狼人杀/谁是卧底 AI 协议解析面抽成纯函数内核：本文件 15 个方法体一行转调
 *   （_parseUndercoverDealerResult / _parseUndercoverSpeech / _parseUndercoverVotes /
 *   _formatUndercoverPublicLog / _parseWerewolfMatch / _parseWerewolfSpeech /
 *   _parseWerewolfLastWords / _parseWerewolfNightDecision / _parseWerewolfVoteDecision /
 *   _extractWerewolfField / _extractWerewolfNightField / _extractFirstNumber /
 *   _formatWerewolfPublicChatLog / _formatWerewolfVoteHistory / _resolveWerewolfVoteTarget /
 *   _fallbackWerewolfVoteTarget / _formatWerewolfPublicStateMessage /
 *   _formatWerewolfPublicLogMessage / _formatWerewolfSpeechTaskMessage /
 *   _buildWerewolfFallbackPlayers / _buildWerewolfPublicRecordMessages）。 */
import {
    parseUndercoverDealerResult as _gpParseUndercoverDealerResult,
    parseUndercoverSpeech as _gpParseUndercoverSpeech,
    parseUndercoverVotes as _gpParseUndercoverVotes,
    formatUndercoverPublicLog as _gpFormatUndercoverPublicLog,
    parseWerewolfMatch as _gpParseWerewolfMatch,
    parseWerewolfSpeech as _gpParseWerewolfSpeech,
    parseWerewolfLastWords as _gpParseWerewolfLastWords,
    parseWerewolfNightDecision as _gpParseWerewolfNightDecision,
    parseWerewolfVoteDecision as _gpParseWerewolfVoteDecision,
    normalizeWerewolfPotion as _gpNormalizeWerewolfPotion,
    extractLabeledField as _gpExtractLabeledField,
    extractNightField as _gpExtractNightField,
    formatWerewolfPublicChatLog as _gpFormatWerewolfPublicChatLog,
    formatWerewolfVoteHistory as _gpFormatWerewolfVoteHistory,
    resolveWerewolfVoteTarget as _gpResolveWerewolfVoteTarget,
    fallbackWerewolfVoteTarget as _gpFallbackWerewolfVoteTarget,
    formatWerewolfPublicStateMessage as _gpFormatWerewolfPublicStateMessage,
    formatWerewolfPublicLogMessage as _gpFormatWerewolfPublicLogMessage,
    formatWerewolfSpeechTaskMessage as _gpFormatWerewolfSpeechTaskMessage,
    buildWerewolfFallbackPlayers as _gpBuildWerewolfFallbackPlayers,
    buildWerewolfPublicRecordMessages as _gpBuildWerewolfPublicRecordMessages
} from './games-protocol-core.js';

const CATBOX_CSS_URL = new URL('./catbox/catbox.css?v=1.0.0', import.meta.url).href;
const WEREWOLF_CSS_URL = new URL('./werewolf/werewolf.css?v=1.0.49', import.meta.url).href;
const WEREWOLF_API_COOLDOWN_MS = 5000;
const WEREWOLF_LAST_WORDS_TIMEOUT_MS = 180000;
const UNDERCOVER_PLAYER_COUNT = 6;
const UNDERCOVER_USER_TURN_DELAY_MS = 6000;
const UNDERCOVER_API_COOLDOWN_MS = 5000;
// [v3.32.0] 两个「AI 对局」小游戏的节流：AI 思考间隔 / 连续请求冷却。
//   取值与狼人杀、谁是卧底保持同一量级，避免同桌并发打满代理。
const SEATURTLE_AI_STEP_DELAY_MS = 2200;
const GUESSWHAT_AI_STEP_DELAY_MS = 1200;
const DIALOG_GAME_API_COOLDOWN_MS = 5000;
// [v3.33.0] 两个「剧情型对局」的节流与概率（与上一批同量级）。
//   剧本杀的搜证空手率是大厅原口径（30%），不是本仓新定的口味。
const SCRIPTKILL_AI_STEP_DELAY_MS = 1800;
const SCRIPTKILL_SEARCH_EMPTY_RATE = 0.3;
const LUDO_AI_STEP_DELAY_MS = 800;
/* [v3.33.0] 飞行棋事件词 → 中性短句。事件词表以数据层 `LUDO_AI_EVENTS` 为准，这里只补说法，
 *   两边是**同一张表的两半**（判据钉住「每个事件词都有落点、且没有多余词」）——
 *   避免出现「编排层认识、数据层不认识」的幽灵事件。
 *   ★ 起手那版根本没有这张表：`LUDO_AI_EVENTS` 导出后全仓零消费（dead-export 门当场报红）。
 *   措辞一律**不带主语**（主语由调用处拼），因为同一个词在两种语境下共用：
 *   「小雅 掷出 6 点。」（谁做的）与「小雅 被对方踩回起点。」（谁受的）。 */
const LUDO_EVENT_LABELS = {
    roll_6: '掷出 6 点',
    kick_char: '踩回对方棋子',
    kick_user: '被对方踩回起点',
    char_win: '到达终点',
    user_win: '到达终点',
    answer_question: '正在回答问题',
    evaluate_answer: '正在评价回答'
};
/* 白名单：只有在这一张表里的事件词才能被落成文案（未知词一律不落） */
const LUDO_EVENT_SET = new Set(LUDO_AI_EVENTS);
const CATBOX_PRELOAD_ASSETS = [
    new URL('./catbox/assets/wxxw1.png', import.meta.url).href,
    new URL('./catbox/assets/wxxw2.png', import.meta.url).href,
    new URL('./catbox/assets/wxxw3.jpeg', import.meta.url).href,
    new URL('./catbox/assets/wxxw4.png', import.meta.url).href,
    new URL('./catbox/assets/A1.png', import.meta.url).href,
    new URL('./catbox/assets/A2.png', import.meta.url).href,
    new URL('./catbox/assets/A3.png', import.meta.url).href,
    new URL('./catbox/assets/A4.png', import.meta.url).href,
    new URL('./catbox/assets/A5.png', import.meta.url).href,
    new URL('./catbox/assets/A6.png', import.meta.url).href,
    new URL('./catbox/assets/A7.png', import.meta.url).href,
    new URL('./catbox/assets/A8.png', import.meta.url).href,
    new URL('./catbox/assets/A9.png', import.meta.url).href,
    new URL('./catbox/assets/A10.png', import.meta.url).href,
    new URL('./catbox/assets/A11.png', import.meta.url).href,
    new URL('./catbox/assets/A12.png', import.meta.url).href,
    new URL('./catbox/assets/tzxf.png', import.meta.url).href
];

/* [R30 · 第 25 组] 游戏大厅当宿主：把七只玩法/工具件挂成页签（本体与视图一行未改，走代理 shell）。 */
import { renderMergedHost, mergedAppShell } from '../../config/app-merge-host.js';
import { GamesProtocolApp } from './games-protocol-app.js';
import { GachaApp } from '../gacha/gacha-app.js';
import { PokerEvalApp } from './poker/poker-eval-app.js';
import { WerewolfRulesApp } from './werewolf/werewolf-rules-app.js';
import { UndercoverRulesApp } from './undercover/undercover-rules-app.js';
import { CheatApp } from '../cheat/cheat-app.js';
import { MofoApp } from '../mofo/mofo-app.js';
const GAMES_HOST_TABS = [
    { id: 'games', label: '游戏大厅' },
    { id: 'gamesprotocol', label: '游戏协议' },
    { id: 'gacha', label: '幸运转盘' },
    { id: 'pokereval', label: '牌型评估' },
    { id: 'wwrules', label: '狼人杀规则' },
    { id: 'ucrules', label: '卧底规则' },
    { id: 'cheat', label: '金手指' },
    { id: 'mofo', label: '魔坊' }
];
export class GamesApp extends PokerApp {
    /* [R30 · 第 25 组] 旧入口的页签投递口（内联数组，v3650 B 组按 shape array 对账）。 */
    setTab(tab) {
        const t = String(tab || '');
        const ok = ['games', 'gamesprotocol', 'gacha', 'pokereval', 'wwrules', 'ucrules', 'cheat', 'mofo'];
        if (!ok.includes(t)) return;
        this._hostTab = t;
    }
    /* 宿主壳：大厅那一档走父类的 render（原样），被并档画进页签体。 */
    render() {
        return renderMergedHost(this, {
            self: 'games',
            tabs: GAMES_HOST_TABS,
            container: () => this._hostContainer(),
            selfRender: () => super.render(),
            subs: () => this._ensureSubApps(),
            maxCols: 4
        });
    }
    _hostContainer() {
        if (typeof document === 'undefined') return null;
        try { return document.querySelector('.phone-view-current'); } catch (_e) { return null; }
    }
    /* 七只被并进来的玩法/工具件懒建（挂 window.VirtualPhone.<key>：换会话重绑表按 key 找）。 */
    _ensureSubApps() {
        const hasVp = (typeof window !== 'undefined' && window.VirtualPhone);
        if (!this._subShell) this._subShell = mergedAppShell(this.phoneShell, () => this._proxyTarget);
        const sub = this._subShell;
        const storage = this.storage;
        if (!this._gamesprotocolApp) this._gamesprotocolApp = hasVp ? (window.VirtualPhone.gamesProtocolApp = new GamesProtocolApp(sub, storage)) : new GamesProtocolApp(sub, storage);
        if (!this._gachaApp) this._gachaApp = hasVp ? (window.VirtualPhone.gachaApp = new GachaApp(sub, storage)) : new GachaApp(sub, storage);
        if (!this._pokerevalApp) this._pokerevalApp = hasVp ? (window.VirtualPhone.pokerEvalApp = new PokerEvalApp(sub, storage)) : new PokerEvalApp(sub, storage);
        if (!this._wwrulesApp) this._wwrulesApp = hasVp ? (window.VirtualPhone.wwRulesApp = new WerewolfRulesApp(sub, storage)) : new WerewolfRulesApp(sub, storage);
        if (!this._ucrulesApp) this._ucrulesApp = hasVp ? (window.VirtualPhone.ucRulesApp = new UndercoverRulesApp(sub, storage)) : new UndercoverRulesApp(sub, storage);
        if (!this._cheatApp) this._cheatApp = hasVp ? (window.VirtualPhone.cheatApp = new CheatApp(sub, storage)) : new CheatApp(sub, storage);
        if (!this._mofoApp) this._mofoApp = hasVp ? (window.VirtualPhone.mofoApp = new MofoApp(sub, storage)) : new MofoApp(sub, storage);
        return {
            gamesprotocol: this._gamesprotocolApp, gacha: this._gachaApp, pokereval: this._pokerevalApp,
            wwrules: this._wwrulesApp, ucrules: this._ucrulesApp, cheat: this._cheatApp, mofo: this._mofoApp
        };
    }
    constructor(phoneShell, storage) {
        super(phoneShell, storage);
        this.game2048Data = new Game2048Data(storage);
        this.game2048View = new Game2048View(this);
        this.sudokuData = new SudokuData(storage);
        this.sudokuView = new SudokuView(this);
        this.catboxData = new CatboxData(storage);
        this.catboxView = new CatboxView(this);
        this.werewolfData = new WerewolfData(storage);
        this.werewolfView = new WerewolfView(this);
        this.undercoverData = new UndercoverData(storage);
        this.undercoverView = new UndercoverView(this);
        this.boardData = new BoardData(storage);
        this.boardView = new BoardView(this);
        this.seaTurtleData = new SeaTurtleData(storage);
        this.seaTurtleView = new SeaTurtleView(this);
        this.guessWhatData = new GuessWhatData(storage);
        this.guessWhatView = new GuessWhatView(this);
        this.scriptKillData = new ScriptKillData(storage);
        this.scriptKillView = new ScriptKillView(this);
        this.ludoData = new LudoData(storage);
        this.ludoView = new LudoView(this);
        this.mysteryView = new MysteryView(this);
        this._werewolfDriving = false;
        this._werewolfNightDriving = false;
        this._lastWerewolfApiRequestAt = 0;
        this._undercoverDriving = false;
        this._undercoverRunId = 0;
        this._seaTurtleDriving = false;
        this._guessWhatSending = false;
        this._scriptKillDriving = false;
        this._scriptKillVoting = false;
        this._ludoDriving = false;
        this._dialogGameLastApiAt = 0;
        this._undercoverAbortController = null;
        this._undercoverPendingUserContext = false;
        this._undercoverUserTurnTimer = null;
        this._undercoverUserTurnDelayMs = UNDERCOVER_USER_TURN_DELAY_MS;
        this._undercoverApiCooldownMs = UNDERCOVER_API_COOLDOWN_MS;
        this._lastUndercoverApiCompletedAt = 0;
        this._preloadCatboxAssets();
        this._preloadWerewolfAssets();
        this.undercoverView.preload();
        // [v2.82.0] 构造期全局监听器入登记层（可回收）+ 单次 guard（重建不累积）。
        //   修前形态：匿名 handler 内联在构造函数里，无人持有、无解绑出口、无幂等
        //   guard；且闭包直接钉住 `this`（旧实例）—— 实例被丢弃后旧闭包仍活着，
        //   每次重建都在 window 上沉淀一个。实测（零依赖最小宿主探针）：
        //   5 轮「构造 → deactivate → sudokuView.destroy」后残留 10 个监听器。
        //   改法与 honey/mofo/wechat/poker 同款：onceFlag 只绑一次 + 进 globalRuntime
        //   （宿主级登记，可回收），handler 内经 window.VirtualPhone?.gamesApp
        //   **动态取活实例**，不再钉住旧实例。行为等价：判据仍是活实例的 currentView。
        if (onceFlag('gamesPanelVisibility')) {
            globalRuntime.addListener(window, PHONE_EVENTS.PANEL_VISIBILITY, (event) => {
                const app = window.VirtualPhone?.gamesApp;
                if (!app || app.currentView !== 'sudoku') return;
                if (event?.detail?.open) {
                    app.sudokuData?.resumeTimer?.();
                    app.sudokuView?.render?.();
                } else {
                    app.sudokuView?.destroy?.();
                }
            }, false, 'games:panel-visibility');
        }
    }

    open2048() {
        this.applyPhoneChromeTheme();
        this.currentView = 'game2048';
        this.game2048View.render();
    }

    openSeaTurtle() {
        this.applyPhoneChromeTheme();
        this.currentView = 'seaturtle';
        this.seaTurtleView.render();
    }

    openGuessWhat() {
        this.applyPhoneChromeTheme();
        this.currentView = 'guesswhat';
        this.guessWhatView.render();
    }
    openScriptKill() {
        this.applyPhoneChromeTheme();
        this.currentView = 'scriptkill';
        this.scriptKillView.render();
    }
    openLudo() {
        this.applyPhoneChromeTheme();
        this.currentView = 'ludo';
        this.ludoView.render();
    }

    /* [v4.102.0 · R13-O3] 推理谜题入口。
     * 只切视图 + 交给视图自己开局：不在这里碰 storage、不预热谜题 ——
     * 进度本来就不跨会话（见 mystery-view.js 头注的诚实边界）。 */
    openMystery() {
        this.applyPhoneChromeTheme();
        this.currentView = 'mystery';
        this.mysteryView.render();
    }

    // [v3.32.0] 两个对话型对局共用的一次性 API 冷却：避免连续请求打满代理。
    async _waitDialogGameApiCooldown(cooldownMs = DIALOG_GAME_API_COOLDOWN_MS) {
        const now = Date.now();
        const waited = now - (this._dialogGameLastApiAt || 0);
        const bound = numOrNull(cooldownMs) ?? DIALOG_GAME_API_COOLDOWN_MS;
        if (waited < bound) {
            await new Promise(resolve => setTimeout(resolve, bound - waited));
        }
        this._dialogGameLastApiAt = Date.now();
    }

    openUndercover() {
        this.applyPhoneChromeTheme();
        this.currentView = 'undercover';
        this.undercoverView.render();
    }

    getWechatContactsForUndercover() {
        const wechatData = this.getWechatData();
        const rawContacts = wechatData?.getContacts?.() || [];
        return this.getWechatContactsForPoker().map(contact => {
            const raw = rawContacts.find(item => (
                String(item?.id || '').trim() === contact.id
                || String(item?.name || '').trim() === contact.name
                || String(item?.remark || '').trim() === contact.name
            )) || {};
            return {
                ...contact,
                personality: String(
                    raw.personality
                    || raw.signature
                    || raw.description
                    || raw.remark
                    || '熟悉用户，发言自然，会根据场上内容判断'
                ).trim()
            };
        });
    }

    async startUndercoverGame(invitedContacts = []) {
        this.stopUndercoverFlow();
        this._lastUndercoverApiCompletedAt = 0;
        const runId = this._undercoverRunId;
        const wechatData = this.getWechatData();
        const userInfo = wechatData?.getUserInfo?.() || {};
        const prepared = this.undercoverData.prepareGame({
            name: String(userInfo.name || '你').trim() || '你',
            avatar: this.resolvePlayerAvatar({ id: 'user', name: userInfo.name || '你', avatar: userInfo.avatar }),
            personality: String(userInfo.signature || userInfo.personality || '按用户自己的方式发言').trim()
        }, invitedContacts);
        this.undercoverView.renderGame(prepared);

        return this._runUndercoverDealerStep(prepared, runId);
    }

    resumeUndercoverGame() {
        const storedGame = this.undercoverData.getState().game;
        if (!storedGame) return false;
        this.stopUndercoverFlow();
        const runId = this._undercoverRunId;
        const latestPublicMessage = [...(storedGame.chatMessages || [])]
            .reverse()
            .find(message => message?.source !== 'system');
        this._undercoverPendingUserContext = latestPublicMessage?.source === 'user';
        this.undercoverView.renderGame(storedGame);
        if (storedGame.phase === 'ended' || storedGame.status === 'error') return true;
        if (storedGame.phase === 'matching') {
            const prepared = this.undercoverData.markDealerThinking();
            this.undercoverView.syncGameRuntimeState?.(prepared);
            Promise.resolve().then(() => this._runUndercoverDealerStep(prepared, runId));
            return true;
        }
        Promise.resolve().then(() => this.driveUndercoverTurns({
            runId,
            includeUserContext: this._undercoverPendingUserContext
        }));
        return true;
    }

    async _runUndercoverDealerStep(prepared, runId = this._undercoverRunId) {
        try {
            const emptyCount = prepared.players.filter(player => player.empty || player.source === 'pending').length;
            const result = await this._callUndercoverDealerAi(emptyCount, prepared.players, runId);
            if (runId !== this._undercoverRunId) return null;
            if (result?.success === false) throw new Error(result.error || '开局发牌请求失败');
            const parsed = this._parseUndercoverDealerResult(result?.summary || result?.content || result?.text || '');
            const incomplete = parsed.players.length < emptyCount || !parsed.wordPair.civilian || !parsed.wordPair.undercover;
            const game = this.undercoverData.applyDealerResult(parsed.players, parsed.wordPair);
            this.undercoverView.renderGame(game);
            if (incomplete) {
                this.phoneShell?.showNotification?.('谁是卧底', 'AI 返回不完整，已自动补齐缺失内容', '⚠️');
            }
            await this.driveUndercoverTurns({ runId });
            return this.undercoverData.getState().game;
        } catch (error) {
            if (runId !== this._undercoverRunId) return null;
            console.warn('[Undercover] 开局发牌失败:', error);
            const message = this._formatError?.(error, '开局发牌失败') || error?.message || '开局发牌失败';
            const game = this.undercoverData.setGameError(message);
            this.undercoverView.syncGameRuntimeState?.(game);
            return null;
        }
    }

    submitUndercoverUserSpeech(content = '') {
        const message = this.undercoverData.addUserChatMessage(content);
        if (!message) return null;
        this._clearUndercoverUserTurnTimer();
        this._undercoverPendingUserContext = true;
        this.undercoverView.appendChatMessage?.(message);
        this.undercoverView.syncGameRuntimeState?.(this.undercoverData.getState().game);
        return message;
    }

    setUndercoverUserInputFocused(focused, options = {}) {
        if (!this.undercoverData.canUserSpeak()) return null;
        const hasDraft = !!options.hasDraft;
        this._clearUndercoverUserTurnTimer();
        const game = this.undercoverData.setUserInputFocused(!!focused || hasDraft);
        this.undercoverView.syncGameRuntimeState?.(game);
        if (!focused && !hasDraft && this.undercoverData.hasPendingUserSpeech()) {
            this._undercoverUserTurnTimer = setTimeout(() => {
                this._undercoverUserTurnTimer = null;
                const input = document.getElementById('games-undercover-chat-input');
                const isInputActive = document.activeElement === input;
                const hasCurrentDraft = !!String(input?.value || '').trim();
                if (isInputActive || hasCurrentDraft) {
                    const activeGame = this.undercoverData.setUserInputFocused(true);
                    this.undercoverView.syncGameRuntimeState?.(activeGame);
                    return;
                }
                this.finishUndercoverUserTurn();
            }, Math.max(0, Number(this._undercoverUserTurnDelayMs || UNDERCOVER_USER_TURN_DELAY_MS)));
        }
        return game;
    }

    finishUndercoverUserTurn() {
        this._clearUndercoverUserTurnTimer();
        const game = this.undercoverData.finishUserTurn();
        if (!game) return null;
        this._undercoverPendingUserContext = true;
        this.undercoverView.syncGameRuntimeState?.(game);
        Promise.resolve().then(() => this.driveUndercoverTurns({
            runId: this._undercoverRunId,
            includeUserContext: true
        }));
        return game;
    }

    _clearUndercoverUserTurnTimer() {
        if (this._undercoverUserTurnTimer) clearTimeout(this._undercoverUserTurnTimer);
        this._undercoverUserTurnTimer = null;
    }

    submitUndercoverUserVote(targetSeat) {
        const vote = this.undercoverData.submitUserVote(targetSeat);
        if (!vote) return null;
        this.undercoverView.syncGameRuntimeState?.(this.undercoverData.getState().game);
        Promise.resolve().then(() => this.driveUndercoverTurns({ runId: this._undercoverRunId }));
        return vote;
    }

    retryUndercoverFlow() {
        const game = this.undercoverData.getState().game;
        if (!game || game.status !== 'error') return false;
        if (game.phase === 'matching') {
            const prepared = this.undercoverData.markDealerThinking();
            this.undercoverView.syncGameRuntimeState?.(prepared);
            Promise.resolve().then(() => this._runUndercoverDealerStep(prepared, this._undercoverRunId));
            return true;
        }
        Promise.resolve().then(() => this.driveUndercoverTurns({ runId: this._undercoverRunId }));
        return true;
    }

    async driveUndercoverTurns(options = {}) {
        if (this._undercoverDriving) return;
        const runId = Number(options.runId ?? this._undercoverRunId);
        let includeUserContext = !!options.includeUserContext || this._undercoverPendingUserContext;
        this._undercoverDriving = true;
        try {
            let guard = 0;
            while (guard < UNDERCOVER_PLAYER_COUNT && runId === this._undercoverRunId) {
                const state = this.undercoverData.getState();
                if (!state.game || state.game.phase === 'ended') return;
                if (state.game.phase === 'voting') {
                    if (this.undercoverData.canUserVote()) {
                        this.undercoverView.syncGameRuntimeState?.(state.game);
                        return;
                    }
                    await this._runUndercoverVote(runId, { includeUserContext });
                    const nextGame = this.undercoverData.getState().game;
                    if (nextGame?.phase === 'playing' && runId === this._undercoverRunId) {
                        Promise.resolve().then(() => this.driveUndercoverTurns({ runId }));
                    }
                    return;
                }
                if (state.game.phase !== 'playing') return;
                guard += 1;
                const speaker = this.undercoverData.getCurrentSpeaker();
                if (!speaker) return;
                if (speaker.isUser) {
                    this.undercoverView.syncGameRuntimeState?.(state.game);
                    return;
                }

                try {
                    const result = await this._callUndercoverSpeechAi(speaker, {
                        includeUserContext,
                        runId,
                        onDispatch: () => {
                            const thinkingGame = this.undercoverData.markCurrentSpeakerThinking();
                            this.undercoverView.syncGameRuntimeState?.(thinkingGame);
                        }
                    });
                    if (runId !== this._undercoverRunId) return;
                    if (result?.success === false) throw new Error(result.error || 'AI 发言请求失败');
                    const speech = this._parseUndercoverSpeech(result?.summary || result?.content || result?.text || '');
                    if (!speech) throw new Error('AI 未返回有效的谁是卧底发言');
                    const message = this.undercoverData.addAiSpeech(speaker.seat, speech);
                    if (!message) throw new Error('当前发言回合已经变化');
                    includeUserContext = false;
                    this._undercoverPendingUserContext = false;
                    this.undercoverView.appendChatMessage?.(message);
                    this.undercoverView.syncGameRuntimeState?.(this.undercoverData.getState().game);
                } catch (error) {
                    if (runId !== this._undercoverRunId) return;
                    console.warn('[Undercover] AI 发言失败:', error);
                    const message = this._formatError?.(error, 'AI 发言失败') || error?.message || 'AI 发言失败';
                    const game = this.undercoverData.setGameError(message);
                    this.undercoverView.syncGameRuntimeState?.(game);
                    return;
                }
            }
        } finally {
            this._undercoverDriving = false;
            const pendingGame = this.undercoverData.getState().game;
            if (
                runId === this._undercoverRunId
                && pendingGame?.phase === 'voting'
                && pendingGame?.status === 'vote_ready'
            ) {
                Promise.resolve().then(() => this.driveUndercoverTurns({ runId }));
            }
        }
    }

    async _runUndercoverVote(runId = this._undercoverRunId, options = {}) {
        const state = this.undercoverData.getState().game;
        if (!state || state.phase !== 'voting') return null;
        try {
            const result = await this._callUndercoverVoteAi(state, runId, {
                ...options,
                onDispatch: () => {
                    const thinkingGame = this.undercoverData.markVoteThinking();
                    this.undercoverView.syncGameRuntimeState?.(thinkingGame);
                }
            });
            if (runId !== this._undercoverRunId) return null;
            if (result?.success === false) throw new Error(result.error || 'AI 投票请求失败');
            const votes = this._parseUndercoverVotes(result?.summary || result?.content || result?.text || '');
            const applied = this.undercoverData.applyVoteResult(votes);
            if (!applied) throw new Error('本轮投票结算失败');
            this._undercoverPendingUserContext = false;
            this.undercoverView.appendChatMessage?.(applied.message);
            this.undercoverView.syncGameRuntimeState?.(applied.game);
            if (applied.game.phase === 'ended') {
                const title = applied.game.winner === 'civilian' ? '平民阵营获胜' : '卧底获胜';
                this.phoneShell?.showNotification?.('谁是卧底', title, '🏆');
            }
            return applied;
        } catch (error) {
            if (runId !== this._undercoverRunId) return null;
            console.warn('[Undercover] AI 投票失败:', error);
            const message = this._formatError?.(error, 'AI 投票失败') || error?.message || 'AI 投票失败';
            const game = this.undercoverData.setGameError(message);
            this.undercoverView.syncGameRuntimeState?.(game);
            return null;
        }
    }

    stopUndercoverFlow() {
        this._undercoverRunId += 1;
        this._undercoverDriving = false;
        this._undercoverPendingUserContext = false;
        this._clearUndercoverUserTurnTimer();
        if (this._undercoverAbortController) {
            try {
                this._undercoverAbortController.abort();
            } catch (error) {
                console.warn('[Undercover] 中止请求失败:', error);
            }
            this._undercoverAbortController = null;
        }
    }

    async _callUndercoverDealerAi(emptyCount, players = [], runId = this._undercoverRunId) {
        const existingPlayers = (Array.isArray(players) ? players : [])
            .filter(player => !player.empty && player.source !== 'pending')
            .map(player => `${player.seat}号：${player.name}`)
            .join('\n') || '无';
        const recentWordPairs = this.undercoverData.getRecentWordPairs?.() || [];
        const recentWords = recentWordPairs.length
            ? [...recentWordPairs]
                .reverse()
                .map((pair, index) => `${index + 1}. ${pair.civilian} / ${pair.undercover}`)
                .join('\n')
            : '暂无历史词组';
        const messages = [
            {
                role: 'system',
                name: 'SYSTEM (谁是卧底午夜场发牌官)',
                isPhoneMessage: true,
                content: this._getUndercoverDealerPrompt(emptyCount)
            },
            {
                role: 'user',
                name: 'USER (谁是卧底开局任务)',
                isPhoneMessage: true,
                content: [
                    `空缺人数：${Math.max(0, Number(emptyCount || 0))}`,
                    '已经落座的真人玩家：',
                    existingPlayers,
                    '最近10局已经使用过的身份词（本局禁用）：',
                    recentWords,
                    '本局生成的普通玩家身份词和卧底玩家身份词，都不得复用上述列表中的任何一个词；请换一个新的细分领域。',
                    '请生成所有空缺位置需要的 AI 玩家资料，并给出本轮身份词。'
                ].join('\n')
            }
        ];
        return this._callUndercoverAi(messages, {
            runId,
            temperature: 0.96,
            max_tokens: 1100
        });
    }

    async _callUndercoverSpeechAi(player, options = {}) {
        const state = this.undercoverData.getState().game;
        if (!state) throw new Error('谁是卧底游戏状态不存在');
        const publicLog = this._formatUndercoverPublicLog(state.chatMessages, 36);
        const playerList = (state.players || [])
            .slice()
            .sort((a, b) => Number(a.seat) - Number(b.seat))
            .map(item => `${item.seat}号 ${item.name}（${item.alive === false ? '已出局' : '存活'}）`)
            .join('、');
        const shouldIncludeRoleContext = !!options.includeUserContext || player?.source === 'wechat';
        const userContext = shouldIncludeRoleContext
            ? await this.buildGamesAiContextMessages({
                includeWorldbook: true,
                includeRecentChat: true
            })
            : [];
        const messages = [
            {
                role: 'system',
                name: 'SYSTEM (谁是卧底发言规则)',
                isPhoneMessage: true,
                content: this.getUndercoverPrompt()
            },
            ...userContext,
            {
                role: 'system',
                name: 'SYSTEM (当前玩家私有信息)',
                isPhoneMessage: true,
                content: [
                    `当前轮次：第 ${Number(state.round || 1)} 轮。`,
                    `当前玩家：${player.seat}号 ${player.name}。`,
                    `当前玩家自己的词：${player.word}。`,
                    `当前玩家自己的性格与发言风格：${player.personality || '自然、简短地发言'}。`,
                    `本局公开座位：${playerList}。`,
                    '除当前玩家自己的词和性格外，你没有收到任何其他玩家的身份词、真实身份或私有性格。',
                    '本局公开发言：',
                    publicLog.length ? publicLog.join('\n') : '暂无，这是本局第一段发言。'
                ].join('\n')
            },
            {
                role: 'user',
                name: 'USER (当前发言任务)',
                isPhoneMessage: true,
                content: [
                    `请以 ${player.seat}号 ${player.name} 的身份完成当前这一段发言。`,
                    '发言必须拆成3到8个自然、口语化的短句，每个短句单独换行，不要把所有内容写成一个长段落。',
                    '只能返回以下标签，不要输出其他内容：',
                    '<谁是卧底发言>',
                    '发言内容',
                    '</谁是卧底发言>'
                ].join('\n')
            }
        ];
        return this._callUndercoverAi(messages, {
            runId: options.runId,
            temperature: 0.88,
            max_tokens: 420,
            onDispatch: options.onDispatch
        });
    }

    async _callUndercoverVoteAi(game, runId = this._undercoverRunId, options = {}) {
        const alivePlayers = (game?.players || []).filter(player => player.alive !== false);
        const aiVoters = alivePlayers.filter(player => !player.isUser);
        const publicLog = this._formatUndercoverPublicLog(game?.chatMessages, 48);
        const userVoteStatus = game?.userVote
            ? '用户已完成本轮投票，具体投票目标由插件保密并在 AI 返回后独立计入统计'
            : '用户本轮不参与投票';
        const userContext = await this.buildGamesAiContextMessages({
            includeWorldbook: true,
            includeRecentChat: true
        });
        const messages = [
            {
                role: 'system',
                name: 'SYSTEM (谁是卧底投票裁判)',
                isPhoneMessage: true,
                content: [
                    '你是六人谁是卧底游戏的投票裁判。现在一轮公开发言已经结束。',
                    '你需要在一次回复中分别扮演所有列出的 AI 托管玩家，根据唯一提供的普通玩家身份词和全部公开发言独立投票。',
                    '不同玩家可以得出不同判断。不得让任何玩家知道其他人的身份词或真实身份。',
                    '投票上下文只会提供普通玩家身份词；不得索取、猜测系统信息或要求提供卧底身份词。',
                    '用户票由插件在本地独立保存和统计。不要推测、复述或输出用户投给了谁。',
                    '只输出列出的 AI 投票者，不能遗漏，不能投给自己或已经出局的玩家。',
                    '必须只返回 <谁是卧底投票> 标签，不要 Markdown，不要解释。'
                ].join('\n')
            },
            ...userContext,
            {
                role: 'system',
                name: 'SYSTEM (本轮投票上下文)',
                isPhoneMessage: true,
                content: [
                    `当前轮次：第 ${Number(game?.round || 1)} 轮。`,
                    `存活座位：${alivePlayers.map(player => `${player.seat}号 ${player.name}`).join('、')}。`,
                    `用户投票状态：${userVoteStatus}。`,
                    `普通玩家身份词：${String(game?.wordPair?.civilian || '').trim() || '未知'}。`,
                    '全部公开发言：',
                    publicLog.join('\n') || '暂无'
                ].join('\n')
            },
            {
                role: 'user',
                name: 'USER (全员投票任务)',
                isPhoneMessage: true,
                content: [
                    `需要模拟投票的座位：${aiVoters.map(player => `${player.seat}号`).join('、') || '无'}。`,
                    '请让上面每个 AI 座位都投出且只投出一票，不要输出用户的票。',
                    '<谁是卧底投票>',
                    '票型：AI座位号->目标座位号，AI座位号->目标座位号',
                    '</谁是卧底投票>'
                ].join('\n')
            }
        ];
        return this._callUndercoverAi(messages, {
            runId,
            temperature: 0.76,
            max_tokens: 520,
            onDispatch: options.onDispatch
        });
    }

    _formatUndercoverPublicLog(messages = [], limit = 48) {
        return _gpFormatUndercoverPublicLog(messages, limit);
    }

    async _callUndercoverAi(messages, options = {}) {
        const apiManager = window.VirtualPhone?.apiManager;
        if (!apiManager?.callAI) throw new Error('API Manager 未初始化');
        await this._waitForPokerApiIdle();
        await this._waitForUndercoverApiCooldown(options.runId);
        if (Number(options.runId ?? this._undercoverRunId) !== this._undercoverRunId) {
            const error = new Error('谁是卧底请求已中止');
            error.name = 'AbortError';
            throw error;
        }
        if (typeof options.onDispatch === 'function') options.onDispatch();
        const controller = new AbortController();
        this._undercoverAbortController = controller;
        const requestRunId = Number(options.runId ?? this._undercoverRunId);
        let completedAt = 0;
        try {
            const result = await apiManager.callAI(messages, {
                appId: 'games',
                temperature: options.temperature,
                max_tokens: options.max_tokens,
                signal: controller.signal
            });
            completedAt = Number(result?.streamCompletedAt) || Date.now();
            if (result?.aborted) {
                const error = new Error('谁是卧底请求已中止');
                error.name = 'AbortError';
                throw error;
            }
            return result;
        } finally {
            if (requestRunId === this._undercoverRunId) {
                this._lastUndercoverApiCompletedAt = completedAt || Date.now();
            }
            if (this._undercoverAbortController === controller) {
                this._undercoverAbortController = null;
            }
        }
    }

    async _waitForUndercoverApiCooldown(runId = this._undercoverRunId) {
        const cooldown = Math.max(0, Number(this._undercoverApiCooldownMs || 0));
        const game = this.undercoverData?.getState?.()?.game;
        const latestMessageAt = (Array.isArray(game?.chatMessages) ? game.chatMessages : [])
            .reduce((latest, message) => Math.max(latest, Number(message?.createdAt || 0)), 0);
        // 与狼人杀一致，从“发言已经写入游戏状态”之后开始冷却。
        // API 完成时间只作为兜底，避免解析、落盘和 UI 更新占掉请求间隔。
        const latestAnchor = Math.max(
            Number(this._lastUndercoverApiCompletedAt || 0),
            Number.isFinite(latestMessageAt) ? latestMessageAt : 0
        );
        const elapsed = Date.now() - latestAnchor;
        const remaining = Math.max(0, cooldown - elapsed);
        if (remaining > 0) {
            await new Promise(resolve => setTimeout(resolve, remaining));
        }
        if (Number(runId ?? this._undercoverRunId) !== this._undercoverRunId) {
            const error = new Error('谁是卧底请求已中止');
            error.name = 'AbortError';
            throw error;
        }
    }

    _getUndercoverDealerPrompt(emptyCount = 0) {
        const count = Math.max(0, Number(emptyCount || 0));
        return this.getUndercoverDealerPromptTemplate()
            .replace(/\{\{emptyCount\}\}/g, String(count));
    }

    getDefaultUndercoverDealerPromptTemplate() {
        return [
            '你现在是《谁是卧底》游戏的发牌官（Game Master）。',
            '当前游戏共有6个座位，已有部分真人玩家落座。你需要完成以下两个任务：',
            '',
            '【任务一：生成AI玩家】',
            '请根据系统提供的空缺人数（{{emptyCount}}人），严格生成对应数量的虚拟AI玩家。',
            '1. 玩家昵称：要求极具个性，符合当代互联网年轻人的精神状态。可以是自嘲、抽象、擦边、暗黑、搞笑或海王风。每次生成必须保证极高的随机性和新鲜感。',
            '2. 性格：用一两句话设定该AI的发言风格与游戏策略。',
            '',
            '【任务二：生成午夜局身份词】',
            '请生成一对《谁是卧底》游戏的身份词。',
            '1. 词汇主题大类（每次调用请随机选择一个细分领域）：',
            '   - 两性边缘话题与暧昧互动（NSFW / 成人午夜场 / 两性亲密互动 / 经典姿势 / 暧昧道具）',
            '   - 互联网地狱笑话与抽象烂梗',
            '   - 奇葩小众癖好与人类迷惑行为',
            '   - 职场/成年人的深夜崩溃瞬间',
            '   - 酒桌野蛮文化与夜店社交',
            '   - 渣男/渣女/海王的经典操作',
            '2. 词汇要求：平民词和卧底词必须属于同一个极度细分的垂直领域。两者在概念和场景上必须高度相似且具有极强的迷惑性，但本质或细节上存在致命差异。（例如：传教士 vs 老汉推车；种草莓 vs 法式湿吻；打桩机 vs 缝纫机；制服诱惑 vs 角色扮演）。请尽量避免举例中的词汇。',
            '3. 创新约束：禁止使用常见的陈词滥调。每次生成的词汇必须发散思维，极具脑洞，适合玩家进行隐晦的描述、试探与伪装。',
            '4. 绝对不要给出任何解释、前言或废话。',
            '',
            '【输出格式要求】',
            '必须严格按照以下标签格式输出（注意闭合标签准确），千万不要输出Markdown语法或其他无关内容！',
            '',
            '<玩家生成>',
            '玩家昵称：昵称1',
            '性格：性格描述1',
            '---',
            '玩家昵称：昵称2',
            '性格：性格描述2',
            '</玩家生成>',
            '',
            '<游戏身份词>',
            '普通玩家身份词：词A',
            '卧底玩家身份词：词B',
            '</游戏身份词>'
        ].join('\n');
    }

    _parseUndercoverDealerResult(text = '') {
        return _gpParseUndercoverDealerResult(text);
    }

    _parseUndercoverSpeech(text = '') {
        return _gpParseUndercoverSpeech(text);
    }

    _parseUndercoverVotes(text = '') {
        return _gpParseUndercoverVotes(text);
    }

    move2048(direction) {
        const result = this.game2048Data.move(direction);
        if (result.moved) this.game2048View.render();
    }

    reset2048() {
        this.game2048Data.reset();
        this.game2048View.render();
    }

    openSudoku() {
        this.applyPhoneChromeTheme();
        this.currentView = 'sudoku';
        this.sudokuView.render();
    }

    newSudoku(difficulty) {
        this.sudokuData.newGame(difficulty);
        this.sudokuView.render();
    }

    selectSudokuCell(row, col) {
        this.sudokuData.select(row, col);
        this.sudokuView.render();
    }

    setSudokuNumber(value) {
        this.sudokuData.setNumber(value);
        this.sudokuView.render();
    }

    eraseSudoku() {
        this.sudokuData.erase();
        this.sudokuView.render();
    }

    undoSudoku() {
        this.sudokuData.undo();
        this.sudokuView.render();
    }

    toggleSudokuNoteMode() {
        this.sudokuData.toggleNoteMode();
        this.sudokuView.render();
    }

    autoNoteSudoku() {
        this.sudokuData.autoNotes();
        this.sudokuView.render();
    }

    hintSudoku() {
        this.sudokuData.hint();
        this.sudokuView.render();
    }

    openCatbox() {
        this.applyPhoneChromeTheme();
        this.currentView = 'catbox';
        this.catboxView.resetHudCollapsed?.();
        this.catboxView.render();
    }

    onChatChanged(storage = this.storage) {
        /* [R30 · 第 25 组] 七只被并子 App 各有 onChatChanged（重绑表按 key 直接调）；
         *   这里连实例一起丢，下次点页签重建。 */
        this._gamesprotocolApp = null;
        this._gachaApp = null;
        this._pokerevalApp = null;
        this._wwrulesApp = null;
        this._ucrulesApp = null;
        this._cheatApp = null;
        this._mofoApp = null;
        this.storage = storage || this.storage;
        this.catboxView?.destroy?.();
        this.catboxData = new CatboxData(this.storage);
        this.boardData = new BoardData(this.storage);
        this.boardView = new BoardView(this);
    }

    openBoard() {
        this.applyPhoneChromeTheme();
        this.currentView = 'board';
        this.boardView.render();
    }

    startBoardGame(type, options = {}) {
        this.boardData.newGame(type, options);
        this.currentView = 'board';
        this.applyPhoneChromeTheme();
        this.boardView.render();
    }

    openWerewolf() {
        this.applyPhoneChromeTheme();
        this.currentView = 'werewolf';
        this.werewolfData.updateUserInfo(this._getWerewolfUserInfo());
        this.werewolfView.openEntryPrompt();
        this.werewolfView.render();
        const state = this.werewolfData.getState();
        if (state?.phase === 'night' && !this.werewolfData.isUserNightTurn?.()) {
            Promise.resolve().then(() => this.driveWerewolfNight());
        }
    }

    startNewWerewolfGame(options = {}) {
        this.werewolfData.reset(this._getWerewolfUserInfo(), options);
        this.werewolfView.closeEntryPrompt();
        this.werewolfView.render();
        this.driveWerewolfNight();
    }

    getWechatContactsForWerewolf() {
        return this.getWechatContactsForPoker();
    }

    getDefaultWerewolfPrompt() {
        return [
            '你正在为小手机狼人杀扮演当前发言玩家。',
            '你只能根据系统公告、场上公开状态和已经出现的发言来判断。',
            '你会收到自己的真实身份，但绝不能在发言中直接暴露身份，除非当前策略确实需要跳身份。',
            '你不能读取或泄露其他玩家的真实身份，也不要说“系统告诉我”。',
            '首日白天如果系统公告没有给出夜晚结果，不能凭空说查杀、金水、银水、验人结果、守护结果或刀口信息。',
            '第一轮发言以自我介绍、表水、轻度试探和听后置位发言为主，不要直接推进到完整推理结论。',
            '发言要像真实玩家：可以怀疑、拉票、反驳、试探、隐藏、伪装或分析票型，但必须围绕场上公开信息。',
            '禁止描写心理活动、动作、表情或旁白，不要使用括号补充任何非发言内容。',
            '每次只输出当前玩家 1 段发言，建议 40-120 字。',
            '必须只返回 <狼人杀发言> 标签包裹内容，不要 Markdown，不要解释。'
        ].join('\n');
    }

    getWerewolfPrompt() {
        const saved = String(this.storage?.get?.('games_werewolf_ai_prompt') || '').trim();
        return saved || this.getDefaultWerewolfPrompt();
    }

    setWerewolfPrompt(value) {
        const text = String(value || '').trim();
        this.storage?.set?.('games_werewolf_ai_prompt', text, true);
        return text;
    }

    resetWerewolfPrompt() {
        this.storage?.set?.('games_werewolf_ai_prompt', '', true);
        return this.getDefaultWerewolfPrompt();
    }

    _getUndercoverPromptManager() {
        if (typeof window === 'undefined') return null;
        const promptManager = window.VirtualPhone?.promptManager;
        promptManager?.ensureLoaded?.();
        return promptManager || null;
    }

    getUndercoverDealerPromptTemplate() {
        const promptManager = this._getUndercoverPromptManager();
        return String(
            promptManager?.getPromptForFeature?.('games', 'undercoverDealer')
            || this.getDefaultUndercoverDealerPromptTemplate()
        );
    }

    getDefaultUndercoverPrompt() {
        const promptManager = this._getUndercoverPromptManager();
        const managedDefault = promptManager?.getBuiltInPromptPresets?.('games', 'undercoverSpeech')?.[0]?.content;
        if (managedDefault) return String(managedDefault);
        return [
            '你正在参与一场六人谁是卧底游戏。你的初始状态不知道自己是平民还是卧底。',
            '请严格遵守以下游戏规则和发言逻辑：',
            '',
            '1. 【信息限制】你只能根据系统提供给你的词语、当前轮次、其他玩家的公开发言和投票记录进行判断。绝对不能在发言中直接说出或包含你的词语本身，也不能泄露任何系统提示信息。',
            '2. 【身份推理与发言策略】',
            '   - 根据上下文发言内容，请在暗中将他们的描述与你手中的词语进行对比。',
            '   - 若他人的描述与你的词语相符，说明你大概率是平民。你的发言需继续描述自己的词，可以适度试探、抓漏洞或自证。',
            '   - 若你发现多人的描述与你的词语存在明显偏差或冲突，说明你极有可能是卧底！此时你必须立刻停止描述自己的词，改为根据其他人的发言推测出“平民词”，并紧接着他们的逻辑进行伪装描述，以防被票出。',
            '3. 【发言风格】必须符合玩家角色性格，语气简短、自然、口语化。禁止出现任何心理活动、动作描写或旁白。',
            '4. 【篇幅限制】每次只生成当前你的一段发言，内容控制在3到8个短句之内。',
            '5. 【格式要求】必须且只能返回 `<谁是卧底发言>` 标签包裹的发言内容，不要使用任何 Markdown 语法，不要输出任何解释、推理过程或多余的废话。',
            '',
            '<谁是卧底发言>',
            '',
            '</谁是卧底发言>'
        ].join('\n');
    }

    getUndercoverPrompt() {
        const promptManager = this._getUndercoverPromptManager();
        if (promptManager) {
            this._migrateLegacyUndercoverPrompt(promptManager);
            return String(
                promptManager.getPromptForFeature?.('games', 'undercoverSpeech')
                || this.getDefaultUndercoverPrompt()
            );
        }
        const saved = String(this.storage?.get?.('games_undercover_ai_prompt') || '').trim();
        return saved || this.getDefaultUndercoverPrompt();
    }

    _migrateLegacyUndercoverPrompt(promptManager = this._getUndercoverPromptManager()) {
        if (!promptManager || this.storage?.get?.('games_undercover_prompt_presets_migrated')) return;
        const legacy = String(this.storage?.get?.('games_undercover_ai_prompt') || '').trim();
        if (legacy) {
            const existing = promptManager.getPromptUserPresets?.('games', 'undercoverSpeech')
                ?.find?.(preset => String(preset?.content || '') === legacy);
            if (existing) promptManager.applyPromptPreset?.('games', 'undercoverSpeech', existing.id);
            else promptManager.createPromptUserPreset?.('games', 'undercoverSpeech', '旧版自定义提示词', legacy);
        }
        this.storage?.set?.('games_undercover_prompt_presets_migrated', '1', true);
    }

    setUndercoverPrompt(value) {
        const text = String(value || '').trim();
        const promptManager = this._getUndercoverPromptManager();
        if (promptManager) {
            this._migrateLegacyUndercoverPrompt(promptManager);
            const activeId = promptManager.getActivePromptPresetId?.('games', 'undercoverSpeech') || '';
            if (activeId && !String(activeId).startsWith('builtin:')) {
                promptManager.updateActivePromptUserPreset?.('games', 'undercoverSpeech', text);
            } else {
                promptManager.createPromptUserPreset?.('games', 'undercoverSpeech', '自定义提示词', text);
            }
            return text;
        }
        this.storage?.set?.('games_undercover_ai_prompt', text, true);
        return text;
    }

    resetUndercoverPrompt() {
        const promptManager = this._getUndercoverPromptManager();
        if (promptManager) {
            return promptManager.resetPromptToDefault?.('games', 'undercoverSpeech') || this.getDefaultUndercoverPrompt();
        }
        this.storage?.set?.('games_undercover_ai_prompt', '', true);
        return this.getDefaultUndercoverPrompt();
    }

    getUndercoverShareText() {
        const game = this.undercoverData?.getState?.()?.game || {};
        if (game.phase !== 'ended') return '';

        const players = Array.isArray(game.players) ? game.players.filter(Boolean) : [];
        const playerBySeat = new Map(players.map(player => [Number(player.seat), player]));
        const user = players.find(player => player.isUser);
        const winnerFaction = game.winner === 'civilian' ? '平民阵营' : (game.winner === 'undercover' ? '卧底' : '未结算');
        const userFaction = user?.role === 'undercover' ? 'undercover' : 'civilian';
        const userResult = game.winner && user ? (game.winner === userFaction ? '你获胜' : '你落败') : '';
        const undercover = playerBySeat.get(Number(game.undercoverSeat))
            || players.find(player => player.role === 'undercover');
        const sourceMap = { user: '本人', wechat: '微信好友', friend: '微信好友', ai: 'AI玩家' };
        const playerLines = players
            .slice()
            .sort((a, b) => Number(a.seat) - Number(b.seat))
            .map(player => {
                const role = player.role === 'undercover' ? '卧底' : '平民';
                const state = player.alive === false ? '已出局' : '存活';
                const source = sourceMap[player.source] || (player.isUser ? '本人' : '真人玩家');
                return `${Number(player.seat)}号 ${player.name || '玩家'} / ${role} / ${state} / ${source}`;
            });
        const voteLines = (Array.isArray(game.voteHistory) ? game.voteHistory : []).map(record => {
            const votes = (record.votes || []).map(vote => {
                const voter = playerBySeat.get(Number(vote.voterSeat));
                const target = playerBySeat.get(Number(vote.targetSeat));
                return `${Number(vote.voterSeat)}号${voter?.name ? ` ${voter.name}` : ''} → ${Number(vote.targetSeat)}号${target?.name ? ` ${target.name}` : ''}`;
            }).join('，');
            const eliminated = playerBySeat.get(Number(record.eliminatedSeat));
            const result = eliminated
                ? `${Number(eliminated.seat)}号 ${eliminated.name || '玩家'} 出局`
                : `平票${(record.tiedSeats || []).length ? `（${record.tiedSeats.map(seat => `${Number(seat)}号`).join('、')}）` : ''}，无人出局`;
            return `第${Number(record.round || 1)}轮：${votes || '暂无投票'}；${result}`;
        });
        const speechLines = this._formatUndercoverPublicLog(game.chatMessages, 120);
        const storyTime = this._getUndercoverStoryShareTimeParts();
        return [
            '[谁是卧底战绩]',
            storyTime.sharedAt ? `分享时间：${storyTime.sharedAt}` : '',
            `结果：${winnerFaction}获胜${userResult ? `（${userResult}）` : ''}`,
            `平民词：${game.wordPair?.civilian || '未知'}`,
            `卧底词：${game.wordPair?.undercover || '未知'}`,
            `卧底：${undercover ? `${Number(undercover.seat)}号 ${undercover.name || '玩家'}` : '未知'}`,
            '',
            '本局玩家：',
            playerLines.length ? playerLines.map(line => `- ${line}`).join('\n') : '- 暂无',
            '',
            '投票记录：',
            voteLines.length ? voteLines.map(line => `- ${line}`).join('\n') : '- 暂无',
            '',
            '公开发言：',
            speechLines.length ? speechLines.join('\n') : '暂无公开发言'
        ].filter(line => line !== '').join('\n');
    }

    buildUndercoverShareCardData(shareText = '') {
        const content = String(shareText || this.getUndercoverShareText() || '').trim();
        const game = this.undercoverData?.getState?.()?.game || {};
        const user = (game.players || []).find(player => player.isUser);
        const userFaction = user?.role === 'undercover' ? 'undercover' : 'civilian';
        const userResult = game.winner && user ? (game.winner === userFaction ? '你获胜' : '你落败') : '';
        const winnerText = game.winner === 'civilian' ? '平民阵营获胜' : (game.winner === 'undercover' ? '卧底获胜' : '本局结束');
        const words = [game.wordPair?.civilian, game.wordPair?.undercover].filter(Boolean).join(' vs ');
        return {
            title: '谁是卧底本局战绩',
            desc: [winnerText, userResult, words].filter(Boolean).join(' · ') || '点击查看完整本局战绩',
            content,
            result: [winnerText, userResult].filter(Boolean).join(' · '),
            sharedAt: this._getUndercoverStoryShareTimeParts().sharedAt
        };
    }

    _getUndercoverStoryShareTimeParts() {
        try {
            const timeManager = window.VirtualPhone?.timeManager;
            const storyTime = timeManager?.getCurrentStoryTime?.();
            const date = String(storyTime?.date || '').trim();
            const time = String(storyTime?.time || '').trim().replace('：', ':');
            if (date && /^\d{1,2}:\d{2}$/.test(time)) {
                /* [v3.12.0] 取数走唯一实现：旧写法把 `''` / `[]` 读成 0 ⇒「上游没给时间戳」
                 *  被当成「时间戳是 0」，于是**跳过**了下面那条回落解析（真源明明可用）。 */
                const tsRaw = numOrNull(storyTime?.timestamp);
                const timestamp = tsRaw !== null
                    ? tsRaw
                    : (typeof timeManager?.parseTimeToTimestamp === 'function' ? timeManager.parseTimeToTimestamp(storyTime) : 0);
                return {
                    date,
                    time,
                    weekday: storyTime?.weekday || '',
                    timestamp: numOrNull(timestamp) !== null ? numOrNull(timestamp) : 0,
                    sharedAt: [date, storyTime?.weekday, time].filter(Boolean).join(' ')
                };
            }
        } catch (error) {
            console.warn('[Games] 读取谁是卧底分享时间失败:', error);
        }
        return { date: '', time: '', weekday: '', timestamp: 0, sharedAt: '' };
    }

    async shareUndercoverToWechat(targetName, options = {}) {
        const recipientName = String(targetName || '').trim();
        if (!recipientName) throw new Error('未选择微信好友或群聊');
        const wechatData = this.getWechatData();
        if (!wechatData) throw new Error('微信数据库加载失败');

        const game = this.undercoverData?.getState?.()?.game;
        if (!game || game.phase !== 'ended') throw new Error('本局尚未结束，暂时无法分享');
        const shareText = String(options.shareText || this.getUndercoverShareText() || '').trim();
        if (!shareText) throw new Error('暂无可分享的谁是卧底战绩');

        let chat = (wechatData.getChatList?.() || []).find(item => String(item?.name || '').trim() === recipientName);
        if (!chat) {
            const contact = (wechatData.getContacts?.() || []).find(item => String(item?.name || '').trim() === recipientName);
            if (contact) {
                chat = wechatData.createChat({
                    id: `chat_${contact.id || Date.now()}`,
                    contactId: contact.id,
                    name: contact.name,
                    type: 'single',
                    avatar: contact.avatar || ''
                });
            }
        }
        if (!chat) throw new Error('未找到对应的微信好友或群聊');

        const userInfo = wechatData.getUserInfo?.() || {};
        const storyTime = this._getUndercoverStoryShareTimeParts();
        const undercoverData = this.buildUndercoverShareCardData(shareText);
        const shareTime = this._getWechatShareTimeFields(storyTime);
        wechatData.addMessage(chat.id, {
            from: 'me',
            content: '[谁是卧底战绩分享]',
            type: 'undercover_card',
            undercoverData,
            avatar: userInfo.avatar || '',
            ...shareTime
        });

        chat.unread = (chat.unread || 0) + 1;
        chat.lastMessage = '[谁是卧底战绩分享]';
        chat.time = shareTime.time || chat.time;
        if (shareTime.timestamp) chat.timestamp = shareTime.timestamp;
        wechatData.saveData?.();
        this._syncWechatHomeBadge(wechatData);
        return { success: true, chatId: chat.id, chatName: chat.name };
    }

    getWerewolfShareText() {
        const state = this.werewolfData?.getState?.() || {};
        const gameOver = !!state.gameOver || state.phase === 'ended';
        const roleMode = state.roleRevealMode === 'hidden' ? '暗牌局' : '明牌局';
        const winnerText = state.winner === 'werewolves'
            ? '狼人阵营胜利'
            : (state.winner === 'villagers' ? '好人阵营胜利' : '未结算');
        const phaseMap = { setup: '准备', night: '夜晚', day: '白天', vote: '投票', last_words: '遗言', ended: '结束' };
        const visibilityText = item => item?.visibility === 'public' ? '公开' : '后台';
        const displayRecordText = (item = {}) => {
            if (gameOver) return String(item.text || '').trim();
            if (item.visibility === 'public') return String(item.text || '').trim();
            return String(item.redactedText || '').trim();
        };
        const players = (state.players || [])
            .filter(player => player && !player.empty)
            .map(player => {
                const roleText = gameOver || state.roleRevealMode !== 'hidden'
                    ? ` / ${player.role || '未知'}`
                    : '';
                const aliveText = player.alive === false ? '死亡' : '存活';
                return `${player.seat}号 ${player.name || '玩家'}${roleText} / ${aliveText}`;
            });
        const records = (Array.isArray(state.replayLog) ? state.replayLog : [])
            .map(item => ({
                meta: `第${Number(item.day || 1)}天 · ${phaseMap[item.phase] || item.phase || '记录'} · ${visibilityText(item)}`,
                text: displayRecordText(item)
            }))
            .filter(item => item.text);
        const storyTime = this._getWerewolfStoryShareTimeParts();
        return [
            '[狼人杀复盘]',
            storyTime.sharedAt ? `分享时间：${storyTime.sharedAt}` : '',
            `局型：${roleMode}`,
            `结果：${winnerText}`,
            '',
            '玩家：',
            players.length ? players.map(line => `- ${line}`).join('\n') : '- 暂无',
            '',
            '复盘记录：',
            records.length ? records.map(item => `【${item.meta}】\n${item.text}`).join('\n\n') : '暂无复盘记录'
        ].filter(line => line !== '').join('\n');
    }

    buildWerewolfShareCardData(shareText = '') {
        const content = String(shareText || this.getWerewolfShareText() || '').trim();
        const state = this.werewolfData?.getState?.() || {};
        const lines = content
            .split(/\r?\n/)
            .map(line => line.trim())
            .filter(Boolean);
        const summaryLines = lines
            .filter(line => !/^\[[^\]]+\]$/.test(line))
            .slice(0, 3);
        return {
            title: '狼人杀复盘记录',
            desc: summaryLines.join(' / ') || '点击查看完整复盘内容',
            content,
            result: state.winner === 'werewolves' ? '狼人阵营胜利' : (state.winner === 'villagers' ? '好人阵营胜利' : ''),
            sharedAt: this._getWerewolfStoryShareTimeParts().sharedAt
        };
    }

    _getWerewolfStoryShareTimeParts() {
        try {
            const timeManager = window.VirtualPhone?.timeManager;
            const storyTime = timeManager?.getCurrentStoryTime?.();
            const date = String(storyTime?.date || '').trim();
            const time = String(storyTime?.time || '').trim().replace('：', ':');
            if (date && /^\d{1,2}:\d{2}$/.test(time)) {
                /* [v3.12.0] 取数走唯一实现：旧写法把 `''` / `[]` 读成 0 ⇒「上游没给时间戳」
                 *  被当成「时间戳是 0」，于是**跳过**了下面那条回落解析（真源明明可用）。 */
                const tsRaw = numOrNull(storyTime?.timestamp);
                const timestamp = tsRaw !== null
                    ? tsRaw
                    : (typeof timeManager?.parseTimeToTimestamp === 'function' ? timeManager.parseTimeToTimestamp(storyTime) : 0);
                return {
                    date,
                    time,
                    weekday: storyTime?.weekday || '',
                    timestamp: numOrNull(timestamp) !== null ? numOrNull(timestamp) : 0,
                    sharedAt: [date, storyTime?.weekday, time].filter(Boolean).join(' ')
                };
            }
        } catch (error) {
            console.warn('[Games] 读取狼人杀分享时间失败:', error);
        }
        return { date: '', time: '', weekday: '', timestamp: 0, sharedAt: '' };
    }

    async shareWerewolfToWechat(targetName, options = {}) {
        const friendName = String(targetName || '').trim();
        if (!friendName) throw new Error('未选择微信好友');
        const wechatData = this.getWechatData();
        if (!wechatData) throw new Error('微信数据库加载失败');

        const shareText = String(options.shareText || this.getWerewolfShareText() || '').trim();
        if (!shareText) throw new Error('暂无可分享的狼人杀复盘');

        let chat = (wechatData.getChatList?.() || []).find(item => String(item?.name || '').trim() === friendName);
        if (!chat) {
            const contact = (wechatData.getContacts?.() || []).find(item => String(item?.name || '').trim() === friendName);
            if (contact) {
                chat = wechatData.createChat({
                    id: `chat_${contact.id || Date.now()}`,
                    contactId: contact.id,
                    name: contact.name,
                    type: 'single',
                    avatar: contact.avatar || ''
                });
            }
        }
        if (!chat) {
            chat = wechatData.createChat({
                name: friendName,
                type: 'single',
                avatar: '👤'
            });
        }

        const userInfo = wechatData.getUserInfo?.() || {};
        const storyTime = this._getWerewolfStoryShareTimeParts();
        const werewolfData = this.buildWerewolfShareCardData(shareText);
        const shareTime = this._getWechatShareTimeFields(storyTime);
        wechatData.addMessage(chat.id, {
            from: 'me',
            content: '[狼人杀复盘分享]',
            type: 'werewolf_card',
            werewolfData,
            avatar: userInfo.avatar || '',
            ...shareTime
        });

        if (chat) {
            chat.unread = (chat.unread || 0) + 1;
            chat.lastMessage = '[狼人杀复盘分享]';
            chat.time = shareTime.time || chat.time;
            if (shareTime.timestamp) {
                chat.timestamp = shareTime.timestamp;
            }
        }
        wechatData.saveData?.();
        this._syncWechatHomeBadge(wechatData);
        return { success: true, chatId: chat.id, chatName: chat.name };
    }

    async startWerewolfMatch(invitedContacts = []) {
        this.werewolfData.randomizeSetupUserSeat();
        const emptySeats = this.werewolfData.getEmptySeats();
        if (!emptySeats.length) {
            this.phoneShell?.showNotification?.('狼人杀', '已经没有空位需要匹配', '🐺');
            return;
        }
        this.werewolfData.setMatching(true);
        this.werewolfView.render();
        try {
            const invited = this._buildWerewolfInvitedPlayers(invitedContacts, emptySeats);
            const remainingSeats = emptySeats.filter(seat => !invited.some(player => Number(player.seat) === Number(seat)));
            let generated = [];
            if (remainingSeats.length) {
                const result = await this._callWerewolfMatchAi(remainingSeats);
                generated = this._parseWerewolfMatch(result?.summary || result?.content || result?.text || '')
                    .filter(player => remainingSeats.includes(Number(player.seat)))
                    .map(player => ({ ...player, source: 'ai' }));
                if (generated.length !== remainingSeats.length) {
                    generated = this._buildWerewolfFallbackPlayers(remainingSeats, generated);
                }
            }
            this.werewolfData.applyMatchedPlayers([...invited, ...generated]);
            this.werewolfView.render();
            await this.driveWerewolfNight();
        } catch (error) {
            console.warn('[Werewolf] 匹配失败:', error);
            const message = this._formatError?.(error, '匹配失败') || error?.message || '匹配失败';
            this.werewolfData.applyMatchError(message);
            this.werewolfView.render();
            this.phoneShell?.showNotification?.('狼人杀匹配失败', message, '❌');
        }
    }

    async _callWerewolfMatchAi(emptySeats = []) {
        const apiManager = window.VirtualPhone?.apiManager;
        if (!apiManager?.callAI) throw new Error('API Manager 未初始化');
        await this._waitWerewolfApiCooldown();
        const seatsText = emptySeats.map(seat => `${seat}号`).join('、');
        const userSeat = this.werewolfData.getState().players?.find(player => player.isUser)?.seat || 8;
        const messages = [
            {
                role: 'system',
                name: 'SYSTEM (狼人杀匹配)',
                isPhoneMessage: true,
                content: [
                    '你是狼人杀游戏的匹配系统，只负责生成临时游戏好友资料。',
                    `当前是 8 人局狼人杀，${userSeat}号是用户本人，其余空位需要生成游戏好友。`,
                    '只生成姓名、性别、性格及语言风格，不要分配狼人杀身份，不要写游戏过程。',
                    '姓名应像真实中文昵称或姓名，避免重复，性格和语言风格要适合狼人杀发言。',
                    '必须只返回 <狼人杀匹配环节> 标签包裹的内容，不要 Markdown，不要解释。'
                ].join('\n')
            },
            {
                role: 'user',
                isPhoneMessage: true,
                content: [
                    `目前空置位置：${seatsText}。`,
                    '请为这些位置生成游戏好友。',
                    '严格使用以下格式：',
                    '<狼人杀匹配环节>',
                    '【3号】',
                    '姓名：',
                    '性别：',
                    '性格及语言风格：',
                    '---',
                    '【4号】',
                    '姓名：',
                    '性别：',
                    '性格及语言风格：',
                    '</狼人杀匹配环节>'
                ].join('\n')
            }
        ];
        this._lastWerewolfApiRequestAt = Date.now();
        return apiManager.callAI(messages, {
            appId: 'games',
            temperature: 0.9
        });
    }

    async _waitWerewolfApiCooldown() {
        const state = this.werewolfData?.getState?.() || {};
        const latestSpeechAt = Number(state.lastSpeechAt || 0);
        const latestAnchor = Math.max(
            Number(this._lastWerewolfApiRequestAt || 0),
            Number.isFinite(latestSpeechAt) ? latestSpeechAt : 0
        );
        const waitMs = latestAnchor
            ? Math.max(0, WEREWOLF_API_COOLDOWN_MS - (Date.now() - latestAnchor))
            : 0;
        if (waitMs > 0) {
            await new Promise(resolve => setTimeout(resolve, waitMs));
        }
    }

    async driveWerewolfDaySpeeches() {
        if (this._werewolfDriving) return;
        this._werewolfDriving = true;
        try {
            let guard = 0;
            while (guard < 16) {
                guard += 1;
                const state = this.werewolfData.getState();
                if (!state || state.gameOver || state.phase !== 'day') break;
                const speaker = this.werewolfData.getCurrentSpeaker();
                if (!speaker) break;
                if (speaker.alive === false) {
                    this.werewolfData.skipDeadSpeaker();
                    this.werewolfView.render();
                    continue;
                }
                if (speaker.isUser) {
                    this.werewolfData.setActiveSpeaker(speaker.seat, false);
                    this.werewolfData.addSystemNotice(`请 ${speaker.seat}号 ${speaker.name || '你'} 发言。`);
                    this.werewolfView.render();
                    break;
                }
                const ok = await this._runWerewolfAiSpeechTurn(speaker);
                if (ok === false) break;
            }
        } finally {
            this._werewolfDriving = false;
            this.werewolfView.render();
        }
    }

    async driveWerewolfNight() {
        if (this._werewolfNightDriving) return;
        this._werewolfNightDriving = true;
        try {
            let guard = 0;
            while (guard < 8) {
                guard += 1;
                const state = this.werewolfData.getState();
                if (!state || state.gameOver || state.phase !== 'night') return;
                if (!state.nightStep) {
                    this.werewolfData.startDayFromNight();
                    this.werewolfView.render();
                    await this.driveWerewolfDaySpeeches();
                    return;
                }
                if (this.werewolfData.isUserNightTurn()) {
                    this.werewolfView.render();
                    return;
                }
                const ok = await this._runWerewolfAiNightAction();
                if (ok === false) {
                    this.werewolfView.render();
                    return;
                }
                this.werewolfView.render();
                await new Promise(resolve => setTimeout(resolve, 450));
            }
        } finally {
            this._werewolfNightDriving = false;
        }
    }

    submitWerewolfNightAction(payload = {}) {
        const state = this.werewolfData.getState();
        if (!state || state.gameOver) return;
        const user = state?.players?.find?.(player => player.isUser);
        const isWitchTurn = state?.phase === 'night' && state?.nightStep === 'witch' && user?.role === '女巫';
        const isSeerTurn = state?.phase === 'night' && state?.nightStep === 'seer' && user?.role === '预言家';
        const usePotion = String(payload.usePotion || '').trim();
        const targetSeat = Number(payload.targetSeat || 0);
        let seerResultText = '';
        if (isWitchTurn && usePotion === 'poison' && targetSeat && targetSeat === Number(user.seat || 0)) {
            this.phoneShell?.showNotification?.('狼人杀', '女巫不能对自己使用毒药，已按跳过处理。', '🌙');
            payload = { ...payload, targetSeat: 0, usePotion: '' };
        } else if (isWitchTurn && !usePotion) {
            this.phoneShell?.showNotification?.('狼人杀', '你选择不使用药剂，夜晚继续。', '🌙');
        }
        if (isSeerTurn) {
            const target = (state.players || []).find(player => Number(player.seat) === targetSeat && !player.empty && player.alive !== false);
            if (!target || Number(target.seat) === Number(user.seat || 0)) {
                this.phoneShell?.showNotification?.('狼人杀', '请选择一名可查验的玩家', '⚠️');
                return;
            }
            const resultRole = target.role === '狼人' ? '狼人' : '好人';
            payload = { ...payload, result: { seat: targetSeat, role: resultRole } };
            seerResultText = `查验结果：${targetSeat}号 ${target.name || '玩家'} 是${resultRole}。`;
        }
        if (state.nightStep === 'werewolf' && user?.role === '狼人') {
            payload = {
                ...payload,
                discussion: (Array.isArray(state.wolfChat) ? state.wolfChat : [])
                    .map(item => `${item.seat || '狼队'}号：${item.text}`)
                    .join(' / ')
            };
        }
        this.werewolfData.applyUserNightAction(payload);
        if (seerResultText) {
            this.werewolfData.addSystemNotice(`${seerResultText} 夜晚继续。`);
            this.phoneShell?.showNotification?.('预言家查验', seerResultText, '🔮');
        }
        this.werewolfView.render();
        Promise.resolve().then(() => this.driveWerewolfNight());
    }

    submitWerewolfWolfChat(text = '') {
        const state = this.werewolfData.getState();
        const user = state?.players?.find?.(player => player.isUser);
        const content = String(text || '').trim();
        if (!content || state?.phase !== 'night' || state?.nightStep !== 'werewolf' || user?.role !== '狼人') return;
        this.werewolfData.addWolfChatMessage(user.seat, content);
        this.werewolfView.render();
    }

    async requestWerewolfWolfMateAdvice() {
        const state = this.werewolfData.getState();
        const user = state?.players?.find?.(player => player.isUser);
        if (!state || state.phase !== 'night' || state.nightStep !== 'werewolf' || user?.role !== '狼人' || state.wolfChatLoading) return;
        const mates = (state.players || []).filter(player => player.role === '狼人' && !player.isUser && player.alive !== false);
        if (!mates.length) {
            this.phoneShell?.showNotification?.('狼人杀', '没有存活的 AI 狼人队友可以商量', '🐺');
            return;
        }
        this.werewolfData.setWolfChatLoading(true);
        this.werewolfView.render();
        try {
            const result = await this._callWerewolfWolfMateAdviceAi(mates);
            if (result?.success === false) throw new Error(result.error || 'AI 请求失败');
            const advice = this._parseWerewolfWolfAdvice(result?.summary || result?.content || result?.text || '');
            this.werewolfData.addWolfChatMessage(mates[0].seat, advice || '我建议先刀最像神职的人，别暴露狼队视角。');
        } catch (error) {
            console.warn('[Werewolf] 狼队友建议失败:', error);
            this.phoneShell?.showNotification?.('狼人杀狼队友失败', error?.message || '请求失败', '❌');
        } finally {
            this.werewolfData.setWolfChatLoading(false);
            this.werewolfView.render();
        }
    }

    async resolveWerewolfVote() {
        const state = this.werewolfData.getState();
        if (!state || state.gameOver || state.phase !== 'vote' || state.voting) return;
        if (!this.werewolfData.canUserVote?.()) {
            this.werewolfData.setVoting?.(true);
            try {
                const result = await this._callWerewolfVoteAi(null);
                if (result?.success === false) throw new Error(result.error || 'AI 请求失败');
                const decision = this._parseWerewolfVoteDecision(result?.summary || result?.content || result?.text || '');
                const normalized = this._normalizeWerewolfVoteDecision(decision, null);
                this.werewolfData.applyVoteResult(normalized.targetSeat, normalized.votes, { reason: normalized.reason });
                this.werewolfView.render();
                await this.driveWerewolfLastWords();
            } catch (error) {
                console.warn('[Werewolf] 投票 AI 失败:', error);
                const fallbackSeat = this._fallbackWerewolfVoteTarget();
                this.werewolfData.applyVoteResult(fallbackSeat, [], { reason: '投票请求失败，系统按兜底规则放逐。' });
                this.werewolfView.render();
                await this.driveWerewolfLastWords();
            }
            return;
        }
        const user = state?.players?.find?.(player => player.isUser);
        return this.submitWerewolfUserVote(0);
    }

    async submitWerewolfUserVote(targetSeat) {
        const state = this.werewolfData.getState();
        if (!state || state.gameOver || state.phase !== 'vote') return;
        if (!this.werewolfData.canUserVote?.()) {
            this.phoneShell?.showNotification?.('狼人杀', '你当前不能投票', '⚠️');
            return;
        }
        const user = state.players.find(player => player.isUser);
        const target = Number(targetSeat || 0)
            ? this.werewolfData.getVoteTargets?.().find(player => Number(player.seat) === Number(targetSeat))
            : null;
        if (Number(targetSeat || 0) && !target) {
            this.phoneShell?.showNotification?.('狼人杀', '请选择一名可投票玩家', '⚠️');
            return;
        }
        const userVote = { voterSeat: Number(user.seat), targetSeat: Number(target?.seat || 0) };
        this.werewolfData.addSystemNotice(`${userVote.voterSeat}号已${userVote.targetSeat ? '投票' : '弃票'}，等待其他玩家投票。`);
        this.werewolfData.setVoting?.(true);
        try {
            const result = await this._callWerewolfVoteAi(userVote);
            if (result?.success === false) throw new Error(result.error || 'AI 请求失败');
            const decision = this._parseWerewolfVoteDecision(result?.summary || result?.content || result?.text || '');
            const normalized = this._normalizeWerewolfVoteDecision(decision, userVote);
            this.werewolfData.applyVoteResult(normalized.targetSeat, normalized.votes, { reason: normalized.reason });
            this.werewolfView.render();
            await this.driveWerewolfLastWords();
        } catch (error) {
            console.warn('[Werewolf] 投票 AI 失败:', error);
            const fallbackSeat = Number(userVote.targetSeat || 0);
            this.werewolfData.applyVoteResult(fallbackSeat, [userVote], { reason: '投票请求失败，系统按已记录投票处理。' });
            this.werewolfData.setVoting?.(false);
            this.werewolfView.render();
            await this.driveWerewolfLastWords();
        }
    }

    async driveWerewolfLastWords() {
        if (this._werewolfLastWordsDriving) return;
        const state = this.werewolfData.getState();
        if (!state || state.gameOver || state.phase !== 'last_words') return;
        this._werewolfLastWordsDriving = true;
        const player = this.werewolfData.getEliminatedPlayer();
        try {
            if (!player) {
                this.werewolfData.startNextNight();
                this.werewolfView.render();
                await this.driveWerewolfNight();
                return;
            }
            if (player.isUser) {
                this.werewolfView.render();
                return;
            }
            this.werewolfData.setActiveSpeaker(player.seat, true);
            this.werewolfView.render();
            const result = await this._callWerewolfLastWordsAi(player);
            if (result?.success === false) throw new Error(result.error || 'AI 请求失败');
            const words = this._parseWerewolfLastWords(result?.summary || result?.content || result?.text || '');
            this.werewolfData.addLastWords(player.seat, words || '我没什么好说的，后面的人自己盘。');
        } catch (error) {
            console.warn('[Werewolf] 遗言 AI 失败:', error);
            const message = this._formatError?.(error, '遗言失败') || error?.message || '遗言失败';
            this.werewolfData.applySpeechError(`${player?.seat || '?'}号遗言中断，点击续接遗言可继续。${message}`);
            this.phoneShell?.showNotification?.('狼人杀遗言失败', `${player?.seat || '?'}号：${message}`, '❌');
            this.werewolfView.render();
            return;
        } finally {
            this._werewolfLastWordsDriving = false;
        }
        if (this.werewolfData.getState()?.gameOver) {
            this.werewolfView.render();
            return;
        }
        this.werewolfData.startNextNight();
        this.werewolfView.render();
        await this.driveWerewolfNight();
    }

    submitWerewolfUserLastWords(text = '') {
        const player = this.werewolfData.getEliminatedPlayer();
        if (!player?.isUser) return;
        this.werewolfData.addLastWords(player.seat, String(text || '').trim() || '我没有遗言。');
        if (this.werewolfData.getState()?.gameOver) {
            this.werewolfView.clearUserSpeechInput?.();
            this.werewolfView.render();
            return;
        }
        this.werewolfData.startNextNight();
        this.werewolfView.clearUserSpeechInput?.();
        this.werewolfView.render();
        this.driveWerewolfNight();
    }

    async _runWerewolfAiNightAction() {
        const state = this.werewolfData.getState();
        const step = String(state?.nightStep || '');
        const actors = this._getWerewolfNightActors(step);
        if (!actors.length) {
            this._applyFallbackWerewolfNightAction();
            return true;
        }
        const actor = actors[0];
        try {
            const result = await this._callWerewolfNightAi(actors, step);
            if (result?.success === false) throw new Error(result.error || 'AI 请求失败');
            const decision = this._parseWerewolfNightDecision(result?.summary || result?.content || result?.text || '', step);
            const normalized = this._normalizeWerewolfNightDecision(decision, step);
            this.werewolfData.applyNightAction(step, normalized, { actorSeat: actor.seat });
            return true;
        } catch (error) {
            console.warn('[Werewolf] 夜晚 AI 行动失败:', error);
            const message = this._formatError?.(error, '夜晚行动失败') || error?.message || '夜晚行动失败';
            this.werewolfData.applySpeechError(`${this._formatWerewolfNightStepName(step)}中断，点击续接发言可继续。${message}`);
            this.phoneShell?.showNotification?.('狼人杀夜晚行动失败', message, '❌');
            return false;
        }
    }

    async _callWerewolfNightAi(actors, step) {
        const apiManager = window.VirtualPhone?.apiManager;
        if (!apiManager?.callAI) throw new Error('API Manager 未初始化');
        await this._waitWerewolfApiCooldown();
        const messages = await this._buildWerewolfNightMessages(actors, step);
        this._lastWerewolfApiRequestAt = Date.now();
        return apiManager.callAI(messages, {
            appId: 'games',
            temperature: step === 'werewolf' ? 0.85 : 0.75
        });
    }

    async _callWerewolfWolfMateAdviceAi(mates = []) {
        const apiManager = window.VirtualPhone?.apiManager;
        if (!apiManager?.callAI) throw new Error('API Manager 未初始化');
        await this._waitWerewolfApiCooldown();
        const state = this.werewolfData.getState();
        const user = (state.players || []).find(player => player.isUser);
        const livePlayers = (state.players || []).filter(player => !player.empty && player.alive !== false);
        const publicLog = this._formatWerewolfPublicChatLog(state);
        const voteHistory = this._formatWerewolfVoteHistory(state);
        const wolfChat = (Array.isArray(state.wolfChat) ? state.wolfChat : []).slice(-12).map(item => {
            const speaker = (state.players || []).find(player => Number(player.seat) === Number(item.seat));
            return `${item.seat || '狼队'}号${speaker?.name ? ` ${speaker.name}` : ''}：${item.text}`;
        });
        const targetPool = livePlayers
            .filter(player => player.role !== '狼人')
            .map(player => `${player.seat}号 ${player.name}：存活`)
            .join('\n');
        const messages = [
            {
                role: 'system',
                name: 'SYSTEM (狼人杀狼队私聊)',
                isPhoneMessage: true,
                content: [
                    '你正在扮演用户的 AI 狼人队友，在夜晚私聊里给出建议。',
                    '这是狼人内部信息，不是公开发言。',
                    '你知道狼队成员，但不知道神职身份，只能根据座位、姓名、公开发言和投票记录推测刀人目标。',
                    '不要替用户最终决定，只给简短建议和理由。',
                    '必须只返回 <狼人杀狼队建议> 标签包裹内容。'
                ].join('\n')
            },
            {
                role: 'user',
                isPhoneMessage: true,
                content: [
                    `当前第 ${state.day || 1} 夜，狼人行动。`,
                    `用户狼人：${user?.seat || '?'}号 ${user?.name || '用户'}。`,
                    `AI 狼人队友：${mates.map(player => `${player.seat}号 ${player.name}`).join('、')}。`,
                    '可袭击目标：',
                    targetPool || '无',
                    '公开记录：',
                    publicLog.map(line => `- ${line}`).join('\n') || '- 暂无',
                    '历史投票结果：',
                    voteHistory.map(line => `- ${line}`).join('\n') || '- 暂无',
                    '狼队私聊记录：',
                    wolfChat.map(line => `- ${line}`).join('\n') || '- 暂无',
                    '<狼人杀狼队建议>',
                    '一句狼队私聊建议',
                    '</狼人杀狼队建议>'
                ].join('\n')
            }
        ];
        this._lastWerewolfApiRequestAt = Date.now();
        return apiManager.callAI(messages, { appId: 'games', temperature: 0.86 });
    }

    async _buildWerewolfNightMessages(actors, step) {
        const state = this.werewolfData.getState();
        const actorList = Array.isArray(actors) ? actors.filter(Boolean) : [actors].filter(Boolean);
        const actor = actorList[0];
        const livePlayers = (state?.players || []).filter(player => !player.empty && player.alive !== false);
        const publicLog = this._formatWerewolfPublicChatLog(state);
        const voteHistory = this._formatWerewolfVoteHistory(state);
        const roleLines = livePlayers.map(player => {
            const visibleRole = step === 'werewolf' && player.role === '狼人'
                ? '狼人同伴'
                : Number(player.seat) === Number(actor.seat)
                    ? actor.role
                    : '未知';
            return `${player.seat}号 ${player.name}：${player.alive === false ? '死亡' : '存活'}，身份视角=${visibleRole}`;
        });
        const killedSeat = Number(state.lastKilledSeat || 0);
        const witchPotions = this.werewolfData.getWitchPotions?.() || { antidote: true, poison: true };
        const wolfTeamText = actorList.map(item => `${item.seat}号 ${item.name}`).join('、');
        const seerChecks = step === 'seer'
            ? (Array.isArray(state.seerChecks) ? state.seerChecks : [])
                .filter(item => Number(item.actorSeat || 0) === Number(actor?.seat || 0))
                .map(item => `第 ${Number(item.day || 1)} 夜查验 ${Number(item.targetSeat || 0)}号：${item.resultRole === '狼人' ? '狼人' : '好人'}`)
                .filter(Boolean)
            : [];
        const wolfActionInstruction = actorList.length > 1
            ? '你是狼人阵营。请模拟存活狼人短暂内部讨论，再给出最终袭击目标。目标必须是非狼人存活玩家，只写座位号。'
            : '你是狼人阵营。目前只剩一名存活狼人，请独自决定今晚袭击目标。目标必须是非狼人存活玩家，只写座位号。';
        const formatRule = [
            '<狼人杀夜晚行动>',
            step === 'werewolf' && actorList.length > 1 ? '讨论：存活狼人用内部语气简短商量，1-4句' : '',
            '目标：数字座位号或0',
            step === 'witch' ? '药剂：解药/毒药/不用' : '药剂：不用',
            '理由：一句话',
            '</狼人杀夜晚行动>'
        ].filter(Boolean).join('\n');
        const instructionMap = {
            guard: `你是守卫。请选择今晚守护一名存活玩家，可以守自己，但不能连续守和上一晚相同的目标${state.lastGuardSeat ? `。上次守护的是 ${state.lastGuardSeat} 号` : ''}。目标只写座位号。`,
            werewolf: wolfActionInstruction,
            seer: '你是预言家。请选择今晚查验一名存活玩家。目标只写座位号。',
            witch: killedSeat
                ? `你是女巫。今晚被狼人袭击的是 ${killedSeat}号。剩余药剂：解药${witchPotions.antidote ? '可用' : '已用'}，毒药${witchPotions.poison ? '可用' : '已用'}。只能使用仍可用的药，或不用药。`
                : `你是女巫。今晚没有可救信息。剩余药剂：解药${witchPotions.antidote ? '可用' : '已用'}，毒药${witchPotions.poison ? '可用' : '已用'}。只能使用仍可用的毒药，或不用药。`
        };
        const messages = [
            {
                role: 'system',
                name: 'SYSTEM (狼人杀夜晚裁判)',
                isPhoneMessage: true,
                content: [
                    '你正在为小手机狼人杀执行夜晚私密行动。',
                    '只根据你这个身份可知道的信息做决定。',
                    '不要输出公开发言，不要解释规则，不要 Markdown。',
                    instructionMap[step] || '请选择夜晚行动目标。',
                    '必须严格按标签格式返回。'
                ].join('\n')
            }
        ];
        messages.push(...await this._buildWerewolfWorldbookMessages());
        messages.push({
            role: 'user',
            isPhoneMessage: true,
            content: [
                `当前阶段：第 ${state.day || 1} 夜，${this._formatWerewolfNightStepName(step)}。`,
                step === 'werewolf'
                    ? `当前存活狼人：${wolfTeamText || '无'}。${actorList.length > 1 ? '请由存活狼人共同决定目标。' : '请由唯一存活狼人决定目标。'}`
                    : `当前行动者：${actor.seat}号 ${actor.name}，身份：${actor.role}。`,
                '存活玩家和你的身份视角：',
                roleLines.join('\n'),
                killedSeat ? `女巫可见刀口：${killedSeat}号。` : '',
                step === 'witch' ? `女巫剩余药剂：解药${witchPotions.antidote ? '可用' : '已用'}，毒药${witchPotions.poison ? '可用' : '已用'}。` : '',
                seerChecks.length ? `你的历史查验：${seerChecks.join('；')}。` : '',
                '公开记录：',
                publicLog.length ? publicLog.map(line => `- ${line}`).join('\n') : '- 暂无',
                '历史投票结果：',
                voteHistory.length ? voteHistory.map(line => `- ${line}`).join('\n') : '- 暂无',
                '返回格式：',
                formatRule
            ].filter(Boolean).join('\n')
        });
        return messages;
    }

    _parseWerewolfNightDecision(text = '', step = '') {
        return _gpParseWerewolfNightDecision(text, step);
    }

    _parseWerewolfWolfAdvice(text = '') {
        const source = String(text || '').trim();
        return String(source.match(/<狼人杀狼队建议>([\s\S]*?)<\/狼人杀狼队建议>/)?.[1] || source).trim();
    }

    _normalizeWerewolfNightDecision(decision = {}, step = '') {
        const state = this.werewolfData.getState();
        const liveSeats = new Set((state?.players || []).filter(player => !player.empty && player.alive !== false).map(player => Number(player.seat)));
        let targetSeat = Number(decision.targetSeat || 0);
        if (!liveSeats.has(targetSeat)) targetSeat = 0;
        if (step === 'werewolf') {
            const target = (state?.players || []).find(player => Number(player.seat) === targetSeat);
            if (!target || target.role === '狼人') targetSeat = this._fallbackWerewolfNightTarget(step);
        } else if (step === 'seer' || step === 'guard') {
            if (!targetSeat) targetSeat = this._fallbackWerewolfNightTarget(step);
        }
        const result = step === 'seer' && targetSeat
            ? {
                seat: targetSeat,
                role: (state?.players || []).find(player => Number(player.seat) === targetSeat)?.role === '狼人' ? '狼人' : '好人'
            }
            : null;
        return {
            targetSeat,
            usePotion: this._normalizeWerewolfNightPotionForState(step, decision.usePotion, targetSeat),
            result,
            discussion: String(decision.discussion || '').trim(),
            reason: String(decision.reason || '').trim()
        };
    }

    _normalizeWerewolfNightPotionForState(step = '', potion = '', targetSeat = 0) {
        if (step !== 'witch') return '';
        const value = String(potion || '').trim();
        const state = this.werewolfData.getState();
        const potions = this.werewolfData.getWitchPotions?.() || { antidote: true, poison: true };
        if (value === 'antidote') {
            const killedSeat = Number(state?.lastKilledSeat || 0);
            return potions.antidote && killedSeat && Number(targetSeat) === killedSeat ? 'antidote' : '';
        }
        if (value === 'poison') return potions.poison && Number(targetSeat || 0) ? 'poison' : '';
        return '';
    }

    _applyFallbackWerewolfNightAction() {
        const state = this.werewolfData.getState();
        const step = String(state?.nightStep || '');
        const livePlayers = (state?.players || []).filter(player => !player.empty && player.alive !== false);
        const userSeat = Number((state?.players || []).find(player => player.isUser)?.seat || 0);
        const pick = (items) => {
            const pool = items.filter(Boolean);
            return pool.length ? pool[Math.floor(Math.random() * pool.length)] : null;
        };
        if (step === 'guard') {
            const guard = livePlayers.find(player => player.role === '守卫');
            const lastGuardSeat = Number(state.lastGuardSeat || 0);
            const targets = livePlayers.filter(player => Number(player.seat) !== lastGuardSeat);
            const target = pick(targets.length ? targets : livePlayers);
            this.werewolfData.applyNightAction(step, { targetSeat: target?.seat || 0 }, { actorSeat: guard?.seat || 0 });
            return;
        }
        if (step === 'werewolf') {
            const wolves = livePlayers.filter(player => player.role === '狼人');
            const targets = livePlayers.filter(player => player.role !== '狼人');
            const target = pick(targets);
            this.werewolfData.applyNightAction(step, { targetSeat: target?.seat || userSeat || 0 }, { actorSeat: wolves[0]?.seat || 0 });
            return;
        }
        if (step === 'seer') {
            const seer = livePlayers.find(player => player.role === '预言家');
            const target = pick(livePlayers.filter(player => player.seat !== seer?.seat));
            const result = target ? { seat: target.seat, role: target.role === '狼人' ? '狼人' : '好人' } : null;
            this.werewolfData.applyNightAction(step, { targetSeat: target?.seat || 0, result }, { actorSeat: seer?.seat || 0 });
            return;
        }
        if (step === 'witch') {
            const witch = livePlayers.find(player => player.role === '女巫');
            const killedSeat = Number(state.lastKilledSeat || 0);
            const potions = this.werewolfData.getWitchPotions?.() || { antidote: true, poison: true };
            const shouldSave = potions.antidote && killedSeat && Math.random() < 0.45;
            this.werewolfData.applyNightAction(step, {
                usePotion: shouldSave ? 'antidote' : '',
                targetSeat: shouldSave ? killedSeat : 0
            }, { actorSeat: witch?.seat || 0 });
        }
    }

    _getWerewolfNightActors(step = '') {
        const state = this.werewolfData.getState();
        const roleMap = { guard: '守卫', werewolf: '狼人', seer: '预言家', witch: '女巫' };
        const role = roleMap[String(step || '')];
        if (!role) return [];
        const players = (state?.players || []).filter(player => player.role === role && player.alive !== false && !player.empty && !player.isUser);
        return step === 'werewolf' ? players : players.slice(0, 1);
    }

    _fallbackWerewolfNightTarget(step = '') {
        const state = this.werewolfData.getState();
        const livePlayers = (state?.players || []).filter(player => !player.empty && player.alive !== false);
        const pool = step === 'werewolf'
            ? livePlayers.filter(player => player.role !== '狼人')
            : livePlayers;
        return pool.length ? Number(pool[Math.floor(Math.random() * pool.length)].seat) : 0;
    }

    _extractWerewolfNightField(body, label) {
        return _gpExtractNightField(body, label);
    }

    _normalizeWerewolfPotion(text = '', step = '') {
        return _gpNormalizeWerewolfPotion(text, step);
    }

    _formatWerewolfNightStepName(step = '') {
        const map = { guard: '守卫行动', werewolf: '狼人行动', seer: '预言家行动', witch: '女巫行动' };
        return map[String(step || '')] || '夜晚行动';
    }

    async submitWerewolfUserSpeech(text = '') {
        const speech = String(text || '').trim();
        if (!speech) {
            return;
        }
        if (!this.werewolfData.canUserSpeak()) {
            this.phoneShell?.showNotification?.('狼人杀', '还没轮到你发言', '⏳');
            return;
        }
        const speaker = this.werewolfData.getCurrentSpeaker();
        this.werewolfData.setActiveSpeaker(speaker.seat, true);
        this.werewolfData.addSpeech(speaker.seat, speech);
        this.werewolfData.markSpeakerDone(speaker.seat);
        this.werewolfView.clearUserSpeechInput?.();
        this.werewolfView.render();
        await this.driveWerewolfDaySpeeches();
    }

    async continueWerewolfSpeech() {
        const phase = this.werewolfData.getState()?.phase;
        if (phase === 'night') {
            await this.driveWerewolfNight();
            return;
        }
        if (phase === 'last_words') {
            await this.driveWerewolfLastWords();
            return;
        }
        await this.driveWerewolfDaySpeeches();
    }

    async _runWerewolfAiSpeechTurn(player) {
        try {
            this.werewolfData.setActiveSpeaker(player.seat, true);
            this.werewolfView.render();
            const result = await this._callWerewolfSpeechAi(player);
            if (result?.success === false) throw new Error(result.error || 'AI 请求失败');
            const speech = this._parseWerewolfSpeech(result?.summary || result?.content || result?.text || '');
            if (!speech) throw new Error('AI 未返回有效狼人杀发言');
            this.werewolfData.addSpeech(player.seat, speech);
            this.werewolfData.markSpeakerDone(player.seat);
            return true;
        } catch (error) {
            console.warn('[Werewolf] AI 发言失败:', error);
            const message = this._formatError?.(error, 'AI 发言失败') || error?.message || 'AI 发言失败';
            this.werewolfData.applySpeechError(`${player.seat}号发言中断，点击续接发言可继续。${message}`);
            this.phoneShell?.showNotification?.('狼人杀 AI 失败', `${player.seat}号：${message}`, '❌');
            this.werewolfView.render();
            return false;
        }
    }

    async _callWerewolfSpeechAi(player) {
        const apiManager = window.VirtualPhone?.apiManager;
        if (!apiManager?.callAI) throw new Error('API Manager 未初始化');
        await this._waitWerewolfApiCooldown();
        const messages = await this._buildWerewolfSpeechMessages(player);
        this._lastWerewolfApiRequestAt = Date.now();
        return apiManager.callAI(messages, {
            appId: 'games',
            temperature: 0.82
        });
    }

    async _callWerewolfVoteAi(userVote = null) {
        const apiManager = window.VirtualPhone?.apiManager;
        if (!apiManager?.callAI) throw new Error('API Manager 未初始化');
        await this._waitWerewolfApiCooldown();
        const state = this.werewolfData.getState();
        const livePlayers = (state?.players || []).filter(player => !player.empty && player.alive !== false);
        const userSeat = Number(state?.players?.find?.(player => player.isUser)?.seat || 0);
        const aiVoters = livePlayers.filter(player => Number(player.seat) !== userSeat);
        const messages = [
            {
                role: 'system',
                name: 'SYSTEM (狼人杀投票裁判)',
                isPhoneMessage: true,
                content: [
                    '你是狼人杀投票裁判，负责根据公开发言和玩家公开人物信息模拟 AI 玩家投票。',
                    '用户已经先投票，你不能改写用户这一票，也不要为用户投票。',
                    '除已死亡玩家外，所有需要你模拟投票的存活 AI 玩家都必须逐个输出一票。',
                    '允许弃票，但弃票也必须写入票型，格式为“座位号->0”。',
                    '票型里不得遗漏任何“需要你模拟投票的玩家”。',
                    '只能使用公开信息，不要读取、推断或泄露任何真实身份。',
                    '必须返回标签格式，不要 Markdown，不要解释。'
                ].join('\n')
            },
            {
                role: 'system',
                name: 'SYSTEM (狼人杀当前场况)',
                isPhoneMessage: true,
                content: [
                    `当前第 ${state.day || 1} 天，进入投票。`,
                    userVote ? `用户已投票：${userVote.voterSeat}号 -> ${userVote.targetSeat ? `${userVote.targetSeat}号` : '弃票'}。` : '用户尚未投票，本次由系统模拟投票结算。',
                    `用户座位：${userSeat || '?'}号。`,
                    '存活玩家：',
                    livePlayers.map(player => `${player.seat}号 ${player.name}：${player.personality || '普通玩家'}，公开状态=${player.alive === false ? '死亡' : '存活'}`).join('\n') || '无'
                ].join('\n')
            },
            ...this._buildWerewolfPublicRecordMessages(state),
            {
                role: 'user',
                name: 'USER (投票模拟任务)',
                isPhoneMessage: true,
                content: [
                    '需要你模拟投票的玩家：',
                    aiVoters.map(player => `${player.seat}号 ${player.name}`).join('\n') || '无',
                    '请只模拟上面这些存活 AI 玩家投票，不要输出用户票；每个需要模拟的玩家必须写一票，可以投存活玩家，也可以弃票写 0。',
                    '回复格式：',
                    '<狼人杀投票>',
                    '票型：2->3，3->0，4->3',
                    '出局：0',
                    '理由：一句话；如果弃票较多或没有形成明确多数，可以无人出局',
                    '</狼人杀投票>'
                ].filter(Boolean).join('\n')
            }
        ];
        this._lastWerewolfApiRequestAt = Date.now();
        return apiManager.callAI(messages, { appId: 'games', temperature: 0.78 });
    }

    async _callWerewolfLastWordsAi(player) {
        const apiManager = window.VirtualPhone?.apiManager;
        if (!apiManager?.callAI) throw new Error('API Manager 未初始化');
        await this._waitWerewolfApiCooldown();
        const state = this.werewolfData.getState();
        const publicLog = this._formatWerewolfPublicChatLog(state);
        const voteHistory = this._formatWerewolfVoteHistory(state);
        const isOpenReveal = String(state?.roleRevealMode || 'open') !== 'hidden';
        const isEliminatedWolf = String(player?.role || '').trim() === '狼人';
        const lastWordsRoleRule = isEliminatedWolf && isOpenReveal
            ? '当前为明牌局，你作为被放逐狼人时身份已经公开，不需要继续装好人；可以坦然以狼人视角发表遗言、带节奏、卖队友、干扰好人判断或留下误导。'
            : '狼人可以继续伪装、带节奏、卖队友或混淆视听；好人应尽量交代视角和怀疑对象。';
        const messages = [
            {
                role: 'system',
                name: 'SYSTEM (狼人杀遗言)',
                isPhoneMessage: true,
                content: [
                    '你正在扮演被白天投票放逐的狼人杀玩家发表遗言。',
                    '你知道自己的真实身份，但不能知道其他非同阵营玩家的真实身份。',
                    lastWordsRoleRule,
                    '遗言必须是公开发言，40-140字。',
                    '必须只返回 <狼人杀遗言> 标签包裹内容。'
                ].join('\n')
            },
            {
                role: 'user',
                isPhoneMessage: true,
                content: [
                    `当前第 ${state.day || 1} 天，${player.seat}号 ${player.name} 被投票放逐。`,
                    `当前局型：${isOpenReveal ? '明牌局' : '暗牌局'}。`,
                    `你的真实身份：${player.role || '村民'}。`,
                    player.role === '狼人'
                        ? `存活狼人同伴：${(state.players || []).filter(item => item.role === '狼人' && item.alive !== false).map(item => `${item.seat}号 ${item.name}`).join('、')}`
                        : '',
                    '公开记录：',
                    publicLog.map(line => `- ${line}`).join('\n') || '- 暂无',
                    '历史投票结果：',
                    voteHistory.map(line => `- ${line}`).join('\n') || '- 暂无',
                    '<狼人杀遗言>',
                    '遗言内容',
                    '</狼人杀遗言>'
                ].filter(Boolean).join('\n')
            }
        ];
        this._lastWerewolfApiRequestAt = Date.now();
        return this._withWerewolfTimeout(
            apiManager.callAI(messages, { appId: 'games', temperature: 0.86 }),
            WEREWOLF_LAST_WORDS_TIMEOUT_MS,
            '狼人杀遗言请求超时，请点击续接遗言重试'
        );
    }

    _withWerewolfTimeout(promise, timeoutMs, message) {
        let timer = null;
        const timeout = new Promise((_, reject) => {
            timer = setTimeout(() => reject(new Error(message || '狼人杀请求超时，请重试')), timeoutMs);
        });
        return Promise.race([promise, timeout]).finally(() => {
            if (timer) clearTimeout(timer);
        });
    }

    _parseWerewolfVoteDecision(text = '') {
        return _gpParseWerewolfVoteDecision(text);
    }

    _normalizeWerewolfVoteDecision(decision = {}, userVote = null) {
        const state = this.werewolfData.getState();
        const liveSeats = new Set((state?.players || []).filter(player => !player.empty && player.alive !== false).map(player => Number(player.seat)));
        const liveSeatList = [...liveSeats].sort((a, b) => a - b);
        const userSeat = Number(userVote?.voterSeat || 0);
        const votes = (Array.isArray(decision.votes) ? decision.votes : [])
            .filter(vote => liveSeats.has(Number(vote.voterSeat)) && (Number(vote.targetSeat) === 0 || liveSeats.has(Number(vote.targetSeat))))
            .filter(vote => !userSeat || Number(vote.voterSeat) !== userSeat)
            .map(vote => ({ voterSeat: Number(vote.voterSeat), targetSeat: Number(vote.targetSeat) }));
        if (userVote && liveSeats.has(Number(userVote.voterSeat)) && (Number(userVote.targetSeat) === 0 || liveSeats.has(Number(userVote.targetSeat)))) {
            votes.unshift({ voterSeat: Number(userVote.voterSeat), targetSeat: Number(userVote.targetSeat) });
        }
        const votedSeats = new Set(votes.map(vote => Number(vote.voterSeat)));
        liveSeatList.forEach(seat => {
            if (votedSeats.has(seat)) return;
            votes.push({ voterSeat: seat, targetSeat: 0 });
        });
        votes.sort((a, b) => Number(a.voterSeat) - Number(b.voterSeat));
        const targetSeat = this._resolveWerewolfVoteTarget(votes);
        return {
            targetSeat,
            votes,
            reason: String(decision.reason || '').trim()
        };
    }

    _resolveWerewolfVoteTarget(votes = []) {
        return _gpResolveWerewolfVoteTarget(votes);
    }

    _formatWerewolfPublicChatLog(state = null) {
        return _gpFormatWerewolfPublicChatLog(state);
    }

    _buildWerewolfPublicRecordMessages(state = null) {
        return _gpBuildWerewolfPublicRecordMessages(state);
    }

    _formatWerewolfVoteHistory(stateOrContext = null) {
        return _gpFormatWerewolfVoteHistory(stateOrContext);
    }

    _fallbackWerewolfVoteTarget(userVote = null) {
        const state = this.werewolfData.getState();
        return _gpFallbackWerewolfVoteTarget(state?.players || [], userVote);
    }

    _parseWerewolfLastWords(text = '') {
        return _gpParseWerewolfLastWords(text);
    }

    async _buildWerewolfSpeechMessages(player) {
        const context = this.werewolfData.buildSpeechContext(player);
        if (!context) throw new Error('狼人杀上下文为空');
        const messages = [
            {
                role: 'system',
                name: 'SYSTEM (狼人杀规则)',
                isPhoneMessage: true,
                content: this._formatWerewolfRulesMessage()
            },
            ...await this._buildWerewolfWorldbookMessages(),
            {
                role: 'system',
                name: 'SYSTEM (发言简报与系统公告)',
                isPhoneMessage: true,
                content: this._formatWerewolfPublicLogMessage(context)
            },
            {
                role: 'system',
                name: 'SYSTEM (场上公开状态)',
                isPhoneMessage: true,
                content: this._formatWerewolfPublicStateMessage(context)
            },
            {
                role: 'user',
                name: 'USER (当前发言任务)',
                isPhoneMessage: true,
                content: this._formatWerewolfSpeechTaskMessage(context)
            }
        ];
        return messages;
    }

    async _buildWerewolfWorldbookMessages() {
        return this.buildGamesAiContextMessages({
            includeRecentChat: false
        });
    }

    _formatWerewolfRulesMessage() {
        return this.getWerewolfPrompt();
    }

    _formatWerewolfPublicStateMessage(context = {}) {
        return _gpFormatWerewolfPublicStateMessage(context);
    }

    _formatWerewolfPublicLogMessage(context = {}) {
        return _gpFormatWerewolfPublicLogMessage(context);
    }

    _formatWerewolfSpeechTaskMessage(context = {}) {
        const state = this.werewolfData.getState();
        return _gpFormatWerewolfSpeechTaskMessage({ ...context, players: state?.players || [] });
    }

    _parseWerewolfSpeech(text = '') {
        return _gpParseWerewolfSpeech(text);
    }

    _buildWerewolfInvitedPlayers(contacts = [], emptySeats = []) {
        const seats = emptySeats.slice();
        for (let index = seats.length - 1; index > 0; index -= 1) {
            const swap = Math.floor(Math.random() * (index + 1));
            [seats[index], seats[swap]] = [seats[swap], seats[index]];
        }
        const seen = new Set();
        return (Array.isArray(contacts) ? contacts : [])
            .map(contact => {
                const id = String(contact?.id || contact?.contactId || contact?.name || '').trim();
                const name = String(contact?.name || contact?.remark || '').trim();
                if (!id || !name || seen.has(id) || !seats.length) return null;
                seen.add(id);
                const seat = seats.shift();
                return {
                    seat,
                    id: `wechat_${id}`,
                    contactId: id,
                    name,
                    avatar: String(contact?.avatar || '').trim(),
                    personality: String(contact?.personality || contact?.pokerStyle || '微信好友，按角色性格自然发言').trim(),
                    source: 'wechat'
                };
            })
            .filter(Boolean);
    }

    _buildWerewolfFallbackPlayers(emptySeats = [], generated = []) {
        return _gpBuildWerewolfFallbackPlayers(emptySeats, generated);
    }

    _getWerewolfUserInfo() {
        const wechatData = this.getWechatData?.();
        const userInfo = wechatData?.getUserInfo?.() || {};
        return {
            name: String(userInfo.name || '你').trim(),
            avatar: String(userInfo.avatar || '').trim(),
            personality: String(userInfo.signature || '').trim()
        };
    }

    _parseWerewolfMatch(text = '') {
        return _gpParseWerewolfMatch(text);
    }

    _extractWerewolfField(body, label) {
        return _gpExtractLabeledField(body, label);
    }

    _preloadCatboxAssets() {
        if (document.getElementById('games-catbox-css')) return;
        const stylesheet = document.createElement('link');
        stylesheet.id = 'games-catbox-css';
        stylesheet.rel = 'stylesheet';
        stylesheet.href = CATBOX_CSS_URL;
        document.head.appendChild(stylesheet);

        CATBOX_PRELOAD_ASSETS.forEach((href, index) => {
            const link = document.createElement('link');
            link.rel = 'preload';
            link.href = href;
            link.as = 'image';
            link.dataset.catboxPreload = String(index + 1);
            document.head.appendChild(link);
        });
    }

    _preloadWerewolfAssets() {
        const existingCss = document.getElementById('games-werewolf-css');
        if (existingCss) {
            if (existingCss.href !== WEREWOLF_CSS_URL) existingCss.href = WEREWOLF_CSS_URL;
        } else {
            const stylesheet = document.createElement('link');
            stylesheet.id = 'games-werewolf-css';
            stylesheet.rel = 'stylesheet';
            stylesheet.href = WEREWOLF_CSS_URL;
            document.head.appendChild(stylesheet);
        }

        if (!document.getElementById('games-werewolf-bg-preload')) {
            const link = document.createElement('link');
            link.id = 'games-werewolf-bg-preload';
            link.rel = 'preload';
            link.href = new URL('./werewolf/assets/werewolf-background.png', import.meta.url).href;
            link.as = 'image';
            document.head.appendChild(link);
        }

        if (!document.getElementById('games-werewolf-day-bg-preload')) {
            const link = document.createElement('link');
            link.id = 'games-werewolf-day-bg-preload';
            link.rel = 'preload';
            link.href = new URL('./werewolf/assets/day.png', import.meta.url).href;
            link.as = 'image';
            document.head.appendChild(link);
        }

        ['Guard.png', 'Witch.png', 'Werewolf.png', 'Villager.png'].forEach(file => {
            const id = `games-werewolf-role-${file.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
            if (document.getElementById(id)) return;
            const link = document.createElement('link');
            link.id = id;
            link.rel = 'preload';
            link.href = new URL(`./werewolf/assets/${file}`, import.meta.url).href;
            link.as = 'image';
            document.head.appendChild(link);
        });
    }

    randomCatboxCat() {
        this.catboxData.randomCat();
        this.catboxView.render();
    }

    adoptCatboxCat(name, gender) {
        if (!this.catboxData.getState().draftCatId) {
            this.phoneShell?.showNotification?.('猫盒', '请先随机一只小猫', '🐾');
            return;
        }
        this.catboxData.adoptCat(name, gender);
        this.catboxView.render();
    }

    performCatboxAction(action) {
        this.catboxData.performCare(action);
        this.catboxView.render();
    }

    useCatboxItem(itemId) {
        this.catboxData.useItem(itemId);
        this.catboxView.render();
    }

    buyCatboxItem(itemId) {
        this.catboxData.buyItem(itemId);
        this.catboxView.render();
    }

    getCatboxCoAdoptTargets() {
        const wechatData = this.getWechatData?.();
        const chats = wechatData?.getChatList?.() || [];
        const contacts = wechatData?.getContacts?.() || [];
        const byName = new Map();
        chats
            .filter(chat => chat && chat.type !== 'group' && String(chat.name || '').trim())
            .forEach(chat => {
                byName.set(String(chat.name || '').trim(), {
                    chatId: String(chat.id || '').trim(),
                    name: String(chat.name || '').trim(),
                    avatar: chat.avatar || ''
                });
            });
        contacts
            .filter(contact => contact && String(contact.name || '').trim())
            .forEach(contact => {
                const name = String(contact.name || '').trim();
                if (byName.has(name)) return;
                const chat = wechatData.getChatByContactId?.(contact.id)
                    || chats.find(item => item?.type !== 'group' && String(item.name || '').trim() === name);
                byName.set(name, {
                    chatId: String(chat?.id || `contact:${contact.id || name}`).trim(),
                    contactId: contact.id || '',
                    name,
                    avatar: this.resolveContactAvatar?.(contact, wechatData) || contact.avatar || ''
                });
            });
        return Array.from(byName.values()).filter(item => item.chatId && item.name);
    }

    inviteCatboxCoAdopt(chatId) {
        const wechatData = this.getWechatData?.();
        if (!wechatData) return;
        const rawId = String(chatId || '').trim();
        let chat = wechatData.getChat?.(rawId);
        if (!chat && rawId.startsWith('contact:')) {
            const contactId = rawId.slice('contact:'.length);
            const contact = wechatData.getContact?.(contactId);
            if (contact) {
                chat = wechatData.createChat?.({
                    id: `chat_${contact.id || Date.now()}`,
                    contactId: contact.id,
                    name: contact.name,
                    type: 'single',
                    avatar: contact.avatar || ''
                });
            }
        }
        if (!chat || chat.type === 'group') return;
        const invite = this.catboxData.createCoAdoptInvite({
            chatId: chat.id,
            name: chat.name
        });
        if (!invite) return;
        const userInfo = wechatData.getUserInfo?.() || {};
        const state = this.catboxData.getState();
        const messageId = `catbox_invite_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
        this.catboxData.updateCoAdoptInviteMessage?.(chat.id, messageId);
        const inviteTime = this._getWechatShareTimeFields();
        wechatData.addMessage(chat.id, {
            id: messageId,
            from: 'me',
            type: 'catbox_coadopt_invite',
            content: '[猫盒共养邀请]',
            catboxPetName: state.catName,
            catboxInviteStatus: 'pending',
            catboxInviteChatId: chat.id,
            avatar: userInfo.avatar || '',
            ...inviteTime
        });
        chat.lastMessage = '[猫盒共养邀请]';
        chat.time = inviteTime.time || chat.time || '';
        /* [R21-O2] chat.timestamp 属内容时间轴（消息排序字段）⇒ story 档收口。 */
        chat.timestamp = inviteTime.timestamp || storyNowWallFallback(window).ms;
        wechatData.saveData?.();
        this._syncWechatHomeBadge?.(wechatData);
        this.phoneShell?.showNotification?.('猫盒', `已邀请${chat.name}共同收养`, '🐱');
        this.catboxView.render();
    }

    releaseCatboxCoAdopt() {
        const state = this.catboxData.releaseCoAdopt?.();
        if (!state) return;
        this.phoneShell?.showNotification?.('猫盒', '已解除共同收养', '💔');
        this.catboxView.render();
    }

    nextCatboxBackground() {
        this.catboxData.nextBackground();
        this.catboxView.render();
    }

    resetCatbox() {
        this.catboxData.resetAdoption();
        this.catboxView.render();
    }

    backToLobby() {
        this.stopUndercoverFlow?.();
        this.stopScriptKillFlow?.();
        this.stopLudoFlow?.();
        this.game2048View?.destroy?.();
        this.sudokuView?.destroy?.();
        this.catboxView?.destroy?.();
        this.werewolfView?.destroy?.();
        this.undercoverView?.destroy?.();
        this.seaTurtleView?.destroy?.();
        this.guessWhatView?.destroy?.();
        this.scriptKillView?.destroy?.();
        this.ludoView?.destroy?.();
        this.mysteryView?.destroy?.();
        super.backToLobby();
    }

    deactivate() {
        this.stopUndercoverFlow?.();
        this.clearPokerSession?.();
        this.removePhoneChromeTheme?.();
        this.game2048View?.destroy?.();
        this.sudokuView?.destroy?.();
        this.catboxView?.destroy?.();
        this.werewolfView?.destroy?.();
        this.undercoverView?.destroy?.();
        this.seaTurtleView?.destroy?.();
        this.guessWhatView?.destroy?.();
        this.scriptKillView?.destroy?.();
        this.ludoView?.destroy?.();
        this.mysteryView?.destroy?.();
    }


    // ====================================================================
    // [v3.32.0] 两个「对话型对局」的编排层（海龟汤 / 你说我猜）
    //   源侧形态是宿主页里 fetch(state.apiConfig)，本仓统一走 apiManager.callAI，
    //   与其他游戏同一条通道（可被预设、可被中断、记账口径一致）。
    // ====================================================================

    /** 从模型回复里取第一个平衡的 JSON 对象；取不到就返回 null（不猜、不编） */
    _extractDialogGameJson(text = '') {
        /* ★ 不用反引号字面量（`FENCE` 由码点拼出）：本仓判据的剥注释器是「不解析正则字面量」的
         *   字符状态机，正则正文里一旦出现裸的反引号，剥器会误判成模板串起头 ——
         *   从那一处往后 `//` 与 `/*` 都不再被识别（本次靠紧邻的下一个反引号偶然复位）。
         *   改法语义等价：围栏先拼成常量，再进正则；文件里一个反引号都没有。 */
        const fence = String.fromCharCode(96).repeat(3);
        const raw = String(text || '')
            .replace(new RegExp(fence + 'json', 'gi'), '')
            .replace(new RegExp(fence, 'g'), '');
        const start = raw.indexOf('{');
        if (start < 0) return null;
        let depth = 0;
        let inStr = false;
        let escaped = false;
        for (let i = start; i < raw.length; i += 1) {
            const ch = raw[i];
            if (inStr) {
                if (escaped) escaped = false;
                else if (ch === '\\') escaped = true;
                else if (ch === '"') inStr = false;
                continue;
            }
            if (ch === '"') { inStr = true; continue; }
            if (ch === '{') depth += 1;
            else if (ch === '}') {
                depth -= 1;
                if (depth === 0) {
                    try {
                        return JSON.parse(raw.slice(start, i + 1));
                    } catch (_error) {
                        return null;
                    }
                }
            }
        }
        return null;
    }

    async _callDialogGameAi(messages = [], options = {}) {
        const apiManager = window.VirtualPhone?.apiManager;
        if (!apiManager?.callAI) throw new Error('API Manager 未初始化');
        await this._waitDialogGameApiCooldown();
        const result = await apiManager.callAI(messages, {
            ...options,
            appId: options.appId || 'games'
        });
        if (result?.aborted) throw new Error('已中断发送');
        const text = typeof result === 'string' ? result : (result?.text || result?.content || '');
        return String(text || '').trim();
    }

    // ---------------------------------------------------------------- 海龟汤

    getDefaultSeaTurtlePrompt() {
        return [
            '你现在是海龟汤的出题人，正在和一群玩家玩「是/否」问答推理。',
            '铁律：',
            '1. 只从你的角色人设出发说话，不出戏、不解释规则、不用 Emoji。',
            '2. 每轮只输出一个严格的 JSON 对象，不要任何额外文字或代码块标记。'
        ].join('\n');
    }

    async _generateSeaTurtleRiddle(provider, riddleType = '') {
        const typeText = riddleType ? `请出一个【${riddleType}】类型的` : '请出一个';
        const messages = [
            { role: 'system', content: this.getDefaultSeaTurtlePrompt() },
            {
                role: 'user',
                content: [
                    `你扮演的角色是「${provider.name}」，人设：${provider.persona || '（未填写）'}`,
                    `任务：${typeText}经典海龟汤谜题。`,
                    '优先挑选广为人知、逻辑严密的经典题；实在想不出才原创，原创也必须有唯一解。',
                    '谜面要能引发推理，谜底要能解释谜面的每一个反常点。',
                    '输出 JSON：{"riddle":"谜面","answer":"谜底"}'
                ].join('\n')
            }
        ];
        const text = await this._callDialogGameAi(messages);
        const parsed = this._extractDialogGameJson(text);
        if (!parsed?.riddle || !parsed?.answer) return null;
        return { riddle: String(parsed.riddle).trim(), answer: String(parsed.answer).trim() };
    }

    async startSeaTurtleRound({ providerIndex = -1 } = {}) {
        const data = this.seaTurtleData;
        const state = data.getState();
        const provider = state.players?.[providerIndex];
        if (!provider) return;
        if (provider.isUser) return;

        this.seaTurtleView.renderGame();
        try {
            const generated = await this._generateSeaTurtleRiddle(provider, state.riddleType);
            if (!generated) {
                this.phoneShell?.showNotification?.('海龟汤', 'AI 出题失败，可以换个出题人再试', '🐢');
                data.reset();
                this.seaTurtleView.renderSetup();
                return;
            }
            if (!data.startGame({ providerIndex, riddle: generated.riddle, answer: generated.answer })) return;
            this.seaTurtleView.renderGame();
            await this.driveSeaTurtleAiTurns();
        } catch (error) {
            console.warn('[SeaTurtle] 出题失败:', error);
            this.phoneShell?.showNotification?.('海龟汤', 'AI 出题失败，请检查模型设置', '🐢');
            data.reset();
            this.seaTurtleView.renderSetup();
        }
    }

    async _seaTurtleJudge(question = '', askerName = '') {
        const data = this.seaTurtleData;
        const state = data.getState();
        const provider = data.getProvider();
        if (!provider || provider.isUser) return null;
        const recent = data.getRecentQuestions(5);
        const stuck = data.isStuck();
        const messages = [
            { role: 'system', content: this.getDefaultSeaTurtlePrompt() },
            {
                role: 'user',
                content: [
                    `你扮演的角色是「${provider.name}」，人设：${provider.persona || '（未填写）'}`,
                    `谜面：${state.riddle}`,
                    `谜底（只有你知道）：${state.answer}`,
                    '',
                    `玩家「${askerName}」问：${question}`,
                    '',
                    '先给判定，再用一句符合你人设的补充说明。',
                    'judgement 只能取：是 / 否 / 无关 / 部分是。',
                    'remark：以你角色的口吻说话（可以调侃、可以卖关子），不要复述谜底。',
                    stuck ? '注意：最近几问大多是「无关」，玩家可能卡住了 —— 这一句必须给出一个方向性的提示。' : '',
                    '输出 JSON：{"judgement":"","remark":""}'
                ].filter(line => line !== '').join('\n')
            }
        ];
        const text = await this._callDialogGameAi(messages);
        const parsed = this._extractDialogGameJson(text);
        if (!parsed) return { judgement: '无关', remark: '' };
        return {
            judgement: String(parsed.judgement || '无关').trim(),
            remark: String(parsed.remark || '').trim()
        };
    }

    async _seaTurtleEvaluateGuess(guess = '') {
        const data = this.seaTurtleData;
        const state = data.getState();
        const provider = data.getProvider();
        if (!provider || provider.isUser) return false;
        const messages = [
            { role: 'system', content: this.getDefaultSeaTurtlePrompt() },
            {
                role: 'user',
                content: [
                    `谜底：${state.answer}`,
                    `有人猜：${guess}`,
                    '只要核心情节、人物关系、关键道具与结果都一致就算对，不要求逐字相同。',
                    '输出 JSON：{"isCorrect":true} 或 {"isCorrect":false}'
                ].join('\n')
            }
        ];
        const text = await this._callDialogGameAi(messages);
        const parsed = this._extractDialogGameJson(text);
        return parsed?.isCorrect === true;
    }

    async _seaTurtleAiAction(player = null) {
        const data = this.seaTurtleData;
        const state = data.getState();
        const logText = (state.log || [])
            .filter(entry => entry.type !== 'system')
            .slice(-15)
            .map(entry => `${entry.speakerName || '出题人'}: ${entry.text}`)
            .join('\n');
        const messages = [
            { role: 'system', content: this.getDefaultSeaTurtlePrompt() },
            {
                role: 'user',
                content: [
                    `你扮演的角色是「${player?.name || '玩家'}」，人设：${player?.persona || '（未填写）'}`,
                    `你是猜谜的人，不知道谜底。谜面：${state.riddle}`,
                    '',
                    '已知线索：',
                    logText || '（还没有线索）',
                    '',
                    '要求：',
                    '1. 必须基于上面的线索推理，不要重复别人问过的问题。',
                    '2. 发言要符合你的人设口吻，可以带一点思考过程。',
                    '3. 线索够了就大胆直接猜谜底；来回超过 30 条时优先猜谜底。',
                    '4. 不用 Emoji。',
                    '输出 JSON：{"type":"question","content":"要问的问题"} 或 {"type":"guess","content":"你猜的完整故事"}'
                ].filter(line => line !== '').join('\n')
            }
        ];
        const text = await this._callDialogGameAi(messages);
        const parsed = this._extractDialogGameJson(text);
        if (!parsed?.type) return { type: 'question', content: '这个和「人」有关吗？' };
        return {
            type: parsed.type === 'guess' ? 'guess' : 'question',
            content: String(parsed.content || '').trim()
        };
    }

    async driveSeaTurtleAiTurns() {
        if (this._seaTurtleDriving) return;
        const data = this.seaTurtleData;
        if (data.getState().phase !== 'guessing') return;
        this._seaTurtleDriving = true;
        try {
            const guessers = data.getGuessers().filter(player => !player.isUser);
            for (const guesser of guessers) {
                if (data.getState().phase !== 'guessing') break;
                await new Promise(resolve => setTimeout(resolve, SEATURTLE_AI_STEP_DELAY_MS));
                const action = await this._seaTurtleAiAction(guesser);
                if (action.type === 'question') {
                    data.addQuestion({ question: action.content, player: guesser });
                    this.seaTurtleView.renderGame();
                    const provider = data.getProvider();
                    if (provider && !provider.isUser) {
                        await new Promise(resolve => setTimeout(resolve, SEATURTLE_AI_STEP_DELAY_MS));
                        const verdict = await this._seaTurtleJudge(action.content, guesser.name);
                        if (verdict) data.addAnswer({ judgement: verdict.judgement, remark: verdict.remark, player: provider });
                    }
                } else {
                    data.addGuess({ guess: action.content, player: guesser });
                    this.seaTurtleView.renderGame();
                    const provider = data.getProvider();
                    const correct = provider && !provider.isUser
                        ? await this._seaTurtleEvaluateGuess(action.content)
                        : false;
                    if (correct) {
                        data.addVerdict({ correct: true, guesserName: guesser.name });
                        data.reveal();
                        this.seaTurtleView.renderGame();
                        return;
                    }
                    data.addVerdict({ correct: false });
                }
                this.seaTurtleView.renderGame();
            }
        } catch (error) {
            console.warn('[SeaTurtle] AI 回合中断:', error);
        } finally {
            this._seaTurtleDriving = false;
            this.seaTurtleView.renderGame();
        }
    }

    async askSeaTurtle({ question = '' } = {}) {
        const data = this.seaTurtleData;
        if (data.getState().phase !== 'guessing') return;
        const asker = data.getUserPlayer();
        data.addQuestion({ question, player: asker });
        this.seaTurtleView.renderGame();
        const verdict = await this._seaTurtleJudge(question, asker?.name || '我');
        if (verdict) data.addAnswer({ judgement: verdict.judgement, remark: verdict.remark, player: data.getProvider() });
        this.seaTurtleView.renderGame();
        await this.driveSeaTurtleAiTurns();
    }

    async guessSeaTurtle({ guess = '' } = {}) {
        const data = this.seaTurtleData;
        if (data.getState().phase !== 'guessing') return;
        const guesser = data.getUserPlayer();
        data.addGuess({ guess, player: guesser });
        this.seaTurtleView.renderGame();
        const correct = await this._seaTurtleEvaluateGuess(guess);
        if (correct) {
            data.addVerdict({ correct: true, guesserName: guesser?.name || '我' });
            data.reveal();
            this.seaTurtleView.renderGame();
            return;
        }
        data.addVerdict({ correct: false });
        this.seaTurtleView.renderGame();
        await this.driveSeaTurtleAiTurns();
    }

    /** 重 roll：撤掉最后一次用户发言之后的所有 AI 行动，再走一遍 */
    async rerollSeaTurtleTurn() {
        const data = this.seaTurtleData;
        const state = data.getState();
        if (state.phase !== 'guessing') return;
        const log = state.log || [];
        let lastUserIndex = -1;
        for (let i = log.length - 1; i >= 0; i -= 1) {
            const entry = log[i];
            if (entry.type !== 'system' && !entry.speakerId?.startsWith('ai:')) {
                const speaker = (state.players || []).find(player => player.id === entry.speakerId);
                if (speaker?.isUser) { lastUserIndex = i; break; }
            }
        }
        if (lastUserIndex < 0) {
            this.phoneShell?.showNotification?.('海龟汤', '还没有你的发言，没法重来这一轮', '🐢');
            return;
        }
        log.splice(lastUserIndex + 1);
        this.seaTurtleView.renderGame();
        await this.driveSeaTurtleAiTurns();
    }

    stopSeaTurtleFlow() {
        this._seaTurtleDriving = false;
    }

    async shareSeaTurtleSummary(targetIds = []) {
        const data = this.seaTurtleData;
        const summary = data.getSummary();
        const wechatData = this.getWechatData?.();
        if (!wechatData?.addMessage) {
            this.phoneShell?.showNotification?.('海龟汤', '微信数据未就绪，暂时无法分享', '🐢');
            return;
        }
        let sent = 0;
        for (const id of targetIds) {
            const player = (data.getState().players || []).find(item => item.id === id);
            if (!player) continue;
            let chat = (wechatData.getChatList?.() || []).find(item => String(item?.name || '').trim() === player.name);
            if (!chat) chat = wechatData.createChat?.({ name: player.name, type: 'single', avatar: player.avatar || '' });
            if (!chat) continue;
            wechatData.addMessage(chat.id, {
                from: 'me',
                type: 'text',
                content: `【海龟汤复盘】\n${summary}`
            });
            sent += 1;
        }
        wechatData.saveData?.();
        this.phoneShell?.showNotification?.('海龟汤', sent ? `复盘已发给 ${sent} 位` : '没有可发送的对象', '🐢');
    }

    // ---------------------------------------------------------------- 你说我猜

    getDefaultGuessWhatPrompt() {
        return [
            '你在玩「你说我猜」：一方想一个词并给提示，另一方来猜。',
            '铁律：',
            '1. 全程用你的角色人设说话，不出戏、不解释规则、不用 Emoji。',
            '2. 每轮只输出一个严格的 JSON 对象，不要额外文字或代码块标记。'
        ].join('\n');
    }

    async _guessWhatAi(action = '', payload = '') {
        const data = this.guessWhatData;
        const state = data.getState();
        const opponent = state.opponent || {};
        const persona = `你扮演的角色是「${opponent.name || 'Ta'}」，人设：${opponent.persona || '（未填写）'}`;
        const history = (state.log || []).map(entry => {
            if (entry.type === 'system') return `【系统】${entry.text}`;
            if (entry.type === 'user-turn') return `对方：${entry.text}`;
            return `你：${entry.text}`;
        }).join('\n');

        let task = '';
        if (action === 'generate_word') {
            task = [
                '任务：想一个日常好猜的具体名词（不要生僻词、不要专有名词）。',
                '再给一句一开始的提示：要能暗示它，但不能直接说破。',
                '输出 JSON：{"secretWord":"词语","firstHint":"第一句提示"}'
            ].join('\n');
        } else if (action === 'guess_word') {
            task = [
                `对方正在给你提示，让你猜一个词。对方刚说：${payload}`,
                '你可以：继续猜（type=guess），或者要求再给一点提示（type=hint）。',
                '觉得自己猜中了就直接给出那个词。',
                '输出 JSON：{"type":"guess","text":"你猜的词"} 或 {"type":"hint","text":"你想让对方再提示的方向"}'
            ].join('\n');
        } else {
            task = [
                `对方刚猜了：${payload}`,
                '如果你觉得对方猜中了（意思对上即可），判定游戏结束。',
                '否则给下一句提示：比上一句更具体一点，但不能直接说出词语本身。',
                '输出 JSON：{"type":"hint","text":"下一句提示"} 或 {"type":"game_over","winner":"user","reason":"一句收尾"}'
            ].join('\n');
        }

        const messages = [
            { role: 'system', content: this.getDefaultGuessWhatPrompt() },
            {
                role: 'user',
                content: [
                    persona,
                    `玩法：${data.getModeInfo().label}`,
                    payload && action === 'generate_word' ? '' : `答案：${state.secretWord}`,
                    '',
                    '对局记录：',
                    history || '（刚开始）',
                    '',
                    task
                ].filter(line => line !== '').join('\n')
            }
        ];
        const text = await this._callDialogGameAi(messages);
        return this._extractDialogGameJson(text);
    }

    /** 你说我猜的单步节流：与海龟汤同款，给 AI 的每步之间留出呼吸。 */
    async _waitGuessWhatStep() {
        await new Promise(resolve => setTimeout(resolve, GUESSWHAT_AI_STEP_DELAY_MS));
    }

    async startGuessWhatGame({ mode = 'ai_guesses', opponent = null, secretWord = '' } = {}) {
        const data = this.guessWhatData;
        if (mode === 'user_guesses') {
            try {
                const generated = await this._guessWhatAi('generate_word');
                if (!generated?.secretWord) {
                    this.phoneShell?.showNotification?.('你说我猜', 'AI 想不出题，稍后再试', '💬');
                    return;
                }
                if (!data.startGame({ mode, opponent, secretWord: generated.secretWord })) return;
                if (generated.firstHint) {
                    data.addAiTurn({ text: `【${opponent?.name || 'Ta'}托着下巴想了想】第一个提示…${generated.firstHint}`, player: opponent, kind: 'hint' });
                }
            } catch (error) {
                console.warn('[GuessWhat] 出题失败:', error);
                this.phoneShell?.showNotification?.('你说我猜', 'AI 出题失败，请检查模型设置', '💬');
                return;
            }
        } else if (!data.startGame({ mode, opponent, secretWord })) {
            return;
        }
        this.currentView = 'guesswhat';
        this.guessWhatView.renderGame();
    }

    async sendGuessWhatTurn(text = '') {
        const data = this.guessWhatData;
        const state = data.getState();
        if (state.phase !== 'playing') return;
        const opponent = state.opponent || {};
        data.addUserTurn({ text, isUser: true });
        this.guessWhatView.renderGame();

        if (data.isRoundLimitReached()) {
            data.endGame({ winner: '', reason: `${GUESS_MAX_ROUNDS} 轮都没猜中` });
            this.guessWhatView.renderGame();
            return;
        }

        try {
            if (data.isAiGuessing()) {
                await this._waitGuessWhatStep();
                const response = await this._guessWhatAi('guess_word', text);
                const kind = response?.type === 'hint' ? 'hint' : 'guess';
                const content = String(response?.text || '').trim() || '嗯……再给我一点线索？';
                data.addAiTurn({ text: content, player: opponent, kind });
                this.guessWhatView.renderGame();
                if (kind === 'guess' && isGuessHit(content, state.secretWord)) {
                    data.endGame({ winner: 'ai', reason: `猜到了「${state.secretWord}」` });
                }
            } else {
                if (isGuessHit(text, state.secretWord)) {
                    data.addAiTurn({ text: `对，就是【${state.secretWord}】！`, player: opponent, kind: 'hint' });
                    data.endGame({ winner: 'user', reason: '一次就中' });
                } else {
                    await this._waitGuessWhatStep();
                    const response = await this._guessWhatAi('give_hint', text);
                    if (response?.type === 'game_over') {
                        data.addAiTurn({ text: String(response.reason || '被你猜到了！'), player: opponent, kind: 'hint' });
                        data.endGame({ winner: 'user', reason: String(response.reason || '') });
                    } else {
                        const hint = String(response?.text || '').trim() || '再想想？它和日常生活有关。';
                        data.addAiTurn({ text: hint, player: opponent, kind: 'hint' });
                    }
                }
            }
        } catch (error) {
            console.warn('[GuessWhat] AI 回合失败:', error);
            data.addSystem('（Ta 好像走神了，再说一次试试）');
        }
        this.guessWhatView.renderGame();
    }

    /** 重 roll：撤回最后一组「用户发言 + AI 回应」，用原话再走一遍 */
    async rerollGuessWhatTurn() {
        const data = this.guessWhatData;
        const original = data.rewindLastAiTurn();
        if (original === null) {
            this.phoneShell?.showNotification?.('你说我猜', '这一轮没法重来', '💬');
            return;
        }
        this.guessWhatView.renderGame();
        const state = data.getState();
        if (state.phase !== 'playing') {
            data.state.phase = 'playing';
            data.state.winner = '';
            data.state.reason = '';
        }
        await this.sendGuessWhatTurn(original);
    }

    stopGuessWhatFlow() {
        this._guessWhatSending = false;
    }

    async shareGuessWhatSummary() {
        const data = this.guessWhatData;
        const opponent = data.getState().opponent || {};
        const summary = data.getSummary();
        const wechatData = this.getWechatData?.();
        if (!wechatData?.addMessage || !opponent.name) {
            this.phoneShell?.showNotification?.('你说我猜', '微信数据未就绪，暂时无法分享', '💬');
            return;
        }
        let chat = (wechatData.getChatList?.() || []).find(item => String(item?.name || '').trim() === opponent.name);
        if (!chat) chat = wechatData.createChat?.({ name: opponent.name, type: 'single', avatar: opponent.avatar || '' });
        if (!chat) {
            this.phoneShell?.showNotification?.('你说我猜', '没找到对应的聊天', '💬');
            return;
        }
        wechatData.addMessage(chat.id, {
            from: 'me',
            type: 'text',
            content: `【你说我猜复盘】\n${summary}`
        });
        wechatData.saveData?.();
        this.phoneShell?.showNotification?.('你说我猜', '复盘已发出', '💬');
    }

    // ====================================================================
    // [v3.33.0] 两个「剧情型对局」的编排层（剧本杀 / 心动飞行棋）
    //   源侧形态是宿主页里自己拼 systemPrompt 直打 /v1/chat/completions，
    //   本仓统一走 apiManager.callAI，与其他游戏同一条通道。
    // ====================================================================
    /** 一次性睡眠（编排层内部节流用） */
    _dialogSleep(ms = 0) {
        return new Promise(resolve => setTimeout(resolve, numOrNull(ms) ?? 0));
    }
    // ---------------------------------------------------------------- 剧本杀
    getDefaultScriptKillPrompt() {
        return [
            '你现在在一场「剧本杀」里，扮演分配给你的那个角色。',
            '铁律：',
            '1. 只从你的角色人设与剧本出发说话，不出戏、不解释规则、不用 Emoji。',
            '2. 不承认自己是 AI，不提及「剧本」「模型」「提示词」这些词。',
            '3. 只输出一个严格的 JSON 对象，不要任何额外文字或代码块标记。'
        ].join('\n');
    }
    /**
     * 剧本杀的一次 AI 动作。
     * action = introduce / discuss_timeline / discuss / vote / decide_clue
     * 返回形状随 action 变：vote → { targetId, speech }；
     * decide_clue → { reveal, speech }；其余 → { speech }。
     */
    async _scriptKillAct(player = null, action = 'discuss', extra = '') {
        const data = this.scriptKillData;
        const state = data.getState();
        const script = data.getScript();
        const roster = (state.players || []).map(item => `${item.id}｜${item.name}（${item.roleName}）`).join('\n');
        const logText = (state.log || [])
            .filter(entry => entry.type !== 'system')
            .slice(-14)
            .map(entry => `${entry.speakerName || '某人'}: ${entry.text}`)
            .join('\n');
        const evidence = Array.isArray(player?.evidence) && player.evidence.length
            ? player.evidence.join('\n')
            : '（还没有搜到线索）';
        const taskMap = {
            introduce: '现在轮到你做自我介绍。用你角色的口吻说清你的姓名、身份，以及你和死者 / 这起事件的关系。',
            discuss_timeline: '现在轮到你公开时间线。说清事情发生前后你在哪里、做了什么——对自己不利的部分可以含糊，但不要编造得太离谱。',
            discuss: '现在是讨论环节。结合已经听到的发言和线索，说出你的怀疑与推理。',
            decide_clue: '你翻到了一件属于自己的东西。你可以选择当众拿出来（reveal=true），也可以装作没看见（reveal=false）。',
            vote: '现在是投票环节，你要指认凶手。'
        };
        const isVote = action === 'vote';
        const isClue = action === 'decide_clue';
        const lines = [
            `你扮演「${player?.name || '玩家'}」，人设：${player?.persona || '（未填写）'}`,
            `你抽到的角色是【${player?.roleName || '—'}】`,
            `角色介绍：${player?.description || '—'}`,
            `你的故事（只有你自己知道）：${player?.storyline || '—'}`,
            `你的任务：${player?.tasks || '—'}`,
            script ? `案件背景：${script.storyBackground}` : '',
            '',
            '在场玩家（格式：id｜名字（角色））：',
            roster,
            '',
            '已经听到的发言与线索：',
            logText || '（还没有人开口）',
            '',
            '你手上的线索：',
            evidence,
            '',
            taskMap[action] || taskMap.discuss,
            extra ? `补充情况：${extra}` : '',
            isVote
                ? '只能从在场玩家里挑一个人（不能选自己）。输出 JSON：{"targetId":"那个人的 id","speech":"一句话说清你为何指认他"}'
                : (isClue
                    ? '输出 JSON：{"reveal":true,"speech":"如果拿出来，就说一句符合人设的话；不拿出来时这里写一句含糊的托词"}'
                    : '输出 JSON：{"speech":"你的发言（1~3 句，符合你的口吻）"}')
        ];
        const messages = [
            { role: 'system', content: this.getDefaultScriptKillPrompt() },
            { role: 'user', content: lines.filter(line => line !== '').join('\n') }
        ];
        const text = await this._callDialogGameAi(messages);
        const parsed = this._extractDialogGameJson(text);
        if (!parsed) {
            if (isVote) return { targetId: '', speech: '我再想想。' };
            if (isClue) return { reveal: false, speech: '（他摸到了什么，随手收进了口袋。）' };
            return { speech: '……' };
        }
        if (isVote) {
            const target = String(parsed.targetId || '');
            const valid = (state.players || []).some(item => item.id === target && item.id !== player?.id);
            return { targetId: valid ? target : '', speech: String(parsed.speech || '').trim() || '我觉得是他。' };
        }
        if (isClue) {
            return { reveal: parsed.reveal === true, speech: String(parsed.speech || '').trim() };
        }
        return { speech: String(parsed.speech || '').trim() || '……' };
    }
    /** 阶段 → AI 动作名 */
    _scriptKillActionOfPhase(phase = '') {
        const value = String(phase || '');
        if (value === 'introduction') return 'introduce';
        if (value === 'timeline_discussion') return 'discuss_timeline';
        return 'discuss';
    }
    /** 本阶段让所有 AI 依次发言 */
    async _scriptKillRunSpeeches(phase = '') {
        const data = this.scriptKillData;
        const action = this._scriptKillActionOfPhase(phase);
        for (const player of data.getAiPlayers()) {
            if (data.getState().phase !== phase) break;
            await this._dialogSleep(SCRIPTKILL_AI_STEP_DELAY_MS);
            const act = await this._scriptKillAct(player, action);
            data.addSpeech(player, act.speech);
            this.scriptKillView.renderGame();
        }
    }
    /** 一名玩家的一次搜证（30% 空手是大厅原口径） */
    async _scriptKillSearch(player = null) {
        const data = this.scriptKillData;
        if (!player) return;
        data.recordSearch(player.id);
        const pool = data.availableCluesFor(player.id).filter(clue => !data.isClueCollected(clue));
        if (!pool.length) {
            data.addSearchResult(player, '这里已经被翻过了，没有新的东西。');
            this.scriptKillView.renderGame();
            return;
        }
        if (Math.random() < SCRIPTKILL_SEARCH_EMPTY_RATE) {
            data.addSearchResult(player, '翻了一圈，什么都没找到。');
            this.scriptKillView.renderGame();
            return;
        }
        const clue = pool[Math.floor(Math.random() * pool.length)];
        data.collectClue(clue, player.id);
        const source = ownerDisplayOf(clue.owner);
        if (!data.isAboutSelf(clue, player.id)) {
            data.addSearchResult(player, `在【${source}】找到：${clue.description}`);
        } else if (player.isUser) {
            data.addSearchResult(player, `在【${source}】翻到了自己的东西：${clue.description}`);
        } else {
            const act = await this._scriptKillAct(player, 'decide_clue', clue.description);
            data.addSearchResult(player, act.reveal
                ? `把东西拿了出来：${clue.description}`
                : (act.speech || '（他摸到了什么，随手收进了口袋。）'));
        }
        this.scriptKillView.renderGame();
    }
    /** 本阶段让所有 AI 把各自的搜证次数用完 */
    async _scriptKillRunSearches(phase = '') {
        const data = this.scriptKillData;
        const times = data.searchAllowance(phase);
        for (let round = 0; round < times; round += 1) {
            for (const player of data.getAiPlayers()) {
                if (data.getState().phase !== phase) break;
                await this._dialogSleep(SCRIPTKILL_AI_STEP_DELAY_MS);
                await this._scriptKillSearch(player);
            }
        }
    }
    /**
     * 开局后的第一步驱动（视图在 `data.startGame()` 成功后调用）。
     * ★ 起手那版**漏了这个方法**：视图写的是 `this.app.startScriptKillFlow?.()`，
     *   可选链把「方法不存在」吞成静默无操作 —— 点「开始」之后界面停在本环节，
     *   没有任何按钮能推它（属本仓记过的「视图调了 App 上不存在的方法＝静默断裂」）。
     *   由本套件 G 组钉住。
     */
    async startScriptKillFlow() {
        this._scriptKillDriving = false;
        this._scriptKillVoting = false;
        this.scriptKillView.renderGame();
        await this.advanceScriptKill();
    }
    /** 推进一个阶段：先让 AI 走完本阶段该做的，再切到下一阶段 */
    async advanceScriptKill() {
        if (this._scriptKillDriving) return;
        const data = this.scriptKillData;
        const state = data.getState();
        if (!state.players?.length || state.phase === 'end') return;
        this._scriptKillDriving = true;
        try {
            const phase = state.phase;
            if (phase === 'start') {
                data.addSystem(`【故事背景】\n${data.getScript()?.storyBackground || ''}`);
                data.addSystem('请各位玩家查看自己的角色信息，准备进行自我介绍。');
                data.setPhase('introduction');
                this.scriptKillView.renderGame();
                return;
            }
            if (phase === 'introduction' || phase === 'timeline_discussion' || phase.startsWith('discussion_')) {
                await this._scriptKillRunSpeeches(phase);
            } else if (data.searchAllowance(phase) > 0) {
                await this._scriptKillRunSearches(phase);
            }
            const next = data.nextPhaseOf(phase);
            data.setPhase(next);
            if (next === 'discussion_round_1') data.addSystem('第一轮搜证结束，现在进入【第一轮讨论环节】。');
            if (next === 'evidence_round_2') data.addSystem('第一轮讨论结束，现在进入【第二轮搜证环节】，每人还剩 【1 次】搜证机会。');
            if (next === 'discussion_round_2') data.addSystem('第二轮搜证结束，现在进入【第二轮讨论环节】。');
            if (next === 'discussion_round_3') data.addSystem('第二轮讨论结束，现在进入【最终讨论环节】。');
            if (next === 'voting') data.addSystem('最终讨论结束，现在进入投票环节。请投票指认凶手！');
        } catch (error) {
            console.warn('[ScriptKill] 阶段推进中断:', error);
        } finally {
            this._scriptKillDriving = false;
            this.scriptKillView.renderGame();
        }
    }
    /** 用户发言（自我介绍 / 时间线 / 讨论），只记录，不推进阶段 */
    async speakScriptKill({ text = '' } = {}) {
        const data = this.scriptKillData;
        const state = data.getState();
        if (!data.isUserTurnPhase(state.phase)) return;
        const user = data.getUserPlayer();
        data.addSpeech(user, String(text || '').trim());
        this.scriptKillView.renderGame();
    }
    /** 用户搜证 */
    async searchScriptKill() {
        const data = this.scriptKillData;
        const user = data.getUserPlayer();
        if (!user || data.searchAllowance(data.getState().phase) <= 0) return;
        if (!data.canSearch(user.id)) {
            this.phoneShell?.showNotification?.('剧本杀', '本环节的搜证机会用完了', '🎭');
            return;
        }
        await this._scriptKillSearch(user);
    }
    /** 用户投票 → AI 跟着投 → 立刻结算并揭真相 */
    async voteScriptKill({ targetId = '' } = {}) {
        if (this._scriptKillVoting) return;
        const data = this.scriptKillData;
        const state = data.getState();
        if (state.phase !== 'voting') return;
        this._scriptKillVoting = true;
        try {
            const user = data.getUserPlayer();
            data.setVote(user?.id || 'user', targetId);
            const target = data.getPlayerById(targetId);
            data.addVoteLine(`${user?.name || '我'} 投票给了 ${target?.name || '—'}。`);
            for (const player of data.getAiPlayers()) {
                await this._dialogSleep(SCRIPTKILL_AI_STEP_DELAY_MS);
                const act = await this._scriptKillAct(player, 'vote');
                data.setVote(player.id, act.targetId);
                const voted = act.targetId ? data.getPlayerById(act.targetId) : null;
                data.addVoteLine(voted ? `${player.name} 投票给了 ${voted.name}。` : `${player.name} 弃票了。`);
                this.scriptKillView.renderGame();
            }
            const outcome = data.resolveVotes();
            data.addSystem(outcome.resultText);
            data.addSystem(`【真相】\n${data.getScript()?.truth || ''}`);
            data.revealTruth();
        } catch (error) {
            console.warn('[ScriptKill] 投票结算中断:', error);
        } finally {
            this._scriptKillVoting = false;
            this.scriptKillView.renderGame();
        }
    }
    async shareScriptKillSummary(targetIds = []) {
        const data = this.scriptKillData;
        const summary = data.getSummary();
        const wechatData = this.getWechatData?.();
        const ids = Array.isArray(targetIds) ? targetIds.filter(Boolean) : [];
        if (!wechatData?.addMessage || !ids.length) {
            this.phoneShell?.showNotification?.('剧本杀', '微信数据未就绪，暂时无法分享', '🎭');
            return;
        }
        let sent = 0;
        ids.forEach(targetId => {
            const player = data.getPlayerById(targetId);
            if (!player?.name) return;
            let chat = (wechatData.getChatList?.() || []).find(item => String(item?.name || '').trim() === player.name);
            if (!chat) chat = wechatData.createChat?.({ name: player.name, type: 'single', avatar: player.avatar || '' });
            if (!chat) return;
            wechatData.addMessage(chat.id, {
                from: 'me',
                type: 'text',
                content: `【剧本杀复盘】\n${summary}`
            });
            sent += 1;
        });
        wechatData.saveData?.();
        this.phoneShell?.showNotification?.('剧本杀', sent ? `复盘已发给 ${sent} 位` : '没有可发送的对象', '🎭');
    }
    stopScriptKillFlow() {
        this._scriptKillDriving = false;
        this._scriptKillVoting = false;
    }
    // ---------------------------------------------------------------- 心动飞行棋
    getDefaultLudoPrompt() {
        return [
            '你正在和对方玩一局「飞行棋」，棋路上会抽到一些需要聊一聊的问题。',
            '铁律：',
            '1. 用你自己的口吻说话，像日常聊天一样自然，不用 Emoji，不解释规则。',
            '2. 只输出一个严格的 JSON 对象，不要任何额外文字或代码块标记。'
        ].join('\n');
    }
    /** AI 对一道题的回答 / 评价 */
    async _ludoAiAnswer(player = null, question = null, kind = 'answer', entries = [], event = '') {
        const data = this.ludoData;
        const rival = data.getOpponentOf(player?.id || '');
        const said = entries.length
            ? `对方已经说了：${entries.map(item => `${item.speaker}：${item.text}`).join(' / ')}`
            : '';
        const lines = [
            `你扮演「${player?.name || '玩家'}」，人设：${player?.persona || '（未填写）'}`,
            `正在和你玩棋的人是「${rival?.name || '对方'}」`,
            /* 局面事件（掷出 6 / 踩到人 / 先到终点 / 正在答题…）：事件词以数据层
             * `LUDO_AI_EVENTS` 为白名单，查不到文案就不提 —— 模型不接未知词。 */
            (LUDO_EVENT_SET.has(String(event || '')) ? `当前局面：${LUDO_EVENT_LABELS[event]}。` : ''),
            '',
            `抽到的问题：“${question?.text || ''}”`,
            said,
            '',
            kind === 'evaluate'
                ? '请对对方的回答发表一句你的看法（贴合人设，可以打趣）。'
                : '请回答这个问题（1~2 句，贴合你的人设）。',
            '输出 JSON：{"text":"你的话"}'
        ];
        const messages = [
            { role: 'system', content: this.getDefaultLudoPrompt() },
            { role: 'user', content: lines.filter(line => line !== '').join('\n') }
        ];
        const text = await this._callDialogGameAi(messages);
        const parsed = this._extractDialogGameJson(text);
        return String(parsed?.text || '').trim()
            || (kind === 'evaluate' ? '嗯……说得还挺像那么回事。' : '让我想想。');
    }
    /** 问答推进：谁该答谁答；轮到用户就停在 awaiting 上等输入 */
    async _ludoResumeQuestion() {
        const data = this.ludoData;
        const state = data.getState();
        const question = state.pendingQuestion;
        if (!question) return;
        const entries = question.answers || [];
        const current = data.getCurrentPlayer();
        const other = data.getOpponentOf(current?.id || '');
        /* 模式脚本以数据层的 `LUDO_QUESTION_TYPES` 为准：`both_answer` 双方各答一次，
         *   `single_answer` 一人答、另一人评。起手那版把这两个字面量散写在三处
         *   （本函数 + 抽题提示 + 视图标签），模式表反而零消费；现在这里是唯一分派点。 */
        const mode = String(question.type || 'both_answer');
        const isBothAnswer = LUDO_QUESTION_TYPES.some(item => item.value === mode && item.value === 'both_answer');
        const script = isBothAnswer
            ? [{ who: current, kind: 'answer' }, { who: other, kind: 'answer' }]
            : [{ who: current, kind: 'answer' }, { who: other, kind: 'evaluate' }];
        const step = script[entries.length];
        if (!step?.who) {
            data.addSystem('本轮问答结束，游戏继续！');
            data.clearQuestion();
            data.advanceTurn();
            this.ludoView.renderGame();
            return;
        }
        if (step.who.isUser) {
            data.updateQuestion({ awaiting: 'user', kind: step.kind });
            this.ludoView.renderGame();
            return;
        }
        await this._dialogSleep(LUDO_AI_STEP_DELAY_MS);
        const text = await this._ludoAiAnswer(step.who, question, step.kind, entries);
        data.pushQuestionAnswer({ speakerId: step.who.id, speaker: step.who.name, text, kind: step.kind });
        data.addSpeech(step.who, text, step.kind);
        this.ludoView.renderGame();
        await this._ludoResumeQuestion();
    }
    /** 踩到事件格：抽一道题并开始问答 */
    async _ludoAskQuestion(player = null) {
        const data = this.ludoData;
        const question = data.drawQuestion();
        if (!question) {
            data.advanceTurn();
            return;
        }
        data.updateQuestion({ awaiting: '', answers: [], kind: 'answer' });
        data.addSystem(`【${ludoModeLabel(question.type)}】抽到的问题是：“${question.text}”`);
        this.ludoView.renderGame();
        await this._ludoResumeQuestion();
    }
    /** 一名玩家的一次行动（掷骰 + 全部后果） */
    async _ludoTakeTurn(player = null) {
        const data = this.ludoData;
        if (!player) return;
        const dice = rollLudoDice(!data.isOnBoard(player.id));
        data.addRoll(player, dice);
        const result = data.applyRoll(player.id, dice);
        this.ludoView.renderGame();
        if (!result) return;
        if (result.type === 'win') {
            data.addSystem(`${player.name} 到达了终点！`);
            this.ludoView.renderGame();
            return;
        }
        if (result.type === 'blocked') {
            data.addSystem('点数不是 6，无法起飞。');
            data.advanceTurn();
            this.ludoView.renderGame();
            return;
        }
        if (result.type === 'takeoff') data.addSystem(`${player.name} 的棋子起飞了！`);
        const rival = result.kicked ? data.getPlayerById(result.kicked) : null;
        if (rival) data.addSystem(`${player.name} 踩中了 ${rival.name}，对方回到起点。`);
        if (isLudoEventCell(result.to)) {
            await this._ludoAskQuestion(player);
            return;
        }
        if (data.shouldRollAgain(dice)) {
            data.addSystem('掷出 6 点，再走一次。');
        } else {
            data.advanceTurn();
        }
        this.ludoView.renderGame();
    }
    /** 让 AI 一直走到「轮到用户」或「等用户答题」或「分出胜负」为止 */
    async runLudoAi() {
        if (this._ludoDriving) return;
        const data = this.ludoData;
        this._ludoDriving = true;
        try {
            let guard = 0;
            while (guard < 200) {
                guard += 1;
                const state = data.getState();
                if (state.phase !== 'playing' || state.pendingQuestion) break;
                const player = data.getCurrentPlayer();
                if (!player || player.isUser) break;
                await this._dialogSleep(LUDO_AI_STEP_DELAY_MS);
                await this._ludoTakeTurn(player);
            }
        } catch (error) {
            console.warn('[Ludo] AI 回合中断:', error);
        } finally {
            this._ludoDriving = false;
            this.ludoView.renderGame();
        }
    }
    /** 开局后由视图调用：若先手是 AI，让它先走 */
    async startLudoFlow() {
        this.ludoView.renderGame();
        await this.runLudoAi();
    }
    /** 用户掷骰子；返回点数（视图拿去显示骰面） */
    async rollLudo() {
        const data = this.ludoData;
        const state = data.getState();
        if (state.phase !== 'playing' || state.pendingQuestion) return 0;
        const player = data.getCurrentPlayer();
        if (!player?.isUser) return 0;
        const dice = rollLudoDice(!data.isOnBoard(player.id));
        data.addRoll(player, dice);
        const result = data.applyRoll(player.id, dice);
        this.ludoView.renderGame();
        if (!result) return dice;
        if (result.type === 'win') {
            data.addSystem(`${player.name} 到达了终点！`);
            this.ludoView.renderGame();
            return dice;
        }
        if (result.type === 'blocked') {
            data.addSystem('点数不是 6，无法起飞。');
            data.advanceTurn();
            this.ludoView.renderGame();
            await this.runLudoAi();
            return dice;
        }
        if (result.type === 'takeoff') data.addSystem(`${player.name} 的棋子起飞了！`);
        const rival = result.kicked ? data.getPlayerById(result.kicked) : null;
        if (rival) data.addSystem(`${player.name} 踩中了 ${rival.name}，对方回到起点。`);
        if (isLudoEventCell(result.to)) {
            await this._ludoAskQuestion(player);
            return dice;
        }
        if (data.shouldRollAgain(dice)) {
            data.addSystem('掷出 6 点，再走一次。');
            this.ludoView.renderGame();
            return dice;
        }
        data.advanceTurn();
        this.ludoView.renderGame();
        await this.runLudoAi();
        return dice;
    }
    /** 用户回答抽到的问题 */
    async answerLudo({ text = '' } = {}) {
        const data = this.ludoData;
        const state = data.getState();
        const question = state.pendingQuestion;
        if (!question || question.awaiting !== 'user') return;
        const user = data.getUserPlayer();
        const content = String(text || '').trim();
        data.pushQuestionAnswer({
            speakerId: user?.id || 'user',
            speaker: user?.name || '我',
            text: content,
            kind: question.kind || 'answer'
        });
        data.addSpeech(user, content, question.kind || 'answer');
        data.updateQuestion({ awaiting: '' });
        this.ludoView.renderGame();
        await this._ludoResumeQuestion();
        /* ★ 用户答完**最后一步**时，`_ludoResumeQuestion` 只做收尾（清题 + 换手），
         *   不会替 AI 走棋。若此时恰好轮到 AI，界面就停在「等对方掷骰」不动 ——
         *   用户没有任何按钮能推它，属静默卡死。这里补一次驱动（轮到用户时它立刻返回）。 */
        await this.runLudoAi();
    }
    async shareLudoSummary() {
        const data = this.ludoData;
        const rival = data.getAiPlayer();
        const wechatData = this.getWechatData?.();
        if (!wechatData?.addMessage || !rival?.name) {
            this.phoneShell?.showNotification?.('心动飞行棋', '微信数据未就绪，暂时无法分享', '🎲');
            return;
        }
        let chat = (wechatData.getChatList?.() || []).find(item => String(item?.name || '').trim() === rival.name);
        if (!chat) chat = wechatData.createChat?.({ name: rival.name, type: 'single', avatar: rival.avatar || '' });
        if (!chat) {
            this.phoneShell?.showNotification?.('心动飞行棋', '没找到对应的聊天', '🎲');
            return;
        }
        wechatData.addMessage(chat.id, {
            from: 'me',
            type: 'text',
            content: `【心动飞行棋记录】\n${data.getSummary()}`
        });
        wechatData.saveData?.();
        this.phoneShell?.showNotification?.('心动飞行棋', '记录已发出', '🎲');
    }
    stopLudoFlow() {
        this._ludoDriving = false;
    }
    handleSwipeBack() {
        if (this.currentView === 'undercover' && this.undercoverView?.handleBack?.()) {
            return;
        }
        if (this.currentView === 'seaturtle' && this.seaTurtleView?.handleBack?.()) {
            return;
        }
        if (this.currentView === 'guesswhat' && this.guessWhatView?.handleBack?.()) {
            return;
        }
        if (this.currentView === 'scriptkill' && this.scriptKillView?.handleBack?.()) {
            return;
        }
        if (this.currentView === 'ludo' && this.ludoView?.handleBack?.()) {
            return;
        }
        if (this.currentView === 'mystery' && this.mysteryView?.handleBack?.()) {
            return;
        }
        if (this.currentView === 'game2048' || this.currentView === 'sudoku' || this.currentView === 'catbox' || this.currentView === 'werewolf' || this.currentView === 'undercover' || this.currentView === 'seaturtle' || this.currentView === 'guesswhat' || this.currentView === 'scriptkill' || this.currentView === 'ludo' || this.currentView === 'mystery') {
            this.backToLobby();
            return;
        }
        super.handleSwipeBack();
    }
    /* ========== [R29-GM1] 游戏大厅 · 第二遍面（六源） ==========
     * 曾零调用的 14 条公开方法今天真读：ShogiEngine.isUserPiece /
     *   CatboxData.getCats · getBackgrounds · getInventorySummaryText · reloadForCurrentChat /
     *   PokerData.safeAiAction · buildAiChatContextForPlayer /
     *   ScriptKillData.requiredAiCount · uncollectedClues · setAssignMode /
     *   SudokuData.newDaily / GamesApp.setUndercoverPrompt · resetUndercoverPrompt /
     *   PokerApp.openPoker。
     * 探针只走守卫与**用完即弃的临时实例**（stub storage），玩家真实进度一字不动；
     *   真写盘全在卡片按钮上（提示词保存/恢复默认、分配模式、打开扑克设置）。 */
    gmPassProbes() {
        const p = { board: null, catbox: null, poker: null, scriptkill: null, sudoku: null, prompt: null };
        try {
            const eng = new ShogiEngine();
            const problems = [];
            if (eng.isUserPiece('P') !== true) problems.push('先手（大写）棋子没被判成自己的');
            if (eng.isUserPiece('p') !== false) problems.push('后手（小写）棋子被判成了自己的');
            p.board = { problems, checked: 2 };
        } catch (_e) { p.board = null; }
        try {
            const problems = [];
            const stub = { get: () => null, set: () => {}, remove: () => {} };
            const box = new CatboxData(stub);
            const cats = box.getCats();
            const bgs = box.getBackgrounds();
            const reloaded = box.reloadForCurrentChat();
            const summary = this.catboxData.getInventorySummaryText();
            if (!Array.isArray(cats) || !cats.length) problems.push('猫目录读出来是空的');
            if (!Array.isArray(bgs) || !bgs.length) problems.push('背景目录读出来是空的');
            if (!reloaded || typeof reloaded !== 'object') problems.push('重读当前会话没返回状态对象');
            if (typeof summary !== 'string') problems.push('背包摘要没返回文本');
            p.catbox = {
                problems,
                checked: 4,
                cats: Array.isArray(cats) ? cats.length : 0,
                backgrounds: Array.isArray(bgs) ? bgs.length : 0,
            };
        } catch (_e) { p.catbox = null; }
        try {
            const problems = [];
            const st = this.gamesData.safeAiAction('__gm_pass_probe__');
            const ctx = this.gamesData.buildAiChatContextForPlayer('__gm_pass_probe__', '第二遍面探针');
            if (st === undefined) problems.push('AI 兕底动作没返回牌局状态');
            if (ctx === undefined) problems.push('牌桌上下文既没返回对象也没说 null');
            const phase = String((st && st.phase) || 'none');
            p.poker = { problems, checked: 2, playing: phase === 'playing' ? 1 : 0 };
        } catch (_e) { p.poker = null; }
        try {
            const problems = [];
            const need = this.scriptKillData.requiredAiCount();
            const left = this.scriptKillData.uncollectedClues();
            const mode = String((this.scriptKillData.state || {}).assignMode || '');
            if (typeof need !== 'number' || need < 0) problems.push('AI 人数读数不是非负数字');
            if (!Array.isArray(left)) problems.push('未搜线索没返回数组');
            if (!mode) problems.push('分配模式读出来是空的');
            p.scriptkill = {
                problems,
                checked: 3,
                uncollected: Array.isArray(left) ? left.length : 0,
                modes: SK_ASSIGN_MODES.length,
            };
        } catch (_e) { p.scriptkill = null; }
        try {
            const problems = [];
            const stub = { get: () => null, set: () => {} };
            const tmp = new SudokuData(stub);
            const a = tmp.newDaily('easy');
            const b = tmp.newDaily('easy');
            const same = JSON.stringify(a && a.board) === JSON.stringify(b && b.board);
            if (!same) problems.push('同一天同一难度两次开局给了不同盘面');
            p.sudoku = {
                problems,
                checked: 1,
                cells: (a && Array.isArray(a.board)) ? a.board.length : 0,
                holes: (a && a.puzzle) ? a.puzzle.flat().filter(v => !v).length : 0,
            };
        } catch (_e) { p.sudoku = null; }
        try {
            const problems = [];
            const cur = String(this.getUndercoverPrompt() || '');
            const def = String(this.getDefaultUndercoverPrompt() || '');
            if (!cur) problems.push('当前卧底发言提示词是空的');
            if (!def) problems.push('默认卧底发言提示词是空的');
            p.prompt = { problems, checked: 2, chars: cur.length };
        } catch (_e) { p.prompt = null; }
        return p;
    }
    gmPassReadings(raw) {
        const collected = collectOf(this.gmPassProbes());
        const merged = Object.assign({}, GM_DEFAULTS, (raw && typeof raw === 'object') ? raw : {});
        const filtered = filterOf(rowsOf(collected), merged);
        const page = sliceOf(filtered.rows, merged.page, merged.size);
        return {
            collected: collected, filtered: filtered, page: page,
            query: filtered.query, rejected: filtered.rejected, truncated: filtered.truncated,
            groups: groupOf(filtered.rows),
            receipt: receiptOf(collected),
            modes: this.gmPassModes()
        };
    }
    /** 剧杀分配模式选项（直接取 SC_ASSIGN_MODES，不在视图里另写一份）。 */
    gmPassModes() {
        try {
            return (SK_ASSIGN_MODES || []).map(item => ({
                value: String(item.value),
                label: String(item.label || item.value),
            }));
        } catch (_e) { return []; }
    }
    exportGmPass(raw) {
        try { return exportGmPassOf(collectOf(this.gmPassProbes()), raw || {}); }
        catch (_e) { return { ok: false, text: '', json: null }; }
    }
    gmPassStanding() {
        try {
            const r = gmPassSurfaceCheck();
            return { ok: r.problems.length === 0, problems: r.problems, checks: r.checks };
        } catch (_e) { return { ok: false, problems: ['thrown'], checks: 0 }; }
    }
    /* --- 写口：三个按钮，失败如实回报 --- */
    gmPassSetPrompt(text) {
        try {
            const saved = this.setUndercoverPrompt(text);
            return { ok: true, chars: String(saved || '').length };
        } catch (_e) { return { ok: false, chars: 0 }; }
    }
    gmPassResetPrompt() {
        try {
            const text = this.resetUndercoverPrompt();
            return { ok: true, chars: String(text || '').length };
        } catch (_e) { return { ok: false, chars: 0 }; }
    }
    gmPassAssignMode(mode) {
        try {
            this.scriptKillData.setAssignMode(String(mode == null ? '' : mode));
            return { ok: true, mode: String((this.scriptKillData.state || {}).assignMode || '') };
        } catch (_e) { return { ok: false, mode: '' }; }
    }
    gmPassOpenPoker() {
        try {
            if (this.gamesView) this.gamesView._settingsOpen = false;
            this.openPoker();
            return { ok: true };
        } catch (_e) { return { ok: false }; }
    }
}
