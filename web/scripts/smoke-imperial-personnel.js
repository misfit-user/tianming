#!/usr/bin/env node
// Real office picker, turn input, clock, travel and report queues. No model or network calls.
// 诏令正文里点到谁、写了什么，不再自动派差（12-31 旧诏令引擎删了）；官制树点的任免和问对里立的交办照旧。
'use strict';
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm'), assert = require('node:assert/strict');
const read = file => fs.readFileSync(path.resolve(__dirname, '..', file), 'utf8');
function harness() {
  const pol = {value:''}, el = id => id === 'edict-pol' ? pol : null;
  const g = { turn:1, _capital:'北京', playerInfo:{factionName:'本朝'}, chars:[], officeTree:[], vars:{}, memorials:[], letters:[], qijuHistory:[], _edictTracker:[] };
  let seq = 0;
  const c = { console, GM:g, P:{time:{daysPerTurn:30}, playerInfo:g.playerInfo}, document:{getElementById:el}, _$:el,
    findCharByName:name => c.GM.chars.find(ch => ch.name === name), _isSameLocation:(a,b)=>a===b, uid:()=> 'id-'+(++seq),
    recordPlayerDecision(){}, resetTurnChanges(){}, generateChancellorSuggestions(){return [];}, _dbg(){}, toast(){}, addEB(){}, setTimeout(){},clearTimeout(){} };
  c.window = c;
  vm.createContext(c);
  for(const file of ['tm-ai-infra.js','tm-sim-time.js','tm-office-holder-state.js','tm-office-system.js','tm-office-panel.js','tm-wendui.js','tm-edict-outcomes.js','tm-edict-efficacy.js','tm-edict-parser.js','tm-tax-policy.js','tm-endturn-edict.js','tm-endturn-prep.js','tm-imperial-orders.js','tm-ai-change-pathutils.js','tm-ai-change-army.js','tm-ai-change-narrative.js','generated/tm-ai-change-applier.bundle.js'])
    vm.runInContext(read(file), c, {filename:file});
  const orders = c.TM.ImperialOrders;
  function person(name,location='北京',title='') {
    const ch = {id:'c-' + name, name, location, officialTitle:title, alive:true, faction:'本朝'};
    g.chars.push(ch);
    return ch;
  }
  function appoint(name='毕自严',old='郭允厚',title='户部尚书',location='北京') {
    if(old) person(old,'北京',title);
    const ch=person(name,location);
    const seat = {name:title, holder:old, establishedCount:1};
    g.officeTree.push({name:'户部',positions:[seat]});
    c._offPickerConfirm(name,'户部',title,old,'resign');
    return ch;
  }
  function advance() {
    const p=c.TM.SimTime.prepare(g);
    c.advanceCharTravelByDays(p.days);
    g.turn++;
    c.TM.SimTime.commit(g,p);
    orders.tick(g);
    orders.tick(g);
  }
  return {g,c,orders,person,appoint,pol,advance};
}

const tests = [];
const test=(name,fn)=>tests.push([name,fn]);
const trip='自南京赴北京，就任户部尚书';

