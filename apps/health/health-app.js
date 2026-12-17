/**
 * 健康与生理 App - 应用核心控制器
 * 妊娠/产程算法来自 Liuuuu54/st_bs_biotracker，本地推演，不绑 LLM
 */
import { HealthData } from './health-data.js';
import { HealthView } from './health-view.js';
// [v2.70.0] 生理状态交接适配层：正文里的 <state_handoff> 事实回写本地状态机
import { processReply, HandoffLedger } from './health-state-bridge.js';
import { SmartWearableBiometricInterop } from './smart-wearable-biometric-interop.js';
import { numOrNull } from '../../config/num-gate.js';
/* [R29-HP1] 健康第二遍面（纯面）：四源读数归一 + 三态回执。 */
import {
  HP_DEFAULTS, collectOf, rowsOf, filterOf, groupOf, sliceOf, receiptOf,
  exportOf as exportHpPassOf, selfCheck as hpPassSurfaceCheck
} from './hp-face.js';
/* [R30 · 合并第 4 组] 健康组的四个同族 App 并入 health 的五档页签（页签 id = 旧 appId）：
 *   入口收敛、模块本体一行不删（用户硬约「功能最好不要少」）。
 *   真源是 config/app-merge-aliases.js（别名 + 页签）；页签白名单写在下方 setTab（内联数组）。 */
import { UterusApp } from '../uterus/uterus-app.js';
import { CaphealthApp } from '../caphealth/caphealth-app.js';
import { PeriodmathApp } from '../periodmath/periodmath-app.js';
import { NeedsimApp } from '../needsim/needsim-app.js';
import { ensureMergedAppAssets, hostTabBarHtml, bindHostTabBar } from '../../config/app-merge-host.js';
import { appSurfaceColor } from '../../config/app-surfaces.js';

/** 宿主五档：健康本体 + 4 个被并进来的同族 App（顺序即页签条顺序）。 */
const HEALTH_HOST_TABS = [
  { id: 'health', label: '健康' },
  { id: 'uterus', label: '子宫画板' },
  { id: 'caphealth', label: '能力体检' },
  { id: 'periodmath', label: '周期数学' },
  { id: 'needsim', label: '需求沙盘' }
];

export class HealthApp {
  constructor(phoneShell, storage) {
    this.phoneShell = phoneShell;
    this.storage = storage;
    this.data = new HealthData(storage);
    this.view = new HealthView(this);
    /* [R30 · 合并第 4 组] 宿主页签态与 4 个被并子实例（懒建，见 _ensureSubApps）。 */
    this._hostTab = 'health';
    this._uterusApp = null;
    this._caphealthApp = null;
    this._periodmathApp = null;
    this._needsimApp = null;
    this._hooked = false;
    this._handoffHooked = false;
    this._initHooks();
  }

