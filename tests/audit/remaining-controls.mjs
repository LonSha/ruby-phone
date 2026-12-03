import { APPS } from '../../config/apps.js';
import { writeFile } from 'node:fs/promises';
const { chromium }=await import(process.env.PW_MODULE || 'playwright-core');
const url=process.env.ST_URL || 'http://127.0.0.1:8000/';
if(!['localhost','127.0.0.1'].includes(new URL(url).hostname)) throw Error('Local test host required');
const skip=new Set('xhs tieba bilibili pixiv accounting focus'.split(' '));
const ids=APPS.map(a=>a.id).filter(id=>!skip.has(id) && (!process.env.IDS || process.env.IDS.split(',').includes(id)));
const browser=await chromium.launch({executablePath:process.env.CHROME,args:['--no-sandbox','--disable-dev-shm-usage']});
try {
 const page=await browser.newPage({viewport:{width:390,height:844}});
 page.setDefaultTimeout(4000);
 await page.goto(url,{waitUntil:'domcontentloaded'});
 await page.locator('#phoneDrawerToolEntry').waitFor({state:'attached',timeout:90000});
 await page.evaluate(()=>{document.querySelector('#extensionsMenuButton').click();document.querySelector('#phoneDrawerToolEntry').click();const p=window.VirtualPhone,s=p.storage,mem=new Map();s.get=(k,f)=>mem.has(k)?structuredClone(mem.get(k)):f;s.set=(k,v)=>mem.set(k,structuredClone(v));s.remove=k=>mem.delete(k);p.apiManager.callAI=async()=>({success:false,error:'Audit offline'});});
 const view=page.locator('#phone-screen .phone-view-layer.phone-view-current');
 const rows=[];
 for(const id of ids){const row={id};try {
   await page.evaluate(appId=>window.dispatchEvent(new CustomEvent('phone:openApp',{detail:{appId}})),id);
   await page.waitForFunction(id=>document.querySelector('#phone-panel')?.dataset.appId===id && document.querySelector('.phone-view-current')?.childElementCount,id,{timeout:5000});
   await page.waitForTimeout(220);
   row.controls=await view.evaluate(v=>[...v.querySelectorAll('button,input,textarea,select,[role="button"],[data-act]')].filter(x=>x.getBoundingClientRect().width).slice(0,45).map(x=>[x.tagName,x.id||x.className,x.dataset.act||'',(x.getAttribute('aria-label')||x.placeholder||x.textContent).trim().slice(0,45)].join('|')));
   row.text=await view.evaluate(v=>v.innerText.slice(0,420));
 } catch(e){row.error=e.message.split('\n')[0];} rows.push(row);await writeFile(process.env.REPORT||'/tmp/ruby-remaining-controls.json',JSON.stringify(rows,null,2));}
}finally{await browser.close();}
