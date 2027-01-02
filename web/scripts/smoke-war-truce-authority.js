#!/usr/bin/env node
'use strict';
// 经议约、自治事件、宣战与载入实测。不把约文里随手写的数字当成已议定的期限。
const assert = require('node:assert/strict');
const {official} = require('./lib-political-official-fixture');
const {politicalFixture} = require('./lib-political-action-fixture');
let pass=0,fail=0;
function test(label, fn, prefix) {
  try {
    const c=prefix?official(prefix):politicalFixture();
    c.load('tm-faction-war-events.js'); c.load('tm-endturn-apply.js');
    c.GM.activeWars=[]; c.GM.treaties=[]; c.GM.turn=5;
    fn(c,c.WarWeightSystem,c.TreatySystem,c.CasusBelliSystem);
    pass++; console.log('PASS '+label);
  } catch(e) { fail++; console.error('FAIL '+label+': '+e.message.slice(0,260)); }
}
function config(c,months) {
  c.P.diplomacyConfig={treatyTypes:[{id:'truce',name:'罢兵之约',durationMonths:months}]};
  c.turnsForMonths=n=>n*3;
}
function sign(c,turns) {
  const B=c.TM.PoliticalActions,D=c.TM.FactionDiplomacy;
  const res=D.recordProposals(c.fa,[{toFactionId:'fb',type:'peace',terms:'双方罢兵',durationTurns:turns}],c.GM.turn,
    {binding:B.bind(c.fa,'a',{actingPositionId:'pa',sourceId:'peace-draft'})});
  assert.equal(res.recorded,1);
  D.advance();
  const p=D.get(res.results[0].proposalId);
  const r=D.applyResponses(c.fb,[{proposalId:p.id,proposalVersion:p.version,decision:'accept'}],c.GM.turn,
    {binding:B.bind(c.fb,'b',{actingPositionId:'pb',sourceId:'peace-reply'})});
  assert.equal(r.resolved,1,JSON.stringify(r));
  return c.GM.treaties.at(-1);
}
for(const turns of [3,0]) test('明定双签和书 '+turns+' 回合：应盟随主战罢兵，不冒签也不另算期限',(c,W,T,CB)=>{
  config(c,7);
  c.GM.facs.push({id:'fc',name:'丙国'});
  T.createTreaty('alliance','乙国','丙国');
  assert.ok(CB.declareWar('甲国','乙国','claim').success);
  assert.equal(c.GM.activeWars.length,2);
  const t=sign(c,turns);
  assert.equal(t.signatures.length,2);
  assert.equal(c.GM.activeWars.length,0);
  assert.equal(W.truceUntil('甲国','丙国'),turns?8:-1);
  assert.equal(T.between('甲国','丙国').length,0);
  assert.equal(T.between('乙国','丙国').length,1);
  c.GM=JSON.parse(JSON.stringify(c.GM)); W.deserialize(c.GM._warTruces,c.GM);
  assert.equal(W.truceUntil('甲国','丙国'),turns?8:-1);
  assert.equal(c.GM.treaties.length,2);
});
for (const [turns,expected] of [[3,3],[undefined,21],[0,0]]) {
  test('双方签署议和，议定回合优先；未明定才折算剧本月数：'+String(turns),(c,W,T,CB)=>{
    config(c,7);
    assert.ok(CB.declareWar('甲国','乙国','none').success);
    const t=sign(c,turns);
    assert.equal(t.durationTurns,expected);
    assert.equal(t.terms.durationTurns,expected);
    assert.equal(t.signatures.length,2);
    assert.equal(c.GM.activeWars.length,0);
    assert.equal(W.truceUntil('乙国','甲国'),expected?5+expected:-1);
    assert.deepEqual(Object.keys(W.serialize().truces),[]);
    c.GM.turn=expected?4+expected:10000;
    assert.equal(CB.declareWar('乙国','甲国').success,false);
    if (expected) { c.GM.turn++; assert.equal(W.hasTruce('甲国','乙国'),false); }
    else { assert.equal(W.truceState('甲国','乙国').permanent,true); T.breakTreaty(t,'乙国'); }
    assert.equal(CB.declareWar('甲国','乙国').success,true);
  });
}
test('立停战约即禁战，毁最后一份才解禁；其余各约和签署凭据不受影响',(c,W,T,CB)=>{
  const small=T.createTreaty('truce','甲国','乙国',{},2);
  const long=T.createTreaty('truce','乙国','甲国',{},9);
  const trade=T.createTreaty('trade','乙国','甲国');
  assert.equal(W.truceUntil('甲国','乙国'),14);
  assert.equal(CB.declareWar('甲国','乙国').success,false);
  T.breakTreaty(long,'乙国');
  assert.equal(W.truceUntil('甲国','乙国'),7);
  assert.equal(small.active,true);
  assert.equal(W.addTruce('甲国','乙国',50),false);
  T.breakTreaty(small,'甲国');
  assert.equal(W.truceUntil('甲国','乙国'),0);
  assert.equal(trade.active,true);
});
test('当局模板改名、缺期限用十二个月；写明 0 才不限期，跨存读和明示背约都认',(c,W,T,CB)=>{
  config(c,null);
  const a=T.createTreaty('truce','甲国','乙国');
  assert.equal(a.expiryTurn,41);
  assert.equal(W.hasTruce('甲国','乙国'),true);
  T.breakTreaty(a,'乙国'); config(c,0);
  const apply=c.TM.Endturn.AI.apply;
  assert.equal(apply.routeFactionEventPact({actor:'甲国',target:'乙国',action:'停战',result:'双方签署停战协定',diplomaticOutcome:{kind:'truce',state:'effective'}}),true);
  const save=JSON.stringify(c.GM);
  c.GM=JSON.parse(save); W.deserialize(c.GM._warTruces,c.GM);
  assert.equal(W.truceUntil('甲国','乙国'),-1);
  assert.equal(CB.declareWar('甲国','乙国').success,false);
  assert.equal(apply.landFactionWarDeclare({attacker:'甲国',defender:'乙国',breach:'撕毁停战协定'}),true);
  assert.equal(W.hasTruce('甲国','乙国'),false);
  assert.equal(c.GM.activeWars.length,1);
  assert.equal(c.GM.treaties[1].brokenBy,'甲国');
  assert.ok(!JSON.stringify(c.GM.evtLog).includes('第-1回合'));
  assert.equal(c.GM.evtLog.filter(e=>e.type==='违约').length,0,'同一份停战约不重复记毁约');
});
test('单独罢兵按当局模板；永久禁战跨整局存取，不虚构双签和书',(c,W,T,CB)=>{
  for(const months of [7,0]) {
    config(c,months);
    CB.endWar(CB.declareWar('甲国','乙国','holy').war);
    const save=JSON.stringify(c.GM);
    c.GM=JSON.parse(save); W.deserialize(c.GM._warTruces,c.GM);
    assert.equal(W.truceUntil('甲国','乙国'),months?26:-1);
    assert.equal(W.cleanTruces(),0);
    assert.equal(JSON.stringify(c.GM),save);
    assert.equal(c.GM.treaties.length,0);
    assert.equal(W.removeTruce('乙国','甲国'),true);
    assert.equal(W.hasTruce('甲国','乙国'),false);
  }
});
test('只读旧档不改键；按编号辨同名与改名；不跨世界查询，不认未来约',(c,W,T,CB)=>{
  const g={turn:5,facs:[{id:'fa',name:'甲改名'},{id:'fb',name:'乙国'},{id:'fc',name:'乙国'}],
    treaties:[{fromId:'fa',toId:'fb',from:'甲国',to:'乙国',type:'truce',expiresTurn:17},
      {fromId:'fa',toId:'fc',from:'甲国',to:'乙国',type:'truce',effectiveTurn:10,expiryTurn:22}]};
  const before=JSON.stringify(g);
  assert.equal(W.truceUntil(g.facs[0],g.facs[1],g),17);
  assert.equal(W.truceUntil(g.facs[0],g.facs[2],g),0);
  assert.equal(W.truceUntil('甲改名','乙国',g),0);
  assert.equal(W.truceUntil('甲国','乙国'),0);
  assert.equal(JSON.stringify(g),before);
});
for(const prefix of ['天启','晚唐','绍宋']) test(prefix+'官方旧档长短冲突，去旧抄本后不复活；独立旧停战保留。',(c,W)=>{
  const g=c.GM;
  const [a,b,d]=g.facs.filter(f=>f.id&&f.name&&g.facs.filter(x=>x.name===f.name).length===1);
  const key=[a.name,b.name].sort().join('|'), other=[a.name,d.name].sort().join('|');
  g.treaties=[{type:'truce',parties:[a.name,b.name],expiryTurn:17,startTurn:5}];
  g._warTruces={truces:{[key]:41,[other]:30}};
  const old=JSON.stringify(g);
  assert.equal(W.truceUntil(a,b,g),17); assert.ok(JSON.stringify(g)===old);
  W.deserialize(g._warTruces,g);
  const once=JSON.stringify(g);
  assert.deepEqual(Object.keys(g._warTruces.truces),[other]);
  c.GM=JSON.parse(once);
  W.deserialize(c.GM._warTruces,c.GM); assert.ok(JSON.stringify(c.GM)===once);
  c.GM.turn=17; assert.equal(W.hasTruce(a,b),false); assert.equal(W.hasTruce(a,d),true);
},prefix);
console.log('war-truce-authority: '+pass+' passed, '+fail+' failed');
if(fail)process.exitCode=1;
