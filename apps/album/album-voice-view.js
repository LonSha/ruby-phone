/* ============================================================
 * apps/album/album-voice-view.js — [v4.102.0 · R13-O3]
 *   「声音叙事」页：voice-narrative 的第一个产品端界面（挂在相册里）
 * ------------------------------------------------------------
 * 【为什么放在相册而不是新开一个 App】
 *   计划书 O3 的落点写的是「接 `apps/album` 音频面」。相册已经是「看/听已存下来的东西」
 *   的那一屏，演出项目本身就是一种已存下来的东西；新开 App 会让它在应用库里多一个格子，
 *   而它现在还只有一个示例场景 —— 不值一个独立入口。
 *
 * 【这一页的三段结构，对应内核的三条验收】
 *   ① 时间轴：每一段一行，说清「谁在说 / 说什么 / 多久 / 有没有音频」；
 *      没有音频的行必须写下**为什么**（没 TTS / 素材不在 / 没指定）。
 *   ② 预演：只有文字。按钮只推进「现在演到哪」，不播放任何声音 ——
 *      本页不持有 <audio>，因为库里没有真音频，假装播就是把缺失说成成功。
 *   ③ 改一句：改一条台词 → 这一段标「待重制」，其余段不动；
 *      按「这段重制好了」只清这一段。界面上有**一个能数出来的数字**。
 *
 * 【诚实边界】
 *   · 本页不调用 TTS、不播音频：它只证明「内核的编排能力有了一扇门」；
 *   · 示例场景是一个例子，不是内容库；
 *   · 改词只活在这一次打开里（离开即丢）；要存档得先把 project 接到 storage，本版不做。
 * ============================================================ */
import {
  startSampleRun,
  previewRows,
  stepAndRead,
  replaceLineAndRead,
  markRendered,
  dirtyRows,
  runStatus,
} from '../../config/voice-face-bridge.js';
import { bannerOf } from '../../config/incoming-banner.js';
/* [R27-O3] 音频取证段：`apps/audio/` 的伪造语音检测引擎接进这一页（用户口径「并进去」）。 */
import { voiceForensicsFace } from './voice-forensics-face.js';
import { createInitialVoiceDetectorState } from '../audio/ai-voice-deepfake-tamper-detector.js';
/* [R27-X4] 录音转写纯面：把 `apps/audio/` 的转写内核接进这一页（与 O3 取证段同款：只读摆内核读数）。 */
import { transcriptFace, TRANSCRIPT_FAILURES } from '../audio/transcript-face.js';
/* [R28-BO4] 音频播放纯面：把 audio 目录的播放账（列表/进度/后台/缓存/通知/续播）接进这一页。
 *   与 O3 取证段 / X4 转写段同款：本页只摆读数 + 让既有的五个预演按钮走同一条状态机。 */
import {
  normalizePlayState,
  applyTransport,
  listRows,
  progressOf,
  trackOf,
  transportOf,
  cacheStats,
  resumePointOf,
  playbackLine,
  playbackSelfCheck
} from '../audio/playback-face.js';
import { bindAlbumTranscripts } from './audio-file-transcript.js';

function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&' + 'quot;');
}

function fmtMs(ms) {
  const t = Math.max(0, Math.round(Number(ms) || 0));
  const s = Math.round(t / 1000);
  const m = Math.floor(s / 60);
  const r = s % 60;
  return m ? (m + '′' + String(r).padStart(2, '0') + '″') : (r + '″');
}

/** 独立样式表：与 album.css 分开，避免把演出页的规则塞进相册主样式。 */
const VOICE_CSS_URL = new URL('./album-voice.css?v=1.0.0', import.meta.url).href;

export class AlbumVoiceView {
  constructor(app) {
    this.app = app;
    this._cssLoaded = false;
    this._run = null;
    this._notice = null;
    this._editing = ''; // 正在改词的 cueId
    this._playing = ''; // 预演指针（cueId）
    /* [R28-BO4] 播放账：本页只有文字预演，但仍要有「停在哪、通知栏能按什么、缓存占多少」的账。 */
    this._player = null;
    this.playbackSurface = playbackSelfCheck();
  }

