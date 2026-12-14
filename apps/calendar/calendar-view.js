import { ConditionReminderView } from '../affairs/condition-reminder-view.js';
import { captureSessionToken, guardSessionWrite } from '../../config/session-gate.js';
import { confirmEditOwner } from '../../config/edit-buffer-confirm.js';
import { bindEditBuffer } from '../../config/edit-buffer-binding.js';
/* [R25-X4] 日历头部的「剧情时间」也走日期格式真源。
 *   旧写法直接把上游给的 `2026年11月18日` 或自己拼的 `YYYY年M月D日` 贴出来，
 *   于是用户选了 `ymd` / `mdy` 对日历完全无感。 */
import { readFormatSettings as readTimeFormatSettings, formatDateParts, formatClockText } from '../../config/time-format.js';
/* ========================================================
 *  柚月小手机 (Yuzuki's Little Phone)
 *  日历视图层
 * ======================================================== */

export class CalendarView {
    constructor(app) {
        this.app = app;
        this._cssLoaded = false;
        this._cssLoadingPromise = null;
        this.selectedDate = this.getStoryDateParts();
        this.visibleYear = this.selectedDate.year;
        this.visibleMonth = this.selectedDate.month;
        this.addPanelOpen = false;
        this.monthPickerOpen = false;
        this.typePickerOpen = false;
        this.selectedMemoType = 'daily';
        this.draftMemoTitle = '';
        this.draftMemoTime = '';
        this.activeDeleteMemoId = '';
        this.detailMemoId = '';
        this.detailEditMode = false;
        this.detailTypePickerOpen = false;
        this.editMemoType = 'daily';
        this.editMemoTitle = '';
        this.editMemoTime = '';
        this.currentView = 'main';
        this.holidayDraftTitle = '';
        this.holidayDraftMonth = '';
        this.holidayDraftDay = '';
        /* [v4.41.0 · R5-X8] 本会话对某几期的**单次例外**（只动那一期；不落盘）。
         *   为什么只留在内存：计划原文「不接系统日历/闹钟」—— 这一屏是**预览**，
         *   用户看着结果决定要不要真改；真改仍走既有日程保存路径。 */
        this._recurrenceExceptions = [];
        /* [v4.44.0 · R5-O2] 待落笔的群投票凭据（取用一次后置 null）。
         *   `_votePrefillTried` 防「每次 render 都把用户改过的草稿覆盖回去」。 */
        this._voteHandoff = null;
        this._votePrefillTried = false;
        this._voteHandoffLine = '';
    }

    async loadCSS() {
        if (this._cssLoaded) return true;
        if (this._cssLoadingPromise) return this._cssLoadingPromise;

        const existingLink = document.getElementById('yzp-calendar-css');
        if (existingLink?.dataset?.loaded === '1' || existingLink?.sheet) {
            this._cssLoaded = true;
            return true;
        }

        const link = existingLink || document.createElement('link');
        link.id = 'yzp-calendar-css';
        link.rel = 'stylesheet';
        link.href = new URL('./calendar.css?v=20260527-calendar-polish', import.meta.url).href;
        this._cssLoadingPromise = new Promise(resolve => {
            let settled = false;
            const finish = () => {
                if (settled) return;
                settled = true;
                link.dataset.loaded = '1';
                this._cssLoaded = true;
                resolve(true);
            };
            link.addEventListener('load', finish, { once: true });
            link.addEventListener('error', finish, { once: true });
            setTimeout(finish, 1200);
        });
        if (!existingLink) document.head.appendChild(link);
        return this._cssLoadingPromise;
    }

    getHeroImageUrl(theme = 'light', storyDate = null) {
        const holidayIcon = this.getHeroHolidayIcon(storyDate);
        const filename = holidayIcon || this.getDefaultHeroImage(theme);
        return new URL(`./assets/${filename}`, import.meta.url).href;
    }

    getDefaultHeroImage(theme = 'light') {
        return theme === 'dark' ? 'calendar-theme-d.png' : 'calendar-theme.png';
    }

    getDefaultHeroImageUrl(theme = 'light') {
        return new URL(`./assets/${this.getDefaultHeroImage(theme)}`, import.meta.url).href;
    }

    getHeroHolidayIcon(storyDate = null) {
        const selectedHoliday = this.getHeroHolidayForDate(this.selectedDate);
        const storyHoliday = storyDate ? this.getHeroHolidayForDate(storyDate) : null;
        return selectedHoliday?.heroIcon || storyHoliday?.heroIcon || '';
    }

    getHeroHolidayForDate(dateParts) {
        if (!dateParts) return null;
        const dateKey = this.toDateKey(dateParts);
        const holidays = this.app.calendarData.getHolidaysByDate?.(dateKey) || [];
        return holidays.find(item => item?.heroIcon) || null;
    }

    getAssetUrl(filename) {
        return new URL(`./assets/${filename}`, import.meta.url).href;
    }

    async render(options = {}) {
        await this.loadCSS();
        const storyDate = this.getStoryDateParts();
        if (options.syncStoryDate || !this.selectedDate) {
            this.selectedDate = storyDate;
            this.visibleYear = storyDate.year;
            this.visibleMonth = storyDate.month;
        }
        const theme = this.app.calendarData.getTheme();
        if (this.currentView === 'settings') {
            this.renderSettings(theme);
            return;
        }
        /* [v4.44.0 · R5-O2] 打开「添加备忘录」时，若有一份**待落笔的群投票凭据**，
         *   把它取来预填进表单：这一步就是「补日期与时段」。
         *   ★ 这里是 `pending` 而不是 `consume`：打开表单看一眼又关掉**不该丢掉凭据**
         *     （取用即清会让用户白丢一份转交，比谎报更难收拾）。清掉它的时机只有一个：
         *     用户显式提交且建成了（App 层 `commitVoteHandoff` 里清）。 */
        if (this.addPanelOpen && !this._votePrefillTried) {
            this._votePrefillTried = true;
            let h = null;
            try { h = this.app.pendingVoteHandoff?.() || null; } catch (_e) { h = null; }
            if (h) {
                this._voteHandoff = h;
                /* ★ 每次打开表单都按**这份凭据**重铺草稿：上一轮用户改到一半又关掉的内容
                 *   不该把下一次的预填盖住（那份内容已随关面板丢弃，不是他的输入）。 */
                this.draftMemoTitle = String(h.title || '').slice(0, 160);
                this.draftMemoTime = String(h.time || '').slice(0, 16);
                /* 投票来的活动默认落在「活动」类型上（用户仍可在表单里改）。 */
                this.selectedMemoType = 'event';
            } else {
                this._voteHandoff = null;
            }
        }
        if (!this.addPanelOpen) {
            /* 关掉表单后再开：允许重新预填**同一份**（若还没建）或**下一份**转交。
             *   ★ 只清内存态，不动 store 里的草稿 —— 关面板 = 不新建，不是 = 丢掉。 */
            this._votePrefillTried = false;
            this._voteHandoff = null;
        }
        const heroHolidayIcon = this.getHeroHolidayIcon(storyDate);
        const heroUrl = this.getHeroImageUrl(theme, storyDate);
        const defaultHeroUrl = this.getDefaultHeroImageUrl(theme);
        const html = `
            <div class="yzp-calendar-app yzp-calendar-theme-${theme}">
                <header class="yzp-calendar-header">
                    <div class="yzp-calendar-header-left">
                        <button type="button" class="yzp-calendar-icon-btn" id="yzp-calendar-theme-toggle" aria-label="切换日夜模式">
                            <i class="fa-solid ${theme === 'dark' ? 'fa-sun' : 'fa-moon'}"></i>
                        </button>
                    </div>
                    <button type="button" class="yzp-calendar-month-btn" id="yzp-calendar-jump-story">
                        <span>${this.visibleMonth}月</span>
                        <i class="fa-solid fa-caret-down"></i>
                    </button>
                    <div class="yzp-calendar-header-actions">
                        <button type="button" class="yzp-calendar-icon-btn" id="yzp-calendar-add-open" aria-label="添加备忘">
                            <i class="fa-solid fa-plus"></i>
                        </button>
                    </div>
                </header>
                <main class="yzp-calendar-main">
                    <div class="yzp-calendar-hero ${heroHolidayIcon ? 'is-holiday' : ''}" aria-hidden="true">
                        <img src="${this.escapeAttr(heroUrl)}" data-default-src="${this.escapeAttr(defaultHeroUrl)}" onerror="this.onerror=null;this.src=this.dataset.defaultSrc;this.closest('.yzp-calendar-hero')?.classList.remove('is-holiday');" alt="">
                    </div>
                    ${this.renderLifeClockStrip()}
                    ${this.renderCalendarGrid(storyDate)}
                    ${this.renderMemoSection(storyDate)}
                </main>
                ${this.addPanelOpen ? this.renderAddPanel() : ''}
                ${this.monthPickerOpen ? this.renderMonthPicker(storyDate) : ''}
                ${this.detailMemoId ? this.renderMemoDetail() : ''}
            </div>
        `;

        this.app.phoneShell.setContent(html, 'calendar-main');
        /* [v4.180.0] 只让**最后一次** render 排的回调去挂监听。
         *   本视图的主屏与设置屏共用同一个 .phone-view-current 节点（setContent 换的是
         *   它的子节点），所以按节点身份判重在这里无效；同帧两次 render 会让两个 rAF
         *   回调都落在最后那一次的内容上，监听就挂了两份：主题按钮一次点下去翻两次，
         *   等于点了没反应，还可能连排两次重绘。渲染序号法只认最后那一个。 */
        const _seq = (this._renderSeq = (Number(this._renderSeq) || 0) + 1);
        requestAnimationFrame(() => {
            if (_seq !== this._renderSeq) return;
            this.bindEvents();
            const host = document.querySelector('.phone-view-current .yzp-calendar-main');
            if (host) { const slot = document.createElement('div'); host.appendChild(slot); new ConditionReminderView(this.app).render(slot); }
        });
    }

