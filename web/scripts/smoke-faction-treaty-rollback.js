#!/usr/bin/env node
'use strict';
const assert=require('node:assert/strict');
const {politicalFixture}=require('./lib-political-action-fixture');
function check(kind, revert) {
  const c=politicalFixture();
  c.load('tm-faction-war-events.js');
  c.load('tm-endturn-apply.js');
  c.TreatySystem.createTreaty('alliance','甲国','乙国');
  const before=JSON.stringify(c.GM);
  assert.deepEqual(Array.from(c.GM.facs[0].aiStrategy.alliances),['乙国']);
  const observed=[];
  c.TM.WorldRestoreViews=c.TM.WorldRestoreViews||{};
  c.TM.WorldRestoreViews.observer=g=>observed.push([g===c.GM,g.treaties[0].active]);
  revert(c);
  assert.equal(JSON.stringify(c.GM),before);
  assert.deepEqual(Array.from(c.GM.facs[0].aiStrategy.alliances||[]),['乙国']);
  assert.deepEqual(Array.from(c.GM.facs[1].aiStrategy.allianceIds||[]),['fa']);
  assert.deepEqual(observed,[[true,true]]);
  c.TreatySystem.breakTreaty(c.GM.treaties[0],'甲国');
  assert.deepEqual(Array.from(c.GM.facs[1].aiStrategy.allianceIds),[]);
  console.log('PASS '+kind+' 回滚后只读盟友仍在，续写仍跟原约变动');
}
check('宣战落账', c=>{
  c.CasusBelliSystem.declareWar=()=>({success:false,message:'战事不成'});
  const res=c.applyAITurnChanges({_landFactionWarDeclare:true,narrative:'',faction_war_declare:[{attacker:'甲国',defender:'乙国',breach:'背盟'}]});
  assert.match(JSON.stringify(res.applied.failed),/战事不成/);
});
check('批量落账', c=>{
  const res=c.applyAITurnChanges({_landFactionPactBreak:true,narrative:'',faction_pact_break:[
    {from:'甲国',to:'乙国',pact:'同盟'},{from:'甲国',to:'乙国',pact:'互市'}
  ]});
  assert.equal(res.rolledBack,true);
});
const c=politicalFixture();
c.fa.aiStrategy={alliances:['旧称'],allianceIds:['lost']};
const raw=JSON.stringify(c.GM);
const result=c.TM.AIChange.WriteGuards.runAtomicMutation(()=>{c.TM.FactionDiplomacy.refreshCaches(c.GM);return {ok:false,reason:'旧档迁移失败'};});
assert.equal(result.rolledBack,true);
assert.equal(JSON.stringify(c.GM),raw);
console.log('PASS 迁移本身失败时不趁回滚改旧档');
