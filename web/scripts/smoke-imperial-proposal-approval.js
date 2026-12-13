'use strict';
// SC25 and SC25c use the same proposal owner; exercise it and the real memory-editor click handler.
const fs=require('fs'),path=require('path'),vm=require('vm'),assert=require('node:assert/strict'),acorn=require('acorn');
const web=process.env.TM_WEB_ROOT||path.resolve(__dirname,'..');
let panel, answer, notices=[], calls=[], failWrite=false;
function element() {
  return {id:'',dataset:{},children:[],classList:{add(){},remove(){}},set innerHTML(v){this.html=v;this.children=[];},
    appendChild(e){this.children.push(e);},addEventListener(name,callback){this[name]=callback;},querySelector(){return element();}};
}
const body=element(),nav=element(),approve=element(),reject=element(),add=element(),head=element();
approve.dataset.idx=reject.dataset.idx='0';
body.querySelectorAll=name=>name==='.imp-cand-approve'?[approve]:name==='.imp-cand-reject'?[reject]:[];
body.querySelector=name=>name==='#imp-add-btn'?add:null;
const doc={head,body:{appendChild(el){panel=el;}},createElement:element,
  getElementById:name=>({'mem-nav':nav,'mem-body':body,'tm-mem-panel':panel}[name]||null)};
const order='着户部速拨东江镇欠饷。', longTerm='以每年仓场核查为常制', other='登记第二项候审建议';
const c={document:doc,addEventListener(){},GM:{turn:9},prompt(){return answer;},alert(t){notices.push(t);}};
c.window=c;vm.createContext(c);
for(const f of ['tm-endturn-followup.js','tm-memory-tables.js','tm-memory-ui.js'])
  vm.runInContext(fs.readFileSync(path.join(web,f),'utf8'),c,{filename:f});
const tables=c.MemTables, queued=c.TM.Endturn.AI.followup._queueImperialCandidates;
assert.equal(typeof queued,'function');
const source=(content,importance,condition='')=>({content,importance,confidence:0.99,condition});
const initial=tables.getSheet('imperialEdict');
assert.equal(initial.rows.length,0);
assert.equal(queued(c.GM,[source(order,0.99),source(longTerm,0.9,'各地每岁终'),source('不重要',0.1)],9),2);
assert.equal(queued(c.GM,[source(order,1)],9),0);
assert.equal(tables.getSheet('imperialEdict').rows.length,0);
assert(!tables.buildTablesInjection({}).includes(order));
assert.equal(c.GM._imperialCandidates[0].condition,'');
assert.equal(c.GM._imperialCandidates[0].status,'pending');
const write=tables.editorWrite;tables.editorWrite=(...args)=>{
  calls.push(args);
  return failWrite?{ok:false,reason:'测试拒绝'}:write(...args);
};
c.MemoryUI.open();
nav.children.find(n=>n.dataset.key==='imperialEdict').click();
assert(body.html.includes('未填写'));
answer=null;approve.click();assert.equal(calls.length,0);
answer='   ';approve.click();assert.equal(calls.length,0);
answer='本回合欠饷未交割时';failWrite=true;approve.click();
assert.equal(c.GM._imperialCandidates[0].status,'pending');
assert(notices.some(x=>x.includes('测试拒绝')));
failWrite=false;c.GM.turn=10;approve.click();
assert.equal(c.GM._imperialCandidates[0].status,'approved');
assert.equal(tables.getSheet('imperialEdict').rows[0][2],answer);
assert.equal(tables.getSheet('imperialEdict').rows[0][3],'10');
assert(tables.buildTablesInjection({}).includes(order));
reject.click();assert.equal(c.GM._imperialCandidates[1].status,'rejected');
queued(c.GM,[source(other,0.8,'商议时')],10);
c.MemoryUI.refresh();
approve.click();assert.equal(tables.getSheet('imperialEdict').rows[1][2],'商议时');
for(const action of ['approve','reject']){
  c.GM._imperialCandidates=[];
  queued(c.GM,Array.from({length:30},(_,i)=>source('建议'+i,.99,i?'岁终':'')),10);
  c.MemoryUI.refresh();
  const before=tables.getSheet('imperialEdict').rows.length;
  queued(c.GM,[source('后台补录',.98,'岁终')],10);
  (action==='approve'?approve:reject).click();
  assert.equal(tables.getSheet('imperialEdict').rows.length,before,'过期按钮不可批准错位项');
  assert(c.GM._imperialCandidates.every(c=>c.status==='pending'),'过期按钮不可拒绝错位项');
}
{
  const text='已签发的旧常制';
  assert.equal(tables.editorWrite('imperialEdict','insert',{values:{0:'7',1:text,2:'年终',3:'2',4:'true'}}).ok,true);
  const before=JSON.stringify(tables.getSheet('imperialEdict').rows);
  c.GM._imperialCandidates=[];
  queued(c.GM,[source(text,.98,'年终'),source(text,.98,'每月')],10);
  c.MemoryUI.refresh();
  approve.click();
  assert.equal(c.GM._imperialCandidates[0].status,'approved');
  approve.click();
  assert.equal(c.GM._imperialCandidates[1].status,'pending');
  assert.equal(JSON.stringify(tables.getSheet('imperialEdict').rows),before,'同文建议不能覆盖旧政策、隐藏与颁行日');
}
console.log('PASS 高分建议不落长期账；须明确条件，手工批准和拒绝仍可用，写入失败不虚报');

