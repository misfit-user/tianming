'use strict';
const assert=require('node:assert/strict');
async function verify(c,mode,{read,unexpected,id,p,author,org,treaty,sealPair}){
  const {FactionDiplomacy:D,Clock:K,SimTime:T}=c.TM,world=()=>c.GM;
  const returned=()=>p().messages[1],end=p().history.at(-1),source=returned()?.id;
  const refusedDay=(end.turn-1)*30,arrivalDay=end.turn*30,dueTurn=end.turn+1;
  const authorView=()=>D.inputView(author(),org('fb')).find(x=>x.id===id);
  const notes=ch=>[...(ch?._memory||[]),...(ch?._memArchive||[])].filter(n=>n.sourceId===source);
  const other=()=>world().chars.find(ch=>ch.id==='a-second-envoy');
  const held=()=>{
    assert.equal(returned()?.deliveredTurn,null);
    assert.equal(authorView()?.status,'in_transit');
    assert(!p().knownState[other().id]&&!notes(other()).length&&!notes(author()).length);
    assert(!treaty()&&!world()._pendingAudiences.some(q=>q._factionProposalId===id));
  };
  assert.equal(T.now(world()),refusedDay);assert.equal(p().status,'rejected');
  assert.equal(end.kind,'reject');assert.equal(p().decisions.length,1);
  assert.equal(p().messages.length,2);held();
  const key=JSON.stringify([end.actionId,'execute']);
  const signed=world()._npcActionState.receipts[key]?.result;
  assert.equal(signed?.outcome,'submitted');
  assert.deepEqual(JSON.parse(JSON.stringify(signed.operationRefs)),[{kind:'diplomacy_step',id:end.actionId,proposalId:id,version:1}]);
  // Red at both the actual recipient and true month independently; no stubbed post runner.
  const addressee=returned().toId;
  assert.deepEqual([returned().kind,returned().fromId,returned().deliveryTurn],['response','player',dueTurn]);
  for(let i=0;i<2;i++){
    assert(await c.SaveManager.saveToSlot(0,'原封驳回的具名回告'));
    assert(await c.SaveManager.loadFromSlot(0));held();
  }
  const copy=mode.endsWith('-copy'),lost=mode.endsWith('-receipt-lost'),left=mode.endsWith('-office'),
    retry=mode.endsWith('-month-retry'),bad=copy||lost||left;
  if(lost)delete world()._npcActionState.receipts[key];
  if(left)c.TM.OfficeHolderState.position(world(),{organizationId:'fb',positionId:'external-seat'}).pos.enabled=false;
  if(copy){
    const [,slot]=await read(),file=JSON.stringify({gameState:slot.gameState});
    c.FileReader=class{readAsText(){this.onload({target:{result:file}});}};
    assert(await c.SaveManager.importSave({},2));assert(await c.SaveManager.loadFromSlot(2));
    assert(!p()._nativeFirstDiplomaticProposal);
  }
  for(let day=refusedDay+1;day<arrivalDay;day++){
    assert((await K.stepDay(world(),{silent:true,hasKey:false})).ok);
    assert.equal(T.now(world()),day);held();
  }
  if(retry){
    const tail=c._tmRunEndTurnDeterministicTail;
    c._tmRunEndTurnDeterministicTail=async function(...args){
      await tail.apply(this,args);throw Error('fixed temporary refusal-post month failure');
    };
    const failed=await K.stepDay(world(),{silent:true,hasKey:false,fromTimer:true});
    c._tmRunEndTurnDeterministicTail=tail;
    assert(!failed.ok||!failed.monthlyRan);assert.equal(T.now(world()),arrivalDay);assert.equal(world().turn,end.turn);held();
  }
  const tick=await K.stepDay(world(),{silent:true,hasKey:false});
  assert(tick.ok&&tick.monthlyRan);assert.equal(T.now(world()),arrivalDay);assert.equal(world().turn,dueTurn);
  assert.equal(addressee,author().id,'only the actual author, not another ranked representative');
  assert.equal(returned().id,source);
  assert.equal(returned().deliveredTurn,bad?null:dueTurn,'real next month decides whether the proven reply arrived');
  assert.equal(authorView().status,bad?'in_transit':'rejected');
  assert.equal(notes(author()).length,bad?0:1);
  if(!bad){
    assert.match(notes(author())[0].event,/原互不侵犯议案驳回回告/);
    assert(!notes(author())[0].event.includes(p().terms));
    assert(notes(author())[0].sourceRefs.some(x=>x.id===source&&x.proposalId===id));
    assert(p().knownState[author().id].needsResponse===false);
  }
  assert(!p().knownState[other().id]&&!notes(other()).length&&!treaty());
  assert(!world()._pendingAudiences.some(q=>q._factionProposalId===id));
  assert.equal(p().history.filter(e=>e.kind==='reject').length,1);assert.equal(p().decisions.length,1);
  await sealPair(c,read,g=>{
    const original=g.facs.find(f=>f.id==='fa')._incomingProposals.find(x=>x.id===id);
    assert.equal(original.messages[1].id,source);assert.equal(original.messages[1].deliveredTurn,bad?null:dueTurn);
    assert(!original.knownState[other().id]&&!g.treaties.some(t=>t.proposalId===id));
  });
  D.advance();assert.equal(returned().deliveredTurn,bad?null:dueTurn);
  assert(await c.SaveManager.loadFromSlot(0));assert.equal(returned().deliveredTurn,bad?null:dueTurn);
  assert((await K.stepDay(world(),{silent:true,hasKey:false})).ok);D.advance();
  assert.equal(notes(author()).length,bad?0:1);assert.equal(unexpected(),0);
  console.log('PASS real rejected original returns a single private refusal to the author only, with no treaty',mode);
}
module.exports={verify};
