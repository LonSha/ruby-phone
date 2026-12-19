/* ========================================================
 * asset-app.js — [v2.61.0] 资产 App 控制器
 *
 * 消费已零转录移植的 LA 资产引擎：读写只走 createAssetStore，
 * 公开层只走 renderAssetText，结算只走 planSettlement + appendFlow。
 * 剧情日只走 TimeManager.getCurrentStoryTime 转 ISO；拿不到就不结、不推进。
 * ======================================================== */
'use strict';
import {
    defaultAssetSettings,
    categoryIds,
    categoryWordsOf,
    normalizeEraOf,
    storyTimeToIso,
    eraFromStoryTime,
    readAssetFace,
    projectAssetPanel,
    assetPromptBlock,
    applyDueFlows
} from './asset-data.js';
/* [R28-BO16] 组合面：按分类汇总 / 占比 / 未定价点名 / 流水读数 / 导出。
 *   引擎早就算好 sumNetWorth 的 unpricedCount 与 sumFlows 的三档合计，视图一处没用。 */
import {
    portfolioSelfCheck, portfolioOf, exportOf as portfolioExportOf
} from './portfolio-face.js';
import { AssetView } from './asset-view.js';
import assetStoreApi from './engine/asset-store.js';
import settlement from './engine/asset-settlement.js';
import market from './engine/asset-market.js';
import library from './engine/asset-library.js';
import core from './engine/asset-core.js';
import keysApi from './engine/asset-keys.js';
/* [R30 · 第 2 组·财务合并] 钱袋（wallet）/ 世界账本（ledger）/ 记账（accounting）不再各自占
 *   一个桌面入口，改为本 App 的四档页签（资产 / 钱袋 / 账本 / 记账）。
 *   三个模块本体原地保留、一行不删（用户硬约「功能最好不要少」）。 */
import { WalletApp } from '../wallet/wallet-app.js';
import { LedgerApp } from '../ledger/ledger-app.js';
import { AccountingApp } from '../accounting/accounting-app.js';
/* [R30 · 第 9 组·财务续篇] 商城（shop）与存钱罐（piggy）同样不再各占一个桌面入口，
 *   改挂本 App 的后两档页签（资产 / 钱袋 / 账本 / 记账 / 商城 / 存钱罐）。
 *   两个模块本体原地保留、一行不删（用户硬约「功能最好不要少」）。 */
import { ShopApp } from '../shop/shop-app.js';
import { PiggyApp } from '../piggy/piggy-app.js';
import {
    ensureMergedAppAssets, hostTabBarHtml, bindHostTabBar, mergedAppShell
} from '../../config/app-merge-host.js';
/* [R30 · 第 21 组] 两本案头账：旅行记账 / 事务台（本体与视图一行未改，走代理 shell）。 */
import { TraveldeskApp } from '../traveldesk/traveldesk-app.js';
import { AffairsApp } from '../affairs/affairs-app.js';
/* 宿主页签表（顺序即界面顺序）。
 * [R30 · 第 9 组] 财务续篇：第二组之后又收了两档（商城 / 存钱罐），六档一行。 */
const ASSET_HOST_TABS = [
    { id: 'asset', label: '资产' },
    { id: 'wallet', label: '钱袋' },
    { id: 'ledger', label: '账本' },
    { id: 'accounting', label: '记账' },
    { id: 'shop', label: '商城' },
    { id: 'piggy', label: '存钱罐' },
    /* [R30 · 第 21 组] 两本案头账 */
    { id: 'traveldesk', label: '旅行记账' },
    { id: 'affairs', label: '事务台' }
];

const SETTINGS_KEY = 'asset_settings_v1';
const STORE_KEYS = [
    '__la_asset_config_v1',
    '__la_asset_ledger_v1',
    '__la_asset_market_v1',
    '__la_asset_extract_v1',
    '__la_asset_snapshots_v1',
    '__la_asset_projection_v1',
    '__la_asset_market_override_v1'
];

function parseMaybe(v) {
    if (typeof v !== 'string') return v;
    const s = v.trim();
    if (!s) return v;
    if (s[0] !== '{' && s[0] !== '[') return v;
    try { return JSON.parse(s); } catch (_e) { return v; }
}

