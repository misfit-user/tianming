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
  after:['tm-referee-writes.js','tm-referee-write-order.js','tm-referee-write-civic.js'],
  globals:{SettlementPipeline:{register(){}},addEB(){throw Error('不发报');},_dbg(){},escHtml:String,getTSText:()=>''}});
 const me={id:'me',name:'本人',factionId:'e',isPlayer:true,alive:true};
 const g=c.GM={turn:7,daysPerTurn:30,playerCharacterId:'me',chars:[me,{id:'a',name:'李国普',factionId:'e',alive:true}],
  facs:[{id:'e',name:'东',isPlayer:true},{id:'w',name:'西'}],armies:[],parties:[],classes:[],edicts:[],letters:[],
  evtLog:[],rels:{},_turnReport:[],minxin:{trueIndex:70},guoku:{money:100},_imperialReports:[]};
 c.P.playerInfo={characterName:'本人',factionId:'e',factionName:'东'};c.buildIndices();
 c.TM.Player={getCharacter:g=>g.chars.find(v=>v.id===g.playerCharacterId)};
 return {c,g,me};
}
function reject(r){A.equal(r.ok,false,JSON.stringify(r));A.ok(!r.changed);}
const rule='每轮都必须记下水利进展';
function setup(c,ref='dir_7_c7spp'){
 const g=c.GM,d={id:ref,content:rule,type:'rule',turn:g.turn,_wentianActorId:'me',category:'narrative'};
 g._playerDirectives=[d,{id:'other',type:'rule',content:'它项',_lastStatus:'pending'},
  {id:'once',type:'correction',content:'本轮纠正',_pendingRemovalAfterApply:true}];
 g._wentianHistory=[{role:'player',turn:g.turn,content:rule},
  {role:'system',content:'✅ 已入库 [id='+ref+']·下回合推演强制参照·回报执行状况'}];
 return {d,b:use(c,'ruleMiss',ref),row:{ref,reason:'本轮因水情未明而漏报'}};
}
function missTest(){
 const {c,g}=fixture(),{d,b,row}=setup(c);
 {
  const x=fixture(),a=setup(x.c);delete x.g._turnReport;
  A.ok(a.b.read());A.equal(x.g._turnReport,undefined);A.ok(a.b.act(a.row).ok);
  A.equal(x.g._turnReport.length,1);A.equal(x.g._turnReport[0].id,a.row.ref);
 }
 const other=plain(g._playerDirectives.slice(1));
 reject(b.act(row));A.ok(b.read());
 for(const v of [{status:'followed'},{reason:''},{ref:'other'},{evidence:'虚报'},{reason:'<i>误填'}])reject(b.act({...row,...v}));
 const r=b.act(row);A.ok(r.ok,JSON.stringify(r));A.equal(d._lastStatus,'ignored');A.equal(d._ignoredCount,1);
 A.equal(d._lastCheckTurn,7);A.deepEqual(plain(g._playerDirectives.slice(1)),other);
 A.deepEqual(plain(g._turnReport),[{type:'directive_compliance',id:d.id,status:'ignored',reason:row.reason,evidence:'',turn:7}]);
 const fresh=use(c,'ruleMiss',row.ref);fresh.read();reject(fresh.act(row));
 for(const edit of [
  x=>x.g.playerCharacterId='a',x=>x.g.playerInfo={characterId:'a'},x=>x.g.startContext={currentPlayerCharacterId:'a'},
  x=>delete x.d._wentianActorId,x=>x.d.category='absolute',x=>x.d._absolute=true,
  x=>x.d._pendingRemovalAfterApply=true,x=>x.d.operationReceipts=[],x=>x.d.hardChanges=[],x=>x.d._watch=[],
  x=>x.d._ignoredCount=-1,x=>x.d._lastCheckTurn=8,x=>x.d._lastStatus='unknown',x=>x.d.content='新文',
  x=>x.g._wentianHistory[0].hidden=true,x=>x.g._wentianHistory[1].content='旧号',x=>x.g._wentianHistory.reverse(),
  x=>x.g._playerDirectives.push({...x.d}),x=>x.g._turnReport={},x=>x.g._turnReport=null,x=>x.g._savedPlayerDirectives=[]
 ]){
  const x=fixture();Object.assign(x,setup(x.c));edit(x);const before=JSON.stringify(x.g);
  A.equal(x.b.read(),null,String(edit));reject(x.b.act(x.row));A.equal(JSON.stringify(x.g),before);
 }
 {
  const x=fixture(),a=setup(x.c);a.b.read();a.d._ignoredCount=3;
  reject(a.b.act(a.row));A.equal(a.d._ignoredCount,3);
 }
 {
  const x=fixture(),a=setup(x.c);a.b.read();
  const before=JSON.stringify(x.c.GM._playerDirectives);
  Object.defineProperty(x.g._turnReport,'push',{configurable:true,value(){throw Error('报告中断');}});
  reject(a.b.act(a.row));A.equal(JSON.stringify(x.c.GM._playerDirectives),before);A.equal(a.b.w.book.size(),0);
 }
 console.log('PASS 问天规则：本人确认、漏报、转身拒写、旁账守恒及中断回滚');
}
function liveRule(c){
 const g=c.GM;
 if(!g._wentianHistory)g._wentianHistory=[];
 g._wentianHistory.push({role:'player',content:rule,turn:g.turn});
 const old=[c._$,c._wtRenderHistory,c.toast];
 try{
  c._$=()=>null;c._wtRenderHistory=c.toast=()=>{};
  c._wtPending={raw:rule,turn:g.turn,type:'rule',category:'narrative'};
  c._wtConfirmPending();
 }finally{[c._$,c._wtRenderHistory,c.toast]=old;}
 const d=g._playerDirectives.at(-1),ref=d.id,b=use(c,'ruleMiss',ref);
 A.ok(b.read(),JSON.stringify([d,c.TM.Referee.Civic.ruleMiss.view(ref).error]));
 const r=b.act({ref,reason:'本轮水情未明，未报'});A.ok(r.ok,JSON.stringify(r));A.equal(d._ignoredCount,1);
 return ()=>{
  const saved=c.GM._playerDirectives.find(x=>x.id===ref);
  A.equal(saved._lastStatus,'ignored');A.equal(saved._ignoredCount,1);A.equal(saved._lastReason,'本轮水情未明，未报');
  const dup=use(c,'ruleMiss',ref);dup.read();reject(dup.act({ref,reason:'重复'}));
 };
}
function said(c,a,answer,ask='账册可有进展？'){
 const g=c.GM;
 if(!g.jishiRecords)g.jishiRecords=[];
 if(!g.wenduiHistory)g.wenduiHistory={};
 if(!g.wenduiHistory[a.name])g.wenduiHistory[a.name]=[];
 const pub={visibility:'public',turn:g.turn,player:g.playerCharacterId,actor:a.id,side:a.factionId};
 const r={turn:g.turn,char:a.name,playerSaid:ask,npcSaid:answer,loyaltyDelta:0,mode:'formal',_publicAudience:pub};
 g.jishiRecords.push(r);
 g.wenduiHistory[a.name].push({role:'player',content:ask},{role:'npc',turn:g.turn,content:answer,loyaltyDelta:0,_publicAudience:{...pub}});
 return r;
}
function setupDelay(c){
 const g=c.GM,a=g.chars.find(x=>x.name==='李国普'),task='查办乡仓账册',reason='簿本尚未送齐';
 const source={npc:a.name,task,source_type:'问对',source_conv_id:g.turn+'-'+a.name+'-formal',
  deadline:'3回合内',category:'query',willingness:.8};
 const first=said(c,a,'臣愿于3回合内'+task+'并复命。','可查办乡仓账册？');
 c.TM.ImperialOrders.fromDialogue(g,[source],[]);
 const d=g._npcCommitments[a.name].find(x=>x.sourceId==='dialogue:'+source.source_conv_id);
 const clock=c.TM.SimTime,p=clock.prepare(g);A.ok(clock.commit(g,p).ok);g.turn=p.toTurn;
 const current=said(c,a,task+'受阻，'+reason+'。');
 const f=c.TM.Referee.Writes.localLedgerOwner(),row={ref:d.id,actor:a.id,side:f.id,reason};
 return {c,g,a,d,first,current,row,b:use(c,'dialogueDelay',d.id)};
}
function delayOk(c,x=setupDelay(c)){
 const {a,d,g,b,row}=x;
 const deadline=d.dueDay,others=JSON.stringify([g._imperialReports,g.memorials,g.letters,a._memory]);
 reject(b.act(row));A.ok(b.read(),c.TM.Referee.Civic.dialogueDelay.view(d.id).error);
 for(const edit of [{reason:'另有隐情'},{actor:'别人'},{side:'w'},{status:'completed'},{feedback:'复命'}])reject(b.act({...row,...edit}));
 const r=b.act(row);A.ok(r.ok,JSON.stringify(r));A.equal(d.status,'delayed');A.equal(d.dueDay,deadline);
 A.equal(others,JSON.stringify([g._imperialReports,g.memorials,g.letters,a._memory]));
 return ()=>{
  const task=c.GM._npcCommitments[a.name].find(x=>x.id===row.ref);
  A.equal(task.status,'delayed');A.equal(task.dueDay,deadline);A.equal(task.verificationStatus,'pending');A.equal(task.progress,0);
  A.ok(c.TM.ImperialOrders.context(c.GM,a.name).includes('['+d.id+'] '+d.task+'；逾期或受阻'));
  const dup=use(c,'dialogueDelay',row.ref);dup.read();reject(dup.act(row));
 };
}
function delayTest(){
 delayOk(fixture().c)();
 for(const edit of [
  x=>delete x.first._publicAudience,x=>delete x.current._publicAudience,x=>x.first._publicAudience.actor='a2',
  x=>x.current._publicAudience.visibility='private',x=>x.current._publicAudience.player='b',
  x=>delete x.g.wenduiHistory[x.a.name][1]._publicAudience,x=>delete x.g.wenduiHistory[x.a.name][3]._publicAudience,
  x=>x.g._eavesdroppedTopics=[{turn:x.first.turn,target:x.a.name,mode:'screened'}],
  x=>x.first.mode='secret',x=>x.current.hidden=true,x=>x.current.npcSaid='并未受阻',x=>x.first.npcSaid='另议',
  x=>x.g.jishiRecords.push({...x.first}),x=>x.g.wenduiHistory[x.a.name].pop(),
  x=>x.g.wenduiHistory[x.a.name][3].secret=true,x=>x.g.wenduiHistory[x.a.name][0].content+='新问',
  x=>x.d.dueDay++,x=>{x.d.deadline++;x.d.dueDay+=30;},x=>x.d.status='executing',x=>x.d.progress=10,
  x=>x.d._sc1qSourceConvId='别号',x=>x.d.sourceRefs[1].id='错号',x=>x.d.feedback='已经上报',
  x=>x.a.factionId='w',x=>x.g.chars[0].factionId='w',x=>x.c.P.playerInfo.characterName=x.a.name,
  x=>x.g.playerCharacterId=x.a.id,x=>x.g._npcCommitments[x.a.name].push({...x.d}),
  x=>x.g._indices.charByName.delete(x.a.name),x=>x.g._imperialReports.push({taskId:x.d.id})
 ]){
  const x=setupDelay(fixture().c);edit(x);const before=JSON.stringify(x.g);
  A.equal(x.b.read(),null,String(edit));reject(x.b.act(x.row));A.equal(JSON.stringify(x.g),before);
 }
 const x=setupDelay(fixture().c),api=x.c.TM.ImperialOrders,old=api.fromDialogue;
 x.b.read();api.fromDialogue=(...args)=>{old(...args);x.g._imperialReports.push({bogus:true});};
 reject(x.b.act(x.row));A.equal(x.c.GM._npcCommitments[x.a.name][0].status,'pending');A.equal(x.c.GM._imperialReports.length,0);
 console.log('PASS 问对承诺原编号、纪事与问对两轮互证；不续期、不报完成、拒重与回滚');
}

