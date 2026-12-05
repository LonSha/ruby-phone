/* ========================================================
 *  RubyPhone — SillyTavern 虚拟智能手机 UI
 *  作者 (Author): LonSha
 *
 * 本仓为独立实现（Zero-Database Architecture），不含任何第三方未授权代码。
 * 对外显示名统一为 RubyPhone。
 *
 * 版权 (c) 2026 LonSha。采 MIT 许可。
 * ======================================================== */
// ========================================
// 📔 日记数据引擎 - 存储与AI调用
// ========================================
import { applyPhoneTagFilter } from '../../config/tag-filter.js';
/* [v3.24.0 · L0-1] 封面画框：内置素材按 **key** 存取，键→URL 的解析只在取数口一处。
 *   本文件只做**白名单校验**（用 galleryFrameUrl 判 key 是否在册），不自己拼路径。 */
import { galleryFrameUrl } from '../../config/l0-assets.js';
/* [v3.10.0 · G-3] 日记侧接干跑取数：让「这一天真正生效的设定」也进日记请求。
 *   刻意**不新建取数实现** —— 与 worldpulse 共用 `config/worldbook-dryrun.js` 同一份
 *   （同一口径只许一份实现；本仓第九道门对「同一口径抄 N 份」有常驻判据）。 */
import * as DR from '../../config/worldbook-dryrun.js';
/* [v3.18.0 · R-O4] 「楼层区段正文」收集循环与跨 App 一致性块收敛到同一份实现 */
import { collectRecentChat, contextFaces, consistencyBlock } from '../../config/context-compose.js';
/* [v3.58.0 · 计划 O4] 会话世代栅栏：生图是**在飞请求**，回信可能晚于会话切换。
 *   令牌在**出发那一刻**记（不是回来时记 —— 回来时取到的是「现在」，
 *   判当前必然恒真，栅栏等于没建），写回前问一句「还是那段会话吗」。 */
import { captureSessionToken, guardSessionWrite } from '../../config/session-gate.js';
/* [v4.104.0 · R13-O8] 删除先落回收站。**唯一软删实现**在 config/recycle-bin.js ——
 *   本文件不再自己写一份「先存起来再删」（那种写法会让「回收站行为」按 App 分成几套）。
 *   恢复后条目 id **逐字原样**回来，故日记配图键 bg_<id> / lh_<id> 的引用不会断成孤儿。
 */
import * as recycleBin from '../../config/recycle-bin.js';
/* [v4.106.0 · R13-O4] 两个钟的唯一取数口：日记此前**只有墙钟**（`createdAt = Date.now()`），
 *   于是「这篇日记写在剧情里的哪一天」只能从正文那行日期反解。本版补剧情轨 `storyAt`。 */
import { stampPair } from '../../config/time-source.js';
/* [P4-6] 心情趋势：写日记那一刻落一份主调快照。
 *   快照只从真引擎取（取不到就不写），**不拿今天的情绪回填历史** —— 那是编。 */
import { moodSnapshotOf } from '../../config/mood-trend.js';

export class DiaryData {
    constructor(storage) {
        this.storage = storage;
        this._entries = null;
        this._settings = null;
        this.stopBatch = false; // 分批停止标志
        /* [v4.104.0 · R13-O8] 向回收站登记「怎么把一条日记写回去」。
         *   用注册表而不是让 config 反向 import 本文件：依赖方向只能是 apps → config。
         *   恢复 = 放回原位（meta.index 在册就用它，否则追加到末尾）+ 把配图键补回去。
         *   **id 不改**：payload 就是删除前那个对象，recycle-bin 还会再核对一次 id 没漂移。 */
        recycleBin.registerRestorer('diary', (payload, meta) => this._restoreEntryFromBin(payload, meta));
        /* [v4.121.0 · R14-O6] 向回收站登记「这条真被销毁时怎么清它的附件」。
         *   治的欠债：删除时 `_hardDeleteEntry` 会当场把照片文件与页面背景**物理删掉**，
         *   而回收站只存路径字符串 ⇒ 恢复后条目回来了、图没了（坏图）。
         *   故删除时只把路径记进 meta.pendingFiles，物理删除推迟到条目被真销毁
         *   （彻底删除 / 清空 / FIFO 淘汰）的那一刻，由这里统一接手。 */
        recycleBin.registerPurger('diary', (payload, meta) => this._purgeEntryFilesFromBin(payload, meta));
    }

    /**
     * [v4.121.0 · R14-O6] 处置器：条目**再也回不来**时清它的附件。
     *   路径来源有两处，都要收：
     *   · `payload.photos[].imageUrl` —— 正文里贴的照片；
     *   · `meta.pendingFiles` —— 删除时另记的（页面背景 bg_<id> 这类**不在 payload 里**
     *     的关联资源；它的值原本存在 settings，payload 只带得到正文）。
     *   刻意不做「文件还在不在」的探测：`deleteManagedBackgroundByPath` 自己会对
     *   不存在的路径返回 `attempted:false`，重复调无副作用。
     */
    _purgeEntryFilesFromBin(payload, meta) {
        const paths = [];
        for (const photo of (Array.isArray(payload?.photos) ? payload.photos : [])) {
            const p = this._normalizeManagedDiaryImagePath(photo?.imageUrl);
            if (p) paths.push(p);
        }
        const pending = Array.isArray(meta?.pendingFiles) ? meta.pendingFiles : [];
        for (const raw of pending) {
            const p = this._normalizeManagedDiaryImagePath(raw);
            if (p) paths.push(p);
        }
        if (paths.length === 0) return;
        /* 这里**不带** skipIfReferenced：能走到处置器说明这条已经不在回收站里了，
         *   它的照片路径只可能还被同一条日记引用 —— 而那条日记已经没了。 */
        this._cleanupManagedDiaryImages(paths, { skipIfReferenced: false });
    }

    /**
     * [v4.104.0 · R13-O8] 回收站写回口。刻意不复用 deleteEntry —— 恢复不是「删除的反向调用」，
     *   它只需要两件事：把条目放回去、把关联的配图键补回去。
     *   meta 可能为 null（旧记录 / 存档被清）：此时追加到末尾，**不报失败** ——
     *   位置丢了还能恢复内容，位置丢了就判失败等于「因为排序信息没了所以不让你恢复」。
     */
    _restoreEntryFromBin(payload, meta) {
        if (!payload || typeof payload !== 'object') return false;
        const id = String(payload.id || '').trim();
        if (!id) return false;
        const entries = this.getEntries();
        const exist = entries.find(e => String(e?.id || '') === id);
        if (exist) {
            /* [v4.121.0 · R14-O6] 同 id 已存在：区分「幂等重放」与「真冲突」。
             *   幂等重放（内容逐字相同）⇒ 只补配图键、回 true —— 这是原注释说的
             *   「防同一条被恢复两次出现两份」。
             *   真冲突（用户后来又建了同 id 的条目、内容不同）⇒ 回冲突标记。
             *   此前一律回 true，上层会把回收站条目摘掉并说「已恢复」，
             *   用户删掉的原件就此永久消失且无任何提示（实测过的静默丢数据）。 */
            if (!recycleBin.samePayload(exist, payload)) return recycleBin.restoreConflict();
        } else {
            const at = Number(meta && meta.index);
            if (Number.isFinite(at) && at >= 0 && at <= entries.length) entries.splice(at, 0, payload);
            else entries.push(payload);
            this.saveEntries();
        }
        const extras = (meta && meta.extras && typeof meta.extras === 'object') ? meta.extras : null;
        if (extras) {
            const settings = this.getSettings();
            let touched = false;
            for (const k of Object.keys(extras)) {
                if (extras[k] == null) continue;
                settings[k] = extras[k];
                touched = true;
            }
            if (touched) this.saveSettings();
        }
        return true;
    }

    // ==================== 数据读写 ====================

    getEntries() {
        if (!this._entries) {
            const saved = this.storage.get('diary_entries', null);
            if (saved) {
                try {
                    this._entries = typeof saved === 'string' ? JSON.parse(saved) : saved;
                } catch (e) {
                    console.error('[DiaryData] 解析日记条目失败:', e);
                    this._entries = [];
                }
            } else {
                this._entries = [];
            }
            if (this._normalizeDiaryAuthorMetadata(this._entries)) {
                this.saveEntries();
            }
        }
        return this._entries;
    }

    saveEntries() {
        this.storage.set('diary_entries', JSON.stringify(this._entries || []));
    }

    _normalizeDiaryAuthorMetadata(entries = []) {
        if (!Array.isArray(entries)) return false;
        let changed = false;
        entries.forEach(entry => {
            if (!entry || typeof entry !== 'object') return;
            const author = String(entry.author || this._extractAuthorFromContent(entry.content)).trim();
            if (author && entry.author !== author) {
                entry.author = author;
                changed = true;
            }
            if (!author || !Array.isArray(entry.photos)) return;
            entry.photos.forEach(photo => {
                if (!photo || typeof photo !== 'object') return;
                if (photo.author) return;
                photo.author = author;
                changed = true;
            });
        });
        return changed;
    }

    getSettings() {
        if (!this._settings) {
            const saved = this.storage.get('diary_settings', null);
            if (saved) {
                try {
                    this._settings = typeof saved === 'string' ? JSON.parse(saved) : saved;
                } catch (e) {
                    this._settings = {};
                }
            } else {
                this._settings = {};
            }
        }
        return this._settings;
    }

    saveSettings() {
        this.storage.set('diary_settings', JSON.stringify(this._settings || {}));
    }

   // ==================== 背景图管理 ====================

    // 🔥 核心魔法：将 base64 图片转换为实体文件并上传到酒馆的 backgrounds 文件夹
    async _uploadImageToServer(base64, type) {
        if (!base64 || !base64.startsWith('data:image')) return base64; // 如果已经是链接则跳过
        try {
            const uploadedUrl = await window.VirtualPhone?.imageManager?.uploadDataUrl?.(base64, `diary_${type}`);
            if (!uploadedUrl) throw new Error('图片上传管理器未初始化');
            return uploadedUrl;
        } catch (e) {
            console.error('[Diary] 上传图片到服务器文件夹失败:', e);
            throw e instanceof Error ? e : new Error('上传失败');
        }
    }

    getPageBg(entryId) {
        const settings = this.getSettings();
        return settings[`bg_${entryId}`] || null;
    }

    async setPageBg(entryId, base64) {
        const settings = this.getSettings();
        const oldUrl = String(settings[`bg_${entryId}`] || '').trim();
        let nextUrl = '';
        if (base64) {
            nextUrl = await this._uploadImageToServer(base64, `page_${entryId}`);
            settings[`bg_${entryId}`] = nextUrl;
        } else {
            delete settings[`bg_${entryId}`];
        }
        this.saveSettings();
        this._cleanupReplacedDiaryImage(oldUrl, nextUrl);
    }

    getGlobalBg() {
        // 优先读取服务器存储的路径，如果没有则兼容读取旧版的本地缓存防止丢失
        return this.storage.get('global_diary_bg_global') || localStorage.getItem('diary_shared_bg_global') || null;
    }

    async setGlobalBg(base64) {
        const oldUrl = String(this.storage.get('global_diary_bg_global') || '').trim();
        let nextUrl = '';
        if (base64) {
            nextUrl = await this._uploadImageToServer(base64, 'global');
            // 使用 storage.set 会存入酒馆服务器的 settings.json 中，突破浏览器限制
            this.storage.set('global_diary_bg_global', nextUrl);
        } else {
            this.storage.remove('global_diary_bg_global');
        }
        this._cleanupReplacedDiaryImage(oldUrl, nextUrl);
    }

    getCoverBg() {
        return this.storage.get('global_diary_bg_cover') || localStorage.getItem('diary_shared_bg_cover') || null;
    }

    async setCoverBg(base64) {
        const oldUrl = String(this.storage.get('global_diary_bg_cover') || '').trim();
        let nextUrl = '';
        if (base64) {
            nextUrl = await this._uploadImageToServer(base64, 'cover');
            this.storage.set('global_diary_bg_cover', nextUrl);
        } else {
            this.storage.remove('global_diary_bg_cover');
        }
        this._cleanupReplacedDiaryImage(oldUrl, nextUrl);
    }