export function makeHost(storage) {
    return {
        getVariables() {
            const out = {};
            for (let i = 0; i < STORE_KEYS.length; i++) {
                const k = STORE_KEYS[i];
                let v;
                try { v = storage && storage.get ? storage.get(k) : undefined; } catch (_e) { v = undefined; }
                if (v === undefined || v === null) continue;
                out[k] = parseMaybe(v);
            }
            return out;
        },
        insertOrAssignVariables(patch) {
            const p = patch && typeof patch === 'object' ? patch : {};
            const ks = Object.keys(p);
            for (let i = 0; i < ks.length; i++) {
                try { storage && storage.set && storage.set(ks[i], p[ks[i]]); } catch (_e) { return false; }
            }
            return true;
        },
        updateVariablesWith(fn, _o) {
            try {
                const cur = this.getVariables();
                const next = typeof fn === 'function' ? fn(cur) : cur;
                const p = next && typeof next === 'object' ? next : {};
                const ks = Object.keys(p);
                for (let i = 0; i < ks.length; i++) {
                    storage && storage.set && storage.set(ks[i], p[ks[i]]);
                }
                return true;
            } catch (_e) { return false; }
        }
    };
}

function pricedKeyOf(cat) {
    try {
        const list = core && core.BUILTIN_CATEGORIES ? core.BUILTIN_CATEGORIES : [];
        const hit = list.filter((c) => c && c.id === cat)[0];
        const fields = hit && Array.isArray(hit.fields) ? hit.fields : [];
        const priced = fields.filter((f) => f && f.sum === true)[0];
        return priced && priced.key ? String(priced.key) : '';
    } catch (_e) { return ''; }
}

function templateOf(cat) {
    try {
        const list = core && core.BUILTIN_CATEGORIES ? core.BUILTIN_CATEGORIES : [];
        return list.filter((c) => c && c.id === cat)[0] || null;
    } catch (_e) { return null; }
}

function nextEntryId(ledger) {
    let n = 0;
    const actors = ledger && ledger.actors && typeof ledger.actors === 'object' ? ledger.actors : {};
    const ks = Object.keys(actors);
    for (let i = 0; i < ks.length; i++) {
        const b = actors[ks[i]] || {};
        n += Array.isArray(b.entries) ? b.entries.length : 0;
    }
    return 'ae_' + String(n + 1);
}

function copyActors(actors) {
    const src = actors && typeof actors === 'object' ? actors : {};
    const out = {};
    const ks = Object.keys(src);
    for (let i = 0; i < ks.length; i++) {
        const k = ks[i];
        const b = src[k] && typeof src[k] === 'object' ? src[k] : {};
        const bucket = {
            entries: Array.isArray(b.entries) ? b.entries.slice() : [],
            flows: Array.isArray(b.flows) ? b.flows.slice() : []
        };
        if (keysApi && typeof keysApi.setKey === 'function') keysApi.setKey(out, k, bucket);
        else out[k] = bucket;
    }
    return out;
}

export class AssetApp {
    constructor(phoneShell, storage) {
        this.phoneShell = phoneShell;
        this.storage = storage;
        this.view = new AssetView(this);
        this._store = null;
        this._hooked = false;
        /* [R30 · 第 2 组] 当前页签（缺省=资产自己）与三个被并进来的 App 实例（懒建）。 */
        this._hostTab = 'asset';
        this._walletApp = null;
        this._ledgerApp = null;
        this._accountingApp = null;
        /* [R30 · 第 9 组] 财务续篇：商城 / 存钱罐两档的懒建槽位。 */
        this._shopApp = null;
        this._piggyApp = null;
        /* [R30 · 第 21 组] 两本案头账的懒建槽位 + 代理挂载现场。 */
        this._traveldeskApp = null;
        this._affairsApp = null;
        this._proxyTarget = null;
        this._subShell = mergedAppShell(this.phoneShell, () => this._proxyTarget);
        /* [R28-BO16] 构造期就把组合面自检跑一遍：面坏了要当场知道，不是等用户点开才怪。 */
        this._portfolioSurface = portfolioSelfCheck();
        this._initHook();
    }

    getSettings() {
        try {
            const raw = this.storage && this.storage.get ? this.storage.get(SETTINGS_KEY, null) : null;
            const obj = raw ? (typeof raw === 'string' ? JSON.parse(raw) : raw) : {};
            return Object.assign({}, defaultAssetSettings(), obj && typeof obj === 'object' ? obj : {});
        } catch (_e) { return defaultAssetSettings(); }
    }

    saveSettings(patch) {
        try {
            const next = Object.assign({}, this.getSettings(), patch || {});
            if (this.storage && this.storage.set) this.storage.set(SETTINGS_KEY, JSON.stringify(next), false);
            return next;
        } catch (_e) { return this.getSettings(); }
    }

