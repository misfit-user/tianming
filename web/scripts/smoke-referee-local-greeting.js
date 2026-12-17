'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {dailyFixture}=require('./lib-npc-daily-fixture');
function world(receive=true) {
  const c=dailyFixture();
  const original=c.add('initial','旧视角',{isPlayer:true});
  const sender=c.add('sender','邻里友人'),me=c.add('me','白身受书者'),other=c.add('other','旁人');
  Object.assign(c.GM,{playerCharacterId:original.id,playerInfo:{characterId:original.id,characterName:original.name},
    _campaignId:'local-greeting-fixture',_timelineId:'tml_local_greeting_fixture'});
  c._$=()=>null;c.toast=()=>{};
  for(const f of ['tm-indices.js','tm-player-possess.js','tm-hongyan-office.js','tm-npc-local-ai.js']) c.load(f);
  assert(c.TM.Player.possess(me.id).ok,'authentic current commoner role');
  const D=c.TM.NPC.DailyActivities;
  const s=fs.readFileSync(path.join(__dirname,'../ui/adapter/letters.js'),'utf8')
    .replace(/^import .*$/gm,'').replace(/^export /gm,'');
  const L=vm.runInContext('(()=>{'+s+'\nreturn {letter,offerLocalGreeting,replyLocalGreeting,nearbyGreetingBudget,nearbyGreetings,offerOpeningGreetings,offerNearbyGreeting,startNearbyGreeting,sentGreetings,readGreetingAnswer,offerGreetingWithdrawal,withdrawGreeting,contacts,person,thread,inbox,intercepted,routeAlerts,markRead,markAllRead,pendingGreetingLetter,agents,act,reach,types,typeLabel,ciphers,URGENCY,SEND_MODES,draft,setDraft};})()',c);
  if(!receive)return {c,D,L,sender,me,other};
  const req=D.submitNPC(sender,{actionId:'greeting-probe',activityKind:'greeting',targetId:me.id});
  assert.equal(req.outcome,'submitted',req.reason);
  const plan=()=>D.get(req.planId),msgId=plan().messages[0].id;
  const msg=()=>plan().messages.find(x=>x.id===msgId),raw=()=>c.GM.letters.find(x=>x.id===msgId);
  const letter=()=>L.letter(msgId),offer=()=>L.offerLocalGreeting(msgId,letter());
  assert.equal(letter(),null,'the ordinary recipient has no view or choice before original arrival');
  c.deliver();
  return {c,D,L,plan,msg,raw,letter,offer,sender,me,other};
}

