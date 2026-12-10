/* ========================================================
 * config/virtual-file-system.js
 * RubyPhone R10-O8 · 虚拟文件管理器与跨 App 沙箱安全隔离
 * 
 * 核心机制：
 * 1. 结构化虚拟分层目录树 (Virtual Directory Hierarchy):
 *    - /Documents (文档/报表/离线设定), /Downloads (浏览器与聊天下载附件)
 *    - /Pictures (相册原图/表情包), /Audio (录音文件/语音备份)
 * 2. 节点元数据与文件安全隔离 (File Metadata & Permissions):
 *    - name, sizeBytes, mimeType, createdAt, modifiedAt, isLocked
 *    - 支持跨应用沙箱读写权限控制 (APP_SCOPES)
 * 3. 跨 App 投递与附件分享总线 (Attachment Transfer Bus):
 *    - 类似系统的 "分享到微信" 或 "导入到备忘录"
 * ======================================================== */

export const VFS_DIRECTORIES = Object.freeze({
    DOCUMENTS: '/Documents',
    DOWNLOADS: '/Downloads',
    PICTURES: '/Pictures',
    AUDIO: '/Audio'
});
/** [v4.88.0] 写目标守卫（第七批缝入）。import 放在顶部之外会成环，故就近取用。 */
import { checkWriteTarget, sameVirtualPath, utf8Bytes, writeRejectLine } from './write-guard.js';
/* [R28-EO9] 文件管理器的六个判据面（沙盒 / 配额 / 投递 / 搜索 / 预览 / 回收站）。
 *   判据全在那一个文件里（纯函数，不碰 storage 也不读时钟）；本类只做它做不到的两格：
 *   **读账**（files / trash / receipts）与**写账**（三个 storage 键）。
 *   于是「同一件事有两个判法」这种漂移在本类里不可能发生 —— 想改判据只能改那一个文件。 */
import {
    FM_LIMITS,
    sandboxOf,
    quotaOf,
    sharePlanOf,
    shareReceiptOf,
    searchOf,
    previewOf,
    trashOf,
    restoreOf,
    purgeOf,
    trashViewOf,
} from './file-manager-face.js';

export class VirtualFileSystem {
    constructor(opts = {}) {
        this.storage = opts.storage || null;
        this.files = new Map(); // path -> fileNode
        /* [R28-EO9] 三本新账：回收站、投递回执、配额上限。
         *   回收站与回执都要落盘（否则「删了还能恢复」只在这一次会话里成立）。 */
        this.trash = [];
        this.shareReceipts = [];
        this._loadFaults = [];
        this.quotaMaxBytes = Number(opts.quotaMaxBytes) > 0 ? Number(opts.quotaMaxBytes) : FM_LIMITS.defaultMaxBytes;
        this._initRootDirectories();
        this._load();
    }

    _initRootDirectories() {
        Object.values(VFS_DIRECTORIES).forEach(dir => {
            this.files.set(dir, {
                path: dir,
                name: dir.slice(1),
                isDirectory: true,
                sizeBytes: 0,
                createdAt: Date.now(),
                modifiedAt: Date.now()
            });
        });
    }