    _win() {
        try { return (typeof window !== 'undefined') ? window : globalThis; } catch (_e) { return globalThis; }
    }

    store() {
        if (this._store) return this._store;
        const factory = assetStoreApi && assetStoreApi.createAssetStore;
        this._store = typeof factory === 'function' ? factory({ host: makeHost(this.storage) }) : null;
        return this._store;
    }

    categoryIds() { return categoryIds(); }

    _story() {
        try {
            const tm = this._win().VirtualPhone && this._win().VirtualPhone.timeManager;
            return tm && typeof tm.getCurrentStoryTime === 'function' ? tm.getCurrentStoryTime() : null;
        } catch (_e) { return null; }
    }

    todayIso() { return storyTimeToIso(this._story()); }

    era() {
        const s = this.getSettings();
        const forced = normalizeEraOf(s.era);
        if (s.era && (s.era === 'modern' || s.era === 'ancient' || s.era === 'xianxia')) return forced;
        return eraFromStoryTime(this._story(), forced);
    }

    _actorKey() {
        try {
            const ctx = this._win().SillyTavern && this._win().SillyTavern.getContext && this._win().SillyTavern.getContext();
            const name = (ctx && ctx.characters && ctx.characterId !== undefined && ctx.characters[ctx.characterId] && ctx.characters[ctx.characterId].name)
                || (ctx && ctx.name2)
                || '';
            const t = String(name || '').trim();
            return t || '主角';
        } catch (_e) { return '主角'; }
    }

    probe() {
        const st = this.store();
        if (!st) return { hasConfig: false, enabled: false, ledger: null };
        let hasConfig = false;
        let enabled = false;
        let ledger = null;
        try { hasConfig = !!st.hasConfig(); } catch (_e) { hasConfig = false; }
        try { enabled = !!st.isEnabled(); } catch (_e) { enabled = false; }
        try { ledger = st.readLedger(); } catch (_e) { ledger = null; }
        return { hasConfig: hasConfig, enabled: enabled, ledger: ledger };
    }

    assetFace() {
        return readAssetFace(this.probe());
    }

    projection() {
        const face = this.assetFace();
        const era = this.era();
        const names = {};
        const actors = face.ledger && face.ledger.actors ? face.ledger.actors : {};
        const ks = Object.keys(actors);
        for (let i = 0; i < ks.length; i++) names[ks[i]] = ks[i];
        const proj = projectAssetPanel(face.ledger, { era: era, names: names });
        return {
            face: face,
            proj: proj,
            today: this.todayIso(),
            era: era,
            settings: this.getSettings(),
            actorKey: this._actorKey(),
            cats: this.categoryIds()
        };
    }

    /** [R28-BO16] 组合读数：全账按分类摊开，带占比、未定价点名、每角色流水。 */
    portfolioReadings() {
        const face = this.assetFace();
        const era = this.era();
        const cats = categoryWordsOf(era);
        const actors = face.ledger && face.ledger.actors ? face.ledger.actors : {};
        const names = {};
        const ks = Object.keys(actors);
        for (let i = 0; i < ks.length; i++) names[ks[i]] = ks[i];
        const p = portfolioOf(face.ledger, { cats: cats, names: names });
        return Object.assign({}, p, { face: face.reason, era: era, cats: cats, surface: this._portfolioSurface });
    }
    /** [R28-BO16] 导出组合：坏档如实回 ok:false，不拿空表冒充「你没有资产」。 */
    exportPortfolio() {
        const face = this.assetFace();
        const era = this.era();
        const cats = categoryWordsOf(era);
        const actors = face.ledger && face.ledger.actors ? face.ledger.actors : {};
        const names = {};
        const ks = Object.keys(actors);
        for (let i = 0; i < ks.length; i++) names[ks[i]] = ks[i];
        const r = portfolioExportOf(face.ledger, { cats: cats, names: names });
        return Object.assign({}, r, { face: face.reason });
    }

    summaryLine() {
        try {
            const pkg = this.projection();
            if (pkg.face.reason !== 'ready' && pkg.face.reason !== 'empty') return pkg.face.reason;
            return String(pkg.proj.actorCount) + ' / ' + String(pkg.today || '');
        } catch (_e) { return ''; }
    }

