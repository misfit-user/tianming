#!/usr/bin/env node
'use strict';
// 天启原值，军饷实账→问对提示、御案正式界面、旧版卡片；AI 不联网。
const h=require('./lib-player-error-regression'),assert=require('node:assert/strict');
const {fixture,all}=h.fixturePrefix('smoke-edict-arrears-ledger.js','let checks=0;','{fixture,all}');
const {c,g,pay}=fixture();
g._edictTracker=[{id:'e',turn:2,content:all}];
pay(all);
g.turn++;
const minister={id:'s',name:'孙承宗',title:'兵部尚书'};
g.chars=[minister,{id:'x',name:'甲'}];
g.officeTree=[{name:'兵部',positions:[{name:'兵部尚书',actualHolders:[{name:minister.name,characterId:minister.id}]}]}];
c.TM.PerspectiveInfer={isSovereignMode:()=>true};
c.TM.Person={on:()=>false,frag:new Proxy({},{get:()=>()=>''})};
Object.assign(c,{_wenduiMode:'public',_wdIsPlayerConsort:()=>false,_wdConsortContext:()=>'',_charRangeText:()=>'',_wdConfronters:[],escHtml:x=>x});
h.extracted(c,'tm-office-system.js',['_offWalkOfficeTree']);
h.extracted(c,'tm-wendui-persona-views.js',['_wdBuildPrompt']);
h.extracted(c,'phase8-formal-bridge.js',['getIssues']);
h.extracted(c,'tm-endturn-helpers.js',['_renderIssueCard','_tmNormIssueChoices']);
h.load(c,'tm-memory-issue-governance.js');h.load(c,'tm-edict-parser.js');
g.adminHierarchy.player.divisions=[{id:'sx',name:'陕西布政使司'}];
g.transferOrders=[{id:'real',fromAccount:'guoku.money',toRegion:'sx',regionName:'陕西布政使司',purpose:'disaster_relief',amount:5000000,deliveredAmount:0,status:'pending',createTurn:2}];
const item={id:'o',status:'pending',raisedTurn:1,title:'各项需核',description:'军饷积欠，兵部尚书空缺，陕西赈济未行，国库空虚'};
g.currentIssues=[item];g.wenduiHistory={[minister.name]:[{role:'player',content:'军饷是否全数结清？'}]};
const tests=[];
const test=(name,fn)=>tests.push({name,fn});
test('问对：实任堂官按上轮交割回执回答，其他人不获得账册',()=>{
  const prompt=c._wdBuildPrompt(minister,minister.name);
  assert.match(prompt,/2485650\.2两/);assert.match(prompt,/所付各军账面已清/);assert.match(prompt,/另有18军/);
  assert.doesNotMatch(c._wdBuildPrompt(g.chars[1],'甲'),/2485650/);
});
test('御案：任意标题共用实账，原文保留，未抵达不算送到',()=>{
  for(const text of [c.getIssues()[0].text,c._renderIssueCard(item)]){
    assert.match(text,/兵部尚书.*孙承宗/);assert.match(text,/17514349\.8两/);assert.match(text,/5000000两.*实到0/);
    assert.match(text,/所付各军账面已清/);assert.match(text,/旧报/);
  }
  assert.equal(item.description,'军饷积欠，兵部尚书空缺，陕西赈济未行，国库空虚');
  g.transferOrders[0].deliveredAmount=30000;
  assert.match(c.getIssues()[0].text,/实到30000/);
});
test('御案：新欠另算，已结案、他省或非元首视角不混入',()=>{
  g.armies.find(a=>g._edictTracker[0]._armyPayReceipt.armies.includes(a.id)).payArrearsMonths=1;
  assert.match(c.getIssues()[0].text,/现有1军/);
  g.currentIssues=[{...item,status:'resolved'},{...item,id:'z',description:'河南赈济未行'}];
  assert.deepEqual(Array.from(c.getIssues(),r=>r.text),g.currentIssues.map(i=>i.description));
  c.TM.PerspectiveInfer.isSovereignMode=()=>false;
  g.currentIssues=[item];assert.equal(c.getIssues()[0].text,item.description);
  assert.doesNotMatch(c._wdBuildPrompt(minister,minister.name),/2485650/);
});
h.run(tests);