    /* ══ [v4.99.4 · R11-X3] 今日视图的生活流条 ════════════════════════════
     * 【验收语要求「静置 30 分钟 → 日历真多出事件**且能说出触发来源**」】
     *   这一条就是「能说出来源」那一半：把最近一步的推进计数与其可读摘要（提醒标题）直接画在日历上方。
     *   ★ 只读：推进计数的唯一写方是时钟（本层不写任何键）；读不到就如实显示 why，不隐藏这一行。
     *   为什么不在读不到时直接返空：那会让「没装配」与「没推进」在界面上长得一模一样。 */
    lifeClockFace() {
        try {
            const call = this.app && typeof this.app.lifeClockFace === 'function' ? () => this.app.lifeClockFace() : null;
            if (!call) return { ok: false, why: 'no_app_face', line: '生活流：日历侧无读数口' };
            return call();
        } catch (_e) {
            return { ok: false, why: 'read_threw', line: '生活流：读不到' };
        }
    }
    renderLifeClockStrip() {
        const face = this.lifeClockFace();
        const line = String((face && face.line) || '');
        const ok = !!(face && face.ok);
        const recent = (ok && Array.isArray(face.recent) && face.recent.length) ? face.recent[0] : null;
        const detail = (recent && Array.isArray(recent.detail) && recent.detail.length) ? recent.detail[0] : null;
        const titles = (detail && Array.isArray(detail.alertTitles)) ? detail.alertTitles : [];
        const why = detail && detail.why && detail.why !== 'ok' ? detail.why : '';
        const steps = ok ? Number(face.steps || 0) : 0;
        return `
            <div class="yzp-calendar-lifeclock ${ok ? 'is-ok' : 'is-unknown'}" data-status="${this.escapeAttr(String((face && face.status) || 'unmounted'))}">
                <span class="yzp-lifeclock-line">${this.escapeHtml(line)}</span>
                ${why ? `<span class="yzp-lifeclock-why">上一步异常：${this.escapeHtml(why)}</span>` : ''}
                ${titles.length ? `<span class="yzp-lifeclock-src">最近一步来源：${this.escapeHtml(titles.slice(0, 2).join(' / '))}</span>` : ''}
                ${ok && steps === 0 ? '<span class="yzp-lifeclock-src">还没有推进过（静置后会自己出现）</span>' : ''}
            </div>`;
    }
    renderCalendarGrid(storyDate) {
        const weeks = ['日', '一', '二', '三', '四', '五', '六'];
        const days = this.buildMonthDays(this.visibleYear, this.visibleMonth);
        const selectedKey = this.toDateKey(this.selectedDate);
        const storyKey = this.toDateKey(storyDate);
        const storyTs = this.dateSerial(storyDate);
        const memoDateMap = this.app.calendarData.getMemoDatesForMonth(this.visibleYear, this.visibleMonth);
        const hasStoryDateInCurrentMonth = storyDate.year === this.visibleYear && storyDate.month === this.visibleMonth;
        const featuredKey = hasStoryDateInCurrentMonth ? storyKey : selectedKey;
        const storyStickerLight = this.getAssetUrl('2.png');
        const storyStickerDark = this.getAssetUrl('1.png');

        return `
            <section class="yzp-calendar-board">
                <div class="yzp-calendar-week-row">
                    ${weeks.map((day, index) => `<div class="yzp-calendar-weekday ${index === 0 || index === 6 ? 'is-weekend' : ''}">${day}</div>`).join('')}
                </div>
                <div class="yzp-calendar-day-grid">
                    ${days.map(day => {
                        if (!day.inMonth) {
                            return '<div class="yzp-calendar-day yzp-calendar-day-empty" aria-hidden="true"></div>';
                        }
                        const key = this.toDateKey(day);
                        const dayTs = this.dateSerial(day);
                        const weekdayIndex = this.getWeekdayIndex(day.year, day.month, day.day);
                        const relation = dayTs < storyTs ? 'is-past' : (key === storyKey ? 'is-today' : 'is-future');
                        const isStoryDay = key === storyKey;
                        const isFeaturedDay = key === featuredKey;
                        const hasMemo = memoDateMap.has(key) && !isFeaturedDay;
                        const classes = [
                            'yzp-calendar-day',
                            day.inMonth ? 'is-current-month' : 'is-muted',
                            relation,
                            weekdayIndex === 0 || weekdayIndex === 6 ? 'is-weekend' : '',
                            hasMemo ? 'has-memo' : '',
                            key === selectedKey && !isFeaturedDay ? 'is-selected' : '',
                            isStoryDay ? 'is-story-day' : '',
                            isFeaturedDay ? 'is-featured-day' : ''
                        ].filter(Boolean).join(' ');
                        return `
                            <button type="button" class="${classes}" data-date-key="${key}" aria-label="${key}">
                                ${isFeaturedDay ? `<span class="yzp-calendar-story-sticker" aria-hidden="true"><img class="yzp-calendar-story-sticker-light" src="${this.escapeAttr(storyStickerLight)}" alt=""><img class="yzp-calendar-story-sticker-dark" src="${this.escapeAttr(storyStickerDark)}" alt=""></span>` : ''}
                                <span class="yzp-calendar-day-number">${day.day}</span>
                                ${hasMemo ? '<span class="yzp-calendar-memo-dot-mark" aria-hidden="true"></span>' : ''}
                            </button>
                        `;
                    }).join('')}
                </div>
            </section>
        `;
    }

    renderMemoSection(storyDate) {
        const selectedKey = this.toDateKey(this.selectedDate);
        const memos = this.app.calendarData.getCalendarItemsByDate(selectedKey);
        if (!memos.length) return '';

        return `
            <section class="yzp-calendar-memo-panel">
                <div class="yzp-calendar-memo-list">
                    ${memos.map(memo => this.renderMemoItem(memo)).join('')}
                </div>
            </section>
        `;
    }

    renderAddPanel() {
        const dateLabel = `${this.selectedDate.month}月${this.selectedDate.day}日 ${this.getWeekdayLabel(this.selectedDate)}`;
        const selectedType = this.getMemoTypeInfo(this.selectedMemoType);
        return `
            <div class="yzp-calendar-add-overlay" id="yzp-calendar-add-overlay">
                <section class="yzp-calendar-add-sheet">
                    <div class="yzp-calendar-add-head">
                        <div>
                            <div class="yzp-calendar-add-title">
                                <button type="button" class="yzp-calendar-add-title-icon" id="yzp-calendar-open-settings" aria-label="日历设置">
                                    <i class="fa-solid fa-gear"></i>
                                    <b>API</b>
                                </button>
                                <span>添加备忘录</span>
                            </div>
                            <div class="yzp-calendar-add-date">${this.escapeHtml(dateLabel)}</div>
                        </div>
                        <button type="button" class="yzp-calendar-icon-btn" id="yzp-calendar-add-close" aria-label="关闭">
                            <i class="fa-solid fa-xmark"></i>
                        </button>
                    </div>
                    <form class="yzp-calendar-add-form" id="yzp-calendar-add-form" autocomplete="off">
                        ${this._voteHandoff ? `
                        <div class="yzp-calendar-vote-handoff" id="yzp-calendar-vote-handoff">
                            <div class="yzp-calendar-vote-handoff-head">来自群投票</div>
                            <div class="yzp-calendar-vote-handoff-body">${this.escapeHtml(String(this._voteHandoff.title || ''))}${Array.isArray(this._voteHandoff.participants) && this._voteHandoff.participants.length ? '（' + this._voteHandoff.participants.length + ' 人：' + this.escapeHtml(this._voteHandoff.participants.join('、')) + '）' : ''}</div>
                            <div class="yzp-calendar-vote-handoff-foot">**还没成事项** —— 补上日期与时段再提交；投票胜出只是安排建议。</div>
                        </div>
                        ` : ''}
                        <textarea class="yzp-calendar-memo-input" id="yzp-calendar-memo-input" maxlength="160" placeholder="输入备忘内容">${this.escapeHtml(this.draftMemoTitle)}</textarea>
                        <input class="yzp-calendar-time-input" id="yzp-calendar-time-input" maxlength="16" placeholder="时间，例如 19:00" value="${this.escapeAttr(this.draftMemoTime)}">
                        <div class="yzp-calendar-type-wrap">
                            <button type="button" class="yzp-calendar-type-select" id="yzp-calendar-type-toggle" aria-expanded="${this.typePickerOpen ? 'true' : 'false'}">
                                <span>${this.escapeHtml(selectedType.label)}</span>
                                <i class="fa-solid fa-chevron-down"></i>
                            </button>
                            ${this.typePickerOpen ? `
                                <div class="yzp-calendar-type-menu" id="yzp-calendar-type-menu">
                                    ${this.getMemoTypes().map(type => `
                                        <button type="button" class="yzp-calendar-type-option ${type.id === selectedType.id ? 'is-active' : ''}" data-calendar-type="${this.escapeAttr(type.id)}">
                                            ${this.escapeHtml(type.label)}
                                        </button>
                                    `).join('')}
                                </div>
                            ` : ''}
                        </div>
                        <div class="yzp-calendar-add-actions">
                            <button type="button" class="yzp-calendar-cancel-btn" id="yzp-calendar-add-cancel">取消</button>
                            <button type="submit" class="yzp-calendar-submit-btn">添加</button>
                        </div>
                    </form>
                </section>
            </div>
        `;
    }

