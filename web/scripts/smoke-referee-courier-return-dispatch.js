'use strict';
const assert=require('node:assert/strict');
const {prepared}=require('./smoke-referee-native-dispatch');
const {installNative}=require('./smoke-referee-native-courier-delivery');
const {scripted}=require('./verify-referee-turn-official');
const {tick}=require('./lib-storage-read-deadlines');
const marker='谨禀：原令确已收到。';

async function sent(kind,arrivalCase){
  const w=await prepared(),{c,game:g,B,R,db}=w;
  installNative(w,30);c.load('tm-npc-daily-activities.js');c.load('tm-npc-local-ai.js');
  const officer=g.chars.find(x=>x.id==='l');
  const role={id:'pl',name:'乡学核对官',actualHolders:[],powers:{}};
  g.facs[0].officeTree[0].positions.push(role);
  assert.equal(c._offAppointCharacter(role,officer.id).ok,true);
  const output=x=>x.letters.filter(R.PublicHistory.isCourierReply);
  const cue=x=>x._npcPlans.find(R.PublicHistory.isCourierReplyCue);
  const advance=(observe)=>{
    const pair=scripted(c,{});
    w.hook((conv,opt)=>{assert(!JSON.stringify(conv).includes(marker));observe?.(conv,opt);return pair.judge(conv,opt);});
    return B.run(B.request().ticket);
  };
  for(let k=0;k<3;k++)assert.equal((await advance()).state,'committed',w.errors.join('\n'));
  assert.equal(g.turn,4);assert.equal(cue(g).status,'courier_reply_drafted');
  assert.equal(output(g).length,0);
  if(kind==='office')role.expiresTurn=g.turn;
  if(kind==='route')officer.location='顺天府';
  if(kind==='changed')cue(g)._refereeCourierDraft.body+='声称已核账完毕。';
  if(kind==='private')g.edicts.find(x=>x.id===w.id).visibility='private';
  if(kind==='ok')g._pendingNpcLetters.push({from:'甲代表',fromId:'a',toId:g.playerCharacterId,content:'寻常来函。'});
  const disk=[...w.worldBooks.backings.values()][0];
  if(kind==='abort')disk.options.holdWrites=true;
  const work=advance();
  if(kind==='abort'){
    const next=async()=>{
      const end=Date.now()+4000;
      while(Date.now()<end){
        const t=disk.transactions.find(t=>t.mode==='readwrite'&&!t.finished&&!t.aborted);
        if(t)return t;
        await tick();
      }
      throw Error(w.errors.join('\n')||'original writes not reached');
    };
    (await next()).complete();const canon=await next();
    assert.equal(output(g).length,1);assert.equal(c._ltPlayerRoute(g).readable(output(g)[0]),'');
    disk.options.holdWrites=false;canon.abort();
  }
  assert.equal((await work).state,kind==='abort'?'rolled-back':'committed',w.errors.join('\n'));
  const count=kind==='ok'?1:0;
  assert.equal(output(g).length,count);
  for(const key of ['autosave','slot_0']){
    const saved=(await db.api.load(key)).gameState.GM;
    assert.equal(output(saved).length,count);
    assert.equal(cue(saved).status,count?'courier_reply_sent':'courier_reply_drafted');
    assert.equal(saved.letters[0].reply,'');assert.equal(saved.letters[0].status,'delivered');
    assert.equal(saved._edictTracker[0].status,'pending');
    assert.equal(saved._edictTracker[0].progressPercent,0);
    assert(!(saved.memorials||[]).length);
  }
  if(kind==='ok'){
    const [reply]=output(g);
    assert.equal(g.turn,5);assert.equal(reply.sentTurn,g.turn);assert.equal(reply._sentDay,120);
    assert.equal(reply._deliveryDay,reply._sentDay+c.calcLetterDays('应天府','顺天府','normal'));
    assert.deepEqual([reply.fromId,reply.toId,reply.status,reply._replyExpected],['l',g.playerCharacterId,'traveling',false]);
    assert(reply.content.startsWith(marker));assert.equal(c._ltPlayerRoute(g).readable(reply),'');
    assert.equal(output(R.PublicHistory.portableWorld(g)).length,0);assert.equal(output(g).length,1);
    const ordinary=g.letters.find(l=>l.content==='寻常来函。');assert(ordinary);
    let laps=0;
    while(c.getCurrentGameDay()<reply._deliveryDay){
      assert(laps++<3,'fixture route should reach its due boundary in no more than three periods');
      assert.equal((await advance()).state,'committed',w.errors.join('\n'));
      assert.equal(g.letters.find(l=>l.id===reply.id).status,'traveling');
    }
    assert(laps>0);
    assert.equal(output(g).length,1);
    assert.equal(g.letters.find(l=>l.id===reply.id).status,'traveling');
    assert.equal(g.letters.find(l=>l.id===ordinary.id).status,'returned');
    assert.equal(c._ltPlayerRoute(g).readable(g.letters.find(l=>l.id===ordinary.id)),'in');
    c.letterDoctor();
    assert.equal(g.letters.find(l=>l.id===reply.id).status,'traveling');
  }
  assert.equal(w.online(),0);
  if(arrivalCase)await arrivalCase(w,advance);
}
if(require.main===module)(async()=>{
  for(const kind of ['ok','office','route','changed','private','abort'])await sent(kind);
  console.log('PASS a prior native private draft sends one real NPC courier with a measured route and dual-slot proof; awaiting arrival and never ordinary fallback');
})().catch(e=>{console.error(e);process.exitCode=1;});

module.exports={sent};
