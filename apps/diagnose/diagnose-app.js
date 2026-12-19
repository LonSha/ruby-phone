/* ========================================================
 * diagnose-app.js - 诊断中心 · 控制器 [v2.99.0]
 * --------------------------------------------------------
 * 与 place-app.js 同构：不持有任何读数副本，每次 render 现取。
 * 为什么刻意不缓存：本仓治理过多轮「读数停在旧值」的形态（v2.77 生活事件、
 * v2.81 搜索索引、v2.91 桌面角标）。诊断页的读数如果缓存，
 * 就会把「刚才好好的」当成「现在也好好的」。
 *
 * 本 App **不使用任何 storage 键**（有意为之）：它不持久化任何状态，
 * 因此不需要登记会话隔离键，也不参与换会话重绑。
 * ======================================================== */
'use strict';

import { DiagnoseView } from './diagnose-view.js';
import { collectDiagnose, summarizeDiagnose } from './diagnose-data.js';
/* [v3.4.2 · F-5] 沉默降级告警面：控制器也接一份 —— 让「宿主/其它 App 直接调 collect()」
 *   这条路同样能拿到沉默告警（此前只有视图渲染这条路有）。这两条路的分工与本文件顶部
 *   说明一致：视图负责渲染，控制器负责对外提供读数出口。 */
import { silenceAlerts, silenceSummary } from '../../config/silence-guard.js';
/* [R30 · 合并第 7 组] 诊断族：diagnose 当宿主，吸收诊断归因（diagnosereason）与诊断案头（diagdesk）
 *   两个入口。模块本体一行未删（apps/diagnose/diagnose-reason*.js 与 apps/diagdesk/ 全留）；
 *   被并关系真源 config/app-merge-aliases.js，页签条 / 补投公用件 config/app-merge-host.js。 */