    renderSettings(theme) {
        const promptManager = this.getPromptManager();
        const worldbookManager = window.VirtualPhone?.worldbookManager;
        const prompt = this.getSchedulePromptConfig(promptManager);
        const holidays = this.app.calendarData.getHolidays();
        const reminderAdvanceMinutes = this.app.calendarData.getReminderAdvanceMinutes();
        const html = `
            <div class="yzp-calendar-app yzp-calendar-theme-${theme}">
                <header class="yzp-calendar-settings-header">
                    <button type="button" class="yzp-calendar-icon-btn" id="yzp-calendar-settings-back" aria-label="返回">
                        <i class="fa-solid fa-chevron-left"></i>
                    </button>
                    <div class="yzp-calendar-settings-title">日历设置</div>
                    <span aria-hidden="true"></span>
                </header>
                <main class="yzp-calendar-settings-body">
                    <section class="yzp-calendar-settings-section">
                        <div class="yzp-calendar-setting-row">
                            <div>
                                <div class="yzp-calendar-settings-label">日程提醒</div>
                                <div class="yzp-calendar-settings-desc">剧情时间经过日程时间后，只提醒一次；跨天跳转不补提醒。</div>
                            </div>
                            <label class="yzp-calendar-switch">
                                <input type="checkbox" id="yzp-calendar-reminder-toggle" ${this.app.calendarData.isReminderEnabled() ? 'checked' : ''}>
                                <span></span>
                            </label>
                        </div>
                        <div class="yzp-calendar-setting-row">
                            <div>
                                <div class="yzp-calendar-settings-label">提前提醒</div>
                                <div class="yzp-calendar-settings-desc">AI 写入的是日程开始时间，提醒会提前指定分钟触发；填 0 表示准点提醒。</div>
                            </div>
                            <input class="yzp-calendar-reminder-advance-input" id="yzp-calendar-reminder-advance" type="number" inputmode="numeric" min="0" max="1440" step="1" value="${reminderAdvanceMinutes}">
                        </div>
                    </section>
                    <section class="yzp-calendar-settings-section">
                        <div class="yzp-calendar-setting-row">
                            <div>
                                <div class="yzp-calendar-settings-label">自动补全日程</div>
                                <div class="yzp-calendar-settings-desc">开启后，若今天及未来没有普通日程，会在 API 空闲时自动规划。</div>
                            </div>
                            <label class="yzp-calendar-switch">
                                <input type="checkbox" id="yzp-calendar-auto-schedule-toggle" ${this.app.calendarData.isAutoScheduleEnabled() ? 'checked' : ''}>
                                <span></span>
                            </label>
                        </div>
                    </section>
                    <section class="yzp-calendar-settings-section">
                        <div class="yzp-calendar-setting-row">
                            <div>
                                <div class="yzp-calendar-settings-label">使用酒馆世界书</div>
                                <div class="yzp-calendar-settings-desc">日历独立保存所选世界书与条目。</div>
                            </div>
                            <label class="yzp-calendar-switch">
                                <input type="checkbox" id="yzp-calendar-worldbook-toggle" ${(worldbookManager?.getEnabled?.('calendar') ?? true) ? 'checked' : ''}>
                                <span></span>
                            </label>
                        </div>
                        <div class="phone-prompt-fold" data-default-open="false">
                            <div class="phone-prompt-fold-header">
                                <div class="phone-prompt-fold-main">
                                    <div class="phone-prompt-fold-title">世界书选择</div>
                                    <div class="phone-prompt-fold-desc">展开后选择日历可使用的世界书条目。</div>
                                </div>
                                <i class="fa-solid fa-chevron-right phone-prompt-fold-arrow"></i>
                            </div>
                            <div class="phone-prompt-fold-content">
                                <div id="yzp-calendar-worldbook-list">
                                    <div class="phone-worldbook-status">正在读取当前可用世界书...</div>
                                </div>
                            </div>
                        </div>
                    </section>
                    <section class="yzp-calendar-settings-section">
                        <div class="phone-prompt-fold" data-default-open="false">
                            <div class="phone-prompt-fold-header">
                                <div class="phone-prompt-fold-main">
                                    <div class="phone-prompt-fold-title">设定节日</div>
                                    <div class="phone-prompt-fold-desc">固定月日循环，可按世界观修改日期或新增节日。</div>
                                </div>
                                <i class="fa-solid fa-chevron-right phone-prompt-fold-arrow"></i>
                            </div>
                            <div class="phone-prompt-fold-content">
                                <div class="yzp-calendar-holiday-list">
                                    ${holidays.map(holiday => this.renderHolidaySettingRow(holiday)).join('')}
                                </div>
                                <form class="yzp-calendar-holiday-add" id="yzp-calendar-holiday-add-form" autocomplete="off">
                                    <input class="yzp-calendar-holiday-title" id="yzp-calendar-holiday-title" maxlength="80" placeholder="节日名" value="${this.escapeAttr(this.holidayDraftTitle)}">
                                    <input class="yzp-calendar-holiday-month" id="yzp-calendar-holiday-month" inputmode="numeric" maxlength="2" placeholder="月" value="${this.escapeAttr(this.holidayDraftMonth)}">
                                    <input class="yzp-calendar-holiday-day" id="yzp-calendar-holiday-day" inputmode="numeric" maxlength="2" placeholder="日" value="${this.escapeAttr(this.holidayDraftDay)}">
                                    <button type="submit" class="yzp-calendar-submit-btn">添加</button>
                                </form>
                            </div>
                        </div>
                    </section>
                    <section class="yzp-calendar-settings-section">
                        <div class="phone-prompt-fold" data-default-open="false">
                            <div class="phone-prompt-fold-header">
                                <div class="phone-prompt-fold-main">
                                    <div class="phone-prompt-fold-title">${this.escapeHtml(prompt.name || '日程规划提示词')}</div>
                                    <div class="phone-prompt-fold-desc">${this.escapeHtml(prompt.description || '默认折叠，展开后可编辑完整提示词。')}</div>
                                </div>
                                <i class="fa-solid fa-chevron-right phone-prompt-fold-arrow"></i>
                            </div>
                            <div class="phone-prompt-fold-content">
                                ${promptManager?.renderPromptPresetControls?.('calendar', 'schedule') || ''}
                                <textarea class="yzp-calendar-prompt-editor" id="yzp-calendar-schedule-prompt" spellcheck="false">${this.escapeHtml(prompt.content || '')}</textarea>
                                <div class="yzp-calendar-settings-actions">
                                    <button type="button" class="yzp-calendar-cancel-btn" id="yzp-calendar-reset-prompt">恢复默认</button>
                                    <button type="button" class="yzp-calendar-submit-btn" id="yzp-calendar-save-prompt">保存提示词</button>
                                </div>
                            </div>
                        </div>
                    </section>
                    <section class="yzp-calendar-settings-section">
                        <div class="yzp-calendar-settings-label">自动规划</div>
                        <div class="yzp-calendar-settings-desc">根据角色卡、用户信息、世界书和最近剧情生成可写入日历的待办。</div>
                        <button type="button" class="yzp-calendar-generate-btn ${this.app.isGeneratingSchedule ? 'is-loading' : ''}" id="yzp-calendar-settings-generate" ${this.app.isGeneratingSchedule ? 'disabled' : ''}>
                            <i class="fa-solid fa-wand-magic-sparkles"></i>
                            <span>${this.app.isGeneratingSchedule ? '规划中...' : '自动规划'}</span>
                        </button>
                    </section>
                    ${this._recPassHtml()}
                </main>
            </div>
        `;

        this.app.phoneShell.setContent(html, 'calendar-settings');
        const _seq = (this._renderSeq = (Number(this._renderSeq) || 0) + 1);
        requestAnimationFrame(() => {
            if (_seq !== this._renderSeq) return;
            this.bindEvents();
        });
    }

    renderHolidaySettingRow(holiday) {
        const id = String(holiday?.id || '');
        const active = holiday?.globalReminder === true;
        return `
            <div class="yzp-calendar-holiday-row" data-holiday-row="${this.escapeAttr(id)}">
                <input class="yzp-calendar-holiday-title" data-holiday-title="${this.escapeAttr(id)}" maxlength="80" value="${this.escapeAttr(holiday?.title || '')}" aria-label="节日名">
                <input class="yzp-calendar-holiday-month" data-holiday-month="${this.escapeAttr(id)}" inputmode="numeric" maxlength="2" value="${this.escapeAttr(holiday?.month || '')}" aria-label="月份">
                <input class="yzp-calendar-holiday-day" data-holiday-day="${this.escapeAttr(id)}" inputmode="numeric" maxlength="2" value="${this.escapeAttr(holiday?.day || '')}" aria-label="日期">
                <button type="button" class="yzp-calendar-holiday-alarm ${active ? 'is-active' : ''}" data-holiday-global-reminder="${this.escapeAttr(id)}" aria-label="全局提醒">
                    <i class="fa-regular fa-clock"></i>
                </button>
                <button type="button" class="yzp-calendar-holiday-save" data-holiday-save="${this.escapeAttr(id)}" aria-label="保存">
                    <i class="fa-regular fa-floppy-disk"></i>
                </button>
                <button type="button" class="yzp-calendar-holiday-delete" data-holiday-settings-delete="${this.escapeAttr(id)}" aria-label="删除">
                    <i class="fa-regular fa-trash-can"></i>
                </button>
            </div>
        `;
    }

    renderMonthPicker(storyDate) {
        return `
            <div class="yzp-calendar-month-overlay" id="yzp-calendar-month-overlay">
                <section class="yzp-calendar-month-sheet">
                    <div class="yzp-calendar-month-head">
                        <button type="button" class="yzp-calendar-small-btn" id="yzp-calendar-picker-prev-year" aria-label="上一年">
                            <i class="fa-solid fa-chevron-left"></i>
                        </button>
                        <div class="yzp-calendar-picker-year">${this.visibleYear}年</div>
                        <button type="button" class="yzp-calendar-small-btn" id="yzp-calendar-picker-next-year" aria-label="下一年">
                            <i class="fa-solid fa-chevron-right"></i>
                        </button>
                    </div>
                    <div class="yzp-calendar-month-grid">
                        ${Array.from({ length: 12 }, (_, index) => {
                            const month = index + 1;
                            const classes = [
                                'yzp-calendar-month-choice',
                                month === this.visibleMonth ? 'is-active' : '',
                                this.visibleYear === storyDate.year && month === storyDate.month ? 'is-story-month' : ''
                            ].filter(Boolean).join(' ');
                            return `<button type="button" class="${classes}" data-calendar-month="${month}">${month}月</button>`;
                        }).join('')}
                    </div>
                    <div class="yzp-calendar-month-actions">
                        <button type="button" class="yzp-calendar-cancel-btn" id="yzp-calendar-picker-story">剧情时间</button>
                        <button type="button" class="yzp-calendar-submit-btn" id="yzp-calendar-picker-close">完成</button>
                    </div>
                </section>
            </div>
        `;
    }

    renderMemoItem(memo) {
        const type = this.normalizeMemoType(memo.type);
        const typeIconUrl = this.getMemoTypeIconUrl(type);
        const memoId = String(memo.id || '');
        const showDelete = this.activeDeleteMemoId === memoId;
        const isGlobalReminder = memo.globalReminder === true;
        const isHoliday = memo?.isHoliday === true;
        const memoTitle = this.escapeHtml(memo.title);
        const memoTime = String(memo.time || '').trim();
        const memoLine = memoTime
            ? `<span class="yzp-calendar-memo-time-inline">${this.escapeHtml(memoTime)}</span><span class="yzp-calendar-memo-dot">·</span>${memoTitle}`
            : memoTitle;
        return `
            <div class="yzp-calendar-memo-item yzp-calendar-memo-type-${this.escapeAttr(type)} ${isHoliday ? 'is-holiday' : ''} ${showDelete ? 'show-delete' : ''}" data-memo-id="${this.escapeAttr(memoId)}" ${isHoliday ? `data-holiday-id="${this.escapeAttr(memo.holidayId || '')}"` : ''}>
                <span class="yzp-calendar-memo-type-icon" aria-hidden="true">
                    <img src="${this.escapeAttr(typeIconUrl)}" data-default-src="${this.escapeAttr(this.getAssetUrl('hd.png'))}" onerror="this.onerror=null;this.src=this.dataset.defaultSrc;" alt="">
                </span>
                <div class="yzp-calendar-memo-copy">
                    <div class="yzp-calendar-memo-text">${memoLine}</div>
                    ${isHoliday ? '' : `<label><input type="checkbox" data-calendar-memory="${this.escapeAttr(memoId)}" ${memo.memoryScope ? 'checked' : ''}> 允许记忆读取</label>`}
                </div>
                <button type="button" class="yzp-calendar-global-reminder-btn ${isGlobalReminder ? 'is-active' : ''}" ${isHoliday ? `data-holiday-global-reminder="${this.escapeAttr(memo.holidayId || '')}"` : `data-memo-global-reminder="${this.escapeAttr(memoId)}"`} aria-label="全局提醒">
                    <i class="fa-regular fa-clock"></i>
                </button>
                <button type="button" class="yzp-calendar-delete-btn" ${isHoliday ? `data-holiday-delete="${this.escapeAttr(memo.holidayId || '')}"` : `data-memo-delete="${this.escapeAttr(memoId)}"`} aria-label="删除">
                    <i class="fa-regular fa-trash-can"></i>
                </button>
            </div>
        `;
    }

