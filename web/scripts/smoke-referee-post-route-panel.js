#!/usr/bin/env node
// 使用正式官本的角色地点和原行政树，测面板调用的同一次扫描；不以墙钟耗时作为通过条件。
'use strict';
const fs=require('fs'),path=require('path'),A=require('node:assert/strict'),{boot}=require('./lib-referee-stub');
function test(name){
 const c=boot('http://127.0.0.1:9/v1/messages',{before:['tm-utils.js','tm-map-locations.js','tm-revolt-cases.js','tm-hongyan-office.js'],
  after:['tm-referee-writes.js','tm-referee-write-territory.js','tm-referee-write-post-route.js'],
  globals:{SettlementPipeline:{register(){}},addEB(){throw Error('不发信');},_dbg(){},escHtml:String,getTSText:()=>''}});
 const sc=JSON.parse(fs.readFileSync(path.join(__dirname,'../../scenarios/'+name+'（官方）.json'),'utf8'));
 const g=c.GM={turn:3,adminHierarchy:sc.adminHierarchy,facs:sc.factions,mapData:sc.map,chars:sc.characters,_routeDisruptions:[]};
 const f=g.facs.find(x=>x.id===g.adminHierarchy.player.factionId);
 f.isPlayer=true;c.P.playerInfo=g.playerInfo={factionId:f.id,factionName:f.name};
 const W=c.TM.Referee.Writes,post=c.TM.Referee.PostRoute;
 const valid=[];
 for(const r of c.TM.RevoltCases.realmLeaves(g)){
  const t=post.view(r.node.id); if(!t.error)valid.push(t);if(valid.length===3)break;
 }
 A.equal(valid.length,3);const count=g.chars.length;A.ok(count>100);
 const old=W.placeOwnership;
 for(let i=0;i<=valid.length;i++){
  let checks=0;
  W.placeOwnership=(...args)=>{checks++;return old(...args);};
  const batch={},start=performance.now();
  for(const ch of g.chars)c._ltIsRouteBlocked('远方',ch.location,batch);
  console.log(name+' '+count+' 个传书端点，'+i+' 条裁判路报，'+checks+' 次验属，'+Math.round(performance.now()-start)+' ms');
  A.equal(checks,i);
  valid.forEach((t,j)=>A.equal(c._ltIsRouteBlocked('远方',t.division.id,batch),j<i));
  A.equal(checks,i);W.placeOwnership=old;
  if(i===valid.length)break;
  const d=valid[i].division;
  g._routeDisruptions.push({source:'referee-post-v1',side:f.id,divisionId:d.id,from:d.name,to:d.name,resolved:false,route:d.name+'驿路',turn:g.turn,id:'post:'+f.id+':'+d.id+':3:'+i,reason:'测试'});
 }
 const loc=valid[0].division.id;
 A.equal(c._ltIsRouteBlocked('远方',loc,{}),true);
 g._routeDisruptions[0].resolved=true;
 A.equal(c._ltIsRouteBlocked('远方',loc,{}),false);
}
test('天启七年·九月');
test('绍宋·建炎元年八月');
console.log('PASS 每次渲染每条裁判路报只验属一次，复通后的新一次渲染不借旧缓存');
process.exit(0);
