/* ============================================================
 * tests/_merged_entry.mjs — [R30 · App 入口收敛] 历史套件的共享判据面
 * ------------------------------------------------------------
 * 【为什么要有这一件】
 *   R30 之前写的那批套件（v246 地点 / v247 金手指 / v248 撩语 / v249 档案·剧情线 /
 *   v251 群像 / v252 时计）判的是「四处注册」：
 *     ① config/apps.js 里有桌面条目（判 id + 主色 + 中文名）；
 *     ② index.js 里有 `appId === 'x'` 的懒加载单例分支；
 *     ③ 主色在该 App 的桌面条目里（「不与既有 App 撞色」）；
 *     ④ 加载失败有一句兜底文案（不静默白屏）。
 *   入口收敛之后这四处**按设计消失了** —— App 成了宿主的一个页签，模块本体与视图一行未删。
 *   但判据要的语义（「旧入口仍可达」「通道只有一条」「装配失败不静默」）没有消失，
 *   只是落点从 apps.js / index.js 搬到了合并表与宿主装配器里。
 *
 * 【这一面做什么】
 *   把「搬去哪儿了」做成可证伪的读数，免得七个套件各写一遍正则、各漂各的：
 *   · registeredIds()      当前真占桌面入口的 App id（config/apps.js 的 APPS 顺序表）
 *   · entryOf(appId)       旧入口的落点 { registered, host, tab, innerTab, hops, dangling }
 *                          口径与 config/app-merge-aliases.js 的 mergedChainOf **同源**
 *                          （最多 4 跳 + 环保护）。跟不到已注册宿主时 dangling=true —
 *                         那正是「点了没反应、控制台一声不响」那一族，必须判红。
 *   · holderOf(appId)      直接持有它的那一家（不走整条链；clock 的持有者是 focus）
 *   · hostAppRel(host)     宿主控制器路径 apps/<host>/<host>-app.js
 *   · hostHolds(host, id)  宿主是否**真 import 了它**且**页签表里真有这一档**（两段都要）
 *   · MERGED_FALLBACK_MARK 合并渲染器的装配失败兜底文案（config/app-merge-host.js）
 *
 * 【纪律】
 *   这里只出读数、不做断言 —— 断言留在各套件里，因为它们各自要治的病不一样。
 *   读数如实（读不到就 false / dangling=true），绝不编一个「看起来对」的值。
 * ============================================================ */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MERGED_APP_ALIASES, mergedChainOf, mergedHomeDirOf } from '../config/app-merge-aliases.js';

export const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
/** 合并渲染器（config/app-merge-host.js · renderMergedHost）的装配失败兜底文案。 */
export const MERGED_FALLBACK_MARK = '页签加载失败';

export function readRel(rel) {
    return fs.readFileSync(path.join(repoRoot, String(rel)), 'utf8');
}

/** config/apps.js 里真占桌面入口的 id，按表内顺序。 */
export function registeredIds() {
    const src = readRel('config/apps.js');
    return [...src.matchAll(/id:\s*'([^']+)'/g)].map((m) => m[1]);
}

/** 旧入口的落点。与 mergedChainOf 同源（4 跳上限 + 环保护）。 */
export function entryOf(appId) {
    const id = String(appId || '');
    const ids = registeredIds();
    const chain = mergedChainOf(id);
    const host = String(chain.host || id);
    return {
        id,
        registered: ids.includes(id),
        host,
        tab: chain.tab,
        innerTab: chain.innerTab,
        hops: chain.hops,
        dangling: !ids.includes(host)
    };
}

/** 直接持有它的那一家（单跳宿主）；无别名时返回自身。 */
export function holderOf(appId) {
    const id = String(appId || '');
    return String(MERGED_APP_ALIASES[id] || id);
}

export function hostAppRel(host) {
    const h = String(host || '');
    return `apps/${h}/${h}-app.js`;
}

