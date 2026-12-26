'use strict';
const assert=require('node:assert/strict');
const {strategyFixture}=require('./lib-local-strategy-fixture');
function scene(){
  const c=strategyFixture({modules:['tm-local-diplomacy-ai.js']});
  c.region('fort').underSiege=false;c.region('fort').borderRisk=0;c.b.location='邻城';
  c.GM.activeWars=[{id:'border-war',attacker:'甲国',defender:'乙国',startTurn:1,status:'active'}];
  c.fa._fiscalCrisis=true;
  return c;
}
let n=0;
function test(name,fn){fn();n++;console.log('PASS '+name);}
test('送达、批准、生效与发件人收到回告各有凭证，跨读档不重复立约',()=>{
  const c=scene(),D=c.TM.FactionDiplomacy;
  const before=JSON.stringify(c.GM);assert.equal(c.plan().choices[0].proposal.type,'peace');
  assert.equal(before===JSON.stringify(c.GM),true,'preview must not modify world');
  assert.equal(c.tick().actions[0].outcome,'submitted');
  assert(!D.inputView(c.b,c.fb).length);assert.equal(c.GM.activeWars.length,1);
  assert(!c.GM.treaties?.length);c.GM=JSON.parse(JSON.stringify(c.GM));
  c.advance();const p=c.GM.facs[1]._incomingProposals[0];assert.equal(p.status,'pending');
  assert.equal(c.tick().actions[0].outcome,'completed');assert.equal(p.status,'accepted');
  assert.equal(c.GM.treaties.length,1);assert.equal(c.GM.treaties[0].signatures.length,2);
  assert.equal(c.GM.activeWars.length,0);
  assert.equal(c.GM._npcActionState.localStrategy.active.length,1,'sender has not received the result');
  assert.equal(c.tick().skipped,'already_evaluated');
  c.advance();c.tick();assert.equal(c.GM._npcActionState.localStrategy.active.length,0);
  assert.equal(c.GM.treaties.length,1);assert.equal(c.GM.facs[0].aiStrategy.goals[0].status,'achieved');
  assert.equal(c.apiAttempts.length,0);
});
test('关系表与势力战况也能形成公开压力，停战期及隐藏战争不会触发进攻',()=>{
  const c=scene(),g=c.GM;g.activeWars[0].hidden=true;assert.equal(c.TM.LocalArmyAI.wars(g).size,0);
  g.factionRelations=[{from:'fa',to:'fb',type:'war',value:-90}];assert.equal(c.TM.LocalArmyAI.wars(g).get('fa')[0],c.fb);
  g.treaties=[{type:'truce',parties:['甲国','乙国'],active:true,expiryTurn:4}];assert.equal(c.TM.LocalArmyAI.wars(g).size,0);
  g.turn=6;g.treaties=[];g.factionRelations=[];
  c.fa.warState={active:[{enemy:'乙国'}]};assert.equal(c.TM.LocalArmyAI.wars(g).get('fb')[0],c.fa);
  c.fa.warState.active[0].visibility='private';assert.equal(c.TM.LocalArmyAI.wars(g).size,0);
});
test('强势一方可以拒绝，原来战事继续，发件人收悉后不刷同样的交涉',()=>{
  const c=scene();c.GM.armies.push(c.force('other','乙军','邻城','步兵',10000,{faction:'乙国',factionId:'fb',commander:'乙代表',commanderId:'b'}));
  c.b.ambition=98;c.tick();c.advance();assert.equal(c.plan().choices[0].proposal.decision,'reject');
  c.tick();assert.equal(c.fb._incomingProposals[0].status,'rejected');assert.equal(c.GM.activeWars.length,1);
  c.advance();c.tick();assert.equal(c.fb._incomingProposals.length,1);assert(!c.GM.treaties?.length);
});
test('原权力过期、玩家接管或文书附有其他条件时不可擅自同意',()=>{
  for(const kind of ['player','expired','extra','text']){
    const c=scene();c.tick();const p=c.fb._incomingProposals[0];
    if(kind==='player'){c.b.isPlayer=true;c.fb.isPlayer=true;c.GM.playerInfo={factionId:'fb',characterId:'b'};}
    if(kind==='expired')c.fb.officeTree[0].positions[0].expiresTurn=2;
    if(kind==='extra')p.versions[0].terms.obligations.push({amount:200,kind:'tribute'});
    if(kind==='text')p.versions[0].terms.text+='另割两郡。';
    c.advance();c.tick();assert.equal(p.status,'pending',kind);assert(!c.GM.treaties?.length);
    assert.equal(c.GM.activeWars.length,1);assert.equal(c.apiAttempts.length,0);
  }
});
test('双向反提案必须重新送达，旧版签名不计入新约',()=>{
  const c=scene(),B=c.TM.PoliticalActions,D=c.TM.FactionDiplomacy;
  c.b.ambition=90;
  const r=D.recordProposals(c.fa,[{type:'nonaggression',toFactionId:'fb',terms:c.TM.LocalDiplomacyAI.clauses.nonaggression,durationTurns:40}],1,
    {binding:B.bind(c.fa,c.a.id,{sourceId:'test-talk',actingPositionId:'pa'})});
  assert.equal(r.recorded,1);c.GM.activeWars=[];c.advance();
  const p=D.get(r.results[0].proposalId);
  assert.equal(c.plan().choices.find(o=>o.actorId==='b').proposal.decision,'counter');
  c.tick();assert.equal(p.version,2);assert(!c.GM.treaties?.length);
  assert.equal(p.knowledge.a,1);c.advance();c.tick();assert.equal(c.GM.treaties.length,1);
  assert(c.GM.treaties[0].signatures.every(s=>s.version===2));assert.equal(c.apiAttempts.length,0);
});
console.log('PASS diplomacy strategy '+n);
