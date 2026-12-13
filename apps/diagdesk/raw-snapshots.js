export function readDiagnosticSnapshots(keys) {
    /* 原始串只从 localStorage 拿：storage.get 给的是**解析后**的值，坏 JSON 在那一层就炸了，
     * 拿它判「损坏」等于永远判不出来。这一层没有 localStorage 就如实说读不到（不许画成「都不坏」）。 */
    const out = {};
    let ls = null;
    try { ls = (typeof localStorage !== 'undefined') ? localStorage : null; } catch (_e) { ls = null; }
    if (!ls) return { readable: false, why: '这一层没有 localStorage（Node 或宿主未就绪）', raws: out };
    for (let i = 0; i < keys.length; i += 1) {
        try { out[keys[i]] = ls.getItem(keys[i]); } catch (_e) { out[keys[i]] = null; }
    }
    return { readable: true, why: '', raws: out };
}