/** 宿主是否真 import 了该 App、且页签表里真有这一档（投了必须到）。
 *  【import 侧的口径】被并 App 的文件不一定叫 `apps/<id>/<id>-app.js`：
 *    porkeval 在 apps/games/poker/poker-eval-app.js、date 在 apps/date/date-app.js，
 *    宿主那一边的写法也就跟着变（`from './poker/poker-eval-app.js'` / `from '../date/date-app.js'`）。
 *    故这里不再硬编码路径形状：先取 App 的家目录（MERGED_APP_HOME_DIRS 优先，否则 apps/<id>），
 *    再要求宿主的某条静态 import 既指向 `*-app.js`、又带这个目录名。
 *    漏掉这一层，pokereval / wwrules / ucrules / gamesprotocol 会被误判成「宿主没接上」。 */
export function hostHolds(host, appId) {
    let src = '';
    try { src = readRel(hostAppRel(host)); } catch (_e) { return false; }
    const id = String(appId || '');
    if (!id) return false;
    let home = '';
    try { home = String(mergedHomeDirOf(id) || ''); } catch (_e) { home = ''; }
    const dir = (home || ('apps/' + id)).split('/').filter(Boolean).pop();
    const specs = [...src.matchAll(/from '([^']+)'/g)].map((m) => m[1]);
    const wired = specs.some((s) => s.endsWith('-app.js') && s.indexOf(dir) >= 0);
    const reTab = new RegExp("\\{ id: '" + id + "',");
    return wired && reTab.test(src);
}

/** 被并 App 的「接线落点」体检 —— 历史套件里「四处注册齐备」那一族换规格后的共用口径。
 *  返回 { ok, problems[], id, host, holder, tab, innerTab }。
 *  查的四件事（少一件都是「点了没反应」或「换会话串味」）：
 *    ① 自己不再占桌面入口（入口收敛后的应有形态）；
 *    ② 别名链必须终止在**已注册**宿主上（dangling = 指向已撤注册的中间宿主，必须红）；
 *    ③ 别名表给出宿主页签（tab）—— 没有页签就是「投不过去」；
 *    ④ 直接持有者（holderOf，可能是中间宿主）真 import 了它、且页签表里有这一档；
 *    ⑤ 可选：槽位名仍在 ST_PHONE_REBIND_APP_KEYS 重绑表里（换会话要靠它）。
 */
export function mergedWiring(appId, opts) {
    const o = (opts && typeof opts === 'object') ? opts : {};
    const id = String(appId || '');
    const e = entryOf(id);
    const holder = holderOf(id);
    const problems = [];
    if (e.registered) problems.push('still-registered:' + id);
    if (e.dangling) problems.push('dangling:' + id + '->' + e.host);
    if (!e.tab) problems.push('no-tab:' + id);
    if (holder === id) problems.push('not-aliased:' + id);
    else if (!hostHolds(holder, id)) problems.push('holder-not-wiring:' + id + '@' + holder);
    if (o.rebindKey) {
        let idx = o.idx;
        if (typeof idx !== 'string') { try { idx = readRel('index.js'); } catch (_e) { idx = ''; } }
        if (idx.indexOf("'" + o.rebindKey + "'") < 0) problems.push('rebind-missing:' + o.rebindKey);
    }
    return { ok: problems.length === 0, problems, id, host: e.host, holder, tab: e.tab, innerTab: e.innerTab };
}

/** 一次体检一组被并 App（历史套件里「N 件各四处注册齐备」那一族的直接替换口）。
 *  ids 可以带槽位：['shop', 'avatarframe'] 或 [[id, rebindKey], ...]。
 *  返回 { ok, problems[], rows[] } —— rows 里每行是 mergedWiring 的原样读数，便于套件逐件报红时看清单。 */
export function mergedEntryCheck(ids, opts) {
    const list = Array.isArray(ids) ? ids : [ids];
    const rows = [];
    const problems = [];
    for (const item of list) {
        const id = Array.isArray(item) ? String(item[0]) : String(item);
        const rebindKey = Array.isArray(item) ? item[1] : (opts && opts.rebindKeyOf ? opts.rebindKeyOf(id) : undefined);
        const w = mergedWiring(id, { rebindKey });
        rows.push(w);
        for (const p of w.problems) problems.push(p);
    }
    return { ok: problems.length === 0, problems, rows };
}

export default { registeredIds, entryOf, holderOf, hostAppRel, hostHolds, mergedWiring, mergedEntryCheck, readRel, MERGED_FALLBACK_MARK, repoRoot };