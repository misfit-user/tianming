'use strict';
const assert=require('node:assert/strict');
const {prepared}=require('./smoke-referee-native-dispatch');
const {installNative}=require('./smoke-referee-native-courier-delivery');
const {scripted}=require('./verify-referee-turn-official');
const {tick}=require('./lib-storage-read-deadlines');
const title='令联络人核查乡学账册。';

async function run(abort=false){
  const w=await prepared(),{c,game:g,B,db,id}=w;
  installNative(w,30);
  const P=c.TM.PoliticalActions,fa=g.facs[0],fb=g.facs[1];
  const registered={characterId:'l',name:'联络人',generated:true,appointmentId:'original-appointment'};
  const slot={id:'pl',name:'乡学核对官',actualHolders:[registered],powers:{}};
  fa.officeTree[0].positions.push(slot);
  function bind(org=fa,actor='l',position='pl'){
    const lease=P.bind(org,actor,{actingPositionId:position,sourceId:'local-original-paper-read'});
    assert(lease,'fixture must bind an actual acting actor');
    return lease;
  }
  const prompt=(o=fa,ctx=bind())=>JSON.parse(P.prompt(o,ctx).user.split('\n')[0]);
  const papers=(o,ctx)=>prompt(o,ctx).receivedCourtPapers;
  async function turn(){
    const pair=scripted(c,{});
    w.hook((conv,opt)=>{
      if(opt.id==='referee-chronicle')assert(!JSON.stringify(conv).includes(title));
      assert(!JSON.stringify(conv).includes('是否就亲收原令呈复'));
      return pair.judge(conv,opt);
    });
    const offer=B.request();assert(offer.ticket,offer.reason);
    return B.run(offer.ticket);
  }
  const planRows=()=> (g._npcPlans||[]).filter(p=>w.R.PublicHistory.isCourierReplyCue(p));
  assert.deepEqual([...w.R.Civic.edictTransit.openReplyCues({})],[]);
  assert.equal(planRows().length,0);
  assert.equal(papers(),undefined);
  assert.equal((await turn()).state,'committed',w.errors.join('\n'));
  assert.equal(g.letters[0].status,'traveling');
  assert.equal(planRows().length,0);
  assert.equal(papers(),undefined);
  const disk=[...w.worldBooks.backings.values()][0];
  disk.options.holdWrites=true;
  const settling=turn();
  async function next(){
    const deadline=Date.now()+4000;
    do{
      const tx=disk.transactions.find(t=>t.mode==='readwrite'&&!t.aborted&&!t.finished);
      if(tx)return tx;
      await tick();
    }while(Date.now()<deadline);
    throw Error(w.errors.join('\n')||'native transaction not reached');
  }
  (await next()).complete();
  const actual=await next();
  assert.equal(g.letters[0].status,'delivered');
  assert.equal(papers(),undefined,'unconfirmed in-memory settlement is not sent to the actor');
  assert.equal(planRows().length,1);
  assert.equal(prompt().courierReplyCues,undefined);
  disk.options.holdWrites=false;
  if(abort){
    actual.abort();
    assert.equal((await settling).state,'rolled-back',w.errors.join('\n'));
    assert.equal(planRows().length,0);
    assert.equal(g.letters[0].status,'traveling');
    for(const key of ['autosave','slot_0']){
      const saved=(await db.api.load(key)).gameState.GM;
      assert(!(saved._npcPlans||[]).some(p=>w.R.PublicHistory.isCourierReplyCue(p)));
      assert.equal(saved.letters[0].status,'traveling');
    }
    assert.equal(w.online(),0);
    return;
  }
  actual.complete();
  assert.equal((await settling).state,'committed',w.errors.join('\n'));
  const stamp=g.letters[0]._refereeArrived;
  const expected=[{kind:'原官驿实收',text:title,day:stamp.day,scope:'这只是亲收的原令；不表示承办、回书、执行或结案。'}];
  assert.equal(g.turn,3);
  assert.equal(expected[0].day,30);
  assert.deepEqual(JSON.parse(JSON.stringify(stamp.recipientOffice)),{position:'pl',tenure:{appointment:'original-appointment'}});
  const privateState=()=>[g.letters,g._edictTracker,g._memoryArchiveFull,g._aiMemory,g.chars,g.evtLog,g.shijiHistory];
  const before=JSON.stringify(privateState());
  const lease=bind();
  assert.deepEqual(papers(fa,lease),expected);
  assert.deepEqual(papers(),expected);
  assert.equal(papers(fa,bind(fa,'a','pa')),undefined);
  assert.equal(papers(fb,bind(fb,'b','pb')),undefined);
  assert.equal(papers(fb,lease),undefined);
  assert.equal(papers({...fa},lease),undefined);
  assert.equal(papers(fa,{...lease}),undefined);
  assert.equal(papers(fa,bind(fa,'l','')),undefined);
  assert.equal(prompt().candidates.length,0);
  const [cue]=planRows();
  assert.notEqual(cue.status,'active','legacy public plan readers only project active plans');
  const view=()=>prompt().courierReplyCues;
  const desired=[{kind:'候拟呈复',day:stamp.day,scope:'是否就亲收原令呈复，由本人另定。'}];
  assert.deepEqual(view(),desired);
  assert.equal(prompt(fa,bind(fa,'a','pa')).courierReplyCues,undefined);
  assert.equal(prompt(fb,bind(fb,'b','pb')).courierReplyCues,undefined);
  assert.equal(c.TM.NPC.ActionLedger.planView(cue,g.chars.find(x=>x.id==='l')),null);
  const blocked=P.submit(fa,{type:'memorial',sourcePlanId:cue.id,targetId:g.playerCharacterId,content:'不可越过这张提示签。'},{binding:lease});
  assert.equal(blocked.outcome,'blocked');
  assert.equal(P.submit(fa,{type:'memorial',sourcePlanId:cue.id,decision:'defer'},{binding:lease}).outcome,'blocked');
  const spare={id:'old-ordinary-pending-plan',intent:'普通未完事项'};
  const port=w.R.PublicHistory.portableWorld({...g,_npcPlans:[cue,spare],_savedNpcPlans:[cue,spare]});
  assert.deepEqual([...port._npcPlans],[spare]);assert.deepEqual([...port._savedNpcPlans],[spare]);
  assert.equal(JSON.stringify(privateState()),before);
  for(const key of ['autosave','slot_0']){
    const saved=(await db.api.load(key)).gameState.GM;
    assert.equal(saved.letters[0].status,'delivered');
    assert.equal(saved.letters[0]._refereeArrived.recipientOffice.tenure.appointment,'original-appointment');
    const portable=w.R.PublicHistory.portableWorld(saved);
    assert.equal(portable.letters[0]._refereeArrived,undefined);
    assert.equal(portable.letters[0].status,'delivered');
    assert.equal(saved.letters[0].reply,'');
    assert.equal(saved._edictTracker[0].status,'pending');
    const stored=(saved._npcPlans||[]).filter(p=>p.id===cue.id);
    assert.equal(stored.length,1);assert.equal(stored[0].status,'awaiting_courier_decision');
    for(const risk of [saved._memoryArchiveFull,saved._aiMemory,saved.shijiHistory])
      assert(!JSON.stringify(risk||[]).includes(title));
  }
  function reject(set,restore){
    set();assert.equal(papers(fa,lease),undefined);assert.equal(prompt(fa,lease).courierReplyCues,undefined);restore();
    assert.deepEqual(papers(fa,lease),expected);assert.deepEqual(view(),desired);
  }
  const edict=g.edicts.find(e=>e.id===id),track=g._edictTracker.find(t=>t.id===id),arrival=track.outcomes.at(-1);
  reject(()=>{edict.private=true;},()=>{delete edict.private;});
  reject(()=>{stamp.day++;},()=>{stamp.day--;});
  reject(()=>{track.outcomes.pop();},()=>{track.outcomes.push(arrival);});
  reject(()=>{slot.expiresTurn=g.turn;},()=>{delete slot.expiresTurn;});
  reject(()=>{registered.appointmentId='unrelated-appointment';},()=>{registered.appointmentId='original-appointment';});
  const originalOffice=stamp.recipientOffice;
  reject(()=>{delete stamp.recipientOffice;},()=>{stamp.recipientOffice=originalOffice;});
  // A normal acting appointment is real political authority for that office;
  // it does not carry this recipient's personal papers for a different office.
  const deputy=fa.officeTree[0].positions.find(p=>p.id==='pa');
  deputy.officeLeave={approved:true,delegateId:'l',startTurn:g.turn};
  slot.expiresTurn=g.turn;
  const acting=bind(fa,'l','pa');
  const other=prompt(fa,acting);
  assert.equal(other.actorId,'l');assert.equal(other.actingPositionId,'pa');
  assert(other.authority.some(a=>a.positionId==='pa'&&a.delegated===true));
  assert.equal(other.courierReplyCues,undefined);
  assert.equal(other.receivedCourtPapers,undefined);
  delete deputy.officeLeave;
  delete slot.expiresTurn;
  slot.actualHolders=[{characterId:'a',name:'甲代表',generated:true}];
  slot.officeLeave={approved:true,delegateId:'l',startTurn:g.turn};
  const sameDeskActing=prompt(fa,bind(fa,'l','pl'));
  assert(sameDeskActing.authority.some(a=>a.positionId==='pl'&&a.delegated===true));
  assert.equal(sameDeskActing.receivedCourtPapers,undefined);
  assert.equal(sameDeskActing.courierReplyCues,undefined);
  slot.actualHolders=[registered];delete slot.officeLeave;
  slot.expiresTurn=g.turn;
  const newOffice={id:'pl-new',name:'另任一职',holderId:'l',holder:'联络人',powers:{}};
  fa.officeTree[0].positions.push(newOffice);
  assert.equal(prompt(fa,bind(fa,'l','pl-new')).receivedCourtPapers,undefined);
  assert.equal(prompt(fa,bind(fa,'l','pl-new')).courierReplyCues,undefined);
  delete slot.expiresTurn;
  // The character can hold both posts without one login reading the other's material.
  assert.equal(prompt(fa,bind(fa,'l','pl-new')).receivedCourtPapers,undefined);
  assert.deepEqual(papers(fa,bind(fa,'l','pl')),expected);
  fa.officeTree[0].positions.pop();
  assert.deepEqual(prompt(fa,bind(fa,'l','pl')).courierReplyCues,desired);
  reject(()=>{g.letters.push({...g.letters[0]});},()=>{g.letters.pop();});
  const ui=c.__newui;
  reject(()=>{c.__newui={game:{perspective:()=>({previewing:true})}};},()=>{c.__newui=ui;});
  g._npcPlans.push({...cue});assert.equal(view(),undefined);g._npcPlans.pop();
  assert.equal((await turn()).state,'committed',w.errors.join('\n'));
  assert.equal(planRows().length,1);assert.deepEqual(view(),desired);
  assert.equal(g.letters[0].reply,'');assert.equal(g._edictTracker[0].status,'pending');
  B.retire();
  assert.equal(papers(),undefined);assert.equal(view(),undefined);
  assert.equal(w.online(),0);
}
run().then(()=>run(true)).then(()=>console.log('PASS actual delivery saves one private native recipient planning cue only; no public memory, paper or bypass; a failed pair rolls both back')).catch(e=>{console.error(e);process.exitCode=1;});