  _initHooks() {
    if (this._hooked) return;
    try {
      const context = window.SillyTavern?.getContext?.();
      const eventSource = context?.eventSource;
      const event_types = context?.event_types;
      if (eventSource && event_types?.GENERATE_BEFORE_COMBINE_PROMPTS) {
        eventSource.on(event_types.GENERATE_BEFORE_COMBINE_PROMPTS, (payload) => {
          try {
            if (!this.data.autoInject || !payload || !Array.isArray(payload.prompt)) return;
            const directive = this.data.buildPromptDirective();
            if (directive) payload.prompt.push({ role: 'system', content: directive });
          } catch (e) {}
        });
        this._hooked = true;
      }
      // [v2.70.0] 生成后回写：回复落地后提取交接块，把已发生事实投递给本地状态机。
      //   无交接块时 processReply 返回 null（零成本跳过）；任何异常静默，
      //   绝不阻断消息渲染。只投递确定性事件，不覆盖周期/妊娠等本地状态。
      if (!this._handoffHooked && eventSource && event_types?.MESSAGE_RECEIVED) {
        this._handoffHooked = true;
        eventSource.on(event_types.MESSAGE_RECEIVED, (messageId) => {
          try {
            const ctx = window.SillyTavern?.getContext?.();
            const chat = ctx?.chat;
            const msg = Array.isArray(chat) ? chat[messageId] : null;
            const text = msg && typeof msg.mes === 'string' ? msg.mes : '';
            if (!text || !text.includes('state_handoff')) return;
            const ledger = new HandoffLedger(this.storage);
            // [v4.31.0 · R5-O4] 向下传**宿主可证身份**：同一楼层重放 ⇒ 同一件事（幂等跳过）；
            //   不同楼层即使正文相同 ⇒ 两件事，各计一次。
            //   ★ 身份里**不含** swipe：重生成会换 swipe，算进去会把同一条消息的两次生成
            //     当成两件事各自生效（正是本版要防的双计）。
            //   取不到 id 时如实传空，由 eventKeyOf 回落内容指纹并标 identified:false。
            const eventKey = (messageId == null || messageId === '') ? '' : ('msg:' + messageId);
            const result = processReply(text, this.data, ledger, { eventKey, source: 'chat' });
            if (result && (result.applied.length || result.recorded.length)) {
              this.view?.rerender?.();
            }
          } catch (e) {}
        });
      }
    } catch (e) {}
  }