import {
    ensureMergedAppAssets, hostTabBarHtml, bindHostTabBar, mergedAppShell, hostSubBodies
} from '../../config/app-merge-host.js';
import { appSurfaceColor } from '../../config/app-surfaces.js';
import { DiagnoseReasonApp } from './diagnose-reason-app.js';
import { DiagdeskApp } from '../diagdesk/diagdesk-app.js';
/* [R30 · 第 16 组] 系统治理三件：SullyOS 治理案头 / 备份恢复 / 无障碍操作台（本体与视图一行未改，走代理 shell）。 */
import { SullydeskApp } from '../sullydesk/sullydesk-app.js';
import { BackupdeskApp } from '../backupdesk/backupdesk-app.js';
import { AccessdeskApp } from '../accessdesk/accessdesk-app.js';
/** 宿主三档：诊断本体 + 两个被并进来的诊断族 App（顺序即页签条顺序）。 */
const DIAGNOSE_HOST_TABS = [
    { id: 'diagnose', label: '诊断' },
    { id: 'diagnosereason', label: '诊断归因' },
    { id: 'diagdesk', label: '诊断案头' },
    /* [R30 · 第 16 组] 系统治理三件 */
    { id: 'sullydesk', label: 'SullyOS 治理案头' },
    { id: 'backupdesk', label: '备份恢复' },
    { id: 'accessdesk', label: '无障碍操作台' }
];
export class DiagnoseApp {
    constructor(phoneShell, storage) {
        this.phoneShell = phoneShell;
        this.storage = storage;
        this.view = new DiagnoseView(this);
        /* [R30 · 合并第 7 组] 宿主页签态与两个被并子实例（懒建，见 _ensureSubApps）。 */
        this._hostTab = 'diagnose';
        this._diagnosereasonApp = null;
        this._diagdeskApp = null;
        /* [R30 · 第 16 组] 系统治理三件的槽位 + 代理挂载现场。 */
        this._sullydeskApp = null;
        this._backupdeskApp = null;
        this._accessdeskApp = null;
        this._proxyTarget = null;
        this._subShell = mergedAppShell(this.phoneShell, () => this._proxyTarget);
    }
    /* [R30 · 合并第 7 组] 旧入口的页签投递口：index.js 把被并的 App 改写成 { appId: 'diagnose', tab }。
     *   白名单写成内联数组（v3650 B 组按 shape array 对账）。 */
    setTab(tab) {
        const t = String(tab || '');
        const ok = ['diagnose', 'diagnosereason', 'diagdesk', 'sullydesk', 'backupdesk', 'accessdesk'];
        if (!ok.includes(t)) return;
        this._hostTab = t;
    }
    /* 两个被并进来的 App 懒建；仍挂 window.VirtualPhone.<key>（换会话重绑表按 key 找它们）。 */
    _ensureSubApps() {
        const shell = this._subShell;
        /* [R30 · 第 20 组·统一挂载口] 子实例一律用**代理 shell**：前几组只把后加的几只接上代理，早期并进的那批拿的是真 shell，
         *   渲染写回主屏布层（而不是本档页签体）⇒ 页签体空白、内容跑到外层。浏览器门 r30-*-host 实测：
         *   tab-mount-xhs / -tieba / -punchcard 等 20 多条“子节点=0”。改成同一个代理后，子 App 模块本体与视图一行未改。 */
        const storage = this.storage;
        const hasVp = (typeof window !== 'undefined' && window.VirtualPhone);
        if (!this._diagnosereasonApp) {
            this._diagnosereasonApp = hasVp
                ? (window.VirtualPhone.diagnoseReasonApp = new DiagnoseReasonApp(shell, storage))
                : new DiagnoseReasonApp(shell, storage);
        }
        if (!this._diagdeskApp) {
            this._diagdeskApp = hasVp
                ? (window.VirtualPhone.diagdeskApp = new DiagdeskApp(shell, storage))
                : new DiagdeskApp(shell, storage);
        }
        /* [R30 · 第 16 组] 三件走代理 shell：本体与视图一行未改，挂载点由宿主当场指定。 */
        const sub = this._subShell;
        if (!this._sullydeskApp) this._sullydeskApp = hasVp ? (window.VirtualPhone.sullydeskApp = new SullydeskApp(sub, storage)) : new SullydeskApp(sub, storage);
        if (!this._backupdeskApp) this._backupdeskApp = hasVp ? (window.VirtualPhone.backupdeskApp = new BackupdeskApp(sub, storage)) : new BackupdeskApp(sub, storage);
        if (!this._accessdeskApp) this._accessdeskApp = hasVp ? (window.VirtualPhone.accessdeskApp = new AccessdeskApp(sub, storage)) : new AccessdeskApp(sub, storage);
        return {
            diagnosereason: this._diagnosereasonApp, diagdesk: this._diagdeskApp,
            sullydesk: this._sullydeskApp, backupdesk: this._backupdeskApp, accessdesk: this._accessdeskApp
        };
    }
    /* 诊断本体（第一档）：原 render 那三行原样搬迁 —— 传了容器就画进页签体，没传就退回 diagnose-main 图层。 */
    _renderSelf(container) {
        this.view.render(container || this.phoneShell?.layerHost?.('diagnose-main') || this.phoneShell?.screen);
    }
    /* 宿主页签壳：三档页签条 + 页签体，全部画在 diagnose-main 这一个图层里。 */
    _renderHostShell(tab) {
        const shell = this.phoneShell;
        const container = (shell && typeof shell.layerHost === 'function')
            ? shell.layerHost('diagnose-main')
            : (shell ? shell.screen : null);
        if (!container) return;
        container.innerHTML = '<div class="diagnose-hub" style="display:flex;flex-direction:column;height:100%;min-height:0;">'
            + hostTabBarHtml(DIAGNOSE_HOST_TABS, tab, { maxCols: 3 })
            + '<div class="diagnose-hub-body" data-host-body="' + tab + '" style="flex:1 1 auto;min-height:0;overflow:auto;"></div>'
            + '</div>';
        bindHostTabBar(container, (id) => { this.setTab(id); this.render(); });
        const body = container.querySelector('.diagnose-hub-body');
        if (!body) return;
        try { body.style.background = appSurfaceColor(tab); } catch (_e) { /* 无颜色表时保持宿主底 */ }
        if (tab === 'diagnose') { this._renderSelf(body); return; }
        const subs = this._ensureSubApps();
        const sub = subs[tab];
        if (!sub) { this._renderSelf(body); return; }
        /* 被并的 App 不再走 index.js 的 phone:openApp 通路 ⇒ 样式没人投，这里补投。 */
        ensureMergedAppAssets(tab);
        /* [R30 · 第 16 组] 挂载现场指到「本档常驻子容器」（换档时它被搬进新页签体，缓存 root 不会掉）。 */
        this._proxyTarget = hostSubBodies(this, body, tab);
        try { sub.render(); } catch (_e) { body.textContent = '页签加载失败：' + tab; }
    }

