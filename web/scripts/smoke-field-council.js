'use strict';
const assert=require('node:assert/strict');
const {strategyFixture}=require('./lib-local-strategy-fixture');
let n=0;
function test(name,fn){fn();n++;console.log('PASS '+name);}
function world(step,daily=false,id='horse'){
 const c=strategyFixture(),g=c.GM;c.P.time.daysPerTurn=step;
 c.a.isPlayer=true;c.fa.leaderId='a';g.playerCharacterId='a';g.playerInfo={characterId:'a',factionId:'fa',factionName:'甲国'};
 const a=c.army('horse');a.id=id;c.TMMapLocations.sync(a,'army',g);
 c.region('gate').routeEdges.push({to:'neighbor',km:34});c.region('neighbor').routeEdges=[{to:'gate',km:34}];g.mapData={...g.mapData};
 if(daily){g.clock={enabled:true};c.TM.SimTime.ensure(g);}
 c.order=()=>c.GM._npcActionState.fieldCouncil.orders.at(-1);
 c.issue=(input)=>{const d=c.TM.FieldCouncil.describe(c.GM,c.army(id));assert(d);assert.equal(d.reason,'');const r=c.TM.FieldCouncil.submit(d.token,input);assert(r.ok,r.reason);return r;};
 c.next=()=>{if(daily)c.TM.SimTime.advanceDay(c.GM,1);else c.GM.turn++;c.TM.FieldCouncil.advance(c.GM);c.TM.FieldReports.tick(c.GM);};
 return c;
}
for(const [step,daily] of [[1,true],[1,false],[10,false],[30,false],[90,false]]){
 test((daily?'日钟':'传统 '+step+' 日')+'：复核、展示、收旗均有实际生效窗口，存读不重发',()=>{
   for(const kind of ['inspect','display','conceal']){
    const c=world(step,daily,'京营 五军');const r=c.issue({kind,targetId:'neighbor'});
    assert.equal(c.order().armyId,'京营 五军');assert.match(r.id,/^field:\d+$/);assert.equal(c.order().status,'sent');
    c.GM=JSON.parse(JSON.stringify(c.GM));
    c.next();assert.equal(c.order().status,kind==='inspect'?'checking':'showing');
    const signed=c.order().signed;assert(signed);
    c.TM.FieldCouncil.advance(c.GM);assert.equal(c.order().signed,signed);
    for(let i=0;i<8&&['checking','showing'].includes(c.order().status);i++)c.next();
    assert.equal(c.order().status,kind==='inspect'?'reported':'completed');
    if(kind==='inspect'){
      assert(c.order().reportId);
      for(let i=0;i<Math.max(3,step===1?3:1)&&!c.TM.FieldReports.view(c.GM,c.GM.facs[0],c.region('neighbor'));i++)c.next();
      assert(c.TM.FieldReports.view(c.GM,c.GM.facs[0],c.region('neighbor')),'已生成回报须在实际结算点可读');
    }
    assert.equal(c.order().signed,signed);assert.equal(c.apiAttempts.length,0);
   }
 });
}
test('长回合有效期从实际收令日起计，不在首次收到前作废',()=>{
 const c=world(90);c.region('fort').underSiege=false;c.region('fort').borderRisk=0;
 c.issue({kind:'relief',targetId:'fort',maxSoldiers:4000,keep:0,maxDays:10,term:30,trigger:'siege'});
 assert.equal(c.order().until-c.order().deliver,30);
 c.next();assert.equal(c.order().status,'standing');c.next();assert.equal(c.order().status,'expired');
});
test('发令后切日钟和传统回合：首个符合实际使程的结算点收令',()=>{
 const c=world(30);c.TM.SimTime.ensure(c.GM);c.issue({kind:'inspect',targetId:'neighbor'});
 assert.equal(c.order().deliver,1);
 c.GM.clock={enabled:true};c.TM.SimTime.advanceDay(c.GM,1);c.TM.FieldCouncil.advance(c.GM);
 assert.equal(c.order().status,'checking');
 const d=world(30,true);d.issue({kind:'inspect',targetId:'neighbor'});
 d.GM.clock.enabled=false;
 const interval=d.TM.SimTime.prepare(d.GM);d.GM.turn++;d.TM.SimTime.commit(d.GM,interval);
 d.TM.FieldCouncil.advance(d.GM);assert.equal(d.order().status,'checking');
});
test('撤销、重复令、过期令牌与换档不能重写原件',()=>{
 const c=world(10);c.issue({kind:'display'});
 const stale=c.TM.FieldCouncil.describe(c.GM,c.army('horse'));assert(stale.revoke);
 const r=c.TM.FieldCouncil.submit(stale.token,{kind:'revoke'});assert(r.ok,r.reason);
 assert.equal(c.order().status,'recalled');assert(!c.TM.FieldCouncil.submit(stale.token,{kind:'revoke'}).ok);
 c.next();assert.equal(c.order().status,'recalled');
 const fresh=c.TM.FieldCouncil.describe(c.GM,c.army('horse'));c.GM=JSON.parse(JSON.stringify(c.GM));
 assert(!c.TM.FieldCouncil.submit(fresh.token,{kind:'conceal'}).ok);
});
console.log('PASS field council '+n);
