#!/usr/bin/env node
// Full production script order; synthetic SC1 inputs go through the real writeBack and rollback owners.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
// Use the existing headless startup fixture without running its scenario assertions.
const harness = fs.readFileSync(path.join(__dirname, 'smoke-start-game-data-integrity.js'), 'utf8').replace(/^#![^\n]*\n/, '');
const startup = require('acorn').parse(harness, { ecmaVersion: 'latest' });
const loader = startup.body.find(node => node.type === 'FunctionDeclaration' && node.id.name === 'loadGame');
assert(loader, 'startup fixture must define loadGame');
const engine = new Function('require','__dirname','process',harness.slice(0, loader.end) +
  '\nreturn { loadGame, close: () => disposeGame() };')(require,__dirname,process);
const c=engine.loadGame(null);
const api=c.TMBattleTurn;
const army=(id,name,faction,soldiers)=>({id,name,faction,soldiers,size:soldiers,strength:soldiers,training:50,morale:80,
  type:'募兵',composition:[{type:'步军',count:soldiers}],_createdTurn:1});
function start(){
  api._clear();
  c.seed=JSON.stringify({sid:'atomic',turn:5,currentYear:1627,vars:{},conv:[],evtLog:[],qijuHistory:[],jishiRecords:[],biannianItems:[],
    chars:[{name:'甲君',isPlayer:true,faction:'甲朝',alive:true,id:'king'}],
    facs:[{id:'one',name:'甲朝',isPlayer:true},{id:'two',name:'乙部',treasury:{money:20000,grain:20000,cloth:3000}}],
    armies:[army('a','甲营','甲朝',8000),army('b','乙营','乙部',30000)],classes:[],parties:[],officeTree:[],events:[],memorials:[],
    turnChanges:{variables:[]},_turnReport:[],_turnChanges:[],_turnAiResults:{},guoku:{money:100000,grain:100000,cloth:10000},
    population:{military:{types:{}}},_yujiaQinzheng:true});
  vm.runInContext("GM=JSON.parse(seed);P.playerInfo={characterName:'甲君',factionName:'甲朝'};P.ai.sc18Lite=false;",c);
  c.GM.armies[0]._battleStance='delegate';
  return c.GM;
}
const capture=()=>c._tmCaptureEndTurnTransaction();
const cancel=t=>assert.equal(c._tmRollbackEndTurnTransaction(t,Error('cancel')),true);
const sc1=data=>c.TM.Endturn.AI.apply.writeBack({input:{},prompt:{sc:{}},subcalls:{},results:{sc1:data},
  apply:{},followup:{},record:{},meta:{errors:[],warnings:[],timing:{},retries:{}}});
const queue=(id='case1',loss=1000)=>sc1({battleResult:{battleId:id,winnerFactionId:'乙部',loserFactionId:'甲朝',
  attackerArmyId:'b',defenderArmyId:'a',casualties:{attacker:0,defender:loss},
  affectedArmies:[{armyId:'a',side:'defender',loss},{armyId:'b',side:'attacker',loss:0}]}});
const independent=()=>sc1({army_changes:[{name:'甲营',soldiers_delta:-123,reason:'另令裁军',sourceKind:'attrition',effectId:'march-1'}]});
const count=g=>g.armies[0].soldiers;
const history=g=>Array.from(g.battleHistory||[],r=>r.battleId);
const tests=[];
const test=(name,run)=>tests.push({name,run});
test('rollback + independent 8000→7877 does not become 6877',async()=>{
  const g=start(), t=capture();await queue();assert.equal(api._pending().length,1);
  cancel(t);assert.equal(count(g),8000);await independent();assert.equal(count(g),7877);
  await api.runPending(g);assert.equal(count(g),7877);assert.deepEqual(history(g),[]);
});
test('same-id replacement after rollback uses its corrected data once',async()=>{
  const g=start(), t=capture();await queue();cancel(t);await queue('case1',250);
  await api.runPending(g);await api.runPending(g);
  assert.equal(count(g),7750);assert.deepEqual(history(g),['case1']);
});
test('pre-click mirror is rebuilt with restored references; only the failed work is removed',async()=>{
  const g=start();await queue('kept',330);const t=capture();await queue();cancel(t);
  assert.equal(api._pending().length,1);assert.equal(api._pending()[0].playerArmies[0],g.armies[0]);
  assert.equal(g._pendingAbstractBattles.length,1);assert.equal(api._pending()[0].battleResult,g._pendingAbstractBattles[0]);
  await api.runPending(g);assert.deepEqual(history(g),['kept']);assert.equal(count(g),7670);
});
for(const mode of ['rollback','world','timeline','generation']) test('already dispatched queue ignores stale completion: '+mode,async()=>{
  const g=start(), t=capture();await queue();
  const prior=c.TMArmyUnits.learnUnknownTypes;let release;
  const paused=new Promise(r=>{release=r;});
  c.TMArmyUnits.learnUnknownTypes=()=>paused;
  try{
    const old=api.runPending(g);await Promise.resolve();
    if(mode==='rollback'){cancel(t);await queue('case1',90);}
    if(mode==='world')start();
    if(mode==='timeline'){g._timelineId='other';g._pendingAbstractBattles=[];}
    if(mode==='generation'){c._tmLoadGen=(c._tmLoadGen||0)+1;g._pendingAbstractBattles=[];}
    release();await old;
    assert.equal(count(g),8000);assert.deepEqual(history(g),[]);assert.equal(count(c.GM),8000);
    if(mode==='rollback'){
      assert.equal(g._pendingAbstractBattles.length,1);
      await api.runPending(g);assert.equal(count(g),7910);assert.deepEqual(history(g),['case1']);
    }
  }finally{release();c.TMArmyUnits.learnUnknownTypes=prior;}
});
(async()=>{
  const body=c.document.body;let pass=0;
  try{
    c.document.body=null;
    for(const t of tests){
      try{await t.run();pass++;console.log('PASS '+t.name);}
      catch(e){console.error('FAIL '+t.name+': '+e.stack);process.exitCode=1;}
    }
  }finally{c.document.body=body;engine.close();}
  console.log(JSON.stringify({pass,fail:tests.length-pass,total:tests.length}));
})().catch(e=>{console.error(e);process.exitCode=1;});
