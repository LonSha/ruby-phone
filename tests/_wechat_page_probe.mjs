/* ============================================================
 * tests/_wechat_page_probe.mjs — R27-O16 微信四页边界的证据链探针
 * ------------------------------------------------------------
 * 两件被测物：
 *   ① 设置页渲染面：renderWechatSettingsHtml(app) 的整页 HTML 串。
 *      拆分前这段 HTML 在 wechat-app.js 的 showSettings() 方法体里，
 *      拆分后搬到 apps/wechat/settings-view.js，用 `this.`→`app.` 一字不改。
 *      ——这里给它一个只提供「它真正读到的宿主面」的桩 app，渲染出同一段串。
 *   ② 存档字节：给 WechatData 一个确定的假 storage，跑一段覆盖
 *      会话/联系人/朋友圈/设置四页数据写入的固定操作序列，
 *      把整份 storage 按 key 排序序列化后取 sha256 —— 这就是「存档字节」。
 *
 * 确定性（不是猜）：
 *   · 操作序列里所有 id / timestamp 都显式给死，不靠 Date.now / Math.random；
 *   · 探针再把 Date.now 冻在 FIXED_NOW 上，双保险；
 *   · 存档序列化用 stableStringify（对象键递归排序），跨机器同形。
 * ============================================================ */
import { createHash } from 'node:crypto';
import { WechatData } from '../apps/wechat/wechat-data.js';
import { renderWechatSettingsHtml } from '../apps/wechat/settings-view.js';

export const FIXED_NOW = Date.UTC(2026, 11, 7, 13, 17, 0);

export function sha256(s) {
  return createHash('sha256').update(String(s), 'utf8').digest('hex');
}

/** 递归按键排序的稳定 JSON：同一对象换机器序列化同形。 */
export function stableStringify(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return '[' + value.map(stableStringify).join(',') + ']';
  const keys = Object.keys(value).sort();
  return '{' + keys.map((k) => JSON.stringify(k) + ':' + stableStringify(value[k])).join(',') + '}';
}

/* ---------------- 假 storage（与 wechat-background.test 同形） ---------------- */
class MemoryStorage {
  constructor(seed = {}, globalValues = new Map()) {
    this.values = new Map(Object.entries(seed));
    this.globalValues = globalValues;
  }
  _getStore(key) {
    return String(key || '').startsWith('global_') ? this.globalValues : this.values;
  }
  get(key, fallback = null) {
    const store = this._getStore(key);
    return store.has(key) ? store.get(key) : fallback;
  }
  set(key, value) {
    const store = this._getStore(key);
    if (value === null || value === undefined) store.delete(key);
    else store.set(key, value);
  }
}

const SEED_DATA = {
  userInfo: { name: '测试用户', signature: '原签名', wxid: 'wxid_fixture0001', globalChatBackground: null, chatListBackground: null },
  chats: [],
  contacts: [],
  moments: [],
};

function makeStorage() {
  return new MemoryStorage({ wechat_data: JSON.stringify(SEED_DATA) });
}

/* ---------------- ① 设置页渲染面 ---------------- */
export function renderSettingsWithStub() {
  const savedWindow = globalThis.window;
  globalThis.window = {
    VirtualPhone: {
      promptManager: { prompts: { wechat: {} } },
      worldbookManager: { getEnabled: () => true },
      storage: { get: () => null },
    },
  };
  const stubApp = {
    _getMainShellBackgroundConfig: () => ({
      appClass: 'wechat-app',
      appStyle: 'color:#000;',
      contentBgStyle: 'background:#ededed;',
    }),
    inlineBar: { enabled: () => true },
    wechatData: {
      getUserInfo: () => ({ name: '用户', signature: '签名', momentsBackground: '' }),
      getOnlineModeStorageKey: () => 'wechat_online_mode',
      getOnlineOnlyModeStorageKey: () => 'wechat_online_only_mode',
    },
    _ensureChatCssPresetState: () => ({
      profiles: [{ id: 'default', name: '默认', builtin: true, css: '' }],
      activeId: 'default',
      activeProfile: { id: 'default', name: '默认', builtin: true, css: '' },
    }),
  };
  try {
    const html = renderWechatSettingsHtml(stubApp);
    return { html, sha: sha256(html), length: html.length };
  } finally {
    globalThis.window = savedWindow;
  }
}

/* ---------------- ② 存档字节：四页基本操作序列 ---------------- */
/** 覆盖四页数据写入的固定序列（会话 / 联系人 / 朋友圈 / 设置）。
 *  每次从同一 SEED 起跑，所有 id / 时间戳写死，故存档字节确定。 */
export function runArchiveSequence() {
  const savedNow = Date.now;
  const savedRandom = Math.random;
  Date.now = () => FIXED_NOW;
  Math.random = () => 0.424242424;
  try {
    const storage = makeStorage();
    const wd = new WechatData(storage);
    /* 联系人页：加一个联系人 + 改一次 */
    wd.addContact({ id: 'c-alan', name: '阿岚', avatar: '👤', signature: '海边的人' });
    wd.updateContact('c-alan', { signature: '海边的人（改）' });
    /* 会话页：建一个单聊 + 追加两条消息 */
    wd.createChat({ id: 'chat-alan', name: '阿岚', type: 'single', contactId: 'c-alan' });
    wd.addMessage('chat-alan', { id: 'm-1', type: 'text', content: '在吗？', sender: '我', timestamp: FIXED_NOW });
    wd.addMessage('chat-alan', { id: 'm-2', type: 'text', content: '在的。', sender: '阿岚', timestamp: FIXED_NOW + 60000 });
    /* 朋友圈页：发一条 + 删一条 */
    wd.addMoment({ id: 'mo-1', authorName: '阿岚', content: '今天风很大', timestamp: FIXED_NOW });
    wd.addMoment({ id: 'mo-2', authorName: '阿岚', content: '待删', timestamp: FIXED_NOW + 1000 });
    wd.deleteMoment('mo-2');
    /* 设置页：改用户资料 */
    wd.updateUserInfo({ name: '测试用户（改）', signature: '新的签名' });
    /* 落盘 */
    wd.saveData();
    /* 整份存档按 key 排序序列化 */
    const entries = [];
    const allKeys = new Set([...storage.values.keys(), ...storage.globalValues.keys()]);
    for (const k of [...allKeys].sort()) {
      const store = String(k).startsWith('global_') ? storage.globalValues : storage.values;
      entries.push(k + '\u0000' + stableStringify(store.get(k)));
    }
    const archive = entries.join('\n');
    return { archive, sha: sha256(archive), keyCount: allKeys.size };
  } finally {
    Date.now = savedNow;
    Math.random = savedRandom;
  }
}
