/**
 * 控制中心 [v2.16.0 原创]
 * 从手机顶部状态栏区域**向下滑动**呼出（与轻点药丸锁屏不冲突：点按无位移）。
 *
 * 提供真实可控项（全部落到既有能力，不做纯装饰）：
 *   - 免打扰：开启后通知只入通知中心、不弹横幅（消息不丢，只是不打断）
 *   - 显示缩放：80–120%，复用设置页同一套 --phone-shell-* 缩放
 *   - Wi-Fi：联动状态栏图标
 *   - 手电筒：手机壳暖光晕
 *   - 立即锁屏：真实调 PhoneShell 锁屏
 *   - 音乐：真实联动 MusicApp（播放/暂停、上一首、下一首）
 *
 * 状态键一律 sys_*（随会话隔离，见 config/system-controls.js）。
 */

import {
    SYS_KEYS, SCALE_MIN, SCALE_MAX,
    readFlag, writeFlag,
    isDndOn, isFlashlightOn, isWifiOn, readShellScale, applyShellScale,
    applyWifiIndicator, applyFlashlightVisual, lockNow,
    musicControl, currentTrack
} from '../config/system-controls.js';
// [v2.32.0] 回收口径卡：控制中心此前**完全没有**运行时诊断入口（诊断只能靠控制台）。
//   本版把「回收了几次、其中几次过早」这两本账并列显示在手机上 —— 它们此前分属
//   两个 Map（childRuntimeReleaseLog / childRuntimePrematureLog），任何一本单独看
//   都回答不了这个问题。只读这两本账，不新增状态、不触发任何回收。
import { childRuntimeReleaseLog, childRuntimePrematureLog, childRuntimePrematureBy, childRuntimeDuplicateDomains } from '../config/runtime-lifecycle.js';
/* [P3-3 可配置开关] 开关表与「这个面在不在」的判据在 config/control-center-tiles.js。
 *   为什么拆出去：原先四个开关是写死在渲染函数里的四行模板串 —— 玩家不能增删，
 *   而「开关背后有没有面」也没人判：防偷窥要靠插件桥，插件没装时那一格照样画出来、
 *   照样能点，点了什么也不发生（假开关）。 */
import { CC_TILES_KEY, CC_TILE_DEFS, ccTilePlan, normalizeTileIds, serializeTileIds } from '../config/control-center-tiles.js';
/* [EO18 快捷动作] 动作目录 / 串联判定 / 真回执全在 config/quick-actions-face.js。
 *   为什么换掉下面那版 executeShortcutMacro：它只有 toggleWifi / setDnd 两个写过状态，
 *   其余（包括 openApp）一律 push({ success: true, note: 'dispatched' }) —— 没开 App 也报成功，
 *   而全仓又没有调用方，等于一段没人跑的自证。 */
import { runChain, receiptOf } from '../config/quick-actions-face.js';
import { safeStr } from '../config/str-face.js';

function _esc(s) {
    return String(s ?? '')
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/\u0022/g, '&quot;').replace(/'/g, '&#39;');
}

export class ControlCenter {
    /**
     * @param {object} phoneShell PhoneShell 实例
     * @param {object} storage PhoneStorage 实例
     */
    constructor(phoneShell, storage) {
        this.phoneShell = phoneShell;
        this.storage = storage;
        this._root = null;
        this.open = false;
        // [v2.31.0] 陈旧实例护栏：面板重建会让宿主指针改指新实例，而**旧实例仍可达**
        //   （闭包、事件回调、外部持有的引用都还握着它）。此时若有人在旧实例上
        //   toggle()/show()，它会用自己的 phoneShell 把 overlay 挂进**已被摘除的旧容器**
        //   —— 用户看到的是「控制器没反应」，而对象图里多出一个谁也不认领的 overlay。
        //   注意守卫必须落在 show()（唯一能造出界面的入口），只守 close() 等于没守。
        this._disposed = false;
        /* [EO18] 最近一次宏执行的真实账（run + receipt）。
         *   原先没有这本账：执行结果只作为返回值存在局部变量里，没人接就没了，
         *   诊断卡只能看到「控制中心开了几次」。 */
        this._lastChain = null;
    }

    isOpen() { return this.open; }

    toggle() { if (this._disposed) return; if (this.open) this.close(); else this.show(); }

