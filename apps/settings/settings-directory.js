const entries = {
    general: ['通用', 'gear', '#626974'], memory: ['记忆与联动', 'link', '#187257'],
    llm: ['模型与 API', 'sliders', '#1264b4'], tts: ['语音与朗读', 'volume-high', '#b53750'],
    image: ['图像生成', 'image', '#8650a4'], lobby: ['大厅', 'users', '#8a6027']
};

export function mountSettingsDirectory(root, controller) {
    if (!root) return;
    const tabs = root.querySelector('.yzp-settings-tabs');
    const body = root.querySelector('.yzp-settings-body');
    const title = root.querySelector('.yzp-settings-header h2');
    const back = root.querySelector('#yzp-settings-home-back');
    if (!tabs || !body || !title || !back) return;
    const doc = root.ownerDocument;
    if (!doc.getElementById('rp-settings-directory-style')) {
        const link = doc.createElement('link'); link.id = 'rp-settings-directory-style'; link.rel = 'stylesheet';
        link.href = new URL('./settings-directory.css', import.meta.url).href;
        doc.head.append(link);
    }
    const directory = doc.createElement('nav');
    directory.className = 'rp-settings-directory';
    directory.setAttribute('aria-label', '设置分类');
    body.before(directory);
    const tabButtons = [...tabs.querySelectorAll('[data-tab]')];
    function display(detail) {
        controller._settingsDetail = detail;
        root.dataset.settingsView = detail ? 'detail' : 'directory';
        directory.hidden = !!detail;
        body.hidden = !detail;
        title.textContent = detail ? (entries[detail]?.[0] || detail) : '设置';
        back.title = detail ? '返回设置' : '返回手机桌面';
        back.setAttribute('aria-label', back.title);
    }
    /* [外观验收 1210 · iOS 复刻] iOS 设置首页不是「一张卡拉完全部分类」，而是**多张卡**，
     *   每张卡上方一行 13px 灰色分组标题。Apple HIG「Lists and tables」讲的就是这个：
     *     “In iOS and iPadOS, the grouped style uses headers, footers, and additional space
     *      to separate groups of data.”
     *   这里按同一惯例把分类分组成卡；卡与行的几何一字不改（52px 行高 / 29px 图标 /
     *   行末 disclosure chevron），只是从「一坨平铺」变成「分组」。 */
    const groups = [
        { title: '', keys: ['general', 'lobby'] },
        { title: '连接与联动', keys: ['memory'] },
        { title: '智能与生成', keys: ['llm', 'tts', 'image'] }
    ];
    const rowByKey = new Map();
    for (const tab of tabButtons) {
        const key = tab.dataset.tab;
        /* [外观验收 1210 · 真缺陷] 没有 entries 词条的 tab 不画。
         *   原来这里的兜底是 `[tab.textContent, 'gear', '#626974']`：任何新加的 tab
         *   都会以「裸文字 + 灰齿轮」混进 iOS 分组卡里，既不统一也读不懂是什么。
         *   entries 是本文件的分类词表（标签/图标/底色三件套），没登记就说明还没设计，
         *   宁可先不出现，也不该用占位符糊上去。 */
        if (!entries[key]) continue;
        const [label, icon, color] = entries[key];
        const row = doc.createElement('button');
        row.type = 'button'; row.dataset.category = key;
        const glyph = doc.createElement('i'); glyph.className = 'fa-solid fa-' + icon;
        glyph.setAttribute('aria-hidden', 'true'); glyph.style.backgroundColor = color;
        const text = doc.createElement('span'); text.textContent = label;
        const chevron = doc.createElement('i'); chevron.className = 'fa-solid fa-chevron-right'; chevron.setAttribute('aria-hidden','true');
        row.append(glyph, text, chevron);
        row.addEventListener('click', () => { display(key); tab.click(); controller._getActiveSettingsRoot()?.querySelector('#yzp-settings-home-back')?.focus(); });
        tab.addEventListener('click', () => display(key), true);
        rowByKey.set(key, row);
    }
    /* [外观验收 1210 · 真缺陷] 目录**只画真实存在的 tab**。
     *   `lobby`（大厅）只在 `_isLobbyMode()` 为真时才渲染那颗 tab；普通会话里
     *   render() 还会主动把 currentTab 从 lobby 重置回 general（settings-app.js:1210）。
     *   原先这里按 entries 表补 `[tab.textContent, ...]` 兜底，于是普通会话下
     *   大厅也会被画成一行 —— 点进去没有面板、标题写着「大厅」但内容空，
     *   等于给用户一个死入口（审计里 lobby 页 rows=0 就是这么来的）。
     *   现在只遍历实际存在的 tabButtons，不存在的分类一律不画。 */
    const claimed = new Set();
    const place = (title, keys) => {
        const rows = keys.filter((k) => {
            if (!rowByKey.has(k) || claimed.has(k)) return false;
            claimed.add(k); return true;
        });
        if (!rows.length) return;
        const section = doc.createElement('section');
        section.className = 'rp-settings-group';
        if (title) {
            const head = doc.createElement('h3');
            head.className = 'rp-settings-group-title';
            head.textContent = title;
            section.append(head);
        }
        const card = doc.createElement('div');
        card.className = 'rp-settings-group-card';
        for (const k of rows) card.append(rowByKey.get(k));
        section.append(card);
        directory.append(section);
    };
    for (const g of groups) place(g.title, g.keys);
    /* 兜底：新加的分类 tab 若没在任何分组里出现，不能被吞掉（宁可多一张无标题卡）。 */
    const rest = tabButtons.map((t) => t.dataset.tab).filter((k) => rowByKey.has(k) && !claimed.has(k));
    if (rest.length) place('', rest);

    /* [iOS 观感 · 破坏性行单独一张卡] iOS 的「抹掉所有内容和设置」永远是列表**外**的一张卡，
     *   红字居中、没有图标。原先把「恢复默认设置」塞在 IA 面板的脚注里，旁边还并着一条
     *   「共 156 项设置」的计数 —— 那是一个脚注行，不是一个 iOS 动作。
     *   这里只画一行，真逻辑仍旧走 R25-O5 已经做好的差异预览（点它等价于点 #r25-ia-reset）。 */
    const danger = doc.createElement('nav');
    danger.className = 'rp-settings-danger';
    danger.setAttribute('aria-label', '危险操作');
    const resetRow = doc.createElement('button');
    resetRow.type = 'button';
    resetRow.className = 'rp-settings-danger-row';
    resetRow.dataset.category = 'reset-defaults';
    resetRow.textContent = '恢复默认设置';
    resetRow.addEventListener('click', () => {
        const btn = doc.getElementById('r25-ia-reset');
        if (btn && typeof btn.click === 'function') btn.click();
    });
    danger.append(resetRow);
    directory.after(danger);

    /* [iOS 观感 · 分组标题不带图标] iOS 的分组标题是 13px 灰字（「通用」「辅助功能」），
     *   不会挂 emoji。设置页正文里这些标题写着「📱 当前角色」「🔋 设备读数」，
     *   混在 iOS 列表里就像聊天窗口的分节。这里只在**渲染后**把标题开头的非文字字符去掉
     *   （emoji + 空格），不动源码里的字符串，判据与文案仍是原样。 */
    const stripLeadingGlyph = (holder) => {
        const titles = holder.querySelectorAll('.setting-section-title, .settings-subsection-title, details > summary > span:first-child');
        for (const el of titles) {
            const first = el.firstChild;
            if (!first || first.nodeType !== 3) continue;
            const next = String(first.nodeValue).replace(/^[^\p{L}\p{N}(（]+/u, '');
            if (next !== first.nodeValue) first.nodeValue = next;
        }
    };
    stripLeadingGlyph(root);

    /* [iOS 观感 · 搜索即换面] iOS 里「搜索」不是一个悬浮面板：一输入，列表就让位给命中结果。
     *   原先把命中列表画在 IA 面板里、目录卡片仍旧原地铺着，于是同屏两条互相竞争的长列表
     *   （上面八条命中、下面六个分类），读起来像两套导航叠在一起。
     *   这里只做一件事：有字时把目录卡与危险卡收起，命中列表独占这块位置。
     *   （命中列表本身的渲染仍归 settings-ia-panel.js，不在这里重算结果。） */
    const searchField = root.querySelector('#r22-settings-filter');
    if (searchField) {
        const syncListing = () => {
            const typing = !!String(searchField.value || '').trim();
            directory.hidden = typing;
            danger.hidden = typing;
        };
        searchField.addEventListener('input', () => {
            /* IA 面板的 input 监听是后注册的（它在本模块之后挂载），
             * 用 task 让它在同一轮里先算完命中，再决定这两张卡的显隐。 */
            if (typeof setTimeout === 'function') setTimeout(syncListing, 0); else syncListing();
        });
        searchField.addEventListener('keydown', (e) => { if (e.key === 'Escape') setTimeout(syncListing, 0); });
        syncListing();
    }

    root.addEventListener('click', e => {
        if (e.target.closest('.r25-ia-group,.r25-ia-hit')) display(controller.currentTab);
    }, true);
    back.addEventListener('click', e => {
        if (!controller._settingsDetail) return;
        e.stopImmediatePropagation(); e.preventDefault();
        const last = controller._settingsDetail; display(null);
        directory.querySelector(`[data-category="${last}"]`)?.focus();
    }, true);
    display(controller._settingsDetail ? controller.currentTab : null);
}
