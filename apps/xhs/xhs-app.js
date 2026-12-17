/**
 * 小红书 (XHS App) - 应用核心控制器
 */
import { DiscoverySession } from '../../config/discovery-session.js';
import { XhsData } from './xhs-data.js';
import { XhsView } from './xhs-view.js';

export class XhsApp {
  constructor(phoneShell, storage) {
    this.phoneShell = phoneShell;
    this.storage = storage;
    this.data = new XhsData(storage);
    this.view = new XhsView(this);
    this.discovery = new DiscoverySession('xhs', storage, () => {
      const btn = this.view.container?.querySelector?.('#xhs-ai-refresh');
      if (btn) btn.textContent = this.discovery.jobs.get('feed') || '生成笔记';
    });

    this._initAiMessageListener();
  }

  _initAiMessageListener() {
    try {
      const context = window.SillyTavern?.getContext?.();
      const eventSource = context?.eventSource;
      const event_types = context?.event_types;
      if (eventSource && event_types) {
        eventSource.on(event_types.MESSAGE_RECEIVED, (data) => {
          const text = data?.message?.mes || '';
          const newNote = this.data.parseFromMessage(text);
          if (newNote) {
            console.log('[XhsApp] 📷 成功从 AI 回复捕获小红书笔记:', newNote.title);
            this.view._renderMasonry();
          }
        });
      }
    } catch (e) {}
  }

  loadDiscovery() {
    const data = this.data;
    return this.discovery.batch(rows => {
      for (const row of rows.slice().reverse()) data.addNote({...row, author: row.author || '匿名作者', content: row.desc, source: 'discovery'});
      if (this.view.container?.isConnected && this.view.tab === 'feed') this.view._renderMasonry();
    });
  }
  onChatChanged() {
    this.discovery.reset();
    // [v2.23.0] 换会话重绑：重建数据层从新会话键重新载入。
    //   保留实例与构造期注册的常驻监听器，避免重建实例导致监听器累积。
    this.data = new XhsData(this.storage);
  }

  /* [R30 · 合并第 3 组] render(container) 可选宿主容器：宿主 weibo 挂载时把页签体传进来；
   *   不传参时与合并前逐字一致（旧入口 / 旧测试照旧）。 */
  render(container) {
    const screen = container || this.phoneShell.layerHost?.('xhs-main') || this.phoneShell.screen;
    this.view.render(screen);
    if (this.view.tab === 'feed' && !this.discovery.attempted && globalThis.window?.VirtualPhone?.apiManager?.callAI
      && !this.data.getNotes().some(row => row.source === 'discovery')) this.loadDiscovery();
  }
}
