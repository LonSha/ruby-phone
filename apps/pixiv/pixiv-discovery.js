import { DiscoverySession } from '../../config/discovery-session.js';

const KEY = 'pixiv_discovery_v1';
const samples = [{title:'雨停在末班车之前', author:'北窗', tags:['城市','夜色'], desc:'车门打开的一瞬，站台的积水映出两片暖黄。撑伞的人已经走进巷口，伞沿还挂着一滴雨。'}, {title:'山脊上的信箱', author:'纸山', tags:['风景'], desc:'一只褪色的红信箱立在雪线边。信封刚好露出一角，远处灰蓝色的山影被晨光切开。'}];
export class PixivDiscovery extends DiscoverySession {
    constructor(view) {
        super('pixiv', view.storage, () => { if (view._root?.isConnected) view.refresh(); });
        this.view = view;
        this.selected = null;
    }
    rows() {
        try {
            const raw = this.storage?.get?.(KEY);
            const rows = typeof raw === 'string' ? JSON.parse(raw) : raw;
            if (Array.isArray(rows) && rows.length && rows.every(x => x && typeof x.title === 'string' && typeof x.desc === 'string' && Array.isArray(x.tags))) return rows;
        } catch (_) { /* No readable feed yet. */ }
        return samples;
    }
    load() { return this.batch(rows => { this.storage.set(KEY, JSON.stringify(rows)); }); }
    start() {
        if (!this.attempted && this.rows() === samples && globalThis.window?.VirtualPhone?.apiManager) this.load();
    }
    key(row) { return JSON.stringify([row.title, row.author, row.desc]); }
    panel() {
        const esc = value => this.view._esc(value);
        const rows = this.rows();
        const row = this.selected;
        if (row) {
            const key = this.key(row);
            const url = this.media.get(key)?.url;
            const job = this.jobs.get(key);
            return `<section class="pxv-discovery"><button data-act="discover-back">‹ 返回推荐</button><h3>${esc(row.title)}</h3><small>${esc(row.author)}</small>${url ? `<img style="display:block;max-width:100%;max-height:60vh;margin:auto" src="${esc(url)}" alt="${esc(row.title)}">` : ''}<p>${esc(row.desc)}</p><small>${row.tags.map(t => '#' + esc(t)).join(' ')}</small><p role="status">${esc(job || (url ? 'AI 插画' : '文字作品'))}</p>${job?.includes('失败') ? '<button data-act="discover-retry">重新生成插画</button>' : ''}</section>`;
        }
        return `<section class="pxv-discovery"><h3>发现作品</h3><small role="status">${esc(this.jobs.get('feed') || (rows === samples ? '本地精选' : 'AI 推荐'))}</small> <button data-act="discover-load">换一批</button><div class="pxv-discovery-grid">${rows.map((r,i) => { const url = this.media.get(this.key(r))?.url; return `<button data-act="discover-open" data-index="${i}">${url ? `<img src="${esc(url)}" alt="">` : ''}<strong>${esc(r.title)}</strong><span>${esc(r.desc)}</span><small>${esc(r.author)}</small></button>`; }).join('')}</div></section>`;
    }
    action(act, el) {
        if (act === 'discover-load') this.load();
        else if (act === 'discover-back') this.selected = null;
        else if (act === 'discover-open' || act === 'discover-retry') {
            if (act === 'discover-open') this.selected = this.rows()[Number(el.getAttribute('data-index'))];
            const r = this.selected;
            if (r) this.generate(this.key(r), r.title + '。' + r.desc, act === 'discover-retry');
        } else return false;
        this.view.refresh(); return true;
    }
    reset() { super.reset(); this.selected = null; }
}
