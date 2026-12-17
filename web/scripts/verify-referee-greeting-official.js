'use strict';
const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
// Dedicated normal gameplay probe, separate from the isolated referee rehearsal.
// Usage: node web/scripts/verify-referee-greeting-official.js tianqi|tang|song
const root=path.resolve(__dirname,'../..'), web=path.join(root,'web');
const B=require(path.join(web,'scripts/smoke-start-game-data-integrity')), {fixture}=require(path.join(web,'scripts/lib-storage-read-deadlines'));
const which=process.argv[2]||'tianqi';
assert(['tianqi','tang','song'].includes(which));
const [sid,prefix]=({tianqi:['sc-tianqi7-1627','天启'],tang:['sc-tang840-840','晚唐'],song:['sc-jianyan1-1127-shaosong','绍宋']})[which];
(async()=>{
  const book=fixture(),c=B.loadGame(sid,book.c);
  const attempts=[];
  for (const k of ['fetch','callAI','callAIConversation','callAIMessages','callAIStream'])c[k]=async()=>{attempts.push(k);throw Error('Offline launch: external transport disabled');};
  // The shared headless fixture supplies a mock key for other tests. This one must play without it.
  c.P.ai.key='';delete c.P.ai.secondary;assert(!c.P.ai?.key);assert(!c.P.ai?.secondary?.key);
  await c.TM_SaveDB.open();
  const sc=JSON.parse(fs.readFileSync(path.join(root,'scenarios',fs.readdirSync(path.join(root,'scenarios')).find(f=>f.startsWith(prefix)&&f.endsWith('（官方）.json'))),'utf8'));
  const original=c.findScenarioById(sid);assert(original);assert.equal(sc.id,sid);
  Object.assign(original,sc,{map:sc.map||sc.mapData,mapData:sc.mapData||sc.map});
  delete original._lazyOfficial;delete original._officialRef;
  assert.equal(await c.TMOfficialScenarioLoader.ensure(sid),original);
  let entered=false;
  c.GameHooks.on('enterGame:after',()=>{entered=true;});
  c._tmStartRequestEpoch=(c._tmStartRequestEpoch||0)+1;c.doActualStart(sid,c._tmStartRequestEpoch);
  for(let i=0;i<450&&!entered;i++)await new Promise(resolve=>setTimeout(resolve,30));
  assert(entered);const g=c.GM;assert(g.running&&g.turn===1&&g.sid===sid);assert(!c.TM.Referee.Rehearsal.partition());
  const s=fs.readFileSync(path.join(web,'ui/adapter/letters.js'),'utf8').replace(/^import .*$/gm,'').replace(/^export /gm,'');
  const L=vm.runInContext('(()=>{'+s+'\nreturn {nearbyGreetingBudget,nearbyGreetings,offerNearbyGreeting,startNearbyGreeting,sentGreetings,readGreetingAnswer,greetingWorld};})()',c);
  const D=c.TM.NPC.DailyActivities,me=c.TM.Player.getCharacter(g);
  const contacts=L.nearbyGreetings(),first=contacts[0];
  const expected={tianqi:'王承恩',tang:'郭太皇太后',song:'康履'}[which];
  const contact=contacts.find(x=>x.name===expected);
  console.log('LOADED',JSON.stringify({sid,player:me.name,id:me.id,isPlayer:me.isPlayer,playerId:g.playerCharacterId,turn:g.turn,place:me.location,region:D.exactLocation(me,g),known:D.knownIds(me,g).size,eligibleWorld:!!L.greetingWorld(),count:contacts.length,first,attempts}));
  assert(contact,'required original local contact not available: '+expected);
  assert.equal(new Set(contacts.map(x=>x.id)).size,contacts.length);
  const person=g.chars.find(x=>x.id===contact.id);
  assert.equal(D.exactLocation(person,g),D.exactLocation(me,g));
  if(which!=='song'){
    const declared=me.relations[contact.name];
    assert(declared&&!declared._fromScenario);
    assert(!D.knownIds(me,g).has(contact.id),'do not promote the contact to general knowledge');
    assert(!D.material(me,{kind:'character_public',characterId:contact.id},g),'no new material rights');
  }
  const remaining=L.nearbyGreetingBudget().remaining;assert(remaining>0);
  const ticket=L.offerNearbyGreeting(contact);assert(ticket?.text.includes(contact.name));
  assert.equal(L.nearbyGreetingBudget().remaining,remaining);
  assert(!D.plans(g).some(p=>p.actorId===me.id&&p.localActivity.kind==='greeting'));
  assert(L.startNearbyGreeting(ticket));assert(!L.startNearbyGreeting(ticket));
  assert.equal(L.nearbyGreetingBudget().reason,'starts');
  const sent=L.sentGreetings().filter(x=>x.name===contact.name);assert.equal(sent.length,1);
  console.log('SENT',JSON.stringify(sent[0]));
  const p=D.plans(g).filter(x=>x.actorId===me.id&&x.targetId===contact.id&&x.localActivity.kind==='greeting');
  assert.equal(p.length,1);console.log('PLAN',JSON.stringify({status:p[0].status,msg:p[0].messages.map(x=>[x.kind,x.status])}));
  assert.equal(p[0].messages.find(m=>m.kind==='request').content,ticket.text);
  assert(sent[0].canReadAnswer);const letter=L.readGreetingAnswer(sent[0]);assert(letter);
  assert.equal(letter.from,contact.name);
  assert.equal(p[0].messages.filter(x=>x.kind==='response'&&x.status==='delivered').length,1);
  assert.equal(g.turn,1);assert.equal(attempts.length,0);
  console.log('PASS official normal first-turn greeting without any character, knowledge or place injection',sid);
})().then(()=>{B.stop();process.exit(0)},e=>{console.error(e.stack);B.stop();process.exit(1)});
