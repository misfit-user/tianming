'use strict';
// 一进程一卷。答复离线，其余从原开局到读档都走该卷真实入口。
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {review}=require('./smoke-referee-intake');
const B=require('./smoke-start-game-data-integrity');
async function live(money){
  const sid=money?'sc-tang840-840':'sc-jianyan1-1127-shaosong';
  const dir=path.join(__dirname,'../../scenarios');
  const c=B.loadGame(sid);
  c.P.ai.key=c.P.ai.url=c.P.ai.model='';
  c.fetch=async()=>{throw Error('no network');};
  if(c.TM_SaveDB){c.TM_SaveDB.save=async()=>true;c.TM_SaveDB.listChronicleRecords=async()=>[];}
  function attach(){
    const prefix=money?'晚唐':'绍宋',file=fs.readdirSync(dir).find(x=>x.startsWith(prefix)&&x.endsWith('（官方）.json'));
    const sc=JSON.parse(fs.readFileSync(path.join(dir,file),'utf8'));
    assert.equal(sc.id,sid);
    Object.assign(c.findScenarioById(sid),{map:sc.map||sc.mapData,mapData:sc.mapData||sc.map});
  }
  async function reload(){
    const gameState=JSON.parse(JSON.stringify(c._buildSaveState({format:'idb',detach:true})));
    await c.fullLoadGame({gameState},{source:'referee-action-proof'});
  }
  try{
    attach();c.doActualStart(sid);
    for(let i=0;i<180&&!c.__entered;i++)await new Promise(r=>setTimeout(r,30));
    assert.ok(c.__entered);
    c.P.ai.key='offline-only';
    const org=money?'唐·魏博镇':'fac_jin',actorId=money?'char-eee274437a62':'char_jianyan1_53';
    const actingPositionId=money?'office-4fbc37fa0e19':'political-office:fac_jin:council:0';
    const action=money?{type:'fiscal_policy',fromAccount:'region:魏州',toAccount:'region:博州',amounts:{money:1},purpose:'本镇仓司周转',actingPositionId}:
      {type:'office_change',kind:'appoint',targetId:'char_jianyan1_60',actingPositionId};
    const sourceId='official:referee:1',id=sourceId+':0',tool=money?'transferPublic':'fillVacancy',R=c.TM.Referee;
    const packet=()=>c.GM._npcActionState.politicalPending.find(x=>x.sourceId===sourceId);
    c.callAI=async()=>{
      // 读真实决策入口迁移后生成的职位编号，不能预先替官树造号。
      if(!money)action.positionId=c.TM.OfficeHolderState.positions(c.GM,{organizationId:org}).find(r=>r.pos.name.startsWith('国论忽鲁')).pos.id;
      return JSON.stringify({actions:[action]});
    };
    const r=await R.Pending.plan(c.GM.facs.find(x=>x.id===org).name,{actorId,actingPositionId,sourceId,maxAttempts:1});
    assert.equal(r.queued,true,JSON.stringify(r));
    assert.ok(packet()._reviewProof,'原登记凭据');
    assert(!R.Pending.view(sourceId));
    c.GM.turn++;
    assert.ok(R.Pending.view(sourceId),'到期');
    await reload();
    assert.ok(R.Pending.view(sourceId),'存读后凭据');
    const before=money?[action.fromAccount,action.toAccount].map(ref=>c.TM.PublicTreasury.getAccountView({game:c.GM,ref}).resources.money.stock):null;
    const d=review(c,sourceId,tool);assert.ok(d.id);
    assert.ok(d.show());
    const result=d.write();
    assert.ok(result.changed,JSON.stringify(result));
    const row=d.w.book.list()[0];
    assert.equal(row.actionId,id);
    assert.ok(d.close(row.summary).ok);
    function state(){
      const g=c.GM;
      if(money)return [action.fromAccount,action.toAccount].map(ref=>c.TM.PublicTreasury.getAccountView({game:g,ref}).resources.money.stock);
      return c.TM.FactionOffices.seat(g,{faction:{id:org},positionId:action.positionId}).seat.holders[0].appointmentId;
    }
    const after=state();
    if(!money)assert.equal(after,id);
    else assert.deepEqual(after,[before[0]-1,before[1]+1]);
    await reload();
    assert.equal(packet().status,'completed');
    assert.equal(packet().result.results[0].actionId,id);
    assert.equal(c.GM._npcActionState.receipts[JSON.stringify([id,'execute'])].result.actionId,id);
    assert(!R.Pending.view(sourceId));
    assert.equal(c.TM.PoliticalActions.flush(),0);
    assert.deepEqual(state(),after);
    console.log('PASS',sid,'原登记→正式存读→实账与行动号→正式存读、防重',row.summary);
  }finally{B.stop();}
}
function run(money){
  live(money).then(()=>process.exit(0)).catch(e=>{console.error(e.stack);process.exit(1);});
}
if(require.main===module)run(true);
module.exports={run};