    show() {
        // [v2.31.0] 已销毁实例不得再挂界面。容器可能已被重建（host 存在），
        //   挂上去就会出现两个控制中心面板，且旧实例的 toggle 与新实例互相看不见对方。
        if (this._disposed) return;
        const host = this.phoneShell?.container;
        if (!host) return;
        this._root?.remove();
        const root = document.createElement('div');
        root.className = 'sys-cc-overlay';
        root.innerHTML = `<div class="sys-cc-backdrop" data-sys-cc-close="1"></div>
            <div class="sys-cc-panel" role="dialog" aria-label="控制中心">
                <div class="sys-cc-grip"></div>
                <div class="sys-cc-title">控制中心</div>
                ${this._togglesHtml()}
                ${this._configHtml()}
                ${this._musicHtml()}
                ${this._scaleHtml()}
                ${this._releaseHtml()}
                ${this._dupHtml()}
                <button class="sys-cc-action sys-cc-lock" id="sys-cc-lock">
                    <i class="fa-solid fa-lock"></i><span>立即锁屏</span>
                </button>
                <div class="sys-cc-hint">向下拖动状态栏可再次呼出 · 轻点空白处关闭</div>
            </div>`;
        host.appendChild(root);
        this._root = root;
        this.open = true;
        this._bind();
    }

    close() {
        // [v2.31.0] 已销毁的实例不得再操作界面：close 本身幂等，早退只是省掉一次
        //   无意义的 DOM 查询，同时让「陈旧实例还活着」这件事不至于静默成真。
        if (this._disposed) { this._root = null; this.open = false; return; }
        this._root?.remove();
        this._root = null;
        this.open = false;
    }
    /**
     * [v2.31.0] 实例销毁：宿主丢弃本实例时调用。
     * 控制中心没有全局监听器（界面内监听器随 overlay 摘除自然回收，故不登记），
     * 需要收的只有「界面本身」与「实例可用性标记」。
     */
    dispose() {
        this._disposed = true;
        try { this._root?.remove(); } catch (_e) { /* 忽略 */ }
        this._root = null;
        this.open = false;
    }

    // ---------------- 片段 ----------------
    /* [P3-3] 开关不再写死：画哪几个由 ccTilePlan 决定，配了却没面的进 dropped 不渲染。 */
    _togglesHtml() {
        const plan = ccTilePlan(this._tileEnabledIds(), this._tileApis());
        this._tilePlan = plan;
        const tiles = plan.shown.map((t) => this._tileHtml(t.def)).join('');
        const droppedLine = plan.dropped.length
            ? `<div class="sys-cc-dropped" data-cc-dropped="${_esc(plan.droppedIds.join(','))}">${_esc(plan.note)}</div>`
            : '';
        return `<div class="sys-cc-grid">${tiles}</div>${droppedLine}
        ${this._nearFieldRadarHtml()}`;
    }

    /** 已启用的开关 id（存储里存的是 JSON 串；读不出来按默认全开，不按空处理）。 */
    _tileEnabledIds() {
        let raw = null;
        try { raw = this.storage?.get?.(CC_TILES_KEY, null); } catch (_e) { raw = null; }
        return normalizeTileIds(raw).ids;
    }

    /** 写回勾选结果（只写认识的 id，顺序按定义表）。 */
    _saveTileIds(ids) {
        try { this.storage?.set?.(CC_TILES_KEY, serializeTileIds(ids)); } catch (_e) { /* 忽略 */ }
    }

    /**
     * 能力表：**只放真有面的能力**。
     *   anti-peek 依赖插件桥的 setManualAntiPeek —— 桥不在就不放这个键，
     *   于是它进 dropped、不渲染。这就是「配不到的面不得假开关」的落点。
     */
    _tileApis() {
        const apis = {
            setDnd: (next) => { writeFlag(this.storage, SYS_KEYS.DND, next); return true; },
            setWifi: (next) => { writeFlag(this.storage, SYS_KEYS.WIFI, next); applyWifiIndicator(next); return true; },
            setTorch: (next) => { writeFlag(this.storage, SYS_KEYS.FLASHLIGHT, next); applyFlashlightVisual(next); return true; }
        };
        const bridge = window.VirtualPhone?.lonshaBridge;
        if (bridge && typeof bridge.setManualAntiPeek === 'function') {
            apis.setAntiPeek = (next) => { bridge.setManualAntiPeek(next); return true; };
        }
        return apis;
    }

