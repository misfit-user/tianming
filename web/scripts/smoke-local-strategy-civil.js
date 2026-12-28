'use strict';
const assert=require('node:assert/strict');
const {strategyFixture}=require('./lib-local-strategy-fixture');
const {dailyFixture}=require('./lib-npc-daily-fixture');
function scene(){
  const c=strategyFixture({modules:['tm-local-civil-ai.js','tm-central-local-engine.js','tm-party-class-actors.js']});
  c.region('fort').underSiege=false;c.region('fort').borderRisk=0;
  return c;
}
let n=0;
function test(name,fn){fn();n++;console.log('PASS '+name);}
test('平时无事不反复发空提示，战事、财政、已知欠饷各有对象',()=>{
  const c=scene(),b=c.TM.PoliticalActions,g=c.GM;
  for(const kind of ['memorial','edict','court_alignment'])assert.equal(b.localCandidates(kind).generated,0);
  g.activeWars=[{id:'campaign',attacker:'甲国',defender:'乙国'}];b.localCandidates('edict');
  const find=type=>g._npcPlans.find(p=>p.organizationId==='fa'&&p.operation.type===type);
  assert.equal(find('edict').operation.warId,'campaign');
  c.fa._fiscalCrisis=true;g.turn++;b.localCandidates('edict');assert.equal(find('edict').operation.accountReview,true);
  assert.equal(g._npcPlans.filter(p=>p.organizationId==='fa'&&p.operation.type==='edict'&&p.status==='active').length,1);
  c.army('horse').payArrearsMonths=3;b.localCandidates('memorial');assert.equal(find('memorial').operation.armyId,'horse');
  g.activeWars[0].hidden=true;c.fa._fiscalCrisis=false;c.army('horse').payArrearsMonths=0;
  b.localCandidates('court_alignment');assert(!find('court_alignment'));
  assert.equal(c.apiAttempts.length,0);
});
test('补缺按岗位需要和任职依据，名单换序不改变决定，且不越权任用玩家',()=>{
  for(const reverse of [false,true]){
    const c=scene(),g=c.GM,dept=c.fa.officeTree[0];
    const military={id:'front',name:'军务主事',powers:{militaryCommand:true},headCount:1,actualHolders:[]};
    const money={id:'money',name:'理财主事',powers:{treasurySpend:true},headCount:1,actualHolders:[]};
    const prohibited={id:'vacant',name:'按制不除',critical:true,vacantByRule:true,priority:100,headCount:1,actualHolders:[]};
    dept.positions.push(money,prohibited,military);
    c.actor('good','勇者',{military:96,administration:25,factionId:'fa',faction:'甲国'});
    c.actor('scholar','能吏',{military:31,management:90,factionId:'fa',faction:'甲国'});
    c.actor('player','受保护人物',{playerControlled:true,military:100,management:100,factionId:'fa',faction:'甲国'});
    g.activeWars=[{id:'w',attacker:'乙国',defender:'甲国'}];
    if(reverse){dept.positions.reverse();g.chars.reverse();}
    const B=c.TM.PoliticalActions; B.localCandidates('office_change');
    const pending=g._npcPlans.find(p=>p.organizationId==='fa'&&p.operation.type==='office_change');
    assert.equal(pending.operation.positionId,'front');const choice=c.plan().choices.find(o=>o.orgId==='fa');
    assert.equal(choice.targetId,'good');assert.equal(choice.subject,'front');assert(!military.holderId);
    const result=c.tick();assert(result.actions.some(r=>r.outcome==='completed'));
    assert.equal(military.holderId,'good');assert.equal(pending.status,'done');assert(!prohibited.holderId);
    c.advance();c.fa._fiscalCrisis=true;c.tick();assert.equal(money.holderId,'scholar');assert(!prohibited.holderId);
    assert.equal(c.apiAttempts.length,0);
  }
});
test('地方既有账款先留刚性开支，重复、过期、中途换人或变额不扣款',()=>{
  const c=scene(),g=c.GM,E=c.CentralLocalEngine;
  const node={id:'r',name:'郡',disasterLevel:.95,unrest:82,warThreat:.95,educationLevel:0};
  g.regions=[node];const rf={ledgers:{money:10000,grain:30,cloth:0},monthlyFixed:9000,governingOfficial:'甲代表'};
  g.fiscal={regions:{r:rf}};const plan=()=>E.generateLocalActions({turn:g.turn,monthRatio:1}),apply=rows=>E.executeLocalActions(rows);
  const old=plan();assert.equal(old[0].actions[0].type,'disaster_relief');
  old[0].actions[0].amount=9000;apply(old);assert.equal(rf.ledgers.money,10000);
  const first=plan();rf.governingOfficial='乙代表';apply(first);assert.equal(rf.ledgers.money,10000);
  rf.governingOfficial='甲代表';apply(first);apply(first);
  assert.equal(rf.ledgers.money,9000);assert.equal(rf.annualReport.spentDiscretionary,1000);
  assert.equal(rf.ledgers.grain,30);assert(node.disasterLevel<.95);assert(!plan().length);
  g.turn++;rf.monthlyFixed=2000;node.disasterLevel=0;node.unrest=0;node.warThreat=1;
  assert.equal(plan()[0].actions[0].type,'military_prep');
  node.warThreat=0;node.logisticsLoss=.75;assert.equal(plan()[0].actions[0].type,'public_works_road');
  const late=plan();g.turn++;apply(late);assert.equal(rf.ledgers.money,9000);
  c.a.isPlayer=true;assert(!plan().length);
});
test('清廉、贪欲和监察改变用款，私账只随实际支出增加',()=>{
  const c=scene(),g=c.GM,E=c.CentralLocalEngine;
  const node={id:'r',name:'郡',disasterLevel:0,unrest:13,warThreat:0};
  const rf={ledgers:{money:100000,grain:4,cloth:0},governingOfficial:'甲代表'};
  const bribes=[];c.CharEconEngine={addBribeIncome:(ch,amount)=>bribes.push([ch.id,amount])};
  g.regions=[node];g.fiscal={regions:{r:rf},auditSystem:{coverageRatio:0}};
  const make=()=>E.generateLocalActions({turn:1,monthRatio:1});
  c.a.integrity=85;assert(!make()[0].actions.some(a=>a.type==='embezzlement'));
  c.a.integrity=0;const pending=make();assert(pending[0].actions.some(a=>a.type==='embezzlement'));
  assert(!bribes.length);E.executeLocalActions(pending);E.executeLocalActions(pending);
  assert.equal(bribes.length,1);assert.equal(bribes[0][0],'a');
  assert.equal(rf.annualReport.skimmed+rf.annualReport.spentDiscretionary,100000-rf.ledgers.money);
  g.turn++;g.fiscal.auditSystem.coverageRatio=1;c.a.integrity=20;
  assert(!make()[0].actions.some(a=>a.type==='embezzlement'));
});
test('党派受阻后改变方法，不用一轮同时上书、杯葛、结盟和分裂',()=>{
  const c=scene(),g=c.GM,P=c.TM.PartyClassActors;
  const party={name:'甲派',influence:70,cohesion:30,allyParty:'乙派',rivalParty:'丙派',agenda:'反对收税'};
  const first=P._planPartyActions(g,party,{turn:1});
  assert.equal(first.length,1);assert.equal(first[0].actionType,'split');assert.equal(g.party_actions.length,1);
  party.cohesion=85;const second=P._planPartyActions(g,party,{turn:2});
  assert(second.length>0&&second.length<=2);assert(second.every(a=>a.actionType!=='split'));
  const third=P._planPartyActions(g,party,{turn:3});
  assert(third.some(a=>!second.some(v=>v.actionType===a.actionType)));
});
function leaveCase({stress=5,affinity=70,critical=false,player=false}={}){
  const c=dailyFixture();c.load('tm-office-reform.js');c.load('tm-office-tenure.js');c.load('tm-npc-local-ai.js');
  c.load('tm-local-strategy.js');c.load('tm-local-civil-ai.js');
  const g=c.GM;g.mapData.regions=[
    {id:'o',name:'驻地',geographicCenter:[116,40],neighbors:['d']},
    {id:'d',name:'目的地',geographicCenter:[116.5,40],neighbors:['o']}];
  const a=c.add('a','甲',{location:'驻地',regionId:'o'});
  c.add('boss','乙',{location:'驻地',regionId:'o',stress,isPlayer:player});
  g.affinityMap={'乙|甲':affinity};
  g.officeTree=[{id:'dept',name:'州署',authorityFactionId:'court',positions:[
    {id:'seat',name:'署丞',critical,holderId:'a',holder:'甲',actualHolders:[{characterId:'a',name:'甲'}],powers:{drafting:true},
      officeTenure:{version:1,dutyMode:'resident',usualDutyLocationId:'o',jurisdictionIds:['o','d'],onsiteActions:['document_transfer'],
        leave:{requiresApproval:true,decisionPositionId:'chief',maxDays:20,allowedKinds:['private']}}},
    {id:'chief',name:'长官',holderId:'boss',holder:'乙',actualHolders:[{characterId:'boss',name:'乙'}],powers:{supervise:true}}]}];
  const T=c.TM.OfficeTenure;
  const req=T.requestLeave(a,{actionId:'leave',organizationId:'court',positionId:'seat',destinationId:'d',startDay:1,latestReturnDay:14,kind:'private',reason:'探亲'},false);
  assert.equal(req.outcome,'submitted');const span=c.TM.SimTime.prepare(g);g.turn++;
  assert(c.TM.SimTime.commit(g,span).ok);assert(c.TM.NPC.ActionLedger.advance(g).ok);
  assert(T.tick(g,{toDay:c.TM.SimTime.now(g)}).ok);c.TM.NPC.LocalAI.wake('turn');
  const record=T.state(c.TM.OfficeHolderState.position(c.GM,{positionId:'seat'}).pos,false).leaves.find(l=>l.id===req.leaveId);
  assert.equal(c.apiAttempts.length,0);return record;
}
test('相同请假单走实际投递和审批，危急时拒绝，余地有限时缩短假期',()=>{
  assert.equal(leaveCase().decision,'approve');
  const limited=leaveCase({stress:95,affinity:-80});assert.equal(limited.decision,'conditions');
  assert(limited.latestReturnDay<14);
  assert.equal(leaveCase({stress:95,affinity:-80,critical:true}).decision,'reject');
  assert.equal(leaveCase({player:true}).status,'requested');
});
function socialWorld(far=false){
  const c=dailyFixture();
  ['tm-local-strategy.js','tm-local-civil-ai.js','tm-npc-local-ai.js'].forEach(c.load);
  c.add('a','学生',{mentorId:'b',stress:10});
  c.add('b','老师',far?{location:'别处'}:{});
  c.GM.clock={enabled:true};
  const D=c.TM.NPC.DailyActivities,L=c.TM.NPC.LocalAI;
  c.onDay=i=>{c.TM.SimTime.ensure(c.GM).currentDay=i;};
  c.wake=i=>{c.onDay(i);const s=L.wake('clock');assert(s.decisions<=L.config.clockDecisions);return s;};
  c.getLearner=()=>D.person('a',c.GM);
  return c;
}
test('不向异地熟人反复投递无法送达的问候，换到同一驻地时再联系',()=>{
  const c=socialWorld(true),D=c.TM.NPC.DailyActivities;
  c.wake(0);assert.equal(D.plans().length,0);
  c.GM.chars[1].location='城内';c.wake(1);
  assert.equal(D.plans().length,1);assert.equal(D.plans()[0].status,'done');
  assert.equal(c.apiAttempts.length,0);
});
test('学生实收师长回信后才请益，跨读档只追问一次，实收答复后作结',()=>{
  const c=socialWorld(),D=c.TM.NPC.DailyActivities,L=c.TM.NPC.LocalAI;
  c.wake(0);assert.equal(L.wake('clock').reason,'same_period_already_evaluated');
  const mail=D.plans()[0];assert.equal(mail.localActivity.kind,'greeting');assert.equal(mail.status,'done');
  const reply=mail.messages.find(m=>m.kind==='response');assert.equal(reply.status,'delivered');
  c.wake(1);c.wake(2);assert.equal(D.plans().length,1);
  c.onDay(3);const first=D.consultationOpportunities(c.getLearner(),c.GM)[0];
  assert.equal(first.action.consultation.sourceOpportunity.sourceMessageId,reply.id);
  reply.status='in_transit';assert.equal(D.consultationOpportunities(c.getLearner(),c.GM).length,0);reply.status='delivered';
  c.wake(3);assert.equal(D.plans().at(-1).status,'working');
  c.GM=JSON.parse(JSON.stringify(c.GM));c.wake(4);assert.equal(D.plans().at(-1).status,'awaiting_followup_response');
  c.GM=JSON.parse(JSON.stringify(c.GM));c.wake(5);c.wake(6);
  const p=D.plans().at(-1);assert.equal(p.status,'done');assert.equal(p.localActivity.result.reflection,'reflect');
  assert.equal(p.messages.filter(m=>m.kind==='consultation_followup_request').length,1);
  assert.equal(p.messages.filter(m=>m.kind==='consultation_feedback').length,1);
  assert.equal(p.localActivity.result.followUp.response.choice,'answer');assert.equal(c.apiAttempts.length,0);
});
test('不能借师长回信向别人请益，未投递的答复在提问人视角不可见',()=>{
  const c=socialWorld(),D=c.TM.NPC.DailyActivities;c.add('z','旁人');
  c.wake(0);c.onDay(3);
  const source=D.consultationOpportunities(c.getLearner(),c.GM)[0].action;
  const wrong=D.submitNPC(c.getLearner(),{...source,actionId:'wrong-person',targetId:'z'});
  assert.equal(wrong.outcome,'blocked');assert.equal(D.plans().length,1);
  c.wake(3);c.wake(4);c.onDay(5);
  const p=D.plans().at(-1),teacher=D.person('b',c.GM);
  const answer=c.step(teacher,p,'followup_response','decline');
  assert.equal(answer.outcome,'submitted');assert.equal(D.view(p,c.getLearner()).followUp.response,undefined);
  assert.equal(D.view(p,c.getLearner()).nextPhase,'');c.deliver();
  const receipt=D.view(p,c.getLearner()).followUp;
  assert.equal(receipt.response.choice,'decline');c.wake(5);
  assert.equal(D.get(p.id).status,'done');assert.equal(D.get(p.id).localActivity.result.followUp.response.choice,'decline');
  assert.equal(c.apiAttempts.length,0);
});
test('日钟没有后台续跑，普通来往不挤掉到期回信和玩家选择',()=>{
  const c=socialWorld(),D=c.TM.NPC.DailyActivities;let scheduled=0;
  c.setTimeout=()=>{scheduled++;};
  for(let i=0;i<21;i++)c.add('child'+i,'新生'+i,{mentorId:'b'});
  c.wake(0);assert.equal(D.plans().length,1);assert.equal(scheduled,0);
  const d=socialWorld();d.GM.chars[1].isPlayer=true;d.GM.playerInfo={characterId:'b'};d.wake(0);d.wake(3);
  assert.equal(d.TM.NPC.DailyActivities.plans()[0].status,'awaiting_response');
  assert.equal(d.TM.NPC.DailyActivities.plans().length,1);
});
console.log('PASS civil strategy '+n);
