'use strict';
// Use the production view model and map lifecycle methods; replace only the
// heavyweight renderer calls by counters so this runs without a GL context.
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const read = f=>fs.readFileSync(path.join(__dirname,'../ui',f),'utf8');
const code = read('scene/map/index.js');
const program = require('acorn').parse(code, {ecmaVersion:'latest',sourceType:'module'});
const helpers = program.body.filter(n=>n.type==='FunctionDeclaration' &&
  ['settlementView','settlementRedraw'].includes(n.id.name)).map(n=>code.slice(n.start,n.end)).join('\n');
const factory = program.body.find(n=>n.type==='ExportNamedDeclaration' && n.declaration?.id?.name==='createMapView');
const view = factory.declaration.body.body.flatMap(n=>n.declarations || []).find(d=>d.id.name==='mapView');
const active = ['setWorld','setRegions','setOwnership','setCapitals','setSettlements','setImportant'];
const functions = view.init.properties.filter(n=>n.method && active.includes(n.key.name));
assert.equal(functions.length,active.length);
const methods = functions.map(n=>code.slice(n.start,n.end)).join(',\n')+',';

function fixture(counts){
  return Function('counts',`
    ${helpers}
    let regions=[],factions={},settle=null,drawnSettlement=null,ids,hoverKey,pickKey,pairs,colorMemo,focusSet,primaryRe;
    const noop=()=>{},data={},spotMemo=new Map(),ringMemo=new Map();
    const regionIndexAt=noop,idMap=noop,settleCenters=noop,writeIds=noop,applyPolitics=noop,labelData=noop,primaryOf=noop;
    const regionTex={},uniforms={uFocus:{},uHover:{},uSelected:{}};
    const lines={setRegions:noop,setFocus:noop,setHover:noop,setPicked:noop};
    const labels={setCapitals(x){this.capitals=new Set(x)},setImportant(x){this.important=new Set(x)},setData:noop};
    function buildCities(){counts.cities++;if(counts.fault)throw Error('draw interrupted');}
    function buildTrees(){counts.trees++;}
    function precompile(){counts.compiles++;return Promise.resolve();}
    return {${methods} get current(){return settle}};
  `)(counts);
}
(async()=>{
  const model=await import('data:text/javascript;base64,'+Buffer.from(read('model/settlement.js')).toString('base64'));
  const counts={cities:0,trees:0,compiles:0},map=fixture(counts);
  const regions=Array.from({length:566},(_,i)=>({id:'r'+i,center:[i,i+4]}));
  const input={regions,factions:{}};
  const list=regions.map((r,i)=>({...model.settlementOf({prosperity:47,commerce:2e5,mouths:2.4e5}),village:i%2?1.2:1}));
  const calls=()=>[counts.cities,counts.trees,counts.compiles];
  const delta=(name,fn,want)=>{
    const before=calls();fn();
    assert.deepEqual(calls().map((x,i)=>x-before[i]),want,name);
  };
  const both=[1,1,1],neither=[0,0,0];
  await map.setWorld({regions:input,capitals:[0],important:[3],settlements:list});
  assert.deepEqual(calls(),both);
  const deep=structuredClone(list);
  delta('fresh equal data',()=>map.setSettlements(deep),neither);
  assert.equal(map.current,deep);
  delta('irrelevant score only',()=>{deep[5].score+=1;map.setSettlements(deep);},neither);
  delta('village density only',()=>{deep[5].village=0.6;map.setSettlements(deep);},[0,1,1]);
  for(const [field,value] of Object.entries({style:'nomad',culture:'korea',tier:8,ruined:true,markets:3,port:true,portBuilt:true})){
    delta(field,()=>{deep[4][field]=value;map.setSettlements(deep);},both);
    delta(field+' repeat',()=>map.setSettlements(deep),neither);
  }
  delta('in-place landmark edit',()=>{deep[0].landmarks.push('tower');map.setSettlements(deep);},both);
  delta('new center',()=>{regions[0].center[1]++;map.setSettlements(deep);},both);
  delta('region missing',()=>{deep[1]=null;map.setSettlements(deep);},both);
  map.setImportant([2]);delta('important change',()=>map.setSettlements(deep),both);
  map.setCapitals([1]);delta('capital change',()=>map.setSettlements(deep),both);
  delta('wrong length',()=>map.setSettlements(deep.slice(1)),both);
  delta('return to valid',()=>map.setSettlements(deep),both);
  map.setRegions(input);delta('replace world',()=>map.setSettlements(deep),both);
  counts.fault=true;deep[2].tier+=1;assert.throws(()=>map.setSettlements(deep),/draw interrupted/);
  counts.fault=false;delta('rebuild after failed draw',()=>map.setSettlements(deep),both);
  const sparse=deep.slice();delete sparse[2];
  delta('sparse input',()=>map.setSettlements(sparse),both);
  delta('repeat sparse input',()=>map.setSettlements(sparse),neither);
  delta('clear',()=>map.setSettlements(null),both);
  await map.setWorld({regions:input,settlements:list});
  const start=performance.now();
  delta('100 repeated 566-region updates',()=>{for(let i=0;i<100;i++)map.setSettlements(list);},neither);
  console.log('PASS 100 unchanged updates, no city/tree/compile calls, CPU-only checks ms='+(performance.now()-start).toFixed(1));
})().catch(e=>{console.error(e.message);process.exitCode=1;});
