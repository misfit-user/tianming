#!/usr/bin/env node
'use strict';
const A=require('node:assert/strict'),{boot,plain}=require('./lib-referee-stub');
function use(c,name,ref){
 const R=c.TM.Referee,w=R.Writes.create(),tool=w.tools.find(t=>t.name===name);A.ok(tool);
 const docket=R.Docket.create([{title:'核对公事'}]);docket.activate('m1');
 const seen=R.seenBook(()=>true);let round=0;
 function ctx(){const receiptId='r'+(++round);return {docket,round,receiptId,seen:seen.bind(receiptId,round)};}
 return {w,read(){return R.Writes.show(ctx(),name+':'+ref);},act(v){return plain(tool.handler(v,ctx()));}};
}
function fixture(){
 const c=boot('http://127.0.0.1:9/v1/messages',{before:['tm-utils.js','tm-data-access.js','tm-change-queue.js','tm-indices.js',
  'tm-sim-time.js','tm-tax-policy.js','tm-imperial-orders.js','tm-ai-change-pathutils.js','tm-ai-change-army.js',
  'tm-ai-change-narrative.js','generated/tm-ai-change-applier.bundle.js','tm-ai-apply-deaths.js','tm-endturn-apply.js'],
  after:['tm-referee-writes.js','tm-referee-write-order.js','tm-referee-write-territory.js','tm-referee-write-civic.js','tm-referee-write-governance.js','tm-referee-write-project.js','tm-referee-write-class-demand.js',
   'tm-edict-efficacy.js','tm-edict-outcomes.js','tm-field-pipelines.js','tm-region-status.js','tm-engine-constants.js','tm-class-minxin-bridge.js',
   'tm-chaoyi-tinyi.js','tm-tinyi-v3-persona.js','tm-tinyi-v3.js','tm-tinyi-v3-edict-personnel.js','tm-tinyi-v3-parties.js'],
  globals:{_cy_jishiAdd(){},addCYBubble(){},toast(){},addEventListener(){},document:{createElement(){return {style:{},setAttribute(){}};},head:{appendChild(){}},body:{appendChild(){}},getElementById(){},addEventListener(){},querySelectorAll(){return [];},readyState:'complete'},SettlementPipeline:{register(){}},addEB(){throw Error('不发报');},_dbg(){},escHtml:String,getTSText:()=>''}});
 const me={id:'me',name:'本人',factionId:'e',isPlayer:true,alive:true};
 const g=c.GM={turn:7,daysPerTurn:30,playerCharacterId:'me',chars:[me,{id:'a',name:'李国普',factionId:'e',alive:true}],
  facs:[{id:'e',name:'东',isPlayer:true},{id:'w',name:'西'}],armies:[],parties:[],classes:[],edicts:[],letters:[],
  evtLog:[],rels:{},_turnReport:[],minxin:{trueIndex:70},guoku:{money:100},_imperialReports:[]};
 c.P.playerInfo={characterName:'本人',factionId:'e',factionName:'东'};c.buildIndices();
 c.TM.Player={getCharacter:g=>g.chars.find(v=>v.id===g.playerCharacterId)};
 return {c,g,me};
}
function reject(r){A.equal(r.ok,false,JSON.stringify(r));A.ok(!r.changed);}
function local(){
 const x=fixture(),{g,c}=x;
 const d={id:'a1',name:'本州',prosperity:48,children:[]},h={id:'c1',name:'士绅',influence:45,satisfaction:60};
 g.adminHierarchy={player:{factionId:'e',factionName:'东',divisions:[d]}};
 g.classes=[h];c.buildIndices();
 return {...x,d,h};
}
function legacy(){
 const {g,c,d,h}=local();
 const out=c.applyAITurnChanges({class_updates:[{name:h.name,updates:{influence:50}}],
   region_updates:[{id:d.id,updates:{prosperity:53}}]});
 A.equal(out.ok,true,JSON.stringify(out.failed));A.equal(h.influence,50);A.equal(d.prosperity,53);
 A.deepEqual(plain(g._turnReport.filter(x=>['class_update','region_update'].includes(x.type))),[
  {type:'class_update',entity:'士绅',field:'influence',old:45,new:50,turn:7},
  {type:'region_update',entity:'本州',field:'prosperity',old:48,new:53,turn:7}]);
 const first={id:'t1',category:'诏书',content:'令李国普核查乡学。',turn:7,status:'pending',_letterIds:['l1']};
 g._edictTracker=[first,{id:'t2',content:'另一诏',turn:7,status:'pending'}];g.letters=[{id:'l1',status:'traveling'}];
 c.TM.EdictOutcomes.receive(g,{edict_feedback:[{edictId:'t1',feedback:'原回报',status:'executing',progressPercent:40}]},[],7,[]);
 const a=first.outcomes[0];A.equal(a.feedback,'信使尚在途中，执行结果须待送达后核实。');
 A.equal(a.status,'pending_delivery');A.equal(first.progressPercent,0);A.equal(g._edictTracker[1].outcomes[0].coverage,'missing');
 const topic='核对乡学账',held={topic,turn:6,chaoyiTrackId:'track1',reissuedCount:0};
 g._ccHeldItems=[held];c.CY={};
 const old=c._ty3_applyAIReissueTopics([{topic,reason:'有新奏'}],{deferOpen:true,source:'endturn-ai-infer'});
 A.equal(old[0].ok,true);A.equal(g._ccHeldItems.length,0);A.equal(c.CY._ty3.isReissue,true);
 A.deepEqual(plain(g._pendingTinyiTopics),[{topic,isReissue:true,reissuePayload:plain(c.CY._ty3),reissuedCount:1,source:'endturn-ai-infer'}]);
 A.equal(c.CY._ty3.reissuedFromTurn,6);A.equal(c.CY._ty3.chaoyiTrackId,'track1');
 console.log('PASS 原整批：地方、阶层、驿递回报与廷议留中');
}
const up={direction:'升',degree:'中',side:'e',reason:'州市复集'};
function written(result){A.ok(result.ok&&result.changed,JSON.stringify(result));}
function prosperity(){
 const key='regionProsperity',row={...up,ref:'a1'};
 let {c,g,d}=local(),b=use(c,key,row.ref);reject(b.act(row));b.read();
 reject(b.act({...row,side:'w'}));reject(b.act({...row,updates:{prosperity:91}}));
 written(b.act(row));A.equal(d.prosperity,53);A.equal(g._turnReport.length,1);
 A.deepEqual(plain(d._fieldLedger.prosperity),[{delta:5,turn:7,why:row.reason}]);
 b=use(c,key,row.ref);b.read();reject(b.act(row));g.turn++;d.minxin=75;
 c.TM.RegionStatus.tick(g);A.equal(d.prosperity,53.4);
 b=use(c,key,row.ref);b.read();written(b.act({...row,direction:'降'}));A.equal(d.prosperity,48.4);
 for(const mutate of [
  (g,d)=>{d.prosperity=60;},(g,d)=>{d.owner='w';},(g,d)=>{g.adminHierarchy.w=[{...d}];},
  (g,d)=>{g.adminHierarchy.player.factionName='西';},(g,d)=>{d.subRegions=[{}];},
  (g,d)=>{d._lastProsperityRuling=null;},(g,d)=>{d._fieldLedger={prosperity:3};},
  (g,d)=>{d._fieldLedger={prosperity:[]};g.adminHierarchy.w=[{id:'r',name:'外州',_fieldLedger:{other:d._fieldLedger.prosperity}}];},
  (g,d)=>{g._turnReport.push({type:'region_update',field:'prosperity',entity:d.name,turn:g.turn});}
 ]){
  const y=local(),z=use(y.c,key,row.ref);z.read();mutate(y.g,y.d);const before=plain(y.g.adminHierarchy);
  reject(z.act(row));A.deepEqual(plain(y.c.GM.adminHierarchy),before);
 }
 const v=local(),a=use(v.c,key,row.ref);a.read();
 v.c.TM.FieldPipes.ledgerPush=()=>{throw Error('近账中断');};reject(a.act(row));
 A.equal(v.c.GM.adminHierarchy.player.divisions[0].prosperity,48);A.equal(v.c.GM._turnReport.length,0);
 console.log('PASS 繁荣只改现辖单叶、缓变续算、近账与中断回滚');
}
function liveProsperity(c){
 const g=c.GM,ref='div_pref_ming_01_01',get=()=>c.TM.Referee.Writes.find('place',ref).it;
 const pre=get().prosperity,side=g.playerInfo.factionId,row={...up,ref,side},b=use(c,'regionProsperity',ref);
 b.read();const tile=g.mapData.regions.find(r=>r.id===get().mapAccounting.logicalRegionId);
 const ctrl=tile.controller;tile.controller='outside';reject(b.act(row));tile.controller=ctrl;
 b.read();written(b.act(row));A.equal(get().prosperity,pre+5);
 return ()=>{A.equal(get().prosperity,pre+5);A.equal(get()._fieldLedger.prosperity.at(-1).delta,5);
  const z=use(c,'regionProsperity',ref);z.read();reject(z.act(row));};
}
function influence(){
 const key='classInfluence',row={...up,ref:'c1',reason:'士绅协办州学'};
 const {c,g,h}=local(),bridge=c.TM.ClassMinxinBridge;
 bridge.syncByClass(g);const old=plain(g.minxin.byClass.c1),b=use(c,key,row.ref);
 b.read();reject(b.act({...row,side:'w'}));written(b.act(row));
 A.equal(h.influence,50);A.equal(h.satisfaction,60);A.deepEqual(plain(g.minxin.byClass.c1),{...old,influence:50});
 A.equal(bridge.syncByClass(g).rows[0].influence,50);const a=use(c,key,row.ref);a.read();reject(a.act(row));
 g.turn++;a.read();written(a.act({...row,degree:'极',direction:'降'}));A.equal(h.influence,42);
 for(const change of [
  (g,h)=>{const m={id:'c2',name:'他阶',className:h.name,influence:h.influence};
    g.classes.push(m);g.minxin.byClass={c1:m};},
  (g,h)=>{g.minxin.byClass={c1:{id:'c2',className:h.name,influence:h.influence}};},
  (g,h)=>{h.influence=0;},(g,h)=>{h._dissolvedTurn=6;},(g,h)=>{h.power=h.influence;},
  (g,h)=>{h.classInfluence=70;},(g,h)=>{g._indices.classByName.delete(h.name);},
  (g,h)=>{g.minxin.byClass={c1:{className:h.name,influence:10}};},(g,h)=>{g.classes.push({...h,id:'c2',key:'c1',name:'二'});},
  (g,h)=>{h.factionId='w';},(g,h)=>{g.classes[0]={...h};}
 ]){
  const x=local(),w=use(x.c,key,row.ref);w.read();change(x.g,x.h);const pre=plain(x.g.classes);
  reject(w.act(row));A.deepEqual(plain(x.c.GM.classes),pre);
 }
 const x=local(),w=use(x.c,key,row.ref);w.read();
 const api=x.c.TM.AIChange.Narrative,oldMerge=api.mergeUpdatesToEntity;
 api.mergeUpdatesToEntity=(...args)=>{oldMerge(...args);throw Error('阶层变动中断');};
 reject(w.act(row));A.equal(x.c.GM.classes[0].influence,45);A.equal(x.c.GM._turnReport.length,0);
 console.log('PASS 阶层影响一步、现成桥接分账、过期与拒写回滚');
}
function liveInfluence(c){
 const g=c.GM,h=g.classes.find(x=>x.name==='自耕农'),ref=h.id,k=c.TM.ClassMinxinBridge._classKeyOf(h);
 const before=h.influence,sat=h.satisfaction,row={...up,ref,side:g.playerInfo.factionId,reason:'自耕农公议兴学'};
 c.TM.ClassMinxinBridge.syncByClass(g);
 const b=use(c,'classInfluence',ref);b.read();written(b.act(row));
 A.equal(h.influence,before+5);A.equal(g.minxin.byClass[k].influence,before+5);
 return ()=>{const v=c.GM.classes.find(x=>x.id===ref);A.equal(v.influence,before+5);A.equal(v.satisfaction,sat);
  A.equal(c.GM.minxin.byClass[k].influence,before+5);A.equal(c.findClassByName(v.name),v);
  const z=use(c,'classInfluence',ref);z.read();reject(z.act(row));};
}
function ruler(){
 const x=fixture(),{c,g,me}=x,f=g.facs[0];
 f.leader=me.name;f.leaderId=me.id;me.location='京师';
 Object.assign(c.P.playerInfo,{playerRole:'君主',leaderIsPlayer:true,factionLeader:me.name,characterId:me.id});
 g.playerInfo={...c.P.playerInfo};c.TM.Player.getOriginalPlayerId=()=>me.id;
 g._edictTracker=[];g.qijuHistory=[];c._ltHerePlace=()=>me.location;
 return x;
}
function declare(x,text){
 const {c,g}=x,ref='edict-'+g.turn+'-100-1',e={id:ref,turn:g.turn,time:'今秋',text,source:'polish',status:'promulgated',
  polishVersion:1,style:'elegant',styleLabel:'典雅',_chainEffects:[],buildingOrderRefs:[],buildingBindingText:''};
 e._governanceOrigin=c.TM.Referee.Civic.declaration(g,e);A.ok(e._governanceOrigin);
 const q={turn:g.turn,time:e.time,category:'诏令',content:'【诏书·颁行天下·第1次润色·典雅】\n'+text,_edictRef:ref};
 const t={id:ref,content:text,category:'诏书',turn:g.turn,status:'pending',assignee:'',feedback:'',progressPercent:0,
  lastSubmittedTurn:g.turn,_crossFactionChecked:true,_deliveryChecked:true,_deliveryStatus:'local'};
 g.edicts.push(e);g.qijuHistory.push(q);g._edictTracker.push(t);
 return {ref,e,q,t};
}
function transit(){
 const x=ruler(),{c,g}=x;g.chars[1].location='南都';
 const {ref,e,q,t}=declare(x,'令李国普核查乡学账册。');
 Object.assign(t,{_remoteTargets:['李国普'],_deliveryStatus:'sending',_letterIds:['l1']});
 const l={id:'l1',from:'本人',to:'李国普',fromLocation:'京师',toLocation:'南都',content:'【诏书】'+e.text,
  sentTurn:7,deliveryTurn:8,replyTurn:9,_sentDay:180,_deliveryDay:186,_replyDay:195,_travelDays:6,
  reply:'',status:'traveling',urgency:'urgent',letterType:'formal_edict',_edictId:ref,_autoFromEdict:true,
  _sendMode:'multi_courier',_replyExpected:true,fromId:'me',_senderSovereign:true,toId:'a'};
 g.letters.push(l);g.mapData={regions:['京师','南都'].map(id=>({id,owner:'e',controller:'e',currentOwner:'e'}))};
 c.TMMapLocations={placeRegionIds:v=>[v]};c.getCurrentGameDay=()=>180;
 const api=c.TM.Referee.Civic.edictTransit;
 t._dispatchOrigin=api.dispatch(g,t);A.ok(t._dispatchOrigin);
 const row={ref,side:'e',reason:'驿册未报送达'},b=use(c,'edictTransit',ref);
 b.read();
 for(const [holder,key,value] of [[e,'_governanceOrigin',null],[t,'_dispatchOrigin',null],[q,'hidden',true],
  [g,'letters',[]],[l,'status','delivered'],[l,'_deliveryDay',190],[l,'toId','me'],[l,'urgency','slow'],
  [g.mapData.regions[1],'controllerFactionId','w'],[t,'_deliveryStatus','local'],[t,'outcomes',[]],
  [g,'_edictTracker',[t,{id:'s2',_letterIds:[l.id]}]],[c,'getCurrentGameDay',()=>186]]){
   const old=holder[key];holder[key]=value;reject(b.act(row));if(old===undefined)delete holder[key];else holder[key]=old;
 }
 g._edictTracker.push({id:'s2',turn:7,content:'另事',status:'pending'});written(b.act(row));
 A.equal(g._edictTracker[1].outcomes,undefined);A.equal(t.status,'pending_delivery');A.equal(l.status,'traveling');
 const y=use(c,'edictTransit',ref);y.read();reject(y.act(row));A.equal(t.outcomes.length,1);
 console.log('PASS 异地乡学诏交驿、到日、缺证、异主与无旁账');
}
function polish(c,txt,mode,choice){
 const prev=c._edictEl;c._edictEl=n=>n==='edict-polished-text'?{value:txt}:prev(n);
 const api=c.TM.EdictConfirmedIntent,review=choice&&api.open(c.GM);
 const token=choice&&review&&api.prepare(review.ticket,choice,txt);
 if(choice)A.ok(token,'明确文教原意可选 '+JSON.stringify(choice));
 try{A.ok(c._applyPolishedEdict(mode,token));}finally{c._edictEl=prev;}
 return c.GM.edicts.at(-1);
}
function publish(c,txt,choice){
 polish(c,txt,'replace',choice);
 A.equal(c._endTurn_collectInput().edicts.decree,txt);return c.GM.edicts.at(-1);
}
function liveTransit(c){
 const g=c.GM,to=g.chars.find(x=>x.name==='毛一鹭');
 const e=publish(c,'命远方有司细阅学籍！',{kind:'dispatch',toId:to.id}),ref=e.id,t=g._edictTracker.find(x=>x.id===ref);
 const l=g.letters.find(x=>x._edictId===ref),saved=plain(l);
 A.ok(e._governanceOrigin,'缺颁诏原证');A.ok(t._dispatchOrigin,'缺交驿原证');
 const b=use(c,'edictTransit',ref);b.read();written(b.act({ref,side:g.playerInfo.factionId,reason:'据实寄诏及交驿日'}));
 return ()=>{const out=c.TM.EdictOutcomes.forTurn(c.GM,g.turn).filter(r=>r.edictId===ref);
  A.equal(out.length,1);A.equal(out[0].status,'pending_delivery');A.equal(out[0].progressPercent,0);
  const found=c.GM.letters.find(x=>x.id===l.id);
  for(const k of ['status','_deliveryDay','sentTurn','_edictId','toId','content'])A.equal(found[k],saved[k]);
 };
}
async function seal(c,publicStart=true,live=false){
 const g=c.GM,topic='复核京畿乡学账',cy=c.CY;
 // 设定可封驳的等级、反对党与票拟席；公议席、辩论、从众议、裁决卷、留中均由原代码生成。
 if(g.huangwei)g.huangwei.index=60;else g.huangwei={index:60};
 if(g.huangquan)g.huangquan.index=60;else g.huangquan={index:60};
 const opposed=g.parties[1];opposed.officePositions=['内阁'];opposed.influence=75;
 if(g.partyState&&g.partyState[opposed.name])g.partyState[opposed.name].influence=75;
 const doc=c.document,el=doc.getElementById.bind(doc),input={value:topic};
 doc.getElementById=id=>id==='ty3-pa-topic'?input:el(id);
 cy.open=true;cy._abortChaoyi=false;
 if(publicStart)c._ty3_paChoose('public');else c._ty3_phase1_openSeating(topic,null);
 A.ok(cy._ty3&&cy._ty3.attendees.length);const source=cy._ty3.proposerParty;A.notEqual(source,opposed.name);
 const debate=c._ty3_phase2_run,gen=c._ty3_safeGenSpeech,player=c._ty3_handlePlayerInterject;
 let work;c._ty3_phase2_run=()=>work=live?debate():Promise.resolve();
 c._ty3_safeGenSpeech=async()=>null;c._ty3_handlePlayerInterject=async()=>false;
 try{c._ty3_phase1_startDebate();A.ok(work);await work;}finally{
  c._ty3_phase2_run=debate;c._ty3_safeGenSpeech=gen;c._ty3_handlePlayerInterject=player;
 }
 A.ok(cy._ty2._publicMeta.proposer);if(live)A.ok(cy._ty2.roundNum>=4);
 const later=c.setTimeout,timers=[];c.setTimeout=(fn,ms)=>timers.push({fn,ms});
 try{
  await c._ty2_decide('majority');
  A.equal(g._courtRecords.at(-1).mode,'tinyi');A.equal(cy._ty3_settleCtx.grade,'B');
  c._ty3_phase5_pick(cy._ty3.proposer,'proposer');
  const advance=timers.find(x=>x.ms===200);A.ok(advance);advance.fn();
  A.ok(cy._ty3_seal_ctx.hostile.holdProb>0);
  cy._ty3_seal_ctx.roll=0;c._ty3_phase6_doSeal(false);
 }finally{c.setTimeout=later;doc.getElementById=el;}
 const seal=cy._ty3.sealedEdict;A.equal(seal.status,'blocked');A.equal(g._ccHeldItems.at(-1).topic,topic);
 const h=g._ccHeldItems.at(-1);A.equal(h.meta.sealedEdict.id,seal.id);A.equal(h.meta.proposer,cy._ty3.proposer);
 if(live)c.closeChaoyi();else cy.open=false;
 return {topic,ref:seal.id,side:g.playerInfo.factionId,h,r:g._courtRecords.at(-1)};
}
async function heldFixture(pub=true){
 const {c,g}=ruler();c.CY={open:false};c.addEB=()=>{};c.getRankLevel=()=>3;c._cyGetRank=()=>3;
 g.parties=[{id:'p1',name:'楚党',influence:62,cohesion:54,enemies:['昆党']},{id:'p2',name:'昆党',influence:65,cohesion:64,enemies:['楚党']}];
 Object.assign(g.chars[1],{officialTitle:'学官',party:'楚党'});c.buildIndices();
 const x=await seal(c,pub);g.turn++;return {c,g,...x};
}
async function heldTests(){
 const key='heldReissue',reason='学册新到，宜再核';
 for(const edit of [
   x=>{delete x.h._publicHeld;},x=>{x.h.meta.hidden=true;},x=>{x.h.meta.sealedEdict.status='issued';},
   x=>{x.g._courtRecords[0].private=true;},x=>{x.g._courtRecords.shift();},x=>{x.g._courtRecords.push({...x.g._courtRecords[0]});},
   x=>{x.h.meta.proposer='别人';},x=>{x.h.meta.proposerParty='新党';},x=>{x.h.meta.sealedEdict.id='other';},x=>{x.r.hidden=true;},x=>{x.r.status='issued';},x=>{x.r.decisionMode='private';},
   x=>{x.c.CY.open=true;},x=>{x.c.document.getElementById=k=>k==='ty3-seal-bg'?{isConnected:true}:null;},
   x=>{x.g._pendingTinyiTopics=x.g.letters;},x=>{x.g.turn--;},x=>{x.h.reissuedCount=3;},x=>{x.h.finalBlocked=true;},
   x=>{x.g._pendingTinyiTopics=[{topic:x.topic}];},x=>{x.g._ccFinalBlockedItems=[{topic:x.topic}];},
   x=>{x.g._courtResolutions=[{sourceCourtId:x.ref}];},x=>{x.g._ccHeldItems.push({...x.h});},
   x=>{x.g._pendingTinyiTopics=Array.from({length:4},(_,i)=>({topic:'旁事'+i}));}
 ]){
  const x=await heldFixture(),b=use(x.c,key,x.ref);b.read();edit(x);
  reject(b.act({ref:x.ref,side:x.side,reason}));A.ok(x.g._ccHeldItems.length);
 }
 // 读完、落笔前才发生的原诏回报，不能被旧卷或后来回退的表头状态遮去。
 {
  const {c,g,ref,side,h}=await heldFixture(),b=use(c,key,ref),t=g._edictTracker.find(x=>x.id===h._publicHeld.tracker);
  A.ok(b.read());const id=t.id;
  c.TM.EdictOutcomes.receive(g,{edict_feedback:[{edictId:id,status:'completed',feedback:'业经施行',progressPercent:100}]},
    [],g.turn,[{edictIds:[id],ref:'region_updates[0]',status:'applied'}]);
  t.status='pending';t.feedback='';t.progressPercent=0;
  const before=plain(g._edictTracker);reject(b.act({ref,side,reason}));
  A.deepEqual(plain(c.GM._edictTracker),before);A.ok(!b.read());
 }
 // 真实从众议诏号与效力册。已落实、撤销、重号、缺号均拒，不能靠同题新号或另案回报顶替。
 for (const mode of ['completed','applied','cancelled','progress','swapped','duplicate','second','removed','missing','pending','unrelated']){
  const {c,g,ref,side,h}=await heldFixture(),b=use(c,key,ref),t=g._edictTracker.find(x=>x.id===h._publicHeld.tracker);
  A.ok(t&&t.source==='tinyi2');const id=t.id;
  const actual=mode==='applied'||mode==='completed'?[{edictIds:[id],ref:'region_updates[0]',status:'applied'}]:[];
  if(mode==='swapped')t.id='新编号';
  if(mode==='removed')g._edictTracker=[];
  if(mode==='duplicate'||mode==='second'||mode==='unrelated'){
   const other={...t,id:mode==='duplicate'?id:'other'};
   if(mode==='unrelated'||mode==='duplicate')other.content='另案';
   g._edictTracker.push(other);
  }
  if(['completed','applied','cancelled','progress','missing','pending','unrelated'].includes(mode)){
   const feedback={edictId:mode==='unrelated'?'other':id,status:['completed','cancelled','unrelated'].includes(mode)?
    (mode==='cancelled'?mode:'completed'):'pending',feedback:'核对原号',progressPercent:mode==='completed'?100:mode==='progress'?5:0};
   c.TM.EdictOutcomes.receive(g,{edict_feedback:mode==='missing'?[]:[feedback]},[],g.turn,actual);
   if(actual.length)A.equal(t.outcomes[0].effects[0].status,'applied');
  }
  const pre=plain(g._edictTracker),ok=['pending','missing','unrelated'].includes(mode);
  const read=b.read();A.equal(!!read,ok,mode);const result=b.act({ref,side,reason});
  if(ok)written(result);else reject(result);
  A.deepEqual(plain(c.GM._edictTracker),pre);A.equal(c.GM._ccHeldItems.length,ok?0:1);
 }
 const bad=await heldFixture(false);A.ok(!bad.h._publicHeld);
 const x=await heldFixture(),w=use(x.c,key,x.ref);w.read();const old=x.c._ty3_queueReissue;
 x.c._ty3_queueReissue=(...a)=>{old(...a);throw Error('入册中断');};
 reject(w.act({ref:x.ref,side:x.side,reason}));A.equal(x.c.GM._ccHeldItems.length,1);A.equal((x.c.GM._pendingTinyiTopics||[]).length,0);
 const {c,g,ref,side,topic}=await heldFixture(),b=use(c,key,ref);
 c.CY._ty3_paMeta={topic:'上一场预填'};A.ok(b.read(),c.TM.Referee.Civic[key].view(ref).error);
 const guard=()=>JSON.stringify([c.CY,g._courtRecords,g.parties,g.partyState,g.edicts,g._courtResolutions]),pre=guard();
 written(b.act({ref,side,reason}));A.equal(guard(),pre);A.equal(g._ccHeldItems.length,0);
 A.equal(c._ty3_topicDisplayText(g._pendingTinyiTopics[0]),topic);
 A.ok(!g._pendingTinyiTopics[0].reissuePayload.draftEdict);
 const z=use(c,key,ref);z.read();reject(z.act({ref,side,reason}));
 console.log('PASS 公议与封驳互证，只从留中入待议，不开会不带草诏');
}
function nextTurn(c){
 const g=c.GM,s=c.TM.SimTime,p=s.prepare(g);A.ok(s.commit(g,p).ok);g.turn=p.toTurn;
}
async function liveHeld(c){
 const {ref,topic,side,h}=await seal(c,true,true);A.ok(h._publicHeld,'公议记录须互认');
 const source=()=>c._cc2_collectAgendaSources({includeHeld:true}).find(x=>x.title===topic);
 A.equal(source().ref,'ccHeld');
 const heldSave=plain(c._buildSaveState({format:'idb',detach:true}));
 await c.fullLoadGame({gameState:heldSave},{source:'referee-public-seal'});nextTurn(c);
 const g=c.GM;A.equal(source().ref,'ccHeld');
 const b=use(c,'heldReissue',ref);A.ok(b.read(),c.TM.Referee.Civic.heldReissue.view(ref).error);
 const before=JSON.stringify([c.CY,g._courtResolutions,g._courtRecords,g.parties,g.edicts,g._edictTracker]);
 written(b.act({ref,side,reason:'乡学有新案'}));A.equal(before,JSON.stringify([c.CY,g._courtResolutions,g._courtRecords,g.parties,g.edicts,g._edictTracker]));
 A.equal(source().ref,'pendingTinyi');return ()=>{A.equal(source().ref,'pendingTinyi');
  A.equal(c.GM._pendingTinyiTopics.find(x=>x.topic===topic).reissuePayload.sourceCourtId,ref);};
}
const startPolicy='将「崇文兴学」定为国策。',stopPolicy='废止国策「崇文兴学」。';
function outcome(c,e,former){
 const g=c.GM,raw={edictId:e.id,feedback:'遵诏照办',status:'completed',progressPercent:100,
  efficacy:former?'one_off':'standing',revokes:former?[former]:[]};
 c.TM.EdictOutcomes.receive(g,{edict_feedback:[raw]},[],g.turn,[]);
}
function policyFixture(){
 const x=ruler(),{c,g}=x;c.addEB=()=>{};c.P.mechanicsConfig={policyTree:[]};
 const a=declare(x,startPolicy),item={id:'custom_100',name:'崇文兴学',turn:g.turn,category:'general'};
 g.customPolicies=[item,{name:'其他',id:'other'}];
 const api=c.TM.Referee.Civic.policyRepeal;
 api.admitted(g,a.e,{decree:startPolicy},{...item});A.equal(item._admission,undefined);
 api.admitted(g,a.e,{decree:startPolicy,economic:'兼议'},item);A.equal(item._admission,undefined);
 api.admitted(g,a.e,{decree:startPolicy},item);A.ok(item._admission);
 outcome(c,a.e);g.turn++;const b=declare(x,stopPolicy);A.ok(api.view(b.ref).error);
 outcome(c,b.e,a.ref);A.equal(a.t.efficacy.state,'revoked');
 const row={ref:b.ref,side:'e',reason:'对照两份原诏、起居注与现行效力册'};
 return {...x,a,b,item,row,w:use(c,'policyRepeal',b.ref)};
}
function policyTests(){
 const {c,g,w,row}=policyFixture();A.ok(w.read(),c.TM.Referee.Civic.policyRepeal.view(row.ref).error);
 reject(w.act({...row,side:'w'}));const before=plain(g._edictTracker);written(w.act(row));
 A.deepEqual(plain(g._edictTracker),before);A.equal(g.customPolicies.length,1);A.equal(g.customPolicies[0].name,'其他');
 for(const change of [
  ({g,a})=>{g.edicts.push({...a.e,status:'draft',id:'competing',polishVersion:2});g._edictTracker.push({id:'competing',turn:7,category:'政令'});},
  ({g,a})=>{g.edicts.push({...a.e,status:'promulgated',id:'competing',polishVersion:2});},
  ({a})=>{a.t.efficacy.endedBy='other';},({a})=>{a.t.efficacy.state='standing';},({a})=>{delete a.e._governanceOrigin;},
  ({b})=>{b.q.hidden=true;},({b})=>{b.t.status='cancelled';},({b})=>{b.t.outcomes[0].turn--;},
  ({a})=>{a.q.content='旧诏已改';},({item})=>{delete item._admission;},({item})=>{item.id='custom_replaced';},
  ({g,item})=>{g.customPolicies.push({...item});},({g})=>{g._savedCustomPolicies=[];},
  ({c,item})=>{c.P.mechanicsConfig.policyTree=[{name:item.name}];},
  ({c,item})=>{c.P.mechanicsConfig.policyTree=[{prerequisites:[item.id]}];},
  ({c,item})=>{c.P.mechanicsConfig.policyTree=[{prerequisites:[item.name]}];}
 ]){
  const x=policyFixture();x.w.read();change(x);reject(x.w.act(x.row));A.ok(x.g.customPolicies.includes(x.item));
 }
 const z=policyFixture(),api=z.c.TM.Endturn.AI.apply,remove=api.landPolicyRemoval;
 z.w.read();api.landPolicyRemoval=(...args)=>{remove(...args);throw Error('移除中断');};
 reject(z.w.act(z.row));A.equal(z.c.GM.customPolicies.length,2);
 console.log('PASS 仅注销有双份原诏、实际入册与独立效力记录的文教国策');
}
async function livePolicy(c){
 const draft=polish(c,startPolicy,"keep");A.equal(draft.status,"draft");
 const first=publish(c,'庠序当兴，此为成例！',{kind:'enact',name:'崇文兴学'}),item=c.GM.customPolicies.find(x=>x.name==='崇文兴学');
 A.equal(item._admission.edictId,first.id);A.match(c.getCustomPolicyContext(),/崇文兴学/);
 outcome(c,first);
 A.equal(await c.SaveManager.saveToSlot(2,'本机文教原诏'),true);
 const firstScope=first._confirmedEdictIntent.originTimeline;
 A.equal(await c.SaveManager.loadFromSlot(2),true);
 const savedOriginal=c.GM.edicts.find(e=>e.id===first.id);
 A.equal(savedOriginal._confirmedEdictIntent.originTimeline,firstScope);
 A.equal(savedOriginal._confirmedEdictIntent.timeline,c.GM._timelineId);
 // An imported save can retain normal prose without acquiring local evidence.
 const save=plain(c._buildSaveState({format:'idb',detach:true}));
 A.equal(await c.TM_SaveDB.save('slot_3',save,{type:'imported',name:'普通副卷'}),true);
 A.equal(await c.SaveManager.loadFromSlot(3),true);
 A.equal(c.TM.EdictConfirmedIntent.read(c.GM,c.GM.edicts.find(e=>e.id===first.id)),null);
 A.equal(await c.SaveManager.loadFromSlot(2),true);nextTurn(c);
 const before=polish(c,stopPolicy,"replace");
 const preserved=c.GM.customPolicies.find(x=>x.name==='崇文兴学');
 const second=publish(c,'原立之策当销，明示有司！',{kind:'repeal',policyId:preserved.id}),g=c.GM,ref=second.id;
 A.equal(before.status,'draft');A.ok(!g._edictTracker.some(t=>t.id===before.id||t.id===draft.id));
 A.ok(c.TM.Referee.Civic.policyRepeal.view(ref).error);outcome(c,second,first.id);
 const b=use(c,'policyRepeal',ref),row={ref,side:g.playerInfo.factionId,reason:'据原颁行与撤诏'};
 A.ok(b.read(),c.TM.Referee.Civic.policyRepeal.view(ref).error);written(b.act(row));
 A.doesNotMatch(c.getCustomPolicyContext(),/崇文兴学/);
 A.equal(await c.SaveManager.saveToSlot(2,'本机文教撤止'),true);
 A.equal(await c.SaveManager.loadFromSlot(2),true);
 A.doesNotMatch(c.getCustomPolicyContext(),/崇文兴学/);A.equal(c.GM._lastPolicyRemoval,c.GM.turn);
 const z=use(c,'policyRepeal',ref);z.read();reject(z.act(row));
 console.log('PASS 天启原颁诏、两次正式存读、跨轮撤诏与最后一项不复活');
}
async function live(){
 const B=require('./smoke-start-game-data-integrity'),book=require('./lib-storage-read-deadlines').fixture(),c=B.loadGame('sc-tianqi7-1627',book.c);
 c.P.ai.key=c.P.ai.url=c.P.ai.model='';c.fetch=async()=>{throw Error('no network');};

 try{
  A.ok(B.attachTianqiMap(c));c.doActualStart('sc-tianqi7-1627');
  for(let i=0;i<180&&!c.__entered;i++)await new Promise(r=>setTimeout(r,30));A.ok(c.__entered);
  await livePolicy(c);
  const checks=[await liveHeld(c),liveTransit(c),liveInfluence(c),liveProsperity(c),];
  const save=plain(c._buildSaveState({format:'idb',detach:true}));await c.fullLoadGame({gameState:save},{source:'referee-governance'});
  checks.forEach(check=>check());

  console.log('PASS 天启正式入口及存读 '+(checks.length+1)+' 组');
 }finally{B.stop();}
}
async function tiny(){policyTests();await heldTests();transit();influence();prosperity();legacy();}
(async()=>{if(!process.argv.includes('--live'))await tiny();if(!process.argv.includes('--tiny'))await live();process.exit(0);})()
 .catch(e=>{console.error((e.stack||String(e)).slice(0,970));process.exit(1);});