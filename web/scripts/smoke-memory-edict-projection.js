#!/usr/bin/env node
'use strict';
// 真实天启开局，核对诏令追踪、记忆表及其提示注入。不发起模型请求。
const fs=require('fs'), path=require('path'), vm=require('vm'), assert=require('assert/strict'), acorn=require('acorn');
const file=path.join(__dirname,'smoke-start-game-data-integrity.js');
const source=fs.readFileSync(file,'utf8').replace(/^#![^\n]*\n/,'');
const ast=acorn.parse(source,{ecmaVersion:'latest'});
function isMainCall(node) {
  if (!node || node.type!=='CallExpression') return false;
  return node.callee.type==='FunctionExpression' ? node.callee.id?.name==='main' :
    node.callee.type==='MemberExpression' && isMainCall(node.callee.object);
}
const entry=ast.body.find(n=>n.type==='ExpressionStatement'&&isMainCall(n.expression));
assert(entry,'find the source suite entry by syntax');
const helper=new Function('require','process','__dirname','__filename','module','exports',
  source.slice(0,entry.start)+'\nreturn {loadGame,dispose:()=>disposeGame()};')(require,process,__dirname,file,{exports:{}},{});
(async function(){
  const c=helper.loadGame(null);
  c.__source=JSON.parse(fs.readFileSync(path.join(__dirname,'../../scenarios/天启七年·九月（官方）.json'),'utf8'));
  vm.runInContext("P.scenarios=P.scenarios.filter(s=>s.id!==__source.id);P.scenarios.push(__source);P.ai.key='';P.ai.url='';P.ai.model='';doActualStart(__source.id);",c,{timeout:60000});
  await new Promise(resolve=>setTimeout(resolve,250));
  const g=c.GM, e=c.TM.EdictOutcomes;
  g.turn=8;
  const mt=c.MemTables, key='edictsActive';
  mt.ensureInit();
  const sheet=()=>mt.getSheet(key), rows=()=>sheet().rows;
  const inject=()=>mt.buildTablesInjection({include:[key]});
  const sync=()=>{assert(mt.syncFromGM({}).ok);};
  const [a]=e.collect(g,{political:'着户部核查仓场损耗并复报。'},g.turn);
  const [b]=e.collect(g,[{id:'other-'+a.id.slice(-3),category:'政令',content:'查报春耕进度。'}],g.turn);
  const manual=['T8-E1','人工保留','8','政令','pending','','',''];
  const old=['T1-E'+a.id.slice(-3),'旧档自录','1','','pending','','',''];
  rows().push(manual,old);
  g._memTables.customCourtNotes={rows:[['自编表','原文']]};
  const find=t=>rows().find(r=>r[1]===t.content);
  c._tsSettleArrears('东江镇军');
  sync();
  assert(find(a)&&find(b),'获取真实诏文，不能因编号尾部相同而合并');
  assert.match(find(a)[0],/^T8-E\d+$/);
  assert.equal(find(a)[2],'8');
  assert.equal(find(a)[3],'政令');
  assert.equal(find(a)[4],'pending');
  assert(inject().includes(a.content)&&!inject().includes('补饷交割'));
  assert.equal(new Set(rows().map(r=>r[0])).size,rows().length);
  const savedCode=find(a)[0], first=JSON.stringify(rows());
  sync();
  assert.equal(JSON.stringify(rows()),first);
  g._memTables=JSON.parse(JSON.stringify(g._memTables));
  const aiEdit=mt.applyAIOps([{cmd:'update',tableIdx:3,rowIdx:rows().indexOf(find(a)),values:{4:'已奉旨',5:'待核银数'}}],{actor:'ai'});
  assert.equal(aiEdit.update,1);
  a.status='executing';a.assignee='郭允厚';
  g.turn=9;
  sync();
  assert.equal(find(a)[0],savedCode);
  assert.equal(find(a)[2],'8');
  assert.equal(find(a)[4],'executing');
  assert.equal(find(a)[6],'郭允厚');
  assert.equal(find(a)[5],'待核银数');
  // 人工行在受管行之后。移除已完成投影时，不得使锁、软删除和编辑历史指向相邻记录。
  const edit=mt.editorWrite(key,'insert',{values:{1:'另记',2:'9'}});
  assert(edit.ok);
  assert(mt.editorWrite(key,'update',{rowIdx:edit.idx,values:{5:'待核'}}).ok);
  const locks=g._memTables._editorLocks[key]={rows:[edit.idx],cells:[[edit.idx,5]],cols:[]};
  assert(mt.deleteRow(key,edit.idx,{soft:true}).ok);
  a.status='completed';
  sync();
  assert(!find(a)&&!inject().includes(a.content));
  assert(find(b)&&g._edictTracker.includes(a));
  const moved=rows().findIndex(r=>r[1]==='另记');
  assert.equal(moved,edit.idx-1);
  assert.equal(locks.rows[0],moved);
  assert.equal(locks.cells[0][0],moved);
  assert.equal(g._memTables._pendingDeletes[key][0],moved);
  assert.equal(mt.getCellHistory(key,moved,5).length,1);
  assert.equal(JSON.stringify(rows().slice(0,2)),JSON.stringify([manual,old]));
  assert.equal(g._memTables.customCourtNotes.rows[0][1],'原文');
  const managedIndex=rows().indexOf(find(b));
  assert(mt.editorWrite(key,'update',{rowIdx:managedIndex,values:{1:'改为手记'}}).ok);
  b.status='cancelled';
  sync();sync();
  assert(rows().some(r=>r[1]==='改为手记'));
  assert(!find(b));
  const [d]=e.collect(g,{economic:'核准织造工费。'},g.turn);
  sync();
  locks.rows.push(rows().indexOf(find(d)));
  d.status='completed';sync();
  assert(find(d));
  locks.rows.pop();sync();
  assert(!find(d));
  // 人工删行后重建同码同内容的手记，不能凭前一行留下的签名接管它。
  const [recreated]=e.collect(g,{other:'留记折色旧制。'},g.turn);
  sync();
  const copy=find(recreated).slice();
  assert(mt.editorWrite(key,'delete',{rowIdx:rows().indexOf(find(recreated))}).ok);
  assert(mt.editorWrite(key,'insert',{values:copy}).ok);
  recreated.status='completed';sync();
  assert(find(recreated),'手工重建的同码行不得误删');
  // 真实编辑器入口删掉前一行后，锁仍属于乙令，待删项和历史也不能落到相邻手记上。
  for (const mode of ['hard','soft','queued','batch']) {
    g._edictTracker=[];
    g._memTables[key]={rows:[],_meta:{}};
    g._memTables._pendingDeletes[key]=[];
    const hold=g._memTables._editorLocks[key]={rows:[],cells:[],cols:[]};
    const pending=()=>g._memTables._pendingDeletes[key];
    const unrelated=JSON.stringify([g._memTables.customCourtNotes,g._memTables.imperialEdict]);
    const editNote=(idx,text)=>assert(mt.editorWrite(key,'update',{rowIdx:idx,values:{5:text}}).ok);
    const hardDelete=idx=>assert(mt.editorWrite(key,'delete',{rowIdx:idx}).ok);
    const softDelete=idx=>assert(mt.deleteRow(key,idx,{soft:true}).ok);
    assert(mt.editorWrite(key,'insert',{values:{1:'甲手记',2:'9'}}).ok);
    editNote(0,'只属甲');
    const [locked,open]=e.collect(g,[{id:'B',content:'乙令锁定'},{id:'C',content:'丙令未锁'}],g.turn);
    locked.status=open.status='executing';
    sync();
    assert.equal(rows()[1][1],locked.content);
    hold.rows.push(1);hold.cells.push([1,5]);
    const multiple=mode==='queued'||mode==='batch';
    if (multiple) {
      assert(mt.editorWrite(key,'insert',{values:{1:'丁手记',2:'9'}}).ok);
      editNote(3,'只属丁');
      softDelete(2);
    }
    if (mode==='hard'||mode==='queued') hardDelete(0);
    else softDelete(0);
    if (mode==='queued') assert.equal(pending().join(), '1');
    if (mode!=='hard') assert.equal(mt.commitPendingDeletes(key).count,mode==='batch'?2:1);
    assert.equal(rows()[0][1],locked.content);
    assert.equal(hold.rows.join(),'0',mode+'：行锁随乙移动');
    assert.equal(hold.cells[0][0],0,mode+'：单元格锁随乙移动');
    assert.equal(pending().length,0);
    assert.equal(mt.getCellHistory(key,0,5).length,0);
    assert(sheet()._meta.cellHistory.some(h=>h.newVal==='只属甲'&&h.row===-1&&h.archivedCode));
    locked.status=open.status='completed';
    sync();sync();
    assert.equal(rows().map(r=>r[1]).join(),multiple?'乙令锁定,丁手记':'乙令锁定');
    if (multiple) assert.equal(mt.getCellHistory(key,1,5)[0].newVal,'只属丁');
    assert.equal(JSON.stringify([g._memTables.customCourtNotes,g._memTables.imperialEdict]),unrelated);
    // 人工明确删除已排队、已加锁的乙令，不能将锁或待删项继承给丁手记。
    softDelete(0);hardDelete(0);
    assert(!hold.rows.length&&!hold.cells.length&&!pending().length);
    assert.equal(mt.commitPendingDeletes(key).count,0);
    if (multiple) assert.equal(mt.getCellHistory(key,0,5)[0].newVal,'只属丁');
  }
  console.log('smoke-memory-edict-projection PASS');
})().catch(e=>{console.error(e.stack||e); process.exitCode=1;}).finally(helper.dispose);