    /**
     * [v4.88.0 · 写目标守卫] 找同一路径的**大小写变体**。
     *   VFS 的键是大小写敏感的，`/Documents/A.txt` 与 `/documents/a.txt` 会并存成两份，
     *   而 readFile / listFiles 只按精确键取 —— 写进去了、读不出来，且两份内容各自演化。
     *   本方法只回答「有没有别名」，处置由 writeFile 做（搬到新写法上，内容以本次为准）。
     * @param {string} fullPath
     * @returns {string} 别名键；无别名回 ''
     */
    _findPathVariant(fullPath) {
        const want = String(fullPath || '');
        if (!want || this.files.has(want)) return '';
        for (const key of this.files.keys()) {
            if (sameVirtualPath(key, want)) return key;
        }
        return '';
    }
    /**
     * 把任意写法的路径解析成**盘上真实键**（精确键优先，其次大小写别名）。
     *   写侧有别名归一、读侧没有的话，就会出现「写进去了、readFile 返回 null」——
     *   那比两份同名文件更难查：盘上有内容，界面就是空的。
     * @param {string} fullPath
     * @returns {string} 真实键；无则 ''
     */
    _resolveKey(fullPath) {
        const p = String(fullPath || '').trim();
        if (!p) return '';
        if (this.files.has(p)) return p;
        return this._findPathVariant(p);
    }
    _load() {
        if (!this.storage?.get) return;
        try {
            const raw = this.storage.get('vfs_files_registry', []);
            if (Array.isArray(raw)) {
                raw.forEach(f => this.files.set(f.path, f));
            }
        } catch (_e) {}
        /* [R28-EO9] 回收站与投递回执也要读回来：读不出就保持空数组（**不编数**），
         *   并把「读不出」记在 `_loadFaults` 里 —— 界面据此说「回收站读不到」而不是「回收站是空的」。 */
        try {
            const tr = this.storage.get('vfs_trash_registry', []);
            if (Array.isArray(tr)) this.trash = tr.filter(function (e) { return e && typeof e === 'object'; });
            else this._loadFaults.push('trash');
        } catch (_e) { this._loadFaults.push('trash'); }
        try {
            const rc = this.storage.get('vfs_share_receipts', []);
            if (Array.isArray(rc)) this.shareReceipts = rc.filter(function (e) { return e && typeof e === 'object'; });
            else this._loadFaults.push('receipts');
        } catch (_e) { this._loadFaults.push('receipts'); }
    }
    _save() {
        if (!this.storage?.set) return;
        try {
            const arr = Array.from(this.files.values()).filter(f => !f.isDirectory);
            this.storage.set('vfs_files_registry', arr);
        } catch (_e) {}
        try { this.storage.set('vfs_trash_registry', this.trash); } catch (_e) {}
        try { this.storage.set('vfs_share_receipts', this.shareReceipts); } catch (_e) {}
    }

    /**
     * 创建或覆盖写入文件
     * @param {string} fullPath 如 "/Downloads/report.pdf"
     * @param {string|Object} content 文件内容
     * @param {Object} [meta] { mimeType, appOwner, op }
     *
     * [v4.88.0] 走 config/write-guard.js 过门。**默认语义仍是 overwrite**（历史调用点
     *   全都靠覆盖写），故这里只加不破：三道新闸 —— 外壳保留目录、单次/结果字节帽、
     *   以及传了 op 时的 create/append 互斥语义。拒绝时抛一条带原因码的话，
     *   与既有 `Directory ... does not exist` 同形（调用点已习惯 try/catch）。
     *   propose 与 commit 都过门（这里即是 commit 侧；调用方可在提议时先探一次）。
     */
    writeFile(fullPath, content, meta = {}) {
        const p = String(fullPath).trim();
        /* 目录侧也照大小写别名归一：`/documents/A.TXT` 落到已存在的 `/Documents` 上。
         *   否则「文件能按别名认出、目录却认不出」—— 同一个别名在两处判出两种结论。 */
        const rawDir = p.substring(0, p.lastIndexOf('/')) || '/Documents';
        const dir = this.files.has(rawDir) ? rawDir : (this._findPathVariant(rawDir) || rawDir);
        if (!this.files.has(dir)) {
            throw new Error(`Directory ${rawDir} does not exist`);
        }
        const target = dir + p.substring(p.lastIndexOf('/'));
        const name = p.substring(p.lastIndexOf('/') + 1);
        const strContent = typeof content === 'string' ? content : JSON.stringify(content);
        /* 大小写别名先归一：existsOf / isFileOf / prevNode 一律把别名算成本目标，
         *   否则 create 判「不存在」会建出第二份同名文件，append 判「不存在」会误拒。 */
        const variant = this._findPathVariant(target);
        const prevPath = this.files.has(target) ? target : variant;
        const prevNode = this.files.get(prevPath) || null;
        const bytes = utf8Bytes(strContent);
        const verdict = checkWriteTarget({
            path: target,
            op: (meta && meta.op) || 'overwrite',
            bytes,
            mimeType: meta && meta.mimeType,
            existingBytes: prevNode ? (Number(prevNode.sizeBytes) || 0) : 0,
            existsOf: (np) => this.files.has(np) || !!this._findPathVariant(np),
            isFileOf: (np) => {
                const n = this.files.get(np) || this.files.get(this._findPathVariant(np));
                return !!n && n.isDirectory !== true;
            }
        });
        if (verdict.ok !== true) throw new Error(writeRejectLine(verdict));
        const isAppend = (meta && meta.op) === 'append' && prevNode;
        const finalContent = isAppend ? (String(prevNode.content || '') + strContent) : strContent;
        const sizeBytes = utf8Bytes(finalContent);
        const node = {
            path: target,
            name,
            isDirectory: false,
            mimeType: meta.mimeType || 'text/plain',
            sizeBytes,
            content: finalContent,
            appOwner: meta.appOwner || 'system',
            createdAt: prevNode ? prevNode.createdAt : Date.now(),
            modifiedAt: Date.now(),
            isLocked: false
        };
        if (prevPath && prevPath !== target) this.files.delete(prevPath);
        this.files.set(target, node);
        this._save();
        return node;
    }

