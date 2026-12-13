#!/usr/bin/env node
'use strict';
const assert = require('node:assert/strict');
const {politicalFixture} = require('./lib-political-action-fixture');
let pass=0, fail=0;
function test(label, run) {
  try {
    const c=politicalFixture();
    c.GM.turn=6;
    c.GM.facs.push({id:'fc',name:'丙国'},{id:'fd',name:'丁国'});
    c.GM.treaties=[];
    c.GM.activeWars=[];
    run(c, c.TreatySystem, c.TM.FactionDiplomacy);
    pass++;console.log('PASS '+label);
  } catch(e) { fail++; console.error('FAIL '+label+': '+e.message.slice(0,240)); }
}
const allies = f => Array.from(f.aiStrategy?.alliances || []);
const defenders = c => Array.from(c.GM.activeWars, w=>w.defender);
test('立约即有盟，期限一到无需等清理，终止不复活', (c,T) => {
  const t=T.createTreaty('alliance','甲国','乙国',{},2);
  assert.deepEqual(allies(c.fa),['乙国']);
  assert.deepEqual(allies(c.fb),['甲国']);
  c.GM.turn=t.expiryTurn;
  assert.deepEqual(allies(c.fa),[]);
  T.cleanExpired();
  assert.equal(t.status,'expired');
  c.GM.turn--;
  assert.deepEqual(allies(c.fa),[]);
});
test('旧约 from/to、expiresTurn、剧本同盟和互防约共用盟友与应盟口径', (c,T,D) => {
  c.GM.treaties=[
    {from:'甲国',to:'乙国',title:'互援',type:'alliance',expiresTurn:7},
    {parties:['甲国','乙国'],type:'alliance',active:false},
    {parties:['甲国','丙国'],typeName:'同盟',type:'自定'},
    {parties:['甲国','丙国'],mutual_defense:true,typeName:'合纵'},
    {parties:['甲国','丁国'],type:'trade'}
  ];
  D.refreshCaches(c.GM);
  assert.deepEqual(allies(c.fa),['乙国','丙国']);
  c.CasusBelliSystem.declareWar('丁国','甲国','border');
  assert.deepEqual(defenders(c),['甲国','乙国','丙国']);
  c.GM.turn=7;
  assert.deepEqual(allies(c.fa),['丙国']);
  T.breakTreaty(c.GM.treaties[2],'丙国');
  assert.deepEqual(allies(c.fa),['丙国']);
  T.breakTreaty(c.GM.treaties[3],'甲国');
  assert.deepEqual(allies(c.fa),[]);
});
test('已废、到期、未生效、已亡或不存在的盟方不应盟', (c,T,D) => {
  c.GM.facs[2].destroyed=true;
  c.GM.treaties=['broken','expired','ended','dissolved','cancelled','inactive'].map(status=>({type:'alliance',parties:['甲国','乙国'],status}));
  c.GM.treaties.push({type:'alliance',parties:['乙国','甲国'],expiresTurn:6},
    {type:'alliance',parties:['甲国','乙国'],effectiveTurn:7},
    {type:'alliance',parties:['甲国','丙国']},{type:'alliance',parties:['甲国','不存在']});
  D.refreshCaches(c.GM);
  c.CasusBelliSystem.declareWar('丁国','甲国','border');
  assert.deepEqual(defenders(c),['甲国']);
  assert.deepEqual(allies(c.fa),[]);
  assert.equal(T.between('甲国','乙国').length,0);
});
test('同名旧约不猜，编号有效才指认；只有名号的战事不误拉同名势力', (c,T,D) => {
  c.GM.facs.push({id:'same',name:'乙国'});
  c.GM.treaties=[{type:'alliance',parties:['甲国','乙国']},
    {type:'alliance',parties:['甲国',{id:'missing',name:'丙国'}]},
    {type:'alliance',parties:['甲国',{id:'same',name:'乙国'}]}];
  D.refreshCaches(c.GM);
  assert.deepEqual(Array.from(c.fa.aiStrategy.allianceIds),['same']);
  c.CasusBelliSystem.declareWar('丁国','甲国','border');
  assert.deepEqual(defenders(c),['甲国']);
});
test('好感上涨不是结盟；不删真正威胁、不把旧盟友名单写回存档', c => {
  c.fa.aiStrategy={threats:['乙国']};
  c.TM.FactionActionEngine.ensureStrategy(c.fa,{},[{type:'diplomacy',payload:{targetFaction:'乙国',relationDelta:40}}]);
  assert.deepEqual(allies(c.fa),[]);
  assert.deepEqual(Array.from(c.fa.aiStrategy.threats),['乙国']);
  assert.equal(JSON.parse(JSON.stringify(c.fa.aiStrategy)).alliances,undefined);
});
test('读入已过旧版迁移的存档，删除三份陈旧名单、只读现约且不丢旧策略', (c,T,D) => {
  const B=c.TM.PoliticalActions;
  assert.equal(B.migrate().ok,true);
  c.fa.aiStrategy={alliances:['丙国'],allianceIds:['fc'],treatyAllianceIds:['fc'],posture:'守'};
  c.GM.treaties=[{title:'互援',type:'alliance',from:'甲国',to:'乙国'}];
  assert.equal(B.migrate().ok,true);
  assert.deepEqual(allies(c.fa),['乙国']);
  c.fa.aiStrategy.alliances.push('丁国');
  assert.deepEqual(allies(c.fa),['乙国']);
  const saved=JSON.stringify(c.GM);
  assert.deepEqual(JSON.parse(saved).facs[0].aiStrategy,{posture:'守'});
  c.GM=JSON.parse(saved);
  assert.equal(B.migrate().ok,true);
  assert.equal(JSON.stringify(c.GM),saved);
  assert.deepEqual(allies(c.GM.facs[0]),['乙国']);
  T.breakTreaty(c.GM.treaties[0],'乙国');
  assert.deepEqual(allies(c.GM.facs[0]),[]);
});
test('当前局与预览局分别认盟约，不看全局的期限或盟方', (c,T,D) => {
  const g=JSON.parse(JSON.stringify(c.GM));
  g.turn=2;
  g.treaties=[{type:'alliance',parties:['甲国','丙国'],expiresTurn:5}];
  D.refreshCaches(g);
  assert.deepEqual(allies(g.facs[0]),['丙国']);
  g.turn=5;
  assert.deepEqual(allies(g.facs[0]),[]);
});
console.log('faction-treaty-allies: '+pass+' passed, '+fail+' failed');
if(fail)process.exitCode=1;