const quotaText='诏准下科取士名额由350人调至370人。';
function quotaFixture(){
 const {c,g,me}=fixture(),ref='edict-7-100-1',f=g.facs[0];
 f.leader=me.name;f.leaderId=me.id;
 Object.assign(c.P.playerInfo,{playerRole:'君主',leaderIsPlayer:true,factionLeader:me.name,characterId:me.id});
 g.playerInfo={...c.P.playerInfo};
 c.P.keju={enabled:true,quotaPerExam:350,_quotaBaseline:350};c.TM.Player.getOriginalPlayerId=()=>me.id;
 const e={id:ref,turn:7,time:'今秋',text:quotaText,source:'polish',status:'promulgated',polishVersion:1,
  style:'elegant',styleLabel:'典雅',_chainEffects:[],buildingOrderRefs:[],buildingBindingText:''};
 e._examPlacesOrigin=c.TM.Referee.Civic.examPlaces.origin(g,e);A.ok(e._examPlacesOrigin);
 const q={turn:7,time:e.time,category:'诏令',content:'【诏书·颁行天下·第1次润色·典雅】\n'+quotaText,_edictRef:ref};
 const t={id:ref,content:quotaText,category:'诏书',turn:7,status:'pending',assignee:'',feedback:'',progressPercent:0,
  lastSubmittedTurn:7,_crossFactionChecked:true,_deliveryChecked:true,_deliveryStatus:'local'};
 g.edicts=[e];g.qijuHistory=[q];g._edictTracker=[t];
 return {c,g,k:c.P.keju,e,q,t,f,me,b:use(c,'examPlaces',ref),row:{ref,side:'e',reason:'核对起居注所录名额'}};
}
function quotaOk(c){
 const g=c.GM,el=c._edictEl;
 if(el){
  const text='下科增额，取士从公！', api=c.TM.EdictConfirmedIntent;
  const review=api.open(g);A.ok(review,'本位取士确认可用');A.equal(review.choices.quota,350);
  c._edictEl=n=>n==='edict-polished-text'?{value:text}:el(n);
  try{A.ok(c._applyPolishedEdict('replace',api.prepare(review.ticket,{kind:'quota',to:370},text)));}finally{c._edictEl=el;}
  A.equal(c._endTurn_collectInput().edicts.decree,text);
 }
 const ref=g.edicts.at(-1).id,b=use(c,'examPlaces',ref),row={ref,side:g.playerInfo.factionId,reason:'按原诏取士'};
 reject(b.act(row));A.ok(b.read(),c.TM.Referee.Civic.examPlaces.view(ref).error);
 for(const edit of [{side:'w'},{value:400},{delta:20},{reason:''}])reject(b.act({...row,...edit}));
 const k=c.P.keju,original=plain(k),r=b.act(row);A.ok(r.ok,JSON.stringify(r));
 A.deepEqual(plain(c.P.keju),{...original,quotaPerExam:370,_lastQuotaRuling:g.turn});
 const stamp=g.turn;
 return ()=>{
  const now=c.P.keju;A.equal(now.quotaPerExam,370);A.equal(now._lastQuotaRuling,stamp);
  const again=use(c,'examPlaces',ref);again.read();reject(again.act(row));
 };
}
function nextQuota(c){
 const g=c.GM,k=c.P.keju,el=c._edictEl,cmd='诏准下科取士名额由370人调至380人。';
 A.equal(k.quotaPerExam,370);A.equal(k._lastQuotaRuling,g.turn-1);
 if(el){
  c._edictEl=n=>n==='edict-polished-text'?{value:cmd}:el(n);
  const api=c.TM.EdictConfirmedIntent,review=api.open(g);A.ok(review);
  try{A.ok(c._applyPolishedEdict('replace',api.prepare(review.ticket,{kind:'quota',to:380},cmd)));}finally{c._edictEl=el;}
  A.equal(c._endTurn_collectInput().edicts.decree,cmd);
 }else{
  const id='edict-'+g.turn+'-200-1',e={...g.edicts.at(-1),id,turn:g.turn,text:cmd};
  e._examPlacesOrigin=c.TM.Referee.Civic.examPlaces.origin(g,e);
  g.edicts.push(e);
  g.qijuHistory.push({...g.qijuHistory.at(-1),_edictRef:id,turn:g.turn,content:'【诏书·颁行天下·第1次润色·典雅】\n'+cmd});
  g._edictTracker.push({...g._edictTracker.at(-1),id,turn:g.turn,lastSubmittedTurn:g.turn,content:cmd});
 }
 const e=g.edicts.at(-1),ref=e.id,b=use(c,'examPlaces',ref),row={ref,side:g.playerInfo.factionId,reason:'新一轮本方原诏'};
 A.ok(e._examPlacesOrigin);A.ok(b.read(),c.TM.Referee.Civic.examPlaces.view(ref).error);
 const r=b.act(row);A.ok(r.ok,JSON.stringify(r));A.equal(k.quotaPerExam,380);A.equal(k._lastQuotaRuling,g.turn);
 const dup=use(c,'examPlaces',ref);dup.read();reject(dup.act(row));
}
function quotaTest(){
 {
  const x=quotaFixture();quotaOk(x.c)();
  x.k.turn=0;x.g.turn++;nextQuota(x.c);
 }
 // 旧批没有诏号，保持绝对值幂等、相对量照加。接调度时只能选一路，不把无号增量冒认成同诏。
 for(const change of [{value:370},{delta:20}]){
  const x=quotaFixture(),news=[];x.c.addEB=(...args)=>news.push(args);
  x.c.TM.Endturn.AI.apply.landExamPlaces({keju_quota_change:change});
  A.equal(x.k.quotaPerExam,370);A.equal(news.length,1);x.b.read();reject(x.b.act(x.row));
  const y=quotaFixture(),other=[];y.c.addEB=(...args)=>other.push(args);
  y.b.read();A.ok(y.b.act(y.row).ok);A.equal(other.length,0);
  y.c.TM.Endturn.AI.apply.landExamPlaces({keju_quota_change:change});
  A.equal(y.k.quotaPerExam,change.delta?390:370);A.equal(other.length,change.delta?1:0);
  y.c.TM.Endturn.AI.apply.landExamPlaces({keju_quota_change:{value:350}});
  const again=use(y.c,'examPlaces',y.row.ref);again.read();reject(again.act(y.row));A.equal(y.k.quotaPerExam,350);
 }
 quotaOk(quotaFixture().c)();
 for(const edit of [x=>delete x.e._examPlacesOrigin,x=>x.e._examPlacesOrigin.actor='a',x=>x.f.leaderId='a',
  x=>x.me.factionId='w',x=>x.g.playerInfo.playerRole='平民',x=>x.e.status='draft',x=>x.e.hidden=true,
  x=>x.e.text='未准：'+quotaText,x=>x.q.content+='更定',x=>x.t._deliveryStatus='sending',x=>x.g._edictTracker.push({...x.t}),
  x=>x.k.enabled=false,x=>x.k.currentExam={},x=>x.k.currentEnke={},x=>x.k.quotaPerExam=360,x=>x.k._quotaBaseline=0,
  x=>x.k._lastQuotaRuling=null,x=>x.k._lastQuotaRuling=x.g.turn,x=>x.g._savedKeju={},x=>x.g.qijuHistory.push({...x.q})]){
  const x=quotaFixture();edit(x);A.equal(x.b.read(),null,String(edit));reject(x.b.act(x.row));A.notEqual(x.k.quotaPerExam,370);
 }
 const x=quotaFixture();x.b.read();x.k._quotaBaseline=320;reject(x.b.act(x.row));A.equal(x.k.quotaPerExam,350);
 const y=quotaFixture(),api=y.c.TM.Endturn.AI.apply,old=api.landExamPlaces;
 y.b.read();api.landExamPlaces=(...args)=>{old(...args);y.g.guoku.money++;};
 reject(y.b.act(y.row));A.equal(y.c.P.keju.quotaPerExam,350);A.equal(y.c.GM.guoku.money,100);
 console.log('PASS 取士名额：本方原诏、起居注、送达互证，拒改进行中考试和地方，世界与制度一同回滚');
}

