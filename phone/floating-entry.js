// [v2.28.0] 实例级资源域：悬浮入口的常驻资源（轮询 + 3 个 resize 监听）随实例回收
import { childRuntime } from '../config/runtime-lifecycle.js';
/* [P3-13] 「关掉之后有没有残留」的唯一判据（本文件只取现场，判据在 config 侧）。 */
import { floatingEntryLifecycle, floatingLifecycleLine } from '../config/floating-entry-lifecycle.js';

const FLOATING_ROOT_ID = 'phone-floating-entry-root';
const FLOATING_BUTTON_ID = 'phone-floating-entry-button';

export const PHONE_FLOATING_ENTRY_ENABLED_KEY = 'phone-floating-entry-enabled';
export const PHONE_FLOATING_ENTRY_STYLE_KEY = 'phone-floating-entry-style';
export const PHONE_FLOATING_ENTRY_POSITION_KEY = 'phone-floating-entry-position';
export const PHONE_FLOATING_ENTRY_DEFAULT_STYLE = 'silver';

export const PHONE_FLOATING_ENTRY_STYLES = Object.freeze([
    { id: 'gold', label: '金色', file: 'phone/xfjs.png' },
    { id: 'blue', label: '蓝色', file: 'phone/xfls.png' },
    { id: 'green', label: '绿色', file: 'phone/xflvs.png' },
    { id: 'silver', label: '银色', file: 'phone/xfys.png' },
    { id: 'purple', label: '紫色', file: 'phone/xfzs.png' },
    { id: 'black', label: '黑色', file: 'phone/xfhs.png' }
]);

const FLOATING_STYLE_MAP = new Map(PHONE_FLOATING_ENTRY_STYLES.map(item => [item.id, item]));

function isEnabledValue(value) {
    return value === true || value === 'true' || value === 1;
}

function normalizeStyle(value) {
    const style = String(value || '').trim();
    return FLOATING_STYLE_MAP.has(style) ? style : PHONE_FLOATING_ENTRY_DEFAULT_STYLE;
}

export class PhoneFloatingEntry {
    constructor(options = {}) {
        this.storage = options.storage || null;
        this.baseUrl = options.baseUrl || './';
        this.onActivate = typeof options.onActivate === 'function' ? options.onActivate : () => {};
        this.isPanelOpen = typeof options.isPanelOpen === 'function' ? options.isPanelOpen : () => false;
        this.resizeController = null;
        this._rt = childRuntime('floating-entry');
        this.visibilityTimer = null;
        this._onPanelVisibility = event => {
            const open = event?.detail?.open;
            this.updateVisibility(typeof open === 'boolean' ? open : null);
        };
        this._onSettingsChanged = () => this.sync();
    }

    isEnabled() {
        return isEnabledValue(this.storage?.get?.(PHONE_FLOATING_ENTRY_ENABLED_KEY, false));
    }

    getStyle() {
        return normalizeStyle(this.storage?.get?.(PHONE_FLOATING_ENTRY_STYLE_KEY, PHONE_FLOATING_ENTRY_DEFAULT_STYLE));
    }

    isMobileViewport() {
        if (typeof window === 'undefined') return false;
        if (typeof window.matchMedia === 'function'
            && window.matchMedia('(max-width: 600px), (pointer: coarse)').matches) {
            return true;
        }
        return Number(window.innerWidth) <= 600;
    }

    getRoot() {
        let root = document.getElementById(FLOATING_ROOT_ID);
        if (root) return root;

        root = document.createElement('div');
        root.id = FLOATING_ROOT_ID;
        (document.body || document.documentElement).appendChild(root);
        return root;
    }

    readPosition() {
        const raw = this.storage?.get?.(PHONE_FLOATING_ENTRY_POSITION_KEY, null);
        if (!raw) return null;
        try {
            const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
            const left = Number(parsed?.left);
            const top = Number(parsed?.top);
            if (!Number.isFinite(left) || !Number.isFinite(top)) return null;
            return {
                left,
                top,
                mode: parsed?.mode === 'mobile' || parsed?.mode === 'desktop' ? parsed.mode : null,
                source: parsed?.source === 'user' || parsed?.source === 'default' ? parsed.source : null
            };
        } catch {
            return null;
        }
    }

    shouldUseSavedPosition(saved) {
        if (!saved) return false;
        if (!this.isMobileViewport()) {
            // 移动端的默认坐标不是桌面端的有效位置；用户拖动过的坐标仍可跨端保留。
            return saved.mode !== 'mobile' || saved.source === 'user';
        }
        // 老版本没有 mode/source，或是桌面端留下的默认坐标，移动端统一迁移到视口边缘。
        return saved.mode === 'mobile' && saved.source === 'user';
    }

