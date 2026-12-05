/**
 * 锁屏 [v2.16.0 升级]
 * 交互参考 ovo066/kktest LockScreen：上滑解锁，显示时间/日期/电量。
 *
 * v2.16.0 新增（系统层补强的一部分）：
 *  - 时段问候（凌晨/早上/中午/下午/傍晚/深夜）
 *  - 通知速览：读取通知中心落账层（sys_notifs），锁屏即可见最近 5 条未读，
 *    轻点整块跳转通知中心。此前通知一闪即逝，锁屏是唯一能「回看」的入口。
 *  - 音乐卡：正在播放时展示曲目（与 MusicApp 真实联动）。
 * 全部为可选能力：通知层/音乐层缺失时自动降级为原锁屏，不抛异常。
 */

import { currentTrack as _currentTrack } from '../config/system-controls.js';
/* [v4.88.0] 时钟轮询的静止退避（缝自 jiangxi1129/gaze）。纯函数内核：
 *   本文件只持有 streak/interval 两个读数并按裁决自调度，不自己算倍率。 */
import { judgeGazeTick, initialGazeState } from '../config/gaze-backoff.js';
import { ImeDraftGuardian } from './ime-draft-guardian.js';
import { AmbientCallSimulator } from './ambient-call-simulator.js';
import { todayCardFace, TODAY_LABELS, TODAY_EMPTY_TEXT, TODAY_ABSENT_TEXT } from '../config/lock-today.js';

function _esc(s) {
    return String(s ?? '')
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/\u0022/g, '&#34;').replace(/'/g, '&#39;');
}

export class LockScreen {
  constructor(phoneShell) {
    this.phoneShell = phoneShell;
    this.locked = false;
    this._root = null;
    this._startY = 0;
    this._dragging = false;
    this._clockTimer = null;
  }

  isLocked() {
    return this.locked;
  }

  lock() {
    if (this.locked) return;
    this.locked = true;
    this.render();
    /* [v18 · 动态岛/隐私罩引擎真实接入]
     *   dynamic-island-lockscreen-glance 与 screen-privacy-cloak-engine 自投产起
     *   全仓无人 import。锁屏是它们**唯一正确的家**：
     *   - 锁上时若处在「镜头旁有人」的状态，隐私罩该遮蔽真实通知内容；
     *   - 动态岛该切到未解锁态（只显示遮罩后的摘要，不漏原文）。
     *   这里是真实动作（用户按了锁屏），不是定时器。 */
    try {
      const lc = window.VirtualPhone?._lifecycleHandle;
      if (lc) {
        lc.engine?.dynamicIsland?.setUnlockState?.(false);
        /* 有敏感通知滞留时自动上隐私罩：判据是「当前有未读且处于锁屏」，
         *   不猜「旁边有没有人」——那是外部传感器的事，宿主不负责编。 */
        const unread = Number(window.VirtualPhone?.totalNotifications) || 0;
        if (unread > 0) {
          lc.engine?.privacyCloak?.activateCloak?.('DISGUISE_CLOCK');
          window.VirtualPhone._privacyRead = lc.engine?.privacyCloak?.getState?.() || null;
        }
        if (lc.read && lc.read.calls) lc.read.calls.island += 1;
        lc.expose?.();
      }
    } catch (_e) { /* 隐私罩失败不得阻止锁屏 */ }
    /* [v18 · 业务引擎接入] 锁屏 = 两个业务引擎的真实时机：
     *   ambient-lockscreen-wallpaper-engine 按当前时刻+电量推导壁纸主题（夜间自动变暗）
     *   duress-privacy-vault-disguise 的伪装空间状态需要随锁屏复位
     *   这两件事与上面的隐私罩互不替代（一个是视觉、一个是空间），必须都做。 */
    try {
      const dh = window.VirtualPhone?._domainHandle;
      if (dh) {
        const now = new Date();
        const wp = dh.deriveWallpaper?.(now.getHours() * 60 + now.getMinutes(),
          Number(window.VirtualPhone?.batteryLevel) || 80);
        if (wp) window.VirtualPhone._wallpaperRead = wp;
      }
    } catch (_e) { /* 壁纸推导失败不得阻止锁屏 */ }
  }

