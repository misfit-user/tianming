#!/usr/bin/env node
'use strict';
const A=require('node:assert/strict'), vm=require('node:vm'), fs=require('node:fs'), path=require('node:path'), X=require('node:crypto');
const {boot,plain,eq}=require('./lib-referee-stub'), WEB=path.resolve(__dirname,'..');
const src='tm-referee-write-territory.js', exists=fs.existsSync(path.join(WEB,src));
const S='source-partition-v1', ref='territory:r1';
const tx={region:'r1',from:'fa',to:'fb',reason:'两方已交接该城的正式归属'};
const mk=(id,name,land,faction,children)=>({id,name,owner:faction==='fa'?'甲国':'乙国',factionId:faction,
  mapAccounting:{schema:S,logicalRegionId:land,sourceAccountId:id},children});
const geo=(id,name,owner,adminBinding)=>({id,name,owner,currentOwner:owner,controller:owner,adminBinding,troops:5,development:7});
const world=()=>({
  turn:3,_campaignId:'test',_timelineId:'test',chars:[],armies:[],parties:[],classes:[],rels:{},_turnReport:[],evtLog:[],
  guoku:{money:100,balance:97,ledgers:{money:{stock:71}}},neitang:{money:11,balance:22},turnChanges:{map:[]},
  facs:[{id:'fa',name:'甲国',color:'#a02020'},{id:'fb',name:'乙国',color:'#2020a0'}],
  adminHierarchy:{fa:{factionId:'fa',divisions:[{name:'东道',children:[mk('d1','东州','r1','fa',[mk('leaf1','城东账','r1','fa'),mk('leaf2','城西账','r1','fa')])]}]},
    fb:{factionId:'fb',divisions:[mk('d2','西州','r2','fb')]}},
  mapData:{sourceBudgetModel:S,regions:[
    {...geo('r1','东州','fa','d1'),accountingLeafIds:['leaf1','leaf2'],accountingLeafNames:['城东账','城西账']},
    {...geo('r2','西州','fb','d2'),accountingLeafIds:['d2'],accountingLeafNames:['西州']}]},

  _provinceToFaction:{r1:'甲国',r2:'乙国',东州:'甲国',西州:'乙国'},
  provinceStats:{东州:{id:'d1',owner:'甲国'},西州:{id:'d2',owner:'乙国'}}
});
function tiny(g=world()){
 const calls=[];
 const c=boot('http://127.0.0.1:9/v1/messages',{
  before:['tm-utils.js','tm-change-queue.js','tm-indices.js','tm-relations.js','tm-ai-change-pathutils.js','tm-ai-change-army.js',
    'tm-ai-change-narrative.js','generated/tm-ai-change-applier.bundle.js','tm-faction-membership.js','tm-fiscal-statements.js','tm-fiscal-engine.js'],
  after:['tm-referee-writes.js'].concat(exists?[src]:[]),
  globals:{SettlementPipeline:{register(){}},_dbg(){},escHtml:String,updateMapColors(){calls.push('color');},
    refreshMapDisplay(){calls.push('legacy');},pushMapTurnChange(change){c.GM.turnChanges.map.push(plain(change));},
    TMPhase8FormalBridge:{map:{invalidateFormalMap(){calls.push('invalidate');},refreshMapFromRuntime(){calls.push('formal');}}}}
 });
 c.GM=g;c.P.map=plain(g.mapData || g.map);c.P.adminHierarchy=plain(g.adminHierarchy);return {c,calls,g};
}
function make(c) {
 const R=c.TM.Referee,w=R.Writes.create(),tool=w.tools.find(t=>t.name==='territory');
 A.ok(tool,'正式单格易主写口须已登记');
 const docket=R.Docket.create([{title:'施行已经议定的归属'}]);docket.activate('m1');
 const seen=R.seenBook(()=>true);let round=0,id=0;
 const ctx=()=>{let receiptId='r'+(++id);return {docket,round,receiptId,seen:seen.bind(receiptId,round)};};
 return {w,next(){round++;},read(key=ref){return R.Writes.show(ctx(),key);},act(args=tx){return plain(tool.handler(args,ctx()));}};
}
function read(d,ref){d.next();const res=d.read(ref);d.next();return res;}
function no(out,re){A.equal(out.ok,false,JSON.stringify(out));A.equal(Boolean(out.changed),false);if(re)A.match(out.reason,re);}
function snap(c){const a=plain(c.GM),b=plain(c.P);delete a._indices;delete b._indices;return {a,b};}
function tests(){
 {
  const g=world();g.fiscalConfig={accounting:{schema:'tm-fiscal-ledger/2'}};
  const f=tiny(g),c=f.c,d=make(c), G=f.g, stage=G.adminHierarchy.fa.divisions[0], node=stage.children[0];
  const pre=snap(c);
  d.next();no(d.act(),/先看/);eq(snap(c),pre);eq(f.calls,[]);
  d.next();const ok=d.act();A.ok(ok.ok&&ok.changed,JSON.stringify(ok));
  eq(f.calls,['color','invalidate','formal','legacy']);A.equal(d.w.book.size(),1);
  eq(G.mapData.regions.map(r=>[r.owner,r.currentOwner,r.controller]),[['fb','fb','fb'],['fb','fb','fb']]);
  A.equal(G.adminHierarchy.fb.divisions.at(-1),node);A.equal(stage.children.length,0);
  eq(node.children.map(n=>[n.factionId,n.owner]),[['fb','乙国'],['fb','乙国']]);
  eq(G.mapData.regions.map(r=>[r.troops,r.development]),[[5,7],[5,7]]);
  eq(G.provinceStats.东州.currentOwner,'乙国');
  eq(f.c.P,pre.b);eq(G.guoku,pre.a.guoku);eq(G.neitang,pre.a.neitang);eq(G.chars,[]);eq(G.armies,[]);eq(G.evtLog,[]);
  A.equal(G.turnChanges.map.length,1,'只记一处正式改动');
  const tax=faction=>c.CascadeTax.previewRevenue({game:G,faction,turnDays:30,settleProduction:false}).regions;
  A.ok(tax('fb').some(row=>row.id==='leaf1'&&row.name==='城东账'),'真实新主财政选中已经转隶的真税叶');
  A.ok(!tax('fa').some(row=>row.id==='leaf1'),'旧主不再按这份账叶征收');
  const before=snap(c);d.next();const replay=d.act({...tx,from:'fb'});
  A.ok(replay.ok&&!replay.changed,JSON.stringify(replay));eq(snap(c),before);A.equal(f.calls.length,4);
  console.log('PASS 真原子易主、两国正确落格、单格四栏刷新、组内两个原账户一起迁移、同主不重落，旧财政／地图模板无旁及');
 }
 for(const [name,dirty,row,re] of [
   ['重复 live 几何',g=>g.mapData.regions.push({...g.mapData.regions[0],adminBinding:'d2'}),tx,/编号.*不唯一/],
   ['共享正式祖节点',g=>g.adminHierarchy.fb.divisions.push(g.adminHierarchy.fa.divisions[0]),tx,/正式分账.*重复附着/],
   ['皮岛子账之类的叶 ID',()=>{}, {...tx,region:'leaf1'},/舆图格编号未找到/],
   ['整道引用',()=>{}, {...tx,region:'东道'},/舆图格编号未找到/],
   ['无来源模型的旧地图',g=>delete g.mapData.sourceBudgetModel,tx,/原分账易主口/],
   ['独立的旧 GM.map 快照不是 lib 的 live 数组',g=>g.map=plain(g.mapData),tx,null],
   ['旧兼容地图单独存在不当 live 分账地图',g=>{g.map=g.mapData;delete g.mapData;},tx,/原分账易主口/],
   ['控制权另属',g=>g.mapData.regions[0].controller='fb',tx,/所有与控制不一致/],
   ['缺控制权不能猜',g=>delete g.mapData.regions[0].controller,tx,/所有与控制不一致/],
   ['事态只是军事占领',g=>g.mapData.regions[0].occupiedBy='fb',tx,/另有占领/],
   ['无目标行政账',g=>delete g.adminHierarchy.fb,tx,/行政账/],
   ['同一分账绑定两格',g=>g.mapData.regions[1].adminBinding='d1',tx,/无法互证/],
   ['断开的分账子叶',g=>g.adminHierarchy.fa.divisions[0].children[0].children[1].mapAccounting.logicalRegionId='r2',tx,/行政归属/],
   ['登记清单重名不能分账',g=>{g.adminHierarchy.fa.divisions[0].children[0].children[1].name='城东账';g.mapData.regions[0].accountingLeafNames=['城东账','城东账'];},tx,/分账.*清单/],
   ['命令另开战',()=>{}, {...tx,wars:[{to:'fb'}]},/不收/]
 ]) {
  const g=world();dirty(g);const f=tiny(g),d=make(f.c),before=snap(f.c);
  const viewed=read(d);
  if (name==='重复 live 几何' || name==='共享正式祖节点') A.equal(viewed,null,'读口也不能报坏表为唯一现值');
  if(re){no(d.act(row),re);eq(snap(f.c),before);eq(f.calls,[]);A.equal(d.w.book.size(),0);}
  else{A.equal(d.act(row).ok,true,name);A.equal(g.mapData.regions[0].owner,'fb');A.equal(g.map.regions[0].owner,'fa');}
  console.log('PASS '+name);
 }
 {
  const f=tiny(),d=make(f.c),c=f.c;read(d);
  f.g.adminHierarchy.fa.divisions[0].children[0].children[0].mapAccounting.sourceAccountId='same-label-different-source';
  const before=snap(c);no(d.act(),/实账发生变化/);eq(snap(c),before);eq(f.calls,[]);A.equal(d.w.book.size(),0);
  d.next();
  // Headless unrelated GM shape failure occurs after canonical transfer checks
  // and before outer commit; no visual callback may see this rejected world.
  c.TM.FactionDerivedStrength={compute(){f.c.GM.chars='invalid-mutated-shape';}};
  no(d.act(),/chars|形状/);eq(snap(c),before);eq(f.calls,[]);A.equal(d.w.book.size(),0);
  delete c.TM.FactionDerivedStrength;
  const apply=c.TM.FactionMembership.applyProvinceTransfers;
  c.TM.FactionMembership.applyProvinceTransfers=()=>({ok:true,applied:1,ownershipChanges:1,afterCommit(){f.calls.push('should-not-run');}});
  d.next();no(d.act(),/地方统计未与行政一起落成/);eq(snap(c),before);eq(f.calls,[]);A.equal(d.w.book.size(),0);
  c.TM.FactionMembership.applyProvinceTransfers=apply;
  const now=c.TM.Referee.Territory.view('r1'), row={action:'territory_loss',division:'r1',reason:'test',fromId:'fa',lostTo:'fb',expectedRoot:'fb',expected:now.signature};
  for(const packet of [{_commitMode:'per-item'}, {affinity_changes:[]}, {narrative:'同批改税'}, {_landRegionStatusChanges:true}, {admin_division_updates:[row,row]}]){
   A.equal(c.applyAITurnChanges({_landTerritoryTransfer:true,_strictValidation:true,admin_division_updates:[row],...packet}).ok,false);
   eq(snap(c),before);
  }
  d.next();A.equal(d.act().ok,true);A.equal(d.w.book.size(),1);eq(f.calls,['color','invalidate','formal','legacy']);
  console.log('PASS 实值变化、混包、假回执、确实写过后 GM 校验失败全回滚且零刷新；合格一笔才可呈现');
 }
}
const audit={
 sharedChild(){
  const g=world(),leaf=g.adminHierarchy.fa.divisions[0].children[0].children[0];
  g.adminHierarchy.fa.divisions.push({id:'independent-path',children:[leaf]});
  const f=tiny(g),d=make(f.c),before=snap(f.c),viewed=read(d),r=d.act();
  A.equal(viewed,null,'同一真实分账子对象挂了第二条正式路径：'+JSON.stringify(r));
  no(r,/分账/);eq(snap(f.c),before);eq(f.calls,[]);A.equal(d.w.book.size(),0);
 },
 clonedChild(){
  for(const kind of ['same-id','same-id-without-marker','same-logical-id']){
   const g=world(), leaf=g.adminHierarchy.fa.divisions[0].children[0].children[0], fork=plain(leaf);
   if(kind==='same-id-without-marker')delete fork.mapAccounting;
   if(kind==='same-logical-id'){fork.id='separate-ledger-id';fork.mapAccounting.sourceAccountId='other-record';}
   g.adminHierarchy.fb.divisions.push({id:'independent-path',children:[fork]});
   const f=tiny(g),d=make(f.c),before=snap(f.c),viewed=read(d),r=d.act();
   A.equal(viewed,null,kind+' 正式路径不算兼容副本：'+JSON.stringify(r));no(r,/分账/);
   eq(snap(f.c),before);eq(f.calls,[]);A.equal(d.w.book.size(),0);
  }
 },
 lateChild(){
  const f=tiny(),d=make(f.c),g=f.c.GM;A.ok(read(d));const before=snap(f.c);
  f.c.TM.FactionDerivedStrength={compute(){
   const now=f.c.GM, leaf=now.adminHierarchy.fb.divisions.at(-1).children[0];
   now.adminHierarchy.fa.divisions.push({id:'late-independent-path',children:[leaf]});
  }};
  no(d.act(),/分账|行政.*一起|行政.*落成/);eq(snap(f.c),before);eq(f.calls,[]);A.equal(d.w.book.size(),0);
  delete f.c.TM.FactionDerivedStrength;d.next();
  const r=d.act();A.ok(r.ok&&r.changed);A.equal(d.w.book.size(),1);A.equal(g.adminHierarchy.fb.divisions.at(-1).id,'d1');
 },
 aliasStats(){
  const g=world(), east=g.adminHierarchy.fa.divisions[0].children[0], west=g.adminHierarchy.fb.divisions.shift();
  east.children[0].name='西州';g.mapData.regions[0].accountingLeafNames=['西州','城西账'];
  for(const k of ['owner','currentOwner','controller'])g.mapData.regions[1][k]='fa';
  west.owner='甲国';west.factionId='fa';g.adminHierarchy.fa.divisions.push(west);
  g._provinceToFaction.r2=g._provinceToFaction.西州='甲国';g.provinceStats.西州.owner='甲国';
  const f=tiny(g),d=make(f.c),before=snap(f.c),r=read(d),answer=d.act();
  A.equal(r,null,'同名的他格地方统计不能当我格别名覆盖：'+JSON.stringify({answer,west:g.provinceStats.西州}));
  no(answer,/别名|地块|省份/);eq(snap(f.c),before);eq(f.calls,[]);A.equal(d.w.book.size(),0);
 },
 lateStats(){
  const f=tiny(),d=make(f.c);A.ok(read(d));const before=snap(f.c);
  f.c.TM.FactionDerivedStrength={compute(){ f.c.GM.provinceStats.西州.owner='甲国'; }};
  no(d.act(),/别的.*统计|非目标.*统计/);
  eq(snap(f.c),before);eq(f.calls,[]);A.equal(d.w.book.size(),0);
 },
 occupation(){
  const g=world(), leaf=g.adminHierarchy.fa.divisions[0].children[0].children[0];
  leaf.occupiedBy='fa';leaf.mappedRegions=['r1'];g.mapData.factionColors={fa:{main:'#a02020'},fb:{main:'#2020a0'}};
  const f=tiny(g), d=make(f.c);
  vm.runInContext(fs.readFileSync(path.join(WEB,'tm-map-system.js'),'utf8'),f.c,{filename:'tm-map-system.js'});
  f.c.ensureWritableRuntimeMap=()=>f.c.GM.mapData;
  const paint=f.c.updateMapColors;
  f.c.updateMapColors=opts=>{f.calls.push('color');return paint(opts);};
  const before=snap(f.c), view=read(d), result=d.act();
  A.equal(view,null,'渲染前的实占据不可进入易主：'+JSON.stringify(result));
  no(result,/占领|占据/);eq(snap(f.c),before);eq(f.calls,[]);A.equal(d.w.book.size(),0);
 },
 hiddenControl(){
  for(const key of ['controllerFactionId','sovereignFactionId']){
   const g=world(),f=tiny(g),d=make(f.c);g.mapData.regions[0][key]='fb';
   const before=snap(f.c),view=read(d),r=d.act();
   A.equal(view,null,key+' 与可见所有字段冲突：'+JSON.stringify(r));
   no(r,/所有与控制不一致/);eq(snap(f.c),before);eq(f.calls,[]);A.equal(d.w.book.size(),0);
  }
 },
 mapAliasControl(){
  for(const [key,value] of [['controllerKey','fb'],['ownerKey',' alt-b '],['currentOwnerKey','B 短 号'],['stableFactionId','F B'],['factionName','乙国'],['ownerName','乙国']]){
   const g=world();
   g.mapData.factions={'alias-a':{scenarioFactionId:'fa',label:'甲短'},'alt-b':{scenarioFactionId:'fb',short:'B短号'}};
   g.mapData.regions[0][key]=value;
   const f=tiny(g),d=make(f.c),before=snap(f.c),view=read(d),r=d.act();
   A.equal(view,null,key+' 在地图／财政还能认另一方：'+JSON.stringify(r));
   no(r,/控制别名.*别方/);eq(snap(f.c),before);eq(f.calls,[]);A.equal(d.w.book.size(),0);
  }
  const g=world();
  g.mapData.factions={'alias-a':{scenarioFactionId:'fa',label:'甲短'}};
  g.mapData.regions[0].ownerKey='alias-a';
  g.mapData.regions[0].controllerKey='甲短';
  const f=tiny(g),d=make(f.c);
  A.ok(read(d),'官方同方短码正常可读，不要求和 ID 的字面相等');
  A.equal(d.act().ok,true);
 },
 fiscalSide(){
  for(const kind of ['subRegions','direct-root','root-array','lost-tax-leaf']){
   const g=world(),leaf=g.adminHierarchy.fa.divisions[0].children[0].children[0];
   g.fiscalConfig={accounting:{schema:'tm-fiscal-ledger/2'}};
   const old={...plain(leaf),name:'旁支坏影子税田',households:99001};
   if(kind==='subRegions')g.adminHierarchy.shadow={divisions:[{id:'other',name:'旁支',subRegions:[old]}]};
   if(kind==='direct-root')g.adminHierarchy.shadow=old;
   if(kind==='root-array')g.adminHierarchy.shadow=[old];
   if(kind==='lost-tax-leaf')leaf.subRegions=[{id:'unmapped-fiscal',name:'旁税叶'}];
   const f=tiny(g),d=make(f.c);
   if(!f.c.CascadeTax)for(const src of ['tm-fiscal-statements.js','tm-fiscal-engine.js']){
    vm.runInContext(fs.readFileSync(path.join(WEB,src),'utf8'),f.c,{filename:src});
   }
   const before=snap(f.c),seen=read(d),r=d.act();
   if(seen || r.ok){
    const report=f.c.CascadeTax.previewRevenue({game:g,faction:'fb',turnDays:30,settleProduction:false});
    A.fail(kind+'：真实 fiscale reads '+JSON.stringify((report.regions||[]).filter(x=>x.id==='leaf1').map(x=>x.name))+'；裁判回执 '+JSON.stringify(r));
   }
   no(r,/财政分账|财政可征/);
   eq(snap(f.c),before);eq(f.calls,[]);A.equal(d.w.book.size(),0);
  }
 },
 missingLeaf(){
  const g=world();g.adminHierarchy.fa.divisions[0].children[0].children.pop();
  g._provinceToFaction.leaf2=g._provinceToFaction.城西账='甲国';
  g.provinceStats.城西账={id:'leaf2',owner:'甲国',factionId:'fa',income:11};
  const f=tiny(g),d=make(f.c),before=snap(f.c),view=read(d),r=d.act();
  A.equal(view,null,'声明的原账叶不全不能转：'+JSON.stringify({r,remaining:g.provinceStats.城西账}));
  no(r,/分账.*清单/);eq(snap(f.c),before);eq(f.calls,[]);A.equal(d.w.book.size(),0);
 },
 lateOtherOwnership(){
  for(const spot of ['map','table','third-faction']){
   const g=world();
   g.facs.push({id:'fc',name:'第三方',territories:['南省']});
   const f=tiny(g),d=make(f.c);A.ok(read(d));const before=snap(f.c);
   f.c.TM.FactionDerivedStrength={compute(){
    if(spot==='table') f.c.GM._provinceToFaction.r2='甲国';
    else if(spot==='map') f.c.GM.mapData.regions[1].controller='甲国';
    else f.c.GM.facs.find(x=>x.id==='fc').territories.push('北省');
   }};
   no(d.act(),/非目标地块或无关势力/);
   eq(snap(f.c),before);eq(f.calls,[]);A.equal(d.w.book.size(),0);
  }
 },
 compatChild(){
  const g=world(), leaf=plain(g.adminHierarchy.fa.divisions[0].children[0].children[0]);delete leaf.mapAccounting;
  const old={id:'compat',name:'旧索引',prefectures:[leaf]};g.adminHierarchy.fa.divisions.push(old);
  const prior=plain(old);
  const f=tiny(g),d=make(f.c);A.ok(read(d));
  const r=d.act();A.ok(r.ok&&r.changed);eq(old,prior);A.equal(g.adminHierarchy.fb.divisions.at(-1).children[0].factionId,'fb');
 }
};
async function game(){
 const B=require('./smoke-start-game-data-integrity'),c=B.loadGame();
 c.P.ai.key=c.P.ai.url=c.P.ai.model='';c.fetch=async()=>{throw Error('fixture never contacts network');};
 if(c.TM_SaveDB){c.TM_SaveDB.save=async()=>true;c.TM_SaveDB.listChronicleRecords=async()=>[];}
 try {
  A.ok(B.attachTianqiMap(c));c.doActualStart('sc-tianqi7-1627');
  for(let i=0;i<180&&!c.__entered;i++)await new Promise(r=>setTimeout(r,30));A.ok(c.__entered);
  const fac=c.GM.facs.find(f=>f.name==='后金'), id='ming-28-p02',F=c.TM.FactionMembership;
  const start=F.regionInfo(id), from=c.GM.facs.find(f=>f.id===start.ownerId);
  const H=x=>X.createHash('sha256').update(JSON.stringify(x)??'undefined').digest('hex');
  const g=()=>c.GM; const unrelated=()=>H([g().guoku,g().neitang,g().chars,g().armies,g().clock,g()._tmTime,c.P.scenarios,c.P.adminHierarchy]);
  const border=()=>H(g().mapData.regions.filter(r=>r.id!==id).map(r=>[r.id,r.owner,r.currentOwner,r.color,r.troops]));
  const prior=g(), pre=unrelated(), neighbors=border(), d=make(c), key='territory:'+id;
  const count=()=>[F.getProvinces(from.name).length,F.getProvinces(fac.name).length];
  const n=count();
  const exactWorld=H(snap(c));
  A.equal(d.read('territory:div_pref_ming_28_08'),null);
  no(d.act({region:'div_pref_ming_28_08',from:from.id,to:fac.id,reason:'不能单独转子账户'}),/舆图格编号/);
  A.equal(H(snap(c)),exactWorld,'实际皮岛旧账非法入口拒绝后可序列化 GM/P 全等');
  A.equal(unrelated(),pre);A.equal(border(),neighbors);
  const pi=c.TM.Referee.Territory.view('ming-28-p08');
  A.ok(!pi.error && pi.accounts.length>1, JSON.stringify(pi.error||pi.accounts.length));
  A.ok(read(d,key),JSON.stringify(c.TM.Referee.Territory.view(id).error));
  const r=d.act({region:id,from:from.id,to:fac.id,reason:'以旧正式分账承接既成归属，仅测游戏'});
  A.ok(r.ok&&r.changed,JSON.stringify(r));
  A.equal(unrelated(),pre);A.equal(border(),neighbors);A.deepEqual(count(),[n[0]-1,n[1]+1]);
  A.equal(c.TMMapRuntime.toAIContext().regions.find(x=>x.id===id).owner,fac.id);
  const newMap=c.TM.Referee.Territory.view(id);
  A.equal(newMap.faction.id,fac.id);A.equal(newMap.division.factionId,fac.id);
  const tax=c.CascadeTax.previewRevenue({game:g(),faction:fac.id,turnDays:30,settleProduction:false});
  A.ok((tax.regions||[]).some(row=>row.id===newMap.division.id&&row.name===newMap.division.name),'真实天启新主财政同样认迁过去的原账');
  const save=plain(c._buildSaveState({format:'idb',detach:true}));
  await c.fullLoadGame({gameState:save},{source:'referee-territory-smoke'});
  A.notEqual(c.GM,prior);A.equal(F.regionInfo(id).division.factionId,fac.id);
  A.equal(c.TM.Referee.Territory.view(id).faction.id,fac.id);A.deepEqual(count(),[n[0]-1,n[1]+1]);A.equal(border(),neighbors);
  const island=c.TM.Referee.Territory.view('ming-28-p08'), f=make(c);
  const open=island.accounts.map(a=>a.id);
  A.ok(read(f,'territory:ming-28-p08'));
  const y=f.act({region:island.id,from:island.faction.id,to:fac.id,reason:'皮岛一格及组内原账须一同交接'});
  A.ok(y.ok&&y.changed,JSON.stringify(y));
  const afterIsland=c.TM.Referee.Territory.view(island.id);
  A.equal(afterIsland.faction.id,fac.id);A.deepEqual(afterIsland.accounts.map(a=>a.id),open);
  A.ok(afterIsland.accounts.every(a=>a.factionId===fac.id));
  A.equal(c.TM.Referee.Territory.view(id).faction.id,fac.id);
  console.log('PASS 真天启宁远城一格、AI 舆图/控制/行政同时落且可存读；皮岛子账拒前 GM/P 不变，正式整格与原分账组一同归新主');
 }finally{B.stop();}
}
(async()=>{
 const one=process.argv.find(a=>a.startsWith('--audit='));
 if(one){audit[one.slice(8)]();process.exit(0);}
 if(!process.argv.includes('--only-game')){
  tests();for(const [name,run] of Object.entries(audit)){run();console.log('PASS independent audit '+name);}
 }
 if(!process.argv.includes('--only-tiny'))await game();
 process.exit(0);
})().catch(e=>{console.error(e.stack||String(e));process.exit(1);});