    /**
     * 一次性取齐五面读数（供宿主/其它 App/测试直接调用；纯读）。
     * 方法名刻意**不叫 snapshot**：本仓第九道门（bridge-contract）把产品代码里
     * 的 `.snapshot(` 一律判为「调用式读桥」（推送型桥的 snapshot 是对象，
     * 调它必抛 TypeError），而本方法与桥无关。命名服从门禁口径，避免
     * 「真违规被噪声淹没」。
     */
    collect() {
        /* [v3.5.1 · F-8] 存档健康面要读 storage（P-4 的两个只读裁定出口）；
         *   本 App 不自持副本，直接把宿主注入的那个实例传下去（纯读，不写）。 */
        return collectDiagnose(null, this.storage);
    }

    /** 一行总述（供宿主诊断与通知） */
    summaryLine() {
        try { return summarizeDiagnose(this.collect()); }
        catch (_e) { return '诊断读数失败（已降级）'; }
    }

    /**
     * [v3.4.2 · F-5] 沉默降级告警（供宿主诊断 / 其它 App / 测试）。
     *   为什么要在控制器上也开这个出口：视图那条路只有在**用户真的打开诊断页**时才走，
     *   而「沉默」这件事恰恰是「用户不会主动去看」的那类问题 —— 宿主若要在别处
     *   （例如统一的健康检查）读它，需要一个不经视图的出口。
     *   本方法**只读**：不记账（记账在渲染路径上做，避免同一轮被记两次），
     *   只按当轮读数 + 既有台账算告警。
     */
    silenceAlerts(pkg) {
        try {
            /* 取数走模块函数、**不经实例方法**：实例方法那个名字是 v299 F4 负控制的
             *   「恰好命中一次」锚点（那条判的是「改回 snapshot 命名 ⇒ J2 红灯」），
             *   在这里多一处调用会让锚点变成歧义 —— 锚点歧义在负控制里等于判据脆化。
             *   另：注释里也**不引那个标识符形**（引了同样会被锚点扫描数到）。
             *   本方法也支持调用方把已取好的包直接传进来（诊断视图就是这么用的），
             *   避免同一次渲染里取两遍数。 */
            const p = pkg || collectDiagnose(null, this.storage);
            return silenceAlerts(typeof window !== 'undefined' ? window : null, p);
        } catch (_e) { return []; }
    }

    /** 沉默告警的一句话总述（无告警时为空串 —— 不给「一切正常」的绿灯结论） */
    silenceSummaryLine() {
        return silenceSummary(this.silenceAlerts());
    }

    /**
     * 换会话 / 清数据：本 App 不持有任何副本，无需重绑。
     * 保留空实现是为了让它落进懒加载 App 重绑表（三条路径共用同一入口）。
     */
    onChatChanged() {
        /* 无状态：下帧现取 */
    }

    /** 无常驻资源（无监听器/定时器/域） */
    deactivate() {
        /* 无资源需回收 */
    }

    /* [R30 · 合并第 7 组] 三档宿主：诊断本体搬进 _renderSelf（原那三行原样搬迁），
     *   页签条 + 页签体统一画在 diagnose-main 单图层（_renderHostShell）。 */
    render() {
        this._renderHostShell(this._hostTab || 'diagnose');
    }
}

export default DiagnoseApp;
