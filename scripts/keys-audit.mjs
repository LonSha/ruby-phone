#!/usr/bin/env node
/**
 * keys-audit.mjs — [v2.69.0] 会话键归属门禁（第六道门）
 *
 * 动机（为什么需要它）
 *   `config/storage.js` 的 `CHAT_DATA_PATTERNS` 决定每个 storage 键**落在哪里**：
 *   命中 → 当前会话的 chatMetadata（会话隔离）；不命中 → 全局 extensionSettings。
 *   判错的后果是本仓最贵的形态：**不报错、不崩溃、只错数据**。
 *     · 该隔离的漏配 → 换角色/换会话时数据串味（v2.8.10 事故：成就/抽卡/生理/塔罗互相污染）；
 *     · 不该隔离的误配 → 本该全局的设置跟着会话走，切角色后设置"莫名丢了"。
 *   而在此之前**没有任何地方能回答「这个键归谁、该不该隔离」**：旧的 `/^ruby_/` 兜底条
 *   把 12 个键一口吞下（归属不可知，v2.69.0 已收紧为逐键枚举），其余键散落在各处调用点。
 *
 * 判据（K1 / K2 / K3）
 *   K1（登记完整）真仓库里**每个** storage 键都必须在 `KEY_REGISTRY` 登记并声明 scope。
 *        登记不到的键 ⇒ 红灯（exit 1）。这条把「新增键」从「随手写」变成「必须回答归属」。
 *   K2（归类一致）登记声明的 scope 必须与 `CHAT_DATA_PATTERNS` 的**实际匹配结果**一致。
 *        不一致 ⇒ 红灯（exit 1）。本门禁的核心价值：把「意图」与「机制」钉在一起，
 *        任一侧改动而另一侧未跟上都会被抓住（改了正则忘了改登记，或反之）。
 *   K3（清单存活）`KEY_REGISTRY` 每条登记都必须**仍能在真仓库找到对应使用点**。
 *        零命中 ⇒ exit 2 拒判 —— 与 E10 / R2b / R3b 同族：白名单是准入闸，不是放行条。
 *
 * 关于 `legacy` 标记（历史误存键）
 *   实测有**刻意保留**的历史键：`apps/games/catbox/catbox-data.js` 的
 *   `LEGACY_STORAGE_KEY = 'games_catbox_state'`，作用是「读旧档 → 迁移到新键 → 删旧键」。
 *   迁移完成后该键在仓库里可能已**无写方**（只剩读+删）。这类键标记 `legacy: true`：
 *   K3 仍要求它活着（还有迁移读点），但它**不参与 K2**——它的 scope 由「当年」决定，
 *   是否命中当前 patterns 反映的是历史包袱；硬判会让人为了消红灯去改正则，
 *   反而丢掉旧档迁移能力。
 *
 * 用法
 *   node scripts/keys-audit.mjs              # 校验（npm run keys）
 *   node scripts/keys-audit.mjs --list       # 列出全部登记
 *   node scripts/keys-audit.mjs --root <dir> # 校验指定目录（负控制测试用）
 *   RP_KEYS_FIXTURE=1                        # 夹具模式：只放宽存活判定与最低计数闸
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const rootArg = args.indexOf('--root');
const ROOT = rootArg >= 0 ? path.resolve(args[rootArg + 1]) : path.resolve(HERE, '..');
const LIST = args.includes('--list');
const FIXTURE_MODE = process.env.RP_KEYS_FIXTURE === '1';

const read = (rel) => {
  const p = path.join(ROOT, rel);
  return fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : null;
};

/* ---------- 证据面：键使用点抽取 ----------
 * 照搬 v2.68.0 的踩坑结论：只认 **storage 句柄**上的 set/get/remove。
 *   宽口径会把 Map/Set 的 `.get('active')`、组件 `.set('loading')` 当成 storage 键
 *   （实测宽口径 86 个"键"里 40 个是状态标记假阳性）。
 * 另收一类间接层：`this.storageKey = 'x'` / `const X_KEY = 'x'`（消费方读 this.storageKey）。
 *   踩坑：`const WORTH_KEY = 'worth'` 里的 `'worth'` 是 **JSON 字段名**（读 stock.worth），
 *   不是 storage 键。故 --list 会单列「仅由常量层引用的键」供人工复核，防同类混入。 */
const HANDLE = String.raw`(?:(?:window\.)?VirtualPhone(?:\?)?\.storage|phoneStorage|phone(?:\?)?\.storage|\bthis\.storage|\bthis\.app(?:\.phone)?(?:\?)?\.storage|\bapp(?:\.phone)?(?:\?)?\.storage|\bstorage)`;
/* [v3.93.0 · R-X9] 键名字符集**必须含连字符**：本仓实测 142 个键带连字符
 *   （phone-font-scale / phone-image-* / offline-* / story-* …），旧口径
 *   `[A-Za-z_][A-Za-z0-9_]*` 把它们整体挡在 K1/K2/K3 之外 —— 其中 3 个真的
 *   命中 CHAT_DATA_PATTERNS（pending-contacts / story-current-time /
 *   story-initial-time），即「该隔离的键从未被问过归属」。这不是放宽判据，
 *   是把**射程**补回它本来该有的宽度（键是 storage 的实参，字符串里有什么字符
 *   就该认什么字符）。
 *   仍刻意不收模板插值键（`phone-tts-${provider}-voice`）：它不是一个键，
 *   是一个键族，登记它等于登记一个通配 —— 归属不可知正是 v2.69.0 要治的形态。 */
