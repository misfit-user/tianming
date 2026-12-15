'use strict';
// Exact original scenario, original possession, two-slot game saves and original action ledger.
// Only model replies and browser services absent in this VM are fixtures.
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const B=require('./smoke-start-game-data-integrity');
const {fixture}=require('./lib-storage-read-deadlines');
const {scripted}=require('./verify-referee-turn-official');
async function run(){
  const sid='sc-tang840-840',book=fixture(),c=B.loadGame(sid,book.c),R=c.TM.Referee;
  const source='official:referee9:weibo',org='唐·魏博镇',actorId='char-eee274437a62',actingPositionId='office-4fbc37fa0e19';
  const cash={type:'fiscal_policy',fromAccount:'region:魏州',toAccount:'region:博州',amounts:{money:1},purpose:'本镇原卷周转待审',actingPositionId};
  try {
    c.P.ai.key='';c.fetch=async()=>{throw Error('offline only');};
    const dir=path.join(__dirname,'../../scenarios'),f=fs.readdirSync(dir).find(n=>n.startsWith('晚唐')&&n.endsWith('（官方）.json'));
    const sc=JSON.parse(fs.readFileSync(path.join(dir,f),'utf8'));
    assert.equal(sc.id,sid);
    await c.TM_SaveDB.open();
    const original=c.findScenarioById(sid);
    Object.assign(original,sc,{map:sc.map||sc.mapData,mapData:sc.mapData||sc.map});
    delete original._lazyOfficial;delete original._officialRef;
    assert.equal(await c.TMOfficialScenarioLoader.ensure(sid),original);
    c.doActualStart(sid);
    for(let i=0;i<180&&!c.__entered;i++)await new Promise(res=>setTimeout(res,30));
    assert.ok(c.__entered&&c.GM.sid===sid);
    const originPlayer=c.GM.playerCharacterId,initial=c.GM.turn;
    assert.notEqual(originPlayer,actorId);
    assert.equal(c.TM.Endturn.ModeContract.selectedMode(c.P),'llm');
    c.P.ai.key='offline-fixture';
    let asks=0;c.callAI=async()=>{asks++;return asks===1?JSON.stringify({actions:[cash]}):'[]';};
    const p=()=>c.GM._npcActionState.politicalPending.find(x=>x.sourceId===source);
    const counts=()=>[cash.fromAccount,cash.toAccount].map(ref=>c.TM.PublicTreasury.getAccountView({game:c.GM,ref}).resources.money.stock);
    const outcome=await R.Pending.planForTrial(org,{actorId,actingPositionId,sourceId:source,maxAttempts:1});
    assert.equal(outcome.reviewReady,true);
    assert.equal(R.Custody.list().length,0,'cannot see or take another faction original');
    c.callAIConversation=scripted(c,{source,own:false}).judge;
    assert.equal((await R.Turn.start()).state,'committed');
    assert.equal(c.GM.turn,initial+1);
    const starting=await c.TM_SaveDB.load('autosave');
    assert.equal(starting.gameState.GM.turn,initial+1);
    await c.fullLoadGame({gameState:starting.gameState},{source:'referee-custody-official-fixture'});
    c.P.ai.key='offline-fixture';
    assert.ok(R.Pending.view(source));
    assert.equal(c.TM.Player.possess(actorId).ok,true);
    assert.equal(c.TM.Seat.of(null,c.GM).faction.id,org);
    const eligible=R.Custody.list();assert.equal(eligible.length,1);
    assert(!JSON.stringify(eligible).includes(cash.purpose));
    const stock=counts(),beforeDisposalCalls=asks;
    const ho=R.Custody.apply(eligible[0].token,'hold');
    assert.equal(ho.ok,true,JSON.stringify(ho));
    const cancel=R.Custody.list()[0];
    assert.deepEqual(Array.from(cancel.actions),['cancel'],'cannot renew when original NPC becomes the played actor');
    const r=R.Custody.apply(cancel.token,'cancel');
    assert.equal(r.ok,true,JSON.stringify(r));
    assert.notEqual(r.receipt,ho.receipt);
    assert.equal(c.TM.PoliticalActions.flush(),0);assert.deepEqual(counts(),stock);assert.equal(asks,beforeDisposalCalls);
    assert.equal((await c.requestBackgroundAutosave({reason:'referee-custody',expectedTurn:c.GM.turn,immediate:true})).scheduled,true);
    const stored=await c._tmAwaitBackgroundAutosaves();
    assert.equal(stored.ok,true,JSON.stringify(stored));
    const main=await c.TM_SaveDB.load('autosave'),cross=await c.TM_SaveDB.load('slot_0');
    for(const slot of [main,cross]){
      assert.equal(slot.gameState.GM.turn,initial+1);
      const st=slot.gameState.GM._npcActionState,raw=st.politicalPending.find(x=>x.sourceId===source);
      assert.equal(raw.status,'referee_cancelled');assert.equal(raw._refereeCustody,'referee-turn/1');
      assert.equal(st.receipts[JSON.stringify([r.receipt,'execute'])].result.actionId,r.receipt);
      assert(!st.receipts[JSON.stringify([source+':0','execute'])]);
    }
    await c.fullLoadGame({gameState:main.gameState},{source:'referee-custody-official-fixture'});
    assert.equal(R.Custody.list()[0].receipt,r.receipt);
    assert.equal(c.TM.Player.possess(originPlayer).ok,true);
    assert.equal(R.Custody.list().length,0);
    assert.equal(R.Custody.apply(cancel.token,'cancel').ok,false);
    assert.equal(c.TM.PoliticalActions.flush(),0);assert.deepEqual(counts(),stock);
    c.P.ai.key='offline-fixture';
    c.callAIConversation=scripted(c,{source,own:false}).judge;
    assert.equal((await R.Turn.start()).state,'committed','a proved withdrawal removes only the addressed due-case block');
    assert.equal(c.GM.turn,initial+2);
    assert.equal(p().status,'referee_cancelled');
    assert(!c.GM._publicTreasuryTransfers.some(x=>x.id===source+':0:execute'));
    console.log('PASS late Tang original allegiance, true hold/withdraw receipts, canonical dual slots and a later trial without execution.');
  }finally{B.stop();}
}
run().then(()=>process.exit(0),e=>{console.error(e.stack);process.exit(1);});
