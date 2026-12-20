'use strict';
const assert=require('node:assert/strict'), fs=require('node:fs'), path=require('node:path'), vm=require('node:vm');
const {fixture}=require('./lib-npc-action-fixture');

const source=fs.readFileSync(path.join(__dirname,'../ui/adapter/letters.js'),'utf8')
  .replace(/^import .*$/gm,'').replace(/^export /gm,'');
function measure(n,l) {
  const c=fixture(), p=c.actor('p','本席',{isPlayer:true}), npc=c.actor('clerk','库吏');
  const g=c.GM, panel={querySelector:()=>null};
  Object.assign(c,{num:String,turnTag:String,_$:id=>id==='letter-history'?panel:null,_isSameLocation:(a,b)=>a===b});
  g.playerCharacterId=p.id; g.playerInfo={characterId:p.id};g._pendingLetterTo=npc.name;g.turn=12;
  c.load('tm-hongyan-office.js');
  const ui=vm.runInContext('(()=>{'+source+'\nreturn {inbox,thread,freshFrom};})()',c);
  let scans=0;
  for(let i=0;i<n;i++) {
    const id='plan:'+i;
    // Alternate expired office-duty requests and ordinary document plans.
    const task=i%2 ? {kind:'document'} : {kind:'public_transfer', requestKind:'sourced-duty', dutyRequest:true};
    g._npcPlans.push({get id(){scans++;return id;},version:2,actorId:p.id,task,status:'done'});
  }
  for(let i=0;i<l;i++) g.letters.push({
    id:'incoming:'+i,npcPlanId:'plan:'+i,fromId:npc.id,from:npc.name,toId:p.id,to:p.name,status:'returned',
    _npcInitiated:true,_replyExpected:true,sentTurn:1,deliveryTurn:2,
  });
  function checkScan(name,op,proves) {
    scans=0;
    const result=op(), seen=scans;
    proves(result);
    console.log(n+' plans / '+l+' letters '+name+': '+seen+' plan ID reads');
    assert(seen<=n+2,name+' should never walk the plan book once per letter');
  }
  function expected(rows) {
    assert.equal(rows.length,l);
    for(let i=0;i<l;i++) assert.equal(rows.find(row=>row.id==='incoming:'+i).can.reply,i%2===1);
  }
  checkScan('inbox',()=>ui.inbox(),box=>expected(box.fresh));
  checkScan('thread',()=>ui.thread(npc.name),expected);
  checkScan('freshFrom',()=>ui.freshFrom(),people=>assert.deepEqual(Array.from(people),[npc.name]));
  checkScan('ordinary turn context',()=>c.getLocationPromptInjection(),prompt=>{
    assert.equal((prompt.match(/来函已等/g)||[]).length,Math.floor(l/2),'only ordinary still-answerable mail is pending');
  });
  checkScan('classic history',()=>{c.renderLetterPanel();return panel.innerHTML;},html=>{
    assert.equal((html.match(/_ltReplyToNpc\(/g)||[]).length,Math.floor(Math.min(l,120)/2));
  });
  // No persistent cache: a same-turn legitimate row change is visible next read.
  g._npcPlans[0].task={kind:'document'};
  assert.equal(ui.thread(npc.name).find(row=>row.id==='incoming:0').can.reply,true);
  g._npcPlans.push({id:'plan:0',version:2,actorId:p.id,task:{kind:'public_transfer',requestKind:'sourced-duty',dutyRequest:true}});
  assert.equal(ui.thread(npc.name).find(row=>row.id==='incoming:0').can.reply,false,'ambiguous original must not use an ordinary sibling');
  g.letters.forEach(letter=>delete letter.npcPlanId);
  scans=0;
  assert(ui.thread(npc.name).every(row=>row.can.reply));
  assert.equal(scans,0,'ordinary unlinked mail never reads the plan book');
}
for(const pair of [[100,50],[400,150],[1200,400]]) measure(...pair);