function stabilityFixture(value=.3){
 const {c,g}=fixture();g.eraState={socialStability:value,economicProsperity:.5,dynastyPhase:'decline'};
 g.eraStateHistory=[{turn:6,socialStability:.35}];g.taxPressure=52;
 c.P.eraState={socialStability:.3,dynastyPhase:'decline'};
 const row={ref:'socialStability',reason:'地方赈济安定人心',direction:'升',degree:'中'};
 return {c,g,e:g.eraState,row,b:use(c,'eraStability',row.ref)};
}
function stabilityOk(c){
 const row={ref:'socialStability',reason:'地方赈济安定人心',direction:'升',degree:'中'};
 const g=c.GM,b=use(c,'eraStability',row.ref);
 A.equal(c.DA.era.socialStability(),.3);const old=g.eraState.dynastyPhase;
 reject(b.act(row));A.ok(b.read(),c.TM.Referee.Civic.eraStability.view(row.ref).error);
 for(const edit of [{ref:'dynastyPhase'},{direction:1},{degree:10},{degree:['轻']},{degree:'偏重'},{delta:1},{reason:''}])reject(b.act({...row,...edit}));
 const r=b.act(row);A.ok(r.ok,JSON.stringify(r));A.equal(c.DA.era.socialStability(),.35);
 return ()=>{
  A.equal(c.DA.era.socialStability(),.35);A.equal(c.GM.eraState.dynastyPhase,old);
  if('_socialStability'in c.GM.eraState)A.equal(c.GM.eraState._socialStability,.35);
  const again=use(c,'eraStability',row.ref);again.read();reject(again.act({...row,again:'另一件事'}));
 };
}
function stabilityTest(){
 stabilityOk(stabilityFixture().c)();
 for(const [degree,n] of [['轻',.02],['中',.05],['重',.1],['极',.1]]){
  const x=stabilityFixture();x.e._socialStability=.3;
  if(degree==='极')x.c.makeReactive(x.e,'eraState','socialStability',.3);
  A.ok(x.b.read());const r=x.b.act({...x.row,direction:'降',degree});A.ok(r.ok,JSON.stringify(r));
  A.equal(x.e.socialStability,.3-n);A.equal(x.e._socialStability,.3-n);A.equal(x.g.taxPressure,52);
  A.equal(x.g.eraStateHistory[0].socialStability,.35);A.equal(x.c.P.eraState.socialStability,.3);
 }
 for(const edit of [x=>x.g.eraState=x.c.P.eraState,x=>x.e._socialStability=.65,x=>x.g._savedEraState={},
   x=>x.g.eraStateHistory.push(x.e),x=>x.g._refereeStabilityTurn=9,x=>x.g._listeners={'eraState.socialStability':[{}]}]){
  const x=stabilityFixture();edit(x);A.equal(x.b.read(),null,String(edit));reject(x.b.act(x.row));
 }
 for(const v of [undefined,null,NaN,-1,0,.05,1.1,'0.3',Infinity]){
  const x=stabilityFixture();x.e.socialStability=v;x.b.read();reject(x.b.act({...x.row,direction:'降'}));
 }
 const z=stabilityFixture(.99);z.b.read();A.ok(z.b.act(z.row).ok);A.equal(z.e.socialStability,1);
 z.g.turn++;z.b.read();reject(z.b.act({...z.row,again:'重报'}));
 const x=stabilityFixture();x.b.read();x.e.socialStability=.7;reject(x.b.act(x.row));A.equal(x.e.socialStability,.7);
 const y=stabilityFixture(),api=y.c.TM.Endturn.AI.apply,old=api.landEraDelta;
 y.c.makeReactive(y.e,'eraState','socialStability',.3);y.b.read();
 api.landEraDelta=(...args)=>{old(...args);y.g.eraState.dynastyPhase='peak';};
 reject(y.b.act(y.row));A.equal(y.c.GM.eraState.dynastyPhase,'decline');A.equal(y.c.DA.era.socialStability(),.3);
 api.landEraDelta=old;A.ok(y.b.read());A.ok(y.b.act(y.row).ok);A.equal(y.c.GM.eraState._socialStability,.35);
 console.log('PASS 社会稳定度原读口、四档、同轮拒重、零界、响应式与平值、回滚续写');
}

