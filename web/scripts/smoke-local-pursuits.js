'use strict';
const assert=require('node:assert/strict');
const {dailyFixture}=require('./lib-npc-daily-fixture');
function world(kind='power'){
 const c=dailyFixture();['tm-local-strategy.js','tm-local-civil-ai.js','tm-local-lives.js','tm-npc-local-ai.js'].forEach(c.load);
 c.P.conf={localStrategyEnabled:true}; c.add('a','学生',{mentorId:'b',stress:10,personalGoals:[{id:'s1',type:kind,priority:9,longTerm:'原志'}]});
 c.add('b','师父'); c.add('c','官员',{officialTitle:'主官'});c.GM.clock={enabled:true};
 c.on=i=>c.TM.SimTime.ensure(c.GM).currentDay=i;c.wake=i=>{c.on(i); return c.TM.NPC.LocalAI.wake('clock')};
 c.person=id=>c.TM.NPC.DailyActivities.person(id,c.GM);
 return c;
}
const {strategyFixture}=require('./lib-local-strategy-fixture');
function career(){
 const c=strategyFixture({modules:['tm-local-civil-ai.js','tm-local-lives.js','tm-npc-daily-activities.js','tm-npc-local-ai.js']});
 c.region('fort').underSiege=false;c.region('fort').borderRisk=0;
 c.GM.clock={enabled:true};c.GM.officeTree=[];
 c.a.publicIdentity=true;c.a.location='关城';
 const data={location:'关城',faction:'甲国',factionId:'fa',administration:65,intelligence:70};
 c.actor('11','学生',{...data,mentorId:'12',personalGoals:[{id:'s1',type:'power'}]});
 c.actor('12','老师',{...data,age:72,administration:20});
 c.actor('10','同侪',{...data,administration:68});
 for(const ch of c.GM.chars)c.TMMapLocations.sync(ch,'character',c.GM);
 c.day=d=>{c.TM.SimTime.ensure(c.GM).currentDay=d;return c.TM.NPC.LocalAI.wake('clock');};
 c.self=id=>c.GM.chars.find(x=>x.id===id);
 c.officer=()=>c.plan().choices.find(x=>x.kind==='appoint'&&x.orgId==='fa');
 return c;
}
let n=0;
function test(title,fn){fn();n++;console.log('PASS',title);}
function step(c,i){
 if(i&&i%30===0)c.GM.turn++;
 const result=c.day(i);
 assert(result.decisions<=2);
 assert.equal(c.apiAttempts.length,0);
 if(i%3===1)c.GM=JSON.parse(JSON.stringify(c.GM));
}
test('同一师友关系，人生取向决定请益内容，剧本原志与进展原样保留',()=>{
 for(const [kind,topic] of Object.entries({power:'office_path',protect:'local_relief',knowledge:'public_proof',wealth:'grain_accounts',revenge:'public_proof'})){
  const c=world(kind),student=c.person('a'),prior=JSON.stringify(student.personalGoals);
  student.personalGoal='不把这句文字当成立刻发令的依据';
  for(let d=0;d<=5;d++)c.wake(d);
  const study=c.TM.NPC.DailyActivities.plans().find(p=>p.localActivity.kind==='consultation');
  assert.equal(study.localActivity.topicId,topic);
  assert.equal(study.status,'done');assert.equal(study.localActivity.result.reflection,'reflect');
  assert.equal(JSON.stringify(c.person('a').personalGoals),prior);
  assert.equal(c.person('a').personalGoal,student.personalGoal);assert.equal(c.apiAttempts.length,0);
 }
});
test('师承、通书和亲自考察分开，真实补缺后转向在任事务，换序与存读一致',()=>{
 for(const reverse of [false,true]){
  const c=career(),d=c.TM.NPC.DailyActivities;
  if(reverse)c.GM.chars.reverse();
  for(let i=0;i<=13;i++){
   step(c,i);
   if(i===8){assert(d.plans().some(p=>p.localActivity.contact));assert.equal(c.officer().targetId,'10');}
   if(i<11)assert.equal(c.officer().targetId,'10');
   if(i===11)assert.equal(c.officer().targetId,'11');
  }
  const paper=d.plans().find(p=>p.targetId==='a'&&p.localActivity.kind==='consultation');
  const reply=paper.messages.find(m=>m.kind==='consultation_feedback');
  reply.status='in_transit';assert.equal(c.officer().targetId,'10');reply.status='delivered';
  const contact=d.plans().find(p=>p.localActivity.contact);
  const m=contact.messages.find(m=>m.id===contact.localActivity.contact.sourceMessageId);
  m.status='in_transit';assert.equal(c.officer().targetId,'10');m.status='delivered';
  c.self('10').administration=96;assert.equal(c.officer().targetId,'10');
  c.self('10').administration=68;assert.equal(c.officer().targetId,'11');
  c.self('11').playerControlled=true;assert.notEqual(c.officer()?.targetId,'11');delete c.self('11').playerControlled;
  const result=c.tick();assert(result.actions.some(x=>x.outcome==='completed'));
  assert.equal(c.GM.facs.find(f=>f.id==='fa').officeTree[0].positions[1].holderId,'11');
  step(c,14);step(c,15);const life=c.TM.LocalLives.current(c.GM,c.self('11'));
  assert.equal(life.aim,'service');assert.equal(life.topic,'local_relief');
  assert.equal(c.GM._npcActionState.pursuits.events.filter(e=>e.actorId==='11'&&e.kind==='took_office').length,1);
 }
});
test('第三人拒见，实收回信才改变主意，过一段时间再请引见其他人',()=>{
 const c=career(),D=c.TM.NPC.DailyActivities;c.a.stress=100;
 const other=c.actor('alt','另一位长官',{factionId:'fa',faction:'甲国',location:'关城',publicIdentity:true,officialTitle:'主计'});
 c.TMMapLocations.sync(other,'character',c.GM);
 for(let i=0;i<75;i++){
  step(c,i);
  const intro=D.plans().filter(p=>p.localActivity.kind==='introduction');
  if(i===7)assert.equal(c.TM.LocalLives.current(c.GM,c.self('11')).declined,undefined);
  if(i===9){
   assert.equal(intro[0].status,'rejected');assert.equal(c.TM.LocalLives.current(c.GM,c.self('11')).declined,'a');
   assert.equal(c.TM.LocalLives.current(c.GM,c.self('11')).stage,'reconsider');
  }
  if(i<66)assert(intro.length<=1);
 }
 const intro=D.plans().filter(p=>p.localActivity.kind==='introduction');
 assert.equal(intro.length,2);assert.equal(intro[1].localActivity.thirdPartyId,'alt');
 assert.equal(intro[1].status,'done');assert.equal(c.TM.LocalLives.observed(c.GM,c.self('a'),c.self('11'),'finance'),0);
});
test('不使用未收的请益回复，不代替玩家、隐匿者或死者选择，不越过明确的拒绝',()=>{
 const c=career(),D=c.TM.NPC.DailyActivities;
 c.a.isPlayer=true;
 for(let i=0;i<6;i++)step(c,i);
 const p=D.plans()[1],m=p.messages.find(x=>x.id===p.localActivity.exchange.receivedMessageId);
 const saved=JSON.stringify(c.GM);m.status='in_transit';
 c.TM.SimTime.ensure(c.GM).currentDay=6;c.TM.LocalLives.refresh(c.GM);
 assert.equal(c.TM.LocalLives.current(c.GM,c.self('11')).stage,'seek_advice');
 assert.equal(c.TM.LocalLives.route(c.GM,c.self('11'),D.plans()),null);
 c.GM=JSON.parse(saved);for(let i=6;i<15;i++)step(c,i);
 assert(!c.TM.LocalLives.current(c.GM,c.self('a')));
 const intro=D.plans().find(p=>p.localActivity.kind==='introduction');
 assert.equal(intro.status,'awaiting_third');assert.equal(intro.nextActorId,'a');
 assert(!intro.messages.some(m=>m.fromId==='a'));
 c.self('11').dead=true;step(c,15);assert(!c.TM.LocalLives.current(c.GM,c.self('11')));
 const hidden=career();hidden.a.hidden=true;
 for(let i=0;i<14;i++)step(hidden,i);
 assert(!hidden.TM.NPC.DailyActivities.plans().some(p=>p.localActivity.kind==='introduction'));
});
test('带兵者顾及真实欠饷和口粮，补足后重新安排，不能从个人打算变出钱粮',()=>{
 const c=career(),g=c.GM,L=c.TM.LocalLives,ch=c.liaison;
 ch.personalGoals=[{id:'1',type:'wealth'}];c.army('horse').payArrearsMonths=2;
 const funds=JSON.stringify(g.facs[0].treasury);c.day(0);assert.equal(L.current(g,ch).stage,'preserve');
 assert(L.practical(g,ch,'campaign')<0);assert.equal(c.army('horse').payArrearsMonths,2);
 c.army('horse').payArrearsMonths=0;c.day(1);assert.notEqual(L.current(g,ch).stage,'preserve');
 assert.equal(JSON.stringify(g.facs[0].treasury),funds);
});
test('只读预演、同日换模式、关闭开关和未来格式都不重复写决策记录',()=>{
 const c=career(),g=c.GM,L=c.TM.LocalLives;
 const before=JSON.stringify(g);c.plan();assert.equal(JSON.stringify(g),before);
 c.day(0);const once=JSON.stringify(g._npcActionState.pursuits);g.clock.enabled=false;L.refresh(g);
 assert.equal(JSON.stringify(g._npcActionState.pursuits),once);
 c.P.conf.localStrategyEnabled=false;g.turn++;L.refresh(g);assert.equal(JSON.stringify(g._npcActionState.pursuits),once);
 assert(!L.current(g,c.self('11')));c.P.conf.localStrategyEnabled=true;
 g._npcActionState.pursuits={version:9,unknown:[1]};L.refresh(g);assert.deepEqual(g._npcActionState.pursuits,{version:9,unknown:[1]});
});
console.log('PASS personal pursuits',n);