    savePosition(left, top, options = {}) {
        const payload = JSON.stringify({
            left: Math.round(left),
            top: Math.round(top),
            mode: this.isMobileViewport() ? 'mobile' : 'desktop',
            source: options.source === 'default' ? 'default' : 'user'
        });
        Promise.resolve(this.storage?.set?.(PHONE_FLOATING_ENTRY_POSITION_KEY, payload)).catch(error => {
            console.warn('[VirtualPhone] 保存悬浮图标位置失败:', error);
        });
    }

    getViewport(button = null) {
        const rect = button?.getBoundingClientRect?.();
        const defaultSize = this.isMobileViewport() ? 46 : 52;
        const fallbackSize = Math.max(44, Math.round(Math.max(rect?.width || 0, rect?.height || 0, defaultSize)));
        const viewport = window.visualViewport;
        return {
            left: Math.max(0, Number(viewport?.offsetLeft) || 0),
            top: Math.max(0, Number(viewport?.offsetTop) || 0),
            width: Math.max(fallbackSize, Number(viewport?.width) || window.innerWidth || document.documentElement.clientWidth || fallbackSize),
            height: Math.max(fallbackSize, Number(viewport?.height) || window.innerHeight || document.documentElement.clientHeight || fallbackSize),
            size: fallbackSize
        };
    }

    clampPosition(left, top, button = null) {
        const viewport = this.getViewport(button);
        const margin = this.isMobileViewport() ? 0 : 8;
        const minLeft = viewport.left + margin;
        const minTop = viewport.top + margin;
        const maxLeft = Math.max(minLeft, viewport.left + viewport.width - viewport.size - margin);
        const maxTop = Math.max(minTop, viewport.top + viewport.height - viewport.size - margin);
        return {
            left: Math.max(minLeft, Math.min(maxLeft, Number(left) || minLeft)),
            top: Math.max(minTop, Math.min(maxTop, Number(top) || minTop))
        };
    }

    applyPosition(button, left, top, options = {}) {
        if (!button) return;
        const next = this.clampPosition(left, top, button);
        button.style.left = `${next.left}px`;
        button.style.top = `${next.top}px`;
        button.style.right = 'auto';
        button.style.bottom = 'auto';
        if (options.persist) this.savePosition(next.left, next.top, options);
    }

    position(button) {
        const saved = this.readPosition();
        if (this.shouldUseSavedPosition(saved)) {
            this.applyPosition(button, saved.left, saved.top);
            return;
        }

        const viewport = this.getViewport(button);
        const mobile = this.isMobileViewport();
        const margin = mobile ? 0 : 14;
        const shouldPersistMobileDefault = mobile
            && (!saved || saved.mode !== 'mobile' || saved.source !== 'default');
        let left = viewport.left + viewport.width - viewport.size - margin;
        const top = viewport.top + Math.round(viewport.height * 0.72);
        if (!mobile) {
            const chatArea = document.querySelector('#sheld') || document.querySelector('#chat');
            const chatRect = chatArea?.getBoundingClientRect?.();
            if (chatRect?.width > 0 && chatRect.right > viewport.size && chatRect.right <= viewport.left + viewport.width + 1) {
                left = chatRect.right - viewport.size - margin;
            }
        }
        this.applyPosition(button, left, top, {
            persist: shouldPersistMobileDefault,
            source: 'default'
        });
    }

    ensureVisible(button = document.getElementById(FLOATING_BUTTON_ID)) {
        if (!button?.isConnected || button.hidden) return;
        const saved = this.readPosition();
        if (this.isMobileViewport() && !this.shouldUseSavedPosition(saved)) {
            this.position(button);
            return;
        }
        const rect = button.getBoundingClientRect();
        const viewport = this.getViewport(button);
        const outside = rect.right < viewport.left
            || rect.left > viewport.left + viewport.width
            || rect.bottom < viewport.top
            || rect.top > viewport.top + viewport.height;
        if (outside) {
            if (this.shouldUseSavedPosition(saved)) this.applyPosition(button, saved.left, saved.top, { persist: true, source: 'user' });
            else this.position(button);
            return;
        }
        this.applyPosition(button, rect.left, rect.top);
    }

    updateImage(button = document.getElementById(FLOATING_BUTTON_ID)) {
        const image = button?.querySelector?.('.phone-floating-entry-image');
        if (!image) return;
        const style = FLOATING_STYLE_MAP.get(this.getStyle()) || FLOATING_STYLE_MAP.get(PHONE_FLOATING_ENTRY_DEFAULT_STYLE);
        image.src = new URL(style.file, this.baseUrl).href;
        button.dataset.phoneFloatingStyle = style.id;
        button.title = `打开 RubyPhone（${style.label}悬浮图标）`;
    }