    /* [v3.24.0 · L0-1] 封面画框（内置 26 套 L0 素材）。
     *   存的是 **key** 不是 URL：素材哪天从 assets/ 里删掉，
     *   读回时白名单校验会把它判成 ''（界面回落为无画框），而不会指向一条 404。
     *   storage 走 `global_diary_cover_frame`（全局：与封面背景图同族，跨会话共享）。 */
    getCoverFrame() {
        const key = String(this.storage.get('global_diary_cover_frame') || '').trim();
        return galleryFrameUrl(key) ? key : '';
    }

    async setCoverFrame(key) {
        const next = galleryFrameUrl(String(key || '').trim()) ? String(key).trim() : '';
        if (next) this.storage.set('global_diary_cover_frame', next);
        else this.storage.remove('global_diary_cover_frame');
    }

    getTocBg() {
        return this.storage.get('global_diary_bg_toc') || localStorage.getItem('diary_shared_bg_toc') || null;
    }

    async setTocBg(base64) {
        const oldUrl = String(this.storage.get('global_diary_bg_toc') || '').trim();
        let nextUrl = '';
        if (base64) {
            nextUrl = await this._uploadImageToServer(base64, 'toc');
            this.storage.set('global_diary_bg_toc', nextUrl);
        } else {
            this.storage.remove('global_diary_bg_toc');
        }
        this._cleanupReplacedDiaryImage(oldUrl, nextUrl);
    }

    async resetDefaultBackgrounds() {
        const bgKeys = [
            ['global_diary_bg_cover', 'diary_shared_bg_cover'],
            ['global_diary_bg_toc', 'diary_shared_bg_toc'],
            ['global_diary_bg_global', 'diary_shared_bg_global']
        ];
        const managedImages = [];

        bgKeys.forEach(([storageKey, legacyKey]) => {
            managedImages.push(this.storage.get(storageKey));
            try {
                managedImages.push(localStorage.getItem(legacyKey));
            } catch (e) { }
        });

        await Promise.all(bgKeys.map(async ([storageKey, legacyKey]) => {
            await this.storage.remove(storageKey);
            try {
                localStorage.removeItem(legacyKey);
            } catch (e) { }
        }));

        const cleanupPaths = [...new Set(managedImages
            .map(path => this._normalizeManagedDiaryImagePath(path))
            .filter(Boolean))];

        return {
            cleanupCount: cleanupPaths.length,
            cleanup: () => this._cleanupManagedDiaryImages(cleanupPaths)
        };
    }

    // ==================== 行间距 ====================

    getPageLineHeight(entryId) {
        const settings = this.getSettings();
        return settings[`lh_${entryId}`] || this.getGlobalLineHeight();
    }

    setPageLineHeight(entryId, value) {
        const settings = this.getSettings();
        settings[`lh_${entryId}`] = value;
        this.saveSettings();
    }

    getGlobalLineHeight() {
        const settings = this.getSettings();
        return settings.globalLineHeight || 2;
    }

    setGlobalLineHeight(value) {
        const settings = this.getSettings();
        settings.globalLineHeight = value;
        this.saveSettings();
    }

    // ==================== 字体大小 ====================

    getGlobalFontSize() {
        const settings = this.getSettings();
        return settings.globalFontSize || 15;
    }

    setGlobalFontSize(value) {
        const settings = this.getSettings();
        settings.globalFontSize = value;
        this.saveSettings();
    }

    // ==================== 自动写日记设置（当前聊天独立） ====================

    getAutoSettings() {
        const saved = this.storage.get('diary_auto_settings', null);
        let settings = {};
        if (saved) {
            try {
                settings = typeof saved === 'string' ? JSON.parse(saved) : saved;
            } catch (e) {
                settings = {};
            }
        }

        if (!settings || typeof settings !== 'object') settings = {};

        return {
            autoEnabled: settings.autoEnabled === true,
            autoFloor: Math.max(10, Math.min(9999, parseInt(settings.autoFloor, 10) || 50)),
            batchMode: settings.batchMode !== false
        };
    }

    setAutoSettings(patch = {}) {
        const current = this.getAutoSettings();
        const next = {
            ...current,
            ...patch
        };

        next.autoEnabled = next.autoEnabled === true;
        next.autoFloor = Math.max(10, Math.min(9999, parseInt(next.autoFloor, 10) || 50));
        next.batchMode = next.batchMode !== false;

        this.storage.set('diary_auto_settings', JSON.stringify(next));
        this._flushChatScopedSettings();
        return next;
    }

    // ==================== 条目管理 ====================

    addEntry(entry) {
        const entries = this.getEntries();
        /* [v4.106.0 · R13-O4] 日记此前**只有墙钟**：`createdAt = Date.now()`，于是「这篇日记
         *   写在剧情里的哪一天」只能从正文里那行 `2044年10月28日` 反解（`_dateToTimestamp`），
         *   正文没写日期就等于不知道。本版补剧情轨 `storyAt`：
         *   · `storyAt` = 正文日期（若有，取当天 12:00 与既有排法一致）→ 否则剧情钟当下；
         *   · `createdAt` / id 仍是墙钟（排序稳定性与 id 唯一性，剧情回拨不许让它倒退）。
         *   `id` 用墙钟也是纪律：日记配图键 `bg_<id>` / `lh_<id>` 依赖它，若改用剧情钟，
         *   同一剧情日连写两篇会撞 id。 */
        const stamp = stampPair(typeof window === 'undefined' ? null : window);
        entry.id = entry.id || stamp.wallAt.toString(36) + Math.random().toString(36).slice(2, 6);
        entry.createdAt = entry.createdAt || stamp.wallAt;
        if (entry.storyAt === undefined || entry.storyAt === null) {
            /* 口径：**剧情钟优先，正文日期只在读不到剧情钟时兜底**。
             * 为什么不反过来（正文日期看起来更「贴近内容」）：验收线要求「同一时刻造的
             *   消息 / 照片 / 日程 / 日记，四者读回的 ts 逐位相等」。正文日期只能反解到
             *   当天 12:00（`_dateToTimestamp`），若以它为准，同一时刻写的日记必然与
             *   消息差几小时 —— 差几小时不报错，但「这四个 App 说的是同一个时刻」就不成立了。
             * 正文日期仍然有用：它是**日期**（哪天写的），`entry.date` 一个字没动。 */
            const fromText = this._dateToTimestamp(entry.date || entry.content);
            entry.storyAt = stamp.storyAt !== null ? stamp.storyAt : (fromText > 0 ? fromText : null);
        }
        const author = String(entry.author || this._extractAuthorFromContent(entry.content)).trim();
        if (author) entry.author = author;
        entry.photos = this.mergeEntryPhotos(entry.photos, this.extractPhotoPrompts(entry.content, { author }).photos);
        /* [P4-6] 落一份「写这篇时的心情快照」：趋势只能从真快照长出来。
         *   引擎没初始化就不写这个字段（`mood` 缺席 = 「没记心情」，
         *   与「记了一个中性值」在趋势里是两句不同的话）。 */
        if (!entry.mood) entry.mood = this._currentMoodSnapshot();
        entries.push(entry);
        this.saveEntries();
        return entry;
    }

    /**
     * [P4-6] 当前心情主调快照（唯一取数口：drives 引擎状态在 chatMetadata 里）。
     *   取不到 / 引擎未初始化 / 15 维一个数都没有 ⇒ null（**不返回「平静」**）。
     */
    _currentMoodSnapshot() {
        try {
            const ctx = this.storage?.getContext?.();
            const state = ctx?.chatMetadata?.['st_virtual_phone_drives']?.state;
            return moodSnapshotOf(state);
        } catch (_e) {
            return null;
        }
    }

    createManualEntry(content, meta = {}) {
        const normalized = String(content || '').replace(/\r\n/g, '\n').trim();
        if (!normalized) throw new Error('日记内容不能为空');
        const author = String(meta.author || this._extractAuthorFromContent(normalized)).trim();

        return this.addEntry({
            content: normalized,
            title: meta.title || this._extractTitleFromContent(normalized),
            date: meta.date || this._extractDateFromContent(normalized),
            author,
            photos: Array.isArray(meta.photos) ? meta.photos : this.extractPhotoPrompts(normalized, { author }).photos,
            startIndex: Number.isFinite(meta.startIndex) ? meta.startIndex : null,
            endIndex: Number.isFinite(meta.endIndex) ? meta.endIndex : null,
            imported: !!meta.imported,
            manual: meta.manual !== false,
            /* [v4.106.0 · R13-O4] 这里不写 `|| Date.now()`：`addEntry` 就是唯一的落点
             *   （它会按「正文日期 → 剧情钟当下」补齐 `storyAt`，并按墙钟补 id / createdAt）。
             *   在调用点再兜一次墙钟，等于让「这条日记属于哪一刻」有两处说法。 */
            createdAt: meta.createdAt
        });
    }

    importEntriesFromText(rawText) {
        const diaries = this.parseImportedDiaries(rawText);
        if (diaries.length === 0) return [];

        const now = stampPair(typeof window === 'undefined' ? null : window).wallAt;
        return diaries.map((diary, index) => this.createManualEntry(diary.content, {
            title: diary.title,
            date: diary.date,
            author: diary.author,
            imported: true,
            /* 导入批次必须保持**输入顺序**：同一正文日期的一串日记若时间戳相同，
             *   列表顺序会由排序的稳定性碰运气。故用墙钟基点 + 序号（机器用途，属墙钟）。 */
            createdAt: (this._dateToTimestamp(diary.date || diary.content) || now) + index
        }));
    }

    deleteEntry(entryId) {
        const entries = this.getEntries();
        const idx = entries.findIndex(e => e.id === entryId);
        if (idx !== -1) {
            const entry = entries[idx];
            /* [v4.104.0 · R13-O8] 先落回收站、再真删。meta 里带「原位置 + 两个配图键」：
             *   位置决定恢复后条目排回哪一行；配图键（bg_/lh_）在下面 _hardDeleteEntry 里会被
             *   一并清掉，不存进回收站的话「恢复了日记但页面背景没了」—— 那种半恢复比不恢复更难懂。 */
            const settings = this.getSettings();
            return recycleBin.softDelete(this.storage, {
                app: 'diary',
                kind: 'entry',
                id: String(entry?.id || entryId),
                label: String(entry?.date || entry?.content || '').replace(/\s+/g, ' ').slice(0, 40),
                payload: entry,
                meta: {
                    index: idx,
                    extras: {
                        [`bg_${entry?.id || entryId}`]: settings[`bg_${entry?.id || entryId}`] ?? null,
                        [`lh_${entry?.id || entryId}`]: settings[`lh_${entry?.id || entryId}`] ?? null
                    },
                    /* [v4.121.0 · R14-O6] 待清附件路径：**只记路径、不动文件**。
                     *   实测过的缺陷：`_hardDeleteEntry` 原本会当场 `deleteManagedBackgroundByPath`
                     *   把这张图和页面背景物理删掉，而回收站里只有路径字符串 ⇒ 恢复后
                     *   条目回来了、设置键也回来了、图是坏的。故物理删除推迟到
                     *   `registerPurger('diary', …)` 被调用的那一刻（彻底删除 / 清空 / FIFO 淘汰）。
                     *   这里记的必须与 `_purgeEntryFilesFromBin` 能读到的一致，两处口径同一份。 */
                    pendingFiles: this._collectEntryManagedFiles(entry, entryId)
                },
                hard: () => this._hardDeleteEntry(entryId)
            }).ok === true;
        }
        return false;
    }

    /** 真正的删除（原 deleteEntry 的体内逻辑，[v4.104.0] 抽出供软删回调调用）
     *   【v4.121.0 · R14-O6 改动】不再物理删图 —— 只摘业务数据。原因见 registerPurger 注释：
     *   此时条目还躺在回收站里，图一旦删掉就无法恢复。清理由处置器负责。
     *   ★ 这条改动的前提是「删除一定先经过 softDelete」。若回收站开关关着 /
     *   写盘失败 / payload 超限，softDelete 会直接调 hard 而**不留回收站条目** ——
     *   那种情况下图确实该删。故这里仍然删图，只是删的是**同一批路径**，
     *   由 `_cleanupManagedDiaryImages` 决定（它在没有 imageManager 时什么也不做）。
     *   判定依据是「回收站里有没有这条」：有 ⇒ 推迟，没有 ⇒ 立刻删。 */
    _hardDeleteEntry(entryId) {
        const entries = this.getEntries();
        const idx = entries.findIndex(e => e.id === entryId);
        if (idx === -1) return false;
        const entry = entries[idx];
        const managedImages = this._collectEntryManagedFiles(entry, entryId);
        entries.splice(idx, 1);
        this.saveEntries();
        const settings = this.getSettings();
        delete settings[`bg_${entryId}`];
        delete settings[`lh_${entryId}`];
        this.saveSettings();
        /* [v4.121.0 · R14-O6] 只在这条**没进回收站**时才当场删附件。
         *   推迟的理由：`softDelete` 先写盘回收站再调 hard，所以「hard 被调用时
         *   回收站里有没有这一条」正好等价于「它还能不能恢复」。 */
        if (!this._isInBin(entryId)) this._cleanupManagedDiaryImages(managedImages);
        return true;
    }