  unlock() {
    this.locked = false;
    this._clearClock();
    this._root?.remove();
    this._root = null;
    this.phoneShell?.container?.classList.remove('screen-off');
    /* [v18 · 解锁：撤掉隐私罩、动态岛转已解锁，并把锁屏摘要留痕】
     *   摘要由引擎自己按遮罩规则生成（它才知道哪些内容算隐私），
     *   宿主只负责把结果接到读数面，供诊断面板与回归断言使用。 */
    try {
      const lc = window.VirtualPhone?._lifecycleHandle;
      if (lc) {
        lc.engine?.dynamicIsland?.setUnlockState?.(true);
        lc.engine?.privacyCloak?.deactivateCloak?.();
        const prompt = lc.engine?.dynamicIsland?.formatLockscreenPrompt?.();
        window.VirtualPhone._lockscreenRead = {
          at: Date.now(),
          prompt: prompt ? String(prompt) : '',
          cloak: lc.engine?.privacyCloak?.getState?.() || null
        };
        if (lc.read && lc.read.calls) lc.read.calls.island += 1;
        lc.expose?.();
      }
    } catch (_e) { /* 同上，不得阻止解锁 */ }
  }

  toggle() {
    if (this.locked) this.unlock();
    else this.lock();
  }

  _clearClock() {
    /* [v4.88.0] 自调度后句柄既可能是 interval（旧路径）也可能是 timeout，两种都清。
     *   踩坑点：先置 null 再判断会让第二个 if 恒假 —— 故先取副本。 */
    const handle = this._clockTimer;
    this._clockTimer = null;
    if (handle) {
      clearInterval(handle);
      clearTimeout(handle);
    }
  }

  /** [v4.88.0] 排下一次时钟 tick（自调度：裁决给出的间隔就是下一次的延迟）。 */
  _scheduleClockTick(verdict) {
    this._clearClock();
    const ms = Math.max(200, Number(verdict?.intervalMs) || 10000);
    this._clockTimer = setTimeout(() => {
      this._clockTimer = null;
      if (!this._root) return;
      try { this._clockTick(); } catch (_e) { /* 单帧失败不得让链断掉 */ }
    }, ms);
  }
  /**
   * [v2.31.0] 实例销毁：宿主丢弃本实例时调用（面板重建 / 清数据 / 换会话）。
   * 语义与 unlock() 的区别是**收多少**：
   *   unlock() 是「用户解锁」这个交互 —— 只回滚界面，两个 window 监听器
   *            **刻意保留**（锁屏复用同一实例，下一次 lock() 还要用，v2.26 已锁定该行为）；
   *   dispose() 是「实例不再存在」—— 时钟、DOM、window 监听器三者都要收。
   * 为什么必须解 _onWinMouseMove/_onWinMouseUp：它们是 window（长期存活对象）上的
   *   监听器，闭包钉住本实例与上一轮的 root 节点；只 remove() DOM 而不解绑，
   *   实例仍被 window 引用钉住 —— 这正是本版主题「实例被丢弃了、它的资源没人收」
   *   在锁屏上的形态。幂等（重复 dispose 时引用已为 null，不重复解绑）。
   */
  dispose() {
    if (this._onWinMouseMove) {
      window.removeEventListener('mousemove', this._onWinMouseMove);
      this._onWinMouseMove = null;
    }
    if (this._onWinMouseUp) {
      window.removeEventListener('mouseup', this._onWinMouseUp);
      this._onWinMouseUp = null;
    }
    this._clearClock();
    this._root?.remove();
    this._root = null;
    this._dragging = false;
    this._startY = 0;
    this.locked = false;
  }

  _pad(n) {
    return String(n).padStart(2, '0');
  }

