// Build the desktop inventory from production, then run the closest directly importing suite for each entry.
// Suite results are evidence for the tested module, not certification of a UI journey.
import { APPS } from '../../config/apps.js';
import {readFile, readdir, writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {spawn} from 'node:child_process';
const tests = fileURLToPath(new URL('../', import.meta.url));
const special = {graph:'memory/graph', callscene:'call/', weibotext:'weibo/weibo-text',honeytext:'honey/honey-text',phonetext:'phone/phone-text',gamesprotocol:'games/games-protocol',diagnosereason:'diagnose/diagnose-reason',pokereval:'games/poker/poker-eval',wwrules:'games/werewolf',ucrules:'games/undercover',bilifmt:'bilibili/bili-format',musiccore:'music/music-core'};
const files = await Promise.all((await readdir(tests)).filter(x=>x.endsWith('.test.mjs')).map(async name=>({name, src:await readFile(tests+name,'utf8')})));
const rows=APPS.map(({id,name})=>{
 const prefix='../apps/'+(special[id] || id+'/');
 const candidates=files.map(f=>{
  const hits=[...f.src.matchAll(/(?:from\s*|import\(\s*)['"]([^'"]+)['"]/g)].map(m=>m[1]).filter(p=>p.startsWith(prefix));
  const target=f.name.includes('apps-'+id+'-') || f.name.startsWith(id+'-');
  return {suite:f.name, modules:[...new Set(hits)], score:(target?20:0)+Number(hits.some(p=>p.endsWith('-app.js')))*8+Number(hits.some(p=>p.endsWith('-view.js')))*4+Math.min(hits.length,3)};
 }).filter(x=>x.modules.length).sort((a,b)=>b.score-a.score || a.suite.localeCompare(b.suite));
 const best=candidates[0];return {id,name,suite:best?.suite||null,modules:best?.modules||[],host:'未在本次核验'};
});
const queue=[...new Set(rows.map(r=>r.suite).filter(Boolean))], results={};
async function worker(){for(let suite; (suite=queue.shift());){
 const child=spawn(process.execPath,['--test','--test-reporter=tap',tests+suite],{cwd:tests+'..',stdio:['ignore','pipe','pipe']});let output='';child.stdout.on('data',s=>output+=s);child.stderr.on('data',s=>output+=s);
 const timeout=setTimeout(()=>child.kill('SIGKILL'),90000);const code=await new Promise(resolve=>child.on('close',resolve));clearTimeout(timeout);
 results[suite]={code,passed:Number(output.match(/^# pass (\d+)/m)?.[1]||0),failedChecks:[...output.matchAll(/^not ok \d+ - (.+)$/gm)].map(m=>m[1])};
}}
await Promise.all([worker(),worker(),worker(),worker()]);
for(const r of rows) if(r.suite)r.result=results[r.suite];
const out=new URL('./desktop-flow-baseline.json',import.meta.url);await writeFile(out,JSON.stringify({scope:'One directly importing test suite per desktop entry where available. Not UI acceptance.',rows},null,2)+'\n');
console.log(JSON.stringify({apps:rows.length,suites:Object.keys(results).length,passSuites:Object.values(results).filter(s=>s.code===0 && s.passed>0).length,unmapped:rows.filter(r=>!r.suite).map(r=>r.id),failed:Object.entries(results).filter(([,s])=>s.code!==0)}));