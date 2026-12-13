#!/usr/bin/env node
'use strict';
// 走问天确认写库、SC2 事实装配、Agent 叙事工具；模型仅本地收集入参。
const h=require('./lib-player-error-regression'),assert=require('node:assert/strict');
const {context:c}=h.fixturePrefix('smoke-wentian-hardchange.js',"assert(context._wtNormalizeHardChangePath(", '{context}');
const g=c.GM;
g.turn=4;
let actor={id:'r',name:'朱由检'};
Object.assign(c,{TM:{Player:{getCharacter:()=>actor}},_$:()=>null,_wtRenderHistory(){},toast(){},
  _wtPending:{turn:g.turn,category:'hardChange',raw:'不应泄露原始指令',hardChange:{path:'国库',op:'add',value:50000000}}});
h.extracted(c,'tm-game-loop.js',['_wtConfirmPending']);
for(const f of ['tm-turn-ledger-facts.js','tm-ai-change-pathutils.js','tm-endturn-record-specs.js','tm-endturn-agent-depth-tools.js'])h.load(c,f);
c._wtConfirmPending();
assert.equal(g.guoku.money,50000100);
const dir=g._playerDirectives.at(-1);
const src=h.read('tm-endturn-followup.js');
const a=src.indexOf('var _buildSc2FactsCore = function() {');
const b=src.indexOf('\n      };',a);
function facts(){
  const sub=h.context({TM:c.TM,GM:g,p1:{},shizhengji:'',shiluText:'',personnelChanges:[],edicts:{},xinglu:'',memRes:[],
    _buildLateSpecialtySummary:()=>'',_tmLimitPromptSection:(_n,t,max)=>String(t||'').slice(0,max),_dbg(){}});
  return h.vm.runInContext(src.slice(a,b+10)+';_buildSc2FactsCore().p1Summary',sub);
}
const tests=[];
const test=(name,fn)=>tests.push({name,fn});
test('SC2：问天事实仅供成文，区分旁白与人物对白',()=>{
  const str=facts();
  assert.match(str,/旁白.*第三人称/);assert.match(str,/对白.*第一人称/);
  assert.match(str,/问天.*50000000/);assert.match(str,/已知/);
  assert.doesNotMatch(str,/不应泄露原始指令/);
  assert.equal(g.guoku.money,50000100);
});
test('不向切换后身份灌入国库，不重播撤销、失败、旧回合',()=>{
  actor={id:'p',name:'百姓甲'};
  assert.doesNotMatch(facts(),/50000000|朱由检/);
  actor={id:'r',name:'朱由检'};
  dir._undone=true;assert.doesNotMatch(facts(),/50000000/);delete dir._undone;
  dir.hardChange._applied=false;assert.doesNotMatch(facts(),/50000000/);dir.hardChange._applied=true;
  g.turn=5;assert.doesNotMatch(facts(),/50000000/);g.turn=4;
});
test('Agent：按引擎推进前的操作回合取事实，不重写正文或对白',async()=>{
  const seen=[];
  c.callAIMessages=async msgs=>{
    const text=msgs[1].content;seen.push(text);
    if(seen.length===1)return JSON.stringify({beats:['查账']});
    if(/houren_xishuo/.test(text))return JSON.stringify({houren_xishuo:'朱由检说：“朕已知之。”'});
    return JSON.stringify({shizhengji:'户部复奏。',zhengwen:'查账。',playerInner:'朕已知之。'});
  };
  g.turn=5;g._turnReport=[];
  const result=await c.TM.Endturn.AgentDepthTools.handle('deepen_narrative',{}, {GM:g,input:{resolutionTurn:4}});
  assert.ok(result.ok);assert.equal(seen.length,3);
  for(const request of seen)assert.match(request,/问天.*50000000/);
  assert.equal(g._agentChronicle.hourenXishuo,'朱由检说：“朕已知之。”');
  assert.equal(g._agentChronicle.playerInner,'朕已知之。');
  assert.equal(g.guoku.money,50000100);
});
h.run(tests);
