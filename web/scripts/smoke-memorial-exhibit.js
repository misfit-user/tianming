#!/usr/bin/env node
'use strict';
// Run the same paper reader the game uses, including the named-seat and original opening-document checks.
const assert = require('node:assert/strict');
const fs=require('node:fs'), path=require('node:path'), vm=require('node:vm');
const json=JSON.stringify;
function load() {
  const head={id:'head',name:'在位者',factionId:'court',faction:'朝廷',alive:true,isPlayer:true};
  const chars=[head,...['呈文人','来帖人','他人'].map((name,i)=>({id:'n'+i,name,factionId:'court',faction:'朝廷',alive:true}))];
  const ordinary={id:'initial',from:'呈文人',to:'在位者',title:'请复核',content:'仍待复核。',status:'pending',turn:1};
  const g={sid:'scenario',turn:1,running:true,_campaignId:'run-a',_timelineId:'line-a',playerCharacterId:head.id,
    playerInfo:{characterId:head.id,factionId:'court'},facs:[{id:'court',name:'朝廷',isPlayer:true,leaderId:head.id,leader:head.name}],
    chars,memorials:[{...ordinary,_sid:'scenario'}],wenduiTarget:'呈文人'};
  const author=chars[1],note=chars[2],item=g.memorials[0];
  const ctx={GM:g,P:{conf:{},scenarios:[{id:g.sid,memorials:[ordinary]}],ai:{key:'mock'}},document:{getElementById:()=>ctx.modal},modal:{},
    _wdSessionEpoch:1,_wdTargetEpoch:1,_wdScreenEpoch:1,_tmLoadGen:0,_wenduiMode:'formal',_wdConfronters:[],
    _wdCanDirectAudience:ch=>ch.alive&&!ch.away,findCharByName:name=>g.chars.find(c=>c.name===name),TextEncoder,console};
  ctx.window=ctx;vm.createContext(ctx);
  for (const mod of ['tm-memorials','tm-office-holder-state','tm-seat','tm-political-actions','tm-memorial-exhibit']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname,'..',mod+'.js'),'utf8'),ctx,{filename:mod});
  }
  const service=ctx.TM.MemorialExhibit;
  let live=true;
  const offer=()=>service.offer(item,{id:item.id,from:item.from,body:item.content,title:item.title,status:item.status},()=>live);
  return {g,author,note,item,ctx,ordinary,service,offer,drop(){live=false;}};
}
function ledger() {
  const t=load(),{g,item,author,note}=t;
  const id='officer-submission:2:n0',action='court-note:2:30:1:n1',key='daily-message:20',planId='plan:'+action;
  g.turn=2;delete item._sid;
  Object.assign(item,{id:'p',_npcAutonomous:true,_actionId:id,turn:2,createdTurn:2,presenter:author.name,
    author:author.name,fromId:author.id,reviewed:false,status:'pending_review',type:'政务',subtype:'公疏',reply:''});
  const post={id:key,action,by:note.id,to:author.id,route:'local',where:'place',reply:''};
  const paper={by:author.id,id:item.id,action:id,attach:[key]};
  const hearing='a'.repeat(64);
  const letters=[{by:note.id,name:note.name,post,request:'b'.repeat(64)}];
  const docs=[{by:author.id,name:author.name,paper,request:'c'.repeat(64)}];
  const st=g._npcActionState={version:2,courtHearings:{rows:[{hash:hearing}]},receipts:{},
    courtLobby:{version:1,waves:[letters,docs].map((events,i)=>({term:['head',0,2,30],through:1,number:i+1,events,hearing}))}};
  const op={kind:'memorial',id:item.id},reply='收到后仍请复核。';
  const submitted={actorId:author.id,actor:author.name,target:'朝廷',outcome:'submitted',operationRefs:[op],schemaVersion:2,turn:2,behaviorType:'petition',actionId:id,phase:'execute'};
  const written={behaviorType:'petition',actorId:author.id,target:'朝廷',content:item.content,intent:item.title,matterRef:{kind:'court_lobby',enclosures:[key]}};
  const signature=st.receipts[json([id,'execute'])]={result:submitted,signature:json(written)};
  g._npcActionLedger=[{characterId:author.id,actor:author.name,actionId:id,phase:'execute',turn:2,action:item.title,intent:item.title,
    result:'submitted',source:'officer-submission',behaviorType:'petition',operationRefs:[op],stateEffects:{executionResult:structuredClone(submitted)}}];
  const ref={id:'daily-delivery:'+key,fromId:note.id,toId:author.id,sourceMessageId:key};
  const step={id:action+':execute',actorId:note.id,actionId:action,phase:'execute',day:30,beforeRevision:0,afterRevision:1};
  const msg={id:key,kind:'court_note',channel:'local',fromId:note.id,toId:author.id,status:'delivered',content:reply,
    sourceId:planId,actionId:action,originLocationId:'place',sentTurn:2,deliveredTurn:2,sentDay:30,deliveryDay:30,deliveredDay:30,deliveryRef:{...ref}};
  const plan={id:planId,actorId:note.id,targetId:author.id,status:'done',createdTurn:2,localActivity:{kind:'court_note',revision:2,createdDay:30,replyTo:''},messages:[msg],steps:[step]};
  g._npcPlans=[plan,{id:'not-filed',messages:[{id:'hidden',content:'另一张未呈的私帖'}]}];
  st.receipts[json([action,'execute'])]={result:{outcome:'submitted',schemaVersion:2,turn:2,actionId:action,phase:'execute',behaviorType:'ordinary_interaction',
    activityKind:'court_note',actor:note.name,actorId:note.id,target:author.name,targetId:author.id,revision:2,planId,deliveryRefs:[ref],
    operationRefs:[{kind:'daily_step',id:step.id,planId}]},signature:json({actorId:note.id,behaviorType:'ordinary_interaction',activityKind:'court_note',targetId:author.id,task:{kind:'court_note',inReplyTo:''},content:reply})};
  author._memory=[{actorId:author.id,sourceId:key+':received',taskId:planId,factStatus:'received_claim',event:'收到来帖人的文书：'+reply,
    sourceRefs:[{kind:'npc_message',id:key,planId,deliveryRefId:ref.id,actionId:action}]}];
  return {...t,msg,plan,post,paper,st,ref,submitted,written,signature};
}
{
  const t=load(),b=json(t.g),papers=t.offer().bind(t.author.name);
  assert.equal(papers.read()[0].原文,t.item.content);
  assert.equal(t.service.take(papers.select([0]))[0].署名,t.author.name);
  assert.equal(json(t.g),b);
  t.ordinary.content='换了原折。';
  assert.equal(t.offer(),null);
}
{
  const t=ledger(),b=json(t.g),s=t.offer(),p=s.bind(t.author.name);
  const items=p.read();assert.equal(items.length,2);
  assert.equal(items[1].原文,t.msg.content);assert(!json(items).includes('另一张未呈的私帖'));
  items[1].原文='自行填字';
  assert.equal(p.select([]),null);assert.equal(p.select([0,0]),null);assert.equal(p.select(Array(1)),null);assert.equal(p.select([2]),null);
  assert.equal(t.service.take({}),null);
  const token=p.select([1]),got=t.service.take(token);
  assert.equal(got.length,1);assert.equal(got[0].原文,t.msg.content);
  assert.equal(t.service.take(token),null);
  assert.equal(json(t.g),b);
  assert.equal(s.bind('他人'),null);
  t.g.wenduiTarget=t.note.name;assert.equal(p.read(),null);
  const writer=t.offer().bind(t.note.name);
  assert.equal(writer.read().length,1);assert.equal(writer.read()[0].原文,t.msg.content);
  assert.equal(writer.select([1]),null);
  assert.equal(t.service.take(writer.select([0]))[0].收帖人,t.author.name);
}
{
  const t=ledger();
  t.g._npcActionState.courtLobby.waves=[];
  delete t.written.matterRef;t.signature.signature=json(t.written);
  assert.equal(t.offer().bind(t.author.name).read().length,1);
  delete t.item.fromId;assert.equal(t.offer(),null);
}
{
  const t=ledger(),o=t.offer(),p=o.bind(t.author.name);
  t.note._travelTo='外地';
  assert.equal(o.roster().includes(t.note.name),false);
  assert.equal(p.read()[1].原文,t.msg.content);
}
const bad=[
 t=>t.author._exiled=true,t=>t.author.exiled=true,t=>t.author._retired=true,t=>t.author._fled=true,
 t=>t.author._captured=true,t=>t.author._travelTo='外地',t=>t.author._enRouteToOffice=true,t=>t.author.inTransit=true,
 t=>t.author._traveling=true,t=>t.author._mourning=true,t=>t.author.health=10,
 t=>t.g._campaignId='another',t=>t.g._timelineId='other',t=>t.g.turn++,t=>t.ctx._tmLoadGen++,t=>t.ctx._wdTargetEpoch++,
 t=>t.ctx._wdSessionEpoch++,t=>t.ctx._wdScreenEpoch++,t=>t.ctx._wdConfronters.push('旁人'),t=>t.g.wenduiTarget='他人',
 t=>t.ctx.findCharByName=()=>t.note,t=>t.g.turn=NaN,t=>t.item._sid='scenario',t=>t.ctx.modal={},t=>t.ctx.GM={...t.g},t=>t.g.playerCharacterId='n2',t=>t.g.chars.push({...t.note}),
 t=>t.g._successionEvent={turn:2},t=>t.g.busy=true,t=>t.g._loadHydrationPending=true,t=>t.drop(),
 t=>t.g.memorials.push({...t.item}),t=>t.g.memorials[0]={...t.item},t=>t.item.content='已改',t=>t.item.subtype='密报',
 t=>t.item.private=true,t=>t.item._hidden=true,t=>t.item.toId='n1',t=>t.item.fromId='n2',t=>t.item.replied=true,
 t=>t.item.status='approved',t=>t.item.reply='另议',t=>t.note.factionId='foreign',t=>t.author.away=true,
 t=>t.st.courtHearings.rows[0].hash='changed',t=>t.st.courtLobby.waves.reverse(),t=>t.paper.attach.push(t.msg.id),
 t=>t.paper.attach[0]='hidden',t=>t.msg.deliveredTurn=3,t=>t.msg.content='不是真件。',t=>t.msg.status='in_transit',
 t=>t.post.to='n2',t=>t.ref.toId='n2',t=>t.plan.steps[0].phase='plan',t=>t.g._npcPlans.push(t.plan),
 t=>t.author._memory=[],t=>t.author._memory[0].factStatus='claim',t=>t.signature.signature='bad',
 t=>t.submitted.turn=3,t=>t.g._npcActionLedger[0].stateEffects.executionResult=null,t=>t.ctx.P.ai.key=''
];
for(const mutate of bad) {
  const t=ledger(),p=t.offer().bind(t.author.name),token=p.select([0,1]);assert(token);
  mutate(t);
  assert.equal(t.service.take(token),null,String(mutate));
  assert.equal(t.service.take(token),null);
}
console.log('PASS memorial-exhibit: named opening, ordinary receipt, posted attachment, two perspectives, '+bad.length+' invalidations.');
async function checkSatchel() {
  const t=ledger(),show=name=>t.service.satchel(name,()=>true);
  const first=await show(t.author.name);
  assert.deepEqual(Array.from(first.read(),x=>x.kind),['原折','随疏原帖']);
  assert(!json(first.read()).includes('未呈的私帖'));
  assert.equal(t.service.take(first.select([1]))[0].原文,t.msg.content);
  const ticket=first.select([0,1]);
  t.g.wenduiTarget='他人';
  assert.equal(t.service.take(ticket),null);
  const third=await show('他人');
  assert.equal(t.service.take(third.select([0]))[0].原文,t.item.content);
  assert.equal(third.select([1]),null);
  assert.equal(third.select([0,1]),null);
  t.g.wenduiTarget=t.note.name;
  const writer=await show(t.note.name);
  assert.equal(t.service.take(writer.select([1]))[0].署名,t.note.name);
  const changed=writer.select([1]);
  t.msg.content='来路已变';
  assert.equal(t.service.take(changed),null);
  assert.equal((await show(t.note.name)).read().length,0);
  console.log('PASS satchel: public memorial, separate enclosure and receiver, stale and off-seat evidence.');
}
checkSatchel().catch(e=>{console.error(e);process.exitCode=1;});