    /**
     * [v4.121.0 · R14-O6] 这条日记此刻是否躺在回收站里（决定附件能不能当场删）。
     *   只读一次 `listBin`，不逐条比 payload —— 比 app/kind/id 三项即可，
     *   `binId` 的构成（app:kind:时间戳:序位）不参与判断。
     */
    _isInBin(entryId) {
        const set = this._binMemberIds();
        /* [v4.121.0 · R14-O6] 判不出来（null）时按「在回收站里」处理 ⇒ 调用方推迟清理。
         *   宁可留文件（代价是占空间），不可删错（代价是坏图且不可逆）。 */
        if (!set) return true;
        return set.has(String(entryId || '').trim());
    }

    /**
     * [v4.121.0 · R14-O6] 回收站里当前有哪些日记条目 id（一次读，供批量判断）。
     *   批量删除可能几十上百条，逐条 `listBin` 会把整个回收站 JSON.parse 上百次。
     *   读失败时返回**空 Set** 语义上不对 —— 那会让调用方误判「都不在回收站里」
     *   于是立刻删附件（不可逆）。故这里改成返回 `null` 表示「判不出来」，
     *   调用方按 null 一律**推迟**清理（宁可留文件，不可删错）。
     */
    _binMemberIds() {
        try {
            return new Set(recycleBin.listBin(this.storage, { app: 'diary' })
                .filter(row => String(row?.kind || '') === 'entry')
                .map(row => String(row?.id || '')));
        } catch (_e) {
            return null;
        }
    }

    /**
     * [v4.121.0 · R14-O6] 一条日记牵扯的全部受管附件路径（**唯一口径**）。
     *   · 正文照片 `photos[].imageUrl`
     *   · 页面背景 `getPageBg(id)`（存在 settings 里，不在 payload 里）
     *   删除侧（记 pendingFiles）与处置侧（真删文件）都调这一个，防两处口径漂移。
     */
    _collectEntryManagedFiles(entry, entryId) {
        const paths = [...this._collectManagedDiaryImagesFromEntry(entry)];
        const bg = this.getPageBg(entryId || entry?.id);
        if (bg) paths.push(bg);
        return [...new Set(paths.map(p => this._normalizeManagedDiaryImagePath(p)).filter(Boolean))];
    }

    deleteEntries(entryIds = []) {
        const ids = new Set(
            (Array.isArray(entryIds) ? entryIds : [])
                .map(id => String(id || '').trim())
                .filter(Boolean)
        );
        if (ids.size === 0) return 0;

        const entries = this.getEntries();
        const deletedEntries = entries.filter(entry => ids.has(String(entry?.id || '')));
        /* [v4.104.0 · R13-O8] 批量删除逐条进回收站（不是整批一条）。理由：批量删的
         *   本质仍是「删了 N 条」，用户可能只想恢复其中一条 —— 整批记成一条记录，
         *   恢复就等于把不想要的那几条也一起放回来了。hard 在这里是空操作：
         *   真正的批量摘除紧接在下面做一次（一次 saveEntries，不是 N 次）。 */
        const settingsForBin = this.getSettings();
        recycleBin.softDeleteMany(this.storage, deletedEntries.map(entry => {
            const entryId = String(entry?.id || '');
            return {
                app: 'diary',
                kind: 'entry',
                id: entryId,
                label: String(entry?.date || entry?.content || '').replace(/\s+/g, ' ').slice(0, 40),
                payload: entry,
                meta: {
                    index: entries.indexOf(entry),
                    extras: {
                        [`bg_${entryId}`]: settingsForBin[`bg_${entryId}`] ?? null,
                        [`lh_${entryId}`]: settingsForBin[`lh_${entryId}`] ?? null
                    },
                    /* [v4.121.0 · R14-O6] 同 deleteEntry：只记路径、不删文件 */
                    pendingFiles: this._collectEntryManagedFiles(entry, entryId)
                },
                hard: () => {}
            };
        }).filter(x => x.id));
        const before = entries.length;
        this._entries = entries.filter(entry => !ids.has(String(entry?.id || '')));
        const deletedCount = before - this._entries.length;
        if (deletedCount <= 0) return 0;

        this.saveEntries();
        const settings = this.getSettings();
        ids.forEach(entryId => {
            delete settings[`bg_${entryId}`];
            delete settings[`lh_${entryId}`];
        });
        this.saveSettings();
        /* [v4.121.0 · R14-O6] 只清「没进回收站」的那几条的附件。
         *   批量里可能有一部分因超限/写盘失败没留住 —— 那些必须当场删，
         *   留住的那些等处置器。故逐条问 `_isInBin`，不整批一刀切。 */
        const keptOut = deletedEntries
            .filter(entry => !this._isInBin(entry?.id))
            .flatMap(entry => this._collectEntryManagedFiles(entry, entry?.id));
        if (keptOut.length > 0) this._cleanupManagedDiaryImages(keptOut);
        return deletedCount;
    }

    clearAllEntries() {
        const entries = this.getEntries();
        const settings = this.getSettings();
        /* [v4.104.0 · R13-O8] 一键清空同样进回收站。不接的话本项会自相矛盾：
         *   逐条删能捞回来、点「清空全部」却全没了 —— 而清空恰恰是**最容易误触**的那个动作
         *   （一次点击 = 几十条）。
         *   ★ 诚实边界：回收站上限 200 条（先进先出，保新弃旧），所以清空 500 条时只有
         *     最后 200 条能回来。这不是实现偷懒，而是「有界账本」的另一面 ——
         *     上限存在的理由是防回收站本身把存档撑爆；这里如实写出来，不让它变成静默行为。 */
        if (entries.length > 0) {
            recycleBin.softDeleteMany(this.storage, entries.map(entry => {
                const entryId = String(entry?.id || '');
                return {
                    app: 'diary',
                    kind: 'entry',
                    id: entryId,
                    label: String(entry?.date || entry?.content || '').replace(/\s+/g, ' ').slice(0, 40),
                    payload: entry,
                    meta: {
                        index: entries.indexOf(entry),
                        extras: {
                            [`bg_${entryId}`]: settings[`bg_${entryId}`] ?? null,
                            [`lh_${entryId}`]: settings[`lh_${entryId}`] ?? null
                        },
                        /* [v4.121.0 · R14-O6] 同 deleteEntry：只记路径、不删文件 */
                        pendingFiles: this._collectEntryManagedFiles(entry, entryId)
                    },
                    hard: () => {}
                };
            }).filter(x => x.id));
        }
        /* [v4.121.0 · R14-O6] 清空后仍留在盘上的附件只有两种来源：
         *   ① 没进回收站的条目（超限/开关关/写盘失败）—— 必须当场删；
         *   ② 目录里没有对应条目、只剩 bg_ 键的孤儿背景 —— 这些从来没机会
         *      进回收站（回收站按条目记账），不删就永远没人认领。
         *   进得去回收站的那些，等处置器。 */
        const orphanBgs = Object.entries(settings)
            .filter(([key]) => String(key || '').startsWith('bg_'))
            /* [v4.121.0 · R14-O6] 只收**真孤儿**：键后缀对应的 id 不在本次清空的条目里，
             *   也不在回收站里 —— 那种「没有条目、只剩一个背景键」的残留，
             *   从来没有任何条目能把它带进回收站（回收站按条目记账）。
             *   ★ 不过滤掉的话，把还在回收站里的条目的背景图当孤儿删掉，
             *   等于刚修的缺陷又从另一条路复活。 */
            .filter(([key]) => {
                const id = String(key || '').slice(3);
                if (!id) return false;
                if (entries.some(e => String(e?.id || '') === id)) return false;
                return this._isInBin(id) === false;
            })
            .map(([, value]) => value);
        const keptOut = entries
            .filter(entry => !this._isInBin(entry?.id))
            .flatMap(entry => this._collectEntryManagedFiles(entry, entry?.id));
        this._entries = [];
        this.saveEntries();
        // 清除所有日记相关的设置（背景、行高等）
        const keysToDelete = Object.keys(settings).filter(k => k.startsWith('bg_') || k.startsWith('lh_'));
        keysToDelete.forEach(k => delete settings[k]);
        this.saveSettings();
        /* [v4.121.0 · R14-O6] 只清「没进回收站」的那些附件 + 孤儿背景。 */
        const toClean = keptOut.concat(orphanBgs);
        if (toClean.length > 0) this._cleanupManagedDiaryImages(toClean);
    }

    getEntry(entryId) {
        return this.getEntries().find(e => e.id === entryId) || null;
    }

    updateEntryContent(entryId, newContent) {
        const entries = this.getEntries();
        const entry = entries.find(e => e.id === entryId);
        if (entry) {
            entry.content = newContent;
            const newAuthor = this._extractAuthorFromContent(newContent);
            if (newAuthor) {
                entry.author = newAuthor;
            }
            entry.photos = this.mergeEntryPhotos(entry.photos, this.extractPhotoPrompts(newContent, { author: entry.author }).photos);
            // 更新日期（如果内容中有新日期）
            const newDate = this._extractDateFromContent(newContent);
            if (newDate) {
                entry.date = newDate;
            }
            this.saveEntries();
            return true;
        }
        return false;
    }

    extractPhotoPrompts(content = '', options = {}) {
        const source = String(content || '');
        const author = String(options.author || this._extractAuthorFromContent(source)).trim();
        const photos = [];
        const regex = this._getPhotoPromptTagRegex();
        let match;
        while ((match = regex.exec(source)) !== null) {
            const type = String(match[1] || '').trim();
            const first = String(match[2] || '').replace(/\s+/g, ' ').trim();
            const second = String(match[3] || '').replace(/\s+/g, ' ').trim();
            const reason = second ? first : '';
            const prompt = second || first;
            if (!prompt) continue;
            photos.push({
                id: `diary_photo_${Date.now().toString(36)}_${photos.length}_${Math.random().toString(36).slice(2, 7)}`,
                type,
                prompt,
                reason,
                author,
                status: 'idle',
                imageUrl: '',
                error: ''
            });
            if (photos.length >= 3) break;
        }
        return { photos };
    }

    _getPhotoPromptTagRegex() {
        return /\[(用户照片|个人图片|图片)\][^\S\r\n]*[（(]([^\r\n]*?)[）)](?:[^\S\r\n]*[（(]([^\r\n]*?)[）)])?/g;
    }

    parseDiaryContent(content = {}) {
        const text = String(content || '').replace(/\r\n/g, '\n').trim();
        if (!text) {
            return {
                format: 'empty',
                title: '',
                date: '',
                weather: '',
                author: '',
                body: '',
                photos: []
            };
        }

        const title = this._extractTitleFromContent(text) || '';
        const newDateMatch = text.match(/^日期[:：]\s*(.+)$/m);
        const newWeatherMatch = text.match(/^天气[:：]\s*(.+)$/m);
        const newBodyMatch = text.match(/^日记正文[:：][^\S\r\n]*\n?([\s\S]*?)(?=\n[^\S\r\n]*落款[:：]|(?![\s\S]))/m);
        const newAuthorMatch = text.match(/^落款[:：]\s*(?:\n\s*)?(.+)$/m);
        const isNewFormat = !!(title && newDateMatch && newBodyMatch);

        if (isNewFormat) {
            const explicitAuthor = this._normalizeDiaryAuthorName(newAuthorMatch?.[1] || '');
            const rawBodyWithMaybeAuthor = String(newBodyMatch?.[1] || '').trim();
            const inferredAuthor = explicitAuthor ? '' : this._extractBareAuthorLine(rawBodyWithMaybeAuthor);
            const rawBody = inferredAuthor
                ? this._removeBareAuthorLine(rawBodyWithMaybeAuthor, inferredAuthor)
                : rawBodyWithMaybeAuthor;
            const author = explicitAuthor || inferredAuthor;
            const body = this.stripPhotoPromptTags(rawBody)
                .replace(/\n{3,}/g, '\n\n')
                .trim();
            return {
                format: 'new',
                title,
                date: String(newDateMatch?.[1] || '').trim(),
                weather: String(newWeatherMatch?.[1] || '').trim(),
                author,
                body,
                rawBody,
                photos: this.extractPhotoPrompts(rawBody, {
                    author
                }).photos
            };
        }

        return this._parseLegacyDiaryContent(text);
    }

