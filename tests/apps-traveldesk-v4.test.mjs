import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { TraveldeskView, TV_FACES } from '../apps/traveldesk/traveldesk-view.js';

const css = readFileSync(new URL('../apps/traveldesk/traveldesk.v4.css', import.meta.url), 'utf8');
test('traveldesk: styles ship unlayered, navigation stays in flow', () => {
  /* 曾经断言 `@layer rp.apps` —— 那是错的：层内规则对未分层的 rp.legacy 无条件让位，
     真机上 .tv-nav 的 background/color 全被旧值压住（深色档白字落在 rgb(235,235,235) 上，1.2:1）。
     2026-12 实测后出层，改为断言「必须在层外」。 */
  assert.ok(!css.includes('@layer'), 'App 级 v4 不许进 @layer：层内会输给未分层的 legacy');
  assert.ok(css.includes('min-height: 44px'));
  assert.doesNotMatch(css.replace(/\/\*[\s\S]*?\*\//g, ''), /position\s*:\s*fixed|!important/);
});
test('traveldesk: each page keeps its action key and marks exactly one current button', () => {
  const view = Object.create(TraveldeskView.prototype);
  view.app = { tab: () => view.tab };
  
  const keys = TV_FACES.map(t => t.key);
  assert.ok(keys.length > 1);
  for (const active of keys) {
    view.tab = active;
    const html = view._navHtml();
    const nav = html.slice(html.indexOf('role="navigation"'));
    assert.ok(nav.includes('aria-label="主导航"'));
    const buttons = [...nav.matchAll(/<button\b([^>]*)>/g)].map(m => m[1]);
    assert.equal(buttons.length, keys.length);
    buttons.forEach((attrs, i) => {
      assert.ok(attrs.includes(` data-tab="${keys[i]}"`));
      assert.ok(attrs.includes(` data-tv-face="${keys[i]}"`));
      assert.ok(!attrs.includes('""'));
      assert.equal(attrs.includes(' aria-current="page"'), keys[i] === active);
    });
  }
});
