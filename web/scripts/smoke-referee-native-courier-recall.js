'use strict';
const assert=require('node:assert/strict');
const {prepared}=require('./smoke-referee-native-dispatch');
const {installNative}=require('./smoke-referee-native-courier-delivery');
const {scripted}=require('./verify-referee-turn-official');
const {tick}=require('./lib-storage-read-deadlines');
const copy=x=>JSON.parse(JSON.stringify(x));

async function play(kind){
  const w=await prepared(),{c,B,db,game:g,id}=w;
  installNative(w,kind==='late'?30:2);
  c.renderLetterPanel=()=>{}; // The native on-click handler, not a fabricated assignment.
  let draws=0;
  const stock=c._ltDrawRecall;
  c._ltDrawRecall=l=>{draws++;return stock(l);};
  const step=()=>{
    const fixture=scripted(c,{});
    w.hook((conv,opt)=>fixture.judge(conv,opt));
    return B.run(B.request().ticket);
  };
  assert.equal((await step()).state,'committed',w.errors.join('\n'));
  const l=g.letters[0],date=l._deliveryDay;
  assert.equal(l.status,'traveling');assert.equal(g.turn,2);
  if(kind==='late'){
    assert(c.getCurrentGameDay()>=date);
    c._ltRecall(l.id);
    assert.equal(l._recallSent,undefined);
    assert.equal((await step()).state,'committed',w.errors.join('\n'));
    assert.equal(g.letters[0].status,'delivered');assert.equal(draws,0);
    return;
  }
  assert.equal(c.getCurrentGameDay(),2);assert(c.getCurrentGameDay()<date);
  if(kind==='borrowed'){
    c.__newui={game:{perspective:()=>({previewing:true})}};
    c._ltRecall(l.id);assert.equal(l._recallSent,undefined);assert.equal(draws,0);
    return;
  }
  const edict=copy(g.edicts),ordinary=kind==='ordinary';
  if(ordinary)g.letters.push({...l,id:'ordinary-out',_edictId:undefined,_refereeDispatch:undefined,content:'普通出函。'});
  const letter=ordinary?g.letters[1]:l;
  c._ltRecall(letter.id);
  assert.equal(letter._recallSent,true);assert.equal(letter.status,'traveling');
  assert.equal(letter._refereeRecall?.day,ordinary?undefined:2);
  if(!ordinary){
    const pending=copy(letter._refereeRecall);
    c._ltRecall(letter.id);assert.deepEqual(copy(letter._refereeRecall),pending);
  }
  if(kind==='tampered')letter._refereeRecall.timeline='wrong-timeline';
  if(kind==='private')g.edicts[0].private=true;
  const succeeds=kind==='hit'||ordinary;
  c.Math.random=()=>succeeds?0.001:0.999;
  const disk=[...w.worldBooks.backings.values()][0];
  if(kind==='abort')disk.options.holdWrites=true;
  const work=step();
  if(kind==='abort'){
    const next=async()=>{
      const until=Date.now()+4000;
      while(Date.now()<until){
        const tx=disk.transactions.find(t=>t.mode==='readwrite'&&!t.aborted&&!t.finished);
        if(tx)return tx;await tick();
      }
      throw Error(w.errors.join('\n')||'no canonical write');
    };
    (await next()).complete();const write=await next();
    assert.equal(letter._refereeRecallResult.recalled,false);
    disk.options.holdWrites=false;write.abort();
  }
  const result=await work;
  const refused=kind==='private'||kind==='tampered';
  const rolled=kind==='abort';
  assert.equal(result.state,rolled?'rolled-back':'committed',w.errors.join('\n'));
  assert.equal(draws,refused?0:1);
  if(rolled){
    assert.equal(g.letters[0]._refereeRecallResult,undefined);
    assert.equal(g.letters[0]._recallResolved,undefined);
    assert.equal(g.letters[0]._recallSent,true,'original click was already present in the before-turn world');
    for(const key of ['slot_0','autosave'])
      assert.equal((await db.api.load(key)).gameState.GM.letters[0]._refereeRecallResult,undefined);
    assert.equal(w.online(),0);
    return;
  }
  for(const key of ['slot_0','autosave']){
    const saved=(await db.api.load(key)).gameState.GM, out=saved.letters.find(x=>x.id===letter.id);
    assert.equal(out.status,succeeds?'recalled':'traveling');
    assert.equal(out._recallResolved,refused?undefined:true);
    assert.equal(out._refereeRecallResult?.recalled,refused||ordinary?undefined:succeeds);
    assert.equal(out.reply,'');assert.equal(saved._edictTracker[0].status,'pending');
    assert(saved._edictTracker[0].outcomes.every(r=>r.source!=='official-courier-arrival'));
    if(!refused)assert.deepEqual(copy(saved.edicts),edict,'postal recall never withdraws the edict');
  }
  if(!refused&&!succeeds&&!ordinary){
    assert.match(c._ltGetStatusText(g.letters[0],'out'),/未追回，原信仍在途/);
    while(c.getCurrentGameDay()<date)assert.equal((await step()).state,'committed',w.errors.join('\n'));
    assert.equal((await step()).state,'committed',w.errors.join('\n'));
    assert.equal(g.letters[0].status,'delivered','a verified failed recall cannot prevent actual future arrival');
    assert.equal(g.letters[0].reply,'');assert.equal(g._edictTracker[0].outcomes.filter(r=>r.source==='official-courier-arrival').length,1);
    assert.equal(draws,1,'no second withdrawal draw');
  }
  if(kind==='hit'){
    for(let i=0;i<2;i++)assert.equal((await step()).state,'committed',w.errors.join('\n'));
    assert.equal(g.letters[0].status,'recalled');assert.equal(draws,1);
    assert(g._edictTracker[0].outcomes.every(r=>r.source!=='official-courier-arrival'));
  }
  assert.equal(w.online(),0);
}
(async()=>{
  for(const kind of ['miss','hit','late','borrowed','private','tampered','ordinary','abort'])await play(kind);
  console.log('PASS original mailbox recall draw and actual dual saves distinguish successful, unsuccessful, expired, revoked or aborted recall without changing the edict or ordinary mail');
})().catch(e=>{console.error(e);process.exitCode=1;});
