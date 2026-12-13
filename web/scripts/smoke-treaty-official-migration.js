#!/usr/bin/env node
'use strict';
// 真剧本开档，模拟旧版本已经迁过政治行动、仍带三份盟友抄本的存档。
const assert=require('node:assert/strict');
const {official}=require('./lib-political-official-fixture');
const specs=[
  ['天启','fac_mp9rsc3f4r9co','fac_mp9rsc3fex7fo'],
  ['绍宋','fac_jin','fac_xixia'],
  ['晚唐','唐·魏博镇','唐·成德镇']
];
let fail=0;
for(const [prefix,aid,bid] of specs) {
  try {
    const c=official(prefix), B=c.TM.PoliticalActions;
    const f=id=>c.GM.facs.find(x=>x.id===id);
    const a=f(aid),b=f(bid);
    assert.equal(c.GM._npcActionState.politicalVersion,1);
    a.aiStrategy={posture:'守',alliances:['旧名'],allianceIds:['亡国'],treatyAllianceIds:['亡国']};
    c.GM.treaties=[{id:'old',from:a.name,to:b.name,type:'alliance',title:'守望',status:'active',expiresTurn:5}];
    const restore=raw=>{
      c.GM=JSON.parse(raw);
      assert.equal(B.migrate().ok,true);
      assert.equal(c.GM.treaties[0].expiryTurn,5);
      assert.equal(c.GM.treaties[0].expiresTurn,undefined);
      assert.deepEqual(Array.from(f(aid).aiStrategy.allianceIds),[bid]);
      assert.deepEqual(Array.from(f(bid).aiStrategy.alliances),[a.name]);
      return JSON.stringify(c.GM);
    };
    const once=restore(JSON.stringify(c.GM)), twice=restore(once);
    assert.equal(once===twice,true,'迁移后再次存读要逐字相同');
    assert.deepEqual(JSON.parse(once).facs.find(x=>x.id===aid).aiStrategy,{posture:'守'});
    c.GM.turn=5;
    assert.deepEqual(Array.from(f(aid).aiStrategy.allianceIds),[]);
    console.log('PASS '+prefix+' 旧盟友迁移；二次存读逐字相同；到期不续；'+Buffer.byteLength(once)+' bytes');
  } catch(e) {fail++;console.error('FAIL '+prefix+': '+e.message.slice(0,250));}
}
if(fail)process.exitCode=1;
