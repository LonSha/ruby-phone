import assert from 'node:assert/strict';

export function intakeJourneys(open, boot) {
  const tab = (r,k) => r.locator(`[data-tab="${k}"]`).click();
  const act = (r,k) => r.locator(`[data-act="${k}"]`).click();
  const reload = async (id,css) => { await boot(); return open(id,css); };
  return {
    async sourcebook() {
      let r = await open('sourcebook','.sbr-root');
      const message = '南站的末班车留了一盏灯。';
      await r.locator('[data-k=message]').fill(message);
      await r.locator('[data-k=openDate]').fill('bad-date'); await act(r,'seal');
      assert.match(await r.locator('.sbr-flash').innerText(),/拆开日期认不出来/);
      assert.equal(await r.locator('.sbr-cap').count(),0);
      await r.locator('[data-k=openDate]').fill('2028-04-12'); await act(r,'seal');
      assert.equal(await r.locator('.sbr-flash').innerText(),'请填写封存时间');
      await r.locator('[data-k=createdAt]').fill('2028-04-02'); await act(r,'seal');
      assert.equal(await r.locator('.sbr-cap-msg').innerText(),message);
      r = await reload('sourcebook','.sbr-root'); assert.equal(await r.locator('.sbr-cap-msg').innerText(),message);
      assert.match(await r.locator('.sbr-cap-open').innerText(),/2028-04-12/);
      await r.locator('.sbr-cap-msg').click(); await act(r,'build');
      assert.ok((await r.locator('.sbr-draft').inputValue()).includes(message));
    },
    async pvdesk() {
      let r = await open('pvdesk','.pvd-root'); await tab(r,'lyrics');
      await r.locator('[data-k=lyrics]').fill('[00:02.00]站台\n无时间的行\n[00:07.00]汽笛'); await act(r,'ingest-lyrics');
      r = await reload('pvdesk','.pvd-root'); await tab(r,'lyrics');
      assert.deepEqual(await r.locator('tbody tr:not(.pvd-over) td:nth-child(2)').allTextContents(),['站台','汽笛']);
      assert.match(await r.locator('tbody tr.pvd-over').innerText(),/无时间的行/);
    },
    async musicdesk() {
      let r = await open('musicdesk','.msd-root'); await tab(r,'form');
      const songs = [{id:'south',name:'余灯',artist:'南站',duration:79},{id:'north',name:'初雪',artist:'北岸',duration:133}];
      await r.locator('[data-k=reply]').fill(JSON.stringify({songs})); await act(r,'ingest');
      r = await reload('musicdesk','.msd-root'); await tab(r,'shelf');
      assert.equal(await r.locator('.msd-song').count(),2);
      for (const song of songs) {
        const row = r.locator('.msd-song').filter({hasText:song.name});
        assert.ok((await row.locator('.msd-song-sub').innerText()).includes(song.artist));
      }
    },
    async socialguard() {
      let r = await open('socialguard','.sg-root');
      const posts = [{id:'allow',authorId:'lin',text:'南站集合',audienceIds:['user']},{id:'deny',authorId:'lin',text:'北门交接',audienceIds:['zhou']}];
      await r.locator('[data-in=posts]').fill(JSON.stringify(posts)); await act(r,'intake-posts'); await tab(r,'feed');
      assert.deepEqual(await r.locator('.sg-row-text').allTextContents(),['南站集合']);
      assert.equal(await r.locator('.sg-row-badges').innerText(),'可见·未看'); await act(r,'seen');
      r = await reload('socialguard','.sg-root'); await tab(r,'feed');
      assert.deepEqual(await r.locator('.sg-row-text').allTextContents(),['南站集合']);
      assert.equal(await r.locator('.sg-row-badges').innerText(),'可见·已看');
    },
    async cotdesk() {
      let r = await open('cotdesk','.cd-root');
      const entries = [{name:'站名',content:'南站',enabled:true},{name:'口令',content:'钥匙交接',enabled:false}];
      await r.locator('[data-in=items]').fill(JSON.stringify(entries.map(e=>({...e,position:'head',role:'system'})))); await act(r,'ingest_items');
      r = await reload('cotdesk','.cd-root');
      for (const entry of entries) {
        const row = r.locator('.cd-tr').filter({hasText:entry.name});
        assert.equal(await row.locator('.cd-td-sw').innerText(),entry.enabled?'开':'关');
        assert.equal(await row.locator('.cd-td-chars').innerText(),String(entry.content.length));
      }
    },
    async diagdesk() {
      let r = await open('diagdesk','.dd-root');
      const count = () => r.locator('.dd-metric').filter({hasText:'增量条数'}).locator('.dd-metric-v').innerText();
      for (const n of [0,2]) {
        await r.locator('[data-in=archive]').fill(JSON.stringify({version:1,delta:{status:'ready',events:Array.from({length:n},(_,i)=>({id:`event-${i}`}))}}));
        await act(r,'ingest_archive'); assert.equal(await count(),String(n));
      }
      r = await reload('diagdesk','.dd-root'); assert.equal(await count(),'2');
    },
    async memtable() {
      let r = await open('memtable','.mt-root'); await tab(r,'xml');
      const template = {id:'station',name:'站台',tables:[{id:'roster',name:'值班表',mode:'keyValue',columns:[{id:'staff',key:'值班员',type:'text',aiEditable:true}]}]};
      await r.locator('#mt-tpl-input').fill(JSON.stringify([template])); await act(r,'intake-templates');
      await r.locator('#mt-xml-input').fill('<memory_updates><memory_update templateId="station" tableId="roster"><field fieldId="staff">林</field></memory_update></memory_updates>');
      await act(r,'intake-xml'); assert.match(await r.locator('.mt-plan-detail').innerText(),/空 → 林/);
      await tab(r,'templates'); assert.equal(await r.locator('.mt-field-val').innerText(),'空');
      await tab(r,'xml'); await act(r,'apply');
      await tab(r,'history'); assert.equal(await r.locator('.mt-hist-n').innerText(),'1 条变更');
      r = await reload('memtable','.mt-root'); await tab(r,'templates');
      assert.equal(await r.locator('.mt-field-key').innerText(),'值班员'); assert.equal(await r.locator('.mt-field-val').innerText(),'林');
    },
  };
}
