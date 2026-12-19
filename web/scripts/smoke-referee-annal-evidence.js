'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),esbuild=require('esbuild');
const {setup,installJudge}=require('./smoke-referee-exam-quota-turn');
const {restoreFixture}=require('./smoke-referee-portable-memos');
const {mutations}=require('./lib-referee-quota-public-fixture');
const {tick}=require('./lib-storage-read-deadlines');
const source=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
const fixed='每科取士名额 350 → 370，尚未开科。';
const copy=o=>JSON.parse(JSON.stringify(o));
const noop=()=>{};
function h(tag,p,...rest){
  const children=(p&&typeof p==='object'&&!Array.isArray(p)&&!p.tag?rest:[p,...rest]).flat(Infinity).filter(x=>x!=null);
  return {tag,props:p&&typeof p==='object'?p:{},children,querySelector:()=>null};
}
const replaceChildren=(el,...items)=>{el.children=items.flat(Infinity).filter(x=>x!=null);};
const find=(x,tag)=>x?.tag===tag?x:(x?.children||[]).map(c=>find(c,tag)).find(Boolean);
const wire=o=>JSON.stringify(o);
async function screen(c,onOriginalCourier,{onConvene}={}){
  const bundle=await esbuild.build({
    stdin:{contents:"export {openAnnals} from './annals.js';export {createIssues} from './issues.js';",
      resolveDir:path.join(__dirname,'../ui/screens')},bundle:true,write:false,format:'cjs',platform:'browser',
    plugins:[{name:'offline-annal-screen',setup(b){
      b.onResolve({filter:/^\.\.\/(core\/(dom|bus)|kit\/index)\.js$/},x=>({path:x.path,namespace:'shell-fixture'}));
      b.onLoad({filter:/.*/,namespace:'shell-fixture'},x=>({contents:x.path.endsWith('dom.js')?
        'export const {h,replaceChildren}=uiPorts;':x.path.endsWith('bus.js')?'export const {bus}=uiPorts;':'export const {juan}=uiPorts;'}));
    }}]});
  const module={exports:{}},windows=[],events=new Map();
  const on=(e,f)=>{if(!events.has(e))events.set(e,new Set());events.get(e).add(f);return()=>events.get(e).delete(f);};
  const emit=e=>{for(const f of events.get(e)||[])f();};
  const juan=opts=>{
    const x={opts,body:h('div'),el:{querySelectorAll:()=>[]},closing:false,close(){
      if(this.closing)return;
      this.closing=true;opts.onClosing?.();this.finish();
    }};
    x.closed=new Promise(r=>x.finish=r);windows.push(x);return x;
  };
  vm.runInNewContext(bundle.outputFiles[0].text,{module,window:{addEventListener:noop,removeEventListener:noop},
    uiPorts:{h,replaceChildren,juan,bus:{on,emit}}});
  const sel=source('ui/adapter/select.js').replace(/^import .*;$/gm,'').replace(/\bexport (?=(?:async )?function|const)/g,'');
  vm.runInContext(sel+'\nwindow.fixtureAnnals={annal,annals,issueList};',c);
  let viewing=false;
  // Use the real desk adapter object; only the unrelated imports and global
  // bus/browser are fixtures here.
  const adapter=source('ui/adapter/game.js');
  const start=adapter.indexOf('const refereeTrial ='),end=adapter.indexOf('\n};',start);
  assert(start>=0&&end>start);
  const invalidate="for(const event of ['view:changed','game:entered','game:left'])\n  bus.on(event,()=>rehearse()?.invalidateCarryView?.());";
  assert(adapter.includes(invalidate),'actual offline carry invalidation listener belongs in this fixture');
  const perspective=()=>({previewing:viewing});
  const readPort=vm.runInNewContext(invalidate+'\n'+adapter.slice(start,end+3)+'\nrefereeTrial;',
    {w:c,bus:{on},rehearse:()=>c.TM.Referee.Rehearsal,perspective});
  c.__newui={game:{perspective}};
  const game={on,perspective,select:c.fixtureAnnals,refereeTrial:readPort};
  const prof={annals:{archive:'史馆',title:'史官实录'},issues:{title:'时政',convene:'召议'}};
  const {openAnnals,createIssues}=module.exports;
  const issues=createIssues({game,profile:()=>prof,onConvene});
  const open=idx=>openAnnals({game,profile:()=>prof,idx,onOriginalCourier});
  const desk=source('ui/screens/desk.js'),deskStart=desk.indexOf('  const annals = (idx)'),deskEnd=desk.indexOf('  const armyPage',deskStart);
  assert(deskStart>=0&&deskEnd>deskStart);
  const openDesk=vm.runInNewContext(desk.slice(deskStart,deskEnd)+'\nannals;',
    {game,prof,issues,openAnnals,readOnly:()=>viewing});
  return {open,openDesk,issues,windows,emit,view(v){viewing=v;emit('view:changed');},port:readPort};
}
async function lateReceipt(){
  const w=await setup(),{B,c,db}=w;
  const backing=[...w.worldBooks.backings.values()][0];
  backing.options.holdWrites=true;
  backing.options.abortThrows=true;
  const pending=()=>backing.transactions.find(t=>t.mode==='readwrite'&&!t.aborted&&!t.finished);
  installJudge(w);
  const playing=B.run(B.request().ticket);
  await tick();pending().complete();await tick();
  const write=pending();assert(write);
  assert.equal(w.game.shijiHistory[0].turn,1);
  assert.equal(B.readPublicAnnals(0,1),null,'working state already contains the annal but the durable pair is pending');
  assert.equal(B.readPublicAnnals(0,1,true),null);
  assert.equal(db.fire(60000),1);assert.equal(db.fire(5000),1);
  assert.equal((await playing).state,'unconfirmed',w.errors.join('\n'));
  assert.equal(B.readPublicAnnals(0,1),null,'durability unknown is not a finished public record');
  assert.equal(B.readPublicAnnals(0,1,true),null);
  write.complete();await tick();await c.TM.Endturn.SaveReconcile.check();
  assert.equal(c.TM.Endturn.SaveReconcile.status().state,'committed');
  assert.equal(B.readPublicAnnals(0,1),fixed);
  assert.equal(B.readPublicAnnals(0,1,true),true);
}
async function main(){
  const w=await setup(),{c,game}=w;
  const {B}=w;game.culturalWorks=[];
  const ui=await screen(c);
  installJudge(w,{walked:()=>assert.equal(B.readPublicAnnals(0,1),null,'pending model work cannot expose evidence')});
  assert.equal((await B.run(B.request().ticket)).state,'committed',w.errors.join('\n'));
  assert.equal(B.readPublicAnnals(0,1),fixed);
  assert.equal(B.readPublicAnnals(0,2),null);
  const marker=g=>g._edictTracker.find(x=>x.id===w.id).outcomes[0]._refereeReceipt;
  const memo=g=>(g._aiMemory||g._savedAiMemory).find(x=>x._refereeCloseout);
  const seal={schema:1,campaign:game._campaignId,shelf:B.partition(),turn:1,edict:w.id,
    matter:marker(game).matter,receipt:marker(game).number,before:350,after:370};
  const checkAudit=()=>B.readPublicAnnals(0,1,true);
  assert.equal(checkAudit(),true);
  for(const slot of ['slot_0','autosave']){
    const saved=(await w.db.api.load(slot)).gameState.GM;
    assert.deepEqual(copy(marker(saved).independent),seal);
    assert.deepEqual(copy(memo(saved)._refereeCloseout.quotaAudit),seal);
  }
  for(const mutate of [
    g=>delete marker(g).independent,
    g=>delete memo(g)._refereeCloseout.quotaAudit,
    g=>{marker(g).independent.receipt='r999';},
    g=>{memo(g)._refereeCloseout.quotaAudit.before=351;},
    g=>{memo(g)._refereeCloseout.quotaAudit.side='elsewhere';},
    g=>{g._campaignId='different';},
    g=>{marker(g).independent.shelf='8'.repeat(32);memo(g)._refereeCloseout.quotaAudit.shelf='8'.repeat(32);},
    g=>{memo(g).private=true;}
  ]){
    const g=copy(game);c.GM=g;mutate(g);
    assert.equal(checkAudit(),null);
  }
  const prior=copy(game);c.GM=prior;
  delete marker(prior).independent;delete memo(prior)._refereeCloseout.quotaAudit;
  assert.equal(B.readPublicAnnals(0,1),fixed,'legacy reads its real result without claiming independent review');
  assert.equal(checkAudit(),null);
  c.GM=game;
  const stable=wire(game.shijiHistory),list=wire(c.fixtureAnnals.annals());
  assert(!stable.includes(fixed)&&!list.includes(fixed),'no fact pasted into save or catalogue');
  const opened=ui.open(0),block=find(opened.opts.content,'div.an-proof');
  assert(!wire(block).includes(fixed),'pre-click only offers a read');
  block.children[0].props.onclick();
  assert(wire(block).includes(fixed));
  assert.match(wire(block),/不是现在名额/);
  assert.match(wire(block),/本件已独立核账/);
  ui.view(true);assert.deepEqual(block.children,[]);
  assert.equal(ui.port.readPublicAnnals(0,1),null);
  assert.equal(ui.port.readPublicAnnals(0,1,true),null);
  ui.view(false);assert.deepEqual(block.children,[],'old screen does not silently revive');
  opened.close();
  const visible=ui.open(0),second=find(visible.opts.content,'div.an-proof');
  const button=second.children[0];
  game.edicts[0].visibility='private';
  button.props.onclick();
  assert.deepEqual(second.children,[],'click validates a current source, not the offered button');
  delete game.edicts[0].visibility;
  visible.close();
  for(const [label,mutate] of mutations){
    const g=copy(game);c.GM=g;
    mutate(g);
    assert.equal(B.readPublicAnnals(0,1),null,label);
    assert.equal(checkAudit(),null,label);
  }
  c.GM=game;
  game.shijiHistory.push(copy(game.shijiHistory[0]));
  assert.equal(B.readPublicAnnals(0,1),null,'ambiguous public annal');
  game.shijiHistory.pop();
  game.shijiHistory[0].audience='ruler';
  assert.equal(B.readPublicAnnals(0,1),null,'annal itself limited');
  delete game.shijiHistory[0].audience;
  assert.equal(wire(game.shijiHistory),stable,'opening and closing annals leaves the book unchanged');
  B.retire();restoreFixture(c);
  assert.equal(await c.SaveManager.loadFromSlot(0),true,[...w.notices,...w.errors].join('\n'));
  assert.equal(B.ownsView(c.GM,c.P),false);
  assert.equal(B.readPublicAnnals(0,1),fixed,'confirmed original archive without a live session');
  assert.equal(checkAudit(),true,'both original audit witnesses survive native archive load');
  const old=ui.open(0),proof=find(old.opts.content,'div.an-proof');
  proof.children[0].props.onclick();assert(wire(proof).includes(fixed));
  c.GM.qijuHistory.find(x=>x._edictRef===w.id).hidden=true;
  ui.emit('game:changed');assert.deepEqual(proof.children,[]);
  old.close();
  c.GM.qijuHistory.find(x=>x._edictRef===w.id).hidden=false;
  let portable;
  c.TM.fileExport={async saveJsonParts(parts){portable=parts.join('');return {mode:'fixture-only'};}};
  await c.SaveManager.exportSave(0);
  const copied=JSON.parse(portable).gameState.GM;
  assert(!copied._savedAiMemory.some(x=>x._refereeCloseout));
  assert(!Object.hasOwn(marker(copied),'independent'));
  assert.deepEqual(copy(marker(c.GM).independent),seal,'export does not alter original authority');
  marker(copied).independent=seal; // also reject a previously copied witness
  portable=JSON.stringify({...JSON.parse(portable),gameState:{...JSON.parse(portable).gameState,GM:copied}});
  c.FileReader=class{readAsText(){this.onload({target:{result:portable}});}};
  assert.equal(await c.SaveManager.importSave({},3),true);
  assert.equal(await c.SaveManager.loadFromSlot(3),true);
  assert.equal(B.readPublicAnnals(0,1),null,'explicit imported copy in the same browser is not the original shelf evidence');
  assert.equal(checkAudit(),null);
  assert(!Object.hasOwn(marker(c.GM),'independent'),'import removed even a stale exported witness');
  assert.equal(w.online(),0);
  await lateReceipt();
  console.log('PASS original native annal opens a live verified public receipt only on demand; hides stale, restricted, conflicting and portable evidence');
}
module.exports={screen,find};
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1;});
