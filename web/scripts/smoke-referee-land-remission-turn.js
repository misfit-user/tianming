'use strict';
// Game-world fictional taxes only. Actual publish handler, referee transaction,
// original rate engine and both IDB slots; no browser, official campaign or model.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {enter}=require('./lib-referee-rehearsal-storage');
const {tick}=require('./lib-storage-read-deadlines');
const {fiscalConfig}=JSON.parse(fs.readFileSync(path.resolve(__dirname,'../../scenarios/天启七年·九月（官方）.json'),'utf8').replace(/^\uFEFF/,''));
const originalLand=fiscalConfig.taxList.find(x=>x.id==='land_silver'),otherTax=fiscalConfig.taxList.find(x=>x.id!==originalLand.id);
const exact='甲州免田赋两个月。';
const slots=['autosave','slot_0'],write='settleLandRemission';
const reply=(text='',calls=[])=>({ok:true,text,assistant:{role:'assistant',text,toolCalls:calls},stop:calls.length?'tool_use':'end_turn'});
const land=(g,n=0)=>g.adminHierarchy.fa.divisions[n];
const funds=g=>JSON.stringify([g.guoku,g.neitang,g._publicTreasuryTransfers,...g.adminHierarchy.fa.divisions.map(d=>d.publicTreasury)]);
async function start(kind='verified'){
 const w=await enter({partial:'original-land-remission',sovereign:kind!=='other-seat'}),{c,game:g}=w;
 for(const f of ['tm-referee-write-civic','tm-fiscal-engine','tm-tax-policy','tm-qiju-ledger','tm-edict-outcomes','tm-imperial-orders','tm-hongyan-edict-ui'])
  c.load(f+'.js');
 const taxList=[structuredClone(originalLand),structuredClone(otherTax)];
 g.fiscalConfig={taxList,taxPolicies:[],taxPolicySequence:0};
 for(const d of g.adminHierarchy.fa.divisions)d.economyBase={farmland:100000,arableLand:100000,commerceVolume:10000};
 if(kind==='old-overlap')assert(c.TM.TaxPolicy.apply(g,exact,{}, {sourceId:'fixture:older-real-rule'}).ok);
 if(kind==='same-name')g.adminHierarchy.fb={factionId:'fb',divisions:[{id:'other-place',name:'甲州',factionId:'fb'}]};
 if(kind==='two-taxes')taxList.push({...originalLand,id:'different-same-tax'});
 if(kind==='tax-missing')taxList.shift();
 const text=kind==='two-clauses'?exact+'乙州增商税。':kind==='negated'?'甲州不得免田赋两个月。':kind==='long'?'甲州免田赋四个月。':kind==='one-month'?'甲州免田赋一个月。':kind==='three-months'?'甲州免田赋三个月。':exact;
 c._edictEl=k=>k==='edict-polished-text'?{value:text}:null;c.getTSText=()=> '正月';
 c._applyPolishedEdict(kind==='draft'?'keep':'replace');
 const e=g.edicts[0];
 assert.equal(e.status,kind==='draft'?'draft':'promulgated');
 assert(g.qijuHistory.some(x=>x._edictRef===e.id));
 if(kind==='changed-owner')land(g).controllerFactionId='fb';
 if(kind==='private-original')g.qijuHistory[0].visibility='private';
 const rate=(world,n=0,t=originalLand,turnDays=30)=>c.TM.TaxPolicy.effectiveTax(world,land(world,n),t,{turnDays}).rate;
 const assess=(world,n=0,t=originalLand)=>c.FiscalEngine.assessTax(land(world,n),t,
  {game:world,accountingV2:true,fiscalConfig:world.fiscalConfig,turnDays:30});
 return {...w,e,rate,assess,text};
}
function judge(w,{offer=false,act=false,after=false,negative=false,fault=false,missing=false}={}){
 const {c,game:g,e}=w,api=c.TM.Referee.Civic.landRemission;
 let queue,last,serial=0,receipts=0,stories=0;
 w.hook((conv,opt)=>{
  if(opt.id==='referee-chronicle'){
   const x=JSON.parse(conv.messages[0].text);
   if(act&&!fault){
    assert.equal(x.rows.length,1);
    assert.equal(x.rows[0].fact,api.fact(e._landRemissionOrigin));
    assert.doesNotMatch(conv.messages[0].text,/已付|已收|退还|商税|乙州|land_silver/);
   }else assert.deepEqual(x.rows,[]);
   stories++;
   return reply(JSON.stringify({order:x.rows.map(row=>row.id),style:'annal'}));
  }
  if(!queue){
   const ids=Array.from(conv.messages[0].text.matchAll(/^- (p\/\S+?)「/gm),m=>m[1]),matter=ids.find(x=>x.includes('/order/')),source=e.id;
   assert.equal(!!matter,!after&&!missing);
   assert.equal(conv.tools.some(t=>t.name===write),offer);
   queue=[];
   if(matter){
    const input={matter,source};
    if(negative)queue.push([write,input,/先调/,true]);
    queue.push(['inspectMatter',{matter},offer?/临时免田赋/:/公开诏令待核/]);
    if(negative)queue.push([write,input,/先读/,true]);
    queue.push(['readPublishedEdict',{...input,page:'1'},/原颁行正文/]);
    if(offer&&act&&!fault&&negative)queue.push(['readPublishedEdict',{...input,page:'1'},/原颁行正文.*原田赋单项.*免征/s]);
    if(act){
     if(negative){
      queue.push([write,{...input,source:'edict-unknown'},/不是本件/,true]);
      queue.push([write,{...input,months:'36'},/参数/,true]);
     }
     queue.push([write,input,fault?/原征算|旁账/:new RegExp('第 0 日起.*第 '+e._landRemissionOrigin.end+' 日止.*不是钱粮收付'),fault]);
     if(!fault){
      if(negative){
       queue.push([write,input,/不可重办/,true],['closeMatter',{matter,account:'国库款项已经退清'},/征算回执/,true]);
      }
      queue.push(['closeMatter',{matter,account:api.fact(e._landRemissionOrigin)},/已结/]);
     }
    }
    if(!act||fault)queue.push(['deferMatter',{matter,reason:'无本期可证明的原免令执行'},/留案/]);
   }
   for(const id of ids.filter(x=>x!==matter))queue.push(
    ['closeMatter',{matter:id,account:act&&!fault&&id.endsWith('facet%3A2')?'@real':'本期无事，因未见可核新实账'},/已结/]);
  }
  if(conv.messages.at(-1).role==='tool'){
   const r=conv.messages.at(-1).results[0];
   assert.equal(r.name,last[0]);assert.equal(!!r.isError,!!last[3],r.content);
   assert.match(r.content,last[2]);
   if(r.name===write&&!r.isError){receipts++;const v=r.content.match(/回执 (r\d+)/)?.[1];assert(v);last.id=v;for(const row of queue)if(row[1].account==='@real')row[1].account='本面以实账为准：'+v;}
  }
  last=queue.shift();
  return last?reply('',[{name:last[0],input:last[1],id:'own-land-'+(++serial)}]):reply('依回执，不写已收付。');
 });
 return ()=>({receipts,stories});
}
const both=async w=>[w.game,...await Promise.all(slots.map(k=>w.db.api.load(k).then(x=>x.gameState.GM)))];
const run=async w=>assert.equal((await w.B.run(w.B.request().ticket)).state,'committed',w.errors.join('\n'));
async function verified(){
 const w=await start(),{c,game:g,e,rate,assess}=w,A=c.TM.TaxPolicy;
 assert(e._landRemissionOrigin);assert.equal(rate(g),.014);assert.equal(rate(g,1),.014);
 const before=funds(g),taxes=JSON.stringify(g.fiscalConfig.taxList),original=JSON.stringify(g.edicts[0]);
 const oldTax=assess(g,1),otherBefore=assess(g,0,otherTax);
 assert(oldTax>0&&otherBefore>0);assert.equal(oldTax,assess(g));
 const done=judge(w,{offer:true,act:true,negative:true});
 await run(w);assert.deepEqual(done(),{receipts:1,stories:1});
 const completed=x=>x._edictTracker.find(t=>t.id===e.id);
 const actual=g.fiscalConfig.taxPolicies[0];
 assert.equal(actual.startDay,0);assert.equal(actual.endDay,60);assert.equal(actual.taxIds[0],originalLand.id);
 for(const world of await both(w)){
  assert.equal(world.turn,2);assert.equal(c.TM.SimTime.now(world),30);
  assert.equal(funds(world),before);assert.equal(JSON.stringify(world.fiscalConfig.taxList),taxes);
  assert.equal(JSON.stringify(world.edicts[0]),original);
  assert.equal(JSON.stringify(world.fiscalConfig.taxPolicies),JSON.stringify([actual]));
  assert.equal(completed(world).outcomes[0].effects[0].ref,actual.id);
  assert.equal(completed(world).status,'completed');
  assert.equal(rate(world),0);assert.equal(assess(world),0);
  assert.equal(assess(world,1),oldTax);assert.equal(assess(world,0,otherTax),otherBefore);
  assert.doesNotMatch(JSON.stringify(world.shijiHistory),/免征已登记|款项|甲州/);
 }
 // Keep the original proof, but not a second effect or a second fiscal period.
 const next=judge(w,{after:true});
 await run(w);assert.deepEqual(next(),{receipts:0,stories:1});
 for(const world of await both(w)){
  assert.equal(world.turn,3);assert.equal(c.TM.SimTime.now(world),60);
  assert.equal(rate(world),.014);assert.equal(assess(world),oldTax);
  assert.equal(A.active(world,world.fiscalConfig.taxPolicies[0]),false);
  assert.equal(assess(world,1),oldTax);
  assert.equal(world.fiscalConfig.taxPolicies.length,1);assert.equal(completed(world).outcomes.length,1);
 }
 const a=A.apply(g,e.text,{},{sourceId:'edict:'+e.id});
 assert(a.ok&&a.duplicate);assert.equal(a.receiptIds[0],actual.id);
 assert.equal(rate(g),.014);assert.equal(funds(g),before);assert.equal(w.online(),0);
}
async function noTax(kind){
 const w=await start(kind),{c,game:g,e}=w;
 const before=JSON.stringify(g.fiscalConfig.taxPolicies),money=funds(g);
 if(kind==='bad-write'){
  const original=c.TM.TaxPolicy.apply;
  c.TM.TaxPolicy.apply=(...args)=>{const r=original(...args);if(r.ok)r.policies[0].endDay++;return r;};
 }
 const m=judge(w,{offer:kind==='bad-write',act:kind==='bad-write',fault:kind==='bad-write',
  missing:['draft','private-original','other-seat'].includes(kind)});
 await run(w);assert.equal(m().stories,1);assert.equal(m().receipts,0);
 for(const world of await both(w)){
  assert.equal(world.turn,2);assert.equal(funds(world),money);
  assert.equal(JSON.stringify(world.fiscalConfig.taxPolicies),before);
  assert.notEqual(world._edictTracker?.find(t=>t.id===e.id)?.status,'completed');
 }
 assert.equal(w.online(),0);
}
async function durationEdges(){
 for(const [kind,end] of [['one-month',30],['three-months',90]]){
  const w=await start(kind);
  judge(w,{offer:true,act:true});
  await run(w);
  for(const world of await both(w)){
   assert.equal(world.fiscalConfig.taxPolicies[0].endDay,end);
   assert.equal(w.rate(world),end===30?.014:0);
  }
 }
}
async function abortedSave(){
 const w=await start(),{game:g,B,db,e}=w;
 judge(w,{offer:true,act:true});
 const disk=[...w.worldBooks.backings.values()][0];disk.options.holdWrites=true;
 const writing=()=>disk.transactions.find(t=>t.mode==='readwrite'&&!t.aborted&&!t.finished);
 const p=B.run(B.request().ticket);await tick();assert(writing());writing().complete();await tick();
 assert(writing(),'the real dual-slot write was attempted');
 assert.equal(g.fiscalConfig.taxPolicies[0]?.sourceId,'edict:'+e.id);
 writing().abort();await tick();
 assert.equal((await p).state,'rolled-back',w.errors.join('\n'));
 assert.equal(g.turn,1);assert.equal(g.fiscalConfig.taxPolicies.length,0);assert.equal(w.rate(g),.014);
 assert.equal(g._edictTracker?.filter(x=>x.id===e.id).length||0,0);
 for(const k of slots)assert.equal(await db.api.load(k),null);
}
async function playerLedger(){
 const w=await start(),{c,game:g,e,B,db}=w;
 const {build}=require('esbuild'),vm=require('node:vm'),no=()=>{};
 c.load('tm-fiscal-statements.js');
 g.fiscalConfig.productionTaxVersion=fiscalConfig.productionTaxVersion;
 const places=g.adminHierarchy.fa.divisions;
 const byId=id=>c.GM.adminHierarchy.fa.divisions.find(x=>x.id===id);
 // Only map boot/backdrop are replaced. IDs resolve to the actual fixture
 // divisions, and the actual adapter, ledger computation and UI render below.
 const p8={
  findRegion:byId,findLiveAdminDivision:r=>byId(r.id),regionTitle:r=>r.name,ownerName:()=> '甲国',isPlayerRegion:()=>true,
  moodViewScore:()=>50,officeViewScore:()=>50,
  regionBundle:r=>({data:r,liveDivision:r,pop:{},fiscal:{},army:{},treasury:{}})
 };
 c.TMPhase8FormalBridge={__p8MapParts:p8};
 function h(tag,props,...children){
  if(!props||typeof props!=='object'||Array.isArray(props)||props.tag){children.unshift(props);props={};}
  const n={tag,props,classList:{add:no,remove:no,toggle:no},addEventListener:no};replace(n,...children);return n;
 }
 function replace(n,...kids){n.children=kids.flat(Infinity).filter(x=>x!=null&&x!==false);}
 function text(n){return typeof n==='string'?n:(n?.children||[]).map(text).join(' ');}
 function find(n,fn){return n&&typeof n==='object'?[...(fn(n)?[n]:[]),...n.children.flatMap(x=>find(x,fn))]:[];}
 const {outputFiles}=await build({stdin:{
  contents:"export { game } from './ui/adapter/game.js'; export { createFangzhi } from './ui/screens/fangzhi.js';",
  resolveDir:path.resolve(__dirname,'..')},bundle:true,write:false,platform:'browser',format:'cjs',
  plugins:[{name:'fixture-paint',setup(b){
   b.onResolve({filter:/^\.\.\/(?:core\/dom|kit\/index)\.js$/},a=>a.importer.endsWith('/screens/fangzhi.js')?
    {namespace:'paint',path:a.path}:null);
   b.onLoad({filter:/.*/,namespace:'paint'},a=>({contents:a.path.includes('/dom.')?
    'export const {h,replaceChildren}=fixturePaint;':'export const {juan,qianzi,shu,yapaiOff}=fixturePaint;'}));
  }}]
 });
 Object.assign(c,{addEventListener:no,getComputedStyle:()=>({top:'0'}),TMMapRealmLayout:{}});
 c.document.querySelector=()=>null;
 const module={exports:{}};
 vm.runInContext('(function(module,fixturePaint){'+outputFiles[0].text+'\n})',c)(module,
  {h,replaceChildren:replace,juan:no,qianzi:no,shu:no,yapaiOff:no});
 const {game,createFangzhi}=module.exports;
 const root={append(el){root.view=el;}};
 const page=createFangzhi({root,game});
 const display=()=>text(root.view).replace(/\s+/g,'');
 async function book(id){
  await page.show(id);assert(page.opened);
  const slips=find(root.view,n=>n.tag.startsWith('button.fz-slip')&&text(n)==='账本');
  assert.equal(slips.length,1,'original local ledger tab');slips[0].props.onclick();
  return display();
 }
 const me=game.perspective();assert(me.ruler&&me.isPlayer&&!me.previewing);
 const [own,neighbor]=places;
 const old=await book(own.id);
 assert.match(old,/赋税核算/);
 assert.doesNotMatch(old,/本地免赋令/);
 assert(game.fangzhi.ledger(own.id,me).taxes.rows.some(x=>x.name===originalLand.name&&x.nominal>0));
 const balance=funds(g),advance=()=>game.refereeTrial.advance(game.refereeTrial.request().ticket);
 judge(w,{offer:true,act:true});
 assert.equal((await advance()).state,'committed',w.errors.join('\n'));
 const current=await book(own.id);
 assert.match(current,/本地免赋令.*田赋折银.*第(?:六十|60)日届满.*不含当日.*本日免征/s);
 assert.match(current,/本令只改征算，不拨款、不退款/);
 assert.doesNotMatch(await book(neighbor.id),/本地免赋令/);
 assert.equal(w.rate(g),0);assert.equal(funds(g),balance);
 const showing=()=>book(own.id);
 const saved=p=>p._edictTracker.find(x=>x.id===e.id).outcomes[0];
 const actual=g.fiscalConfig.taxPolicies[0];
 const shelf=async()=>Promise.all(slots.map(k=>db.api.load(k).then(x=>x.gameState.GM)));
 for(const world of await shelf()){
  assert.equal(saved(world).effects[0].ref,actual.id);assert.equal(w.rate(world),0);
  assert.equal(world.fiscalConfig.taxPolicies[0].endDay,60);assert.equal(funds(world),balance);
 }
 const variant=async(o,k,v)=>{
  const old=Object.getOwnPropertyDescriptor(o,k);o[k]=v;
  try{assert.doesNotMatch(await showing(),/本地免赋令/);}
  finally{if(old)Object.defineProperty(o,k,old);else delete o[k];}
 };
 await variant(actual,'status','revoked');await variant(actual,'taxIds',[otherTax.id]);
 await variant(actual,'endDay',61);await variant(saved(g).effects[0],'ref','tax-policy-elsewhere');
 await variant(g.qijuHistory.find(q=>q._edictRef===e.id),'visibility','private');
 await variant(own,'controllerFactionId','fb');await variant(g,'_endTurnCommitPending',true);
 await variant(g,'_campaignId','a-different-game');
 // A later actual native rule may change today's rate without erasing the
 // earlier paper receipt. Do not portray it as still exempt in that case.
 g.fiscalConfig.taxPolicies.push({...actual,id:'tax-policy-2',sourceId:'fixture:later-current-rate',operation:'restore',value:1});
 try{assert.equal(w.rate(g),originalLand.rate);assert.doesNotMatch(await showing(),/本日免征/);}
 finally{g.fiscalConfig.taxPolicies.pop();}
 // The independent native year's forecast may contain later taxable months;
 // today being exempt never turns the annual estimate or treasury into zero.
 assert(game.fangzhi.ledger(own.id,me).taxes.rows.some(x=>x.name===originalLand.name&&x.nominal>0));
 judge(w,{after:true});assert.equal((await advance()).state,'committed',w.errors.join('\n'));
 const ended=await showing();
 assert.match(ended,/本地免赋令.*本令已届满.*按当天税则征算/s);
 assert.doesNotMatch(ended,/本日免征/);
 assert.equal(w.rate(g),originalLand.rate);assert.equal(funds(g),balance);
 for(const x of await shelf()){
  assert.equal(w.rate(x),originalLand.rate);assert.equal(saved(x).effects.length,1);
 }
 assert(game.observe('a').ok);
 assert.doesNotMatch(display(),/本地免赋令/);
 assert.doesNotMatch(await showing(),/本地免赋令/);
 game.stopObserving();
 assert.match(await showing(),/本令已届满/);
 assert.equal(B.request().ready,false,'view changes do not silently restore old permission');
 assert.equal(w.online(),0);
 console.log('PASS actual NewUI prefecture ledger shows only the verified local remission, day-bound activity and unchanged treasury');
}
(async()=>{
 await playerLedger();
 await verified();
 await durationEdges();
 await abortedSave();
 for(const k of ['draft','private-original','other-seat','same-name','changed-owner','two-clauses','negated','long','two-taxes','tax-missing','old-overlap','bad-write'])await noTax(k);
 console.log('PASS real published local land-tax rule, same receipt in both saves, changed assessment only for that tax/leaf, expiry, replay and rollback of mismatched writes');
})().catch(e=>{console.error(e);process.exitCode=1;});
