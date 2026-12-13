#!/usr/bin/env node
'use strict';
// 玩家回报 B2 / E2；真实草稿采集、SC1 过滤、实任、跨回合读档。无需网络。
const assert = require('node:assert/strict');
const h = require('./lib-player-error-regression');
const title = '任命孙承宗为兵部尚书；任命孙传庭为户部尚书。';
function setup(text, published = false) {
  const c = h.writer(), cap = '京师';
  const chars = [{id:'a',name:'孙承宗',alive:true,location:cap,faction:'甲'}, {id:'b',name:'孙传庭',alive:true,location:'商州',faction:'甲'}];
  const G = c.GM = h.baseGM({chars, turn:2, vars:{}, letters:[], memorials:[], _capital:cap, _edictTracker:[],
    edicts:published?[{id:'prom',status:'promulgated',text,turn:2}]:[],
    officeTree:[{name:'兵部',positions:[{id:'local',name:'兵部尚书',holder:''}]},{name:'户部',positions:[{id:'remote',name:'户部尚书',holder:''}]}]});
  c.P = {playerInfo:{factionName:'甲'},conf:{}};
  let n=0;
  Object.assign(c,{_$:id=>!published&&id==='edict-pol'?{value:text}:null,uid:()=>String(++n),recordPlayerDecision(){},addEB(){},_dbg(){},
    generateChancellorSuggestions:()=>[],resetTurnChanges(){},toast(){},findCharByName:name=>G.chars.find(ch=>ch.name===name),
    _isSameLocation:(a,b)=>a===b,_reactToEdicts(){}});
  for(const f of ['tm-endturn-edict.js','tm-edict-effects.js','tm-edict-outcomes.js','tm-endturn-prep.js']) h.load(c,f);
  return {G,c};
}
function check(text, published=false, blocked=false) {
  const {G,c}=setup(text,published);
  const input=c._endTurn_collectInput(), t=G._edictTracker[0], ctx={input,apply:{}};
  const ai={office_assignments:[{effectId:'local',edictId:t.id,name:'孙承宗',post:'兵部尚书',action:'appoint'}],
    edict_feedback:[{edictId:t.id,status:'completed',feedback:'按旨施行。',effectRefs:['office_assignments[0]']}]};
  c.TM.EdictEffects.begin(G,c.P,ctx,ai);
  const receipts=c.TM.EdictEffects.finish(G,ctx,ai);
  c.TM.EdictOutcomes.receive(G,ai,input.edicts,G.turn,receipts);
  assert.equal(ai.office_assignments.length, blocked?0:1, text);
  assert.equal(t.status==='pending_delivery',blocked);
  assert.equal(t._deliveryStatus,blocked?'sending':'local');
  if(blocked) { assert.equal(G.letters[0].status,'traveling'); return; }
  c.applyEdictActions(input.edictActions);
  assert.equal(G.officeTree[0].positions[0].holder,'孙承宗');
  if(text===title) {
    assert.equal(G.officeTree[1].positions[0].holder,'孙传庭');
    assert.equal(G.chars[1].location,'商州'); // 签发不等于人已抵京
    assert.equal(G.letters[0].status,'traveling');
  } else assert.equal(G.letters.length,0);
}
function restore(manual=false) {
  const {c,G}=setup('');
  G.turn=3;
  G._savedLetters=[{id:'courier',_edictId:'ed',_autoFromEdict:!manual,to:'孙传庭',letterType:'formal_edict',status:'traveling'}];
  G._savedEdictTracker=[{id:'ed',content:title,turn:1,status:'pending_delivery',_deliveryChecked:true,_deliveryStatus:'sending',
    _remoteTargets:['孙传庭'],_letterIds:['courier'],feedback:'信使尚在途中，执行结果须待送达后核实。'}];
  h.extracted(c,'tm-save-lifecycle.js',['_tmHasOwn','_restoreSavedFields']);
  c._restoreSavedFields();
  const t=G._edictTracker[0];
  assert.equal(t.status,manual?'pending_delivery':'pending');
  assert.equal(t._deliveryStatus,manual?'sending':'local');
  assert.equal(t._letterIds.length,manual?1:0);
  assert.equal(G.letters[0].status,'traveling');
  assert.equal(G.officeTree[0].positions[0].holder,'');
  if(!manual)assert(!t.feedback.includes('信使尚在途中'));
  const saved=JSON.stringify(t);c._restoreSavedFields();assert.equal(JSON.stringify(t),saved);
}
h.run([
  {name:'京外任命不冻结京内落地，保留真实驿信',fn:()=>check(title)},
  {name:'整篇颁行走同一分流',fn:()=>check(title,true)},
  {name:'提及旧奏不是收件人',fn:()=>check('孙传庭旧奏已阅。任命孙承宗为兵部尚书。')},
  {name:'远程实务仍受驿递约束',fn:()=>check('令孙传庭复查钱粮并具奏。',false,true)},
  {name:'附带远程实务不能绕过送达',fn:()=>check(title+'令孙传庭复查钱粮。',false,true)},
  {name:'恢复旧档立即纠正误挂，不代办任命',fn:()=>restore(false)},
  {name:'真实手工信件不被提前送达',fn:()=>restore(true)}
]);
