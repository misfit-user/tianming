#!/usr/bin/env node
'use strict';
// 天启实账，当前任职、真实附身与御案两套展示；不因是另一方元首而改账归属。
const assert=require('node:assert/strict'),h=require('./lib-player-error-regression');
const {c,g,minister,item}=h.fixturePrefix('smoke-issue-live-facts.js','const tests=[];','{c,g,minister,item}');
const side=g.facs.find(f=>f.name===c.P.playerInfo.factionName),other=g.facs.find(f=>f!==side);
const king={id:'emperor',isPlayer:true,isEmperor:true,role:'皇帝',factionId:side.id,faction:side.name,name:'天子',alive:true};
const visitor={id:'ruler2',name:'邻国君主',factionId:other.id,faction:other.name,isEmperor:true,role:'皇帝',alive:true};
Object.assign(side,{leader:king.name,leaderId:king.id,isPlayer:true});Object.assign(other,{leader:visitor.name,leaderId:visitor.id});
Object.assign(minister,{faction:side.name,factionId:side.id,alive:true});
g.chars.push(king,visitor);g.playerCharacterId=king.id;g.playerInfo={characterId:king.id,factionId:side.id,factionName:side.name};
const dept=g.officeTree[0],seat=dept.positions[0],holder=seat.actualHolders[0],api=c.TM.MemoryIssueGovernance;
const tests=[],test=(name,fn)=>tests.push({name,fn});
function set(obj,values,fn){
  const was={...obj};Object.assign(obj,values);
  try{fn();}finally{for(const k of Object.keys(values))if(k in was)obj[k]=was[k];else delete obj[k];}
}
function check(enabled){
  const before=JSON.stringify(g);
  assert.equal(api.payNote(g,minister).includes('2485650'),enabled);
  assert.equal(c._wdBuildPrompt(minister,minister.name).includes('2485650'),enabled);
  assert.equal(api.liveNote(g,item).includes(minister.name),enabled);
  assert.equal(before,JSON.stringify(g));
}
for(const model of ['兼容','权威']){
  if(model==='权威')test('加载实际官职和身份读模型',()=>{
    for(const f of ['tm-office-holder-state','tm-utils','tm-indices','tm-player-possess','tm-seat','tm-perspective-infer'])h.load(c,f+'.js');
  });
  test(model+'：在任官可读回执',()=>check(true));
  for(const [name,target,values]of [
    ['过期任命',holder,{expiresTurn:g.turn-1}],['末回合任命',holder,{expiresTurn:g.turn}],
    ['到期官职',seat,{expiresTurn:g.turn}],['停用官职',seat,{enabled:false}],['废职',seat,{status:'abolished'}],
    ['停用部门',dept,{enabled:false}],['部门撤销',dept,{status:'abolished'}],['去世',minister,{alive:false}]
  ])test(model+'：'+name+'不列在册，不向其透露账款',()=>set(target,values,()=>check(false)));
  test(model+'：户部尚书等适格官职可读',()=>set(seat,{name:'户部尚书'},()=>assert.match(api.payNote(g,minister),/2485650/)));
  test(model+'：不因官衔或官员身份得知他账',()=>set(seat,{name:'礼部尚书'},()=>assert.equal(api.payNote(g,minister),'')));
}
test('权威：无履职能力应按 activeAssignments 过滤',()=>set(minister,{dutyCapacity:0},()=>check(false)));
test('跨方：附身另一方元首不见本方库银、在册及实付，切回恢复',()=>{
  assert.ok(c.TM.Player.possess(visitor.id,{world:g,force:true}).ok);
  try{
    assert(c.TM.PerspectiveInfer.isSovereignMode(g));
    for(const s of [api.payNote(g,minister),api.liveNote(g,item),c.getIssues()[0].text,c._renderIssueCard(item)])assert.doesNotMatch(s,/孙承宗|17514349|2485650|5000000/);
  }finally{assert.ok(c.TM.Player.possess(king.id,{world:g,force:true}).ok);}
  check(true);assert.match(c.getIssues()[0].text,/17514349/);
});
test('退位：即使旧角色头衔和势力首领字段尚在，实账也不再显示',()=>set(king,{_deposed:true},()=>{
  assert(!c.TM.PerspectiveInfer.isSovereignMode(g));check(false);assert.equal(api.liveNote(g,item),'');
}));
test('原生：有权在任、撤权与辖区错配按实名的国库授权读取',()=>{
  for(const f of ['tm-start-contracts','tm-start-world','tm-native-fiscal-adapter'])h.load(c,f+'.js');
  const authority={characterId:king.id,roleKind:'headOfState',status:'active',grants:['treasury'],jurisdiction:{factionIds:[side.id]}};
  g.startContext={schemaVersion:'tm-start-context/1',playerCharacterId:king.id,playerFactionId:side.id};
  g.nativeWorld={authority,accounts:[{id:'bank',kind:'public',resource:'money',unit:'两',ownerFactionId:side.id,balance:g.guoku.money,flowModel:{type:'none'}}]};
  // 复用该批已付凭据；原生账户在这一步不另生本月俸饷。
  seat.salaryPayments=[];
  g.armies.forEach(a=>Object.assign(a,{monthlyMoneyPayPerSoldier:0,monthlyGrainPayPerSoldier:0,monthlyClothPayPerSoldier:0}));
  c.TM.NativeFiscal.bind(g,true);
  check(true);assert.match(c.getIssues()[0].text,/17514349/);
  for(const patch of [{grants:[]},{jurisdiction:{factionIds:[other.id]}},{status:'revoked'}])set(authority,patch,()=>{
    assert.equal(api.liveNote(g,item),'');check(false);assert.doesNotMatch(c.getIssues()[0].text,/17514349/);
  });
  check(true);
});
h.run(tests);