  _loadCSS() {
    if (this._cssLoaded) return;
    if (document.getElementById('album-voice-css')) { this._cssLoaded = true; return; }
    const link = document.createElement('link');
    link.id = 'album-voice-css';
    link.rel = 'stylesheet';
    link.href = VOICE_CSS_URL;
    document.head.appendChild(link);
    this._cssLoaded = true;
  }

  _ensureRun() {
    if (!this._run) this._run = startSampleRun();
    return this._run;
  }

  /**
   * 可用性由宿主决定，本视图不探测。
   * 现状：本仓没有接 TTS 服务，素材库也没有这些音效 —— 因此**如实报缺**。
   * 若哪天接了 TTS，只改这一处：把 ttsAvailable 交给宿主真值。
   */
  _availability() {
    return { ttsAvailable: false, assets: {} };
  }

  render() {
    this._loadCSS();
    const run = this._ensureRun();
    const prev = previewRows(run, this._availability());
    const status = runStatus(run);
    const dirty = dirtyRows(run);
    const dirtyIds = new Set(dirty.map((d) => d.cueId));

    const rowsHtml = prev.rows.map((r) => {
      const cls = ['av-row'];
      if (r.cueId === this._playing) cls.push('is-now');
      if (dirtyIds.has(r.cueId)) cls.push('is-dirty');
      if (!r.hasAudio) cls.push('is-text-only');
      const audioTag = r.hasAudio
        ? '<span class="av-ok">有音频</span>'
        : '<span class="av-miss">' + esc(r.why || '缺音频') + '</span>';
      const canEdit = r.type === 'dialog' || r.type === 'narration';
      const editBtn = canEdit
        ? '<button class="av-mini" data-edit="' + esc(r.cueId) + '" type="button">改词</button>'
        : '';
      const rerenderBtn = dirtyIds.has(r.cueId)
        ? '<button class="av-mini av-mini-ok" data-rendered="' + esc(r.cueId) + '" type="button">这段重制好了</button>'
        : '';
      const editor = this._editing === r.cueId
        ? `<div class="av-editor">
             <textarea class="av-input" data-input="${esc(r.cueId)}" rows="2">${esc(r.text)}</textarea>
             <button class="av-mini av-mini-ok" data-save="${esc(r.cueId)}" type="button">存这一句</button>
           </div>`
        : '';
      return `
        <div class="${cls.join(' ')}" data-cue="${esc(r.cueId)}">
          <div class="av-row-head">
            <span class="av-id">${esc(r.cueId)}</span>
            <span class="av-type">${esc(r.typeLabel)}</span>
            ${r.actorId ? '<span class="av-who">' + esc(r.actorId) + '</span>' : ''}
            <span class="av-dur">${fmtMs(r.durationMs)}</span>
            ${editBtn}${rerenderBtn}
          </div>
          <div class="av-line">${r.text ? esc(r.text) : '<span class="av-silent">（无台词）</span>'}</div>
          <div class="av-audio">${audioTag}</div>
          ${editor}
        </div>`;
    }).join('');

    const dirtyHtml = dirty.length
      ? '<ul class="av-dirty-list">' + dirty.map((d) => `<li>${esc(d.cueId)} · ${esc(d.typeLabel)} · ${esc(d.text || '（无台词）')}</li>`).join('') + '</ul>'
      : '<div class="av-note">还没有改过任何一句。</div>';

    const noticeBanner = this._notice
      ? bannerOf({ appId: 'album', title: this._notice.title, body: this._notice.detail })
      : null;
    const notice = (noticeBanner && noticeBanner.face === 'banner')
      ? `<div class="av-notice av-notice-${esc(this._notice.kind)}" data-banner-app="${esc(noticeBanner.banner.appId)}">
           <div class="av-notice-title">${esc(noticeBanner.banner.title)}</div>
           <div class="av-notice-detail">${esc(noticeBanner.banner.body)}</div>
         </div>`
      : '';

    const html = `
      <div class="album-app av-app">
        <header class="av-top">
          <button class="av-icon" id="av-back" type="button" aria-label="返回相册"><i class="fa-solid fa-chevron-left"></i></button>
          <div class="av-title-wrap">
            <div class="av-title">${esc(run.project.title)}</div>
            <div class="av-sub">${esc(status.text)}</div>
          </div>
          <button class="av-icon" id="av-restart" type="button">重开</button>
        </header>
        <main class="av-body">
          ${notice}
          <div class="av-summary">${esc(prev.summary)}</div>
          <div class="av-honest">
            这一页只有文字。本机没接语音合成，素材库里也没有这些音效 ——
            所以下面每一段都写清「为什么没有音频」，不写成「已生成」。
          </div>

          <section class="av-block">
            <div class="av-block-title">预演</div>
            <div class="av-controls">
              <button class="av-btn" data-act="play" type="button">从头</button>
              <button class="av-btn" data-act="next" type="button">下一段</button>
              <button class="av-btn" data-act="pause" type="button">暂停</button>
              <button class="av-btn" data-act="resume" type="button">继续</button>
              <button class="av-btn" data-act="stop" type="button">停下</button>
            </div>
            <div class="av-now" id="av-now">${this._playing ? '现在演到 ' + esc(this._playing) : '还没开始'}</div>
          </section>

          <section class="av-block">
            <div class="av-block-title">待重制 <span class="av-count">${dirty.length}</span></div>
            ${dirtyHtml}
          </section>

          <section class="av-block">
            <div class="av-block-title">时间轴</div>
            <div class="av-rows">${rowsHtml}</div>
          </section>

          ${this._forensicsHtml()}
          ${this._transcriptHtml()}
          ${this._playbackHtml(prev)}
          <section class="av-block" id="av-file-asr"><h3>音频文件转写</h3>
            <label>音频文件 <input type="file" accept="audio/*"></label>
            <button class="av-btn" type="button" disabled>发送并转写</button>
            <small>音频发送到设置中的识别服务。仅文字保存到当前会话。</small>
            <div role="status"></div><ul></ul></section>
          <div class="av-foot">示例场景只是例子。改词只活在这一次打开里，离开即丢。</div>
        </main>
      </div>`;
    this.app.phoneShell.setContent(html, 'album-voice');
    this._bind();
  }

