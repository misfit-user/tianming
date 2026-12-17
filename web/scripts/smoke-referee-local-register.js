'use strict';
// Fixed replies through the original turn. Only a single official local entry is
// read out of the bundled volume; no full campaign, map renderer or live model.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {enter}=require('./lib-referee-rehearsal-storage');
const answer=(text='',calls=[])=>({ok:true,text,assistant:{role:'assistant',text,toolCalls:calls},stop:calls.length?'tool_use':'end_turn'});
const id='京兆府·长安',book='readLocalRegister',unknown='这个地号的原地册未明';
const snapshot=g=>JSON.stringify([g.adminHierarchy,g.mapData,g.population,g.playerCharacterId]);
const record=()=>({mouths:1800,households:360,ding:590,registeredMouths:1012,registeredHouseholds:192,registeredDing:305,
 taxableMouths:831,taxableHouseholds:151,hidden:137,hiddenCount:137,byCategory:{unreported:'未露私目'}});
async function turn({sovereign=true,legacy=false,privateAncestor=false}={}){
 const w=await enter({sovereign,partial:'read-local-register'}),{B,game,db,c}=w;
 c.load('tm-huji-engine.js');
 const root=game.adminHierarchy.fa,[a,b,d]=root.divisions;
 a.name='甲州原名';a.populationDetail=record();a.population=1800;
 a.hidden=a.hiddenCount=137; // official census numeric alias, not a visibility flag
 b.populationDetail={...record(),mouths:200,registeredMouths:0,registeredHouseholds:0,registeredDing:0,taxableHouseholds:0};
 delete b.populationDetail.taxableMouths;
 b.population={mouths:999}; // conflicting old mirror only makes this metric unknown
 d.populationDetail={...record(),mouths:814127,private:true};
 root.divisions=[{id:'line-fa',name:'甲道',factionId:'fa',children:[a,b,d]}];
 if(privateAncestor)root.divisions[0].secret=true;
 game.adminHierarchy.fb={factionId:'fb',divisions:[{id:'邻州',name:'邻州题字',factionId:'fb',populationDetail:{...record(),mouths:516302}}]};
 game.population={national:{mouths:727161}};
 if(!legacy)game.population.accounting={schema:'tm-population-ledger/2',displayBasis:'registered'};
 assert(!w.R.Intake.prepare().tools.some(t=>t.name===book),'ordinary compatibility gets no new read');
 const original=snapshot(game);let queue,step,serial=0,verified=0;
 function model(conv,opt){
  if(opt.id==='referee-chronicle'){
   assert.deepEqual(JSON.parse(conv.messages[0].text).rows,[],'read-only local figures are not event receipts');
   assert.doesNotMatch(JSON.stringify(conv),/甲州原名|甲道|1012|原地册|814127/);
   return answer('{"order":[],"style":"annal"}');
  }
  if(!queue){
   const ids=Array.from(conv.messages[0].text.matchAll(/^- (p\/\S+?)「/gm),m=>m[1]);
   const social=ids.find(x=>x.endsWith('facet%3A3')),other=ids.filter(m=>m!==social);
   assert(social&&other.length===4);
   assert.equal(conv.tools.some(t=>t.name===book),sovereign,'current adjudication lacks the original local census read');
   const close=matter=>['closeMatter',{matter,account:'本期无事，因本面未见已实办的新事'},/已结/,false];
   const read=(query,match,err=false,matter=social)=>[book,{matter,query},match,err];
   queue=sovereign?[
    read('目录',/先调民情面/,true),['inspectMatter',{matter:social},/查地方原册/,false],
    read('目录',/先调民情面/,true,other[0]),close(other[0]),
    read('目录',privateAncestor?/没有可核地号/:/乙州〔乙州〕.*甲州原名〔甲州〕/s),
    read('甲州',privateAncestor?new RegExp(unknown):legacy?/属甲道.*旧地册：口 1800、户 360、丁 590.*不作在籍/:/属甲道.*在籍：口 1012、户 192、丁 305；居民估计 1800 口；当前可征：口 831、户 151/),close(other[1]),
    read('乙州',privateAncestor?new RegExp(unknown):legacy?/旧地册：口 未明、户 360、丁 590/:/在籍：口 0、户 0、丁 0；居民估计 未明；当前可征：口 未明、户 0/),
    read('丙州',new RegExp(unknown)),close(other[2]),
    read('邻州',new RegExp(unknown)),read('甲州原名',new RegExp(unknown)),
    close(other[3]),read('目录/0',/地册目录页码/,true),close(social)
   ]:ids.map(close);
  }else if(conv.messages.at(-1).role==='tool'){
   const res=conv.messages.at(-1).results[0];
   assert.equal(res.name,step[0]);assert.match(res.content,step[2]);assert.equal(!!res.isError,step[3],res.content);
   if(res.name===book){
    assert.doesNotMatch(res.content,/未露私目|814127|邻州题字|516302|727161|\b137\b|丙州/);
    assert.equal(snapshot(game),original,'census and map unchanged by every read');
    verified++;
   }
  }
  step=queue.shift();
  return step?answer('',[{name:step[0],input:step[1],id:'local-census-'+(++serial)}]):answer('只按可核地册参考。');
 }
 w.hook((...args)=>{try{return model(...args);}catch(e){console.error(e.stack);throw e;}});
 assert.equal((await B.run(B.request().ticket)).state,'committed',w.errors.join('\n'));
 assert.equal(verified,sovereign?9:0);
 for(const G of [game,...(await Promise.all(['autosave','slot_0'].map(key=>db.api.load(key)))).map(x=>x.gameState.GM)]){
  assert.equal(G.turn,2);assert.equal(c.TM.SimTime.now(G),30);
  assert.equal(snapshot(G),original);
  assert.equal(G._publicTreasuryTransfers?.length||0,0);
  assert.doesNotMatch(JSON.stringify(G.shijiHistory),/甲州原名|甲道|1012|未露私目|814127/);
 }
 assert.equal(w.online(),0);
}
async function officialLeaf(){
 const w=await enter({partial:'read-local-original'}),{c,game,R}=w;
 c.load('tm-huji-engine.js');c.load('tm-referee-write-territory.js');
 const full=JSON.parse(fs.readFileSync(path.resolve(__dirname,'../../scenarios/晚唐·开成五年（官方）.json'),'utf8'));
 const parent=full.adminHierarchy.player.divisions.find(n=>n.name==='京畿');
 const place=parent.children.find(p=>p.id===id),tile=full.map.regions.find(t=>t.id===id);
 const f=game.facs.find(o=>o.id==='fa'),a=game.chars.find(o=>o.id===game.playerCharacterId);
 assert.equal(full.id,game.sid);assert(place&&tile&&tile.adminBinding===place.id);
 const originalSide=full.factions.find(o=>o.id===tile.currentOwner);
 Object.assign(f,{id:originalSide.id,name:originalSide.name});a.factionId=f.id;a.faction=f.name;game.playerInfo.factionId=f.id;
 game.adminHierarchy={
  player:{...full.adminHierarchy.player,divisions:[{...parent,children:[place]}]},
  fb:{factionId:'fb',divisions:[{id:'域外册',name:'域外册',factionId:'fb',populationDetail:record()}]}
 };
 game.mapData={runtimeContract:full.map.runtimeContract,regions:[tile]};
 game.population={accounting:full.populationConfig.accounting};
 const before=snapshot(game),pd=place.populationDetail;
 const view=()=>R.Pending.localDossier(game,id);
 const row=view();
 assert(row); assert.equal(row.name,place.name); assert.equal(row.parents.join('/'),'京畿');
 assert.equal(row.counts.mouths,pd.mouths);assert.equal(row.counts.registeredMouths,pd.registeredMouths);
 assert.equal(row.counts.taxableHouseholds,pd.taxableHouseholds);
 assert.notEqual(row.counts.mouths,row.counts.registeredMouths);
 assert(!JSON.stringify(row).includes(String(pd.hiddenCount)));
 assert.equal(snapshot(game),before);
 assert.equal(view().counts.registeredHouseholds,190718,'repeat reads kept current source unchanged');
 tile.screened=true;assert.equal(view(),null);delete tile.screened;
 tile.controller='fb';assert.equal(view(),null);tile.controller=f.id;
 game.adminHierarchy.fb.divisions.push({...place});assert.equal(view(),null);game.adminHierarchy.fb.divisions.pop();
 game.adminHierarchy.fb.divisions.push({id:'共账',name:'共账',factionId:'fb',populationDetail:pd});assert.equal(view(),null);game.adminHierarchy.fb.divisions.pop();
 a.factionId='fb';assert.equal(view(),null);a.factionId=f.id;
 const baseRows=game.adminHierarchy.player.divisions[0].children;
 for(let n=1;n<=8;n++){
  const key='a-catalogue-'+n,mapRegionId='map-catalogue-'+n;
  baseRows.push({id:key,name:'原册候号'+n,factionId:f.id,populationDetail:record(),mapRegionId});
  game.mapData.regions.push({id:mapRegionId,adminBinding:key,currentOwner:f.id,owner:f.id,controller:f.id});
 }
 baseRows.push({id:'a-private-missing-map',name:'不可见目录',private:true,factionId:f.id,populationDetail:record()});
 const one=R.Pending.localCatalogue(game,1),two=R.Pending.localCatalogue(game,2);
 assert.equal(one.rows.length,8);assert.equal(one.next,2);
 assert.deepEqual(Array.from(two.rows,x=>x.id),[id]);assert.equal(two.next,null);
 assert.doesNotMatch(JSON.stringify([one,two]),/不可见目录/);
 const updated=c.HujiEngine.applyRegistrationStatusChange({root:game,region:place,detail:pd,status:'hidden',deltaMouths:-10});
 assert(updated.ok&&updated.appliedMouths===-10,'original census writer recorded an actual discovery on this fixture');
 assert.equal(view().counts.registeredMouths,row.counts.registeredMouths+10);
 assert.equal(view().counts.mouths,row.counts.mouths,'a fresh read does not mistake new registration for newly created people');
 pd.taxableMouths='686143'; // compatibility coercion is not direct read evidence
 assert.equal(view().counts.taxableMouths,null);
 assert.equal(view().counts.registeredMouths,row.counts.registeredMouths+10,'unknown in one column does not erase another known column');
 assert.equal(w.online(),0);
}
(async()=>{
 await turn();await turn({legacy:true});await turn({privateAncestor:true});await turn({sovereign:false});
 await officialLeaf();
 console.log('PASS native adjudication: exact local census, resident/registered/taxable separation, old counts, unknown/zero, present ownership and privacy; no writes or false history');
})().catch(e=>{console.error(e.stack);process.exitCode=1;});
