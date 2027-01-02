#!/usr/bin/env node
'use strict';
const assert = require('node:assert/strict');
const {politicalFixture} = require('./lib-political-action-fixture');
let pass=0, fail=0;
function test(label, fn) {
  try {
    const c=politicalFixture();
    c.load('tm-faction-war-events.js');
    c.load('tm-endturn-apply.js');
    c.GM.activeWars=[];
    c.GM.treaties=[];
    const route=(kind,extra)=>c.TM.Endturn.AI.apply.routeFactionEventPact({actor:'甲国',target:'乙国',action:'互换文书',...(kind&&{diplomaticOutcome:{kind,state:'effective'}}),...extra});
    fn(c, route);
    pass++; console.log('PASS '+label);
  } catch(e) { fail++; console.error('FAIL '+label+': '+e.message.slice(0,240)); }
}
test('逐年遣使朝贡只算叙事，不立空约、不构造宗主、不改钱粮', (c,route)=>{
  const before=JSON.stringify(c.GM.facs);
  for(let i=0;i<9;i++){route('',{action:'遣使朝贡'}); c.GM.turn++;}
  assert.equal(c.GM.treaties.length,0);
  assert.equal(JSON.stringify(c.GM.facs),before);
});
test('自治事件不重签，反向重复不换约期或约文，旧约期满可另立', (c,route)=>{
  route('alliance',{terms:{text:'共御外侮'}});
  const first=c.GM.treaties[0], before=JSON.stringify(first);
  c.GM.turn++;
  route('alliance',{actor:'乙国',target:'甲国',terms:{text:'另稿'}});
  assert.equal(c.GM.treaties.length,1);
  assert.equal(JSON.stringify(c.GM.treaties[0]),before);
  assert.deepEqual(Array.from(c.fa.aiStrategy.allianceIds),['fb']);
  c.GM.turn=first.expiryTurn;
  route('alliance');
  assert.equal(c.GM.treaties.length,2);
  assert.notEqual(c.GM.treaties[1].id,first.id);
});
test('旧约的中文标题优先于关系种类；两方可以另立别种新约', (c,route)=>{
  c.GM.treaties.push({title:'和亲',type:'alliance',from:'甲国',to:'乙国',status:'active'});
  route('marriage'); route('alliance'); route('alliance'); route('trade'); route('trade');
  assert.deepEqual(c.GM.treaties.map(t=>c.TreatySystem.nameOf(t)),['和亲','同盟','互市']);
});
test('有明确双方才可立约；不与自己、已亡势力、同名未明势力或敌国结盟', (c,route)=>{
  route('alliance',{target:''}); route('alliance',{target:'甲国'}); route('trade',{target:'无名'});
  c.fb.destroyed=true;route('marriage');delete c.fb.destroyed;
  c.GM.facs.push({id:'same',name:'乙国'});route('alliance');c.GM.facs.pop();
  c.GM.activeWars.push({id:'w',attacker:'乙国',defender:'甲国',truceMonths:12});
  route('alliance');
  assert.equal(c.GM.treaties.length,0);
});
test('停战之约没立成，战事、停战期和结算日志都恢复，不兜底再立一次', (c,route)=>{
  c.GM.activeWars.push({id:'w',attacker:'乙国',defender:'甲国',truceMonths:12});
  let tries=0;
  c.TreatySystem.createTreaty=()=>{tries++;return null;};
  const before=JSON.stringify(c.GM);
  assert.match(String(route('truce')),/truce pact not made/);
  assert.equal(tries,1);
  assert.equal(JSON.stringify(c.GM),before);
});
test('立约中途失败回滚，未留盟约与盟友；重试只签一份', (c,route)=>{
  const make=c.TreatySystem.createTreaty, before=JSON.stringify(c.GM);
  c.TreatySystem.createTreaty=(...args)=>{make(...args);throw Error('盟书污损');};
  assert.match(String(route('alliance')),/盟书污损/);
  assert.equal(JSON.stringify(c.GM),before);
  c.TreatySystem.createTreaty=make;
  route('alliance');route('alliance');
  assert.equal(c.GM.treaties.length,1);
});
console.log('faction-treaty-events: '+pass+' passed, '+fail+' failed');
if (fail) process.exitCode=1;
