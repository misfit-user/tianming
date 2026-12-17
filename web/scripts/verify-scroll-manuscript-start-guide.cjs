'use strict';
const assert=require('node:assert/strict'), fs=require('node:fs'), path=require('node:path');
const web=process.argv[2]||path.resolve(__dirname,'..');
const source=fs.readFileSync(path.join(web,'preview','scroll-workshop.js'),'utf8');
const a=source.indexOf('  function firstManuscriptStep('),b=source.indexOf('  function expandManuscript(',a);
assert(a>=0&&b>a);
const extract=new Function('app',`
const {state, sc, fields, startSummary, btn, captureView, guide, $, modal, trail, doc, m}=app;
let adding=null; const writingSpec=()=>['overview'];
${source.slice(a,b)}
return {firstManuscriptStep, firstManuscriptLine, starterFromManuscript};
`);
const data={factions:[],characters:[],overview:'已写世界'};
const state={documentOrigin:{kind:'new'}}, trail=[], routes=[];
const modal={open:false,classList:{contains:()=>false}}, spec=['overview'];
let contract={legacy:true,issue:'尚无旧式人选'};
const shell={state,sc:()=>data, fields:{groups:()=>[['开局身份']]},startSummary:()=>contract,
  btn:(_action,text)=>text, captureView:()=>({t:0}),guide:n=>routes.push(n),
  $:()=>({selectionStart:1,selectionEnd:3}),modal,trail,doc:'sample',m:0};
const unit=extract(shell);
assert.equal(unit.firstManuscriptStep(spec).chapter,2);
assert.match(unit.firstManuscriptLine(spec),/留在这里写开场/);
data.factions.push({id:'state'});
assert.equal(unit.firstManuscriptStep(spec).chapter,1);
assert.match(unit.firstManuscriptLine(spec),/无需现在指定由谁开局/);
data.characters.push({id:'person'});
assert.equal(unit.firstManuscriptStep(spec).chapter,0);
assert.match(unit.firstManuscriptLine(spec),/试跑前再核对/);
const raw=JSON.stringify(data);
contract={legacy:false,issue:'尚无原生方案'};
assert.equal(unit.firstManuscriptStep(spec),null);
contract={legacy:true,issue:null};
assert.equal(unit.firstManuscriptStep(spec),null);
data.nativeStart={};
contract={legacy:true,issue:'缺资料'};
assert.equal(unit.firstManuscriptStep(spec),null);
delete data.nativeStart;
state.documentOrigin.kind='official';
assert.equal(unit.firstManuscriptStep(spec),null);
state.documentOrigin.kind='new';
assert.equal(unit.firstManuscriptStep(['background']),null);
unit.starterFromManuscript();
assert.deepEqual(routes,[0]);assert.deepEqual(trail[0].caret,[1,3]);assert.equal(trail[0].path,'overview');
assert.equal(JSON.stringify(data),raw);
console.log('PASS: 起笔提示可延后旧式身份；原生、官方和其他正文不显示或写入角色。');
