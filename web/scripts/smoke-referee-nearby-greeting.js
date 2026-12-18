'use strict';
const assert=require('node:assert/strict'), fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {dailyFixture}=require('./lib-npc-daily-fixture');
const source=fs.readFileSync(path.join(__dirname,'../ui/adapter/letters.js'),'utf8').replace(/^import .*$/gm,'').replace(/^export /gm,'');
const compact=x=>JSON.parse(JSON.stringify(x));
function world(){
 const c=dailyFixture(),boss=c.add('boss','前任',{isPlayer:true}),me=c.add('reader','今任',{publicIdentity:true});
 const close=c.add('guest','案侧同人'),away=c.add('far','异地之人',{location:'别处'}),hidden=c.add('closed','私下之人',{privateLocation:true});
 c.add('stranger','陌路之人',{publicIdentity:false});
 c.add('same2','同名');c.add('same3','同名');
 c.GM._capital='城内';c.GM.playerCharacterId=boss.id;c.GM.playerInfo={characterId:boss.id,characterName:boss.name};
 c.GM._campaignId='known-greeting-t';c.GM._timelineId='tml_known_greeting';
 c._$=()=>null;c.toast=()=>{};
 for(const f of ['tm-indices.js','tm-player-possess.js','tm-hongyan-office.js','tm-npc-local-ai.js'])c.load(f);
 assert(c.TM.Player.possess(me.id).ok);
 const L=vm.runInContext('(()=>{'+source+'\nreturn {contacts,nearbyGreetings,offerNearbyGreeting,startNearbyGreeting,letter,inbox};})()',c);
 const D=c.TM.NPC.DailyActivities;
 return {c,L,D,me,close,away,hidden};
}
{
 const {c,L,D,me,close,away,hidden}=world(),start=JSON.stringify(c.GM);
 const neighbours=L.nearbyGreetings();
 assert(neighbours.some(n=>n.id===close.id));
 assert(neighbours.every(n=>![away.id,hidden.id,'stranger','same2','same3'].includes(n.id)));
 assert(!L.contacts().some(n=>n.id===close.id),'no pushing the close person through the original remote roster');
 const offer=()=>L.offerNearbyGreeting(L.nearbyGreetings().find(n=>n.id===close.id));
 assert(offer());assert.equal(JSON.stringify(c.GM),start);
 for(const [change,restore] of [
   [()=>{close.location='别处';},()=>{close.location='城内';}],
   [()=>{close._captured=true;},()=>{delete close._captured;}],
   [()=>{c.GM._loadHydrationPending=true;},()=>{delete c.GM._loadHydrationPending;}],
   [()=>{c.__newui={game:{perspective:()=>({previewing:true})}};},()=>{delete c.__newui;}],
   [()=>{c.TM.Referee={Rehearsal:{partition:()=>true,ownsView:()=>false}};},()=>{delete c.TM.Referee;}],
 ]){
   const stale=offer();change();const before=JSON.stringify(c.GM);
   assert.equal(L.startNearbyGreeting(stale),null);assert.equal(JSON.stringify(c.GM),before);restore();
 }
 c.TM.Referee={Rehearsal:{partition:()=>true,ownsView:()=>true}};
 const ticket=offer(),other=offer();assert(ticket&&other);
 const r=L.startNearbyGreeting(ticket);assert(r?.delivered&&r.replyId,JSON.stringify({r,plans:D.plans()}));
 assert.equal(L.startNearbyGreeting(ticket),null);assert.equal(L.startNearbyGreeting(other),null);
 const check=()=>{
   const [p,...rest]=D.plans();assert.equal(rest.length,0);
   assert.equal(p.status,'done');assert.equal(p.actorId,me.id);assert.equal(p.targetId,close.id);
   assert.deepEqual(compact(p.messages.map(m=>[m.kind,m.status])),[['request','delivered'],['response','delivered']]);
   const box=L.inbox();assert.equal(box.fresh.filter(v=>v.id===r.replyId).length,1);
   assert.equal(L.letter(r.replyId).can.reply,false);
   assert.equal(L.letter(r.replyId).from,close.name);assert.equal(L.letter(r.replyId).content,p.messages[1].content);
   assert.equal(L.letter(r.replyId).unread,true);
   assert.equal(D.budget(D.person(me.id)).starts,1);
 };
 check();c.GM=compact(c.GM);c._tmLoadGen++;
 c.TM.Referee.Rehearsal.ownsView=()=>false;
 check();assert(!L.nearbyGreetings().length);assert.equal(c.apiAttempts.length,0);
}
async function isolatedSave(){
 const {enter}=require('./lib-referee-rehearsal-storage');
 const w=await enter({sovereign:false}),{c,game:g,B,db}=w;
 c.TM.SimTime.now=world=>(world.turn-1)*30;
 for(const f of ['tm-map-locations.js','tm-npc-daily-activities.js','tm-hongyan-office.js','tm-npc-local-ai.js'])c.load(f);
 g._capital='案侧';g.mapData={locationBindingContract:{schema:'source-text-location-v2'},regions:[{id:'leaf',name:'案侧'}]};
 const me=g.chars.find(ch=>ch.id===g.playerCharacterId),other=g.chars.find(ch=>ch.id==='a');
 Object.assign(me,{location:'案侧'});Object.assign(other,{location:'案侧',publicIdentity:true});
 const L=vm.runInContext('(()=>{'+source+'\nreturn {nearbyGreetings,offerNearbyGreeting,startNearbyGreeting,letter};})()',c);
 const choice=L.nearbyGreetings().find(x=>x.id===other.id),sent=L.startNearbyGreeting(L.offerNearbyGreeting(choice));
 assert(sent?.replyId&&sent.delivered,JSON.stringify(sent));
 assert.equal(L.letter(sent.replyId).urgency,'当面');
 w.hook(conversation=>assert(!JSON.stringify(conversation).includes(L.letter(sent.replyId).content),'no private greeting in judge/history'));
 assert.equal((await B.run(B.request().ticket)).state,'committed',w.errors.join('\n'));
 for(const key of ['autosave','slot_0']){
   const x=(await db.api.load(key)).gameState.GM;
   assert.equal(x.letters.filter(l=>l.id===sent.replyId&&l.toId===me.id&&!l._playerRead).length,1);
 }
 c.fullLoadGame=async({gameState})=>{c.GM=gameState.GM;c.P=gameState.P;c._tmLoadGen++;return true;};c.closeSaveManager=()=>{};
 assert(await c.SaveManager.loadFromSlot(0));assert(L.letter(sent.replyId).unread);
 assert(!L.nearbyGreetings().length&&!B.request().ready);assert.equal(w.online(),0);
 console.log('PASS known same-place human greeting, exact local NPC reply, once-only real inbox receipt, isolated dual-slot archive and no model.');
}
isolatedSave().catch(e=>{console.error(e);process.exitCode=1;});