  /* [R27-O3] 音频取证段（`apps/audio/` 7 件 404 行的第一次露面）。
   *   只读：`voiceForensicsFace` 不调 `auditIncomingAudio`（那会往日志里 push 一条假审计）。
   *   状态来源两级并写在段尾：宿主 `VirtualPhone.audio` → 否则内核 `createInitialVoiceDetectorState`。 */
  _forensicsHtml() {
    let detectorState = null;
    let clip = null;
    let source = '内核默认（宿主没挂声道）';
    try {
      const vp = (typeof window !== 'undefined') ? window.VirtualPhone : null;
      const au = (vp && vp.audio) ? vp.audio : null;
      if (au && au.detectorState && typeof au.detectorState === 'object') {
        detectorState = au.detectorState;
        source = '宿主 VirtualPhone.audio';
      }
      if (au && au.clip && typeof au.clip === 'object') {
        clip = au.clip;
        source = '宿主 VirtualPhone.audio';
      }
    } catch (_e) {
      source = '读取抛错（不是「没有伪造」）';
    }
    if (!detectorState && !clip) detectorState = createInitialVoiceDetectorState();
    const face = voiceForensicsFace({ detectorState, clip });
    const rows = face.rows.map((r) => `<div class="av-fr"><span class="av-fr-k">${esc(r.k)}</span><span class="av-fr-v">${esc(r.v)}</span></div>`).join('');
    const arts = face.artefacts.length
      ? '<ul class="av-dirty-list">' + face.artefacts.map((x) => `<li>${esc(x)}</li>`).join('') + '</ul>'
      : '';
    const dir = face.directives ? `<div class="av-note">${esc(face.directives)}</div>` : '';
    return `
      <section class="av-block" data-forensic-state="${esc(face.state)}" data-forensic-verdict="${esc(face.verdict)}">
        <div class="av-block-title">音频取证 <span class="av-count">${esc(face.verdict)}</span></div>
        <div class="av-note">${esc(face.line)}</div>
        ${face.summary ? `<div class="av-note">${esc(face.summary)}</div>` : ''}
        ${rows}${arts}${dir}
        <div class="av-note">状态来源：${esc(source)}。判定阈值归内核（抖动<0.01 / 相位>0.5 / 噪声>0.7），本页不重算；
          这一页也不播放、不写审计日志 —— 它只把内核的结论摆出来。</div>
      </section>`;
  }
  /* [R27-X4] 录音转写段（`apps/audio/` 转写内核的音频面出口，与 O3 取证段同款：只读）。
   *   三态不塌：已转写 / 尚未转写 / 三种失败态（可重试）各不同形；判定归内核 transcript-face，本页不重算。
   *   宿主 clip 是只读读数；文件转写由用户在独立的文件选择区发起。 */
  _transcriptHtml() {
    let clip = null;
    let source = '宿主 VirtualPhone.audio（音频条目）';
    try {
      const vp = (typeof window !== 'undefined') ? window.VirtualPhone : null;
      const au = (vp && vp.audio) ? vp.audio : null;
      if (au && au.clip && typeof au.clip === 'object') clip = au.clip;
      else source = '内核默认（宿主没挂音频条目）';
    } catch (_e) {
      source = '读取抛错（不是「没有转写」）';
    }
    if (!clip) return `<section class="av-block" data-transcript-state="unavailable"><div class="av-block-title">录音转写</div><div class="av-note">${esc(source)}</div></section>`;
    const face = transcriptFace(clip);
    const summaryHtml = face.summary && face.summary.length
      ? '<ul class="av-dirty-list">' + face.summary.map((s) => `<li>${esc(s)}</li>`).join('') + '</ul>'
      : '';
    const textHtml = face.text ? `<div class="av-line">${esc(face.text)}</div>` : '';
    const failRef = TRANSCRIPT_FAILURES
      .map((st) => transcriptFace({ transcript: { state: st } }).stateLabel)
      .join(' / ');
    return `
      <section class="av-block" data-transcript-state="${esc(face.state)}">
        <div class="av-block-title">录音转写 <span class="av-count">${esc(face.stateLabel)}</span></div>
        <div class="av-note">${esc(face.line)}</div>
        ${textHtml}${summaryHtml}
        <div class="av-note">三种失败态（可重试）：${esc(failRef)}。判定归内核 transcript-face，本页不重算；
          来源：${esc(source)}。</div>
      </section>`;
  }
  /* [R28-BO4] 播放账：剧本里的每一段就是列表里的一首，时长取自需渲染时长读数；
   *   时长读不到就留 null（播放面不许把它画成 0%）。指针跟着预演指针走。 */
  _playerOf(prev) {
    const tracks = prev.rows.map((r) => ({
      id: r.cueId,
      title: r.text || r.cueId,
      duration: r.durationMs ? Math.round(r.durationMs) / 1000 : null,
      bytes: null
    }));
    const prevState = this._player || {};
    const idx = this._playing ? tracks.findIndex((t) => t.id === this._playing) : -1;
    const patch = Object.assign({}, prevState, { tracks });
    if (idx >= 0) patch.index = idx;
    this._player = normalizePlayState(patch);
    return this._player;
  }
  /** [R28-BO4] 播放段（`apps/audio/` 播放账的音频面出口，与 O3/X4 同款：只读摆账）。
   *   六件事的判定归 playback-face，本页不重算；本页也不持有 audio 元素，不假装出声。 */
  _playbackHtml(prev) {
    const player = this._playerOf(prev);
    const cur = trackOf(player);
    const list = listRows(player);
    const progress = progressOf(player);
    const trans = transportOf(player);
    const cache = cacheStats(player);
    const resume = resumePointOf(player);
    const on = trans.rows.filter((r) => r.enabled).map((r) => r.action).join(' / ') || '（无可下发的动作）';
    return `
      <section class="av-block" data-playback-status="${esc(player.status)}">
        <div class="av-block-title">播放账 <span class="av-count">${esc(String(list.count))} 首</span></div>
        <div class="av-note" id="av-play-line">${esc(playbackLine(player))}</div>
        <div class="av-note">当前曲目：${esc(cur.ok ? cur.track.title : '（空队列）')}</div>
        <div class="av-note">进度：${esc(progress.ok ? progress.label : '没有在播的曲目')}</div>
        <div class="av-note">通知栏可下发：${esc(on)}</div>
        <div class="av-note">${esc(cache.line)}</div>
        <div class="av-note">${esc(list.line)}；${esc(resume.label)}</div>
        <div class="av-note">本页不持有 audio 元素（与页头同一句实话：库里没有真音频），这一段只摆播放账：
          列表 / 进度 / 后台 / 缓存 / 通知控制 / 断点续播六件事的判定都归 playback-face，本页不重算。</div>
      </section>`;
  }
  _bind() {
    this._stopFileAsr?.();
    const panel = document.getElementById('av-file-asr');
    if (panel) this._stopFileAsr = bindAlbumTranscripts(panel, this.app.storage, window.VirtualPhone?.asrManager);
    document.getElementById('av-back')?.addEventListener('click', () => {
      this.handleBack();
    });
    document.getElementById('av-restart')?.addEventListener('click', () => {
      this._run = null;
      this._playing = '';
      this._editing = '';
      this._notice = { kind: 'info', title: '重新开局', detail: '改过的词都回去了' };
      this.render();
    });
    document.querySelectorAll('[data-act]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const act = btn.getAttribute('data-act');
        const res = stepAndRead(this._run, act);
        if (res.cueId) this._playing = res.cueId;
        if (act === 'play' || act === 'stop') this._playing = act === 'stop' ? '' : this._playing;
        /* [R28-BO4] 同一个按钮也推播放账：桥只管剧本走到哪，播放账只管「停在哪、通知栏能按什么」。
         *   状态机只有一份（playback-face），这里不重算可用性。 */
        const tracks = (this._player && Array.isArray(this._player.tracks)) ? this._player.tracks : [];
        const at = this._playing ? tracks.findIndex((t) => t.id === this._playing) : -1;
        const patch = Object.assign({}, this._player);
        if (at >= 0) patch.index = at;
        const moved = applyTransport(normalizePlayState(patch), act);
        if (moved && moved.ok) this._player = moved.state;
        this._notice = { kind: res.ok ? 'ok' : 'info', title: res.text, detail: '' };
        this.render();
      });
    });
    document.querySelectorAll('[data-edit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this._editing = btn.getAttribute('data-edit');
        this._notice = null;
        this.render();
      });
    });
    document.querySelectorAll('[data-save]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const cueId = btn.getAttribute('data-save');
        const input = document.querySelector(`[data-input="${cueId}"]`);
        const text = input ? String(input.value || '') : '';
        const res = replaceLineAndRead(this._run, cueId, text);
        this._editing = '';
        this._notice = res.ok
          ? { kind: 'info', title: '换好了 ' + cueId, detail: '只有这一段标了待重制；其余 ' + (res.dirtyCount > 1 ? '连同之前的 ' + (res.dirtyCount - 1) + ' 段' : '段落') + '不受影响。' }
          : { kind: 'bad', title: '换不了', detail: res.why || '' };
        this.render();
      });
    });
    document.querySelectorAll('[data-rendered]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const cueId = btn.getAttribute('data-rendered');
        const res = markRendered(this._run, cueId);
        this._notice = res.ok
          ? { kind: 'ok', title: '记下了：' + cueId + ' 已重制', detail: res.dirtyCount ? ('还欠 ' + res.dirtyCount + ' 段') : '这一场没有欠账了' }
          : { kind: 'bad', title: '找不到这一段', detail: '' };
        this.render();
      });
    });
  }

  /** 返回键：从演出页退回相册主列表（不是退到应用库）。 */
  handleBack() {
    this._stopFileAsr?.();
    /* 「退一层」：演出页 → 相册主列表；再由相册自己的 handleSwipeBack 决定下一步。
     * 返回 true 表示「这一层吃掉了返回」，不会一路退到应用库。 */
    this._run = null;
    this._playing = '';
    this._editing = '';
    this.app.voiceMode = false;
    this.app.albumView.replayMode = false;
    this.app.albumView.render();
    return true;
  }

  destroy() {
    this._stopFileAsr?.();
    this._run = null;
    this._notice = null;
    this._editing = '';
    this._playing = '';
  }
}