  _nowParts() {
    /* [R25-X9] 锁屏摘要是「四个面」之一，必须读**同一份**剧情钟联动面。
     *   修前这里是 `const d = new Date()` + `(d.getMonth()+1)+'月'+...` ——
     *   拼的是**本机今天**：剧情里写着 2044 年，锁屏显示真实日期，而且与
     *   会话戳/日记/日程三处永远对不上（其中这一处压根没接钟）。
     *   读不到联动面时**不回落墙钟**（那正是假读数的来源），显式给「读不到」态。 */
    const fan = (typeof window !== 'undefined')
      ? (window.VirtualPhone?._storyFanout || null) : null;
    if (fan && fan.state === 'ok' && fan.surfaces) {
      const ex = fan.extras || {};
      const time = String(ex.lockscreenTime || fan.surfaces.chatStamp || '');
      const date = String(ex.lockscreenDate || fan.surfaces.diaryDate || '');
      const hour = (typeof ex.lockscreenHour === 'number') ? ex.lockscreenHour : null;
      return {
        time: time,
        date: date,
        greeting: this._greeting(hour),
        source: 'story',
        summary: String(fan.surfaces.lockscreenSummary || '')
      };
    }
    return {
      time: '--:--',
      date: '时间读不到',
      greeting: '你好',
      source: 'unreadable',
      summary: ''
    };
  }

  /** [v2.16.0] 时段问候 */
  _greeting(hour) {
    const h = Number(hour) || 0;
    if (h < 5) return '夜深了';
    if (h < 9) return '早上好';
    if (h < 12) return '上午好';
    if (h < 14) return '中午好';
    if (h < 18) return '下午好';
    if (h < 22) return '晚上好';
    return '夜深了';
  }

  _wallpaper() {
    try {
      return window.VirtualPhone?.imageManager?.getWallpaper?.()
        || window.VirtualPhone?.storage?.get?.('phone-wallpaper')
        || '';
    } catch (e) {
      return '';
    }
  }

  /* [v4.99.6 · R11-X8] 锁屏电量**整句**：读数正常给「电量 N%」，
   *   读不到就给归因句（「数据缺失 / 读取失败（不是「没电」）」）——
   *   屏幕上既不出现一个假数字，也不让用户以为手机没电了。
   *   ★ 数字只从壳刚画完的那份读数面里取（`_lastDeviceFace.battery`，它来自中枢实例）。
   *   修前这里是 `Number(phoneShell.batteryLevel)` 且读不到回落 **78** ——
   *   78 不是用户电量、也不是「缺数据」，是**编出来的一个看起来正常的读数**
   *   （宿主里那个 78% 从来不存在）。这正是本版要治的谎报形态，故连兜底一起删。 */
  _batteryLine() {
    const f = this.phoneShell?._lastDeviceFace?.battery;
    if (f && f.state === 'ok' && Number.isFinite(Number(f.level))) {
      return '电量 ' + Math.max(0, Math.min(100, Math.round(Number(f.level)))) + '%';
    }
    if (f && typeof f.line === 'string' && f.line) return f.line;
    return '电量：数据缺失（不是「没电」）';
  }

  /** [v2.16.0] 最近未读通知（最多 5 条）；无通知层则返回空数组 */
  _recentNotifications() {
    try {
      const log = window.VirtualPhone?.notificationLog;
      if (!log || typeof log.list !== 'function') return [];
      return (log.list() || []).filter(n => n && !n.read).slice(0, 5);
    } catch (_e) { return []; }
  }

  /** [v2.16.0] 正在播放的曲目；无音乐则返回 null（复用 system-controls 单一真源） */
  _nowPlaying() {
    const t = _currentTrack();
    if (!t || !t.playing) return null;
    return { title: t.title || '未知曲目', artist: t.artist || '' };
  }

  /* [P3-4] 今天卡的日期键：按**本机今天**取（YYYY-MM-DD），不做时区换算，
   *   也不认剧情日期 —— 锁屏上的「今天」是用户拿起手机的这一天的今天。 */
  _todayKey() {
    const d = new Date();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return String(d.getFullYear()) + '-' + mm + '-' + dd;
  }

