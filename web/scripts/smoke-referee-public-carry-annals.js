'use strict';
const assert=require('node:assert/strict');
const {enter}=require('./lib-referee-rehearsal-storage');
const {scripted}=require('./verify-referee-turn-official');
const {screen,find}=require('./smoke-referee-annal-evidence');
const {restoreFixture}=require('./smoke-referee-portable-memos');
const {tick}=require('./lib-storage-read-deadlines');
const copy=x=>JSON.parse(JSON.stringify(x)),wire=JSON.stringify;
const issue={id:'signal:canal',title:'河道公开勘查',description:'承办正文不作编年展示。',status:'pending',visibility:'public',raisedTurn:1};
const privateIssue={...issue,id:'secret:canal',title:'绝密勘查勿展',visibility:'private'};
const fact=[{title:issue.title,raisedTurn:1}];
const stage=w=>{
  w.game.culturalWorks=[];
  w.game.currentIssues=[copy(issue),copy(privateIssue)];
  w.hook(scripted(w.c,{}).judge);
};
const run=w=>w.B.run(w.B.request().ticket);
async function pending(){
  const w=await enter();stage(w);
  const backing=[...w.worldBooks.backings.values()][0];
  backing.options.holdWrites=true;
  const waiting=()=>backing.transactions.find(t=>t.mode==='readwrite'&&!t.finished&&!t.aborted);
  const job=run(w);
  await tick();waiting().complete();await tick();
  assert(waiting());
  assert.equal(w.game.shijiHistory[0].turn,1);
  assert(w.game._refereePublicCarry?.cases.length,'precommit working state has carry');
  assert.equal(w.B.readPublicCarryAnnals(0,1),null,'working state not yet durable');
  waiting().abort();
  assert.equal((await job).state,'rolled-back',w.errors.join('\n'));
  assert.equal(w.B.readPublicCarryAnnals(0,1),null);
  assert.equal(w.online(),0);
}
async function main(){
  const w=await enter(),{B,c,game}=w;stage(w);
  assert.equal((await run(w)).state,'committed',w.errors.join('\n'));
  const result=()=>B.readPublicCarryAnnals(0,1);
  assert.deepEqual(copy(result()),fact);
  assert.equal(B.readPublicCarryAnnals(1,1),null);
  assert.equal(B.readPublicCarryAnnals(0,2),null);
  const catalogue=wire(game.shijiHistory),carry=wire(game._refereePublicCarry);
  const ordinaryMemory={turn:1,type:'lesson',text:'普通自记照旧',content:'普通自记照旧'};
  assert(!catalogue.includes(issue.title),'carry list is not written to ordinary history');
  const ui=await screen(c),first=ui.open(0),leaf=find(first.opts.content,'div.an-carry-proof');
  assert.match(wire(leaf),/查看本回合公开留案/);
  assert(!wire(leaf).includes(issue.title),'initial button does not contain the source title');
  leaf.children[0].props.onclick();
  assert.match(wire(leaf),/河道公开勘查（第 1 回合立案）/);
  assert.match(wire(leaf),/尚未办结/);
  assert.doesNotMatch(wire(leaf),/承办正文|绝密|signal:canal|receipt|proof":/);
  ui.view(true);assert.deepEqual(leaf.children,[]);assert.equal(ui.port.readPublicCarryAnnals(0,1),null);
  ui.view(false);assert.deepEqual(leaf.children,[]);first.close();
  const reopened=ui.open(0),leaf2=find(reopened.opts.content,'div.an-carry-proof');
  game.currentIssues[0].visibility='private';leaf2.children[0].props.onclick();
  assert.deepEqual(leaf2.children,[],'a change between first reveal and click is rechecked');
  game.currentIssues[0].visibility='public';reopened.close();
  for(const [name,mutate] of [
    ['changed source',g=>g.currentIssues[0].description+='改了。'],
    ['completed source',g=>g.currentIssues[0].status='resolved'],
    ['duplicate original',g=>g.currentIssues.push(copy(g.currentIssues[0]))],
    ['duplicate carry',g=>g._refereePublicCarry.cases.push(copy(g._refereePublicCarry.cases[0]))],
    ['private record',g=>g.shijiHistory[0].audience='ruler'],
    ['ambiguous original record',g=>g.shijiHistory.push(copy(g.shijiHistory[0]))],
    ['private closeout',g=>g._aiMemory.find(x=>x._refereeCloseout).private=true],
    ['legacy count without native closeout witness',g=>delete g._aiMemory.find(x=>x._refereeCloseout)._refereeCloseout.publicCarry],
    ['outdated turn',g=>g.turn++],
    ['mismatched native witness',g=>{
      const row=g._refereePublicCarry.cases[0],p=JSON.parse(row.proof);
      g.currentIssues[0].title=p.title='换了一件题名';row.proof=wire(p);
    }]
  ]){
    c.GM=copy(game);mutate(c.GM);
    assert.equal(result(),null,name);
  }
  c.GM=game;assert.equal(wire(game.shijiHistory),catalogue);assert.equal(wire(game._refereePublicCarry),carry);
  const db=w.worldBooks.tab(B.partition());await db.api.open();
  const archive=await db.api.load('slot_0');
  const saved=archive.gameState.GM;
  saved._savedAiMemory.push(ordinaryMemory);
  assert(await db.api.save('slot_0',archive.gameState,{turn:2,type:'auto'}));
  B.retire();restoreFixture(c);
  assert.equal(await c.SaveManager.loadFromSlot(0),true,[...w.notices,...w.errors].join('\n'));
  assert.equal(B.ownsView(c.GM,c.P),false);
  assert.deepEqual(copy(result()),fact,'original shelf retains proof without enabling another model session');
  const third=ui.open(0),leaf3=find(third.opts.content,'div.an-carry-proof');
  leaf3.children[0].props.onclick();assert(wire(leaf3).includes(issue.title));
  c.GM.currentIssues[0].status='resolved';ui.emit('game:changed');assert.deepEqual(leaf3.children,[]);
  third.close();
  let portable;
  c.TM.fileExport={async saveJsonParts(parts){portable=parts.join('');return {mode:'fixture-only'};}};
  await c.SaveManager.exportSave(0);
  const gm=JSON.parse(portable).gameState.GM;
  assert.equal(gm._refereePublicCarry,undefined);
  assert(!gm._savedAiMemory.some(x=>x._refereeCloseout));
  assert(gm._savedAiMemory.some(x=>x.text===ordinaryMemory.text));
  // Older hand-carried copies can still contain markers; normal import strips both.
  const older=JSON.parse(portable);older.gameState.GM._refereePublicCarry=saved._refereePublicCarry;
  older.gameState.GM._savedAiMemory=saved._savedAiMemory;
  c.FileReader=class{readAsText(){this.onload({target:{result:wire(older)}});}};
  assert.equal(await c.SaveManager.importSave({},3),true);
  assert.equal(await c.SaveManager.loadFromSlot(3),true);
  assert.equal(c.GM._refereePublicCarry,undefined);
  assert.equal(result(),null);
  assert(c.GM.currentIssues.some(x=>x.title===issue.title),'ordinary original remains in the portable game');
  assert(c.GM._aiMemory.some(x=>x.text===ordinaryMemory.text));
  assert.equal(w.online(),0);
  await pending();
  console.log('PASS native public carry Annals: durable original proof, fresh public source, isolated exact reload, no portable proof or ordinary history mutation');
}
main().catch(e=>{console.error(e);process.exitCode=1;});