for(const choice of ['warm','brief','reject']) {
  const {c,L,plan,letter,offer}=world();
  const before=JSON.stringify(c.GM);
  assert(letter()?.localGreeting,JSON.stringify(plan()));
  assert(offer());
  assert.equal(JSON.stringify(c.GM),before,'only a human choice can write, not a surface read');
  assert.equal(letter().can.reply,false,'the old free-text letter reply was not enabled');
  const ticket=offer();
  assert(L.replyLocalGreeting(ticket,choice),choice);
  const sent=plan().messages.find(m=>m.kind==='response');
  assert(sent&&sent.data.response===choice&&sent.fromId==='me'&&sent.toId==='sender');
  assert(!L.replyLocalGreeting(ticket,choice),'one click cannot send a second answer');
  c.GM=JSON.parse(JSON.stringify(c.GM));
  assert(!offer(),'a readback cannot revive the unanswered choice');
  assert.equal(plan().messages.filter(m=>m.kind==='response').length,1);
  c.deliver();
  assert.equal(plan().status,choice==='reject'?'rejected':'done');
  assert.equal(plan().messages.filter(m=>m.kind==='response').length,1);
  assert.equal(c.GM.guoku,undefined);assert.equal(c.GM.facs.length,0);
  assert.equal(c.apiAttempts.length,0);
}
{
  const w=world(),{c,L,offer,letter,msg,raw,plan}=w;
  const start=JSON.stringify(c.GM);
  for(const deny of [
    ()=>raw().from='旁人',
    ()=>c.GM.chars.find(x=>x.id==='other').name=raw().from,
    ()=>msg().deliveryRef.toId='other',
    ()=>msg().status='in_transit',
    ()=>raw().content='不同于原话',
    ()=>plan().knowledge.me.lastMessageId='wrong',
    ()=>c.GM.letters.push({...raw()}),
    ()=>c.GM._npcPlans.push({...plan()}),
    ()=>plan().localActivity.kind='assistance',
    ()=>c.GM._endTurnCommitPending=true,
  ]) {
    c.GM=JSON.parse(start);deny();
    const damaged=JSON.stringify(c.GM);
    assert(!letter()?.localGreeting);assert(!offer());assert.equal(JSON.stringify(c.GM),damaged);
  }
  for(const invalidate of [
    ()=>c.GM=JSON.parse(start),
    ()=>{const text='同时改了纸面';msg().content=raw().content=text;},
    ()=>c.GM._timelineId='tml_other',
    ()=>c._tmLoadGen=4,
    ()=>c.GM.turn++,
    ()=>assert(c.TM.Player.possess('other').ok),
  ]) {
    c.GM=JSON.parse(start);delete c._tmLoadGen;
    const ticket=offer();
    assert(ticket);
    invalidate();
    const current=JSON.stringify(c.GM);
    assert(!L.replyLocalGreeting(ticket,'warm'));
    assert.equal(JSON.stringify(c.GM),current,'stale lease cannot consume or create a daily interaction');
  }
  assert.equal(c.apiAttempts.length,0);
}
{
  // A creator-supplied relation is left untouched by the original dispatcher.
  // Only corroborated ordinary greetings may make use of this extra evidence.
  const {c,D,L,sender,me}=world(false),g=c.GM;
  me.sid=sender.sid=g.sid;sender.publicIdentity=false;
  me.relations={[sender.name]:{affinity:71}};
  const link={sid:g.sid,id:'paired-opening',from:me.name,to:sender.name,fromId:me.id,toId:sender.id};
  const book={id:g.sid,characters:[me,sender].map(x=>JSON.parse(JSON.stringify(x))),relations:[link]};
  c.P.scenarios=[book];c.P.characters=JSON.parse(JSON.stringify(book.characters));c.P.relations=[{...link}];
  c.TMOfficialScenarioLoader={isUnmodifiedOfficial:x=>x===book};
  const pick=()=>L.nearbyGreetings().find(x=>x.id===sender.id);
  const before=JSON.stringify([g,c.P]);
  assert(pick(),'a prewritten relation corroborated by the same registered directed pair can be greeted');
  assert(!D.knows(me,sender,g));assert(!D.knownIds(me,g).has(sender.id));
  assert.equal(JSON.stringify([g,c.P]),before);
  const rel=me.relations[sender.name];
  for(const [obj,k,bad] of [[rel,'known',false],[rel,'characterId','wrong'],[rel,'private',true],
    [link,'fromId','wrong'],[link,'toId','wrong'],[link,'knownTo',[]],[link,'from',sender.name],
    [c.P.relations[0],'id','wrong'],[c.P.relations[0],'toId','wrong'],[c.P.relations[0],'hidden',true],
    [book.characters[0].relations[sender.name],'secret',true],[book.characters[1],'privateLocation',true],
    [c.P.characters[1],'id','wrong'],[sender,'location','别处'],[sender,'sid','elsewhere'],
    [book,'_officialRef',true],[book,'relations',[link,{...link,id:'dup'}]],[c.P,'scenarios',[book,book]],
    [c.P,'characters',[...c.P.characters,{...sender,id:'other-id'}]],[c.P,'relations',[]]]) {
    const ticket=L.offerNearbyGreeting(pick());assert(ticket);
    const had=Object.hasOwn(obj,k),value=obj[k];obj[k]=bad;
    assert(!pick());assert(!L.startNearbyGreeting(ticket));assert.equal(D.plans().length,0);
    if(had)obj[k]=value;else delete obj[k];
  }
  const privateGoal='此处是官卷角色秘密目标，绝不写入通问';
  for(const row of [sender,c.P.characters[1],book.characters[1]])row.secret=privateGoal;
  assert(pick());assert(!JSON.stringify(pick()).includes(privateGoal));
  for(const bad of [true,'true','secret','篡改原秘密目标']){
    sender.secret=bad;assert(!pick());sender.secret=privateGoal;
  }
  sender.isSecret=true;assert(!pick());delete sender.isSecret;
  // No optional IDs in the top-level declaration is the original Tianqi shape.
  for(const row of [link,c.P.relations[0]]){delete row.fromId;delete row.toId;}
  assert(L.startNearbyGreeting(L.offerNearbyGreeting(pick())));
  assert.equal(D.plans().length,1);assert.equal(D.plans()[0].status,'done');
  assert.equal(L.sentGreetings().length,1);
  assert(!JSON.stringify([D.plans(),L.sentGreetings()]).includes(privateGoal));
  assert.equal(c.apiAttempts.length,0);
}
{
  const {c,D,L,sender,me,other}=world(false);
  const unknown=c.add('unknown','不认识',{publicIdentity:false});
  const byRelation=c.add('neighbour','熟邻',{publicIdentity:false});
  me.relations={'熟邻':{characterId:byRelation.id,known:true,_fromScenario:true}};
  c.add('afar','在外地',{location:'别处'});
  c.add('moving','在途中',{_travelTo:'别处'});
  c.add('hidden','未公开行止',{privateLocation:true});
  c.add('secret','私下人物',{publicIdentity:true,visibility:'private'});
  c.add('duplicate-1','重名');c.add('duplicate-2','重名');
  const readOnly=JSON.stringify(c.GM);
  const offer=(id=sender.id)=>L.offerNearbyGreeting(L.nearbyGreetings().find(x=>x.id===id));
  assert.deepEqual(Array.from(L.nearbyGreetings(),x=>x.id).sort(),['initial','neighbour','other','sender']);
  assert(!offer(unknown.id));
  assert.equal(JSON.stringify(c.GM),readOnly,'opening the actual list never initializes/writes the local ledger');
  for(const change of [
    ()=>{sender.location='别处';return()=>sender.location='城内';},
    ()=>{sender._captured=true;return()=>delete sender._captured;},
    ()=>{sender.name='另称';return()=>sender.name='邻里友人';},
    ()=>{me.mentorId=sender.id;return()=>delete me.mentorId;},
    ()=>{sender.private=true;return()=>delete sender.private;},
    ()=>{c.GM._endTurnBusy=true;return()=>delete c.GM._endTurnBusy;},
    ()=>{c.GM.turn++;return()=>c.GM.turn--;},
    ()=>{const p=c.P;c.P={...p};return()=>{c.P=p;};},
    ()=>{c.TM.Referee={Rehearsal:{partition:()=>true}};return()=>delete c.TM.Referee;},
    ()=>{assert(c.TM.Player.possess(other.id).ok);return()=>assert(c.TM.Player.possess(me.id).ok);},
  ]){
    const ticket=offer();assert(ticket);
    const restore=change(),before=JSON.stringify(c.GM);
    assert(!L.startNearbyGreeting(ticket));
    assert.equal(JSON.stringify(c.GM),before);
    restore();
  }
  const ticket=offer(),double=offer();assert(ticket&&double);
  assert(L.startNearbyGreeting(ticket),'real human local request');
  assert(!L.startNearbyGreeting(ticket));assert(!L.startNearbyGreeting(double));
  assert(!offer(),'real original cooldown after sending');
  const plans=D.plans().filter(p=>p.actorId===me.id&&p.targetId===sender.id);
  assert.equal(plans.length,1);
  const p=plans[0],request=p.messages.find(m=>m.kind==='request'),response=p.messages.find(m=>m.kind==='response');
  assert.equal(p.status,'done','actual LocalAI chooses and delivers a response without a model');
  assert.equal(ticket.text,request.content);
  assert.equal(L.nearbyGreetingBudget().reason,'starts');
  assert.equal(request.status,'delivered');assert.equal(response.status,'delivered');
  assert.equal(response.fromId,sender.id);assert.equal(response.toId,me.id);
  assert.equal(L.letter(response.id).from,sender.name);
  assert.equal(c.GM.turn,1);
  c.GM=JSON.parse(JSON.stringify(c.GM));
  assert(!offer(),'round-trip cannot create another request within the original cooldown');
  assert.equal(c.apiAttempts.length,0);
}
{
  const {c,D,L,me}=world(false);
  assert.equal(L.nearbyGreetingBudget().remaining,D.config.dailyStarts);
  me._travelTo='别处';assert.equal(L.nearbyGreetingBudget().reason,'location');
  delete me._travelTo;
  assert(D.migrate().ok);
  for(let i=0;i<D.config.dailySteps;i++) assert(D.spend(me,false));
  const spent=JSON.stringify(c.GM);
  assert.equal(L.nearbyGreetingBudget().reason,'steps');
  assert(!L.nearbyGreetings().length);assert.equal(JSON.stringify(c.GM),spent);
  c.GM.busy=true;assert.equal(L.nearbyGreetingBudget().reason,'unavailable');
  c.GM.busy=false;c.GM.turn++;
  assert.equal(L.nearbyGreetingBudget().remaining,D.config.dailyStarts);
  assert(L.nearbyGreetings().length);
}
{
  const {c,L,D,raw,plan,me,msg,offer}=world();
  c.load('tm-chaoyi.js'); // real player location for the ordinary remote-only address book
  const id=raw().id;
  const pending=()=>L.inbox().waiting.filter(v=>v.id===id);
  assert(L.inbox().fresh.some(v=>v.id===id));assert(!pending().length);
  L.markAllRead();
  c.GM.turn++;
  // Neither eight newer read letters nor twelve older-style pending replies
  // should make this same-place sender unreachable after save and reopen.
  const writer=c.add('other-writer','外地来客',{location:'别处'});
  for(let i=0;i<20;i++) c.GM.letters.push({id:'old-'+i,fromId:writer.id,toId:me.id,from:writer.name,to:me.name,
    content:'普通信函'+i,sentTurn:c.GM.turn,deliveryTurn:c.GM.turn,status:'returned',letterType:'personal',
    _npcInitiated:true,_replyExpected:i>=8,_playerRead:true});
  c.GM=JSON.parse(JSON.stringify(c.GM));
  const snapshot=JSON.stringify(c.GM);
  assert.equal(L.inbox().recent.length,8);
  assert(!L.contacts().some(v=>v.name===raw().from));
  assert.equal(pending().length,1,'a read but unanswered local greeting was lost from the inbox');
  assert.equal(L.inbox().waiting.length,13);
  assert.equal(pending()[0].can.reply,false,'never a free-text reply');
  assert(!L.inbox().fresh.length);
  assert(!L.inbox(null,{skipLocalGreetings:true}).waiting.some(v=>v.id===id));
  assert.equal(JSON.stringify(c.GM),snapshot,'listing had no side effects');
  const row=pending()[0];
  assert(L.pendingGreetingLetter(row)?.localGreeting);
  assert(!L.pendingGreetingLetter({...row}));
  msg().deliveryRef.sourceMessageId='not-delivered';
  assert(!pending().length);assert(!offer());assert(!L.pendingGreetingLetter(row));
  c.GM=JSON.parse(snapshot);
  assert(!L.pendingGreetingLetter(row),'same letter number in reloaded state does not revive an old row');
  const replaced=pending()[0];
  msg().content=raw().content='同号另文';
  assert(!L.pendingGreetingLetter(replaced));
  c.GM=JSON.parse(snapshot);plan().messages.push(null);
  assert(!pending().length);assert(!offer());
  c.GM=JSON.parse(snapshot);
  c.GM.turn+=D.config.timeoutDays;
  c.deliver();
  assert.equal(plan().status,'expired');assert(!pending().length);
  c.GM=JSON.parse(snapshot);
  assert(L.replyLocalGreeting(offer(),'brief'));
  assert.equal(pending().length,0);assert.equal(L.inbox().waiting.length,12);
  assert.equal(c.apiAttempts.length,0);
}
// Restraint invalidates the new ordinary choice, not the original private paper.
for(const restrain of [
  (g,me)=>me._imprisoned=true,(g,me)=>me.imprisoned=true,
  (g,me)=>me._captured=true,(g,me)=>me.status='captured',
  (g,me)=>me._status='imprisoned',(g,me)=>{me._status='active';me.status='imprisoned';},
  (g,me)=>me.presenceState='被俘在外',(g,me)=>g._playerCaptive={characterId:me.id},
]) {
  const {c,D,L,me,plan,offer,letter}=world();
  const held=offer();assert(held);
  restrain(c.GM,me);
  const baseline=JSON.stringify(c.GM),steps=D.budget(me).steps;
  assert(!!letter(),'old received paper remains readable');
  assert(!letter().localGreeting);assert(!offer());
  assert(!L.replyLocalGreeting(held,'warm'));
  assert.equal(D.budget(me).steps,steps);assert.equal(plan().messages.length,1);
  assert.equal(JSON.stringify(c.GM),baseline);
}
{
  const {c,L,me,offer}=world();
  c.GM._playerCaptive={characterId:'other'};
  assert(offer(),'another player-specific captive record does not restrict this actor');
  c.add('greeting-homonym','　邻里友人');
  assert(!offer(),'an equivalent display name cannot authorise a reply to a different current identity');
}
for(const changes of [
  {isSecret:true},{isPrivate:true},{screened:true},{public:false},{access:'secret'},{accessPolicy:'participants'},
  {audience:'office'},{visibility:'private'},{locationVisibility:'private'},{locationAudience:'secret'},
]) {
  const {c,L,sender}=world(false),offer=()=>L.offerNearbyGreeting({id:sender.id,name:sender.name});
  assert(L.nearbyGreetings().some(x=>x.id===sender.id),'unrestricted control before applying the conflict');
  const ticket=offer();assert(ticket);
  Object.assign(sender,changes);
  const baseline=JSON.stringify(c.GM);
  assert(!L.nearbyGreetings().some(x=>x.id===sender.id));assert(!offer());assert(!L.startNearbyGreeting(ticket));
  assert.equal(JSON.stringify(c.GM),baseline);
}
{
  const {c,L,sender}=world(false);
  const ticket=L.offerNearbyGreeting({id:sender.id,name:sender.name});assert(ticket);
  const alias=c.add('personAlias','   '+sender.name);
  for (const contact of [sender,alias]) {
    assert(!L.nearbyGreetings().some(x=>x.id===contact.id));
    assert(!L.offerNearbyGreeting({id:contact.id,name:contact.name}));
  }
  const baseline=JSON.stringify(c.GM);
  assert(!L.startNearbyGreeting(ticket));assert.equal(JSON.stringify(c.GM),baseline);
}

