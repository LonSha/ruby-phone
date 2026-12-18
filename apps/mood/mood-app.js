/* ========================================================
 * 心境 (Mood) App — 聚合情绪引擎 / 积温主动 / 记忆系统 可视化
 *
 * 把 ruby-phone 已移植的三大后台引擎在手机里做成可感知界面:
 *   1. Drivesoid 情绪动力学 (config/drives-engine.js) → 情绪色卡 + 三维度链
 *   2. jiwen 积温 (config/jiwen-engine.js) → 五轴状态 + 当前触发档位
 *   3. 记忆系统 (apps/memory) → 记忆规模 + 召回权限 + 换代统计
 *
 * 只读聚合, 不直接写引擎状态(引擎状态由 index.js 统一推进)。
 * ======================================================== */
'use strict';
import { MoodView } from './mood-view.js';
import { projectMoodMemory } from './mood-core.js';

export class MoodApp {
    constructor(phoneShell, storage) {
        this.phoneShell = phoneShell;
        this.storage = storage;
        this.view = new MoodView(this);
    }

    // 读取 drives 状态 (chatMetadata['st_virtual_phone_drives'].state)
    _getDrivesState() {
        try {
            const ctx = this.storage?.getContext?.();
            if (!ctx?.chatMetadata) return null;
            const store = ctx.chatMetadata['st_virtual_phone_drives'];
            return (store && store.state) || null;
        } catch (e) { return null; }
    }

    // 读取积温状态 (window.VirtualPhone.jiwen.state) + chatMetadata 里的触发档
    _getJiwenState() {
        try {
            const jw = (window.VirtualPhone && window.VirtualPhone.jiwen) || null;
            const state = (jw && jw.state) || null;
            const ctx = this.storage?.getContext?.();
            const jStore = (ctx && ctx.chatMetadata && ctx.chatMetadata['st_virtual_phone_jiwen']) || null;
            return {
                state,
                triggeredAt: (jStore && jStore.triggeredAt) || null,
                proactive: (jStore && jStore.proactive) || null
            };
        } catch (e) { return { state: null, triggeredAt: null, proactive: null }; }
    }

    // 读取记忆系统统计 (window.VirtualPhone.memoryCore)
    _getMemoryStats() {
        try {
            return projectMoodMemory(globalThis.window?.VirtualPhone?.memoryCore);
        } catch (e) { return null; }
    }

    /* [R30 · 第 11 组] 收可选容器（宿主页签体）：给了容器就地画，不整屏换页；
     *   不传时与合并前一致（走 shell.setContent）。 */
    render(container) {
        const drives = this._getDrivesState();
        const jiwen = this._getJiwenState();
        const memory = this._getMemoryStats();
        if (container) { this.view.render(drives, jiwen, memory, container); return; }
        if (!this.phoneShell?.setContent) return;
        this.view.render(drives, jiwen, memory);
    }
}

export default MoodApp;