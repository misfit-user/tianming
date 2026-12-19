'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const copy=x=>JSON.parse(JSON.stringify(x));
const scripts=(...names)=>names.map(x=>[x,fs.readFileSync(path.join(__dirname,'..',x),'utf8')]);
const sources=scripts('tm-referee-rehearsal-storage.js','tm-ai-infra.js','tm-border-invasion.js','tm-party-inference.js');
const shelf='a'.repeat(32);
const silent={log(){},info(){},warn(){},debug(){},error(){}};
function setup(offline,{border=true,party=true,ordinaryMissingAI=false}={}){
  const province={name:'蓟州',borderRisk:80},effects=[],calls=[],jobs=[];
  const patches=new Map(),c={
    console:silent,URL,setTimeout,clearTimeout,
    location:new URL(offline?'http://tm-referee-'+shelf+'.localhost:18407':'http://localhost:18407'),
    // Same marker in both cases; only the real isolation storage origin gives it meaning.
    __tmRefereeOfflineShelf:shelf,
    P:{ai:{key:offline?'':'ordinary-fixed-fixture',url:offline?'':'http://localhost/fixed-only',model:'fixture'},conf:{borderInvasionEnabled:border,partyInferenceEnabled:party}},
    GM:{turn:1,adminHierarchy:{player:{}},_edictTracker:[],armies:[],memorials:[],
      facs:[{id:'enemy',name:'后金',strength:80,playerRelation:-90},
        {id:'quiet',name:'漠南',strength:55,playerRelation:20}],
      parties:[{name:'东林',leader:'甲',status:'active',influence:60,cohesion:66,ideology:'清流',currentAgenda:'察吏'},
        {name:'旧党',disposedTurn:1,status:'湮灭',influence:2,cohesion:3}],
      partyState:{'东林':{influence:60,cohesion:66,officeCount:1,historyLog:[]}},
      classes:[{name:'士绅',demands:'减赋',influence:40,satisfaction:52}],
      chars:[{id:'person-a',name:'甲',alive:true,party:'东林'}]},
    localStorage:{getItem:k=>patches.get(k)||null,setItem:(k,v)=>patches.set(k,String(v)),removeItem:k=>patches.delete(k)},
    IntegrationBridge:{getLeafDivisions:()=>[province]},
    addEB:(...args)=>effects.push(args),
    _enqueuePostTurnJob:(id,run)=>jobs.push({id,run}),
    // There is no permitted real transport in this fixture.
    fetch:()=>assert.fail('unexpected fetch'),XMLHttpRequest:()=>assert.fail('unexpected XMLHttpRequest')
  };
  c.window=c;vm.createContext(c);
  require('./lib-faction-views-runtime').install(c,'明');
  for(const [name,source] of sources)vm.runInContext(source,c,{filename:name});
  assert.equal(c.TM.RefereeRehearsalStorage.name,offline?shelf:'');
  c.callAI=ordinaryMissingAI?undefined:async(_a,_b,_c,_d,opts)=>{
    calls.push(opts?.id);
    if(offline)throw Object.assign(Error('test barrier: no real call for rehearsal'),{code:'REFEREE_OFFLINE_ONLY'});
    if(opts.id==='party-identity')return JSON.stringify({parties:[{name:'东林',creed:'普通模式按原演绎'}]});
    if(opts.id==='party-inference')return JSON.stringify({parties:[{name:'东林',actions:[{type:'propaganda',influenceDelta:3}]}]});
    return JSON.stringify({moves:[]});
  };
  const turn=()=>{
    const report=c.SettlementPipeline.runBySchedule('perturn',{turn:c.GM.turn,isSubTick:false});
    assert.deepEqual(Array.from(report.map(x=>[x.id,x.ok])),[['borderInvasion',true],['partyInference',true]]);
    return jobs.splice(0);
  };
  const drain=async batch=>{for(const job of batch)await job.run();};
  return {c,g:c.GM,province,effects,calls,jobs,turn,drain};
}
const borderOnly=()=>setup(true,{party:false});
const partyOnly=()=>setup(true,{border:false});
async function isolatedBorder(){
  const x=borderOnly();
  const scheduled=[];
  for(let t=1;t<=3;t++){
    x.g.turn=t;
    const batch=x.turn();
    scheduled.push(...batch.map(j=>j.id));await x.drain(batch);
    assert.equal(x.g.armies.length,t===3?1:0,'isolated route must use the pre-existing three-high-risk threshold');
  }
  assert.deepEqual(scheduled,[],'old border supplement must never queue');
  assert.deepEqual(x.calls,[],'no old model request');
  assert.equal(x.g._invInferTurn,undefined,'not a model run');
  const army=x.g.armies[0];assert.equal(army.faction,'后金');assert.equal(army.location,'蓟州');
  assert.equal(army.soldiers,84000);
  assert.equal(x.province._invRiskStreak,0);
  x.province.borderRisk=20;
  x.g.turn=4;x.turn();assert(!army.disbanded);
  x.g.turn=5;x.turn();assert.equal(army.disbanded,true);
  assert.equal(x.g.facs[0]._invCooldownUntil,11);
  assert.equal(await x.c.TM.BorderInvasion.tickAI(x.g),null,'direct or stale queued model branch also refuses');
  assert.deepEqual(x.calls,[]);
}
function partyLedger(g){
  const out=copy({parties:g.parties,partyState:g.partyState,classes:g.classes,memorials:g.memorials,chronicle:g._chronicle});
  for(const row of [...out.parties,...out.classes])delete row._identity;
  return out;
}
function assertFallback(g){
  assert.deepEqual(copy(g.parties[0]._identity),{creed:'清流',stance:'持重守正',agenda:'察吏',
    redlines:'不容异党专朝·护党人进退',_identityFallback:true});
  assert.deepEqual(copy(g.classes[0]._identity),{creed:'减赋',voice:'恳切陈情',_identityFallback:true});
  assert.equal(g.parties[1]._identity,undefined,'retired parties do not get a new identity');
}
async function isolatedParty(){
  const x=partyOnly(),base=partyLedger(x.g),pi=x.c.TM.PartyInference;
  const queued=x.turn();await x.drain(queued);
  assert.deepEqual(queued.map(j=>j.id),[],'do not queue old party inference');
  assert.equal(pi.aiOn(),false);
  assertFallback(x.g);assert.deepEqual(partyLedger(x.g),base);
  const identity=x.g.parties[0]._identity;
  x.g.turn=2;await x.drain(x.turn());await pi.tickInference(x.g);
  assert.equal(x.g.parties[0]._identity,identity,'a known identity is not replaced');
  assert.equal(x.g._partyInferTurn,undefined,'no fabricated per-turn AI success');
  assert.deepEqual(x.calls,[]);assert.deepEqual(x.effects,[]);
  const noActive=partyOnly();noActive.g.parties=[];
  await noActive.drain(noActive.turn());
  assert.equal(noActive.g.classes[0]._identity,undefined,'the existing scheduler does not queue a party-free world');
  const off=setup(true,{border:false,party:false});
  await off.drain(off.turn());await off.c.TM.PartyInference.tickInference(off.g);
  assert.equal(off.g.parties[0]._identity,undefined);assert.deepEqual(off.calls,[]);
}
async function isolatedPartyDirect(){
  const direct=partyOnly(),before=partyLedger(direct.g);
  assert.equal((await direct.c.TM.PartyInference.forgeIdentity(direct.g)).fallback,true);
  assertFallback(direct.g);assert.deepEqual(partyLedger(direct.g),before);assert.deepEqual(direct.calls,[]);
  const fromTick=partyOnly();
  await fromTick.c.TM.PartyInference.tickInference(fromTick.g);
  assertFallback(fromTick.g);assert.deepEqual(fromTick.calls,[]);
}
async function keylessBorder(){
  const x=setup(false,{party:false});
  x.c.P.ai={key:'',url:'',model:''};
  x.c._getAITier=()=>({key:'',url:'',tier:'primary'});
  x.province._invRiskStreak=2;
  assert.deepEqual(x.turn(),[],'the actual ordinary keyless settlement must not reserve a model job');
  assert.equal(x.g._invInferTurn,undefined);
  assert.equal(x.g.armies.filter(a=>a._borderInvasion).length,1,'use only the existing local threshold decision');
  assert.equal(await x.c.TM.BorderInvasion.tickAI(x.g),null);
  assert.deepEqual(x.calls,[]);
  const y=setup(false,{party:false});
  let current={key:'second-fixed-fixture',url:'http://localhost/fixed-only',model:'fixture'},tiers=[];
  y.c.P.ai={key:'',url:'',model:''};
  y.c._useSecondaryTier=()=>true;
  y.c._getAITier=tier=>{tiers.push(tier);return current;};
  const pending=y.turn();assert.deepEqual(pending.map(j=>j.id),['borderInvasionAI']);
  await y.drain(pending);
  assert.deepEqual(y.calls,['border-invasion-ai']);assert(tiers.every(t=>t==='secondary'));
  y.g.turn++;
  const queued=y.turn();assert.deepEqual(queued.map(j=>j.id),['borderInvasionAI']);
  current={key:'',url:'',model:''};
  await y.drain(queued);assert.deepEqual(y.calls,['border-invasion-ai'],'recheck the actual configuration before a queued request');
}
async function ordinary(){
  const x=setup(false);
  const batch=x.turn();
  assert.deepEqual(batch.map(j=>j.id),['borderInvasionAI','partyInference']);
  await x.drain(batch);
  assert.deepEqual(x.calls,['border-invasion-ai','party-identity','party-inference']);
  assert.equal(x.g.armies.length,0);
  assert.equal(x.g._invInferTurn,1);
  assert.equal(x.g._partyInferTurn,1);
  assert.equal(x.g.parties[0]._identity.creed,'普通模式按原演绎');
  assert.equal(x.g.parties[0].influence,63,'ordinary model outcome still applies');
  assert.deepEqual(x.turn(),[],'ordinary already scheduled round stays idempotent');
  const old=setup(false,{border:false,ordinaryMissingAI:true});
  assert.deepEqual(old.turn(),[]);
  assert.equal(old.g.parties[0]._identity,undefined,'ordinary no-driver scheduling remains as before');
  await old.c.TM.PartyInference.forgeIdentity(old.g);assertFallback(old.g);
}
(async()=>{
  const faults=[];
  for(const step of [isolatedBorder,isolatedParty,isolatedPartyDirect,keylessBorder,ordinary]){
    try{await step();console.log('PASS '+step.name);}
    catch(e){faults.push(step.name);console.error(step.name,e.stack||e);}
  }
  assert.deepEqual(faults,[],'actual offline and ordinary routing');
  console.log('PASS real per-turn border and party routing: isolated templates and deterministic effects; normal legacy model paths unchanged');
})().catch(e=>{console.error(e);process.exitCode=1;});
