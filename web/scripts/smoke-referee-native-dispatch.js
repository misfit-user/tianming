'use strict';
const assert=require('node:assert/strict');
const {enter}=require('./lib-referee-rehearsal-storage');
const {scripted}=require('./verify-referee-turn-official');
const {tick}=require('./lib-storage-read-deadlines');
const copy=x=>JSON.parse(JSON.stringify(x));
const text='令联络人核查乡学账册。';
async function prepared({samePlace=false,foreign=false,ambiguous=false,nameless=false,mixed=false}={}){
  const w=await enter(),{c,game:g}=w;
  for(const f of ['tm-qiju-ledger.js','tm-edict-outcomes.js','tm-referee-write-civic.js','tm-referee-write-territory.js',
    'tm-referee-write-governance.js','tm-hongyan-edict-ui.js','tm-hongyan-office.js','tm-map-locations.js','tm-map-route-days.js'])
    c.load(f);
  const a=g.chars.find(x=>x.id===g.playerCharacterId),to=g.chars.find(x=>x.id==='l');
  Object.assign(g.playerInfo,{factionName:'甲国',playerRole:'君主',leaderIsPlayer:true,factionLeader:a.name,characterName:a.name});
  c.P.playerInfo=copy(g.playerInfo);
  a.location=g._capital='顺天府';to.location=samePlace?'顺天府':'应天府';
  g.mapData={regions:[
    {id:'capital',name:'顺天府',owner:'fa',currentOwner:'fa',controller:'fa',geographicCenter:[116.4,39.9],neighbors:['out']},
    {id:'out',name:'应天府',owner:'fa',currentOwner:'fa',controller:foreign?'fb':'fa',geographicCenter:[118.78,32.06],neighbors:['capital']}
  ]};
  if(ambiguous)g.mapData.regions.push({id:'double',name:'应天府',owner:'fa',currentOwner:'fa',controller:'fa'});
  c.getTSText=()=> '开成五年正月';
  c.getCurrentGameDay=()=> (g.turn-1)*30;
  c._getDaysPerTurn=()=>30;
  c._isSameLocation=(x,y)=>x===y;
  g.culturalWorks=[];g.qijuHistory=[];g.letters=[];g._edictTracker=[];
  c._edictEl=k=>k==='edict-polished-text'?{value:nameless?'令有司核查乡学账册。':mixed?text+'另行支银。':text}:null;
  c._applyPolishedEdict('replace');
  w.id=g.edicts.at(-1).id;
  const pair=scripted(c,{});
  w.hook((conv,opt)=>pair.judge(conv,opt));
  return w;
}
async function success(abort){
  const w=await prepared(),{c,B,db,game:g,id}=w,owner=g.playerCharacterId;
  assert(g.edicts.at(-1)._governanceOrigin);
  assert.equal(g.letters.length,0,'the actual original publish button does not fake dispatch');
  const before=copy(g.edicts),ink=copy(g.qijuHistory),known=c.calcLetterDays('顺天府','应天府','urgent');
  assert(c._ltRouteKm('顺天府','应天府')>0&&known>1);
  const disk=[...w.worldBooks.backings.values()][0];disk.options.holdWrites=true;
  const play=B.run(B.request().ticket);
  const pending=()=>disk.transactions.find(t=>t.mode==='readwrite'&&!t.aborted&&!t.finished);
  const next=async()=>{
    const end=Date.now()+4000;while(!pending()&&Date.now()<end)await tick();
    assert(pending(),w.errors.join('\n'));return pending();
  };
  (await next()).complete();const tx=await next();
  assert.equal(g.letters.length,1);
  const l=g.letters[0],t=g._edictTracker[0];
  assert.equal(l._edictId,id);assert.equal(t._letterIds.length,1);assert.equal(t._letterIds[0],l.id);
  assert.equal(l.toId,'l');assert.equal(l.fromId,owner);
  assert.equal(l._sentDay,0);assert.equal(l._deliveryDay,known);assert.equal(l._replyDay,known*2+3);
  assert.equal(l.status,'traveling');assert.equal(l.reply,'');assert.equal(t.status,'pending');
  assert.equal(t.progressPercent,0);
  assert.equal(t.outcomes.length,1);assert.equal(t.outcomes[0].coverage,'missing');
  assert.deepEqual(copy(t.outcomes[0].effects),[]);
  assert.deepEqual(copy(g.edicts),before);assert.deepEqual(copy(g.qijuHistory.filter(r=>r._edictRef===id)),ink);
  disk.options.holdWrites=false;if(abort)tx.abort();else tx.complete();
  assert.equal((await play).state,abort?'rolled-back':'committed',w.errors.join('\n'));
  if(abort){
    assert.deepEqual(copy(g.letters),[]);assert.deepEqual(copy(g._edictTracker),[]);
    assert.equal(await db.api.load('slot_0'),null);
  }else{
    for(const slot of ['slot_0','autosave']){
      const saved=(await db.api.load(slot)).gameState.GM;
      assert.deepEqual(copy(saved.letters),[copy(l)]);assert.deepEqual(copy(saved._edictTracker),[copy(t)]);
    }
    const pair=scripted(c,{});
    w.hook((conv,opt)=>pair.judge(conv,opt));
    assert.equal((await B.run(B.request().ticket)).state,'committed',w.errors.join('\n'));
    assert.equal(g.letters.length,1,'the original sealed dispatch cannot issue again next turn');
  }
  assert.equal(w.online(),0);
}
async function altered(kind){
  const w=await prepared(),{B,c,game:g,db}=w;
  const pair=scripted(c,{});
  let calls=0;
  w.hook((conv,opt)=>{
    if(++calls===1){
      assert.equal(g.letters.length,1);
      if(kind==='route')g.mapData.regions[1].controller='fb';
      else if(kind==='date')g.letters[0]._deliveryDay++;
      else g._edictTracker.push({id:'unrelated',_letterIds:[g.letters[0].id]});
    }
    return pair.judge(conv,opt);
  });
  assert.equal((await B.run(B.request().ticket)).state,'rolled-back');
  assert.equal(calls,1,'no further old evidence can be sent');
  assert.equal(g.letters.length,0);assert.equal(g._edictTracker.length,0);
  assert.equal(await db.api.load('slot_0'),null);assert.equal(await db.api.load('autosave'),null);
  assert.equal(w.online(),0);
}
async function rejected(input){
  const w=await prepared(input);
  const result=await w.B.run(w.B.request().ticket);
  assert.equal(result.state,'committed',w.errors.join('\n'));
  assert.equal(w.game.letters.length,0);assert.equal(w.game._edictTracker.length,0);
  assert.equal(w.online(),0);
}
if(require.main===module)(async()=>{
  await success(false);await success(true);
  for(const kind of ['route','date','alias'])await altered(kind);
  for(const input of [{samePlace:true},{foreign:true},{ambiguous:true},{mixed:true},{nameless:true}])await rejected(input);
  console.log('PASS exact original native education decree dispatches once in the isolated turn without certifying delivery; malformed or unauthorized sources stay unsent');
})().catch(e=>{console.error(e);process.exitCode=1;});

module.exports={prepared};
