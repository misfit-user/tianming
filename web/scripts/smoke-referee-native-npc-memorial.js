'use strict';
const assert=require('node:assert/strict');
const {enter}=require('./lib-referee-rehearsal-storage');
const plain=x=>JSON.parse(JSON.stringify(x));
const candidates=g=>plain((g._npcPlans||[]).filter(x=>x.kind==='political_candidate'));
async function run(){
 const w=await enter(),{c,B,game:g,db}=w,T=c.TM;
 c.load('tm-faction-npc-memorial.js');
 const prior=T.FactionNpcMemorial.generate,rounds=[],unexpected=[],seen=[];
 T.FactionNpcMemorial.generate=function(){rounds.push(c.GM.turn);return prior.call(this);};
 for(const k of ['Edict','Chaoyi','Office','Guoku'])T['FactionNpc'+k]={generate(){unexpected.push(k);throw Error(k);}};
 const other=c.fb.officeTree[0].positions[0];other.expiresTurn=2;
 w.hook((conv,opt)=>{seen.push(opt.id);assert.doesNotMatch(JSON.stringify(conv),/candidate:local:memorial:|按本人所知决定是否提出文书/);});
 const noneSent=x=>{
   assert(!(x.letters||[]).length&&!(x.memorials||[]).length);
   assert(x.facs.every(f=>!(f.npcMemorials||[]).length));
   assert.doesNotMatch(JSON.stringify(x.shijiHistory),/按本人所知决定是否提出文书/);
   assert(!Object.values(x._npcActionState?.receipts||{}).some(z=>z.result?.operationRefs?.some(r=>r.kind==='npc_message')));
 };
 const both=async (turn,rows)=>{
   for(const key of ['autosave','slot_0']){
     const saved=(await db.api.load(key)).gameState.GM;
     assert.equal(saved.turn,turn);assert.deepEqual(candidates(saved),rows);noneSent(saved);
   }
 };
 assert.deepEqual(candidates(g),[]);noneSent(g);
 const close=()=>B.run(B.request().ticket);
 assert.equal((await close()).state,'committed',w.errors.join('\n'));assert.deepEqual(rounds,[2]);
 const first=candidates(g);assert.equal(first.length,1);
 assert.deepEqual(first.map(x=>[x.actorId,x.organizationId,x.operation.type,x.createdTurn,x.status]),[['a','fa','memorial',2,'active']]);
 assert(!first[0].targetId&&!first[0].linkedPlanId);
 assert.equal(T.NPC.ActionLedger.planView(first[0],g.chars.find(a=>a.isPlayer)),null);
 noneSent(g);await both(2,first);
 assert.equal((await close()).state,'committed',w.errors.join('\n'));
 assert.deepEqual(rounds,[2,3]);assert.deepEqual(candidates(g),first);await both(3,first);
 delete other.expiresTurn;
 const disk=[...w.worldBooks.backings.entries()].find(([name])=>name.startsWith('tianming_referee_rehearsal_v1_'))[1];
 disk.options.holdWrites=true;
 const pending=()=>disk.transactions.find(t=>t.mode==='readwrite'&&!t.finished&&!t.aborted);
 async function nextWrite(){
   const end=Date.now()+4000;
   while(!pending()&&Date.now()<end)await new Promise(r=>setImmediate(r));
   assert(pending());return pending();
 }
 const settling=close();
 (await nextWrite()).complete();
 const pair=await nextWrite();assert.deepEqual(candidates(g).map(x=>x.actorId),['a','b']);noneSent(g);
 pair.abort();
 assert.equal((await settling).state,'rolled-back');
 disk.options.holdWrites=false;
 assert.deepEqual(candidates(c.GM),first);await both(3,first);
 assert.deepEqual(unexpected,[]);assert.equal(w.online(),0);assert(seen.length>0);
 console.log('PASS local NPC memorial opener: one private candidate per eligible seat, no paper or other old producers, dual slots, abort restores.');
}
run().catch(e=>{console.error(e);process.exitCode=1;});