  /* [P3-4] 锁屏「今天卡」：三槽（今日日程 / 心境 / 一条记忆）各判各的。
   *   两种「没内容」必须不同形：
   *     · 源在场、今天真没有  -> 写 TODAY_EMPTY_TEXT（「今天没有安排」）
   *     · 源不在场 / 抛错     -> 写 TODAY_ABSENT_TEXT（「未加载」）
   *   取数抛错时三槽一律按「未加载」处理，绝不回落成「没有」——
   *   把「没接通」画成「今天真没事」正是这张卡要防的谎报。 */
  _todayCardHtml() {
    let schedule = null;
    let drives = null;
    let jiwen = null;
    let longTerm = null;
    try {
      const vp = window.VirtualPhone;
      schedule = vp?.storage?.get?.('calendar_memos') ?? null;
      drives = vp?.drives?.state ?? null;
      jiwen = vp?.jiwen?.state ?? null;
      longTerm = vp?.memoryCore?.longTerm ?? null;
    } catch (_e) {
      schedule = null;
      drives = null;
      jiwen = null;
      longTerm = null;
    }
    const face = todayCardFace({ schedule, drives, jiwen, longTerm, dateKey: this._todayKey() });
    const row = (slot) => {
      const label = TODAY_LABELS[slot.key] || slot.key;
      let shown;
      if (slot.state === 'ok') {
        if (slot.key === 'schedule') {
          const first = slot.items && slot.items[0] ? String(slot.items[0].title || '').trim() : '';
          shown = first
            ? first + (slot.count > 1 ? '（还有 ' + String(slot.count - 1) + ' 条）' : '')
            : '日程 ' + String(slot.count) + ' 条';
        } else if (slot.key === 'mood') {
          shown = slot.note || '在';
        } else {
          shown = slot.text || '（这一条没有正文）';
        }
      } else if (slot.state === 'empty') {
        shown = TODAY_EMPTY_TEXT[slot.key] || '没有';
      } else {
        shown = TODAY_ABSENT_TEXT;
      }
      return '<div class="pls-today-row pls-note" data-slot="' + _esc(slot.key) + '"'
        + ' data-slot-state="' + _esc(slot.state) + '">'
        + '<span class="pls-note-title">' + _esc(label) + '</span>'
        + '<span class="pls-note-msg">' + _esc(shown) + '</span>'
        + '</div>';
    };
    return '<div class="pls-today pls-notes" id="pls-today"'
      + ' data-ls-today="' + _esc(face.note) + '"'
      + ' data-ls-blank="' + _esc(face.blanks.join(',')) + '"'
      + ' data-ls-missing="' + _esc(face.missing.join(',')) + '">'
      + '<div class="pls-notes-head">今天</div>'
      + face.slots.map(row).join('')
      + '</div>';
  }

