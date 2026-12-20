'use strict';
// Ordinary title and NewUI using a small made-up scenario, the shipped engine,
// fixed provider replies and a private synthetic IndexedDB origin.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {fixture}=require('./lib-storage-read-deadlines');
const start=require('./smoke-start-game-data-integrity');
const {h,pick,text}=require('./smoke-referee-native-edict-archive');
const {openNormalDesk,configuredDayJudge}=require('./smoke-referee-turn-wire');
const root=path.resolve(__dirname,'..'),sid='mini-first-configured-day',title='新卷日窗夹具';
const no=()=>{}, pause=()=>new Promise(r=>setTimeout(r,8));
const src=file=>fs.readFileSync(path.join(root,file),'utf8').replace(/^import .*$/gm,'').replace(/^export /gm,'');
async function until(take,label){
 for(let i=0;i<260;i++){const v=take();if(v)return v;await pause();}
 assert.fail(label);
}
async function openFirstTitle(c,caption=title){
 const squares=new Map(),sheets=[],canvas=h('main'),calls=new Map();
 const bus={
   on(k,f){const l=calls.get(k)||new Set();l.add(f);calls.set(k,l);return ()=>l.delete(f);},
   once(k,f){const off=this.on(k,x=>{off();f(x);});return off;},
   emit(k,x){for(const f of [...(calls.get(k)||[])])f(x);}
 };
 const juan=opts=>{
   const s={opts,closed:new Promise(r=>squares.set(opts,r)),why:null,get closing(){return !!this.why;},close(why){
     if(this.why)return;this.why=why||'dismiss';opts.onClosing?.(this.why);squares.get(opts)?.(this.why);
   }};
   sheets.push(s);return s;
 };
 const run=(body,b)=>vm.runInContext('(function('+Object.keys(b).join(',')+'){'+body+'})',c)(...Object.values(b));
 run(src('ui/adapter/kernel.js')+'\ninstallOpening();installLifecycle();',{bus,scenarioPerspective:()=>({})});
 const a=src('ui/adapter/game.js'), ad=run(a.slice(a.indexOf('function scenarios()'),a.indexOf('// 过回合（推演）'))+
   '\nreturn {newGame,scenarios};',{w:c,bus,boot:async()=>{},rehearse:()=>c.TM.Referee.Rehearsal,perspective:()=>({previewing:false})});
 const game={...ad,refereeTrial:{isWorld:()=>false},config:{canQuit:()=>false},once:bus.once.bind(bus),perspective:()=>({})};
 const make=run(src('ui/screens/title.js')+'\nreturn createTitle;',{
   h,juan,qianzi:()=>null,zhou:()=>null,loadFonts:async()=>{},num:String,SHOTS:{},TITLE_TO_DESK:[],
   profileOf:()=>({enter:'落座'}),openSettings:no,openSaves:no,demoBuild:()=>false,switchUiMode:no,
   fullscreenSupported:()=>false,cover:()=>({painted:Promise.resolve(),done:no}),plainError:String
 });
 let entered=false;
 const screen=make({root:canvas,study:{setShot:no,onFrame:no},game,onEnter:()=>{c.TM.Clock.enable();entered=true;}});
 const click=(j,label)=>j.opts.actions.find(action=>action.label===label).onclick({close:why=>j.close(why)});
 await screen.show();
 pick(canvas,n=>n?.tag==='button.primary').props.onclick();
 const chooser=sheets.at(-1),row=pick(chooser.opts.content,n=>n?.tag?.startsWith('button.pick-item')&&pick(n,v=>v===caption));
 assert(row,'choose the requested original by its actual catalogue caption');
 row.props.onclick();
 click(chooser,'展卷');
 const short=caption.split(/——|—/)[0]||caption;
 await click(await until(()=>sheets.at(-1)?.opts.title===short&&sheets.at(-1),'the actual opening was not shown'),'落座');
 await until(()=>entered,'the real title did not enter');
}
function daySchoolJudge(c,mode,project,name){
 const caravan=mode.startsWith('school-caravan-');
 const inspect=caravan?'inspectDayCaravan':'inspectDaySchool',advance=caravan?'advanceDayCaravan':'advanceDaySchool';
 const fact=name+' 18% → 20%，仍在办。',matter='p/1/project/day-'+(caravan?'caravan':'school');
 const closeout='p/1/closeout/day-note';
 const agenda=[[inspect,{matter}],[advance,{matter,project}],
   ['closeMatter',{matter,account:fact}],
   ...Array.from({length:5},(_,i)=>['closeMatter',{matter:'p/1/facet/day-'+i,account:'本面只核日窗，不追加政务事实'}])];
 let lastName,receipt,serial=0,submitted=false;
 const answer=(text,toolCalls=[])=>({ok:true,text,assistant:{role:'assistant',text,toolCalls}});
 return (packet,opts)=>{
   if(opts.id==='referee-project-audit'){
     const data=JSON.parse(packet.messages[0].text);
     assert.deepEqual(data,{receipt,claim:fact,ledger:{field:'在办项目进度',project:name,before:18,after:20}});
     if(mode==='school-during-audit')c.GM.activeProjects[0]._confidential=true;
     return answer(JSON.stringify({accept:!['school-audit-denied','school-caravan-audit-denied'].includes(mode),receipt}));
   }
   if(opts.id==='referee-chronicle'){
     const data=JSON.parse(packet.messages[0].text);
     assert.deepEqual(data,{turn:1,rows:[{id:receipt,fact}]});
     return answer(JSON.stringify({order:mode==='school-history-denied'?[]:[receipt],style:'annal'}));
   }
   assert.deepEqual(packet.tools.map(t=>t.name),['closeMatter',inspect,advance,'recordDayCloseout']);
   const result=packet.messages.at(-1).results?.[0]?.content;
   if(lastName===advance){
     receipt=result.match(/^【回执 (r[1-9][0-9]*)/)?.[1];assert(receipt&&result.includes(fact),result);
   }
   if(['school-audit-denied','school-caravan-audit-denied'].includes(mode)&&lastName==='closeMatter')return answer('原据未核。');
   let action=agenda.shift();
   if(!action&&!submitted&&mode!=='school-missing-note'){
     submitted=true;
     action=['recordDayCloseout',{matter:closeout,receipts:[mode==='school-bad-note'?'r999':receipt]}];
   }
   lastName=action?.[0];
   return action?answer('',[{name:action[0],input:action[1],id:'school-'+(++serial)}]):answer('本日窗已经查清。');
 };
}
function dayReviewJudge(c,mode,review,window=0){
 const answer=(text,calls=[])=>({ok:true,text,assistant:{text,toolCalls:calls}});
 const matter='p/1/review/day-due',covered='本面只核日窗，不追加政务事实';
 const acts=[['inspectDayReview',{matter}],['acknowledgeDayReview',{matter}],...
   c.TM.Referee.Intake.dayFacets.map((_,i)=>['closeMatter',{matter:'p/1/facet/day-'+i,account:covered}])];
 let step=0,receipt;
 return ({messages,tools},{id})=>{
   if(id==='referee-clock-review-audit'){
     const sent=JSON.parse(messages[0].text);receipt=sent.receipt;
     assert.match(receipt,/^r[1-9]\d*$/);
     assert.deepEqual(sent.ledger,{field:'到期原提醒签收',day:5,resolvedDay:5});
     assert.equal(sent.claim,'原提醒已阅：原定第 5 日，实到第 5 日；不处置原案。');
     return answer(JSON.stringify({accept:mode!=='review-read-audit-denied',receipt}));
   }
   if(id==='referee-chronicle'){
     const sent=JSON.parse(messages[0].text);
     assert.deepEqual(sent.rows,[{id:receipt,fact:'原提醒已阅：原定第 5 日，实到第 5 日；不处置原案。'}]);
     return answer(JSON.stringify({order:mode==='review-read-history-denied'?[]:[receipt],style:'annal'}));
   }
   assert.equal(id,'referee-turn');
   assert.match(messages[0].text,new RegExp('已走日序 '+window+' 至 5'));
   assert.deepEqual(tools.map(t=>t.name),['closeMatter','inspectDayReview','acknowledgeDayReview']);
   const prior=messages.at(-1);
   if(prior.role==='tool'&&prior.results[0].name==='inspectDayReview')assert(prior.results[0].content.includes(review.notice.text));
   const next=acts[step++];
   if(!next||mode==='review-read-omitted'&&next[0]==='acknowledgeDayReview')return answer('只核已走日窗。');
   return answer('',[{name:next[0],input:next[1],id:'review-fixture-'+step}]);
 };
}
function nativeOfficeIntakeUI(c){
 const elements=[],sheets=[],listeners=new Map();
 const bus={on(k,f){const set=listeners.get(k)||new Set();listeners.set(k,set);set.add(f);return()=>set.delete(f);},
   emit(k,value){for(const f of [...(listeners.get(k)||[])])f(value);}};
 const node=(tag,props,...children)=>{
   const v={tag,props,children,hidden:false,style:{},textContent:'',classList:{add(){},remove(){}},addEventListener(){}};
   elements.push(v);return v;
 };
 const juan=opts=>{
   const u={opts,closing:false,close(reason){if(!u.closing){u.closing=true;opts.onClosing?.(reason);}}};
   sheets.push(u);return u;
 };
 const mod=(file,body,globals={})=>
   vm.runInContext('(function('+Object.keys(globals).join(',')+'){'+src(file)+'\n'+body+'})',c)(...Object.values(globals));
 const office=mod('ui/adapter/offices.js','return {COURTS,groups,departments,department,ownPublicTransferRequests,checkPublicTransferPreparation,'+
   '...typeof canAcceptOriginalOfficeRequest===\'function\'?{canAcceptOriginalOfficeRequest,offerOriginalOfficeAcceptance,confirmOriginalOfficeAcceptance,cancelOriginalOfficeAcceptance}:{},'+
   '...typeof canPayOriginalOfficeRequest===\'function\'?{canPayOriginalOfficeRequest,offerOriginalOfficePayment,confirmOriginalOfficePayment,cancelOriginalOfficePayment}:{}};');
 const screen=mod('ui/screens/offices.js','return createOffices;',{
   h:node,replaceChildren:no,bus,num:String,juan,qianzi:()=>({setValue:no}),window:{addEventListener:no}
 });
 let preview=false;
 const perspective=()=>({previewing:preview});
 c.__newui={game:{perspective}};
 const adapter=src('ui/adapter/game.js'),start=adapter.indexOf('let officeReceiptEpoch = 0;'),end=adapter.indexOf('  captureMemorialDecision(');
 assert(start>=0&&end>start);
 const act=vm.runInContext('(function(w,bus,perspective,rehearse){'+adapter.slice(start,end)+'};return act;})',c)
   (c,bus,perspective,()=>c.TM.Referee.Rehearsal);
 const game={offices:office,perspective,on:bus.on,act};
 const view=screen({root:{append:no},game,profile:()=>({})});
 view.show();
 const action=()=>elements.find(el=>el.children.includes('受理原公库请示'));
 const pay=()=>elements.find(el=>el.children.includes('按原案亲拨'));
 const closeReceipt=()=>elements.find(el=>el.children.includes('确认收到实付回执'));
 return {action,visible:()=>!!action()&&!action().hidden,open(){action().props.onclick();return sheets.at(-1);},
   canPay:()=>!!pay()&&!pay().hidden,openPay(){pay().props.onclick();return sheets.at(-1);},
   canClose:()=>!!closeReceipt()&&!closeReceipt().hidden,openClose(){closeReceipt().props.onclick();return sheets.at(-1);},
   view,preview(v){preview=v;bus.emit('view:changed');},update:()=>bus.emit('view:changed')};
}
async function fullNativeOfficeArrival(c,mode){
 const g=c.GM,K=c.TM.Clock,T=c.TM.SimTime,F=c.TM.NPC.LocalAI,player=g.chars.find(p=>p.id===g.playerCharacterId);
 const org=c.TM.Referee.Pending.playerSeat(g).f.id, box=stock=>({stock,available:stock,quota:100,used:0});
 const tree=c.TM.OfficeHolderState.scopes(g).find(x=>x.organizationId===org)?.tree||[];
 g.officeTree=tree;
 const clerk=g.chars.find(x=>x.id==='public-account-officer')||
   {id:'public-account-officer',name:'小稿库吏',alive:true,factionId:org,faction:g.facs.find(f=>f.id===org).name,officialTitle:'库吏'};
 if(!g.chars.includes(clerk))g.chars.push(clerk);
 const holder=(x,id)=>({characterId:x.id,name:x.name,appointmentId:id,appointedTurn:1});
 const office=(id,label,money,position)=>({id,name:label,authorityFactionId:org,
   publicTreasury:{money:box(money),grain:box(0),cloth:box(0)},positions:[position]});
 tree.push(office('day-office-source','原起库',80,{id:'native-cashier',name:'库吏',holderId:clerk.id,holder:clerk.name,
   actualHolders:[holder(clerk,'day-cashier')] ,powers:{treasurySpend:true},treasuryBinding:{role:'custodian',accountRef:'day-office-source'}}),
   office('day-office-destination','原收库',0,{id:'native-clerk',name:'本位书记',holderId:player.id,holder:player.name,
   actualHolders:[holder(player,'day-clerk')]}));
 g.publicTreasuryConfig={schema:'tm-public-treasury/2',accounts:['day-office-source','day-office-destination'].map(id=>
   ({id,kind:'physical',factionId:org,source:{kind:'department',id}}))};
 g.documents=[{id:'native-day-source-doc',version:1,kind:'document',public:true,status:'confirmed',factStatus:'confirmed',
   organizationId:org,subjectId:'day-original-project',content:'小稿原材料，无外送'}];
 g.memorials=[{id:'native-day-public-transfer',version:1,kind:'public_work',public:true,status:'open',organizationId:org,
   subjectId:'day-original-project',allowPublicTransfer:true,transferPolicy:{allowMoney:true,maxMoney:mode.startsWith('office-pay-receipt-')?10:80,allowPartial:true},
   requestedAmount:10,purpose:'小稿原请示用途',fromAccount:'day-office-source',toAccount:'day-office-destination',
   sourceRefs:[{kind:'document',id:'native-day-source-doc',version:1}]}];
 c.__newui={game:{perspective:()=>({previewing:false})}};
 if(mode==='office-arrival-traditional'){
   g._tmTurnTiming='traditional';c.TM.Clock.disable(g);
   assert.equal(F.officeRequestPreparation(),'native-clock-required');assert.equal(F.offerOfficeDispatch(),null);
   assert.equal((g._npcPlans||[]).length,0);return console.log('PASS explicit traditional mode does not offer an undeliverable new original');
 }
 const offer=F.offerOfficeDispatch();assert(offer,'actual ordinary authored game can dispatch its one current public request: '+F.officeRequestPreparation());
 assert.equal(F.confirmOfficeDispatch(offer.token),'sent');
 const id=g._npcPlans.find(x=>x.id.startsWith('plan:newui-office-duty:')).id;
 const legacyTurn=mode==='office-arrival-possessed-private-legacy'||mode.startsWith('office-return-legacy-');
 const intakeMail=mode.startsWith('office-intake-hongyan-');
 let ordinaryId;
 function postOrdinary(){
   const G=c.GM,a=G.chars.find(x=>x.id===player.id),kind='native-ordinary-control';
   const original=G.memorials.find(x=>x.id==='native-day-public-transfer'),doc=G.documents[0];
   G.documents.push({...doc,id:kind+'-source',subjectId:kind,accessPolicy:'public'});
   G.memorials.push({...original,id:kind,subjectId:kind,sourceRefs:[{kind:'document',id:kind+'-source',version:1}]});
   const ordinary=F.requestPublicTransfer(a,{actionId:kind,targetId:clerk.id,organizationId:org,
     actingPositionId:'native-clerk',appointmentId:'day-clerk',fromAccount:'day-office-source',toAccount:'day-office-destination',
     amounts:{money:1},purpose:'对照旧式公库请示',subjectId:kind,
     matter:{kind:'memorial',id:kind,version:1},sourceRefs:[{kind:'document',id:kind+'-source',version:1}]},true);
   assert.equal(ordinary.outcome,'submitted',JSON.stringify(ordinary));
   ordinaryId=ordinary.planId;
 }
 async function untouchedAfterNormalTurn(){
   const G=c.GM,plans=()=>G._npcPlans,ordinary=()=>plans().find(p=>p.id===ordinaryId),protectedPlan=()=>proof(G);
   const request=mode.startsWith('office-arrival-'),m=()=>protectedPlan().messages[request?0:1],originalId=m().id;
   const unchanged=JSON.stringify(m()),before=JSON.stringify(G._publicTreasuryTransfers||[]);
   const balances=JSON.stringify(G.officeTree.filter(x=>x.id.startsWith('day-office-')).map(x=>x.publicTreasury.money.stock));
   const at=T.now(G),turn=G.turn;
   assert.equal(m().status,'in_transit');assert.equal(ordinary().messages[0].status,'in_transit');
   assert(!(G.letters||[]).some(x=>x.id===originalId));
   c.P.ai={...c.P.ai,key:'offline-fixture',model:'offline-fixture'};
   c._runPreSubmitPartyClassCalibration=async()=>{};
   let calls=0,passes=0,advance=c.TM.NPC.ActionLedger.advance;
   c.TM.NPC.ActionLedger.advance=function(world,options){
     if(!options?.localOnly)passes++;
     return advance.call(this,world,options);
   };
   c._endTurn_aiInfer=async(_a,_b,_c,_d,ctx)=>{
     calls++;ctx.results.sc1={shizhengji:'普通日窗固定答复',events:[]};
     return {shizhengji:'普通日窗固定答复',zhengwen:'原月已封存',timeRatio:0};
   };
   const desk=openNormalDesk(c);
   await desk.normalAdvance();
   assert.equal(calls,1,JSON.stringify(desk.notices));
   assert.equal(desk.notices.filter(([topic])=>topic==='game:advanced').length,1,JSON.stringify(desk.notices));
   assert(passes>0,'the real ordinary settlement reached its existing, non-local letter sweep');
   assert.equal(T.now(G),at);assert.equal(G.turn,turn);
   assert.equal(JSON.stringify(m()),unchanged,'ordinary sweep must not deliver a protected original withheld at its native boundary');
   assert.notEqual(protectedPlan().status,'ready');assert(!(G.letters||[]).some(x=>x.id===originalId));
   assert.equal(ordinary().messages[0].status,'delivered','ordinary sourced letters still use the stock closure');
   assert.equal(JSON.stringify(G._publicTreasuryTransfers||[]),before);
   assert.equal(JSON.stringify(G.officeTree.filter(x=>x.id.startsWith('day-office-')).map(x=>x.publicTreasury.money.stock)),balances);
   for(const key of ['slot_0','autosave']){
     const stored=(await c.TM_SaveDB.load(key)).gameState.GM;
     const storedPlan=stored._npcPlans.find(p=>p.id===id);
     assert.equal(storedPlan.messages[request?0:1].status,'in_transit');assert.notEqual(storedPlan.status,'ready');
     assert(!(stored.letters||[]).some(x=>x.id===originalId));assert.equal(JSON.stringify(stored._publicTreasuryTransfers||[]),before);
     assert.equal(stored._npcPlans.find(p=>p.id===ordinaryId).messages[0].status,'delivered');
   }
   console.log('PASS actual ordinary NewUI paired saves keep the native-only letter pending and deliver the actual legacy control',mode);
 }

 const proof=G=>G._npcPlans.find(x=>x.id===id);
 let monthlyCalls=0;
 const monthly=c._endTurn_updateSystems;assert.equal(typeof monthly,'function');
 c._endTurn_updateSystems=function(...args){monthlyCalls++;return monthly.apply(this,args);};
 const possessedArrival=mode.startsWith('office-arrival-possessed')||intakeMail,privateArrival=mode.startsWith('office-arrival-possessed-private');
 let firstCrossing;
 for(let day=1;day<=30;day++){
   if(day===29&&possessedArrival){
     if(legacyTurn||intakeMail)postOrdinary();
     assert(c.TM.Player.possess(clerk.id).ok);
     assert.equal(c.GM.playerCharacterId,clerk.id);
     assert(!nativeOfficeIntakeUI(c).visible(),'switching does not advance the original due date');
     if(privateArrival)g.documents[0].accessPolicy='ruler';
   }
   firstCrossing=await K.stepDay(g,{silent:true});
   assert(firstCrossing.ok);assert.equal(T.now(g),day);
   if(day<30)assert.equal(proof(g).messages[0].status,'in_transit');
 }
 const plan=proof(g),letter=plan.messages[0];
 if(privateArrival){
   assert.equal(g.turn,2);assert.equal(letter.status,'in_transit');
   assert(!g.letters?.some(x=>x.id===letter.id));assert(!nativeOfficeIntakeUI(c).visible());
   assert(!firstCrossing.newMailArrived);assert.equal((g._publicTreasuryTransfers||[]).length,0);
   if(legacyTurn)await untouchedAfterNormalTurn();
   return console.log('PASS changing to the named recipient cannot reveal an original source that ceased to be public');
 }
 if(possessedArrival){
   assert.equal(firstCrossing.newMailArrived,true,'the original addressed to the currently controlled recipient physically arrived');
   assert.equal(g.letters.filter(x=>x.id===letter.id&&x.toId===clerk.id&&x.deliveryDay===30).length,1);
   assert.equal(plan.messages.length,1,'delivery is not acceptance');
   assert.equal(plan.steps.length,0);
   assert(nativeOfficeIntakeUI(c).visible(),'the actual named recipient can take up the delivered original');
 }
 assert.deepEqual([monthlyCalls,g.turn,plan.status,letter.deliveredTurn,letter.deliveredDay,plan.messages.length],
   [1,2,'awaiting_response',2,30,1]);
 assert(K.configuredMonthlyReceipt(g));assert.equal((g._publicTreasuryTransfers||[]).length,0);
 assert(await c.SaveManager.saveToSlot(1));
 c.renderGameState=no;c.enterGame=no;assert(await c.SaveManager.loadFromSlot(1));
 assert.deepEqual([proof(c.GM).status,proof(c.GM).messages[0].deliveredDay,proof(c.GM).messages.length],
   ['awaiting_response',30,1]);
 assert((await K.stepDay(c.GM,{silent:true})).ok);
 assert.equal(proof(c.GM).messages.length,1);assert.equal((c.GM._publicTreasuryTransfers||[]).length,0);
 if(possessedArrival){
   assert.equal(c.GM.playerCharacterId,clerk.id);
   assert.equal(c.GM.letters.filter(x=>x.id===letter.id).length,1);
   assert(nativeOfficeIntakeUI(c).visible());
   console.log('PASS physical original delivery on day30 independent of sender perspective and visible to the actual possessed recipient after reopen');
 }
 console.log('PASS ordinary title, genuine monthly systems, real day-30 dispatch arrival and subsequent native save/reopen');
 const followPayment=mode.startsWith('office-pay-'),followOffice=mode.startsWith('office-return-')||followPayment;
 if(!mode.startsWith('office-intake-')&&!followOffice)return;
 if(intakeMail){
   const L=c.TM.NPC.ActionLedger;
   const {stationery,text:paperText}=require('./smoke-referee-courier-original-link');
   const timer=c.setTimeout;
   // Make both controls genuinely reachable over Hongyan (same-place letters use audiences instead).
   c.GM.chars.find(x=>x.id===player.id).location='原请东州';
   c.GM.chars.find(x=>x.id===clerk.id).location='具名西府';
   const originalId=letter.id,p=()=>proof(c.GM),row=()=>c.GM.letters.find(x=>x.id===originalId);
   const expired=mode==='office-intake-hongyan-expired';
   const desk=nativeOfficeIntakeUI(c);
   assert(desk.visible(),'original holder still has the proper office action');
   if(expired){
     const holder=c.GM.officeTree.find(x=>x.id==='day-office-source').positions.find(x=>x.id==='native-cashier').actualHolders[0];
     holder.expiresTurn=c.GM.turn;
     desk.update();
     assert(!desk.visible(),'expired holder cannot use the authorized office action');
   }
   const first=stationery(c);
   let legacyHtml='',legacyReplies=0;
   const legacyWindow={TM:{NPC:c.TM.NPC,__p8DraftsMsgPanels:{
     esc:String,fullHongyanText:String,openDeskOverlay(_k,html){legacyHtml=html;},handleModuleAction(){legacyReplies++;},
     openHongyanPreviewPanel:no}}};
   const legacyOverlay=vm.runInContext('(function(window,document){'+src('phase8-formal-drafts-message-panels.js')+
     ';return window.TM.__p8DraftsMsgPanels.openLetterReadOverlay;})',c)(legacyWindow,{getElementById:()=>true});
   const renderLegacy=raw=>{
     const card={id:raw.id,from:raw.from,content:raw.content,raw};
     legacyOverlay(card,[card],0);
   };
   const button=(n,title)=>n?.tag?.startsWith('button')&&n.children.includes(title)?n:n?.children?.map(v=>button(v,title)).find(Boolean);
   const find=(n,tag)=>n?.tag===tag?n:n?.children?.map(v=>find(v,tag)).find(Boolean);
   assert.equal(row()?.toId,clerk.id);
   await first.book.open();assert(first.book.opened);
   assert(paperText(find(first.root,'div.lt-flow')).includes(letter.content),'the actual addressed original can be read');
   assert(!button(first.root,'回书'),'Hongyan must not offer generic acceptance for the original office request');
   assert.match(paperText(first.root),/职官志.*受理/);
   assert.equal(first.letters.planChoices(originalId),null);
   renderLegacy(row());assert.match(legacyHtml,/职官志.*受理/);
   assert(!legacyHtml.includes('class="lr-reply-btn"'));
   legacyWindow._tmLetterReadReply();assert.equal(legacyReplies,0);
   assert.equal(first.letters.send({content:'复述来函',targets:[player.name],replyingTo:originalId,planChoice:'accept'}).ok,false);
   const outcome=L.playerRespond(p().id,'accept','不由职官志签收');
   assert.notEqual(outcome?.outcome,'submitted');
   const holder=c.GM.chars.find(x=>x.id===clerk.id);
   assert.notEqual(L.social(holder,{planId:p().id,phase:'respond',actionId:'fixture-same-original-reply-control',
     expectedRevision:1,termsVersion:1,response:'accept',content:'非职官志'}).outcome,'submitted');
   assert.equal(p().messages.length,1);assert(!row()._playerReplied);
   await first.book.close();c.setTimeout=timer;
   assert(L.advance(c.GM).ok,'ordinary legacy delivery still runs for unrelated letters');
   const ordinary=c.GM._npcPlans.find(x=>x.id===ordinaryId),other=ordinary.messages[0];
   assert.equal(other.status,'delivered');
   renderLegacy(c.GM.letters.find(x=>x.id===other.id));
   assert(legacyHtml.includes('class="lr-reply-btn"'));
   legacyWindow._tmLetterReadReply();assert.equal(legacyReplies,1);
   const old=stationery(c);
   await old.book.open(player.name);assert(old.book.opened);
   assert(paperText(find(old.root,'div.lt-flow')).includes(other.content));
   const control=button(old.root,'回书');assert(control,'actual unrelated old-form office request still has its reply button');
   control.props.onclick();
   const oldText=find(old.root,'textarea.lt-ta');assert(oldText);oldText.value='按原旧流程收文';
   const sendOld=button(old.root,'遣使');assert(sendOld);sendOld.props.onclick();
   assert.equal(ordinary.messages.length,2);assert.equal(ordinary.messages[1].data.response,'accept');
   await old.book.close();c.setTimeout=timer;
   if(!expired){
     desk.update();assert(desk.visible());
     const sheet=desk.open();sheet.opts.actions.find(x=>x.label==='确认受理').onclick({close:sheet.close});
     assert.equal(p().messages.length,2);
     assert(Object.values(c.GM._npcActionState.receipts).some(x=>x.playerOfficeAcceptance===1&&x.result.planId===p().id));
   }
   assert(await c.SaveManager.saveToSlot(1));assert(await c.SaveManager.loadFromSlot(1));
   assert.equal(p().messages.length,expired?1:2);assert.equal(row().id,originalId);
   assert(!(c.GM.letters||[]).some(x=>x.id===p().messages[1]?.id),'no pseudo receipt was floated or reconstructed on reopen');
   assert.equal((c.GM._publicTreasuryTransfers||[]).length,0);
   if(expired)assert(!nativeOfficeIntakeUI(c).visible());
   return console.log('PASS real Hongyan is read-only, the old letter replies normally, and only the active original office can accept after live checks',mode);
 }
 const before=nativeOfficeIntakeUI(c);
 assert(!before.visible(),'original sender cannot answer their own accepted terms');
 if(mode==='office-intake-positive'){
   // The named clerk is still an NPC here; the stock choice runner may
   // see the delivered job but cannot author a competing acceptance.
   F.runDutyChoices(8);
   assert.equal(proof(c.GM).messages.length,1);assert.equal(proof(c.GM).status,'awaiting_response');
 }before.view.hide();
 assert(c.TM.Player.possess(clerk.id).ok,'the actual supported actor switch grants the original seat');
 assert.equal(c.GM.playerCharacterId,clerk.id);
 const ui=nativeOfficeIntakeUI(c),current=()=>proof(c.GM);
 assert(!c.GM.letters?.some(x=>x.id===letter.id),'no synthetic Hongyan row for original NPC delivery after possession');
 assert(ui.visible(),'currently controlled qualified original recipient must have the actual NewUI action');
 const page=ui.open();
 assert.match(JSON.stringify(page.opts.content),/受理不等于拨付/);
 assert(!JSON.stringify(page.opts.content).includes('小稿原材料，无外送'));
 const accept=()=>page.opts.actions.find(a=>a.label==='确认受理').onclick({close:page.close});
 const source=()=>c.GM.memorials.find(p=>p.id==='native-day-public-transfer');
 const actual=c.GM.officeTree.find(x=>x.id==='day-office-source').positions.find(x=>x.id==='native-cashier');
 if(mode==='office-intake-leave')actual.actualHolders[0].expiresTurn=c.GM.turn;
 if(mode==='office-intake-terms')current().termsVersion++;
 if(mode==='office-intake-source')c.GM.documents[0].version++;
 if(mode==='office-intake-arrival')current().messages[0].deliveredDay=29;
 if(mode==='office-intake-view'){ui.preview(true);ui.preview(false);}
 if(mode==='office-intake-switch')assert(c.TM.Player.possess(player.id).ok);
 if(mode==='office-intake-policy'){
   source().allowPublicTransfer=false;delete source().transferPolicy;
   source().requestedTransfer={resource:'money',requestedAmount:10};
 }
 if(mode==='office-intake-private')c.GM.documents[0].accessPolicy='ruler';
 const original=JSON.stringify(source()),balances=c.GM.officeTree.filter(x=>x.id.startsWith('day-office-')).map(x=>x.publicTreasury.money.stock);
 await accept();await accept();
 assert.equal((c.GM._publicTreasuryTransfers||[]).length,0);
 assert.equal(JSON.stringify(source()),original,'acceptance does not create or alter an expense authorization');
 assert.deepEqual(c.GM.officeTree.filter(x=>x.id.startsWith('day-office-')).map(x=>x.publicTreasury.money.stock),balances);
 if(mode!=='office-intake-positive'&&!followOffice){
   assert.equal(current().messages.length,1);assert.equal(current().status,'awaiting_response');
   return console.log('PASS incompatible current actor/source terms never sign new response',mode);
 }
 const reply=current().messages[1];
 assert.deepEqual([current().messages.length,reply.kind,reply.status,reply.sentTurn,reply.deliveryTurn,reply.data.response,reply.toId],
   [2,'response','in_transit',2,3,'accept',player.id]);
 assert.equal(current().performerAppointmentId,'day-cashier');
 assert.equal(current().steps.length,0);
 const signed=Object.values(c.GM._npcActionState.receipts).find(r=>r?.playerOfficeAcceptance===1);
 assert(signed);assert.equal(signed.result.operationRefs[0].id,reply.id);assert.equal(signed.result.actorId,clerk.id);
 ui.update();assert(!ui.visible());
 assert(await c.SaveManager.saveToSlot(1));assert(await c.SaveManager.loadFromSlot(1));
 assert.equal(c.GM.playerCharacterId,clerk.id);
 assert.equal(current().messages[1].id,reply.id);assert.equal(current().messages[1].status,'in_transit');
 assert(Object.values(c.GM._npcActionState.receipts).some(r=>r?.playerOfficeAcceptance===1&&r.result.operationRefs[0].id===reply.id));
 console.log('PASS actual possessed recipient accepts exact delivered original, with one signed reply and no money movement');
 if(!followOffice)return;
 const stays=mode==='office-return-other-view';
 if(!stays)assert(c.TM.Player.possess(player.id).ok);
 const replyRow=()=>current().messages[1];
 const mark=()=>Object.values(c.GM._npcActionState.receipts).find(r=>r?.playerOfficeAcceptance===1);
 if(mode==='office-return-legacy-missing-receipt'){
   const book=c.GM._npcActionState.receipts,key=Object.keys(book).find(k=>book[k]===mark());
   assert(key);delete book[key];
   assert(await c.SaveManager.saveToSlot(1));assert(await c.SaveManager.loadFromSlot(1));
   assert(!c.GM._npcActionState.receipts[key]);assert.equal(c.GM.playerCharacterId,player.id);
 }
 if(mode==='office-return-legacy-unsigned')delete mark().officeAcceptanceOriginal;
 if(mode==='office-return-unsigned'||mode==='office-return-legacy-unsigned')delete mark().playerOfficeAcceptance;
 if(mode==='office-return-timing')replyRow().data.workTurns=replyRow().data.workTurns===1?2:1;
 if(mode==='office-return-content')replyRow().content='非原承办人签出的改写回函';
 if(mode==='office-return-private'||mode==='office-return-legacy-private')c.GM.documents[0].accessPolicy='ruler';
 const valid=mode==='office-return-positive'||stays||followPayment;
 const mail=id=>c.GM.letters?.filter(x=>x.id===id)||[];
 let crossing;
 while(T.now(c.GM)<60){
   if(legacyTurn&&T.now(c.GM)===59)postOrdinary();
   crossing=await K.stepDay(c.GM,{silent:true,skipMonthly:mode==='office-return-direct'&&T.now(c.GM)===59});assert(crossing.ok);
   if(T.now(c.GM)<60){assert.equal(replyRow().status,'in_transit');assert.equal(mail(reply.id).length,0);}
 }
 if(mode==='office-return-direct')assert((await K.runMonthlySettlement(c.GM,{silent:true})).ok);
 assert.equal(T.now(c.GM),60);assert.equal(c.GM.turn,3);assert.equal(monthlyCalls,2);
 assert.equal((c.GM._publicTreasuryTransfers||[]).length,0);
 assert.equal(current().steps.length,0);assert.equal(current().messages.length,2);
 if(!valid){
   assert.equal(replyRow().status,'in_transit');assert.equal(mail(reply.id).length,0);
   if(legacyTurn)await untouchedAfterNormalTurn();
   return console.log('PASS second native month does not deliver unbacked or no-longer-public response',mode);
 }
 assert.deepEqual([replyRow().status,replyRow().deliveredTurn,replyRow().deliveredDay,current().status],['delivered',3,60,'ready']);
 assert.equal(current().nextTurn,3+replyRow().data.workTurns);
 assert.equal(mail(reply.id).length,1);
 assert.equal(mail(reply.id)[0].toId,player.id);
 assert.equal(mail(reply.id)[0].npcMessageId,reply.id);
 assert.equal(mail(reply.id)[0].deliveryDay,60);
 assert.equal(crossing.newMailArrived,!stays,'the actual day clock alerts only the current recipient of the one returned letter');
 const mailAdapter=vm.runInContext('(function(turnTag,num){'+src('ui/adapter/letters.js')+'\nreturn {inbox,letter};})',c)(String,String);
 if(stays){
   assert(!mailAdapter.inbox().fresh.some(x=>x.id===reply.id));
   assert(c.TM.Player.possess(player.id).ok);
 }
 assert(mailAdapter.inbox().fresh.some(x=>x.id===reply.id&&!x.out));
 assert.match(mailAdapter.letter(reply.id).content,/并未拨付/);
 assert.equal(c.TM.NPC.ActionLedger.playerOfficeRequestProgress().accepted,1);
 assert(await c.SaveManager.saveToSlot(1));assert(await c.SaveManager.loadFromSlot(1));
 assert.equal(mail(reply.id).length,1);assert.equal(replyRow().deliveredDay,60);
 assert((await K.stepDay(c.GM,{silent:true})).ok);assert.equal(mail(reply.id).length,1);
 assert.equal((c.GM._publicTreasuryTransfers||[]).length,0);
 console.log('PASS real day-60 return reaches only the original addressee and survives real save/reopen, with no payment',mode);
 if(!followPayment)return;
 assert(c.TM.Player.possess(clerk.id).ok);
 const early=nativeOfficeIntakeUI(c);assert(!early.canPay(),'due date comes from the original accepted work interval');early.view.hide();
 assert(c.TM.Player.possess(player.id).ok);
 const due=current().nextTurn;
 while(c.GM.turn<due)assert((await K.stepDay(c.GM,{silent:true})).ok);
 assert.equal(c.GM.turn,due);assert.equal(T.now(c.GM),30*(due-1));assert(K.configuredMonthlyReceipt(c.GM));
 c.TM.NPC.LocalAI.runDutyChoices(8);
 assert.equal((c.GM._publicTreasuryTransfers||[]).length,0,'this native original requires a human choice even while the clerk is an NPC');
 assert.equal(current().status,'ready');assert.equal(current().steps.length,0);
 assert(c.TM.Player.possess(clerk.id).ok);
 const ledger=c.TM.NPC.ActionLedger,old=ledger.playerRespond(current().id,'deliver','不能借普通回话替付');
 assert.notEqual(old?.outcome,'completed');
 assert.equal((c.GM._publicTreasuryTransfers||[]).length,0);
 const newui=nativeOfficeIntakeUI(c);assert(newui.canPay(),'ordinary actual qualified office can explicitly pay at the true due date');
 const payPage=newui.openPay();assert.match(JSON.stringify(payPage.opts.content),/只拨已确认的原额/);
 const commit=()=>payPage.opts.actions.find(a=>a.label==='确认实付').onclick({close:payPage.close});
 const stock=()=>c.GM.officeTree.filter(x=>x.id==='day-office-source'||x.id==='day-office-destination').map(x=>x.publicTreasury.money.stock);
 const oldStock=stock(),beforeMatter=JSON.stringify(source());
 if(mode==='office-pay-leave')c.GM.officeTree.find(x=>x.id==='day-office-source').positions[0].actualHolders[0].appointmentId='reappointed';
 if(mode==='office-pay-out-of-view'){newui.preview(true);newui.preview(false);}
 if(mode==='office-pay-version')c.GM.documents[0].version++;
 if(mode==='office-pay-date')assert((await K.stepDay(c.GM,{silent:true})).ok);
 if(mode==='office-pay-remap'){
   c.GM.officeTree.push({id:'other-real-payment-account',name:'另一实体库',authorityFactionId:org,
     positions:[],publicTreasury:{money:box(0),grain:box(0),cloth:box(0)}});
   c.GM.publicTreasuryConfig.accounts.find(a=>a.id==='day-office-destination').source.id='other-real-payment-account';
 }
 if(mode==='office-pay-lower-quota')source().transferPolicy.maxMoney=5;
 if(mode==='office-pay-partial'){
   const money=c.TM.PublicTreasury,transfer=money.transfer;
   money.transfer=function(...args){
     const r=transfer.apply(this,args);
     if(r?.ok)r.paid.money=5; // simulate an incoherent partial report after the real two-leg writer
     return r;
   };
 }
 await commit();await commit();
 if(mode!=='office-pay-positive'&&!mode.startsWith('office-pay-receipt-')){
   assert.deepEqual(stock(),oldStock);assert.equal((c.GM._publicTreasuryTransfers||[]).length,0);
   assert.equal(current().status,'ready');assert.equal(current().steps.length,0);assert.equal(current().messages.length,2);
   return console.log('PASS no partial or unauthorized original payment remains',mode);
 }
 assert.equal(JSON.stringify(source()),beforeMatter);
 assert.deepEqual(Array.from(stock()),[oldStock[0]-10,oldStock[1]+10]);
 assert.equal(c.GM._publicTreasuryTransfers.length,1);assert.equal(current().steps.length,1);
 const paid=c.GM._publicTreasuryTransfers[0],receipt=current().messages[2];
 assert.deepEqual([paid.result.paid.money,receipt.kind,receipt.status,receipt.sentTurn,receipt.deliveryTurn,receipt.toId],
   [10,'delivery','in_transit',due,due+1,player.id]);
 const proofOfPayment=()=>Object.values(c.GM._npcActionState.receipts).find(x=>x?.playerOfficePayment===1);
 const paidBy=proofOfPayment();assert(paidBy);assert.equal(paidBy.result.actorId,clerk.id);
 assert.equal(paidBy.officePaymentOriginal.day,30*(due-1));assert.equal(paidBy.officePaymentOriginal.letter,receipt.id);
 assert(await c.SaveManager.saveToSlot(1));assert(await c.SaveManager.loadFromSlot(1));
 assert.equal(current().steps.length,1);assert.equal(proofOfPayment().officePaymentOriginal.letter,receipt.id);
 assert.equal(current().messages[2].status,'in_transit');assert.equal(c.GM._publicTreasuryTransfers.length,1);
 console.log('PASS actual earliest native due day, one explicit original payment and signed in-transit accounting receipt, real save/reopen');

 if(!mode.startsWith('office-pay-receipt-'))return;
 const pending=()=>current().messages[2], keepClerk=mode==='office-pay-receipt-positive',arrival=30*due;
 if(!keepClerk)assert(c.TM.Player.possess(player.id).ok);
 if(mode==='office-pay-receipt-unsigned')delete proofOfPayment().playerOfficePayment;
 if(mode==='office-pay-receipt-content')pending().content='这不是原实付正文';
 if(mode==='office-pay-receipt-private')c.GM.documents[0].accessPolicy='ruler';
 if(mode==='office-pay-receipt-conflict')c.GM._publicTreasuryTransfers.push(structuredClone(c.GM._publicTreasuryTransfers[0]));
 assert.equal(pending().status,'in_transit');
 assert.equal(mail(receipt.id).length,0);
 const failPaid=mode==='office-pay-receipt-interrupted';
 let paidCrossing,stoppedInReceipt=false;
 if(failPaid){
   const remember=c.NpcMemorySystem.remember;
   c.NpcMemorySystem.remember=function(...args){
     if(args[5]?.sourceId===receipt.id&&pending().status==='delivered'){
       stoppedInReceipt=true;throw Error('fixture stopped the actual receipt write');
     }
     return remember.apply(this,args);
   };
 }
 while(T.now(c.GM)<arrival){
   paidCrossing=await K.stepDay(c.GM,{silent:true,fromTimer:failPaid,skipMonthly:mode==='office-pay-receipt-direct'&&T.now(c.GM)===arrival-1});
   assert(paidCrossing.ok,JSON.stringify(paidCrossing));
   if(T.now(c.GM)<arrival){assert.equal(pending().status,'in_transit');assert.equal(mail(receipt.id).length,0);}
 }
 if(mode==='office-pay-receipt-direct')assert((await K.runMonthlySettlement(c.GM,{silent:true})).ok);
 if(failPaid){
   assert(stoppedInReceipt);assert.equal(paidCrossing.monthlyRan,false);
   assert.equal(c.GM.turn,due);assert.equal(T.now(c.GM),arrival);
   assert.equal(current().messages[2].status,'in_transit');assert.equal(mail(receipt.id).length,0);
   assert.deepEqual(Array.from(stock()),[oldStock[0]-10,oldStock[1]+10]);assert.equal(c.GM._publicTreasuryTransfers.length,1);
   return console.log('PASS interrupted actual paid receipt filing rolls the monthly arrival back but retains the already signed transfer',mode);
 }
 assert.equal(c.GM.turn,due+1);
 assert.equal(T.now(c.GM),arrival);
 assert.equal(monthlyCalls,due);
 assert.deepEqual(Array.from(stock()),[oldStock[0]-10,oldStock[1]+10]);
 assert.equal(c.GM._publicTreasuryTransfers.length,mode==='office-pay-receipt-conflict'?2:1);
 assert.equal(current().messages.length,3);
 if(!keepClerk&&mode!=='office-pay-receipt-claimant'&&!mode.startsWith('office-pay-receipt-close-')){
   assert(ledger.advance(c.GM).ok,'ordinary bulk arrival still runs, but not for a scoped receipt');
   assert.equal(pending().status,'in_transit');assert.equal(mail(receipt.id).length,0);
   assert.equal(ledger.playerOfficeRequestProgress().paidReceipts,0);
   return console.log('PASS no generic or native delivery without the exact due original accounting proof and public documents',mode);
 }
 assert.equal(paidCrossing.newMailArrived,!keepClerk);
 assert.deepEqual([pending().status,pending().deliveredTurn,pending().deliveredDay,current().status],['delivered',due+1,arrival,'awaiting_feedback']);
 assert.equal(mail(receipt.id).length,1);
 assert.deepEqual([mail(receipt.id)[0].toId,mail(receipt.id)[0].deliveryDay,mail(receipt.id)[0].npcMessageId],
   [player.id,arrival,receipt.id]);
 if(keepClerk){
   assert(!mailAdapter.inbox().fresh.some(x=>x.id===receipt.id&&!x.out));
   assert(c.TM.Player.possess(player.id).ok);
 }
 assert(mailAdapter.inbox().fresh.some(x=>x.id===receipt.id&&!x.out));
 assert.equal(mailAdapter.letter(receipt.id).content,pending().content);
 assert.equal(ledger.playerOfficeRequestProgress().paidReceipts,1);
 assert.equal(ledger.playerOfficeRequestProgress().canAcknowledge,1);
 assert(await c.SaveManager.saveToSlot(1));assert(await c.SaveManager.loadFromSlot(1));
 assert.equal(pending().deliveredDay,arrival);assert.equal(mail(receipt.id).length,1);
 assert.equal(ledger.playerOfficeRequestProgress().paidReceipts,1);
 assert((await K.stepDay(c.GM,{silent:true})).ok);assert.equal(mail(receipt.id).length,1);
 assert.equal(c.GM._publicTreasuryTransfers.length,1);
 console.log('PASS actual next native month delivers one paid receipt only to the original claimant, even with source quota exhausted; real save/reopen',mode);
 if(!mode.startsWith('office-pay-receipt-close-'))return;
 assert(c.TM.Player.possess(clerk.id).ok);ledger.advance(c.GM);
 c.TM.NPC.LocalAI.runDutyChoices(8);
 assert.equal(current().messages.length,3,'NPC claimant cannot acknowledge in lieu of the human');
 assert.equal(current().status,'awaiting_feedback');
 assert(c.TM.Player.possess(player.id).ok);
 assert.notEqual(ledger.playerRespond(current().id,'satisfied','旧回话不能代签收悉')?.outcome,'completed');
 assert(!mailAdapter.letter(receipt.id).can.reply,'Hongyan reads this original but cannot issue an alternate satisfaction or response');
 const ackUI=nativeOfficeIntakeUI(c);assert(ackUI.canClose());
 const sheet=ackUI.openClose();assert.match(JSON.stringify(sheet.opts.content),/不确认足额或满意/);
 if(mode==='office-pay-receipt-close-preview'){ackUI.preview(true);ackUI.preview(false);}
 if(mode==='office-pay-receipt-close-source')c.GM.documents[0].accessPolicy='ruler';
 if(mode==='office-pay-receipt-close-old-day')assert((await K.stepDay(c.GM,{silent:true})).ok);
 const confirm=()=>sheet.opts.actions.find(a=>a.label==='确认收悉').onclick({close:sheet.close});
 await confirm();await confirm();
 if(['office-pay-receipt-close-preview','office-pay-receipt-close-source','office-pay-receipt-close-old-day'].includes(mode)){
   assert.equal(current().messages.length,3);assert.equal(current().status,'awaiting_feedback');
   assert(!mail(receipt.id)[0]._playerReplied);
   return console.log('PASS actual NewUI refuses stale receipt acknowledgement without closing or writing a new letter',mode);
 }
 const feedback=()=>current().messages[3],seal=()=>Object.values(c.GM._npcActionState.receipts).find(x=>x?.playerOfficeAcknowledgement===1);
 assert(seal(),'actual existing NewUI must sign a private typed receipt');
 assert.equal(seal().officeAcknowledgementOriginal.received,receipt.id);
 assert.equal(seal().officeAcknowledgementOriginal.payment,paid.id);
 const number=feedback().id,bank=JSON.stringify(c.GM._publicTreasuryTransfers);
 assert.deepEqual([feedback().status,feedback().fromId,feedback().toId,feedback().sentTurn,feedback().deliveryTurn],
   ['in_transit',player.id,clerk.id,due+1,due+2]);
 assert.equal(current().status,'in_transit');assert.equal(current().knowledge[player.id].stage,'feedback_sent');
 assert.equal(mail(receipt.id)[0]._playerReplied,true);assert.equal(current().messages.length,4);
 assert(!ackUI.canClose(),'confirmed original cannot be offered twice');
 assert(await c.SaveManager.saveToSlot(1));assert(await c.SaveManager.loadFromSlot(1));
 assert.equal(feedback().id,number);assert.equal(seal().officeAcknowledgementOriginal.reply,number);
 assert(c.TM.Player.possess(clerk.id).ok);
 if(mode==='office-pay-receipt-close-unsigned')delete seal().playerOfficeAcknowledgement;
 if(mode==='office-pay-receipt-close-content')feedback().content='这不是已签的原收悉回函';
 if(mode==='office-pay-receipt-close-late-private')c.GM.documents[0].accessPolicy='ruler';
 const recovery=mode==='office-pay-receipt-close-retry';
 const fail=mode==='office-pay-receipt-close-interrupted'||recovery;
 let altered=false;
 const storedBeforeFailure=recovery?JSON.stringify((await c.TM_SaveDB.load('slot_1')).gameState):null;
 if(fail){
   const remember=c.NpcMemorySystem.remember;
   c.NpcMemorySystem.remember=function(...args){
     if(!altered&&args[5]?.sourceId===number&&feedback().status==='delivered'){
       altered=true;seal().officeAcknowledgementOriginal.due++;
     }
     return remember.apply(this,args);
   };
 }
 const closeDay=arrival+30,manual=mode==='office-pay-receipt-close-direct';
 const annal=mode==='office-pay-receipt-close-annal';
 c.TMZhi ||= {__parts:{adaptChar:row=>row}};
 const biography=vm.runInContext('(function(num,turnTag){'+src('ui/adapter/bio.js')+';return person;})',c)(String,String);
 const readFact=(who=clerk)=>biography(who.name).personalAnnals.filter(x=>x.title==='公库请示·原案收悉');
 if(annal)assert.equal(readFact().length,0,'dispatch is not actual receipt');
 let last;
 while(T.now(c.GM)<closeDay){
   last=await K.stepDay(c.GM,{silent:true,fromTimer:fail,skipMonthly:manual&&T.now(c.GM)===closeDay-1});
   assert(last.ok,JSON.stringify(last));
   if(T.now(c.GM)<closeDay){assert.equal(current().status,'in_transit');assert.equal(mail(number).length,0);}
 }
 if(manual)assert((await K.runMonthlySettlement(c.GM,{silent:true})).ok);
 assert.equal(JSON.stringify(c.GM._publicTreasuryTransfers),bank);
 assert.equal(current().messages.length,4);
 if(fail){
   assert(altered);assert.equal(last.monthlyRan,false);assert.equal(c.GM.turn,due+1);
   assert.equal(current().status,'in_transit');assert.equal(feedback().status,'in_transit');assert.equal(mail(number).length,0);
   assert.equal(seal().officeAcknowledgementOriginal.due,due+2);assert.equal(mail(receipt.id)[0]._playerReplied,true);
   if(recovery){
     const a=vm.runInContext('(function(){'+src('ui/adapter/clock.js')+';return {stepDay,setSpeed};})()',c);
     const dayCalls=T.advanceDay,walked=c.GM.clock.totalDaysWalked,monthlyBefore=monthlyCalls;
     let advances=0,events=0,monthEvents=0;
     T.advanceDay=function(...args){advances++;return dayCalls.apply(this,args);};
     const offMonth=K.on('clock:month',()=>monthEvents++);
     const offDay=K.on('clock:day',ev=>{events++;if(ev.monthlyRetried)K.pause('fixture captured retry');});
     // Use the same normal speed control the player has, not a direct retry hook.
     assert.equal(await c.SaveManager.saveToSlot(1),false,'do not serialize a half-settled day');
     assert.equal(JSON.stringify((await c.TM_SaveDB.load('slot_1')).gameState),storedBeforeFailure);
     assert.equal((await K.runMonthlySettlement(c.GM,{silent:true})).ok,false,'manual settlement cannot consume the real pending boundary');
     assert.equal((await a.stepDay({skipMonthly:true})).ok,false,'skip cannot consume or leapfrog this overdue native close');
     const desk=openNormalDesk(c);await assert.rejects(desk.normalAdvance(),/原日拍月结尚未完成/);
     a.setSpeed(3);
     await until(()=>events>0,'normal resumed clock did not issue a date result');
     K.pause('fixture');
     assert.equal(T.now(c.GM),closeDay,'ordinary resume must not move to day151 before settling day150');
     assert.equal(advances,0,'none of the already-completed daily steps ran again');
     assert.equal(c.GM.clock.totalDaysWalked,walked);
     assert.equal(monthlyCalls,monthlyBefore+1);assert.equal(monthEvents,1);
     assert.equal(c.GM.turn,due+2);assert.equal(current().status,'done');
     assert.equal(c.GM.guoku.history.monthly.filter(row=>row.turn===due+2).length,1);
     assert.equal(feedback().deliveredDay,closeDay);assert.equal(mail(number).length,1);
     assert.equal(JSON.stringify(c.GM._publicTreasuryTransfers),bank);
     offMonth();offDay();
     assert(await c.SaveManager.saveToSlot(1));assert(await c.SaveManager.loadFromSlot(1));
     assert.equal(c.GM.turn,due+2);assert.equal(T.now(c.GM),closeDay);assert.equal(mail(number).length,1);
     assert((await a.stepDay({silent:true})).ok);assert.equal(T.now(c.GM),closeDay+1);
     assert.equal(mail(number).length,1);assert.equal(JSON.stringify(c.GM._publicTreasuryTransfers),bank);
     while(T.now(c.GM)<closeDay+30)assert((await a.stepDay({silent:true,hasKey:false})).ok);
     assert.equal(c.GM.turn,due+3);assert.equal(c.GM.guoku.history.monthly.filter(row=>row.turn===due+3).length,1);
     assert.equal(mail(number).length,1);assert.equal(JSON.stringify(c.GM._publicTreasuryTransfers),bank);
     console.log('PASS normal speed retries original day150 once, then saves, resumes day151 and settles the following month normally');
     return;
   }
   return console.log('PASS late loss of original acknowledgement inside actual monthly filing rolls back closure and preserves the signed sent response',mode);
 }
 if(mode!=='office-pay-receipt-close-positive'&&!annal){
   assert(ledger.advance(c.GM).ok);assert.equal(current().status,'in_transit');
   assert.equal(mail(number).length,0);assert.equal(feedback().deliveredDay,undefined);
   return console.log('PASS no closure via generic or native arrival without the exact signed original and real monthly due date',mode);
 }
 assert(last.newMailArrived);assert.equal(T.now(c.GM),closeDay);assert.equal(c.GM.turn,due+2);
 assert.deepEqual([current().status,feedback().status,feedback().deliveredTurn,feedback().deliveredDay],['done','delivered',due+2,closeDay]);
 assert.deepEqual([mail(number).length,mail(number)[0].toId,mail(number)[0].deliveryDay,mail(number)[0]._replyExpected],
   [1,clerk.id,closeDay,false]);
 assert(mailAdapter.inbox().fresh.some(x=>x.id===number&&!x.out));
 assert(!mailAdapter.letter(number).can.reply);
 assert.equal(mailAdapter.letter(number).at,closeDay);
 if(annal){
   const view=readFact();
   assert.equal(view.length,1,'the person who actually received the final original has a personal annal');
   assert.equal(view[0].day,closeDay);assert.match(view[0].summary,/收悉不等于满意/);
   assert(!JSON.stringify(view).includes(number));assert(!JSON.stringify(view).includes(player.name));
   assert(!JSON.stringify(c.GM._personalAnnals||{}).includes(view[0].summary),'projection is not a second written story');
   assert(!JSON.stringify(c.GM.shijiHistory||[]).includes(view[0].title),'no public historian copy');
   const good=current().knowledge[clerk.id].lastMessageId;
   current().knowledge[clerk.id].lastMessageId=receipt.id;
   assert.equal(readFact().length,0);current().knowledge[clerk.id].lastMessageId=good;
   c.GM._npcPlans.push(structuredClone(current()));assert.equal(readFact().length,0);c.GM._npcPlans.pop();
   c.GM.documents[0].accessPolicy='ruler';assert.equal(readFact().length,0);delete c.GM.documents[0].accessPolicy;
   const canvas=h('main'),listeners=new Map();
   const node=(...args)=>Object.assign(h(...args),{addEventListener:no,remove:no,click:no});
   let memo;
   const wires={
     h:node,replaceChildren:(el,...kids)=>el.replaceChildren(...kids),bus:{emit:no},
     num:String,turnTag:String,pinned:()=>false,zhou:()=>node('span'),window:{addEventListener:no},
     document:{body:node('body'),querySelector:()=>null},URL:{createObjectURL(blob){memo=blob.text();return 'fixture-biography';},revokeObjectURL:no},
     setTimeout:no
   };
   const loadBio=vm.runInContext('(function('+Object.keys(wires).join(',')+'){'+src('ui/screens/bio.js')+';return createBio;})',c);
   const game={bio:{person:biography,note:()=>''},on(k,f){listeners.set(k,f);}};
   const screen=loadBio(...Object.values(wires))({root:canvas,game,profile:()=>({tier:'official'})});
   screen.show(clerk.name,'career');
   assert.match(text(canvas),/原案收悉/);
   pick(canvas,n=>n.tag?.startsWith('button')&&text(n)==='导出').props.onclick();
   assert.doesNotMatch(await memo,/原案收悉/,'actual biography TXT excludes private local annals');
   ackUI.preview(true);listeners.get('view:changed')();assert.equal(readFact().length,0);
   assert.doesNotMatch(text(canvas),/原案收悉/,'open biography refreshes when the actual View event changes');
   ackUI.preview(false);listeners.get('view:changed')();assert.equal(readFact().length,1);
   assert.match(text(canvas),/原案收悉/);
   assert(c.TM.Player.possess(player.id).ok);
   assert.equal(readFact().length,0);assert.equal(readFact(player).length,0,'outgoing awareness alone is not delivery');
   assert(c.TM.Player.possess(clerk.id).ok);
 }
 assert(await c.SaveManager.saveToSlot(1));assert(await c.SaveManager.loadFromSlot(1));
 if(annal){
   assert.equal(readFact().length,1,'native archive retains exact original receipt');
   const publicCopy=c._buildSaveState({format:'project',prepare:false,detach:true});
   assert(!JSON.stringify(publicCopy.gameState._npcActionState.receipts).includes('_nativeOfficeClosure'));
   const payload=(await c.TM_SaveDB.load('slot_1')).gameState;
   assert(JSON.stringify(payload.GM._npcActionState.receipts).includes('_nativeOfficeClosure'));
   let exported;
   c.TM.fileExport={async saveJsonParts(parts){exported=parts.join('');return {mode:'fixture-only'};}};
   await c.SaveManager.exportSave(1);
   const copied=JSON.parse(exported).gameState.GM;
   assert(!JSON.stringify(copied._npcActionState.receipts).includes('_nativeOfficeClosure'));
   assert.equal(JSON.stringify(copied._npcPlans),JSON.stringify(payload.GM._npcPlans));
   const oldCopy=JSON.stringify({name:'旧副本',turn:c.GM.turn,gameState:payload});
   for(const [idx,content] of [exported,oldCopy].entries()){
     c.FileReader=class {readAsText(){this.onload({target:{result:content}});}};
     assert(await c.SaveManager.importSave({},idx+2));
     assert(await c.SaveManager.loadFromSlot(idx+2));assert.equal(readFact().length,0);
   }
   assert((await c.TM_SaveDB.save('slot_4',payload,{name:'旧副本',turn:c.GM.turn,type:'imported'})));
   assert(await c.SaveManager.loadFromSlot(4));assert.equal(readFact().length,0,'archived old import cannot borrow native provenance');
   assert(await c.SaveManager.loadFromSlot(1));assert.equal(readFact().length,1,'copying did not change the authoritative original');
 }
 assert.equal(current().status,'done');assert.equal(feedback().deliveredDay,closeDay);
 assert((await K.stepDay(c.GM,{silent:true})).ok);assert.equal(mail(number).length,1);
 assert.equal(JSON.stringify(c.GM._publicTreasuryTransfers),bank);
 console.log('PASS only one human acknowledgement closes the original treasury plan on the real next monthly boundary and survives reopening',mode);




}
async function ordinaryCaseReview(c,mode){
 const {gaugesScreen}=require('./smoke-referee-due-review');
 const {makeBaseGM}=require('./smoke-corruption-harness');
 const g=c.GM,base=makeBaseGM(),T=c.TM.Timeline,K=c.TM.Clock;
 vm.runInContext('Math.random=()=>0.013',c);
 g.evtLog=[];
 for(const k of ['corruption','minxin','huangwei','huangquan','partyStrife','currency','hukou','policies','guoku','armies','mapData'])
   if(!g[k])g[k]=base[k];
 c.CorruptionEngine.ensureModel();g.corruption.trueIndex=93;g.corruption.supervision.level=25;
 for(const d of Object.values(g.corruption.subDepts))d.true=93;
 const original=c.CorruptionEngine.generateExposureCase();
 assert.equal(original.status,'pending');
 const notice=g.evtLog.find(e=>e.type==='告状'&&e.ref===original.id);
 original.evidence='案底不能进确认卷';
 const id='case-review:'+original.id;
 assert(notice&&T.openCaseReviewView(g,original.id));
 const ui=await gaugesScreen(c),choose=(page,k)=>page.opts.actions.find(a=>a.label===k).onclick();
 const schedule=()=>g.timeline.entries.find(x=>x.id===id),t=g._tmTime,corruption=JSON.stringify(g.corruption);
 assert.equal(K.humanScheduleDay(g),0);
 assert(!ui.ruling(),'ordinary scheduling cannot enable the original ruling');
 assert(ui.review(),'normal original owner can schedule through actual NewUI');
 assert(!schedule());assert.equal(t.currentDay,0);
 if(mode==='review-authority'){
   const modal=ui.open();ui.preview(true);assert(!ui.review());ui.preview(false);choose(modal,'5日后');assert(!schedule());
   const old=g.startContext;
   g.startContext={schemaVersion:'tm-start-context/1',playerCharacterId:g.playerCharacterId,playerFactionId:'not-the-original-realm'};
   assert(c.TM.Referee.Pending.playerSeat(g)?.ruler,'the player still is a leader, not owner of this original ledger');
   ui.emit('game:changed');assert(!ui.review());g.startContext=old;
   ui.emit('game:changed');const changed=ui.open();notice.factionId='elsewhere';
   choose(changed,'5日后');assert(!schedule());ui.emit('game:changed');assert(!ui.review());
   delete notice.factionId;
   const initial=c._tmLoadGen;c._tmLoadGen=(initial||0)+1;ui.emit('game:changed');
   assert(ui.review());return console.log('PASS ordinary reminder is withheld in preview and when the original realm no longer matches');
 }
 if(mode==='review-private'){
   for(const [row,k,v] of [[original,'_confidential',true],[notice,'accessPolicy','ruler']]){
     const modal=ui.open();row[k]=v;choose(modal,'5日后');assert(!schedule());
     ui.emit('game:changed');assert(!ui.review());delete row[k];ui.emit('game:changed');assert(ui.review());
   }
   const replaced=ui.open();g.corruption.activeCases[0]=structuredClone(original);
   choose(replaced,'5日后');assert(!schedule());g.corruption.activeCases[0]=original;ui.emit('game:changed');
   const gone=ui.open();g.corruption.activeCases.push(structuredClone(original));choose(gone,'5日后');assert(!schedule());
   return console.log('PASS ordinary review withholds now-private or ambiguous originals at the actual signed action');
 }
 if(mode==='review-stale'){
   const modal=ui.open();assert((await K.stepDay(g,{silent:true})).ok);choose(modal,'5日后');assert(!schedule());
   ui.emit('game:changed');choose(ui.open(),'5日后');assert.equal(schedule().day,6);
   return console.log('PASS old ordinary modal cannot schedule after native date moves; a fresh signed date works');
 }
 const modal=ui.open();assert(!JSON.stringify(modal.opts.content).includes(original.evidence));
 assert.deepEqual(Array.from(modal.opts.actions,a=>a.label),['5日后','15日后','30日后']);
 choose(modal,'5日后');assert.equal(schedule().day,5);
 assert.match(schedule().source.matterId,/^player-day-case-review:1:player:/);
 choose(modal,'5日后');assert.equal(g.timeline.entries.filter(e=>e.id===id).length,1);
 assert.equal(JSON.stringify(g.corruption),corruption,'scheduling is not disposing of or editing the original complaint');
 assert.equal(t.currentDay,0);assert.equal(g.turn,1);
 const gate=mode.startsWith('review-gate-'),read=mode.startsWith('review-read-');
 const movedBefore=gate&&!['review-gate-valid','review-gate-refetchable','review-gate-retention-overdue'].includes(mode);
 const scheduledCopy=mode==='review-gate-live-twin'?structuredClone(schedule()):null;
 if(mode==='review-private-before-due')notice.accessPolicy='ruler';
 if(movedBefore||['review-transfer-case','review-transfer-both'].includes(mode))original.ownerFactionId='fb';
 if(movedBefore||['review-transfer-notice','review-transfer-both'].includes(mode))notice.ownerFactionId='fb';
 if(mode==='review-legacy-ordinary')delete g.timeline.caseReviewOnce[id].ordinaryScope;
 const originalText=notice.text;
 let result;
 for(let i=1;i<=5;i++){
   result=await K.stepDay(g,{silent:true});assert(result.ok);assert.equal(t.currentDay,i);
   if(i<5)assert(!g.timeline.pendingReview.some(x=>x.id===id));
 }
 const arrived=g.timeline.history.find(x=>x.id===id),pending=g.timeline.pendingReview.find(x=>x.id===id);
 assert(arrived);assert.equal(arrived.day,5);assert.equal(arrived.resolvedDay,5);
 assert.equal(arrived.receipt,null);assert.equal(arrived.refereeReviewRead,undefined);
 assert.equal(original.status,'pending');
 if(movedBefore||['review-private-before-due','review-transfer-case','review-transfer-notice','review-transfer-both','review-legacy-ordinary'].includes(mode)){
   assert.equal(arrived.status,'invalidated','a transferred/restricted/unproved source must not execute');
   assert.equal(T.dueCaseReviewView(g,pending,arrived),null);
   assert(!T.listPendingReview(g).some(x=>x.id===id));assert(!T.promptText(g).includes(id));
   assert(!result.timeline.deadlines.some(x=>x.id===id));
   assert.equal(arrived.summary,'');assert.equal(original.status,'pending');assert.equal(notice.text,originalText);
   if(gate){
     if(mode==='review-gate-incomplete')g.timeline.history=g.timeline.history.filter(x=>x!==arrived);
     if(mode==='review-gate-duplicate')g.timeline.pendingReview.push(structuredClone(pending));
     if(mode==='review-gate-date-conflict')pending.resolvedDay--;
     if(scheduledCopy)g.timeline.entries.push(scheduledCopy);
     if(mode==='review-gate-no-tombstone')delete g.timeline.caseReviewOnce[id];
     if(mode==='review-gate-legacy'){
       const matterId='player-case-review:1:'+original.id;
       arrived.source={matterId};pending.source={matterId};
     }
     if(mode==='review-gate-mixed')assert(T.schedule(g,{id:'fixture-other-live-deadline',kind:'deadline',afterDays:0,
       title:'另一本有效复核',visibility:'public'}).ok);
     return {id,original,notice,arrived,pending};
   }
   return console.log('PASS true daily arrival does not expose or proceed on an invalid ordinary source',mode);
 }
 assert.equal(arrived.status,'executed');assert(T.dueCaseReviewView(g,pending,arrived));
 if(read||['review-gate-valid','review-gate-retention-overdue'].includes(mode))return {id,original,notice,arrived,pending};
 if(mode==='review-transfer-after-due'||mode==='review-gate-refetchable'){
   assert(T.listPendingReview(g).some(x=>x.id===id));
   original.ownerFactionId='fb';notice.sourceFactionId='fb';
   assert.equal(T.dueCaseReviewView(g,pending,arrived),null);
   assert(!T.listPendingReview(g).some(x=>x.id===id));assert(!T.promptText(g).includes(id));
   const request={id,matter:'p/1/review/'+encodeURIComponent('timeline:'+id),receipt:'r11',day:5,resolvedDay:5,
     signature:T.caseReviewView(g,original.id).signature};
   assert.equal(T.acknowledgeCaseReviews(g,[request]),null);
   assert.equal(T.consumePendingReview(g,{ids:[id]}),0);
   assert.equal(T.consumePendingReview(g,{upToDay:5}),0);
   assert.equal(arrived.refereeReviewRead,undefined);assert.equal(original.status,'pending');assert.equal(notice.text,originalText);
   assert(!g.evtLog.some(x=>x!==notice&&String(x.text).includes('【期限到期】')));
   if(gate)return {id,original,notice,arrived,pending};
   return console.log('PASS previously delivered ordinary notice is withheld after transfer and cannot be consumed or signed');
 }
 assert.equal(g.turn,1);assert.equal(g.clock.inferenceSeq,0);assert.equal(g.clock.monthlySeq,0);
 assert(await c.SaveManager.saveToSlot(1));
 const stored=(await c.TM_SaveDB.load('slot_1')).gameState.GM;
 assert.equal(stored.timeline.pendingReview.find(x=>x.id===id).resolvedDay,5);
 assert.equal(stored.corruption.activeCases.find(x=>x.id===original.id).status,'pending');
 c.renderGameState=no;c.enterGame=no;
 assert(await c.SaveManager.loadFromSlot(1));
 const reread=c.GM.timeline.history.find(x=>x.id===id);
 assert(T.dueCaseReviewView(c.GM,c.GM.timeline.pendingReview.find(x=>x.id===id),reread));
 assert.equal(reread.refereeReviewRead,undefined);
 console.log('PASS normal NewUI schedules one original complaint; native day 5 and ordinary save retain pending lawful review');
}
function seedSchools(c,g,project,publicName,privateName,mode){
 const f=g.facs.find(x=>x.id==='fa');
 if(!g.adminHierarchy)g.adminHierarchy={};
 g.adminHierarchy.fa={id:'province-fa',name:'甲方行省',factionId:f.id,divisions:[
   {id:'school-region',name:'甲州',factionId:f.id}
 ]};
 const make=(id,name,type,visibility)=>({id,name,type,factionId:f.id,status:'active',region:'甲州',visibility,progress:18});
 const submitted=c.applyAITurnChanges({_strictValidation:true,project_updates:[
   make(project,publicName,mode==='school-unsupported'?'民用杂项':mode.startsWith('school-caravan-')?'商队':'学堂','public'),
   make('private-project',privateName,'学堂',['school-two','school-caravan-mixed'].includes(mode)?'public':'private')
 ]});
 assert(submitted.ok,JSON.stringify(submitted));
 const row=g.activeProjects.find(x=>x.id===project);assert(row&&row.progress===18);
 if(['school-private','school-caravan-private'].includes(mode))row._confidential=true;
 const eligible=c.TM.Referee.ProjectProgress.trialOffers(g);
 assert.equal(eligible.length,['school-private','school-caravan-private','school-unsupported'].includes(mode)?0:
   ['school-two','school-caravan-mixed'].includes(mode)?2:1,JSON.stringify([g.adminHierarchy,g.activeProjects]));
}
async function publishGranaryDefer(c,mode){
 const g=c.GM,B=c.TM.BuildingOrders;
 g.adminHierarchy={fa:{id:'fa-province',name:'甲方行省',factionId:'fa',divisions:[
   {id:'granary-pref',name:'甲州',factionId:'fa',buildings:[]}
 ]}};
 const tail=mode==='granary-no-directive'?'本案待其核议。':'本案暂缓兴工。';
 const proposal=B.propose(g,c.P,'甲州',{name:'义仓',category:'economic',description:'备荒存粮'},null,'甲州义仓。\n'+tail);
 assert(proposal.ok,proposal.reason);
 const saved=c.document.getElementById.bind(c.document),form={value:proposal.content},fields=new Map();
 let authored=proposal.content;
 if(mode==='granary-polished'){
   const panel=h('div');
   Object.defineProperty(panel,'innerHTML',{set(html){
     const body=html.match(/<textarea id="edict-polished-text"[^>]*>([\s\S]*?)<\/textarea>/);
     form.value=body?.[1]||'';
   }});
   fields.set('edict-polished',panel);
   c.escHtml=String;
 }
 if(mode==='granary-polished'||mode.startsWith('granary-reissue-')){
   for(const k of ['edict-pol','edict-mil','edict-dip','edict-eco','edict-oth','xinglu-pub','edict-polish-style'])
     fields.set(k,{value:'',dataset:{},style:{}});
 }
 c.document.getElementById=k=>k==='edict-polished-text'?form:fields.get(k)||saved(k);
 c._edictEl=k=>c.document.getElementById(k);
 const E=vm.runInContext('(function(){'+src('ui/adapter/edict.js')+';return {applyPolished,polish,setDraft,clearDraft,inject};})()',c);
 if(mode==='granary-polished'){
   E.setDraft({economic:proposal.content});
   authored=(await E.polish()).text;
   assert.equal(authored,'【经济】'+proposal.content);
 }
 E.applyPolished(authored,'replace');
 E.clearDraft();
 if(mode==='granary-polished')E.inject(); // Player cleared the completed editor, not the filed paper.
 const e=g.edicts.at(-1),ink=g.qijuHistory.find(x=>x._edictRef===e?.id);
 assert.equal(e.status,'promulgated');assert.equal(e.text,authored);
 assert.equal(e.buildingBindingText,e.text);assert.deepEqual(Array.from(e.buildingOrderRefs),[proposal.id]);
 assert(ink.content.endsWith('\n'+e.text));form.value='';
 if(mode==='granary-private')ink._confidential=true;
 if(mode==='granary-binding-changed')e.buildingBindingText='已经换掉的旧稿';
 if(mode==='granary-other-region')g.adminHierarchy.fa.divisions[0].ownerFactionId='fb';
 return {number:proposal.id,edict:e.id,E,form};
}
function seedDayRelief(c,countyBooks=false){
 const g=c.GM,f=c.TM.Referee.Pending.playerSeat(g).f;
 const make=(id,name)=>({id,name,factionId:f.id,disaster:{active:true}});
 const leaves=[make('grant-a','甲州'),make('grant-b','乙州')];
 const top=countyBooks?[{id:'grant-province',name:'原直隶省',factionId:f.id,children:leaves}]:leaves;
 g.adminHierarchy={player:{id:'home',name:'本方行省',factionId:f.id,divisions:top}};
 for(const d of top)c.FiscalEngine._ensureRegionFiscal(d,null);
 g.activeDisasters=leaves.map(d=>({regionId:d.id,region:d.name,active:true,startedTurn:1,duration:6,category:"drought"}));
 c.FiscalEngine.addToGuoku({money:1000},'原库盘存',g);
}
function publishDayRelief(c,mode,seed=true){
 if(seed)seedDayRelief(c);
 const g=c.GM;
 const named=mode.endsWith('-geography')?'三河县':'甲州';
 if(named!=='甲州')g.adminHierarchy.player.divisions[0].name=named;
 const original=mode==='grant-day-negated'?'不得发太仓银60两赈济甲州。':
   mode.endsWith('-unitless')?'从太仓下拨钱款60赈济甲州。':
   mode.endsWith('-alternate')?'发太仓钱60贯或60文赈济甲州。':
   mode.endsWith('-silver-omitted')?'发太仓银60赈济甲州。':
   mode.endsWith('-copper-valid')||mode.endsWith('-geography')?'发太仓钱60贯赈济'+named+'。':
   '发太仓银60两赈济甲州。';
 const saved=c.document.getElementById.bind(c.document),form={value:original};
 c.document.getElementById=k=>k==='edict-polished-text'?form:saved(k);
 c._edictEl=k=>c.document.getElementById(k);
 const E=vm.runInContext('(function(){'+src('ui/adapter/edict.js')+';return {applyPolished,clearDraft};})()',c);
 assert.deepEqual(JSON.parse(JSON.stringify(c.EdictParser.reliefRegion(g,original,{}))),{id:'grant-a',name:named});
 E.applyPolished(original,'replace');E.clearDraft();
 const e=g.edicts.at(-1),ink=g.qijuHistory.find(x=>x._edictRef===e.id);
 assert.equal(e.status,'promulgated');assert.equal(e.text,original);assert(ink.content.endsWith('\n'+original));
 if(mode==='grant-day-private')ink._private=true;
 if(mode==='grant-day-foreign')g.adminHierarchy.player.divisions[0].ownerFactionId='outside';
 if(mode==='grant-day-standing')g.guoku.ledgers.money.stock=10;
 if(mode==='grant-day-short'){
   const remaining=g.guoku.ledgers.money.stock;
   const r=c.FiscalEngine.trySpendFromGuoku({amounts:{money:remaining-10},sinkTag:'原先应付',requireFullAmount:true});
   assert(r.ok);assert.deepEqual([g.guoku.ledgers.money.stock,g.guoku.money,g.guoku.balance],[10,10,10]);
 }
 form.value='';
 return {e,ink,original};
}
function publishDayQuota(c,mode,from=350,to=370){
 const g=c.GM,seat=c.TM.Referee.Pending.playerSeat(g);
 if(from===350)c.P.keju={enabled:true,quotaPerExam:350,_quotaBaseline:350};
 else assert.equal(c.P.keju.quotaPerExam,from,'second paper uses the actual first receipt, not a reset test quota');
 if(mode==='quota-day-study-zero')c.TM.Referee.LessonLimit.set(0);
 Object.assign(g.playerInfo,{characterId:seat.a.id,factionId:seat.f.id,factionName:seat.f.name,
   playerRole:'君主',leaderIsPlayer:true,characterName:seat.a.name,factionLeader:seat.a.name});
 c.P.playerInfo=structuredClone(g.playerInfo);
 const paper='诏准下科取士名额由'+from+'人调至'+to+'人。';
 const saved=c.document.getElementById.bind(c.document),form={value:paper};
 c.document.getElementById=k=>k==='edict-polished-text'?form:saved(k);
 c._edictEl=k=>c.document.getElementById(k);
 const E=vm.runInContext('(function(){'+src('ui/adapter/edict.js')+';return {applyPolished,clearDraft};})()',c);
 E.applyPolished(paper,'replace');E.clearDraft();
 const e=g.edicts.at(-1),ink=g.qijuHistory.find(x=>x._edictRef===e.id);
 assert.deepEqual(JSON.parse(JSON.stringify(e._examPlacesOrigin)),{actor:seat.a.id,side:seat.f.id,ref:e.id,from,to});
 if(mode==='quota-day-private')ink.accessPolicy='ruler';
 if(mode==='quota-day-courier')g.letters.push({id:'another-origin',_edictId:e.id});
 if(mode==='quota-day-mixed')seedSchools(c,g,'other-school','另有原学堂','不公开的另册义学',mode);
 form.value='';
 return {e,ink,paper};
}
async function publishLandRelief(c,mode){
 const g=c.GM,F=c.FiscalEngine;
 const a={id:'tax-a',name:'甲州',factionId:'fa',economyBase:{farmland:1000,commerceVolume:1000}};
 const b={id:'tax-b',name:'乙州',factionId:'fa',economyBase:{farmland:1000,commerceVolume:1000}};
 g.adminHierarchy={fa:{id:'tax-province',name:'甲方行省',factionId:'fa',divisions:[a,b]}};
 const land={id:'land',name:'田赋',base:'arableLand',rate:.1,annual:false,storeAs:'money'};
 const shop={id:'commerce',name:'商税',base:'commerceVolume',rate:.1,annual:false,storeAs:'money'};
 g.fiscalConfig={...(g.fiscalConfig||{}),taxList:[land,shop]};
 if(mode==='tax-ambiguous')g.fiscalConfig.taxList.push({...land,id:'grain-land',name:'粮田赋',storeAs:'grain'});
 const saved=c.document.getElementById.bind(c.document),form={value:mode==='tax-extra'?'甲州免田赋一个月。另拨十两。':
   mode==='tax-positive'?'【经济】甲州免田赋一个月。':'甲州免田赋一个月。'};
 c.document.getElementById=k=>k==='edict-polished-text'?form:saved(k);
 c._edictEl=k=>c.document.getElementById(k);
 const E=vm.runInContext('(function(){'+src('ui/adapter/edict.js')+';return {applyPolished,clearDraft};})()',c);
 E.applyPolished(form.value,'replace');E.clearDraft();form.value='';
 const e=g.edicts.at(-1),ink=g.qijuHistory.find(x=>x._edictRef===e?.id);
 assert.equal(e.status,'promulgated');assert(ink.content.endsWith(e.text));
 if(mode==='tax-private')ink.accessPolicy='ruler';
 if(mode==='tax-foreign')a.ownerFactionId='fb';
 assert.equal(g.fiscalConfig.taxPolicies?.length||0,0,'ordinary publication does not apply the tax itself');
 const assess=(baseline=false)=>[a,b,a].map((x,i)=>{
   const world=baseline?{...c.GM,fiscalConfig:{...c.GM.fiscalConfig,taxPolicies:[]}}:c.GM;
   const savedLeaf=c.GM.adminHierarchy.fa.divisions.find(d=>d.id===x.id);
   return F.assessTax(savedLeaf,i===2?shop:land,{game:world,accountingV2:true,fiscalConfig:world.fiscalConfig,turnDays:1});
 });
 return {e,assess,E,form};
}
async function publishSpringMarket(c,mode){
 const g=c.GM,R=c.TM.RegionStatus,F=c.FiscalEngine;
 g.adminHierarchy={fa:{id:'market-province',name:'甲方行省',factionId:'fa',divisions:[
   {id:'market-a',name:'甲州',factionId:'fa',minxin:45,economyBase:{farmland:1000,commerceVolume:1000}},
   {id:'market-b',name:'乙州',factionId:'fa',minxin:46,economyBase:{farmland:1000,commerceVolume:1000}}
 ]}};
 const leaves=()=>c.GM.adminHierarchy.fa.divisions,other={id:'unrelated-fair',kind:'event',name:'田间小会',desc:'原有其他境况',
   source:'fixture',econPct:0,durationDays:9};
 assert(R.add(leaves()[0],other,g));assert(R.add(leaves()[1],{...other,id:'neighbor-old'},g));
 if(mode==='market-same')assert(R.add(leaves()[0],{...other,id:'old-market',name:'春市',econPct:.2},g));
 const saved=c.document.getElementById.bind(c.document),form={value:mode==='market-mixed'?'甲州开春市三日，岁入加一成。另拨十两。':
   '【经济】甲州开春市三日，岁入加一成。'};
 c.document.getElementById=k=>k==='edict-polished-text'?form:saved(k);
 c._edictEl=k=>c.document.getElementById(k);
 const E=vm.runInContext('(function(){'+src('ui/adapter/edict.js')+';return {applyPolished,clearDraft};})()',c);
 E.applyPolished(form.value,'replace');E.clearDraft();form.value='';
 const e=g.edicts.at(-1),ink=g.qijuHistory.find(x=>x._edictRef===e?.id);
 assert.equal(e.status,'promulgated');assert(ink.content.endsWith(e.text));
 if(mode==='market-private')ink._private=true;
 if(mode==='market-foreign')leaves()[0].controllerFactionId='fb';
 const calc=leaf=>F.assessTax(leaf,{id:'shop',name:'商税',base:'commerceVolume',rate:.1,storeAs:'money'},
   {game:c.GM,accountingV2:true,turnDays:1});
 const measure=(baseline=false)=>leaves().map(d=>calc(baseline?{...d,statusEffects:d.statusEffects.filter(x=>x.id!=='native-market:'+e.id)}:d));
 return {e,ink,leaves,measure,E,form};
}
async function configuredCivilRecall(c,mode,source,{read,desk,open,label,setJudge,setWireObserver}){
 const g=c.GM,db=c.TM_SaveDB,K=c.TM.Clock,market=mode.startsWith('market-'),test=mode.split('-configured-')[1];
 const hide=()=>g.qijuHistory.find(q=>q._edictRef===source.e.id).accessPolicy='ruler';
 const last=test==='expired'?4:2;
 for(let d=2;d<=last;d++)assert((await K.stepDay(g,{silent:true,hasKey:false})).ok);
 if(test==='private')hide();
 const held=JSON.stringify(market?g._nativeMarketReceipts:g.fiscalConfig.taxPolicies),marker='前窗已核民生·仅作前情';
 const fact=market?'登记三日春市，岁入乘数加一成':'登记田赋全免，原定第 31 日恢复原规';
 const neutral=configuredDayJudge(c,1,last,'',1);
 const sent=[];let queries=0,started,allow;
 const waiting=new Promise(r=>{started=r;}),resume=new Promise(r=>{allow=r;});
 const verify=db.verifyConfiguredLegacyCivilArchive;
 db.verifyConfiguredLegacyCivilArchive=async function(...args){
   const ok=await verify.apply(this,args);queries++;
   if(test==='wait'&&queries===1){started();await resume;}
   return ok;
 };
 const retry=test==='retry';
 setWireObserver((b,wire)=>{
   const tool=b.tools?.length,first=!b.messages.some(m=>m.role==='assistant'||m.role==='tool'||m.content?.includes('【本窗续核】'));
   const included=wire.includes(marker),seen=wire.includes(fact);
   if(tool&&first)sent.push(included&&seen);
   else assert(!included&&!seen,'neither replays nor the separate historian receive the prior fact');
   if(retry&&tool&&first&&sent.length===1){hide();return new Response('fixed temporary fault',{status:503});}
 });
 setJudge((packet,opts)=>{
   const r=neutral(packet,opts);
   // Harmless display phrasing from the first reply must not form a
   // lasting copy of an optional ancestor, or carry across later calls.
   if(packet.messages[0].text.includes(marker))r.text=marker+' '+fact;
   return r;
 });
 const page=open();assert(desk.select(page,label),text(page.opts.content));
 const running=desk.click(page,label);
 if(test==='wait'){
   await Promise.race([waiting,running.then(()=>assert.fail('no real original archive observation before send'))]);
   assert.equal(sent.length,0);hide();allow();
 }
 await running;
 assert.deepEqual(sent,retry?[true,false]:[test==='active']);
 const [mirror,primary]=await read();
 assert.deepEqual(mirror.gameState,primary.gameState);
 assert.deepEqual([g.turn,g.clock.lastInferenceDay,g.clock.inferenceSeq],[1,last,2]);
 assert.equal(JSON.stringify(market?g._nativeMarketReceipts:g.fiscalConfig.taxPolicies),held);
 const note=primary.gameState.GM._aiMemory.find(n=>n._refereeDayCloseout?.sequence===2);
 assert.equal(note._refereeDayCloseout.kind,'facets');assert(!JSON.stringify(note).includes(fact));
 assert(await c.SaveManager.loadFromSlot(0));
 assert.equal(c.GM.clock.lastInferenceDay,last);
 return console.log('PASS optional preceding civil fact at actual configured day wire; no second effect, story or raw replay',mode);
}
async function ordinaryCivilRecall(c,mode,source,{read,disk,offlineAsset,checkOutward,stateBoard=false}){
 const g=c.GM,market=mode.startsWith('market-'),rest=mode.split('-legacy-')[1];
 const hide=()=>g.qijuHistory.find(q=>q._edictRef===source.e.id).accessPolicy='ruler';
 const K=c.TM.Clock;
 if(rest==='mirror'){
   const mirror=(await read())[0],changed=structuredClone(mirror.gameState);
   changed.GM.fiscalConfig.taxPolicies[0].endDay++;
   assert(await disk.api.save('autosave',changed,{turn:mirror.turn,type:'auto',campaignId:mirror.campaignId,timelineId:mirror.timelineId}));
 }
 if(rest==='private')hide();
 const last=rest==='expired'?4:2;
 for(let d=2;d<=last;d++)assert((await K.stepDay(g,{silent:true,hasKey:false})).ok,'actual ordinary day '+d);
 if(rest==='superseded'){
   const restore='甲州恢复田赋。';
   source.E.applyPolished(restore,'replace');source.E.clearDraft();source.form.value='';
   assert.equal(g.edicts.at(-1).text,restore);
 }
 const compressed=rest.startsWith('compressed-'),retry=rest==='retry-private';
 c.P.ai={key:'fixture-only',url:'http://localhost/never-called',model:'gpt-4o-mini',stream_sc1:false};
 Object.assign(c.P.conf,{agentModeEnabled:false,analysisDepth:'lite'});
 c._runPreSubmitPartyClassCalibration=async()=>{}; // Isolate the actual ordinary SC1, not an unrelated legacy supplement.
 const memory='普通旧状态盘回读观测';
 g._stateBoard={...g._stateBoard,turn:g.turn-1,mood:memory,open_loops:[],unfulfilled_promises:[]};
 const old=openNormalDesk(c),physical=(await read()).slice(0,2),sent=[];
 c.__newui={game:{perspective:old.perspective}};
 assert(c.SaveManager.configuredPhysicalParent(g)?.token);
 const marker=stateBoard?'朝堂状态板·仍有效原政策':'原档已核民生·只读',fact=market?'登记三日春市，岁入乘数加一成':'登记田赋全免，原定第 31 日恢复原规';
 let release,entered,compressCalls=0,restoredAtWire;
 const waiting=new Promise(r=>{entered=r;}),allowCompression=new Promise(r=>{release=r;});
 if(compressed){
   g.guoku.sourcesDetail={tianfu:[{name:'民生财政压缩例'.repeat(245),amount:10000}]};
   g.guoku.expensesDetail={fenglu:[{name:'民生支用压缩例'.repeat(245),amount:10000}]};
   const budget=c.checkPromptTokenBudget;
   c.checkPromptTokenBudget=(prompt,...args)=>{
     const measured=budget(prompt,...args);
     return prompt.includes('帑廪·收源细目：')&&prompt.includes('帑廪·支用细目：')?{...measured,status:'critical'}:measured;
   };
 }
 c.fetch=async(url,req)=>{
   const asset=offlineAsset(url,req);if(asset)return asset;
   if(!String(url).startsWith('http://localhost/never-called')){
     checkOutward(url);throw Object.assign(Error('no external request in the native civil fixture'),{name:'AbortError',code:'AI_ABORTED'});
   }
   const packet=JSON.parse(req.body),wire=JSON.stringify(packet.messages);
   if(String(packet.messages[0].content).includes('财政民心摘要史官')){
     assert(compressed);compressCalls++;assert(!wire.includes(marker));
     entered();await allowCompression;
     return new Response(JSON.stringify({choices:[{message:{content:'固定民生财政压缩观测。'.repeat(14)},finish_reason:'stop'}]}),{status:200,headers:{'content-type':'application/json'}});
   }
   if(wire.includes(memory)){
     sent.push(wire);
     if(rest==='superseded'){
       const restored=g.fiscalConfig.taxPolicies.at(-1);
       restoredAtWire=[restored.operation,source.assess()[0]];
     }
     if(retry&&sent.length===1){hide();return new Response('local temporary reply',{status:503});}
   }
   throw Object.assign(Error('stop after the real first ordinary SC1 packet'),{name:'AbortError',code:'AI_ABORTED'});
 };
 const running=old.normalAdvance({court:false});
 if(compressed){
   await Promise.race([waiting,running.then(()=>assert.fail('did not reach actual fiscal compression'))]);
   assert.equal(sent.length,0);if(rest==='compressed-private')hide();release();
 }
 await running;
 assert.equal(compressCalls,compressed?1:0);assert.equal(sent.length,retry?2:1);
 if(rest==='superseded'){
   assert.equal(restoredAtWire?.[0],'restore');assert(restoredAtWire[1]>0);
 }
 const authorized=['positive','compressed-positive','retry-private'].includes(rest);
 for(const [i,wire] of sent.entries()){
   assert.equal(wire.split(marker).length-1,authorized&&i===0?1:0);
   if(authorized&&i===0){assert(wire.includes(fact));assert(wire.includes('不是本次新指令'));}
   if(stateBoard)assert(!wire.includes('原档已核民生·只读')&&!wire.includes('_refereeNative'));
   assert(wire.includes(memory));assert(!wire.includes(source.e.id)&&!wire.includes('_nativeLandRelief.annal')&&!wire.includes('_refereeDayCloseout'));
   if(compressed)assert(wire.includes('固定民生财政压缩观测'));
 }
 assert.deepEqual((await read()).slice(0,2),physical,'stopping at the actual provider packet cannot renew a policy or either save');
 assert(!old.notices.some(([event])=>event==='game:advanced'));
 console.log('PASS real ordinary SC1 includes only a still-authorized audited civil fact',mode);
}
async function ordinaryDualCivilRecall(c,mode,tax,{read,disk,offlineAsset,checkOutward,desk,open,label,setJudge,setWireObserver}){
 const K=c.TM.Clock,scenario=c.GM.sid,test=mode.split('-legacy-two-')[1],
   configured=test.startsWith('configured-'),kind=test.replace(/^configured-/,'');
 assert((await K.stepDay(c.GM,{silent:true,hasKey:false})).ok);
 tax.form.value='甲州开春市三日，岁入加一成。';
 tax.E.applyPolished(tax.form.value,'replace');tax.E.clearDraft();tax.form.value='';
 const market=c.GM.edicts.at(-1).id;assert.notEqual(market,tax.e.id);
 const matter='p/1/region/day-market',moves=[['inspectDaySpringMarket',{matter}],['openDaySpringMarket',{matter}],
   ...c.TM.Referee.Intake.dayFacets.map((_,i)=>['closeMatter',{matter:'p/1/facet/day-'+i,account:'本面只核日窗，不追加政务事实'}])];
 let n=0,receipt;
 const verdict=(text='',toolCalls=[])=>({ok:true,text,assistant:{role:'assistant',text,toolCalls}});
 setJudge((packet,opts)=>{
   if(opts.id==='referee-clock-market-audit'){
     const checked=JSON.parse(packet.messages[0].text);receipt=checked.receipt;
     assert.equal(checked.ledger.startDay,2);assert.equal(checked.ledger.endDay,5);
     return verdict(JSON.stringify({accept:true,receipt}));
   }
   if(opts.id==='referee-chronicle'){
     const story=JSON.parse(packet.messages[0].text);
     assert.deepEqual(story.previousFiled,{day:1,ending:'第 1 日，甲州依原旨登记田赋全免，原定第 31 日恢复原规。'});
     assert.equal(story.rows.length,1);assert.equal(story.rows[0].id,receipt);
     assert(!packet.messages[0].text.includes(tax.e.id),'only the historical ending, not its internal case key');
     return verdict(JSON.stringify({order:[receipt],style:'annal'}));
   }
   const move=moves[n++];
   return move?verdict('',[{id:'dual-native-market-'+n,name:move[0],input:move[1]}]):verdict();
 });
 const page=open();assert(desk.select(page,label));await desk.click(page,label);
 const posted=await read();assert.deepEqual(posted[0].gameState,posted[1].gameState);
 const sealed=posted[1].gameState.GM;
 assert.deepEqual([sealed.sid,sealed.turn,sealed._tmTime.currentDay,sealed.clock.inferenceSeq],[scenario,1,2,2]);
 assert.equal(sealed._stateBoard._refereeNative.length,2);
 assert.equal(sealed.fiscalConfig.taxPolicies.length,1);assert.equal(sealed._nativeMarketReceipts.length,1);
 assert(await c.SaveManager.loadFromSlot(0));
 const g=c.GM;assert((await K.stepDay(g,{silent:true,hasKey:false})).ok);
 const hide=id=>{g.qijuHistory.find(q=>q._edictRef===id).accessPolicy='ruler';};
 if(kind==='before-tax')hide(tax.e.id);
 if(kind==='mirror'){
   const mirror=(await read())[0],changed=structuredClone(mirror.gameState);
   changed.GM.fiscalConfig.taxPolicies[0].endDay++;
   assert(await disk.api.save('autosave',changed,{turn:mirror.turn,type:'auto',campaignId:mirror.campaignId,timelineId:mirror.timelineId}));
 }
 const physical=(await read()).slice(0,2),old=openNormalDesk(c);
 c.__newui={game:{perspective:old.perspective}};
 let timed=false;
 const db=c.TM_SaveDB,verify=db.verifyConfiguredLegacyCivilArchive;
 db.verifyConfiguredLegacyCivilArchive=async function(token,origin,live){
   const ok=await verify.call(this,token,origin,live);
   if(!origin.stateBoard&&(Array.isArray(ok)?ok.length:ok)&&!timed&&kind.startsWith('late-')){
     timed=true;
     if(kind!=='late-market')hide(tax.e.id);
     if(kind!=='late-tax')hide(market);
   }
   return ok;
 };
 const probe='普通状态盘传输标记',taxText='依原旨登记田赋全免',marketText='依原旨登记三日春市',
   seen=[],count=wire=>[wire.split(taxText).length-1,wire.split(marketText).length-1];
 if(configured){
   setWireObserver((body,wire)=>{
     const first=body.tools?.length&&!body.messages.some(m=>m.role==='assistant'||m.role==='tool'||m.content?.includes('【本窗续核】'));
     if(first)seen.push(count(wire));
     else assert.deepEqual(count(wire),[0,0],'prior proof never gets copied to continuation or historian');
   });
   setJudge(configuredDayJudge(c,2,3,'',1));
   const note=open();assert(desk.select(note,label));await desk.click(note,label);
   assert(timed);assert.deepEqual(seen,kind==='late-market'?[[1,0]]:[[0,1]]);
   const after=await read();assert.deepEqual(after[0].gameState,after[1].gameState);
   const saved=after[1].gameState.GM;
   assert.deepEqual([saved.turn,saved._tmTime.currentDay,saved.clock.inferenceSeq],[1,3,3]);
   assert.equal(saved.fiscalConfig.taxPolicies.length,1);assert.equal(saved._nativeMarketReceipts.length,1);
   const currentMemo=saved._aiMemory.find(n=>n?._refereeDayCloseout?.sequence===3);
   assert.deepEqual(count(JSON.stringify(currentMemo)),[0,0]);
   return console.log('PASS configured native first wire reads the remaining independently sourced original once, then completes',mode);
 }
 c.P.ai={key:'fixture-only',url:'http://localhost/never-called',model:'gpt-4o-mini',stream_sc1:false};
 Object.assign(c.P.conf,{agentModeEnabled:false,analysisDepth:'lite'});
 c._runPreSubmitPartyClassCalibration=async()=>{};
 g._stateBoard={...g._stateBoard,turn:g.turn-1,mood:probe};
 if(kind==='budget-fallback'){
   const api=c.TM.Endturn.AI.subcalls,measure=api.measureSc1Request;
   api.measureSc1Request=(body,...args)=>{
     const size=measure(body,...args);
     return JSON.stringify(body.messages).includes('朝堂状态板·仍有效原政策')?{...size,ok:false}:size;
   };
 }
 c.fetch=async(url,req)=>{
   const asset=offlineAsset(url,req);if(asset)return asset;
   if(!String(url).startsWith('http://localhost/never-called')){
     checkOutward(url);throw Object.assign(Error('unexpected outward packet'),{name:'AbortError',code:'AI_ABORTED'});
   }
   const wire=JSON.stringify(JSON.parse(req.body).messages);
   if(wire.includes(probe)){
     seen.push(count(wire));
     assert(!wire.includes(tax.e.id)&&!wire.includes(market)&&!wire.includes('_refereeNative'));
     if(kind==='budget-fallback')assert(wire.includes('原档已核民生·只读')&&!wire.includes('朝堂状态板·仍有效原政策'));
     if(kind==='retry-tax'&&seen.length===1){hide(tax.e.id);return new Response('fixed local retry',{status:503});}
   }
   throw Object.assign(Error('stop after actual normal SC1 handoff'),{name:'AbortError',code:'AI_ABORTED'});
 };
 await old.normalAdvance({court:false});
 assert.equal(timed,kind.startsWith('late-'),'invoke the actual verified-read timing hook');
 const want={positive:[[1,1]],'budget-fallback':[[1,1]],'late-tax':[[0,1]],'late-market':[[1,0]],'late-both':[[0,0]],
   'before-tax':[[0,1]],'retry-tax':[[1,1],[0,1]],mirror:[[0,0]]};
 assert.deepEqual(seen,want[kind],'actual SC1 treats two independently sourced original policies independently');
 assert.deepEqual((await read()).slice(0,2),physical,'the two last committed originals remain unchanged');
 assert.equal(g.fiscalConfig.taxPolicies.length,1);assert.equal(g._nativeMarketReceipts.length,1);
 assert(!old.notices.some(([event])=>event==='game:advanced'));
 console.log('PASS actual ordinary SC1 preserves the still-authorized one of two true independently checked policies',mode);
}
async function ordinaryBoardCleanup(c,mode,tax,{read,unexpected,open,label,setJudge}){
 const g=c.GM,R=c.TM.Referee,K=c.TM.Clock;
 const legacy=mode.endsWith('-classic'),agent=mode.endsWith('-agent');
 const previousAi=c.P.ai,previousConf=c.P.conf;
 const keep=structuredClone(g._stateBoard._refereeNative);
 assert.equal(keep.length,1);assert.equal(keep[0].edict,tax.e.id);
 assert((await K.stepDay(g,{silent:true,hasKey:false})).ok);
 const board={mood:'普通续记的朝堂氛围',recent_summary:'普通收工更新的既有地方观察',
   open_loops:['普通尚未办事项'],unfulfilled_promises:['普通朝议待看'],
   _refereeNative:[{edict:'模型返回的无效指针',sequence:266}]};
 const seen=[];
 const output=(kind,body)=>{
   seen.push(kind);
   assert(!JSON.stringify(body).includes('_refereeNative'),'ordinary writer does not ingest the reserved original pointer');
   if(kind==='tactical')return {state_board:board,immediate_foreshadow:[],turn_memory:[]};
   if(kind==='strategic')return {consolidated:'普通策略续记',key_threads:[],npc_trajectories:[]};
   if(kind==='classic')return {state_board:board,foreshadow:[],memory:'普通旧式记忆',event_weights:[]};
   return {state_board:board};
 };
 c.P.ai={key:'fixture-only',url:'http://localhost/never-called',model:'gpt-4o-mini',sc25cEnabled:!legacy};
 c.P.conf={...c.P.conf,agentModeEnabled:agent,analysisDepth:'lite',gameMode:'fiction'};
 g._charArcs={...g._charArcs,_lastTurn:g.turn}; // unrelated cached arc is already fresh in this memory-writer fixture
 c._runPreSubmitPartyClassCalibration=async()=>{};
 const desk=openNormalDesk(c);
 c.__newui={game:{perspective:desk.perspective}};
 if(agent){
   const call=c.callAIMessages;
   c.callAIMessages=async body=>JSON.stringify(output('agent',body));
   const result=await c.TM.Endturn.AgentDepthTools.handle('recall_consolidate',{}, {GM:g});
   c.callAIMessages=call;
   assert(result.ok,JSON.stringify(result));
   await sealDiplomaticPair(c,read,value=>assert.equal(value._stateBoard.mood,board.mood));
 }else{
   let main=0;
   c._endTurn_aiInfer=async(_ed,_ratio,_mem,_vars,ctx)=>{
     main++;
     ctx.results.sc1={shizhengji:'普通现场使用固定回执',events:[]};
     ctx.record.shizhengji='普通现场使用固定回执';ctx.record.zhengwen='真实旧记忆写口回归';
     g._turnAiResults=g._turnAiResults||{};
     const scheduled=new Map();
     Object.assign(ctx.subcalls,{url:'http://localhost/never-called',_tok:x=>x,_checkTruncated:no,
       _modelFamily:'openai',_runSubcall:async(id,_label,_depth,body)=>
         ['sc25','sc25c'].includes(id)?body():null,
       _runSubcallBatch:async()=>[],_awaitQueuedPostTurnSubcallsById:async()=>{},
       _queuePostTurnSubcall:(id,fn)=>{if(['sc25','sc25c'].includes(id))scheduled.set(id,fn);},
       _flushQueuedPostTurnSubcalls:()=>{
         for(const [id,fn] of scheduled)c._enqueuePostTurnJob(id,async()=>{
           const result=await fn();
           if(legacy&&id==='sc25'){
             const ordinary=g._turnAiResults?.subcall25c?.state_board;
             assert(ordinary?.mood===board.mood&&!Object.hasOwn(ordinary,'_refereeNative'));
           }
           return result;
         });
         scheduled.clear();
       },
       _callEndturnAI:async(body,opts)=>{
         assert(['sc25','sc25c'].includes(opts.id),opts.id);
         const kind=opts.id==='sc25'?'classic':opts.label.includes('tactical')?'tactical':'strategic';
         const raw=JSON.stringify(output(kind,body)),data={choices:[{message:{content:raw},finish_reason:'stop'}]};
         return {ok:true,data,raw};
       }
     });
     await c.TM.Endturn.AI.followup.run(ctx);
     return {shizhengji:ctx.record.shizhengji,zhengwen:ctx.record.zhengwen,timeRatio:0};
   };
   await desk.normalAdvance({court:false});
   assert.equal(main,1,JSON.stringify(desk.notices));
   assert(desk.notices.some(([event])=>event==='game:advanced'),JSON.stringify(desk.notices));
 }
 assert.deepEqual(seen,agent?['agent']:legacy?['classic']:['tactical','strategic']);
 assert.equal(g._stateBoard.mood,board.mood,'actual ordinary writer refreshes its own half of the state board');
 assert.deepEqual(JSON.parse(JSON.stringify(g._stateBoard._refereeNative??null)),keep,
   'ordinary memory must not consume the source pointer of a still-active, actually audited policy');
 if(legacy)assert(!g._turnAiResults?.subcall25c?.state_board?._refereeNative);
 const [mirror,primary]=await read();assert.deepEqual(mirror.gameState,primary.gameState);
 for(const item of [mirror,primary]){
   assert.equal(item.gameState.GM._stateBoard.mood,board.mood);
   assert.deepEqual(JSON.parse(JSON.stringify(item.gameState.GM._stateBoard._refereeNative)),keep);
   assert.equal(item.gameState.GM.fiscalConfig.taxPolicies.length,1);
 }
 assert(await c.SaveManager.loadFromSlot(0));
 assert.deepEqual(JSON.parse(JSON.stringify(c.GM._stateBoard._refereeNative)),keep);
 assert(c.TM.TaxPolicy.active(c.GM,c.GM.fiscalConfig.taxPolicies[0]));
 if(c.TM.SimTime.now(c.GM)<=c.GM.clock.lastInferenceDay)
   assert((await K.stepDay(c.GM,{silent:true,hasKey:false})).ok);
 assert.notEqual(R.PublicHistory.legacyCivilArchiveProof(c.GM,c.TM.SimTime.now(c.GM),undefined,true),'[]');
 const earlier=await R.PublicHistory.prepareLegacyCivilRecall(c.GM,false,true);
 assert.equal(earlier,null,'ordinary physical saves do not inherit a native verification seal');
 c.P.ai=previousAi;c.P.conf=previousConf;
 const day=c.TM.SimTime.now(c.GM),seq=c.GM.clock.inferenceSeq;
 const lanes=openNormalDesk(c);
 c.__newui={game:{perspective:lanes.perspective}};
 await c._tmAwaitBackgroundAutosaves();
 const next=open();
 setJudge(configuredDayJudge(c,c.GM.clock.lastInferenceDay,day,'',c.GM.turn));
 assert(lanes.select(next,label),'the actual next ordinary NewUI can reopen the verified native path');
 await lanes.click(next,label);
 assert.equal(c.GM.clock.inferenceSeq,seq+1,JSON.stringify(lanes.notices.slice(-12)));
 assert.deepEqual(JSON.parse(JSON.stringify(c.GM._stateBoard._refereeNative)),keep);
 assert((await K.stepDay(c.GM,{silent:true,hasKey:false})).ok);
 const readCurrent=await R.PublicHistory.prepareLegacyCivilRecall(c.GM,false,true);
 assert.match(readCurrent?.()||'',/朝堂状态板·仍有效原政策.*田赋全免/);
 c.GM.qijuHistory.find(q=>q._edictRef===tax.e.id).accessPolicy='ruler';
 assert.equal(readCurrent(),'','late restriction withholds only the recalled policy');
 assert.deepEqual(JSON.parse(JSON.stringify(c.GM._stateBoard._refereeNative)),keep);
 assert(!R.PublicHistory.portableWorld(c.GM)._stateBoard._refereeNative);
 assert.equal(unexpected(),0);
 return console.log('PASS actual ordinary cleanup retains the active verified original and refreshes its own state board',mode);
}
async function ordinaryScopedMemo(c,read,paper,track,omit,offlineAsset,checkOutward,rollup=false){
 const g=c.GM,old=openNormalDesk(c),base=(await read()).slice(0,2);
 const marked=g._aiMemory.find(n=>n._refereeDayCloseout?.kind==='exam-quota-judged');
 const reserved='按裁判明断封存原取士定额；独立核账未同意';
 assert(marked?.content.startsWith(reserved),'the genuine same-slot reopened note includes the procedure');
 if(omit){
   paper().accessPolicy='ruler';
   g.qijuHistory.find(q=>q._edictRef===paper().id).accessPolicy='ruler';
 }
 assert.equal(track(g).outcomes.length,1);assert.equal(c.P.keju.quotaPerExam,370);
 assert((await c.TM.Clock.stepDay(g,{silent:true,hasKey:false})).ok);
 c.__newui={game:{perspective:old.perspective}};
 c.P.ai={key:'fixture-only',url:'http://localhost/never-called',model:'gpt-4o-mini',stream_sc1:false};
 Object.assign(c.P.conf,{agentModeEnabled:false,analysisDepth:'standard'});
 c._runPreSubmitPartyClassCalibration=async()=>{};
 const oldMemo='普通记忆原可继续进入因果合成。', oldFore='普通伏笔内容照旧可交下一窗整理。';
 const oldScene='合法早年情景概述不因专册分流而删除。';
 const compressed='人工测试标记：不应被误归普通层的压缩专册。';
 const mainMarker='普通状态盘只送原主推演识别';
 g._stateBoard={...g._stateBoard,turn:g.turn-1,mood:mainMarker,open_loops:[],unfulfilled_promises:[]};
 g._aiMemory.push({turn:1,type:'turn',content:oldMemo});
 g._foreshadows=(g._foreshadows||[]).concat({turn:1,type:'compressed',content:oldFore});
 g._memoryLayers={...g._memoryLayers,L2:[{turnRange:'T1',summary:oldScene},
   {turnRange:'T1',summary:compressed,_refereeCloseout:{schema:1}}]};
 const context=c.buildAIContext(false),packets=[];let carried,rolled;
 if(rollup){
   const originals=[{turnBucket:5,turnRange:'1-5',summary:oldScene},
     {turnBucket:10,turnRange:'6-10',summary:compressed,_refereeCloseout:{schema:1}}];
   g._memoryLayers.L2=originals;g._memoryLayers.L3=[];
   const prev=c._ensureMemoryFreshness;
   c._ensureMemoryFreshness=function(w){
     if(w!==g)return prev.call(this,w);
     const turn=w.turn;w.turn=30; // exercise the existing periodic boundary without jumping the actual game clock
     try{
       const result=prev.call(this,w);
       rolled=JSON.parse(JSON.stringify(w._memoryLayers));
       assert.equal(JSON.stringify(rolled.L2),JSON.stringify(originals));
       return result;
     }finally{w.turn=turn;}
   };
 }
 c.fetch=async(url,req)=>{
   const asset=offlineAsset(url,req);if(asset)return asset;
   if(!String(url).startsWith('http://localhost/never-called')){
     checkOutward(url);throw Object.assign(Error('outside the fixed local fixture'),{name:'AbortError',code:'AI_ABORTED'});
   }
   const body=JSON.parse(req.body),wire=JSON.stringify(body.messages),input=body.messages.at(-1)?.content||'';
   const reply=value=>new Response(JSON.stringify({choices:[{message:{content:JSON.stringify(value)},finish_reason:'stop'}]}),
     {status:200,headers:{'content-type':'application/json'}});
   if(wire.includes(mainMarker)){
     packets.push(['sc1',wire]);
     carried=g._turnAiResults?.memoryReview;
   }else if(typeof input==='string'&&input.startsWith('以下是近期的完整事件记录')){
     packets.push(['sc05',wire]);
     return reply({causal_chains:'本次普通合成仍能提供旧因果。'});
   }else if(typeof input==='string'&&input.includes('{"tensions":"当前5个最大')){
     packets.push(['sc0',wire]);
     return reply({memoryQueries:[],tensions:'正常旧局势'});
   }
   throw Object.assign(Error('stop after actual normal request'),{name:'AbortError',code:'AI_ABORTED'});
 };
 await old.normalAdvance({court:false});
 const sc0=packets.find(x=>x[0]==='sc0'),sc05=packets.find(x=>x[0]==='sc05'),sc1=packets.find(x=>x[0]==='sc1');
 assert(sc0&&sc05&&sc1,'ordinary NewUI standard analysis must actually send its three real stages: '+packets.map(x=>x[0]).join(','));
 assert(context.includes(oldMemo)&&context.includes(oldFore));
 assert(sc05[1].includes(oldMemo)&&sc05[1].includes(oldFore)&&sc05[1].includes(oldScene));
 assert((carried||'').includes('本次普通合成仍能提供旧因果。')||sc1[1].includes('本次普通合成仍能提供旧因果。'),
   'legitimate SC05 synthesis is still available to ordinary SC1');
 assert(context.includes('370'),'plain current original quota is usable as a gameplay fact');
 assert(!context.includes(reserved)&&packets.every(([,wire])=>!wire.includes(reserved)),
   'the real judgment closeout must not appear in the generic context or any ordinary request');
 assert(packets.every(([,wire])=>!wire.includes(compressed)),
   'a test-only old tagged layer is not promoted to ordinary causal prose');
 if(rollup){
   assert.equal(rolled?.L3?.length,1);
   assert(rolled.L3[0].summary.includes(oldScene)&&!rolled.L3[0].summary.includes(compressed));
 }
 assert.deepEqual((await read()).slice(0,2),base,'observing the real wire writes neither committed slot');
 assert.equal(c.P.keju.quotaPerExam,370);assert.equal(track(c.GM).outcomes.length,1);
 return console.log('PASS actual ordinary SC05 uses its usual memories, not reserved referee closeout text',omit?'restricted':'public original');
}
function civilArchive(c,desk){
 c.__newui={game:{perspective:desk.perspective}};
 const catalog=vm.runInContext('(function(turnTag,distinctVol){'+src('ui/adapter/archive.js')+';return catalog;})',c)(String,x=>x);
 const receipts=()=>catalog().filter(x=>x.type==='民生原据入史');
 receipts.folios=()=>catalog().filter(x=>x.type==='日窗实录正文'&&['田赋实录','春市实录'].includes(x.title));
 return receipts;
}
function officeArchive(c,desk){
 c.__newui={game:{perspective:desk.perspective}};
 const catalog=vm.runInContext('(function(turnTag,distinctVol){'+src('ui/adapter/archive.js')+';return catalog;})',c)(String,x=>x);
 const list=()=>catalog().filter(x=>x.type==='官职原据入史');
 list.folios=()=>catalog().filter(x=>x.type==='日窗实录正文'&&x.title==='官职实录');
 return list;
}
async function continueAfterCivilOrder(c,author,catalog,db){
 const own=()=>c.GM.edicts.find(e=>e.id===author.e.id);
 assert.equal(catalog().length,1);
 const text='抄录本方户册总数，另日回报。';
 author.form.value=text;author.E.applyPolished(text,'replace');author.E.clearDraft();author.form.value='';
 assert.notEqual(c.GM.edicts.at(-1).id,author.e.id);
 assert.equal(own().status,'draft','ordinary new promulgation retires only the older current-paper pointer');
 assert.equal(own().text,author.e.text);
 assert.equal(catalog().length,1,'older executed original stays historically visible after unrelated new promulgation');
 assert.equal(catalog()[0].when,'第 1 日');
 assert(await c.SaveManager.saveToSlot(0,'另颁之后的原局'));
 assert((await db.load('slot_0')).gameState.GM.edicts.some(e=>e.id===own().id&&e.status==='draft'));
 assert(await c.SaveManager.loadFromSlot(0));
 assert.equal(catalog().length,1,'native original reopens with the old executed historic source');
 assert.equal(catalog.folios().length,1,'the formal historian body survives genuine later promulgation and original reopen');
 const paper=own();paper.status='withdrawn';
 assert.equal(catalog().length,0,'explicit withdrawal is not the normal replaced original');assert.equal(catalog.folios().length,0);
 paper.status='draft';
 const original=paper.text;
 paper.text+='不是那纸原令。';assert.equal(catalog().length,0);assert.equal(catalog.folios().length,0);paper.text=original;
 const ink=c.GM.qijuHistory.find(e=>e._edictRef===paper.id);
 ink.accessPolicy='ruler';assert.equal(catalog().length,0);assert.equal(catalog.folios().length,0);delete ink.accessPolicy;
 assert.equal(catalog().length,1);assert.equal(catalog.folios().length,1);
}
async function civilPortable(c,db,read,originalPair,archives,kind,expected){
 const find=world=>kind==='land-tax'?world?.fiscalConfig?.taxPolicies?.[0]?._nativeLandRelief:world?._nativeMarketReceipts?.[0];
 assert.equal(archives().length,1);
 let exported;
 c.TM.fileExport={saveJsonParts(parts){exported=parts.join('');return Promise.resolve({mode:'download'});}};
 await c.SaveManager.exportSave(0);assert(exported);
 const copy=JSON.parse(exported),kept=find(copy.gameState.GM);
 assert.equal(kept.receipt,expected.receipt);assert.equal(kept.annal,undefined);
 const formal=originalPair[0].gameState.GM._refereeDayBodies;
 assert(formal?.length===1&&!copy.gameState.GM._refereeDayBodies);
 copy.gameState.GM._refereeDayBodies=formal; // Old or third-party copies do not inherit the original proof.
 assert.equal(copy.gameState.GM.edicts.find(e=>e.id===expected.edict)?.status,'promulgated');
 if(kind==='land-tax')assert.equal(copy.gameState.GM.fiscalConfig.taxPolicies[0].value,0);
 else assert(copy.gameState.GM.adminHierarchy.fa.divisions[0].statusEffects.some(f=>f.id===kept.effect.id));
 kept.annal=expected; // A preceding or third-party edition may still carry a local annotation.
 copy.gameState.GM._aiMemory.push(originalPair[0].gameState.GM._aiMemory.find(n=>n._refereeDayCloseout));
 c.FileReader=class{readAsText(){this.onload({target:{result:JSON.stringify(copy)}});}};
 assert(await c.SaveManager.importSave({},2));
 const imported=(await db.load('slot_2')).gameState.GM;
 assert.equal(find(imported).receipt,expected.receipt);assert.equal(find(imported).annal,undefined);
 assert(!imported._aiMemory.some(n=>n._refereeDayCloseout));assert(!imported._refereeDayBodies);
 assert.deepEqual((await read()).slice(0,2),originalPair,'portable projection does not rewrite original pair');
 assert(await c.SaveManager.loadFromSlot(2));assert.equal(archives().length,0);assert.equal(archives.folios().length,0);
 assert(await c.SaveManager.loadFromSlot(0));assert.equal(archives().length,1);assert.equal(archives.folios().length,1);
}
async function nativeArrivalBatch(c,n,offset){
 const g=c.GM,T=c.TM.Timeline,K=c.TM.Clock;
 const now=c.TM.SimTime.now(g);
 for(let i=offset;i<offset+n;i++)assert(T.schedule(g,{id:'fixture-arrival-'+i,
   day:now+1,kind:'arrival',title:'另册到达 '+i,visibility:'public',autoPause:false}).ok);
 const tick=await K.stepDay(g,{silent:true});
 assert(tick.ok);assert.equal(c.TM.SimTime.now(g),now+1);
 assert.equal(tick.timeline.arrivals.length,n);
 assert(tick.timeline.arrivals.every(row=>row.id.startsWith('fixture-arrival-')));
 assert.equal(g.timeline.entries.length,0);
}
function publishNativeGranaryStart(c,mode){
 const g=c.GM,f=c.TM.Referee.Pending.playerSeat(g).f;
 const region=id=>({id,name:id==='will-granary'?'甲州':'乙州',factionId:f.id,buildings:[]});
 g.adminHierarchy={fa:{id:'plans',name:'本地行省',factionId:f.id,divisions:[region('will-granary'),region('other-granary')]}};
 if(mode.endsWith('one-month')){
   const local={factionId:f.id,id:'joint-relief-leaf',name:'丙州',disaster:{active:true}},
     other={factionId:f.id,id:'joint-relief-other',name:'丁州'};
   g.adminHierarchy.player={id:'joint-relief-root',factionId:f.id,name:'赈务分区',divisions:[local,other]};
   c.FiscalEngine._ensureRegionFiscal(local,null);c.FiscalEngine._ensureRegionFiscal(other,null);
   g.activeDisasters=[...(g.activeDisasters||[]),{regionId:local.id,region:local.name,active:true,startedTurn:1,duration:6,category:'drought'}];
 }
 const place=G=>G.adminHierarchy.fa.divisions[0];
 c.FiscalEngine.addToGuoku({money:1000},'游戏原库盘存',g);
 const previous={get:c.document.getElementById.bind(c.document),create:c.document.createElement,append:c.document.body.appendChild};
 const nodes=new Map(),fields=new Map([['edict-polished-text',{value:''}],...['edict-pol','edict-eco','edict-mil','edict-dip','edict-oth',
   'xinglu','xinglu-prv','xinglu-pub','edict-polish-style'].map(k=>[k,{value:'',dataset:{},style:{}}])]);
 function node(id=''){
   const n={id,value:'',isConnected:true,style:{},addEventListener:no,remove(){this.isConnected=false;nodes.delete(id);}};
   Object.defineProperty(n,'innerHTML',{set(html){
     if(html.includes('id="_dfBuildModal"')){
       this.firstChild=node('_dfBuildModal');
       for(const found of html.matchAll(/id="([^"]+)"/g))if(!nodes.has(found[1]))node(found[1]);
     }
   }});
   if(id)nodes.set(id,n);
   return n;
 }
 c.document.getElementById=k=>nodes.get(k)||fields.get(k)||previous.get(k);
 c.document.createElement=()=>node();
 c.document.body.appendChild=n=>n;
 c._dfBuildModal('甲州');
 nodes.get('_bmCustName').value='义仓';nodes.get('_bmCustCat').value='economic';nodes.get('_bmCustDesc').value='备荒存粮';
 c._dfSubmitBuild(encodeURIComponent('甲州'),-1,true);
 c.document.createElement=previous.create;c.document.body.appendChild=previous.append;
 const suggestion=g._edictSuggestions.find(x=>x.topic==='义仓营造案'),key=suggestion?.buildingOrderId,
   order=G=>c.TM.BuildingOrders.list(G).find(o=>o.id===key);
 assert(key&&order(g).appraisal===null&&order(g).status==='draft'&&place(g).buildings.length===0);
 const months=mode.endsWith('one-month')?1:2;
 const body=order(g).content+'\n'+(mode.endsWith('conditional')?'拟议兴工，国库实拨银25两，工期2回合。':
   mode.endsWith('-native-cost')?'准本案立项兴工，工期2回合。':'准本案立项兴工，国库实拨银25两，工期'+months+'回合。');
 if(mode.endsWith('appraisal'))order(g).appraisal={costActual:25,timeActual:2,globalRule:{tendencies:{pol:1}}};
 c._edictEl=k=>c.document.getElementById(k);
 const E=vm.runInContext('(function(){'+src('ui/adapter/edict.js')+';return {applyPolished,setDraft,clearDraft};})()',c);
 E.setDraft({economic:body});E.applyPolished(body,'replace');E.clearDraft();fields.get('edict-polished-text').value='';
 const e=g.edicts.at(-1);
 assert.equal(e.text,body);assert.equal(e.status,'promulgated');assert.deepEqual(Array.from(e.buildingOrderRefs),[key]);
 if(mode.endsWith('private'))g.qijuHistory.find(row=>row._edictRef===e.id).public=false;
 if(mode.endsWith('short')){
   const current=g.guoku.ledgers.money.stock;
   const out=c.FiscalEngine.trySpendFromGuoku({amounts:{money:current-10},sinkTag:'游戏既定支付',requireFullAmount:true},g);
   assert(out.ok);assert.equal(g.guoku.ledgers.money.stock,10);
 }
 return {place,order,e,body,key,months};
}
function publishNativeCivilAppointment(c,mode){
 const g=c.GM,actor=g.chars.find(ch=>ch.id==='day-memorial-author'),
   department='国子监',position='监丞',deptId='fixture-academy',posId='fixture-registrar';
 assert(actor);
 const capital=g._capital||'京师';
 actor.location=mode.endsWith('travel')?'外州':capital;actor.officialTitle='';actor.title='';actor.concurrentTitles=[];
 g.officeTree=[{id:deptId,name:department,positions:[{id:posId,name:position,holder:'',establishedCount:1}]}];
 const box={value:''},fields=new Map([['edict-pol',box],...['edict-mil','edict-dip','edict-eco','edict-oth','xinglu','xinglu-pub','xinglu-prv','edict-polished-text','edict-polish-style'].map(k=>[k,{value:'',dataset:{},style:{}}])]);
 const old=c.document.getElementById.bind(c.document);
 c.document.getElementById=k=>fields.get(k)||old(k);
 c._edictEl=k=>c.document.getElementById(k);
 const E=vm.runInContext('(function(){'+src('ui/adapter/edict.js')+';return {applyPolished,setDraft,draft,clearDraft,installBridge,legacyInput};})()',c);
 E.installBridge();
 const offices=vm.runInContext('(function(edict,bus){'+src('ui/adapter/offices.js')+';return {appoint};})',c)(E,{emit:no});
 const readSeat=G=>G.officeTree[0].positions[0];
 offices.appoint({dept:department,name:position,holders:[]},actor.name,'resign');
 const { _pendingEdict:pending }=readSeat(g);
 assert(pending&&pending.trackerId,'actual NewUI appoint must create a real named office original');
 const source=box.value.trim(),tracker=G=>G._edictTracker.find(r=>r.id===pending.trackerId);
 assert(source&&tracker(g).content===source&&E.draft().political===source);
 const roster=G=>JSON.stringify(c.TM.OfficeHolderState.read(G,readSeat(G)).holders.map(({row:r})=>{
   if(r.personId!==undefined)assert.equal(r.personId,r.characterId);
   if(r.holderId!==undefined)assert.equal(r.holderId,r.characterId);
   return [r.characterId,r.name,r.generated,r.appointedTurn,r._appointmentEpisode];
 }));
 const originalRoster=roster(g);
 assert(c.TM.OfficeHolderState.read(g,readSeat(g)).characters.some(r=>r.char===actor)&&pending.beforeNew.officialTitle==='');
 assert.equal(!!actor._travelTo,mode.endsWith('travel'));
 if(mode.endsWith('unissued'))return {actor,source,tracker,readSeat,originalRoster,E};
 E.applyPolished(source,'replace');
 const e=g.edicts.at(-1);
 assert(e.text===source&&e.status==='promulgated');
 E.clearDraft();box.value='';
 if(mode.endsWith('draft'))E.setDraft({economic:'另一道尚未颁行的本地草稿。'});
 if(mode.endsWith('private'))e.public=false;
 if(mode.endsWith('ambiguous')){
   const raw=readSeat(g).actualHolders.find(r=>r.characterId===actor.id);
   readSeat(g).actualHolders.push({...raw,_appointmentEpisode:++g._officeAppointmentSequence});
 }
 return {actor,source,tracker,readSeat,originalRoster,roster,E,id:e.id};
}
async function signNativeLocalRejection(c,mode){
 const g=c.GM,actor=g.chars.find(r=>r.id==='day-memorial-author'),
   ruler=g.chars.find(r=>r.id===g.playerCharacterId);
 const body='这份当日原疏的内文不进裁判夹具发包。',reply='本地朱批只交原上疏人，暂不照准。';
 assert(actor&&ruler);
 g.mapData={locationBindingContract:{schema:'source-text-location-v2'},regions:[
   {id:'rejection-city',name:'内城'},{id:'rejection-outside',name:'外郊'}]};
 for(const ch of [actor,ruler])Object.assign(ch,{location:'内城',regionId:'rejection-city',mapRegionId:'rejection-city'});
 assert(c.TM.NPC.DailyActivities.canDeliver(actor,ruler,g));
 function petition(i){
   const entered=c.NpcBehaviorRegistry.execute(actor,{actionId:'native-day-rejection:'+i,behaviorType:'petition',
     actorId:actor.id,targetId:ruler.id,title:'原日窗待亲驳',content:body});
   assert.equal(entered.outcome,'submitted');
   return entered.operationRefs[0].id;
 }
 const first=petition(1),get=G=>G.memorials.find(r=>r.id===first);
 const script=(file,args,name)=>vm.runInContext('(function('+Object.keys(args).join(',')+'){'+src(file)+';return '+name+';})',c)(...Object.values(args));
 const select=script('ui/adapter/select.js',{},'{docket}');
 const source=src('ui/adapter/game.js'),begin=source.indexOf('  memorial(id, action'),end=source.indexOf('  // 侨置',begin);
 const act=vm.runInContext('(w,bus,perspective)=>({'+source.slice(begin,end)+'})',c)(c,{emit:no},()=>({previewing:false}));
 const dom=(...args)=>Object.assign(h(...args),{addEventListener:no,scrollIntoView:no,scrollWidth:100,offsetWidth:100});
 c.document.addEventListener=no;c.renderMemorials=no;
 const root=dom('main');
 const make=script('ui/screens/docket.js',{h:dom,bus:{emit:no},num:String,grade:String,homography:()=>'',juan:no,
   zhou:()=>dom('span'),faceDot:()=>dom('span'),yapai:(label,props)=>dom('button',props,label),loadFonts:async()=>{},
   replaceChildren:(node,...child)=>node.replaceChildren(...child)},'createDocket');
 const screen=make({root,study:{onFrame:no,setMemorialPaper:no,setShot:no},
   game:{select,docket:{draft:()=>null,clearDraft:no},act,on:no},
   profile:()=>({desk:'案头',channels:[],docket:{title:'折目',name:'奏疏',empty:'暂无',reply:'朱批',hint:'写批语',
     sign:'{name}',signBare:'{name}',verdicts:[['rejected','驳回','驳回原折']],groups:{held:'留中',done:'已批'}}})});
 if(mode.endsWith('private'))get(g).public=false;
 if(mode.endsWith('remote'))Object.assign(actor,{location:'外郊',regionId:'rejection-outside',mapRegionId:'rejection-outside'});
 await screen.open(first);
 const box=pick(root,n=>n.tag==='textarea.ink'),button=pick(root,n=>n.tag?.startsWith('button.slip')&&text(n)==='驳回');
 assert(box&&button);box.value=reply;await button.props.onclick();
 assert.equal(get(g).status,'rejected');assert.equal(get(g)._commitApplied,false);assert.equal(get(g).reply,reply);
 if(mode.endsWith('two'))act.memorial(petition(2),'rejected','同日另一件原批。');
 return {get,body,reply,actor,first,loyalty:actor.loyalty,stress:Number(actor.stress)||0};
}
// Use actual authored late-Tang payroll and controlled person records as a
// bounded slice, not a claim that the entire official game has passed.
function authoredCivilSalary(){
 const s=JSON.parse(fs.readFileSync(path.join(root,'../scenarios/晚唐·开成五年（官方）.json'),'utf8'));
 const payer='唐朝廷',actor='char-4db0d950f314',position='office-0b5d38c20cd6';
 const original=s.characters.find(c=>c.id===actor),ruler=s.characters.find(c=>c.name==='李瀍');
 const department=s.officeTree.find(d=>d.positions?.some(p=>p.id===position));
 return {
   fiscalConfig:{unit:s.fiscalConfig.unit,accounting:s.fiscalConfig.accounting,
     fixedExpense:{includeNamedOfficeSalaries:true}},
   characterEconomyConfig:{accounting:s.characterEconomyConfig.accounting},
   publicTreasuryConfig:{accounts:s.publicTreasuryConfig.accounts.filter(a=>a.id==='guoku'||a.id==='neitang')},
   guoku:{initialMoney:9000,initialGrain:9000,initialCloth:9000},
   officeTree:[{id:department.id,name:department.name,factionId:payer,positions:department.positions.filter(p=>p.id===position)}],
   playerInfo:{characterId:actor,characterName:original.name,factionId:payer,factionName:payer},
   characters:[{id:actor,name:original.name,alive:true,isPlayer:true,factionId:payer,faction:payer,
     resources:{privateWealth:original.resources.privateWealth}}, {id:ruler.id,name:ruler.name,alive:true,factionId:payer,faction:payer}],
   factions:[{id:payer,name:payer,isPlayer:true,leader:ruler.name,leaderId:ruler.id}]
 };
}
function authoredTangReply(){
 const s=JSON.parse(fs.readFileSync(path.join(root,'../scenarios/晚唐·开成五年（官方）.json'),'utf8'));
 const m=s.mapData||s.map;
 const pathIds=new Set(['京兆府·长安','华州','虢州','河南府·洛阳']);
 const side=s.factions.find(f=>f.isPlayer),me=s.characters.find(c=>c.id==='char-e75f49d9605e'),other=s.characters.find(c=>c.name==='刘禹锡');
 const author=s.characters.find(c=>c.id==='char-4db0d950f314'),original=s.openingLetters.find(l=>l.id==='tang21-letter-bai');
 assert.equal(original.title,'履道里问安');assert.equal(original.from,author.name);assert.equal(original.to,me.name);
 const route={id:m.id,name:m.name,width:m.width,height:m.height,enabled:m.enabled,projection:m.projection,
   locationBindingContract:m.locationBindingContract,locationAliases:m.locationAliases,locationAreas:m.locationAreas,
   regions:m.regions.filter(x=>pathIds.has(x.id))};
 assert.equal(route.regions.length,4);
 return {...authoredTangCurrency(),id:s.id,dynasty:s.dynasty,time:{year:s.startYear,startMonth:s.startMonth||1,startDay:1,daysPerTurn:30},
   gameSettings:s.gameSettings,startLocation:s.startLocation,map:route,mapData:route,
   playerInfo:{...s.playerInfo,characterId:me.id},
   characters:[me,author,other].map(c=>({id:c.id,name:c.name,isPlayer:c.id===me.id,alive:true,location:c.location,
     role:c.role,factionId:side.id,faction:side.name,loyalty:c.loyalty})),openingLetters:[original]};
}
function authoredTangCurrency(){
 const s=JSON.parse(fs.readFileSync(path.join(root,'../scenarios/晚唐·开成五年（官方）.json'),'utf8'));
 const me=s.characters.find(c=>c.name==='李瀍'&&c.isPlayer),side=s.factions.find(f=>f.isPlayer),authority=s.publicTreasuryConfig;
 const world=s.adminHierarchy.player,parts=world.divisions.slice(0,2);
 const owned=new Set(parts.flatMap(d=>d.children.flatMap(x=>[x.id,x.name])));
 const account=authority.accounts.filter(a=>['guoku','neitang'].includes(a.id)||a.source?.kind==='region'&&owned.has(a.source.id));
 const refs=new Set(account.map(a=>a.id)),expense=s.fiscalConfig.fixedExpense;
 const localOnly=x=>(x.funding!=='local'||owned.has(x.regionId))&&(!x.destination||refs.has(x.destination));
 assert.deepEqual(account.slice(0,2).map(a=>[a.id,a.factionId]),[['guoku','唐朝廷'],['neitang','唐朝廷']]);
 return {id:s.id,dynasty:s.dynasty,time:{year:s.startYear,startMonth:s.startMonth||1,startDay:1,daysPerTurn:30},
   fiscalConfig:{...s.fiscalConfig,fixedExpense:{...expense,administrativeStaff:expense.administrativeStaff.filter(localOnly),
     recurringExpenses:expense.recurringExpenses.filter(localOnly)}},guoku:s.guoku,neitang:s.neitang,
   publicTreasuryConfig:{...authority,accounts:account},
   adminHierarchy:{player:{...world,divisions:parts}},
   playerInfo:{characterId:me.id,characterName:me.name,factionId:side.id,factionName:side.name,leaderIsPlayer:true,playerRole:'君主'},
   characters:[{id:me.id,name:me.name,isPlayer:true,alive:true,factionId:side.id,faction:side.name,location:me.location}],
   factions:[{id:side.id,name:side.name,isPlayer:true,leader:me.name,leaderId:me.id}]
 };
}
function authoredCentralMonth(withTaxMap=false){
 const s=JSON.parse(fs.readFileSync(path.join(root,'../scenarios/天启七年·九月（官方）.json'),'utf8'));
 const actor='char_mp3yvbcal6op0',original=s.characters.find(c=>c.id===actor);
 const recorder=s.characters.find(c=>c.id==='char_mp3yvbcae87t6'),side=s.factions.find(f=>f.name==='明朝廷');
 const world=s.adminHierarchy.player,outer=world.divisions[0],pref=outer.children[0];
 assert.equal(pref.id,'div_pref_ming_01_01');
 const leaves=outer.children.slice(0,2),mirrors=outer.prefectures.slice(0,2);
 const tiles=s.map.regions.filter(r=>leaves.some(d=>d.mapRegionId===r.id));
 const division=withTaxMap?{...outer,children:leaves,prefectures:mirrors}:
   {id:outer.id,name:outer.name,factionId:side.id,children:[pref]};
 return {
   fiscalConfig:s.fiscalConfig,guoku:s.guoku,neitang:s.neitang,
   adminHierarchy:{player:{...world,divisions:[division]}},
   ...(withTaxMap?{map:{...s.map,regions:tiles,roads:[],oceans:[],localityLayer:[],locationAliases:[],locationAreas:[]}}:{}),
   playerInfo:{characterId:actor,characterName:original.name,factionId:side.id,factionName:side.name,leaderIsPlayer:true,playerRole:'君主'},
   characters:[original,recorder].map(x=>({id:x.id,name:x.name,alive:true,isPlayer:x.id===actor,
     factionId:side.id,faction:side.name,location:x.location})),
   factions:[{id:side.id,name:side.name,isPlayer:true,leader:original.name,leaderId:actor}]
 };
}
function authoredSongJourney(){
 const s=JSON.parse(fs.readFileSync(path.join(root,'../scenarios/绍宋·建炎元年八月（官方）.json')));
 const m=s.mapData||s.map;
 const wanted=new Set(['ssr-0073','ssr-0071','ssr-0063','ssr-0062','ssr-0050','ssr-0048','ssr-0007']);
 const map={id:m.id,name:m.name,width:m.width,height:m.height,enabled:m.enabled,projection:m.projection,
   locationBindingContract:m.locationBindingContract,locationAliases:m.locationAliases,locationAreas:m.locationAreas,
   regions:m.regions.filter(r=>wanted.has(r.id))};
 const side=s.factions.find(f=>f.id==='fac_song'),dept=s.officeTree.find(d=>d.id==='off_ssmqq1w3s14p');
 const post=dept.positions.find(p=>p.name==='礼部尚书');
 const characters=s.characters.filter(ch=>['char_jianyan1_01','char_jianyan1_22'].includes(ch.id));
 assert.equal(map.regions.length,7);assert.equal(side.capital,'应天府');
 return {id:s.id,dynasty:s.dynasty,time:{year:s.startYear,startMonth:s.startMonth||8,startDay:1,daysPerTurn:30},
   startLocation:s.startLocation,map,mapData:map,characters,officeTree:[{...dept,positions:[post]}],
   playerInfo:{...s.playerInfo,characterId:'char_jianyan1_01',factionId:'fac_song'},
   factions:[{...side,isPlayer:true,leaderId:'char_jianyan1_01'}]};
}
function authoredSongCouncil(withPetition=false,withReference=false){
 const source=JSON.parse(fs.readFileSync(path.join(root,'../scenarios/绍宋·建炎元年八月（官方）.json')));
 const {officialSongEvent}=require('./lib-referee-official-round');
 const me=source.characters.find(ch=>ch.id==='char_jianyan1_01'),group=source.factions.find(f=>f.id==='fac_song');
 const sender=source.characters.find(ch=>ch.id==='char_jianyan1_31');
 const original=source.memorials.find(m=>m.id==='mem_jianyan_huangpan_wangbo_xingdong');
 const reference=source.rigidHistoryEvents.find(e=>e.id==='rh_chendong_aftermath'),
   prior=source.rigidHistoryEvents.find(e=>e.id==='hist_jy_ligang_baixiang'),
   openingIssue=source.currentIssues.find(e=>e.id==='iss_jianyan_ligang');
 if(withPetition)assert(sender.name===original.from&&me.name===original.to&&sender.regionId===me.regionId);
 const keys=['var_party_morale_zhanghan','var_jin_threat_level','var_morale'];
 return {
   id:source.id,time:{year:source.startYear,startMonth:source.startMonth,startDay:1,daysPerTurn:30},dynasty:source.dynasty,
   playerInfo:{characterId:me.id,characterName:me.name,factionId:group.id,factionName:group.name,leaderIsPlayer:true,playerRole:'君主'},
   characters:[{id:me.id,name:me.name,alive:true,isPlayer:true,factionId:group.id,faction:group.name,
     location:me.location,regionId:me.regionId,mapRegionId:me.mapRegionId},...(withPetition?[{
       id:sender.id,name:sender.name,alive:true,isPlayer:false,factionId:group.id,faction:group.name,
       location:sender.location,regionId:sender.regionId,mapRegionId:sender.mapRegionId,loyalty:sender.loyalty
     }]:[]),...(withReference?source.characters.filter(ch=>['char_u0z5dndgi0','char_yzhgq33q6a'].includes(ch.id)):[])],
   ...(withPetition?{memorials:[original]}:{}),
   ...(withReference?{tianjiEnabled:source.tianjiEnabled,currentIssues:[openingIssue]}:{}),
   factions:[{id:group.id,name:group.name,isPlayer:true,leader:me.name,leaderId:me.id}],
   variables:[...source.variables.base,...source.variables.other].filter(v=>keys.includes(v.id)),
   rigidHistoryEvents:[officialSongEvent(),...(withReference?[reference,prior]:[])]
 };
}
function diplomaticNativePocket(mode){
 const powers={diplomacy:true,treatySign:true};
 const office=(id,name,actor)=>({id:id+'-court',name:name+'礼曹',positions:[
   {id:id+'-seat',name:'通问使',holderId:actor,holder:actor==='player'?'本位':actor==='diplomatic-author'?'外方通问使':'外方别任通问使',establishedCount:1,powers}
 ]});
 const another=mode.includes('-notice-two-');
 return {
  playerInfo:{characterId:'player',characterName:'本位',factionName:'甲方',factionId:'fa',playerRole:'文臣'},
  characters:[{id:'player',name:'本位',isPlayer:true,faction:'甲方',factionId:'fa',alive:true,location:'甲方京师'},
   {id:'diplomatic-author',name:'外方通问使',alive:true,faction:'乙方',factionId:'fb',location:'乙方治所'},
   ...(another?[{id:'a-second-envoy',name:'外方别任通问使',alive:true,faction:'乙方',factionId:'fb',location:'乙方治所'}]:[])],
  factions:[{id:'fa',name:'甲方',isPlayer:true,officeTree:[office('local','甲方','player')]},
   {id:'fb',name:'乙方',officeTree:[office('external','乙方','diplomatic-author'),
     ...(another?[office('external-second','乙方','a-second-envoy')]:[])]}]
 };
}
async function nativeDiplomaticArrival(c,mode,read,unexpected){
 const {FactionDiplomacy:D,PoliticalActions:B,Clock:K,SimTime:T}=c.TM;
 const current=()=>c.GM,g=current(),desk=openNormalDesk(c);
 c.__newui={game:{perspective:desk.perspective,config:{}}};c.renderGameState=no;c.enterGame=no;
 const author=()=>B.resolve('character',{id:'diplomatic-author'}),recipient=()=>B.resolve('character',{id:'player'}),
   org=id=>B.resolve('organization',{id});
 assert(B.authority(author(),{organizationId:'fb',actingPositionId:'external-seat'},'diplomacy.negotiate'));
 assert(B.authority(recipient(),{organizationId:'fa',actingPositionId:'local-seat'},'diplomacy.decide'));
 const another=mode.includes('-notice-two-'),flush=mode.includes('-flush-');
 if(another){
   const alternate=B.resolve('character',{id:'a-second-envoy'});
   assert(alternate.id.localeCompare(author().id)<0);
   assert(B.authority(alternate,{organizationId:'fb',actingPositionId:'external-second-seat'},'diplomacy.negotiate'));
 }
 const terms='互通书札，议定互不侵犯，不附任何钱粮交付。';
 const sent=D.recordProposals(org('fb'),[{type:'nonaggression',toFactionId:'fa',recipientId:'player',terms,
   ...(mode.endsWith('-notice-expired')?{durationTurns:1}:{})}],g.turn,
   {binding:B.bind(org('fb'),author().id,{actingPositionId:'external-seat',sourceId:'authored-native-diplomatic-letter'})});
 assert.equal(sent.recorded,1,JSON.stringify(sent));const id=sent.results[0].proposalId;
 const deferred=mode.includes('-defer'),playingAudience=mode.includes('-audience'),alternate='第二件正式文书，约定先互通来函，条目另议。';
 let second,old;
 if(flush){
   const control=D.recordProposals(org('fb'),[{type:'alliance',toFactionId:'fa',recipientId:'player',terms:'普通旧式同盟来函，不属原日拍专投。'}],g.turn,
     {binding:B.bind(org('fb'),author().id,{actingPositionId:'external-seat',sourceId:'ordinary-diplomacy-control'})});
   assert.equal(control.recorded,1,JSON.stringify(control));old=control.results[0].proposalId;
   assert(!D.get(old)._nativeFirstDiplomaticProposal);
 }
 if(playingAudience){
   const x=D.recordProposals(org('fb'),[{type:'nonaggression',toFactionId:'fa',recipientId:'player',terms:alternate}],
     g.turn,{binding:B.bind(org('fb'),author().id,{actingPositionId:'external-seat',sourceId:'other-original-native-diplomatic-letter'})});
   assert.equal(x.recorded,1,JSON.stringify(x));second=x.results[0].proposalId;
 }
 const p=()=>D.get(id),m=()=>p().messages[0],due=()=>p().knownState?.player;
 const rows=()=>c.GM._pendingAudiences?.filter(x=>x._diplomacyMessageId===m().id)||[];
 const treaty=()=>c.GM.treaties?.find(t=>t.proposalId===id);
 assert.equal(p().status,'in_transit');assert.equal(m().deliveryTurn,2);assert.equal(m().deliveredTurn,null);
 assert.equal(m().toId,'player');assert(!due()&&!rows().length&&!treaty());
 const copied=!deferred&&(mode.endsWith('-copied')||mode.endsWith('-flush-copy')),revoked=!playingAudience&&!deferred&&mode.endsWith('-recipient-left');
 assert(p()._nativeFirstDiplomaticProposal?.message===m().id,'the genuine original source registers only the actual named dispatch');
 if(mode.endsWith('-flush-manual')||mode.endsWith('-flush-copy'))
   delete m()._nativeDiplomaticOnly; // existing local shape from before the carrier marker
 if(copied){
   assert(await c.SaveManager.saveToSlot(0,'原外交文书在途'));
   const [,slot]=await read(),file=JSON.stringify({gameState:slot.gameState});
   const projection=c.TM.Referee.PublicHistory.portableWorld(slot.gameState.GM);
   assert(projection.facs.some(f=>f._incomingProposals?.some(row=>row.id===id&&!row._nativeFirstDiplomaticProposal)));
   c.FileReader=class{readAsText(){this.onload({target:{result:file}});}};
   assert(await c.SaveManager.importSave({},2));assert(await c.SaveManager.loadFromSlot(2));
   assert(!p()._nativeFirstDiplomaticProposal&&m().deliveredTurn===null&&!due());
   assert.equal(m()._nativeDiplomaticOnly,true,'copy retains the exclusion from ordinary delivery, not native authority');
 }
 if(mode.endsWith('-reopen')){
   assert(await c.SaveManager.saveToSlot(0,'原外交文书在途'));
   assert(await c.SaveManager.loadFromSlot(0));
   assert.notEqual(current(),g);assert.equal(m().deliveryTurn,2);assert(!due());
 }
 for(let day=1;day<=29;day++){
   assert((await K.stepDay(current(),{silent:true,hasKey:false})).ok,'actual day '+day);
   assert.equal(T.now(current()),day);assert.equal(m().deliveredTurn,null);assert(!due());
 }
 if(mode.endsWith('-manual')){
   const manual=await K.runMonthlySettlement(current(),{silent:true});
   assert(manual.ok);assert.equal(m().deliveredTurn,null);assert(!rows().length&&!due()&&!treaty());
   if(flush)return checkNativeDiplomaticFlush(c,mode,read,unexpected,id,old,terms);
   return console.log('PASS no original due delivery on a manually invoked rollover');
 }
 const missing=!deferred&&(mode.endsWith('-source-missing')||mode.endsWith('-flush-missing')),changed=mode.endsWith('-changed-paper');
 if(missing)delete current()._npcActionState.receipts[JSON.stringify([p().history[0].actionId,'execute'])];
 if(changed)p().versions[0].terms.text='这不是原来已签发送的邦交条文。';
 if(revoked){
   const position=c.TM.OfficeHolderState.position(current(),{organizationId:'fa',positionId:'local-seat'});
   assert(position?.pos);position.pos.enabled=false;
   assert(!B.authority(recipient(),{organizationId:'fa',actingPositionId:'local-seat'},'diplomacy.decide'));
 }
 let fail;
 if(mode.endsWith('-retry')){
   const tail=c._tmRunEndTurnDeterministicTail;
   const original=p().history[0].actionId;
   c._tmRunEndTurnDeterministicTail=async function(...args){
     await tail.apply(this,args);throw Error('fixed fixture temporary native month failure');
   };
   fail=await K.stepDay(current(),{silent:true,hasKey:false,fromTimer:true});
   c._tmRunEndTurnDeterministicTail=tail;
   assert(!fail.ok||!fail.monthlyRan);assert.equal(T.now(current()),30);
   assert.equal(current().turn,1);assert(!rows().length&&!due()&&!treaty());assert.equal(p().history[0].actionId,original);
 }
 const tick=await K.stepDay(current(),{silent:true,hasKey:false});
 assert(tick.ok&&tick.monthlyRan,JSON.stringify(tick));assert.equal(T.now(current()),30);assert.equal(current().turn,2);
 if(missing||copied||revoked||changed){
   assert.equal(m().deliveredTurn,null);assert(!rows().length&&!due()&&!treaty());
   if(flush)return checkNativeDiplomaticFlush(c,mode,read,unexpected,id,old,terms);
   assert.equal(unexpected(),0);
   return console.log('PASS unsupported origin or current recipient not silently delivered by native month',mode);
 }
 assert.equal(m().deliveredTurn,2,'the real native month hands off the due canonical diplomatic document without a model call');
 assert.equal(due()?.version,1);assert(due().needsResponse);assert.equal(rows().length,1);
 assert.equal(p().history.length,1);assert.equal(p().decisions.length,1);assert(!treaty());
 const message=m().id;
 assert(await c.SaveManager.saveToSlot(0,'实递未答外交原件'));
 assert(await c.SaveManager.loadFromSlot(0));
 assert.equal(m().id,message);assert.equal(m().deliveredTurn,2);assert.equal(rows().length,1);assert(!treaty());
 // Same NewUI pending list, not a synthetic view of the delivery queue.
 const A=vm.runInContext('(function(bus){'+src('ui/adapter/audience.js')+';return {roster,openQueue,session,envoy};})',c)({on:no,emit:no});
 const list=A.roster().pending;
 assert(list.some(row=>row.reason.includes(terms)&&row.envoy&&row.faction==='乙方'));
 if(playingAudience||deferred){
   const actualOpen=c.document.body.appendChild.bind(c.document.body),byId=c.document.getElementById.bind(c.document);
   const originals=new Map();
   c.document.body.appendChild=el=>{
     if(el.id==='wendui-modal'){
       originals.set(el.id,el);
       const remove=el.remove?.bind(el);
       el.remove=()=>{originals.delete(el.id);remove?.();};
     }
     return actualOpen(el);
   };
   c.document.getElementById=id=>originals.get(id)||byId(id);
   c.MutationObserver=class {observe(){} disconnect(){}};
 }
 if(deferred){
   const firstQ=rows()[0]._qid;
   current()._energy=80;assert(A.openQueue(firstQ));
   const oldButton=A.session().diplomaticSelection;assert(oldButton);
   A.envoy('temporize',oldButton);c.closeWenduiModal();
   const postponed=p().history.at(-1),postponedId=postponed.actionId;
   const originalFirst=p().history[0].actionId;
   assert.equal(postponed.kind,'defer');assert.equal(p().nextTurn,3);assert(!due()?.needsResponse&&!rows().length&&!treaty());
   assert(await c.SaveManager.saveToSlot(0,'真实羁縻原案次月候议'));
   assert(await c.SaveManager.loadFromSlot(0));
   assert(await c.SaveManager.saveToSlot(0,'同槽再次保存原延期'));
   assert(await c.SaveManager.loadFromSlot(0));
   assert.equal(p().history.at(-1).actionId,postponedId);assert(!rows().length);
   const badReceipt=mode.endsWith('-source-missing'),copy=mode.endsWith('-copied'),office=mode.endsWith('-recipient-left');
   if(badReceipt)delete current()._npcActionState.receipts[JSON.stringify([postponedId,'execute'])];
   if(office){
     const a=c.TM.OfficeHolderState.position(current(),{organizationId:'fa',positionId:'local-seat'});
     a.pos.enabled=false;
   }
   if(copy){
     const [,slot]=await read(),file=JSON.stringify({gameState:slot.gameState});
     c.FileReader=class{readAsText(){this.onload({target:{result:file}});}};
     assert(await c.SaveManager.importSave({},2));assert(await c.SaveManager.loadFromSlot(2));
   }
   for(let day=31;day<60;day++){
     assert((await K.stepDay(current(),{silent:true,hasKey:false})).ok,'ordinary day '+day);
     assert.equal(T.now(current()),day);assert(!rows().length&&!treaty());
   }
   if(mode.endsWith('-retry')){
     const before=p().history.length;
     const denied=D.recordPlayerResponse({id:'fb'},{id,proposalVersion:1,outcome:'accepted'});
     assert.equal(denied.outcome,'blocked');assert(!treaty()&&p().history.length===before);
     const tail=c._tmRunEndTurnDeterministicTail;
     c._tmRunEndTurnDeterministicTail=async function(...args){
       await tail.apply(this,args);throw Error('temporary offline failure at the deferred document month boundary');
     };
     const failed=await K.stepDay(current(),{silent:true,hasKey:false,fromTimer:true});
     c._tmRunEndTurnDeterministicTail=tail;
     assert(!failed.ok||!failed.monthlyRan);assert.equal(T.now(current()),60);assert.equal(current().turn,2);
     assert(!rows().length&&!due().needsResponse&&!treaty());assert.equal(p().history.at(-1).actionId,postponedId);
   }
   const boundary=await K.stepDay(current(),{silent:true,hasKey:false});
   assert(boundary.ok&&boundary.monthlyRan);assert.equal(T.now(current()),60);assert.equal(current().turn,3);
   assert.equal(m().id,message);assert.equal(m().deliveredTurn,2);assert.equal(p().messages.length,1);
   assert.equal(p().history[0].actionId,originalFirst);assert.equal(p().history.at(-1).actionId,postponedId);
   assert.equal(p().decisions.length,1);assert(!treaty());
   if(badReceipt||office||copy){
     assert(!rows().length&&!due().needsResponse);assert.equal(unexpected(),0);
     return console.log('PASS missing proof, lost office or copied original does not gain a new response window',mode);
   }
   assert.equal(rows().length,1,'ordinary next native month must re-present the same genuinely postponed document');
   assert(due().needsResponse);assert.notEqual(A.roster().pending[0]?.qid,firstQ);
   assert(await c.SaveManager.saveToSlot(0,'同号第二次具名呈议'));assert(await c.SaveManager.loadFromSlot(0));
   current()._energy=80;assert(A.openQueue(A.roster().pending[0].qid));
   A.envoy('accept',oldButton);assert(!treaty()&&rows().length===1);
   if(mode.endsWith('-twice')){
     A.envoy('temporize',A.session().diplomaticSelection);c.closeWenduiModal();
     const secondDefer=p().history.at(-1);
     assert.equal(secondDefer.kind,'defer');assert.notEqual(secondDefer.actionId,postponedId);assert.equal(p().nextTurn,4);
     for(let day=61;day<=90;day++){
       assert((await K.stepDay(current(),{silent:true,hasKey:false})).ok,'ordinary day '+day);
       assert.equal(T.now(current()),day);if(day<90)assert(!rows().length);
     }
     assert.equal(rows().length,1);assert.equal(m().deliveredTurn,2);assert.equal(p().messages.length,1);
     assert.equal(p().history.filter(x=>x.kind==='defer').length,2);
     current()._energy=80;assert(A.openQueue(A.roster().pending[0].qid));
   }
   if(mode.includes('-notice-two-reject-')){
     A.envoy('reject',A.session().diplomaticSelection);c.closeWenduiModal();
     return require('./lib-referee-native-diplomatic-rejection').verify(c,mode,
       {read,unexpected,id,p,author,org,treaty,sealPair:sealDiplomaticPair});
   }
   if(mode.endsWith('-notice-two-author-left'))
     c.TM.OfficeHolderState.position(current(),{organizationId:'fb',positionId:'external-seat'}).pos.enabled=false;
   A.envoy('accept',A.session().diplomaticSelection);c.closeWenduiModal();
   assert(treaty()&&p().decisions.length===2&&!rows().length);
   assert(await c.SaveManager.saveToSlot(0,'真重议亲署同号原约'));assert(await c.SaveManager.loadFromSlot(0));
   assert.equal(current().treaties.filter(x=>x.proposalId===id).length,1);
   assert((await K.stepDay(current(),{silent:true,hasKey:false})).ok);
   assert(!rows().length);assert.equal(unexpected(),0);
   if(mode.includes('-notice'))
     return checkNativeDiplomaticNotice(c,mode,read,unexpected,{id,author,p,org,treaty});
   return console.log('PASS actual NewUI defers and later signs exactly one reconsidered original, without redelivery',mode);
 }
 if(playingAudience){
   const secondRow=()=>c.GM._pendingAudiences?.find(q=>q._factionProposalId===second);
   const own=()=>rows()[0],other=()=>D.get(second),q0=own()._qid,q1=secondRow()._qid;
   assert(q0&&q1&&q0!==q1&&own().name===secondRow().name);
   current()._energy=0;
   assert.equal(A.openQueue(q0),false,'real insufficient energy prevents the actual audience from opening');
   assert.equal(own()?._qid,q0,'opening without enough energy must not destroy the real delivered original');
   assert.equal(secondRow()?._qid,q1);assert(!treaty()&&p().decisions.length===1);
   current()._energy=80;
   assert(A.openQueue(q0),'real audience opens after restoring the ordinary energy point balance');
   assert(A.session()?.mission.includes(terms)&&!A.session()?.mission.includes(alternate));
   const oldButton=A.session().diplomaticSelection;assert(oldButton);
   assert.equal(A.openQueue(q1),false,'same envoy must exit the selected paper before opening a different original');
   assert(A.session()?.mission.includes(terms)&&!A.session()?.mission.includes(alternate));
   c.closeWenduiModal();
   assert.equal(own()?._qid,q0,'leaving without a decision must preserve precisely this original');
   assert.equal(secondRow()?._qid,q1,'leaving must not erase the other authoritatively delivered same-name envoy');
   assert(A.openQueue(q1));A.envoy('accept',oldButton);
   assert(!treaty()&&other().decisions.length===1,'real old NewUI button scope must not sign a different active original');
   c.closeWenduiModal();
   assert(A.openQueue(q0));
   if(mode.endsWith('-recipient-left')){
     const a=c.TM.OfficeHolderState.position(current(),{organizationId:'fa',positionId:'local-seat'});
     a.pos.enabled=false;A.envoy('accept');
     assert.equal(A.session()?.mission,'','a seat no longer entitled cannot continue reading the original mission');
     assert(!treaty());assert.equal(p().decisions.length,1);
     assert.equal(own()?._qid,q0);assert.equal(secondRow()?._qid,q1);
     return console.log('PASS a stale original diplomatic decision cannot sign after actual office is lost');
   }
   if(mode.endsWith('-notice-two-reject-direct')){
     A.envoy('reject',A.session().diplomaticSelection);c.closeWenduiModal();
     assert.equal(secondRow()?._qid,q1,'refusing this original leaves the other original undisturbed');
     return require('./lib-referee-native-diplomatic-rejection').verify(c,mode,
       {read,unexpected,id,p,author,org,treaty,sealPair:sealDiplomaticPair});
   }
   A.envoy('accept');assert(treaty(),'actual existing envoy action records the authorized bilateral signature');
   assert.equal(p().decisions.length,2);assert.equal(other().decisions.length,1);
   assert.equal(own(),undefined);assert.equal(secondRow()?._qid,q1);
   assert.equal(current().treaties.filter(t=>t.proposalId===id).length,1);
   A.envoy('accept');
   assert.equal(current().treaties.filter(t=>t.proposalId===id).length,1);
   assert.equal(unexpected(),0);
   return console.log('PASS real NewUI keeps undecided documents and signs exactly the selected original once');
 }
 assert((await K.stepDay(current(),{silent:true,hasKey:false})).ok);
 assert.equal(rows().length,1);assert.equal(p().decisions.length,1);assert(!treaty());assert.equal(unexpected(),0);
 assert((await read())[1].gameState.GM.facs.some(f=>f._incomingProposals?.some(p=>p.id===id)));
 return console.log('PASS authentic peaceful diplomatic letter arrives once through the actual month and ordinary NewUI',mode);
}
async function sealDiplomaticPair(c,read,check){
 const scheduled=await c.requestBackgroundAutosave({reason:'ordinary-diplomatic-world',expectedTurn:c.GM.turn,immediate:true});
 assert(scheduled.scheduled,JSON.stringify(scheduled));
 const result=await c._tmAwaitBackgroundAutosaves();
 assert(result.ok,JSON.stringify(result));
 const pair=(await read()).slice(0,2);
 assert(pair.every(slot=>slot?.gameState?.GM?.turn===c.GM.turn));
 for(const slot of pair)check(slot.gameState.GM);
 assert.deepEqual(pair[0].gameState,pair[1].gameState);
}
async function checkNativeDiplomaticFlush(c,mode,read,unexpected,id,old,terms){
 const {FactionDiplomacy:D,PoliticalActions:B}=c.TM,org=B.resolve('organization',{id:'fb'});
 const A=vm.runInContext('(function(bus){'+src('ui/adapter/audience.js')+';return {roster};})',c)({on:no,emit:no});
 const sealed=()=>D.get(id),legacy=()=>D.get(old);
 assert.equal(c.GM.turn,2);
 assert.equal(sealed().messages[0].deliveredTurn,null);assert.equal(legacy().messages[0].deliveredTurn,null);
 const posted=D.recordProposals(org,[{type:'alliance',toFactionId:'fa',recipientId:'player',terms:'真实随后另发的普通盟书。'}],c.GM.turn,
   {binding:B.bind(org,'diplomatic-author',{actingPositionId:'external-seat',sourceId:'subsequent-ordinary-diplomatic-send'})});
 assert.equal(posted.recorded,1,JSON.stringify(posted));
 assert.equal(D.get(posted.results[0].proposalId).messages[0].deliveredTurn,null,'new paper still has its actual own route');
 assert.equal(sealed().messages[0].deliveredTurn,null,'a subsequent actual ordinary send must not deliver the protected older paper');
 assert.equal(legacy().messages[0].deliveredTurn,2,'ordinary unmarked older paper still uses the ordinary advance route');
 assert(!A.roster().pending.some(q=>q.reason.includes(terms)));
 assert(A.roster().pending.some(q=>q.reason.includes('普通旧式同盟来函')));
 await sealDiplomaticPair(c,read,g=>{
   const archive=g.facs.find(f=>f.id==='fa')._incomingProposals;
   assert.equal(archive.find(p=>p.id===id).messages[0].deliveredTurn,null);
   assert.equal(archive.find(p=>p.id===old).messages[0].deliveredTurn,2);
   assert(!g._pendingAudiences.some(q=>q._factionProposalId===id));
 });
 assert(await c.SaveManager.loadFromSlot(0));D.advance();
 assert.equal(sealed().messages[0].deliveredTurn,null);assert.equal(legacy().messages[0].deliveredTurn,2);
 assert(!A.roster().pending.some(q=>q.reason.includes(terms)));assert.equal(unexpected(),0);
 return console.log('PASS a genuine ordinary send advances the legacy original only, including actual paired saves and reopen',mode);
}
async function checkNativeDiplomaticNotice(c,mode,read,unexpected,{id,author,p,org,treaty}){
 const {FactionDiplomacy:D,Clock:K,SimTime:T}=c.TM,actual=()=>c.GM;
 const returned=()=>p().messages.find(r=>r.kind==='effective'),seen=()=>D.inputView(author(),org('fb')).find(x=>x.id===id);
 const packet=returned(),seal=treaty(),end=p().history.at(-1);
 const source=packet?.id,original=seal?.id,action=end.actionId;
 const notes=()=>[...(author()._memory||[]),...(author()._memArchive||[])].filter(n=>n.sourceId===source);
 assert.equal(packet?.toId,author().id,'the actual signed return must address the named author, not another eligible representative');
 assert(packet.fromId==='player'&&packet.deliveryTurn===4);
 assert.equal(T.now(actual()),61);assert.equal(packet.deliveredTurn,null);
 assert.equal(seen().status,'in_transit');assert(!notes().length);
 const lost=mode.endsWith('-notice-receipt-lost'),left=mode.endsWith('-notice-office')||mode.endsWith('-notice-two-author-left'),
   another=mode.includes('-notice-two-'),
   copy=mode.endsWith('-notice-copy'),expired=mode.endsWith('-notice-expired'),changed=mode.endsWith('-notice-altered'),
   bad=lost||left||copy||expired||changed;
 if(lost)delete actual()._npcActionState.receipts[JSON.stringify([action,'execute'])];
 if(changed)treaty().terms.text='旧档里另一份文字，不是同时双签的那一份。';
 if(mode.endsWith('-notice-office'))c.TM.OfficeHolderState.position(actual(),{organizationId:'fb',positionId:'external-seat'}).pos.enabled=false;
 if(copy){
   const [,slot]=await read(),file=JSON.stringify({gameState:slot.gameState});
   c.FileReader=class{readAsText(){this.onload({target:{result:file}});}};
   assert(await c.SaveManager.importSave({},2));assert(await c.SaveManager.loadFromSlot(2));
   assert(!p()._nativeFirstDiplomaticProposal);
 }
 for(let day=T.now(actual())+1;day<90;day++){
   assert((await K.stepDay(actual(),{silent:true,hasKey:false})).ok,'original notice travel day '+day);
   assert.equal(T.now(actual()),day);assert.equal(returned().deliveredTurn,null);
   assert.equal(seen().status,'in_transit');assert(!notes().length);
 }
 if(mode.endsWith('-notice-retry')){
   const tail=c._tmRunEndTurnDeterministicTail;
   c._tmRunEndTurnDeterministicTail=async function(...args){
     await tail.apply(this,args);throw Error('fixed temporary original notice settlement failure');
   };
   const failed=await K.stepDay(actual(),{silent:true,hasKey:false,fromTimer:true});
   c._tmRunEndTurnDeterministicTail=tail;
   assert(!failed.ok||!failed.monthlyRan);assert.equal(T.now(actual()),90);assert.equal(actual().turn,3);
   assert.equal(returned().deliveredTurn,null);assert.equal(seen().status,'in_transit');assert(!notes().length);
 }
 const month=await K.stepDay(actual(),{silent:true,hasKey:false});
 assert(month.ok&&month.monthlyRan);assert.equal(T.now(actual()),90);assert.equal(actual().turn,4);
 assert.equal(treaty().id,original);assert.equal(treaty().sourceActionId,action);
 assert.equal(p().decisions.length,2);assert.equal(p().history.filter(e=>e.kind==='effective').length,1);
 assert.equal(actual().treaties.filter(x=>x.proposalId===id).length,1);
 assert.equal(returned().id,source);assert(!actual()._pendingAudiences?.some(q=>q._diplomacyMessageId===source));
 if(another){
   const other=actual().chars.find(ch=>ch.id==='a-second-envoy');
   assert(!p().knownState[other.id]&&!(other._memory||[]).some(m=>m.sourceId===source));
   await sealDiplomaticPair(c,read,g=>{
     const original=g.facs.find(f=>f.id==='fa')._incomingProposals.find(p=>p.id===id);
     assert.equal(original.messages[1].toId,author().id);
     assert.equal(original.messages[1].deliveredTurn,bad?null:4);
     assert.equal(g.treaties.filter(t=>t.proposalId===id).length,1);
     assert(!original.knownState[other.id]);
   });
 }
 if(bad){
   assert.equal(returned().deliveredTurn,null);assert.notEqual(seen().status,'accepted');assert(!notes().length);
   if(expired)assert(!c.TreatySystem.isActive(treaty(),actual()));
   D.advance();assert.equal(returned().deliveredTurn,null,'legacy delivery cannot turn an unverified original into a notice');
   assert.equal(unexpected(),0);
   return console.log('PASS only a valid original same-seat and still-effective notice can arrive',mode);
 }
 assert.equal(returned().deliveredTurn,4,'real next month supplies the already signed original fact to the receiving NPC');
 assert.equal(seen().status,'accepted');assert.equal(notes().length,1);
 assert.match(notes()[0].event,/原互不侵犯约生效回告/);assert(!notes()[0].event.includes(p().terms));
 assert(notes()[0].sourceRefs.some(ref=>ref.id===source&&ref.proposalId===id));
 assert(await c.SaveManager.saveToSlot(0,'双签原约具名回告已达'));assert(await c.SaveManager.loadFromSlot(0));
 assert.equal(returned().deliveredTurn,4);assert.equal(seen().status,'accepted');assert.equal(notes().length,1);
 assert((await K.stepDay(actual(),{silent:true,hasKey:false})).ok);
 D.advance();assert.equal(notes().length,1);assert.equal(actual().treaties.filter(x=>x.proposalId===id).length,1);
 assert.equal(unexpected(),0);
 return console.log('PASS genuine next month reports one already effective agreement to the original named NPC',mode);
}
async function run(mode){
 const disk=fixture({promptWriteReads:true}),snapshotDisk=fixture();
 const indexedDB={open:(name,...args)=>(name==='tianming_db'?disk:snapshotDisk).c.indexedDB.open(name,...args)};
 const c=start.loadGame(null,{indexedDB,localStorage:disk.c.localStorage});
 const arcTimers=[];
 if(mode.startsWith('arcs-day-')){
   const timer=c.setTimeout;
   c.setTimeout=(fn,ms,...args)=>{
     if([2000,10000].includes(ms)&&String(fn).includes('_arcWorldCurrent(lease)')){
       arcTimers.push(()=>fn(...args));return -arcTimers.length;
     }
     return timer(fn,ms,...args);
   };
   c.requestIdleCallback=cb=>cb();
 }
 const ids=['autosave','slot_0','pre_endturn'], db=c.TM_SaveDB;
 const occupied={primary:'slot_0',mirror:'autosave',recovery:'pre_endturn'}[mode];
 await db.open();
 await disk.api.open(); // separate native page, before inserting any fixture contents
 if(occupied)disk.seed(occupied,4);
 const read=()=>Promise.all(ids.map(id=>db.load(id)));
 const before=await read();
 const mixedTax=mode.startsWith('tax-with-local-verdict-');
 const school=mode.startsWith('school-'),caravan=mode.startsWith('school-caravan-'),project=caravan?'native-caravan':'native-school',
   publicName=caravan?'本方在办商队':'本方在办义学',privateName='不公开的另册义学';
 c.TMOfficialScenarioLoader=null;
 Object.assign(c,{Headers,AbortController,performance,Audio:class{play(){return Promise.resolve();}pause(){}addEventListener(){}removeEventListener(){}}});
 c.P.ai={key:'',url:'',model:''};
 let wires=0,unexpected=0,fixtureError;const outOfScope=[];
 // The old renderer checks optional on-device recall assets on rollback.
 // Mark only these static resources missing in the fake origin; no asset
 // download, model initialization or off-origin fallback is used.
 const knownStatic=new Set(['onnx-community/Qwen3-Embedding-0.6B-ONNX','Xenova/bge-base-zh-v1.5','Xenova/bge-small-zh-v1.5']
   .map(name=>'http://localhost/vendor/models/'+name+'/config.json'));
 function offlineAsset(url,req){
   if(!knownStatic.has(String(url))||!['GET','HEAD'].includes(req?.method||'GET')||
      req?.body!=null||new Headers(req?.headers).has('authorization'))return null;
   return new Response(null,{status:404});
 }
 c.fetch=async(url,req)=>{
   const asset=offlineAsset(url,req);if(asset)return asset;
   unexpected++;throw Error('No outward requests during first title fixture');
 };
 const gameOffice=mode.startsWith('game-appointment-')?require('./lib-referee-game-appointment'):null;
 const monthGrant=mode.startsWith('grant-next-month-'),legacyRegion=mode.startsWith('grant-next-month-legacy-');
 const salary=mode.startsWith('salary-native-')?authoredCivilSalary():null;
 const central=mode.startsWith('central-month-')?authoredCentralMonth():null;
 const officialTax=mode.startsWith('official-tax-')?authoredCentralMonth(true):null;
 const openingCourt=mode.startsWith('song-opening-court-');
 const historyReference=mode.startsWith('song-reference-');
 const song=mode.startsWith('song-native-')||openingCourt||historyReference?authoredSongCouncil(openingCourt,historyReference):null;
 const mint=mode.startsWith('mint-native-')?authoredTangCurrency():null;
 const journey=mode.startsWith('song-journey-')?authoredSongJourney():null;
 const privateDelivery=mode.startsWith('tang-only-letter-')?authoredTangReply():null;
 if(song||mint||journey||privateDelivery)c.P.scenarios=c.P.scenarios.filter(row=>row.id!==(song||mint||journey||privateDelivery).id);
 const denomination=/^(grant-day-|grant-next-month-|granary-start-|granary-finish-)/.test(mode)?{
   money:/copper|geography|unitless|alternate|silver-omitted|native-cost/.test(mode)&&!mode.includes('late-copper')?'贯':'两',
   grain:'石',cloth:'匹'
 }:null;
 if(monthGrant||salary)vm.runInContext('Math.random=()=>0.92',c);
 c.P.scenarios.push({id:sid,name:title,
   ...(monthGrant&&!legacyRegion?{fiscalConfig:{accounting:{schema:'tm-fiscal-ledger/2',daysPerMonth:30,daysPerYear:360},
     unit:denomination,fixedExpense:{includeNamedOfficeSalaries:false}}}:denomination?{fiscalConfig:{unit:denomination}}:{}),
   opening:'原卷只给一名本位和一方小国，这一段纯为本地原入口夹具，不含真实玩家材料。',
   time:{year:1000,startMonth:1,startDay:1,daysPerTurn:30},isFullyDetailed:true,aiAutoEnrich:false,keju:{tiers:[]},
   playerInfo:{characterId:'player',characterName:'本位',factionName:'甲方',factionId:'fa'},
   characters:[{id:'player',name:'本位',isPlayer:true,faction:'甲方',factionId:'fa',alive:true},
     ...((mixedTax||mode.startsWith('rejection-day-')||mode.startsWith('appoint-day-'))?[{id:'day-memorial-author',name:'本地陈疏者',faction:'甲方',
       factionId:'fa',alive:true,loyalty:60,stress:5}]:[]),...(gameOffice?.roster??[])],
   factions:[{id:'fa',name:'甲方',isPlayer:true,leader:'本位',leaderId:'player'},
     ...(mode==='appoint-day-allegiance-positive'?[{id:'fb-office-transfer',name:'乙方',isPlayer:false}]:[])],
   ...(gameOffice?{officeTree:gameOffice.offices(),publicTreasuryConfig:{schema:'tm-public-treasury/2',accounts:[
     {id:'guoku',kind:'physical',factionId:'fa',source:{kind:'guoku',id:'guoku'}}]}}:{}),
   ...(mode.startsWith('diplomatic-native-')?diplomaticNativePocket(mode):{}),...(salary||{}),...(central||{}),...(song||{}),...(officialTax||{}),...(mint||{}),...(journey||{}),...(privateDelivery||{})});
 await openFirstTitle(c);
 const g=c.GM,K=c.TM.Clock,T=c.TM.SimTime;
 if(denomination)assert.equal(g.guoku.unit.money,denomination.money);
 assert.equal(g.sid,song?.id||mint?.id||journey?.id||privateDelivery?.id||sid);assert.equal(g._tmTurnTiming,undefined);
 assert.deepEqual([g.turn,T.now(g),g.clock.enabled],[1,0,true]);
 assert.deepEqual(await read(),before,'the actual ordinary title must not put anything before consent');
 assert.equal(c.SaveManager.configuredPhysicalParent(g),null);
 if(mode.startsWith('diplomatic-native-'))return nativeDiplomaticArrival(c,mode,read,()=>unexpected);
 if((mode==='office-arrival-full'||mode==='office-arrival-traditional'||mode.startsWith('office-arrival-possessed'))||mode.startsWith('office-intake-')||mode.startsWith('office-return-')||mode.startsWith('office-pay-')){await fullNativeOfficeArrival(c,mode);assert.equal(unexpected,0,JSON.stringify(outOfScope));assert.equal(wires,0);return;}
 const reviewRead=mode.startsWith('review-read-'),mixedReview=mode.startsWith('review-read-mixed-'),
   reviewGate=mode.startsWith('review-gate-'),retention=mode.startsWith('review-gate-retention');
 const sealBeforeAging=mode==='review-gate-retention',agedFresh=mode==='review-gate-retention-fresh';
 let review;
 if(mode.startsWith('review-')){
   review=await ordinaryCaseReview(c,mode);assert.equal(unexpected,0,JSON.stringify(outOfScope));
   if(!reviewGate&&!reviewRead)return;
 }
 if(retention){
   assert.equal(g.timeline.history.length,1);assert.equal(g.timeline.pendingReview.length,1);
   if(mode==='review-gate-retention-orphan')g.timeline.history=[]; // unknown, already-orphaned historical archive shape
   await nativeArrivalBatch(c,199,0);
   assert.equal(g.timeline.history.length,mode==='review-gate-retention-orphan'?199:200);
   assert.equal(g.timeline.pendingReview[0],review.pending,'until native history ages out, the original shadow is retained');
   if(!sealBeforeAging){
     await nativeArrivalBatch(c,1,199);
     assert.equal(g.timeline.history.length,200);assert(!g.timeline.history.some(row=>row.id===review.id));
     assert(g.timeline.history.every(row=>row.id.startsWith('fixture-arrival-')));
     if(!agedFresh)assert.equal(g.timeline.pendingReview[0],review.pending,'unknown/overdue shadow is not retired');
   }
 }else if(reviewGate&&mode==='review-gate-mixed')assert((await K.stepDay(g,{silent:true})).ok);
 else if(!reviewGate&&!reviewRead)assert((await K.stepDay(g,{silent:true})).ok);
 const lateTax=mode==='official-tax-actual-month-partial';
 if(lateTax)for(let day=2;day<=20;day++)assert((await K.stepDay(g,{silent:true,hasKey:false})).ok);
 const initial=lateTax?20:retention?(sealBeforeAging?6:7):reviewGate||reviewRead?(mode==='review-gate-mixed'?6:5):1;
 assert.deepEqual([g.turn,T.now(g),g.clock.lastInferenceDay,g.clock.inferenceSeq],[1,initial,0,0]);
 assert(c.TM.Referee.Pending.playerSeat(g));
 if(!reviewGate&&!reviewRead)assert.equal(c.TM.Referee.Intake.dayHasSignals(g),false);
 if(school)seedSchools(c,g,project,publicName,privateName,mode);
 const rejection=mixedTax||mode.startsWith('rejection-day-')?await signNativeLocalRejection(c,mode):null;
 const appointment=mode.startsWith('appoint-day-')?publishNativeCivilAppointment(c,mode):null;
 const mixed=mode.startsWith('granary-finish-joint-'),finishing=mode.startsWith('granary-finish-'),
   newGranary=finishing||mode.startsWith('granary-start-')?publishNativeGranaryStart(c,mixed?'granary-start-one-month':finishing?'granary-start-positive':mode):null;
 const quota=mode.startsWith('quota-day-')?publishDayQuota(c,mode):null;
 const grant=mode.startsWith('grant-day-')?publishDayRelief(c,mode):null;
 if(monthGrant)seedDayRelief(c,!legacyRegion);
 const granary=mode.startsWith('granary-')&&!newGranary?await publishGranaryDefer(c,mode):null;
 const tax=mode.startsWith('tax-')?await publishLandRelief(c,mode==='tax-with-local-verdict-extra'?'tax-extra':mode):null;
 const market=mode.startsWith('market-')?await publishSpringMarket(c,mode):null;
 const stateBoardMode=mode.includes('-state-board-'),threadMode=mode.startsWith('grant-day-thread-');
 if(threadMode)g._foreshadows=[{turn:1,text:'旧卷普通伏笔，不受裁判留查替换。'}];
 if(stateBoardMode)g._stateBoard=mode.endsWith('-legacy-shaped')?'不可覆盖的旧状态摘要':
   {turn:1,mood:'旧卷当面情形',open_loops:['旧卷的一项普通记录']};
 Object.assign(c.P.ai,{key:'fixture-not-a-key',url:'https://offline.invalid/v1',model:'fixture'});
 c.localStorage.setItem('tm_api',JSON.stringify(c.P.ai));
 assert(c.TM.AIConversation.bindPrimary(),'the real primary binding owns only the unit fixture');
 await until(()=>!/正在核对新局原档架/.test(c.TM.Referee.Turn.configuredRequest(()=>true).reason??''),'opening shelf read did not settle');
 let judge,observeCivilWire,closeoutCalls=0,closeoutPrompts=0;
 c.fetch=async (url,req)=>{
   const asset=offlineAsset(url,req);if(asset)return asset;
   if(String(url)!=='https://offline.invalid/v1/chat/completions'||req?.redirect!=='error'){
     unexpected++;outOfScope.push({resource:String(url),redirect:req?.redirect,where:new Error().stack.split('\n').slice(2,7)});throw Error('not the fixed local transport');
   }
   wires++;
   const b=JSON.parse(req.body),wire=JSON.stringify(b);
   const override=observeCivilWire?.(b,wire);if(override)return override;
   assert(!wire.includes(privateName), 'a private original never leaves the game');
   if(reviewGate)assert(!wire.includes(review.id)&&!wire.includes(review.notice.text)&&!wire.includes('待决弹章复核排期'));
   if(reviewRead)assert(!wire.includes(review.original.evidence)&&!wire.includes(review.id)&&!wire.includes('player-day-case-review:'));
   if(rejection)assert(!wire.includes(rejection.body)&&!wire.includes(rejection.reply)&&!wire.includes(rejection.first)&&!wire.includes('本地陈疏者'));
   const ms=b.messages.filter(m=>m.role!=='system');
   const tools=(b.tools||[]).map(t=>t.function||t);
   // Existing project fixtures already drive their own (including malformed)
   // closeouts. The other fixed replies use real tool receipts from this
   // wire, and can answer with both the last face and the separate closeout.
   const collective=tools.find(t=>t.name==='recordDayCloseout')&&!tools.some(t=>/^advanceDay(School|Caravan)$/.test(t.name));
   const toolFor=row=>ms.findLast(m=>m.tool_calls?.some(t=>t.id===row.tool_call_id))?.tool_calls.find(t=>t.id===row.tool_call_id);
   const last=ms.findLast(m=>m.role==='tool'&&(!collective||toolFor(m)?.function.name!=='recordDayCloseout'));
   const messages=[{role:'user',text:ms[0].content}];
   if(last){
     const call=toolFor(last);
     assert(call,'actual provider body must retain its corresponding call');
     messages.push({role:'tool',results:[{name:call.function.name,content:last.content}]});
   }
   const payload=!b.tools?.length&&JSON.parse(messages[0].text),ledger=payload?.ledger,field=ledger?.field;
   const stage=b.tools?.length?'referee-turn':payload?.method?'referee-lesson-check':field==='在办项目进度'?'referee-project-audit':
     field==='到期原提醒签收'?'referee-clock-review-audit':field==='原旨春市'?'referee-clock-market-audit':field==='原旨田赋免征'?'referee-clock-tax-audit':field==='义仓原案状态'?'referee-clock-granary-audit':field==='本期每科取士定额'?'referee-quota-audit':field==='原旨实拨赈银'?'referee-clock-relief-audit':field==='文职原任核册'?(ledger.arrivedDay!=null?'referee-clock-arrived-appointment-audit':'referee-clock-appointment-audit'):field==='原旨义仓开工'?'referee-clock-granary-start-audit':'referee-chronicle';
   let r;
   try {r=judge({messages,tools:collective?tools.filter(t=>t.name!=='recordDayCloseout'):tools},
     {id:stage,correction:b.messages.some(m=>m.role==='system'&&m.content.includes('【史官补编】'))});}
   catch(error){
     if(!mode.startsWith('review-read-mixed-')&&!mode.startsWith('grant-day-arrival-')&&!rejection&&!appointment&&!journey&&!newGranary&&!monthGrant)throw error;
     fixtureError??=error;
     return new Response('fixed fixture assertion failed',{status:400});
   }
   if(r instanceof Response)return r;
   const outgoing=r.assistant.toolCalls.slice();
   const reminder=collective&&ms.findLast(m=>m.role==='user'&&m.content.startsWith('【收工补交】'));
   if(reminder){
     closeoutPrompts++;
     const ref=reminder.content.match(/matter 为 (p\/\d+\/closeout\/day-note)，receipts 仅用本窗原案回执 (r[1-9]\d*)。/);
     assert(ref,'a receipt-only correction carries the current signed case ID without an additional original');
     if(mode==='official-tax-closeout-retry'){
       outgoing.push({id:'corrected-day-closeout-'+(++closeoutCalls),name:'recordDayCloseout',input:{matter:ref[1],receipts:[ref[2]]}});
     }else if(mode==='official-tax-closeout-repeat'){
       outgoing.push({id:'do-not-replay-tax',name:'applyDayLandTax',input:{matter:'p/1/fiscal/day-land-tax'}});
     }else if(mode.startsWith('official-tax-closeout-force')){
       if(mode.endsWith('-late'))c.GM.edicts.at(-1).public=false;
       outgoing.push({id:'explicit-receipt-only-'+(++closeoutCalls),name:'recordDayCloseout',
         input:{matter:ref[1],receipts:[mode.endsWith('-wrong')?'r999':ref[2]],disposition:'receipts-only'}});
     }
   }
   if(collective&&!reminder&&outgoing.some(t=>t.name==='closeMatter'&&/\/facet\/day-[0-4]$/.test(t.input?.matter||''))){
     const completed=ms.flatMap(row=>{
       if(row.role!=='tool')return [];
       const spec=toolFor(row)?.function,id=row.content.match(/^【回执 (r[1-9]\d*)/)?.[1];
       return spec&&id?[{name:spec.name,input:JSON.parse(spec.arguments),id}]:[];
     });
     const faces=completed.filter(x=>x.name==='closeMatter'&&/\/facet\/day-[0-4]$/.test(x.input?.matter||''));
     if(faces.length===4&&!/tax-closeout-(missing|retry|repeat|force(?:-wrong|-late|-canonical)?)$/.test(mode)){
       const originals=completed.filter(x=>/^(acknowledgeDayReview|deferDayGranary|applyDayLandTax|openDaySpringMarket|fundDayRelief|verifyDayCivilAppointment|startDayGranary|applyDayQuota)$/.test(x.name));
       const fields=tools.find(t=>t.name==='recordDayCloseout').parameters.properties,shape=fields.receipts;
       assert.equal(originals.length,shape.minItems,'the fixed lane can only cite real already received case receipts');
       const next=outgoing.find(t=>t.name==='closeMatter'),
         leaveOpen=threadMode||mode.startsWith('grant-day-open-')&&!mode.endsWith('-normal'),
         study=mode.startsWith('quota-day-study-')&&next.input.matter.startsWith('p/1/');
       if(study)assert.equal(fields.lesson?.enum?.[0],mode.endsWith('-zero')?undefined:'separate-quota-and-exam');
       const useBoard=stateBoardMode&&next.input.matter.startsWith('p/1/');
       if(useBoard)assert.deepEqual(fields.remember?.enum,['active-policy']);
       if(leaveOpen)assert.deepEqual(fields.followUp?.enum,['pending-relief'],'actual authorized closeout offers a typed pending transfer option');
       if(threadMode)assert.deepEqual(fields.remember?.enum,['open-thread']);
       outgoing.push({id:'day-closeout-'+(++closeoutCalls),name:'recordDayCloseout',
         input:{matter:next.input.matter.split('/facet/')[0]+'/closeout/day-note',
           receipts:mode==='official-tax-closeout-wrong'?[faces[0].id]:originals.map(x=>x.id),
           ...(leaveOpen?{followUp:'pending-relief'}:{}),
           ...(study&&!mode.endsWith('-zero')?{lesson:'separate-quota-and-exam'}:{}),
           ...(useBoard?{remember:'active-policy'}:threadMode?{remember:'open-thread'}:{}),
           ...(mode==='grant-day-open-receipts-only'||(useBoard||threadMode)&&mode.endsWith('-receipt-only')?{disposition:'receipts-only'}:{})}});
     }
   }
   const tool_calls=outgoing.map(e=>({id:e.id,type:'function',function:{name:e.name,arguments:JSON.stringify(e.input)}}));
   return new Response(JSON.stringify({choices:[{finish_reason:tool_calls.length?'tool_calls':'stop',message:{content:r.text,tool_calls}}]}),
     {status:200,headers:{'content-type':'application/json'}});
 };
 const clocks=row=>[row.gameState.GM.turn,row.gameState.GM._tmTime.currentDay,row.gameState.GM.clock.lastInferenceDay,row.gameState.GM.clock.inferenceSeq];
 const desk=openNormalDesk(c),open=()=>{
   desk.show();
   const show=desk.last();assert(desk.select(show,'联网裁判试办'));
   desk.click(show,'联网裁判试办');return desk.last();
 },label='确认联网试办本回合';
 if(gameOffice){
   c.__newui={game:{perspective:desk.perspective}};
   return gameOffice.verify({c,mode,makeDesk:()=>({open,confirm:sheet=>desk.click(sheet,label),notices:desk.notices}),
     reader:read,clock:clocks,initial:before,setJudge:fn=>judge=fn,requests:()=>unexpected});
 }
 if(mode.startsWith('world-action-')){
   c.__newui={game:{perspective:desk.perspective}};
   return require('./lib-referee-world-action').verify({c,mode,desk,open,label,reader:read,
     clock:clocks,setJudge:fn=>judge=fn,requests:()=>unexpected});
 }
 if(mode.startsWith('world-measure-')){
   const option='configured-referee-world-measures',core=mode==='world-measure-core',
     name=core?'国库':'河防巡验里程',key='裁判量·'+name,
     description='登记已巡河防的统一里程，初值只作本局约定。',base={name,description,unit:'里',min:0,max:400,value:15},
     wanted=mode!=='world-measure-default',badBounds=mode==='world-measure-invalid',
     invalid=badBounds||core,canonical=mode==='world-measure-canonical',
     write=mode.startsWith('world-measure-write-'),writeGood=mode==='world-measure-write-positive',
     writeWrong=mode==='world-measure-write-invalid',writeCanonical=mode==='world-measure-write-canonical';
   const start=JSON.stringify(g.vars),outside=G=>JSON.stringify([G.guoku,G.neitang,G.adminHierarchy,G._npcActionState,G.edicts]);
   const unchanged=outside(g),face=i=>['closeMatter',{matter:'p/1/facet/day-'+i,account:'本面只核日窗，不追加政务事实'}];
   const answer=(text,toolCalls=[])=>({ok:true,text,assistant:{role:'assistant',text,toolCalls}});
   function make(from,to,first,expected=15){
     const moves=first?[['readWorldMeasure',{name}],['declareWorldMeasure',badBounds?{...base,max:8}:base],
       ...(mode==='world-measure-positive'?[['declareWorldMeasure',{...base,value:27}]]:[]),
       ...Array.from({length:5},(_,i)=>face(i))]:[
         ...(writeWrong&&to===2?[['setWorldMeasure',{name,expected:15,value:22}]]:[]),
         ['readWorldMeasure',{name}],
         ...(write&&to===2?(writeWrong?[['setWorldMeasure',{name,expected:15,value:401}],['setWorldMeasure',{name,expected:14,value:28}]]:
           [['setWorldMeasure',{name,expected:15,value:28}],['setWorldMeasure',{name,expected:28,value:29}]]):[]),
         ...Array.from({length:5},(_,i)=>face(i))];
     let tick=0;
     return(packet,opts)=>{
       assert.equal(opts.id,'referee-turn');
       assert.deepEqual(packet.tools.map(x=>x.name),['closeMatter','readWorldMeasure','declareWorldMeasure',...(!first?['setWorldMeasure','defineWorldMeasureAction']:[])]);
       assert.match(packet.messages[0].text,new RegExp('日序 '+from+' 至 '+to));
       if(first&&tick===2){
         const receipt=packet.messages.at(-1)?.results?.[0];assert.equal(receipt?.name,'declareWorldMeasure');
         if(invalid){assert.match(receipt.content,/未落/);assert.equal(JSON.stringify(c.GM.vars),start);}
         else{assert.match(receipt.content,/已落.*河防巡验里程/s);assert.equal(c.GM.vars[key].value,15);}
       }
       if(first&&tick===3&&mode==='world-measure-positive'){
         assert.match(packet.messages.at(-1)?.results?.[0]?.content,/未落/);
         assert.equal(c.GM.vars[key].value,15);
       }
       if(!first&&tick>0){
         const actual=packet.messages.at(-1)?.results?.[0];
         if(actual?.name==='readWorldMeasure')assert.match(actual.content,new RegExp(name+'[\\s\\S]*'+expected+'[\\s\\S]*里'));
         if(actual?.name==='setWorldMeasure'){
           if(writeGood||writeCanonical){
             if(tick===2){assert.match(actual.content,/已落.*原值 15 里.*实订 28 里/s);assert.equal(c.GM.vars[key].value,28);}
             if(tick===3){assert.match(actual.content,/未落/);assert.equal(c.GM.vars[key].value,28);}
           }else{
             assert.match(actual.content,/未落/);assert.equal(c.GM.vars[key].value,15);
           }
         }
       }
       const next=moves.shift();
       return next?answer('',[{id:'published-world-measure-'+to+'-'+(++tick),name:next[0],input:next[1]}]):answer('按原日窗收束。');
     };
   }
   const consent=sheet=>{
     const toggle=pick(sheet.opts.content,n=>n?.props?.id===option);
     assert(toggle,'real configured NewUI offers this one-window in-game capability');
     assert(!toggle.props.checked,'unchanged ordinary default must not silently enable the write');
     if(wanted)toggle.props.onchange({target:{checked:true}});
   };
   c.__newui={game:{perspective:desk.perspective}};
   const first=open();assert(desk.select(first,label));
   consent(first);
   judge=wanted?make(0,1,true):configuredDayJudge(c,0,1,'',1);
   if(canonical){
     const save=db.saveManyAtomic;
     db.saveManyAtomic=function(...args){
       const G=args[0][0].gameState.GM;
       assert.equal(G.vars[key].value,15);G.vars[key].value++;return save.apply(this,args);
     };
   }
   await desk.click(first,label);
   const pair=await read();assert.equal(unexpected,0);
   if(canonical){assert.deepEqual(pair.slice(0,2),before.slice(0,2));assert(!c.GM.vars[key]);return console.log('PASS altered detached game measure cannot commit');}
   assert.deepEqual(clocks(pair[0]),[1,1,1,1]);assert.deepEqual(pair[0].gameState,pair[1].gameState);
   assert.equal(outside(c.GM),unchanged);
   if(!wanted||invalid){
     assert.equal(JSON.stringify(c.GM.vars),start);
     return console.log('PASS no new value without consent or valid limits, day still commits',mode);
   }
   const physical=pair[0].gameState.GM,orig=physical.vars[key];
   assert.equal(orig.value,15);assert.equal(orig._refereeMeasure.receipt,'r2');
   assert.equal(physical._aiMemory.at(-1)._refereeDayCloseout.receipt,orig._refereeMeasure.receipt);
   assert(desk.notices.some(([type,row])=>type==='kernel:toast'&&row.text.includes('已登记本局独立记量')));
   assert.deepEqual(JSON.parse(JSON.stringify(Object.fromEntries(Object.entries(physical.vars).filter(([k])=>k!==key)))),JSON.parse(start));
   assert(await c.SaveManager.loadFromSlot(0));
   const select=vm.runInContext('(function(){'+src('ui/adapter/select.js')+';return allVariables;})()',c);
   const row=select().runtime.find(x=>x.key===key);
   assert.deepEqual(JSON.parse(JSON.stringify(row)),{key,label:name,desc:description,value:15,unit:'里'});
   assert.equal(c._findVarByType('military'),null,'new river defense note is not a mapped legacy resource');
   assert((await K.stepDay(c.GM,{silent:true,hasKey:false})).ok);
   const second=open();consent(second);judge=make(1,2,false);
   if(writeCanonical){
     const save=db.saveManyAtomic;
     db.saveManyAtomic=function(...args){
       const G=args[0][0].gameState.GM;
       assert.equal(G.vars[key].value,28);G.vars[key]._refereeMeasureChange.before=16;
       return save.apply(this,args);
     };
   }
   await desk.click(second,label);
   const later=await read();
   assert.equal(unexpected,0);
   if(writeCanonical){
     assert.deepEqual(later.slice(0,2),pair.slice(0,2));
     assert.equal(c.GM.vars[key].value,15);assert(!c.GM.vars[key]._refereeMeasureChange);
     return console.log('PASS altered detached correction proof cannot commit');
   }
   assert.deepEqual(clocks(later[0]),[1,2,2,2]);assert.deepEqual(later[0].gameState,later[1].gameState);
   const value=writeGood?28:15;
   assert(await c.SaveManager.loadFromSlot(0));
   assert.equal(c.GM.vars[key].value,value);assert.deepEqual(c.GM.vars[key]._refereeMeasure,orig._refereeMeasure);
   const portable=c.TM.Referee.PublicHistory.portableWorld(later[0].gameState.GM);
   assert.equal(portable.vars[key].value,value);assert(!portable.vars[key]._refereeMeasure);assert(!portable.vars[key]._refereeMeasureChange);
   if(writeGood){
     const changed=c.GM.vars[key]._refereeMeasureChange;
     assert.equal(changed.before,15);assert.equal(changed.after,28);assert.equal(changed.day,2);assert.equal(changed.sequence,2);
     assert.equal(changed.receipt,later[0].gameState.GM._aiMemory.at(-1)._refereeDayCloseout.receipt);
     assert(desk.notices.some(([type,row])=>type==='kernel:toast'&&row.text.includes('已更订本局独立记量')));
     assert((await K.stepDay(c.GM,{silent:true,hasKey:false})).ok);
     const third=open();consent(third);judge=make(2,3,false,28);await desk.click(third,label);
     const reRead=await read();assert.deepEqual(clocks(reRead[0]),[1,3,3,3]);assert.deepEqual(reRead[0].gameState,reRead[1].gameState);
     assert.equal(reRead[0].gameState.GM.vars[key].value,28);
     assert.deepEqual(reRead[0].gameState.GM.vars[key]._refereeMeasureChange,later[0].gameState.GM.vars[key]._refereeMeasureChange);
     assert.equal(unexpected,0);
   }else assert(!c.GM.vars[key]._refereeMeasureChange);
   c.GM.vars['原时代收益对照']={value:100,min:0,max:200};
   c.triggerHistoricalEvent('golden_age','固定游戏夹具的原盛世入口');
   assert.equal(c.GM.vars['原时代收益对照'].value,110);
   assert.equal(c.GM.vars[key].value,value,'an ordinary real resource multiplier must not scale the declared register');
   const domain=c.TM.EdictEffects;
   assert.equal(domain.applyNumeric(c.GM,'vars.原时代收益对照.value',4,'delta','固定原普通数值入口').new,114);
   assert.equal(domain.applyNumeric(c.GM,'vars.'+key+'.value',8,'delta','不属于记量原确认').ok,false);
   const oldPaths=c.TM.AIChange.PathUtils;
   assert.equal(oldPaths.applyPathSet(c.GM,'vars.'+key+'.value',31,'仍走原纸').ok,false);
   assert.equal(oldPaths.applyPathDelta(c.GM,'vars.'+key+'.value',3,'仍走原纸').ok,false);
   assert.equal(oldPaths.applyPathDelta(c.GM,'vars.原时代收益对照.value',1,'仍走原纸').new,115);
   assert.equal(c.GM.vars[key].value,value);
   c.GM._varMapping={military:key};assert.notEqual(c._findVarByType('military'),key);
   return console.log('PASS ordinary opt-in declares a real in-game numeric register and the next original day reads it without other writes');
 }
 if(privateDelivery){
   const {stationery,text:paperText}=require('./smoke-referee-courier-original-link');
   const current=()=>c.GM,paper=()=>current().letters.find(x=>x.id==='tang21-letter-bai');
   const author=privateDelivery.characters[1].name,body='本地仅递原回书：拜读诗札，谨祝早安。',unrelated='普通遣使的单独夹具正文，不进仅递件。';
   c.__newui={game:{perspective:desk.perspective}};
   c.renderGameState=no;c.enterGame=no;
   const engineTimer=c.setTimeout,ui=stationery(c);
   c.setTimeout=engineTimer; // Keep authoritative save deadlines and the world clock unfaked.
   const button=label=>pick(ui.root,n=>n.tag?.startsWith('button')&&n.children.includes(label));
   const textarea=()=>pick(ui.root,n=>n.tag==='textarea.lt-ta');
   const at=d=>K.stepDay(current(),{silent:true,hasKey:false}).then(tick=>{
     assert(tick.ok);assert.equal(T.now(current()),d);ui.events.get('clock:day')?.(tick);return tick;
   });
   const mailPause=tick=>tick.pauseReasons.some(x=>x.kind==='interaction'&&x.detail==='new-letter');
   const noNotice=tick=>{assert.equal(tick.newMailArrived,false);assert(!mailPause(tick));};
   c.fetch=(url,req)=>{const asset=offlineAsset(url,req);if(asset)return asset;unexpected++;throw Error('No outward provider or asset used');};
   const asked=[];c.callAI=async(_system,prompt)=>{
     // Observe the actual legacy intermediate call without allowing fetch.
     const transcript=JSON.stringify([_system,prompt]);asked.push(transcript);
     return '旧普通函的本地固定回执。';
   };
   assert(Math.abs(c._ltRouteKm('京兆府·长安','河南府·洛阳')-327.178753)<0.001);
   const original=privateDelivery.openingLetters[0];
   assert.equal(paper().content,original.content);assert.equal(paper().status,'delivered');
   const legacy=mode==='tang-only-letter-legacy';
   if(legacy)c.P.conf.gameMode='strict_hist'; // Only the verified original's normal profile uses the native path.
   await ui.book.open(author);const respond=button('回书');assert(respond);
   respond.props.onclick();assert(button('遣使'));
   const only=button('只递回书，不求回函');
   assert.equal(!!only,!legacy,'the normal authored profile offers the explicit delivery-only choice');
   if(mode==='tang-only-letter-stale'||mode==='tang-only-letter-default-stale'){
     textarea().value=body;
     c.P.conf.gameMode='strict_hist';
     (mode==='tang-only-letter-stale'?only:button('遣使')).props.onclick();
     assert.equal(current().letters.length,1);assert(!paper()._playerReplied);assert.equal(textarea().value,body);
     assert.equal(asked.length+unexpected,0);
     return console.log('PASS old compose control cannot change clock or send options when authority changed');
   }
   textarea().value=body;textarea().props.oninput?.();
   const expectedReply=mode.startsWith('tang-only-letter-default');
   (legacy||expectedReply?button('遣使'):only).props.onclick();
   const id=current().letters.find(x=>x._replyingTo===original.id)?.id;
   const row=()=>current().letters.find(x=>x.id===id);
   assert(id&&row().fromId==='char-e75f49d9605e'&&row().toId==='char-4db0d950f314');
   assert.equal(row()._replyExpected,legacy||expectedReply);assert.equal(!!row()._nativeOnlyLetter,!legacy);
   assert.equal(row()._sentDay,1);assert.equal(row()._travelDays,12);assert.equal(row()._deliveryDay,13);
   assert.equal(row().status,'traveling');assert(paper()._playerReplied);
   if(!legacy){
     assert(!c._ltPlayerRoute(current()).action(row()));assert(!c._ltPlayerRoute(current()).readable(row()));
     assert(!c.getLocationPromptInjection().includes(body));
     assert(await c.SaveManager.saveToSlot(1));assert(await c.SaveManager.loadFromSlot(1));
     await ui.book.open(author);
     assert.equal(row().status,'traveling');assert.equal(row()._nativeOnlyLetter.id,id);
     const regular=ui.letters.send({targets:[author],content:unrelated,letterType:'personal',urgency:'normal',cipher:'none'});
     assert(regular.ok,'unrelated natural letter remains an ordinary letter');
     const own=pick(ui.root,n=>n.tag?.startsWith('button.lt-mi')&&paperText(n).includes(body));
     assert(own,'the actual old sidebar lists the authored reply');
     own.props.onclick();
   }
   const withoutLineage=mode==='tang-only-letter-missing-lineage';
   const twice=withoutLineage||mode==='tang-only-letter-multi-reopen'||mode==='tang-only-letter-portable';
   for(let d=2;d<=12;d++){
     assert.equal((await at(d)).onlyLetterArrived,0);
     if(twice&&d===4){
       const before=current()._timelineId,originalLine=row()._nativeOnlyLetter.timeline;
       assert.notEqual(before,originalLine);
       if(withoutLineage) {
         // A normal-looking old slot is readable even if this installation's
         // independently persisted intermediate ancestry has been lost.
         const key=current()._campaignId+':'+before;
         assert(snapshotDisk.rows('timeline_graph').delete(key));
       }
       assert(await c.SaveManager.saveToSlot(1));assert(await c.SaveManager.loadFromSlot(1));
       assert.equal(T.now(current()),4);assert.equal(row().content,body);assert.equal(row()._nativeOnlyLetter.timeline,originalLine);
       assert.equal(current()._parentTimelineId,before);
       await ui.book.open(author);
       const reopened=pick(ui.root,n=>n.tag?.startsWith('button.lt-mi')&&paperText(n).includes(body));
       assert(reopened);reopened.props.onclick();
       if(mode==='tang-only-letter-portable'){
         const raw=await c.TM_SaveDB.load('slot_1');
         let sentFile;
         c.TM.fileExport={async saveJsonParts(parts){sentFile=parts.join('');return {mode:'fixture-only'};}};
         await c.SaveManager.exportSave(1);
         assert(sentFile&&!JSON.parse(sentFile).gameState.GM.letters.find(l=>l.id===id)._nativeOnlyLetter,
           'copy retains the sheet but not its original dispatch authority');
         const oldCopy=JSON.stringify({name:'离线旧副卷',gameState:raw.gameState});
         c.FileReader=class{readAsText(){this.onload({target:{result:oldCopy}});}};
         assert(await c.SaveManager.importSave({},2));assert(await c.SaveManager.loadFromSlot(2));
         assert.equal(row().content,body);assert.equal(row().status,'traveling');
         assert(await c.SaveManager.saveToSlot(2));assert(await c.SaveManager.loadFromSlot(2));
       }
     }
   }
   assert.equal(row().status,'traveling');assert.equal(asked.length,0);
   let moved,oldFaction;
   if(mode==='tang-only-letter-detour'||mode==='tang-only-letter-default-detour'){
     moved=current().mapData.regions.find(x=>x.id==='虢州');oldFaction=moved.factionId;moved.factionId='另一方';
   }
   const missingOriginal=mode==='tang-only-letter-default-source-missing';
   if(missingOriginal){
     assert.equal(paper()._nativeDayPosted,id);
     delete row()._nativeOnlyLetter;
     delete row()._nativeDayReplyExpected;
   }
   if(mode==='tang-only-letter-default-notice-first'||mode==='tang-only-letter-default-personal-annal'){
     const personal=mode.endsWith('-personal-annal'),receiver='char-4db0d950f314',title='本人回书收讫';
     const biography=personal&&vm.runInContext('(function(num,turnTag){'+src('ui/adapter/bio.js')+';return person;})',c)(String,String);
     const annals=(who=author)=>biography(who).personalAnnals.filter(r=>r.title===title);
     if(personal)assert.equal(annals().length,0,'the outgoing sender cannot read the recipient biography receipt');
     assert(c.TM.Player.possess(receiver).ok);
     ui.events.get('view:changed')?.();
     if(personal)assert.equal(annals().length,0,'post in transit is not a personal annal');
     assert(K.setAutoPause({interaction:true},current()).interaction);
     const pauses=[],off=K.on('clock:pause',event=>pauses.push(event.reason));
     assert.equal(K.setSpeed(1).speed,1);
     let landed;
     try{
       landed=await at(13);
       assert.equal(landed.onlyLetterArrived,1);
       assert.equal(landed.newMailArrived,true,'the actual original handoff alerts its controlled recipient');
       assert(mailPause(landed));assert.equal(K.getState().speed,0);
       assert.equal(pauses.length,1);assert.equal(pauses[0].detail,'new-letter');
       assert(!JSON.stringify(pauses[0]).includes(body));
     }finally{off();if(K.getState().speed)K.pause('manual');}
     assert.notEqual(row()._playerRead,true);
     assert.equal(ui.letters.letter(id).content,body);assert(!c._ltPlayerRoute(current()).readable(row()));
     assert(!c.getLocationPromptInjection().includes(body));
     if(personal){
       assert.equal(annals().length,1,'the normal biography shows only the actual named receiver the original dated handoff');
       assert.equal(annals()[0].date,'第 13 日');assert.match(annals()[0].summary,/收到一封原回书/);
       const exposed=JSON.stringify(annals());
       for(const secret of [row().id,body,'李瀍','邮路','已读'])assert(!exposed.includes(secret));
       assert(!row()._playerRead,'reading biography does not read the correspondence');
       assert(!JSON.stringify(current().shijiHistory).includes(title));
       assert(!JSON.stringify(current()._courtCoarseReceipts||[]).includes(title));
       const canvas=h('main'),listeners=new Map(),node=(...args)=>Object.assign(h(...args),{addEventListener:no,remove:no,click:no});
       let exported;
       const ports={h:node,replaceChildren:(el,...kids)=>el.replaceChildren(...kids),bus:{emit:no},
         num:String,turnTag:String,pinned:()=>false,zhou:()=>node('span'),window:{addEventListener:no},
         document:{body:node('body'),querySelector:()=>null},
         URL:{createObjectURL(blob){exported=blob.text();return 'fixture-personal-biography';},revokeObjectURL:no},setTimeout:no};
       const load=vm.runInContext('(function('+Object.keys(ports).join(',')+'){'+src('ui/screens/bio.js')+';return createBio;})',c);
       const game={bio:{person:biography,note:()=>''},on(k,f){listeners.set(k,f);}};
       const screen=load(...Object.values(ports))({root:canvas,game,profile:()=>({tier:'official'})});
       screen.show(author,'career');assert(text(canvas).includes(title));
       pick(canvas,n=>n.tag?.startsWith('button')&&text(n)==='导出').props.onclick();
       assert(!(await exported).includes(title),'actual open biography TXT leaves out private local mail annal');
       desk.borrow(true);listeners.get('view:changed')();assert.equal(annals().length,0);assert(!text(canvas).includes(title));
       desk.borrow(false);listeners.get('view:changed')();assert.equal(annals().length,1);
     }
     assert(await c.SaveManager.saveToSlot(1));assert(await c.SaveManager.loadFromSlot(1));
     assert.equal(row()._nativeOnlyLetterArrival.day,13);assert.notEqual(row()._playerRead,true);
     const next=await at(14);assert.equal(next.onlyLetterArrived,0);noNotice(next);
     if(personal){
       assert.equal(annals().length,1);assert.equal(annals()[0].day,13);
       const landed=row()._nativeOnlyLetterArrival,proof=row()._nativeOnlyLetterPersonalReceipt;
       assert.deepEqual(JSON.parse(JSON.stringify(landed)),{schema:1,id,day:13,recipient:receiver});
       row()._nativeOnlyLetterArrival={...landed,day:14};
       assert.equal(annals().length,0,'mailbox shape alone cannot revise the proven arrival date');
       row()._nativeOnlyLetterArrival=landed;assert.equal(annals().length,1);
       delete row()._nativeOnlyLetterPersonalReceipt;
       assert.equal(annals().length,0,'an older genuine arrival never becomes a newly certified personal annal');
       assert.equal(ui.letters.letter(id).content,body);row()._nativeOnlyLetterPersonalReceipt=proof;
       assert.equal(annals().length,1);
       ui.letters.markRead(id);assert.equal(row()._playerRead,true);assert.equal(annals().length,1);
       assert(c.TM.Player.possess('char-e75f49d9605e').ok);assert.equal(annals().length,0);assert.equal(annals('李瀍').length,0);
       assert(c.TM.Player.possess(receiver).ok);assert.equal(annals().length,1);
       assert(await c.SaveManager.saveToSlot(1));assert(await c.SaveManager.loadFromSlot(1));assert.equal(annals().length,1);
       const real=await c.TM_SaveDB.load('slot_1');
       c.FileReader=class{readAsText(){this.onload({target:{result:JSON.stringify({name:'旧式副卷',gameState:real.gameState})}});}};
       assert(await c.SaveManager.importSave({},2));assert(await c.SaveManager.loadFromSlot(2));
       assert.equal(row().content,body);assert.equal(annals().length,0,'a copy may retain its ordinary paper but not its local annal');
       assert(await c.SaveManager.loadFromSlot(1));assert.equal(annals().length,1);
     }
     assert.equal(asked.length+unexpected,0);
     return console.log('PASS original first leg notifies only its current named recipient, without reading or replaying it',mode);
   }
   const landed=await at(13);
   noNotice(landed); // The sender does not receive an arrival notice for their own dispatch.
   if(withoutLineage||missingOriginal){
     assert.equal(landed.onlyLetterArrived,0);assert.equal(row().status,'traveling');assert(!row()._nativeOnlyLetterArrival);
     for(let d=14;d<=30;d++)assert.equal((await at(d)).onlyLetterArrived,0);
     assert.equal(row().status,'traveling');assert(!row()._nativeOnlyLetterArrival);
     assert(asked.every(payload=>payload.includes(unrelated)&&!payload.includes(body)));
     assert.equal(unexpected,0);
     return console.log('PASS missing origin leaves the original unserved instead of using the old reply path',mode);
   }
   if(mode==='tang-only-letter-portable'){
     assert.equal(landed.onlyLetterArrived,0);assert.equal(row().status,'traveling');assert(!row()._nativeOnlyLetterArrival);
     assert(c.TM.Player.possess('char-4db0d950f314').ok);assert.equal(ui.letters.letter(id),null);
     assert(c.TM.Player.possess('char-e75f49d9605e').ok);
     assert(await c.SaveManager.loadFromSlot(1));assert.equal(T.now(current()),4);
     for(let d=5;d<13;d++)assert.equal((await at(d)).onlyLetterArrived,0);
     assert.equal((await at(13)).onlyLetterArrived,1);assert.equal(row()._nativeOnlyLetterArrival.day,13);
     assert.equal((await at(14)).onlyLetterArrived,0);
     assert.equal(asked.length+unexpected,0);
     return console.log('PASS old copy cannot inherit original mail authority, original local slot still continues');
   }
   if(moved){
     assert.equal(row().status,'traveling');assert(!row()._nativeOnlyLetterArrival);
     c.letterDoctor();
     assert.equal(row().status,'traveling');assert(!row()._nativeOnlyLetterArrival);
     moved.factionId=oldFaction;
     assert.equal((await at(14)).onlyLetterArrived,1);
   }
   if(mode.startsWith('tang-only-letter-default-human-')){
     assert.equal(landed.onlyLetterArrived,1);assert.equal(row().status,'delivered');assert.equal(row().reply,'');
     const named=privateDelivery.characters[0].name,returnedText='白居易本人亲书：原札已读，谢记挂。';
     assert.equal((await at(14)).onlyLetterArrived,0);
     assert(c.TM.Player.possess('char-4db0d950f314').ok);
     ui.events.get('view:changed')?.();await ui.book.open(named);
     const sheet=pick(ui.root,n=>n.tag?.startsWith('button.lt-mi')&&paperText(n).includes(body));
     assert(sheet);sheet.props.onclick();
     assert(ui.letters.letter(id).can.reply,'the exact arrived original now gives the recipient the ordinary reply control');
     const start=button('回书');assert(start);start.props.onclick();
     const send=button('遣使');assert(send);assert(!button('只递回书，不求回函'));
     assert(!paperText(ui.root).includes('回书约'),'no automatic second ETA in this personal return composer');
     textarea().value=returnedText;textarea().props.oninput?.();
     if(mode.endsWith('stale')){
       desk.borrow(true);
       const number=current().letters.length;send.props.onclick();
       assert.equal(current().letters.length,number);assert(!row()._playerReplied);
       assert.equal(textarea().value,returnedText);assert.equal(asked.length+unexpected,0);
       desk.borrow(false);ui.events.get('view:changed')?.();
       assert(ui.letters.letter(id).can.reply);
       return console.log('PASS a borrowed or stale original composer does not send, mark answered, or consume the personal draft');
     }
     if(mode.endsWith('next-day')){
       assert.equal((await at(15)).onlyLetterArrived,0);
       const number=current().letters.length;send.props.onclick();
       assert.equal(current().letters.length,number);assert(!row()._playerReplied);
       assert.equal(textarea().value,returnedText);assert.equal(asked.length+unexpected,0);
       return console.log('PASS Prior-day authorization does not survive exposure to a different actual day, draft kept');
     }
     if(mode.endsWith('source-changed')){
       const past=row()._nativeOnlyLetterArrival;row()._nativeOnlyLetterArrival={...past,recipient:'另一个人'};
       const number=current().letters.length;send.props.onclick();
       assert.equal(current().letters.length,number);assert(!row()._playerReplied);
       assert.equal(textarea().value,returnedText);assert.equal(asked.length+unexpected,0);
       return console.log('PASS changing the original physical receipt while writing does not submit the human return');
     }
     send.props.onclick();
     const matches=()=>current().letters.filter(l=>l._replyingTo===id),sent=matches()[0];
     assert(sent&&sent.fromId==='char-4db0d950f314'&&sent.toId==='char-e75f49d9605e');
     assert.equal(sent.content,returnedText);assert.equal(sent._replyExpected,false);
     assert.equal(sent._sentDay,14);assert.equal(sent._deliveryDay,26);assert.equal(sent.status,'traveling');
     assert(row()._playerReplied);assert.equal(row().reply,'');
     send.props.onclick();assert.equal(matches().length,1);assert(!ui.letters.letter(id).can.reply);
     assert(c.TM.Player.possess('char-e75f49d9605e').ok);
     ui.events.get('view:changed')?.();await ui.book.open(author);
     assert.equal(ui.letters.letter(sent.id),null,'the original sender cannot see the human return in transit');
     for(let d=15;d<26;d++){
       assert.equal((await at(d)).onlyLetterArrived,0);
       assert.equal(ui.letters.letter(sent.id),null);
       if(d===17||d===21){
         assert(await c.SaveManager.saveToSlot(1));assert(await c.SaveManager.loadFromSlot(1));
         if(d===17&&mode.endsWith('copy')){
           const slot=await c.TM_SaveDB.load('slot_1');
           const legacyFile=JSON.stringify({gameState:slot.gameState});
           c.FileReader=class{readAsText(){this.onload({target:{result:legacyFile}});}};
           assert(await c.SaveManager.importSave({},2));assert(await c.SaveManager.loadFromSlot(2));
           const old=matches()[0];
           assert.equal(old.status,'traveling');assert(!old._nativeOnlyLetter);assert(old._nativeOnlyLetterCopy);
           assert(await c.SaveManager.saveToSlot(2));assert(await c.SaveManager.loadFromSlot(2));
           for(let cd=18;cd<=26;cd++)assert.equal((await at(cd)).onlyLetterArrived,0);
           assert.equal(ui.letters.letter(sent.id),null);
           assert.equal(matches()[0].status,'traveling');assert(!matches()[0]._nativeOnlyLetterArrival);
           assert(await c.SaveManager.loadFromSlot(1));assert.equal(T.now(current()),17);
         }
       }
     }
     const away=mode.endsWith('notice-other'),borrowed=mode.endsWith('notice-preview'),off=mode.endsWith('notice-off');
     if(away){
       assert(c.TM.Player.possess(privateDelivery.characters[2].id).ok);
       ui.events.get('view:changed')?.();
     }
     if(borrowed){desk.borrow(true);ui.events.get('view:changed')?.();}
     assert.equal(K.setAutoPause({interaction:!off},current()).interaction,!off);
     const authorDeath=()=>{
       c.applyOneDeath({characterId:'char-4db0d950f314',name:'白居易',reason:'病故（固定离线回归）'});
       assert.equal(current().chars.find(ch=>ch.id==='char-4db0d950f314').alive,false);
     };
     if(mode.endsWith('-history-death-before-due')){
       authorDeath();
       const held=await at(26);assert.equal(held.onlyLetterArrived,0);noNotice(held);
       assert.equal(matches()[0].status,'traveling');
       assert.equal(ui.letters.letter(sent.id),null);
       assert(!matches()[0]._nativeOnlyLetterArrival);
       assert.equal(asked.length+unexpected,0);
       return console.log('PASS an undelivered personal return does not borrow historical reading eligibility');
     }
     const received=await at(26);
     assert.equal(received.onlyLetterArrived,1);
     assert.equal(received.newMailArrived,!away&&!borrowed,'only the actual unborrowed recipient gets the arrival signal');
     assert.equal(mailPause(received),!away&&!borrowed&&!off);
     assert.notEqual(matches()[0]._playerRead,true,'notification never opens or marks the delivered original');
     if(away){
       assert.equal(ui.letters.letter(sent.id),null);
       assert(c.TM.Player.possess('char-e75f49d9605e').ok);
       ui.events.get('view:changed')?.();
     }
     if(borrowed){desk.borrow(false);ui.events.get('view:changed')?.();}
     assert.equal(ui.letters.letter(sent.id).content,returnedText);
     assert.equal(ui.letters.letter(sent.id).can.reply,false);
     assert.equal(matches()[0]._nativeOnlyLetterArrival.day,26);
     assert(ui.letters.letter(id).statusText.includes('另封回书已到'));
     if(mode.endsWith('-history-sender-dead')||mode.endsWith('-history-strict')){
       const tick=await at(27);assert.equal(tick.onlyLetterArrived,0);noNotice(tick);
       if(mode.endsWith('-history-sender-dead'))authorDeath();
       else c.P.conf.gameMode='strict_hist';
       const confirmRead=()=>{
         const paper=ui.letters.letter(sent.id);
         assert.equal(paper?.content,returnedText,'true past named handoff survives later life or setting changes');
         assert.equal(paper.can.reply,false);
         assert(ui.letters.letter(id).statusText.includes('另封回书已到'));
         assert.equal(matches()[0]._nativeOnlyLetterArrival.day,26);
         assert(!c.getLocationPromptInjection().includes(returnedText));
       };
       confirmRead();
       assert(await c.SaveManager.saveToSlot(1));assert(await c.SaveManager.loadFromSlot(1));
       ui.events.get('view:changed')?.();confirmRead();
       assert((await at(28)).onlyLetterArrived===0);
       assert(await c.SaveManager.saveToSlot(1));assert(await c.SaveManager.loadFromSlot(1));
       await ui.book.close();await ui.book.open();
       confirmRead();
       assert(paperText(ui.root).includes(returnedText),'normal Hongyan opens the actual archived original');
       const originalArrival=matches()[0]._nativeOnlyLetterArrival;
       matches()[0]._nativeOnlyLetterArrival=null;
       assert.equal(ui.letters.letter(sent.id),null,'without actual arrival proof it cannot enter the mailbox');
       matches()[0]._nativeOnlyLetterArrival=originalArrival;
       assert(c.TM.Player.possess(privateDelivery.characters[2].id).ok);
       ui.events.get('view:changed')?.();assert.equal(ui.letters.letter(sent.id),null);
       assert(c.TM.Player.possess('char-e75f49d9605e').ok);
       ui.events.get('view:changed')?.();confirmRead();
       const slot=await c.TM_SaveDB.load('slot_1');
       const legacyFile=JSON.stringify({gameState:slot.gameState});
       c.FileReader=class{readAsText(){this.onload({target:{result:legacyFile}});}};
       assert(await c.SaveManager.importSave({},2));assert(await c.SaveManager.loadFromSlot(2));
       assert.equal(ui.letters.letter(sent.id),null);
       assert(matches()[0]._nativeOnlyLetterCopy);
       assert(await c.SaveManager.loadFromSlot(1));confirmRead();
       assert.equal(matches().length,1);
       assert.equal(asked.length+unexpected,0);
       return console.log('PASS real reached named original stays in the recipient mailbox, not future sends or transfer copies',mode);
     }
     assert(!c.getLocationPromptInjection().includes(returnedText));
     assert(!JSON.stringify(current()._memoryArchiveFull||[]).includes(returnedText));
     assert(c.TM.Player.possess(privateDelivery.characters[2].id).ok);
     assert.equal(ui.letters.letter(sent.id),null);
     assert(c.TM.Player.possess('char-e75f49d9605e').ok);
     assert(await c.SaveManager.saveToSlot(1));assert(await c.SaveManager.loadFromSlot(1));
     assert.equal(ui.letters.letter(sent.id).content,returnedText);
     for(let d=27;d<=30;d++){
       const tick=await at(d);assert.equal(tick.onlyLetterArrived,0);
       if(d<30)noNotice(tick);
     }
     assert.equal(matches().length,1);assert.equal(row().reply,'');assert.equal(matches()[0].reply,'');
     assert(asked.every(wire=>!wire.includes(returnedText)&&!wire.includes(body)));assert.equal(unexpected,0);
     return console.log('PASS recipient-authored original return genuinely arrives on day 26, with no generated reply, and remains private after native reopen');
   }
   if(!legacy){
     const realDay=moved?14:13;
     assert.equal(landed.onlyLetterArrived,moved?0:1);
     assert.equal(row().status,'delivered');assert.equal(row().reply,'');assert.equal(row()._nativeOnlyLetterArrival.day,realDay);
     assert.equal(unexpected,0);
     if(moved)assert(asked.every(payload=>payload.includes(unrelated)&&!payload.includes(body)),
       'manual doctor may service the independent old letter, never the held original');
     else assert.equal(asked.length,0);
     assert(!c.getLocationPromptInjection().includes(body));
     assert(!JSON.stringify(current()._memoryArchiveFull||[]).includes(body));
     assert(ui.letters.letter(id).statusText.includes('已交递'));
     assert(ui.letters.letter(id).statusText.includes(expectedReply?'尚无回书':'不求回函'));
     assert(paperText(ui.root).includes('已交递'),'actual displayed main mailbox reflects delivery');
     assert(c.TM.Player.possess('char-4db0d950f314').ok);
     const receiver=ui.letters.letter(id);
     assert.equal(receiver.content,body);assert(!receiver.out);assert.equal(receiver.can.reply,expectedReply);
     assert(c.TM.Player.possess(privateDelivery.characters[2].id).ok);
     assert.equal(ui.letters.letter(id),null,'another character cannot read the private delivery');
     assert(c.TM.Player.possess('char-e75f49d9605e').ok);
     assert(await c.SaveManager.saveToSlot(1));assert(await c.SaveManager.loadFromSlot(1));
     assert.equal(row()._nativeOnlyLetterArrival.day,realDay);
   }else assert.equal(row().status,'traveling');
   const startDay=T.now(current())+1;
   for(let d=startDay;d<=30;d++)assert.equal((await at(d)).onlyLetterArrived,0);
   if(legacy){
     assert.equal(row().status,'returned','the old due-reply date has also passed by actual monthly delivery');
     assert(asked.some(payload=>payload.includes(body)),'documented old reply pathway still runs its old fixed stub');
   }else{
     assert.equal(row().status,'delivered');assert.equal(row().reply,'');
     assert.equal(asked.filter(payload=>payload.includes(unrelated)).length,1,'ordinary same-recipient old flow unaffected');
     assert(asked.every(payload=>!payload.includes(body)),'same-recipient legacy call never receives the only-delivery body');
   }
   assert.equal(unexpected,0);
   return console.log('PASS explicit native-Tang reply delivery, real date, account privacy and unchanged ordinary optional calling',mode);
 }
 if(journey){
   const strict=mode.includes('-strict-'),strictLate=mode.includes('-strict-private-'),
     strictUnknown=mode.includes('-strict-unknown-'),strictCorrection=mode.includes('-strict-correct-'),
     strictSeal=mode.includes('-strict-seal-'),detachedSeal=mode.includes('-strict-seal-detached-'),
     casSeal=mode.includes('-strict-seal-cas-');
   c.__newui={game:{perspective:desk.perspective}};c.renderGameState=no;c.enterGame=no;
   judge=configuredDayJudge(c,0,1,'',1);
   const first=open();assert(desk.select(first,label),text(first.opts.content));await desk.click(first,label);
   const slots=await read();assert.deepEqual(clocks(slots[0]),[1,1,1,1]);assert.deepEqual(slots[0].gameState,slots[1].gameState);
   assert(await c.SaveManager.loadFromSlot(0));assert((await K.stepDay(c.GM,{silent:true,hasKey:false})).ok);
   const current=()=>c.GM,actor=()=>current().chars.find(x=>x.id==='char_jianyan1_22');
   const dept=()=>current().officeTree.find(d=>d.id==='off_ssmqq1w3s14p');
   const seat=()=>dept().positions.find(p=>p.name==='礼部尚书');
   assert.equal(current()._capital,'应天府');assert.equal(actor().mapRegionId,'ssr-0073');assert(seat().id.startsWith('political-office:'));
   const inputs=new Map(),get=c.document.getElementById.bind(c.document);
   c.document.getElementById=k=>inputs.get(k)||get(k);
   c._edictEl=id=>c.document.getElementById(id);
   for(const id of ['edict-pol','edict-polished-text','edict-polish-style','edict-loc','edict-mil','edict-eco','edict-dip','edict-other'])
     inputs.set(id,{value:'',dataset:{},dispatchEvent:no});
   const E=vm.runInContext('(function(){'+src('ui/adapter/edict.js')+';return {applyPolished,setDraft,draft,clearDraft,installBridge,legacyInput};})()',c);
   E.installBridge();
   const O=vm.runInContext('(function(edict,bus){'+src('ui/adapter/offices.js')+';return {appoint,undo,department,departments,groups,COURTS};})',c)(E,{emit:no});
   const holder=()=>O.department([current().officeTree.indexOf(dept())]).positions.find(p=>p.name==='礼部尚书').holders[0];
   const dom=(...args)=>Object.assign(h(...args),{addEventListener:no,style:{},classList:{add:no,remove:no}});
   const page=dom('main');page.append=(...xs)=>page.children.push(...xs);
   c.addEventListener=no;
   const listeners=new Map(),bind={h:dom,replaceChildren:(el,...xs)=>el.replaceChildren(...xs),bus:{emit:no},
     num:String,qianzi:()=>Object.assign(dom('span'),{setValue:no}),juan:no,zhou:no,yapaiOff:no};
   const ui=vm.runInContext('(function('+Object.keys(bind).join(',')+'){'+src('ui/screens/offices.js')+';return createOffices;})',c)(...Object.values(bind));
   const book=ui({root:page,game:{offices:O,on:(k,f)=>listeners.set(k,f),perspective:desk.perspective},
     profile:()=>({annals:{decree:'诏令'}}),role:()=>({sovereign:true,ro:''})});
   const old=actor().loyalty;
   O.appoint({dept:dept().name,name:'礼部尚书',holders:[]},actor().name,'resign');
   assert.equal(actor().loyalty,old);assert.equal(actor()._travelTo,'应天府');
   assert.equal(actor()._travelRemainingDays,18);
   const line=E.draft().political.trim();
   assert.equal(line,seat()._pendingEdict.edictLine);
   const tid=seat()._pendingEdict.trackerId,track=()=>current()._edictTracker.find(t=>t.id===tid);
   const episode=()=>c.TM.OfficeHolderState.rawHoldersByCharacterId(seat()).get(actor().id)[0]._appointmentEpisode;
   const initialEpisode=episode();assert.equal(initialEpisode,1);
   const role=holder();assert(role.travel&&!role.arrival,'ordinary roster must know this exact department/position is still travelling');
   book.show(dept().name);assert(text(page).includes('赴任'));
   let paper;
   if(mode!=='song-journey-unissued'){
     inputs.get('edict-polished-text').value=line;E.applyPolished(line,'replace');
     paper=current().edicts.at(-1);
     assert(paper.status==='promulgated'&&paper.text===line);
     assert.equal(paper._refereeSongTravelOrigin?.track,tid,'signed original must be joined during the actual publication');
     assert.equal(paper._refereeSongTravelOrigin?.day,2);
     if(mode==='song-journey-private')paper.public=false;
   }
   E.clearDraft();inputs.get('edict-pol').value='';inputs.get('edict-polished-text').value='';
   const reports=()=>(current()._turnReport||[]).filter(row=>row.type==='travel_arrived'&&row.char==='吕好问');
   const submitting=mode.startsWith('song-journey-submit-');
   if(submitting){const page=open();assert(!desk.select(page,label),'an actual in-flight appointment still blocks until real arrival');}
   const rejourney=mode==='song-journey-multi-reopen'||mode==='song-journey-copy-reopen';
   if(rejourney){
     const oldLine=current()._timelineId;
     assert(await c.SaveManager.saveToSlot(1));assert(await c.SaveManager.loadFromSlot(1));
     assert.equal(T.now(current()),2);assert.equal(current()._parentTimelineId,oldLine);
   }
   for(let day=3;day<=19;day++){
     assert((await K.stepDay(current(),{silent:true,hasKey:false})).ok);
     if(rejourney&&day===7){
       const before=current()._timelineId;
       assert(await c.SaveManager.saveToSlot(1));assert(await c.SaveManager.loadFromSlot(1));
       assert.equal(T.now(current()),7);assert.equal(current()._parentTimelineId,before);
       if(mode==='song-journey-copy-reopen'){
         const original=await c.TM_SaveDB.load('slot_1'),file=JSON.stringify({gameState:original.gameState});
         c.FileReader=class{readAsText(){this.onload({target:{result:file}});}};
         assert(await c.SaveManager.importSave({},2));assert(await c.SaveManager.loadFromSlot(2));
         assert(!current().edicts.find(e=>e.id===paper.id)._refereeSongTravelOrigin);
       }
     }
   }
   assert.equal(actor().mapRegionId,'ssr-0048');assert.equal(actor()._travelRemainingDays,1);
   assert.equal(actor()._travelLeg.doneDays,17);assert.equal(reports().length,0);
   assert.equal(track()._refereeSongTravelArrival,undefined);
   assert(holder().travel&&!holder().arrival);
   const tick=await K.stepDay(current(),{silent:true,hasKey:false});assert(tick.ok&&tick.peopleArrived>=1);
   listeners.get('clock:day')(tick);
   assert.equal(actor().mapRegionId,'ssr-0007');assert(!actor()._travelTo);
   assert.equal(reports().length,1);assert.equal(track().status,'pending');
   assert(!track()._offApplied&&!track()._offPostEffects);
   assert.equal(episode(),initialEpisode);assert.equal(actor().loyalty,old);assert(seat()._pendingEdict);
   assert.equal(unexpected,0);
   if(submitting){
     if(strict)c.P.conf.gameMode=mode.includes('-light-')?'light_hist':'strict_hist';
     if(strictUnknown)delete actor().alive; // Play remains legal, but no affirmative historical life fact.
     const city=()=>current().mapData.regions.find(r=>r.id==='ssr-0007');
     const liveBefore=await read(),ready=open(),annals=officeArchive(c,desk);
     assert.equal(annals().length,0,'physical arrival alone is not an independently closed appointment');
     assert(desk.select(ready,label),text(ready.opts.content));
     assert(text(ready.opts.content).includes('第 20 日已抵应天府'));
     const matter='p/1/office/day-civil', fact=actor().name+'第 20 日实到应天府；原'+dept().name+'礼部尚书已按其原批核册，不重任。';
     const acts=[['inspectDayCivilAppointment',{matter}],['verifyDayCivilAppointment',{matter}],...
       c.TM.Referee.Intake.dayFacets.map((_,i)=>['closeMatter',{matter:'p/1/facet/day-'+i,account:'本面只核日窗，不追加政务事实'}])];
     const other=G=>JSON.stringify([G.guoku,G.neitang,G.armies,G.letters]), priorOther=other(c.GM);
     const historical=G=>G.qijuHistory.find(x=>x.content?.startsWith('【入境】吕好问'));
     const trackOf=G=>G._edictTracker.find(t=>t.id===tid);
     const actOf=G=>G.chars.find(a=>a.id===actor().id);
     let audits=0,story=0,n=0,receipt,officeWrites=0,heldCompare;
     const answer=text=>({ok:true,text,assistant:{role:'assistant',text,toolCalls:[]}});
     judge=(packet,opts)=>{
       assert(!JSON.stringify(packet).includes(line),'send the short verified fact, never the exact original paper');
       if(opts.id==='referee-clock-arrived-appointment-audit'){
         const payload=JSON.parse(packet.messages[0].text);
         receipt=payload.receipt;audits++;
         assert.equal(payload.claim,fact);assert.equal(payload.ledger.arrivedDay,20);assert.equal(payload.ledger.destination,'应天府');
         assert.equal(actor().loyalty,old+3);assert.equal(track().status,'executed');assert.equal(episode(),initialEpisode);
         if(mode.endsWith('late'))historical(c.GM).accessPolicy='ruler';
         return answer(JSON.stringify({accept:true,receipt}));
       }
       if(opts.id==='referee-chronicle'){
         story++;
         const expected={turn:1,rows:[{id:receipt,fact}]};
         if(strict)expected.personCheck={receipt,day:20,name:'吕好问',life:'在世',location:'应天府',office:'礼部 (礼乐·贡举·外交)·礼部尚书',faction:'大宋'};
         assert.deepEqual(JSON.parse(packet.messages[0].text),expected);
         if(strictLate)city().accessPolicy='ruler';
         if(strictCorrection&&story===1)
           return answer(JSON.stringify({order:[receipt],style:'annal',personCheck:{name:'他人',life:'已殁',location:'宣州',office:'县令',faction:'金'}}));
         return answer(JSON.stringify({order:[receipt],style:'annal'}));
       }
       const next=acts.shift();return next?{...answer(''),assistant:{role:'assistant',
         toolCalls:[{id:'original-travel-'+(++n),name:next[0],input:next[1]}]}}:answer('核实原案。');
     };
     if(mode.endsWith('canonical')){
       const write=db.saveManyAtomic;
       db.saveManyAtomic=function(...args){
         for(const x of args[0]){
           const detached=x.gameState.GM,t=trackOf(detached);
           assert.equal(t.status,'executed');
           if(mode.endsWith('annal-canonical')){
             assert.equal(t._nativeDayOfficeAnnal.arrivedDay,20);
             t._nativeDayOfficeAnnal.arrivedDay=21;
           }else historical(detached).public=false;
         }
         return write.apply(this,args);
       };
     }
     if(strictSeal){
       const write=db.saveManyAtomic;
       db.saveManyAtomic=function(entries,opts){
         if(opts?.clockWindow?.toDay===20){
           officeWrites++;
           if(officeWrites===1){
             assert.equal(story,1,'the real historian replied before the late visibility change');
             assert(entries.every(x=>x.gameState.GM._refereeDayBodies.some(r=>r._refereeDayCloseout.sequence===2)));
             if(detachedSeal)entries[0].gameState.GM.mapData.regions.find(r=>r.id==='ssr-0007').accessPolicy='ruler';
             else if(casSeal){
               const prior=disk.options.holdReads;
               disk.options.holdReads=(kind,store)=>{
                 const req=disk.requests.at(-1);
                 if(kind!=='get'||store!=='saves'||req?.tx.mode!=='readwrite')return typeof prior==='function'?prior(kind,store):prior;
                 if(!heldCompare){
                   heldCompare=req.tx;
                   queueMicrotask(()=>{
                     disk.options.holdReads=prior;
                     city().accessPolicy='ruler';
                     for(const read of disk.requests.filter(row=>row.tx===heldCompare&&!row.answered))read.succeed();
                   });
                 }
                 return req.tx===heldCompare;
               };
             }else city().accessPolicy='ruler';
           }
         }
         return write.call(this,entries,opts);
       };
     }
     await desk.click(ready,label);assert.ifError(fixtureError);const after=await read();assert.equal(unexpected,0);assert.equal(audits,1);
     if(!mode.endsWith('positive')){
       assert.deepEqual(after.slice(0,2),liveBefore.slice(0,2));assert.equal(track().status,'pending');
       assert.equal(actor().loyalty,old);assert.equal(actor().mapRegionId,'ssr-0007');assert(holder().arrival);
       assert.equal(episode(),initialEpisode);assert.equal(other(c.GM),priorOther);
       assert.equal(annals().length,0);assert(!track()._nativeDayOfficeAnnal);
       return console.log('PASS original appointment closure rejects restricted/changed arrival without rolling back the original trip',mode);
     }
     assert.equal(story,strictUnknown?0:strictCorrection?2:1);assert.deepEqual(clocks(after[0]),[1,20,20,2]);
     assert.deepEqual(after[0].gameState,after[1].gameState);
     assert.equal(after[0].gameState.GM._aiMemory.find(x=>x._refereeDayCloseout?.sequence===2)?._refereeDayCloseout.kind,'arrived-civil-appointment');
     function committed(G){
       assert.equal(trackOf(G).status,'executed');assert.equal(trackOf(G).outcomes.length,1);
       assert.equal(trackOf(G)._nativeDayCivilAppointment.arrivedDay,20);assert.equal(actOf(G).loyalty,old+3);
       assert.equal(actOf(G).mapRegionId,'ssr-0007');assert.equal(other(G),priorOther);
       assert.equal(actOf(G).careerHistory.filter(r=>r.appointmentOrderId===tid).length,1);
     }
     committed(after[0].gameState.GM);committed(c.GM);
     assert(!seat()._pendingEdict);assert.equal(episode(),initialEpisode);
     if(strictSeal){
       for(const G of [after[0].gameState.GM,after[1].gameState.GM,c.GM]){
         const note=G._aiMemory.find(x=>x._refereeDayCloseout?.sequence===2)._refereeDayCloseout;
         assert.equal(note.receipt,receipt,'the exact verified original receipt remains sealed');
         assert.equal(note.checked.length,5);
         assert(!note.compilation&&!G._refereeDayBodies?.some(r=>r._refereeDayCloseout.sequence===2),
           'actual dual slots and live world must omit the newly unauthorized complete office folio only');
         if(!detachedSeal)assert.equal(G.mapData.regions.find(r=>r.id==='ssr-0007').accessPolicy,'ruler');
       }
       assert.equal(officeWrites,2,'one internal safe refile, not a second day or a second model run');
       if(casSeal)assert(heldCompare?.aborted&&heldCompare.staged.length===0,
         'the real fenced original transaction aborted at its final compare, before either slot put');
     }
     const checkHistory=()=>{
       const H=annals();assert.equal(H.length,1,'one original closed appointment in the actual archive');
       assert.equal(H[0].when,'第 20 日');assert(H[0].body.includes('第 20 日实到应天府')&&H[0].body.includes('核册'));
       assert(!H[0].body.includes(line));assert(H[0].privateLocal);
       const folios=annals.folios();assert.equal(folios.length,strictLate||strictUnknown||strictSeal?0:1,'only an independently arranged, source-checked original arrival is a formal local folio');
       if(folios.length){
         assert(folios[0].privateLocal&&folios[0].when==='第 20 日');
         assert(folios[0].body.includes('【官任原据】'+H[0].body)&&!folios[0].body.includes(line));
       }
       return H[0].body;
     };
     const originalHistory=checkHistory();
     assert(await c.SaveManager.loadFromSlot(0));committed(c.GM);assert(holder().arrival);assert.equal(checkHistory(),originalHistory);
     desk.borrow(true);assert.equal(annals().length,0);assert.equal(annals.folios().length,0);desk.borrow(false);checkHistory();
     historical(c.GM).accessPolicy='ruler';assert.equal(annals().length,0);assert.equal(annals.folios().length,0);delete historical(c.GM).accessPolicy;
     track().outcomes[0].public=false;assert.equal(annals().length,0);assert.equal(annals.folios().length,0);delete track().outcomes[0].public;
     checkHistory();
     const copy=c.TM.Referee.PublicHistory.portableWorld(c.GM);
     assert(!trackOf(copy)._nativeDayOfficeAnnal);assert.equal(trackOf(copy).status,'executed');
     assert.equal(c.TM.EdictOutcomes.collect(c.GM,{decree:line},1).length,0);
     assert((await K.stepDay(c.GM,{silent:true,hasKey:false})).ok);
     const follow=open();assert(desk.select(follow,label),text(follow.opts.content));
     assert(!text(follow.opts.content).includes('已抵应天府'));
     judge=configuredDayJudge(c,20,21,'',1);
     await desk.click(follow,label);
     assert.deepEqual(clocks((await read())[0]),[1,21,21,3]);committed(c.GM);checkHistory();
     for(let day=22;day<=30;day++)assert((await K.stepDay(c.GM,{silent:true,hasKey:false})).ok);
     assert.equal(c.GM.turn,2,'the actual next ordinary month must close without replay of appointment');
     assert.equal(track().status,'executed');assert.equal(track().outcomes.length,1);
     assert.equal(actor().careerHistory.filter(r=>r.appointmentOrderId===tid).length,1);checkHistory();
     assert(await c.SaveManager.saveToSlot(1));assert(await c.SaveManager.loadFromSlot(1));assert.equal(checkHistory(),originalHistory);
     assert(!c.GM._aiMemory.some(x=>x._refereeDayCloseout?.sequence===2),'manual archive proof never restores ordinary model memory');
     const local=await db.load('slot_1'),file=JSON.stringify({gameState:local.gameState});
     c.FileReader=class{readAsText(){this.onload({target:{result:file}});}};
     assert(await c.SaveManager.importSave({},2));assert(await c.SaveManager.loadFromSlot(2));
     assert.equal(annals().length,0);assert.equal(annals.folios().length,0);assert.equal(track().status,'executed');
     assert(await c.SaveManager.loadFromSlot(1));assert.equal(checkHistory(),originalHistory);assert.equal(unexpected,0);
     return console.log('PASS actual Shaosong appointment stays historically readable after next month and two reopens, not from copies',mode);
   }
   if(!['song-journey-positive','song-journey-multi-reopen'].includes(mode)){
     assert(!track()._refereeSongTravelArrival);assert(!holder().arrival&&!holder().travel);
     assert(!text(page).includes('第 20 日到任'));
     return console.log('PASS actual travel still reaches place without manufacturing original office authority',mode);
   }
   function check(){
     const proof=track()._refereeSongTravelArrival;assert(proof);
     assert.deepEqual([proof.day,proof.episode,proof.paper,proof.to],[20,initialEpisode,paper.id,'ssr-0007']);
     const row=holder();assert(!row.travel);assert.equal(row.arrival?.day,20);
     assert.equal(track().status,'pending');
   }
   check();assert(text(page).includes('第 20 日到任'));
   const official=current().qijuHistory.find(x=>x.content?.startsWith('【入境】吕好问'));
   official.accessPolicy='ruler';assert(!holder().arrival);delete official.accessPolicy;check();
   desk.borrow(true);listeners.get('view:changed')();assert(!text(page).includes('第 20 日到任'));
   desk.borrow(false);listeners.get('view:changed')();assert(text(page).includes('第 20 日到任'));
   const copy=c.TM.Referee.PublicHistory.portableWorld(current());
   assert(!copy.edicts.find(x=>x.id===paper.id)._refereeSongTravelOrigin);
   assert(!copy._edictTracker.find(x=>x.id===tid)._refereeSongTravelArrival);
   assert.equal(copy.chars.find(x=>x.id===actor().id).mapRegionId,'ssr-0007');
   assert(await c.SaveManager.saveToSlot(1));assert(await c.SaveManager.loadFromSlot(1));check();
   const count=reports().length;assert((await K.stepDay(current(),{silent:true,hasKey:false})).ok);
   check();assert.equal(reports().length,count);
   return console.log('PASS genuine Shaosong original office travel 18 days → verified arrival, original submission still pending',mode);
 }
 if(openingCourt){
   const raw=song.memorials[0], id=raw.id,m=G=>G.memorials.find(x=>x.id===id), q=G=>G._pendingTinyiTopics?.filter(x=>x._memId===id)||[];
   const actor=G=>G.chars.find(x=>x.id==='char_jianyan1_31'),chair=G=>G.chars.find(x=>x.id===G.playerCharacterId);
   const effect=G=>[actor(G).loyalty,Number(actor(G).stress)||0];
   const old=effect(g), diary=G=>(actor(G)._memory||[]).filter(x=>x.event?.includes('被发交廷议')).length;
   const letters=G=>(G.letters||[]).filter(x=>x._memorialId===id).length, energy=chair(g).energy;
   const compile=(file,args,returned)=>vm.runInContext('(function('+Object.keys(args).join(',')+'){'+src(file)+';return '+returned+';})',c)(...Object.values(args));
   const select=compile('ui/adapter/select.js',{},'{docket}');
   const ad=src('ui/adapter/game.js'),begin=ad.indexOf('  memorial(id, action'),end=ad.indexOf('  // 侨置',begin);
   const act=vm.runInContext('(w,bus,perspective)=>({'+ad.slice(begin,end)+'})',c)(c,{emit:no},()=>({previewing:false}));
   const dom=(...args)=>Object.assign(h(...args),{addEventListener:no,scrollIntoView:no,scrollWidth:100,offsetWidth:100});
   c.document.addEventListener=no;c.renderMemorials=no;
   const root=dom('main');
   const make=compile('ui/screens/docket.js',{h:dom,bus:{emit:no},num:String,grade:String,homography:()=>'',juan:no,
     zhou:()=>dom('span'),faceDot:()=>dom('span'),yapai:(label,props)=>dom('button',props,label),loadFonts:async()=>{},
     replaceChildren:(node,...child)=>node.replaceChildren(...child)},'createDocket');
   const screen=make({root,study:{onFrame:no,setMemorialPaper:no,setShot:no},game:{select,docket:{draft:()=>null,clearDraft:no},act,on:no},
     profile:()=>({desk:'案头',channels:[],docket:{title:'折目',name:'奏疏',empty:'暂无',reply:'朱批',hint:'写批语',
       sign:'{name}',signBare:'{name}',verdicts:[['court_debate','付廷议','交原廷议']],groups:{held:'留中',done:'已批'}}})});
   const reply='这份由君上亲签的廷议批语不交给裁判。';
   if(mode==='song-opening-court-private')m(g).public=false;
   await screen.open(id);
   const box=pick(root,n=>n.tag==='textarea.ink'),sign=pick(root,n=>n.tag?.startsWith('button.slip')&&text(n)==='付廷议');
   assert(box&&sign);box.value=reply;await sign.props.onclick();
   assert.equal(m(g).status,'court_debate');assert.equal(m(g)._commitApplied,false);assert.equal(m(g).reply,reply);
   assert.equal(q(g).length,1);assert(q(g)[0].topic.includes(raw.content.slice(0,40)));
   assert.deepEqual(effect(g),old);assert.equal(letters(g),0);assert.equal(diary(g),0);assert.equal(chair(g).energy,energy);
   if(mode==='song-opening-court-duplicate')g._pendingTinyiTopics.push({...q(g)[0],topic:'同号异题'});
   if(mode==='song-opening-court-ordinary'){
     c._commitMemorialDecisions();
     assert.equal(m(g)._commitApplied,true);assert.equal(q(g).length,1);assert.deepEqual(effect(g),[old[0]+1,old[1]+3]);
     assert.equal(diary(g),1);return console.log('PASS the unconfigured original queue and normal submission still work',mode);
   }
   const page=open();
   if(mode==='song-opening-court-private'||mode==='song-opening-court-duplicate'){
     assert(!desk.select(page,label));assert.equal(wires,0);
     assert.deepEqual((await read()).slice(0,2),[null,null]);assert.equal(m(g)._commitApplied,false);assert.deepEqual(effect(g),old);
     return console.log('PASS not-public or duplicate source remains pending in ordinary game only',mode);
   }
   assert(desk.select(page,label),text(page.opts.content));
   assert(text(page.opts.content).includes('不会代开廷议'));
   const routine=configuredDayJudge(c,0,1,'',1);
   judge=(packet,opts)=>{
     const str=JSON.stringify(packet);
     for(const x of [raw.id,raw.title,raw.content.slice(0,24),reply])assert(!str.includes(x),'original memorial and reply not sent');
     return routine(packet,opts);
   };
   if(mode==='song-opening-court-final'){
     const save=db.saveManyAtomic;
     db.saveManyAtomic=function(...a){
       for(const row of a[0]){
         assert.equal(m(row.gameState.GM)._commitApplied,true);
         assert.equal(q(row.gameState.GM).length,1);
         q(row.gameState.GM)[0].status='approved';
       }
       return save.apply(this,a);
     };
   }
   await desk.click(page,label);const pair=await read();
   assert.equal(unexpected,0);
   if(mode==='song-opening-court-final'){
     assert.deepEqual(pair.slice(0,2),[null,null]);assert.equal(m(c.GM)._commitApplied,false);
     assert.equal(q(c.GM)[0].status,'pending');assert.deepEqual(effect(c.GM),old);assert.equal(diary(c.GM),0);
     return console.log('PASS changed outgoing agenda blocks real dual-slot commit and restores effects',mode);
   }
   assert.deepEqual(clocks(pair[0]),[1,1,1,1]);assert.deepEqual(pair[0].gameState,pair[1].gameState);
   assert.equal(pair[0].gameState.GM._aiMemory.find(x=>x._refereeDayCloseout?.sequence===1)?._refereeDayCloseout.kind,'opening-court');
   const check=G=>{
     assert.equal(m(G)._commitApplied,true);assert.equal(m(G).status,'court_debate');assert.equal(q(G).length,1);
     assert.equal(q(G)[0]._memTinyiId,m(G)._tinyiQueuedId);assert.equal(q(G)[0].status,'pending');
     assert.equal(letters(G),0);assert.equal(chair(G).energy,energy);
     assert.deepEqual(effect(G),[old[0]+1,old[1]+3]);assert.equal(diary(G),1);
   };
   check(c.GM);
   c.renderGameState=no;c.enterGame=no;assert(await c.SaveManager.loadFromSlot(0));check(c.GM);
   c._commitMemorialDecisions();check(c.GM);
   const nativeSeal=mode.startsWith('song-opening-court-seal-');
   if(nativeSeal||mode.startsWith('song-opening-court-admit-')){
     const setup=require('./smoke-shizheng-tinyi-entry').fixture();
     const authored=JSON.parse(fs.readFileSync(path.resolve(__dirname,'../../scenarios/绍宋·建炎元年八月（官方）.json'),'utf8'));
     const ccReview=mode.includes('seal-review');
     const ch=actor(c.GM),originalActor=authored.characters.find(x=>x.id===ch.id),blockedSeal=mode.endsWith('seal-blocked')||ccReview;
     Object.assign(ch,{title:originalActor.title,officialTitle:originalActor.officialTitle,rankLevel:originalActor.rankLevel});
     if(blockedSeal){
       // A later plausible *fixture* state of original official parties,
       // not an asserted outcome of the historical opening. Let the real
       // political writer calculate the chamber obstacle and effect.
       const sponsor=authored.parties.find(p=>p.name===originalActor.party),opponent=authored.parties.find(p=>p.id==='pty_ss_96dbfd892b');
       ch.party=sponsor.name;
       c.P.scenarios.find(sc=>sc?.id===c.GM.sid).startYear=authored.startYear;
       assert.equal(c._ty3_phase6_resolveDynasty(),'song');
       c.GM.parties=[{...sponsor,enemies:[opponent.name]},{...opponent,influence:74,officePositions:['门下省']}];
     }
     assert(c._isAtCapital(ch)&&c._isPlayerFactionChar(ch)&&c.getRankLevel(c._cyGetRank(ch))<=14);
     const deskDOM={document:c.document,_$:c._$,getComputedStyle:c.getComputedStyle};
     c.document=setup.document;c._$=id=>c.document.getElementById(id);c.getComputedStyle=setup.ctx.getComputedStyle;
     c.__newui={game:{perspective:desk.perspective}};
     const srcCourt=src('ui/adapter/court.js');
     const codes=srcCourt.slice(srcCourt.indexOf('function begin(mode'),srcCourt.indexOf('// 后朝：推演之际'));
     const closing=srcCourt.slice(srcCourt.indexOf('function close()'),srcCourt.indexOf('// 今日朝议次数'));
     assert(codes.includes('w._cy_pickMode(mode)')&&closing.includes('w.closeChaoyi()'));
     const C=vm.runInContext('(function(w,document,bus){let active=false;const watch=()=>{},emit=()=>{},extras=[],$=k=>document.getElementById(k);'+
       'const snapshot=()=>({open:!!($("chaoyi-modal")||$("ty3-preaudit-bg")||$("ty3-seating-bg"))});'+codes+closing+';return {begin,close};})',c)(c,c.document,{emit:no});
     const live=()=>c.GM, element=id=>c.document.getElementById(id), count=()=>q(live()).length;
     const sealed=()=>m(live())._nativeOpeningCourtAdmission;
     const stage6=()=> (live()._courtRecords||[]).filter(x=>x.source==='tinyi-stage6');
     const oldCount=(c.GM.evtLog||[]).length,currentReceipt=m(live())._commitApplied;
     const after=()=>assert.equal((c.GM.evtLog||[]).length,oldCount,'standby is not a public proceeding');
     if(mode.endsWith('no-attendee'))ch._exiled=true;
     assert(C.begin('tinyi'));assert(element('ty3-preaudit-bg'));
     const original=q(live())[0],pre=element('ty3-preaudit-bg');
     assert(pre.innerHTML.includes("_ty3_paChoose('public')"));
     c._ty3_paPickPending({value:'0'});assert.equal(c.CY._ty3_paMeta,original);
     if(mode.endsWith('edited')||mode.endsWith('new-topic'))element('ty3-pa-topic').value='另一议题，不是原奏';
     if(mode.endsWith('new-topic')){
       assert(pre.innerHTML.includes('_ty3_paNewTopic'));
       c._ty3_paNewTopic();assert.equal(c.CY._ty3_paMeta,null);
       c._ty3_paChoose('public');
       assert(element('ty3-seating-bg'));assert.equal(c.CY._ty3.topic,'另一议题，不是原奏');
       assert.equal(count(),1);assert(!sealed());c._ty3_phase1_cancel();
       return console.log('PASS explicit ordinary freeform topic still opens without consuming the queued original');
     }
     c._ty3_paChoose('public');
     if(mode.endsWith('edited')||mode.endsWith('no-attendee')){
       assert(!element('ty3-seating-bg'));assert.equal(count(),1);assert(!sealed());assert.equal(stage6().length,0);
       after();return console.log('PASS changed text or no eligible court leaves the original queue and ledger alone',mode);
     }
     const seating=element('ty3-seating-bg');assert(seating&&seating.innerHTML.includes('_ty3_phase1_startDebate'));
     assert.equal(count(),1,'original must remain pending during its actual seating overlay');
     assert(!sealed());assert.equal(stage6().length,0);after();
     if(mode.endsWith('cancel')){
       c._ty3_phase1_cancel();assert.equal(count(),1);assert(!sealed());assert.equal(stage6().length,0);
       return console.log('PASS actual NewUI court route opens seating without consuming its original; cancel leaves it pending');
     }
     if(mode.endsWith('restricted'))m(live()).public=false;
     if(mode.endsWith('borrowed'))desk.borrow(true);
     if(mode.endsWith('duplicates'))live()._pendingTinyiTopics.push({...original});
     if(mode.endsWith('late-attendee'))ch._exiled=true;
     let opened=0,work;
     const phase2=c._ty3_phase2_run,speech=c._ty3_safeGenSpeech,silentSpeech=async()=>null;
     c._ty3_phase2_run=function(){opened++;return work=phase2();};
     c._ty3_safeGenSpeech=silentSpeech;c._ty3_handlePlayerInterject=async()=>false;
     c._ty3_phase1_startDebate();
     if(!nativeSeal&&!mode.endsWith('positive')){
       assert.equal(opened,0);assert.equal(count(),mode.endsWith('duplicates')?2:1);
       assert(!sealed());assert.equal(stage6().length,0);after();assert.equal(unexpected,0);
       return console.log('PASS late authority or attendance does not consume, open, or disclose the original',mode);
     }
     assert.equal(opened,1);assert(work);
     assert.equal(count(),0);assert(!JSON.stringify(c.CY._ty2._publicMeta).includes(reply));
     const mark=sealed();assert.equal(mark.paper,id);assert.equal(mark.queue,original._memTinyiId);
     assert.equal(mark.day,1);assert.equal(mark.actor,'char_jianyan1_01');
     assert.equal(m(live())._commitApplied,currentReceipt);assert.equal(stage6().length,0);
     if(nativeSeal){
       await work;
       assert(c.CY._ty2.roundNum>=4);
       const deferred=mode.includes('-seal-deferred-');
       const noSeal=mode.endsWith('defer')||deferred;
       if(deferred)c._ty2_enterDecide();
       if(mode.endsWith('before-defer'))m(live()).public=false;
       const deferAction=element('cy-footer')?.innerHTML.match(/onclick="(_ty2_decide\('defer'\))"/)?.[1];
       if(deferred){assert(deferAction);await vm.runInContext(deferAction,c);}
       else await c._ty2_decide(noSeal?'defer':'majority');
       if(deferred){
         const delayed=()=>q(live())[0], paper=()=>m(live()), held=()=>live()._ccHeldItems||[];
         if(mode.endsWith('before-defer')){
           assert.equal(count(),0);assert(!live()._pendingTinyiTopics.some(x=>x.from==='廷议延议'));
           assert(!paper()._nativeOpeningCourtDefer);assert.equal(stage6().length,0);
           return console.log('PASS original lost publicity before defer; stale decision cannot queue a freeform paper');
         }
         assert.equal(count(),1,'actual native defer must retain the same original in the pending book');
         const proof=paper()._nativeOpeningCourtDefer;
         assert(proof&&proof.paper===id&&proof.queue===original._memTinyiId);
         assert.deepEqual(delayed()._nativeOpeningCourtDefer,proof);
         assert(!JSON.stringify(delayed()).includes(reply)&&!JSON.stringify(delayed()).includes(raw.content.slice(0,24)));
         assert.equal(proof.turn,1);assert.equal(proof.day,1);assert.equal(held().length,0);
         assert.equal(stage6().length,0);assert(!paper()._nativeOpeningCourtSeal);
         assert.equal(live()._courtRecords.filter(x=>x.decision?.mode==='defer').length,1);
         await vm.runInContext(deferAction,c);
         assert.equal(count(),1);assert.equal(live()._courtRecords.filter(x=>x.decision?.mode==='defer').length,1);
         const useCourt=()=>{c.document=setup.document;c._$=id=>c.document.getElementById(id);c.getComputedStyle=setup.ctx.getComputedStyle;};
         const shut=()=>{if(element('ty3-preaudit-bg'))c._ty3_paCancel();else c.closeChaoyi();Object.assign(c,deskDOM);};
         shut();useCourt();assert(C.begin('tinyi'));
         assert(!element('ty3-preaudit-bg')._ty3PendingRows.includes(delayed()),'not due in the original period');
         shut();
         Object.assign(c.P.ai,{key:'',url:'',model:''});c.localStorage.removeItem('tm_api');
         const events=[];c.openGenericModal=(title,html)=>{if(title==='历史事件')events.push(html);};c.closeModal=no;
         async function days(to){
           while(T.now(live())<to){
             const tick=await K.stepDay(live(),{silent:true,hasKey:false});assert(tick.ok,tick.reason);
             for(const html of events.splice(0)){
               const hit=html.match(/applyEventBranch\('([^']+)', 0\)/);if(hit)c.applyEventBranch(hit[1],0);
             }
             const evt=c.readRefereeSongCouncil?.();
             if(evt?.choices?.length&&!evt.receipt)assert(c.chooseRefereeSongCouncil(evt.choices[0].index)?.ok);
           }
         }
         await days(30);assert.equal(live().turn,2);
         assert(await c.SaveManager.saveToSlot(1));assert(await c.SaveManager.loadFromSlot(1));
         assert(await c.SaveManager.saveToSlot(1));assert(await c.SaveManager.loadFromSlot(1));
         const candidate=delayed();assert.deepEqual(candidate._nativeOpeningCourtDefer,proof);
         if(mode.endsWith('copy')){
           const originalSlot=await db.load('slot_1');
           c.FileReader=class{readAsText(){this.onload({target:{result:JSON.stringify({gameState:originalSlot.gameState})}});}};
           assert(await c.SaveManager.importSave({},2));assert(await c.SaveManager.loadFromSlot(2));
           assert(!paper()._nativeOpeningCourtDefer);
           useCourt();assert(C.begin('tinyi'));assert(!element('ty3-preaudit-bg')._ty3PendingRows.some(x=>x._memId===id));
           shut();assert(await c.SaveManager.loadFromSlot(1));
         }
         if(mode.endsWith('cap')){
           for(let i=0;i<24;i++){
             const topic='新来例议'+String.fromCharCode(0x4e00+i)+'项';
             assert(c._ty3_pushPendingTinyiTopic({topic},topic,[]));
           }
           assert.equal(live()._pendingTinyiTopics.length,24);assert.equal(count(),0);
         }
         if(mode.endsWith('duplicate')){
           live()._pendingTinyiTopics.push({...delayed()});
           useCourt();assert(C.begin('tinyi'));
           assert(!element('ty3-preaudit-bg')._ty3PendingRows.some(x=>x?._memId===id));assert.equal(count(),2);
           shut();return console.log('PASS ambiguous pending original is neither picked nor reconstructed');
         }
         useCourt();assert(C.begin('tinyi'));
         const view=element('ty3-preaudit-bg');
         assert(!c.CY._ty3_paMeta?._nativeOpeningCourtDefer,'next-period deferred original must not be auto-selected');
         assert(view.innerHTML.includes('原奏延议'));
         const pickOriginal=()=>{
           const i=element('ty3-preaudit-bg')._ty3PendingRows.findIndex(x=>x?._memId===id);
           assert(i>=0);c._ty3_paPickPending({value:String(i)});
         };
         if(mode.endsWith('same-title')){
           pickOriginal();const visible=element('ty3-pa-topic').value;
           c._ty3_paNewTopic();assert.equal(c.CY._ty3_paMeta,null);assert.equal(element('ty3-pa-topic').value,visible);
           c._ty3_paChoose('public');assert(element('ty3-seating-bg'));assert.equal(count(),1);
           c._ty3_phase1_startDebate();await work;c._ty2_enterDecide();
           await c._ty2_decide('defer');
           const loose=live()._pendingTinyiTopics.find(x=>x.from==='廷议延议'&&!x._memId);
           assert(loose&&loose.topic===visible&&!loose._nativeOpeningCourtDefer);
           assert.equal(count(),1);assert(deferred&&delayed()._nativeOpeningCourtDefer);
           assert(!paper()._nativeOpeningCourtSeal);shut();
           return console.log('PASS ordinary same-title defer is separate and does not consume or appropriate the original');
         }
         pickOriginal();assert.deepEqual(c.CY._ty3_paMeta._nativeOpeningCourtDefer,proof);
         const physicallyQueued=mode.endsWith('cap')?0:1;
         c._ty3_paChoose('private');assert(element('ty3-preaudit-bg'));assert.equal(count(),physicallyQueued);
         if(mode.endsWith('late-privacy')||mode.endsWith('seat')||mode.endsWith('preview')){
           if(mode.endsWith('late-privacy'))paper().visibility='private';
           else if(mode.endsWith('preview'))desk.borrow(true);
           else assert(c.TM.Player.possess(actor(live()).id).ok);
           c._ty3_paChoose('public');
           assert(!element('ty3-seating-bg'));assert.equal(count(),1);
           assert.deepEqual(paper()._nativeOpeningCourtDefer,proof);assert.equal(stage6().length,0);
           return console.log('PASS a restricted original or borrowed seat cannot revive the queued original',mode);
         }
         c._ty3_paChoose('public');assert(element('ty3-seating-bg'));assert.equal(count(),physicallyQueued);
         const inFlight=mode.endsWith('-inflight'),ordinaryStream=c.callAIMessagesStream,lateLine='已退朝旧卷的固定迟到陈词';
         const interject=mode.endsWith('-interject'), ordinaryCall=c.callAI, seenBubbles=[];
         let replyRelease,abandonedSignal,oldInterject;
         const askInDecide=ask=>{
           c._ty2_enterDecide();
           const action=element('cy-footer').innerHTML.match(/onclick="(_ty2_playerInterjectMidDecide\(\))"/)?.[1];
           assert(action);
           c.prompt=()=>ask;
           return vm.runInContext(action,c);
         };
         if(inFlight){
           c.P.ai.key='offline-court-fixture-only';c._ty3_safeGenSpeech=speech;
           c.callAIMessagesStream=(_rows,_tokens,options)=>new Promise(resolve=>{replyRelease=resolve;abandonedSignal=options.signal;});
         }
         c._ty3_phase1_startDebate();
         const abandonedWork=work;
         if(inFlight)await until(()=>replyRelease,'actual native court speech did not enter its fixed stream');
         else await work;
         assert.equal(count(),0);assert.equal(opened,2);assert.equal(paper()._nativeOpeningCourtAdmission.turn,2);
         assert.equal(stage6().length,0);assert.equal(held().length,0);
         if(interject){
           const witness=c.CY._ty2.attendees[0];assert(witness);
           const bubble=c.addCYBubble;
           c.addCYBubble=(...args)=>{seenBubbles.push(args);return bubble(...args);};
           c.callAI=prompt=>{
             assert(prompt.includes('廷议')&&prompt.includes(witness));
             return new Promise(resolve=>{replyRelease=resolve;});
           };
           oldInterject=askInDecide(witness+'，请申说。');
           await until(()=>replyRelease,'the named official reached the actual shared response');
         }
         if(mode.includes('-abandon')){
           const records=(live()._courtRecords||[]).length,tracker=(live()._edictTracker||[]).length,used=c.CY._ty2;
           assert(!used.decision&&element('chaoyi-modal'),'actual NewUI retire is available on the reopened hearing');
           if(mode.endsWith('-limited'))paper().public=false;
           C.close();C.close();
           assert(!element('chaoyi-modal'));
           assert.equal(count(),physicallyQueued,'an interrupted reopened hearing must not duplicate or lose its original');
           assert.equal(paper()._nativeOpeningCourtAdmission.turn,1);
           await c._ty2_decide('majority'); // A detached vote must not grade the closed chamber.
           if(inFlight){
             assert(abandonedSignal.aborted);c.P.ai.key='';c._ty3_safeGenSpeech=silentSpeech;c.callAIMessagesStream=ordinaryStream;
           }
           assert.equal((live()._courtRecords||[]).length,records);
           assert.equal((live()._edictTracker||[]).length,tracker);assert(!paper()._nativeOpeningCourtSeal);
           assert.equal((live().tinyi?.followUpQueue||[]).length,0);
           if(physicallyQueued)assert.deepEqual(delayed()._nativeOpeningCourtDefer,proof);
           assert(!used.decision);
           if(!inFlight){
             shut();assert(await c.SaveManager.saveToSlot(1));assert(await c.SaveManager.loadFromSlot(1));
             useCourt();
           }
           assert(C.begin('tinyi'));
           if(mode.endsWith('-limited')){
             assert(!element('ty3-preaudit-bg')._ty3PendingRows.some(x=>x?._memId===id));
             shut();delete paper().public;useCourt();assert(C.begin('tinyi'));
           }
           pickOriginal();assert.deepEqual(c.CY._ty3_paMeta._nativeOpeningCourtDefer,proof);
           c._ty3_paChoose('public');assert(element('ty3-seating-bg'));
           c._ty3_phase1_startDebate();await work;
           assert.equal(count(),0);assert.equal(opened,3);assert(!c.CY._ty2.decision);
           if(inFlight){
             const replacement=c.CY._ty2,phase=replacement.currentPhase,round=replacement.roundNum;
             replyRelease(JSON.stringify({line:lateLine,stance:'支持',confidence:90}));await abandonedWork;
             assert.equal(c.CY._ty2,replacement);assert.equal(replacement.currentPhase,phase);assert.equal(replacement.roundNum,round);
             assert(!JSON.stringify(live().jishiRecords||[]).includes(lateLine));
           }
           if(interject){
             const replacement=c.CY._ty2,phase=replacement.currentPhase,round=replacement.roundNum,
               before=(live().jishiRecords||[]).length,footer=element('cy-footer').innerHTML;
             replyRelease(JSON.stringify({line:lateLine,newStance:'反对'}));await oldInterject;
             assert.equal((live().jishiRecords||[]).length,before,'a reply from the detached hearing must not write even under the same case');
             assert(!seenBubbles.some(b=>String(b[1]).includes(lateLine)));
             assert.equal(c.CY._ty2,replacement);assert.equal(replacement.currentPhase,phase);
             assert.equal(replacement.roundNum,round);assert.equal(element('cy-footer').innerHTML,footer);
             const freshLine='本次原庭具名臣员的固定回言',member=replacement.attendees[0];let calls=0;
             c.callAI=async prompt=>{
               assert(prompt.includes('廷议')&&prompt.includes(member));calls++;
               return JSON.stringify({line:freshLine,newStance:'支持'});
             };
             await askInDecide(member+'，请当前再陈。');
             assert.equal(calls,1);
             assert.equal((live().jishiRecords||[]).filter(r=>r.npcSaid===freshLine&&r.char===member).length,1);
             assert.equal(seenBubbles.filter(b=>String(b[1]).includes(freshLine)).length,1);
             assert.equal(replacement.currentPhase,'decide');
             c.callAI=ordinaryCall;
           }
         }
         await c._ty2_decide('majority');
         if(mode.endsWith('-voted')){
           await until(()=>element('ty3-draft-bg'),'the authorized human vote reaches the actual document route');
           const saved=paper()._nativeOpeningCourtAdmission,already=live()._courtRecords.length;
           C.close();
           assert.equal(count(),0);assert.equal(paper()._nativeOpeningCourtAdmission,saved);
           assert.equal(live()._courtRecords.length,already);assert(!paper()._nativeOpeningCourtSeal);
           return console.log('PASS already voted original is not returned as unruled or forged into a seal');
         }
         const draft=await until(()=>element('ty3-draft-bg'),'the reopened original must offer a fresh draft');
         const documentRoute=draft.innerHTML.match(/onclick="(_ty3_phase5_skip\(\))"/)?.[1];
         assert(documentRoute);vm.runInContext(documentRoute,c);
         const panel=await until(()=>element('ty3-seal-bg'),'the reopened original must offer a fresh seal');
         const action=panel.innerHTML.match(/onclick="(_ty3_phase6_doSeal\(false\))"/)?.[1];
         assert(action);
         const constants=c.scriptData||c.P;
         constants.engineConstants={...constants.engineConstants,tinyiFollowUpDelay:1};
         vm.runInContext(action,c);vm.runInContext(action,c);
         const signed=paper()._nativeOpeningCourtSeal;
         assert(signed&&signed.paper===id&&signed.queue===proof.queue&&signed.status==='issued');
         assert.equal(signed.turn,2);assert.equal(signed.followUpTurn,3);assert.equal(stage6().length,1);
         assert.equal(held().length,0);assert(!paper()._nativeOpeningCourtReviewSeal);
         shut();assert(await c.SaveManager.saveToSlot(1));assert(await c.SaveManager.loadFromSlot(1));
         c._ty3_enqueueTinyiFollowUp({topicId:'unrelated-review',topic:'其他普通廷议',grade:'A',sealStatus:'issued',dueTurn:3});
         await days(60);assert.equal(live().turn,3);
         c._ty3_phase7_runFollowUpQueue(); // Actual ordinary follow-up consumer, also used after ordinary inference.
         const receipt=(live().tinyi.followUpQueue||[]).filter(x=>x.topicId===signed.track);
         assert.equal(receipt.length,1,'no grade-only consumer can clear the delayed original');
         assert.equal(receipt[0]._nativeOpeningCourtFollowReached.day,60);
         assert(!(live()._turnReport||[]).some(x=>x.type==='tinyi_follow_up'&&x.topicId===signed.track));
         assert((live()._turnReport||[]).some(x=>x.type==='tinyi_follow_up'&&x.topicId==='unrelated-review'&&x.outcome==='fulfilled'));
         assert(c._ty3ReadOriginalCourtDue(live())?.text.includes('尚无可核'));
         assert(await c.SaveManager.saveToSlot(1));assert(await c.SaveManager.loadFromSlot(1));
         if(interject){
           assert(!live().jishiRecords.some(r=>r.npcSaid===lateLine));
           assert.equal(live().jishiRecords.filter(r=>r.npcSaid==='本次原庭具名臣员的固定回言').length,1);
         }
         assert.equal(c._ty3ReadOriginalCourtDue(live())?.day,60);assert.equal(unexpected,0);
         return console.log('PASS exact original defer, reopen and second human decision retain evidence; actual due month cannot guess execution',mode);
       }
       if(noSeal){
         assert.equal(stage6().length,0);assert(!m(live())._nativeOpeningCourtSeal);
         assert.equal(unexpected,0);
         return console.log('PASS genuine ordinary defer is not an original court seal');
       }
       const draft=await until(()=>element('ty3-draft-bg'),'actual deliberation did not offer the draft');
       assert(draft.innerHTML.includes('_ty3_phase5_pick'));
       const beforeEdicts=(live().edicts||[]).length,beforeIssue=(live().tinyi?.followUpQueue||[]).length,
         beforeHeld=(live()._ccHeldItems||[]).length;
       c._ty3_phase5_pick(ch.name,'proposer');
       const seal=await until(()=>element('ty3-seal-bg'),'actual draft did not reach signature');
       assert(seal.innerHTML.includes('_ty3_phase6_doSeal'));
       if(blockedSeal){
         assert(c.CY._ty3_seal_ctx.hostile?.holdProb>0);assert(seal.innerHTML.includes('听天由命'));
         c.CY._ty3_seal_ctx.roll=0; // The actual probability path takes its blocked branch.
       }
       if(!ccReview&&mode.endsWith('late'))m(live()).public=false;
       if(mode.endsWith('bypass')){
         c._ty3_phase6_recordSeal('issued',c.CY._ty3_seal_ctx,{});
         assert(!m(live())._nativeOpeningCourtSeal);
         assert.equal(stage6().filter(x=>x._nativeOpeningCourtSeal).length,0);
         const prior=stage6().length,queued=(live().tinyi?.followUpQueue||[]).length;
         c._ty3_phase6_doSeal(false);
         assert.equal(stage6().length,prior);assert.equal((live().tinyi?.followUpQueue||[]).length,queued);
         assert(!m(live())._nativeOpeningCourtSeal);
         return console.log('PASS non-UI tail has no original certified seal or second charge');
       }
       c._ty3_phase6_doSeal(false);
       if(!ccReview&&mode.endsWith('late')){
         assert(!m(live())._nativeOpeningCourtSeal);assert.equal(stage6().length,0);
         assert.equal((live().tinyi?.followUpQueue||[]).length,beforeIssue);
         assert.equal((live().edicts||[]).length,beforeEdicts);assert.equal(unexpected,0);
         return console.log('PASS a late change in original visibility keeps seal and agenda unmodified');
       }
       const native=m(live())._nativeOpeningCourtSeal;
       assert(native,'only the real signature control binds the actual seal to the underlying original memorial');
       const r=stage6().find(x=>x.id===native.seal),actual=c.CY._ty3.sealedEdict;
       assert(r&&r.id===actual.id&&r.status===actual.status);
       assert.equal(native.paper,id);assert.equal(native.status,blockedSeal?'blocked':'issued');
       assert.equal(native.day,1);assert.equal(native.queue,original._memTinyiId);
       const resultingQueue=beforeIssue+(blockedSeal?0:1);
       assert.equal((live().tinyi?.followUpQueue||[]).length,resultingQueue);assert.equal((live().edicts||[]).length,beforeEdicts);
       assert.equal((live()._ccHeldItems||[]).length,beforeHeld+(blockedSeal?1:0));
       c._ty3_phase6_doSeal(false);assert.equal(stage6().length,1);assert.equal((live().tinyi?.followUpQueue||[]).length,resultingQueue);
       c.closeChaoyi();Object.assign(c,deskDOM);
       for(let i=0;i<2;i++){assert(await c.SaveManager.saveToSlot(1));assert(await c.SaveManager.loadFromSlot(1));}
       const {distinctVol}=compile('ui/adapter/select.js',{},'{distinctVol}');
       const arc=compile('ui/adapter/archive.js',{turnTag:String,distinctVol},'{catalog}');
       const rows=()=>arc.catalog().filter(x=>x.type==='原奏廷议实录');
       const dues=()=>arc.catalog().filter(x=>x.type==='原奏复评到期');
       async function originalDue(signed){
         const enabled=!mode.endsWith('manual'),limited=mode.endsWith('late-source');
         const due=signed.followUpTurn,day=(due-1)*30;
         const main=()=>live().tinyi.followUpQueue.find(e=>e.topicId===signed.track);
         const count=()=>live().tinyi.followUpQueue.filter(e=>e.topicId===signed.track).length;
         const prev=T.now(live()),awaiting=[];
         // The signature fixture used a synthetic configured primary. The
         // following ordinary day-only segment intentionally has no provider
         // preference, including legacy optional faction inference.
         Object.assign(c.P.ai,{key:'',url:'',model:''});c.localStorage.removeItem('tm_api');
         // The Node DOM doesn't parse modal HTML. Keep the genuine history
         // events and exercise a fixed, named existing choice when it appears.
         c.openGenericModal=(title,html)=>{if(title==='历史事件')awaiting.push(html);};
         c.closeModal=no;
         function finishHistory(){
           for(const html of awaiting.splice(0)){
             const found=html.match(/applyEventBranch\('([^']+)', 0\)/);
             if(found)c.applyEventBranch(found[1],0);
           }
           const original=c.readRefereeSongCouncil?.();
           if(original?.choices?.length&&!original.receipt){
             const r=c.chooseRefereeSongCouncil(original.choices[0].index);
             assert(r?.ok,'actual original event stays playable during the offline day progression');
           }
         }
         assert.equal(due,signed.turn+(mode.includes('-review-follow')?1:6),
           'actual recorded delay; the original shipped interval is tested at six months');
         assert.equal(dues().length,0);assert(count()===1&&main());
         const ordinary=c._ty3_enqueueTinyiFollowUp({topicId:'ordinary-court-control',topic:'不相干普通廷议',
           grade:'A',sealStatus:'issued',dueTurn:due});
         assert.equal(ordinary.dueTurn,due);
         for(let d=prev+1;d<day;d++){
           const tick=await K.stepDay(live(),{silent:true,hasKey:false});
           assert(tick.ok,JSON.stringify([d,tick.reason]));
           finishHistory();
         }
         assert.equal(live().turn,due-1);assert.equal(dues().length,0);
         assert(!main()._nativeOpeningCourtFollowReached);
         if(limited){
           m(live()).accessPolicy='ruler';
           delete main()._nativeOpeningCourtFollowUp; // Old locally recorded receipt still identifies this track.
         }
         const tick=await K.stepDay(live(),{silent:true,hasKey:false,skipMonthly:!enabled});assert(tick.ok);
         if(!enabled)assert((await K.runMonthlySettlement(live(),{silent:true})).ok);
         else assert(tick.monthlyRan);
         assert.equal(T.now(live()),day);assert.equal(live().turn,due);
         const ending=()=>live()._turnReport.filter(q=>q?.type==='tinyi_follow_up');
         const ledger=()=>JSON.stringify([live().partyStrife,live().corruption]);
         const expected=enabled&&!limited;
         const all=c._ty3_phase7_runFollowUpQueue();
         assert.deepEqual(Array.from(all,x=>[x.topicId,x.outcome]),[['ordinary-court-control','fulfilled']],
           'ordinary unrelated review follows its old result but sealed original is never inferred from grade');
         assert.equal(count(),1);
         assert(!ending().some(x=>x.topicId===signed.track));assert(ending().some(x=>x.topicId==='ordinary-court-control'));
         assert(!(live()._ty3_pendingReviewForPrompt||[]).some(x=>x.topicId===signed.track));
         const before=ledger();
         c._ty3_phase7_runFollowUpQueue();assert.equal(ledger(),before);assert.equal(count(),1);
         assert.equal(dues().length,expected?1:0);
         if(!expected){
           assert(!main()._nativeOpeningCourtFollowReached);
           return console.log('PASS no original day receipt under manual or no-longer-public source; genuine old case still reviews',mode);
         }
         const stamp=main()._nativeOpeningCourtFollowReached;assert(stamp&&stamp.day===day&&stamp.seal===signed.seal);
         assert.equal(dues()[0].when,'第 '+day+' 日');assert(dues()[0].text.includes('尚无可核')&&dues()[0].privateLocal);
         assert(!dues()[0].text.includes(raw.content.slice(0,13)));
         desk.borrow(true);assert.equal(dues().length,0);desk.borrow(false);assert.equal(dues().length,1);
         const row=stage6().find(x=>x.id===signed.seal);
         row.public=false;assert.equal(dues().length,0);delete row.public;
         assert(await c.SaveManager.saveToSlot(1));assert(await c.SaveManager.loadFromSlot(1));
         assert.equal(dues().length,1);assert.deepEqual(main()._nativeOpeningCourtFollowReached,stamp);
         const copy=c.TM.Referee.PublicHistory.portableWorld(live());
         assert.equal(copy.tinyi.followUpQueue.find(e=>e.topicId===signed.track)._nativeOpeningCourtFollowUp.copy,true);
         assert(!copy.tinyi.followUpQueue.find(e=>e.topicId===signed.track)._nativeOpeningCourtFollowReached);
         assert((await K.stepDay(live(),{silent:true,hasKey:false})).ok);assert.equal(dues().length,1);assert.equal(unexpected,0);
         return console.log('PASS actual due month records a local unverified execution line and no fabricated grade outcome',mode);
       }
       assert.equal(rows().length,1);
       assert.match(rows()[0].text,blockedSeal?/用印受阻.+留中.+不作已行/:/用印.+已排后续.+不作已行/);
       assert(!JSON.stringify(rows()).includes(reply));
       assert(!JSON.stringify(rows()).includes(raw.content.slice(0,45)));
       if(ccReview){
         const useCourt=()=>{c.document=setup.document;c._$=id=>c.document.getElementById(id);c.getComputedStyle=setup.ctx.getComputedStyle;};
         const normalDesk=()=>{c._ty3_paCancel();Object.assign(c,deskDOM);};
         const held=()=>live()._ccHeldItems.find(h=>h?.meta?.sealedEdict?.id===native.seal);
         const requeue=()=>element('ty3-preaudit-bg').innerHTML.match(/onclick="(_ty3QueueOriginalCourtReview\(\d+,\d+\))"/)?.[1];
         useCourt();assert(C.begin('tinyi'));assert(!requeue(),'a genuine initial block must not auto re-open in the same period');normalDesk();
         for(let d=2;d<=30;d++)assert((await K.stepDay(live(),{silent:true,hasKey:false})).ok);
         assert.equal(live().turn,2);
         if(mode.endsWith('positive')){
           assert(await c.SaveManager.saveToSlot(1));
           const old=await db.load('slot_1');
           // An earlier legitimately blocked local record did not yet have a
           // hold marker, but its true same-seal source is stripped on import.
           delete old.gameState.GM._ccHeldItems.find(h=>h?.meta?.sealedEdict?.id===native.seal)._nativeOpeningCourtHold;
           const file=JSON.stringify({gameState:old.gameState});
           c.FileReader=class{readAsText(){this.onload({target:{result:file}});}};
           assert(await c.SaveManager.importSave({},2));assert(await c.SaveManager.loadFromSlot(2));
           assert(held()?._nativeOpeningCourtHold?.copy);assert(!m(live())._nativeOpeningCourtSeal);
           useCourt();assert(C.begin('tinyi'));assert(!requeue());normalDesk();
           assert.equal(c._ty3_applyAIReissueTopics([{topic:held().topic}],{source:'ordinary-fixed-reply',deferOpen:true})[0].ok,false);
           assert(await c.SaveManager.loadFromSlot(1));
         }
         const originalHeld=held();assert(originalHeld&&originalHeld.topic);
         assert.equal(c._ty3_applyAIReissueTopics([{topic:originalHeld.topic}],{source:'ordinary-fixed-reply',deferOpen:true})[0].ok,
           false,'old supplemental topic suggestion cannot start this original');
         assert.equal(held(),originalHeld);assert.equal(count(),0);
         useCourt();assert(C.begin('tinyi'));const retired=requeue();
         assert(retired,'the actual Court preaudit provides human-only re-list by same seal');
         c._ty3_paCancel();assert(C.begin('tinyi'));
         const action=requeue();assert(action&&action!==retired);
         assert.equal(vm.runInContext(retired,c),false,'a detached earlier screen cannot re-list the new screen row');
         if(mode.endsWith('late')){
           m(live()).accessPolicy='ruler';assert.equal(vm.runInContext(action,c),false);
           assert(held()===originalHeld&&count()===0);assert.equal(stage6().length,1);
           normalDesk();return console.log('PASS late visibility invalidates a real original review click, without removing the held original',mode);
         }
         assert.equal(vm.runInContext(action,c),true);assert(!held());
         assert.equal(count(),1);assert.equal(vm.runInContext(action,c),false);
         assert.equal(stage6().length,1);assert.equal((live().tinyi?.followUpQueue||[]).length,beforeIssue);
         assert.equal((live().edicts||[]).length,beforeEdicts);
         const row=q(live())[0],p=m(live()),review=p._nativeOpeningCourtReview;
         assert.equal(review.prior,native.seal);assert.equal(review.day,30);
         assert.equal(row._nativeOpeningCourtReview.prior,native.seal);assert(!JSON.stringify(row).includes(reply));
         c._ty3_paChoose('private');assert(element('ty3-preaudit-bg'));assert.equal(count(),1);
         c._ty3_paChoose('public');assert(element('ty3-seating-bg'));assert.equal(count(),1);
         c._ty3_phase1_cancel();Object.assign(c,deskDOM);
         assert(await c.SaveManager.saveToSlot(1));assert(await c.SaveManager.loadFromSlot(1));
         assert.equal(count(),1);assert(!m(live())._nativeOpeningCourtReviewOpened);
         useCourt();assert(C.begin('tinyi'));c._ty3_paPickPending({value:'0'});
         assert.equal(c.CY._ty3_paMeta,q(live())[0]);
         c._ty3_paChoose('public');assert(element('ty3-seating-bg'));
         c._ty3_phase1_startDebate();await work;
         assert.equal(count(),0);assert.equal(m(live())._nativeOpeningCourtReviewOpened.turn,2);assert.equal(stage6().length,1);
         await c._ty2_decide('majority');
         const draft2=await until(()=>element('ty3-draft-bg'),'actual original review did not reach a fresh draft');
         assert(draft2.innerHTML.includes('_ty3_phase5_pick'));
         c._ty3_phase5_pick(actor(live()).name,'proposer');
         const seal2=await until(()=>element('ty3-seal-bg'),'actual original review did not reach a fresh signature');
         assert(seal2.innerHTML.includes('_ty3_phase6_doSeal'));
         c.CY._ty3_seal_ctx.roll=.999999;
         // Exercise the separately signed reissue through the real author
         // knob before sealing. Its shortened interval stays below the
         // no-model max; the other positive uses the shipping six months.
         if(mode.includes('-review-follow')){
           const src=c.scriptData||c.P;
           src.engineConstants={...src.engineConstants,tinyiFollowUpDelay:1};
           assert.equal(c._ty3_getTinyiFollowUpDelay(),1);
         }
         c._ty3_phase6_doSeal(false);
         const finished=m(live())._nativeOpeningCourtReviewSeal;
         assert(finished&&finished.prior===native.seal);
         assert.equal(finished.status,'reissued');assert.deepEqual(m(live())._nativeOpeningCourtSeal,native);
         assert.equal(stage6().length,2);assert.equal(stage6()[1].id,finished.seal);
         assert.equal((live().tinyi?.followUpQueue||[]).length,beforeIssue+1);
         assert.equal((live().edicts||[]).length,beforeEdicts);
         c._ty3_phase6_doSeal(false);assert.equal(stage6().length,2);
         c.closeChaoyi();Object.assign(c,deskDOM);
         assert(await c.SaveManager.saveToSlot(1));assert(await c.SaveManager.loadFromSlot(1));
         assert.deepEqual(m(live())._nativeOpeningCourtReviewSeal,finished);
         assert.deepEqual(m(live())._nativeOpeningCourtSeal,native);
         assert.equal(rows().length,1,'the actual prior block is still a fact');assert.equal(unexpected,0);
         if(mode.includes('-review-follow'))return originalDue(finished);
         const copy=c.TM.Referee.PublicHistory.portableWorld(live());
         assert(!m(copy)._nativeOpeningCourtReviewSeal);assert(!m(copy)._nativeOpeningCourtReview);
         return console.log('PASS actual held original can only be reviewed after a fresh genuine human re-list, re-open and second signature',mode);
       }
       if(mode.includes('-seal-follow'))return originalDue(native);
       r.status=blockedSeal?'issued':'blocked'; // earlier document, never authoritative on this reopened copy
       assert.equal(rows().length,1);
       const current=stage6()[0],textBefore=rows()[0].text;
       current.visibility='private';assert.equal(rows().length,0);delete current.visibility;
       m(live()).accessPolicy='ruler';assert.equal(rows().length,0);delete m(live()).accessPolicy;
       assert.equal(rows()[0].text,textBefore);
       const copy=c.TM.Referee.PublicHistory.portableWorld(live());
       assert(!m(copy)._nativeOpeningCourtSeal);assert(!copy._courtRecords.find(x=>x.id===native.seal)._nativeOpeningCourtSeal);
       assert.equal(unexpected,0);
       return console.log('PASS actual human court signature links a durable same-ID original, then official archive shows only the factual sealed outcome, not issuance as implementation',mode);
     }
     c._ty3_phase1_startDebate();assert.equal(opened,1);assert.equal(sealed(),mark);
     c.CY._abortChaoyi=true;await work;
     c.closeChaoyi();Object.assign(c,deskDOM);
     assert(await c.SaveManager.saveToSlot(1));assert(await c.SaveManager.loadFromSlot(1));
     assert.deepEqual(sealed(),mark);assert.equal(count(),0);assert.equal(stage6().length,0);
     const copy=c.TM.Referee.PublicHistory.portableWorld(live());
     assert(!m(copy)._nativeOpeningCourtAdmission);assert.equal(q(copy).length,0);
     assert.equal(unexpected,0);
     return console.log('PASS original official paper is admitted only once from actual NewUI court, with local saving, no invented seal or action');
   }
   return console.log('PASS authentic Song docket seals its ordinary effects and still-pending agenda once',mode);
 }
 if(officialTax){
   const F=c.FiscalEngine,TS=c.TM.TaxPolicy,seat=c.TM.Referee.Pending.playerSeat(g);
   const region='div_pref_ming_01_01',tile='ming-01-p01',name='顺天府',paper=name+'免田赋一个月。';
   const monthly=mode.startsWith('official-tax-actual-month'),manualMonth=mode==='official-tax-actual-month-manual';
   const land=G=>G.adminHierarchy.player.divisions[0],maps=G=>G.mapData.regions.find(r=>r.id===tile);
   assert.equal(land(g).children[0].id,region);assert.equal(land(g).prefectures[0].id,region);
   assert.equal(maps(g).factionId,seat.f.id);
   assert.equal(land(g).children[0].factionId,seat.f.id,'ordinary original start fills proved faction names, not the fixture');
   const originals=['land_silver','liaoxiang','caoliang'];
   const book=F.taxPolicyCatalog(g),taxes=originals.map(id=>book.find(t=>t.id===id));
   assert.deepEqual(taxes.map(t=>t.id),originals);
   assert.equal(taxes[0].name,'田赋折银（条编）');assert.equal(taxes[0].rate,0.014);assert.equal(taxes[0].storeAs,'money');
   assert.equal(taxes[1].rate,0.009);assert.equal(taxes[2].storeAs,'grain');
   if(mode==='official-tax-real-duplicate')
     land(g).prefectures[0].economyBase=structuredClone(land(g).children[0].economyBase);
   if(mode==='official-tax-other-owner')maps(g).taxAuthorityFactionId='other-faction';
   if(mode==='official-tax-second-land')g.fiscalConfig.taxList.push({...taxes[0],id:'another-actual-land',name:'另项田赋'});
   const readElement=c.document.getElementById.bind(c.document),form={value:paper};
   c.document.getElementById=k=>k==='edict-polished-text'?form:readElement(k);
   c._edictEl=k=>c.document.getElementById(k);
   const E=vm.runInContext('(function(){'+src('ui/adapter/edict.js')+';return {applyPolished,clearDraft};})()',c);
   E.applyPolished(paper,'replace');E.clearDraft();form.value='';
   const edict=g.edicts.at(-1),archives=civilArchive(c,desk),page=open();
   assert.equal(edict.status,'promulgated');assert.equal(edict.text,paper);assert.equal(archives().length,0);
   if(['official-tax-real-duplicate','official-tax-other-owner','official-tax-second-land'].includes(mode)){
     assert(!desk.select(page,label));assert.equal(wires,0);assert.equal(g.fiscalConfig.taxPolicies?.length||0,0);
     assert.deepEqual((await read()).slice(0,2),[null,null]);
     return console.log('PASS only exact owned official tax leaf may take the original signed policy',mode);
   }
   assert(desk.select(page,label),text(page.opts.content));
   const calc=(noPolicy=false)=>{
     const G=c.GM,raw=noPolicy?{...G,fiscalConfig:{...G.fiscalConfig,taxPolicies:[]}}:G,[a,b]=land(G).children;
     return [a,b,a,a].map((d,i)=>F.assessTax(d,taxes[[0,0,1,2][i]],
       {game:raw,accountingV2:true,turnDays:1,turnFracOfYear:1/360,fiscalConfig:raw.fiscalConfig}));
   };
   const base=calc();assert(base.every(n=>n>0),JSON.stringify(base));
   const amounts=G=>JSON.stringify([G.guoku,G.neitang,G._publicTreasuryTransfers,G.activeProjects]);
   const before=amounts(g),matter='p/1/fiscal/day-land-tax',fact=
     name+'田赋按原旨全免：第 '+initial+' 日起，至第 '+(initial+30)+' 日恢复原规；未拨款。';
   const acts=[['inspectDayLandTax',{matter}],['applyDayLandTax',{matter}],...
     c.TM.Referee.Intake.dayFacets.map((_,i)=>['closeMatter',{matter:'p/1/facet/day-'+i,account:'本面只核日窗，不追加政务事实'}])];
   let receipt,step=0,taxAudits=0,stories=0,storyReminders=0;
   const historian=mode.startsWith('official-tax-historian-'),lateStory=mode.endsWith('-late'),
     stray='另从太仓拨出银十万；不得把这句写入原账。';
   const initialStory=mode.startsWith('official-tax-historian-first-'),firstBudget=mode.endsWith('-first-budget'),
     firstHard=mode.endsWith('-first-source')||mode.endsWith('-first-auth')||mode.endsWith('-first-cancel');
   const storyBudget=mode.endsWith('-budget'),storyUnavailable=mode.endsWith('-http'),retries=new Set();
   let initialWires=0;
   if(storyBudget){
     const chooser=pick(page.opts.content,n=>n?.props?.id==='configured-referee-wire-limit');
     assert(chooser);chooser.props.onchange({target:{value:'16'}});
   }
   if(historian)observeCivilWire=(body,wire)=>{
     if(storyBudget&&retries.size<(firstBudget?7:6)&&!retries.has(wire)){
       retries.add(wire);
       return new Response('fixture-available-on-retry',{status:503,headers:{'Retry-After':'0'}});
     }
     if(body.messages.some(m=>m.role==='system'&&m.content.includes('【史官补编】'))){
       storyReminders++;
       if(storyUnavailable)return new Response('fixture-optional-unavailable',{status:503,headers:{'Retry-After':'0'}});
     }
     if(initialStory&&body.messages.some(m=>m.role==='system'&&m.content.includes('另一位史官'))){
       initialWires++;
       if(mode.endsWith('-first-source'))c.GM.edicts.find(e=>e.id===edict.id).public=false;
       if(mode.endsWith('-first-cancel')){
         const stop=pick(desk.last().opts.content,n=>n?.tag==='button'&&text(n)==='请求停止');
         assert(stop,'cancel from the actual configured progress sheet');stop.props.onclick();
       }
       return new Response('synthetic first historian unavailable',{status:mode.endsWith('-first-auth')?401:503,headers:{'Retry-After':'0'}});
     }
   };
   const answer=(text,toolCalls=[])=>({ok:true,text,assistant:{role:'assistant',text,toolCalls}});
   judge=(packet,opts)=>{
     if(opts.id==='referee-clock-tax-audit'){
       taxAudits++;
       const data=JSON.parse(packet.messages[0].text);receipt=data.receipt;
       assert.equal(c.GM.fiscalConfig.taxPolicies[0].sourceId,'edict:'+edict.id);
       assert.deepEqual(calc(),[0,...base.slice(1)]);
       assert.equal(amounts(c.GM),before,'register only a duty; do not touch cash');
       return answer(JSON.stringify({accept:true,receipt}));
     }
     if(opts.id==='referee-chronicle'){
       stories++;
       assert.deepEqual(JSON.parse(packet.messages[0].text),{turn:1,rows:[{id:receipt,fact}]});
       if(historian&&stories===2&&lateStory)c.GM.edicts.find(e=>e.id===edict.id).public=false;
       if(historian&&(stories===1||mode.endsWith('-fallback')))return answer(stories===1?
         JSON.stringify({order:['r999'],style:'annal'}):stray);
       return answer(JSON.stringify({order:[receipt],style:'annal'}));
     }
     const next=acts[step++];
     return next?answer('',[{id:'author-land-'+step,name:next[0],input:next[1]}]):answer('仅核实原田赋。');
   };
   if(mode==='official-tax-final'||mode==='official-tax-closeout-canonical'||mode==='official-tax-closeout-force-canonical'){
     const save=db.saveManyAtomic;
     db.saveManyAtomic=function(...args){
       for(const row of args[0]){
         if(mode==='official-tax-final')maps(row.gameState.GM).taxAuthorityFactionId='other-faction';
         else {
           const note=row.gameState.GM._aiMemory.find(n=>n?._refereeDayCloseout?.kind==='land-tax')._refereeDayCloseout;
           const key=mode.includes('-force-')?'receiptOnlyBy':'recordedBy';
           assert.match(note[key],/^r[1-9]\d*$/);
           note[key]='r999';
         }
       }
       return save.apply(this,args);
     };
   }
   await desk.click(page,label);
   const pair=await read();assert.equal(unexpected,0);
   assert.equal(taxAudits,1,'the one bounded reminder does not replay the original writer');
   if(initialStory){
     assert.equal(step,8,'the player does not repeat the genuine decision, independent check, or five faces');
     assert.equal(stories,0);assert.equal(storyReminders,0);
     if(firstHard){
       assert.equal(initialWires,1);
       assert.deepEqual(pair.slice(0,2),[null,null]);assert.equal(c.GM.fiscalConfig.taxPolicies?.length||0,0);
       assert.equal(desk.notices.filter(([type,row])=>type==='kernel:toast'&&row.text.includes('仅保留已核原凭')).length,0);
       if(mode.endsWith('-first-auth'))assert(desk.notices.some(([type,row])=>type==='kernel:toast'&&row.text.includes('401')));
       return console.log('PASS genuine loss of authority or hard provider failure cannot seal a day',mode);
     }
     assert(pair[0]&&pair[1],'true optional historian outage must not undo an independently audited world decision');
     assert.equal(initialWires,firstBudget?0:1,'no retry/reformat after failed original transport, no attempt without approved budget');
     if(firstBudget){assert.equal(retries.size,7);assert.equal(wires,16);}
     assert.equal(desk.notices.filter(([type,row])=>type==='kernel:toast'&&row.text.includes('史官未能成篇')&&
       row.text.includes('仅保留已核原凭')).length,1);
     assert(!pair[0].gameState.GM._aiMemory.at(-1)._refereeDayCloseout.compilation);
   }
   if(historian&&!initialStory){
     assert.equal(stories,storyBudget||storyUnavailable?1:2,'the first confirmed historian answer is not sent for ranking again without budget');
     assert.equal(storyReminders,storyBudget?0:1,'only one original-evidence correction, no repeat after temporary error');
     if(storyBudget){
       assert.equal(retries.size,6);assert.equal(wires,16);
       assert(desk.notices.some(([type,row])=>type==='kernel:toast'&&row.text.includes('16 / 16')));
     }
     assert.equal(desk.notices.filter(([type,row])=>type==='kernel:toast'&&row.text.includes('仅保留已核原凭')).length,
       mode.endsWith('-fallback')||storyBudget||storyUnavailable?1:0);
     assert.equal(step,8,'neither receipt, case write nor five faces replay on a story error');
     if(lateStory){
       assert.deepEqual(pair.slice(0,2),[null,null]);assert.equal(c.GM.fiscalConfig.taxPolicies?.length||0,0);
       return console.log('PASS correction cannot approve a real loss of original tax authority');
     }
     assert(!JSON.stringify(pair[0]?.gameState).includes(stray),'unverified historian prose is never saved');
   }
   const forced=mode==='official-tax-closeout-force',forceLate=mode.endsWith('-force-late');
   if(mode.startsWith('official-tax-closeout-')&&!mode.endsWith('-retry')&&!forced){
     assert(receipt,'the actual original has a distinct independent audit before the failed closeout');
     assert.equal(stories,mode.endsWith('-canonical')?1:0);
     assert.equal(pair.slice(0,2).filter(Boolean).length,0,'no actual dual-slot seal without the exact current-case closeout');
     assert.equal(closeoutCalls,mode.endsWith('-wrong')||mode.endsWith('-canonical')||forceLate?1:0);
     assert.equal(closeoutPrompts,mode==='official-tax-closeout-canonical'?0:1);
     assert.equal(c.GM.fiscalConfig.taxPolicies?.length||0,0);
     assert.equal(amounts(c.GM),before);
     assert(!c.GM._aiMemory?.some(n=>n?._refereeDayCloseout));
     assert.equal(c.GM.clock.lastInferenceDay,0);
     assert.equal(c.GM.edicts.find(e=>e.id===edict.id).status,'promulgated');
     desk.show();assert(desk.select(desk.last(),'普通推演'),'an unconfirmed trial cannot block the normal desk action');
     assert((await K.stepDay(c.GM,{silent:true,hasKey:false})).ok);
     assert.equal(T.now(c.GM),initial+1);
     return console.log('PASS lacking the current audited receipt rolls back the true official tax window',mode);
   }
   if(mode==='official-tax-final'){
     assert.deepEqual(pair.slice(0,2),[null,null]);assert.equal(c.GM.fiscalConfig.taxPolicies?.length||0,0);
     assert.equal(amounts(c.GM),before);return console.log('PASS final detached tax authority changes stop the real seal',mode);
   }
   assert.deepEqual(clocks(pair[0]),[1,initial,initial,1]);assert.deepEqual(pair[0].gameState,pair[1].gameState);
   for(const row of pair.slice(0,2)){
     const note=row.gameState.GM._aiMemory.find(x=>x._refereeDayCloseout?.kind==='land-tax')._refereeDayCloseout;
     const witness=forced?note.receiptOnlyBy:note.recordedBy;
     assert.equal(note.receipt,receipt);assert.match(witness,/^r[1-9]\d*$/);
     assert(![receipt,...note.checked].includes(witness));
     if(forced){assert(!note.recordedBy);assert.match(row.gameState.GM._aiMemory.find(x=>x._refereeDayCloseout===note).text,/不添记要/);}
     else assert(!Object.hasOwn(note,'receiptOnlyBy'));
   }
   assert.equal(closeoutCalls,1);assert.equal(closeoutPrompts,forced||mode.endsWith('-retry')?1:0);assert.equal(stories,initialStory?0:historian&&!storyBudget&&!storyUnavailable?2:1);
   assert.equal(desk.notices.filter(([type,row])=>type==='kernel:toast'&&row.text.includes('裁判选择仅封原凭、不添记要')).length,forced?1:0);
   assert.equal(amounts(c.GM),before);
   const q=c.GM.fiscalConfig.taxPolicies[0];
   assert.deepEqual([...q.taxIds],['land_silver']);assert.deepEqual([...q.regionKeys],[region,tile]);
   assert.deepEqual([...q.regionNames],[name]);assert.equal(q.sourceId,'edict:'+edict.id);
   assert.equal(c.GM.fiscalConfig.taxList.find(t=>t.id==='land_silver').name,'田赋折银（条编）');
   c.renderGameState=no;c.enterGame=no;assert(await c.SaveManager.loadFromSlot(0));
   assert.equal(archives().length,1);assert.equal(c.GM.fiscalConfig.taxPolicies.length,1);
   assert.deepEqual(calc(),[0,...calc(true).slice(1)]);
   assert.equal(c.TM.EdictOutcomes.collect(c.GM,{decree:paper},1).length,0,'real original cannot be resubmitted by ordinary prep');
   if(mode.startsWith('official-tax-memory-')){
     const G=c.GM, note=G._aiMemory.find(n=>n._refereeDayCloseout?.kind==='land-tax');
     assert(note);const raw=JSON.stringify(note),hard=mode.endsWith('-hard'),stale=mode.endsWith('-stale');
     const cp=c.getCompressionParams();
     const count=Math.max(cp.memHardLimit,cp.memCompressThreshold)+5;
     G._aiMemory.push(...Array.from({length:count},(_,i)=>({turn:1,
       id:'ordinary-memory-'+i,content:'普通旧记'+i+'：地方报来市廛；不作朝廷本窗新事实。'})));
     const recent=G._aiMemory.at(-1);
     if(hard){
       c._ensureMemoryFreshness(G); // Actual ordinary pre-SC1 memory owner.
       assert(G._aiMemory.some(n=>n._localFallback===true));
       assert(!G._memoryLayers.L1.some(n=>n._refereeDayCloseout));
     }else{
       const steward=c.TM.MemorySteward;
       // Real steward planning, wire payload, post-await source and save;
       // only the model response is fixed and no provider is contacted.
       const send=c.callAIMessages;
       c.P.ai.key='fixture-not-a-key';
       let requests=0,ordinaryAdded;
       c.callAIMessages=async(rows,_size,_signal,_tier,opts)=>{
         assert.equal(opts.id,'memory_steward');requests++;
         const sent=rows.map(x=>x.content).join('\n');
         assert(sent.includes('普通旧记0'));
         if(stale)G._aiMemory.find(x=>x.id==='ordinary-memory-0').content='已由正常正文更新，不应被旧摘要移除。';
         else {
           ordinaryAdded={turn:1,id:'ordinary-concurrent',content:'仍需保留刚进册的普通记忆'};
           G._aiMemory.push(ordinaryAdded);
         }
         return JSON.stringify({aiMemory_summary:'普通散记确已压缩，不引用日窗原凭。',aiMemory_threads:''});
       };
       const result=await steward.run(G);
       c.callAIMessages=send;
       assert.equal(requests,1);
       if(stale){
         assert.equal(result.skipped,'source_changed');
         assert(G._aiMemory.some(n=>n.id==='ordinary-memory-0'));
       }else{
         assert(result.ok,JSON.stringify(result));assert.deepEqual([...result.applied],['aiMemory']);
         assert(G._aiMemory.some(n=>n.type==='compressed'));
         assert(G._aiMemory.includes(ordinaryAdded),'a later ordinary append remains in place');
       }
     }
     assert(G._aiMemory.includes(recent));
     assert.equal(archives().length,1,'real origin-linked archive cannot disappear because ordinary memories were compressed');
     assert.equal(G._aiMemory.filter(n=>n.id===note.id).length,1);
     assert.equal(JSON.stringify(G._aiMemory.find(n=>n.id===note.id)),raw);
     assert.equal(G.fiscalConfig.taxPolicies.length,1);
     assert((await K.stepDay(c.GM,{silent:true,hasKey:false})).ok);
     c.P.ai.key='fixture-not-a-key';c.localStorage.setItem('tm_api',JSON.stringify(c.P.ai));
     judge=configuredDayJudge(c,1,2,'',1);
     const next=open();assert(desk.select(next,label),text(next.opts.content));await desk.click(next,label);
     const saved=await read();assert.deepEqual(clocks(saved[0]),[1,2,2,2]);assert.deepEqual(saved[0].gameState,saved[1].gameState);
     assert.equal(JSON.stringify(saved[0].gameState.GM._aiMemory.find(n=>n.id===note.id)),raw);
     assert(await c.SaveManager.loadFromSlot(0));
     assert.equal(archives().length,1);assert.equal(c.GM._aiMemory.filter(n=>n.id===note.id).length,1);
     return console.log('PASS ordinary memory maintenance preserves the same original annotated tax receipt after reopen',mode);
   }
   if(monthly){
     const close=c.CascadeTax.collect, assessments=[], days=[];
     const FAdapter=vm.runInContext('(function(bus,money){'+src('ui/adapter/fiscal.js').replace(/^\{ money \};?$/gm,'')+
       ';return {history,account,loans,money};})',c)({on:no,emit:no},()=>({noun:'银',unit:'两'}));
     const visible=()=>FAdapter.history().landMonths||[], originalPaper=()=>c.GM.edicts.find(e=>e.id===edict.id);
     const lateRestricted=mode==='official-tax-actual-month-restricted';
     let restoreTail=null;
     if(lateRestricted){
       restoreTail=c._tmRunEndTurnDeterministicTail;
       c._tmRunEndTurnDeterministicTail=async(...a)=>{
         if(restoreTail)await restoreTail(...a);
         originalPaper().accessPolicy='ruler';
       };
     }
     const neighbour=land(c.GM).children[1].id;
     c.CascadeTax.collect=function(opts){
       if(opts.game!==c.GM||opts.turnDays!==30)return close.call(this,opts);
       const effective=TS.effectiveTax, capture={};
       TS.effectiveTax=function(G,d,t,ctx){
         const out=effective.call(this,G,d,t,ctx);
         if(G===opts.game&&ctx?.turnDays===30){
           const k=d.id+'/'+t.id;
           if(Object.hasOwn(capture,k))assert.equal(out.rate,capture[k],'both passes use the same base rate and window');
           capture[k]=out.rate;
         }
         return out;
       };
       try {
         const result=close.call(this,opts);
         assert(result.ok);
         const posted=Object.fromEntries(taxes.map(t=>[t.id,result.totals.contribByCategory[t.sourceTag||t.id]?.[name]||0]));
         assert.equal(!!result.budget,false,'uses real authored legacy cascade, not the unified budget forecast');
         assessments.push({captured:capture,posted});
         days.push(T.now(opts.game));return result;
       } finally {TS.effectiveTax=effective;}
     };
     const rates=()=>F.assessTax(land(c.GM).children[0],taxes[0],{
       game:c.GM,turnDays:30,turnFracOfYear:1/12,accountingV2:true,fiscalConfig:c.GM.fiscalConfig});
     for(let day=initial+1;day<=29;day++)assert((await K.stepDay(c.GM,{silent:true,hasKey:false})).ok);
     assert(rates()>0,'the standalone forecast at day 29 still looks forward');
     assert.equal(visible().length,0,'forecast is not a closed-month witness');
     const end=await K.stepDay(c.GM,{silent:true,hasKey:false,skipMonthly:manualMonth});
     if(manualMonth)assert((await K.runMonthlySettlement(c.GM,{silent:true})).ok);
     else assert(end.monthlyRan,'the ordinary day30 boundary itself must settle');
     function check(which,paidDays){
       const a=assessments[which];
       assert(Math.abs(a.captured[region+'/land_silver']-taxes[0].rate*paidDays/30)<1e-12,
         'actual CascadeTax rate must count '+paidDays+' taxable days: '+JSON.stringify(a));
       assert(Math.abs(a.captured[neighbour+'/land_silver']-taxes[0].rate)<1e-12);
       assert(Math.abs(a.captured[region+'/liaoxiang']-taxes[1].rate)<1e-12);
       assert(Math.abs(a.captured[region+'/caoliang']-taxes[2].rate)<1e-12);
       assert.equal(a.posted.land_silver>0,paidDays>0);
       assert(a.posted.liaoxiang>0&&a.posted.caoliang>0,'independent taxes actually collect');
     }
     check(0,manualMonth?29:initial-1);
     if(manualMonth){
       assert.deepEqual(days,[30]);assert.deepEqual((await read()).slice(0,2),pair.slice(0,2));
       assert.equal(visible().length,0);assert(!c.GM._refereeNativeLandLevyMonths);
       return console.log('PASS manual taxable interval keeps existing prospective behavior',mode);
     }
     if(lateRestricted){
       assert.equal(visible().length,0);assert(!c.GM._refereeNativeLandLevyMonths);
       assert.equal(originalPaper().accessPolicy,'ruler');
       return console.log('PASS true monthly levy stays posted but late restriction does not publish a provincial line',mode);
     }
     const ledgerReceipt=(day,i,paidDays)=>{
       const target=visible().find(r=>r.day===day);
       assert(target,'a completed actual levy should publish its original provincial receipt at day '+day);
       assert.deepEqual([target.name,target.reliefDays,target.unit,target.central],[name,30-paidDays,'两',assessments[i].posted.land_silver]);
       if(!paidDays)assert.equal(target.assessed,0);
       else assert(target.assessed>=target.central&&target.central>0,'the real amount is not a forecast or another impost');
     };
     ledgerReceipt(30,0,initial-1);
     const confirmMonth=async(from,day,turn,seq)=>{
       const posted=JSON.stringify(c.GM.guoku._sourceContributors);
       assert(posted.length>0&&c.GM._lastCascadeTaxTurn===turn-1);
       judge=configuredDayJudge(c,from,day,'',turn);
       const p=open();assert(desk.select(p,label),text(p.opts.content));await desk.click(p,label);
       const current=await read();assert.deepEqual(clocks(current[0]),[turn,day,day,seq]);
       assert.deepEqual(current[0].gameState,current[1].gameState);
       assert.equal(JSON.stringify(current[0].gameState.GM.guoku._sourceContributors),posted);
       assert(await c.SaveManager.loadFromSlot(0));assert.equal(JSON.stringify(c.GM.guoku._sourceContributors),posted);
       assert.equal(unexpected,0);
     };
     await confirmMonth(initial,30,2,2);
     ledgerReceipt(30,0,initial-1);
     const node=(...a)=>Object.assign(h(...a),{addEventListener:no}), book=node('main'),listeners=new Map();
     const bind={h:node,replaceChildren:(el,...xs)=>el.replaceChildren(...xs),bus:{emit:no},num:String,roundSig:n=>n,
        yearNum:String,provinceShort:String,qianzi:()=>({setValue:no}),juan:no};
     const ui=vm.runInContext('(function('+Object.keys(bind).join(',')+'){'+src('ui/screens/fiscal.js')+
        ';return createFiscal;})',c)(...Object.values(bind));
     const screen=ui({root:book,game:{fiscal:FAdapter,on:(k,f)=>listeners.set(k,f)},onCircuit:no});
     screen.show('guoku');assert(text(book).includes('田赋蠲免原月实账')&&text(book).includes('免征 '+(31-initial)+' 日'));
     desk.borrow(true);listeners.get('view:changed')();assert(!text(book).includes('田赋蠲免原月实账'));
     desk.borrow(false);listeners.get('view:changed')();assert(text(book).includes('田赋蠲免原月实账'));
     const original=originalPaper();original.public=false;assert.equal(visible().length,0);
     delete original.public;ledgerReceipt(30,0,initial-1);
     for(let day=31;day<=60;day++){
       const tick=await K.stepDay(c.GM,{silent:true,hasKey:false});
       assert(tick.ok);assert.equal(tick.monthlyRan,day===60);
     }
     check(1,lateTax?11:30);
     await confirmMonth(30,60,3,3);
     ledgerReceipt(30,0,initial-1);ledgerReceipt(60,1,lateTax?11:30);
     assert.deepEqual(Array.from(visible(),r=>r.day),[30,60]);
     const portable=c.TM.Referee.PublicHistory.portableWorld(c.GM);
     assert(!portable._refereeNativeLandLevyMonths);assert.equal(portable.fiscalConfig.taxPolicies[0].id,q.id);
     assert.deepEqual(days,[30,60],'reopening original checkpoints does not levy either month again');
     return console.log('PASS true two native months retain the adopted silver levy and distinct treasury remittance in actual fiscal UI',mode);
   }
   for(let day=2;day<=30;day++)assert((await K.stepDay(c.GM,{silent:true,hasKey:false})).ok);
   assert.equal(T.now(c.GM),30);assert.deepEqual(calc(),[0,...calc(true).slice(1)]);
   assert((await K.stepDay(c.GM,{silent:true,hasKey:false})).ok);
   assert.equal(T.now(c.GM),31);assert.deepEqual(calc(),calc(true));assert(calc()[0]>0);
   assert.equal(archives().length,1);assert.equal(c.GM.fiscalConfig.taxPolicies.length,1);
   const governed=land(c.GM).children[0],hidden=governed.hidden;
   assert(hidden>0&&hidden===governed.populationDetail.hiddenCount,'the actual month normalized meaningful census rows');
   governed.hidden=true;assert.equal(archives().length,0,'boolean privacy is not an ordinary census value');
   governed.hidden=hidden+1;assert.equal(archives().length,0,'mismatched numeric mirror supplies no access');
   governed.hidden=hidden;assert.equal(archives().length,1);
   return console.log('PASS authored Tianqi silver levy only, actual expiry and browseable original day-history',mode);
 }
 if(song){
   const {SONG_EVENT:event,SONG_TITLE:council,SONG_CHOICE:choice}=require('./lib-referee-official-round');
   const v=()=>Object.fromEntries(Object.entries(c.GM.vars).map(([k,row])=>[k,row.value]));
   const record=()=>c.GM.triggeredHistoryEvents[event],tokens=()=>c.readRefereeSongCouncil();
   const original=()=>c.GM.rigidHistoryEvents.find(r=>r.id===event);
   const fixed=(from,to,turn)=>configuredDayJudge(c,from,to,'',turn);
   let popup=0;
   c.openGenericModal=()=>{popup++;};
   c._eventAdjudicationOn=()=>false;
   c.__newui={game:{perspective:desk.perspective}};
   assert(c.TM.Referee.Pending.playerSeat(g)?.ruler);
   const close=async(from,to,turn)=>{
     judge=fixed(from,to,turn);const page=open();assert(desk.select(page,label),text(page.opts.content));await desk.click(page,label);
     assert.deepEqual(clocks((await read())[0]),[turn,to,to,turn]);
   };
   c.renderGameState=no;c.enterGame=no;
   const ordinary=mode==='song-native-ordinary'||historyReference;
   const ref='rh_chendong_aftermath';
   const livePeople=()=>c.GM.chars.filter(ch=>['char_u0z5dndgi0','char_yzhgq33q6a'].includes(ch.id));
   const issue=()=>c.GM.currentIssues.find(r=>r.id==='iss_jianyan_ligang');
   const forecast=()=>c.GM.currentIssues.find(r=>r.id==='iss_tianji');
   const tianji=()=>c.TMTianji.aiContextLine(c.GM);
   const srcIssue=song.currentIssues?.[0];
   function checkReference(){
     const current=issue(),f=forecast();
     assert(current&&f&&livePeople().length===2);
     assert(!current.description.includes('血迹未干')&&current.description.includes('正史背景'));
     assert.deepEqual(Array.from(current.choices,x=>x.label),srcIssue.choices.map(x=>x.label));
     assert.match(f.description,/【正史背景】陈东、欧阳澈/);
     assert.doesNotMatch(f.description,/诛陈东欧阳澈|已重演.*陈东|已改命.*陈东/);
     assert.doesNotMatch(tianji(),/诛陈东欧阳澈/);
     assert(livePeople().every(ch=>ch.alive===true&&!ch.dead));
     assert.equal(c.GM.triggeredHistoryEvents.hist_jy_ligang_baixiang.resolved,'pre-start');
   }
   if(historyReference){assert.equal(wires,0);checkReference();}
   if(!ordinary){await close(0,1,1);assert(await c.SaveManager.loadFromSlot(0));}
   for(let d=2;d<=30;d++)assert((await K.stepDay(c.GM,{silent:true,hasKey:false})).ok);
   assert.equal(T.now(c.GM),30);assert.equal(c.GM.turn,2);assert(!record());assert(!tokens());
   if(historyReference){
     assert(!c.GM.triggeredHistoryEvents[ref]);assert(!c.GM.evtLog.some(x=>JSON.stringify(x).includes('斩于市')));
     assert(!c.GM.biannianItems.some(x=>JSON.stringify(x).includes('诛陈东欧阳澈')));
     checkReference();
     if(mode.endsWith('old-marker')){
       const raw=song.rigidHistoryEvents.find(r=>r.id===ref);
       c.GM.triggeredHistoryEvents[ref]={turn:2,year:1127,month:9};
       c.GM._tianji.push({id:ref,turn:2,name:raw.name,status:'happened',narrative:raw.narrative});
       c.GM._gaiming.happened.push(ref);
       forecast().description='【已重演】'+raw.name;
       issue().description=srcIssue.description;
     }
     assert(await c.SaveManager.saveToSlot(1));assert(await c.SaveManager.loadFromSlot(1));checkReference();
     if(mode.endsWith('old-marker')){const r=c.GM.triggeredHistoryEvents[ref];assert.deepEqual([r.turn,r.year,r.month],[2,1127,9]);}
     else assert(!c.GM.triggeredHistoryEvents[ref]);
     assert.equal(wires,0);assert.equal(popup,0);
   }
   if(!ordinary){await close(1,30,2);assert(await c.SaveManager.loadFromSlot(0));}
   const initial=await read();
   if(mode==='song-native-pair-changed'){
     const original=initial[0],different=structuredClone(original.gameState);
     different.GM.vars['民心'].value++;
     assert(await db.save('autosave',different,{name:original.name,turn:2,type:'auto',
       campaignId:original.campaignId,timelineId:original.timelineId}));
   }
   const settings=vm.runInContext('(function(bus,clock){'+src('ui/adapter/config.js')+
     ';return {setToggle};})',c)({emit:no},K);
   if(mode==='song-native-disabled')settings.setToggle('rigidHistEventsOff',true);
   for(let d=31;d<60;d++)assert((await K.stepDay(c.GM,{silent:true,hasKey:false})).ok);
   assert(!record());assert(!tokens());
   if(!ordinary&&!['song-native-disabled','song-native-pair-changed'].includes(mode))K.setMonthlyMode('auto_infer',c.GM);
   let atTrigger,issued=0;
   const check=c.checkHistoryEvents;
   c.checkHistoryEvents=function(...args){
     check.apply(this,args);
     atTrigger=v();if(record()?.refereeCouncil?.mode==='configured-day')issued++;
   };
   const tail=c._tmRunEndTurnDeterministicTail;
   if(mode==='song-native-retry')c._tmRunEndTurnDeterministicTail=async function(...args){
     const out=await tail.apply(this,args);
     if(issued===1)throw Error('stop true monthly close after the original ballot was presented');
     return out;
   };
   if(mode==='song-native-retry'){
     await assert.rejects(K.stepDay(c.GM,{silent:true,hasKey:true}),/stop true monthly close/);
     assert.deepEqual((await read()).slice(0,2),initial.slice(0,2));assert(!record());assert(!tokens());
     assert.deepEqual([c.GM.turn,T.now(c.GM)],[2,60]);
   }
   const result=await K.stepDay(c.GM,{silent:true,hasKey:true});
   assert(result.ok&&result.monthlyRan);assert.equal(c.GM.turn,3);assert.equal(T.now(c.GM),60);
   if(ordinary||mode==='song-native-disabled'||mode==='song-native-pair-changed'){
     const standard=mode!=='song-native-disabled';
     assert(!tokens());assert.equal(popup,standard?1:0);assert.equal(!!record(),standard);
     if(historyReference){
       checkReference();assert(!c.GM.evtLog.some(x=>JSON.stringify(x).includes('斩于市')));
       assert.equal(original().branches.length,3,'actual day60 native scenario choice is unchanged');
       assert.equal(wires,0);
       return console.log('PASS authored non-executable background remains historical, real calendar and original Song choice unchanged',mode);
     }
     assert.equal(unexpected,0);return console.log('PASS ordinary or history-disabled Song day route remains unchanged',mode);
   }
   assert.equal(result.autoInferTriggered,false,'do not send legacy model or select a branch for the due original');
   assert(result.pauseReasons.some(x=>x.detail==='referee-song-council'));
   assert.equal(popup,0,'ordinary modal cannot take over this confirmed native case');
   assert.equal(issued,mode==='song-native-retry'?2:1);
   const reballot=mode==='song-native-multi-reopen';
   if(reballot){
     const origin=record().refereeCouncil.timeline;
     for(let i=0;i<2;i++){
       const before=c.GM._timelineId;
       assert(await c.SaveManager.saveToSlot(1));assert(await c.SaveManager.loadFromSlot(1));
       assert.equal(c.GM._parentTimelineId,before);assert.equal(T.now(c.GM),60);
     }
     assert.equal(record().refereeCouncil.timeline,origin);assert.notEqual(c.GM._parentTimelineId,origin);
     const pending=await c.TM_SaveDB.load('slot_1'),file=JSON.stringify({gameState:pending.gameState});
     c.FileReader=class{readAsText(){this.onload({target:{result:file}});}};
     assert(await c.SaveManager.importSave({},2));assert(await c.SaveManager.loadFromSlot(2));
     assert(!tokens());assert.equal(c.applyEventBranch(event,1).ok,false);assert.deepEqual(v(),atTrigger);
     assert(await c.SaveManager.loadFromSlot(1));
   }
   assert.deepEqual(v(),atTrigger);assert.equal(tokens()?.options.length,3);
   const halted=await K.stepDay(c.GM,{silent:true,hasKey:true});
   assert(!halted.ok);assert.equal(T.now(c.GM),60);assert.equal(wires,13);
   if(mode==='song-native-damaged'){
     delete record().refereeCouncil; // The authoritative outer marker remains.
     assert.equal(c.applyEventBranch(event,1).ok,false);assert(!tokens());
     assert.equal(c.TM.Referee.Turn.originalCouncilGate(c.GM,true).originalCouncil,'unverified');
     assert(!(await K.stepDay(c.GM,{silent:true,hasKey:true})).ok);assert.deepEqual(v(),atTrigger);
     assert.deepEqual((await read()).slice(0,2),initial.slice(0,2));assert.equal(unexpected,0);
     return console.log('PASS damaged original is never taken over by an old popup, AI or day advance',mode);
   }
   const page=open();assert(!desk.select(page,label));
   const go=pick(page.opts.content,n=>n?.tag?.startsWith('button')&&text(n)==='去「政」选原议');assert(go);go.props.onclick();
   const shelf=desk.last(),ballot=()=>{
     const card=pick(shelf.opts.content,x=>x.tag?.startsWith('button.iss-card')&&text(x).includes(council));
     assert(card);card.props.onclick();return desk.last();
   };
   ballot().close('dismiss');assert.deepEqual(v(),atTrigger);
   const choose=ballot(),act=pick(choose.opts.content,n=>n?.tag==='button.iss-choice'&&text(n).startsWith(choice));assert(act);
   if(mode==='song-native-settings')settings.setToggle('rigidHistEventsOff',true);
   act.props.onclick();assert(choose.closing);
   const signed=tokens();assert.equal(signed.receipt.choice,choice);assert(!signed.token);
   const expected={...atTrigger};
   for(const [key,delta] of Object.entries(original().branches.find(b=>b.name===choice).impact))
     expected[key]=Math.max(0,Math.min(100,expected[key]+delta));
   assert.deepEqual(v(),expected);
   act.props.onclick();assert.deepEqual(v(),expected);
   if(reballot){
     assert(await c.SaveManager.saveToSlot(1));assert(await c.SaveManager.loadFromSlot(1));
     assert.equal(tokens().receipt.choice,choice);assert(!tokens().token);
     const old=await c.TM_SaveDB.load('slot_1'),file=JSON.stringify({gameState:old.gameState});
     c.FileReader=class{readAsText(){this.onload({target:{result:file}});}};
     assert(await c.SaveManager.importSave({},2));assert(await c.SaveManager.loadFromSlot(2));
     assert(!tokens());assert.equal(c.applyEventBranch(event,1).ok,false);assert.deepEqual(v(),expected);
     assert(await c.SaveManager.loadFromSlot(1));assert.equal(tokens().receipt.choice,choice);
     assert((await K.stepDay(c.GM,{silent:true,hasKey:false})).ok);assert.equal(T.now(c.GM),61);
     assert.deepEqual(v(),expected);assert.equal(unexpected,0);
     return console.log('PASS original Song ballot survives two pre-choice native reopens and does not run twice after archive load');
   }
   const f=fixed(30,60,3);
   judge=(packet,opts)=>{
     const wire=JSON.stringify(packet);
     assert(!wire.includes(choice)&&!wire.includes(signed.receipt.details),'the private signed original stays out of any model packet');
     return f(packet,opts);
   };
   if(mode==='song-native-final'){
     const original=db.saveManyAtomic;
     db.saveManyAtomic=function(...args){
       for(const row of args[0])row.gameState.GM.triggeredHistoryEvents[event].refereeCouncil.receipt.content='另一条旧文';
       return original.apply(this,args);
     };
   }
   const offer=open();assert(desk.select(offer,label),text(offer.opts.content));await desk.click(offer,label);
   const slots=await read();
   if(mode==='song-native-final'){
     assert.deepEqual(slots.slice(0,2),initial.slice(0,2));assert.deepEqual(v(),expected);
     assert.equal(tokens().receipt.choice,choice);
     return console.log('PASS day-window seal can neither replace changed choice evidence nor apply a second choice',mode);
   }
   assert.deepEqual(clocks(slots[0]),[3,60,60,3]);assert.deepEqual(slots[0].gameState,slots[1].gameState);
   assert.equal(slots[0].gameState.GM.triggeredHistoryEvents[event].refereeCouncil.decision.choice,choice);
   assert(await c.SaveManager.loadFromSlot(0));assert.equal(tokens().receipt.choice,choice);assert.deepEqual(v(),expected);
   const copy=c._buildSaveState({format:'project',prepare:false,detach:true}).gameState;
   assert(!copy.triggeredHistoryEvents[event].refereeCouncil);
   assert.equal(copy.triggeredHistoryEvents[event].refereeCouncilMode,'configured-day-copy');
   const oldCopy=JSON.stringify({name:'旧副本',turn:3,gameState:slots[1].gameState});
   c.FileReader=class {readAsText(){this.onload({target:{result:oldCopy}});}};
   assert(await c.SaveManager.importSave({},2));assert(await c.SaveManager.loadFromSlot(2));
   assert(!tokens());assert.deepEqual(v(),expected);assert.equal(c.applyEventBranch(event,1).ok,false);
   assert(await c.SaveManager.loadFromSlot(0));assert.equal(tokens().receipt.choice,choice);
   assert((await K.stepDay(c.GM,{silent:true,hasKey:false})).ok);assert.equal(T.now(c.GM),61);
   assert.equal(record().refereeCouncil.decision.choice,choice);
   assert.equal(unexpected,0);
   return console.log('PASS original Song day-60 choice is human-only, signed once, sealed and continued after full reopen',mode);
 }
 if(mint){
   const seat=c.TM.Referee.Pending.playerSeat(g);
   assert(seat?.ruler&&seat.a.id===mint.playerInfo.characterId);
   assert.equal(g.guoku.unit.money,'贯');assert.equal(g.currency.accounting.coinPerMoney,1000);
   c.__newui={game:{perspective:desk.perspective}};
   const F=vm.runInContext('(function(bus,money){'+src('ui/adapter/fiscal.js').replace(/^\{ money \};?$/gm,'')+
     ';return {history,account,loans,money};})',c)({on:no,emit:no},()=>({noun:'钱',unit:'贯'}));
   const API=c.TM.Referee.PublicHistory,visible=()=>F.history().mintMonths||[];
   const rows=(G,t)=>G.currency.coins.copper.mintHistory.filter(a=>a.turn===t);
   const noHistory=()=>assert.equal(visible().length,0), cents=n=>Math.round(n*100)/100;
   const moneyLines=()=>paid.map(([turn,day,n])=>[turn,day,cents(n)]);
   noHistory();
   const fixed=(from,day,turn)=>{
     const accepted=configuredDayJudge(c,from,day,'',turn);
     return (packet,opts)=>{
       const wire=JSON.stringify(packet);
       assert(!wire.includes('江淮诸道钱监')&&!wire.includes('岭南诸州钱炉')&&!wire.includes('铸钱净息')&&!wire.includes('922.4'),wire);
       return accepted(packet,opts);
     };
   };
   const choose=async(from,day,turn)=>{
     judge=fixed(from,day,turn);
     const page=open();assert(desk.select(page,label),text(page.opts.content));
     await desk.click(page,label);assert.equal(unexpected,0,JSON.stringify(outOfScope));return read();
   };
   const first=await choose(0,1,1);assert.deepEqual(clocks(first[0]),[1,1,1,1]);
   c.renderGameState=no;c.enterGame=no;assert(await c.SaveManager.loadFromSlot(0));
   const credit=c.FiscalEngine.tryAddToGuoku,paid=[];
   c.FiscalEngine.tryAddToGuoku=function(...args){
     const o=args[0];
     if(o.sourceTag!=='铸钱净息')return credit.apply(this,args);
     const measure=()=>{ const G=c.GM,m=G.guoku.ledgers.money;return [m.stock,m.thisTurnIn,m.sources['铸钱净息']||0]; };
     const before=measure();
     const out=credit.apply(this,args);
     const after=measure();assert(out.ok);
     const n=out.added.money;
     for(let i=0;i<3;i++)assert(Math.abs(after[i]-before[i]-n)<1e-8);
     paid.push([c.GM.turn,T.now(c.GM),n]);return out;
   };
   if(mode==='mint-native-private')c.GM.currency.coins.copper.accessPolicy='ruler';
   const manual=mode==='mint-native-manual';
   for(let d=2;d<=30;d++)assert((await K.stepDay(c.GM,{silent:true,hasKey:false,skipMonthly:manual&&d===30})).ok);
   if(manual)assert((await K.runMonthlySettlement(c.GM,{silent:true})).ok);
   assert.deepEqual(Array.from(rows(c.GM,2),x=>Math.round(x.amount)).sort((a,b)=>b-a),[8200000,4440000]);
   assert.deepEqual(moneyLines(),[[2,30,922.4]]);
   assert.equal(cents(c.GM.guoku.ledgers.money.sources['铸钱净息']),922.4);noHistory();
   if(manual){
     assert.equal(API.nativeMintOffer(c.GM,{day:30,previousTurn:1,receipt:K.configuredMonthlyReceipt(c.GM)}),null);
     assert.deepEqual((await read()).slice(0,2),first.slice(0,2));
     return console.log('PASS manual month still mints and credits no authority seal',mode);
   }
   if(mode==='mint-native-final'){
     const save=db.saveManyAtomic;
     db.saveManyAtomic=function(...a){
       for(const row of a[0]){
         assert.equal(row.gameState.GM._refereeNativeMintMonths.length,1);
         rows(row.gameState.GM,2)[0].amount+=1;
       }
       return save.apply(this,a);
     };
   }
   const pair=await choose(1,30,2);
   if(mode==='mint-native-final'){
     assert.deepEqual(pair.slice(0,2),first.slice(0,2));noHistory();
     assert.deepEqual(moneyLines(),[[2,30,922.4]]);
     assert.equal(cents(c.GM.guoku.ledgers.money.sources['铸钱净息']),922.4);
     return console.log('PASS detached original production mismatch cannot publish a verified month',mode);
   }
   assert.deepEqual(clocks(pair[0]),[2,30,30,2]);assert.deepEqual(pair[0].gameState,pair[1].gameState);
   if(mode==='mint-native-private'){
     noHistory();assert(!pair[0].gameState.GM._refereeNativeMintMonths);
     return console.log('PASS restricted native stock still pays while it supplies no read proof',mode);
   }
   const test=()=>{
     const due=visible()[0];assert(due);
     assert.deepEqual([due.day,cents(due.amount),due.unit],[30,922.4,'贯']);
     assert.deepEqual(Array.from(due.agencies,a=>[a.name,Math.round(a.qty),cents(a.interest)]),[['江淮诸道钱监',8200000,656],['岭南诸州钱炉',4440000,266.4]]);
   };
   test();
   assert(await c.SaveManager.loadFromSlot(0));test();
   const exported=API.portableWorld(c.GM);
   assert(!exported._refereeNativeMintMonths);
   assert.equal(exported.currency._lastDeclaredMintTurn,2);
   assert.equal(rows(exported,2).length,2,'copies keep real old currency without independent provenance');
   desk.borrow(true);noHistory();desk.borrow(false);test();
   const node=(...args)=>Object.assign(h(...args),{addEventListener:no}),book=node('main'),listeners=new Map();
   const bind={h:node,replaceChildren:(el,...xs)=>el.replaceChildren(...xs),bus:{emit:no},num:String,roundSig:n=>n,
     yearNum:String,provinceShort:String,qianzi:()=>({setValue:no}),juan:no};
   const ui=vm.runInContext('(function('+Object.keys(bind).join(',')+'){'+src('ui/screens/fiscal.js')+
       ';return createFiscal;})',c)(...Object.values(bind));
   const screen=ui({root:book,game:{fiscal:F,on:(k,f)=>listeners.set(k,f)},onCircuit:no});
   screen.show('guoku');assert(text(book).includes('钱监原月实入')&&text(book).includes('922.4 贯'));
   desk.borrow(true);listeners.get('view:changed')();assert(!text(book).includes('钱监原月实入'));
   desk.borrow(false);listeners.get('view:changed')();assert(text(book).includes('钱监原月实入'));
   const raw=rows(c.GM,2)[0],amount=raw.amount;
   raw.amount=amount+5;noHistory();raw.amount=amount;test();
   for(let d=31;d<=60;d++)assert((await K.stepDay(c.GM,{silent:true,hasKey:false})).ok);
   assert.equal(paid.length,2);assert.equal(paid[1][0],3);assert.equal(paid[1][1],60);
   assert(paid[1][2]>0&&paid[1][2]<922.4);
   const next=await choose(30,60,3);assert.deepEqual(clocks(next[0]),[3,60,60,3]);assert.deepEqual(next[0].gameState,next[1].gameState);
   assert(await c.SaveManager.loadFromSlot(0));test();
   assert.deepEqual(Array.from(visible(),a=>[a.day,cents(a.amount)]),[[30,922.4],[60,cents(paid[1][2])]]);
   assert.equal(paid.length,2,'neither proof nor read replays the actual mint');
   return console.log('PASS real two Tang mint closes and one actual converted stock credit per month',mode);
 }
 if(central){
   const seat=c.TM.Referee.Pending.playerSeat(g);
   assert(seat?.ruler&&seat.a.id===central.playerInfo.characterId);
   assert.equal(c.GM.guoku.ledgers.money.stock,850000);assert.equal(c.GM.guoku.unit.money,'两');
   c.__newui={game:{perspective:desk.perspective}};
   const F=vm.runInContext('(function(bus,money){'+src('ui/adapter/fiscal.js').replace(/^\{ money \};?$/gm,'')+
     ';return {history,account,loans,money};})',c)({on:no,emit:no},()=>({noun:'银',unit:'两'}));
   const certified=()=>F.history().months.find(row=>row.nativeSettled===true);
   assert(!certified());
   judge=configuredDayJudge(c,0,1,'',1);
   let page=open();assert(desk.select(page,label),text(page.opts.content));await desk.click(page,label);
   const first=await read();assert.deepEqual(clocks(first[0]),[1,1,1,1]);
   c.renderGameState=no;c.enterGame=no;assert(await c.SaveManager.loadFromSlot(0));
   if(mode==='central-month-broken'){
     const original=c._tmRunEndTurnDeterministicTail;
     c._tmRunEndTurnDeterministicTail=async function(...a){
       const out=await original.apply(this,a);
       c.GM.guoku.money+=13; // Unexplained alternate balance, never reconciled for an annal.
       return out;
     };
   }
   if(mode==='central-month-private')c.GM.guoku.accessPolicy='ruler';
   for(let day=2;day<=30;day++)assert((await K.stepDay(c.GM,{silent:true,skipMonthly:mode==='central-month-manual'&&day===30})).ok);
   if(mode==='central-month-manual'){
     assert((await K.runMonthlySettlement(c.GM,{silent:true})).ok);
     assert(!certified());assert.deepEqual((await read()).slice(0,2),first.slice(0,2));
     return console.log('PASS a manual finance settlement cannot create original native month history',mode);
   }
   const bank=c.GM.guoku,old=bank.history.monthly.at(-1),latest=bank.ledgers.money;
   const {stock,thisTurnIn:inn,thisTurnOut:out}=latest;
   assert.equal(stock,bank.balance);assert.notEqual(old.balance,stock,'the old monthly summary precedes genuine fiscal tail flows');
   assert.equal(bank._authorityLeakageReceipt.posted>0,true);
   assert.notEqual(inn,old.income);assert.notEqual(out,old.expense);
   assert(Math.abs(850000+inn-out-stock)<1e-5,'actual month conserves the original central physical account');
   assert(K.configuredMonthlyReceipt(c.GM));assert(!certified(),'ordinary completed month has not sealed a referee copy');
   const fixed=configuredDayJudge(c,1,30,'',2);
   judge=(packet,options)=>{
     const wire=JSON.stringify(packet);
     for(const value of [stock,inn,out])assert(!wire.includes(String(value)),'exact original account is never sent');
     assert(!wire.includes('帑廪原月结'));
     return fixed(packet,options);
   };
   if(mode==='central-month-final'){
     const original=db.saveManyAtomic;
     db.saveManyAtomic=function(...a){
       for(const row of a[0]){
         assert.equal(row.gameState.GM._refereeNativeFiscalMonths.length,1);
         row.gameState.GM.guoku.ledgers.money.thisTurnIn+=3;
       }
       return original.apply(this,a);
     };
   }
   page=open();assert(desk.select(page,label),text(page.opts.content));await desk.click(page,label);
   const slots=await read();
   assert.equal(unexpected,0,JSON.stringify(outOfScope));
   if(mode==='central-month-final'){
     assert.deepEqual(slots.slice(0,2),first.slice(0,2));
     assert(!certified());assert.equal(c.GM.guoku.ledgers.money.stock,stock);
     return console.log('PASS native money witness and paired writes cannot diverge after staging',mode);
   }
   assert.deepEqual(clocks(slots[0]),[2,30,30,2]);assert.deepEqual(slots[0].gameState,slots[1].gameState);
   assert.equal(c.GM.guoku.money,stock+(mode==='central-month-broken'?13:0));
   if(mode!=='central-month-positive'){
     assert(!certified());assert.equal(F.history().months.at(-1).balance,old.balance);
     return console.log('PASS original account ineligible for local certification, ordinary history and progression unchanged',mode);
   }
   const assertExact=()=>{
     const actual=certified();assert(actual,'final fiscal checkpoint has a certified row');
     assert.deepEqual([actual.turn,actual.day,actual.balance,actual.inn,actual.out,actual.unit],[2,30,stock,inn,out,'两']);
     assert.equal(F.history().months.filter(row=>row.turn===2).length,1,'same month is not displayed twice');
     assert.equal(c.GM.guoku.history.monthly.at(-1).balance,old.balance,'does not overwrite the old source ledger');
   };
   assertExact();
   assert(await c.SaveManager.loadFromSlot(0));assertExact();
   const node=(...a)=>Object.assign(h(...a),{addEventListener:no}),canvas=node('main'),listeners=new Map();
   const bind={h:node,replaceChildren:(el,...xs)=>el.replaceChildren(...xs),bus:{emit:no},num:String,roundSig:n=>n,
     yearNum:String,provinceShort:String,qianzi:()=>({setValue:no}),juan:no};
   const make=vm.runInContext('(function('+Object.keys(bind).join(',')+'){'+src('ui/screens/fiscal.js')+
     ';return createFiscal;})',c)(...Object.values(bind));
   const screen=make({root:canvas,onCircuit:no,game:{fiscal:F,on:(k,f)=>listeners.set(k,f)}});
   screen.show('guoku');
   const tooltip=()=>pick(canvas,n=>n.props?.title?.includes('原月结已核'));
   assert(tooltip()?.props.title.includes(String(stock)));
   desk.borrow(true);listeners.get('view:changed')();assert(!certified());assert(!tooltip());
   desk.borrow(false);listeners.get('view:changed')();assertExact();assert(tooltip());
   assert(c.TM.Player.possess(central.characters[1].id).ok);assert(!certified());
   assert(c.TM.Player.possess(central.playerInfo.characterId).ok);assertExact();
   c.P.conf.gameMode='strict_hist';c.P.conf.reportedViewEnabled=true;
   assert.equal(F.history().sealed,true);assert(!certified(),'history with unrevealed reports remains sealed');
   c.TM.ReportedView.reveal('fiscal','history','fixture existing role reveal',1);
   assertExact();
   const copy=c._buildSaveState({format:'project',prepare:false,detach:true}).gameState;
   assert(!Object.hasOwn(copy,'_refereeNativeFiscalMonths'));
   assert.equal(copy.guoku.ledgers.money.stock,stock);
   assert(!Object.hasOwn(c.GM._refereeNativeFiscalMonths[0],'basis'),'no duplicate itemization in a saved private note');
   const oldFile=JSON.stringify({name:'旧副本',turn:2,gameState:slots[1].gameState});
   c.FileReader=class {readAsText(){this.onload({target:{result:oldFile}});}};
   assert(await c.SaveManager.importSave({},2));assert(await c.SaveManager.loadFromSlot(2));
   assert(!certified());assert.equal(c.GM.guoku.ledgers.money.stock,stock);
   assert(await c.SaveManager.loadFromSlot(0));assertExact();
   assert((await K.stepDay(c.GM,{silent:true})).ok);assertExact();
   assert(!JSON.stringify(c.GM.shijiHistory||[]).includes('帑廪原月结'));
   assert(!JSON.stringify(c.GM._aiMemory||[]).includes('帑廪原月结'));
   return console.log('PASS late true native central money settlement, distinct from old estimate and visible under original finance permissions only',mode);
 }
 if(salary){
   const me=salary.playerInfo.characterId,other=salary.factions[0].leaderId,pos=salary.officeTree[0].positions[0].id;
   const owner=()=>c.GM.chars.find(x=>x.id===me),stock=()=>owner().resources.privateWealth;
   const native=()=>c.GM._salaryPaymentReceipts?.filter(x=>x.characterId===me&&x.positionId===pos)||[];
   const biography=vm.runInContext('(function(num,turnTag){'+src('ui/adapter/bio.js')+';return person;})',c)(String,String);
   const annal=()=>biography(salary.playerInfo.characterName).personalAnnals.filter(x=>x.title==='本人俸料收讫');
   c.__newui={game:{perspective:desk.perspective}};
   const ctx=c.TM.Referee.Pending.playerSeat(g);
   assert.equal(ctx?.a.id,me);assert.equal(ctx?.ruler,false);
   assert.equal(c.TM.OfficeHolderState.activeAssignments(g,ctx.a,{positionId:pos,organizationId:ctx.f.id})[0]?.positionId,pos);
   assert.equal(g.guoku.unit.money,'贯');assert.equal(native().length,0);
   judge=configuredDayJudge(c,0,1,'',1);
   let page=open();assert(desk.select(page,label),text(page.opts.content));await desk.click(page,label);
   const initialPair=await read();
   assert.deepEqual(clocks(initialPair[0]),[1,1,1,1]);assert.ifError(fixtureError);
   const old=stock().money;
   for(let d=2;d<=30;d++)assert((await K.stepDay(c.GM,{silent:true})).ok);
   assert.deepEqual([c.GM.turn,T.now(c.GM),c.GM.clock.lastMonthlyDay],[2,30,30]);
   const r=native()[0];
   assert.equal(native().length,1,JSON.stringify(native()));assert.equal(r.fundId,'guoku');
   assert.deepEqual([r.turn,r.amount.money,r.period.unit.money],[1,50,'贯']);
   assert.equal(stock().money,old+50);
   assert.equal(owner().economyLedger.entries.filter(x=>x.id===r.id&&x.amount.money===50).length,1);
   assert.equal(annal().length,0,'receipt on an unsealed month is not referee history');
   if(mode==='salary-native-missing-entry')owner().economyLedger.entries=owner().economyLedger.entries.filter(x=>x.id!==r.id);
   if(mode==='salary-native-ambiguous')c.GM._salaryPaymentReceipts.push(structuredClone(r));
   if(mode==='salary-native-unproved-month'){
     await K.stepDay(c.GM,{silent:true});
     assert.equal(annal().length,0,'ordinary days cannot manufacture the sealed referee annal');
     assert.deepEqual(await read(),initialPair);
     return console.log('PASS ordinary unsealed month never presents local referee salary history',mode);
   }
   const fixed=configuredDayJudge(c,1,30,'',2);
   judge=(packet,opts)=>{
     assert(!JSON.stringify(packet).includes(r.id)&&!JSON.stringify(packet).includes('俸料收讫'),'private receipt and its content must stay local');
     return fixed(packet,opts);
   };
   if(mode==='salary-native-final'){
     const save=db.saveManyAtomic;
     db.saveManyAtomic=function(...args){
       for(const candidate of args[0]){
         const world=candidate.gameState.GM;
         assert.equal(world._refereeNativeSalaryAnnals.length,1,'the real compare guards a staged original');
         world._salaryPaymentReceipts[0].amount.money++;
       }
       return save.apply(this,args);
     };
   }
   page=open();assert(desk.select(page,label),text(page.opts.content));await desk.click(page,label);
   assert.ifError(fixtureError);assert.equal(unexpected,0,JSON.stringify(outOfScope));
   const current=await read();
   if(mode==='salary-native-final'){
     assert.deepEqual(current.slice(0,2),initialPair.slice(0,2));
     assert.equal(c.GM.clock.lastInferenceDay,1);assert.equal(annal().length,0);
     assert.equal(native()[0].amount.money,50);assert.equal(stock().money,old+50);
     return console.log('PASS inconsistent final paid receipt cannot seal a private annal or change either original slot',mode);
   }
   assert.deepEqual(clocks(current[0]),[2,30,30,2]);assert.deepEqual(current[0].gameState,current[1].gameState);
   assert.equal(native().length,mode==='salary-native-ambiguous'?2:1);assert.equal(stock().money,old+50);
   if(mode!=='salary-native-positive'){
     assert.equal(annal().length,0);
     return console.log('PASS legitimate day closeout omits unproved personal salary',mode);
   }
   const [note]=annal();assert(note,'本人的两份实付原据在月结双槽封存后应在本人年谱出现');
   assert.match(note.summary,/第 30 日.*50 贯.*10 石.*41.6667 匹/);assert(!JSON.stringify(note).includes(r.id));
   assert(!JSON.stringify(c.GM.shijiHistory||[]).includes(note.summary));assert(!JSON.stringify(c.GM._aiMemory||[]).includes(note.summary));
   c.renderGameState=no;c.enterGame=no;assert(await c.SaveManager.loadFromSlot(0));
   assert.equal(annal().length,1,'read from the true paired original after full reload');
   assert.equal(stock().money,old+50);assert.equal(native().length,1);
   desk.borrow(true);
   assert.equal(annal().length,0,'borrowed view cannot read the paid original from the current local seat');
   desk.borrow(false);
   assert(c.TM.Player.possess(other).ok);assert.equal(annal().length,0);
   assert(c.TM.Player.possess(me).ok);assert.equal(annal().length,1);
   const copied=c._buildSaveState({format:'project',prepare:false,detach:true}).gameState;
   assert(!JSON.stringify(copied).includes('_refereeNativeSalaryAnnals'));
   assert.equal(copied._salaryPaymentReceipts[0].amount.money,50,'portable world retains ordinary paid receipt');
   let exported;
   c.TM.fileExport={async saveJsonParts(parts){exported=parts.join('');return {mode:'fixture-only'};}};
   await c.SaveManager.exportSave(0);
   assert(!exported.includes('_refereeNativeSalaryAnnals'));
   assert.equal(JSON.parse(exported).gameState.GM._salaryPaymentReceipts[0].amount.money,50);
   const legacyFile=JSON.stringify({name:'旧本',turn:2,gameState:current[1].gameState});
   c.FileReader=class {readAsText(){this.onload({target:{result:legacyFile}});}};
   assert(await c.SaveManager.importSave({},2));assert(await c.SaveManager.loadFromSlot(2));
   assert.equal(annal().length,0);assert.equal(stock().money,old+50);
   assert(await c.SaveManager.loadFromSlot(0));assert.equal(annal().length,1);
   delete c.GM._tmTime.receipts['monthly:1:30'];
   assert.equal(annal().length,0,'a same-number payment is not a dated original without the original month');
   assert(await c.SaveManager.loadFromSlot(0));
   assert((await K.stepDay(c.GM,{silent:true})).ok);
   assert.equal(annal().length,1);assert.equal(native().length,1);assert.equal(stock().money,old+50);
   return console.log('PASS one genuine native named payroll in local biography, after paired save/reopen only',mode);
 }
 if(monthGrant){
   const ambiguous=mode.endsWith('ambiguous'),retry=mode.endsWith('retry'),tag='皇威漏损',calls=[];
   const books=G=>G.guoku.ledgers.money;
   const aliases=G=>[G.guoku.money,G.guoku.balance,books(G).stock];
   const details=G=>Object.values(books(G).sinkDetails||{}).flat().filter(row=>row.id==='authority-leakage');
   const capture=G=>({values:aliases(G),out:books(G).thisTurnOut,tag:books(G).sinks[tag]||0,
     external:books(G).sinks['外部调整']||0,deficit:books(G).deficit,detail:structuredClone(details(G)),receipt:G.guoku._authorityLeakageReceipt});
   const answer=text=>({ok:true,text,assistant:{role:'assistant',text,toolCalls:[]}});
   const old=c.PhaseF2.tick;
   c.PhaseF2.tick=function(ctx){
     const G=c.GM;
     if(ambiguous&&calls.length===0){
       G.guoku.money-=137; // Unknown late legacy drift, unrelated to this new loss.
       G.guoku._leakageThisTurn=61;G._leakageState={phase:'normal',rate:0.01,loss:61}; // Old report is NOT a receipt.
     }
     const start=capture(G);
     const result=old.apply(this,arguments);
     calls.push({start,end:capture(G),loss:G._leakageState.loss});return result;
   };
   judge=configuredDayJudge(c,0,1,'',1);
   let page=open();assert(desk.select(page,label),text(page.opts.content));await desk.click(page,label);assert.ifError(fixtureError);
   const initialPair=await read();assert.deepEqual(clocks(initialPair[0]),[1,1,1,1]);
   c.renderGameState=no;c.enterGame=no;assert(await c.SaveManager.loadFromSlot(0));
   for(let d=2;d<=29;d++)assert((await K.stepDay(c.GM,{silent:true})).ok);
   if(retry){
     const actual=c._endTurn_updateSystems,bank=JSON.stringify(c.GM.guoku);let failed=false;
     c._endTurn_updateSystems=async function(...a){
       const out=await actual.apply(this,a);
       if(!failed){failed=true;assert(calls[0].end.receipt);throw Error('fixed lapse after the real loss posting');}
       return out;
     };
     await assert.rejects(K.stepDay(c.GM,{silent:true}),/fixed lapse after the real loss posting/);
     assert.equal(JSON.stringify(c.GM.guoku),bank);assert(!c.GM.guoku._authorityLeakageReceipt);
     assert.deepEqual((await read()).slice(0,2),initialPair.slice(0,2));
   }
   const step=await K.stepDay(c.GM,{silent:true});
   assert(step.ok&&(!retry||step.monthlyRetried));assert.equal(c.GM.turn,2);assert.equal(T.now(c.GM),30);
   assert(K.configuredMonthlyReceipt(c.GM));assert.equal(calls.length,retry?2:1);
   const {start,end,loss}=calls.at(-1);
   assert(loss>0,'this is the actual ordinary corruption/authority loss, not an injected debit');
   if(!ambiguous){
     assert.deepEqual(start.values,[start.values[2],start.values[2],start.values[2]],'genuine account aligned immediately before original loss');
     assert.deepEqual(end.values,start.values.map(n=>n-loss),'original PhaseF2 loss must hit physical treasury and both display mirrors once');
     assert.equal(end.out,start.out+loss);assert.equal(end.tag,start.tag+loss);
     assert.equal(end.external,start.external);assert.equal(end.deficit,start.deficit);
     assert.deepEqual(JSON.parse(JSON.stringify(end.detail)),[{id:'authority-leakage',name:tag,amount:loss}]);
     assert.deepEqual(JSON.parse(JSON.stringify(end.receipt)),{turn:2,assessed:loss,posted:loss});
     const snapshot=JSON.stringify(capture(c.GM));
     c.PhaseF2.tick({turn:2,monthRatio:1});assert.equal(JSON.stringify(capture(c.GM)),snapshot,'same-phase replay cannot debit twice');
   }else{
     assert.equal(start.values[1]-start.values[0],137);
     assert.equal(end.values[2],start.values[2]);assert.equal(end.values[1],start.values[1]);
     assert.equal(end.values[0],start.values[0]-loss,'unverified ledger keeps old loss display, no migration or auto-repair');
     assert.equal(end.external,start.external);assert.equal(end.tag,start.tag);assert.equal(end.out,start.out);
     assert.equal(end.receipt,undefined);assert.equal(end.detail.length,0);
   }
   judge=configuredDayJudge(c,1,30,'',2);
   page=open();assert(desk.select(page,label),text(page.opts.content));await desk.click(page,label);assert.ifError(fixtureError);
   const thirty=await read();assert.deepEqual(thirty[0].gameState,thirty[1].gameState);
   assert.deepEqual(clocks(thirty[0]),[2,30,30,2]);
   assert(await c.SaveManager.loadFromSlot(0));
   assert.equal(JSON.stringify(c.GM.guoku._authorityLeakageReceipt),JSON.stringify(end.receipt));
   assert.deepEqual(aliases(c.GM),aliases(thirty[0].gameState.GM));
   assert((await K.stepDay(c.GM,{silent:true})).ok);assert.equal(T.now(c.GM),31);
   const localMoney=c.TM.Referee.Writes.placeLookup()('grant-a').fiscal.ledgers.money;
   if(legacyRegion)assert(Number.isFinite(localMoney),'legacy writer has retained the finite scalar, not replaced it with fictitious book');
   else assert(Number.isFinite(localMoney.stock),'the authored formal local ledger survives the real month');
   const wrongDestination=mode.endsWith('scalar-conflict'),privateDestination=mode.endsWith('scalar-private');
   if(wrongDestination){
     const current=c.GM.fiscal.regions['grant-a'];
     c.GM.fiscal.regions['grant-a']={...current,ledgers:{...current.ledgers,money:current.ledgers.money+121}};
   }
   if(privateDestination)c.GM.fiscal.regions['grant-a'].accessPolicy='ruler';
   const {e,original}=publishDayRelief(c,mode,false),balance=books(c.GM).stock;
   const order=G=>G.transferOrders?.find(o=>o.edictId===e.id),track=G=>G._edictTracker?.find(o=>o.id===e.id);
   const startWires=wires;page=open();
   const allowed=desk.select(page,label);
   if(ambiguous||wrongDestination||privateDestination){
     if(ambiguous)assert.notEqual(c.GM.guoku.money,books(c.GM).stock);
     else assert.deepEqual(aliases(c.GM),Array(3).fill(balance));
     assert(!allowed);assert.equal(wires,startWires);
     assert.equal(books(c.GM).stock,balance);assert(!order(c.GM));assert(!track(c.GM));
     assert.deepEqual((await read()).slice(0,2),thirty.slice(0,2));assert.equal(details(c.GM).length,ambiguous?0:1);
     return console.log('PASS unknown cash, contradictory destination alias, or restricted district is not used to fund relief',mode);
   }
   if(mode==='grant-next-month-legacy-ordinary'){
     assert.deepEqual(aliases(c.GM),Array(3).fill(balance));assert.equal(wires,startWires);
     assert(!order(c.GM));assert(!track(c.GM));assert.deepEqual((await read()).slice(0,2),thirty.slice(0,2));
     assert.equal(details(c.GM).length,1);assert.equal(unexpected,0);
     const ordinary=c.EdictParser.tryExecute(original,{},{});
     assert(ordinary.ok,JSON.stringify(ordinary));
     assert.deepEqual(aliases(c.GM),Array(3).fill(balance-60));
     assert.equal(c.GM.transferOrders.length,1);
     assert.equal(c.GM.transferOrders[0].toRegion,'grant-a');
     assert.equal(c.GM.transferOrders[0].deliveredAmount,0);
     assert.equal(c.TM.Referee.Writes.placeLookup()('grant-a').fiscal.ledgers.money,localMoney);
     return console.log('PASS legacy central leakage and its ordinary scalar-destination relief writer remain available');
   }
   assert(allowed,text(page.opts.content));
   const matter='p/2/fiscal/day-relief',fact='甲州赈银60两已从太仓实拨、仍待转运，尚未到账。';
   const tools=[['inspectDayRelief',{matter}],['fundDayRelief',{matter}],...c.TM.Referee.Intake.dayFacets.map((_,i)=>['closeMatter',{
       matter:'p/2/facet/day-'+i,account:'本面只核日窗，不追加政务事实'}])];
   let seq=0,receipt;
   judge=(packet,opts)=>{
     if(opts.id==='referee-clock-relief-audit'){
       const data=JSON.parse(packet.messages[0].text);receipt=data.receipt;
       assert.deepEqual(data,{receipt,claim:fact,ledger:{field:'原旨实拨赈银',amount:60,disbursed:true,received:false}});
       assert.deepEqual(aliases(c.GM),Array(3).fill(balance-60));assert.equal(order(c.GM).amount,60);
       return answer(JSON.stringify({accept:true,receipt}));
     }
     if(opts.id==='referee-chronicle'){
       assert.deepEqual(JSON.parse(packet.messages[0].text),{turn:2,rows:[{id:receipt,fact}]});
       return answer(JSON.stringify({order:[receipt],style:'annal'}));
     }
     assert.deepEqual(packet.tools.map(t=>t.name),['closeMatter','inspectDayRelief','fundDayRelief']);
     const next=tools.shift();
     return next?{...answer(''),assistant:{role:'assistant',toolCalls:[{name:next[0],input:next[1],id:'month-two-grant-'+(++seq)}]}}:answer('只核实拨、未到账。');
   };
   const dropCanonical=mode.endsWith('scalar-canonical');
   if(dropCanonical){
     const save=db.saveManyAtomic;
     db.saveManyAtomic=function(...args){
       for(const row of args[0])row.gameState.GM.fiscal.regions['grant-a'].ledgers.money+=121;
       return save.apply(this,args);
     };
   }
   await desk.click(page,label);assert.ifError(fixtureError);
   const pair=await read();
   if(dropCanonical){
     assert.deepEqual(pair.slice(0,2),thirty.slice(0,2));assert.equal(wires>startWires,true);
     assert.deepEqual(aliases(c.GM),Array(3).fill(balance));assert(!order(c.GM));assert(!track(c.GM));
     return console.log('PASS changed scalar destination in the actual candidate pair prevents sending the original funds');
   }
   assert.deepEqual(pair[0].gameState,pair[1].gameState);assert.deepEqual(clocks(pair[0]),[2,31,31,3]);
   assert.deepEqual(aliases(pair[0].gameState.GM),Array(3).fill(balance-60));
   assert(await c.SaveManager.loadFromSlot(0));assert.deepEqual(aliases(c.GM),Array(3).fill(balance-60));
   assert.equal(books(c.GM).sinks[tag],end.tag);assert.equal(books(c.GM).sinks['外部调整']||0,end.external);
   assert.equal(details(c.GM).length,1);assert.equal(order(c.GM).status,'pending');assert.equal(order(c.GM).deliveredAmount,0);
   assert.equal(track(c.GM)._reliefReceipts.length,1);
   assert.equal(c.TM.EdictOutcomes.collect(c.GM,{decree:original},2).length,0);
   assert.equal(unexpected,0);
   if(legacyRegion){
     const first=order(c.GM).id,observed=[],oldTick=c.EconomyLinkage.tick;
     function position(G){
       const leaf=c.TM.Referee.Writes.placeLookup()('grant-a'),formal=leaf.fiscal.ledgers.money;
       return Number.isFinite(formal.stock)?{kind:'object',amount:formal.stock,in:formal.thisTurnIn}:
         {kind:'scalar',amount:G.fiscal.regions['grant-a'].ledgers.money,
           in:G.fiscal.regions['grant-a'].ledgerAudit?.money?.thisTurnIn||0};
     }
     c.EconomyLinkage.tick=function(ctx){
       const was=position(c.GM),ret=oldTick.apply(this,arguments);
       const now=position(c.GM);
       observed.push({was,now,net:order(c.GM).deliveredAmount});return ret;
     };
     const privateAtArrival=mode.endsWith('scalar-private-arrival');
     if(privateAtArrival)c.GM.fiscal.regions['grant-a'].accessPolicy='ruler';
     for(let d=32;d<=60;d++)assert((await K.stepDay(c.GM,{silent:true})).ok);
     assert.equal(observed.length,1);assert.equal(c.GM.turn,3);
     const {was,now,net}=observed[0];
     assert(now.amount>was.amount&&net>0&&net<60);
     assert.equal(was.kind,now.kind);
     assert(Math.abs(now.amount-was.amount-net)<1e-7);
     assert(Math.abs(now.in-was.in-net)<1e-7);
     const firstCredit=track(c.GM)._nativeDayGrantArrival;
     if(privateAtArrival)assert(!firstCredit,'a genuinely paid but now restricted book must not yield optional public proof');
     else{
       assert(firstCredit,'the true native first credit is not mere pending delivery');
       assert.equal(firstCredit.order,first);assert.equal(firstCredit.net,net);
       assert.equal(firstCredit.receiver.kind,was.kind);assert.equal(firstCredit.receiver.region,'grant-a');
       assert(Math.abs(firstCredit.receiver.bookNet-net)<1e-7);
       assert.equal(firstCredit.month,K.configuredMonthlyReceipt(c.GM));assert.equal(firstCredit.day,60);
     }
     const noteBefore=()=>c.GM._aiMemory.at(-1)._refereeDayCloseout;
     const archive=vm.runInContext('(function(turnTag,distinctVol){'+src('ui/adapter/archive.js')+';return catalog;})',c)(String,x=>x);
     c.__newui={game:{perspective:desk.perspective}};
     const filed=()=>archive().filter(row=>row.type==='赈银原据入史');
     assert.equal(filed().length,0);
     const missingReceiver=mode.endsWith('scalar-no-receiver'),lostSource=privateAtArrival||missingReceiver;
     if(missingReceiver){
       const {receiver,...unproved}=firstCredit;
       track(c.GM)._nativeDayGrantArrival=unproved;
     }
     const prev=JSON.stringify([c.GM.guoku,c.GM.transferOrders,c.GM.adminHierarchy,c.GM.fiscal,c.GM._edictTracker.filter(r=>r.id!==e.id)]);
     const common=configuredDayJudge(c,31,60,'',3);let historyCalls=0;
     judge=(packet,opts)=>{
       if(opts.id!=='referee-chronicle'||lostSource)return common(packet,opts);
       historyCalls++;
       const material=JSON.parse(packet.messages[0].text);
       assert.equal(packet.tools.length,0);assert.equal(material.turn,3);assert.equal(material.rows.length,1);
       const row=material.rows[0];
       assert.equal(row.id,'first-credit:'+first+':60');
       assert.match(row.fact,/第 60 日，甲州赈银首期净入/);
       assert(row.fact.includes(String(Number(net.toFixed(8)))));assert(!row.fact.includes(original));
       return answer(JSON.stringify({order:[row.id],style:'annal'}));
     };
     page=open();assert(desk.select(page,label),text(page.opts.content));
     assert.equal(/首期实际净入/.test(text(page.opts.content)),!lostSource);
     await desk.click(page,label);assert.ifError(fixtureError);assert.equal(historyCalls,lostSource?0:1);assert.equal(unexpected,0);
     const filedPair=await read();
     assert.deepEqual(filedPair[0].gameState,filedPair[1].gameState);
     assert.deepEqual(clocks(filedPair[0]),[3,60,60,4]);
     assert.equal(noteBefore().kind,lostSource?'facets':'relief-arrival');assert.equal(filed().length,lostSource?0:1);
     assert.equal(JSON.stringify([c.GM.guoku,c.GM.transferOrders,c.GM.adminHierarchy,c.GM.fiscal,c.GM._edictTracker.filter(r=>r.id!==e.id)]),prev);
     assert(await c.SaveManager.loadFromSlot(0));assert.equal(filed().length,lostSource?0:1);
     assert.equal(order(c.GM).id,first);assert.equal(order(c.GM).deliveredAmount,net);
     assert.equal(track(c.GM)._reliefReceipts.length,1);
     assert.equal(track(c.GM)._nativeDayGrantArrival?.annal?.receipt,lostSource?undefined:'first-credit:'+first+':60');
     return console.log(lostSource?'PASS actual credit without its receiver proof is not exposed or filed':
       'PASS native month numeric recipient funds once, reaches its actual '+was.kind+' book, and C140 history reopens with the same original');
   }
   return console.log('PASS native month loss and new day-31 decree each settle once, with real paired reopen',mode);
 }
 if(mode==='review-gate-valid'){
   assert(c.TM.Timeline.blocksConfiguredDayReview(g),'a real active reminder without explicitly verified selection still blocks generic consumption');
   return console.log('PASS generic day gate still holds an actual original reminder without selection');
 }
 if(reviewRead){
   if(mode==='review-read-other-pending'){
     assert(c.TM.Timeline.schedule(g,{id:'another-real-reminder',kind:'deadline',afterDays:0,title:'另有原回案',visibility:'public'}).ok);
     assert((await K.stepDay(g,{silent:true})).ok);
     assert(g.timeline.pendingReview.some(x=>x.id==='another-real-reminder'));
   }
   if(mode==='review-read-private')review.notice.accessPolicy='ruler';
   if(mode==='review-read-wrong-side')review.original.ownerFactionId='elsewhere';
   if(mode==='review-read-ambiguous')g.timeline.pendingReview.push(structuredClone(review.pending));
   if(mode==='review-read-other-work')seedSchools(c,g,project,publicName,privateName,'school-two');
   if(mixedReview){
     seedSchools(c,g,project,publicName,privateName,'school-positive');
     c.crypto??=require('node:crypto').webcrypto;
   }
 }
 let page=open();
 if((grant||newGranary)&&mode.includes('-ordinary-')){
   const originalBefore=await read(),stock=g.guoku.ledgers.money.stock;
   const unit=g.guoku.unit.money,selected=g.edicts.at(-1);
   let ran=false;
   c._endTurn_aiInfer=async (edicts,xinglu,memRes,oldVars,ctx)=>{
     if(grant){
       const tracker=g._edictTracker.find(t=>t.id===selected.id);
       const correct=mode.endsWith('-copper-valid')||mode.endsWith('-geography')||mode.endsWith('-unitless')||mode.endsWith('-silver-valid');
       assert.equal(g.guoku.ledgers.money.stock,stock-(correct?60:0));
       assert.equal((g.transferOrders||[]).filter(x=>x.edictId===selected.id).length,correct?1:0);
       assert.equal(tracker._reliefReceipts?.length||0,correct?1:0);
       if(!correct){
         assert.match(tracker._reliefDeclined.at(-1).reason,/单位/);
         const effect={action:'transfer_to_region',purpose:'disaster_relief',fromAccount:'guoku.money',regionId:'grant-a',
           amount:60,edictClauseIndex:0,edictId:selected.id,operationId:selected.id,reason:'照本原旨给甲州拨赈'};
         const p1={central_local_actions:[effect]};
         c.TM.EdictEffects.begin(g,c.P,ctx,p1);
         assert(c.applyAITurnChanges(p1).ok);c.TM.EdictEffects.finish(g,ctx,p1);
         assert.equal(g.guoku.ledgers.money.stock,stock,'a fixed local reply cannot repeat the refused original allocation');
         assert.equal((g.transferOrders||[]).length,0);
         if(mode.endsWith('-copper-denied')){
           const independent={central_local_actions:[{...effect,operationId:'separate-local-distribution',edictId:undefined,amount:17,regionId:'grant-b'}]};
           c.TM.EdictEffects.begin(g,c.P,ctx,independent);
           assert(c.applyAITurnChanges(independent).ok);c.TM.EdictEffects.finish(g,ctx,independent);
           assert.equal(g.guoku.ledgers.money.stock,stock-17,'independent normal cash motion is not refused');
         }
       }
     }else{
       const {order,place,key}=newGranary,B=c.TM.BuildingOrders;
       const batch=ctx.input.buildingOrders;
       assert.deepEqual(Array.from(batch.ids),[key]);
       if(mode.endsWith('-late-copper'))g.guoku.unit.money='贯';
       if(mode.endsWith('-changed-paper'))selected.text=selected.text.replace('25两','24两');
       const [done]=B.apply(g,c.P,batch,{building_decisions:[{requestId:key,decision:'approve',costActual:25,timeActual:2}]});
       const correct=mode.endsWith('-silver-valid')||mode.endsWith('-native-cost');
       assert.equal(g.guoku.ledgers.money.stock,stock-(correct?25:0));
       assert.equal(order(g).receipt?.committed,correct);
       assert.equal(place(g).buildings.filter(b=>b._buildingOrderId===key).length,correct?1:0);
     }
     ran=true;
     throw Object.assign(Error('fixture stop after actual ordinary preparation and normal writers'),{name:'AbortError',code:'AI_ABORTED'});
   };
   await openNormalDesk(c).normalAdvance({court:false});
   assert(ran,'ordinary NewUI must reach its true write path');
   assert.equal(unexpected,0);assert.equal(wires,0);
   const fresh=await read();
   assert.deepEqual(fresh.slice(0,2),originalBefore.slice(0,2));
   assert.equal(fresh[2].gameState.GM.guoku.ledgers.money.stock,stock,'ordinary checkpoint predates debit');
   assert.equal(c.GM.guoku.unit.money,unit);
   return console.log('PASS original ordinary fiscal source and denomination without any model call',mode);
 }
 if(newGranary){
   const contents=text(page.opts.content),allowed=desk.select(page,label),initial=await read(),
     {place,order,e,body,key,months}=newGranary;
   const cash=G=>G.guoku.ledgers.money.stock,before=cash(g),oldRegional=JSON.stringify(g.adminHierarchy.fa.divisions[1]);
   const rows=G=>place(G).buildings.filter(b=>b._buildingOrderId===key);
   if(['granary-start-short','granary-start-private','granary-start-conditional','granary-start-appraisal','granary-start-copper'].includes(mode)){
     assert(!allowed);assert.equal(wires,0);assert.deepEqual(await read(),initial);
     assert.equal(cash(g),before);assert.equal(rows(g).length,0);assert.equal(order(g).status,'draft');
     return console.log('PASS insufficient, restricted, conditional or extra-designed granary is not offered on this narrow route',mode);
   }
   assert(allowed,'true regional UI proposal and explicit costed original should enter the native day docket: '+contents);
   assert.match(contents,new RegExp('甲州.*义仓.*25.*'+months));
   const matter='p/1/construction/day-granary-start',fact='甲州义仓已据原旨立项开工，国库实付25两，工期'+months+'回合，未完工。';
   const agenda=[['inspectDayGranaryStart',{matter}],['startDayGranary',{matter}],...
     c.TM.Referee.Intake.dayFacets.map((_,i)=>['closeMatter',{matter:'p/1/facet/day-'+i,account:'本面只核日窗，不追加政务事实'}])];
   const answer=text=>({ok:true,text,assistant:{role:'assistant',text,toolCalls:[]}});
   let receipt,audits=0,stories=0,serial=0;
   judge=(packet,opts)=>{
     assert(!packet.messages[0].text.includes(body));
     if(opts.id==='referee-clock-granary-start-audit'){
       audits++;
       const audit=JSON.parse(packet.messages[0].text);receipt=audit.receipt;
       assert.deepEqual(audit,{receipt,claim:fact,ledger:{field:'原旨义仓开工',paid:25,duration:months,completed:false}});
       assert.equal(cash(c.GM),before-25);assert.equal(rows(c.GM).length,1);assert.equal(rows(c.GM)[0].remainingTurns,months);
       if(!finishing&&mode.endsWith('late'))c.GM.qijuHistory.find(r=>r._edictRef===e.id).accessPolicy='ruler';
       if(mode.endsWith('late-copper'))c.GM.guoku.unit.money='贯';
       return answer(JSON.stringify({accept:finishing||!mode.endsWith('denied'),receipt}));
     }
     if(opts.id==='referee-chronicle'){
       stories++;
       assert.deepEqual(JSON.parse(packet.messages[0].text),{turn:1,rows:[{id:receipt,fact}]});
       return answer(JSON.stringify({order:[receipt],style:'annal'}));
     }
     const next=agenda.shift();
     return next?{...answer(''),assistant:{role:'assistant',toolCalls:[{id:'native-construction-'+(++serial),name:next[0],input:next[1]}]}}:answer('只核已证实开工。');
   };
   if(!finishing&&(mode.endsWith('canonical')||mode.endsWith('canonical-unit'))){
     const write=db.saveManyAtomic;
     db.saveManyAtomic=function(...a){
       for(const x of a[0]){
         if(mode.endsWith('canonical-unit'))x.gameState.GM.guoku.unit.money='贯';
         else rows(x.gameState.GM)[0].remainingTurns++;
       }
       return write.apply(this,a);
     };
   }
   await desk.click(page,label);assert.ifError(fixtureError);
   const pair=await read();
   assert.equal(unexpected,0);assert.equal(audits,1);
   assert.equal(JSON.stringify(c.GM.adminHierarchy.fa.divisions[1]),oldRegional);
   if(!finishing&&!mode.endsWith('positive')){
     assert.equal(cash(c.GM),before);assert.equal(c.GM.guoku.unit.money,'两');assert.equal(rows(c.GM).length,0);assert.equal(order(c.GM).status,'draft');
     assert.deepEqual(pair.slice(0,2),initial.slice(0,2));
     return console.log('PASS lost or declined construction proof restores stock, building, original case and both slots',mode);
   }
   assert.equal(stories,1);assert.deepEqual(pair[0].gameState,pair[1].gameState);assert.deepEqual(clocks(pair[0]),[1,1,1,1]);
   for(const G of [pair[0].gameState.GM,c.GM]){
     assert.equal(cash(G),before-25);assert.equal(rows(G).length,1);assert.equal(rows(G)[0].status,'building');
     assert.equal(rows(G)[0].remainingTurns,months);assert.equal(order(G).receipt.spent.money,25);
     assert.equal(order(G).receipt.spent.deficit,0);assert.equal(order(G).status,'applied');
   }
   c.renderGameState=no;c.enterGame=no;assert(await c.SaveManager.loadFromSlot(0));
   assert.equal(cash(c.GM),before-25);assert.equal(rows(c.GM).length,1);
   assert((await K.stepDay(c.GM,{silent:true})).ok);
   let reliefId,credit=()=>null,reliefOrder=()=>null,reliefInk=()=>null;
   if(mixed){
       const G=c.GM,[local]=G.adminHierarchy.player.divisions;
       assert.equal(c.TM.SimTime.now(G),2);
       const original='发太仓银60两赈济丙州。',form=c.document.getElementById('edict-polished-text');
       assert.equal(c.EdictParser.reliefRegion(G,original,{}).id,local.id);
       form.value=original;
       const E=vm.runInContext('(function(){'+src('ui/adapter/edict.js')+';return {applyPolished,clearDraft};})()',c);
       E.applyPolished(original,'replace');E.clearDraft();form.value='';
       const edict=G.edicts.at(-1);reliefId=edict.id;
       assert.equal(edict.status,'promulgated');assert.equal(edict.text,original);
       assert.equal(G.edicts.find(r=>r.id===e.id).text,body);assert.equal(G.edicts.find(r=>r.id===e.id).status,'draft');
       credit=()=>c.GM._edictTracker.find(o=>o.id===reliefId)?._nativeDayGrantArrival;
       reliefOrder=world=>world.transferOrders?.find(o=>o.edictId===reliefId);
       reliefInk=()=>c.GM.qijuHistory.find(r=>r._edictRef===reliefId);
       const matter='p/1/fiscal/day-relief',fact='丙州赈银60两已从太仓实拨、仍待转运，尚未到账。',
         acts=[['inspectDayRelief',{matter}],['fundDayRelief',{matter}],...c.TM.Referee.Intake.dayFacets.map((_,i)=>['closeMatter',{
           matter:'p/1/facet/day-'+i,account:'本面只核日窗，不追加政务事实'}])];
       let i=0,receipt;const beforeFunding=cash(G);
       judge=(packet,opts)=>{
         if(opts.id==='referee-clock-relief-audit'){
           const sent=JSON.parse(packet.messages[0].text);receipt=sent.receipt;
           assert.deepEqual(sent,{receipt,claim:fact,ledger:{field:'原旨实拨赈银',amount:60,disbursed:true,received:false}});
           assert.equal(reliefOrder(G).amount,60);assert.equal(reliefOrder(G).deliveredAmount,0);
           assert.equal(cash(G),beforeFunding-60);return answer(JSON.stringify({accept:true,receipt}));
         }
         if(opts.id==='referee-chronicle'){
           assert.deepEqual(JSON.parse(packet.messages[0].text),{turn:1,rows:[{id:receipt,fact}]});
           return answer(JSON.stringify({order:[receipt],style:'annal'}));
         }
         assert.deepEqual(packet.tools.map(t=>t.name),['closeMatter','inspectDayRelief','fundDayRelief']);
         const a=acts.shift();return a?{...answer(''),assistant:{role:'assistant',toolCalls:[{name:a[0],input:a[1],id:'joint-fund-'+(++i)}]}}:answer('仅核真实新赈拨款。');
       };
       page=open();assert(desk.select(page,label),text(page.opts.content));await desk.click(page,label);assert.ifError(fixtureError);
       const funded=await read();assert.deepEqual(clocks(funded[0]),[1,2,2,2]);
       assert.deepEqual(funded[0].gameState,funded[1].gameState);
       assert.equal(reliefOrder(funded[0].gameState.GM).deliveredAmount,0);
       assert.equal(rows(funded[0].gameState.GM)[0].remainingTurns,1);
     }
   else{
     page=open();assert(desk.select(page,label));assert(!text(page.opts.content).includes('义仓开工'));
     judge=configuredDayJudge(c,1,2,'',1);await desk.click(page,label);assert.ifError(fixtureError);
     assert.deepEqual(clocks((await read())[0]),[1,2,2,2]);assert.equal(cash(c.GM),before-25);
   }
   assert.equal(rows(c.GM)[0].remainingTurns,months);
   assert.deepEqual(Array.from(c.TM.BuildingOrders.collect(c.GM,c.P,{economic:body,decree:body}).ids),[]);
   const receiptStill=JSON.stringify(order(c.GM).receipt);
   if(!mixed){
     for(let d=3;d<=30;d++)assert((await K.stepDay(c.GM,{silent:true})).ok);
     assert.equal(c.GM.turn,2);assert.equal(rows(c.GM).length,1);assert.equal(rows(c.GM)[0].status,'building');
     assert.equal(rows(c.GM)[0].remainingTurns,1);
   }
   assert.equal(JSON.stringify(order(c.GM).receipt),receiptStill,'ordinary next month advances the original project without new construction payment');
   if(finishing){
     const manual=mode.endsWith('manual'),source=()=>c.GM.qijuHistory.find(r=>r._edictRef===e.id),
       mark=G=>order(G)._nativeGranaryCompletion;
     const monthDay=mixed?30:60,period=mixed?2:3,earlier=mixed?2:30;
     if(!mixed){
       judge=configuredDayJudge(c,2,30,'',2);
       page=open();assert(desk.select(page,label));await desk.click(page,label);assert.ifError(fixtureError);
     }
     const previous=await read();
     assert.deepEqual(clocks(previous[0]),mixed?[1,2,2,2]:[2,30,30,3]);
     assert.deepEqual(previous[0].gameState,previous[1].gameState);
     assert.equal(rows(previous[0].gameState.GM)[0].remainingTurns,1);
     assert(!mark(c.GM));
     for(let d=earlier+1;d<=monthDay;d++){
       assert((await K.stepDay(c.GM,{silent:true,skipMonthly:manual&&d===monthDay})).ok);
       if(d<monthDay)assert(!mark(c.GM));
     }
     if(manual)assert((await K.runMonthlySettlement(c.GM,{silent:true})).ok);
     assert.equal(c.GM.turn,period);assert.equal(rows(c.GM).length,1);
     assert.equal(rows(c.GM)[0].status,'completed');assert.equal(rows(c.GM)[0].appliedTurn,period);
     assert.equal(JSON.stringify(order(c.GM).receipt),receiptStill);
     if(manual){
       assert(!mark(c.GM));assert.deepEqual((await read()).slice(0,2),previous.slice(0,2));
       return console.log('PASS ordinary manual building completion cannot create native calendar historian proof');
     }
     const completion=mark(c.GM);
     assert(completion,'real native day 60 of the original works requires its own exact completion witness');
     assert.equal(completion.day,monthDay);assert.equal(completion.turn,period);
     assert.equal(completion.month,K.configuredMonthlyReceipt(c.GM));assert.equal(completion.order,key);
     assert(!completion.annal);
     const arc=vm.runInContext('(function(turnTag,distinctVol){'+src('ui/adapter/archive.js')+';return {catalog,CATS,AUTH};})',c)(String,x=>x);
     const {catalog}=arc,archive=()=>catalog().filter(x=>x.type==='义仓工竣入史');
     c.__newui={game:{perspective:desk.perspective}};
     assert.equal(archive().length,0);
     const restricted=mode.endsWith('private')&&!mode.endsWith('relief-private'),unproven=mode.endsWith('unproven');
     if(restricted)source().accessPolicy='ruler';
     if(unproven)delete order(c.GM)._nativeGranaryCompletion;
     const archiveRelief=()=>catalog().filter(x=>x.type==='赈银原据入史'),
       monthBook=()=>catalog().filter(x=>x.type==='日窗实录正文'),jointSourceHidden=mixed&&mode.endsWith('relief-private');
     const bookCanonical=mode.endsWith('-book-canonical'),styled=mode.includes('-book-')&&!bookCanonical,
       plain=mode.endsWith('-book-plain');
     assert.equal(monthBook().length,0);
     if(jointSourceHidden)reliefInk().accessPolicy='ruler';
     const realCredit=mixed?structuredClone(credit()):null;
     if(mixed){
       assert(realCredit&&realCredit.day===30&&realCredit.turn===2&&realCredit.month===completion.month);
       assert(realCredit.net>0&&realCredit.gross<60&&realCredit.net<realCredit.gross);
       assert.equal(archiveRelief().length,0);
     }
     const base=configuredDayJudge(c,earlier,monthDay,'',period),
       economics=()=>JSON.stringify([c.GM.guoku,c.GM.neitang,rows(c.GM),order(c.GM).receipt,reliefOrder(c.GM)]);
     const savedReal=economics();let archived=0;
     const lateRelief=mixed&&(mode.endsWith('-late')||mode.endsWith('-late-both')),
       lateWorks=mixed&&(mode.endsWith('-late-build')||mode.endsWith('-late-both')),
       queuedBoth=mixed&&mode.endsWith('-queue-both');
     if(queuedBoth){
       const enqueue=c._aiQueue.enqueue.bind(c._aiQueue),first=wires;
       c._aiQueue.enqueue=(work,...rest)=>enqueue(()=>{
         if(wires===first+6){reliefInk().accessPolicy='ruler';source().accessPolicy='ruler';}
         return work();
       },...rest);
     }
     judge=(packet,opts)=>{
       if(opts.id!=='referee-chronicle'||(!mixed&&(restricted||unproven)))return base(packet,opts);
       if(mixed){
         assert.equal(packet.tools.length,0);archived++;
         const summary=JSON.parse(packet.messages[0].text);
         assert.equal(summary.turn,2);
         const a=summary.rows.find(r=>r.fact.includes('首期净入')),b=summary.rows.find(r=>r.fact.includes('义仓'));
         assert.equal(summary.rows.length,mode.endsWith('private')?1:2);assert.equal(!!a,!jointSourceHidden);
         assert.equal(!!b,!restricted);
         if(a){assert.match(a.fact,/第 30 日，丙州赈银首期净入/);assert(a.fact.includes(String(Number(realCredit.net.toFixed(8)))));}
         if(b){assert.match(b.fact,/第 30 日，甲州义仓.*工竣/);assert(!b.fact.includes(body));}
         if(a&&b)assert.notEqual(a.id,b.id);
         if(lateRelief)reliefInk().accessPolicy='ruler';
         if(lateWorks)source().accessPolicy='ruler';
         const ids=summary.rows.map(x=>x.id).reverse();
         if(mode.endsWith('omitted'))ids.pop();
         if(mode.endsWith('duplicate'))ids[1]=ids[0];
         return answer(JSON.stringify({order:plain?ids.reverse():ids,style:plain?'plain':'annal'}));
       }
       assert.equal(packet.tools.length,0);archived++;
       const summary=JSON.parse(packet.messages[0].text);
       assert.equal(summary.turn,3);assert.equal(summary.rows.length,1);
       const item=summary.rows[0];
       assert.match(item.fact,/第 60 日.*甲州义仓.*工竣/);assert.match(item.fact,/未记开仓|不作开仓|不记开仓/);
       assert(!item.fact.includes(body));
       if(mode.endsWith('late'))source().accessPolicy='ruler';
       return answer(JSON.stringify({order:[item.id],style:'annal'}));
     };
     let changedPhysicalBody=false;
     if(mode.endsWith('canonical')){
       const save=db.saveManyAtomic;
       db.saveManyAtomic=function(...args){
         for(const x of args[0]){
           const G=x.gameState.GM;
           if(!bookCanonical){rows(G)[0].appliedTurn--;continue;}
           const row=G._refereeDayBodies[0],note=row._refereeDayCloseout;
           G._refereeDayBodies[0]={...row,_refereeDayCloseout:{...note,compilation:{...note.compilation,style:'plain'}}};
           changedPhysicalBody=true;
         }
         return save.apply(this,args);
       };
     }
     page=open();assert(desk.select(page,label),text(page.opts.content));
     if(mixed){
       assert.equal(text(page.opts.content).includes('首期实际净入'),!jointSourceHidden);
       assert.equal(text(page.opts.content).includes('义仓工竣事实'),!restricted);
     }
     await desk.click(page,label);assert.ifError(fixtureError);
     const final=await read();
     if(mixed){
       const badOrder=mode.endsWith('omitted')||mode.endsWith('duplicate');
       assert.equal(unexpected,0);assert.equal(archived,queuedBoth?0:badOrder?2:1);assert.equal(economics(),savedReal);
       if(badOrder)assert(desk.notices.some(([type,row])=>type==='kernel:toast'&&row.text.includes('仅保留已核原凭')));
       if(mode.endsWith('canonical')){
         if(bookCanonical)assert(changedPhysicalBody,'the real dual-slot write received the detached body mismatch');
         assert.equal(archive().length+archiveRelief().length+monthBook().length,0);
         assert.deepEqual(final.slice(0,2),previous.slice(0,2));
         return console.log('PASS neither receipt is filed when a true grant/works source or physical proof is invalid',mode);
       }
       assert.deepEqual(final[0].gameState,final[1].gameState);
       assert.deepEqual(clocks(final[0]),[2,30,30,3]);
       const hasWorks=!restricted&&!lateWorks&&!queuedBoth,hasRelief=!jointSourceHidden&&!lateRelief&&!queuedBoth;
       assert.equal(archive().length,hasWorks?1:0);assert.equal(archiveRelief().length,hasRelief?1:0);
       if(styled){
         const body=monthBook()[0]?.body||'',works='甲州义仓据原营造单工竣',grant='丙州赈银首期净入';
         assert.equal(monthBook().length,1,'the independently compiled order must produce a readable source-bound body in the ordinary archive');
         assert(monthBook()[0].privateLocal);assert.equal(monthBook()[0].when,'第 30 日');
         assert.equal(monthBook()[0].text,body);assert(body.includes(works)&&body.includes(grant));
         assert.equal(body.indexOf(works)<body.indexOf(grant),!plain);
         assert.match(body,plain?/^[^【].*赈银/s:/^【工程原据】/);
         assert(body.includes('不作全款到账')&&body.includes('不记开仓'));
         assert.doesNotMatch(body,/native-granary-completion:|first-credit:/);
         const screenRoot=h('main'),shell=(...args)=>Object.assign(h(...args),{addEventListener:no,setAttribute:no,querySelector:()=>null}),events={};
         const make=vm.runInContext('(function(h,replaceChildren,num){'+src('ui/screens/archive.js')+';return createArchive;})',c)(
           shell,(el,...children)=>el.replaceChildren(...children),String);
         const view=make({root:screenRoot,game:{archive:arc,on:(key,fn)=>{events[key]=fn;}},profile:()=>({annals:{archive:'史馆'}})});
         view.show(monthBook()[0].id);
         assert.equal(text(pick(screenRoot,n=>n?.tag==='div.sg-text')),body,'actual archive pane renders the composed text');
         if(mode.endsWith('-book-read-scope')){
           reliefInk().accessPolicy='ruler';events['game:changed']();
           assert.doesNotMatch(text(pick(screenRoot,n=>n?.tag==='div.sg-text')),/赈银|丙州/);
           delete reliefInk().accessPolicy;events['game:changed']();assert.equal(text(pick(screenRoot,n=>n?.tag==='div.sg-text')),body);
         }
         view.hide();
       }
       if(badOrder||lateRelief||lateWorks||queuedBoth){
         assert.equal(monthBook().length,0,'a neutral fallback is not a composed historian body');
         assert.equal(final[0].gameState.GM._refereeDayBodies?.length||0,0);
       }
       if(lateRelief||lateWorks||queuedBoth){
         const tag=final[0].gameState.GM._aiMemory.at(-1)._refereeDayCloseout;
         assert.equal(tag.kind,hasWorks?'granary-completion':hasRelief?'relief-arrival':'facets');
         assert(!tag.pairedConstruction);
         assert(desk.notices.some(([type,row])=>type==='kernel:toast'&&row.text.includes('部分旧史原据未采纳')));
       }
       if(hasWorks&&hasRelief){
         const note=c.GM._aiMemory.at(-1)._refereeDayCloseout;
         assert.equal(note.kind,'native-month-annals');assert.equal(note.receipt,credit().annal.receipt);
         assert.equal(note.pairedConstruction.receipt,mark(c.GM).annal.receipt);
         assert.equal(JSON.stringify(final[0].gameState.GM._aiMemory.at(-1)._refereeDayCloseout),JSON.stringify(note));
       }
       assert(await c.SaveManager.loadFromSlot(0));
       assert.equal(archive().length,hasWorks?1:0);assert.equal(archiveRelief().length,hasRelief?1:0);
       if(styled){
         assert.equal(monthBook().length,1);
         const precise=monthBook()[0].body;
         assert(!c.TM.Referee.PublicHistory.portableWorld(final[0].gameState.GM)._aiMemory?.some(n=>n._refereeDayCloseout));
         const oldPerspective=c.__newui.game.perspective;
         c.__newui.game.perspective=()=>({previewing:true});assert.equal(monthBook().length,0);
         c.__newui.game.perspective=oldPerspective;
         if(mode.endsWith('-book-read-scope')){
           reliefInk().accessPolicy='ruler';assert.equal(monthBook().length,1);
           assert.doesNotMatch(monthBook()[0].body,/赈银|丙州/);assert.match(monthBook()[0].body,/义仓/);
           source().accessPolicy='ruler';assert.equal(monthBook().length,0);
           delete reliefInk().accessPolicy;delete source().accessPolicy;assert.equal(monthBook()[0].body,precise);
           const stamp=c.GM._aiMemory.at(-1)._refereeDayCloseout.compilation;
           stamp.order=[stamp.order[0],stamp.order[0]];assert.equal(monthBook().length,0);
           assert(await c.SaveManager.loadFromSlot(0));assert.equal(monthBook()[0].body,precise);
         }
       }
       if(hasWorks&&hasRelief){
         const rewrites=[credit().annal.receipt,mark(c.GM).annal.receipt],stock=economics(),
           fullCopy=styled?monthBook()[0]?.body:'';
         assert((await K.stepDay(c.GM,{silent:true})).ok);
         judge=configuredDayJudge(c,30,31,'',2);
         const recap=mode.includes('-recall-'),masked=mode.endsWith('-recall-limit'),queuedMask=mode.endsWith('-recall-queued'),
           worksHidden=mode.endsWith('-recall-construction')||mode.endsWith('-recall-pointer'),pointerHidden=mode.endsWith('-recall-pointer');
         let shots=[],changed=false;
         if(recap){
           const inspect=db.verifyConfiguredNativeMonthRecap;
           if(typeof inspect==='function'&&queuedMask)db.verifyConfiguredNativeMonthRecap=async function(...args){
             const verified=await inspect.apply(this,args);reliefInk().accessPolicy='ruler';changed=true;return verified;
           };
           if(masked)reliefInk().accessPolicy='ruler';
           if(pointerHidden)c.GM._aiMemory.at(-1)._refereeDayCloseout.pairedConstruction.accessPolicy='ruler';
           else if(worksHidden)source().accessPolicy='ruler';
           observeCivilWire=(data,wire)=>{
             if(data.tools?.length)shots.push(wire);
           };
         }
         page=open();assert(desk.select(page,label));await desk.click(page,label);assert.ifError(fixtureError);
         assert.deepEqual([credit().annal.receipt,mark(c.GM).annal.receipt],rewrites);
         assert.equal(economics(),stock);assert.equal(archive().length+archiveRelief().length,masked||queuedMask||worksHidden&&!pointerHidden?1:2);
         if(styled){
           assert.equal(monthBook().length,1,'archive正文 is not limited to the immediately following prompt');
           assert(await c.SaveManager.loadFromSlot(0));assert.equal(monthBook().length,1);
         }
         if(mode.endsWith('-book-aging')){
           const seq=credit().annal.sequence,transferred=credit().net,charged=JSON.stringify(order(c.GM).receipt);
           observeCivilWire=(data,wire)=>{
             assert(data.tools?.length,'a retained chronicle is never sent to a new historian');
             assert.doesNotMatch(wire,/赈银首期净入|义仓据原营造单工竣/);
           };
           for(let d=32;d<=51;d++){
             assert((await K.stepDay(c.GM,{silent:true,hasKey:false})).ok,'actual native day '+d);
             judge=configuredDayJudge(c,d-1,d,'',2);
             page=open();assert(desk.select(page,label),text(page.opts.content));await desk.click(page,label);
             assert.equal(c.GM.clock.lastInferenceDay,d);
           }
           assert(!c.GM._aiMemory.some(n=>n._refereeDayCloseout?.sequence===seq),
             'the real short-memory writing ring aged out that original note');
           assert.equal(monthBook()[0]?.body,fullCopy,'a legitimate composed chapter must outlive unrelated short notes');
           let physical=await read();assert.deepEqual(clocks(physical[0]),[2,51,51,24]);
           assert.deepEqual(physical[0].gameState,physical[1].gameState);
           for(let twice=0;twice<2;twice++){assert(await c.SaveManager.loadFromSlot(0));assert.equal(monthBook()[0]?.body,fullCopy);}
           assert.equal(credit().net,transferred);assert.equal(JSON.stringify(order(c.GM).receipt),charged);
           const entry=c.GM._refereeDayBodies[0];
           c.GM._refereeDayBodies.push(structuredClone(entry));assert.equal(monthBook().length,0);
           c.GM._refereeDayBodies.pop();assert.equal(monthBook()[0]?.body,fullCopy);
           reliefInk().accessPolicy='ruler';assert.doesNotMatch(monthBook()[0]?.body||'',/丙州|赈银/);
           assert.match(monthBook()[0]?.body||'',/工竣/);
           source().accessPolicy='ruler';assert.equal(monthBook().length,0);
           let exported;c.TM.fileExport={saveJsonParts(parts){exported=parts.join('');return Promise.resolve({mode:'download'});}};
           await c.SaveManager.exportSave(0);
           const portable=JSON.parse(exported).gameState.GM;
           assert(!portable._refereeDayBodies&&!portable._aiMemory.some(n=>n._refereeDayCloseout));
           assert.equal(portable.transferOrders.find(x=>x.id===reliefOrder(c.GM).id).deliveredAmount,transferred);
           assert.deepEqual(await read(),physical,'archive reads, withdrawal in the live view and export never rewrite either original slot');
         }
         if(recap){
           assert.equal(shots.length,6,'existing five faces and completion only; no extra memory call');
           const book='【前窗已核月结实账·只读往事】',grant='丙州赈银首期净入',works='甲州义仓据原营造单工竣';
           assert(shots[0].includes(book),'current neutral first packet must carry independently proven readable past work');
           assert.equal(shots[0].includes(works),!worksHidden);
           assert.equal(shots[0].includes(grant),!masked&&!queuedMask);
           if(queuedMask)assert(changed,'real pair validation occurred before change of current access');
           assert(shots.every(w=>!w.includes(body)&&!w.includes(rewrites[0])&&!w.includes(rewrites[1])));
           assert(shots.slice(1).every(w=>!w.includes(book)&&!w.includes(grant)&&!w.includes(works)),
             'replay and later sends may not repeat or invent the previous recap');
           const after=await read();assert.deepEqual(clocks(after[0]),[2,31,31,4]);assert.deepEqual(after[0].gameState,after[1].gameState);
           assert(await c.SaveManager.loadFromSlot(0));
           assert((await K.stepDay(c.GM,{silent:true})).ok);
           judge=configuredDayJudge(c,31,32,'',2);shots=[];
           page=open();assert(desk.select(page,label));await desk.click(page,label);assert.ifError(fixtureError);
           assert.equal(shots.length,6);
           assert(shots.every(w=>!w.includes(book)&&!w.includes(grant)&&!w.includes(works)),'no broad archival replay after the one next window');
         }
       }
       return console.log('PASS actual paired post-month window archives only still-authorized receipt sources without refiling the original accounts',mode);
     }
     assert.equal(unexpected,0);assert.equal(archived,restricted||unproven?0:1);
     assert.equal(economics(),savedReal,
       'later history never repeats the genuine earlier project charge or month work');
     if(mode.endsWith('canonical')){
       assert.equal(archive().length,0);assert.deepEqual(final.slice(0,2),previous.slice(0,2));
       return console.log('PASS later source or completion detail changes prevent the history write, not the completed native works',mode);
     }
     assert.deepEqual(final[0].gameState,final[1].gameState);assert.deepEqual(clocks(final[0]),[3,60,60,4]);
     const count=restricted||unproven||mode.endsWith('late')?0:1;
     assert.equal(archive().length,count);
     assert(await c.SaveManager.loadFromSlot(0));
     assert.equal(archive().length,count);
     if(archive().length){
       assert.equal(archive()[0].when,'第 60 日');
       const portable=c.TM.Referee.PublicHistory.portableWorld(final[0].gameState.GM);
       assert(!mark(portable));assert.equal(rows(portable)[0].status,'completed');assert.equal(JSON.stringify(order(portable).receipt),receiptStill);
       const originalPerspective=c.__newui.game.perspective;
       c.__newui.game.perspective=()=>({previewing:true});
       assert.equal(archive().length,0);
       c.__newui.game.perspective=originalPerspective;
       source().accessPolicy='ruler';assert.equal(archive().length,0);
       assert.equal(rows(c.GM)[0].status,'completed');assert.equal(JSON.stringify(order(c.GM).receipt),receiptStill);
     }
     return console.log('PASS actual native completion flows to its own fixed public-source historian and physical reopen',mode);
   }
   return console.log('PASS actual costed new granary paid once, starts native work, survives reopen and naturally advances at real month');
 }
 if(appointment){
   const contents=text(page.opts.content),allowed=desk.select(page,label),before=await read();
   const {actor,tracker,readSeat,source,id}=appointment,
     incumbent=G=>G.chars.find(r=>r.id===actor.id),tC=G=>G.edicts.find(e=>e.id===id),loyalty=actor.loyalty;
   const other=G=>JSON.stringify([G.guoku,G.neitang,G.armies,G.letters]),priorOther=other(g),annals=officeArchive(c,desk);
   assert.equal(annals().length,0,'ordinary seating before independent close is not dated history');
   if(['appoint-day-unissued','appoint-day-travel','appoint-day-private','appoint-day-draft','appoint-day-ambiguous'].includes(mode)){
     assert(!allowed);assert.equal(wires,0);assert.deepEqual(await read(),before);
     assert(readSeat(g)._pendingEdict);assert.equal(tracker(g).status,'pending');assert.equal(actor.loyalty,loyalty);
     if(mode.endsWith('draft'))assert(appointment.E.draft().economic.includes('另一道'));
     return console.log('PASS only a genuine published, same-seat and already local civil appointment enters native verification',mode);
   }
   assert(allowed,'real NewUI civil appointment and explicit publication should offer native verification: '+contents);
   assert.match(contents,/原任核册/);
   const matter='p/1/office/day-civil',fact=actor.name+'已由原官制授国子监监丞；只核实任原册，不重任或记赴任。';
   const acts=[['inspectDayCivilAppointment',{matter}],['verifyDayCivilAppointment',{matter}],...
     c.TM.Referee.Intake.dayFacets.map((_,i)=>['closeMatter',{matter:'p/1/facet/day-'+i,account:'本面只核日窗，不追加政务事实'}])];
   let receipt,audits=0,story=0,turn=0;
   const badFolio=mode.includes('-bad-folio-');
   const answer=text=>({ok:true,text,assistant:{role:'assistant',text,toolCalls:[]}});
   judge=(packet,opts)=>{
     assert(!packet.messages[0].text.includes(source),'do not send the raw official paper to model stages');
     if(opts.id==='referee-clock-appointment-audit'){
       audits++;
       const data=JSON.parse(packet.messages[0].text);
       receipt=data.receipt;assert.equal(data.claim,fact);
       assert.equal(incumbent(c.GM).loyalty,loyalty+3);assert.equal(tracker(c.GM).status,'executed');
       if(mode.endsWith('late'))tC(c.GM).accessPolicy='ruler';
       return answer(JSON.stringify({accept:true,receipt}));
     }
     if(opts.id==='referee-chronicle'){
       story++;
       const material=JSON.parse(packet.messages[0].text);
       assert.equal(material.turn,1);assert.deepEqual(material.rows,[{id:receipt,fact}]);
       assert.equal(opts.correction,story===2);
       return answer(JSON.stringify({order:[badFolio?'r999':receipt],style:'annal'}));
     }
     const next=acts.shift();
     return next?{...answer(''),assistant:{role:'assistant',toolCalls:[{id:'day-appointment-'+(++turn),name:next[0],input:next[1]}]}}:answer('原案已核。');
   };
   if(mode.endsWith('canonical')){
     const write=db.saveManyAtomic;
     db.saveManyAtomic=function(...args){
       for(const x of args[0]){
         if(mode.endsWith('seat-canonical')){
           const detached=x.gameState.GM,raw=readSeat(detached).actualHolders.find(r=>r.characterId===actor.id);
           raw._appointmentEpisode=++detached._officeAppointmentSequence;
         }else incumbent(x.gameState.GM).loyalty++;
       }
       return write.apply(this,args);
     };
   }
   await desk.click(page,label);assert.ifError(fixtureError);assert.equal(unexpected,0);assert.equal(audits,1);
   const pair=await read();
   if(!mode.endsWith('positive')){
     assert.deepEqual(pair.slice(0,2),before.slice(0,2));
     assert.equal(incumbent(c.GM).loyalty,loyalty);assert.equal(tracker(c.GM).status,'pending');
     assert(readSeat(c.GM)._pendingEdict,'failed seal keeps the original already-seated pending act');
     return console.log('PASS failed source or detached record does not lock or reappoint the original',mode);
   }
   assert.equal(story,badFolio?2:1);
   assert.equal(other(c.GM),priorOther);assert.equal(other(pair[0].gameState.GM),priorOther);
   assert.deepEqual(clocks(pair[0]),[1,1,1,1]);assert.deepEqual(pair[0].gameState,pair[1].gameState);
   for(const G of [pair[0].gameState.GM,c.GM]){
     assert.equal(incumbent(G).loyalty,loyalty+3);
     assert.equal(incumbent(G).careerHistory.filter(r=>r.appointmentOrderId===tracker(G).id).length,1);
     assert.equal(tracker(G).status,'executed');assert(!readSeat(G)._pendingEdict);
     assert.equal(tracker(G).outcomes.length,1);
     assert.equal(tracker(G).outcomes[0].source,'office-tree');
     assert.equal(appointment.roster(G),appointment.originalRoster);
   }
   c.renderGameState=no;c.enterGame=no;assert(await c.SaveManager.loadFromSlot(0));
   assert.equal(incumbent(c.GM).loyalty,loyalty+3);assert(!readSeat(c.GM)._pendingEdict);
   assert.equal(appointment.roster(c.GM),appointment.originalRoster);
   assert.equal(annals().length,1);
   assert(annals()[0].body.includes('国子监·监丞于第 1 日核册')&&!annals()[0].body.includes('实到'));
   assert(annals()[0].privateLocal);
   assert.equal(annals.folios().length,badFolio?0:1,'only an independently arranged original is a formal office folio');
   if(!badFolio){
     const folio=annals.folios()[0],named=incumbent(c.GM);
     assert(folio.body.includes('【官任原据】'+annals()[0].body)&&!folio.body.includes(source)&&folio.privateLocal);
     assert(!folio.body.includes('已殁')&&!folio.body.includes('在世')&&!folio.body.includes('实到'));
     named.location='后来移居外州';named.alive=false;
     assert.equal(annals.folios()[0].body,folio.body,'present life and whereabouts say nothing about the authenticated earlier office event');
     named.public=false;assert.equal(annals.folios().length,0);delete named.public;
     named.alive=true;named.location=c.GM._capital||'京师';
     const originalName=named.name;named.name='不能改写原任册的姓名';
     assert.equal(annals.folios().length,0);named.name=originalName;
     assert.equal(annals.folios()[0].body,folio.body);
   }
   assert.equal(c.TM.EdictOutcomes.collect(c.GM,{decree:source},1).length,0);
   assert((await K.stepDay(c.GM,{silent:true})).ok);
   page=open();assert(desk.select(page,label));assert(!text(page.opts.content).includes('原任核册'));
   judge=configuredDayJudge(c,1,2,'',1);await desk.click(page,label);assert.ifError(fixtureError);
   assert.equal(incumbent(c.GM).loyalty,loyalty+3);assert.equal(tracker(c.GM).outcomes.length,1);
   assert.deepEqual(clocks((await read())[0]),[1,2,2,2]);
   if(mode==='appoint-day-allegiance-positive'){
     while(c.GM.turn===1){
       const tick=await K.stepDay(c.GM,{silent:true,hasKey:false});assert(tick.ok,JSON.stringify(tick));
     }
     const active=c.GM,named=incumbent(active),counts=()=>[annals().length,annals.folios().length];
     assert.equal(active.turn,2);assert.equal(T.now(active),30);assert.deepEqual(counts(),[1,1]);
     const proof=G=>JSON.stringify([tracker(G)._nativeDayOfficeAnnal,tracker(G)._nativeDayCivilAppointment,
       tracker(G)._appointmentAction,incumbent(G).careerHistory,readSeat(G)._history]);
     const head=proof(active);
     const result=c.applyAITurnChanges({narrative:'',allegiance_changes:[{
       character:named.id,newFaction:'fb-office-transfer',reason:'因家属先行归附乙方，今由两方议定改籍',type:'return'
     }]});
     assert.equal(named.factionId,'fb-office-transfer',JSON.stringify(result));assert.equal(proof(active),head);
     assert.deepEqual(counts(),[1,1],'a verified tenure is not erased by a later legitimate allegiance change');
     assert(await c.SaveManager.saveToSlot(0,'研读已核原任与后月改籍'));assert(await c.SaveManager.loadFromSlot(0));
     assert.equal(incumbent(c.GM).factionId,'fb-office-transfer');
     assert.equal(tracker(c.GM)._nativeDayOfficeAnnal.turn,1);assert.equal(c.TM.Referee.Pending.playerSeat(c.GM).f.id,'fa');
     assert.equal(proof(c.GM),head);assert.deepEqual(counts(),[1,1]);
     incumbent(c.GM).public=false;assert.deepEqual(counts(),[0,0]);assert.equal(proof(c.GM),head);
     assert.equal(unexpected,0);
     return console.log('PASS actual subsequent allegiance change preserves the cited office history without widening visibility');
   }
   return console.log('PASS native exact civil seat is verified without appointing again, then reopened and continued');
 }
 if(rejection&&!mixedTax){
   const contents=text(page.opts.content),allowed=desk.select(page,label),initial=await read();
   const {get,reply,actor,first,loyalty,stress}=rejection;
   const author=G=>G.chars.find(r=>r.id===actor.id),status=G=>get(G)._commitApplied;
   if(['rejection-day-private','rejection-day-remote','rejection-day-two'].includes(mode)){
     assert(!allowed);assert.match(contents,/批件.*待提交/);
     assert.equal(wires,0);assert(!status(g));assert.deepEqual(await read(),initial);
     if(mode.endsWith('private')){
       c._commitMemorialDecisions();
       assert(status(g),'existing ordinary writer still owns the particular private disposition');
     }
     return console.log('PASS actual private, nonlocal or additional originals remain ordinary-only',mode);
   }
   assert(allowed,'true local original already personally rejected must be eligible for the native day route: '+contents);
   assert.match(contents,/已驳回的本地原奏/);assert(!contents.includes(reply));
   if(mode.endsWith('after-offer'))get(g).public=false;
   const baseline=configuredDayJudge(c,0,1,'',1);
   let stories=0,actualWrite=false;
   judge=(packet,opts)=>{
     assert(!status(c.GM),'human disposition remains a local write only after the last provider callback');
     if(opts.id==='referee-chronicle')stories++;
     const result=baseline(packet,opts);
     if(mode.endsWith('late')&&opts.id==='referee-turn'&&!result.assistant.toolCalls.length)get(c.GM)._secret=true;
     return result;
   };
   if(mode.endsWith('canonical')){
     const write=db.saveManyAtomic;
     db.saveManyAtomic=function(...args){
       actualWrite=true;
       assert(status(c.GM));assert.equal(author(c.GM).loyalty,loyalty-3);
       for(const item of args[0])author(item.gameState.GM).loyalty++;
       return write.apply(this,args);
     };
   }
   await desk.click(page,label);assert.ifError(fixtureError);
   const pair=await read();
   assert.equal(unexpected,0);
   if(!mode.endsWith('positive')){
     assert.equal(wires,mode.endsWith('after-offer')?0:6);
     if(!mode.endsWith('after-offer'))assert(desk.notices.some(([k,v])=>k==='kernel:toast'&&/未提交.*已还原/.test(v.text)));
     assert.equal(stories,0);
     assert.equal(actualWrite,mode.endsWith('canonical'));
     assert.deepEqual(pair.slice(0,2),initial.slice(0,2));
     assert.equal(author(c.GM).loyalty,loyalty);assert.equal(Number(author(c.GM).stress)||0,stress);
     assert(!status(c.GM));assert.equal(get(c.GM).reply,reply);
     return console.log('PASS only the exact unchanged signed local action can finish the native day',mode);
   }
   assert.equal(wires,6);assert.equal(stories,0);
   assert(desk.notices.some(([k,v])=>k==='kernel:toast'&&/已封存本人原驳的本地后果/.test(v.text)));
   assert.deepEqual(pair[0].gameState,pair[1].gameState);
   assert.deepEqual(clocks(pair[0]),[1,1,1,1]);
   for(const G of [pair[0].gameState.GM,c.GM]){
     assert(status(G));assert.equal(get(G).reply,reply);
     assert.equal(author(G).loyalty,loyalty-3);assert.equal(author(G).stress,Math.min(100,stress+5));
     assert(!(G.letters||[]).some(r=>r._memorialId===first));
     assert(!JSON.stringify(G._aiMemory).includes(reply));assert(!JSON.stringify(G.shijiHistory).includes(reply));
     const note=G._aiMemory.at(-1)._refereeDayCloseout;
     assert.equal(note.kind,'local-rejection');assert.equal(note.receipt,null);
   }
   c.renderGameState=no;c.enterGame=no;
   assert(await c.SaveManager.loadFromSlot(0));assert(status(c.GM));
   assert.equal(get(c.GM).reply,reply);assert.equal(author(c.GM).loyalty,loyalty-3);
   c._commitMemorialDecisions();assert.equal(author(c.GM).loyalty,loyalty-3);
   assert((await K.stepDay(c.GM,{silent:true})).ok);
   page=open();assert(desk.select(page,label));assert(!text(page.opts.content).includes('已驳回的本地原奏'));
   judge=configuredDayJudge(c,1,2,'',1);await desk.click(page,label);assert.ifError(fixtureError);
   assert.deepEqual(clocks((await read())[0]),[1,2,2,2]);assert.equal(author(c.GM).loyalty,loyalty-3);
   return console.log('PASS actual personally signed local rejection affects only the original NPC once and survives native reopen');
 }
 if(grant){
   if(threadMode)c.__newui={game:{perspective:desk.perspective}};
   const allowed=desk.select(page,label),initial=await read();
   if(['grant-day-private','grant-day-foreign','grant-day-negated','grant-day-standing','grant-day-short','grant-day-copper'].includes(mode)){
     assert(!allowed,text(page.opts.content));assert.equal(wires,0);assert.deepEqual(await read(),initial);
     return console.log('PASS invalid original grant is not offered',mode);
   }
   assert(allowed,'genuinely decreed single public relief should enter day docket: '+text(page.opts.content));
   assert.match(text(page.opts.content),/甲州.*60.*未作到账|甲州.*60.*不作到账/);
   const acct=G=>G.guoku.ledgers.money.stock,rooms=G=>G.adminHierarchy.player.divisions;
   const before=acct(g),cash=d=>d.fiscal.ledgers.money.stock,
     local=JSON.stringify([rooms(g).map(cash),g.activeDisasters,g.neitang]),id=grant.e.id;
   const order=G=>G.transferOrders?.find(t=>t.edictId===id);
   const tracker=G=>G._edictTracker?.find(t=>t.id===id);
   const fact='甲州赈银60两已从太仓实拨、仍待转运，尚未到账。',matter='p/1/fiscal/day-relief';
   const acts=[['inspectDayRelief',{matter}],['fundDayRelief',{matter}],...
     c.TM.Referee.Intake.dayFacets.map((_,i)=>['closeMatter',{matter:'p/1/facet/day-'+i,account:'本面只核日窗，不追加政务事实'}])];
   let receipt,step=0,audits=0,story=0;
   const verdict=text=>({ok:true,text,assistant:{role:'assistant',text,toolCalls:[]}});
   judge=(packet,opts)=>{
     if(opts.id==='referee-clock-relief-audit'){
       const sent=JSON.parse(packet.messages[0].text);receipt=sent.receipt;audits++;
       assert.deepEqual(sent,{receipt,claim:fact,ledger:{field:'原旨实拨赈银',amount:60,disbursed:true,received:false}});
       assert.equal(acct(g),before-60);assert.equal(order(g).amount,60);assert.equal(order(g).deliveredAmount,0);
       if(mode==='grant-day-late-private')grant.ink._private=true;
       if(mode.endsWith('late-copper'))c.GM.guoku.unit.money='贯';
       return verdict(JSON.stringify({accept:mode!=='grant-day-denied',receipt}));
     }
     if(opts.id==='referee-chronicle'){
       story++;assert.deepEqual(JSON.parse(packet.messages[0].text),{turn:1,rows:[{id:receipt,fact}]});
       return verdict(JSON.stringify({order:[receipt],style:'annal'}));
     }
     assert.deepEqual(packet.tools.map(t=>t.name),['closeMatter','inspectDayRelief','fundDayRelief']);
     const next=acts.shift();
     return next?{...verdict(''),assistant:{role:'assistant',toolCalls:[{id:'day-grant-'+(++step),name:next[0],input:next[1]}]}}:verdict('只核实拨、未到账。');
   };
   if(mode==='grant-day-canonical'||mode==='grant-day-canonical-unit'){
     const write=db.saveManyAtomic;
     db.saveManyAtomic=function(...args){
       if(mode.endsWith('canonical-unit'))args[0][0].gameState.GM.guoku.unit.money='贯';
       else order(args[0][0].gameState.GM).deliveredAmount=1;
       return write.apply(this,args);
     };
   }
   await desk.click(page,label);
   const arrivalTest=mode.startsWith('grant-day-arrival-'),continuation=mode.startsWith('grant-day-open-');
   const pair=await read(),ok=arrivalTest||continuation||threadMode||['grant-day-positive','grant-day-legacy'].includes(mode);
   assert.equal(unexpected,0);assert.equal(audits,1);
   assert.equal(JSON.stringify([rooms(g).map(cash),g.activeDisasters,g.neitang]),local);
   if(!ok){
     assert.equal(acct(g),before);assert(!order(g));assert(!tracker(g));assert.deepEqual(pair.slice(0,2),initial.slice(0,2));
     return console.log('PASS failed independent grant verification kept both accounting states unchanged',mode);
   }
   assert.equal(story,1);
   assert.deepEqual(clocks(pair[0]),[1,1,1,1]);assert.deepEqual(pair[0].gameState,pair[1].gameState);
   const sealed=pair[0].gameState.GM;
   assert.equal(acct(sealed),before-60);
   const originalOrder=order(sealed),proof=tracker(sealed)._reliefReceipts;
   assert.equal(originalOrder.toRegion,'grant-a');assert.equal(originalOrder.status,'pending');
   assert.equal(proof.length,1);assert.equal(proof[0].orderId,originalOrder.id);
   assert.equal(sealed._aiMemory.at(-1)._refereeDayCloseout.kind,'relief-funds');
   assert(await c.SaveManager.loadFromSlot(0));assert.equal(acct(c.GM),before-60);
   assert.equal(order(c.GM).deliveredAmount,0);
   assert.equal(c.TM.EdictOutcomes.collect(c.GM,{decree:grant.original},1).length,0);
   if(threadMode){
     c.__newui={game:{perspective:desk.perspective}};
     return require('./lib-referee-open-threads').verify({c,mode,original:sealed,id,order,stock:acct,open,desk,label,read,
       setJudge:f=>judge=f,observe:f=>observeCivilWire=f,offlineAsset,checkOutward:()=>unexpected++,unexpected:()=>unexpected});
   }
   if(continuation){
     c.__newui={game:{perspective:desk.perspective}};
     const archived=sealed._aiMemory.at(-1)._refereeDayCloseout,
       recorded=!['grant-day-open-normal','grant-day-open-receipts-only'].includes(mode),
       shows=mode==='grant-day-open-positive';
     assert.equal(archived.pendingRelief?.order,recorded?originalOrder.id:undefined);
     assert.equal(archived.receipt,receipt);
     assert(!c.TM.Referee.PublicHistory.portableWorld(sealed)._aiMemory?.some(row=>row._refereeDayCloseout));
     assert((await K.stepDay(c.GM,{silent:true})).ok);
     const first=wires,ink=()=>c.GM.qijuHistory.find(row=>row._edictRef===id),out=[];
     let maskWorked=false;
     if(mode.endsWith('-private'))ink().accessPolicy='ruler';
     if(mode.endsWith('-unreadable'))order(c.GM)._hidden=true;
     if(mode.endsWith('-queue')){
       const verify=db.verifyConfiguredPendingReliefRecap;
       assert.equal(typeof verify,'function');
       db.verifyConfiguredPendingReliefRecap=async function(...args){
         const approved=await verify.apply(this,args);
         assert(approved?.length,'the original, physically paired witness passed before its disclosure changed');
         maskWorked=true;
         ink().accessPolicy='ruler';
         return approved;
       };
     }
     if(mode.endsWith('-unknown'))c.GM._aiMemory.at(-1)._refereeDayCloseout.pendingRelief.order='unrelated-order';
     const header='【前窗留查·赈运未结】',detail='甲州赈银60两已从太仓实拨';
     observeCivilWire=(body,string)=>{
       assert(body.tools?.length,'a pure continuation does not separately call the historian or issue money');
       out.push(string);
     };
     judge=configuredDayJudge(c,1,2,'',1);
     page=open();assert(desk.select(page,label));await desk.click(page,label);
     assert.equal(unexpected,0);assert.equal(wires-first,6);
     if(mode.endsWith('-queue'))assert(maskWorked);
     assert.equal(out[0].includes(header),shows);assert.equal(out[0].includes(detail),shows);
     assert(out.slice(1).every(w=>!w.includes(header)&&!w.includes(detail)));
     assert(out.every(w=>!w.includes(originalOrder.id)&&!w.includes(grant.original)));
     const after=await read();
     assert.deepEqual(clocks(after[0]),[1,2,2,2]);assert.deepEqual(after[0].gameState,after[1].gameState);
     assert(await c.SaveManager.loadFromSlot(0));assert.equal(acct(c.GM),before-60);
     assert.deepEqual([c.GM.transferOrders.length,order(c.GM).id,order(c.GM).processedAmount,order(c.GM).deliveredAmount],
       [1,originalOrder.id,0,0]);
     if(shows){
       assert((await K.stepDay(c.GM,{silent:true})).ok);out.length=0;
       judge=configuredDayJudge(c,2,3,'',1);
       page=open();assert(desk.select(page,label));await desk.click(page,label);
       assert.equal(out.length,6);assert(out.every(w=>!w.includes(header)&&!w.includes(detail)));
       assert.equal(order(c.GM).status,'pending');assert.equal(acct(c.GM),before-60);
     }
     return console.log('PASS actual explicit pending relief note is read only from its compatible original archive and never reissues payment',mode);
   }
   if(mode==='grant-day-legacy'){
     assert((await K.stepDay(c.GM,{silent:true})).ok);
     let receiptAtPrep;
     const sendCount=wires;
     c._endTurn_aiInfer=async edicts=>{
       receiptAtPrep={edicts,stock:acct(c.GM),id:order(c.GM).id,length:c.GM.transferOrders.length};
       throw Object.assign(Error('stop after real ordinary prep, before sending'),{name:'AbortError',code:'AI_ABORTED'});
     };
     await openNormalDesk(c).normalAdvance({court:false});
     assert(receiptAtPrep);assert(!JSON.stringify(receiptAtPrep.edicts).includes(grant.original));
     assert.deepEqual([receiptAtPrep.id,receiptAtPrep.stock,receiptAtPrep.length],[originalOrder.id,before-60,1]);
     assert.equal(wires,sendCount);assert.deepEqual((await read()).slice(0,2),pair.slice(0,2));
     return console.log('PASS actual ordinary prep does not write or submit the funded relief again');
   }
   const manual=mode==='grant-day-arrival-manual',retry=mode==='grant-day-arrival-retry';
   const reached=G=>tracker(G)._nativeDayGrantArrival;
   for(let d=2;d<=(retry?29:30);d++){
     assert((await K.stepDay(c.GM,{silent:true,skipMonthly:manual&&d===30})).ok,'actual native daily tick '+d);
     if(d<30){assert.equal(order(c.GM).deliveredAmount,0);assert(!reached(c.GM));}
   }
   if(retry){
     const update=c._endTurn_updateSystems;let sawCredit=0;
     c._endTurn_updateSystems=async function(...a){
       const result=await update.apply(this,a);
       if(++sawCredit===1){
         assert(order(c.GM).deliveredAmount>0&&!reached(c.GM),'first real credit is not final before month-end');
         throw Error('fixed error after the native credit');
       }
       return result;
     };
     await assert.rejects(K.stepDay(c.GM,{silent:true}),/fixed error after the native credit/);
     assert.equal(c.TM.SimTime.now(c.GM),30);assert.equal(c.GM.turn,1);
     assert.equal(order(c.GM).deliveredAmount,0);assert(!reached(c.GM));
     assert.deepEqual((await read()).slice(0,2),pair.slice(0,2));
     const resumed=await K.stepDay(c.GM,{silent:true});
     assert(resumed.ok&&resumed.monthlyRetried);assert.equal(resumed.toDay,30);assert.equal(sawCredit,2);
   }
   if(manual)assert((await K.runMonthlySettlement(c.GM,{silent:true})).ok);
   const live=c.GM,arrival=order(live);
   assert(arrival.deliveredAmount>0&&arrival.deliveredAmount<60);
   assert.equal(live.clock.monthlySeq,1);
   assert.equal(arrival.id,originalOrder.id);assert.equal(arrival.status,'transit');
   assert.equal(live.activeDisasters.find(d=>d.regionId==='grant-a')._relieved,true);
   assert(!live.activeDisasters.find(d=>d.regionId==='grant-b')._relieved);
   assert.equal(live.transferOrders.filter(o=>o.edictId===id).length,1);
   if(arrivalTest){
     if(manual){
       assert(!reached(live),'manual settlement can credit the ordinary order, not produce native clock authority');
       assert.deepEqual((await read()).slice(0,2),pair.slice(0,2));
       return console.log('PASS manual settlement cannot issue native clock relief provenance');
     }
     const month=K.configuredMonthlyReceipt(live),credit=reached(live);
     assert(credit,'genuine first installment must record the typed actual ledger credit when day 30 settles');
     assert.equal(credit.order,arrival.id);assert.equal(credit.day,30);assert.equal(credit.turn,2);assert.equal(credit.month,month);
     assert.equal(credit.gross,arrival.processedAmount);assert.equal(credit.net,arrival.deliveredAmount);
     assert.equal(credit.loss,arrival.lostAmount);assert(!credit.annal);
     assert(Math.abs(credit.gross-credit.net-credit.loss)<1e-9);
     assert(credit.gross<60&&credit.net<credit.gross);
     const catalog=vm.runInContext('(function(turnTag,distinctVol){'+src('ui/adapter/archive.js')+';return catalog;})',c)(String,x=>x);
     const archive=()=>catalog().filter(x=>x.type==='赈银原据入史');
     c.__newui={game:{perspective:desk.perspective}};
     assert.equal(archive().length,0,'actual ledger credit alone does not impersonate the separate historian');
     const ink=()=>c.GM.qijuHistory.find(e=>e._edictRef===id),
       omit=mode.endsWith('private'),late=mode.endsWith('late'),badCanonical=mode.endsWith('canonical');
     if(omit)ink().accessPolicy='ruler';
     if(mode.endsWith('unwitnessed'))delete tracker(live)._nativeDayGrantArrival;
     const noHistory=omit||mode.endsWith('unwitnessed');
     const beforeFlow=JSON.stringify([live.guoku,live.transferOrders,live.adminHierarchy,live.activeDisasters,live.neitang]);
     const note=()=>c.GM._aiMemory.find(x=>x._refereeDayCloseout?.sequence===2)?._refereeDayCloseout;
     const common=configuredDayJudge(c,1,30,'',2);
     let stories=0;
     judge=(packet,opts)=>{
       if(opts.id!=='referee-chronicle')return common(packet,opts);
       if(noHistory)return common(packet,opts);
       stories++;
       const body=JSON.parse(packet.messages[0].text);
       assert.equal(body.turn,2);assert.equal(body.rows.length,1);assert.equal(packet.tools.length,0);
       const story=body.rows[0];assert.match(story.fact,/甲州.*首期.*净入/);assert.match(story.fact,/仍在途/);
       for(const item of [credit.net,credit.gross,credit.loss])assert(story.fact.includes(String(Number(item.toFixed(8)))));
       assert(!story.fact.includes(grant.original),'independent historian gets no raw original paper');
       if(late)ink().accessPolicy='ruler';
       return verdict(JSON.stringify({order:[story.id],style:'annal'}));
     };
     if(badCanonical){
       const write=db.saveManyAtomic;
       db.saveManyAtomic=function(...a){
         for(const item of a[0]){
           if(mode.endsWith('order-canonical'))order(item.gameState.GM).deliveredAmount+=1;
           else reached(item.gameState.GM).net+=1;
         }
         return write.apply(this,a);
       };
     }
     if(mode.endsWith('mirror')){
       const different=structuredClone(pair[0].gameState);
       order(different.GM).amount++;
       assert(await disk.api.save('autosave',different,{turn:1,type:'auto',campaignId:live._campaignId,timelineId:pair[0].timelineId}));
       const competing=await read(),oldw=wires;
       page=open();
       if(desk.select(page,label))await desk.click(page,label);
       assert.equal(wires,oldw);assert.deepEqual((await read()).slice(0,2),competing.slice(0,2));
       assert.equal(archive().length,0);assert.equal(live.clock.inferenceSeq,1);
       return console.log('PASS diverged prior physical mirror cannot authorize sharing or sealing an actual local credit');
     }
     page=open();assert(desk.select(page,label),text(page.opts.content));
     assert.equal(text(page.opts.content).includes('首期实际净入'),!noHistory);
     await desk.click(page,label);assert.ifError(fixtureError);
     const result=await read();
     assert.equal(unexpected,0);assert.equal(stories,noHistory?0:1);
     assert.equal(JSON.stringify([c.GM.guoku,c.GM.transferOrders,c.GM.adminHierarchy,c.GM.activeDisasters,c.GM.neitang]),beforeFlow,
       'recording or refusing the first credit cannot debit or credit anything');
     if(badCanonical){
       assert.deepEqual(result.slice(0,2),pair.slice(0,2));assert.equal(archive().length,0);
       assert.equal(c.GM.clock.inferenceSeq,1);
       return console.log('PASS invalidated original arrival prevents only the attempted sealing, not the actual native credit',mode);
     }
     assert.deepEqual(result[0].gameState,result[1].gameState);assert.deepEqual(clocks(result[0]),[2,30,30,2]);
     assert.equal(note().kind,noHistory||late?'facets':'relief-arrival');assert.equal(archive().length,noHistory||late?0:1);
     const physical=result[0].gameState.GM;
     assert.equal(order(physical).deliveredAmount,credit.net);assert.equal(order(physical).status,'transit');
     c.renderGameState=no;c.enterGame=no;
     assert(await c.SaveManager.loadFromSlot(0));assert.equal(archive().length,noHistory||late?0:1);
     if(!noHistory&&!late){
       assert.equal(archive()[0].when,'第 30 日');
       const portable=c.TM.Referee.PublicHistory.portableWorld(physical);
       assert(!reached(portable)?.annal,'a portable copy cannot inherit a local historian seal');
       assert.equal(order(portable).deliveredAmount,credit.net,'the actual economic receipt remains in the ordinary order');
       if(mode.endsWith('positive')){
         let exported;
         c.TM.fileExport={saveJsonParts(parts){exported=parts.join('');return Promise.resolve({mode:'download'});}};
         await c.SaveManager.exportSave(0);assert(exported);
         c.FileReader=class{readAsText(){this.onload({target:{result:exported}});}};
         assert(await c.SaveManager.importSave({},2));
         assert(await c.SaveManager.loadFromSlot(2));assert.equal(archive().length,0);
         assert.equal(order(c.GM).deliveredAmount,credit.net);
         assert(await c.SaveManager.loadFromSlot(0));assert.equal(archive().length,1);
         const lateTarget=30*(order(c.GM).expectedEndTurn-1),originalCredit=JSON.stringify(reached(c.GM));
         assert(lateTarget>30&&lateTarget<=120);
         for(let d=31;d<=lateTarget;d++)assert((await K.stepDay(c.GM,{silent:true})).ok);
         const finished=order(c.GM);
         assert.equal(finished.status,'completed');
         assert.equal(finished.processedAmount,60);assert(finished.deliveredAmount<60&&finished.deliveredAmount>credit.net);
         assert.equal(JSON.stringify(reached(c.GM)),originalCredit,'later normal installments cannot supersede the first-credit record');
         assert.equal(archive()[0].when,'第 30 日');assert.equal(archive().length,1);
         assert.deepEqual((await read()).slice(0,2),result.slice(0,2));
       }
     }
     return console.log('PASS original first installment enters its own historian and physical reopen only when independently sourced',mode);
   }
   return console.log('PASS exact original public relief paid once, reopened without arrival, then legally began arriving at the true native month');
 }
 if(quota){
   const allowed=desk.select(page,label),initial=await read();
   if(['quota-day-private','quota-day-courier','quota-day-mixed'].includes(mode)){
     assert(!allowed,text(page.opts.content));assert.equal(wires,0);assert.equal(c.P.keju.quotaPerExam,350);
     assert.deepEqual(await read(),initial);
     return console.log('PASS native quota with an incompatible original is not offered',mode);
   }
   assert(allowed,'real formally promulgated local quota should be eligible for a day window: '+text(page.opts.content));
   assert.match(text(page.opts.content),/350 → 370/);
   const judgement=mode.startsWith('quota-day-judgement'),consent=judgement&&!mode.endsWith('-default'),
     approved=mode.endsWith('-accepted'),force=judgement&&!approved,ordinaryMemory=mode.includes('-ordinary-memory'),
     chosen=mode==='quota-day-judgement'||ordinaryMemory;
   if(judgement){
     const toggle=pick(page.opts.content,n=>n?.props?.id==='configured-referee-quota-judgement');
     assert(toggle,'the actual per-window NewUI quota decision option is present');
     assert.equal(toggle.props.checked,false);
     if(consent)toggle.props.onchange({target:{checked:true}});
     c.__newui={game:{perspective:desk.perspective}};
   }
   const id=quota.e.id,fact='每科取士名额 350 → 370，尚未开科。',matter='p/1/order/'+encodeURIComponent('edictTracker:'+id);
   const stock=()=>JSON.stringify([c.GM.guoku,c.GM.neitang,c.GM._kejuPendingAssignment,c.P.keju.currentExam,c.P.keju.currentEnke,c.GM.shijiHistory]);
   const financial=stock(),paper=()=>c.GM.edicts.find(e=>e.id===id),track=G=>G._edictTracker?.find(row=>row.id===id);
   const acts=[['inspectDayQuota',{matter}],['applyDayQuota',{matter}],...
     c.TM.Referee.Intake.dayFacets.map((_,i)=>['closeMatter',{matter:'p/1/facet/day-'+i,account:'本面只核日窗，不追加政务事实'}])];
   let receipt,step=0,audits=0,stories=0,lessonReviews=0,warnings=0,explicit=0;
   const study=mode.startsWith('quota-day-study-'),reviewDown=mode.endsWith('-unavailable'),
     learned=study&&!mode.endsWith('-denied')&&!mode.endsWith('-zero')&&!reviewDown,
     folio=mode.includes('-folio'),badFolio=mode.endsWith('-folio-unverified');
   if(folio)c.__newui={game:{perspective:desk.perspective}};
   const folioArchive=vm.runInContext('(function(turnTag,distinctVol){'+src('ui/adapter/archive.js')+';return {catalog,CATS,AUTH};})',c)(String,x=>x);
   const folios=()=>folioArchive.catalog().filter(r=>r.title==='取士实录');
   let refusedLessonWires=0;
   if(reviewDown)observeCivilWire=(body)=>{
     if(!body.tools?.length&&body.messages.some(r=>r.role==='user'&&r.content.includes('分开取士名额与开科'))){
       refusedLessonWires++;
       return new Response('optional lesson denied',{status:403});
     }
   };
   const verdict=text=>({ok:true,text,assistant:{role:'assistant',text,toolCalls:[]}});
   judge=(packet,opts)=>{
     if(opts.id==='referee-quota-audit'){
       const x=JSON.parse(packet.messages[0].text);receipt=x.receipt;audits++;
       assert.deepEqual(x,{receipt,claim:fact,ledger:{field:'本期每科取士定额',before:350,after:370}});
       assert.equal(c.P.keju.quotaPerExam,370);assert.equal(track(c.GM).status,'completed');
       if(mode==='quota-day-late-private')quota.ink.accessPolicy='ruler';
       if(judgement&&mode.endsWith('-ambiguous')){
         return verdict('{"accept":true,"accept":false,"receipt":'+JSON.stringify(receipt)+'}');
       }
       return verdict(JSON.stringify({accept:mode!=='quota-day-denied'&&!force,
         receipt:judgement&&mode.endsWith('-different-receipt')?'r999':receipt}));
     }
     if(opts.id==='referee-chronicle'){
       stories++;
       assert.deepEqual(JSON.parse(packet.messages[0].text),{turn:1,rows:[{id:receipt,fact}]});
       return verdict(JSON.stringify({order:[badFolio?'r999':receipt],style:'annal'}));
     }
     if(opts.id==='referee-lesson-check'){
       lessonReviews++;
       const submitted=JSON.parse(packet.messages[0].text);
       assert.equal(packet.tools.length,0);assert.match(submitted.method,/分开取士名额与开科/);
       assert.doesNotMatch(JSON.stringify(submitted),/350|370|诏准下科/);
       assert.deepEqual(submitted.source,{kind:'settleExamPlaces',receipt});
       return verdict(JSON.stringify({accept:true,receipt:mode.endsWith('-denied')?'r999':receipt}));
     }
     assert.deepEqual(packet.tools.map(t=>t.name),['closeMatter','readDayQuotaLesson','inspectDayQuota','applyDayQuota',
       ...(consent?['confirmDayQuotaJudgement']:[])]);
     if(judgement&&mode.endsWith('-direct')){
       if(step===0){step++;return {...verdict(''),assistant:{role:'assistant',toolCalls:[{id:'preemptive-quota-decision',
         name:'confirmDayQuotaJudgement',input:{matter,receipt:'r2',judgement:'force'}}]}};}
       assert(!packet.messages.at(-1)?.results?.[0]?.content.includes('裁判明断，未获独核同意'));
       return verdict('无独核原据，不签。');
     }
     if(force&&consent&&step===2&&!explicit){
       const warning=packet.messages.filter(m=>m.role==='tool'&&m.results?.[0]?.content.includes('独立核账明确未同意'));
       warnings=warning.length;
       assert.equal(warnings,1,'genuine explicit independent refusal brings exactly one same-case reminder');
       assert(warning[0].results[0].content.includes(receipt));
       if(mode.endsWith('-skip'))return verdict('不明断封存。');
       if(mode.endsWith('-late-private'))quota.ink.accessPolicy='ruler';
       explicit++;
       return {...verdict(''),assistant:{role:'assistant',toolCalls:[{id:'judge-quota-confirm',name:'confirmDayQuotaJudgement',
         input:{matter,receipt:mode.endsWith('-wrong')?'r999':receipt,judgement:'force'}}]}};
     }
     if(force&&explicit===1){
       const ruling=packet.messages.filter(m=>m.role==='tool').at(-1);
       if(!ruling?.results?.[0]?.content.includes('裁判明断，未获独核同意')){
         assert(mode.endsWith('-wrong'),'only the wrong original should be refused here');
         return verdict('不改原案。');
       }
       explicit++;
     }
     const next=acts.shift();
     return next?{...verdict(''),assistant:{role:'assistant',toolCalls:[{id:'day-quota-'+(++step),name:next[0],input:next[1]}]}}:verdict('本日窗只核原案。');
   };
   if(judgement&&mode.endsWith('-canonical')){
     const store=db.saveManyAtomic;
     db.saveManyAtomic=function(...args){
       const saved=args[0][0].gameState.GM,r=track(saved).outcomes[0]._refereeReceipt;
       assert(r.judgeOverride&&!r.independent);
       r.judgeOverride={...r.judgeOverride,decision:'r999'};
       return store.apply(this,args);
     };
   }
   if(mode==='quota-day-canonical'){
     const store=db.saveManyAtomic;
     db.saveManyAtomic=function(...args){
       args[0][0].gameState.GM._savedKeju.quotaPerExam=371;
       return store.apply(this,args);
     };
   }
   await desk.click(page,label);
   assert.equal(unexpected,0);assert.equal(audits,judgement&&mode.endsWith('-direct')?0:1);
   const slots=await read(),ok=study||folio||mode==='quota-day-positive'||mode==='quota-day-legacy'||judgement&&approved;
   assert.equal(stock(),financial);
   if(chosen){
     assert.equal(warnings,1);assert.equal(explicit,2);assert.equal(stories,0);assert.equal(lessonReviews,0);
     assert.deepEqual(slots[0].gameState,slots[1].gameState);assert.deepEqual(clocks(slots[0]),[1,1,1,1]);
     const g=slots[0].gameState.GM,r=track(g).outcomes[0]._refereeReceipt;
     assert.equal(g._savedKeju.quotaPerExam,370);assert.equal(g._savedKeju._lastQuotaRuling,1);
     assert.equal(track(g).outcomes.length,1);
     assert.equal(r.judgeOverride.mode,'judge-override');assert.equal(r.judgeOverride.receipt,receipt);
     assert.equal(r.judgeOverride.independentVerdict,'rejected');assert.notEqual(r.judgeOverride.decision,receipt);
     assert(!r.independent&&!r.nativeLesson);assert.equal(g._aiMemory.at(-1)._refereeDayCloseout.kind,'exam-quota-judged');
     assert(desk.notices.some(([name,row])=>name==='kernel:toast'&&row.text.includes('未获独核同意')));
     const portable=c.TM.Referee.PublicHistory.portableWorld(g);
     assert.equal(portable._savedKeju.quotaPerExam,370);assert(!track(portable).outcomes[0]._refereeReceipt.judgeOverride);
     assert(await c.SaveManager.loadFromSlot(0));assert.equal(c.P.keju.quotaPerExam,370);assert.equal(folios().length,0);
     assert.equal(track(c.GM).outcomes[0]._refereeReceipt.judgeOverride.decision,r.judgeOverride.decision);
     assert.equal(c.TM.EdictOutcomes.collect(c.GM,{decree:paper().text},1).length,0);
     if(ordinaryMemory){
       await ordinaryScopedMemo(c,read,paper,track,mode.endsWith('-private'),offlineAsset,url=>{
         unexpected++;outOfScope.push({resource:String(url)});
       },mode.includes('-rollup'));
       assert.equal(unexpected,0,JSON.stringify(outOfScope));
       return;
     }
     const disputed=structuredClone(slots[0].gameState);
     track(disputed.GM).outcomes[0]._refereeReceipt.judgeOverride.decision='r999';
     assert(await disk.api.save('autosave',disputed,{type:'auto',turn:slots[0].turn,
       campaignId:slots[0].campaignId,timelineId:slots[0].timelineId}));
     assert(await c.SaveManager.loadFromSlot(0),'ordinary real primary remains usable if only the judge provenance cannot be corroborated');
     assert.equal(c.P.keju.quotaPerExam,370);
     assert(!track(c.GM).outcomes[0]._refereeReceipt.judgeOverride&&!track(c.GM).outcomes[0]._refereeReceipt.independent);
     return console.log('PASS opted-in actual NewUI seals exactly one authoritative quota by explicit referee judgment, without independent claims');
   }
   if(judgement&&!ok){
     assert.equal(warnings,consent&&!/-(ambiguous|direct|different-receipt)$/.test(mode)?1:0);
     assert.equal(stories,0);assert.equal(lessonReviews,0);
     assert(!desk.notices.some(([name,row])=>name==='kernel:toast'&&row.text.includes('明断封存原取士名额')));
   }
   if(!ok){
     assert.equal(c.P.keju.quotaPerExam,350);assert(!track(c.GM));
     assert.deepEqual(slots.slice(0,2),initial.slice(0,2));assert.equal(c.GM.clock.inferenceSeq,0);
     return console.log('PASS native quota is restored with original paired slots after invalid final evidence',mode);
   }
   assert.equal(stories,badFolio?2:1);
   assert.deepEqual(slots[0].gameState,slots[1].gameState);
   assert.deepEqual(clocks(slots[0]),[1,1,1,1]);
   const saved=slots[0].gameState.GM;
   assert.equal(saved._savedKeju.quotaPerExam,370);assert.equal(saved._savedKeju._lastQuotaRuling,1);
   const {independent,nativeLesson,...originalReceipt}=track(saved).outcomes[0]._refereeReceipt;
   assert.deepEqual(Object.assign({},originalReceipt),{matter,number:receipt,nativeDay:1});
   assert.equal(!!nativeLesson,learned);if(learned)assert.equal(nativeLesson.receipt,receipt);
   assert.equal(track(saved).outcomes[0]._refereeReceipt.independent.receipt,receipt);
   assert.equal(saved._aiMemory.at(-1)._refereeDayCloseout.kind,'exam-quota');
   const portable=c.TM.Referee.PublicHistory.portableWorld(saved);
   if(folio){
     assert.equal((saved._refereeDayBodies||[]).length,badFolio?0:1);
     assert(!portable._refereeDayBodies);
     if(!badFolio){
       const original=saved._refereeDayBodies[0];
       assert.equal(original._refereeDayCloseout.matter,matter);
       assert.equal(original._refereeDayCloseout.compilation.order[0],receipt);
       assert(!Object.hasOwn(original,'body'),'the formal book stores references, not stale text');
     }
   }
   assert.equal(portable._savedKeju.quotaPerExam,370);
   const exported=track(portable).outcomes[0]._refereeReceipt;
   assert.equal(exported.nativeDay,1);assert(!Object.hasOwn(exported,'independent'));assert(!Object.hasOwn(exported,'nativeLesson'));
   assert(await c.SaveManager.loadFromSlot(0));assert.equal(c.P.keju.quotaPerExam,370);
   assert.equal(track(c.GM).outcomes[0]._refereeReceipt.independent.receipt,receipt);
   if(folio){
     assert.equal(folios().length,badFolio?0:1);
     if(!badFolio){
       assert.match(folios()[0].body,/取士原据.*350 → 370.*尚未开科/);
       assert.equal(folios()[0].when,'第 1 日');
       const screenRoot=h('main'),noop=()=>{},shell=(...args)=>Object.assign(h(...args),{addEventListener:noop,setAttribute:noop,querySelector:()=>null});
       const make=vm.runInContext('(function(h,replaceChildren,num){'+src('ui/screens/archive.js')+';return createArchive;})',c)(
         shell,(el,...children)=>el.replaceChildren(...children),String);
       const pane=make({root:screenRoot,game:{archive:folioArchive,on:noop},profile:()=>({annals:{archive:'史馆'}})});
       pane.show(folios()[0].id);
       assert.equal(text(pick(screenRoot,n=>n?.tag==='div.sg-text')),folios()[0].body);
       pane.hide();
       const entry=c.GM._refereeDayBodies.pop();
       assert.equal(folios().length,0,'a short note is not proof of a filed quota folio');
       c.GM._refereeDayBodies.push(entry);assert.equal(folios().length,1);
       desk.borrow(true);assert.equal(folios().length,0);desk.borrow(false);assert.equal(folios().length,1);
       const e=paper(),q=c.GM.qijuHistory.find(x=>x._edictRef===id),t=track(c.GM);
       for(const source of [e,q,t,t.outcomes[0]]){
         source.accessPolicy='ruler';assert.equal(folios().length,0);
         delete source.accessPolicy;assert.equal(folios().length,1);
       }
       const audit=t.outcomes[0]._refereeReceipt.independent;
       audit.receipt='r999';assert.equal(folios().length,0);
       audit.receipt=receipt;assert.equal(folios().length,1);
       c.GM.letters.push({id:'other-original-use',_edictId:id});assert.equal(folios().length,0);c.GM.letters.pop();
       assert.equal(folios().length,1);
     }
   }
   assert(c.TM.Referee.Civic.examPlaces.retiredDayPaper(c.GM,paper()));
   assert.equal(c.TM.EdictOutcomes.collect(c.GM,{decree:quota.paper},1).length,0);
   assert((await K.stepDay(c.GM,{silent:true})).ok);
   if(mode==='quota-day-folio-aged'){
     for(let day=2;day<=21;day++){
       if(day>2)assert((await K.stepDay(c.GM,{silent:true,hasKey:false})).ok);
       judge=configuredDayJudge(c,day-1,day,'',1);
       page=open();assert(desk.select(page,label),text(page.opts.content));
       await desk.click(page,label);
       assert.equal(c.GM.clock.inferenceSeq,day);
     }
     const again=await read();assert.deepEqual(again[0].gameState,again[1].gameState);
     assert(!again[0].gameState.GM._aiMemory.some(r=>r.id==='referee-day-closeout:1'));
     assert.equal(folios().length,1);assert(await c.SaveManager.loadFromSlot(0));assert.equal(folios()[0].when,'第 1 日');
     assert.equal(c.P.keju.quotaPerExam,370);assert.equal(track(c.GM).outcomes.length,1);assert.equal(unexpected,0);
     return console.log('PASS 20 real neutral closeouts age away the short quota note without removing the original verified folio');
   }
   if(study){
     assert.equal(lessonReviews,mode.endsWith('-zero')||reviewDown?0:1);
     assert.equal(refusedLessonWires,reviewDown?1:0);
     assert.equal(saved._refereeLessons?.length||0,learned?1:0);
     assert.equal(c.GM._refereeLessons?.length||0,learned?1:0);
     assert.equal(portable._refereeLessons?.length||0,0);
     if(learned){
       const method=saved._refereeLessons[0];
       assert.equal(method.source,id);assert.equal(method.receipt,receipt);
       assert.equal(method.day,1);assert.notEqual(method.recordedBy,receipt);
       assert(['text','tip','method','before','after'].every(key=>!Object.hasOwn(method,key)));
     }
     c.__newui={game:{perspective:desk.perspective}};
     for(let d=3;d<=30;d++)assert((await K.stepDay(c.GM,{silent:true,hasKey:false})).ok);
     assert.equal(c.GM.turn,2);assert.equal(c.P.keju.quotaPerExam,370);
     judge=configuredDayJudge(c,1,30,'',2);
     page=open();assert(desk.select(page,label));await desk.click(page,label);
     assert.deepEqual(clocks((await read())[0]),[2,30,30,2]);
     assert(await c.SaveManager.loadFromSlot(0));
     assert((await K.stepDay(c.GM,{silent:true})).ok);
     const second=publishDayQuota(c,'quota-day-study-second',370,390),id2=second.e.id,
       matter2='p/2/order/'+encodeURIComponent('edictTracker:'+id2);
     if(mode.endsWith('-private'))c.GM.qijuHistory.find(x=>x._edictRef===id).accessPolicy='ruler';
     if(mode.endsWith('-markless'))delete track(c.GM).outcomes[0]._refereeReceipt.nativeLesson;
     const use=learned&&!mode.endsWith('-private')&&!mode.endsWith('-markless'),startingFunds=stock(),newFacts='每科取士名额 370 → 390，尚未开科。',
       following=[['readDayQuotaLesson',{matter:matter2}],['inspectDayQuota',{matter:matter2}],['applyDayQuota',{matter:matter2}],
         ...c.TM.Referee.Intake.dayFacets.map((_,i)=>['closeMatter',{matter:'p/2/facet/day-'+i,account:'本面只核日窗，不追加政务事实'}])];
     let r2,rendered=false,reviewed=0,previousWasActuallyVerified=false;
     const replacedFolio=mode.endsWith('-folio-replaced'),lateFolio=replacedFolio||mode.endsWith('-folio-late');
     if(lateFolio){
       const storage=c.TM_SaveDB,verify=storage.verifyConfiguredPriorFolio;
       storage.verifyConfiguredPriorFolio=async function(...args){
         const actual=await verify.apply(this,args);
         assert(actual?.day===1&&actual.ending.includes('350 → 370'));
         previousWasActuallyVerified=true;
         if(replacedFolio){
           const old=track(c.GM).outcomes[0]._refereeReceipt;
           old.independent={...old.independent,receipt:'r999'}; // same text, not the original historian's proof
         }else c.GM.qijuHistory.find(x=>x._edictRef===id).accessPolicy='ruler';
         return actual;
       };
     }
     judge=(packet,opts)=>{
       if(opts.id==='referee-quota-audit'){
         const x=JSON.parse(packet.messages[0].text);r2=x.receipt;reviewed++;
         assert.deepEqual(x,{receipt:r2,claim:newFacts,ledger:{field:'本期每科取士定额',before:370,after:390}});
         return verdict(JSON.stringify({accept:true,receipt:r2}));
       }
       if(opts.id==='referee-chronicle'){
         assert.deepEqual(JSON.parse(packet.messages[0].text),{turn:2,rows:[{id:r2,fact:newFacts}],
           ...(folio&&!badFolio&&!lateFolio&&!mode.endsWith('-private')?{
             previousFiled:{day:1,ending:'每科取士名额 350 → 370，尚未开科。'}
           }:{})});
         assert(!packet.messages[0].text.includes(id),'the independent historian does not receive old internal source keys');
         return verdict(JSON.stringify({order:[r2],style:'annal'}));
       }
       assert.equal(opts.id,'referee-turn');
       assert(!JSON.stringify(packet).includes('350 → 370'),'prior ending never enters this independent judge context');
       const response=packet.messages.at(-1)?.results?.[0];
       if(response?.name==='readDayQuotaLesson'){
         rendered=true;assert.equal(response.content.includes('分开取士名额与开科'),use);
         assert(!response.content.includes(id)&&!response.content.includes(quota.paper)&&!response.content.includes('350'));
         assert.equal(c.P.keju.quotaPerExam,370,'procedural advice is not permission or a writer');
       }
       const next=following.shift();
       return next?{...verdict(''),assistant:{role:'assistant',toolCalls:[{id:'day-quota-later-'+following.length,name:next[0],input:next[1]}]}}:verdict('本日窗只核第二张原案。');
     };
     page=open();assert(desk.select(page,label),text(page.opts.content));await desk.click(page,label);
     assert.equal(unexpected,0);assert(rendered);assert.equal(reviewed,1);
     const later=await read();assert.deepEqual(clocks(later[0]),[2,31,31,3]);assert.deepEqual(later[0].gameState,later[1].gameState);
     assert.equal(stock(),startingFunds);assert.equal(c.P.keju.quotaPerExam,390);
     assert.equal(track(later[0].gameState.GM).outcomes.length,1);
     assert.equal(later[0].gameState.GM._refereeLessons?.length||0,learned?1:0);
     assert(await c.SaveManager.loadFromSlot(0));assert.equal(c.P.keju.quotaPerExam,390);
     if(folio){
       const prevVisible=!badFolio&&!lateFolio&&!mode.endsWith('-private');
       assert.equal(folios().length,prevVisible?2:1);
       assert(folios().some(r=>r.when==='第 31 日'&&r.body.includes('370 → 390')));
       assert.equal(folios().some(r=>r.when==='第 1 日'&&r.body.includes('350 → 370')),prevVisible);
       assert.equal(previousWasActuallyVerified,lateFolio);
     }
     return console.log('PASS actual separate historian uses only the authorized prior filed ending and the new original, without redoing the acts',mode);
   }
   if(mode==='quota-day-legacy'){
     let reached;
     const previousWires=wires;
     c._endTurn_aiInfer=async edicts=>{
       const t=track(c.GM);
       reached={edicts,count:t?.outcomes.length,quota:c.P.keju.quotaPerExam,delivery:t?._deliveryChecked};
       throw Object.assign(Error('stop after real ordinary prep, before sending'),{name:'AbortError',code:'AI_ABORTED'});
     };
     await openNormalDesk(c).normalAdvance({court:false});
     assert(reached);assert(!JSON.stringify(reached.edicts).includes(quota.paper));
     assert.deepEqual([reached.count,reached.quota,reached.delivery],[1,370,undefined]);
     assert.equal(wires,previousWires);assert.equal(c.P.keju.quotaPerExam,370);
     assert.deepEqual((await read()).slice(0,2),slots.slice(0,2));
     return console.log('PASS ordinary NewUI prep never resubmits the completed native day quota');
   }
   page=open();assert(desk.select(page,label),text(page.opts.content));assert.doesNotMatch(text(page.opts.content),/350 → 370/);
   judge=configuredDayJudge(c,1,2,'',1);await desk.click(page,label);
   const later=await read();
   assert.deepEqual(clocks(later[0]),[1,2,2,2]);assert.deepEqual(later[0].gameState,later[1].gameState);
   assert.equal(track(later[0].gameState.GM).outcomes.length,1);assert.equal(c.P.keju.quotaPerExam,370);
   return console.log('PASS actual NewUI original day quota applies once, reopens, then seals a neutral next day',mode);
 }
 if(market){
   const archives=civilArchive(c,desk);assert.equal(archives().length,0);
   const invalid=['market-private','market-foreign','market-same','market-mixed'].includes(mode);
   if(invalid){
     assert(!desk.select(page,label),text(page.opts.content));assert.equal(wires,0);
     assert(!g._nativeMarketReceipts?.length);assert.deepEqual((await read()).slice(0,2),[null,null]);
     return console.log('PASS invalid original market is not offered',mode);
   }
   assert(desk.select(page,label),text(page.opts.content));assert.match(text(page.opts.content),/甲州春市.*第 4 日止/);
   const before=JSON.stringify([g.guoku,g.neitang,g._publicTreasuryTransfers,g.activeProjects,g.fiscalConfig,market.leaves().map(x=>x.minxin)]);
   const economic=market.measure();assert(economic.every(n=>n>0),JSON.stringify(economic));
   const fact='甲州按原旨开春市：第 1 日起，至第 4 日止；岁入乘数加一成，未拨款。',matter='p/1/region/day-market';
   const acts=[['inspectDaySpringMarket',{matter}],['openDaySpringMarket',{matter}],...
     c.TM.Referee.Intake.dayFacets.map((_,i)=>['closeMatter',{matter:'p/1/facet/day-'+i,account:'本面只核日窗，不追加政务事实'}])];
   let receipt,step=0;
   const verdict=text=>({ok:true,text,assistant:{role:'assistant',text,toolCalls:[]}});
   judge=(packet,opts)=>{
     if(opts.id==='referee-clock-market-audit'){
       const sent=JSON.parse(packet.messages[0].text);receipt=sent.receipt;
       assert.equal(market.leaves()[0].statusEffects.at(-1).id,'native-market:'+market.e.id);
       if(mode==='market-late-private')market.ink.accessPolicy='ruler';
       assert.deepEqual(sent,{receipt,claim:fact,ledger:{field:'原旨春市',startDay:1,endDay:4,economyMultiplier:1.1,charged:false}});
       return verdict(JSON.stringify({accept:mode!=='market-denied',receipt}));
     }
     if(opts.id==='referee-chronicle'){
       assert.deepEqual(JSON.parse(packet.messages[0].text),{turn:1,rows:[{id:receipt,fact}]});
       return verdict(JSON.stringify({order:[mode==='market-annal-wrong'?'r999':receipt],style:'annal'}));
     }
     assert.deepEqual(packet.tools.map(t=>t.name),['closeMatter','inspectDaySpringMarket','openDaySpringMarket']);
     const next=acts[step++];
     return !next?verdict(''):({...verdict(''),assistant:{role:'assistant',text:'',toolCalls:[{id:'market-'+step,name:next[0],input:next[1]}]}});
   };
   if(mode==='market-canonical'||mode==='market-annal-missing'){
     const save=db.saveManyAtomic;
     db.saveManyAtomic=async function(...args){
       const canonical=args[0][0].gameState.GM;
       if(mode==='market-annal-missing')delete canonical._nativeMarketReceipts[0].annal;
       else canonical.adminHierarchy.fa.divisions[0].statusEffects.at(-1).expiresDay++;
       return save.apply(this,args);
     };
   }
   await desk.click(page,label);assert.equal(unexpected,0,JSON.stringify(outOfScope));
   const [mirror,primary]=await read();
   if(['market-denied','market-canonical','market-late-private','market-annal-missing'].includes(mode)){
     assert(wires>=3);assert.equal(mirror,null);assert.equal(primary,null);
     assert(!c.GM._nativeMarketReceipts?.length);assert.equal(archives().length,0);
     assert(!market.leaves()[0].statusEffects.some(x=>x.name==='春市'));
     return console.log('PASS failed market proof rolls back the original state and both slots',mode);
   }
   assert.equal(wires,mode==='market-annal-wrong'?11:10,JSON.stringify(desk.notices));assert.deepEqual(mirror.gameState,primary.gameState);
   assert.equal(archives().length,1);assert.equal(archives()[0].when,'第 1 日');
   assert.match(archives()[0].text,/第 1 日.*春市.*第 4 日止/);assert(archives()[0].privateLocal);
   const G=primary.gameState.GM,r=G._nativeMarketReceipts[0];
   assert.equal(G._nativeMarketReceipts.length,1);assert.equal(r.receipt,receipt);
   assert.deepEqual([r.origin.edict,r.effect.startDay,r.effect.expiresDay,r.effect.econPct,r.effect.minxinPerTurn],[market.e.id,1,4,.1,0]);
   assert.equal(G._aiMemory.find(n=>n._refereeDayCloseout)?._refereeDayCloseout.kind,'spring-market');
   assert.equal(JSON.stringify([G.guoku,G.neitang,G._publicTreasuryTransfers,G.activeProjects,G.fiscalConfig,G.adminHierarchy.fa.divisions.map(x=>x.minxin)]),before);
   assert.deepEqual(market.measure(),[Math.round(economic[0]*1.1),economic[1]]);
   const marketCompiled=mode!=='market-annal-wrong';
   assert.equal(archives.folios().length,marketCompiled?1:0,'a separate accepted historian creates an actual formal body');
   if(marketCompiled){
     assert.equal(archives.folios()[0].title,'春市实录');assert.match(archives.folios()[0].body,/春市原据.*第 4 日止/);
     assert.equal(G._refereeDayBodies.length,1);assert(!Object.hasOwn(G._refereeDayBodies[0],'body'));
   }
   if(mode==='market-annal-copy')await civilPortable(c,db,read,[mirror,primary],archives,'spring-market',r.annal);
   else assert(await c.SaveManager.loadFromSlot(0));
   assert.equal(archives().length,1);
   if(stateBoardMode)return require('./lib-referee-state-board').verify({c,mode,edict:market.e.id,original:G,
     open,desk,label,read,setJudge:f=>judge=f,observe:f=>observeCivilWire=f,unexpected:()=>unexpected});
   if(mode.startsWith('market-recall-configured-')){
     await configuredCivilRecall(c,mode,market,{read,desk,open,label,setJudge:f=>judge=f,setWireObserver:f=>observeCivilWire=f});
     assert.equal(unexpected,0);return;
   }
   if(mode.startsWith('market-recall-legacy-')){
     await ordinaryCivilRecall(c,mode,market,{read,disk,offlineAsset,checkOutward:()=>unexpected++});assert.equal(unexpected,0);return;
   }
   if(mode==='market-annal-privacy'){
     const effect=market.leaves()[0].statusEffects.find(n=>n.id===r.effect.id);
     effect._confidential=true;assert.equal(archives().length,0);assert.equal(archives.folios().length,0);
     delete effect._confidential;
     assert.equal(archives().length,1);assert.equal(archives.folios().length,1);
   }
   for(let day=1;day<=4;day++){
     if(day>1)assert((await K.stepDay(c.GM,{silent:true})).ok);
     const baseline=market.measure(true),result=market.measure();
     assert.equal(result[1],baseline[1]);assert(Math.abs(result[0]-baseline[0]*(day<4?1.1:1))<.01);
     assert.equal(market.leaves()[0].statusEffects.some(x=>x.name==='春市'),day<4);
     assert(market.leaves()[0].statusEffects.some(x=>x.name==='田间小会'));
   }
   const e=c.GM.edicts.find(x=>x.id===market.e.id);
   assert(c.TM.Referee.SpringMarket.retiredMarketPaper(c.GM,e));
   assert.equal(c.TM.EdictOutcomes.collect(c.GM,{decree:e.text},c.GM.turn).length,0);
   assert.equal(c.GM._nativeMarketReceipts.length,1);assert.equal(archives().length,1);
   assert.equal(archives()[0].when,'第 1 日');
   assert.equal(archives.folios().length,marketCompiled?1:0,'expiration ends benefits, not the historical fact');
   if(mode==='market-annal-superseded')await continueAfterCivilOrder(c,market,archives,db);
   if(mode==='market-annal-next'){
     const held=structuredClone(c.GM._nativeMarketReceipts),neutral=configuredDayJudge(c,1,4,'',1);
     judge=(packet,opts)=>{
       assert(!JSON.stringify(packet).includes('登记三日春市'),'a past archive entry is not new historian or model input');
       return neutral(packet,opts);
     };
     const next=open();assert(desk.select(next,label),text(next.opts.content));await desk.click(next,label);
     assert.equal(wires,16);assert.equal(archives().length,1);
     assert.deepEqual(structuredClone(c.GM._nativeMarketReceipts),held);
     const latest=await read();assert.deepEqual(latest[0].gameState,latest[1].gameState);
     assert.equal(latest[0].gameState.GM.clock.inferenceSeq,2);
   }
   return console.log('PASS original spring market adjusts only the local assessment, seals paired saves, then expires naturally day4');
 }
 if(tax){
   const archives=civilArchive(c,desk);assert.equal(archives().length,0);
   const blockedMix=mixedTax&&/-(private|extra|two)$/.test(mode);
   const invalid=['tax-private','tax-foreign','tax-ambiguous','tax-extra'].includes(mode)||blockedMix;
   const originalActor=G=>G.chars.find(a=>a.id===rejection?.actor.id);
   const localApplied=G=>rejection?.get(G)?._commitApplied===true;
   if(invalid){
     assert(!desk.select(page,label),text(page.opts.content));assert.equal(wires,0);
     assert.equal(g.fiscalConfig.taxPolicies?.length||0,0);
     if(blockedMix){
       assert(!localApplied(g));assert.equal(rejection.get(g).reply,rejection.reply);
       assert.equal(originalActor(g).loyalty,rejection.loyalty);
     }
     assert.deepEqual((await read()).slice(0,2),[null,null]);return console.log('PASS unmatched private or ambiguous original tax paper is not offered',mode);
   }
   assert(desk.select(page,label),text(page.opts.content));
   if(mixedTax){
     assert.match(text(page.opts.content),/田赋.*已驳回的本地原奏/);
     assert(!text(page.opts.content).includes(rejection.reply));
   }
   const base=tax.assess();
   assert(base.every(x=>typeof x==='number'&&x>0),JSON.stringify(tax.assess()));
   const amounts=G=>JSON.stringify([G.guoku,G.neitang,G._publicTreasuryTransfers,G.activeProjects]);
   const before=amounts(g),matter='p/1/fiscal/day-land-tax',fact='甲州田赋按原旨全免：第 1 日起，至第 31 日恢复原规；未拨款。';
   const acts=[['inspectDayLandTax',{matter}],['applyDayLandTax',{matter}],...
     c.TM.Referee.Intake.dayFacets.map((_,i)=>['closeMatter',{matter:'p/1/facet/day-'+i,account:'本面只核日窗，不追加政务事实'}])];
   let receipt,step=0,audits=0,stories=0;
   const blockedHistorian=mode==='tax-annal-wire-auth',badHistorian=mode.startsWith('tax-annal-wire-')&&!blockedHistorian;
   const repairedHistorian=mode==='tax-annal-wire-bad-recovered';
   const rawStory=content=>new Response(content,{status:200,headers:{'content-type':'application/json'}});
   const verdict=text=>({ok:true,text,assistant:{role:'assistant',text,toolCalls:[]}});
   judge=(packet,opts)=>{
     if(mixedTax)assert(!localApplied(c.GM),'provider never sees a subsequent local signature/commit');
     if(opts.id==='referee-clock-tax-audit'){
       const sent=JSON.parse(packet.messages[0].text);receipt=sent.receipt;audits++;
       assert.equal(c.GM.fiscalConfig.taxPolicies[0].sourceId,'edict:'+tax.e.id);
       if(mode==='tax-late-private'||mode==='tax-with-local-verdict-tax-late')c.GM.qijuHistory.find(q=>q._edictRef===tax.e.id).accessPolicy='ruler';
       if(mode==='tax-with-local-verdict-late')rejection.get(c.GM)._secret=true;
       assert.deepEqual(sent.ledger,{field:'原旨田赋免征',startDay:1,endDay:31,assessmentRate:'全免',charged:false});
       return verdict(JSON.stringify({accept:mode!=='tax-denied',receipt}));
     }
     if(opts.id==='referee-chronicle'){
       assert.deepEqual(JSON.parse(packet.messages[0].text),{turn:1,rows:[{id:receipt,fact}]});
       if(blockedHistorian)return new Response('fixed provider denied', {status:401});
       if(badHistorian){
         assert.equal(opts.correction,++stories===2);
         if(!repairedHistorian||stories===1){
           const thinking=mode==='tax-annal-wire-reasoning-persist'?'固定只思考，没有史官编次。':'';
           return rawStory(thinking||mode==='tax-annal-wire-empty-persist'
             ?JSON.stringify({choices:[{message:{content:'',reasoning_content:thinking},finish_reason:'stop'}]})
             :'fixed invalid JSON');
         }
       }
       return verdict(JSON.stringify({order:[mode==='tax-annal-wrong'?'r999':receipt],style:'annal'}));
     }
     assert.deepEqual(packet.tools.map(t=>t.name),['closeMatter','inspectDayLandTax','applyDayLandTax']);
     const next=acts[step++];
     return !next?verdict(''):({...verdict(''),assistant:{role:'assistant',text:'',toolCalls:[{id:'land-tax-'+step,name:next[0],input:next[1]}]}});
   };
   if(mode==='tax-canonical'||mode==='tax-annal-missing'){
     const save=db.saveManyAtomic;
     db.saveManyAtomic=async function(...args){
       const p=args[0][0].gameState.GM.fiscalConfig.taxPolicies[0];
       if(mode==='tax-annal-missing')delete p._nativeLandRelief.annal;
       else p.endDay=32;
       return save.apply(this,args);
     };
   }
   let observedMixedCanonical=false;
   if(mode==='tax-with-local-verdict-canonical'){
     const write=db.saveManyAtomic;
     db.saveManyAtomic=function(entries,opts){
       if(opts?.configuredFence)for(const slot of entries){
         const saved=slot.gameState.GM;
         assert(localApplied(saved));originalActor(saved).loyalty++;observedMixedCanonical=true;
       }
       return write.call(this,entries,opts);
     };
   }
   await desk.click(page,label);assert.equal(unexpected,0,JSON.stringify(outOfScope));
   const [mirror,primary]=await read();
   if(['tax-with-local-verdict-late','tax-with-local-verdict-tax-late','tax-with-local-verdict-canonical'].includes(mode)){
     assert(wires>=3,'this test must reach actual tentative public tax booking');
     assert.equal(observedMixedCanonical,mode.endsWith('canonical'));
     assert.equal(mirror,null);assert.equal(primary,null);assert.equal(c.GM.fiscalConfig.taxPolicies?.length||0,0);
     assert.equal(archives().length,0);assert(!localApplied(c.GM));
     assert.equal(originalActor(c.GM).loyalty,rejection.loyalty);assert.equal(rejection.get(c.GM).reply,rejection.reply);
     if(mode.endsWith('late')){
       c._commitMemorialDecisions();
       assert(localApplied(c.GM));assert.equal(originalActor(c.GM).loyalty,rejection.loyalty-3);
     }
     return console.log('PASS mixed day did not lose the actual original local verdict or keep a tentative tax',mode);
   }
   if(mode==='tax-closeout-missing'){
     assert(receipt);
     assert.equal(Number(!!mirror)+Number(!!primary),0,'known audited tax may not seal without an explicit case closeout');
     assert.equal(c.GM.fiscalConfig.taxPolicies?.length||0,0);
     return console.log('PASS compact ordinary opening refuses a missing actual closeout');
   }
   if(blockedHistorian||['tax-denied','tax-canonical','tax-late-private','tax-annal-missing'].includes(mode)){
     assert(wires>=3);assert.equal(mirror,null);assert.equal(primary,null);
     assert.equal(c.GM.fiscalConfig.taxPolicies?.length||0,0);assert.equal(amounts(c.GM),before);assert.equal(archives().length,0);
     return console.log('PASS second check or canonical tax mismatch rolls back both save slots and policy',mode);
   }
   assert.equal(wires,(mode==='tax-annal-wrong'||badHistorian)?11:10,JSON.stringify(desk.notices));
   if(badHistorian)assert.deepEqual([audits,stories],[1,2],'invalid historian bodies get one correction, never another tax or audit');
   assert.deepEqual(mirror.gameState,primary.gameState);
   assert.equal(archives().length,1);assert.equal(archives()[0].when,'第 1 日');assert(archives()[0].privateLocal);
   assert.match(archives()[0].text,/第 1 日.*田赋全免.*第 31 日恢复原规/);
   const G=primary.gameState.GM,[policy]=G.fiscalConfig.taxPolicies;
   assert.equal(G.fiscalConfig.taxPolicies.length,1);assert.equal(amounts(G),before);
   assert.deepEqual([policy.sourceId,policy.taxKind,policy.operation,policy.value,policy.startDay,policy.endDay],
      ['edict:'+tax.e.id,'land','scale',0,1,31]);
   assert.deepEqual(Array.from(policy.regionKeys),['tax-a']);assert.deepEqual(Array.from(policy.taxIds),['land']);
   assert.deepEqual(tax.assess(),[0,base[1],base[2]]);
   assert.equal(G._aiMemory.find(n=>n._refereeDayCloseout)?._refereeDayCloseout.kind,'land-tax');
   assert(!G.shijiHistory?.some(x=>JSON.stringify(x).includes(archives()[0].text)));
   const taxCompiled=mode!=='tax-annal-wrong'&&(!badHistorian||repairedHistorian);
   assert.equal(archives.folios().length,taxCompiled?1:0,'a separate accepted historian creates an actual formal body');
   if(taxCompiled){
     assert.equal(archives.folios()[0].title,'田赋实录');assert.match(archives.folios()[0].body,/田赋原据.*第 31 日恢复原规/);
     assert.equal(G._refereeDayBodies.length,1);assert(!Object.hasOwn(G._refereeDayBodies[0],'body'));
   }
   if(mode==='tax-annal-copy')await civilPortable(c,db,read,[mirror,primary],archives,'land-tax',policy._nativeLandRelief.annal);
   else assert(await c.SaveManager.loadFromSlot(0));
   assert.equal(archives().length,1);
   if(mixedTax){
     for(const world of [G,c.GM]){
       assert(localApplied(world));assert.equal(rejection.get(world).reply,rejection.reply);
       assert.equal(originalActor(world).loyalty,rejection.loyalty-3);
       assert.equal(originalActor(world).stress,Math.min(100,rejection.stress+5));
       assert.equal(world.fiscalConfig.taxPolicies.length,1);
       assert(!JSON.stringify(world._aiMemory).includes(rejection.reply));
       assert(!(world.letters||[]).some(r=>r._memorialId===rejection.first));
     }
     c._commitMemorialDecisions();assert.equal(originalActor(c.GM).loyalty,rejection.loyalty-3);
     assert(c.TM.TaxPolicy.retiredOriginalPaper(c.GM,c.GM.edicts.find(e=>e.id===tax.e.id)));
     assert((await K.stepDay(c.GM,{silent:true,hasKey:false})).ok);
     page=open();const summary=text(page.opts.content);assert(desk.select(page,label));
     assert(!summary.includes('已驳回的本地原奏')&&!summary.includes('田赋：只核已颁原旨'));
     judge=configuredDayJudge(c,1,2,'',1);await desk.click(page,label);
     const pair=await read();assert.deepEqual(pair[0].gameState,pair[1].gameState);assert.deepEqual(clocks(pair[0]),[1,2,2,2]);
     assert.equal(originalActor(c.GM).loyalty,rejection.loyalty-3);
     assert.equal(c.GM.fiscalConfig.taxPolicies.length,1);assert.equal(archives().length,1);
     return console.log('PASS actual independent local signature and public tax are each applied once in successful same native day');
   }
   if(mode.startsWith('tax-state-board-legacy-')){
     assert.equal(G._stateBoard._refereeNative[0].edict,tax.e.id);
     if(mode.startsWith('tax-state-board-legacy-agent-')){
       await require('./lib-referee-ordinary-agent-recall').verify(c,mode,tax,{read,offlineAsset,checkOutward:()=>unexpected++});
       assert.equal(unexpected,0);return;
     }
     if(mode.includes('-legacy-two-')){
       await ordinaryDualCivilRecall(c,mode,tax,{read,disk,offlineAsset,checkOutward:()=>unexpected++,desk,open,label,
         setJudge:f=>judge=f,setWireObserver:f=>observeCivilWire=f});
       assert.equal(unexpected,0);return;
     }
     if(mode.includes('-closeout-'))return ordinaryBoardCleanup(c,mode,tax,{read,unexpected:()=>unexpected,open,label,setJudge:f=>judge=f});
     await ordinaryCivilRecall(c,mode,tax,{read,disk,offlineAsset,checkOutward:()=>unexpected++,stateBoard:true});
     assert.equal(unexpected,0);return;
   }
   if(stateBoardMode)return require('./lib-referee-state-board').verify({c,mode,edict:tax.e.id,original:G,
     open,desk,label,read,setJudge:f=>judge=f,observe:f=>observeCivilWire=f,unexpected:()=>unexpected});
   if(mode.startsWith('tax-recall-configured-')){
     await configuredCivilRecall(c,mode,tax,{read,desk,open,label,setJudge:f=>judge=f,setWireObserver:f=>observeCivilWire=f});
     assert.equal(unexpected,0);return;
   }
   if(mode.startsWith('tax-recall-legacy-')){
     await ordinaryCivilRecall(c,mode,tax,{read,disk,offlineAsset,checkOutward:()=>unexpected++});assert.equal(unexpected,0);return;
   }
   if(mode==='tax-annal-privacy'){
     desk.borrow(true);assert.equal(archives().length,0);assert.equal(archives.folios().length,0);
     desk.borrow(false);assert.equal(archives().length,1);assert.equal(archives.folios().length,1);
     const cur=c.GM,ink=cur.qijuHistory.find(x=>x._edictRef===tax.e.id),e=cur.edicts.find(x=>x.id===tax.e.id),p=cur.fiscalConfig.taxPolicies[0];
     for(const source of [ink,e,p,p._nativeLandRelief,p._nativeLandRelief.annal]){
       // Loaded objects are mutable; known policy restrictions remove only the view.
       source.accessPolicy='ruler';assert.equal(archives().length,0);delete source.accessPolicy;assert.equal(archives().length,1);
     }
     cur.edicts.push({...e});assert.equal(archives().length,0);cur.edicts.pop();assert.equal(archives().length,1);
     const good=p._nativeLandRelief.annal;p._nativeLandRelief.annal={...good,receipt:'r999'};
     assert.equal(archives().length,0);p._nativeLandRelief.annal=good;
     delete p._nativeLandRelief.annal;assert.equal(archives().length,0,'old save with original policy but no audited historian stamp does not backfill');
     p._nativeLandRelief.annal=good;assert.equal(archives().length,1);
     const old=c.GM._aiMemory.find(x=>x._refereeDayCloseout)._refereeDayCloseout;
     const checked=old.checked;old.checked='r3-r4';assert.equal(archives().length,0);
     old.checked=checked;assert.equal(archives().length,1);

   }
   const reopened=tax.assess(true);assert(reopened.every(v=>v>0));assert.deepEqual(tax.assess(),[0,...reopened.slice(1)]);
   assert(c.TM.TaxPolicy.retiredOriginalPaper(c.GM,c.GM.edicts.find(e=>e.id===tax.e.id)));
   const old=c.GM.edicts.find(e=>e.id===tax.e.id);
   assert.equal(c.TM.TaxPolicy.filterRetiredDraft(c.GM,old.text),'');
   assert.equal(c.TM.EdictOutcomes.collect(c.GM,{decree:old.text},c.GM.turn).length,0);
   assert(!c.GM._edictTracker.some(t=>t.id===old.id));
   if(mode==='tax-annal-superseded')await continueAfterCivilOrder(c,tax,archives,db);

   assert(c.TM.TaxPolicy.active(c.GM,c.GM.fiscalConfig.taxPolicies[0]));
   for(let d=2;d<=31;d++){
     assert((await K.stepDay(c.GM,{silent:true})).ok,'actual ordinary day '+d);
     if(d===30)assert.equal(tax.assess()[0],0);
   }
   assert(tax.assess()[0]>0);assert(!c.TM.TaxPolicy.active(c.GM,c.GM.fiscalConfig.taxPolicies[0]));
   assert.equal(c.GM.fiscalConfig.taxPolicies.length,1);assert.equal(archives().length,1);assert.equal(archives()[0].when,'第 1 日');
   assert.equal(archives.folios().length,taxCompiled?1:0,'expiration does not revoke the original folio');
   return console.log('PASS original land relief seals, reopens, remains narrowly effective and expires on the actual next month');
 }
 if(granary){
   const offer=desk.select(page,label),paper=text(page.opts.content);
   const invalid=['granary-no-directive','granary-private','granary-binding-changed','granary-other-region'].includes(mode);
   if(invalid){
     assert(!offer);assert.equal(wires,0);assert.deepEqual(await read(),before);
     return console.log('PASS ordinary granary without intact public original directive is not offered',mode);
   }
   assert(offer,paper);assert.match(paper,/义仓.*只记缓办/);
   const matter='p/1/construction/day-defer',acts=[
     ['inspectDayGranary',{matter}],['deferDayGranary',{matter}],
     ...Array.from({length:5},(_,i)=>['closeMatter',{matter:'p/1/facet/day-'+i,account:'本面只核日窗，不追加政务事实'}])];
   let serial=0,receipt,raw=0;
   const payments=()=>JSON.stringify([c.GM.guoku,c.GM.neitang,c.GM.activeProjects,
     c.GM.adminHierarchy.fa.divisions[0].buildings,c.GM._publicTreasuryTransfers]);
   const initialAccounts=payments(),beforePapers=await read(),held=()=>c.GM._buildingOrders.find(x=>x.id===granary.number);
   const verdict=text=>({ok:true,text,assistant:{role:'assistant',text,toolCalls:[]}});
   judge=(packet,opts)=>{
     if(opts.id==='referee-clock-granary-audit'){
       const data=JSON.parse(packet.messages[0].text);
       receipt=data.receipt;assert.match(receipt,/^r[1-9]\d*$/);
       assert.match(data.claim,/义仓.*缓办/);
       assert.equal(held().status,'deferred','the genuine original writer is staged during the independent audit');
       return verdict(JSON.stringify({accept:mode!=='granary-denied',receipt}));
     }
     if(opts.id==='referee-chronicle'){
       const {rows}=JSON.parse(packet.messages[0].text);
       assert.equal(rows.length,1);assert.equal(rows[0].id,receipt);assert.match(rows[0].fact,/义仓.*缓办/);
       return verdict(JSON.stringify({style:'annal',order:[receipt]}));
     }
     raw++;assert.deepEqual(packet.tools.map(t=>t.name),['closeMatter','inspectDayGranary','deferDayGranary']);
     const next=acts.shift();
     if(!next)return verdict('只核已知原案。');
     return {...verdict(''),assistant:{role:'assistant',text:'',toolCalls:[{id:'granary-'+(++serial),name:next[0],input:next[1]}]}};
   };
   if(mode==='granary-canonical'){
     const save=db.saveManyAtomic;
     db.saveManyAtomic=function(...args){
       args[0][0].gameState.GM._buildingOrders.find(o=>o.id===granary.number).receipt.status='applied';
       return save.apply(this,args);
     };
   }
   await desk.click(page,label);
   const stored=await read();
   assert.equal(payments(),initialAccounts);
   assert.equal(unexpected,0);assert(raw>0);
   if(!['granary-positive','granary-polished','granary-reissue'].includes(mode)&&!mode.startsWith('granary-reissue-')){
     assert.equal(held().status,'draft');assert.equal(held().receipt,null);
     assert.deepEqual(stored.slice(0,2),beforePapers.slice(0,2));assert.equal(c.GM.clock.inferenceSeq,0);
     return console.log('PASS denied or unretained original granary deferral did not change either save',mode);
   }
   assert.deepEqual(stored[0].gameState,stored[1].gameState);assert.deepEqual(clocks(stored[0]),[1,1,1,1]);
   assert.equal(held().status,'deferred');assert.equal(held().receipt.committed,false);
   assert(await c.SaveManager.loadFromSlot(0));assert.equal(held().status,'deferred');
   // Old repeat must not resurrect an already reconciled decree or naked reference.
   const currentEdict=c.GM.edicts.find(e=>e.id===granary.edict);
   const duplicate=c.TM.BuildingOrders.collect(c.GM,c.P,{economic:currentEdict.text,decree:currentEdict.text});
   assert.deepEqual(Array.from(duplicate.ids),[]);assert.equal(held().status,'deferred');
   assert.equal(c.TM.BuildingOrders.filterRetiredGranaryDraft(c.GM,currentEdict.text),'');
   assert.throws(()=>c.TM.BuildingOrders.filterRetiredGranaryDraft(c.GM,currentEdict.text+'\n新事务'),/旧案号/);
   if(mode.startsWith('granary-reissue-')){
     const mixed=mode.startsWith('granary-reissue-mixed');
     if(mixed)c.GM.adminHierarchy.fa.divisions.push({id:'school-pref',name:'乙州',factionId:'fa',buildings:[]});
     const school=mixed&&c.TM.BuildingOrders.propose(c.GM,c.P,'乙州',{
       name:'州学',category:'cultural',description:'备置郡学书舍'
     },null,'乙州营造州学，请所司核议。');
     if(mixed)assert(school.ok,school.reason);
     const bare=mode.endsWith('-bare'),ambiguous=mode.endsWith('-ambiguous'),mismatch=mode.endsWith('-mismatch');
     const missing=mode.endsWith('-missing'),repeated=mode.endsWith('-repeated');
     const authored=currentEdict.text+'\n请所司另核工料，照实回报。'+(school?'\n\n'+school.content:'')+
       (repeated?'\n\n'+currentEdict.text:'');
     const expected=school?[granary.number,school.id]:[granary.number];
     const filedDeferral=JSON.stringify(held()._nativeGranaryDeferred);
     if(!bare){
       granary.form.value=authored;granary.E.applyPolished(authored,'replace');
       const reissued=c.GM.edicts.at(-1);
       assert.notEqual(reissued.id,currentEdict.id);assert.equal(reissued.status,'promulgated');
       assert.deepEqual(Array.from(reissued.buildingOrderRefs),expected);
       assert.equal(reissued.buildingBindingText,authored);
       assert(c.GM.qijuHistory.some(q=>q._edictRef===reissued.id&&q.content.endsWith('\n'+authored)));
       if(ambiguous)c.GM.edicts.push({...reissued,id:'different-ambiguous-original'});
       if(mismatch)reissued.buildingBindingText='旧稿绑定与正式颁行不同';
       if(missing)reissued.buildingOrderRefs=[school.id];
       if(mixed&&mismatch){
         // The ordinary school may be collected, but not let the legacy
         // binding repair turn the bad granary paper into eligible evidence.
         const probe=JSON.parse(JSON.stringify(c.GM)),B=c.TM.BuildingOrders;
         for(let i=0;i<2;i++){
           assert.deepEqual(Array.from(B.collect(probe,c.P,{decree:authored}).ids),[school.id]);
           assert.equal(probe.edicts.at(-1).buildingBindingText,'旧稿绑定与正式颁行不同');
         }
       }
     }
     if(mode.endsWith('-cleared'))granary.E.clearDraft();
     else granary.E.setDraft({economic:authored});
     granary.E.inject();
     let accepted,problem;
     const realPrep=c._endTurn_collectInput;
     c._endTurn_collectInput=function(...args){try{return realPrep.apply(this,args);}catch(e){problem=e;throw e;}};
     c._endTurn_aiInfer=async(edicts,_x,_m,_v,ctx)=>{
       const batch=ctx.input.buildingOrders,rows=Array.from(batch.ids,id=>{
         const o=c.GM._buildingOrders.find(x=>x.id===id);
         return [o.id,o.req.name,o.regionName,o.status,o.issue.batchId===batch.id];
       });
       accepted={edicts,rows};
       throw Object.assign(Error('stop after real ordinary prep, before sending'),{name:'AbortError',code:'AI_ABORTED'});
     };
     const hard=()=>JSON.stringify([...[c.GM.guoku,c.GM.neitang].map(book=>[
       book.balance,['money','grain','cloth'].map(unit=>[book.ledgers[unit].stock,book.ledgers[unit].history])]),
       c.GM.activeProjects,c.GM.adminHierarchy.fa.divisions.map(d=>d.buildings),c.GM._publicTreasuryTransfers]);
     const settled=hard(),slots=(await read()).slice(0,2);
     await openNormalDesk(c).normalAdvance({court:false});
     if(bare||ambiguous||mismatch||missing||repeated){
       assert(!accepted);assert.match(String(problem?.message),/旧案号/);
     }else{
       assert(accepted,'a legally promulgated new paper reaches the ordinary matching writer');
       const rows=[[granary.number,'义仓','甲州','submitted',true]];
       if(school)rows.push([school.id,'州学','乙州','submitted',true]);
       assert.deepEqual(accepted.rows,rows);
       assert.equal(accepted.edicts.decree,authored);assert(!accepted.edicts.economic);
     }
     assert.equal(held().status,'deferred');assert.equal(held().receipt.committed,false);
     assert.equal(JSON.stringify(held()._nativeGranaryDeferred),filedDeferral);
     if(school){
       const later=c.GM._buildingOrders.find(o=>o.id===school.id);
       assert.equal(later.status,'draft');assert.equal(later.receipt,null);assert.equal(later.issue,undefined);
     }
     assert.equal(hard(),settled);assert.deepEqual((await read()).slice(0,2),slots);
     return console.log('PASS actual ordinary prep distinguishes a genuine new granary promulgation from stale or ambiguous draft',mode);
   }
   if(mode==='granary-reissue'){
     const beforeReissue=payments();
     granary.form.value=currentEdict.text;
     granary.E.applyPolished(currentEdict.text,'replace');
     const reissued=c.GM.edicts.at(-1);
     assert.notEqual(reissued.id,currentEdict.id);assert.equal(reissued.status,'promulgated');
     const next=c.TM.BuildingOrders.collect(c.GM,c.P,{decree:reissued.text});
     assert.deepEqual(Array.from(next.ids),[granary.number]);
     assert.equal(held().status,'submitted','the later explicitly issued original can enter the ordinary collector');
     assert(payments()===beforeReissue,'a new issuance does not itself change any accounting');
     return console.log('PASS real new promulgation can resubmit the old granary; the old original and naked marker cannot');
   }
   assert((await K.stepDay(c.GM,{silent:true})).ok);
   page=open();assert(desk.select(page,label));assert.doesNotMatch(text(page.opts.content),/只记缓办/);
   judge=configuredDayJudge(c,1,2,'',1);await desk.click(page,label);
   assert.deepEqual(clocks((await read())[0]),[1,2,2,2]);assert.equal(held().status,'deferred');
   return console.log('PASS original granary explicit deferral reaches native paired saves/reopen and neither builds nor repeats');
 }
 if(mixedReview){
   const allowed=desk.select(page,label),contents=text(page.opts.content),initial=await read();
   assert(allowed,'real day-five public review and active school should be jointly offered: '+contents);
   assert(contents.includes('只核阅签收')&&contents.includes(publicName));
   const reviewMatter='p/1/review/day-due',work='p/1/project/day-school',memo='p/1/closeout/day-note';
   const fact1=publicName+' 18% → 20%，仍在办。',fact2='原提醒已阅：原定第 5 日，实到第 5 日；不处置原案。';
   const caseRow=G=>G.corruption.activeCases.find(r=>r.id===review.original.id);
   const history=G=>G.timeline.history.find(r=>r.id===review.id);
   const held=G=>G.activeProjects.find(r=>r.id===project);
   const readStep=['acknowledgeDayReview',{matter:reviewMatter}],workSteps=[
     ['advanceDaySchool',{matter:work,project}],['closeMatter',{matter:work,account:fact1}]];
   const denyProject=mode.endsWith('deny-project'),denyReview=mode.endsWith('deny-review'),
     missing=mode.endsWith('omitted'),cross=mode.endsWith('cross-read'),ruling=mode.startsWith('review-read-mixed-ruling-');
   const steps=[['inspectDaySchool',{matter:work}],...(cross?[readStep]:[]),['inspectDayReview',{matter:reviewMatter}],
     ...(denyProject?[readStep,...workSteps]:[...workSteps,...(missing?[]:[readStep])]),
     ...Array.from({length:5},(_,i)=>['closeMatter',{matter:'p/1/facet/day-'+i,account:'本面只核日窗，不追加政务事实'}])];
   let rSchool,rReview,serial=0,runChronicle=0,audits=[],reported=false,previous;
   const answer=(text,toolCalls=[])=>({ok:true,text,assistant:{role:'assistant',text,toolCalls}});
   judge=(packet,opts)=>{
     if(opts.id==='referee-project-audit'){
       assert.deepEqual(JSON.parse(packet.messages[0].text),{receipt:rSchool,claim:fact1,
         ledger:{field:'在办项目进度',project:publicName,before:18,after:20}});
       assert.equal(held(g).progress,20);
       if(denyProject)assert(history(g).refereeReviewRead,'the other real write was staged before the independent denial');
       audits.push('project');return answer(JSON.stringify({accept:!denyProject,receipt:rSchool}));
     }
     if(opts.id==='referee-clock-review-audit'){
       const data=JSON.parse(packet.messages[0].text);
       rReview=data.receipt;assert.match(rReview,/^r[1-9]\d*$/);
       assert.deepEqual(data,{receipt:rReview,claim:fact2,ledger:{field:'到期原提醒签收',day:5,resolvedDay:5}});
       if(denyReview)assert.equal(held(g).progress,20,'the school is already provisionally advanced');
       audits.push('review');return answer(JSON.stringify({accept:!denyReview,receipt:rReview}));
     }
     if(opts.id==='referee-chronicle'){
       runChronicle++;
       assert.deepEqual(JSON.parse(packet.messages[0].text),{turn:1,rows:[{id:rSchool,fact:fact1},{id:rReview,fact:fact2}]});
       return answer(JSON.stringify({order:[rReview,rSchool],style:'annal'}));
     }
     assert.equal(opts.id,'referee-turn');
     assert.deepEqual(packet.tools.map(t=>t.name),['closeMatter','inspectDaySchool','advanceDaySchool','recordDayCloseout',
       'inspectDayReview','acknowledgeDayReview']);
     const reply=packet.messages.at(-1).results?.[0]?.content;
     if(previous==='advanceDaySchool'){
       rSchool=reply?.match(/^【回执 (r[1-9]\d*)/)?.[1];assert(rSchool&&reply.includes(fact1),reply);
     }
     if(cross&&serial===2){
       assert.match(reply,/须另轮签收原提醒/);assert(!history(g).refereeReviewRead,'inspection for the school must not give permission to sign the reminder');
     }
     let next=steps.shift();
     if(!next&&!reported){
       reported=true;next=['recordDayCloseout',{matter:memo,receipts:[rSchool,mode.endsWith('wrong-note')||missing?rSchool:rReview]}];
     }
     previous=next?.[0];
     return next?answer('',[{id:'mixed-day-'+(++serial),name:next[0],input:next[1]}]):answer('只报实际核到的两件。');
   };
   if(mode.endsWith('canonical')){
     const save=db.saveManyAtomic;
     db.saveManyAtomic=function(...args){
       for(const row of args[0])caseRow(row.gameState.GM).amount++;
       return save.apply(this,args);
     };
   }
   const preCase=JSON.stringify(caseRow(g)),preStock=JSON.stringify(g.guoku);
   await desk.click(page,label);
   assert.ifError(fixtureError);
   const pair=await read(),success=mode.endsWith('positive')||cross||ruling;
   assert.equal(unexpected,0);assert.equal(JSON.stringify(caseRow(g)),preCase);assert.equal(JSON.stringify(g.guoku),preStock);
   if(!success){
     assert.deepEqual(audits,denyProject?['review','project']:missing?['project']:['project','review']);
     assert.equal(runChronicle,mode.endsWith('canonical')?1:0);
     assert.deepEqual(pair.slice(0,2),initial.slice(0,2));assert.equal(held(g).progress,18);assert(!history(g).refereeReviewRead);
     assert(g.timeline.pendingReview.some(r=>r.id===review.id));assert.equal(g.clock.inferenceSeq,0);
     return console.log('PASS one missing, denied, or changed original restores both real works',mode);
   }
   assert.equal(runChronicle,1);assert.deepEqual(audits,['project','review']);assert.notEqual(rSchool,rReview);
   assert.deepEqual(pair[0].gameState,pair[1].gameState);assert.deepEqual(clocks(pair[0]),[1,5,5,1]);
   const saved=pair[0].gameState.GM,mark=saved._aiMemory.at(-1)._refereeDayCloseout;
   assert.equal(held(saved).progress,20);assert.equal(history(saved).refereeReviewRead.receipt,rReview);
   assert(!saved.timeline.pendingReview.some(r=>r.id===review.id));assert.equal(caseRow(saved).status,'pending');
   assert.equal(mark.receipt,rSchool);assert.deepEqual({...mark.pairedReview},{matter:reviewMatter,receipt:rReview});
   c.renderGameState=no;c.enterGame=no;
   assert(await c.SaveManager.loadFromSlot(0));
   const closed=G=>G.corruption.history.exposedCases.filter(r=>r.id===review.original.id);
   const source=()=>c.GM.evtLog.find(row=>row.type==='告状'&&row.ref===review.original.id);
   const publicStories=()=>{
     const catalog=vm.runInContext('(function(turnTag,distinctVol){'+src('ui/adapter/archive.js')+';return catalog;})',c)(String,x=>x);
     return catalog().filter(row=>row.type==='原批入史');
   };
   if(ruling){
     const {gaugesScreen}=require('./smoke-referee-due-review'),ui=await gaugesScreen(c);
     assert(ui.ordinaryRuling(),'real ordinary ruling is available after mixed paired reopen');
     const paper=ui.openOrdinary(),action=paper.opts.actions.find(a=>a.label==='查办首恶');
     assert(action);await action.onclick();
     assert.equal(closed(c.GM).length,1);assert(!caseRow(c.GM));
     assert.equal(publicStories().length,0);
     assert.deepEqual((await read()).slice(0,2),pair.slice(0,2));
   }
   assert((await K.stepDay(c.GM,{silent:true})).ok);
   const retained=JSON.stringify([c.GM.corruption,c.GM.guoku,c.GM.huangwei],
     (k,v)=>k==='_refereeDayCaseAnnal'?undefined:v);
   const normal=configuredDayJudge(c,5,6,'',1);let seen=0,articles=0;
   judge=(packet,opts)=>{
     if(opts.id==='referee-turn'&&seen++===0){
       assert.match(packet.messages[0].text,/此前已核日序 0 至 5/);
       if(ruling)assert.doesNotMatch(packet.messages[0].text,/原案仍待处置/);
       else assert.match(packet.messages[0].text,/此前已核第 5 日.*到期提醒已签收/);
     }
     if(ruling&&opts.id==='referee-chronicle'){
       const {rows}=JSON.parse(packet.messages[0].text);
       assert.equal(rows.length,1,'a real later ruling is not displaced by the separate school recap');
       assert.equal(rows[0].id,rReview);assert.match(rows[0].fact,/第 5 日.*亲批.*查办首恶/);
       assert(!rows[0].fact.includes(publicName));assert(!packet.messages[0].text.includes(review.original.evidence));
       if(mode.endsWith('late'))source()._private=true;
       articles++;return answer(JSON.stringify({order:[rReview],style:'annal'}));
     }
     return normal(packet,opts);
   };
   const tomorrow=open();assert(desk.select(tomorrow,label));await desk.click(tomorrow,label);
   assert.ifError(fixtureError);assert.equal(unexpected,0);assert.equal(seen,6);
   const nextPair=await read();
   if(ruling){
     assert.equal(articles,1);
     assert.equal(JSON.stringify([c.GM.corruption,c.GM.guoku,c.GM.huangwei],
       (k,v)=>k==='_refereeDayCaseAnnal'?undefined:v),retained,'history never re-applies the human disposition');
     if(mode.endsWith('late')){
       assert.deepEqual(nextPair.slice(0,2),pair.slice(0,2));assert.equal(publicStories().length,0);
       return console.log('PASS actual late source withdrawal restores next-window sealing without undoing the prior human act');
     }
     assert.equal(publicStories().length,1);
     assert(await c.SaveManager.loadFromSlot(0));assert.equal(publicStories().length,1);
   }
   assert.deepEqual(nextPair[0].gameState,nextPair[1].gameState);assert.deepEqual(clocks(nextPair[0]),[1,6,6,2]);
   assert.equal(held(c.GM).progress,20);assert.equal(history(c.GM).refereeReviewRead.receipt,rReview);
   return console.log('PASS real day-five mixed works seal independently in one dual-slot save and next day does not repeat them',mode);
 }
 if(reviewRead){
   const content=text(page.opts.content),state=await read(),next=desk.select(page,label);
   if(['review-read-private','review-read-wrong-side','review-read-ambiguous','review-read-other-work','review-read-other-pending'].includes(mode)){
     assert(!next);assert(!content.includes('只核阅签收'));assert.equal(wires,0);assert.deepEqual(await read(),state);
     return console.log('PASS invalid or mixed original not offered by actual normal desk',mode);
   }
   assert(next,'normal paused day five must offer the original reached notice: '+content);
   assert.match(content,/原定第 5 日，实到第 5 日/);
   assert(!content.includes(review.original.evidence));
   const beforeComplaint=JSON.stringify(review.original),beforeNotice=JSON.stringify(review.notice);
   const original=G=>G.corruption.activeCases.find(row=>row.id===review.original.id);
   const stamp=G=>G.timeline.history.find(e=>e.id===review.id).refereeReviewRead;
   const pending=G=>G.timeline.pendingReview.some(e=>e.id===review.id);
   if(mode==='review-read-stale')review.notice.ownerFactionId='elsewhere';
   const fixtureJudge=dayReviewJudge(c,mode,review);
   judge=(packet,opts)=>{
     const reply=fixtureJudge(packet,opts);
     if(mode==='review-read-late-private'&&opts.id==='referee-clock-review-audit')review.original._confidential=true;
     return reply;
   };
   if(mode==='review-read-canonical'){
     const seal=db.saveManyAtomic;
     assert.equal(typeof seal,'function');
     db.saveManyAtomic=function(...a){
       a[0][0].gameState.GM.corruption.activeCases.find(x=>x.id===review.original.id).amount++;
       return seal.apply(this,a);
     };
   }
   await desk.click(page,label);
   const result=await read();
   const recap=mode.startsWith('review-read-recap-'),ruling=mode.startsWith('review-read-ruling-');
   if(mode!=='review-read-positive'&&!recap&&!ruling){
     assert.deepEqual(result.slice(0,2),state.slice(0,2));
     assert.equal(c.GM.clock.inferenceSeq,0);assert(pending(c.GM));assert.equal(stamp(c.GM),undefined);
     assert.equal(JSON.stringify(original(c.GM)),beforeComplaint);assert.equal(unexpected,0);
     assert.equal(wires===0,mode==='review-read-stale');
     return console.log('PASS stale/declined/unretained original never signed or sealed',mode);
   }
   assert.equal(wires,10);assert.equal(unexpected,0);assert.deepEqual(result[0].gameState,result[1].gameState);
   for(const item of result.slice(0,2)){
     assert.deepEqual(clocks(item),[1,5,5,1]);const G=item.gameState.GM,read=stamp(G);
     assert.equal(JSON.stringify(original(G)),beforeComplaint);
     assert.equal(JSON.stringify(G.evtLog.find(e=>e.type==='告状'&&e.ref===review.original.id)),beforeNotice);
     assert(!pending(G));assert.deepEqual([read.schema,read.turn,read.day,read.sequence],[2,1,5,1]);
     assert.match(read.receipt,/^r[1-9]\d*$/);
     assert.equal(G.timeline.caseReviewOnce[review.id].arrivedDay,5);
     assert.equal(G.corruption.history.exposedCases.length,0);
     const memo=G._aiMemory?.find(r=>r._refereeDayCloseout?.sequence===1)?._refereeDayCloseout;
     assert.equal(memo?.kind,'review','actual due-review settlement also files its closeout');
     assert.deepEqual([memo.fromDay,memo.toDay,memo.receipt],[0,5,read.receipt]);
     assert.equal(new Set(memo.checked).size,5);
     assert(!JSON.stringify(G._aiMemory).includes(review.original.evidence));
   }
   const signed=JSON.stringify(stamp(c.GM));
   const manual=mode==='review-read-recap-manual'||mode==='review-read-ruling-manual';
   if(manual)assert(await c.SaveManager.saveToSlot(1));
   c.renderGameState=no;c.enterGame=no;assert(await c.SaveManager.loadFromSlot(manual?1:0));
   assert.equal(JSON.stringify(stamp(c.GM)),signed);assert(!pending(c.GM));
   assert(!c.TM.Timeline.openCaseReviewView(c.GM,review.original.id));
   if(ruling){
     const {gaugesScreen}=require('./smoke-referee-due-review'),ui=await gaugesScreen(c),actor=c.GM;
     const select=page=>page.opts.actions.find(a=>a.label==='查办首恶').onclick();
     const record=()=>c.GM.corruption.history.exposedCases.filter(r=>r.id===review.original.id);
     const notice=()=>c.GM.evtLog.filter(r=>r.type==='朝代'&&r.ref===review.original.id);
     if(manual){
       assert(!ui.ordinaryRuling(),'copy without its physical configured proof cannot open ordinary ruling');
       assert.equal(wires,10);return console.log('PASS ordinary ruling authority is not portable to a manual copy');
     }
     assert(ui.ordinaryRuling(),'original seat can now explicitly act after the actual committed read');
     const page=ui.openOrdinary();
     assert(!JSON.stringify(page.opts.content).includes(review.original.evidence));
     assert.match(JSON.stringify(page.opts.content),/真人亲批/);
     assert.equal(record().length,0);assert.equal(notice().length,0);
     if(mode==='review-read-ruling-stale')original(actor).amount++;
     if(mode==='review-read-ruling-date')assert((await K.stepDay(actor,{silent:true})).ok);
     const corruption=JSON.stringify(actor.corruption),authority=JSON.stringify(actor.huangwei);
     if(mode==='review-read-ruling-atomic'){
       const engine=c.CorruptionEngine,apply=engine.applyCaseHandling;
       engine.applyCaseHandling=function(...a){
         const out=apply.apply(this,a);
         assert(out?.success);
         out.case.resolvedAction='different-result'; // the real writer already touched its stock; failed verification must roll it all back
         return out;
       };
     }
     if(mode==='review-read-ruling-private')actor.evtLog.find(e=>e.type==='告状'&&e.ref===review.original.id).accessPolicy='ruler';
     if(mode==='review-read-ruling-mirror'){
       const saved=structuredClone(result[0].gameState);stamp(saved.GM).receipt='r999';
       assert(await disk.api.save('autosave',saved,{turn:1,type:'auto',campaignId:g._campaignId,timelineId:g._timelineId}));
     }
     if(mode==='review-read-ruling-view'){
       const verify=db.verifyConfiguredDayReviewArchive;
       let release,entered;const hold=new Promise(r=>release=r),seen=new Promise(r=>entered=r);
       db.verifyConfiguredDayReviewArchive=async function(...args){entered();await hold;return verify.apply(this,args);};
       const finishing=select(page);await seen;ui.preview(true);ui.preview(false);release();await finishing;
     }else await select(page);
     const historian=mode.startsWith('review-read-ruling-historian-');
     if(mode!=='review-read-ruling-positive'&&!historian){
       assert.equal(record().length,0);assert.equal(notice().length,0);assert.equal(original(c.GM).status,'pending');
       if(mode==='review-read-ruling-atomic'){
         assert.equal(JSON.stringify(c.GM.corruption),corruption);assert.equal(JSON.stringify(c.GM.huangwei),authority);
       }
       assert.equal(JSON.stringify(stamp(c.GM)),signed);assert.equal(wires,10);assert.equal(unexpected,0);
       return console.log('PASS prior case not adjudicated if actual source or view changes',mode);
     }
     await select(page); // stale or repeated click has no further effect
     assert.equal(record().length,1);assert.equal(notice().length,1);
     const info=record()[0];assert.equal(info.resolvedAction,'moderate');assert.equal(info.resolvedTurn,1);
     assert.equal(info._ordinaryDayCaseRuling.receipt,JSON.parse(signed).receipt);
     assert.equal(info._ordinaryDayCaseRuling.day,5);
     assert.equal(original(c.GM),undefined);assert.equal(JSON.stringify(stamp(c.GM)),signed);
     assert.equal(wires,10);assert.deepEqual((await read()).slice(0,2),result.slice(0,2),'this human action does not rewrite the original auto pair');
     if(historian){
       const opening=vm.runInContext('(function(turnTag,distinctVol){'+src('ui/adapter/archive.js')+';return catalog;})',c)(String,x=>x);
       const story=()=>opening().filter(x=>x.type==='原批入史');
       const effects=()=>JSON.stringify([c.GM.corruption,c.GM.huangwei,c.GM.guoku,c.GM._publicTreasuryTransfers],
         (k,v)=>k==='_refereeDayCaseAnnal'?undefined:v);
       const originalNotice=()=>c.GM.evtLog.find(e=>e.type==='告状'&&e.ref===review.original.id);
       const omission=mode==='review-read-ruling-historian-private';
       const interrupted=['review-read-ruling-historian-late','review-read-ruling-historian-missing'].includes(mode);
       assert.equal(story().length,0,'human signs once; separate historian has not yet sealed a record');
       if(omission)originalNotice().accessPolicy='ruler';
       assert((await K.stepDay(c.GM,{silent:true})).ok);
       const beforeClosing=effects();
       const baseline=configuredDayJudge(c,5,6,'',1);let articles=0;
       judge=(packet,opts)=>{
         if(opts.id!=='referee-chronicle')return baseline(packet,opts);
         assert.equal(packet.tools.length,0);
         const {rows}=JSON.parse(packet.messages[0].text);
         articles++;
         if(omission)return baseline(packet,opts);
         assert.equal(rows.length,1,'historian only receives the genuine already adjudicated source');
         assert.match(rows[0].fact,/第 5 日.*亲批/);
         assert.match(rows[0].fact,/查办首恶/);
         assert.doesNotMatch(packet.messages[0].text,/案底不能进确认卷/);
         assert(!packet.messages[0].text.includes(JSON.stringify(review.notice.text)));
         if(mode==='review-read-ruling-historian-late')originalNotice()._private=true;
         const answer=JSON.stringify({style:'annal',order:[rows[0].id]});
         return {ok:true,text:answer,assistant:{role:'assistant',text:answer,toolCalls:[]}};
       };
       if(mode==='review-read-ruling-historian-missing'){
         const save=db.saveManyAtomic;
         db.saveManyAtomic=function(...args){
           const row=args[0][0].gameState.GM.corruption.history.exposedCases.find(e=>e.id===review.original.id);
           if(row)delete row._refereeDayCaseAnnal;
           return save.apply(this,args);
         };
       }
       const next=open();assert(desk.select(next,label));
       await desk.click(next,label);
       const final=await read();
       assert.equal(articles,omission?0:1);assert.equal(wires,omission?16:17);assert.equal(unexpected,0);
       assert(effects()===beforeClosing,'the previous human judgment is not re-executed');
       if(interrupted){
         assert.deepEqual(final.slice(0,2),result.slice(0,2));
         assert.equal(c.GM.clock.inferenceSeq,1);assert.equal(story().length,0);
       }else{
         assert.deepEqual(final[0].gameState,final[1].gameState);
         assert.deepEqual(clocks(final[0]),[1,6,6,2]);
         assert.equal(story().length,omission?0:1);
         if(!omission){
           assert.equal(story()[0].when,'第 5 日');
           const archived=final[0].gameState.GM;
           const seal=archived.corruption.history.exposedCases.find(x=>x.id===review.original.id)._refereeDayCaseAnnal;
           const memo=archived._aiMemory.find(x=>x._refereeDayCloseout?.sequence===2)._refereeDayCloseout;
           assert.deepEqual([memo.kind,memo.receipt,seal.day,seal.recordedDay],['ruling',seal.receipt,5,6]);
           assert(await c.SaveManager.loadFromSlot(0));assert.equal(story().length,1);
           originalNotice()._private=true;assert.equal(story().length,0);
           delete originalNotice()._private;
           assert.equal(story().length,1);
           const publicCopy=c._buildSaveState({format:'project',prepare:false,detach:true});
           const ruling=publicCopy.gameState.corruption.history.exposedCases.find(x=>x.id===review.original.id);
           assert.equal(ruling.resolvedAction,'moderate');assert(!ruling._refereeDayCaseAnnal);
           assert((await K.stepDay(c.GM,{silent:true})).ok);
           judge=configuredDayJudge(c,6,7,'',1);
           const another=open();assert(desk.select(another,label));await desk.click(another,label);
           assert.deepEqual(clocks((await read())[0]),[1,7,7,3]);
           assert.equal(story().length,1,'continuing does not recompose the same day-five story');
         }
       }
       console.log('PASS existing signed case + separate limited day historian + native paired seal',mode);return;
     }
     assert(await c.SaveManager.saveToSlot(1));assert(await c.SaveManager.loadFromSlot(1));
     assert.equal(record().length,1);assert.equal(notice().length,1);
     assert.equal(JSON.stringify(stamp(c.GM)),signed);assert.equal(unexpected,0);
     return console.log('PASS actual ordinary human adjudication after original paired acknowledgement stays recorded after real save and reopen');
   }
   assert((await K.stepDay(c.GM,{silent:true})).ok);
   if(manual){
     page=open();assert(!desk.select(page,label),'manual copy of receipt lacks exact paired configured authority');
     assert.equal(wires,10);
     return console.log('PASS manual save may retain receipt but cannot authorize adjacent recall');
   }
   if(mode==='review-read-recap-unpaired'){
     const saved=structuredClone(result[0].gameState);stamp(saved.GM).receipt='r999';
     assert(await disk.api.save('autosave',saved,{turn:1,type:'auto',campaignId:g._campaignId,timelineId:g._timelineId}));
   }
   const currentNotice=()=>c.GM.evtLog.find(x=>x.type==='告状'&&x.ref===review.original.id);
   if(mode==='review-read-recap-private')currentNotice().accessPolicy='ruler';
   if(mode==='review-read-recap-owner')original(c.GM).ownerFactionId='other-realm';
   if(mode==='review-read-recap-version')original(c.GM).amount++;
   if(mode==='review-read-recap-receipt')stamp(c.GM).receipt='r999';
   const expects=!['review-read-recap-private','review-read-recap-owner','review-read-recap-version','review-read-recap-receipt'].includes(mode);
   page=open();assert(desk.select(page,label));
   const base=configuredDayJudge(c,5,6,'',1);
   let inputs=0;
   judge=(packet,opts)=>{
     const msg=packet.messages[0].text;
     if(opts.id==='referee-turn'){
       if(inputs++===0){
         assert.equal(msg.includes('此前已核第 5 日'),expects,'only the adjacent genuine original returns as public recollection');
         if(expects)assert.match(msg,/原案仍待处置.*不是本日窗的新事实/);
         if(mode==='review-read-recap-late')currentNotice()._private=true;
       }
       assert(!msg.includes(review.notice.text),'no prior raw notice in recollection');
     }else assert(!msg.includes('此前已核第 5 日'));
     return base(packet,opts);
   };
   if(mode==='review-read-recap-canonical'){
     const save=db.saveManyAtomic;
     db.saveManyAtomic=function(...a){
       stamp(a[0][0].gameState.GM).receipt='r999';
       return save.apply(this,a);
     };
   }
   await desk.click(page,label);
   const follow=await read();
   if(mode==='review-read-recap-unpaired'){
     assert.deepEqual(follow[1],result[1]);assert.equal(wires,10);
     return console.log('PASS altered original mirror cannot authorize recap or new seal');
   }
   if(['review-read-recap-late','review-read-recap-canonical'].includes(mode)){
     assert.deepEqual(follow.slice(0,2),result.slice(0,2));
     assert.equal(wires,mode==='review-read-recap-late'?11:16);assert.equal(c.GM.clock.inferenceSeq,1);
     assert.equal(JSON.stringify(stamp(c.GM)),signed);assert.equal(c.GM.timeline.pendingReview.length,0);
     return console.log('PASS late or detached change to prior receipt preserves both committed slots',mode);
   }
   assert.deepEqual(follow[0].gameState,follow[1].gameState);
   assert.deepEqual(clocks(follow[0]),[1,6,6,2]);
   assert.equal(JSON.stringify(stamp(follow[0].gameState.GM)),mode==='review-read-recap-receipt'?
     JSON.stringify({...JSON.parse(signed),receipt:'r999'}):signed);assert.equal(wires,16);
   if(mode==='review-read-recap-expiry'){
     assert((await K.stepDay(c.GM,{silent:true})).ok);
     page=open();assert(desk.select(page,label));
     const next=configuredDayJudge(c,6,7,'',1);
     judge=(packet,opts)=>{assert(!packet.messages[0].text.includes('此前已核第 5 日'));return next(packet,opts);};
     await desk.click(page,label);
     const again=await read();assert.deepEqual(again[0].gameState,again[1].gameState);
     assert.deepEqual(clocks(again[0]),[1,7,7,3]);assert.equal(wires,22);
   }
   return console.log('PASS actual day-five signature kept read-only and recalled only from an eligible immediately prior public source',mode);
 }
 if(reviewGate){
   const confirm=desk.select(page,label),tombstone=mode==='review-gate-tombstone'||sealBeforeAging||agedFresh,late=mode==='review-gate-late';
   if(!tombstone&&!late){
     assert(!confirm,'only the uniquely proven ordinary tombstone may be ignored');
     assert.match(text(page.opts.content),/不在试办范围/);
     assert.deepEqual(await read(),before);assert.equal(wires,0);assert.equal(unexpected,0);
     if(mode==='review-gate-retention-orphan'){
       const raw=JSON.stringify(review.pending);
       assert(await c.SaveManager.saveToSlot(1));c.renderGameState=no;c.enterGame=no;
       assert(await c.SaveManager.loadFromSlot(1));
       assert.equal(JSON.stringify(c.GM.timeline.pendingReview.find(x=>x.id===review.id)),raw);
       assert(!c.GM.timeline.history.some(x=>x.id===review.id));
       assert.equal(c.GM.timeline.caseReviewOnce[review.id],true);
       assert(c.TM.Timeline.blocksConfiguredDayReview(c.GM),'a real reopen must not rehabilitate the unknown old orphan');
       assert.equal(wires,0);assert.equal(unexpected,0);
     }
     return console.log('PASS active, refetchable or ambiguous review blocks the actual configured entry',mode);
   }
   assert(confirm,'a proved terminal ordinary review must not block the day window');
   const keep=G=>JSON.stringify([G.timeline.pendingReview.find(x=>x.id===review.id),
     G.timeline.history.find(x=>x.id===review.id),G.timeline.caseReviewOnce[review.id]]);
   let original=keep(g);
   if(agedFresh)assert.equal(original,'[null,null,true]','native age-out must preserve only the exact one-use marker');
   const base=configuredDayJudge(c,0,initial,'',1);
   judge=(packet,opts)=>{
     if(late&&wires===1)delete c.GM.timeline.caseReviewOnce[review.id];
     return base(packet,opts);
   };
   await desk.click(page,label);
   const first=await read();
   if(late){
     assert.equal(wires,1);assert.deepEqual(first.slice(0,2),before.slice(0,2));
     assert.equal(keep(c.GM),original);assert.equal(c.GM.clock.inferenceSeq,0);assert.equal(unexpected,0);
     return console.log('PASS lost tombstone proof before a second send is not skipped or sealed');
   }
   assert.equal(wires,6);assert.deepEqual(first[0].gameState,first[1].gameState);
   for(const item of first.slice(0,2)){
     assert.deepEqual(clocks(item),[1,initial,initial,1]);assert.equal(keep(item.gameState.GM),original);
   }
   c.renderGameState=no;c.enterGame=no;assert(await c.SaveManager.loadFromSlot(0));
   assert.equal(keep(c.GM),original);
   const savedCase=c.GM.corruption.activeCases.find(x=>x.id===review.original.id),savedStory=JSON.stringify(savedCase);
   assert.equal(savedCase.status,'pending');assert.equal(savedCase.ownerFactionId,'fb');
   if(sealBeforeAging){
     await nativeArrivalBatch(c,1,199);
     assert.equal(c.GM.timeline.history.length,200);
     assert(c.GM.timeline.history.every(row=>row.id.startsWith('fixture-arrival-')));
     original='[null,null,true]';
   }else assert((await K.stepDay(c.GM,{silent:true})).ok);
   seedSchools(c,c.GM,project,publicName,privateName,mode);
   page=open();assert(desk.select(page,label),'natural terminal history retention must not block subsequent lawful day work: '+text(page.opts.content));
   assert.equal(keep(c.GM),original);
   judge=daySchoolJudge(c,mode,project,publicName);await desk.click(page,label);
   const second=await read();assert.deepEqual(second[0].gameState,second[1].gameState);
   for(const item of second.slice(0,2)){
     assert.deepEqual(clocks(item),[1,initial+1,initial+1,2]);const G=item.gameState.GM;
     assert.equal(keep(G),original);assert.equal(G.activeProjects[0].progress,20);
     assert.equal(JSON.stringify(G.corruption.activeCases.find(x=>x.id===review.original.id)),savedStory);
   }
   assert(!c.TM.Timeline.openCaseReviewView(c.GM,review.original.id));assert.equal(unexpected,0);
   if(retention){
     c.renderGameState=no;c.enterGame=no;assert(await c.SaveManager.loadFromSlot(0));
     assert.equal(keep(c.GM),'[null,null,true]');assert.equal(c.GM.timeline.history.length,200);
     assert.equal(JSON.stringify(c.GM.corruption.activeCases.find(x=>x.id===review.original.id)),savedStory);
     assert(!c.TM.Timeline.openCaseReviewView(c.GM,review.original.id));
     return console.log('PASS actual 200 arrivals age out only the terminal shadow, preserve dedup and allow lawful dual-slot play and reopen',mode);
   }
   return console.log('PASS actual day5 transferred case tombstone is retained through paired saves, reopen and lawful day6 work');
 }
 if(school){
   const original=()=>c.GM.activeProjects.find(x=>x.id===project);
   if(['school-two','school-caravan-mixed'].includes(mode)){
     assert(!desk.select(page,label));assert.match(text(page.opts.content),/不是同月一项可核/);
     assert.deepEqual(await read(),before);assert.equal(wires,0);return console.log('PASS held unsupported or several original projects',mode);
   }
   assert(desk.select(page,label),text(page.opts.content));
   if(['school-private','school-caravan-private','school-unsupported'].includes(mode)){
     assert(!text(page.opts.content).includes(publicName));judge=configuredDayJudge(c,0,1,'',1);
     await desk.click(page,label);
     const records=await read();assert.equal(records[0].gameState.GM.activeProjects[0].progress,18);
     assert.equal(records[0].gameState.GM._refereeDayProjectReceipt,undefined);
     assert.equal(wires,6);assert.equal(unexpected,0);return console.log('PASS restricted or unsupported project absent from consent/requests and unchanged',mode);
   }
   assert(text(page.opts.content).includes(publicName));
   if(caravan)assert.match(text(page.opts.content),/不完工、不拨款/);
   const economy=JSON.stringify([g.guoku,g.neitang,g._buildingOrders,g.shijiHistory]);
   judge=daySchoolJudge(c,mode,project,publicName);
   if(mode==='school-stale-confirm')original().progress=19;
   if(mode==='school-existing-memory'){
     g._aiMemory=[{id:'old-ordinary',turn:1,type:'turn',content:'普通政务夹具',text:'普通政务夹具'},
       ...Array.from({length:21},(_,i)=>({id:'prev-'+i,turn:1,type:'turn',_refereeDayCloseout:{
         schema:1,campaign:g._campaignId,sequence:-21+i}}))];
   }
   if(['school-late-private','school-caravan-late-private','school-canonical-mismatch','school-note-disappears'].includes(mode)){
     const save=db.saveManyAtomic;
     db.saveManyAtomic=async function(...args){
       assert.equal(original().progress,20);
       if(['school-late-private','school-caravan-late-private'].includes(mode))original()._confidential=true;
       else if(mode==='school-canonical-mismatch')args[0][0].gameState.GM.activeProjects[0].progress=21;
       else args[0][0].gameState.GM._aiMemory=[];
       return save.apply(this,args);
     };
   }
   await desk.click(page,label);
   const first=await read();
   const recall=mode.startsWith('school-recall-');
   if(!['school-positive','school-caravan-positive','school-existing-memory'].includes(mode)&&!recall){
     assert.equal(first[0],null);assert.equal(first[1],null);
     assert.equal(original().progress,mode==='school-stale-confirm'?19:18);
     assert.equal(c.GM.clock.inferenceSeq,0);assert.equal(c.GM._refereeDayProjectReceipt,undefined);
     assert(!c.GM._aiMemory?.some(row=>row?._refereeDayCloseout?.sequence===1));
     if(mode==='school-stale-confirm')assert.deepEqual(first,before);
     assert.equal(wires===0,mode==='school-stale-confirm');assert.equal(unexpected,0);
     return console.log('PASS no original school progression or native write after stale/denied evidence',mode);
   }
   for(const record of first.slice(0,2)){
     const G=record.gameState.GM,seal=G._refereeDayProjectReceipt;
     assert.deepEqual(clocks(record),[1,1,1,1]);assert.equal(G.activeProjects[0].progress,20);
     assert.equal(G.activeProjects[1].progress,18);assert.equal(G.activeProjects[0]._lastUpdated,1);
     const notes=G._aiMemory.filter(row=>row?._refereeDayCloseout?.sequence===1);
     assert.equal(notes.length,1);assert.equal(notes[0]._refereeDayCloseout.receipt,seal.receipt);
     assert.equal(notes[0]._refereeDayCloseout.matter,seal.matter);
     assert.doesNotMatch(JSON.stringify(notes),/本方在办义学|18%|20%/);
     if(mode==='school-existing-memory'){
       assert.equal(G._aiMemory.find(r=>r.id==='old-ordinary').text,'普通政务夹具');
       assert.equal(G._aiMemory.filter(r=>r._refereeDayCloseout).length,20);
     }
     assert.deepEqual([seal.project,seal.region,seal.fromDay,seal.toDay,seal.inferenceSeq,seal.before,seal.after],
       [project,'school-region',0,1,1,18,20]);assert.match(seal.receipt,/^r[1-9]/);
   }
   assert.deepEqual(first[0].gameState,first[1].gameState);
   assert.equal(JSON.stringify([g.guoku,g.neitang,g._buildingOrders,g.shijiHistory]),economy);
   if(mode==='school-caravan-positive'){
     for(const row of first.slice(0,2)){
       const actual=row.gameState.GM;
       assert.equal(actual._refereeDayProjectReceipt.matter,'p/1/project/day-caravan');
       assert.equal(actual._aiMemory.find(x=>x._refereeDayCloseout?.sequence===1)._refereeDayCloseout.kind,'caravan');
       assert.equal(actual.activeProjects[0].type,'商队');
     }
     assert(await c.SaveManager.loadFromSlot(0));assert.equal(original().progress,20);
     assert((await K.stepDay(c.GM,{silent:true})).ok);
     page=open();assert(desk.select(page,label));assert(!text(page.opts.content).includes(publicName));
     judge=configuredDayJudge(c,1,2,'',1);await desk.click(page,label);
     for(const row of (await read()).slice(0,2)){
       assert.deepEqual(clocks(row),[1,2,2,2]);assert.equal(row.gameState.GM.activeProjects[0].progress,20);
     }
     assert.equal(unexpected,0);
     return console.log('PASS separately confirmed original public caravan came through a real same-month sealed project, only once');
   }
   if(mode.startsWith('school-recall-roll-')){
     let month=0;
     if(mode==='school-recall-roll-reopen'){
       c.renderGameState=no;c.enterGame=no;assert(await c.SaveManager.loadFromSlot(0));
     }
     while(T.now(c.GM)<30){
       const tick=await K.stepDay(c.GM,{silent:true,hasKey:false});
       assert(tick.ok);if(tick.monthlyRan)month++;
     }
     assert.equal(month,1);assert.equal(c.GM.turn,2);assert(c.TM.Clock.configuredMonthlyReceipt(c.GM));
     assert.equal(original().progress,20,'real monthly accounting did not write this project a second time');
     if(mode==='school-recall-roll-private')original()._confidential=true;
     if(mode==='school-recall-roll-changed')original().name='另一个不同的原册';
     if(mode==='school-recall-roll-unproven')delete c.GM._refereeDayProjectReceipt;
     const expected=mode!=='school-recall-roll-private';
     const base=configuredDayJudge(c,1,30,'',2);
     const beforeWindow=JSON.stringify([c.GM.activeProjects,c.GM.guoku,c.GM.neitang,c.GM.shijiHistory]);
     let sent=0,stories=0;
     judge=(packet,opts)=>{
       if(opts.id==='referee-turn'){
         const yes=packet.messages[0].text.includes('上期已核日序 0 至 1：本方在办义学 18% → 20%');
         if(mode==='school-recall-roll-changed')assert.fail('wrong project must not start a model call');
         assert.equal(yes,expected);
         assert(!packet.messages[0].text.includes('不公开的另册义学'));
         sent++;
         if(sent===1&&mode==='school-recall-roll-late')original()._confidential=true;
       }else{stories++;assert.doesNotMatch(JSON.stringify(packet),/本方在办义学/);}
       return base(packet,opts);
     };
     page=open();const offer=desk.select(page,label);
     if(mode==='school-recall-roll-unproven'){
       assert(!offer);assert.equal(sent,0);assert.equal(stories,0);
       assert.deepEqual((await read()).slice(0,2),first.slice(0,2));
       console.log('PASS a pending project without an actual previous-window receipt does not use the read-only rollover');return;
     }
     assert(offer,text(page.opts.content));
     if(expected)assert.match(text(page.opts.content),/只核读上期.*不续办/);
     await desk.click(page,label);
     const next=await read();
     assert.equal(unexpected,0);
     assert.equal(JSON.stringify([c.GM.activeProjects,c.GM.guoku,c.GM.neitang,c.GM.shijiHistory]),beforeWindow);
     if(['school-recall-roll-changed','school-recall-roll-late'].includes(mode)){
       assert.equal(sent,mode==='school-recall-roll-late'?1:0);
       assert.deepEqual(next.slice(0,2),first.slice(0,2));
       assert.equal(c.GM.clock.inferenceSeq,1);
     }else{
       assert.equal(sent,6);assert.equal(stories,1);assert.deepEqual(next[0].gameState,next[1].gameState);
       assert.deepEqual(clocks(next[0]),[2,30,30,2]);assert.equal(next[0].gameState.GM.activeProjects[0].progress,20);
       assert.equal(next[0].gameState.GM.guoku.history.monthly.filter(row=>row.turn===2).length,1);
     }
     if(mode.startsWith('school-recall-roll-legacy-')){
       assert(await c.SaveManager.loadFromSlot(0));
       if(mode==='school-recall-roll-legacy-private')original()._confidential=true;
       if(mode==='school-recall-roll-legacy-mirror'){
         const row=next[0],changed=structuredClone(row.gameState);
         changed.GM.activeProjects[0].progress=21;
         assert(await disk.api.save('autosave',changed,{turn:2,type:'auto',campaignId:row.campaignId,timelineId:row.timelineId}));
       }
       assert((await K.stepDay(c.GM,{silent:true,hasKey:false})).ok);
       const stream=mode.startsWith('school-recall-roll-legacy-stream-');
       c.P.ai={key:'fixture-only',url:'http://localhost/never-called',model:'gpt-4o-mini',stream_sc1:stream};
       c.P.conf.agentModeEnabled=false;c.P.conf.analysisDepth='lite';
       c._runPreSubmitPartyClassCalibration=async()=>{}; // Stop unrelated AI setup, not ordinary SC1.
       const ordinaryMemory='旧式状态盘独立夹具';
       c.GM._stateBoard={turn:1,mood:ordinaryMemory,open_loops:[],unfulfilled_promises:[]};
       const physical=(await read()).slice(0,2), old=openNormalDesk(c),sentBodies=[];
       c.__newui={game:{perspective:old.perspective}};
       assert(c.GM._refereeMonthSchoolCarry,'normal native archive retains its original structured mark after opening again');
       assert(c.SaveManager.configuredPhysicalParent(c.GM)?.token);
       assert(c.TM.Clock.configuredMonthlyReceipt(c.GM));
       const exported=c._buildSaveState({format:'project',prepare:false,detach:true});
       assert(!exported.gameState._refereeMonthSchoolCarry);
       if(mode==='school-recall-roll-legacy-late'||mode==='school-recall-roll-legacy-stream-private'){
         const verify=db.verifyConfiguredLegacySchoolArchive;
         db.verifyConfiguredLegacySchoolArchive=async function(...args){
           const confirmed=await verify.apply(this,args);
           assert(confirmed,'the source originally matched both actual slots');
           original()._confidential=true;
           return confirmed;
         };
       }
       if(mode==='school-recall-roll-legacy-wire-check-error')
         db.verifyConfiguredLegacySchoolArchive=async()=>{throw Error('optional original shelf temporarily unreadable');};
       if(mode==='school-recall-roll-legacy-wire-check-pending')
         db.verifyConfiguredLegacySchoolArchive=()=>new Promise(()=>{});
       const compressed=['school-recall-roll-legacy-compressed-positive','school-recall-roll-legacy-compressed-private'].includes(mode);
       const retry=mode==='school-recall-roll-legacy-retry-private',relay=mode==='school-recall-roll-legacy-relay-private';
       const relayUrl='https://fixture-relay.invalid/forward';
       if(relay){
         c.location=new URL('https://fixture-game.invalid/');
         assert(c._tmSetWebCorsProxyUrl(relayUrl,{transient:true}).ok);
       }
       let compressionCalls=0,release,entered;
       const waiting=new Promise(r=>{entered=r;}),allowCompression=new Promise(r=>{release=r;});
       if(compressed){
         // Seed only ordinary public fiscal values; use actual SC1 extraction,
         // actual Call A transport and a controllable local provider reply.
         c.GM.guoku.sourcesDetail={tianfu:[{name:'原财政压缩例'.repeat(245),amount:10000}]};
         c.GM.guoku.expensesDetail={fenglu:[{name:'原支用压缩例'.repeat(245),amount:10000}]};
         const budget=c.checkPromptTokenBudget;
         c.checkPromptTokenBudget=(prompt,...args)=>{
           const measured=budget(prompt,...args);
           return prompt.includes('帑廪·收源细目：')&&prompt.includes('帑廪·支用细目：')?{...measured,status:'critical'}:measured;
         };
       }
       c.fetch=async(url,req)=>{
         const asset=offlineAsset(url,req);if(asset)return asset;
         if(!String(url).startsWith('http://localhost/never-called')&&!(relay&&String(url)===relayUrl)){
           unexpected++;throw Object.assign(Error('offline fixture prohibits native network'),{name:'AbortError',code:'AI_ABORTED'});
         }
         const packet=JSON.parse(req.body), sent=JSON.stringify(packet.messages);
         if(String(packet.messages[0].content).includes('财政民心摘要史官')){
           assert(compressed);compressionCalls++;
           assert.match(sent,/原财政压缩例/);assert.doesNotMatch(sent,/上期可核续事·只读/);
           entered();await allowCompression;
           return new Response(JSON.stringify({choices:[{message:{content:'固定财政压缩观测。'.repeat(14)},finish_reason:'stop'}]}),{status:200,headers:{'content-type':'application/json'}});
         }
         if(sent.includes(ordinaryMemory)){
           assert.equal(packet.stream===true,stream);
           sentBodies.push(sent);
           if(relay&&sentBodies.length===1){
             assert(String(url).startsWith('http://localhost/never-called'));
             original()._confidential=true;
             throw new TypeError('Failed to fetch');
           }
           if(relay){
             assert.equal(String(url),relayUrl);assert.match(req.headers['X-TM-Target-URL'],/localhost\/never-called/);
           }
           if(retry&&sentBodies.length===1){
             original()._confidential=true;
             return new Response('temporary provider failure',{status:503});
           }
         }
         throw Object.assign(new Error('offline fixture stops at the last targeted real request'),{name:'AbortError',code:'AI_ABORTED'});
       };
       const running=old.normalAdvance({court:false});
       if(compressed){
         await Promise.race([waiting,running.then(()=>assert.fail('did not enter actual Call A fiscal compression'))]);
         assert(!sentBodies.length,'the long-context Call A precedes the actual SC1 primary request');
         if(mode.endsWith('compressed-private'))original()._confidential=true;
         release();
       }
       await running;
       assert.equal(compressionCalls,compressed?1:0);
       assert.equal(sentBodies.length,retry||relay?2:1,'actual ordinary _endTurn_aiInfer must send the targeted SC1 requests');
       const authorized=['school-recall-roll-legacy-positive','school-recall-roll-legacy-compressed-positive','school-recall-roll-legacy-retry-private','school-recall-roll-legacy-stream-positive','school-recall-roll-legacy-relay-private'].includes(mode);
       for(let index=0;index<sentBodies.length;index++){
         const recall=sentBodies[index].match(/上期可核续事·只读/g)||[];
         assert.equal(recall.length,authorized&&index===0?1:0,'each actual SC1 wire only gets currently authenticated cross-month carry');
         if(recall.length)assert.match(sentBodies[index],/本方在办义学 18% → 20%/);
         if(compressed)assert.match(sentBodies[index],/固定财政压缩观测/);
       }
       assert.match(sentBodies[0],new RegExp(ordinaryMemory));
       assert.doesNotMatch(sentBodies[0],/_refereeMonthSchoolCarry|原月结原记要凭条/);
       assert.equal(unexpected,0);assert.equal(c.GM.turn,2);
       assert.deepEqual((await read()).slice(0,2),physical,'stopping at first SC1 never overwrites either physical slot');
       assert.equal(c.GM.guoku.history.monthly.filter(row=>row.turn===2).length,1);
       assert(!old.notices.some(([event])=>event==='game:advanced'));
     }
     console.log('PASS real monthly school memory can be read only from the original approved prior window',mode);return;
   }
   if(mode==='school-recall-portable'){
     let exported;
     c.TM.fileExport={saveJsonParts(parts){exported=parts.join('');return Promise.resolve({mode:'download'});}};
     await c.SaveManager.exportSave(0);assert(exported,'actual portable writer');
     const copy=JSON.parse(exported);assert.equal(copy.gameState.GM.activeProjects[0].progress,20);
     assert.equal(copy.gameState.GM._refereeDayProjectReceipt,undefined);
     assert(!copy.gameState.GM._aiMemory.some(r=>r._refereeDayCloseout));
     // A copy created by the preceding build can still carry its old local note.
     copy.gameState.GM._refereeDayProjectReceipt=first[0].gameState.GM._refereeDayProjectReceipt;
     copy.gameState.GM._aiMemory.push(first[0].gameState.GM._aiMemory.find(r=>r._refereeDayCloseout));
     c.FileReader=class{readAsText(){this.onload({target:{result:JSON.stringify(copy)}});}};
     assert(await c.SaveManager.importSave({},2));
     assert.equal((await db.load('slot_2')).gameState.GM._refereeDayProjectReceipt,undefined);
     assert(!(await db.load('slot_2')).gameState.GM._aiMemory.some(r=>r._refereeDayCloseout));
     assert.equal((await db.load('slot_2')).gameState.GM.activeProjects[0].progress,20);
     assert.deepEqual((await read()).slice(0,2),first.slice(0,2),'the prior original stays intact');
   }
   if(mode==='school-recall-reopen'||mode==='school-recall-portable'){
     c.renderGameState=no;c.enterGame=no;
     assert(await c.SaveManager.loadFromSlot(mode==='school-recall-portable'?2:0));
     assert.equal(c.GM.activeProjects[0].progress,20);
     if(mode==='school-recall-reopen')assert(c.GM._refereeDayProjectReceipt&&c.SaveManager.configuredPhysicalParent(c.GM)?.token);
   }
   if(mode==='school-recall-private')original()._confidential=true;
   if(mode==='school-recall-stamp-change')c.GM._refereeDayProjectReceipt={...c.GM._refereeDayProjectReceipt,receipt:'r29'};
   if(mode==='school-recall-mirror'){
     const saved=structuredClone(first[0].gameState);saved.GM.activeProjects[0].progress=21;
     assert(await disk.api.save('autosave',saved,{turn:1,type:'auto',campaignId:g._campaignId,timelineId:g._timelineId}));
   }
   assert((await K.stepDay(c.GM,{silent:true})).ok);
   page=open();
   if(mode==='school-recall-portable'){
     assert(!desk.select(page,label));assert.match(text(page.opts.content),/日窗试办须有核实为空/);
     assert.equal(c.GM._refereeDayProjectReceipt,undefined);assert.equal(unexpected,0);
     return console.log('PASS portable export and old imported copy retain real project but no authorized local day recall');
   }
   assert(desk.select(page,label),text(page.opts.content));
   assert.doesNotMatch(text(page.opts.content),/本方在办义学/);
   const fixed=configuredDayJudge(c,1,2,'',1),expectRecall=!['school-recall-private','school-recall-mirror','school-recall-stamp-change'].includes(mode);
   let seen=0,oldWires=wires;
   judge=(packet,opts)=>{
     if(opts.id==='referee-turn'){
       const material=packet.messages[0].text;
       assert.equal(material.includes('此前已核日序 0 至 1：本方在办义学 18% → 20%'),expectRecall,material);
       if(++seen===1&&mode==='school-recall-goes-private')original()._confidential=true;
     }else assert.doesNotMatch(JSON.stringify(packet),/本方在办义学/);
     return fixed(packet,opts);
   };
   await desk.click(page,label);
   const second=await read();
   if(mode==='school-recall-mirror'){
     assert.equal(wires,oldWires);assert.deepEqual(second[1],first[1]);
     return console.log('PASS a changed original mirror never issues prior-window memory');
   }
   if(mode==='school-recall-goes-private'){
     assert.equal(seen,1);assert.deepEqual(second.slice(0,2),first.slice(0,2));
     assert.equal(original()._confidential,undefined);
     return console.log('PASS late source privacy stops recall and leaves prior native saves');
   }
   assert.equal(seen,6);
   for(const record of second.slice(0,2)){
     assert.deepEqual(clocks(record),[1,2,2,2]);assert.equal(record.gameState.GM.activeProjects[0].progress,20);
     if(expectRecall)assert.deepEqual(record.gameState.GM._refereeDayProjectReceipt,first[0].gameState.GM._refereeDayProjectReceipt);
   }
   if(mode==='school-recall-expiry'){
     assert((await K.stepDay(c.GM,{silent:true})).ok);
     page=open();assert(desk.select(page,label));
     const follow=configuredDayJudge(c,2,3,'',1);let followWires=0;
     judge=(packet,opts)=>{assert.doesNotMatch(JSON.stringify(packet),/本方在办义学/);followWires++;return follow(packet,opts);};
     await desk.click(page,label);assert.equal(followWires,6);
     const next=await read();assert.deepEqual(clocks(next[1]),[1,3,3,3]);
     assert.equal(next[1].gameState.GM.activeProjects[0].progress,20);
   }
   assert.equal(unexpected,0,JSON.stringify(outOfScope));
   return console.log('PASS native day project memory gated by original same-shelf proof and retained source',mode);
 }
 if(mode.startsWith('rollover-')){
   const firstAlreadySealed=mode!=='rollover-empty';
   if(firstAlreadySealed){
     assert(desk.select(page,label),text(page.opts.content));
     judge=configuredDayJudge(c,0,1,'',1);await desk.click(page,label);
     for(const row of (await read()).slice(0,2))assert.deepEqual(clocks(row),[1,1,1,1]);
   }
   const sealedBefore=await read(),count=wires;
   const originalAi=c.P.ai;c.P.ai={...originalAi,key:''};
   const taxPeriods=[],expensePeriods=[];
   if(mode==='rollover-pair'){
     const stableBooks=()=>JSON.stringify([g.guoku,g.neitang,g.fiscal,g._lastCascadeTaxTurn,g._lastFixedExpenseTurn]);
     for(const [owner,periods] of [[c.CascadeTax,taxPeriods],[c.FixedExpense,expensePeriods]]){
       const collect=owner.collect;
       owner.collect=function(...args){
         const turn=g.turn,result=collect.apply(this,args);
         if(result?.ok){
           periods.push(turn);
           const beforeRepeat=stableBooks(),repeat=collect.apply(this,args);
           assert.equal(repeat?.skipped,'already-collected-this-turn');
           assert.equal(stableBooks(),beforeRepeat,'native duplicate must not collect or pay twice');
         }
         return result;
       };
     }
   }
   const target=mode==='rollover-two-skipped'?60:30;
   let monthly=0;
   try{
     if(mode==='rollover-early'){
       assert((await K.runMonthlySettlement(g,{silent:true})).ok);
       assert((await K.stepDay(g,{silent:true,hasKey:false})).ok);
       monthly=1; // actual monthly API, but not a day walking its native boundary
     }else{
       while(T.now(g)<target){
         const tick=await K.stepDay(g,{silent:true,hasKey:false});
         assert(tick.ok,JSON.stringify(tick));
         if(tick.monthlyRan)monthly++;
       }
     }
   }finally{c.P.ai=originalAi;}
   if(mode==='rollover-two-skipped'){
     assert.equal(monthly,2);assert.equal(T.now(g),60);
     const q=open();assert(!desk.select(q,label));assert.equal(wires,count);assert.deepEqual(await read(),sealedBefore);
     console.log('PASS two unseen native months do not rebase an older archive as a direct predecessor');return;
   }
   assert.equal(monthly,1);
   const day=mode==='rollover-early'?2:30,begun=firstAlreadySealed?1:0;
   assert.deepEqual([g.turn,T.now(g),g.clock.monthlySeq,g.clock.lastInferenceDay,g.clock.inferenceSeq],[2,day,1,begun,begun]);
   assert.deepEqual(await read(),sealedBefore,'native month itself must not mint a substitute canonical pair');
   const fiscal=JSON.stringify([g.guoku,g.stateTreasury,g.shijiHistory,g.qijuHistory]);
   const openNext=()=>{const sheet=open();assert(desk.select(sheet,label),text(sheet.opts.content));return sheet;};
   if(mode==='rollover-early'){
     const denied=open();assert(!desk.select(denied,label));assert.match(text(denied.opts.content),/同月已核的原双槽/);assert.deepEqual(await read(),sealedBefore);assert.equal(wires,count);
     console.log('PASS direct unscheduled month is not a configured daily predecessor');return;
   }
   const actualReceipt=g._tmTime.receipts[g._tmTime.pending.id];
   assert.equal(actualReceipt.id,'monthly:1:30');
   let sheet=openNext();
   assert.match(text(sheet.opts.content),new RegExp('日序 '+begun+' 至 30'));
   if(mode==='rollover-lost-receipt'){
     delete g._tmTime.receipts[actualReceipt.id];
     await desk.click(sheet,label);
     assert.equal(wires,count);assert.deepEqual(await read(),sealedBefore);
     console.log('PASS due native month cannot lend authority after its original receipt was lost');return;
   }
   if(mode==='rollover-peer'){
     const competing={GM:{sid:'another-original',turn:2,_campaignId:'other_original',_timelineId:'tml_other_original'},P:{}};
     assert(await disk.api.save('autosave',competing,{type:'auto',turn:2}));
     await desk.click(sheet,label);
     const [mirror,primary,recovery]=await read();
     assert.deepEqual(structuredClone(mirror.gameState),competing);
     assert.deepEqual(primary,sealedBefore[1]);assert.deepEqual(recovery,sealedBefore[2]);assert.equal(wires,count);
     console.log('PASS exact pre-month paired original protects the other window’s newer save');return;
   }
   const retry=mode==='rollover-retry',late=mode==='rollover-late-receipt';
   if(late){
     const write=db.saveManyAtomic;
     db.saveManyAtomic=function(entries,opts){
       if(opts?.configuredFence)delete g._tmTime.receipts[actualReceipt.id];
       return write.call(this,entries,opts);
     };
   }
   judge=configuredDayJudge(c,begun,30,retry?'invalid-history':'',2);
   await desk.click(sheet,label);
   if(late){
     assert.equal(wires,count+7);
     assert.deepEqual((await read()).slice(0,2),sealedBefore.slice(0,2));
     assert(g._tmTime.receipts[actualReceipt.id],'the committed calendar and month evidence is restored after rejected final save');
     assert.equal(g.clock.inferenceSeq,begun);
     console.log('PASS an authentic prepared month lost at the native write guard cannot seal either slot');return;
   }
   if(retry){
     assert.equal(wires,count+7);
     assert.deepEqual((await read()).slice(0,2),sealedBefore.slice(0,2));
     assert.deepEqual([g.turn,T.now(g),g.clock.monthlySeq,g.clock.inferenceSeq],[2,30,1,begun]);
     assert.equal(JSON.stringify([g.guoku,g.stateTreasury,g.shijiHistory,g.qijuHistory]),fiscal,
       'restoring the exact click may not normalize real monthly cash mirrors');
     sheet=openNext();judge=configuredDayJudge(c,begun,30,'',2);await desk.click(sheet,label);
   }
   assert.equal(wires,count+(retry?14:7),JSON.stringify(desk.notices));
   const [mirror,primary,recovery]=await read();
   assert.deepEqual(clocks(mirror),[2,30,30,begun+1]);assert.deepEqual(clocks(primary),[2,30,30,begun+1]);
   assert.deepEqual(clocks(recovery),[2,30,begun,begun]);assert.deepEqual(mirror.gameState,primary.gameState);
   assert.equal(g.clock.monthlySeq,1);assert.equal(g._tmTime.pending.id,actualReceipt.id);
   assert.equal(JSON.stringify([g.guoku,g.stateTreasury,g.shijiHistory,g.qijuHistory]),fiscal);
   assert(c.SaveManager.configuredPhysicalParent(g)?.token);
   assert((await K.stepDay(g,{silent:true})).ok);
   sheet=openNext();judge=configuredDayJudge(c,30,31,'',2);await desk.click(sheet,label);
   for(const row of (await read()).slice(0,2))assert.deepEqual(clocks(row),[2,31,31,begun+2]);
   if(mode==='rollover-pair'){
     c.P.ai={...originalAi,key:''};
     try{
       while(T.now(g)<60){
         const next=await K.stepDay(g,{silent:true,hasKey:false});assert(next.ok);
         if(next.monthlyRan)monthly++;
       }
     }finally{c.P.ai=originalAi;}
     assert.equal(monthly,2);assert.equal(g.turn,3);assert.equal(g.clock.monthlySeq,2);
     assert.deepEqual(taxPeriods,[1,2],'two actual levies, one per native period');
     assert.deepEqual(expensePeriods,[1,2],'two actual fixed expense settlements, one per native period');
     const realMonths=Array.from(g.guoku.history.monthly||[]).map(row=>row.turn);
     assert.equal(realMonths.filter(t=>t===2).length,1);
     assert.equal(realMonths.filter(t=>t===3).length,1);
     sheet=openNext();judge=configuredDayJudge(c,31,60,'',3);await desk.click(sheet,label);
     for(const row of (await read()).slice(0,2))assert.deepEqual(clocks(row),[3,60,60,begun+3]);
     assert.equal(g.clock.monthlySeq,2);
   }
   assert.equal(unexpected,0,JSON.stringify(outOfScope));
   console.log('PASS native month preserves original daily continuity and monthly ledgers',mode);
   return;
 }
 if(mode.startsWith('party-month-')){
   const reopened=mode.includes('-reopened-'),keyless=mode.endsWith('-no-key'),name='原卷夹具本地士议';
   g.parties=[{name,leader:'本位',status:'active',ideology:'慎察',currentAgenda:'核账',influence:45,cohesion:55}];
   g.partyState={[name]:{influence:45,cohesion:55,officeCount:1,historyLog:[]}};
   const party=()=>c.GM.parties.find(x=>x.name===name),ids=[];
   if(reopened){
     assert(desk.select(page,label));judge=configuredDayJudge(c,0,1,'',1);await desk.click(page,label);
     const [mirror,primary]=await read();assert.deepEqual(mirror.gameState,primary.gameState);
     assert.deepEqual(clocks(primary),[1,1,1,1]);
     c.renderGameState=no;c.enterGame=no;assert(await c.SaveManager.loadFromSlot(0));
     assert.equal(T.now(c.GM),1);assert.equal(c.GM.clock.inferenceSeq,1);
   }else assert.deepEqual((await read()).slice(0,2),[null,null]);
   assert(c.TM.Referee.Turn.configuredLocalSupplements(c.GM)===false);
   const prior=c.GM._partyInferTurn;
   if(keyless){c.P.ai={key:'',url:'',model:''};c.localStorage.removeItem('tm_api');}
   else assert(c.TM.AIConversation.bindPrimary());
   const legacy=c.callAI;
   c.callAI=async(...args)=>{
     const id=args[4]?.id;
     if(id==='party-identity'||id==='party-inference')ids.push(id);
     if(keyless)return legacy(...args); // actual runtime rejects unconfigured calls before transport
     if(id==='party-identity')return JSON.stringify({parties:[{name,creed:'普通有钥固定党纲'}]});
     if(id==='party-inference')return JSON.stringify({parties:[{name,actions:[{type:'propaganda',influenceDelta:3}]}]});
     return legacy(...args);
   };
   for(let d=2;d<=30;d++){
     const step=await c.TM.Clock.stepDay(c.GM,{silent:true,hasKey:!keyless});
     assert(step.ok);assert.equal(step.monthlyRan,d===30);
   }
   await c._awaitPostTurnJobsById(['partyInference']);
   assert.deepEqual([c.GM.turn,T.now(c.GM),c.GM.clock.monthlySeq],[2,30,1]);
   assert.equal(c.GM.clock.inferenceSeq,Number(reopened));
   const history=c.GM.partyState[name]?.historyLog||[];
   if(keyless){
     assert.deepEqual({calls:ids,stamp:c.GM._partyInferTurn??null},{calls:[],stamp:prior??null},
       'real no-key native month must neither request the old model nor reserve its once stamp');
     assert.equal(party()._identity._identityFallback,true);
     assert(!history.some(x=>x.type==='propaganda'));
   }else{
     assert.deepEqual(ids,['party-identity','party-inference']);
     assert.equal(party()._identity.creed,'普通有钥固定党纲');
     assert.equal(history.filter(x=>x.type==='propaganda').length,1);
   }
   assert.equal(wires,reopened?6:0);assert.equal(unexpected,0);
   return console.log('PASS actual normal native month distinguishes keyless templates from ordinary configured party requests',mode);
 }
 if(occupied){
   assert(!desk.select(page,label));assert.match(text(page.opts.content),/不会替换现有主槽、镜槽或恢复点/);
   assert.deepEqual(await read(),before);assert.equal(wires,0);assert.equal(unexpected,0,JSON.stringify(outOfScope));
   console.log('PASS first title preserves occupied original native slot',mode);return;
 }
 assert(desk.select(page,label),text(page.opts.content));
 assert.match(text(page.opts.content),/日序 0 至 1/);
 if(mode.startsWith('arcs-day-')){
   const inFlight=mode.endsWith('-inflight'),stored=()=>c.GM._charArcs?.['本位'];
   let attempts=0,originalSignal,release;
   const waitForOriginal=new Promise(r=>{release=r;});
   const answer=JSON.stringify({'本位':{arcStage:'夹具人物弧',innerChange:'只由正常旧入口写入的固定人物弧原文。'}});
   c.callAI=async(_prompt,_tokens,signal)=>{
     attempts++;originalSignal=signal;
     if(inFlight&&attempts===1){await waitForOriginal;} // simulate a late response, even if transport was aborted
     return answer;
   };
   assert(arcTimers.length,'actual title schedules the old opening background callback');
   c.CharArcs.warmIfStale();
   const first=arcTimers.shift(),other=arcTimers.splice(0);
   assert(other.length,'normal panel warm-up has a second real pending callback');
   const pending=inFlight?c.CharArcs.advance({force:true}):null;
   if(inFlight)await until(()=>attempts===1,'real ordinary request did not reach its fixed endpoint');
   judge=configuredDayJudge(c,0,1,'',1);
   const wire=c.fetch;
   c.fetch=async(...args)=>{
     if(!wires){
       first(); // the actual old idle callback wakes during the authorized day transaction
       await pause();
     }
     return wire(...args);
   };
   await desk.click(page,label);
   const onlyKnown=Number(inFlight);
   assert.equal(attempts,onlyKnown,'there must be no old background call inside the actual configured day');
   if(inFlight){assert(originalSignal?.aborted,'confirmation stops a previously queued real character-arc call');release();await pending;}
   for(const tick of other)tick(); // a timer from before confirmation may instead wake after the original save
   await pause();
   assert.equal(attempts,onlyKnown);assert.equal(stored(),undefined);
   const [mirror,primary]=await read();assert.deepEqual(mirror.gameState,primary.gameState);
   assert.deepEqual(clocks(primary),[1,1,1,1]);assert.equal(primary.gameState.GM._charArcs?.['本位'],undefined);
   c.CharArcs.warmIfStale();
   for(const tick of arcTimers.splice(0))tick();
   await until(stored,'fresh ordinary character-arc warm-up must still work');
   assert.equal(attempts,onlyKnown+1);assert.equal(stored().arcStage,'夹具人物弧');assert.equal(unexpected,0);
   return console.log('PASS actual NewUI native opt-in retires old character-arc timers and replies, ordinary warm-up stays active',mode);
 }
 judge=configuredDayJudge(c,0,1,mode==='no-empty-history'?'invalid-history':'',1);
 if(['retry','changed-recovery'].includes(mode)){
   const save=db.saveManyAtomic;let disrupted=false;
   db.saveManyAtomic=function(...args){
     if(!disrupted){
       disrupted=true;
       for(const slot of args[0])slot.gameState.GM._aiMemory=slot.gameState.GM._aiMemory.filter(row=>!row._refereeDayCloseout);
     }
     return save.apply(this,args);
   };
 }
 const foreign={GM:{sid:'other-original',turn:2,_campaignId:'other-original',_timelineId:'tml_peer_original'},P:{}};
 const peer=async(key='slot_0')=>{
   assert(await disk.api.save(key,foreign,{type:key==='pre_endturn'?'pre_endturn':'auto',turn:2}));
 };
 if(mode==='before-confirm')await peer();
 if(mode==='before-native-cas'){
   const save=db.save;
   db.save=async function(id,...args){
     if(id==='pre_endturn')await peer();
     return save.call(this,id,...args);
   };
 }
 if(mode==='closeout-note-missing'||mode==='closeout-note-edited'){
   const save=db.saveManyAtomic;
   db.saveManyAtomic=async function(...args){
     const canonical=args[0][0].gameState.GM;
     const note=canonical._aiMemory?.find(x=>x._refereeDayCloseout?.sequence===1);
     if(note&&mode==='closeout-note-edited')note._refereeDayCloseout.checked[0]='r999';
     else canonical._aiMemory=(canonical._aiMemory||[]).filter(x=>x!==note);
     return save.apply(this,args);
   };
 }
 await desk.click(page,label);
 if(mode.startsWith('closeout-note-')){
   const [mirror,primary,recovery]=await read();
   assert.equal(mirror,null,'unverified closeout cannot seal the native mirror');
   assert.equal(primary,null);assert.equal(c.GM.clock.inferenceSeq,0);
   assert.equal(recovery.gameState._preEndturn.commitState,'committed');
   assert(!c.GM._aiMemory?.some(x=>x._refereeDayCloseout?.sequence===1));
   assert.equal(wires,6);assert.equal(unexpected,0);
   console.log('PASS a missing or edited native day closeout rolls back both saves and the game cursor',mode);return;
 }
 if(mode.startsWith('before-')){
   assert.equal(wires,0);
   const after=await read();assert.deepEqual(structuredClone(after[1].gameState),foreign);assert.equal(after[0],null);assert.equal(after[2],null);
   assert.equal(c.GM.clock.inferenceSeq,0);assert.equal(unexpected,0,JSON.stringify(outOfScope));
   console.log('PASS first title does not replace competing native original slot',mode);return;
 }
 assert.equal(wires,6,JSON.stringify(desk.notices));
 if(['retry','changed-recovery'].includes(mode)){
   const [mirror,primary,recovery]=await read();
   assert.equal(mirror,null);assert.equal(primary,null);
   assert.deepEqual([c.GM.turn,T.now(c.GM),c.GM.clock.inferenceSeq],[1,1,0]);
   assert.equal(recovery.gameState._preEndturn.commitState,'committed');
   if(mode==='changed-recovery')await peer('pre_endturn');
   page=open();assert(desk.select(page,label),text(page.opts.content));
   judge=configuredDayJudge(c,0,1,'',1);await desk.click(page,label);
   if(mode==='changed-recovery'){
     assert.equal(wires,6,'a different physical recovery cannot authorize retry');
     const after=await read();assert.deepEqual(structuredClone(after[2].gameState),foreign);assert.equal(after[0],null);assert.equal(after[1],null);
     assert.equal(unexpected,0,JSON.stringify(outOfScope));console.log('PASS first title retry retains the competing recovery original');return;
   }
   assert.equal(wires,12);
 }
 const [mirror,primary,recovery]=await read();
 assert.deepEqual(clocks(mirror),[1,1,1,1]);assert.deepEqual(clocks(primary),[1,1,1,1]);assert.deepEqual(clocks(recovery),[1,1,0,0]);
 assert.deepEqual(mirror.gameState,primary.gameState);
 const note=primary.gameState.GM._aiMemory?.find(x=>x._refereeDayCloseout?.sequence===1);
 assert.equal(note?._refereeDayCloseout.kind,'facets','the verified ordinary first day has a durable closeout');
 const basis=note._refereeDayCloseout;
 assert.deepEqual([basis.sequence,basis.fromDay,basis.toDay,basis.receipt],[1,0,1,null]);
 assert.equal(basis.checked.length,5);assert.equal(new Set(basis.checked).size,5);
 assert.match(note.text,/不追加政务事实/);assert.equal(primary.gameState.GM.shijiHistory?.length||0,0);
 assert(c.SaveManager.configuredPhysicalParent(g)?.token);
 assert((await K.stepDay(g,{silent:true})).ok);
 page=open();assert(desk.select(page,label),text(page.opts.content));
 judge=configuredDayJudge(c,1,2,'',1);await desk.click(page,label);
 for(const row of (await read()).slice(0,2)){
   assert.deepEqual(clocks(row),[1,2,2,2]);
   const local=row.gameState.GM._aiMemory.filter(x=>x._refereeDayCloseout);
   assert.deepEqual(Array.from(local,x=>x._refereeDayCloseout.sequence),[1,2]);
   assert.deepEqual(Array.from(local,x=>[x._refereeDayCloseout.fromDay,x._refereeDayCloseout.toDay]),[[0,1],[1,2]]);
 }
 assert.equal(unexpected,0,JSON.stringify(outOfScope));
 assert.equal(desk.notices.filter(([topic,item])=>topic==='game:changed'&&item.what==='configured-clock').length,2);
 console.log('PASS actual default title through first short configured day and second paired seal',mode);
}
module.exports={openFirstTitle};
if(require.main===module)(async()=>{
 for(const mode of process.argv.slice(2).length?process.argv.slice(2):['new','primary','mirror','recovery','before-confirm','before-native-cas','retry','changed-recovery']){
   try{await run(mode);}finally{start.stop();}
 }
})().catch(e=>{console.error(e.stack);process.exitCode=1;});
