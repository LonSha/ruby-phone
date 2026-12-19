/* ============================================================
 * tests/_mirror_tree.mjs — 镜像一棵树：容忍「瞬态文件在复制途中消失」[v3.23.0]
 * ------------------------------------------------------------
 * 为什么需要（**实测缺陷，不是推演**）：
 *   `fs.cpSync(src, dest, { recursive: true })` 对每个条目**先 lstat 再 copyDir**。
 *   若某个文件在「readdir 拿到名字」之后、「lstat」之前被别的东西删掉，就抛
 *       ENOENT: no such file or directory, lstat '<file>'
 *   而报错点指向一个用户从没听说过的临时文件名。实测栈（全量门禁 v3.23.0 首跑）：
 *       Error: ENOENT: ... lstat '.../tests/audit/.tmp_v315_probe_1790708298427.js'
 *         at getStats (node:internal/fs/cp/cp-sync:64:19)
 *         at copyDir (node:internal/fs/cp/cp-sync:176:9)
 *   肇事者是 `tests/system-v315.test.mjs` 的 N1 负控制：它**必须**往被快照的树里
 *   写一个探针文件再删掉（判据观测的就是「快照比对能抓到新增文件」），所以不能靠
 *   「让探针文件搬到仓外」来消 —— 它搬出 tests/audit/ 之后漂移就不在被快照的树里了。
 *
 * 这不是偶发环境抖动，而是一次真·竞态 —— 而且**可确定性复现**：
 *   `filter` 回调在 lstat **之前**被调用，所以在 filter 里把源文件删掉，下一次 lstat
 *   必抛 ENOENT（本仓实测：`RESULT=threw code=ENOENT sawB=true`）。
 *   该复现器被 `tests/system-v3230.test.mjs` 用作**真负控制**（破坏 copyTreeSafe
 *   的容忍分支 ⇒ 同款判据必须转红）。
 *
 * 为什么容忍是对的（而不是「吞错」）：
 *   · 镜像类测试要观察的是「门禁在退化输入上的行为」，**不是**「仓库在那一瞬间的
 *     文件集合」。为一条瞬态竞态让整个套件转红，是**把测量误差当成了测量结果**。
 *   · 被容忍的只是 ENOENT（且只重试有限次）。其它错误码立即抛出；重试耗尽仍抛出
 *     —— 真·持续失败必须看得见。对不存在的 src 调用会照样抛 ENOENT（三向自证之一）。
 *   · 受影响的树（含 tests/ 或 assets/）与那些瞬态文件无关：**差集为空才是正确结果**，
 *     一条无关的临时文件不该让它变成「红」。
 *
 * 用法（在 *.test.mjs 内）：
 *   import { copyTreeSafe } from './_mirror_tree.mjs';
 *   copyTreeSafe(ROOT, dir, { filter: (s) => !s.split(path.sep).includes('.git') });
 *   opts.filter 与 `fs.cpSync` 同义（返回 false 即跳过该条目）。
 *
 * 口径（可被机器复核）：**同一块代码只留一份**。这条纪律在本仓已有三个独立实现
 *（v314 的 cpWithRetry / v323 手写 copyTree 的 try-catch / v3171 裸 cpSync 无防护），
 * 第四个实现是「同一件事被写了四次、其中一次忘了」。故上收为本模块，全部镜像点引用它。
 * ============================================================ */
import fs from 'node:fs';
import path from 'node:path';
/* [R30] 被并 App 的清单从**真源**别名表推，不在测试里手抄第二份。 */
import { mergedChildrenOf } from '../config/app-merge-aliases.js';

/* 镜像树**默认排除**的目录（与 git 的交付面一致）。
 *   · `.git` / `node_modules`：不是交付物，且体量大；
 *   · `.sourcematerial`：`.gitignore` 内的源材料库（wuku / 世界书原始 json）。它在部分
 *     环境是 0600 且**不可 chmod**（proot 假 root、只读挂载），`fs.copyFileSync` 直接
 *     抛 EACCES —— 而本函数的纪律只容忍 ENOENT、其它错误码立刻抛，于是整族镜像门
 *     先炸在 copyfile 上，看起来像「判据坏了」。
 *     归入默认排除而不是逐文件手写：镜像类测试观测的是「门禁在退化输入上的行为」，
 *     **不是**「仓库那一瞬间的完整文件集合」；一份根本不在交付里、也不许被读的东西，
 *     不该参与这个观测。v4.214.0 把 v299 / v301 / v302 / v303 四处同源假红一次性收到这里。
 * 需要的调用方可继续传 `opts.filter`，两者取交集（排除集永远生效）。 */
const MIRROR_EXCLUDE = new Set(['.git', 'node_modules', '.sourcematerial']);

