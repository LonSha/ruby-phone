// Discovery uses the phone's configured clients, never credentials or model-supplied URLs.
export class DiscoverySession {
    constructor(app, storage, repaint) {
        this.app = app;
        this.storage = storage;
        this.repaint = repaint;
        this.epoch = 0;
        this.media = new Map();
        this.jobs = new Map();
        this.attempted = false;
    }
    scope() { return JSON.stringify([this.epoch, this.storage?.currentCharacterId, this.storage?.currentChatId]); }
    reset() {
        this.epoch++;
        for (const item of this.media.values()) this.release(item);
        this.media.clear();
        this.jobs.clear();
        this.attempted = false;
    }
    release(item) { if (item?.url?.startsWith('blob:')) URL.revokeObjectURL(item.url); }
    async run(key, work, accept) {
        if (this.jobs.get(key) === '生成中…') return;
        const scope = this.scope();
        this.jobs.set(key, '生成中…');
        this.repaint();
        try {
            const result = await work();
            if (this.scope() !== scope) { this.release(result); return; }
            accept(result);
            this.jobs.delete(key);
        } catch (_) {
            if (this.scope() === scope) this.jobs.set(key, '生成失败，可重试');
        }
        if (this.scope() === scope) this.repaint();
    }
    batch(accept) {
        this.attempted = true;
        return this.run('feed', async () => {
            const kind = {pixiv:'原创插画，desc 是具体的画面描写', bilibili:'原创短片，desc 是有开头和结尾的三镜头分镜', xhs:'小红书生活笔记，desc 是作者第一人称的经历和实用细节', tieba:'贴吧讨论帖，desc 是有具体话题、可以回复的楼主正文'}[this.app];
            const reply = await globalThis.window?.VirtualPhone?.apiManager?.callAI([
                {role: 'user', content: `创作四条不同的${kind}。虚构作者。只返回 JSON 数组，每项 {"title":"中文标题","author":"作者","desc":"中文作品内容","tags":["标签"]}。不返回链接。`}
            ], {appId: this.app, stream: false, max_tokens: 1400});
            if (!reply?.success) throw Error('text');
            const list = JSON.parse(String(reply.summary).trim().replace(/^```(?:json)?\s*|\s*```$/gi, ''));
            const text = (s, n) => typeof s === 'string' ? s.trim().slice(0, n) : '';
            const rows = Array.isArray(list) && list.slice(0, 6).map(x => ({title: text(x?.title, 100), author: text(x?.author, 40), desc: text(x?.desc, 600), tags: (Array.isArray(x?.tags) ? x.tags : []).slice(0, 5).map(t => text(t, 16)).filter(Boolean)})).filter(x => x.title && x.desc);
            if (!rows?.length) throw Error('empty');
            return rows;
        }, accept);
    }
    generate(key, prompt, retry = false) {
        const manager = globalThis.window?.VirtualPhone?.imageGenerationManager;
        const cfg = manager?.getConfig?.({app: this.app});
        if (!cfg?.enabled || this.media.has(key) || (!retry && this.jobs.has(key))) return;
        const video = this.app === 'bilibili';
        const options = {app: this.app, prompt};
        if (video && cfg.provider !== 'runninghub') {
            const wf = manager.getComfyUIWorkflowChoices?.({app: this.app, videoOnly: true})?.find(x => !x.acceptsReferenceImage);
            if (!wf) return;
            Object.assign(options, {provider: 'comfyui', comfyuiPromptKind: 'video', comfyuiWorkflow: wf.workflow, comfyuiNodeMapping: wf.nodeMapping, comfyuiWorkflowId: wf.id, comfyuiWorkflowName: wf.name});
        }
        if (this.jobs.get(key) === '生成中…') return;
        return this.run(key, async () => {
            const result = await manager.generate(options);
            if (video && result?.mediaType === 'video' && result.videoBlob?.size) return {url: URL.createObjectURL(result.videoBlob)};
            const url = result?.imageUrl || result?.imageData;
            if (!video && /^(?:data:image\/(?:jpeg|png|webp|gif);base64,|https?:\/\/)/i.test(url || '')) return {url};
            throw Error('unexpected media');
        }, item => {
            if (this.media.size >= 8) {
                const first = this.media.keys().next().value;
                this.release(this.media.get(first)); this.media.delete(first);
            }
            this.media.set(key, item);
        });
    }
}
