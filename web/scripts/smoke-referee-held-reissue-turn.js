'use strict';
// Drive the native public meeting, actual seal, ordinary return and original
// isolated turn. Fixed speech presentation/roll only; no online model.
const assert=require('node:assert/strict');
const {enter}=require('./lib-referee-rehearsal-storage');
const {tick}=require('./lib-storage-read-deadlines');
const {seal}=require('./smoke-referee-write-governance');
const answer=(text='',calls=[])=>({ok:true,text,assistant:{role:'assistant',text,toolCalls:calls},stop:calls.length?'tool_use':'end_turn'});
const plain=x=>JSON.parse(JSON.stringify(x)),writer='heldReissue';
const holds=g=>g._ccHeldItems||[],pending=g=>g._pendingTinyiTopics||[];
async function setup(official=true){
 const w=await enter({partial:'held-reissue-original'}),{c,game}=w;
 const doc=c.document;
 Object.assign(doc,{createElement:()=>({style:{},setAttribute(){}}),head:{appendChild(){}},body:{appendChild(){}},getElementById(id){return id==='cy-body'?{}:null;},querySelectorAll:()=>[]});
 for(const f of ['tm-data-access.js','tm-edict-outcomes.js','tm-chaoyi.js','tm-chaoyi-changchao-adapter.js',
  'tm-chaoyi-changchao.js','tm-chaoyi-changchao-flows.js','tm-chaoyi-tinyi.js','tm-tinyi-v3-persona.js',
  'tm-tinyi-v3.js','tm-tinyi-v3-edict-personnel.js','tm-tinyi-v3-parties.js','tm-referee-write-civic.js','tm-referee-write-governance.js'])c.load(f);
 const a=game.chars.find(x=>x.id===game.playerCharacterId);
 Object.assign(game.playerInfo,{factionName:'甲国',playerRole:'君主',leaderIsPlayer:true,factionLeader:a.name,characterName:a.name});
 c.P.playerInfo=plain(game.playerInfo);a.location='京师';
 c.CY={open:false};c._ltHerePlace=()=>a.location;c.getRankLevel=()=>3;c._cyGetRank=()=>3;c._cy_jishiAdd=()=>{};
 c.addCYBubble=()=>{};c.addEB=()=>{};c.getTSText=()=> '开成五年正月';
 game.parties=[{id:'held-p1',name:'楚党',factionId:'fa',influence:62,cohesion:54,enemies:['昆党']},{id:'held-p2',name:'昆党',factionId:'fa',influence:65,cohesion:64,enemies:['楚党']}];
 Object.assign(game.chars.find(x=>x.id==='a'),{officialTitle:'学官',party:'楚党'});
 for(const ch of game.chars)if(!ch.location)ch.location='京师';
 c.buildIndices();
 const result=await seal(c,official);
 c.closeChaoyi(); // normal close; no agenda automatically opened after requeue
 assert.equal(c.CY.open,false);
 assert.equal(result.r.status,'blocked');
 assert.equal(!!result.h._publicHeld,official,'only directly opened public meeting yields the authentic origin stamp');
 assert.equal(c._cc2_collectAgendaSources({includeHeld:true}).find(x=>x.title===result.topic)?.ref,'ccHeld');
 return {...w,...result,at:plain(game._courtRecords),words:plain(game.edicts||[]),held:plain(result.h),pact:plain(game.parties)};
}
function judge(w,{offer=false,write=offer,extra=true}={}){
 const {ref,topic,side,c}=w;let queue,previous,serial=0;
 const fact='留中「'+topic+'」重列待议，尚未复议';
 function model(conv,opt){
  if(opt.id==='referee-chronicle'){
   assert.deepEqual(JSON.parse(conv.messages[0].text).rows,[],'procedural transfer is not enactment of the blocked proposal');
   return answer('{"order":[],"style":"annal"}');
  }
  if(!queue){
   const ids=Array.from(conv.messages[0].text.matchAll(/^- (p\/\S+?)「/gm),m=>m[1]);
   const item=ids.find(k=>k.includes('/held-reissue/')),faces=ids.filter(k=>k.includes('/facet/'));
   assert.equal(!!item,offer,'an authentic blocked public decision is not reachable through the referee intake');
   assert.equal(conv.tools.some(s=>s.name===writer),offer);
   assert.equal(faces.length,5);
   const close=matter=>['closeMatter',{matter,account:'本期无事，因本面未见新成实账'},/已结/,false];
   queue=[];
   if(offer){
    const input={matter:item,ref,side,reason:'原案已封驳，另列复核'};
    if(extra)queue.push([writer,input,/先调卷|本案|在办/,true]);
    queue.push(['inspectMatter',{matter:item},/公议封驳.*仍|公议封驳.*尚在留中/s,false]);
    if(extra)queue.push([writer,{...input,ref:'seal_1_123'},/本案|本件/,true],close(faces.shift()));
    queue.push([writer,input,write?/已落.*重列待议，尚未复议/s:/未落|不符|中断/,!write]);
    if(write){
     if(extra)queue.push([writer,input,/重办|本案|凭据/,true],
      ['closeMatter',{matter:item,account:'已经复议通过并颁行'},/原.*回执|待议/,true]);
     queue.push(['closeMatter',{matter:item,account:fact},/已结/,false]);
    }else queue.push(['deferMatter',{matter:item,reason:'移案不成，仍留原议'},/留案/,false]);
   }
   queue.push(...faces.map(close));
  }else if(conv.messages.at(-1).role==='tool'){
   const res=conv.messages.at(-1).results[0];
   assert.equal(res.name,previous[0]);assert.match(res.content,previous[2]);assert.equal(!!res.isError,previous[3],res.content);
   if(res.name===writer&&!res.isError)assert.equal(c.CY.open,false);
  }
  previous=queue.shift();
  return previous?answer('',[{name:previous[0],input:previous[1],id:'held-reissue-'+(++serial)}]):answer('旧封驳保持原效力，仅在有实账时改待议。');
 }
 w.hook((...args)=>{try{return model(...args);}catch(e){console.error(e.stack);throw e;}});
}
function fact(w,g,turn,moved,queue=[]){
 assert.equal(g.turn,turn);assert.equal(w.c.TM.SimTime.now(g),(turn-1)*30);
 assert.deepEqual(plain(g._courtRecords),w.at);
 assert.deepEqual(plain(g.edicts||[]),w.words);
 assert.deepEqual(plain(g.parties),w.pact);
 const old=holds(g).filter(x=>x.meta?.sealedEdict?.id===w.ref);
 assert.equal(old.length,moved?0:1);
 if(!moved)assert.deepEqual(plain(old[0]),w.held);
 assert.deepEqual(plain(pending(g)),moved?[...queue,{
  topic:w.topic,isReissue:true,reissuePayload:{topic:w.topic,isReissue:true,previousSealStatus:'blocked',
   reissuedFromTurn:1,reissuedCount:1,chaoyiTrackId:w.r.chaoyiTrackId,sourceCourtId:w.ref},reissuedCount:1,source:'referee'
 }]:queue);
 if(moved){
  const t=g._edictTracker.find(t=>t.id===w.h._publicHeld.tracker);
  assert(t);assert.equal(t.status,'pending');assert.equal(t.progressPercent,0);
  assert((t.outcomes||[]).every(r=>r.status==='pending'&&!(r.effects||[]).length),'requeue preserves old policy execution truth');
 }
 assert(!g._courtResolutions?.length);assert.equal(g.letters?.length||0,0);
 assert.doesNotMatch(JSON.stringify(g.shijiHistory),/复核京畿乡学账|复议通过/);
}
async function first(w){
 judge(w);assert.equal((await w.B.run(w.B.request().ticket)).state,'committed',w.errors.join('\n'));fact(w,w.game,2,false);
}
(async()=>{
 const w=await setup();await first(w);judge(w,{offer:true});
 assert.equal((await w.B.run(w.B.request().ticket)).state,'committed',w.errors.join('\n'));
 fact(w,w.game,3,true);assert.equal(w.c._cc2_collectAgendaSources({includeHeld:true}).find(x=>x.title===w.topic)?.ref,'pendingTinyi');
 for(const slot of ['autosave','slot_0'])fact(w,(await w.db.api.load(slot)).gameState.GM,3,true);
 judge(w);
 assert.equal((await w.B.run(w.B.request().ticket)).state,'committed',w.errors.join('\n'));
 fact(w,w.game,4,true);assert.equal(w.online(),0);
 const unwitnessed=await setup(false);await first(unwitnessed);judge(unwitnessed);
 assert.equal((await unwitnessed.B.run(unwitnessed.B.request().ticket)).state,'committed',unwitnessed.errors.join('\n'));
 fact(unwitnessed,unwitnessed.game,3,false);assert.equal(unwitnessed.online(),0);
 for(const mode of ['covered','duplicate','posted']){
  const x=await setup();await first(x);let expected=[];
  if(mode==='covered'){x.r.hidden=true;x.at=plain(x.game._courtRecords);}
  if(mode==='duplicate')x.game._pendingTinyiTopics=expected=[{topic:x.topic,source:'different case'}];
  if(mode==='posted'){
   const t=x.game._edictTracker.find(t=>t.id===x.h._publicHeld.tracker);
   x.c.load('tm-tax-policy.js');x.c.load('tm-imperial-orders.js');
   x.c.TM.EdictOutcomes.receive(x.game,{edict_feedback:[{edictId:t.id,feedback:'已经筹办，尚未核毕',progressPercent:20,status:'executing',assignee:'甲代表'}]},[],x.game.turn,[]);
  }
  judge(x);
  assert.equal((await x.B.run(x.B.request().ticket)).state,'committed',x.errors.join('\n'));
  fact(x,x.game,3,false,expected);assert.equal(x.online(),0);
 }
 const faulty=await setup();await first(faulty);judge(faulty,{offer:true,write:false,extra:false});
 const native=faulty.c._ty3_queueReissue;
 faulty.c._ty3_queueReissue=(...a)=>{native(...a);throw Error('旧章入册中断');};
 assert.equal((await faulty.B.run(faulty.B.request().ticket)).state,'committed',faulty.errors.join('\n'));
 fact(faulty,faulty.game,3,false);
 const x=await setup();await first(x);judge(x,{offer:true,extra:false});
 const disk=[...x.worldBooks.backings.values()][0];disk.options.holdWrites=true;
 const waiting=()=>disk.transactions.find(t=>t.mode==='readwrite'&&!t.aborted&&!t.finished);
 const run=x.B.run(x.B.request().ticket);await tick();assert(waiting());waiting().complete();await tick();
 assert(waiting(),'original dual-slot save attempt');assert.equal(pending(x.game).length,1);waiting().abort();await tick();
 assert.equal((await run).state,'rolled-back',x.errors.join('\n'));fact(x,x.game,2,false);
 for(const slot of ['autosave','slot_0'])fact(x,(await x.db.api.load(slot)).gameState.GM,2,false);
 assert.equal(x.online(),0);
 console.log('PASS native public blocked seal -> matching referee case -> existing review queue -> normal agenda, save/abort and no false approval');
})().catch(e=>{console.error(e.stack);process.exitCode=1;});
