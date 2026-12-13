#!/usr/bin/env node
'use strict';
const assert=require('node:assert/strict');
const h=require('./lib-player-error-regression');
const tests=[];
function test(name,fn){tests.push({name,fn});}
function watch(){
  const c=h.context({P:{conf:{agencyWatchEnabled:true}}});
  h.load(c,'tm-conspiracy.js');
  const G={turn:20,corruption:{supervision:{institutions:[{independence:5,radius:100,corruption:0,vacancies:0}]}},
    currentIssues:[],chars:[{name:'王体乾',alive:true}],
    _recentHiddenMoves:{turn:19,moves:[{actor:'王体乾',text:'密会'},{actor:'王体乾',text:'行贿'}]}};
  const run=()=>c.ConspiracyEngine._agencyWatch(G);
  run();
  return {G,run};
}
test('密探：同一人不同线索各有编号',()=>{
  const {G}=watch();
  assert.equal(new Set(G.currentIssues.map(i=>i.id)).size,2);
});
test('密探：旧档未结同类不刷屏，结案后新事可报',()=>{
  const {G,run}=watch();
  for(const issue of G.currentIssues)delete issue._spyMoveKey;
  delete G._agencyMoveReported;
  G.turn=29;G._recentHiddenMoves.turn=28;
  run();
  assert.equal(G.currentIssues.length,2);
  G.currentIssues[0].status='resolved';
  G.turn=30;G._recentHiddenMoves.turn=29;
  run();assert.equal(G.currentIssues.length,3);
});
const issue={id:'old',status:'pending',title:'赈务',description:'陕西赈济未行',category:'民生',raisedTurn:1};
const again={action:'add',title:issue.title,description:issue.description,category:issue.category};
const updates=[again,{action:'resolve',id:'old'},again,{...again,description:'陕西赈银已到，灾民待安置'},{...again,supersedes:'old',reason:'续报'}];
test('御案：Agent 真写回不复读，保留新进展和明示续案',async()=>{
  const c=h.context({callAIMessages:async()=>JSON.stringify({issue_updates:updates})});
  for(const f of ['tm-memory-issue-governance.js','tm-ai-change-pathutils.js','tm-endturn-record-specs.js','tm-endturn-agent-depth-tools.js'])h.load(c,f);
  const G={turn:3,chars:[],currentIssues:[{...issue}]};
  await c.TM.Endturn.AgentDepthTools.handle('deepen_court',{}, {GM:G});
  assert.equal(G.currentIssues[0].status,'resolved');
  assert.equal(G.currentIssues.length,3);
});
test('御案：SC1 跨回合重加旧案不复活，不删有新证据的续报',async()=>{
  const {runWriteBack}=h.fixturePrefix('smoke-writeback-lost-fields.js','async function main()','{runWriteBack}');
  const {G}=await runWriteBack({turn:3,currentIssues:[{...issue}]},{current_issues_update:updates});
  assert.equal(G.currentIssues[0].status,'resolved');
  assert.equal(G.currentIssues.length,3);
  assert.match(G.currentIssues[1].description,/已到/);
});
h.run(tests).then(()=>process.exit(process.exitCode||0)); // 关闭无头游戏的常驻计时器