    bindDrag(button) {
        let pointerId = null;
        let startX = 0;
        let startY = 0;
        let startLeft = 0;
        let startTop = 0;
        let moved = false;

        const finish = event => {
            if (pointerId === null || event.pointerId !== pointerId) return;
            button.releasePointerCapture?.(pointerId);
            pointerId = null;
            button.classList.remove('phone-floating-entry-dragging');

            if (moved) {
                const rect = button.getBoundingClientRect();
                this.applyPosition(button, rect.left, rect.top, { persist: true });
            } else {
                event.preventDefault();
                event.stopPropagation();
                Promise.resolve(this.onActivate()).catch(error => {
                    console.warn('[VirtualPhone] 悬浮入口打开手机失败:', error);
                });
            }

            window.setTimeout(() => {
                moved = false;
            }, 40);
        };

        button.addEventListener('pointerdown', event => {
            if (event.button !== undefined && event.button !== 0) return;
            event.preventDefault();
            event.stopPropagation();
            pointerId = event.pointerId;
            startX = event.clientX;
            startY = event.clientY;
            const rect = button.getBoundingClientRect();
            startLeft = rect.left;
            startTop = rect.top;
            moved = false;
            button.classList.add('phone-floating-entry-dragging');
            button.setPointerCapture?.(pointerId);
        });

        button.addEventListener('pointermove', event => {
            if (pointerId === null || event.pointerId !== pointerId) return;
            const deltaX = event.clientX - startX;
            const deltaY = event.clientY - startY;
            if (!moved && Math.hypot(deltaX, deltaY) > 8) moved = true;
            if (!moved) return;
            event.preventDefault();
            this.applyPosition(button, startLeft + deltaX, startTop + deltaY);
        });

        button.addEventListener('pointerup', finish);
        button.addEventListener('pointercancel', event => {
            if (pointerId === null || event.pointerId !== pointerId) return;
            button.releasePointerCapture?.(pointerId);
            pointerId = null;
            moved = false;
            button.classList.remove('phone-floating-entry-dragging');
        });
        button.addEventListener('click', event => {
            event.preventDefault();
            event.stopImmediatePropagation();
        });
        button.addEventListener('dragstart', event => event.preventDefault());
    }

    createButton() {
        const button = document.createElement('button');
        button.id = FLOATING_BUTTON_ID;
        button.type = 'button';
        button.className = 'phone-floating-entry-button';
        button.setAttribute('aria-label', '打开 RubyPhone');

        const image = document.createElement('img');
        image.className = 'phone-floating-entry-image';
        image.alt = '';
        image.draggable = false;
        image.setAttribute('aria-hidden', 'true');
        button.appendChild(image);

        this.updateImage(button);
        this.bindDrag(button);
        return button;
    }

    updateVisibility(panelOpen = null) {
        const hidden = typeof panelOpen === 'boolean' ? panelOpen : !!this.isPanelOpen();
        const button = document.getElementById(FLOATING_BUTTON_ID);
        if (button) {
            /* [R28-O6 · 拆除桌面宠物] 修前这里是 `button.hidden = hasPet || hidden` ——
             *   有宠物时静态按钮**恒被隐藏**，玩家看到的「悬浮球」其实是 webm 宠物
             *   （`PetController`）。宠物整体拆除后，这个按钮就是**唯一**的重新打开手机
             *   的入口，故可见性只认面板开关一件事。
             *   ⚠️ 别把它改回「有宠物才显示」：宠物代码已不存在，那样写等于永远隐藏。 */
            button.hidden = hidden;
            button.setAttribute('aria-hidden', String(button.hidden));
            if (!button.hidden) {
                const saved = this.readPosition();
                if (this.shouldUseSavedPosition(saved)) this.applyPosition(button, saved.left, saved.top);
                else if (this.isMobileViewport()) this.position(button);
                else this.ensureVisible(button);
            }
        }
    }

