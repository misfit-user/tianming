#!/usr/bin/env node
'use strict';
const A=require('node:assert/strict'),{boot,plain}=require('./lib-referee-stub');
function use(c) {
 const R=c.TM.Referee,w=R.Writes.create(),tool=w.tools.find(t=>t.name==='orderProgress');
 A.ok(tool);
 const docket=R.Docket.create([{title:'核对面谕查办进展'}]);docket.activate('m1');
 const seen=R.seenBook(()=>true);let round=0;
 function state(){const receiptId='r'+(++round);return {docket,round,receiptId,seen:seen.bind(receiptId,round)};}
 return {w,read(id){return R.Writes.show(state(),'orderProgress:'+id);},act(data){return plain(tool.handler(data,state()));}};
}
function fixture(){
 const c=boot('http://127.0.0.1:9/v1/messages',{before:['tm-utils.js','tm-change-queue.js','tm-indices.js','tm-sim-time.js','tm-tax-policy.js','tm-imperial-orders.js','tm-native-scope.js',
  'tm-ai-change-pathutils.js','tm-ai-change-army.js','tm-ai-change-narrative.js','generated/tm-ai-change-applier.bundle.js','tm-ai-apply-deaths.js','tm-endturn-apply.js'],
  after:['tm-referee-writes.js','tm-referee-write-order.js'],globals:{SettlementPipeline:{register(){}},addEB(){throw Error('不得发消息');},_dbg(){},escHtml:String,getTSText:()=>''}});
 c.GM={turn:4,daysPerTurn:30,chars:[{id:'me',name:'本人',isPlayer:true,factionId:'e',alive:true},
  {id:'a',name:'韩爌',factionId:'e',faction:'东',alive:true},{id:'b',name:'何某',factionId:'e',alive:true}],
  facs:[{id:'e',name:'东',isPlayer:true},{id:'w',name:'西'}],classes:[],parties:[],armies:[],wenduiHistory:{},
  evtLog:[],_turnReport:[],_imperialReports:[],guoku:{money:120},neitang:{money:55}};
 c.P.playerInfo={factionId:'e',factionName:'东',characterName:'本人'};c.buildIndices();
 const g=c.GM;
 for(const name of ['韩爌','何某']){
  const created=c.TM.ImperialOrders.create(g,name,'核查乡学名册',{deadline:4});A.ok(created.ok,JSON.stringify(created));
  g.wenduiHistory[name]=[{role:'system',content:'【面谕】命'+name+'：核查乡学名册（限4回合）',taskId:created.task.id,turn:g.turn}];
 }
 return c;
}
const row={order:'order-4-1',actor:'a',side:'e',degree:'中',reason:'收到首批乡学名录'};
const task=g=>g._npcCommitments.韩爌[0],other=g=>g._npcCommitments.何某[0],receipt=g=>g.wenduiHistory.韩爌[0];
function reject(r){A.equal(r.ok,false,JSON.stringify(r));A.ok(!r.changed);}
function snap(c){const g=plain(c.GM);delete g._indices;return JSON.stringify(g);}
function tests(){
 const c=fixture(),d=use(c),g=c.GM,prior=snap(c),old=plain(other(g));
 reject(d.act(row));A.equal(snap(c),prior);A.ok(d.read(row.order),c.TM.Referee.OrderProgress.view(row.order).error);
 for(const bad of [{side:'w'},{actor:'b'},{actor:'韩爌'},{status:'completed'},{feedback:'办妥'},{progress:99},{degree:'多'},{reason:''}]){
  reject(d.act({...row,...bad}));A.equal(snap(c),prior);
 }
 const r=d.act(row);A.ok(r.ok,JSON.stringify(r));A.equal(task(g).progress,5);A.equal(task(g).status,'executing');
 A.equal(task(g).verificationStatus,'pending');A.equal(g._imperialReports.length,0);A.deepEqual(plain(other(g)),old);
 reject(d.act({...row,again:'新报'}));g.turn++;const u=use(c);u.read(row.order);
 const x=u.act({...row,degree:'重'});A.ok(x.ok,JSON.stringify(x));A.equal(task(g).progress,15);
 A.ok(c.TM.ImperialOrders.context(g,'韩爌').includes('进度为承办自报15%'));
 const t=fixture(),f=use(t);f.read(row.order);t.GM.turn++;const s=snap(t);reject(f.act(row));A.equal(snap(t),s);A.ok(f.act(row).ok);
 for(const after of [false,true])for(const delta of [0,5,-50,40]){
  const c=fixture(),d=use(c),g=c.GM,clock=c.TM.SimTime;
  c.P.time={daysPerTurn:30};c.getCurrentGameDay=()=>clock.now(g);clock.ensure(g);
  clock.advanceDay(g,9);task(g).assignedDay+=delta;task(g).dueDay+=delta;
  if(after){clock.advanceDay(g,21);const interval=clock.prepareMonthly(g,30);clock.commit(g,interval);g.turn++;}
  d.read(row.order);const z=d.act(row);
  if(delta===0||delta===5)A.ok(z.ok,JSON.stringify(z));else reject(z);
 }
 for(const mutate of [
  g=>{task(g).assignedDay=0;task(g).dueDay=120;},g=>{task(g).assignedDay=180;task(g).dueDay=300;g.turn=8;},
  g=>{g._npcCommitments.何某[0].id=row.order;},g=>{receipt(g).content='另事';},g=>{receipt(g).private=true;},
  g=>{receipt(g).hidden=true;},g=>{task(g).dueDay=300;g.turn=8;},g=>{task(g).assignedDay=60;},
  g=>{g.wenduiHistory.何某.push(receipt(g));},g=>{g.chars[1].factionId='w';},g=>{g.chars[1].dead=true;},
  g=>{g.chars[1].isPlayer=true;},g=>{g.chars[2].name='韩爌';},g=>{g._indices.charById.delete('a');},
  g=>{task(g).sourceType='dialogue';},g=>{task(g).sourceRefs=[];},g=>{task(g).task='另案';},g=>{task(g).actorId='b';},
  g=>{task(g).status='completed';},g=>{task(g).status='cancelled';},g=>{task(g).dueDay=90;},g=>{g.turn=8;},
  g=>{task(g).feedback='待核';},g=>{task(g).executionBlock='已受阻';},g=>{task(g).verificationStatus='pending_review';},
  g=>{task(g).playerAcceptance={taskId:row.order};},g=>{task(g).category='write';g.culturalWorks=[{id:'work',_taskId:row.order,content:'已经写成'}];},
  g=>{task(g).progress=95;task(g).status='executing';},g=>{g._imperialReports=[{taskId:row.order}];}
 ]){
  const c=fixture(),d=use(c);mutate(c.GM);const s=snap(c);d.read(row.order);reject(d.act(row));A.equal(snap(c),s);A.equal(d.w.book.size(),0);
 }
 for(const fault of [()=>true,(old,...v)=>{old(...v);throw Error('中断');},
  (old,g,v)=>{old(g,v);other(g).status='completed';},(old,g,v)=>{old(g,v);g._imperialReports.push({});}]){
  const c=fixture(),d=use(c),api=c.TM.ImperialOrders,old=api.updates;
  d.read(row.order);const prior=snap(c);api.updates=(...v)=>fault(old,...v);
  reject(d.act(row));A.equal(snap(c),prior);A.equal(d.w.book.size(),0);
  api.updates=old;A.ok(d.read(row.order));A.ok(d.act(row).ok);
 }
 console.log('PASS 面谕互证、期限、本人归属、跨轮续报、旧回执和验收凭据拒写、假成功及部分落账回滚');
}
async function live(){
 const B=require('./smoke-start-game-data-integrity'),c=B.loadGame();
 c.P.ai.key=c.P.ai.url=c.P.ai.model='';c.fetch=async()=>{throw Error('no network');};
 if(c.TM_SaveDB){c.TM_SaveDB.save=async()=>true;c.TM_SaveDB.listChronicleRecords=async()=>[];}
 try{
  A.ok(B.attachTianqiMap(c));c.doActualStart('sc-tianqi7-1627');
  for(let i=0;i<180&&!c.__entered;i++)await new Promise(r=>setTimeout(r,30));A.ok(c.__entered);
  const g=c.GM,ch=g.chars.find(v=>v.name==='韩爌'),side=c._tmPlayerFaction(g,c.P).id;
  // 从问对正式交办入口建账，只有输入框用夹具；不手工塞任务和原文。
  g.wenduiTarget=ch.name;const lookup=c._$,fields={'wd-order-task':{value:'核查乡学名册'},'wd-order-deadline':{value:4}};
  c._$=id=>fields[id]||lookup(id);try{A.equal(c._wdDoDirectOrder(),true);}finally{c._$=lookup;}
  const order=task(g).id,d=use(c),input={...row,order,actor:ch.id,side};
  A.ok(d.read(order),c.TM.Referee.OrderProgress.view(order).error);
  const r=d.act(input);A.ok(r.ok,JSON.stringify(r));A.equal(task(g).progress,5);
  A.equal(task(g).verificationStatus,'pending');A.equal(task(g).reportState,'not_due');
  A.ok(c.TM.ImperialOrders.context(g,ch.name).includes('进度为承办自报5%'));
  const save=plain(c._buildSaveState({format:'idb',detach:true}));
  await c.fullLoadGame({gameState:save},{source:'referee-order'});
  const u=use(c);A.ok(u.read(order),c.TM.Referee.OrderProgress.view(order).error);reject(u.act(input));
  A.equal(task(c.GM).progress,5);A.equal(task(c.GM).verificationStatus,'pending');
  A.ok(c.TM.ImperialOrders.context(c.GM,ch.name).includes('进度为承办自报5%'));
  console.log('PASS 天启问对面谕韩爌→核对原话→自报进度5%→正式存读→未验收、不重报');
 }finally{B.stop();}
}
(async()=>{if(!process.argv.includes('--live'))tests();if(!process.argv.includes('--tiny'))await live();process.exit(0);})().catch(e=>{console.error((e.stack||String(e)).slice(0,600));process.exit(1);});