    _parseLegacyDiaryContent(text = '') {
        const source = String(text || '').replace(/\r\n/g, '\n').trim();
        const footer = this._extractDiaryFooterLine(source);
        const date = this._extractLegacyDateFromContent(source);
        const author = this._extractLegacyAuthorFromContent(source);
        const weather = this._extractLegacyWeatherFromFooter(footer);
        let body = source
            .replace(/^【[^】]+】\s*/, '')
            .replace(/^日期[:：].*$/gm, '')
            .replace(/^天气[:：].*$/gm, '')
            .replace(/^日记正文[:：]\s*$/gm, '')
            .replace(/^照片[:：]\s*$/gm, '')
            .replace(/^落款[:：].*$/gm, '')
            .replace(this._getPhotoPromptTagRegex(), '')
            .trim();
        if (footer) {
            body = body.replace(footer, '').trim();
        }
        body = body.replace(/\n{3,}/g, '\n\n').trim();
        return {
            format: 'legacy',
            title: this._extractTitleFromContent(source) || '',
            date,
            weather,
            author,
            body,
            rawBody: source,
            photos: this.extractPhotoPrompts(source, { author }).photos
        };
    }

    stripPhotoPromptTags(content = '') {
        return String(content || '')
            .replace(this._getPhotoPromptTagRegex(), '')
            .replace(/\n{3,}/g, '\n\n')
            .trim();
    }

    mergeEntryPhotos(existingPhotos = [], parsedPhotos = []) {
        const existing = Array.isArray(existingPhotos) ? existingPhotos : [];
        const parsed = Array.isArray(parsedPhotos) ? parsedPhotos : [];
        if (parsed.length === 0) return existing;

        const used = new Set();
        return parsed.map((photo, index) => {
            const same = existing.find((item, existingIndex) => {
                if (used.has(existingIndex)) return false;
                return String(item?.type || '') === String(photo?.type || '')
                    && String(item?.prompt || '').trim() === String(photo?.prompt || '').trim();
            });
            if (same) {
                used.add(existing.indexOf(same));
                return {
                    ...same,
                    reason: photo.reason || same.reason || '',
                    author: photo.author || same.author || ''
                };
            }
            return {
                ...photo,
                id: photo.id || `diary_photo_${Date.now().toString(36)}_${index}_${Math.random().toString(36).slice(2, 7)}`
            };
        });
    }

    normalizeEntryPhotos(entry) {
        if (!entry) return [];
        const author = String(entry.author || this._extractAuthorFromContent(entry.content)).trim();
        if (author) entry.author = author;
        const parsed = this.extractPhotoPrompts(entry.content, { author }).photos;
        const merged = this.mergeEntryPhotos(entry.photos, parsed);
        entry.photos = merged;
        return merged;
    }

    updateEntryPhoto(entryId, photoId, patch = {}) {
        const entry = this.getEntry(entryId);
        if (!entry || !photoId) return null;
        const photos = this.normalizeEntryPhotos(entry);
        const index = photos.findIndex(photo => String(photo?.id || '') === String(photoId));
        if (index < 0) return null;
        photos[index] = {
            ...photos[index],
            ...patch,
            updatedAt: Date.now()
        };
        entry.photos = photos;
        this.saveEntries();
        return photos[index];
    }

    async generateEntryPhotos(entryId, options = {}) {
        const entry = this.getEntry(entryId);
        if (!entry) return [];
        const photos = this.normalizeEntryPhotos(entry).slice(0, 3);
        if (photos.length === 0) return [];
        this.saveEntries();

        const results = [];
        for (const photo of photos) {
            if (!options.force && (photo.status === 'done' || photo.status === 'loading')) {
                results.push(photo);
                continue;
            }
            // 串行生成，避免和微信/微博生图并发抢队列。
            results.push(await this.generateEntryPhoto(entryId, photo.id));
        }
        return results;
    }

