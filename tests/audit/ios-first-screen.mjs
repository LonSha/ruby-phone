// Run against a local test instance with RubyPhone installed. No chat content is recorded.
import { writeFile } from 'node:fs/promises';
const { chromium } = await import(process.env.PW_MODULE || 'playwright-core');
const { ST_URL, CHROME, REPORT } = process.env;
if (!ST_URL || !REPORT) throw Error('Set ST_URL and REPORT; optionally CHROME and PW_MODULE.');
const browser = await chromium.launch({ executablePath: CHROME, args: ['--disable-dev-shm-usage', '--no-sandbox'] });
const viewport = { width: 390, height: 844 };
const report = { viewport, chromium: browser.version(), apps: [], rows: [] };
const current = '#phone-screen .phone-view-layer.phone-view-current';
const ext = '/scripts/extensions/third-party/ruby-phone/';
try {
  for (const scheme of ['light', 'dark']) {
    const context = await browser.newContext({ viewport, colorScheme: scheme });
    try {
      const page = await context.newPage();
      await page.goto(ST_URL, { waitUntil: 'domcontentloaded' });
      await page.locator('#phoneDrawerToolEntry').waitFor({ state: 'attached', timeout: 60000 });
      await page.evaluate(() => {
        document.querySelector('#extensionsMenuButton')?.click();
        document.querySelector('#phoneDrawerToolEntry').click();
      });
      await page.locator(current).waitFor({ state: 'visible', timeout: 30000 });
      await page.evaluate(s => window.VirtualPhone.theme.setScheme(s), scheme);
      const ids = await page.evaluate(async path => (await import(path + 'config/apps.js')).APPS.map(a => a.id), ext);
      if (!ids.length || new Set(ids).size !== ids.length) throw Error('Invalid app inventory');
      if (!report.apps.length) report.apps = ids;
      if (JSON.stringify(ids) !== JSON.stringify(report.apps)) throw Error('Inventory changed during audit');
      for (const id of ids) {
        const row = { id, scheme };
        try {
          const previous = await page.locator(current).getAttribute('data-view-id', {timeout: 2000});
          await page.evaluate(appId => window.dispatchEvent(new CustomEvent('phone:openApp', {detail: {appId}})), id);
          await page.waitForFunction(({current, previous, id, scheme}) => {
            const v = document.querySelector(current), p = document.querySelector('#phone-panel');
            return p?.dataset.appId === id && p.dataset.lonshaTheme === scheme && v?.dataset.viewId && v.dataset.viewId !== previous && v.childElementCount && v.getBoundingClientRect().width > 0;
          }, { current, previous, id, scheme }, { timeout: 8000 });
          await page.waitForLoadState('networkidle', {timeout: 8000});
          await page.waitForFunction(() => [...document.querySelectorAll('link[rel="stylesheet"]')].every(l => l.disabled || l.sheet), undefined, {timeout: 8000});
          await page.waitForTimeout(300);
          Object.assign(row, await page.evaluate(({current, id, scheme}) => {
            const v = document.querySelector(current), p = document.querySelector('#phone-panel');
            if (!v || p.dataset.appId !== id || p.dataset.lonshaTheme !== scheme || p.dataset.rpRefresh !== '4') throw Error('Route/theme changed before sample');
            let leaves = 0, tiny = 0, retained = 0, shadows = 0, gradients = 0;
            const details = {};
            for (const el of v.querySelectorAll('*')) {
              const rect = el.getBoundingClientRect();
              if (!rect.width || !rect.height) continue;
              const cs = getComputedStyle(el);
              if (cs.visibility !== 'visible') continue;
              if (cs.boxShadow !== 'none') shadows++;
              if (cs.backgroundImage.includes('gradient')) gradients++;
              if (el.children.length || !el.textContent.trim()) continue;
              leaves++;
              const px = parseFloat(cs.fontSize);
              if (!(px > 0 && px < 11)) continue;
              tiny++;
              const text = el.textContent.trim();
              if ((id === 'wechat' && px === 10 && el.parentElement.matches('.wechat-tab') && ['微信','通讯录','发现','我'].includes(text)) || (id === 'games' && px === 8 && (el.matches('.games-lobby-card') || el.closest('.games-2048-lobby-art,.games-sudoku-lobby-art')))) retained++;
              else {
                const key = [el.tagName, el.getAttribute('class') || '', el.parentElement.getAttribute('class') || '', px].join('|');
                details[key] = 1 + (details[key] || 0);
              }
            }
            if (!leaves) throw Error('No rendered text in target view');
            return { view: v.dataset.viewId, leaves, shadows, gradients, tiny, retained, ...(Object.keys(details).length && {details}) };
          }, {current, id, scheme}));
        } catch (e) { row.error = String(e.message).split('\n')[0]; }
        report.rows.push(row);
        await writeFile(REPORT, JSON.stringify(report, null, 2) + '\n');
        console.log(scheme, id, row.error || `${row.view} tiny=${row.tiny} retained=${row.retained}`);
      }
    } finally { await context.close(); }
  }
} finally { await browser.close(); }
if (report.rows.length !== report.apps.length * 2 || report.rows.some(r => r.error || r.tiny !== r.retained)) process.exitCode = 1;
