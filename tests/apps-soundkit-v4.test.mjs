import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SoundkitView, SND_FACES } from '../apps/soundkit/soundkit-view.js';

const css = readFileSync(new URL('../apps/soundkit/soundkit.v4.css', import.meta.url), 'utf8');
test('soundkit: layered styles, navigation stays in flow', () => {
  assert.ok(!css.replace(/\/\*[\s\S]*?\*\//g, '').includes('@layer rp.apps'), 'App 级 v4 一律不进 @layer（本轮纪律：层内规则对未分层宿主规则无条件让位）');
  assert.ok(css.includes('min-height: 44px'));
  assert.doesNotMatch(css.replace(/\/\*[\s\S]*?\*\//g, ''), /position\s*:\s*fixed|!important/);
});
test('soundkit: each page keeps its action key and marks exactly one current button', () => {
  const view = Object.create(SoundkitView.prototype);
  view.app = { tab: () => view.tab };
  
  const keys = SND_FACES.map(t => t.key);
  assert.ok(keys.length > 1);
  for (const active of keys) {
    view.tab = active;
    const html = view._tabsHTML();
    const nav = html.slice(html.indexOf('role="navigation"'));
    assert.ok(nav.includes('aria-label="主导航"'));
    const buttons = [...nav.matchAll(/<button\b([^>]*)>/g)].map(m => m[1]);
    assert.equal(buttons.length, keys.length);
    buttons.forEach((attrs, i) => {
      assert.ok(attrs.includes(` data-tab="${keys[i]}"`));
      assert.ok(attrs.includes(` data-snd-face="${keys[i]}"`));
      assert.ok(!attrs.includes('""'));
      assert.equal(attrs.includes(' aria-current="page"'), keys[i] === active);
    });
  }
});