function parallelSeats() {
  const h = harness(), {g,person} = h;
  for (const [dept,holder] of [['吏部','吏老'],['兵部','兵老'],['内阁','阁老']]) {
    const name = dept === '内阁' ? '大学士' : '左侍郎';
    person(holder,'北京',dept + name);
    g.officeTree.push({id:'d-'+dept,name:dept,positions:[{id:'p-'+dept,name,holder,establishedCount:1}]});
  }
  person('杨嗣昌','南京');
  return h;
}
test('agent pre-settlement and a reloaded post step keep picker identity, arrival and one receipt per office', async () => {
  const {g,c,advance}=parallelSeats();
  for (const name of ['tm-endturn-agent-mode.js','tm-endturn-pipeline-steps.js']) vm.runInContext(read(name),c,{filename:name});
  c._offPickerConfirm('杨嗣昌','兵部','左侍郎','兵老','resign');
  c._offPickerConfirm('杨嗣昌','内阁','大学士','阁老','concurrent');
  const ctx = {input:c._endTurn_collectInput(),results:{},meta:{}};
  const saved = JSON.parse(JSON.stringify({world:g, input:ctx.input}));
  Object.assign(g,saved.world); ctx.input=saved.input;
  const count = () => c.findCharByName('杨嗣昌').careerHistory.length;
  let loyalty=0;
  c.adjustCharacterLoyalty=()=>{loyalty++;};
  c.TM.Endturn.AgentMode.applyDeterministicInputs(ctx,g);
  assert(ctx.input._agentEdictActionsApplied);
  await c.TM.Endturn.PipelineSteps.list.find(s=>s.name==='post-ai-edict').fn(ctx);
  c.applyEdictActions(ctx.input.edictActions);
  assert.equal(loyalty,2);
  assert.equal(count(),2);
  const issued = g._edictTracker.filter(t=>t._offTreeAppoint);
  assert.equal(issued.length,2);
  assert(issued.every(t=>t._offApplied && t.outcomes.length===1 && t.outcomes[0].edictId===t.id &&
    t.outcomes[0].positionId===t._appointmentAction.positionId));
  advance();
  c._offSyncHoldersFromChars({force:true});
  assert.deepEqual(g.officeTree.map(n=>n.positions[0].holder),['吏老','杨嗣昌','杨嗣昌']);
  assert.equal(count(),2);
});
test('an already collected picker action does not reinstate an appointment withdrawn before arrival', () => {
  const {g,c,advance}=parallelSeats();
  c._offPickerConfirm('杨嗣昌','兵部','左侍郎','兵老','resign');
  const input=JSON.parse(JSON.stringify(c._endTurn_collectInput()));
  c._offUndoAppointment('兵部','左侍郎');
  c.applyEdictActions(input.edictActions);
  advance(); c._offSyncHoldersFromChars({force:true});
  assert.deepEqual(g.officeTree.map(n=>n.positions[0].holder),['吏老','兵老','阁老']);
  assert(!g._edictTracker.some(t=>t._offTreeAppoint));
  assert(!c.findCharByName('杨嗣昌')._travelTo);
});

test('office replacements do not spawn old/new holder tasks on either tracker or the combined edict', () => {
  const {g,c,orders,appoint,advance}=harness();
  const names='甲乙丙丁戊己庚辛壬癸子丑寅卯辰巳午未申酉';
  for(const n of names) appoint('新臣'+n,'旧臣'+n,'尚书'+n);
  const input=c._endTurn_collectInput();
  assert.equal(input.edictActions.appointments.length,names.length);
  assert.equal(g._edictTracker.filter(e=>e._offTreeAppoint).length,names.length);
  assert.ok(g._edictTracker.some(e=>e.content===input.edicts.political));
  const before=orders.all(g).length;
  advance(); advance(); advance();
  assert.equal(c.getCurrentGameDay(),90);
  assert.deepEqual([before,(g._imperialReports||[]).length,g.memorials.length],[0,0,0]);
  assert.ok(g.officeTree.every(n=>n.positions[0].holder.startsWith('新臣')));
  assert.ok(g.chars.filter(ch=>ch.name.startsWith('旧臣')).every(ch=>!ch.officialTitle));
});

test('the office trip runs on its own clock; a commitment the model reports from the letter is kept as reported', () => {
  const {g,c,orders,appoint,advance}=harness();
  const ch=appoint('毕自严','郭允厚','户部尚书','南京');
  c._endTurn_collectInput();
  assert.equal(ch._travelTo,'北京');
  assert.equal(ch.location,'南京');
  const src={npc:ch.name,source_type:'鸿雁',source_conv_id:'from-letter',task:trip};
  orders.fromDialogue(g,[src],[]);
  assert.ok(g.letters.some(l=>l.to===ch.name));
  g.letters.forEach(l=>{l.status='delivered';});
  advance();
  assert.equal(ch.location,'北京');
  assert.equal(ch.officialTitle,'户部尚书');
  assert.ok(!ch._travelTo);
  assert.ok(g._chronicle.some(r=>r.type==='赴任抵达'));
  orders.fromDialogue(g,[src],[]);
  advance(); advance(); advance();
  // 问对、书信里答应的事由模型抽出来，照记一件；程序不看字猜它是不是重复的赴任
  assert.deepEqual(Array.from(orders.all(g),x=>x.c.task),[trip]);
});

test('obstructed travel and a separate task in the same conversation each keep their own row', () => {
  const {g,orders,appoint}=harness();
  const ch=appoint('毕自严','郭允厚','户部尚书','南京');
  const src={npc:ch.name,source_type:'鸿雁',source_conv_id:'c1',task:trip};
  orders.fromDialogue(g,[src,{...src,task:'接印后清查仓库'}],[{npc:ch.name,source_conv_id:'c1',task:trip,status:'obstructed',feedback:'途中受阻'}]);
  const rows=orders.all(g);
  assert.deepEqual(Array.from(rows,x=>[x.c.task,x.c.status].join()),[trip+',failed','接印后清查仓库,pending']);
  assert.equal(rows[0].c.feedback,'途中受阻');
  assert.ok(g._pendingNpcLetters.some(l=>l.content.includes('途中受阻')));
});