// Real battle provenance and the original formal release, not a manually cleared flag.
{
  const {c,L,me,sender,offer,letter,plan}=world();
  c.SettlementPipeline={register(){}};c.load('tm-military.js');c.load('tm-captive-court.js');c.load('tm-capital-fall.js');
  c.GM.facs=[{id:'fake-captor',name:'模拟执方'},{id:'fake-defender',name:'模拟本方'}];
  const receiveCapture=(id,outcome='captured')=>c.MilitarySystems.applyBattleResult({
    battleId:id,winnerFactionId:'fake-captor',loserFactionId:'fake-defender',
    commanderFate:{characterId:me.id,name:me.name,outcome},
  },c.GM);
  assert(receiveCapture('fixture-capture').ok);
  assert.equal(me.capturedBy,'fake-captor');assert(me._captured);
  assert(!offer());assert(!L.nearbyGreetings().length);
  c.GM.turn++;
  const release=c.TM.CaptiveCourt.release(c.GM,{name:me.name,how:'escape',by:'模拟执方',to:'城内'},{ch:me});
  assert(release.ok,release.why);assert.equal(me.capturedBy,'fake-captor','the official writer retained the distinct historical field');
  const past=me._captivityHistory.at(-1);
  assert.equal(past.by,'模拟执方');assert.equal(past.fromTurn,1);assert.equal(past.toTurn,2);assert.equal(past.battleId,'fixture-capture');
  assert(letter().localGreeting);assert(L.nearbyGreetings().some(x=>x.id===sender.id));
  past.fromTurn=2;assert(!offer());past.fromTurn=1;
  past.battleCaptorKey='wrong-stable-faction';assert(!offer());past.battleCaptorKey='fake-captor';
  delete past.battleId;assert(!offer(),'legacy vague release without a battle identity is not guessed');
  past.battleId='fixture-capture';
  me._captivityHistory.push({...past});assert(!offer(),'two contradictory proofs for the same battle fail closed');me._captivityHistory.pop();
  c.GM.turn++;
  const city=c.TM.CapitalFall.applyOutcome(c.GM,{by:'模拟另方',regionName:'城内'},{fate:'captured'});
  assert.equal(city.fate,'captured');assert(me._captured);assert(!offer());
  const rescue=c.TM.CaptiveCourt.release(c.GM,{name:me.name,how:'rescue',by:'模拟另方',to:'城内'},{ch:me});
  assert(rescue.ok,rescue.why);
  assert.equal(me._captivityHistory.at(-1).fromTurn,null);
  assert.equal(me._captivityHistory.at(-1).by,'模拟另方');
  assert.equal(me._captivityHistory.at(-1).battleId,undefined,'independent city custody never receives an old battlefield ID');
  assert.equal(me.capturedBy,'fake-captor');
  const ready=offer();assert(ready,'a real second release can be newer than the corroborated military entry');
  assert(receiveCapture('fixture-capture-again').ok);
  assert(!L.replyLocalGreeting(ready,'warm'),'past release cannot mask a new capture');
  assert.equal(plan().messages.length,1);
  const again=c.TM.CaptiveCourt.release(c.GM,{name:me.name,how:'escape',by:'模拟执方',to:'城内'},{ch:me});
  assert(again.ok,again.why);
  c.GM.turn++;
  assert(receiveCapture('fixture-later-survived','survived').ok);
  assert.equal(me._battleFate,'survived');
  assert.equal(me.capturedBy,'fake-captor','the next authentic battle does not erase the old annotation');
  assert(L.nearbyGreetings().some(x=>x.id===sender.id));assert(offer());
  const after=offer();
  me.imprisoned=true;assert(!L.replyLocalGreeting(after,'warm'));delete me.imprisoned;
  assert.equal(plan().messages.length,1);
  assert(L.replyLocalGreeting(offer(),'warm'),'the legitimate formally returned player can answer after a later non-captive battle');
  assert.equal(plan().messages.filter(m=>m.kind==='response').length,1);
}
function contractualBattle(c,me) {
  c.initDataListeners=()=>{}; // No browser document/event registry in this fixture.
  c.SettlementPipeline={register(){}};c.load('tm-military.js');c.load('tm-battle-contract.js');c.load('tm-captive-court.js');
  c.GM.facs=[{id:'same-captor',name:'同执方'},{id:'defender',name:'本方'}];
  c.GM.armies=['a1','d1','a2','d2'].map(id=>({id,name:id,faction:id[0]==='a'?'同执方':'本方',soldiers:300,morale:65,
    ...(id[0]==='d'?{commander:me.name,commanderId:me.id}:{})}));
  return (battleId,pair)=>{
    const battle={battleId,winnerFactionId:'same-captor',loserFactionId:'defender',
      attackerArmyId:'a'+pair,defenderArmyId:'d'+pair,casualties:{attacker:0,defender:0},
      commanderFate:{characterId:me.id,name:me.name,outcome:'captured'}};
    assert(c.MilitarySystems.validateBattleResult(battle,c.GM).ok);
    const row=c.MilitarySystems.consumeBattleResults({battleResults:[battle]},c.GM);
    assert.equal(row.accepted.length,1);assert.equal(row.rejected.length,0);
    assert(row.accepted[0].receipt.ok && !row.accepted[0].receipt.duplicate);
  };
}
{
  const {c,L,me,other,offer}=world();
  const capture=contractualBattle(c,me),key='battle-owner-round-1';
  capture(key,1);
  assert(c.TM.CaptiveCourt.release(c.GM,{name:me.name,how:'escape',by:'同执方',to:'城内'},{ch:me}).ok);
  const actualTick=c.GM.turn;assert(offer());
  assert(c.TM.Player.possess(other.id).ok);
  const prior=L.offerNearbyGreeting({id:me.id,name:me.name});assert(prior);
  capture(key+' ',2);assert.equal(c.GM.turn,actualTick);
  assert.equal(me._captured,undefined,'old NPC military branch does not install a player custody flag');
  assert.equal(me._battleCapture.battleId,key+' ');
  assert.deepEqual(Array.from(c.GM.battleHistory,x=>x.battleId),[key,key+' ']);
  assert(!L.nearbyGreetings().some(x=>x.id===me.id),'distinct same-day re-capture denied');
  const before=JSON.stringify(c.GM);
  assert(!L.offerNearbyGreeting({id:me.id,name:me.name}));assert(!L.startNearbyGreeting(prior));
  assert.equal(JSON.stringify(c.GM),before);
  assert(c.TM.Player.possess(me.id).ok);
  assert(!offer(),'re-possessing a re-captured NPC cannot revive the old release');
}
{
  const {c,L,me,offer}=world();
  const capture=contractualBattle(c,me),key='same-id-different-turn';
  c.load('tm-faction-membership.js');
  for(const pair of [1,2]){
    capture(key,pair);assert(!offer());
    const currentName=c.GM.facs.find(f=>f.id==='same-captor').name;
    const receipt=c.TM.CaptiveCourt.release(c.GM,{name:me.name,how:'escape',by:currentName,to:'城内'},{ch:me});
    assert(receipt.ok);assert(offer(),'a previous turn using the same raw id does not hide this verified return');
    const original=me._captivityHistory.at(-1);
    assert.equal(original.by,currentName);assert.equal(original.battleCaptorKey,'same-captor');
    if(pair===1){
      c.TM.FactionMembership.renameFaction('同执方','后来国号');
      assert.equal(c.GM.facs.find(f=>f.id==='same-captor').name,'后来国号');
      assert.equal(original.by,'同执方');
      assert(offer(),'renaming the same faction does not invalidate its original stable release identity');
    }
    c.GM.turn++;
  }
  assert.deepEqual(Array.from(me._captivityHistory,x=>[x.battleId,x.fromTurn]),[[key,1],[key,2]]);
}
// A suspended local worker is ordinary pending work, not an invented success.
for(const terminal of ['answered','declined','undelivered','expired']){
  const {c,D,L,sender,me,other}=world(false);
  const wake=c.TM.NPC.LocalAI.wake;c.TM.NPC.LocalAI.wake=()=>({waiting:true});
  const start=L.offerNearbyGreeting(L.nearbyGreetings().find(x=>x.id===sender.id));
  assert(L.startNearbyGreeting(start));
  const status=()=>L.sentGreetings()[0]?.status,p=D.plans()[0];
  const json=()=>JSON.stringify(c.GM);
  assert.equal(status(),'submitted');
  assert(!L.thread(sender.name).length,'current note did not synthesize a legacy letter');
  if(terminal==='undelivered') {sender.location='别处';c.deliver();}
  else {
    c.deliver();assert.equal(status(),'arrived');
    if(terminal==='answered')wake('response',{planId:p.id,actionId:p.messages[0].actionId});
    if(terminal==='declined') {assert.equal(c.step(sender,p,'respond','reject').outcome,'submitted');c.deliver();}
    if(terminal==='expired') {c.GM.turn=34;c.deliver();}
  }
  const exact=json();assert.equal(status(),terminal);assert.equal(json(),exact);
  c.GM=JSON.parse(exact);assert.equal(status(),terminal,'read after JSON save/load');
  const recovered=D.plans()[0],m=recovered.messages[0],r=c.GM._npcActionState.receipts[JSON.stringify([m.actionId,m.phase])];
  r.result.targetId=other.id;assert.equal(status(),undefined);r.result.targetId=sender.id;
  recovered.messages.push({...m});assert.equal(status(),undefined);recovered.messages.pop();
  if(['answered','declined'].includes(terminal)) {
    const actual=recovered.messages.find(x=>x.kind==='response');
    const projected=c.GM.letters.find(x=>x.id===actual.id), row=L.sentGreetings()[0];
    assert(row.canReadAnswer);
    const before=JSON.stringify(c.GM),paper=L.readGreetingAnswer(row);
    assert.equal(paper?.id,actual.id);assert.equal(paper?.content,actual.content);
    assert.equal(JSON.stringify(c.GM),before,'source lookup is read-only');
    for(const [name,bad] of [['fromId',other.id],['toId',other.id],['npcPlanId','different-plan'],
      ['npcMessageId','wrong-message'],['content','不同于原回书'],['deliveryTurn',99],['status','blocked']]) {
      const good=projected[name];projected[name]=bad;
      assert(!L.readGreetingAnswer(row));assert(!L.sentGreetings()[0].canReadAnswer);projected[name]=good;
    }
    c.GM.letters.push({...projected});
    assert(!L.readGreetingAnswer(row));assert.equal(status(),terminal,'verified delivery is not lost if visual projection conflicts');
    c.GM.letters.pop();
    actual.deliveryRef={...actual.deliveryRef,toId:other.id};assert.equal(status(),'arrived');
    assert(!L.readGreetingAnswer(row));
  } else {assert(!L.sentGreetings()[0].canReadAnswer);assert(!L.readGreetingAnswer(L.sentGreetings()[0]));}
  c.GM.chars.find(x=>x.id===sender.id).private=true;assert.equal(status(),undefined);
  assert(c.TM.Player.possess(other.id).ok);assert.equal(status(),undefined);
  assert.equal(c.apiAttempts.length,0);
}
for(const route of ['pending','undelivered','just-arrived','already-informed']) {
  const {c,D,L,sender,me,other}=world(false);
  c.TM.NPC.LocalAI.wake=()=>({waiting:true});
  assert(L.startNearbyGreeting(L.offerNearbyGreeting(L.nearbyGreetings().find(x=>x.id===sender.id))));
  const plan=()=>D.plans()[0], row=()=>L.sentGreetings()[0], offer=()=>L.offerGreetingWithdrawal(row());
  if(route==='undelivered'){sender.location='别处';c.deliver();}
  if(route==='already-informed'){c.deliver();assert(!offer());continue;}
  assert(row().canWithdraw);const token=offer(),duplicate=offer();assert(token&&duplicate);
  if(route==='just-arrived'){
    c.deliver();assert(!L.withdrawGreeting(token));assert(!offer());
    assert.equal(plan().messages.length,1);assert.equal(plan().status,'awaiting_response');
    continue;
  }
  const away=offer();
  assert(c.TM.Player.possess(other.id).ok);assert(!L.withdrawGreeting(away));
  assert(c.TM.Player.possess(me.id).ok);
  const live=offer();assert(live);
  assert(L.withdrawGreeting(live));
  assert(!L.withdrawGreeting(duplicate)&&!L.withdrawGreeting(live)&&!offer());
  assert.equal(row().status,'withdrawing');
  assert.equal(plan().messages[0].status,'withdrawn');
  assert(plan().messages.every(m=>m.toId!==sender.id || m.status!=='delivered'),'no recipient saw a cancelled request');
  assert.equal(plan().messages.filter(m=>m.kind==='cancel').length,1);
  c.deliver();
  assert.equal(row().status,'withdrawn');
  assert.equal(plan().status,'cancelled');
  c.GM=JSON.parse(JSON.stringify(c.GM));assert.equal(row().status,'withdrawn');assert(!offer());
  assert.equal(c.apiAttempts.length,0);
}
// Genuine delivery into the recipient's original post remains authoritative
// even if a damaged old copy rewinds only the plan, with no details exposed here.
{
  const {c,D,L,sender,me}=world(false);
  c.TM.NPC.LocalAI.wake=()=>({waiting:true});
  assert(L.startNearbyGreeting(L.offerNearbyGreeting(L.nearbyGreetings().find(x=>x.id===sender.id))));
  const before=JSON.parse(JSON.stringify(D.plans()[0]));
  const m=before.messages[0];
  assert(c.TM.Player.possess(sender.id).ok);c.deliver();
  assert(L.letter(m.id)?.localGreeting);
  assert(c.TM.Player.possess(me.id).ok);assert(L.letter(m.id).out,'old route still shows only the sender own text');
  assert(!L.sentGreetings()[0].canWithdraw);
  c.GM._npcPlans=[before];
  const untouched=JSON.stringify(c.GM);
  assert(!L.sentGreetings().length,'inconsistent historical evidence produces no status/withdrawal');
  assert(!L.offerGreetingWithdrawal({id:before.id,name:sender.name,turn:m.sentTurn,day:m.sentDay,status:'submitted'}));
  assert.equal(JSON.stringify(c.GM),untouched);
}
{
  const {c,D,L,sender}=world(false);
  c.TM.NPC.LocalAI.wake=()=>({waiting:true});
  assert(L.startNearbyGreeting(L.offerNearbyGreeting(L.nearbyGreetings().find(x=>x.id===sender.id))));
  sender.location='别处';c.deliver();
  const original=D.plans()[0],view=L.sentGreetings()[0],transport=original.messages[1];
  assert.equal(view.status,'undelivered');
  const ticket=L.offerGreetingWithdrawal(view);assert(ticket);
  original.messages.push({...transport,status:'in_transit',termsVersion:999});
  const unchanged=JSON.stringify(c.GM);
  assert(!L.sentGreetings().length);assert(!L.offerGreetingWithdrawal(view));assert(!L.withdrawGreeting(ticket));
  assert.equal(JSON.stringify(c.GM),unchanged);
  original.messages.pop();
  for(const [field,value] of [['sourceId','other'],['toId',sender.id],['fromId',sender.id],
    ['termsVersion',999],['sentDay',33],['deliveredTurn',0],['sentTurn',7]]) {
    const prior=transport[field];transport[field]=value;
    assert(!L.sentGreetings().length);assert(!L.offerGreetingWithdrawal(view));transport[field]=prior;
  }
  assert.equal(L.sentGreetings()[0].status,'undelivered');
}
async function screen(){
  const {c,L,plan,sender,other,me}=world();
  const events=new Map();
  let borrow=false;
  const el=(tag,props,...children)=>{
    if(!props || typeof props!=='object'||props.tag||Array.isArray(props)){children.unshift(props);props={};}
    const node={tag,props,value:'',dataset:{},style:{},textContent:'',scrollWidth:500,clientWidth:500,
      classList:{toggle(){},add(){},remove(){}},children:[],addEventListener(){},scrollIntoView(){},focus(){},
      contains(x){return node===x||node.children.some(y=>typeof y==='object'&&y.contains?.(x));},
      querySelector(key){return node.children.find(x=>typeof x==='object'&&(x.tag===key||x.tag.split('.')[0]===key))||null;},
      append(...rows){node.children.push(...rows.flat(Infinity).filter(x=>x!=null&&x!==false));}};
    node.append(...children);
    return node;
  };
  Object.assign(c,{h:el,replaceChildren(n,...x){n.children=[];n.append(...x);},bus:{emit(){}},
    num:String,homography:()=>'',faceDot:()=>null,avatar:()=>null,loadFonts:async()=>{},setTimeout(fn){setImmediate(fn);},
    qianzi(_o,opts){return Object.assign(el('picker'),{getValue:()=>opts.value});}});
  c.document.querySelector=()=>null;
  const js=fs.readFileSync(path.join(__dirname,'../ui/screens/letters.js'),'utf8')
    .replace(/^import .*$/gm,'').replace(/^export /gm,'');
  const create=vm.runInContext('(()=>{'+js+'\nreturn createLetters;})()',c);
  const root=el('root');
  const t={reply:'回书',send:'遣使',compose:'拟书',excerpt:'摘录',empty:'无书',intercepted:'截获',hint:'写信',idle:'等信',
    mine:'本位',types:['personal'],dflt:'personal',to:n=>n,theirs:n=>n};
  let configured=false,trial=false;
  const game={letters:L,select:{date:()=>({text:'今日',turn:c.GM.turn}),situation:()=>({player:{},factions:[],contradictions:[]})},
    perspective:()=>({previewing:borrow,name:me.name}),on:(k,f)=>events.set(k,f),
    refereeTrial:{isWorld:()=>trial,worldIdentity:()=>c.GM._campaignId},config:{aiConfig:()=>({configured})},
    clock:{state:()=>c.TM.Clock?.getState(c.GM)||{enabled:true}}};
  const page=create({root,game,study:{onFrame(){},setMemorialPaper(){},setShot(){}},
    profile:()=>({letters:t,desk:'案头',channels:[]})});
  const nodes=n=>n?.tag?[n,...n.children.flatMap(nodes)]:[];
  const nearbyTab=()=>nodes(root).find(n=>n.tag.startsWith('button.lt-tab')&&n.children.includes('近处通问'));
  const toOther=()=>nodes(root).find(n=>n.tag==='button.lt-li.bare'&&nodes(n).some(x=>x.tag==='b'&&x.children.includes(other.name)));
  const button=()=>nodes(root).find(n=>n.tag==='button.slip'&&n.children.includes('简短答复'));
  // Ordinary opening without a model key may enter the nearby list; it must
  // not behave like opening the inbox, which automatically reads a fresh note.
  let dialog,opening,settings=0;
  c.juan=opts=>{
    let done=false;
    dialog={...opts,close(reason){if(!done){done=true;opts.onClosing?.(reason);}}};
    return {closed:Promise.resolve()};
  };
  c.openSettings=()=>settings++;
  const src=fs.readFileSync(path.join(__dirname,'../ui/screens/welcome.js'),'utf8')
    .replace(/^import .*$/gm,'').replace(/^export /gm,'');
  const welcome=vm.runInContext('(()=>{'+src+'\nreturn showWelcome;})()',c);
  const show=async()=>{
    dialog=null;opening=null;
    welcome({game,profile:()=>null,onNearby:current=>{opening=page.open(null,current);}});
    await Promise.resolve();
    const options=dialog;
    const action=options?.actions.find(a=>a.label==='近处通问');
    return action&&(()=>action.onclick(options));
  };
  const original=JSON.stringify(c.GM);
  const first=await show();
  assert(first,'ordinary first turn without a key offers an actual playable entry');
  assert(!JSON.stringify(dialog.content).includes(other.name),'no contact names on the welcome screen');
  dialog.close('dismiss');first();assert(!opening);
  await show();dialog.actions.find(a=>a.label==='开典章').onclick(dialog);assert.equal(settings,1);assert(!opening);
  configured=true;assert(!await show());assert(!dialog);configured=false;
  trial=true;assert(!await show());assert.notEqual(dialog?.title,'密钥未配');trial=false;
  borrow=true;assert(!await show());borrow=false;
  c.GM.turn++;assert(!await show());c.GM.turn--;
  me.location='别处';assert(!await show());me.location='城内';
  const borrowedEntry=await show();
  borrow=true;borrowedEntry();borrow=false;assert(!opening);
  const staleEntry=await show();
  c._tmLoadGen=8;staleEntry();delete c._tmLoadGen;assert(!opening);
  (await show())();
  c._tmLoadGen=9;await opening;delete c._tmLoadGen;
  assert(!page.opened,'new load during fade cannot enter or default to auto-reading the inbox');
  const enter=await show();
  enter();await opening;
  assert(page.opened&&toOther());assert.equal(nearbyTab().props['aria-selected'],'true');
  assert(!button()&&!nodes(root).some(n=>n.tag==='button.slip.go'));
  assert(!nodes(root).some(n=>n.children.includes(t.idle)),'do not ask for a remote correspondent in the nearby list');
  assert.equal(JSON.stringify(c.GM),original,'no read, start, receipt or other world change on the shortcut');
  await page.close();
  opening=null;enter();assert(!opening,'a consumed shortcut cannot be used again');
  await page.open(sender.name);
  const old=button();assert(old,'actual new letter screen offers the authentic local choice');
  borrow=true;events.get('view:changed')();await page.open(sender.name);
  assert(!button());old.props.onclick();assert.equal(plan().messages.length,1);
  borrow=false;events.get('view:changed')();await page.open(sender.name);
  old.props.onclick();assert.equal(plan().messages.length,1,'borrow and return did not revive the button');
  const switched=button();
  assert(c.TM.Player.possess(other.id).ok);events.get('view:changed')();
  switched.props.onclick();assert.equal(plan().messages.length,1);
  assert(c.TM.Player.possess(me.id).ok);events.get('view:changed')();
  await page.open(sender.name);
  const closed=button(), wait=page.close();
  closed.props.onclick();assert.equal(plan().messages.length,1,'close revokes the prior private control synchronously');
  await wait;
  c.load('tm-chaoyi.js');
  const oldLetters=c.GM.letters.slice();
  const author=c.add('remote-issuer','外埠写信人',{location:'别处'});
  for(let i=0;i<20;i++) c.GM.letters.push({id:'mail-'+i,fromId:author.id,toId:me.id,from:author.name,to:me.name,
    content:'旧来信'+i,sentTurn:c.GM.turn,deliveryTurn:c.GM.turn,status:'returned',letterType:'personal',
    _npcInitiated:true,_replyExpected:i>=8,_playerRead:true});
  await page.open();
  const pendingRow=()=>nodes(root).find(n=>n.tag.startsWith('button.lt-li')&&nodes(n).some(x=>x.children.includes('待答通问')));
  assert(pendingRow(),'actual local response can be found after reopening over two full shelves');
  const staleRow=pendingRow();
  borrow=true;events.get('view:changed')();
  assert(!pendingRow());
  borrow=false;events.get('view:changed')();
  staleRow.props.onclick();assert(!button(),'old waiting control cannot reopen the paper after borrowing');
  const beforeAdvance=pendingRow();events.get('game:advanced')();
  beforeAdvance.props.onclick();assert(!button());
  pendingRow().props.onclick();
  assert(button(),'waiting row must open the original answer choices');
  c.GM.letters=oldLetters;
  const fresh=button();
  fresh.props.onclick();fresh.props.onclick();
  assert(!pendingRow(),'submitted response no longer waits for this owner');
  assert.equal(plan().messages.filter(m=>m.kind==='response').length,1);
  assert.equal(plan().messages.find(m=>m.kind==='response').data.response,'brief');
  assert.equal(c.apiAttempts.length,0);
  L.setDraft(other.name,'别替我改自由信稿');
  nearbyTab().props.onclick();
  const stale=toOther();assert(stale);
  events.get('game:advanced')();
  stale.props.onclick();assert(!L.thread(other.name).length);
  const refreshed=toOther();
  borrow=true;events.get('view:changed')();
  refreshed.props.onclick();assert(!L.thread(other.name).length);assert(!nearbyTab());
  borrow=false;events.get('view:changed')();
  nearbyTab().props.onclick();const start=toOther();assert(start);
  const btn=label=>nodes(root).find(n=>n.tag.startsWith('button.slip')&&n.children.includes(label));
  const preview=()=>nodes(root).find(n=>n.tag==='p.lt-greeting-copy')?.children[0];
  const before=JSON.stringify(c.GM);
  start.props.onclick();start.props.onclick();
  assert.equal(L.thread(other.name).length,0,'choosing the recipient must not spend the day’s only start');
  assert(preview()?.includes(other.name));assert(!preview().includes(L.draft(other.name)));
  const abandoned=btn('确认递出');assert(abandoned);
  btn('暂不递出').props.onclick();abandoned.props.onclick();
  assert(!btn('确认递出'));assert.equal(JSON.stringify(c.GM),before);
  toOther().props.onclick();
  const expired=btn('确认递出');
  events.get('game:advanced')();expired.props.onclick();
  assert(!btn('确认递出'));assert.equal(JSON.stringify(c.GM),before);
  toOther().props.onclick();
  const borrowed=btn('确认递出');
  borrow=true;events.get('view:changed')();borrowed.props.onclick();
  borrow=false;events.get('view:changed')();borrowed.props.onclick();
  assert(!L.thread(other.name).length);assert(!btn('确认递出'));
  nearbyTab().props.onclick();toOther().props.onclick();
  const displayed=preview(),send=btn('确认递出');
  send.props.onclick();send.props.onclick();
  const sent=c.TM.NPC.DailyActivities.plans().filter(p=>p.actorId===me.id&&p.targetId===other.id);
  assert.equal(sent.length,1);
  assert.equal(sent[0].messages.find(m=>m.kind==='request').content,displayed);
  assert.equal(c.TM.NPC.DailyActivities.budget(me).starts,1);
  assert(nodes(root).some(n=>n.children.some(x=>typeof x==='string'&&x.includes('今日发起日常往来的次数已用完'))));
  assert(nodes(root).some(n=>n.children.some(x=>typeof x==='string'&&x.includes('时钟选「一速」'))),
    'say how to reach a new game date without guessing that AI inference is required');
  assert.equal(L.thread(other.name).length,1,'original local reply arrived in the actual letter screen');
  assert(nodes(root).some(n=>n.tag==='span.ex'&&n.children.some(x=>String(x).includes('已收到回书'))),'history reports only the native delivered reply');
  const oldRead=btn('展原回书'),answer=L.thread(other.name)[0];
  assert(oldRead&&answer.unread);
  events.get('game:advanced')();
  oldRead.props.onclick();assert(L.letter(answer.id).unread,'old history surface does not mark a current message read');
  const rightRead=btn('展原回书');
  rightRead.props.onclick();
  assert(!L.letter(answer.id).unread,'opens and reads the exact original received Hongyan projection');
  assert(nodes(root).some(n=>n.tag.startsWith('p.body')&&n.children.includes(answer.content)),'native paper is displayed');
  assert.equal(L.draft(other.name),'别替我改自由信稿');
  c.TM.NPC.LocalAI.wake=()=>({waiting:true});
  const third=c.add('local-third','同乡可退');
  // Use the actual modal opt-out, daily clock and NewUI bus bridge. In
  // ordinary play a day can settle while a letter is still open.
  c.load('tm-clock.js');
  const clockSrc=fs.readFileSync(path.join(__dirname,'../ui/adapter/clock.js'),'utf8').replace(/^export /gm,'');
  const bridge=vm.runInContext('(()=>{'+clockSrc+'\nreturn installClockBridge;})()',c);
  let dayEvent;
  bridge({emit(k,v){if(k==='clock:day') dayEvent=v;events.get(k)?.(v);}});
  const clock=c.TM.Clock,turn=c.GM.turn;
  clock.enable(c.GM,{autoPause:{modal:false}});
  assert.equal(clock.suspendForModal('scene'),false,'ordinary user setting keeps the clock running while reading');
  const advance=()=>clock.stepDay(c.GM,{fromTimer:true,silent:true});
  assert((await advance()).ok&&dayEvent.toDay===dayEvent.fromDay+1);
  assert.equal(c.GM.turn,turn,'only a real day, not an inference or turn');
  assert.equal(c.TM.NPC.DailyActivities.budget(me).starts,0);
  const thirdRow=()=>nodes(root).find(n=>n.tag==='button.lt-li.bare'&&nodes(n).some(x=>x.tag==='b'&&x.children.includes(third.name)));
  assert(thirdRow(),'the new day must restore the actual eligible list without closing the letters');
  thirdRow().props.onclick();
  const staleDay=btn('确认递出');assert(staleDay);
  const body=()=>nodes(root).some(n=>n.tag.startsWith('p.body')&&n.children.includes(answer.content));
  assert(body());
  assert((await advance()).ok);
  assert(!btn('确认递出'),'an old-date preview must disappear instead of looking available after its lease expires');
  staleDay.props.onclick();
  assert(body(),'a committed day repaints the nearby list, not the open previous letter');
  assert.equal(L.draft(other.name),'别替我改自由信稿');
  assert(!c.TM.NPC.DailyActivities.plans().some(p=>p.targetId===third.id));
  thirdRow().props.onclick();
  btn('确认递出').props.onclick();
  btn('撤回未达递问').props.onclick();
  const oldConfirm=btn('确认撤回');btn('不撤回').props.onclick();
  oldConfirm.props.onclick();
  const own=c.TM.NPC.DailyActivities.plans().find(p=>p.targetId===third.id);
  assert.equal(own.messages.length,1,'收起确认后不能用旧按钮撤回');
  btn('撤回未达递问').props.onclick();
  const confirm=btn('确认撤回');confirm.props.onclick();confirm.props.onclick();
  assert.equal(own.messages.filter(m=>m.kind==='cancel').length,1);
  const incoming=c.GM.letters.find(l=>l.id===answer.id);incoming._playerRead=false;
  borrow=true;events.get('view:changed')();
  assert(!nodes(root).some(n=>n.tag.startsWith('p.body')&&n.children.includes(answer.content)));
  assert.equal(incoming._playerRead,false,'borrowing while the original local letter is fresh cannot read it');
  await page.close();await page.open();
  assert.equal(incoming._playerRead,false,'even a cold borrowed opening skips the local original');
  assert(!nodes(root).some(n=>n.tag.startsWith('p.body')&&n.children.includes(answer.content)));
  borrow=false;events.get('view:changed')();
  assert.equal(incoming._playerRead,true,'returning to the owner keeps their original fresh-letter reading flow');
  assert(nodes(root).some(n=>n.tag.startsWith('p.body')&&n.children.includes(answer.content)));
  const ordinary={id:'normal-inbox',fromId:sender.id,toId:me.id,from:sender.name,to:me.name,
    content:'普通旧信照旧',sentTurn:c.GM.turn,deliveryTurn:c.GM.turn,status:'returned',letterType:'personal',
    _npcInitiated:true,_replyExpected:false,_playerRead:false};
  c.GM.letters.push(ordinary);incoming._playerRead=false;
  L.markAllRead({skipLocalGreetings:true});
  assert(ordinary._playerRead&&!incoming._playerRead,'non-local old bulk read path stayed in place');
  // The original local answer remains fresh after its author travels.
  // A separate eligible name precedes the author absent any fresh badges.
  const peer=c.add('alphabetical-before','先列同道',{location:'别处'});
  const traveller=c.GM.chars.find(x=>x.id===other.id);
  c.GM.chars.splice(c.GM.chars.indexOf(peer),1);
  c.GM.chars.splice(c.GM.chars.indexOf(traveller),0,peer);
  traveller.location='别处';traveller._travelTo={toLocation:'外方'};
  c.GM.chars.find(x=>x.id===sender.id).location='别处';
  ordinary._playerRead=false;
  borrow=true;events.get('view:changed')();
  nodes(root).find(n=>n.tag.startsWith('button.lt-tab')&&n.children.includes('名册')).props.onclick();
  const roster=()=>nodes(root).filter(n=>n.tag.startsWith('button.lt-pi'));
  const names=()=>roster().map(n=>nodes(n).find(x=>x.tag==='b').children[0]);
  const badges=name=>nodes(roster().find(n=>nodes(n).some(x=>x.tag==='b'&&x.children.includes(name))))
    .filter(n=>n.tag==='em.fresh').length;
  assert.equal(badges(other.name),0,'borrowed roster does not count the owner local answer');
  assert.equal(badges(sender.name),1,'ordinary borrowed legacy badge is unchanged');
  const order=names();
  assert(order.indexOf(peer.name)<order.indexOf(other.name),'borrowed roster is not reordered by that hidden reply');
  incoming._playerRead=true;ordinary._playerRead=false;events.get('view:changed')();
  nodes(root).find(n=>n.tag.startsWith('button.lt-tab')&&n.children.includes('名册')).props.onclick();
  assert.deepEqual(names(),order,'hidden read flag cannot influence borrowed order');
  incoming._playerRead=false;
  assert.equal(L.contacts().find(x=>x.id===other.id).fresh,1,'ordinary real owner still sees the genuine badge');
  // While the player keeps 来函 open, a new day can deliver a different
  // person's real greeting. The existing paper must stay on the desk.
  borrow=false;
  ordinary._playerRead=true;
  events.get('view:changed')();
  const inboxTab=()=>nodes(root).find(n=>n.tag.startsWith('button.lt-tab')&&n.children.includes('来函'));
  assert.equal(inboxTab().props['aria-selected'],'true');
  assert(body()&&incoming._playerRead);
  const newcomer=c.add('new-day-correspondent','次日来问者');
  const daily=c.TM.NPC.DailyActivities;
  const freshPlan=daily.submitNPC(newcomer,{actionId:'new-day-received',activityKind:'greeting',targetId:me.id});
  assert.equal(freshPlan.outcome,'submitted');
  const letterId=daily.get(freshPlan.planId).messages[0].id;
  const freshRow=()=>nodes(root).find(n=>n.tag.startsWith('button.lt-li.new')&&nodes(n).some(x=>x.children.includes(newcomer.name)));
  assert(!freshRow());
  clock.setAutoPause({interaction:false},c.GM);
  const arrived=await advance();
  assert(arrived.ok&&arrived.newMailArrived&&!arrived.greetingReplyDelivered);
  assert(!arrived.pauseReasons.some(x=>x.detail==='new-letter'),'can notify without pausing');
  assert(L.letter(letterId)?.unread,'real letter delivered on the day tick');
  assert(freshRow(),'newly delivered greeting appears on the open inbox without reopening or changing tabs');
  assert(nodes(inboxTab()).some(n=>n.tag==='em.hot'&&n.children.includes('1')));
  assert(body(),'the new item must not displace the open paper');
  assert.equal(L.draft(other.name),'别替我改自由信稿');
  freshRow().props.onclick();
  assert(!L.letter(letterId)?.unread&&button(),'only the actual click displays the new local choices');
  const previousChoice=button();
  const following=await advance();
  assert(following.ok&&!following.newMailArrived);
  previousChoice.props.onclick();
  assert.equal(daily.get(freshPlan.planId).messages.length,1,'yesterday’s choice is not reused');
  button().props.onclick();
  assert.equal(daily.get(freshPlan.planId).messages.filter(m=>m.kind==='response').length,1,
    'today’s choice on the still-open paper works on the first click');
  assert.equal(c.apiAttempts.length,0);
  await page.close();
}
async function resumeOnDay(releaseWhom, oldReadCount=0){
  const {c,D,L,sender,me,other}=world(false);
  c.load('tm-clock.js');
  if(releaseWhom){
    const released=releaseWhom==='sender' ? me : sender;
    if(released===sender) assert(c.TM.Player.possess(sender.id).ok);
    contractualBattle(c,released)('day-release',1);
    assert(c.TM.CaptiveCourt.release(c.GM,{name:released.name,how:'escape',by:'同执方',to:'城内'},{ch:released}).ok);
    assert.equal(released.capturedBy,'same-captor','the engine intentionally preserves the historical captor');
    assert(!released._captured);
    if(released===sender) assert(c.TM.Player.possess(me.id).ok);
  }
  // Exhaust this recipient's authentic step budget with replies to ten
  // ordinary correspondents, not by editing the allowance or receipt.
  for(let i=0;i<D.config.dailySteps;i++) {
    const npc=c.add('already-known-'+i,'旧通问人'+i);
    const req=D.submitNPC(npc,{actionId:'old-greeting-'+i,activityKind:'greeting',targetId:sender.id});
    assert.equal(req.outcome,'submitted');
    c.deliver();
    assert.equal(c.step(sender,D.get(req.planId),'respond','brief').outcome,'submitted');
    c.deliver();
  }
  assert.equal(D.budget(sender).steps,D.config.dailySteps);
  assert(L.startNearbyGreeting(L.offerNearbyGreeting(L.nearbyGreetings().find(x=>x.id===sender.id))));
  const id=L.sentGreetings()[0].id,p=()=>D.get(id);
  assert.equal(L.sentGreetings()[0].status,'arrived');
  assert.equal(p().messages.length,1);
  const outside=D.submitNPC(other,{actionId:'unrelated-greeting',activityKind:'greeting',targetId:sender.id});
  assert.equal(outside.outcome,'submitted');
  const turn=c.GM.turn,save=JSON.stringify(c.GM);
  for(const refuse of [
    () => { const m=p().messages[0];c.GM._npcActionState.receipts[JSON.stringify([m.actionId,m.phase])].result.source='daily-local'; },
    () => { p().messages[0].deliveryRef.toId=other.id; },
    () => { c.GM.chars.find(ch=>ch.id===sender.id).location='别处'; },
    () => { c.GM.chars.find(ch=>ch.id===sender.id).locationHidden=true; },
    () => { c.GM.chars.find(ch=>ch.id===sender.id).secret=true; },
    () => { c.add('equivalent-name','　'+sender.name); assert(!L.sentGreetings().length); },
    () => { c.add('equivalent-owner','　'+me.name); assert(!L.sentGreetings().length); },
    () => { c.GM.chars.find(ch=>ch.id===other.id).isPlayer=true; assert(!L.sentGreetings().length); },
    () => { c.TM.RefereeRehearsalStorage={name:'other_partition'}; },
    () => { c.GM.chars.find(ch=>ch.id===sender.id)._captured=true; },
    () => { assert(c.TM.Player.possess(other.id).ok); }
  ]) {
    c.GM=JSON.parse(save);delete c.TM.RefereeRehearsalStorage;refuse();
    const result=await c.TM.Clock.stepDay(c.GM,{silent:true});
    assert(result.ok&&!result.greetingReplyDelivered,'must fail closed: '+refuse.toString());
    assert.equal(p().messages.length,1,'no successor action without the original same-seat, same-place receipt');
  }
  c.GM=JSON.parse(save);
  let independentPlanId;
  if(oldReadCount) {
    const oldIds=[];
    for(let i=0;i<oldReadCount;i++){
      const neighbour=c.add('old-new-mail-'+i,'旧来函者'+i);
      const original=D.submitNPC(neighbour,{actionId:'old-new-mail-'+i,activityKind:'greeting',targetId:me.id});
      assert.equal(original.outcome,'submitted');
      c.deliver();
      const old=D.get(original.planId).messages[0].id;
      assert(L.letter(old)?.unread);
      oldIds.push(old);
    }
    // A separate world task delivers another unread paper while the real
    // day's travel await gives the user time to finish reading the old mail.
    const independent=c.add('independent-new-mail','另有来函者');
    const inbound=D.submitNPC(independent,{actionId:'separate-incoming',activityKind:'greeting',targetId:me.id});
    assert.equal(inbound.outcome,'submitted');
    independentPlanId=inbound.planId;
    c.advanceCharTravelByDays=async ()=>{
      for(const id of oldIds){
        L.markRead(id);
        assert.equal(L.letter(id)?.unread,false);
      }
    };
  }
  let notice;
  c.TM.Clock.on('clock:day',ev=>notice=ev);
  const landed=await c.TM.Clock.stepDay(c.GM,{silent:true});
  assert(landed.ok&&notice===landed&&notice.newMailArrived&&notice.greetingReplyDelivered,'caller can refresh new mail only after native delivery');
  if(oldReadCount) assert(L.letter(D.get(independentPlanId).messages[0].id)?.unread,'the separate authentic mail arrived unread');
  assert.equal(landed.pauseReasons.find(x=>x.detail==='new-letter')?.localGreetingOnly,oldReadCount===0,
    'borrowed view can suppress just the owner’s new reply; simultaneous unrelated arrivals retain the old pause reason');
  assert.equal(c.GM.turn,turn,'a settled new day, not a push of the inference button');
  assert.equal(L.sentGreetings()[0].status,'answered','once the real shared budget renews, an NPC can answer the already-delivered greeting');
  assert(D.view(p(),me).messages.some(x=>x.kind==='response'&&x.status==='delivered'));
  const paper=L.readGreetingAnswer(L.sentGreetings()[0]);
  assert(paper?.unread,'native answer delivered to the original player, not automatically read');
  assert.equal(D.get(outside.planId).messages.length,1,'no unrelated NPC decisions woken by this first-play lane');
  const later=await c.TM.Clock.stepDay(c.GM,{silent:true});
  assert(later.ok&&!later.newMailArrived&&!later.greetingReplyDelivered);
  assert(!later.pauseReasons.some(x=>x.detail==='new-letter'),'unchanged unread items cannot keep pausing the clock');
  assert.equal(p().messages.filter(x=>x.kind==='response').length,1);
  assert.equal(c.apiAttempts.length,0);
  // Simulate a retained real reply receipt and letter next to an older
  // copy of the plan. A duplicate receipt is not another delivery.
  const existing=c.GM.letters.length;
  const pending=JSON.parse(save)._npcPlans.find(x=>x.id===id);
  c.GM._npcPlans[c.GM._npcPlans.findIndex(x=>x.id===id)]=pending;
  const submit=D.submitNPC;
  let duplicates=0;
  D.submitNPC=(...args)=>{
    const r=submit(...args);
    if(r.duplicate&&r.planId===id) duplicates++;
    return r;
  };
  for(let day=0;day<2;day++){
    const replay=await c.TM.Clock.stepDay(c.GM,{silent:true});
    assert(replay.ok&&!replay.greetingReplyDelivered,'an old action receipt cannot publish a second new-mail notice');
    assert.equal(c.GM.letters.length,existing);
  }
  D.submitNPC=submit;
  assert.equal(duplicates,2,'the unchanged native ledger really returned the original receipt twice');
}
screen().then(()=>resumeOnDay('sender')).then(()=>resumeOnDay('recipient',1)).then(()=>resumeOnDay(null,2)).then(()=>console.log('PASS genuine local greeting receipt and three human choices, source/readback tests and ordinary new letter screen · zero model'),e=>{console.error(e);process.exitCode=1;});
