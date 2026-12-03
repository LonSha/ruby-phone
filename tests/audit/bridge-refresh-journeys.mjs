import assert from 'node:assert/strict';

const fixtures = {
  ledger: ['lg', '.lg-chipx', ['北线停运','南线增班'], n => ({worldLedgerRead:{ok:true,factsDiff:{hasWorld:true,hasLocal:true,shared:0,localOnlyTotal:0,worldOnlyTotal:1,worldOnly:[['北线停运','南线增班'][n]],localOnly:[]}}})],
  wallet: ['wl', '.wl-acct-amount', ['315 元', '278 元'], n => ({moneyLedger:{money:{cash:{name:'现金',amount:[315,278][n],floor:2}},moneyLog:[]}})],
  profile: ['pf', '.pf-life-text', ['周二值班', '改为周五值班'], n => ({lifeDetails:[{text:['周二值班','改为周五值班'][n],tier:'pinned'}]})],
  chars: ['cs', '.cs-role-name', ['值班员甲', '值班员乙'], n => ({characters:{[['值班员甲','值班员乙'][n]]:{fields:{shift:'day'},floor:3}}})],
  plotline: ['pn', '.pn-stage-title', ['寻找车票', '已经到站'], n => ({outline:{stage:{title:['寻找车票','已经到站'][n],goal:'抵达港口'}}})],
  place: ['pl', '.pl-chain .pl-chip', ['北岸', '南站'], n => ({scene:{current:'港区/'+['北岸','南站'][n],scale:{nodes:2},presence:[],coverage:{}}})],
};

export function bridgeRefreshJourneys(page, open) {
  return Object.fromEntries(Object.entries(fixtures).map(([id,[prefix,selector,expected,snapshot]]) => [id,async () => {
    const key = 'lonsha_memory_bridge_v1';
    // Replace the input boundary only in this disposable browser document.
    const original = await page.evaluateHandle(k => Object.getOwnPropertyDescriptor(window,k),key);
    const supply = n => page.evaluate(([k,s]) => Object.defineProperty(window,k,{value:{snapshot:s},configurable:true}),[key,snapshot(n)]).then(()=>{});
    try {
      await supply(0);
      const root = await open(id, '.'+prefix+'-root');
      const rows = root.locator(selector);
      const values = () => rows.allInnerTexts();
      assert.ok((await values()).includes(expected[0]), await root.innerText());
      await supply(1);
      await root.locator('#'+prefix+'-refresh').click();
      const after = await values();
      assert.ok(after.includes(expected[1]) && !after.includes(expected[0]), JSON.stringify(after));
    } finally {
      await page.evaluate(([k,d]) => { if(d) Object.defineProperty(window,k,d); else delete window[k]; },[key,original]);
      await original.dispose();
    }
  }]));
}