    async generateEntryPhoto(entryId, photoId) {
        const entry = this.getEntry(entryId);
        if (!entry) throw new Error('日记不存在');
        const photo = this.normalizeEntryPhotos(entry).find(item => String(item?.id || '') === String(photoId));
        if (!photo) throw new Error('照片不存在');

        const imageManager = window.VirtualPhone?.imageGenerationManager;
        if (!imageManager || typeof imageManager.generate !== 'function') {
            throw new Error('生图管理器未初始化');
        }
        if (this.storage && imageManager.storage !== this.storage) {
            imageManager.storage = this.storage;
        }

        const generationId = `diary_img_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        const previousImageUrl = String(photo.imageUrl || '').trim();
        /* [v3.58.0 · 计划 O4] 令牌在**发起请求之前**记：这段会话身份 + 当前世代。
         *   下面所有 `await` 之后的写回都要先过它 —— 包括「写失败状态」那一处：
         *   把失败写进别的会话的条目同样是串味，只是串的是错误信息而非图片。 */
        const sessionToken = captureSessionToken(this.storage);
        this.updateEntryPhoto(entryId, photoId, {
            status: 'loading',
            generationId,
            error: '',
            imageUrl: ''
        });

        try {
            const references = await this._buildDiaryPersonalImageReferences(photo, entry);
            const prompt = await this._buildDiaryImagePrompt(photo, entry);
            const result = await imageManager.generate({
                app: 'diary',
                prompt,
                novelAIReferences: references
            });
            const imageUrl = String(result?.imageUrl || result?.imageData || '').trim();
            if (!imageUrl) throw new Error('接口返回成功，但没有拿到图片地址');
            const storedImageUrl = await this._persistDiaryGeneratedImage(imageUrl, `diary_photo_${entryId}_${photoId}_${generationId}`);
            /* [v3.58.0 · 计划 O4] 两段 await 之后才轮到写回 —— 这里正是「切走再回来」的窗口。
             *   条目内 `generationId` 只自校验「同一张照片有没有被后一轮顶替」，
             *   它**不知道会话换没换**（换会话后 entryId/photoId 可能重名于新会话的同名条目）。
             *   栅栏不当前即原样返回：不写图、不进 error 分支（回信本身没出错，只是不属于这里）。 */
            const latest = this.getEntry(entryId)?.photos?.find(item => String(item?.id || '') === String(photoId));
            if (!guardSessionWrite(this.storage, sessionToken, 'diary-photo')) return latest;
            if (String(latest?.generationId || '') !== generationId) return latest;

            const updated = this.updateEntryPhoto(entryId, photoId, {
                status: 'done',
                imageUrl: storedImageUrl,
                error: '',
                finalPrompt: prompt,
                imageModel: String(result?.model || '').trim(),
                imageProvider: String(result?.provider || '').trim(),
                imageGenerationWidth: Number(result?.width || result?.requestedWidth || 0) || '',
                imageGenerationHeight: Number(result?.height || result?.requestedHeight || 0) || ''
            });
            this._cleanupReplacedDiaryImage(previousImageUrl, storedImageUrl);
            return updated;
        } catch (err) {
            const message = String(err?.message || err || '未知错误').trim();
            /* [v3.58.0 · 计划 O4] 失败状态同样是一次写回：把上一段会话的失败原因
             *   写进当前会话的条目是串味，把上一条错误弹到当前会话的面板上更是。
             *   故这里**只在本会话内**落状态并上抛；跨会话时安静收摊
             *   （`guardSessionWrite` 已把这次拒绝记进账本，诊断中心看得到）。 */
            if (!guardSessionWrite(this.storage, sessionToken, 'diary-photo-failed')) return null;
            this.updateEntryPhoto(entryId, photoId, {
                status: 'failed',
                error: message
            });
            throw err;
        }
    }

    async _persistDiaryGeneratedImage(imageUrl, prefix = 'diary_photo') {
        const safeUrl = String(imageUrl || '').trim();
        if (!safeUrl) return '';
        if (/^\/backgrounds\/phone_[^?#]+/i.test(safeUrl)) return safeUrl;

        const uploader = window.VirtualPhone?.imageManager;
        if (!uploader?.uploadBlob) {
            throw new Error('图片上传管理器未初始化，无法保存日记照片');
        }
        const response = await fetch(safeUrl, { cache: 'no-store' });
        if (!response.ok) throw new Error(`读取日记照片失败（HTTP ${response.status}）`);
        const contentType = String(response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
        const arrayBuffer = await response.arrayBuffer();
        if (!arrayBuffer || arrayBuffer.byteLength <= 0) {
            throw new Error('日记照片结果不是有效图片');
        }
        const bytes = new Uint8Array(arrayBuffer);
        const mime = /^image\//i.test(contentType)
            ? contentType
            : this._detectGeneratedDiaryImageMime(bytes);
        if (!mime) throw new Error('日记照片结果不是有效图片');
        const blob = new Blob([arrayBuffer], { type: mime });
        return uploader.uploadBlob(blob, prefix);
    }

    _detectGeneratedDiaryImageMime(bytes) {
        if (!bytes || bytes.length < 4) return '';
        if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'image/png';
        if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
        if (bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38) return 'image/gif';
        if (
            bytes.length >= 12 &&
            bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
            bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
        ) {
            return 'image/webp';
        }
        return '';
    }

    _normalizeManagedDiaryImagePath(pathLike) {
        const raw = String(pathLike || '').trim();
        if (!raw) return '';
        let value = raw.split('?')[0].split('#')[0];
        try {
            if (/^https?:\/\//i.test(value)) value = new URL(value).pathname;
        } catch (e) { }
        return /^\/backgrounds\/phone_diary_/i.test(value) ? value : '';
    }

    _collectManagedDiaryImagesFromEntry(entry) {
        const photos = Array.isArray(entry?.photos) ? entry.photos : [];
        return [...new Set(photos
            .map(photo => this._normalizeManagedDiaryImagePath(photo?.imageUrl))
            .filter(Boolean))];
    }

    _cleanupManagedDiaryImages(paths = [], options = {}) {
        const imageManager = window.VirtualPhone?.imageManager;
        if (!imageManager?.deleteManagedBackgroundByPath) return;
        /* [v4.121.0 · R14-O6] skipIfReferenced 默认仍是 true（与历史行为一致）：
         *   删除一条日记时，若同一张图还被别的条目/别的 App 引用，就不该物理删。
         *   只有「条目已真销毁」的处置器才传 false —— 那时它自己就是最后的引用者。 */
        const skipIfReferenced = options && options.skipIfReferenced === false ? false : true;
        [...new Set((Array.isArray(paths) ? paths : [paths])
            .map(path => this._normalizeManagedDiaryImagePath(path))
            .filter(Boolean))]
            .forEach((path) => {
                imageManager.deleteManagedBackgroundByPath(path, {
                    quiet: true,
                    skipIfReferenced
                }).catch(() => {});
            });
    }

    _cleanupReplacedDiaryImage(oldUrl, nextUrl) {
        const oldPath = this._normalizeManagedDiaryImagePath(oldUrl);
        const nextPath = this._normalizeManagedDiaryImagePath(nextUrl);
        if (!oldPath || oldPath === nextPath) return;
        this._cleanupManagedDiaryImages([oldPath]);
    }

    async _getWechatDataForDiaryPhotos() {
        if (window.VirtualPhone?.wechatApp?.wechatData) return window.VirtualPhone.wechatApp.wechatData;
        if (window.VirtualPhone?.cachedWechatData) return window.VirtualPhone.cachedWechatData;
        try {
            const module = await import('../wechat/wechat-data.js');
            const data = new module.WechatData(this.storage);
            if (!window.VirtualPhone) window.VirtualPhone = {};
            window.VirtualPhone.cachedWechatData = data;
            return data;
        } catch (err) {
            console.warn('[Diary] 加载微信联系人失败:', err);
            return null;
        }
    }

    _normalizeDiaryAuthorName(name = '') {
        return String(name || '')
            .replace(/\s*[（(]\s*已拉黑\s*[）)]\s*$/g, '')
            .replace(/^(?:署名|作者|日记人|姓名)[:：]\s*/g, '')
            .trim();
    }

    _extractBareAuthorLine(content = '') {
        const lines = String(content || '')
            .replace(/\r\n/g, '\n')
            .split('\n')
            .map(line => line.trim())
            .filter(Boolean);
        if (lines.length < 2) return '';

        const candidate = this._normalizeDiaryAuthorName(lines[lines.length - 1]);
        if (!candidate) return '';
        if (candidate.length < 2 || candidate.length > 12) return '';
        if (!/^[\u3400-\u9fff·・]{2,12}$/.test(candidate)) return '';
        if (/[，。！？、；：,.!?;:]/.test(candidate)) return '';
        return candidate;
    }

    _removeBareAuthorLine(content = '', author = '') {
        const safeAuthor = String(author || '').trim();
        if (!safeAuthor) return String(content || '').trim();
        const lines = String(content || '').replace(/\r\n/g, '\n').split('\n');
        for (let i = lines.length - 1; i >= 0; i--) {
            if (!String(lines[i] || '').trim()) continue;
            if (this._normalizeDiaryAuthorName(lines[i]) === safeAuthor) {
                lines.splice(i, 1);
            }
            break;
        }
        return lines.join('\n').trim();
    }

    async _resolveDiaryPhotoContact(photo = {}, entry = null) {
        const context = this._getContext();
        const parsedEntry = this.parseDiaryContent(entry?.content || '');
        const authorName = this._normalizeDiaryAuthorName(
            photo.author
            || entry?.author
            || parsedEntry.author
            || this._extractAuthorFromContent(entry?.content)
        );
        const charName = authorName || String(context?.name2 || '').trim();
        if (!charName) return null;
        const wechatData = await this._getWechatDataForDiaryPhotos();
        const contacts = wechatData?.getContacts?.() || [];
        return wechatData?.findContactByNameLoose?.(charName, { includeChats: false })
            || contacts.find(contact => wechatData?._isSameLookupName?.(contact.name, charName))
            || contacts.find(contact => String(contact?.name || '').trim() === charName)
            || null;
    }

    async _buildDiaryPersonalImageTagInfo(context = null) {
        const wechatData = await this._getWechatDataForDiaryPhotos();
        const contacts = wechatData?.getContacts?.() || [];
        const rows = (Array.isArray(contacts) ? contacts : [])
            .map((contact) => {
                const name = String(contact?.name || '').trim();
                const tags = String(contact?.naiPromptTags || contact?.imageTags || '')
                    .split(/[,，\n]+/)
                    .map(tag => tag.trim())
                    .filter(Boolean)
                    .join(', ');
                return name && tags ? `${name}：${tags}` : '';
            })
            .filter(Boolean);
        const userInfo = wechatData?.getUserInfo?.() || {};
        const userTags = String(userInfo?.naiPromptTags || userInfo?.imageTags || '')
            .split(/[,，\n]+/)
            .map(tag => tag.trim())
            .filter(Boolean)
            .join(', ');
        if (userTags) rows.unshift(`{{user}}：${userTags}`);
        return rows.length > 0 ? rows.join('\n') : '暂无';
    }

    async _buildDiaryImagePrompt(photo = {}, entry = null) {
        const basePrompt = String(photo.prompt || '').trim();
        if (String(photo.type || '') === '用户照片') {
            const wechatData = await this._getWechatDataForDiaryPhotos();
            const userInfo = wechatData?.getUserInfo?.() || {};
            const userTags = String(userInfo?.naiPromptTags || userInfo?.imageTags || '')
                .split(/[,，\n]+/)
                .map(tag => tag.trim())
                .filter(Boolean)
                .join(', ');
            if (!userTags) return basePrompt;
            if (!basePrompt) return userTags;
            return `${userTags}, ${basePrompt}`;
        }
        if (String(photo.type || '') !== '个人图片') return basePrompt;

        const contact = await this._resolveDiaryPhotoContact(photo, entry);
        const contactTags = String(contact?.naiPromptTags || contact?.imageTags || '')
            .split(',')
            .map(tag => tag.trim())
            .filter(Boolean)
            .join(', ');
        if (!contactTags) return basePrompt;
        if (!basePrompt) return contactTags;
        return `${contactTags}, ${basePrompt}`;
    }

    _hasCjkText(value = '') {
        return /[\u3400-\u9fff\u3040-\u30ff\uac00-\ud7af]/.test(String(value || ''));
    }

    async _imageUrlToDiaryReferenceDataUrl(url) {
        const safeUrl = String(url || '').trim();
        if (!safeUrl) return '';
        if (safeUrl.startsWith('data:image/')) return safeUrl;
        const response = await fetch(safeUrl, {
            credentials: 'include',
            cache: 'no-store'
        });
        if (!response.ok) throw new Error(`个人形象参考图读取失败 (${response.status})`);
        const blob = await response.blob();
        const dataUrl = await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result || ''));
            reader.onerror = () => reject(reader.error || new Error('个人形象参考图读取失败'));
            reader.readAsDataURL(blob);
        });
        return dataUrl.startsWith('data:image/') ? dataUrl : '';
    }

    async _buildDiaryPersonalImageReferences(photo = {}, entry = null) {
        if (String(photo.type || '') !== '个人图片') return [];
        const contact = await this._resolveDiaryPhotoContact(photo, entry);
        if (!contact) return [];
        const referenceImage = String(contact.naiReferenceImage || contact.referenceImage || '').trim();
        if (!referenceImage || contact.naiReferenceEnabled === false || contact.naiReferenceEnabled === 'false') return [];
        try {
            const image = await this._imageUrlToDiaryReferenceDataUrl(referenceImage);
            if (!image) return [];
            const rawStrength = Number(contact.naiReferenceStrength ?? 0.7);
            const strength = Math.max(0, Math.min(1, Number.isFinite(rawStrength) ? rawStrength : 0.7));
            const rawInfo = Number(contact.naiReferenceInformationExtracted ?? 1);
            const informationExtracted = Math.max(0, Math.min(1, Number.isFinite(rawInfo) ? rawInfo : 1));
            return [{ image, strength, informationExtracted }];
        } catch (err) {
            console.warn('[Diary NAI] 个人形象参考图读取失败，已跳过:', err);
            return [];
        }
    }

    setEntryOfflineHidden(entryId, hidden) {
        const entry = this.getEntry(entryId);
        if (!entry) return false;
        entry.offlineHidden = !!hidden;
        this.saveEntries();
        return true;
    }

    setEntriesOfflineHidden(entryIds = [], hidden) {
        const ids = new Set((Array.isArray(entryIds) ? entryIds : []).map(id => String(id || '').trim()).filter(Boolean));
        if (ids.size === 0) return 0;
        let changed = 0;
        this.getEntries().forEach(entry => {
            if (!ids.has(String(entry?.id || ''))) return;
            if (!!entry.offlineHidden === !!hidden) return;
            entry.offlineHidden = !!hidden;
            changed++;
        });
        if (changed > 0) this.saveEntries();
        return changed;
    }

    buildOfflineInjectionContent(options = {}) {
        const rawLimit = Number.parseInt(
            options.limit ?? this.storage?.get?.('offline-diary-history-limit') ?? 10,
            10
        );
        const limit = Math.max(1, Math.min(9999, Number.isFinite(rawLimit) ? rawLimit : 10));
        const entries = this.getEntries()
            .filter(entry => entry && String(entry.content || '').trim())
            .sort((a, b) => this.getEntrySortTimestamp(b) - this.getEntrySortTimestamp(a))
            .slice(0, limit)
            .filter(entry => entry.offlineHidden !== true)
            .sort((a, b) => this.getEntrySortTimestamp(a) - this.getEntrySortTimestamp(b));
        if (entries.length === 0) return '';

        const cleanText = (value, maxLen = 5000) => String(value || '')
            .replace(/\r\n/g, '\n')
            .replace(/\n{3,}/g, '\n\n')
            .trim()
            .slice(0, maxLen);

        let content = '【日记记录】\n';
        content += '以下是角色的私密日记。剧情中可参考这些内容保持角色记忆、情绪和关系连续性；严禁逐字复述。\n\n';

        entries.forEach((entry, index) => {
            const title = cleanText(entry.title || this._extractTitleFromContent(entry.content) || '无标题', 80);
            const date = cleanText(entry.date || this._extractDateFromContent(entry.content), 80);
            const body = cleanText(entry.content);
            content += `--- 日记${index + 1} ---\n`;
            if (date) content += `日期: ${date}\n`;
            if (title) content += `标题: ${title}\n`;
            content += `${body}\n\n`;
        });

        return content.trim() + '\n';
    }

    getLastDiaryFloorIndex() {
        const entries = this.getEntries();
        if (entries.length === 0) return -1;
        for (let i = entries.length - 1; i >= 0; i--) {
            const endIndex = Number(entries[i]?.endIndex);
            if (Number.isFinite(endIndex) && endIndex >= 0) return endIndex;
        }
        return -1;
    }

    // ==================== AI 日记生成（参考 memory 插件的 generateRaw 调用） ====================

    /**
     * 调用AI生成日记
     * @param {number} startIndex - 聊天记录起始楼层
     * @param {number} endIndex - 聊天记录结束楼层
     * @returns {Promise<Array>} 生成的日记数组 [{content, date, title}, ...]
     */
    async callAIToWriteDiary(startIndex, endIndex) {
        const context = this._getContext();
        if (!context) throw new Error('无法获取酒馆上下文');
        if (typeof context.generateRaw !== 'function') throw new Error('当前酒馆版本不支持 generateRaw API');

        const chatMessages = this._collectChatHistory(context, startIndex, endIndex);
        if (!chatMessages) throw new Error('没有可用的聊天记录');

        const promptContent = this._getDiaryPrompt(context);
        const userName = context.name1 || '用户';
        const personalImageTagInfo = await this._buildDiaryPersonalImageTagInfo(context);
        const filledPrompt = promptContent
            .replace(/\{\{user\}\}/g, userName)
            .replace(/\{\{char\}\}/g, context.name2 || '角色')
            .replace(/\{\{personalImageTagInfo\}\}/g, personalImageTagInfo)
            .replace(/\{\{chatHistory\}\}/g, ''); // 清除占位符，聊天记录已通过消息数组传入

        const wechatHistoryMessage = await this._buildDiaryWechatOnlineHistoryMessage(context);

        const messages = [];
        await window.VirtualPhone?.worldbookManager?.appendWorldbookMessages?.(messages, 'diary');
        /* [v3.10.0 · G-3] 上面那一步给的是**用户在设置里手选的设定集**。
         *   日记要写「这一天发生了什么」，因此还必须知道**此刻真正会被触发的设定**
         *   （关键词命中 / 常驻 / 深度）—— 两者不是同一件事：手选的条目此刻可能不命中
         *   （**假在场**），此刻命中的条目可能没被手选（**真缺席**）。
         *   本步把干跑取数结果作为**补充块**追加，取不到时返回 ''（请求与接线前逐字相同）。 */
        const loreBlock = await this._buildDiaryDryRunBlock();
        if (loreBlock) messages.push(loreBlock);
        if (wechatHistoryMessage) messages.push(wechatHistoryMessage);
        messages.push(...chatMessages);
        /* [v3.18.0 · R-O4] 跨 App 一致性约束：日记写的是「这一天」，而这一天到底是哪天、
         *   这一天里谁明确不知情，此前日记侧一片空白 —— 于是日记里的日期只能靠模型猜，
         *   与微信/微博里说的「同一天」可能对不上。本块与其它三条路径共用同一份读数。 */
        try {
            const _win = (typeof window !== 'undefined') ? window : undefined;
            const _cons = consistencyBlock(_win, { faces: contextFaces(_win) });
            if (_cons) messages.push({ role: 'system', content: _cons, name: 'SYSTEM (跨App一致性)', isPhoneMessage: true });
        } catch (_e) { /* 一致性块取不到即跳过，不阻断日记生成 */ }
        this._appendDiaryPromptAtMessageEnd(messages, filledPrompt);

        // 🔥 构建消息数组：背景上下文 + 聊天记录 + 末尾日记提示词
        if (messages.length === 0) throw new Error('消息数组为空');

        // 🚀 核心：移交 ApiManager 处理
        const apiManager = window.VirtualPhone?.apiManager;
        if (!apiManager) throw new Error('API Manager 未初始化');

        const configuredMaxTokens = Number.parseInt(context.max_response_length, 10)
            || Number.parseInt(context.max_length, 10)
            || Number.parseInt(context.amount_gen, 10)
            || 0;
        const diaryMaxTokens = Math.max(1800, configuredMaxTokens || 0);
        const result = await apiManager.callAI(messages, { max_tokens: diaryMaxTokens, appId: 'diary' });
        
        if (!result.success) {
            throw new Error(result.error || '日记生成失败');
        }

        const rawSummary = String(result.summary || result.content || result.text || '');
        const filteredSummary = applyPhoneTagFilter(rawSummary, { storage: this.storage });
        const rawContent = filteredSummary || rawSummary;

        // 使用新的多日记解析方法
        return this.parseMultipleDiaries(rawContent);
    }

    /**
     * [v3.10.0 · G-3] 日记侧的「此刻真正生效的设定」块。
     *
     * 为什么接在日记：日记写的是「这一天」，而**这一天里哪些设定是活的**只有干跑能答。
     * 手选设定集答的是「用户以为该看哪些」，两者不同（假在场 / 真缺席）。
     *
     * 口径纪律（三条）：
     *   ① **只取数不注入**：本方法只读 localStorage 里 worldpulse 已取好的快照，
     *      或现取一次；它**不写**任何存储、不改 `WorldbookManager` 的选书面。
     *   ② **读不到就不加块**：`unsupported` / `unavailable` 一律返回 `null`，
     *      请求与接线前**逐字相同**（绝不假装有设定，也不说「没有设定」）。
     *   ③ **不跨会话串味**：快照带 `at`；早于本次会话起点的快照直接不用（陈旧读数比没有更坏）。
     *      这条是本仓治理过多轮的形态 —— 拿旧会话的读数喂新会话的生成。
     *
     * @returns {Promise<object|null>} `{role, content, name, isPhoneMessage}`；无内容时 null
     */
    async _buildDiaryDryRunBlock() {
        try {
            if (this._dryRunBlockEnabled() === false) return null;
            const src = await this._resolveDryRunSnapshot();
            if (!src) return null;
            const block = DR.dryRunLoreBlock(src, { maxChars: 2000 });
            if (!block) return null;
            return {
                role: 'system',
                content: '【此刻真正生效的设定（世界书干跑取数；与上面手选设定集互补，冲突时以本块为准）】\n' + block,
                name: 'SYSTEM (世界书·干跑)',
                isPhoneMessage: true
            };
        } catch (_e) { return null; }
    }

    /** 日记侧开关（**随会话隔离**：键必须是 `/^diary_/`，与日记本体的存储归属一致）。
     *  为什么用会话级而不是全局：干跑取数说的是「**此刻**这个会话会触发哪些设定」——
     *  它跨会话留存即变成旧读数（本仓治理过多轮的形态）。 */
    _dryRunBlockEnabled() {
        try {
            const v = this.storage?.get?.('diary_dryrun_enabled', true);
            if (v === false || v === 'false') return false;
            return true;
        } catch (_e) { return true; }
    }

    /**
     * 取一份可用的干跑快照。优先复用 worldpulse 刚取好的那一份（同一台设备上「此刻」只有一份），
     * 没有或已陈旧时**现取一次**。两条路径都只读。
     */
    async _resolveDryRunSnapshot() {
        /* 路径一：worldpulse 实例上已有的快照（同一次生成的窗口内，两者说的是同一个「此刻」） */
        try {
            const wp = window.VirtualPhone?.worldpulseApp;
            const snap = wp && wp._loreDry;
            if (snap && typeof snap === 'object' && !this._isStaleDryRun(snap)) return snap;
        } catch (_e) { /* 落到现取 */ }
        /* 路径二：现取（与 worldpulse 同一条取数口，不另写一份实现） */
        try {
            const ctx = this._getContext();
            return await DR.collectDryRunEntries({ ctx: ctx, at: Date.now() });
        } catch (_e) { return null; }
    }

    /**
     * 陈旧判定：快照的 `at` 早于**本次会话**的起点即弃用。
     * 会话起点取 `chat` 里最后一条消息的时间戳下界（取不到就不做此判 —— 拿不到证据不硬猜）。
     */
    _isStaleDryRun(snap) {
        try {
            const at = Number(snap && snap.at);
            if (!Number.isFinite(at) || at <= 0) return false;   /* 无时间戳：不据此丢弃（不猜） */
            const ctx = this._getContext();
            const chat = Array.isArray(ctx?.chat) ? ctx.chat : [];
            const last = chat[chat.length - 1];
            const lastAt = Number(last?.send_date) || Number(last?.create_date) || 0;
            /* 快照早于**最后一楼**的时间戳且超过一分钟，视为旧会话残留 */
            return lastAt > 0 && at + 60000 < lastAt;
        } catch (_e) { return false; }
    }

    _appendDiaryPromptAtMessageEnd(messages = [], promptContent = '') {
        const prompt = String(promptContent || '').trim();
        if (!prompt) return messages;

        const lastMessage = messages[messages.length - 1];
        if (lastMessage?.role === 'user') {
            lastMessage.content = `${String(lastMessage.content || '').trim()}\n\n${prompt}`.trim();
            lastMessage.isPhoneMessage = true;
            return messages;
        }

        messages.push({
            role: 'user',
            content: prompt,
            isPhoneMessage: true
        });
        return messages;
    }

    async _buildDiaryWechatOnlineHistoryMessage(context = null) {
        try {
            const wechatSource = this._resolveWechatHistorySourceForDiary(context);
            if (!wechatSource) return null;

            const singleLimit = this._readNonNegativeStorageNumber('wechat-single-chat-limit', 200);
            const groupLimit = this._readNonNegativeStorageNumber('wechat-group-chat-limit', 200);
            if (singleLimit <= 0 && groupLimit <= 0) return null;

            const userName = context?.name1 || '用户';
            const sections = [];
            const chats = wechatSource.getChatList() || [];

            for (const chat of chats) {
                if (!chat?.id) continue;
                const isGroup = chat.type === 'group';
                const limit = isGroup ? groupLimit : singleLimit;
                if (limit <= 0) continue;

                const messages = this._sliceWechatMessagesForDiary(wechatSource.getMessages(chat.id) || [], limit);
                if (messages.length === 0) continue;

                const section = this._formatWechatChatForDiary(chat, messages, userName);
                if (section) sections.push(section);
            }

            if (sections.length === 0) return null;

            return {
                role: 'system',
                name: 'SYSTEM (微信线上记录)',
                isPhoneMessage: true,
                content: [
                    '【手机微信线上聊天记录】',
                    '以下是用户手机里已有的微信单聊和微信群聊记录，严格按照时间区分，写日记时可作为经历、关系变化和情绪线索参考。',
                    '',
                    sections.join('\n\n')
                ].join('\n')
            };
        } catch (error) {
            console.warn('[DiaryData] 构建日记微信线上记录失败:', error);
            return null;
        }
    }

    _resolveWechatHistorySourceForDiary(context = null) {
        const wechatData = window.VirtualPhone?.wechatApp?.wechatData || window.VirtualPhone?.cachedWechatData;
        if (wechatData && typeof wechatData.getChatList === 'function' && typeof wechatData.getMessages === 'function') {
            return {
                getChatList: () => wechatData.getChatList() || [],
                getMessages: (chatId) => wechatData.getMessages(chatId) || []
            };
        }

        const data = this._loadStoredWechatDataForDiary(context);
        if (!data) return null;
        const chats = Array.isArray(data.chats) ? data.chats : [];
        const embeddedMessages = data.messages && typeof data.messages === 'object' ? data.messages : {};

        return {
            getChatList: () => [...chats].sort((a, b) => Number(b?.timestamp || 0) - Number(a?.timestamp || 0)),
            getMessages: (chatId) => {
                const safeChatId = String(chatId || '').trim();
                if (!safeChatId) return [];
                if (Array.isArray(embeddedMessages[safeChatId])) return embeddedMessages[safeChatId];

                const keys = this._getWechatMessageStorageKeysForDiary(safeChatId, context);
                for (const key of keys) {
                    const raw = this.storage?.get?.(key, false);
                    const parsed = this._parseMaybeJsonArray(raw);
                    if (parsed.length > 0) return parsed;
                }
                return [];
            }
        };
    }

    _loadStoredWechatDataForDiary(context = null) {
        const keys = this._isLobbyContextForDiary(context)
            ? ['phone_wechat_data_lobby_global', 'wechat_data']
            : ['wechat_data'];

        for (const key of keys) {
            const raw = this.storage?.get?.(key, false);
            if (!raw) continue;
            try {
                const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
                if (parsed && typeof parsed === 'object') return parsed;
            } catch (e) {
                console.warn(`[DiaryData] 读取微信数据失败: ${key}`, e);
            }
        }
        return null;
    }

    _getWechatMessageStorageKeysForDiary(chatId, context = null) {
        const safeChatId = String(chatId || '').trim();
        if (!safeChatId) return [];
        const keys = [];
        if (this._isLobbyContextForDiary(context)) keys.push(`phone_wechat_msg_lobby_${safeChatId}`);
        keys.push(`wechat_msg_${safeChatId}`);
        return [...new Set(keys)];
    }

    _isLobbyContextForDiary(context = null) {
        const ctx = context || this._getContext();
        const charName = String(ctx?.name2 || '').trim();
        if (/^SillyTavern System$/i.test(charName)) return true;
        const chatId = String(ctx?.chatMetadata?.file_name || ctx?.chatId || '').trim();
        if (chatId) return false;
        if (charName) return false;
        return true;
    }

    _parseMaybeJsonArray(raw) {
        if (Array.isArray(raw)) return raw;
        if (typeof raw !== 'string' || raw.trim() === '') return [];
        try {
            const parsed = JSON.parse(raw);
            return Array.isArray(parsed) ? parsed : [];
        } catch {
            return [];
        }
    }

    _readNonNegativeStorageNumber(key, fallback = 0) {
        const parsed = parseInt(this.storage?.get?.(key), 10);
        if (!Number.isFinite(parsed)) return fallback;
        return Math.max(0, parsed);
    }

    _sliceWechatMessagesForDiary(messages = [], limit = 0) {
        if (!Array.isArray(messages) || limit <= 0) return [];

        let totalLines = 0;
        let startIdx = messages.length;
        for (let i = messages.length - 1; i >= 0; i--) {
            const msg = messages[i];
            if (msg?.hiddenFromPrompt === true || msg?.isTimeMarker === true || msg?.type === 'time_marker') continue;
            totalLines += msg?.type === 'call_record' && Array.isArray(msg.transcript)
                ? msg.transcript.length + 1
                : 1;
            startIdx = i;
            if (totalLines >= limit) break;
        }

        return messages.slice(startIdx).filter(msg =>
            msg?.hiddenFromPrompt !== true &&
            msg?.isTimeMarker !== true &&
            msg?.type !== 'time_marker'
        );
    }

    _formatWechatChatForDiary(chat = {}, messages = [], userName = '用户') {
        const chatName = String(chat.name || '未命名聊天').trim();
        const isGroup = chat.type === 'group';
        let text = `━━━ ${chatName} 的聊天记录 ━━━\n`;
        let lastDate = '';

        messages.forEach((msg) => {
            if (msg?.date && msg.date !== lastDate) {
                text += `--- ${msg.date} ---\n`;
                lastDate = msg.date;
            }

            const isUser = msg?.from === 'me';
            let speaker = isUser ? userName : chatName;
            if (!isUser && isGroup && msg?.from && msg.from !== 'system') {
                speaker = String(msg.from || '').trim() || chatName;
            }

            const timeStr = msg?.time ? `[${msg.time}] ` : '';
            const quoteStr = msg?.quote ? `「引用 ${msg.quote.sender}: ${msg.quote.content}」` : '';
            text += `${timeStr}${this._formatWechatMessageLineForDiary(msg, speaker, quoteStr, userName)}\n`;
        });

        return text.trim();
    }

    _formatWechatMessageLineForDiary(msg = {}, speaker = '未知', quoteStr = '', userName = '用户') {
        const safeSpeaker = String(speaker || '未知').trim();
        const type = String(msg?.type || '').trim();

        if (msg?.from === 'system' || type === 'system') {
            return `[系统] ${String(msg.content || '').trim()}`;
        }

        if (type === 'call_record') {
            const callTypeName = msg.callType === 'video' ? '视频通话' : '语音通话';
            const statusText = msg.status === 'answered'
                ? `通话时长 ${msg.duration || '未知'}`
                : (msg.status === 'rejected' || msg.status === 'declined')
                    ? '对方已拒绝'
                    : msg.status === 'cancelled'
                        ? '已取消'
                        : '未接听';
            const transcript = Array.isArray(msg.transcript) && msg.transcript.length > 0
                ? msg.transcript.map(t => {
                    const tSpeaker = t?.from === 'me' ? userName : String(t?.from || safeSpeaker || '对方');
                    return `  [通话记录] ${tSpeaker}: ${String(t?.text || '').trim()}`;
                }).join('\n')
                : '';
            return `[${callTypeName} - ${statusText}]${transcript ? `\n${transcript}` : ''}`;
        }

        if (type === 'image') {
            return `${safeSpeaker}: ${quoteStr}${this._formatWechatMediaTextForDiary(msg, '[图片]')}`;
        }

        if (type === 'image_prompt') {
            const mediaType = msg.usePersonalReference ? '个人图片' : (msg.mediaType || '图片');
            const promptText = String(msg.imagePrompt || msg.content || '').trim();
            return `${safeSpeaker}: ${quoteStr}[${mediaType}]（${promptText || '未提供描述'}）`;
        }

        if (type === 'transfer') {
            const status = String(msg.status || '').trim() === 'received' ? '已收款' : '未收款';
            return `${safeSpeaker}: ${quoteStr}[转账 ¥${msg.amount || ''}]（状态：${status}）`;
        }

        if (type === 'redpacket') {
            const status = String(msg.status || '').trim() === 'opened' ? '已领取' : '未领取';
            return `${safeSpeaker}: ${quoteStr}[红包 ¥${msg.amount || ''}]（状态：${status}）`;
        }

        if (type === 'location') {
            const locationText = String(msg.locationText || msg.locationAddress || msg.content || '').trim();
            return `${safeSpeaker}: ${quoteStr}[定位]（${locationText || '未知位置'}）`;
        }

        if (type === 'voice') {
            return `${safeSpeaker}: ${quoteStr}[语音条]（${String(msg.text || msg.content || '').trim() || '未转写'}）`;
        }

        if (type === 'music_invite' || type === 'music_listen') {
            const song = String(msg.songName || msg.song || msg.content || '').trim();
            return `${safeSpeaker}: ${quoteStr}[音乐]（${song || '一起听歌'}）`;
        }

        return `${safeSpeaker}: ${quoteStr}${this._cleanWechatContentForDiary(msg?.content) || '[空消息]'}`;
    }

    _formatWechatMediaTextForDiary(msg = {}, fallback = '[图片]') {
        const candidates = [
            msg.description,
            msg.imageDescription,
            msg.alt,
            msg.caption,
            msg.text,
            msg.content
        ];
        for (const value of candidates) {
            const text = this._cleanWechatContentForDiary(value);
            if (!text) continue;
            if (/^(data:image\/|https?:\/\/|\/)/i.test(text)) continue;
            return text.startsWith('[') ? text : `${fallback}（${text}）`;
        }
        return fallback;
    }

    _cleanWechatContentForDiary(value = '') {
        return String(value || '')
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, 500);
    }

    /**
     * 分批生成日记（带冷却逻辑，参考 memory 插件）
     * @param {number} startIndex - 起始楼层
     * @param {number} endIndex - 结束楼层
     * @param {number} batchSize - 每批楼层数
     * @param {Function} onProgress - 进度回调 (current, total, status)
     * @returns {Promise<Array>} 生成的日记条目数组
     */
    async batchGenerateDiary(startIndex, endIndex, batchSize = 50, onProgress = null, isAuto = false, options = {}) {
        const totalFloors = endIndex - startIndex;
        const batchCount = Math.ceil(totalFloors / batchSize);
        const results = [];
        this.stopBatch = false;
        const expectedChatId = String(options.chatId || '').trim();
        /* [v3.58.0 · 计划 O4] 会话世代令牌在**发起之前**记。
         *   为什么这一族单靠 `expectedChatId` 不够：那是**调用方**给的口径，
         *   只有自动路径（`autoGenerateDiary`）才带得进来 —— 手动路径
         *   （diary-view 的「开始生成日记」）传的是空串，于是 `expectedChatId &&` 恒假、
         *   整段判断短路，旧会话那一轮 AI 回信回来后照写 `addEntry`（写进**现在**的
         *   会话存档）。这正是本仓最贵的形态：不报错、不崩溃、只错数据。
         *   令牌与调用方口径**双轨并存**：令牌管「会话换没换」，expectedChatId 管
         *   「调用方要求的目标会话对不对」，两者各守一段，不互相顶替。 */
        const sessionToken = captureSessionToken(this.storage);
        const setGenerationState = (patch = {}) => {
            if (!window.VirtualPhone) window.VirtualPhone = {};
            window.VirtualPhone.diaryGenerationState = {
                ...(window.VirtualPhone.diaryGenerationState || {}),
                ...patch,
                updatedAt: Date.now()
            };
        };

        // 🔥 设置全局状态，防止切出界面后任务丢失
        if (window.VirtualPhone) {
            window.VirtualPhone.isDiaryBatchRunning = true;
            window.VirtualPhone.diaryBatchProgress = { current: 0, total: batchCount };
        }
        setGenerationState({
            running: true,
            stopping: false,
            done: false,
            error: false,
            status: '生成中...',
            current: 0,
            total: batchCount,
            startedAt: Date.now()
        });

        try {
            if (totalFloors <= batchSize) {
                setGenerationState({ running: true, status: '生成中...', current: 0, total: 1 });
                if (onProgress) onProgress(0, 1, '生成中...');
                const diaries = await this.callAIToWriteDiary(startIndex, endIndex);
                if (expectedChatId && this.getCurrentChatIdentity() !== expectedChatId) return results;
                /* [v3.58.0 · 计划 O4] 写回前的会话栅栏（单批次分支）：
                 *   手动路径没有 expectedChatId，这里才是它唯一的门。 */
                if (!guardSessionWrite(this.storage, sessionToken, 'diary-batch')) return results;
                for (const diary of diaries) {
                    const entry = this.addEntry({
                        content: diary.content,
                        title: diary.title,
                        startIndex,
                        endIndex,
                        date: diary.date,
                        author: diary.author,
                    });
                    results.push(entry);
                }
                if (isAuto) this.setAutoLastFloor(endIndex);
                if (window.VirtualPhone?.diaryBatchProgress) window.VirtualPhone.diaryBatchProgress.current = 1;
                setGenerationState({ running: true, status: '完成', current: 1, total: 1 });
                if (onProgress) onProgress(1, 1, '完成');
            } else {
                for (let i = 0; i < batchCount; i++) {
                    if (this.stopBatch) {
                        setGenerationState({ running: true, stopping: true, status: '已停止', current: i, total: batchCount });
                        if (onProgress) onProgress(i, batchCount, '已停止');
                        break;
                    }
                    if (expectedChatId && this.getCurrentChatIdentity() !== expectedChatId) {
                        setGenerationState({ running: true, status: '聊天已切换，已停止', current: i, total: batchCount });
                        if (onProgress) onProgress(i, batchCount, '聊天已切换，已停止');
                        break;
                    }

                    // 🔥 批次间冷却 5 秒（参考 memory 插件，避免 API 限流 429）
                    if (i > 0) {
                        for (let d = 5; d > 0; d--) {
                            if (this.stopBatch) break;
                            setGenerationState({ running: true, status: `冷却 ${d}s...`, current: i, total: batchCount });
                            if (onProgress) onProgress(i, batchCount, `冷却 ${d}s...`);
                            await new Promise(r => setTimeout(r, 1000));
                        }
                        if (this.stopBatch) break;
                    }

                    const bStart = startIndex + i * batchSize;
                    const bEnd = Math.min(bStart + batchSize, endIndex);

                    setGenerationState({ running: true, status: `生成 ${i + 1}/${batchCount}...`, current: i, total: batchCount });
                    if (onProgress) onProgress(i, batchCount, `生成 ${i + 1}/${batchCount}...`);

                    try {
                        const diaries = await this.callAIToWriteDiary(bStart, bEnd);
                        if (expectedChatId && this.getCurrentChatIdentity() !== expectedChatId) {
                            if (onProgress) onProgress(i, batchCount, '聊天已切换，已停止');
                            break;
                        }
                        /* [v3.58.0 · 计划 O4] 写回前的会话栅栏（多批次分支，逐批各裁一次）：
                         *   本批的 `addEntry` → `saveEntries()` 写 `diary_entries`，
                         *   以及 `setAutoLastFloor` 写 `diary_auto_last_floor`，两处都随会话隔离。
                         *   为什么逐批裁而不是记一次令牌裁一次：令牌只在触发时取一次世代，
                         *   而这里每一批之间都隔了一次 AI 往返（外加 5 秒冷却），
                         *   任何一批都可能撞上切换 —— 裁的是**每一次写回**，不是整段任务。
                         *   不当前即 `break` 收摊（不写日记、不推自动游标、不让后续批次接着跑）。 */
                        if (!guardSessionWrite(this.storage, sessionToken, 'diary-batch')) {
                            if (onProgress) onProgress(i, batchCount, '会话已切换，已停止');
                            break;
                        }
                        for (const diary of diaries) {
                            const entry = this.addEntry({
                                content: diary.content,
                                title: diary.title,
                                startIndex: bStart,
                                endIndex: bEnd,
                                date: diary.date,
                                author: diary.author,
                            });
                            results.push(entry);
                        }
                        if (isAuto) this.setAutoLastFloor(bEnd);
                    } catch (err) {
                        console.error(`[DiaryData] 批次 ${i + 1} 失败:`, err);
                        setGenerationState({ running: true, error: true, status: `批次 ${i + 1} 失败: ${err.message}`, current: i, total: batchCount });
                        if (onProgress) onProgress(i, batchCount, `批次 ${i + 1} 失败: ${err.message}`);
                    }

                    // 🔥 更新全局进度
                    if (window.VirtualPhone?.diaryBatchProgress) {
                        window.VirtualPhone.diaryBatchProgress.current = i + 1;
                    }
                    setGenerationState({ running: true, status: `已完成 ${i + 1}/${batchCount}`, current: i + 1, total: batchCount });
                }
                if (!this.stopBatch && onProgress) onProgress(batchCount, batchCount, '全部完成');
            }
        } finally {
            // 🔥 无论成功、失败、停止，都重置全局状态
            if (window.VirtualPhone) {
                window.VirtualPhone.isDiaryBatchRunning = false;
                delete window.VirtualPhone.diaryBatchProgress;
            }
            setGenerationState({
                running: false,
                stopping: false,
                done: !this.stopBatch,
                error: false,
                status: this.stopBatch ? '已停止' : '生成完成！',
                finishedAt: Date.now()
            });
        }

        return results;
    }

    /**
     * 自动生成日记（由 onMessageReceived 触发）
     */
    async autoGenerateDiary(options = {}) {
        try {
            const context = this._getContext();
            if (!context || !context.chat) return;
            const expectedChatId = String(options.chatId || '').trim();
            if (expectedChatId && this.getCurrentChatIdentity(context) !== expectedChatId) return;

            // 🔥 核心修改：读取专属自动日记追踪器
            const lastIndex = this.getAutoLastFloor();
            const startIndex = lastIndex + 1;
            const endIndex = context.chat.length;

            if (endIndex - startIndex < 5) return;

            const autoSettings = this.getAutoSettings();
            const batchMode = autoSettings.batchMode !== false;
            const batchSize = autoSettings.autoFloor || 50;

            if (batchMode && (endIndex - startIndex) > batchSize) {
                // 🔥 核心修改：传入 isAuto = true
                const generatedEntries = await this.batchGenerateDiary(startIndex, endIndex, batchSize, null, true, { chatId: expectedChatId });
                this._notifyAutoDiaryGenerated(generatedEntries.length, startIndex, endIndex);
            } else {
                if (expectedChatId && this.getCurrentChatIdentity() !== expectedChatId) return;
                const diaries = await this.callAIToWriteDiary(startIndex, endIndex);
                if (expectedChatId && this.getCurrentChatIdentity() !== expectedChatId) return;
                // 处理返回的多篇日记
                for (const diary of diaries) {
                    this.addEntry({
                        content: diary.content,
                        title: diary.title,
                        startIndex,
                        endIndex,
                        date: diary.date,
                        author: diary.author,
                    });
                }
                // 🔥 核心修改：生成成功后，推高专属标记
                this.setAutoLastFloor(endIndex);
                this._notifyAutoDiaryGenerated(diaries.length, startIndex, endIndex);
            }
        } catch (e) {
            console.error('[DiaryData] 自动生成日记失败:', e);
        }
    }

    _notifyAutoDiaryGenerated(count, startIndex, endIndex) {
        const safeCount = Number(count) || 0;
        if (safeCount <= 0) return;

        const notify = window.VirtualPhone?.notify;
        if (typeof notify !== 'function') return;

        notify('日记', `自动写日记完成，新增 ${safeCount} 篇`, '📱', {
            avatarText: '记',
            avatarBg: '#5b6cff',
            avatarColor: '#ffffff',
            name: '日记',
            content: `自动写日记完成，新增 ${safeCount} 篇（${startIndex}-${endIndex} 层）`,
            timeText: '刚刚',
            senderKey: 'diary:auto'
        });
    }

    // ==================== 内部工具方法 ====================

    _getContext() {
        return (typeof SillyTavern !== 'undefined' && SillyTavern.getContext)
            ? SillyTavern.getContext()
            : null;
    }

    getCurrentChatIdentity(context = null) {
        const ctx = context || this._getContext();
        return String(ctx?.chatMetadata?.file_name || ctx?.chatId || 'default_chat');
    }

    /**
     * [v3.18.0 · R-O4] 日记的「楼层区段正文」收集 —— 循环交真源，
     *   但三条日记侧特有的语义原样保留（零行为漂移）：
     *     ① **正序**（日记要按发生顺序读，与四条「最近 N 条」路径方向相反）；
     *     ② 防误杀回退（清洗后变空但原文有内容 ⇒ 回退基础清洗）；
     *     ③ 条目是**纯正文**（不带「说话人: 」前缀）。
     *   真源默认逆序 + unshift（最近优先），本方法用 `reverse()` 还原正序 ——
     *   这不是第二份实现，而是「同一份循环、不同的呈现方向」。
     */
    _collectChatHistory(context, startIndex, endIndex) {
        if (!context.chat || context.chat.length === 0) return null;

        const start = Math.max(0, startIndex);
        const end = Math.min(context.chat.length, endIndex);
        const collected = collectRecentChat(context, {
            limit: Infinity,
            start,
            end,
            skipSystem: true,
            clean: (raw) => {
                let text = applyPhoneTagFilter(raw, { storage: this.storage });
                text = text.replace(/<[^>]*>/g, '').trim();
                /* 安全防空盾：清洗后变空但原本有内容 ⇒ 回退基础清洗（日记侧既有语义） */
                if (!text && raw) text = String(raw).replace(/<[^>]*>/g, '').trim();
                return text;
            },
            toEntry: ({ msg, text }) => ({
                role: msg.is_user ? 'user' : 'assistant',
                content: text,
                isPhoneMessage: true
            })
        });
        const messages = collected.messages.reverse();
        return messages.length > 0 ? messages : null;
    }

    _getDiaryPrompt(context) {
        const promptManager = window.VirtualPhone?.promptManager;
        if (promptManager) {
            promptManager.ensureLoaded();
            const diaryPrompt = promptManager.prompts?.diary?.generate?.content;
            if (diaryPrompt) return diaryPrompt;
        }

        return `请根据以下聊天记录，以${context.name2 || '角色'}的口吻写一篇日记，体现情感变化。\n\n聊天记录：\n{{chatHistory}}`;
    }

    /**
     * 从日记内容中提取日期（支持新格式：————YYYY年MM月DD日 星期* 天气 姓名）
     */
    _extractDateFromContent(content) {
        const newMatch = String(content || '').match(/^日期[:：]\s*(.+)$/m);
        if (newMatch) return String(newMatch[1] || '').trim();
        return this._extractLegacyDateFromContent(content);
    }

    _extractLegacyDateFromContent(content) {
        const text = String(content || '');
        const footerMatch = text.match(/————(\d{1,6}年\d{1,2}月\d{1,2}日)\s*(星期[一二三四五六日天])?/);
        if (footerMatch) {
            return footerMatch[2] ? `${footerMatch[1]} ${footerMatch[2]}` : footerMatch[1];
        }

        const oldMatch = text.match(/【(\d{1,6}年\d{1,2}月\d{1,2}日\s*星期[一二三四五六日天]?)】/);
        if (oldMatch) return oldMatch[1];

        const generalMatch = text.match(/(\d{1,6}年\d{1,2}月\d{1,2}日)/);
        if (generalMatch) return generalMatch[1];

        return '未知日期';
    }

    _extractDiaryFooterLine(content = '') {
        const lines = String(content || '')
            .replace(/\r\n/g, '\n')
            .split('\n')
            .map(line => line.trim())
            .filter(Boolean);
        for (let i = lines.length - 1; i >= 0; i--) {
            const line = lines[i];
            if (/^(?:————|----+|—{2,}|-{2,})\s*\d{1,6}年\d{1,2}月\d{1,2}日/.test(line)) return line;
        }
        return '';
    }

    _extractAuthorFromContent(content) {
        const newMatch = String(content || '').match(/^落款[:：]\s*(.+)$/m);
        if (newMatch) return this._normalizeDiaryAuthorName(newMatch[1]);
        const newBodyMatch = String(content || '').replace(/\r\n/g, '\n').match(/^日记正文[:：][^\S\r\n]*\n?([\s\S]*?)(?=\n[^\S\r\n]*落款[:：]|(?![\s\S]))/m);
        if (newBodyMatch) {
            const bareAuthor = this._extractBareAuthorLine(newBodyMatch[1]);
            if (bareAuthor) return bareAuthor;
        }
        return this._extractLegacyAuthorFromContent(content);
    }

    _extractLegacyAuthorFromContent(content) {
        const footer = this._extractDiaryFooterLine(content);
        if (!footer) return '';

        let tail = footer
            .replace(/^(?:————|----+|—{2,}|-{2,})\s*/, '')
            .replace(/^\d{1,6}年\d{1,2}月\d{1,2}日\s*/, '')
            .replace(/^星期[一二三四五六日天]\s*/, '')
            .trim();
        if (!tail) return '';

        const weatherWords = new Set([
            '晴', '阴', '雨', '雪', '雾', '霾', '风',
            '多云', '小雨', '中雨', '大雨', '暴雨', '阵雨', '雷阵雨',
            '小雪', '中雪', '大雪', '暴雪', '雨夹雪',
            '微风', '大风', '台风', '晴转多云', '多云转晴', '阴转多云'
        ]);
        const parts = tail.split(/\s+/).filter(Boolean);
        while (parts.length > 1) {
            const value = parts[0].replace(/^天气[:：]?/, '').trim();
            if (!weatherWords.has(value)) break;
            parts.shift();
        }
        if (parts.length === 1) {
            const onlyValue = parts[0].replace(/^天气[:：]?/, '').trim();
            if (weatherWords.has(onlyValue)) return '';
        }
        tail = parts.join(' ').trim();

        const author = tail
            .replace(/^署名[:：]\s*/, '')
            .replace(/^作者[:：]\s*/, '')
            .replace(/^姓名[:：]\s*/, '')
            .trim();
        if (!author || author.length > 40 || /[，。！？、；]/.test(author)) return '';
        return author;
    }

    _extractLegacyWeatherFromFooter(footer = '') {
        const text = String(footer || '').trim();
        if (!text) return '';
        let tail = text
            .replace(/^(?:————|----+|—{2,}|-{2,})\s*/, '')
            .replace(/^\d{1,6}年\d{1,2}月\d{1,2}日\s*/, '')
            .replace(/^星期[一二三四五六日天]\s*/, '')
            .trim();
        if (!tail) return '';

        const author = this._extractLegacyAuthorFromContent(text);
        if (author && tail.endsWith(author)) {
            tail = tail.slice(0, -author.length).trim();
        }
        return tail.replace(/^天气[:：]\s*/, '').trim();
    }

    /**
     * 从日记内容中提取标题（【日记标题】格式）
     */
    _extractTitleFromContent(content) {
        const match = String(content || '').match(/【([^】]+)】/);
        if (match && !match[1].match(/\d{1,6}年/)) {
            // 确保不是日期格式的【】
            return match[1];
        }
        return null;
    }

    getEntrySortTimestamp(entry) {
        if (!entry) return 0;
        return this._dateToTimestamp(entry.date || entry.content) || Number(entry.createdAt || 0) || 0;
    }

    _dateToTimestamp(value) {
        const text = String(value || '');
        const match = text.match(/(\d{1,6})年(\d{1,2})月(\d{1,2})日/);
        if (!match) return 0;

        const year = Number(match[1]);
        const month = Number(match[2]);
        const day = Number(match[3]);
        if (!Number.isFinite(year) || !Number.isFinite(month) || !Number.isFinite(day)) return 0;
        if (year < 1 || month < 1 || month > 12 || day < 1 || day > 31) return 0;

        const date = new Date(year, month - 1, day, 12, 0, 0, 0);
        const timestamp = date.getTime();
        return Number.isFinite(timestamp) ? timestamp : 0;
    }

    /**
     * 解析AI返回的日记内容，支持多篇日记分割
     * @param {string} rawContent - AI返回的原始内容
     * @returns {Array} 解析后的日记数组 [{content, date, title}, ...]
     */
    parseMultipleDiaries(rawContent) {
        if (!rawContent || typeof rawContent !== 'string') {
            return [];
        }

        const separatorRegex = /\n\s*---分割线---\s*\n/;
        const parts = rawContent.split(separatorRegex).filter(p => p.trim());

        const diaries = [];
        for (const part of parts) {
            const trimmed = part.trim();
            if (!trimmed) continue;

            const parsed = this.parseDiaryContent(trimmed);

            diaries.push({
                content: trimmed,
                date: parsed.date,
                title: parsed.title,
                author: parsed.author
            });
        }

        if (diaries.length === 0 && rawContent.trim()) {
            const parsed = this.parseDiaryContent(rawContent);
            diaries.push({
                content: rawContent.trim(),
                date: parsed.date,
                title: parsed.title,
                author: parsed.author
            });
        }

        return diaries;
    }

    parseImportedDiaries(rawText) {
        if (!rawText || typeof rawText !== 'string') return [];
        const normalized = rawText.replace(/\r\n/g, '\n').trim();
        if (!normalized) return [];

        const jsonDiaries = this._tryParseImportedJson(normalized);
        if (jsonDiaries.length > 0) return jsonDiaries;

        return this.parseMultipleDiaries(normalized);
    }

    _tryParseImportedJson(text) {
        try {
            const parsed = JSON.parse(text);
            const source = Array.isArray(parsed) ? parsed : (Array.isArray(parsed?.entries) ? parsed.entries : []);
            return source
                .map(item => {
                    if (typeof item === 'string') {
                        const content = item.trim();
                        const parsedDiary = this.parseDiaryContent(content);
                        return content ? {
                            content,
                            title: parsedDiary.title,
                            date: parsedDiary.date,
                            author: parsedDiary.author
                        } : null;
                    }
                    const content = String(item?.content || item?.text || item?.body || '').trim();
                    if (!content) return null;
                    const parsedDiary = this.parseDiaryContent(content);
                    return {
                        content,
                        title: item?.title || parsedDiary.title,
                        date: item?.date || parsedDiary.date,
                        author: item?.author || item?.name || parsedDiary.author
                    };
                })
                .filter(Boolean);
        } catch (e) {
            return [];
        }
    }

    clearCache() {
        this._entries = null;
        this._settings = null;
        this.stopBatch = false;
    }

    // ==================== 专属自动日记楼层追踪器 ====================
    getAutoLastFloor() {
        const saved = this.storage.get('diary_auto_last_floor', 0);
        return parseInt(saved);
    }

    setAutoLastFloor(floorIndex) {
        this.storage.set('diary_auto_last_floor', floorIndex);
        this._flushChatScopedSettings();
    }

    _flushChatScopedSettings() {
        try {
            const context = this._getContext();
            if (context && typeof context.saveChat === 'function') {
                Promise.resolve(context.saveChat()).catch(e => console.warn('[DiaryData] 立即保存聊天失败:', e));
                return;
            }
            if (typeof window.saveChatDebounced === 'function') {
                window.saveChatDebounced();
            }
        } catch (e) {
            console.warn('[DiaryData] 触发聊天保存失败:', e);
        }
    }
}