test('the same direct order costs energy once; the audience extractor records what the model lists', async () => {
  const {g,c,orders,appoint}=harness();
  const ch=appoint('毕自严','郭允厚','户部尚书','南京');
  g.wenduiTarget=ch.name;
  let cost=0;
  c._spendEnergy=n=>{cost+=n;};
  c._$=id=>id==='wd-order-task'?{value:'免除陕西田赋三个月'}:null;
  assert.equal(c._wdDoDirectOrder(),true);
  assert.equal(c._wdDoDirectOrder(),true);
  assert.equal(cost,2);
  assert.equal(g.fiscalConfig,undefined); // 面谕写了免税，也只是立了一件交办
  c.P.ai={key:'offline-fixture'};
  g.jishiRecords=[{char:ch.name,turn:1,playerSaid:'赴任后清查仓库',npcSaid:'遵命'}];
  c.callAI=async()=>JSON.stringify({commitments:[{task:'赴任后清查仓库'}]});
  c.extractJSON=JSON.parse;
  await c._wd_extractCommitments(ch.name);
  assert.deepEqual(Array.from(orders.all(g),x=>x.c.task),['免除陕西田赋三个月','赴任后清查仓库']);
});

test('legacy idle duplicates are archived without inventing completion or withdrawing real reports', () => {
  const {g,c,orders,appoint}=harness();
  const ch=appoint('毕自严','郭允厚','户部尚书','南京');
  const e=g._edictTracker[0];
  const legacy={id:'old',task:e.content,sourceType:'edict',sourceId:'edict:'+e.id,assignedTurn:1,deadline:3,status:'delayed',overdue:true,progress:0};
  const real={...legacy,id:'real',sourceType:'direct-order',sourceId:'direct',task:'查核旧案后呈报'};
  const failed={...legacy,id:'failed',status:'failed',feedback:'道路封阻'};
  const idle={...legacy,id:'idle',task:'命毕自严核账，限二回合内具奏'};
  const replied={...legacy,id:'replied',feedback:'人在途中，待验新印'};
  g._npcCommitments={[ch.name]:[legacy,real,failed,idle,replied]};
  g._imperialReports=[{id:'o1',taskId:'old',reason:'overdue',state:'delivered',content:'旧复命',channel:'memorial'},
    {id:'o2',taskId:'idle',reason:'overdue',state:'queued',content:'行程旧复命',channel:'letter'}];
  g.memorials=[{_taskId:'old',_taskReportId:'o1',_taskLedgerGenerated:true,status:'pending',content:'旧复命'},{id:'real-petition',content:'任免一案请裁'}];
  g._pendingNpcLetters=[{taskReportId:'o2',taskId:'idle',content:'行程旧复命'},{taskId:'real',content:'真实回报'}];
  const saved=JSON.parse(JSON.stringify(g)); c.GM=saved;
  orders.tick(saved); orders.tick(saved);
  const book=saved._npcCommitments[ch.name];
  assert.ok(book.filter(x=>x._retiredPersonnel).length===2);
  assert.ok(!book.some(x=>x.status==='completed'));
  assert.ok(book.find(x=>x.id==='failed').status==='failed');
  assert.equal(orders.all(saved).length,3);
  assert.equal(saved.memorials.length,1); assert.equal(saved.memorials[0].id,'real-petition');
  assert.equal(saved._pendingNpcLetters.length,1); assert.equal(saved._pendingNpcLetters[0].taskId,'real');
  assert.equal(saved._imperialReports.length,2);
  assert.ok(saved._imperialReports.every(r=>r.state==='dismissed'));
  assert.equal(saved._edictTracker[0].status,'pending');
  assert.equal(saved.chars.find(x=>x.name===ch.name)._travelTo,'北京');
});

(async()=>{
  let failed=0;
  for(const [name,fn] of tests){
    try { await fn(); console.log('PASS',name); }
    catch(e){ failed++; console.error('FAIL',name,e.stack); }
  }
  console.log('imperial personnel:',tests.length-failed,'passed,',failed,'failed');
  if(failed) process.exitCode=1;
})();