    /** 某个开关当前是开还是关（读数仍走各自真源）。 */
    _tileState(id) {
        if (id === 'dnd') return isDndOn(this.storage);
        if (id === 'wifi') return isWifiOn(this.storage);
        if (id === 'torch') return isFlashlightOn(this.storage);
        if (id === 'anti-peek') {
            const bridge = window.VirtualPhone?.lonshaBridge;
            return !!(bridge && typeof bridge.isPrivacyAntiPeekActive === 'function' && bridge.isPrivacyAntiPeekActive());
        }
        return false;
    }

    _tileHtml(def) {
        const on = this._tileState(def.id);
        return `
            <button class="sys-cc-tile${on ? ' sys-cc-on' : ''}" id="${def.domId}" data-cc-tile="${def.id}" data-on="${on ? '1' : '0'}" style="--cc-tone:${def.tone}">
                <i class="${def.icon}"></i><span>${def.label}</span>
                <em class="sys-cc-state">${on ? '开' : '关'}</em>
            </button>`;
    }

    /** 配置面板：勾选即生效；没有面的开关给灰且写明「不显示」，不给假勾选。 */
    _configHtml() {
        const enabled = this._tileEnabledIds();
        const apis = this._tileApis();
        const rows = CC_TILE_DEFS.map((def) => {
            const hasFace = typeof apis[def.capability] === 'function';
            const checked = enabled.indexOf(def.id) >= 0;
            return `<label class="sys-cc-cfg-row"${hasFace ? '' : ' data-cc-noface="1"'}>`
                + `<input type="checkbox" data-cc-cfg="${def.id}"${checked ? ' checked' : ''}${hasFace ? '' : ' disabled'}>`
                + `<span>${def.label}</span>${hasFace ? '' : '<em>这个面没接上，不显示</em>'}</label>`;
        }).join('');
        return `<div class="sys-cc-config" data-cc-config="1">
            <div class="sys-cc-config-title">可显示的开关（勾选即生效）</div>
            ${rows}
        </div>`;
    }

    _nearFieldRadarHtml() {
        const bridge = window.VirtualPhone?.lonshaBridge;
        const radar = bridge?.scanNearFieldRadar?.() || { available: false, activeCharacters: [], summaryLine: '雷达就绪' };
        const history = bridge?.getNearFieldHistory?.() || [];
        const lastCard = history.length ? history[history.length - 1].dialogueCard : '';
        return `<div class="sys-cc-near-field" style="margin-top:8px;padding:8px;background:rgba(0,0,0,0.04);border-radius:8px;font-size:12px;">
            <div style="display:flex;align-items:center;justify-content:space-between;">
                <span><i class="fa-solid fa-satellite-dish" style="color:#0984e3;margin-right:4px;"></i>NFC近场通信雷达</span>
                <span class="sys-cc-radar-badge" style="font-size:10px;color:${radar.available ? '#00b894' : '#636e72'};">${radar.available ? '● 发现活跃目标' : '○ 无同室目标'}</span>
            </div>
            <div class="sys-cc-radar-summary" style="margin-top:4px;color:#2d3436;font-size:11px;">${_esc(radar.summaryLine)}</div>
            ${radar.available ? `
                <div style="margin-top:6px;display:flex;gap:6px;">
                    <button class="sys-cc-btn-nfc" id="sys-cc-nfc-card" data-target="${_esc(radar.activeCharacters[0] || '')}" style="padding:4px 8px;font-size:11px;border-radius:4px;border:1px solid #0984e3;background:#ebf5fb;color:#0984e3;cursor:pointer;">
                        <i class="fa-solid fa-id-card"></i> 碰一碰递名片
                    </button>
                    <button class="sys-cc-btn-nfc" id="sys-cc-nfc-photo" data-target="${_esc(radar.activeCharacters[0] || '')}" style="padding:4px 8px;font-size:11px;border-radius:4px;border:1px solid #6c5ce7;background:#f3f0fc;color:#6c5ce7;cursor:pointer;">
                        <i class="fa-solid fa-image"></i> 快传照片
                    </button>
                </div>
            ` : ''}
            ${lastCard ? `<div class="sys-cc-nfc-result" style="margin-top:4px;color:#00b894;font-size:10px;">${_esc(lastCard)}</div>` : ''}
        </div>`;
    }