    mount() {
        const root = this.getRoot();
        let button = document.getElementById(FLOATING_BUTTON_ID);
        if (!button) {
            button = this.createButton();
            root.appendChild(button);
            this.position(button);
        } else if (button.parentElement !== root) {
            root.appendChild(button);
        }
        this.updateImage(button);

        if (!this.resizeController) {
            this.resizeController = new AbortController();
            const signal = this.resizeController.signal;
            const reposition = () => this.ensureVisible(button);
            window.addEventListener('resize', reposition, { passive: true, signal });
            window.visualViewport?.addEventListener?.('resize', reposition, { passive: true, signal });
            window.visualViewport?.addEventListener?.('scroll', reposition, { passive: true, signal });
            window.addEventListener('phone:panelVisibility', this._onPanelVisibility, { signal });
            /* [R28-O6 · 拆除桌面宠物] 原来这里还挂了一条 `document` 可见性监听
             *   （`this._onDocVisibility` → `applyMotionGate()`），唯一用途是
             *   「页面隐藏时暂停宠物 video」。宠物已整体移除，这条链一并拆掉：
             *   留着它会是一条**空转监听**（回调里已经没有可做的事），
             *   而本仓对「登记了却什么都不做」的处置是删除，不是留着装样子。 */
            window.addEventListener('phone:floatingEntrySettingsChanged', this._onSettingsChanged, { signal });
        }

        // [v2.28.0] 自愈轮询入实例域（tag entry:）：unmount/unmountButtonOnly 一次收净。
        //   旧写法用裸 window.setInterval + this.visibilityTimer，两条卸载路径各写一次
        //   clearInterval，属「人工维护回收清单」的典型失败形态。
        this._rt.cancelByTag('entry:');
        this._rt.addInterval(() => this.ensureVisible(button), 3000, 'entry:visibility');
        this.visibilityTimer = null;
        this.updateVisibility();
    }

    unmount() {
        /* [P3-13] 实例销毁路径：现场收干净与「关掉」共用同一出口（unmountButtonOnly），
         *   这里只多做一件事 —— 注销实例域。两份回收清单曾经就是这样漂开的：
         *   一条路收宠物、另一条路不收，而调用方无从知道该走哪条。 */
        this.unmountButtonOnly();
        // [v2.29.0] 卸载同时注销域（两条卸载路径共用同一出口，不必各写一次）：
        //   cancelByTag 只清条目，域本身仍被登记表钉住；宿主侧实测未写
        //   disposeChildRuntimes('floating-entry')，故此处由实例自己收尾。
        this._rt.dispose();
    }

    /**
     * [P3-13] 设置变更后的唯一同步口（返回生命周期读数，供调用方/测试直接断言）。
     *   关掉只做一件事：收干净（unmountButtonOnly），不再造任何东西。
     *   [R28-O6] 修前这里还有半句「关掉之后宠物会被再造一次」——宠物已整体拆除，
     *   那半句与代码都不在了，注释跟着删，免得下一个人去找一个不存在的对象。
     */
    sync() {
        if (!this.isEnabled()) {
            this.unmountButtonOnly();
            return this.lifecycleReport();
        }
        this.mount();
        this.updateVisibility();
        return this.lifecycleReport();
    }

    /**
     * [P3-13] 「关掉」的出口：玩家关的是**这个入口**，不是这个实例。
     *
     * [R28-O6 · 拆除桌面宠物] 修前这里还要收三样与宠物相关的东西（宠物节点、
     *   PetController、`_docVisBound` 标志位）。宠物整体拆除后，本方法只剩两件实事：
     *   摘按钮 + 收登记层（resize / 面板可见性 / 设置变更 三组监听 + 自愈轮询）。
     *   **唯独不注销域** —— 实例还活着（随时可能被重新打开），注销域会被
     *   runtime-lifecycle 记成「上一次过早回收」（prematureReleases 数的就是这件事）。
     *   域注销只在 unmount()。
     */
    unmountButtonOnly() {
        this.resizeController?.abort?.();
        this.resizeController = null;
        // [v2.28.0] 与 unmount 共用同一回收口径（实例域）
        this._rt.cancelByTag('entry:');
        this.visibilityTimer = null;
        document.getElementById(FLOATING_BUTTON_ID)?.remove();
        const root = document.getElementById(FLOATING_ROOT_ID);
        if (root && !root.childElementCount) root.remove();
    }

    /**
     * [P3-13] 生命周期读数：现在是什么状态、关掉之后还残留什么（逐项具名）。
     *
     * 判据的唯一实现在 config/floating-entry-lifecycle.js；本方法只负责**取现场**：
     * 「按钮在不在 / resize 与可见性监听还在不在 / 自愈轮询还在不在」。
     * 取不到的项由判据自己列进 missing —— 不许把「没量」当成「已收干净」。
     */
    lifecycleReport() {
        const hasDom = (typeof document !== 'undefined') && !!document
            && typeof document.getElementById === 'function';
        let pollTags = [];
        try { pollTags = this._rt.tagsOf('interval'); } catch (_e) { pollTags = []; }
        const report = floatingEntryLifecycle({
            enabled: this.isEnabled(),
            buttonPresent: hasDom && !!document.getElementById(FLOATING_BUTTON_ID),
            resizeBound: !!this.resizeController,
            pollBound: Array.isArray(pollTags) && pollTags.indexOf('entry:visibility') >= 0
        });
        report.line = floatingLifecycleLine(report);
        return report;
    }
}