    renderMemoDetail() {
        const memo = this.findMemoById(this.detailMemoId);
        if (!memo) return '';
        const type = this.normalizeMemoType(memo.type);
        const displayType = this.detailEditMode ? this.normalizeMemoType(this.editMemoType) : type;
        const selectedType = this.getMemoTypeInfo(displayType);
        const iconUrl = this.getMemoTypeIconUrl(displayType);
        const titleValue = this.detailEditMode ? this.editMemoTitle : memo.title;
        const timeValue = this.detailEditMode ? this.editMemoTime : memo.time;
        return `
            <div class="yzp-calendar-detail-overlay" id="yzp-calendar-detail-overlay">
                <section class="yzp-calendar-detail-sheet">
                    <div class="yzp-calendar-detail-head">
                        <span class="yzp-calendar-detail-icon" aria-hidden="true"><img src="${this.escapeAttr(iconUrl)}" alt=""></span>
                        <div class="yzp-calendar-detail-meta">
                            <div class="yzp-calendar-detail-type">${this.escapeHtml(selectedType.label)}</div>
                            <div class="yzp-calendar-detail-date">${this.escapeHtml(this.formatDateLabel(this.selectedDate))}${timeValue ? ` ${this.escapeHtml(timeValue)}` : ''}</div>
                        </div>
                        <div class="yzp-calendar-detail-actions">
                            ${this.detailEditMode ? '' : `
                                <button type="button" class="yzp-calendar-icon-btn" id="yzp-calendar-detail-edit" aria-label="编辑">
                                    <i class="fa-regular fa-pen-to-square"></i>
                                </button>
                            `}
                            <button type="button" class="yzp-calendar-icon-btn" id="yzp-calendar-detail-close" aria-label="关闭">
                                <i class="fa-solid fa-xmark"></i>
                            </button>
                        </div>
                    </div>
                    ${this.detailEditMode ? `
                        <form class="yzp-calendar-edit-form" id="yzp-calendar-edit-form" autocomplete="off">
                            <textarea class="yzp-calendar-memo-input yzp-calendar-edit-input" id="yzp-calendar-edit-input" maxlength="160">${this.escapeHtml(titleValue)}</textarea>
                            <input class="yzp-calendar-time-input" id="yzp-calendar-edit-time-input" maxlength="16" placeholder="时间，例如 19:00" value="${this.escapeAttr(timeValue)}">
                            <div class="yzp-calendar-type-wrap">
                                <button type="button" class="yzp-calendar-type-select" id="yzp-calendar-edit-type-toggle" aria-expanded="${this.detailTypePickerOpen ? 'true' : 'false'}">
                                    <span>${this.escapeHtml(selectedType.label)}</span>
                                    <i class="fa-solid fa-chevron-down"></i>
                                </button>
                                ${this.detailTypePickerOpen ? `
                                    <div class="yzp-calendar-type-menu yzp-calendar-edit-type-menu" id="yzp-calendar-edit-type-menu">
                                        ${this.getMemoTypes().map(item => `
                                            <button type="button" class="yzp-calendar-type-option ${item.id === selectedType.id ? 'is-active' : ''}" data-calendar-edit-type="${this.escapeAttr(item.id)}">
                                                ${this.escapeHtml(item.label)}
                                            </button>
                                        `).join('')}
                                    </div>
                                ` : ''}
                            </div>
                            <div class="yzp-calendar-edit-actions">
                                <button type="button" class="yzp-calendar-cancel-btn" id="yzp-calendar-edit-cancel">取消</button>
                                <button type="submit" class="yzp-calendar-submit-btn">保存</button>
                            </div>
                        </form>
                    ` : `
                        <div class="yzp-calendar-detail-body">${this.escapeHtml(memo.title)}</div>
                        ${this.renderRecurrenceBlock(memo)}
                        ${this.renderCommitmentActions(memo)}
                    `}
                </section>
            </div>
        `;
    }

    /**
     * [v4.41.0 · R5-X8] 周期与单次例外区块。
     *
     * 【这一面治的欠债】日历侧既有 `isRecurringType` **只认生日/纪念日**；
     *   而「每周三晚八点」这种固定时段与「只改第二周」这件事在界面上没有落点。
     *
     * 【两条纪律】
     *   ① 展开与例外全走 `app.recurrenceFace()` / `app.recurrenceWithExceptions()`
     *      （控制器转交纯契约件）—— 本视图**不自己算规则**；
     *   ② 「跳过」与「取消」必须**分句显示**（前者系列仍在、后者不再生成）。
     */
    renderRecurrenceBlock(memo) {
        let face = null;
        try { face = this.app?.recurrenceFace?.(memo, 4) || null; } catch (_e) { face = null; }
        if (!face) return '';
        /* 非周期日程不画这一块（不占版面）。 */
        if (face.state !== 'recurring') return '';
        const rows = (() => {
            let applied = null;
            try { applied = this.app?.recurrenceWithExceptions?.(memo, this._recurrenceExceptions || [], 4) || null; } catch (_e) { applied = null; }
            return (applied && Array.isArray(applied.occurrences)) ? applied.occurrences : [];
        })();
        const rowHtml = rows.map((o) => {
            const act = String(o.action || '');
            const tag = act === 'move' ? '改到 ' + String(o.at || '')
                : (act === 'skip' ? '跳过（系列仍在）'
                    : (act === 'cancel' ? '取消（不再生成）'
                        : (act === 'unknown' ? '这一次没被改动（动作名不认识）' : '照常')));
            return '<div class="yzp-calendar-recur-row" data-index="' + String(o.index) + '">第 ' + String(o.index + 1) + ' 期 · ' + this.escapeHtml(tag) + '</div>';
        }).join('');
        return `
            <div class="yzp-calendar-recur-block" id="yzp-calendar-recur-block">
                <div class="yzp-calendar-recur-title">周期与单次例外</div>
                <div class="yzp-calendar-recur-hint">改某一期只动那一期；「跳过」与「取消」是两件事。</div>
                <div class="yzp-calendar-recur-rows">${rowHtml}</div>
                <div class="yzp-calendar-recur-actions">
                    <button type="button" class="yzp-calendar-recur-btn" data-recur-act="move" data-recur-index="1">改第二期</button>
                    <button type="button" class="yzp-calendar-recur-btn" data-recur-act="skip" data-recur-index="2">跳过第三期</button>
                    <button type="button" class="yzp-calendar-recur-btn" data-recur-act="cancel" data-recur-index="3">取消第四期</button>
                </div>
            </div>
        `;
    }

    commitmentForMemo(memo) {
        const sourceId = String(memo?.commitmentSourceId || '');
        if (!sourceId) return null;
        return this.app.loadCommitments?.().items?.find(item => item.id === sourceId) || null;
    }

    renderCommitmentActions(memo) {
        const item = this.commitmentForMemo(memo);
        if (!item) return '';
        const statusText = { confirmed: '已确认', rescheduled: '已改期' }[item.status] || item.status;
        return `
            <div class="yzp-calendar-commitment-box" data-commitment-id="${this.escapeAttr(item.id)}">
                <div class="yzp-calendar-commitment-status">约定 · ${this.escapeHtml(statusText)}</div>
                <label class="yzp-calendar-commitment-field">改到
                    <input class="yzp-calendar-time-input" id="yzp-calendar-commitment-date" maxlength="32" value="${this.escapeAttr(item.dateKey)}" inputmode="numeric">
                </label>
                <div class="yzp-calendar-commitment-actions">
                    <button type="button" data-commitment-action="reschedule" data-commitment-id="${this.escapeAttr(item.id)}">改期</button>
                    <button type="button" data-commitment-action="fulfill" data-commitment-id="${this.escapeAttr(item.id)}">完成</button>
                    <button type="button" data-commitment-action="cancel" data-commitment-id="${this.escapeAttr(item.id)}">取消约定</button>
                </div>
            </div>`;
    }

