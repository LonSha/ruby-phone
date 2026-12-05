/**
 * 成就簿 (Achievement App) - 数据管理模块
 * 管理 666 条全量成就定义、已解锁清单与进度统计
 * 零数据库依赖，跨会话/会话级双模存储
 */

import { achievementCodex } from '../../config/achievement-codex.js';

export class AchievementData {
  constructor(storage) {
    this.storage = storage;
    this.storageKey = 'ruby_unlocked_achievements';
    this.achievementsCatalog = [];
    this.unlockedMap = new Map(); // id -> timestamp
    
    this._loadCatalog();
    this.loadState();
  }

  async _loadCatalog() {
    try {
      const res = await fetch(new URL('../../data/achievements.json', import.meta.url));
      if (res.ok) {
        this.achievementsCatalog = await res.json();
      }
    } catch (e) {
      console.warn('[AchievementData] 加载 achievements.json 失败:', e);
    }
    /* [P4-13] 目录是 async fetch 来的：首屏很可能在它到达之前就渲染完了。
     *   修前实测后果：屏上是「0 / 0 项 · 0%」，与「目录为空」分不开。
     *   这里只做一件事 —— 到货后通知宿主重渲染（回调由 App 绑，数据层不认识视图）。 */
    try {
      if (typeof this.onCatalogReady === 'function') this.onCatalogReady();
    } catch (_e) { /* 重渲染失败不阻断加载 */ }
  }

  loadState() {
    try {
      const raw = this.storage?.get?.(this.storageKey);
      if (raw) {
        const data = typeof raw === 'string' ? JSON.parse(raw) : raw;
        if (typeof data === 'object' && data !== null) {
          this.unlockedMap = new Map(Object.entries(data));
        }
      }
    } catch (e) {
      console.warn('[AchievementData] 读取成就状态失败:', e);
    }
  }

  saveState() {
    try {
      const obj = Object.fromEntries(this.unlockedMap);
      this.storage?.set?.(this.storageKey, obj);
    } catch (e) {
      console.warn('[AchievementData] 保存成就状态失败:', e);
    }
  }

  unlock(achId) {
    if (this.unlockedMap.has(achId)) return false; // 已解锁过
    const ach = this.achievementsCatalog.find(a => a.id === achId);
    if (!ach) return false;

    const now = Date.now();
    this.unlockedMap.set(achId, now);
    this.saveState();
    return ach;
  }

  isUnlocked(achId) {
    return this.unlockedMap.has(achId);
  }

  getCategories() {
    const cats = new Set(this.achievementsCatalog.map(a => a.cat));
    return Array.from(cats);
  }

  /**
   * [P4-13] 图鉴读数（分类完成度 / 隐藏遮蔽面 / 最近解锁 / 对账归因）。
   *   判定全在 config/achievement-codex.js（纯函数）；本方法只把两个真源递进去：
   *   目录（async fetch 来的 666 条）与解锁记录（会话级 Map）。
   */
  codex() {
    return achievementCodex({ catalog: this.achievementsCatalog, unlocked: this.unlockedMap });
  }

  getStats() {
    const total = this.achievementsCatalog.length;
    const unlocked = this.unlockedMap.size;
    const percent = total > 0 ? Math.round((unlocked / total) * 100) : 0;
    return { total, unlocked, percent };
  }

  getAchievements(cat = '全部', kw = '') {
    return this.achievementsCatalog.filter(a => {
      const matchCat = cat === '全部' || a.cat === cat;
      if (!matchCat) return false;
      if (!kw || !kw.trim()) return true;
      const t = kw.trim().toLowerCase();
      return a.name.toLowerCase().includes(t) || (a.intro && a.intro.toLowerCase().includes(t));
    });
  }
}
