'use strict';
// Ordinary consolidation of locally simulated old-save layers. No model service.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {context}=require('./lib-memory-upgrade-r2');
const plain='普通年景：州里按原账公开粮册。',reserved='仅作夹具识别的专册情景一。',reservedDay='仅作夹具识别的专册情景二。';
function fixture(include='mixed'){
  const c=context(),g=c.GM;
  c._dbg=()=>{};c.extractJSON=JSON.parse;c.TM.Referee={};
  for(const file of ['tm-referee-history.js','tm-memory-anchors.js','tm-post-turn-jobs.js'])
    vm.runInContext(fs.readFileSync(path.resolve(__dirname,'..',file),'utf8'),c,{filename:file});
  g.turn=30;
  const normal={id:'ordinary-old-l2',turnBucket:5,turnRange:'1-5',summary:plain};
  const held=[
    {id:'old-special-l2',turnBucket:10,turnRange:'6-10',summary:reserved,_refereeCloseout:{schema:1}},
    {id:'new-special-l2',turnBucket:15,turnRange:'11-15',summary:reservedDay,_refereeDayCloseout:{schema:1}}
  ];
  g._memoryLayers={L1:[],L2:include==='reserved'?held:include==='ordinary'?[normal]:[normal,...held],L3:[]};
  const input=[],cool=JSON.stringify(g._memoryLayers.L2);
  let release,observe;
  const first=new Promise(r=>{observe=r;});
  const oldAnswer={theme:'寻常山川的旧历',atmosphere:'按通常簿册层整理'};
  c.callAIMessages=async messages=>{
    input.push(JSON.stringify(messages));observe();
    const reply=JSON.stringify({...oldAnswer,L3:oldAnswer});
    if(include==='ordinary')return await new Promise(r=>{release=()=>r(reply);});
    return reply;
  };
  return {c,g,input,cool,first,release:()=>release()};
}
async function run(which,include){
  const {c,g,input,cool,first,release}=fixture(include);
  const writer=()=>{
    if(which==='freshness')return c._ensureMemoryFreshness(g);
    if(which==='legacy')return c._scL3Condense(30);
    return c.TM.MemorySteward.run(g);
  };
  if(include==='ordinary'){
    const work=writer();
    await Promise.race([first,work.then(()=>assert.fail('expected actual fixed transport'))]);
    // The original was lawful at send, but the real source is now restricted.
    // Replace the row object to model a fresh native projection before completion.
    g._memoryLayers.L2=[{...g._memoryLayers.L2[0],_refereeCloseout:{schema:1}}];
    const current=JSON.stringify(g._memoryLayers.L2);
    release();await work;
    assert.equal(input.length,1);assert(input[0].includes(plain));
    assert.equal(g._memoryLayers.L3.length,0,'an optional late summary cannot certify an original no longer in its ordinary source set');
    assert.equal(JSON.stringify(g._memoryLayers.L2),current);
    return;
  }
  await writer();
  assert.equal(JSON.stringify(g._memoryLayers.L2),cool,'original scoped and ordinary scene rows are not rewritten');
  if(include==='reserved'){
    assert.equal(input.length,0,'no consolidation request when there is no ordinary source');
    assert.equal(g._memoryLayers.L3.length,0,'do not invent a new ordinary outline from only scoped rows');
    return;
  }
  assert.equal(input.length,which==='freshness'?0:1);
  const output=JSON.stringify(g._memoryLayers.L3),sent=input.join('\n');
  assert.equal(g._memoryLayers.L3.length,1);
  assert((which==='freshness'?output:sent).includes(plain),'usual ordinary source still participates');
  assert(![reserved,reservedDay].some(mark=>[output,sent].some(text=>text.includes(mark))),
    which+' promotes neither sort of excluded source into a generic outline or its request');
}
(async()=>{
  const only=process.argv[2];
  for(const writer of only?[only]:['freshness','legacy','steward']){
    await run(writer,'mixed');await run(writer,'reserved');
    if(writer!=='freshness')await run(writer,'ordinary');
    console.log('PASS real ordinary L3 writer leaves scoped source layers owned and unchanged',writer);
  }
})().catch(error=>{console.error(error.stack);process.exitCode=1;});