    promptBlock() {
        try {
            const s = this.getSettings();
            if (!s.injectToPrompt) return '';
            const face = this.assetFace();
            if (face.reason !== 'ready') return '';
            const names = {};
            const actors = face.ledger && face.ledger.actors ? face.ledger.actors : {};
            const ks = Object.keys(actors);
            for (let i = 0; i < ks.length; i++) names[ks[i]] = ks[i];
            const block = assetPromptBlock(face.ledger, { era: this.era(), names: names, injectToPrompt: true });
            /* [v18 · 业务引擎接入] asset-extract-spec 是同一件事的**「读回来」那一半**：
             *   它不渲染账本，而是给模型一份「怎样从正文里抽取资产事实」的规范
             *   （字段上限、分类、notFound 兜底）。此前全仓零消费 —— 账本能写不能读。
             *   接法：注入块之后追加抽取规范，让模型既能看见账本、也知道怎么回填。
             *   规范缺失/抛错时返回原块，绝不因为引擎故障让资产块整个消失。 */
            try {
                const dh = window.VirtualPhone?._domainHandle;
                const spec = dh?.getAssetExtractSpec?.();
                const prompt = spec && typeof spec.prompt === 'string' ? spec.prompt.trim() : '';
                if (prompt) {
                    if (window.VirtualPhone) window.VirtualPhone._assetSpecRead = { at: Date.now(), era: spec.era || null, fieldCount: spec.fieldCount || 0 };
                    return block + '\n' + prompt;
                }
            } catch (_e2) { /* 规范缺席：只给账本块 */ }
            return block;
        } catch (_e) { return ''; }
    }

    onboard(enabledList) {
        const st = this.store();
        if (!st) return false;
        const cats = Array.isArray(enabledList) && enabledList.length ? enabledList : this.categoryIds();
        const today = this.todayIso();
        const ok = st.writeConfig({ onboarded: true, onboardedAt: today, enabledCategories: cats });
        if (ok && today) {
            const s = this.getSettings();
            if (!s.lastSettleAt) this.saveSettings({ lastSettleAt: today });
        }
        return ok;
    }

    addEntry(input) {
        const st = this.store();
        if (!st || !st.isEnabled()) return { ok: false, error: 'off' };
        const i = input && typeof input === 'object' ? input : {};
        const actorKey = String(i.actorKey || this._actorKey()).trim();
        const cat = String(i.cat || 'liquid').trim();
        const label = String(i.label || '').trim();
        const rawAmt = i.amount;
        const amount = (rawAmt === '' || rawAmt == null) ? NaN : Number(rawAmt);
        if (!actorKey) return { ok: false, error: 'actor' };
        const ledger = st.readLedger();
        const id = core && typeof core.createEntryId === 'function'
            ? (core.createEntryId(i.id) || nextEntryId(ledger))
            : nextEntryId(ledger);
        const pk = pricedKeyOf(cat);
        const state = {};
        if (pk && Number.isFinite(amount)) state[pk] = amount;
        const item = core && typeof core.createEntry === 'function'
            ? core.createEntry({ id: id, cat: cat, label: label, ownerKey: actorKey, state: state, template: templateOf(cat) })
            : null;
        if (!item) return { ok: false, error: 'create' };
        const actors = copyActors(ledger.actors);
        if (!actors[actorKey]) {
            if (keysApi && typeof keysApi.setKey === 'function') keysApi.setKey(actors, actorKey, { entries: [], flows: [] });
            else actors[actorKey] = { entries: [], flows: [] };
        }
        actors[actorKey].entries.push(item);
        const ok = st.writeLedger({ actors: actors });
        return { ok: !!ok, item: item };
    }

    settleNow() {
        const st = this.store();
        if (!st || !st.isEnabled()) return { ok: false, skipped: true, reason: 'off' };
        const today = this.todayIso();
        const era = this.era();
        const s = this.getSettings();
        let lastAt = String(s.lastSettleAt || '').trim();
        if (today && !lastAt) {
            this.saveSettings({ lastSettleAt: today });
            lastAt = today;
        }
        const ledger = st.readLedger();
        const plan = settlement && typeof settlement.planSettlement === 'function'
            ? settlement.planSettlement(ledger, {
                today: today,
                lastAt: lastAt,
                era: era,
                sourceState: s.sourceState
            })
            : { due: [], skipped: true, reason: '', flowWatermarks: [] };
        if (!today) return { ok: false, skipped: true, reason: plan.reason || '', plan: plan };
        if (plan.skipped) return { ok: false, skipped: true, reason: plan.reason || '', plan: plan };
        const applied = applyDueFlows(ledger, plan.due, today);
        if (applied.ledger) st.writeLedger(applied.ledger);
        const nextState = Object.assign({}, s.sourceState && typeof s.sourceState === 'object' ? s.sourceState : {});
        const marks = Array.isArray(plan.flowWatermarks) ? plan.flowWatermarks : [];
        for (let i = 0; i < marks.length; i++) {
            const w = marks[i] || {};
            if (w.advance === false) continue;
            if (!w.flowIdentity) continue;
            nextState[w.flowIdentity] = { anchor: w.anchor, through: w.through };
        }
        this.saveSettings({ lastSettleAt: today, sourceState: nextState });
        this._advanceMarket(today);
        return { ok: true, skipped: false, applied: applied.applied.length, blocked: applied.blocked.length, plan: plan };
    }