    _musicHtml() {
        const t = currentTrack();
        const title = t ? _esc(t.title) : '未在播放';
        const artist = t && t.artist ? _esc(t.artist) : '';
        const playing = !!(t && t.playing);
        return `<div class="sys-cc-music">
            <div class="sys-cc-music-info">
                <span class="sys-cc-music-icon">🎵</span>
                <span class="sys-cc-music-text">
                    <span class="sys-cc-music-title">${title}</span>
                    ${artist ? `<span class="sys-cc-music-artist">${artist}</span>` : ''}
                </span>
            </div>
            <div class="sys-cc-music-ctrl">
                <button id="sys-cc-prev" title="上一首"><i class="fa-solid fa-backward-step"></i></button>
                <button id="sys-cc-play" class="sys-cc-play" title="${playing ? '暂停' : '播放'}"><i class="fa-solid ${playing ? 'fa-pause' : 'fa-play'}"></i></button>
                <button id="sys-cc-next" title="下一首"><i class="fa-solid fa-forward-step"></i></button>
            </div>
        </div>`;
    }

    _scaleHtml() {
        const pct = readShellScale(this.storage);
        return `<div class="sys-cc-scale">
            <div class="sys-cc-scale-head"><span>显示缩放</span><span id="sys-cc-scale-val">${pct}%</span></div>
            <input type="range" id="sys-cc-scale" min="${SCALE_MIN}" max="${SCALE_MAX}" step="1" value="${pct}" />
        </div>`;
    }

    /**
     * [v2.32.0] 回收口径卡：把两本账**合起来读**。
     * 口径（与 runtimeStats().releaseVerdict 同源，纯读不写）：
     *   · 全部域名都没过早回收 → 「N 个域名被回收过 · 无过早回收」；
     *   · 有过早 → 列出前三项，标黄，并给出「回收 N 次 / 其中过早 M 次」。
     * 读取失败一律降级为一行提示，绝不抛（控制中心任何一块坏掉都不该拖垮整个面板）。
     */
    _releaseHtml() {
        let names = {}, pre = {}, by = {};
        try { names = childRuntimeReleaseLog('') || {}; } catch (_e) { names = {}; }
        try { pre = childRuntimePrematureLog('') || {}; } catch (_e) { pre = {}; }
        try { by = childRuntimePrematureBy('') || {}; } catch (_e) { by = {}; }
        const released = Object.keys(names).length;
        const rows = Object.entries(pre).filter(([, v]) => Number(v) > 0)
            .map(([n, v]) => {
                const causes = (by[n] && typeof by[n] === 'object') ? { ...by[n] } : {};
                // [v2.33.0] 「提前回收」= 宿主主动收掉还在用的实例的域（host-*）。
                //   实例自持出口（tidy）是界面正常退出时的自我注销，不是缺陷。
                const hostile = Object.entries(causes)
                    .filter(([k]) => k.startsWith('host-'))
                    .reduce((s2, [, x]) => s2 + Number(x || 0), 0);
                return { name: n, premature: Number(v), releases: Number(names[n] || 0), causes, hostile };
            })
            .sort((a, b) => b.hostile - a.hostile || b.premature - a.premature || a.name.localeCompare(b.name));
        // [v2.33.0] 读数诚实化：把「笔数」拆成「成因」再下结论。
        //   此前本卡片写作「无过早回收 / N 个域名过早回收」+「全部发生在实例销毁后」，
        //   而实测 honey-view 这类**界面内正常返回**的闲置出口同样计入过早回收
        //   （exitHoneySurface 的 9 个调用点里 6 个是页面返回/回首页）——
        //   于是健康装机上「有过早回收」恒成立，这句话恒为假：它把正常导航说成
        //   「过早」，又断言「全部发生在实例销毁后」。没有按成因分开读，这本账
        //   在正常用法下**永远非零**，读者只能学会忽略它（遥测一旦噪声化，
        //   真正该看的宿主提前回收就被淹没）。现在：宿主造成的才计缺陷，
        //   自持出口归为正常回收 —— 「有缺陷时告警、没缺陷时安静」才成立。
        const flaws = rows.filter(r => r.hostile > 0);
        const tidyOnly = rows.filter(r => r.hostile === 0);
        const clean = rows.length === 0;
        const head = `<div class="sys-cc-scale-head"><span>回收口径</span><span>${clean ? '无过早回收'
            : (flaws.length ? flaws.length + ' 个域名被提前回收' : '无提前回收')}</span></div>`;
        const body = clean
            ? `<div class="sys-cc-rel-line">${released} 个域名被回收过 · 全部发生在实例销毁后</div>`
            : (flaws.length
                ? flaws.slice(0, 3).map(r =>
                    `<div class="sys-cc-rel-line sys-cc-rel-warn">${_esc(r.name)} 回收 ${r.releases} 次 · 其中提前回收 ${r.hostile} 次</div>`
                ).join('')
                : `<div class="sys-cc-rel-line">${released} 个域名被回收过 · ${tidyOnly.length} 个为界面退出时自持回收（正常）</div>`);
        const more = flaws.length > 3 ? `<div class="sys-cc-rel-line">…另有 ${flaws.length - 3} 个域名</div>` : '';
        return `<div class="sys-cc-scale sys-cc-releases" data-release-tally="${flaws.length ? 'premature' : 'clean'}">${head}${body}${more}</div>`;
    }
    /**
     * [v2.34.0] 重复存活域告警行：此前面板的世界回收读数全部只描述「回收以后」。
     *   而「宿主建了同名新域、旧域却没被收掉」这条路径上**回收根本没发生过** ——
     *   实测（探针在域上真执行）：正确重建（先 dispose 再 new）与重复建域（建了不收）
     *   在回收笔数、过早笔数、成因账、复活次数四本账上**完全同形**（3/3、0/0、{}、0），
     *   唯一区分点就是「同名域同时活着几个」。
     * 口径（与 runtimeStats().duplicates 同源，纯读不写）：
     *   · 健康态（先收后建）下同名域恒为 1 个 → **本行不渲染任何节点**；
     *   · 非空即「旧域的定时器/监听器仍在跑，而宿主已不再指向它」→ 标黄列出。
     * 为什么默认不出声：v2.33 的教训是「恒非零的告警会被读者学会忽略」——
     *   健康装机上这一行根本不出现，出现即为真缺陷。
     * 读取失败一律降级为空（控制中心任何一块坏掉都不该拖垮整个面板）。
     */
    _dupHtml() {
        let dupNames = [];
        try { dupNames = childRuntimeDuplicateDomains() || []; } catch (_e) { dupNames = []; }
        if (!dupNames.length) return '';
        return `<div class="sys-cc-scale sys-cc-dups" data-dup-domains="${dupNames.length}">
            <div class="sys-cc-scale-head"><span>重复存活域</span><span>${dupNames.length} 个域名</span></div>
            ${dupNames.slice(0, 3).map(n =>
                `<div class="sys-cc-rel-line sys-cc-rel-warn">${_esc(n)} · 同名域不止一个活着</div>`
            ).join('')}
            ${dupNames.length > 3 ? `<div class="sys-cc-rel-line">…另有 ${dupNames.length - 3} 个域名</div>` : ''}
        </div>`;
    }
    // ---------------- 交互 ----------------

