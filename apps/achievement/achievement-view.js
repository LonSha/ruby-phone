/**
 * 成就簿 (Achievement App) - 视图组件
 * [P4-13] 两处真修复：
 *   ① 遮蔽改走判据出口 `achievementMask`（原写法判 `a.hidden`，而 666 条数据里没有这个字段
 *      ⇒ 167 条隐藏成就的名称与达成条件一直全暴露）；
 *   ② 新增「分类图鉴」段（每类完成度 + 隐藏遮蔽面 + 最近解锁），原来只有一个总百分比。
 */
import { achievementMask } from '../../config/achievement-codex.js';
import { esc } from '../../config/esc-face.js';

export class AchievementView {
  constructor(app) {
    this.app = app;
    this.currentCat = '全部';
    this.searchKeyword = '';
    this.container = null;
  }

  render(container) {
    this.container = container;
    const stats = this.app.data.getStats();
    /* 图鉴读数一次取好：顶部数字、分类段、列表遮蔽三处共用同一份（取两次必漂移）。 */
    const codex = this.app.data.codex();
    const known = codex.stats.total > 0;
    const numText = known ? (String(stats.unlocked) + ' / ' + String(stats.total) + ' 项') : '目录未就绪';
    const pctText = known ? (String(stats.percent) + '%') : '—';
    const barW = known ? Number(stats.percent || 0) : 0;
    const placeholder = '搜索 ' + (known ? String(codex.stats.total) : '全部') + ' 条成就名称、描述...';

    container.innerHTML = `
      <div class="ach-root">
        <header class="ach-header">
          <div class="ach-title-row">
            <button aria-label="返回" class="ach-back-btn" id="ach-back-btn"><i class="fa-solid fa-chevron-left"></i></button>
            <h2 class="ach-title">成就簿</h2>
            <div class="ach-header-spacer"></div>
          </div>
          <div class="ach-progress-card">
            <div class="ach-progress-left">
              <div class="ach-progress-trophy"><i class="fa-solid fa-trophy"></i></div>
              <div class="ach-progress-texts">
                <span class="ach-progress-title">全卡总览达成率</span>
                <span class="ach-progress-numbers">${numText}</span>
              </div>
            </div>
            <div class="ach-progress-percent">${pctText}</div>
          </div>
          <div class="ach-bar-container">
            <div class="ach-bar-fill" style="width: ${barW}%"></div>
          </div>

          <div class="ach-codex" id="ach-codex"></div>

          <div class="ach-search-row">
            <div class="ach-search-box">
              <i class="fa-solid fa-magnifying-glass"></i>
              <input type="text" id="ach-search-input" placeholder="${esc(placeholder)}" value="${esc(this.searchKeyword)}" />
            </div>
          </div>

          <nav class="ach-cat-nav" id="ach-cat-nav">
            <!-- 分类按钮动态填充 -->
          </nav>
        </header>

        <main class="ach-body">
          <div class="ach-list" id="ach-list">
            <!-- 成就列表动态填充 -->
          </div>
        </main>
      </div>
    `;

    this._bindHeaderEvents();
    this._renderCodex(codex);
    this._renderCategories();
    this._renderList();
  }

