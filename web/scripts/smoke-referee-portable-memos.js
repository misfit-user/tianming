'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),acorn=require('acorn');
const {setup,installJudge}=require('./smoke-referee-exam-quota-turn');
const source=f=>fs.readFileSync(path.join(__dirname,'../',f),'utf8');
const copy=x=>JSON.parse(JSON.stringify(x));
const ordinary={turn:1,type:'turn',text:'普通原创记忆仍在',content:'普通原创记忆仍在'};
function install(c,file,names){
  const src=source(file),body=acorn.parse(src,{ecmaVersion:'latest'}).body;
  for(const name of names){
    const n=body.find(n=>n.type==='FunctionDeclaration'&&n.id.name===name);
    assert(n,name);vm.runInContext(src.slice(n.start,n.end),c,{filename:file+':'+name});
  }
}
function assertPortable(g){
  for(const key of ['_aiMemory','_savedAiMemory']){
    assert.deepEqual(copy(g[key]),[ordinary],key);
  }
  for(const key of ['_memoryLayers','_savedMemoryLayers']){
    assert.deepEqual(copy(g[key]),{L1:[ordinary],L2:[ordinary],L3:[]},key);
  }
  assert.equal(g.edicts[0].visibility,'private');
  assert.match(g.edicts[0].text,/350.*370/,'export does not remove the original player account');
  assert.equal(g._edictTracker[0].status,'completed');
}
function restoreFixture(c){
  const noop=()=>{};
  Object.assign(c,{_$:()=>({style:{},classList:{add:noop}}),enterGame:noop,renderOfficeTree:noop,renderBiannian:noop,
    renderMemorials:noop,renderJishi:noop,loadT:noop,showScnManage:noop});
  Object.assign(c.ChronicleSystem,{deserialize:noop});
  for(const file of ['tm-save-world-validation.js','tm-save-stable-id-migration.js'])vm.runInContext(source(file),c);
  install(c,'tm-patches-start.js',['_tmCulturalRestoreOptions','_tmSavedCulturalSource','_tmRestoredCulturalWorks']);
}
function ordinaryPrompt(g){
  // Execute the actual context formatter with a minimal non-model world.
  const c=vm.createContext({GM:{_aiMemory:g._aiMemory},P:{},TM:{},freezeWorldSnapshot:()=>({topFactions:[],keyChars:[]}),
    buildHardFacts:()=>'',buildInformationCocoon:()=>'',_sysEnabled:()=>false});
  install(c,'tm-world.js',['buildAIContext']);
  install(c,'tm-ai-infra.js',['memoryEntryText']);
  return c.buildAIContext(true);
}
async function main(){
  const w=await setup(),{c}=w;
  w.game._aiMemory=[ordinary];w.game.culturalWorks=[];installJudge(w);
  assert.equal((await w.B.run(w.B.request().ticket)).state,'committed',w.errors.join('\n'));
  const saved=(await w.db.api.load('slot_0')).gameState;
  const memo=saved.GM._savedAiMemory[1];
  assert.equal(memo._refereeCloseout.schema,1);assert.match(memo.content,/350 → 370/);
  // An ordinary chronology was already on disk; this copies the stamped row
  // into the existing raw/mirror fields just as old memory caches can.
  const changed=copy(saved);
  changed.GM.edicts[0].visibility='private';changed.GM.culturalWorks=[];
  changed.GM._aiMemory=[ordinary,memo];
  changed.GM._memoryLayers={L1:[ordinary,memo],L2:[memo,ordinary],L3:[]};
  changed.GM._savedMemoryLayers=copy(changed.GM._memoryLayers);
  assert.equal(await w.db.api.save('slot_2',changed,{turn:2,type:'manual'}),true);
  const before=copy((await w.db.api.load('slot_2')).gameState);
  const oldCopy=JSON.stringify({_format:'tianming-save-v1',name:'旧副本',turn:2,gameState:before});
  let exported;
  c.TM.fileExport={async saveJsonParts(parts){exported=parts.join('');return {mode:'fixture-only'};}};
  await c.SaveManager.exportSave(2);
  assertPortable(JSON.parse(exported).gameState.GM);
  assert.deepEqual(copy((await w.db.api.load('slot_2')).gameState),before,'the saved source document was not rewritten');
  w.B.retire();
  restoreFixture(c);
  assert.equal(await c.SaveManager.loadFromSlot(0),true,[...w.notices,...w.errors].join('\n'));
  assert.deepEqual(copy(c.GM._aiMemory),[ordinary,memo],'canonical same-partition load retains its memo and exact source');
  assert.match(w.R.Civic.examPlaces.historicalFact(c.GM,w.id,1,memo._refereeCloseout.sources[0].matter,
    memo._refereeCloseout.sources[0].receipt),/350 → 370/);

  const db=w.worldBooks.tab();await db.api.open();
  c.TM_SaveDB=db.api;c.location=db.c.location;c.__tmRefereeOfflineShelf=undefined;
  vm.runInContext(source('tm-referee-rehearsal-storage.js'),c);
  for(const [idx,text] of [exported,oldCopy].entries()){
    c.FileReader=class {readAsText(){this.onload({target:{result:text}});}};
    const slot=3+idx;
    assert.equal(await c.SaveManager.importSave({},slot),true);
    assertPortable((await db.api.load('slot_'+slot)).gameState.GM);
    assert.equal(await c.SaveManager.loadFromSlot(slot),true,[...w.notices,...w.errors].join('\n'));
    const prompt=ordinaryPrompt(c.GM);
    assert.match(prompt,/普通原创记忆仍在/);assert.doesNotMatch(prompt,/350 → 370/);
  }
  assert.equal(await db.api.save('slot_6',before,{type:'imported',turn:2}),true,'fixture for an older slot saved before this fix');
  assert.equal(await c.SaveManager.loadFromSlot(6),true,[...w.notices,...w.errors].join('\n'));
  assert.deepEqual(copy(c.GM._aiMemory),[ordinary]);
  assert.doesNotMatch(ordinaryPrompt(c.GM),/350 → 370/);
  assert.equal(w.online(),0);
  console.log('PASS real copy, old import and ordinary archive restore never expose tagged memos to the legacy prompt; ordinary memory and original accounts survive, as does same-partition verified recall');
}
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1;});
module.exports={restoreFixture};
