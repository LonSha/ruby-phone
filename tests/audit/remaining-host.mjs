import assert from 'node:assert/strict';
import { readFile,writeFile } from 'node:fs/promises';
import { first } from './remaining-first.mjs';
import { last } from './remaining-last.mjs';
const cases={...first,...last};
const {version}=JSON.parse(await readFile(new URL('../../manifest.json',import.meta.url)));
const views=Object.fromEntries(JSON.parse(await readFile(new URL('./ios-first-screen-readings.json',import.meta.url))).rows.filter(x=>x.scheme==='light').map(x=>[x.id,x.view]));
const { chromium }=await import(process.env.PW_MODULE || 'playwright-core');
const url=process.env.ST_URL || 'http://127.0.0.1:8000/';
assert.ok(['127.0.0.1','localhost'].includes(new URL(url).hostname));
const browser=await chromium.launch({executablePath:process.env.CHROME,args:['--no-sandbox','--disable-dev-shm-usage']});
const receipts=[];
try {
  for(const id of process.env.IDS?.split(',') || Object.keys(cases)) {
    const ctx=await browser.newContext({viewport:{width:390,height:844},permissions:['clipboard-read','clipboard-write']});
    const p=await ctx.newPage(); p.setDefaultTimeout(3500);
    const v=p.locator('#phone-screen .phone-view-current');
    const fixture=cases[id];
    const go=async()=>{await p.evaluate(appId=>window.dispatchEvent(new CustomEvent('phone:openApp',{detail:{appId}})),id);await p.locator(`.phone-view-current[data-view-id="${views[id]}"]`).waitFor();};
    const boot=async()=>{
      await p.goto(url,{waitUntil:'domcontentloaded'});await p.locator('#phoneDrawerToolEntry').waitFor({state:'attached',timeout:60000});
      await p.evaluate(seed=>{const vp=window.VirtualPhone,s=vp.storage;
        for(const [k,value] of Object.entries(seed)) if(!sessionStorage.getItem('audit:'+k)) sessionStorage.setItem('audit:'+k,JSON.stringify(value));
        s.get=(k,f)=>{const raw=sessionStorage.getItem('audit:'+k);return raw===null?f:JSON.parse(raw);};
        s.set=(k,val)=>sessionStorage.setItem('audit:'+k,JSON.stringify(val));s.remove=k=>sessionStorage.removeItem('audit:'+k);
        vp.apiManager.callAI=async()=>({success:false,error:'Offline audit'});
        document.querySelector('#extensionsMenuButton').click();document.querySelector('#phoneDrawerToolEntry').click();
      },{'phone-update-announcement-seen-version':version,'phone-update-last-check-at':String(Date.now()),...fixture.seed});await p.locator('#phone-panel.phone-panel-open #phone-screen').waitFor();
      if(fixture.setup) await fixture.setup(p); await go();
    };
    try {
      const modal=p.locator('#st-phone-update-modal'); await p.addLocatorHandler(modal,async()=>{await modal.locator('.st-phone-update-close').click();await p.evaluate(()=>{if(document.querySelector('#phone-panel')?.classList.contains('phone-panel-hidden'))document.querySelector('#phoneDrawerToolEntry').click();});});
      await boot();
      const q=s=>v.locator(s).first(),btn=t=>v.getByRole('button',{name:t,exact:typeof t==='string'}).first();
      const has=async(t,s)=>{const loc=s?v.locator(s):v;await loc.filter({hasText:t}).first().waitFor();assert.ok((await loc.allInnerTexts()).some(x=>typeof t==='string'?x.includes(t):t.test(x)));};
      await fixture.run({p,v,q,b:t=>btn(t).click(),c:s=>q(s).click(),f:(s,value)=>q(s).fill(value),act:k=>q(`[data-act="${k}"]`).click(),has,boot,go,assert});
      receipts.push({id,pass:true,journey:fixture.note}); console.log('PASS',id);
    }catch(e){process.exitCode=1;const reason=e.message.slice(0,900);receipts.push({id,pass:false,reason});console.log('FAIL',id,reason,await v.innerText({timeout:700}).then(t=>t.slice(0,1500)).catch(()=>''));}
    finally {await ctx.close();if(process.env.REPORT)await writeFile(process.env.REPORT,JSON.stringify(receipts,null,2));}
  }
}finally{await browser.close();}