function pressureFixture(value=52){
 const {c,g}=fixture();g.taxPressure=value;g.taxPolicy={rate:.3};g.fiscal={taxPressure:40};
 const row={ref:'taxPressure',reason:'本轮民间应差繁重',direction:'升',degree:'重'};
 return {c,g,row,b:use(c,'taxPressure',row.ref)};
}
function pressureOk(c){
 const row={ref:'taxPressure',reason:'本轮民间应差繁重',direction:'升',degree:'重'};
 const b=use(c,'taxPressure',row.ref),g=c.GM,prior=JSON.stringify([g.guoku,g.taxPolicy,g.fiscal]);
 A.equal(c.DA.era.taxPressure(),52);reject(b.act(row));A.ok(b.read(),c.TM.Referee.Civic.taxPressure.view(row.ref).error);
 for(const edit of [{ref:'taxRate'},{degree:['轻']},{taxPressure_delta:5},{taxRate:.5},{reason:''}])reject(b.act({...row,...edit}));
 const r=b.act(row);A.ok(r.ok,JSON.stringify(r));A.equal(c.DA.era.taxPressure(),62);A.equal(JSON.stringify([g.guoku,g.taxPolicy,g.fiscal]),prior);
 return ()=>{
  A.equal(c.DA.era.taxPressure(),62);A.equal(c.GM.taxPressure,62);
  const again=use(c,'taxPressure',row.ref);again.read();reject(again.act({...row,direction:'降',again:'换件也不重落'}));
 };
}
function pressureTest(){
 pressureOk(pressureFixture().c)();
 for(const [degree,d] of [['轻',2],['中',5],['重',10],['极',15]]){
  const x=pressureFixture();x.b.read();
  const r=x.b.act({...x.row,direction:'降',degree});A.ok(r.ok,JSON.stringify(r));A.equal(x.g.taxPressure,52-d);
  A.equal(x.g.fiscal.taxPressure,40);A.equal(x.g.taxPolicy.rate,.3);
  x.g.turn++;const again=use(x.c,'taxPressure',x.row.ref);A.ok(again.read());A.ok(again.act(x.row).ok);
 }
 for(const v of [undefined,null,NaN,-2,0,5,101,'55',Infinity]){
  const x=pressureFixture();x.g.taxPressure=v;x.b.read();reject(x.b.act({...x.row,direction:'降'}));
 }
 const x=pressureFixture();x.b.read();x.g.taxPressure=53;reject(x.b.act(x.row));A.equal(x.g.taxPressure,53);
 const z=pressureFixture(98);z.b.read();A.ok(z.b.act(z.row).ok);A.equal(z.g.taxPressure,100);
 const y=pressureFixture(),api=y.c.TM.Endturn.AI.apply,old=api.landGlobalDelta;
 y.b.read();api.landGlobalDelta=(...args)=>{old(...args);y.g.taxPolicy.rate=.5;};
 reject(y.b.act(y.row));A.equal(y.c.GM.taxPolicy.rate,.3);A.equal(y.c.DA.era.taxPressure(),52);A.equal(y.b.w.book.size(),0);
 console.log('PASS 全局税压原读口、四档上限、过轮再报、税率分账与中断回滚');
}