// Genuine official start and queued follow-up paths; only the model response is a stub.
const integrity=path.join(web,'scripts','smoke-start-game-data-integrity.js');
const sourceText=fs.readFileSync(integrity,'utf8').replace(/^#![^\n]*\n/,'');
const integrityTree=acorn.parse(sourceText,{ecmaVersion:'latest'});
function isMainCall(node) {
  if (!node || node.type!=='CallExpression') return false;
  return node.callee.type==='FunctionExpression' ? node.callee.id?.name==='main' :
    node.callee.type==='MemberExpression' && isMainCall(node.callee.object);
}
const entry=integrityTree.body.find(n=>n.type==='ExpressionStatement'&&isMainCall(n.expression));
assert(entry,'find suite entry by syntax without executing test cases a second time');
const H=new Function('require','process','__dirname','__filename','module','exports',
  sourceText.slice(0,entry.start)+'\nreturn {loadGame,dispose:()=>disposeGame()};')
  (require,process,path.dirname(integrity),integrity,{exports:{}},{});
(async()=>{
  const c=H.loadGame(null);
  const sc=JSON.parse(fs.readFileSync(path.join(web,'../scenarios/天启七年·九月（官方）.json'),'utf8'));
  c.__source=sc;
  vm.runInContext("P.scenarios=P.scenarios.filter(s=>s.id!==__source.id);P.scenarios.push(__source);P.ai.key='';P.ai.url='';P.ai.model='';doActualStart(__source.id);",c,{timeout:60000});
  const g=c.GM;
  c.fetch=()=>{throw Error('禁止联网');};
  for(const [name,sc25cEnabled] of [['sc25c',true],['sc25',false]]){
    c.P.ai.sc25cEnabled=sc25cEnabled;
    g._turnAiResults={};
    const jobs={},calls=[];
    const ctx={input:{edicts:{military:order}},results:{sc1:{turn_summary:'核办东江镇欠饷'}},
      record:{shizhengji:'户部已经核办东江镇欠饷。'},prompt:{sc},subcalls:{
        _runSubcallBatch:async()=>[],
        _runSubcall:async(id,label,tier,fn)=>id===name?fn():null,
        _queuePostTurnSubcall:(id,fn)=>{jobs[id]=fn;},
        _flushQueuedPostTurnSubcalls:()=>{},
        _awaitQueuedPostTurnSubcallsById:async()=>{},
        _tok:n=>n,_checkTruncated(){},_buildFetchBody:()=>({}),_effectiveOutCap:n=>n,
        _modelTemp:0.5,_modelFamily:'openai',
        _callEndturnAI:async(body,opts)=>{
          calls.push(opts.id);
          const values=opts.label.includes('strategic')?{consolidated:'已核',key_threads:[],npc_trajectories:[]}:
            {immediate_foreshadow:[],turn_memory:[],state_board:{},imperial_candidates:[source(order,.99),source(longTerm,.98,'年终')]};
          return {ok:true,data:{},raw:JSON.stringify(values)};
        },
        _parseOrRepairJsonResult:async raw=>({raw,parsed:JSON.parse(raw)})
    }};
    await c.TM.Endturn.AI.followup.run(ctx);
    assert.equal(typeof jobs[name],'function');
    const orig=JSON.stringify(c.MemTables.getSheet('imperialEdict').rows);
    await jobs[name]();
    assert(calls.includes(name),name+' 真执行至模型返回');
    assert.equal(JSON.stringify(c.MemTables.getSheet('imperialEdict').rows),orig,name+' 不写长期皇命表');
    assert(!c.MemTables.buildTablesInjection({include:['imperialEdict']}).includes(order));
    assert.equal(g._imperialCandidates.length,2,name+' 候选重提不重复');
    assert(g._imperialCandidates.every(p=>p.status==='pending'));
  }
  console.log('PASS 官方天启，两种 AI 路径均不会把未经批准的单次补饷变成长期政策');
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(H.dispose);