  render() {
    const host = this.phoneShell?.container;
    if (!host) return;
    this._root?.remove();
    const parts = this._nowParts();
    const wp = this._wallpaper();
    const batLine = this._batteryLine();
    const notes = this._recentNotifications();
    const track = this._nowPlaying();
    const root = document.createElement('div');
    root.className = 'phone-lockscreen';
    if (wp) root.style.backgroundImage = "url('" + String(wp).replace(/'/g, '%27') + "')";
    const notesHtml = notes.length
      ? `<div class="pls-notes" id="pls-notes">
           <div class="pls-notes-head">通知 ${notes.length}</div>
           ${notes.map(n => `
             <div class="pls-note" data-id="${_esc(n.id || '')}" data-app="${_esc(n.appId || '')}">
               <span class="pls-note-icon">${_esc(n.icon || '🔔')}</span>
               <span class="pls-note-body">
                 <span class="pls-note-title">${_esc(n.title || '')}</span>
                 <span class="pls-note-msg">${_esc(n.message || '')}</span>
               </span>
             </div>`).join('')}
         </div>`
      : '';
    const trackHtml = track
      ? `<div class="pls-track" data-app="music" role="button" title="打开音乐"><span class="pls-track-icon">🎵</span><span class="pls-track-title">${_esc(track.title)}</span>${track.artist ? `<span class="pls-track-artist">${_esc(track.artist)}</span>` : ''}</div>`
      : '';
    // [v4.130.0 · R15-X4] 锁屏情境微语与动态壁纸自适应
    const signature = this.phoneShell?.personaSign || '万物皆有回响';
    const weather = this.phoneShell?.currentWeather || '晴朗';
    root.innerHTML =
      '<div class="pls-shade"></div>' +
      '<div class="pls-hello" id="pls-hello">' + _esc(parts.greeting) + ' · ' + _esc(weather) + '</div>' +
      '<div class="pls-date" id="pls-date">' + parts.date + '</div>' +
      '<div class="pls-time" id="pls-time">' + parts.time + '</div>' +
      '<div class="pls-sign">“' + _esc(signature) + '”</div>' +
      this._todayCardHtml() +
      '<div class="pls-battery">' + batLine + '</div>' +
      trackHtml +
      notesHtml +
      '<div class="pls-hint">上滑解锁</div>';
    host.appendChild(root);
    this._root = root;
    this._bind(root);
    this._clearClock();
    /* [v3.79.0 · 计划 R-O6 第二层] 后台降频：页面隐藏时这个 10s 时钟轮询只做一次
     *   「醒来即对齐」，不再按周期跑（**降频不是杀死** —— 时钟是用户正在看的信息，
     *   不能整个停掉，但没必要在页面看不见时每 10 秒重算一次。
     *   实测口径：`document.hidden` 为真时该轮询改由恢复事件驱动（见 _bind 的可见性监听）。 */
    /* [v4.88.0] 时钟轮询改「自调度 + 静止退避」（config/gaze-backoff.js）。
     * 修前是固定 setInterval(10s)：页面停在这一屏，时间串几分钟不变，
     * 每分钟照样白算 6 次 DOM 查询与 3 次 textContent 写。
     * 落地口径（与内核语义对齐）：
     *   · `distance` = 时间串「变没变」——不变 0、变了 1，阈值 0.5 判；
     *   · 基线间隔就是原来的 10s（外观完全不变），静止后按 ×1.5 退避、封顶 120s；
     *   · 时间一变立刻回 10s（用户最可能在这时正在看）；
     *   · 页面隐藏时 `sleeping: true` 走密集段（≤1s），这样解锁/回前台后
     *     第一帧就对得上，不用等一个退避周期。
     * ★ **仍只用一个定时器句柄**（_clockTimer）：自调度不是「多一个定时器」，
     *   而是把同一个改成 setTimeout 链，_clearClock 的语义不变。 */
    this._clockTick = () => {
      if (typeof document !== 'undefined' && document.hidden === true) {
        // 隐藏：**不排下一次**（依赖既有的 visibilitychange 恢复监听补一次 tick）。
        //   与 v3.79.0 的原始口径一致：「隐藏期不重算，由恢复事件驱动」。
        //   链在此自然停住，句柄置 null 后 _clearClock 仍是幂等的。
        const handle = this._clockTimer;
        this._clockTimer = null;
        if (handle) { clearInterval(handle); clearTimeout(handle); }
        return;
      }
      const next = this._nowParts();
      const signature = next.time + '|' + next.date + '|' + next.greeting;
      const moved = signature !== this._clockSignature;
      const verdict = judgeGazeTick(this._clockState, {
        distance: moved ? 1 : 0,
        windowKey: 'locked'
      }, { threshold: 0.5, baseIntervalMs: 10000 });
      this._clockState = { staticStreak: verdict.staticStreak, intervalMs: verdict.intervalMs, windowKey: verdict.windowKey };
      if (moved || verdict.reset) {
        this._clockSignature = signature;
        const timeEl = root.querySelector('#pls-time');
        const dateEl = root.querySelector('#pls-date');
        const helloEl = root.querySelector('#pls-hello');
        if (timeEl) timeEl.textContent = next.time;
        if (dateEl) dateEl.textContent = next.date;
        if (helloEl) helloEl.textContent = next.greeting;
      }
      this._scheduleClockTick(verdict);
    };
    this._clockState = initialGazeState('locked', { baseIntervalMs: 10000 });
    this._clockSignature = '';
    this._scheduleClockTick(this._clockState);
  }

