/**
 * apps/settings/settings-views/language.js — R28-EO2 设置页「语言」分区的视图层
 *
 * 【为什么单独一个文件】`settings-app.js` 已经 11,321 行，主文件有行数上限（O17 定的 12000）。
 *   判据面全在 `apps/settings/multilingual-face.js`（纯函数），本文件只负责**拼 HTML 串**。
 *
 * 【这一层真做的事】
 *   1. 现况一行（语言、宿主、覆盖几项），以及解析结果（exact / auto / fallback / no-pack）。
 *   2. 三个语言 chip：点一下调 `__app.mlSwitchLanguage(lang)`，不在这里改状态。
 *   3. 覆盖表：每行带「撤掉」；多余的覆盖（与原文相同）和补缺键的覆盖分别标出。
 *   4. 缺键行：精确到 App 加键的前几条（全量在 `missingOf` 的 rows 里）。
 *   5. 导出文本 + 导入判定两个口。导入**只判不写**，所以这里只有「判定」没有「应用」。
 *
 * 【边界】本层不读 storage、不取墙钟、不调面里的纯函数 —— 读数全由 `__app._mlSnapshot()` 给。
 */

function esc(text) {
    return String(text == null ? '' : text)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        // 引号实体拆开写：整串实体在生成链里会被吃掉（本仓踩过两次）
        .replace(/"/g, '&' + 'quot;');
}

const BTN = 'padding: 5px 9px; font-size: 12px; border-radius: 8px; border: 1px solid var(--lt-line, rgba(15,23,42,0.12)); background: var(--lt-surface-1, #ffffff); color: var(--lt-text-1, #0f172a);';
const BOX = 'width: 100%; box-sizing: border-box; padding: 7px 9px; font-size: 12px; border-radius: 8px; border: 1px solid var(--lt-line, rgba(15,23,42,0.12)); background: var(--lt-surface-1, #ffffff); color: var(--lt-text-1, #0f172a);';

/** 外框：卡片本体（绑-event 的锚点 `data-ml-card`，重绘锚点 `data-ml-body`）。 */
export function renderLanguageSection(__app) {
    return `
                        <div class="setting-section yzp-settings-language-face" data-ml-card="1">
                            <div class="setting-section-title">语言（多语言运行时）</div>
                            <div data-ml-body="1">${renderLanguageBody(__app)}</div>
                        </div>`;
}

/** 卡内主体：读数全部来自 __app._mlSnapshot()，本函数不自己算。 */
export function renderLanguageBody(__app) {
    const vm = __app && typeof __app._mlSnapshot === 'function' ? __app._mlSnapshot() : null;
    if (!vm) {
        return '<div class="setting-desc">语言面没有取到读数（这不是「没有设置」，是取数没成）</div>';
    }
    const chips = vm.langs.map((lang) => {
        const on = vm.state.lang === lang;
        const label = (vm.langLabels[lang] || lang) + (on ? '（当前）' : '');
        return `<button type="button" data-ml-act="switch" data-ml-lang="${esc(lang)}" `
            + `style="${on ? BTN + 'font-weight: 700;' : BTN}">${esc(label)}</button>`;
    }).join(' ');
    const rows = vm.rows.length
        ? vm.rows.map((row) => {
            const why = row.redundant
                ? '与包里原文相同，这条覆盖是多余的'
                : (row.replacesMissing ? '补的是包里缺的键' : '替换包里原文：' + String(row.packValue));
            return `<div class="setting-item" data-ml-row="${esc(row.key)}">`
                + `<div class="setting-label">${esc(row.key)}</div>`
                + `<div class="setting-value">${esc(row.value)}</div>`
                + `<div class="setting-desc">${esc(why)}</div>`
                + `<button type="button" data-ml-act="drop" data-ml-key="${esc(row.key)}" style="${BTN}">撤掉</button>`
                + `</div>`;
        }).join('')
        : '<div class="setting-desc">还没有任何覆盖项</div>';
    return `
                            <div class="setting-item">
                                <div class="setting-label">现况</div>
                                <div class="setting-value">${esc(vm.stateLine)}</div>
                                <div class="setting-desc">${esc(vm.modeLine)}</div>
                            </div>
                            <div class="setting-item" style="display: flex; flex-wrap: wrap; gap: 6px;">${chips}</div>
                            <div class="setting-item">
                                <div class="setting-label">示例取词</div>
                                <div class="setting-value">${esc(vm.sampleLine)}</div>
                                <div class="setting-desc">只有登记过的键会跟着变；未登记的中文文案不会变（这不叫「已全量国际化」）</div>
                            </div>
                            <div class="setting-item">
                                <div class="setting-label">缺键</div>
                                <div class="setting-desc">${esc(vm.missingLine)}</div>
                            </div>
                            <div class="setting-item">
                                <div class="setting-label">覆盖（${vm.rows.length} 项）</div>
                                ${rows}
                            </div>
                            <div class="setting-item">
                                <div class="setting-label">加一条覆盖</div>
                                <input id="ml-override-key" type="text" value="${esc(vm.draft.key)}" placeholder="键，例如 app.wechat.empty" style="${BOX}">
                                <input id="ml-override-text" type="text" value="${esc(vm.draft.text)}" placeholder="换成什么文案" style="${BOX} margin-top: 6px;">
                                <button type="button" data-ml-act="save" style="${BTN} margin-top: 6px;">存为覆盖</button>
                                <div class="setting-desc">空值不收：要回到包里原文请用「撤掉」</div>
                            </div>
                            <div class="setting-item">
                                <div class="setting-label">导出（${vm.exportBytes} 字符）</div>
                                <textarea readonly data-ml-export style="${BOX} height: 72px; font-family: monospace;">${esc(vm.exportText)}</textarea>
                                <button type="button" data-ml-act="export" style="${BTN} margin-top: 6px;">重新生成本份导出</button>
                                <div class="setting-desc">只导出语言设置，不含聊天内容</div>
                            </div>
                            <div class="setting-item">
                                <div class="setting-label">导入判定（只判不写）</div>
                                <textarea id="ml-import-text" style="${BOX} height: 60px; font-family: monospace;" placeholder="把导出的那段贴回来">${esc(vm.draft.importText)}</textarea>
                                <button type="button" data-ml-act="judge" style="${BTN} margin-top: 6px;">判定这份设置</button>
                                <div class="setting-desc">${esc(vm.importLine)}</div>
                            </div>
                            ${vm.flash ? `<div class="setting-desc" data-ml-flash="1">${esc(vm.flash)}</div>` : ''}
                            ${vm.flashBad ? `<div class="setting-desc" data-ml-flash-bad="1">${esc(vm.flashBad)}</div>` : ''}`;
}