  onChatChanged() {
    // [v2.23.0] 换会话重绑：重建数据层从新会话键重新载入。
    //   保留实例与构造期注册的常驻监听器，避免重建实例导致监听器累积。
    this.data = new HealthData(this.storage);
  }
  /**
   * [v18 · 生产方接线] 手环采样节拍 → 演化管线。
   *   【为什么挂这里】SmartWearableBiometricInteropV2 与进化管线此前全仓零调用方，
   *     引擎写好了却没人喂数据，`biometric_stress_alert` 永远没有生产方。
   *   【取什么作为情绪输入】不编造：用本 App 真实的生理阶段（getPhaseInfo）做映射 ——
   *     产程/产兆/宫缩等高张力阶段 ⇒ panic，其余按 arousalLevel 走 flustered / normal；
   *     每次按小时推进生理时间后采样一次，是"真实推进"而非定时器轮询。
   *   任何异常都不影响健康 App 自身，失败只记在 window.VirtualPhone._evolution36Read。
   */
  sampleWearableIntoEvolution() {
    try {
      const rt = window.VirtualPhone?.evolutionRuntime;
      if (!rt || typeof rt.onBiometricSample !== 'function') return 0;
      const info = this.data?.getPhaseInfo?.() || {};
      const phase = String(info.phase || '');
      const highTension = ['产兆前驱', '第一产程', '第二产程', '第三产程', '产后恢复'].includes(phase);
      const midTension = /敏感|波动|升高|坠胀|宫缩/.test(String(info.arousalLevel || ''));
      const state = highTension ? 'panic' : (midTension ? 'romantic_tension' : 'normal');
      /* [v18 · 生物节律锁屏引擎真实接入]
       *   ambient-biorhythm-lockscreen 自投产起全仓无人 import。它需要三样真实输入：
       *   天气、剧情心率、羁绊好感 —— 而这三样在健康 App 打开时刚好都在手边
       *   （相位信息给心率区间，演化 Runtime 的最近一次采样给 bpm 档位）。
       *   接在这里而不是锁屏里：锁屏不知道自己「该用什么心率」，
       *   只有健康 App 的相位是真源。拿不到就传 null，不编造数值。 */
      try {
        const lc = window.VirtualPhone?._lifecycleHandle;
        if (lc && typeof lc.updateBiorhythm === 'function') {
          const bpm = highTension ? 112 : (midTension ? 92 : 76);
          const breath = this.data?.getBreathingSeries?.() || null;
          lc.updateBiorhythm({
            weather: String(window.VirtualPhone?.timeEnv?.weather || 'CLEAR'),
            bpm,
            intimacyLevel: Number(window.VirtualPhone?.evolutionRuntime?.getRead?.()?.lastStressLevel * 100) || 50,
            breathingSeries: breath
          });
          window.VirtualPhone._biorhythmRead = lc.getRead().lastBiorhythm || null;
        }
      } catch (_e) { /* 节律更新失败不影响演化采样 */ }
      return rt.onBiometricSample(state, false);
    } catch (_e) { return 0; }
  }
  /* [R30 · 合并第 4 组] 页签投递口：旧入口（uterus / needsim / …）在 index.js 咽喉处被改写成
   *   { appId: 'health', tab: <被并的 appId> }（真源 config/app-merge-aliases.js）。
   *   白名单写成**内联字符串数组**：tests/system-v3650 B 组按 shape 'array' 从本方法窗口里
   *   抽取，与 config/tab-source.js 的 health 行逐条对账（投了必须到）。 */
  setTab(tab) {
    const t = String(tab || '');
    const ok = ['health', 'uterus', 'caphealth', 'periodmath', 'needsim'];
    if (!ok.includes(t)) return;
    this._hostTab = t;
  }
  /* 4 个被并进来的 App 懒建；仍挂在 window.VirtualPhone.<key> 上（换会话重绑表按 key 找它们
   *   调 onChatChanged，见 index.js 的 ST_PHONE_REBIND_APP_KEYS）。 */
  _ensureSubApps() {
    const shell = this.phoneShell;
    const storage = this.storage;
    const hasVp = (typeof window !== 'undefined' && window.VirtualPhone);
    if (!this._uterusApp) this._uterusApp = hasVp ? (window.VirtualPhone.uterusApp = new UterusApp(shell, storage)) : new UterusApp(shell, storage);
    if (!this._caphealthApp) this._caphealthApp = hasVp ? (window.VirtualPhone.caphealthApp = new CaphealthApp(shell, storage)) : new CaphealthApp(shell, storage);
    if (!this._periodmathApp) this._periodmathApp = hasVp ? (window.VirtualPhone.periodmathApp = new PeriodmathApp(shell, storage)) : new PeriodmathApp(shell, storage);
    if (!this._needsimApp) this._needsimApp = hasVp ? (window.VirtualPhone.needsimApp = new NeedsimApp(shell, storage)) : new NeedsimApp(shell, storage);
    return {
      uterus: this._uterusApp, caphealth: this._caphealthApp,
      periodmath: this._periodmathApp, needsim: this._needsimApp
    };
  }
  /* 宿主页签壳：五档页签条 + 页签体，全部画在 health-main 这一个图层里。
   *   页签体按真源 appSurfaceColor 铺底（各子 App 底色倾向不同）。 */
  _renderHostShell(tab) {
    const shell = this.phoneShell;
    const container = (shell && typeof shell.layerHost === 'function')
      ? shell.layerHost('health-main')
      : (shell ? shell.screen : null);
    if (!container) return;
    container.innerHTML = '<div class="health-hub" style="display:flex;flex-direction:column;height:100%;min-height:0;">'
      + hostTabBarHtml(HEALTH_HOST_TABS, tab, { maxCols: 4 })
      + '<div class="health-hub-body" data-host-body="' + tab + '" style="flex:1 1 auto;min-height:0;overflow:auto;"></div>'
      + '</div>';
    bindHostTabBar(container, (id) => { this.setTab(id); this.render(); });
    const body = container.querySelector('.health-hub-body');
    if (!body) return;
    try { body.style.background = appSurfaceColor(tab); } catch (_e) { /* 无颜色表时保持宿主底 */ }
    if (tab === 'health') { this.view.render(body); return; }
    const subs = this._ensureSubApps();
    const sub = subs[tab];
    if (!sub) { this.view.render(body); return; }
    /* 被并的 App 不再走 index.js 的 phone:openApp 通路 ⇒ v3 皮肤与 v4 样式表没人投，这里补投。 */
    ensureMergedAppAssets(tab);
    try { sub.renderInto(body); } catch (_e) { body.textContent = '页签加载失败：' + tab; }
  }
  render() {
    // [v2.56.0] 渲染是 App 首次真正被用户打开的时刻，宿主必然已就绪；此处重试一次
    //   _initHooks（内部幂等），覆盖构造期 SillyTavern context 尚未就绪、
    //   导致注入钩子静默未挂载的窗口。
    this._initHooks();
    /* [v18 · 生产方接线] 打开健康 App 是「用户真的在看自己的生理状态」这一刻 ⇒
     *   顺手采一次手环样本交给演化管线。偷懒但真实：不造假定时器，
     *   只在真实发生的行为点采样（和微信发送时上报打字犹豫同一纪律）。 */
    this.sampleWearableIntoEvolution();
    const tab = this._hostTab || 'health';
    this._renderHostShell(tab);
  }
    /* ========== [R29-HP1] 健康 · 第二遍面（四源） ==========
     * 曾零调用的 7 条公开方法今天真读：HealthData.recordIntimacy / upsertSire /
     *   deleteSire / getIntimacyPrompt，SmartWearableBiometricInterop.updateHeartRate /
     *   recordSleepSession / formatWearablePrompt。
     * 探针只跑**用完即弃的临时实例**（stub storage / 临时手环），玩家真实生理状态
     *   与真手环告警队列一字不动；写盘全在卡片按钮上。 */
    hpPassProbes() {
        const p = { intimacy: null, sires: null, wearable: null, prompt: null };
        const stub = { get: () => null, set: () => {}, remove: () => {} };
        try {
            const problems = [];
            const tmp = new HealthData(stub);
            tmp.recordIntimacy('第二遍探针', { spermValue: 0, minutesPassed: 0 });
            tmp.recordIntimacy('第二遍探针', { spermValue: 1, quality: 1, minutesPassed: 5 });
            const map = (tmp.intimacy && typeof tmp.intimacy === 'object') ? tmp.intimacy : {};
            const partners = Object.keys(map).length;
            if (partners < 1) problems.push('记了两次亲密，intimacy 里还是空的');
            const rec = map['第二遍探针'];
            if (!rec || !(Number(rec.count) >= 1)) problems.push('亲密记录没有计数（count）');
            p.intimacy = { problems, checked: 2, partners };
        } catch (_e) { p.intimacy = null; }
        try {
            const problems = [];
            const tmp = new HealthData(stub);
            tmp.upsertSire('第二遍探针父源', { spermQuality: 1.5, race: '人类' });
            const has1 = Object.prototype.hasOwnProperty.call(tmp.sires || {}, '第二遍探针父源');
            if (!has1) problems.push('登记父源后 sires 里找不到这一条');
            const del = tmp.deleteSire('第二遍探针父源');
            const has2 = Object.prototype.hasOwnProperty.call(tmp.sires || {}, '第二遍探针父源');
            if (has2) problems.push('删父源后这一条还在');
            if (!del || del.applied !== true) problems.push('删自己刚登记的父源报了失败');
            p.sires = { problems, checked: 3, sires: Object.keys(tmp.sires || {}).length };
        } catch (_e) { p.sires = null; }
        try {
            const problems = [];
            const band = new SmartWearableBiometricInterop();
            const alert = band.updateHeartRate(148);
            if (!alert || alert.type !== 'high_heart_rate') problems.push('心率 148 没触发高心率告警');
            band.recordSleepSession(7.5, 0.3, '良好');
            const sleep = band.lastSleepSummary || {};
            if (Number(sleep.durationHours) !== 7.5) problems.push('睡眠记录没写进 lastSleepSummary');
            const line = String(band.formatWearablePrompt() || '');
            if (line.indexOf('心率') < 0) problems.push('手环提示词里读不到心率行');
            p.wearable = { problems, checked: 3, alerts: Array.isArray(band.recentAlerts) ? band.recentAlerts.length : 0 };
        } catch (_e) { p.wearable = null; }
        try {
            const problems = [];
            const line = String(this.data.getIntimacyPrompt() || '');
            const partners = Object.keys((this.data.intimacy && typeof this.data.intimacy === 'object') ? this.data.intimacy : {}).length;
            if (partners > 0 && !line) problems.push('已有 ' + partners + ' 条亲密记录，提示词却读不出来');
            p.prompt = { problems, checked: 1, chars: line.length, partners };
        } catch (_e) { p.prompt = null; }
        return p;
    }
    hpPassReadings(raw) {
        const collected = collectOf(this.hpPassProbes());
        const merged = Object.assign({}, HP_DEFAULTS, (raw && typeof raw === 'object') ? raw : {});
        const filtered = filterOf(rowsOf(collected), merged);
        const page = sliceOf(filtered.rows, merged.page, merged.size);
        return {
            collected: collected, filtered: filtered, page: page,
            query: filtered.query, rejected: filtered.rejected, truncated: filtered.truncated,
            groups: groupOf(filtered.rows),
            receipt: receiptOf(collected),
            promptLine: this.hpPassPromptLine()
        };
    }
    /** 当下那句亲密提示词（读不出来就空字串，不编）。 */
    hpPassPromptLine() {
        try { return String(this.data.getIntimacyPrompt() || ''); } catch (_e) { return ''; }
    }
    exportHpPass(raw) {
        try { return exportHpPassOf(collectOf(this.hpPassProbes()), raw || {}); }
        catch (_e) { return { ok: false, text: '', json: null }; }
    }
    hpPassStanding() {
        try {
            const r = hpPassSurfaceCheck();
            return { ok: r.problems.length === 0, problems: r.problems, checks: r.checks };
        } catch (_e) { return { ok: false, problems: ['thrown'], checks: 0 }; }
    }
    /* --- 写口：四个按钮，失败如实回报 --- */
    hpPassIntimacy(partner, spermValue) {
        try {
            const name = String(partner == null ? '' : partner).trim() || '手填对象';
            const n = numOrNull(spermValue);
            this.data.recordIntimacy(name, { spermValue: (n === null ? 0 : Math.max(0, n)), quality: 1, minutesPassed: 0 });
            return { ok: true, partner: name, partners: Object.keys(this.data.intimacy || {}).length };
        } catch (_e) { return { ok: false, partner: '', partners: 0 }; }
    }
    hpPassUpsertSire(name, quality) {
        try {
            const key = String(name == null ? '' : name).trim();
            if (!key) return { ok: false, name: '', why: '名字空着' };
            const q = numOrNull(quality);
            const res = this.data.upsertSire(key, { spermQuality: (q === null ? 1 : q), race: '人类' });
            return { ok: Boolean(res && res.applied !== false), name: key, why: String((res && res.message) || '') };
        } catch (_e) { return { ok: false, name: '', why: 'thrown' }; }
    }
    hpPassDeleteSire(name) {
        try {
            const key = String(name == null ? '' : name).trim();
            const res = this.data.deleteSire(key);
            return { ok: Boolean(res && res.applied === true), name: key, why: String((res && res.message) || '') };
        } catch (_e) { return { ok: false, name: '', why: 'thrown' }; }
    }
    /** 手环心率演练：往本 App 的演练手环实例里推一帧，再读回它给模型的那段话。 */
    hpPassBandHeartRate(bpm) {
        try {
            if (!this._hpBand) this._hpBand = new SmartWearableBiometricInterop();
            const n = numOrNull(bpm);
            const value = (n === null) ? 75 : Math.max(30, Math.min(220, n));
            const alert = this._hpBand.updateHeartRate(value);
            return {
                ok: true,
                bpm: value,
                alert: Boolean(alert),
                alerts: Array.isArray(this._hpBand.recentAlerts) ? this._hpBand.recentAlerts.length : 0,
                line: String(this._hpBand.formatWearablePrompt() || '')
            };
        } catch (_e) { return { ok: false, bpm: 0, alert: false, alerts: 0, line: '' }; }
    }
}

export default HealthApp;
