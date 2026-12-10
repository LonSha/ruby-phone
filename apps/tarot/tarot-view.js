/* ========================================================
 * 塔罗 (Tarot) App — 视图
 * 牌阵选择 → 抽牌 → 翻牌网格 → 历史 → 求 AI 解读
 * ======================================================== */
'use strict';
import { SPREADS } from './tarot-data.js';
/* [R27-O12] 牌阵摆位 + 历史回看（纯函数）：`spread-face.js`。 */
import { placePositions, historyReviewOf } from './spread-face.js';
/* [R27-X12] 结果回填读数：`outcome-face.js`（视图只排版输出，状态口径不在此重判）。 */
import { outcomeOf, outcomeLineOf, OUTCOME_STATES } from './outcome-face.js';

function esc(s) {
    return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
function dateStr(ts) {
    const d = new Date(Number(ts) || Date.now());
    const p = n => String(n).padStart(2, '0');
    return `${d.getMonth() + 1}月${d.getDate()}日 ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/* [R27-X12] 结果回填：选项与按钮 HTML。视图只排版，四态口径全在 `outcome-face.js`。 */
const OUTCOME_CHOICES = [
    [OUTCOME_STATES.FULFILLED, '应验'],
    [OUTCOME_STATES.UNFULFILLED, '未应验'],
    [OUTCOME_STATES.UNJUDGEABLE, '判不了'],
    [OUTCOME_STATES.PENDING, '待观察']
];
function outcomeButtonsHtml(i, state) {
    return `<div class="tarot-outcome-btns">${OUTCOME_CHOICES.map(([val, label]) =>
        `<button class="tarot-outcome-btn${state === val ? ' active' : ''}" data-outcome-set="${i}" data-outcome-val="${val}">${label}</button>`
    ).join('')}</div>`;
}

export class TarotView {
    constructor(app) {
        this.app = app;
        this.selectedSpread = 'single';
    }

    render() {
        const html = `
        <style>
        .tarot-root { padding: 12px; font-family: system-ui; color: #e2e8f0; min-height:100%; box-sizing:border-box;
          background: linear-gradient(160deg, #1e1b4b 0%, #312e81 60%, #4c1d95 100%); }
        .tarot-root * { box-sizing: border-box; }
        .tarot-header { display:flex; align-items:center; justify-content:space-between; margin-bottom:10px; }
        .tarot-header h2 { margin:0; font-size:16px; color:#f8fafc; letter-spacing:2px; }
        .tarot-sub { font-size:11px; color:#a5b4fc; }
        .tarot-question { width:100%; padding:10px; border-radius:10px; border:1px solid #4c1d95; background:rgba(15,23,42,0.5); color:#e2e8f0; font-size:13px; margin-bottom:10px; resize:none; }
        .tarot-question::placeholder { color:#94a3b8; }
        .tarot-spreads { display:flex; flex-wrap:wrap; gap:8px; margin-bottom:10px; }
        .tarot-spread-btn { flex:1; min-width:46%; padding:8px; border-radius:10px; border:1px solid #6366f1; background:rgba(99,102,241,0.15); color:#c7d2fe; font-size:12px; cursor:pointer; }
        .tarot-spread-btn.active { background:#6366f1; color:#fff; }
        .tarot-draw-btn { width:100%; padding:12px; border-radius:12px; border:none; background:linear-gradient(90deg,#8b5cf6,#6366f1); color:#fff; font-size:15px; font-weight:600; cursor:pointer; margin-bottom:12px; letter-spacing:4px; }
        .tarot-result { margin-bottom:10px; }
        .tarot-grid { display:grid; grid-template-columns:repeat(3,1fr); gap:8px; }
        .tarot-card { background:rgba(15,23,42,0.6); border-radius:10px; padding:8px; border:1px solid #4c1d95; text-align:center; }
        .tarot-card-back { height:70px; border-radius:8px; background:linear-gradient(135deg,#6d28d9,#4338ca); display:flex; align-items:center; justify-content:center; color:#c7d2fe; font-size:22px; cursor:pointer; }
        .tarot-card-revealed { height:auto; }
        .tarot-card-name { font-size:13px; font-weight:600; color:#f8fafc; margin-top:4px; }
        .tarot-card-up { font-size:11px; color:#94a3b8; margin-top:2px; }
        .tarot-card-rev { font-size:10px; color:#fca5a5; }
        .tarot-pos { font-size:10px; color:#a5b4fc; }
        .tarot-ask { width:100%; padding:10px; border-radius:10px; border:1px solid #f59e0b; background:rgba(245,158,11,0.15); color:#fde68a; font-size:13px; cursor:pointer; margin-bottom:12px; }
        .tarot-history-title { font-size:12px; color:#94a3b8; margin:10px 0 6px; }
        .tarot-history { display:flex; flex-direction:column; gap:6px; }
        .tarot-history-item { background:rgba(15,23,42,0.4); border-radius:8px; padding:8px; font-size:11px; color:#cbd5e1; }
        .tarot-history-item b { color:#f8fafc; }
        .tarot-empty { padding:20px; text-align:center; color:#94a3b8; font-size:12px; }
        .tarot-board { position:relative; height:280px; margin:6px 0 4px; }
        .tarot-card.is-placed { position:absolute; width:64px; transform:translate(-50%,-50%);
          padding:4px; border-radius:8px; }
        .tarot-card.is-placed .tarot-card-back { height:44px; font-size:18px; }
        .tarot-card.is-placed .tarot-pos { font-size:9px; }
        .tarot-card.is-placed .tarot-card-name { font-size:10px; }
        .tarot-card.is-placed .tarot-card-up { font-size:9px; line-height:1.25; }
        .tarot-spread-note { font-size:10px; color:#a5b4fc; line-height:1.6; margin:2px 0 8px; }
        .tarot-history-item { cursor:pointer; }
        .tarot-hist-hint { font-size:10px; color:#818cf8; margin-top:3px; }
        .tarot-outcome-line { font-size:11px; color:#a5b4fc; margin-top:4px; }
        .tarot-outcome-btns { display:flex; gap:6px; margin-top:5px; flex-wrap:wrap; }
        .tarot-outcome-btn { flex:1; min-width:44px; padding:5px 6px; border-radius:7px; border:1px solid #4c1d95; background:rgba(76,29,149,0.25); color:#c7d2fe; font-size:11px; cursor:pointer; }
        .tarot-outcome-btn.active { background:#6366f1; color:#fff; border-color:#818cf8; }
        .tarot-review-close { width:100%; padding:8px; margin-bottom:8px; border-radius:8px;
          border:1px solid #6366f1; background:rgba(99,102,241,0.15); color:#c7d2fe; font-size:12px; cursor:pointer; }
        </style>
        <div class="tarot-root">
          <div class="tarot-header">
            <h2>🔮 塔罗</h2>
            <span class="tarot-sub">78 牌 · 5 牌阵</span>
          </div>
          <textarea class="tarot-question" id="tarot-q" rows="2" placeholder="心中默想一个问题…（可留空）"></textarea>
          <div class="tarot-spreads">
            ${Object.entries(SPREADS).map(([k, s]) =>
              `<button class="tarot-spread-btn ${k === this.selectedSpread ? 'active' : ''}" data-spread="${k}">${esc(s.name)}</button>`
            ).join('')}
          </div>
          <button class="tarot-draw-btn" id="tarot-draw">✦ 洗牌抽牌 ✦</button>
          <div class="tarot-result" id="tarot-result"></div>
          <button class="tarot-ask" id="tarot-ask" style="display:none">💬 求 AI 解读</button>
          <div class="tarot-history-title">历史占卜</div>
          <div class="tarot-log-line" id="tarot-log-line"></div>
          <div class="tarot-history" id="tarot-history"></div>
        </div>`;
        this.app.phoneShell.setContent(html, 'tarot-main');
        this._bind();
        this._renderHistory();
    }

    _bind() {
        const root = document;
        const spreadBtns = root.querySelectorAll('.tarot-spread-btn');
        spreadBtns.forEach(btn => {
            btn.addEventListener('click', () => {
                this.selectedSpread = btn.dataset.spread;
                spreadBtns.forEach(b => b.classList.toggle('active', b === btn));
            });
        });
        const drawBtn = root.getElementById('tarot-draw');
        drawBtn.addEventListener('click', () => {
            const q = (root.getElementById('tarot-q')?.value || '').trim();
            this.app.performDraw(this.selectedSpread, q);
            this._renderResult();
        });
        const askBtn = root.getElementById('tarot-ask');
        askBtn.addEventListener('click', () => {
            const injection = this.app.buildInjection();
            if (!injection) return;
            // 发送给 AI: 走 sendToChat 通道, 让角色在剧情中解读
            const event = new CustomEvent('phone:sendToChat', {
                detail: {
                    message: `【塔罗占卜】${injection}\n（请以角色口吻为对方解读这副牌）`,
                    chatId: undefined, chatName: undefined
                }
            });
            window.dispatchEvent(event);
            this.app.phoneShell?.showNotification?.('已请求解读', '请角色在对话中为你解读牌意', '🔮');
        });
    }

    _renderResult() {
        const root = document;
        const box = root.getElementById('tarot-result');
        const askBtn = root.getElementById('tarot-ask');
        const draw = this.app.currentDraw;
        if (!draw) return;
        /* [R27-O12] 有坐标就按坐标摆（叠放牌错开），没坐标才退回网格 —— 
         *   这条选择由 `placePositions` 决定并说明，视图不自己判断。 */
        const placed = placePositions(draw.cards.map((c) => c.position));
        const useBoard = placed.ok && !placed.fallback;
        const oneCard = (c, k) => {
            const pt = placed.points[k] || { x: 50, y: 50 };
            const style = useBoard ? (' style="left:' + String(pt.x) + '%;top:' + String(pt.y) + '%"') : '';
            return `
          <div class="tarot-card${useBoard ? ' is-placed' : ''}" data-idx="${k}" data-stack="${pt.stack || 0}"${style}>
            <div class="tarot-pos">${esc(c.position.label)}</div>
            <div class="tarot-card-back">🌟</div>
          </div>`;
        };
        box.innerHTML = `
          <div class="tarot-spread-title">✦ ${esc(draw.spread.name)}${draw.question ? ' · ' + esc(draw.question) : ''}</div>
          <div class="${useBoard ? 'tarot-board' : 'tarot-grid'}" data-spread-mode="${useBoard ? 'coords' : 'grid'}"
               data-spread-line="${esc(placed.line)}">${draw.cards.map(oneCard).join('')}</div>
          <div class="tarot-spread-note">${esc(placed.summary)}</div>`;
        box.querySelectorAll('.tarot-card').forEach(cardEl => {
            cardEl.addEventListener('click', () => {
                const idx = Number(cardEl.dataset.idx);
                const c = draw.cards[idx];
                cardEl.innerHTML = `
                  <div class="tarot-pos">${esc(c.position.label)}</div>
                  <div class="tarot-card-revealed" style="border-top:3px solid ${esc(c.color || '#8b5cf6')}">
                    <div class="tarot-card-name">${c.reversed ? '🔄 ' : ''}${esc(c.name)}</div>
                    <div class="tarot-card-up">${c.reversed ? '逆位' : '正位'}：${esc(c.reversed ? c.down : c.up)}</div>
                  </div>`;
            });
        });
        askBtn.style.display = 'block';
        this._renderHistory();
    }

    /* [R27-O12] 历史回看：只读存档那一条，不重抽、不写 history。
     *   存档没存坐标 ⇒ 这一档按标签顺序摆网格，不冒充当时的空间关系（face 里已写死）。 */
    _renderReview(i) {
        const box = document.getElementById('tarot-result');
        const r = historyReviewOf(this.app.history, i);
        if (!box) return;
        const cards = r.cards.map((c, k) => `
            <div class="tarot-card" data-review-card="${k}">
              <div class="tarot-pos">${esc(c.position)}</div>
              <div class="tarot-card-revealed" style="border-top:3px solid #8b5cf6">
                <div class="tarot-card-name">${c.reversed ? '🔄 ' : ''}${esc(c.name)}</div>
                <div class="tarot-card-up">${esc(c.reversedText)}：${esc(c.text)}</div>
              </div>
            </div>`).join('');
        const entry = (this.app.history || [])[i];
        const o = outcomeOf(entry);
        /* [R28-BO13 收尾] 日志面自己那条回看读数（第 N 条 / 牌阵 / 张数 / 结果标签）：
         *   与 spread-face 的摆位回看是两面，不是重复 —— 这一行只描述「这一条的日志身份」。 */
        const lr = (typeof this.app.logReview === 'function') ? this.app.logReview(i) : null;
        box.innerHTML = `
          <button class="tarot-review-close" id="tarot-review-close">← 回到本次占卜</button>
          <div class="tarot-spread-title">回看 · ${esc(r.spread)}${r.question ? ' · ' + esc(r.question) : ''}</div>
          <div class="tarot-grid" data-review-state="${esc(r.state)}" data-review-line="${esc(r.line)}">${cards}</div>
          <div class="tarot-spread-note">${esc(r.summary)}</div>
          <div class="tarot-spread-note" data-log-review="${lr && lr.ok ? esc(lr.state) : 'none'}">${esc((lr && lr.line) || '')}</div>
          <div class="tarot-outcome-line" data-review-outcome="${esc(o.state)}">${esc(outcomeLineOf(entry))}</div>
          ${outcomeButtonsHtml(i, o.state)}
          <div class="tarot-share"><button class="tarot-share-btn" id="tarot-share-btn" data-share-index="${i}">复制/查看分享文本</button></div>
          <pre class="tarot-share-out" id="tarot-share-out"></pre>`;
        /* [R28-BO12] 分享文本来自日志面（确定性 + 校验位），视图不自己拼。 */
        const shareBtn = box.querySelector('#tarot-share-btn');
        if (shareBtn) shareBtn.addEventListener('click', () => {
            const out = box.querySelector('#tarot-share-out');
            if (out) out.textContent = this.app.logShare(Number(shareBtn.dataset.shareIndex));
        });
        const close = box.querySelector('#tarot-review-close');
        if (close) close.addEventListener('click', () => {
            if (this.app.currentDraw) this._renderResult();
            else { box.innerHTML = ''; }
        });
        /* [R27-X12] 回看里也能回填：改完同步刷新回看与历史列表。 */
        box.querySelectorAll('[data-outcome-set]').forEach((el) => {
            el.addEventListener('click', (ev) => {
                ev.stopPropagation();
                this.app.setOutcome(Number(el.dataset.outcomeSet), el.dataset.outcomeVal);
                this._renderReview(i);
                this._renderHistory();
            });
        });
    }

    _renderHistory() {
        const root = document;
        const hist = root.getElementById('tarot-history');
        if (!hist) return;
        /* [R28-BO12] 日志读数一行：条数 / 待观察 / 裁掉几条；存档坏了要与「没抽过」分开说。 */
        const lineEl = root.getElementById('tarot-log-line');
        if (lineEl) {
            const broken = (typeof this.app.logBroken === 'function') && this.app.logBroken();
            lineEl.textContent = broken
                ? '存档读不出来（坏档 ≠ 没抽过 —— 这份搜集记录本次读不到）'
                : ((typeof this.app.logLineText === 'function') ? this.app.logLineText() : '');
            /* [R28-BO13 收尾] 日志面另有 count / pendingCount：列表只截 10 条，这件事要说出来。 */
            if (!broken && (typeof this.app.logOverview === 'function')) {
                const ov = this.app.logOverview();
                if (ov && ov.count > 10) lineEl.textContent += ' · 下面只列最近 10 条';
            }
        }
        const items = this.app.history || [];
        hist.innerHTML = items.length ? items.slice(0, 10).map((h, i) => {
            const o = outcomeOf(h);
            return `
          <div class="tarot-history-item" data-hist="${i}" data-outcome="${esc(o.state)}">
            <b>${esc(h.spread)}</b> ${dateStr(h.at)}<br>
            ${h.cards.map(c => esc(c.name) + (c.reversed ? '(逆)' : '')).join(' · ')}
            ${h.question ? `<div style="color:#94a3b8;margin-top:2px">问：${esc(h.question)}</div>` : ''}
            <div class="tarot-outcome-line" data-outcome-line="${esc(o.state)}">${esc(outcomeLineOf(h))}</div>
            ${outcomeButtonsHtml(i, o.state)}
            <div class="tarot-hist-hint">${esc((typeof this.app.logSpreadNote === 'function' ? this.app.logSpreadNote(i) : '') || '点一下回看牌面')}</div>
          </div>`;
        }).join('') : '<div class="tarot-empty">还没有占卜记录。洗一局吧 ✨</div>';
        hist.querySelectorAll('[data-hist]').forEach((el) => {
            el.addEventListener('click', () => this._renderReview(Number(el.dataset.hist)));
        });
        /* [R27-X12] 回填按钮：改/补结果后重渲染历史（点按钮不等于点条目，阻止冒泡到回看）。 */
        hist.querySelectorAll('[data-outcome-set]').forEach((el) => {
            el.addEventListener('click', (ev) => {
                ev.stopPropagation();
                this.app.setOutcome(Number(el.dataset.outcomeSet), el.dataset.outcomeVal);
                this._renderHistory();
            });
        });
    }
}
