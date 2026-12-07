import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

import { settingsPageSource } from './_settings_page_source.mjs';
/* [R27-O17] ComfyUI 那一节的 markup 已搬到 settings-views/image-generation.js ——
 *   判据的读取面必须跟着搬（只读主文件会对空集断言）。并集口径见 _settings_page_source.mjs。 */
const settingsSource = settingsPageSource();
const phoneCssSource = fs.readFileSync(new URL('../phone.css', import.meta.url), 'utf8');

test('ComfyUI storage textareas remain hidden from broad host theme rules', () => {
    assert.match(
        settingsSource,
        /id="phone-image-comfyui-workflow" class="phone-image-comfyui-hidden-storage"[^>]*hidden/
    );
    assert.match(
        settingsSource,
        /id="phone-image-comfyui-node-mapping" class="phone-image-comfyui-hidden-storage"[^>]*hidden/
    );
    assert.match(
        phoneCssSource,
        /#phone-panel-content \.phone-screen \.settings-app #phone-image-comfyui-workflow,[\s\S]*#phone-image-comfyui-node-mapping,[\s\S]*textarea\.phone-image-comfyui-hidden-storage\s*\{\s*display:\s*none\s*!important;/
    );
});