    _advanceMarket(today) {
        try {
            if (!today) return;
            const st = this.store();
            if (!st) return;
            const lib = library && typeof library.resolveLibrary === 'function'
                ? library.resolveLibrary({ chatOverride: st.readMarketOverride && st.readMarketOverride() })
                : { entries: [] };
            const r = market && typeof market.advanceMarket === 'function'
                ? market.advanceMarket(st.readMarket() || {}, { today: today, base: lib.entries })
                : { skipped: true };
            if (r && r.skipped !== true && r.state) st.writeMarket(r.state);
        } catch (_e) { /* 行情推进失败不挫面板 */ }
    }

    _initHook() {
        if (this._hooked) return;
        try {
            const ctx = this._win().SillyTavern && this._win().SillyTavern.getContext && this._win().SillyTavern.getContext();
            const es = ctx && ctx.eventSource;
            const et = ctx && ctx.event_types;
            if (!es || !et || !et.GENERATE_BEFORE_COMBINE_PROMPTS) return;
            es.on(et.GENERATE_BEFORE_COMBINE_PROMPTS, (payload) => {
                try {
                    if (!payload || !Array.isArray(payload.prompt)) return;
                    const block = this.promptBlock();
                    if (block) payload.prompt.push({ role: 'system', content: block });
                } catch (_e) { /* 静默 */ }
            });
            this._hooked = true;
        } catch (_e) { /* 无事件源 */ }
    }

    onChatChanged() {
        this._store = null;
        /* [R30 · 第 2 组] 三个被并的 App 各有自己的 onChatChanged（重绑表按 key 直接调）；
         *   这里连实例一起丢，下次点页签重建，防「清过了又被旧实例画回来」。 */
        this._walletApp = null;
        this._ledgerApp = null;
        this._accountingApp = null;
        /* [R30 · 第 9 组] 财务续篇：商城 / 存钱罐两档的懒建槽位。 */
        this._shopApp = null;
        this._piggyApp = null;
        this._traveldeskApp = null;
        this._affairsApp = null;
        try {
            if (typeof window !== 'undefined' && window.VirtualPhone) {
                window.VirtualPhone.walletApp = null;
                window.VirtualPhone.ledgerApp = null;
                window.VirtualPhone.accountingApp = null;
                window.VirtualPhone.shopApp = null;
                window.VirtualPhone.piggyApp = null;
                window.VirtualPhone.traveldeskApp = null;
                window.VirtualPhone.affairsApp = null;
            }
        } catch (_e) { /* 无 window 时无事可做 */ }
    }

