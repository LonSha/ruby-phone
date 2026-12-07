/**
 * tests/_settings_page_source.mjs — 「设置页的源码」这一概念的**唯一定义面**
 *
 * 【为什么需要它】R27-O17 之前，「设置页源码」= 一个文件（`apps/settings/settings-app.js`，
 *   12,863 行）。O17 立了 View 边界：12 段 `render*Section` 的整函数体搬到
 *   `apps/settings/settings-views/`，主文件只留一行委派。
 *   于是**任何**「设置页里有没有这个控件 / 这个调用」的判据，如果还只读主文件，
 *   就会对着一个只剩委派的文件断言 —— 它要么恒红，要么（更糟）在控件被删之后仍然
 *   因为别处残留而恒绿。两种都叫假判据。
 *
 * 【口径】「设置页」= `apps/settings/settings-app.js` + `apps/settings/settings-views/*.js`
 *   （页文件按文件名排序拼接，字节稳定 —— 判据里不要依赖拼接顺序之外的任何东西）。
 *   拼接口径写在这里一份，谁要重写就改这里，别在判据里各抄一串路径。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
/** 设置页主文件（App 实例 / 事件绑定 / 数据口）。 */
export const SETTINGS_APP_REL = 'apps/settings/settings-app.js';
/** 设置页视图层目录（O17 按页拆出的 `render*Section`）。 */
export const SETTINGS_VIEWS_REL = 'apps/settings/settings-views';

/** 组成「设置页」的全部文件（相对仓库根），顺序稳定。 */
export function settingsPageFiles() {
    const out = [SETTINGS_APP_REL];
    const dir = path.join(ROOT, SETTINGS_VIEWS_REL);
    if (fs.existsSync(dir)) {
        for (const name of fs.readdirSync(dir).sort()) {
            if (name.endsWith('.js')) out.push(SETTINGS_VIEWS_REL + '/' + name);
        }
    }
    return out;
}

/** 组成「设置页」的全部源码，按 `settingsPageFiles()` 的顺序拼接。 */
export function settingsPageSource() {
    return settingsPageFiles().map((rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8')).join('\n');
}