    _bind() {
        const root = this._root;
        if (!root) return;
        root.querySelector('[data-sys-cc-close]')?.addEventListener('click', () => this.close());

        /* [P3-3] 开关事件只绑 shown 里的：dropped 根本没渲染，界面上不会出现假开关。 */
        for (const t of (this._tilePlan?.shown || [])) {
            root.querySelector('#' + t.def.domId)?.addEventListener('click', (e) => {
                const btn = e.currentTarget;
                const next = btn.dataset.on !== '1';
                const fn = this._tileApis()[t.capability];
                if (typeof fn !== 'function') return;
                fn(next);
                this._paintTile(btn, next);
            });
        }
        /* [P3-3] 配置面板：勾选即写回并重渲染（增删开关的唯一入口）。 */
        root.querySelectorAll('[data-cc-cfg]').forEach((box) => {
            box.addEventListener('change', () => {
                const ids = [];
                root.querySelectorAll('[data-cc-cfg]').forEach((b) => { if (b.checked) ids.push(b.dataset.ccCfg); });
                this._saveTileIds(ids);
                this.show();
            });
        });
        // [R15-X1] NFC 近场通信碰一碰事件
        root.querySelector('#sys-cc-nfc-card')?.addEventListener('click', (e) => {
            const target = e.currentTarget.dataset.target || '';
            const bridge = window.VirtualPhone?.lonshaBridge;
            if (bridge && typeof bridge.transmitNearFieldItem === 'function' && target) {
                const res = bridge.transmitNearFieldItem(target, 'CARD');
                const out = root.querySelector('.sys-cc-nfc-result');
                if (out) out.textContent = res.message;
            }
        });
        root.querySelector('#sys-cc-nfc-photo')?.addEventListener('click', (e) => {
            const target = e.currentTarget.dataset.target || '';
            const bridge = window.VirtualPhone?.lonshaBridge;
            if (bridge && typeof bridge.transmitNearFieldItem === 'function' && target) {
                const res = bridge.transmitNearFieldItem(target, 'PHOTO');
                const out = root.querySelector('.sys-cc-nfc-result');
                if (out) out.textContent = res.message;
            }
        });
        // 锁屏
        root.querySelector('#sys-cc-lock')?.addEventListener('click', () => {
            this.close();
            lockNow(this.phoneShell);
        });
        // 音乐
        root.querySelector('#sys-cc-prev')?.addEventListener('click', () => { musicControl('prev'); this._refreshMusic(); });
        root.querySelector('#sys-cc-next')?.addEventListener('click', () => { musicControl('next'); this._refreshMusic(); });
        root.querySelector('#sys-cc-play')?.addEventListener('click', () => { musicControl('toggle'); this._refreshMusic(); });
        // 缩放
        const slider = root.querySelector('#sys-cc-scale');
        slider?.addEventListener('input', (e) => {
            const pct = Number(e.target?.value) || 100;
            const label = root.querySelector('#sys-cc-scale-val');
            if (label) label.textContent = pct + '%';
        });
        slider?.addEventListener('change', (e) => {
            const pct = Number(e.target?.value) || 100;
            applyShellScale(this.storage, pct);
        });
    }