/** fs.cpSync 的瞬态容忍版：ENOENT 时清掉半成品重试，最多 4 次；其它错误立即抛。 */
export function copyTreeSafe(src, dest, opts = {}) {
    const userFilter = typeof opts.filter === 'function' ? opts.filter : null;
    const cpOpts = Object.assign({}, opts, {
        recursive: true,
        filter: (p) => {
            const segs = String(p).split(/[\\/]/);
            if (segs.some((seg) => MIRROR_EXCLUDE.has(seg))) return false;
            return userFilter ? Boolean(userFilter(p)) : true;
        },
    });
    let lastErr = null;
    for (let attempt = 1; attempt <= 4; attempt += 1) {
        try {
            fs.cpSync(src, dest, cpOpts);
            return;
        } catch (e) {
            if (e === null || typeof e !== 'object' || e.code !== 'ENOENT') throw e;
            lastErr = e;
            /* 首次可能只建了一半：清掉再试，否则残留会让下一次 copy 撞 EEXIST/ENOTEMPTY */
            try { fs.rmSync(dest, { recursive: true, force: true }); } catch (_e2) { /* 忽略 */ }
        }
    }
    throw lastErr;
}


/** 复制「面引擎的支撑树」（phone/、data/）。
 * 为什么必须单独一步：R29 起各 App 的 *-face.js 统一复用了 `phone/pass-face-kit.js`，
 *   而本仓那批负控制测试的副本树只拷 `config/` + `apps/`（当年够用），
 *   于是 `ERR_MODULE_NOT_FOUND: .../phone/pass-face-kit.js` —— 判据**根本没跑到**，
 *   报出来却像「破坏没反应」。副本树必须跟上真依赖，这一件收在这里，
 *   不再让 8 个测试各自手抄一遍（同一块代码只留一份）。 */
export function copyFaceSupportTrees(root, dir) {
    for (const seg of ['phone', 'data']) {
        const src = path.join(root, seg);
        if (fs.existsSync(src)) copyTreeSafe(src, path.join(dir, seg));
    }
}

/** 复制「宿主 App 合并进来的兄弟 App 目录」（R30 · 入口收敛）。
 * 为什么必须单独一步：R30 起**宿主 App 静态 import 了被并 App 的 *-app.js**
 *   （health ← uterus / caphealth / periodmath / needsim；
 *     memory ← sourcebook / playbook / recall / lexiscore / magazine；
 *     asset / weibo / phone 同理）。负控制副本树若只拷 `apps/<宿主>`，
 *   副本 import 立刻 `ERR_MODULE_NOT_FOUND: .../apps/sourcebook/sourcebook-app.js` ——
 *   判据**根本没跑到**，报出来却像「破坏没反应」（本仓同一支笔的第四次）。
 *   · 清单由真源 `config/app-merge-aliases.js` 的 `mergedChildrenOf(hostId)` 推，
 *     不在每个测试里手抄一份（抄了就一定会漏）；
 *   · 兄弟 App 的 *-face.js 复用 `phone/pass-face-kit.js`（它只依赖 config/num-gate.js，
 *     已在副本树里），故顺带补这一个文件，不搬整棵 phone/；
 *   · 返回实际复制到的 appId 数组 —— 调用方可断言非空（清单被清空要看得见）。
 */
export function copyMergedHostSiblings(root, dir, hostId) {
    const copied = [];
    for (const kid of mergedChildrenOf(hostId)) {
        const src = path.join(root, 'apps', kid);
        if (!fs.existsSync(src)) continue;
        copyTreeSafe(src, path.join(dir, 'apps', kid));
        copied.push(kid);
    }
    /* [R30 · 第 20~28 组] 宿主的**检索面**会静态 import 轻量元数据索引
     *   （`apps/memory/global-search-engine.js` → `../../data/cheat-index.js`）。
     *   副本树若只拷 `apps/`，那一句 import 会直接 ERR_MODULE_NOT_FOUND：
     *   判据没跑到，报出来却像「破坏没反应」（本仓同一支笔的第五次）。
     *   故这里按**被拷文件里真出现的 import** 补拷 `data/` 下对应的那几个文件 ——
     *   不搬整棵 data/（4.2MB，且大部分与会话数据无关）。 */
    const dataDir = path.join(dir, 'data');
    const wanted = [];
    const scanRoots = [path.join(dir, 'apps', hostId)].concat(copied.map((k) => path.join(dir, 'apps', k)));
    const walk = (d) => {
        let ents = [];
        try { ents = fs.readdirSync(d, { withFileTypes: true }); } catch (_e) { return; }
        for (const e of ents) {
            const p = path.join(d, e.name);
            if (e.isDirectory()) { walk(p); continue; }
            if (!/\.(js|mjs)$/.test(e.name)) continue;
            let src = '';
            try { src = fs.readFileSync(p, 'utf8'); } catch (_e) { continue; }
            for (const m of src.matchAll(/from '(?:\.\.\/)+data\/([A-Za-z0-9_./-]+)'/g)) wanted.push(m[1]);
        }
    };
    for (const r of scanRoots) walk(r);
    for (const rel of Array.from(new Set(wanted))) {
        const src = path.join(root, 'data', rel);
        if (!fs.existsSync(src)) continue;
        const dest = path.join(dataDir, rel);
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        try { fs.copyFileSync(src, dest); } catch (_e) { /* 单文件补拷失败：next */ }
    }
    const kit = path.join(root, 'phone', 'pass-face-kit.js');
    if (fs.existsSync(kit)) {
        const destKit = path.join(dir, 'phone', 'pass-face-kit.js');
fs.mkdirSync(path.dirname(destKit), { recursive: true });
        fs.copyFileSync(kit, destKit);
    }
    return copied;
}
