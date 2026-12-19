'use strict';
const assert=require('node:assert/strict');
const {prepared}=require('./smoke-referee-native-dispatch');
const {installNative}=require('./smoke-referee-native-courier-delivery');
const {scripted}=require('./verify-referee-turn-official');
const {tick}=require('./lib-storage-read-deadlines');

const body='谨禀：原令确已收到。所嘱事项尚无可核办理结果，此非复命。';
const text=x=>JSON.stringify(x||[]);
async function exercise(kind){
  const w=await prepared(),{c,game:g,B,db,id,R}=w;
  installNative(w,30);
  c.load('tm-npc-daily-activities.js');c.load('tm-npc-local-ai.js');
  const fa=g.facs[0],npc=g.chars.find(x=>x.id==='l');
  const slot={id:'pl',name:'乡学核对官',actualHolders:[],powers:{}};
  fa.officeTree[0].positions.push(slot);
  assert.equal(c._offAppointCharacter(slot,npc.id).ok,true);
  const cues=x=>(x._npcPlans||[]).filter(R.PublicHistory.isCourierReplyCue);
  const noLetter=x=>{
    assert.equal(x.letters.length,1);
    assert.equal(x.letters[0].status,'delivered');
    assert.equal(x.letters[0].reply,'');
    assert.equal(x._edictTracker[0].status,'pending');
    assert.equal(x._edictTracker[0].progressPercent,0);
    assert(!x.memorials.length);assert(x.facs.every(f=>!f.npcMemorials?.length));
    for(const risk of [x._aiMemory,x._memoryArchiveFull,x.evtLog,x.shijiHistory])assert(!text(risk).includes(body));
  };
  const turn=()=>{
    const pair=scripted(c,{});
    w.hook((conv,opt)=>{assert(!text(conv).includes(body));return pair.judge(conv,opt);});
    return B.run(B.request().ticket);
  };
  for(let k=0;k<2;k++)assert.equal((await turn()).state,'committed',w.errors.join('\n'));
  assert.equal(g.turn,3);assert.equal(cues(g).length,1);
  assert.equal(cues(g)[0].status,'awaiting_courier_decision');
  assert.equal(cues(g)[0]._refereeCourierDraft,undefined);
  if(kind==='stress')npc.stress=95;
  if(kind==='officer')slot.expiresTurn=g.turn;
  if(kind==='lost'){
    const e=g.edicts.find(x=>x.id===id);e.visibility='private';
  }
  const d=[...w.worldBooks.backings.values()][0];
  if(kind==='abort')d.options.holdWrites=true;
  const work=turn();
  if(kind==='abort'){
    const next=async()=>{
      const until=Date.now()+4000;
      while(Date.now()<until){
        const t=d.transactions.find(t=>t.mode==='readwrite'&&!t.aborted&&!t.finished);
        if(t)return t;
        await tick();
      }
      throw Error(w.errors.join('\n')||'native transaction not reached');
    };
    (await next()).complete();const actual=await next();
    assert.equal(cues(g)[0].status,'courier_reply_drafted');
    noLetter(g);d.options.holdWrites=false;actual.abort();
  }
  assert.equal((await work).state,kind==='abort'?'rolled-back':'committed',w.errors.join('\n'));
  const expected=kind==='ok'?'courier_reply_drafted':'awaiting_courier_decision';
  noLetter(g);assert.equal(cues(g)[0].status,expected);
  for(const key of ['slot_0','autosave']){
    const saved=(await db.api.load(key)).gameState.GM;
    noLetter(saved);assert.equal(cues(saved).length,1);assert.equal(cues(saved)[0].status,expected);
  }
  if(kind==='ok'){
    const [row]=cues(g);
    assert.deepEqual(JSON.parse(text(row._refereeCourierDraft)),{turn:3,day:60,author:'l',recipient:g.playerCharacterId,office:'pl',body});
    const read=(fac,who,pos)=>{
      const P=c.TM.PoliticalActions,lease=P.bind(fac,who,{actingPositionId:pos,sourceId:'see-signed-local-draft'});
      return JSON.parse(P.prompt(fac,lease).user.split('\n')[0]).courierReplyCues;
    };
    const verified=[{kind:'未寄呈复原稿',day:60,text:body,scope:'原稿未寄，不代表上官收到。'}];
    assert.deepEqual(read(fa,'l','pl'),verified);
    assert.equal(read(fa,'a','pa'),undefined);
    row._refereeCourierDraft.body+='已经办好。';
    assert.equal(read(fa,'l','pl'),undefined);
    row._refereeCourierDraft.body=body;
    const savedDay=row._refereeCourierDraft.day;
    row._refereeCourierDraft.day--;assert.equal(read(fa,'l','pl'),undefined);
    row._refereeCourierDraft.day=savedDay;
    assert.deepEqual(read(fa,'l','pl'),verified);
    assert.equal(cues(g).length,1);noLetter(g);
    const port=R.PublicHistory.portableWorld(g);
    assert.equal(cues(port).length,0);assert.equal(cues(g).length,1);
  }
  assert.equal(w.online(),0);
}
(async()=>{
  for(const kind of ['ok','stress','officer','lost','abort'])await exercise(kind);
  console.log('PASS actual next-period offline actor sources one private acknowledgement draft; pressure, office, source and rollback respected; no letter or execution');
})().catch(e=>{console.error(e);process.exitCode=1;});
