import fs from 'node:fs';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import {cheatPacks} from '../data/cheats.js';
import {cheatIndex} from '../data/cheat-index.js';
process.chdir(fileURLToPath(new URL('../',import.meta.url)));
const raw=fs.readFileSync(process.argv[2] || '.sourcematerial/wuku-1205.json');
const sha=b=>createHash('sha256').update(b).digest('hex');
assert.equal(sha(raw),'ead8b9865f602aaca1d367a20a57af2ac8ae960fbd4e62685138869569b89d72');
const entries=Object.values(JSON.parse(raw).entries);
const rows=entries.map(({comment:name,content},i)=>{
 const desc=content.match(/<简介>\s*([^\n<]+)/u)[1].trim();
 return {id:'ch'+(244+i),name,quality:'稀有',chars:content.length,sub:1,type:['个人型','复合型','个人型'][i],desc:desc.length>60?desc.slice(0,60)+'…':desc,content};
});
const index=rows.map(({content,...r})=>r);
const ledger={beforeCount:243,addedCount:3,totalCount:246,sourceSha256:sha(raw),packs:index.map((r,i)=>({...r,contentMd5:createHash('md5').update(rows[i].content).digest('hex')}))};
const ledgerPath='tests/audit/cheat-packs-1205.json';
if(cheatPacks.length===246){assert.deepEqual(cheatPacks.slice(243),rows);assert.deepEqual(cheatIndex.slice(243),index);assert.deepEqual(JSON.parse(fs.readFileSync(ledgerPath)),ledger);console.log('1205 verified: ch244–ch246, unchanged on rerun');}else{
 assert.equal(cheatPacks.length,243);assert.equal(cheatIndex.length,243);assert.equal(cheatPacks.at(-1).id,'ch243');assert.ok(rows.every(r=>!cheatPacks.some(p=>p.name===r.name||p.id===r.id)));assert.ok(!fs.existsSync(ledgerPath));
 const append=(file,anchor,items)=>{const s=fs.readFileSync(file,'utf8'),n=s.indexOf(anchor);assert.ok(n>=0&&n===s.lastIndexOf(anchor));return [file,s.slice(0,n)+',\n'+items.map(r=>JSON.stringify(r)).join(',\n')+s.slice(n)];};
 const outputs=[append('data/cheats/part-41.js','\n];',rows),append('data/cheat-index.js','\n];\n\n/** 品阶元数据',index),[ledgerPath,JSON.stringify(ledger,null,2)+'\n']];
 for(const [file,text] of outputs){const tmp=file+'.tmp-'+process.pid;fs.writeFileSync(tmp,text);fs.renameSync(tmp,file);}
 console.log('1205 appended:',rows.map(r=>r.id+' '+r.name).join(', '));
}