async function liveDelay(c){
 const g=c.GM,f=c.TM.Referee.Writes.localLedgerOwner();
 const actors=[c.findCharByName('李国普'),...g.chars.filter(a=>a.id&&a.name&&a.name!=='李国普'&&!a.isPlayer&&
   a.factionId===f.id&&!a.crossFaction&&a.alive!==false&&!a.dead&&!a._fakeDeath&&
   c.findCharByName(a.name)===a&&!a._envoy&&(!a.factionName||a.factionName===f.name)&&
   (!a.faction||a.faction===f.name||a.faction===f.id)&&!g._npcCommitments?.[a.name]?.length).slice(0,3)];
 A.equal(actors.length,4);
 const saved=[c._$,c._wdBuildPrompt,c.callAIMessagesStream,c._wenduiMode,c._wdScreened,c.renderJishi,g.wenduiTarget,c.P.ai.key,c._spendEnergy];
 const task='查办乡仓账册',reason='簿本尚未送齐',refRows=[],guarded='仅限内部的预设样本';
 try{
  const chat=c.document.createElement('div'),input={value:''};
  c._$=n=>n==='wd-modal-input'?input:n==='wd-modal-chat'?chat:null;
  c._wdBuildPrompt=()=>'';c.renderJishi=()=>{};c._spendEnergy=()=>true;c.P.ai.key='offline-stub';
  if(!g.wenduiHistory)g.wenduiHistory={};if(!g.jishiRecords)g.jishiRecords=[];
  async function send(a,answer,ask,screened,flip){
   g.wenduiTarget=a.name;c._wenduiMode='formal';c._wdScreened=screened;
   c.callAIMessagesStream=async()=>{if(flip){c._wdToggleScreen();c._wdToggleScreen();}
    return JSON.stringify({reply:answer,loyaltyDelta:0});};
   input.value=ask;const n=g.jishiRecords.length;
   await c.sendWendui();A.equal(g.jishiRecords.length,n+1);
   const r=g.jishiRecords.at(-1),h=g.wenduiHistory[a.name].at(-1);
   A.equal(r.mode,'formal');A.equal(Boolean(r._publicAudience),!screened&&!flip);
   A.equal(Boolean(h._publicAudience),!screened&&!flip);
   if(screened)A.ok(g._eavesdroppedTopics.some(t=>t.mode==='screened'&&t.turn===g.turn&&t.target===a.name));
  }
  for(const [i,a] of actors.entries()){
   await send(a,'臣愿于3回合内'+task+'并复命。','可查办乡仓账册？',i===2,false);
   const source={npc:a.name,task,source_type:'问对',source_conv_id:g.turn+'-'+a.name+'-formal',
     deadline:'3回合内',category:'query',willingness:.8};
   c.TM.ImperialOrders.fromDialogue(g,[source],[]);
   const d=g._npcCommitments[a.name].find(x=>x.sourceId==='dialogue:'+source.source_conv_id);
   A.ok(d);refRows.push({d,a,row:{ref:d.id,actor:a.id,side:f.id,reason}});
  }
  const s=c.TM.SimTime,p=s.prepare(g);A.ok(s.commit(g,p).ok);g.turn=p.toTurn;
  for(const [i,a] of actors.entries())await send(a,task+'受阻，'+(i===1||i===3?guarded:reason)+'。','账册可有进展？',i===1,i===3);
 }finally{[c._$,c._wdBuildPrompt,c.callAIMessagesStream,c._wenduiMode,c._wdScreened,c.renderJishi,g.wenduiTarget,c.P.ai.key,c._spendEnergy]=saved;}
 function refused(){
  for(const {a,row} of refRows.slice(1)){
   const b=use(c,'dialogueDelay',row.ref);A.equal(b.read()===null,true);
   const denied=c.TM.Referee.Civic.dialogueDelay.view(row.ref);A.ok(denied.error);
   A.equal(Object.keys(denied).join(','),'error');A.equal(JSON.stringify(denied).includes(guarded),false);
   const out=b.act(row);reject(out);
   A.equal(JSON.stringify(out).includes(guarded),false);A.equal(b.w.book.size(),0);
   A.equal(c.GM._npcCommitments[a.name].find(x=>x.id===row.ref).status,'pending');
  }
 }
 refused();
 const x=refRows[0],again=delayOk(c,{...x,g,b:use(c,'dialogueDelay',x.row.ref)});
 return ()=>{again();refused();};
}
async function live(){
 const B=require('./smoke-start-game-data-integrity'),c=B.loadGame();
 c.P.ai.key=c.P.ai.url=c.P.ai.model='';c.fetch=async()=>{throw Error('no network');};
 if(c.TM_SaveDB){c.TM_SaveDB.save=async()=>true;c.TM_SaveDB.listChronicleRecords=async()=>[];}
 try{
  A.ok(B.attachTianqiMap(c));c.doActualStart('sc-tianqi7-1627');
  for(let i=0;i<180&&!c.__entered;i++)await new Promise(r=>setTimeout(r,30));A.ok(c.__entered);
  const checks=[quotaOk(c),await liveDelay(c),liveRule(c),stabilityOk(c),pressureOk(c)];
  const save=plain(c._buildSaveState({format:'idb',detach:true}));await c.fullLoadGame({gameState:save},{source:'referee-civic'});
  checks.forEach(check=>check());
  nextQuota(c);
  console.log('PASS 天启公事原落法与正式存读 '+checks.length+' 组；存读后第二轮原诏改额 370→380');
 }finally{B.stop();}
}
function tiny(){pressureTest();stabilityTest();quotaTest();delayTest();missTest();}
(async()=>{if(!process.argv.includes('--live'))tiny();if(!process.argv.includes('--tiny'))await live();process.exit(0);})()
 .catch(e=>{console.error((e.stack||String(e)).slice(0,970));process.exit(1);});