  _bind(root) {
    const onStart = (y) => { this._dragging = true; this._startY = y; };
    const onMove = (y) => {
      if (!this._dragging) return;
      const dy = this._startY - y;
      if (dy > 0) root.style.transform = 'translateY(' + (-dy) + 'px)';
    };
    const onEnd = (y) => {
      if (!this._dragging) return;
      this._dragging = false;
      const dy = this._startY - y;
      root.style.transform = '';
      if (dy > 72) this.unlock();
    };
    root.addEventListener('touchstart', (e) => onStart(e.touches[0].clientY), { passive: true });
    root.addEventListener('touchmove', (e) => onMove(e.touches[0].clientY), { passive: true });
    root.addEventListener('touchend', (e) => onEnd((e.changedTouches[0] || {}).clientY || this._startY));
    root.addEventListener('mousedown', (e) => onStart(e.clientY));
    // [v2.26.0] window 是长期存活对象，而 _bind() 在 render() 内（每次锁屏都会执行）：
    //   原写法每次「锁屏→解锁」净增 2 个 window mousemove/mouseup 监听器，其闭包
    //   钉住上一轮的 root 节点。改为实例字段持有 + 重绑前先解绑旧引用
    //   （幂等，与 v2.25 music-app 的 remove-then-add 范式同构）。
    if (this._onWinMouseMove) window.removeEventListener('mousemove', this._onWinMouseMove);
    if (this._onWinMouseUp) window.removeEventListener('mouseup', this._onWinMouseUp);
    this._onWinMouseMove = (e) => { if (this._dragging) onMove(e.clientY); };
    this._onWinMouseUp = (e) => { if (this._dragging) onEnd(e.clientY); };
    window.addEventListener('mousemove', this._onWinMouseMove);
    window.addEventListener('mouseup', this._onWinMouseUp);
    // [v2.16.0] 轻点通知速览 → 解锁并进通知中心（点击不产生位移，故不会误触解锁）
    // [v2.17.0] 升级：单条通知各自直达其来源 App（单击条目），系统通知（__sys__）与空白区仍进通知中心。
    //   点击不产生位移，故不会误触解锁；单条点击先标记该条已读并同步宿主角标。
    const _jump = (appId) => {
      this.unlock();
      setTimeout(() => {
        try {
          window.dispatchEvent(new CustomEvent('phone:openApp', { detail: { appId } }));
        } catch (_e) { /* 忽略 */ }
      }, 30);
    };
    root.querySelectorAll('.pls-note').forEach((el) => {
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        const nid = String(el.dataset.id || '');
        const appId = String(el.dataset.app || '');
        try {
          if (nid) window.VirtualPhone?.notificationLog?.markRead?.(nid);
          window.VirtualPhone?.syncNotificationsBadge?.();
        } catch (_e) { /* 忽略 */ }
        _jump(appId && appId !== '__sys__' ? appId : 'notifications');
      });
    });
    root.querySelector('#pls-notes')?.addEventListener('click', (e) => {
      e.stopPropagation();
      _jump('notifications');
    });
    // [v2.18.0] 锁屏音乐卡 → 解锁并直达音乐 App（播放中才存在该块）
    root.querySelector('.pls-track')?.addEventListener('click', (e) => {
      e.stopPropagation();
      _jump('music');
    });
    /* [v3.79.0 · 计划 R-O6 第二层] 恢复后**立即重取一次**：时钟在隐藏期没有重算
     *   （见 render() 的 _clockTick），故恢复时必须补一次，否则用户会先看到一段
     *   陈旧时间（最长 10 秒）再被下一次轮询纠正 —— 那是「看起来没坏但显示不对」。
     *   监听器同样走实例字段持有 + 重绑前先解绑旧引用（与上面 window 两处同规，
     *   否则每次锁屏→解锁净增一个 document 监听器）。 */
    if (this._onDocVisibility) document.removeEventListener('visibilitychange', this._onDocVisibility);
    this._onDocVisibility = () => {
      if (typeof document !== 'undefined' && document.hidden === true) return;
      try { this._clockTick?.(); } catch (_e) { /* 重取失败不得阻断解锁 */ }
    };
    document.addEventListener('visibilitychange', this._onDocVisibility);
  }
}

export default LockScreen;