    _paintTile(btn, on) {
        if (!btn) return;
        btn.classList.toggle('sys-cc-on', !!on);
        btn.dataset.on = on ? '1' : '0';
        const state = btn.querySelector('.sys-cc-state');
        if (state) state.textContent = on ? '开' : '关';
    }

    /** 重绘音乐卡（曲目可能已切歌） */
    _refreshMusic() {
        const box = this._root?.querySelector('.sys-cc-music');
        if (box) box.outerHTML = this._musicHtml();
        this._bind();
    }

    /**
     * [EO18] 执行一条快捷动作链（真执行 + 真回执）。
     *   旧版 [v4.131.0 · R15-O8] 的两处硬伤：
     *     【真缝一】只有 toggleWifi / setDnd 写了状态，其余（含 openApp）一律
     *       `{ success: true, note: 'dispatched' }` —— 没开 App 也报成功。
     *     【真缝二】全仓零调用方，等于一段没人跑的自证。
     *   现在：目录外的类型直接 unsupported（不假执行）；adapter 返回 undefined 判 no-ack；
     *   某步没过，后面全部 skipped 并说出是第几步挡的；回执走既有 action-receipt 五态。
     * @param {Array<Object>} actions [{ id, kind, args, after }] 或旧形状 [{ type, value }]
     * @param {Object} opts { chainId, appId, existing, now, trigger }
     * @returns {{ run: Object, receipt: Object, results: Array }}
     */
    executeShortcutMacro(actions = [], opts = {}) {
        const list = this._legacyActions(actions);
        const run = runChain(list, { adapters: this._actionAdapters(), supports: this._actionSupports() });
        const receipt = receiptOf(run, {
            chainId: safeStr(opts.chainId) || 'control-center',
            appId: safeStr(opts.appId) || 'control-center',
            existing: opts.existing,
            now: opts.now
        });
        this._lastChain = { run, receipt, trigger: safeStr(opts.trigger) };
        this.syncFromStorage();
        /* results 保留旧字段名（action / success / state），但内容一律是真实结果：
         *   以前没做完也写 success:true，现在 success 只等于 state === 'done'。 */
        const results = run.steps.map((s) => ({
            action: s.kind,
            success: s.state === 'done',
            state: s.state,
            note: s.state === 'done' ? '' : (s.why || '')
        }));
        return { run, receipt, results };
    }
    /** 最近一次宏执行的真实账（诊断卡读它，不重算）。 */
    lastChain() { return this._lastChain; }
    /**
     * [EO18] 旧形状兼容：旧调用方写的是 { type: 'toggleWifi' | 'setDnd' | 'openApp', value }。
     *   认得的翻成新形状；翻不出来的（例如 openApp 没给 appId）原样交给面去拒，
     *   不在这里补一个默认 App 然后报成功。
     */
    _legacyActions(actions) {
        const list = Array.isArray(actions) ? actions : [];
        return list.map((act) => {
            if (!act || typeof act !== 'object') return act;
            if (safeStr(act.kind) !== '') return act;
            const t = safeStr(act.type);
            if (t === 'toggleWifi') return { id: safeStr(act.id), kind: 'sys.toggle', args: { target: 'wifi', value: !!act.value } };
            if (t === 'setDnd') return { id: safeStr(act.id), kind: 'sys.toggle', args: { target: 'dnd', value: !!act.value } };
            if (t === 'openApp') return { id: safeStr(act.id), kind: 'app.open', args: { appId: safeStr(act.appId) || safeStr(act.value) } };
            return act;
        });
    }
    /**
     * [EO18] 真执行适配器：只放真有面的能力。
     *   openApp / goHome 走全仓唯一派发链（phone:openApp / phone:goHome），不另造一套；
     *   setFlag 落到 system-controls 那几支笔；anti-peek 要看插件桥在不在。
     *   musicControl 按动作类型分流（media.next 就下一首，其余当播放/暂停）。
     */
    _actionAdapters() {
        const self = this;
        const bridge = (typeof window !== 'undefined') ? (window.VirtualPhone && window.VirtualPhone.lonshaBridge) || null : null;
        return {
            openApp: (args) => {
                try {
                    window.dispatchEvent(new CustomEvent('phone:openApp', { detail: { appId: String(args.appId) } }));
                    return { ok: true };
                } catch (_e) { return { ok: false, reason: 'dispatch-failed' }; }
            },
            goHome: () => {
                try {
                    window.dispatchEvent(new CustomEvent('phone:goHome'));
                    return { ok: true };
                } catch (_e) { return { ok: false, reason: 'dispatch-failed' }; }
            },
            setFlag: (args) => {
                const target = String(args.target);
                if (target === 'dnd') { writeFlag(self.storage, SYS_KEYS.DND, args.value); return { ok: true }; }
                if (target === 'wifi') { writeFlag(self.storage, SYS_KEYS.WIFI, args.value); applyWifiIndicator(args.value); return { ok: true }; }
                if (target === 'torch') { writeFlag(self.storage, SYS_KEYS.FLASHLIGHT, args.value); applyFlashlightVisual(args.value); return { ok: true }; }
                if (target === 'anti-peek' && bridge && typeof bridge.setManualAntiPeek === 'function') {
                    bridge.setManualAntiPeek(args.value);
                    return { ok: true };
                }
                return { ok: false, reason: 'target-not-wired' };
            },
            lockNow: () => (lockNow(self.phoneShell) ? { ok: true } : { ok: false, reason: 'no-lock-face' }),
            musicControl: (args, action) => musicControl((action && action.kind === 'media.next') ? 'next' : 'toggle')
        };
    }
    /** [EO18] 目标登记：setFlag 只认真有笔的那几个（anti-peek 要看桥在不在）。 */
    _actionSupports() {
        const bridge = (typeof window !== 'undefined') ? (window.VirtualPhone && window.VirtualPhone.lonshaBridge) || null : null;
        const flags = ['dnd', 'wifi', 'torch'];
        if (bridge && typeof bridge.setManualAntiPeek === 'function') flags.push('anti-peek');
        return { setFlag: flags };
    }
    /** [EO18] 开关当前真值（不看有没有界面）：诊断与非 UI 环境自证用。 */
    readState() {
        return {
            dnd: isDndOn(this.storage),
            wifi: isWifiOn(this.storage),
            torch: isFlashlightOn(this.storage),
            antiPeek: this._tileState('anti-peek'),
            scale: readShellScale(this.storage)
        };
    }

    /** 供外部同步开关外观（如设置页改了缩放/开关） */
    syncFromStorage() {
        if (!this._root) return;
        const root = this._root;
        const dnd = root.querySelector('#sys-cc-dnd');
        if (dnd) this._paintTile(dnd, isDndOn(this.storage));
        const wifi = root.querySelector('#sys-cc-wifi');
        if (wifi) this._paintTile(wifi, isWifiOn(this.storage));
        const torch = root.querySelector('#sys-cc-torch');
        if (torch) this._paintTile(torch, isFlashlightOn(this.storage));
        const slider = root.querySelector('#sys-cc-scale');
        if (slider) slider.value = String(readShellScale(this.storage));
    }
}

export default ControlCenter;