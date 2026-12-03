import assert from 'node:assert/strict';
import { checkTools } from './tool-journeys.mjs';
const { chromium } = await import(process.env.PW_MODULE || 'playwright-core');
const url = process.env.ST_URL || 'http://127.0.0.1:8000/';
if (!['localhost','127.0.0.1'].includes(new URL(url).hostname)) throw Error('Local test host required');
const browser = await chromium.launch({executablePath:process.env.CHROME, args:['--no-sandbox','--disable-dev-shm-usage']});
try {
  const page = await browser.newPage({viewport:{width:390,height:844}});
  page.setDefaultTimeout(10000);
  async function boot() {
    await page.goto(url,{waitUntil:'domcontentloaded'});
    await page.locator('#phoneDrawerToolEntry').waitFor({state:'attached',timeout:60000});
    await page.evaluate(() => {
      document.querySelector('#extensionsMenuButton').click();
      document.querySelector('#phoneDrawerToolEntry').click();
      const p = window.VirtualPhone;
      const keys = new Set(['ruby_xhs_notes','ruby_tieba_posts','focus_tasks','focus_sessions','focus_settings','accounting_accounts','accounting_records','accounting_settings']);
      const get = p.storage.get.bind(p.storage), set = p.storage.set.bind(p.storage);
      p.storage.get = (k,...a) => keys.has(k) ? JSON.parse(sessionStorage.getItem('audit:'+k)) : get(k,...a);
      p.storage.set = (k,v,...a) => keys.has(k) ? sessionStorage.setItem('audit:'+k,JSON.stringify(v)) : set(k,v,...a);
      window.auditCalls = [];
      p.apiManager.callAI = async (_, {appId}) => {
        window.auditCalls.push(appId);
        const n = window.auditCalls.filter(x=>x===appId).length;
        return {success:true,summary:JSON.stringify([{title:`audit-${appId}-${n}`,desc:'audit-body',author:'fixture',tags:[]}])};
      };
    });
  }
  const open = id => page.evaluate(appId => window.dispatchEvent(new CustomEvent('phone:openApp',{detail:{appId}})),id);
  const view = page.locator('#phone-screen .phone-view-layer.phone-view-current');
  const note = view.locator('.xhs-card').filter({hasText:'audit-xhs-2'});
  const post = view.locator('.tb-card').filter({hasText:'audit-tieba-2'});
  await boot();
  await open('xhs');
  await view.getByText('audit-xhs-1',{exact:true}).waitFor();
  await view.locator('#xhs-ai-refresh').click();
  await note.locator('[data-like-id]').click();
  await note.locator('.xhs-card-title').click();
  await view.locator('#xhs-comment-input').fill('audit-comment');
  await view.locator('#xhs-comment-send').click();
  await view.locator('.c-text').filter({hasText:'audit-comment'}).waitFor();
  await view.locator('#xhs-detail-close').click();
  await open('tieba');
  await view.getByText('audit-tieba-1',{exact:true}).waitFor();
  await view.locator('[data-act="chip"][data-bar="bar_uni"]').click();
  await view.locator('[data-act="ai-feed"]').click();
  await post.click();
  await view.locator('[data-act="like"]').click();
  await view.locator('[data-role="reply"]').fill('audit-reply');
  await view.locator('[data-act="reply-send"]').click();
  await view.getByText('audit-reply',{exact:true}).waitFor();
  assert.deepEqual(await page.evaluate(()=>window.auditCalls),['xhs','xhs','tieba','tieba']);
  await boot();
  await open('xhs');
  await note.locator('[data-like-id].liked').waitFor();
  await note.locator('.xhs-card-title').click();
  await view.locator('.c-text').filter({hasText:'audit-comment'}).waitFor();
  await view.locator('#xhs-detail-close').click();
  await open('tieba');
  await view.locator('[data-act="chip"][data-bar="bar_uni"]').click();
  await post.click();
  await view.getByText('赞 1',{exact:true}).waitFor();
  await view.getByText('audit-reply',{exact:true}).waitFor();
  assert.deepEqual(await page.evaluate(()=>window.auditCalls),[]);
  console.log('PASS xhs and tieba: automatic + manual discovery, open, like, comment/reply, reload with no repeat request');
  await checkTools({open,view,boot});
} finally { await browser.close(); }
