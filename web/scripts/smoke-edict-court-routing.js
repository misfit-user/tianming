#!/usr/bin/env node
'use strict';
// 诏令发给谁：只认官制树点的任命。正文里提到谁不算，也不照「令某人办某事」的字眼派信。
// 真实草稿采集、模型回写过滤、实任。无需网络。
const assert = require('node:assert/strict');
const h = require('./lib-player-error-regression');
function setup(text) {
  const c = h.writer(), cap = '京师';
  const chars = [{id:'a',name:'孙承宗',alive:true,location:cap,faction:'甲'}, {id:'b',name:'孙传庭',alive:true,location:'商州',faction:'甲'}];
  const G = c.GM = h.baseGM({chars, turn:2, vars:{}, letters:[], memorials:[], _capital:cap, _edictTracker:[], edicts:[],
    officeTree:[{name:'兵部',positions:[{id:'local',name:'兵部尚书',holder:''}]},{name:'户部',positions:[{id:'remote',name:'户部尚书',holder:'孙传庭'}]}]});
  c.P = {playerInfo:{factionName:'甲'},conf:{}};
  let n=0;
  Object.assign(c,{_$:id=>id==='edict-pol'?{value:text}:null,uid:()=>String(++n),recordPlayerDecision(){},addEB(){},_dbg(){},
    generateChancellorSuggestions:()=>[],resetTurnChanges(){},toast(){},findCharByName:name=>G.chars.find(ch=>ch.name===name),
    _isSameLocation:(a,b)=>a===b});
  for(const f of ['tm-endturn-edict.js','tm-edict-effects.js','tm-edict-outcomes.js','tm-endturn-prep.js']) h.load(c,f);
  return {G,c};
}
// 官制树上点了任命：现任已写上，政令栏带着那整句，册上一行带人、职两个编号
const line='任命孙传庭为户部·户部尚书';
function picked(G) {
  G._edictTracker.push({id:'pick',content:line,category:'政令',turn:2,status:'pending',_offTreeAppoint:true,
    _appointmentAction:{character:'孙传庭',characterId:'b',dept:'户部',position:'户部尚书',positionId:'remote'}});
}
h.run([
  {name:'官制树点的远地官员：告身上路，任免本身不等它',fn(){
    const {G,c}=setup(line+'。');picked(G);
    const input=c._endTurn_collectInput(),t=G._edictTracker.find(x=>x.id==='pick');
    assert.deepEqual(JSON.parse(JSON.stringify(input.edictActions.appointments.map(a=>[a.source,a.edictId,a.character]))),[['office-tree','pick','孙传庭']]);
    assert.equal(t._deliveryStatus,'local');
    assert.equal(t._noticeLetterIds.length,1);
    assert.equal(G.letters.length,1);
    assert.equal(G.letters[0].to,'孙传庭');
    assert.equal(G.letters[0].status,'traveling');
    assert.equal(G.chars[1].location,'商州'); // 签发不等于人已抵京
  }},
  {name:'玩家把那一句从政令里删了，点的任命不再算',fn(){
    const {G,c}=setup('孙传庭旧奏已阅。');picked(G);
    assert.equal(c._endTurn_collectInput().edictActions.appointments.length,0);
  }},
  {name:'正文提到远地的人：不发信，不任官，原文照登',fn(){
    for(const text of ['任命孙承宗为兵部尚书；任命孙传庭为户部尚书。','孙传庭旧奏已阅。任命孙承宗为兵部尚书。','令孙传庭复查钱粮并具奏。']) {
      const {G,c}=setup(text),input=c._endTurn_collectInput(),t=G._edictTracker[0];
      assert.equal(t.content,text);
      assert.equal(t._deliveryStatus,'local');
      assert.equal(G.letters.length,0);
      assert.equal(input.edictActions.appointments.length,0);
      assert.equal(G.officeTree[0].positions[0].holder,'');
    }
  }},
  {name:'模型给出结构化任命：照编号落到官制，回执挂在这道诏上',fn(){
    const {G,c}=setup('任命孙承宗为兵部尚书。');
    const input=c._endTurn_collectInput(),t=G._edictTracker[0],ctx={input,apply:{}};
    const ai={office_assignments:[{effectId:'local',edictId:t.id,name:'孙承宗',post:'兵部尚书',action:'appoint'}],
      edict_feedback:[{edictId:t.id,status:'completed',feedback:'按旨施行。',effectRefs:['office_assignments[0]']}]};
    c.TM.EdictEffects.begin(G,c.P,ctx,ai);
    const receipts=c.TM.EdictEffects.finish(G,ctx,ai);
    c.TM.EdictOutcomes.receive(G,ai,input.edicts,G.turn,receipts);
    assert.equal(ai.office_assignments.length,1);
    assert.notEqual(t.status,'pending_delivery');
  }}
]);