const CALL_RE = new RegExp(HANDLE + String.raw`\??\.(?:set|get|remove)\??\.?\s*\(\s*['"\`]([A-Za-z_][A-Za-z0-9_.-]*)['"\`]`, 'g');
const CONST_RE = /(?:storageKey|\bconst KEY\b|\b[A-Z][A-Z0-9_]*_KEY|this\.KEY)\s*[:=]\s*['"`]([A-Za-z_][A-Za-z0-9_]*)['"`]/g;
/* 本地包装层（实测踩到，v2.69.0）：本仓为**可测性**普遍写作
 *     const get = (key, dflt = null) => { try { return storage?.get?.(key, dflt) ?? dflt; } catch { return dflt; } };
 *   之后同文件内用裸 `get('ruby_reading_books')` 读键（global-search-engine.js 的 buildDefaultSources）。
 *   只认 `storage.get(...)` 会漏掉这类键，把它们误报成「登记已失效」（实测：ruby_reading_books 即此形）。
 *   判据：同文件内出现 `=> ... storage?..get?.(key` 形态的包装器定义 ⇒ 该文件的裸 `get('lit')` 也算键面。
 *   刻意只认「参数名就是 key」且「体内确实调 storage.get」的定义，避免把普通 Map 包装误收。 */
const WRAPPER_DEF_RE = /=\s*\(?[\w\s,={}]*\)?\s*=>[\s\S]{0,300}?storage\??\.get\??\.\s*\(\s*key|function\s+get\s*\([\s\S]{0,300}?storage\??\.get\??\.\s*\(\s*key/;
const LOCAL_GET_RE = /\bget\s*\(\s*['"`]([A-Za-z_][A-Za-z0-9_]*)['"`]/g;
/* 间接属性键（v2.90.0 补）：本仓另有一类形态——
 *     this.key = 'life_events_v1';   // 构造期把键名存进实例属性
 *     this.storage?.get?.(this.key);  // 之后经 this.<prop> 间接读写
 *   旧抽取面只认字面量实参（'life_events_v1' 从不作为字面量出现），
 *   于是 life_events_v1 等 14 个键**从未进入登记面**：K1/K2/K3 对它全部失效。
 *   规则：同文件内出现 `this.<prop> = '<lit>'` 且存在 `storage…(this.<prop>` 调用时，
 *   把 <lit> 收编为该文件的 storage 键。刻意要求「同文件确有间接调用」——
 *   避免把只是赋值未使用、或仅作常量描述的字面量误收。 */
const PROP_ASSIGN_RE = /this\.([A-Za-z_$][\w$]*)\s*=\s*['"`]([A-Za-z_][A-Za-z0-9_]*)['"`]/g;
const PROP_CALL_RE = /(?:storage|VirtualPhone(?:\?)?\.storage)\??\.(?:set|get|remove)\??\.?\s*\(\s*this\.([A-Za-z_$][\w$]*)\b/g;
/* `worth` 例外（实测踩到）：`const WORTH_KEY = 'worth'` 里的 `'worth'` 是 **JSON 字段名**
 *   （asset-project.js 用它读 `stock.worth`），不是 storage 键，也没有任何 storage 调用点。
 *   它靠 `_KEY` 后缀形似键名，无法从语法上区分开同类命名；故显式排除并写明理由——
 *   这是本门禁**唯一**的口径例外，新增例外必须同规格写明「为什么它不是键」。 */
const NON_KEY_LITERALS = new Set(['worth', '__ubBackGuard',
  /* `undated`（v4.155.0 实测踩到）：v4.154.0 相册剧情分组的**显示分组键**
   （config/album-story-face.js 的 UNDATED_DAY_KEY，照片按剧情日期分组的内存 Map 键），
   没有任何 storage 调用点。它命中 CONST_RE 是同形巧合：`export const UNDATED_DAY_KEY = 'undated'`
   长得像键常量。照 `worth` 先例显式排除并写明理由 —— **它不是键**：没有 scope 可声明，
   登记进 KEY_REGISTRY 才是真的错（K3 会判它幽灵）。 */
  'undated']);
/* `__ubBackGuard`（v2.99.0 新增，实测踩到）：它是 **window 上的运行时状态槽名**，
 *   由 config/back-guard.js 写入 window[BACK_GUARD_KEY]，与 storage 无关
 *   （back-guard 不调 storage 的任何方法，全仓也无人把它当 storage 键读）。
 *   它命中 CONST_RE 是同形巧合：`const BACK_GUARD_KEY = '__ubBackGuard'` 长得像
 *   `XXX_KEY = '...'`（键常量）。故按 `worth` 的先例显式排除并写明理由 ——
 *   **它不是键**：没有 scope 可声明，登记进 KEY_REGISTRY 才是真的错（K3 会判它幽灵）。 */

const jsFiles = [];
(function walk(dir, base = '') {
  let ents = [];
  try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const e of ents) {
    if (['.git', 'node_modules', 'tests'].includes(e.name) || e.name.startsWith('.')) continue;
    const rel = base ? `${base}/${e.name}` : e.name;
    const abs = path.join(dir, e.name);
    if (e.isDirectory()) walk(abs, rel);
    else if (/\.js$/.test(e.name)) jsFiles.push({ rel, abs });
  }
})(ROOT);

const used = new Map(); // key -> Set('rel [kind]')
const bump = (k, rel, kind) => {
  if (!used.has(k)) used.set(k, new Set());
  used.get(k).add(`${rel} [${kind}]`);
};
for (const f of jsFiles) {
  /* 排除 scripts/：那里的键名是**描述**（本门禁的登记表、注释），不是**使用**。
   * 这正是 v2.68.0 踩到的「门禁自指伪证」形态（证据面混入非证据）。 */
  if (/^scripts\//.test(f.rel)) continue;
  let txt = '';
  try { txt = fs.readFileSync(f.abs, 'utf8'); } catch { continue; }
  for (const m of txt.matchAll(CALL_RE)) bump(m[1], f.rel, 'call');
  for (const m of txt.matchAll(CONST_RE)) {
    if (NON_KEY_LITERALS.has(m[1])) continue;
    bump(m[1], f.rel, 'const');
  }
  /* 间接属性键（v2.90.0）：先收集本文件经 this.<prop> 调 storage 的属性名，
   *   再收编同文件 `this.<prop> = '<lit>'` 的字面量。 */
  const propCalls = new Set([...txt.matchAll(PROP_CALL_RE)].map((m) => m[1]));
  if (propCalls.size > 0) {
    for (const m of txt.matchAll(PROP_ASSIGN_RE)) {
      if (!propCalls.has(m[1])) continue;
      if (NON_KEY_LITERALS.has(m[2])) continue;
      bump(m[2], f.rel, 'prop-key');
    }
  }
  /* 收编条件（v2.69.0 实测踩到歧义后收紧）：仅当该文件**恰有一处** `get` 包装器定义时才收编裸 get。
 *   反例（真仓库实测）：`index.js` 同时含 storage 包装器与音乐卡片标签解析器 `parseMusicCard`
 *   的局部 `const get = (tag) => [...matchAll(regex)]`；后者被裸 get 正则扫成 storage 键
 *   （`get('Char')` / `get('Media')` 等 7 个假键）。一处定义 = 无歧义；两处以上 = 放弃收编
 *   （宁可漏收、由 K1 在真仓库上暴露，也不引入假键）。 */
if (WRAPPER_DEF_RE.test(txt)) {
    const defs = (txt.match(/const\s+get\s*=|function\s+get\s*\(/g) || []).length;
    if (defs === 1) {
      for (const m of txt.matchAll(LOCAL_GET_RE)) {
        if (NON_KEY_LITERALS.has(m[1])) continue;
        bump(m[1], f.rel, 'local-get');
      }
    }
  }
}

/* ---------- 读 CHAT_DATA_PATTERNS 真值 ---------- */
const storageSrc = read('config/storage.js');
if (!storageSrc) {
  console.error(`[keys] ✗ 读不到 config/storage.js（root=${ROOT}）—— fail-closed 拒判`);
  process.exit(2);
}
const pStart = storageSrc.indexOf('CHAT_DATA_PATTERNS = [');
const pEnd = pStart >= 0 ? storageSrc.indexOf('\n        ];', pStart) : -1;
if (pStart < 0 || pEnd < 0) {
  console.error('[keys] ✗ 无法定位 CHAT_DATA_PATTERNS 数组边界（结构守卫）—— fail-closed 拒判');
  process.exit(2);
}
/* 抽取口径：行首缩进后的**第一个正则字面量**（到第一个未转义斜杠结束，之后可有行内注释）。
 *   踩坑：首版用 `/^\s*(\/\^[^\n]*?\/),?\s*$/` 要求行尾即闭合，49 条只认出 15 条
 *   （带行内注释的行全漏）——结构守卫当场拒判，救了一次假绿。 */
const patterns = [...storageSrc.slice(pStart, pEnd)
  .matchAll(/^[ \t]*(\/(?:\\.|[^/\\\n])+\/)/gm)].map((m) => m[1]);
if (!FIXTURE_MODE && patterns.length < 40) {
  console.error(`[keys] ✗ 只解析出 ${patterns.length} 条 CHAT_DATA_PATTERNS（低于下限 40），` +
    '解析器或数组结构已失效 —— fail-closed 拒判');
  process.exit(2);
}
const isChatByMechanism = (key) => patterns.some((p) => {
  const src = p.slice(1, p.lastIndexOf('/'));
  try { return new RegExp(src).test(key); } catch { return false; }
});

/* ---------- KEY_REGISTRY：键归属登记表 ----------
 * 字段：{ key, scope, note, legacy? }
 *   scope  'chat' 会话隔离 / 'global' 全局配置（须与 CHAT_DATA_PATTERNS 实际落点一致）
 *   legacy 历史误存键（读旧档→迁移→删）：不参与 K2，但仍须活着
 * ⚠️ 这是**准入清单**：新增键必须登记，否则 K1 红灯；K3 检查每条是否还活着。 */
const KEY_REGISTRY = [
  /* [v4.158.0 · R24-X5] 离线演示种子：只写进 createMemoryHost() 的内存实现，从不碰宿主 storage。
   *   登记理由：它们是**真的键名**（离线/真机同一份 schema），归属必须先答再写。 */
  { key: 'phone.contacts', scope: 'global', note: '离线演示种子：联系人表' },
  { key: 'phone.messages', scope: 'global', note: '离线演示种子：消息表' },
  { key: 'phone.photos', scope: 'global', note: '离线演示种子：相册表' },
  { key: 'phone.offline.probe', scope: 'global', note: '离线适配器自检用的探针键（读回/删后读回）' },
  /* [v4.157.0 · R22] 新增会话级产品状态；按剧情/角色隔离，不落全局偏好。 */
  { key: 'rp22_chat_bubble_theme', scope: 'chat', note: '微信气泡主题选择' },
  { key: 'rp22_clipboard', scope: 'chat', note: '跨 App 剪贴板暂存内容及来源回执' },
  { key: 'rp22_contact_groups', scope: 'chat', note: '联系人分组投影配置' },
  { key: 'rp22_dnd_schedule', scope: 'chat', note: '微信主动消息免打扰时段配置' },
  { key: 'app_change_left_at', scope: 'chat', note: '离开 App 时剧情时间游标' },
  { key: 'app_change_return_at', scope: 'chat', note: '返回 App 时剧情时间游标' },
  { key: 'device_physical_told_cursor', scope: 'chat', note: '设备叙事已解释游标' },
  /* [v4.155.0 · R21-X3] 静音叙事游标：上一次真给过候选理由的剧情毫秒（宿主记账，桥零写）。 */
  { key: 'silence_told_cursor', scope: 'chat', note: '静音叙事已解释游标（上一次给候选的剧情毫秒）' },
  { key: 'device_runtime_v1', scope: 'chat', note: '剧情设备模拟状态及显式开关' },
  { key: 'security_history_v1', scope: 'chat', note: '安全体检按天留点（随会话隔离，不补造空白日）' },
  { key: 'device_holographic_events_v1', scope: 'chat', note: '全息事件队列，会话隔离而非全局桥配置' },
  // ══ 会话隔离（chatMetadata）══
  // ══ [v4.85.0 · R10] 第十期拟真机制会话隔离数据 ══
  { key: 'audio_wiretap_records', scope: 'chat', note: '环境窃听解密与录音留痕' },
  { key: 'autonomous_life_events_history', scope: 'chat', note: '角色自驱生活偶发事件发生历史' },
  { key: 'battery_thermo_state', scope: 'chat', note: '电池热动力学与电量放电状态' },
  { key: 'cellular_sim_outbox', scope: 'chat', note: '弱网模拟与离线冲刷出站队列' },
  { key: 'cloud_drive_sync_records', scope: 'chat', note: '虚拟云盘文件与同端同步记录' },
  { key: 'dreamscape_mirror_records', scope: 'chat', note: '手机潜意识梦境镜像与深夜草稿物化' },
  { key: 'gallery_public_photos', scope: 'chat', note: '智能相册公开流照片' },
  { key: 'gallery_vault_photos', scope: 'chat', note: '智能相册隐秘保险箱照片' },
  { key: 'hyperlocal_delivery_orders', scope: 'chat', note: '同城外卖投喂与骑手履约订单' },
  { key: 'moments_feed_posts_v2', scope: 'chat', note: '全景朋友圈2.0动态流与角色互动' },
  { key: 'parallel_persona_spaces_data', scope: 'chat', note: '多账户分身空间隔离数据' },
  { key: 'smart_band_biometrics_data', scope: 'chat', note: '健康手环生理指标与心率压力' },
  { key: 'sv_videos_feed', scope: 'chat', note: '拟真短视频与直播动态流' },
  { key: 'sys_notifications_queue', scope: 'chat', note: '系统级常驻通知中心待投递队列' },
  { key: 'vfs_files_registry', scope: 'chat', note: '虚拟文件系统目录与文件注册表' },
  { key: 'wechat_data', scope: 'chat', note: '微信主数据' },
  { key: 'wechat_contact_memory_v1', scope: 'chat', note: '微信联系人记忆' },
  { key: 'wechat_message_sound_enabled', scope: 'chat', note: '微信消息音开关' },
  { key: 'wechat_online_mode', scope: 'chat', note: '微信主动在线（非大厅上下文）' },
  { key: 'wechat_online_only_mode', scope: 'chat', note: '微信仅在线（非大厅上下文）' },
  { key: 'wechat_online_only_real_time_enabled', scope: 'chat', note: '实时回复（非大厅上下文）' },
  { key: 'wechat_online_proactive_enabled', scope: 'chat', note: '主动消息开关（非大厅上下文）' },
  { key: 'wechat_online_proactive_interval_minutes', scope: 'chat', note: '主动消息间隔（非大厅）' },
  { key: 'wechat_online_proactive_last_trigger_at', scope: 'chat', note: '主动消息上次触发' },
  { key: 'wechat_online_proactive_pending_at', scope: 'chat', note: '主动消息待触发时间' },
  { key: 'wechat_online_proactive_quiet_enabled', scope: 'chat', note: '免打扰开关（非大厅）' },
  { key: 'wechat_online_proactive_quiet_start', scope: 'chat', note: '免打扰开始' },
  { key: 'wechat_online_proactive_quiet_end', scope: 'chat', note: '免打扰结束' },
  { key: 'weibo_user_posts', scope: 'chat', note: '微博用户发帖' },
  { key: 'weibo_recommend_posts', scope: 'chat', note: '微博推荐流' },
  { key: 'weibo_hot_searches', scope: 'chat', note: '微博热搜' },
  { key: 'weibo_floor_settings', scope: 'chat', note: '微博楼层设置' },
  { key: 'weibo_auto_last_floor', scope: 'chat', note: '微博自动发帖游标' },
  /* [v4.104.0 · R13-O8] 回收站两键。刻意分两种 scope：
   *   recycle_bin_v1（记录）随会话 —— 删掉的是这段会话里的东西，
   *     落全局会让另一个角色看到「别人删过什么」；
   *   recycle_bin_enabled（开关）走全局 —— 它是用户对这台手机的偏好，
   *     不是某段剧情的状态。两者共用一个前缀就会被一起隔离，故记录格
   *     在 CHAT_DATA_PATTERNS 里是**精确匹配** `/^recycle_bin_v1$/`。
   */
  { key: 'recycle_bin_v1', scope: 'chat', note: '回收站记录（软删快照 + 删除时间）' },
  { key: 'recycle_bin_enabled', scope: 'global', note: '回收站开关（关掉即退回硬删）' },
  { key: 'diary_entries', scope: 'chat', note: '日记条目（home-screen 只读消费）' },
  { key: 'diary_settings', scope: 'chat', note: '日记设置' },
  { key: 'diary_auto_settings', scope: 'chat', note: '日记自动织信设置' },
  { key: 'diary_auto_last_floor', scope: 'chat', note: '日记自动织信游标' },
  /* [v3.10.0 · G-3] 日记侧「此刻生效的设定」块开关。刻意用 `diary_` 前缀（会话级）：
   *   干跑取数是「此刻这个会话会触发哪些设定」，跨会话留存即变成旧读数。 */
  { key: 'diary_dryrun_enabled', scope: 'chat', note: '日记注入世界书干跑取数开关' },
  { key: 'calendar_auto_schedule_last_empty_date', scope: 'chat', note: '日历自动排程游标' },
  { key: 'calendar_memos', scope: 'chat', note: '日历备忘（经 global-search-engine 的 get 包装层读取）' },
  { key: 'calendar_commitments', scope: 'chat', note: '日历约定流程（确认/改期/完成/取消）' },
  // [v2.90.0] 以下 11 键此前经 `this.<prop> = 'lit' + storage.x(this.<prop>)` 形态使用，
  //   旧抽取面看不见它们（K1/K2/K3 失效）。keys-audit 补间接属性键面后强制登记：
  //   全部命中会话前缀（^calendar_ / ^life_events_ / ^weibo_ / ^music_）。
  { key: 'life_events_v1', scope: 'chat', note: '生活事件时间线（life-events.js）' },
  { key: 'calendar_holidays', scope: 'chat', note: '日历节假日表' },
  { key: 'calendar_holiday_defaults_version', scope: 'chat', note: '日历默认节假日版本' },
  { key: 'calendar_theme', scope: 'chat', note: '日历主题' },
  { key: 'calendar_reminder_enabled', scope: 'chat', note: '日历提醒开关' },
  { key: 'calendar_reminder_advance_minutes', scope: 'chat', note: '日历提醒提前分钟' },
  { key: 'calendar_auto_schedule_enabled', scope: 'chat', note: '日历自动排程开关' },
  { key: 'music_favorites', scope: 'chat', legacy: true, note: '音乐收藏（旧版按会话存储，读侧迁移到 global_music_favorites 后废弃）' },
  { key: 'weibo_profile', scope: 'chat', note: '微博个人资料' },
  { key: 'weibo_liked_recommend_posts', scope: 'chat', note: '微博点赞推荐流' },
  { key: 'weibo_liked_hot_search_index', scope: 'chat', note: '微博点赞热搜索引' },
  { key: 'sys_notifs', scope: 'chat', note: '系统通知落账（经包装层读取）' },
  { key: 'memory_core', scope: 'chat', note: '记忆核心（历史键名，与 memory_core_v1 并存）' },
  { key: 'music_playlist', scope: 'chat', note: '播放列表' },
  { key: 'music_card_data', scope: 'chat', note: '音乐卡片' },
  { key: 'music_playback_mode', scope: 'chat', note: '播放模式' },
  { key: 'music_repeat_one', scope: 'chat', note: '单曲循环' },
  { key: 'music_auto_play', scope: 'chat', note: '自动播放' },
  { key: 'music_show_floating', scope: 'chat', note: '悬浮窗开关' },
  { key: 'clock_settings', scope: 'chat', note: '时计设置' },
  { key: 'focus_settings', scope: 'chat', note: '[v3.21.0] 番茄钟设置（模式/时长/目标/分心上限/注入开关）' },
  { key: 'focus_tasks', scope: 'chat', note: '[v3.21.0] 番茄钟任务清单（按会话隔离：换角色不该看到上一个角色的任务）' },
  { key: 'focus_sessions', scope: 'chat', note: '[v3.21.0] 番茄钟专注记录（最近 200 次，聚合口径见 focus-data.projectFocusStats）' },
  { key: 'accounting_settings', scope: 'chat', note: '[v3.22.0] 记账设置（月度预算 / 注入开关 / 流水上限）' },
  { key: 'album_file_transcripts', scope: 'chat', note: '相册文件转写结果，不含原音频' },
  { key: 'accounting_accounts', scope: 'chat', note: '[v3.22.0] 账户列表（账户随会话隔离：换角色不该看到上一个角色的账）' },
  { key: 'accounting_records', scope: 'chat', note: '[v3.22.0] 收支流水（金额一律以分为整数存，方向由 kind 定）' },
  { key: 'piggy_settings', scope: 'chat', note: '[v3.25.0] 存钱罐设置（注入开关 / 注入笔数 / 流水上限）' },
  { key: 'piggy_state', scope: 'chat', note: '[v3.25.0] 存钱罐状态（余额以分为整数存 + 流水 + 亲属卡额度）' },
  { key: 'regexfilter_settings', scope: 'chat', note: '[v3.26.0] 正则过滤器设置（转出 ST 脚本开关 / 预览截断）' },
  { key: 'regexfilter_presets', scope: 'chat', note: '[v3.26.0] 正则方案（方案随会话隔离：换角色不该带着上一个角色的改写规则）' },
  { key: 'punchcard_settings', scope: 'chat', note: '[v3.26.0] 打卡设置（注入开关 / 注入项数 / 保留天数）' },
  { key: 'punchcard_cards', scope: 'chat', note: '[v3.26.0] 打卡卡册（按天归档；项按 id 定位，防删项后下标平移串项）' },
  { key: 'avatarframe_frames', scope: 'chat', note: '[v3.27.0] 头像框·框（本会话的框清单：用户贴进来的素材 + 自建）' },
  { key: 'avatarframe_mounts', scope: 'chat', note: '[v3.27.0] 头像框·挂载（谁挂了哪个框；换角色后那是另一段关系）' },
  { key: 'avatarframe_settings', scope: 'chat', note: '[v3.27.0] 头像框设置（注入开关 / 注入条数）' },
  { key: 'shop_settings', scope: 'chat', note: '[v3.27.0] 商城设置（注入开关 / 注入条数 / 自提口令前缀）' },
  { key: 'shop_products', scope: 'chat', note: '[v3.27.0] 商城商品目录（价格一律以分为整数存）' },
  { key: 'shop_categories', scope: 'chat', note: '[v3.27.0] 商城分类（可扩展，含「它想卖什么」的说明）' },
  { key: 'shop_cart', scope: 'chat', note: '[v3.27.0] 商城购物车（条目 + 数量二元组；不在目录的条目仍留车上并显形）' },
  { key: 'shop_orders', scope: 'chat', note: '[v3.27.0] 商城订单（金额以分存 + 下单时的商品快照）' },
  { key: 'taobao_settings', scope: 'chat', note: '[v3.29.0] 桃宝设置（注入开关 / 注入条数 / 物流时间倍率 / 抓取上限）' },
  { key: 'taobao_products', scope: 'chat', note: '[v3.29.0] 桃宝商品目录（价格一律以分为整数存；可空=未定价）' },
  { key: 'taobao_cart', scope: 'chat', note: '[v3.29.0] 桃宝购物车（条目 + 数量二元组；不在目录的条目仍留车上并显形）' },
  { key: 'taobao_orders', scope: 'chat', note: '[v3.29.0] 桃宝订单（商品快照 + 物流三元组 + 推演出的四段状态）' },
  { key: 'taobao_grabs', scope: 'chat', note: '[v3.29.0] 娃娃机抓取记录（只登记面值，不入任何账）' },
  { key: 'lover_settings', scope: 'chat', note: '[v3.30.0] 恋爱空间设置（注入开关 / 注入条数 / 到点显形 / 一天一次）' },
  { key: 'lover_days', scope: 'chat', note: '[v3.30.0] 恋爱空间起算日（首日即第 1 天；未来日期一律当「还没记录」）' },
  { key: 'lover_footprints', scope: 'chat', note: '[v3.30.0] 今日足迹库（按本地日期键；一天封顶 24 条并如实计数）' },
  { key: 'lover_diary', scope: 'chat', note: '[v3.30.0] 心情日记库（按本地日期键；空串归一成「没记」）' },
  { key: 'lover_letters', scope: 'chat', note: '[v3.30.0] 情书（回信收发对调；回自己的信直接拒收）' },
  { key: 'lover_questions', scope: 'chat', note: '[v3.30.0] 提问与回答（三态不许塌成两态；已答过的再答一律拒收）' },
  { key: 'date_settings', scope: 'chat', note: '[v3.31.0] 约会大作战设置（注入开关 / 注入条数 / 默认出资方式 / 允不允许找 Ta 本人借）' },
  { key: 'date_scenes', scope: 'chat', note: '[v3.31.0] 约会场景册（名字 / 整数金币花费 / 图地址 / 提示词；坏条目如实计数）' },
  { key: 'date_store', scope: 'chat', note: '[v3.31.0] 约会场次与欠账（出资分配不变量「我出的 + Ta 出的 = 花费」；不碰任何余额）' },
  { key: 'lofter_settings', scope: 'chat', note: '[v3.34.0] 老福特设置（列表面 / 每章篇幅 / 每轮条数 / 文风库）' },
  { key: 'lofter_content', scope: 'chat', note: '[v3.34.0] 老福特内容（自建作者 + 稿子 + 合集；超上限如实计数后裁剪）' },
  { key: 'lofter_store', scope: 'chat', note: '[v3.34.0] 老福特互动（关注 / 订阅 tag 与合集 / 我的四个列表各自独立）' },
  { key: 'pixiv_settings', scope: 'chat', note: '[v3.35.0] Pixiv设置（语言模式 / 默认文风 / 隐藏无正文作品 / 字号 / 文风库）' },
  { key: 'pixiv_content', scope: 'chat', note: '[v3.35.0] Pixiv内容（自建作者 + 作品 + 章与评论 + 插画登记；超上限如实计数后裁剪）' },
  { key: 'pixiv_store', scope: 'chat', note: '[v3.35.0] Pixiv互动（关注作者 / 订阅 tag / 收藏 / 追更 / 浏览记录各自独立）' },
  /* [补登记] 发现页推荐批次缓存：与上面三条**分开存**，且与用户登记不混。
   * 凭什么判 chat 而不是 global：它缓存的是「这一轮推荐/插画任务的候选」，
   * 设计上**切会话即失效**、失效后回退本地精选（见 apps/pixiv/pixiv-discovery.js 的
   * `if (!this.attempted && this.rows() === samples)` 兜底）。若判 global，
   * 换会话会读到上一个会话的推荐批次 —— 那正是 K1 要挡的「换会话串味」。
   * 落库时机：该文件由「生成式发现」那一批工作引入，本行随其一起登记。 */
  { key: 'pixiv_discovery_v1', scope: 'chat', note: 'Pixiv发现页推荐批次（换一批的候选 + 插画任务缓存；切会话即失效，回退本地精选）' },
  { key: 'magazine_settings', scope: 'chat', note: '[v3.36.0] 杂志设置（杂志名 / 正文语言 / 默认稿件类型）' },
  { key: 'magazine_content', scope: 'chat', note: '[v3.36.0] 杂志内容（稿件 + 译文 + 自建受访者；超上限如实计数后裁剪）' },
  { key: 'magazine_ledger', scope: 'chat', note: '[v3.36.0] 杂志台账（分享过哪些 / 导出过哪些，与稿件数分开报）' },
  { key: 'soundkit_settings', scope: 'chat', note: '[v3.37.0] 音效盒设置（四个去处各绑了什么 + 试听总音量）' },
  { key: 'soundkit_recipes', scope: 'chat', note: '[v3.37.0] 音效盒配方（自定义合成配方；音效本身就是数据，超上限如实计数后裁剪）' },
  { key: 'soundkit_ledger', scope: 'chat', note: '[v3.37.0] 音效盒台账（试听过哪些槽 / 导出过哪些配方，与配方数分开报）' },
  { key: 'recall_settings', scope: 'chat', note: '[v3.38.0] 召回治理台四路配置（configured / enabled / modelChanged / degraded / lastError 五个原始位 + BM25 原值）' },
  { key: 'recall_policy', scope: 'chat', note: '[v3.38.0] 召回治理台策略（当前房间 / 注入开关 / 最低分 / 取前几条 / 高水位线）' },
  { key: 'recall_ledger', scope: 'chat', note: '[v3.38.0] 召回治理台台账（四路候选快照 + 每次召回的回执；真的没有与四路全坏分开报）' },
  { key: 'sourcebook_capsules', scope: 'chat', note: '[v3.39.0] 时光胶囊书架（封存的信 + 封存时间三态；取不出来的不当今天封的）' },
  { key: 'sourcebook_policy', scope: 'chat', note: '[v3.39.0] 时光胶囊策略（台账保留数）' },
  { key: 'sourcebook_ledger', scope: 'chat', note: '[v3.39.0] 时光胶囊台账（回信回执 + 三段落兜底标记；超上限截最近）' },
  { key: 'kettle_notes', scope: 'chat', note: '[v3.40.0] 对话水壶记录（已封的探店记录 + 轮次三态 + 单字语气词登记）' },
  { key: 'kettle_policy', scope: 'chat', note: '[v3.40.0] 对话水壶策略（台账保留数）' },
  { key: 'kettle_ledger', scope: 'chat', note: '[v3.40.0] 对话水壶台账（每次收拾回信的回执：选项四态 / 场景三态 / 破折号体检）' },
  { key: 'needsim_needs', scope: 'chat', note: '[v3.41.0] 需求沙盘六项需求（逐项可按读性：读得出来 / 读不出来）' },
  { key: 'needsim_pool', scope: 'chat', note: '[v3.41.0] 需求沙盘台词池与小事件池 + 游标（四态：齐 / 缺 / 没有 / 写了认不出来）' },
  { key: 'needsim_journal', scope: 'chat', note: '[v3.41.0] 需求沙盘记忆流 + 今日愿望（同键两件事，四态分开判）' },
  { key: 'needsim_ledger', scope: 'chat', note: '[v3.41.0] 需求沙盘台账（每次点行动 / 点事件 / 重定愿望的回执：动了几项 / 跳了几项 / 顶掉几条 / 绕回第几轮）' },
  { key: 'musicdesk_lib', scope: 'chat', note: '[v3.42.0] 曲库案头曲库（归一后的曲目表 + 来源表 + 队列游标 + 播放模式）' },
  { key: 'musicdesk_lyrics', scope: 'chat', note: '[v3.42.0] 曲库案头歌词原文（坏行按没时间标签 / 标签后没字两类报）' },
  { key: 'musicdesk_ledger', scope: 'chat', note: '[v3.42.0] 曲库案头台账（每次收拾回信 / 换模式 / 跳曲 / 定位的回执：给进来几条 / 合并几条 / 截几条 / 认不出的那串字）' },
  { key: 'musicdesk_policy', scope: 'chat', note: '[v3.42.0] 曲库案头策略（队列上限与台账保留数）' },
  { key: 'pvdesk_brief', scope: 'chat', note: '[v3.43.0] PV 案头题面（分镜脚本原文 + 标题 / 时长 / 风格 / 机型 / 情绪）' },
  { key: 'pvdesk_shelf', scope: 'chat', note: '[v3.43.0] PV 案头作品台账（每次「配好一份要求文本」的存档：标题 / 镜数 / 字数 / 形态）' },
  { key: 'pvdesk_lyrics', scope: 'chat', note: '[v3.43.0] PV 案头歌词原文（坏行按没时间标签 / 标签后没字 / 元标签行三类报）' },
  { key: 'pvdesk_policy', scope: 'chat', note: '[v3.43.0] PV 案头策略（字幕主行最大字数 / 语速口径语言 / 宽素材上限开关）' },
  { key: 'doujin_shop', scope: 'chat', note: '[v3.44.0] 同人商店店头（店名 + 社团表 + 商品原文逐行 + 即卖会档期与场地）' },
  { key: 'doujin_market', scope: 'chat', note: '[v3.44.0] 同人商店二手市场（在售出品台账：品名 / 卖家类型 / 成色 / 价 / 售罄比例 + 收藏）' },
  { key: 'doujin_cart', scope: 'chat', note: '[v3.44.0] 同人商店收银台（待结行 + 已结历史；车里有读不出价的行时合计标「不可信」）' },
  { key: 'doujin_ledger', scope: 'chat', note: '[v3.44.0] 同人商店动作台账（每一次收下 / 改价 / 结账的回执：收了几件 / 拒了几件 / 为什么）' },
  { key: 'archive_pack', scope: 'chat', note: '[v3.45.0] 存档台已收下的包（贴回的包原文 + 收下时刻；只存自己的键，不导入不写入）' },
  { key: 'archive_face', scope: 'chat', note: '[v3.45.0] 存档台对账面（包型 / 版本两套语义 / 覆盖性与清空表 / 逐表条数）' },
  { key: 'archive_draft', scope: 'chat', note: '[v3.45.0] 存档台要求文本草稿（目标 + 追加要求）' },
  { key: 'archive_ledger', scope: 'chat', note: '[v3.45.0] 存档台动作台账（每一次收包 / 放下 / 改草稿 / 出文本的回执）' },
  { key: 'cotdesk_items', scope: 'chat', note: '[v3.46.0] 思维链案头条目册（贴回的条目原文 + 收下时刻；空册与没册不同形）' },
  { key: 'cotdesk_config', scope: 'chat', note: '[v3.46.0] 思维链案头配置（模式 / 接口 / 原生强度 / 末尾预填四格；四态面分开）' },
  { key: 'cotdesk_draft', scope: 'chat', note: '[v3.46.0] 思维链案头要求文本草稿（目标 + 追加要求）' },
  { key: 'cotdesk_ledger', scope: 'chat', note: '[v3.46.0] 思维链案头动作台账（每一次收册 / 放下 / 改草稿 / 出文本的回执）' },
  { key: 'diagdesk_archive', scope: 'chat', note: '[v3.47.0] 诊断案头存档原文（贴回的存档 + 收下时刻；读不出来与就是空不同形）' },
  { key: 'diagdesk_draft', scope: 'chat', note: '[v3.47.0] 诊断案头摘要草稿（目标 + 追加要求）' },
  { key: 'diagdesk_ledger', scope: 'chat', note: '[v3.47.0] 诊断案头动作台账（每一次收档 / 放下 / 存草稿 / 出文本的回执）' },
  { key: 'uterus_subject', scope: 'chat', note: '[v3.48.0] 子宫画板收下的角色状态原文（+ 收下时刻；读不出来与就是空不同形）' },
  { key: 'uterus_ledger', scope: 'chat', note: '[v3.48.0] 子宫画板动作台账（每一次收下 / 放下 / 推帧 / 出文本 / 清台账的回执）' },
  { key: 'bodycord_state', scope: 'chat', note: '[v4.153.0] 外部档案桥只读的外部扩展状态键（ Bodycord 落在 chat_metadata 的档案；本仓不写、不清理、不重算，对方自己的账自己管）' },
  { key: 'memtable_templates', scope: 'chat', note: '[v3.49.0] 结构化记忆案头模板库（贴回的模板 JSON 归一后整库；超上限只报不截）' },
  { key: 'memtable_data', scope: 'chat', note: '[v3.49.0] 结构化记忆案头数据库（按模板落数据；行表走 __rows；按确认才落）' },
  { key: 'memtable_xml', scope: 'chat', note: '[v3.49.0] 结构化记忆案头更新包原文（贴回的 XML + 收下时刻）' },
  { key: 'memtable_ledger', scope: 'chat', note: '[v3.49.0] 结构化记忆案头动作台账（收模板 / 解析 / 落库 / 清各面的回执）' },
  { key: 'sg_posts', scope: 'chat', note: '[v3.50.0] 熟人可见性案头帖子库（受众名单 / seenBy 知情账 / 赞与评论）' },
  { key: 'sg_contacts', scope: 'chat', note: '[v3.50.0] 熟人可见性案头人脉册（linked 反向镜像展开后整册）' },
  { key: 'sg_settings', scope: 'chat', note: '[v3.50.0] 熟人可见性案头设置（互动可见档 / 阅看模式 / 名字口径）' },
  { key: 'sg_ledger', scope: 'chat', note: '[v3.50.0] 熟人可见性案头动作台账' },
  { key: 'fh_layout', scope: 'chat', note: '[v3.50.0] 自由桌面布局案头布局本体（页与条目与 dock）' },
  { key: 'fh_ledger', scope: 'chat', note: '[v3.50.0] 自由桌面布局案头动作台账' },
  { key: 'fh_lock_privacy', scope: 'chat', note: '[R28-EO4] 锁屏隐私开关（hide / show；关时只报条数不登内容）' },
  { key: 'sd_stickers', scope: 'chat', note: '[v3.50.0] 表情包册案头册（名称与 URL 与分类）' },
  { key: 'sd_categories', scope: 'chat', note: '[v3.50.0] 表情包册案头分类册' },
  { key: 'sd_ledger', scope: 'chat', note: '[v3.50.0] 表情包册案头动作台账' },
  { key: 'ls_entries', scope: 'chat', note: '[v3.50.0] 词法评分案头词条库（标题 / 正文 / 标签 / 置顶 / 权重）' },
  { key: 'ls_ledger', scope: 'chat', note: '[v3.50.0] 词法评分案头动作台账' },
  { key: 'ls_progress', scope: 'chat', note: '[v4.xx · R28-BO13] 词法评分案头进度（命中痕迹 / 查询趋势 / 目标 / 裁掉计数）' },
  { key: 'pm_cycles', scope: 'chat', note: '[v3.51.0] 周期数学案头周期记录（start/end/症状）' },
  { key: 'pm_settings', scope: 'chat', note: '[v3.51.0] 周期数学案头设置（均值缓存 / 预警幂等键）' },
  { key: 'ad_items', scope: 'chat', note: '[v3.51.0] 纪念日数学案头条目册（date/提醒四开关/星标）' },
  { key: 'ad_alerts', scope: 'chat', note: '[v3.51.0] 纪念日数学案头预警幂等键（当日已警）' },
  { key: 'ct_deck', scope: 'chat', note: '[v3.51.0] 牌桌案头当前牌组与已选顺序' },
  { key: 'ct_ledger', scope: 'chat', note: '[v3.51.0] 牌桌案头动作台账' },
  { key: 'ct_settings', scope: 'chat', note: '[v3.51.0] 牌桌案头设置（牌组类型选择）' },
  { key: 'sm_memories', scope: 'chat', note: '[v3.52.0] 总结案头记忆册（标题/正文/时刻）' },
  { key: 'sm_cursors', scope: 'chat', note: '[v3.52.0] 总结案头双通道游标（普通与真向量）' },
  { key: 'sd2_audit', scope: 'chat', note: '[v3.53.0] SullyOS 治理案头最近审计读数（level/hits）' },
  { key: 'sd2_ledger', scope: 'chat', note: '[v3.53.0] SullyOS 治理案头动作台账' },
  { key: 'tv_book', scope: 'chat', note: '[v3.54.0] 旅行记账案头账本（people/families/expenses）' },
  { key: 'tv_ledger', scope: 'chat', note: '[v3.54.0] 旅行记账案头动作台账' },
  { key: 'tv_party', scope: 'chat', note: '[v4.03.0] 旅行记账案头协作行程板(成员邀请三态/地点顺序/分工/准备清单/共同费用预计与实际两态;上限 成员20 地点40 分工60 清单60 费用80)' },
  { key: 'te_pins', scope: 'chat', note: '[v3.65.0] 任务入口收藏（按用户摆放顺序的卡片 id 列表；上限 12）' },
  { key: 'wf_runs', scope: 'chat', note: '[v3.89.0] 声明式工作流运行台账（本机记「这条流程跑过哪些运行键」：流程 id / 运行键 / 状态 / 时刻 / 归属段；上限 40）' },
  { key: 'wf_templates', scope: 'chat', note: '[v4.04.0 . R3-X7] 个人流程模板设计台账(用户排的流程:模板 id / 名字 / 步骤序 / 条件 / 参数;与 wf_runs 执行账分开,上限 24)' },
  { key: 'cw_published', scope: 'chat', note: '[v3.90.0] 创作工作台发布台账（幂等键 <source>:<materialId>:<targetApp> → 已发布；同键只记一次，上限 150）' },
  { key: 'cw_drafts', scope: 'chat', note: '[v4.01.0] 创作工作台草稿本（多目标草稿行：幂等键/source/materialId/target/note/tags/state/version；同键后到覆盖，上限 24，最早先出）' },
  { key: 'cw_topics', scope: 'chat', note: '[v4.02.0] 创作工作台话题本（跨社媒同事件条目：rootEventId/kind 发布或转载或评论或辟谣/platform/id/text/confirmed；公开条目须用户确认；上限 120，最早先出）' },
  { key: 'backup_ledger', scope: 'chat', note: '[v3.91.0] 本地备份台账（每次导出的范围与键数 / 导入计划计数 / 撤销结果；上限 60）' },
  { key: 'edit_buffer_*', scope: 'chat', note: '[v4.17.0] 未点保存的编辑缓冲(文本/光标/目标/版本/已发布标记;按 appId 拼接，恢复前过三态判定)' },
  { key: 'view_state_*', scope: 'chat', note: '[v4.15.0] 全局搜索的页面状态快照(页签/查询词/定位锚点/滚动位;含 appId 与 chatId 两格身份,恢复前逐次比对)' },
  { key: 'te_ledger', scope: 'chat', note: '[v3.65.0] 任务入口动作台账（打开/拒开/收藏/取消；上限 80）' },
  { key: 'ir_relay_v1', scope: 'chat', note: '[v4.56.0 · R7-O1] 意图接力台（阶段六态/步骤证据回写/安全回滚/多事务并行隔离/跨App轻量引用派发）' },
  { key: 'ar_receipts_v1', scope: 'chat', note: '[v4.56.0 · R7-O2] 行动回执与补救（已保存/等待回应/被拒绝/失败可重试/已撤销五态；幂等去重与补救建议）' },
  { key: 'up_paradigm_state_v1', scope: 'chat', note: '[v4.56.0 · R8-O1] 手机使用范式（创作/生活/研究/沉浸/极简等预设与自定义；排序与通知过滤）' },
  { key: 'ra_anchor_state_v1', scope: 'chat', note: '[v4.56.0 · R8-O3] 原位续办（段落/议题/提案/场景节点位置引用与失效安全降级）' },
  { key: 'rc_cadence_state_v1', scope: 'chat', note: '[v4.56.0 · R8-O4] 人物回应节奏（忙碌/延迟/夜间静音/旅途状态与漏接接续上下文）' },
  { key: 'tp_theme_state_v1', scope: 'chat', note: '[v4.56.0 · R8-X1] 主题包资产（声明式白名单配色、密度、动效与一键回滚）' },
  { key: 'rt_rules_state_v1', scope: 'chat', note: '[v4.56.0 · R8-X2] 规则剧场（声明式触发器、条件与白名单动作编排）' },
  { key: 'as_action_stack_v1', scope: 'chat', note: '[v4.56.0 · R8-O2] 可逆行动栈（动作撤销、副作用补偿与跨App轻量引用追溯）' },
  { key: 'ae_auth_expire_v1', scope: 'chat', note: '[v4.56.0 · R8-O7] 授权继承与到期（角色查看授权、派生继承与生命周期自动过期）' },
  { key: 'rh_recovery_hub_v1', scope: 'chat', note: '[v4.56.0 · R8-O8] 本地恢复中心（快照创建、差异预览与一键受控恢复）' },
  { key: 'share_drafts_v1', scope: 'chat', note: '[v4.99.8 · R11-X4] 分享草案台账（受众名单 / 已读账 / 撤回事实；撤回保留撤回前已读痕迹）' },
  { key: 'ue_urban_economy_v1', scope: 'chat', note: '[v4.56.0 · R8-X3] 有因果的城市经济（地点交换网络、信任与名额流转）' },
  { key: 'cd_dwelling_state_v1', scope: 'chat', note: '[v4.56.0 · R8-X4] 可变化的角色居所（房间摆设、回忆共鸣与关系演变空间）' },
  { key: 'la_living_assets_v1', scope: 'chat', note: '[v4.56.0 · R8-X6] 可交易的生活资产（作品/信物/名额流转谱系与持有历史）' },
  { key: 'et_economy_tx_v1', scope: 'chat', note: '[v4.99.3 · R11-X2] 交易真源（钱包发起→提交→撤销三态事务行与补偿痕迹）' },
  { key: 'lc_life_clock_v1', scope: 'chat', note: '[v4.99.4 · R11-X3] 生活流低频时钟（推进步数 / 累计分钟 / 上次推进时刻 / 最近 N 步的「为什么发生」）' },
  { key: 'ded_diff_editor_v1', scope: 'chat', note: '[v4.56.0 · R8-O5] 差异优先的编辑台（段级差异对比、人工锁定段保护与局部采纳）' },
  { key: 'uwp_work_packages_v1', scope: 'chat', note: '[v4.56.0 · R8-O6] 用户工作包（手机流程模板、可跳过步骤与并行执行）' },
  { key: 'jms_media_studio_v1', scope: 'chat', note: '[v4.56.0 · R8-X5] 角色共同媒体台（节目作品共创、角色审稿提案与发布谱系）' },
  { key: 'lpr_program_replay_v1', scope: 'chat', note: '[v4.56.0 · R8-X7] 可复演的生活节目录（复杂经历重播带、多角色分支回看与正史隔离）' },
  { key: 'trb_touch_readability_v1', scope: 'chat', note: '[v4.56.0 · R8-O9] 触摸与可读性基线（小屏适配、减弱动画与高可读排版）' },
  { key: 'cbe_creator_bundle_v1', scope: 'chat', note: '[v4.56.0 · R8-X8] 手机内生创作者生态（主题/规则/工作包组合分发与安装）' },
  { key: 'cbw_co_built_world_v1', scope: 'chat', note: '[v4.56.0 · R8-X9] 双人共建的手机世界（角色形态建议、共同历史演化与审批）' },
  { key: 'qss_qianshi_schedule_v1', scope: 'chat', note: '[v4.57.0 · R-EX2] 剧情待办与约定日程（约定状态流转、逾期检测与角色分组）' },
  { key: 'ibp_inventory_backpack_v1', scope: 'chat', note: '[v4.57.0 · R-EX3] 道具背包与权属流转（道具状态机held/lost/consumed与转赠溯源）' },
  { key: 'cds_character_dossier_v1', scope: 'chat', note: '[v4.57.0 · R-EX4] 角色等权多档案备忘录（双段关系态度、经历摘要与反极化性格偏移）' },
  { key: 'vch_volume_chronicle_v1', scope: 'chat', note: '[v4.57.0 · R-EX5] 历史卷宗回放与长剧本浏览（分卷编年史、高光里程碑与人物检索）' },
  /* [v4.48.0 · 第六期 R6-O1] 事务台的**事务本体**（阶段/参与者/待决/动作引用/引用桶）。
   *   必须随会话隔离：不隔离会把上一段剧情的筹备进度贴到新会话的同一件事上
   *   （前缀 /^aff/ 在 config/storage.js 登记，本节按 K1 逐键列名、不靠兜底）。
   *   刻意只存**引用**（open-ref 的 kind/id）与交互状态，不存源 App 正文 —— 不复制事实所有者。 */
  { key: 'affairs_v1', scope: 'chat', note: '[v4.48.0 · R6-O1] 进行中事务（阶段六态/参与者/待决选择两态/动作结果含源引用/引用桶；上限 40 条，最老 closed 先回收，活跃永不回收）' },
  /* [v4.114.0 · R13-X7] 「这个月」清单（待办本体）。与 affairs_v1 同族同隔离：清单装的是这段对话里欠着的事，
   *   落全局会把上一个角色的房租贴到新会话的同一张单上。consequence 刻意没有金额格 —— 没有金额格，就没有任何
   *   路径能把「过期」悄悄变成「已扣款」。 */
  { key: 'affairs_shared_chores_v1', scope: 'chat', note: 'R14-X4 共同事项执行回执与费用草案' },
  { key: 'affairs_live_v1', scope: 'chat', note: 'R14-X8 事件实况查看记录' },
  { key: 'wf_condition_reminders_v1', scope: 'chat', note: 'R14-X3 条件提醒与来源回执' },
  { key: 'affairs_errands_v1', scope: 'chat', note: '[v4.114.0 · R13-X7] 这个月清单（四态闭集/十一因由/四类后果无金额格/五项限额/当日到期不算过期/终结态不被时间改写）' },
  { key: 'comm_threads_v1', scope: 'chat', note: '[v4.49.0 · R6-O2] 一段交流（接触点四类含漏接/注意面三态含未读未回/漏接续谈读数；上限 40 段 80 点，gapHours 超窗一律开新段不硬续）' },
  { key: 'group_deliberation_v1', scope: 'chat', note: '[v4.50.0 · R6-O3] 群聊议事议题与立场状态机（四态立场/私有知情边界/未回应问题/分话题拆合）' },
  { key: 'gathering_plan_v1', scope: 'chat', note: '[v4.124.0 · R14-X2] 多人邀约台账（邀请名单/候选时段/逐人答复四态/改期轮次/散场回执；取消不删聊天、确认不双建）' },
  { key: 'creation_projects_v1', scope: 'chat', note: '[v4.50.0 · R6-O5] 长篇创作作品编排（作品级章节/素材依赖/跨章节局部改稿/脱机韧性）' },
  { key: 'reading_studio_v1', scope: 'chat', note: '[v4.51.0 · R6-O6] 主动研读工作室状态机（核心问题/观点对照/疑问批注/论证草稿/改版保护作者正文）' },
  { key: 'schedule_ledger', scope: 'chat', note: '[v3.67.0] 日程提醒协议账本（四源归一后的幂等键/撤回/改期/回档留痕；上限 240）' },
  { key: 'finance_ledger', scope: 'chat', note: '[v3.68.0] 财务结算提交追踪账本（旅行分摊结算草稿的幂等提交/撤回留痕；上限 120）' },
  { key: 'ac_ledger', scope: 'chat', note: '[v3.85.0] 统一行动中心账本（五源归一后的幂等键/撤回/改期/回档/已处理留痕；上限 240）' },
  { key: 'knowledge_ledger', scope: 'chat', note: '[v3.69.0] 社媒知情边界账本（幂等键/撤回/帖子被删标记陈旧；上限 200）' },
  { key: 'creation_ledger', scope: 'chat', note: '[v3.70.0] 创作素材到发布草稿账本（幂等键/素材被删标记陈旧；上限 150）' },
  { key: 'image_receipt_ledger', scope: 'chat', note: '[v3.71.0] 多角色生图回执账本（幂等键 sessionKey:characterId:sceneTag/角色被删标记陈旧；上限 200）' },
  { key: 'block_settings', scope: 'chat', note: '[v3.27.0] 拉黑设置（注入开关 / 风控间隔 / 自动回绝开关）' },
  { key: 'block_state', scope: 'chat', note: '[v3.27.0] 拉黑两本账（我拉黑谁 / 谁拉黑我 + 双向申请与历史）' },
  { key: 'iot_state', scope: 'chat', note: '[v4.186.0] 智能家居中枢设备读数（场景 + 灯/空调/窗帘）' },
  { key: 'share_nearby_v1', scope: 'chat', note: '[v4.187.0] 近场快传：在范围设备 + 已发生流水（随会话隔离）' },
  { key: 'call_scene_state_v1', scope: 'chat', note: '[v4.188.0] 情境通话声场：场景 + 信号档 + 通话流水（随会话隔离）' },
  { key: 'social_feed_v1', scope: 'chat', note: '[v4.188.0] 自主朋友圈：帖子 + 赞评（随会话隔离）' },
  { key: 'daily_fabric_v1', scope: 'chat', note: '[v4.188.0] 生活织机：跨 App 事件流水（随会话隔离）' },
  { key: 'ime_profile_v1', scope: 'chat', note: '[v4.188.0] 输入法口癖表（角色专属，随会话隔离）' },
  { key: 'ime_draft_v1', scope: 'chat', note: '[v4.188.0] 输入法草稿（单键，不散拼 ime_draft_*）' },
  { key: 'ime_setup_v1', scope: 'chat', note: '[R28-BO15] 输入法设置（候选条数 / 排序口径 / 对照表开关）' },
  { key: 'ime_usage_v1', scope: 'chat', note: '[R28-BO15] 输入法命中统计（每条口癖被联想出来的次数）' },
  { key: 'games_poker_eval_v1', scope: 'chat', note: '[v4.189.0] 牌型评估：最近一次试算的选牌快照（随会话隔离）' },
    { key: 'games_ww_rules_v1', scope: 'chat', note: '[v4.189.0] 狼人杀规则：试算桌的身份/死活快照（随会话隔离）' },
    { key: 'games_uc_rules_v1', scope: 'chat', note: '[v4.190.0] 谁是卧底规则：试算桌的身份/词对/发言快照（随会话隔离）' },
    { key: 'bili_format_v1', scope: 'chat', note: '[v4.190.0] B站换算：最近一次试算的输入与输出（随会话隔离）' },
    { key: 'music_core_v1', scope: 'chat', note: '[v4.190.0] 歌词/播放模式：LRC 文本、当前模式与进度（随会话隔离）' },
    { key: 'weibo_text_v1', scope: 'chat', note: '[v4.191.0] 微博文本解析：最近一次试算的输入与输出（随会话隔离）' },
    { key: 'honey_text_v1', scope: 'chat', note: '[v4.191.0] 蜜语文本清洗：最近一次试算的输入与输出（随会话隔离）' },
    { key: 'phone_text_v1', scope: 'chat', note: '[v4.192.0] 通话/短信文本归一：最近一次试算的输入与输出（随会话隔离）' },
    { key: 'games_protocol_v1', scope: 'chat', note: '[v4.192.0] 游戏 AI 协议解析：最近一次试算的回包与解析结果（随会话隔离）' },
    { key: 'diagnose_reason_v1', scope: 'chat', note: '[v4.192.0] 诊断归因文案：最近一次试算的取值与文案（随会话隔离）' },
  { key: 'weather_settings', scope: 'chat', note: '[v3.27.0] 天气设置（注入开关 / 新鲜度小时数 / 注入条数）' },
  { key: 'weather_state', scope: 'chat', note: '[v3.27.0] 天气观测（角色与用户两槽；温度以整数存，过期标「未必是当下的」）' },
  { key: 'line_settings', scope: 'chat', note: '[v4.159.0] LINE 设置（注入开关 / 已读回执开关 / 官方号是否算未读）' },
  { key: 'line_state', scope: 'chat', note: '[v4.159.0] LINE 会话账（三种房间 / 每房间环形上限 / 读游标 readUpTo / 撤回留痕；超限拒建并给人话原因）' },
    { key: 'widget_settings', scope: 'chat', note: '[v3.28.0] 自定义组件设置（注入开关 / 注入条数 / 新建默认尺寸）' },
    { key: 'widget_templates', scope: 'chat', note: '[v3.28.0] 组件库（名称 / 尺寸 / html / css / notes / 变量声明与文本默认值；不执行代码）' },
    { key: 'widget_instances', scope: 'chat', note: '[v3.28.0] 桌面实例（哪个组件摆在哪 + 每个实例的变量赋值）' },
    { key: 'widget_draft', scope: 'chat', note: '[v3.28.0] 未保存草稿（换会话即丢；源用 sessionStorage，本仓走 PhoneStorage）' },
  { key: 'ledger_settings', scope: 'chat', note: '世界账本设置' },
  { key: 'jiwen_state', scope: 'chat', note: '积温引擎五轴状态' },
  { key: 'memory_awakening', scope: 'chat', note: '记忆觉醒状态' },
  { key: 'memory_core_v1', scope: 'chat', note: '记忆核心' },
  { key: 'memory_onboarded_v1', scope: 'chat', note: '记忆引导完成标记' },
  { key: 'phone_call_contacts', scope: 'chat', note: '通话联系人' },
  { key: 'phone_call_history', scope: 'chat', note: '通话记录' },
  { key: 'phone_call_attribution', scope: 'chat', note: '通话同名人工认领账（R3-O1）' },
  { key: 'phone_call_escalation', scope: 'chat', note: '[v4.88.0] 静默升级拨号账（上次联系 / 当日自动拨 / 催促档）' },
  { key: 'phone_call_sms_conversations', scope: 'chat', note: '短信会话' },
  { key: 'phone_call_sms_processed_batches', scope: 'chat', note: '短信批处理游标' },
  { key: 'tw_letters', scope: 'chat', note: '织光机收藏册' },
  { key: 'tw_last_auto', scope: 'chat', note: '织光机织信游标' },
  { key: 'sys_shell_scale', scope: 'chat', note: '显示缩放（表驱动 config/system-controls.js）' },
  /* [v3.79.0 · 计划 R-O6 第二层] 动效档位。由设置页写入、config/motion.js 与 index.js 的
   *   动效运行时读取（写入口唯一）。**逐键显式登记而不是靠 /^sys_/ 兜底**：本仓
   *   v2.69.0 的裁定是「兜底能防串味，但归属不可知」，故 /^sys_/ 之外仍逐键列名。 */
  { key: 'sys_motion_level', scope: 'chat', note: '动效档位（auto / full / reduced / still，随会话隔离）' },
  { key: 'wangxiang_managed_tasks', scope: 'chat', note: '万象任务' },
  { key: 'wangxiang_generated_tasks', scope: 'chat', note: '万象生成任务' },
  { key: 'wangxiang_task_progress_history', scope: 'chat', note: '任务进度' },
  { key: 'wangxiang_marketplace_orders', scope: 'chat', note: '市场订单' },
  { key: 'wangxiang_marketplace_products', scope: 'chat', note: '市场商品' },
  { key: 'wangxiang_market_categories', scope: 'chat', note: '市场分类' },
  { key: 'wangxiang_inventory_items', scope: 'chat', note: '库存' },
  { key: 'wangxiang_delivery_addresses', scope: 'chat', note: '收货地址' },
  { key: 'wangxiang_credit_balance', scope: 'chat', note: '信用余额' },
  { key: 'wangxiang_points_daily_v1', scope: 'chat', note: '积分日表' },
  { key: 'wangxiang_points_ledger_v1', scope: 'chat', note: '积分流水' },
  { key: 'wangxiang_points_stats_v1', scope: 'chat', note: '积分统计' },
  { key: 'games_poker_user_chips', scope: 'chat', note: '扑克：筹码' },
  { key: 'games_poker_player_count', scope: 'chat', note: '扑克：人数' },
  { key: 'games_poker_chips_mode', scope: 'chat', note: '扑克：筹码模式' },
  { key: 'games_poker_selected_contact_ids', scope: 'chat', note: '扑克：参战联系人' },
  { key: 'games_2048_state', scope: 'chat', note: '2048（精确键）' },
  { key: 'games_sudoku_state', scope: 'chat', note: '数独' },
  { key: 'games_board_state', scope: 'chat', note: '五子棋/象棋/斗兽棋' },
  { key: 'games_undercover_state', scope: 'chat', note: '谁是卧底' },
  { key: 'chat_games_catbox_state', scope: 'chat', note: '猫箱（现役键）' },
  { key: 'chat_games_werewolf_state', scope: 'chat', note: '狼人杀（现役键）' },
  { key: 'chat_games_seaturtle_state', scope: 'chat', note: '海龟汤（v3.32.0）' },
  { key: 'chat_games_guesswhat_state', scope: 'chat', note: '你说我猜（v3.32.0）' },
  { key: 'chat_games_scriptkill_state', scope: 'chat', note: '剧本杀（v3.33.0）' },
  { key: 'chat_games_ludo_state', scope: 'chat', note: '心动飞行棋（v3.33.0）' },
  { key: 'chat_mofo_runtime_states', scope: 'chat', note: '神灯运行时状态' },
  { key: 'ruby_gacha_state', scope: 'chat', note: '幸运转盘（cheat/dirtytalk/memory 只读共享）' },
  { key: 'ruby_health_cycle', scope: 'chat', note: '生理周期' },
  { key: 'ruby_health_handoff', scope: 'chat', note: '生理状态交接账本（v2.70.0）' },
  { key: 'rubyTableUpdateReviewAnchor', scope: 'chat', note: '表格更新锚点（落后正文几楼的三态读数，v2.72.0）' },
  { key: 'ruby_playbook_state', scope: 'chat', note: '玩法剧本' },
  { key: 'ruby_tarot_history', scope: 'chat', note: '塔罗抽牌' },
  { key: 'ruby_unlocked_achievements', scope: 'chat', note: '成就解锁表' },
  { key: 'ruby_xhs_notes', scope: 'chat', note: '小红书笔记' },
  { key: 'ruby_tieba_posts', scope: 'chat', note: '贴吧帖子' },
  { key: 'ruby_reading_shelf', scope: 'chat', note: '阅读书架' },
  { key: 'ruby_reading_books', scope: 'chat', note: '阅读书架（历史键名，读侧回落）' },
  { key: 'ruby_reading_progress_*', scope: 'chat', note: '[v2.69.0] 阅读进度（前缀型，按 bookId 拼接；v4.25.0 补版本出处标注以对齐前缀型准入纪律）' },
  { key: 'ruby_reading_excerpts', scope: 'chat', note: 'v3.99.2 · R3-X8 阅读摘录（带书/章/段引用）' },
  { key: 'ruby_reading_annual_readthrough', scope: 'chat', note: 'v4.25.0 · R4-X3 故事年鉴的本机阅读进度（读到第几章）' },
  { key: 'ruby_phone_lyrics_settings', scope: 'chat', note: '歌词/氛围设置' },
  { key: 'cheat_state_v1', scope: 'chat', note: '金手指装配清单' },
  { key: 'dt_state_v1', scope: 'chat', note: '撩语装配清单' },
  /* [v4.120.0 · R14-O5] 「就地办」提交台账：某条消息上的某一档动作办过没有。
   *   机制侧命中 CHAT_DATA_PATTERNS 的 `/^ia_/`（config/storage.js）→ 会话隔离。
   *   **必须 chat**：它引用的是这段对话里的消息 id 与日历条目 id，
   *   落全局会让另一个角色看到别人的办事记录，而那些 id 在那边根本不存在
   *   —— 那种错不报错，只让「撤销」指到一条不相干的日程上。 */
  { key: 'ia_ledger_v1', scope: 'chat', note: '[v4.120.0] 就地办提交台账（幂等与撤销的唯一真源）' },
  { key: 'asset_settings_v1', scope: 'chat', note: '资产 App 设置' },
  /* [v3.95.0 · R3-O6] 资产引擎的引导配置键（onboarded / enabledCategories）。
   *   机制侧命中 CHAT_DATA_PATTERNS 的 `/^__la_asset_/`（config/storage.js）→ 会话隔离。
   *   此前只在 asset-store.js 内部经 `const KEY_CONFIG` 使用（不落在 keys-audit 的
   *   `*_KEY` 常量层抽取面），故从未被 K1 问到归属；R3-O6 的免实例装配
   *   （apps/app-injection.js 的 assetOnboarded）新增了跨文件读点，本键进入登记面。 */
  { key: '__la_asset_config_v1', scope: 'chat', note: '资产引擎引导配置（启用状态）' },
  { key: 'place_settings_v1', scope: 'chat', note: '地点图景设置' },
  /* [v4.97.0 · R11-O3 第三批] 三件 zero 内核接线的落盘键。全部会话隔离：
   *   街区机会/创作委托/研读案卷统计的都是「这个会话里的剧情与创作」，落全局会串味。 */
  { key: 'place_district_v1', scope: 'chat', note: '[v4.97.0 · R11-O3] 街区机会台账（placeId → createPlace 产出的地点对象；时间窗/可参与事件/到访与熟悉度）' },
  { key: 'cw_commission_v1', scope: 'chat', note: '[v4.97.0 · R11-O3] 创作委托台账（五阶段生命周期：brief→concept→change_scope→revision→acceptance；加需求显式协商，取消保留草稿）' },
  { key: 'profile_settings_v1', scope: 'chat', note: '档案设置' },
  { key: 'plotline_settings_v1', scope: 'chat', note: '剧情线设置' },
  { key: 'wallet_settings_v1', scope: 'chat', note: '钱袋设置' },
  { key: 'chars_settings_v1', scope: 'chat', note: '群像设置' },
  { key: 'bili_entries_v1', scope: 'chat', note: 'B站条目' },
  { key: 'theater_stories_v1', scope: 'chat', note: '小剧场' },
  /* [v3.15.0 · 计划 #52 + #53] 洞察 App。两键都刻意命中 `/^usage_/`（会话隔离）：
   *   统计的是「这个角色/这个会话里你怎么用手机」，落全局会让 B 角色读到 A 角色的记录。
   *   采集只写 stats，设置只写 settings —— 两类数据分开，避免「改设置顺手把读数一起写回去」。 */
  { key: 'usage_stats_v1', scope: 'chat', note: '使用统计（次数/时长/时段，不含任何内容）' },
  { key: 'usage_settings_v1', scope: 'chat', note: '洞察设置（注入开关 / 疏远阈值）' },
  /* [v4.95.0 · R11-O3] 使用范式（主屏排序 + 通知阈值）。
   * 为什么同样是会话隔离而**不是**全局：范式回答的是「这个手机在这个故事里怎么用」
   *   —— 创作向的会话想看创作档、日常向的想看生活档。落全局会让 A 角色的沉浸档
   *   跟着 B 角色一起走，与本 App 另两键同一取舍（上面的 /^usage_/ 已覆盖，此处是登记）。 */
  { key: 'usage_paradigm_v1', scope: 'chat', note: '使用范式（当前档 / 自定档 / 切换史）' },
  { key: 'worldpulse_state_v1', scope: 'chat', note: '世界脉搏状态' },
  { key: 'worldpulse_history_v1', scope: 'chat', note: '世界脉搏历史' },
  { key: 'worldpulse_settings_v1', scope: 'chat', note: '世界脉搏设置' },
  { key: 'games_catbox_state', scope: 'chat', legacy: true, note: '猫箱 LEGACY：读旧档→迁移→删（迁移后无写方，刻意保留读点）' },
  { key: 'games_werewolf_state', scope: 'chat', legacy: true, note: '狼人杀 LEGACY：同 catbox 的迁移形态' },

  // ══ 全局配置（extensionSettings）══
  { key: 'phone_api_config', scope: 'global', note: 'API 配置' },
  { key: 'siliconflow_api_key', scope: 'global', note: 'SiliconFlow 密钥' },
  { key: 'global_alapi_token', scope: 'global', note: 'ALAPI Token' },
  { key: 'image_generation_model', scope: 'global', note: '生图模型' },
  { key: 'phone_memory_permissions', scope: 'global', note: '记忆注入权限' },
  { key: 'phone_images', scope: 'global', note: '图片库' },
  { key: 'phone_image_paths', scope: 'global', note: '图片路径索引' },
  { key: 'phone_album_upload_index', scope: 'global', note: '相册上传索引' },
  { key: 'phone_album_thisday_read', scope: 'global', note: '相册往年今日已读标记（存已读到的剧情日期键）' },
  { key: 'phone_inline_reply_btn', scope: 'global', note: '行内回复按钮' },
  /* [v4.113.0 · R13-X3] 「就地办」动作条的总开关。
   *   刻意走**全局**而不是会话隔离：「这台手机要不要在消息下方长动作条」是用户对设备的偏好，
   *   不是某段剧情的状态（与 recycle_bin_enabled 同一取舍）。这也是 K2 的真正侧面：
   *   它不命中任何 CHAT_DATA_PATTERNS，故声明 global 与机制一致。 */
  { key: 'phone_inline_action_enabled', scope: 'global', note: '[v4.113.0 · R13-X3] 消息就地办动作条总开关' },
  { key: 'phone_nai_queue_user_id', scope: 'global', note: 'NAI 队列用户标识' },
  { key: 'phone_wechat_alapi_sticker_cache_v1', scope: 'global', note: '表情贴纸缓存' },
  { key: 'phone_global_chat_css', scope: 'global', note: '全局聊天 CSS' },
  { key: 'phone_chat_css_profiles', scope: 'global', note: 'CSS 配置档' },
  { key: 'phone_chat_css_active_profile', scope: 'global', note: '当前 CSS 档' },
  { key: 'phone_lobby_wechat_online_mode', scope: 'global', note: '大厅分支：在线（与 wechat_online_mode 同源双键）' },
  { key: 'phone_lobby_wechat_online_only_mode', scope: 'global', note: '大厅分支：仅在线' },
  { key: 'phone_lobby_wechat_online_only_real_time_enabled', scope: 'global', note: '大厅分支：实时回复' },
  { key: 'phone_lobby_wechat_online_proactive_enabled', scope: 'global', note: '大厅分支：主动消息' },
  { key: 'phone_lobby_wechat_online_proactive_interval_minutes', scope: 'global', note: '大厅分支：主动间隔' },
  { key: 'phone_lobby_wechat_online_proactive_last_trigger_at', scope: 'global', note: '大厅分支：上次触发' },
  { key: 'phone_lobby_wechat_online_proactive_pending_at', scope: 'global', note: '大厅分支：待触发' },
  { key: 'phone_lobby_wechat_online_proactive_quiet_enabled', scope: 'global', note: '大厅分支：免打扰' },
  { key: 'phone_lobby_wechat_online_proactive_quiet_start', scope: 'global', note: '大厅分支：免打扰开始' },
  { key: 'phone_lobby_wechat_online_proactive_quiet_end', scope: 'global', note: '大厅分支：免打扰结束' },
  { key: 'global_diary_bg_cover', scope: 'global', note: '日记封面背景' },
  { key: 'global_diary_bg_global', scope: 'global', note: '日记全局背景' },
  { key: 'global_diary_bg_toc', scope: 'global', note: '日记目录背景' },
  /* [v3.24.0 · L0-1] 封面画框：存的是 **key**（L0 素材清单里的），不是 URL。
   *   与封面背景图同族（全局）——封面是「本机这台手机」的外观，不随角色换。 */
  { key: 'global_diary_cover_frame', scope: 'global', note: '日记封面画框（L0 素材 key）' },
  { key: 'global_honey_bg_video', scope: 'global', note: '蜜语背景视频' },
  { key: 'global_weibo_beautify', scope: 'global', note: '微博美化开关' },
  { key: 'global_music_volume', scope: 'global', note: '音乐音量' },
  { key: 'global_music_floating_position', scope: 'global', note: '悬浮窗位置' },
  { key: 'global_wechat_chat_background', scope: 'global', note: '微信聊天背景' },
  { key: 'global_wechat_chatlist_background', scope: 'global', note: '微信列表背景' },
  { key: 'time_env_auto_inject_enabled', scope: 'global', note: '时间环境自动注入' },
  { key: 'games_poker_ai_prompt', scope: 'global', note: '扑克 AI 提示词模板' },
  { key: 'games_poker_ai_chat_enabled', scope: 'global', note: '扑克 AI 开关' },
  { key: 'games_undercover_ai_prompt', scope: 'global', note: '卧底 AI 提示词' },
  { key: 'games_undercover_prompt_presets_migrated', scope: 'global', note: '卧底预设迁移标记' },
  /* [v3.80.0 · 缝入 A2] 三级记忆的**跨会话聚合层**（apps/memory/memory-data.js 读写）。
   *   为什么必须是 global：跨卡共同层的全部价值就在于不被会话边界切碎；
   *   登记成 chat 会让它退化成第三个会话桶，名字叫 shared 而已。
   *   键面刻意只加**这一个**（内部按 world / shared:<角色名> 分槽）：
   *   每加一个 storage 键，就要在这里回答一次归属 —— 三次答案是同一个，没有理由拆。
   *   另：它带 `phone_` 前缀是**刻意的**，因为 /^memory_/ 全判会话隔离（防串味的口径不动）。 */
  { key: 'phone_shared_memory_v1', scope: 'global', note: '记忆三档·跨卡共同层（world / shared:<角色>；本档层仍走 memory_core_v1）' },
  { key: 'games_werewolf_ai_prompt', scope: 'global', note: '狼人 AI 提示词' },
  { key: 'mofo_generators', scope: 'global', note: '神灯生成器配置' },
  { key: 'mofo_deleted_item_ids', scope: 'global', note: '神灯删除记录' },
  { key: 'lonsha_bridge_v1', scope: 'global', note: 'LonSha 桥配置' },
  /* [P4-1] 插件档案原文快照。归全局：档案是「这个世界里的人物/地点/势力」，
   *   换聊天不该让同一部戏的名册消失（与 lonsha_bridge_v1 同一次归属判断）。 */
  { key: 'lonsha_dossier_v1', scope: 'global', note: '插件档案原文快照（dossier-v1 六类）' },
  { key: 'lonsha_secrets_v1', scope: 'global', note: '[P4-5] 插件秘密账本原文快照（secret-ledger state；提示只读计数与进度，正文不出模块）' },
  { key: 'lonsha_memory', scope: 'global', note: 'LonSha 记忆（全局）' },
  { key: 'queue_state', scope: 'global', note: 'NAI 队列状态' },
  // [v2.90.0] 间接属性键面补登记：以下 3 键无会话前缀命中，按实际落点归全局。
  { key: 'global_music_favorites', scope: 'global', note: '音乐收藏（全局共享，跨会话）' },
  { key: 'global_social_store_v1', scope: 'global', note: '全局社交存档（跨会话）' },
  { key: 'phone_album_deleted_paths', scope: 'global', note: '相册已删路径记录（跨会话）' },
  { key: 'virtual_phone', scope: 'global', note: '旧版顶层容器键（storage.js 命名空间）' },
  // [v2.89.0] 存储层迁移账本：记录「哪些旧键已迁进新架构」，防重复搬运。
  //   键名不匹配任何 CHAT_DATA_PATTERNS → 默认落全局命名空间（isChatData=false）；
  //   写端会按 isChatData 选 store，但**键名归属**以 pattern 匹配为准，故登记 global。
  /* [v3.93.0 · R-X9] 无障碍操作层三键。**全部命中 /^sys_/ ⇒ 会话隔离**：
   *   口径与 sys_motion_level / sys_shell_scale 一致 —— 「这台手机怎么显示」随会话走，
   *   这也是计划验收「设置重开后保留，且按会话正确隔离」的落点。
   *   刻意不新开「低动画」与「字体缩放」键：前者就是 sys_motion_level、后者就是
   *   phone-font-scale（同一件事两个存储位必然漂移）。 */
  { key: 'sys_access_level', scope: 'chat', note: '操作层档位（standard / enhanced / large，随会话隔离）' },
  /* [R25-X7] 外接键盘的键位覆盖。
   *   归属按**机制现状**登记为 chat：`sys_` 族当下落在会话面（与 sys_motion_level 同列），
   *   而本门禁的 K2 就是「声明必须与 CHAT_DATA_PATTERNS 的实际匹配一致」。
   *   ★ 没有为了让键位全局化去改 CHAT_DATA_PATTERNS：那会把所有 `sys_` 键的落点一起挪，
   *     动到已存用户的存档（本仓「不静默改动存量数据」纪律）。要全局是下一轮的迁移工程，不是本项。
   *   默认值与可接受键形在 config/keyboard-map.js，本处只登记归属。 */
  { key: 'sys_keyboard_shortcuts', scope: 'chat', note: '[R25-X7] 键盘快捷键键位覆盖（返回/回桌面/搜索/发送/切 App）' },
  /* [R25-X4] 时间格式（12/24 制 · 日期顺序 · 时区）。
   *   与 sys_keyboard_shortcuts / sys_motion_level 同列，按**机制现状**登记为 chat：
   *   `sys_` 族当下落在会话面，K2 只问「声明与实际匹配不匹配」。
   *   （若将来要把「这台手机怎么显示时间」做成全局，那是一次迁移工程，不是改一行常量。） */
  { key: 'sys_time_format', scope: 'chat', note: '[R25-X4] 小时制 / 日期顺序 / 时区（状态栏·会话列表·日历跟随）' },
  /* [R25-X6] 免打扰开关。K1 抓到它是本轮新增的功能性使用点（设置页那一节要读开关初值、
   *   写开关状态，走的是 system-controls 的 writeFlag/isDndOn，键名仍解析到 sys_dnd）。
   *   归属同样按**机制现状**登记为 chat：`sys_` 族落在会话面，CHAT_DATA_PATTERNS 已收录
   *   `^sys_`（system-v216 有判据钉着「sys_dnd 路由到 chatMetadata」）。
   *   时段（起止小时）不在这个键里，走 rp22_dnd_schedule。 */
  { key: 'sys_dnd', scope: 'chat', note: '[R25-X6] 免打扰开关（时段与回执另存 rp22_dnd_schedule）' },
  { key: 'sys_cc_tiles', scope: 'chat', note: '[P3-3] 控制中心已启用的开关清单（JSON 数组；空数组合法 = 玩家全关）。'
      + '口径与 sys_dnd 一致：这是「这台手机的这台控制中心摆哪几个开关」，随会话走；'
      + '读不出来时按默认全开（不是按空），所以它坏掉只会多显示开关、不会让开关凭空消失。' },
  { key: 'sys_access_compact', scope: 'chat', note: '紧凑列表开关（随会话隔离）' },
  { key: 'sys_access_theme', scope: 'chat', note: '主题档（auto / light / dark，随会话隔离）' },
  /* [v4.115.0 · R13-X4] 离开状态机落账键：离开理由、起止时间与 missed 清单随会话隔离 ——
   *   该键未被 K1 抓到是全量测试暴露的登记缺口（X4 交付时漏登）。 */
  { key: 'experience_received_v1', scope: 'chat', note: '经历包收藏，不回填原应用' },
  { key: 'tw_envelopes_v1', scope: 'chat', note: '剧情日期解封的素材文字快照' },
  { key: 'sys_away_mode_state', scope: 'chat', note: '离开模式状态机（理由 / 起止 / missed 清单，随会话隔离）' },
  { key: '__migration_ledger', scope: 'global', note: '存储层迁移留痕账本（version+keys）' },

  /* ══ [R29-WX1] K1 存量欠账补齐（12 条）：这批键在 HEAD 上就未登记 ══
   * 为什么会漏：R28-EO8 ~ R28-EO13 这几包新增键时只写了使用点，没回来登记 ——
   *   K1 一直在红，而 system-v241 的 C8 判据恰好用 keys-audit 的退出码做断言，
   *   于是「K1 红」被放大成 5 个 system 套件恒红。清账时逐条按**机制现状**判定：
   *   一条条拿 config/storage.js 的 CHAT_DATA_PATTERNS 去试，不按「我觉得该不该隔离」拍脑袋。 */
  /* diagdesk_ 命中 CHAT_DATA_PATTERNS 的 /^diagdesk_/（storage.js:299），落 chatMetadata。
   *   语义上也该隔离：诊断案头的回执、历史、权限撤销集合、离线待发表，都是「这一段剧情里
   *   这份档案发生了什么」，换角色/换会话时串味就是错的。与已登记的 diagdesk_archive /
   *   diagdesk_draft / diagdesk_ledger 同族。 */
  { key: 'diagdesk_dh_receipt', scope: 'chat', note: '[R28-EO15] 数据体检回执（带备份值；与历史分开两条键，上限也分开）' },
  { key: 'diagdesk_dh_history', scope: 'chat', note: '[R28-EO15] 数据体检历史（只带读数，不带备份值）' },
  { key: 'diagdesk_permissions', scope: 'chat', note: '[R28-EO10] 权限中心撤销集合（谁能读什么；与动作台账分开，两类混一条会互相挤掉）' },
  { key: 'diagdesk_permission_receipts', scope: 'chat', note: '[R28-EO10] 权限改动回执（上限 200）' },
  { key: 'diagdesk_offline_queue', scope: 'chat', note: '[R28-EO11] 离线待发表（还没送出去的操作；生命周期与台账不同）' },
  { key: 'diagdesk_offline_receipts', scope: 'chat', note: '[R28-EO11] 离线补发回执（上限 200）' },
  /* sys_ 命中 /^sys_/（storage.js:484）。这一族当下整体落在会话面 —— 见上方 sys_dnd /
   *   sys_time_format 的取舍说明：登记跟**机制现状**走，不为了让键全局化去改 patterns
   *   （那会动存量用户的存档，属迁移工程）。 */
  { key: 'sys_boot_report_receipt', scope: 'chat', note: '[R28-EO12] 启动性能报告回执（本文件唯一写键，最多留 5 条）' },
  { key: 'sys_boot_budget_history', scope: 'chat', note: '[R28-EO12] 跨启动预算历史（index.js 独占写，startup-section 只读）' },
  /* 下面四个**不**命中任何 CHAT_DATA_PATTERNS，机制上落全局 extensionSettings。
   *   注意 vfs_trash_registry / vfs_share_receipts 与已登记的 vfs_files_registry 不同域：
   *   后者命中 /^vfs_files_/（文件注册表随会话隔离），而这两个键的键名不带 files 前缀，
   *   实测不命中 —— 如实登记为 global，不为了让「看起来一致」去改正则。 */
  { key: 'vfs_trash_registry', scope: 'global', note: '[R28-EO9] 虚拟文件系统回收站（读不出时界面说「读不到」而不是「是空的」）' },
  { key: 'vfs_share_receipts', scope: 'global', note: '[R28-EO9] 虚拟文件系统投递回执' },
  { key: 'phone_album_media_memory_receipt', scope: 'global', note: '[R28-EO13] 媒体内存治理回执（只这一个键、只 album-data 一处写，上限 5）' },
  { key: 'qa_quick_actions_v1', scope: 'global', note: '[R28] 控制中心快捷指令存盘（带版本号；读不出来不许当空、写不进去不许报已保存）' },

  // ══ [v3.93.0 · R-X9] 键名字符集放开后**补齐的登记**（142 条）══
  // 为什么现在才有：旧抽取口径的字符集是 `[A-Za-z_][A-Za-z0-9_]*`，把 142 个带连字符的
  //   键整体挡在 K1/K2/K3 之外（实测），其中 3 个真的命中 CHAT_DATA_PATTERNS。
  // 逐键显式枚举、不用通配（如 `phone-*`）：通配会把「新键归属」重新变成不需要回答的问题
  //   —— 那正是 v2.69.0 把 `/^ruby_/` 兜底改成逐键枚举的理由。
  // 归属判据是**实测**：对每个键跑一遍 CHAT_DATA_PATTERNS，命中即 chat、不命中即 global。
  { key: 'pending-contacts', scope: 'chat', note: '显示与交互设置（本机外观，跨会话共享）' },
  { key: 'story-current-time', scope: 'chat', note: '显示与交互设置（本机外观，跨会话共享）' },
  { key: 'story-initial-time', scope: 'chat', note: '显示与交互设置（本机外观，跨会话共享）' },
  { key: 'dock-apps', scope: 'global', note: '底部快捷栏 App 列表（设置页写 / 桌面读）' },
  { key: 'offline-diary-history-enabled', scope: 'global', note: '离线回复相关设置（设置页写 / 数据层读）' },
  { key: 'offline-diary-history-limit', scope: 'global', note: '离线回复相关设置（设置页写 / 数据层读）' },
  { key: 'offline-group-chat-enabled', scope: 'global', note: '离线回复相关设置（设置页写 / 数据层读）' },
  { key: 'offline-group-chat-limit', scope: 'global', note: '离线回复相关设置（设置页写 / 数据层读）' },
  { key: 'offline-honey-chat-enabled', scope: 'global', note: '离线回复相关设置（设置页写 / 数据层读）' },
  { key: 'offline-moments-history-enabled', scope: 'global', note: '离线回复相关设置（设置页写 / 数据层读）' },
  { key: 'offline-phone-call-history-enabled', scope: 'global', note: '离线回复相关设置（设置页写 / 数据层读）' },
  { key: 'offline-single-chat-enabled', scope: 'global', note: '离线回复相关设置（设置页写 / 数据层读）' },
  { key: 'offline-single-chat-limit', scope: 'global', note: '离线回复相关设置（设置页写 / 数据层读）' },
  { key: 'offline-wechat-prompt-enabled', scope: 'global', note: '离线回复相关设置（设置页写 / 数据层读）' },
  { key: 'offline-weibo-history-enabled', scope: 'global', note: '离线回复相关设置（设置页写 / 数据层读）' },
  { key: 'offline-weibo-history-limit', scope: 'global', note: '离线回复相关设置（设置页写 / 数据层读）' },
  { key: 'phone-app-custom-names', scope: 'global', note: 'App 显示名自定义（设置页写 / 桌面读）' },
  { key: 'phone-asr-auto-local', scope: 'global', note: '语音输入配置（设置页 / asr-manager）' },
  { key: 'phone-asr-language', scope: 'global', note: '语音输入配置（设置页 / asr-manager）' },
  { key: 'phone-asr-provider', scope: 'global', note: '语音输入配置（设置页 / asr-manager）' },
  { key: 'phone-asr-section-open', scope: 'global', note: '语音输入配置（设置页 / asr-manager）' },
  { key: 'phone-call-auto-tts', scope: 'global', note: '通话相关设置' },
  { key: 'phone-call-limit', scope: 'global', note: '通话相关设置' },
  { key: 'phone-card-time-image', scope: 'global', note: '时间卡片背景图路径（相册 / 设置页 / 上传器读写）' },
  { key: 'phone-font-scale', scope: 'global', note: '全局字体缩放百分比（设置页 / font-scale 读写）' },
  { key: 'phone-frame-color', scope: 'global', note: '手机壳颜色（设置页 / font-scale 读写）' },
  /* [v4.160.0 · keys 清红] 两个外观开关此前只在注释里出现过、从没登记：
   *   K1 在本次收口时抓出来（`home-screen.js` / `memory-view.js` 直接
   *   `storage.get('lit')`）。两者都是**这台手机的偏好**，不是某段剧情的状态，
   *   故 scope 一律 global。 */
  { key: 'phone-desktop-v2', scope: 'global', note: '桌面外观 v2 开关（home-screen 读；存 0 回旧桌面）' },
  { key: 'memory-panel-v4', scope: 'global', note: '记忆面板外观 v4 开关（memory-view 读；存 0 回 v3 外观）' },
  { key: 'phone-global-text', scope: 'global', note: '全局文字颜色（设置页 / font-scale 读写）' },
  { key: 'phone-home-layout', scope: 'global', note: '桌面布局（图标 / 卡片；设置页写 / 桌面与外壳读）' },
  { key: 'phone-honey-tts-cache-enabled', scope: 'global', note: '蜜语相关设置' },
  { key: 'phone-honey-tts-enabled', scope: 'global', note: '蜜语相关设置' },
  { key: 'phone-honey-tts-mode', scope: 'global', note: '蜜语相关设置' },
  { key: 'phone-image-active-comfyui-app', scope: 'global', note: '生图通道配置（设置页 / image-generation-manager / 各 App 读写）' },
  { key: 'phone-image-active-prompt-app', scope: 'global', note: '生图通道配置（设置页 / image-generation-manager / 各 App 读写）' },
  { key: 'phone-image-comfyui-active-workflow', scope: 'global', note: '生图通道配置（设置页 / image-generation-manager / 各 App 读写）' },
  { key: 'phone-image-comfyui-clip', scope: 'global', note: '生图通道配置（设置页 / image-generation-manager / 各 App 读写）' },
  { key: 'phone-image-comfyui-loras', scope: 'global', note: '生图通道配置（设置页 / image-generation-manager / 各 App 读写）' },
  { key: 'phone-image-comfyui-mode', scope: 'global', note: '生图通道配置（设置页 / image-generation-manager / 各 App 读写）' },
  { key: 'phone-image-comfyui-model', scope: 'global', note: '生图通道配置（设置页 / image-generation-manager / 各 App 读写）' },
  { key: 'phone-image-comfyui-node-mapping', scope: 'global', note: '生图通道配置（设置页 / image-generation-manager / 各 App 读写）' },
  { key: 'phone-image-comfyui-remote-url', scope: 'global', note: '生图通道配置（设置页 / image-generation-manager / 各 App 读写）' },
  { key: 'phone-image-comfyui-sampler', scope: 'global', note: '生图通道配置（设置页 / image-generation-manager / 各 App 读写）' },
  { key: 'phone-image-comfyui-scheduler', scope: 'global', note: '生图通道配置（设置页 / image-generation-manager / 各 App 读写）' },
  { key: 'phone-image-comfyui-transport', scope: 'global', note: '生图通道配置（设置页 / image-generation-manager / 各 App 读写）' },
  { key: 'phone-image-comfyui-url', scope: 'global', note: '生图通道配置（设置页 / image-generation-manager / 各 App 读写）' },
  { key: 'phone-image-comfyui-vae', scope: 'global', note: '生图通道配置（设置页 / image-generation-manager / 各 App 读写）' },
  { key: 'phone-image-comfyui-workflow', scope: 'global', note: '生图通道配置（设置页 / image-generation-manager / 各 App 读写）' },
  { key: 'phone-image-comfyui-workflows', scope: 'global', note: '生图通道配置（设置页 / image-generation-manager / 各 App 读写）' },
  { key: 'phone-image-debug-payload', scope: 'global', note: '生图通道配置（设置页 / image-generation-manager / 各 App 读写）' },
  { key: 'phone-image-enabled', scope: 'global', note: '生图通道配置（设置页 / image-generation-manager / 各 App 读写）' },
  { key: 'phone-image-honey-auto-generate', scope: 'global', note: '生图通道配置（设置页 / image-generation-manager / 各 App 读写）' },
  { key: 'phone-image-novelai-active-vibe-group', scope: 'global', note: '生图通道配置（设置页 / image-generation-manager / 各 App 读写）' },
  { key: 'phone-image-novelai-custom-key', scope: 'global', note: '生图通道配置（设置页 / image-generation-manager / 各 App 读写）' },
  { key: 'phone-image-novelai-model', scope: 'global', note: '生图通道配置（设置页 / image-generation-manager / 各 App 读写）' },
  { key: 'phone-image-novelai-public-url', scope: 'global', note: '生图通道配置（设置页 / image-generation-manager / 各 App 读写）' },
  { key: 'phone-image-novelai-queue-url', scope: 'global', note: '生图通道配置（设置页 / image-generation-manager / 各 App 读写）' },
  { key: 'phone-image-novelai-sampler', scope: 'global', note: '生图通道配置（设置页 / image-generation-manager / 各 App 读写）' },
  { key: 'phone-image-novelai-schedule', scope: 'global', note: '生图通道配置（设置页 / image-generation-manager / 各 App 读写）' },
  { key: 'phone-image-novelai-site', scope: 'global', note: '生图通道配置（设置页 / image-generation-manager / 各 App 读写）' },
  { key: 'phone-image-novelai-skip-cfg-compat', scope: 'global', note: '生图通道配置（设置页 / image-generation-manager / 各 App 读写）' },
  { key: 'phone-image-novelai-url', scope: 'global', note: '生图通道配置（设置页 / image-generation-manager / 各 App 读写）' },
  { key: 'phone-image-novelai-vibe-enabled', scope: 'global', note: '生图通道配置（设置页 / image-generation-manager / 各 App 读写）' },
  { key: 'phone-image-novelai-vibe-groups', scope: 'global', note: '生图通道配置（设置页 / image-generation-manager / 各 App 读写）' },
  { key: 'phone-image-novelai-vibe-normalize-strength', scope: 'global', note: '生图通道配置（设置页 / image-generation-manager / 各 App 读写）' },
  { key: 'phone-image-openai-active-preset', scope: 'global', note: '生图通道配置（设置页 / image-generation-manager / 各 App 读写）' },
  { key: 'phone-image-openai-custom-key', scope: 'global', note: '生图通道配置（设置页 / image-generation-manager / 各 App 读写）' },
  { key: 'phone-image-openai-model', scope: 'global', note: '生图通道配置（设置页 / image-generation-manager / 各 App 读写）' },
  { key: 'phone-image-openai-presets', scope: 'global', note: '生图通道配置（设置页 / image-generation-manager / 各 App 读写）' },
  { key: 'phone-image-openai-presets-by-app', scope: 'global', note: '生图通道配置（设置页 / image-generation-manager / 各 App 读写）' },
  { key: 'phone-image-openai-public-relay-url', scope: 'global', note: '生图通道配置（设置页 / image-generation-manager / 各 App 读写）' },
  { key: 'phone-image-openai-public-url', scope: 'global', note: '生图通道配置（设置页 / image-generation-manager / 各 App 读写）' },
  { key: 'phone-image-openai-quality', scope: 'global', note: '生图通道配置（设置页 / image-generation-manager / 各 App 读写）' },
  { key: 'phone-image-openai-site', scope: 'global', note: '生图通道配置（设置页 / image-generation-manager / 各 App 读写）' },
  { key: 'phone-image-openai-url', scope: 'global', note: '生图通道配置（设置页 / image-generation-manager / 各 App 读写）' },
  { key: 'phone-image-prompt-presets', scope: 'global', note: '生图通道配置（设置页 / image-generation-manager / 各 App 读写）' },
  { key: 'phone-image-prompt-presets-by-app', scope: 'global', note: '生图通道配置（设置页 / image-generation-manager / 各 App 读写）' },
  { key: 'phone-image-provider', scope: 'global', note: '生图通道配置（设置页 / image-generation-manager / 各 App 读写）' },
  { key: 'phone-image-provider-app-bindings', scope: 'global', note: '生图通道配置（设置页 / image-generation-manager / 各 App 读写）' },
  { key: 'phone-image-runninghub-duration', scope: 'global', note: '生图通道配置（设置页 / image-generation-manager / 各 App 读写）' },
  { key: 'phone-image-runninghub-instance-type', scope: 'global', note: '生图通道配置（设置页 / image-generation-manager / 各 App 读写）' },
  { key: 'phone-image-runninghub-key', scope: 'global', note: '生图通道配置（设置页 / image-generation-manager / 各 App 读写）' },
  { key: 'phone-image-runninghub-seed', scope: 'global', note: '生图通道配置（设置页 / image-generation-manager / 各 App 读写）' },
  { key: 'phone-image-runninghub-steps', scope: 'global', note: '生图通道配置（设置页 / image-generation-manager / 各 App 读写）' },
  { key: 'phone-image-runninghub-workflow-id', scope: 'global', note: '生图通道配置（设置页 / image-generation-manager / 各 App 读写）' },
  { key: 'phone-image-sd-adetailer', scope: 'global', note: '生图通道配置（设置页 / image-generation-manager / 各 App 读写）' },
  { key: 'phone-image-sd-auth', scope: 'global', note: '生图通道配置（设置页 / image-generation-manager / 各 App 读写）' },
  { key: 'phone-image-sd-hires-fix', scope: 'global', note: '生图通道配置（设置页 / image-generation-manager / 各 App 读写）' },
  { key: 'phone-image-sd-lora', scope: 'global', note: '生图通道配置（设置页 / image-generation-manager / 各 App 读写）' },
  { key: 'phone-image-sd-model', scope: 'global', note: '生图通道配置（设置页 / image-generation-manager / 各 App 读写）' },
  { key: 'phone-image-sd-restore-faces', scope: 'global', note: '生图通道配置（设置页 / image-generation-manager / 各 App 读写）' },
  { key: 'phone-image-sd-sampler', scope: 'global', note: '生图通道配置（设置页 / image-generation-manager / 各 App 读写）' },
  { key: 'phone-image-sd-scheduler', scope: 'global', note: '生图通道配置（设置页 / image-generation-manager / 各 App 读写）' },
  { key: 'phone-image-sd-upscaler', scope: 'global', note: '生图通道配置（设置页 / image-generation-manager / 各 App 读写）' },
  { key: 'phone-image-sd-url', scope: 'global', note: '生图通道配置（设置页 / image-generation-manager / 各 App 读写）' },
  { key: 'phone-image-sd-vae', scope: 'global', note: '生图通道配置（设置页 / image-generation-manager / 各 App 读写）' },
  { key: 'phone-image-seed', scope: 'global', note: '生图通道配置（设置页 / image-generation-manager / 各 App 读写）' },
  { key: 'phone-image-siliconflow-key', scope: 'global', note: '生图通道配置（设置页 / image-generation-manager / 各 App 读写）' },
  { key: 'phone-image-siliconflow-model', scope: 'global', note: '生图通道配置（设置页 / image-generation-manager / 各 App 读写）' },
  { key: 'phone-image-wechat-height', scope: 'global', note: '生图通道配置（设置页 / image-generation-manager / 各 App 读写）' },
  { key: 'phone-image-wechat-width', scope: 'global', note: '生图通道配置（设置页 / image-generation-manager / 各 App 读写）' },
  { key: 'phone-injection-require-variable-enabled', scope: 'global', note: '注入要求变量开关（设置页写 / index.js 读）' },
  { key: 'phone-prompt-active-presets', scope: 'global', note: '提示词预设（config/prompt-manager.js）' },
  { key: 'phone-prompt-user-presets', scope: 'global', note: '提示词预设（config/prompt-manager.js）' },
  { key: 'phone-prompts', scope: 'global', note: '提示词总表（设置页 / prompt-manager 读写）' },
  { key: 'phone-settings-general-data-open', scope: 'global', note: '设置页分组展开态（本机 UI 状态）' },
  { key: 'phone-settings-general-interaction-open', scope: 'global', note: '设置页分组展开态（本机 UI 状态）' },
  { key: 'phone-settings-general-personalization-open', scope: 'global', note: '设置页分组展开态（本机 UI 状态）' },
  { key: 'phone-settings-general-text-color-open', scope: 'global', note: '设置页分组展开态（本机 UI 状态）' },
  { key: 'phone-settings-general-time-open', scope: 'global', note: '设置页分组展开态（本机 UI 状态）' },
  /* [v4.104.0 · R13-O8] 回收站分区的展开态。**必须是 global**：它是「本机 UI 状态」，
   *   不是某个角色的数据 —— 切到另一个角色后回收站仍然要展开/收起一致，否则用户会觉得
   *   「换个角色回收站就自己折上了」。同族既有键（general-*）全部 global，这里对齐。 */
  { key: 'phone-settings-recycle-bin-open', scope: 'global', note: '设置页分组展开态（本机 UI 状态）' },
  { key: 'phone-settings-memory-permission-open', scope: 'global', note: '设置页分组展开态（本机 UI 状态）' },
  { key: 'phone-settings-memory-tag-filter-open', scope: 'global', note: '设置页分组展开态（本机 UI 状态）' },
  { key: 'phone-shell-scale', scope: 'global', note: '外壳缩放百分比（旧键；与 sys_shell_scale 双写，控制中心与设置页读）' },
  { key: 'phone-sms-limit', scope: 'global', note: '短信条数上限（设置页 / phone-view 读写）' },
  { key: 'phone-tts-fallback-female-provider', scope: 'global', note: '语音合成配置（设置页 / tts-manager / honey 等读写）' },
  { key: 'phone-tts-fallback-female-voice', scope: 'global', note: '语音合成配置（设置页 / tts-manager / honey 等读写）' },
  { key: 'phone-tts-fallback-male-provider', scope: 'global', note: '语音合成配置（设置页 / tts-manager / honey 等读写）' },
  { key: 'phone-tts-fallback-male-voice', scope: 'global', note: '语音合成配置（设置页 / tts-manager / honey 等读写）' },
  { key: 'phone-tts-fallback-section-open', scope: 'global', note: '语音合成配置（设置页 / tts-manager / honey 等读写）' },
  { key: 'phone-tts-honey-section-open', scope: 'global', note: '语音合成配置（设置页 / tts-manager / honey 等读写）' },
  { key: 'phone-tts-key', scope: 'global', note: '语音合成配置（设置页 / tts-manager / honey 等读写）' },
  { key: 'phone-tts-main-provider', scope: 'global', note: '语音合成配置（设置页 / tts-manager / honey 等读写）' },
  { key: 'phone-tts-minimax-section-open', scope: 'global', note: '语音合成配置（设置页 / tts-manager / honey 等读写）' },
  { key: 'phone-tts-model', scope: 'global', note: '语音合成配置（设置页 / tts-manager / honey 等读写）' },
  { key: 'phone-tts-provider', scope: 'global', note: '语音合成配置（设置页 / tts-manager / honey 等读写）' },
  { key: 'phone-tts-url', scope: 'global', note: '语音合成配置（设置页 / tts-manager / honey 等读写）' },
  { key: 'phone-tts-voice', scope: 'global', note: '语音合成配置（设置页 / tts-manager / honey 等读写）' },
  { key: 'phone-tts-voice-history', scope: 'global', note: '语音合成配置（设置页 / tts-manager / honey 等读写）' },
  { key: 'phone-tts-volc-app-id', scope: 'global', note: '语音合成配置（设置页 / tts-manager / honey 等读写）' },
  { key: 'phone-tts-volc-resource-id', scope: 'global', note: '语音合成配置（设置页 / tts-manager / honey 等读写）' },
  { key: 'phone-tts-volc-voice-history', scope: 'global', note: '语音合成配置（设置页 / tts-manager / honey 等读写）' },
  { key: 'phone-tts-wechat-section-open', scope: 'global', note: '语音合成配置（设置页 / tts-manager / honey 等读写）' },
  { key: 'phone-update-announcement-seen-version', scope: 'global', note: '更新检查游标（phone/update-checker.js）' },
  { key: 'phone-update-last-check-at', scope: 'global', note: '更新检查游标（phone/update-checker.js）' },
  { key: 'phone-update-remote-ack-version', scope: 'global', note: '更新检查游标（phone/update-checker.js）' },
  { key: 'phone-user-message-listener-enabled', scope: 'global', note: '监听用户消息开关（设置页写 / index.js 读）' },
  { key: 'phone-wallpaper', scope: 'global', note: '桌面壁纸（相册 / 设置页 / 桌面 / 外壳读写）' },
  { key: 'phone-wechat-offline-clean-user-reply-enabled', scope: 'global', note: '微信离线清理用户回复开关（设置页 / chat-view / index.js 读写）' },
  { key: 'wechat-call-auto-tts', scope: 'global', note: '微信相关设置（设置页 / chat-view 读写）' },
  { key: 'wechat-group-call-history-limit', scope: 'global', note: '微信相关设置（设置页 / chat-view 读写）' },
  { key: 'wechat-group-chat-limit', scope: 'global', note: '微信相关设置（设置页 / chat-view 读写）' },
  { key: 'wechat-moments-context-limit', scope: 'global', note: '微信相关设置（设置页 / chat-view 读写）' },
  { key: 'wechat-single-call-history-limit', scope: 'global', note: '微信相关设置（设置页 / chat-view 读写）' },
  { key: 'wechat-single-chat-limit', scope: 'global', note: '微信相关设置（设置页 / chat-view 读写）' },
  { key: 'wechat-message-render-mode', scope: 'global', note: '微信消息流渲染方式（设置页 / chat-view 读写，R21-O1 窗口化通道）' },
  { key: 'chat_scroll_memory_v1', scope: 'chat', note: '[R25-O2] 会话滚动位置台账（每会话 top/atBottom/at，上限 40 会话；读不出先隔离到 .corrupt 再重建，不把「读不出」当「没记过」）' },
  { key: '__rubyphone_loader_owner', scope: 'global', note: '[v4.57.0 · R-EX1] 单实例互斥令牌守卫（全局互斥挂钩，防多实例幽灵重影）' },
];

const matches = (entry, key) => entry.key.endsWith('*')
  ? key.startsWith(entry.key.slice(0, -1))
  : key === entry.key;

/* ---------- K1：真仓库每个键都已登记 ---------- */
const unregistered = FIXTURE_MODE ? [] : [...used.keys()]
  .filter((k) => !KEY_REGISTRY.some((e) => matches(e, k)))
  .sort();

/* ---------- K2：声明与机制一致（legacy 豁免）---------- */
const mismatched = FIXTURE_MODE ? [] : KEY_REGISTRY.filter((e) => !e.legacy).map((e) => {
  const probe = e.key.endsWith('*') ? e.key.slice(0, -1) + 'probe' : e.key;
  const actual = isChatByMechanism(probe) ? 'chat' : 'global';
  return actual === e.scope ? null : { key: e.key, declared: e.scope, actual };
}).filter(Boolean);

/* ---------- K3：登记条目存活自证 ---------- */
const deadRegistry = FIXTURE_MODE ? [] : KEY_REGISTRY.map((e) => {
  const alive = [...used.keys()].some((k) => matches(e, k));
  return alive ? null : e.key;
}).filter(Boolean);

/* ---------- 结构守卫 ---------- */
if (!FIXTURE_MODE && used.size < 40) {
  console.error(`[keys] ✗ 只抽到 ${used.size} 个 storage 键使用点（低于下限 40），` +
    '键面抽取器或调用口径已失效 —— fail-closed 拒判');
  process.exit(2);
}
if (!FIXTURE_MODE && KEY_REGISTRY.length < 60) {
  console.error(`[keys] ✗ KEY_REGISTRY 只有 ${KEY_REGISTRY.length} 条（低于下限 60）—— fail-closed 拒判`);
  process.exit(2);
}

const chatCount = KEY_REGISTRY.filter((e) => e.scope === 'chat' && !e.legacy).length;
const globCount = KEY_REGISTRY.filter((e) => e.scope === 'global').length;
const legacyCount = KEY_REGISTRY.filter((e) => e.legacy).length;
console.log(`[keys] storage 键使用点 ${used.size} 个 · CHAT_DATA_PATTERNS ${patterns.length} 条 · ` +
  `登记 ${KEY_REGISTRY.length} 条（会话隔离 ${chatCount} · 全局 ${globCount} · 历史键 ${legacyCount}）`);

if (LIST) {
  const show = (t, arr) => {
    console.log(`\n── ${t} ──`);
    for (const e of arr) console.log(`  ${e.key}  // ${e.note}`);
  };
  show('会话隔离', KEY_REGISTRY.filter((x) => x.scope === 'chat' && !x.legacy));
  show('历史误存键（legacy，不参与 K2）', KEY_REGISTRY.filter((x) => x.legacy));
  show('全局配置', KEY_REGISTRY.filter((x) => x.scope === 'global'));
  const ind = [...used.keys()].filter((k) => [...used.get(k)].every((s) => s.includes('[const]')));
  show('仅由常量层引用的键（人工复核，防 JSON 字段名混入）',
    ind.sort().map((k) => ({ key: k, note: [...used.get(k)].join(' | ') })));
  console.log('\n── 未登记（K1 红灯项）──');
  console.log(unregistered.length ? unregistered.map((k) => '  ' + k).join('\n') : '  （无）');
}

let fail = 0;
if (unregistered.length) {
  fail = 1;
  console.error(`[keys] ✗ K1 有 ${unregistered.length} 个 storage 键未登记归属：`);
  for (const k of unregistered) console.error(`    ${k}`);
  console.error('  修法：在 scripts/keys-audit.mjs 的 KEY_REGISTRY 登记并声明 scope。' +
    '该隔离漏配 → 换会话串味；不该隔离误配 → 设置跟着会话走。二者都不报错，只错数据。');
}
if (mismatched.length) {
  fail = 1;
  console.error(`[keys] ✗ K2 有 ${mismatched.length} 条登记与 CHAT_DATA_PATTERNS 实际匹配不符：`);
  for (const m of mismatched) console.error(`    ${m.key}  声明=${m.declared}  实际=${m.actual}`);
  console.error('  修法二选一：① 改 CHAT_DATA_PATTERNS 与意图一致；② 改登记声明。' +
    '两者分歧本身就是缺陷——一个说该隔离、一个不隔离，数据落点无人知道。');
}
if (deadRegistry.length) {
  console.error(`[keys] ✗ K3 有 ${deadRegistry.length} 条登记已失效（真仓库零命中，` +
    '它不再放行任何东西 ⇒ 幽灵放行条）—— fail-closed 拒判：');
  for (const k of deadRegistry) console.error(`    ${k}`);
  console.error('  修法：该键确已废弃 ⇒ 删掉这条登记；否则说明键被改名而登记未跟上。');
  process.exit(2);
}
if (fail) process.exit(1);
console.log('[keys] ✓ 键归属全登记 / 声明与机制一致 / 登记条目全部存活');