    /* [R30 · 第 2 组] 页签投递口：index.js 的别名重定向把 wallet/ledger/accounting 改写成
     *   { appId: 'asset', tab: <同上> }（真源 config/app-merge-aliases.js）。
     *   口径按 config/app-open-detail.js：先 setTab 再 render。 */
    setTab(tab) {
        const t = String(tab || '');
        /* [R30 · 第 2 组] 白名单内联成字符串数组：tests/system-v3650 B 组按 shape 'array'
         *   从 setTab 窗口里抽「第一个带引号的方括号组」，与 config/tab-source.js 的 asset
         *   行逐条对账（投了必须到）。改这里要同步那张表，判据会看守。 */
        const ok = ['asset', 'wallet', 'ledger', 'accounting', 'shop', 'piggy', 'traveldesk', 'affairs'];
        if (!ok.includes(t)) return;
        this._hostTab = t;
    }
    /* 三个被并进来的 App 仍要挂在 window.VirtualPhone.<key> 上：换会话重绑表
     *   （index.js 的 ST_PHONE_REBIND_APP_KEYS）按 key 找它们并调 onChatChanged()。 */
    _ensureSubApps() {
        if (!this._walletApp) {
            this._walletApp = (typeof window !== 'undefined' && window.VirtualPhone)
                ? (window.VirtualPhone.walletApp = new WalletApp(this.phoneShell, this.storage))
                : new WalletApp(this.phoneShell, this.storage);
        }
        if (!this._ledgerApp) {
            this._ledgerApp = (typeof window !== 'undefined' && window.VirtualPhone)
                ? (window.VirtualPhone.ledgerApp = new LedgerApp(this.phoneShell, this.storage))
                : new LedgerApp(this.phoneShell, this.storage);
        }
        if (!this._accountingApp) {
            this._accountingApp = (typeof window !== 'undefined' && window.VirtualPhone)
                ? (window.VirtualPhone.accountingApp = new AccountingApp(this.phoneShell, this.storage))
                : new AccountingApp(this.phoneShell, this.storage);
        }
        /* [R30 · 第 9 组] 商城 / 存钱罐：键名与换会话重绑表一致（shopApp / piggyApp）。 */
        if (!this._shopApp) {
            this._shopApp = (typeof window !== 'undefined' && window.VirtualPhone)
                ? (window.VirtualPhone.shopApp = new ShopApp(this.phoneShell, this.storage))
                : new ShopApp(this.phoneShell, this.storage);
        }
        if (!this._piggyApp) {
            this._piggyApp = (typeof window !== 'undefined' && window.VirtualPhone)
                ? (window.VirtualPhone.piggyApp = new PiggyApp(this.phoneShell, this.storage))
                : new PiggyApp(this.phoneShell, this.storage);
        }
        /* [R30 · 第 21 组] 两本案头账走代理 shell。 */
        const deskShell = this._subShell;
        if (!this._traveldeskApp) {
            this._traveldeskApp = (typeof window !== 'undefined' && window.VirtualPhone)
                ? (window.VirtualPhone.traveldeskApp = new TraveldeskApp(deskShell, this.storage))
                : new TraveldeskApp(deskShell, this.storage);
        }
        if (!this._affairsApp) {
            this._affairsApp = (typeof window !== 'undefined' && window.VirtualPhone)
                ? (window.VirtualPhone.affairsApp = new AffairsApp(deskShell, this.storage))
                : new AffairsApp(deskShell, this.storage);
        }
    }
    _renderHostShell(container) {
        const tab = this._hostTab || 'asset';
        container.innerHTML = '<div class="asset-hub">'
            + hostTabBarHtml(ASSET_HOST_TABS, tab)
            + '<div class="asset-hub-body" data-host-body="' + tab + '"></div>'
            + '</div>';
        bindHostTabBar(container, (id) => { this.setTab(id); this.render(); });
        const body = container.querySelector('.asset-hub-body');
        if (!body) return;
        if (tab === 'asset') { this.view.render(body); return; }
        this._ensureSubApps();
        /* 被并的 App 不再走 index.js 的 phone:openApp 通路 ⇒ v3 皮肤与 v4 样式表没人投，
         *   这里显式补投（同源同表；失败只缺外观，不拦挂载）。 */
        ensureMergedAppAssets(tab);
        const subs = {
            wallet: this._walletApp, ledger: this._ledgerApp, accounting: this._accountingApp,
            shop: this._shopApp, piggy: this._piggyApp,
            traveldesk: this._traveldeskApp, affairs: this._affairsApp
        };
        const sub = subs[tab];
        if (!sub) { this.view.render(body); return; }
        /* [R30 · 第 21 组] 两本案头账走代理 shell：挂载现场指到页签体再调 render()；
         *   前面的几档仍是 renderInto(body) 那一代写法（原样保留，不动老代码）。 */
        if (tab === 'traveldesk' || tab === 'affairs') {
            this._proxyTarget = body;
            try { sub.render(); } catch (_e) { body.textContent = '页签加载失败：' + tab; }
            return;
        }
        try { sub.render(body); } catch (_e) { body.textContent = '页签加载失败：' + tab; }
    }

render() {
        this._initHook();
        const today = this.todayIso();
        if (today) this._advanceMarket(today);
        const container = (this.phoneShell && this.phoneShell.layerHost && this.phoneShell.layerHost('asset-main')) || (this.phoneShell && this.phoneShell.screen);
        if (!container) return;
        this._renderHostShell(container);
    }
}
export default AssetApp;
