'use strict';
const assert=require('node:assert/strict');
const {exercise,issue}=require('./smoke-referee-public-failure');
const {screen,find}=require('./smoke-referee-annal-evidence');
const {restoreFixture}=require('./smoke-referee-portable-memos');
const copy=x=>JSON.parse(JSON.stringify(x));
async function main(){
  const {w,readReview}=await exercise(undefined,{hold:true}),{B,c,game}=w;
  const expect=[{title:issue.title,reason:'no-reconciled-record'}],read=()=>B.readPublicFailureAnnals(0,1);
  assert.deepEqual(copy(read()),expect);
  assert.deepEqual(copy(readReview()),{settled:1,deferred:0,failed:1});
  assert.equal(B.readPublicFailureAnnals(0,2),null);
  assert.equal(B.readPublicFailureAnnals(1,1),null);
  const before=JSON.stringify(game.shijiHistory);
  const ui=await screen(c),j=ui.openDesk(0),leaf=find(j.opts.content,'div.an-failure-proof');
  assert.match(JSON.stringify(leaf),/查看本回合公开未成原因/);
  assert(!JSON.stringify(leaf).includes(issue.title));
  leaf.children[0].props.onclick();
  assert(JSON.stringify(leaf).includes(issue.title));
  assert.match(JSON.stringify(leaf),/仍没有可核的原账回执.*没有处置/);
  assert.doesNotMatch(JSON.stringify(leaf),/模型捏造|原公共记录|source:will-fail/);
  game.currentIssues[0].visibility='private';ui.emit('game:changed');
  assert.deepEqual(leaf.children,[]);assert.equal(read(),null);
  assert.deepEqual(copy(readReview()),{settled:1,deferred:0},'visible ledger remains; hidden failure is no longer counted');
  game.currentIssues[0].visibility='public';j.close();
  const k=ui.openDesk(0),block=find(k.opts.content,'div.an-failure-proof');
  ui.view(true);assert.deepEqual(block.children,[]);assert.equal(ui.port.readPublicFailureAnnals(0,1),null);
  ui.view(false);assert.deepEqual(block.children,[]);k.close();
  for(const [why,edit] of [
    ['annal hidden',g=>g.shijiHistory[0].private=true],
    ['memo hidden',g=>g._aiMemory.find(x=>x._refereeCloseout).hidden=true],
    ['source closed',g=>g.currentIssues[0].status='resolved'],
    ['source ambiguous',g=>g.currentIssues.push(copy(g.currentIssues[0]))],
    ['memo-only custody',g=>delete g._refereePublicFailures],
    ['missing native proof',g=>delete g._aiMemory.find(x=>x._refereeCloseout)._refereeCloseout.publicFailures],
    ['wrong disposition',g=>g._refereePublicFailures.cases[0].reason='invented'],
    ['repeated native and memo record',g=>{
      const rows=g._refereePublicFailures.cases,record=g._aiMemory.find(x=>x._refereeCloseout)._refereeCloseout;
      rows.push(copy(rows[0]));record.publicFailures=copy(rows);
    }]
  ]){
    c.GM=copy(game);edit(c.GM);assert.equal(read(),null,why);
  }
  c.GM=game;assert.equal(JSON.stringify(game.shijiHistory),before);
  const orig=await w.db.api.load('slot_0'),original=orig.gameState.GM;
  B.retire();restoreFixture(c);
  assert.equal(await c.SaveManager.loadFromSlot(0),true,[...w.notices,...w.errors].join('\n'));
  assert.deepEqual(copy(read()),expect);
  assert.equal(B.ownsView(c.GM,c.P),false);
  let portable;
  c.TM.fileExport={async saveJsonParts(parts){portable=parts.join('');return {mode:'fixture-only'};}};
  await c.SaveManager.exportSave(0);
  const moved=JSON.parse(portable),gm=moved.gameState.GM;
  assert.equal(gm._refereePublicFailures,undefined);
  assert(!gm._savedAiMemory.some(x=>x._refereeCloseout));
  assert.equal(gm._savedCurrentIssues[0].title,issue.title);
  gm._refereePublicFailures=original._refereePublicFailures;
  gm._savedAiMemory=original._savedAiMemory;
  c.FileReader=class{readAsText(){this.onload({target:{result:JSON.stringify(moved)}});}};
  assert.equal(await c.SaveManager.importSave({},3),true);
  assert.equal(await c.SaveManager.loadFromSlot(3),true);
  assert.equal(read(),null);
  assert.equal(c.GM._refereePublicFailures,undefined);
  assert.equal(c.GM.currentIssues[0].title,issue.title);
  assert.equal(w.online(),0);
  console.log('PASS durable public no-write failure reasons in the original Annals: real receipt counts, source invalidation, original reload and portable isolation');
}
main().catch(e=>{console.error(e);process.exitCode=1;});