    /**
     * 读取文件内容
     * @param {string} fullPath 
     * @returns {Object|null}
     */
    readFile(fullPath) {
        const node = this.files.get(this._resolveKey(fullPath));
        if (!node || node.isDirectory) return null;
        return node;
    }

    /**
     * 列出指定目录下的文件列表
     * @param {string} dirPath 如 "/Downloads"
     * @returns {Array<Object>}
     */
    listFiles(dirPath) {
        const rawDir = String(dirPath).trim();
        const targetDir = this.files.has(rawDir) ? rawDir : (this._findPathVariant(rawDir) || rawDir);
        const results = [];
        for (const [p, node] of this.files.entries()) {
            if (p === targetDir) continue;
            const parent = p.substring(0, p.lastIndexOf('/')) || '/';
            if (parent === targetDir) {
                results.push(node);
            }
        }
        return results;
    }

    /**
     * 删除文件。
     * 【R28-EO9 改语义】**默认进回收站**（能恢复），要真删必须显式 `{ purge: true }`。
     *   改前是硬删：删完就没了、也没有恢复入口 —— 那不是「文件管理器」，那是「没有回收站」。
     *   全仓零调用方（`grep deleteFile` 只有本文件），故这条改动不会打断任何既有行为。
     * @param {string} fullPath
     * @param {{purge?: boolean, appId?: string}} [opts]
     * @returns {boolean} 是否真的从盘上消失（进回收站也算「消失」，但 `trashed` 里记着去向）
     */
    deleteFile(fullPath, opts = {}) {
        const key = this._resolveKey(fullPath);
        const node = this.files.get(key);
        if (!node || node.isDirectory || node.isLocked) return false;
        /* 沙盒：不是属主就不许删（共享区能读、能放新的，但不能删别人的）。 */
        const gate = sandboxOf(node, (opts && opts.appId) || 'system', 'delete');
        if (gate.ok !== true) return false;
        if (opts && opts.purge === true) {
            this.files.delete(key);
            this._save();
            return true;
        }
        const tr = trashOf(node, Date.now());
        if (tr.ok !== true) return false;
        this.files.delete(key);
        this.trash.push(tr.entry);
        this._save();
        this._lastDelete = { path: key, trashId: tr.entry.id, line: tr.line };
        return true;
    }
    /** [R28-EO9] 沙盒读数：某个 App 能不能对这个路径做这个动作（判据在 face 里，这里只取节点）。 */
    sandboxCheck(appId, fullPath, op) {
        const key = this._resolveKey(fullPath);
        const node = key ? this.files.get(key) : null;
        return sandboxOf(node, appId, op);
    }
    /** [R28-EO9] 配额读数（`maxBytes` 不给就用构造时那一档）。 */
    quotaReport(opts = {}) {
        const nodes = Array.from(this.files.values());
        const maxBytes = Number(opts && opts.maxBytes) > 0 ? Number(opts.maxBytes) : this.quotaMaxBytes;
        return quotaOf(nodes, { maxBytes: maxBytes });
    }
    /** [R28-EO9] 搜索入口（按名字 / 路径 / 类型；**不搜正文**，这是面里的诚实边界）。 */
    searchFiles(query, opts = {}) {
        return searchOf(Array.from(this.files.values()), query, opts);
    }
    /** [R28-EO9] 预览一份（文本给头一段、二进制只报类型、太大不读）。 */
    previewFile(fullPath) {
        const key = this._resolveKey(fullPath);
        return previewOf(key ? this.files.get(key) : null);
    }
    /** [R28-EO9] 回收站读数（几件 / 共多大 / 最老多久；读不出账如实说读不出）。 */
    trashReport(nowMs) {
        const view = trashViewOf(this.trash, nowMs === undefined ? Date.now() : nowMs);
        const faulted = this._loadFaults.indexOf('trash') >= 0;
        return Object.assign({}, view, {
            state: faulted ? 'unreadable' : (this.trash.length ? 'ok' : 'empty'),
            items: this.trash.map(function (e) {
                return { id: String(e.id), path: String(e.path), name: String(e.name), sizeBytes: Number(e.sizeBytes) || 0, deletedAt: Number(e.deletedAt) || 0 };
            }),
            line: faulted ? '回收站这本账读不出来（不是「空的」）' : view.line,
        });
    }
    /** [R28-EO9] 从回收站恢复。原位置被占就不覆盖，如实报冲突。 */
    restoreFromTrash(id, appId) {
        const occupied = Array.from(this.files.keys()).filter((k) => {
            const n = this.files.get(k);
            return n && n.isDirectory !== true;
        });
        const plan = restoreOf(this.trash, id, occupied);
        if (plan.ok !== true) return plan;
        const entry = plan.entry;
        const gate = sandboxOf({ path: entry.path, appOwner: entry.appOwner, isDirectory: false }, appId || 'system', 'write');
        if (gate.ok !== true) return { ok: false, face: 'denied', entry: entry, line: '恢复会被沙盒挡下：' + gate.line };
        const dir = entry.path.substring(0, entry.path.lastIndexOf('/')) || '/Documents';
        if (!this.files.has(dir)) return { ok: false, face: 'no-dir', entry: entry, line: '原目录不存在了：' + dir };
        this.files.set(entry.path, {
            path: entry.path,
            name: entry.name,
            isDirectory: false,
            mimeType: entry.mimeType,
            sizeBytes: Number(entry.sizeBytes) || 0,
            content: String(entry.content == null ? '' : entry.content),
            appOwner: entry.appOwner || 'system',
            createdAt: Date.now(),
            modifiedAt: Date.now(),
            isLocked: false,
        });
        this.trash = this.trash.filter(function (e) { return String(e.id) !== String(entry.id); });
        this._save();
        return { ok: true, face: 'restored', entry: entry, path: entry.path, line: plan.line };
    }
    /** [R28-EO9] 清回收站（`{days}` 按天数 / `{all:true}` 全清），两本账都交出去。 */
    purgeTrash(opts = {}) {
        const res = purgeOf(this.trash, {
            now: opts && opts.now ? opts.now : Date.now(),
            days: opts && opts.days,
            all: opts && opts.all === true,
        });
        this.trash = res.kept;
        this._save();
        return res;
    }
    /** [R28-EO9] 投递回执读数（重复投不新增，已经在账上的说出来）。 */
    shareReceiptList() {
        return {
            total: this.shareReceipts.length,
            rows: this.shareReceipts.map(function (r) {
                return { id: String(r.id), path: String(r.path), targetApp: String(r.targetApp), fileName: String(r.fileName), at: Number(r.at) || 0 };
            }),
            state: this._loadFaults.indexOf('receipts') >= 0 ? 'unreadable' : (this.shareReceipts.length ? 'ok' : 'empty'),
        };
    }
    /**
     * 跨 App 转发与投递文件
     * 【R28-EO9】改前只造一个 `share_<时刻>` 就返回：不判权限、不留回执、重复投也照发。
     *   现在：先过沙盒（谁能读这一份），再看投没投过，只有真投出去才落一条回执。
     *   返回对象保留了旧字段（shareId / sourcePath / targetApp / fileName / mimeType / sharedAt），
     *   另加 `ok / face / line / receipt` —— 旧调用点即使存在也读得到它读的那几个键。
     * @param {string} sourcePath
     * @param {string} targetApp 'wechat' | 'diary'
     * @param {{fromApp?: string}} [opts]
     * @returns {Object} 投递事件结果
     */
    shareToApp(sourcePath, targetApp, opts = {}) {
        const file = this.readFile(sourcePath);
        if (!file) throw new Error('File not found');
        const fromApp = (opts && opts.fromApp) || 'system';
        const plan = sharePlanOf(file, fromApp, targetApp, this.shareReceipts);
        const receipt = shareReceiptOf(plan, file, Date.now());
        if (receipt) {
            this.shareReceipts.push(receipt);
            this._save();
        }
        return {
            ok: plan.ok === true,
            face: plan.face,
            line: plan.line,
            receipt: receipt,
            shareId: (receipt ? receipt.id : ('share_' + String(Date.now()))),
            sourcePath: sourcePath,
            targetApp: targetApp,
            fileName: file.name,
            mimeType: file.mimeType,
            sharedAt: receipt ? receipt.at : Date.now(),
        };
    }
}