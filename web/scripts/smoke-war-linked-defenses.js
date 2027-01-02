#!/usr/bin/env node
'use strict';
const assert=require('node:assert/strict');
const {politicalFixture}=require('./lib-political-action-fixture');
let pass=0,fail=0;
function test(label, fn) {
  try {
    const c=politicalFixture();
    c.load('tm-faction-war-events.js'); c.load('tm-endturn-apply.js');
    c.GM.facs.push({id:'fc',name:'丙国'},{id:'fd',name:'丁国'},{id:'fe',name:'戊国'});
    c.GM.activeWars=[]; c.GM.treaties=[];
    c.TreatySystem.createTreaty('alliance','乙国','丙国');
    c.TreatySystem.createTreaty('alliance','乙国','丁国');
    fn(c,c.WarWeightSystem,c.TreatySystem,c.CasusBelliSystem);
    pass++; console.log('PASS '+label);
  } catch(e) { fail++; console.error('FAIL '+label+': '+e.message.slice(0,220)); }
}
test('一主两从，跨存读及盟约到期仍认原战；后签的新盟不连坐',(c,W,T,CB)=>{
  const main=CB.declareWar('甲国','乙国','holy').war;
  const free=CB.declareWar('甲国','戊国','border').war;
  assert.equal(c.GM.activeWars.length,4);
  c.GM=JSON.parse(JSON.stringify(c.GM));
  c.GM.turn+=40; T.cleanExpired();
  T.createTreaty('alliance','乙国','戊国');
  CB.endWar(main.id);
  assert.equal(JSON.stringify(c.GM.activeWars),JSON.stringify([free]));
  for(const party of ['乙国','丙国','丁国'])assert.equal(W.truceUntil(party,'甲国'),c.GM.turn+12);
  assert.equal(W.truceUntil('戊国','甲国'),0);
});
test('应盟军单独议和，不倒推主战、不波及另一盟军',(c,W,T,CB)=>{
  const main=CB.declareWar('甲国','乙国').war;
  CB.endWar(c.GM.activeWars[1]);
  assert.equal(c.GM.activeWars.length,2);
  assert.equal(c.GM.activeWars[0],main);
  assert.equal(c.GM.activeWars[1].defender,'丁国');
  assert.equal(W.hasTruce('甲国','乙国'),false);
  const until=W.truceUntil('甲国','丙国'); c.GM.turn++;
  CB.endWar(main);
  assert.equal(W.truceUntil('甲国','丙国'),until);
  assert.equal(c.GM.activeWars.length,0);
});
test('同攻方的另一主战、应盟战及既有独立战争均照旧',(c,W,T,CB)=>{
  T.breakTreaty(c.GM.treaties[0],'乙国');
  const early=CB.declareWar('甲国','丙国').war;
  T.createTreaty('alliance','乙国','丙国');
  const main=CB.declareWar('甲国','乙国').war;
  assert.ok(main && early);
  c.GM.facs.push({id:'ff',name:'己国'});
  T.createTreaty('alliance','戊国','己国');
  const other=CB.declareWar('甲国','戊国').war;
  const assist=c.GM.activeWars.at(-1);
  CB.endWar(main);
  assert.deepEqual(c.GM.activeWars,[early,other,assist]);
  assert.equal(W.hasTruce('甲国','丙国'),false);
  assert.equal(W.hasTruce('甲国','丁国'),true);
});
test('旧档仅应盟标记、缺主战号、同号但方向或时间错，均不得猜测',(c,W,T,CB)=>{
  const main=CB.declareWar('甲国','乙国').war;
  const linked=c.GM.activeWars[1];
  assert.equal(linked.parentWarId,main.id);
  const legacy=[
    {attacker:'甲国',defender:'戊国',casusBelli:'mutual_defense',startTurn:c.GM.turn,_alliedWar:true},
    {...linked,id:'later',startTurn:main.startTurn+1},
    {...linked,id:'reversed',attacker:'丙国',defender:'甲国'},
    {...linked,id:'wrong',defendingFor:'戊国'},
    {...linked,id:'no-kind',casusBelli:'claim'},
    {...linked,id:'closed',status:'ended'},
    {...linked,id:'independent',_alliedWar:false}
  ];
  c.GM.activeWars.push(...legacy);
  CB.endWar(main);
  assert.deepEqual(c.GM.activeWars,legacy);
  assert.equal(W.hasTruce('戊国','甲国'),false);
  assert.equal(W.hasTruce('丙国','甲国'),false,'独立战仍在，不能报两方全停');
  assert.equal(W.hasTruce('丁国','甲国'),true);
});
test('重号主战按对象结束，相关性有歧义的应盟战不自动停',(c,W,T,CB)=>{
  const main=CB.declareWar('甲国','乙国').war;
  c.GM.activeWars.push({...main,defender:'戊国'});
  const others=c.GM.activeWars.slice(1);
  CB.endWar(main.id); assert.equal(c.GM.activeWars.length,4);
  CB.endWar(main);
  assert.deepEqual(c.GM.activeWars,others);
  assert.equal(W.hasTruce('甲国','丙国'),false);
});
test('批量议和前就要认清关联，不让前一场移除后才变唯一的重号误停应盟战',(c,W,T,CB)=>{
  const main=CB.declareWar('甲国','乙国').war;
  const others=c.GM.activeWars.slice(1);
  c.GM.activeWars.unshift({...main,attacker:'乙国',defender:'甲国'});
  const result=c.TM.Endturn.AI.apply.landFactionWarPeace({from:'甲国',to:'乙国'});
  assert.equal(result,true);
  assert.deepEqual(c.GM.activeWars,others);
  assert.equal(W.hasTruce('甲国','丙国'),false);
});
test('战果达标也收束这一组，不以当前盟约重新猜测',(c,W,T,CB)=>{
  c.load('tm-military.js');
  const main=CB.declareWar('甲国','乙国').war;
  main.warScore=94;
  c.MilitarySystems.applyBattleResult({winnerFaction:'甲国',loserFaction:'乙国',warScoreDelta:7},c.GM);
  assert.equal(c.GM.activeWars.length,0);
  assert.equal(W.hasTruce('甲国','丙国'),true);
  assert.equal(W.hasTruce('甲国','丁国'),true);
});
test('自治议和处理应盟战途中报错，主战、应盟战、禁战和约文一起回滚',(c,W,T,CB)=>{
  CB.declareWar('甲国','乙国');
  const before=JSON.stringify(c.GM);
  const emit=c.addEB;
  c.addEB=(kind,text)=>{ if(text.includes('丁国')&&text.includes('停战'))throw Error('盟军撤兵失败'); emit(kind,text); };
  const result=c.TM.Endturn.AI.apply.routeFactionEventPact({actor:'甲国',target:'乙国',action:'讲和',result:'双方签署停战协定',diplomaticOutcome:{kind:'truce',state:'effective'}});
  assert.match(String(result),/盟军撤兵失败/);
  assert.ok(JSON.stringify(c.GM)===before);
});
console.log('war-linked-defenses: '+pass+' passed, '+fail+' failed');
if(fail)process.exitCode=1;
