'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const web=process.argv[2]||path.resolve(__dirname,'..');
const app=fs.readFileSync(path.join(web,'preview','scenario-editor-reset-app.js'),'utf8');
const take=(start,end)=>{
  const a=app.indexOf(start),b=app.indexOf(end,a);assert(a>=0&&b>a);return app.slice(a,b);
};
const code=take('  function openScrollDocument(','  // The baked blueprint')+take('  function resetToOfficial()','  var RAIL_COLLAPSED_KEY');
const host=new Function('ctx',`
  const {DATA,scrollView,state,stored,calls}=ctx;
  let idbDraftCache=ctx.idb?ctx.stored:null;
  const clone=structuredClone,detachScenario=clone,global={},STORAGE_KEY='original-storage';
  const isObject=v=>!!v&&typeof v==='object',isAgentEditableFieldKey=Boolean;
  const firstAgentEditableField=rows=>rows[0],findModule=()=>state.modules[0];
  const beginEditorDocument=()=>calls.push('begin'), resetEditTimeline=()=>{}, renderAll=()=>calls.push('render');
  const readProjectLibrary=()=>['illust-project'],readStoredDraft=()=>stored,
    restoreAuthoringWork=x=>{state.authoringWork=clone(x);}, absorbOrphanScenarioKeys=()=>{};
  const healScalarCorruptedMilitary=()=>'', buildStarterScenario=()=>({id:'closed-placeholder',factions:[],characters:[]});
  const validateImportedScenario=s=>({ok:s?.legitimate===true}),pushHistoryLog=()=>calls.push('history');
  const writeStoredDraft=()=>calls.push('persist'),setStatus=(m)=>calls.push(m);
  const localStorage={removeItem:k=>calls.push('remove:'+k)},rememberLocal=()=>{};
  ${code}
  return {loadScenario,closeScrollDocument,resetToOfficial,openScrollDocument};
`);
const full={id:'sc-tianqi7-1627',name:'旧官方完整正文',map:{regions:[{id:'原地'}]}};
const DATA={source:'scenarios/天启七年·九月（官方）.json',sourceSha256:'a'.repeat(64),scenario:full,blueprint:{modules:[{id:'scenarioOpening',topLevelKeys:['name']}]}};
const frame=(scrollView,stored=null,idb=false)=>{
  const state={selectedModuleId:'scenarioOpening',modules:structuredClone(DATA.blueprint.modules),scenario:{},original:{},dirty:false},calls=[];
  return {state,calls,api:host({DATA,scrollView,state,stored,idb,calls})};
};
const freeze=JSON.stringify(DATA);
const cold=frame(true);cold.api.loadScenario(undefined,undefined,true);
assert.equal(cold.state.documentOrigin.kind,'closed');
assert.equal(cold.state.scenario.name,'未打开案卷');
assert.notEqual(cold.state.scenario,cold.state.original);
assert(!cold.calls.includes('persist'));
assert(!cold.calls.some(x=>/已载入/.test(x)));
const saved={scenario:{id:'my-book',name:'未存正文'},original:{id:'my-book',name:'旧正文'},currentProjectId:'project-3',dirty:true,documentOrigin:{kind:'import'},
  authoringWork:{composer:'本人未发草稿'},history:['历史'],workbenchRoot:{revision:2,worldHash:'保持旧哈希'}};
const saved0=JSON.stringify(saved),restored=frame(true,saved,true);
restored.api.loadScenario(undefined,undefined,true);
for(const k of ['scenario','original','dirty','currentProjectId','documentOrigin','authoringWork','history','workbenchRoot'])assert.deepEqual(restored.state[k],saved[k],k);
assert.notEqual(restored.state.scenario,saved.scenario);
assert.equal(JSON.stringify(saved),saved0);
const staged=JSON.stringify(restored.state), prior=restored.calls.slice();
assert.throws(()=>restored.api.openScrollDocument({id:'wrong'},{kind:'official'}),/原卷未变/);
assert.equal(JSON.stringify(restored.state),staged);
assert.deepEqual(restored.calls,prior);
restored.api.openScrollDocument({id:'new',name:'确认的卷',legitimate:true},{kind:'new',label:'确认的卷'});
assert.equal(restored.state.scenario.id,'new');assert.equal(restored.state.dirty,true);
restored.api.closeScrollDocument();
assert.equal(restored.state.documentOrigin.kind,'closed');
assert.deepEqual(restored.state.projectLibrary,['illust-project']);
assert.equal(JSON.stringify(saved),saved0);
const fallback=frame(false);fallback.api.loadScenario(undefined,undefined,true);
assert.deepEqual(fallback.state.scenario,full);
assert.notEqual(fallback.state.scenario,full);
assert.equal(fallback.state.documentOrigin.kind,'official');
fallback.state.scenario.name='当前改名';
fallback.api.resetToOfficial();
assert.deepEqual(fallback.state.scenario,full);
assert.equal(fallback.state.documentOrigin.label,DATA.source);
assert.equal(JSON.stringify(DATA),freeze);
assert(app.includes("loadScenario(undefined, undefined, experimentalClosedBoot);"));
console.log('PASS: 闭卷实函数、旧读档、校验未通过不写、合法打开、合卷与旧版重置；保留真实源路径及 SHA。');
