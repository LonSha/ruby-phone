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
    for (const tab of tabButtons) {
        const key = tab.dataset.tab;
        const [label, icon, color] = entries[key] || [tab.textContent, 'gear', '#626974'];
        const row = doc.createElement('button');
        row.type = 'button'; row.dataset.category = key;
        const glyph = doc.createElement('i'); glyph.className = 'fa-solid fa-' + icon;
        glyph.setAttribute('aria-hidden', 'true'); glyph.style.backgroundColor = color;
        const text = doc.createElement('span'); text.textContent = label;
        const chevron = doc.createElement('i'); chevron.className = 'fa-solid fa-chevron-right'; chevron.setAttribute('aria-hidden','true');
        row.append(glyph, text, chevron); directory.append(row);
        row.addEventListener('click', () => { display(key); tab.click(); controller._getActiveSettingsRoot()?.querySelector('#yzp-settings-home-back')?.focus(); });
        tab.addEventListener('click', () => display(key), true);
    }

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
