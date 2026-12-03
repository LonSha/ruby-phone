import assert from 'node:assert/strict';
import { bridgeRefreshJourneys } from './bridge-refresh-journeys.mjs';
import { trialJourneys } from './trial-journeys.mjs';
import { intakeJourneys } from './intake-journeys.mjs';
const { chromium } = await import(process.env.PW_MODULE || 'playwright-core');
const url = process.env.ST_URL || 'http://127.0.0.1:8000/';
if (!['localhost','127.0.0.1'].includes(new URL(url).hostname)) throw Error('Local test host required');
const browser = await chromium.launch({executablePath:process.env.CHROME,args:['--no-sandbox','--disable-dev-shm-usage']});
try {
  const page = await browser.newPage({viewport:{width:390,height:844}});
  page.setDefaultTimeout(6000);
  const update = page.locator('#st-phone-update-modal');
  await page.addLocatorHandler(update, async () => {
    await update.locator('.st-phone-update-close').click();
    await page.evaluate(() => {
      const panel = document.querySelector('#phone-panel');
      if (panel?.classList.contains('phone-panel-hidden')) document.querySelector('#phoneDrawerToolEntry').click();
    });
  });
  page.on('pageerror', e => console.warn('PAGE',e.message));
  async function boot() {
    await page.goto(url,{waitUntil:'domcontentloaded'});
    await page.locator('#phoneDrawerToolEntry').waitFor({state:'attached',timeout:90000});
    await page.evaluate(() => {
      document.querySelector('#extensionsMenuButton').click();
      document.querySelector('#phoneDrawerToolEntry').click();
      const p = window.VirtualPhone, s = p.storage;
      const originalGet = s.get.bind(s);
      s.get = (k,f) => {
        const raw = sessionStorage.getItem('journey:'+k);
        if (raw !== null) return JSON.parse(raw);
        if (/^(sourcebook_|pvdesk_|musicdesk_|sg_|cotdesk_|diagdesk_|memtable_)/.test(k)) return f;
        if (/^(__la_asset_|asset_|ledger_settings$)/.test(k)) return f;
        if (/^(ime_|punchcard_|regexfilter_)/.test(k)) return f;
        if (['games_ww_rules_v1','games_uc_rules_v1','music_core_v1'].includes(k)) return f;
        return /^(weibo_text_|honey_text_|phone_text_|games_protocol_|diagnose_reason_|fh_|sm_|sd2_|kettle_|tv_|ad_|pm_|sd_|ls_|iot_|ct_|piggy_|gacha_|tarot_|bili_format_|poker_eval_)/.test(k) ? f : originalGet(k,f);
      };
      s.set = (k,v) => sessionStorage.setItem('journey:'+k,JSON.stringify(v));
      s.remove = k => sessionStorage.removeItem('journey:'+k);
      p.apiManager.callAI = async () => ({success:false,error:'Offline journey'});
    });
    await page.locator('#phone-panel.phone-panel-open #phone-screen').waitFor({timeout:30000});
  }
  const view = page.locator('#phone-screen .phone-view-layer.phone-view-current');
  async function open(id,selector) {
    await page.evaluate(appId => window.dispatchEvent(new CustomEvent('phone:openApp',{detail:{appId}})),id);
    const root = view.locator(selector);
    await root.waitFor();
    return root;
  }
  const act = (r,name) => r.locator(`[data-act="${name}"]`).click();
  const text = (r,css) => r.locator(css).innerText();
  const cases = {
    ...bridgeRefreshJourneys(page,open),
    ...trialJourneys(open,boot),
    ...intakeJourneys(open,boot),
    async asset() {
      let r = await open('asset','.as-root'); await r.locator('#as-start').click();
      await r.locator('#as-actor').fill('南站值班'); await r.locator('#as-label').fill('找零金');
      await r.locator('#as-cat').selectOption('liquid'); await r.locator('#as-amount').fill('382');
      await r.locator('#as-add').click(); await boot(); r = await open('asset','.as-root');
      const row = r.locator('.as-actor').filter({hasText:'南站值班'});
      const detail = await row.innerText(); assert.match(detail,/流动资金/); assert.doesNotMatch(detail,/382/);
      const items = await page.evaluate(() => JSON.parse(sessionStorage.getItem('journey:__la_asset_ledger_v1')).actors['南站值班'].entries);
      assert.equal(items.length,1); assert.equal(items[0].label,'找零金'); assert.equal(Number(items[0].state['存银']),382);
    },
    async memory() {
      const original = await page.evaluateHandle(() => Object.getOwnPropertyDescriptor(window,'LonShaMemory'));
      try {
        await page.evaluate(() => Object.defineProperty(window,'LonShaMemory',{configurable:true,value:{
          ...window.LonShaMemory,itemCustody: item => ({item,owner:'车站',holder:'林',dueAt:'周五',history:[{action:item==='钥匙'?'loan':'gift',from:'车站',to:'林'}]})
        }}));
        const r = await open('memory','.mem-root'); await r.locator('[data-tab=ask]').click();
        for (const [item,want] of [['钥匙',/^该还/],['明信片',/^不该还/]]) {
          await r.locator('#mem-item-name').fill(item); await r.locator('#mem-item-btn').click();
          assert.match(await text(r,'#mem-item-should'),want);
        }
      } finally { await page.evaluate(d => {if(d) Object.defineProperty(window,'LonShaMemory',d); else delete window.LonShaMemory;},original); await original.dispose(); }
    },
    async mood() {
      const orig = await page.evaluateHandle(() => window.VirtualPhone.storage.getContext);
      try {
        await page.evaluate(original => { const s = window.VirtualPhone.storage; s.getContext = function(...args) {
          const ctx = original.apply(this,args); return {...ctx,chatMetadata:{...ctx?.chatMetadata,st_virtual_phone_drives:{state:{mood:{anxiety:0.83,intimacy:0.27}}}}};
        }; },orig);
        const r = await open('mood','.mood-root'); assert.equal(await text(r,'.mood-label'),'不安'); assert.match(await text(r,'.mood-strength'),/83%/);
        await r.locator('button[data-tab=axes]').click();
        for (const [label,value] of [['不安','+0.83'],['亲密','+0.27']]) assert.equal(await r.locator('.mood-bar-row').filter({hasText:label}).locator('.mood-bar-val').innerText(),value);
      } finally { await page.evaluate(f=>{window.VirtualPhone.storage.getContext=f;},orig); await orig.dispose(); }
    },
    async clock() {
      const r = await open('clock','.cl-app'); await r.locator('[data-tab=stopwatch]').click();
      const toggle = r.locator('[data-counter=toggle]'), out = r.locator('[data-elapsed]');
      await toggle.click(); await out.filter({hasNotText:'0.0 s'}).waitFor(); await toggle.click();
      const paused = parseFloat(await out.innerText()); assert.ok(paused>0);
      await page.waitForTimeout(250); assert.equal(parseFloat(await out.innerText()),paused);
      await toggle.click(); await page.waitForFunction(previous => parseFloat(document.querySelector('.cl-app [data-elapsed]').textContent)>previous,paused);
      await r.locator('[data-counter=reset]').click(); assert.equal(await out.innerText(),'0.0 s');
      await r.locator('[data-tab=timer]').click(); const duration = r.locator('[data-duration]');
      await duration.fill('0'); await toggle.click(); assert.equal(await toggle.innerText(),'开始');
      await duration.fill('1'); await toggle.click(); await r.getByText('时间到',{exact:true}).waitFor();
      assert.equal(await out.innerText(),'0.0 s'); assert.equal(await toggle.innerText(),'开始');
    },
    async keyboard() {
      let r = await open('keyboard','.kb-root'); const phrase='南站交接';
      const submit = async (cmd,value) => {
        await Promise.all([page.waitForEvent('dialog').then(d => d.accept(value)),act(r,cmd)]);
      };
      await submit('add',phrase); await boot(); r = await open('keyboard','.kb-root');
      await submit('query','南站'); assert.deepEqual(await r.locator('.kb-cand').allTextContents(),[phrase]);
      await submit('query','站交'); assert.equal(await r.locator('.kb-cand').count(),0);
      await r.locator(`[data-slang="${phrase}"]`).click(); await submit('query','南站'); assert.equal(await r.locator('.kb-cand').count(),0);
    },
    async regexfilter() {
      let r = await open('regexfilter','.rgx-root'); await r.locator('#rgx-name').fill('站台改签');
      await r.locator('.rgx-rule-pattern').fill('北[门站]'); await r.locator('.rgx-rule-replace').fill('南站');
      await r.locator('#rgx-test').fill('北门集合，东门不变'); assert.equal(await text(r,'#rgx-preview-box'),'南站集合，东门不变');
      await r.locator('#rgx-save').click(); await boot(); r = await open('regexfilter','.rgx-root');
      await r.locator('.rgx-preset').filter({hasText:'站台改签'}).locator('.rgx-edit').click();
      await r.locator('#rgx-test').fill('北站出发'); assert.equal(await text(r,'#rgx-preview-box'),'南站出发');
    },
    async punchcard() {
      let r = await open('punchcard','.pch-root'); await r.locator('[data-in=at]').fill('08:30');
      await r.locator('[data-in=label]').fill('南站交接'); await act(r,'save');
      const item = () => r.locator('.pch-today .pch-item').filter({hasText:'南站交接'});
      await item().locator('[data-act=toggle]').check(); await item().locator('[data-act=remark]').fill('钥匙已交');
      await item().locator('[data-act=remark]').press('Tab'); await boot(); r = await open('punchcard','.pch-root');
      assert.ok(await item().locator('[data-act=toggle]').isChecked()); assert.equal(await item().locator('[data-act=remark]').inputValue(),'钥匙已交');
      assert.match(await text(r,'.pch-stats'),/1 \/ 1 项/);
    },
    async musiccore() {
      const lyrics = '[00:03.00]开门\n[00:18.00]抵达';
      let r = await open('musiccore','.mc-root'); await r.locator('[data-lrc]').fill(lyrics);
      for (const [seconds,line] of [['7','开门'],['19','抵达']]) {
        await r.locator('[data-seconds]').fill(seconds); await act(r,'lrc');
        assert.equal(await text(r,'.mc-cur .mc-x'),line);
      }
      await boot(); r = await open('musiccore','.mc-root');
      assert.equal(await r.locator('[data-lrc]').inputValue(),lyrics);
      assert.equal(await r.locator('[data-seconds]').inputValue(),'19');
      await act(r,'lrc'); assert.equal(await text(r,'.mc-cur .mc-x'),'抵达');
    },
    async wwrules() {
      let r = await open('wwrules','.ww-root'); await act(r,'deal');
      await r.locator('[data-mode=open]').click(); await r.locator('[data-step=seer]').click();
      assert.match(await r.innerText(),/当前该 预言家 动/);
      const wolves = r.locator('.ww-seat').filter({has:r.page().locator('.ww-role',{hasText:'狼人'})});
      assert.equal(await wolves.count(),2);
      for (let i=0;i<2;i++) await wolves.nth(i).locator('[data-act=toggle]').click();
      await boot(); r = await open('wwrules','.ww-root'); assert.equal(await text(r,'.ww-alive'),'活 6/8');
      assert.match(await r.innerText(),/判定：好人胜/);
    },
    async ucrules() {
      let r = await open('ucrules','.uc-root');
      await r.locator('[data-act=word-cv]').fill('车站'); await r.locator('[data-act=word-uc]').fill('码头');
      await act(r,'set-word'); await act(r,'deal'); const uc = r.locator('tr.uc'); assert.equal(await uc.count(),1);
      const seat = await uc.getAttribute('data-seat'); await uc.locator('[data-act=toggle]').click();
      await boot(); r = await open('ucrules','.uc-root'); assert.equal(await r.locator('tr.dead').getAttribute('data-seat'),seat);
      const foot = await text(r,'.uc-foot'); assert.ok(['车站','码头','平民阵营获胜'].every(x=>foot.includes(x)),foot);
    },
    async health() {
      const r = await open('health','.hl-root'); await r.locator('[data-tab=family]').click();
      for (const surname of ['林','司马']) {
        await r.locator('#hl-name-surname').fill(surname); await r.locator('#hl-name-gen').click();
        const name = (await text(r,'.hl-name-result')).split('（')[0].trim();
        assert.ok(name.startsWith(surname) && name.length>surname.length,name);
      }
    },
    async wechat() {
      const name='Audit车站值班';
      let r = await open('wechat','.wechat-app'); await r.locator('#wechat-add').click();
      await view.locator('#friend-name-input').fill(name); await view.locator('#save-friend-btn').click();
      const entry = view.locator('.contact-item[data-contact-id]').filter({hasText:name});
      await entry.first().waitFor(); const id = await entry.first().getAttribute('data-contact-id'); assert.ok(id);
      await boot(); r = await open('wechat','.wechat-app'); await r.locator('[data-view=contacts]').click();
      await entry.first().waitFor(); assert.equal(await entry.first().getAttribute('data-contact-id'),id);
    },
    async freehome() {
      let r = await open('freehome','.fh-root');
      await r.locator('textarea').fill(JSON.stringify({pages:[{items:[{type:'app',id:'wallet'}]},{items:[]}],dock:[]})); await act(r,'intake');
      assert.match(await text(r,'.fh-head'),/页 2 .*app 1/);
      await r.locator('textarea').fill('{}'); await act(r,'intake'); assert.match(await r.innerText(),/why=bad_shape/);
      await boot(); r = await open('freehome','.fh-root'); assert.match(await text(r,'.fh-head'),/页 2 .*app 1/);
    },
    async summdesk() {
      let r = await open('summdesk','.sm-root');
      await r.locator('textarea').fill('【标题】站台交接\n【正文】交接表已送到南站。');
      await r.locator('[data-in=range]').fill('3-7'); await act(r,'intake');
      await boot(); r = await open('summdesk','.sm-root'); const row = await text(r,'.sm-row');
      assert.ok(['站台交接','3-7','交接表已送到南站。'].every(t=>row.includes(t)),row);
    },
    async sullydesk() {
      let r = await open('sullydesk','.sd2-root'); const fake = 'demo-test-value-012345';
      await r.locator('textarea').fill('{"city":"Harbor"}'); await act(r,'audit'); assert.match(await text(r,'.sd2-ok'),/^safe/);
      await r.locator('textarea').fill(JSON.stringify({sample:{apiKey:fake}})); await act(r,'audit');
      await boot(); r = await open('sullydesk','.sd2-root'); const report = await r.innerText();
      assert.match(report,/unexpected-secret/); assert.match(report,/sample.apiKey/); assert.ok(!report.includes(fake));
    },
    async traveldesk() {
      const r = await open('traveldesk','.tv-root'); await r.locator('[data-tab=rate]').click();
      for (const [key,value] of Object.entries({currency:'JPY',rate:'4.75',rateUnit:'100'})) await r.locator(`[data-in=${key}]`).fill(value);
      for (const [amount,result] of [['2500','118.75'],['800','38']]) {
        await r.locator('[data-in=amount]').fill(amount); await act(r,'quote');
        assert.equal(await text(r,'.tv-row span:last-child'),result+'（记录汇率 4.75）');
      }
    },
    async kettle() {
      let r = await open('kettle','.ktl-root'); await r.locator('[data-k=partner]').fill('Audit partner');
      await r.locator('[data-k=shop]').fill('Audit cafe'); await act(r,'settle-demo');
      assert.equal(await text(r,'.ktl-cap-shop'),'Audit cafe'); await act(r,'open');
      await r.locator('[data-k=reply]').fill('车票已经备好。'); await act(r,'parse');
      await boot(); r = await open('kettle','.ktl-root'); await r.locator('[data-tab=ledger]').click();
      assert.equal(await text(r,'.ktl-rec-who'),'Audit partner'); assert.match(await text(r,'.ktl-led-cap'),/已存 1 /);
    },
    async annidate() {
      let r = await open('annidate','.ad-root');
      await r.locator('[data-tab=settings]').click();
      await r.locator('textarea').fill(JSON.stringify([{title:'Audit anniversary',date:await page.evaluate(()=>Date.now()),reminders:{onDay:true}},{}]));
      await act(r,'intake'); assert.match(await r.innerText(),/拒收 1 条/);
      await r.locator('textarea').fill('{}'); await act(r,'intake');
      assert.match(await r.innerText(),/没收下/);
      await boot(); r = await open('annidate','.ad-root'); await act(r,'check');
      const reminder = r.locator('.ad-row').filter({hasText:'onDay'});
      assert.match(await reminder.innerText(),/Audit anniversary/);
    },
    async periodmath() {
      let r = await open('periodmath','.pm-root');
      await r.locator('[data-tab=settings]').click();
      const d = 86400000, base = Date.UTC(2025,3,1,12);
      await r.locator('textarea').fill(JSON.stringify([{start:base,end:base+3*d},{start:base+31*d,end:base+34*d},{}]));
      await act(r,'intake'); assert.match(await r.innerText(),/拒收 1 条/);
      await r.locator('textarea').fill('{}'); await act(r,'intake');
      assert.match(await r.innerText(),/原记录已保留/);
      await boot(); r = await open('periodmath','.pm-root');
      assert.deepEqual(await r.locator('.pm-cell b').allTextContents(),['31','4']);
      await r.locator('[data-tab=records]').click(); assert.equal(await r.locator('.pm-row').count(),2);
    },
    async stickerdesk() {
      let r = await open('stickerdesk','.sd-root');
      const url='https://example.invalid/a.png';
      await r.locator('textarea').fill(`hello ${url}\nduplicate ${url}\nbad line`);
      await act(r,'intake'); assert.match(await text(r,'.sd-intake'),/新增 1 · 拒收 2/);
      await boot(); r = await open('stickerdesk','.sd-root');
      assert.equal(await text(r,'.sd-url'),url); assert.equal(await text(r,'.sd-row:has(.sd-url) span:first-child'),'hello');
    },
    async lexiscore() {
      let r = await open('lexiscore','.ls-root');
      await r.locator('[data-in="entries"]').fill(JSON.stringify([{id:'a',title:'cobalt sky',text:'blue'},{id:'b',title:'orange',text:'fruit'}]));
      await act(r,'intake'); assert.match(await text(r,'.ls-head'),/词条 2/);
      await boot(); r = await open('lexiscore','.ls-root');
      for (const [word,hits] of [['COBALT',1],['granite',0]]) {
        await r.locator('[data-in="query"]').fill(word); await act(r,'query');
        const result=r.locator('.ls-sec').filter({has:page.getByRole('heading',{name:'上次查询'})});
        assert.ok((await result.innerText()).includes(`命中 ${hits}`));
      }
    },
    async iot() {
      let r = await open('iot','.iot-root'); await r.locator('[data-scene="cozy_night"]').click();
      const value = key => r.locator(`.iot-row:has([data-key="${key}"]) .iot-v`).innerText();
      assert.match(await value('colorTempK'),/2400/); assert.match(await value('brightness'),/35%/);
      await r.locator('[data-act="power"][data-dev="lamp"]').click();
      await boot(); r = await open('iot','.iot-root');
      assert.equal(await text(r,'[data-act="power"][data-dev="lamp"]'),'关'); assert.match(await value('closedPercent'),/100%/);
    },
    async bilifmt() {
      let r = await open('bilifmt','.bf-root');
      const input = r.locator('[data-bf-value]');
      await input.fill('2.5万'); await act(r,'count');
      assert.deepEqual(JSON.parse(await text(r,'.bf-out')),{parsed:25000,shown:'2.5万'});
      await input.fill('03:07'); await act(r,'dur');
      const result = JSON.parse(await text(r,'.bf-out'));
      assert.equal(result.seconds,187);
      await input.fill('abc'); await act(r,'dur');
      assert.match(await text(r,'.bf-flash'),/请输入/);
      await boot(); r = await open('bilifmt','.bf-root');
      assert.equal(await r.locator('[data-bf-value]').inputValue(),'03:07');
      assert.deepEqual(JSON.parse(await text(r,'.bf-out')),result);
    },
    async piggy() {
      let r = await open('piggy','.pg-page'); await act(r,'open-pot');
      await r.locator('[data-in="amount"]').fill('27.65');
      await r.locator('[data-in="remark"]').fill('audit-ticket'); await act(r,'add-tx');
      assert.equal(Number(await text(r,'.pg-balance-num')),492.35);
      await boot(); r = await open('piggy','.pg-page');
      assert.equal(Number(await text(r,'.pg-balance-num')),492.35);
      await view.locator('.pg-tab[data-tab="flow"]').click();
      assert.match(await text(view,'.pg-tx'),/audit-ticket/);
      assert.equal(await text(view,'.pg-tx-amt'),'-27.65');
    },
    async cardtable() {
      let r = await open('cardtable','.ct-root'); await act(r,'new-lenormand');
      assert.equal(await r.locator('.ct-card').count(),36);
      await r.locator('[data-idx="4"]').click(); await r.locator('[data-idx="8"]').click();
      const names = await r.locator('.ct-row span:nth-child(2)').allTextContents();
      assert.equal(new Set(names.filter(Boolean)).size,2);
      await boot(); r = await open('cardtable','.ct-root');
      assert.deepEqual(await r.locator('.ct-row span:nth-child(2)').allTextContents(),names);
      page.once('dialog', d => d.type() === 'confirm' && d.message().includes('清空牌桌') ? d.accept() : d.dismiss());
      await act(r,'clear'); assert.equal(await r.locator('.ct-card').count(),0);
    },
    async gacha() {
      let r = await open('gacha','.ga-root'); await act(r,'pull');
      assert.match(await text(r,'.ga-coins'),/900$/);
      const name = await text(r,'.ga-card .ga-n'); assert.ok(name.trim());
      await boot(); r = await open('gacha','.ga-root');
      assert.match(await text(r,'.ga-coins'),/900$/);
      await r.locator('[data-tab="bag"]').click();
      assert.ok((await text(r,'.ga-row')).includes(name));
      assert.equal(await text(r,'.ga-bag-count'),'×1');
      await r.locator('[data-tab="history"]').click();
      const log = await text(r,'.ga-hist'); assert.ok(log.includes(name)); assert.match(log,/100/);
    },
    async tarot() {
      let r = await open('tarot','.tarot-root');
      await r.getByRole('button',{name:/三张/}).click();
      await r.locator('#tarot-q').fill('audit-spread'); await r.locator('#tarot-draw').click();
      const cards = r.locator('.tarot-card'); assert.equal(await cards.count(),3);
      for(let i=0;i<3;i++) await cards.nth(i).click();
      const names = (await r.locator('.tarot-card-name').allTextContents()).map(s=>s.replace('🔄 ','').trim());
      assert.equal(new Set(names.filter(Boolean)).size,3);
      await boot(); r = await open('tarot','.tarot-root'); const log=await text(r,'.tarot-history-item');
      assert.ok(['audit-spread',...names].every(s=>log.includes(s)));
    },
    async pokereval() {
      const r = await open('pokereval','.pe-root');
      for(const rank of ['3','4','5','6','7']) await r.getByRole('button',{name:new RegExp('^♠\\s*'+rank+'$')}).click();
      assert.match(await text(r,'.pe-result'),/同花顺/);
      await act(r,'clear'); assert.equal(await r.locator('.pe-card.is-on').count(),0);
    },
  };
  await boot();
  for(const id of (process.env.IDS?.split(',') || Object.keys(cases))) {
    try { await cases[id](); console.log('PASS',id); }
    catch(e) { process.exitCode=1; console.error('FAIL',id,e.message, await page.evaluate(()=>[document.querySelector('#phone-panel')?.dataset.appId, document.querySelector('.phone-view-current')?.innerText.slice(0,120)])); }
  }
} finally { await browser.close(); }