    bindEvents() {
        const editorRoot = document.querySelector('.phone-view-current') || document;
        for (const [id, target, field] of [
            ['yzp-calendar-memo-input', 'new:' + this.toDateKey(this.selectedDate) + ':title', 'draftMemoTitle'],
            ['yzp-calendar-time-input', 'new:' + this.toDateKey(this.selectedDate) + ':time', 'draftMemoTime'],
            ['yzp-calendar-edit-input', 'edit:' + this.detailMemoId + ':title', 'editMemoTitle'],
            ['yzp-calendar-edit-time-input', 'edit:' + this.detailMemoId + ':time', 'editMemoTime']
        ]) {
            const input = editorRoot.querySelector('#' + id);
            bindEditBuffer(this.app.storage, 'calendarApp', target, input);
            input?.addEventListener('input', () => { this[field] = input.value; });
        }
        const root = document.querySelector('.phone-view-current .yzp-calendar-app');
        if (!root) return;
        this.bindPromptFoldToggles(root);
        this._bindRecPassEvents(root);

        root.querySelector('#yzp-calendar-theme-toggle')?.addEventListener('click', () => {
            const current = this.app.calendarData.getTheme();
            this.app.calendarData.setTheme(current === 'dark' ? 'light' : 'dark');
            this.render();
        });
        root.querySelector('#yzp-calendar-jump-story')?.addEventListener('click', () => {
            this.monthPickerOpen = true;
            this.render();
        });
        root.querySelector('#yzp-calendar-add-open')?.addEventListener('click', () => {
            this.addPanelOpen = true;
            this.render();
            setTimeout(() => {
                document.querySelector('.phone-view-current #yzp-calendar-memo-input')?.focus?.();
            }, 50);
        });
        root.querySelectorAll('.yzp-calendar-day').forEach(btn => {
            btn.addEventListener('click', () => {
                const parsed = this.parseDateKey(btn.dataset.dateKey);
                if (!parsed) return;
                this.selectedDate = parsed;
                this.visibleYear = parsed.year;
                this.visibleMonth = parsed.month;
                this.render();
            });
        root.querySelector('#yzp-calendar-add-overlay')?.addEventListener('click', (e) => {
            if (e.target?.id !== 'yzp-calendar-add-overlay') return;
            this.addPanelOpen = false;
            this.typePickerOpen = false;
            /* [v4.44.0 · R5-O2] 关掉表单 = 放弃这份凭据：**取消不新建**（验收原文）。
             *   凭据是「一次性的落笔机会」，用户关掉面板就不再预填下一次。 */
            this._voteHandoff = null;
            this._voteHandoffLine = '';
            this.render();
        });
        root.querySelector('#yzp-calendar-add-close')?.addEventListener('click', () => {
            this.addPanelOpen = false;
            this.typePickerOpen = false;
            this._voteHandoff = null;
            this._voteHandoffLine = '';
            this.render();
        });
        root.querySelector('#yzp-calendar-add-cancel')?.addEventListener('click', () => {
            this.addPanelOpen = false;
            this.typePickerOpen = false;
            this._voteHandoff = null;
            this._voteHandoffLine = '';
            this.render();
        });
        });
        root.querySelector('#yzp-calendar-open-settings')?.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            this.captureAddDraft(root);
            this.addPanelOpen = false;
            this.typePickerOpen = false;
            this.currentView = 'settings';
            this.render();
        });
        root.querySelector('#yzp-calendar-settings-back')?.addEventListener('click', () => {
            this.currentView = 'main';
            this.render();
        });
        root.querySelector('#yzp-calendar-reminder-toggle')?.addEventListener('change', (e) => {
            const enabled = this.app.calendarData.setReminderEnabled(!!e.target.checked);
            if (enabled) {
                this.app.checkScheduleReminders(window.VirtualPhone?.timeManager?.getCurrentStoryTime?.());
            }
            this.app.phoneShell?.showNotification?.('日历提醒', enabled ? '已开启日程提醒' : '已关闭日程提醒', '📅');
        });
        root.querySelector('#yzp-calendar-reminder-advance')?.addEventListener('change', (e) => {
            const value = this.app.calendarData.setReminderAdvanceMinutes(e.target.value);
            e.target.value = String(value);
            this.app.phoneShell?.showNotification?.('日历提醒', value > 0 ? `将提前 ${value} 分钟提醒` : '已设为准点提醒', '📅');
        });
        root.querySelector('#yzp-calendar-auto-schedule-toggle')?.addEventListener('change', (e) => {
            const enabled = this.app.calendarData.setAutoScheduleEnabled(!!e.target.checked);
            if (enabled) {
                window.VirtualPhone?._scheduleAutoCalendarIfNeeded?.({ reason: 'settings_enabled', forceCheck: true, delay: 800 });
            }
            this.app.phoneShell?.showNotification?.('日历', enabled ? '已开启自动补全日程' : '已关闭自动补全日程', '📅');
        });
        const calendarWorldbookList = root.querySelector('#yzp-calendar-worldbook-list');
        const worldbookManager = window.VirtualPhone?.worldbookManager;
        if (calendarWorldbookList && worldbookManager) {
            worldbookManager.renderWorldbookSelector(calendarWorldbookList, 'calendar');
        }
        root.querySelector('#yzp-calendar-worldbook-toggle')?.addEventListener('change', async (e) => {
            const enabled = !!e.target.checked;
            await worldbookManager?.setEnabled?.('calendar', enabled);
            if (calendarWorldbookList && worldbookManager) {
                await worldbookManager.renderWorldbookSelector(calendarWorldbookList, 'calendar');
            }
            this.app.phoneShell?.showNotification?.('日历', enabled ? '已开启世界书注入' : '已关闭世界书注入', '📅');
        });
        root.querySelector('#yzp-calendar-holiday-add-form')?.addEventListener('submit', (e) => {
            e.preventDefault();
            const titleInput = root.querySelector('#yzp-calendar-holiday-title');
            const monthInput = root.querySelector('#yzp-calendar-holiday-month');
            const dayInput = root.querySelector('#yzp-calendar-holiday-day');
            const holiday = this.app.calendarData.addHoliday({
                title: titleInput?.value,
                month: monthInput?.value,
                day: dayInput?.value,
                globalReminder: true
            });
            if (!holiday) {
                this.app.phoneShell?.showNotification?.('日历', '请填写有效的节日名称和日期', '📅');
                return;
            }
            this.holidayDraftTitle = '';
            this.holidayDraftMonth = '';
            this.holidayDraftDay = '';
            this.app.phoneShell?.showNotification?.('日历', '已添加设定节日', '📅');
            this.render();
        });
        root.querySelectorAll('[data-holiday-save]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                const id = btn.dataset.holidaySave;
                const row = btn.closest('[data-holiday-row]');
                const saved = this.app.calendarData.updateHoliday(id, {
                    title: row?.querySelector('[data-holiday-title]')?.value,
                    month: row?.querySelector('[data-holiday-month]')?.value,
                    day: row?.querySelector('[data-holiday-day]')?.value
                });
                this.app.phoneShell?.showNotification?.('日历', saved ? '已保存设定节日' : '节日日期无效', '📅');
                if (saved) this.render();
            });
        });
        root.querySelector('#yzp-calendar-save-prompt')?.addEventListener('click', () => {
            const promptManager = this.getPromptManager();
            const textarea = root.querySelector('#yzp-calendar-schedule-prompt');
            const content = String(textarea?.value || '');
            try {
                promptManager?.updateActivePromptUserPreset?.('calendar', 'schedule', content) ?? promptManager?.updatePrompt?.('calendar', 'schedule', content);
                this.app.phoneShell?.showNotification?.('保存成功', '日历提示词已更新', '✅');
            } catch (error) {
                this.app.phoneShell?.showNotification?.('保存失败', error?.message || '提示词保存失败', '⚠️');
            }
        });
        root.querySelector('#yzp-calendar-reset-prompt')?.addEventListener('click', () => {
            const promptManager = this.getPromptManager();
            const defaultContent = promptManager?.resetPromptToDefault?.('calendar', 'schedule')
                ?? promptManager?.getDefaultPrompts?.()?.calendar?.schedule?.content
                ?? '';
            const textarea = root.querySelector('#yzp-calendar-schedule-prompt');
            if (textarea) textarea.value = defaultContent;
            this.app.phoneShell?.showNotification?.('已恢复', '已恢复默认提示词', '🔄');
        });
        root.querySelector('#yzp-calendar-settings-generate')?.addEventListener('click', async () => {
            await this.app.generateScheduleMemos();
        });
        this.getPromptManager()?.bindPromptPresetControls?.(root, 'calendar', 'schedule', '#yzp-calendar-schedule-prompt', {
            notify: (title, message, icon) => this.app.phoneShell?.showNotification?.(title, message, icon)
        });
        root.querySelector('#yzp-calendar-type-toggle')?.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            this.captureAddDraft(root);
            this.typePickerOpen = !this.typePickerOpen;
            this.render();
        });
        root.querySelectorAll('[data-calendar-type]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                this.captureAddDraft(root);
                this.selectedMemoType = this.normalizeMemoType(btn.dataset.calendarType);
                this.typePickerOpen = false;
                this.render();
            });
        });
        root.querySelector('#yzp-calendar-add-form')?.addEventListener('submit', async (e) => {
            e.preventDefault();
            const titleInput = root.querySelector('#yzp-calendar-memo-input');
            const timeInput = root.querySelector('#yzp-calendar-time-input');
            const title = String(titleInput?.value || '').trim();
            if (!title) {
                this.app.phoneShell?.showNotification?.('日历', '请先输入备忘内容', '📅');
                titleInput?.focus?.();
                return;
            }
            const dateKey = this.toDateKey(this.selectedDate);
            const time = String(timeInput?.value || '').trim();
            const type = this.selectedMemoType || 'daily';
            if (this._pendingMemoConfirmation?.inFlight
                && this._pendingMemoConfirmation.sessionId === this.app.storage?.currentConversationId) return;
            /* [v4.44.0 · R5-O2] 这份表单是从**群投票转交**来的：走交接口提交，
             *   由它一次做完「建日程 + 建约定 + 记幂等台账」，并把回执如实回报。
             *   ★ 只有用户**显式提交**才走这里 —— 打开表单、预填、关掉，一个字节都不写。
             *   ★ 台账在交接口里判重：同一场投票重复转交再提交，不会双建。 */
            let memoId = null;
            if (this._voteHandoff) {
                const handoff = this._voteHandoff;
                let receipt = null;
                try {
                    receipt = this.app.commitVoteHandoff?.({ dateKey, title, time, type }) || null;
                } catch (_e) { receipt = null; }
                const ok = !!receipt?.ok;
                this.app.phoneShell?.showNotification?.(
                    '日历',
                    String(receipt?.line || (ok ? '已建立日历事项。' : '没能建立日历事项。')),
                    ok ? '📅' : '⚠️'
                );
                if (ok) {
                    memoId = receipt.memo?.id || null;
                    this._pendingMemoConfirmation = { sessionId: this.app.storage?.currentConversationId, id: memoId, inFlight: true };
                    this._voteHandoff = null;
                    this._voteHandoffLine = '';
                } else {
                    /* 没建成：**保住**这份凭据与用户填的内容，让用户改完再提交。 */
                    this._voteHandoff = handoff;
                    this.addPanelOpen = true;
                    this.render();
                    return;
                }
            } else {
                const prior = this._pendingMemoConfirmation;
                if (prior?.inFlight && prior.sessionId === this.app.storage?.currentConversationId) return;
                const sameSessionMemo = prior?.sessionId === this.app.storage?.currentConversationId
                    && this.app.calendarData.getMemos().some(item => item?.id === prior.id);
                if (sameSessionMemo) {
                    memoId = prior.id;
                    if (!this.app.calendarData.updateMemo(memoId, { dateKey, title, time, type })) return;
                } else {
                    memoId = this.app.calendarData.addMemo({ dateKey, title, time, type })?.id;
                }
                this._pendingMemoConfirmation = { sessionId: this.app.storage?.currentConversationId, id: memoId, inFlight: true };
            }
            const submittedTitle = titleInput?.value;
            const submittedTime = timeInput?.value;
            const sessionToken = captureSessionToken(this.app.storage);
            const receipt = await confirmEditOwner(this.app.storage, this.app.calendarData.memoKey,
                (items) => Array.isArray(items) && items.some(item => memoId && item?.id === memoId
                    && item.dateKey === dateKey && item.title === title.slice(0, 160)
                    && item.time === time.slice(0, 16) && item.type === this.app.calendarData.normalizeType(type)));
            if (!receipt.saved) {
                if (this._pendingMemoConfirmation?.id === memoId) this._pendingMemoConfirmation.inFlight = false;
                this.app.phoneShell?.showNotification?.('日历', '保存未确认，文字仍保留；请检查连接', '⚠️');
                return;
            }
            await titleInput?._rubyEditBuffer?.settle(receipt, submittedTitle);
            await timeInput?._rubyEditBuffer?.settle(receipt, submittedTime);
            const completed = this._pendingMemoConfirmation;
            if (completed?.id !== memoId || !guardSessionWrite(this.app.storage, sessionToken, 'calendar-memo-submit')
                || document.querySelector('.phone-view-current .yzp-calendar-app') !== root
                || root.querySelector('#yzp-calendar-memo-input') !== titleInput
                || root.querySelector('#yzp-calendar-time-input') !== timeInput
                || titleInput?.value !== submittedTitle || timeInput?.value !== submittedTime) {
                if (completed?.id === memoId) completed.inFlight = false;
                return;
            }
            this._pendingMemoConfirmation = null;
            if (type === 'date') {
                const context = this.app._getContext?.() || {};
                const proposed = this.app.proposeCommitmentFromMemo?.({
                    actor: context.name2 || '角色',
                    with: context.name1 || '玩家',
                    content: title,
                    dateKey,
                    time,
                    place: '',
                    eventKey: `memo:${memoId}`
                });
                if (proposed?.ok && proposed.item?.status === 'proposed') {
                    this.app.confirmCommitmentById?.(proposed.item.id, `memo-confirm:${memoId}`);
                }
            }
            this.addPanelOpen = false;
            this.typePickerOpen = false;
            this.selectedMemoType = 'daily';
            this.draftMemoTitle = '';
            this.draftMemoTime = '';
            this.render();
        });
        root.querySelector('#yzp-calendar-month-overlay')?.addEventListener('click', (e) => {
            if (e.target?.id !== 'yzp-calendar-month-overlay') return;
            this.monthPickerOpen = false;
            this.render();
        });
        root.querySelector('#yzp-calendar-picker-close')?.addEventListener('click', () => {
            this.monthPickerOpen = false;
            this.render();
        });
        root.querySelector('#yzp-calendar-picker-story')?.addEventListener('click', () => {
            const storyDate = this.getStoryDateParts();
            this.selectedDate = storyDate;
            this.visibleYear = storyDate.year;
            this.visibleMonth = storyDate.month;
            this.monthPickerOpen = false;
            this.render();
        });
        root.querySelector('#yzp-calendar-picker-prev-year')?.addEventListener('click', () => {
            this.visibleYear -= 1;
            this.render();
        });
        root.querySelector('#yzp-calendar-picker-next-year')?.addEventListener('click', () => {
            this.visibleYear += 1;
            this.render();
        });
        root.querySelectorAll('[data-calendar-month]').forEach(btn => {
            btn.addEventListener('click', () => {
                const month = Number.parseInt(btn.dataset.calendarMonth, 10);
                if (!Number.isFinite(month)) return;
                this.visibleMonth = month;
                const maxDay = this.getDaysInMonth(this.visibleYear, this.visibleMonth);
                this.selectedDate = {
                    year: this.visibleYear,
                    month: this.visibleMonth,
                    day: Math.min(this.selectedDate.day, maxDay)
                };
                this.monthPickerOpen = false;
                this.render();
            });
        });
        root.querySelectorAll('.yzp-calendar-memo-item').forEach(item => {
            const memoId = String(item.dataset.memoId || '');
            const holidayId = String(item.dataset.holidayId || '');
            let pressTimer = null;
            let longPressOpened = false;
            const clearPress = () => {
                if (pressTimer) {
                    clearTimeout(pressTimer);
                    pressTimer = null;
                }
            };
            const openDelete = (e) => {
                e?.preventDefault?.();
                e?.stopPropagation?.();
                longPressOpened = true;
                this.activeDeleteMemoId = memoId;
                this.render();
            };
            item.addEventListener('touchstart', () => {
                clearPress();
                pressTimer = setTimeout(() => openDelete(), 520);
            }, { passive: true });
            item.addEventListener('touchend', clearPress);
            item.addEventListener('touchcancel', clearPress);
            item.addEventListener('mousedown', (e) => {
                if (e.button !== 0) return;
                clearPress();
                pressTimer = setTimeout(() => openDelete(e), 520);
            });
            item.addEventListener('mouseup', clearPress);
            item.addEventListener('mouseleave', clearPress);
            item.addEventListener('contextmenu', openDelete);
            item.addEventListener('click', (e) => {
                if (e.target?.closest?.('.yzp-calendar-delete-btn, .yzp-calendar-global-reminder-btn, [data-calendar-memory]')) return;
                if (longPressOpened) {
                    longPressOpened = false;
                    return;
                }
                if (holidayId) return;
                this.detailMemoId = memoId;
                this.detailEditMode = false;
                this.detailTypePickerOpen = false;
                this.activeDeleteMemoId = '';
                this.render();
            });
        });
        root.querySelector('#yzp-calendar-detail-overlay')?.addEventListener('click', (e) => {
            if (e.target?.id !== 'yzp-calendar-detail-overlay') return;
            this.closeMemoDetail();
            this.render();
        });
        root.querySelector('#yzp-calendar-detail-close')?.addEventListener('click', () => {
            this.closeMemoDetail();
            this.render();
        });
        root.querySelectorAll('[data-commitment-action]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                const id = btn.dataset.commitmentId;
                const action = btn.dataset.commitmentAction;
                if (action === 'reschedule') {
                    const dateKey = String(root.querySelector('#yzp-calendar-commitment-date')?.value || '').trim();
                    const result = this.app.rescheduleCommitmentById?.(id, { dateKey, reason: '日历改期' });
                    if (result?.ok && result.changed) {
                        const parts = this.parseDateKey(dateKey);
                        if (parts) {
                            this.selectedDate = parts;
                            this.visibleYear = parts.year;
                            this.visibleMonth = parts.month;
                        }
                    }
                } else if (action === 'fulfill') {
                    this.app.fulfillCommitmentById?.(id);
                    this.closeMemoDetail();
                } else if (action === 'cancel') {
                    this.app.cancelCommitmentById?.(id, '日历取消');
                    this.closeMemoDetail();
                }
                this.render();
            });
        });
        root.querySelector('#yzp-calendar-detail-edit')?.addEventListener('click', () => {
            this.startMemoEdit(this.detailMemoId);
            this.render();
            setTimeout(() => {
                document.querySelector('.phone-view-current #yzp-calendar-edit-input')?.focus?.();
            }, 50);
        });
        root.querySelector('#yzp-calendar-edit-cancel')?.addEventListener('click', () => {
            this.detailEditMode = false;
            this.detailTypePickerOpen = false;
            this.render();
        });
        root.querySelector('#yzp-calendar-edit-type-toggle')?.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            this.captureEditDraft(root);
            this.detailTypePickerOpen = !this.detailTypePickerOpen;
            this.render();
        });
        root.querySelectorAll('[data-calendar-edit-type]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                this.captureEditDraft(root);
                this.editMemoType = this.normalizeMemoType(btn.dataset.calendarEditType);
                this.detailTypePickerOpen = false;
                this.render();
            });
        });
        root.querySelector('#yzp-calendar-edit-form')?.addEventListener('submit', async (e) => {
            e.preventDefault();
            const sessionId = this.app.storage?.currentConversationId;
            if (this._pendingMemoEdit?.sessionId === sessionId) return;
            const titleInput = root.querySelector('#yzp-calendar-edit-input');
            const timeInput = root.querySelector('#yzp-calendar-edit-time-input');
            const title = String(titleInput?.value || '').trim();
            if (!title) {
                this.app.phoneShell?.showNotification?.('日历', '请先输入备忘内容', '📅');
                titleInput?.focus?.();
                return;
            }
            const saved = this.app.calendarData.updateMemo(this.detailMemoId, {
                title,
                time: String(timeInput?.value || '').trim(),
                type: this.editMemoType || 'daily'
            });
            if (!saved) return;
            const submittedTitle = titleInput?.value;
            const submittedTime = timeInput?.value;
            const submittedId = this.detailMemoId;
            const sessionToken = captureSessionToken(this.app.storage);
            const submittedType = this.app.calendarData.normalizeType(this.editMemoType || 'daily');
            const pending = { sessionId, id: submittedId };
            this._pendingMemoEdit = pending;
            try {
            const receipt = await confirmEditOwner(this.app.storage, this.app.calendarData.memoKey,
                (items) => Array.isArray(items) && items.some(item => item?.id === submittedId
                    && item.title === title.slice(0, 160) && item.time === String(submittedTime || '').trim().slice(0, 16)
                    && item.type === submittedType));
            if (!receipt.saved) {
                this.app.phoneShell?.showNotification?.('日历', '保存未确认，文字仍保留；请检查连接', '⚠️');
                return;
            }
            await titleInput?._rubyEditBuffer?.settle(receipt, submittedTitle);
            await timeInput?._rubyEditBuffer?.settle(receipt, submittedTime);
            if (!guardSessionWrite(this.app.storage, sessionToken, 'calendar-memo-edit')
                || document.querySelector('.phone-view-current .yzp-calendar-app') !== root
                || root.querySelector('#yzp-calendar-edit-input') !== titleInput
                || root.querySelector('#yzp-calendar-edit-time-input') !== timeInput
                || this.detailMemoId !== submittedId || titleInput?.value !== submittedTitle || timeInput?.value !== submittedTime) return;
            this.detailEditMode = false;
            this.detailTypePickerOpen = false;
            this.render();
            } finally {
                if (this._pendingMemoEdit === pending) this._pendingMemoEdit = null;
            }
        });
        root.querySelectorAll('[data-memo-delete]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                this.app.calendarData.deleteMemo(btn.dataset.memoDelete);
                this.activeDeleteMemoId = '';
                this.render();
            });
        });
        /* [v4.41.0 · R5-X8] 单次例外的三个动作（**只动点名的那一期**）。
         *   本处只把选择记进内存预览，**不写盘**（计划原文「不接系统日历/闹钟」）；
         *   用户看着结果决定要不要真改。 */
        root.querySelectorAll('[data-recur-act]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                const act = String(btn.dataset.recurAct || '');
                const idx = Number(btn.dataset.recurIndex);
                if (!act || !Number.isInteger(idx)) return;
                const rest = (this._recurrenceExceptions || []).filter((x) => Number(x.index) !== idx);
                rest.push(act === 'move'
                    ? { index: idx, action: 'move', at: '周五 20:00' }
                    : { index: idx, action: act });
                this._recurrenceExceptions = rest;
                this.render();
                const word = act === 'move' ? '已把这一期改到别的时间' : (act === 'skip' ? '这一期已跳过（系列仍在）' : '这一期已取消（不再生成）');
                this.app.phoneShell?.showNotification?.('日历', word, '📅');
            });
        });
        root.querySelectorAll('[data-holiday-settings-delete]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                this.app.calendarData.deleteHoliday(btn.dataset.holidaySettingsDelete);
                this.render();
            });
        });
        root.querySelectorAll('[data-holiday-delete]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                this.app.calendarData.deleteHoliday(btn.dataset.holidayDelete);
                this.activeDeleteMemoId = '';
                this.render();
            });
        });
        root.querySelectorAll('[data-calendar-memory]').forEach(btn => {
            btn.addEventListener('click', event => {
                event.stopPropagation();
                const enabled = btn.checked;
                if (!this.app.calendarData.setMemoryAccess(btn.dataset.calendarMemory, enabled)) {
                    this.app.phoneShell?.showNotification?.('日历', '未找到当前聊天，授权未更改');
                    btn.checked = !enabled;
                    return;
                }
                this.render();
            });
        });
        root.querySelectorAll('[data-memo-global-reminder]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                const enabled = this.app.calendarData.toggleGlobalReminder(btn.dataset.memoGlobalReminder);
                this.activeDeleteMemoId = btn.dataset.memoGlobalReminder || '';
                this.render();
                this.app.phoneShell?.showNotification?.('日历', enabled ? '已加入全局提醒' : '已取消全局提醒', '📅');
            });
        });
        root.querySelectorAll('[data-holiday-global-reminder]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                const enabled = this.app.calendarData.toggleHolidayGlobalReminder(btn.dataset.holidayGlobalReminder);
                this.activeDeleteMemoId = btn.closest('.yzp-calendar-memo-item')?.dataset?.memoId || '';
                this.render();
                this.app.phoneShell?.showNotification?.('日历', enabled ? '节日已加入全局提醒' : '节日已取消全局提醒', '📅');
            });
        });
    }

    shiftMonth(delta) {
        let nextMonth = this.visibleMonth + delta;
        let nextYear = this.visibleYear;
        while (nextMonth < 1) {
            nextMonth += 12;
            nextYear -= 1;
        }
        while (nextMonth > 12) {
            nextMonth -= 12;
            nextYear += 1;
        }
        this.visibleYear = nextYear;
        this.visibleMonth = nextMonth;
        const maxDay = this.getDaysInMonth(this.visibleYear, this.visibleMonth);
        this.selectedDate = {
            year: this.visibleYear,
            month: this.visibleMonth,
            day: Math.min(this.selectedDate.day, maxDay)
        };
        this.render();
    }

    startMemoEdit(id) {
        const memo = this.findMemoById(id);
        if (!memo) return;
        this.detailEditMode = true;
        this.detailTypePickerOpen = false;
        this.editMemoTitle = String(memo.title || '').slice(0, 160);
        this.editMemoTime = String(memo.time || '').slice(0, 16);
        this.editMemoType = this.normalizeMemoType(memo.type);
    }

    closeMemoDetail() {
        this.detailMemoId = '';
        this.detailEditMode = false;
        this.detailTypePickerOpen = false;
        this.editMemoTitle = '';
        this.editMemoTime = '';
        this.editMemoType = 'daily';
    }

    buildMonthDays(year, month) {
        const startOffset = this.getWeekdayIndex(year, month, 1);
        const daysInMonth = this.getDaysInMonth(year, month);
        const prevMonth = month === 1 ? 12 : month - 1;
        const prevYear = month === 1 ? year - 1 : year;
        const nextMonth = month === 12 ? 1 : month + 1;
        const nextYear = month === 12 ? year + 1 : year;
        const prevDays = this.getDaysInMonth(prevYear, prevMonth);
        const cells = [];

        for (let i = startOffset - 1; i >= 0; i -= 1) {
            cells.push({ year: prevYear, month: prevMonth, day: prevDays - i, inMonth: false });
        }
        for (let day = 1; day <= daysInMonth; day += 1) {
            cells.push({ year, month, day, inMonth: true });
        }
        let nextDay = 1;
        while (cells.length % 7 !== 0 || cells.length < 42) {
            cells.push({ year: nextYear, month: nextMonth, day: nextDay, inMonth: false });
            nextDay += 1;
        }
        return cells.slice(0, 42);
    }

    getDaysInMonth(year, month) {
        if ([1, 3, 5, 7, 8, 10, 12].includes(month)) return 31;
        if ([4, 6, 9, 11].includes(month)) return 30;
        return this.isLeapYear(year) ? 29 : 28;
    }

    dateSerial(dateParts) {
        return (Number(dateParts.year) * 372) + (Number(dateParts.month) * 31) + Number(dateParts.day);
    }

    getMemoTypes() {
        return [
            { id: 'daily', label: '日常' },
            { id: 'work', label: '工作' },
            { id: 'date', label: '约会' },
            { id: 'birthday', label: '生日' },
            { id: 'anniversary', label: '纪念日' },
            { id: 'study', label: '学习' },
            { id: 'travel', label: '出行' },
            { id: 'health', label: '健康' },
            { id: 'money', label: '账单' },
            { id: 'event', label: '活动' }
        ];
    }

    normalizeMemoType(type) {
        const value = String(type || '').trim();
        return this.getMemoTypes().some(item => item.id === value) ? value : 'daily';
    }

    getMemoTypeInfo(type) {
        return this.getMemoTypes().find(item => item.id === this.normalizeMemoType(type)) || this.getMemoTypes()[0];
    }

    getMemoTypeIconUrl(type) {
        const iconMap = {
            daily: 'rc.png',
            work: 'gz.png',
            date: 'yh.png',
            birthday: 'sr.png',
            anniversary: 'jnr.png',
            study: 'xx.png',
            travel: 'cx.png',
            health: 'jk.png',
            money: 'zd.png',
            event: 'hd.png'
        };
        return this.getAssetUrl(iconMap[this.normalizeMemoType(type)] || iconMap.daily);
    }

    findMemoById(id) {
        const safeId = String(id || '');
        return this.app.calendarData.getMemos().find(memo => String(memo?.id || '') === safeId) || null;
    }

    getPromptManager() {
        const promptManager = window.VirtualPhone?.promptManager;
        if (promptManager && !promptManager._loaded) {
            promptManager.ensureLoaded();
        }
        return promptManager;
    }

    getSchedulePromptConfig(promptManager = null) {
        const manager = promptManager || this.getPromptManager();
        let prompt = manager?.prompts?.calendar?.schedule;
        if (!prompt) {
            const defaultPrompt = manager?.getDefaultPrompts?.()?.calendar?.schedule;
            if (defaultPrompt) prompt = { ...defaultPrompt };
        }
        return prompt || {
            name: '📅 日程规划',
            description: '日历自动规划待办日程的提示词',
            content: ''
        };
    }

    bindPromptFoldToggles(root) {
        if (!root) return;
        root.querySelectorAll('.phone-prompt-fold').forEach(fold => {
            if (fold.dataset.foldInited !== '1') {
                fold.dataset.foldInited = '1';
                fold.classList.toggle('is-open', String(fold.dataset.defaultOpen || '').toLowerCase() === 'true');
            }
        });
        root.querySelectorAll('.phone-prompt-fold-header').forEach(header => {
            if (header.dataset.foldBound === '1') return;
            header.dataset.foldBound = '1';
            header.addEventListener('click', () => {
                const fold = header.closest('.phone-prompt-fold');
                if (!fold) return;
                fold.classList.toggle('is-open');
            });
        });
    }

    formatDateLabel(dateParts) {
        return `${dateParts.month}月${dateParts.day}日 ${this.getWeekdayLabel(dateParts)}`;
    }

    captureAddDraft(root) {
        this.draftMemoTitle = String(root?.querySelector?.('#yzp-calendar-memo-input')?.value || '').slice(0, 160);
        this.draftMemoTime = String(root?.querySelector?.('#yzp-calendar-time-input')?.value || '').slice(0, 16);
    }

    captureEditDraft(root) {
        this.editMemoTitle = String(root?.querySelector?.('#yzp-calendar-edit-input')?.value || '').slice(0, 160);
        this.editMemoTime = String(root?.querySelector?.('#yzp-calendar-edit-time-input')?.value || '').slice(0, 16);
    }

    isLeapYear(year) {
        return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
    }

    getWeekdayIndex(year, month, day) {
        const mathIndex = this.getCalculatedWeekdayIndex(year, month, day);
        const storyAnchor = this.getStoryWeekdayAnchor();
        if (storyAnchor) {
            const storyMathIndex = this.getCalculatedWeekdayIndex(storyAnchor.year, storyAnchor.month, storyAnchor.day);
            if (storyMathIndex >= 0) {
                const delta = ((mathIndex - storyMathIndex) % 7 + 7) % 7;
                return (storyAnchor.weekdayIndex + delta) % 7;
            }
        }
        return mathIndex;
    }

    getCalculatedWeekdayIndex(year, month, day) {
        const tm = window.VirtualPhone?.timeManager;
        const weekday = tm?.calculateWeekdayFromDate
            ? tm.calculateWeekdayFromDate(year, month, day)
            : this.calculateWeekdayFromDate(year, month, day);
        return ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'].indexOf(weekday);
    }

    getStoryWeekdayAnchor() {
        const storyTime = this.getStoryTime();
        const weekdayIndex = this.getWeekdayIndexFromText(storyTime?.weekday);
        if (weekdayIndex < 0) return null;

        const match = String(storyTime?.date || '').match(/(\d{1,6})[-\/年]\s*(\d{1,2})[-\/月]\s*(\d{1,2})\s*日?/);
        if (!match) return null;

        return {
            year: Number.parseInt(match[1], 10),
            month: Number.parseInt(match[2], 10),
            day: Number.parseInt(match[3], 10),
            weekdayIndex
        };
    }

    getWeekdayIndexFromText(weekday = '') {
        const normalized = String(weekday || '').trim().replace(/^周/, '星期').replace('星期天', '星期日');
        return ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'].indexOf(normalized);
    }

    calculateWeekdayFromDate(year, month, day) {
        let y = year;
        let m = month;
        if (m < 3) {
            m += 12;
            y -= 1;
        }
        const q = day;
        const k = y % 100;
        const j = Math.floor(y / 100);
        const h = ((q + Math.floor((13 * (m + 1)) / 5) + k + Math.floor(k / 4) + Math.floor(j / 4) - 2 * j) % 7 + 7) % 7;
        return ['星期六', '星期日', '星期一', '星期二', '星期三', '星期四', '星期五'][h];
    }

    getStoryDateParts() {
        const storyTime = this.getStoryTime();
        const match = String(storyTime?.date || '').match(/(\d{1,6})[-\/年]\s*(\d{1,2})[-\/月]\s*(\d{1,2})\s*日?/);
        if (match) {
            return {
                year: Number.parseInt(match[1], 10),
                month: Number.parseInt(match[2], 10),
                day: Number.parseInt(match[3], 10)
            };
        }
        const now = new Date();
        return { year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate() };
    }

    getStoryTimeLabel() {
        const storyTime = this.getStoryTime();
        const face = readTimeFormatSettings(this.app?.storage);
        const style = face.settings.dateStyle;
        /* 只有**能解析成三元组**的剧情日期才重排格式；解不出来的原样贴出，
         * 不许用「今天」冒充（那会把剧情纪年换成公历）。 */
        const src = String(storyTime?.date || '').trim();
        const m = src.match(/(\d{1,6})[-\/年]\s*(\d{1,2})[-\/月]\s*(\d{1,2})\s*日?/);
        const parsed = m
            ? formatDateParts({ year: Number(m[1]), month: Number(m[2]), day: Number(m[3]) }, style)
            : null;
        const date = parsed
            || src
            || formatDateParts(this.selectedDate, style)
            || '';
        const time = formatClockText(String(storyTime?.time || ''), face.settings);
        const weekday = storyTime?.weekday || this.getWeekdayLabel(this.selectedDate);
        return `剧情时间 ${date} ${weekday}${time ? ` ${time}` : ''}`;
    }

    getStoryTime() {
        const tm = window.VirtualPhone?.timeManager;
        return tm?.getCurrentStoryTime?.() || tm?.getCurrentTime?.() || null;
    }

    getWeekdayLabel(dateParts) {
        const weekdays = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
        const weekdayIndex = this.getWeekdayIndex(dateParts.year, dateParts.month, dateParts.day);
        if (weekdayIndex >= 0) return weekdays[weekdayIndex];
        return this.calculateWeekdayFromDate(dateParts.year, dateParts.month, dateParts.day);
    }

    toDateKey(dateParts) {
        return [
            String(dateParts.year).padStart(4, '0'),
            String(dateParts.month).padStart(2, '0'),
            String(dateParts.day).padStart(2, '0')
        ].join('-');
    }

    parseDateKey(dateKey) {
        const match = String(dateKey || '').match(/^(\d{1,6})-(\d{2})-(\d{2})$/);
        if (!match) return null;
        return {
            year: Number.parseInt(match[1], 10),
            month: Number.parseInt(match[2], 10),
            day: Number.parseInt(match[3], 10)
        };
    }

    escapeHtml(text) {
        return String(text ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    escapeAttr(text) {
        return this.escapeHtml(text).replace(/`/g, '&#96;');
    }
    /* ========== [R29-CD1] 日历 · 周期 / 交接 / 空档 / 承诺（第二遍卡） ==========
     * 面在 apps/calendar/rec-face.js；本页只摆出来 + 把按钮接到 app 出口与 shiftMonth。
     * 诚实边界：本页不替任何一条日程编内容。 */
    _recPassState() {
        if (!this._recPassStateObj || typeof this._recPassStateObj !== 'object') {
            this._recPassStateObj = { source: '', keyword: '', page: 1, size: 6 };
        }
        return this._recPassStateObj;
    }
    _recPassHtml() {
        const st = this._recPassState();
        let r = null;
        try { r = this.app.recPassReadings(st); } catch (_e) { return ''; }
        if (!r) return '';
        const esc = (v) => this.escapeHtml(String(v == null ? '' : v));
        const parts = [];
        parts.push('<section class="yzp-calendar-settings-section yzp-recpass">');
        parts.push('<div class="yzp-calendar-settings-label">周期 · 交接 · 空档 · 承诺（第二遍）</div>');
        parts.push('<div class="yzp-recpass-receipt yzp-recpass-' + esc(r.receipt.state) + '">' + esc(r.receipt.line) + '</div>');
        parts.push('<div class="yzp-recpass-sources">');
        for (const s of r.collected.sources) {
            const v = s.present ? ('检查 ' + s.checked + ' · 问题 ' + s.problemCount) : '没取到读数';
            parts.push('<div class="yzp-recpass-src' + (s.present ? '' : ' yzp-recpass-miss') + '"><b>' + esc(s.label) + '</b><span>' + esc(v) + '</span></div>');
        }
        parts.push('</div>');
        parts.push('<div class="yzp-recpass-row">');
        parts.push('<input class="yzp-recpass-input" id="yzp-recpass-kw" placeholder="按关键词筛问题" value="' + esc(st.keyword) + '" />');
        parts.push('<button type="button" class="yzp-calendar-submit-btn" id="yzp-recpass-apply">筛</button>');
        parts.push('<button type="button" class="yzp-calendar-cancel-btn" id="yzp-recpass-clear">清条件</button>');
        parts.push('<button type="button" class="yzp-calendar-submit-btn" id="yzp-recpass-export">导出</button>');
        parts.push('</div>');
        if (r.page.total > 0) {
            parts.push('<div class="yzp-recpass-list">');
            for (const it of r.page.items) {
                parts.push('<div class="yzp-recpass-item"><span>' + esc(it.sourceLabel) + ' #' + esc(it.index) + '</span>' + esc(it.text) + '</div>');
            }
            parts.push('</div>');
        } else {
            parts.push('<div class="yzp-calendar-settings-desc">这一页没有待修条目（共 ' + esc(r.page.total) + ' 条）。</div>');
        }
        parts.push('<div class="yzp-recpass-row">');
        parts.push('<button type="button" class="yzp-calendar-cancel-btn" id="yzp-recpass-prev">上一页</button>');
        parts.push('<span>第 ' + esc(r.page.page) + '/' + esc(r.page.pages) + ' 页 · 共 ' + esc(r.page.total) + ' 条</span>');
        parts.push('<button type="button" class="yzp-calendar-cancel-btn" id="yzp-recpass-next">下一页</button>');
        parts.push('</div>');
        parts.push('<div class="yzp-recpass-row">');
        parts.push('<button type="button" class="yzp-calendar-cancel-btn" id="yzp-recpass-month-prev">上个月</button>');
        parts.push('<button type="button" class="yzp-calendar-cancel-btn" id="yzp-recpass-month-next">下个月</button>');
        parts.push('</div>');
        parts.push('<div class="yzp-recpass-row">');
        parts.push('<select class="yzp-recpass-input" id="yzp-recpass-memo">');
        for (const id of r.memos) parts.push('<option value="' + esc(id) + '">' + esc(id) + '</option>');
        parts.push('</select>');
        parts.push('<button type="button" class="yzp-calendar-submit-btn" id="yzp-recpass-pin">钉住/取消钉住</button>');
        parts.push('</div>');
        parts.push('<div class="yzp-recpass-row">');
        parts.push('<select class="yzp-recpass-input" id="yzp-recpass-commit">');
        let commits = [];
        try { commits = ((this.app.loadCommitments() || {}).items || []); } catch (_e2) { commits = []; }
        for (const c of commits) {
            const cid = String((c && c.id != null) ? c.id : '');
            const cname = String((c && (c.title || c.name)) || cid);
            parts.push('<option value="' + esc(cid) + '">' + esc(cname || cid) + '</option>');
        }
        parts.push('</select>');
        parts.push('<select class="yzp-recpass-input" id="yzp-recpass-step">');
        for (const stp of [['prepare', '准备'], ['depart', '出发'], ['arrive', '到场'], ['interact', '互动'], ['wrapUp', '结束']]) {
            parts.push('<option value="' + stp[0] + '">' + esc(stp[1]) + '</option>');
        }
        parts.push('</select>');
        parts.push('<button type="button" class="yzp-calendar-submit-btn" id="yzp-recpass-step-go">推进承诺步骤</button>');
        parts.push('</div>');
        if (this._recPassStepNote) {
            parts.push('<div class="yzp-calendar-settings-desc">' + esc(this._recPassStepNote) + '</div>');
        }
        if (this._recPassExport && this._recPassExport.ok) {
            parts.push('<pre class="yzp-recpass-export">' + esc(this._recPassExport.text) + '</pre>');
        }
        try {
            const stg = this.app.recPassStanding();
            parts.push('<div class="yzp-calendar-settings-desc">面自检：' + (stg.ok ? '通过（' + esc(stg.checks) + ' 条）' : '未通过（' + esc((stg.problems || []).join('；')) + '）') + '</div>');
        } catch (_e) { }
        parts.push('</section>');
        return parts.join('');
    }
    _bindRecPassEvents(root) {
        const st = this._recPassState();
        const q = (sel) => root.querySelector(sel);
        const apply = q('#yzp-recpass-apply');
        const input = q('#yzp-recpass-kw');
        if (apply) apply.addEventListener('click', () => {
            st.keyword = input ? String(input.value || '') : '';
            st.page = 1;
            this._recPassExport = null;
            this.render();
        });
        const clear = q('#yzp-recpass-clear');
        if (clear) clear.addEventListener('click', () => {
            st.keyword = ''; st.source = ''; st.page = 1; this._recPassExport = null; this.render();
        });
        const exp = q('#yzp-recpass-export');
        if (exp) exp.addEventListener('click', () => {
            this._recPassExport = this.app.exportRecPass(st);
            this.render();
        });
        const prev = q('#yzp-recpass-prev');
        if (prev) prev.addEventListener('click', () => { st.page = Math.max(1, st.page - 1); this.render(); });
        const next = q('#yzp-recpass-next');
        if (next) next.addEventListener('click', () => { st.page = st.page + 1; this.render(); });
        const mp = q('#yzp-recpass-month-prev');
        if (mp) mp.addEventListener('click', () => { this.shiftMonth(-1); this.render(); });
        const mn = q('#yzp-recpass-month-next');
        if (mn) mn.addEventListener('click', () => { this.shiftMonth(1); this.render(); });
        const pin = q('#yzp-recpass-pin');
        if (pin) pin.addEventListener('click', () => {
            const sel = q('#yzp-recpass-memo');
            this.app.recPassTogglePin(sel ? String(sel.value || '') : '');
            this.render();
        });
        const stepGo = q('#yzp-recpass-step-go');
        if (stepGo) stepGo.addEventListener('click', () => {
            const cs = q('#yzp-recpass-commit');
            const ss = q('#yzp-recpass-step');
            const res = this.app.recPassAdvanceStep(cs ? String(cs.value || '') : '', ss ? String(ss.value || '') : '');
            const why = String((res && res.reason) || '');
            this._recPassStepNote = (res && res.ok) ? ('已推进一步：' + String(res.step || '')) : ('没推进（' + (why || '准入未通过') + '）');
            this.render();
        });
    }

}