  /**
   * [P4-13] 分类图鉴段：每类完成度 + 隐藏遮蔽面 + 最近解锁。
   *   三态分开：目录没读到（no-catalog）写清「还没读到」，绝不写「0%」；
   *   目录空（empty）与「有目录但一条没解锁」也是两句话。
   *   隐藏类单列「谜 N」：它是遮蔽面，混进总百分比就看不出还剩多少谜。
   */
  _renderCodex(codex) {
    const host = this.container.querySelector('#ach-codex');
    if (!host) return;
    const b = codex || {};
    host.setAttribute('title', b.line || '');
    if (b.state !== 'ready') {
      host.innerHTML = '<div class="ach-codex-empty">' + esc(b.line || '图鉴读数不可用') + '</div>';
      return;
    }
    const cats = Array.isArray(b.cats) ? b.cats : [];
    let h = '<div class="ach-codex-head">分类图鉴</div><div class="ach-codex-grid">';
    for (const c of cats) {
      const pct = (c.percent === null || c.percent === undefined) ? '—' : (String(c.percent) + '%');
      h += '<div class="ach-codex-cell' + (c.secret ? ' ach-codex-secret' : '') + '">' +
        '<span class="ach-codex-cat">' + esc(c.cat) + '</span>' +
        '<span class="ach-codex-num">' + String(c.unlocked) + '/' + String(c.total) + '</span>' +
        '<span class="ach-codex-pct">' + pct +
        (c.secret && c.secretLocked ? (' · 谜 ' + String(c.secretLocked)) : '') + '</span>' +
        '</div>';
    }
    h += '</div>';
    if (b.hidden && b.hidden.cats) {
      h += '<div class="ach-codex-more">另有 ' + String(b.hidden.cats) + ' 类未列出</div>';
    }
    const recent = Array.isArray(b.recent) ? b.recent : [];
    if (recent.length) {
      h += '<div class="ach-codex-head">最近解锁</div><div class="ach-codex-recent">';
      for (const r of recent) {
        h += '<span class="ach-codex-tag">' + esc(r.name) + ' · ' + esc(r.cat) + '</span>';
      }
      h += '</div>';
      if (b.hidden && b.hidden.recent) {
        h += '<div class="ach-codex-more">另有 ' + String(b.hidden.recent) + ' 条未列出</div>';
      }
    }
    /* 对账缺口不藏：解锁记录里目录中不存在的条目要用户看得见（改版删条目后必现）。 */
    if (b.stats && b.stats.orphanUnlocked) {
      h += '<div class="ach-codex-more">另有 ' + String(b.stats.orphanUnlocked) + ' 条解锁记录不在目录里</div>';
    }
    host.innerHTML = h;
  }

  _renderCategories() {
    const nav = this.container.querySelector('#ach-cat-nav');
    if (!nav) return;
    const cats = ['全部', ...this.app.data.getCategories()];
    nav.innerHTML = cats.map(c => `
      <button class="ach-cat-pill ${c === this.currentCat ? 'active' : ''}" data-cat="${c}">
        ${c}
      </button>
    `).join('');

    nav.querySelectorAll('.ach-cat-pill').forEach(btn => {
      btn.addEventListener('click', () => {
        this.currentCat = btn.dataset.cat;
        nav.querySelectorAll('.ach-cat-pill').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        this._renderList();
      });
    });
  }

  _renderList() {
    const listContainer = this.container.querySelector('#ach-list');
    if (!listContainer) return;
    const achs = this.app.data.getAchievements(this.currentCat, this.searchKeyword);

    if (achs.length === 0) {
      listContainer.innerHTML = `<div class="ach-empty"><i class="fa-solid fa-crown"></i><p>未找到符合条件的成就</p></div>`;
      return;
    }

    listContainer.innerHTML = achs.map(a => {
      const isUnlocked = this.app.data.isUnlocked(a.id);
      /* 遮蔽只有一份实现（config/achievement-codex.js 的 achievementMask）：
       *   依据是目录里真有的 `cat === '隐藏'`，不是从来就不存在的 `a.hidden`。 */
      const v = achievementMask(a, isUnlocked);

      return `
        <div class="ach-card ${isUnlocked ? 'unlocked' : 'locked'} ${v.masked ? 'hidden' : ''}">
          <div class="ach-card-icon">
            <i class="${isUnlocked ? 'fa-solid fa-medal' : v.masked ? 'fa-solid fa-question' : 'fa-solid fa-lock'}"></i>
          </div>
          <div class="ach-card-main">
            <div class="ach-card-header">
              <span class="ach-card-name">${esc(v.name)}</span>
              <span class="ach-card-cat">${esc(v.cat)}</span>
            </div>
            <div class="ach-card-intro">${esc(v.intro)}</div>
            ${isUnlocked && v.comment ? `<div class="ach-card-comment">「${esc(v.comment)}」</div>` : ''}
          </div>
          ${isUnlocked ? '<div class="ach-card-check"><i class="fa-solid fa-circle-check"></i></div>' : ''}
        </div>
      `;
    }).join('');
  }

  _bindHeaderEvents() {
    this.container.querySelector('#ach-back-btn')?.addEventListener('click', () => {
      window.dispatchEvent(new CustomEvent('phone:goHome'));
    });

    const searchInput = this.container.querySelector('#ach-search-input');
    searchInput?.addEventListener('input', (e) => {
      this.searchKeyword = e.target.value;
      this._renderList();
    });
  }
}
