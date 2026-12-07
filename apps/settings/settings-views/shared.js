/**
 * apps/settings/settings-views/shared.js — [R27-O17] 设置页视图层的共享小件
 *
 * 【为什么单独一层】O17 把 `settings-app.js`（12,863 行）里的 `render*Section()` 整段
 *   搬到 `settings-views/` 各页文件。这些函数体里有 5 个**模块级小件**被多个页共用
 *   （折叠箭头 HTML / 大厅互联两个键名 / 标签过滤两条取口包装）。
 *   它们若各自在页文件里重抄一份，就变成「同一事实两份实现」——本仓反复反的形态。
 *   故集中在本文件，主文件与各页文件一律从这里取，**只此一份**。
 *
 * 【与主文件的关系】主文件把这 5 个名字的本地定义删掉、改为从这里 import；
 *   名字与值逐字不变（值级判据见 tests/r27_o17_settings_view_boundary.test.mjs 的 A 组）。
 */
import * as PhoneTagFilter from '../../../config/tag-filter.js';

/** 折叠行右侧的小箭头（设置页里成对出现的「展开/收起」视觉件）。 */
export const SETTINGS_FOLD_ARROW_HTML = '<span class="settings-fold-arrow" aria-hidden="true"><i class="fa-solid fa-chevron-right"></i></span>';

/** 大厅互联：被链接的角色 id 清单键（随会话隔离）。 */
export const LOBBY_LINK_CHARACTER_IDS_KEY = 'phone-lobby-link-character-ids';

/** 大厅互联：被链接的群 id 清单键（随会话隔离）。 */
export const LOBBY_LINK_GROUP_IDS_KEY = 'phone-lobby-link-group-ids';

/* 标签过滤的两条取口：真源在 config/tag-filter.js，宿主侧没有该函数时给**如实缺席**的回落
 * （`available:false` / 全关），不假装「没有黑名单就等于全放行」。 */
export const getMemoryTagFilterInfo = typeof PhoneTagFilter.getMemoryTagFilterInfo === 'function'
    ? PhoneTagFilter.getMemoryTagFilterInfo
    : () => ({ available: false, hasGaigai: false, hasYuzukiMemory: false, name: '' });

export const readPhoneTagFilterConfig = typeof PhoneTagFilter.readPhoneTagFilterConfig === 'function'
    ? PhoneTagFilter.readPhoneTagFilterConfig
    : () => ({ enabled: false, blacklist: '', whitelist: '' });